/* Consistency buddy — app logic */
{
// ---------- basics ----------
const KEY = 'buddy.v2';
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const key = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = k => { const [a, b, c] = k.split('-').map(Number); return new Date(a, b - 1, c); };
const add = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const addK = (k, n) => key(add(parse(k), n));
const diff = (a, b) => Math.round((parse(b) - parse(a)) / 864e5);
const todayK = () => key(new Date());
const uid = () => Math.random().toString(36).slice(2, 9);
const num = v => { const n = parseFloat(String(v).replace(',', '.')); return isFinite(n) ? n : null; };
const r0 = n => Math.round(n), r1 = n => Math.round(n * 10) / 10;
const fmt = (k, o = { weekday: 'short', day: 'numeric', month: 'short' }) => parse(k).toLocaleDateString('en-GB', o);
const MEALS = [['breakfast', 'Breakfast'], ['lunch', 'Lunch'], ['snacks', 'Snacks'], ['dinner', 'Dinner']];
const TAGS = { home: ['Home', 'var(--leafL)', 'var(--leafT)'], swap: ['Planned swap', 'var(--mintL)', 'var(--mintT)'], cheat: ['Cheat meal', 'var(--pinkL)', 'var(--pinkT)'], dessert: ['Dessert treat', '#FFF1EC', '#993C1D'], out: ['Outside', 'var(--redL)', 'var(--redT)'] };
const TAGORDER = ['home', 'swap', 'cheat', 'dessert', 'out'];

let S;
try { S = JSON.parse(localStorage.getItem(KEY)); } catch (e) { }
if (!S || !S.days) S = window.SEED();
let saveHook = null;
function save() { S.savedAt = Date.now(); delete S.blank; try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { } if (saveHook) saveHook(); }

// ---------- data helpers ----------
const day = k => (S.days[k] ||= { meals: {} });
const peek = k => S.days[k];
const items = d => d ? Object.values(d.meals || {}).flat() : [];
const stepGoal = k => { let g = S.stepGoals[0].goal; for (const s of S.stepGoals) if (s.from <= k) g = s.goal; return g; };
const kLo = () => S.settings.kcalMin ?? 1500, kHi = () => S.settings.kcalMax ?? 1800, slGoal = () => S.settings.sleepGoal ?? 7;
const pMin = () => S.settings.proteinMin ?? S.settings.protein;
// a short study session (25 min by default, either course or both) makes the day a study win; a full hour is a bonus
const winMin = () => S.settings.studyWinMin ?? 25;
const studyWin = d => studyMin(d || {}) >= winMin();
const sessionMin = winMin;
// ---------- ROUTINE (new plan from 20 Dec 2026) ----------
const RSTART = () => S.settings.routineStart || '9999-12-31';
const wd = k => parse(k).getDay();
const TOPIC = [null, 'dsa', 'java', 'sd', 'dsa', 'java', 'sd']; // Sun off or revision, Mon DSA, Tue Java, Wed System design, Thu DSA, Fri Java, Sat System design
const topicOf = k => S.courses.find(c => c.id === TOPIC[wd(k)]) || null;
const eveStudy = k => [1, 3, 5].includes(wd(k)); // evening slot Mon, Wed, Fri
const officeDay = k => wd(k) >= 1 && wd(k) <= 5;
const isWkDay = k => (S.settings.wkDays || [4, 0]).includes(wd(k)); // Thursday and Sunday mornings
const studyPlanMin = k => topicOf(k) ? 30 + (eveStudy(k) ? 25 : 0) : 0;
const studyTarget = (k = todayK()) => k >= RSTART() ? studyPlanMin(k) : S.courses.reduce((a, c) => a + (c.daily || 0), 0);
function routineCheck() {
  const s = S.settings; if (S.blank || s.routine1) return;
  Object.assign(s, { routine1: 1, routineStart: todayK(), kcal: 1700, kcalMin: 1500, kcalMax: 1800, protein: 80, proteinMin: 80, moveGoal: 6, sleepGoal: 7, sleepBy: '23:30', phoneBy: '23:00', wkMin: 2, wkMax: 2, wkDays: [4, 0], goalW: [69, 74], goalBy: '2027-12', jobBy: '2027-06' });
  if (stepGoal(todayK()) !== 5000) S.stepGoals.push({ from: todayK(), goal: 5000 });
  for (const c of S.courses) c.daily = 30;
  save();
}
// a day is a win with three things: food in range with protein, a 25-minute study session (Sunday is optional), and 7 h+ sleep that night. Everything else is extra credit.
function core(k) {
  const m = metrics(k), sl = nightOf(k)?.sleep;
  return { food: m.cal == null || m.prot == null ? null : !!(m.cal && m.prot), study: wd(k) === 0 && !m.study ? 'off' : m.study, sleep: sl == null ? null : sl >= slGoal() };
}
function dayWin(k) { const c = core(k), need = [c.food, c.study === 'off' ? true : c.study, c.sleep]; return need.every(v => v === true) ? true : need.some(v => v === false) ? false : null; }
const studyMin = d => d && d.study ? Object.values(d.study).reduce((a, b) => a + b, 0) : 0;
const weekStart = k => { const d = parse(k); return addK(k, -((d.getDay() + 6) % 7)); };

function totals(k) {
  const d = peek(k); if (!d) return null;
  if (d.total) return { kcal: d.total.kcal, p: d.total.p, est: d.total.est };
  const its = items(d).filter(i => i.kcal != null);
  if (!its.length) return null;
  return { kcal: its.reduce((a, i) => a + (i.kcal || 0), 0), p: its.reduce((a, i) => a + (i.p || 0), 0), est: false };
}
// cheat meals: the first N in each Mon–Sun week are planned; the rest count as off plan
function tagStatus(k, tag, allow) {
  const ws = weekStart(k), list = [];
  for (let i = 0; i < 7; i++) { const kk = addK(ws, i), d = peek(kk); for (const [m] of MEALS.concat([['other']])) for (const it of (d?.meals?.[m] || [])) if (it.tag === tag) list.push({ k: kk, id: it.id }); }
  const ok = new Set(list.slice(0, allow(ws)).map(x => x.id));
  return { ok, used: list.filter(x => x.k <= todayK()).length };
}
const cheatStatus = k => tagStatus(k, 'cheat', cheatAllow);
// desserts bought with points: each one keeps a dessert that week on plan
const dessertAllow = ws => S.rewards?.dessertBonus?.[ws] || 0;
const dessertStatus = k => tagStatus(k, 'dessert', dessertAllow);
// home food by meal: each logged meal (breakfast, lunch, snacks, dinner, other) is on plan unless it has an outside item or an unplanned cheat or dessert
function mealsOnPlan(k) {
  const d = peek(k); if (!d?.meals) return [0, 0]; let ok = 0, n = 0; const cs = cheatStatus(k).ok, ds = dessertStatus(k).ok;
  for (const its of Object.values(d.meals)) { if (!its?.length) continue; n++; if (its.every(i => i.tag !== 'out' && (i.tag !== 'cheat' || cs.has(i.id)) && (i.tag !== 'dessert' || ds.has(i.id)))) ok++; }
  return [ok, n];
}
const mealShare = ks => { let ok = 0, n = 0; for (const k of ks) { const [a, b] = mealsOnPlan(k); ok += a; n += b; } return n ? ok / n : null; };
// food compliance: true, false, 'cheat' (planned cheat only), or null (no meals logged)
function compliance(k) {
  const its = items(peek(k)); if (!its.length) return null;
  if (its.some(i => i.tag === 'out')) return false;
  const ch = its.filter(i => i.tag === 'cheat'), ds = its.filter(i => i.tag === 'dessert'); if (!ch.length && !ds.length) return true;
  const ok = cheatStatus(k).ok, dok = dessertStatus(k).ok; return ch.every(i => ok.has(i.id)) && ds.every(i => dok.has(i.id)) ? 'cheat' : false;
}
function metrics(k) {
  const d = peek(k) || {}, t = totals(k), s = S.settings, sg = stepEff(k);
  return {
    t, cal: t && t.kcal != null ? (t.kcal >= kLo() && t.kcal <= kHi()) : null,
    prot: t && t.p != null ? t.p >= pMin() : null,
    steps: d.steps != null ? d.steps >= sg : null, sg,
    food: compliance(k), workout: !!d.workout,
    study: k >= s.studyStart ? (k >= RSTART() && wd(k) === 0 && !studyWin(d) ? null : studyWin(d)) : null, studyMin: studyMin(d)
  };
}
function fatScore(k) { // share of the day's known fat-loss checks met
  const m = metrics(k), c = [m.cal, m.prot, m.steps, m.food === null ? null : !!m.food].filter(v => v !== null);
  return c.length ? c.filter(Boolean).length / c.length : null;
}
function hasLog(k) { const d = peek(k); return !!d && (items(d).length || d.total || d.weight != null || d.steps != null || studyMin(d) > 0 || d.workout); }
const hm = d => pad(d.getHours()) + ':' + pad(d.getMinutes());
const nightMin = t => { const [a, b] = t.split(':').map(Number); return (a < 12 ? a + 24 : a) * 60 + b; };
// bed, wake and hours are stored on the morning date; nightOf(k) is the night that began on evening k
// move breaks: a reminder every 30 min from 11:30 to 20:00; a day counts as good from moveGoal ticks
const MOVE = ['12:30', '13:30', '14:30', '15:30', '16:30', '17:30']; // hourly, office hours only
const moveGoal = k => { const g = S.settings.moveGoal ?? 6; if (k && k >= RSTART() && !officeDay(k)) return 0; return k && onPeriod(k) ? Math.ceil(g / 2) : g; };
const moved = k => (peek(k)?.move || []).length;
const nightOf = k => peek(addK(k, 1));
const bedOnTime = b => nightMin(b) <= nightMin(S.settings.sleepBy);
const tMin = t => { const [a, b] = t.split(':').map(Number); return a * 60 + b; };
const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
const fmt12 = t => { const [a, b] = t.split(':').map(Number); return `${(a % 12) || 12}:${pad(b)} ${a < 12 ? 'am' : 'pm'}`; };
function applySleep(evts) { // results go on the morning (wake) date: bed, wake, sleep hours
  const N = {}; let ch = false;
  for (const t of evts) { const h = t.getHours(); if (h >= 18 || h < 4) { const wk = h >= 18 ? addK(key(t), 1) : key(t); (N[wk] ||= {}).bed = t; } else if (h < 14) { const n = (N[key(t)] ||= {}); if (!n.wake) n.wake = t; } }
  for (const [k, n] of Object.entries(N)) {
    const d = day(k), bed = n.bed ? hm(n.bed) : undefined, wake = n.wake && (!n.bed || n.wake > n.bed) ? hm(n.wake) : undefined;
    const sl = n.bed && wake ? r1((n.wake - n.bed) / 36e5) : d.sleep;
    if (d.bed !== bed || d.wake !== wake || d.sleep !== sl) { if (bed) d.bed = bed; if (wake) d.wake = wake; if (sl != null) d.sleep = sl; ch = true; }
  }
  return ch;
}
const kept = k => hasLog(k) || !!S.rewards?.frozen?.[k];
function streak() { let k = todayK(); if (!kept(k)) k = addK(k, -1); let n = 0; while (k >= S.start && kept(k)) { n++; k = addK(k, -1); } return n; }
function workoutsWeek(k) { const ws = weekStart(k); let n = 0; for (let i = 0; i < 7; i++) if (peek(addK(ws, i))?.workout) n++; return n; }

// ---------- small UI helpers ----------
function ring(p, col, bg, txt, sz = 72, sub = '') {
  const C = 2 * Math.PI * 24, v = Math.max(0, Math.min(1, p || 0));
  return `<svg width="${sz}" height="${sz}" viewBox="0 0 60 60" aria-hidden="true"><circle cx="30" cy="30" r="24" fill="${bg}" stroke="${bg}" stroke-width="7"/><circle cx="30" cy="30" r="24" fill="none" stroke="${col}" stroke-width="7" stroke-linecap="round" stroke-dasharray="${(v * C).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 30 30)"/><text x="30" y="${sub ? 31 : 34}" text-anchor="middle" font-size="${txt.length > 4 ? 10 : 12}" font-weight="800" fill="#3a2a2a">${esc(txt)}</text>${sub ? `<text x="30" y="41" text-anchor="middle" font-size="7" fill="#8a6f68">${esc(sub)}</text>` : ''}</svg>`;
}
let undoFn = null, tt = 0;
function toast(msg, undo) { $('toast').querySelector('span').textContent = msg; undoFn = undo || null; $('undo').hidden = !undo; $('toast').classList.add('on'); clearTimeout(tt); tt = setTimeout(() => $('toast').classList.remove('on'), 4500); }
$('undo').onclick = () => { if (undoFn) { undoFn(); undoFn = null; save(); render(); } $('toast').classList.remove('on'); };
const ICON = {
  check: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  heart: '<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M12 21s-7.5-4.6-9.6-9.3C.9 8.2 3.2 4.5 6.9 4.5c2.2 0 3.6 1.2 5.1 3 1.5-1.8 2.9-3 5.1-3 3.7 0 6 3.7 4.5 7.2C19.5 16.4 12 21 12 21z"/></svg>',
  dumb: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11"/></svg>',
  scale: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><rect x="3.5" y="3.5" width="17" height="17" rx="5"/><path d="M9 9.5a4 4 0 0 1 6 0M12 9.5l1.2-1.6"/></svg>',
  sun: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/></svg>',
  bowl: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M3.5 11.5h17a8.5 8.5 0 0 1-17 0zM8 20h8M12 3.5c-1 1.5 1 2.5 0 4M8.5 5c-.8 1.2.8 2 0 3.2M15.5 5c-.8 1.2.8 2 0 3.2"/></svg>',
  moon: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg>',
  walk: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="13" cy="4.5" r="1.8"/><path d="M9 21l2.5-6.5L14 17v4M7 12l2.5-4.5 4 1 2.5 3.5M11.5 14.5l1.2-5.5"/></svg>',
  book: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5zM4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5"/></svg>',
  cup: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 8h13v6a6 6 0 0 1-6 6h-1a6 6 0 0 1-6-6zM17 10h1.5a2.5 2.5 0 0 1 0 5H17M8 2.5v2.5M12 2.5v2.5"/></svg>',
  zzz: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h6l-6 7h6M13 4h7l-7 8h7"/></svg>',
  star: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/></svg>',
  x: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  chevL: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
  chevR: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>',
  play: '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15l12-7.5z"/></svg>',
  pause: '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4.5" width="4" height="15" rx="1.2"/><rect x="14" y="4.5" width="4" height="15" rx="1.2"/></svg>'
};

// ---------- navigation ----------
const TABS = [
  ['today', 'Today', '<path d="M3.5 10.5L12 3.5l8.5 7V20a1 1 0 0 1-1 1h-5v-6h-5v6h-5a1 1 0 0 1-1-1z"/>'],
  ['food', 'Food', '<path d="M3.5 11.5h17a8.5 8.5 0 0 1-17 0zM8 20h8M12 3.5c-1 1.5 1 2.5 0 4M8.5 5c-.8 1.2.8 2 0 3.2M15.5 5c-.8 1.2.8 2 0 3.2"/>'],
  ['study', 'Study', '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5zM4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5"/>'],
  ['progress', 'Progress', '<path d="M5 20V11M12 20V4M19 20v-6"/>'],
  ['cycle', 'Cycle', '<path d="M12 21.5c-4 0-7-3-7-6.8C5 10 12 3 12 3s7 7 7 11.7c0 3.8-3 6.8-7 6.8z"/>']
];
let tab = 'today';
$('nav').innerHTML = TABS.map(([id, l, p]) => `<button data-tab="${id}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${p}</svg>${l}</button>`).join('');
function go(t) {
  tab = t; for (const v of document.querySelectorAll('.view')) v.hidden = v.id !== 'v-' + t;
  for (const b of $('nav').children) b.classList.toggle('on', b.dataset.tab === t);
  try { history.replaceState(null, '', t === 'today' ? location.pathname + location.search : '#' + t); } catch (e) { }
  render(); window.scrollTo(0, 0);
}
$('nav').onclick = e => { const b = e.target.closest('button'); if (b) go(b.dataset.tab); };
$('open-set').onclick = () => go('settings');
$('open-cal').onclick = () => { calM = null; calSel = null; go('calendar'); };

// ---------- TODAY ----------
let openInput = null;
function todos(k) {
  const d = peek(k) || {}, m = metrics(k), t = m.t, s = S.settings, wk = workoutsWeek(k);
  const mealDone = id => (d.meals?.[id] || []).length > 0;
  const list = [
    { id: 'weigh', ic: ICON.scale, l: 'Morning weigh-in', sub: d.weight != null ? d.weight + ' kg' : 'Tap to add your weight', done: d.weight != null, c: 'coral', input: 'weight' },
    { id: 'breakfast', ic: ICON.sun, l: 'Log breakfast', sub: mealSub(d, 'breakfast'), done: mealDone('breakfast'), c: 'coral', goFood: 1 },
    { id: 'lunch', ic: ICON.bowl, l: 'Log lunch', sub: mealSub(d, 'lunch'), done: mealDone('lunch'), c: 'coral', goFood: 1 },
    { id: 'dinner', ic: ICON.moon, l: 'Log dinner', sub: mealDone('dinner') ? mealSub(d, 'dinner') : (t ? `${Math.max(0, r0(s.kcal - t.kcal))} kcal and ${Math.max(0, r0(s.protein - (t.p || 0)))} g protein left` : 'Tap to log'), done: mealDone('dinner'), c: 'coral', goFood: 1 },
    { id: 'steps', ic: ICON.walk, l: `Walk ${m.sg.toLocaleString('en-IN')} steps`, sub: d.steps != null ? d.steps.toLocaleString('en-IN') + ' so far' : 'Tap to add steps', done: !!m.steps, c: 'mint', input: 'steps' },
    isWkDay(k) || d.workout || activeW()
      ? { id: 'workout', ic: ICON.dumb, l: 'Workout · 8:00 am, 30–45 min', sub: activeW() ? 'In progress, tap to carry on' : `${wk} of ${wkGoalTxt()} this week` + (wk >= wkMinFor(k) && !d.workout ? ', goal met, optional today' : ', tap to log it'), done: !!d.workout, c: 'mint', toggle: 'workout' }
      : { id: 'walkam', ic: ICON.walk, l: 'Morning walk · 8:00 am, 10–20 min', sub: 'Extra credit. No workout today', done: !!d.todo?.walkam, c: 'mint', toggle: 'walkam' },
    { id: 'walkpm', ic: ICON.walk, l: 'Dinner walk · 8:30 pm, 10–15 min', sub: 'Extra credit. About 1,000 steps every 10 minutes', done: !!d.todo?.walkpm, c: 'mint', toggle: 'walkpm' }
  ];
  { const tp = topicOf(k), mins = studyMin(d), nx = tp?.lectures.find(x => !x.done && !x.skipped);
    list.push(tp ? { id: 'study', ic: tp.id === 'java' ? ICON.cup : ICON.book, l: `Study ${tp.name} · 10:00 am`, sub: `5 min recall, 20 min new${nx ? ' (' + nx.t + ')' : ''}, 5 min notes${eveStudy(k) ? ' · again at 9 pm' : ''} · ${mins} of ${winMin()} min`, done: studyWin(d), c: 'lil', goStudy: 1 }
      : { id: 'study', ic: ICON.book, l: 'Sunday: rest or light revision', sub: mins ? `${mins} min revised, nice` : 'Optional today', done: studyWin(d), c: 'lil', goStudy: 1 }); }
  const [hh, mm] = s.sleepBy.split(':').map(Number), sb = `${(hh % 12) || 12}:${pad(mm)}`;
  const tn = peek(addK(k, 1))?.bed, lastNight = d.bed ? `Last night ${fmt12(d.bed)}${d.wake ? ' – ' + fmt12(d.wake) : ''}${d.sleep != null ? ' · ' + d.sleep + ' h' : ''}` : (d.sleep != null ? d.sleep + ' h sleep last night' : '');
  const mv = moved(k), mvNext = MOVE.find(t => !(d.move || []).includes(t) && nowMin() <= tMin(t) + 59);
  if (moveGoal(k)) list.push({ id: 'move', ic: ICON.walk, l: `Move breaks · ${mv} of ${moveGoal(k)}`, sub: mv >= moveGoal(k) ? 'Goal reached, nice!' : mvNext ? `Next one ${fmt12(mvNext)}` : 'Tap the times you got up', done: mv >= moveGoal(k), c: 'coral', goMove: 1 });
  list.push({ id: 'sleep', ic: ICON.zzz, l: `Phone down ${fmt12(s.phoneBy || '23:00')}, in bed by ${sb}`, sub: tn ? `Down at ${fmt12(tn)}${bedOnTime(tn) ? ', on time!' : ', a bit late'}` : (lastNight || 'Double-tap the back of your phone when you put it down'), done: !!d.todo?.sleep || (!!tn && bedOnTime(tn)), c: 'pink', toggle: 'sleep' });
  for (const x of (d.todos || [])) list.push({ id: 'c-' + x.id, ic: ICON.star, l: x.t, sub: 'Your to-do', done: !!x.done, c: 'peach', custom: x.id });
  for (const x of list) if (!x.custom && x.toggle !== 'workout' && d.todo && typeof d.todo[x.id] === 'boolean') { x.auto = x.done; x.done = d.todo[x.id]; }
  return list;
}
function anchors(k) {
  const w = wd(k), off = !officeDay(k), tp = topicOf(k);
  return [[w === 4 ? '07:15' : '07:30', 'Wake up'], ['08:00', isWkDay(k) ? 'Workout, 30–45 min' : 'Morning walk, 10–20 min'], ['08:30', 'Cook breakfast and lunch'],
    ['10:00', tp ? `Study ${tp.name}: recall, new, notes` : 'Rest or light revision'], ...(off ? [] : [['11:30', 'Leave for office'], ['12:00', 'Office, move break every hour'], ['18:30', 'WFH meetings']]),
    ['20:00', 'Dinner'], ['20:30', 'Dinner walk, 10–15 min'], ...(eveStudy(k) && tp ? [['21:00', `Study ${tp.name}, 25 min`]] : []), ['22:30', 'Prep for tomorrow'], ['23:00', 'Phone down'], ['23:30', 'In bed']];
}
let showDay = false;
function routineCard(k) {
  const A = anchors(k), nm = nowMin(), cur = A.reduce((a, x, i) => tMin(x[0]) <= nm ? i : a, -1), from = showDay ? 0 : Math.max(0, cur), L = showDay ? A : A.slice(from, from + 4);
  return `<div class="cd"><div class="rw"><p class="t">Today's routine</p><button class="s" data-rt style="font-weight:800;color:var(--peachD)">${showDay ? 'Show less' : 'Full day'}</button></div>
   ${L.map(x => { const i = A.indexOf(x), now = i === cur, past = i < cur; return `<div class="rw" style="justify-content:flex-start;gap:12px;padding:6px 0;border-top:1px solid #F3EFEA;${past ? 'opacity:.5' : ''}"><span style="width:64px;font-weight:800;font-size:13px;color:${now ? 'var(--peachD)' : 'var(--mute)'}">${fmt12(x[0])}</span><span style="font-size:15px;${now ? 'font-weight:800' : ''}">${esc(x[1])}</span>${now ? '<span class="pill" style="margin-left:auto;background:#FFF1EC;color:#993C1D;min-height:0;padding:1px 8px;font-size:11px">now</span>' : ''}</div>`; }).join('')}</div>`;
}
function mealSub(d, m) { const its = d.meals?.[m] || []; if (!its.length) return 'Tap to log'; const k = its.reduce((a, i) => a + (i.kcal || 0), 0), p = its.reduce((a, i) => a + (i.p || 0), 0); return its.map(i => i.n).slice(0, 3).join(', ') + (k ? ` · ${r0(k)} kcal · ${r1(p)} g` : ''); }
const COL = { coral: ['var(--coralL)', '#993C1D'], mint: ['var(--mintL)', 'var(--mintD)'], lil: ['var(--lilL)', 'var(--lilD)'], pink: ['var(--pinkL)', '#993556'], peach: ['#FFF1EC', '#993C1D'] };

function renderToday() {
  { const k = todayK(), d = peek(k) || {}, have = d.move || [], nm = nowMin(), n = have.length;
    $('t-mvc').textContent = `${n} / ${moveGoal(k)}`;
    $('t-mv').innerHTML = MOVE.map(t => { const y = have.includes(t), now = !y && nm >= tMin(t) && nm < tMin(t) + 60, fut = nm < tMin(t) - 5; return `<button data-mv="${t}" class="${y ? 'y' : ''} ${now ? 'now' : ''}" ${fut ? 'disabled' : ''} aria-label="${fmt12(t)} move break ${y ? 'done' : 'not done'}">${fmt12(t).replace(/ (am|pm)$/, '')}</button>`; }).join('');
    $('t-mvs').textContent = !moveGoal(k) ? 'No office today, so no move breaks to track. Enjoy the day!' : n >= moveGoal(k) ? `Goal hit: ${n} breaks today. Your body thanks you!` : `Tap a time when you stand up and move. ${Math.max(0, moveGoal(k) - n)} to go today.`; }
  $('t-welcome').innerHTML = S.blank ? `<div class="cd" style="background:var(--lilL)"><p class="t" style="color:var(--lilT)">Welcome! Load your data</p><p class="s" style="margin:4px 0 10px">Choose your private "My starting data" file, or a backup, to bring in your days, courses and cycles.</p><label class="btn" style="display:inline-flex;align-items:center;background:var(--lilD)">Choose file<input type="file" accept=".json,application/json" data-restore style="display:none"></label></div>` : '';
  const k = todayK(), s = S.settings, n = diff(S.start, k) + 1, m = metrics(k), t = m.t, d = peek(k) || {};
  $('t-date').textContent = fmt(k, { weekday: 'long', day: 'numeric', month: 'long' });
  $('t-dayn').textContent = 'Day ' + n;
  const first = Object.keys(S.days).filter(x => S.days[x].weight != null && !S.days[x].weightEst).sort();
  const w0 = first.length ? S.days[first[0]].weight : null, wl = first.length ? S.days[first[first.length - 1]].weight : null;
  $('t-daysub').textContent = `of ${S.goalDays} · since ${fmt(S.start, { day: 'numeric', month: 'short' })}` + (w0 != null && wl != null ? ` · ${wl - w0 <= 0 ? '−' : '+'}${Math.abs(r1(wl - w0))} kg so far` : '');
  applyFreezes(); { const wsk = weekStart(k), wins = [...Array(7)].map((_, i) => addK(wsk, i)).filter(x => x <= k && dayWin(x) === true).length; $('t-streak').textContent = wins ? `${wins} day win${wins > 1 ? 's' : ''} this week. Every one counts.` : 'Food, study and sleep make today a win.'; }
  renderGameCards();
  $('t-routine').innerHTML = S.blank ? '' : routineCard(k);
  $('t-dayring').innerHTML = ring(n / S.goalDays, 'var(--peachD)', '#fff', String(n), 78, '/ ' + S.goalDays);
  const kc = t ? t.kcal : 0, pr = t ? t.p || 0 : 0;
  $('t-rings').innerHTML = [[kc / s.kcal, 'var(--coral)', 'var(--coralL)', r0(kc).toLocaleString('en-IN'), 'Calories', 'of ' + s.kcal.toLocaleString('en-IN')], [pr / s.protein, 'var(--lil)', 'var(--lilL)', r0(pr) + ' g', 'Protein', 'of ' + s.protein + ' g'], [(d.steps || 0) / m.sg, 'var(--mint)', 'var(--mintL)', d.steps != null ? (d.steps >= 1000 ? r1(d.steps / 1000) + 'k' : String(d.steps)) : '0', 'Steps', 'of ' + m.sg.toLocaleString('en-IN')]]
    .map(([p, c, b, v, l, o]) => `<div>${ring(p, c, b, v, 76)}<p style="margin:0;font-size:14px;font-weight:800">${l}</p><p class="s">${o}</p></div>`).join('');
  const ws = weekStart(k), wn = workoutsWeek(k);
  $('t-wkc').textContent = `${wn} / ${wkGoalTxt()}`;
  $('t-wk').innerHTML = 'MTWTFSS'.split('').map((l, i) => { const kk = addK(ws, i), y = !!peek(kk)?.workout; return `<button data-wk="${kk}" class="${y ? 'y' : ''} ${kk === k ? 'tdy' : ''} ${isWkDay(kk) ? 'pl' : ''}" ${kk > k ? 'disabled style="opacity:.55"' : ''} aria-label="${fmt(kk)} workout ${y ? 'done' : 'not done'}"><span>${y ? ICON.check : ICON.dumb}</span>${l}</button>`; }).join('');
  const tot = studyMin(d), tgt = studyTarget();
  $('t-stc').textContent = tgt ? `${tot} / ${tgt} min` : `${tot} min · day off`;
  $('t-st').innerHTML = (topicOf(k) ? `<p class="s" style="margin-top:4px;color:var(--lilT);font-weight:800">Today: ${esc(topicOf(k).name)} · 10:00–10:30${eveStudy(k) ? ' and 9:00–9:25 pm' : ''}</p>` : '<p class="s" style="margin-top:4px;color:var(--lilT);font-weight:800">Sunday: rest or light revision</p>') + [...S.courses].sort((a, b) => (b === topicOf(k)) - (a === topicOf(k))).map(c => { const mins = d.study?.[c.id] || 0, nx = c.lectures.find(x => !x.done && !x.skipped); return `<div style="margin-top:8px"><div class="rw"><span style="font-weight:800;font-size:14px;color:var(--lilT)">${esc(c.name)}</span><span class="s">${mins} / ${c.daily} min</span></div><div class="bar" style="background:#fff;margin-top:4px"><i style="width:${Math.min(100, mins / c.daily * 100)}%;background:var(--lil)"></i></div><p class="s" style="margin-top:3px">Up next: ${nx ? '#' + nx.n + ' ' + esc(nx.t) : 'all done'}</p></div>`; }).join('');
  // little wins
  const days = [...Array(7)].map((_, i) => addK(k, i - 6));
  const XC = new Set(['Steps', 'Home food', 'Workout', 'Moved']);
  const rows = [['Day win', x => dayWin(x) === true ? 'win' : null], ['Calories', x => metrics(x).cal], ['Protein', x => metrics(x).prot], ['Steps', x => metrics(x).steps], ['Home food', x => metrics(x).food], ['Workout', x => peek(x)?.workout ? true : (x === k || x < S.settings.studyStart ? null : (hasLog(x) ? false : null))], ['Study', x => metrics(x).study], ['Sleep', x => { const v = nightOf(x)?.sleep; return v == null ? null : v >= slGoal(); }], ['Moved', x => !moveGoal(x) ? null : moved(x) >= moveGoal(x) ? true : (x === todayK() || !peek(x)?.move ? null : false)], ['Bedtime', x => { const b = peek(addK(x, 1))?.bed; return b ? bedOnTime(b) : null; }]];
  let g = '<span></span>' + days.map(x => `<span class="h" style="${x === k ? 'font-weight:800;color:var(--ink)' : ''}">${fmt(x, { weekday: 'narrow' })}</span>`).join('');
  for (const [l, f] of rows) g += `<b>${l}</b>` + days.map(x => { let v = f(x); if (v === false && XC.has(l)) v = 'skip'; const c = v === 'win' ? 'w' : v === 'cheat' ? 'h' : v === true ? 'y' : (x === k ? 'q' : v === false ? 'n' : v === 'skip' ? 'x' : 'x'); return `<span class="ck ${c}">${c === 'w' ? '★' : c === 'y' ? ICON.check : c === 'h' ? ICON.heart : c === 'x' && v !== 'skip' ? '·' : ''}</span>`; }).join('');
  $('t-wins').innerHTML = g;
  // to-do
  const L = todos(k), dn = L.filter(x => x.done).length;
  $('t-tdc').textContent = `${dn} of ${L.length}`; $('t-tdb').style.width = (dn / L.length * 100) + '%';
  $('t-todo').innerHTML = L.map(x => { const [bg, fg] = COL[x.c]; return `<div><div class="td ${x.done ? 'done' : ''}"><button data-todo="${x.id}" style="flex:1;display:flex;gap:10px;align-items:center;text-align:left;min-height:44px"><span class="bx" style="background:${bg};color:${fg}">${x.ic}</span><span style="flex:1"><span class="tl" style="display:block;font-size:15px;font-weight:800">${esc(x.l)}</span><span class="s" style="display:block">${esc(x.sub)}</span></span></button><button class="tick ${x.done ? 'on' : ''}" data-tick="${x.id}" aria-label="${x.done ? 'Untick' : 'Tick'} ${esc(x.l)}" style="width:36px;height:36px">${x.done ? ICON.check : ''}</button></div>${openInput === x.id ? `<form class="inl" data-inl="${x.input}"><input id="inl-v" inputmode="decimal" placeholder="${x.input === 'weight' ? 'Weight in kg' : 'Steps today'}" value="${d[x.input] ?? ''}"><button class="btn sm">Save</button></form>` : ''}</div>`; }).join('');
}
$('t-routine').onclick = e => { if (e.target.closest('[data-rt]')) { showDay = !showDay; renderToday(); } };
$('t-mv').onclick = e => { const b = e.target.closest('[data-mv]'); if (!b || b.disabled) return; const d = day(todayK()), t = b.dataset.mv; d.move ||= []; const i = d.move.indexOf(t); if (i < 0) { d.move.push(t); d.move.sort(); } else d.move.splice(i, 1); save(); render(); if (i < 0) toast(`Moved at ${fmt12(t)}. Keep it up!`, () => { d.move.splice(d.move.indexOf(t), 1); }); };
$('t-wk').onclick = e => { if (e.target.closest('[data-wk]')) go('workout'); };
$('t-todo').onclick = e => {
  const tk = e.target.closest('[data-tick]');
  if (tk) { // the circle always ticks or unticks, overriding what the app worked out
    const x = todos(todayK()).find(t => t.id === tk.dataset.tick), d = day(todayK());
    if (x.custom) { const c = d.todos.find(t => t.id === x.custom); if (c) c.done = !c.done; }
    else if (x.toggle === 'workout') return go('workout');
    else { d.todo ||= {}; const want = !x.done, auto = x.auto ?? (typeof d.todo[x.id] === 'boolean' ? !d.todo[x.id] : x.done); if (want === auto) delete d.todo[x.id]; else d.todo[x.id] = want; }
    save(); render(); return;
  }
  const b = e.target.closest('[data-todo]'); if (!b) return;
  const x = todos(todayK()).find(t => t.id === b.dataset.todo), d = day(todayK());
  if (x.input) { openInput = openInput === x.id ? null : x.id; renderToday(); const i = $('inl-v'); if (i) i.focus(); return; }
  if (x.goFood) { foodDate = todayK(); addMeal = x.id; go('food'); return; }
  if (x.goStudy) { go('study'); return; }
  if (x.goMove) { $('t-mv').scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
  if (x.toggle === 'workout') return go('workout');
  else if (x.toggle) { d.todo ||= {}; d.todo[x.toggle] = !x.done; }
  else if (x.custom) { const c = d.todos.find(t => t.id === x.custom); if (c) c.done = !c.done; }
  save(); render();
};
$('t-todo').addEventListener('submit', e => { e.preventDefault(); const f = e.target, v = num($('inl-v').value), d = day(todayK()); const fld = f.dataset.inl; if (v == null) { d[fld] = undefined; delete d[fld]; } else d[fld] = fld === 'steps' ? r0(v) : r1(v); openInput = null; save(); render(); toast(fld === 'weight' ? 'Weight saved' : 'Steps saved'); });
$('t-addtodo').onsubmit = e => { e.preventDefault(); const v = $('t-newtodo').value.trim(); if (!v) return; const d = day(todayK()); (d.todos ||= []).push({ id: uid(), t: v, done: false }); $('t-newtodo').value = ''; save(); render(); };

// ---------- placeholders filled in below ----------
let foodDate = todayK(), addMeal = null;
const R = { today: renderToday };
function render() { if (typeof wkPlanCheck === 'function') wkPlanCheck(); if (typeof javaPlanCheck === 'function') javaPlanCheck(); if (typeof dsaCheck === 'function') dsaCheck(); if (typeof routineCheck === 'function') routineCheck(); (R[tab] || (() => { }))(); }

// ---------- FOOD ----------
const GPT_PROMPT = `From now on, whenever I tell you what I ate, reply with one line per food item in exactly this format and nothing else:
MEAL | FOOD | AMOUNT | CALORIES kcal | PROTEIN g protein
MEAL is breakfast, lunch, snacks or dinner. Use one number for calories and protein, not a range. If I ate it outside or as takeaway, add "| outside" at the end; if it was a planned swap add "| swap"; if it was my cheat meal add "| cheat"; if it was a dessert treat add "| dessert".
Example: lunch | Paneer bhurji | 100 g paneer, 5 g oil | 290 kcal | 20.5 g protein
Reply "ok" now.`;
function parseGPT(text, defMeal) {
  const out = [];
  for (let line of text.split(/\n+/)) {
    line = line.trim().replace(/^[-*•\d.)\s]+(?=[a-z])/i, ''); if (!line || !/kcal|cal/i.test(line)) continue;
    const parts = line.split('|').map(x => x.trim());
    const kc = line.match(/([\d.]+)\s*k?cal/i), pr = line.match(/([\d.]+)\s*g\s*(?:of\s*)?protein/i) || line.match(/protein\s*:?\s*([\d.]+)/i) || line.match(/\bP\s*([\d.]+)/);
    let meal = defMeal, i0 = 0; const m0 = (parts[0] || '').toLowerCase().replace(/s$/, '');
    const mm = { breakfast: 'breakfast', lunch: 'lunch', snack: 'snacks', dinner: 'dinner' }[m0]; if (mm) { meal = mm; i0 = 1; }
    const name = (parts[i0] || '').replace(/^food\s*:\s*/i, ''); if (!name) continue;
    const amt = parts[i0 + 1] && !/kcal|cal/i.test(parts[i0 + 1]) ? parts[i0 + 1] : '';
    const lo = line.toLowerCase(), tag = /\|\s*(outside|takeaway|out)\b/.test(lo) ? 'out' : /\|\s*swap\b/.test(lo) ? 'swap' : /\|\s*cheat\b/.test(lo) ? 'cheat' : /\|\s*dessert\b/.test(lo) ? 'dessert' : 'home';
    out.push({ meal, it: { id: uid(), n: name, a: amt, kcal: kc ? num(kc[1]) : null, p: pr ? num(pr[1]) : null, tag } });
  }
  return out;
}
let pasteMode = false;
function renderFood() {
  const k = foodDate, d = peek(k) || { meals: {} }, s = S.settings, t = totals(k), isT = k === todayK(), cs = cheatStatus(k);
  const kc = t ? t.kcal : 0, pr = t ? t.p || 0 : 0;
  const mealBlock = (id, label) => {
    const its = d.meals?.[id] || []; if (id === 'other' && !its.length) return '';
    const sk = its.reduce((a, i) => a + (i.kcal || 0), 0), sp = its.reduce((a, i) => a + (i.p || 0), 0);
    return `<div class="cd"><div class="rw"><p class="t">${label}</p>${its.length && sk ? `<span class="s">${r0(sk)} kcal · ${r1(sp)} g</span>` : ''}</div>
      ${its.map(i => { const T = TAGS[i.tag] || TAGS.home, off = (i.tag === 'cheat' && !cs.ok.has(i.id)) || (i.tag === 'dessert' && !dessertStatus(k).ok.has(i.id)); return `<div class="rw" style="padding:9px 0;border-top:1px solid #F5EAE5;align-items:flex-start"><div style="flex:1"><p style="margin:0;font-weight:700;font-size:15px">${esc(i.n)}</p><p class="s">${esc(i.a)}${i.a && i.kcal != null ? ' · ' : ''}${i.kcal != null ? r0(i.kcal) + ' kcal' : ''}${i.p != null ? ' · ' + r1(i.p) + ' g protein' : ''}${i.kcal == null && d.total ? (i.a ? ' · ' : '') + 'in day total' : ''}</p></div><button class="pill" data-tag="${id}|${i.id}" style="background:${off ? 'var(--redL)' : T[1]};color:${off ? 'var(--redT)' : T[2]};min-height:30px" aria-label="Change tag">${off ? (i.tag === 'dessert' ? 'Dessert, no pass' : 'Extra cheat') : T[0]}</button><button data-del="${id}|${i.id}" aria-label="Remove ${esc(i.n)}" style="width:32px;height:32px;display:flex;align-items:center;justify-content:center;color:#C9B3AC">${ICON.x}</button></div>`; }).join('')}
      ${id === 'other' ? '' : addMeal === id ? addPanel(id) : `<button class="pill" data-add="${id}" style="border:1.5px dashed #E4C9C1;color:#B69A92;min-height:36px;margin-top:6px;padding:0 14px">+ Add to ${label.toLowerCase()}</button>`}</div>`;
  };
  $('v-food').innerHTML = `<div class="hd"><div><p class="s">${isT ? 'Today · ' : ''}Day ${diff(S.start, k) + 1}</p><h1>Food</h1></div><div class="rw"><button class="ib" data-fd="-1" aria-label="Previous day">${ICON.chevL}</button><button class="ib" data-fd="1" aria-label="Next day" ${isT ? 'disabled style="opacity:.35"' : ''}>${ICON.chevR}</button></div></div>
  <p class="s" style="margin:-6px 2px 10px;font-weight:700">${fmt(k, { weekday: 'long', day: 'numeric', month: 'long' })}${isT ? '' : ` · <button data-fd="0" style="color:var(--peachD);font-weight:800">Back to today</button>`}</p>
  <div class="cd" style="background:var(--coralL)"><div class="rw"><span><b style="font-size:26px">${r0(kc).toLocaleString('en-IN')}</b> <span class="s">/ ${s.kcal.toLocaleString('en-IN')} kcal</span></span><span><b style="font-size:26px">${r0(pr)}</b> <span class="s">/ ${s.protein} g protein</span></span></div>
    <div class="bar" style="background:#fff;margin-top:8px"><i style="width:${Math.min(100, kc / s.kcal * 100)}%;background:${kc > kHi() ? 'var(--red)' : 'var(--coral)'}"></i></div><div class="bar" style="background:#fff;margin-top:6px"><i style="width:${Math.min(100, pr / s.protein * 100)}%;background:var(--lil)"></i></div>
    <div class="rw" style="margin-top:8px"><span class="s">${t && t.est ? 'Estimated total from ChatGPT' : d.total ? 'Day total from ChatGPT' : kc ? `${Math.max(0, r0(s.kcal - kc))} kcal left` : 'Nothing logged yet'}</span><span class="pill" style="background:#fff;color:var(--pinkT)">${ICON.heart} ${Math.max(0, cheatAllow(weekStart(k)) - cs.used)} cheat meal left this week</span>${dessertAllow(weekStart(k)) ? `<span class="pill" style="background:#fff;color:#993C1D;margin-left:4px">${Math.max(0, dessertAllow(weekStart(k)) - dessertStatus(k).used)} dessert left</span>` : ''}</div></div>
  ${MEALS.map(([id, l]) => mealBlock(id, l)).join('')}${mealBlock('other', 'Other food')}
  <div class="cd"><p class="t">Body</p><div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:8px">
    <label class="s">Weight (kg)<input data-body="weight" inputmode="decimal" value="${d.weight ?? ''}"></label><label class="s">Steps<input data-body="steps" inputmode="numeric" value="${d.steps ?? ''}"></label>
    <label class="s">Sleep (hours)<input data-body="sleep" inputmode="decimal" value="${d.sleep ?? ''}"></label><label class="s" style="display:flex;flex-direction:column">Workout<button class="pill" data-body-wk style="min-height:44px;border-radius:14px;justify-content:center;font-size:14px;${d.workout ? 'background:var(--mint);color:#fff' : 'background:var(--mintL);color:var(--mintD)'}">${d.workout ? 'Logged' : 'Log one'}</button></label></div>
    ${d.weightEst ? '<p class="s" style="margin-top:6px">This weight is an estimate, not a weigh-in.</p>' : ''}</div>`;
}
function addPanel(meal) {
  const fav = Object.values(S.foods).sort((a, b) => a.n.localeCompare(b.n));
  return `<div style="margin-top:8px;padding:10px;border-radius:16px;background:#FFF8F5">
    <div class="rw"><div><button class="chip ${pasteMode ? '' : 'on'}" data-pm="0">Type it</button><button class="chip ${pasteMode ? 'on' : ''}" data-pm="1">Paste from ChatGPT</button></div><button data-add="" aria-label="Close" style="width:36px;height:36px;display:flex;align-items:center;justify-content:center;color:var(--mute)">${ICON.x}</button></div>
    ${pasteMode ? `<textarea id="f-paste" rows="4" style="margin-top:8px" placeholder="lunch | Paneer bhurji | 100 g paneer | 290 kcal | 20.5 g protein"></textarea><div class="rw" style="margin-top:8px"><button class="btn sm" id="f-paste-go">Add these</button><button class="btn sm sec" id="f-copy">Copy ChatGPT prompt</button></div><p class="s" style="margin-top:6px">Paste the prompt into your ChatGPT chat once. After that, copy its reply here. Lines with a meal name go to that meal.</p>`
    : `${fav.length ? `<p class="s" style="margin-top:8px;font-weight:700">Favourites, one tap</p><div>${fav.map(f => `<button class="chip" data-fav="${esc(f.n.toLowerCase())}">${esc(f.n)} · ${r0(f.kcal)}</button>`).join('')}</div>` : ''}
    <form id="f-form" style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:10px"><input name="n" placeholder="Food" aria-label="Food" required style="grid-column:1/-1"><input name="a" placeholder="Amount, like 1 bowl" aria-label="Amount" style="grid-column:1/-1"><input name="kcal" inputmode="decimal" placeholder="Calories" aria-label="Calories"><input name="p" inputmode="decimal" placeholder="Protein g" aria-label="Protein in grams">
    <div style="grid-column:1/-1">${TAGORDER.map(t => `<label class="chip" style="background:${TAGS[t][1]};color:${TAGS[t][2]}"><input type="radio" name="tag" value="${t}" ${t === 'home' ? 'checked' : ''} style="width:auto;min-height:0;margin:0 6px 0 0;accent-color:var(--peachD)">${TAGS[t][0]}</label>`).join('')}</div>
    <button class="btn" style="grid-column:1/-1">Add food</button></form>`}</div>`;
}
$('v-food').addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.fd != null) { const n = +b.dataset.fd; foodDate = n === 0 ? todayK() : addK(foodDate, n); if (foodDate > todayK()) foodDate = todayK(); addMeal = null; return renderFood(); }
  if (b.dataset.add != null) { addMeal = b.dataset.add || null; renderFood(); return; }
  if (b.dataset.pm != null) { pasteMode = b.dataset.pm === '1'; return renderFood(); }
  if (b.dataset.fav) { const f = S.foods[b.dataset.fav], d = day(foodDate), it = { id: uid(), n: f.n, a: f.a, kcal: f.kcal, p: f.p, tag: 'home' }; putItem(d, addMeal, it); save(); renderFood(); toast('Added ' + f.n, () => dropItem(d, addMeal, it.id)); return; }
  if (b.dataset.tag) { const [m, id] = b.dataset.tag.split('|'), it = day(foodDate).meals[m].find(x => x.id === id); it.tag = TAGORDER[(TAGORDER.indexOf(it.tag) + 1) % 4]; save(); renderFood(); return; }
  if (b.dataset.del) { const [m, id] = b.dataset.del.split('|'), d = day(foodDate), i = d.meals[m].findIndex(x => x.id === id), it = dropItem(d, m, id); save(); renderFood(); toast('Removed ' + it.n, () => putItem(d, m, it, i)); return; }
  if (b.hasAttribute('data-body-wk')) { go('workout'); return; }
  if (b.id === 'f-copy') { try { await navigator.clipboard.writeText(GPT_PROMPT); toast('Prompt copied. Paste it into ChatGPT.'); } catch (er) { $('f-paste').value = GPT_PROMPT; $('f-paste').select(); toast('Copy the prompt from the box'); } return; }
  if (b.id === 'f-paste-go') { const rows = parseGPT($('f-paste').value, addMeal); if (!rows.length) { toast("Couldn't find any foods with calories in that text"); return; } const d = day(foodDate); for (const { meal, it } of rows) { putItem(d, meal, it); if (it.kcal != null) S.foods[it.n.toLowerCase()] = { n: it.n, a: it.a, kcal: it.kcal, p: it.p || 0 }; } addMeal = null; save(); renderFood(); toast(`Added ${rows.length} food${rows.length > 1 ? 's' : ''}`); }
});
// days imported with a ChatGPT total keep it; foods added later are added on top
function putItem(d, meal, it, at) { const arr = (d.meals[meal] ||= []); if (d.total) { it.extra = 1; d.total.kcal += it.kcal || 0; if (d.total.p != null) d.total.p += it.p || 0; } at == null ? arr.push(it) : arr.splice(at, 0, it); }
function dropItem(d, meal, id) { const arr = d.meals[meal], i = arr.findIndex(x => x.id === id), [it] = arr.splice(i, 1); if (d.total && it.extra) { d.total.kcal -= it.kcal || 0; if (d.total.p != null) d.total.p -= it.p || 0; } return it; }
$('v-food').addEventListener('submit', e => {
  e.preventDefault(); const f = e.target; if (f.id !== 'f-form') return;
  const n = f.n.value.trim(); if (!n) return; const it = { id: uid(), n, a: f.a.value.trim(), kcal: num(f.kcal.value), p: num(f.p.value), tag: f.tag.value || 'home' };
  const d = day(foodDate); putItem(d, addMeal, it); if (it.kcal != null) S.foods[n.toLowerCase()] = { n, a: it.a, kcal: it.kcal, p: it.p || 0 };
  save(); renderFood(); toast('Added ' + n + (it.kcal != null ? ', saved to favourites' : ''));
});
$('v-food').addEventListener('change', e => {
  const i = e.target; if (!i.dataset.body) return; const d = day(foodDate), v = num(i.value), f = i.dataset.body;
  if (v == null) delete d[f]; else d[f] = f === 'steps' ? r0(v) : r1(v); if (f === 'weight') delete d.weightEst; save(); toast('Saved');
});
R.food = renderFood;

// ---------- JAVA COURSE PLAN ----------
// Udemy "Industry-Ready Java Spring Boot: Cloud, and Spring AI", trimmed to what matters for an SDE-2 backend + AI switch.
// * must-watch, - skim at 2x, y = not in the course (find a short YouTube video or article), d = already done
const JPLAN = [
  ['Core Java', ['*How Java Works', '*JDK, JRE, and JVM', '*Stack and Heap', 'd*Mutable vs. Immutable Strings', 'd*StringBuffer and StringBuilder', 'dStatic Variable', 'dStatic Method', 'dStatic Block', 'dMultiple Inheritance', 'd*Method Overriding', 'd*Polymorphism', 'd*Dynamic Method Dispatch', 'd*final Keyword', 'dAccess Modifiers', 'd*Object Class: equals(), toString(), hashCode()', 'd*Wrapper Class', 'd-Upcasting and Downcasting', 'dCore Java Quiz']],
  ['Advance Java', ['-Abstract Keyword', '-Inner Class', '-Anonymous Inner Class', '-What Is an Interface?', '-More on Interfaces', '-Need for an Interface', '-Enum Class', '*Types of Interface', '*What Is an Annotation?', '*New Functional Interface', '*Lambda Expression', 'Lambda Expression with Return', '*Exception Hierarchy', '-Custom Exception', '-Ducking Exceptions Using throws', 'try-with-resources', '-What Are Threads?', '-Multiple Threads', '*Runnable vs Thread', '*Race Condition', '*Thread States', 'y*ExecutorService and thread pools', 'y*CompletableFuture', 'y*synchronized vs Lock, and volatile', '-Collection API', '-ArrayList', '-Set', '*Map', 'y*HashMap internals (hashing, buckets, collisions)', 'y*ConcurrentHashMap', '*Comparator vs Comparable', 'Using Wildcard Types in Generics', '*Upper and lower bounds in Generics', '-New Date and Time API in Java', '-forEach Method', '*Stream API', '*map(), filter(), reduce(), and sorted()', 'Parallel Stream', '*Optional Class', '-Method Reference', '-Constructor Reference', '-Introduction to Serialization and Deserialization', 'Transient (Selective Serialization)', 'Advance Java Quiz']],
  ['DSA basics', ['*Big O Notation, Time Complexity', 'Recursion', 'Quick sort Theory', 'Merge Sort Theory']],
  ['SQL, JDBC, testing and Git', ['COMMIT and ROLLBACK Commands', '-INNER JOIN', '-LEFT JOIN', 'y*SQL: GROUP BY, HAVING, subqueries, window functions', '*Statement vs PreparedStatement', '-Nested, Repeated and Parameterized Tests', '-Parameterized Tests with @CsvSource', 'yMockito basics', '-Git Rebase', '-Git Merge Conflicts']],
  ['Hibernate and JPA', ['-Fundamentals Before Hibernate and Limitations of JDBC', '*JPA and Hibernate as an ORM Framework', '-Hibernate Architecture', '*Lazy Loading vs Eager Loading in Hibernate', 'y*N+1 query problem', '*Level 1 Cache in Hibernate', '*Level 2 Cache in Hibernate (EhCache)', '-Exploring @GeneratedValue and @SequenceGenerator', '-Hibernate One-to-One Mapping', '*Hibernate One-to-Many and Many-to-One Mapping', '-Hibernate ManyToMany Association Mapping', '-Introduction to HQL (JPQL) and Bulk Operations', 'yEntity states: transient, persistent, detached', 'y*How @Transactional works (propagation, self-call)', '-Query DSL (Spring Data JPA)', 'Hibernate Quiz']],
  ['Spring core', ['*IoC and DI', '*Spring vs Spring Boot', '-Autowiring in Spring Boot', '*Scopes', '*Constructor Injection', '*@Primary and @Qualifier', '*Component Stereotype Annotation', '*Autowire Field, Constructor, Setter', 'Spring Framework & Spring Boot: Core Concepts Quiz']],
  ['Spring web and REST', ['*DispatcherServlet', '*DispatcherServlet, View Resolver and Summary', '-What Is REST?', '-HTTP Methods', 'Content Negotiation', 'ResponseEntity', '-Creating DTOs for Order', '-Logging with Spring Boot']],
  ['Spring AOP', ['Introduction to Spring AOP and Logging Calls', '*AOP Concepts', 'Before Advice', 'Join Point and After Advice', '*Performance Monitoring Using Around Advice', 'Validating Input Using Around Advice', 'Spring AOP Quiz']],
  ['Spring Security', ['*Spring Security Filters', '*What Is CSRF?', 'Security Configuration', '*AuthenticationProvider', '*Creating a UserDetailsService', 'UserDetails and UserPrincipal', 'What Is BCrypt?', '*Securing the Job App: CORS and Security Configuration', 'Spring Security Quiz']],
  ['JWT and OAuth2', ['*Why JWT?', '*What Is JWT?', '*Token Generation Flow', '*Creating a JWT Filter', '*Setting Auth Token in SecurityContext', 'JWT Summary', 'Implementing OAuth2', 'JWT & OAuth2 Quiz']],
  ['Microservices', ['*What Are Microservices?', '-Cloud Native', 'ResponseEntity and Exception Handling in Quiz App', '*Need of Service Discovery', '*Working with Feign', '*Load Balancing', '*API Gateway', '*Implementing Global Exception Handler in Microservice', 'y*Circuit breaker with Resilience4j', 'y*Kafka basics', 'ySaga pattern', 'Microservice Quiz']],
  ['Docker', ['*Containerization and What Is Docker', '*Docker Architecture', '-Docker Commands', '*Dockerfile For Docker Images', '-Running Spring Boot Web App On Docker', '*Docker Compose', 'Docker Volumes', 'Docker Quiz']],
  ['Spring AI', ['Why Spring AI', '*Working with ChatClient', 'ChatResponse and Metadata', 'ChatClient Builder', '*Spring AI Memory Advisor', 'Running Model Locally With Ollama', 'Spring AI With Ollama', 'Prompt Template', 'Implementing Prompt Template', '*What Are Embeddings?', '*What Is Cosine Similarity', '*Vector Database Introduction', 'Simple Vector Store', 'Token Text Splitter', 'PGvector Store Introduction', 'PGvector Setup', 'PGvector Implementation', '*What Is RAG?', '*RAG Implementation', 'Structured Output Converter', 'List Output Converter', 'Bean Output Converter', 'Bean Output Converter With List', 'Spring AI Quiz']],
  ['LangChain4j', ['*LangChain4j AiServices', 'Chain of Thought', '*Tools and AI Agents Part 1', '*Tools and AI Agents Part 2', 'Reasoning Effort and Instructions']],
  ['Your own AI project', ['y*Pick an idea and sketch the design', 'y*Build a Spring Boot RAG app with Spring AI and PGvector', 'y*Dockerise it and put it on GitHub with a good README']],
  ['Cloud (AWS)', ['AWS Services and IAM', 'Introduction to ECS and Configuring AWS CLI', 'Running Postgres and Java App Tasks with ECR']],
  ['Kubernetes', ['Introduction to Kubernetes and Why We Need It', '*Kubernetes Architecture Explained', 'Understanding Kubernetes Manifest YAML Files', 'Introduction to Kubernetes Services', '*ClusterIP Service Explained', '*NodePort Service Explained', '*LoadBalancer Service Explained', '-Namespaces in Kubernetes', '-Labels and Selectors in Kubernetes', '*Kubernetes Deployments: ReplicaSets, Scaling & Self-Healing', '*Rolling Updates & Rollbacks', '-Kubernetes Sidecar Containers', '-Kubernetes Pod Statuses', '-Stateful Applications & StatefulSets Explained', '*Environment Variables, ConfigMaps & Secrets', '-Kubernetes Autoscaling Introduction', '-Helm: Kubernetes Package Manager', '-Argo CD', '-Deployment Strategies: Blue-Green']],
  ['Jenkins', ['Introduction to Jenkins, Build and Deployment', 'Introduction to Jenkins Pipeline', 'CI/CD Pipelines with Jenkins, Docker and Kubernetes']]
];
function buildJavaPlan() {
  const out = []; let n = 0;
  for (const [sec, list] of JPLAN) for (let s of list) {
    const x = { n: ++n, t: '', sec, done: null };
    for (;;) { const f = s[0]; if (f === 'd') x.done = 'before'; else if (f === '*') x.imp = 1; else if (f === '-') x.skim = 1; else if (f === 'y') x.yt = 1; else break; s = s.slice(1); }
    x.t = s; out.push(x);
  }
  return out;
}
// swap the old YouTube playlist for the Udemy plan once; old ticks are kept so past points still count
function javaPlanCheck() {
  const c = S.courses?.find(c => c.id === 'java'); if (S.blank || !c || c.plan === 'udemy1') return;
  c.old = (c.old || []).concat(c.lectures || []); c.lectures = buildJavaPlan(); c.plan = 'udemy1'; c.name = 'Java + Spring'; save();
}
const NC150 = [["Arrays & Hashing",[["Contains Duplicate","E","contains-duplicate","duplicate-integer"],["Valid Anagram","E","valid-anagram","is-anagram"],["Two Sum","E","two-sum","two-integer-sum"],["Group Anagrams","M","group-anagrams","anagram-groups"],["Top K Frequent Elements","M","top-k-frequent-elements","top-k-elements-in-list"],["Product of Array Except Self","M","product-of-array-except-self","products-of-array-discluding-self"],["Valid Sudoku","M","valid-sudoku","valid-sudoku"],["Encode and Decode Strings","M","encode-and-decode-strings","string-encode-and-decode"],["Longest Consecutive Sequence","M","longest-consecutive-sequence","longest-consecutive-sequence"]]],["Two Pointers",[["Valid Palindrome","E","valid-palindrome","is-palindrome"],["Two Sum II Input Array Is Sorted","M","two-sum-ii-input-array-is-sorted","two-integer-sum-ii"],["3Sum","M","3sum","three-integer-sum"],["Container With Most Water","M","container-with-most-water","max-water-container"],["Trapping Rain Water","H","trapping-rain-water","trapping-rain-water"]]],["Sliding Window",[["Best Time to Buy and Sell Stock","E","best-time-to-buy-and-sell-stock","buy-and-sell-crypto"],["Longest Substring Without Repeating Characters","M","longest-substring-without-repeating-characters","longest-substring-without-duplicates"],["Longest Repeating Character Replacement","M","longest-repeating-character-replacement","longest-repeating-substring-with-replacement"],["Permutation in String","M","permutation-in-string","permutation-string"],["Minimum Window Substring","H","minimum-window-substring","minimum-window-with-characters"],["Sliding Window Maximum","H","sliding-window-maximum","sliding-window-maximum"]]],["Stack",[["Valid Parentheses","E","valid-parentheses","validate-parentheses"],["Min Stack","M","min-stack","minimum-stack"],["Evaluate Reverse Polish Notation","M","evaluate-reverse-polish-notation","evaluate-reverse-polish-notation"],["Generate Parentheses","M","generate-parentheses","generate-parentheses"],["Daily Temperatures","M","daily-temperatures","daily-temperatures"],["Car Fleet","M","car-fleet","car-fleet"],["Largest Rectangle in Histogram","H","largest-rectangle-in-histogram","largest-rectangle-in-histogram"]]],["Binary Search",[["Binary Search","E","binary-search","binary-search"],["Search a 2D Matrix","M","search-a-2d-matrix","search-2d-matrix"],["Koko Eating Bananas","M","koko-eating-bananas","eating-bananas"],["Find Minimum in Rotated Sorted Array","M","find-minimum-in-rotated-sorted-array","find-minimum-in-rotated-sorted-array"],["Search in Rotated Sorted Array","M","search-in-rotated-sorted-array","find-target-in-rotated-sorted-array"],["Time Based Key Value Store","M","time-based-key-value-store","time-based-key-value-store"],["Median of Two Sorted Arrays","H","median-of-two-sorted-arrays","median-of-two-sorted-arrays"]]],["Linked List",[["Reverse Linked List","E","reverse-linked-list","reverse-a-linked-list"],["Merge Two Sorted Lists","E","merge-two-sorted-lists","merge-two-sorted-linked-lists"],["Reorder List","M","reorder-list","reorder-linked-list"],["Remove Nth Node From End of List","M","remove-nth-node-from-end-of-list","remove-node-from-end-of-linked-list"],["Copy List With Random Pointer","M","copy-list-with-random-pointer","copy-linked-list-with-random-pointer"],["Add Two Numbers","M","add-two-numbers","add-two-numbers"],["Linked List Cycle","E","linked-list-cycle","linked-list-cycle-detection"],["Find the Duplicate Number","M","find-the-duplicate-number","find-duplicate-integer"],["LRU Cache","M","lru-cache","lru-cache"],["Merge K Sorted Lists","H","merge-k-sorted-lists","merge-k-sorted-linked-lists"],["Reverse Nodes in K Group","H","reverse-nodes-in-k-group","reverse-nodes-in-k-group"]]],["Trees",[["Invert Binary Tree","E","invert-binary-tree","invert-a-binary-tree"],["Maximum Depth of Binary Tree","E","maximum-depth-of-binary-tree","depth-of-binary-tree"],["Diameter of Binary Tree","E","diameter-of-binary-tree","binary-tree-diameter"],["Balanced Binary Tree","E","balanced-binary-tree","balanced-binary-tree"],["Same Tree","E","same-tree","same-binary-tree"],["Subtree of Another Tree","E","subtree-of-another-tree","subtree-of-a-binary-tree"],["Lowest Common Ancestor of a Binary Search Tree","M","lowest-common-ancestor-of-a-binary-search-tree","lowest-common-ancestor-in-binary-search-tree"],["Binary Tree Level Order Traversal","M","binary-tree-level-order-traversal","level-order-traversal-of-binary-tree"],["Binary Tree Right Side View","M","binary-tree-right-side-view","binary-tree-right-side-view"],["Count Good Nodes in Binary Tree","M","count-good-nodes-in-binary-tree","count-good-nodes-in-binary-tree"],["Validate Binary Search Tree","M","validate-binary-search-tree","valid-binary-search-tree"],["Kth Smallest Element in a BST","M","kth-smallest-element-in-a-bst","kth-smallest-integer-in-bst"],["Construct Binary Tree from Preorder and Inorder Traversal","M","construct-binary-tree-from-preorder-and-inorder-traversal","binary-tree-from-preorder-and-inorder-traversal"],["Binary Tree Maximum Path Sum","H","binary-tree-maximum-path-sum","binary-tree-maximum-path-sum"],["Serialize and Deserialize Binary Tree","H","serialize-and-deserialize-binary-tree","serialize-and-deserialize-binary-tree"]]],["Tries",[["Implement Trie Prefix Tree","M","implement-trie-prefix-tree","implement-prefix-tree"],["Design Add and Search Words Data Structure","M","design-add-and-search-words-data-structure","design-word-search-data-structure"],["Word Search II","H","word-search-ii","search-for-word-ii"]]],["Heap / Priority Queue",[["Kth Largest Element in a Stream","E","kth-largest-element-in-a-stream","kth-largest-integer-in-a-stream"],["Last Stone Weight","E","last-stone-weight","last-stone-weight"],["K Closest Points to Origin","M","k-closest-points-to-origin","k-closest-points-to-origin"],["Kth Largest Element in an Array","M","kth-largest-element-in-an-array","kth-largest-element-in-an-array"],["Task Scheduler","M","task-scheduler","task-scheduling"],["Design Twitter","M","design-twitter","design-twitter-feed"],["Find Median From Data Stream","H","find-median-from-data-stream","find-median-in-a-data-stream"]]],["Backtracking",[["Subsets","M","subsets","subsets"],["Combination Sum","M","combination-sum","combination-target-sum"],["Permutations","M","permutations","permutations"],["Subsets II","M","subsets-ii","subsets-ii"],["Combination Sum II","M","combination-sum-ii","combination-target-sum-ii"],["Word Search","M","word-search","search-for-word"],["Palindrome Partitioning","M","palindrome-partitioning","palindrome-partitioning"],["Letter Combinations of a Phone Number","M","letter-combinations-of-a-phone-number","combinations-of-a-phone-number"],["N Queens","H","n-queens","n-queens"]]],["Graphs",[["Number of Islands","M","number-of-islands","count-number-of-islands"],["Clone Graph","M","clone-graph","clone-graph"],["Max Area of Island","M","max-area-of-island","max-area-of-island"],["Pacific Atlantic Water Flow","M","pacific-atlantic-water-flow","pacific-atlantic-water-flow"],["Surrounded Regions","M","surrounded-regions","surrounded-regions"],["Rotting Oranges","M","rotting-oranges","rotting-fruit"],["Walls and Gates","M","walls-and-gates","islands-and-treasure"],["Course Schedule","M","course-schedule","course-schedule"],["Course Schedule II","M","course-schedule-ii","course-schedule-ii"],["Redundant Connection","M","redundant-connection","redundant-connection"],["Number of Connected Components in an Undirected Graph","M","number-of-connected-components-in-an-undirected-graph","count-connected-components"],["Graph Valid Tree","M","graph-valid-tree","valid-tree"],["Word Ladder","H","word-ladder","word-ladder"]]],["Advanced Graphs",[["Reconstruct Itinerary","H","reconstruct-itinerary","reconstruct-flight-path"],["Min Cost to Connect All Points","M","min-cost-to-connect-all-points","min-cost-to-connect-points"],["Network Delay Time","M","network-delay-time","network-delay-time"],["Swim in Rising Water","H","swim-in-rising-water","swim-in-rising-water"],["Alien Dictionary","H","alien-dictionary","foreign-dictionary"],["Cheapest Flights Within K Stops","M","cheapest-flights-within-k-stops","cheapest-flight-path"]]],["1-D Dynamic Programming",[["Climbing Stairs","E","climbing-stairs","climbing-stairs"],["Min Cost Climbing Stairs","E","min-cost-climbing-stairs","min-cost-climbing-stairs"],["House Robber","M","house-robber","house-robber"],["House Robber II","M","house-robber-ii","house-robber-ii"],["Longest Palindromic Substring","M","longest-palindromic-substring","longest-palindromic-substring"],["Palindromic Substrings","M","palindromic-substrings","palindromic-substrings"],["Decode Ways","M","decode-ways","decode-ways"],["Coin Change","M","coin-change","coin-change"],["Maximum Product Subarray","M","maximum-product-subarray","maximum-product-subarray"],["Word Break","M","word-break","word-break"],["Longest Increasing Subsequence","M","longest-increasing-subsequence","longest-increasing-subsequence"],["Partition Equal Subset Sum","M","partition-equal-subset-sum","partition-equal-subset-sum"]]],["2-D Dynamic Programming",[["Unique Paths","M","unique-paths","count-paths"],["Longest Common Subsequence","M","longest-common-subsequence","longest-common-subsequence"],["Best Time to Buy and Sell Stock with Cooldown","M","best-time-to-buy-and-sell-stock-with-cooldown","buy-and-sell-crypto-with-cooldown"],["Coin Change II","M","coin-change-ii","coin-change-ii"],["Target Sum","M","target-sum","target-sum"],["Interleaving String","M","interleaving-string","interleaving-string"],["Longest Increasing Path in a Matrix","H","longest-increasing-path-in-a-matrix","longest-increasing-path-in-matrix"],["Distinct Subsequences","H","distinct-subsequences","count-subsequences"],["Edit Distance","M","edit-distance","edit-distance"],["Burst Balloons","H","burst-balloons","burst-balloons"],["Regular Expression Matching","H","regular-expression-matching","regular-expression-matching"]]],["Greedy",[["Maximum Subarray","M","maximum-subarray","maximum-subarray"],["Jump Game","M","jump-game","jump-game"],["Jump Game II","M","jump-game-ii","jump-game-ii"],["Gas Station","M","gas-station","gas-station"],["Hand of Straights","M","hand-of-straights","hand-of-straights"],["Merge Triplets to Form Target Triplet","M","merge-triplets-to-form-target-triplet","merge-triplets-to-form-target"],["Partition Labels","M","partition-labels","partition-labels"],["Valid Parenthesis String","M","valid-parenthesis-string","valid-parenthesis-string"]]],["Intervals",[["Insert Interval","M","insert-interval","insert-new-interval"],["Merge Intervals","M","merge-intervals","merge-intervals"],["Non Overlapping Intervals","M","non-overlapping-intervals","non-overlapping-intervals"],["Meeting Rooms","E","meeting-rooms","meeting-schedule"],["Meeting Rooms II","M","meeting-rooms-ii","meeting-schedule-ii"],["Minimum Interval to Include Each Query","H","minimum-interval-to-include-each-query","minimum-interval-including-query"]]],["Math & Geometry",[["Rotate Image","M","rotate-image","rotate-matrix"],["Spiral Matrix","M","spiral-matrix","spiral-matrix"],["Set Matrix Zeroes","M","set-matrix-zeroes","set-zeroes-in-matrix"],["Happy Number","E","happy-number","non-cyclical-number"],["Plus One","E","plus-one","plus-one"],["Pow(x, n)","M","powx-n","pow-x-n"],["Multiply Strings","M","multiply-strings","multiply-strings"],["Detect Squares","M","detect-squares","count-squares"]]],["Bit Manipulation",[["Single Number","E","single-number","single-number"],["Number of 1 Bits","E","number-of-1-bits","number-of-one-bits"],["Counting Bits","E","counting-bits","counting-bits"],["Reverse Bits","E","reverse-bits","reverse-bits"],["Missing Number","E","missing-number","missing-number"],["Sum of Two Integers","M","sum-of-two-integers","sum-of-two-integers"],["Reverse Integer","M","reverse-integer","reverse-integer"]]]];
function buildNC() { let n = 0; const out = []; for (const [sec, L] of NC150) for (const [t, lvl, slug, nc] of L) out.push({ n: ++n, t, sec, lvl, url: 'https://leetcode.com/problems/' + slug + '/', nc: 'https://neetcode.io/problems/' + nc, done: null }); return out; }
function dsaCheck() {
  if (S.blank || !S.courses) return;
  const c = S.courses.find(c => c.id === 'dsa'); if (c && c.lectures[0] && !c.lectures[0].nc) { const B = buildNC(); c.lectures.forEach(x => { const b = B.find(y => y.n === x.n && y.t === x.t); if (b) x.nc = b.nc; }); save(); }
  if (S.settings.dsa1) return; S.settings.dsa1 = 1; if (!S.courses.some(c => c.id === 'dsa')) S.courses.push({ id: 'dsa', name: 'DSA · NeetCode 150', daily: 30, lectures: buildNC() }); save(); }
const allLecs = c => (c.old || []).concat(c.lectures);

// ---------- STUDY ----------
let showAll = {}, editNames = false, showSkip = {}, tick = 0;
function addStudy(c, mins, k = todayK()) { const d = day(k); d.study ||= {}; d.study[c] = Math.max(0, (d.study[c] || 0) + mins); }
function stopTimer() { const T = S.timer; if (!T) return 0; const m = Math.round((Date.now() - T.since) / 60000); S.timer = null; if (m > 0) addStudy(T.c, m, T.k || todayK()); return m; }
function renderStudy() {
  const k = todayK(), d = peek(k) || {}, tgt = studyTarget(), tot = studyMin(d), T = S.timer;
  const el = T ? Math.floor((Date.now() - T.since) / 1000) : 0;
  $('v-study').innerHTML = `<div class="hd"><div><p class="s">Job switch${S.settings.jobBy ? ' · goal Jun 2027' : ''}</p><h1>Study</h1></div></div>
  ${k >= RSTART() ? `<div class="cd" style="background:#FFF1EC"><p class="t" style="color:#993C1D">${topicOf(k) ? `Today: ${esc(topicOf(k).name)}` : 'Sunday: rest or light revision'}</p><p class="s" style="color:#993C1D;margin-top:2px">${topicOf(k) ? `10:00–10:30: 5 min recalling your last topic from memory, 20 min new, 5 min notes.${eveStudy(k) ? ' Evening 9:00–9:25, same topic.' : ''}` : 'No new topic today. Revise if you feel like it.'} 25 minutes is a win.</p><p class="s" style="margin-top:6px">Mon DSA · Tue Java · Wed System design · Thu DSA · Fri Java · Sat System design · Sun off</p></div>` : ''}
  <div class="cd" style="background:var(--lilL)"><div class="rw" style="align-items:center">${ring(tgt ? tot / tgt : (tot ? 1 : 0), 'var(--lilD)', '#fff', tot + ' min', 92, tgt ? 'of ' + tgt + ' min' : 'day off')}
   <div style="flex:1">${S.courses.map(c => { const mins = d.study?.[c.id] || 0, on = T && T.c === c.id; return `<div style="margin:4px 0 10px"><div class="rw"><span style="font-weight:800;color:var(--lilT)">${esc(c.name)}</span><span class="s">${mins}/${c.daily} min</span></div>
     <div class="rw" style="margin-top:4px;justify-content:flex-start;flex-wrap:wrap;gap:6px"><button class="pill" data-tm="${c.id}" style="min-height:34px;padding:0 12px;${on ? 'background:var(--lilD);color:#fff' : 'background:#fff;color:var(--lilD)'}">${on ? ICON.pause + ' <span id="tm-el">' + Math.floor(el / 60) + ':' + pad(el % 60) + '</span>' : ICON.play + ' Start'}</button><button class="pill" data-am="${c.id}|15" style="min-height:34px;background:#fff;color:var(--lilD)">+15</button><button class="pill" data-am="${c.id}|30" style="min-height:34px;background:#fff;color:var(--lilD)">+30</button><button class="pill" data-am="${c.id}|-15" style="min-height:34px;background:#fff;color:var(--mute)">−15</button></div></div>`; }).join('')}</div></div>
   <p class="s" style="color:var(--lilD);margin-top:2px">${tot >= tgt ? 'Every session done today. Amazing!' : studyWin(d) ? `Today counts as a win! Anything more is a bonus` : `${Math.max(0, winMin() - tot)} minutes to make today a win. Start small, momentum first`}</p></div>
  ${S.courses.map(c => courseCard(c)).join('')}
  <div class="cd"><details><summary class="rw"><p class="t">Add a subject</p><span class="pill" style="background:var(--lilL);color:var(--lilD)">+ Add</span></summary>
    <form id="s-add" style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:10px"><input name="n" placeholder="Subject, like DSA" aria-label="Subject name" required style="grid-column:1/-1"><input name="l" inputmode="numeric" placeholder="Lectures or topics" aria-label="Number of lectures"><input name="m" inputmode="numeric" placeholder="Minutes a day" aria-label="Minutes a day"><button class="btn" style="grid-column:1/-1">Add subject</button></form></details></div>`;
}
function courseCard(c) {
  const live = c.lectures.filter(x => !x.skipped), done = live.filter(x => x.done).length, pct = live.length ? r0(done / live.length * 100) : 0;
  const sk = c.lectures.filter(x => x.skipped), nxI = live.findIndex(x => !x.done);
  const up = live.filter(x => !x.done).slice(0, 5), list = showAll[c.id] ? live : live.filter((x, i) => up.includes(x) || (x.done && i === nxI - 1));
  const LV = { E: ['Easy', 'var(--mintL)', 'var(--mintT)'], M: ['Med', '#FFF1EC', '#993C1D'], H: ['Hard', 'var(--redL)', 'var(--redT)'] };
  const tag = x => (x.imp ? '<b style="color:var(--peachD)" aria-label="Must watch">★</b> ' : '') + (x.nc ? `<a href="${x.nc}" target="_blank" rel="noopener" style="color:inherit">${esc(x.t)}</a>` : x.url ? `<a href="${x.url}" target="_blank" rel="noopener" style="color:inherit">${esc(x.t)}</a>` : `${esc(x.t)}`) + (x.lvl ? ` <span class="pill" style="background:${LV[x.lvl][1]};color:${LV[x.lvl][2]};min-height:0;padding:1px 7px;font-size:11px">${LV[x.lvl][0]}</span>` : '') + (x.nc && x.url ? ` <a href="${x.url}" target="_blank" rel="noopener" class="s" style="font-size:12px;font-weight:700">LeetCode</a>` : '') + (x.skim ? ' <span class="pill" style="background:#F3EFEA;color:var(--mute);min-height:0;padding:1px 7px;font-size:11px">2x</span>' : '') + (x.yt ? ' <span class="pill" style="background:#FFF1EC;color:#993C1D;min-height:0;padding:1px 7px;font-size:11px">YouTube</span>' : '');
  const secStat = s => { const L = live.filter(x => x.sec === s); return `${L.filter(x => x.done).length}/${L.length}`; };
  let prevSec = null;
  const head = x => { if (!x.sec || x.sec === prevSec) return ''; prevSec = x.sec; return `<div class="rw" style="padding:12px 0 4px"><span style="font-weight:800;font-size:13px;letter-spacing:.3px;color:var(--lilD);text-transform:uppercase">${esc(x.sec)}</span><span class="s">${secStat(x.sec)}</span></div>`; };
  const row = x => head(x) + `<div class="rw" style="padding:8px 0;border-top:1px solid #F3EFEA">${editNames ? `<input data-rn="${c.id}|${x.n}" value="${esc(x.t)}" aria-label="Name of lecture ${x.n}" style="min-height:38px;padding:6px 10px">` : `<span style="font-size:14.5px;${x.done ? 'opacity:.5;text-decoration:line-through' : ''}${!x.done && x === live[nxI] ? ';font-weight:800;color:var(--lilT)' : ''}">${x.sec ? '' : '#' + x.n + ' '}${x.sec ? tag(x) : esc(x.t)}${!x.done && x === live[nxI] ? ' <span class="pill" style="background:var(--lilL);color:var(--lilD)">Up next</span>' : ''}</span>`}
    <button class="tick ${x.done ? 'on' : ''}" data-lec="${c.id}|${x.n}" aria-label="${x.done ? 'Untick' : 'Tick'} lecture ${x.n}" style="${x.done ? 'background:var(--mint);border-color:var(--mint)' : 'border-color:var(--lilL)'}">${x.done ? ICON.check : ''}</button></div>`;
  return `<div class="cd"><div class="rw"><p class="t">${esc(c.name)}</p><span class="pill" style="background:var(--lilL);color:var(--lilD)">${done} / ${live.length} · ${pct}%</span></div>
    <div class="bar" style="margin:8px 0"><i style="width:${pct}%;background:var(--lil)"></i></div>
    <div style="display:flex;flex-wrap:wrap;gap:3px;margin-bottom:6px" aria-hidden="true">${live.map(x => `<i style="width:10px;height:10px;border-radius:3px;background:${x.done ? 'var(--lil)' : x === live[nxI] ? 'var(--lilD)' : '#F1EFFD'}"></i>`).join('')}</div>
    ${list.map(row).join('')}
    ${live.some(x => x.lvl) ? '<p class="s" style="margin-top:8px">Tap a problem to solve it on NeetCode, or tap LeetCode beside it. Start with the Easy ones in each section, and come back for the Hard ones later.</p>' : live.some(x => x.sec) ? '<p class="s" style="margin-top:8px">★ must-watch · <b>2x</b> skim it fast · <b>YouTube</b> not in the course, find a short video</p>' : ''}
    <div class="rw" style="margin-top:8px;flex-wrap:wrap;justify-content:flex-start;gap:6px"><button class="pill" data-all="${c.id}" style="min-height:34px;background:#FFF8F5;color:var(--mute)">${showAll[c.id] ? 'Show less' : `Show all ${live.length}`}</button><button class="pill" data-edit style="min-height:34px;background:#FFF8F5;color:var(--mute)">${editNames ? 'Done renaming' : 'Rename lectures'}</button>${sk.length ? `<button class="pill" data-sk="${c.id}" style="min-height:34px;background:#FFF8F5;color:var(--mute)">${showSkip[c.id] ? 'Hide' : 'Show'} ${sk.length} skipped</button>` : ''}</div>
    ${showSkip[c.id] ? `<p class="s" style="margin-top:8px">Skipped for now, not counted in the percentage.</p>${sk.map(x => `<div class="rw" style="padding:6px 0;border-top:1px solid #F3EFEA"><span class="s">#${x.n} ${esc(x.t)}</span><button class="pill" data-unskip="${c.id}|${x.n}" style="background:var(--lilL);color:var(--lilD);min-height:32px">Watch it</button></div>`).join('')}` : ''}</div>`;
}
$('v-study').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const cf = id => S.courses.find(c => c.id === id);
  if (b.dataset.tm) { if (S.timer && S.timer.c === b.dataset.tm) { const m = stopTimer(); toast(m ? `${m} min added` : 'Timer stopped'); } else { if (S.timer) stopTimer(); S.timer = { c: b.dataset.tm, since: Date.now(), k: todayK() }; } save(); return renderStudy(); }
  if (b.dataset.am) { const [c, m] = b.dataset.am.split('|'); addStudy(c, +m); save(); renderStudy(); return; }
  if (b.dataset.lec) { const [c, n] = b.dataset.lec.split('|'), x = cf(c).lectures.find(l => l.n === +n); const was = x.done; x.done = was ? null : todayK(); save(); renderStudy(); if (!was) toast(`#${x.n} done!`, () => { x.done = was; }); return; }
  if (b.dataset.all) { showAll[b.dataset.all] = !showAll[b.dataset.all]; return renderStudy(); }
  if (b.hasAttribute('data-edit')) { editNames = !editNames; return renderStudy(); }
  if (b.dataset.sk) { showSkip[b.dataset.sk] = !showSkip[b.dataset.sk]; return renderStudy(); }
  if (b.dataset.unskip) { const [c, n] = b.dataset.unskip.split('|'), x = cf(c).lectures.find(l => l.n === +n); x.skipped = false; save(); renderStudy(); toast(`#${x.n} is back in the course`, () => { x.skipped = true; }); }
});
$('v-study').addEventListener('change', e => { const i = e.target; if (!i.dataset.rn) return; const [c, n] = i.dataset.rn.split('|'), x = S.courses.find(q => q.id === c).lectures.find(l => l.n === +n); x.t = i.value.trim() || x.t; save(); });
$('v-study').addEventListener('submit', e => { e.preventDefault(); const f = e.target; if (f.id !== 's-add') return; const n = f.n.value.trim(), L = Math.max(1, Math.min(500, parseInt(f.l.value) || 1)), m = Math.max(5, parseInt(f.m.value) || 30); if (!n) return; S.courses.push({ id: uid(), name: n, daily: m, lectures: Array.from({ length: L }, (_, i) => ({ n: i + 1, t: 'Lecture ' + (i + 1), done: null })) }); save(); renderStudy(); toast(n + ' added'); });
setInterval(() => { if (tab === 'study' && S.timer) { const el = Math.floor((Date.now() - S.timer.since) / 1000), x = $('tm-el'); if (x) x.textContent = Math.floor(el / 60) + ':' + pad(el % 60); } }, 1000);
R.study = renderStudy;

// ---------- CYCLE ----------
const SYM = ['Cramps', 'Bloating', 'Cravings', 'Low mood', 'Tired', 'Headache', 'Acne', 'Back pain'];
function cycleStats() {
  const P = [...S.periods].sort((a, b) => a.start < b.start ? -1 : 1), L = [];
  for (let i = 1; i < P.length; i++) L.push(diff(P[i - 1].start, P[i].start));
  const sorted = [...L].sort((a, b) => a - b), med = sorted.length ? sorted[Math.floor(sorted.length / 2)] : 28;
  const mean = L.length ? L.reduce((a, b) => a + b, 0) / L.length : 28, sd = L.length > 1 ? Math.sqrt(L.reduce((a, b) => a + (b - mean) ** 2, 0) / (L.length - 1)) : 3;
  const pl = P.map(p => p.days).sort((a, b) => a - b), plen = pl.length ? pl[Math.floor(pl.length / 2)] : 4;
  return { P, L, len: med, vary: Math.max(2, Math.round(sd)), plen, last: P[P.length - 1] };
}
function onPeriod(k) { return S.periods.some(p => k >= p.start && k < addK(p.start, p.days)); }
function renderCycle() {
  const k = todayK(), st = cycleStats(), last = st.last, d = peek(k) || {};
  const cd = last ? diff(last.start, k) + 1 : null, next = last ? addK(last.start, st.len) : null, nE = next ? addK(next, -st.vary) : null, nL = next ? addK(next, st.vary) : null;
  const on = onPeriod(k), until = next ? diff(k, next) : null;
  const short = x => fmt(x, { day: 'numeric', month: 'short' });
  $('v-cycle').innerHTML = `<div class="hd"><div><p class="s">Private to you</p><h1>Cycle</h1></div></div>
  <div class="cd" style="background:var(--pinkL);text-align:center">${last ? ring(Math.min(1, cd / st.len), 'var(--pink)', '#fff', 'Day ' + cd, 132, 'of about ' + st.len) : ''}
    <p class="t" style="color:var(--pinkT);margin-top:4px;font-size:18px">${on ? `On your period, day ${cd}` : until > 0 ? `Next period in about ${until} days` : until === 0 ? 'Period may start today' : `Period is ${-until} days later than your usual`}</p>
    <p class="s">${last ? `Most likely around ${short(next)}, anywhere from ${short(nE)} to ${short(nL)}` : 'Log your period to see predictions'}</p>
    <div class="rw" style="justify-content:center;margin-top:10px;gap:8px;flex-wrap:wrap">${on ? `<button class="btn sm" data-pe style="background:var(--pink)">Period ended today</button>` : `<button class="btn sm" data-ps style="background:var(--pink)">Period started today</button>`}<button class="btn sm sec" data-spot style="${d.spot ? 'background:var(--pinkM);border-color:var(--pinkM);color:var(--pinkT)' : ''}">${d.spot ? 'Spotting logged' : 'Spotting today'}</button></div></div>
  <div class="cd"><p class="t">How are you feeling today?</p><div style="margin-top:4px">${SYM.map(x => `<button class="chip ${d.sym?.includes(x) ? 'on' : ''}" data-sym="${x}" ${d.sym?.includes(x) ? 'style="background:var(--pink);color:#fff"' : ''}>${x}</button>`).join('')}</div></div>
  <div class="cd"><div class="rw"><p class="t">Your cycles</p><span class="s">typical ${st.len} days · ${st.plen}-day period</span></div>
    <div style="display:flex;align-items:flex-end;gap:5px;height:96px;margin-top:10px">${st.L.map(x => `<div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%"><span style="font-size:11px;color:var(--mute);font-weight:700">${x}</span><i style="display:block;width:100%;height:${x / 46 * 78}%;background:var(--pinkM);border-radius:7px 7px 3px 3px"></i></div>`).join('')}${cd ? `<div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%"><span style="font-size:11px;color:var(--pinkT);font-weight:800">${cd}</span><i style="display:block;width:100%;height:${Math.min(cd, 46) / 46 * 78}%;background:var(--pink);border-radius:7px 7px 3px 3px"></i></div>` : ''}</div>
    <p class="s" style="margin-top:6px">Each bar is one cycle, oldest first. The dark one is now.</p></div>
  <div class="cd"><details><summary class="rw"><p class="t">Period history</p><span class="pill" style="background:var(--pinkL);color:var(--pinkT)">Edit</span></summary>
    ${[...st.P].reverse().map(p => `<div class="rw" style="padding:6px 0;border-top:1px solid #F5EAE5;gap:6px"><input type="date" data-pd="${p.start}" value="${p.start}" aria-label="Start date" style="flex:1.6"><input data-pl="${p.start}" inputmode="numeric" value="${p.days}" aria-label="Days" style="flex:.7"><span class="s">days</span><button data-pdel="${p.start}" aria-label="Delete" style="width:36px;height:36px;display:flex;align-items:center;justify-content:center;color:#C9B3AC">${ICON.x}</button></div>`).join('')}</details></div>
  <div class="cd" style="background:#FFF1EC"><p class="s">Your weight can rise a little in the days before and during your period from water retention. The Progress tab shades your period days so a bump doesn't look like a setback.</p></div>
  <p class="s" style="margin:4px 4px 0">Predictions are estimates from your own past cycles. Don't rely on them to prevent pregnancy.</p>`;
}
$('v-cycle').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const k = todayK();
  if (b.hasAttribute('data-ps')) { const st = cycleStats(), p = { start: k, days: Math.min(st.plen, 7) }; S.periods.push(p); save(); renderCycle(); toast('Period logged. Take it easy today.', () => S.periods.splice(S.periods.indexOf(p), 1)); return; }
  if (b.hasAttribute('data-pe')) { const p = S.periods.find(p => k >= p.start && k < addK(p.start, p.days)); if (p) { p.days = diff(p.start, k) + 1; save(); renderCycle(); toast(`Period lasted ${p.days} days`); } return; }
  if (b.hasAttribute('data-spot')) { const d = day(k); d.spot = !d.spot; save(); renderCycle(); return; }
  if (b.dataset.sym) { const d = day(k); d.sym ||= []; const i = d.sym.indexOf(b.dataset.sym); i < 0 ? d.sym.push(b.dataset.sym) : d.sym.splice(i, 1); save(); renderCycle(); return; }
  if (b.dataset.pdel) { const i = S.periods.findIndex(p => p.start === b.dataset.pdel), [p] = S.periods.splice(i, 1); save(); renderCycle(); toast('Period removed', () => S.periods.splice(i, 0, p)); }
});
$('v-cycle').addEventListener('change', e => {
  const i = e.target, p = S.periods.find(p => p.start === (i.dataset.pd || i.dataset.pl)); if (!p) return;
  if (i.dataset.pd && i.value) p.start = i.value; if (i.dataset.pl) p.days = Math.max(1, Math.min(14, parseInt(i.value) || p.days)); save(); renderCycle();
});
R.cycle = renderCycle;

// ---------- PROGRESS ----------
const RANGES = [['Week', 7, 1], ['Month', 30, 1], ['3 months', 91, 7], ['6 months', 182, 7], ['Year', 364, 28]];
let rng = 0;
function avg(a) { a = a.filter(v => v != null && isFinite(v)); return a.length ? a.reduce((x, y) => x + y, 0) / a.length : null; }
function renderProgress() {
  const [lab, N, B] = RANGES[rng], tk = todayK(), from = addK(tk, -(N - 1)), ks = [...Array(N)].map((_, i) => addK(from, i)), s = S.settings;
  // consistency
  const fs = ks.filter(k => k >= S.start).map(k => { const v = fatScore(k); return k === tk && v !== 1 ? null : v; });
  const fat = avg(fs), fatN = fs.filter(v => v != null).length;
  const sks = ks.filter(k => k >= s.studyStart && (k < tk || metrics(k).study)), sMet = sks.filter(k => metrics(k).study).length;
  const job = sks.length ? sMet / sks.length : null;
  // buckets
  const buckets = []; for (let i = 0; i < N; i += B) buckets.push(ks.slice(i, i + B));
  const blab = (g, i) => B === 1 ? (N === 7 ? fmt(g[0], { weekday: 'narrow' }) : (i % 5 === 0 || i === buckets.length - 1 ? String(parse(g[0]).getDate()) : '')) : B === 7 ? (i % 4 === 0 ? fmt(g[0], { day: 'numeric', month: 'short' }) : '') : (i % 2 === 0 ? fmt(g[0], { month: 'short' }) : '');
  const series = f => buckets.map(g => avg(g.map(f)));
  const sl = series(k => nightOf(k)?.sleep ?? null), slT = s.sleepGoal || 7;
  const kc = series(k => totals(k)?.kcal), pr = series(k => totals(k)?.p), st = series(k => peek(k)?.steps), sm = series(k => k >= s.studyStart && k <= tk ? studyMin(peek(k)) : null);
  const goalNow = stepGoal(tk), tgt = studyTarget();
  const wk = ks.filter(k => peek(k)?.workout).length, weeks = N / 7;
  const W = ks.map(k => ({ k, w: peek(k)?.weight, e: peek(k)?.weightEst })).filter(x => x.w != null);
  const wd = W.length > 1 ? r1(W[W.length - 1].w - W[0].w) : null;
  const lecs = S.courses.reduce((a, c) => a + allLecs(c).filter(x => x.done && x.done !== 'before' && x.done >= from).length, 0);
  const tags = { home: 0, swap: 0, cheat: 0, out: 0 }; ks.forEach(k => items(peek(k)).forEach(i => tags[i.tag] = (tags[i.tag] || 0) + 1));
  const tagN = Object.values(tags).reduce((a, b) => a + b, 0);
  const nK = ks.filter(k => totals(k)?.kcal != null).length, nP = ks.filter(k => totals(k)?.p != null).length, nS = ks.filter(k => peek(k)?.steps != null).length;
  const tile = (l, v, sub, bg, fg) => `<div class="cd" style="margin:0;background:${bg}"><p class="s">${l}</p><p style="margin:0;font-size:28px;font-weight:800;color:${fg};line-height:1.15">${v}</p><p class="s">${sub}</p></div>`;
  const avgK = avg(ks.map(k => totals(k)?.kcal)), avgP = avg(ks.map(k => totals(k)?.p)), avgS = avg(ks.map(k => peek(k)?.steps));
  $('v-progress').innerHTML = `<div class="hd"><div><p class="s">${fmt(from, { day: 'numeric', month: 'short' })} – today</p><h1>Progress</h1></div></div>
  <div style="display:flex;gap:6px;overflow-x:auto;margin:0 -2px 10px;padding:0 2px;scrollbar-width:none">${RANGES.map((r, i) => `<button class="chip ${i === rng ? 'on' : ''}" data-rng="${i}" style="flex:none;margin:0">${r[0]}</button>`).join('')}</div>
  ${(() => { const have = diff(S.start, tk) + 1; return N > have ? `<p class="s" style="margin:-4px 4px 10px">Your journey is ${have} days old, so ${lab.toLowerCase()} shows all of it for now. Longer ranges fill in as you go.</p>` : ''; })()}
  <div class="cd"><div class="rw"><p class="t">Weight</p><span class="s">pink: period days</span></div>${s.goalW ? `<p class="s" style="margin-top:2px">Goal ${s.goalW[0]}–${s.goalW[1]} kg by Dec 2027${W.length ? ` · ${r1(Math.max(0, W[W.length - 1].w - s.goalW[1]))} kg to go` : ''}</p>` : ''}${weightChart(ks, W)}</div>
  <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-bottom:10px">
   ${tile('Fat loss consistency', fat == null ? '–' : r0(fat * 100) + '%', fatN ? `across ${fatN} logged days` : 'nothing logged yet', 'var(--coralL)', '#993C1D')}
   ${tile('Job switch consistency', job == null ? '–' : r0(job * 100) + '%', sks.length ? `study win ${sMet} of ${sks.length} days` : 'starts today', 'var(--lilL)', 'var(--lilD)')}
   ${tile('Weight change', wd == null ? '–' : (wd > 0 ? '+' : wd < 0 ? '−' : '') + Math.abs(wd) + ' kg', W.length ? `${W[0].w} → ${W[W.length - 1].w} kg` : 'no weigh-ins', 'var(--mintL)', 'var(--mintD)')}
   ${tile('Workouts', wk, `goal ${s.wkMin}–${s.wkMax} a week${weeks >= 2 ? ` · ${r1(wk / weeks)} a week` : ''}`, 'var(--mintL)', 'var(--mintD)')}
   ${tile('Calories a day', avgK == null ? '–' : r0(avgK).toLocaleString('en-IN'), `avg of ${nK} days · good ${kLo().toLocaleString('en-IN')}–${kHi().toLocaleString('en-IN')}`, '#fff', 'var(--ink)')}
   ${tile('Protein a day', avgP == null ? '–' : r0(avgP) + ' g', `avg of ${nP} days · good from ${pMin()} g`, '#fff', 'var(--ink)')}
   ${tile('Steps a day', avgS == null ? '–' : r0(avgS).toLocaleString('en-IN'), `avg of ${nS} days · goal ${goalNow.toLocaleString('en-IN')}`, '#fff', 'var(--ink)')}
   ${tile('Lectures done', lecs, `study time ${r1(ks.reduce((a, k) => a + studyMin(peek(k)), 0) / 60)} h`, '#fff', 'var(--ink)')}</div>
  ${chart('Calories', kc, buckets, blab, s.kcal, 'var(--coral)', 'var(--coralL)', v => v >= kLo() && v <= kHi(), 'good ' + kLo().toLocaleString('en-IN') + '–' + kHi().toLocaleString('en-IN'), v => r0(v).toLocaleString('en-IN'))}
  ${chart('Protein', pr, buckets, blab, s.protein, 'var(--lil)', 'var(--lilL)', v => v >= pMin(), 'good from ' + pMin() + ' g · target ' + s.protein, v => r1(v))}
  ${chart('Steps', st, buckets, blab, goalNow, 'var(--mint)', 'var(--mintL)', (v, g) => v >= avg(g.map(stepGoal)), 'goal ' + goalNow.toLocaleString('en-IN'), v => r0(v).toLocaleString('en-IN'))}
  ${chart('Sleep hours', sl, buckets, blab, slT, '#7F77DD', 'var(--lilL)', v => v >= slT, 'goal ' + slT + ' h', v => r1(v))}
  ${bedtimeCard(ks)}
  ${chart('Move breaks', series(k => k <= todayK() && peek(k)?.move ? moved(k) : null), buckets, blab, moveGoal(), 'var(--coral)', 'var(--coralL)', v => v >= moveGoal(), 'goal ' + moveGoal() + ' a day', v => r1(v))}
  ${chart('Study minutes', sm, buckets, blab, sessionMin(), 'var(--lilD)', 'var(--lilL)', v => v >= sessionMin(), 'win from ' + winMin() + ' min', v => r0(v))}
  <div class="cd"><div class="rw"><p class="t">Where your food came from</p><span class="s">${tagN} items</span></div>${(() => { const ms = ks.filter(k => k <= tk), [ok, n] = ms.reduce((a, k) => { const [x, y] = mealsOnPlan(k); return [a[0] + x, a[1] + y]; }, [0, 0]); return n ? `<p style="margin:6px 0 0;font-size:15px"><b>${r0(ok / n * 100)}%</b> of meals on plan · ${ok} of ${n} meals</p>` : ''; })()}
   ${tagN ? `<div style="display:flex;height:16px;border-radius:9px;overflow:hidden;margin:10px 0 6px">${TAGORDER.filter(t => tags[t]).map(t => `<i style="width:${tags[t] / tagN * 100}%;background:${{ home: 'var(--leaf)', swap: 'var(--mint)', cheat: 'var(--pinkM)', out: 'var(--red)' }[t]}"></i>`).join('')}</div><div>${TAGORDER.map(t => `<span class="pill" style="background:${TAGS[t][1]};color:${TAGS[t][2]};margin:3px 4px 0 0">${TAGS[t][0]} ${tags[t]}</span>`).join('')}</div>` : '<p class="empty">No meals logged in this range.</p>'}</div>
  <div class="cd"><div class="rw"><p class="t">Your year</p><span class="s">Day ${diff(S.start, tk) + 1} of ${S.goalDays}</span></div>${heatmap()}<p class="s" style="margin-top:6px">Darker means more of your goals were hit that day.</p></div>`;
}
function bedtimeCard(ks) {
  // a night's bedtime and wake time are stored on the morning date
  const nights = ks.map(k => ({ k, bed: nightOf(k)?.bed, wake: nightOf(k)?.wake, sl: nightOf(k)?.sleep })).filter(x => x.bed);
  const tgt = nightMin(S.settings.sleepBy), toT = m => { m = ((m % 1440) + 1440) % 1440; return fmt12(pad(Math.floor(m / 60)) + ':' + pad(Math.round(m % 60))); };
  if (!nights.length) return `<div class="cd"><div class="rw"><p class="t">Bedtime consistency</p><span class="s">goal by ${fmt12(S.settings.sleepBy)}</span></div><p class="empty">Double-tap the back of your phone when you put it down at night and when you pick it up in the morning. Your bedtimes show up here.</p></div>`;
  const bm = nights.map(x => nightMin(x.bed)), mean = bm.reduce((a, b) => a + b, 0) / bm.length;
  const sd = bm.length > 1 ? Math.sqrt(bm.reduce((a, b) => a + (b - mean) ** 2, 0) / (bm.length - 1)) : 0;
  const onT = nights.filter(x => bedOnTime(x.bed)).length, wk = nights.filter(x => x.wake).map(x => nightMin(x.wake) - 1440);
  const lo = Math.min(tgt - 60, ...bm) - 15, hi = Math.max(tgt + 60, ...bm) + 15, Y = m => (m - lo) / (hi - lo) * 100;
  const n = ks.length, X = k => (ks.indexOf(k) + .5) / n * 100;
  const dots = nights.map(x => { const m = nightMin(x.bed), ok = m <= tgt; return `<i title="${fmt(x.k, { day: 'numeric', month: 'short' })}: ${fmt12(x.bed)}" style="position:absolute;left:${X(x.k)}%;top:${Y(m)}%;width:10px;height:10px;margin:-5px 0 0 -5px;border-radius:50%;background:${ok ? 'var(--lilD)' : 'var(--coral)'}"></i>`; }).join('');
  const steady = sd <= 20 ? 'Very steady' : sd <= 45 ? 'Fairly steady' : 'All over the place';
  return `<div class="cd"><div class="rw"><p class="t">Bedtime consistency</p><span class="s">goal by ${fmt12(S.settings.sleepBy)}</span></div>
   <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-top:10px">
    <div><p class="s">On time</p><p style="margin:0;font-size:22px;font-weight:800;color:var(--lilD)">${onT}/${nights.length}</p></div>
    <div><p class="s">Usual bedtime</p><p style="margin:0;font-size:22px;font-weight:800">${toT(mean)}</p></div>
    <div><p class="s">Varies by</p><p style="margin:0;font-size:22px;font-weight:800">±${r0(sd)} min</p></div></div>
   <div style="position:relative;height:120px;margin:12px 0 4px 44px;border-left:1px solid var(--line)">
    <span style="position:absolute;left:0;right:0;top:${Y(tgt)}%;border-top:2px dashed rgba(58,42,42,.35)"></span>
    ${[lo + 15, tgt, hi - 15].map(m => `<span class="s" style="position:absolute;right:100%;margin-right:6px;top:${Y(m)}%;transform:translateY(-50%);font-size:11px;white-space:nowrap">${toT(m)}</span>`).join('')}${dots}</div>
   <p class="s" style="margin-top:6px">${steady}. Purple dots are on time, coral ones late.${wk.length ? ` You usually wake around ${toT(wk.reduce((a, b) => a + b, 0) / wk.length)}.` : ''}</p></div>`;
}
function chart(title, vals, buckets, blab, target, col, pale, good, note, formatValue = r0) {
  const has = vals.some(v => v != null);
  const mx = Math.max(target * 1.25, ...vals.filter(v => v != null)) || 1;
  return `<div class="cd"><div class="rw"><p class="t">${title}</p><span class="s">${note}</span></div>${has ? `
   <div class="progress-chart-bars" style="gap:${vals.length > 14 ? 2 : 5}px">${vals.map((v, i) => {
     const height = v == null ? 3 : Math.max(4, v / mx * 100);
     const label = v == null ? '–' : formatValue(v);
     const period = buckets[i].length;
     const valueText = v == null ? 'No data' : period > 1 ? `Average (${period} days): ${label}` : label;
     const edge = i < 2 ? ' edge-start' : i >= vals.length - 2 ? ' edge-end' : '';
     return `<div class="progress-chart-bar${edge}" tabindex="0" aria-label="${esc(valueText)}" style="border-radius:${vals.length > 14 ? 3 : 7}px ${vals.length > 14 ? 3 : 7}px 3px 3px;height:${height}%;background:${v == null ? '#F3E4DE' : good(v, buckets[i]) ? col : pale}"><span class="progress-chart-value" role="tooltip">${esc(valueText)}</span></div>`;
   }).join('')}
   <span class="progress-chart-target" style="bottom:${target / mx * 100}%"></span></div>
   <div style="display:flex;gap:${vals.length > 14 ? 2 : 5}px;margin-top:4px">${buckets.map((g, i) => `<span style="flex:1;text-align:center;font-size:11px;color:var(--mute);white-space:nowrap;overflow:visible">${blab(g, i)}</span>`).join('')}</div>` : '<p class="empty">Nothing logged in this range yet.</p>'}</div>`;
}
function weightChart(ks, W) {
  if (W.length < 2) return '<p class="empty">Log your weight on two or more days to see a trend.</p>';
  const ws = W.map(x => x.w), lo = Math.min(...ws) - .4, hi = Math.max(...ws) + .4, n = ks.length - 1 || 1;
  const P = W.map(x => [ks.indexOf(x.k) / n * 300, 10 + (hi - x.w) / (hi - lo) * 120]);
  // smooth curve through every weigh-in (Catmull-Rom turned into Bezier segments)
  let d = `M${P[0][0]},${P[0][1]}`;
  for (let i = 0; i < P.length - 1; i++) {
    const p0 = P[i - 1] || P[i], p1 = P[i], p2 = P[i + 1], p3 = P[i + 2] || p2, t = 6;
    d += ` C${p1[0] + (p2[0] - p0[0]) / t},${p1[1] + (p2[1] - p0[1]) / t} ${p2[0] - (p3[0] - p1[0]) / t},${p2[1] - (p3[1] - p1[1]) / t} ${p2[0]},${p2[1]}`;
  }
  const area = `${d} L${P[P.length - 1][0]},140 L${P[0][0]},140 Z`;
  const shade = ks.filter(k => onPeriod(k)).map(k => `<rect x="${ks.indexOf(k) / n * 300 - 150 / n}" y="0" width="${300 / n}" height="140" fill="var(--pinkL)"/>`).join('');
  const points = W.map((x, i) => {
    const [px, py] = P[i], date = fmt(x.k, { day: 'numeric', month: 'short' });
    const anchor = px < 40 ? 'start' : px > 260 ? 'end' : 'middle';
    return `<button class="weight-point${anchor === 'start' ? ' edge-start' : anchor === 'end' ? ' edge-end' : ''}" type="button" aria-label="${esc(`${x.w} recorded ${fmt(x.k, { day: 'numeric', month: 'long', year: 'numeric' })}`)}" style="left:${px / 300 * 100}%;top:${py}px">
      <span class="weight-guide" style="height:${140 - py}px"></span>
      <span class="weight-dot"></span>
      <span class="weight-hover-label">${esc(x.w)}</span>
      <span class="weight-axis-date" style="top:${152 - py}px">${esc(date)}</span>
    </button>`;
  }).join('');
  const first = W[0], last = W[W.length - 1], ch = r1(last.w - first.w);
  return `<div class="rw" style="margin-top:6px;align-items:baseline"><span><b style="font-size:30px;font-weight:800">${last.w}</b> <span class="s">kg${last.e ? ' (estimate)' : ''}</span></span><span class="pill" style="background:${ch <= 0 ? 'var(--mintL)' : 'var(--coralL)'};color:${ch <= 0 ? 'var(--mintD)' : '#993C1D'}">${ch <= 0 ? '−' : '+'}${Math.abs(ch)} kg</span></div>
   <div style="display:flex;gap:6px;margin-top:6px"><div style="display:flex;flex-direction:column;justify-content:space-between;font-size:11px;color:var(--mute);height:140px;padding:6px 0">${[hi - .4, (hi + lo) / 2, lo + .4].map(v => `<span>${r1(v)}</span>`).join('')}</div>
   <div class="weight-plot"><svg viewBox="0 0 300 164" preserveAspectRatio="none" style="position:absolute;inset:0;width:100%;height:100%;display:block;overflow:visible" aria-label="Weight trend">${shade}<path d="${area}" fill="var(--peach)" opacity=".55"/><path d="${d}" fill="none" stroke="var(--peachD)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>${points}</div></div>
   <div class="rw" style="margin-top:2px"><span class="s">${fmt(first.k, { day: 'numeric', month: 'short' })} · ${first.w} kg</span><span class="s">${fmt(last.k, { day: 'numeric', month: 'short' })}</span></div>`;
}
function dayScore(k) { const c = core(k), parts = [c.food, c.study === 'off' ? null : c.study, c.sleep].filter(v => v != null).map(v => v ? 1 : 0); return parts.length ? avg(parts) : null; }
const scoreCol = v => v == null ? '#F1E6E1' : v >= .85 ? '#D85A30' : v >= .6 ? '#EE8A63' : v >= .35 ? '#F5B49A' : '#FBD9CC';
function heatmap() {
  const tk = todayK(), s0 = parse(S.start), off = (s0.getDay() + 6) % 7, cells = [];
  for (let i = 0; i < off; i++) cells.push('<i style="display:block"></i>');
  for (let i = 0; i < S.goalDays; i++) {
    const k = addK(S.start, i); let c = '#F7EFEB';
    if (k > tk) c = '#FBF5F2'; else c = scoreCol(dayScore(k));
    cells.push(`<i title="${k}" style="display:block;border-radius:2px;background:${c};${k === tk ? 'outline:2px solid var(--ink);outline-offset:-1px' : ''}"></i>`);
  }
  return `<div style="display:grid;grid-template-rows:repeat(7,1fr);grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:2px;margin-top:10px;aspect-ratio:53/8">${cells.join('')}</div>`;
}
$('v-progress').addEventListener('click', e => {
  if (e.target.closest('.progress-chart-bar')) return; // values show only while a bar is being touched
  const weightPoint = e.target.closest('.weight-point');
  if (weightPoint) {
    const wasSelected = weightPoint.classList.contains('selected');
    $('v-progress').querySelectorAll('.weight-point.selected').forEach(x => x.classList.remove('selected'));
    $('v-progress').querySelectorAll('.progress-chart-bar.show-value').forEach(x => x.classList.remove('show-value'));
    if (!wasSelected) weightPoint.classList.add('selected');
    return;
  }
  $('v-progress').querySelectorAll('.progress-chart-bar.show-value').forEach(x => x.classList.remove('show-value'));
  $('v-progress').querySelectorAll('.weight-point.selected').forEach(x => x.classList.remove('selected'));
  const b = e.target.closest('[data-rng]');
  if (b) { rng = +b.dataset.rng; renderProgress(); }
});
// a bar's number shows while your finger is on it and hides when you let go
{ const hideBars = () => $('v-progress').querySelectorAll('.progress-chart-bar.show-value').forEach(x => x.classList.remove('show-value'));
  $('v-progress').addEventListener('pointerdown', e => { const bar = e.target.closest('.progress-chart-bar'); hideBars(); if (bar) bar.classList.add('show-value'); });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) $('v-progress').addEventListener(ev, hideBars);
  window.addEventListener('scroll', hideBars, { passive: true }); }
R.progress = renderProgress;

// ---------- CALENDAR (opens from the calendar button on Today) ----------
let calM = null, calSel = null;
function renderCalendar() {
  const tk = todayK(); if (!calM) calM = tk.slice(0, 7); if (!calSel) calSel = tk;
  const [y, mo] = calM.split('-').map(Number), first = new Date(y, mo - 1, 1), off = (first.getDay() + 6) % 7, nd = new Date(y, mo, 0).getDate();
  let cells = '';
  for (let i = 0; i < off; i++) cells += '<span></span>';
  for (let dn = 1; dn <= nd; dn++) {
    const k = `${y}-${pad(mo)}-${pad(dn)}`, fut = k > tk, pre = k < S.start, v = fut || pre ? null : dayScore(k), bg = fut ? '#FBF5F2' : pre ? '#fff' : scoreCol(v), dark = v != null && v >= .6;
    cells += `<button data-cd="${k}" ${fut ? 'disabled' : ''} style="aspect-ratio:1;border-radius:14px;background:${bg};color:${dark ? '#fff' : fut || pre ? '#CDBAB3' : 'var(--ink)'};font-weight:800;font-size:15px;position:relative;${k === calSel ? 'box-shadow:0 0 0 2.5px var(--ink);' : ''}">${dn}${onPeriod(k) ? '<i style="position:absolute;bottom:5px;left:50%;width:5px;height:5px;margin-left:-2.5px;border-radius:50%;background:var(--pink)"></i>' : ''}</button>`;
  }
  const d = peek(calSel) || {}, m = metrics(calSel), t = m.t, n = diff(S.start, calSel) + 1, sc = dayScore(calSel);
  const row = (l, v, ok) => `<div class="rw" style="padding:7px 0;border-top:1px solid #F5EAE5"><span class="s" style="font-size:14px">${l}</span><span style="font-weight:800">${v}${ok === true ? ' <span style="color:var(--mintD)">✓</span>' : ''}</span></div>`;
  $('v-calendar').innerHTML = `<div class="hd"><div><button class="s" data-back style="font-weight:800;color:var(--peachD)">‹ Back to Today</button><h1>Calendar</h1></div></div>
  <div class="cd"><div class="rw"><button class="ib" data-cm="-1" aria-label="Previous month" style="background:#FFF8F5">${ICON.chevL}</button><p class="t" style="font-size:18px">${first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</p><button class="ib" data-cm="1" aria-label="Next month" style="background:#FFF8F5" ${calM >= tk.slice(0, 7) ? 'disabled style="opacity:.35;background:#FFF8F5"' : ''}>${ICON.chevR}</button></div>
    <div style="display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:5px;margin-top:10px;text-align:center">${'MTWTFSS'.split('').map(x => `<span class="s" style="font-weight:800">${x}</span>`).join('')}${cells}</div>
    <div class="rw" style="margin-top:10px;justify-content:flex-start;gap:6px;flex-wrap:wrap"><span class="s">Less</span>${[null, .2, .4, .7, .9].map(v => `<i style="width:16px;height:16px;border-radius:5px;background:${scoreCol(v)};display:inline-block"></i>`).join('')}<span class="s">More goals hit</span><span class="s" style="margin-left:auto"><i style="display:inline-block;width:7px;height:7px;border-radius:50%;background:var(--pink)"></i> period</span></div></div>
  <div class="cd"><div class="rw"><p class="t">${fmt(calSel, { weekday: 'long', day: 'numeric', month: 'long' })}</p>${calSel >= S.start ? `<span class="pill" style="background:var(--peach);color:var(--peachT)">Day ${n}</span>` : ''}</div>
    ${sc != null ? `<div class="bar" style="margin:8px 0 4px"><i style="width:${r0(sc * 100)}%;background:var(--peachD)"></i></div><p class="s">${r0(sc * 100)}% of that day's goals hit</p>` : '<p class="s" style="margin-top:4px">Nothing logged that day.</p>'}
    ${row('Calories', t ? r0(t.kcal).toLocaleString('en-IN') + ' kcal' : '–', m.cal)}${row('Protein', t && t.p != null ? r0(t.p) + ' g' : '–', m.prot)}${row('Steps', d.steps != null ? d.steps.toLocaleString('en-IN') : '–', m.steps)}
    ${row('Move breaks', peek(calSel)?.move ? moved(calSel) + ' of 18' : '–', moved(calSel) >= moveGoal(calSel) || undefined)}${row('Food', m.food === null ? '–' : m.food === 'cheat' ? 'Home + planned cheat' : m.food ? 'All on plan' : 'Off plan', !!m.food)}${row('Weight', d.weight != null ? d.weight + ' kg' : '–')}${row('Workout', d.workout ? 'Done' : '–', d.workout || undefined)}
    ${row('Study', calSel >= S.settings.studyStart ? studyMin(d) + ' min' : '–', m.study || undefined)}${(nt => row('Sleep that night', nt?.bed ? fmt12(nt.bed) + (nt.wake ? ' – ' + fmt12(nt.wake) : '') + (nt.sleep != null ? ' · ' + nt.sleep + ' h' : '') : nt?.sleep != null ? nt.sleep + ' h' : '–', nt?.sleep != null ? nt.sleep >= slGoal() || undefined : undefined))(nightOf(calSel))}
    <button class="btn sm sec" data-openfood style="margin-top:10px">Open this day in Food</button></div>`;
}
$('v-calendar').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.hasAttribute('data-back')) return go('today');
  if (b.dataset.cm) { const [y, m] = calM.split('-').map(Number), d = new Date(y, m - 1 + +b.dataset.cm, 1); calM = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; return renderCalendar(); }
  if (b.dataset.cd) { calSel = b.dataset.cd; return renderCalendar(); }
  if (b.hasAttribute('data-openfood')) { foodDate = calSel; addMeal = null; go('food'); }
});
R.calendar = renderCalendar;

// ---------- WORKOUT LOG (home plan, stage 1) ----------
const EXP = {
  'Goblet squat': ['Quads', 'Glutes'], 'Heel-elevated goblet squat': ['Quads'], 'Pause goblet squat': ['Quads', 'Glutes'], 'DB front squat': ['Quads', 'Core'],
  'DB hip thrust': ['Glutes', 'Hamstrings'], 'DB Romanian deadlift': ['Hamstrings', 'Glutes', 'Lower back'], 'Single-leg hip thrust': ['Glutes', 'Hamstrings'], 'Single-leg DB RDL': ['Hamstrings', 'Glutes'],
  'Push-up on a counter': ['Chest', 'Triceps'], 'DB floor press': ['Chest', 'Triceps'], 'Incline push-up': ['Chest', 'Triceps'], 'Seated DB shoulder press': ['Shoulders', 'Triceps'], 'Push-up': ['Chest', 'Triceps', 'Core'],
  '1-arm DB row': ['Back', 'Biceps'], 'DB bent-over row': ['Back', 'Biceps'], 'DB pullover': ['Back', 'Chest'], 'Slow-lower DB row': ['Back', 'Biceps'],
  'Split squat': ['Quads', 'Glutes'], 'DB step-up': ['Quads', 'Glutes'], 'Reverse lunge': ['Glutes', 'Quads'], 'DB Bulgarian split squat': ['Quads', 'Glutes'],
  'Dead bug': ['Core'], 'Reverse crunch': ['Core'], 'DB weighted crunch': ['Core'], 'DB suitcase carry': ['Core', 'Grip'], 'Plank': ['Core']
};
const SWAP = { squat: ['Goblet squat', 'Heel-elevated goblet squat', 'Pause goblet squat', 'DB front squat'], bend: ['DB hip thrust', 'DB Romanian deadlift', 'Single-leg hip thrust', 'Single-leg DB RDL'], leg: ['Split squat', 'DB step-up', 'Reverse lunge', 'DB Bulgarian split squat'], push: ['Push-up on a counter', 'Incline push-up', 'DB floor press', 'Seated DB shoulder press', 'Push-up'], pull: ['1-arm DB row', 'DB bent-over row', 'DB pullover', 'Slow-lower DB row'], core: ['Dead bug', 'Reverse crunch', 'DB weighted crunch', 'DB suitcase carry', 'Plank'] };
const TIMED = new Set(['Plank', 'DB suitcase carry']), BODYW = new Set(['Push-up on a counter', 'Incline push-up', 'Push-up', 'Dead bug', 'Reverse crunch', 'Plank']);
const PLANS = [
  { id: 'A', name: 'Day 1', day: 'Thu', ex: [['Goblet squat', 'squat'], ['DB hip thrust', 'bend'], ['Split squat', 'leg'], ['Push-up on a counter', 'push'], ['1-arm DB row', 'pull'], ['Dead bug', 'core']] },
  { id: 'B', name: 'Day 2', day: 'Sun', ex: [['Heel-elevated goblet squat', 'squat'], ['DB Romanian deadlift', 'bend'], ['Reverse lunge', 'leg'], ['Seated DB shoulder press', 'push'], ['DB pullover', 'pull'], ['Plank', 'core']] }];
const wkGoalTxt = (k = todayK()) => { const lo = wkMinFor(k), hi = Math.max(lo, S.settings.wkMax - (lo < S.settings.wkMin ? 1 : 0)); return lo === hi ? String(lo) : `${lo}–${hi}`; };
function wkPlanCheck() { if (!S.settings.wkPlan1) { S.settings.wkMin = 2; S.settings.wkMax = 2; S.settings.wkPlan1 = 1; } }
function activeW() { const a = S.activeW; if (!a) return null; const s = (peek(a.k)?.wlog || []).find(x => x.id === a.id); return s && !s.end ? { k: a.k, s } : null; }
function wSessions() { const out = []; for (const [k, d] of Object.entries(S.days)) for (const s of (d.wlog || [])) if (s.end) out.push({ k, s }); return out.sort((a, b) => a.s.start - b.s.start); }
const doneSets = e => e.sets.filter(t => t.done);
const setsDone = s => s.ex.reduce((a, e) => a + doneSets(e).length, 0);
const volume = s => s.ex.reduce((a, e) => a + doneSets(e).reduce((b, t) => b + (TIMED.has(e.n) ? 0 : (t.kg || 0) * (t.r || 0)), 0), 0);
function syncWorkout(k) { const d = day(k); d.workout = (d.wlog || []).some(s => s.end && setsDone(s) > 0); }
function lastFor(n) { const all = wSessions(); for (let i = all.length - 1; i >= 0; i--) { const e = all[i].s.ex.find(x => x.n === n && doneSets(x).length); if (e) return doneSets(e); } return null; }
const setTxt = (n, t) => TIMED.has(n) ? `${t.r || 0}s${t.kg ? ' · ' + t.kg + ' kg' : ''}` : `${t.r || 0}${t.kg ? ' × ' + t.kg + ' kg' : ''}`;
const fmtDur = m => m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
let wOpen = null;
function nextPlan() { const all = wSessions(); return all.length && all[all.length - 1].s.plan === 'A' ? 'B' : 'A'; }
function renderWorkout() {
  const tk = todayK(), A = activeW(), all = wSessions(), ws = weekStart(tk), wn = workoutsWeek(tk), s = S.settings;
  const dots = 'MTWTFSS'.split('').map((l, i) => { const kk = addK(ws, i), y = !!peek(kk)?.workout; return `<div style="text-align:center"><span style="width:34px;height:34px;margin:0 auto;border-radius:50%;display:flex;align-items:center;justify-content:center;${y ? 'background:var(--mint);color:#fff' : 'background:#fff;color:#9FE1CB'};${kk === tk ? 'box-shadow:inset 0 0 0 2px var(--mintD)' : ''}">${y ? ICON.check : ICON.dumb}</span><span class="s" style="font-size:12px;font-weight:700;color:var(--mintT)">${l}</span></div>`; }).join('');
  let h = `<div class="hd"><div><button class="s" data-back style="font-weight:800;color:var(--peachD)">‹ Back to Today</button><h1>Workouts</h1></div></div>
  <div class="cd" style="background:var(--mintL)"><div class="rw"><p class="t" style="color:var(--mintT)">This week</p><span class="pill" style="background:#fff;color:var(--mintD)">${wn} / ${wkGoalTxt()}</span></div><div style="display:grid;grid-template-columns:repeat(7,minmax(0,1fr));margin-top:8px">${dots}</div>
   <p class="s" style="margin-top:6px;color:var(--mintD)">${wn >= wkMinFor(tk) ? 'Weekly goal done. Strong week!' : `${wkMinFor(tk) - wn} to go. Home plan: Day 1 on Thursday, Day 2 on Sunday, 8 am.`}</p></div>`;
  if (A) {
    const S2 = A.s, el = Math.floor((Date.now() - S2.start) / 1000);
    h += `<div class="cd" style="background:var(--peach)"><div class="rw"><div><p class="s" style="color:#993C1D">In progress</p><p class="t" style="font-size:20px;color:var(--peachT)">${esc(S2.name)} · full body</p></div><span style="font-size:26px;font-weight:800;color:var(--peachT)" id="w-el">${Math.floor(el / 60)}:${pad(el % 60)}</span></div>
      <p class="s" style="margin-top:4px;color:#993C1D">2–3 sets of 8–10 · stop with 2–3 reps left · rest 1–2 min</p></div>`;
    h += S2.ex.map((e, i) => { const last = lastFor(e.n), tm = TIMED.has(e.n), bw = BODYW.has(e.n);
      return `<div class="cd"><div class="rw" style="align-items:flex-start"><div style="flex:1"><p style="margin:0;font-size:12px;font-weight:800;color:var(--mute)">${i + 1} · ${(EXP[e.n] || []).join(', ')}</p>
        <select data-wswap="${i}" aria-label="Swap exercise" style="min-height:40px;padding:6px 10px;font-weight:800;margin-top:4px">${(SWAP[e.p] || [e.n]).concat(SWAP[e.p]?.includes(e.n) ? [] : [e.n]).map(n => `<option ${n === e.n ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>
        <p class="s" style="margin-top:4px">${last ? 'Last time: ' + last.map(t => setTxt(e.n, t)).join(', ') : tm ? 'Target 2–3 holds of 20–40 s' : 'Target 2–3 × 8–10'}</p></div></div>
        <div style="display:grid;grid-template-columns:26px minmax(0,1fr) minmax(0,1fr) 40px 28px;gap:6px;align-items:center;margin-top:8px"><span></span><span class="s" style="font-size:12px">${tm ? 'Seconds' : 'Reps'}</span><span class="s" style="font-size:12px">${bw ? 'Extra kg' : 'kg'}</span><span></span><span></span>
        ${e.sets.map((t, j) => `<b style="text-align:center;color:var(--mute)">${j + 1}</b><input data-wset="${i}|${j}|r" inputmode="numeric" value="${t.r ?? ''}" placeholder="${last?.[j]?.r ?? (tm ? 30 : 10)}" aria-label="Set ${j + 1} ${tm ? 'seconds' : 'reps'}" style="min-height:40px;padding:6px 10px"><input data-wset="${i}|${j}|kg" inputmode="decimal" value="${t.kg ?? ''}" placeholder="${last?.[j]?.kg ?? (bw ? '–' : 'kg')}" aria-label="Set ${j + 1} weight" style="min-height:40px;padding:6px 10px"><button class="tick ${t.done ? 'on' : ''}" data-wdone="${i}|${j}" aria-label="Set ${j + 1} ${t.done ? 'done' : 'not done'}" style="width:40px;height:40px;${t.done ? 'background:var(--mint);border-color:var(--mint)' : ''}">${t.done ? ICON.check : ''}</button><button data-wdel="${i}|${j}" aria-label="Remove set ${j + 1}" style="color:#C9B3AC;display:flex;justify-content:center">${ICON.x}</button>`).join('')}</div>
        <button class="pill" data-wadd="${i}" style="margin-top:8px;min-height:36px;padding:0 14px;border:1.5px dashed #E4C9C1;color:#B69A92">+ Add set</button></div>`; }).join('');
    h += `<div class="cd"><p class="s">${setsDone(S2)} sets ticked so far</p><div class="rw" style="margin-top:8px;gap:8px"><button class="btn" data-wfinish style="flex:1;background:var(--mintD)">Finish workout</button><button class="btn sec" data-wcancel>Discard</button></div></div>`;
  } else {
    const nx = nextPlan();
    h += PLANS.map(p => `<div class="cd"><div class="rw"><div><p class="t" style="font-size:18px">${p.name} · full body</p><p class="s">Usually ${p.day === 'Thu' ? 'Thursday' : 'Sunday'} morning · 30–45 min</p></div>${p.id === nx ? '<span class="pill" style="background:var(--peach);color:var(--peachT)">Up next</span>' : ''}</div>
      ${p.ex.map(([n], i) => `<div class="rw" style="padding:7px 0;border-top:1px solid #F5EAE5"><span style="font-weight:700">${i + 1}. ${esc(n)}</span><span class="s" style="font-size:12px;text-align:right">${(EXP[n] || []).slice(0, 2).join(', ')}</span></div>`).join('')}
      <button class="btn" data-wstart="${p.id}" style="width:100%;margin-top:8px;${p.id === nx ? '' : 'background:#fff;color:var(--peachD);border:1.5px solid var(--peach)'}">Start ${p.name}</button></div>`).join('');
  }
  h += wProgress(all);
  h += `<div class="cd"><div class="rw"><p class="t">History</p><span class="s">${all.length} workout${all.length === 1 ? '' : 's'}</span></div>${all.length ? [...all].reverse().map(({ k, s: w }) => `<div style="border-top:1px solid #F5EAE5;padding:8px 0"><button data-wopen="${w.id}" class="rw" style="width:100%;text-align:left"><span><b>${esc(w.name)}</b> <span class="s">${fmt(k)}</span></span><span class="s">${fmtDur(w.mins || 0)} · ${setsDone(w)} sets${volume(w) ? ' · ' + r0(volume(w)).toLocaleString('en-IN') + ' kg' : ''}</span></button>
    ${wOpen === w.id ? `<div style="margin-top:6px">${w.ex.filter(e => doneSets(e).length).map(e => `<p class="s" style="margin:3px 0"><b style="color:var(--ink)">${esc(e.n)}</b> · ${doneSets(e).map(t => setTxt(e.n, t)).join(', ')}</p>`).join('')}
      <div class="rw" style="margin-top:6px;justify-content:flex-start;gap:6px;flex-wrap:nowrap"><label class="s" style="display:flex;align-items:center;gap:6px">Minutes<input data-wmins="${k}|${w.id}" inputmode="numeric" value="${w.mins || 0}" style="width:80px;min-height:36px;padding:4px 8px"></label><button class="btn sm sec" data-wrm="${k}|${w.id}" style="margin-left:auto;color:var(--redT)">Delete</button></div></div>` : ''}</div>`).join('') : '<p class="empty">Your finished workouts show up here.</p>'}</div>`;
  $('v-workout').innerHTML = h;
}
function wProgress(all) {
  if (!all.length) return `<div class="cd"><p class="t">Progress</p><p class="empty">Finish your first workout to see body parts trained, time taken and your strength going up.</p></div>`;
  const tk = todayK(), from = addK(tk, -29), recent = all.filter(x => x.k >= from), parts = {};
  for (const { s } of recent) for (const e of s.ex) if (doneSets(e).length) for (const p of (EXP[e.n] || [])) parts[p] = (parts[p] || 0) + doneSets(e).length;
  const pmax = Math.max(1, ...Object.values(parts)), mins = all.map(x => x.s.mins || 0);
  const weeks = [...Array(8)].map((_, i) => { const ws = addK(weekStart(tk), -7 * (7 - i)); let n = 0; for (let j = 0; j < 7; j++) if (peek(addK(ws, j))?.workout) n++; return { ws, n }; });
  const names = [...new Set(all.flatMap(x => x.s.ex.filter(e => doneSets(e).length).map(e => e.n)))];
  const best = n => { let b = null; const hist = []; for (const { k, s } of all) { const e = s.ex.find(x => x.n === n); if (!e || !doneSets(e).length) continue; const top = doneSets(e).reduce((a, t) => (TIMED.has(n) ? (t.r || 0) > (a.r || 0) : ((t.kg || 0) > (a.kg || 0) || ((t.kg || 0) === (a.kg || 0) && (t.r || 0) > (a.r || 0)))) ? t : a, doneSets(e)[0]); hist.push(TIMED.has(n) || !top.kg ? top.r || 0 : top.kg); b = top; } return { b, hist: hist.slice(-8) }; };
  return `<div class="cd"><p class="t">Progress</p>
   <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-top:8px">
    <div><p class="s">Workouts</p><p style="margin:0;font-size:24px;font-weight:800">${all.length}</p></div>
    <div><p class="s">Usual time</p><p style="margin:0;font-size:24px;font-weight:800">${r0(mins.reduce((a, b) => a + b, 0) / mins.length)} min</p></div>
    <div><p class="s">Last 30 days</p><p style="margin:0;font-size:24px;font-weight:800">${recent.length}</p></div></div>
   <p class="s" style="margin-top:12px;font-weight:800">Workouts a week, goal ${wkGoalTxt()}</p>
   <div style="display:flex;align-items:flex-end;gap:5px;height:60px;margin-top:6px;position:relative">${weeks.map(w => `<i style="flex:1;display:block;border-radius:6px 6px 3px 3px;height:${w.n ? Math.max(10, w.n / 3 * 100) : 4}%;background:${w.n >= wkMinFor(w.ws) ? 'var(--mint)' : w.n ? 'var(--mintL)' : '#F3E4DE'}"></i>`).join('')}<span style="position:absolute;left:0;right:0;bottom:${S.settings.wkMin / 3 * 100}%;border-top:2px dashed rgba(58,42,42,.35)"></span></div>
   <div style="display:flex;gap:5px;margin-top:3px">${weeks.map(w => `<span style="flex:1;text-align:center;font-size:11px;color:var(--mute)">${parse(w.ws).getDate()}</span>`).join('')}</div>
   <p class="s" style="margin-top:12px;font-weight:800">Body parts trained, sets in the last 30 days</p>
   ${Object.entries(parts).sort((a, b) => b[1] - a[1]).map(([p, n]) => `<div style="display:grid;grid-template-columns:90px minmax(0,1fr) 28px;gap:8px;align-items:center;margin-top:6px;font-size:14px"><span>${p}</span><div class="bar"><i style="width:${n / pmax * 100}%;background:var(--coral)"></i></div><b style="text-align:right">${n}</b></div>`).join('') || '<p class="empty">No sets in the last 30 days.</p>'}
   <p class="s" style="margin-top:12px;font-weight:800">Best set per exercise</p>
   ${names.map(n => { const { b, hist } = best(n), mx = Math.max(1, ...hist); return `<div class="rw" style="padding:7px 0;border-top:1px solid #F5EAE5"><span style="flex:1;font-weight:700;font-size:14px">${esc(n)}</span><span style="display:flex;align-items:flex-end;gap:2px;height:22px;width:60px">${hist.map((v, i) => `<i style="flex:1;display:block;height:${Math.max(15, v / mx * 100)}%;border-radius:2px;background:${i === hist.length - 1 ? 'var(--peachD)' : 'var(--peach)'}"></i>`).join('')}</span><b style="font-size:14px;min-width:84px;text-align:right">${b ? setTxt(n, b) : '–'}</b></div>`; }).join('')}</div>`;
}
$('v-workout').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const A = activeW();
  if (b.hasAttribute('data-back')) return go('today');
  if (b.dataset.wstart) {
    const p = PLANS.find(x => x.id === b.dataset.wstart), k = todayK(), w = { id: uid(), plan: p.id, name: p.name, start: Date.now(), end: null, ex: p.ex.map(([n, pt]) => { const last = lastFor(n); return { n, p: pt, sets: (last || [{}, {}]).map(t => ({ r: null, kg: t.kg ?? null, done: false })) }; }) };
    (day(k).wlog ||= []).push(w); S.activeW = { k, id: w.id }; save(); renderWorkout(); window.scrollTo(0, 0); toast(`${p.name} started. You've got this!`); return;
  }
  if (!A && !b.dataset.wopen && !b.dataset.wrm) return;
  if (b.dataset.wdone) { const [i, j] = b.dataset.wdone.split('|').map(Number), e = A.s.ex[i], t = e.sets[j]; if (!t.done && t.r == null) { const ph = document.querySelector(`[data-wset="${i}|${j}|r"]`)?.placeholder; t.r = num(ph); } t.done = !t.done; save(); return renderWorkout(); }
  if (b.dataset.wadd) { const e = A.s.ex[+b.dataset.wadd], l = e.sets[e.sets.length - 1] || {}; e.sets.push({ r: l.r ?? null, kg: l.kg ?? null, done: false }); save(); return renderWorkout(); }
  if (b.dataset.wdel) { const [i, j] = b.dataset.wdel.split('|').map(Number); A.s.ex[i].sets.splice(j, 1); save(); return renderWorkout(); }
  if (b.hasAttribute('data-wfinish')) { if (!setsDone(A.s)) { toast('Tick at least one set before finishing'); return; } A.s.end = Date.now(); A.s.mins = Math.max(1, Math.round((A.s.end - A.s.start) / 60000)); S.activeW = null; syncWorkout(A.k); save(); renderWorkout(); toast(`Workout logged: ${setsDone(A.s)} sets in ${fmtDur(A.s.mins)}. Proud of you!`); return; }
  if (b.hasAttribute('data-wcancel')) { const d = day(A.k), i = d.wlog.findIndex(x => x.id === A.s.id); if (b.dataset.sure) { d.wlog.splice(i, 1); S.activeW = null; save(); renderWorkout(); toast('Workout discarded'); } else { b.dataset.sure = 1; b.textContent = 'Tap again to discard'; } return; }
  if (b.dataset.wopen) { wOpen = wOpen === b.dataset.wopen ? null : b.dataset.wopen; return renderWorkout(); }
  if (b.dataset.wrm) { const [k, id] = b.dataset.wrm.split('|'), d = day(k), i = d.wlog.findIndex(x => x.id === id), [w] = d.wlog.splice(i, 1); syncWorkout(k); save(); renderWorkout(); toast('Workout deleted', () => { d.wlog.splice(i, 0, w); syncWorkout(k); }); }
});
$('v-workout').addEventListener('change', e => {
  const i = e.target, A = activeW();
  if (i.dataset.wset && A) { const [x, j, f] = i.dataset.wset.split('|'), v = num(i.value); A.s.ex[+x].sets[+j][f] = v == null ? null : (f === 'r' ? r0(v) : r1(v)); save(); return; }
  if (i.dataset.wswap && A) { const e = A.s.ex[+i.dataset.wswap], last = lastFor(i.value); e.n = i.value; e.sets = (last || [{}, {}]).map(t => ({ r: null, kg: t.kg ?? null, done: false })); save(); return renderWorkout(); }
  if (i.dataset.wmins) { const [k, id] = i.dataset.wmins.split('|'), w = day(k).wlog.find(x => x.id === id), v = num(i.value); if (w && v > 0) { w.mins = r0(v); save(); toast('Time updated'); } }
});
setInterval(() => { if (tab === 'workout' && S.activeW) { const A = activeW(), x = $('w-el'); if (A && x) { const el = Math.floor((Date.now() - A.s.start) / 1000); x.textContent = `${Math.floor(el / 60)}:${pad(el % 60)}`; } } }, 1000);
R.workout = renderWorkout;

// ---------- POINTS, REWARDS, WEEKLY REPORT, PERIOD MODE ----------
const RW = () => (S.rewards ||= { spent: [], freezes: 0, frozen: {}, cheatBonus: {} });
const cheatAllow = ws => S.settings.cheatPerWeek + (S.rewards?.cheatBonus?.[ws] || 0);
const stepEff = k => onPeriod(k) ? Math.round(stepGoal(k) * .6 / 100) * 100 : stepGoal(k);
const periodWeek = k => { const ws = weekStart(k); for (let i = 0; i < 7; i++) if (onPeriod(addK(ws, i))) return true; return false; };
const wkMinFor = k => periodWeek(k) ? Math.max(1, S.settings.wkMin - 1) : S.settings.wkMin;
const SHOP = [
  { id: 'cheat', name: 'Extra cheat meal', sub: 'One more planned cheat meal this week', cost: 200 },
  { id: 'dessert', name: 'Dessert treat', sub: 'One dessert this week that stays on plan. On the Food tab, tag it Dessert treat', cost: 100 },
  { id: 'freeze', name: 'Streak freeze', sub: 'Saves your streak on a day you log nothing. Used by itself, hold up to 3', cost: 120 }];
const LEVELS = [[0, 'Starter'], [300, 'Getting going'], [800, 'Steady'], [1500, 'Consistent'], [2500, 'Unstoppable'], [4000, 'Legend']];
function dayPoints(k) {
  if (k < S.start || k > todayK()) return { total: 0, items: [] };
  const m = metrics(k), d = peek(k) || {}, it = [], add = (l, p, ok) => { if (ok) it.push([l, p]); };
  add('Calories in range', 10, m.cal); add('Protein goal', 10, m.prot); add('Steps goal', 10, m.steps); add('Home food on plan', 10, !!m.food);
  add('Weigh-in', 5, d.weight != null && !d.weightEst);
  if (k >= S.settings.studyStart) add(`Study session (${winMin()} min)`, 8, studyWin(peek(k)));
  if (k >= S.settings.studyStart) for (const c of S.courses) add(`${c.name} hour`, 8, (d.study?.[c.id] || 0) >= c.daily);
  const lec = S.courses.reduce((a, c) => a + allLecs(c).filter(x => x.done === k).length, 0); if (lec) it.push([`Lecture${lec > 1 ? 's' : ''} done ×${lec}`, 5 * lec]);
  add('Workout logged', 30, d.workout); add('Move breaks goal', 10, d.move && moveGoal(k) > 0 && moved(k) >= moveGoal(k));
  const nt = nightOf(k); add('In bed on time', 10, nt?.bed && bedOnTime(nt.bed)); add('Slept 7 h or more', 5, nt?.sleep != null && nt.sleep >= slGoal());
  if (k >= RSTART()) { add('Morning walk', 5, d.todo?.walkam); add('Dinner walk', 5, d.todo?.walkpm); add('Day win bonus', 25, dayWin(k) === true); }
  else if (m.cal && m.prot && m.steps && m.food && (k < S.settings.studyStart || m.study) && (!d.move || moved(k) >= moveGoal(k))) it.push(['Perfect day bonus', 25]);
  return { total: it.reduce((a, x) => a + x[1], 0), items: it };
}
function pointsAll() { let earned = 0; for (let k = S.start; k <= todayK(); k = addK(k, 1)) earned += dayPoints(k).total; const spent = (S.rewards?.spent || []).reduce((a, x) => a + x.cost, 0); return { earned, spent, bal: earned - spent }; }
const levelOf = e => { let i = 0; while (i < LEVELS.length - 1 && e >= LEVELS[i + 1][0]) i++; return { i, name: LEVELS[i][1], from: LEVELS[i][0], to: LEVELS[i + 1]?.[0] ?? null }; };
function applyFreezes() { // a missed day right after a streak is covered automatically if a freeze is saved
  const r = S.rewards; if (!r || !r.freezes) return; const gap = []; let k = addK(todayK(), -1);
  while (k >= S.start && !kept(k) && gap.length < 7) { gap.push(k); k = addK(k, -1); }
  if (!gap.length || k < S.start || !kept(k) || gap.length > r.freezes) return;
  for (const g of gap) r.frozen[g] = 1; r.freezes -= gap.length; save(); setTimeout(() => toast(`A streak freeze saved your streak${gap.length > 1 ? ` (${gap.length} days)` : ''}`), 400);
}
function weekReport(ws) {
  const tk = todayK(), days = [...Array(7)].map((_, i) => addK(ws, i)).filter(k => k < tk && k >= S.start); // today is still in progress
  const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
  const T = days.map(totals).filter(t => t && t.kcal), kc = mean(T.map(t => t.kcal)), pr = mean(T.filter(t => t.p != null).map(t => t.p));
  const st = mean(days.map(k => peek(k)?.steps).filter(v => v != null));
  const plan = days.filter(k => k < RSTART() ? k >= S.settings.studyStart : !!topicOf(k)), sDone = days.filter(k => studyWin(peek(k))).length;
  const wn = days.filter(k => peek(k)?.workout).length, wins = days.filter(k => dayWin(k) === true).length;
  const wAvg = from => mean([...Array(7)].map((_, i) => peek(addK(from, i))).filter(d => d && d.weight != null && !d.weightEst).map(d => d.weight));
  const w = wAvg(ws), w0 = wAvg(addK(ws, -7));
  const pts = days.map(k => [k, dayPoints(k).total]), best = pts.reduce((a, b) => b[1] > a[1] ? b : a, [null, -1]);
  return { days, kc, pr, st, plan: plan.length, sDone, wn, wins, w, w0, best, pts: pts.reduce((a, b) => a + b[1], 0), done: addK(ws, 6) < tk };
}
function reportCard(ws, nav) {
  const R = weekReport(ws), s = S.settings, n = R.days.length;
  const tile = (l, v, sub, ok) => `<div style="background:${ok ? 'var(--mintL)' : '#FFF8F5'};border-radius:12px;padding:8px 10px"><p style="margin:0;font-size:12px;font-weight:700;color:${ok ? 'var(--mintD)' : 'var(--mute)'}">${l}</p><p style="margin:0;font-size:18px;font-weight:800;color:${ok ? 'var(--mintT)' : 'var(--ink)'}">${v}</p><p style="margin:0;font-size:11px;color:var(--mute)">${sub}</p></div>`;
  const dw = R.w != null && R.w0 != null ? r1(R.w - R.w0) : null;
  return `<div class="cd"><div class="rw"><div><p class="t">Your week in numbers</p><p class="s">${fmt(ws, { day: 'numeric', month: 'short' })} – ${fmt(addK(ws, 6), { day: 'numeric', month: 'short' })}${R.done ? '' : ` · first ${n} day${n === 1 ? '' : 's'}`}</p></div>
    ${nav ? `<div class="rw" style="gap:6px"><button class="ib" data-wr="-7" aria-label="Previous week" style="width:36px;height:36px;background:#FFF8F5">${ICON.chevL}</button><button class="ib" data-wr="7" aria-label="Next week" style="width:36px;height:36px;background:#FFF8F5" ${R.done ? '' : 'disabled'}>${ICON.chevR}</button></div>` : ''}</div>
    ${n ? `<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;margin-top:10px">
      ${tile('Day wins', `${R.wins} of ${n}`, 'food + study + sleep', R.wins >= Math.ceil(n * .6))}
      ${tile('Calories a day', R.kc == null ? '–' : r0(R.kc).toLocaleString('en-IN'), `avg · good ${kLo()}–${kHi()}`, R.kc != null && R.kc >= kLo() && R.kc <= kHi())}
      ${tile('Protein a day', R.pr == null ? '–' : r0(R.pr) + ' g', `avg · good from ${pMin()} g`, R.pr != null && R.pr >= pMin())}
      ${tile('Steps a day', R.st == null ? '–' : r0(R.st).toLocaleString('en-IN'), `avg · goal ${stepGoal(ws).toLocaleString('en-IN')}`, R.st != null && R.st >= stepGoal(ws))}
      ${tile('Study days', `${R.sDone} of ${R.plan}`, '25 min or more', R.plan && R.sDone >= R.plan * .6)}
      ${tile('Workouts', `${R.wn} of ${s.wkMin}`, 'Thu and Sun', R.wn >= s.wkMin)}
      ${tile('Weight, weekly avg', R.w == null ? '–' : r1(R.w) + ' kg', dw == null ? 'needs a weigh-in each week' : `${dw > 0 ? '+' : dw < 0 ? '−' : '±'}${Math.abs(dw)} kg vs last week`, dw != null && dw <= 0)}
    </div>` : '<p class="s" style="margin-top:8px">Nothing to show yet this week.</p>'}
    <p class="s" style="margin-top:10px">${R.pts} points this week${R.best[0] && R.best[1] > 0 ? ` · best day ${fmt(R.best[0], { weekday: 'long' })} (${R.best[1]})` : ''}. Averages, not grades: one off day doesn't undo a good week.</p></div>`;
}
let repWs = null;
function renderGameCards() {
  const tk = todayK(), P = pointsAll(), L = levelOf(P.earned), today = dayPoints(tk), r = S.rewards || {};
  $('t-period').innerHTML = onPeriod(tk) ? `<div class="cd" style="background:var(--pinkL)"><p class="t" style="color:var(--pinkT)">Period mode, take it easy</p><p class="s" style="color:#993556;margin-top:2px">Easier goals today: ${stepEff(tk).toLocaleString('en-IN')} steps, ${moveGoal(tk) || 'no'} move breaks, ${wkMinFor(tk)} workout${wkMinFor(tk) > 1 ? 's' : ''} this week. Points count the same.</p></div>` : '';
  $('t-pts').innerHTML = `<button class="cd" data-open-rw style="display:block;width:100%;text-align:left;background:var(--lilL)"><div class="rw"><div><p class="s" style="color:var(--lilD)">Level ${L.i + 1} · ${L.name}</p><p style="margin:0;font-size:28px;font-weight:800;color:var(--lilT);line-height:1.1">${P.bal.toLocaleString('en-IN')} <span style="font-size:15px">points</span></p></div><span class="pill" style="background:#fff;color:var(--lilD)">+${today.total} today</span></div>
    <div class="bar" style="background:#fff;margin-top:8px"><i style="width:${L.to ? (P.earned - L.from) / (L.to - L.from) * 100 : 100}%;background:var(--lilD)"></i></div><p class="s" style="margin-top:4px;color:var(--lilD)">${L.to ? `${(L.to - P.earned).toLocaleString('en-IN')} to ${LEVELS[L.i + 1][1]}` : 'Top level reached'} ${r.freezes && tk < RSTART() ? ` · ${r.freezes} freeze${r.freezes === 1 ? '' : 's'}` : ''} · tap for rewards</p></button>`;
  const dow = parse(tk).getDay();
  $('t-coach').innerHTML = coachCard();
  $('t-report').innerHTML = dow === 0 ? reportCard(weekStart(tk), false) : dow === 1 ? reportCard(addK(weekStart(tk), -7), false) : '';
}
$('t-pts').onclick = e => { if (e.target.closest('[data-open-rw]')) go('rewards'); };
function renderRewards() {
  const tk = todayK(), P = pointsAll(), L = levelOf(P.earned), r = RW(), today = dayPoints(tk), cs = cheatStatus(tk), ws = weekStart(tk);
  $('v-rewards').innerHTML = `<div class="hd"><div><button class="s" data-back style="font-weight:800;color:var(--peachD)">‹ Back to Today</button><h1>Rewards</h1></div></div>
  <div class="cd" style="background:var(--lilL)"><p class="s" style="color:var(--lilD)">Level ${L.i + 1} · ${L.name}</p><p style="margin:0;font-size:40px;font-weight:800;color:var(--lilT);line-height:1.1">${P.bal.toLocaleString('en-IN')} <span style="font-size:17px">points to spend</span></p>
   <div class="bar" style="background:#fff;margin-top:8px"><i style="width:${L.to ? (P.earned - L.from) / (L.to - L.from) * 100 : 100}%;background:var(--lilD)"></i></div><p class="s" style="margin-top:4px;color:var(--lilD)">${P.earned.toLocaleString('en-IN')} earned in all${L.to ? ` · ${(L.to - P.earned).toLocaleString('en-IN')} more to reach ${LEVELS[L.i + 1][1]}` : ''}</p></div>
  <div class="cd"><p class="t">Spend your points</p>${SHOP.filter(x => x.id !== 'freeze' || tk < RSTART()).map(x => { const can = P.bal >= x.cost && !(x.id === 'freeze' && r.freezes >= 3); return `<div class="rw" style="padding:10px 0;border-top:1px solid #F5EAE5"><div style="flex:1"><p style="margin:0;font-weight:800">${x.name}</p><p class="s">${x.sub}</p><p class="s" style="margin-top:2px;font-weight:700;color:var(--lilD)">${x.id === 'freeze' ? `You have ${r.freezes || 0}` : x.id === 'dessert' ? `This week: ${Math.max(0, dessertAllow(ws) - dessertStatus(tk).used)} of ${dessertAllow(ws)} left` : `This week: ${Math.max(0, cheatAllow(ws) - cs.used)} of ${cheatAllow(ws)} left`}</p></div><button class="btn sm" data-buy="${x.id}" style="${can ? 'background:var(--lilD)' : 'background:#EEE;color:#AAA'}" ${can ? '' : 'disabled'}>${x.cost}</button></div>`; }).join('')}</div>
  <div class="cd"><div class="rw"><p class="t">Today</p><span class="pill" style="background:var(--lilL);color:var(--lilD)">+${today.total}</span></div>${today.items.length ? today.items.map(([l, p]) => `<div class="rw" style="padding:6px 0;border-top:1px solid #F5EAE5"><span>${esc(l)}</span><b style="color:var(--lilD)">+${p}</b></div>`).join('') : '<p class="empty">Hit a goal to earn your first points today.</p>'}</div>
  ${reportCard(repWs || (weekStart(tk) < tk ? weekStart(tk) : addK(weekStart(tk), -7)), true)}
  <div class="cd"><p class="t">How to earn</p>${[['Calories in your good range', 10], ['Protein goal', 10], ['Steps goal', 10], ['All food home-made or planned', 10], ['Morning weigh-in', 5], [`Study session (${winMin()} min)`, 8], ['Each full course hour (bonus)', 8], ['Each lecture finished', 5], ['Logged workout', 30], ['Move breaks goal', 10], ['In bed on time', 10], ['7 hours of sleep', 5], ['Perfect day bonus', 25]].map(([l, p]) => `<div class="rw" style="padding:5px 0;border-top:1px solid #F5EAE5;font-size:14px"><span>${l}</span><b>+${p}</b></div>`).join('')}<p class="s" style="margin-top:6px">On period days the step, move and workout goals are easier, and points count the same.</p></div>
  ${r.spent.length ? `<div class="cd"><p class="t">Spent</p>${[...r.spent].reverse().slice(0, 10).map(x => `<div class="rw" style="padding:5px 0;border-top:1px solid #F5EAE5;font-size:14px"><span>${esc(SHOP.find(s => s.id === x.id)?.name || x.id)} <span class="s">${fmt(x.k, { day: 'numeric', month: 'short' })}</span></span><b>−${x.cost}</b></div>`).join('')}</div>` : ''}`;
}
$('v-rewards').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const r = RW(), tk = todayK();
  if (b.hasAttribute('data-back')) return go('today');
  if (b.dataset.wr) { repWs = addK(repWs || (weekStart(tk) < tk ? weekStart(tk) : addK(weekStart(tk), -7)), +b.dataset.wr); if (repWs > weekStart(tk)) repWs = weekStart(tk); return renderRewards(); }
  if (b.dataset.buy && !b.disabled) {
    if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Tap to buy'; return; }
    const x = SHOP.find(s => s.id === b.dataset.buy), rec = { id: x.id, cost: x.cost, k: tk, ws: weekStart(tk) };
    r.spent.push(rec); r.dessertBonus ||= {}; if (x.id === 'freeze') r.freezes = (r.freezes || 0) + 1; else if (x.id === 'dessert') r.dessertBonus[rec.ws] = (r.dessertBonus[rec.ws] || 0) + 1; else r.cheatBonus[rec.ws] = (r.cheatBonus[rec.ws] || 0) + 1;
    save(); renderRewards(); toast(x.id === 'freeze' ? 'Streak freeze saved for a rainy day' : x.id === 'dessert' ? 'Dessert unlocked for this week. Savour it!' : 'Extra cheat meal unlocked for this week. Enjoy it!', () => { r.spent.pop(); if (x.id === 'freeze') r.freezes--; else if (x.id === 'dessert') r.dessertBonus[rec.ws]--; else r.cheatBonus[rec.ws]--; });
  }
});
R.rewards = renderRewards;

// ---------- COACH ----------
// looks at the last two weeks (today is still in progress) for what is working, what is slipping,
// and the all-or-nothing patterns that perfectionism tends to leave in a log
const pct = v => r0(v * 100) + '%';
function coachData(N = 14) {
  const tk = todayK(), from = [S.start, addK(tk, -N)].sort()[1], days = [];
  for (let k = from; k < tk; k = addK(k, 1)) days.push(k);
  const rate = (f, ds = days) => { const v = ds.map(f).filter(x => x !== null && x !== undefined); return v.length >= 3 ? { r: v.filter(Boolean).length / v.length, n: v.length, hit: v.filter(Boolean).length } : null; };
  const since = d => days.filter(k => k >= d), sd = days.filter(k => k >= S.settings.studyStart);
  const G = [
    ['Logging', rate(k => hasLog(k)), 'You keep showing up and logging', 'Log something every day, even a messy day. Data from a bad day is still useful'],
    ['Calories', rate(k => metrics(k).cal), `Calories mostly in your ${kLo()}–${kHi()} range`, 'Check the Food tab after lunch and plan dinner around what is left'],
    ['Protein', rate(k => metrics(k).prot), `Protein at ${pMin()} g or more`, 'Put a protein item in every meal: paneer, eggs, dal, curd or a scoop'],
    ['Steps', rate(k => metrics(k).steps), 'Steps goal hit most days', 'A 15-minute walk after lunch adds about 1,500 steps'],
    ['Home food', (() => { let ok = 0, n = 0; for (const k of days) { const [a, b] = mealsOnPlan(k); ok += a; n += b; } return n >= 3 ? { r: ok / n, n, hit: ok, unit: 'meals' } : null; })(), 'Eating home food or planned meals', 'Pick one easy home dinner for your busiest day'],
    ['Study', rate(k => metrics(k).study, sd), 'At least one study session most days', 'Same time every day, 25 minutes. On tired days, one short Java video counts'],
    ['Move breaks', rate(k => moveGoal(k) ? moved(k) >= moveGoal(k) : null, since('2026-12-16')), 'Standing up for your move breaks', 'When the reminder rings, stand up before you dismiss it'],
    ['Bedtime', rate(k => { const b = nightOf(k)?.bed; return b ? bedOnTime(b) : null; }, since('2026-12-15')), 'In bed on time', 'Phone on charge outside the bed 30 minutes before bedtime'],
    ['Sleep', rate(k => { const s = nightOf(k)?.sleep; return s == null ? null : s >= slGoal(); }, since('2026-12-15')), `${slGoal()}+ hours of sleep`, 'An earlier bedtime is the easiest fix']
  ].filter(g => g[1]);
  const right = G.filter(g => g[1].r >= .7).sort((a, b) => b[1].r - a[1].r).slice(0, 3);
  const wrong = G.filter(g => g[1].r < .5).sort((a, b) => a[1].r - b[1].r).slice(0, 3);
  // perfectionism patterns
  const P = [], logged = days.filter(hasLog);
  const offDay = k => { const m = metrics(k), f = fatScore(k); return hasLog(k) && (m.food === false || (f != null && f < .5) || (m.t && m.t.kcal > kHi() + 300)); };
  const quiet = days.filter((k, i) => i < days.length - 1 && offDay(k) && !hasLog(days[i + 1])).length;
  if (quiet) P.push(['Going quiet after a slip', `After an off day you stopped logging the next day ${quiet} time${quiet > 1 ? 's' : ''}.`, 'A slip is one meal, not a ruined week. Log the very next meal and carry on.']);
  let gaps = 0, run = 0; for (const k of days) { if (!hasLog(k)) run++; else { if (run >= 2) gaps++; run = 0; } } if (run >= 2) gaps++;
  if (gaps) P.push(['Missing twice in a row', `${gaps} time${gaps > 1 ? 's' : ''} you went 2 or more days without logging.`, 'Use the "never miss twice" rule: a missed day is fine, a second one starts a new habit.']);
  const zero = sd.filter(k => studyMin(peek(k) || {}) === 0).length, part = sd.filter(k => { const m = studyMin(peek(k) || {}); return m > 0 && !metrics(k).study; }).length;
  if (sd.length >= 5 && zero / sd.length >= .4 && part <= 1) P.push(['All-or-nothing studying', `${zero} of ${sd.length} days had no study at all, and only ${part} had a short session.`, 'If a full hour feels too big, do 20 minutes. Short sessions keep the habit alive.']);
  const after = days.filter((k, i) => { if (i === days.length - 1) return false; const t = totals(k), n = totals(days[i + 1]); return t && n && (t.kcal > kHi() + 200 || items(peek(k)).some(x => x.tag === 'cheat' || x.tag === 'out')) && n.kcal < kLo() - 250; }).length;
  if (after) P.push(['Making up for it', `${after} time${after > 1 ? 's' : ''} a big or cheat day was followed by a very low-calorie day.`, `Don't punish yourself the next day. Just eat normally inside ${kLo()}–${kHi()}: steady beats extreme.`]);
  const tl = logged.map(totals).filter(t => t && t.kcal), low = tl.filter(t => t.kcal < kLo() - 200).length;
  if (tl.length >= 5 && low / tl.length >= .35) P.push(['Too strict', `${low} of ${tl.length} logged days were well under ${kLo()} kcal.`, 'Eating too little is hard to keep up and leads to binges. Aim for the middle of your range.']);
  const fs = ds => { const v = ds.map(fatScore).filter(x => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const we = fs(logged.filter(k => [0, 6].includes(parse(k).getDay()))), wd = fs(logged.filter(k => ![0, 6].includes(parse(k).getDay())));
  if (we != null && wd != null && wd - we >= .25) P.push(['Weekend slide', `Your food goals hold ${pct(wd)} on weekdays but ${pct(we)} on weekends.`, 'Plan Saturday and Sunday meals on Friday night, and keep the cheat meal for one of them.']);
  const good = [];
  const partial = sd.filter(k => { const m = studyMin(peek(k) || {}); return m > 0 && m < 120; }).length;
  if (partial >= 3) good.push(`You studied on ${partial} days without doing the full 2 hours. That's consistency, not failure.`);
  const back = days.filter((k, i) => i > 0 && offDay(days[i - 1]) && hasLog(k) && (fatScore(k) ?? 0) >= .75).length;
  if (back) good.push(`${back} time${back > 1 ? 's' : ''} you bounced back with a strong day right after an off day.`);
  const lr = G.find(g => g[0] === 'Logging')?.[1];
  const score = G.length ? G.reduce((a, g) => a + g[1].r, 0) / G.length : null;
  const verdict = !days.length || score == null ? null : P.length >= 3 ? ['Perfectionism is getting in the way', 'var(--redL)', 'var(--redT)'] : score >= .75 ? ['Consistent, keep it boring', 'var(--mintL)', 'var(--mintT)'] : score >= .55 ? ['Mostly on track', 'var(--lilL)', 'var(--lilT)'] : ['Time to make it smaller', '#FFF1EC', '#993C1D'];
  const tries = [...P.map(p => p[2]), ...wrong.map(g => g[3])].slice(0, 3);
  return { days, G, right, wrong, P, good, score, verdict, tries, lr };
}
function coachPrompt(c) {
  const L = c.days.map(k => { const d = peek(k) || {}, m = metrics(k), t = m.t, its = items(d), nb = nightOf(k);
    const nm = { out: 'outside', swap: 'planned swap', cheat: 'cheat meal', dessert: 'dessert' }, tags = its.filter(x => nm[x.tag]).map(x => nm[x.tag]); return `${fmt(k)}: ${hasLog(k) ? [t ? `${r0(t.kcal)} kcal` + (t.p ? `, ${r0(t.p)} g protein` : '') : 'food not logged', tags.length ? tags.join(' + ') : its.length ? 'all home food' : '', d.steps != null ? `${d.steps} steps` : '', `study ${studyMin(d)} min`, d.workout ? 'workout done' : '', `${moved(k)} move breaks`, nb?.bed ? `bed ${fmt12(nb.bed)}` : '', nb?.sleep ? `slept ${nb.sleep} h` : '', d.weight != null && !d.weightEst ? `weight ${d.weight} kg` : '', onPeriod(k) ? 'period day' : ''].filter(Boolean).join(', ') : 'nothing logged'}`; });
  return `You're my honest, kind consistency coach. I'm on a 365-day plan (day ${diff(S.start, todayK()) + 1}) with two goals: switching jobs (studying system design and Java core, building momentum first: 25 minutes a day of either counts as a win, a full hour is a bonus) and fat loss.
My targets: ${kLo()}–${kHi()} kcal, ${pMin()} g+ protein, ${stepGoal(todayK()).toLocaleString("en-IN")}+ steps, mostly home food (1 planned cheat meal a week), ${S.settings.wkMin ?? 2} home workouts a week, ${moveGoal()} move breaks a day, in bed by ${fmt12(S.settings.sleepBy)}, ${slGoal()}+ h sleep.
I think I might be a perfectionist: all-or-nothing days, giving up after a slip, or overdoing it to make up. Here is my log for the last ${c.days.length} days:
${L.join('\n')}

Please tell me:
1. What I'm doing right (be specific, with numbers).
2. What's going wrong, and whether it looks like perfectionism or something else.
3. Three small, specific changes for next week.
Keep it short and direct, and ask me one question about what's getting in my way.`;
}
function coachCard() {
  const c = coachData(); if (!c.verdict) return '';
  const [v, bg, fg] = c.verdict, top = c.P[0] ? c.P[0][2] : c.wrong[0] ? c.wrong[0][3] : c.right[0] ? `${c.right[0][2]}. Keep doing exactly that.` : '';
  return `<button class="cd" data-open-coach style="display:block;width:100%;text-align:left;background:${bg}"><div class="rw"><p class="s" style="color:${fg};font-weight:800">Your coach · last ${c.days.length} days</p><span class="s" style="color:${fg}">See review ›</span></div><p style="margin:2px 0 0;font-size:20px;font-weight:800;color:${fg}">${v}</p>${top ? `<p style="margin:4px 0 0;font-size:14px;color:${fg}">${esc(top)}</p>` : ''}</button>`;
}
function renderCoach() {
  const c = coachData(), li = (t, s, col) => `<div style="padding:8px 0;border-top:1px solid #F5EAE5"><p style="margin:0;font-weight:800;color:${col || 'inherit'}">${t}</p>${s ? `<p class="s" style="margin-top:2px">${s}</p>` : ''}</div>`;
  const bar = (l, x) => `<div class="rw" style="padding:5px 0;gap:8px"><span style="width:96px;font-size:14px">${l}</span><div class="bar" style="flex:1;margin:0"><i style="width:${x.r * 100}%;background:${x.r >= .7 ? 'var(--mintD)' : x.r >= .5 ? 'var(--lilD)' : 'var(--coral)'}"></i></div><b style="width:64px;text-align:right;font-size:13px">${x.hit} of ${x.n}</b></div>`;
  $('v-coach').innerHTML = `<div class="hd"><div><button class="s" data-back style="font-weight:800;color:var(--peachD)">‹ Back to Today</button><h1>Your coach</h1></div></div>
  ${!c.verdict ? `<div class="cd"><p class="t">Not enough to go on yet</p><p class="s">Log a few days and your review shows up here.</p></div>` : `
  <div class="cd" style="background:${c.verdict[1]}"><p class="s" style="color:${c.verdict[2]}">${fmt(c.days[0], { day: 'numeric', month: 'short' })} – ${fmt(c.days[c.days.length - 1], { day: 'numeric', month: 'short' })}</p><p style="margin:2px 0 0;font-size:26px;font-weight:800;color:${c.verdict[2]};line-height:1.15">${c.verdict[0]}</p><p class="s" style="margin-top:4px;color:${c.verdict[2]}">Goals met on ${pct(c.score)} of tracked days. Around 80% is a great, sustainable pace: 100% isn't the goal.</p></div>
  <div class="cd"><p class="t" style="color:var(--mintT)">What you're doing right</p>${c.right.length || c.good.length ? c.right.map(g => li(g[2], `${g[1].hit} of ${g[1].n} ${g[1].unit || 'days'}`)).join('') + c.good.map(g => li(g)).join('') : '<p class="s">Nothing is above 70% yet. Pick one goal from below and make it your only focus this week.</p>'}</div>
  <div class="cd"><p class="t" style="color:#993C1D">What's slipping</p>${c.wrong.length ? c.wrong.map(g => li(g[0], `${g[1].hit} of ${g[1].n} ${g[1].unit || 'days'} · ${g[3]}.`)).join('') : '<p class="s">Nothing is below 50%. Nice and steady.</p>'}</div>
  <div class="cd" style="background:var(--lilL)"><p class="t" style="color:var(--lilT)">Perfectionism check</p>${c.P.length ? c.P.map(p => li(p[0], `${p[1]} ${p[2]}`, 'var(--lilT)')).join('') : `<p class="s" style="color:var(--lilD)">No all-or-nothing patterns in these ${c.days.length} days. You're keeping going even when a day isn't perfect.</p>`}</div>
  ${c.tries.length ? `<div class="cd"><p class="t">Try this week</p>${c.tries.map((t, i) => `<div class="rw" style="padding:8px 0;border-top:1px solid #F5EAE5;gap:10px;justify-content:flex-start;align-items:flex-start"><b style="width:24px;height:24px;border-radius:12px;background:var(--peachD);color:#fff;display:flex;align-items:center;justify-content:center;flex:none;font-size:13px">${i + 1}</b><span style="font-size:15px">${esc(t)}</span></div>`).join('')}</div>` : ''}
  <div class="cd"><p class="t">Every goal</p>${c.G.map(g => bar(g[0], g[1])).join('')}</div>`}
  <div class="cd"><p class="t">Talk it through with AI</p><p class="s">Copies your last ${c.days.length || 14} days and a coaching prompt. Paste it into a new chat for a deeper review.</p><div class="rw" style="margin-top:8px;justify-content:flex-start;gap:6px;flex-wrap:wrap"><button class="btn sm" id="co-copy" style="background:var(--lilD)">Copy for AI</button><a class="btn sm sec" href="https://claude.ai/new" target="_blank" rel="noopener">Open Claude</a><a class="btn sm sec" href="https://chatgpt.com/" target="_blank" rel="noopener">Open ChatGPT</a></div></div>`;
}
$('v-coach').addEventListener('click', async e => {
  if (e.target.closest('[data-back]')) return go('today');
  if (e.target.closest('#co-copy')) { const txt = coachPrompt(coachData()); try { await navigator.clipboard.writeText(txt); toast('Copied. Open a new chat and paste it.'); } catch (er) { toast("Couldn't copy here, try again"); } }
});
R.coach = renderCoach;
$('t-coach').onclick = e => { if (e.target.closest('[data-open-coach]')) go('coach'); };

// ---------- SETTINGS, BACKUP, SYNC ----------
const SYNCK = 'buddy.sync';
const syncCfg = () => { try { return JSON.parse(localStorage.getItem(SYNCK)) || {}; } catch (e) { return {}; } };
let sb = null, syncMsg = '', pushT = 0;
function setSync(m) { syncMsg = m; const x = $('sync-msg'); if (x) x.textContent = m; }
async function client() {
  if (sb) return sb; const c = syncCfg(); if (!c.url || !c.key) return null;
  if (!window.supabase) await new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'supabase.js'; s.onload = res; s.onerror = rej; setTimeout(() => rej(new Error('timeout')), 15000); document.head.appendChild(s); });
  sb = window.supabase.createClient(c.url, c.key, { auth: { persistSession: true, storageKey: 'buddy.auth' } }); return sb;
}
async function session() { const c = await client(); if (!c) return null; const { data } = await c.auth.getSession(); return data.session; }
async function push() { try { const c = await client(), ss = await session(); if (!ss) return; const { error } = await c.from('tracker').upsert({ user_id: ss.user.id, data: S, updated_at: new Date().toISOString() }); setSync(error ? "Couldn't sync: " + error.message : 'Synced at ' + new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })); } catch (e) { setSync('Offline, will sync later'); } }
async function pull() {
  try {
    const c = await client(); if (!c) return; const ss = await session(); if (!ss) { setSync('Signed out'); return; }
    const { data, error } = await c.from('tracker').select('data').eq('user_id', ss.user.id).maybeSingle();
    if (error) { setSync("Couldn't sync: " + error.message); return; }
    if (data && data.data && (data.data.savedAt || 0) > (S.savedAt || 0)) { S = data.data; try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { } render(); setSync('Updated from the cloud'); }
    else await push();
    // steps sent by the iPhone Shortcut from Apple Health; only ever raises a day's count, so steps typed in by hand are never overwritten by a lower number
    const hr = await c.from('health').select('date,steps').gte('date', addK(todayK(), -60));
    if (!hr.error && hr.data) { let ch = 0; for (const r of hr.data) if (r.steps != null && r.steps > (peek(r.date)?.steps ?? -1)) { day(r.date).steps = r.steps; ch++; } if (ch) { save(); render(); } }
    // Back Tap sleep taps: evening taps (6 pm–4 am) = phone down, morning taps (4 am–2 pm) = woke up
    const se = await c.from('sleep_events').select('ts').gte('ts', parse(addK(todayK(), -45)).toISOString()).order('ts');
    if (!se.error && se.data && applySleep(se.data.map(r => new Date(r.ts)))) { save(); render(); }
  } catch (e) { setSync('Offline, will sync later'); }
}
saveHook = () => { if (!syncCfg().url) return; clearTimeout(pushT); pushT = setTimeout(push, 1500); };

function renderSettings() {
  const s = S.settings, c = syncCfg();
  const f = (id, l, v, im = 'numeric', extra = '') => `<label class="s" style="display:flex;flex-direction:column;justify-content:flex-end">${l}<input id="${id}" inputmode="${im}" value="${esc(v)}" ${extra}></label>`;
  $('v-settings').innerHTML = `<div class="hd"><div><button class="s" data-back style="font-weight:800;color:var(--peachD)">‹ Back to Today</button><h1>Settings</h1></div></div>
  <div class="cd"><p class="t">Fat loss plan</p><div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:8px">
    ${f('st-kcal', 'Calorie target', s.kcal)}${f('st-klo', 'Good from (kcal)', kLo())}${f('st-khi', 'Good up to (kcal)', kHi())}${f('st-p', 'Protein target (g)', s.protein)}${f('st-pmin', 'Protein good from (g)', pMin())}${f('st-wmin', 'Min workouts a week', s.wkMin)}${f('st-wmax', 'Max workouts a week', s.wkMax)}${f('st-cheat', 'Cheat meals a week', s.cheatPerWeek)}${f('st-sleep', 'Phone down by', s.sleepBy, 'text', 'type="time"')}${f('st-mvg', 'Move breaks goal a day', moveGoal())}${f('st-slg', 'Sleep goal (hours)', s.sleepGoal || 7, 'decimal')}</div></div>
  <div class="cd"><p class="t">Step goal</p><p class="s">Now ${stepGoal(todayK()).toLocaleString('en-IN')} steps. Raising it starts from today, so past days keep their old goal.</p>
    <form id="st-stepf" class="rw" style="margin-top:8px;flex-wrap:nowrap"><input id="st-step" inputmode="numeric" placeholder="New goal, like 7000" aria-label="New step goal"><button class="btn sm">Set</button></form>
    <p class="s" style="margin-top:6px">${S.stepGoals.map(g => `${g.goal.toLocaleString('en-IN')} from ${fmt(g.from, { day: 'numeric', month: 'short' })}`).join(' · ')}</p></div>
  <div class="cd"><p class="t">Study time a day</p><div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:8px">${f('st-win', 'Win from (min)', winMin())}${S.courses.map(c => f('st-c-' + c.id, esc(c.name) + ' full (min)', c.daily)).join('')}</div></div>
  <div class="cd"><p class="t">Journey</p><div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:8px">${f('st-start', 'Day 1', S.start, 'text', 'type="date"')}${f('st-goal', 'Goal (days)', S.goalDays)}</div></div>
  <button class="btn" id="st-save" style="width:100%;margin-bottom:10px">Save settings</button>
  <div class="cd"><p class="t">ChatGPT</p><p class="s">Paste this into your ChatGPT food chat once. Its replies can then be pasted on the Food tab.</p><button class="btn sm sec" id="st-gpt" style="margin-top:8px">Copy ChatGPT prompt</button></div>
  <div class="cd"><p class="t">Cloud sync</p><p class="s">Saves your data to your own free Supabase project, so it's backed up and a Home Screen widget can read it. The setup guide explains each step.</p>
    <div style="display:grid;gap:8px;margin-top:8px">${f('sy-url', 'Project URL', c.url || '', 'url', 'placeholder="https://xxxx.supabase.co"')}${f('sy-key', 'Anon public key', c.key || '', 'text')}${f('sy-email', 'Email', c.email || '', 'email', 'type="email" autocomplete="email"')}<label class="s" style="display:block">Password<input id="sy-pw" type="password" autocomplete="current-password"></label></div>
    <div class="rw" style="margin-top:8px;flex-wrap:wrap;justify-content:flex-start;gap:6px"><button class="btn sm" id="sy-in">Sign in</button><button class="btn sm sec" id="sy-up">Create account</button><button class="btn sm sec" id="sy-now">Sync now</button><button class="btn sm sec" id="sy-out">Sign out</button></div>
    <p class="s" id="sync-msg" style="margin-top:8px;font-weight:800;color:var(--peachD)">${esc(syncMsg || (c.url ? '' : 'Not set up'))}</p></div>
  <p class="s" style="margin:0 4px 10px">App version 26 · 20 Dec</p>
  <div class="cd"><p class="t">Backup</p><p class="s">Keep a copy in Files or your email now and then.</p><div class="rw" style="margin-top:8px;justify-content:flex-start;gap:6px;flex-wrap:wrap"><button class="btn sm sec" id="bk-dl">Download backup</button><button class="btn sm sec" id="bk-cp">Copy backup</button></div>
    <label class="btn sm sec" style="display:inline-flex;align-items:center;margin-top:8px">Restore from a file<input type="file" accept=".json,application/json" data-restore style="display:none"></label>
    <details style="margin-top:8px"><summary class="s" style="font-weight:800">Or paste backup text</summary><textarea id="bk-in" rows="3" style="margin-top:6px" placeholder="Paste backup text"></textarea><button class="btn sm sec" id="bk-rs" style="margin-top:6px">Restore</button></details></div>`;
}
$('v-settings').addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return; const s = S.settings;
  if (b.hasAttribute('data-back')) return go('today');
  if (b.id === 'st-save') {
    const g = (id, d) => { const v = num($(id).value); return v == null ? d : v; };
    s.kcal = r0(g('st-kcal', s.kcal)); s.kcalMin = r0(g('st-klo', kLo())); s.kcalMax = Math.max(s.kcalMin, r0(g('st-khi', kHi()))); s.protein = r0(g('st-p', s.protein)); s.proteinMin = Math.min(s.protein, r0(g('st-pmin', pMin()))); s.wkMin = r0(g('st-wmin', s.wkMin)); s.wkMax = Math.max(s.wkMin, r0(g('st-wmax', s.wkMax))); s.cheatPerWeek = Math.max(0, r0(g('st-cheat', s.cheatPerWeek)));
    if ($('st-sleep').value) s.sleepBy = $('st-sleep').value; s.moveGoal = Math.min(18, Math.max(1, r0(g('st-mvg', moveGoal())))); s.sleepGoal = Math.min(12, Math.max(4, r1(g('st-slg', s.sleepGoal || 7)))); s.studyWinMin = Math.min(240, Math.max(5, r0(g('st-win', winMin())))); for (const c of S.courses) c.daily = Math.max(5, r0(g('st-c-' + c.id, c.daily)));
    if ($('st-start').value) S.start = $('st-start').value; S.goalDays = Math.max(7, r0(g('st-goal', S.goalDays))); save(); renderSettings(); toast('Settings saved'); return;
  }
  if (b.id === 'st-gpt') { try { await navigator.clipboard.writeText(GPT_PROMPT); toast('Prompt copied'); } catch (er) { toast("Couldn't copy. Open the Food tab and use Paste from ChatGPT."); } return; }
  if (b.id === 'bk-dl') { const u = URL.createObjectURL(new Blob([JSON.stringify(S)], { type: 'application/json' })), a = document.createElement('a'); a.href = u; a.download = 'buddy-backup-' + todayK() + '.json'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 3000); return; }
  if (b.id === 'bk-cp') { try { await navigator.clipboard.writeText(JSON.stringify(S)); toast('Backup copied'); } catch (er) { toast("Couldn't copy. Use Download backup."); } return; }
  if (b.id === 'bk-rs') { restore($('bk-in').value); return; }
  if (['sy-in', 'sy-up', 'sy-now', 'sy-out'].includes(b.id)) {
    let u = $('sy-url').value.trim().replace(/\s+/g, '').replace(/\/+$/, ''); if (u && !/^https?:\/\//.test(u)) u = 'https://' + u;
    const cfg = { url: u, key: $('sy-key').value.replace(/\s+/g, ''), email: $('sy-email').value.trim() };
    if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(cfg.url) || !cfg.key) { setSync('Check the project URL (https://….supabase.co) and the anon key'); toast('Check the project URL and key'); return; }
    $('sy-url').value = cfg.url; setSync('Working…');
    const old = syncCfg(); if (old.url !== cfg.url || old.key !== cfg.key) sb = null; try { localStorage.setItem(SYNCK, JSON.stringify(cfg)); } catch (er) { }
    try {
      const c = await client(), pw = $('sy-pw').value;
      if (b.id === 'sy-out') { await c.auth.signOut(); setSync('Signed out'); return; }
      if (b.id === 'sy-in' || b.id === 'sy-up') {
        if (!cfg.email || pw.length < 6) { setSync('Enter your email and a password of 6 or more characters'); return; }
        const { error } = b.id === 'sy-in' ? await c.auth.signInWithPassword({ email: cfg.email, password: pw }) : await c.auth.signUp({ email: cfg.email, password: pw });
        if (error) { setSync(error.message); toast(error.message); return; } $('sy-pw').value = '';
        if (b.id === 'sy-up' && !(await session())) { setSync('Account created. Open the confirmation email from Supabase, then come back and tap Sign in.'); toast('Account created. Check your email.'); return; }
      }
      setSync('Syncing…'); await pull();
    } catch (er) { setSync("Couldn't reach Supabase. Check the URL and your connection."); toast("Couldn't reach Supabase"); }
  }
});
$('v-settings').addEventListener('input', e => { const i = e.target; if (!['sy-url', 'sy-key', 'sy-email'].includes(i.id)) return; const c = syncCfg(); c[{ 'sy-url': 'url', 'sy-key': 'key', 'sy-email': 'email' }[i.id]] = i.value.trim().replace(/\s+/g, ''); try { localStorage.setItem(SYNCK, JSON.stringify(c)); } catch (er) { } });
$('v-settings').addEventListener('submit', e => { e.preventDefault(); if (e.target.id !== 'st-stepf') return; const v = r0(num($('st-step').value) || 0); if (v < 500) return; const k = todayK(); S.stepGoals = S.stepGoals.filter(g => g.from !== k); S.stepGoals.push({ from: k, goal: v }); save(); renderSettings(); toast(`Step goal is now ${v.toLocaleString('en-IN')}. You've got this!`); });
R.settings = renderSettings;

function restore(txt) { try { const v = JSON.parse(txt); if (!v.days || !v.settings) throw 0; const old = S; delete v.blank; S = v; save(); render(); toast('Your data is loaded', () => { S = old; }); } catch (er) { toast("That doesn't look like a file from this app"); } }
document.addEventListener('change', async e => { const i = e.target; if (!i.matches('[data-restore]') || !i.files[0]) return; restore(await i.files[0].text()); i.value = ''; });

// ---------- Apple Health bridge: an iPhone Shortcut can open the app with ?steps=6123&sleep=7.2&weight=84.6&workout=1&period=start
(() => {
  const q = new URLSearchParams(location.search); if (![...q.keys()].length) return;
  const k = q.get('date') && /^\d{4}-\d{2}-\d{2}$/.test(q.get('date')) ? q.get('date') : todayK(), d = day(k), done = [];
  const n = x => num(q.get(x));
  if (n('steps') != null) { d.steps = r0(n('steps')); done.push('steps'); }
  if (n('sleep') != null) { d.sleep = r1(n('sleep')); done.push('sleep'); }
  if (n('weight') != null && n('weight') > 20) { d.weight = r1(n('weight')); delete d.weightEst; done.push('weight'); }
  if (q.get('period') === 'start' && !onPeriod(k)) { S.periods.push({ start: k, days: cycleStats().plen }); done.push('period'); }
  if (done.length) { save(); setTimeout(() => toast('Updated from Health: ' + done.join(', ')), 300); }
  try { history.replaceState(null, '', location.pathname + location.hash); } catch (e) { }
})();
document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (syncCfg().url) pull(); if (tab !== 'settings') render(); } });
if (syncCfg().url) pull();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });
try { navigator.storage?.persist?.(); } catch (e) { }

// ---------- start ----------
go(['food', 'study', 'progress', 'cycle', 'settings', 'calendar', 'workout', 'rewards'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'today');
}
