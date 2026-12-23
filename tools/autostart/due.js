// Make code module "Anything to start?": every 15 minutes, from each club's plan for the day (pub/autostart, tempe/autostart),
// the socials that start soon and were not started yet today, and whether a club's plan needs to be made again.
// input: lehi_raw, tempe_raw (each club's autostart record), lehi_today, lehi_now, tempe_today, tempe_now (club time)
// Gives back: stale (1 = a plan is missing or not for today), due (JSON list of {club, series, program, session, start})
const parse = (s, d) => { if (s && typeof s === 'object' && s.type !== 'Buffer') return s; if (s && s.type === 'Buffer' && s.data) s = Buffer.from(s.data).toString('utf8'); try { const v = JSON.parse(s); return v === null || v === undefined ? d : v; } catch (e) { return d; } };
const mins = t => { const m = /^(\d{1,2}):(\d{2})/.exec(String(t || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : -1; };
let stale = '', due = [];
['lehi', 'tempe'].forEach(club => {
  const a = parse(input[club + '_raw'], {}) || {}, plan = a.plan || {}, done = a.done || {}, today = String(input[club + '_today'] || ''), now = mins(input[club + '_now']);
  if (plan.date !== today || !plan.at || Date.now() - Number(plan.at) > 3 * 3600e3) stale = '1';   // made again every 3 hours
  const items = Array.isArray(plan.items) ? plan.items : Object.keys(plan.items || {}).map(k => plan.items[k]);
  items.forEach(it => {
    if (!it || it.date !== today || done[it.series] === today) return;
    const until = mins(it.start) - now;
    // from 20 minutes before the start to 10 minutes after it (the scenario runs every 15 minutes)
    if (mins(it.start) >= 0 && until <= 20 && until >= -10) due.push({ club: club, series: it.series, program: it.program, session: it.session, start: it.start });
  });
});
const seen = {}; due = due.filter(d => !seen[d.club + d.series] && (seen[d.club + d.series] = true));
return { stale: stale, due: JSON.stringify(due), count: String(due.length) };
