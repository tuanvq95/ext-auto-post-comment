// Máy trạng thái 1 tác vụ (semi-auto): mở/tìm ô soạn -> điền -> CHỜ NGƯỜI DÙNG tự bấm gửi -> theo dõi.
// Extension KHÔNG BAO GIỜ tự bấm nút "Đăng"/"Đăng bình luận".
(function (g) {
  const FBGA = g.FBGA;
  const R = () => FBGA.registry;
  const F = () => FBGA.filler;
  const ACTIVE = ["PENDING", "READY_FOR_REVIEW", "CONFIRMED"];
  const WATCH_TIMEOUT = 30 * 60 * 1000;

  class RunError extends Error {
    constructor(msg, opts) {
      super(msg);
      opts = opts || {};
      this.code = opts.code || "ERROR";
      this.key = opts.key || null;
    }
  }
  const missing = (key) => {
    const def = R().getRegistry().elements[key];
    return new RunError(
      `Không tìm thấy: ${def ? def.desc : key}. Facebook có thể đã đổi giao diện — vào SETTINGS › "Nhận diện giao diện Facebook" để kiểm tra / chọn lại.`,
      { code: "ELEMENT_NOT_FOUND", key }
    );
  };

  const runner = {
    run: null,
    _subs: new Set(),
    _stop: null,
    _w: null,

    subscribe(fn) {
      this._subs.add(fn);
      return () => this._subs.delete(fn);
    },
    _emit() {
      this._subs.forEach((fn) => {
        try {
          fn(this.run);
        } catch (e) {
          console.error("[FBGA]", e);
        }
      });
    },
    isActive() {
      return !!this.run && ACTIVE.includes(this.run.status);
    },
    _set(run, status, patch) {
      if (this.run !== run) return;
      Object.assign(run, patch || {}, { status });
      if (!ACTIVE.includes(status)) run.endedAt = new Date().toISOString();
      this._emit();
      FBGA.history.update(run.id, { status, error: run.error || null, warnings: run.warnings });
    },
    _step(run, text) {
      if (this.run === run) {
        run.step = text;
        this._emit();
      }
    },
    _check(run) {
      if (this.run !== run || run.status !== "PENDING") throw new RunError("Đã dừng", { code: "ABORTED" });
    },

    async start(opts) {
      if (this.isActive()) return null;
      const { mode, template, composed, groupName, groupId, target } = opts;
      const run = {
        id: "run_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        mode,
        templateId: template.id,
        templateName: template.name,
        groupId: groupId || "",
        groupName: groupName || "",
        postKey: opts.postKey || (target && target.key) || "",
        hash: FBGA.history.hash(composed.fullText),
        summary: composed.fullText.replace(/\s+/g, " ").slice(0, 80),
        status: "PENDING",
        step: "Đang chuẩn bị…",
        error: null,
        errorKey: null,
        errorCode: null,
        warnings: [],
        needPermission: false,
        imagesAttached: 0,
        startedAt: new Date().toISOString(),
      };
      this.run = run;
      this._emit();
      await FBGA.history.add({
        id: run.id, time: run.startedAt, groupName: run.groupName, groupId: run.groupId, type: mode,
        templateId: run.templateId, templateName: run.templateName, postKey: run.postKey, hash: run.hash,
        status: "PENDING", summary: run.summary, error: null,
      });
      try {
        const w = mode === "POST" ? await this._preparePost(run, composed) : await this._prepareComment(run, composed, target);
        this._check(run);
        this._set(run, "READY_FOR_REVIEW", { step: "Đã điền nội dung. Hãy kiểm tra rồi TỰ BẤM “Đăng” trên Facebook." });
        this._watch(run, w);
      } catch (e) {
        if (e.code !== "ABORTED") {
          console.error("[FBGA]", e);
          this._set(run, "FAILED", { error: e.message || String(e), errorKey: e.key || null, errorCode: e.code, step: "Tác vụ thất bại." });
        }
      }
      return run;
    },

    _blockers() {
      if (/^\/(checkpoint|login|recover)/.test(location.pathname)) {
        throw new RunError("Facebook đang yêu cầu xác minh/đăng nhập. Tác vụ dừng lại — hãy xử lý trực tiếp trên Facebook.", { code: "BLOCKED" });
      }
      if (R().findFirst("block_warning")) {
        throw new RunError("Facebook đang hiển thị cảnh báo/hạn chế. Tác vụ dừng lại — hãy xử lý trực tiếp trên Facebook.", { code: "BLOCKED" });
      }
    },

    async _preparePost(run, composed) {
      this._blockers();
      this._step(run, "Đang mở hộp soạn bài…");
      let dlg = R().findFirst("post_dialog");
      if (!dlg) {
        const trig = R().findFirst("post_trigger");
        if (!trig) throw missing("post_trigger");
        trig.el.click();
        dlg = await F().waitFor(() => R().findFirst("post_dialog"), 6000);
        this._check(run);
        if (!dlg) throw missing("post_dialog");
      }
      let editor = await F().waitFor(() => R().findFirst("post_editor"), 5000);
      this._check(run);
      if (!editor) throw missing("post_editor");
      // Facebook hay dựng lại hộp soạn ngay khi vừa mở: chờ một chút rồi lấy lại phần tử mới nhất.
      await F().sleep(600);
      this._check(run);
      editor = R().findFirst("post_editor") || editor;
      dlg = R().findFirst("post_dialog") || dlg;
      await this._fillText(run, editor.el, composed);
      await this._attachImages(run, composed.images, { key: "post_file_input", photoKey: "post_photo_button", multiple: true });
      return { mode: "POST", dialogEl: dlg.el, editorEl: editor.el, text: composed.fullText };
    },

    async _prepareComment(run, composed, target) {
      this._blockers();
      if (!target || !target.el || !target.el.isConnected) {
        throw new RunError("Bài viết không còn trên màn hình. Hãy thử lại.", { code: "STALE_TARGET" });
      }
      const editorEl = target.el;
      this._step(run, "Đang chuẩn bị ô bình luận…");
      editorEl.scrollIntoView({ block: "center", behavior: "instant" });
      await F().sleep(300);
      this._check(run);
      const root = F().rootFor(editorEl);
      await this._fillText(run, editorEl, composed);
      await this._attachImages(run, composed.images, { key: "comment_file_input", photoKey: "comment_photo_button", multiple: false, root });
      await F().sleep(500);
      if (!R().findFirst("comment_submit", { root })) {
        run.warnings.push("Chưa thấy nút “Đăng bình luận” (nút chỉ hiện khi ô đang được focus). Bạn vẫn có thể nhấn Enter trong ô để gửi.");
      }
      return {
        mode: "COMMENT", editorEl, formEl: root, article: target.article || null,
        probe: composed.fullText.replace(/\s+/g, "").slice(0, 24),
      };
    },

    async _fillText(run, editorEl, composed) {
      if (!F().isEmpty(editorEl)) {
        throw new RunError("Ô soạn đang có nội dung (có thể là bản nháp cũ). Hãy xóa nội dung trong ô đó rồi tiếp tục — extension không ghi đè.", { code: "NOT_EMPTY" });
      }
      if (!composed.fullText) return;
      this._step(run, "Đang điền nội dung…");
      const r = await F().insertText(editorEl, composed.fullText);
      this._check(run);
      if (!r.ok) {
        const copied = await F().copyToClipboard(composed.fullText);
        throw new RunError(
          "Không tự điền được nội dung vào ô soạn." + (copied ? " Nội dung đã được sao chép — hãy bấm vào ô soạn và dán (Ctrl+V)." : ""),
          { code: "FILL_FAILED" }
        );
      }
    },

    async _attachImages(run, images, cfg) {
      if (!images || !images.length) return;
      this._step(run, "Đang đính kèm ảnh…");
      const list = cfg.multiple ? images : images.slice(0, 1);
      const find = () => R().findFirst(cfg.key, cfg.root ? { root: cfg.root } : undefined);
      let input = find();
      if (!input) {
        const b = R().findFirst(cfg.photoKey, cfg.root ? { root: cfg.root } : undefined);
        if (b) {
          b.el.click();
          input = await F().waitFor(find, 2500);
          this._check(run);
        }
      }
      if (!input) {
        run.warnings.push("Không tìm thấy ô nhận ảnh nên chưa đính kèm ảnh (kiểm tra mục “Nhận diện giao diện Facebook”).");
        return;
      }
      const files = [];
      for (let i = 0; i < list.length; i++) {
        try {
          files.push(await F().imageToFile(list[i], i));
        } catch (e) {
          run.warnings.push(`Bỏ qua ảnh ${i + 1}: ${e.message}`);
          if (e.code === "NO_PERMISSION") run.needPermission = true;
        }
        this._check(run);
      }
      if (!files.length) return;
      F().attachFiles(input.el, files);
      run.imagesAttached = files.length;
      await F().sleep(800);
    },

    // Bình luận đã xuất hiện dưới bài? (dự phòng khi không bắt được cú bấm nút gửi)
    _appeared(w) {
      return !!(w.article && w.article.isConnected && w.probe && w.article.textContent.replace(/\s+/g, "").includes(w.probe));
    },

    _watch(run, w) {
      const isPost = w.mode === "POST";
      const startedAt = Date.now();
      let bound = null;
      let finishing = false;
      let gone = 0;
      let refills = 0;
      const GONE_POLLS = 3;
      const onConfirm = () => {
        if (this.run === run && run.status === "READY_FOR_REVIEW") {
          this._set(run, "CONFIRMED", { step: "Bạn đã bấm gửi. Đang chờ Facebook xử lý…" });
        }
      };
      const onClick = (e) => e.isTrusted && onConfirm();
      const onKey = (e) => {
        if (!isPost && e.isTrusted && e.key === "Enter" && !e.shiftKey && !e.isComposing) onConfirm();
      };
      const bind = () => {
        const s = isPost ? R().findFirst("post_submit") : R().findFirst("comment_submit", { root: w.formEl });
        const el = s ? s.el : null;
        if (el !== bound) {
          if (bound) bound.removeEventListener("click", onClick, true);
          bound = el;
          if (bound) bound.addEventListener("click", onClick, true);
        }
      };
      w.editorEl.addEventListener("keydown", onKey, true);
      let timer = null;
      const finish = () => {
        clearInterval(timer);
        w.editorEl.removeEventListener("keydown", onKey, true);
        if (bound) bound.removeEventListener("click", onClick, true);
        if (this._stop === finish) this._stop = null;
        if (this._w === w) this._w = null;
      };
      timer = setInterval(async () => {
        if (finishing) return;
        if (this.run !== run || !ACTIVE.includes(run.status)) return finish();
        bind();
        let ended;
        if (isPost) {
          const dlgNow = R().findFirst("post_dialog");
          const edNow = R().findFirst("post_editor");
          if (dlgNow || edNow) {
            gone = 0;
            ended = false;
            if (dlgNow) w.dialogEl = dlgNow.el;
            if (edNow && edNow.el !== w.editorEl) {
              // Facebook dựng lại hộp soạn: bám theo ô mới; nếu ô mới trống thì điền lại (tối đa 2 lần)
              w.editorEl = edNow.el;
              if (run.status === "READY_FOR_REVIEW" && w.text && refills < 2 && F().isEmpty(edNow.el)) {
                refills++;
                await F().insertText(edNow.el, w.text);
              }
            }
          } else {
            gone++;
            ended = gone >= GONE_POLLS; // phải biến mất liên tục ~1.5s mới coi là đã đóng
          }
        } else ended = !w.editorEl.isConnected || F().isEmpty(w.editorEl);
        if (ended) {
          finishing = true;
          finish();
          let ok = run.status === "CONFIRMED";
          let how = "ô soạn đã đóng/trống sau khi bạn bấm gửi";
          if (!ok && !isPost) {
            await F().sleep(1500);
            if (this.run !== run || !ACTIVE.includes(run.status)) return;
            ok = this._appeared(w);
            how = "phát hiện bình luận đã xuất hiện dưới bài";
          }
          if (ok) this._set(run, "COMPLETED", { step: `Hoàn tất (ước lượng: ${how}).` });
          else this._set(run, "CANCELLED", { step: "Bạn đã đóng hộp soạn / xóa nội dung mà chưa gửi." });
        } else if (Date.now() - startedAt > WATCH_TIMEOUT) {
          finishing = true;
          finish();
          this._set(run, "CANCELLED", { step: "Hết thời gian chờ xác nhận (30 phút)." });
        }
      }, 500);
      this._stop = finish;
      this._w = w;
    },

    // Bỏ qua bài hiện tại: xóa nội dung đã điền (chỉ khi bạn chưa bấm gửi).
    skip() {
      const run = this.run;
      const w = this._w;
      if (!run || run.status !== "READY_FOR_REVIEW" || !w) return;
      if (this._stop) this._stop();
      try {
        if (w.editorEl.isConnected) {
          w.editorEl.focus();
          document.execCommand("selectAll");
          document.execCommand("delete");
        }
      } catch (e) {}
      this._set(run, "CANCELLED", { step: "Đã bỏ qua bài này (nội dung đã được xóa khỏi ô; ảnh đính kèm nếu có cần xóa tay).", skipped: true });
    },

    cancel() {
      if (!this.isActive()) return;
      const run = this.run;
      if (this._stop) this._stop();
      this._set(run, "CANCELLED", { step: "Bạn đã dừng tác vụ. Nội dung đã điền (nếu có) vẫn còn trên Facebook." });
    },

    reset() {
      if (this.isActive()) this.cancel();
      this.run = null;
      this._emit();
    },
  };

  FBGA.runner = runner;
})(globalThis);
