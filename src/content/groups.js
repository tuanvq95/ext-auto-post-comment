// Đọc danh sách nhóm đang hiển thị trên trang (cột trái trang chủ, hoặc trang "Nhóm của bạn"). Chỉ ĐỌC.
(function (g) {
  const FBGA = g.FBGA;
  const RESERVED = new Set(["feed", "joins", "discover", "create", "notifications", "requests", "category", "search", "your_groups", "pending", "mygroups", "browse", "suggested", "invites"]);

  // /groups/<id hoặc tên>/ -> khóa nhóm; link khác (bài viết, trang cá nhân, fanpage…) -> null
  function parse(a) {
    let u;
    try {
      u = new URL(a.getAttribute("href") || "", location.origin);
    } catch (e) {
      return null;
    }
    const m = /^\/groups\/([^/]+)\/?$/.exec(u.pathname);
    if (!m) return null;
    let key = m[1];
    try {
      key = decodeURIComponent(key);
    } catch (e) {}
    return RESERVED.has(key.toLowerCase()) ? null : key;
  }

  function scan() {
    const seen = new Map();
    for (const { el } of FBGA.registry.findAll("group_link")) {
      const key = parse(el);
      if (!key || seen.has(key)) continue;
      const sp = el.querySelector('span[dir="auto"]');
      const name = ((sp || el).textContent || "").replace(/\s+/g, " ").trim().slice(0, 120);
      if (name) seen.set(key, { key, name });
    }
    return Array.from(seen.values());
  }

  FBGA.groups = { scan, parse };
})(globalThis);
