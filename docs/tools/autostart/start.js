// Published for the Make scenario "Socials auto-start" (built by tools/autostart/build.js; do not edit here).
var PARTICLES = { al: 1, el: 1, bin: 1, ibn: 1, de: 1, del: 1, la: 1, da: 1, van: 1, von: 1 };
function fold(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
}
function norm(s) { return fold(s); }
function parts(s) {
  var t = fold(s).split(' ').filter(Boolean), out = t.filter(function (w) { return !PARTICLES[w]; });
  return out.length < 2 ? t : out;
}
function bare(w) { return w.length >= 6 && (w.slice(0, 2) === 'al' || w.slice(0, 2) === 'el') ? w.slice(2) : w; }
function lev(a, b) {
  if (a === b) return 0;
  var prev = [], i, j;
  for (j = 0; j <= b.length; j++) prev[j] = j;
  for (i = 1; i <= a.length; i++) {
    var cur = [i];
    for (j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
function skeleton(w) {
  var rest = w.slice(1).replace(/[aeiouyh]/g, '').replace(/[qgc]/g, 'k').replace(/z/g, 's').replace(/(.)\1+/g, '$1');
  return w[0].replace(/[qgc]/, 'k').replace('z', 's') + rest;
}
function alikeAsWritten(a, b) {
  if (a === b) return 1;
  var short = Math.min(a.length, b.length), d = lev(a, b), n = a.length;
  if (n === b.length && n >= 4 && a.slice(0, -1) === b.slice(0, -1) && /[ao]/.test(a[n - 1]) && /[ao]/.test(b[n - 1])) return 0;
  if (short >= 6 && d <= 1) return 0.92;
  if (short >= 6 && d <= 2) return 0.86;
  if (short >= 4 && d <= 2 && skeleton(a) === skeleton(b)) return d <= 1 ? 0.9 : 0.86;
  if (short >= 3 && (a.indexOf(b) === 0 || b.indexOf(a) === 0)) return short >= 4 ? 0.8 : 0.7;
  if (short === 1 && a[0] === b[0]) return 0.5;
  return 0;
}
function alike(a, b) {
  if (!a || !b) return 0;
  var s = alikeAsWritten(a, b), a2 = bare(a), b2 = bare(b);
  if (a2 !== a || b2 !== b) s = Math.max(s, 0.97 * alikeAsWritten(a2, b), 0.97 * alikeAsWritten(a, b2), 0.97 * alikeAsWritten(a2, b2));
  return s;
}
function nameScore(a, b) {
  var fa = fold(a), fb = fold(b);
  if (!fa || !fb) return 0;
  if (fa === fb) return 100;
  var p = parts(a), c = parts(b);
  if (p.join(' ') === c.join(' ')) return 99;
  if (p.slice().sort().join(' ') === c.slice().sort().join(' ')) return 97;
  if (p.length < 2 || c.length < 2) return 0;
  var best = function (x, list) { return list.reduce(function (m, w) { return Math.max(m, alike(x, w)); }, 0); };
  var first = alike(p[0], c[0]), last = Math.max(best(p[p.length - 1], c.slice(1)), best(c[c.length - 1], p.slice(1)));
  var straight = first >= 0.7 && last >= 0.8 ? first * last : first === 1 && last === 0.5 ? 0.62 : 0;
  var f2 = alike(p[0], c[c.length - 1]), l2 = alike(p[p.length - 1], c[0]), turned = f2 >= 0.86 && l2 >= 0.86 ? f2 * l2 * 0.96 : 0;
  var ja = p.join(''), jb = c.join(''), whole = p.length !== c.length && Math.max(ja.length, jb.length) >= 9 && lev(ja, jb) <= 2 ? 0.78 : 0;
  var s = Math.max(straight, turned, whole);
  return s ? Math.round(60 + 36 * s) : 0;
}
function matchPlayers(names, customers) {
  var cands = (customers || []).filter(function (c) { return c && fold(c.name); });
  var matched = [], skipped = [], used = {};
  var tail = function (p) { return String(p || '').replace(/\D/g, '').slice(-9); };
  (names || []).forEach(function (name) {
    if (parts(name).length < 2) return skipped.push({ name: name, why: 'only one name' });
    var scored = cands.map(function (c) { return { c: c, s: nameScore(name, c.name) }; }).filter(function (x) { return x.s > 0; }).sort(function (a, b) { return b.s - a.s; });
    if (!scored.length) return skipped.push({ name: name, why: 'no customer with a name like that' });
    var top = scored[0].s, near = scored.filter(function (x) { return top >= 99 ? x.s >= 99 : x.s >= top - 6; }), phones = {};
    near.forEach(function (x) { if (tail(x.c.phone)) phones[tail(x.c.phone)] = true; });
    if (Object.keys(phones).length > 1) return skipped.push({ name: name, why: near.length + ' customers with a name like that: ' + near.slice(0, 3).map(function (x) { return x.c.name; }).join(', ') });
    var pick = near.filter(function (x) { return x.c.phone; })[0] || near[0];
    var key = tail(pick.c.phone) || String(pick.c.email || '').toLowerCase() || 'id:' + pick.c.id;
    if (used[key]) return skipped.push({ name: name, why: 'same customer as ' + used[key] });
    used[key] = name;
    matched.push({ name: name, customer: pick.c, how: fold(name) === fold(pick.c.name) ? 'exact' : 'close: ' + pick.c.name, score: pick.s });
  });
  return { matched: matched, skipped: skipped };
}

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
if (prev && prev.date === today && prev.status !== 'setup' && !prev.discarded) return no('a night was already started today');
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
    const e = en[k] || {}, nk = String(e.name || '').toLowerCase();
    if (nk && (e.g === 'm' || e.g === 'w')) gOf[nk] = e.g;
    if (nk) mateOf[nk] = String(e.mate || '').toLowerCase(); });
}));
const appName = {};
try {
  const m = matchPlayers(Object.keys(regular), customers);
  (m.matched || []).forEach(x => { if (x.customer && !appName[x.customer.id]) appName[x.customer.id] = x.name; });
} catch (e) {  }
const names = [], seen = {};
const guests = {}, extra = {};
String(input.guests || '').split('|').forEach(g => { const m = /^(.+):(\d+)$/.exec(g); if (m) guests[m[1]] = Number(m[2]); });
const sexOf = v => /^(m|male|man|men)$/i.test(v) ? 'm' : /^(f|female|w|woman|women)$/i.test(v) ? 'w' : null;
customers.forEach(c => { const n = appName[c.id] || c.name, k = n.toLowerCase(); if (!seen[k]) { seen[k] = true; names.push(n); extra[k] = { g: sexOf(c.sex) }; }
  for (let g = 1; g <= (guests[c.id] || 0) && g <= 7; g++) { const gn = 'Guest ' + g + ' of ' + n.split(' ')[0]; if (!seen[gn.toLowerCase()]) { seen[gn.toLowerCase()] = true; names.push(gn); extra[gn.toLowerCase()] = { of: k };
    if (g === 1 && extra[k] && !extra[k].guest) extra[k].guest = gn.toLowerCase(); } } });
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
let x, remote = null;
if (prev && prev.date === today && prev.status === 'setup' && !prev.discarded) { x = prev; remote = E.clone(prev); if (!(x.courts && x.courts.length) && booked.length) x.courts = booked.slice(); }
else x = E.newSession({ seriesId: id, seriesName: meta.name || '', format: meta.format, scoring: meta.scoring, date: today,
  courts: booked.length ? booked : prev && prev.courts && prev.courts.length ? prev.courts : (meta.courts || []), round1: prev ? prev.round1 : 'random', setTo: prev ? prev.setTo : 4, day: meta.day });
const onBooked = booked.length > 0 && JSON.stringify((x.courts || []).map(Number)) === JSON.stringify(booked);
if (!x.courts || !x.courts.length) return no('the social has no courts set yet (set them once on the iPad)');
const solo = E.isSolo(x), mixed = !!E.isMixed && E.isMixed(x), added = [];
if (mixed) {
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
    if (m && sex(k) && sex(m) && sex(k) === sex(m)) m = null;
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
  const left = names.slice(), lower = s => s.toLowerCase(), take = n => { const i = left.map(lower).indexOf(lower(n)); if (i >= 0) left.splice(i, 1); return i >= 0; };
  pairs.slice().reverse().forEach(p => { if (left.map(lower).indexOf(lower(p[0])) >= 0 && left.map(lower).indexOf(lower(p[1])) >= 0) { take(p[0]); take(p[1]); if (E.addTeam(x, p)) added.push(p.join(' & ')); } });
  for (let i = 0; i < left.length; i += 2) { const t = left.slice(i, i + 2); if (E.addTeam(x, t)) added.push(t.join(' & ')); }
}
const per = E.formatOf(x).per, act = E.activeTeams(x).length;
if (act < per) return no('only ' + names.length + ' signed up, not enough for a court');
const stamp = Date.now(), up = {}, put = (base, diff) => Object.keys(diff).forEach(k => { up[k ? base + '/' + k : base] = diff[k]; });
const unmarked = mixed ? E.activeTeams(x).filter(t => !E.genderOf(x, t.id)).length : 0;
if (unmarked) {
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
