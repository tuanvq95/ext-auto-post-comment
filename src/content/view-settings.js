// Tab SETTINGS: template POST/COMMENT (CRUD), cấu hình tác vụ, quản lý dữ liệu.
(function (g) {
  const FBGA = g.FBGA;
  const { h, icon } = FBGA.dom;

  FBGA.views = FBGA.views || {};
  FBGA.views.settings = function renderSettings(ctx) {
    if (ctx.state.editor) return FBGA.views.templateEditor(ctx);

    const { settings, templates } = ctx.state;
    const save = (patch) => ctx.saveSettings(patch);

    const iconBtn = (name, title, fn) => h("button", { class: "icon-btn", title, onClick: fn }, icon(name, 15));

    const row = (t) => {
      const snippet = t.description || t.content.replace(/\s+/g, " ").slice(0, 50) || "(không có nội dung)";
      return h(
        "div",
        { class: "tpl-item" + (t.enabled ? "" : " off") },
        h(
          "div",
          { class: "tpl-main" },
          h("div", { class: "tpl-name" }, t.name),
          h("div", { class: "tpl-meta" }, `${snippet} · ${t.images.length} ảnh · ${t.links.length} link`)
        ),
        h("input", {
          type: "checkbox",
          class: "mini-switch",
          title: "Bật/tắt template",
          checked: t.enabled,
          onChange: (e) => ctx.toggleTemplate(t.id, e.target.checked),
        }),
        iconBtn("edit", "Sửa", () => ctx.openEditor(t.type, t)),
        iconBtn("copy", "Nhân bản", () => ctx.duplicateTemplate(t.id)),
        iconBtn("trash", "Xóa", () => ctx.deleteTemplate(t.id))
      );
    };

    const templateSection = (type, title) => {
      const items = templates.filter((t) => t.type === type);
      return h(
        "section",
        { class: "card" },
        h(
          "div",
          { class: "card-head" },
          h("h2", {}, title),
          h("button", { class: "btn small", onClick: () => ctx.openEditor(type) }, icon("plus", 14), "Thêm")
        ),
        items.length ? h("div", { class: "tpl-list" }, items.map(row)) : h("div", { class: "empty" }, 'Chưa có template. Bấm "Thêm" để tạo.')
      );
    };

    const numberField = (label, key, min, max, unit) =>
      h(
        "label",
        { class: "field" },
        h("span", {}, `${label}${unit ? " (" + unit + ")" : ""}`),
        h("input", { type: "number", min, max, step: 1, value: settings[key], onChange: (e) => save({ [key]: e.target.value }) })
      );

    const toggle = (label, key) =>
      h(
        "label",
        { class: "switch" },
        h("span", {}, label),
        h("input", { type: "checkbox", checked: settings[key], onChange: (e) => save({ [key]: e.target.checked }) })
      );

    return h(
      "div",
      { style: "display:contents" },
      templateSection("POST", "Template đăng bài"),
      templateSection("COMMENT", "Template comment"),
      h(
        "section",
        { class: "card" },
        h("h2", {}, "Cấu hình tác vụ"),
        h(
          "label",
          { class: "field" },
          h("span", {}, "Chế độ mặc định"),
          h(
            "select",
            { value: settings.defaultMode, onChange: (e) => save({ defaultMode: e.target.value }) },
            h("option", { value: "POST" }, "Đăng bài (POST)"),
            h("option", { value: "COMMENT" }, "Comment (COMMENT)")
          )
        ),
        h("div", { class: "row" }, numberField("Nghỉ tối thiểu", "minDelaySec", 5, 3600, "giây"), numberField("Nghỉ tối đa", "maxDelaySec", 5, 3600, "giây")),
        h("div", { class: "row" }, numberField("Tác vụ tối đa/phiên", "maxTasksPerSession", 1, 50, ""), numberField("Nghỉ giữa phiên", "sessionBreakMin", 1, 1440, "phút")),
        numberField("Cooldown khi có cảnh báo", "cooldownMin", 1, 1440, "phút"),
        settings.defaultMode !== "COMMENT" &&
        h(
          "div",
          { style: "display:contents" },
          h("h2", {}, "Chế độ đăng nhiều nhóm cùng lúc"),
          h(
            "div",
            { class: "row" },
            numberField("Nghỉ tối thiểu", "groupDelayMinSec", 30, 3600, "giây"),
            numberField("Nghỉ tối đa", "groupDelayMaxSec", 30, 7200, "giây")
          ),
          numberField("Số nhóm tối đa mỗi phiên", "maxGroupsPerSession", 1, 20, "")
        ),
        h(
          "label",
          { class: "switch", title: "Extension không bao giờ tự bấm Đăng" },
          h("span", {}, "Xác nhận trước khi gửi (luôn bật)"),
          h("input", { type: "checkbox", checked: true, disabled: true })
        ),
        toggle("Kiểm tra nội dung trùng lặp", "duplicateDetection"),
      ),
      FBGA.views.selectors(ctx),
      FBGA.views.data(ctx),
      h(
        "section",
        { class: "card" },
        h("h2", {}, "Quản lý dữ liệu"),
        h("button", { class: "btn block", onClick: ctx.resetSettings }, icon("reset", 14), "Reset cấu hình về mặc định"),
        h("button", { class: "btn danger block", onClick: ctx.clearHistory }, icon("trash", 14), "Xóa lịch sử tác vụ")
      )
    );
  };
})(globalThis);
