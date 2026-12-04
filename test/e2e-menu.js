'use strict';
// Browser check of the TV's main menu fitting on one screen (start tools/mock-server.js first):
//   node test/e2e-menu.js
//   With a few socials the buttons are big; as more are added they get smaller (more columns, then names only),
//   so every social and every slideshow is always on the screen, landscape or turned. The remote's arrows reach all.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const BASE = 'http://localhost:8787', DB = BASE + '/db';
const NAMES = ['Taco Tuesday', 'Padel Date Night', 'Monday Madness - Fixed Partner Beg-Int KC', 'Tapas Fridays - Intermediate King’s Court', 'KC AM Open Play',
  'Ladies Wheel of Fortune', 'Brasil Saratoga Padel League', '6:30 AM Club', 'Wednesday AM Ladies League', 'Queens of the Court', 'Sunday Funday', 'Junior Clinic Social',
  'Corporate Night', 'Holiday Mixer', 'Beginner Mixer', 'Advanced Ladder', 'Mixed Doubles Cup', 'Glow Padel', 'Brunch and Padel', 'Couples Cup', 'Pro-Am Night',
  'Seniors Morning', 'Student Night', 'Charity Open', 'Winter League', 'Spring League', 'Summer League', 'Fall League', 'Club Championship', 'New Year Bash'];

(async () => {
  const browser = await chromium.launch(), errors = [];
  const step = m => console.log('  ' + m);
  const seed = async n => {
    await fetch(BASE + '/__reset');
    const up = { 'gate/test-key': Date.now() };
    NAMES.slice(0, n).forEach((nm, i) => { up['pub/series/s' + i] = { name: nm, format: i % 3 ? 'kings-individual' : 'rr-individual', created: '2026-12-01' }; });
    await fetch(DB + '/.json', { method: 'PATCH', body: JSON.stringify(up) });
  };
  for (const vp of [{ width: 1920, height: 1080 }, { width: 1280, height: 720 }, { width: 1080, height: 1920 }]) {
    for (const n of [3, 9, 14, 20, 30]) {
      await seed(n);
      const tv = await (await browser.newContext({ viewport: vp })).newPage();
      tv.on('pageerror', e => errors.push(String(e)));
      await tv.goto(BASE + '/tv/?db=' + DB);
      await tv.waitForFunction(k => document.querySelectorAll('.tvmenu .pickbtn').length >= k, n + 3, { timeout: 20000 });
      await tv.waitForTimeout(600);
      const m = await tv.evaluate(() => {
        const box = document.querySelector('.tvmenu'), r = box.getBoundingClientRect(), pb = parseFloat(getComputedStyle(box).paddingBottom);
        const btns = [...box.querySelectorAll('.pickbtn')], last = btns[btns.length - 1].getBoundingClientRect();
        const sizes = btns.map(b => parseFloat(getComputedStyle(b.querySelector('b')).fontSize));
        const cut = btns.filter(b => { const x = b.querySelector('b'); return x.scrollWidth > x.clientWidth + 1; }).length;
        return { count: btns.length, lastBottom: last.bottom, limit: Math.min(r.bottom - pb, box.querySelector('.list').getBoundingClientRect().bottom), minFont: Math.min(...sizes), scroll: box.classList.contains('scroll'), cut, inView: btns.every(b => { const q = b.getBoundingClientRect(); return q.top >= 0 && q.bottom <= innerHeight && q.left >= 0 && q.right <= innerWidth; }) };
      });
      assert.equal(m.count, n + 3, 'every social and every slideshow is listed');
      assert.ok(!m.scroll, `${n} socials at ${vp.width}x${vp.height}: everything fits without scrolling`);
      assert.ok(m.lastBottom <= m.limit + 1 && m.inView, `${n} socials at ${vp.width}x${vp.height}: the last button is on the screen (${Math.round(m.lastBottom)} of ${Math.round(m.limit)})`);
      assert.ok(m.minFont >= Math.min(vp.width, vp.height) * 0.012, `${n} socials at ${vp.width}x${vp.height}: names stay readable (${m.minFont.toFixed(1)}px)`);
      // the remote reaches the last one
      for (let i = 0; i < n + 2; i++) await tv.keyboard.press('ArrowDown');      // (the first one starts with the focus)
      assert.equal(await tv.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-pick')), '@intro', 'the arrows reach the last button');
      step(`${vp.width}x${vp.height}, ${n} socials: all ${m.count} buttons on screen, smallest name ${m.minFont.toFixed(1)}px`);
      await tv.context().close();
    }
  }
  assert.deepEqual(errors, [], 'no page errors');
  await browser.close();
  console.log('e2e-menu: all good');
})().catch(e => { console.error(e); process.exit(1); });
