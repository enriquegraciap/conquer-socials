'use strict';
// Browser check of the mixed couples King's Court (start tools/mock-server.js first):  node test/e2e-mixed.js
//   Couples are added as a man and a woman, play round 1 together, then split so every pair is a man and a woman;
//   the TVs show the men's and the women's tables for the day and the month, and two podiums at the end.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const BASE = 'http://localhost:8787', DB = BASE + '/db', SHOTS = __dirname + '/shots/';
const COUPLES = [['Ben Carter', 'Amy Carter'], ['Sam Hill', 'Lia Hill'], ['Max Ortiz', 'Eva Ortiz'], ['Leo Grant', 'Mia Grant'], ['Tom Reed', 'Joy Reed']];

(async () => {
  await fetch(BASE + '/__reset');
  const browser = await chromium.launch(), errors = [];
  const watch = (p, tag) => { p.on('pageerror', e => errors.push(tag + ': ' + e)); return p; };
  const step = m => console.log('  ' + m);
  const admin = watch(await (await browser.newContext({ viewport: { width: 820, height: 1180 }, hasTouch: true })).newPage(), 'admin');
  const tv = watch(await (await browser.newContext({ viewport: { width: 1920, height: 1080 } })).newPage(), 'tv');
  const tall = watch(await (await browser.newContext({ viewport: { width: 1080, height: 1920 } })).newPage(), 'tv tall');
  const db = async () => (await (await fetch(BASE + '/__dump')).json()).db.tempe;

  // 1. the event, in Tempe, with the new format
  await admin.goto(BASE + '/tempe/?db=' + DB + '#k=tempe-key');
  await admin.waitForSelector('.fmtpick');
  assert.ok((await admin.locator('.fmtpick .fmt b').allTextContents()).includes('Mixed couples, King’s Court'));
  await admin.fill('#newSeries', 'Couples Kings Court');
  await admin.click('.fmtpick [data-format="kings-mixed"]');
  await admin.click('text=Create');
  await admin.waitForSelector('text=Courts');
  const id = 'couples-kings-court';
  assert.deepEqual([(await db()).series[id].format, (await db()).series[id].scoring], ['kings-mixed', 'player']);
  step('event created in Tempe with the Mixed couples format');

  // 2. couples in, a woman on her own, the counts by men and women
  for (const c of [4, 5]) await admin.click(`.chip[data-court="${c}"]`);
  assert.equal(await admin.getAttribute('#p1', 'placeholder'), 'Man');
  assert.equal(await admin.getAttribute('#p2', 'placeholder'), 'Woman');
  for (const c of COUPLES) { await admin.fill('#p1', c[0]); await admin.fill('#p2', c[1]); await admin.click('#addTeam'); }
  await admin.fill('#p2', 'Nora Single'); await admin.click('#addTeam');
  await admin.waitForSelector('text=5 men and 6 women on 2 courts: 8 play, 1 man and 2 women sit out each round.');
  assert.equal(await admin.locator('.teamlist .gtag.m').count(), 5);
  assert.equal(await admin.locator('.teamlist .gtag.w').count(), 6);
  assert.equal(await admin.locator('text=Seeded').count(), 0, 'no seeding: round 1 is by couples');
  // a name typed in the wrong box: the tag changes it
  await admin.fill('#p1', 'Wrong Box'); await admin.click('#addTeam');
  await admin.click('.gtag[data-g="Wrong Box"]');
  await admin.waitForSelector('text=Wrong Box is now marked as a woman.');
  await admin.waitForSelector('text=5 men and 7 women on 2 courts');
  await admin.click('.teamlist li:has([data-g="Wrong Box"]) >> text=Remove');
  if (await admin.locator('#modalOk').count()) await admin.click('#modalOk');
  await admin.waitForSelector('text=5 men and 6 women on 2 courts');
  // who plays round 1 with whom can be changed: Nora with Tom, then Tom back with Joy
  await admin.click('[data-mate-of="Nora Single"]');
  assert.deepEqual((await admin.locator('.matelist [data-mate]').evaluateAll(els => els.map(e => e.getAttribute('data-mate')))).sort(), COUPLES.map(c => c[0]).sort(), 'the men to choose from');
  await admin.click('[data-mate="Tom Reed"]');
  await admin.waitForSelector('text=Nora Single and Tom Reed play round 1 together.');
  const st = async who => (await admin.textContent(`[data-mate-of="${who}"]`)).trim();
  assert.deepEqual([await st('Nora Single'), await st('Tom Reed'), await st('Joy Reed')], ['with Tom Reed', 'with Nora Single', 'no partner yet']);
  await admin.click('[data-mate-of="Joy Reed"]');
  await admin.waitForSelector('.matelist');
  await admin.screenshot({ path: SHOTS + 'mixed-partner.png' });
  await admin.click('[data-mate="Tom Reed"]');
  await admin.waitForSelector('text=Joy Reed and Tom Reed play round 1 together.');
  assert.deepEqual([await st('Nora Single'), await st('Joy Reed')], ['no partner yet', 'with Tom Reed']);
  await admin.screenshot({ path: SHOTS + 'mixed-setup.png', fullPage: true });
  step('5 couples and a woman on her own: counted as 5 men and 6 women; a wrong box fixed with one tap; partners for round 1 changed by tapping');

  // 3. the TVs before the start: the couples checked in
  await tv.goto(BASE + '/tempe/tv/?db=' + DB); await tall.goto(BASE + '/tempe/tv/?db=' + DB);
  await tv.waitForSelector('text=5 couples and 1 single checked in');
  await tall.waitForSelector('text=5 couples and 1 single checked in');
  const listed = await tv.evaluate(() => [...document.querySelectorAll('.tvbig .teams div')].map(d => d.textContent));
  assert.ok(listed.includes('Ben Carter & Amy Carter') && listed.includes('Nora Single'), listed.join(', '));
  await tv.screenshot({ path: SHOTS + 'mixed-tv-setup.png' });

  // 4. round 1: couple against couple
  await admin.click('#startNight');
  await tv.waitForSelector('.tvcourt', { timeout: 8000 });
  await tv.waitForFunction(() => document.getElementById('inter').hidden, null, { timeout: 12000 });
  await tall.waitForFunction(() => document.getElementById('inter').hidden && document.querySelector('.tvcourt'), null, { timeout: 12000 });
  const E = require('../docs/engine.js');
  const session = async () => { const t = await db(); return E.normalize(JSON.parse(JSON.stringify(t.sessions[id][t.live[id].sessionId]))); };
  let s = await session();
  const g = pid => s.teams[pid].g, nm = pid => s.teams[pid].name;
  const mixedOK = r => r.courts.forEach(c => [c.a, c.b].forEach(side => assert.deepEqual(side.map(g).sort(), ['m', 'w'], 'a man and a woman: ' + side.map(nm).join(' & '))));
  mixedOK(s.rounds[0]);
  s.rounds[0].courts.forEach(c => [c.a, c.b].forEach(side => assert.equal(s.teams[side[0]].mate, side[1], 'round 1 is by couples')));
  assert.deepEqual(await tv.locator('.tvboard >> nth=0 >> .tvcol .lab').allTextContents(), ['Men', 'Women']);
  assert.equal((await tv.textContent('.tvboard >> nth=1 >> .tvempty')).trim(), 'No results yet this month', 'the month fills in once scores are in');
  assert.equal((await tv.textContent('.tvboard >> nth=0 >> h2 small')).trim(), '5 men, 6 women');
  await tv.screenshot({ path: SHOTS + 'mixed-tv-round1.png' });
  step('round 1 on the TV: couple against couple; the boards show the men and the women apart');

  // 5. scores in: from round 2 the pairs split, still a man and a woman each side
  const playRound = async n => {
    s = await session();
    const cur = s.rounds[s.rounds.length - 1];
    for (const c of cur.courts) { await admin.click(`.panel >> nth=0 >> .courtcard[data-court="${c.court}"]`); await admin.click('.digits button[data-side="sa"][data-v="4"]'); await admin.click('.digits button[data-side="sb"][data-v="' + (n % 3) + '"]'); await admin.click('#saveScore'); }
    await admin.waitForSelector(`.roundhead .big:text("Round ${n + 1}")`);
    await tv.waitForFunction(r => new RegExp('Round ' + r).test(document.querySelector('.tvhead .round').textContent), n + 1, { timeout: 15000 });
    await tv.waitForFunction(() => document.getElementById('inter').hidden, null, { timeout: 12000 });
  };
  for (let n = 1; n <= 3; n++) await playRound(n);
  s = await session();
  s.rounds.forEach(mixedOK);
  for (let i = 1; i < s.rounds.length; i++) s.rounds[i].courts.forEach(c => [c.a, c.b].forEach(side => {
    const prev = s.rounds[i - 1].courts.find(x => x.a.concat(x.b).includes(side[0]));
    if (prev) { const was = prev.a.includes(side[0]) ? prev.a : prev.b; assert.ok(!was.includes(side[1]), 'partners split from round 1 on: ' + side.map(nm).join(' & ')); }
  }));
  assert.equal(await tv.locator('.tvsplit').count(), 2, 'both boards, today and the month, split in two');
  assert.deepEqual(await tv.locator('.tvboard >> nth=1 >> .tvcol .lab').allTextContents(), ['Men', 'Women']);
  const men = await tv.evaluate(() => [...document.querySelectorAll('.tvboard')[0].querySelectorAll('.tvcol')[0].querySelectorAll('.tvrow .nm')].map(n => n.firstChild.textContent));
  const women = await tv.evaluate(() => [...document.querySelectorAll('.tvboard')[0].querySelectorAll('.tvcol')[1].querySelectorAll('.tvrow .nm')].map(n => n.firstChild.textContent));
  assert.deepEqual(men.slice().sort(), COUPLES.map(c => c[0]).sort(), 'the men’s table: ' + men.join(', '));
  assert.deepEqual(women.slice().sort(), COUPLES.map(c => c[1]).concat('Nora Single').sort(), 'the women’s table');
  await admin.screenshot({ path: SHOTS + 'mixed-live.png', fullPage: true });
  await tv.screenshot({ path: SHOTS + 'mixed-tv-round4.png' });
  await tall.screenshot({ path: SHOTS + 'mixed-tv-tall.png' });
  step('3 rounds scored: every pair a man and a woman, nobody kept a partner; men ' + men.length + ', women ' + women.length + ' on the boards');

  // 6. the end: two podiums, results saved with man or woman and the partner they came with
  await admin.click('text=End night'); await admin.click('#modalOk');
  await admin.waitForSelector('text=Night ended');
  await admin.waitForSelector('.sync:text("Saved")');
  await tv.waitForSelector('.podium2', { timeout: 10000 });
  assert.deepEqual(await tv.locator('.podium2 .pcol > .lab').allTextContents(), ['Men', 'Women']);
  await tv.screenshot({ path: SHOTS + 'mixed-tv-ended.png' });
  const res = Object.values(Object.values((await db()).results[id])[0])[0];
  const entries = Object.values(res.entries);
  assert.equal(entries.length, 11);
  assert.ok(entries.every(e => e.g === 'm' || e.g === 'w'));
  assert.equal(entries.find(e => e.name === 'Ben Carter').mate, 'Amy Carter');
  assert.equal(entries.find(e => e.name === 'Nora Single').mate, undefined, 'she came alone');
  step('night ended: two podiums on the TV; ' + entries.length + ' results saved with man or woman and partner');

  // 6b. the club's slideshow: the month's top three of the men and of the women, as two cards
  await tv.click('#menu');
  await tv.waitForSelector('.tvmenu .pickbtn');
  await tv.click('.pickbtn:has-text("Club flyers")');
  await tv.waitForSelector('.lb.on .lbcard', { timeout: 10000 });
  assert.deepEqual(await tv.locator('.lbcard .lbname b').allTextContents(), ['Couples Kings Court \u00b7 Men', 'Couples Kings Court \u00b7 Women']);
  assert.equal(await tv.locator('.lbcard >> nth=0 >> .lbrow').count(), 3);
  assert.match(await tv.textContent('.lbcard >> nth=1 >> .lbrow >> nth=0'), /Amy Carter|Lia Hill|Eva Ortiz|Mia Grant|Joy Reed|Nora Single/);
  await tv.screenshot({ path: SHOTS + 'mixed-tv-slideshow.png' });
  step('the club slideshow shows the month’s top three men and top three women');

  // 7. the phone leaderboard: the men's and the women's
  const phone = watch(await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })).newPage(), 'phone');
  await phone.goto(BASE + '/tempe/board/?db=' + DB + '&s=' + id);
  await phone.waitForSelector('#card');
  assert.deepEqual(await phone.locator('.bd-g .bd-tab').allTextContents(), ['Men', 'Women']);
  const names = async () => phone.locator('.bd-list li .nm').allTextContents();
  assert.deepEqual((await names()).sort(), COUPLES.map(c => c[0]).sort());
  await phone.click('.bd-g [data-g="w"]');
  assert.deepEqual((await names()).sort(), COUPLES.map(c => c[1]).concat('Nora Single').sort());
  assert.match(await phone.textContent('.bd-list h2'), /^Women who played/);
  await phone.screenshot({ path: SHOTS + 'mixed-phone.png' });
  step('the phone leaderboard has a Men and a Women tab');

  // 8. next week: the regulars are offered as the couples they came as
  await admin.click('#nextNight');
  await admin.waitForSelector('#addTeam');
  await admin.reload();                      // (the list of who played before is read when the event is opened)
  await admin.waitForSelector('.regulars button');
  const regs = await admin.locator('.regulars button').allTextContents();
  assert.ok(regs.includes('+ Ben Carter & Amy Carter') && regs.includes('+ Nora Single'), regs.join(' | '));
  await admin.click('.regulars button:text("+ Ben Carter & Amy Carter")');
  await admin.click('.regulars button:text("+ Nora Single")');
  await admin.waitForSelector('text=1 man, 2 women entered');
  step('a new night offers last week’s couples with one tap each');

  assert.deepEqual(errors, [], 'no page errors');
  await browser.close();
  console.log('mixed couples: all good');
})().catch(e => { console.error(e); process.exit(1); });
