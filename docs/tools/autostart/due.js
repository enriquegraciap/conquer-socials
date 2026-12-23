// Published for the Make scenario "Socials auto-start" (built by tools/autostart/build.js; do not edit here).
const parse = (s, d) => { if (s && typeof s === 'object' && s.type !== 'Buffer') return s; if (s && s.type === 'Buffer' && s.data) s = Buffer.from(s.data).toString('utf8'); try { const v = JSON.parse(s); return v === null || v === undefined ? d : v; } catch (e) { return d; } };
const mins = t => { const m = /^(\d{1,2}):(\d{2})/.exec(String(t || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : -1; };
let stale = '', due = [];
['lehi', 'tempe'].forEach(club => {
  const a = parse(input[club + '_raw'], {}) || {}, plan = a.plan || {}, done = a.done || {}, today = String(input[club + '_today'] || ''), now = mins(input[club + '_now']);
  if (plan.date !== today || !plan.at || Date.now() - Number(plan.at) > 3 * 3600e3) stale = '1';
  const items = Array.isArray(plan.items) ? plan.items : Object.keys(plan.items || {}).map(k => plan.items[k]);
  items.forEach(it => {
    if (!it || it.date !== today || done[it.series] === today) return;
    const until = mins(it.start) - now;
    if (mins(it.start) >= 0 && until <= 20 && until >= -10) due.push({ club: club, series: it.series, program: it.program, session: it.session, start: it.start });
  });
});
const seen = {}; due = due.filter(d => !seen[d.club + d.series] && (seen[d.club + d.series] = true));
return { stale: stale, due: JSON.stringify(due), count: String(due.length) };
