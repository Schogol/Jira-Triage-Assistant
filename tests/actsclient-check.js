// actsclient-check.js - Player actions: what happened to the client (v3.66.0). Evals the real JiTA.acts against a made-up
// logs.txt, methodcalls.txt, processHealth.txt, outstandingcalls.txt and lastcrashes.txt (no real player's files):
//  - logs.txt: the main thread held (loading after the client's start or a session change left out, several lines of one
//    slice as one, a freeze when processHealth.txt has a gap at the same time), waits on the server (one row a call),
//    a refused session change with what it was, a session replaced, chat and fleet connections lost, a long warp, the jump
//    effect, dropped combat messages (folded), locks, the clock, the display and its changes, graphics device resets
//  - methodcalls.txt: calls that took the server 5 s or more (one row for those of the same moment; a target lock, an agent
//    conversation and selecting a character left out; a listed call says so in its row), calls the server made to the
//    client (an agent's message, yes or no with the time the player took, a choice), kept once
//  - processHealth.txt: gaps between samples, a spell of low frame rate (not in the client's first 30 s), time dilation
//    starting, changing and ending; its line in a hover read by its parts; the mark where it starts
//  - outstandingcalls.txt: calls with no answer until the report, kept once; lastcrashes.txt: a crash inside the list, the
//    earlier ones in a mark
//  - the lines of the three files in a hover, their times, and found in their parsed view (seek)
const S = require('./source');
const src = S.load();

let fail = 0;
const ok = (n, c, x) => { console.log((c ? '  PASS  ' : '  FAIL  ') + n + (c ? '' : '  -> ' + (x || ''))); if (!c) fail++; };

global.JiTA = { util: {}, settingsview: eval(S.members(src, 'JiTA.settingsview', ['esc'])) };
global.flagOn = () => true;
global.$ = { trim: (s) => String(s).trim() };
eval(S.top(src, 'JiTA.acts'));
const A = JiTA.acts;
JiTA.logparser = { TYPES: eval(S.members(src, 'JiTA.logparser', ['TYPES'])).TYPES };

const BS = String.fromCharCode(92);
const SESSION = '<Session: (sid:1)>';
const L = (time, fac, msg) => [time, fac, 'notice', msg].join('\t');
const TS = (time, ms, old, nw) => L(time, 'blue::TaskletTimer', '!! timeslice {"time": ' + ms + ', "order": 1, "what": "returning to", "new": "' + (nw || 'None') + '", "old": "' + old + '"}');
const LOGS = ['Time\tFacility\tType\tMessage',
    L('09:59:00', '::General', 'EVE Client version 24.02 build 1 started 11/25/2026 09:59:00'),
    TS('10:00:00', 8000, 'Tick::Sleep'),
    TS('10:05:00', 6000, 'Destiny::Tick', 'BeOS::System'),
    TS('10:05:00', 7000, 'Destiny::Tick', 'BeOS::System'),
    TS('10:06:00', 3000, 'Short::Slice'),
    TS('10:10:30', 20000, 'TriDevice::HandleRenderTick'),
    L('10:12:00', 'svc::gameui', 'GameUI::OnSessionChanged, Heading for inflight with a valid ego True ' + SESSION + " {'solarsystemid2': (30000142, 30000144)}"),
    TS('10:12:20', 9000, 'Marshal::Save'),
    L('10:15:00', 'svc::connection', 'Have waited 00:01:05 for machoNet::GetTime (RemoteServiceCall)'),
    L('10:16:00', 'svc::connection', 'Have waited 00:02:05 for machoNet::GetTime (RemoteServiceCall)'),
    L('10:17:00', 'svc::eveSessionMgr', "Too frequent session change attempts.  You'll just get yourself stuck doing this.  Ignoring."),
    L('10:17:00', 'svc::eveSessionMgr', 'func= <function TryUndockOnServer at 0x00000233022C1CF8> , args= () , keywords= {}'),
    L('10:17:30', 'svc::eveSessionMgr', "Too frequent session change attempts.  You'll just get yourself stuck doing this.  Ignoring."),
    L('10:17:30', 'svc::eveSessionMgr', 'func= <carbon.common.script.net.moniker.MonikerCallWrap instance at 0x1> , args= (1, 2) , keywords= {}'),
    L('10:17:45', 'svc::eveSessionMgr', "Too frequent session change attempts.  You'll just get yourself stuck doing this.  Ignoring."),
    L('10:17:45', 'svc::eveSessionMgr', 'func= <function callable at 0x000001C616A6EA58> , args= (1055739067838L,) , keywords= {}'),
    L('10:18:00', '::General', 'Session SID collision!'),
    L('10:18:00', '::General', 'Local session being broken ' + SESSION),
    L('10:19:00', 'xmpp::xmppConnection', 'Socket error in receive tasklet after 0s idle time'),
    L('10:19:00', 'xmpp::xmppConnection', 'Connection to chat server lost'),
    L('10:20:00', 'svc::fleet', 'I will try to reconnect to a lost fleet 1090812326836'),
    L('10:21:00', '_destiny::BallPark', 'Ship stuck in extended warp 1053492909333: warpFactor:5000.000000 warpDistance:3402793884631.044434 time:30.811234 interpolating:1'),
    L('10:22:00', 'eve::client.script.parklife.subwaySv', "The space subway effect didn't get cleaned up properly after 10 seconds in simtime. Killing it!"),
    L('10:23:00', 'svc::logger', 'CombatMessage::ShowMsg - Discarded 3 combat UI messages'),
    L('10:23:10', 'svc::logger', 'CombatMessage::ShowMsg - Discarded 7 combat UI messages'),
    L('10:23:20', 'svc::logger', 'CombatMessage::ShowMsg - Discarded 1 combat UI messages'),
    L('10:24:00', '::General', 'Locks have been held for a long time (100s). Locking conflict log'),
    L('10:25:00', '::General', 'Synchronizing clock diff 2.163 sec elaps 4.642491 sec.'),
    L('10:26:00', 'trinity::mainwindow', 'Changed main window to full screen on adapter 0 1920x1080, present interval one'),
    L('10:26:30', 'trinity::mainwindow', 'Changed main window to windowed on adapter 1 2560x1372, present interval immediate, position (1464, -360), maximized'),
    L('10:27:00', 'trinity::Main', 'Starting Device Reset Resource Release'),
    L('10:27:01', 'trinity::Main', 'Device Reset: Adapter Display Mode Changed'),
    L('10:27:03', 'trinity::Main', 'Device Reset: Completed Successfully'),
    L('10:28:00', 'trinity::Main', 'TriDevice: SetFullscreenState failed when activating app. Trying to reset device.'),
    L('10:29:00', 'trinity::Main', 'DX12 device removed, reason: upscaler changed')
].join('\r\n');
const M = (time, method, ms) => ['2026.11.25 ' + time, method, ms].join('\t');
const OBJ = (m) => 'Remote Object Call::' + m + ' (ObjectCall' + BS + 'Client)';
const REM = (m) => m + ' (RemoteServiceCall)';
const SRV = (m) => m + ' (ServiceCall' + BS + 'Server)';
const MC = ['Time\tMethod\tDuration [ms]',
    M('10:03:00', REM('machoNet::GetTime'), 12000),
    M('10:03:01', REM('config::GetMultiOwnersEx'), 9000),
    M('10:03:01', REM('machoNet::GetTime'), 6000),
    M('10:04:00', OBJ('AddTarget'), 9000),
    M('10:04:10', OBJ('DoAction'), 9000),
    M('10:04:20', REM('charUnboundMgr::SelectCharacterID'), 20000),
    M('10:04:30', REM('search::Query'), 7000),
    M('10:04:40', REM('config::GetMultiOwnersEx'), 4999),
    M('10:30:00', SRV('agents::YesNo'), 15000),
    M('10:30:00', 'agents::YesNo', 15000),
    M('10:30:30', SRV('agents::MessageBox'), 30),
    M('10:30:40', SRV('agents::SingleChoiceBox'), 30),
    M('10:30:50', SRV('agents::SomethingElse'), 9000)
].join('\n');
const PH_HEAD = 'dateTime\tpyDateTime\tprocCpu\tthreadCpu\tpyMem\tvirtualMem\ttaskletsProcessed\ttaskletsQueued\twatchdog time\tspf\tserviceCalls\tcallsFromClient\tbytesReceived\tbytesSent\tpacketsReceived\tpacketsSent\tsessionCount\ttidiFactor\t';
const pad = (n) => (n < 10 ? '0' : '') + n;
const at = (s) => '2026.11.25 ' + pad(Math.floor(s / 3600)) + ':' + pad(Math.floor(s / 60) % 60) + ':' + pad(s % 60);
const SPECIAL = { '09:59:10': [0.5, 1], '10:31:00': [0.3, 1], '10:31:10': [0.5, 1], '10:31:30': [0.25, 1], '10:33:00': [0.3, 1], '10:32:00': [0.016, 0.6], '10:32:10': [0.016, 0.55], '10:32:20': [0.016, 0.4], '10:32:30': [0.016, 1.0] };
const PH = [PH_HEAD];
for (let s = 9 * 3600 + 58 * 60 + 50; s <= 10 * 3600 + 35 * 60; s += 10) {
    const time = at(s), hm = time.slice(11);
    if (hm > '10:10:05' && hm < '10:10:45') { continue; }   // the client did not run its timer: a gap
    const v = SPECIAL[hm] || [0.016, 1.0];
    PH.push([time, time, '50.0', '40.0', '500.0', '3000.0', '10', '0', '0.01', v[0], '0', '0', '1', '1', '1', '1', '1', v[1], ''].join('\t'));
}
const OC = ['2026.11.25 10:34:00 - machoNet::GetTime (RemoteServiceCall)', '2026.11.25 10:34:00 - machoNet::GetTime (ServiceCall' + BS + 'Client)'].join('\n');
const LC = ['2026-11-25 10:33 - aaaa-1111', '2026-11-18 07:00 - cccc-3333', '2026-11-20 08:00 - bbbb-2222'].join('\n');   // the earlier two out of order
const b = A.build(LOGS, MC, { ph: PH.join('\n'), oc: OC, lc: LC });
const rows = b.rows.map((r) => A._time(r.t) + ' [' + r.cat + '] ' + A._what(r) + (r.x ? ' | ' + r.x : ''));
const want = [
    '09:58:50 [mark] processHealth.txt starts here | Before the other files begin, only the client\'s health is listed.',
    '09:58:50 [mark] Earlier crashes | 2, the last on Fri 20 Nov 2026 08:00',
    '09:59:00 [session] Started the client | Version 24.02, build 1',
    '10:03:00 [mark] methodcalls.txt starts here | From here on the server calls are listed too: warp starts, d-scan, target locks, modules.',
    '10:03:00 [ctx] Server took 12 s | machoNet::GetTime, config::GetMultiOwnersEx',
    '10:04:00 [act] Locked a target',
    '10:04:10 [mission] Chose an option in an agent conversation',
    '10:04:20 [session] Selected a character',
    '10:04:30 [ui] Searched | The server took 7 s',
    '10:05:00 [ctx] Main thread held 7 s | In Destiny::Tick',
    '10:10:30 [ctx] Client froze for 50 s | In TriDevice::HandleRenderTick',
    '10:12:00 [move] Arrived in another system | From system 30000142 to system 30000144',
    '10:15:00 [ctx] Waiting on the server | machoNet::GetTime, 2 min so far',
    '10:17:00 [ctx] Session change refused | Too soon after the last one: TryUndockOnServer',
    '10:17:30 [ctx] Session change refused (2 times) | Too soon after the last one',
    '10:18:00 [ctx] Session replaced',
    '10:19:00 [ctx] Chat connection lost',
    '10:20:00 [ctx] Fleet connection lost | Reconnecting',
    '10:21:00 [ctx] Warp ran long | Still warping after 31 s',
    '10:22:00 [ctx] Jump effect did not end by itself',
    '10:23:00 [ctx] Combat messages dropped (3 times)',
    '10:24:00 [ctx] Tasklets blocked on a lock | For 2 min',
    '10:25:00 [ctx] Clock corrected | By 2.163 s',
    '10:26:00 [ctx] Display | Full screen, 1920x1080, VSync on',
    '10:26:30 [ctx] Display | Windowed, 2560x1372, VSync off, adapter 1, maximized',
    '10:27:00 [ctx] Graphics device reset | Took 3 s',
    '10:28:00 [ctx] Could not go back to full screen',
    '10:29:00 [ctx] Graphics device removed | upscaler changed',
    '10:30:00 [mission] An agent asked yes or no | Answered after 15 s',
    '10:30:30 [mission] An agent showed a message',
    '10:30:40 [mission] An agent offered a choice',
    '10:31:00 [ctx] Frame rate fell | To 2 fps for 40 s',
    '10:32:00 [ctx] Time dilation | 60 %',
    '10:32:20 [ctx] Time dilation changed | 40 %',
    '10:32:30 [ctx] Time dilation ended | 100 %',
    '10:33:00 [ctx] Frame rate fell | To 3 fps',
    '10:33:00 [ctx] Client crashed | Crash aaaa-1111',
    '10:34:00 [ctx] No answer until the report | machoNet::GetTime, 60 s'
];
const off = want.findIndex((w, i) => rows[i] !== w);
ok('every row of what happened to the client, in order, with its kind', off < 0 && rows.length === want.length,
    off < 0 ? rows.length + ' rows' : 'row ' + off + ': ' + JSON.stringify(rows[off]) + ', wanted ' + JSON.stringify(want[off]) + (rows.length !== want.length ? ' (' + rows.length + ' rows, ' + want.length + ' wanted)' : ''));
const row = (re) => b.rows.find((r) => re.test(r.a + ' | ' + r.x));
ok('a slice in the client\'s first 2 minutes, and one within 45 s of a session change, is loading: no row', !rows.some((r) => /Tick::Sleep|Marshal::Save/.test(r)), '');
const held = row(/^Main thread held/);
ok('two lines of one slice are one row, the longer time, both lines in its hover; its hover says what it is', held && held.raw.length === 2 && /without handing over/.test(held.hint), held && held.raw.length);
const froze = row(/^Client froze/);
ok('a slice at a gap in processHealth.txt is a freeze: the gap\'s samples in its hover, no gap row of its own', froze && froze.raw.length === 3 && froze.raw[1].f === 'processHealth.txt' &&
    /no sample for 50 s/.test(froze.hint) && !rows.some((r) => /No health sample/.test(r)), froze && froze.hint);
const wait = row(/^Waiting on the server/);
ok('waiting on the server: one row a call, as long as the last line says', wait && wait.raw.length === 2, wait && wait.raw.length);
ok('a refused session change carries the line naming what it was', row(/TryUndockOnServer/).raw.length === 2, '');
ok('a session replaced, and chat lost, are one row for their two lines', row(/^Session replaced/).raw.length === 2 && row(/^Chat connection lost/).raw.length === 2, '');
const reset = row(/^Graphics device reset/);
ok('a graphics device reset: one row for its lines, how long it took, why in its hover', reset && reset.raw.length === 3 && reset.hint === 'Because the display mode changed.', reset && reset.hint);
const combat = row(/^Combat messages/);
ok('dropped combat messages fold whatever their counts, the lines in the hover', combat && combat.n === 3 && combat.raw.length === 3, combat && combat.n);
const slow = row(/^Server took/);
ok('slow calls of the same moment are one row; a target lock, an agent conversation, selecting a character and a call under 5 s are none', slow && slow.raw.length === 3 &&
    !rows.some((r) => /SelectCharacterID|^10:04:40/.test(r)) && b.rows.filter((r) => /^Server took/.test(r.a)).length === 1 && row(/^Locked a target/).x === '', slow && slow.x);
ok('a call the server made to the client: kept once, one not listed is no row, and it never counts as slow', b.rows.filter((r) => /yes or no/.test(r.a)).length === 1 && !rows.some((r) => /SomethingElse/.test(r)), '');
ok('calls the server made to the client are read from their (ServiceCall' + BS + 'Server) row', A._calls(MC).filter((c) => c.server).map((c) => c.name).join() === 'agents::YesNo,agents::MessageBox,agents::SingleChoiceBox,agents::SomethingElse',
    A._calls(MC).filter((c) => c.server).map((c) => c.name).join());
const fps = row(/^Frame rate fell \| To 2/);
ok('a spell of low frame rate is one row with a good sample in it; one in the client\'s first 30 s is none', fps && fps.raw.length === 3 && !rows.some((r) => /^09:59:10/.test(r)), fps && fps.raw.length);
ok('a processHealth.txt line in a hover is read by its parts', fps && A.tip(fps).indexOf('<span class="jpa-tip-file">processHealth.txt</span><span class="jpa-tip-time">10:31:00</span><span class="jpa-tip-meta"></span></div><div class="jpa-tip-msg">3 fps (0.3 s a frame), time dilation 100 %</div>') > 0,
    fps && A.tip(fps).slice(0, 400));
const crash = row(/^Client crashed/);
ok('a crash inside the list: its row, and its hover says no client start followed', crash && /No client start was logged after it/.test(crash.hint) && crash.raw[0].f === 'lastcrashes.txt', crash && crash.hint);
const before = row(/^Earlier crashes/);
ok('...the earlier ones in a mark, newest first, their lines in its hover', before && before.raw.length === 2 && /bbbb/.test(before.raw[0].line), before && before.raw.map((s) => s.line).join(' / '));
const crashed2 = A.build(['Time\tFacility\tType\tMessage', L('10:00:00', '::General', 'x'), L('10:40:00', '::General', 'EVE Client version 24.02 build 1 started 11/25/2026 10:40:00')].join('\n'), '', { lc: '2026-11-25 10:30 - dddd' }).rows.find((r) => r.a === 'Client crashed');
ok('...a client start soon after a crash says how soon', crashed2 && crashed2.hint === 'The client started again 10 min later.', crashed2 && crashed2.hint);
const oc = row(/^No answer until the report/);
ok('a call with no answer until the report is kept once, with how long it had waited by the latest time in any file', oc && b.rows.filter((r) => /^No answer/.test(r.a)).length === 1 && oc.raw[0].f === 'outstandingcalls.txt', oc && oc.x);
ok('the top bar names processHealth.txt with its times', A.view(b).indexOf('processHealth.txt 09:58:50 to 10:35:00') > 0, '');
ok('Copy names the files it was read from', /^Player actions, from logs\.txt, methodcalls\.txt and processHealth\.txt \(EVE time\)/.test(A.text(b)), A.text(b).split('\n')[0]);
ok('a Client button for these rows', A.view(b).indexOf('data-c="ctx"') > 0 && A.CATS.some((c) => c[0] === 'ctx' && c[1] === 'Client'), '');
const onlyPh = A.build('', '', { ph: PH.join('\n') });
ok('processHealth.txt alone dates the list, and is no "holds nothing" archive', onlyPh.dated && onlyPh.rows.length > 0 && A.view(onlyPh).indexOf('holds no logs.txt') < 0, onlyPh.rows.length);
const noDate = A.build(['Time\tFacility\tType\tMessage', L('10:31:00', '::General', 'a line with no date')].join('\n'), '', { ph: PH.join('\n') });
ok('...and dates a logs.txt that dates nothing itself', noDate.dated && A._day(noDate.rows.find((r) => r.a === 'Frame rate fell').t) === 'Wed 25 Nov 2026', noDate.rows.length);
ok('a slice under 5 s is no row', !rows.some((r) => /Short::Slice/.test(r)), '');
ok('the archive\'s files the list reads', A.FILES.join() === 'logs.txt,methodcalls.txt,processHealth.txt,outstandingcalls.txt,lastcrashes.txt', A.FILES.join());

// ---- the lines of the three files: their times, and found in their parsed view ----
ok('a line\'s time: processHealth.txt and outstandingcalls.txt without the date, lastcrashes.txt as it is', A._lineTime({ f: 'processHealth.txt', line: PH[1] }) === '09:58:50' &&
    A._lineTime({ f: 'outstandingcalls.txt', line: '2026.11.25 10:34:00 - machoNet::GetTime (RemoteServiceCall)' }) === '10:34:00' && A._lineTime({ f: 'lastcrashes.txt', line: '2026-11-25 10:33 - aaaa' }) === '2026-11-25 10:33', '');
const txt = (t) => ({ nodeType: 3, textContent: t });
const tr = (cells) => ({ cells: cells.map((c) => ({ childNodes: [txt(c)] })) });
let view = null;
const table = (title, trs) => ({ style: { display: 'table' }, tBodies: [{ rows: trs }], closest: (sel) => (sel === '#body' ? { querySelector: () => ({ textContent: ' ' + title + ' ' }) } : null) });
global.document = { getElementById: (id) => (id === 'tableContent' ? view : null), querySelector: () => null };
const T = JiTA.logparser.TYPES;
view = table(T.ph.title, [tr(['2026.11.25 10:31:00', '2026.11.25 10:31:00', '50', '40']), tr(['2026.11.25 10:31:10', '2026.11.25 10:31:10', '50', '40'])]);
ok('seek: a processHealth.txt line in its view (shown rounded): the row of its time', A.seek({ f: 'processHealth.txt', line: PH.find((l) => /^2026\.11\.25 10:31:10/.test(l)), k: 0 }) === view.tBodies[0].rows[1], '');
view = table(T.oc.title, [tr(['2026.11.25 10:34:00', 'machoNet::GetTime (RemoteServiceCall)'])]);
ok('...an outstandingcalls.txt line: the row of its time', A.seek({ f: 'outstandingcalls.txt', line: '2026.11.25 10:34:00 - machoNet::GetTime (RemoteServiceCall)', k: 0 }) === view.tBodies[0].rows[0], '');
view = table(T.ph.title, []);
ok('...not in the view of another file', A.seek({ f: 'outstandingcalls.txt', line: '2026.11.25 10:34:00 - x', k: 0 }) === null, '');
global.document = undefined;

console.log(fail ? '\n' + fail + ' FAILURE(S)' : '\nall client checks passed');
process.exit(fail ? 1 : 0);
