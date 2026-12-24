// CSS nằm trong Shadow DOM => không xung đột với CSS của Facebook.
(function (g) {
  g.FBGA.styles = `
:host { all: initial; }
*, *::before, *::after { box-sizing: border-box; }

.app {
  --bg: #ffffff; --surface: #f5f6f8; --border: #e2e5ea;
  --text: #1c1e21; --muted: #65676b;
  --primary: #2563eb; --primary-weak: #e8effd;
  --ok: #16a34a; --warn: #d97706; --danger: #dc2626;
  --w: min(360px, 100vw);
  font: 14px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  color: var(--text);
}

.panel {
  position: fixed; top: 0; right: 0; z-index: 2147483000;
  width: var(--w); height: 100vh;
  display: flex; flex-direction: column;
  background: var(--bg); border-left: 1px solid var(--border);
  box-shadow: -2px 0 16px rgba(0,0,0,.12);
  transition: transform .2s ease;
}
.app.collapsed .panel { transform: translateX(105%); box-shadow: none; }

.edge-toggle {
  position: fixed; top: 50%; right: var(--w); transform: translateY(-50%);
  z-index: 2147483000; width: 22px; height: 56px; padding: 0;
  display: flex; align-items: center; justify-content: center;
  background: var(--primary); color: #fff; border: 0; cursor: pointer;
  border-radius: 8px 0 0 8px; transition: right .2s ease;
}
.app.collapsed .edge-toggle { right: 0; }

.header { display: flex; align-items: center; gap: 8px; padding: 12px 14px; border-bottom: 1px solid var(--border); }
.header h1 { flex: 1; margin: 0; font-size: 15px; font-weight: 700; }
.icon-btn { display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; padding: 0;
  background: transparent; color: var(--muted); border: 0; border-radius: 6px; cursor: pointer; }
.icon-btn:hover { background: var(--surface); color: var(--text); }

.tabs { display: flex; border-bottom: 1px solid var(--border); }
.tab { flex: 1; display: flex; align-items: center; justify-content: center; gap: 6px; padding: 10px 0;
  background: none; border: 0; border-bottom: 2px solid transparent; color: var(--muted);
  font: inherit; font-weight: 600; cursor: pointer; }
.tab:hover { color: var(--text); }
.tab.active { color: var(--primary); border-bottom-color: var(--primary); }

.body { flex: 1; overflow-y: auto; padding: 14px; display: flex; flex-direction: column; gap: 14px; }

.card { background: var(--bg); border: 1px solid var(--border); border-radius: 10px; padding: 12px; }
.card h2 { margin: 0 0 8px; font-size: 11px; letter-spacing: .06em; text-transform: uppercase; color: var(--muted); }
.hint { margin: 6px 0 0; font-size: 12px; color: var(--muted); }
.empty { padding: 14px; text-align: center; background: var(--surface); border-radius: 8px; color: var(--muted); font-size: 13px; }

.segmented { display: flex; background: var(--surface); border-radius: 8px; padding: 3px; gap: 3px; }
.segmented button { flex: 1; display: flex; align-items: center; justify-content: center; gap: 6px; padding: 7px 0;
  border: 0; border-radius: 6px; background: transparent; color: var(--muted); font: inherit; font-weight: 600; cursor: pointer; }
.segmented button.active { background: var(--bg); color: var(--primary); box-shadow: 0 1px 3px rgba(0,0,0,.12); }

label.field { display: block; margin-bottom: 10px; }
label.field > span { display: block; margin-bottom: 4px; font-size: 12px; font-weight: 600; }
input[type="number"], select {
  width: 100%; padding: 7px 9px; font: inherit; color: var(--text);
  background: var(--bg); border: 1px solid var(--border); border-radius: 6px;
}
input:focus, select:focus { outline: 2px solid var(--primary-weak); border-color: var(--primary); }
select:disabled { background: var(--surface); color: var(--muted); }
.row { display: flex; gap: 10px; }
.row > * { flex: 1; }

.switch { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 6px 0; }
.switch input { width: 36px; height: 20px; accent-color: var(--primary); cursor: pointer; }

.controls { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; padding: 8px 6px;
  font: inherit; font-weight: 600; font-size: 13px; color: var(--text);
  background: var(--bg); border: 1px solid var(--border); border-radius: 8px; cursor: pointer; }
.btn:hover:not(:disabled) { background: var(--surface); }
.btn:disabled { opacity: .45; cursor: not-allowed; }
.btn.primary { background: var(--primary); border-color: var(--primary); color: #fff; }
.btn.primary:hover:not(:disabled) { background: #1d4ed8; }
.btn.danger { color: var(--danger); }
.btn.block { width: 100%; margin-top: 8px; }

.footer { display: flex; align-items: center; gap: 8px; padding: 8px 14px; border-top: 1px solid var(--border);
  background: var(--surface); font-size: 12px; color: var(--muted); }
.dot { width: 8px; height: 8px; border-radius: 50%; background: var(--ok); }
.dot.warn { background: var(--warn); }
.dot.err { background: var(--danger); }
.footer .grow { flex: 1; }

[hidden] { display: none !important; }
input[type="text"], textarea {
  width: 100%; padding: 7px 9px; font: inherit; color: var(--text);
  background: var(--bg); border: 1px solid var(--border); border-radius: 6px;
}
textarea { resize: vertical; min-height: 80px; line-height: 1.45; }
input[type="text"]:focus, textarea:focus { outline: 2px solid var(--primary-weak); border-color: var(--primary); }

.card-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; }
.card-head h2 { margin: 0; }
.btn.small { padding: 4px 10px; font-size: 12px; }

.tpl-list { display: flex; flex-direction: column; gap: 8px; }
.tpl-item { display: flex; align-items: center; gap: 6px; padding: 8px; border: 1px solid var(--border); border-radius: 8px; }
.tpl-item.off .tpl-main { opacity: .5; }
.tpl-main { flex: 1; min-width: 0; }
.tpl-name { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.tpl-meta { font-size: 12px; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.mini-switch { width: 16px; height: 16px; accent-color: var(--primary); cursor: pointer; }

.chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
.chip { padding: 2px 8px; font: inherit; font-size: 12px; color: var(--primary); background: var(--primary-weak);
  border: 0; border-radius: 999px; cursor: pointer; }
.inline-form { display: flex; gap: 6px; margin-bottom: 8px; }
.inline-form input { flex: 1; }
.actions { display: flex; gap: 8px; }
.actions .btn { flex: 1; }

.error-box { display: none; padding: 8px 10px; margin-bottom: 10px; font-size: 12px; color: var(--danger);
  background: #fef2f2; border: 1px solid #fecaca; border-radius: 8px; }
.error-box ul { margin: 0; padding-left: 16px; }

.pv { display: flex; flex-direction: column; gap: 8px; padding: 10px; background: var(--surface); border-radius: 8px; }
.pv-text { white-space: pre-wrap; word-break: break-word; }
.pv-links { margin: 0; padding-left: 16px; font-size: 12px; word-break: break-all; }
.pv-links a { color: var(--primary); }
.pv-warn { padding: 6px 8px; font-size: 12px; color: #92400e; background: #fffbeb; border: 1px solid #fde68a; border-radius: 6px; }
.thumbs { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; }
.thumb { position: relative; display: flex; flex-direction: column; gap: 2px; font-size: 11px; color: var(--muted); min-width: 0; }
.thumb img { width: 100%; height: 90px; object-fit: cover; border-radius: 6px; background: #e5e7eb; }
.thumb span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.thumb .bad { color: var(--danger); }
.thumb .rm { position: absolute; top: 4px; right: 4px; width: 22px; height: 22px; padding: 0; display: flex;
  align-items: center; justify-content: center; color: #fff; background: rgba(0,0,0,.6); border: 0; border-radius: 50%; cursor: pointer; }

.badge { display: inline-block; padding: 2px 10px; font-size: 12px; font-weight: 700; border-radius: 999px; background: var(--surface); color: var(--muted); }
.badge.PENDING, .badge.CONFIRMED { background: var(--primary-weak); color: var(--primary); }
.badge.READY_FOR_REVIEW { background: #fffbeb; color: #92400e; }
.badge.COMPLETED { background: #dcfce7; color: #166534; }
.badge.FAILED { background: #fee2e2; color: #991b1b; }
.target { display: flex; gap: 8px; align-items: flex-start; padding: 8px; margin-top: 6px; font-size: 12px;
  border: 1px solid var(--border); border-radius: 8px; cursor: pointer; }
.target input { margin-top: 2px; accent-color: var(--primary); }
.target span { flex: 1; min-width: 0; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
.btn-row { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.warn-list { margin: 6px 0 0; padding-left: 16px; font-size: 12px; color: #92400e; }
.hrow { display: flex; gap: 8px; align-items: center; padding: 6px 0; border-bottom: 1px solid var(--border); }
.hmark { width: 18px; text-align: center; font-weight: 700; }
.hrow.ok .hmark { color: var(--ok); }
.hrow.missing .hmark { color: var(--danger); }
.hrow.missing.opt .hmark, .hrow.blocked .hmark { color: var(--muted); }
.hmain { flex: 1; min-width: 0; }
.hname { font-size: 13px; font-weight: 600; }
.hmeta { font-size: 11px; color: var(--muted); }
details { margin-top: 10px; }
summary { cursor: pointer; font-weight: 600; font-size: 12px; color: var(--muted); }
.mono { font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 11px; white-space: pre; margin-top: 8px; }
.hl { position: fixed; z-index: 2147482999; pointer-events: none; border: 3px solid var(--primary); border-radius: 8px; background: rgba(37,99,235,.08); }
.segmented button:disabled { opacity: .5; cursor: not-allowed; }
.hrow.alert .hmark { color: var(--danger); }
.hrow.alert .hname { color: var(--danger); }
.btn.block + .btn.block { margin-top: 6px; }
.hist { padding: 8px 0; border-bottom: 1px solid var(--border); }
.hist:last-child { border-bottom: 0; }
.hist-top { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; font-size: 12px; color: var(--muted); }
.hist-main { font-weight: 600; font-size: 13px; margin-top: 2px; }
.hist-sum { font-size: 12px; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.hist-err { font-size: 12px; color: var(--danger); }
.tag { padding: 1px 7px; border-radius: 999px; background: var(--surface); font-size: 11px; font-weight: 700; color: var(--muted); }
.tab { font-size: 12px; }
.card.flash { border-color: var(--primary); box-shadow: 0 0 0 3px var(--primary-weak); }
`;
})(globalThis);
