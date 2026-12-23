// Cho người dùng bấm chọn một phần tử trên trang Facebook để học selector mới.
(function (g) {
  const FBGA = g.FBGA;
  const CLOSEST = { dialog: '[role="dialog"]', button: '[role="button"]', textbox: '[contenteditable="true"]' };

  function start(opts) {
    return new Promise((resolve) => {
      const host = document.createElement("div");
      host.id = "fbga-picker";
      const sh = host.attachShadow({ mode: "open" });
      const style = document.createElement("style");
      style.textContent =
        ".box{position:fixed;pointer-events:none;border:2px solid #2563eb;background:rgba(37,99,235,.15);z-index:2147483646;display:none;border-radius:4px}" +
        ".bar{position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:2147483647;padding:8px 14px;background:#111827;color:#fff;font:13px/1.4 system-ui,sans-serif;border-radius:8px;box-shadow:0 4px 16px rgba(0,0,0,.3)}";
      const box = document.createElement("div");
      box.className = "box";
      const bar = document.createElement("div");
      bar.className = "bar";
      bar.textContent = `Đang chọn: ${opts.desc} — bấm vào phần tử trên Facebook (Esc để hủy)`;
      sh.append(style, box, bar);
      document.documentElement.appendChild(host);

      const sidebarHost = document.getElementById("fbga-root");
      const sel = CLOSEST[opts.kind];

      const targetOf = (e) => {
        const path = e.composedPath();
        if (path.includes(host) || (sidebarHost && path.includes(sidebarHost))) return { ours: true, el: null };
        const t = path[0];
        const el = t instanceof Element && sel ? t.closest(sel) : null;
        return { ours: false, el };
      };

      const EVENTS = ["mousedown", "mouseup", "pointerdown", "pointerup", "click", "dblclick", "contextmenu"];
      let timer = null;
      const finish = (result) => {
        clearTimeout(timer);
        document.removeEventListener("mousemove", onMove, true);
        document.removeEventListener("keydown", onKey, true);
        EVENTS.forEach((n) => document.removeEventListener(n, swallow, true));
        host.remove();
        resolve(result);
      };
      const onMove = (e) => {
        const { el } = targetOf(e);
        if (!el) {
          box.style.display = "none";
          return;
        }
        const r = el.getBoundingClientRect();
        Object.assign(box.style, { display: "block", top: r.top + "px", left: r.left + "px", width: r.width + "px", height: r.height + "px" });
      };
      const swallow = (e) => {
        const { ours, el } = targetOf(e);
        if (ours) return;
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        if (e.type === "click" && el) finish(el);
      };
      const onKey = (e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          finish(null);
        }
      };
      document.addEventListener("mousemove", onMove, true);
      document.addEventListener("keydown", onKey, true);
      EVENTS.forEach((n) => document.addEventListener(n, swallow, true));
      timer = setTimeout(() => finish(null), 60000);
    });
  }

  FBGA.picker = { start };
})(globalThis);
