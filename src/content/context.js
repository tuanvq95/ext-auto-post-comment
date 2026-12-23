// Nhận diện nhóm hiện tại từ URL + heading/title; theo dõi điều hướng SPA.
(function (g) {
  const FBGA = g.FBGA;
  const GENERIC = /^(facebook|thông báo|notifications|nhóm|groups|tin nhắn|messenger)$/i;

  function detectName() {
    for (const h of document.querySelectorAll('[role="main"] h1, h1')) {
      const t = (h.textContent || "").replace(/\s+/g, " ").trim();
      if (t && t.length <= 120 && !GENERIC.test(t)) return t;
    }
    const t = document.title.replace(/^\(\d+\+?\)\s*/, "").replace(/\s*[|\-–]\s*Facebook\s*$/i, "").trim();
    return GENERIC.test(t) ? "" : t;
  }

  function detect() {
    const m = /^\/groups\/([^/?#]+)(\/[^?#]*)?/.exec(location.pathname);
    if (!m) return { isGroup: false, groupId: "", groupName: "", pageType: "other", url: location.href };
    const rest = m[2] || "";
    let pageType = "other";
    if (/^\/(posts|permalink)\//.test(rest)) pageType = "post";
    else if (rest === "" || rest === "/" || /^\/feed\/?$/.test(rest)) pageType = "feed";
    let id = m[1];
    try {
      id = decodeURIComponent(id);
    } catch (e) {}
    return { isGroup: true, groupId: id, groupName: detectName(), pageType, url: location.href };
  }

  function watch(cb) {
    let last = "";
    const tick = () => {
      const info = detect();
      const s = JSON.stringify(info);
      if (s !== last) {
        last = s;
        cb(info);
      }
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }

  FBGA.context = { detect, watch };
})(globalThis);
