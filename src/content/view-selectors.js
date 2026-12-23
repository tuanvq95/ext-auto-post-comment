// Mục SETTINGS: "Nhận diện giao diện Facebook" – kiểm tra, chọn lại, chỉnh JSON.
(function (g) {
  const FBGA = g.FBGA;
  const { h, icon } = FBGA.dom;

  FBGA.views = FBGA.views || {};
  FBGA.views.selectors = function renderSelectors(ctx) {
    const R = FBGA.registry;
    const errBox = h("div", { class: "error-box" });
    const showErrors = (list) => {
      errBox.replaceChildren(h("ul", {}, list.map((e) => h("li", {}, e))));
      errBox.style.display = list.length ? "block" : "none";
    };

    const check = async () => {
      ctx.notify("Đang kiểm tra…", "warn");
      const out = await R.healthCheckSmart();
      ctx.state.health = out;
      const bad = out.filter((r) => (r.status === "missing" && !r.optional) || r.status === "alert").length;
      ctx.notify(bad ? `${bad} mục cần chú ý` : "Nhận diện ổn", bad ? "warn" : "ok");
      ctx.refresh();
    };

    const diagnose = async () => {
      const txt = FBGA.targets.diagnose();
      ctx.state.diag = txt;
      let copied = false;
      try {
        await navigator.clipboard.writeText(txt);
        copied = true;
      } catch (e) { }
      ctx.notify(copied ? "Đã sao chép báo cáo chẩn đoán" : "Đã tạo báo cáo chẩn đoán", "ok");
      ctx.refresh();
    };

    const pick = async (key) => {
      const def = R.getRegistry().elements[key];
      // Nút "Đăng bình luận" chỉ hiện khi ô bình luận đang focus => focus sẵn trước khi chọn.
      if (def.scope === "comment_form") {
        const el = await R.focusCommentEditor();
        if (!el) return ctx.notify("Chưa thấy ô bình luận nào trên trang. Cuộn tới một bài có ô bình luận rồi thử lại.", "err");
      }
      ctx.notify("Bấm vào phần tử trên Facebook (Esc để hủy)", "warn");
      const el = await FBGA.picker.start({ kind: def.kind, desc: def.desc });
      if (!el) return ctx.notify("Đã hủy chọn");
      const cand = R.buildCandidate(def.kind, el, key);
      if (!cand) return ctx.notify("Không tạo được mẫu nhận diện từ phần tử này", "err");
      if (!R.testCandidate(key, cand, el)) return ctx.notify("Mẫu mới không khớp lại đúng phần tử — thử chọn phần tử khác", "err");
      const res = await R.addCandidate(key, cand);
      if (!res.ok) return ctx.notify(res.errors[0], "err");
      ctx.state.health = R.healthCheck();
      ctx.notify("Đã cập nhật nhận diện");
      ctx.refresh();
    };

    const rows = (ctx.state.health || []).map((r) => {
      let mark = "✗";
      let meta;
      if (r.status === "ok") {
        mark = "✓";
        meta = r.absentOk ? "Không có cảnh báo (bình thường)" : `Khớp (mẫu #${r.index + 1}, ${r.count} phần tử)`;
      } else if (r.status === "alert") {
        mark = "!";
        meta = "Facebook đang hiện cảnh báo — hãy xử lý trực tiếp trên Facebook";
      } else if (r.status === "blocked") {
        mark = "–";
        meta = "Chưa kiểm tra được — cần: " + r.when;
      } else {
        mark = r.optional ? "○" : "✗";
        meta = "Không tìm thấy — cần: " + r.when;
      }
      return h(
        "div",
        { class: "hrow " + r.status + (r.optional ? " opt" : "") },
        h("span", { class: "hmark" }, mark),
        h("div", { class: "hmain" }, h("div", { class: "hname" }, r.desc), h("div", { class: "hmeta" }, meta)),
        r.pickable ? h("button", { class: "btn small", onClick: () => pick(r.key) }, "Chọn lại") : null
      );
    });

    const jsonTa = h("textarea", { class: "mono", rows: 10, spellcheck: false, value: JSON.stringify(R.getRegistry(), null, 2) });
    const saveJson = async () => {
      let obj;
      try {
        obj = JSON.parse(jsonTa.value);
      } catch (e) {
        return showErrors(["JSON không hợp lệ: " + e.message]);
      }
      const res = await R.save(obj);
      if (!res.ok) return showErrors(res.errors);
      showErrors([]);
      ctx.state.health = null;
      ctx.notify("Đã lưu cấu hình nhận diện");
      ctx.refresh();
    };
    const download = () => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([jsonTa.value], { type: "application/json" }));
      a.download = "fbga-selectors.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };
    const fileInput = h("input", {
      type: "file",
      accept: "application/json,.json",
      style: "display:none",
      onChange: async (e) => {
        const f = e.target.files && e.target.files[0];
        e.target.value = "";
        if (f) jsonTa.value = await f.text();
      },
    });
    const doReset = async () => {
      if (!confirm("Đưa cấu hình nhận diện về mặc định của extension?")) return;
      await R.reset();
      ctx.state.health = null;
      ctx.notify("Đã về mặc định");
      ctx.refresh();
    };

    return h(
      "section",
      { class: "card" },
      h("h2", {}, "Nhận diện giao diện Facebook"),
      h(
        "p",
        { class: "hint", style: "margin:0 0 8px" },
        "Extension tự nhận diện nút và ô nhập trên Facebook. Nếu Facebook thay đổi khiến Extension không nhận diện được, hãy nhấn “Kiểm tra” rồi nhấn “Chọn lại” tại mục bị lỗi. Lưu ý: Cần mở hộp soạn nội dung hoặc mở ô bình luận của bài viết trước khi kiểm tra."
      ),
      R.isOutdated()
        ? h("div", { class: "pv-warn", style: "margin-bottom:8px" }, "Extension có bản nhận diện mặc định mới hơn cấu hình của bạn. Bấm “Về mặc định” để dùng bản mới (sẽ mất phần bạn đã chọn lại).")
        : null,
      h(
        "div",
        { class: "btn-row", style: "margin:0 0 8px" },
        h("button", { class: "btn small primary", onClick: check }, icon("eye", 14), "Kiểm tra"),
        h("button", { class: "btn small", onClick: doReset }, icon("reset", 14), "Reset"),
        h("button", { class: "btn small", onClick: diagnose }, icon("file", 14), "Chẩn đoán")
      ),
      ctx.state.diag
        ? h(
          "div",
          {},
          h("p", { class: "hint", style: "margin:0 0 4px" }, "Cuộn tới khu vực có các bài rồi bấm “Chẩn đoán”. Báo cáo chỉ gồm cấu trúc trang (nhãn ô có thể chứa tên tài khoản); đã tự sao chép, bạn dán gửi lại khi cần."),
          h("textarea", { class: "mono", rows: 8, readonly: true, value: ctx.state.diag })
        )
        : null,
      ctx.state.health && ctx.state.health.focused
        ? h("p", { class: "hint", style: "margin:0 0 6px" }, "Extension đã tự động mở ô nhập bình luận để kiểm tra nút “Đăng bình luận”, vì nút này chỉ hiển thị sau khi bạn bấm vào ô bình luận.")
        : null,
      ctx.state.health ? h("div", {}, rows) : h("div", { class: "empty" }, "Chưa kiểm tra. Bấm “Kiểm tra” để hiển thị."),
      h(
        "details",
        {},
        h("summary", {}, "Nâng cao: chỉnh JSON"),
        errBox,
        jsonTa,
        h(
          "div",
          { class: "btn-row" },
          h("button", { class: "btn small primary", onClick: saveJson }, "Lưu JSON"),
          h("button", { class: "btn small", onClick: download }, icon("file", 14), "Tải xuống"),
          h("button", { class: "btn small", onClick: () => fileInput.click() }, icon("upload", 14), "Nhập từ file"),
          fileInput
        )
      )
    );
  };
})(globalThis);
