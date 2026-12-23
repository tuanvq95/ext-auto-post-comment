// Component xem trước nội dung (text, link, ảnh). Chỉ dùng textContent => an toàn.
(function (g) {
  const FBGA = g.FBGA;
  const { h } = FBGA.dom;

  function thumb(img, onRemove) {
    const isUrl = img.kind === "url";
    const status = h("span", {}, isUrl ? "Đang kiểm tra…" : "Ảnh tải lên" + (img.name ? ": " + img.name : ""));
    const el = h("img", { alt: "", referrerpolicy: "no-referrer" });
    el.addEventListener("load", () => {
      status.textContent = isUrl ? `OK · ${el.naturalWidth}×${el.naturalHeight}` : status.textContent;
    });
    el.addEventListener("error", () => {
      status.textContent = "Không tải được ảnh";
      status.className = "bad";
    });
    el.src = isUrl ? img.url : img.dataUrl;
    return h("div", { class: "thumb" }, el, status, onRemove ? onRemove : null);
  }

  function build(c) {
    const box = h("div", { class: "pv" });
    const links = c.links || [];
    const images = c.images || [];
    if (!c.text && !links.length && !images.length) return h("div", { class: "empty" }, "Chưa có nội dung để xem trước.");
    if (c.missing && c.missing.length) {
      box.append(h("div", { class: "pv-warn" }, "Chưa có giá trị cho: " + c.missing.map((k) => "{{" + k + "}}").join(", ")));
    }
    const linkList = links.length
      ? h("ul", { class: "pv-links" }, links.map((u) => h("li", {}, h("a", { href: u, target: "_blank", rel: "noopener noreferrer" }, u))))
      : null;
    if (linkList && c.linkMode === "START") box.append(linkList);
    if (c.text) box.append(h("div", { class: "pv-text" }, c.text));
    if (linkList && c.linkMode !== "START") box.append(linkList);
    if (images.length) box.append(h("div", { class: "thumbs" }, images.map((i) => thumb(i))));
    return box;
  }

  FBGA.preview = { build, thumb };
})(globalThis);
