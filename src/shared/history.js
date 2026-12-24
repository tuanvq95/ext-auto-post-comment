// Lịch sử tác vụ (ghi tuần tự để tránh ghi đè lẫn nhau).
(function (g) {
  const FBGA = g.FBGA;
  const K = FBGA.STORAGE_KEYS;
  const MAX = 200;
  let queue = Promise.resolve();
  const enqueue = (fn) => (queue = queue.then(fn, fn));

  FBGA.history = {
    hash(text) {
      const s = String(text || "").replace(/\s+/g, " ").trim();
      let h = 5381;
      for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
      return (h >>> 0).toString(36) + "." + s.length;
    },
    // Trùng = đã HOÀN TẤT (hoặc extension đã tự bấm gửi) cùng loại + cùng nội dung (POST: cùng nhóm; COMMENT: cùng bài viết).
    async isDuplicate(q) {
      const l = await this.list();
      return l.some(
        (e) => (e.status === "COMPLETED" || e.submitted === true) && e.type === q.type && e.hash === q.hash && (q.type === "POST" ? e.groupId === q.groupId : !!q.postKey && e.postKey === q.postKey)
      );
    },
    async list() {
      const l = await FBGA.storage.get(K.HISTORY, []);
      return Array.isArray(l) ? l : [];
    },
    add(entry) {
      return enqueue(async () => {
        const l = await this.list();
        l.unshift(entry);
        if (l.length > MAX) l.length = MAX;
        await FBGA.storage.set(K.HISTORY, l);
      });
    },
    update(id, patch) {
      return enqueue(async () => {
        const l = await this.list();
        const e = l.find((x) => x.id === id);
        if (!e) return;
        Object.assign(e, patch, { updatedAt: new Date().toISOString() });
        await FBGA.storage.set(K.HISTORY, l);
      });
    },
  };
})(globalThis);
