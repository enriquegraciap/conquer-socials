/*
 * Tournament day, for the players' phones: a menu of the divisions, and the whole order of play under it.
 * Tapping a division opens its own page: the format, the teams or pools, and that division's matches.
 * Everything comes from the same draw the director's iPad and the TVs use (see tourney.js), so times, names and
 * results are the ones on the TVs; the page looks again every 20 seconds.
 *
 * The address: <public address>?v=tournament (wrap.js), or t/ on this site. ?d=<division> or #<division> opens one.
 * ?d=score (or #score, or score.<division>.<division> for some divisions only) is where players type their own
 * score: pick the match, type the sets, check, send. It is what the QR code on the TVs opens (see tourney.js).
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
  var st = { def: null, res: {}, rev: undefined, on: false, loaded: false, failed: false, div: '', score: false, filter: [], pick: '', buf: null, err: '', sure: null, sending: false, sent: null };

  function h(tag, attrs, kids) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) return;
      if (k === 'class') e.className = v; else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v); else e.setAttribute(k, v);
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
    return T.load(S).then(function (got) {
      st.on = !!(got.head && got.head.on && got.def);
      st.def = got.def || null; st.res = got.res; st.rev = got.stamp; st.loaded = true; st.failed = false;
      if (!typing()) draw();                      // (never under someone's fingers)
    }, function () { st.failed = true; if (!st.loaded) draw(); });
  }
  function poll() {
    T.stamp(S).then(function (rev) { if (rev !== st.rev || st.failed) load(); }, function () { /* next time */ });
  }
  function typing() { return st.score && !!st.pick && !st.sent && !st.sending; }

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
      !m.done && m.court ? h('span', { class: 'tp-court' }, 'In play \u00b7 Court ' + m.court) : null,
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
      h('a', { class: 'tp-scorelink', href: '#score', id: 'toScore' }, 'Match finished? Enter your score \u203a'),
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
              /final/i.test(m.label) || (!m.done && m.court) ? h('div', { class: 'tp-rowhead' }, [/final/i.test(m.label) ? h('span', { class: 'tp-label' }, plain(m.label)) : null, !m.done && m.court ? h('span', { class: 'tp-court' }, 'In play \u00b7 Court ' + m.court) : null]) : null,
              side(m, m.a, 'short'), side(m, m.b, 'short')])]);
          }))]);
      }))] : null,
      !pools.length && teams.length ? [h('h2', null, 'Teams'), h('div', { class: 'tp-pool' }, h('div', { class: 'tp-teams two' }, teams.map(function (t) { return h('div', { class: 'tp-team' }, h('span', null, t.n)); })))] : null,
      rest.length ? [h('h2', null, pools.length ? (rest.length > 1 ? 'Semifinals and final' : 'Final') : 'Order of play'), rest.map(function (m) { return card(c, m); })] : null,
      d.note ? h('p', { class: 'tp-note' }, d.note) : null,
      h('a', { class: 'tp-scorelink', href: '#score.' + encodeURIComponent(d.id) }, 'Match finished? Enter your score \u203a'),
      rules(d)])];
  }

  // ---------------------------------------------------------------- typing your own score
  function setsText(sets) { return sets.map(function (x) { return x[0] + '-' + x[1]; }).join(', '); }
  function readSets(b) {
    var sets = [];
    for (var i = 0; i < 3; i++) {
      var x = String(b[i][0]).trim(), y = String(b[i][1]).trim();
      if (x === '' && y === '') continue;
      if (!/^\d{1,2}$/.test(x) || !/^\d{1,2}$/.test(y) || sets.length !== i) return null;
      sets.push([Number(x), Number(y)]);
    }
    return sets;
  }
  function pick(id) { st.pick = id; st.buf = [['', ''], ['', ''], ['', '']]; st.err = ''; st.sure = null; st.sent = null; draw(); window.scrollTo(0, 0); }
  function check(m) {
    var sets = readSets(st.buf), bad = !sets ? 'Type the games of each set for both teams (numbers only).' : T.checkSets(sets);
    if (bad) { st.err = bad; st.sure = null; draw(); return; }
    st.err = ''; st.sure = { sets: sets, w: T.winnerOf(sets) };
    draw();
  }
  function send(id) {
    if (st.sending || !st.sure) return;
    var sure = st.sure;
    st.sending = true; st.err = ''; draw();
    var fail = function (msg) { st.sending = false; st.err = msg; draw(); };
    // look again first: the match may have had its score typed in the meantime (the director, or the other team)
    T.load(S).then(function (got) {
      st.def = got.def || st.def; st.res = got.res; st.rev = got.stamp;
      var m = T.compute(st.def, st.res).byId[id];
      if (!m || !m.a.id || !m.b.id) return fail('This match cannot take a score right now. Please tell the tournament desk.');
      if (m.done) { st.sending = false; st.pick = ''; st.sure = null; st.err = 'That match already has a score (' + (m.wo ? 'walkover' : setsText(m.sets)) + '). If it is wrong, please tell the tournament desk.'; draw(); return; }
      var now = Date.now(), up = {}, sa = 0, sb = 0;
      sure.sets.forEach(function (x) { if (x[0] > x[1]) sa++; else sb++; });
      up[T.SUB + '/' + T.subKey(st.def) + '/' + id + '/p'] = { sa: sa, sb: sb, at: now, sets: sure.sets, ta: m.a.id, tb: m.b.id };
      up[T.PING] = now;
      return S.writePublic(up).then(function () {
        st.sent = { a: m.a.name, b: m.b.name, w: sure.w, sets: sure.sets };
        st.sending = false; st.pick = ''; st.sure = null;
        draw(); window.scrollTo(0, 0);
        load();
      });
    }).catch(function () { fail('Not sent: no connection. Check your signal and press Send again.'); });
  }
  function scorePage(c) {
    var back = h('a', { class: 'tp-back', href: '#' }, '\u2039 Draws and order of play');
    if (st.sent) {
      var s = st.sent;
      return [top('Enter your score'), h('main', { class: 'tp-main' }, [back, h('div', { class: 'tp-form tp-thanks', id: 'thanks' }, [
        h('b', null, 'Score saved'),
        h('p', null, [(s.w === 'a' ? s.a : s.b) + ' won ' + setsText(s.sets.map(function (x) { return s.w === 'a' ? x : [x[1], x[0]]; })) + '.']),
        h('p', { class: 'tp-help' }, 'It is on the TVs now. Thank you!'),
        h('div', { class: 'tp-btns', style: 'justify-content:center' }, [h('button', { class: 'tp-btn ghost', type: 'button', onclick: function () { st.sent = null; draw(); } }, 'Enter another score')])])])];
    }
    var m = st.pick ? c.byId[st.pick] : null;
    if (m && m.a.id && m.b.id && !m.done) {
      var d = c.div(m.div) || {}, sure = st.sure;
      var head = h('div', { class: 'tp-rowhead' }, [h('span', { class: 'tp-chip', style: 'background:' + (colour(d.color) || '#555') }, d.tag || d.name || ''), h('span', { class: 'tp-label' }, m.time + ' \u00b7 ' + plain(m.label || m.pool)), isStar(m) ? h('span', { class: 'tp-star' }, '\u2605 Star point') : null]);
      var input = function (i, j, label) {
        return h('input', { type: 'text', inputmode: 'numeric', pattern: '[0-9]*', maxlength: 2, autocomplete: 'off', class: i === 2 ? 'tb' : '', 'aria-label': label, value: st.buf[i][j], 'data-in': i + '' + j,
          oninput: function (e) { var v = e.target.value.replace(/\D/g, ''); st.buf[i][j] = v; if (e.target.value !== v) e.target.value = v; } });
      };
      var rowOf = function (side, j) {
        return h('div', { class: 'tp-frow' }, [h('span', null, side.name)].concat(sure
          ? [0, 1, 2].map(function (i) { return h('b', { style: 'text-align:center;font-size:24px' }, sure.sets[i] ? sure.sets[i][j] : ''); })
          : [input(0, j, 'Set 1, ' + side.short), input(1, j, 'Set 2, ' + side.short), input(2, j, 'Tie-break, ' + side.short)]));
      };
      return [top('Enter your score'), h('main', { class: 'tp-main' }, [
        h('button', { class: 'tp-back', type: 'button', onclick: function () { st.pick = ''; st.sure = null; st.err = ''; draw(); } }, '\u2039 Another match'),
        h('div', { class: 'tp-form', 'data-form': m.id }, [head,
          h('div', { class: 'tp-frow cols' }, [h('span'), h('span', null, 'Set 1'), h('span', null, 'Set 2'), h('span', null, 'Tie-break')]),
          rowOf(m.a, 0), rowOf(m.b, 1),
          st.err ? h('p', { class: 'tp-err', role: 'alert' }, st.err) : null,
          sure ? h('div', { class: 'tp-sure', id: 'sure' }, [h('b', null, (sure.w === 'a' ? m.a.name : m.b.name) + ' won.'), 'Is this score right? Once sent it goes on the TVs.']) : [
            h('p', { class: 'tp-help' }, 'A set is first to 6 games. At 5-5 a tie-break decides the set: type it as 6-5.'),
            h('p', { class: 'tp-help' }, 'One set each? Type the super tie-break (to 10 points) in the last box. Otherwise leave it empty.')],
          h('div', { class: 'tp-btns' }, sure ? [
            h('button', { class: 'tp-btn', type: 'button', id: 'send', disabled: st.sending ? '' : null, onclick: function () { send(m.id); } }, st.sending ? 'Sending\u2026' : 'Yes, send the score'),
            h('button', { class: 'tp-btn ghost', type: 'button', onclick: function () { st.sure = null; draw(); } }, 'Change')
          ] : [h('button', { class: 'tp-btn', type: 'button', id: 'check', onclick: function () { check(m); } }, 'Check the score')])])])];
    }
    var known = st.filter.filter(function (id) { return !!c.div(id); });
    var open = byTime(c.matches.filter(function (x) { return x.a.id && x.b.id && !x.done && (!known.length || known.indexOf(x.div) >= 0); }));
    var chip = function (ids, label) {
      var on = ids.join() === known.join();
      return h('button', { type: 'button', class: 'tp-fchip' + (on ? ' on' : ''), 'data-f': ids.join('.') || 'all', onclick: function () { st.filter = ids; draw(); } }, label);
    };
    return [top('Enter your score'), h('main', { class: 'tp-main' }, [back,
      h('h2', null, 'Which match did you play?'),
      st.err ? h('p', { class: 'tp-err', role: 'alert' }, st.err) : null,
      h('div', { class: 'tp-chips' }, [chip([], 'All')].concat(c.divs.map(function (d) { return chip([d.id], d.name); }))),
      open.length ? open.map(function (x) {
        var d = c.div(x.div) || {};
        return h('button', { class: 'tp-pick', type: 'button', 'data-pick': x.id, style: 'border-left-color:' + (colour(d.color) || '#555'), onclick: function () { pick(x.id); } }, [
          h('span', { class: 'tp-rowhead' }, [h('span', { class: 'tp-chip', style: 'background:' + (colour(d.color) || '#555') }, d.tag || d.name || ''), h('span', { class: 'tp-label' }, x.time + ' \u00b7 ' + plain(x.label || x.pool)), !x.done && x.court ? h('span', { class: 'tp-court' }, 'In play \u00b7 Court ' + x.court) : null]),
          h('span', { class: 'tp-vs' }, x.a.name), h('span', { class: 'tp-vs' }, x.b.name),
          h('span', { class: 'tp-go' }, 'Type the score \u203a')]);
      }) : h('p', { class: 'tp-note' }, 'No match here is waiting for a score right now. A match shows up as soon as both its teams are known.'),
      h('p', { class: 'tp-help' }, 'A wrong score already sent? Tell the tournament desk and they will correct it.')])];
  }

  // ---------------------------------------------------------------- the page
  function route() {
    var x = decodeURIComponent((location.hash || '').replace(/^#/, ''));
    st.score = /^score(\.[\w-]{1,30}){0,8}$/.test(x);
    st.div = !st.score && /^[\w-]{1,30}$/.test(x) ? x : '';
    st.filter = st.score ? x.split('.').slice(1) : [];
    st.pick = ''; st.sure = null; st.err = ''; st.sent = null; st.sending = false;
  }
  function draw() {
    var kids, theme = (st.def && st.def.theme) || {};
    ['head', 'bg', 'accent'].forEach(function (k) { if (colour(theme[k])) document.body.style.setProperty('--tp-' + k, theme[k]); else document.body.style.removeProperty('--tp-' + k); });
    if (!st.loaded) kids = h('p', { class: 'tp-empty' }, st.failed ? 'Could not load the tournament. Check your connection and try again.' : 'Loading…');
    else if (!st.on) kids = h('p', { class: 'tp-empty' }, 'There is no tournament on right now.');
    else {
      var c = T.compute(st.def, st.res), d = st.div ? c.div(st.div) : null;
      kids = st.score ? scorePage(c) : d ? division(c, d) : home(c);
      document.title = (st.score ? 'Enter your score · ' : d ? d.name + ' · ' : '') + (st.def.name || 'Tournament') + ' · Conquer Padel Club';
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
