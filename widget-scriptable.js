// Consistency buddy: Home Screen widget for the free Scriptable app (iPhone).
// Works once Cloud sync is set up in the app. See the README for setup steps.
// The first run asks for your Supabase details and saves them in Scriptable's Keychain.

const K = 'buddy-widget';
async function ask(title, fields) {
  const a = new Alert(); a.title = title;
  fields.forEach(([p, secure]) => secure ? a.addSecureTextField(p) : a.addTextField(p));
  a.addAction('Save'); await a.present();
  return fields.map((_, i) => a.textFieldValue(i).trim());
}
let cfg = Keychain.contains(K) ? JSON.parse(Keychain.get(K)) : null;
if (!cfg && !config.runsInWidget) {
  const [url, key, email, password] = await ask('Connect your Buddy app', [['Project URL'], ['Anon public key'], ['Email'], ['Password', true]]);
  cfg = { url: url.replace(/\/$/, ''), key, email, password };
  Keychain.set(K, JSON.stringify(cfg));
}

const pad = n => String(n).padStart(2, '0');
const key = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = k => { const [a, b, c] = k.split('-').map(Number); return new Date(a, b - 1, c); };

async function load() {
  const t = new Request(`${cfg.url}/auth/v1/token?grant_type=password`);
  t.method = 'POST'; t.headers = { apikey: cfg.key, 'Content-Type': 'application/json' };
  t.body = JSON.stringify({ email: cfg.email, password: cfg.password });
  const tok = await t.loadJSON(); if (!tok.access_token) throw new Error('Sign-in failed');
  const r = new Request(`${cfg.url}/rest/v1/tracker?select=data`);
  r.headers = { apikey: cfg.key, Authorization: 'Bearer ' + tok.access_token };
  const rows = await r.loadJSON(); if (!rows.length) throw new Error('No data yet');
  return rows[0].data;
}

const C = { bg: new Color('#FFF8F5'), ink: new Color('#3a2a2a'), mute: new Color('#8a6f68'), peach: new Color('#D85A30'), lil: new Color('#534AB7'), mint: new Color('#0F6E56') };
const w = new ListWidget(); w.backgroundColor = C.bg; w.setPadding(14, 14, 14, 14);
try {
  if (!cfg) throw new Error('Open the script once in Scriptable to connect');
  const S = await load(), k = key(new Date()), d = S.days[k] || { meals: {} };
  const items = Object.values(d.meals || {}).flat();
  const kcal = d.total ? d.total.kcal : items.reduce((a, i) => a + (i.kcal || 0), 0);
  const prot = d.total ? (d.total.p || 0) : items.reduce((a, i) => a + (i.p || 0), 0);
  const dayN = Math.round((parse(k) - parse(S.start)) / 864e5) + 1;
  let goal = S.stepGoals[0].goal; for (const g of S.stepGoals) if (g.from <= k) goal = g.goal;
  const study = d.study ? Object.values(d.study).reduce((a, b) => a + b, 0) : 0;
  const target = S.courses.reduce((a, c) => a + (c.daily || 0), 0);
  const ws = new Date(parse(k)); ws.setDate(ws.getDate() - ((ws.getDay() + 6) % 7));
  let wk = 0; for (let i = 0; i < 7; i++) { const x = new Date(ws); x.setDate(x.getDate() + i); if (S.days[key(x)]?.workout) wk++; }

  const top = w.addText(`Day ${dayN} of ${S.goalDays}`); top.font = Font.heavySystemFont(17); top.textColor = C.peach;
  w.addSpacer(6);
  const line = (label, value, col) => { const s = w.addStack(); const a = s.addText(label); a.font = Font.mediumSystemFont(13); a.textColor = C.mute; s.addSpacer(); const b = s.addText(value); b.font = Font.boldSystemFont(13); b.textColor = col; w.addSpacer(3); };
  line('Calories', `${Math.round(kcal)} / ${S.settings.kcal}`, C.ink);
  line('Protein', `${Math.round(prot)} / ${S.settings.protein} g`, C.lil);
  line('Steps', `${(d.steps || 0).toLocaleString()} / ${goal.toLocaleString()}`, C.mint);
  if (config.widgetFamily !== 'small') { line('Study', `${(study / 60).toFixed(1)} / ${(target / 60).toFixed(1)} h`, C.lil); line('Workouts this week', `${wk} / ${S.settings.wkMin}–${S.settings.wkMax}`, C.mint); }
} catch (e) {
  const t = w.addText('Buddy'); t.font = Font.heavySystemFont(16); t.textColor = C.peach;
  const m = w.addText(String(e.message || e)); m.font = Font.systemFont(12); m.textColor = C.mute;
}
w.refreshAfterDate = new Date(Date.now() + 30 * 60 * 1000);
if (config.runsInWidget) Script.setWidget(w); else await w.presentMedium();
Script.complete();
