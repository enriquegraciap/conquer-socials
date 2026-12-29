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
