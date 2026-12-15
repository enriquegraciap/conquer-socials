/*
 * Tournament day: the draws, the order of play and the results, for the director's iPad and the TVs.
 *
 * In the database (under the club's part, like everything else):
 *   pub/tourney/head            { name, date, on, boards: [{ id, name }] }   small: what the TV menu and the admin page list
 *   pub/tourney/def             the draw itself: teams, divisions (with their pools), matches, boards
 *   pub/tourney/m/{matchId}     a result: { sets: [[6,4],[3,6],[10,8]], w: 'a' | 'b', ta, tb, wo, at } and/or { court }
 *   pub/tourney/rev             changes whenever anything above does; the TVs watch it
 *
 * The draw:
 *   teams:   { t1: { n: 'Full names', s: 'Short', seed: 1 }, ... }
 *   divs:    [{ id, name, tag, color, pools: [{ name, teams: [ids], ko: matchId }] }]
 *            (ko: a pool played as a small knock-out; that match decides it. Otherwise the pool is a round robin.)
 *   matches: [{ id, div, time, label, pool, a, b }]      a and b: a team id, or { r, ph }
 *            r: 'W:<match>' its winner, 'L:<match>' its loser, 'P:<div>:<pool>' the winner of a pool
 *            ph: what to show until that is known ("Winner Pool A")
 *   boards:  [{ id, name, divs: [ids] }]                 what one TV shows
 *
 * A third "set" is always the super tie-break: it counts as one set and one game.
 * A set is first to 6 games; at 5-5 a tie-break decides it, so a set ends 6-0 ... 6-4 or 6-5.
 *
 * Players can type their own score (the QR code on a board): a phone has no admin key, so it uses the one place a
 * phone may write (see database.rules.json):
 *   pub/scores/tourney/{date}/{matchId}/p   { sa, sb, at, sets, ta, tb }    sa, sb: sets won
 *   pub/live/tourney/ping                    changes with it; every screen watches it next to pub/tourney/rev
 * Such a score counts as the result until the director types one (the director's always wins).
 *
 * A board with order: true is the order of play for the whole day (the director's guide): played matches greyed,
 * a match in play (the director pressed its court) yellow with the court's number.
 * A board with podium: true shows who finished 1st, 2nd and 3rd in every division (a division's podium: three lists
 * of refs, see placeOf). def.show: { <board>: <board> } sends the TVs that were given one board to another;
 * def.send: { <board>: { series, at } } hands them over to a social, once.
 * A board with raffle: true is the raffle's wheel (pub/tourney/raffle, see raffle below); the TV page draws it.
 * def.rotate: [{ id, s }] makes every division's TV take turns through those boards (s seconds each; the id "own"
 * is the TV's own board); the TV that was given the order-of-play board stays on it.
 */
(function (root) {
  'use strict';
  var PATH = 'pub/tourney', SUB = 'pub/scores/tourney', PING = 'pub/live/tourney/ping';

  function winnerOf(sets) {
    var a = 0, b = 0;
    (sets || []).forEach(function (s) { if (s[0] > s[1]) a++; else if (s[1] > s[0]) b++; });
    return a >= 2 && a > b ? 'a' : b >= 2 && b > a ? 'b' : '';
  }

  // Is this a score a match can end with? '' when it is, otherwise what is wrong with it.
  function checkSets(sets) {
    if (!Array.isArray(sets) || sets.length < 2) return 'Type the games of both sets, for both teams.';
    if (sets.length > 3) return 'A match has two sets and, at one set each, a super tie-break.';
    for (var i = 0; i < 2; i++) {
      var hi = Math.max(sets[i][0], sets[i][1]), lo = Math.min(sets[i][0], sets[i][1]);
      if (hi !== 6 || lo > 5) return 'Set ' + (i + 1) + ': a set ends when a team has 6 games (6-0 to 6-4, or 6-5 when the tie-break at 5-5 decided it).';
    }
    var first = winnerOf(sets.slice(0, 2));
    if (sets.length === 2) return first ? '' : 'One set each: type the super tie-break too.';
    if (first) return 'The first two sets already decide it. Leave the tie-break empty.';
    var t = sets[2];
    if (Math.max(t[0], t[1]) < 10 || t[0] === t[1]) return 'The super tie-break goes to 10 points: type its score (for example 10-7).';
    return '';
  }
  function cleanSets(x) {
    if (!x || typeof x !== 'object') return null;
    var out = [];
    for (var i = 0; i < 3; i++) {
      var s = x[i];
      if (s === undefined || s === null) break;
      var a = Number(s[0]), b = Number(s[1]);
      if (!(a >= 0 && a <= 99 && b >= 0 && b <= 99) || a % 1 || b % 1) return null;
      out.push([a, b]);
    }
    return out;
  }
  function subKey(def) { return String((def && def.date) || '').replace(/[^\w-]/g, '') || 'day'; }
  // The results every screen shows: the director's, and for a match without one the score its players typed.
  function merge(def, res, subs) {
    var out = {}, day = subs && subs[subKey(def)];
    Object.keys(res || {}).forEach(function (k) { out[k] = res[k]; });
    Object.keys(day || {}).forEach(function (id) {
      var s = day[id] && day[id].p, r = out[id];
      if (!s || typeof s !== 'object' || (r && (r.w === 'a' || r.w === 'b'))) return;
      var sets = cleanSets(s.sets);
      if (!sets || checkSets(sets) || !s.ta || !s.tb) return;
      out[id] = { sets: sets, w: winnerOf(sets), ta: String(s.ta), tb: String(s.tb), at: Number(s.at) || 0, by: 'p' };
      if (r && r.court) out[id].court = r.court;
    });
    return out;
  }
  // Everything a screen needs, in one go. stamp changes whenever a result does (the director's or a player's).
  function load(S) {
    var soft = function (p) { return S.get(p).catch(function () { return null; }); };
    return Promise.all([S.get(PATH + '/head'), S.get(PATH + '/def'), S.get(PATH + '/m'), S.get(PATH + '/rev'), soft(SUB), soft(PING), soft(PATH + '/raffle')]).then(function (x) {
      return { head: x[0], def: x[1], raw: x[2] || {}, res: merge(x[1], x[2] || {}, x[4]), rev: x[3], stamp: String(x[3]) + ':' + String(x[5]), raffle: x[6] || null };
    });
  }
  function stamp(S) {
    return Promise.all([S.get(PATH + '/rev'), S.get(PING).catch(function () { return null; })]).then(function (x) { return String(x[0]) + ':' + String(x[1]); });
  }

  // The raffle (pub/tourney/raffle): { title, tickets: [a name per ticket; someone with three tickets is there three
  // times], draws: [{ i: the ticket's index, at }] }. A ticket is drawn once; its owner's other tickets stay in.
  // Returns the draws in order (with the name), the tickets still in (left), and the order the tickets sit around
  // the wheel (always the same, with one person's tickets apart from each other where that is possible).
  function raffle(r) {
    r = r || {};
    var tickets = (Array.isArray(r.tickets) ? r.tickets : []).map(function (x) { return String(x === null || x === undefined ? '' : x); });
    var raw = r.draws || {}, keys = Object.keys(raw).filter(function (k) { return raw[k]; }).sort(function (x, y) { return Number(x) - Number(y); });
    var gone = {}, draws = [];
    keys.forEach(function (k) {
      var i = Number(raw[k].i);
      if (!(i >= 0) || i >= tickets.length || gone[i]) return;
      gone[i] = true; draws.push({ i: i, name: tickets[i], at: Number(raw[k].at) || 0, key: k });
    });
    var left = [], order = [];
    tickets.forEach(function (n, i) { order.push(i); if (!gone[i]) left.push(i); });
    var mix = function (i) { return (Math.imul(i + 1, 2654435761) >>> 0); };
    order.sort(function (x, y) { return mix(x) - mix(y); });
    for (var k = 1; k < order.length; k++) {
      if (tickets[order[k]] !== tickets[order[k - 1]]) continue;
      for (var j = k + 1; j < order.length; j++) {
        if (tickets[order[j]] !== tickets[order[k - 1]] && tickets[order[j]] !== tickets[order[k + 1 < j ? k + 1 : k]]) { var t = order[k]; order[k] = order[j]; order[j] = t; break; }
      }
    }
    var next = keys.length ? Number(keys[keys.length - 1]) + 1 : 0;
    return { title: r.title || 'Raffle', tickets: tickets, draws: draws, left: left, order: order, next: next };
  }

  function compute(def, res) {
    def = def || {}; res = res || {};
    var teams = def.teams || {}, list = def.matches || [], divs = def.divs || [], byId = {}, out = {}, pools = {};
    list.forEach(function (m) { byId[m.id] = m; });
    function team(id) { var t = typeof id === 'string' ? teams[id] : null; return t ? { id: id, name: t.n, short: t.s || t.n, seed: t.seed || 0 } : null; }
    function side(x) {
      if (!x || typeof x !== 'object') return team(x) || { ph: 'To be decided' };
      var r = String(x.r || ''), kind = r.charAt(0), rest = r.slice(2), got = null;
      if (kind === 'W' || kind === 'L') { var m = match(rest); if (m && m.done) got = (kind === 'W') === (m.w === 'a') ? m.a : m.b; }
      else if (kind === 'P') { var i = rest.indexOf(':'), p = pool(rest.slice(0, i), rest.slice(i + 1)); if (p && p.winner) got = team(p.winner); }
      return got && got.id ? got : { ph: x.ph || 'To be decided' };
    }
    function match(id) {
      if (out[id]) return out[id];
      var m = byId[id];
      if (!m) return null;
      var o = out[id] = { id: id, div: m.div, time: m.time, label: m.label || '', pool: m.pool || '', a: { ph: '' }, b: { ph: '' }, sets: [], w: '', wo: false, done: false, stale: false, court: 0, by: '' };
      o.a = side(m.a); o.b = side(m.b);
      var r = res[id];
      if (r) {
        o.court = Number(r.court) || 0;
        if ((r.w === 'a' || r.w === 'b') && o.a.id && o.b.id) {
          // a result belongs to the two teams it was entered for: if an earlier result was changed and other teams
          // are in this match now, it has to be entered again
          if ((r.ta && r.ta !== o.a.id) || (r.tb && r.tb !== o.b.id)) o.stale = true;
          else { o.sets = (r.sets || []).map(function (s) { return [Number(s[0]) || 0, Number(s[1]) || 0]; }); o.w = r.w; o.wo = !!r.wo; o.done = true; o.by = r.by || ''; }
        }
      }
      return o;
    }
    function pool(divId, name) {
      var key = divId + ':' + name;
      if (pools[key]) return pools[key];
      var d = divs.filter(function (x) { return x.id === divId; })[0], p = d && (d.pools || []).filter(function (x) { return x.name === name; })[0];
      if (!p) return null;
      var o = pools[key] = { div: divId, name: name, ko: p.ko || '', rows: [], matches: [], done: false, winner: '', tie: false };
      var ms = o.matches = list.filter(function (m) { return m.div === divId && m.pool === name; }).map(function (m) { return match(m.id); });
      var rows = {};
      (p.teams || []).forEach(function (id) { var t = team(id); if (t) rows[id] = { team: t, p: 0, w: 0, l: 0, sw: 0, sl: 0, gw: 0, gl: 0 }; });
      var beat = {};
      ms.forEach(function (m) {
        if (!m.done) return;
        var A = rows[m.a.id], B = rows[m.b.id];
        if (!A || !B) return;
        A.p++; B.p++;
        if (m.w === 'a') { A.w++; B.l++; beat[m.a.id + '>' + m.b.id] = true; } else { B.w++; A.l++; beat[m.b.id + '>' + m.a.id] = true; }
        m.sets.forEach(function (s, i) {
          var x = s[0], y = s[1];
          if (x === y) return;
          if (x > y) { A.sw++; B.sl++; } else { B.sw++; A.sl++; }
          if (i >= 2) { if (x > y) { A.gw++; B.gl++; } else { B.gw++; A.gl++; } }       // the super tie-break is one game
          else { A.gw += x; A.gl += y; B.gw += y; B.gl += x; }
        });
      });
      var arr = Object.keys(rows).map(function (id) { return rows[id]; });
      // most wins; two teams level: the match between them; three level: sets won, then games won
      var level = function (x) { return arr.filter(function (y) { return y.w === x.w; }).length; };
      var h2h = function (x, y) { return beat[x.team.id + '>' + y.team.id] ? -1 : beat[y.team.id + '>' + x.team.id] ? 1 : 0; };
      arr.sort(function (x, y) {
        if (x.w !== y.w) return y.w - x.w;
        if (level(x) === 2) return h2h(x, y) || y.sw - x.sw || y.gw - x.gw;
        return y.sw - x.sw || y.gw - x.gw || h2h(x, y);
      });
      o.rows = arr;
      o.done = ms.length > 0 && ms.every(function (m) { return m.done; });
      if (o.ko) { var k = match(o.ko); if (k && k.done) o.winner = k.w === 'a' ? k.a.id : k.b.id; }
      else if (o.done && arr.length) {
        var x = arr[0], y = arr[1];
        o.tie = !!y && x.w === y.w && (level(x) === 2 ? !h2h(x, y) && x.sw === y.sw && x.gw === y.gw : x.sw === y.sw && x.gw === y.gw && !h2h(x, y));
        if (!o.tie) o.winner = x.team.id;
      }
      if (o.winner && o.ko) arr.sort(function (x2, y2) { return (y2.team.id === o.winner) - (x2.team.id === o.winner); });
      return o;
    }
    var all = list.map(function (m) { return match(m.id); });
    divs.forEach(function (d) { (d.pools || []).forEach(function (p) { pool(d.id, p.name); }); });
    return { matches: all, byId: out, pools: pools, pool: pool, divs: divs, def: def,
      div: function (id) { return divs.filter(function (x) { return x.id === id; })[0] || null; } };
  }

  // "10:00" -> minutes, for sorting: the day runs from 8 in the morning, so 1:00 comes after 12:00
  function minutes(t) { var m = /^(\d+):(\d+)/.exec(String(t || '')); if (!m) return 9999; var hh = Number(m[1]); if (hh < 8) hh += 12; return hh * 60 + Number(m[2]); }
  function clock(t) { return String(t || '') + (minutes(t) < 720 ? ' AM' : ' PM'); }

  // ------------------------------------------------------------------ the board a TV shows
  function el(tag, cls, kids) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    var add = function (c) {
      if (c === null || c === undefined || c === false) return;
      if (Array.isArray(c)) { c.forEach(add); return; }
      e.appendChild(typeof c === 'object' ? c : document.createTextNode(String(c)));
    };
    add(kids);
    return e;
  }
  function sideName(s, key) { return s.id ? [s.seed ? el('i', 'tseed', s.seed) : null, s[key || 'name']] : el('em', null, s.ph); }
  function state(m) { return m.done ? (m.wo ? 'Walkover' : 'Final score') : m.court ? 'In play \u00b7 Court ' + m.court : ''; }
  // One match, the way a scoreboard shows it: a line per team, the sets in columns.
  function line(m, s, me, key) {
    var won = m.done && m.w === me;
    return el('div', 'tline' + (won ? ' won' : m.done ? ' lost' : ''), [el('span', 'tname', sideName(s, key)),
      m.done && !m.wo ? el('span', 'tsets', m.sets.map(function (x, i) { var mine = me === 'a' ? x[0] : x[1], theirs = me === 'a' ? x[1] : x[0]; return el('b', (mine > theirs ? 'up' : '') + (i >= 2 ? ' tb' : ''), mine); })) : null,
      m.done && m.wo && won ? el('span', 'tsets', el('b', 'up wo', 'W/O')) : null]);
  }
  function card(m, key) {
    var c = el('div', 'tcard' + (m.done ? ' done' : m.court ? ' live' : ''), [
      el('div', 'thead', [el('span', 'ttime', m.time), el('span', 'tlabel', m.label), state(m) ? el('span', 'tstate', state(m)) : null]),
      line(m, m.a, 'a', key), line(m, m.b, 'b', key)]);
    c.setAttribute('data-match', m.id);
    return c;
  }
  function poolBox(p) {
    var head = el('tr', null, [el('th', null, ''), el('th', 'l', 'Team'), el('th', null, 'W-L'), el('th', null, 'Sets'), el('th', null, 'Games')]);
    var rows = p.rows.map(function (r, i) {
      return el('tr', p.winner === r.team.id ? 'top' : '', [el('td', 'pos', i + 1), el('td', 'l', sideName(r.team, 'short')),
        el('td', null, r.w + '-' + r.l), el('td', null, r.sw + '-' + r.sl), el('td', null, r.gw + '-' + r.gl)]);
    });
    var ms = p.matches.map(function (m) {
      var r = el('div', 'tpm' + (m.done ? ' done' : m.court ? ' live' : ''), [
        el('div', 'tph', [el('span', 'ttime', m.time), !m.done && m.court ? el('span', 'tstate', 'In play \u00b7 Court ' + m.court) : null]),
        line(m, m.a, 'a', 'short'), line(m, m.b, 'b', 'short')]);
      r.setAttribute('data-match', m.id);
      return r;
    });
    return el('div', 'tpool' + (p.winner ? ' decided' : ''), [
      el('h3', null, [p.name, p.tie ? el('small', null, 'Tied: the director decides') : null]),
      el('div', 'tpbody', [el('table', 'tstand', [el('thead', null, head), el('tbody', null, rows)]), el('div', 'tpms', ms)])]);
  }
  // A knock-out drawn as a bracket: a column per round, and a line from each match to the one its winner plays
  // next. The matches nobody's winner goes on from are the ends: the final first, then the others (a back draw, a
  // 3rd-place match) under it, lined up on the same columns. Returns null when the matches do not form a bracket.
  function bracket(c, ko, key) {
    var mine = {}, raw = {}, G = 1.8, UNIT = 6.3;
    ko.forEach(function (m) { mine[m.id] = m; });
    (c.def.matches || []).forEach(function (m) { raw[m.id] = m; });
    var feeds = function (m) {
      return ['a', 'b'].map(function (k) { var x = raw[m.id] && raw[m.id][k], r = x && typeof x === 'object' ? String(x.r || '') : ''; return r.indexOf('W:') === 0 ? mine[r.slice(2)] || null : null; }).filter(Boolean);
    };
    var fed = {};
    ko.forEach(function (m) { feeds(m).forEach(function (f) { fed[f.id] = true; }); });
    if (!Object.keys(fed).length) return null;
    var depth = function (m, n) { return n > 8 ? 1 : 1 + feeds(m).reduce(function (d, f) { return Math.max(d, depth(f, n + 1)); }, 0); };
    var roots = ko.filter(function (m) { return !fed[m.id]; }).map(function (m) { return { m: m, d: depth(m, 0) }; }).sort(function (x, y) { return y.d - x.d; });
    if (!roots.length) return null;
    var n = roots[0].d, col = function (k) { return 'calc((100% + ' + G + 'em) / ' + n + ' * ' + k + ')'; };
    var trees = roots.map(function (r) {
      var items = [];
      var place = function (m, k, y0, deep) {
        var y = y0, cs = [];
        if (deep < 8) feeds(m).forEach(function (f) { var q = place(f, k - 1, y, deep + 1); y += q.h; cs.push(q.c); });
        var h = Math.max(1, y - y0), cc = cs.length ? (cs[0] + cs[cs.length - 1]) / 2 : y0 + h / 2;
        items.push({ m: m, k: k, c: cc, from: cs });
        return { h: h, c: cc };
      };
      var all = place(r.m, n - 1, 0, 0), pct = function (v) { return (v / all.h * 100) + '%'; }, kids = [];
      items.forEach(function (it) {
        var cd = card(it.m, key);
        cd.className += ' tbcard';
        cd.style.left = col(it.k); cd.style.width = 'calc((100% + ' + G + 'em) / ' + n + ' - ' + G + 'em)'; cd.style.top = pct(it.c);
        kids.push(cd);
        if (!it.from.length) return;
        var two = it.from.length > 1 && it.from[it.from.length - 1] > it.from[0];
        var stub = el('i', 'tbl tbs');
        stub.style.left = 'calc(' + col(it.k) + ' - ' + (two ? G / 2 : G) + 'em)'; stub.style.width = (two ? G / 2 : G) + 'em'; stub.style.top = pct(it.c);
        kids.push(stub);
        if (two) {
          var join = el('i', 'tbl tbj');
          join.style.left = 'calc(' + col(it.k) + ' - ' + G + 'em)'; join.style.width = G / 2 + 'em';
          join.style.top = pct(it.from[0]); join.style.height = pct(it.from[it.from.length - 1] - it.from[0]);
          kids.push(join);
        }
      });
      var t = el('div', 'tbr', kids);
      t.style.height = all.h * UNIT + 'em';
      return t;
    });
    return el('div', 'tbracket r' + n, trees);
  }
  // Who finished where, every division on one screen. A division's podium: [[1st], [2nd], [3rd]], each a list of
  // refs: 'W:<match>' / 'L:<match>' (its winner / loser) or 'R:<div>:<pool>:<n>' (place n of a round-robin pool).
  // Two refs in one place: the place is shared. A place not decided yet says so (in play with its court, or pending).
  function placeOf(c, ref) {
    ref = String(ref || '');
    var kind = ref.charAt(0), rest = ref.slice(2);
    if (kind === 'W' || kind === 'L') {
      var m = c.byId[rest];
      if (m && m.done) return { team: (kind === 'W') === (m.w === 'a') ? m.a : m.b };
      return { match: m || null };
    }
    if (kind === 'R') {
      var i = rest.indexOf(':'), j = rest.lastIndexOf(':'), p = c.pool(rest.slice(0, i), rest.slice(i + 1, j)), n = Number(rest.slice(j + 1)) || 1;
      if (p && p.done && p.rows[n - 1] && !(p.tie && n <= 2)) return { team: p.rows[n - 1].team };
    }
    return {};
  }
  function podiumBoard(c) {
    var LAB = ['Champions', '2nd place', '3rd place'];
    var cards = c.divs.map(function (d, i) {
      var spec = d.podium || [], got = [0, 1, 2].map(function (k) { return (spec[k] || []).map(function (r) { return placeOf(c, r); }); });
      var fin = got[0][0] && got[0][0].match && got[1][0] && got[1][0].match === got[0][0].match ? got[0][0].match : null;
      var row = function (k) {
        var have = got[k].filter(function (x) { return x.team; }), wait = got[k].filter(function (x) { return !x.team; })[0];
        return el('div', 'twrow p' + (k + 1) + (have.length ? '' : ' wait'), [el('span', 'tmedal', k + 1), el('div', 'twwho', [
          el('span', 'twlab', LAB[k] + (got[k].length > 1 ? ' (shared)' : '')),
          have.map(function (x) { return el('span', 'tname', x.team.name); }),
          wait || !got[k].length ? el('em', 'twwait', wait && wait.match && wait.match.court ? 'In play \u00b7 Court ' + wait.match.court : 'Pending') : null])]);
      };
      var s = el('section', 'twcard ' + (i % 2 ? 'g' : 'r') + (fin ? ' open' : ''), [el('h2', null, d.name),
        fin ? [el('div', 'twfinal' + (fin.court ? ' live' : ''), [
          el('b', null, fin.court ? 'Final in play \u00b7 Court ' + fin.court : 'Final still to be played'),
          el('span', 'tname', sideName(fin.a, 'short')), el('i', null, 'v'), el('span', 'tname', sideName(fin.b, 'short'))]), row(2)]
          : [row(0), row(1), row(2)]]);
      s.setAttribute('data-div', d.id);
      return s;
    });
    return el('div', 'tboard twin', cards);
  }
  // The whole day in order of play, for the director: what has been played (greyed, "Played"), what is on court,
  // and what is still to start. Two columns, earliest first.
  function orderBoard(c) {
    var by = function (x, y) { return minutes(x.time) - minutes(y.time); };
    var slots = [], at = {};
    c.matches.slice().sort(by).forEach(function (m) { if (!at[m.time]) { at[m.time] = { time: m.time, ms: [] }; slots.push(at[m.time]); } at[m.time].ms.push(m); });
    var weight = function (s) { return 1.9 + s.ms.length; }, total = slots.reduce(function (n, s) { return n + weight(s); }, 0), run = 0, cut = slots.length;
    for (var i = 0; i < slots.length; i++) {
      var w = weight(slots[i]);
      if (run + w / 2 > total / 2) { cut = i; break; }
      run += w;
    }
    var name = function (m, s, me) { return s.id ? el('span', m.done && m.w === me ? 'w' : '', s.short) : el('em', null, s.ph); };
    var row = function (m) {
      var d = c.div(m.div) || {}, ready = !!(m.a.id && m.b.id), label = String(m.label || m.pool || ''), star = /star point/i.test(m.label + ' ' + m.pool);
      var r = el('div', 'trow' + (m.done ? ' played' : m.court ? ' live' : ready ? ' ready' : ' waiting'), [
        el('span', 'tdchip', d.tag || d.name || ''),
        el('span', 'tlabel', label.replace(/\s*\(star point\)/i, '') + (star ? ' \u2605' : '')),
        el('span', 'tname', [name(m, m.a, 'a'), el('i', null, 'vs'), name(m, m.b, 'b')]),
        m.done ? el('span', 'tscore', m.wo ? 'W/O' : m.sets.map(function (x) { return x[0] + '-' + x[1]; }).join('  ')) : null,
        m.done ? el('span', 'tstamp', 'Played') : m.court ? el('span', 'tstamp court', 'In play \u00b7 Court ' + m.court) : null]);
      r.style.setProperty('--c', d.color || '#12508f');
      r.setAttribute('data-match', m.id);
      return r;
    };
    var col = function (list) { return el('div', 'tocol', list.map(function (s) { return el('section', 'toslot', [el('h3', null, clock(s.time)), s.ms.map(row)]); })); };
    var done = c.matches.filter(function (m) { return m.done; }).length;
    var e = el('div', 'tboard torder', [col(slots.slice(0, cut)), col(slots.slice(cut))]);
    e.setAttribute('data-played', done + '/' + c.matches.length);
    return e;
  }
  // board: one of def.boards (or a division's id). Returns the element to put on the screen.
  // opts.qr: the QR code (an element) players scan to type their own score; shown beside a division board.
  function board(def, res, boardId, opts) {
    var c = compute(def, res), b = (def.boards || []).filter(function (x) { return x.id === boardId; })[0] || (c.div(boardId) ? { id: boardId, divs: [boardId] } : null);
    if (!b) return el('div', 'tboard', el('p', 'tnone', 'This board is not part of the tournament.'));
    if (b.order) return orderBoard(c);
    if (b.podium) return podiumBoard(c);
    var qr = opts && opts.qr, two = (b.divs || []).length > 1;
    var by = function (x, y) { return minutes(x.time) - minutes(y.time); };
    var secs = (b.divs || []).map(function (id) {
      var d = c.div(id);
      if (!d) return null;
      var pls = (d.pools || []).map(function (p) { return c.pool(id, p.name); }).filter(Boolean);
      var ko = c.matches.filter(function (m) { return m.div === id && !m.pool; }).sort(by);
      var br = !pls.length && ko.length ? bracket(c, ko, two ? 'short' : 'name') : null;
      var s = el('section', 'tdiv', [
        b.divs.length > 1 ? el('h2', null, d.name) : null,
        pls.length ? el('div', 'tpools k' + pls.length, pls.map(poolBox)) : null,
        br ? br : ko.length ? el('div', 'tko k' + Math.min(ko.length, 6) + (pls.length ? ' after' : ''), ko.map(function (m) { return card(m, two && ko.length > 4 ? 'short' : 'name'); })) : null]);
      s.style.setProperty('--c', d.color || '#12508f');
      s.setAttribute('data-div', id);
      return s;
    });
    return el('div', 'tboard n' + (b.divs || []).length + (qr ? ' hasqr' : ''), [secs,
      qr ? el('aside', 'tqr', [el('b', null, 'Enter your score here'), qr, el('span', null, 'Match finished? Scan with your phone camera and type the score.')]) : null]);
  }

  var T = { PATH: PATH, SUB: SUB, PING: PING, compute: compute, winnerOf: winnerOf, checkSets: checkSets, subKey: subKey, merge: merge, load: load, stamp: stamp, minutes: minutes, clock: clock, board: board, placeOf: placeOf, raffle: raffle };
  if (typeof module !== 'undefined' && module.exports) module.exports = T;
  root.Tourney = T;
})(typeof self !== 'undefined' ? self : this);
