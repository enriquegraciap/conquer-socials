'use strict';
// Browser check of the tournament's page for players (start tools/mock-server.js first):
//   node test/e2e-tpub.js
//   A menu of the divisions with the whole order of play under it; a division opens its own page; results follow.
//   Players type their own score from the QR code on a TV; the TV's order of play greys out what has been played.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const BASE = 'http://localhost:8787', DB = BASE + '/db';
const W = (m, ph) => ({ r: 'W:' + m, ph }), P = (d, p) => ({ r: 'P:' + d + ':' + p, ph: 'Winner ' + p });
const teams = {};
['Ana Ruiz / Bea Sol', 'Cai Vega / Dee Luna', 'Eve Mar / Fay Rios', 'Gus Paz / Hal Cruz', 'Ian Rey / Jon Gil', 'Kim Leon / Lou Mora', 'Max Soto / Ned Vera', 'Oto Diaz / Pau Lima']
  .forEach((n, i) => { teams['t' + (i + 1)] = { n, s: n.split(' / ').map(x => x.split(' ')[1]).join(' / ') }; });
const def = { name: 'Test Cup', date: '2026-12-12', courts: 4, teams, theme: { head: '#0f4a2e', bg: '#fbf7ee', accent: '#8f1d21' },
  rules: [['Match format', 'best of 3 sets.'], ['Pools of 3', 'best record wins.']],
  divs: [{ id: 'm', name: 'Men', tag: 'MEN', color: '#12508f', info: '4 teams · a pool of 3 · then a final', note: 'The pool winner plays the final.', pools: [{ name: 'Pool A', teams: ['t1', 't3', 't4'] }] },
    { id: 'w', name: 'Women', tag: 'WOM', color: '#b8306f', info: '4 teams · semifinals and final', teams: ['t5', 't6', 't7', 't8'] }],
  matches: [
    { id: 'a1', div: 'm', time: '10:00', label: 'Pool A', pool: 'Pool A', a: 't1', b: 't3' },
    { id: 'a2', div: 'm', time: '11:00', label: 'Pool A', pool: 'Pool A', a: 't4', b: { r: 'L:a1', ph: 'Loser of 10:00 match' } },
    { id: 'a3', div: 'm', time: '12:00', label: 'Pool A', pool: 'Pool A', a: 't4', b: W('a1', 'Winner of 10:00 match') },
    { id: 'mf', div: 'm', time: '1:00', label: 'Final (star point)', a: P('m', 'Pool A'), b: 't2' },
    { id: 's1', div: 'w', time: '10:00', label: 'Semifinal 1', a: 't5', b: 't6' },
    { id: 's2', div: 'w', time: '10:00', label: 'Semifinal 2', a: 't7', b: 't8' },
    { id: 'wf', div: 'w', time: '11:00', label: 'Final (star point)', a: W('s1', 'Winner semifinal 1'), b: W('s2', 'Winner semifinal 2') }],
  boards: [{ id: 'm', name: 'Men', divs: ['m'] }, { id: 'order', name: 'Order of play', order: true }] };
const head = { name: 'Test Cup', on: true, boards: [{ id: 'm', name: 'Men' }, { id: 'order', name: 'Order of play' }] };

(async () => {
  // (the flags let a test page on another address load this site from localhost, as in e2e-key.js)
  const browser = await chromium.launch({ args: ['--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessRespectPreflightResults'] }), errors = [];
  const step = m => console.log('  ' + m);
  const put = body => fetch(DB + '/.json', { method: 'PATCH', body: JSON.stringify(Object.assign({ 'gate/test-key': Date.now() }, body)) });
  await fetch(BASE + '/__reset');
  await put({ 'pub/tourney/head': head, 'pub/tourney/def': def, 'pub/tourney/rev': 1 });
  const page = async url => { const p = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage(); p.on('pageerror', e => errors.push(url + ': ' + e)); await p.goto(url); return p; };

  // the menu first, then the whole order of play
  const p = await page(BASE + '/t/?db=' + DB);
  await p.waitForSelector('.tp-divs');
  assert.deepEqual(await p.locator('.tp-div b').allTextContents(), ['Men', 'Women'], 'a button for each division');
  assert.equal(await p.locator('.tp-top h1').textContent(), 'Test Cup');
  assert.ok((await p.locator('.tp-top p').textContent()).includes('Saturday, December 12'));
  assert.deepEqual(await p.locator('.tp-slot h3').allTextContents(), ['10:00 AM', '11:00 AM', '12:00 PM', '1:00 PM'], 'the order of play, by time');
  assert.equal(await p.locator('.tp-row').count(), 7, 'every match is listed');
  assert.equal(await p.locator('.tp-row .tp-star').count(), 2, 'the star point matches are marked');
  assert.ok(!(await p.locator('.tp-main').textContent()).includes('(star point)'), 'and not twice');
  assert.ok((await p.locator('.tp-row[data-match="a2"]').textContent()).includes('Loser of 10:00 match'));
  assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector('.tp-top')).backgroundColor), 'rgb(15, 74, 46)', 'the tournament\'s own colours');
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing runs off a phone');
  step('the menu has a button per division, with the whole order of play under it');

  // a division's own page, and back
  await p.click('[data-div="m"]');
  await p.waitForSelector('.tp-divname');
  assert.equal(await p.locator('.tp-divname').textContent(), 'Men');
  assert.ok((await p.locator('.tp-info').textContent()).includes('a pool of 3'));
  assert.deepEqual(await p.locator('.tp-team span').allTextContents(), ['Ana Ruiz / Bea Sol', 'Eve Mar / Fay Rios', 'Gus Paz / Hal Cruz'], 'the pool, with whole names');
  assert.equal(await p.locator('.tp-pm').count(), 3); assert.equal(await p.locator('.tp-card').count(), 1);
  assert.ok((await p.locator('.tp-note').textContent()).includes('pool winner'));
  assert.ok((await p.locator('.tp-rules').textContent()).includes('Pools of 3'));
  assert.ok(!(await p.locator('.tp-main').textContent()).includes('Oto Diaz'), 'only this division');
  await p.click('.tp-back');
  await p.waitForSelector('.tp-divs');
  await p.click('[data-div="w"]');
  await p.waitForSelector('.tp-divname');
  assert.equal(await p.locator('.tp-team').count(), 4); assert.equal(await p.locator('.tp-card').count(), 3);
  assert.ok(!(await p.locator('.tp-rules').textContent()).includes('Pools of 3'), 'no line about pools where there are none');
  await p.goBack();
  await p.waitForSelector('.tp-divs');
  step('a division opens its own page (pools, teams, its matches, its note), and Back returns to the menu');

  // results and courts from the director's iPad show up
  await put({ 'pub/tourney/m/a1': { sets: [[4, 6], [6, 3], [8, 10]], w: 'b', ta: 't1', tb: 't3', at: 1 }, 'pub/tourney/m/s1': { court: 2 }, 'pub/tourney/rev': 2 });
  const q = await page(BASE + '/t/?db=' + DB + '&d=m');
  await q.waitForSelector('.tp-divname');
  assert.equal(await q.locator('.tp-divname').textContent(), 'Men', '?d= opens a division');
  assert.equal(await q.locator('.tp-pm[data-match="a1"] .tp-side.won .tp-name').textContent(), 'Mar / Rios');
  assert.deepEqual(await q.locator('.tp-pm[data-match="a1"] .tp-side.won .tp-sets b').allTextContents(), ['6', '3', '10']);
  assert.deepEqual(await q.locator('.tp-team b').allTextContents(), ['1-0', '0-1', '0-0'], 'the pool table');
  assert.ok((await q.locator('.tp-pm[data-match="a2"]').textContent()).includes('Ruiz / Sol'), 'the loser moved on');
  await q.click('.tp-back');
  await q.waitForSelector('.tp-divs');
  assert.ok((await q.locator('.tp-row[data-match="s1"] .tp-court').textContent()).includes('Court 2'));
  assert.ok((await q.locator('.tp-main').textContent()).includes('1 of 7 matches played'));
  step('results, the pool table and the court show as the director enters them');

  // a player types the score of their own match: the QR code on a division's TV opens the page for it
  const db = async path => (await fetch(DB + '/' + path + '.json')).json();
  const tv = async id => { const t = await (await browser.newContext({ viewport: { width: 1920, height: 1080 } })).newPage(); t.on('pageerror', e => errors.push('tv ' + id + ': ' + e)); await t.goto(BASE + '/tv/?db=' + DB + '&t=' + id); return t; };
  const tvm = await tv('m');
  await tvm.waitForSelector('.tqr svg');
  const link = await tvm.locator('.tqr svg').getAttribute('data-qr');
  assert.ok(/[?&]d=score\.m$/.test(link), 'the QR code leads to typing a score for that board\'s division: ' + link);
  assert.ok(await tvm.locator('.tqr svg').evaluate(e => e.getBoundingClientRect().width >= 200), 'and is big enough to scan');
  assert.ok((await tvm.locator('.tqr').textContent()).includes('Enter your score'));
  const ph = await page(link);
  await ph.waitForSelector('.tp-pick');
  const picks = () => ph.locator('.tp-pick').evaluateAll(a => a.map(x => x.getAttribute('data-pick')));
  assert.deepEqual(await picks(), ['a2', 'a3'], 'the matches of that division that can be played and have no score');
  await ph.click('[data-f="all"]');
  assert.deepEqual(await picks(), ['s1', 's2', 'a2', 'a3'], 'or of every division');
  await ph.click('[data-pick="s1"]');
  await ph.waitForSelector('[data-form="s1"]');
  const fill = async vals => { for (const k of Object.keys(vals)) await ph.fill('[data-in="' + k + '"]', String(vals[k])); };
  await fill({ '00': 7, '01': 5, '10': 6, '11': 2 }); await ph.click('#check');
  assert.ok((await ph.locator('.tp-err').textContent()).includes('6-5'), 'a set is first to 6, or 6-5');
  await fill({ '00': 6, '01': 5, '10': 3, '11': 6 }); await ph.click('#check');
  assert.ok((await ph.locator('.tp-err').textContent()).includes('super tie-break'), 'one set each needs the super tie-break');
  assert.equal(await ph.inputValue('[data-in="00"]'), '6', 'what was typed stays');
  await fill({ '20': 10, '21': 7 }); await ph.click('#check');
  assert.ok((await ph.locator('#sure').textContent()).includes('Ian Rey / Jon Gil won'), 'it asks before sending');
  assert.equal(await db('pub/scores/tourney'), null, 'nothing is sent before that');
  await ph.click('#send');
  await ph.waitForSelector('#thanks');
  assert.ok((await ph.locator('#thanks').textContent()).includes('Ian Rey / Jon Gil won 6-5, 3-6, 10-7'));
  assert.deepEqual((await db('pub/scores/tourney/2026-12-12/s1/p')).sets, [[6, 5], [3, 6], [10, 7]]);
  assert.ok(!(await db('pub/tourney/m/s1')).w, 'a phone has no admin key: the director\'s results are not touched');
  assert.ok(await ph.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing runs off a phone');
  await ph.click('#thanks button');
  await ph.waitForSelector('.tp-pick');
  assert.ok(!(await picks()).includes('s1'), 'the match is no longer waiting for a score');
  step('a player scans the QR code on a TV, picks the match, types the sets, checks and sends the score');

  // every screen follows: the players' page, the order of play on a TV (played = greyed), the director's page
  const home = await page(BASE + '/t/?db=' + DB);
  await home.waitForSelector('.tp-row[data-match="s1"].done');
  assert.ok((await home.locator('.tp-row[data-match="wf"]').textContent()).includes('Rey / Gil'), 'the winner moves on to the final');
  assert.ok(await home.locator('#toScore').isVisible(), 'the page has a way in to typing a score too');
  const tvo = await tv('order');
  await tvo.waitForSelector('.trow[data-match="s1"].played');
  assert.equal(await tvo.locator('.trow').count(), 7, 'the order of play lists every match');
  assert.deepEqual(await tvo.locator('.trow.played').evaluateAll(a => a.map(x => x.getAttribute('data-match'))), ['a1', 's1'], 'played matches are greyed');
  assert.ok((await tvo.locator('.trow[data-match="s1"]').textContent()).includes('Played'));
  assert.ok((await tvo.locator('.trow[data-match="s1"]').textContent()).includes('6-5'));
  assert.ok(await tvo.evaluate(() => { const e = document.querySelector('.tboard'); return e.scrollHeight <= e.clientHeight + 1 && e.scrollWidth <= e.clientWidth + 1; }), 'the whole day fits the screen');
  assert.equal(await tvo.locator('.tqr').count(), 0);
  const dir = await page(BASE + '/tourney/?db=' + DB + '#k=test-key');
  await dir.waitForSelector('.tm[data-match="s1"].done .byp');
  step('the result shows on the players\' page, on the TV\'s order of play (greyed, "Played") and on the director\'s page');

  // a result typed after the page was opened greys out on the TV by itself; the director can correct a players' score
  await fetch(DB + '/.json', { method: 'PATCH', body: JSON.stringify({ 'pub/scores/tourney/2026-12-12/s2/p': { sa: 2, sb: 0, at: 9, sets: [[6, 1], [6, 2]], ta: 't7', tb: 't8' }, 'pub/live/tourney/ping': 9 }) });
  await tvo.waitForSelector('.trow[data-match="s2"].played', { timeout: 15000 });
  await dir.waitForSelector('.tm[data-match="s2"].done .byp', { timeout: 15000 });
  await dir.click('[data-edit="s1"]');
  const ins = dir.locator('.tm[data-match="s1"] input.sc');
  for (const [i, v] of [[0, 6], [1, 6], [2, ''], [3, 4], [4, 4], [5, '']]) await ins.nth(i).fill(String(v));
  await dir.click('[data-save="s1"]');
  await dir.waitForFunction(() => { const c = document.querySelector('.tm[data-match="s1"]'); return c && c.classList.contains('done') && !c.querySelector('.byp') && !c.querySelector('input'); });
  assert.deepEqual((await db('pub/tourney/m/s1')).sets, [[6, 4], [6, 4]]);
  assert.equal(await db('pub/scores/tourney/2026-12-12/s1'), null, 'the players\' score is gone: the director\'s is the result');
  // (an unusual score is kept only when the director presses Save twice)
  const a2 = dir.locator('.tm[data-match="a2"] input.sc');
  for (const [i, v] of [[0, 7], [1, 6], [3, 5], [4, 2]]) await a2.nth(i).fill(String(v));
  await dir.click('[data-save="a2"]');
  await dir.waitForSelector('.toast');
  assert.ok((await dir.locator('.toast').textContent()).includes('Press Save again'));
  assert.equal(await db('pub/tourney/m/a2'), null);
  await dir.click('[data-save="a2"]');
  await dir.waitForSelector('.tm[data-match="a2"].done');
  assert.deepEqual((await db('pub/tourney/m/a2')).sets, [[7, 5], [6, 2]]);
  step('the TV follows a new score by itself, and the director can correct a score the players typed');

  // no tournament on
  await put({ 'pub/tourney/head/on': false, 'pub/tourney/rev': 30 });
  const z = await page(BASE + '/t/?db=' + DB);
  await z.waitForSelector('.tp-empty');
  assert.ok((await z.locator('.tp-empty').textContent()).includes('no tournament'));
  step('with the tournament switched off the page says so');

  // the club's own address shows this page (wrap.js), and the director's page gives the link
  await put({ 'pub/tourney/head/on': true, 'pub/tourney/rev': 4 });
  const CLUB = 'http://club.test', w = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  w.on('pageerror', e => errors.push('wrap: ' + e));
  await w.route(CLUB + '/socials*', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html><html><body><script src="' + BASE + '/wrap.js"></script></body></html>' }));
  await w.goto(CLUB + '/socials?v=tournament&db=' + encodeURIComponent(DB));
  const inner = w.frameLocator('#cq-socials');
  await inner.locator('.tp-divs').waitFor();
  assert.ok(/\/t\/\?/.test(await w.locator('#cq-socials').getAttribute('src')), 'the wrapper opens t/');
  assert.equal(await w.title(), 'Tournament · Conquer Padel Club');
  await inner.locator('[data-div="w"]').click();
  await inner.locator('.tp-divname').waitFor();
  assert.ok(w.url().startsWith(CLUB + '/socials?v=tournament'), 'the address stays the club\'s');
  step('the club address with ?v=tournament shows the page, and stays the club\'s address');
  const d = await page(BASE + '/tourney/?db=' + DB + '#k=test-key');
  await d.waitForSelector('#tpublic a');
  assert.ok(/\/t\/\?db=/.test(await d.locator('#tpublic a').getAttribute('href')), 'the director\'s page links to it');

  // the short link: previews read its title and picture as they are; a person is sent on to the tournament page
  const fs = require('fs'), path = require('path'), land = fs.readFileSync(path.join(__dirname, '..', 'docs', 'xmas', 'index.html'), 'utf8');
  const og = n => (new RegExp('<meta property="og:' + n + '" content="([^"]*)"').exec(land) || [])[1] || '';
  assert.ok(og('title') && og('description'), 'a title and a line for the preview');
  assert.ok(/^https:\/\/.+\/xmas\/share\.jpg$/.test(og('image')), 'the picture has a whole https address');
  const pic = fs.statSync(path.join(__dirname, '..', 'docs', 'xmas', 'share.jpg')).size;
  assert.ok(pic > 10000 && pic < 300000, 'the picture is small enough for WhatsApp (' + pic + ' bytes)');
  const bot = await (await browser.newContext({ userAgent: 'WhatsApp/2.23.20.0 A' })).newPage();
  // a division's TV takes turns with the other boards (each for its seconds); the order-of-play TV stays put
  await put({ 'pub/tourney/def/rotate': [{ id: 'own', s: 1 }, { id: 'order', s: 2 }], 'pub/tourney/rev': 501 });
  const title = t => t.locator('#bartitle').textContent();
  await tvm.waitForSelector('.tboard.torder', { timeout: 15000 });
  assert.equal((await title(tvm)).trim().toLowerCase(), 'order of play', 'the title follows the board on screen');
  assert.equal(await tvm.locator('.tqr').count(), 0);
  await tvm.waitForSelector('.tboard:not(.torder) .tqr svg', { timeout: 8000 });
  assert.equal((await title(tvm)).trim().toLowerCase(), 'men');
  await tvm.waitForSelector('.tboard.torder', { timeout: 8000 });
  for (let i = 0; i < 8; i++) { assert.ok(await tvo.locator('.tboard.torder').count(), 'the order-of-play screen never leaves it'); await tvo.waitForTimeout(500); }
  assert.ok(await tvm.evaluate(() => { const e = document.querySelector('.tboard'); return e.scrollHeight <= e.clientHeight + 1; }), 'each board still fits');
  await put({ 'pub/tourney/def/rotate': null, 'pub/tourney/rev': 502 });
  await tvm.waitForSelector('.tboard:not(.torder) .tqr svg', { timeout: 15000 });
  await tvm.waitForTimeout(3000);
  assert.ok(!(await tvm.locator('.tboard.torder').count()), 'with no turns set, a screen stays on its own board');
  step('a division\'s TV takes turns between its own board and the order of play; the order-of-play TV stays on it');

  await bot.goto(BASE + '/xmas/?to=' + encodeURIComponent(BASE + '/t/?db=' + DB));
  await bot.waitForTimeout(600);
  assert.ok(/\/xmas\//.test(bot.url()), 'a preview stays on the short link\'s page');
  assert.ok(await bot.locator('img').evaluate(i => i.complete && i.naturalWidth === 1200), 'and the picture loads');
  const person = await page(BASE + '/xmas/?to=' + encodeURIComponent(BASE + '/t/?db=' + DB));
  await person.waitForSelector('.tp-divs');
  assert.ok(/\/t\/\?db=/.test(person.url()), 'a person lands on the tournament page');
  step('the short link shows a title and picture to previews, and sends people on to the page');
  assert.deepEqual(errors, [], 'no page errors');
  await browser.close();
  console.log('e2e-tpub: ok');
})().catch(e => { console.error(e); process.exit(1); });
