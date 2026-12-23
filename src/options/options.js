const ORIGINS = ["https://*/*", "http://*/*"];
const $ = (id) => document.getElementById(id);

async function refresh() {
  const ok = await chrome.permissions.contains({ origins: ORIGINS });
  $("status").textContent = ok ? "Đã cấp quyền" : "Chưa cấp quyền";
  $("grant").disabled = ok;
  $("revoke").disabled = !ok;
}
$("grant").addEventListener("click", async () => {
  await chrome.permissions.request({ origins: ORIGINS });
  refresh();
});
$("revoke").addEventListener("click", async () => {
  await chrome.permissions.remove({ origins: ORIGINS });
  refresh();
});
refresh();
