// Service worker: khởi tạo mặc định, click icon, tải ảnh từ URL (cần quyền host do người dùng cấp).
importScripts("../shared/constants.js");

const K = FBGA.STORAGE_KEYS;
const MAX_IMG = 8 * 1024 * 1024;

chrome.runtime.onInstalled.addListener(async () => {
  const cur = await chrome.storage.local.get([K.SETTINGS, K.UI, K.TEMPLATES, K.HISTORY]);
  const init = {};
  if (!cur[K.SETTINGS]) init[K.SETTINGS] = FBGA.DEFAULT_SETTINGS;
  if (!cur[K.UI]) init[K.UI] = FBGA.DEFAULT_UI;
  if (!cur[K.TEMPLATES]) init[K.TEMPLATES] = [];
  if (!cur[K.HISTORY]) init[K.HISTORY] = [];
  if (Object.keys(init).length) await chrome.storage.local.set(init);
});

chrome.action.onClicked.addListener((tab) => {
  if (!tab || !tab.id) return;
  chrome.tabs.sendMessage(tab.id, { type: "FBGA_TOGGLE_SIDEBAR" }).catch(() => {});
});

function isPrivateHost(host) {
  host = host.toLowerCase();
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal") || host.startsWith("[")) return true;
  const m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(host);
  if (!m) return false;
  const a = +m[1], b = +m[2];
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

function toBase64(buf) {
  const bytes = new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

async function fetchImage(url) {
  let u;
  try {
    u = new URL(url);
  } catch (e) {
    return { ok: false, error: "URL không hợp lệ" };
  }
  if (!/^https?:$/.test(u.protocol)) return { ok: false, error: "Chỉ hỗ trợ http/https" };
  if (isPrivateHost(u.hostname)) return { ok: false, error: "Không tải ảnh từ địa chỉ nội bộ" };
  const granted = await chrome.permissions.contains({ origins: [u.origin + "/*"] });
  if (!granted) return { ok: false, code: "NO_PERMISSION", error: "Chưa cấp quyền tải ảnh từ URL (mở trang cấp quyền của extension)" };

  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(u.href, { credentials: "omit", signal: ctrl.signal });
    if (!res.ok) return { ok: false, error: "HTTP " + res.status };
    if (isPrivateHost(new URL(res.url).hostname)) return { ok: false, error: "Ảnh chuyển hướng về địa chỉ nội bộ" };
    const mime = (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (!/^image\/(png|jpeg|webp|gif)$/.test(mime)) return { ok: false, error: "Không phải ảnh png/jpeg/webp/gif (" + (mime || "không rõ") + ")" };
    if (Number(res.headers.get("content-length") || 0) > MAX_IMG) return { ok: false, error: "Ảnh quá lớn (>8MB)" };
    const buf = await res.arrayBuffer();
    if (buf.byteLength > MAX_IMG) return { ok: false, error: "Ảnh quá lớn (>8MB)" };
    return { ok: true, mime, base64: toBase64(buf) };
  } catch (e) {
    return { ok: false, error: e.name === "AbortError" ? "Hết thời gian tải ảnh" : String((e && e.message) || e) };
  } finally {
    clearTimeout(t);
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  const fromFacebook = sender.id === chrome.runtime.id && /^https:\/\/(www|web)\.facebook\.com\//.test(sender.url || "");
  if (!fromFacebook || !msg) return false;
  if (msg.type === "FBGA_FETCH_IMAGE") {
    fetchImage(String(msg.url || "")).then(sendResponse, (e) => sendResponse({ ok: false, error: String(e) }));
    return true;
  }
  if (msg.type === "FBGA_WHOAMI") {
    sendResponse({ tabId: sender.tab ? sender.tab.id : null });
    return false;
  }
  if (msg.type === "FBGA_OPEN_OPTIONS") {
    chrome.runtime.openOptionsPage();
    sendResponse({ ok: true });
  }
  return false;
});
