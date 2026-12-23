// Registry nhận diện phần tử Facebook. KHÔNG dùng class động (x1abc...); chỉ role / aria-label / cấu trúc.
// Người dùng có thể sửa/chọn lại khi Facebook đổi giao diện; lưu ở chrome.storage.local.
(function (g) {
  const FBGA = g.FBGA;
  const KEY = FBGA.STORAGE_KEYS.SELECTORS;
  const KINDS = ["button", "textbox", "file", "dialog", "link"];
  const BTN = '[role="button"]';
  const LEXICAL = '[contenteditable="true"][role="textbox"][data-lexical-editor="true"]';

  const DEFAULT = {
    schema: 1,
    version: 1, // tăng khi bản mặc định thay đổi
    elements: {
      post_trigger: {
        desc: 'Nút mở hộp soạn bài (ô "Bạn viết gì đi...")',
        kind: "button",
        when: "mở trang nhóm, chưa mở hộp soạn",
        candidates: [
          {
            css: BTN,
            textPatterns: ["^Bạn viết gì đi", "^Bạn đang nghĩ gì", "^Viết gì đó", "^Write something", "^What.s on your mind", "^Create (a )?(public )?post"],
            exclude: '[role="dialog"]',
          },
        ],
      },
      post_dialog: {
        desc: 'Hộp thoại "Tạo bài viết"',
        kind: "dialog",
        when: "sau khi mở hộp soạn bài",
        candidates: [{ css: '[role="dialog"]', labelPatterns: ["^Tạo bài viết", "^Create post", "^Create a public post"] }],
      },
      post_editor: {
        desc: "Ô nhập nội dung bài viết",
        kind: "textbox",
        when: "sau khi mở hộp soạn bài",
        within: "post_dialog",
        candidates: [{ css: LEXICAL }, { css: '[contenteditable="true"][role="textbox"]' }],
      },
      post_file_input: {
        desc: "Ô nhận ảnh của hộp soạn bài (input file)",
        kind: "file",
        when: "sau khi mở hộp soạn bài",
        within: "post_dialog",
        candidates: [{ css: 'input[type="file"][accept*="image/"]', visible: false }],
      },
      post_photo_button: {
        desc: 'Nút "Ảnh/video" của hộp soạn (dự phòng)',
        kind: "button",
        when: "sau khi mở hộp soạn bài",
        optional: true,
        within: "post_dialog",
        candidates: [{ css: BTN, labelPatterns: ["^Ảnh/video", "^Photo/video", "^Ảnh$", "^Photo$"] }],
      },
      post_submit: {
        desc: 'Nút "Đăng" của hộp soạn bài',
        kind: "button",
        when: "sau khi mở hộp soạn bài",
        within: "post_dialog",
        candidates: [{ css: BTN, labelPatterns: ["^Đăng$", "^Post$"] }],
      },
      comment_editor: {
        desc: "Ô bình luận dưới bài viết",
        kind: "textbox",
        when: "bài viết đang hiện ô bình luận",
        candidates: [
          { css: "form " + LEXICAL, excludeKey: "post_dialog", excludeLabelPatterns: ["^Trả lời", "^Reply", "^Phản hồi"] },
          { css: LEXICAL, labelPatterns: ["^Bình luận", "^Viết bình luận", "^Comment", "^Write a comment"], excludeKey: "post_dialog", excludeLabelPatterns: ["^Trả lời", "^Reply", "^Phản hồi"] },
        ],
      },
      comment_file_input: {
        desc: "Ô nhận ảnh của ô bình luận (input file)",
        kind: "file",
        when: "bài viết đang hiện ô bình luận",
        scope: "comment_form",
        candidates: [{ css: 'input[type="file"][accept*="image/"]', visible: false }],
      },
      comment_photo_button: {
        desc: "Nút đính kèm ảnh của ô bình luận (dự phòng)",
        kind: "button",
        when: "bài viết đang hiện ô bình luận",
        optional: true,
        scope: "comment_form",
        candidates: [{ css: BTN, labelPatterns: ["^Đính kèm một ảnh", "^Attach a photo", "^Đính kèm"] }],
      },
      comment_submit: {
        desc: 'Nút "Đăng bình luận"',
        kind: "button",
        when: "ô bình luận đang được focus (nút chỉ hiện khi bấm vào ô)",
        scope: "comment_form",
        candidates: [
          { css: BTN, labelPatterns: ["^Đăng bình luận", "^Comment$", "^Post comment", "^Gửi$"] },
          { css: '#focused-state-composer-submit [role="button"]' },
        ],
      },
      group_link: {
        desc: "Link nhóm trong danh sách nhóm (trang chủ / Nhóm của bạn)",
        kind: "link",
        when: "trang chủ Facebook (danh sách bên trái) hoặc facebook.com/groups/joins/",
        optional: true,
        candidates: [{ css: 'a[href*="/groups/"]', hrefPatterns: ["/groups/[^/?#]+/?(?:[?#].*)?$"] }],
      },
      block_warning: {
        desc: "Hộp thoại cảnh báo / hạn chế của Facebook",
        kind: "dialog",
        when: "chỉ xuất hiện khi Facebook cảnh báo",
        optional: true,
        absentOk: true,
        candidates: [
          {
            css: '[role="dialog"],[role="alertdialog"]',
            textPatterns: [
              "tạm thời bị chặn", "tạm thời bị hạn chế", "chúng tôi hạn chế", "bạn không thể (đăng|bình luận)",
              "temporarily (blocked|restricted)", "we limit how often", "you (can.t|cannot) (post|comment)", "try again later", "thử lại sau",
            ],
            maxText: 800,
          },
        ],
      },
    },
  };

  const clone = (o) => JSON.parse(JSON.stringify(o));
  let current = clone(DEFAULT);
  let customized = false;
  let outdated = false;

  let isVisible = (el) => {
    if (!el.isConnected || !el.getClientRects().length) return false;
    const cs = g.getComputedStyle(el);
    return cs.visibility !== "hidden" && cs.display !== "none";
  };

  const rxCache = new Map();
  function rx(p) {
    if (!rxCache.has(p)) {
      try {
        rxCache.set(p, new RegExp(p, "i"));
      } catch (e) {
        rxCache.set(p, null);
      }
    }
    return rxCache.get(p);
  }
  const rxOk = (p) => {
    try {
      new RegExp(p, "i");
      return true;
    } catch (e) {
      return false;
    }
  };
  const cssOk = (s) => {
    try {
      document.createDocumentFragment().querySelector(s);
      return true;
    } catch (e) {
      return false;
    }
  };

  function matches(el, c, excludeEl) {
    if (c.exclude && el.closest(c.exclude)) return false;
    if (excludeEl && excludeEl.contains(el)) return false;
    if (c.hrefPatterns && c.hrefPatterns.length) {
      const hr = el.getAttribute("href") || "";
      if (!c.hrefPatterns.some((p) => rx(p) && rx(p).test(hr))) return false;
    }
    if (c.excludeLabelPatterns && c.excludeLabelPatterns.length) {
      const lb = el.getAttribute("aria-label") || "";
      if (c.excludeLabelPatterns.some((p) => rx(p) && rx(p).test(lb))) return false;
    }
    const hasL = c.labelPatterns && c.labelPatterns.length;
    const hasT = c.textPatterns && c.textPatterns.length;
    if (hasL || hasT) {
      let ok = false;
      if (hasL) {
        const label = el.getAttribute("aria-label") || "";
        ok = c.labelPatterns.some((p) => rx(p) && rx(p).test(label));
      }
      if (!ok && hasT) {
        const t = (el.textContent || "").replace(/\s+/g, " ").trim();
        if (t.length <= (c.maxText || 120)) ok = c.textPatterns.some((p) => rx(p) && rx(p).test(t));
      }
      if (!ok) return false;
    }
    if (c.visible !== false && !isVisible(el)) return false;
    return true;
  }

  // Facebook có lúc chỉ gắn role="dialog" cho phần tiêu đề, còn ô soạn / nút Đăng nằm ở các thẻ anh em
  // trong cùng wrapper. Vì vậy "within" = vùng quanh thẻ neo: thử chính nó, rồi leo dần lên cha.
  // Dừng khi tới vùng quá rộng (chứa main/feed/article) để không lấy nhầm phần tử của bảng tin.
  function tooBroad(n) {
    return n === document.body || n === document.documentElement || !!n.querySelector('[role="main"],[role="feed"],[role="article"]');
  }
  function scopeRoots(anchor) {
    const out = [anchor];
    let n = anchor.parentElement;
    for (let i = 0; i < 6 && n && !tooBroad(n); i++) {
      out.push(n);
      n = n.parentElement;
    }
    return out;
  }
  // Vùng hộp soạn = vùng nhỏ nhất quanh thẻ dialog có chứa ô nhập (dùng để loại trừ khỏi ô bình luận).
  function composerScope(anchor) {
    for (const r of scopeRoots(anchor)) {
      if (r.querySelector('[contenteditable="true"][role="textbox"]')) return r;
    }
    return anchor;
  }

  function findAll(key, opts) {
    opts = opts || {};
    const def = current.elements[key];
    if (!def) return [];
    if (def.scope === "comment_form" && !opts.root) return [];
    let roots = [opts.root || document];
    if (def.within && !opts.root) {
      const w = findFirst(def.within);
      if (!w) return [];
      roots = scopeRoots(w.el);
    }
    for (let i = 0; i < def.candidates.length; i++) {
      const c = def.candidates[i];
      let excludeEl = null;
      if (c.excludeKey) {
        const ex = findFirst(c.excludeKey);
        excludeEl = ex ? composerScope(ex.el) : null;
      }
      for (const root of roots) {
        let nodes;
        try {
          nodes = Array.from(root.querySelectorAll(c.css));
        } catch (e) {
          break;
        }
        const hits = nodes.filter((el) => matches(el, c, excludeEl));
        if (hits.length) return hits.map((el) => ({ el, index: i }));
      }
    }
    return [];
  }
  function findFirst(key, opts) {
    return findAll(key, opts)[0] || null;
  }

  // ---------- validate / normalize ----------
  function validate(reg) {
    const errors = [];
    if (!reg || typeof reg !== "object" || !reg.elements || typeof reg.elements !== "object") {
      return { ok: false, errors: ['Thiếu "elements".'] };
    }
    const keys = Object.keys(reg.elements);
    Object.keys(DEFAULT.elements).forEach((k) => {
      if (!keys.includes(k)) errors.push("Thiếu phần tử bắt buộc: " + k);
    });
    for (const k of keys) {
      if (!/^[a-z0-9_]{1,40}$/.test(k)) {
        errors.push("Tên khóa không hợp lệ: " + k);
        continue;
      }
      const d = reg.elements[k];
      if (!d || typeof d !== "object") {
        errors.push(k + ": sai định dạng");
        continue;
      }
      if (d.kind && !KINDS.includes(d.kind)) errors.push(k + ": kind không hợp lệ");
      if (d.within && (!keys.includes(d.within) || d.within === k)) errors.push(k + ": within không hợp lệ");
      if (!Array.isArray(d.candidates) || d.candidates.length < 1 || d.candidates.length > 10) {
        errors.push(k + ": cần 1–10 candidate");
        continue;
      }
      d.candidates.forEach((c, i) => {
        const at = `${k}[${i}]`;
        if (!c || typeof c.css !== "string" || !c.css || c.css.length > 300) return errors.push(at + ": css không hợp lệ");
        if (!cssOk(c.css)) errors.push(at + ": css sai cú pháp");
        if (c.exclude !== undefined && (typeof c.exclude !== "string" || !cssOk(c.exclude))) errors.push(at + ": exclude sai");
        if (c.excludeKey && !keys.includes(c.excludeKey)) errors.push(at + ": excludeKey không tồn tại");
        for (const f of ["labelPatterns", "textPatterns", "excludeLabelPatterns", "hrefPatterns"]) {
          if (c[f] === undefined) continue;
          if (!Array.isArray(c[f]) || c[f].length > 20) {
            errors.push(`${at}.${f}: phải là mảng ≤ 20`);
            continue;
          }
          c[f].forEach((p) => {
            if (typeof p !== "string" || p.length > 120 || !rxOk(p)) errors.push(`${at}.${f}: regex không hợp lệ`);
          });
        }
      });
    }
    return { ok: errors.length === 0, errors };
  }

  function normalize(reg) {
    const out = { schema: 1, version: Number(reg.version) || 1, elements: {} };
    for (const [k, d] of Object.entries(reg.elements)) {
      out.elements[k] = {
        desc: String(d.desc || k).slice(0, 120),
        kind: KINDS.includes(d.kind) ? d.kind : "button",
        when: String(d.when || "").slice(0, 120),
        optional: !!d.optional,
        absentOk: !!d.absentOk,
        ...(d.within ? { within: d.within } : {}),
        ...(d.scope === "comment_form" ? { scope: "comment_form" } : {}),
        candidates: d.candidates.map((c) => {
          const n = { css: c.css };
          ["labelPatterns", "textPatterns", "excludeLabelPatterns", "hrefPatterns"].forEach((f) => c[f] && (n[f] = c[f].slice()));
          if (c.exclude) n.exclude = c.exclude;
          if (c.excludeKey) n.excludeKey = c.excludeKey;
          if (c.visible === false) n.visible = false;
          if (c.maxText) n.maxText = Number(c.maxText) || 120;
          return n;
        }),
      };
    }
    return out;
  }

  // ---------- persistence ----------
  async function load() {
    let stored = await FBGA.storage.get(KEY, null);
    if (stored && stored.elements) {
      let missing = false;
      for (const [k, d] of Object.entries(DEFAULT.elements)) {
        if (!stored.elements[k]) {
          stored.elements[k] = clone(d);
          missing = true;
        }
      }
      if (validate(stored).ok) {
        current = normalize(stored);
        customized = true;
        outdated = (Number(stored.version) || 0) < DEFAULT.version;
        if (missing) await FBGA.storage.set(KEY, current); // bổ sung phần tử mới vào bản đã lưu
        return current;
      }
    }
    current = normalize(DEFAULT);
    customized = false;
    outdated = false;
    return current;
  }

  async function save(reg) {
    const v = validate(reg);
    if (!v.ok) return v;
    const next = normalize(reg);
    await FBGA.storage.set(KEY, next);
    current = next;
    customized = true;
    outdated = next.version < DEFAULT.version;
    return { ok: true, errors: [] };
  }

  async function reset() {
    await chrome.storage.local.remove(KEY);
    current = normalize(DEFAULT);
    customized = false;
    outdated = false;
  }

  // ---------- chọn lại phần tử (học selector mới) ----------
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  function buildCandidate(kind, el, key) {
    const label = (el.getAttribute("aria-label") || "").trim();
    const text = (el.textContent || "").replace(/\s+/g, " ").trim();
    if (kind === "dialog") return label ? { css: '[role="dialog"]', labelPatterns: ["^" + esc(label) + "$"] } : null;
    if (kind === "button") {
      if (label) return { css: BTN, labelPatterns: ["^" + esc(label) + "$"] };
      if (text && text.length <= 60) return { css: BTN, textPatterns: ["^" + esc(text) + "$"] };
      return null;
    }
    if (kind === "textbox") {
      const prefix = key && key.startsWith("comment_") && el.closest("form") ? "form " : "";
      const role = el.getAttribute("role") === "textbox" ? '[role="textbox"]' : "";
      return { css: prefix + '[contenteditable="true"]' + role };
    }
    return null;
  }

  function testCandidate(key, cand, el) {
    const def = current.elements[key];
    if (!def) return false;
    const prev = current;
    current = { ...current, elements: { ...current.elements, [key]: { ...def, candidates: [cand] } } };
    try {
      const root = def.scope === "comment_form" ? el.closest("form") || undefined : undefined;
      return findAll(key, { root }).some((h) => h.el === el);
    } finally {
      current = prev;
    }
  }

  async function addCandidate(key, cand) {
    const reg = clone(current);
    const list = reg.elements[key].candidates;
    const sig = JSON.stringify(cand);
    const i = list.findIndex((c) => JSON.stringify(c) === sig);
    if (i >= 0) list.splice(i, 1);
    list.unshift(cand);
    if (list.length > 10) list.length = 10;
    return save(reg);
  }

  function healthCheck() {
    const out = [];
    const ce = findAll("comment_editor");
    const form = ce.length ? ce[0].el.closest("form") || FBGA.filler.rootFor(ce[0].el) : null;
    for (const [key, def] of Object.entries(current.elements)) {
      let hits = [];
      let blocked = false;
      if (def.scope === "comment_form") {
        if (!form) blocked = true;
        else hits = findAll(key, { root: form });
      } else if (def.within && !findFirst(def.within)) blocked = true;
      else hits = findAll(key);
      let status = blocked ? "blocked" : hits.length ? "ok" : "missing";
      if (def.absentOk && !blocked) status = hits.length ? "alert" : "ok"; // phần tử "không nên xuất hiện"
      out.push({
        key,
        desc: def.desc,
        when: def.when || "",
        optional: !!def.optional,
        absentOk: !!def.absentOk,
        pickable: def.kind !== "file" && def.kind !== "link" && !def.absentOk,
        status,
        count: hits.length,
        index: hits.length ? hits[0].index : null,
      });
    }
    return out;
  }

  // Nút "Đăng bình luận" chỉ render khi ô bình luận đang được focus => focus thử một ô rồi kiểm tra lại.
  async function focusCommentEditor() {
    const ed = findAll("comment_editor")[0];
    if (!ed) return null;
    try {
      ed.el.focus({ preventScroll: true });
    } catch (e) { }
    await FBGA.filler.sleep(700);
    return ed.el;
  }

  async function healthCheckSmart() {
    let out = healthCheck();
    const sub = out.find((r) => r.key === "comment_submit");
    if (sub && sub.status === "missing") {
      const el = await focusCommentEditor();
      if (el) {
        out = healthCheck();
        out.focused = true;
        if (FBGA.filler.isEmpty(el)) {
          try {
            el.blur();
          } catch (e) { }
        }
      }
    }
    return out;
  }

  FBGA.registry = {
    load, save, reset, validate, findAll, findFirst, healthCheck, healthCheckSmart, focusCommentEditor,
    buildCandidate, testCandidate, addCandidate,
    getRegistry: () => current,
    getDefault: () => clone(DEFAULT),
    isCustomized: () => customized,
    isOutdated: () => outdated,
    setVisibilityCheck: (fn) => (isVisible = fn),
  };
})(globalThis);
