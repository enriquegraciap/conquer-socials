/*
 * Tournament day, for the players' phones: a menu of the divisions, and the whole order of play under it.
 * Tapping a division opens its own page: the format, the teams or pools, and that division's matches.
 * Everything comes from the same draw the director's iPad and the TVs use (see tourney.js), so times, names and
 * results are the ones on the TVs; the page looks again every 20 seconds.
 *
 * The address: <public address>?v=tournament (wrap.js), or t/ on this site. ?d=<division> or #<division> opens one.
 * Extra things this page reads from the draw:
 *   def.theme  { head, bg, accent }       the page's colours
 *   def.rules  [[ 'Match format', '...' ]]  the lines at the foot of every page
 *   divs[].info, divs[].note              a division's format in a line, and a note under its matches
 */
(function () {
  'use strict';
  var S = window.Store, T = window.Tourney, app = document.getElementById('app');
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var params = new URLSearchParams(location.search);
  var st = { def: null, res: {}, rev: undefined, on: false, loaded: false, failed: false, div: '' };

  function h(tag, attrs, kids) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) return;
      if (k === 'class') e.className = v; else e.setAttribute(k, v);
    });
    var add = function (c) {
      if (c === null || c === undefined || c === false) return;
      if (Array.isArray(c)) { c.forEach(add); return; }
      e.appendChild(typeof c === 'object' ? c : document.createTextNode(String(c)));
    };
    add(kids);
    return e;
  }
  function longDate(d) { var x = new Date(d + 'T12:00:00'); return isNaN(x) ? '' : DAYS[x.getDay()] + ', ' + MONTHS[x.getMonth()] + ' ' + x.getDate(); }
  function isStar(m) { return /star point/i.test(m.label + ' ' + m.pool); }
  function plain(s) { return String(s || '').replace(/\s*\(star point\)/i, ''); }
  function colour(c) { return /^#[0-9a-f]{3,8}$/i.test(String(c || '')) ? c : ''; }

  // ---------------------------------------------------------------- data
  function load() {
    return Promise.all([S.get(T.PATH + '/head'), S.get(T.PATH + '/def'), S.get(T.PATH + '/m'), S.get(T.PATH + '/rev')]).then(function (got) {
      st.on = !!(got[0] && got[0].on && got[1]);
      st.def = got[1] || null; st.res = got[2] || {}; st.rev = got[3]; st.loaded = true; st.failed = false;
      draw();
    }, function () { st.failed = true; if (!st.loaded) draw(); });
  }
  function poll() {
    S.get(T.PATH + '/rev').then(function (rev) { if (rev !== st.rev || st.failed) load(); }, function () { /* next time */ });
  }

  // ---------------------------------------------------------------- pieces
  function side(m, s, key) {
    var won = m.done && ((m.w === 'a') === (s === m.a));
    var sets = m.done && !m.wo ? m.sets.map(function (x) { return h('b', null, s === m.a ? x[0] : x[1]); }) : m.done && m.wo ? h('b', { class: 'wo' }, won ? 'W/O' : '') : null;
    return h('div', { class: 'tp-side' + (won ? ' won' : '') + (m.done && !won ? ' lost' : '') }, [
      s.id ? h('span', { class: 'tp-name' }, s[key]) : h('em', { class: 'tp-name' }, s.ph),
      sets ? h('span', { class: 'tp-sets' }, sets) : null]);
  }
  function tags(m) {
    return [isStar(m) ? h('span', { class: 'tp-star' }, '★ Star point') : null,
      !m.done && m.court ? h('span', { class: 'tp-court' }, 'Court ' + m.court) : null,
      m.done ? h('span', { class: 'tp-done' }, 'Final score') : null];
  }
  // one match of the order of play (short names, the division's chip)
  function row(c, m) {
    var d = c.div(m.div) || {};
    return h('div', { class: 'tp-row' + (m.done ? ' done' : ''), 'data-match': m.id }, [
      h('div', { class: 'tp-rowhead' }, [h('span', { class: 'tp-chip', style: 'background:' + (colour(d.color) || '#555') }, d.tag || d.name || ''), h('span', { class: 'tp-label' }, plain(m.label)), tags(m)]),
      side(m, m.a, 'short'), side(m, m.b, 'short')]);
  }
  // one match of a division's page (the time beside it, whole names)
  function card(c, m, key) {
    var d = c.div(m.div) || {};
    return h('div', { class: 'tp-card' + (m.done ? ' done' : ''), 'data-match': m.id, style: 'border-left-color:' + (colour(d.color) || '#555') }, [
      h('div', { class: 'tp-when' }, [h('b', null, m.time), h('i', null, T.minutes(m.time) < 720 ? 'AM' : 'PM')]),
      h('div', { class: 'tp-what' }, [h('div', { class: 'tp-rowhead' }, [h('span', { class: 'tp-label' }, plain(m.label)), tags(m)]), side(m, m.a, key || 'name'), side(m, m.b, key || 'name')])]);
  }
  function byTime(list) { return list.slice().sort(function (x, y) { return T.minutes(x.time) - T.minutes(y.time); }); }
  // (on a division's page, the line about pools only where there are pools)
  function rules(d) {
    var list = (st.def.rules || []).filter(function (r) { return Array.isArray(r) && r[1] && !(d && !(d.pools || []).length && /^pools?\b/i.test(r[0])); });
    return list.length ? h('footer', { class: 'tp-rules' }, list.map(function (r) { return h('p', null, [h('b', null, r[0] + (/[.:?!]$/.test(r[0]) ? ' ' : ': ')), r[1]]); })) : null;
  }
  function top(sub) {
    return h('header', { class: 'tp-top' }, [
      h('img', { src: S.asset('conquer-wordmark-white.png'), alt: 'Conquer Padel Club', class: 'tp-logo' }),
      h('div', { class: 'tp-title' }, [h('h1', null, st.def.name || 'Tournament'), h('p', null, [sub, st.def.date && longDate(st.def.date) ? (sub ? ' · ' : '') + longDate(st.def.date) : ''])])]);
  }

  // ---------------------------------------------------------------- the menu and the order of play
  function home(c) {
    var slots = {}, order = [];
    byTime(c.matches).forEach(function (m) { if (!slots[m.time]) { slots[m.time] = []; order.push(m.time); } slots[m.time].push(m); });
    var played = c.matches.filter(function (m) { return m.done; }).length;
    return [top('Order of play'), h('main', { class: 'tp-main' }, [
      h('h2', null, 'Divisions'),
      h('p', { class: 'tp-hint' }, 'Tap your division for its draw, teams and match times.'),
      h('nav', { class: 'tp-divs' }, c.divs.map(function (d) {
        return h('a', { class: 'tp-div', href: '#' + encodeURIComponent(d.id), 'data-div': d.id, style: 'border-left-color:' + (colour(d.color) || '#555') }, [
          h('b', null, d.name), d.info ? h('span', null, String(d.info).replace(/ · /g, ', ')) : null, h('i', { 'aria-hidden': 'true' }, '›')]);
      })),
      h('h2', { id: 'order' }, 'Order of play'),
      h('p', { class: 'tp-hint' }, played ? played + ' of ' + c.matches.length + ' matches played. Results show here as they come in.' : 'Every match of the day, by start time.'),
      order.map(function (t) {
        return h('section', { class: 'tp-slot' }, [h('h3', null, T.clock(t)), h('div', { class: 'tp-rows' }, slots[t].map(function (m) { return row(c, m); }))]);
      }),
      rules()])];
  }

  // ---------------------------------------------------------------- one division
  function standing(p) {
    var any = p.rows.some(function (r) { return r.p > 0; });
    return h('div', { class: 'tp-teams' }, p.rows.map(function (r) {
      return h('div', { class: 'tp-team' + (p.winner === r.team.id ? ' top' : '') }, [h('span', null, r.team.name), any ? h('b', null, r.w + '-' + r.l) : null]);
    }));
  }
  function division(c, d) {
    var mine = byTime(c.matches.filter(function (m) { return m.div === d.id; })), col = colour(d.color) || '#555';
    var pools = (d.pools || []).map(function (p) { return c.pool(d.id, p.name); }).filter(Boolean);
    var rest = mine.filter(function (m) { return !m.pool; });
    var teams = (d.teams || []).map(function (id) { return (st.def.teams || {})[id]; }).filter(Boolean);
    return [top(d.name), h('main', { class: 'tp-main' }, [
      h('a', { class: 'tp-back', href: '#' }, '‹ All divisions and order of play'),
      h('h1', { class: 'tp-divname' }, d.name),
      d.info ? h('p', { class: 'tp-info' }, d.info) : null,
      h('div', { class: 'tp-bar', style: 'background:' + col }),
      pools.length ? [h('h2', null, pools.length > 1 ? 'Pools and pool matches' : 'Teams and matches'), h('div', { class: 'tp-pools' }, pools.map(function (p) {
        return h('div', { class: 'tp-pool' }, [
          h('div', { class: 'tp-poolhead', style: 'background:' + col }, [plain(p.name), /star point/i.test(p.name) ? h('span', { class: 'tp-star' }, '★ Star point') : null]),
          standing(p),
          h('div', { class: 'tp-poolms' }, byTime(p.matches).map(function (m) {
            return h('div', { class: 'tp-pm' + (m.done ? ' done' : ''), 'data-match': m.id }, [h('b', { class: 'tp-pmtime' }, m.time), h('div', null, [
              /final/i.test(m.label) || (!m.done && m.court) ? h('div', { class: 'tp-rowhead' }, [/final/i.test(m.label) ? h('span', { class: 'tp-label' }, plain(m.label)) : null, !m.done && m.court ? h('span', { class: 'tp-court' }, 'Court ' + m.court) : null]) : null,
              side(m, m.a, 'short'), side(m, m.b, 'short')])]);
          }))]);
      }))] : null,
      !pools.length && teams.length ? [h('h2', null, 'Teams'), h('div', { class: 'tp-pool' }, h('div', { class: 'tp-teams two' }, teams.map(function (t) { return h('div', { class: 'tp-team' }, h('span', null, t.n)); })))] : null,
      rest.length ? [h('h2', null, pools.length ? (rest.length > 1 ? 'Semifinals and final' : 'Final') : 'Order of play'), rest.map(function (m) { return card(c, m); })] : null,
      d.note ? h('p', { class: 'tp-note' }, d.note) : null,
      rules(d)])];
  }

  // ---------------------------------------------------------------- the page
  function route() { var x = decodeURIComponent((location.hash || '').replace(/^#/, '')); st.div = /^[\w-]{1,30}$/.test(x) ? x : ''; }
  function draw() {
    var kids, theme = (st.def && st.def.theme) || {};
    ['head', 'bg', 'accent'].forEach(function (k) { if (colour(theme[k])) document.body.style.setProperty('--tp-' + k, theme[k]); else document.body.style.removeProperty('--tp-' + k); });
    if (!st.loaded) kids = h('p', { class: 'tp-empty' }, st.failed ? 'Could not load the tournament. Check your connection and try again.' : 'Loading…');
    else if (!st.on) kids = h('p', { class: 'tp-empty' }, 'There is no tournament on right now.');
    else {
      var c = T.compute(st.def, st.res), d = st.div ? c.div(st.div) : null;
      kids = d ? division(c, d) : home(c);
      document.title = (d ? d.name + ' · ' : '') + (st.def.name || 'Tournament') + ' · Conquer Padel Club';
    }
    while (app.firstChild) app.removeChild(app.firstChild);
    [].concat(kids).forEach(function (k) { if (k) app.appendChild(k); });
  }

  if (!location.hash && params.get('d')) { try { history.replaceState(null, '', location.pathname + location.search + '#' + encodeURIComponent(params.get('d'))); } catch (e) { /* stays on the menu */ } }
  route(); draw();
  window.addEventListener('hashchange', function () { route(); draw(); window.scrollTo(0, 0); });
  load();
  setInterval(function () { if (!document.hidden) poll(); }, 20000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) poll(); });
})();
