// Đăng bài lần lượt vào NHIỀU NHÓM: mở từng nhóm -> điền sẵn -> gửi (tự động hoặc chờ bạn bấm) -> nghỉ -> nhóm kế.
// Đủ giới hạn phiên thì nghỉ giữa phiên rồi TỰ CHẠY TIẾP.
// Trạng thái lưu trong chrome.storage để sống sót qua việc tải lại trang khi chuyển nhóm.
(function (g) {
  const FBGA = g.FBGA;
  const K = () => FBGA.STORAGE_KEYS;
  const F = () => FBGA.filler;
  const R = () => FBGA.registry;
  const ACTIVE = ["RUNNING", "PAUSED"];
  const STALE_MS = 15 * 60 * 1000;
  const rand = (a, b) => a + Math.random() * (b - a);

  const multi = {
    state: null,
    composerWaitMs: 25000,
    _subs: new Set(),
    _busy: false,
    _myTab: null,

    subscribe(fn) {
      this._subs.add(fn);
      return () => this._subs.delete(fn);
    },
    _emit(minor) {
      this._subs.forEach((fn) => {
        try {
          fn(this.state, !!minor);
        } catch (e) {
          console.error("[FBGA]", e);
        }
      });
    },
    isActive() {
      return !!this.state && ACTIVE.includes(this.state.status);
    },
    _stopped() {
      return !this.state || !ACTIVE.includes(this.state.status);
    },
    _msg(text, minor) {
      if (this.state) this.state.message = text;
      this._emit(minor);
    },
    async _save() {
      if (!this.state) return;
      this.state.updatedAt = Date.now();
      await FBGA.storage.set(K().MULTI, this.state);
    },
    _navigate(url) {
      g.location.assign(url);
    },
    async _tab() {
      if (this._myTab !== null) return this._myTab;
      try {
        const r = await chrome.runtime.sendMessage({ type: "FBGA_WHOAMI" });
        this._myTab = r && r.tabId != null ? r.tabId : -1;
      } catch (e) {
        this._myTab = -1;
      }
      return this._myTab;
    },

    // Đọc phiên đã lưu; phiên RUNNING bỏ quá 15 phút thì hủy để không tự chạy lại bất ngờ.
    async load() {
      const s = await FBGA.storage.get(K().MULTI, null);
      this.state = s && Array.isArray(s.items) ? s : null;
      if (this.state && this.state.status === "RUNNING" && Date.now() - (this.state.updatedAt || 0) > STALE_MS) {
        this.state.status = "STOPPED";
        this.state.message = "Phiên cũ đã hết hạn (không hoạt động quá 15 phút).";
        await this._save();
      }
      this._emit();
      return this.state;
    },

    // Tạo phiên mới từ danh sách nhóm đã chọn, gắn với tab hiện tại.
    async start(opts) {
      if (this.isActive() || FBGA.runner.isActive() || FBGA.walker.isActive()) return;
      const settings = opts.settings;
      const gate = await FBGA.walker._gate(settings);
      if (!gate.ok && !gate.breakUntil) {
        this.state = { status: "BLOCKED", message: gate.message, items: [], index: 0, done: 0, limit: 0, phase: "IDLE" };
        this._emit();
        return;
      }
      const tab = await this._tab();
      this.state = {
        id: "multi_" + Date.now().toString(36),
        status: "RUNNING",
        message: "Bắt đầu…",
        items: opts.items.map((i) => ({ key: i.key, name: i.name, url: `${g.location.origin}/groups/${encodeURIComponent(i.key)}/`, state: "PENDING", note: "" })),
        index: 0, done: 0, limit: settings.maxGroupsPerSession, round: 1,
        // Còn trong giờ nghỉ của phiên trước: chờ hết rồi tự chạy.
        hitLimit: !!gate.breakUntil, phase: gate.breakUntil ? "BREAK" : "IDLE", nextAt: gate.breakUntil || 0,
        breakStartedAt: gate.breakUntil ? gate.breakUntil - settings.sessionBreakMin * 60000 : 0,
        templateId: opts.template.id, override: opts.override == null ? null : opts.override, customText: opts.customText || "",
        delayMin: settings.groupDelayMinSec, delayMax: settings.groupDelayMaxSec, tabId: tab, startedAt: Date.now(), cooldownUntil: 0,
      };
      await this._save();
      this._emit();
      await this._continue();
    },

    // Gọi khi trang vừa tải xong (kể cả sau khi chuyển nhóm).
    async resumeOnLoad() {
      await this.load();
      const s = this.state;
      if (!s || s.status !== "RUNNING") return;
      if (s.tabId !== (await this._tab())) return; // tab khác: không động vào
      await this._continue();
    },

    // Chạy _step; cờ _busy chặn hai vòng lặp chạy song song.
    async _continue() {
      if (this._busy) return;
      this._busy = true;
      try {
        await this._step();
      } catch (e) {
        console.error("[FBGA]", e);
        await this._finish("STOPPED", "Dừng vì lỗi: " + (e.message || e));
      } finally {
        this._busy = false;
        if (this.state && this.state.status === "STOPPED") this._emit(); // vẽ lại để nút "Tiếp tục" bật lên
      }
    },

    async _finish(status, message) {
      const s = this.state;
      if (!s) return;
      s.status = status;
      s.message = message;
      s.phase = "IDLE";
      await this._save();
      const prev = await FBGA.storage.get(K().SESSION, {});
      await FBGA.storage.set(K().SESSION, {
        endedAt: s.breakStartedAt || Date.now(), // dừng giữa lúc nghỉ thì không tính lại từ đầu
        hitLimit: !!s.hitLimit,
        cooldownUntil: s.cooldownUntil || (prev.cooldownUntil > Date.now() ? prev.cooldownUntil : 0),
      });
      this._emit();
    },

    // Đếm ngược tới mốc giờ thực `until`; lưu mỗi 30s để phiên không bị coi là hết hạn.
    async _countdown(until, label) {
      const s = this.state;
      let beat = Date.now();
      let redraw = true;
      while (Date.now() < until && this.state === s && s.status === "RUNNING") {
        this._msg(label(until - Date.now()), !redraw);
        redraw = false;
        await F().sleep(Math.min(1000, Math.max(0, until - Date.now())));
        if (Date.now() - beat > 30000) {
          beat = Date.now();
          await this._save();
        }
      }
    },

    // Vòng lặp theo phase: IDLE -> NAVIGATING (tải trang, hàm thoát) -> ACTIVE (đăng) -> WAITING (nghỉ) | BREAK (nghỉ giữa phiên).
    async _step() {
      const s = this.state;
      while (this.state === s && s.status === "RUNNING") {
        if (s.index >= s.items.length) {
          if (s.done >= s.limit) s.hitLimit = true;
          return this._finish("DONE", "Đã xử lý hết danh sách nhóm.");
        }
        // Đủ giới hạn mà còn nhóm: chuyển sang nghỉ giữa phiên.
        if (s.done >= s.limit && s.phase !== "BREAK") {
          const st = await FBGA.storage.getSettings();
          s.phase = "BREAK";
          s.hitLimit = true;
          s.breakStartedAt = Date.now();
          s.nextAt = s.breakStartedAt + st.sessionBreakMin * 60000;
          const prev = await FBGA.storage.get(K().SESSION, {});
          await FBGA.storage.set(K().SESSION, { ...prev, endedAt: s.breakStartedAt, hitLimit: true });
          await this._save();
          this._emit();
        }
        const item = s.items[s.index];
        if (s.phase === "BREAK" || s.phase === "WAITING") {
          const isBreak = s.phase === "BREAK";
          await this._countdown(s.nextAt, (left) =>
            isBreak ? `Nghỉ giữa phiên, còn ${FBGA.formatLeft(left)} — sẽ tự chạy tiếp.` : `Nghỉ ${Math.ceil(left / 1000)}s trước nhóm tiếp theo…`
          );
          if (this.state !== s || s.status !== "RUNNING") return; // tạm dừng: giữ nguyên phase để chờ tiếp
          if (isBreak) {
            s.done = 0;
            s.hitLimit = false;
            s.breakStartedAt = 0;
            s.round = (s.round || 1) + 1;
          }
          s.phase = "IDLE";
        }
        const here = FBGA.context.detect();
        if (s.phase === "NAVIGATING") {
          if (!here.isGroup) {
            item.state = "FAILED";
            item.note = "Không vào được trang nhóm";
            s.index++;
            s.phase = "IDLE";
            await this._save();
            this._emit();
            continue;
          }
        } else if (!(here.isGroup && here.groupId === item.key)) {
          s.phase = "NAVIGATING";
          item.state = "ACTIVE";
          this._msg(`Đang mở nhóm “${item.name}”…`);
          await this._save();
          this._navigate(item.url);
          return;
        }
        s.phase = "ACTIVE";
        item.state = "ACTIVE";
        await this._save();
        this._emit();

        const out = await this._runItem(item, here.groupId);
        if (this.state !== s || !ACTIVE.includes(s.status)) return; // đã dừng/đặt lại trong lúc chờ

        if (out === "BLOCK") {
          const st = await FBGA.storage.getSettings();
          s.cooldownUntil = Date.now() + st.cooldownMin * 60000;
          item.state = "FAILED";
          item.note = "Facebook hiển thị cảnh báo";
          return this._finish("BLOCKED", `Facebook cảnh báo/hạn chế. Đã dừng, cooldown ${st.cooldownMin} phút.`);
        }
        if (out === "LEFT") {
          item.state = "ACTIVE";
          s.status = "PAUSED";
          s.message = `Bạn đã rời nhóm “${item.name}”. Bấm “Tiếp tục” để quay lại.`;
          await this._save();
          this._emit();
          return;
        }
        if (out === "WAIT_CLEAR") {
          // Không báo lỗi, không bỏ nhóm: tạm dừng chờ bạn xóa nội dung cũ rồi bấm Tiếp tục (thử lại đúng nhóm này).
          item.state = "ACTIVE";
          s.status = "PAUSED";
          s.message = `Nhóm “${item.name}”: ô soạn đang có chữ. Xóa rồi bấm “Tiếp tục”.`;
          await this._save();
          this._emit();
          return;
        }
        if (out === "STOP") {
          item.state = "FAILED";
          return this._finish("STOPPED", "Dừng: " + (item.note || "lỗi không rõ"));
        }
        item.state = out === "DONE" ? "DONE" : out === "SKIPPED" ? "SKIPPED" : "FAILED";
        if (out === "DONE") item.note = "";
        // Đã bấm Đăng (dù chưa xác nhận được) vẫn tính vào giới hạn phiên.
        if (out === "DONE" || item.submitted) s.done++;
        s.index++;
        if (s.index < s.items.length && s.done < s.limit) {
          s.phase = "WAITING";
          s.nextAt = Date.now() + (out === "DONE" || item.submitted ? rand(s.delayMin, s.delayMax) : 5) * 1000;
        } else s.phase = "IDLE";
        await this._save();
        this._emit();
      }
    },

    // -> 'DONE' | 'SKIPPED' | 'FAILED' (bỏ nhóm này, đi tiếp) | 'LEFT' (rời trang) | 'STOP' | 'BLOCK'
    // groupId: nhóm trên URL lúc bắt đầu; khác đi nghĩa là người dùng đã bấm sang trang khác.
    async _runItem(item, groupId) {
      const s = this.state;
      // Trang tải lại sau khi đã tự bấm Đăng: không đăng lại.
      if (item.submitted) {
        item.note = "Đã bấm “Đăng” trước khi tải lại — cần kiểm tra";
        return "SKIPPED";
      }
      const settings = await FBGA.storage.getSettings();
      this._msg(`Nhóm “${item.name}”: đang chờ ô đăng bài…`);
      // Bấm Dừng trong lúc chờ thì thoát ngay, không đợi hết hạn.
      const found = await F().waitFor(() => this._stopped() || R().findFirst("post_dialog") || R().findFirst("post_trigger"), this.composerWaitMs);
      if (this._stopped()) return "STOP";
      if (R().findFirst("block_warning")) return "BLOCK";
      const left = () => !!groupId && FBGA.context.detect().groupId !== groupId;
      if (left()) return "LEFT";
      if (!found) {
        item.note = "Không thấy ô đăng bài (chưa là thành viên, cần duyệt hoặc đổi giao diện)";
        return "FAILED";
      }
      const tpl = (await FBGA.templates.list()).find((t) => t.id === s.templateId);
      if (!tpl) {
        item.note = "Template không còn tồn tại";
        return "STOP";
      }
      const composed = FBGA.templates.compose(tpl, { contentOverride: s.override, groupName: item.name, customText: s.customText });
      if (composed.missing.length) {
        item.note = "Còn biến chưa có giá trị: " + composed.missing.map((k) => "{{" + k + "}}").join(", ");
        return "STOP";
      }
      const here = FBGA.context.detect();
      if (settings.duplicateDetection && (await FBGA.history.isDuplicate({ type: "POST", groupId: here.groupId, hash: FBGA.history.hash(composed.fullText) }))) {
        item.note = "Đã đăng nội dung này ở nhóm này";
        return "SKIPPED";
      }
      this._msg(`Nhóm “${item.name}”: đang điền nội dung…`);
      await FBGA.runner.start({
        mode: "POST", template: tpl, composed, groupName: item.name, groupId: here.groupId,
        autoSubmit: settings.autoSubmit,
        canSubmit: () => this.state === s && s.status === "RUNNING",
        onSubmit: async (value) => {
          item.submitted = value;
          await this._save();
        },
      });

      let tick = 0;
      let beat = Date.now();
      let lastStatus = "";
      while (FBGA.runner.isActive()) {
        const rs = FBGA.runner.run.status;
        if (rs !== lastStatus) {
          // Hiển thị rõ từng giai đoạn (giống bên bình luận): chờ bạn bấm Đăng -> đã bấm -> xong. Giờ nghỉ chỉ bắt đầu SAU khi hoàn tất.
          lastStatus = rs;
          if (rs === "READY_FOR_REVIEW") {
            item.state = "REVIEW";
            const reason = FBGA.runner.run.manualReason;
            item.note = reason ? "Cần bạn xử lý: " + reason : "Đang chờ bạn kiểm tra và bấm “Đăng”";
            this._msg(`Nhóm “${item.name}”: đang chờ BẠN bấm “Đăng”…`);
          } else if (rs === "CONFIRMED") {
            item.note = "Đã bấm Đăng — chờ Facebook xử lý";
            this._msg(`Nhóm “${item.name}”: đã bấm Đăng, đang chờ Facebook xử lý…`);
          }
        }
        if (this._stopped()) {
          FBGA.runner.cancel();
          return "STOP";
        }
        if (++tick % 5 === 0 && R().findFirst("block_warning")) {
          FBGA.runner.cancel();
          return "BLOCK";
        }
        if (Date.now() - beat > 30000) {
          beat = Date.now();
          await this._save();
        }
        await F().sleep(400);
      }
      const run = FBGA.runner.run;
      if (!run) return "STOP";
      if (run.status === "COMPLETED") return "DONE";
      if (!item.submitted && left()) return "LEFT";
      if (run.status === "CANCELLED") {
        item.note = run.step || "Đã bỏ qua";
        return "SKIPPED";
      }
      if (run.errorCode === "NOT_EMPTY") {
        item.note = "Ô soạn đang có nội dung (bản nháp cũ?)";
        return "WAIT_CLEAR";
      }
      if (run.errorCode === "BLOCKED") return "BLOCK";
      if (run.errorCode === "ELEMENT_NOT_FOUND" && run.errorKey === "post_trigger") {
        item.note = "Không thấy ô đăng bài trong nhóm này";
        return "FAILED";
      }
      item.note = run.error || "Lỗi";
      return "STOP";
    },

    async pause() {
      const s = this.state;
      if (!s || s.status !== "RUNNING") return;
      s.status = "PAUSED";
      s.message = "Đã tạm dừng. Bấm Tiếp tục để đi tiếp.";
      await this._save();
      this._emit();
    },
    // Phiên đã dừng (lỗi, bấm Dừng, quá hạn) mà còn nhóm: chạy tiếp được, khỏi quét/tick lại.
    canContinue() {
      const s = this.state;
      return !!s && s.status === "STOPPED" && s.index < s.items.length && !this._busy;
    },

    async resume() {
      const s = this.state;
      if (this.canContinue()) return this._restart(s);
      if (!s || s.status !== "PAUSED") return;
      s.status = "RUNNING";
      s.message = "Tiếp tục…";
      await this._save();
      this._emit();
      await this._continue();
    },
    async _restart(s) {
      if (FBGA.runner.isActive() || FBGA.walker.isActive()) return;
      // Tab khác có thể đã chạy tiếp hoặc xóa phiên này: lấy trạng thái mới nhất, tránh 2 tab cùng đăng.
      const saved = await FBGA.storage.get(K().MULTI, null);
      if (!saved || saved.id !== s.id || saved.status !== "STOPPED") {
        this.state = saved;
        return this._emit();
      }
      const settings = await FBGA.storage.getSettings();
      const gate = await FBGA.walker._gate(settings);
      if (!gate.ok && !gate.breakUntil) {
        s.message = gate.message;
        return this._emit();
      }
      // Lượt trước đã đủ giới hạn và nghỉ xong: mở lượt mới.
      if (gate.ok && s.done >= s.limit) {
        s.done = 0;
        s.round = (s.round || 1) + 1;
      }
      s.status = "RUNNING";
      s.message = "Tiếp tục…";
      s.hitLimit = !!gate.breakUntil;
      s.phase = gate.breakUntil ? "BREAK" : "IDLE";
      s.nextAt = gate.breakUntil || 0;
      s.breakStartedAt = gate.breakUntil ? gate.breakUntil - settings.sessionBreakMin * 60000 : 0;
      s.tabId = await this._tab();
      await this._save();
      this._emit();
      await this._continue();
    },

    async stop() {
      if (!this.isActive()) return;
      if (FBGA.runner.isActive()) FBGA.runner.cancel();
      await this._finish("STOPPED", "Bạn đã dừng.");
    },
    skipCurrent() {
      if (!this.isActive() || !FBGA.runner.isActive()) return;
      if (FBGA.runner.run.status === "READY_FOR_REVIEW") FBGA.runner.skip();
      else FBGA.runner.cancel();
    },
    async reset() {
      if (this.isActive()) await this.stop();
      this.state = null;
      await chrome.storage.local.remove(K().MULTI);
      this._emit();
    },
  };

  FBGA.multi = multi;
})(globalThis);
