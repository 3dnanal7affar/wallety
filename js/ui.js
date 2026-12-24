// أدوات الواجهة: قوالب آمنة، نوافذ سفلية، إشعار مع تراجع، حركة.
import { fmt, num, latin, iso, addDays } from './calc.js';

export const $ = id => document.getElementById(id);
export const calm = () => matchMedia('(prefers-reduced-motion:reduce)').matches;
export const OUT = 'cubic-bezier(.2,.8,.2,1)';

/* كل قيمة تُدرج في القالب تُهرَّب، إلا ناتج قالب آخر */
class Safe { constructor(s) { this.s = s; } toString() { return this.s; } }
const esc = v => v instanceof Safe ? v.s : Array.isArray(v) ? v.map(esc).join('') : v == null || v === false ? ''
  : String(v).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
export const h = (s, ...v) => new Safe(s.reduce((a, x, i) => a + esc(v[i - 1]) + x));
export const money = (n, cls = '') => h`<bdi class="${cls}">${fmt(n)}</bdi>`;
const svg = (d, s = 24) => new Safe(`<svg width="${s}" height="${s}" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`);
export const IC = { x: svg('M6 6l12 12M18 6L6 18'), down: svg('M6 9l6 6 6-6', 16), find: svg('M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16.500 16.500L21 21', 20), back: svg('M9 5h11v14H9l-6-7zM12 9.500l5 5M17 9.500l-5 5', 26), next: svg('M14 6l-6 6 6 6', 18) };

/* التواريخ */
export const today = () => iso(new Date());
const show = (d, o) => new Date(d + 'T00:00').toLocaleDateString('ar-u-nu-latn', o);
export const dm = d => show(d, { day: 'numeric', month: 'long', ...(d.slice(0, 4) !== today().slice(0, 4) && { year: 'numeric' }) });
export const day = d => d === today() ? 'اليوم' : d === addDays(today(), -1) ? 'أمس' : dm(d);
export function dateField(input) {
  const s = input.parentNode.querySelector('span'), draw = () => { input.value ||= today(); s.textContent = day(input.value); };
  input.addEventListener('change', draw);
  input.addEventListener('click', () => { try { input.showPicker(); } catch { /* يفتحه المتصفح بنفسه */ } });
  return v => { if (v) input.value = v; draw(); };
}

/* تنسيق المبلغ أثناء الكتابة مع إبقاء المؤشر في مكانه */
export function liveMoney(e) {
  const right = latin(e.value.slice(e.selectionEnd)).replace(/\D/g, '').length, digits = /\d/.test(latin(e.value));
  e.value = digits ? fmt(num(e.value)) : '';
  let i = e.value.length, n = 0;
  while (i > 0 && n < right) if (/\d/.test(e.value[--i])) n++;
  e.setSelectionRange(i, i);
}

export function fail(input, msg) {
  const f = input.closest('.f'), id = input.id + '-err';
  let e = $(id);
  if (!e) { e = document.createElement('p'); e.id = id; e.className = 'err'; e.setAttribute('role', 'alert'); f.append(e); }
  e.textContent = msg;
  input.setAttribute('aria-invalid', 'true'); input.setAttribute('aria-describedby', id);
  shake(f); input.focus();
  input.addEventListener('input', () => { e.remove(); input.removeAttribute('aria-invalid'); input.removeAttribute('aria-describedby'); }, { once: true });
}
export function shake(e) { e.classList.remove('shake'); void e.offsetWidth; e.classList.add('shake'); }

/* النوافذ. زر الرجوع في الهاتف يغلق النافذة العليا */
const stack = [];
export const sheets = () => stack.length;
const host = () => stack.at(-1)?.el || $('app');
export function openSheet(title, draw, { onOpen, first } = {}) {
  const el = document.createElement('dialog'), s = { el, draw };
  el.className = 'sheet';
  el.innerHTML = h`<header><h2 id="sh${stack.length}" tabindex="-1">${title}</h2><button class="x" data-do="close" aria-label="إغلاق">${IC.x}</button></header><div class="body"></div>`;
  el.setAttribute('aria-labelledby', 'sh' + stack.length);
  s.body = el.querySelector('.body');
  s.refresh = () => { s.body.innerHTML = draw(); };
  s.refresh();
  el.addEventListener('cancel', e => { e.preventDefault(); closeSheet(); });
  el.addEventListener('close', () => { if (stack.includes(s)) closeSheet(); });
  // اللمس خارج النافذة يغلقها، إلا إذا كان فيها نموذج
  el.addEventListener('click', e => { if (e.target === el && !s.body.querySelector('form') && e.clientY < el.getBoundingClientRect().top) closeSheet(); });
  $('app').append(el);
  stack.push(s);
  history.pushState({ ...history.state, n: stack.length }, '');
  el.showModal();
  el.querySelector(first || 'h2').focus({ preventScroll: true });
  if (!calm()) el.animate([{ transform: 'translateY(100%)' }, { transform: 'none' }], { duration: 380, easing: OUT });
  onOpen?.(s.body);
  return s;
}
export const refreshSheets = () => stack.forEach(s => { if (!s.body.querySelector('form')) s.refresh(); });
function drop(s) {
  stack.splice(stack.indexOf(s), 1);
  if (s.el.contains($('toast'))) host().append($('toast'));
  const end = () => { s.el.close(); s.el.remove(); if (document.activeElement === document.body) host().querySelector('.page:not([hidden]) h1, .sheet h2, header h2')?.focus?.({ preventScroll: true }); };
  if (calm() || !s.el.open) return end();
  s.el.classList.add('bye');
  s.el.animate([{ transform: 'none' }, { transform: 'translateY(100%)' }], { duration: 220, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' }).onfinish = end;
}
let popped;
export function closeSheet(n = 1) {
  if (popped || !stack.length) return Promise.resolve();
  return new Promise(ok => { popped = ok; history.go(-Math.min(n, stack.length)); });
}
export function onBack(tab) {
  addEventListener('popstate', e => {
    const n = e.state?.n || 0;
    while (stack.length > n) drop(stack.at(-1));
    tab(e.state?.tab || 'e');
    const ok = popped; popped = null; ok?.();
  });
}
/* ارتفاع لوحة مفاتيح الهاتف */
const vv = window.visualViewport;
if (vv) for (const ev of ['resize', 'scroll']) vv.addEventListener(ev, () => {
  const k = innerHeight - vv.height - vv.offsetTop;
  document.documentElement.style.setProperty('--kb', (vv.scale === 1 && k > 80 ? k : 0) + 'px');
});

/* الإشعار: النجاح يختفي بعد 10 ثوانٍ، والخطأ يبقى حتى يُغلق */
let timer;
// في صفحة التسجيل يحل محل «آخر مصروف» كي لا يغطي الرصيد ولا زر الحفظ
export function placeToast() {
  const r = [$('hint'), document.querySelector('.meta')].map(e => e.getBoundingClientRect()).find(r => r.height);
  if (r) $('app').style.setProperty('--slot', r.top - $('app').getBoundingClientRect().top + 'px');
}
addEventListener('resize', placeToast);
export function toast(msg, { undo, error } = {}) {
  const e = $('toast');
  if (e.parentNode !== host()) host().append(e);
  e.innerHTML = h`<span>${msg}</span>${undo ? h`<button>تراجع</button>` : error ? h`<button>إغلاق</button>` : ''}`;
  const b = e.querySelector('button');
  if (b) b.onclick = () => { hideToast(); undo?.(); };
  e.querySelector('span').onclick = hideToast;
  placeToast();
  void e.offsetWidth; e.classList.add('on');
  clearTimeout(timer);
  if (!error) timer = setTimeout(hideToast, undo ? 10000 : 3000);
}
export function hideToast() { clearTimeout(timer); $('toast').classList.remove('on'); }

/* الحركة */
export function count(el, a, b) {
  cancelAnimationFrame(el._r);
  if (calm() || a === b) { el.textContent = fmt(b); return; }
  const t0 = performance.now(), go = x => {
    const k = Math.max(0, Math.min(1, (x - t0) / 520));
    el.textContent = fmt(k === 1 ? b : Math.round(a + (b - a) * (1 - (1 - k) ** 4)));
    if (k < 1) el._r = requestAnimationFrame(go);
  };
  go(t0);
}
export function fly(text, from, to, size) {
  if (calm()) return Promise.resolve();
  const app = $('app'), p = app.getBoundingClientRect(), c = document.createElement('div');
  c.className = 'fly'; c.textContent = text; c.setAttribute('aria-hidden', 'true');
  c.style.cssText = `font-size:${size}px;left:${from.left - p.left}px;top:${from.top - p.top}px`;
  app.append(c);
  const w = c.getBoundingClientRect().width, k = to.height * .62 / size;
  return c.animate([{ transform: 'none' }, { transform: `translate(${to.right - from.left - w * k}px,${to.top - from.top + to.height * .19}px) scale(${k})` }],
    { duration: 420, easing: 'cubic-bezier(.5,0,.1,1)' }).finished.catch(() => {}).then(() => c.remove());
}
/* ينزلق كل صف من موضعه القديم إلى الجديد */
export function flip(list, change) {
  const old = new Map([...list.children].map(r => [r.dataset.x, r.getBoundingClientRect().top]));
  change();
  if (calm() || !old.size) return;
  for (const r of list.children) {
    if (r.classList.contains('drag')) continue;
    const a = old.get(r.dataset.x), b = r.getBoundingClientRect().top;
    if (a === undefined) r.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260 });
    else if (a !== b && Math.min(a, b) < innerHeight) r.animate([{ transform: `translateY(${a - b}px)` }, { transform: 'none' }], { duration: 280, easing: OUT });
  }
}
