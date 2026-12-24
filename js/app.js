import * as C from './calc.js';
import * as db from './db.js';
import { $, h, money, IC, OUT, calm, today, day, dm, dateField, liveMoney, fail, shake, openSheet, closeSheet, sheets, refreshSheets, onBack, toast, hideToast, placeToast, count, fly, flip } from './ui.js';

const { CATS, ACCOUNTS, fmt } = C;
const NAMES = { cash: 'النقدي', ...ACCOUNTS };
const LEVEL = { hi: 'مرتفع', md: 'متوسط', lo: 'منخفض', neg: 'سالب' };
const TABS = ['e', 'l', 's', 'a'];

let S, busy = false;
let tab = 'e', period = null, q = '', cat = '';   // period = null: الشهر الجاري
let amount = '', pick = 'fo', shown = null, hold = false, setWhen;

const cur = () => C.periodOf(S, period || today());
const span = p => `${dm(p)} – ${dm(C.endOf(S, p))}`;
const ops = n => n === 1 ? 'عملية واحدة' : n === 2 ? 'عمليتان' : `${n} ${{ few: 'عمليات' }[new Intl.PluralRules('ar').select(n)] || 'عملية'}`;
const find = id => S.tx.find(t => t.id === +id);

/* كل تغيير يُحفظ أولاً ثم يظهر */
async function store(next, p = period) {
  if (busy) return false;
  busy = true;
  try { await db.save(next); } catch { toast('تعذّر الحفظ على الهاتف. لم يتغير شيء، أعد المحاولة', { error: true }); return false; } finally { busy = false; }
  S = next; period = p; render(); refreshSheets();
  return true;
}
async function commit(change, msg) {
  const prev = S, next = structuredClone(S), was = period;
  change(next);
  // تعديل بداية شهر سابق يغيّر الفترة المعروضة: تُعتمد بعد الحفظ وتعود مع التراجع
  const to = period; period = was;
  if (!await store(next, to)) return false;
  navigator.storage?.persist?.().catch(() => {});
  toast(msg, { undo: () => store(prev, to === was ? period : was) });
  return true;
}

/* ---------- تسجيل ---------- */
function drawAmount() {
  const v = +amount, e = $('amt');
  e.textContent = fmt(v);
  e.className = [!v && 'z', amount.length > 8 ? 's' : amount.length > 6 && 'm'].filter(Boolean).join(' ');
  const last = !v && S.tx.filter(t => t.k === 'ex').reduce((a, t) => !a || t.d > a.d || t.d === a.d && t.id > a.id ? t : a, null);
  const left = C.balances(S).cash - v;
  $('hint').innerHTML = v ? h`<span>يبقى ${money(left, C.level(left))}</span>` : last ? h`<button data-do="tab" data-x="l">آخر مصروف: ${name(last)} ${money(last.m)}</button>` : '';
}
function drawEntry() {
  if (hold) return;
  const w = C.balances(S).cash, l = C.level(w), d = C.debt(S);
  $('cash').className = 'v ' + l; $('cash-l').textContent = LEVEL[l];
  count($('cash-n'), shown ?? w, w); shown = w;
  $('debt-b').hidden = d === 0; $('debt-n').textContent = fmt(d);
  document.querySelectorAll('#cats button').forEach(b => b.setAttribute('aria-pressed', b.dataset.x === pick));
  $('item').disabled = pick === 'ns'; $('item').placeholder = pick === 'ns' ? CATS.ns : 'البند، إن وُجد';
  if (pick === 'ns') $('item').value = '';
  drawAmount();
}
function key(k) { hideToast(); amount = k === 'x' ? amount.slice(0, -1) : String(C.num((amount + k).slice(0, 9)) || ''); drawAmount(); }
async function saveExpense() {
  newDay();
  if (!+amount) { shake($('amt')); toast('أدخل مبلغ المصروف'); return; }
  const m = +amount, e = $('amt'), from = e.getBoundingClientRect(), size = parseFloat(getComputedStyle(e).fontSize), text = e.textContent;
  hold = true;
  const ok = await commit(s => s.tx.push({ id: C.newId(s, Date.now()), k: 'ex', t: pick, n: $('item').value.trim() || CATS[pick], m, w: m, s: 0, d: $('when').value }), pick === 'ns' ? 'حُفظ النقص' : 'حُفظ المصروف');
  if (ok) {
    amount = ''; $('item').value = ''; setWhen(today()); drawAmount();
    await fly(text, from, $('cash-n').getBoundingClientRect(), size);
  }
  hold = false; drawEntry();
}

/* ---------- صفوف العمليات ---------- */
const name = t => t.k === 'ex' ? t.n || CATS[t.t]
  : ({ dep: 'إيداع', wd: 'سحب نقدي', gap: 'تسوية النقدي', rep: 'استرداد من الوالدة' })[t.k] + (t.n ? `: ${t.n}` : '');
function row(t, { value = t.m, note, sign } = {}) {
  const c = t.k === 'ex' && name(t) !== CATS[t.t] ? CATS[t.t] + '، ' : '';
  return h`<button class="row" data-do="op" data-x="${t.id}"><span><b>${name(t)}</b> <small>${c}${day(t.d)}</small></span> <span><bdi class="n ${sign && value > 0 ? 'hi' : ''}">${sign && value > 0 ? '+' : ''}${fmt(value)}</bdi> ${note && h`<small>${note[0]} ${money(note[1])}</small>`}</span></button>`;
}

/* ---------- السجل ---------- */
const periodBtn = () => h`<button class="period" data-do="periods" aria-label="اختيار الشهر: ${span(cur())}"><span>${span(cur())}</span>${IC.down}</button>`;
function drawLog() {
  $('p-l').innerHTML = h`<div class="head"><h1 tabindex="-1">السجل</h1>${periodBtn()}</div>
    <div class="tools"><label class="field">${IC.find}<input type="search" id="q" value="${q}" placeholder="بحث" aria-label="بحث في السجل" autocomplete="off" enterkeyhint="search"></label>
    <button class="filter" data-do="filter" id="filter"></button></div>
    <div class="count" id="count" role="status"></div><div class="list" id="log"></div>`;
  $('q').oninput = e => { q = e.target.value; drawRows(); };
  drawRows();
}
function drawRows() {
  const p = cur(), L = C.monthLog(S, p, { q, cat }), b = C.before(S), some = q.trim() || cat;
  $('filter').textContent = cat ? CATS[cat] : 'التصنيف';
  $('filter').classList.toggle('on', !!cat);
  $('filter').setAttribute('aria-label', cat ? `التصنيف: ${CATS[cat]}` : 'فلترة حسب التصنيف');
  $('count').innerHTML = L.length ? h`<span>${ops(L.length)}</span>${S.ord?.[p] && !some ? h`<button class="link" data-do="by-date">ترتيب حسب التاريخ</button>` : ''}${money(C.listTotal(L, !!some))}` : '';
  flip($('log'), () => {
    $('log').innerHTML = L.length ? h`${L.map(t => row(t, { note: ['قبلها', b.get(t.id)] }))}`
      : some ? h`<div class="none">لا توجد نتائج${q.trim() && ` لعبارة «${q.trim()}»`}${cat && ` في ${CATS[cat]}`}<button class="link" data-do="clear">عرض كل العمليات</button></div>`
      : h`<div class="none">لا توجد مصروفات في هذا الشهر${!period && h`<button class="link" data-do="tab" data-x="e">تسجيل مصروف</button>`}</div>`;
  });
}

/* ترتيب بالسحب بعد ضغطة مطوّلة، أو Alt مع السهمين من لوحة المفاتيح */
let drag = null, dragged = false;
const canSort = () => !q.trim() && !cat;
async function saveOrder() {
  const p = cur(), ids = [...$('log').children].map(r => +r.dataset.x);
  if (!await commit(s => { (s.ord ??= {})[p] = ids; }, 'حُفظ الترتيب')) drawRows();
}
function dragStart(e) {
  const r = e.target.closest('#log .row');
  dragged = false;
  if (!r || !e.isPrimary || e.button || !canSort()) return;
  const d = drag = { r, id: e.pointerId, x: e.clientX, y: e.clientY, y0: e.clientY };
  d.t = setTimeout(() => {
    d.on = dragged = true; d.grab = d.y - r.getBoundingClientRect().top; d.first = [...$('log').children].map(x => x.dataset.x).join();
    r.classList.add('drag'); try { r.setPointerCapture(d.id); } catch { /* انتهت اللمسة */ } navigator.vibrate?.(12);
    const step = () => {
      if (drag !== d) return;
      const b = $('p-l').getBoundingClientRect();
      const v = d.y < b.top + 70 ? -7 : d.y > b.bottom - 60 ? 7 : 0;
      if (v) { $('p-l').scrollTop += v; dragMove(); }
      requestAnimationFrame(step);
    };
    step();
  }, 420);
}
function dragMove() {
  const { r, y, grab } = drag, list = $('log'), at = y - grab - list.getBoundingClientRect().top;
  const up = r.previousElementSibling, down = r.nextElementSibling;
  if (up && at < up.offsetTop + up.offsetHeight / 2) flip(list, () => up.before(r));
  else if (down && at + r.offsetHeight > down.offsetTop + down.offsetHeight / 2) flip(list, () => down.after(r));
  r.style.transform = `translateY(${at - r.offsetTop}px)`;
}
function dragEnd(save) {
  const d = drag; drag = null;
  if (!d) return;
  clearTimeout(d.t);
  if (!d.on) return;
  const from = d.r.style.transform; d.r.style.transform = ''; d.r.classList.remove('drag');
  if (!calm()) d.r.animate([{ transform: from }, { transform: 'none' }], { duration: 200, easing: OUT });
  if (!save) drawRows();
  else if ([...$('log').children].map(x => x.dataset.x).join() !== d.first) saveOrder();
}
addEventListener('pointerdown', dragStart);
addEventListener('pointermove', e => {
  if (!drag || e.pointerId !== drag.id) return;
  drag.y = e.clientY;
  if (drag.on) dragMove(); else if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y0) > 8) dragEnd();
});
addEventListener('pointerup', () => dragEnd(true));
addEventListener('pointercancel', () => dragEnd());
addEventListener('touchmove', e => { if (drag?.on && e.cancelable) e.preventDefault(); }, { passive: false });
addEventListener('contextmenu', e => { if (e.target.closest('#log .row')) e.preventDefault(); });

/* ---------- الملخص ---------- */
function drawSummary() {
  const p = cur(), s = C.summary(S, p), max = Math.max(1, ...Object.values(s.byCat));
  const L = Object.entries(s.byCat).filter(x => x[1]).sort((a, b) => b[1] - a[1]);
  $('p-s').innerHTML = h`<div class="head"><h1 tabindex="-1">الملخص</h1>${periodBtn()}</div>
    <small>إجمالي المصروفات</small><div class="big">${money(s.total)}</div>
    <div class="pair"><div><small>المتوسط اليومي</small>${money(Math.round(C.dailyAverage(S, p, today())))}</div><div><small>الإيداعات</small>${money(s.deposits)}</div></div>
    ${L.length ? L.map(([c, v]) => h`<button class="bar" data-do="cat-log" data-x="${c}"><span>${CATS[c]} ${money(v)}</span><i style="--w:${Math.max(1, v / max * 100)}%"></i></button>`) : h`<div class="none">لا توجد مصروفات في هذا الشهر</div>`}
    <div class="gap"></div>
    <div class="fact"><span>النقوصات</span>${money(s.shortage, s.shortage > 0 ? 'lo' : '')}</div>
    <button class="fact" data-do="month-start"><span>بداية الشهر المالي</span><span class="period">${dm(p)}${IC.next}</span></button>`;
}

/* ---------- الحسابات ---------- */
function drawAccounts() {
  const b = C.balances(S), d = C.debt(S);
  const acc = a => h`<button class="fact acc" data-do="account" data-x="${a}"><span>${NAMES[a]}</span>${money(b[a], b[a] < 0 ? 'lo' : '')}</button>`;
  $('p-a').innerHTML = h`<div class="head"><h1 tabindex="-1">الحسابات</h1></div>
    <small>إجمالي الأرصدة</small><div class="big">${money(b.cash + b.sal + b.sav)}</div><div class="gap"></div>
    ${acc('cash')}${acc('sal')}${acc('sav')}<div class="gap"></div>
    <button class="fact" data-do="debt"><span>ذمة الوالدة</span>${money(d)}</button>
    <button class="fact" data-do="backup"><span>النسخة الاحتياطية</span>${IC.next}</button>`;
}

const draw = { e: drawEntry, l: drawLog, s: drawSummary, a: drawAccounts };
function render() {
  drawEntry();
  if (tab === 'l' && $('log')) { document.querySelector('#p-l .period').outerHTML = periodBtn(); drawRows(); } else if (tab !== 'e') draw[tab]();
}

/* ---------- الانتقال بين الصفحات ---------- */
function show(to) {
  const from = tab; tab = to; $('app').dataset.tab = to;
  document.querySelectorAll('#nav button').forEach(b => b.dataset.x === to ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  $('mark').style.transform = `translateX(${-100 * TABS.indexOf(to)}%)`;
  if (from === to) return;
  const a = $('p-' + from), b = $('p-' + to), dir = TABS.indexOf(to) > TABS.indexOf(from) ? 1 : -1;
  TABS.forEach(t => { const e = $('p-' + t); e.getAnimations().forEach(x => x.cancel()); e.hidden = t !== to && t !== from; e.inert = t !== to; });
  draw[to](); b.scrollTop = 0; if (to === 'e') placeToast();
  if (calm()) { a.hidden = true; return; }
  if (to === 's') { b.classList.add('grow'); setTimeout(() => b.classList.remove('grow'), 700); }
  const o = { duration: 340, easing: 'cubic-bezier(.3,.75,.15,1)' };
  b.animate([{ transform: `translateX(${-100 * dir}%)` }, { transform: 'none' }], o);
  a.animate([{ transform: 'none' }, { transform: `translateX(${100 * dir}%)` }], o).onfinish = () => { a.hidden = tab !== from; };
}
// الرجوع من أي صفحة يعيد إلى التسجيل
function go(to) {
  if (to === tab) { $('p-' + to).scrollTo({ top: 0, behavior: calm() ? 'auto' : 'smooth' }); return; }
  if (to === 'e') { history.back(); return; }
  history[tab === 'e' ? 'pushState' : 'replaceState']({ tab: to, n: 0 }, '');
  show(to);
}
onBack(to => { if (to !== tab) show(to); });

/* ---------- النماذج ---------- */
const moneyF = (label, value = '') => h`<div class="f"><label for="f-m">${label}</label><input class="line money" id="f-m" inputmode="numeric" autocomplete="off" placeholder="0" value="${value}"></div>`;
const textF = (label, value = '') => h`<div class="f"><label for="f-n" id="f-nl">${label}</label><input type="text" class="line" id="f-n" autocomplete="off" maxlength="80" value="${value}"></div>`;
const dateF = (value, label = 'التاريخ') => h`<div class="f"><span class="lbl">${label}</span><label class="date line"><span></span><input type="date" id="f-d" aria-label="${label}" value="${value}"></label></div>`;
const chips = (label, L, on) => h`<div class="f"><span class="lbl">${label}</span><div class="chips" role="group" aria-label="${label}">${L.map(([k, n]) => h`<button type="button" data-do="chip" data-x="${k}" aria-pressed="${k === on}">${n}</button>`)}</div></div>`;
const chosen = f => f.querySelector('[data-do=chip][aria-pressed=true]').dataset.x;

function openForm(title, fields, button, submit, { extra = '', first = '#f-m' } = {}) {
  openSheet(title, () => h`<form novalidate>${fields}<button class="btn">${button}</button>${extra}</form>`, {
    first,
    onOpen(body) {
      const f = body.querySelector('form'), m = body.querySelector('#f-m'), d = body.querySelector('#f-d');
      if (m) m.oninput = () => liveMoney(m);
      if (d) dateField(d)();
      f.onsubmit = async e => { e.preventDefault(); if (!busy) await submit(f, m, d); };
    }
  });
}
async function finish(change, msg) { if (await commit(change, msg)) await closeSheet(); }

function editForm(t) {
  const L = Object.entries(CATS).filter(([k]) => k !== 'el' || t.a || t.t === 'el');
  openForm('تعديل المصروف', h`${moneyF('المبلغ', fmt(t.m))}${textF('البند', t.n === CATS[t.t] ? '' : t.n || '')}${chips('التصنيف', L, t.t)}${dateF(t.d)}`, 'حفظ التعديل', (f, m, d) => {
    // مبلغ لم يُلمس يبقى كما هو، حتى لو كان فيه كسر قديم
    const v = m.value === fmt(t.m) ? t.m : C.num(m.value), c = chosen(f);
    if (!v) return fail(m, 'أدخل المبلغ');
    return finish(s => { const x = s.tx.find(x => x.id === t.id); Object.assign(x, { m: v, t: c, n: f.querySelector('#f-n').value.trim() || CATS[c], d: d.value }); if (v !== t.m) x.w = t.a ? 0 : v; }, 'حُفظ التعديل');
  }, { first: 'h2', extra: h`<button type="button" class="btn soft lo" style="margin-top:10px" data-do="remove" data-x="${t.id}">حذف المصروف</button>` });
}
function depositForm(a) {
  openForm(`إيداع في ${NAMES[a]}`, h`${moneyF('المبلغ')}${textF('ملاحظة (اختياري)')}${dateF(today())}`, 'حفظ الإيداع', (f, m, d) => {
    const v = C.num(m.value);
    if (!v) return fail(m, 'أدخل المبلغ');
    return finish(s => s.tx.push({ id: C.newId(s, Date.now()), k: 'dep', a, m: v, n: f.querySelector('#f-n').value.trim(), d: d.value }), 'حُفظ الإيداع');
  });
}
function withdrawForm(a) {
  openForm(`سحب من ${NAMES[a]}`, h`${chips('نوع العملية', [['cash', 'سحب نقدي'], ['el', 'دفع إلكتروني']], 'cash')}${moneyF('المبلغ')}${textF('ملاحظة (اختياري)')}${dateF(today())}`, 'حفظ السحب', (f, m, d) => {
    const v = C.num(m.value), n = f.querySelector('#f-n').value.trim(), has = C.balances(S)[a];
    if (!v) return fail(m, 'أدخل المبلغ');
    if (v > has) return fail(m, h`المتوفر في ${NAMES[a]} ${fmt(has)}`);
    const id = s => C.newId(s, Date.now());
    return chosen(f) === 'el' ? finish(s => s.tx.push({ id: id(s), k: 'ex', t: 'el', n: n || CATS.el, m: v, w: 0, s: 0, a, d: d.value }), 'حُفظ الدفع الإلكتروني')
      : finish(s => s.tx.push({ id: id(s), k: 'wd', a, m: v, n, d: d.value }), 'حُفظ السحب');
  });
}
function repayForm() {
  openForm('استرداد من الوالدة', h`${moneyF('المبلغ')}${textF('ملاحظة (اختياري)')}${dateF(today())}`, 'حفظ الاسترداد', (f, m, d) => {
    const v = C.num(m.value);
    if (!v) return fail(m, 'أدخل المبلغ');
    return finish(s => s.tx.push({ id: C.newId(s, Date.now()), k: 'rep', m: v, n: f.querySelector('#f-n').value.trim(), d: d.value }), 'حُفظ الاسترداد');
  });
}
function gapForm() {
  const w = C.balances(S).cash;
  openForm('تسوية النقدي', h`<p class="note">الرصيد المسجّل ${money(w)}</p>${moneyF('النقدي الموجود معك الآن')}<p class="note" id="f-gap" role="status"></p>`, 'حفظ التسوية', (f, m) => {
    if (!m.value) return fail(m, 'أدخل المبلغ الموجود معك');
    const gap = w - C.num(m.value);
    if (!gap) return fail(m, 'لا يوجد فرق لتسويته');
    return finish(s => s.tx.push({ id: C.newId(s, Date.now()), k: 'gap', m: gap, d: today() }), 'حُفظت التسوية');
  });
  const m = $('f-m'), base = m.oninput;
  m.oninput = () => { base(); const g = w - C.num(m.value); $('f-gap').innerHTML = !m.value ? '' : g > 0 ? h`نقص ${money(g)}` : g < 0 ? h`زيادة ${money(-g)}` : 'لا يوجد فرق'; };
}
function monthForm() {
  const p = cur();
  openForm('بداية الشهر المالي', h`${dateF(p, 'بداية هذا الشهر')}<div class="f"><label for="f-sd">يوم البداية المعتاد، من 1 إلى 28</label><input class="line money" id="f-sd" inputmode="numeric" autocomplete="off" value="${S.sd}"></div>`, 'حفظ البداية', async (f, _, d) => {
    const sd = f.querySelector('#f-sd'), v = C.num(sd.value), bad = d.value !== p && C.startError(S, p, d.value);
    if (bad) return fail(d, bad);
    if (v !== S.sd && (v < 1 || v > 28)) return fail(sd, 'اختر يوماً من 1 إلى 28');
    if (d.value === p && v === S.sd) return closeSheet();
    const was = period;
    await finish(s => { if (d.value !== p) C.setStart(s, p, d.value); s.sd = v; if (was) period = C.periodOf(s, d.value); }, 'حُفظت البداية');
  }, { first: 'h2', extra: C.hasOverride(S, p) && h`<button type="button" class="btn soft" style="margin-top:10px" data-do="start-reset">استعادة البداية المعتادة</button>` });
}

/* ---------- نوافذ العرض ---------- */
function accountSheet(a) {
  openSheet(NAMES[a], () => {
    const v = C.balances(S)[a], L = C.accountLog(S, a), l = a === 'cash' ? C.level(v) : v < 0 ? 'lo' : '';
    return h`<div class="big">${money(v, l)}</div>
      ${a === 'cash' ? h`<div class="two"><button class="btn soft" data-do="gap">تسوية النقدي</button></div>`
        : h`<div class="two"><button class="btn" data-do="dep" data-x="${a}">إيداع</button><button class="btn soft" data-do="wd" data-x="${a}">سحب</button></div>`}
      ${L.length ? L.map(({ t, after }, i) => row(t, { value: after - (L[i + 1]?.after ?? 0), sign: true, note: ['بعدها', after] })) : h`<div class="none">لا توجد عمليات في هذا الحساب</div>`}`;
  });
}
function debtSheet() {
  openSheet('ذمة الوالدة', () => {
    const L = S.tx.filter(C.isDebt).sort((x, y) => x.d === y.d ? y.id - x.id : x.d < y.d ? 1 : -1);
    const paid = L.reduce((s, t) => t.k === 'ex' ? s + t.m : s, 0), d = C.debt(S);
    return h`<small>المتبقي لك</small><div class="big">${money(d)}</div>
      <div class="pair"><div><small>دفعت عنها</small>${money(paid)}</div><div><small>استرددت</small>${money(paid - d)}</div></div>
      <div class="two"><button class="btn" data-do="rep">تسجيل استرداد</button></div>
      ${L.length ? L.map(t => row(t, { value: t.k === 'rep' ? -t.m : t.m })) : h`<div class="none">لا توجد مبالغ مسجّلة</div>`}`;
  });
}
function opSheet(t) {
  openSheet(name(t), () => {
    const x = find(t.id);
    return x ? h`<div class="big">${money(x.k === 'gap' ? -x.m : x.m)}</div><p class="note">${x.a ? `${NAMES[x.a]}، ` : ''}${day(x.d)}</p><button class="btn soft lo" data-do="remove" data-x="${x.id}">حذف العملية</button>` : '';
  });
}

/* ---------- النسخة الاحتياطية ---------- */
function backupSheet() {
  openSheet('النسخة الاحتياطية', () => h`<p class="note">بياناتك محفوظة على هذا الهاتف فقط. ${S.tx.length ? ops(S.tx.length) : 'لا توجد عمليات بعد'}</p>
    <div class="two"><button class="btn" data-do="export">تصدير</button><button class="btn soft" data-do="import">استيراد</button></div><p class="err" id="im-err" role="alert"></p>`);
}
async function exportFile() {
  const file = new File([JSON.stringify(S)], 'Wallety-backup.json', { type: 'application/json' });
  // تطبيق مثبّت على iPhone لا ينزّل الملفات مباشرة، فيحفظها من قائمة المشاركة
  if (/iP(hone|ad|od)/.test(navigator.userAgent) && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); toast('صُدّرت النسخة'); } catch (e) { if (e.name !== 'AbortError') toast('تعذّر التصدير، أعد المحاولة', { error: true }); }
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = file.name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  toast('صُدّرت النسخة إلى التنزيلات');
}
function importFile() {
  const i = document.createElement('input');
  i.type = 'file'; i.accept = '.json,application/json'; i.id = 'im-file'; i.hidden = true;
  $('im-file')?.remove(); document.body.append(i);
  i.onchange = async () => {
    const file = i.files[0]; i.remove();
    if (!file) return;
    $('im-err').textContent = '';
    let next;
    try { next = C.parseBackup(await file.text()); }
    catch (e) { $('im-err').textContent = `${e instanceof C.BackupError ? e.message : 'تعذّرت قراءة الملف'}. لم تتغير بياناتك.`; return; }
    const b = C.balances(next);
    pending = next;
    openSheet('استيراد هذه النسخة؟', () => h`<div class="fact"><span>العمليات</span><bdi>${next.tx.length}</bdi></div>
      ${Object.keys(NAMES).map(a => h`<div class="fact"><span>${NAMES[a]}</span>${money(b[a], b[a] < 0 ? 'lo' : '')}</div>`)}
      <div class="fact"><span>ذمة الوالدة</span>${money(C.debt(next))}</div>
      <p class="note" style="margin-top:14px">${S.tx.length ? `تحل محل بياناتك الحالية (${ops(S.tx.length)}).` : 'لا توجد بيانات حالية.'}</p>
      <div class="two"><button class="btn soft" data-do="close">إلغاء</button><button class="btn" data-do="import-ok">استيراد البيانات</button></div>`);
  };
  i.click();
}
let pending = null;

/* ---------- الأوامر ---------- */
const actions = {
  tab: go,
  close: () => closeSheet(),
  account: accountSheet, debt: debtSheet, backup: backupSheet,
  dep: depositForm, wd: withdrawForm, rep: repayForm, gap: gapForm, 'month-start': monthForm,
  op: id => { const t = find(id); if (t) (t.k === 'ex' ? editForm : opSheet)(t); },
  async remove(id) {
    const i = S.tx.findIndex(t => t.id === +id);
    if (i >= 0 && await commit(s => s.tx.splice(i, 1), 'حُذفت العملية')) await closeSheet();
  },
  chip(x, el) {
    el.parentNode.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b === el));
    if (x === 'cash' || x === 'el' && $('f-nl')?.textContent !== 'البند') $('f-nl').textContent = x === 'el' ? 'البند (اختياري)' : 'ملاحظة (اختياري)';
  },
  periods() {
    openSheet('الشهر', () => {
      const now = C.periodOf(S, today());
      return h`${C.periods(S, today()).map(p => {
        const L = tab === 'l' ? C.monthLog(S, p, { cat }) : null;
        return h`<button class="pick" data-do="period" data-x="${p}" aria-pressed="${p === cur()}"><span>${p === now ? 'الشهر الجاري' : span(p)}</span>${money(L ? C.listTotal(L, !!cat) : C.summary(S, p).total)}</button>`;
      })}`;
    });
  },
  async period(p) { period = p === C.periodOf(S, today()) ? null : p; await closeSheet(); render(); $('p-' + tab).scrollTop = 0; },
  filter() { openSheet('التصنيف', () => h`${[['', 'كل التصنيفات'], ...Object.entries(CATS)].map(([k, n]) => h`<button class="pick" data-do="cat" data-x="${k}" aria-pressed="${k === cat}">${n}</button>`)}`); },
  async cat(k) { cat = k; await closeSheet(); drawRows(); },
  clear() { q = ''; cat = ''; $('q').value = ''; drawRows(); $('q').focus(); },
  'cat-log'(k) { q = ''; cat = k; go('l'); },
  'by-date': () => commit(s => { delete s.ord[cur()]; }, 'أُعيد الترتيب حسب التاريخ'),
  async 'start-reset'() {
    const p = cur(), was = period, end = C.endOf(S, p);
    await finish(s => { C.setStart(s, p, null); if (was) period = C.periodOf(s, end); }, 'أُعيدت البداية المعتادة');
  },
  export: exportFile, import: importFile,
  async 'import-ok'() {
    const next = pending, prev = S;
    if (!next || !await store(next)) return;
    pending = null; period = null; q = ''; cat = '';
    navigator.storage?.persist?.().catch(() => {});
    await closeSheet(2); render();
    toast('استُوردت البيانات', { undo: () => store(prev) });
  },
};
document.addEventListener('click', e => {
  const b = e.target.closest('[data-do]');
  if (!b) return;
  if (dragged) { dragged = false; return; }
  actions[b.dataset.do](b.dataset.x, b);
});
document.addEventListener('keydown', e => {
  if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
    const r = e.target.closest('#log .row'), o = e.key === 'ArrowUp' ? r?.previousElementSibling : r?.nextElementSibling;
    if (!o || !canSort() || busy) return;
    e.preventDefault();
    flip($('log'), () => e.key === 'ArrowUp' ? o.before(r) : o.after(r));
    saveOrder().then(() => document.querySelector(`#log [data-x="${r.dataset.x}"]`)?.focus());
    return;
  }
  if (tab !== 'e' || sheets() || e.target.tagName === 'INPUT' || e.ctrlKey || e.metaKey) return;
  if (/^[\d٠-٩۰-۹]$/.test(e.key)) key(e.key); else if (e.key === 'Backspace') key('x');
});

/* ---------- البدء ---------- */
async function start() {
  history.replaceState({ tab: 'e', n: 0 }, '');
  $('cats').innerHTML = h`${Object.entries(CATS).filter(([k]) => k !== 'el').map(([k, n]) => h`<button data-x="${k}">${n}</button>`)}`;
  $('pad').innerHTML = h`${[1, 2, 3, 4, 5, 6, 7, 8, 9, '000', 0].map(k => h`<button data-x="${k}">${k}</button>`)}<button data-x="x" aria-label="مسح رقم">${IC.back}</button>`;
  $('cats').onclick = e => { const b = e.target.closest('button'); if (b) { pick = b.dataset.x; drawEntry(); } };
  $('pad').onclick = e => { const b = e.target.closest('button'); if (b) key(b.dataset.x); };
  $('save').onclick = () => { if (!busy && !hold) saveExpense(); };
  $('item').onkeydown = e => { if (e.key === 'Enter') e.target.blur(); };
  setWhen = dateField($('when')); setWhen(today());
  try { S = await db.load() || C.emptyState(); }
  catch {
    $('pages').innerHTML = h`<div class="none"><p>تعذّر فتح البيانات المحفوظة على الهاتف. بياناتك لم تتغير.</p><button class="link" id="again">إعادة المحاولة</button></div>`;
    $('nav').hidden = true; $('again').onclick = () => location.reload();
    return;
  }
  show('e'); drawEntry();
}
// عند العودة إلى التطبيق: بيانات أحدث من نافذة أخرى، ويوم جديد
let seen = today();
function newDay() {
  if (seen === today()) return;
  if ($('when').value === seen) setWhen(today());
  seen = today(); render();
}
document.addEventListener('visibilitychange', async () => {
  if (document.hidden || !S) return;
  newDay();
  if (busy || sheets()) return;
  const now = await db.load().catch(() => null);
  if (now && !busy && !sheets() && JSON.stringify(now) !== JSON.stringify(S)) { S = now; hideToast(); render(); }
});
start();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});
