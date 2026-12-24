// Sao lưu / khôi phục: xuất JSON, kiểm tra + làm sạch khi nhập, gộp hoặc thay thế.
(function (g) {
  const FBGA = g.FBGA;
  const K = () => FBGA.STORAGE_KEYS;
  const APP = "facebook-group-assistant";
  const STATUSES = ["PENDING", "READY_FOR_REVIEW", "CONFIRMED", "COMPLETED", "FAILED", "CANCELLED"];
  const MAX_TEMPLATES = 500;
  const MAX_HISTORY = 200;
  const str = (v, n) => String(v == null ? "" : v).slice(0, n);

  function cleanHistory(arr) {
    const out = [];
    for (const e of arr.slice(0, 1000)) {
      if (!e || typeof e !== "object") continue;
      const id = str(e.id, 60);
      if (!id || !STATUSES.includes(e.status)) continue;
      out.push({
        id, time: str(e.time, 40), groupName: str(e.groupName, 120), groupId: str(e.groupId, 120),
        type: e.type === "COMMENT" ? "COMMENT" : "POST", templateId: str(e.templateId, 80), templateName: str(e.templateName, 80),
        postKey: str(e.postKey, 80), hash: str(e.hash, 40), status: e.status, summary: str(e.summary, 120),
        submitted: e.submitted === true,
        error: e.error ? str(e.error, 300) : null,
        warnings: Array.isArray(e.warnings) ? e.warnings.slice(0, 5).map((w) => str(w, 200)) : [],
      });
      if (out.length >= MAX_HISTORY) break;
    }
    return out;
  }

  async function exportData(opts) {
    const data = {
      app: APP, schema: 1, version: FBGA.VERSION, exportedAt: new Date().toISOString(),
      settings: await FBGA.storage.getSettings(),
      templates: await FBGA.templates.list(),
    };
    if (FBGA.registry.isCustomized()) data.selectors = FBGA.registry.getRegistry();
    if (opts && opts.history) data.history = await FBGA.history.list();
    return data;
  }

  // Dữ liệu nhập vào KHÔNG được tin: mọi template đi qua sanitize, cấu hình qua sanitizeSettings, selector qua validate.
  function parse(text) {
    const out = { ok: false, errors: [], warnings: [], data: null };
    let obj;
    try {
      obj = JSON.parse(text);
    } catch (e) {
      out.errors.push("Tệp không phải JSON hợp lệ: " + e.message);
      return out;
    }
    if (!obj || typeof obj !== "object" || obj.app !== APP) {
      out.errors.push("Đây không phải tệp sao lưu của Facebook Group Assistant.");
      return out;
    }
    if (obj.schema !== 1) {
      out.errors.push("Phiên bản tệp sao lưu không được hỗ trợ (schema " + obj.schema + ").");
      return out;
    }
    const data = { settings: null, templates: null, selectors: null, history: null };
    if (obj.settings && typeof obj.settings === "object") data.settings = FBGA.storage.sanitizeSettings(obj.settings);
    if (Array.isArray(obj.templates)) {
      if (obj.templates.length > MAX_TEMPLATES) out.warnings.push(`Chỉ nhập ${MAX_TEMPLATES} template đầu tiên.`);
      const ids = new Set();
      const list = [];
      obj.templates.slice(0, MAX_TEMPLATES).forEach((raw, i) => {
        const r = FBGA.templates.sanitize(raw && typeof raw === "object" ? raw : {});
        if (!r.ok) {
          out.warnings.push(`Template #${i + 1} (${str(raw && raw.name, 40) || "không tên"}) bị bỏ qua: ${r.errors[0]}`);
          return;
        }
        const t = r.template;
        if (raw.updatedAt) t.updatedAt = str(raw.updatedAt, 40);
        if (ids.has(t.id)) t.id = t.id + "_" + ids.size;
        ids.add(t.id);
        list.push(t);
      });
      data.templates = list;
    }
    if (obj.selectors) {
      const v = FBGA.registry.validate(obj.selectors);
      if (v.ok) data.selectors = obj.selectors;
      else out.warnings.push("Cấu hình nhận diện bị bỏ qua: " + v.errors[0]);
    }
    if (Array.isArray(obj.history)) data.history = cleanHistory(obj.history);
    if (!data.settings && !data.templates && !data.selectors && !data.history) {
      out.errors.push("Tệp không chứa dữ liệu nào dùng được.");
      return out;
    }
    out.ok = true;
    out.data = data;
    return out;
  }

  // o = { templates: 'merge'|'replace'|'skip', settings: bool, selectors: bool, history: 'merge'|'replace'|'skip' }
  async function apply(data, o) {
    const res = { templates: 0, settings: false, selectors: false, history: 0 };
    if (data.templates && o.templates !== "skip") {
      let list = data.templates;
      if (o.templates === "merge") {
        const map = new Map((await FBGA.templates.list()).map((t) => [t.id, t]));
        data.templates.forEach((t) => map.set(t.id, t));
        list = Array.from(map.values());
      }
      await FBGA.storage.saveTemplates(list);
      res.templates = data.templates.length;
    }
    if (data.settings && o.settings) {
      await FBGA.storage.set(K().SETTINGS, data.settings);
      res.settings = true;
    }
    if (data.selectors && o.selectors) {
      const r = await FBGA.registry.save(data.selectors);
      res.selectors = !!r.ok;
    }
    if (data.history && o.history !== "skip") {
      let list = data.history;
      if (o.history === "merge") {
        const map = new Map((await FBGA.history.list()).map((e) => [e.id, e]));
        data.history.forEach((e) => map.set(e.id, e));
        list = Array.from(map.values()).sort((a, b) => String(b.time).localeCompare(String(a.time))).slice(0, MAX_HISTORY);
      }
      await FBGA.storage.set(K().HISTORY, list);
      res.history = data.history.length;
    }
    return res;
  }

  FBGA.backup = { exportData, parse, apply };
})(globalThis);
