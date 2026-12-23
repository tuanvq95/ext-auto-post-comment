// Tab TASK. POST: "Nhóm hiện tại" hoặc "Nhiều nhóm". COMMENT: "Danh sách đã chọn" hoặc "Tất cả từ trên xuống".
// Mọi trường hợp: extension điền sẵn, BẠN tự bấm "Đăng".
(function (g) {
  const FBGA = g.FBGA;
  const { h, icon } = FBGA.dom;

  const LABELS = {
    PENDING: "Đang chuẩn bị", READY_FOR_REVIEW: "Chờ bạn xác nhận", CONFIRMED: "Đã bấm gửi",
    COMPLETED: "Hoàn tất", FAILED: "Lỗi", CANCELLED: "Đã hủy / bỏ qua",
  };
  const WALK_LABELS = { RUNNING: "Đang chạy", PAUSED: "Tạm dừng", WAITING: "Đang nghỉ giữa bài", DONE: "Hoàn tất", STOPPED: "Đã dừng", BLOCKED: "Bị chặn" };
  const WALK_BADGE = { RUNNING: "PENDING", WAITING: "PENDING", PAUSED: "READY_FOR_REVIEW", DONE: "COMPLETED", STOPPED: "CANCELLED", BLOCKED: "FAILED" };
  const ITEM_MARK = { DONE: "✓", ACTIVE: "…", REVIEW: "⏳", SKIPPED: "–", FAILED: "✗", PENDING: "○" };

  function segmented(items, current, locked, onPick) {
    return h(
      "div",
      { class: "segmented" },
      items.map(([value, label, ic]) =>
        h("button", { class: current === value ? "active" : "", disabled: locked, onClick: () => onPick(value) }, ic ? icon(ic, 14) : null, label)
      )
    );
  }

  function runCard(run, ctx) {
    if (!run) return null;
    return h(
      "section",
      { class: "card" },
      h("h2", {}, "Trạng thái bài hiện tại"),
      h("span", { class: "badge " + run.status }, LABELS[run.status] || run.status),
      h("p", { class: "hint" }, run.step || ""),
      run.error
        ? h(
          "div",
          { class: "error-box", style: "display:block;margin:8px 0 0" },
          run.error,
          run.errorKey ? h("button", { class: "btn small block", onClick: () => ctx.setUi({ activeTab: "SETTINGS" }) }, icon("sliders", 14), "Mở “Nhận diện giao diện Facebook”") : null
        )
        : null,
      run.imagesAttached ? h("p", { class: "hint" }, `Đã đính kèm ${run.imagesAttached} ảnh — hãy kiểm tra ảnh đã tải xong trước khi đăng.`) : null,
      run.errorCode === "NOT_EMPTY" && !(FBGA.walker.isActive() || FBGA.multi.isActive())
        ? h("p", { class: "hint" }, "Xóa nội dung trong ô rồi bấm Bắt đầu để thử lại.")
        : null,
      run.warnings && run.warnings.length ? h("ul", { class: "warn-list" }, run.warnings.map((w) => h("li", {}, w))) : null,
      run.needPermission ? h("button", { class: "btn small block", onClick: () => ctx.openOptions() }, "Mở trang cấp quyền tải ảnh URL") : null
    );
  }

  function walkCard(walk) {
    if (!walk) return null;
    const total = walk.total ? ` / ${walk.total} bài đã chọn` : "";
    return h(
      "section",
      { class: "card" },
      h("h2", {}, walk.total ? "Chạy theo danh sách đã chọn" : "Chạy lần lượt từ trên xuống"),
      h("span", { class: "badge " + WALK_BADGE[walk.status] }, WALK_LABELS[walk.status]),
      h("p", { class: "hint" }, `Đã bình luận ${walk.done}/${walk.limit} · bỏ qua ${walk.skipped} · lỗi ${walk.failed} · đã xét ${walk.scanned}${total}`),
      h("p", { class: "hint", style: "margin-top:2px" }, walk.message || ""),
      (walk.log || []).slice(-20).map((it) =>
        h(
          "div",
          { class: "hrow" + (it.state === "FAILED" ? " missing" : it.state === "DONE" ? " ok" : " blocked") },
          h("span", { class: "hmark" }, ITEM_MARK[it.state] || "○"),
          h("div", { class: "hmain" }, h("div", { class: "hname" }, it.label.slice(0, 60)), it.note ? h("div", { class: "hmeta" }, it.note) : null)
        )
      )
    );
  }

  function multiCard(m) {
    if (!m) return null;
    return h(
      "section",
      { class: "card" },
      h("h2", {}, "Đăng nhiều nhóm"),
      h("span", { class: "badge " + WALK_BADGE[m.status] }, WALK_LABELS[m.status] || m.status),
      m.items.length ? h("p", { class: "hint" }, `Đã đăng ${m.done}/${m.limit} · nhóm ${Math.min(m.index + 1, m.items.length)}/${m.items.length}`) : null,
      h("p", { class: "hint", style: "margin-top:2px" }, m.message || ""),
      m.items.map((it) =>
        h(
          "div",
          { class: "hrow" + (it.state === "FAILED" ? " missing" : it.state === "DONE" ? " ok" : " blocked") },
          h("span", { class: "hmark" }, ITEM_MARK[it.state] || "○"),
          h("div", { class: "hmain" }, h("div", { class: "hname" }, it.name), it.note ? h("div", { class: "hmeta" }, it.note) : null)
        )
      )
    );
  }

  FBGA.views = FBGA.views || {};
  FBGA.views.task = function renderTask(ctx) {
    const { settings, ui, templates, task, context, run, walk, multi, collecting } = ctx.state;
    const mode = ui.mode || settings.defaultMode;
    const scopeMode = (ui.commentScope || "LIST") === "WALK" ? "WALK" : "LIST";
    const isWalk = mode === "COMMENT" && scopeMode === "WALK";
    const isList = mode === "COMMENT" && scopeMode === "LIST";
    const isMulti = mode === "POST" && ui.postScope === "MULTI";
    const walkActive = FBGA.walker.isActive();
    const multiActive = FBGA.multi.isActive();
    const active = FBGA.runner.isActive() || walkActive || multiActive || !!collecting;
    const selectedMap = ui.selected || {};
    const list = templates.filter((t) => t.type === mode && t.enabled);
    const tpl = list.find((t) => t.id === selectedMap[mode]) || list[0] || null;

    const tplId = tpl ? tpl.id : null;
    task.overrides = task.overrides || {};
    if (task.templateId !== tplId) {
      task.templateId = tplId;
      task.override = tplId && typeof task.overrides[tplId] === "string" ? task.overrides[tplId] : null; // nội dung chỉnh tạm đã lưu của template này
    }
    if (task.listGroupId !== context.groupId) {
      task.listItems = [];
      task.listSel = new Set();
      task.listGroupId = context.groupId;
    }
    const sel = task.listSel;
    const gsel = task.groupSel;
    const effGroup = () => (task.groupNameManual ? task.groupName : context.groupName || "");
    const firstSel = () => task.groupItems.find((x) => gsel.has(x.key));

    const pvHost = h("div");
    const composeFor = (name) => FBGA.templates.compose(tpl, { contentOverride: task.override, groupName: name, customText: task.customText });
    const compose = () => composeFor(isMulti ? (firstSel() ? firstSel().name : "(tên từng nhóm)") : effGroup());
    const refresh = () => {
      if (!tpl) return pvHost.replaceChildren(h("div", { class: "empty" }, "Chọn hoặc tạo template để xem trước."));
      pvHost.replaceChildren(FBGA.preview.build(compose()));
    };

    // ---- Template ----
    const templateCard = h(
      "section",
      { class: "card" },
      h("h2", {}, "Template"),
      list.length === 0
        ? h(
          "div",
          { class: "empty" },
          `Chưa có template ${mode === "POST" ? "đăng bài" : "comment"} nào được bật.`,
          h("button", { class: "btn small block", onClick: () => ctx.openEditor(mode) }, icon("plus", 14), "Tạo template")
        )
        : [
          h(
            "select",
            { value: tpl.id, disabled: active, onChange: (e) => ctx.setUi({ selected: { ...selectedMap, [mode]: e.target.value } }) },
            list.map((t) => h("option", { value: t.id }, t.name))
          ),
          tpl.description ? h("p", { class: "hint" }, tpl.description) : null,
        ]
    );

    let updateStart = () => { }; // gán lại sau khi nút Bắt đầu được tạo; gọi mỗi khi tick/bỏ tick

    // ---- Scope ----
    const scopeItems = [];
    if (!isMulti) {
      scopeItems.push(
        context.isGroup
          ? h("p", { class: "hint", style: "margin:0 0 8px" }, "Đang ở nhóm: ", h("b", {}, context.groupName || context.groupId))
          : h("div", { class: "pv-warn", style: "margin-bottom:8px" }, "Đây không phải trang nhóm Facebook. Hãy mở một nhóm (facebook.com/groups/…) để dùng.")
      );
    }
    if (mode === "POST") {
      scopeItems.push(h("div", { style: "margin-bottom:8px" }, segmented([["HERE", "Nhóm hiện tại"], ["MULTI", "Nhiều nhóm"]], isMulti ? "MULTI" : "HERE", active, (v) => ctx.setUi({ postScope: v }))));
    }
    if (mode === "COMMENT") {
      scopeItems.push(h("div", { style: "margin-bottom:8px" }, segmented([["LIST", "Danh sách đã chọn"], ["WALK", "Tất cả từ trên xuống"]], scopeMode, active, (v) => ctx.setUi({ commentScope: v }))));
    }
    if (!isMulti) {
      scopeItems.push(
        h(
          "label",
          { class: "field", style: "margin:0" },
          h("span", {}, "Tên nhóm cho {{group_name}}" + (task.groupNameManual ? " (nhập tay)" : " (tự nhận diện, có thể sửa)")),
          h("input", {
            type: "text", maxlength: 120, value: task.groupNameManual ? task.groupName : context.groupName || "",
            onInput: (e) => {
              task.groupName = e.target.value;
              task.groupNameManual = e.target.value.trim().length > 0;
              ctx.saveTask();
              refresh();
            },
          })
        )
      );
    }

    if (isMulti) {
      const items = task.groupItems;
      const countEl = h("b", {}, String(gsel.size));
      const overLimit = h("p", { class: "warn-list", style: "list-style:none;padding:0;margin:6px 0 0" });
      const updateCount = () => {
        countEl.textContent = String(gsel.size);
        updateStart();
        overLimit.textContent = gsel.size > settings.maxGroupsPerSession ? `Mỗi phiên tối đa ${settings.maxGroupsPerSession} nhóm — phần còn lại làm ở phiên sau (nhóm đã đăng xong sẽ tự được bỏ qua).` : "";
        refresh();
      };
      const row = (it, i) =>
        h(
          "label",
          { class: "target" },
          h("input", {
            type: "checkbox", checked: gsel.has(it.key), disabled: active,
            onChange: (e) => {
              if (e.target.checked) gsel.add(it.key);
              else gsel.delete(it.key);
              updateCount();
            },
          }),
          h("span", {}, `${i + 1}. ${it.name}` + (it.done ? "  ✓ đã đăng nội dung này" : ""))
        );
      scopeItems.push(
        h(
          "p",
          { class: "hint", style: "margin:0 0 6px" },
          `Quét danh sách nhóm ở trang chủ Facebook, chọn các nhóm cần đăng. Extension lần lượt mở từng nhóm, điền sẵn nội dung rồi chờ BẠN bấm “Đăng” ở từng nhóm. Nghỉ ${settings.groupDelayMinSec}~${settings.groupDelayMaxSec}s giữa các nhóm, tối đa ${settings.maxGroupsPerSession} nhóm/phiên.`
        ),
        h("div", { class: "btn-row" }, h("button", { class: "btn small", disabled: active || !tpl, onClick: () => ctx.scanGroups(composeFor) }, icon("eye", 14), "Quét nhóm trên trang này")),
        items.length
          ? [
            h(
              "div",
              { class: "btn-row" },
              h("button", { class: "btn small", disabled: active, onClick: () => { gsel.clear(); items.filter((x) => !x.done).forEach((x) => gsel.add(x.key)); ctx.refresh(); } }, "Chọn hết (chưa đăng)"),
              h("button", { class: "btn small", disabled: active, onClick: () => { gsel.clear(); ctx.refresh(); } }, "Bỏ chọn")
            ),
            h("p", { class: "hint", style: "margin:6px 0 0" }, "Đã chọn ", countEl, ` / ${items.length} nhóm`),
            overLimit,
            items.map(row),
          ]
          : h("p", { class: "hint" }, "Chưa có template, vui lòng tạo một template trước khi quét nhóm.")
      );
      updateCount();
    }

    if (isWalk) {
      scopeItems.push(
        h(
          "p",
          { class: "hint" },
          `Extension cuộn từ đầu trang xuống, lần lượt tới MỌI bài có ô bình luận, điền bình luận rồi chờ BẠN bấm “Đăng”. Nghỉ ${settings.minDelaySec}–${settings.maxDelaySec}s giữa các bài; tối đa ${settings.maxTasksPerSession} bình luận/phiên; tự bỏ qua bài đã bình luận bằng nội dung này.`
        )
      );
    }

    if (isList) {
      const items = task.listItems;
      const countEl = h("b", {}, String(sel.size));
      const overLimit = h("p", { class: "warn-list", style: "list-style:none;padding:0;margin:6px 0 0" });
      const updateCount = () => {
        countEl.textContent = String(sel.size);
        updateStart();
        overLimit.textContent = sel.size > settings.maxTasksPerSession ? `Mỗi phiên tối đa ${settings.maxTasksPerSession} bình luận — phần còn lại làm ở phiên sau (bài đã xong sẽ tự được bỏ qua).` : "";
      };
      const row = (it, i) =>
        h(
          "label",
          { class: "target" },
          h("input", {
            type: "checkbox", checked: sel.has(it.key), disabled: active,
            onChange: (e) => {
              if (e.target.checked) sel.add(it.key);
              else sel.delete(it.key);
              updateCount();
            },
          }),
          h("span", {}, `${i + 1}. ${it.label}` + (it.done ? "  ✓ đã bình luận (nội dung này)" : "")),
          h("button", { class: "icon-btn", title: "Xem bài này trên trang", onClick: (e) => { e.preventDefault(); ctx.viewPost(it.key); } }, icon("eye", 14))
        );
      scopeItems.push(
        h(
          "p",
          { class: "hint" },
          "Quét danh sách bài một lần, tick những bài cần bình luận. Extension chỉ đi tới các bài đã tick (theo thứ tự trên xuống), điền sẵn rồi chờ BẠN bấm “Đăng” ở từng bài."
        ),
        h(
          "label",
          { class: "field", style: "margin:0" },
          h("span", {}, "Quét tối đa (bài)"),
          h("input", {
            type: "number", min: 5, max: 100, value: task.collectMax, disabled: active,
            onChange: (e) => {
              task.collectMax = Math.min(100, Math.max(5, Math.round(Number(e.target.value)) || 30));
              e.target.value = task.collectMax;
              ctx.saveTask();
            },
          })
        ),
        h(
          "div",
          { class: "btn-row" },
          h("button", { class: "btn small", disabled: active || !tpl || !context.isGroup, onClick: () => ctx.collectPosts(compose) }, icon("eye", 14), "Quét danh sách bài"),
          collecting ? h("button", { class: "btn small danger", onClick: () => ctx.stopCollect() }, icon("stop", 14), "Dừng quét") : null
        ),
        collecting ? h("p", { class: "hint" }, `Đang quét… ${collecting.count} bài. Extension tự cuộn trang để nạp thêm bài (chỉ đọc, không gửi gì).`) : null,
        items.length
          ? [
            h(
              "div",
              { class: "btn-row" },
              h("button", { class: "btn small", disabled: active, onClick: () => { sel.clear(); items.filter((x) => !x.done).forEach((x) => sel.add(x.key)); ctx.refresh(); } }, "Chọn hết (chưa bình luận)"),
              h("button", { class: "btn small", disabled: active, onClick: () => { sel.clear(); ctx.refresh(); } }, "Bỏ chọn")
            ),
            h("p", { class: "hint", style: "margin:6px 0 0" }, "Đã chọn ", countEl, ` / ${items.length} bài`),
            overLimit,
            items.map(row),
          ]
          : collecting
            ? null
            : h("p", { class: "hint" }, "Chưa có danh sách. Bấm “Quét danh sách bài”.")
      );
      updateCount();
    }
    const scopeCard = h("section", { class: "card" }, h("h2", {}, "Phạm vi"), scopeItems);

    // ---- Content ----
    let contentCard = null;
    if (tpl) {
      const ta = h("textarea", {
        rows: 6, disabled: active, value: task.override != null ? task.override : tpl.content,
        onInput: (e) => {
          task.override = e.target.value;
          task.overrides[tpl.id] = e.target.value;
          ctx.saveTask();
          refresh();
        },
      });
      contentCard = h(
        "section",
        { class: "card" },
        h("h2", {}, "Nội dung"),
        ta,
        h("p", { class: "hint" }, "Chỉnh sửa ở đây chỉ áp dụng cho lần này, không đổi template. Biến: {{date}} {{datetime}} {{group_name}} {{custom_text}} {{links}} {{link1}}."),
        h(
          "label",
          { class: "field", style: "margin:8px 0 0" },
          h("span", {}, "Giá trị cho {{custom_text}}"),
          h("input", {
            type: "text", maxlength: 500, disabled: active, value: task.customText || "",
            onInput: (e) => {
              task.customText = e.target.value;
              ctx.saveTask();
              refresh();
            },
          })
        ),
        h(
          "button",
          {
            class: "btn small block", disabled: active,
            onClick: () => {
              task.override = null;
              delete task.overrides[tpl.id];
              ctx.saveTask();
              ta.value = tpl.content;
              refresh();
            },
          },
          icon("reset", 14),
          "Khôi phục nội dung gốc"
        )
      );
    }

    const previewCard = h("section", { class: "card" }, h("h2", {}, "Xem trước nội dung"), pvHost);
    refresh();

    // ---- Controls ----
    const computeBlock = () => {
      if (!tpl) return "Chưa chọn template.";
      if (collecting) return "Đang quét danh sách bài.";
      if (active) return multiActive ? "Đang đăng lần lượt các nhóm." : walkActive ? "Đang chạy lần lượt các bài." : "Đang có tác vụ chạy.";
      if (isMulti) return gsel.size === 0 ? "Hãy quét và tick ít nhất một nhóm." : "";
      if (!context.isGroup) return "Hãy mở một trang nhóm Facebook.";
      if (isList && sel.size === 0) return "Hãy quét và tick ít nhất một bài.";
      return "";
    };
    const DEFAULT_HINT = "Extension điền nội dung; bạn kiểm tra rồi tự bấm “Đăng” (hoặc Enter với bình luận). Tạm dừng/Tiếp tục dùng khi chạy nhiều bài hoặc nhiều nhóm.";

    const start = async () => {
      const composed = compose();
      if (composed.missing.length) return ctx.notify("Còn biến chưa có giá trị: " + composed.missing.map((k) => "{{" + k + "}}").join(", "), "warn");
      if (!composed.fullText && !composed.images.length) return ctx.notify("Nội dung đang trống.", "warn");
      if (isMulti) {
        return ctx.startMulti({
          template: tpl, override: task.override, customText: task.customText,
          items: task.groupItems.filter((x) => gsel.has(x.key)).map((x) => ({ key: x.key, name: x.name })),
        });
      }
      if (isWalk || isList) {
        return ctx.startWalk({
          template: tpl, getComposed: compose, groupName: effGroup(), groupId: context.groupId,
          only: isList ? new Set(sel) : undefined,
        });
      }
      if (settings.duplicateDetection) {
        const dup = await FBGA.history.isDuplicate({ type: mode, groupId: context.groupId, postKey: "", hash: FBGA.history.hash(composed.fullText) });
        if (dup) return ctx.notify("Nội dung này đã được đăng ở nhóm này (tắt “Kiểm tra trùng lặp” ở SETTINGS nếu muốn lặp lại).", "warn");
      }
      ctx.startRun({ mode, template: tpl, composed, groupName: effGroup(), groupId: context.groupId });
    };

    const startBtn = h("button", { class: "btn primary", disabled: !!computeBlock(), onClick: start }, icon("play", 14), "Bắt đầu");
    const hintEl = h("p", { class: "hint" }, computeBlock() || DEFAULT_HINT);
    updateStart = () => {
      const r = computeBlock();
      startBtn.disabled = !!r;
      hintEl.textContent = r || DEFAULT_HINT;
    };

    const canPause = (walkActive && walk && walk.status !== "PAUSED") || (multiActive && multi && multi.status === "RUNNING");
    const canResume = (walk && walk.status === "PAUSED") || (multi && multi.status === "PAUSED");
    const readyToSkip = (walkActive || multiActive) && run && run.status === "READY_FOR_REVIEW";

    return h(
      "div",
      { style: "display:contents" },
      h("section", { class: "card" }, h("h2", {}, "Chế độ"), segmented([["POST", "Đăng bài", "file"], ["COMMENT", "Comment", "chat"]], mode, active, (v) => ctx.setUi({ mode: v }))),
      templateCard,
      scopeCard,
      contentCard,
      previewCard,
      h(
        "section",
        { class: "card" },
        h("h2", {}, "Điều khiển tác vụ"),
        h(
          "div",
          { class: "controls" },
          h("button", { class: "btn", onClick: () => previewCard.scrollIntoView({ behavior: "smooth", block: "nearest" }) }, icon("eye", 14), "Preview"),
          startBtn,
          h("button", { class: "btn", disabled: !canPause, onClick: () => ctx.pauseWalk() }, icon("pause", 14), "Tạm dừng"),
          h("button", { class: "btn", disabled: !canResume, onClick: () => ctx.resumeWalk() }, icon("play", 14), "Tiếp tục"),
          h("button", { class: "btn danger", disabled: !(FBGA.runner.isActive() || walkActive || multiActive), onClick: () => ctx.stopRun() }, icon("stop", 14), "Dừng"),
          h("button", { class: "btn", disabled: !(run || walk || multi), onClick: () => ctx.resetRun() }, icon("reset", 14), "Reset")
        ),
        readyToSkip ? h("button", { class: "btn block", onClick: () => ctx.skipCurrent() }, icon("chevronRight", 14), "Bỏ qua mục này (xóa nội dung đã điền)") : null,
        hintEl
      ),
      multiCard(multi),
      walkCard(walk),
      runCard(run, ctx),
      h(
        "section",
        { class: "card" },
        h("h2", {}, "Giới hạn hiện tại"),
        h(
          "div",
          { class: "hint", style: "margin:0" },
          `Bình luận: nghỉ ${settings.minDelaySec}–${settings.maxDelaySec}s, tối đa ${settings.maxTasksPerSession}/phiên. Đăng nhiều nhóm: nghỉ ${settings.groupDelayMinSec}–${settings.groupDelayMaxSec}s, tối đa ${settings.maxGroupsPerSession} nhóm/phiên. Nghỉ giữa các phiên ${settings.sessionBreakMin} phút; cooldown ${settings.cooldownMin} phút khi Facebook cảnh báo.`
        )
      )
    );
  };
})(globalThis);
