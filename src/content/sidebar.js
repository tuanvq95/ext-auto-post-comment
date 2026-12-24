// Sidebar (bên phải): mount vào Shadow DOM, quản lý state + render.
(function (g) {
  const FBGA = g.FBGA;
  const { h, icon } = FBGA.dom;

  class Sidebar {
    constructor() {
      this.state = {
        settings: null,
        ui: null,
        templates: [],
        editor: null, // { mode: 'new'|'edit', draft }
        task: { templateId: null, override: null, customText: "", groupName: "", groupNameManual: false, targetId: null, listItems: [], listSel: new Set(), listGroupId: "", collectMax: 30, groupItems: [], groupSel: new Set(), overrides: {} },
        collecting: null, // chỉ trong bộ nhớ
        context: { isGroup: false, groupId: "", groupName: "", pageType: "other", url: "" },
        run: null,
        walk: null,
        multi: null,
        targets: [],
        health: null,
        history: [],
        historyFilter: { type: "ALL", status: "ALL", q: "", limit: 50 },
        importPreview: null,
        importOpts: { templates: "merge", settings: true, selectors: true, history: "merge" },
      };
      this._dirty = false;
      this.status = { text: "Sẵn sàng", kind: "ok" };
      this.statusTimer = null;
      this.host = null;
      this.app = null;
      this.body = null;
      this.footer = null;
    }

    async init() {
      const S = FBGA.storage;
      this.state.settings = await S.getSettings();
      this.state.ui = await S.getUi();
      this.state.templates = await FBGA.templates.list();
      const draft = await S.getTaskDraft(); // giữ lại giá trị đã nhập, danh sách quét và ô tick sau khi chuyển nhóm / tải lại trang
      Object.assign(this.state.task, draft, { groupSel: new Set(draft.groupSel), listSel: new Set(draft.listSel) });
      await FBGA.registry.load();
      this.state.context = FBGA.context.detect();
      this.state.run = FBGA.runner.run;
      await FBGA.multi.load();
      this.state.multi = FBGA.multi.state;
      await FBGA.walker.load();
      this.state.walk = FBGA.walker.state;
      this.mount();
      this.render();
      this.keepAlive();
      FBGA.context.watch((info) => {
        this.state.context = info;
        if (this.state.ui.activeTab === "TASK") this.renderBodyIfSafe();
      });
      FBGA.runner.subscribe((run) => {
        this.state.run = run;
        this.renderFooter();
        if (this.state.ui.activeTab === "TASK") this.renderBodyIfSafe();
        else if (this.state.ui.activeTab === "HISTORY" && run && !["PENDING", "READY_FOR_REVIEW", "CONFIRMED"].includes(run.status)) this.reloadHistory();
      });
      FBGA.multi.subscribe((multi, minor) => {
        this.state.multi = multi;
        this.renderFooter();
        if (minor) this.updateLive("multi", multi);
        else if (this.state.ui.activeTab === "TASK") this.renderBodyIfSafe();
      });
      FBGA.walker.subscribe((walk, minor) => {
        this.state.walk = walk;
        this.renderFooter();
        if (minor) this.updateLive("walk", walk);
        else if (this.state.ui.activeTab === "TASK") this.renderBodyIfSafe();
      });
      chrome.runtime.onMessage.addListener((msg) => {
        if (msg && msg.type === "FBGA_TOGGLE_SIDEBAR") this.toggle();
      });
      // Đang đăng nhiều nhóm và vừa chuyển sang trang nhóm kế tiếp => chạy tiếp.
      FBGA.multi.resumeOnLoad().catch((e) => console.error("[FBGA] resume failed:", e));
    }

    mount() {
      this.host = h("div", { id: "fbga-root" });
      const shadow = this.host.attachShadow({ mode: "open" });
      shadow.appendChild(h("style", {}, FBGA.styles));
      this.app = h("div", { class: "app" });
      this.app.addEventListener("focusout", (e) => {
        if (this._dirty && !e.relatedTarget) {
          this._dirty = false;
          setTimeout(() => this.renderBody(), 0);
        }
      });
      shadow.appendChild(this.app);
      document.documentElement.appendChild(this.host);
    }

    // Facebook là SPA, có thể dọn DOM => gắn lại nếu host bị gỡ.
    keepAlive() {
      new MutationObserver(() => {
        if (this.host && !this.host.isConnected) document.documentElement.appendChild(this.host);
      }).observe(document.documentElement, { childList: true });
    }

    ctx() {
      return {
        state: this.state,
        setUi: (p) => this.setUi(p),
        saveSettings: (p) => this.saveSettings(p),
        resetSettings: () => this.resetSettings(),
        clearHistory: () => this.clearHistory(),
        afterImport: () => this.afterImport(),
        saveTask: () => this.saveTask(),
        openEditor: (type, tpl) => this.openEditor(type, tpl),
        closeEditor: () => this.closeEditor(),
        saveTemplate: (draft) => this.saveTemplate(draft),
        deleteTemplate: (id) => this.deleteTemplate(id),
        duplicateTemplate: (id) => this.duplicateTemplate(id),
        toggleTemplate: (id, on) => this.toggleTemplate(id, on),
        startRun: (o) => FBGA.runner.start({ ...o, autoSubmit: this.state.settings.autoSubmit }),
        // Chỉ giữ 1 phiên có thể "Tiếp tục": mở phiên mới thì bỏ phiên cũ của loại kia.
        startWalk: async (o) => {
          await FBGA.multi.reset();
          return FBGA.walker.start({ ...o, settings: this.state.settings });
        },
        startMulti: async (o) => {
          FBGA.walker.reset();
          await this.flushTask(); // sắp chuyển trang: lưu ngay danh sách + ô tick
          return FBGA.multi.start({ ...o, settings: this.state.settings });
        },
        scanGroups: (composeFor) => this.scanGroups(composeFor),
        pauseWalk: () => (FBGA.multi.isActive() ? FBGA.multi.pause() : FBGA.walker.pause()),
        resumeWalk: () => {
          const multiFirst = !FBGA.walker.isActive() && (FBGA.multi.isActive() || FBGA.multi.canContinue());
          return multiFirst ? FBGA.multi.resume() : FBGA.walker.resume();
        },
        skipCurrent: () => (FBGA.multi.isActive() ? FBGA.multi.skipCurrent() : FBGA.walker.skipCurrent()),
        stopRun: () => (FBGA.multi.isActive() ? FBGA.multi.stop() : FBGA.walker.isActive() ? FBGA.walker.stop() : FBGA.runner.cancel()),
        resetRun: async () => {
          await FBGA.multi.reset();
          FBGA.walker.reset();
          FBGA.runner.reset();
        },
        collectPosts: (fn) => this.collectPosts(fn),
        stopCollect: () => {
          if (this.state.collecting) this.state.collecting.stop = true;
        },
        viewPost: (key) => this.viewPost(key),
        highlight: (el) => this.highlight(el),
        openOptions: () => chrome.runtime.sendMessage({ type: "FBGA_OPEN_OPTIONS" }),
        notify: (t, k) => this.notify(t, k),
        refresh: () => this.renderBody(),
      };
    }

    async setUi(patch) {
      if (patch.activeTab === "HISTORY") this.state.history = await FBGA.history.list();
      this.state.ui = await FBGA.storage.saveUi(patch);
      this.render();
    }

    saveTask() {
      clearTimeout(this._taskTimer);
      this._taskTimer = setTimeout(() => this.flushTask(), 300);
    }

    flushTask() {
      clearTimeout(this._taskTimer);
      const t = this.state.task;
      return FBGA.storage.saveTaskDraft({ ...t, groupSel: Array.from(t.groupSel), listSel: Array.from(t.listSel) });
    }

    async reloadHistory() {
      this.state.history = await FBGA.history.list();
      if (this.state.ui.activeTab === "HISTORY") this.renderBody();
    }

    // Sau khi nhập tệp sao lưu: nạp lại toàn bộ trạng thái từ storage.
    async afterImport() {
      this.state.settings = await FBGA.storage.getSettings();
      this.state.templates = await FBGA.templates.list();
      this.state.history = await FBGA.history.list();
      await FBGA.registry.load();
      this.state.health = null;
      this.renderBody();
    }

    async toggle() {
      await this.setUi({ collapsed: !this.state.ui.collapsed });
    }

    // ----- settings -----
    async saveSettings(patch) {
      this.state.settings = await FBGA.storage.saveSettings(patch);
      this.notify("Đã lưu cấu hình");
      this.renderBody();
    }

    async resetSettings() {
      if (!confirm("Reset toàn bộ cấu hình về mặc định?")) return;
      this.state.settings = await FBGA.storage.resetSettings();
      this.notify("Đã reset cấu hình");
      this.renderBody();
    }

    async clearHistory() {
      if (!confirm("Xóa toàn bộ lịch sử tác vụ?")) return;
      await FBGA.storage.clearHistory();
      this.state.history = [];
      this.notify("Đã xóa lịch sử");
      this.renderBody();
    }

    // ----- templates -----
    openEditor(type, tpl) {
      this.state.editor = {
        mode: tpl ? "edit" : "new",
        draft: tpl
          ? { ...tpl, linksText: (tpl.links || []).join("\n"), images: (tpl.images || []).map((i) => ({ ...i })) }
          : { id: null, type, name: "", description: "", content: "", linksText: "", linkPosition: "END", images: [], enabled: true, createdAt: null },
      };
      if (this.state.ui.activeTab !== "SETTINGS") this.setUi({ activeTab: "SETTINGS" });
      else this.renderBody();
    }

    closeEditor() {
      this.state.editor = null;
      this.renderBody();
    }

    async saveTemplate(draft) {
      const res = await FBGA.templates.save(draft);
      if (!res.ok) return res;
      this.state.templates = res.list;
      this.state.editor = null;
      this.notify("Đã lưu template");
      this.renderBody();
      return res;
    }

    async deleteTemplate(id) {
      const t = this.state.templates.find((x) => x.id === id);
      if (!t || !confirm(`Xóa template "${t.name}"?`)) return;
      this.state.templates = await FBGA.templates.remove(id);
      this.notify("Đã xóa template");
      this.renderBody();
    }

    async duplicateTemplate(id) {
      this.state.templates = await FBGA.templates.duplicate(id);
      this.notify("Đã nhân bản template");
      this.renderBody();
    }

    async toggleTemplate(id, on) {
      this.state.templates = await FBGA.templates.setEnabled(id, on);
      this.notify(on ? "Đã bật template" : "Đã tắt template");
      this.renderBody();
    }

    async collectPosts(getComposed) {
      const st = this.state;
      if (st.collecting) return;
      st.collecting = { count: 0, stop: false };
      this.renderBody();
      let items = [];
      try {
        items = await FBGA.targets.collect({
          max: st.task.collectMax,
          shouldStop: () => st.collecting.stop,
          onProgress: (n) => {
            st.collecting.count = n;
            this.notify(`Đang quét… ${n} bài`, "warn");
          },
        });
      } finally {
        st.collecting = null;
      }
      const hash = FBGA.history.hash(getComposed().fullText);
      for (const it of items) {
        it.done = await FBGA.history.isDuplicate({ type: "COMMENT", groupId: st.context.groupId, postKey: it.key, hash });
      }
      st.task.listItems = items;
      st.task.listSel = new Set();
      st.task.listGroupId = st.context.groupId;
      this.saveTask();
      this.notify(items.length ? `Quét xong: ${items.length} bài` : "Không thấy bài nào có ô bình luận", items.length ? "ok" : "warn");
      this.renderBody();
    }

    async scanGroups(composeFor) {
      const st = this.state;
      const items = FBGA.groups.scan();
      for (const it of items) {
        const hash = FBGA.history.hash(composeFor(it.name).fullText);
        it.done = await FBGA.history.isDuplicate({ type: "POST", groupId: it.key, hash });
      }
      st.task.groupItems = items;
      st.task.groupSel = new Set();
      this.saveTask();
      this.notify(items.length ? `Tìm thấy ${items.length} nhóm` : "Không thấy danh sách nhóm trên trang này", items.length ? "ok" : "warn");
      this.renderBody();
    }

    viewPost(key) {
      const t = FBGA.targets.all().find((x) => x.key === key);
      if (!t) return this.notify("Bài chưa hiển thị — hãy cuộn tới vị trí bài đó.", "warn");
      this.highlight(t.el);
    }

    scanTargets() {
      this.state.targets = FBGA.targets.scan();
      if (!this.state.targets.some((t) => t.id === this.state.task.targetId)) this.state.task.targetId = null;
      this.notify(this.state.targets.length ? `Tìm thấy ${this.state.targets.length} bài` : "Không thấy ô bình luận nào đang hiện", this.state.targets.length ? "ok" : "warn");
      this.renderBody();
    }

    highlight(el) {
      if (!el || !el.isConnected) return;
      const t = el.closest('[role="article"]') || el;
      t.scrollIntoView({ block: "center", behavior: "smooth" });
      setTimeout(() => {
        if (!t.isConnected) return;
        const r = t.getBoundingClientRect();
        const box = h("div", { class: "hl" });
        Object.assign(box.style, { top: r.top + "px", left: r.left + "px", width: r.width + "px", height: r.height + "px" });
        this.app.appendChild(box);
        setTimeout(() => box.remove(), 2200);
      }, 500);
    }

    // Đếm ngược: chỉ thay chữ trong thẻ, không vẽ lại cả trang (tránh mất focus / nuốt cú bấm).
    updateLive(name, state) {
      const el = this.body && this.body.querySelector(`[data-live="${name}"]`);
      if (el && state) el.textContent = state.message || "";
    }

    renderBodyIfSafe() {
      const root = this.app && this.app.getRootNode();
      const a = root && root.activeElement;
      if (a && ["INPUT", "TEXTAREA", "SELECT"].includes(a.tagName)) {
        this._dirty = true;
        return;
      }
      this.renderBody();
    }

    notify(text, kind = "ok") {
      this.status = { text, kind };
      this.renderFooter();
      clearTimeout(this.statusTimer);
      this.statusTimer = setTimeout(() => {
        this.status = { text: "Sẵn sàng", kind: "ok" };
        this.renderFooter();
      }, 2000);
    }

    // ----- render -----
    render() {
      const { ui } = this.state;
      this.app.className = "app" + (ui.collapsed ? " collapsed" : "");
      this.app.replaceChildren();

      const tab = (id, label, ic) =>
        h("button", { class: "tab" + (ui.activeTab === id ? " active" : ""), onClick: () => this.setUi({ activeTab: id }) }, icon(ic, 14), label);

      this.body = h("div", { class: "body" });
      this.footer = h("div", { class: "footer" });

      const panel = h(
        "aside",
        { class: "panel", "aria-label": "Facebook Group Assistant" },
        h(
          "div",
          { class: "header" },
          h("h1", {}, "Facebook Group Assistant"),
          h("button", { class: "icon-btn", title: "Thu gọn", onClick: () => this.toggle() }, icon("chevronRight", 18))
        ),
        h("div", { class: "tabs" }, tab("TASK", "TASK", "task"), tab("SETTINGS", "SETTINGS", "sliders"), tab("HISTORY", "LỊCH SỬ", "file")),
        this.body,
        this.footer
      );

      this.app.append(
        panel,
        h(
          "button",
          { class: "edge-toggle", title: ui.collapsed ? "Mở sidebar" : "Thu gọn sidebar", onClick: () => this.toggle() },
          icon(ui.collapsed ? "chevronLeft" : "chevronRight", 16)
        )
      );
      this.renderBody();
      this.renderFooter();
    }

    renderBody() {
      if (!this.body) return;
      const top = this.body.scrollTop;
      const t = this.state.ui.activeTab;
      const view = t === "SETTINGS" ? FBGA.views.settings : t === "HISTORY" ? FBGA.views.history : FBGA.views.task;
      this.body.replaceChildren(view(this.ctx()));
      this.body.scrollTop = top;
    }

    renderFooter() {
      if (!this.footer) return;
      const { run, walk } = this.state;
      let text = this.status.text;
      let kind = this.status.kind;
      if (FBGA.multi.isActive() && this.state.multi) {
        text = this.state.multi.message;
        kind = "warn";
      } else if (FBGA.walker.isActive() && walk) {
        text = walk.message;
        kind = "warn";
      } else if (FBGA.runner.isActive() && run) {
        text = run.step;
        kind = "warn";
      }
      this.footer.replaceChildren(
        h("span", { class: kind === "ok" ? "dot" : "dot " + kind }),
        h("span", { class: "grow" }, text),
        h("span", {}, `v${FBGA.VERSION}`)
      );
    }
  }

  FBGA.Sidebar = Sidebar;
})(globalThis);
