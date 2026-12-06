// actswindows-check.js - Player actions: the windows the player opened, and more of the session (v3.67.0). Evals the real
// JiTA.acts (and JiTA.names) against a made-up logs.txt and methodcalls.txt:
//  - reading calls a window or tab sends (READS): a row each, its hover saying it may be a reload of an open window; the
//    ones the client sends again by itself in the first seconds after logging in as one "Windows restored at login" row;
//    calls the survey could not tie to one window are none
//  - log lines: a ship in the fitting simulation (its type, the client's nested lines as one), the safe log off asked
//    for (one row with its call), character customization (its many lines as one), an item with no preview, a spaceport
//    opened before its colony, a shipcaster jump paired with the new system, local chat switching late
//  - the session line: a move to another station without undocking, a new region on the jump row, corporation roles
//    granted or taken (not the roles where the player is, which change with every dock), a new corporation, alliance or
//    militia; with the name tables, places and factions by name
const fs = require('fs');
const path = require('path');
const S = require('./source');
const src = S.load();

let fail = 0;
const ok = (n, c, x) => { console.log((c ? '  PASS  ' : '  FAIL  ') + n + (c ? '' : '  -> ' + (x || ''))); if (!c) fail++; };

global.GM_getResourceText = () => null;
global.JiTA = { util: {}, settingsview: eval(S.members(src, 'JiTA.settingsview', ['esc'])) };
global.flagOn = () => true;
global.$ = { trim: (s) => String(s).trim() };
eval(S.top(src, 'JiTA.names'));
eval(S.top(src, 'JiTA.acts'));
const A = JiTA.acts;

const BS = String.fromCharCode(92);
const SESSION = '<Session: (sid:1)>';
const L = (time, fac, msg) => [time, fac, 'notice', msg].join('\t');
const SC = (time, change, head) => L(time, 'svc::gameui', 'GameUI::OnSessionChanged, ' + (head || 'Heading for inflight with a valid ego True ') + SESSION + ' {' + change + '}');
const PAT = (time, n, cls, args) => L(time, '::General', n + ' PAT: Wrap: ' + (n === '0015' ? '* ' : ' ') + 'Enter MakeShipActive with self= <eve.client.script.' + cls + ' object at 0x000001E705EC4390> args= (' + args + ') kwargs= {} seq_id= 14');
const LOGS = ['Time\tFacility\tType\tMessage',
    L('09:59:00', '::General', 'EVE Client version 24.02 build 1 started 11/26/2026 09:59:00'),
    SC('10:00:00', "'charid': (None, 90000001), 'stationid': (None, 60003760), 'solarsystemid2': (None, 30000142), 'rolesAtAll': (0, 128), 'corprole': (0, 128)", 'Heading for station True '),
    PAT('10:01:00', '0014', 'ui.shared.fittingScreen.fittingDogmaLocation.FittingDogmaLocation', "'0_597_0_None', None"),
    PAT('10:01:00', '0015', 'ui.shared.fittingScreen.fittingDogmaLocation.FittingDogmaLocation', "'0_597_0_None', None"),
    PAT('10:01:30', '0016', 'dogma.clientDogmaLocation.DogmaLocation', '1056804636606L, None'),
    L('10:02:00', 'svc::cmd', 'Initiating safe logoff for character Someone'),
    L('10:03:00', '::General', 'paperdollDataMgmt: List types -> (female, makeup/eyeliner, None, 10)'),
    L('10:03:00', '::General', 'paperdollDataMgmt: List types -> (female, makeup/eyes, None, 12)'),
    L('10:03:01', '::General', 'paperdollDataMgmt: List types -> (female, accessories/nose, None, 10)'),
    L('10:04:00', '::General', 'PreviewWnd::PreviewType - No asset matched the typeID 98222'),
    L('10:05:00', '::General', 'Unable to update spaceport contents, colony not yet loaded'),
    SC('10:06:00', "'stationid': (60003760, 60002569), 'corprole': (128, 256)", 'Heading for station True '),
    SC('10:07:00', "'stationid': (60002569, None)"),
    L('10:07:30', 'svc::shipcaster', 'Jump through Shipcaster 1037000000001 30000144 1037000000002'),
    SC('10:07:40', "'solarsystemid2': (30000142, 30000144), 'regionid': (10000002L, 10000043)"),
    L('10:08:00', 'xmppchatclient::xmppchatwindow', 'Switching local channel to 30000144 while current system is 30000145'),
    SC('10:09:00', "'rolesAtAll': (128, 0), 'rolesAtHQ': (64, 0)"),
    SC('10:09:30', "'corprole': (256, 128)"),
    SC('10:10:00', "'corpid': (98000001, 98000002), 'allianceid': (99000001, None)"),
    SC('10:10:30', "'warfactionid': (None, 500004)")
].join('\r\n');
const M = (time, method, ms) => ['2026.11.26 ' + time, method, ms].join('\t');
const OBJ = (m) => 'Remote Object Call::' + m + ' (ObjectCall' + BS + 'Client)';
const REM = (m) => m + ' (RemoteServiceCall)';
const MC = ['Time\tMethod\tDuration [ms]',
    M('10:00:05', OBJ('GetMyJournalDetails'), 200),
    M('10:00:10', REM('account::GetTransactions'), 200),
    M('10:00:10', REM('account::GetTransactions'), 200),
    M('10:02:00', OBJ('SafeLogoff'), 200),
    M('10:07:31', REM('shipcasterTravelMgr::CmdJumpThroughShipcaster'), 2000),
    M('10:11:00', REM('marketProxy::GetOrders'), 200),
    M('10:11:30', REM('marketProxy::GetOrders'), 200),
    M('10:12:00', REM('bountyProxy::GetKillRightsOnCharacters'), 200),
    M('10:12:30', REM('fleetMgr::RegisterForDamageUpdates'), 200),
    M('10:12:40', REM('corpmgr::GetPublicInfo'), 200),
    M('10:13:00', REM('warStatisticMgr::GetKillMail'), 6000)
].join('\n');
const b = A.build(LOGS, MC);
const rows = b.rows.filter((r) => r.cat !== 'mark').map((r) => A._time(r.t) + ' [' + r.cat + '] ' + A._what(r) + (r.x ? ' | ' + r.x : ''));
const want = [
    '09:59:00 [session] Started the client | Version 24.02, build 1',
    '10:00:00 [session] Logged in | In station 60003760, system 30000142',
    '10:00:05 [ui] Windows restored at login | 2 windows or tabs',
    '10:01:00 [fit] Simulated a ship in the fitting window | Item type 597',
    '10:02:00 [session] Asked for a safe log off',
    '10:03:00 [ui] Opened character customization',
    '10:04:00 [ui] Previewed an item that has no preview | Item type 98222',
    '10:05:00 [industry] Opened a spaceport before the colony had loaded',
    '10:06:00 [move] Moved to another station | Station 60003760 to station 60002569',
    '10:07:00 [move] Undocked | Station 60002569',
    '10:07:40 [move] Jumped through a shipcaster | From system 30000142 to system 30000144',
    '10:08:00 [session] Local chat switched late | To system 30000144 while in system 30000145',
    '10:09:00 [session] Corporation roles changed',
    '10:10:00 [session] Changed corporation | Corporation 98000001 to corporation 98000002',
    '10:10:00 [session] Left the alliance | Alliance 99000001',
    '10:10:30 [session] Joined a militia | Faction 500004',
    '10:11:00 [ui] Looked at an item in the market (2 times)',
    '10:13:00 [ui] Opened a kill report | The server took 6 s'
];
const off = want.findIndex((w, i) => rows[i] !== w);
ok('the windows opened and more of the session: every row, in order, with its kind', off < 0 && rows.length === want.length,
    off < 0 ? rows.length + ' rows' : 'row ' + off + ': ' + JSON.stringify(rows[off]) + ', wanted ' + JSON.stringify(want[off]) + (rows.length !== want.length ? ' (' + rows.length + ' rows, ' + want.length + ' wanted)' : ''));
const row = (re) => b.rows.find((r) => re.test(r.a + ' | ' + r.x));
const rest = row(/^Windows restored/);
ok('the windows restored at login: one row, what they are in its hover, every call in it', rest && rest.raw.length === 3 && /The journal loaded its missions; Opened the wallet journal\.$/.test(rest.hint), rest && rest.hint);
const market = row(/^Looked at an item/);
ok('a reading call\'s hover says it may be a window reloading', market && /when it reloads while open/.test(market.hint), market && market.hint);
ok('calls not tied to one window are no row (kill rights, fleet damage updates, a corporation\'s info)', !rows.some((r) => /kill rights|fleet|corporation's/i.test(r)), '');
ok('a ship in the fitting simulation: the client\'s nested lines as one row; the real ship\'s line is none', row(/^Simulated/).raw.length === 2 && b.rows.filter((r) => /^Simulated/.test(r.a)).length === 1, '');
ok('the safe log off asked for: its line and its call as one row', row(/^Asked for a safe log off/).raw.length === 2, row(/^Asked for a safe log off/).raw.length);
ok('character customization: its many lines as one row', row(/^Opened character customization/).raw.length === 3, '');
const cast = row(/shipcaster/);
ok('a shipcaster jump: its line, its call and the arrival as one row; the new region in its hover', cast && cast.raw.length === 3 && /Entered region 10000043\./.test(cast.hint), cast && cast.hint);
ok('roles granted or taken say which; the roles where the player is, changed by a dock, say nothing', /rolesAtAll, rolesAtHQ/.test(row(/^Corporation roles/).hint) && b.rows.filter((r) => /roles/.test(r.a)).length === 1, row(/^Corporation roles/).hint);
ok('logging in sets roles and the rest: no row for them of its own', !rows.some((r) => /^10:00:00 \[session\] (Corporation|Joined|Changed)/.test(r)), '');

// ---- with the name tables ----
const REPO = path.join(__dirname, '..'), TEXT = { eveplaces: fs.readFileSync(path.join(REPO, 'eve-places.json'), 'utf8'), evetypes: fs.readFileSync(path.join(REPO, 'eve-types.json'), 'utf8') };
JiTA.names._tables = {};
global.GM_getResourceText = (res) => TEXT[res] || null;
const named = A.build(LOGS, MC);
const nrow = (re) => named.rows.find((r) => re.test(r.a));
ok('with the tables: the simulated ship, the stations, the region and the militia by name', nrow(/^Simulated/).x === 'Punisher' && nrow(/^Moved to another station/).x === 'Jita IV - Moon 4 - Caldari Navy Assembly Plant to Amarr VIII (Oris) - Moon 4 - Expert Distribution Retail Center' &&
    /Entered region Domain\./.test(nrow(/shipcaster/).hint) && nrow(/^Joined a militia/).x === 'Gallente Federation', [nrow(/^Simulated/).x, nrow(/shipcaster/).hint, nrow(/^Joined a militia/).x].join(' / '));

console.log(fail ? '\n' + fail + ' FAILURE(S)' : '\nall windows checks passed');
process.exit(fail ? 1 : 0);
