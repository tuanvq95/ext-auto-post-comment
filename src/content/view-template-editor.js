// Form thêm/sửa template. Draft nằm trong ctx.state.editor.draft (không re-render khi gõ).
(function (g) {
  const FBGA = g.FBGA;
  const { h, icon } = FBGA.dom;
  const L = FBGA.TEMPLATE_LIMITS;

  // Nén ảnh upload về JPEG <= 1280px để vừa chrome.storage.
  async function fileToDataUrl(file) {
    if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) throw new Error("Định dạng không hỗ trợ: " + file.name);
    if (file.size > L.uploadBytes) throw new Error("Ảnh quá lớn (>8MB): " + file.name);
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * scale));
    const hh = Math.max(1, Math.round(bmp.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = hh;
    const c2d = canvas.getContext("2d");
    c2d.fillStyle = "#fff";
    c2d.fillRect(0, 0, w, hh);
    c2d.drawImage(bmp, 0, 0, w, hh);
    if (bmp.close) bmp.close();
    for (const q of [0.85, 0.7, 0.55]) {
      const d = canvas.toDataURL("image/jpeg", q);
      if (d.length <= L.imageData) return d;
    }
    throw new Error("Ảnh vẫn quá nặng sau khi nén: " + file.name);
  }

  FBGA.views = FBGA.views || {};
  FBGA.views.templateEditor = function renderEditor(ctx) {
    const { editor } = ctx.state;
    const d = editor.draft;
    const isComment = d.type === "COMMENT";
    const maxImg = FBGA.templates.maxImages(d.type);

    const errBox = h("div", { class: "error-box" });
    const showErrors = (list) => {
      errBox.replaceChildren(h("ul", {}, list.map((e) => h("li", {}, e))));
      errBox.style.display = list.length ? "block" : "none";
    };

    // --- preview ---
    const pvBox = h("div");
    const refreshPreview = () => {
      const { links } = FBGA.templates.parseLinks(d.linksText);
      pvBox.replaceChildren(
        FBGA.preview.build(
          FBGA.templates.compose(
            { content: d.content, links, images: d.images, linkPosition: d.linkPosition },
            { groupName: "Tên nhóm mẫu", customText: "(nội dung tùy chỉnh)" }
          )
        )
      );
    };

    // --- images ---
    const imgList = h("div");
    const imgCount = h("span", { class: "hint", style: "margin:0" });
    const renderImages = () => {
      imgCount.textContent = `${d.images.length}/${maxImg} ảnh`;
      imgList.replaceChildren(
        d.images.length
          ? h(
            "div",
            { class: "thumbs" },
            d.images.map((img) =>
              FBGA.preview.thumb(
                img,
                h(
                  "button",
                  {
                    class: "rm",
                    title: "Xóa ảnh",
                    onClick: () => {
                      d.images = d.images.filter((x) => x.id !== img.id);
                      renderImages();
                      refreshPreview();
                    },
                  },
                  icon("x", 12)
                )
              )
            )
          )
          : h("div", { class: "empty" }, "Chưa có ảnh.")
      );
    };
    const canAddImage = () => {
      if (d.images.length >= maxImg) {
        showErrors([isComment ? "Comment chỉ đính kèm được 1 ảnh." : `Tối đa ${L.images} ảnh.`]);
        return false;
      }
      return true;
    };
    const uid = () => "img_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

    const urlInput = h("input", { type: "text", placeholder: "https://… (URL ảnh)" });
    const addUrl = () => {
      if (!canAddImage()) return;
      const u = FBGA.templates.normalizeUrl(urlInput.value);
      if (!u) return showErrors(["URL ảnh không hợp lệ (cần http/https)."]);
      d.images.push({ id: uid(), kind: "url", url: u });
      urlInput.value = "";
      showErrors([]);
      renderImages();
      refreshPreview();
    };
    const fileInput = h("input", {
      type: "file",
      accept: "image/png,image/jpeg,image/webp,image/gif",
      multiple: true,
      style: "display:none",
      onChange: async (e) => {
        const files = Array.from(e.target.files || []);
        e.target.value = "";
        const errs = [];
        for (const f of files) {
          if (d.images.length >= maxImg) {
            errs.push(isComment ? "Comment chỉ đính kèm được 1 ảnh." : `Tối đa ${L.images} ảnh.`);
            break;
          }
          try {
            d.images.push({ id: uid(), kind: "upload", name: f.name, dataUrl: await fileToDataUrl(f) });
          } catch (err) {
            errs.push(err.message || String(err));
          }
        }
        showErrors(errs);
        renderImages();
        refreshPreview();
      },
    });

    // --- fields ---
    const contentTa = h("textarea", {
      rows: 8,
      maxlength: L.content,
      value: d.content,
      onInput: (e) => {
        d.content = e.target.value;
        refreshPreview();
      },
    });
    const insertPlaceholder = (key) => {
      const token = "{{" + key + "}}";
      contentTa.setRangeText(token, contentTa.selectionStart, contentTa.selectionEnd, "end");
      contentTa.focus();
      d.content = contentTa.value;
      refreshPreview();
    };

    const save = async () => {
      const res = await ctx.saveTemplate(d);
      if (!res.ok) showErrors(res.errors);
    };

    renderImages();
    refreshPreview();

    return h(
      "div",
      { style: "display:contents" },
      h(
        "section",
        { class: "card" },
        h("h2", {}, (editor.mode === "edit" ? "Sửa" : "Thêm") + " template " + (isComment ? "comment" : "đăng bài")),
        errBox,
        h(
          "label",
          { class: "field" },
          h("span", {}, "Tên template *"),
          h("input", { type: "text", maxlength: L.name, value: d.name, onInput: (e) => (d.name = e.target.value) })
        ),
        h(
          "label",
          { class: "field" },
          h("span", {}, "Mô tả"),
          h("input", { type: "text", maxlength: L.description, value: d.description || "", onInput: (e) => (d.description = e.target.value) })
        ),
        h("label", { class: "field", style: "margin-bottom:0" }, h("span", {}, "Nội dung"), contentTa),
        h(
          "div",
          { class: "chips" },
          FBGA.PLACEHOLDERS.map((p) => h("button", { class: "chip", title: p.hint, onClick: () => insertPlaceholder(p.key) }, "{{" + p.key + "}}"))
        ),
        h("p", { class: "hint" }, "Bấm filed để chèn tại vị trí con trỏ."),
        h(
          "label",
          { class: "field", style: "margin-top:10px" },
          h("span", {}, "Link (mỗi dòng một link)"),
          h("textarea", {
            rows: 3,
            placeholder: "https://example.com",
            value: d.linksText,
            onInput: (e) => {
              d.linksText = e.target.value;
              refreshPreview();
            },
          })
        ),
        h(
          "label",
          { class: "field" },
          h("span", {}, "Vị trí link (khi nội dung không dùng {{links}} / {{link1}})"),
          h(
            "select",
            {
              value: d.linkPosition || "END",
              onChange: (e) => {
                d.linkPosition = e.target.value;
                refreshPreview();
              },
            },
            h("option", { value: "END" }, "Cuối bài (mặc định)"),
            h("option", { value: "START" }, "Đầu bài")
          ),
          h("p", { class: "hint" }, "Muốn đặt link giữa bài? Bấm biến {{links}} hoặc {{link1}} ở phần dòng cần chèn.")
        ),
        h(
          "label",
          { class: "switch" },
          h("span", {}, "Bật template"),
          h("input", { type: "checkbox", checked: d.enabled, onChange: (e) => (d.enabled = e.target.checked) })
        )
      ),
      h(
        "section",
        { class: "card" },
        h("div", { class: "card-head" }, h("h2", {}, "Hình ảnh"), imgCount),
        h("div", { class: "inline-form" }, urlInput, h("button", { class: "btn small", onClick: addUrl }, icon("link", 14), "Thêm")),
        h("button", { class: "btn small block", style: "margin:0 0 8px", onClick: () => fileInput.click() }, icon("upload", 14), "Tải ảnh từ máy"),
        fileInput,
        imgList,
        h(
          "p",
          { class: "hint" },
          "Ảnh tải lên được nén về JPEG ≤1280px. Với ảnh URL, Facebook có thể chặn hiển thị preview."
        )
      ),
      h("section", { class: "card" }, h("h2", {}, "Xem trước"), pvBox),
      h(
        "div",
        { class: "actions" },
        h("button", { class: "btn", onClick: () => ctx.closeEditor() }, "Hủy"),
        h("button", { class: "btn primary", onClick: save }, "Lưu template")
      )
    );
  };
})(globalThis);
