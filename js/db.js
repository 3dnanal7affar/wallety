// سجل واحد في IndexedDB على هذا الجهاز فقط.
let db;
const open = () => db ??= new Promise((ok, no) => {
  const r = indexedDB.open('wallety', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onsuccess = () => { r.result.onclose = () => { db = null; }; ok(r.result); };
  r.onerror = () => { db = null; no(r.error); };
});
// اتصال أغلقه النظام في الخلفية يُفتح من جديد عند المحاولة التالية
const tx = (d, mode) => { try { return d.transaction('kv', mode); } catch (e) { db = null; throw e; } };
export async function load() {
  const d = await open();
  return new Promise((ok, no) => { const r = tx(d, 'readonly').objectStore('kv').get('state'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
}
export async function save(state) {
  const d = await open();
  return new Promise((ok, no) => {
    const t = tx(d, 'readwrite');
    t.objectStore('kv').put(state, 'state');
    t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error);
  });
}
