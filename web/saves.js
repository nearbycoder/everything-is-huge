// Saves live in this browser. They can also be written to a file, read back from one, or kept in step with a file in a
// folder that something else (Dropbox, iCloud, Syncthing) carries between machines.
const DB = 'everything-is-huge', open = () => new Promise((yes, no) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => { r.result.createObjectStore('saves', { keyPath: 'id' }); r.result.createObjectStore('misc'); }; r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error); });
let db; const at = async (store, mode, f) => { db ??= await open(); return new Promise((yes, no) => { const t = db.transaction(store, mode), r = f(t.objectStore(store)); t.oncomplete = () => yes(r?.result); t.onerror = () => no(t.error); }); };
export const FORMAT = 'everything-is-huge-save', VERSION = 1;
export const Saves = {
  list: async () => (await at('saves', 'readonly', (s) => s.getAll())).sort((a, b) => b.when - a.when),
  get: (id) => at('saves', 'readonly', (s) => s.get(id)),
  put: async (save) => { await at('saves', 'readwrite', (s) => s.put(save)); Saves.sync(save).catch(() => {}); return save; },
  remove: (id) => at('saves', 'readwrite', (s) => s.delete(id)),
  misc: (k) => at('misc', 'readonly', (s) => s.get(k)), keep: (k, v) => at('misc', 'readwrite', (s) => s.put(v, k)),
  pack: (save) => JSON.stringify({ format: FORMAT, version: VERSION, ...save }),
  /** Reads a file someone was given. Anything that is not one of ours is turned away with a reason. */
  unpack(text) {
    let o; try { o = JSON.parse(text); } catch { throw new Error('That file is not a save from this game.'); }
    if (o.format !== FORMAT || typeof o.text !== 'string' || !o.text.startsWith('huge|')) throw new Error('That file is not a save from this game.');
    if (o.version > VERSION) throw new Error('That save comes from a newer version of the game.');
    return { id: String(o.id ?? crypto.randomUUID()).slice(0, 64), name: String(o.name ?? 'Imported').slice(0, 40), mode: Math.max(0, Math.min(6, o.mode | 0)), hero: (o.hero | 0) & 3, when: Number(o.when) || Date.now(), day: o.day | 0, played: Number(o.played) || 0, zone: String(o.zone ?? '').slice(0, 20), text: o.text };
  },
  download(save) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([Saves.pack(save)], { type: 'application/json' })); a.download = `${save.name.replace(/[^\w -]/g, '') || 'save'}.huge`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); },
  pick: () => new Promise((yes) => { const i = document.createElement('input'); i.type = 'file'; i.accept = '.huge,application/json'; i.onchange = async () => yes(i.files[0] ? await i.files[0].text() : null); i.oncancel = () => yes(null); i.click(); }),

  // -- keeping a file in step
  canSync: 'showSaveFilePicker' in globalThis,
  async link() { const h = await showSaveFilePicker({ suggestedName: 'everything-is-huge.huge', types: [{ description: 'Save', accept: { 'application/json': ['.huge'] } }] }); await Saves.keep('sync', h); return h.name; },
  async linkOld() { const [h] = await showOpenFilePicker({ types: [{ description: 'Save', accept: { 'application/json': ['.huge'] } }] }); await Saves.keep('sync', h); return h; },
  linked: async () => (await Saves.misc('sync'))?.name ?? null, unlink: () => Saves.keep('sync', null),
  async sync(save) { const h = await Saves.misc('sync'); if (!h || (await h.queryPermission({ mode: 'readwrite' })) !== 'granted') return false; const w = await h.createWritable(); await w.write(Saves.pack(save)); await w.close(); return true; },
  async pull() { const h = await Saves.misc('sync'); if (!h) return null; if ((await h.queryPermission({ mode: 'readwrite' })) !== 'granted' && (await h.requestPermission({ mode: 'readwrite' })) !== 'granted') return null; const t = await (await h.getFile()).text(); return t ? Saves.unpack(t) : null; },
};
