// names-check.js - names for the game's ID numbers (JiTA.names, v3.64.0): the two tables Tampermonkey fetches with the
// script (eve-places.json, eve-types.json) and the Player actions rows that use them. Evals the real modules:
//  - the tables: both parse, hold what JiTA reads, carry their date (v), and the @resource lines ask main for them with that
//    date as ?v= (not the script's version: a release leaves a table's copy alone); no en or em dash in them
//  - the names: a system with its security status and region, wormhole and Abyssal space by kind, a station, a type, the
//    security class; a table missing, a script manager with no GM_getResourceText, a table that does not parse, an ID the
//    table lacks: no name, the number stays; a table is parsed once
//  - Player actions with the tables: systems, stations and types by name, the autopilot's own name for a system replaced,
//    the numbers kept (the hover's "As the log has it", the search, Copy), a jump into another kind of security space said
//    in its hover; with no tables, every row as before
const fs = require('fs');
const path = require('path');
const S = require('./source');
const src = S.load();

let fail = 0;
const ok = (n, c, x) => { console.log((c ? '  PASS  ' : '  FAIL  ') + n + (c ? '' : '  -> ' + (x || ''))); if (!c) fail++; };

const REPO = path.join(__dirname, '..');
const FILES = { eveplaces: 'eve-places.json', evetypes: 'eve-types.json' };
const TEXT = {};
Object.keys(FILES).forEach((k) => { TEXT[k] = fs.readFileSync(path.join(REPO, FILES[k]), 'utf8'); });

// ---- the tables ----
const places = JSON.parse(TEXT.eveplaces), types = JSON.parse(TEXT.evetypes);
ok('eve-places.json holds systems, stations, regions and factions', ['systems', 'stations', 'regions', 'factions'].every((k) => places[k] && Object.keys(places[k]).length > 20) &&
    Array.isArray(places.systems['30000142']) && places.systems['30000142'].length === 3, Object.keys(places).join());
ok('eve-types.json holds the item types', types.types && Object.keys(types.types).length > 30000, Object.keys(types).join());
Object.keys(FILES).forEach((k) => {
    const v = JSON.parse(TEXT[k]).v;
    const line = new RegExp('^// @resource\\s+' + k + '\\s+(\\S+)\\s*$', 'm').exec(src);
    ok('the script fetches ' + FILES[k] + ' from main with the table\'s own date as ?v= (' + v + ')', /^\d{4}-\d\d-\d\d$/.test(String(v)) && !!line &&
        line[1] === 'https://raw.githubusercontent.com/Schogol/Jira-Triage-Assistant/main/' + FILES[k] + '?v=' + v, line ? line[1] : 'no @resource ' + k);
    const dashed = [0x2013, 0x2014].filter((c) => TEXT[k].indexOf(String.fromCharCode(c)) >= 0);
    ok(FILES[k] + ' has no en or em dash (the names show in the list)', dashed.length === 0, dashed.join());
});

// ---- the names ----
let reads = 0, give = (res) => { reads++; return TEXT[res] || null; };
global.GM_getResourceText = (res) => give(res);
global.JiTA = { util: {}, settingsview: eval(S.members(src, 'JiTA.settingsview', ['esc'])) };
eval(S.top(src, 'JiTA.names'));
const N = JiTA.names;
ok('a system: its name, security status and region', N.system('30000142') === 'Jita (0.9, The Forge)' && N.system(30000162) === 'Maila (0.4, The Forge)', N.system('30000142'));
ok('...a null-security one shows 0.0, never -0.0', N.system('30004706') === 'UHKL-N (0.0, Delve)', N.system('30004706'));
ok('...wormhole and Abyssal space say what they are, their names being codes', N.system('31000005') === 'Thera (wormhole system)' && N.system('32000001') === 'AD001 (Abyssal space)',
    N.system('31000005') + ' / ' + N.system('32000001'));
ok('a station, a region, a faction, a type', N.station('60003760') === 'Jita IV - Moon 4 - Caldari Navy Assembly Plant' && N.region('10000002') === 'The Forge' &&
    N.faction('500004') === 'Gallente Federation' && N.type('587') === 'Rifter', [N.station('60003760'), N.region('10000002'), N.type('587')].join(' / '));
ok('the security class: high, low, null; none for wormhole space or a system not known', N.secClass('30000142') === 'high' && N.secClass('30000162') === 'low' &&
    N.secClass('30004706') === 'null' && N.secClass('31000005') === '' && N.secClass('39999999') === '', [N.secClass('30000142'), N.secClass('30000162'), N.secClass('30004706')].join());
ok('an ID the table lacks has no name (a test server\'s), nor one inherited from the object', N.system('39999999') === null && N.type('constructor') === null && N.type('toString') === null, '');
ok('each table is read and parsed once', reads === 2, reads + ' reads');
const fresh = (fn) => { JiTA.names._tables = {}; global.GM_getResourceText = fn; };
fresh(() => null);
ok('no table handed over: no names', N.system('30000142') === null && N.type('587') === null, '');
fresh(undefined);
delete global.GM_getResourceText;
ok('a script manager with no GM_getResourceText: no names, no error', N.system('30000142') === null, '');
fresh(() => '{ not json');
ok('a table that does not parse: no names, no error', N.station('60003760') === null, '');
fresh(() => { throw new Error('no such resource'); });
ok('a script manager that throws for the resource: no names, no error', N.type('587') === null, '');

// ---- Player actions with the tables ----
global.flagOn = () => true;
global.$ = { trim: (s) => String(s).trim() };
eval(S.top(src, 'JiTA.acts'));
const A = JiTA.acts;
const SESSION = '<Session: (sid:1)>';
const L = (time, fac, type, msg) => [time, fac, type, msg].join('\t');
const SC = (time, change, head) => L(time, 'svc::gameui', 'notice', 'GameUI::OnSessionChanged, ' + (head || 'Heading for inflight with a valid ego True ') + SESSION + ' {' + change + '}');
const LOGS = ['Time\tFacility\tType\tMessage',
    L('09:59:00', '::General', 'notice', 'EVE Client version 24.02 build 1 started 11/23/2026 09:59:00'),
    SC('10:00:00', "'charid': (None, 90000001), 'stationid': (None, 60003760), 'solarsystemid2': (None, 30000142)", 'Heading for station True '),
    SC('10:01:00', "'stationid': (60003760, None)"),
    L('10:02:00', 'svc::autoPilot', 'notice', 'Autopilot jumping from 50000001 to 50000002 ( Perimeter )'),
    SC('10:02:06', "'solarsystemid2': (30000142, 30000144)"),
    L('10:03:00', 'svc::gatejump', 'notice', 'Stargate Jump from 30000144 to 50000003'),
    SC('10:03:06', "'solarsystemid2': (30000144, 30000162)"),
    L('10:04:00', '::General', 'notice', 'Wormhole Jump from 30000162 to 9002322859000261117'),
    SC('10:04:06', "'solarsystemid2': (30000162, 31000005)"),
    SC('10:05:00', "'solarsystemid2': (31000005, 39999999)"),
    L('10:06:00', 'svc::fitting', 'notice', 'Fitting item as a result from item change <DBRow object [1000000001L, 587, 1]>'),
    L('10:07:00', '::General', 'notice', 'Multibuy: totalDisplayed=1 ISK, totalSum=1000.0, multiplier=1, buyText=[typeID=587, price=500.0, qty=2],[typeID=39999999, price=1.0, qty=1]')
].join('\n');
const rowsOf = (b) => b.rows.filter((r) => r.cat !== 'mark').map((r) => r.a + (r.x ? ' | ' + r.x : ''));
JiTA.names._tables = {};
global.GM_getResourceText = (res) => TEXT[res] || null;
const b = A.build(LOGS, '');
const want = [
    'Started the client | Version 24.02, build 1',
    'Logged in | In Jita IV - Moon 4 - Caldari Navy Assembly Plant, Jita (0.9, The Forge)',
    'Undocked | Jita IV - Moon 4 - Caldari Navy Assembly Plant',
    'Jumped through a stargate | From Jita (0.9, The Forge) to Perimeter (0.9, The Forge), on autopilot',
    'Jumped through a stargate | From Perimeter (0.9, The Forge) to Maila (0.4, The Forge)',
    'Jumped through a wormhole | From Maila (0.4, The Forge) to Thera (wormhole system)',
    'Arrived in another system | From Thera (wormhole system) to system 39999999',
    'Fitting changed | Rifter',
    'Bought items with Multibuy | 2 item types, 1,000 ISK'
];
const got = rowsOf(b), off = want.findIndex((w, i) => got[i] !== w);
ok('Player actions: systems, stations and types by name; one the table lacks keeps its number', off < 0 && got.length === want.length,
    off < 0 ? got.length + ' rows' : 'row ' + off + ': ' + JSON.stringify(got[off]) + ', wanted ' + JSON.stringify(want[off]));
const row = (re) => b.rows.find((r) => re.test(r.a + ' | ' + r.x));
const jita = row(/^Logged in/);
ok('...the numbers stay: num is the row as the log has it', jita && jita.num === 'In station 60003760, system 30000142', jita && jita.num);
ok('...in the hover', jita && A.tip(jita).indexOf('As the log has it: In station 60003760, system 30000142') >= 0, jita && A.tip(jita).slice(0, 200));
ok('...in what the search looks through', A.view(b).indexOf('data-q=" In station 60003760, system 30000142 logs.txt') > 0, '');
ok('...and in Copy, after the row', A.text(b).indexOf('Logged in  In Jita IV - Moon 4 - Caldari Navy Assembly Plant, Jita (0.9, The Forge)  [In station 60003760, system 30000142]') > 0, A.text(b).split('\n').slice(2, 5).join(' / '));
const auto = row(/on autopilot/);
ok('the autopilot\'s own name for the system gives way to the table\'s; its number is kept', auto && auto.num === 'From system 30000142 to Perimeter (system 30000144), on autopilot', auto && auto.num);
const into = row(/to Maila/);
ok('a jump from high-security into low-security space says so in its hover', into && /From high-security into low-security space\./.test(into.hint), into && into.hint);
ok('...a jump within the same kind does not, nor one into wormhole space', !/security space/.test(auto.hint) && !/security space/.test(row(/to Thera/).hint), auto.hint + ' / ' + row(/to Thera/).hint);
const mb = row(/Multibuy/);
ok('a Multibuy\'s hover names what was bought, a type the table lacks by its number', mb && mb.hint === 'Rifter: 2 at 500 ISK\nitem type 39999999: 1 at 1 ISK', mb && JSON.stringify(mb.hint));
ok('a row with no ID has no number kept', !row(/^Started the client/).num, '');
JiTA.names._tables = {};
global.GM_getResourceText = () => null;
const bare = rowsOf(A.build(LOGS, ''));
ok('with no tables, every row says the numbers, as before', bare[1] === 'Logged in | In station 60003760, system 30000142' && bare[3] === 'Jumped through a stargate | From system 30000142 to Perimeter (system 30000144), on autopilot' &&
    bare[7] === 'Fitting changed | Item type 587' && A.build(LOGS, '').rows.every((r) => !r.num), bare.slice(1, 4).join(' / '));
ok('no row keeps the mark that stands for an ID', b.rows.concat(A.build(LOGS, '').rows).every((r) => (r.x + r.hint + (r.num || '')).indexOf(String.fromCharCode(1)) < 0), '');

console.log(fail ? '\n' + fail + ' FAILURE(S)' : '\nall names checks passed');
process.exit(fail ? 1 : 0);
