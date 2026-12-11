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
 */
(function (root) {
  'use strict';
  var PATH = 'pub/tourney';

  function winnerOf(sets) {
    var a = 0, b = 0;
    (sets || []).forEach(function (s) { if (s[0] > s[1]) a++; else if (s[1] > s[0]) b++; });
    return a >= 2 && a > b ? 'a' : b >= 2 && b > a ? 'b' : '';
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
      var o = out[id] = { id: id, div: m.div, time: m.time, label: m.label || '', pool: m.pool || '', a: { ph: '' }, b: { ph: '' }, sets: [], w: '', wo: false, done: false, stale: false, court: 0 };
      o.a = side(m.a); o.b = side(m.b);
      var r = res[id];
      if (r) {
        o.court = Number(r.court) || 0;
        if ((r.w === 'a' || r.w === 'b') && o.a.id && o.b.id) {
          // a result belongs to the two teams it was entered for: if an earlier result was changed and other teams
          // are in this match now, it has to be entered again
          if ((r.ta && r.ta !== o.a.id) || (r.tb && r.tb !== o.b.id)) o.stale = true;
          else { o.sets = (r.sets || []).map(function (s) { return [Number(s[0]) || 0, Number(s[1]) || 0]; }); o.w = r.w; o.wo = !!r.wo; o.done = true; }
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
  function state(m) { return m.done ? (m.wo ? 'Walkover' : 'Final score') : m.court ? 'Court ' + m.court : ''; }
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
        el('span', 'ttime', [m.time, !m.done && m.court ? el('small', null, 'Court ' + m.court) : null]),
        el('div', 'tlines', [line(m, m.a, 'a', 'short'), line(m, m.b, 'b', 'short')])]);
      r.setAttribute('data-match', m.id);
      return r;
    });
    return el('div', 'tpool' + (p.winner ? ' decided' : ''), [
      el('h3', null, [p.name, p.tie ? el('small', null, 'Tied: the director decides') : null]),
      el('div', 'tpbody', [el('table', 'tstand', [el('thead', null, head), el('tbody', null, rows)]), el('div', 'tpms', ms)])]);
  }
  // board: one of def.boards (or a division's id). Returns the element to put on the screen.
  function board(def, res, boardId) {
    var c = compute(def, res), b = (def.boards || []).filter(function (x) { return x.id === boardId; })[0] || (c.div(boardId) ? { id: boardId, divs: [boardId] } : null);
    if (!b) return el('div', 'tboard', el('p', 'tnone', 'This board is not part of the tournament.'));
    var by = function (x, y) { return minutes(x.time) - minutes(y.time); };
    var secs = (b.divs || []).map(function (id) {
      var d = c.div(id);
      if (!d) return null;
      var pls = (d.pools || []).map(function (p) { return c.pool(id, p.name); }).filter(Boolean);
      var ko = c.matches.filter(function (m) { return m.div === id && !m.pool; }).sort(by);
      var s = el('section', 'tdiv', [
        b.divs.length > 1 ? el('h2', null, d.name) : null,
        pls.length ? el('div', 'tpools k' + pls.length, pls.map(poolBox)) : null,
        ko.length ? el('div', 'tko k' + Math.min(ko.length, 6) + (pls.length ? ' after' : ''), ko.map(function (m) { return card(m, 'name'); })) : null]);
      s.style.setProperty('--c', d.color || '#12508f');
      s.setAttribute('data-div', id);
      return s;
    });
    return el('div', 'tboard n' + (b.divs || []).length, secs);
  }

  var T = { PATH: PATH, compute: compute, winnerOf: winnerOf, minutes: minutes, clock: clock, board: board };
  if (typeof module !== 'undefined' && module.exports) module.exports = T;
  root.Tourney = T;
})(typeof self !== 'undefined' ? self : this);
