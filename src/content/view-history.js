// Tab LỊCH SỬ: danh sách tác vụ, lọc, xuất JSON, xóa.
(function (g) {
  const FBGA = g.FBGA;
  const { h, icon } = FBGA.dom;

  const STATUS_LABEL = {
    PENDING: "Đang chuẩn bị", READY_FOR_REVIEW: "Chờ xác nhận", CONFIRMED: "Đã bấm gửi",
    COMPLETED: "Hoàn tất", FAILED: "Lỗi", CANCELLED: "Hủy / bỏ qua",
  };
  const TYPE_LABEL = { POST: "Đăng bài", COMMENT: "Comment" };

  function filterHistory(list, f) {
    const q = (f.q || "").trim().toLowerCase();
    return list.filter((e) => {
      if (f.type !== "ALL" && e.type !== f.type) return false;
      if (f.status !== "ALL" && e.status !== f.status) return false;
      if (q && !`${e.groupName} ${e.templateName} ${e.summary} ${e.error || ""}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }

  const fmtTime = (iso) => {
    const d = new Date(iso);
    return isNaN(d) ? "" : d.toLocaleString("vi-VN", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  };

  FBGA.views = FBGA.views || {};
  FBGA.views.historyFilter = filterHistory;
  FBGA.views.history = function renderHistory(ctx) {
    const f = ctx.state.historyFilter;
    const all = ctx.state.history;
    const list = filterHistory(all, f);
    const shown = list.slice(0, f.limit);

    const select = (key, options) =>
      h(
        "select",
        { value: f[key], onChange: (e) => { f[key] = e.target.value; f.limit = 50; ctx.refresh(); } },
        options.map(([v, l]) => h("option", { value: v }, l))
      );

    const doExport = () => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([JSON.stringify(list, null, 2)], { type: "application/json" }));
      a.download = `fbga-history-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };

    const row = (e) =>
      h(
        "div",
        { class: "hist" },
        h(
          "div",
          { class: "hist-top" },
          h("span", {}, fmtTime(e.time)),
          h("span", { class: "tag" }, TYPE_LABEL[e.type] || e.type),
          h("span", { class: "badge " + e.status }, STATUS_LABEL[e.status] || e.status)
        ),
        h("div", { class: "hist-main" }, e.groupName || e.groupId || "(không rõ nhóm)"),
        e.templateName ? h("div", { class: "hist-sum" }, "Template: " + e.templateName) : null,
        e.summary ? h("div", { class: "hist-sum" }, e.summary) : null,
        e.error ? h("div", { class: "hist-err" }, e.error) : null,
        e.warnings && e.warnings.length ? h("div", { class: "hist-sum" }, "⚠ " + e.warnings[0]) : null
      );

    return h(
      "div",
      { style: "display:contents" },
      h(
        "section",
        { class: "card" },
        h("h2", {}, "Lịch sử tác vụ"),
        h(
          "div",
          { class: "row", style: "margin-bottom:8px" },
          select("type", [["ALL", "Mọi loại"], ["POST", "Đăng bài"], ["COMMENT", "Comment"]]),
          select("status", [["ALL", "Mọi trạng thái"], ...Object.entries(STATUS_LABEL)])
        ),
        h("input", {
          type: "text", placeholder: "Tìm theo nhóm, template, nội dung…", value: f.q,
          onChange: (e) => { f.q = e.target.value; f.limit = 50; ctx.refresh(); },
        }),
        h(
          "div",
          { class: "btn-row" },
          h("button", { class: "btn small", disabled: !list.length, onClick: doExport }, icon("file", 14), "Xuất JSON"),
          h("button", { class: "btn small danger", disabled: !all.length, onClick: () => ctx.clearHistory() }, icon("trash", 14), "Xóa lịch sử")
        ),
        h("p", { class: "hint", style: "padding-left: 6px;" }, `  ${list.length}/${all.length} tác vụ` + (all.length >= 200 ? " (lưu tối đa 200 dòng gần nhất)" : ""))
      ),
      h(
        "section",
        { class: "card" },
        shown.length ? shown.map(row) : h("div", { class: "empty" }, all.length ? "Không có dòng nào khớp bộ lọc." : "Chưa có tác vụ nào."),
        list.length > shown.length
          ? h("button", { class: "btn small block", onClick: () => { f.limit += 50; ctx.refresh(); } }, `Xem thêm (${list.length - shown.length})`)
          : null
      )
    );
  };
})(globalThis);
