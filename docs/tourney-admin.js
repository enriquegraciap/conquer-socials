/*
 * Tournament scoring: the director's page (one iPad). Every match of the day in order of play; type the score,
 * press Save, and the TVs follow. Winners move on to their next match by themselves.
 */
(function () {
  'use strict';
  var S = window.Store, T = window.Tourney, app = document.getElementById('app');
  var st = { def: null, res: {}, rev: null, loaded: false, error: '', filter: 'all', hideDone: false, edit: {}, buf: {}, wo: {}, saving: '', toast: '', needKey: null, keyWrong: false, keyInput: '', teamsOpen: false, sure: '' };
  var toastTimer = null;

  function h(tag, attrs, kids) {
    var el = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) return;
      if (k === 'class') el.className = v;
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else if (k === 'value') el.value = v;
      else el.setAttribute(k, v === true ? '' : v);
    });
    var add = function (c) {
      if (c === null || c === undefined || c === false) return;
      if (Array.isArray(c)) { c.forEach(add); return; }
      el.appendChild(typeof c === 'object' ? c : document.createTextNode(String(c)));
    };
    add(kids);
    return el;
  }
  function btn(label, cls, onclick, extra) {
    var a = { class: 'btn ' + (cls || ''), type: 'button', onclick: onclick };
    if (extra) Object.keys(extra).forEach(function (k) { a[k] = extra[k]; });
    return h('button', a, label);
  }
  function toast(msg) { st.toast = msg; clearTimeout(toastTimer); toastTimer = setTimeout(function () { st.toast = ''; render(); }, 4500); render(); }

  // ---------------------------------------------------------------- data
  function load() {
    return T.load(S).then(function (x) {
      st.def = x.def; st.res = x.res; st.rev = x.stamp; st.raffle = x.raffle; st.loaded = true; st.error = '';
      render();
    }).catch(function () { st.error = 'No connection to the database. Trying again…'; render(); });
  }
  function dirty() { return Object.keys(st.buf).length > 0; }
  setInterval(function () {
    if (document.hidden || st.saving || st.needKey) return;
    T.stamp(S).then(function (rev) {
      if (st.error) { st.error = ''; if (!dirty()) return load(); render(); }
      if (rev !== st.rev && !dirty()) load();
    }).catch(function () { if (!st.error) { st.error = 'No connection to the database. Trying again…'; render(); } });
  }, 4000);
  // Every change goes through here: the paths under the tournament, plus the counter the TVs watch.
  function write(up, done) {
    var body = {}, rev = Date.now();
    Object.keys(up).forEach(function (k) { body[k.charAt(0) === '/' ? k.slice(1) : T.PATH + '/' + k] = up[k]; });      // ("/..." is a whole path)
    body[T.PATH + '/rev'] = rev;
    var again = function () { write(up, done); };
    st.saving = 'Saving…'; render();
    S.write(body).then(function () {
      st.saving = '';
      if (done) done();
      return load();
    }).catch(function (err) {
      st.saving = '';
      if (err.status === 401 || err.status === 403) { st.needKey = again; st.keyWrong = !!S.getKey(); st.keyInput = ''; render(); }
      else toast('Not saved: no connection. Check the Wi-Fi and press Save again.');
    });
  }

  // ---------------------------------------------------------------- a match
  function buf(m) {
    if (st.buf[m.id]) return st.buf[m.id];
    var b = [['', ''], ['', ''], ['', '']];
    m.sets.forEach(function (s, i) { if (i < 3) b[i] = [String(s[0]), String(s[1])]; });
    return b;
  }
  function readSets(b) {
    var sets = [];
    for (var i = 0; i < 3; i++) {
      var x = String(b[i][0]).trim(), y = String(b[i][1]).trim();
      if (x === '' && y === '') continue;
      if (!/^\d{1,2}$/.test(x) || !/^\d{1,2}$/.test(y)) return null;
      if (sets.length !== i) return null;                // a gap: set 2 typed without set 1
      sets.push([Number(x), Number(y)]);
    }
    return sets;
  }
  function save(m) {
    var b = buf(m), sets = readSets(b);
    if (!sets || !sets.length) return toast('Type the games of each set for both teams.');
    var w = T.winnerOf(sets);
    if (!w) return toast(sets.length === 2 ? 'One set each: type the super tie-break too.' : 'That score has no winner yet. Check the sets.');
    if (sets.length === 3 && T.winnerOf(sets.slice(0, 2))) return toast('The first two sets already decide it. Clear the tie-break.');
    // a score that is not a usual one (sets to 6, 6-5 after the tie-break at 5-5) is kept only when Save is pressed twice
    var odd = T.checkSets(sets), sig = m.id + ':' + JSON.stringify(sets);
    if (odd && st.sure !== sig) { st.sure = sig; return toast(odd + ' Press Save again to keep this score as it is.'); }
    st.sure = '';
    var r = { sets: sets, w: w, ta: m.a.id, tb: m.b.id, at: Date.now() };
    if (m.court) r.court = m.court;
    var up = objOf('m/' + m.id, r); up[sub(m)] = null;
    write(up, function () { delete st.buf[m.id]; delete st.edit[m.id]; delete st.wo[m.id]; st.toast = ''; });
  }
  // (the score the players typed for this match, if any: the director's result replaces it)
  function sub(m) { return '/' + T.SUB + '/' + T.subKey(st.def) + '/' + m.id + '/p'; }
  function walkover(m, w) {
    var r = { w: w, wo: true, ta: m.a.id, tb: m.b.id, at: Date.now() };
    var up = objOf('m/' + m.id, r); up[sub(m)] = null;
    write(up, function () { delete st.buf[m.id]; delete st.edit[m.id]; delete st.wo[m.id]; });
  }
  function clear(m) {
    if (!window.confirm('Clear this result? The match goes back to "to play".')) return;
    var up = objOf('m/' + m.id, m.court ? { court: m.court } : null); up[sub(m)] = null;
    write(up, function () { delete st.buf[m.id]; delete st.edit[m.id]; delete st.wo[m.id]; });
  }
  function objOf(k, v) { var o = {}; o[k] = v; return o; }
  function nameOf(s) { return s.id ? [s.seed ? h('i', { class: 'tseed' }, s.seed) : null, s.name] : h('em', null, s.ph); }

  function matchCard(m, d, busy) {
    var ready = !!(m.a.id && m.b.id), editing = ready && (!m.done || st.edit[m.id]), b = buf(m), courts = (st.def && st.def.courts) || 7;
    var playing = ready && !m.done && m.court > 0;
    var card = h('div', { class: 'tm' + (m.done ? ' done' : '') + (editing ? ' editing' : '') + (!ready ? ' waiting' : '') + (playing ? ' inplay' : ''), 'data-match': m.id, style: '--c:' + (d.color || '#12508f') });
    var head = h('div', { class: 'tm-h' }, [
      h('span', { class: 'dchip' }, d.tag || d.name), h('span', { class: 'lb' }, m.label),
      m.done ? h('span', { class: 'ok' }, m.wo ? 'Walkover' : 'Finished') : !ready ? h('span', { class: 'wait' }, 'Waiting for earlier results') : null,
      m.done && m.by === 'p' ? h('span', { class: 'byp' }, 'Typed by the players') : null,
      h('span', { class: 'sp' }),
      playing ? h('span', { class: 'playing' }, 'In play \u00b7 Court ' + m.court) : null
    ]);
    // "In play": press the court the match went to. The card turns yellow here and on the TVs; pressing the same
    // court again (or "Not in play") takes it back. A court another match is on cannot be pressed.
    var setCourt = function (n) { write(objOf('m/' + m.id + '/court', n || null)); };
    var courtRow = !m.done && ready ? h('div', { class: 'tm-courts' }, [
      h('span', { class: 'lbl' }, playing ? 'In play on court' : 'In play? Press the court'),
      Array.apply(null, { length: courts }).map(function (_, i) {
        var n = i + 1, mine = m.court === n, taken = !mine && busy && busy[n];
        return h('button', { type: 'button', class: 'cbtn' + (mine ? ' on' : '') + (taken ? ' taken' : ''), 'data-court': n, disabled: taken ? true : null, 'aria-pressed': mine ? 'true' : 'false',
          title: taken ? 'Court ' + n + ' has a match in play' : 'Court ' + n, onclick: function () { setCourt(mine ? 0 : n); } }, String(n));
      }),
      playing ? btn('Not in play', 'small', function () { setCourt(0); }, { 'data-off': m.id }) : null
    ]) : null;
    var input = function (i, j, label) {
      return h('input', { type: 'text', inputmode: 'numeric', pattern: '[0-9]*', maxlength: 2, autocomplete: 'off', class: 'sc' + (i === 2 ? ' tb' : ''), 'aria-label': label, value: b[i][j],
        oninput: function (e) { var cur = buf(m); cur[i][j] = e.target.value.replace(/\D/g, ''); st.buf[m.id] = cur; if (e.target.value !== cur[i][j]) e.target.value = cur[i][j]; },
        onkeydown: function (e) { if (e.key === 'Enter') save(m); } });
    };
    var row = function (s, j, me) {
      var won = m.done && m.w === me;
      return h('div', { class: 'tm-r' + (won ? ' won' : '') }, [
        h('span', { class: 'nm' }, nameOf(s)),
        editing ? [input(0, j, 'Set 1'), input(1, j, 'Set 2'), input(2, j, 'Tie-break')]
          : m.done ? (m.wo ? h('span', { class: 'res' }, won ? 'W/O' : '') : m.sets.map(function (x, i) { return h('span', { class: 'res' + (i === 2 ? ' tb' : '') + (x[j] > x[1 - j] ? ' up' : '') }, x[j]); })) : null
      ]);
    };
    var body = h('div', { class: 'tm-b' }, [
      editing ? h('div', { class: 'tm-r cols' }, [h('span', { class: 'nm' }), h('span', null, 'Set 1'), h('span', null, 'Set 2'), h('span', null, 'Tie-break')]) : null,
      row(m.a, 0, 'a'), row(m.b, 1, 'b')
    ]);
    var foot = null;
    if (m.stale) foot = h('p', { class: 'warn' }, 'The teams in this match changed after its result was typed. Type the result again.');
    if (editing) {
      foot = [foot, h('div', { class: 'tm-f' }, st.wo[m.id] ? [
        h('span', { class: 'hint' }, 'Who won by walkover?'),
        btn(m.a.short, 'small', function () { walkover(m, 'a'); }), btn(m.b.short, 'small', function () { walkover(m, 'b'); }),
        btn('Cancel', 'small', function () { delete st.wo[m.id]; render(); })
      ] : [
        btn('Save result', 'primary', function () { save(m); }, { 'data-save': m.id }),
        m.done ? btn('Cancel', 'small', function () { delete st.edit[m.id]; delete st.buf[m.id]; render(); }) : null,
        m.done ? btn('Clear result', 'small danger', function () { clear(m); }) : null,
        h('span', { class: 'sp' }),
        btn('Walkover', 'small', function () { st.wo[m.id] = true; render(); })
      ])];
    } else if (m.done) {
      foot = h('div', { class: 'tm-f' }, [btn('Change', 'small', function () { st.edit[m.id] = true; render(); }, { 'data-edit': m.id })]);
    }
    card.appendChild(head);
    if (courtRow) card.appendChild(courtRow);
    card.appendChild(body);
    (Array.isArray(foot) ? foot : [foot]).forEach(function (f) { if (f) card.appendChild(f); });
    return card;
  }

  // ---------------------------------------------------------------- the page
  function keyPanel() {
    var go = function () {
      var k = st.keyInput.trim();
      if (!k) return;
      S.setKey(k);
      var then = st.needKey; st.needKey = null; st.keyWrong = false;
      render();
      if (then) then();
    };
    return h('div', { class: 'tkey' }, h('div', { class: 'panel' }, [
      h('h2', null, 'Admin key'),
      h('p', { class: 'hint' }, st.keyWrong ? 'That key was not accepted. Check it and try again.' : 'Type the admin key once on this iPad. It is the same key as for the socials.'),
      h('div', { class: 'row' }, [
        h('input', { type: 'password', id: 'tkey', autocomplete: 'off', value: st.keyInput, style: 'flex:1', oninput: function (e) { st.keyInput = e.target.value; }, onkeydown: function (e) { if (e.key === 'Enter') go(); } }),
        btn('Save', 'primary', go), btn('Cancel', '', function () { st.needKey = null; render(); })
      ])
    ]));
  }
  function render() {
    var keep = document.activeElement && document.activeElement.id === 'tkey';
    var top = h('div', { class: 'topbar' }, [
      h('h1', null, 'Tournament scoring'),
      st.def ? h('span', { class: 'pill' }, st.def.name || 'Tournament') : null,
      h('span', { class: 'spacer' }),
      h('span', { class: 'sync' + (st.error ? ' bad' : '') }, st.error ? 'Offline' : st.saving || 'Saved'),
      h('a', { class: 'linkbtn', href: S.asset('') + (S.getKey() ? '#k=' + encodeURIComponent(S.getKey()) : ''), id: 'toSocials' }, 'Socials')
    ]);
    var kids = [top];
    if (!S.configured) kids.push(h('div', { class: 'wrap' }, h('div', { class: 'panel' }, 'No database address is set in config.js.')));
    else if (!st.loaded) kids.push(h('div', { class: 'wrap' }, h('div', { class: 'panel' }, st.error || 'Loading the tournament…')));
    else if (!st.def || !st.def.matches) kids.push(h('div', { class: 'wrap' }, h('div', { class: 'panel' }, 'No tournament has been set up yet.')));
    else kids.push(page());
    if (st.needKey) kids.push(keyPanel());
    if (st.toast) kids.push(h('div', { class: 'toast', role: 'status' }, st.toast));
    var y = window.scrollY;
    app.replaceChildren.apply(app, kids);
    window.scrollTo(0, y);
    if (st.needKey && !keep) { var k = document.getElementById('tkey'); if (k) k.focus(); } else if (keep) { var k2 = document.getElementById('tkey'); if (k2) k2.focus(); }
  }
  function page() {
    var c = T.compute(st.def, st.res), divs = c.divs, pick = st.filter;
    var shown = c.matches.filter(function (m) { return (pick === 'all' || m.div === pick) && !(st.hideDone && m.done && !st.edit[m.id]); });
    var times = [];
    shown.forEach(function (m) { if (times.indexOf(m.time) < 0) times.push(m.time); });
    times.sort(function (a, b) { return T.minutes(a) - T.minutes(b); });
    var total = c.matches.filter(function (m) { return pick === 'all' || m.div === pick; }), played = total.filter(function (m) { return m.done; }).length;
    var chip = function (id, label, color) {
      return h('button', { type: 'button', class: 'tchip' + (pick === id ? ' on' : ''), 'data-filter': id, style: color ? '--c:' + color : null, onclick: function () { st.filter = id; render(); } }, label);
    };
    // a pool level on wins, sets and games: the director says who goes through
    var ties = Object.keys(c.pools).map(function (k) { return c.pools[k]; }).filter(function (p) { return p.tie; });
    // which match is on which court right now (a match in play: a court, both teams, no result yet)
    var busy = {}, courts = (st.def && st.def.courts) || 7;
    c.matches.forEach(function (m) { if (!m.done && m.court > 0 && m.a.id && m.b.id && !busy[m.court]) busy[m.court] = m; });
    return h('div', { class: 'wrap' }, [
      rafflePanel(),
      h('div', { class: 'panel tfilter' }, [
        h('div', { class: 'tchips' }, [chip('all', 'All divisions')].concat(divs.map(function (d) { return chip(d.id, d.name, d.color); }))),
        h('div', { class: 'row' }, [
          h('span', { class: 'hint', id: 'tcount' }, played + ' of ' + total.length + ' matches played'),
          h('span', { class: 'sp', style: 'flex:1' }),
          h('label', { class: 'thide' }, [h('input', { type: 'checkbox', checked: st.hideDone, onchange: function (e) { st.hideDone = e.target.checked; render(); } }), ' Hide finished matches'])
        ])
      ]),
      h('div', { class: 'tcourts', id: 'tcourts' }, Array.apply(null, { length: courts }).map(function (_, i) {
        var m = busy[i + 1], d = m ? c.div(m.div) || {} : null;
        return h('div', { class: 'tcourt' + (m ? ' on' : ''), 'data-court': i + 1 }, [h('b', null, 'Court ' + (i + 1)),
          m ? [h('span', { class: 'who' }, m.a.short), h('span', { class: 'who' }, m.b.short), h('i', null, (d.tag || d.name || '') + ' \u00b7 ' + m.time)] : h('span', { class: 'free' }, 'Free')]);
      })),
      ties.map(function (p) {
        return h('div', { class: 'panel twarn' }, [h('b', null, c.div(p.div).name + ', ' + p.name + ' is tied on wins, sets and games.'), ' Decide it on court (or by a coin toss) and tell me which team goes through, or change a score.']);
      }),
      times.map(function (t) {
        var ms = shown.filter(function (m) { return m.time === t; });
        return h('section', { class: 'tslot', 'data-time': t }, [h('h2', null, T.clock(t)), h('div', { class: 'tms' }, ms.map(function (m) { return matchCard(m, c.div(m.div) || {}, busy); }))]);
      }),
      !shown.length ? h('div', { class: 'panel' }, 'Every match here is finished.') : null,
      tvPanel(),
      teamsPanel(c)
    ]);
  }
  // The raffle: one press draws a ticket. The TV showing the raffle spins its wheel onto it; the ticket is then out
  // (someone with more tickets stays in with the others). The name shows here once the wheel has stopped.
  var SPIN_MS = 11000;
  function rafflePanel() {
    var R = T.raffle(st.raffle);
    if (!R.tickets.length) return null;
    var spinning = (st.rfUntil || 0) > Date.now();
    var draw = function () {
      var now = T.raffle(st.raffle);
      if (!now.left.length || (st.rfUntil || 0) > Date.now() || st.saving) return;
      var x = new Uint32Array(1);
      (window.crypto || window.msCrypto).getRandomValues(x);
      var up = {};
      up['raffle/draws/' + now.next] = { i: now.left[Math.floor(x[0] / 4294967296 * now.left.length)], at: Date.now() };
      st.rfUntil = Date.now() + SPIN_MS;
      setTimeout(render, SPIN_MS + 100);
      write(up);
    };
    var undo = function () {
      var now = T.raffle(st.raffle), last = now.draws[now.draws.length - 1];
      if (!last || !window.confirm('Take back the last draw (' + last.name + ')? That ticket goes back in the wheel.')) return;
      var up = {};
      up['raffle/draws/' + last.key] = null;
      write(up);
    };
    return h('div', { class: 'panel traf', id: 'traffle' }, [
      h('h2', null, [R.title, h('small', null, R.left.length + ' of ' + R.tickets.length + ' tickets in the wheel')]),
      h('div', { class: 'row' }, [
        btn(spinning ? 'The wheel is spinning on the TV\u2026' : !R.left.length ? 'No tickets left' : R.draws.length ? 'Draw the next ticket' : 'Draw a ticket', 'primary trafbtn', draw, { id: 'rfdraw', disabled: spinning || !R.left.length || !!st.saving }),
        R.draws.length && !spinning ? btn('Take back the last draw', 'small', undo, { id: 'rfundo' }) : null]),
      R.draws.length ? h('ol', { class: 'trafwins', id: 'rfwins' }, R.draws.map(function (d, k) {
        return h('li', null, spinning && k === R.draws.length - 1 ? h('em', null, 'On the wheel now\u2026') : d.name);
      })) : null,
      h('p', { class: 'hint', style: 'margin:8px 0 0' }, 'Each press spins the wheel on the TV that shows the raffle and takes that ticket out. Someone with more than one ticket stays in with the others.')
    ]);
  }
  function tvPanel() {
    var boards = (st.def.boards || []);
    return h('div', { class: 'panel' }, [
      h('h2', null, ['TVs', h('small', null, 'one board per screen')]),
      h('p', { class: 'hint', style: 'margin:0 0 10px' }, 'On each TV open the main menu with the remote and choose a tournament board. It shows the draw, the order of play and the results, and follows this page by itself. You can also set a TV from the Socials page, under TVs.'),
      h('div', { class: 'row' }, boards.map(function (b) {
        return h('a', { class: 'btn', target: '_blank', rel: 'noopener', href: S.asset('tv/') + '?t=' + encodeURIComponent(b.id) + (/[?&]db=/.test(location.search) ? '&db=' + encodeURIComponent(new URLSearchParams(location.search).get('db')) : ''),
          style: 'display:inline-flex;align-items:center;text-decoration:none;color:inherit' }, 'See ' + b.name);
      })),
      h('p', { class: 'hint', id: 'tpublic', style: 'margin:12px 0 0' }, ['Players\u2019 page (divisions, draws, order of play and results): ',
        h('a', { href: S.link('tournament'), target: '_blank', rel: 'noopener' }, S.link('tournament').replace(/^https?:\/\//, ''))]),
      h('p', { class: 'hint', id: 'tscore', style: 'margin:6px 0 0' }, ['Players type their own score by scanning the QR code on a division\u2019s TV (',
        h('a', { href: S.link('tournament', { d: 'score' }), target: '_blank', rel: 'noopener' }, 'the same page'),
        '). Such a result shows here as \u201cTyped by the players\u201d; press Change to correct it.'])
    ]);
  }
  function shortOf(full) { return full.split('/').map(function (p) { var w = p.trim().split(/\s+/); return w[w.length - 1]; }).join(' / '); }
  function teamsPanel(c) {
    var rename = function (id) {
      var cur = st.def.teams[id], n = window.prompt('The two players of this team:', cur.n);
      if (n === null) return;
      n = n.trim().replace(/\s+/g, ' ');
      if (!n || n === cur.n) return;
      write(objOf('def/teams/' + id, Object.assign({}, cur, { n: n, s: shortOf(n) })));
    };
    return h('div', { class: 'panel' }, [
      h('h2', null, ['Teams', h('small', null, 'fix a name or a substitute')]),
      st.teamsOpen ? c.divs.map(function (d) {
        var ids = (d.teams || []).concat.apply(d.teams || [], (d.pools || []).map(function (p) { return p.teams; }));
        return h('div', { class: 'tteams' }, [h('h3', null, d.name)].concat(ids.map(function (id) {
          var t = st.def.teams[id] || {};
          return h('div', { class: 'tteam' }, [h('span', null, [t.seed ? h('i', { class: 'tseed' }, t.seed) : null, t.n]), btn('Rename', 'small', function () { rename(id); })]);
        })));
      }) : btn('Show the teams', '', function () { st.teamsOpen = true; render(); })
    ]);
  }

  render();
  if (S.configured) load();
})();
