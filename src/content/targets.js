// Tìm các bài viết có ô bình luận (cấp bài viết). Không cần ô đang focus và không cần role="article".
(function (g) {
  const FBGA = g.FBGA;
  const EDITOR_SEL = '[contenteditable="true"][role="textbox"]';
  const MSG_SEL = '[data-ad-rendering-role="story_message"],[data-ad-comet-preview="message"],[data-ad-preview="message"]';
  const PERMA = [/\/(?:posts|permalink)\/([\w.-]+)/, /[?&](?:story_fbid|multi_permalinks|post_id|fbid)=([\w.-]+)/, /\/(pfbid\w+)/];
  // Bỏ phần "2 giờ / 3 phút / Hôm qua" để khóa không đổi theo thời gian (đơn vị tiếng Việt không dùng \b vì \b không hiểu chữ có dấu).
  const TIME_RX = /\d+\s*(?:giây|phút|giờ|ngày|tuần|tháng|năm)|\b\d+\s*(?:h|m|d|w|s|hrs?|mins?|secs?|days?|weeks?)\b|vừa xong|hôm qua|yesterday|just now/gi;
  const ACTION_RX = /Thích|Bình luận|Chia sẻ|Like|Comment|Share/;
  const REPLY_RX = /^(Trả lời|Reply|Phản hồi)/i;

  const textOf = (el) => el.innerText || el.textContent || "";
  const fallbackScope = () => document.querySelector('[role="main"]') || document.body;

  function outermostArticle(el) {
    let a = null;
    for (let n = el.parentElement; n; n = n.parentElement) if (n.getAttribute("role") === "article") a = n;
    return a;
  }

  // Khối bài viết chứa ô bình luận. Ưu tiên: con trực tiếp của role="feed" -> role="article" ngoài cùng -> cấu trúc lặp.
  function containerOf(el) {
    for (let n = el; n && n.parentElement; n = n.parentElement) {
      if (n.parentElement.getAttribute("role") === "feed") return n;
    }
    const outer = outermostArticle(el);
    if (outer) return outer;
    for (let n = el; n && n.parentElement && n !== document.body; n = n.parentElement) {
      let count = 0;
      for (const ch of n.parentElement.children) if (ch.querySelector(EDITOR_SEL)) count++;
      if (count >= 2) return n;
    }
    return null;
  }

  // Ô nằm trong một bình luận (ô trả lời) nếu giữa nó và khối bài viết có >= 2 role="article".
  function nestedInComment(el, container) {
    let count = 0;
    for (let n = el.parentElement; n; n = n.parentElement) {
      if (n.getAttribute("role") === "article") count++;
      if (n === container) break;
    }
    return count >= 2;
  }

  function hasPermalink(c) {
    for (const a of c.querySelectorAll("a[href]")) {
      const href = a.getAttribute("href") || "";
      if (href && href !== "#" && PERMA.some((rx) => rx.test(href))) return true;
    }
    return false;
  }

  // Khóa gốc: id trong link nếu có (Facebook hay để href="#" tới khi rê chuột); không có thì băm phần tiêu đề + nội dung bài.
  function baseKey(c) {
    for (const a of c.querySelectorAll("a[href]")) {
      const href = a.getAttribute("href") || "";
      if (!href || href === "#") continue;
      for (const rx of PERMA) {
        const m = rx.exec(href);
        if (m) return "p:" + m[1];
      }
    }
    const msg = c.querySelector(MSG_SEL);
    let t = msg ? textOf(msg) : textOf(c);
    if (!msg) {
      const i = t.search(ACTION_RX);
      if (i >= 10) t = t.slice(0, i); // bỏ phần nút Thích/Bình luận/Chia sẻ và bình luận phía sau
    }
    t = t.replace(TIME_RX, " ").replace(/\s+/g, " ").trim().slice(0, 160);
    return "h:" + FBGA.history.hash(t);
  }

  // Bài giống hệt nhau (cùng khóa gốc) được đánh số theo thứ tự xuất hiện; khóa đã gán được giữ nguyên dù bài bị gỡ khỏi DOM.
  function createTracker() {
    return { byEl: new WeakMap(), counts: new Map() };
  }
  function assignKeys(items, tracker) {
    for (const it of items) {
      if (tracker.byEl.has(it.container)) {
        it.key = tracker.byEl.get(it.container);
        continue;
      }
      const n = tracker.counts.get(it.base) || 0;
      tracker.counts.set(it.base, n + 1);
      it.key = n ? `${it.base}#${n}` : it.base;
      tracker.byEl.set(it.container, it.key);
    }
  }

  // Mọi bài đang có trong DOM, từ trên xuống.
  function all(tracker) {
    const scope = fallbackScope();
    const groups = new Map();
    for (const { el } of FBGA.registry.findAll("comment_editor")) {
      if (REPLY_RX.test(el.getAttribute("aria-label") || "")) continue;
      const c = containerOf(el) || scope;
      if (c !== scope && nestedInComment(el, c)) continue;
      if (!groups.has(c)) groups.set(c, []);
      groups.get(c).push(el);
    }
    const items = [];
    for (const [c, els] of groups) {
      const el = els[els.length - 1]; // ô bình luận cấp bài nằm dưới cùng khối bài
      const box = c.getBoundingClientRect();
      items.push({
        el, article: c, container: c,
        base: c === scope ? "u:" + location.pathname : baseKey(c),
        label: textOf(c).replace(/\s+/g, " ").trim().slice(0, 100) || "Bài viết (không đọc được nội dung)",
        top: box.top + (g.scrollY || 0), viewTop: box.top, viewBottom: box.bottom,
      });
    }
    items.sort((a, b) => a.top - b.top);
    assignKeys(items, tracker || createTracker());
    return items;
  }

  function scan(tracker) {
    const vh = g.innerHeight || 800;
    return all(tracker)
      .filter((t) => !(t.viewBottom < 0 || t.viewTop > vh))
      .map((t, i) => ({ ...t, id: "t" + i }));
  }

  // Quét danh sách bài từ trên xuống (chỉ ĐỌC: cuộn để nạp thêm bài, không gửi gì). Trả về [{key,label}].
  async function collect(opts) {
    opts = opts || {};
    const max = opts.max || 30;
    const F = FBGA.filler;
    const tracker = createTracker();
    const found = new Map();
    let idle = 0;
    g.scrollTo({ top: 0, behavior: "instant" });
    await F.sleep(700);
    for (let i = 0; i < 80 && found.size < max; i++) {
      if (opts.shouldStop && opts.shouldStop()) break;
      for (const t of all(tracker)) {
        if (found.size >= max) break;
        if (!found.has(t.key)) found.set(t.key, { key: t.key, label: t.label });
      }
      if (opts.onProgress) opts.onProgress(found.size);
      if (found.size >= max) break;
      const se = document.scrollingElement || document.documentElement;
      const before = se.scrollTop;
      FBGA.targets._scrollBy(Math.round((g.innerHeight || 800) * 0.8));
      await F.sleep(1100);
      const atBottom = (g.innerHeight || 800) + se.scrollTop >= se.scrollHeight - 80;
      if (se.scrollTop === before || atBottom) {
        idle++;
        if (idle >= 3) break;
        await F.sleep(1500);
      } else idle = 0;
    }
    g.scrollTo({ top: 0, behavior: "instant" });
    return Array.from(found.values());
  }

  // Báo cáo chẩn đoán để gửi lại khi nhận diện sai (không chứa nội dung bài, chỉ cấu trúc; nhãn ô có thể chứa tên tài khoản).
  function diagnose() {
    const n = (s) => document.querySelectorAll(s).length;
    const attrs = (el) =>
      [...el.attributes].filter((a) => /^(role|data-virtualized|aria-posinset|aria-setsize)$/.test(a.name)).map((a) => `${a.name}=${String(a.value).slice(0, 12)}`).join(" ");
    const L = [];
    L.push("URL: " + location.pathname);
    L.push(`role=feed: ${n('[role="feed"]')} · role=article: ${n('[role="article"]')} · ô soạn lexical: ${n(EDITOR_SEL + '[data-lexical-editor="true"]')} · form: ${n("form")}`);
    const hits = FBGA.registry.findAll("comment_editor");
    L.push(`comment_editor theo registry: ${hits.length}`);
    const items = all();
    L.push(`Bài nhận diện được: ${items.length}`);
    items.forEach((t, i) => {
      const c = t.container;
      L.push(
        `#${i + 1} key=${t.key} container=<${c.tagName.toLowerCase()} ${attrs(c)}> cha=<${c.parentElement ? c.parentElement.tagName.toLowerCase() + " " + attrs(c.parentElement) : "-"}> permalink=${hasPermalink(c) ? "có" : "KHÔNG"} nộiDungBài=${c.querySelector(MSG_SEL) ? "có" : "KHÔNG"}`
      );
    });
    const picked = new Set(items.map((t) => t.el));
    document.querySelectorAll(EDITOR_SEL).forEach((el, i) => {
      if (i >= 25) return;
      const c = containerOf(el);
      L.push(
        `ô#${i + 1} nhãn="${(el.getAttribute("aria-label") || "").slice(0, 30)}" lexical=${el.hasAttribute("data-lexical-editor")} trongForm=${!!el.closest("form")} trongFeed=${!!el.closest('[role="feed"]')} soArticle=${(() => { let k = 0; for (let x = el.parentElement; x; x = x.parentElement) if (x.getAttribute("role") === "article") k++; return k; })()} khốiBài=${c ? c.tagName.toLowerCase() : "không"} registry=${hits.some((h) => h.el === el) ? "khớp" : "KHÔNG"} đượcChọn=${picked.has(el) ? "có" : "không"}`
      );
    });
    return L.join("\n");
  }

  FBGA.targets = {
    all, scan, collect, diagnose, baseKey, createTracker,
    _scrollBy(px) {
      g.scrollBy({ top: px, behavior: "instant" });
    },
  };
})(globalThis);
