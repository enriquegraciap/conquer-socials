// Make code module "Start the night": 15 minutes before a social, registers everyone signed up for it in PlayByPoint
// and starts the night in the socials app, so the TVs show the first round. (match.js is put in front of this.)
// input: club (lehi|tempe), series (the social's id), engine_src (docs/engine.js, as published), series_raw (the social's
//        settings), live_raw (which night the app shows now), prev_raw (that night), results_raw (all its saved nights),
//        pool (one PlayByPoint customer answer per line), prime (the day's roster, customer ids in sign-up order, joined by |),
//        today (YYYY-MM-DD at the club), now (HH:MM at the club), start (HH:MM the session starts), dry (1 = do not write)
// Gives back: ok (yes/no), why, patch (the database write, with __GATE__ where the admin key goes), players, summary.
const parse = (s, d) => { if (s && typeof s === 'object' && s.type !== 'Buffer') return s; if (s && s.type === 'Buffer' && s.data) s = Buffer.from(s.data).toString('utf8'); try { const v = JSON.parse(s); return v === null || v === undefined ? d : v; } catch (e) { return d; } };
const mod = { exports: {} };
new Function('module', 'exports', String(input.engine_src || ''))(mod, mod.exports);
const E = mod.exports;
if (!E || !E.newSession) return { ok: 'no', why: 'the app engine could not be loaded', patch: '', players: '0', summary: '' };
const club = String(input.club) === 'tempe' ? 'tempe' : 'lehi', root = club === 'tempe' ? 'tempe' : 'pub', id = String(input.series || '');
const meta = parse(input.series_raw, {}) || {}, live = parse(input.live_raw, {}) || {}, prev = E.normalize(parse(input.prev_raw, null));
const today = String(input.today || ''), now = String(input.now || '');
const rootOf = club === 'tempe' ? 'tempe' : 'pub', note = (ok, text) => ({ at: Date.now(), series: id, ok: ok, text: text, today: today, now: now });
const gate = () => Date.now() * 1000 + Math.floor(Math.random() * 1000);
const no = why => { const up = {}; up[rootOf + '/autostart/last'] = note('no', (meta.name || id) + ': ' + why); up['__GATE__'] = gate();
  return { ok: 'no', why: why, patch: JSON.stringify(up), players: '0', summary: (meta.name || id) + ': ' + why }; };
if (!id || !meta.name) return no('the social was not found in the app');
// a night already under way (or played) today: leave it alone
if (prev && prev.date === today && prev.status !== 'setup' && !prev.discarded) return no('a night was already started today');
// the day's players, in sign-up order, with the name each already has in the app if they have played before
const byId = {}, customers = [];
String(input.pool || '').split('\n').forEach(line => {
  let j = parse(line, null); if (j && j.customer) j = j.customer;
  if (!j || !j.id || byId[j.id]) return;
  const name = String(((j.first_name || '') + ' ' + (j.last_name || '')).trim() || j.name || '').replace(/\s+/g, ' ').trim();
  if (!name) return;
  byId[j.id] = { id: j.id, name: name, first: String(j.first_name || '').trim(), last: String(j.last_name || '').trim(), phone: String(j.phone || ''), raw: '', email: '' };
});
String(input.prime || '').split('|').filter(Boolean).forEach(cid => { if (byId[cid]) customers.push(byId[cid]); });
if (!customers.length) return no('nobody is signed up in PlayByPoint');
const results = parse(input.results_raw, {}) || {}, regular = {}, pairs = [];
Object.keys(results).sort().forEach(month => Object.keys(results[month] || {}).sort().forEach(sid => {
  const en = (results[month][sid] || {}).entries || {};
  Object.keys(en).forEach(k => { const p = (en[k] && en[k].players) || []; p.forEach(n => { regular[n] = true; }); if (p.length === 2) pairs.push(p); });
}));
const appName = {};
try {
  const m = matchPlayers(Object.keys(regular), customers);
  (m.matched || []).forEach(x => { if (x.customer && !appName[x.customer.id]) appName[x.customer.id] = x.name; });
} catch (e) { /* the PlayByPoint names are used as they are */ }
const names = [], seen = {};
const guests = {};
String(input.guests || '').split('|').forEach(g => { const m = /^(.+):(\d+)$/.exec(g); if (m) guests[m[1]] = Number(m[2]); });
customers.forEach(c => { const n = appName[c.id] || c.name, k = n.toLowerCase(); if (!seen[k]) { seen[k] = true; names.push(n); }
  // spots this player booked for friends: "Guest 1 of <first name>" (staff can rename them on the iPad)
  for (let g = 1; g <= (guests[c.id] || 0) && g <= 7; g++) { const gn = 'Guest ' + g + ' of ' + n.split(' ')[0]; if (!seen[gn.toLowerCase()]) { seen[gn.toLowerCase()] = true; names.push(gn); } } });
// tonight's night: the one set up today and not started, or a new one with the last night's courts and settings
let x, remote = null;
if (prev && prev.date === today && prev.status === 'setup' && !prev.discarded) { x = prev; remote = E.clone(prev); }
else x = E.newSession({ seriesId: id, seriesName: meta.name || '', format: meta.format, scoring: meta.scoring, date: today,
  courts: prev && prev.courts && prev.courts.length ? prev.courts : (meta.courts || []), round1: prev ? prev.round1 : 'random', setTo: prev ? prev.setTo : 4, day: meta.day });
if (!x.courts || !x.courts.length) return no('the social has no courts set yet (set them once on the iPad)');
const solo = E.isSolo(x), added = [];
if (solo) names.forEach(n => { if (E.addTeam(x, [n])) added.push(n); });
else {
  // fixed partners: the couples who played together before stay together, the rest are paired in sign-up order
  const left = names.slice(), lower = s => s.toLowerCase(), take = n => { const i = left.map(lower).indexOf(lower(n)); if (i >= 0) left.splice(i, 1); return i >= 0; };
  pairs.slice().reverse().forEach(p => { if (left.map(lower).indexOf(lower(p[0])) >= 0 && left.map(lower).indexOf(lower(p[1])) >= 0) { take(p[0]); take(p[1]); if (E.addTeam(x, p)) added.push(p.join(' & ')); } });
  for (let i = 0; i < left.length; i += 2) { const t = left.slice(i, i + 2); if (E.addTeam(x, t)) added.push(t.join(' & ')); }
}
const per = E.formatOf(x).per, act = E.activeTeams(x).length;
if (act < per) return no('only ' + names.length + ' signed up, not enough for a court');
x.date = today; x.month = today.slice(0, 7); x.start = now;
if (!E.startNight(x, { sit: [] })) return no('the night could not be started');
if (E.isWheel(x)) E.wheelRelease(x);
const up = {}, put = (base, diff) => Object.keys(diff).forEach(k => { up[k ? base + '/' + k : base] = diff[k]; });
put(root + '/sessions/' + id + '/' + x.id, E.diffPaths(remote, x));
const rd = E.resultsDoc(x);
if (Object.keys(rd.entries || {}).length) put(root + '/results/' + id + '/' + x.month + '/' + x.id, E.diffPaths(null, rd));
const stamp = Date.now();
up[root + '/live/' + id] = { sessionId: x.id, rev: stamp.toString(36) + Math.random().toString(36).slice(2, 6) };
up[root + '/screens/ALL'] = { seriesId: id, at: stamp };
const r1 = E.currentRound(x), sit = r1 ? (r1.sitting || []).length : 0;
const summary = (meta.name || id) + ': started with ' + names.length + ' players from PlayByPoint' + (solo ? '' : ' (' + added.length + ' teams)') + ' on courts ' + x.courts.join(', ') + (sit ? ', ' + sit + ' sitting out round 1' : '') + '.';
up[root + '/autostart/done/' + id] = today;
up[root + '/autostart/last'] = note('yes', summary);
up['__GATE__'] = gate();
return { ok: 'yes', why: '', patch: JSON.stringify(up), players: String(names.length), session: x.id, summary: summary };
