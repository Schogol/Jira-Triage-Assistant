// livestatus-check.js - a bug report attached or closed directly in Jira leaves the open-report lists at once (v3.40.2).
// The lists of open reports (a defect's Matching bug reports, a report's Similar open reports) come from the local copy,
// which hears of such a report only at the next sync, up to 30 minutes later. Evals the real JiTA.ui._liveStatus /
// _checkReportRows / _takeOffList / _collapseRow, the Attach refusal in _attachReportButton and JiTA.sync._ebrRemoved
// against stubs.
require('./clock').install();   // timers run on a clock of their own, so the waits below cost no real time (clock.js)
const fs = require('fs');
const src = fs.readFileSync(process.env.JITA_SRC || require('path').join(__dirname, '..', 'JiTA.user.js'), 'utf8').replace(/\r\n/g, '\n');
const shu = (name) => '\n' + require('./source').member(src, 'JiTA.util', name) + '\n,';   // a JiTA.util member that is a piece of jitaShared
global.JITA_SH = require('./source').shared(src);   // jitaShared, the page's run of it, which JiTA.util's text helpers are
const member = (head) => {
    const s = src.indexOf(head);
    if (s < 0 || src.indexOf(head, s + 1) >= 0) { throw new Error('could not slice ' + head.trim().slice(0, 50)); }
    return src.slice(s, src.indexOf('\n    },', s) + 7);
};
const line = (head) => {
    const s = src.indexOf(head);
    if (s < 0 || src.indexOf(head, s + 1) >= 0) { throw new Error('could not slice ' + head.trim().slice(0, 50)); }
    return src.slice(s, src.indexOf('\n', s) + 1);
};

let fail = 0;
const ok = (n, c, x) => { console.log((c ? '  PASS  ' : '  FAIL  ') + n + (c ? '' : '  -> ' + (x || ''))); if (!c) fail++; };
const flush = async () => { for (let i = 0; i < 10; i++) { await new Promise((r) => setImmediate(r)); } };
const deferred = () => { const d = {}; d.promise = new Promise((a, b) => { d.resolve = a; d.reject = b; }); return d; };

// ---- the list on screen, a jQuery stand-in, Jira ----
let rows = [], ajaxScript = {}, ajaxCalls = [], posts = [], postAnswer = null;
const row = (key) => ({ key, getAttribute: (n) => (n === 'data-jita-key' ? key : null) });
function El() {
    const e = { classes: {}, txt: '', attrs: {}, handlers: {} };
    const j = {
        el: e,
        on: (ev, f) => { (e.handlers[ev] = e.handlers[ev] || []).push(f); return j; },
        off: (ev) => { e.handlers[ev] = []; return j; },
        addClass: (c) => { c.split(' ').forEach((x) => { e.classes[x] = true; }); return j; },
        removeClass: (c) => { c.split(' ').forEach((x) => { delete e.classes[x]; }); return j; },
        hasClass: (c) => !!e.classes[c],
        text: (v) => { if (v === undefined) { return e.txt; } e.txt = v; return j; },
        attr: (k, v) => { e.attrs[k] = v; return j; },
        closest: () => j, remove: () => j
    };
    return j;
}
global.$ = (x) => {
    if (x === '#jita-sd-list') { return { children: () => ({ each: (fn) => rows.slice().forEach((r) => fn.call(r)) }) }; }
    if (typeof x === 'string' && x.charAt(0) === '<') { return El(); }
    return x;
};
$.ajax = (o) => {
    ajaxCalls.push(o.url);
    const k = (/issue\/([A-Z]+-\d+)\?/.exec(o.url) || [])[1] || (/\/rest\/api\/2\/myself$/.test(o.url) ? 'myself' : undefined);
    const r = ajaxScript[k] || { ok: true, data: {} };
    const d = { done(f) { if (r.ok) { setImmediate(() => f(r.data)); } return d; }, fail(f) { if (!r.ok) { setImmediate(() => f(r.xhr)); } return d; } };
    return d;
};
let toasts = [], deleted = [], removed = [], renders = 0, collapsed = [], removedD = null, deleteFails = {};
global.gmSet = () => {};
global.confirm = () => true;
global.JiTA = { HOST: 'https://jira', sched: { tabId: 't1' }, rank: {}, link: {}, ui: {}, db: {}, sync: {}, util: {} };
require('./logstub')(JiTA);
Object.assign(JiTA.util, eval('({' + shu('isClosedStatus') + '})'));
JiTA.sync._apiPost = (path, body) => { posts.push(body); return postAnswer(body); };
JiTA.db.deleteDefects = (keys) => { deleted.push(keys.join()); return keys.some((k) => deleteFails[k]) ? Promise.reject(new Error('QuotaExceededError')) : Promise.resolve(); };
JiTA.sync._ebrRemoved = (keys) => { removed.push(keys.join()); return removedD ? removedD.promise : Promise.resolve(); };
Object.assign(JiTA.ui, eval('({' + line('    OPEN_OK_MS: ') + line('    _openSeen: {},') + line('    _liveGone: {},') + line('    _isOpenStatus: function (s) {') +
    member('    _liveStatus: function (keys) {') + member('    _ifSignedIn: function (out) {') + member('    _checkReportRows: function (still) {') + member('    _takeOffList: function (keys, still) {') +
    member('    _collapseRow: function (el, done) {') + '})'));
const realLive = JiTA.ui._liveStatus, realCollapse = JiTA.ui._collapseRow;
JiTA.ui.scheduleRender = () => { renders++; };
let clock = 1000000;
Date.now = () => clock;

(async () => {
    // ================= the status lookup =================
    postAnswer = () => Promise.resolve({ data: { issues: [
        { key: 'EBR-1', fields: { status: { name: 'Open' } } }, { key: 'EBR-2', fields: { status: { name: 'Attached' } } }] } });
    let st = await JiTA.ui._liveStatus(['EBR-1', 'EBR-2', 'EBR-3']);
    ok('one search asks Jira for every row at once', posts.length === 1 && posts[0].jql === 'key in (EBR-1, EBR-2, EBR-3)' && posts[0].maxResults === 3 &&
        posts[0].fields.join() === 'status', JSON.stringify(posts));
    ok('...each report gets its status', st['EBR-1'] === 'Open' && st['EBR-2'] === 'Attached', JSON.stringify(st));
    ok('...and one missing from the answer is no longer a report there', st['EBR-3'] === '', JSON.stringify(st));

    posts = []; ajaxCalls = [];
    postAnswer = () => Promise.reject(Object.assign(new Error('Jira API failed: HTTP 400'), { status: 400 }));
    ajaxScript = {
        'EBR-1': { ok: true, data: { key: 'EBR-1', fields: { status: { name: 'Open' } } } },
        'EBR-2': { ok: false, xhr: { status: 404 } },
        'EBR-3': { ok: false, xhr: { status: 403 } },
        'EBR-4': { ok: true, data: { key: 'EDR-9', fields: { status: { name: 'Open' } } } }
    };
    st = await JiTA.ui._liveStatus(['EBR-1', 'EBR-2', 'EBR-3', 'EBR-4']);
    ok('a search Jira refuses (a key it no longer has) asks each report on its own', ajaxCalls.length === 4 && ajaxCalls.every((u) => /fields=status$/.test(u)), ajaxCalls.join());
    ok('...an open one is open', st['EBR-1'] === 'Open', JSON.stringify(st));
    ok('...one that is not found (404) is gone', st['EBR-2'] === '', JSON.stringify(st));
    ok('...one that could not be read (403) is not checked, so it is never taken off', !('EBR-3' in st), JSON.stringify(st));
    ok('...and one moved to another key is no longer an open report', st['EBR-4'] === '', JSON.stringify(st));

    ajaxCalls = [];
    postAnswer = () => Promise.reject(Object.assign(new Error('Jira API failed: HTTP 503'), { status: 503 }));
    st = await JiTA.ui._liveStatus(['EBR-1', 'EBR-2']);
    ok('a search that fails otherwise checks nothing: every row stays', Object.keys(st).length === 0 && ajaxCalls.length === 0, JSON.stringify(st) + ' ' + ajaxCalls.join());
    posts = [];
    st = await JiTA.ui._liveStatus([]);
    ok('no rows, no request', posts.length === 0 && Object.keys(st).length === 0);
    ok('a batch where some report has a status never asks who is signed in', !ajaxCalls.some((u) => /myself/.test(u)), ajaxCalls.join());

    // ---- a lapsed session: Jira shows the visitor no issues, so every key reads as gone ----
    ajaxCalls = [];
    postAnswer = () => Promise.resolve({ data: { issues: [] } });
    ajaxScript = { myself: { ok: false, xhr: { status: 401 } } };
    st = await JiTA.ui._liveStatus(['EBR-1', 'EBR-2']);
    ok('a search with no report in its answer asks Jira who is signed in, fresh', ajaxCalls.length === 1 && /\/rest\/api\/2\/myself$/.test(ajaxCalls[0]), ajaxCalls.join());
    ok('...and with the session lapsed nothing is known: every row stays', Object.keys(st).length === 0, JSON.stringify(st));
    ajaxScript = { myself: { ok: true, data: {} } };
    st = await JiTA.ui._liveStatus(['EBR-1', 'EBR-2']);
    ok('...an answer with no account in it is no session either', Object.keys(st).length === 0, JSON.stringify(st));
    ajaxScript = { myself: { ok: true, data: { accountId: 'me-1' } } };
    st = await JiTA.ui._liveStatus(['EBR-1', 'EBR-2']);
    ok('...while signed in, the reports Jira no longer has are gone', st['EBR-1'] === '' && st['EBR-2'] === '', JSON.stringify(st));
    ajaxCalls = [];
    postAnswer = () => Promise.reject(Object.assign(new Error('Jira API failed: HTTP 400'), { status: 400 }));
    ajaxScript = { 'EBR-1': { ok: false, xhr: { status: 404 } }, 'EBR-2': { ok: false, xhr: { status: 404 } }, myself: { ok: false, xhr: { status: 401 } } };
    st = await JiTA.ui._liveStatus(['EBR-1', 'EBR-2']);
    ok('a refused search whose keys all come back not found, with the session lapsed, leaves every row', Object.keys(st).length === 0 &&
        ajaxCalls.filter((u) => /myself/.test(u)).length === 1, JSON.stringify(st) + ' ' + ajaxCalls.join());
    ajaxScript = {};

    // ================= the rows on screen =================
    let asked = [], answer = {};
    JiTA.ui._liveStatus = (keys) => { asked.push(keys.join()); const o = {}; keys.forEach((k) => { if (k in answer) { o[k] = answer[k]; } }); return Promise.resolve(o); };
    JiTA.ui._collapseRow = (el) => { collapsed.push(el.key); };
    rows = [row('EBR-1'), row('EBR-2'), row('EDR-5'), row('EBR-3')];
    answer = { 'EBR-1': 'Open', 'EBR-2': 'Attached' };   // EBR-3 could not be checked
    removedD = deferred();
    let still = true, gone = null;
    const p = JiTA.ui._checkReportRows(() => still).then((g) => { gone = g; });
    await flush();
    ok('only the bug reports on screen are asked about', asked.join('|') === 'EBR-1,EBR-2,EBR-3', asked.join('|'));
    ok('a report attached in Jira itself leaves the list', collapsed.join() === 'EBR-2', collapsed.join());
    ok('...and the local copy, with every tab told', deleted.join('|') === 'EBR-2' && removed.join('|') === 'EBR-2', deleted.join('|') + ' / ' + removed.join('|'));
    ok('...the list is not drawn again before the shared worker has dropped it', renders === 0, renders);
    removedD.resolve(); removedD = null;
    await p;
    ok('...then it is, so the next match takes its place', renders === 1 && gone.join() === 'EBR-2', renders + ' ' + gone);
    ok('a report that could not be checked stays where it is', collapsed.indexOf('EBR-3') < 0 && deleted.join().indexOf('EBR-3') < 0);

    asked = []; collapsed = []; deleted = []; removed = []; renders = 0;
    rows = [row('EBR-1'), row('EBR-3'), row('EBR-4')];
    answer = { 'EBR-3': 'Open', 'EBR-4': 'Open' };
    clock += 30 * 1000;
    await JiTA.ui._checkReportRows(() => true);
    ok('a report seen open in the last minute is not asked about again (the filter box redraws on every pause)', asked.join('|') === 'EBR-3,EBR-4', asked.join('|'));
    clock += 61 * 1000;
    asked = [];
    answer = { 'EBR-1': 'Open', 'EBR-3': 'Open', 'EBR-4': 'Open' };
    await JiTA.ui._checkReportRows(() => true);
    ok('...after a minute it is', asked.join('|') === 'EBR-1,EBR-3,EBR-4', asked.join('|'));
    ok('open reports are left alone', collapsed.length === 0 && deleted.length === 0 && renders === 0);

    asked = []; collapsed = []; deleted = []; removed = []; renders = 0;
    rows = [row('EBR-6')];
    answer = { 'EBR-6': 'Closed' };
    await JiTA.ui._checkReportRows(() => false);
    ok('when the list on screen is no longer the one checked, no row is touched and nothing is redrawn', collapsed.length === 0 && renders === 0, collapsed.join() + ' ' + renders);
    ok('...but the closed report still leaves the local copy', deleted.join('|') === 'EBR-6' && removed.join('|') === 'EBR-6', deleted.join('|'));

    collapsed = []; deleted = []; removed = []; renders = 0;
    rows = [row('EBR-2')];
    answer = { 'EBR-2': 'Attached' };
    await JiTA.ui._checkReportRows(() => true);
    ok('a report already taken off that comes back (its delete failed) is only hidden again', collapsed.join() === 'EBR-2' && deleted.length === 0 && renders === 0,
        collapsed.join() + ' / ' + deleted.join('|') + ' / ' + renders);

    collapsed = []; deleted = []; removed = []; renders = 0;
    rows = [row('EBR-7')];
    answer = { 'EBR-7': 'Done' };
    deleteFails['EBR-7'] = true;
    await JiTA.ui._checkReportRows(() => true);
    ok('a delete that fails tells no tab, but the list is still drawn again', removed.length === 0 && renders === 1 && collapsed.join() === 'EBR-7', removed.join() + ' ' + renders);
    renders = 0; deleted = [];
    await JiTA.ui._checkReportRows(() => true);
    ok('...and when it comes back, it is hidden without another delete or redraw, so nothing loops', deleted.length === 0 && renders === 0, deleted.join() + ' ' + renders);

    // A report taken off, then reopened (a wrong attach) and synced back, then attached again in Jira.
    collapsed = []; deleted = []; removed = []; renders = 0;
    rows = [row('EBR-2')];
    answer = { 'EBR-2': 'Open' };
    await JiTA.ui._checkReportRows(() => true);
    ok('a report taken off that Jira reads as open again stays on the list', collapsed.length === 0 && !JiTA.ui._liveGone['EBR-2'], collapsed.join() + ' ' + JSON.stringify(JiTA.ui._liveGone));
    clock += 61 * 1000;
    answer = { 'EBR-2': 'Attached' };
    await JiTA.ui._checkReportRows(() => true);
    ok('...and attached again it leaves the local copy again, with every tab told and the list drawn again', collapsed.join() === 'EBR-2' &&
        deleted.join('|') === 'EBR-2' && removed.join('|') === 'EBR-2' && renders === 1, collapsed.join() + ' / ' + deleted.join('|') + ' / ' + removed.join('|') + ' / ' + renders);

    // ================= the collapse =================
    let doneRan = 0, gonePlain = [];
    const el = { offsetHeight: 40, style: {}, parentNode: { removeChild: (e) => { gonePlain.push(e); } } };
    realCollapse(el, () => { doneRan++; });
    ok('a collapsing row fades out', el.style.opacity === '0' && el.style.maxHeight === '0px', JSON.stringify(el.style));
    await new Promise((r) => setTimeout(r, 360));
    ok('...then leaves the page and runs what comes next', gonePlain[0] === el && doneRan === 1, gonePlain.length + ' ' + doneRan);
    realCollapse(null, () => { doneRan++; });
    ok('with no row, what comes next runs at once', doneRan === 2);

    // ================= Attach =================
    JiTA.ui._liveStatus = realLive;
    JiTA.ui._collapseRow = (e) => { collapsed.push(e.key); };
    Object.assign(JiTA.ui, eval('({' + line('    _assigneeCache: {},') + line('    ASSIGNEE_LANES: 4,') + line('    ASSIGNEE_MS: ') + line('    _assigneeBusy: 0,') + line('    _assigneeWait: [],') + line('    _assigneeAt: {},') +
        member('    _getAssignee: function (key) {') + member('    _attachReportButton: function (reportKey, opts) {') + member('    _statusNow: function (key) {') +
        member('    _dupKeys: function (links) {') + member('    _dupOf: function (st, defectKey) {') + '})'));
    let attaches = [], assignees = [], fades = 0, attachRes = { attached: false, linked: true };   // Jira has no Attached transition from Attached
    Object.assign(JiTA.ui, { currentKey: 'EDR-1', toast: (m) => { toasts.push(m); }, _hideTip() {}, _fadeOutAndReplace() { fades++; } });
    global.jitaCurrentKey = () => 'EDR-1'; global.jitaRefreshIssueView = () => {};   // softrefresh-check.js covers them
    JiTA.link.currentUser = () => Promise.resolve('me');
    JiTA.link.attachDuplicate = (a, b, s, r, to) => { attaches.push(a + '->' + b); assignees.push(to || null); return Promise.resolve(attachRes); };
    const tap = (b) => (b.el.handlers.click || []).forEach((f) => f.call(b, { preventDefault() {}, stopPropagation() {} }));
    const DUP = { name: 'Duplicate', inward: 'is duplicated by', outward: 'duplicates' };
    ok('the duplicate links are read either way round, and no other link counts', JSON.stringify(JiTA.ui._dupKeys([
        { type: DUP, outwardIssue: { key: 'EDR-1' } },
        { type: { name: 'Dup2', inward: 'duplicates', outward: 'is duplicated by' }, inwardIssue: { key: 'EDR-2' } },
        { type: { name: 'Relates', inward: 'relates to', outward: 'relates to' }, inwardIssue: { key: 'EDR-3' } },
        { type: { name: 'Cloners', inward: 'is cloned by', outward: 'clones' }, outwardIssue: { key: 'EDR-4' } }])) === '["EDR-1","EDR-2"]');
    ok('...and a report not read duplicates nothing', !JiTA.ui._dupOf({}, 'EDR-1') && !JiTA.ui._dupOf(null, 'EDR-1'));
    // Attached in Jira seconds ago: the issue read says so, Jira's search (a step behind) still reads it as open.
    ajaxScript = { 'EBR-9': { ok: true, data: { key: 'EBR-9', fields: { assignee: null, status: { name: 'Attached' }, issuelinks: [] } } } };
    postAnswer = () => Promise.resolve({ data: { issues: [{ key: 'EBR-9', fields: { status: { name: 'Open' } } }] } });
    rows = [row('EBR-9')]; collapsed = []; deleted = []; removed = []; renders = 0; toasts = [];
    let b = JiTA.ui._attachReportButton('EBR-9');
    await flush();
    ok('the gate offers Attach on an unassigned report (control)', b.text() === 'Attach', b.text());
    ajaxCalls = []; posts = [];
    tap(b);
    await flush();
    ok('a report attached in Jira since the list was drawn is linked all the same (one report can duplicate several defects)', attaches.join() === 'EBR-9->EDR-1' && b.text() === '✓ linked',
        attaches.join() + ' / ' + b.text());
    ok('...its status and links told by the issue itself, which is up to date, not by the search, which lags',
        ajaxCalls.indexOf('https://jira/rest/api/2/issue/EBR-9?fields=status,issuelinks') >= 0 && !posts.length, ajaxCalls.join(' ') + ' / ' + posts.length);
    ok('...the toast says it stays Attached', toasts.some((m) => /^Linked EBR-9 to EDR-1 \(it stays Attached\)\.$/.test(m)), toasts.join(' | '));
    ok('...and it leaves the list and the local copy, being no longer open', deleted.join('|') === 'EBR-9' && removed.join('|') === 'EBR-9' && fades === 1,
        deleted.join('|') + ' / ' + removed.join('|') + ' / ' + fades);

    // Someone else attached it meanwhile (to another defect): done with, so linked here too, and it keeps its assignee.
    ajaxScript = { 'EBR-17': { ok: true, data: { key: 'EBR-17', fields: { assignee: null, status: { name: 'Open' } } } } };
    attaches = []; assignees = []; toasts = [];
    b = JiTA.ui._attachReportButton('EBR-17');
    await flush();
    ajaxScript = { 'EBR-17': { ok: true, data: { key: 'EBR-17', fields: { assignee: { accountId: 'bob', displayName: 'Bob' }, status: { name: 'Attached' },
        issuelinks: [{ type: DUP, inwardIssue: { key: 'EDR-50' } }] } } } };
    tap(b);
    await flush();
    ok('a report someone else attached meanwhile is linked as well, keeping its assignee', attaches.join() === 'EBR-17->EDR-1' && assignees.join() === '' && assignees.length === 1,
        attaches.join() + ' / ' + JSON.stringify(assignees) + ' / ' + toasts.join(' | '));

    // It duplicates this very defect already: a second link to the same defect.
    ajaxScript = { 'EBR-16': { ok: true, data: { key: 'EBR-16', fields: { assignee: null, status: { name: 'Open' } } } } };
    attaches = []; toasts = []; collapsed = []; deleted = []; renders = 0;
    rows = [row('EBR-16')];
    b = JiTA.ui._attachReportButton('EBR-16');
    await flush();
    ajaxScript = { 'EBR-16': { ok: true, data: { key: 'EBR-16', fields: { assignee: null, status: { name: 'Attached' }, issuelinks: [{ type: DUP, outwardIssue: { key: 'EDR-1' } }] } } } };
    tap(b);
    await flush();
    ok('one that duplicates this very defect already is not linked a second time', attaches.length === 0, attaches.join());
    ok('...the button and a toast say why', b.text() === 'linked' && (b.el.handlers.click || []).length === 0 && toasts.some((m) => /EBR-16 is already a duplicate of EDR-1 - not linked again/.test(m)),
        b.text() + ' / ' + toasts.join(' | '));
    ok('...and, no longer open, it leaves the list and the local copy', collapsed.join() === 'EBR-16' && deleted.join('|') === 'EBR-16' && renders === 1,
        collapsed.join() + ' / ' + deleted.join('|') + ' / ' + renders);
    ajaxScript = { 'EBR-15': { ok: true, data: { key: 'EBR-15', fields: { assignee: null, status: { name: 'Open' },
        issuelinks: [{ type: { name: 'Relates', inward: 'relates to', outward: 'relates to' }, inwardIssue: { key: 'EDR-1' } }, { type: DUP, outwardIssue: { key: 'EDR-2' } }] } } } };
    b = JiTA.ui._attachReportButton('EBR-15');
    await flush();
    tap(b);
    await flush();
    ok('...while one that only relates to it, or duplicates another defect, is linked', attaches.join() === 'EBR-15->EDR-1', attaches.join() + ' / ' + toasts.join(' | '));

    // Moved to another key: Jira no longer has it under this one.
    ajaxScript = { 'EBR-14': { ok: true, data: { key: 'EBR-14', fields: { assignee: null, status: { name: 'Open' } } } }, myself: { ok: true, data: { accountId: 'me' } } };
    attaches = []; toasts = []; collapsed = []; deleted = [];
    rows = [row('EBR-14')];
    b = JiTA.ui._attachReportButton('EBR-14');
    await flush();
    ajaxScript['EBR-14'] = { ok: true, data: { key: 'EBR-99', fields: { assignee: null, status: { name: 'Open' } } } };
    tap(b);
    await flush();
    ok('one Jira no longer has is refused, and leaves the list', attaches.length === 0 && b.text() === 'gone' && toasts.some((m) => /EBR-14 is no longer in Jira - not attached/.test(m)) &&
        collapsed.join() === 'EBR-14', b.text() + ' / ' + toasts.join(' | ') + ' / ' + collapsed.join());
    attachRes = { attached: true, linked: true };

    postAnswer = () => Promise.resolve({ data: { issues: [{ key: 'EBR-8', fields: { status: { name: 'Open' } } }] } });
    ajaxScript = { 'EBR-8': { ok: true, data: { key: 'EBR-8', fields: { assignee: null, status: { name: 'Open' } } } } };
    b = JiTA.ui._attachReportButton('EBR-8');
    await flush();
    tap(b);
    await flush();
    ok('an open report is attached as before (control)', attaches.join() === 'EBR-8->EDR-1', attaches.join());

    // ================= the shared worker hears first =================
    let inv = deferred(), resolvedAt = null;
    Object.assign(JiTA.sync, eval('({' + member('    _ebrRemoved: function (keys, fromRemote) {') + '})'));
    JiTA.sync._invalidateWorker = () => inv.promise;
    JiTA.sync._ebrRemoved(['EBR-1']).then(() => { resolvedAt = 'after'; });
    await flush();
    ok('_ebrRemoved resolves only once the shared worker has dropped its indexes', resolvedAt === null);
    inv.resolve();
    await flush();
    ok('...and then it does', resolvedAt === 'after');
    let remote = JiTA.sync._ebrRemoved(['EBR-1'], true);
    ok('...a removal heard from another tab resolves at once', remote && typeof remote.then === 'function');

    // ================= wiring =================
    const rr =member('    renderReports: function (key, background) {'), sr = member('    renderSimilarReports: function (key, background) {'), ap = member('    _appendNextReport: function (defectKey, shown) {');
    ok('a defect\'s Matching bug reports are checked once drawn', rr.indexOf('JiTA.ui._checkReportRows(function () { return !stale(); });') > rr.indexOf('$list.append(JiTA.ui._reportItem(results[i]));'));
    ok('a report\'s Similar open reports are checked once drawn', sr.indexOf('JiTA.ui._checkReportRows(function () { return JiTA.ui.currentKey === key && JiTA.ui.simReportsMode; });') > sr.indexOf('$list.append(JiTA.ui._simReportItem(results[i]));'));
    ok('a report slid in after an attach is checked too', ap.indexOf('JiTA.ui._checkReportRows(function () { return JiTA.ui.currentKey === defectKey; });') > ap.indexOf('_slideInRow('));

    console.log('\n' + (fail ? 'FAILURE: ' + fail + ' check(s) failed' : 'live status checks passed.'));
    process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(2); });
