// Make code module "Which socials are in PlayByPoint": the socials of both clubs that name their PlayByPoint program.
// input: lehi_series_raw, tempe_series_raw (pub/series, tempe/series). Gives back: list (JSON of {club, series, program})
const parse = (s, d) => { if (s && typeof s === 'object' && s.type !== 'Buffer') return s; if (s && s.type === 'Buffer' && s.data) s = Buffer.from(s.data).toString('utf8'); try { const v = JSON.parse(s); return v === null || v === undefined ? d : v; } catch (e) { return d; } };
const list = [];
['lehi', 'tempe'].forEach(club => {
  const all = parse(input[club + '_series_raw'], {}) || {};
  Object.keys(all).forEach(id => { const s = all[id] || {}, p = String(s.pbp || '').trim();
    if (s.archived || s.auto === false || !/^[A-Za-z0-9_.~-]{2,120}$/.test(p)) return;
    list.push({ club: club, series: id, program: p }); });
});
return { list: JSON.stringify(list), count: String(list.length) };
