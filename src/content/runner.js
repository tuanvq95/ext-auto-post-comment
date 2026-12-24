// Máy trạng thái 1 tác vụ: mở/tìm ô soạn -> điền -> gửi -> theo dõi.
//   PENDING -> CONFIRMED (tự bấm) -> COMPLETED
//   PENDING -> READY_FOR_REVIEW (chờ bạn bấm) -> CONFIRMED -> COMPLETED
//   Bất kỳ bước nào -> FAILED / CANCELLED
// autoSubmit bật: tự bấm "Đăng", tối đa 1 lần mỗi tác vụ. Không chắc chắn thì để bạn bấm.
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
    // ms. settle*: chờ Facebook ổn định / tải ảnh xong trước khi bấm. *Wait: thời gian chờ tối đa.
    timing: { settle: 1500, settleImage: 4000, settlePerExtraImage: 1500, buttonWait: 15000, buttonWaitImage: 90000, confirmWait: 90000, blockCheck: 1500 },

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
    // Đổi trạng thái, báo cho giao diện và ghi lịch sử. Bỏ qua nếu run đã bị thay thế.
    _set(run, status, patch) {
      if (this.run !== run) return;
      Object.assign(run, patch || {}, { status });
      if (!ACTIVE.includes(status)) run.endedAt = new Date().toISOString();
      this._emit();
      FBGA.history.update(run.id, { status, error: run.error || null, warnings: run.warnings });
    },
    // Cập nhật dòng mô tả. Chỉ emit khi chữ đổi: vòng chờ gọi liên tục sẽ vẽ lại sidebar và nuốt cú bấm nút.
    _step(run, text) {
      if (this.run === run && run.step !== text) {
        run.step = text;
        this._emit();
      }
    },
    // Gọi sau mỗi lần await: thoát ngay nếu người dùng đã dừng/đặt lại trong lúc chờ.
    _check(run) {
      if (this.run !== run || run.status !== "PENDING") throw new RunError("Đã dừng", { code: "ABORTED" });
    },

    // Chạy 1 tác vụ POST/COMMENT: ghi lịch sử -> điền nội dung -> gửi hoặc chờ.
    // opts.canSubmit(): false khi đang tạm dừng. opts.onSubmit(bool): đánh dấu/bỏ đánh dấu "đã bấm gửi".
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
        autoSubmitted: false,
        manualReason: null,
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
        if (opts.autoSubmit) await this._autoSubmit(run, w, composed, opts);
        else this._awaitUser(run, w);
      } catch (e) {
        if (e.code !== "ABORTED") {
          console.error("[FBGA]", e);
          this._set(run, "FAILED", { error: e.message || String(e), errorKey: e.key || null, errorCode: e.code, step: "Tác vụ thất bại." });
        }
      }
      return run;
    },

    // Chế độ chờ bạn bấm. Có reason nghĩa là đang bật tự đăng nhưng không đủ an toàn để bấm.
    _awaitUser(run, w, reason) {
      const step = reason ? `Không tự đăng: ${reason} Hãy kiểm tra rồi bấm “Đăng”.` : "Đã điền xong. Kiểm tra rồi bấm “Đăng”.";
      this._set(run, "READY_FOR_REVIEW", { step, manualReason: reason || null });
      this._watch(run, w);
    },

    // -> { el } nút gửi bấm được | { reason } không được tự bấm | {} chưa sẵn sàng, chờ tiếp
    _submitTarget(w, composed) {
      const isPost = w.mode === "POST";
      if (isPost) {
        const ed = R().findFirst("post_editor");
        if (ed) w.editorEl = ed.el;
      }
      // Người dùng bấm sang trang khác giữa chừng: tuyệt đối không bấm, tránh đăng nhầm nhóm.
      if (w.groupId && FBGA.context.detect().groupId !== w.groupId) return { reason: "bạn đã chuyển sang trang khác." };
      if (!w.editorEl.isConnected) return { reason: "ô soạn không còn trên trang." };
      const probe = composed.fullText.replace(/\s+/g, "").slice(0, 24);
      if (probe && !F().textOf(w.editorEl).replace(/\s+/g, "").includes(probe)) return { reason: "nội dung trong ô soạn không còn khớp." };
      const hit = isPost ? R().findFirst("post_submit") : R().findFirst("comment_submit", { root: w.formEl });
      if (!hit || hit.el.disabled || hit.el.getAttribute("aria-disabled") === "true") return {};
      return { el: hit.el };
    },

    // Đợi tới khi được phép bấm gửi. Trả về { el } hoặc { reason } (chuyển sang chờ bạn).
    async _waitSubmit(run, w, composed, opts) {
      const t = this.timing;
      // 1) Điều kiện loại ngay
      const images = composed.images || [];
      const expected = w.mode === "POST" ? images.length : Math.min(images.length, 1); // comment chỉ nhận 1 ảnh
      if (run.imagesAttached < expected) return { reason: "chưa đính kèm đủ ảnh." };
      if (w.mode === "COMMENT" && !composed.fullText) return { reason: "bình luận chỉ có ảnh nên không xác nhận được kết quả." };
      // Đăng 1 nhóm không qua giới hạn phiên nên phải tự kiểm tra cooldown ở đây.
      const session = await FBGA.storage.get(FBGA.STORAGE_KEYS.SESSION, {});
      if (session.cooldownUntil > Date.now()) return { reason: "đang cooldown sau cảnh báo của Facebook." };

      // 2) Chờ Facebook ổn định (có ảnh thì chờ lâu hơn để tải lên)
      this._step(run, "Chuẩn bị tự đăng…");
      await F().sleep(expected ? t.settleImage + t.settlePerExtraImage * (expected - 1) : t.settle);

      // 3) Chờ nút "Đăng" bật; thời gian tạm dừng không tính vào hạn chờ
      const wait = expected ? t.buttonWaitImage : t.buttonWait;
      let deadline = Date.now() + wait;
      for (;;) {
        this._check(run);
        if (opts.canSubmit && !opts.canSubmit()) {
          this._step(run, "Đang tạm dừng — bấm “Tiếp tục” để đăng.");
          await F().sleep(300);
          deadline = Date.now() + wait;
          continue;
        }
        this._blockers();
        if (w.mode === "COMMENT" && w.editorEl.isConnected) w.editorEl.focus(); // nút gửi chỉ hiện khi ô được focus
        const target = this._submitTarget(w, composed);
        if (target.el || target.reason) return target;
        if (Date.now() >= deadline) return { reason: "không tìm thấy nút “Đăng” đang bật." };
        await F().sleep(300);
      }
    },

    // Tự bấm gửi. Thứ tự bắt buộc: đánh dấu -> kiểm tra lại -> theo dõi -> bấm.
    async _autoSubmit(run, w, composed, opts) {
      w.groupId = run.groupId;
      const ready = await this._waitSubmit(run, w, composed, opts);
      this._check(run);
      if (ready.reason) return this._awaitUser(run, w, ready.reason);

      // Ghi dấu "đã gửi" TRƯỚC khi bấm: trang tải lại giữa chừng cũng không đăng lại lần hai.
      const mark = async (value) => {
        await FBGA.history.update(run.id, { submitted: value });
        if (opts.onSubmit) await opts.onSubmit(value);
      };
      await mark(true);
      // Trong lúc ghi có thể đã bị dừng / tạm dừng / Facebook dựng lại nút => kiểm tra lần cuối.
      const stopped = this.run !== run || run.status !== "PENDING";
      const last = stopped || (opts.canSubmit && !opts.canSubmit()) ? {} : this._submitTarget(w, composed);
      if (!last.el) {
        await mark(false);
        this._check(run);
        return this._awaitUser(run, w, last.reason || "trạng thái trang vừa thay đổi.");
      }
      run.autoSubmitted = true;
      this._watch(run, w);
      this._set(run, "CONFIRMED", { step: "Đã tự bấm “Đăng”. Đang chờ Facebook xử lý…" });
      last.el.click();
    },

    // Ném lỗi BLOCKED khi Facebook đòi xác minh hoặc đang cảnh báo.
    _blockers() {
      if (/^\/(checkpoint|login|recover)/.test(location.pathname)) {
        throw new RunError("Facebook đang yêu cầu xác minh/đăng nhập. Tác vụ dừng lại — hãy xử lý trực tiếp trên Facebook.", { code: "BLOCKED" });
      }
      if (R().findFirst("block_warning")) {
        throw new RunError("Facebook đang hiển thị cảnh báo/hạn chế. Tác vụ dừng lại — hãy xử lý trực tiếp trên Facebook.", { code: "BLOCKED" });
      }
    },

    // Mở hộp soạn bài (nếu chưa mở), điền chữ và ảnh. Trả về thông tin để theo dõi.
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

    // Cuộn tới ô bình luận của bài đích, điền chữ và ảnh.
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

    // Chỉ điền vào ô trống (không ghi đè bản nháp). Điền lỗi thì sao chép vào clipboard.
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

    // Tìm ô nhận file (bấm nút Ảnh nếu cần) rồi gắn ảnh. Ảnh lỗi chỉ cảnh báo, không dừng tác vụ.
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

    // Poll mỗi 500ms: bám nút gửi, phát hiện ô soạn đóng/trống để kết luận, xử lý quá hạn.
    _watch(run, w) {
      const isPost = w.mode === "POST";
      const startedAt = Date.now();
      let bound = null;
      let finishing = false;
      let gone = 0;
      let refills = 0;
      let unconfirmed = false;
      const GONE_POLLS = 3;
      const onConfirm = () => {
        if (this.run === run && run.status === "READY_FOR_REVIEW") {
          this._set(run, "CONFIRMED", { step: "Bạn đã bấm gửi. Đang chờ Facebook xử lý…" });
        }
      };
      // isTrusted: chỉ nhận thao tác thật của người dùng (cú tự bấm đã đặt CONFIRMED trước đó).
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
              // Đã tự bấm gửi thì KHÔNG điền lại, tránh đăng trùng.
              if (run.status === "READY_FOR_REVIEW" && !run.autoSubmitted && w.text && refills < 2 && F().isEmpty(edNow.el)) {
                refills++;
                await F().insertText(edNow.el, w.text);
              }
            }
          } else {
            gone++;
            ended = gone >= GONE_POLLS; // phải biến mất liên tục ~1.5s mới coi là đã đóng
          }
        } else {
          // Comment chỉ có ảnh (không probe): ô luôn trống, nên chỉ coi là xong khi đã bấm gửi.
          ended = !w.editorEl.isConnected || (!!(w.probe || run.status === "CONFIRMED") && F().isEmpty(w.editorEl));
        }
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
          if (ok && run.autoSubmitted) {
            // Không có người nhìn màn hình: chờ thêm để bắt cảnh báo của Facebook trước khi đi tiếp.
            await F().sleep(this.timing.blockCheck);
            if (this.run !== run || !ACTIVE.includes(run.status)) return;
            if (R().findFirst("block_warning")) {
              return this._set(run, "FAILED", { error: "Facebook hiển thị cảnh báo/hạn chế sau khi đăng.", errorCode: "BLOCKED", step: "Tác vụ thất bại." });
            }
          }
          const notSent = run.autoSubmitted
            ? "Đã bấm “Đăng” nhưng chưa xác nhận được — kiểm tra trên Facebook trước khi đăng lại."
            : "Đã đóng hộp soạn / xóa nội dung, chưa gửi.";
          if (ok) this._set(run, "COMPLETED", { step: `Hoàn tất (ước lượng: ${how}).` });
          else this._set(run, "CANCELLED", { step: notSent });
        } else if (run.autoSubmitted && !unconfirmed && run.status === "CONFIRMED" && Date.now() - startedAt > this.timing.confirmWait) {
          // Bấm rồi mà Facebook không phản hồi: không bấm lại, chuyển cho người dùng quyết định.
          unconfirmed = true;
          const reason = "Facebook chưa phản hồi — kiểm tra bài đã lên chưa rồi mới bấm lại.";
          this._set(run, "READY_FOR_REVIEW", { step: "Cần bạn kiểm tra: " + reason, manualReason: reason });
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

    // Dừng tác vụ, giữ nguyên nội dung đã điền.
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
