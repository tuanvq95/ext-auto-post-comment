// Chạy lần lượt từ trên xuống: tìm bài có ô bình luận -> điền -> gửi (tự động hoặc chờ bạn bấm) -> nghỉ -> bài kế tiếp.
// Đủ giới hạn phiên thì nghỉ giữa phiên rồi TỰ CHẠY TIẾP. Có chống trùng, dừng khi có cảnh báo.
// Tiến trình lưu trong chrome.storage: rời nhóm thì tạm dừng, tải lại trang thì bấm "Tiếp tục".
(function (g) {
  const FBGA = g.FBGA;
  const K = () => FBGA.STORAGE_KEYS;
  const F = () => FBGA.filler;
  const R = () => FBGA.registry;
  const ACTIVE = ["RUNNING", "PAUSED", "WAITING"];
  const MAX_SCANNED = 200;
  const rand = (a, b) => a + Math.random() * (b - a);
  const mins = (ms) => Math.max(1, Math.ceil(ms / 60000));

  const walker = {
    state: null,
    _busy: false,
    _subs: new Set(),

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
    _msg(s, text, minor) {
      s.message = text;
      this._emit(minor);
    },

    // ----- Điều khiển: tạm dừng / tiếp tục / dừng / bỏ qua -----
    pause() {
      const s = this.state;
      if (this.isActive() && s.status !== "PAUSED") {
        s.status = "PAUSED";
        s.message = "Đã tạm dừng. Bấm Tiếp tục để đi tiếp.";
        this._emit();
        this._save(s);
      }
    },
    resume() {
      const s = this.state;
      if (this.canContinue()) return this._restart(s);
      if (s && s.status === "PAUSED") {
        s.status = "RUNNING";
        s.message = "Tiếp tục…";
        this._emit();
      }
    },
    stop() {
      const s = this.state;
      if (!this.isActive()) return;
      s.stop = true;
      if (FBGA.runner.isActive()) FBGA.runner.cancel();
    },
    skipCurrent() {
      FBGA.runner.skip();
    },
    reset() {
      if (this.isActive()) this.stop();
      this.state = null;
      chrome.storage.local.remove(K().WALK);
      this._emit();
    },

    // ----- Lưu / khôi phục tiến trình -----
    async _save(s) {
      if (this.state !== s || !s || !s.job) return;
      await FBGA.storage.set(K().WALK, {
        job: s.job, tabId: s.tabId, status: s.status, message: s.message, round: s.round, limit: s.limit, total: s.total,
        done: s.done + (s.sentPending || 0), skipped: s.skipped, failed: s.failed, scanned: s.scanned, log: s.log.slice(-50),
        // Bài đang làm dở mà chưa bấm gửi thì chưa tính là đã xử lý.
        processed: Array.from(s.processed).filter((k) => k !== s.pending),
      });
    },

    // Sau khi tải lại trang: hiện lại tiến trình dở dang của đúng tab này, chờ bấm "Tiếp tục".
    async load() {
      const d = await FBGA.storage.get(K().WALK, null);
      if (!d || !d.job || d.status === "DONE" || d.status === "BLOCKED" || d.tabId !== (await FBGA.multi._tab())) return;
      this.state = {
        ...d, status: "STOPPED", stop: false, hitLimit: false, cooldownUntil: 0, breakStartedAt: 0, pending: null, sentPending: 0,
        processed: new Set(d.processed), processedEls: new WeakSet(), tracker: FBGA.targets.createTracker(),
        message: d.status === "STOPPED" ? d.message : `Trang đã tải lại. Mở nhóm “${d.job.groupName}” rồi bấm “Tiếp tục”.`,
      };
      this._emit();
    },

    canContinue() {
      const s = this.state;
      return !!s && s.status === "STOPPED" && !!s.job && !this._busy;
    },

    // Chạy tiếp từ tiến trình đã lưu: giữ bộ đếm và danh sách bài đã xử lý.
    async _restart(s) {
      if (FBGA.runner.isActive() || FBGA.multi.isActive()) return;
      const job = s.job;
      const say = (text) => this._msg(s, text);
      if (FBGA.context.detect().groupId !== job.groupId) return say(`Hãy mở lại nhóm “${job.groupName}” rồi bấm “Tiếp tục”.`);
      this._busy = true; // chặn bấm "Tiếp tục" hai lần
      const settings = await FBGA.storage.getSettings();
      const template = (await FBGA.templates.list()).find((t) => t.id === job.templateId);
      if (!template) {
        this._busy = false;
        return say("Template không còn tồn tại.");
      }
      s.status = "RUNNING";
      s.stop = false;
      s.hitLimit = false;
      s.limit = settings.maxTasksPerSession;
      s.message = "Tiếp tục…";
      this._emit();
      await this._run(s, {
        settings, template, groupId: job.groupId, groupName: job.groupName,
        only: job.only ? new Set(job.only) : undefined,
        getComposed: () => FBGA.templates.compose(template, { contentOverride: job.override, groupName: job.groupName, customText: job.customText }),
      });
    },

    // Được mở phiên mới không? Cooldown: chặn. Chưa nghỉ đủ giữa phiên: trả breakUntil để chờ rồi tự chạy.
    async _gate(settings) {
      const ss = await FBGA.storage.get(K().SESSION, {});
      const now = Date.now();
      if (ss.cooldownUntil && ss.cooldownUntil > now) {
        return { ok: false, message: `Đang cooldown sau cảnh báo của Facebook — còn khoảng ${mins(ss.cooldownUntil - now)} phút.` };
      }
      if (ss.hitLimit && ss.endedAt && now < ss.endedAt + settings.sessionBreakMin * 60000) {
        return { ok: false, breakUntil: ss.endedAt + settings.sessionBreakMin * 60000 };
      }
      return { ok: true };
    },

    // Kết thúc phiên, lưu mốc thời gian/cooldown cho _gate lần sau.
    async _finish(s, status, message, extra) {
      s.status = status;
      s.message = message;
      await this._save(s);
      const prev = await FBGA.storage.get(K().SESSION, {});
      await FBGA.storage.set(K().SESSION, {
        endedAt: s.breakStartedAt || Date.now(), // dừng giữa lúc nghỉ thì không tính lại từ đầu
        hitLimit: !!s.hitLimit,
        cooldownUntil: s.cooldownUntil || (prev.cooldownUntil > Date.now() ? prev.cooldownUntil : 0),
        ...(extra || {}),
      });
      this._emit();
    },

    // Mở phiên bình luận: kiểm tra giới hạn, cuộn lên đầu rồi chạy vòng lặp.
    async start(opts) {
      if (this.isActive() || FBGA.runner.isActive()) return;
      const settings = opts.settings;
      const s = (this.state = {
        status: "RUNNING", done: 0, skipped: 0, failed: 0, scanned: 0, limit: settings.maxTasksPerSession,
        total: opts.only ? opts.only.size : 0,
        round: 1, breakStartedAt: 0, pending: null, sentPending: 0, tabId: null,
        job: {
          groupId: opts.groupId, groupName: opts.groupName || "", templateId: opts.template && opts.template.id,
          override: opts.override == null ? null : opts.override, customText: opts.customText || "",
          only: opts.only ? Array.from(opts.only) : null,
        },
        log: [],
        tracker: FBGA.targets.createTracker(),
        message: "Đang chuẩn bị…", processed: new Set(), processedEls: new WeakSet(), stop: false, hitLimit: false, cooldownUntil: 0,
      });
      this._busy = true;
      this._emit();
      await this._run(s, opts);
    },

    async _run(s, opts) {
      try {
        s.tabId = await FBGA.multi._tab();
        await this._save(s);
        await this._runSession(s, opts);
      } finally {
        this._busy = false;
        this._emit(); // bật lại nút "Tiếp tục" nếu còn chạy tiếp được
      }
    },

    async _runSession(s, opts) {
      const settings = opts.settings;
      const gate = await this._gate(settings);
      if (!gate.ok && !gate.breakUntil) return this._finish(s, "BLOCKED", gate.message, { endedAt: (await FBGA.storage.get(K().SESSION, {})).endedAt || Date.now() });
      try {
        if (gate.breakUntil) {
          await this._sessionBreak(s, settings, gate.breakUntil);
          if (s.stop) return this._finish(s, "STOPPED", "Bạn đã dừng.");
        }
        // Tiếp tục sau khi lượt trước đã đủ giới hạn và nghỉ xong: mở lượt mới.
        if (s.done >= s.limit) {
          s.done = 0;
          s.round++;
        }
        this._msg(s, "Cuộn lên đầu trang, rồi tìm bài từ trên xuống…");
        g.scrollTo({ top: 0, behavior: "instant" });
        await F().sleep(700);
        await this._loop(s, opts);
      } catch (e) {
        console.error("[FBGA]", e);
        await this._finish(s, "STOPPED", "Dừng vì lỗi: " + (e.message || e));
      }
    },

    // Facebook cảnh báo: dừng ngay và đặt cooldown.
    async _warnStop(s, settings) {
      s.cooldownUntil = Date.now() + settings.cooldownMin * 60000;
      if (FBGA.runner.isActive()) FBGA.runner.cancel();
      await this._finish(s, "BLOCKED", `Facebook cảnh báo/hạn chế. Đã dừng, cooldown ${settings.cooldownMin} phút.`);
    },

    // Mỗi vòng: kiểm tra điều kiện dừng -> tìm bài -> chống trùng -> bình luận -> nghỉ.
    async _loop(s, opts) {
      const { settings, template } = opts;
      for (;;) {
        if (s.stop) return this._finish(s, "STOPPED", "Bạn đã dừng.");
        if (s.done >= s.limit) {
          if (opts.only && s.scanned >= opts.only.size) {
            s.hitLimit = true;
            return this._finish(s, "DONE", "Đã xử lý hết các bài đã chọn.");
          }
          await this._sessionBreak(s, settings, Date.now() + settings.sessionBreakMin * 60000);
          continue;
        }
        if (opts.only && s.scanned >= opts.only.size) return this._finish(s, "DONE", "Đã xử lý hết các bài đã chọn.");
        if (s.scanned >= MAX_SCANNED) return this._finish(s, "DONE", `Đã xét ${MAX_SCANNED} bài — dừng để an toàn.`);
        await this._waitIfPaused(s);
        if (s.stop) continue;
        if (FBGA.context.detect().groupId !== opts.groupId) {
          await this._pauseLeft(s, opts);
          continue;
        }
        if (R().findFirst("block_warning")) return this._warnStop(s, settings);

        this._msg(s, "Đang tìm bài tiếp theo…");
        const target = await this._findNext(s, opts.only, opts.groupId);
        if (s.stop || FBGA.context.detect().groupId !== opts.groupId) continue; // rời nhóm: vòng sau tạm dừng
        if (!target) {
          const left = opts.only ? opts.only.size - s.scanned : 0;
          return this._finish(
            s, "DONE",
            opts.only ? `Đã tới cuối bảng tin; ${left} bài đã chọn không tìm thấy (có thể đã bị xóa hoặc đổi chỗ).` : "Đã tới cuối bảng tin / không còn bài có ô bình luận."
          );
        }
        s.processed.add(target.key);
        s.processedEls.add(target.el);
        s.scanned++;

        const composed = opts.getComposed();
        if (composed.missing.length) {
          return this._finish(s, "STOPPED", "Còn biến chưa có giá trị: " + composed.missing.map((k) => "{{" + k + "}}").join(", "));
        }
        if (settings.duplicateDetection) {
          const dup = await FBGA.history.isDuplicate({ type: "COMMENT", groupId: opts.groupId, postKey: target.key, hash: FBGA.history.hash(composed.fullText) });
          if (dup) {
            s.skipped++;
            s.log.push({ label: target.label, state: "SKIPPED", note: "Đã bình luận bằng nội dung này" });
            this._msg(s, "Bỏ qua một bài đã bình luận bằng nội dung này.");
            continue;
          }
        }

        s.pending = target.key;
        await this._save(s);
        this._msg(s, `Bài ${s.scanned}: đang điền bình luận…`);
        await FBGA.runner.start({
          mode: "COMMENT", template, composed, groupName: opts.groupName, groupId: opts.groupId, target, postKey: target.key,
          autoSubmit: settings.autoSubmit, canSubmit: () => !s.stop && s.status !== "PAUSED",
          // Lưu ngay trước khi bấm gửi: tải lại trang cũng không bình luận lại bài này.
          onSubmit: async (value) => {
            s.pending = value ? null : target.key;
            s.sentPending = value ? 1 : 0;
            await this._save(s);
          },
        });
        const final = await this._waitRun(s);
        if (s.warn || (final && final.errorCode === "BLOCKED")) return this._warnStop(s, settings);
        if (!final) return this._finish(s, "STOPPED", "Tác vụ đã bị đặt lại.");
        s.sentPending = 0;

        // Rời nhóm khi chưa gửi: trả bài này lại để làm sau, không tính là bỏ qua.
        if (final.status !== "COMPLETED" && !final.autoSubmitted && !s.stop && FBGA.context.detect().groupId !== opts.groupId) {
          s.processed.delete(target.key);
          s.processedEls.delete(target.el);
          s.scanned--;
          continue;
        }

        if (final.status === "FAILED" && final.errorCode === "NOT_EMPTY") {
          // Ô bình luận đang có chữ: không báo lỗi, không bỏ bài — dừng chờ bạn xóa rồi bấm Tiếp tục (thử lại đúng bài này).
          s.processed.delete(target.key);
          s.processedEls.delete(target.el);
          s.scanned--;
          s.status = "PAUSED";
          s.message = "Ô bình luận đang có chữ. Xóa rồi bấm “Tiếp tục”.";
          this._emit();
          continue;
        }

        s.pending = null;
        s.log.push({
          label: target.label,
          state: final.status === "COMPLETED" ? "DONE" : final.status === "CANCELLED" ? "SKIPPED" : "FAILED",
          note: final.status === "FAILED" ? final.error : final.status === "CANCELLED" ? (final.autoSubmitted ? "Đã bấm gửi, chưa xác nhận — cần kiểm tra" : "Bạn bỏ qua / không gửi") : "",
        });
        // Đã bấm gửi (dù chưa xác nhận được) vẫn tính vào giới hạn phiên và nghỉ đủ.
        if (final.status === "COMPLETED" || final.autoSubmitted) {
          s.done++;
          if (s.done < s.limit) await this._delay(s, rand(settings.minDelaySec, settings.maxDelaySec));
        } else if (final.status === "CANCELLED") {
          s.skipped++;
          await this._delay(s, 1);
        } else if (final.status === "FAILED") {
          s.failed++;
          if (final.errorCode !== "STALE_TARGET") return this._finish(s, "STOPPED", "Dừng vì lỗi: " + final.error);
        }
        await this._save(s);
      }
    },

    // Rời khỏi nhóm giữa chừng: tạm dừng (không hủy) để quay lại chạy tiếp.
    async _pauseLeft(s, opts) {
      s.status = "PAUSED";
      this._msg(s, `Bạn đã rời nhóm “${opts.groupName}”. Quay lại nhóm rồi bấm “Tiếp tục”.`);
      await this._save(s);
    },

    // Chờ runner xong, đồng thời canh lệnh dừng và cảnh báo của Facebook.
    async _waitRun(s) {
      let tick = 0;
      while (FBGA.runner.isActive()) {
        if (s.stop) {
          FBGA.runner.cancel();
          break;
        }
        if (++tick % 5 === 0 && R().findFirst("block_warning")) {
          s.warn = true;
          FBGA.runner.cancel();
          break;
        }
        await F().sleep(400);
      }
      return FBGA.runner.run;
    },

    async _waitIfPaused(s) {
      while (s.status === "PAUSED" && !s.stop) await F().sleep(300);
    },

    // Nghỉ giữa phiên: ghi mốc vào storage, đếm ngược, rồi mở lượt mới.
    async _sessionBreak(s, settings, until) {
      s.hitLimit = true;
      s.breakStartedAt = until - settings.sessionBreakMin * 60000;
      const prev = await FBGA.storage.get(K().SESSION, {});
      await FBGA.storage.set(K().SESSION, { ...prev, endedAt: s.breakStartedAt, hitLimit: true });
      await this._delay(s, (until - Date.now()) / 1000, (left) => `Nghỉ giữa phiên, còn ${FBGA.formatLeft(left)} — sẽ tự chạy tiếp.`);
      if (s.stop) return;
      s.done = 0;
      s.hitLimit = false;
      s.breakStartedAt = 0;
      s.round++;
    },

    // Đếm ngược theo giờ thực (tab chạy nền bị Chrome làm chậm timer vẫn đúng giờ); tạm dừng thì giữ thời gian còn lại.
    async _delay(s, sec, label) {
      const text = label || ((left) => `Nghỉ ${Math.ceil(left / 1000)}s trước bài tiếp theo…`);
      let end = Date.now() + Math.round(sec * 1000);
      let redraw = true; // lần đầu vẽ lại cả thẻ (đổi badge), sau đó chỉ cập nhật chữ
      while (!s.stop) {
        if (s.status === "PAUSED") {
          const from = Date.now();
          await F().sleep(300);
          end += Date.now() - from;
          redraw = true;
          continue;
        }
        const left = end - Date.now();
        if (left <= 0) break;
        s.status = "WAITING";
        this._msg(s, text(left), !redraw);
        redraw = false;
        await F().sleep(Math.min(1000, left));
      }
      if (!s.stop && s.status !== "PAUSED") s.status = "RUNNING";
      this._emit();
    },

    _scrollBy(px) {
      g.scrollBy({ top: px, behavior: "instant" });
    },

    // Bài chưa xử lý nằm trên cùng trong DOM; hết thì cuộn xuống để nạp thêm.
    async _findNext(s, only, groupId) {
      let idle = 0;
      for (let i = 0; i < 60 && !s.stop; i++) {
        await this._waitIfPaused(s);
        if (groupId && FBGA.context.detect().groupId !== groupId) return null; // không cuộn/đọc trang khác
        const t = FBGA.targets.all(s.tracker).find((x) => (!only || only.has(x.key)) && !s.processed.has(x.key) && !s.processedEls.has(x.el));
        if (t) return t;
        const se = document.scrollingElement || document.documentElement;
        const before = se.scrollTop;
        this._scrollBy(Math.round((g.innerHeight || 800) * 0.8));
        await F().sleep(1100);
        const atBottom = (g.innerHeight || 800) + se.scrollTop >= se.scrollHeight - 80;
        if (se.scrollTop === before || atBottom) {
          idle++;
          if (idle >= 3) return null;
          await F().sleep(1500);
        } else idle = 0;
      }
      return null;
    },
  };

  FBGA.walker = walker;
})(globalThis);
