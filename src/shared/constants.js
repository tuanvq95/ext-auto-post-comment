// Namespace dùng chung giữa content script và service worker (không cần bundler).
(function (g) {
  const FBGA = (g.FBGA = g.FBGA || {});

  FBGA.VERSION = "0.7.3";

  FBGA.STORAGE_KEYS = {
    SETTINGS: "fbga_settings",
    TEMPLATES: "fbga_templates",
    HISTORY: "fbga_history",
    UI: "fbga_ui",
    SELECTORS: "fbga_selectors",
    SESSION: "fbga_session",
    MULTI: "fbga_multi",
    TASK: "fbga_task",
    WALK: "fbga_walk",
  };

  // Thời gian còn lại dạng m:ss hoặc h:mm:ss.
  FBGA.formatLeft = (ms) => {
    const total = Math.max(0, Math.ceil(ms / 1000));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const pad = (n) => String(n).padStart(2, "0");
    return `${h ? h + ":" + pad(m) : m}:${pad(total % 60)}`;
  };

  FBGA.MODES ={ POST: "POST", COMMENT: "COMMENT" };

  FBGA.TASK_STATUS = {
    PENDING: "PENDING",
    READY_FOR_REVIEW: "READY_FOR_REVIEW",
    CONFIRMED: "CONFIRMED",
    COMPLETED: "COMPLETED",
    FAILED: "FAILED",
    CANCELLED: "CANCELLED",
  };

  FBGA.DEFAULT_SETTINGS = {
    schemaVersion: 1,
    defaultMode: "POST",
    minDelaySec: 30,
    maxDelaySec: 90,
    maxTasksPerSession: 5,
    sessionBreakMin: 15,
    cooldownMin: 30,
    maxGroupsPerSession: 3,
    groupDelayMinSec: 120,
    groupDelayMaxSec: 300,
    autoSubmit: true, // tự bấm "Đăng"; tắt để quay về chế độ tự bấm tay
    duplicateDetection: true,
  };

  FBGA.DEFAULT_UI = { collapsed: false, activeTab: "TASK", mode: null, selected: {}, commentScope: "LIST", postScope: "HERE" };
})(globalThis);
