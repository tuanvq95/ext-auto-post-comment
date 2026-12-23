// Điểm vào content script: chống inject trùng, khởi tạo sidebar.
(function (g) {
  if (g.__FBGA_LOADED__) return;
  g.__FBGA_LOADED__ = true;

  const sidebar = new g.FBGA.Sidebar();
  sidebar.init().catch((err) => console.error("[FBGA] init failed:", err));
})(globalThis);
