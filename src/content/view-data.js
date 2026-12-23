// Mục SETTINGS: "Sao lưu & khôi phục" + dung lượng lưu trữ.
(function (g) {
  const FBGA = g.FBGA;
  const { h, icon } = FBGA.dom;

  const fmtBytes = (b) => (b >= 1048576 ? (b / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(b / 1024)) + " KB");

  function download(text, name) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  FBGA.views = FBGA.views || {};
  FBGA.views.data = function renderData(ctx) {
    const B = FBGA.backup;
    const st = ctx.state;
    const o = st.importOpts;

    const withHistory = h("input", { type: "checkbox", checked: false });
    const doExport = async () => {
      const data = await B.exportData({ history: withHistory.checked });
      download(JSON.stringify(data, null, 2), `fbga-backup-${new Date().toISOString().slice(0, 10)}.json`);
      ctx.notify("Đã xuất tệp sao lưu");
    };

    const fileInput = h("input", {
      type: "file", accept: "application/json,.json", style: "display:none",
      onChange: async (e) => {
        const f = e.target.files && e.target.files[0];
        e.target.value = "";
        if (!f) return;
        if (f.size > 60 * 1024 * 1024) {
          st.importPreview = { name: f.name, result: { ok: false, errors: ["Tệp quá lớn (>60MB)."], warnings: [] } };
        } else {
          st.importPreview = { name: f.name, result: B.parse(await f.text()) };
        }
        ctx.refresh();
      },
    });

    const usage = h("span", {}, "…");
    try {
      chrome.storage.local.getBytesInUse(null).then((b) => (usage.textContent = fmtBytes(b)), () => (usage.textContent = "không rõ"));
    } catch (e) {
      usage.textContent = "không rõ";
    }

    let importCard = null;
    const imp = st.importPreview;
    if (imp) {
      const r = imp.result;
      const d = r.data;
      const select = (key, label) =>
        h(
          "label",
          { class: "field" },
          h("span", {}, label),
          h(
            "select",
            { value: o[key], onChange: (e) => (o[key] = e.target.value) },
            h("option", { value: "merge" }, "Gộp (giữ dữ liệu hiện có, ghi đè mục trùng)"),
            h("option", { value: "replace" }, "Thay thế toàn bộ"),
            h("option", { value: "skip" }, "Không nhập")
          )
        );
      const check = (key, label) =>
        h("label", { class: "switch" }, h("span", {}, label), h("input", { type: "checkbox", checked: o[key], onChange: (e) => (o[key] = e.target.checked) }));
      const doImport = async () => {
        if (o.templates === "replace" && d.templates && !confirm("Thay thế TOÀN BỘ template hiện có bằng nội dung trong tệp?")) return;
        if (o.history === "replace" && d.history && !confirm("Thay thế TOÀN BỘ lịch sử hiện có?")) return;
        const res = await B.apply(d, o);
        st.importPreview = null;
        await ctx.afterImport();
        ctx.notify(`Đã nhập: ${res.templates} template${res.settings ? ", cấu hình" : ""}${res.selectors ? ", nhận diện" : ""}${res.history ? `, ${res.history} dòng lịch sử` : ""}`);
      };
      importCard = h(
        "div",
        { style: "margin-top:10px" },
        h("p", { class: "hint", style: "margin:0 0 6px" }, "Tệp: ", h("b", {}, imp.name)),
        r.errors.length ? h("div", { class: "error-box", style: "display:block" }, h("ul", {}, r.errors.map((e) => h("li", {}, e)))) : null,
        r.warnings.length ? h("ul", { class: "warn-list" }, r.warnings.slice(0, 8).map((w) => h("li", {}, w))) : null,
        r.ok
          ? [
              h("p", { class: "hint", style: "margin:6px 0" },
                `Trong tệp: ${d.templates ? d.templates.length + " template" : "không có template"} · ${d.settings ? "cấu hình" : "không có cấu hình"} · ${d.selectors ? "cấu hình nhận diện" : "không có nhận diện"} · ${d.history ? d.history.length + " dòng lịch sử" : "không có lịch sử"}`),
              d.templates ? select("templates", "Template") : null,
              d.settings ? check("settings", "Nhập cấu hình tác vụ") : null,
              d.selectors ? check("selectors", "Nhập cấu hình nhận diện Facebook") : null,
              d.history ? select("history", "Lịch sử") : null,
              h("div", { class: "actions" }, h("button", { class: "btn", onClick: () => { st.importPreview = null; ctx.refresh(); } }, "Hủy"), h("button", { class: "btn primary", onClick: doImport }, "Nhập")),
            ]
          : h("button", { class: "btn small block", onClick: () => { st.importPreview = null; ctx.refresh(); } }, "Đóng")
      );
    }

    return h(
      "section",
      { class: "card" },
      h("h2", {}, "Sao lưu & khôi phục"),
      h("p", { class: "hint", style: "margin:0 0 8px" }, "Dữ liệu chỉ nằm trên máy bạn. Tệp sao lưu gồm template (kèm ảnh tải lên), cấu hình và (tùy chọn) lịch sử. Không chứa mật khẩu hay cookie Facebook."),
      h("label", { class: "switch" }, h("span", {}, "Kèm lịch sử tác vụ khi xuất"), withHistory),
      h(
        "div",
        { class: "btn-row" },
        h("button", { class: "btn small primary", onClick: doExport }, icon("file", 14), "Xuất JSON"),
        h("button", { class: "btn small", onClick: () => fileInput.click() }, icon("upload", 14), "Nhập từ JSON"),
        fileInput
      ),
      importCard,
      h("p", { class: "hint" }, "Dung lượng đang dùng: ", usage)
    );
  };
})(globalThis);
