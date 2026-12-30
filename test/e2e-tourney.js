'use strict';
// Browser check of the tournament day (start tools/mock-server.js first):
//   node test/e2e-tourney.js
//   The director types scores on one iPad; winners move on by themselves; each TV shows a division's board and follows.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const BASE = 'http://localhost:8787', DB = BASE + '/db';
const W = (m, ph) => ({ r: 'W:' + m, ph }), L = (m, ph) => ({ r: 'L:' + m, ph }), P = (d, p) => ({ r: 'P:' + d + ':' + p, ph: 'Winner ' + p });
const teams = {};
['Ana Ruiz / Bea Sol', 'Cai Vega / Dee Luna', 'Eve Mar / Fay Rios', 'Gus Paz / Hal Cruz', 'Ian Rey / Jon Gil', 'Kim Leon / Lou Mora', 'Max Soto / Ned Vera', 'Oto Diaz / Pau Lima']
  .forEach((n, i) => { teams['t' + (i + 1)] = { n, s: n.split(' / ').map(x => x.split(' ')[1]).join(' / '), seed: i < 2 ? i + 1 : 0 }; });
const def = { name: 'Test Cup', courts: 4, teams,
  divs: [{ id: 'm', name: 'Men', tag: 'MEN', color: '#12508f', pools: [{ name: 'Pool A', teams: ['t1', 't3', 't4'] }] }, { id: 'w', name: 'Women', tag: 'WOM', color: '#b8306f', teams: ['t5', 't6', 't7', 't8'] }],
  matches: [
    { id: 'a1', div: 'm', time: '10:00', label: 'Pool A', pool: 'Pool A', a: 't1', b: 't3' },
    { id: 'a2', div: 'm', time: '11:00', label: 'Pool A', pool: 'Pool A', a: 't4', b: L('a1', 'Loser of 10:00 match') },
    { id: 'a3', div: 'm', time: '12:00', label: 'Pool A', pool: 'Pool A', a: 't4', b: W('a1', 'Winner of 10:00 match') },
    { id: 'mf', div: 'm', time: '1:00', label: 'Final', a: P('m', 'Pool A'), b: 't2' },
    { id: 's1', div: 'w', time: '10:00', label: 'Semifinal 1', a: 't5', b: 't6' },
    { id: 's2', div: 'w', time: '10:00', label: 'Semifinal 2', a: 't7', b: 't8' },
    { id: 'wf', div: 'w', time: '11:00', label: 'Final', a: W('s1', 'Winner semifinal 1'), b: W('s2', 'Winner semifinal 2') }],
  boards: [{ id: 'm', name: 'Men', divs: ['m'] }, { id: 'w', name: 'Women', divs: ['w'] }] };
const head = { name: 'Test Cup', on: true, boards: def.boards.map(b => ({ id: b.id, name: b.name })) };

(async () => {
  const browser = await chromium.launch(), errors = [];
  const step = m => console.log('  ' + m);
  await fetch(BASE + '/__reset');
  await fetch(DB + '/.json', { method: 'PATCH', body: JSON.stringify({ 'gate/test-key': Date.now(), 'pub/tourney/head': head, 'pub/tourney/def': def, 'pub/tourney/rev': 1,
    'pub/series/s1': { name: 'Taco Tuesday', format: 'kings-fixed', created: '2026-12-01' }, 'pub/series/s2': { name: 'Date Night', format: 'kings-fixed', created: '2026-12-01' } }) });
  const db = async p => (await fetch(DB + '/' + p + '.json')).json();
  const page = async (url, vp) => { const p = await (await browser.newContext({ viewport: vp || { width: 1180, height: 820 } })).newPage(); p.on('pageerror', e => errors.push(url + ': ' + e)); await p.goto(url); return p; };

  // the socials page has a way in, and it carries the admin key along
  const home = await page(BASE + '/?db=' + DB + '#k=test-key');
  await home.waitForSelector('#openTourney');
  await home.click('#openTourney');
  await home.waitForSelector('.tm');
  assert.ok(/\/tourney\//.test(home.url()), 'the scoring page opened');
  assert.equal(await home.locator('.tm').count(), 7, 'every match of the day is listed');
  assert.equal(await home.locator('#tcount').textContent(), '0 of 7 matches played');
  step('the socials page opens tournament scoring, with all 7 matches in order of play');

  const ipad = home;
  const card = id => ipad.locator(`.tm[data-match="${id}"]`);
  const type = async (id, sets) => {
    const ins = card(id).locator('input.sc'), flat = [0, 1, 2].map(i => (sets[i] || ['', ''])[0]).concat([0, 1, 2].map(i => (sets[i] || ['', ''])[1]));
    for (let i = 0; i < 6; i++) await ins.nth(i).fill(String(flat[i]));
  };
  const save = async id => { await card(id).locator('[data-save]').click(); };

  // a match that is still waiting for its teams cannot be scored
  assert.equal(await card('a2').locator('input.sc').count(), 0, 'no boxes while a team is not known');
  assert.ok((await card('a2').textContent()).includes('Loser of 10:00 match'));

  // one set each without a tie-break is not a result
  await type('a1', [[6, 4], [3, 6]]); await save('a1');
  await ipad.waitForSelector('.toast');
  assert.ok((await ipad.locator('.toast').textContent()).includes('tie-break'));
  assert.equal(await db('pub/tourney/m/a1'), null, 'nothing was saved');
  await type('a1', [[6, 4], [3, 6], [10, 8]]); await save('a1');
  await ipad.waitForSelector('.tm[data-match="a1"].done');
  // (the match cards keep their look: their style is only for cards on this page, not for the TV's court names)
  assert.deepEqual(await ipad.evaluate(() => ['a1', 'a2'].map(id => { const cs = getComputedStyle(document.querySelector('.tms .tm[data-match="' + id + '"]')); return [cs.backgroundColor, cs.borderLeftWidth, cs.borderTopLeftRadius, cs.paddingLeft].join(' '); })),
    ['rgb(244, 249, 246) 8px 10px 14px', 'rgb(255, 255, 255) 8px 10px 14px'], 'a played match is a pale green card, one still to play a white one');
  assert.deepEqual((await db('pub/tourney/m/a1')).sets, [[6, 4], [3, 6], [10, 8]]);
  assert.equal((await db('pub/tourney/m/a1')).w, 'a');
  assert.ok((await card('a2').textContent()).includes('Eve Mar / Fay Rios'), 'the loser is in the 11:00 match');
  assert.ok((await card('a3').textContent()).includes('Ana Ruiz / Bea Sol'), 'the winner is in the 12:00 match');
  step('a score needs a winner; once saved, the winner and the loser move on to their next matches');

  // a TV on the Men board follows
  const tv = await page(BASE + '/tv/?db=' + DB + '&t=m', { width: 1920, height: 1080 });
  await tv.waitForSelector('.tboard .tpool');
  assert.equal(await tv.locator('#bartitle').textContent(), 'Men');
  assert.ok((await tv.locator('.tpm[data-match="a1"]').textContent()).includes('10'), 'the tie-break is on the board');
  await card('a2').locator('.cbtn[data-court="2"]').click();
  await ipad.waitForSelector('.tm[data-match="a2"].inplay');
  assert.ok((await card('a2').locator('.playing').textContent()).includes('Court 2'), 'the card says where the match is being played');
  assert.ok(await ipad.locator('.tcourt[data-court="2"].on').count() === 1 && await ipad.locator('.tcourt.on').count() === 1, 'and so does the list of courts');
  assert.ok(await card('s1').locator('.cbtn[data-court="2"]').isDisabled(), 'a court in use cannot be given to another match');
  assert.ok(await card('s1').locator('.cbtn[data-court="3"]').isEnabled());
  await tv.waitForFunction(() => (document.querySelector('.tpm[data-match="a2"]') || {}).textContent.includes('Court 2'), null, { timeout: 15000 });
  await type('a2', [[6, 1], [6, 2]]); await save('a2');
  await ipad.waitForSelector('.tm[data-match="a2"].done');
  assert.equal(await ipad.locator('.tcourt.on').count(), 0, 'a finished match frees its court');
  await type('a3', [[2, 6], [4, 6]]); await save('a3');
  await ipad.waitForSelector('.tm[data-match="a3"].done');
  await tv.waitForFunction(() => !!document.querySelector('.tpool.decided'), null, { timeout: 15000 });
  assert.equal(await tv.locator('.tstand tr.top td.l').textContent(), '1Ruiz / Sol', 'the pool winner is first, in gold');
  assert.ok((await tv.locator('.tcard[data-match="mf"]').textContent()).includes('Ana Ruiz / Bea Sol'), 'and is in the final');
  const fit = await tv.evaluate(() => { const e = document.querySelector('.tboard'); return { over: e.scrollHeight - e.clientHeight, cut: [...e.querySelectorAll('.tname')].filter(x => x.scrollWidth > x.clientWidth + 1).length }; });
  assert.ok(fit.over <= 1 && fit.cut === 0, 'the board fits its screen and no name is cut');
  step('the TV board follows within seconds: court, scores, pool table, and the pool winner in the final');

  // changing a result that others depend on
  await card('a1').locator('[data-edit]').click();
  await type('a1', [[4, 6], [3, 6]]); await save('a1');
  await ipad.waitForFunction(() => document.querySelector('.tm[data-match="a2"] .warn'));
  assert.ok(!(await card('a2').getAttribute('class')).includes('done'), 'the match whose teams changed is to play again');
  step('correcting an earlier result puts the matches that depended on it back to "to play"');

  // walkover, clear, filter
  await ipad.click('[data-filter="w"]');
  assert.equal(await ipad.locator('.tm').count(), 3);
  await card('s1').getByText('Walkover').click();
  await card('s1').getByText('Leon / Mora').click();
  await ipad.waitForSelector('.tm[data-match="s1"].done');
  assert.equal((await db('pub/tourney/m/s1')).w, 'b');
  assert.ok((await card('wf').textContent()).includes('Kim Leon / Lou Mora'));
  ipad.once('dialog', d => d.accept());
  await card('s1').locator('[data-edit]').click();
  await card('s1').getByText('Clear result').click();
  await ipad.waitForFunction(() => !document.querySelector('.tm[data-match="s1"].done'));
  assert.equal(await db('pub/tourney/m/s1'), null);
  step('walkover, clear result and the division filter work');

  // without the admin key nothing is saved until it is typed
  const other = await page(BASE + '/tourney/?db=' + DB);
  await other.waitForSelector('.tm');
  const ins = other.locator('.tm[data-match="s2"] input.sc');
  for (const [i, v] of [[0, 6], [1, 6], [3, 2], [4, 3]]) await ins.nth(i).fill(String(v));
  await other.locator('.tm[data-match="s2"] [data-save]').click();
  await other.waitForSelector('#tkey');
  assert.equal(await db('pub/tourney/m/s2'), null);
  await other.fill('#tkey', 'test-key'); await other.keyboard.press('Enter');
  await other.waitForSelector('.tm[data-match="s2"].done');
  assert.equal((await db('pub/tourney/m/s2')).w, 'a');
  step('a device without the admin key is asked for it, then the score is saved');

  // the TV's main menu lists the boards, and the socials page can send a TV to one
  const tv2 = await page(BASE + '/tv/?db=' + DB, { width: 1920, height: 1080 });
  await tv2.waitForSelector('.tvmenu .pickbtn');
  assert.deepEqual(await tv2.evaluate(() => [...document.querySelectorAll('.pickbtn')].slice(0, 2).map(b => b.getAttribute('data-pick'))), ['@t:m', '@t:w']);
  await tv2.click('[data-pick="@t:w"]');
  await tv2.waitForSelector('.tboard .tcard');
  assert.equal(await tv2.locator('#bartitle').textContent(), 'Women');
  // a division that is a knock-out is drawn as a bracket: the final to the right of the semifinals, between them, joined by lines
  const box = id => tv2.locator('.tbcard[data-match="' + id + '"]').evaluate(e => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, m: (r.top + r.bottom) / 2 }; });
  const b1 = await box('s1'), b2 = await box('s2'), bf = await box('wf');
  assert.ok(bf.l > b1.r && bf.l > b2.r && b2.m > b1.m && Math.abs(bf.m - (b1.m + b2.m) / 2) < 3, 'the bracket: ' + JSON.stringify([b1, b2, bf]));
  assert.equal(await tv2.locator('.tbracket .tbj').count(), 1, 'one line joins the two semifinals to the final');
  assert.ok(await tv2.evaluate(() => { const e = document.querySelector('.tboard'); return e.scrollHeight <= e.clientHeight + 1 && e.scrollWidth <= e.clientWidth + 1; }), 'and it fits the screen');
  // the champions board: 1st, 2nd and 3rd of every division on one screen; def.show sends a board's TVs to it
  await fetch(DB + '/.json', { method: 'PATCH', body: JSON.stringify({ 'gate/test-key': Date.now(), 'pub/tourney/def/boards/2': { id: 'win', name: 'Champions', podium: true },
    'pub/tourney/def/divs/0/podium': [['W:mf'], ['L:mf'], ['R:m:Pool A:2']], 'pub/tourney/def/divs/1/podium': [['W:wf'], ['L:wf'], ['L:s1', 'L:s2']],
    'pub/tourney/def/show': { w: 'win' }, 'pub/tourney/m/s1': { w: 'a', sets: [[6, 2], [6, 3]], at: 1 }, 'pub/tourney/m/s2': { court: 3 }, 'pub/tourney/rev': 601 }) });
  await tv2.waitForSelector('.tboard.twin', { timeout: 15000 });
  assert.equal(await tv2.locator('#bartitle').textContent(), 'Champions');
  assert.equal(await tv2.locator('.twcard').count(), 2, 'a card per division');
  const wcard = tv2.locator('.twcard[data-div="w"]');
  assert.ok((await wcard.locator('.twfinal').textContent()).includes('Final still to be played'), 'a final not played yet says so');
  assert.ok((await wcard.locator('.p3').textContent()).includes('Kim Leon / Lou Mora'), 'the loser of a played semifinal is 3rd');
  assert.ok((await wcard.locator('.p3').textContent()).includes('In play \u00b7 Court 3'), 'and the other 3rd place waits for its match');
  await fetch(DB + '/.json', { method: 'PATCH', body: JSON.stringify({ 'gate/test-key': Date.now(), 'pub/tourney/m/s2': { w: 'b', sets: [[1, 6], [2, 6]], at: 2 }, 'pub/tourney/m/wf': { w: 'b', sets: [[4, 6], [6, 5], [7, 10]], at: 3 }, 'pub/tourney/rev': 602 }) });
  await tv2.waitForFunction(() => { const c = document.querySelector('.twcard[data-div="w"] .p1 .tname'); return c && c.textContent === 'Oto Diaz / Pau Lima'; }, null, { timeout: 15000 });
  assert.ok((await wcard.locator('.p2').textContent()).includes('Ian Rey / Jon Gil'));
  assert.equal(await wcard.locator('.p3 .tname').count(), 2, 'both losing semifinalists share 3rd place');
  assert.ok(await tv2.evaluate(() => { const e = document.querySelector('.tboard'); return e.scrollHeight <= e.clientHeight + 1 && e.scrollWidth <= e.clientWidth + 1; }), 'and it fits the screen');
  await fetch(DB + '/.json', { method: 'PATCH', body: JSON.stringify({ 'gate/test-key': Date.now(), 'pub/tourney/def/show': null, 'pub/tourney/m/s1': null, 'pub/tourney/m/s2': null, 'pub/tourney/m/wf': null, 'pub/tourney/rev': 603 }) });
  await tv2.waitForSelector('.tboard .tbracket', { timeout: 15000 });
  const code = await tv2.evaluate(() => document.getElementById('tvcode').textContent.replace('TV ', ''));
  const adm = await page(BASE + '/?db=' + DB + '#k=test-key');
  await adm.waitForSelector('#tvCode');
  await adm.fill('#tvCode', code); await adm.selectOption('#tvEvent', '@t:m'); await adm.click('#addTv');
  await tv2.waitForFunction(() => document.getElementById('bartitle').textContent === 'Men', null, { timeout: 20000 });
  step('the TV menu lists the boards first, and a TV can be sent to a board from the socials page');

  // def.send hands a board's TVs over to a social, once
  await fetch(DB + '/.json', { method: 'PATCH', body: JSON.stringify({ 'gate/test-key': Date.now(), 'pub/tourney/def/send': { m: { series: 's1', at: 5 } }, 'pub/tourney/rev': 604 }) });
  await tv2.waitForFunction(() => !document.body.classList.contains('mode-tourney') && /Taco Tuesday/.test(document.body.textContent), null, { timeout: 20000 });
  await adm.fill('#tvCode', code); await adm.selectOption('#tvEvent', '@t:m'); await adm.click('#addTv');
  await tv2.waitForFunction(() => document.getElementById('bartitle').textContent === 'Men', null, { timeout: 20000 });
  await tv2.waitForTimeout(5000);
  assert.equal(await tv2.locator('#bartitle').textContent(), 'Men', 'the board can be chosen on that TV again: the hand-over counts once');
  step('a board\'s TVs can be handed over to a social');

  // when the tournament is switched off, the TV goes back to its menu and the buttons are gone
  await fetch(DB + '/.json', { method: 'PATCH', body: JSON.stringify({ 'gate/test-key': Date.now(), 'pub/tourney/head/on': false }) });
  const tv3 = await page(BASE + '/tv/?db=' + DB, { width: 1280, height: 720 });
  await tv3.waitForSelector('.tvmenu .pickbtn');
  assert.equal(await tv3.locator('[data-pick^="@t:"]').count(), 0, 'no tournament buttons once it is over');

  assert.deepEqual(errors, [], 'no page errors');
  await browser.close();
  console.log('e2e-tourney: ok');
})().catch(e => { console.error(e); process.exit(1); });
