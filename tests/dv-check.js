// dv-check.js - pins JiTA.dv (the detail view) by slicing the REAL literal out of the userscript and running
// it against stubs. Covers the query text (ORDER BY split, sort, basic filters -> JQL), the persisted state,
// mode switching, the arrow-key guard, stepping + navigation throttle, the router fallback, the page chain
// (stale responses, pagination, quiet refresh), the seek for the open issue, the cache and the host finder.
// Point JITA_SRC at another build to run it against that file.
'use strict';
const fs = require('fs');
const SRC = process.env.JITA_SRC || require('path').join(__dirname, '..', 'JiTA.user.js');
const src = fs.readFileSync(SRC, 'utf8').replace(/\r\n/g, '\n');

let pass = 0, fail = 0;
function ok(cond, name) { if (cond) { pass++; console.log('  PASS  ' + name); } else { fail++; console.log('  FAIL  ' + name); } }
function eq(a, b, name) { const good = JSON.stringify(a) === JSON.stringify(b); ok(good, name + (good ? '' : '   got ' + JSON.stringify(a) + ' want ' + JSON.stringify(b))); }
function section(t) { console.log('\n' + t); }

// ---- stubs ------------------------------------------------------------------------------------------------------
let store = {};
global.gmGet = (k, d) => (Object.prototype.hasOwnProperty.call(store, k) ? JSON.parse(JSON.stringify(store[k])) : d);
global.gmSet = (k, v) => { store[k] = JSON.parse(JSON.stringify(v)); };
global.flagOn = () => true;
global.JITA_NO_JIRA_UI = false;
global.issueItem = 'CRUMB';
global.SELECTORS = { VC_DETAILS_GROUP: 'DETAILS_GROUP', STATUS_FIELD_WRAP: 'STATUS_WRAP' };
global.GM_addStyle = () => {};
let statusText = '';   // what the status lozenge of the issue on screen reads
global.jitaStatusText = () => statusText;
// An issue's address as the script reads it: /browse/KEY, and /jira/browse/KEY as Jira writes it since December 2026.
(0, eval)(src.split('\n').filter((l) => /^var JITA_ISSUE_PATH = /.test(l))[0].replace(/^var /, 'global.'));
(0, eval)(require('./source').fn(src, 'jitaPathKey'));

let pushed = [], pops = [], assigned = [];
global.location = { pathname: '/browse/EBR-1', assign: (p) => { assigned.push(p); } };
global.history = { pushState: (s, t, p) => { pushed.push(p); location.pathname = p; } };
global.PopStateEvent = function (type, init) { this.type = type; this.state = init ? init.state : undefined; };
let confirmAnswer = false, confirmAsked = 0;
global.window = {
    dispatchEvent: (ev) => { pops.push(ev.type); return true; },
    innerWidth: 1600, innerHeight: 900,
    confirm: () => { confirmAsked++; return confirmAnswer; },
    getComputedStyle: () => ({ paddingLeft: '0px', paddingTop: '0px' })
};
global.sessionStorage = {
    _m: {},
    getItem(k) { return Object.prototype.hasOwnProperty.call(this._m, k) ? this._m[k] : null; },
    setItem(k, v) { this._m[k] = String(v); },
    removeItem(k) { delete this._m[k]; }
};
let domSel = {};   // selector -> element returned by document.querySelector
let qsaSel = {};   // selector -> function returning the array document.querySelectorAll gives
const BODY = { tag: 'BODY' }, HTML = { tag: 'HTML' };
global.document = {
    body: BODY, documentElement: HTML,
    querySelector: (sel) => (Object.prototype.hasOwnProperty.call(domSel, sel) ? domSel[sel] : null),
    querySelectorAll: (sel) => (Object.prototype.hasOwnProperty.call(qsaSel, sel) ? qsaSel[sel]() : []),
    getElementById: () => null
};
let menuOpen = false, viewerOpen = false;
global.JiTA = {
    HOST: 'https://example.invalid',
    menu: { isOpen: () => menuOpen },
    ui: { _attachmentViewerOpen: () => viewerOpen },
    worker: { usable: () => false, call: () => Promise.reject(new Error('no worker')) },   // the GM tag's side is gmtag-check.js
    gmtag: { title: (r) => 'GM ' + r }
};

// fake clock: setTimeout / clearTimeout / Date.now under test control
let now = 5000000, tid = 0, timers = [];
const realSetImmediate = setImmediate;
global.setTimeout = (fn, ms) => { const id = ++tid; timers.push({ id, at: now + (ms || 0), fn }); return id; };
global.clearTimeout = (id) => { const i = timers.findIndex((t) => t.id === id); if (i >= 0) { timers.splice(i, 1); } };
Date.now = () => now;
function advance(ms) {
    const end = now + ms;
    for (;;) {
        timers.sort((a, b) => a.at - b.at);
        const t = timers[0];
        if (!t || t.at > end) { break; }
        timers.shift(); now = t.at; t.fn();
    }
    now = end;
}
const flush = () => new Promise((r) => realSetImmediate(r));
async function settle() { for (let i = 0; i < 8; i++) { await flush(); } }

// ---- slice the real literal -------------------------------------------------------------------------------------
const s0 = src.indexOf('\nJiTA.dv = {');
if (s0 < 0) { console.log('FAIL  JiTA.dv not found in ' + SRC); process.exit(1); }
const e0 = src.indexOf('\n};\n', s0) + 3;
(0, eval)(src.slice(s0 + 1, e0));
const D = JiTA.dv;
const PRISTINE = Object.assign({}, D);

// DOM-facing pieces are exercised in the browser; here they are counted, not run.
let renders = { bar: 0, head: 0, list: 0, foot: 0, rows: 0, crumb: 0, active: 0, patch: 0, gm: 0 };
function quietDom() {
    D._renderBar = () => { renders.bar++; };
    D._renderHead = () => { renders.head++; };
    D._renderList = () => { renders.list++; };
    D._renderFoot = () => { renders.foot++; };
    D._appendRows = () => { renders.rows++; };
    D._renderCrumbNav = () => { renders.crumb++; };
    D._syncActive = () => { renders.active++; };
    D._patchList = () => { renders.patch++; };
    D._gmAsk = () => { renders.gm++; return Promise.resolve(false); };   // asking for the GM tags: counted here, run in gmtag-check.js
    D._closePop = () => {};
}
function reset() {
    Object.keys(PRISTINE).forEach((k) => { D[k] = PRISTINE[k]; });
    D._issues = []; D._index = {}; D._optCache = {}; D._state = null;
    D._touched = {}; D._touchSeq = {}; D._openTold = {}; D._following = {}; statusText = ''; document.visibilityState = 'visible';
    quietDom();
    store = {}; pushed = []; pops = []; assigned = []; timers = []; domSel = {}; qsaSel = {};
    sessionStorage._m = {}; confirmAnswer = false; confirmAsked = 0; menuOpen = false; viewerOpen = false;
    location.pathname = '/browse/EBR-1';
    renders = { bar: 0, head: 0, list: 0, foot: 0, rows: 0, crumb: 0, active: 0, patch: 0, gm: 0 };
    now += 100000;
}
function list(keys) { D._issues = keys.map((k) => ({ key: k, summary: k })); D._reindex(); }

// Scriptable _post: every call is recorded and answered later by the test.
let posts = [];
function scriptPost() {
    posts = [];
    D._post = (path, body) => new Promise((resolve, reject) => { posts.push({ path, body, resolve, reject }); });
}
const jqlPosts = () => posts.filter((p) => p.path === '/rest/api/3/search/jql');
const countPosts = () => posts.filter((p) => p.path === '/rest/api/3/search/approximate-count');
const issues = (keys) => keys.map((k) => ({ key: k, fields: { summary: 'S ' + k } }));

(async function main() {
    // ---- 1. query text ------------------------------------------------------------------------------------------
    section('1. query text');
    reset();
    eq(D._q('a"b\\c'), '"a\\"b\\\\c"', 'a JQL literal escapes quotes and backslashes');
    eq(D._splitOrder('project = EBR ORDER BY created DESC'), { where: 'project = EBR', order: 'created DESC' }, 'ORDER BY splits off');
    eq(D._splitOrder('project = EBR order  by key'), { where: 'project = EBR', order: 'key' }, 'lower case and double space still split');
    eq(D._splitOrder('summary ~ "order by x" ORDER BY key'), { where: 'summary ~ "order by x"', order: 'key' }, 'an ORDER BY inside quotes is not the order clause');
    eq(D._splitOrder('summary ~ "sort order by date" ORDER BY key'), { where: 'summary ~ "sort order by date"', order: 'key' }, '...even mid-string, after a space');
    eq(D._splitOrder("summary ~ 'a \\' order by' ORDER BY rank"), { where: "summary ~ 'a \\' order by'", order: 'rank' }, 'an escaped quote does not end the string');
    eq(D._splitOrder('labels = recorder BY x'), { where: 'labels = recorder BY x', order: '' }, '"recorder" is not "order"');
    eq(D._splitOrder('(a = 1)ORDER BY x'), { where: '(a = 1)', order: 'x' }, 'ORDER BY straight after a parenthesis splits');
    eq(D._splitOrder('ORDER BY created DESC'), { where: '', order: 'created DESC' }, 'an order-only query has an empty where');
    eq(D._splitOrder('project = EBR'), { where: 'project = EBR', order: '' }, 'no ORDER BY, no order');
    eq(D._join('a = 1', 'key'), 'a = 1 ORDER BY key', 'join where + order');
    eq(D._join('', 'key'), 'ORDER BY key', 'join with no where');
    eq(D._join('a = 1', ''), 'a = 1', 'join with no order');
    eq(D._withSort('a = 1 ORDER BY created DESC, key', 'updated', 'ASC'), 'a = 1 ORDER BY updated ASC', 'a new sort replaces the whole order clause');
    eq(D._withSort('a = 1', 'key', 'DESC'), 'a = 1 ORDER BY key DESC', 'a sort is added to a query without one');

    section('2. sort label');
    eq(D._sortOf('a ORDER BY created DESC'), { field: 'created', dir: 'DESC', label: 'Created' }, 'known field, explicit direction');
    eq(D._sortOf('a ORDER BY Priority'), { field: 'priority', dir: 'ASC', label: 'Priority' }, 'field is case-insensitive, direction defaults to ASC');
    eq(D._sortOf('a ORDER BY "Story Points" desc, key'), { field: '"Story Points"', dir: 'DESC', label: 'Story Points' }, 'a quoted custom field shows unquoted, first term only');
    eq(D._sortOf('a ORDER BY cf[10001] ASC'), { field: 'cf[10001]', dir: 'ASC', label: 'cf[10001]' }, 'an unknown field shows as written');
    eq(D._sortOf('a = 1'), null, 'no order, no sort');

    section('3. basic filters -> JQL');
    eq(D._buildWhere(D._emptyBasic()), '', 'no filters, no where');
    eq(D._buildWhere({ project: [{ v: 'EBR', l: 'EVE Bug Reports' }], status: [{ v: 'Open', l: 'Open' }, { v: 'In "QA"', l: 'x' }] }),
        'project in ("EBR") AND status in ("Open", "In \\"QA\\"")', 'values are quoted, a quote inside one is escaped');
    eq(D._buildWhere({ assignee: [{ v: 'currentUser()', l: 'Current user' }, { v: 'EMPTY', l: 'Unassigned' }, { v: '5b10:abc', l: 'Kim' }] }),
        'assignee in (currentUser(), EMPTY, "5b10:abc")', 'currentUser() and EMPTY stay bare, an account id is quoted');
    eq(D._buildWhere({ type: [{ v: 'EVE Bug Report', l: 'EVE Bug Report' }], text: '  crash on "undock" ' }),
        'issuetype in ("EVE Bug Report") AND text ~ "crash on \\"undock\\""', 'type and text search, text trimmed and escaped');
    ok(D._basicEmpty(D._emptyBasic()) && D._basicEmpty({ text: '   ' }) && !D._basicEmpty({ status: [{ v: 'Open' }] }), 'basicEmpty tells empty from set');

    // ---- 4. persisted state --------------------------------------------------------------------------------------
    section('4. persisted state');
    reset();
    let st = D._load();
    const BACKLOG = 'project = EBR AND issuetype = "EVE Bug Report" AND status = Open AND assignee in (currentUser(), EMPTY) AND labels not in ("Vanguard", "Launcher") AND component not in (Launcher)';
    eq(D.DEFAULT_JQL, BACKLOG, 'the default query is the bug hunters\' backlog filter');
    eq([st.mode, st.jql], ['jql', BACKLOG + ' ORDER BY created DESC'], 'first run starts on the backlog query, newest first');
    eq(st.basic, D._emptyBasic(), 'first run has empty basic filters');
    reset();
    store[D.STATE_KEY] = { mode: 'weird', jql: 'a = 1', basic: { text: 5, project: 'x' } };
    st = D._load();
    eq([st.mode, st.basic.text, st.basic.project, st.basic.status], ['jql', '', [], []], 'a damaged stored state is repaired, not trusted');
    reset();
    store[D.STATE_KEY] = { jql: 42 };
    eq(D._load().jql, BACKLOG + ' ORDER BY created DESC', 'a state without a string query falls back to the default');

    // ---- 5. mode switching ----------------------------------------------------------------------------------------
    section('5. Basic / JQL switching');
    let runs = 0;
    reset(); D._run = () => { runs++; }; runs = 0;
    store[D.STATE_KEY] = { mode: 'basic', jql: 'status in ("Open") ORDER BY key', basic: { text: '', project: [], assignee: [], type: [], status: [{ v: 'Open', l: 'Open' }] } };
    D._setMode('jql');
    eq([D._load().mode, D._load().jql], ['jql', 'status in ("Open") ORDER BY key'], 'to JQL: the box shows the query the basic filters built');
    D._setMode('basic');
    eq([D._load().mode, confirmAsked, runs], ['basic', 0, 0], 'back to Basic on an untouched query: no question, no re-run');
    reset(); D._run = () => { runs++; }; runs = 0;
    store[D.STATE_KEY] = { mode: 'jql', jql: 'project = EBR AND labels not in (x) ORDER BY key DESC', basic: { text: '', project: [], assignee: [], type: [], status: [{ v: 'Open', l: 'Open' }] } };
    D._setMode('basic');
    eq([D._load().mode, D._load().jql, confirmAsked, runs], ['basic', 'project = EBR AND labels not in (x) ORDER BY key DESC', 0, 0], 'free JQL -> Basic: no question, the query is untouched, nothing re-runs');
    eq([D._load().scope && D._load().scope.where, D._load().basic], ['project = EBR AND labels not in (x)', D._emptyBasic()], '...it becomes the scope, and the stale basic filters go');
    reset(); D._run = () => { runs++; }; runs = 0;
    store[D.STATE_KEY] = { mode: 'jql', jql: 'ORDER BY key', basic: { text: 'x', project: [{ v: 'EBR', l: 'EBR' }], assignee: [], type: [], status: [] }, scope: { where: 'x = 1', name: 'Old', id: '4' } };
    D._setMode('basic');
    eq([D._load().mode, confirmAsked, D._load().basic, D._load().scope], ['basic', 0, D._emptyBasic(), null], 'an empty JQL goes to Basic with no question, no stale filters and no stale scope');

    section('6. edits');
    reset(); D._run = () => { runs++; }; runs = 0;
    store[D.STATE_KEY] = { mode: 'basic', jql: 'status in ("Open") ORDER BY key DESC', basic: { text: '', project: [], assignee: [], type: [], status: [{ v: 'Open', l: 'Open' }] }, filterName: 'Mine' };
    D._toggleBasic('project', { v: 'EBR', l: 'EVE Bug Reports' }, true);
    eq(D._load().jql, 'project in ("EBR") AND status in ("Open") ORDER BY key DESC', 'ticking a project rebuilds the query and keeps the order');
    eq(D._load().filterName, '', 'editing drops the starred-filter name');
    ok(runs === 0, 'the query waits for the debounce...');
    D._toggleBasic('status', { v: 'Open', l: 'Open' }, false);
    advance(D.RUN_DEBOUNCE_MS);
    eq(runs, 1, '...and two quick ticks run it once');
    eq(D._load().jql, 'project in ("EBR") ORDER BY key DESC', 'unticking removes the value');
    const barsBefore = renders.bar;
    D._setText('  undock  ', false);
    eq([D._load().basic.text, runs, renders.bar - barsBefore], ['undock', 2, 0], 'text search runs WITHOUT re-rendering the bar under the typing');
    D._setText('undock', true);
    eq(runs, 3, 'Enter on unchanged text refreshes');
    D._setSort('updated', 'DESC');
    eq(D._load().jql, 'project in ("EBR") AND text ~ "undock" ORDER BY updated DESC', 'the sort menu rewrites only the order');
    D._setJql('  key = EBR-9  ');
    eq([D._load().jql, runs], ['key = EBR-9', 5], 'JQL is trimmed and run');
    D._useFilter({ id: '1', name: 'Backlog', jql: 'project = EDR ' });
    eq([D._load().mode, D._load().jql, D._load().filterName, D._load().scope.where], ['basic', 'project = EDR', 'Backlog', 'project = EDR'], 'a starred filter keeps the mode, remembers its name, and in Basic becomes the scope');
    ok(store[D.STATE_KEY] && store[D.STATE_KEY].jql === 'project = EDR', 'every edit is persisted');

    // ---- 7. arrow-key guard --------------------------------------------------------------------------------------
    section('7. arrow keys only when nothing else owns them');
    reset();
    const el = (tag, roles, ce) => ({ nodeType: 1, tagName: tag, isContentEditable: !!ce,
        closest: (sel) => ((roles || []).some((r) => sel.indexOf('[role="' + r + '"]') !== -1) ? {} : null) });
    ok(D._keysFree(el('DIV')), 'a plain element: free');
    ok(D._keysFree(el('BODY')), 'the page body: free');
    ok(D._keysFree(el('A', [])), 'one of our own cards: free');
    ok(!D._keysFree(el('INPUT')), 'an input: not ours');
    ok(!D._keysFree(el('TEXTAREA')), 'a textarea: not ours');
    ok(!D._keysFree(el('SELECT')), 'a select: not ours');
    ok(!D._keysFree(el('DIV', [], true)), 'the comment editor (contenteditable): not ours');
    ok(!D._keysFree(el('DIV', ['menu'])), 'inside a menu: not ours');
    ok(!D._keysFree(el('DIV', ['listbox'])), 'inside a list box: not ours');
    ok(!D._keysFree(el('DIV', ['grid'])), 'inside a grid: not ours');
    ok(!D._keysFree(el('DIV', ['tablist'])), 'inside a tab list: not ours');
    domSel['[role="dialog"][aria-modal="true"]'] = {};
    ok(!D._keysFree(el('DIV')), 'a Jira modal is open: not ours');
    delete domSel['[role="dialog"][aria-modal="true"]'];
    menuOpen = true; ok(!D._keysFree(el('DIV')), 'a JiTA overlay is open: not ours'); menuOpen = false;
    viewerOpen = true; ok(!D._keysFree(el('DIV')), 'the attachment viewer is open: not ours'); viewerOpen = false;
    let stepped = [];
    D._step = (d) => { stepped.push(d); };
    D._mounted = true;
    const key = (k, extra) => Object.assign({ key: k, target: el('DIV'), defaultPrevented: false, prevented: 0, preventDefault() { this.prevented++; } }, extra || {});
    let ev = key('ArrowDown'); D._onKey(ev);
    eq([stepped, ev.prevented], [[1], 1], 'Down steps forward and stops the page scrolling');
    ev = key('ArrowUp'); D._onKey(ev);
    eq(stepped, [1, -1], 'Up steps back');
    [key('ArrowDown', { shiftKey: true }), key('ArrowDown', { ctrlKey: true }), key('ArrowDown', { altKey: true }), key('ArrowDown', { defaultPrevented: true }),
        key('ArrowLeft'), key('j')].forEach((e) => D._onKey(e));
    eq(stepped, [1, -1], 'modifiers, a key Jira already handled, and other keys are left alone');
    D._pop = {}; D._onKey(key('ArrowDown')); D._pop = null;
    store[D.STATE_KEY] = null; D._state = null; D._load().collapsed = true; D._onKey(key('ArrowDown')); D._load().collapsed = false;
    D._mounted = false; D._onKey(key('ArrowDown')); D._mounted = true;
    eq(stepped, [1, -1], 'not while a popover is open, the list is hidden, or the view is not mounted');

    // ---- 8. stepping and navigation --------------------------------------------------------------------------------
    section('8. stepping and the navigation throttle');
    reset();
    list(['EBR-1', 'EBR-2', 'EBR-3', 'EBR-4', 'EBR-5']);
    D._activeKey = 'EBR-1'; D._lastLoc = 'EBR-1';
    D._step(1);
    eq([D._activeKey, pushed, pops], ['EBR-2', ['/browse/EBR-2'], ['popstate']], 'one Down: highlight, push the URL, tell the router');
    advance(D.STEP_MS + 1);
    eq(pushed.length, 1, 'a single press navigates exactly once');
    advance(D.STEP_MS * 3);
    pushed = []; pops = [];
    D._step(1); advance(40); D._step(1); advance(40); D._step(1); advance(40); D._step(1);
    eq(D._activeKey, 'EBR-5', 'held key: the highlight moves on every repeat');
    eq(pushed, ['/browse/EBR-3'], 'held key: only the first repeat navigates at once');
    advance(D.STEP_MS);
    eq(pushed, ['/browse/EBR-3', '/browse/EBR-5'], 'held key: one trailing navigation to where the highlight ended');
    reset();
    list(['EBR-1', 'EBR-2']);
    D._activeKey = 'EBR-1';
    D._step(-1);
    eq([D._activeKey, pushed], ['EBR-1', []], 'Up on the first issue does nothing');
    D._activeKey = 'EDR-9';
    D._step(-1);
    eq([D._activeKey, pushed], ['EBR-1', []], 'the open issue is not in the list: a key starts at the top (already there, no load)');
    advance(D.STEP_MS + 1);
    location.pathname = '/browse/EDR-9'; D._lastNav = 0;
    D._activeKey = 'EDR-9';
    D._step(1);
    eq([D._activeKey, pushed], ['EBR-1', ['/browse/EBR-1']], 'not in the list, Down: the first issue');
    reset();
    list(['EBR-1', 'EBR-2']);
    D._activeKey = 'EBR-2'; D._more = false;
    D._step(1);
    eq(pushed, [], 'Down on the last issue of a finished list does nothing');
    D._more = true;
    D._page = () => { list(['EBR-1', 'EBR-2', 'EBR-3']); D._more = false; return Promise.resolve(); };
    D._step(1);
    await settle();
    eq([D._activeKey, pushed], ['EBR-3', ['/browse/EBR-3']], 'Down past the loaded end loads the next page, then moves');
    reset();
    list(['EBR-1', 'EBR-2']);
    D._activeKey = 'EBR-1'; D._stepTimer = 7;
    D._select('EBR-2', 'click');
    eq([D._stepTimer, pushed], [null, ['/browse/EBR-2']], 'a click navigates at once and cancels a pending key step');

    section('9. the router fallback');
    reset();
    domSel.CRUMB = { textContent: 'EBR-1' };
    D._nav('EBR-2');
    eq([pushed, assigned], [['/browse/EBR-2'], []], 'a switch pushes and waits');
    domSel.CRUMB.textContent = 'EBR-2';
    advance(D.NAV_FALLBACK_MS);
    eq([assigned, sessionStorage.getItem(D.SPA_FAIL_KEY)], [[], null], 'the breadcrumb reached the new key: no reload, nothing counted');
    reset();
    domSel.CRUMB = { textContent: 'EBR-1' };
    D._nav('EBR-2');
    advance(4000);
    domSel.CRUMB.textContent = 'EBR-2';
    advance(2000);
    eq([assigned, D._spaFails(), timers.length], [[], 0, 0], 'an issue that takes 6 s to open: the issue before is waited out, no page load, nothing counted');
    reset();
    domSel.CRUMB = { textContent: 'EBR-1' };
    D._nav('EBR-2');
    advance(D.NAV_FALLBACK_MS - 1000);
    eq(assigned, [], 'the issue before may stay on screen up to NAV_FALLBACK_MS: Jira keeps it there until the new one has loaded');
    advance(1000);
    eq([assigned, D._spaFails()], [['/browse/EBR-2'], 1], '...and one still there then: the router ignored it, an ordinary page load, counted');
    const navMs = /\nvar JITA_NAV_MS = (\d+);/.exec(src);
    eq([D.NAV_FALLBACK_MS, D.NAV_STEP_MS], [navMs ? +navMs[1] : 'JITA_NAV_MS not found', 1000], 'the issue before is given as long as jitaOpenIssue gives it (JITA_NAV_MS), looked at every second');
    reset();
    domSel.CRUMB = { textContent: 'EBR-1' };
    D._nav('EBR-2');
    domSel.CRUMB = null;
    advance(D.NAV_FALLBACK_MS);
    eq([assigned, D._spaFails()], [[], 0], 'no breadcrumb at the deadline: the issue is still loading, so no page load, nothing counted');
    domSel.CRUMB = { textContent: 'EBR-2' };
    advance(1000);
    eq([assigned, D._spaFails(), timers.length], [[], 0, 0], '...and once it shows, the switch worked');
    reset();
    domSel.CRUMB = { textContent: 'EBR-1' };
    D._nav('EBR-2');
    domSel.CRUMB = null;
    advance(D.NAV_GIVEUP_MS - 1000);
    eq(assigned, [], 'a slow issue is waited for, up to NAV_GIVEUP_MS');
    advance(1000);
    eq([assigned, D._spaFails()], [['/browse/EBR-2'], 1], '...and one that never shows is loaded as a page, counted');
    reset();
    domSel.CRUMB = { textContent: 'EBR-1' };
    D._nav('EBR-2');
    domSel.CRUMB = { textContent: 'EO-9' };
    advance(D.NAV_FALLBACK_MS);
    eq([assigned, D._spaFails()], [[], 0], 'another key than the one left (a moved issue shows its new one): the switch worked');
    reset();
    domSel.CRUMB = { textContent: 'EBR-1' };
    D._nav('EBR-2');
    D._nav('EBR-1');   // Down, then Up before EBR-2 showed: Jira still shows EBR-1, the issue switched from
    advance(D.NAV_FALLBACK_MS);
    eq([pushed, assigned, D._spaFails(), timers.length], [['/browse/EBR-2', '/browse/EBR-1'], [], 0, 0],
        'back on the issue still on screen before the first switch showed: the switch worked, no page load, nothing counted');
    reset();
    domSel.CRUMB = { textContent: 'EBR-1' };
    D._nav('EBR-2');
    domSel.CRUMB = null;   // EBR-2 is loading
    D._nav('EBR-3');
    domSel.CRUMB = { textContent: 'EBR-2' };   // ...and shows, though the address asks for EBR-3 now
    advance(D.NAV_FALLBACK_MS);
    eq([assigned, D._spaFails()], [['/browse/EBR-3'], 1], 'an earlier switch that shows late is not this one: still on it at the deadline, a page load, counted');
    reset();
    domSel.CRUMB = { textContent: 'EBR-1' };
    D._nav('EBR-2');
    domSel.CRUMB = null;
    D._nav('EBR-3');
    domSel.CRUMB = { textContent: 'EBR-2' };
    advance(3000);
    domSel.CRUMB.textContent = 'EBR-3';
    advance(1000);
    eq([assigned, D._spaFails(), timers.length], [[], 0, 0], '...and once this one shows, the switch worked');
    reset();
    domSel.CRUMB = { textContent: 'EBR-1' };
    D._nav('EBR-2');
    domSel.CRUMB = null;
    D._nav('EBR-3');
    domSel.CRUMB = { textContent: 'EO-9' };
    advance(D.NAV_FALLBACK_MS);
    eq([assigned, D._spaFails()], [[], 0], '...a moved issue after a skeleton shows its new key: the switch worked');
    reset();
    domSel.CRUMB = { textContent: 'EBR-1' };
    D._nav('EBR-2');
    location.pathname = '/browse/EBR-7';
    advance(D.NAV_FALLBACK_MS);
    eq(assigned, [], 'the user moved on before the deadline: nothing to rescue');
    reset();
    D._setSpaFails(D.SPA_FAIL_MAX);
    D._nav('EBR-2');
    eq([pushed, assigned], [[], ['/browse/EBR-2']], 'after SPA_FAIL_MAX fallbacks in a row the tab goes straight to page loads');
    reset();
    D._setSpaFails(D.SPA_FAIL_MAX);
    advance(D.SPA_FAIL_TTL_MS);
    domSel.CRUMB = { textContent: 'EBR-1' };
    D._nav('EBR-2');
    eq([pushed, assigned], [['/browse/EBR-2'], []], '...but not for good: SPA_FAIL_TTL_MS later the tab tries again');
    reset();
    sessionStorage.setItem(D.SPA_FAIL_KEY, String(D.SPA_FAIL_MAX));
    domSel.CRUMB = { textContent: 'EBR-1' };
    D._nav('EBR-2');
    eq([pushed, assigned], [['/browse/EBR-2'], []], 'a count kept by an older build (a bare number) is forgotten');
    reset();
    D._setSpaFails(1);
    domSel.CRUMB = { textContent: 'EBR-1' };
    D._nav('EBR-2');
    domSel.CRUMB.textContent = 'EBR-2';
    advance(D.NAV_FALLBACK_MS);
    eq(sessionStorage.getItem(D.SPA_FAIL_KEY), null, 'a switch that works clears the count');
    reset();
    D._nav('EBR-1');
    eq([pushed, pops], [[], []], 'navigating to the issue already open does nothing');

    section('10. following the URL');
    reset();
    let seeks = 0;
    D._seek = () => { seeks++; };
    location.pathname = '/browse/EBR-4';
    D._syncFromLocation();
    eq([D._activeKey, seeks], ['EBR-4', 1], 'a URL change from outside (Back, a linked issue) moves the highlight and looks for it');
    D._syncFromLocation();
    eq(seeks, 1, 'the same URL twice is one reaction');
    D._activeKey = 'EBR-6'; D._stepTimer = 3;
    location.pathname = '/browse/EBR-5';
    D._syncFromLocation();
    eq(D._activeKey, 'EBR-6', 'while an arrow key is held the highlight leads the URL and is not pulled back');
    reset();
    D._seek = () => { seeks++; }; seeks = 0;
    D._nav('EBR-3');
    D._syncFromLocation();
    eq(seeks, 0, 'our own navigation is not mistaken for an outside one');
    ok(D._locKey() === 'EBR-3', 'the key is read from /browse/<KEY>');
    location.pathname = '/browse/ebr-12/';
    ok(D._locKey() === 'EBR-12', 'lower case and a trailing slash still read as the key');
    location.pathname = '/jira/your-work';
    ok(D._locKey() === null, 'off /browse/ there is no key (and ensure() unmounts)');
    location.pathname = '/jira/browse/EBR-74878';
    ok(D._locKey() === 'EBR-74878', 'the key is read from /jira/browse/<KEY> too, the address Jira writes since December 2026');
    location.pathname = '/jira/browse/ebr-12/';
    ok(D._locKey() === 'EBR-12', '...lower case and a trailing slash as well');
    location.pathname = '/jira/software/projects/EBR/boards/1';
    ok(D._locKey() === null, 'a board under /jira is no issue');
    location.pathname = '/jira/browse/EBR';
    ok(D._locKey() === null, 'nor is /jira/browse/ with no issue number after it');
    location.pathname = '/jira/your-work';

    // ---- 11. the page chain ----------------------------------------------------------------------------------------
    section('11. the page chain');
    reset(); scriptPost();
    store[D.STATE_KEY] = { mode: 'jql', jql: 'project = EBR ORDER BY created DESC' };
    D._run(false);
    eq([jqlPosts().length, countPosts().length], [1, 1], 'a run asks for page one and the count');
    eq(jqlPosts()[0].body, { jql: 'project = EBR ORDER BY created DESC', fields: D.FIELDS, maxResults: D.PAGE_SIZE }, 'page one carries the query, no token');
    eq(countPosts()[0].body, { jql: 'project = EBR' }, 'the count is asked without the order');
    D._page(D._gen);
    eq(jqlPosts().length, 1, 'asking again while a page is in flight does not send a second request');
    eq(renders.gm, 0, 'nothing is asked about GM tickets before the list is there');
    jqlPosts()[0].resolve({ issues: issues(['EBR-1', 'EBR-2']), nextPageToken: 'T2' });
    countPosts()[0].resolve({ count: 4 });
    await settle();
    eq([D._issues.map((i) => i.key), D._more, D._total], [['EBR-1', 'EBR-2'], true, 4], 'page one lands, more to come, total known');
    eq(renders.gm, 1, '...and the list asks which of its reports read like GM tickets');
    ok(store[D.CACHE_KEY] && store[D.CACHE_KEY].jql === 'project = EBR ORDER BY created DESC' && store[D.CACHE_KEY].issues.length === 2, 'the first pages are cached for the next page load');
    D._page(D._gen);
    eq(jqlPosts()[1].body.nextPageToken, 'T2', 'the next page sends the token');
    jqlPosts()[1].resolve({ issues: issues(['EBR-2', 'EBR-3']) });
    await settle();
    eq([D._issues.map((i) => i.key), D._more], [['EBR-1', 'EBR-2', 'EBR-3'], false], 'a duplicate across pages is dropped; no token = the end');
    eq(renders.gm, 2, '...asked again with every page that lands');
    D._page(D._gen);
    eq(jqlPosts().length, 2, 'past the end nothing more is asked');

    reset(); scriptPost();
    store[D.STATE_KEY] = { mode: 'jql', jql: 'project = EBR' };
    D._run(false);
    const firstGen = jqlPosts()[0];
    D._load().jql = 'project = EDR';
    D._run(false);
    firstGen.resolve({ issues: issues(['EBR-1']) });
    await settle();
    eq(D._issues.length, 0, 'a late answer to a replaced query is thrown away');
    eq(renders.gm, 0, '...and asks nothing');
    jqlPosts()[1].resolve({ issues: issues(['EDR-1']) });
    await settle();
    eq(D._issues.map((i) => i.key), ['EDR-1'], 'the current query lands');

    reset(); scriptPost();
    store[D.STATE_KEY] = { mode: 'jql', jql: 'project = EBR' };
    list(['OLD-1', 'OLD-2']);
    D._run(true);
    eq(D._issues.map((i) => i.key), ['OLD-1', 'OLD-2'], 'a quiet refresh keeps the rows on screen while it loads');
    jqlPosts()[0].resolve({ issues: issues(['EBR-9']) });
    await settle();
    eq(D._issues.map((i) => i.key), ['EBR-9'], '...and replaces them when page one arrives');

    reset(); scriptPost();
    store[D.STATE_KEY] = { mode: 'jql', jql: 'project = EBR' };
    D._run(false);
    jqlPosts()[0].reject(new Error('Field "projct" does not exist.'));
    countPosts()[0].reject(new Error('x'));
    await settle();
    eq([D._issues.length, D._error], [0, 'Field "projct" does not exist.'], 'a bad query shows Jira\'s own message');

    reset(); scriptPost();
    store[D.STATE_KEY] = { mode: 'basic', jql: 'ORDER BY created DESC' };
    D._run(false);
    ok(posts.length === 0 && /Pick a filter/.test(D._error), 'no filters: no request (Jira refuses unbounded queries), a hint instead');

    section('12. finding the open issue deeper in the list');
    reset(); scriptPost(); D._mounted = true;
    store[D.STATE_KEY] = { mode: 'jql', jql: 'project = EBR ORDER BY key' };
    D._activeKey = 'EBR-77';
    D._run(false);
    jqlPosts()[0].resolve({ issues: issues(['EBR-1', 'EBR-2']), nextPageToken: 'T2' });
    await settle();
    eq(countPosts().map((p) => p.body.jql), ['project = EBR', '(project = EBR) AND key = "EBR-77"'], 'not loaded yet: Jira is asked once whether the query holds it');
    countPosts()[1].resolve({ count: 0 });
    await settle();
    eq(jqlPosts().length, 1, 'the query does not hold it: no paging');
    D._seek();
    eq(countPosts().length, 2, 'and it is not asked again for this query');

    reset(); scriptPost(); D._mounted = true;
    store[D.STATE_KEY] = { mode: 'jql', jql: 'project = EBR ORDER BY key' };
    D._activeKey = 'EBR-5';
    D._run(false);
    jqlPosts()[0].resolve({ issues: issues(['EBR-1', 'EBR-2']), nextPageToken: 'T2' });
    await settle();
    countPosts()[1].resolve({ count: 1 });
    await settle();
    eq(jqlPosts().length, 2, 'the query holds it: the next page is loaded');
    jqlPosts()[1].resolve({ issues: issues(['EBR-3', 'EBR-4']), nextPageToken: 'T3' });
    await settle();
    eq(jqlPosts().length, 3, '...and the next, until it turns up');
    jqlPosts()[2].resolve({ issues: issues(['EBR-5', 'EBR-6']), nextPageToken: 'T4' });
    await settle();
    eq([jqlPosts().length, D._index['EBR-5']], [3, 4], 'found: paging stops there, even with more pages left');

    reset(); scriptPost(); D._mounted = true;
    D.FIND_MAX = 4;
    store[D.STATE_KEY] = { mode: 'jql', jql: 'project = EBR ORDER BY key' };
    D._activeKey = 'EBR-99';
    D._run(false);
    jqlPosts()[0].resolve({ issues: issues(['EBR-1', 'EBR-2']), nextPageToken: 'T2' });
    await settle();
    countPosts()[1].resolve({ count: 1 });
    await settle();
    jqlPosts()[1].resolve({ issues: issues(['EBR-3', 'EBR-4']), nextPageToken: 'T3' });
    await settle();
    eq(jqlPosts().length, 2, 'the search stops at FIND_MAX loaded issues');

    reset(); scriptPost(); D._mounted = true;
    store[D.STATE_KEY] = { mode: 'jql', jql: 'project = EBR ORDER BY key' };
    D._activeKey = 'EBR-5';
    D._run(false);
    jqlPosts()[0].resolve({ issues: issues(['EBR-1']), nextPageToken: 'T2' });
    await settle();
    D._activeKey = 'EBR-1';   // the user moved on before the answer came back
    countPosts()[1].resolve({ count: 1 });
    await settle();
    eq(jqlPosts().length, 1, 'the user moved to another issue meanwhile: the search is dropped');

    // A page that fails mid-search (Jira down, the session expired) used to be asked for again at once, and again,
    // for as long as it kept failing (v3.38.7).
    reset(); scriptPost(); D._mounted = true;
    store[D.STATE_KEY] = { mode: 'jql', jql: 'project = EBR ORDER BY key' };
    D._activeKey = 'EBR-9';
    D._run(false);
    jqlPosts()[0].resolve({ issues: issues(['EBR-1', 'EBR-2']), nextPageToken: 'T2' });
    await settle();
    countPosts()[1].resolve({ count: 1 });
    await settle();
    jqlPosts()[1].reject(new Error('HTTP 401'));
    await settle();
    eq(jqlPosts().length, 2, 'a page that fails mid-search is not asked for again in a loop');

    reset(); scriptPost(); D._mounted = true;
    store[D.STATE_KEY] = { mode: 'jql', jql: 'project = EBR ORDER BY key' };
    D._activeKey = 'EBR-9';
    D._run(false);
    jqlPosts()[0].resolve({ issues: issues(['EBR-1', 'EBR-2']), nextPageToken: 'T2' });
    await settle();
    countPosts()[1].resolve({ count: 1 });
    await settle();
    D._mounted = false;   // the user left the issue view while page two was on its way
    jqlPosts()[1].resolve({ issues: issues(['EBR-3', 'EBR-4']), nextPageToken: 'T3' });
    await settle();
    eq(jqlPosts().length, 2, 'once the list is gone, the search pages no further');

    // ---- 13. cache, mapping, errors --------------------------------------------------------------------------------
    section('13. cache, mapping and errors');
    reset();
    const c = { jql: 'a', at: now, total: 3, issues: [{ key: 'EBR-1' }] };
    ok(D._cacheOk(c, 'a'), 'a fresh cache of the same query is used');
    ok(!D._cacheOk(c, 'b'), 'another query\'s cache is not');
    ok(!D._cacheOk(Object.assign({}, c, { at: now - D.CACHE_MAX_MS - 1 }), 'a'), 'a stale cache is not');
    ok(!D._cacheOk(Object.assign({}, c, { issues: [] }), 'a') && !D._cacheOk(null, 'a'), 'an empty or missing cache is not');
    eq(D._map({ key: 'EBR-1', fields: { summary: 'S', issuetype: { name: 'EVE Bug Report', iconUrl: 'i' }, assignee: { displayName: 'Kim', avatarUrls: { '24x24': 'a24', '32x32': 'a32' } } } }),
        { key: 'EBR-1', summary: 'S', type: 'EVE Bug Report', icon: 'i', who: 'Kim', avatar: 'a24', status: '', done: false }, 'an issue maps to a card');
    eq(D._map({ key: 'EBR-2', fields: {} }), { key: 'EBR-2', summary: '', type: '', icon: '', who: '', avatar: '', status: '', done: false }, 'an unassigned, bare issue maps without errors');
    // Closed issues: told by the status category, shown by the key struck through.
    ok(D.FIELDS.indexOf('status') >= 0, 'the list asks Jira for the status');
    const stOf = (name, cat) => D._map({ key: 'EBR-3', fields: { status: { name: name, statusCategory: cat ? { key: cat } : undefined } } });
    eq([stOf('Closed', 'done').status, stOf('Closed', 'done').done], ['Closed', true], 'a closed issue keeps its status name and counts as done');
    eq([stOf('Attached', 'done').done, stOf('Open', 'new').done, stOf('In Progress', 'indeterminate').done], [true, false, false], '...by the status category: Attached is done too, Open and In Progress are not');
    eq(stOf('Closed', null).done, false, 'a status with no category is not taken for closed');
    {
        const mkEl = (tag) => ({ tagName: String(tag).toUpperCase(), className: '', textContent: '', title: '', children: [], attrs: {},
            appendChild(c) { this.children.push(c); return c; }, setAttribute(k, v) { this.attrs[k] = String(v); }, set innerHTML(v) { this._html = v; } });
        const had = document.createElement;
        document.createElement = mkEl;
        const cardOf = (it) => { const a = PRISTINE._card(it); return { cls: a.className, key: a.children[1].children.filter((n) => n.className === 'jdv-key')[0] }; };
        const open = cardOf({ key: 'EBR-4', summary: 'S', status: 'Open', done: false }), shut = cardOf({ key: 'EBR-5', summary: 'S', status: 'Closed', done: true });
        eq([open.cls, shut.cls], ['jdv-card', 'jdv-card done'], 'a closed issue has its card marked, an open one not');
        eq([open.key.textContent, shut.key.title, open.key.title], ['EBR-4', 'Closed', 'Open'], 'the key names its status on hover');
        eq(cardOf({ key: 'EBR-6', summary: 'S' }).cls, 'jdv-card', 'a card from a list cached before this version (no status) is drawn as open');
        ok(/a\.jdv-card\.done \.jdv-key \{[^}]*line-through/.test(src), 'the key of a closed issue is struck through, the title left alone');
        if (had) { document.createElement = had; } else { delete document.createElement; }
    }
    eq(D._errText({ status: 400, responseJSON: { errorMessages: ['Bad JQL.'], errors: { jql: 'Near "x".' } } }), 'Bad JQL. Near "x".', 'Jira\'s own error messages are shown');
    ok(/logged in/.test(D._errText({ status: 401 })), 'a 401 says to check the login');
    eq(D._errText({ status: 502 }), 'Jira did not answer (HTTP 502).', 'anything else names the status');
    eq(D._uniq([{ name: 'Open' }, { name: 'open' }, { name: 'Closed', icon: 'x' }, {}]).map((o) => o.v), ['Closed', 'Open'], 'types / statuses are deduplicated by name and sorted');

    // ---- 14. the host --------------------------------------------------------------------------------------------
    section('14. the element that gets padded');
    reset();
    function node(name, rect, parent) {
        const n = { name, rect, parentElement: parent || null, kids: [], isConnected: true, attrs: {},
            getBoundingClientRect() { return this.rect; },
            contains(o) { for (let x = o; x; x = x.parentElement) { if (x === this) { return true; } } return false; },
            removeAttribute(k) { delete this.attrs[k]; }, setAttribute(k, v) { this.attrs[k] = v; },
            style: { props: {}, setProperty(k, v) { this.props[k] = v; }, removeProperty(k) { delete this.props[k]; } } };
        return n;
    }
    const R = (l, t, w) => ({ left: l, top: t, width: w, right: l + w, bottom: t + 800, height: 800 });
    const page = node('page', R(0, 0, 1600), BODY);
    const main = node('main', R(240, 48, 1360), page);
    const wrap = node('wrap', R(240, 48, 1360), main);
    const layout = node('layout', R(240, 48, 1360), wrap);
    const left = node('left', R(240, 48, 900), layout);
    const crumb = node('crumb', R(260, 60, 80), left);
    const right = node('right', R(1140, 48, 460), layout);
    const slot = node('slot', R(1150, 60, 440), right);
    domSel.CRUMB = crumb;
    domSel['[data-vc="issue-view-context-items-details-panel-slot"]'] = slot;
    let host = D._findHost();
    eq(host && host.name, 'main', 'the lowest box holding breadcrumb and Details, widened to its same-box wrappers - not the page');
    D._host = host;
    layout.rect = R(540, 96, 1060); wrap.rect = R(540, 96, 1060);   // what our own padding does to the inner boxes
    eq(D._findHost().name, 'main', 'once chosen it is kept, so our own padding cannot make it move');
    host.isConnected = false;
    host.attrs['data-jita-dv-host'] = '1';
    const main2 = node('main2', R(240, 48, 1360), page);
    layout.parentElement = main2; layout.rect = R(240, 48, 1360);
    eq([D._findHost().name, host.attrs['data-jita-dv-host']], ['main2', undefined], 'Jira replaced it: the new one is found and the old one released');
    reset();
    domSel.CRUMB = crumb;
    eq(D._findHost(), null, 'no Details panel yet: nothing to pad (the next tick retries)');


    // ---- 15. a first-time issue loading (Jira swaps the layout for a skeleton) ----------------------------
    section('15. placement while a first-time issue loads');
    reset();
    const styleStub = () => ({ props: {}, cssText: '', setProperty(k, v) { this.props[k] = v; }, removeProperty(k) { delete this.props[k]; } });
    HTML.style = styleStub(); HTML.clientHeight = 900;
    const els = { 'jdv-bar': { style: styleStub(), hidden: false }, 'jdv-col': { style: styleStub(), hidden: false }, 'jdv-rail': { style: styleStub(), hidden: true } };
    const realGetById = document.getElementById;
    document.getElementById = (id) => els[id] || null;
    const box = (l, t, w, h) => ({ left: l, top: t, width: w, height: h, right: l + w, bottom: t + h });
    const hostEl = { isConnected: true, rect: box(240, 48, 1360, 800), getBoundingClientRect() { return this.rect; } };
    D._mounted = true; D._host = hostEl;
    D._place();
    eq([els['jdv-bar'].style.cssText, D._geo], ['left:240px;top:48px;width:1360px;height:48px;', { left: 240, top: 48, width: 1360 }], 'a usable host box places the bar and records the geometry');
    const placedBar = els['jdv-bar'].style.cssText, placedCol = els['jdv-col'].style.cssText;
    hostEl.isConnected = false; hostEl.rect = box(0, 0, 0, 0); D._placed = '';
    D._place();
    eq([els['jdv-bar'].style.cssText, els['jdv-col'].style.cssText, D._geo.left], [placedBar, placedCol, 240], 'a host Jira swapped out (empty box) moves nothing - the list stays where it was');
    hostEl.isConnected = true; hostEl.rect = box(240, 48, 0, 800); D._placed = '';
    D._place();
    eq(els['jdv-bar'].style.cssText, placedBar, 'a connected host with no width (hidden mid-render) moves nothing either');

    reset();
    let probe = null;
    const mk = (rect, parent, ours) => ({ rect, parentElement: parent || null, getBoundingClientRect() { return this.rect; }, closest: (sel) => (ours && /#jdv-/.test(sel) ? {} : null) });
    const skel = mk(box(240, 48, 1360, 800), BODY);
    const inner = mk(box(600, 140, 400, 20), mk(box(512, 100, 900, 600), skel));
    document.elementFromPoint = (x, y) => { probe = [x, y]; return inner; };
    D._geo = { left: 240, top: 48, width: 1360 };
    ok(D._standIn() === skel, 'the element now filling the old box (the skeleton container) stands in for the host');
    eq(probe, [240 + D._colW() + (1360 - D._colW()) / 2, 48 + D.BAR_H + 40], 'the probe point is inside the host area, clear of our own bar and list');
    skel.rect = box(300, 48, 1300, 800);
    ok(D._standIn() === null, 'nothing with the same box: no stand-in, the list just stays put');
    skel.rect = box(240, 48, 1360, 800);
    document.elementFromPoint = () => mk(box(0, 0, 10, 10), skel, true);
    ok(D._standIn() === null, 'a probe that lands on our own chrome is not mistaken for Jira\'s layout');
    D._geo = null;
    ok(D._standIn() === null, 'with no earlier good geometry there is nothing to match against');
    delete document.elementFromPoint;

    reset();
    let adopted = null, standCalls = 0, mounts = 0;
    D._findHost = () => null;
    D._standIn = () => { standCalls++; return skel; };
    D._adopt = (h) => { adopted = h; };
    D._place = () => {}; D._syncFromLocation = () => {};
    D._mount = () => { mounts++; D._mounted = true; };
    D._mounted = true;
    D.ensure();
    ok(adopted === skel, 'mounted and the breadcrumb is gone (loading): ensure() pads the stand-in');
    D._mounted = false; adopted = null; standCalls = 0;
    D.ensure();
    eq([adopted, standCalls, mounts], [null, 0, 0], 'not mounted yet: no stand-in - the first mount waits for the real issue view');
    document.getElementById = realGetById;

    // ---- 16. stacking level --------------------------------------------------------------------------------
    section('16. the list stacks at the host\'s level, not above Jira\'s menus');
    reset();
    const csOf = new Map();
    const realCs = window.getComputedStyle;
    window.getComputedStyle = (n) => Object.assign({ zIndex: 'auto', position: 'static', display: 'block', paddingLeft: '0px', paddingTop: '0px' }, csOf.get(n) || {});
    const zn = (parent, cs) => { const n = { parentElement: parent }; if (cs) { csOf.set(n, cs); } return n; };
    let root = zn(BODY, { position: 'relative', zIndex: '1' });
    let mainEl = zn(root, { position: 'relative' });
    let hostZ = zn(mainEl);
    eq(D._rootZ(hostZ), 1, 'the outermost ancestor with an explicit z-index sets the level');
    eq(D._rootZ(zn(zn(BODY))), 0, 'no explicit z-index anywhere: level 0');
    const outer = zn(BODY, { position: 'relative', zIndex: '2' });
    eq(D._rootZ(zn(zn(outer, { position: 'absolute', zIndex: '50' }))), 2, 'a high z-index nested inside a lower context does not lift the level');
    const flexParent = zn(BODY, { display: 'flex' });
    eq(D._rootZ(zn(zn(flexParent, { zIndex: '5' }))), 5, 'a z-index on a static flex item counts (it forms a stacking context)');
    eq(D._rootZ(zn(zn(zn(BODY), { zIndex: '7' }))), 0, 'a z-index on a static block element does nothing and is ignored');
    eq(D._rootZ(zn(zn(BODY, { position: 'relative', zIndex: '-1' }))), 0, 'a negative level is floored at 0');
    HTML.style = styleStub();
    const adoptHost = { parentElement: root, style: styleStub(), setAttribute() {} };
    D._adopt(adoptHost);
    eq(HTML.style.props['--jdv-z'], '1', 'adopting a host publishes its level as --jdv-z');
    window.getComputedStyle = realCs;


    // ---- 17. where previous / next go ---------------------------------------------------------------------
    section('17. prev / next sit in the breadcrumb row, not under the key');
    {
    reset();
    const cn = (left, parent) => ({ parentElement: parent || null, getBoundingClientRect() { return { left: left, top: 0, width: 10, height: 10 }; } });
    const pg = cn(0, BODY);
    const crumbRow = cn(600, pg);                // "Spaces / EVE Bug Reports / Add parent / [icon] EBR-69744"
    const keyWrap = cn(1105, crumbRow);            // the key's own wrapper: icon + key, stacked vertically in Jira
    const keyLink = cn(1128, keyWrap);             // the current-issue anchor
    let slot = D._crumbSlot(keyLink);
    ok(slot && slot.row === crumbRow, 'the row is the first container reaching well left of the key');
    ok(slot && slot.after === keyWrap, '...and the buttons go after the key\'s whole item, not inside it');
    ok(!(slot && slot.row === keyWrap), 'the key\'s own wrapper (only its icon to the left) is never taken for the row');
    eq(D._crumbSlot(cn(1128, cn(1105, cn(1100, BODY)))), null, 'no container reaches left of the key: no buttons rather than buttons somewhere odd');
    }

    // ---- 18. Jira's own filter links load into the list ---------------------------------------------------
    section('18. a filter clicked in Jira\'s sidebar loads into the list');
    {
    location.origin = 'https://example.invalid';
    location.href = 'https://example.invalid/browse/EBR-1';
    const FL = (h) => D._filterLink(h);
    eq(FL('/issues/?filter=10404'), { id: '10404' }, 'a saved filter link gives its id');
    eq(FL('/issues/?filter=-1'), { id: '-1' }, 'a system (default) filter keeps its negative id');
    eq(FL('/issues/?jql=project%20%3D%20EBR'), { jql: 'project = EBR' }, 'a raw query link gives its JQL, decoded');
    eq(FL('/issues/?filter=10404&jql=status%3DOpen'), { jql: 'status=Open' }, 'an edited filter (id + jql) runs what the link shows, not the saved query');
    eq(FL('https://elsewhere.invalid/issues/?filter=1'), null, 'another site\'s link is never taken');
    eq(FL('/browse/EBR-9?filter=1'), null, 'an issue link is never taken, whatever its query says');
    eq(FL('/jira/browse/EBR-9?filter=1'), null, '...nor one in the address Jira writes now');
    eq(FL('/jira/filters'), null, '"View all filters" (no query) keeps going to Jira');
    eq(FL('/issues/'), null, '"Search work items" (no query) keeps going to Jira');
    eq(FL('/issues/?filter=abc'), null, 'a non-numeric filter id is not a filter');
    eq(FL('/issues/?jql=%20%20'), null, 'an empty jql is not a query');

    // clicks
    const anchor = (href, text, extra) => Object.assign({
        nodeType: 1, href: 'https://example.invalid' + href, target: '', textContent: text || '', ours: false,
        closest(sel) { return sel === 'a[href]' ? this : (this.ours ? this : null); }
    }, extra || {});
    const click = (target, extra) => {
        const ev = Object.assign({ target, button: 0, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false,
            defaultPrevented: false, prevented: 0, stopped: 0,
            preventDefault() { this.prevented++; this.defaultPrevented = true; }, stopPropagation() { this.stopped++; } }, extra || {});
        D._onLinkClick(ev);
        return ev;
    };
    let opened = [];
    const spyOpen = () => { opened = []; D._openLink = (link, name, href) => { opened.push({ link, name, href }); return Promise.resolve(); }; };

    reset(); spyOpen(); D._mounted = false; store[D.TAKE_KEY] = false;
    let ev = click(anchor('/issues/?filter=10404', 'BH - Schogol - Worklist'));
    ok(!ev.prevented && !opened.length, 'no detail view on screen and the option off: Jira\'s link works as ever');

    reset(); spyOpen(); D._mounted = true;
    ev = click(anchor('/issues/?filter=10404', '  BH -  Schogol\n - Worklist '));
    ok(ev.prevented === 1 && ev.stopped === 1, 'with the detail view up, a sidebar filter click is taken before Jira sees it');
    eq(opened.length && opened[0].link, { id: '10404' }, '...and handed on as that filter');
    eq(opened.length && opened[0].name, 'BH - Schogol - Worklist', '...named by its visible text, whitespace tidied');
    eq(opened.length && opened[0].href, 'https://example.invalid/issues/?filter=10404', '...with its href kept for the fallback');

    [['ctrlKey', 'Ctrl'], ['metaKey', 'Cmd'], ['shiftKey', 'Shift'], ['altKey', 'Alt']].forEach(([k, label]) => {
        reset(); spyOpen(); D._mounted = true;
        const e2 = click(anchor('/issues/?filter=10404', 'x'), { [k]: true });
        ok(!e2.prevented && !opened.length, label + '-click keeps its browser meaning (new tab / window)');
    });
    reset(); spyOpen(); D._mounted = true;
    ev = click(anchor('/issues/?filter=10404', 'x'), { button: 1 });
    ok(!ev.prevented && !opened.length, 'a non-left button is left alone');
    reset(); spyOpen(); D._mounted = true;
    ev = click(anchor('/issues/?filter=10404', 'x'), { defaultPrevented: true });
    ok(!ev.prevented && !opened.length, 'a click something else already handled is left alone');
    reset(); spyOpen(); D._mounted = true;
    ev = click(anchor('/issues/?filter=10404', 'x', { target: '_blank' }));
    ok(!ev.prevented && !opened.length, 'a link that opens its own tab is left alone');
    reset(); spyOpen(); D._mounted = true;
    ev = click(anchor('/issues/?filter=10404', 'x', { ours: true }));
    ok(!ev.prevented && !opened.length, 'a link inside our own bar / list / popovers is not re-handled here');
    reset(); spyOpen(); D._mounted = true;
    ev = click(anchor('/browse/EBR-5', 'EBR-5'));
    ok(!ev.prevented && !opened.length, 'an ordinary issue link is not taken');
    reset(); spyOpen(); D._mounted = true;
    ev = click(anchor('/issues/?filter=-4', 'All work items'));
    ok(!ev.prevented && !opened.length, '"All work items" (unbounded, which the search API refuses) still goes to Jira\'s navigator');
    reset(); spyOpen(); D._mounted = true;
    ev = click(anchor('/issues/?filter=-99', 'Mystery'));
    ok(!ev.prevented && !opened.length, 'a system filter we have no JQL for is left to Jira');
    reset(); spyOpen(); D._mounted = true;
    ev = click(anchor('/issues/?filter=-1', 'My open work items'));
    ok(ev.prevented === 1 && opened.length === 1, 'a known default filter is taken');
    reset(); spyOpen(); D._mounted = true;
    const a1 = anchor('/issues/?filter=10404', 'Nested');
    const span = { nodeType: 1, closest: (sel) => (sel === 'a[href]' ? a1 : null) };
    ev = click(span);
    ok(ev.prevented === 1 && opened.length === 1, 'a click on the label inside the link counts');
    reset(); spyOpen(); D._mounted = true;
    ev = click({ nodeType: 3, parentElement: span });
    ok(ev.prevented === 1 && opened.length === 1, '...and so does one reported on a text node');

    // resolving what was clicked
    let used = [];
    // With the view on screen, as a sidebar click is taken there: the spy loads no list, which off it would fall back to Jira's page.
    const spyUse = () => { used = []; D._mounted = true; D._useFilter = (f) => { used.push(f); }; };
    const scriptGet = () => { const gets = []; D._get = (path) => new Promise((resolve, reject) => { gets.push({ path, resolve, reject }); }); return gets; };

    reset(); spyUse();
    await D._openLink({ id: '-1' }, 'whatever the link said', 'https://example.invalid/issues/?filter=-1');
    eq(used, [{ jql: D.SYSTEM_FILTERS['-1'][1], name: 'My open work items', id: '-1' }], 'a default filter runs Jira\'s own JQL under its own name, with no request');
    ok(/currentUser\(\)/.test(D.SYSTEM_FILTERS['-1'][1]) && /resolution = Unresolved/.test(D.SYSTEM_FILTERS['-1'][1]), '"My open work items" is mine and unresolved');
    ok(!Object.prototype.hasOwnProperty.call(D.SYSTEM_FILTERS, '-4'), 'there is deliberately no JQL for "All work items"');
    ok(Object.keys(D.SYSTEM_FILTERS).every((k) => D._splitOrder(D.SYSTEM_FILTERS[k][1]).where), 'every default filter we do take is a bounded query');

    reset(); spyUse();
    await D._openLink({ jql: 'project = EDR' }, 'ignored', 'h');
    eq(used, [{ jql: 'project = EDR', name: '' }], 'a raw query link runs as written, unnamed');

    reset(); spyUse();
    let gets = scriptGet();
    let p = D._openLink({ id: '10404' }, 'Link text', 'https://example.invalid/issues/?filter=10404');
    eq(gets.map((g) => g.path), ['/rest/api/3/filter/10404'], 'a saved filter is read from Jira (the sidebar only knows its id)');
    gets[0].resolve({ id: '10404', name: 'BH - All open Defects', jql: 'project = EDR AND statusCategory != Done' });
    await p;
    eq(used, [{ jql: 'project = EDR AND statusCategory != Done', name: 'BH - All open Defects', id: '10404' }], '...and runs under the name Jira has for it');
    eq(assigned, [], '...without any page load');

    reset(); spyUse(); gets = scriptGet();
    p = D._openLink({ id: '555' }, 'Gone', 'https://example.invalid/issues/?filter=555');
    gets[0].reject(new Error('HTTP 404'));
    await p;
    eq(used, [], 'an unreadable filter changes nothing in the list');
    eq(assigned, ['https://example.invalid/issues/?filter=555'], '...and the click still goes where it was going: Jira\'s navigator');

    reset(); spyUse(); gets = scriptGet();
    p = D._openLink({ id: '556' }, 'Blank', 'https://example.invalid/issues/?filter=556');
    gets[0].resolve({ id: '556', name: 'No query' });
    await p;
    ok(!used.length && assigned.length === 1, 'a filter that comes back without JQL falls back the same way');

    reset(); spyUse(); gets = scriptGet();
    p = D._openLink({ id: '10404' }, 'Slow', 'https://example.invalid/issues/?filter=10404');
    await D._openLink({ id: '-2' }, '', 'h2');
    gets[0].resolve({ name: 'Slow', jql: 'project = SLOW' });
    await p;
    eq(used.map((u) => u.name), ['Reported by me'], 'a slow read never overwrites the filter clicked after it');
    reset(); spyUse(); gets = scriptGet();
    p = D._openLink({ id: '10404' }, 'Slow', 'https://example.invalid/issues/?filter=10404');
    await D._openLink({ jql: 'key = EBR-1' }, '', 'h2');
    gets[0].reject(new Error('HTTP 500'));
    await p;
    eq(assigned, [], '...and a stale failed read does not navigate away from the newer one');

    reset(); spyUse();
    store[D.STATE_KEY] = { mode: 'basic', jql: 'project = EBR ORDER BY created DESC', basic: null, filterName: '', collapsed: true };
    D._state = null;
    await D._openLink({ id: '-6' }, '', 'h');
    ok(D._load().collapsed === false, 'a collapsed list opens up when a filter is picked for it');

    // end to end through the real _useFilter
    reset(); scriptPost(); gets = scriptGet();
    p = D._openLink({ id: '10404' }, '', 'h');
    gets[0].resolve({ name: 'BH - Schogol - Worklist', jql: 'assignee = currentUser() ORDER BY updated DESC' });
    await p;
    const st = D._load();
    ok(st.mode === 'jql' && st.jql === 'assignee = currentUser() ORDER BY updated DESC', 'the list switches to that filter\'s JQL');
    eq(st.filterName, 'BH - Schogol - Worklist', '...the list is known by its name');
    eq(store[D.STATE_KEY] && store[D.STATE_KEY].jql, 'assignee = currentUser() ORDER BY updated DESC', '...it is remembered for the next /browse/ page');
    ok(jqlPosts().length === 1 && jqlPosts()[0].body.jql === 'assignee = currentUser() ORDER BY updated DESC', '...and the list is fetched for it');
    ok(/window\.addEventListener\('click', D\._onLinkClick, true\)/.test(src), 'the click hook sits on the window, in the capture phase (ahead of Jira\'s router)');
    }


    // ---- 19. the sidebar entry the list came from is highlighted -------------------------------------------
    section('19. the sidebar entry the list came from gets Jira\'s highlight');
    {
    location.origin = 'https://example.invalid';
    location.href = 'https://example.invalid/browse/EBR-1';
    const attrs = () => ({
        _a: {},
        hasAttribute(k) { return Object.prototype.hasOwnProperty.call(this._a, k); },
        setAttribute(k, v) { this._a[k] = String(v); },
        removeAttribute(k) { delete this._a[k]; }
    });
    const row = () => { const r = attrs(); r._a['data-selected'] = 'false'; return r; };   // Jira's menu-item container
    const link = (href, parent, ours) => Object.assign(attrs(), {
        href: 'https://example.invalid' + href, parentElement: parent || null,
        closest() { return ours ? this : null; }
    });
    let all = [];
    const sidebar = () => {
        const rStar = row(), rDef = row(), rOther = row(), bare = attrs();
        const links = [
            link('/issues/?filter=10404', rStar),              // Starred: BH - Schogol - Worklist
            link('/issues/?filter=-1', rDef),                  // Default filters: My open work items
            link('/issues/?filter=20000', rOther),             // some other filter
            link('/issues/?filter=10404&jql=status%3DOpen', row()),   // an edited query is not "that filter"
            link('/issues/?filter=10404', row(), true)         // a link inside our own UI
        ];
        const plain = link('/issues/?filter=10404', bare);     // an anchor with no Jira row around it
        links.push(plain);
        all = links.concat(links.map((a) => a.parentElement)).concat([bare]);
        qsaSel['a[href*="filter="]'] = () => links;
        qsaSel['[data-jita-dv-current]'] = () => all.filter((e) => e && e.hasAttribute && e.hasAttribute('data-jita-dv-current'));
        return { rStar, rDef, rOther, links, plain, bare };
    };
    const lit = () => all.filter((e) => e && e.hasAttribute && e.hasAttribute('data-jita-dv-current'));

    reset(); scriptPost();
    let sb = sidebar();
    D._mounted = true;
    D._useFilter({ id: 10404, name: 'BH - Schogol - Worklist', jql: 'assignee = currentUser()' });
    eq(D._load().filterId, '10404', 'picking a filter remembers which one it is (a numeric id from the starred list too)');
    ok(sb.rStar.hasAttribute('data-jita-dv-current'), 'its sidebar row is highlighted - the row Jira\'s own selection styles, not just the link');
    ok(!sb.links[0].hasAttribute('data-jita-dv-current'), '...the anchor inside it is left alone');
    ok(sb.bare.hasAttribute('data-jita-dv-current') === false && sb.plain.hasAttribute('data-jita-dv-current'), 'an anchor with no Jira row around it is highlighted itself');
    ok(!sb.rDef.hasAttribute('data-jita-dv-current') && !sb.rOther.hasAttribute('data-jita-dv-current'), 'no other filter lights up');
    ok(!sb.links[3].parentElement.hasAttribute('data-jita-dv-current'), 'a link carrying an edited query does not count as that filter');
    ok(!sb.links[4].parentElement.hasAttribute('data-jita-dv-current'), 'a link inside our own UI is never marked');

    D._useFilter({ id: '-1', name: 'My open work items', jql: 'assignee = currentUser() AND resolution = Unresolved' });
    ok(sb.rDef.hasAttribute('data-jita-dv-current') && !sb.rStar.hasAttribute('data-jita-dv-current'), 'switching filters moves the highlight');
    D._markSidebar(); D._markSidebar();
    eq(lit().length, 1, 'marking again changes nothing (one row lit, however often the observer ticks)');

    D._setSort('updated', 'DESC');
    D._markSidebar();
    ok(sb.rDef.hasAttribute('data-jita-dv-current'), 'sorting a filter\'s list keeps it that filter');

    D._setJql('project = EBR ORDER BY created DESC');
    eq(D._load().filterId, '', 'typing a query by hand drops the filter id');
    D._markSidebar();
    eq(lit().length, 0, '...and with it the highlight');

    reset(); scriptPost(); sb = sidebar(); D._mounted = true;
    D._useFilter({ id: '10404', name: 'W', jql: 'x = 1' });
    D._setMode('basic');
    D._toggleBasic('project', { v: 'EBR', l: 'EBR' }, true);
    D._markSidebar();
    ok(D._load().filterId === '10404' && sb.rStar.hasAttribute('data-jita-dv-current'), 'a basic filter narrowing the filter keeps it lit - the list is still inside it');
    reset(); scriptPost(); sb = sidebar(); D._mounted = true;
    D._useFilter({ id: '10404', name: 'W', jql: 'x = 1' });
    D._setMode('basic');
    D._setText('crash', true);
    eq(D._load().filterId, '10404', 'so does searching within it');
    D._dropScope();
    D._markSidebar();
    ok(D._load().filterId === '' && lit().length === 0, 'dropping the scope drops it: the search now runs over all work');
    reset(); scriptPost(); sb = sidebar(); D._mounted = true;
    D._useFilter({ jql: 'project = EDR', name: '' });
    eq(lit().length, 0, 'a raw query link (no id) highlights nothing');

    reset(); scriptPost(); sb = sidebar(); D._mounted = true;
    D._useFilter({ id: '10404', name: 'W', jql: 'x = 1' });
    const st2 = D._load(); st2.collapsed = true;
    D._markSidebar();
    eq(lit().length, 0, 'a collapsed list lights nothing (no list on screen to belong to)');
    st2.collapsed = false;
    D._markSidebar();
    ok(sb.rStar.hasAttribute('data-jita-dv-current'), '...and relights when it opens again');

    reset(); scriptPost(); sb = sidebar(); D._mounted = true;
    D._useFilter({ id: '10404', name: 'W', jql: 'x = 1' });
    if (!HTML.style) { HTML.style = { props: {}, setProperty(k, v) { this.props[k] = v; }, removeProperty(k) { delete this.props[k]; } }; }
    D.unmount();
    eq(lit().length, 0, 'leaving /browse/ (unmount) clears the highlight');

    reset();
    store[D.STATE_KEY] = { mode: 'jql', jql: 'x = 1', basic: null, filterName: 'Old pick', collapsed: false };
    D._state = null;
    eq(D._load().filterId, '', 'a state saved before this version loads with no id (nothing lit until a filter is picked again)');
    }

    // ---- 20. picking a filter opens the first issue of its list ---------------------------------------------------
    section('20. picking a filter opens the first issue of its list');
    {
    const pick = (jql, id) => D._useFilter({ jql: jql || 'project = EDR ORDER BY created DESC', name: 'F', id: id || '1' });

    reset(); scriptPost(); D._mounted = true;
    pick();
    eq(pushed, [], 'nothing moves before the list is there');
    jqlPosts()[0].resolve({ issues: issues(['EDR-5', 'EDR-6']) });
    await settle();
    eq([pushed, D._activeKey], [['/browse/EDR-5'], 'EDR-5'], 'page one lands: its first issue opens and is highlighted');

    reset(); scriptPost(); D._mounted = true;
    pick('project = EBR');
    jqlPosts()[0].resolve({ issues: issues(['EBR-1', 'EBR-2']) });
    await settle();
    eq([pushed, D._activeKey], [[], 'EBR-1'], 'the first issue is the one already open: highlighted, no reload');

    reset(); scriptPost(); D._mounted = true;
    pick();
    jqlPosts()[0].resolve({ issues: [] });
    await settle();
    eq(pushed, [], 'an empty filter leaves the open issue where it is');

    reset(); scriptPost(); D._mounted = true;
    pick();
    location.pathname = '/browse/EBR-7';   // the user followed a link before the list came back
    jqlPosts()[0].resolve({ issues: issues(['EDR-5']) });
    await settle();
    eq(pushed, [], 'someone who moved on before page one landed is not pulled back');

    reset(); scriptPost(); D._mounted = true;
    pick();
    D._mounted = false;
    jqlPosts()[0].resolve({ issues: issues(['EDR-5']) });
    await settle();
    eq(pushed, [], 'nothing opens once the detail view is gone');

    reset(); scriptPost(); D._mounted = true;
    pick();
    D._setJql('project = EBR ORDER BY key');   // typed over the pick before its answer came
    jqlPosts()[0].resolve({ issues: issues(['EDR-5']) });
    jqlPosts()[1].resolve({ issues: issues(['EBR-3']) });
    await settle();
    eq(pushed, [], 'a query typed before page one lands is the user\'s own: no jump for it');

    reset(); scriptPost(); D._mounted = true;
    D._load().jql = 'project = EBR ORDER BY key';
    D._setJql('project = EDR ORDER BY key');
    jqlPosts()[0].resolve({ issues: issues(['EDR-5']) });
    await settle();
    eq(pushed, [], 'running hand-typed JQL keeps the open issue');
    D._setSort('created', 'DESC');
    jqlPosts()[1].resolve({ issues: issues(['EDR-9']) });
    await settle();
    eq(pushed, [], 'so does re-sorting');
    D._run(true);
    jqlPosts()[2].resolve({ issues: issues(['EDR-8']) });
    await settle();
    eq(pushed, [], 'and so does Refresh');

    reset(); scriptPost(); D._mounted = true;
    pick('project = EBR');
    jqlPosts()[0].resolve({ issues: issues(['EBR-1', 'EBR-2']), nextPageToken: 'T2' });
    await settle();
    D._select('EBR-2', 'key');   // walking down while the list is still paging in
    D._page(D._gen);
    jqlPosts()[1].resolve({ issues: issues(['EBR-3']) });
    await settle();
    eq(D._activeKey, 'EBR-2', 'later pages never snap the highlight back to the top');

    reset(); scriptPost(); D._mounted = true;
    await D._openLink({ id: '-1' }, '', 'h');
    jqlPosts()[0].resolve({ issues: issues(['EBR-40']) });
    await settle();
    eq(pushed, ['/browse/EBR-40'], 'a filter clicked in Jira\'s sidebar opens its first issue too');

    // A saved filter is read before its list: a list click made meanwhile is the user's own move.
    reset(); scriptPost(); D._mounted = true;
    const get20 = D._get, reads20 = [];
    D._get = () => new Promise((resolve, reject) => { reads20.push({ resolve, reject }); });
    const p20 = D._openLink({ id: '10404' }, '', 'h');
    location.pathname = '/browse/EBR-7';   // picked from the list while the filter is read
    reads20[0].resolve({ name: 'Slow', jql: 'project = EDR ORDER BY created DESC' });
    await p20;
    jqlPosts()[0].resolve({ issues: issues(['EDR-5']) });
    await settle();
    eq(pushed, [], 'someone who moved on while a saved filter was read is not sent to its first issue');
    D._get = get20;

    // A collapse in this tab, after another tab picked a filter: the other tab's pick stays the remembered list.
    reset();
    D._load();   // this tab's list, read at load
    store[D.STATE_KEY] = { mode: 'jql', jql: 'project = MINE ORDER BY created DESC', basic: null, scope: null, filterName: 'Mine', filterId: '7', collapsed: false };
    const mine = D._load().jql;
    D._toggleCollapse();
    eq([store[D.STATE_KEY].jql, store[D.STATE_KEY].filterName, store[D.STATE_KEY].collapsed], ['project = MINE ORDER BY created DESC', 'Mine', true],
        'a collapse writes the collapse alone, not this tab\'s older list over a filter picked in another tab');
    eq([D._load().jql, D._load().collapsed], [mine, true], '...while this tab keeps its own list, collapsed');
    store[D.STATE_KEY] = null;
    D._toggleCollapse();
    ok(store[D.STATE_KEY] && store[D.STATE_KEY].jql === mine && store[D.STATE_KEY].collapsed === false, '...and with nothing stored yet it stores this tab\'s state (control)');
    }

    // ---- 21. "Open filters in the detail view": filter clicks taken on every Jira page ------------------------------
    section('21. with the option on, a filter click on any Jira page opens its first issue in the detail view');
    {
    location.origin = 'https://example.invalid';
    location.href = 'https://example.invalid/issues/?filter=10323';
    const anchor = (href, text) => ({
        nodeType: 1, href: 'https://example.invalid' + href, target: '', textContent: text || '',
        closest(sel) { return sel === 'a[href]' ? this : null; }
    });
    const click = (target, extra) => {
        const ev = Object.assign({ target, button: 0, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false,
            defaultPrevented: false, prevented: 0, stopped: 0,
            preventDefault() { this.prevented++; this.defaultPrevented = true; }, stopPropagation() { this.stopped++; } }, extra || {});
        D._onLinkClick(ev);
        return ev;
    };
    let toasts = [];
    JiTA.ui.toast = (m) => { toasts.push(m); };
    const offPage = (v) => { reset(); scriptPost(); location.pathname = '/issues/'; toasts = []; if (v !== undefined) { store[D.TAKE_KEY] = v; } };
    const HREF = 'https://example.invalid/issues/?filter=-1';

    offPage();
    ok(D._takeAll(), 'the option is on by default');
    ok(D._takeOn(), '...and the switch in Settings reads it the same way');

    offPage(false);
    ok(!D._takeAll(), 'switched off, it reads as off');
    let ev = click(anchor('/issues/?filter=-1', 'My open work items'));
    ok(!ev.prevented && !jqlPosts().length, 'off: a filter click away from an issue page stays with Jira');

    offPage(true);
    ok(D._takeAll(), 'switched on, it reads as on');
    D._activeKey = 'EBR-1';   // left over from the last issue page this tab showed
    ev = click(anchor('/issues/?filter=-1', 'My open work items'));
    ok(ev.prevented === 1 && ev.stopped === 1, 'on: the click is taken before Jira sees it, with no detail view on screen');
    eq(D._load().jql, D.SYSTEM_FILTERS['-1'][1], '...the filter becomes the list query');
    eq(pushed, [], '...but nothing opens before page one is in');
    jqlPosts()[0].resolve({ issues: issues(['EBR-50', 'EBR-51']), nextPageToken: 'T2' });
    await settle();
    eq([pushed, D._activeKey], [['/browse/EBR-50'], 'EBR-50'], 'page one lands: its first issue opens and is highlighted');
    eq(assigned, [], '...without a page load');
    ok(D._runJql === D._load().jql && D._issues.length === 2, '...the list is in memory for the detail view to mount with');
    ok(store[D.CACHE_KEY] && store[D.CACHE_KEY].issues.length === 2, '...and cached, should the router fall back to a page load');
    eq(countPosts().length, 1, 'the issue open before is not searched for in the new list');

    ['ctrlKey', 'shiftKey', 'metaKey'].forEach((k) => {
        offPage(true);
        const e2 = click(anchor('/issues/?filter=-1', 'x'), { [k]: true });
        ok(!e2.prevented, k + ' keeps its browser meaning with the option on too');
    });
    offPage(true);
    global.flagOn = () => false;
    ev = click(anchor('/issues/?filter=-1', 'x'));
    global.flagOn = () => true;
    ok(!ev.prevented, 'with the detail view itself switched off, the option does nothing');
    offPage(true);
    ev = click(anchor('/issues/?filter=-4', 'All work items'));
    ok(!ev.prevented, '"All work items" still goes to the Jira search page');
    offPage(true);
    ev = click(anchor('/jira/filters', 'View all filters'));
    ok(!ev.prevented, 'a link with no query is left alone');

    offPage(true);
    D._openLink({ id: '-1' }, '', HREF);
    jqlPosts()[0].resolve({ issues: [] });
    await settle();
    eq([pushed, assigned], [[], [HREF]], 'an empty filter has no issue to open: it goes to the Jira search page');

    offPage(true);
    D._openLink({ id: '-1' }, '', HREF);
    jqlPosts()[0].reject(new Error('HTTP 500'));
    await settle();
    eq([pushed, assigned], [[], [HREF]], 'so does one whose list fails to load');

    offPage(true);
    const gets = [];
    D._get = (path) => new Promise((resolve, reject) => { gets.push({ path, resolve, reject }); });
    D._openLink({ id: '10323' }, 'BH Filter List', 'https://example.invalid/issues/?filter=10323');
    gets[0].resolve({ id: '10323', name: 'BH Filter List', jql: 'project = EBR ORDER BY created DESC' });
    await settle();
    jqlPosts()[0].resolve({ issues: issues(['EBR-69750']) });
    await settle();
    eq(pushed, ['/browse/EBR-69750'], 'a saved filter is read, then its first issue opens');
    eq([D._load().filterName, D._load().filterId], ['BH Filter List', '10323'], '...under its own name, and lit in the sidebar once mounted');

    offPage(true);
    D._openLink({ id: '-1' }, '', HREF);
    D._openLink({ id: '-2' }, '', 'https://example.invalid/issues/?filter=-2');
    jqlPosts()[0].resolve({ issues: issues(['EBR-1']) });
    await settle();
    eq([pushed, assigned], [[], []], 'two clicks in a row: the earlier one, answered first, neither opens nor falls back');
    jqlPosts()[1].resolve({ issues: issues(['EBR-2']) });
    await settle();
    eq(pushed, ['/browse/EBR-2'], '...only the later one opens');

    offPage(true);
    D._openLink({ id: '-1' }, '', HREF);
    location.pathname = '/browse/EBR-9';   // the user opened an issue themselves meanwhile
    jqlPosts()[0].resolve({ issues: issues(['EBR-1']) });
    await settle();
    eq([pushed, assigned], [[], []], 'someone who reached an issue on their own is left there');

    // An issue page the view never mounted on: Jira's page for a deleted issue, or one this user cannot see.
    offPage(true);
    location.pathname = '/browse/BAD-1';
    D._openLink({ id: '-1' }, '', HREF);
    jqlPosts()[0].resolve({ issues: issues(['EBR-60']) });
    await settle();
    eq([pushed, assigned], [['/browse/EBR-60'], []], 'a click on an issue page the view never mounted on opens the filter\'s first issue');
    offPage(true);
    location.pathname = '/browse/BAD-1';
    D._openLink({ id: '-1' }, '', HREF);
    jqlPosts()[0].resolve({ issues: [] });
    await settle();
    eq([pushed, assigned], [[], [HREF]], '...an empty filter from there goes to the Jira search page');
    offPage(true);
    location.pathname = '/browse/BAD-1';
    D._openLink({ id: '-1' }, '', HREF);
    location.pathname = '/browse/EBR-9';
    jqlPosts()[0].resolve({ issues: issues(['EBR-1']) });
    await settle();
    eq([pushed, assigned], [[], []], '...and someone who went to another issue meanwhile is left there');
    offPage(true);
    D._openLink({ id: '-1' }, '', HREF);
    location.pathname = '/jira/software/projects/EBR/boards/1';   // went to a board while page one loaded
    jqlPosts()[0].resolve({ issues: issues(['EBR-1']) });
    await settle();
    eq([pushed, assigned], [[], []], 'someone who went to a board meanwhile is left there too, not only one who reached an issue');
    offPage(true);
    const get21 = D._get, reads21 = [];
    D._get = () => new Promise((resolve, reject) => { reads21.push({ resolve, reject }); });
    D._openLink({ id: '10323' }, 'BH Filter List', 'https://example.invalid/issues/?filter=10323');
    location.pathname = '/jira/dashboards/1';   // while the saved filter is read
    reads21[0].resolve({ id: '10323', name: 'BH Filter List', jql: 'project = EBR ORDER BY created DESC' });
    await settle();
    jqlPosts()[0].resolve({ issues: issues(['EBR-1']) });
    await settle();
    eq([pushed, assigned], [[], []], '...as is one who left while the saved filter was read');
    D._get = get21;

    offPage(true);
    D._openLink({ id: '-1' }, '', HREF);
    advance(D.TAKE_TOAST_MS);
    eq(toasts.length, 1, 'a slow page one says what is happening');
    ok(toasts.length === 1 && toasts[0].indexOf('My open work items') >= 0, '...naming the filter');
    jqlPosts()[0].resolve({ issues: issues(['EBR-1']) });
    await settle();
    offPage(true);
    D._openLink({ id: '-1' }, '', HREF);
    jqlPosts()[0].resolve({ issues: issues(['EBR-1']) });
    await settle();
    advance(D.TAKE_TOAST_MS + 100);
    eq(toasts, [], 'a fast one shows nothing');

    reset(); scriptPost(); D._mounted = true; store[D.TAKE_KEY] = true;
    D._activeKey = 'EBR-1';
    D._openLink({ id: '-1' }, '', HREF);
    eq(D._activeKey, 'EBR-1', 'with the list on screen, the open issue stays highlighted while the filter loads');
    jqlPosts()[0].resolve({ issues: issues(['EBR-60']) });
    await settle();
    eq(pushed, ['/browse/EBR-60'], '...and its first issue opens exactly once');

    ok(src.indexOf('try { JiTA.dv._bindGlobal(); }') >= 0, 'the click hook is bound when the page loads, not only when the list mounts');
    }

    // ---- 22. Basic narrows a filter's query instead of replacing it ----------------------------------------------
    section('22. Basic mode searches within a filter, however complex its JQL');
    {
    const DEFECTS = 'project IN (EDR, EO, PLAT) AND issuetype = Defect';
    const ORDER = ' ORDER BY created DESC, key ASC';
    const pick = () => D._useFilter({ id: '10500', name: 'BH - All Defects', jql: DEFECTS + ORDER });
    const fresh = () => { reset(); D._run = () => { runs++; }; runs = 0; };

    fresh(); pick();
    eq([D._load().mode, runs], ['jql', 1], 'a filter picked in JQL mode loads in JQL mode');
    D._setMode('basic');
    let st = D._load();
    eq([st.mode, st.jql, runs, confirmAsked], ['basic', DEFECTS + ORDER, 1, 0], 'to Basic: no question, the query untouched, nothing re-runs');
    eq(st.scope, { where: DEFECTS, name: 'BH - All Defects', id: '10500' }, '...the filter query becomes the scope, under the filter name');
    eq([st.filterName, st.filterId, st.basic], ['BH - All Defects', '10500', D._emptyBasic()], '...still that filter, every basic filter off');
    D._setText('frigate', true);
    eq(D._load().jql, '(' + DEFECTS + ') AND text ~ "frigate"' + ORDER, 'the search box narrows the filter and keeps its order');
    eq([runs, D._load().filterName, D._load().filterId], [2, 'BH - All Defects', '10500'], '...runs, and the list is still that filter');
    D._toggleBasic('status', { v: 'Open', l: 'Open' }, true);
    eq(D._load().jql, '(' + DEFECTS + ') AND status in ("Open") AND text ~ "frigate"' + ORDER, 'a chip narrows it too, the scope bracketed once');
    const narrowed = D._load().jql;
    D._setMode('jql');
    D._setMode('basic');
    st = D._load();
    eq([st.jql, st.basic.text, st.basic.status.length, st.scope.where], [narrowed, 'frigate', 1, DEFECTS], 'to JQL and back changes nothing: the box showed exactly what Basic built');
    D._setText('', true);
    D._toggleBasic('status', { v: 'Open', l: 'Open' }, false);
    eq(D._load().jql, DEFECTS + ORDER, 'every basic filter off: the filter query exactly, again');

    fresh();
    D._useFilter({ id: '7', name: 'Either', jql: 'project = EDR OR labels = hot' });
    D._setMode('basic');
    D._setText('crash', true);
    eq(D._load().jql, '(project = EDR OR labels = hot) AND text ~ "crash" ORDER BY created DESC', 'an OR inside the scope is bracketed, so the search narrows all of it');

    fresh();
    const HARD = 'NOT (status in (Closed, Done) OR resolution is not EMPTY) AND assignee in membersOf("isd-bh") AND summary ~ "order by"';
    D._useFilter({ id: '8', name: 'Complex', jql: HARD + ' ORDER BY priority DESC' });
    D._setMode('basic');
    eq(D._load().scope.where, HARD, 'NOT, functions, nested brackets and a quoted ORDER BY all survive whole as the scope');
    D._setText('ship', true);
    eq(D._load().jql, '(' + HARD + ') AND text ~ "ship" ORDER BY priority DESC', '...and the search narrows it with the order kept');

    fresh();
    store[D.STATE_KEY] = { mode: 'jql', jql: 'assignee = currentUser() ORDER BY key', basic: { text: 'old', project: [{ v: 'EBR', l: 'EBR' }], assignee: [], type: [], status: [] } };
    D._setMode('basic');
    st = D._load();
    eq([st.scope, st.basic, st.jql, runs], [{ where: 'assignee = currentUser()', name: '', id: '' }, D._emptyBasic(), 'assignee = currentUser() ORDER BY key', 0], 'JQL typed by hand becomes an unnamed scope; the stale basic filters go, the query stays');

    fresh(); pick(); D._setMode('basic'); D._setText('frigate', true);
    D._setMode('jql');
    D._setJql(DEFECTS + ORDER);
    eq(D._load().filterId, '', 'editing the JQL by hand drops the filter id, as before');
    D._setMode('basic');
    st = D._load();
    eq([st.scope.name, st.filterName, st.filterId, st.basic.text], ['BH - All Defects', 'BH - All Defects', '10500', ''], 'the narrowing typed away in JQL: back in Basic it is the filter list again, lit');
    D._setMode('jql');
    D._setJql('project = EDR ORDER BY key');
    D._setMode('basic');
    eq([D._load().scope, D._load().filterId], [{ where: 'project = EDR', name: '', id: '' }, ''], 'a different query typed in JQL is a new, unnamed scope');

    fresh(); pick(); D._setMode('basic'); D._setText('frigate', true);
    D._dropScope();
    st = D._load();
    eq([st.scope, st.jql, st.filterName, st.filterId], [null, 'text ~ "frigate"' + ORDER, '', ''], 'the x on the pill drops the scope: the search runs over all work, no filter lit');

    fresh();
    store[D.STATE_KEY] = { mode: 'basic', jql: 'text ~ "x" ORDER BY key', basic: { text: 'x', project: [], assignee: [], type: [], status: [] } };
    pick();
    st = D._load();
    eq([st.mode, st.scope && st.scope.where, st.basic, st.jql], ['basic', DEFECTS, D._emptyBasic(), DEFECTS + ORDER], 'a filter picked in Basic stays in Basic, as the scope, with the old search cleared');

    fresh();
    store[D.STATE_KEY] = { mode: 'basic', jql: 'ORDER BY key', basic: D._emptyBasic(), filterName: 'X', filterId: '9' };
    D._setText('y', true);
    eq([D._load().filterName, D._load().filterId], ['', ''], 'with no scope the basic filters build the whole query: no filter is lit');

    fresh();
    store[D.STATE_KEY] = { mode: 'jql', jql: DEFECTS + ORDER, basic: null, filterName: 'BH - All Defects', filterId: '10500' };
    D._setMode('basic');
    eq([D._load().scope, D._load().filterId], [{ where: DEFECTS, name: 'BH - All Defects', id: '10500' }, '10500'], 'a filter picked before this version (no scope saved) still becomes a named scope, and stays lit');

    fresh(); store[D.STATE_KEY] = { mode: 'basic', jql: 'a = 1', basic: null, scope: 'junk' };
    eq(D._load().scope, null, 'a damaged scope loads as none');
    fresh(); store[D.STATE_KEY] = { mode: 'basic', jql: 'a = 1', basic: null, scope: { where: '   ' } };
    eq(D._load().scope, null, '...so does an empty one');
    fresh(); store[D.STATE_KEY] = { mode: 'basic', jql: 'a = 1', basic: null, scope: { where: ' a = 1 ', name: 5, id: '3' } };
    eq(D._load().scope, { where: 'a = 1', name: '', id: '3' }, 'a stored scope is trimmed and its fields typed');
    fresh(); store[D.STATE_KEY] = { mode: 'basic', jql: 'a = 1', basic: null };
    eq(D._load().scope, null, 'a state saved before scopes existed loads with none');

    // The bar itself, rendered for real against a few stub nodes.
    const mk = (tag) => ({ tagName: String(tag).toUpperCase(), className: '', textContent: '', title: '', hidden: false, children: [], attrs: {},
        appendChild(c) { this.children.push(c); return c; }, insertAdjacentHTML() {}, on: {}, blurred: 0,
        addEventListener(t, f) { this.on = Object.assign({}, this.on, { [t]: f }); }, blur() { this.blurred++; },
        setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return this.attrs[k] || null; }, querySelector() { return null; },
        set innerHTML(v) { this.children = []; }, get innerHTML() { return ''; } });
    const barEl = mk('div');
    const walk = (n, out) => { (n.children || []).forEach((c) => { out.push(c); walk(c, out); }); return out; };
    const byId = document.getElementById;
    document.createElement = mk;
    document.getElementById = (id) => (id === 'jdv-bar' ? barEl : null);
    fresh(); D._renderBar = PRISTINE._renderBar;
    let opened = [];
    D._openSaved = (anchor) => { opened.push(anchor); };
    const pillOf = () => walk(barEl, []).filter((n) => /^jdv-scope( |$)/.test(n.className))[0];
    const lblOf = (p) => { const l = p ? walk(p.children[0], []).filter((n) => n.className === 'jdv-lbl')[0] : null; return l ? l.textContent : null; };
    pick(); D._setMode('basic');
    let nodes = walk(barEl, []);
    let pill = pillOf();
    ok(!!pill, 'in Basic, the list\'s filter shows as a button in the bar');
    eq([pill && pill.className, lblOf(pill), pill && pill.children.length], ['jdv-scope', 'BH - All Defects', 2], '...named after its filter, with an x beside it');
    ok(!!pill && pill.children[0].title.indexOf(DEFECTS) >= 0, '...with its query on hover');
    eq(pill && pill.children[0].attrs['data-f'], 'saved', '...and it is the button the list of filters hangs under');
    eq((nodes.filter((n) => n.tagName === 'INPUT')[0] || {}).placeholder, 'Search this list', 'the search box says it searches this list');
    if (pill) { pill.children[0].onclick(); }
    eq([opened.length, opened[0] === (pill && pill.children[0]), D._load().mode], [1, true, 'basic'], 'a click on the name lists the starred filters under it, and stays in Basic');
    eq(nodes.filter((n) => n.attrs && n.attrs['data-f'] === 'saved').length, 1, 'there is one filter picker in the bar, not a second one at the right end');
    // A button clicked with the mouse gives the focus up (the page's ring stayed on the filter's name); by keyboard it keeps it.
    const btns = nodes.filter((n) => /^jdv-btn( |$)/.test(n.className));
    ok(btns.length >= 4 && btns.every((n) => n.on.click === D._unfocus), 'every button of the bar hears its clicks for the focus (' + btns.length + ')');
    if (pill) {
        const fb = pill.children[0];
        fb.on.click({ detail: 1, currentTarget: fb });
        eq(fb.blurred, 1, 'a button clicked with the mouse gives the focus up, so no ring stays on it');
        fb.on.click({ detail: 2, currentTarget: fb });
        eq(fb.blurred, 2, '...a double click too');
        fb.on.click({ detail: 0, currentTarget: fb });
        eq(fb.blurred, 2, '...one pressed by keyboard (a click with no count) keeps it');
    }
    ok(src.indexOf("'.jdv-btn:focus { outline: none; }'") >= 0, 'the page\'s own ring around a focused button is off');
    ok(/'\.jdv-btn:focus-visible \{ outline: 2px solid var\(--ds-border-focused, #388BFF\); outline-offset: -2px; \}'/.test(src), '...the keyboard\'s is drawn inside the button\'s edge');
    ok(!nodes.some((n) => n.className === 'jdv-gap'), '...and nothing pushed to the right end');
    if (pill) { pill.children[1].onclick(); }
    nodes = walk(barEl, []);
    pill = pillOf();
    eq([pill && pill.className, lblOf(pill), pill && pill.children.length], ['jdv-scope solo', 'Saved filters', 1], 'the x drops the filter: the button reads "Saved filters", with no x');
    eq(pill && pill.children[0].attrs['data-f'], 'saved', '...and still opens the list of filters');
    opened = [];
    if (pill) { pill.children[0].onclick(); }
    eq(opened.length, 1, '...on a click');
    eq((nodes.filter((n) => n.tagName === 'INPUT')[0] || {}).placeholder, 'Search work', '...and the search box searches all work again');
    fresh(); D._renderBar = PRISTINE._renderBar;
    store[D.STATE_KEY] = { mode: 'jql', jql: 'assignee = currentUser() ORDER BY key', basic: null };
    D._setMode('basic');
    eq(lblOf(pillOf()), 'JQL query', 'a query typed by hand is named "JQL query"');
    pick();
    D._setMode('jql');
    nodes = walk(barEl, []);
    ok(!pillOf(), 'JQL mode shows no filter button: the query is in the box');
    ok(!nodes.some((n) => n.attrs && n.attrs['data-f'] === 'saved'), '...and no filter picker at the right end either');
    ok(nodes.some((n) => n.tagName === 'TEXTAREA') && nodes.some((n) => n.className === 'jdv-btn jdv-primary'), '...just the query box and Search');
    document.getElementById = byId; delete document.createElement;

    // The list of starred filters: the one the list shows is lit by its id, also while Basic narrows it.
    const popEl = mk('div');
    const lit = async (state, favs) => {
        fresh(); store[D.STATE_KEY] = state;
        document.createElement = mk;
        D._togglePop = () => false; D._popover = () => { D._pop = popEl; return popEl; };
        D._get = () => Promise.resolve(favs);
        PRISTINE._openSaved({});
        await settle();
        delete document.createElement;
        return popEl.children.filter((n) => /^jdv-item/.test(n.className)).map((n) => n.textContent + (/ on$/.test(n.className) ? '*' : ''));
    };
    const FAVS = [{ id: 10500, name: 'BH - All Defects', jql: DEFECTS + ORDER }, { id: 10501, name: 'Another', jql: 'project = EO' }];
    eq(await lit({ mode: 'basic', jql: '(' + DEFECTS + ') AND text ~ "frigate"' + ORDER, basic: { text: 'frigate', project: [], assignee: [], type: [], status: [] },
        scope: { where: DEFECTS, name: 'BH - All Defects', id: '10500' }, filterName: 'BH - All Defects', filterId: '10500' }, FAVS),
        ['Another', 'BH - All Defects*'], 'the filter the list shows is lit in the list of filters, narrowed or not');
    eq(await lit({ mode: 'jql', jql: 'project = EO', basic: null, filterName: 'Renamed since', filterId: '10501' }, FAVS),
        ['Another*', 'BH - All Defects'], '...by its id, whatever it is called now');
    eq(await lit({ mode: 'jql', jql: 'project = EO', basic: null, filterName: 'Another' }, FAVS),
        ['Another*', 'BH - All Defects'], 'a state from before filters had an id is lit by name and query, as it was');
    eq(await lit({ mode: 'jql', jql: 'project = EO AND x = 1', basic: null, filterName: 'Another' }, FAVS),
        ['Another', 'BH - All Defects'], '...and not once its query was edited');
    }

    // ---- 22b. the list's width can be dragged ----------------------------------------------------------------------
    section('22b. the list is as wide as it was dragged');
    {
    let rafs = [], placed = 0;
    global.requestAnimationFrame = (fn) => { rafs.push(fn); return rafs.length; };
    const frame = () => { const r = rafs; rafs = []; r.forEach((fn) => fn()); };
    const grip = () => ({ cls: {}, captured: null, classList: { add(c) { this.o.cls[c] = true; }, remove(c) { delete this.o.cls[c]; }, o: null },
        setPointerCapture(id) { this.captured = id; }, releasePointerCapture() { this.captured = null; } });
    const mkGrip = () => { const g = grip(); g.classList.o = g; return g; };
    const ev = (g, x, extra) => Object.assign({ currentTarget: g, clientX: x, pointerId: 7, button: 0, preventDefault() { this.stopped = true; } }, extra || {});
    const start = () => { reset(); D._place = () => { placed++; }; placed = 0; rafs = []; window.innerWidth = 1600; };

    start();
    eq(D._colW(), 272, 'never dragged: 17 % of the window');
    window.innerWidth = 1000; eq(D._colW(), 240, '...not under 240 px');
    window.innerWidth = 3000; eq(D._colW(), 340, '...nor over 340 px');

    start();
    const g = mkGrip(), down = ev(g, 500);
    D._gripDown(down);
    eq([down.stopped, g.captured, g.cls.on], [true, 7, true], 'a press on the grip takes the pointer and selects no text');
    D._gripMove(ev(g, 560)); D._gripMove(ev(g, 628));
    eq([rafs.length, placed], [1, 0], 'moves are laid out once per frame');
    frame();
    eq([D._colW(), placed], [400, 1], 'the list follows the pointer: 272 + 128');
    D._gripMove(ev(g, 628)); frame();
    eq(placed, 2, '...frame after frame');
    eq(store[D.WIDTH_KEY], undefined, '...nothing stored while the drag is on');
    D._gripUp(ev(g, 628));
    eq([store[D.WIDTH_KEY], g.captured, g.cls.on, D._colW()], [400, null, undefined, 400], 'let go: the width is stored and the pointer released');
    D._gripMove(ev(g, 900)); frame();
    eq(D._colW(), 400, 'a move after letting go changes nothing');
    D._ownW = undefined;
    eq(D._colW(), 400, 'the next page load reads the stored width');

    start(); store[D.WIDTH_KEY] = 400;
    const g2 = mkGrip();
    D._gripDown(ev(g2, 100)); D._gripMove(ev(g2, 0)); frame();
    eq(D._colW(), 300, 'dragged left it narrows, from the width it has');
    D._gripMove(ev(g2, -400)); frame();
    eq(D._colW(), D.W_MIN, '...but never under the least width');
    D._gripMove(ev(g2, 3000)); frame();
    eq(D._colW(), 720, '...nor over 45 % of the window');
    D._gripUp(ev(g2, 3000));
    eq(store[D.WIDTH_KEY], 720, 'what is stored is the width it had, inside its limits');
    window.innerWidth = 1000;
    eq(D._colW(), 450, 'a narrower window holds a stored width to its own 45 %');

    start(); store[D.WIDTH_KEY] = 400;
    const g3 = mkGrip();
    D._gripDown(ev(g3, 100)); D._gripUp(ev(g3, 100));
    eq([store[D.WIDTH_KEY], D._colW()], [400, 400], 'a click on the grip with no move changes nothing');
    D._gripDown(ev(g3, 100, { button: 2 }));
    eq(D._drag, null, 'another mouse button does not drag');
    placed = 0;
    D._gripReset();
    eq([store[D.WIDTH_KEY], D._colW(), placed > 0], [0, 272, true], 'a double click goes back to the automatic width, at once');
    D._ownW = undefined;
    eq(D._colW(), 272, '...and stays there on the next page');
    start();
    const g4 = mkGrip();
    D._gripDown(ev(g4, 100)); D._gripUp(ev(g4, 100));
    eq([store[D.WIDTH_KEY], D._ownW], [undefined, null], 'a click on the grip of a list never dragged leaves it automatic');
    start(); store[D.WIDTH_KEY] = 'wide';
    eq(D._colW(), 272, 'a stored width that is no number is ignored');
    ok(/grip\.addEventListener\('pointerdown', D\._gripDown\)/.test(src) && /grip\.addEventListener\('dblclick', D\._gripReset\)/.test(src) &&
        /grip\.addEventListener\('pointercancel', D\._gripUp\)/.test(src), 'the grip is wired for a drag, its end and a double click');
    ok(/#jdv-grip \{[^}]*cursor: col-resize/.test(src), '...and shows the resize pointer');
    delete global.requestAnimationFrame;
    }

    // ---- 23. a query the user changes is not paged through for the issue already open -----------------------
    section('23. re-sorting or re-filtering never pages through the new list for the open issue');
    {
    const seekPosts = () => countPosts().filter((p) => / AND key = /.test(p.body.jql));
    reset(); scriptPost();
    store[D.STATE_KEY] = { mode: 'jql', jql: 'project = EDR ORDER BY created DESC' };
    D._activeKey = 'EDR-7730';
    D._setSort('created', 'ASC');
    jqlPosts()[0].resolve({ issues: issues(['EDR-1', 'EDR-2']), nextPageToken: 'T2' });
    await settle();
    eq([seekPosts().length, jqlPosts().length], [0, 1], 'reversing the sort loads page one only: the open issue, now at the far end, is not searched for');
    eq(D._activeKey, 'EDR-7730', '...and it stays open');
    D._activeKey = 'EDR-500';   // Back, or a linked issue, after the sort
    D._seek();
    eq(seekPosts().map((p) => p.body.jql), ['(project = EDR) AND key = "EDR-500"'], 'an issue opened after the sort is looked for as usual');

    const noSeek = async (label, act) => {
        reset(); scriptPost();
        store[D.STATE_KEY] = { mode: 'basic', jql: 'project = EDR ORDER BY created DESC', basic: null, scope: { where: 'project = EDR', name: '', id: '' } };
        D._activeKey = 'EDR-7730';
        act();
        advance(D.RUN_DEBOUNCE_MS);
        jqlPosts()[0].resolve({ issues: issues(['EDR-1']), nextPageToken: 'T2' });
        await settle();
        eq(seekPosts().length, 0, label);
    };
    await noSeek('a search typed in the box does not search for it either', () => D._setText('frigate', true));
    await noSeek('nor a basic filter', () => D._toggleBasic('status', { v: 'Open', l: 'Open' }, true));
    await noSeek('nor new JQL', () => D._setJql('project = EO ORDER BY key'));
    await noSeek('nor a filter pick', () => D._useFilter({ id: '5', name: 'F', jql: 'project = EO' }));

    reset(); scriptPost();
    store[D.STATE_KEY] = { mode: 'jql', jql: 'project = EDR ORDER BY created DESC' };
    D._activeKey = 'EDR-7730';
    D._setJql('project = EDR ORDER BY created DESC');
    jqlPosts()[0].resolve({ issues: issues(['EDR-1']), nextPageToken: 'T2' });
    await settle();
    eq(seekPosts().length, 1, 'Enter on an unchanged query is a refresh: the open issue is looked for as before');
    }

    // ---- 24. the list keeps itself up to date ----------------------------------------------------------------
    section('24. the list is read again by itself, and only what changed is redrawn');
    {
    const JQL = 'project = EBR ORDER BY created DESC';
    const full = (k, o) => ({ key: k, fields: Object.assign({ summary: 'S ' + k, status: { name: 'Open', statusCategory: { key: 'new' } } }, o || {}) });
    const closed = { status: { name: 'Closed', statusCategory: { key: 'done' } } };
    const keysNow = () => D._issues.map((i) => i.key + (i.gone ? '(gone)' : ''));
    const deep = (n) => { const a = []; for (let i = 1; i <= n; i++) { a.push('EBR-' + i); } return a; };
    const member = (q) => / AND key = /.test(q.body.jql);
    const asks = () => countPosts().filter(member);
    let gets = [];
    const scriptGet = () => { gets = []; D._get = (path) => new Promise((resolve, reject) => { gets.push({ path, resolve, reject }); }); };
    // A list that is up: page one has landed, the count is in. token null = the whole list is loaded. Pages of three
    // here, so that three issues and a token are a full page, as Jira hands them out.
    const up = async (keys, token) => {
        reset(); scriptPost(); scriptGet(); D._mounted = true; D.PAGE_SIZE = 3;
        store[D.STATE_KEY] = { mode: 'jql', jql: JQL };
        D._run(false);
        jqlPosts()[0].resolve({ issues: (keys || ['EBR-1', 'EBR-2', 'EBR-3']).map((k) => full(k)), nextPageToken: token === undefined ? 'T2' : token });
        countPosts()[0].resolve({ count: 10 });
        await settle();
        renders.patch = 0; timers = [];
    };
    const answer = async (n, keys, token) => { jqlPosts()[n].resolve({ issues: keys.map((k) => (typeof k === 'string' ? full(k) : k)), nextPageToken: token || null }); await settle(); };

    // -- reading the list again
    await up();
    const listsBefore = renders.list, feetBefore = renders.foot, gmBefore = renders.gm;
    advance(1000);
    let p = D._refresh();
    eq(jqlPosts().length, 2, 'a refresh asks Jira for the list again');
    eq(jqlPosts()[1].body, { jql: JQL, fields: D.FIELDS, maxResults: D.PAGE_SIZE }, '...from the top, with the query and the fields of the list, a page at least');
    eq([await D._refresh(), jqlPosts().length], [false, 2], 'a refresh under way is not doubled');
    advance(500);
    await answer(1, [full('EBR-2', { assignee: { displayName: 'Kim' } }), 'EBR-9', 'EBR-3'], 'T9');
    eq(await p, true, 'it tells when the list was swapped in');
    eq(keysNow(), ['EBR-2', 'EBR-9', 'EBR-3'], 'issues that left are gone, new ones stand where the query sorts them');
    eq(D._issues[0].who, 'Kim', '...and an issue somebody took shows whose it is now');
    eq(D._index, { 'EBR-2': 0, 'EBR-9': 1, 'EBR-3': 2 }, 'the index follows the new order');
    eq([D._token, D._more], ['T9', true], 'the next page goes on from where the refresh ended');
    eq([renders.patch, renders.list - listsBefore, renders.foot > feetBefore], [1, 0, true], 'the list is patched, not drawn anew, and the footer counts it again');
    eq(renders.gm - gmBefore, 1, '...and asks again which reports read like GM tickets: a new one may be among them');
    eq(D._readAt, now, 'when it was read is kept');
    eq(countPosts().length, 2, 'the count is asked again too');
    eq(store[D.CACHE_KEY].issues.map((i) => i.key), ['EBR-2', 'EBR-9', 'EBR-3'], 'the cache for the next page load follows');
    ok(D._refreshing === null, 'and the refresh is over');

    await up(deep(130), 'TX');
    D._refresh();
    eq(jqlPosts()[1].body.maxResults, D.LIVE_PAGE, 'a list loaded deeper is read in pages of LIVE_PAGE');
    await answer(1, deep(100), 'A');
    eq([jqlPosts().length, jqlPosts()[2].body.maxResults, jqlPosts()[2].body.nextPageToken, renders.patch], [3, 30, 'A', 0],
        '...the rest with the token, no more than is missing, and nothing is swapped in before all of it is there');
    await answer(2, deep(130).slice(100), 'B');
    eq([D._issues.length, D._token, renders.patch], [130, 'B', 1], 'the list comes back as deep as it was');

    await up(deep(130), 'TX');
    D._refresh();
    await answer(1, deep(60), null);
    eq([jqlPosts().length, D._issues.length, D._more, D._token], [2, 60, false, null], 'a list that has become shorter ends where Jira says it ends');

    await up(deep(130), 'TX');
    D._refresh();
    await answer(1, ['EBR-1', 'EBR-2'], 'A');
    eq(jqlPosts()[2].body.maxResults, D.LIVE_PAGE, 'a page smaller than asked for is followed by the next');
    await answer(2, ['EBR-2', 'EBR-3'], null);
    eq(keysNow(), ['EBR-1', 'EBR-2', 'EBR-3'], 'an issue two pages both hold is listed once');

    await up(deep(130), 'TX');
    D._refresh();
    for (let i = 0; i < D.LIVE_ASKS + 3 && jqlPosts()[1 + i]; i++) { await answer(1 + i, ['EBR-' + (i + 1)], 'P' + i); }
    eq([jqlPosts().length - 1, D._issues.length, D._token], [D.LIVE_ASKS, D.LIVE_ASKS, 'P' + (D.LIVE_ASKS - 1)], 'Jira handing out small pages is asked LIVE_ASKS times and no more');

    await up([], null);
    D._refresh();
    eq(jqlPosts()[1] && jqlPosts()[1].body.maxResults, D.PAGE_SIZE, 'an empty list is asked about as well');
    await answer(1, ['EBR-4'], null);
    eq(keysNow(), ['EBR-4'], '...so an issue that came is shown');

    const refuses = async (label, spoil) => {
        await up();
        spoil();
        eq([await D._refresh(), jqlPosts().length], [false, 1], label);
    };
    await refuses('no refresh while the list is not on the page', () => { D._mounted = false; });
    await refuses('none while a page is loading', () => { D._loading = Promise.resolve(); });
    await refuses('none while the width is being dragged', () => { D._drag = { x: 0, w: 300 }; });
    await refuses('none before page one has answered', () => { D._pages = 0; });
    await refuses('none for a query Jira refused', () => { D._error = 'Bad JQL.'; });
    await refuses('none for a list loaded deeper than LIVE_MAX', () => { list(deep(D.LIVE_MAX + 1)); });
    await up(); list(deep(D.LIVE_MAX)); D._refresh();
    eq(jqlPosts().length, 2, '...LIVE_MAX issues are still read again');
    await up(); list(deep(D.LIVE_MAX + 1)); D._issues[5].kept = true; D._refresh();
    eq(jqlPosts().length, 2, '...and the issue kept though it left does not count');

    await up();
    p = D._refresh();
    D._load().jql = 'project = EDR'; D._run(true);
    ok(D._refreshing === null, 'a new query drops the refresh under way');
    await answer(1, ['EBR-77'], null);
    eq([keysNow(), await p, renders.patch], [['EBR-1', 'EBR-2', 'EBR-3'], false, 0], '...and its late answer is thrown away');

    await up();
    p = D._refresh();
    D._refreshing = null;   // as leaving the issue view does
    const p2 = D._refresh();
    await answer(1, ['EBR-77'], null);
    eq([keysNow(), await p], [['EBR-1', 'EBR-2', 'EBR-3'], false], 'the answer to a refresh that was dropped is not swapped in, though the query is the same');
    ok(D._refreshing !== null, '...and does not end the refresh that followed it');
    await answer(2, ['EBR-5'], null);
    eq([keysNow(), await p2], [['EBR-5'], true], '...whose own answer is');

    await up();
    p = D._refresh();
    jqlPosts()[1].reject(new Error('HTTP 502'));
    await settle();
    eq([await p, keysNow(), D._error, D._refreshing], [false, ['EBR-1', 'EBR-2', 'EBR-3'], null, null], 'Jira not answering leaves the list as it is, and no error is shown');
    D._refresh();
    eq(jqlPosts().length, 3, '...the next refresh simply asks again');

    await up();
    D._merge = () => { throw new Error('boom'); };
    p = D._refresh();
    await answer(1, ['EBR-1'], null);
    eq([await p, D._refreshing], [false, null], 'a refresh that fails inside ends too, so the next one can run');

    await up();
    D._refresh();
    D._page(D._gen);
    eq(jqlPosts().length, 2, 'scrolling to the end during a refresh waits for it');
    await answer(1, ['EBR-1', 'EBR-2', 'EBR-3'], 'T9');
    eq([jqlPosts().length, jqlPosts()[2] && jqlPosts()[2].body.nextPageToken, jqlPosts()[2] && jqlPosts()[2].body.maxResults], [3, 'T9', D.PAGE_SIZE],
        '...and then asks for the next page with the token the refresh brought');
    await answer(2, ['EBR-4', 'EBR-5'], null);
    eq(keysNow(), ['EBR-1', 'EBR-2', 'EBR-3', 'EBR-4', 'EBR-5'], 'which is appended as ever');

    // -- the issue being read stays
    await up(null, null);
    D._activeKey = 'EBR-2';
    D._refresh();
    await answer(1, ['EBR-1', 'EBR-3'], null);
    eq(keysNow(), ['EBR-1', 'EBR-2(gone)', 'EBR-3'], 'the issue being read stays where it was though it left the list');
    eq(gets.map((g) => g.path), ['/rest/api/3/issue/EBR-2?fields=' + D.FIELDS.join(',')], '...and is read by itself, to show why it left');
    eq(asks().length, 0, 'the whole list was read, so Jira is not asked whether the query still holds it');
    eq(store[D.CACHE_KEY].issues.map((i) => i.key), ['EBR-1', 'EBR-3'], 'the cache does not keep it');
    gets[0].resolve(full('EBR-2', closed));
    await settle();
    eq([D._issues[1].done, D._issues[1].status, D._issues[1].gone], [true, 'Closed', true], 'it was closed: its key is struck through, and it is still marked as gone');
    ok(!D._touched['EBR-2'].it.gone, 'what was read of it is kept apart from the mark');
    D._refresh();
    await answer(2, ['EBR-1', 'EBR-3'], null);
    eq([keysNow(), gets.length, D._issues[1].done], [['EBR-1', 'EBR-2(gone)', 'EBR-3'], 1, true], 'it stays as long as it is being read, and is not read again at every refresh');
    D._activeKey = 'EBR-3';
    D._refresh();
    await answer(3, ['EBR-1', 'EBR-3'], null);
    eq(keysNow(), ['EBR-1', 'EBR-3'], 'the first refresh after moving on takes it away');

    await up(null, null);
    D._activeKey = 'EBR-2';
    D._refresh();
    await answer(1, [], null);
    eq([keysNow(), store[D.CACHE_KEY].issues.map((i) => i.key)], [['EBR-2(gone)'], ['EBR-1', 'EBR-2', 'EBR-3']], 'a list left with only the issue being read stores no empty cache');

    await up(['EBR-1', 'EBR-2', 'EBR-3', 'EBR-4'], null);
    D._activeKey = 'EBR-3';
    D._refresh();
    await answer(1, ['EBR-4', 'EBR-1'], null);
    eq(keysNow(), ['EBR-4', 'EBR-1', 'EBR-3(gone)'], 'it stands after the nearest issue before it that is still listed');
    await up(null, null);
    D._activeKey = 'EBR-1';
    D._refresh();
    await answer(1, ['EBR-3', 'EBR-2'], null);
    eq(keysNow(), ['EBR-1(gone)', 'EBR-3', 'EBR-2'], '...or first, with none before it');
    await up(null, null);
    D._activeKey = 'EBR-2';
    D._refresh();
    await answer(1, ['EBR-3', 'EBR-2'], null);
    eq([keysNow(), gets.length], [['EBR-3', 'EBR-2'], 0], 'an open issue the list still holds is just listed');
    await up(null, null);
    D._activeKey = 'EBR-50';
    D._refresh();
    await answer(1, ['EBR-1'], null);
    eq([keysNow(), gets.length], [['EBR-1'], 0], 'an open issue the list never held is not added');

    await up();   // more below what is loaded
    D._activeKey = 'EBR-2';
    D._refresh();
    await answer(1, ['EBR-1', 'EBR-3', 'EBR-4'], 'T9');
    eq(keysNow(), ['EBR-1', 'EBR-2', 'EBR-3', 'EBR-4'], 'where the list goes on below what was read, the issue is kept but not yet called gone');
    eq([asks().map((q) => q.body.jql), gets.length], [['(project = EBR) AND key = "EBR-2"'], 1], '...Jira is asked whether the query still holds it');
    asks()[0].resolve({ count: 0 });
    await settle();
    eq([keysNow(), renders.patch], [['EBR-1', 'EBR-2(gone)', 'EBR-3', 'EBR-4'], 2], 'it does not: now its card says so');
    D._refresh();
    await answer(2, ['EBR-1', 'EBR-3', 'EBR-4'], 'T9');
    eq([asks().length, gets.length], [1, 1], '...and that is settled: nothing is asked again');

    await up();
    D._activeKey = 'EBR-2';
    D._refresh();
    await answer(1, ['EBR-1', 'EBR-3', 'EBR-4'], 'T9');
    asks()[0].resolve({ count: 1 });
    await settle();
    eq([keysNow(), renders.patch], [['EBR-1', 'EBR-2', 'EBR-3', 'EBR-4'], 1], 'the query still holds it (it only moved further down): it is not called gone');
    eq([D._issues[1].kept, store[D.CACHE_KEY].issues.map((i) => i.key)], [true, ['EBR-1', 'EBR-3', 'EBR-4']], '...but it is listed for its reader only, and the cache does not keep it');
    D._refresh();
    eq(jqlPosts()[2].body.maxResults, 3, '...nor does it make the list a card deeper at every refresh');
    await answer(2, ['EBR-1', 'EBR-3', 'EBR-4'], 'T9');
    eq(asks().length, 2, '...and it is asked about again at the next refresh');
    asks()[1].reject(new Error('HTTP 400'));
    await settle();
    eq(keysNow(), ['EBR-1', 'EBR-2', 'EBR-3', 'EBR-4'], 'a question Jira cannot answer leaves it as it is');
    D._refresh();
    await answer(3, ['EBR-1', 'EBR-3', 'EBR-4'], 'T9');
    asks()[2].resolve({});
    await settle();
    eq(keysNow(), ['EBR-1', 'EBR-2', 'EBR-3', 'EBR-4'], '...so does an answer without a count');

    await up();
    D._activeKey = 'EBR-2';
    D._refresh();
    await answer(1, ['EBR-1', 'EBR-3', 'EBR-4'], 'T9');
    D._load().jql = 'project = EDR'; D._run(true);
    asks()[0].resolve({ count: 0 });
    await settle();
    eq(keysNow(), ['EBR-1', 'EBR-2', 'EBR-3', 'EBR-4'], 'an answer about the query before marks nothing');

    await up();
    D._activeKey = 'EBR-2';
    D._refresh();
    await answer(1, ['EBR-1', 'EBR-3', 'EBR-4'], 'T9');
    D._activeKey = 'EBR-3';
    D._refresh();
    await answer(2, ['EBR-1', 'EBR-3', 'EBR-4'], 'T9');
    asks()[0].resolve({ count: 0 });
    await settle();
    eq(keysNow(), ['EBR-1', 'EBR-3', 'EBR-4'], 'an answer about an issue no longer listed marks nothing either');

    // The footer counts the list, not the one kept though it left.
    {
        const foot = { textContent: '' }, byId0 = document.getElementById;
        document.getElementById = (id) => (id === 'jdv-foot' ? foot : null);
        await up(null, null);
        D._issues[1].kept = true; D._total = 2;
        PRISTINE._renderFoot();
        eq(foot.textContent, '2 of 2', 'the footer counts the list without the issue that left it');
        D._total = null; D._more = true;
        PRISTINE._renderFoot();
        eq(foot.textContent, '2+ issues', '...also where the total is not known');
        D._issues.forEach((it) => { it.kept = true; }); D._more = false;
        PRISTINE._renderFoot();
        eq(foot.textContent, '', '...and says nothing of a list that holds only that one');
        document.getElementById = byId0;
    }

    // -- one issue read by itself
    await up(null, null);
    eq([await D._touch('EBR-99'), await D._touch(''), gets.length], [false, false, 0], 'an issue the list does not hold is not read');
    D._mounted = false;
    eq([await D._touch('EBR-1'), gets.length], [false, 0], 'nor any while the list is not up');
    D._mounted = true;
    let t = D._touch('EBR-1');
    eq(gets[0].path, '/rest/api/3/issue/EBR-1?fields=summary,issuetype,assignee,status', 'one issue is read with the fields of the list');
    gets[0].resolve(full('EBR-1', { assignee: { displayName: 'Kim' } }));
    eq([await t, D._issues[0].who, renders.patch], [true, 'Kim', 1], 'its card is brought up to date');
    eq([store[D.CACHE_KEY].issues[0].who, D._touched['EBR-1'].at], ['Kim', now], '...the cache too, and the read is remembered with its time');
    t = D._touch('EBR-1'); gets[1].resolve(full('EBR-1000', closed));
    eq([await t, D._issues[0].done, renders.patch], [false, false, 1], 'an answer under another key (the issue was moved) is not taken for it');
    t = D._touch('EBR-1'); gets[2].resolve(null);
    eq(await t, false, 'nor an empty answer');
    t = D._touch('EBR-1'); gets[3].reject(new Error('HTTP 404'));
    eq(await t, false, 'an issue that cannot be read is left as it is');
    t = D._touch('EBR-1'); list(['EBR-2']); gets[4].resolve(full('EBR-1', closed));
    eq([await t, keysNow()], [false, ['EBR-2']], 'an issue that left the list meanwhile is not put back');
    await up(null, null);
    t = D._touch('EBR-1'); D._load().jql = 'project = EDR'; D._run(true); gets[0].resolve(full('EBR-1', closed));
    eq([await t, D._issues[0].done], [false, false], 'nor is an answer that belongs to the query before');
    await up(null, null);
    const t1 = D._touch('EBR-1'), t2 = D._touch('EBR-1');
    gets[1].resolve(full('EBR-1', closed));
    await settle();
    gets[0].resolve(full('EBR-1'));
    eq([await t1, await t2, D._issues[0].done], [false, true, true], 'of two reads of one issue the later one counts, whichever answers first');
    await up(null, null);
    D._issues[1].kept = true; D._issues[1].gone = true;
    t = D._touch('EBR-2'); gets[0].resolve(full('EBR-2', closed));
    eq([await t, D._issues[1].kept, D._issues[1].gone, D._issues[1].done], [true, true, true, true], 'an issue kept though it left stays marked when it is read');
    await up(null, null);
    D._issues[1].kept = true;
    t = D._touch('EBR-2'); gets[0].resolve(full('EBR-2'));
    eq([await t, D._issues[1].kept, !!D._issues[1].gone], [true, true, false], '...and one kept but not known to be gone is not called gone by it');

    // -- a search that lags does not turn back what was just read
    await up(null, null);
    let ch = D.changed('EBR-2');
    D._liveStop();
    gets[0].resolve(full('EBR-2', closed));
    eq([await ch, D._issues[1].done], [true, true], 'an issue closed here is struck through at once');
    D._refresh();
    await answer(1, ['EBR-1', 'EBR-2', 'EBR-3'], null);   // the search still calls it Open
    eq([D._issues[1].done, D._issues[1].status], [true, 'Closed'], 'a search that has not heard of it yet does not turn it back');
    ok(D._issues[1] !== D._touched['EBR-2'].it, '...the list holds its own copy of that read');
    eq(timers.map((x) => x.at - now), [D.LIVE_LAG_MS], '...and the list is read again LIVE_LAG_MS later, not a minute later: the search is behind');
    advance(D.LIVE_LAG_MS - 1);
    eq(jqlPosts().length, 2, '...not sooner');
    advance(1);
    eq(jqlPosts().length, 3, '...then');
    await answer(2, ['EBR-1', 'EBR-2', 'EBR-3'], null);   // still behind
    eq(timers.map((x) => x.at - now), [D.LIVE_LAG_MS], 'a search still behind is asked again as soon');
    advance(D.LIVE_LAG_MS);
    await answer(3, ['EBR-1', full('EBR-2', closed), 'EBR-3'], null);   // the search has heard of it, and the query still holds it
    eq([D._issues[1].done, timers.map((x) => x.at - now)], [true, [D.LIVE_MS]], 'once the search tells the same as the single read, the list is back to every LIVE_MS');

    await up(null, null);
    ch = D.changed('EBR-2');
    D._liveStop();
    gets[0].resolve(full('EBR-2', closed));
    await ch;
    D._refresh();
    await answer(1, ['EBR-1', 'EBR-3'], null);   // the search knows already: the query no longer holds it
    eq([keysNow(), timers.length], [['EBR-1', 'EBR-3'], 0], 'an issue closed here that the search no longer lists is gone, and nothing is hurried');

    await up(null, null);
    let arms = [];
    D._liveArm = (ms) => { arms.push(ms); };   // not the clock: what it is set to
    ch = D.changed('EBR-2');
    gets[0].resolve(full('EBR-2', closed));
    await ch;
    arms = [];
    D._refresh();
    await answer(1, ['EBR-1', 'EBR-2', 'EBR-3'], null);
    eq(arms, [D.LIVE_LAG_MS], 'behind: set to LIVE_LAG_MS');
    advance(D.LIVE_TRUST_MS - 1);
    arms = [];
    D._refresh();
    await answer(2, ['EBR-1', 'EBR-2', 'EBR-3'], null);
    eq([D._issues[1].done, arms], [true, [D.LIVE_LAG_MS]], '...for LIVE_TRUST_MS');
    advance(1);
    arms = [];
    D._refresh();
    await answer(3, ['EBR-1', 'EBR-2', 'EBR-3'], null);
    eq([D._issues[1].done, D._touched['EBR-2'], arms], [false, undefined, []], 'after that the search is believed again, the single read is forgotten, and nothing is hurried any more');

    // -- told of a change
    await up(null, null);
    ch = D.changed('EBR-2');
    eq(gets.map((g) => g.path.split('?')[0]), ['/rest/api/3/issue/EBR-2'], 'an issue of the list that was changed is read at once');
    gets[0].resolve(full('EBR-2', closed));
    await ch;
    advance(D.LIVE_AFTER_MS - 1);
    eq(jqlPosts().length, 1, 'the list itself waits LIVE_AFTER_MS...');
    advance(1);
    eq(jqlPosts().length, 2, '...and is then read again, when the search knows too');
    await answer(1, ['EBR-1', 'EBR-3'], null);
    advance(D.LIVE_MS - 1);
    eq(jqlPosts().length, 2, 'from then on it is read');
    advance(1);
    eq(jqlPosts().length, 3, '...every LIVE_MS again');

    await up(null, null);
    eq([await D.changed('EBR-99'), gets.length, timers.length], [false, 0, 0], 'an issue the list does not hold changes nothing');
    eq([await D.changed(''), await D.changed(null), await D.changed(undefined), await D.changed([]), gets.length, timers.length], [false, false, false, false, 0, 0], 'no key, nothing');
    D._mounted = false;
    eq([await D.changed('EBR-1'), gets.length, timers.length], [false, 0, 0], 'nor anything while the list is not up');
    D._mounted = true;
    ch = D.changed(['EBR-1', 'EBR-99', 'EBR-3', 'EBR-1']);
    eq(gets.map((g) => g.path.split('?')[0].split('/').pop()), ['EBR-1', 'EBR-3'], 'several at once: each one the list holds is read, once');
    gets[0].reject(new Error('x')); gets[1].resolve(full('EBR-3', closed));
    eq([await ch, D._issues[2].done], [true, true], '...and it tells when any card was brought up to date');
    await up(deep(10), null);
    ch = D.changed(deep(D.LIVE_SINGLE + 1));
    eq([await ch, gets.length, timers.length], [false, 0, 1], 'more than LIVE_SINGLE at once are left to the one read of the list');
    await up(deep(10), null);
    D.changed(deep(D.LIVE_SINGLE));
    eq(gets.length, D.LIVE_SINGLE, '...LIVE_SINGLE are still read one by one');
    await up(null, null);
    document.visibilityState = 'hidden';
    eq([await D.changed('EBR-1'), gets.length, timers.length, D._readAt], [false, 0, 0, 0], 'a tab nobody looks at asks nothing, and its list counts as old');
    document.visibilityState = 'visible';
    D._onVisible();
    eq(jqlPosts().length, 2, '...so it is read on coming back');
    await up(null, null);
    D._touch = () => { throw new Error('boom'); };
    eq(await D.changed('EBR-1'), false, 'whatever goes wrong inside, the action that told of the change is not disturbed');

    // -- when
    await up(null, null);
    D._liveArm(D.LIVE_MS);
    advance(D.LIVE_MS - 1);
    eq(jqlPosts().length, 1, 'the list is left alone for LIVE_MS');
    advance(1);
    eq([jqlPosts().length, timers.length], [2, 1], 'then it is read again, and the next read is set');
    await answer(1, ['EBR-1', 'EBR-2', 'EBR-3'], null);
    D._liveArm(500); D._liveArm(900);
    eq(timers.length, 1, 'setting it again replaces the one before');
    D._liveArm(D.LIVE_MS);
    document.visibilityState = 'hidden';
    advance(D.LIVE_MS * 3);
    eq([jqlPosts().length, timers.length], [2, 1], 'a hidden tab asks nothing, however long');
    document.visibilityState = 'visible';
    D._onVisible();
    eq(jqlPosts().length, 3, 'back on the tab the list is read at once');
    await answer(2, ['EBR-1', 'EBR-2', 'EBR-3'], null);
    advance(D.LIVE_BACK_MS - 1);
    D._onVisible();
    eq(jqlPosts().length, 3, 'a look away shorter than LIVE_BACK_MS does not read it again');
    advance(1);
    D._onVisible();
    eq(jqlPosts().length, 4, '...one as long does');
    await answer(3, ['EBR-1', 'EBR-2', 'EBR-3'], null);
    advance(D.LIVE_MS - 1);
    eq(jqlPosts().length, 4, 'a read on coming back sets the clock anew');
    advance(1);
    eq(jqlPosts().length, 5, '...to a full LIVE_MS');
    await answer(4, ['EBR-1', 'EBR-2', 'EBR-3'], null);
    D._load().collapsed = true;
    advance(D.LIVE_MS * 2);
    D._onVisible();
    eq(jqlPosts().length, 5, 'a list folded away asks nothing either');
    D._place = () => {}; D._markSidebar = () => {};
    D._toggleCollapse();
    eq([D._load().collapsed, jqlPosts().length], [false, 6], '...and is read when it is opened again');
    await answer(5, ['EBR-1', 'EBR-2', 'EBR-3'], null);
    D._liveStop();
    eq([timers.length, D._liveTimer], [0, null], 'stopping takes the timer away');
    D._liveArm(10); D._mounted = false; advance(10);
    eq([timers.length, jqlPosts().length], [0, 6], 'a tick that finds the list gone sets no further one');
    D._readAt = 0; D._onVisible();
    eq(timers.length, 0, '...nor does coming back to a tab whose list is gone');
    D._mounted = true;
    document.visibilityState = 'hidden'; D._readAt = 0; D._onVisible();
    eq([jqlPosts().length, timers.length], [6, 0], 'becoming hidden reads nothing');
    document.visibilityState = 'visible';
    ok(/document\.addEventListener\('visibilitychange', function \(\) \{ try \{ D\._onVisible\(\); \}/.test(src), 'coming back to the tab is listened for');

    // Leaving the issue view stops it all; coming back sets it up again.
    await up(null, null);
    if (!HTML.style) { HTML.style = { props: {}, setProperty(k, v) { this.props[k] = v; }, removeProperty(k) { delete this.props[k]; } }; }
    D._liveArm(D.LIVE_MS); D._refresh(); D._markSidebar = () => {};
    D._openSeen = { key: 'EBR-1', status: 'Closed', at: now }; D._openTimer = setTimeout(() => {}, 500);
    D._stirred = 'EBR-1';
    D.unmount();
    eq([timers.length, D._liveTimer, D._refreshing, D._openSeen, D._openTimer], [0, null, null, null, null], 'leaving the issue view stops the timer and drops the refresh under way');
    eq(D._stirred, null, '...and forgets whose status menu was used');
    {
        const mkM = (tag) => ({ tagName: String(tag).toUpperCase(), className: '', textContent: '', title: '', hidden: false, children: [], attrs: {},
            appendChild(c) { this.children.push(c); return c; }, insertAdjacentHTML() {}, addEventListener() {}, setAttribute(k, v) { this.attrs[k] = String(v); } });
        const hadCreate = document.createElement, hadAppend = BODY.appendChild;
        document.createElement = mkM; BODY.appendChild = () => {};
        const mount = () => { D._bound = true; D._injectCss = () => {}; D._mount(); };
        await up(null, null);
        advance(25000);
        const gm0 = renders.gm;
        mount();
        eq(renders.gm - gm0, 1, 'back on an issue page with the list still in memory: the GM tags are asked for at once');
        eq([jqlPosts().length, timers.map((x) => x.at - now)], [1, [D.LIVE_MS - 25000]], 'back on an issue page with the list still in memory: it is read again when its minute is up');
        await up(null, null);
        advance(D.LIVE_MS * 3);
        mount();
        eq(timers.map((x) => x.at - now), [0], '...at once when that has long passed');
        advance(0);
        eq(jqlPosts().length, 2, '...which it then is');
        reset(); scriptPost(); scriptGet();
        store[D.STATE_KEY] = { mode: 'jql', jql: JQL };
        mount();
        eq([jqlPosts().length, timers.map((x) => x.at - now)], [1, [D.LIVE_MS]], 'a list just loaded is read again after LIVE_MS');
        eq(renders.gm, 0, '...and asks for no GM tags before it is there');
        reset(); scriptPost(); scriptGet();
        store[D.STATE_KEY] = { mode: 'jql', jql: JQL };
        store[D.CACHE_KEY] = { jql: JQL, at: now, total: 1, issues: [{ key: 'EBR-1', summary: 'S' }] };
        mount();
        eq([jqlPosts().length, timers.map((x) => x.at - now)], [1, [D.LIVE_MS]], '...a list shown from the cache as well');
        if (hadCreate) { document.createElement = hadCreate; } else { delete document.createElement; }
        if (hadAppend) { BODY.appendChild = hadAppend; } else { delete BODY.appendChild; }
    }

    // -- the issue on screen shows another status than its card
    const onPage = async (key, card, shown) => {
        await up(null, null);
        D._issues[1].status = card;
        domSel.CRUMB = { textContent: ' ' + key + ' ' };
        location.pathname = '/browse/' + key;
        statusText = shown;
    };
    await onPage('EBR-2', 'Open', 'Open');
    D._watchOpen();
    eq([gets.length, timers.length], [0, 0], 'the page and the card agree: nothing to do');
    await onPage('EBR-2', 'In Progress', 'IN PROGRESS');
    D._watchOpen();
    eq([gets.length, timers.length], [0, 0], '...however the status is cased on the page');
    await onPage('EBR-2', 'Open', 'Closed');
    D._watchOpen();
    eq([gets.length, timers.length], [0, 1], 'the page shows another status than the card: not believed at first sight');
    advance(D.LIVE_SURE_MS - 1);
    eq(gets.length, 0, '...nor before LIVE_SURE_MS');
    advance(1);
    eq(gets.map((g) => g.path.split('?')[0]), ['/rest/api/3/issue/EBR-2'], 'still there after LIVE_SURE_MS: the card is read again');
    D._watchOpen(); advance(D.LIVE_SURE_MS * 2); D._watchOpen();
    eq(gets.length, 1, 'once for an issue and status, not once per look');
    eq(jqlPosts().length, 1, 'the list is left alone until the read has brought the new status');
    gets[0].resolve(full('EBR-2', closed));
    await settle();
    advance(D.LIVE_AFTER_MS - 1);
    eq(jqlPosts().length, 1, '...and is read LIVE_AFTER_MS after it did');
    advance(1);
    eq(jqlPosts().length, 2, '...when the search knows too');
    statusText = 'Open';   // reopened
    D._watchOpen(); advance(D.LIVE_SURE_MS);
    eq(gets.length, 2, 'another change of the same issue is followed again');

    await onPage('EBR-2', 'Open', 'Closed');
    D._watchOpen();
    advance(300); D._watchOpen(); advance(300); D._watchOpen();
    eq([gets.length, timers.length], [0, 1], 'looks in between neither hurry it nor start the wait anew');
    advance(100);
    eq(gets.length, 1, '...LIVE_SURE_MS after it was first seen the card is read');

    await onPage('EBR-2', 'Open', 'Closed');
    D._watchOpen();
    advance(300);
    statusText = 'Open';   // the page had only been showing the issue before for a moment
    D._watchOpen();
    advance(D.LIVE_SURE_MS * 3);
    eq([gets.length, timers.length], [0, 0], 'a status that only flashed by while the page went from one issue to the next is not acted on');

    await onPage('EBR-2', 'Open', 'Closed');
    D._watchOpen();
    advance(300);
    statusText = 'Attached';
    D._watchOpen();
    advance(D.LIVE_SURE_MS - 1);
    eq(gets.length, 0, 'a status that changes again is waited for afresh');
    advance(1);
    eq(gets.length, 1, '...and then followed');

    await onPage('EBR-2', 'Open', 'Closed');
    D._watchOpen();
    advance(300);
    domSel.CRUMB = { textContent: 'EBR-3' }; location.pathname = '/browse/EBR-3';   // on to the next issue, which shows Closed too
    D._watchOpen();
    advance(D.LIVE_SURE_MS - 1);
    eq(gets.length, 0, 'another issue showing the same status is waited for afresh');
    advance(1);
    eq(gets.map((g) => g.path.split('?')[0]), ['/rest/api/3/issue/EBR-3'], '...and it is that issue whose card is read');

    const quiet = async (label, spoil) => {
        await onPage('EBR-2', 'Open', 'Closed');
        spoil();
        D._watchOpen(); advance(D.LIVE_SURE_MS * 2);
        eq([gets.length, timers.length], [0, 0], label);
    };
    await quiet('the address already names another issue than the page shows: not looked at', () => { location.pathname = '/browse/EBR-3'; });
    await quiet('an issue the list does not hold: not looked at', () => { domSel.CRUMB = { textContent: 'EBR-77' }; location.pathname = '/browse/EBR-77'; });
    await quiet('a page that shows no status: not looked at', () => { statusText = ''; });
    await quiet('a card with no status (from an older cache): not looked at', () => { D._issues[1].status = ''; });
    await quiet('a hidden tab: not looked at', () => { document.visibilityState = 'hidden'; });
    document.visibilityState = 'visible';
    await quiet('the list not up: nothing is read', () => { D._mounted = false; });
    await onPage('EBR-2', 'Open', 'Closed');
    D._watchOpen();
    document.visibilityState = 'hidden';
    D._watchOpen();
    eq([timers.length, D._openSeen], [0, null], 'a look that finds nothing to wait for clears the wait');
    document.visibilityState = 'visible';
    ok(/D\._markSidebar\(\);\n        D\._watchOpen\(\);\n    \},/.test(src), 'the page is looked at whenever it changes (ensure)');
    await onPage('EBR-2', 'Open', 'Closed');
    D._refresh = () => Promise.resolve(false);
    D._liveArm(D.LIVE_MS); advance(D.LIVE_MS);
    eq(timers.length, 2, '...and at every tick of the list');

    await onPage('EBR-2', 'Open', 'Done');   // a status Jira's answers word differently
    D._watchOpen(); advance(D.LIVE_SURE_MS);
    for (let k = 0; k <= D.LIVE_FOLLOW.length; k++) { gets[k].resolve(full('EBR-2')); await settle(); advance(D.LIVE_FOLLOW[k] || 0); }
    D._watchOpen(); advance(D.LIVE_SURE_MS * 2); D._watchOpen(); advance(D.LIVE_SURE_MS * 2);
    eq(gets.length, 1 + D.LIVE_FOLLOW.length, 'a status the answers word differently costs a few reads once, not some at every look');

    // -- an issue whose status is being changed is followed until its card shows it
    const paths = () => gets.map((g) => g.path.split('?')[0].split('/').pop());
    const waits = () => timers.map((x) => x.at - now);
    await up(null, null);
    eq([D._follow('EBR-2'), paths()], [true, ['EBR-2']], 'an issue followed is read at once');
    eq([D._follow('EBR-2'), gets.length], [false, 1], '...by one follow at a time');
    gets[0].resolve(full('EBR-2'));   // Jira has not saved the new status yet
    await settle();
    eq([gets.length, waits(), jqlPosts().length], [1, [D.LIVE_FOLLOW[0]], 1], 'its card still shows the old status: it is read again after the first wait, and the list is left alone');
    advance(D.LIVE_FOLLOW[0] - 1);
    eq(gets.length, 1, '...not sooner');
    advance(1);
    eq(gets.length, 2, '...then');
    gets[1].resolve(full('EBR-2', { assignee: { displayName: 'Kim' } }));   // something else is new, the status is not
    await settle();
    eq([D._issues[1].who, waits()], ['Kim', [D.LIVE_FOLLOW[1]]], 'what a read brings is shown, but only another status ends the follow: the second wait is longer');
    advance(D.LIVE_FOLLOW[1]);
    gets[2].resolve(full('EBR-2', closed));
    await settle();
    eq([D._issues[1].done, D._issues[1].status, gets.length], [true, 'Closed', 3], 'the read that brings the new status strikes the card through');
    eq([waits(), D._following], [[D.LIVE_AFTER_MS], {}], '...ends the follow, and the list is read again LIVE_AFTER_MS later');
    advance(D.LIVE_AFTER_MS);
    eq([jqlPosts().length, gets.length], [2, 3], '...which it is, with no further read of the issue');
    eq(D._follow('EBR-2'), true, 'a follow that ended does not stand in the way of the next');

    await up(null, null);
    D._follow('EBR-2');
    for (let k = 0; k <= D.LIVE_FOLLOW.length; k++) {
        if (k % 2) { gets[k].reject(new Error('HTTP 502')); } else { gets[k].resolve(full('EBR-2')); }   // a read Jira does not answer brings nothing new either
        await settle();
        if (k < D.LIVE_FOLLOW.length) { advance(D.LIVE_FOLLOW[k]); }
    }
    eq([gets.length, timers.length, D._following, jqlPosts().length], [1 + D.LIVE_FOLLOW.length, 0, {}, 1], 'a status that never changes is given up after the last wait, and the list was never read for it');
    eq(D.LIVE_FOLLOW.reduce((a, b) => a + b, 0) <= 10000 && D.LIVE_FOLLOW.length >= 2, true, '...within ten seconds, in more than one try');

    await up(null, null);
    D._mounted = false;
    eq([D._follow('EBR-2'), gets.length], [false, 0], 'nothing is followed while the list is not up');
    D._mounted = true;
    eq([D._follow('EBR-99'), D._follow(''), D._follow(null), gets.length], [false, false, false, 0], 'nor an issue the list does not hold');
    document.visibilityState = 'hidden';
    eq([D._follow('EBR-2'), gets.length, D._readAt, D._following], [false, 0, 0, {}], 'a tab nobody looks at follows nothing, and its list counts as old');
    document.visibilityState = 'visible';
    eq(D._follow('EBR-2'), true, '...so the issue can be followed once it is looked at again');
    await up(null, null);
    D._stirred = 'EBR-2'; D._follow('EBR-2');
    eq(D._stirred, null, 'an issue followed is not followed once more when its reader goes on');
    D._stirred = 'EBR-3'; D._follow('EBR-2'); D._follow('EBR-1');
    eq(D._stirred, 'EBR-3', '...but another issue whose status menu was used still is');

    await up(null, null);
    D._follow('EBR-2');
    D._load().jql = 'project = EDR'; D._run(true);   // a new query; the cards on screen stay until it answers
    gets[0].resolve(full('EBR-2'));
    await settle();
    eq([timers.length, D._following], [0, {}], 'a new query ends the follow');
    await up(null, null);
    D._follow('EBR-2');
    D._mounted = false;
    gets[0].resolve(full('EBR-2'));
    await settle();
    eq([timers.length, D._following], [0, {}], '...so does the list leaving the page');
    await up(null, null);
    D._follow('EBR-2');
    list(['EBR-1', 'EBR-3']);
    gets[0].resolve(full('EBR-2', closed));
    await settle();
    eq([timers.length, D._following], [0, {}], '...and the issue leaving the list');

    // -- the status menu of the issue on screen
    await up(null, null);
    location.pathname = '/browse/EBR-2';
    D._stir('EBR-2');
    eq(D._stirred, 'EBR-2', 'the status menu used on the issue on screen is remembered');
    D._stirred = null;
    D._stir('EBR-3'); D._stir(''); D._stir(null);
    eq(D._stirred, null, '...not for a key other than the address names');
    location.pathname = '/browse/EBR-77';
    D._stir('EBR-77');
    eq(D._stirred, null, '...nor for an issue the list does not hold');
    location.pathname = '/browse/EBR-2';
    D._mounted = false;
    D._stir('EBR-2');
    eq(D._stirred, null, '...nor while the list is not up');
    D._mounted = true;
    domSel.CRUMB = { textContent: ' EBR-2 ' };
    let asked = [];
    D._onStatusClick({ target: { closest: (sel) => { asked.push(sel); return sel === 'STATUS_WRAP' ? {} : null; } } });
    eq([D._stirred, asked], ['EBR-2', ['STATUS_WRAP']], 'a click in the status field of the issue on screen counts as its menu used');
    D._stirred = null;
    D._onStatusClick({ target: { closest: () => null } });
    eq(D._stirred, null, 'a click anywhere else does not');
    let threw = false;
    try { D._onStatusClick({ target: {} }); D._onStatusClick({}); D._onStatusClick(null); D._onStatusClick({ target: { closest: () => { throw new Error('boom'); } } }); } catch (e) { threw = true; }
    eq([threw, D._stirred], [false, null], 'a click that cannot be read is nothing, and disturbs nothing');
    ok(/document\.addEventListener\('click', D\._onStatusClick, true\);/.test(src), 'clicks are listened for in the capture phase, before Jira\'s menu takes them');

    // -- going on to another issue
    await up(null, null);
    D._activeKey = 'EBR-2'; D._issues[1].kept = true; D._issues[1].gone = true;
    eq([D._dropKept(), keysNow(), renders.patch], [false, ['EBR-1', 'EBR-2(gone)', 'EBR-3'], 0], 'the card kept for its reader stays while they read it');
    D._activeKey = 'EBR-3';
    eq([D._dropKept(), keysNow(), D._index, renders.patch], [true, ['EBR-1', 'EBR-3'], { 'EBR-1': 0, 'EBR-3': 1 }, 1], '...and goes once they read another: the list and its index without it, drawn again');
    eq([D._dropKept(), renders.patch], [false, 1], 'with no card kept nothing is drawn again');
    await up(null, null);
    D._activeKey = 'EBR-2'; D._issues[1].kept = true;
    D._activeKey = null;
    eq([D._dropKept(), keysNow()], [true, ['EBR-1', 'EBR-3']], 'a kept card goes as well when no issue of the list is read any more');

    const ghost = async () => { await up(null, null); D._activeKey = 'EBR-2'; D._lastLoc = 'EBR-2'; location.pathname = '/browse/EBR-2'; D._issues[1].kept = true; D._issues[1].gone = true; };
    await ghost();
    let navs = [];
    D._nav = (k) => { navs.push(k); };
    D._select('EBR-3', 'click');
    eq([keysNow(), D._activeKey, navs], [['EBR-1', 'EBR-3'], 'EBR-3', ['EBR-3']], 'a click on another card takes the kept one away at once, not at the next read of the list');
    await ghost();
    D._navSoon = () => {};
    D._step(1);
    eq([D._activeKey, keysNow()], ['EBR-3', ['EBR-1', 'EBR-3']], 'Down from it goes to the issue after it, and takes it away');
    await ghost();
    D._navSoon = () => {};
    D._step(-1);
    eq([D._activeKey, keysNow()], ['EBR-1', ['EBR-1', 'EBR-3']], '...Up to the one before it');
    await ghost();
    D._seek = () => {};
    location.pathname = '/browse/EBR-3';
    D._syncFromLocation();
    eq([D._activeKey, keysNow()], ['EBR-3', ['EBR-1', 'EBR-3']], 'going on by a link or Back takes it away as well');
    await ghost();
    let moved = [];
    D._moved = (k) => { moved.push(k); };
    D._nav = () => {}; D._seek = () => {};
    D._select('EBR-2', 'click');
    D._lastLoc = null; D._syncFromLocation();
    eq(moved, [], 'the issue being read chosen again is not a move');
    D._select('EBR-3', 'click');
    location.pathname = '/browse/EBR-1'; D._syncFromLocation();
    eq(moved, ['EBR-2', 'EBR-3'], 'a move tells which issue was left');

    // The issue left is followed when its status was being changed there.
    const leave = async (o) => {
        await up(null, null);
        D._activeKey = 'EBR-3';   // gone on to it from EBR-2, whose page is still on screen
        location.pathname = '/browse/EBR-3';
        domSel.CRUMB = { textContent: (o && o.crumb) || 'EBR-2' };
        statusText = (o && o.shown !== undefined) ? o.shown : 'Open';
        if (o && o.before) { o.before(); }
        D._moved((o && 'prev' in o) ? o.prev : 'EBR-2');
    };
    await leave();
    eq([gets.length, timers.length], [0, 0], 'an issue left as its card shows it is not read');
    await leave({ before: () => { D._stirred = 'EBR-2'; } });
    eq([paths(), D._stirred], [['EBR-2'], null], 'an issue left with its status menu used is followed, though its page still shows the old status');
    await leave({ before: () => { D._stirred = 'EBR-1'; } });
    eq([gets.length, D._stirred], [0, null], 'the status menu used on another issue than the one left is nothing, and is forgotten');
    await leave({ shown: 'Closed' });
    eq([paths(), D._openTold['EBR-2']], [['EBR-2'], 'Closed'], 'an issue left while its page shows another status than its card is followed, and that is remembered');
    await leave({ shown: 'OPEN' });
    eq(gets.length, 0, '...however the status is cased on the page');
    await leave({ shown: 'Closed', before: () => { D._openTold['EBR-2'] = 'Closed'; } });
    eq(gets.length, 0, 'a status on the page that was acted on already is not acted on again');
    await leave({ shown: 'Closed', crumb: 'EBR-9' });
    eq(gets.length, 0, 'the status of another issue on screen says nothing about the one left');
    await leave({ shown: '' });
    eq(gets.length, 0, 'a page that shows no status: nothing to go by');
    await leave({ shown: 'Closed', before: () => { D._issues[1].status = ''; } });
    eq(gets.length, 0, 'a card with no status (from an older cache): nothing to go by');
    await leave({ shown: 'Closed', prev: 'EBR-99' });
    eq(gets.length, 0, 'an issue the list does not hold is not followed');
    await leave({ shown: 'Closed', prev: null, before: () => { D._stirred = 'EBR-2'; } });
    eq([gets.length, D._stirred], [0, null], 'no issue left: nothing is followed');
    await leave({ shown: 'Closed', before: () => { D._stirred = 'EBR-2'; D._issues[1].kept = true; } });
    eq([gets.length, keysNow()], [0, ['EBR-1', 'EBR-3']], 'a card kept for its reader goes when they go on, and is not read again');

    // -- drawing: only what changed
    {
        const sigOf = (o) => PRISTINE._sig(Object.assign({ key: 'EBR-1', summary: 'S', type: 'T', icon: 'i', who: 'W', avatar: 'a', status: 'Open', done: false }, o));
        const base = sigOf({});
        eq([{ summary: 'S2' }, { type: 'T2' }, { icon: 'i2' }, { who: 'W2' }, { avatar: 'a2' }, { status: 'Closed' }, { done: true }, { gone: true }].map((o) => sigOf(o) !== base),
            [true, true, true, true, true, true, true, true], 'whatever a card shows of its issue tells two cards apart');
        eq([sigOf({ key: 'EBR-2' }) === base, sigOf({ gone: false }) === base, sigOf({ done: 0 }) === base], [true, true, true], '...and nothing else does');

        let moves = 0, removed = 0, top = 0, tops = 0;
        const box = { children: [],
            get scrollTop() { return top; }, set scrollTop(v) { top = v; tops++; },
            insertBefore(el, ref) { moves++; const at = this.children.indexOf(el); if (at >= 0) { this.children.splice(at, 1); }
                const i = ref ? this.children.indexOf(ref) : -1; if (i >= 0) { this.children.splice(i, 0, el); } else { this.children.push(el); } return el; },
            removeChild(el) { removed++; const at = this.children.indexOf(el); if (at >= 0) { this.children.splice(at, 1); } return el; } };
        const mkC = (tag) => ({ tagName: String(tag).toUpperCase(), className: '', textContent: '', title: '', children: [], attrs: {},
            appendChild(c) { this.children.push(c); return c; }, setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
            set innerHTML(v) { this._html = v; }, get offsetTop() { return box.children.indexOf(this) * 50; }, offsetHeight: 50 });
        const hadCreate = document.createElement, byId0 = document.getElementById;
        document.createElement = mkC;
        document.getElementById = (id) => (id === 'jdv-list' ? box : null);
        const it = (k, o) => Object.assign({ key: k, summary: 'S ' + k, type: '', icon: '', who: '', avatar: '', status: 'Open', done: false }, o || {});
        const show = (items) => { D._issues = items; D._reindex(); };
        const draw = () => { D._patchList = PRISTINE._patchList; D._patchList(); };
        const shown = () => box.children.map((c) => (c.attrs && c.attrs['data-k']) || c.className);
        const fresh0 = (items) => { reset(); box.children = []; top = 0; show(items); draw(); moves = 0; removed = 0; tops = 0; renders.active = 0; renders.list = 0; };

        fresh0([it('EBR-1'), it('EBR-2'), it('EBR-3')]);
        eq(shown(), ['EBR-1', 'EBR-2', 'EBR-3'], 'an empty box is filled in order');
        const el1 = box.children[0], el2 = box.children[1], el3 = box.children[2];
        show([it('EBR-1'), it('EBR-2'), it('EBR-3')]);   // new objects, the same content
        draw();
        eq([moves, removed, tops, box.children[0] === el1 && box.children[1] === el2 && box.children[2] === el3], [0, 0, 0, true], 'a list that reads the same touches nothing at all');
        eq(renders.active, 1, '...but for the mark on the open issue');
        show([it('EBR-1'), it('EBR-2', { done: true, status: 'Closed' }), it('EBR-3')]);
        draw();
        eq([box.children[0] === el1, box.children[1] === el2, box.children[2] === el3, box.children[1].className, shown()], [true, false, true, 'jdv-card done', ['EBR-1', 'EBR-2', 'EBR-3']],
            'a changed issue gets a new card in its place, the others keep theirs');
        show([it('EBR-3'), it('EBR-9'), it('EBR-1')]);
        draw();
        eq([shown(), box.children[0] === el3, box.children[2] === el1], [['EBR-3', 'EBR-9', 'EBR-1'], true, true], 'gone cards leave, new ones come, and the order follows the list - with the cards that stay');

        fresh0([]);
        box.children = [Object.assign(mkC('div'), { className: 'jdv-empty' })];
        show([it('EBR-1')]);
        draw();
        eq(shown(), ['EBR-1'], 'the "no issues" line goes when an issue comes');
        show([]);
        D._patchList = PRISTINE._patchList; D._patchList();
        eq(renders.list, 1, 'a list that became empty is drawn as one, with its message');

        const ten = () => deep(10).map((k) => it(k));
        fresh0(ten());
        top = 120; tops = 0;   // EBR-3 is the first card on screen, 20 px of it scrolled off
        show(ten().slice(2));
        draw();
        eq(top, 20, 'cards going above what is on screen do not move it: the first card on screen keeps its place');
        fresh0(ten());
        top = 120;
        show([it('EBR-77'), it('EBR-78')].concat(ten()));
        draw();
        eq(top, 220, '...nor do cards coming above it');
        fresh0(ten());
        top = 120;
        show(ten().filter((x) => x.key !== 'EBR-3'));
        draw();
        eq(top, 70, 'the first card on screen is itself gone: the next one keeps its place instead');
        fresh0(ten());
        top = 120; tops = 0;
        show(ten().slice(0, 3).concat([it('EBR-77')], ten().slice(3)));
        draw();
        eq([top, tops], [120, 0], 'a card coming right below the first one on screen leaves that one where it is');
        fresh0(ten());
        top = 120; tops = 0;
        show(ten().slice(0, 9));
        draw();
        eq([top, tops], [120, 0], 'a change below what is on screen leaves the scroll position alone');
        fresh0(ten());
        top = 0; tops = 0;
        show([it('EBR-77')].concat(ten()));
        draw();
        eq(top, 50, 'at the very top the reader still keeps the card they were on');
        fresh0(ten());
        top = 120;
        show([it('EBR-50'), it('EBR-51')]);
        draw();
        eq([shown(), top], [['EBR-50', 'EBR-51'], 120], 'with none of the cards on screen left there is nothing to hold on to');

        const cardOf = (o) => PRISTINE._card(it('EBR-4', o));
        eq([cardOf({ gone: true }).className, cardOf({ gone: true }).title, cardOf({ gone: true, done: true }).className, cardOf({}).title],
            ['jdv-card gone', 'No longer in this list', 'jdv-card done gone', ''], 'the issue kept though it left the list is marked, and says so on hover');
        eq(cardOf({ status: 'Closed' })._jdvSig, PRISTINE._sig(it('EBR-4', { status: 'Closed' })), 'every card carries what it shows');
        ok(/a\.jdv-card\.gone \{ opacity: \.55; \}/.test(src), '...and is dimmed');
        if (hadCreate) { document.createElement = hadCreate; } else { delete document.createElement; }
        document.getElementById = byId0;
    }

    // -- JiTA's own actions tell the list
    {
        const told = [];
        const had = { ev: global.JITA_REFRESH_EVENT, ce: global.CustomEvent, key: global.jitaCurrentKey, disp: document.dispatchEvent };
        global.JITA_REFRESH_EVENT = 'legacy_refreshIssuePage';
        global.CustomEvent = function (type) { this.type = type; };
        global.jitaCurrentKey = () => 'EBR-2';
        const fired = [];
        document.dispatchEvent = (e) => { fired.push(e.type); };
        (0, eval)(require('./source').fn(src, 'jitaRefreshIssueView'));
        reset();
        D.changed = (k) => { told.push(k); return Promise.resolve(true); };
        jitaRefreshIssueView();
        eq([fired, told], [['legacy_refreshIssuePage'], ['EBR-2']], 'an action that has Jira read the issue again tells the list which issue it was');
        D.changed = () => { throw new Error('boom'); };
        let threw = false;
        try { jitaRefreshIssueView(); } catch (e) { threw = true; }
        ok(!threw, '...and goes on whatever the list makes of it');
        const body = src.slice(src.indexOf('    _ebrRemoved: function (keys, fromRemote) {'));
        const head = body.slice(0, body.indexOf('if (fromRemote)'));
        ok(/try \{ JiTA\.dv\.changed\(keys\); \} catch \(e\)/.test(head), 'reports that left the open set (attached, closed, found closed) are told to the list, in this tab and the others');
        global.JITA_REFRESH_EVENT = had.ev; global.CustomEvent = had.ce; global.jitaCurrentKey = had.key; document.dispatchEvent = had.disp;
    }
    }

    console.log('\n' + (fail ? 'RED' : 'GREEN') + '  dv-check  ' + pass + ' passed, ' + fail + ' failed');
    process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('FAIL  harness crashed: ' + (e && e.stack || e)); process.exit(1); });
