// Chạy lần lượt từ trên xuống: tìm bài có ô bình luận -> điền -> CHỜ BẠN bấm Đăng -> nghỉ -> bài kế tiếp.
// Mỗi bình luận đều do người dùng tự bấm gửi. Có giới hạn phiên, nghỉ giữa bài, chống trùng, dừng khi có cảnh báo.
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

    pause() {
      const s = this.state;
      if (this.isActive() && s.status !== "PAUSED") {
        s.status = "PAUSED";
        s.message = "Đã tạm dừng. Bài đang chờ (nếu có) vẫn giữ nguyên — bấm Tiếp tục để đi tiếp.";
        this._emit();
      }
    },
    resume() {
      const s = this.state;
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
      this._emit();
    },

    async _gate(settings) {
      const ss = await FBGA.storage.get(K().SESSION, {});
      const now = Date.now();
      if (ss.cooldownUntil && ss.cooldownUntil > now) {
        return { ok: false, message: `Đang cooldown sau cảnh báo của Facebook — còn khoảng ${mins(ss.cooldownUntil - now)} phút.` };
      }
      if (ss.hitLimit && ss.endedAt && now < ss.endedAt + settings.sessionBreakMin * 60000) {
        return { ok: false, message: `Cần nghỉ giữa các phiên — còn khoảng ${mins(ss.endedAt + settings.sessionBreakMin * 60000 - now)} phút (đổi ở SETTINGS).` };
      }
      return { ok: true };
    },

    async _finish(s, status, message, extra) {
      s.status = status;
      s.message = message;
      const prev = await FBGA.storage.get(K().SESSION, {});
      await FBGA.storage.set(K().SESSION, {
        endedAt: Date.now(),
        hitLimit: !!s.hitLimit,
        cooldownUntil: s.cooldownUntil || (prev.cooldownUntil > Date.now() ? prev.cooldownUntil : 0),
        ...(extra || {}),
      });
      this._emit();
    },

    async start(opts) {
      if (this.isActive() || FBGA.runner.isActive()) return;
      const settings = opts.settings;
      const s = (this.state = {
        status: "RUNNING", done: 0, skipped: 0, failed: 0, scanned: 0, limit: settings.maxTasksPerSession,
        total: opts.only ? opts.only.size : 0,
        log: [],
        tracker: FBGA.targets.createTracker(),
        message: "Đang chuẩn bị…", processed: new Set(), processedEls: new WeakSet(), stop: false, hitLimit: false, cooldownUntil: 0,
      });
      this._emit();
      const gate = await this._gate(settings);
      if (!gate.ok) return this._finish(s, "BLOCKED", gate.message, { endedAt: (await FBGA.storage.get(K().SESSION, {})).endedAt || Date.now() });
      try {
        this._msg(s, "Cuộn lên đầu trang, rồi tìm bài từ trên xuống…");
        g.scrollTo({ top: 0, behavior: "instant" });
        await F().sleep(700);
        await this._loop(s, opts);
      } catch (e) {
        console.error("[FBGA]", e);
        await this._finish(s, "STOPPED", "Dừng vì lỗi: " + (e.message || e));
      }
    },

    async _warnStop(s, settings) {
      s.cooldownUntil = Date.now() + settings.cooldownMin * 60000;
      if (FBGA.runner.isActive()) FBGA.runner.cancel();
      await this._finish(s, "BLOCKED", `Facebook đang hiển thị cảnh báo/hạn chế. Đã dừng và đặt cooldown ${settings.cooldownMin} phút — hãy xử lý trực tiếp trên Facebook.`);
    },

    async _loop(s, opts) {
      const { settings, template } = opts;
      for (;;) {
        if (s.stop) return this._finish(s, "STOPPED", "Bạn đã dừng.");
        if (s.done >= s.limit) {
          s.hitLimit = true;
          return this._finish(s, "DONE", `Đã đạt giới hạn ${s.limit} bình luận/phiên. Nghỉ ${settings.sessionBreakMin} phút trước phiên sau.`);
        }
        if (opts.only && s.scanned >= opts.only.size) return this._finish(s, "DONE", "Đã xử lý hết các bài đã chọn.");
        if (s.scanned >= MAX_SCANNED) return this._finish(s, "DONE", `Đã xét ${MAX_SCANNED} bài — dừng để an toàn.`);
        await this._waitIfPaused(s);
        if (s.stop) continue;
        if (FBGA.context.detect().groupId !== opts.groupId) return this._finish(s, "STOPPED", "Bạn đã chuyển sang trang khác nên tác vụ dừng.");
        if (R().findFirst("block_warning")) return this._warnStop(s, settings);

        this._msg(s, "Đang tìm bài tiếp theo…");
        const target = await this._findNext(s, opts.only);
        if (s.stop) continue;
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

        this._msg(s, `Bài ${s.scanned}: đang điền bình luận…`);
        await FBGA.runner.start({
          mode: "COMMENT", template, composed, groupName: opts.groupName, groupId: opts.groupId, target, postKey: target.key,
        });
        const final = await this._waitRun(s);
        if (s.warn) return this._warnStop(s, settings);
        if (!final) return this._finish(s, "STOPPED", "Tác vụ đã bị đặt lại.");

        if (final.status === "FAILED" && final.errorCode === "NOT_EMPTY") {
          // Ô bình luận đang có chữ: không báo lỗi, không bỏ bài — dừng chờ bạn xóa rồi bấm Tiếp tục (thử lại đúng bài này).
          s.processed.delete(target.key);
          s.processedEls.delete(target.el);
          s.scanned--;
          s.status = "PAUSED";
          s.message = "Ô bình luận đang có nội dung. Hãy xóa nội dung trong ô đó rồi bấm “Tiếp tục”.";
          this._emit();
          continue;
        }

        s.log.push({
          label: target.label,
          state: final.status === "COMPLETED" ? "DONE" : final.status === "CANCELLED" ? "SKIPPED" : "FAILED",
          note: final.status === "FAILED" ? final.error : final.status === "CANCELLED" ? "Bạn bỏ qua / không gửi" : "",
        });
        if (final.status === "COMPLETED") {
          s.done++;
          if (s.done < s.limit) await this._delay(s, rand(settings.minDelaySec, settings.maxDelaySec));
        } else if (final.status === "CANCELLED") {
          s.skipped++;
          await this._delay(s, 1);
        } else if (final.status === "FAILED") {
          s.failed++;
          if (final.errorCode !== "STALE_TARGET") return this._finish(s, "STOPPED", "Dừng vì lỗi: " + final.error);
        }
      }
    },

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

    async _delay(s, sec) {
      let left = Math.round(sec * 1000);
      while (left > 0 && !s.stop) {
        if (s.status === "PAUSED") {
          await F().sleep(300);
          continue;
        }
        s.status = "WAITING";
        this._msg(s, `Nghỉ ${Math.ceil(left / 1000)}s trước bài tiếp theo…`, true);
        const step = Math.min(1000, left);
        await F().sleep(step);
        left -= step;
      }
      if (!s.stop && s.status !== "PAUSED") s.status = "RUNNING";
      this._emit();
    },

    _scrollBy(px) {
      g.scrollBy({ top: px, behavior: "instant" });
    },

    // Bài chưa xử lý nằm trên cùng trong DOM; hết thì cuộn xuống để nạp thêm.
    async _findNext(s, only) {
      let idle = 0;
      for (let i = 0; i < 60 && !s.stop; i++) {
        await this._waitIfPaused(s);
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
