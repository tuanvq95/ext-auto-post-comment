// Logic template: validate/sanitize, placeholder, compose, CRUD.
// Template chỉ là DỮ LIỆU văn bản: không bao giờ được eval hay chèn như HTML.
(function (g) {
  const FBGA = g.FBGA;

  const L = (FBGA.TEMPLATE_LIMITS = {
    name: 80,
    description: 200,
    content: 10000,
    links: 10,
    images: 10,
    commentImages: 1, // Facebook comment chỉ nhận 1 ảnh
    url: 2000,
    imageData: 1500000, // ký tự dataURL sau khi nén
    uploadBytes: 8 * 1024 * 1024,
  });

  FBGA.PLACEHOLDERS = [
    { key: "date", hint: "Ngày hiện tại (dd/mm/yyyy)" },
    { key: "datetime", hint: "Ngày giờ hiện tại" },
    { key: "group_name", hint: "Tên nhóm" },
    { key: "custom_text", hint: "Nội dung nhập thêm khi dùng" },
    { key: "links", hint: "Tất cả link (mỗi dòng một link) — đặt link ở đúng chỗ này" },
    { key: "link1", hint: "Link thứ 1 (có thể dùng {{link2}}, {{link3}}… tới {{link10}})" },
    { key: "link2", hint: "Link thứ 2" },
  ];

  const uid = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const clean = (s, max) =>
    String(s == null ? "" : s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").slice(0, max);
  const pad = (n) => String(n).padStart(2, "0");
  const maxImages = (type) => (type === "COMMENT" ? L.commentImages : L.images);

  function normalizeUrl(raw) {
    let u = String(raw == null ? "" : raw).trim();
    if (!u || /\s/.test(u)) return null;
    if (!/^[a-z][a-z0-9+.-]*:/i.test(u)) u = "https://" + u;
    try {
      const x = new URL(u);
      if (x.protocol !== "http:" && x.protocol !== "https:") return null;
      return x.href.length <= L.url ? x.href : null;
    } catch (e) {
      return null;
    }
  }

  function parseLinks(text) {
    const links = [];
    const invalid = [];
    for (const line of String(text || "").split(/\r?\n/)) {
      if (!line.trim()) continue;
      const u = normalizeUrl(line);
      if (!u) invalid.push(clean(line.trim(), 60));
      else if (!links.includes(u)) links.push(u);
    }
    return { links, invalid };
  }

  function sanitizeImage(img) {
    if (!img || typeof img !== "object") return null;
    if (img.kind === "upload") {
      const d = String(img.dataUrl || "");
      if (d.length > L.imageData || !/^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(d)) return null;
      return { id: img.id || uid("img_"), kind: "upload", name: clean(img.name, 120), dataUrl: d };
    }
    const url = normalizeUrl(img.url);
    return url ? { id: img.id || uid("img_"), kind: "url", url } : null;
  }

  function sanitize(raw) {
    const errors = [];
    const type = raw.type === "COMMENT" ? "COMMENT" : "POST";
    const name = clean(raw.name, L.name).trim();
    const description = clean(raw.description, L.description).trim();
    if (String(raw.content || "").length > L.content) errors.push(`Nội dung tối đa ${L.content} ký tự.`);
    const content = clean(raw.content, L.content).replace(/\r\n?/g, "\n").trim();

    // Trình sửa gửi `linksText` (nội dung ô link vừa nhập) — phải ưu tiên hơn `links` (bản cũ của template đang sửa).
    // Tệp sao lưu chỉ có mảng `links`.
    const parsed = typeof raw.linksText === "string" ? parseLinks(raw.linksText) : parseLinks(Array.isArray(raw.links) ? raw.links.join("\n") : "");
    parsed.invalid.forEach((l) => errors.push(`Link không hợp lệ: ${l}`));
    if (parsed.links.length > L.links) errors.push(`Tối đa ${L.links} link.`);

    const images = [];
    let badImage = false;
    for (const img of raw.images || []) {
      const s = sanitizeImage(img);
      if (s) images.push(s);
      else badImage = true;
    }
    if (badImage) errors.push("Có ảnh không hợp lệ hoặc quá nặng.");
    if (images.length > maxImages(type)) {
      errors.push(type === "COMMENT" ? "Comment chỉ đính kèm được 1 ảnh." : `Tối đa ${L.images} ảnh.`);
    }

    if (!name) errors.push("Vui lòng nhập tên template.");
    if (!content && !parsed.links.length && !images.length) errors.push("Template cần có nội dung, link hoặc ảnh.");

    const now = new Date().toISOString();
    return {
      ok: errors.length === 0,
      errors,
      template: {
        id: raw.id || uid(type === "COMMENT" ? "comment_" : "post_"),
        name,
        type,
        description,
        content,
        links: parsed.links.slice(0, L.links),
        linkPosition: raw.linkPosition === "START" ? "START" : "END",
        images,
        enabled: raw.enabled !== false,
        createdAt: raw.createdAt || now,
        updatedAt: now,
      },
    };
  }

  const fmtDate = (d) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
  const fmtDateTime = (d) => `${fmtDate(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;

  // Chỉ thay các biến trong whitelist; biến lạ giữ nguyên; biến chưa có giá trị được báo là "missing".
  function render(text, vars) {
    vars = vars || {};
    const now = vars.now || new Date();
    const map = {
      date: fmtDate(now),
      datetime: fmtDateTime(now),
      group_name: (vars.groupName || "").trim(),
      custom_text: (vars.customText || "").trim(),
    };
    const links = vars.links || [];
    map.links = links.join("\n");
    for (let i = 1; i <= 10; i++) map["link" + i] = links[i - 1] || "";
    const missing = [];
    const out = String(text).replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k) => {
      if (!Object.prototype.hasOwnProperty.call(map, k)) return m;
      if (!map[k]) {
        if (!missing.includes(k)) missing.push(k);
        return m;
      }
      return map[k];
    });
    return { text: out, missing };
  }

  function compose(t, vars) {
    vars = vars || {};
    const content = typeof vars.contentOverride === "string" ? vars.contentOverride : t.content;
    const links = t.links || [];
    const r = render(content, { ...vars, links });
    const text = r.text.trim();
    // Có {{links}} / {{linkN}} trong nội dung => link nằm đúng chỗ bạn đặt; không thì theo vị trí đầu/cuối bài.
    const manual = /\{\{\s*(links|link\d+)\s*\}\}/.test(content);
    const pos = t.linkPosition === "START" ? "START" : "END";
    const joined = links.join("\n");
    const fullText = manual ? text : pos === "START" ? [joined, text].filter(Boolean).join("\n\n") : [text, joined].filter(Boolean).join("\n\n");
    return {
      text,
      links: manual ? [] : links,
      linkMode: manual ? "MANUAL" : pos,
      images: t.images || [],
      missing: r.missing,
      fullText,
    };
  }

  const S = () => FBGA.storage;
  const loadList = async () => {
    const l = await S().getTemplates();
    return Array.isArray(l) ? l : [];
  };

  FBGA.templates = {
    sanitize,
    render,
    compose,
    parseLinks,
    normalizeUrl,
    maxImages,
    list: loadList,

    async save(draft) {
      const res = sanitize(draft);
      if (!res.ok) return res;
      const list = await loadList();
      const i = list.findIndex((t) => t.id === res.template.id);
      if (i >= 0) {
        res.template.createdAt = list[i].createdAt;
        list[i] = res.template;
      } else list.push(res.template);
      try {
        await S().saveTemplates(list);
      } catch (e) {
        return { ok: false, errors: ["Không lưu được (có thể hết dung lượng). Thử giảm số lượng/kích thước ảnh."], template: res.template };
      }
      return { ...res, list };
    },

    async remove(id) {
      const list = (await loadList()).filter((t) => t.id !== id);
      await S().saveTemplates(list);
      return list;
    },

    async duplicate(id) {
      const list = await loadList();
      const src = list.find((t) => t.id === id);
      if (!src) return list;
      const now = new Date().toISOString();
      const copy = JSON.parse(JSON.stringify(src));
      copy.id = uid(src.type === "COMMENT" ? "comment_" : "post_");
      copy.name = (src.name + " (bản sao)").slice(0, L.name);
      copy.images.forEach((im) => (im.id = uid("img_")));
      copy.createdAt = now;
      copy.updatedAt = now;
      list.push(copy);
      await S().saveTemplates(list);
      return list;
    },

    async setEnabled(id, enabled) {
      const list = await loadList();
      const t = list.find((x) => x.id === id);
      if (t) {
        t.enabled = Boolean(enabled);
        t.updatedAt = new Date().toISOString();
        await S().saveTemplates(list);
      }
      return list;
    },
  };
})(globalThis);
