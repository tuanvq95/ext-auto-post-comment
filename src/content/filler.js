// Điền nội dung / đính kèm ảnh vào editor Facebook (Lexical). Không bao giờ tự bấm nút gửi.
(function (g) {
  const FBGA = g.FBGA;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function waitFor(fn, timeout, interval) {
    const end = Date.now() + (timeout || 3000);
    for (;;) {
      let v = null;
      try {
        v = fn();
      } catch (e) {}
      if (v) return v;
      if (Date.now() >= end) return null;
      await sleep(interval || 100);
    }
  }

  const textOf = (el) => el.innerText || el.textContent || "";
  const isEmpty = (el) => textOf(el).replace(/[\s\u200B]/g, "").length === 0;

  function rootFor(editorEl) {
    const f = editorEl.closest("form");
    if (f) return f;
    let n = editorEl;
    for (let i = 0; i < 6 && n.parentElement; i++) n = n.parentElement;
    return n;
  }

  function placeCaretAtEnd(el) {
    const sel = g.getSelection();
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    sel.removeAllRanges();
    sel.addRange(range);
  }

  async function insertText(editor, text) {
    const probe = text.replace(/\s+/g, "").slice(0, 12);
    const verify = () =>
      waitFor(() => textOf(editor).replace(/\s+/g, "").includes(probe), 900, 100);
    editor.focus();
    placeCaretAtEnd(editor);

    // 1) mô phỏng paste text/plain (Lexical xử lý tốt nhất)
    try {
      const dt = new DataTransfer();
      dt.setData("text/plain", text);
      editor.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
      if (await verify()) return { ok: true, method: "paste" };
      if (!isEmpty(editor)) return { ok: false, reason: "unexpected-content" };
    } catch (e) {}

    // 2) execCommand insertText
    try {
      editor.focus();
      placeCaretAtEnd(editor);
      document.execCommand("insertText", false, text);
      if (await verify()) return { ok: true, method: "execCommand" };
      if (!isEmpty(editor)) return { ok: false, reason: "unexpected-content" };
    } catch (e) {}

    // 3) từng dòng
    try {
      editor.focus();
      placeCaretAtEnd(editor);
      const lines = text.split("\n");
      for (let i = 0; i < lines.length; i++) {
        if (i > 0) document.execCommand("insertParagraph");
        if (lines[i]) document.execCommand("insertText", false, lines[i]);
      }
      if (await verify()) return { ok: true, method: "lines" };
    } catch (e) {}
    return { ok: false, reason: "no-method-worked" };
  }

  async function copyToClipboard(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (e) {
      return false;
    }
  }

  const b64ToBytes = (b64) => {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  };
  const EXT = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" };

  async function imageToFile(img, i) {
    if (img.kind === "upload") {
      const m = /^data:(image\/[a-z+.-]+);base64,(.+)$/i.exec(img.dataUrl || "");
      if (!m) throw new Error("Dữ liệu ảnh không hợp lệ");
      return new File([b64ToBytes(m[2])], img.name || `image-${i + 1}.${EXT[m[1]] || "jpg"}`, { type: m[1] });
    }
    const res = await chrome.runtime.sendMessage({ type: "FBGA_FETCH_IMAGE", url: img.url });
    if (!res || !res.ok) {
      const err = new Error((res && res.error) || "Không tải được ảnh");
      err.code = res && res.code;
      throw err;
    }
    return new File([b64ToBytes(res.base64)], `image-${i + 1}.${EXT[res.mime] || "jpg"}`, { type: res.mime });
  }

  function attachFiles(input, files) {
    const dt = new DataTransfer();
    files.forEach((f) => dt.items.add(f));
    input.files = dt.files;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }

  FBGA.filler = { sleep, waitFor, isEmpty, textOf, rootFor, insertText, copyToClipboard, imageToFile, attachFiles };
})(globalThis);
