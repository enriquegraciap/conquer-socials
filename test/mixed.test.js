'use strict';
// Mixed couples King's Court: couples sign up together (a man and a woman), play round 1 together, then split:
// every court has two men and two women and every pair is a man and a woman. The men's and women's tables are apart.
const test = require('node:test');
const assert = require('node:assert/strict');
const { E, rng, playRound, history } = require('./helpers.js');

function mixed(couples, courts, seed, opts) {
  const s = E.newSession(Object.assign({ seriesId: 'test', date: '2027-01-02', courts, seed: seed || 1, format: 'kings-mixed' }, opts || {}));
  for (let i = 1; i <= couples; i++) E.addCouple(s, 'Man ' + String(i).padStart(2, '0'), 'Woman ' + String(i).padStart(2, '0'));
  return s;
}
const g = (s, id) => s.teams[id].g;

// every court: two men and two women, each side one of each; nobody twice; everyone either plays or sits
function shape(s, r) {
  const seen = [];
  r.courts.forEach(c => {
    ['a', 'b'].forEach(side => {
      const ids = E.sideIds(c, side);
      assert.equal(ids.length, 2, `round ${r.n} court ${c.court}: two players on side ${side}`);
      assert.deepEqual(ids.map(id => g(s, id)).sort(), ['m', 'w'], `round ${r.n} court ${c.court}: side ${side} is a man and a woman`);
    });
    seen.push(...E.courtIds(c));
  });
  seen.push(...r.sitting);
  assert.equal(new Set(seen).size, seen.length, `round ${r.n}: nobody appears twice`);
  assert.equal(seen.length, E.activeTeams(s).length, `round ${r.n}: everyone is either playing or sitting`);
}

test('mixed: the format scores per player, two men and two women to a court', () => {
  const s = mixed(4, [6, 7]);
  assert.equal(s.format, 'kings-mixed');
  assert.equal(s.scoring, 'player');
  assert.ok(E.isMixed(s) && E.isSolo(s) && E.isLadder(s));
  assert.equal(E.activeTeams(s).length, 8);
  assert.deepEqual(E.mixedCount(s), { m: 4, w: 4 });
  const c = E.couplesOf(s);
  assert.equal(c.length, 4);
  c.forEach((x, i) => { assert.equal(s.teams[x.m].name, 'Man 0' + (i + 1)); assert.equal(s.teams[x.w].name, 'Woman 0' + (i + 1)); });
});

test('mixed, 8 couples on 4 courts: round 1 by couples, then winners up and losers down, always a man and a woman', () => {
  for (let seed = 1; seed <= 100; seed++) {
    const s = mixed(8, [4, 5, 6, 7], seed);
    E.startNight(s);
    const rand = rng(seed * 7);
    for (let n = 1; n <= 8; n++) playRound(s, rand);
    const h = history(s), top = 3;
    // round 1: each side is a couple that signed up together
    s.rounds[0].courts.forEach(c => ['a', 'b'].forEach(side => {
      const [x, y] = E.sideIds(c, side);
      assert.equal(s.teams[x].mate, y, `seed ${seed}: round 1 side ${side} on court ${c.court} is a couple`);
    }));
    s.rounds.forEach(r => { shape(s, r); assert.equal(r.courts.length, 4); assert.equal(r.sitting.length, 0); });
    Object.keys(h).forEach(id => {
      for (let i = 1; i < 9; i++) {
        const prev = h[id][i - 1], now = h[id][i];
        const want = Math.max(0, Math.min(top, prev.level + (prev.won ? 1 : -1)));
        assert.equal(now.level, want, `seed ${seed} round ${i + 1}: a ${prev.won ? 'winner' : 'loser'} on level ${prev.level} goes to level ${want}`);
        assert.notEqual(now.with, prev.with, `seed ${seed} round ${i + 1}: partners always split`);
      }
    });
    // the two winners of a court face each other in the next round (the man and the woman, on opposite sides)
    s.rounds.slice(0, 8).forEach((r, idx) => {
      r.courts.forEach(c => {
        const [w1, w2] = E.sideIds(c, c.w), next = s.rounds[idx + 1].courts.find(x => E.courtIds(x).includes(w1));
        assert.ok(E.sideOf(next, w2), `seed ${seed}: winners of round ${r.n} stay on one court`);
        assert.notEqual(E.sideOf(next, w1), E.sideOf(next, w2), `seed ${seed}: winners of round ${r.n} are opponents in round ${r.n + 1}`);
      });
    });
  }
});

test('mixed, 7 couples on 3 courts: one couple sits round 1, then one man and one woman sit each round, in turn', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const s = mixed(7, [5, 6, 7], seed);
    E.startNight(s);
    const r1 = E.currentRound(s);
    assert.equal(r1.sitting.length, 2, 'a couple sits round 1');
    assert.equal(s.teams[r1.sitting[0]].mate, r1.sitting[1], 'the two sitting in round 1 are a couple');
    const rand = rng(seed * 3);
    for (let n = 1; n <= 7; n++) playRound(s, rand);
    s.rounds.forEach(r => {
      shape(s, r);
      assert.equal(r.courts.length, 3);
      assert.deepEqual(r.sitting.map(id => g(s, id)).sort(), ['m', 'w'], `seed ${seed} round ${r.n}: a man and a woman sit`);
    });
    // in 7 rounds each of the 7 men (and of the 7 women) sits exactly once
    const sat = {};
    s.rounds.slice(0, 7).forEach(r => r.sitting.forEach(id => { sat[id] = (sat[id] || 0) + 1; }));   // (round 8 is drawn, not played)
    E.activeTeams(s).forEach(t => assert.equal(sat[t.id] || 0, 1, `seed ${seed}: ${t.name} sits once in 7 rounds`));
  }
});

test('mixed, more men than women: the extra men take turns sitting, courts stay mixed', () => {
  const s = mixed(5, [6, 7], 4);
  E.addTeam(s, ['Solo Man'], { g: 'm' });
  assert.deepEqual(E.mixedCount(s), { m: 6, w: 5 });
  E.startNight(s);
  const rand = rng(11);
  for (let n = 1; n <= 6; n++) playRound(s, rand);
  s.rounds.forEach(r => {
    shape(s, r);
    assert.equal(r.courts.length, 2);
    assert.equal(r.sitting.filter(id => g(s, id) === 'm').length, 2, `round ${r.n}: two men sit`);
    assert.equal(r.sitting.filter(id => g(s, id) === 'w').length, 1, `round ${r.n}: one woman sits`);
  });
  const soloSat = s.rounds.filter(r => r.sitting.some(id => s.teams[id].name === 'Solo Man')).length;
  assert.ok(soloSat >= 1 && soloSat <= 3, 'the man who came alone sits his share');
});

test('mixed: singles are paired man with woman for round 1, in the order they came', () => {
  const s = E.newSession({ seriesId: 'test', courts: [6, 7], seed: 3, format: 'kings-mixed' });
  E.addCouple(s, 'Luis', 'Ana');
  E.addTeam(s, ['Marco'], { g: 'm' });
  E.addTeam(s, ['Julia'], { g: 'w' });
  E.addTeam(s, ['Sam'], { g: 'm' });
  E.addCouple(s, '', 'Carla');                 // a woman who came alone, typed in the woman's box
  const c = E.couplesOf(s).map(x => [s.teams[x.m].name, s.teams[x.w].name].join(' & '));
  assert.deepEqual(c, ['Luis & Ana', 'Marco & Julia', 'Sam & Carla']);
  E.startNight(s);
  const r = E.currentRound(s), sides = r.courts.flatMap(x => [E.sideName(s, x, 'a'), E.sideName(s, x, 'b')]);
  assert.equal(r.sitting.length, 2);
  sides.forEach(nm => assert.ok(c.includes(nm), nm + ' plays round 1 as signed up'));
});

test('mixed: someone already on the list is not added twice, and a couple can be added around them', () => {
  const s = E.newSession({ seriesId: 'test', courts: [7], format: 'kings-mixed' });
  const first = E.addTeam(s, ['Ana'], { g: 'w' });
  assert.equal(first.g, 'w');
  const out = E.addCouple(s, 'Luis', 'Ana');
  assert.deepEqual(out.added.length, 1, 'only Luis is new');
  assert.equal(out.name, 'Luis & Ana');
  assert.equal(s.teams[first.id].mate, out.id, 'Ana is now Luis’s partner');
  assert.equal(E.addCouple(s, 'Luis', 'Ana'), null, 'nobody new: nothing added');
  assert.equal(E.addTeam(s, ['Luis'], { g: 'm' }), null);
  // a format without couples ignores the sex
  const k = E.newSession({ seriesId: 'test', courts: [7], format: 'kings-individual' });
  assert.equal(E.addTeam(k, ['Ana'], { g: 'w' }).g, undefined);
});

test('mixed: two already on the list become partners when typed as a couple; a new partner leaves the old one alone', () => {
  const s = E.newSession({ seriesId: 'test', courts: [7], format: 'kings-mixed' });
  const a = E.addTeam(s, ['Luis']), b = E.addTeam(s, ['Ana']);     // put on the list one by one, not marked (as the automatic start can)
  const out = E.addCouple(s, 'Luis', 'Ana');
  assert.deepEqual(out.added, [], 'nobody new');
  assert.equal(out.name, 'Luis & Ana');
  assert.deepEqual([s.teams[a.id].g, s.teams[b.id].g], ['m', 'w'], 'marked as the boxes say');
  assert.deepEqual([s.teams[a.id].mate, s.teams[b.id].mate], [b.id, a.id]);
  assert.equal(E.addCouple(s, 'Luis', 'Ana'), null, 'already partners: nothing to do');
  const c = E.addTeam(s, ['Bea'], { g: 'w' });
  E.linkCouple(s, a.id, c.id);
  assert.equal(s.teams[b.id].mate, undefined, 'Ana is on her own now');
  assert.deepEqual(E.couplesOf(s).map(x => [x.m && s.teams[x.m].name, x.w && s.teams[x.w].name]), [['Luis', 'Bea'], [null, 'Ana']]);
  // two women typed as a couple do not become partners (and Bea keeps Luis)
  assert.equal(E.addCouple(s, 'Ana', 'Bea'), null);
  assert.equal(s.teams[c.id].mate, a.id);
  // removed before the start: the partner is on their own
  E.removeTeam(s, a.id);
  assert.equal(s.teams[c.id].mate, undefined);
});

test('mixed: a late couple starts on the bottom court; a man who leaves is replaced by a man who was sitting', () => {
  const s = mixed(5, [5, 6], 9);
  E.startNight(s);
  const rand = rng(5);
  playRound(s, rand);
  const late = E.addCouple(s, 'Late Man', 'Late Woman');
  assert.equal(late.added.length, 2);
  playRound(s, rand);
  const r3 = E.currentRound(s);
  shape(s, r3);
  // the two who came late either play on the bottom court or sit (the round they arrived, everyone else had played)
  late.ids.forEach(id => {
    const c = r3.courts.find(x => E.courtIds(x).includes(id));
    if (c) assert.equal(c.level, 0, s.teams[id].name + ' starts on the bottom court');
  });
  // a man on court leaves: a sitting man (never a woman) takes his place
  const c0 = r3.courts[0], man = E.sideIds(c0, 'a').find(id => g(s, id) === 'm');
  const sittingMen = r3.sitting.filter(id => g(s, id) === 'm');
  const out = E.removeTeam(s, man);
  if (sittingMen.length) {
    assert.ok(sittingMen.includes(out.substitute), 'a man who was sitting steps in');
    shape(s, E.currentRound(s));
  } else assert.equal(out.voided, c0.court, 'no man free: the match is called off');
});

test('mixed: switching places only man for man, woman for woman', () => {
  const s = mixed(4, [6, 7], 2);
  E.startNight(s);
  const r = E.currentRound(s), [c0, c1] = r.courts;
  const m0 = E.sideIds(c0, 'a').find(id => g(s, id) === 'm'), w1 = E.sideIds(c1, 'a').find(id => g(s, id) === 'w');
  const m1 = E.sideIds(c1, 'b').find(id => g(s, id) === 'm');
  const no = E.swapPlaces(s, m0, w1);
  assert.equal(no.ok, false);
  assert.match(no.error, /man can only switch with a man/);
  assert.equal(E.swapPlaces(s, m0, m1).ok, true);
  shape(s, E.currentRound(s));
});

test('mixed: the results keep man or woman and the partner; the table splits into men and women', () => {
  const s = mixed(4, [6, 7], 6);
  E.startNight(s);
  const rand = rng(8);
  for (let n = 1; n <= 3; n++) playRound(s, rand);
  E.endNight(s);
  const doc = E.resultsDoc(s), keys = Object.keys(doc.entries);
  assert.equal(keys.length, 8);
  keys.forEach(k => {
    const e = doc.entries[k];
    assert.equal(e.g, /^Man/.test(e.name) ? 'm' : 'w');
    assert.equal(e.mate, e.name.replace(/^Man/, 'X').replace(/^Woman/, 'Man').replace(/^X/, 'Woman'), e.name + ' came with their partner');
  });
  const split = E.byGender(E.dayBoard(s));
  assert.equal(split.m.length, 4); assert.equal(split.w.length, 4); assert.equal(split.x.length, 0);
  assert.ok(split.m.every(r => /^Man/.test(r.name)) && split.w.every(r => /^Woman/.test(r.name)));
  assert.equal(split.m[0].rank, 1); assert.equal(split.w[0].rank, 1);
  // the month keeps them apart too
  const month = E.byGender(E.monthlyBoard({ a: doc, b: doc }));
  assert.equal(month.m.length, 4); assert.equal(month.w.length, 4);
  assert.equal(month.m[0].points, split.m[0].points * 2);
});

test('mixed: changing someone from man to woman counts from the next round drawn', () => {
  const s = E.newSession({ seriesId: 'test', courts: [7], seed: 4, format: 'kings-mixed' });
  E.addCouple(s, 'Alex', 'Bea'); E.addCouple(s, 'Cris', 'Dani');
  const dani = Object.values(s.teams).find(t => t.name === 'Dani'), cris = Object.values(s.teams).find(t => t.name === 'Cris');
  // typed into the wrong boxes: Cris is the woman and Dani the man
  assert.ok(E.setGender(s, cris.id, 'w').ok && E.setGender(s, dani.id, 'm').ok);
  assert.equal(E.setGender(s, cris.id, 'x').ok, false);
  const c = E.couplesOf(s).map(x => s.teams[x.m].name + ' & ' + s.teams[x.w].name);
  assert.deepEqual(c, ['Alex & Bea', 'Dani & Cris'], 'still a couple, the right way round');
  E.startNight(s);
  shape(s, E.currentRound(s));
});

test('mixed: no court until there are two men and two women', () => {
  const s = E.newSession({ seriesId: 'test', courts: [7], format: 'kings-mixed' });
  E.addTeam(s, ['M1'], { g: 'm' }); E.addTeam(s, ['M2'], { g: 'm' }); E.addTeam(s, ['M3'], { g: 'm' }); E.addTeam(s, ['W1'], { g: 'w' });
  E.startNight(s);
  assert.equal(s.status, 'live');
  assert.equal(E.currentRound(s), null, 'three men and one woman: no court yet');
  E.addTeam(s, ['W2'], { g: 'w' });
  const r = E.currentRound(s);
  assert.ok(r, 'the second woman arrives: round 1 is drawn');
  shape(s, r);
  assert.equal(r.sitting.length, 1);
});

test('a night started before it had enough teams draws round 1 when they arrive, or when courts are picked', () => {
  const s = E.newSession({ seriesId: 'test', courts: [7], format: 'kings-fixed' });
  E.addTeam(s, ['A', 'B']);
  E.startNight(s);
  assert.equal(E.currentRound(s), null);
  E.addTeam(s, ['C', 'D']);
  assert.ok(E.currentRound(s), 'the second team makes round 1');
  const t = E.newSession({ seriesId: 'test', courts: [], format: 'kings-fixed' });
  E.addTeam(t, ['A', 'B']); E.addTeam(t, ['C', 'D']);
  E.startNight(t);
  assert.equal(E.currentRound(t), null, 'no courts yet');
  const out = E.setCourts(t, [6, 7]);
  assert.ok(out.redrawn && E.currentRound(t), 'picking the courts makes round 1');
});
