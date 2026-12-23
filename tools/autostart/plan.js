// Make code module "The day's plan": from the sessions of each social's PlayByPoint program, the ones on today's date at
// each club, written to pub/autostart/plan and tempe/autostart/plan (the gates go where __GATE_LEHI__ / __GATE_TEMPE__ are).
// input: lines (one per social: {"club","series","program","d": PlayByPoint's answer}), lehi_today, tempe_today
const parse = (s, d) => { if (s && typeof s === 'object' && s.type !== 'Buffer') return s; if (s && s.type === 'Buffer' && s.data) s = Buffer.from(s.data).toString('utf8'); try { const v = JSON.parse(s); return v === null || v === undefined ? d : v; } catch (e) { return d; } };
const items = { lehi: [], tempe: [] }, at = Date.now();
String(input.lines || '').split('\n').forEach(line => {
  const j = parse(line, null); if (!j || !items[j.club]) return;
  const today = String(input[j.club + '_today'] || ''), d = parse(j.d, {}) || {};
  (d.sessions || []).forEach(s => { if (s && s.id && s.date === today && s.start_time) items[j.club].push({ series: j.series, program: j.program, session: s.id, date: s.date, start: String(s.start_time).slice(0, 5) }); });
});
const up = {};
up['pub/autostart/plan'] = { date: String(input.lehi_today || ''), at: at, items: items.lehi.length ? items.lehi : null };
up['tempe/autostart/plan'] = { date: String(input.tempe_today || ''), at: at, items: items.tempe.length ? items.tempe : null };
up['__GATE_LEHI__'] = at * 1000 + Math.floor(Math.random() * 1000);
up['__GATE_TEMPE__'] = at * 1000 + Math.floor(Math.random() * 1000) + 1;
return { patch: JSON.stringify(up), lehi: String(items.lehi.length), tempe: String(items.tempe.length),
  summary: items.lehi.map(i => i.start + ' ' + i.series).concat(items.tempe.map(i => i.start + ' ' + i.series + ' (Tempe)')).join('; ') };
