// votestab-check.js - the Attached to tab (v3.61.0). Schogol, 2026-12-05: Similar defects reads by % again, and the votes of
// similar attached reports (JiTA.votes) list the defects they point to in a tab of their own beside it. Evals the real
// JiTA.ui._tabs, _pickTab, render, renderVotes, _snap and _restoreSnapshot against stubs, and the worker's cosines op.
// votes-check.js covers the votes themselves, the marks and the order of the list.
const S = require('./source');
const src = S.load();

let fail = 0;
const ok = (n, c, x) => { console.log((c ? '  PASS  ' : '  FAIL  ') + n + (c ? '' : '  -> ' + (x || ''))); if (!c) fail++; };
const J = JSON.stringify;
const flush = async () => { for (let i = 0; i < 20; i++) { await new Promise((r) => setImmediate(r)); } };   // not a timeout: 15 ms each on Windows
const deferred = () => { const d = {}; d.promise = new Promise((a, b) => { d.resolve = a; d.reject = b; }); return d; };

// ---- a fake jQuery: the tab row, the title, the list, and new elements ----
function El(html) {
    const n = { html, classes: {}, attrs: {}, _text: '', kids: [] };
    n.text = (v) => { if (v === undefined) { return n._text; } n._text = String(v); return n; };
    n.attr = (k, v) => { if (v === undefined) { return n.attrs[k]; } n.attrs[k] = v; return n; };
    n.toggleClass = (c, on) => { if (on) { n.classes[c] = true; } else { delete n.classes[c]; } return n; };
    n.appendTo = (p) => { p.kids.push(n); return n; };
    (/class="([^"]*)"/.exec(html || '') || ['', ''])[1].split(' ').filter(Boolean).forEach((x) => { n.classes[x] = true; });
    return n;
}
const tabsBox = { kids: [], emptied: 0, empty() { this.kids = []; this.emptied++; return this; } };
const title = { _text: 'Similar defects', text(v) { if (v === undefined) { return this._text; } this._text = String(v); return this; } };
const list = { kids: [], emptied: 0, empty() { this.kids = []; this.emptied++; return this; }, append(x) { this.kids.push(x); return this; } };
let modeText = null;
const box = () => ({ text() { return this; }, removeClass() { return this; }, empty() { return this; } });
global.$ = (x) => {
    if (typeof x !== 'string') { return x; }
    if (x.charAt(0) === '<') { return El(x); }
    if (x === '#jita-sd-tabs') { return tabsBox; }
    if (x === '#jita-sd-title') { return title; }
    if (x === '#jita-sd-list') { return list; }
    if (x === '#jita-sd-mode') { return { text(v) { modeText = v; return this; } }; }
    return box();
};
global.gmGet = (k, d) => d;
global.gmSet = () => {};
global.window = {};
global.flagOn = () => true;
const els = {};
global.document = { getElementById: (id) => els[id] || null };

// ---- JiTA: the real pieces under test, stubs around them ----
let votesOn = true, statuses = [], actions = [], calls = [], tabCalls = [], cosAsked = [], COS = {}, voteRows = [];
let forReport = () => Promise.resolve({}), countMeta = () => Promise.resolve(3), issueText = () => Promise.resolve('docking text');
global.JiTA = {
    TOP_N: 3,
    votes: { KEEP: 8, DECAY: 0.7, PREFIX: 'vote:', on: () => votesOn, forReport: (...a) => forReport(...a) },
    rank: { _cosines: (text, scope, keys) => { cosAsked.push([text, scope, keys.join()]); return Promise.resolve(COS); } },
    db: { countMeta: (p) => countMeta(p), countDefectsOnly: () => { calls.push('countDefectsOnly'); return Promise.resolve(0); } },
    trend: { warm() {} }, profile: { clear() {} }, sync: {},
    ui: {}
};
Object.assign(JiTA.votes, eval(S.members(src, 'JiTA.votes', ['agg', 'list'])));
Object.assign(JiTA.ui, eval(S.members(src, 'JiTA.ui', ['_tabs', '_pickTab', 'render', 'renderVotes', '_snap', '_restoreSnapshot'])));
const realTabs = JiTA.ui._tabs;
Object.assign(JiTA.ui, {
    currentKey: 'EBR-1', reporterMode: false, simReportsMode: false, trendMode: false, votesMode: false, modeOverride: null, _tabN: null,
    _tabs(a, n) { tabCalls.push(n === undefined ? [a] : [a, n]); return realTabs.call(this, a, n); },
    _ensurePanel() { calls.push('ensurePanel'); }, _syncFilterBtn() {}, _filterTerms: () => JiTA.ui._terms, _terms: [], _filtersActive: () => JiTA.ui._filters, _filters: false,
    renderLogLink(k, bg) { calls.push('loglink:' + k + ':' + !!bg); }, renderExceptionCluster() {}, _closeFilterMenu() { calls.push('closeMenu'); },
    _rerenderCurrent() { calls.push('rerender'); }, renderReporterReports(k) { calls.push('reporter:' + k); },
    renderSimilarReports(k) { calls.push('simReports:' + k); }, renderTrending(k) { calls.push('trending:' + k); },
    getIssueText: (k) => issueText(k), _getCreated: () => Promise.resolve('2026-11-01'), _fitVertical() { calls.push('fit'); },
    setStatus: (m) => { statuses.push(m); }, setStatusAction: (m, label, fn) => { actions.push([m, label, typeof fn]); },
    _voteItem: (r) => { voteRows.push(r); return { row: 'vote', key: r.key, pct: r.pct }; }, scheduleRender() {}
});
const U = JiTA.ui;
const tabTexts = () => tabsBox.kids.map((t) => t.text() + (t.classes.on ? '*' : ''));
const reset = () => { statuses = []; actions = []; calls = []; tabCalls = []; cosAsked = []; voteRows = []; list.kids = []; };

(async () => {
    // ================= the tabs =================
    U.currentKey = 'EBR-1'; U._tabN = null; title._text = 'Similar defects';
    U._tabs('similar');
    ok('a bug report\'s list shows two tabs in place of the title, Similar defects picked', J(tabTexts()) === J(['Similar defects*', 'Attached to']) && title.text() === '', J(tabTexts()));
    const [t1, t2] = tabsBox.kids;
    ok('...each a tab a keyboard reaches, saying which list it is and whether it is picked', t1.attrs['data-tab'] === 'similar' && t2.attrs['data-tab'] === 'votes' &&
        t1.attrs['aria-selected'] === 'true' && t2.attrs['aria-selected'] === 'false' && /role="tab"/.test(t1.html) && /tabindex="0"/.test(t1.html) &&
        /most similar first/.test(t1.attrs.title) && /attached to/.test(t2.attrs.title), J([t1, t2].map((t) => t.attrs)));
    U._tabs('similar', 4);
    ok('once known, Attached to says how many defects it lists', J(tabTexts()) === J(['Similar defects*', 'Attached to (4)']), J(tabTexts()));
    U._tabs('votes');
    ok('...and keeps saying it for the same report, with Attached to picked', J(tabTexts()) === J(['Similar defects', 'Attached to (4)*']) &&
        tabsBox.kids[1].attrs['aria-selected'] === 'true', J(tabTexts()));
    U._tabs('similar', 0);
    ok('...none reads (0)', J(tabTexts()) === J(['Similar defects*', 'Attached to (0)']), J(tabTexts()));
    U.currentKey = 'EBR-2';
    U._tabs('similar');
    ok('another report\'s count is not shown', J(tabTexts()) === J(['Similar defects*', 'Attached to']), J(tabTexts()));
    const before = tabsBox.emptied;
    U._tabs('similar'); U._tabs('similar');
    ok('a redraw draws the tabs once, not twice', tabsBox.kids.length === 2 && tabsBox.emptied === before + 2);
    U._tabs(null);
    ok('another list takes them away', tabsBox.kids.length === 0);
    votesOn = false; title._text = 'Similar defects';
    U._tabs('similar', 5);
    ok('with the votes switched off there are none, and the title stays', tabsBox.kids.length === 0 && title.text() === 'Similar defects' && U._tabN.n !== 5, J(U._tabN));
    votesOn = true;

    // ================= picking one =================
    U.currentKey = 'EBR-1'; U.votesMode = false; reset();
    U._pickTab('similar');
    ok('picking the tab shown does nothing', U.votesMode === false && calls.length === 0, J(calls));
    U._pickTab('votes');
    ok('picking Attached to opens it, closing the filter menu, and draws it', U.votesMode === true && J(calls) === J(['closeMenu', 'rerender']), J(calls));
    reset();
    U._pickTab('votes');
    ok('...picking it again does nothing', U.votesMode === true && calls.length === 0);
    U._pickTab('similar');
    ok('...and Similar defects goes back', U.votesMode === false && J(calls) === J(['closeMenu', 'rerender']), J(calls));
    const wire = S.member(src, 'JiTA.ui', '_wireFilter');
    ok('a click or Enter or space on a tab picks it, delegated so a tab a snapshot put back still works',
        /\$\(document\)\.on\('click', '\.jita-sd-tab', function \(\) \{ JiTA\.ui\._pickTab\(this\.getAttribute\('data-tab'\)\); \}\);/.test(wire) &&
        /\$\(document\)\.on\('keydown', '\.jita-sd-tab', function \(e\) \{\s*if \(e\.key === 'Enter' \|\| e\.key === ' '\) \{ e\.preventDefault\(\); JiTA\.ui\._pickTab\(this\.getAttribute\('data-tab'\)\); \}/.test(wire));

    // ================= render: which list =================
    const renderVotes = U.renderVotes;
    let rv = [];
    U.renderVotes = (k, bg) => { rv.push(k + ':' + !!bg); };
    reset(); U.votesMode = true;
    issueText = () => new Promise(() => {});
    U.render('EBR-1', true);
    ok('with Attached to open a redraw draws it, in the background as asked, and nothing of Similar defects', J(rv) === J(['EBR-1:true']) && calls.indexOf('ensurePanel') < 0, J(rv) + J(calls));
    rv = []; reset(); votesOn = false;
    U.render('EBR-1');
    ok('the votes switched off while it was open: Similar defects, the tab closed', rv.length === 0 && U.votesMode === false && calls.indexOf('ensurePanel') >= 0, J(calls));
    votesOn = true;
    for (const [mode, drawn] of [['reporterMode', 'reporter:EBR-1'], ['simReportsMode', 'simReports:EBR-1'], ['trendMode', 'trending:EBR-1']]) {
        rv = []; reset(); U.votesMode = true; U[mode] = true;
        U.render('EBR-1');
        ok('a funnel view (' + mode + ') closes the tab: its own list, and Back goes to Similar defects', U.votesMode === false && rv.length === 0 && J(calls) === J([drawn]), J(calls));
        U[mode] = false;
    }
    reset(); U.votesMode = false; title._text = ''; U._tabN = null;
    U.render('EBR-1');
    ok('Similar defects draws its title, then the tabs in its place', J(tabCalls[0]) === J(['similar']) && J(tabTexts()) === J(['Similar defects*', 'Attached to']), J(tabCalls));
    // The tab opened while Similar defects was still reading the report: its answer must not be drawn.
    const txt = deferred();
    issueText = () => txt.promise;
    reset(); U.votesMode = false;
    U.render('EBR-1');
    U.votesMode = true;
    txt.resolve('docking');
    await flush();
    ok('Attached to opened while Similar defects was on its way: nothing of it is drawn', calls.indexOf('countDefectsOnly') < 0, J(calls));
    reset(); U.votesMode = false;
    issueText = () => Promise.resolve('docking');
    U.render('EBR-1');
    await flush();
    ok('...which it is, left alone', calls.indexOf('countDefectsOnly') >= 0, J(calls));
    // The count on the tab comes with the Similar defects list, from the same votes.
    JiTA.db.countDefectsOnly = () => Promise.resolve(10);
    JiTA.db.getDefect = () => Promise.resolve(null);
    JiTA.repexc = { soon: () => Promise.resolve(null), forReport: () => null };
    U._showMode = (out) => { modeText = out.mode; }; U._item = (r) => ({ row: 'defect', key: r.key });
    const realSnap = U._snap;
    U._snap = () => {};
    let OUT = { mode: 'Hybrid', results: [{ key: 'EDR-1', pct: 80 }], votes: { 'EDR-1': {}, 'EDR-2': {}, 'EDR-3': {}, 'EDR-4': {}, 'EDR-5': {} } };
    JiTA.rank.suggestBest = () => Promise.resolve(OUT);
    reset(); U._tabN = null;
    U.render('EBR-1');
    await flush();
    ok('Similar defects tells the tab how many defects Attached to lists, cut as that list is cut', J(tabCalls) === J([['similar'], ['similar', 3]]) &&
        J(tabTexts()) === J(['Similar defects*', 'Attached to (3)']), J(tabCalls) + J(tabTexts()));
    OUT = { mode: 'Hybrid', results: [{ key: 'EDR-1', pct: 80 }], votes: null };
    reset(); U._tabN = null;
    U.render('EBR-1');
    await flush();
    ok('...and nothing with no votes asked', J(tabCalls) === J([['similar']]), J(tabCalls));
    U.renderVotes = renderVotes; U._snap = realSnap;

    // ================= the Attached to list =================
    const V5 = {
        'EDR-1': { cs: [10], by: ['EBR-11'], rec: { key: 'EDR-1', summary: 'One', status: 'Open' } },
        'EDR-2': { cs: [30, 30], by: ['EBR-12', 'EBR-13'], rec: { key: 'EDR-2', summary: 'Two', status: 'Open' } },
        'EDR-3': { cs: [20], by: ['EBR-14'], rec: { key: 'EDR-3', summary: 'Three', status: 'Open' } },
        'EDR-4': { cs: [5], by: ['EBR-15'], rec: { key: 'EDR-4', summary: 'Four', status: 'Open' } }
    };
    let asked = null;
    forReport = (text, key, created, terms) => { asked = [text, key, created, J(terms)].join('|'); return Promise.resolve(V5); };
    issueText = () => Promise.resolve('docking');
    COS = { 'EDR-2': 0.734, 'EDR-3': 1.4 };
    reset(); U.votesMode = true; U._terms = ['bag']; U._tabN = null; title._text = 'x';
    U.renderVotes('EBR-1');
    ok('opening it: the tabs with Attached to picked, no ranking mode, its log section still read, and a word while it looks',
        J(tabCalls[0]) === J(['votes']) && modeText === '' && calls.indexOf('loglink:EBR-1:false') >= 0 && /^Finding the defects similar reports were attached to/.test(statuses[0]) && list.emptied > 0,
        J(tabCalls) + ' ' + modeText + ' ' + J(statuses));
    await flush();
    ok('the votes asked with the report\'s text, key, date and filter box', asked === 'docking|EBR-1|2026-11-01|["bag"]', asked);
    ok('the list: the defects the votes point to, the largest sum first, cut to the list\'s length', J(list.kids.map((r) => r.key)) === J(['EDR-2', 'EDR-3', 'EDR-1']), J(list.kids));
    ok('...the tab saying how many', J(tabCalls[1]) === J(['votes', 3]) && J(tabTexts()) === J(['Similar defects', 'Attached to (3)*']), J(tabCalls) + J(tabTexts()));
    ok('...each one\'s % asked of the worker for those rows alone, with the report\'s text', J(cosAsked) === J([['docking', 'defects', 'EDR-2,EDR-3,EDR-1']]), J(cosAsked));
    ok('...a % where the worker had one (capped at 100), none where it had not', J(list.kids.map((r) => r.pct)) === J([73, 100, null]), J(list.kids.map((r) => r.pct)));
    ok('...drawn as vote rows, the status line cleared, the height fitted', voteRows.length === 3 && statuses[statuses.length - 1] === '' && calls.indexOf('fit') >= 0, J(statuses));
    COS = { 'EDR-2': -0.2, 'EDR-3': NaN };
    reset(); list.kids = [{ row: 'old' }];
    U.renderVotes('EBR-1', true);
    ok('in the background the list stays until the new one is ready, with no word that it looks', J(list.kids) === J([{ row: 'old' }]) && statuses.length === 0 &&
        calls.indexOf('loglink:EBR-1:true') >= 0, J(list.kids) + J(statuses));
    await flush();
    const pcts = list.kids.map((r) => (Number.isNaN(r.pct) ? 'NaN' : r.pct));   // JSON writes NaN as null
    ok('a cosine under 0 reads 0%, one not a number reads none', J(pcts) === J([0, null, null]), J(pcts));
    COS = {};
    // Nothing to list: say why.
    forReport = () => Promise.resolve({});
    const empty = async (stored, terms, filters) => {
        countMeta = () => (stored === 'fail' ? Promise.reject(new Error('idb')) : Promise.resolve(stored));
        U._terms = terms; U._filters = filters; reset();
        U.renderVotes('EBR-1');
        await flush();
        return statuses[statuses.length - 1];
    };
    ok('nothing fetched in this browser yet: says when the first fetch starts', /^The attached reports have not been fetched in this browser yet: the first fetch starts a minute after a page load\.$/.test(await empty(0, [], false)) &&
        list.kids.length === 0 && J(tabCalls[1]) === J(['votes', 0]));
    ok('...filters on: says none passes them', /^No report attached in the last year that is like this one points to a defect the filters let through\.$/.test(await empty(5, [], true)) &&
        /filters let through/.test(await empty(5, ['bag'], false)));
    ok('...otherwise that none is like it', await empty(5, [], false) === 'No report attached in the last year is like this one.');
    ok('...a store that cannot count reads as fetched', await empty('fail', [], false) === 'No report attached in the last year is like this one.');
    countMeta = () => Promise.resolve(3); U._terms = []; U._filters = false;
    issueText = () => Promise.resolve('');
    reset(); asked = null;
    forReport = (text) => { asked = text; return Promise.resolve(V5); };
    U.renderVotes('EBR-1');
    await flush();
    ok('a report whose text cannot be read says so, asking nothing', statuses[statuses.length - 1] === 'Could not read this issue’s text.' && asked === null && list.kids.length === 0, J(statuses));
    issueText = () => Promise.resolve('docking');
    // Left behind on the way: nothing drawn.
    for (const [why, leave] of [['another report', () => { U.currentKey = 'EBR-9'; }], ['Similar defects picked', () => { U.votesMode = false; }],
        ['a funnel view', () => { U.trendMode = true; }]]) {
        const d = deferred();
        forReport = () => d.promise;
        reset(); U.currentKey = 'EBR-1'; U.votesMode = true;
        U.renderVotes('EBR-1');
        await flush();
        leave();
        d.resolve(V5);
        await flush();
        ok('left for ' + why + ' while it looked: nothing drawn, no count told', list.kids.length === 0 && tabCalls.length === 1 && cosAsked.length === 0, J(tabCalls) + J(list.kids));
        U.currentKey = 'EBR-1'; U.votesMode = true; U.trendMode = false;
    }
    {
        const c = deferred();
        forReport = () => Promise.resolve(V5);
        JiTA.rank._cosines = () => c.promise;
        reset();
        U.renderVotes('EBR-1');
        await flush();
        U.votesMode = false;
        c.resolve({});
        await flush();
        ok('...nor while the % were asked', list.kids.length === 0, J(list.kids));
        JiTA.rank._cosines = (text, scope, keys) => { cosAsked.push([text, scope, keys.join()]); return Promise.resolve(COS); };
        U.votesMode = true;
    }
    forReport = () => Promise.reject(new Error('boom'));
    reset();
    U.renderVotes('EBR-1');
    await flush();
    ok('a failure says so, with Retry', J(actions) === J([['Error: boom', 'Retry', 'function']]), J(actions));
    forReport = () => Promise.resolve(V5);

    // ================= the snapshot, and the other lists =================
    const mk = (html, cls) => ({ innerHTML: html, textContent: html, className: cls || '', classList: { add() {}, remove() {} } });
    Object.assign(els, { 'jita-sd-list': mk('<li>rows</li>'), 'jita-sd-status': mk(''), 'jita-sd-mode': mk('Hybrid'), 'jita-sd-title': mk(''),
        'jita-sd-tabs': mk('<span class="jita-sd-tab on">Similar defects</span><span class="jita-sd-tab">Attached to (3)</span>'), 'jita-sd-loglink': mk(''), 'jita-sd-exccluster': mk('') });
    U.currentKey = 'EBR-1'; U.votesMode = false;
    U._snap('EBR-1');
    ok('the snapshot keeps the tabs', /Attached to \(3\)/.test(U._snapshot.tabs), J(U._snapshot));
    els['jita-sd-tabs'].innerHTML = ''; els['jita-sd-list'].innerHTML = '';
    U._restoreSnapshot();
    ok('...and puts them back with the list', /Attached to \(3\)/.test(els['jita-sd-tabs'].innerHTML) && els['jita-sd-list'].innerHTML === '<li>rows</li>');
    els['jita-sd-tabs'].innerHTML = ''; els['jita-sd-list'].innerHTML = '';
    U.votesMode = true;
    U._restoreSnapshot();
    ok('...but not over Attached to, which is drawn fresh', els['jita-sd-tabs'].innerHTML === '' && els['jita-sd-list'].innerHTML === '');
    U.votesMode = false;
    ['renderReports', 'renderReporterReports', 'renderSimilarReports', 'renderTrending'].forEach((name) => {
        ok(name + ' takes the tabs away', /\n        JiTA\.ui\._tabs\(null\);   \/\/ a bug report's tabs belong to its own two lists\n/.test(S.member(src, 'JiTA.ui', name)));
    });
    ok('a new issue opens on Similar defects', /JiTA\.ui\.trendMode = false;[^\n]*\n\s*JiTA\.ui\.votesMode = false;/.test(src));
    ok('both panels have the tab row, under the head', (src.match(/<div id="jita-sd-tabs" role="tablist"><\/div>/g) || []).length === 2 &&
        /return '<div id="jita-sd-tabs" role="tablist"><\/div>' \+/.test(src));
    ok('the row hides when empty, and the title too', /#jita-sd-tabs:empty \{ display: none; \}/.test(src) && /#jita-sd-title:empty \{ display: none; \}/.test(src) &&
        /#jita-sd-panel\.collapsed #jita-sd-tabs,/.test(src));
    ok('the picked tab is underlined, in both themes', /\.jita-sd-tab\.on \{ color: #e6e6e6; border-bottom-color: #4c9aff; \}/.test(src) &&
        /#jita-side-group \.jita-sd-tab\.on \{ color: var\(--ds-text-selected, #0c66e4\); border-bottom-color: var\(--ds-border-selected, #0c66e4\); \}/.test(src));
    ok('a tab reached by keyboard shows it', /\.jita-sd-tab:focus-visible \{ background: #2c333a; \}/.test(src) && /#jita-side-group \.jita-sd-tab:focus-visible \{/.test(src));

    // ================= the worker's cosines =================
    const body = S.fn(src, 'jitaWorkerBody');
    const at = body.indexOf('\n    async function cosines(payload) {');
    const cos = new Function('ensureIndexes', 'vecCache', 'qEmbed', S.block(body, at + 1) + '\nreturn cosines;');
    let embedded = [], ensured = 0;
    const cache = { defects: [{ key: 'EDR-1', vec: [1, 0] }, { key: 'EDR-2', vec: [0.6, 0.8] }, { key: 'EDR-3', vec: [0, 1] }], ebr: [{ key: 'EBR-1', vec: [0, 1] }] };
    const fnC = cos(() => { ensured++; return Promise.resolve(); }, cache, (t) => { embedded.push(t); return Promise.resolve([0.6, 0.8]); });
    let r = await fnC({ text: 'docking', scope: 'defects', keys: ['EDR-1', 'EDR-2', 'EDR-9'] });
    ok('the worker answers the cosine of the rows asked, against the text, after its index is ready',
        J(r) === J({ results: { 'EDR-1': 0.6, 'EDR-2': 1 } }) && J(embedded) === '["docking"]' && ensured === 1, J(r));
    ok('...leaving out one with no vector', !('EDR-9' in r.results) && !('EDR-3' in r.results));
    r = await fnC({ text: 't', scope: 'ebr', keys: ['EBR-1', 'EDR-1'] });
    ok('...from the bug reports when asked for them', J(r) === J({ results: { 'EBR-1': 0.8 } }), J(r));
    embedded = [];
    r = await fnC({ text: 't', scope: 'defects', keys: ['EDR-9'] });
    ok('...and embeds nothing when none of them has a vector', J(r) === J({ results: {} }) && embedded.length === 0, J(r));
    r = await fnC();
    ok('...nor for no request at all', J(r) === J({ results: {} }) && embedded.length === 0);
    ok('the worker takes the request', /else if \(type === 'cosines'\) \{ result = await cosines\(payload\); \}/.test(body));

    console.log(fail ? '\n' + fail + ' FAILURE(S)' : '\nvotestab checks passed.');
    process.exitCode = fail ? 1 : 0;
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exitCode = 1; });
