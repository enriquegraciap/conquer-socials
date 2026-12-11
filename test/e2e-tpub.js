'use strict';
// Browser check of the tournament's page for players (start tools/mock-server.js first):
//   node test/e2e-tpub.js
//   A menu of the divisions with the whole order of play under it; a division opens its own page; results follow.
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
  boards: [{ id: 'm', name: 'Men', divs: ['m'] }] };
const head = { name: 'Test Cup', on: true, boards: [{ id: 'm', name: 'Men' }] };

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

  // no tournament on
  await put({ 'pub/tourney/head/on': false, 'pub/tourney/rev': 3 });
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
