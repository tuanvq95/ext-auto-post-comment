// Lớp bọc chrome.storage.local: mọi truy cập dữ liệu đi qua đây.
(function (g) {
  const FBGA = g.FBGA;
  const K = FBGA.STORAGE_KEYS;

  const clampInt = (v, min, max, fallback) => {
    const n = Math.round(Number(v));
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  };

  function sanitizeSettings(raw) {
    const d = FBGA.DEFAULT_SETTINGS;
    const s = { ...d, ...raw };
    s.schemaVersion = d.schemaVersion;
    s.defaultMode = s.defaultMode === "COMMENT" ? "COMMENT" : "POST";
    s.minDelaySec = clampInt(s.minDelaySec, 5, 3600, d.minDelaySec);
    s.maxDelaySec = clampInt(s.maxDelaySec, 5, 3600, d.maxDelaySec);
    if (s.maxDelaySec < s.minDelaySec) s.maxDelaySec = s.minDelaySec;
    s.maxTasksPerSession = clampInt(s.maxTasksPerSession, 1, 50, d.maxTasksPerSession);
    s.sessionBreakMin = clampInt(s.sessionBreakMin, 1, 1440, d.sessionBreakMin);
    s.cooldownMin = clampInt(s.cooldownMin, 1, 1440, d.cooldownMin);
    s.maxGroupsPerSession = clampInt(s.maxGroupsPerSession, 1, 20, d.maxGroupsPerSession);
    s.groupDelayMinSec = clampInt(s.groupDelayMinSec, 30, 3600, d.groupDelayMinSec);
    s.groupDelayMaxSec = clampInt(s.groupDelayMaxSec, 30, 7200, d.groupDelayMaxSec);
    if (s.groupDelayMaxSec < s.groupDelayMinSec) s.groupDelayMaxSec = s.groupDelayMinSec;
    s.autoSubmit = s.autoSubmit !== false;
    delete s.confirmBeforeSend; // cài đặt cũ, đã thay bằng autoSubmit
    s.duplicateDetection = Boolean(s.duplicateDetection);
    return s;
  }

  // Các ô nhập ở tab TASK (giá trị {{custom_text}}, nội dung chỉnh tạm, tên nhóm…) phải sống sót khi trang tải lại (chuyển nhóm).
  // Danh sách đã quét: chỉ giữ các trường cần để hiển thị lại.
  const cleanItems = (list, textKey, max) =>
    (Array.isArray(list) ? list : [])
      .filter((x) => x && typeof x.key === "string")
      .slice(0, max)
      .map((x) => ({ key: x.key.slice(0, 200), [textKey]: String(x[textKey] || "").slice(0, 120), done: !!x.done }));
  const cleanKeys = (list) => (Array.isArray(list) ? list : []).filter((k) => typeof k === "string").slice(0, 500);

  function sanitizeTaskDraft(raw) {
    raw = raw && typeof raw === "object" ? raw : {};
    const overrides = {};
    if (raw.overrides && typeof raw.overrides === "object") {
      for (const [k, v] of Object.entries(raw.overrides).slice(0, 50)) {
        if (typeof v === "string") overrides[String(k).slice(0, 80)] = v.slice(0, 10000);
      }
    }
    return {
      customText: String(raw.customText || "").slice(0, 500),
      groupName: String(raw.groupName || "").slice(0, 120),
      groupNameManual: !!raw.groupNameManual,
      collectMax: clampInt(raw.collectMax, 5, 100, 30),
      overrides,
      // Danh sách quét + ô đã tick: phải còn sau khi chuyển nhóm / tải lại trang.
      groupItems: cleanItems(raw.groupItems, "name", 500),
      groupSel: cleanKeys(raw.groupSel),
      listItems: cleanItems(raw.listItems, "label", 100),
      listSel: cleanKeys(raw.listSel),
      listGroupId: String(raw.listGroupId || "").slice(0, 120),
    };
  }

  async function get(key, fallback) {
    const r = await chrome.storage.local.get(key);
    return r[key] === undefined ? fallback : r[key];
  }

  async function set(key, value) {
    await chrome.storage.local.set({ [key]: value });
  }

  FBGA.storage = {
    sanitizeSettings,
    sanitizeTaskDraft,
    get,
    set,

    async getSettings() {
      return sanitizeSettings(await get(K.SETTINGS, {}));
    },
    async saveSettings(patch) {
      const next = sanitizeSettings({ ...(await this.getSettings()), ...patch });
      await set(K.SETTINGS, next);
      return next;
    },
    async resetSettings() {
      const next = sanitizeSettings({});
      await set(K.SETTINGS, next);
      return next;
    },

    async getUi() {
      return { ...FBGA.DEFAULT_UI, ...(await get(K.UI, {})) };
    },
    async saveUi(patch) {
      const next = { ...(await this.getUi()), ...patch };
      await set(K.UI, next);
      return next;
    },

    async getTaskDraft() {
      return sanitizeTaskDraft(await get(K.TASK, {}));
    },
    saveTaskDraft: (d) => set(K.TASK, sanitizeTaskDraft(d)),
    getTemplates: () => get(K.TEMPLATES, []),
    saveTemplates: (list) => set(K.TEMPLATES, list),
    getHistory: () => get(K.HISTORY, []),
    clearHistory: () => set(K.HISTORY, []),
  };
})(globalThis);
