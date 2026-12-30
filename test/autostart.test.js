'use strict';
// The automatic start's code step (tools/autostart/start.js), run here the way Make runs it: a body with `input`,
// with match.js in front of it and the app engine passed in as text.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const read = f => fs.readFileSync(__dirname + '/../' + f, 'utf8');
const matchSrc = read('tools/results-text/match.js').replace(/if \(typeof module[\s\S]*$/, '').replace(/^'use strict';\n/, '');
const code = matchSrc + '\n' + read('tools/autostart/start.js');
const engine = read('docs/engine.js');
const run = input => new Function('input', code)(Object.assign({ engine_src: engine, club: 'tempe', today: '2027-01-02', now: '11:45', start: '12:00' }, input));
const E = require('../docs/engine.js');

let cid = 100;
const customer = (first, last, extra) => Object.assign({ id: cid++, first_name: first, last_name: last }, extra || {});
const pool = list => list.map(c => JSON.stringify({ customer: c })).join('\n');
const prime = list => list.map(c => c.id).join('|');
const writes = out => ({ up: JSON.parse(out.patch) });      // (a new night is written whole, at its own path)

const mixedMeta = JSON.stringify({ name: 'Couples Kings Court', format: 'kings-mixed', scoring: 'player', courts: [4, 5] });

test('auto-start, a couples night with players nobody knows yet: everyone on the list, the night waits for the staff', () => {
  const list = [customer('Ana', 'Lopez'), customer('Luis', 'Perez'), customer('Carla', 'Ruiz'), customer('Bruno', 'Diaz')];
  const out = run({ series: 'couples', series_raw: mixedMeta, pool: pool(list), prime: prime(list), results_raw: '{}' });
  assert.equal(out.ok, 'yes', out.why);
  assert.match(out.summary, /4 players from PlayByPoint are on the list; 4 are not marked yet as a man or a woman\. Mark them on the iPad, then press Start night\./);
  const { up } = writes(out);
  assert.ok(up['tempe/live/couples'] && up['tempe/screens/ALL'], 'the TVs show the list');
  assert.equal(up['tempe/autostart/done/couples'], '2027-01-02');
  const s = E.normalize(up[Object.keys(up).find(k => /^tempe\/sessions\/couples\/[^/]+$/.test(k))]);
  assert.equal(s.status, 'setup', 'not started');
  assert.equal(E.teamList(s).length, 4);
});

test('auto-start, a couples night of regulars: men and women known from last time, couples kept, round 1 drawn', () => {
  const ana = customer('Ana', 'Lopez'), luis = customer('Luis', 'Perez'), carla = customer('Carla', 'Ruiz'), bruno = customer('Bruno', 'Diaz'), dana = customer('Dana', 'Moss'), eli = customer('Eli', 'Stone');
  const list = [ana, carla, luis, bruno, dana, eli];
  const e = (name, g, mate, pts) => ({ name, players: [name], g, mate, points: pts, wins: 1 });
  const results = { '2026-12': { s1: { date: '2026-12-26', rounds: 4, status: 'ended', entries: {
    a: e('Ana Lopez', 'w', 'Luis Perez', 10), b: e('Luis Perez', 'm', 'Ana Lopez', 9), c: e('Carla Ruiz', 'w', 'Bruno Diaz', 8), d: e('Bruno Diaz', 'm', 'Carla Ruiz', 7),
    f: e('Dana Moss', 'w', 'Eli Stone', 6), g: e('Eli Stone', 'm', 'Dana Moss', 5) } } } };
  const out = run({ series: 'couples', series_raw: mixedMeta, pool: pool(list), prime: prime(list), results_raw: JSON.stringify(results) });
  assert.equal(out.ok, 'yes', out.why);
  assert.match(out.summary, /started with 6 players from PlayByPoint \(3 couples\) on courts 4, 5, 2 sitting out round 1\./);
  const { up } = writes(out);
  const key = Object.keys(up).find(k => /^tempe\/sessions\/couples\/[^/]+$/.test(k));
  const s = E.normalize(up[key]);
  assert.equal(s.status, 'live');
  const r1 = E.currentRound(s);
  assert.equal(r1.courts.length, 1);
  r1.courts.forEach(c => ['a', 'b'].forEach(side => {
    const [x, y] = E.sideIds(c, side);
    assert.equal(s.teams[x].mate, y, 'each side of round 1 is a couple from last time');
    assert.deepEqual([s.teams[x].g, s.teams[y].g].sort(), ['m', 'w']);
  }));
  assert.equal(s.teams[r1.sitting[0]].mate, r1.sitting[1], 'the couple sitting out is a couple');
});

test('auto-start, a couples night: a guest is the partner of whoever booked the spot, and of the other sex', () => {
  const ana = customer('Ana', 'Lopez'), luis = customer('Luis', 'Perez'), carla = customer('Carla', 'Ruiz', { gender: 'female' });
  const list = [ana, luis, carla];
  const results = { '2026-12': { s1: { date: '2026-12-26', rounds: 4, status: 'ended', entries: {
    a: { name: 'Ana Lopez', players: ['Ana Lopez'], g: 'w', mate: 'Luis Perez', points: 3 }, b: { name: 'Luis Perez', players: ['Luis Perez'], g: 'm', mate: 'Ana Lopez', points: 3 } } } } };
  const out = run({ series: 'couples', series_raw: mixedMeta, pool: pool(list), prime: prime(list), guests: carla.id + ':1', results_raw: JSON.stringify(results) });
  assert.equal(out.ok, 'yes', out.why);
  assert.match(out.summary, /started with 4 players from PlayByPoint \(2 couples\)/);
  const { up } = writes(out);
  const s = E.normalize(up[Object.keys(up).find(k => /^tempe\/sessions\/couples\/[^/]+$/.test(k))]);
  const guest = Object.values(s.teams).find(t => t.name === 'Guest 1 of Carla'), c = Object.values(s.teams).find(t => t.name === 'Carla Ruiz');
  assert.equal(guest.g, 'm');
  assert.equal(c.g, 'w', 'from PlayByPoint');
  assert.equal(guest.mate, c.id);
});

test('auto-start, any other social is as before: four players on their own start an individual night', () => {
  const list = [customer('Ana', 'Lopez'), customer('Luis', 'Perez'), customer('Carla', 'Ruiz'), customer('Bruno', 'Diaz')];
  const meta = JSON.stringify({ name: 'Open Play', format: 'kings-individual', scoring: 'player', courts: [3] });
  const out = run({ series: 'open', series_raw: meta, pool: pool(list), prime: prime(list), results_raw: '{}' });
  assert.equal(out.ok, 'yes', out.why);
  assert.match(out.summary, /^Open Play: started with 4 players from PlayByPoint on courts 3\.$/);
  const none = run({ series: 'open', series_raw: meta, pool: '', prime: '', results_raw: '{}' });
  assert.equal(none.ok, 'no');
  assert.equal(none.why, 'nobody is signed up in PlayByPoint');
});

// PlayByPoint's answers for the courts (as the scenario passes them in): the program's sessions and the club's courts
const pbpCourts = JSON.stringify({ courts: [['k1', 'Court 1'], ['k2', 'Court 2'], ['k3', 'Court 3'], ['k6', 'Court 6'], ['k7', 'Court 7'], ['kev', 'Events']].map(([id, name]) => ({ id, name })) });
const pbpSessions = list => JSON.stringify({ sessions: list.map(([date, start, courts]) => ({ id: 's-' + date + '-' + start, date, start_time: start, court_ids: courts })) });
const lastNight = (courts, date, status) => { const p = E.newSession({ seriesId: 'taco', seriesName: 'Taco Night', format: 'kings-individual', scoring: 'player', date: date || '2026-12-22', courts }); p.status = status || 'live'; return p; };
const taco = JSON.stringify({ name: 'Taco Night', format: 'kings-individual', scoring: 'player' });
const thirteen = () => ['Ana', 'Luis', 'Carla', 'Bruno', 'Dana', 'Eli', 'Fer', 'Gil', 'Hana', 'Ivo', 'Jo', 'Kai', 'Lea'].map(n => customer(n, 'Test'));
const lehi = (prev, sessions, more) => { const list = thirteen();
  return run(Object.assign({ club: 'lehi', series: 'taco', series_raw: taco, today: '2027-01-05', now: '18:45', start: '19:00', pool: pool(list), prime: prime(list), results_raw: '{}',
    live_raw: prev ? JSON.stringify({ sessionId: prev.id }) : '{}', prev_raw: prev ? JSON.stringify(prev) : 'null', sessions_raw: sessions, courts_raw: pbpCourts }, more || {})); };
// tonight's night as written: whole at its own path, or (a night already set up) as changes to the one there
const nightOf = (out, base) => {
  const { up } = writes(out), whole = Object.keys(up).find(k => /^pub\/sessions\/taco\/[^/]+$/.test(k));
  if (whole) return E.normalize(up[whole]);
  const s = JSON.parse(JSON.stringify(base)), pre = 'pub/sessions/taco/' + base.id + '/';
  Object.keys(up).filter(k => k.indexOf(pre) === 0).forEach(k => { const path = k.slice(pre.length).split('/'); let o = s;
    path.slice(0, -1).forEach(p => { if (!o[p] || typeof o[p] !== 'object') o[p] = {}; o = o[p]; });
    if (up[k] === null) delete o[path[path.length - 1]]; else o[path[path.length - 1]] = up[k]; });
  return E.normalize(s);
};

test('auto-start, courts: the night is on the courts booked for it in PlayByPoint, not on the last night\'s', () => {
  // the last night shown in the app was set up on one court and never played; PlayByPoint has courts 1, 2 and 6 booked
  const sessions = pbpSessions([['2027-01-12', '19:00', ['k2', 'k3']], ['2027-01-05', '12:00', ['k7']], ['2027-01-05', '19:00', ['k1', 'k2', 'k6', 'kev']]]);
  const out = lehi(lastNight([2]), sessions);
  assert.equal(out.ok, 'yes', out.why);
  assert.equal(out.summary, 'Taco Night: started with 13 players from PlayByPoint on courts 1, 2, 6 (as booked in PlayByPoint), 1 sitting out round 1.');
  const s = nightOf(out);
  assert.deepEqual(s.courts, [1, 2, 6], 'from the lowest up to King\u2019s Court');
  assert.deepEqual(E.currentRound(s).courts.map(c => c.court).sort(), [1, 2, 6]);
});

test('auto-start, courts: the same courts as last time keep last time\'s order (and King\u2019s Court)', () => {
  const out = lehi(lastNight([6, 2]), pbpSessions([['2027-01-05', '19:00', ['k2', 'k6']]]));
  assert.equal(out.ok, 'yes', out.why);
  assert.deepEqual(nightOf(out).courts, [6, 2]);
  assert.match(out.summary, /on courts 6, 2 \(as booked in PlayByPoint\), 5 sitting out round 1\.$/);
});

test('auto-start, courts: with nothing booked in PlayByPoint, the last night\'s courts as before; a night set up today keeps its courts', () => {
  for (const sessions of [pbpSessions([['2027-01-05', '19:00', []]]), pbpSessions([]), '', undefined]) {
    const out = lehi(lastNight([6, 2]), sessions);
    assert.equal(out.ok, 'yes', out.why);
    assert.deepEqual(nightOf(out).courts, [6, 2]);
    assert.doesNotMatch(out.summary, /as booked/);
  }
  const set = lastNight([7, 3], '2027-01-05', 'setup'), ready = lehi(set, pbpSessions([['2027-01-05', '19:00', ['k1', 'k2', 'k6']]]));
  assert.equal(ready.ok, 'yes', ready.why);
  assert.deepEqual(nightOf(ready, set).courts, [7, 3], 'the staff chose these on the iPad');
  assert.equal(nightOf(ready, set).status, 'live');
  assert.match(ready.summary, /on courts 7, 3, 5 sitting out round 1\.$/);
  const bare = lastNight([], '2027-01-05', 'setup'), empty = lehi(bare, pbpSessions([['2027-01-05', '19:00', ['k6', 'k1']]]));
  assert.equal(empty.ok, 'yes', empty.why);
  assert.deepEqual(nightOf(empty, bare).courts, [1, 6], 'a night set up without courts takes the booked ones');
  assert.match(empty.summary, /on courts 1, 6 \(as booked in PlayByPoint\)/);
  const none = lehi(null, pbpSessions([['2027-01-05', '19:00', ['k3', 'k1', 'k2']]]));
  assert.deepEqual(nightOf(none).courts, [1, 2, 3], 'a social never played before starts on its booked courts');
});
