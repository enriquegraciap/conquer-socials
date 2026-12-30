// Make code module "Start the night": 15 minutes before a social, registers everyone signed up for it in PlayByPoint
// and starts the night in the socials app, so the TVs show the first round. (match.js is put in front of this.)
// input: club (lehi|tempe), series (the social's id), engine_src (docs/engine.js, as published), series_raw (the social's
//        settings), live_raw (which night the app shows now), prev_raw (that night), results_raw (all its saved nights),
//        pool (one PlayByPoint customer answer per line), prime (the day's roster, customer ids in sign-up order, joined by |),
//        today (YYYY-MM-DD at the club), now (HH:MM at the club), start (HH:MM the session starts), dry (1 = do not write),
//        sessions_raw (the program's sessions in PlayByPoint), courts_raw (the club's courts in PlayByPoint)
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
  byId[j.id] = { id: j.id, name: name, first: String(j.first_name || '').trim(), last: String(j.last_name || '').trim(), phone: String(j.phone || ''), raw: '', email: '', sex: String(j.gender || j.sex || '') };
});
String(input.prime || '').split('|').filter(Boolean).forEach(cid => { if (byId[cid]) customers.push(byId[cid]); });
if (!customers.length) return no('nobody is signed up in PlayByPoint');
const results = parse(input.results_raw, {}) || {}, regular = {}, pairs = [], gOf = {}, mateOf = {};
Object.keys(results).sort().forEach(month => Object.keys(results[month] || {}).sort().forEach(sid => {
  const en = (results[month][sid] || {}).entries || {};
  Object.keys(en).forEach(k => { const p = (en[k] && en[k].players) || []; p.forEach(n => { regular[n] = true; }); if (p.length === 2) pairs.push(p);
    // mixed couples: man or woman, and the partner they came with, as on their latest night of this social
    const e = en[k] || {}, nk = String(e.name || '').toLowerCase();
    if (nk && (e.g === 'm' || e.g === 'w')) gOf[nk] = e.g;
    if (nk) mateOf[nk] = String(e.mate || '').toLowerCase(); });
}));
const appName = {};
try {
  const m = matchPlayers(Object.keys(regular), customers);
  (m.matched || []).forEach(x => { if (x.customer && !appName[x.customer.id]) appName[x.customer.id] = x.name; });
} catch (e) { /* the PlayByPoint names are used as they are */ }
const names = [], seen = {};
const guests = {}, extra = {};
String(input.guests || '').split('|').forEach(g => { const m = /^(.+):(\d+)$/.exec(g); if (m) guests[m[1]] = Number(m[2]); });
const sexOf = v => /^(m|male|man|men)$/i.test(v) ? 'm' : /^(f|female|w|woman|women)$/i.test(v) ? 'w' : null;
customers.forEach(c => { const n = appName[c.id] || c.name, k = n.toLowerCase(); if (!seen[k]) { seen[k] = true; names.push(n); extra[k] = { g: sexOf(c.sex) }; }
  // spots this player booked for friends: "Guest 1 of <first name>" (staff can rename them on the iPad)
  for (let g = 1; g <= (guests[c.id] || 0) && g <= 7; g++) { const gn = 'Guest ' + g + ' of ' + n.split(' ')[0]; if (!seen[gn.toLowerCase()]) { seen[gn.toLowerCase()] = true; names.push(gn); extra[gn.toLowerCase()] = { of: k };
    if (g === 1 && extra[k] && !extra[k].guest) extra[k].guest = gn.toLowerCase(); } } });
// the courts booked for this session in PlayByPoint ("Court 6" there is court 6 here), in the order the last night or
// the social had them if they are the same courts, otherwise from the lowest up to King's Court (the last one)
const booked = (() => {
  const ss = (parse(input.sessions_raw, {}) || {}).sessions, cs = (parse(input.courts_raw, {}) || {}).courts, num = {};
  (Array.isArray(cs) ? cs : []).forEach(c => { const m = c && /\bcourt\s*#?\s*(\d+)\b/i.exec(String(c.name || '')); if (m && c.id) num[c.id] = Number(m[1]); });
  const day = (Array.isArray(ss) ? ss : []).filter(s => s && s.date === today), st = String(input.start || '').slice(0, 5);
  const s = day.filter(s => String(s.start_time || '').slice(0, 5) === st)[0] || day[0], out = [];
  ((s && s.court_ids) || []).forEach(c => { const n = num[c]; if (n > 0 && out.indexOf(n) < 0) out.push(n); });
  if (!out.length) return [];
  const same = list => Array.isArray(list) && list.length === out.length && list.every(n => out.indexOf(Number(n)) >= 0);
  return same(prev && prev.courts) ? prev.courts.map(Number) : same(meta.courts) ? meta.courts.map(Number) : out.slice().sort((a, b) => a - b);
})();
// tonight's night: the one set up today and not started (its courts as the staff left them), or a new one with the
// last night's settings, on the courts booked in PlayByPoint (or, if none are, the last night's courts)
let x, remote = null;
if (prev && prev.date === today && prev.status === 'setup' && !prev.discarded) { x = prev; remote = E.clone(prev); if (!(x.courts && x.courts.length) && booked.length) x.courts = booked.slice(); }
else x = E.newSession({ seriesId: id, seriesName: meta.name || '', format: meta.format, scoring: meta.scoring, date: today,
  courts: booked.length ? booked : prev && prev.courts && prev.courts.length ? prev.courts : (meta.courts || []), round1: prev ? prev.round1 : 'random', setTo: prev ? prev.setTo : 4, day: meta.day });
const onBooked = booked.length > 0 && JSON.stringify((x.courts || []).map(Number)) === JSON.stringify(booked);
if (!x.courts || !x.courts.length) return no('the social has no courts set yet (set them once on the iPad)');
const solo = E.isSolo(x), mixed = !!E.isMixed && E.isMixed(x), added = [];
if (mixed) {
  // Mixed couples: each player as a man or a woman (as on their last night here, or as PlayByPoint has it; someone's
  // first guest is the other), with the partner they came with last time (or the guest they booked for) if both are here.
  // Nobody is guessed: whoever is not known yet is left for the staff to mark on the iPad.
  const here = {}, used = {};
  names.forEach(n => { here[n.toLowerCase()] = n; });
  const sex = k => gOf[k] || (extra[k] || {}).g || null;
  names.forEach(n => { const k = n.toLowerCase(), b = (extra[k] || {}).of; if (b && !sex(k) && sex(b)) gOf[k] = sex(b) === 'm' ? 'w' : 'm'; });
  names.forEach(n => {
    const k = n.toLowerCase();
    if (used[k]) return;
    used[k] = true;
    const ex = extra[k] || {}, last = mateOf[k];
    let m = ex.guest && !used[ex.guest] ? ex.guest : ex.of && !used[ex.of] && (extra[ex.of] || {}).guest === k ? ex.of : null;
    if (!m && last && here[last] && !used[last] && mateOf[last] === k) m = last;
    if (m && sex(k) && sex(m) && sex(k) === sex(m)) m = null;           // two men (or two women) do not make a couple
    const a = E.addTeam(x, [n], { g: sex(k) });
    if (a) added.push(n);
    if (m) {
      used[m] = true;
      const b = E.addTeam(x, [here[m]], { g: sex(m) });
      if (b) added.push(here[m]);
      if (a && b) E.linkCouple(x, a.id, b.id);
    }
  });
} else if (solo) names.forEach(n => { if (E.addTeam(x, [n])) added.push(n); });
else {
  // fixed partners: the couples who played together before stay together, the rest are paired in sign-up order
  const left = names.slice(), lower = s => s.toLowerCase(), take = n => { const i = left.map(lower).indexOf(lower(n)); if (i >= 0) left.splice(i, 1); return i >= 0; };
  pairs.slice().reverse().forEach(p => { if (left.map(lower).indexOf(lower(p[0])) >= 0 && left.map(lower).indexOf(lower(p[1])) >= 0) { take(p[0]); take(p[1]); if (E.addTeam(x, p)) added.push(p.join(' & ')); } });
  for (let i = 0; i < left.length; i += 2) { const t = left.slice(i, i + 2); if (E.addTeam(x, t)) added.push(t.join(' & ')); }
}
const per = E.formatOf(x).per, act = E.activeTeams(x).length;
if (act < per) return no('only ' + names.length + ' signed up, not enough for a court');
const stamp = Date.now(), up = {}, put = (base, diff) => Object.keys(diff).forEach(k => { up[k ? base + '/' + k : base] = diff[k]; });
const unmarked = mixed ? E.activeTeams(x).filter(t => !E.genderOf(x, t.id)).length : 0;
if (unmarked) {
  // Mixed couples with someone not yet known as a man or a woman: everyone goes on the list and the TVs show it,
  // and the staff mark who is who on the iPad, then press Start night.
  put(root + '/sessions/' + id + '/' + x.id, E.diffPaths(remote, x));
  up[root + '/live/' + id] = { sessionId: x.id, rev: stamp.toString(36) + Math.random().toString(36).slice(2, 6) };
  up[root + '/screens/ALL'] = { seriesId: id, at: stamp };
  const wait = (meta.name || id) + ': ' + names.length + ' players from PlayByPoint are on the list; ' + unmarked + (unmarked === 1 ? ' is' : ' are') + ' not marked yet as a man or a woman. Mark them on the iPad, then press Start night.';
  up[root + '/autostart/done/' + id] = today;
  up[root + '/autostart/last'] = note('yes', wait);
  up['__GATE__'] = gate();
  return { ok: 'yes', why: '', patch: JSON.stringify(up), players: String(names.length), session: x.id, summary: wait };
}
if (mixed) { const mw = E.mixedCount(x); if (mw.m < 2 || mw.w < 2) return no(mw.m + ' men and ' + mw.w + ' women signed up, not enough for a court'); }
x.date = today; x.month = today.slice(0, 7); x.start = now;
if (!E.startNight(x, { sit: [] })) return no('the night could not be started');
if (E.isWheel(x)) E.wheelRelease(x);
put(root + '/sessions/' + id + '/' + x.id, E.diffPaths(remote, x));
const rd = E.resultsDoc(x);
if (Object.keys(rd.entries || {}).length) put(root + '/results/' + id + '/' + x.month + '/' + x.id, E.diffPaths(null, rd));
up[root + '/live/' + id] = { sessionId: x.id, rev: stamp.toString(36) + Math.random().toString(36).slice(2, 6) };
up[root + '/screens/ALL'] = { seriesId: id, at: stamp };
const r1 = E.currentRound(x), sit = r1 ? (r1.sitting || []).length : 0;
const couples = mixed ? E.couplesOf(x).filter(c => c.m && c.w).length : 0;
const summary = (meta.name || id) + ': started with ' + names.length + ' players from PlayByPoint' + (mixed ? ' (' + couples + (couples === 1 ? ' couple' : ' couples') + ')' : solo ? '' : ' (' + added.length + ' teams)') + ' on courts ' + x.courts.join(', ') + (onBooked ? ' (as booked in PlayByPoint)' : '') + (sit ? ', ' + sit + ' sitting out round 1' : '') + '.';
up[root + '/autostart/done/' + id] = today;
up[root + '/autostart/last'] = note('yes', summary);
up['__GATE__'] = gate();
return { ok: 'yes', why: '', patch: JSON.stringify(up), players: String(names.length), session: x.id, summary: summary };
