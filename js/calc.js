// منطق الحسابات فقط: دوال على حالة { tx, sd, ov, ord } بلا واجهة ولا تخزين.
export const CATS = { bk: 'البنك', fo: 'طعام', fr: 'الأصدقاء', gym: 'النادي', home: 'الأهل', tr: 'المواصلات', ot: 'آخر', el: 'دفع إلكتروني', ns: 'نقص', mom: 'ذمة الوالدة' };
export const ACCOUNTS = { sal: 'الراتب', sav: 'التوفير' };
export const emptyState = () => ({ tx: [], sd: 27, ov: {} });

const pad = n => String(n).padStart(2, '0');
export const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const local = s => new Date(s + 'T00:00:00');
export const addDays = (s, n) => { const d = local(s); d.setDate(d.getDate() + n); return iso(d); };

export const latin = s => String(s).replace(/[٠-٩]/g, d => d.charCodeAt(0) - 0x660).replace(/[۰-۹]/g, d => d.charCodeAt(0) - 0x6F0);
export const num = s => +latin(s).replace(/\D/g, '').slice(0, 12);
export const fmt = n => Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 }).replace('-', '−');
export const level = w => w >= 3e5 ? 'hi' : w >= 1e5 ? 'md' : w < 0 ? 'neg' : 'lo';

/* الشهر المالي */
function starts(S, d) {
  const [y, m] = d.split('-').map(Number), out = [];
  for (let k = -2; k <= 2; k++) {
    const f = new Date(y, m - 1 + k, 1), key = iso(f).slice(0, 7);
    const last = new Date(f.getFullYear(), f.getMonth() + 1, 0).getDate();
    out.push({ key, start: S.ov[key] || `${key}-${pad(Math.min(S.sd, last))}` });
  }
  return out.sort((a, b) => a.start < b.start ? -1 : a.start > b.start ? 1 : 0);
}
export const periodOf = (S, d) => starts(S, d).filter(x => x.start <= d).pop().start;
export const nextStart = (S, p) => starts(S, p).find(x => x.start > p).start;
export const prevStart = (S, p) => starts(S, p).filter(x => x.start < p).pop().start;
export const endOf = (S, p) => addDays(nextStart(S, p), -1);

export function periods(S, today) {
  const set = new Set(S.tx.map(t => periodOf(S, t.d)));
  let p = periodOf(S, today);
  for (let i = 0; i < 7; i++) { set.add(p); p = prevStart(S, p); }
  return [...set].sort().reverse();
}
export function startError(S, p, d) {
  if (!d) return 'اختر تاريخاً';
  const lo = prevStart(S, p), hi = nextStart(S, p);
  return d <= lo || d >= hi ? `اختر تاريخاً بين ${addDays(lo, 1)} و${addDays(hi, -1)}` : null;
}
export const hasOverride = (S, p) => !!S.ov[starts(S, p).find(x => x.start === p).key];
// d = null يعيد البداية الافتراضية
export function setStart(S, p, d) {
  const { key } = starts(S, p).find(x => x.start === p);
  if (d) S.ov[key] = d; else delete S.ov[key];
  const now = starts(S, key + '-15').find(x => x.key === key).start;
  if (S.ord?.[p] && now !== p) { S.ord[now] = S.ord[p]; delete S.ord[p]; }
}

/* الأرصدة */
function effects(t) {
  switch (t.k) {
    case 'dep': return { [t.a]: t.m };
    case 'wd': return { [t.a]: -t.m, cash: t.m };
    case 'ex': return { ...(t.a && { [t.a]: -t.m }), ...((!t.a || t.w) && { cash: -t.w }) };
    case 'gap': return { cash: -t.m };
    case 'rep': return { cash: t.m };
  }
}
function apply(b, t) { for (const [a, v] of Object.entries(effects(t))) b[a] += v; }
const zero = () => ({ cash: 0, sal: 0, sav: 0 });
const oldest = L => L.slice().sort((a, b) => a.d === b.d ? a.id - b.id : a.d < b.d ? -1 : 1);

export function balances(S) { const b = zero(); S.tx.forEach(t => apply(b, t)); return b; }
export const isDebt = t => t.k === 'rep' || t.k === 'ex' && t.t === 'mom';
export const debt = S => S.tx.reduce((r, t) => isDebt(t) ? r + (t.k === 'rep' ? -t.m : t.m) : r, 0);

export function before(S) {
  const b = zero(), out = new Map();
  oldest(S.tx).forEach(t => { if (t.k === 'ex') out.set(t.id, b[t.a || 'cash']); apply(b, t); });
  return out;
}
// الأحدث أولاً. الدفع الإلكتروني لا يمس النقدي (w = 0) فلا يظهر في سجله.
export function accountLog(S, a) {
  let after = 0;
  return oldest(S.tx).filter(t => a in effects(t)).map(t => ({ t, after: after += effects(t)[a] })).reverse();
}

/* السجل والملخص */
const inPeriod = (S, p) => { const e = endOf(S, p); return t => t.d >= p && t.d <= e; };
const counts = t => t.t !== 'mom' && t.t !== 'ns';
const plain = s => latin(s).toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/٬/g, ',');

export function monthLog(S, p, { q = '', cat = '' } = {}) {
  const k = plain(q.trim()), now = inPeriod(S, p);
  const L = oldest(S.tx.filter(t => t.k === 'ex' && now(t) && (!cat || t.t === cat)
    && (!k || plain([t.n, CATS[t.t], t.d, t.m, fmt(t.m)].join(' ')).includes(k)))).reverse();
  const at = new Map((S.ord?.[p] || []).map((id, i) => [id, i]));
  return at.size ? L.sort((a, b) => (at.get(a.id) ?? -1) - (at.get(b.id) ?? -1)) : L;
}
export const listTotal = (L, all) => L.reduce((s, t) => all || counts(t) ? s + t.m : s, 0);

export function summary(S, p) {
  const byCat = Object.fromEntries(Object.keys(CATS).map(c => [c, 0]));
  let shortage = 0, deposits = 0, total = 0;
  S.tx.filter(inPeriod(S, p)).forEach(t => {
    if (t.k === 'gap' || t.k === 'ex' && t.t === 'ns') shortage += t.m;
    else if (t.k === 'ex' && t.t !== 'mom') { byCat[t.t] += t.m; total += t.m; }
    else if (t.k === 'dep') deposits += t.m;
  });
  return { byCat, shortage, deposits, total, end: endOf(S, p) };
}
export function dailyAverage(S, p, today) {
  const { total, end } = summary(S, p), last = today < end ? today : end;
  return total / Math.max(1, Math.round((local(last) - local(p)) / 864e5) + 1);
}

export function newId(S, now) { const ids = new Set(S.tx.map(t => t.id)); while (ids.has(now)) now++; return now; }

/* النسخة الاحتياطية */
export class BackupError extends Error {}
const isDate = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(local(d)) && iso(local(d)) === d;
const isMap = (o, ok) => o && typeof o === 'object' && !Array.isArray(o) && Object.values(o).every(ok);

export function parseBackup(text) {
  const need = (ok, msg) => { if (!ok) throw new BackupError(msg); };
  let S;
  try { S = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { need(false, 'الملف ليس نسخة احتياطية صالحة'); }
  need(S && Array.isArray(S.tx), 'الملف ليس نسخة احتياطية صالحة');
  S.tx.forEach((t, i) => {
    const bad = `العملية رقم ${i + 1} في الملف غير صالحة`;
    need(t && Number.isFinite(t.id) && Number.isFinite(t.m) && isDate(t.d) && (t.n == null || typeof t.n === 'string'), bad);
    need(['dep', 'wd', 'ex', 'gap', 'rep'].includes(t.k), bad);
    if (t.k === 'dep' || t.k === 'wd' || t.a) need(Object.hasOwn(ACCOUNTS, t.a), bad);
    if (t.k === 'ex') need(Object.hasOwn(CATS, t.t) && Number.isFinite(t.w), bad);
  });
  S.sd ??= 27; S.ov ??= {};
  need(Number.isInteger(S.sd) && S.sd >= 1 && S.sd <= 31 && isMap(S.ov, d => !d || isDate(d)) && (S.ord == null || isMap(S.ord, Array.isArray)), 'إعدادات الشهر المالي في الملف غير صالحة');
  return S;
}
