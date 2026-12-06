// messages-check.js - what the game told the player, in words (v3.65.0): the game's message table Tampermonkey fetches
// with the script (eve-messages.json) and the Player actions row of a UserError. Evals the real modules:
//  - the table: parses, holds the messages as [kind, title, text], carries its date (v), the @resource line asks main for
//    it with that date as ?v=; no en or em dash, no line or paragraph separator in it
//  - the row: "The game said" with the game's text, its placeholders filled from the UserError's dict (a plain value, a
//    pair by its format code, an item type or a place by its name, a number, a time interval, a choice of words by the
//    number); what cannot be filled in brackets; markup left out; the key, how it was shown, its title and the dict in the
//    hover; the same message folds whatever its numbers; a key the table lacks, or no table: the key, as before
//  - reading the dict: Python's numbers, strings, None/True/False, tuples, lists and dicts; one that does not parse
const fs = require('fs');
const path = require('path');
const S = require('./source');
const src = S.load();

let fail = 0;
const ok = (n, c, x) => { console.log((c ? '  PASS  ' : '  FAIL  ') + n + (c ? '' : '  -> ' + (x || ''))); if (!c) fail++; };

const REPO = path.join(__dirname, '..');
const TEXT = {};
[['eveplaces', 'eve-places.json'], ['evetypes', 'eve-types.json'], ['evemessages', 'eve-messages.json']].forEach(([k, f]) => { TEXT[k] = fs.readFileSync(path.join(REPO, f), 'utf8'); });

// ---- the table ----
const table = JSON.parse(TEXT.evemessages), keys = Object.keys(table.messages || {});
ok('eve-messages.json holds the game\'s messages as [kind, title, text]', keys.length > 4000 && keys.every((k) => Array.isArray(table.messages[k]) && table.messages[k].length === 3 &&
    table.messages[k].every((s) => typeof s === 'string')), keys.length + ' messages');
const line = /^\/\/ @resource\s+evemessages\s+(\S+)\s*$/m.exec(src);
ok('the script fetches eve-messages.json from main with the table\'s own date as ?v= (' + table.v + ')', /^\d{4}-\d\d-\d\d$/.test(String(table.v)) && !!line &&
    line[1] === 'https://raw.githubusercontent.com/Schogol/Jira-Triage-Assistant/main/eve-messages.json?v=' + table.v, line ? line[1] : 'no @resource evemessages');
const odd = [0x2013, 0x2014, 0x2028, 0x2029].filter((c) => TEXT.evemessages.indexOf(String.fromCharCode(c)) >= 0);
ok('eve-messages.json has no en or em dash, no line or paragraph separator', odd.length === 0, odd.join());

// ---- the modules ----
global.GM_getResourceText = (res) => TEXT[res] || null;
global.JiTA = { util: {}, settingsview: eval(S.members(src, 'JiTA.settingsview', ['esc'])) };
global.flagOn = () => true;
global.$ = { trim: (s) => String(s).trim() };
eval(S.top(src, 'JiTA.names'));
eval(S.top(src, 'JiTA.acts'));
const A = JiTA.acts, N = JiTA.names;
ok('the game\'s message for a key', JSON.stringify(N.gameMessage('DockingApproach')) === '["notify","","Setting course to docking perimeter"]' && N.gameMessage('NoSuchKey') === null, JSON.stringify(N.gameMessage('DockingApproach')));

// ---- reading the dict ----
const P = (s) => JSON.stringify(A._pyValue(s));
ok('the dict: numbers (a long\'s L dropped, negative, with a fraction or an exponent)', P("{'a': 5787449L, 'b': -3, 'c': 6000.0, 'd': 1.5e3}") === '{"a":5787449,"b":-3,"c":6000,"d":1500}', P("{'a': 5787449L, 'b': -3, 'c': 6000.0, 'd': 1.5e3}"));
ok('...strings, a unicode one, a quote of the other kind inside, an escaped quote', P("{'s': 'x', 'u': u\"Just a moment<br>I'm here\", 'e': 'it\\'s'}") === '{"s":"x","u":"Just a moment<br>I\'m here","e":"it\'s"}',
    P("{'s': 'x', 'u': u\"Just a moment<br>I'm here\", 'e': 'it\\'s'}"));
ok('...None, True, False, tuples and lists as arrays, a dict inside', P("{'n': None, 't': True, 'f': False, 'p': (4, 3057), 'l': [1, 2], 'd': {'k': (3, 30000142L)}}") ===
    '{"n":null,"t":true,"f":false,"p":[4,3057],"l":[1,2],"d":{"k":[3,30000142]}}', P("{'n': None, 't': True, 'f': False, 'p': (4, 3057), 'l': [1, 2], 'd': {'k': (3, 30000142L)}}"));
ok('...a set (a list of item types) as an array', P("{'itemList': (29, set([28434, 34])), 'f': frozenset([1])}") === '{"itemList":[29,[28434,34]],"f":[1]}', P("{'itemList': (29, set([28434, 34])), 'f': frozenset([1])}"));
ok('...one that does not parse (cut off, or a value Python wrote some other way): null', A._pyValue("{'a': 'open") === null && A._pyValue("{'a': <object at 0x1>}") === null && A._pyValue('') === null, '');

// ---- filling the placeholders ----
const F = (t, d) => A._fillMsg(t, d);
ok('a plain value as it is, a number with grouping', F('{a} at {[numeric]b, decimalPlaces=0, useGrouping} m', { a: 'here', b: 6000 }) === 'here at 6,000 m', F('{a} at {[numeric]b, decimalPlaces=0, useGrouping} m', { a: 'here', b: 6000 }));
ok('an item type by its name, from a plain ID or a pair with code 4; a list (code 29)', F('{[item]m.name} / {x} / {l}', { m: 30836, x: [4, 587], l: [29, [587, 30836]] }) === 'Salvager II / Rifter / Rifter, Salvager II',
    F('{[item]m.name} / {x} / {l}', { m: 30836, x: [4, 587], l: [29, [587, 30836]] }));
ok('...one the table lacks by its number', F('{[item]m.name}', { m: 39999999 }) === 'item type 39999999', F('{[item]m.name}', { m: 39999999 }));
ok('a place by its name (code 3, or [location]); one with no name in brackets', F('{p} / {[location]q} / {r}', { p: [3, 30000142], q: 60003760, r: [3, 9002326897000151882] }) ===
    'Jita (0.9, The Forge) / Jita IV - Moon 4 - Caldari Navy Assembly Plant / [r]', F('{p} / {[location]q} / {r}', { p: [3, 30000142], q: 60003760, r: [3, 9002326897000151882] }));
ok('an owner, a group, a category, a character, a date: in brackets (no names for them)', F('{o} {g} {c} {[character]who.name} {[datetime]when}', { o: [2, 1], g: [7, 25], c: [9, 6], who: 90000001, when: 1 }) ===
    '[o] [g] [c] [who] [when]', F('{o} {g} {c} {[character]who.name} {[datetime]when}', { o: [2, 1], g: [7, 25], c: [9, 6], who: 90000001, when: 1 }));
ok('a time interval (100 ns steps) as a duration, an amount (code 18) as a number', F('{[timeinterval]t} {n}', { t: 600000000, n: [18, 1234.5] }) === '60 s 1,234.5', F('{[timeinterval]t} {n}', { t: 600000000, n: [18, 1234.5] }));
ok('a choice of words by the number: one, then more', F('{[numeric]v} {[numeric]v -> "unit", "units"}', { v: 1 }) === '1 unit' && F('{[numeric]v -> "unit", "units"}', { v: 2.5 }) === 'units',
    F('{[numeric]v} {[numeric]v -> "unit", "units"}', { v: 1 }));
ok('...with no number to choose by, both', F('{[character]c.gender -> "he", "she"}', {}) === 'he/she', F('{[character]c.gender -> "he", "she"}', {}));
ok('what the dict lacks in brackets; a name inherited from the object is no value', F('{gone} {constructor} {[item]constructor.name}', {}) === '[gone] [constructor] [constructor]',
    F('{gone} {constructor} {[item]constructor.name}', {}));
ok('markup left out: line breaks as spaces, tags gone', A._msgText('a<br>b <b>c</b> <color=0xffff0000>d</color><br/>e') === 'a b c d e', A._msgText('a<br>b <b>c</b> <color=0xffff0000>d</color><br/>e'));

// ---- the row ----
const L = (time, msg) => [time, 'client::general', 'warning', msg].join('\t');
const block = (n, time, info) => [L(time, 'EXCEPTION #' + n + ' logged at 23/11/26 ' + time + ' : Unhandled exception in <TaskletExt>'), L(time, 'Formatted exception info: UserError: User error, msg=' + info), L(time, 'EXCEPTION END')];
const LOGS = ['Time\tFacility\tType\tMessage'].concat(
    block(1, '10:00:00', "DockingApproach, dict={'distance': 1158}"),
    block(2, '10:01:00', "TargetTooFar, dict={'distance': 6000.0, 'targetname': (3, 9002326897000151882L), 'module': 30836}"),
    block(3, '10:01:05', "TargetTooFar, dict={'distance': 5000.0, 'targetname': (3, 9002326897000151882L), 'module': 30836}"),
    block(4, '10:02:00', "PerformSessionChangeInProgress, dict={'reason': u\"Just a moment while I finish gathering my senses.<br>I'm pretty sure I can do it within 2 seconds.\"}"),
    block(5, '10:03:00', 'IgnoreToTop'),
    block(6, '10:04:00', "NotEnoughCargoSpace, dict={'volume': 1, 'available': 0.5}"),
    block(7, '10:05:00', "TargetTooFar, dict={'distance': <bad>}")
).join('\n');
const rowsOf = (b) => b.rows.map((r) => r.a + (r.n > 1 ? ' (' + r.n + ' times)' : '') + ' | ' + r.x);
const b = A.build(LOGS, ''), got = rowsOf(b);
const want = [
    'The game said | Setting course to docking perimeter',
    'The game said (2 times) | [targetname] is too far away to use your Salvager II on, it needs to be closer than 6,000 meters.',
    'The game said | Just a moment while I finish gathering my senses. I\'m pretty sure I can do it within 2 seconds.',
    'The game said | IgnoreToTop',
    'The game said | 1 cargo unit would be required to complete this operation. Destination container only has 0.5 units free.',
    'The game said | [targetname] is too far away to use your [module] on, it needs to be closer than [distance] meters.'
];
const cargo = A._msgText(A._fillMsg(N.gameMessage('NotEnoughCargoSpace')[2], { volume: 1, available: 0.5 }));
want[4] = 'The game said | ' + cargo;
const off = want.findIndex((w, i) => got[i] !== w);
ok('every message in words, the same message folded whatever its numbers', off < 0 && got.length === want.length, off < 0 ? got.length + ' rows' : 'row ' + off + ': ' + JSON.stringify(got[off]) + ', wanted ' + JSON.stringify(want[off]));
ok('...a choice of words by the number in a real message (1 cargo unit, 0.5 units)', /^1 cargo unit would/.test(cargo) && / 0\.5 units/.test(cargo), cargo);
const dock = b.rows[0];
ok('the hover: the key, how the game showed it, then the dict', dock.hint === 'Message DockingApproach, shown as a line of text at the top of the screen\nWith {\'distance\': 1158}', JSON.stringify(dock.hint));
ok('...a message box\'s title', /^Message NotEnoughCargoSpace, shown as a message box, titled "Not Enough Cargo Space"/.test(b.rows[4].hint), b.rows[4].hint);
ok('...a key the table lacks: the key alone', b.rows[3].hint === 'Message IgnoreToTop', b.rows[3].hint);
ok('the rows are the Game messages kind', b.rows.every((r) => r.cat === 'no') && A.CATS.some((c) => c[0] === 'no' && c[1] === 'Game messages'), '');
ok('the search finds a message by its key', A.view(b).indexOf('data-q="Message DockingApproach') > 0, '');
const long = A._gameSaid('X', "{'reason': '" + 'y'.repeat(400) + "'}");
JiTA.names._tables.evemessages = { messages: { X: ['notify', '', '{reason}'] } };
const cut = A._gameSaid('X', "{'reason': '" + 'y'.repeat(400) + "'}");
ok('a long message is cut at 300 characters', cut.x.length === 301 && /…$/.test(cut.x) && long.x === 'X', cut.x.length);
JiTA.names._tables = {};
global.GM_getResourceText = () => null;
const bare = rowsOf(A.build(LOGS, ''));
ok('with no table, the key as before', bare[0] === 'The game said | DockingApproach' && bare[1] === 'The game said (2 times) | TargetTooFar', bare.slice(0, 2).join(' / '));

console.log(fail ? '\n' + fail + ' FAILURE(S)' : '\nall game message checks passed');
process.exit(fail ? 1 : 0);
