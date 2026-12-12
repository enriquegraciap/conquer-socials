'use strict';
// The tournament day's draw and results (docs/tourney.js): who goes through, pool tables, changed results.
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../docs/tourney.js');

const W = (m, ph) => ({ r: 'W:' + m, ph }), L = (m, ph) => ({ r: 'L:' + m, ph }), P = (d, p) => ({ r: 'P:' + d + ':' + p, ph: 'Winner ' + p });
function draw() {
  const teams = {};
  ['Ana / Bea', 'Cai / Dee', 'Eve / Fay', 'Gus / Hal', 'Ian / Jon', 'Kim / Lou', 'Max / Ned'].forEach((n, i) => { teams['t' + (i + 1)] = { n, s: n, seed: i < 2 ? i + 1 : 0 }; });
  return { name: 'Test Cup', teams,
    divs: [{ id: 'm', name: 'Men', pools: [{ name: 'Pool A', teams: ['t1', 't3', 't4'] }, { name: 'Pool B', teams: ['t2', 't5', 't6', 't7'], ko: 'b3' }] }],
    matches: [
      { id: 'a1', div: 'm', time: '10:00', label: 'Pool A', pool: 'Pool A', a: 't1', b: 't3' },
      { id: 'a2', div: 'm', time: '11:00', label: 'Pool A', pool: 'Pool A', a: 't4', b: L('a1', 'Loser of 10:00 match') },
      { id: 'a3', div: 'm', time: '12:00', label: 'Pool A', pool: 'Pool A', a: 't4', b: W('a1', 'Winner of 10:00 match') },
      { id: 'b1', div: 'm', time: '10:00', label: 'Pool B', pool: 'Pool B', a: 't2', b: 't5' },
      { id: 'b2', div: 'm', time: '11:00', label: 'Pool B', pool: 'Pool B', a: 't6', b: 't7' },
      { id: 'b3', div: 'm', time: '12:00', label: 'Pool B final', pool: 'Pool B', a: W('b1', 'Winner of 10:00 match'), b: W('b2', 'Winner of 11:00 match') },
      { id: 'b4', div: 'm', time: '1:00', label: 'Pool B', pool: 'Pool B', a: L('b1', 'Loser of 10:00 match'), b: L('b2', 'Loser of 11:00 match') },
      { id: 'f', div: 'm', time: '2:00', label: 'Final', a: P('m', 'Pool A'), b: P('m', 'Pool B') }],
    boards: [{ id: 'm', name: 'Men', divs: ['m'] }] };
}
const res = (sets, ta, tb) => ({ sets, w: T.winnerOf(sets), ta, tb });

test('a score has a winner once two sets are won; one set each needs the tie-break', () => {
  assert.equal(T.winnerOf([[6, 4], [6, 3]]), 'a');
  assert.equal(T.winnerOf([[6, 4], [3, 6]]), '');
  assert.equal(T.winnerOf([[6, 4], [3, 6], [8, 10]]), 'b');
  assert.equal(T.winnerOf([[6, 4]]), '');
});

test('before any result the later matches show what they are waiting for', () => {
  const c = T.compute(draw(), {});
  assert.equal(c.byId.a2.b.ph, 'Loser of 10:00 match');
  assert.equal(c.byId.f.a.ph, 'Winner Pool A');
  assert.equal(c.byId.a1.a.name, 'Ana / Bea');
  assert.equal(c.byId.a1.a.seed, 1);
});

test('the loser of the first pool match plays next, the winner plays last', () => {
  const c = T.compute(draw(), { a1: res([[6, 2], [6, 2]], 't1', 't3') });
  assert.equal(c.byId.a2.b.id, 't3');
  assert.equal(c.byId.a3.b.id, 't1');
  assert.equal(c.pool('m', 'Pool A').winner, '', 'the pool is not decided yet');
});

test('a pool of three: best record wins; a three-way tie goes to sets won, then games won', () => {
  const d = draw();
  // t1 beats t3 2-0, t4 beats t3?? no: make it 1-1 each: t1 > t3, t3 > t4, t4 > t1
  const r = { a1: res([[6, 4], [6, 4]], 't1', 't3'), a2: res([[3, 6], [6, 4], [8, 10]], 't4', 't3'), a3: res([[6, 3], [6, 2]], 't4', 't1') };
  const p = T.compute(d, r).pool('m', 'Pool A');
  assert.ok(p.done);
  assert.deepEqual(p.rows.map(x => x.w), [1, 1, 1]);
  // sets won: t4 = 1 + 2 = 3, t1 = 2, t3 = 2  ->  t4 wins the pool; t1 and t3 then by games (t1 12+5=17, t3 8+10+1=19)
  assert.equal(p.winner, 't4');
  assert.deepEqual(p.rows.map(x => x.team.id), ['t4', 't3', 't1']);
  assert.equal(p.rows[1].gw, 19, 'the super tie-break counts as one game');
  // a clear winner needs no tie-break
  const p2 = T.compute(d, { a1: res([[6, 4], [6, 4]], 't1', 't3'), a2: res([[6, 0], [6, 0]], 't4', 't3'), a3: res([[2, 6], [2, 6]], 't4', 't1') }).pool('m', 'Pool A');
  assert.equal(p2.winner, 't1');
});

test('two teams level on wins: the match between them decides', () => {
  const d = draw();
  d.divs[0].pools[0].teams.push('t7');          // a pool of four, round robin: only some matches played
  d.matches.push({ id: 'a4', div: 'm', time: '1:00', label: 'Pool A', pool: 'Pool A', a: 't7', b: 't1' });
  const c = T.compute(d, { a1: res([[7, 6], [7, 6]], 't1', 't3'), a4: res([[6, 0], [6, 0]], 't7', 't1') });
  const rows = c.pool('m', 'Pool A').rows.map(x => x.team.id);
  assert.equal(rows[0], 't7');
  assert.ok(rows.indexOf('t1') < rows.indexOf('t3'), 't1 beat t3');
});

test('a knock-out pool is won by its final, and the final of the division waits for both pools', () => {
  const d = draw();
  const r = { b1: res([[6, 1], [6, 1]], 't2', 't5'), b2: res([[4, 6], [4, 6]], 't6', 't7') };
  let c = T.compute(d, r);
  assert.equal(c.byId.b3.a.id, 't2'); assert.equal(c.byId.b3.b.id, 't7');
  assert.equal(c.byId.b4.a.id, 't5'); assert.equal(c.byId.b4.b.id, 't6');
  assert.equal(c.pool('m', 'Pool B').winner, '');
  r.b3 = res([[6, 7], [6, 3], [10, 6]], 't2', 't7');
  c = T.compute(d, r);
  assert.equal(c.pool('m', 'Pool B').winner, 't2');
  assert.equal(c.byId.f.b.id, 't2');
  assert.equal(c.byId.f.a.ph, 'Winner Pool A');
});

test('a walkover counts as a win without sets', () => {
  const c = T.compute(draw(), { a1: { w: 'b', wo: true, ta: 't1', tb: 't3' } });
  assert.ok(c.byId.a1.done && c.byId.a1.wo);
  assert.equal(c.byId.a3.b.id, 't3');
  const rows = c.pool('m', 'Pool A').rows;
  assert.equal(rows[0].team.id, 't3'); assert.equal(rows[0].sw, 0);
});

test('changing an earlier result does not leave a later score on the wrong teams', () => {
  const d = draw();
  const r = { a1: res([[6, 2], [6, 2]], 't1', 't3'), a2: res([[6, 4], [6, 4]], 't4', 't3') };
  assert.ok(T.compute(d, r).byId.a2.done);
  r.a1 = res([[2, 6], [2, 6]], 't1', 't3');       // the first match is corrected: t3 won, so t1 is the loser now
  const c = T.compute(d, r);
  assert.equal(c.byId.a2.b.id, 't1');
  assert.ok(!c.byId.a2.done && c.byId.a2.stale, 'that result has to be typed again');
});

test('a court can be set before the match has a result', () => {
  const c = T.compute(draw(), { a1: { court: 4 } });
  assert.equal(c.byId.a1.court, 4);
  assert.ok(!c.byId.a1.done);
});

test('times sort through the day: 1:00 comes after 12:00', () => {
  assert.ok(T.minutes('1:00') > T.minutes('12:00'));
  assert.ok(T.minutes('2:30') > T.minutes('2:00'));
  assert.equal(T.clock('10:00'), '10:00 AM'); assert.equal(T.clock('12:00'), '12:00 PM'); assert.equal(T.clock('3:00'), '3:00 PM');
});

test('a set is first to 6, 6-5 after the tie-break at 5-5; one set each needs a super tie-break to 10', () => {
  assert.equal(T.checkSets([[6, 4], [6, 5]]), '');
  assert.equal(T.checkSets([[5, 6], [0, 6]]), '');
  assert.equal(T.checkSets([[6, 4], [5, 6], [10, 8]]), '');
  assert.equal(T.checkSets([[6, 4], [5, 6], [9, 11]]), '');
  assert.ok(/6-5/.test(T.checkSets([[7, 5], [6, 4]])), '7-5 is not a score here');
  assert.ok(/Set 2/.test(T.checkSets([[6, 4], [6, 6]])));
  assert.ok(/Set 1/.test(T.checkSets([[5, 4], [6, 2]])));
  assert.ok(/super tie-break/.test(T.checkSets([[6, 4], [5, 6]])));
  assert.ok(/super tie-break/.test(T.checkSets([[6, 4], [5, 6], [7, 5]])));
  assert.ok(/already decide/.test(T.checkSets([[6, 4], [6, 5], [10, 5]])));
  assert.ok(T.checkSets([[6, 4]]));
});

test('a score typed by the players counts until the director types one; a bad one is ignored', () => {
  const d = Object.assign(draw(), { date: '2026-12-12' });
  const sub = (sets, ta, tb) => ({ p: { sa: 1, sb: 1, at: 5, sets, ta, tb } });
  const subs = { '2026-12-12': { a1: sub([[6, 4], [5, 6], [10, 8]], 't1', 't3'), b1: sub([[6, 0], [6, 0]], 't2', 't5'), b2: sub([[9, 0], [6, 0]], 't6', 't7'), f: { p: 'x' } }, '2025-01-01': { a2: sub([[6, 0], [6, 0]], 't4', 't3') } };
  const res = T.merge(d, { b1: { sets: [[0, 6], [0, 6]], w: 'b', ta: 't2', tb: 't5' }, a1: { court: 3 } }, subs);
  const c = T.compute(d, res);
  assert.ok(c.byId.a1.done); assert.equal(c.byId.a1.w, 'a'); assert.equal(c.byId.a1.by, 'p'); assert.equal(c.byId.a1.court, 3);
  assert.deepEqual(c.byId.a1.sets, [[6, 4], [5, 6], [10, 8]]);
  assert.equal(c.byId.a2.b.id, 't3', 'the loser moves on, as with a result from the director');
  assert.equal(c.byId.b1.w, 'b', 'the director\'s result wins'); assert.equal(c.byId.b1.by, '');
  assert.ok(!c.byId.b2.done, 'a score that cannot be is ignored');
  assert.ok(!c.byId.a2.done, 'another day\'s scores are not this tournament\'s');
  assert.equal(T.subKey({ date: '2026-12-12' }), '2026-12-12'); assert.equal(T.subKey({}), 'day');
});

test('raffle: a ticket is drawn once, its owner stays in with the other tickets, and the wheel order never changes', () => {
  const tickets = ['Ana', 'Bea', 'Bea', 'Bea', 'Cai', 'Dee', 'Dee'];
  const fresh = T.raffle({ title: 'Rackets', tickets });
  assert.equal(fresh.left.length, 7);
  assert.equal(fresh.next, 0);
  assert.deepEqual(fresh.order.slice().sort((a, b) => a - b), [0, 1, 2, 3, 4, 5, 6], 'every ticket has its slice');
  const after = T.raffle({ tickets, draws: [{ i: 2, at: 1 }, { i: 2, at: 2 }, null, { i: 5, at: 3 }] });
  assert.deepEqual(after.draws.map(d => d.name), ['Bea', 'Dee'], 'the same ticket cannot be drawn twice');
  assert.deepEqual(after.left, [0, 1, 3, 4, 6], 'Bea and Dee stay in with their other tickets');
  assert.equal(after.next, 4, 'the next draw goes after the last one');
  assert.deepEqual(after.order, fresh.order);
  assert.equal(T.raffle(null).tickets.length, 0);
});
