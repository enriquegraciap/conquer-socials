'use strict';
/*
 * Builds the two Make scenarios of the automatic start (as the module lists the Make tools take), into a folder
 * outside this public repository, because the Firebase write needs the clubs' admin keys:
 *   SOCIALS_KEY_LEHI=... SOCIALS_KEY_TEMPE=... LEHI_FACILITY=... TEMPE_FACILITY=... CALL=<id of "start one night"> node tools/autostart/build.js <out dir>
 * "Start one night" (on demand): for one social, reads who signed up in PlayByPoint, registers them in the app and
 *   starts the night (start.js), so the TVs show round 1.
 * "Every 15 minutes": keeps each club's plan for the day (the socials linked to a PlayByPoint program and the time
 *   each one starts that day) and starts "Start one night" for any social that begins in the next 20 minutes.
 */
const fs = require('fs'), out = process.argv[2], SITE = 'https://enriquegraciap.github.io/conquer-socials/tools/autostart/';
if (!out) throw new Error('usage: node tools/autostart/build.js <out dir>');
const env = k => { if (!process.env[k]) throw new Error(k + ' is not set'); return process.env[k]; };
const here = (f, dir) => fs.readFileSync(__dirname + '/' + (dir || '') + f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').split('\n').filter(l => !/^\s*\/\//.test(l)).map(l => l.replace(/\s+\/\/ [^'"]*$/, '')).join('\n').replace(/\n{2,}/g, '\n').trim() + '\n';
const matchSrc = here('../results-text/match.js').replace(/if \(typeof module[\s\S]*$/, '').replace(/^'use strict';\n/, '');
const DB = 'https://conquer-socials-default-rtdb.firebaseio.com', ENGINE = 'https://enriquegraciap.github.io/conquer-socials/engine.js';
const SECRETS = 149859;
const http = (o) => ({ parameters: { handleErrors: false, useNewZLibDeCompress: true }, mapper: Object.assign({ ca: '', qs: [], url: o.url, gzip: true, method: o.method || 'get', headers: o.headers || [], timeout: '', useMtls: false, authPass: '', authUser: '',
  bodyType: null, serializeUrl: false, shareCookies: false, parseResponse: !!o.parse, followRedirect: true, useQuerystring: false, followAllRedirects: false, rejectUnauthorized: true },
  o.data !== undefined ? { data: o.data, bodyType: 'raw', contentType: 'application/json' } : {}) });
// Each code step is a file published with the site (docs/tools/autostart/); the step before it fetches the file and the
// code step runs it, so a fix to the logic goes live with the site.
const PUB = __dirname + '/../../docs/tools/autostart/', RUN = 'return new Function(\'input\', \'Buffer\', String(input.src || \'\'))(input, Buffer);';
const publish = (name, src) => { fs.mkdirSync(PUB, { recursive: true }); fs.writeFileSync(PUB + name, '// Published for the Make scenario "Socials auto-start" (built by tools/autostart/build.js; do not edit here).\n' + src); };
const code = (srcId, input) => ({ parameters: {}, mapper: { input: [{ name: 'src', value: '{{toString(' + srcId + '.data)}}' }].concat(Object.keys(input).map(k => ({ name: k, value: input[k] }))), language: 'javascript', inputFormat: 'editor', codeEditorJavascript: RUN } });
const src = (id, name, wire, filter) => M(id, 'http:ActionSendData', 'Code: ' + name, http({ url: SITE + name + '?t={{timestamp}}' }), wire, filter);
const M = (id, module, label, config, wire, filter) => Object.assign({ id: id, module: module, version: module === 'http:ActionSendData' ? 3 : (/^scenario-service:/.test(module) ? 2 : 1), label: label, config: JSON.parse(JSON.stringify(config)) }, wire, filter ? { filter: filter } : {});
const is = (a, b) => ({ a: a, b: b, o: 'text:equal' }), not = (a, b) => ({ a: a, b: b, o: 'text:notequal' });
const facility = club => '{{if(' + club + ' = "tempe"; "' + env('TEMPE_FACILITY') + '"; "' + env('LEHI_FACILITY') + '")}}';
const pbp = (club, url, key) => http({ url: 'https://api.playbypoint.com/v1/' + url, parse: false, headers: [{ name: 'Authorization', value: 'Bearer {{' + (key || 1) + '.pbp_key}}' }, { name: 'Accept', value: 'application/json' }, { name: 'X-PBP-Facility-Id', value: facility(club) }] });
const pbpP = (club, url) => { const h = pbp(club, url); h.mapper.parseResponse = true; return h; };
const TZ = c => 'if(' + c + ' = "tempe"; "America/Phoenix"; "America/Denver")';
const ROOT = '{{if(var.input.club = "tempe"; "tempe"; "pub")}}', SER = '{{encodeURL(var.input.series)}}';
const GATE = '{{replace(80.result.patch; "__GATE__"; if(var.input.club = "tempe"; "gate/' + env('SOCIALS_KEY_TEMPE') + '"; "gate/' + env('SOCIALS_KEY_LEHI') + '"))}}';

// ---------------------------------------------------------------- start one night
publish('roster.js', here('../results-text/roster.js'));
publish('start.js', matchSrc + '\n' + here('start.js'));
publish('due.js', here('due.js'));
publish('programs.js', here('programs.js'));
publish('plan.js', here('plan.js'));
const PROG = 'programs/{{var.input.program}}/';
const one = [
  M(1, 'datastore:GetRecord', 'Secrets', { parameters: { datastore: SECRETS }, mapper: { key: 'prod', returnWrapped: false } }, { root: 'main' }),
  M(2, 'http:ActionSendData', 'The app engine (as published)', http({ url: ENGINE + '?t={{timestamp}}' }), { follows: 1 }),
  src(8, 'roster.js', { follows: 2 }),
  src(9, 'start.js', { follows: 8 }),
  M(3, 'http:ActionSendData', 'The social', http({ url: DB + '/' + ROOT + '/series/' + SER + '.json' }), { follows: 9 }),
  M(4, 'http:ActionSendData', 'Which night the app shows', http({ url: DB + '/' + ROOT + '/live/' + SER + '.json', parse: true }), { follows: 3 }),
  M(5, 'http:ActionSendData', 'That night', http({ url: DB + '/' + ROOT + '/sessions/' + SER + '/{{ifempty(4.data.sessionId; "none")}}.json' }), { follows: 4 }),
  M(6, 'http:ActionSendData', 'Its saved nights', http({ url: DB + '/' + ROOT + '/results/' + SER + '.json' }), { follows: 5 }),
  M(7, 'http:ActionSendData', 'PlayByPoint sessions', pbp('var.input.club', PROG + 'sessions?limit=100&sort=-date'), { follows: 6 }),
  // (the club's courts by name, so the courts booked for the session are the night's courts: "Court 6" is court 6)
  M(84, 'http:ActionSendData', 'PlayByPoint courts', pbp('var.input.club', 'courts?limit=50'), { follows: 7 })
];
let prev = 84; const pages = [];
// (PlayByPoint lists every sign-up the program ever had, 100 at a time: a weekly social needs several pages)
for (let i = 1; i <= 8; i++) {
  const id = 40 + i, cur = i === 1 ? '' : '&cursor={{ifempty(' + (id - 1) + '.data.next_cursor; "none")}}';
  one.push(M(id, 'http:ActionSendData', 'Who signed up (page ' + i + ')', pbpP('var.input.club', PROG + 'enrollments?limit=100' + cur), { follows: prev }));
  pages.push(id); prev = id;
}
const today = '{{formatDate(now; "YYYY-MM-DD"; ' + TZ('var.input.club') + ')}}', nowT = '{{formatDate(now; "HH:mm"; ' + TZ('var.input.club') + ')}}';
const rin = { program: '{{var.input.program}}', why: 'set on the social', sess_a: '{{toString(7.data)}}', sess_b: '{{toString(7.data)}}', date: today, start: '{{var.input.start}}', queries: '' };
pages.forEach((id, i) => { rin['e' + (i + 1)] = '{{' + id + '.data}}'; });
one.push(M(60, 'code:ExecuteCode', 'The day\'s roster', code(8, rin), { follows: prev }));
one.push(M(70, 'builtin:BasicFeeder', 'Each player', { parameters: {}, mapper: { array: '{{split(60.result.paths; "|")}}' } }, { follows: 60 }));
one.push(M(71, 'http:ActionSendData', 'PlayByPoint customer', pbp('var.input.club', '{{70.value}}'), { follows: 70 }));
one.push(M(72, 'util:TextAggregator', 'All players', { parameters: { feeder: 70, rowSeparator: '\n' }, mapper: { value: '{{toString(71.data)}}' } }, { follows: 71 }));
one.push(M(80, 'code:ExecuteCode', 'Register them and start the night', code(9, { club: '{{var.input.club}}', series: '{{var.input.series}}', engine_src: '{{toString(2.data)}}',
  series_raw: '{{toString(3.data)}}', live_raw: '{{toString(4.data)}}', prev_raw: '{{toString(5.data)}}', results_raw: '{{toString(6.data)}}', pool: '{{72.text}}', prime: '{{ifempty(60.result.prime; "")}}', guests: '{{ifempty(60.result.guests; "")}}',
  today: today, now: nowT, start: '{{var.input.start}}', sessions_raw: '{{toString(7.data)}}', courts_raw: '{{toString(84.data)}}' }), { follows: 72 }));
// (a router runs its routes in order: the write first, then the answer; a dry run skips the write and still answers,
// and a write that fails stops the run, so it shows as an error in Make)
one.push(M(83, 'builtin:BasicRouter', 'Save first, then answer', { parameters: {}, mapper: null }, { follows: 80 }));
const save = http({ url: DB + '/.json', method: 'patch', parse: true, data: GATE }); save.parameters.handleErrors = true;
one.push(M(81, 'http:ActionSendData', 'Save it (the TVs show it)', save, { parent: { moduleId: 83, kind: 'route', index: 0 } },
  { name: 'Not a dry run', conditions: [[not('{{var.input.dry}}', '1'), { a: '{{80.result.patch}}', o: 'exist' }]] }));
one.push(M(82, 'scenario-service:ReturnData', 'Answer', { parameters: {}, mapper: { ok: '{{80.result.ok}}', summary: '{{80.result.summary}}' } }, { parent: { moduleId: 83, kind: 'route', index: 1 } }));
const oneDef = { name: 'Conquer - Socials auto-start: start one night (Claude)', scheduling: { type: 'on-demand' }, modules: one,
  interface: { input: [{ name: 'club', type: 'text', required: true }, { name: 'series', type: 'text', required: true }, { name: 'program', type: 'text', required: true },
    { name: 'start', type: 'text', required: false }, { name: 'dry', type: 'text', required: false }], output: [{ name: 'ok', type: 'text' }, { name: 'summary', type: 'text' }] } };

// ---------------------------------------------------------------- every 15 minutes
const LT = c => '{{formatDate(now; "' + (c === 't' ? 'YYYY-MM-DD' : 'HH:mm') + '"; ';
const tick = [
  M(1, 'http:ActionSendData', 'Lehi plan', http({ url: DB + '/pub/autostart.json' }), { root: 'main' }),
  M(2, 'http:ActionSendData', 'Tempe plan', http({ url: DB + '/tempe/autostart.json' }), { follows: 1 }),
  src(5, 'due.js', { follows: 2 }),
  M(3, 'code:ExecuteCode', 'Anything to start?', code(5, { lehi_raw: '{{toString(1.data)}}', tempe_raw: '{{toString(2.data)}}',
    lehi_today: LT('t') + '"America/Denver")}}', lehi_now: LT('n') + '"America/Denver")}}', tempe_today: LT('t') + '"America/Phoenix")}}', tempe_now: LT('n') + '"America/Phoenix")}}' }), { follows: 5 }),
  M(4, 'builtin:BasicRouter', 'What to do', { parameters: {}, mapper: null }, { follows: 3 }),
  M(9, 'datastore:GetRecord', 'Secrets', { parameters: { datastore: SECRETS }, mapper: { key: 'prod', returnWrapped: false } }, { parent: { moduleId: 4, kind: 'route', index: 0 } }, { name: 'The day\'s plan is due', conditions: [[is('{{3.result.stale}}', '1')]] }),
  M(10, 'http:ActionSendData', 'Lehi socials', http({ url: DB + '/pub/series.json' }), { follows: 9 }),
  M(11, 'http:ActionSendData', 'Tempe socials', http({ url: DB + '/tempe/series.json' }), { follows: 10 }),
  src(18, 'programs.js', { follows: 11 }),
  M(12, 'code:ExecuteCode', 'Which socials are in PlayByPoint', code(18, { lehi_series_raw: '{{toString(10.data)}}', tempe_series_raw: '{{toString(11.data)}}' }), { follows: 18 }),
  M(13, 'json:ParseJSON', 'Each social', { parameters: { type: '' }, mapper: { json: '{{12.result.list}}' } }, { follows: 12 }),
  M(14, 'http:ActionSendData', 'Its PlayByPoint sessions', pbp('13.club', 'programs/{{13.program}}/sessions?limit=100&sort=-date', 9), { follows: 13 }),
  M(15, 'util:TextAggregator', 'All of them', { parameters: { feeder: 13, rowSeparator: '\n' }, mapper: { value: '{"club":"{{13.club}}","series":"{{13.series}}","program":"{{13.program}}","d":{{ifempty(toString(14.data); "null")}}}' } }, { follows: 14 }),
  src(19, 'plan.js', { follows: 15 }),
  M(16, 'code:ExecuteCode', 'The day\'s plan', code(19, { lines: '{{15.text}}', lehi_today: LT('t') + '"America/Denver")}}', tempe_today: LT('t') + '"America/Phoenix")}}' }), { follows: 19 }),
  M(17, 'http:ActionSendData', 'Save the plan', http({ url: DB + '/.json', method: 'patch', parse: true,
    data: '{{replace(replace(16.result.patch; "__GATE_LEHI__"; "gate/' + env('SOCIALS_KEY_LEHI') + '"); "__GATE_TEMPE__"; "gate/' + env('SOCIALS_KEY_TEMPE') + '")}}' }), { follows: 16 }),
  M(20, 'json:ParseJSON', 'Each social starting now', { parameters: { type: '' }, mapper: { json: '{{3.result.due}}' } }, { parent: { moduleId: 4, kind: 'route', index: 1 } }, { name: 'A social starts soon', conditions: [[not('{{3.result.count}}', '0')]] }),
  M(21, 'scenario-service:CallSubscenario', 'Start the night', { parameters: { scenario: 'SCN_' + (process.env.CALL || '0'), shouldWaitForExecutionEnd: false }, mapper: { data: { club: '{{20.club}}', series: '{{20.series}}', program: '{{20.program}}', start: '{{20.start}}' } } }, { follows: 20 })
];
const tickDef = { name: 'Conquer - Socials auto-start: every 15 minutes (Claude)', scheduling: { type: 'indefinitely', interval: 900 }, modules: tick };
fs.writeFileSync(out + '/one.json', JSON.stringify(oneDef));
fs.writeFileSync(out + '/tick.json', JSON.stringify(tickDef));
console.log('written', out + '/one.json', out + '/tick.json');
