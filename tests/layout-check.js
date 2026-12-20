// layout-check.js - the layouts a fake DOM cannot see, measured in a real headless Chromium (tests/browser.js): the Lead
// duties Members tab's columns, the result cards in the Triage Assistant's sidebar grid, Settings keeping its size on
// every tab, the Quality control rows keeping their columns once checked, and the Lead duties window keeping its size and
// its tabs' places on every tab (the Applications list filling it), the Settings window of a settings.yaml, and Player
// actions in the igbr.zip viewer (its hover cards, and a row opened at its line), and the issue page itself, as Jira draws
// it now and as it was: where the buttons, the dates and the cards go, what Declutter finds. The other harnesses stub GM_addStyle and
// draw into fake DOMs, so a column that shifted per row (the Members tab's note columns before v3.49.1) passed them all.
//
// Each view gets a page of its own with the REAL userscript in it: jQuery from the script's own @require (checked against
// the sha256 that line gives, and kept in the temp folder so a second run downloads nothing), stand-ins for the GM_*
// functions over a store the view presets, and every way out to the network failing at once. The Jira boot stops at its
// "no window.indexedDB" check, which is hidden while the script loads, so no worker, sync or Lead duties scheduler starts.
// The view is then opened through JiTA's own functions, with what it would read from Jira and Confluence handed to it as
// fixtures, and measured with getBoundingClientRect and scrollWidth.
//
// With no Chrome, Chromium or Edge (JITA_BROWSER names one), or no way to download jQuery the first time, it says SKIP
// and passes, unless JITA_LAYOUT_REQUIRED=1: CI sets it, so CI never skips.
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const browser = require('./browser.js');

const SRC_FILE = process.env.JITA_SRC || path.join(__dirname, '..', 'JiTA.user.js');
const REQUIRED = process.env.JITA_LAYOUT_REQUIRED === '1';
// JITA_LAYOUT_ONLY names the views to run, by their titles in VIEWS, split by |: mutate-layout.js runs only the view a
// breakage is about. A name that is no view fails the run, so a renamed view never leaves a breakage checked by nothing.
// JITA_LAYOUT_TIMES=1 says how long each view took.
const ONLY = (process.env.JITA_LAYOUT_ONLY || '').split('|').map((s) => s.trim()).filter(Boolean);
const TIMES = process.env.JITA_LAYOUT_TIMES === '1';
const W = 1400, H = 1000;   // the viewport: Lead duties is its full 1180 px wide on it, Settings its full 620 px high
const PX = 0.5;             // two edges this close count as one (layout is in fractions of a pixel)

let fail = 0;
const ok = (n, c, x) => { console.log((c ? '  PASS  ' : '  FAIL  ') + n + (c ? '' : '  -> ' + (x || ''))); if (!c) { fail++; } };
const near = (a, b) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= PX;
const spread = (xs) => (xs.length ? Math.max.apply(null, xs) - Math.min.apply(null, xs) : 0);
const r1 = (x) => (typeof x === 'number' ? Math.round(x * 10) / 10 : x);
function finish() {
    console.log('\n' + (fail ? fail + ' FAILURE(S)' : 'layout checks passed.'));
    process.exit(fail ? 1 : 0);
}
function skip(why) {
    if (REQUIRED) { ok('the layout checks can run', false, why + ' (JITA_LAYOUT_REQUIRED=1, so nothing is skipped)'); finish(); }
    console.log('  SKIP  layout checks: ' + why);
    process.exit(0);
}

// ---- jQuery, as Tampermonkey gets it: from the @require URL, refused unless it matches the sha256 on that line ----
async function requireJquery(src) {
    const m = /^\/\/ @require\s+(\S*jquery\S*?)#sha256[=-](\S+)\s*$/im.exec(src);
    if (!m) { return { error: 'the userscript has no jQuery @require with a sha256' }; }
    const url = m[1], want = m[2], sri = (buf) => crypto.createHash('sha256').update(buf).digest('base64');
    const cache = path.join(os.tmpdir(), 'jita-require-' + crypto.createHash('sha256').update(url).digest('hex').slice(0, 16) + '.js');
    try { const buf = fs.readFileSync(cache); if (sri(buf) === want) { return { text: buf.toString('utf8') }; } } catch (e) { /* not kept yet */ }
    let buf;
    try {
        const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
        if (!res.ok) { throw new Error('HTTP ' + res.status); }
        buf = Buffer.from(await res.arrayBuffer());
    } catch (e) { return { offline: 'could not download ' + url + ' (' + (e && e.message || e) + ')' }; }
    if (sri(buf) !== want) { return { error: url + ' does not match the sha256 on its @require line (it is ' + sri(buf) + '), so Tampermonkey would refuse it too' }; }
    // Written under a name of its own and moved into place, so two checks downloading at once never read half a file.
    const tmp = cache + '.' + process.pid + '.tmp';
    try { fs.writeFileSync(tmp, buf); fs.renameSync(tmp, cache); } catch (e) { try { fs.unlinkSync(tmp); } catch (e2) { /* never written */ } }
    return { text: buf.toString('utf8') };
}

// ---- the page ----
// Roughly what a Jira page gives every element (Atlaskit's css-reset): no body margin, its system font at 14 px.
const PAGE_HTML = '<!doctype html><html><head><meta charset="utf-8"><title>JiTA layout check</title><style>' +
    'html, body { margin: 0; padding: 0; } body { background: #fff; color: #172b4d; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", sans-serif; ' +
    'font-size: 14px; line-height: 1.42857142857143; }</style></head><body></body></html>';

// Runs in the page before the script: the GM_* functions over a store preset with `gm`, GM_addStyle putting a real
// <style> in, GM_info with the script's version, and every way out failing at once ($.ajax, fetch, GM_xmlhttpRequest;
// the browser itself resolves no host name). __hideIdb / __showIdb take window.indexedDB away while the script loads.
function prelude(gm, version, res) {
    const own = Object.prototype.hasOwnProperty, store = {};
    window.GM_getResourceText = (name) => (res && own.call(res, name) ? res[name] : null);   // the files fetched with the script
    const copy = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
    Object.keys(gm || {}).forEach((k) => { store[k] = copy(gm[k]); });
    let n = 0;
    window.__gm = store;
    window.GM_info = { script: { name: 'Jira Triage Assistant', version: version }, scriptHandler: 'Tampermonkey' };
    window.GM_getValue = (k, d) => (own.call(store, k) ? copy(store[k]) : d);
    window.GM_setValue = (k, v) => { store[k] = copy(v); };
    window.GM_addStyle = (css) => {
        const s = document.createElement('style');
        s.textContent = String(css);
        (document.head || document.documentElement).appendChild(s);
        return s;
    };
    window.GM_registerMenuCommand = () => ++n;
    window.GM_unregisterMenuCommand = () => {};
    window.GM_addValueChangeListener = () => ++n;
    window.GM_xmlhttpRequest = (d) => {
        setTimeout(() => {
            const r = { status: 0, statusText: '', readyState: 4, responseText: '', response: null, finalUrl: d && d.url, error: 'no network in the layout check' };
            if (d && d.onerror) { d.onerror(r); }
            if (d && d.onloadend) { d.onloadend(r); }
        }, 0);
        return { abort: () => {} };
    };
    window.fetch = () => Promise.reject(new TypeError('Failed to fetch: no network in the layout check'));
    const $ = window.jQuery, why = 'no network in the layout check';
    $.ajax = (url, opts) => {
        const o = (url && typeof url === 'object') ? url : (opts || {}), ctx = o.context || o, d = $.Deferred();
        const xhr = d.promise({ readyState: 4, status: 0, statusText: 'error', responseText: '', abort: () => xhr, getResponseHeader: () => null,
            getAllResponseHeaders: () => '', setRequestHeader: () => xhr, overrideMimeType: () => xhr });
        setTimeout(() => {
            if (o.error) { try { o.error.call(ctx, xhr, 'error', why); } catch (e) { /* the caller's */ } }
            d.rejectWith(ctx, [xhr, 'error', why]);
            if (o.complete) { try { o.complete.call(ctx, xhr, 'error'); } catch (e) { /* the caller's */ } }
        }, 0);
        return xhr;
    };
    const idb = Object.getOwnPropertyDescriptor(window, 'indexedDB');
    window.__hideIdb = () => { Object.defineProperty(window, 'indexedDB', { configurable: true, enumerable: true, get: () => undefined }); };
    window.__showIdb = () => { if (idb) { Object.defineProperty(window, 'indexedDB', idb); } else { delete window.indexedDB; } };
}

// Runs in the page after the script: what the views read locally comes from memory, and the measuring helpers.
function helpers() {
    const meta = {};
    JiTA.db.open = () => Promise.reject(new Error('no IndexedDB in the layout check'));
    JiTA.db.getMeta = (k) => Promise.resolve(Object.prototype.hasOwnProperty.call(meta, k) ? meta[k] : null);
    JiTA.db.setMeta = (k, v) => { meta[k] = v; return Promise.resolve(); };
    JiTA.db.getDefect = () => Promise.resolve(null);
    JiTA.db.countDefectsOnly = () => Promise.resolve(18342);
    JiTA.db.countEbr = () => Promise.resolve(2731);
    const box = (el) => {
        if (!el) { return null; }
        const r = el.getBoundingClientRect();
        return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width, h: r.height };
    };
    // Where an element's text ends: the right edge of its last line (for right-aligned text, its content edge).
    const textRight = (el) => {
        const rg = document.createRange();
        rg.selectNodeContents(el);
        const rs = rg.getClientRects();
        return rs.length ? rs[rs.length - 1].right : null;
    };
    const waitFor = (fn, what) => new Promise((resolve, reject) => {
        const until = Date.now() + 15000;
        (function poll() {
            let v = null;
            try { v = fn(); } catch (e) { v = null; }
            if (v) { resolve(v); } else if (Date.now() > until) { reject(new Error('timed out waiting for ' + what)); } else { setTimeout(poll, 20); }
        })();
    });
    // Lead duties without Confluence or VMS: the overlay's other reads answer at once, with nothing to say.
    const leadDuties = (qc) => {
        const L = JiTA.leadduty;
        L.apps.refresh = () => Promise.resolve(null);
        L.ledger.read = () => Promise.resolve({ prop: null, value: null });
        L.reminder.mount = () => {};
        L.qc.claimMonth = () => Promise.resolve(qc);
    };
    // A month of quality control for schogol: rows still to judge, one checked (Undo), one flagged and since resolved by
    // another Lead (no Undo, so its action cell is empty), one with no status, and a summary far too long for a line.
    const qcMonth = () => {
        const L = JiTA.leadduty, ym = L._prevYm(), me = 'schogol', at = (d) => ym + '-' + d + 'T10:00:00.000Z';
        const items = [
            { key: 'EBR-101234', kind: 'report', summary: 'Client crashes when warping to a bookmark inside a wormhole while the rest of the fleet is still in warp, ' +
                'and again on every relog until the cache folder is deleted by hand, which the player only found out after three days of trying everything else first', status: 'Attached', created: at('03'), actor: 'ISD Distillery' },
            { key: 'EDR-23456', kind: 'defect', summary: 'Overview columns reset', status: 'Closed', created: at('05'), actor: 'ISD Astaris' },
            { key: 'EBR-99887', kind: 'report', summary: 'Market orders vanish after a session change', status: 'Attached', created: at('07'), actor: 'ISD Byteghost of the very long display name' },
            { key: 'EBR-7', kind: 'report', summary: 'Moved or deleted since', status: '', created: at('08'), actor: 'ISD Newcomer' },
            { key: 'PLAT-512', kind: 'defect', summary: 'Launcher update loops at 99%', status: 'Open', created: at('09'), actor: 'ISD Midshipman' }
        ];
        const done = {
            'EDR-23456': { verdict: 'ok', by: me, at: at('20'), actor: 'ISD Astaris' },
            'EBR-99887': { verdict: 'flag', by: me, at: at('21'), actor: 'ISD Byteghost of the very long display name', note: 'Should have gone to EDR-1' }
        };
        const flags = { 'EBR-99887': { ym: ym, by: me, at: at('21'), note: 'Should have gone to EDR-1', kind: 'report', resolvedBy: 'solnichka', resolvedAt: at('25') } };
        const record = { roster: ['lookuptable', 'schogol', 'solnichka'], quota: 10, poolSize: 41, minDefects: 2, poolDefects: 7, assign: { schogol: items.map((i) => i.key) } };
        return { ym: ym, record: record, items: items, done: done, shared: true, ledgerValue: { v: 1, months: {}, done: { [ym]: done }, flags: flags } };
    };
    window.__lc = { box: box, textRight: textRight, waitFor: waitFor, leadDuties: leadDuties, qcMonth: qcMonth };
}

// A page with the script loaded in it, and nothing of JiTA running but what a view starts.
async function scriptPage(b, jq, src, gm, res) {
    const page = await b.page({ width: W, height: H });
    await page.load(PAGE_HTML);
    await page.evaluate(jq + '\n;void 0;\n//# sourceURL=jquery.min.js');
    const version = (/^\/\/ @version\s+(\S+)/m.exec(src) || [])[1] || '';
    await page.evaluate('(' + prelude.toString() + ')(' + JSON.stringify(gm || {}) + ', ' + JSON.stringify(version) + ', ' + JSON.stringify(res || {}) + ')');
    await page.evaluate('window.__hideIdb()');
    let threw = null;
    try { await page.evaluate(src + '\n;void 0;\n//# sourceURL=JiTA.user.js', 60000); } catch (e) { threw = e; }
    await page.evaluate('window.__showIdb()');
    if (threw) { throw new Error('the userscript did not load: ' + threw.message); }
    if (await page.evaluate('!!(window.JiTA && JiTA.worker && JiTA.worker._started)')) {
        throw new Error('the Jira boot went past its indexedDB check, so the page runs JiTA for real: find another way to keep it still');
    }
    await page.evaluate('(' + helpers.toString() + ')()');
    return page;
}

// GM storage as a Lead's browser has it: who they are (so Lead duties opens), and the changelog read (so no pill).
const LEAD = { accountId: 'acc-me', displayName: 'ISD BH Schogol', handle: 'schogol', isLead: true, at: 0 };
const gmFor = (src) => ({ leadDutyMe: LEAD, jitaChangelogSeen: (/^\/\/ @version\s+(\S+)/m.exec(src) || [])[1] || '' });

// ================= 1. Lead duties, Members =================
// Six members: a short note (one line high), a long public note, a long internal note, someone who left, someone not on
// the team page (the ?), a month before joining (-), and this month so far.
async function membersView() {
    const L = JiTA.leadduty, M = L.members, U = L.ui, { box, textRight, waitFor } = window.__lc;
    window.__lc.leadDuties(window.__lc.qcMonth());
    const cur = L._ym(), wins = M.window(cur);   // newest first
    const LONG = 'Cross trained to NEC and back again, runs the Tuesday training sessions, covers the late shift while Astaris is away, and asked to hear before any change to the rota';
    const people = [   // account, name, the months newest first (null: not in the group yet), this month so far
        ['acc-me', 'ISD BH Schogol', [12, 44, 51, 38, 40, 47], 6],
        ['acc-dist', 'ISD Distillery', [55, 61, 48, 70, 52, 66], 9],
        ['acc-ast', 'ISD Astaris', [23, 40, 34, 15, 0, null], 4],
        ['acc-byte', 'ISD Byteghost', [0, 0, 0, 3, 12, 8], 0],
        ['acc-new', 'ISD Newcomer With A Rather Long Display Name', [104, null, null, null, null, null], 31],
        ['acc-mid', 'ISD Midshipman', [0, 0, 0, 0, 2, 0], null]
    ];
    const act = { v: 1, frozen: {}, a: {}, g: { 'acc-ast': { [wins[2]]: 4 } }, crawl: {}, roster: { at: L._bounds(wins[0]).end + 'T00:10:00.000Z', n: {} } };
    wins.forEach((ym) => { act.frozen[ym] = { at: L._bounds(ym).end + 'T00:10:00.000Z', by: 'schogol', n: people.length }; });
    people.forEach(([acc, name, months]) => {
        act.roster.n[acc] = name;
        months.forEach((n, i) => { if (n !== null) { (act.a[acc] = act.a[acc] || {})[wins[i]] = n; } });
    });
    const HEADER = ['Name', 'Defects Created', 'Defects Resolved', 'Reports Attached', 'Reports Trashed', 'Reports Reassigned', 'Total Actioned', 'Extra Credits', 'Credits Earned'];
    const counted = people.filter((p) => p[3] !== null);
    const live = { ym: cur, computedAt: new Date().toISOString(), header: HEADER, rows: {}, nameToAcc: {}, memberAccounts: {},
        table: counted.map((p) => [p[1], 0, 0, p[3], 0, 0, p[3], 0, 0]).concat([['Total', 0, 0, 0, 0, 0, 0, 0, 0]]) };
    counted.forEach((p) => { live.nameToAcc[p[1]] = p[0]; live.rows[p[1]] = { created: 0, resolved: 0, attached: p[3], trashed: 0, reassigned: 0 }; });
    const mem = { v: 1, m: {
        'acc-dist': { note: LONG, by: 'schogol', at: '2026-11-02' },
        'acc-byte': { role: M.LEFT, by: 'lookuptable', at: '2026-10-30' },
        'acc-new': { note: 'New in October', by: 'solnichka', at: '2026-10-12' }
    } };
    const team = { ranks: { 'acc-me': 'Lead', 'acc-dist': 'Senior', 'acc-ast': 'Bug Hunter', 'acc-mid': 'Rookie' }, names: {},
        notes: { 'acc-me': '<p>Founder</p>', 'acc-ast': '<p />' }, nameNotes: {}, stuck: {}, n: 4, tables: 1, version: 12 };
    const inotes = { v: 1, m: {
        'acc-ast': { t: 'Asked for a break until December', by: 'schogol', at: '2026-11-03' },
        'acc-dist': { t: 'Mentor', by: 'schogol', at: '2026-10-01' },
        'acc-mid': { t: LONG, by: 'lookuptable', at: '2026-10-20' }
    } };
    M.gather = () => Promise.resolve({ act: act, mem: mem, live: live, cur: cur, actVersion: 3, memVersion: 5, missing: [] });
    M.team = () => Promise.resolve(team);
    M.readInternal = () => Promise.resolve({ value: inotes, version: 2 });
    U.open('members');
    await waitFor(() => document.querySelectorAll('#ld-body .ld-mrow:not(.ld-mhead)').length === people.length, 'the member rows');
    const cells = (row) => Array.prototype.map.call(row.children, (el) => ({ cls: el.className, box: box(el), sw: el.scrollWidth, cw: el.clientWidth,
        tr: el.tagName === 'SELECT' ? null : textRight(el), text: el.tagName === 'SELECT' ? el.value : el.textContent }));
    const head = document.querySelector('#ld-body .ld-mhead');
    return { head: cells(head),
        rows: Array.prototype.map.call(document.querySelectorAll('#ld-body .ld-mrow:not(.ld-mhead)'), (r) => ({ key: r.getAttribute('data-key'), box: box(r), cells: cells(r) })) };
}
function membersChecks(m) {
    const has = (c, cls) => (' ' + c.cls + ' ').indexOf(' ' + cls + ' ') >= 0;
    const pub = (cells) => cells.filter((c) => has(c, 'ld-mnote') && !has(c, 'ld-minote'))[0];
    const inn = (cells) => cells.filter((c) => has(c, 'ld-minote'))[0];
    const nums = (cells) => cells.filter((c) => has(c, 'ld-mnum'));
    const row = (key) => m.rows.filter((r) => r.key === key)[0];
    ok('Members: six members under a header of 14 columns, each row with as many', m.rows.length === 6 && m.head.length === 14 &&
        m.rows.every((r) => r.cells.length === 14) && !!pub(m.head) && !!inn(m.head) && nums(m.head).length === 7,
        m.rows.length + ' rows, header ' + m.head.map((c) => c.cls).join(' | '));
    if (m.rows.length !== 6 || m.head.length !== 14 || !m.rows.every((r) => r.cells.length === 14) || !pub(m.head) || !inn(m.head)) { return; }
    let off = [];
    m.rows.forEach((r) => {
        if (!near(pub(r.cells).box.l, pub(m.head).box.l)) { off.push(r.key + ' public note at x ' + r1(pub(r.cells).box.l) + ', header at ' + r1(pub(m.head).box.l)); }
        if (!near(inn(r.cells).box.l, inn(m.head).box.l)) { off.push(r.key + ' internal note at x ' + r1(inn(r.cells).box.l) + ', header at ' + r1(inn(m.head).box.l)); }
    });
    ok('Members: in every row the public and the internal note start where their headers do', !off.length, off.join('; '));
    const widths = [pub(m.head), inn(m.head)].concat(...m.rows.map((r) => [pub(r.cells), inn(r.cells)])).map((c) => c.box.w);
    ok('Members: the two note columns are as wide as each other in every row and in the header', spread(widths) <= PX && widths[0] > 40,
        'widths ' + widths.map(r1).join(', '));
    // Against the header's column rather than its text: a header in a wider font than Windows' can run past its cell.
    off = [];
    m.rows.forEach((r) => {
        nums(r.cells).forEach((c, i) => {
            const h = nums(m.head)[i];
            if (!near(c.tr, h.box.r) || !near(c.box.r, h.box.r)) { off.push(r.key + ' "' + c.text + '" ends at x ' + r1(c.tr) + ', the ' + h.text + ' column at ' + r1(h.box.r)); }
        });
    });
    ok('Members: each month\'s numbers end at the right edge of its header\'s column, this month so far too', !off.length, off.slice(0, 6).join('; '));
    off = [];
    m.rows.forEach((r) => {
        r.cells.forEach((c, i) => { if (!near(c.box.l, m.head[i].box.l)) { off.push(r.key + ' ' + c.cls + ' at x ' + r1(c.box.l) + ', its header at ' + r1(m.head[i].box.l)); } });
    });
    ok('Members: every column of every row starts where its header does', !off.length, off.slice(0, 6).join('; '));
    const one = row('acc-me'), longs = [[row('acc-dist'), pub], [row('acc-mid'), inn]];
    const bad = longs.filter(([r, which]) => !r || !(which(r.cells).sw > which(r.cells).cw + 20) || !near(r.box.h, one.box.h))
        .map(([r, which]) => r ? (r.key + ': its note ' + which(r.cells).sw + ' px wide in ' + which(r.cells).cw + ', the row ' + r1(r.box.h) + ' px high against ' + r1(one.box.h)) : 'a row is missing');
    ok('Members: a long note is cut short, and its row is as tall as a one-line row', !!one && !bad.length, bad.join('; '));
}

// ================= 2. The result cards in the Triage Assistant's sidebar grid =================
// Six cards in a 400 px list: long and short summaries side by side, one with no date, one whose status is far too long.
async function cardsView() {
    const { box } = window.__lc;
    JiTA.ui.injectCss();
    const $g = $('<div id="jita-side-group"></div>').css({ width: '400px', margin: '20px' }).appendTo(document.body);
    const $ul = $('<ul id="jita-sd-list"></ul>').appendTo($g);
    [
        { key: 'EDR-48213', pct: 91, status: 'Open', created: '2026-06-12T10:00:00.000+0000', excHit: 'exact',
            summary: 'Ships warping to a bookmark inside a wormhole land 200 km off grid, and the overview keeps showing the old system until a session change' },
        { key: 'EDR-3', pct: 74, status: 'Ready for Deployment', created: '2025-03-06T10:00:00.000+0000', summary: 'Short' },
        { key: 'EO-777', pct: 63, status: 'Closed', resolution: 'Fixed', created: null, summary: 'A defect with no created date at all' },
        { key: 'PLAT-31', pct: 58, status: 'Waiting for the next launcher build to reach the test servers and be verified there by QA', created: '2026-10-01T10:00:00.000+0000',
            staleNote: 'fixed 4 months before this report', summary: 'Launcher update loops at 99%' },
        { key: 'EDR-91', pct: 42, status: 'In Progress', created: '2026-09-20T10:00:00.000+0000',
            summary: 'The fitting window drops a module when it is dragged onto an offline slot while the ship is docked in a citadel' },
        { key: 'EDR-1204', pct: 37, status: 'Blocked', created: '2026-01-02T10:00:00.000+0000', summary: 'Small' }
    ].forEach((r) => { JiTA.ui._item(r).appendTo($ul); });
    const px = (v) => parseFloat(v) || 0;
    return { list: box(document.getElementById('jita-sd-list')), cards: Array.prototype.map.call(document.querySelectorAll('#jita-side-group #jita-sd-list > li'), (li) => {
        const cs = getComputedStyle(li), f = li.querySelector('.jita-foot'), fs = f && getComputedStyle(f), d = li.querySelector('.jita-foot-date');
        return { key: li.getAttribute('data-jita-key'), box: box(li), padR: px(cs.paddingRight) + px(cs.borderRightWidth), padB: px(cs.paddingBottom) + px(cs.borderBottomWidth),
            foot: f ? { box: box(f), padT: px(fs.paddingTop), lh: px(fs.lineHeight), kids: Array.prototype.map.call(f.children, (k) => ({ cls: k.className, box: box(k) })) } : null,
            date: d ? box(d) : null };
    }) };
}
function cardsChecks(m) {
    const cards = m.cards, lefts = [];
    cards.forEach((c) => { if (!lefts.some((l) => near(l, c.box.l))) { lefts.push(c.box.l); } });
    ok('Cards: six cards in two columns of a ' + Math.round(m.list.w) + ' px list', cards.length === 6 && lefts.length === 2 && cards.every((c) => c.foot),
        cards.length + ' cards at x ' + cards.map((c) => r1(c.box.l)).join(', '));
    if (cards.length !== 6 || !cards.every((c) => c.foot)) { return; }
    let off = cards.filter((c) => !(c.foot.box.h - c.foot.padT <= c.foot.lh + PX) || c.foot.kids.some((k) => !(k.box.h <= c.foot.lh + PX)))
        .map((c) => c.key + ': footer ' + r1(c.foot.box.h) + ' px high (' + c.foot.padT + ' px of it padding, lines ' + c.foot.lh + ' px)');
    ok('Cards: every footer is one line high, a long status cut short rather than wrapped', !off.length, off.join('; '));
    const rows = [];
    cards.forEach((c) => { const row = rows.filter((x) => near(x[0].box.t, c.box.t))[0]; if (row) { row.push(c); } else { rows.push([c]); } });
    off = [];
    rows.forEach((row) => {
        if (spread(row.map((c) => c.foot.box.b)) > PX) { off.push(row.map((c) => c.key + ' footer ends at y ' + r1(c.foot.box.b)).join(', ')); }
        row.forEach((c) => { if (!near(c.foot.box.b, c.box.b - c.padB)) { off.push(c.key + ' footer ends at y ' + r1(c.foot.box.b) + ', the card at ' + r1(c.box.b - c.padB)); } });
    });
    ok('Cards: the footers of a row share one bottom, the bottom of their cards', rows.length === 3 && !off.length, rows.length + ' rows; ' + off.join('; '));
    const dated = cards.filter((c) => c.date);
    off = dated.filter((c) => !near(c.date.r, c.box.r - c.padR)).map((c) => c.key + ' date ends at x ' + r1(c.date.r) + ', the card at ' + r1(c.box.r - c.padR));
    ok('Cards: the date ends at the right edge of its card', dated.length === 5 && !off.length, dated.length + ' dated; ' + off.join('; '));
}

// ================= 2b. The hover card of a result card =================
// The Triage Assistant docked at the right of the page, six cards in two columns. The card of each stands left of the
// whole panel (never over the other column), comes a moment after the pointer came to rest, takes no pointer until its
// row is clicked, and a pinned one carries the row's buttons. Events are dispatched as the browser would send them.
async function cardTipView() {
    const { box } = window.__lc, wait = (ms) => new Promise((r) => setTimeout(r, ms)), U = JiTA.ui;
    let escSeen = 0;
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape') { escSeen++; } });   // what a JiTA window behind would hear
    window.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('a')) { e.preventDefault(); } });   // after the rows heard it: no link is followed
    U.injectCss();
    document.body.insertAdjacentHTML('beforeend', '<div id="page-under" style="position: absolute; left: 0; top: 0; width: 960px; height: 900px;">the issue</div>');
    const $g = $('<div id="jita-side-group"></div>').css({ position: 'absolute', right: '20px', top: '20px', width: '400px' }).appendTo(document.body);
    const $ul = $('<ul id="jita-sd-list"></ul>').appendTo($g);
    const long = new Array(260).join('Steps to reproduce: warp to the bookmark, wait for the session change, open the overview. ');
    [
        { key: 'EDR-48213', pct: 91, status: 'Open', created: '2026-06-12T10:00:00.000+0000', summary: 'Ships warping to a bookmark inside a wormhole land 200 km off grid', description: 'The first one.' },
        { key: 'EDR-3', pct: 74, status: 'Ready for Deployment', created: '2025-03-06T10:00:00.000+0000', summary: 'Short', description: long },
        { key: 'EO-777', pct: 63, status: 'Closed', resolution: 'Fixed', created: null, summary: 'A defect with no created date at all', description: 'The third one.' },
        { key: 'PLAT-31', pct: 58, status: 'In Test', created: '2026-10-01T10:00:00.000+0000', summary: 'Launcher update loops at 99%', description: 'The fourth one.' },
        { key: 'EDR-91', pct: 42, status: 'In Progress', created: '2026-09-20T10:00:00.000+0000', summary: 'The fitting window drops a module', description: 'The fifth one.' },
        { key: 'EDR-1204', pct: 37, status: 'Blocked', created: '2026-01-02T10:00:00.000+0000', summary: 'Small', description: 'The sixth one.' }
    ].forEach((r, i) => { const $li = U._item(r).appendTo($ul); if (i === 0) { U._hideButton(r.key).appendTo($li); } });
    const lis = Array.prototype.slice.call(document.querySelectorAll('#jita-sd-list > li'));
    const keyOf = (li) => li.getAttribute('data-jita-key'), sum = (li) => li.querySelector('.jita-sd-sum');
    const tip = () => document.getElementById('jita-sd-tip');
    const up = () => { const t = tip(); return !!t && getComputedStyle(t).display !== 'none'; };
    const title = () => (up() ? tip().querySelector('.jita-sd-tip-title').textContent : '');
    const has = (c) => !!tip() && tip().classList.contains(c);
    const over = (el) => el.dispatchEvent(new MouseEvent('mouseenter'));
    const out = (el) => el.dispatchEvent(new MouseEvent('mouseleave'));
    const down = (el) => el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }));
    const press = (el) => { down(el); el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })); };
    const esc = () => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    // What the pointer would reach in the middle of the card's heading: the card, or what lies under it.
    const atTip = () => { const b = box(tip()), e = document.elementFromPoint(b.l + b.w / 2, b.t + Math.min(b.h / 2, 30)); return !e ? null : (tip().contains(e) ? 'card' : (e.id || e.tagName)); };
    const acts = () => Array.prototype.map.call(tip().querySelectorAll('.jita-sd-tip-act'), (b) => ({ text: b.textContent, title: b.title, off: b.disabled }));
    const SHOW = U.TIP_SHOW_MS, HIDE = U.TIP_HIDE_MS, WATCH = U.TIP_WATCH_MS;
    let shows = 0;
    const show0 = U._showTip;
    U._showTip = function () { shows++; return show0.apply(this, arguments); };
    const m = { panel: box($g[0]), list: box($ul[0]), vh: window.innerHeight, hovers: [] };

    // the pointer crossing three cards
    over(lis[0]); await wait(40); out(lis[0]); over(lis[1]); await wait(40); out(lis[1]); over(lis[3]); await wait(40); out(lis[3]);
    await wait(SHOW + HIDE + 60);
    m.crossed = { shows: shows, up: up() };

    // resting on a card of the left column, one of the right, and the last
    for (const i of [0, 3, 5]) {
        over(lis[i]);
        await wait(SHOW - 70);
        const early = up();
        await wait(70 + 60);
        const t = tip(), cs = t ? getComputedStyle(t) : null;
        const h = { key: keyOf(lis[i]), early: early, up: up(), tip: box(t), row: box(lis[i]), width: cs && cs.width, pointer: cs && cs.pointerEvents, side: has('jita-sd-tip-side'), pinned: has('jita-sd-tip-pinned'),
            bar: !!(t && t.querySelector('.jita-sd-tip-bar')), at: up() ? atTip() : null, title: title() };
        out(lis[i]);
        await wait(HIDE - 70);
        h.late = up();
        await wait(70 + 60);
        h.after = up();
        m.hovers.push(h);
    }

    // a click pins: the card of the second card (right column, a long description)
    let attached = 0;
    const att = lis[1].querySelector('.jita-sd-link');
    att.addEventListener('click', () => { attached++; att.classList.add('jita-sd-linking'); att.textContent = '...'; }, true);   // the row's own Attach, standing in for the real one
    press(sum(lis[1]));
    await wait(40);
    let t = tip();
    if (!t || !up()) { m.pin = { up: false }; return m; }   // nothing was pinned: the checks say so
    const bar = t.querySelector('.jita-sd-tip-bar'), a = t.querySelector('.jita-sd-tip-title a'), x = t.querySelector('.jita-sd-tip-x');
    if (!bar) { m.pin = { up: true, pinned: has('jita-sd-tip-pinned'), pointer: getComputedStyle(t).pointerEvents, at: atTip(), title: title() }; return m; }
    m.pin = { up: up(), pinned: has('jita-sd-tip-pinned'), side: has('jita-sd-tip-side'), at: atTip(), pointer: getComputedStyle(t).pointerEvents, tip: box(t), row: box(lis[1]), title: title(),
        bar: box(bar), x: box(x), xText: x ? x.textContent : '', acts: acts(), actBox: box(t.querySelector('.jita-sd-tip-act')),
        link: a ? { text: a.textContent, href: a.getAttribute('href'), target: a.getAttribute('target'), rel: a.getAttribute('rel') } : null,
        sh: t.scrollHeight, ch: t.clientHeight, inner: parseFloat(getComputedStyle(t).height) || 0, top: parseFloat(getComputedStyle(t).borderTopWidth) || 0 };
    t.scrollTop = 400;
    await wait(30);
    m.pin.scrolled = { top: t.scrollTop, bar: box(bar), tip: box(t), under: (function () { const b = box(bar), e = document.elementFromPoint(b.l + 20, b.t + b.h / 2); return !!e && bar.contains(e); })() };
    t.scrollTop = 0;
    over(lis[4]); await wait(SHOW + 60);
    m.pin.afterHover = title();
    out(lis[4]); out(lis[1]); await wait(HIDE + 60);
    m.pin.afterLeave = up();
    const act = tip().querySelector('.jita-sd-tip-act');
    if (act) { act.click(); }
    m.pin.attached = attached; m.pin.actsAfter = acts(); m.pin.stillUp = up() && has('jita-sd-tip-pinned');
    att.classList.remove('jita-sd-linking'); att.classList.add('jita-sd-linked'); att.textContent = 'attached';
    await wait(WATCH + 150);
    m.pin.followed = acts();
    down(tip().querySelector('.jita-sd-tip-desc'));
    m.pin.inside = up();

    // letting go
    esc();
    m.esc = { up: up(), heard: escSeen };
    esc();
    m.esc.heardAfter = escSeen;
    press(sum(lis[0])); await wait(40);
    m.again = { up: up(), title: title(), acts: up() ? acts() : [] };
    down(document.getElementById('page-under'));
    m.outside = up();
    press(sum(lis[0])); await wait(40);
    const first = up();
    press(sum(lis[0])); await wait(40);
    m.same = { first: first, second: up() };
    press(sum(lis[0])); await wait(40);
    press(sum(lis[4])); await wait(40);
    m.other = { up: up(), pinned: has('jita-sd-tip-pinned'), title: title(), tip: box(tip()) || {}, row: box(lis[4]) };
    esc();

    // what pins nothing
    press(lis[2].querySelector('a')); await wait(40);
    m.own = { link: up() };
    press(lis[2].querySelector('.jita-sd-link')); await wait(40);
    m.own.attach = up();
    const rg = document.createRange();
    rg.selectNodeContents(sum(lis[2]));
    window.getSelection().removeAllRanges(); window.getSelection().addRange(rg);
    press(sum(lis[2])); await wait(40);
    m.own.marked = up();
    window.getSelection().removeAllRanges();

    // a pinned card whose row leaves the page
    press(sum(lis[5])); await wait(40);
    const wasUp = up();
    lis[5].parentNode.removeChild(lis[5]);
    await wait(WATCH + 150);
    m.gone = { before: wasUp, after: up() };
    return m;
}
function cardTipChecks(m) {
    const GAP = 10, hs = m.hovers || [], p = m.pin || {}, bad = (f) => hs.filter((h) => !f(h)).map((h) => h.key);
    ok('Hover card: the pointer crossing three cards shows none', !!m.crossed && m.crossed.shows === 0 && !m.crossed.up, JSON.stringify(m.crossed));
    ok('Hover card: resting on a card, it is not there 70 ms before the wait is over, and is after it', hs.length === 3 && !bad((h) => !h.early && h.up).length, JSON.stringify(hs.map((h) => [h.key, h.early, h.up])));
    if (hs.length !== 3 || hs.some((h) => !h.tip || !h.up)) { return; }
    ok('Hover card: from either column it stands left of the whole Triage Assistant panel, 10 px clear of it', !bad((h) => near(h.tip.r, m.panel.l - GAP)).length,
        hs.map((h) => h.key + ' ends at x ' + r1(h.tip.r) + ', its card starts at ' + r1(h.row.l)).join('; ') + '; the panel starts at ' + r1(m.panel.l));
    ok('Hover card: ...level with its card', !bad((h) => near(h.tip.t, h.row.t)).length, hs.map((h) => h.key + ' at y ' + r1(h.tip.t) + ', its card at ' + r1(h.row.t)).join('; '));
    ok('Hover card: ...in its usual look, 420 px wide, with its own issue in the heading', !bad((h) => h.width === '420px' && !h.side && h.title.indexOf(h.key + ' - ') === 0).length, hs.map((h) => h.key + ': ' + h.width + (h.side ? ', narrow' : '') + ', "' + h.title.slice(0, 20) + '"').join('; '));
    ok('Hover card: ...not pinned, and it takes no pointer: what lies under it is reached through it', !bad((h) => !h.pinned && !h.bar && h.pointer === 'none' && h.at === 'page-under').length,
        hs.map((h) => h.key + ': ' + h.pointer + ', the pointer reaches ' + h.at + (h.pinned ? ', pinned' : '')).join('; '));
    ok('Hover card: ...still there 70 ms before its wait to go is over, gone after it', !bad((h) => h.late && !h.after).length, JSON.stringify(hs.map((h) => [h.key, h.late, h.after])));
    ok('Pinned card: a click on a card pins its hover card, which then takes the pointer', p.up === true && p.pinned === true && p.pointer === 'auto' && p.at === 'card' && p.title.indexOf('EDR-3 - ') === 0,
        JSON.stringify([p.up, p.pinned, p.pointer, p.at, String(p.title).slice(0, 12)]));
    if (!p.up || !p.tip || !p.bar || !p.x) { ok('Pinned card: it has its bar', false, JSON.stringify([!!p.tip, !!p.bar, !!p.x])); return; }
    ok('Pinned card: it stands where the hovered one would, in the usual look', near(p.tip.r, m.panel.l - GAP) && near(p.tip.t, p.row.t) && !p.side, 'ends at x ' + r1(p.tip.r) + ', y ' + r1(p.tip.t) + ', its card at y ' + r1(p.row.t));
    ok('Pinned card: its bar has the card\'s Attach, saying what that says on hover, and an x at the right end', p.acts.length === 1 && p.acts[0].text === 'Attach' && p.acts[0].title === 'Link this bug report as a duplicate of EDR-3' && !p.acts[0].off &&
        p.xText === String.fromCharCode(215) && p.x.r <= p.bar.r + PX && p.x.r > p.bar.r - 4 && p.actBox && p.actBox.l >= p.bar.l - PX && p.actBox.r < p.x.l, JSON.stringify([p.acts, r1(p.x.r), r1(p.bar.r)]));
    ok('Pinned card: its key is a link to the issue that opens in a new tab', !!p.link && p.link.text === 'EDR-3' && p.link.href === '/browse/EDR-3' && p.link.target === '_blank' && p.link.rel === 'noopener', JSON.stringify(p.link));
    ok('Pinned card: a long description fills no more than 60% of the window\'s height, and scrolls', near(p.inner, m.vh * 0.6) && p.sh > p.ch + 400, r1(p.inner) + ' px of it in a ' + m.vh + ' px window, ' + p.sh + ' px of text in ' + p.ch);
    ok('Pinned card: ...the bar stays at its top while the text scrolls under it, and still takes the pointer', !!p.scrolled && p.scrolled.top === 400 && near(p.scrolled.bar.t, p.scrolled.tip.t + p.top) && near(p.bar.t, p.tip.t + p.top) && p.scrolled.under,
        JSON.stringify(p.scrolled && [p.scrolled.top, r1(p.scrolled.bar.t), r1(p.scrolled.tip.t), p.scrolled.under]) + ', before ' + r1(p.bar.t) + ' in ' + r1(p.tip.t));
    ok('Pinned card: hovering another card changes nothing, and leaving the cards neither', p.afterHover === p.title && p.afterLeave === true, String(p.afterHover).slice(0, 20) + ' / ' + p.afterLeave);
    ok('Pinned card: its Attach presses the card\'s own, once, and says at once what that says now (busy: off)', p.attached === 1 && p.stillUp && p.actsAfter.length === 1 && p.actsAfter[0].text === '...' && p.actsAfter[0].off,
        JSON.stringify([p.attached, p.stillUp, p.actsAfter]));
    ok('Pinned card: ...and follows what it says later', p.followed.length === 1 && p.followed[0].text === 'attached' && p.followed[0].off, JSON.stringify(p.followed));
    ok('Pinned card: a press inside it keeps it', p.inside === true);
    ok('Pinned card: Esc lets go of it and is heard by nothing else; with none pinned, Esc is left to the page', !!m.esc && m.esc.up === false && m.esc.heard === 0 && m.esc.heardAfter === 1, JSON.stringify(m.esc));
    ok('Pinned card: the first card\'s has its Attach and its Hide (an icon, named by its hover text)', !!m.again && m.again.up && m.again.title.indexOf('EDR-48213 - ') === 0 && m.again.acts.map((b) => b.text).join('|') === 'Attach|Hide' &&
        m.again.acts[1].title === 'Hide EDR-48213 from suggestions for a while', JSON.stringify(m.again));
    ok('Pinned card: a press elsewhere on the page lets go', m.outside === false);
    ok('Pinned card: a click on the same card again lets go', !!m.same && m.same.first === true && m.same.second === false, JSON.stringify(m.same));
    ok('Pinned card: a click on another card pins that one, level with it', !!m.other && m.other.up && m.other.pinned && m.other.title.indexOf('EDR-91 - ') === 0 && near(m.other.tip.t, m.other.row.t) && near(m.other.tip.r, m.panel.l - GAP),
        JSON.stringify(m.other && [m.other.up, m.other.pinned, m.other.title.slice(0, 12), r1(m.other.tip.t), r1(m.other.row.t)]));
    ok('Pinned card: a click on a card\'s key link, on its Attach, or one that marked its text pins nothing', !!m.own && m.own.link === false && m.own.attach === false && m.own.marked === false, JSON.stringify(m.own));
    ok('Pinned card: one whose card left the page goes by itself', !!m.gone && m.gone.before === true && m.gone.after === false, JSON.stringify(m.gone));
}

// ================= 3. Settings =================
// Every tab clicked in turn: the box, and every tab button, measured with each open.
async function settingsView() {
    const { box } = window.__lc;
    JiTA.menu.open();
    const menu = document.getElementById('jita-menu'), tabs = Array.prototype.slice.call(menu.querySelectorAll('.jita-menu-tab'));
    const states = tabs.map((t) => {
        t.click();
        return { open: (menu.querySelector('.jita-menu-tab.on') || {}).textContent || '', box: box(menu), tabs: tabs.map(box) };
    });
    return { names: tabs.map((t) => t.getAttribute('data-tab')), labels: tabs.map((t) => t.textContent), states: states };
}
function settingsChecks(m) {
    const st = m.states;
    ok('Settings: a Lead has its five tabs, each opening when clicked', m.names.join(',') === 'features,triage,responses,lead,about' &&
        st.length === 5 && st.every((s, i) => s.open === m.labels[i]), m.names.join(',') + ' / opened ' + st.map((s) => s.open).join(','));
    if (!st.length) { return; }
    ok('Settings: the box keeps its width and height on every tab', spread(st.map((s) => s.box.w)) <= PX && spread(st.map((s) => s.box.h)) <= PX,
        st.map((s) => s.open + ' ' + r1(s.box.w) + 'x' + r1(s.box.h)).join(', '));
    const off = [];
    st[0].tabs.forEach((t, i) => {
        if (spread(st.map((s) => s.tabs[i].l)) > PX || spread(st.map((s) => s.tabs[i].w)) > PX) {
            off.push(m.names[i] + ' at x ' + st.map((s) => r1(s.tabs[i].l)).join('/') + ', ' + st.map((s) => r1(s.tabs[i].w)).join('/') + ' wide');
        }
    });
    ok('Settings: the tab buttons keep their places whichever tab is open', !off.length, off.join('; '));
}

// ================= 4. Lead duties, Quality control =================
async function qcView() {
    const U = JiTA.leadduty.ui, { box, waitFor } = window.__lc, month = window.__lc.qcMonth();
    window.__lc.leadDuties(month);
    U.open('qc');
    await waitFor(() => document.querySelectorAll('#ld-body .ld-row.ld-qc').length === month.items.length, 'the quality control rows');
    return Array.prototype.map.call(document.querySelectorAll('#ld-body .ld-row.ld-qc'), (r) => {
        const q = (s) => r.querySelector(s), sum = q('.ld-sum');
        return { key: r.getAttribute('data-key'), done: r.classList.contains('done'), buttons: r.querySelectorAll('.ld-act button').length,
            key_: box(q('.ld-key')), sum: box(sum), st: box(q('.ld-stcol')), who: box(q('.ld-who')), act: box(q('.ld-act')),
            sumSw: sum.scrollWidth, sumCw: sum.clientWidth };
    });
}
function qcChecks(rows) {
    const n = (b) => rows.filter((r) => r.buttons === b).length;
    ok('Quality control: rows still to judge, checked, and flagged with nothing left to do, drawn with every column', rows.length === 5 && n(2) === 3 && n(1) === 1 && n(0) === 1 &&
        rows.every((r) => r.key_ && r.sum && r.st && r.who && r.act), rows.map((r) => r.key + ':' + r.buttons + (r.st ? '' : ' (no status column)')).join(', '));
    if (rows.length !== 5) { return; }
    const off = [];
    [['key', 'key_'], ['status', 'st'], ['handler', 'who']].forEach(([name, k]) => {
        if (!rows.every((r) => r[k]) || spread(rows.map((r) => r[k].l)) > PX) {
            off.push(name + ' at x ' + rows.map((r) => r.key + ' ' + (r[k] ? r1(r[k].l) : 'none')).join(', '));
        }
    });
    ok('Quality control: the key, status and handler columns start at the same x on every row, open or checked', !off.length, off.join('; '));
    ok('Quality control: the action column keeps its width on a row with no buttons', rows.every((r) => r.act) && spread(rows.map((r) => r.act.w)) <= PX && rows[0].act.w > 0,
        rows.map((r) => r.key + ' ' + (r.act ? r1(r.act.w) : 'none')).join(', '));
    const long = rows.filter((r) => r.key === 'EBR-101234')[0], short = rows.filter((r) => r.key === 'EDR-23456')[0];
    ok('Quality control: a long summary is cut to one line', !!long && !!short && long.sumSw > long.sumCw + 20 && near(long.sum.h, short.sum.h),
        long && short ? (long.sumSw + ' px of text in ' + long.sumCw + ', ' + r1(long.sum.h) + ' px high against ' + r1(short.sum.h)) : 'a row is missing');
}

// ================= 5. Lead duties, every tab =================
// Every tab clicked in turn, each with what the fixtures give it (five quality control rows, an empty Follow-ups, the
// wiki and the members unreadable): the window, the tab buttons and the content area, measured with each open. Before
// v3.53.9 the window was as high as the open tab's content and stood in the middle of the page, so the tabs moved.
async function ldTabsView() {
    const U = JiTA.leadduty.ui, { box } = window.__lc;
    window.__lc.leadDuties(window.__lc.qcMonth());
    U.open('wiki');
    const menu = document.getElementById('jita-menu'), tabs = Array.prototype.slice.call(menu.querySelectorAll('.ld-tab'));
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const states = [];
    for (const t of tabs) {
        t.click();
        await wait(300);   // what each tab reads answers at once or fails at once (no network here)
        const body = document.getElementById('ld-body'), top = body.getBoundingClientRect().top;
        // How far the tab's own content reaches (its scrollHeight is the area's height while the content is shorter).
        const content = Array.prototype.reduce.call(body.children, (m, c) => Math.max(m, c.getBoundingClientRect().bottom - top), 0);
        states.push({ tab: t.getAttribute('data-tab'), on: t.classList.contains('on'), box: box(menu), tabs: tabs.map(box), body: box(body), content: Math.round(content) });
    }
    // Then the Applications list, long enough to scroll, and a Members tab after it (the list's fill must not stay on).
    const L = JiTA.leadduty, people = [];
    for (let i = 0; i < 40; i++) { people.push({ id: 'A' + i, name: 'ISD Applicant ' + i, url: '#', state: 'Pending', applied: '2026-11-01' }); }
    L.apps.list = () => Promise.resolve({ ok: true, items: people });
    L.apps.adopt = () => Promise.resolve(null);
    L.apps.detail = () => new Promise(() => {});   // the application stays "Loading"
    const tab = (name) => tabs.filter((t) => t.getAttribute('data-tab') === name)[0];
    tab('apps').click();
    await wait(300);
    const body = document.getElementById('ld-body'), wrap = body.querySelector('.ld-apps-wrap'), list = body.querySelector('.ld-apps-list');
    const apps = { box: box(menu), body: box(body), wrap: box(wrap), padB: parseFloat(getComputedStyle(body).paddingBottom),
        rows: list ? list.children.length : 0, listSh: list ? list.scrollHeight : 0, listCh: list ? list.clientHeight : 0, bodyOver: body.scrollHeight - body.clientHeight };
    tab('members').click();
    await wait(300);
    apps.after = { fill: body.classList.contains('ld-fill'), overflow: getComputedStyle(body).overflowY };
    // A count on a tab, as a ledger read puts it there: the tab is as wide in bold (open) as not.
    const open = {};
    for (let i = 0; i < 12; i++) { open['EBR-' + i] = { ym: L._prevYm(), by: 'schogol', at: '2026-11-0' + (i % 9 + 1) + 'T10:00:00Z', note: 'x' }; }
    L.ui._tabCount({ v: 1, months: {}, done: {}, flags: open });
    const fl = tab('flags'), widths = [];
    fl.classList.remove('on'); widths.push(fl.getBoundingClientRect().width);
    fl.classList.add('on'); widths.push(fl.getBoundingClientRect().width);
    fl.classList.remove('on');
    const count = { text: fl.textContent, widths: widths };
    return { vh: window.innerHeight, states: states, apps: apps, count: count };
}
function ldTabsChecks(m) {
    const st = m.states;
    ok('Lead duties: its five tabs, each opening when clicked', st.length === 5 && st.map((s) => s.tab).join(',') === 'wiki,qc,flags,apps,members' && st.every((s) => s.on),
        st.map((s) => s.tab + (s.on ? '' : ' (not opened)')).join(','));
    if (!st.length) { return; }
    ok('Lead duties: the tabs hold contents of different heights (so the next checks measure something)', spread(st.map((s) => s.content)) > 50,
        st.map((s) => s.tab + ' ' + s.content).join(', '));
    ok('Lead duties: the window keeps its place and its size on every tab', spread(st.map((s) => s.box.t)) <= PX && spread(st.map((s) => s.box.h)) <= PX && spread(st.map((s) => s.box.w)) <= PX,
        st.map((s) => s.tab + ' top ' + r1(s.box.t) + ', ' + r1(s.box.w) + 'x' + r1(s.box.h)).join('; '));
    ok('...as high as the most a JiTA window takes, 82% of the page', Math.abs(st[0].box.h - 0.82 * m.vh) <= 3, r1(st[0].box.h) + ' px of ' + m.vh);
    const off = [];
    st[0].tabs.forEach((t, i) => {
        if (spread(st.map((s) => s.tabs[i].t)) > PX || spread(st.map((s) => s.tabs[i].l)) > PX) {
            off.push(st[i].tab + ' at ' + st.map((s) => r1(s.tabs[i].l) + ',' + r1(s.tabs[i].t)).join(' / '));
        }
    });
    ok('Lead duties: the tab buttons keep their places whichever tab is open', !off.length, off.join('; '));
    ok('...and so does the content area, filling the window between the tabs and the footer', spread(st.map((s) => s.body.t)) <= PX && spread(st.map((s) => s.body.h)) <= PX && st[0].body.h > 0.6 * m.vh,
        st.map((s) => s.tab + ' ' + r1(s.body.t) + '+' + r1(s.body.h)).join('; '));
    const c = m.count;
    ok('Lead duties: a tab with a count is as wide open (in bold) as not', c.text === 'Follow-ups (12)' && near(c.widths[0], c.widths[1]), c.text + ': ' + c.widths.map(r1).join(' / '));
    const a = m.apps;
    ok('Lead duties, Applications: a long list keeps the window as it is', !!a.wrap && a.rows >= 40 && near(a.box.h, st[0].box.h) && near(a.box.t, st[0].box.t),
        a.wrap ? (a.rows + ' rows, ' + r1(a.box.t) + '+' + r1(a.box.h) + ' against ' + r1(st[0].box.t) + '+' + r1(st[0].box.h)) : 'no list drawn');
    if (!a.wrap) { return; }
    ok('...the list scrolls on its own, and the tab itself does not', a.listSh > a.listCh + 50 && a.bodyOver <= 1, 'list ' + a.listSh + ' in ' + a.listCh + ', tab ' + a.bodyOver + ' px over');
    ok('...the list and the application reach the bottom of the tab', Math.abs(a.wrap.b - (a.body.b - a.padB)) <= 1, 'they end at ' + r1(a.wrap.b) + ', the tab at ' + r1(a.body.b - a.padB));
    ok('...and the next tab scrolls as one again', !a.after.fill && a.after.overflow === 'auto', JSON.stringify(a.after));
}

// ================= 6. settings.yaml as the in-game Settings window =================
// The igbr.zip viewer's code-block holding a settings.yaml (tests/settings-fixture.yaml), swapped for the window as the log
// parser does it (JiTA.settingsview.mount). Its host is only as wide as what it holds, as Jira's viewer is. Then every tab
// clicked, the filter on and off, a search, Everything else's groups opened (one holds a value with an <img> tag in it),
// Show raw and back, and Copy. Last, the host moved right, leaving the window little room on the screen.
async function setvView(fixture) {
    const { box } = window.__lc, wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const host = document.createElement('div'), cb = document.createElement('code');
    host.style.cssText = 'position: relative; display: inline-block; margin: 60px 16px 0;';
    cb.setAttribute('data-testid', 'code-block');
    cb.style.cssText = 'display: block; white-space: pre; font-family: monospace;';
    cb.textContent = fixture;
    host.appendChild(cb);
    document.body.appendChild(host);
    let copied = null;
    JiTA.util.copy = (t) => { copied = t; return Promise.resolve(); };
    JiTA.settingsview.mount();
    const el = document.getElementById('jita-setv');
    if (!el) { return { mounted: false }; }
    const shown = (e) => !!e && getComputedStyle(e).display !== 'none' && e.getClientRects().length > 0;
    const all = (sel) => Array.prototype.slice.call(el.querySelectorAll(sel));
    const tabs = all('.jsv-tab'), rows = () => all('.jsv-panel .jsv-row').filter((r) => !r.classList.contains('jsv-hid'));
    const total = all('.jsv-panel .jsv-row').length;
    const opened = tabs.map((t) => {
        t.click();
        return { tab: t.getAttribute('data-tab'), panels: all('.jsv-panel').filter(shown).map((p) => p.getAttribute('data-panel')), on: all('.jsv-tab.jsv-on').map((x) => x.getAttribute('data-tab')),
            w: el.getBoundingClientRect().width };
    });
    tabs[0].click();
    const sizes = { el: box(el), nav: box(el.querySelector('.jsv-nav')), main: box(el.querySelector('.jsv-main')), vh: window.innerHeight, overX: el.scrollWidth - el.clientWidth,
        mainScrolls: getComputedStyle(el.querySelector('.jsv-main')).overflowY };
    const only = el.querySelector('.jsv-only');
    only.click();
    const filtered = { rows: rows().length, changed: rows().filter((r) => r.classList.contains('jsv-chg')).length, dim: tabs.filter((t) => t.classList.contains('jsv-dim')).map((t) => t.getAttribute('data-tab')) };
    only.click();
    const unfiltered = rows().length;
    const q = el.querySelector('.jsv-q');
    q.value = 'turret';
    q.dispatchEvent(new Event('input', { bubbles: true }));
    await wait(400);
    const searched = rows().map((r) => r.getAttribute('data-q'));
    q.value = 'quotein';
    q.dispatchEvent(new Event('input', { bubbles: true }));
    await wait(400);
    const restHits = all('.jsv-hits .jsv-rrow').map((r) => r.textContent);
    q.value = '';
    q.dispatchEvent(new Event('input', { bubbles: true }));
    await wait(400);
    el.querySelector('.jsv-tab[data-tab="rest"]').click();
    all('.jsv-group').forEach((g) => { g.open = true; });
    await wait(100);
    const groups = all('.jsv-group').map((g) => ({ id: g.getAttribute('data-g'), rows: g.querySelectorAll('.jsv-rrow').length }));
    const imgs = document.querySelectorAll('#jita-setv img').length;
    const rawBtn = el.querySelector('.jsv-rawbtn'), raw = el.querySelector('.jsv-raw');
    rawBtn.click();
    const rawOpen = { shown: shown(raw), same: raw.textContent === fixture, bodyHidden: !shown(el.querySelector('.jsv-body')), label: rawBtn.textContent };
    rawBtn.click();
    const rawShut = { hidden: !shown(raw), bodyShown: shown(el.querySelector('.jsv-body')), label: rawBtn.textContent };
    el.querySelector('.jsv-copy').click();
    await wait(50);
    host.style.marginLeft = (window.innerWidth - 600) + 'px';
    window.dispatchEvent(new Event('resize'));
    const narrow = { w: el.getBoundingClientRect().width, room: window.innerWidth - el.getBoundingClientRect().left - 12, overX: el.scrollWidth - el.clientWidth };
    return { mounted: true, narrow: narrow, total: total, opened: opened, sizes: sizes, filtered: filtered, unfiltered: unfiltered, searched: searched, restHits: restHits, groups: groups, imgs: imgs,
        rawOpen: rawOpen, rawShut: rawShut, copiedSame: copied === fixture, status: el.querySelector('.jsv-status').textContent };
}
function setvChecks(m) {
    ok('Settings window: settings.yaml\'s code-block is swapped for it', m.mounted, 'no #jita-setv after mount()');
    if (!m.mounted) { return; }
    const s = m.sizes;
    ok('Settings window: it fills the screen below its top, the left list 230 px wide, the controls beside it scrolling on their own',
        s.el.b <= s.vh + PX && s.el.h >= 320 && near(s.nav.w, 230) && s.main.l >= s.nav.r - PX && s.mainScrolls === 'auto', JSON.stringify(s));
    ok('Settings window: nothing reaches past its right edge', s.overX <= 0, s.overX + ' px over');
    const widths = m.opened.map((o) => r1(o.w));
    ok('Settings window: 950 px wide on every tab, in a code-block only as wide as what it holds', widths.every((w) => near(w, 950)), JSON.stringify(widths));
    ok('Settings window: with less room on the screen, it stops 12 px short of the right edge, and nothing reaches past its own',
        near(m.narrow.w, m.narrow.room) && m.narrow.overX <= 0, JSON.stringify(m.narrow));
    const bad = m.opened.filter((o) => o.panels.length !== 1 || o.panels[0] !== o.tab || o.on.length !== 1 || o.on[0] !== o.tab);
    ok('Settings window: every entry on the left shows its own tab, and only it, highlighted', m.opened.length >= 18 && !bad.length, JSON.stringify(bad.slice(0, 3)));
    ok('Settings window: "Only changed from default" leaves the changed rows only, and dims what has none (Camera)', m.filtered.rows > 5 && m.filtered.rows === m.filtered.changed &&
        m.filtered.dim.indexOf('camera') >= 0 && m.filtered.dim.indexOf('rest') < 0, JSON.stringify(m.filtered));
    ok('Settings window: ...and off again, every row is back', m.unfiltered === m.total, m.unfiltered + ' of ' + m.total);
    ok('Settings window: a search leaves the rows it names (turret)', m.searched.length >= 2 && m.searched.every((q) => q.indexOf('turret') >= 0), JSON.stringify(m.searched));
    ok('Settings window: ...and finds a key in Everything else (quoteIn)', m.restHits.length === 1 && /quoteIn/.test(m.restHits[0]), JSON.stringify(m.restHits));
    ok('Settings window: Everything else draws a group when it is opened, and a value\'s tag is text, never an element', m.groups.length >= 3 && m.groups.every((g) => g.rows > 0) && m.imgs === 0,
        JSON.stringify(m.groups) + ', ' + m.imgs + ' <img>');
    ok('Settings window: Show raw shows the file exactly as it is, in place of the window', m.rawOpen.shown && m.rawOpen.same && m.rawOpen.bodyHidden && m.rawOpen.label === 'Show settings', JSON.stringify(m.rawOpen));
    ok('Settings window: ...and back', m.rawShut.hidden && m.rawShut.bodyShown && m.rawShut.label === 'Show raw', JSON.stringify(m.rawShut));
    ok('Settings window: Copy copies the file exactly as it is', m.copiedSame && m.status === 'Copied.', m.status);
}

// ================= 7. Player actions in the igbr.zip viewer =================
// The viewer as Jira drew it in November 2026 (a snapshot, rebuilt with its sizes): the file name and size in the top bar,
// archive-layout holding the 300 px file list (a row a file: its button, and a download button beside it) and the pane
// beside it, the open file from 75 px down. JiTA.acts puts its entry in (the script's own poller, and ensure() called
// again), a click opens the list (load() handing over a made-up logs.txt and methodcalls.txt), the search and Copy are
// tried, then a click on a file of the archive, and on the arrow to the next attachment, puts the viewer back. The "Defects
// in log" panel of a logs.txt opened before hides while the list shows and comes back with the log (v3.55.2). Last, an
// archive with another name, and one without logs.txt, lose the entry.
async function actsView(files) {
    const { box } = window.__lc, wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const row = (name) => '<div class="row" style="display: flex; align-items: center; height: 46px; padding-bottom: 6px; box-sizing: border-box; cursor: pointer;">' +
        '<div style="width: 85%;"><button type="button" style="display: flex; align-items: center; width: 100%; height: 40px; padding: 8px; background: none; border: 0; color: inherit; font: inherit; text-align: left;">' +
        '<span style="display: flex; align-items: center; gap: 12px;"><span data-item-elem-before="true" style="display: flex; width: 24px; height: 24px;"><span data-testid="file-type-icon">' +
        '<span role="img" aria-label="media-type"><svg width="24" height="24"></svg></span></span></span><div><span data-item-title="true">' + name + '</span></div></span></button></div>' +
        '<button aria-label="Download Media" data-testid="media-archiveDownloadButton" style="width: 39px; height: 40px;"><span role="img" aria-label="Download"></span></button></div>';
    const names = ['logs.txt', 'processHealth.txt', 'methodcalls.txt', 'outstandingcalls.txt', 'fitting.txt', 'settings.yaml', 'dxdiag.txt'];
    document.body.insertAdjacentHTML('beforeend', '<div data-testid="media-viewer-popup" role="dialog" style="position: fixed; inset: 0; background: #1d2125; color: #c7d1db;">' +
        '<div style="position: absolute; top: 0; left: 0; right: 0; height: 98px; z-index: 2; pointer-events: none;"><h1 data-testid="media-viewer-file-name" style="position: absolute; left: 368px; top: 24px; margin: 0; font-size: 14px;">igbr.zip</h1>' +
        '<div data-testid="media-viewer-file-metadata-text" style="position: absolute; left: 368px; top: 44px;"><span>archive</span>· 128 KB</div></div>' +
        '<div data-testid="archive-layout" style="position: absolute; inset: 0; display: flex;">' +
        '<div class="side" style="position: absolute; left: 0; top: 0; bottom: 0; width: 300px; padding: 22px 20px; box-sizing: border-box;">' +
        '<button type="button" class="home" style="width: 260px; height: 40px;"><span><div><span data-item-title="true"><span role="img" aria-label="Home"></span></span></div></span></button>' +
        '<div style="height: 2px; margin: 16px 0; background: #333;"></div><div data-testid="archive-sidebar-folder-wrapper">' + names.map(row).join('') + '</div></div>' +
        '<div class="pane" style="position: absolute; top: 0; left: 300px; right: 0; bottom: 0; display: flex; align-items: center;"><div class="inner" style="width: 100%; height: 100%;">' +
        '<div style="height: 75px;"></div><span data-testid="code-block" style="display: block;">fitting.txt as Jira shows it</span></div></div></div>' +
        '<div id="media-viewer-navigation"><button type="button" class="next" data-testid="media-viewer-navigation-next">next</button></div></div>');
    let copied = null;
    JiTA.util.copy = (t) => { copied = t; return Promise.resolve(); };
    JiTA.acts.load = () => Promise.resolve(files);
    const list = document.querySelector('[data-testid="archive-sidebar-folder-wrapper"]'), pane = document.querySelector('.pane'), inner = document.querySelector('.inner');
    const title = (r) => r.querySelector('[data-item-title]');
    await wait(700);   // the script's own poller has found the list by now
    JiTA.acts.ensure();
    JiTA.acts.ensure();
    const entries = list.querySelectorAll('.jita-acts-entry'), entry = entries[0];
    if (!entry) { return { entry: false }; }
    const logsRow = Array.prototype.find.call(list.children, (r) => r !== entry && title(r).textContent === 'logs.txt');
    const look = { count: entries.length, first: list.firstElementChild === entry, beforeLogs: entry.nextElementSibling === logsRow, name: title(entry).textContent,
        icon: (entry.querySelector('.jita-acts-ico') || {}).textContent || '', buttons: entry.querySelectorAll('button').length, download: entry.querySelectorAll('[data-testid="media-archiveDownloadButton"]').length,
        rows: list.children.length, box: box(entry), logsBox: box(logsRow), titleL: box(title(entry)).l, logsTitleL: box(title(logsRow)).l };
    entry.querySelector('button').click();
    await wait(150);
    const el = document.getElementById('jita-acts');
    if (!el) { return { entry: true, look: look, opened: false }; }
    const all = (sel) => Array.prototype.slice.call(el.querySelectorAll(sel));
    const shownRows = () => all('tbody tr.jpa-r').filter((r) => getComputedStyle(r).display !== 'none');
    const open = { inPane: el.parentNode === pane, box: box(el), pane: box(pane), vw: window.innerWidth, vh: window.innerHeight, rows: all('tbody tr.jpa-r').length,
        innerHidden: getComputedStyle(inner).visibility, codeHidden: getComputedStyle(document.querySelector('[data-testid="code-block"]')).visibility,
        on: entry.classList.contains('jita-acts-on'), bodyScrolls: getComputedStyle(el.querySelector('.jpa-body')).overflowY, top: box(el.querySelector('.jpa-top')) };
    // The list as drawn, measured on its own elements. Then logs.txt as opened before: the log parser's view stays in the pane,
    // hidden, with its page-wide CSS (td { font-size: 11px; border-right: ... }), and so do rules any page could have. The list
    // must look the same.
    const looks = () => {
        const cs = (n) => getComputedStyle(n), r = all('tbody tr.jpa-r')[0], a = r.querySelector('.jpa-a'), th = el.querySelector('.jpa-t th'), copy = el.querySelector('.jpa-copy');
        const cat = el.querySelector('.jpa-cat');
        return { rowH: Math.round(r.getBoundingClientRect().height * 10) / 10, aFont: cs(a).fontSize, aLine: cs(a).borderRightWidth + ' ' + cs(a).borderRightStyle, aWrap: cs(a).whiteSpace,
            thWeight: cs(th).fontWeight, thBg: cs(th).backgroundColor, label: cs(el.querySelector('.jpa-errlbl')).color, copy: cs(copy).fontSize + ' ' + cs(copy).color,
            cat: cat ? cs(cat).fontSize + ' ' + cs(cat).color + ' ' + cs(cat).borderRadius : 'none' };
    };
    const clean = looks();
    document.querySelector('[data-testid="code-block"]').insertAdjacentHTML('beforeend', JiTA.logparser.view('log') +
        '<style>td, th { font-size: 9px; border: 2px solid red; padding: 9px; } button, input, label { font-size: 20px; color: red; } * { color: red; }</style>');
    await wait(50);
    const leaked = looks();
    // The "Defects in log" panel of that logs.txt, drawn now (as a sync's rematch would), stays out of sight; and as on the
    // screenshot of November 2026 (opened with logs.txt, then the list), goes and comes back with the list, at once.
    const logPanel = () => { const p = document.getElementById('jita-logmatch-panel'); return p ? getComputedStyle(p).display : 'gone'; };
    JiTA.logsig.renderPanel({ 'EDR-1': { count: 1, rows: [], raw: 'KeyError' } });
    const panelDrawn = logPanel();
    const q = el.querySelector('.jpa-q');
    q.value = 'stargate';
    q.dispatchEvent(new Event('input', { bubbles: true }));
    await wait(400);
    const searched = shownRows().map((r) => r.textContent);
    q.value = '';
    q.dispatchEvent(new Event('input', { bubbles: true }));
    await wait(400);
    // The buttons of the kinds of row (v3.63.0): a click hides that kind, another shows it again.
    const moveBtn = el.querySelector('.jpa-cat[data-c="move"]'), allShown = shownRows().length;
    let cats = { button: !!moveBtn };
    if (moveBtn) {
        moveBtn.click();
        cats.hid = { pressed: moveBtn.getAttribute('aria-pressed'), shown: shownRows().length, moves: shownRows().filter((r) => r.classList.contains('jpa-c-move')).length, struck: getComputedStyle(moveBtn).textDecorationLine };
        moveBtn.click();
        cats.back = { pressed: moveBtn.getAttribute('aria-pressed'), shown: shownRows().length, all: allShown };
    }
    el.querySelector('.jpa-copy').click();
    await wait(50);
    title(logsRow).closest('button').click();
    await wait(50);
    const back = { gone: !document.getElementById('jita-acts'), paneClass: pane.classList.contains('jita-acts-open'), innerShown: getComputedStyle(inner).visibility, on: entry.classList.contains('jita-acts-on') };
    const panelBack = logPanel();
    entry.querySelector('button').click();
    const panelOpen = logPanel();
    await wait(150);
    const reopened = !!document.getElementById('jita-acts');
    document.querySelector('.next').click();
    await wait(50);
    const nav = !document.getElementById('jita-acts');
    document.querySelector('[data-testid="media-viewer-file-name"]').textContent = 'other.zip';
    JiTA.acts.ensure();
    const otherZip = list.querySelectorAll('.jita-acts-entry').length;
    document.querySelector('[data-testid="media-viewer-file-name"]').textContent = 'igbr.zip';
    JiTA.acts.ensure();
    const backAgain = list.querySelectorAll('.jita-acts-entry').length;
    logsRow.parentNode.removeChild(logsRow);
    JiTA.acts.ensure();
    const noLogs = list.querySelectorAll('.jita-acts-entry').length;
    return { entry: true, look: look, opened: true, open: open, clean: clean, leaked: leaked, searched: searched, cats: cats, copied: copied, status: el.querySelector('.jpa-status').textContent, back: back, reopened: reopened, nav: nav,
        otherZip: otherZip, backAgain: backAgain, noLogs: noLogs, panel: { drawn: panelDrawn, back: panelBack, open: panelOpen } };
}
function actsChecks(m) {
    ok('Player actions: the entry is put into an igbr.zip\'s file list', m.entry, 'no .jita-acts-entry');
    if (!m.entry) { return; }
    const l = m.look;
    ok('Player actions: one entry, first, above logs.txt, however often the list is looked at', l.count === 1 && l.first && l.beforeLogs && l.rows === 8, JSON.stringify(l));
    ok('Player actions: named, with its own symbol, and no download button', l.name === 'Player actions' && l.icon === '☰' && l.buttons === 1 && l.download === 0, JSON.stringify(l));
    ok('Player actions: the entry sits like the other rows (as tall, the name where theirs is)', near(l.box.h, l.logsBox.h) && near(l.box.l, l.logsBox.l) && near(l.titleL, l.logsTitleL),
        JSON.stringify({ box: l.box, logs: l.logsBox, titleL: l.titleL, logsTitleL: l.logsTitleL }));
    ok('Player actions: a click opens the list in the pane', m.opened, 'no #jita-acts after the click');
    if (!m.opened) { return; }
    const o = m.open;
    ok('Player actions: the list fills the pane from below the viewer\'s top bar (75 px) to the screen\'s edges', o.inPane && near(o.box.l, o.pane.l) && near(o.box.t, 75) && near(o.box.r, o.vw) && near(o.box.b, o.vh),
        JSON.stringify(o.box) + ' in ' + JSON.stringify(o.pane));
    ok('Player actions: what the pane showed is hidden meanwhile, and the entry is marked', o.innerHidden === 'hidden' && o.codeHidden === 'hidden' && o.on, JSON.stringify(o));
    ok('Player actions: its rows are drawn, and they scroll on their own below its top bar (which sits at its top, under a 1 px line)', o.rows >= 5 && o.bodyScrolls === 'auto' && near(o.top.t, o.box.t + 1),
        o.rows + ' rows, ' + o.bodyScrolls + ', top bar at ' + r1(o.top.t));
    ok('Player actions: its rows are as drawn: 12 px text, no lines between the columns', m.clean.aFont === '12px' && /^0px/.test(m.clean.aLine) && m.clean.aWrap === 'nowrap', JSON.stringify(m.clean));
    ok('Player actions: the page\'s CSS does not reach the list (logs.txt\'s parsed view left in the pane, and rules for every td, button and *)',
        JSON.stringify(m.leaked) === JSON.stringify(m.clean), JSON.stringify({ clean: m.clean, leaked: m.leaked }));
    ok('Player actions: the search leaves the rows it names', m.searched.length >= 1 && m.searched.every((t) => /stargate/i.test(t)), JSON.stringify(m.searched));
    ok('Player actions: the Moves button hides the moves, crossed out, and the rest stays', m.cats.button && m.cats.hid.pressed === 'false' && m.cats.hid.moves === 0 && m.cats.hid.shown >= 1 &&
        m.cats.hid.shown < m.cats.back.all && /line-through/.test(m.cats.hid.struck), JSON.stringify(m.cats));
    ok('Player actions: ...and a second click shows them again', m.cats.button && m.cats.back.pressed === 'true' && m.cats.back.shown === m.cats.back.all, JSON.stringify(m.cats));
    ok('Player actions: Copy hands out the list as text', /^Player actions, from logs\.txt and methodcalls\.txt/.test(m.copied || '') && m.status === 'Copied.', String(m.copied).slice(0, 80));
    ok('Player actions: a click on a file of the archive puts the viewer back', m.back.gone && !m.back.paneClass && m.back.innerShown === 'visible' && !m.back.on, JSON.stringify(m.back));
    ok('Player actions: ...and so does the arrow to the next attachment', m.reopened && m.nav, JSON.stringify({ reopened: m.reopened, nav: m.nav }));
    ok('Player actions: the "Defects in log" panel of a logs.txt opened before is hidden while the list shows, even one drawn meanwhile', m.panel.drawn === 'none', JSON.stringify(m.panel));
    ok('Player actions: ...comes back with logs.txt, and goes again the moment the list opens', m.panel.back === 'flex' && m.panel.open === 'none', JSON.stringify(m.panel));
    ok('Player actions: an archive with another name has no entry, and gets it back as igbr.zip', m.otherZip === 0 && m.backAgain === 1, m.otherZip + ' / ' + m.backAgain);
    ok('Player actions: an archive without logs.txt has no entry', m.noLogs === 0, String(m.noLogs));
}
const ACTS_FILES = {
    logs: ['Time\tFacility\tType\tMessage',
        '10:00:00\t::General\tnotice\tEVE Client version 24.02 build 3724492 started 11/21/2026 10:00:00',
        '10:01:00\tsvc::gameui\tnotice\tGameUI::OnSessionChanged, Heading for character selection True <Session: (sid:1)> {}',
        '10:02:10\tsvc::space\tnotice\tStopWarpIndication Destination: Jita<br> autopilot = 0',
        '10:02:15\tsvc::gatejump\tnotice\tStargate Jump from 30000142 to 50001248',
        "10:02:20\tsvc::gameui\tnotice\tGameUI::OnSessionChanged, Heading for inflight with a valid ego True <Session: (sid:1)> {'solarsystemid2': (30000142, 30000144)}",
        '10:03:00\tsvc::gameui\tnotice\tI am now AFK after being idle for 300 seconds.',
        '10:04:00\tsvc::bugReporting\tnotice\tOpening bug reporting'].join('\n'),
    mc: ['Time\tMethod\tDuration [ms]',
        '2026.11.21 10:01:50\tRemote Object Call::ConeScan (ObjectCall' + String.fromCharCode(92) + 'Client)\t100',
        '2026.11.21 10:01:55\tRemote Object Call::CmdWarpToStuff (ObjectCall' + String.fromCharCode(92) + 'Client)\t100'].join('\n')
};

// ================= 8. Player actions: the hover card, and a row opened at its line =================
// The same viewer, and Jira's part played by the page: a click on logs.txt or methodcalls.txt in the file list marks that
// row current and, a moment later, puts the file's text into a fresh code-block, which the log parser draws as its table
// (the script's own poller finds it). logs.txt has 300 lines between the client's start and the warp's landing, so the
// landing is far down. Three views, each as short as it can be, since mutate-layout.js runs a view for each breakage of it:
//  - card: the hover card (where it sits, its text, that it takes no mouse events, above its row at the bottom), and the
//    chooser of a row read from both files (Esc closes it, and the viewer never hears the Esc);
//  - jump: a row opened in logs.txt and in methodcalls.txt (the line marked, scrolled to, visible), the list opened again as
//    it was left, its search through the lines, and a row opened in the file already shown under the list, its notices
//    hidden: nothing loaded again, the line shown and marked;
//  - redraw: Jira not marking the file shown current, and drawing it again on a click on it, quickly and slowly, and a
//    marked line scrolled away by something else, then by the user.
async function actsJumpView(data) {
    const { box } = window.__lc, wait = (ms) => new Promise((r) => setTimeout(r, ms)), files = data.files, part = data.part;
    const row = (name) => '<div class="row" style="display: flex; align-items: center; height: 46px;"><div style="width: 85%;"><button type="button" style="display: flex; width: 100%; height: 40px; background: none; border: 0; color: inherit; font: inherit;">' +
        '<span style="display: flex; gap: 12px;"><span data-item-elem-before="true" style="display: flex; width: 24px; height: 24px;"></span><div><span data-item-title="true">' + name + '</span></div></span></button></div>' +
        '<button aria-label="Download Media" data-testid="media-archiveDownloadButton" style="width: 39px; height: 40px;"></button></div>';
    document.body.insertAdjacentHTML('beforeend', '<div data-testid="media-viewer-popup" role="dialog" style="position: fixed; inset: 0; background: #1d2125; color: #c7d1db;">' +
        '<h1 data-testid="media-viewer-file-name" style="position: absolute; left: 368px; top: 24px; margin: 0; font-size: 14px;">igbr.zip</h1>' +
        '<div data-testid="archive-layout" style="position: absolute; inset: 0; display: flex;"><div class="side" style="position: absolute; left: 0; top: 0; bottom: 0; width: 300px; padding: 22px 20px; box-sizing: border-box;">' +
        '<div data-testid="archive-sidebar-folder-wrapper">' + ['logs.txt', 'processHealth.txt', 'methodcalls.txt', 'fitting.txt'].map(row).join('') + '</div></div>' +
        '<div class="pane" style="position: absolute; top: 0; left: 300px; right: 0; bottom: 0;"><div class="inner" style="width: 100%; height: 100%;">' +
        '<div style="height: 75px;"></div><span data-testid="code-block" style="display: block;">fitting.txt as Jira shows it</span></div></div></div></div>');
    JiTA.acts.load = () => Promise.resolve(files);
    let toasts = [], escSeen = 0, loads = 0;
    JiTA.ui.toast = (t) => { toasts.push(t); };
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape') { escSeen++; } });   // what the viewer would hear
    const list = document.querySelector('[data-testid="archive-sidebar-folder-wrapper"]'), text = { 'logs.txt': files.logs, 'methodcalls.txt': files.mc };
    Array.prototype.forEach.call(list.querySelectorAll('button'), (b) => {
        const t = b.querySelector('[data-item-title]');
        if (!t || !text[t.textContent]) { return; }
        b.addEventListener('click', () => setTimeout(() => {
            Array.prototype.forEach.call(list.querySelectorAll('[aria-current]'), (x) => x.removeAttribute('aria-current'));
            if (!window.__noCurrent) { b.setAttribute('aria-current', 'true'); }
            const old = document.querySelector('[data-testid="code-block"]'), cb = document.createElement('span');
            cb.setAttribute('data-testid', 'code-block');
            cb.style.display = 'block';
            cb.textContent = text[t.textContent];
            old.parentNode.replaceChild(cb, old);
            loads++;
        }, window.__loadMs || 100));
    });
    const said = [], log0 = JiTA.log;
    JiTA.log = function (s) { if (/Player actions/.test(String(s))) { said.push(String(s)); } return log0.apply(this, arguments); };
    JiTA.acts.ensure();
    const entry = list.querySelector('.jita-acts-entry');
    if (!entry) { return { entry: false }; }
    const until = async (f, ms) => { for (let i = 0; i < (ms || 5000) / 50; i++) { const v = f(); if (v) { return v; } await wait(50); } return null; };
    const openList = async () => {
        entry.querySelector('button').click();
        return until(() => { const e = document.getElementById('jita-acts'); return e && e.querySelector('.jpa-t') ? e : null; }, 3000);
    };
    const rowNamed = (el, re) => Array.prototype.find.call(el.querySelectorAll('tbody tr.jpa-r'), (r) => re.test(r.querySelector('.jpa-a').textContent));
    const search = async (el, q) => { el.querySelector('.jpa-q').value = q; el.querySelector('.jpa-q').dispatchEvent(new Event('input', { bubbles: true })); await wait(200); };
    const marked = () => document.querySelectorAll('#tableContent tr.jita-jump');
    const markedLike = (re) => { const m = marked()[0]; return m && re.test(m.textContent) ? m : null; };
    const seen = (tr) => {   // on screen, and what is at its middle is that row
        const r = tr.getBoundingClientRect(), at = document.elementFromPoint(r.left + Math.min(r.width / 2, 200), r.top + r.height / 2);
        return { top: Math.round(r.top), bottom: Math.round(r.bottom), vh: window.innerHeight, onScreen: r.top >= 0 && r.bottom <= window.innerHeight, atRow: !!at && tr.contains(at), text: tr.textContent.replace(/\s+/g, ' ').trim().slice(0, 90) };
    };
    const clickAt = (r) => r.cells[1].dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: box(r).l + 200, clientY: box(r).t + 8 }));
    let el = await openList();
    if (!el) { return { entry: true, opened: false }; }
    const out = { entry: true, opened: true, toasts: toasts };
    if (part === 'card') {
        const warpRow = rowNamed(el, /^Warped to Jita/), cs = (n) => getComputedStyle(n);
        warpRow.cells[1].dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
        const card = await until(() => el.querySelector('.jpa-tip'), 2000);
        out.hover = card ? { box: box(card), list: box(el), row: box(warpRow), pe: cs(card).pointerEvents, size: cs(card).fontSize, msgSize: cs(card.querySelector('.jpa-tip-msg')).fontSize,
            msgFont: cs(card.querySelector('.jpa-tip-msg')).fontFamily, wrap: cs(card.querySelector('.jpa-tip-msg')).whiteSpace, lines: card.querySelectorAll('.jpa-tip-line').length,
            files: Array.prototype.map.call(card.querySelectorAll('.jpa-tip-file'), (n) => n.textContent).join(), foot: (card.querySelector('.jpa-tip-foot') || {}).textContent || '',
            title: warpRow.getAttribute('title') } : null;
        warpRow.cells[1].dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body }));
        out.cardGone = !el.querySelector('.jpa-tip');
        // a card with no room under its row goes above it
        const probe = document.createElement('div');
        probe.className = 'jpa-tip';
        probe.style.height = '200px';
        el.appendChild(probe);
        const lb = el.getBoundingClientRect();
        JiTA.acts._place(el, probe, { top: lb.bottom - 40, bottom: lb.bottom - 20 }, lb.left + 50);
        out.flipped = { top: box(probe).t, bottom: box(probe).b, rowTop: lb.bottom - 40 };
        probe.parentNode.removeChild(probe);
        // the chooser, and Esc
        clickAt(warpRow);
        const pick = el.querySelector('.jpa-pick');
        out.chooser = pick ? { buttons: Array.prototype.map.call(pick.querySelectorAll('button'), (b) => b.textContent).join(' | '), box: box(pick), list: box(el) } : null;
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        out.afterEsc = { pick: !!el.querySelector('.jpa-pick'), list: !!document.getElementById('jita-acts'), escSeen: escSeen };
        return out;
    }
    if (part === 'jump') {
        // opened in logs.txt, from the chooser, with a search on the list and the session rows hidden
        const sess = el.querySelector('.jpa-cat[data-c="session"]');
        if (sess) { sess.click(); }
        await search(el, 'warp');
        clickAt(rowNamed(el, /^Warped to Jita/));
        const pickLogs = el.querySelector('.jpa-pick button[data-f="logs.txt"]');
        if (pickLogs) { pickLogs.click(); }
        const m1 = pickLogs ? await until(() => marked()[0]) : null;
        out.inLogs = { listGone: !document.getElementById('jita-acts'), loads: loads, marks: marked().length, row: m1 ? seen(m1) : null, look: m1 ? getComputedStyle(m1.cells[0]).backgroundImage : '' };
        // the list opened again as it was left; a search finds a row by its lines too
        el = await openList();
        const shownNow = () => Array.prototype.filter.call(el.querySelectorAll('tbody tr.jpa-r'), (r) => getComputedStyle(r).display !== 'none').map((r) => r.textContent);
        const sessNow = el.querySelector('.jpa-cat[data-c="session"]');
        out.reopened = { q: el.querySelector('.jpa-q').value, shown: shownNow(), session: sessNow ? sessNow.getAttribute('aria-pressed') : 'no button' };
        await search(el, 'conescan');
        out.reopened.byLine = shownNow();
        // opened in methodcalls.txt: one file, so no chooser
        await search(el, '');
        out.reopened.sessionRows = Array.prototype.filter.call(el.querySelectorAll('tbody tr.jpa-c-session'), (r) => getComputedStyle(r).display !== 'none').length;
        rowNamed(el, /^Used the directional scanner/).cells[1].click();
        const noPick = !el.querySelector('.jpa-pick');
        const m2 = await until(() => markedLike(/ConeScan/));
        out.inMc = { noPick: noPick, loads: loads, row: m2 ? seen(m2) : null };
        // logs.txt again, then its notices hidden, and a row opened in it while it is the file shown under the list
        el = await openList();
        rowNamed(el, /^Jumped through a stargate/).cells[1].click();
        const m3 = await until(() => markedLike(/Stargate Jump from/));
        const notice = () => document.querySelector('#gnav a#notice') || { click() {}, classList: { contains: () => true } };   // none while the log is drawn again
        notice().click();
        const idleHidden = Array.prototype.find.call(document.querySelectorAll('#tableContent tbody tr'), (r) => /I am now AFK/.test(r.textContent));
        const hiddenBefore = idleHidden ? idleHidden.style.display : 'none found';
        const loadsBefore = loads;
        el = await openList();
        rowNamed(el, /^Went idle/).cells[1].click();
        const m4 = await until(() => markedLike(/I am now AFK/));
        await wait(200);
        out.again = { gate: m3 ? seen(m3).text : null, hiddenBefore: hiddenBefore, loads: loads - loadsBefore, listGone: !document.getElementById('jita-acts'),
            noticeOff: notice().classList.contains('toggle'), row: m4 ? seen(m4) : null, display: m4 ? m4.style.display : null };
        return out;
    }
    // redraw. logs.txt shown first, as a jump leaves it; then Jira as it may be: the file shown not marked current, so its
    // entry is clicked, and Jira draws it again. Quickly: the table from before the click is never marked. Slowly (after
    // GO_STALE): that table is marked, then the line is marked again in the table drawn again, and scrolled to.
    rowNamed(el, /^Jumped through a stargate/).cells[1].click();
    await until(() => markedLike(/Stargate Jump from/));
    window.__noCurrent = true;
    Array.prototype.forEach.call(list.querySelectorAll('[aria-current]'), (x) => x.removeAttribute('aria-current'));
    let n0 = loads;
    said.length = 0;
    el = await openList();
    rowNamed(el, /^Opened the bug report window/).cells[1].click();
    const t0 = Date.now();
    const q5 = await until(() => (loads > n0 ? markedLike(/Opening bug reporting/) : null), 4000);
    await wait(Math.max(0, JiTA.acts.GO_STALE + 200 - (Date.now() - t0)));   // past the time the table from before would be taken
    out.quick = { loads: loads - n0, row: q5 && q5.isConnected ? seen(q5) : null, said: said.slice() };
    n0 = loads;
    said.length = 0;
    window.__loadMs = JiTA.acts.GO_STALE + 300;
    el = await openList();
    rowNamed(el, /^Went idle/).cells[1].click();
    const m5 = await until(() => (loads > n0 ? markedLike(/I am now AFK/) : null), 6000);
    out.slow = { loads: loads - n0, row: m5 ? seen(m5) : null, said: said.slice() };
    // scrolled away by something else than the user: back in view; scrolled by the user: left there
    const tbl = document.getElementById('table');
    if (tbl) { tbl.scrollTop = 0; }
    await wait(JiTA.acts.GO_POLL * 2 + 50);
    out.back = m5 ? seen(m5) : null;
    window.dispatchEvent(new WheelEvent('wheel', { deltaY: -100 }));
    if (tbl) { tbl.scrollTop = 0; }
    await wait(JiTA.acts.GO_POLL * 2 + 50);
    out.left = m5 ? seen(m5) : null;
    return out;
}
function actsOpened(m, title) {
    ok(title + ': the list opens', m.entry && m.opened, JSON.stringify(m));
    return !!m.opened;
}
function actsCardChecks(m) {
    if (!actsOpened(m, 'Player actions, hover card')) { return; }
    const h = m.hover;
    ok('Player actions: hovering a row shows its card, under the row, inside the list, in place of the browser\'s own tooltip', !!h && h.box.t >= h.row.b - 1 && h.box.l >= h.list.l && h.box.r <= h.list.r + 0.5 &&
        h.box.b <= h.list.b && h.title === null, JSON.stringify(h));
    ok('Player actions: ...readable: 13 px text, each line by its parts, its message in 12 px monospace that wraps', !!h && h.size === '13px' && h.msgSize === '12px' && /Consolas|Courier|monospace/.test(h.msgFont) &&
        h.wrap === 'pre-wrap' && h.lines === 2 && h.files === 'methodcalls.txt,logs.txt' && /logs\.txt or methodcalls\.txt|methodcalls\.txt or logs\.txt/.test(h.foot), JSON.stringify(h));
    ok('Player actions: ...it takes no mouse events, and goes when the mouse leaves the row', !!h && h.pe === 'none' && m.cardGone, JSON.stringify({ pe: h && h.pe, gone: m.cardGone }));
    ok('Player actions: a card with no room under its row goes above it', m.flipped.bottom <= m.flipped.rowTop + 0.5 && m.flipped.top >= 0, JSON.stringify(m.flipped));
    ok('Player actions: a click on a row read from both files asks which, at the click, inside the list', !!m.chooser && m.chooser.buttons === 'methodcalls.txt10:01:55 | logs.txt10:02:10' &&
        m.chooser.box.r <= m.chooser.list.r + 0.5 && m.chooser.box.b <= m.chooser.list.b + 0.5, JSON.stringify(m.chooser));
    ok('Player actions: ...Esc closes the chooser, not the list, and the viewer never hears it', !m.afterEsc.pick && m.afterEsc.list && m.afterEsc.escSeen === 0, JSON.stringify(m.afterEsc));
}
function actsJumpChecks(m) {
    if (!actsOpened(m, 'Player actions, rows to lines')) { return; }
    const l = m.inLogs;
    ok('Player actions: picking logs.txt opens it, the list closed, and the line is marked, scrolled to and visible (300 lines down)', l.listGone && l.loads === 1 && l.marks === 1 && !!l.row &&
        /StopWarpIndication Destination: Jita/.test(l.row.text) && l.row.onScreen && l.row.atRow && /gradient/.test(l.look), JSON.stringify(l));
    ok('Player actions: the list opens again as it was left, its search in it', m.reopened.q === 'warp' && m.reopened.shown.length >= 1 && m.reopened.shown.every((t) => /warp/i.test(t)), JSON.stringify(m.reopened));
    ok('Player actions: ...and the kinds of row it hid still hidden', m.reopened.session === 'false' && m.reopened.sessionRows === 0, JSON.stringify(m.reopened));
    ok('Player actions: the search finds a row by the lines in its card (ConeScan)', m.reopened.byLine.length === 1 && /directional scanner/.test(m.reopened.byLine[0]), JSON.stringify(m.reopened.byLine));
    const c = m.inMc;
    ok('Player actions: a row read from methodcalls.txt only opens it at once, its line marked and visible', c.noPick && c.loads === 2 && !!c.row && /ConeScan/.test(c.row.text) && c.row.onScreen && c.row.atRow, JSON.stringify(c));
    const a = m.again;
    ok('Player actions: a row opened in the file already shown under the list: nothing loaded again, the list closed', /Stargate Jump from/.test(a.gate || '') && a.hiddenBefore === 'none' && a.loads === 0 && a.listGone, JSON.stringify(a));
    ok('Player actions: ...a line its hidden notices kept out of sight is shown, the notices on again, and marked', !!a.row && a.display !== 'none' && !a.noticeOff && a.row.onScreen && a.row.atRow, JSON.stringify(a));
    ok('Player actions: nothing went wrong on the way', !m.toasts.length, JSON.stringify(m.toasts));
}
function actsRedrawChecks(m) {
    if (!actsOpened(m, 'Player actions, drawn again')) { return; }
    const q5 = m.quick, s5 = m.slow;
    ok('Player actions: the file shown, not marked current by Jira and drawn again on the click: the line is marked in the table drawn again, visible, the table from before never marked',
        q5.loads === 1 && !!q5.row && /Opening bug reporting/.test(q5.row.text) && q5.row.onScreen && q5.row.atRow && q5.said.length === 1 && !/again|from before/.test(q5.said[0]), JSON.stringify(q5));
    ok('Player actions: ...drawn again only after a while: the table from before is marked, then the line again in the new table, scrolled to', s5.loads === 1 && !!s5.row &&
        /I am now AFK/.test(s5.row.text) && s5.row.onScreen && s5.row.atRow && s5.said.length === 2 && /marked again in the table drawn again/.test(s5.said[1]), JSON.stringify(s5));
    ok('Player actions: a marked line scrolled away by something else is scrolled back to', !!m.back && m.back.onScreen, JSON.stringify(m.back));
    ok('Player actions: ...but not once the user has scrolled', !!m.left && !m.left.onScreen, JSON.stringify(m.left));
    ok('Player actions: nothing went wrong on the way', !m.toasts.length, JSON.stringify(m.toasts));
}
const JUMP_FILES = {
    logs: ['Time\tFacility\tType\tMessage',
        '10:00:00\t::General\tnotice\tEVE Client version 24.02 build 3724492 started 11/21/2026 10:00:00',
        '10:01:00\tsvc::gameui\tnotice\tGameUI::OnSessionChanged, Heading for character selection True <Session: (sid:1)> {}']
        .concat(Array.from({ length: 300 }, (x, i) => '10:01:' + String(10 + Math.floor(i / 10)).padStart(2, '0') + '\tsvc::filler\twarning\tfiller line ' + i))
        .concat(['10:02:10\tsvc::space\tnotice\tStopWarpIndication Destination: Jita<br> autopilot = 0',
            '10:02:15\tsvc::gatejump\tnotice\tStargate Jump from 30000142 to 50001248',
            "10:02:20\tsvc::gameui\tnotice\tGameUI::OnSessionChanged, Heading for inflight with a valid ego True <Session: (sid:1)> {'solarsystemid2': (30000142, 30000144)}",
            '10:03:00\tsvc::gameui\tnotice\tI am now AFK after being idle for 300 seconds.',
            '10:04:00\tsvc::bugReporting\tnotice\tOpening bug reporting']).join('\n'),
    mc: ['Time\tMethod\tDuration [ms]']
        .concat(Array.from({ length: 200 }, (x, i) => '2026.11.21 10:00:' + String(10 + Math.floor(i / 5)).padStart(2, '0') + '\tmachoNet::GetTime (RemoteServiceCall)\t' + (40 + i % 7)))
        .concat(['2026.11.21 10:01:50\tRemote Object Call::ConeScan (ObjectCall' + String.fromCharCode(92) + 'Client)\t100',
            '2026.11.21 10:01:55\tRemote Object Call::CmdWarpToStuff (ObjectCall' + String.fromCharCode(92) + 'Client)\t100']).join('\n')
};

// ================= 9. A settings.yaml as Jira shows it: highlighted =================
// Jira's viewer highlights a .yaml file: a span a line, and the text its YAML highlighter takes for a comment in a span of
// class comment, a # inside a quoted string too (a chat line's color="#bf' in the user's file of November 2026). The log
// views drop those spans (readBlock); dropping this one broke the string's quoting, so the window said "This file could
// not be read: a list missing its , or ]". The window reads the whole file: it opens, and Copy hands out the file exactly.
async function setvHlView(fixture) {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const text = fixture.replace(/\n*$/, '\n') + "  !!python/unicode 'jitaTestGroup':\n" +
        "    !!python/unicode 'searchHistory': [!!python/unicode 'wreath', !!python/unicode '[19:14:18]\n" +
        "        EVE System > Channel MOTD: <font size=\"15\" color=\"#bf', !!python/unicode 'ee',\n" +
        "      !!python/unicode 'ee-']\n";
    const cb = document.createElement('code');
    cb.setAttribute('data-testid', 'code-block');
    cb.style.cssText = 'display: block; white-space: pre; font-family: monospace;';
    text.split('\n').forEach((line, i, all) => {
        const span = document.createElement('span'), at = line.indexOf('#');
        span.appendChild(document.createTextNode(at < 0 ? line : line.slice(0, at)));
        if (at >= 0) { const c = document.createElement('span'); c.className = 'comment'; c.textContent = line.slice(at); span.appendChild(c); }
        cb.appendChild(span);
        if (i < all.length - 1) { cb.appendChild(document.createTextNode('\n')); }
    });
    document.body.appendChild(cb);
    const comments = cb.querySelectorAll('span > span.comment').length;
    let copied = null;
    JiTA.util.copy = (t) => { copied = t; return Promise.resolve(); };
    JiTA.settingsview.mount();
    const el = document.getElementById('jita-setv');
    if (!el) { return { mounted: false, comments: comments }; }
    const err = el.querySelector('.jsv-err');
    const copy = Array.prototype.find.call(el.querySelectorAll('button'), (b) => /Copy/.test(b.textContent));
    if (copy) { copy.click(); }
    await wait(50);
    return { mounted: true, comments: comments, error: err ? err.textContent : '', tabs: el.querySelectorAll('.jsv-tab').length, copiedSame: copied === text, copiedLen: copied ? copied.length : -1, len: text.length };
}
function setvHlChecks(m) {
    ok('Settings window of a highlighted file: the test file has the highlighter\'s comment spans, the one in a quoted string among them', m.comments >= 1, JSON.stringify(m));
    ok('Settings window of a highlighted file: it opens, a # inside a quoted string (marked a comment by the highlighter) read as text', m.mounted && !m.error && m.tabs > 0, JSON.stringify(m));
    ok('Settings window of a highlighted file: ...and Copy hands out the file exactly, comment spans and all', m.copiedSame, JSON.stringify(m));
}

const SETV_FIXTURE = fs.readFileSync(path.join(__dirname, 'settings-fixture.yaml'), 'utf8').replace(/\r\n/g, '\n');
// ================= 12. The issue page =================
// The page JiTA draws into, in its two makes (tests/issuepage-fixture.js): as Jira draws it since December 2026, and as it
// was. Jira is rolling the new one out, so both are kept working. The script finds the made-up page as it finds a real
// one: the buttons go in by themselves (the issue check and the page watcher), the rest is asked for here.
async function issueView(data) {
    const { box, waitFor } = window.__lc;
    const q = (s, root) => (root || document).querySelector(s), qa = (s, root) => Array.prototype.slice.call((root || document).querySelectorAll(s));
    const tid = (el) => (el ? (el.getAttribute('data-testid') || el.getAttribute('data-vc') || el.id || el.className || el.tagName.toLowerCase()) : null);
    const shown = (el) => !!el && el.getClientRects().length > 0;
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const alerts = [];
    window.alert = (t) => { alerts.push(String(t)); };
    GM_setValue('sdZdFirst', false);      // JiTA.zdsplit has a view of its own (Zendesk first): here it would pick the
    GM_setValue('sdZdComments', false);   // Activity view by itself, under the checks of what Assign to GM clicks
    document.body.insertAdjacentHTML('beforeend', data.html);
    const m = { newPage: jitaNewIssuePage(), key: jitaCurrentKey(), status: jitaStatusText(), alerts: alerts, title: $(SELECTORS.SUMMARY_HEADING).text(),
        texts: $(SELECTORS.DESC_CONTAINER).children().map(function () { return $(this).text(); }).get() };
    m.paths = ['/jira/browse/EBR-1001', '/browse/edr-8030', '/jira/browse/EBR-1/comments', '/jira/boards/5', '/jira/browse/EBR', '/jira/software/browse/EBR-1'].map((p) => jitaPathKey(p));

    // ---- the buttons: added by the script itself, added once, and back after Jira draws their row again ----
    await waitFor(() => document.getElementById('translateButton'), 'the buttons');
    const trigger = q(SELECTORS.QUICK_ADD_TRIGGER), holder = q('#jita-hbtns'), row = q('.icon-row') || q('.old-toolbar'), sum = q(SELECTORS.SUMMARY_HEADING);
    const ids = ['closeButton', 'convertToDefectButton', 'GMButton', 'translateButton'];
    // The new page, where the holder stands: right after the box of the title's line (the box holds the title's own box
    // and the row of icon buttons), or in that row; and what the row holds then.
    const place = () => {
        const h = q('#jita-hbtns'), prev = h && h.previousSibling, wrap = q(SELECTORS.SUMMARY_WRAP);
        return h ? { cls: h.className, under: !!prev && prev.nodeType === 1 && !!wrap && prev.contains(wrap) && prev.contains(row), last: row.lastElementChild === h, rowKids: row.children.length } : null;
    };
    const buttons = () => ids.map((id) => {
        const b = document.getElementById(id), last = b && b.lastElementChild;
        return b ? { id: id, text: b.textContent, cls: b.className, label: last && last.tagName === 'SPAN' ? last.textContent : null, box: box(b), cut: b.scrollWidth > b.clientWidth + 1, parent: tid(b.parentElement) } : null;
    });
    const order = () => qa('#closeButton, #convertToDefectButton, #GMButton, #translateButton').map((b) => b.id);
    m.buttons = { list: buttons(), order: order(), row: box(row), holders: qa('#jita-hbtns').length, place: place(), title: box(sum), line: box(holder && holder.previousElementSibling),
        afterTrigger: !!trigger && trigger.nextElementSibling === document.getElementById('closeButton'), agents: box(q(SELECTORS.HEADER_AGENTS) || trigger) };
    const convertCss = getComputedStyle(document.getElementById('convertToDefectButton'));
    m.buttons.look = { cursor: convertCss.cursor, nowrap: convertCss.whiteSpace };
    addButtons(); addButtons();
    // ...nor a second handler on a button: each has the one of its click and the one that gives the focus up
    m.buttons.again = { holders: qa('#jita-hbtns').length, buttons: order().length, handlers: ids.map((id) => (($._data(document.getElementById(id), 'events') || {}).click || []).length) };
    if (holder) { holder.remove(); } else { ids.forEach((id) => { document.getElementById(id).remove(); }); }
    ensureButtonsPresent();
    m.buttons.back = { order: order(), holders: qa('#jita-hbtns').length, place: place() };
    // A button clicked with the mouse gives the focus up, one pressed by keyboard keeps it: a real click on each, counting
    // one click (the mouse) or none (Enter, Space). What the click itself starts is left out here, and bound again after.
    const press = (id, clicks) => {
        const b = document.getElementById(id);
        b.focus();
        const had = document.activeElement === b;
        b.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: clicks }));
        const has = document.activeElement === b;
        b.blur();
        return !had ? 'never had' : has ? 'kept' : 'given up';
    };
    $('#' + ids.join(', #')).off('click.jita');
    m.buttons.focus = { mouse: ids.map((id) => press(id, 1)), keys: ids.map((id) => press(id, 0)) };
    addButtons();
    if (holder) {
        const h = () => q('#jita-hbtns'), crumbText = q(issueItem + ' span'), convert = () => document.getElementById('convertToDefectButton');
        const lineBox = q('.title-line').parentElement;   // the box of the title's line: what the holder follows
        // The row is found with two or three of its icon buttons there: each taken out in turn (with the box of its own, if it
        // has one). With one alone it is a box around that one (the row holds nothing else now), and the title's line is found
        // all the same.
        const homes = [SELECTORS.HEADER_QUICK, SELECTORS.HEADER_ADD, SELECTORS.HEADER_AGENTS].map((sel) => { const b = q(sel); return b.parentElement === row ? b : b.parentElement; });
        const without = (gone) => {
            const marks = gone.map((i) => { const mark = document.createComment(''); homes[i].replaceWith(mark); return [mark, homes[i]]; });
            const a = jitaButtonAnchor();
            marks.forEach(([mark, el]) => { mark.replaceWith(el); });
            return !!a && a.under === lineBox && (gone.length < 2 ? a.row === row : a.row !== row && a.row.contains(row));
        };
        m.buttons.rows = [without([]), without([0]), without([2]), without([0, 2]), without([0, 1]), without([1, 2])];
        // ...and when the first button's own box holds more than the button (a tooltip, say), with and without Agents
        const extra = homes[0].appendChild(document.createElement('span'));
        m.buttons.rows.push(without([]), without([2]));
        extra.remove();
        // In a column too narrow for the four on one line they wrap, none past the column's edge.
        const narrowCol = h().parentElement;
        narrowCol.style.width = '260px';
        m.buttons.narrow = { col: box(narrowCol), list: buttons().map((x) => x.box) };
        narrowCol.style.width = '';
        // ...and in a box that sets what it holds in its middle, they still start at its left
        narrowCol.style.alignItems = 'center';
        m.buttons.middle = { col: box(narrowCol), holder: box(h()) };
        narrowCol.style.alignItems = '';
        // A holder standing elsewhere (put in before the title was drawn) is moved back under the title's line; and one
        // in the right box but not right after the line (Jira drew the line anew beside it) as well.
        document.body.appendChild(h());
        ensureButtonsPresent();
        m.buttons.moved = { holders: qa('#jita-hbtns').length, place: place(), order: order() };
        h().parentElement.insertBefore(h(), h().parentElement.firstChild);
        ensureButtonsPresent();
        m.buttons.front = place();
        // While the title is edited its heading is gone, its box is not: the buttons stay.
        const wrap = q(SELECTORS.SUMMARY_WRAP), edit = document.createElement('textarea'), under = () => { const a = jitaButtonAnchor(); return a ? a.under : undefined; };
        sum.replaceWith(edit);
        ensureButtonsPresent();
        m.buttons.edited = place();
        edit.replaceWith(sum);
        // The box to stand after (read, nothing moved): the line's own box, in the title's block. With the boxes around
        // it rows instead of columns, the first one up whose parent stacks what it holds; none outside the header; where
        // no header is known, none more than three boxes up; and none when the title and the icon buttons share no box.
        const block = lineBox.parentElement, col = block.parentElement, head = q(SELECTORS.ISSUE_HEADER);
        const asRows = (els, fn) => { els.forEach((el) => { el.style.flexDirection = 'row'; }); const r = fn(); els.forEach((el) => { el.style.flexDirection = ''; }); return r; };
        const headless = (fn) => { head.id = ''; const r = fn(); head.id = 'jira-issue-header'; return r; };
        m.buttons.climb = {
            plain: under() === lineBox,
            up: asRows([block], () => under() === block),
            top: asRows([block, col], () => under() === col),
            inHeader: asRows([block, col], () => { head.style.display = 'flex'; const r = under(); head.style.display = ''; return r === null; }),
            noHeader: headless(() => under() === lineBox),
            noHeaderFar: asRows([block, col], () => headless(() => under() === null)),
            apart: (() => { const mark = document.createComment(''); wrap.replaceWith(mark); document.body.appendChild(wrap); const r = under(); mark.replaceWith(wrap); return r === null; })(),
            byHeading: (() => { const id = wrap.getAttribute('data-testid'); wrap.setAttribute('data-testid', 'a-name-not-known'); const r = under(); wrap.setAttribute('data-testid', id); return r === lineBox; })()
        };
        // With no title drawn at all there is no line to stand under: the holder is the last thing in the row of icon
        // buttons, in its look there, and it goes under the title once that is drawn.
        const gone = document.createComment('');
        wrap.replaceWith(gone);
        ensureButtonsPresent();
        m.buttons.bare = place();
        gone.replaceWith(wrap);
        ensureButtonsPresent();
        m.buttons.drawn = place();
        // Jira keeps the row from one issue to the next: another bug report (converted already), a defect, and back.
        jitaConvertBusy['EBR-1002'] = 'EDR-5';
        crumbText.textContent = 'EBR-1002';
        ensureButtonsPresent();
        m.buttons.next = { key: h() && h().getAttribute('data-key'), disabled: convert().disabled, title: convert().getAttribute('title') };
        crumbText.textContent = 'EDR-77';
        ensureButtonsPresent();
        m.buttons.defect = { holders: qa('#jita-hbtns').length, buttons: order().length };
        crumbText.textContent = 'EBR-1001';
        ensureButtonsPresent();
        m.buttons.home = { order: order(), disabled: convert().disabled, place: place() };
    }

    // ---- the dates ----
    const tgt = jitaDatesTarget(), dates = tgt ? jitaNewDatesEl(m.key, tgt) : null, statusBox = q(SELECTORS.STATUS_FIELD_WRAP);
    m.dates = tgt ? { row: tid(tgt.row), flow: !!tgt.flow, last: tgt.row.lastElementChild === dates, pos: getComputedStyle(dates).position, box: box(dates), rowBox: box(tgt.row), status: box(statusBox) } : null;
    if (dates) { dates.remove(); }
    // ...and on a resolved issue the dates as the script itself reads and paints them, Jira's answer played here (the
    // look the page watcher took at this issue was answered "no network": forgotten for this, and put back after it)
    const ajax0 = $.ajax, asked = [], kids = (el) => Array.prototype.slice.call(el.children);
    $.ajax = (o) => { asked.push(o.url); return $.Deferred().resolve({ fields: { created: '2026-12-14T12:00:00.000+0000', updated: '2026-12-16T12:00:00.000+0000', resolutiondate: '2026-12-15T12:00:00.000+0000' } }).promise(); };
    delete jitaDatesFail[m.key];
    delete jitaDatesCache[m.key];
    jitaShowIssueDates();
    $.ajax = ajax0;
    const painted = q('#jita-issue-dates');
    m.resolved = { asked: asked, rows: painted ? kids(painted).map((r) => ({ text: kids(r).map((s) => s.textContent).join(' '), box: box(r), date: box(r.lastElementChild) })) : [],
        box: box(painted), rowBox: box(tgt && tgt.row), status: box(statusBox) };
    if (painted) { painted.remove(); }
    delete jitaDatesCache[m.key];
    jitaDatesFail[m.key] = Date.now();
    // Jira's own three at the foot of the column are hidden; a date row that the script shows nowhere is left as it is.
    const lastOwn = q('[data-testid="resolved-date.ui.read.meta-date"]'), dueRow = document.createElement('div');
    dueRow.setAttribute('data-testid', 'due-date.ui.read.meta-date');
    dueRow.textContent = 'Due tomorrow';
    if (lastOwn) { lastOwn.parentElement.appendChild(dueRow); }
    jitaHideNativeDates();
    m.nativeDates = qa('[data-testid$="meta-date"]').map((n) => tid(n).split('-date.')[0] + (shown(n) ? ' shown' : ' hidden'));
    dueRow.remove();

    // ---- the status, read and patched by hand ----
    m.patched = JiTA.ui.softRefreshStatus('Attached');
    m.statusAfter = { text: jitaStatusText(), icons: qa('svg', statusBox).length, buttons: qa('button', statusBox).map((b) => b.textContent.trim()) };
    JiTA.ui.softRefreshStatus('Open');

    // ---- the cards of the right column ----
    const made = JiTA.ui._ensureSidebar(), g = q('#jita-side-group'), anchor = JiTA.checklist._anchor();
    m.side = { made: made, cls: g ? g.className : '', prev: tid(g && g.previousElementSibling), next: tid(g && g.nextElementSibling), list: !!q('#jita-sd-list'),
        carried: g ? qa('[data-testid], [data-vc], [inert]', g).length : -1, box: box(g), anchor: tid(anchor), anchorBox: box(anchor) };
    if (g) {
        const head = q('[role="button"]', g), body = q('[data-jita-body]', g);
        head.click();
        m.side.shut = { cls: g.classList.contains('collapsed'), body: shown(body), said: head.getAttribute('aria-expanded') };
        head.click();
        m.side.open = { cls: g.classList.contains('collapsed'), body: shown(body), said: head.getAttribute('aria-expanded') };
    }

    // ---- Declutter: what it lists, and what hiding does ----
    const D = JiTA.declutter, labels = () => D._fieldRows().map((f) => f.label);
    m.fields = D._fieldRows().map((f) => ({ label: f.label, el: tid(f.el), parent: tid(f.el.parentElement), heads: qa(SELECTORS.FIELD_HEADING, f.el).length }));
    m.sections = D._sections().map((s) => ({ name: s.name, el: tid(s.el), titles: qa(SELECTORS.GROUP_TITLE, s.el).length, heads: qa(SELECTORS.SECTION_HEADING, s.el).length }));
    const visible = () => ({ fields: D._fieldRows().filter((f) => shown(f.el)).map((f) => f.label), sections: D._sections().filter((s) => shown(s.el)).map((s) => s.name),
        handles: qa('[data-testid^="work-item-layout.layout-sidebar.reorder-handle-wrap."]').filter(shown).map((h) => tid(h).split('.').pop()), marked: qa('[data-jita-declutter]').length });
    GM_setValue('sdHide_ebr', { fields: ['due date', 'Priority'], sections: data.hide });
    D.apply();
    m.hidden = visible();
    GM_setValue('sdHide_ebr', { fields: [], sections: [] });
    D.apply();
    m.unhidden = visible();
    m.allLabels = labels();

    // ---- Assign to GM: the Zendesk Support view of the Activity section chosen, the one with the composer ----
    const zd = { ctx: 0, opener: 0, item: 0, tab: 0 }, snap = () => [zd.opener, zd.item, zd.ctx], zero = () => { zd.opener = 0; zd.item = 0; };
    // The right column has a group of the same name, another panel (the linked tickets): its header is never to be clicked.
    const ctxTitle = qa(SELECTORS.GROUP_TITLE).filter((t) => /zendesk/i.test(t.textContent))[0], ctxHead = ctxTitle ? ctxTitle.closest('[role="button"]') : null;
    if (ctxHead) { ctxHead.addEventListener('click', () => { zd.ctx++; }); }
    if (data.menu) {
        // Jira's part: a dropdown's button opens and shuts it, its menu drawn a moment after; an item chosen names the view shown.
        const wire = (btn, onPick) => {
            const shutMenu = () => { btn.setAttribute('aria-expanded', 'false'); qa('[data-testid$="apps-dropdown--content--container"]').forEach((n) => { n.remove(); }); };
            btn.addEventListener('click', () => {
                zd.opener++;
                if (btn.getAttribute('aria-expanded') === 'true') { shutMenu(); return; }
                btn.setAttribute('aria-expanded', 'true');
                setTimeout(() => {
                    if (btn.getAttribute('aria-expanded') !== 'true') { return; }
                    btn.insertAdjacentHTML('afterend', data.menu);
                    q('[role="menuitem"]').addEventListener('click', () => { zd.item++; onPick(); shutMenu(); });
                }, 200);
            });
        };
        // found by their own marks, not by the script's selectors: those are what is checked
        const apps = q('[data-testid="work-item-activity-feed.ui.buttons.apps"]'), label = q('[data-testid="activity-feed.selected-tab-label"]'), views = apps.parentElement;
        wire(apps, () => { label.textContent = 'Zendesk Support'; apps.setAttribute('aria-label', 'App: Zendesk Support'); apps.setAttribute('data-is-selected', 'true'); });
        m.zd = { header: ctxHead.textContent.trim() + ' / ' + ctxHead.getAttribute('aria-expanded') };
        m.zd.alone = [jitaClickZendeskTab()].concat(snap());
        m.zd.wide = [await jitaEnsureZendeskTab(), label.textContent].concat(snap());
        zero();
        m.zd.shown = [await jitaEnsureZendeskTab()].concat(snap());
        // the dropdown open already, by the user's own click: its item is clicked, its button left as it is
        label.textContent = 'Comments';
        apps.click();
        await waitFor(() => q('[role="menuitem"]'), 'the Apps menu');
        zero();
        m.zd.openMenu = [jitaClickZendeskTab(), label.textContent].concat(snap());
        // a narrow column: one dropdown of every view in place of the tabs and the Apps button, and no name beside the heading
        label.remove();
        views.innerHTML = data.narrow;
        const compact = q('[data-testid="work-item-activity-feed.ui.compact-activity-dropdown--trigger"]'), name = q('span span', compact);
        wire(compact, () => { name.textContent = 'Zendesk Support'; });
        zero();
        m.zd.narrow = [await jitaEnsureZendeskTab(), compact.textContent.trim()].concat(snap());
        zero();
        m.zd.narrowShown = [await jitaEnsureZendeskTab(), compact.getAttribute('aria-expanded')].concat(snap());
        // no views drawn at all: said at once, not after a wait
        views.innerHTML = '';
        const t0 = Date.now();
        m.zd.none = [await jitaEnsureZendeskTab(), Date.now() - t0 < 1000].concat(snap());
    } else {
        // the page as it was: Zendesk Support is a tab of the Activity section
        const zTab = qa('[role="tab"]').filter((t) => /zendesk/i.test(t.textContent))[0];
        zTab.addEventListener('click', () => { zd.tab++; zTab.setAttribute('aria-selected', 'true'); });
        m.zd = { first: [jitaClickZendeskTab(), zd.tab], second: [jitaClickZendeskTab(), zd.tab], ensured: [await jitaEnsureZendeskTab(), zd.tab] };
    }

    // ---- Close: the status menu opened, its Closed entry picked ----
    const sBtn = q('button', statusBox), picked = [], other = { n: 0 };
    qa('button', statusBox).slice(1).forEach((b) => { b.addEventListener('click', () => { other.n++; }); });
    let sClicks = 0;
    sBtn.addEventListener('click', () => {
        sClicks++;
        setTimeout(() => {   // the menu is drawn a moment after the click
            const menu = document.createElement('div');
            if (data.oldMenu) {
                menu.setAttribute('data-testid', 'issue.fields.status.common.ui.status-lozenge.3');
                menu.innerHTML = '<div><span>Attached</span></div><div><span>Closed</span></div>';
                qa('span', menu).forEach((s) => { s.addEventListener('click', () => { picked.push(s.textContent); }); });
            } else {
                menu.setAttribute('role', 'menu');
                ['Attached', 'Closed as a duplicate', 'Closed'].forEach((t) => {
                    const b = document.createElement('button');
                    b.setAttribute('role', 'menuitem');
                    b.innerHTML = '<span><span>' + t + '</span></span>';
                    b.addEventListener('click', () => { picked.push(t); });
                    menu.appendChild(b);
                });
            }
            document.body.appendChild(menu);
        }, 250);
    });
    jitaCloseClick();
    await waitFor(() => picked.length || alerts.length, 'the Closed entry picked');
    await sleep(250);   // a second pick would come now
    m.close = { status: sClicks, others: other.n, picked: picked };

    // ---- the detail view: the box it sets beside its list ----
    const host = JiTA.dv._findHost(), crumbEl = q(issueItem), detailsEl = q(SELECTORS.VC_DETAILS_GROUP);
    m.dv = host ? { el: tid(host), crumb: host.contains(crumbEl), details: host.contains(detailsEl), box: box(host), cols: box(q('[data-testid="work-item-layout.columns"], .old-columns')) } : null;
    return m;
}
const BUTTON_IDS = ['closeButton', 'convertToDefectButton', 'GMButton', 'translateButton'];
const BUTTON_TEXT = ['Close', 'Convert to Defect', 'Assign to GM', 'Translate'];
// What both makes of the page share.
function issueShared(t, m) {
    ok(t + ': the issue and its status are read off the page', m.key === 'EBR-1001' && m.status === 'Open', m.key + ' / ' + m.status);
    ok(t + ': Translate and the search read the title, the description and the steps', m.title === 'A made-up report about a drone bay' &&
        m.texts.join('|') === 'The drone bay shows no drones after a jump.|Undock, jump, open the drone bay.', m.title + ' / ' + m.texts.join('|'));
    ok(t + ': an issue\'s address is read with or without /jira before it, and no other page\'s is', JSON.stringify(m.paths) === JSON.stringify(['EBR-1001', 'EDR-8030', 'EBR-1', null, null, null]), JSON.stringify(m.paths));
    const b = m.buttons, list = b.list.filter(Boolean);
    ok(t + ': the four buttons are added by the script itself, in their order', list.length === 4 && b.order.join() === BUTTON_IDS.join() && list.map((x) => x.text).join('|') === BUTTON_TEXT.join('|'),
        b.order.join() + ' / ' + list.map((x) => x.text).join('|'));
    if (list.length !== 4) { return false; }
    ok(t + ': each button\'s label is its last child, a span (the Convert spinner is drawn before it)', list.every((x, i) => x.label === BUTTON_TEXT[i]), list.map((x) => x.label).join('|'));
    ok(t + ': adding them again adds nothing, no second handler on a button either', b.again.buttons === 4 && b.again.holders === b.holders && b.again.handlers.join() === '2,2,2,2', JSON.stringify(b.again));
    ok(t + ': taken out by Jira drawing their row again, they are put back', b.back.order.join() === BUTTON_IDS.join() && b.back.holders === b.holders, JSON.stringify(b.back));
    ok(t + ': a button clicked with the mouse gives the focus up, and the ring the page draws around it', b.focus.mouse.join() === 'given up,given up,given up,given up', b.focus.mouse.join());
    ok(t + ': ...one pressed by keyboard keeps it', b.focus.keys.join() === 'kept,kept,kept,kept', b.focus.keys.join());
    ok(t + ': Jira\'s own Created, Updated and Resolved at the foot of the column are hidden, a date shown nowhere else is left', m.nativeDates.join() === 'created hidden,updated hidden,resolved hidden,due shown', m.nativeDates.join());
    const rs = m.resolved;
    ok(t + ': a resolved issue\'s dates are read once, Resolved with them, and stand as three rows: Created, Updated, Resolved', rs.asked.length === 1 && /\?fields=created,updated,resolutiondate$/.test(rs.asked[0]) &&
        rs.rows.map((r) => r.text).join('|') === 'Created 14 Dec 2026|Updated 16 Dec 2026|Resolved 15 Dec 2026', rs.asked.join() + ' / ' + rs.rows.map((r) => r.text).join('|'));
    ok(t + ': ...one under the other, each as wide as the others, their dates ending at one edge',
        rs.rows.length === 3 && rs.rows.every((r, i) => (!i || r.box.t >= rs.rows[i - 1].box.b - PX) && near(r.box.w, rs.rows[0].box.w) && near(r.date.r, rs.rows[0].date.r)),
        rs.rows.map((r) => 'y ' + r1(r.box.t) + '-' + r1(r.box.b) + ' w ' + r1(r.box.w) + ' date to ' + r1(r.date.r)).join(', '));
    ok(t + ': the status patched by hand changes its text and nothing else', m.patched === true && m.statusAfter.text === 'Attached', JSON.stringify(m.statusAfter));
    const s = m.side;
    ok(t + ': the Triage Assistant card is put in the right column, with its list', s.made === true && s.list && /\bjita-side-card\b/.test(s.cls), JSON.stringify({ made: s.made, list: s.list, cls: s.cls }));
    ok(t + ': the card shuts and opens at a click on its header', !!s.shut && s.shut.cls === true && s.shut.body === false && s.shut.said === 'false' && s.open.cls === false && s.open.body === true && s.open.said === 'true',
        JSON.stringify([s.shut, s.open]));
    ok(t + ': Declutter hides the fields and sections chosen, and only those', m.hidden.fields.indexOf('Due date') < 0 && m.hidden.fields.length === m.allLabels.length - (m.allLabels.indexOf('Priority') >= 0 ? 2 : 1),
        'still shown: ' + m.hidden.fields.join(', '));
    ok(t + ': ...and shows them again once they are not chosen', m.unhidden.fields.join() === m.allLabels.join() && m.unhidden.sections.length === m.sections.length && m.unhidden.marked === 0, JSON.stringify(m.unhidden));
    ok(t + ': Close opens the status menu and picks its Closed entry, once', m.close.status === 1 && m.close.others === 0 && m.close.picked.join() === 'Closed' && m.alerts.length === 0,
        JSON.stringify(m.close) + ' ' + m.alerts.join(' | '));
    ok(t + ': the detail view finds the box holding both columns', !!m.dv && m.dv.crumb && m.dv.details, JSON.stringify(m.dv));
    return true;
}
function issueChecks(m) {
    const t = 'Issue page';
    ok(t + ': the page is known as the new make', m.newPage === true, String(m.newPage));
    if (!issueShared(t, m)) { return; }
    const b = m.buttons, list = b.list, p = b.place || {}, under = (x) => !!x && x.under === true && x.cls === 'jita-under' && x.rowKids === 3 && !x.last;
    ok(t + ': the buttons stand in one holder, on a line of its own right after the box of the title\'s line', b.holders === 1 && under(p) && list.every((x) => x.parent === 'jita-hbtns'), JSON.stringify({ holders: b.holders, place: b.place }));
    ok(t + ': ...which leaves the row of icon buttons to Jira\'s three, and the title the whole line up to them', p.rowKids === 3 && !!b.line && near(b.row.w, 3 * 32 + 2 * 4) && b.title.w >= b.line.w - b.row.w - 8 - PX,
        'title ' + r1(b.title.w) + ' wide, icon buttons ' + r1(b.row.w) + ', of a line of ' + r1(b.line && b.line.w) + '; the row holds ' + p.rowKids);
    ok(t + ': they are text buttons of their own make, their labels whole', list.every((x) => x.cls === 'jita-hbtn' && !x.cut && x.box.w > 40), list.map((x) => x.cls + ' ' + r1(x.box.w) + (x.cut ? ' cut' : '')).join(', '));
    ok(t + ': the row is found with two or three of its icon buttons there; with one alone a box around it, and the title\'s line all the same', b.rows.length === 8 && b.rows.every(Boolean), JSON.stringify(b.rows));
    ok(t + ': taken out with their holder, they are put back under the title\'s line', under(b.back.place), JSON.stringify(b.back));
    ok(t + ': a holder standing elsewhere is moved back under the line, buttons and all', b.moved.holders === 1 && under(b.moved.place) && b.moved.order.join() === BUTTON_IDS.join(), JSON.stringify(b.moved));
    ok(t + ': ...and so is one in the right box that does not follow the line', under(b.front), JSON.stringify(b.front));
    ok(t + ': while the title is edited, its heading gone, the buttons stay under the line', under(b.edited), JSON.stringify(b.edited));
    const c = b.climb;
    ok(t + ': the holder follows the line\'s own box where that stands in a column, with or without a header known around it', c.plain === true && c.noHeader === true, JSON.stringify(c));
    ok(t + ': ...or the first box up from it whose parent stacks what it holds', c.up === true && c.top === true, JSON.stringify(c));
    ok(t + ': ...none outside the header, none more than three boxes up where no header is known, none when title and icon buttons share no box', c.inHeader === true && c.noHeaderFar === true && c.apart === true, JSON.stringify(c));
    ok(t + ': a title whose box is not known is found by its heading', c.byHeading === true, JSON.stringify(c));
    ok(t + ': with no title drawn the holder is the last thing in the row of icon buttons, in its look there', !!b.bare && b.bare.under === false && b.bare.last === true && b.bare.cls === '' && b.bare.rowKids === 4, JSON.stringify(b.bare));
    ok(t + ': ...and goes under the title once that is drawn', under(b.drawn), JSON.stringify(b.drawn));
    ok(t + ': on another bug report in the same row, Convert to Defect is set for that report', b.next.key === 'EBR-1002' && b.next.disabled === true && /EDR-5/.test(b.next.title || ''), JSON.stringify(b.next));
    ok(t + ': on a defect the buttons go', b.defect.holders === 0 && b.defect.buttons === 0, JSON.stringify(b.defect));
    ok(t + ': ...and are there again on a bug report, Convert to Defect free', b.home.order.join() === BUTTON_IDS.join() && b.home.disabled === false && under(b.home.place), JSON.stringify(b.home));
    ok(t + ': the buttons take a click and keep their label on one line', b.look.cursor === 'pointer' && b.look.nowrap === 'nowrap', JSON.stringify(b.look));
    ok(t + ': ...as high as the icon buttons, on one line under the title and the icon buttons, from the title\'s left edge on, none over another',
        list.every((x) => near(x.box.h, b.agents.h) && near(x.box.t, list[0].box.t)) && list[0].box.t >= Math.max(b.title.b, b.agents.b) - PX && near(list[0].box.l, b.title.l) &&
        list.every((x, i) => !i || x.box.l >= list[i - 1].box.r - PX),
        'title x ' + r1(b.title.l) + ' to y ' + r1(b.title.b) + ', icons ' + r1(b.agents.h) + ' high to y ' + r1(b.agents.b) + '; buttons ' + list.map((x) => r1(x.box.l) + '-' + r1(x.box.r) + ' y ' + r1(x.box.t) + ' h ' + r1(x.box.h)).join(', '));
    ok(t + ': in a box that sets what it holds in its middle they still start at its left', near(b.middle.holder.l, b.middle.col.l) && b.middle.holder.w < b.middle.col.w - 100,
        'holder ' + r1(b.middle.holder.l) + '-' + r1(b.middle.holder.r) + ' in ' + r1(b.middle.col.l) + '-' + r1(b.middle.col.r));
    const nw = b.narrow;
    ok(t + ': in a column too narrow for the four on a line they wrap, none past the column\'s edge and none over another',
        new Set(nw.list.map((x) => Math.round(x.t))).size >= 2 && nw.list.every((x) => x.l >= nw.col.l - PX && x.r <= nw.col.r + PX) &&
        nw.list.every((x, i) => nw.list.every((y, j) => i === j || x.r <= y.l + PX || y.r <= x.l + PX || x.b <= y.t + PX || y.b <= x.t + PX)),
        'column ' + r1(nw.col.l) + '-' + r1(nw.col.r) + '; buttons ' + nw.list.map((x) => r1(x.l) + '-' + r1(x.r) + ' y ' + r1(x.t)).join(', '));
    const d = m.dates;
    ok(t + ': the dates go on top of the right column, the last thing in the box of the status', !!d && d.row === 'work-item-layout.layout-sidebar.sticky-status-container' && d.flow && d.last, JSON.stringify(d && { row: d.row, flow: d.flow, last: d.last }));
    ok(t + ': ...under the status, in the flow of the page, inside that box', !!d && d.pos === 'static' && d.box.t >= d.status.b - PX && d.box.l >= d.rowBox.l - PX && d.box.r <= d.rowBox.r + PX && d.box.b <= d.rowBox.b + PX,
        d ? d.pos + ', dates y ' + r1(d.box.t) + '-' + r1(d.box.b) + ', status to ' + r1(d.status.b) + ', box to ' + r1(d.rowBox.b) : 'no target');
    const rs = m.resolved;
    ok(t + ': ...a resolved issue\'s three rows too', !!rs.box && rs.box.t >= rs.status.b - PX && rs.box.l >= rs.rowBox.l - PX && rs.box.r <= rs.rowBox.r + PX && rs.box.b <= rs.rowBox.b + PX,
        rs.box ? 'dates y ' + r1(rs.box.t) + '-' + r1(rs.box.b) + ', status to ' + r1(rs.status.b) + ', box to ' + r1(rs.rowBox.b) : 'not painted');
    ok(t + ': the status patched by hand keeps its two icons, and the buttons beside it', m.statusAfter.icons === 2 && m.statusAfter.buttons.join('|') === 'Attached|1|More actions', JSON.stringify(m.statusAfter));
    const s = m.side;
    ok(t + ': the card stands between Details and Development', /reorder-section\.details$/.test(s.prev) && /reorder-section\.dev$/.test(s.next) && /reorder-section\.details$/.test(s.anchor), s.prev + ' / ' + s.next + ' / ' + s.anchor);
    ok(t + ': ...built by hand, nothing of a Jira group copied into it', /\bjita-ta-manual\b/.test(s.cls) && s.carried === 0, s.cls + ', ' + s.carried + ' of Jira\'s marks');
    ok(t + ': ...as wide as the section above it', near(s.box.l, s.anchorBox.l) && near(s.box.w, s.anchorBox.w), r1(s.box.l) + ' ' + r1(s.box.w) + ' / ' + r1(s.anchorBox.l) + ' ' + r1(s.anchorBox.w));
    ok(t + ': Declutter lists every field by its label, left column and right', m.fields.map((f) => f.label).join('|') === 'Description|Reproduction Steps|EVE Server|Computer Info|Assignee|Reporter|Labels|Due date|Priority',
        m.fields.map((f) => f.label).join('|'));
    ok(t + ': a field\'s row is its own box and no other field\'s, a field alone in its box of fields too',
        m.fields.every((f) => f.heads === 1 && f.parent === 'work-item-dynamic-field-mapper.pinned-fields-section'), m.fields.filter((f) => f.heads !== 1 || !/pinned-fields-section$/.test(f.parent)).map((f) => f.label + ' in ' + f.parent).join('; '));
    ok(t + ': it lists the groups and the plain sections of the right column', m.sections.map((x) => x.name).join('|') === 'Development|Sentry|Zendesk Support|Details|Automation|Apps', m.sections.map((x) => x.name).join('|'));
    const sec = (n) => m.sections.filter((x) => x.name === n)[0] || {};
    ok(t + ': Development is its whole section, an app only itself, a plain section itself', /reorder-section\.dev$/.test(sec('Development').el) && sec('Sentry').titles === 1 && sec('Zendesk Support').titles === 1 &&
        !/reorder-section/.test(sec('Sentry').el) && /reorder-section\.automation$/.test(sec('Automation').el) && /reorder-section\.apps$/.test(sec('Apps').el) && sec('Apps').titles === 2,
        m.sections.map((x) => x.name + ' = ' + x.el + ' (' + x.titles + ')').join('; '));
    ok(t + ': hidden sections go with their handles, the others stay', m.hidden.sections.join('|') === 'Zendesk Support|Details|Apps' && m.hidden.handles.join('|') === 'details|apps', JSON.stringify(m.hidden));
    // Each result: what the script said, then the clicks on the dropdown's button, on its Zendesk Support item, and on the
    // header of the right column's group of the same name.
    const z = m.zd;
    ok(t + ': the right column\'s Zendesk Support group, open, reads that name alone; it is not the panel, and is left alone', z.header === 'Zendesk Support / true' && JSON.stringify(z.alone) === '[false,0,0,0]', z.header + ' ' + JSON.stringify(z.alone));
    ok(t + ': Assign to GM opens the Activity row\'s Apps dropdown and picks Zendesk Support there', JSON.stringify(z.wide) === '[true,"Zendesk Support",1,1,0]', JSON.stringify(z.wide));
    ok(t + ': ...shown already, nothing is clicked', JSON.stringify(z.shown) === '[true,0,0,0]', JSON.stringify(z.shown));
    ok(t + ': ...the dropdown open already, its item is clicked and its button is not', JSON.stringify(z.openMenu) === '[true,"Zendesk Support",0,1,0]', JSON.stringify(z.openMenu));
    ok(t + ': in a narrow column the one dropdown of views is opened, and Zendesk Support picked', JSON.stringify(z.narrow) === '[true,"Zendesk Support",1,1,0]', JSON.stringify(z.narrow));
    ok(t + ': ...shown already, the dropdown reading its name is not opened', JSON.stringify(z.narrowShown) === '[true,"false",0,0,0]', JSON.stringify(z.narrowShown));
    ok(t + ': with no views drawn at all, it says so at once', JSON.stringify(z.none) === '[false,true,0,0,0]', JSON.stringify(z.none));
    ok(t + ': the detail view takes the two columns, or a box around them of the same place and width', near(m.dv.box.l, m.dv.cols.l) && near(m.dv.box.w, m.dv.cols.w) && near(m.dv.box.t, m.dv.cols.t), JSON.stringify([m.dv.el, m.dv.box, m.dv.cols]));
}
function issueOldChecks(m) {
    const t = 'Issue page as it was';
    ok(t + ': the page is not taken for the new make', m.newPage === false, String(m.newPage));
    if (!issueShared(t, m)) { return; }
    const b = m.buttons, list = b.list;
    ok(t + ': the buttons follow the quick-add button, in its look, with no holder', b.holders === 0 && b.afterTrigger && list.every((x) => x.cls === 'css-trigger' && x.parent !== 'jita-hbtns'), JSON.stringify({ holders: b.holders, after: b.afterTrigger, cls: list.map((x) => x.cls) }));
    const d = m.dates;
    ok(t + ': the dates go in the bar of the action icons, set at its left', !!d && d.row === 'jira-issue-header-actions' && !d.flow && d.pos === 'absolute', JSON.stringify(d && { row: d.row, flow: d.flow, pos: d.pos }));
    const rs = m.resolved;
    ok(t + ': ...a resolved issue\'s three rows not past the bar\'s top or bottom', !!rs.box && rs.box.t >= rs.rowBox.t - PX && rs.box.b <= rs.rowBox.b + PX,
        rs.box ? 'dates y ' + r1(rs.box.t) + '-' + r1(rs.box.b) + ', bar ' + r1(rs.rowBox.t) + '-' + r1(rs.rowBox.b) : 'not painted');
    const s = m.side;
    ok(t + ': the card follows the Details slot, copied from a Jira group', s.prev === 'issue-view-context-items-details-panel-slot' && /\bjita-ta-native\b/.test(s.cls), s.prev + ' / ' + s.cls);
    ok(t + ': Declutter lists the fields and the groups, a group\'s name without its sub-title', m.fields.map((f) => f.label).join('|') === 'Assignee|Labels|Due date|Environment' && m.sections.map((x) => x.name).join('|') === 'Details|Development|More fields',
        m.fields.map((f) => f.label).join('|') + ' / ' + m.sections.map((x) => x.name).join('|'));
    ok(t + ': hidden groups go, the others stay', m.hidden.sections.join('|') === 'Details|More fields', JSON.stringify(m.hidden));
    ok(t + ': Assign to GM clicks the Activity section\'s Zendesk Support tab, once', JSON.stringify(m.zd.first) === '[true,1]' && JSON.stringify(m.zd.second) === '[true,1]' && JSON.stringify(m.zd.ensured) === '[true,1]', JSON.stringify(m.zd));
}

// ================= 13. Zendesk Support first, and the comments beside it =================
// The new issue page with Jira's part of the Activity section played here (zendeskPage, below): the Apps button draws its
// menu a moment after a click; an item picked shows that view, shuts the menu and hands the keyboard back to the button,
// which the browser then scrolls into view; Jira answers for a report's comments. The script does the rest by itself
// (JiTA.zdsplit, called by its own page watcher). Five views, so a breakage of one does not wait for the others: the view
// picked on a bug report, the comments drawn beside it, the room each of the two has, a comment written and saved, and one given up. Nothing in them waits for what a breakage could keep from
// happening: each step is given its time, then measured.
// Runs in the page: the made-up issue page with its left column scrolling on its own and the Activity section below what
// it shows, as on the real page.
function zendeskPage(data) {
    const q = (s, root) => (root || document).querySelector(s), qa = (s, root) => Array.prototype.slice.call((root || document).querySelectorAll(s));
    const P = { q: q, qa: qa, asked: [], failing: false, clicks: { apps: 0, item: 0, comments: 0, line: 0, reply: [] }, draft: false };
    const ajax = $.ajax;
    $.ajax = (o) => {
        if (!/\/comment\?/.test(o.url)) { return ajax(o); }
        P.asked.push(o.url);
        const d = $.Deferred();
        setTimeout(() => { if (P.failing) { d.reject({ status: 503 }); } else { d.resolve(JSON.parse(JSON.stringify(data.comments))); } }, 40);
        return d.promise();
    };
    document.body.insertAdjacentHTML('beforeend', data.html);
    P.cols = q('[data-testid="work-item-layout.columns"]');
    P.col = q('[data-testid="work-item-layout.content-section"]');
    P.cols.style.width = '1700px';
    P.col.style.cssText = 'height: 420px; overflow: hidden auto;';
    q('[data-testid="work-item.description-field-section"]').style.minHeight = '700px';
    P.apps = q('[data-testid="work-item-activity-feed.ui.buttons.apps"]');
    P.label = q('[data-testid="activity-feed.selected-tab-label"]');
    P.tabpanel = q('#work-item-activity-feed-tabpanel');
    P.region = P.tabpanel.parentElement;
    P.crumb = q(issueItem + ' span');
    // Jira's Comments view has the "Add a comment" line; a click on it gives way to the editor a moment later (which Jira
    // would also give the keyboard: left out here, so that the script has to).
    P.view = (name) => {
        P.label.textContent = name;
        P.tabpanel.innerHTML = name === 'Zendesk Support' ? data.panel : data.commentsView;
        arm();
    };
    // ...and P.shut shuts that editor again: with a number, as on a comment saved (it joins Jira's list, and Jira's answer
    // for the report's comments), with none, as on one given up. With P.draft set, the view comes with that box open
    // already, as Jira brings back a comment left unsaved. A comment's Reply button gives it a reply box of its own a
    // moment later, which P.shutReply shuts the same way: a reply saved stands under its comment, with a number but not as
    // an entry of the list.
    const EDITOR = '<div class="ProseMirror" contenteditable="true" role="textbox"';
    const answer = (id, text) => {
        data.comments.comments.unshift({ id: id, author: { displayName: 'ISD Me' }, created: '2026-12-17T12:00:00.000+0000', updated: '2026-12-17T12:00:00.000+0000', body: text, renderedBody: '<p>' + text + '</p>' });
        data.comments.total++;
    };
    const arm = () => {
        const line = q('[data-testid="issue-view-activity-comment.comment-add-editor.textarea"]', P.tabpanel);
        if (line) {
            const home = line.parentElement, shutHtml = home.innerHTML;
            const open = () => {
                home.innerHTML = EDITOR + '></div>';
                P.shut = (id) => {
                    home.innerHTML = shutHtml;
                    arm();
                    const ul = q('[data-testid="issue.activity.comments-list"] ul', P.tabpanel);
                    if (!id || !ul) { return; }   // given up; or the view is another by now
                    ul.insertAdjacentHTML('beforeend', '<li tabindex="-1" data-pagination-comment-id="' + id + '"><p>My new comment.</p></li>');
                    answer(id, 'My new comment.');
                };
            };
            line.addEventListener('click', () => { P.clicks.line++; setTimeout(open, 100); });
            if (P.draft) { P.draft = false; open(); }
        }
        qa('[data-testid="issue-comment-base.ui.comment.custom-comment.reply-tooltip"]', P.tabpanel).forEach((button) => {
            if (button.getAttribute('data-lc-armed')) { return; }
            button.setAttribute('data-lc-armed', '1');
            const li = button.closest('li'), of = li.getAttribute('data-pagination-comment-id');
            button.addEventListener('click', () => {
                P.clicks.reply.push(of);
                setTimeout(() => {
                    li.insertAdjacentHTML('beforeend', '<div data-lc="reply-box">' + EDITOR + ' data-lc-reply="' + of + '"></div></div>');
                    P.shutReply = (id) => {
                        const box = q('[data-lc="reply-box"]', li);
                        if (box) { box.remove(); }
                        if (!id || !li.isConnected) { return; }
                        li.insertAdjacentHTML('beforeend', '<div><span data-testid="comment-base-item-' + id + '" data-comment-id="' + id + '"><p>My reply.</p></span></div>');
                        answer(id, 'My reply.');
                    };
                }, 100);
            });
        });
    };
    P.replying = () => (document.activeElement ? document.activeElement.getAttribute('data-lc-reply') : null);
    P.editing = () => !!document.activeElement && document.activeElement.classList.contains('ProseMirror');
    const shutMenu = () => { P.apps.setAttribute('aria-expanded', 'false'); qa('[data-testid$="apps-dropdown--content--container"]').forEach((n) => { n.remove(); }); };
    P.apps.addEventListener('click', () => {
        P.clicks.apps++;
        if (P.apps.getAttribute('aria-expanded') === 'true') { shutMenu(); return; }
        P.apps.setAttribute('aria-expanded', 'true');
        setTimeout(() => {
            if (P.apps.getAttribute('aria-expanded') !== 'true') { return; }
            P.apps.insertAdjacentHTML('afterend', data.menu);
            q('[role="menuitem"]').addEventListener('click', () => { P.clicks.item++; P.view('Zendesk Support'); shutMenu(); P.apps.focus(); });
        }, 150);
    });
    q('[data-testid="work-item-activity-feed.ui.buttons.Comments"]').addEventListener('click', () => { P.clicks.comments++; setTimeout(() => { P.view('Comments'); }, 100); });   // drawn a moment later
    P.sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    P.focus = () => (document.activeElement === document.body ? 'body' : (document.activeElement.getAttribute('data-testid') || document.activeElement.tagName));
    // a switch of JiTA's Settings, by its label: is it on, and a click on it
    P.setting = (name) => { if (!q('#jita-menu.jita-settings-view')) { JiTA.menu.open(); } return qa('#jita-menu .jita-menu-row').filter((r) => q('.lbl', r) && q('.lbl', r).firstChild.textContent === name).map((r) => q('.jita-sw', r))[0] || null; };
    return P;
}
// ---- the view picked by itself ----
async function zdFirstView(data) {
    const { box } = window.__lc;
    const P = (0, eval)('(' + data.page + ')')(data), q = P.q, col = P.col, clicks = P.clicks, sleep = P.sleep;
    const PICKED = 800;   // the page watcher's look, the menu drawn, the item picked, and the reader put back, three times in a quarter second
    const m = { start: { scroll: col.scrollTop, appsBelow: box(P.apps).t > box(col).b, label: P.label.textContent } };
    // Neither switch has been touched: nothing is picked, and Settings shows the switch off. Turned on there, it takes at once.
    await sleep(500);
    const sw0 = P.setting('Zendesk Support first');
    m.untouched = { label: P.label.textContent, apps: clicks.apps, pane: !!q('#jita-zdc'), there: !!sw0, on: !!sw0 && sw0.classList.contains('on') };
    GM_setValue('sdZdComments', true);   // the comments too: their Write a comment button is used below
    if (sw0) { sw0.click(); }
    JiTA.menu.close();
    await sleep(PICKED);
    m.first = { label: P.label.textContent, clicks: Object.assign({}, clicks), scroll: col.scrollTop, focus: P.focus() };
    // The user's own pick: Jira's Comments view, by the Write a comment button of the comments beside Zendesk Support.
    let a = clicks.apps;
    if (q('#jita-zdc .jzc-write')) { q('#jita-zdc .jzc-write').click(); }
    await sleep(700);   // the view drawn, its Add a comment line clicked, the editor drawn and given the keyboard
    m.write = { comments: clicks.comments, label: P.label.textContent, apps: clicks.apps - a, line: clicks.line, editing: P.editing() };
    // Another bug report, opened while the user types in a box elsewhere on the page.
    col.scrollTop = 0;
    const typing = document.createElement('input');
    col.insertBefore(typing, col.firstChild);
    typing.focus();
    a = clicks.apps;
    let i = clicks.item;
    P.crumb.textContent = 'EBR-1002';
    await sleep(PICKED);
    m.next = { label: P.label.textContent, apps: clicks.apps - a, item: clicks.item - i, scroll: col.scrollTop, typing: document.activeElement === typing };
    typing.remove();
    // One more, the user already writing a comment in the Activity section when it is looked at.
    P.view('Comments');
    const editor = document.createElement('div');
    editor.setAttribute('contenteditable', 'true');
    P.tabpanel.appendChild(editor);
    editor.focus();
    a = clicks.apps;
    P.crumb.textContent = 'EBR-1003';
    await sleep(500);
    m.writing = { apps: clicks.apps - a, label: P.label.textContent, editing: document.activeElement === editor };
    editor.remove();
    // A defect.
    P.view('Comments');
    a = clicks.apps;
    P.crumb.textContent = 'EDR-77';
    await sleep(500);
    m.defect = { apps: clicks.apps - a, label: P.label.textContent };
    // The switch in Settings, turned off: the next bug report stays on Comments.
    const sw = P.setting('Zendesk Support first');
    m.setting = { there: !!sw, on: !!sw && sw.classList.contains('on') };
    if (sw) { sw.click(); }
    const after = P.setting('Zendesk Support first');
    m.setting.kept = GM_getValue('sdZdFirst', null);
    m.setting.onAfter = !!after && after.classList.contains('on');
    a = clicks.apps;
    P.crumb.textContent = 'EBR-1004';
    await sleep(500);
    m.setting.apps = clicks.apps - a;
    m.setting.label = P.label.textContent;
    return m;
}
function zdFirstChecks(m) {
    const t = 'Zendesk first', J = JSON.stringify;
    ok(t + ': the report starts on Comments, its Activity section below what the column shows', m.start.label === 'Comments' && m.start.appsBelow && m.start.scroll === 0, J(m.start));
    ok(t + ': with its switch never touched nothing is picked, and Settings shows the switch off', m.untouched.label === 'Comments' && m.untouched.apps === 0 && m.untouched.pane === false && m.untouched.there && m.untouched.on === false, J(m.untouched));
    ok(t + ': the switch turned on, the bug report on screen is put on Zendesk Support by itself: the Apps dropdown opened once, its item picked', m.first.label === 'Zendesk Support' && m.first.clicks.apps === 1 && m.first.clicks.item === 1 && m.first.clicks.comments === 0 && m.first.clicks.line === 0, m.first.label + ' ' + J(m.first.clicks));
    ok(t + ': ...and the reader is left where they were: the column not scrolled down to the dropdown, the keyboard not left on it', m.first.scroll === 0 && m.first.focus === 'body', J({ scroll: m.first.scroll, focus: m.first.focus }));
    ok(t + ': the user going to Jira\'s Comments view has picked it: Zendesk Support is not put back', m.write.comments === 1 && m.write.label === 'Comments' && m.write.apps === 0, J(m.write));
    ok(t + ': ...and their comment box is opened with one click, the keyboard in it', m.write.line === 1 && m.write.editing === true, J(m.write));
    ok(t + ': on the next bug report it is picked again', m.next.label === 'Zendesk Support' && m.next.apps === 1 && m.next.item === 1, J(m.next));
    ok(t + ': ...the user typing elsewhere keeps the keyboard, and the column stays where it was', m.next.typing === true && m.next.scroll === 0, J({ typing: m.next.typing, scroll: m.next.scroll }));
    ok(t + ': a report whose user is already writing a comment is left on Comments, and the comment with the keyboard', m.writing.apps === 0 && m.writing.label === 'Comments' && m.writing.editing === true, J(m.writing));
    ok(t + ': a defect is left on the view Jira gives it', m.defect.apps === 0 && m.defect.label === 'Comments', J(m.defect));
    ok(t + ': Settings has its switch, on; a click turns it off and keeps that', m.setting.there && m.setting.on === true && m.setting.kept === false && m.setting.onAfter === false, J(m.setting));
    ok(t + ': ...and the next bug report stays on Comments', m.setting.apps === 0 && m.setting.label === 'Comments', J(m.setting));
}
// ---- the comments beside Zendesk Support: what is drawn ----
async function zdCommentsView(data) {
    const { box } = window.__lc;
    window.__zdcHit = 0;   // Zendesk Support first stays off: the view is picked by hand here, as the user would
    const P = (0, eval)('(' + data.page + ')')(data), q = P.q, qa = P.qa, sleep = P.sleep, region = P.region, tabpanel = P.tabpanel, asked = P.asked;
    const shown = (el) => !!el && el.getClientRects().length > 0;
    const DRAWN = 420;   // the page watcher's look, Jira's answer, the comments drawn
    // Its switch never touched: Zendesk Support shown has no comments of JiTA's beside it. Turned on, with another view shown: none either.
    P.view('Zendesk Support');
    await sleep(350);
    const untouched = { pane: !!q('#jita-zdc'), asked: asked.length };
    P.view('Comments');
    GM_setValue('sdZdComments', true);
    await sleep(300);
    const m = { untouched: untouched, before: { pane: !!q('#jita-zdc'), asked: asked.length, mark: region.getAttribute('data-jita-zdc') } };
    P.view('Zendesk Support');
    await sleep(DRAWN);
    const pane = q('#jita-zdc');
    if (!pane) { m.pane = null; return m; }
    const cards = () => qa('#jita-zdc .jzc-c').map((c) => ({ who: q('.jzc-who', c).textContent, when: q('.jzc-when', c).textContent, reply: !!q('.jzc-reply', c), text: q('.jzc-body', c).textContent.replace(/\s+/g, ' ').trim() }));
    const list = q('.jzc-list', pane);
    m.pane = { key: pane.getAttribute('data-key'), asked: asked.slice(), last: region.lastElementChild === pane, kids: region.children.length, n: q('.jzc-n', pane).textContent, cards: cards(), panel: box(tabpanel),
        heading: q('.jzc-fold', pane).textContent, notes: qa('.jzc-note', pane).length };
    // what a comment's HTML may not bring along (the second comment is the hostile one)
    const hostile = qa('#jita-zdc .jzc-c')[1] || pane;
    m.clean = { hit: window.__zdcHit, banned: qa('script, iframe, form, input, svg, style', hostile).length,
        attrs: qa('*', hostile).filter((e) => Array.prototype.some.call(e.attributes, (a) => /^on/i.test(a.name) || a.name === 'style' || a.name === 'id')).map((e) => e.tagName),
        links: qa('a', hostile).map((a) => [a.textContent, a.getAttribute('href'), a.getAttribute('target'), a.getAttribute('rel')]), imgs: qa('img', hostile).map((i) => [i.getAttribute('src'), i.getAttribute('loading')]) };
    // folded to its heading, and unfolded
    const fold = q('.jzc-fold', pane);
    fold.click();
    m.shut = { cls: pane.className, list: shown(list), buttons: qa('.jzc-again, .jzc-write', pane).filter(shown).length, said: fold.getAttribute('aria-expanded'), kept: GM_getValue('sdZdCommentsShut', null), panel: box(tabpanel), box: box(pane) };
    fold.click();
    m.open = { cls: pane.className, list: shown(list), said: fold.getAttribute('aria-expanded'), kept: GM_getValue('sdZdCommentsShut', null) };
    // read again; a read that fails leaves what is shown
    let n = asked.length;
    q('.jzc-again', pane).click();
    await sleep(140);
    m.again = { asked: asked.length - n, cards: cards().length };
    P.failing = true;
    q('.jzc-again', pane).click();
    await sleep(140);
    m.failed = { cards: cards().length, n: q('.jzc-n', pane).textContent };
    P.failing = false;
    // another report while Zendesk Support stays the view: its comments, not the last report's
    n = asked.length;
    P.crumb.textContent = 'EDR-77';
    await sleep(DRAWN);
    const now = q('#jita-zdc');
    m.other = { key: now && now.getAttribute('data-key'), panes: qa('#jita-zdc').length, asked: asked.slice(n), cards: cards().length };
    // the switch in Settings: turned off while the comments are shown, they go at once
    const sw = P.setting('Comments beside Zendesk Support');
    m.setting = { there: !!sw, on: !!sw && sw.classList.contains('on'), paneBefore: !!q('#jita-zdc') };
    if (sw) { sw.click(); }
    m.setting.pane = !!q('#jita-zdc');
    m.setting.mark = region.getAttribute('data-jita-zdc');
    m.setting.kept = GM_getValue('sdZdComments', null);
    return m;
}
function zdCommentsChecks(m) {
    const t = 'Zendesk comments', J = JSON.stringify;
    ok(t + ': with its switch never touched, Zendesk Support has no comments of JiTA\'s beside it', m.untouched.pane === false && m.untouched.asked === 0, J(m.untouched));
    ok(t + ': with another view shown there are no comments of JiTA\'s, and Jira is not asked for any', m.before.pane === false && m.before.asked === 0 && m.before.mark === null, J(m.before));
    const p = m.pane;
    ok(t + ': Zendesk Support shown, the report\'s comments are drawn', !!p && p.key === 'EBR-1001', p ? p.key : 'no comments drawn');
    if (!p) { return; }
    ok(t + ': they are asked of Jira once, the newest first, rendered', p.asked.length === 1 && /\/rest\/api\/2\/issue\/EBR-1001\/comment\?expand=renderedBody&orderBy=-created&maxResults=100$/.test(p.asked[0]), J(p.asked));
    ok(t + ': they go into the Activity section after the view shown, as its second and last thing, under a heading with their number', p.kids === 2 && p.last && p.heading === 'Comments3' && p.n === '3' && p.notes === 0,
        J({ kids: p.kids, last: p.last, heading: p.heading, notes: p.notes }));
    ok(t + ': each with who wrote it and when, an edited one marked, a nameless author called Someone', p.cards.length === 3 && p.cards[0].who === 'ISD Newest' && /^17 Dec 2026, \d\d:15$/.test(p.cards[0].when) &&
        p.cards[1].who === 'ISD Careless' && /^16 Dec 2026, \d\d:00 \(edited\)$/.test(p.cards[1].when) && p.cards[2].who === 'Someone' && /^15 Dec 2026, \d\d:00$/.test(p.cards[2].when), J(p.cards.map((c) => [c.who, c.when])));
    ok(t + ': each with a Reply button after its time', p.cards.length === 3 && p.cards.every((c) => c.reply), J(p.cards.map((c) => c.reply)));
    ok(t + ': their text as Jira renders it, and the plain text where no rendering came', p.cards.length === 3 && /^Reproduced on the test server\. onetwo( line \d+)+$/.test(p.cards[0].text) && p.cards[1].text === 'Styled texta bad link EDR-1' &&
        p.cards[2].text === 'Only the plain text of this one came.', J(p.cards.map((c) => c.text.slice(0, 60))));
    const c = m.clean;
    ok(t + ': a comment brings no script, frame, form or drawing along, and nothing of it ran', c.hit === 0 && c.banned === 0, J([c.hit, c.banned]));
    ok(t + ': ...no handler, style or id on what is left', c.attrs.length === 0, c.attrs.join());
    ok(t + ': ...a link keeps a web address only, and opens in a tab of its own', J(c.links) === J([['a bad link', null, '_blank', 'noopener noreferrer'], ['EDR-1', '/browse/EDR-1', '_blank', 'noopener noreferrer']]), J(c.links));
    ok(t + ': ...a picture keeps a web address only, and is loaded when it comes into view', J(c.imgs) === J([[null, 'lazy'], ['/secure/attachment/1/shot.png', 'lazy']]), J(c.imgs));
    ok(t + ': folded, only the heading is left, the fold remembered, and Zendesk Support takes the room', m.shut.cls === 'shut' && m.shut.list === false && m.shut.buttons === 0 && m.shut.said === 'false' && m.shut.kept === true &&
        m.shut.panel.w > p.panel.w + 200 && m.shut.box.h < 60, J({ cls: m.shut.cls, list: m.shut.list, buttons: m.shut.buttons, said: m.shut.said, kept: m.shut.kept }) + ' panel ' + r1(m.shut.panel.w) + ' (was ' + r1(p.panel.w) + '), heading ' + r1(m.shut.box.h) + ' high');
    ok(t + ': ...and unfolded again at a click', m.open.cls === '' && m.open.list === true && m.open.said === 'true' && m.open.kept === false, J(m.open));
    ok(t + ': the ↻ button asks Jira again, though it was asked a moment ago', m.again.asked === 1 && m.again.cards === 3, J(m.again));
    ok(t + ': a read that fails leaves the comments that are shown', m.failed.cards === 3 && m.failed.n === '3', J(m.failed));
    ok(t + ': another report shown while Zendesk Support stays the view: its comments take the place of the last report\'s, on a defect too', m.other.key === 'EDR-77' && m.other.panes === 1 && m.other.asked.length === 1 &&
        /\/issue\/EDR-77\/comment\?/.test(m.other.asked[0]) && m.other.cards === 3, J(m.other));
    ok(t + ': Settings has their switch, on; turned off, they go at once, with their mark, and that is kept', m.setting.there && m.setting.on === true && m.setting.paneBefore === true && m.setting.pane === false && m.setting.mark === null && m.setting.kept === false, J(m.setting));
}
// ---- the comments beside Zendesk Support: the room each has ----
async function zdRoomView(data) {
    const { box } = window.__lc;
    GM_setValue('sdZdComments', true);
    const P = (0, eval)('(' + data.page + ')')(data), q = P.q, sleep = P.sleep, region = P.region, tabpanel = P.tabpanel;
    const DRAWN = 420, how = () => region.getAttribute('data-jita-zdc');
    // As on the real page: a column as high as a window, and the report's header in a box that sticks to its top.
    P.col.style.height = '900px';
    const head = q('#jira-issue-header'), bar = document.createElement('div');
    bar.style.cssText = 'position: sticky; top: 0; z-index: 2; padding: 10px 0; background: #fff;';
    head.parentNode.insertBefore(bar, head);
    bar.appendChild(head);
    const row = bar.appendChild(document.createElement('div'));   // a row Jira may draw into the bar: none yet
    // Zendesk Support chosen, its panel still loading (an empty box), in a section with room for the comments beside an
    // empty box but not beside the panel's row of selects: one above the other from the start, not once it has loaded
    region.style.width = '1000px';
    P.label.textContent = 'Zendesk Support';
    tabpanel.innerHTML = '<div></div>';
    await sleep(350);
    const m = { loading: how() };
    region.style.width = '';
    P.view('Zendesk Support');
    await sleep(DRAWN);
    const pane = q('#jita-zdc');
    if (!pane) { m.pane = null; return m; }
    P.col.scrollTop = P.col.scrollHeight;   // down to the Activity section, to measure it
    const list = q('.jzc-list', pane), selects = () => box(q('[data-lc="responses"]'));
    m.pane = { how: how(), region: box(region), panel: box(tabpanel), box: box(pane), scrolls: list.scrollHeight > list.clientHeight + 1 };
    // just room enough for the two, then just not; a narrow column, and a wide one again
    region.style.width = '1030px';
    await sleep(150);
    m.tight = { how: how(), region: box(region), panel: box(tabpanel), box: box(pane), last: selects() };
    region.style.width = '1016px';
    await sleep(150);
    m.short = how();
    region.style.width = '';
    P.cols.style.width = '1150px';
    await sleep(150);
    m.stack = { how: how(), region: box(region), panel: box(tabpanel), box: box(pane) };
    P.cols.style.width = '1700px';
    await sleep(150);
    m.wide = how();
    // content of the panel wider than its share (a wide picture in a ticket): no room for both any more, and that is not
    // forgotten the moment the panel stands alone; in a section with room for that width too, side by side again
    const wide = document.createElement('div');
    wide.style.cssText = 'width: 900px; height: 12px;';
    tabpanel.firstElementChild.appendChild(wide);
    await sleep(350);
    m.wideContent = { how: how() };
    await sleep(250);
    m.wideContent.still = how();
    P.cols.style.width = '1800px';
    await sleep(200);
    m.wideContent.roomy = { how: how(), region: box(region), panel: box(tabpanel), box: box(q('#jita-zdc')), wide: box(wide) };
    // the comments gone and drawn anew (the view left and come back to, the panel as Jira draws it): the room starts from the row of selects again
    P.cols.style.width = '1700px';
    P.view('Comments');
    await sleep(300);
    m.gone = { pane: !!q('#jita-zdc'), mark: how(), need: region.style.getPropertyValue('--jita-zdc-need'), top: region.style.getPropertyValue('--jita-zdc-top'), room: region.style.getPropertyValue('--jita-zdc-room') };
    P.view('Zendesk Support');
    await sleep(DRAWN);
    m.anew = how();
    // the column scrolled down a long panel (a ticket with a long history), Jira's bar stuck at its top: the comments
    // stick under the bar; then the bar grown (Jira draws another row into it), and the window made low. Both by a style
    // alone, which the page watcher does not see: it is the sizes that have to be watched.
    const tall = document.createElement('div'), stuck = () => ({ bar: box(bar), col: box(P.col), box: box(q('#jita-zdc')) });
    tall.style.height = '1800px';
    tabpanel.firstElementChild.appendChild(tall);
    await sleep(300);   // the page watcher's look at that is over
    P.col.scrollTop += box(region).t - box(P.col).t + 400;
    await sleep(100);
    m.stuck = stuck();
    row.style.height = '50px';
    await sleep(150);
    m.grown = stuck();
    P.col.style.height = '420px';
    await sleep(150);
    m.low = stuck();
    return m;
}
function zdRoomChecks(m) {
    const t = 'Zendesk room';
    ok(t + ': while the panel is still loading, a section with no room for its row of selects has the two one above the other already', m.loading === 'stack', String(m.loading));
    const p = m.pane;
    ok(t + ': the comments are drawn beside Zendesk Support', !!p, 'no comments drawn');
    if (!p) { return; }
    ok(t + ': with room for two they stand side by side, Zendesk Support left, level at the top, 16 px between them', p.how === 'row' && near(p.panel.l, p.region.l) && near(p.box.l, p.panel.r + 16) && near(p.box.t, p.panel.t),
        p.how + ': panel ' + r1(p.panel.l) + '-' + r1(p.panel.r) + ' y ' + r1(p.panel.t) + ', comments ' + r1(p.box.l) + '-' + r1(p.box.r) + ' y ' + r1(p.box.t) + ', region ' + r1(p.region.l) + '-' + r1(p.region.r));
    ok(t + ': ...Zendesk Support with three fifths of the room, the comments with two', Math.abs(p.panel.w / p.box.w - 1.5) < 0.02, r1(p.panel.w) + ' / ' + r1(p.box.w));
    ok(t + ': ...the comments ending 8 px short of the section\'s edge, where the column\'s scrollbar lies over it', near(p.box.r, p.region.r - 8), r1(p.box.r) + ' / ' + r1(p.region.r));
    ok(t + ': ...a long list no higher than 640 px, scrolling in its own box', near(p.box.h, 640) && p.scrolls, r1(p.box.h) + ' high, ' + (p.scrolls ? 'scrolls' : 'does not scroll'));
    const g = m.tight;
    ok(t + ': in a section with just room for both, Zendesk Support keeps the 680 px its row of selects takes: none of them reaches the comments', g.how === 'row' && g.panel.w >= 680 - PX && g.last.r <= g.box.l + PX && g.last.r <= g.panel.r + PX,
        g.how + ': Zendesk Support ' + r1(g.panel.w) + ' wide to x ' + r1(g.panel.r) + ', its last select to ' + r1(g.last.r) + ', comments from ' + r1(g.box.l));
    ok(t + ': ...and the comments what is left, 320 px at least', g.box.w >= 320 - PX && near(g.box.r, g.region.r - 8), r1(g.box.w) + ' wide');
    ok(t + ': ...in 14 px less there is no room for both: one above the other', m.short === 'stack', String(m.short));
    const s = m.stack;
    ok(t + ': in a narrow column the comments go on top, both as wide as the section (the comments less the 8 px at its edge)', s.how === 'stack' && s.box.b <= s.panel.t + PX && near(s.box.w, s.region.w - 8) && near(s.panel.w, s.region.w),
        s.how + ': comments y ' + r1(s.box.t) + '-' + r1(s.box.b) + ' w ' + r1(s.box.w) + ', panel from y ' + r1(s.panel.t) + ' w ' + r1(s.panel.w) + ', region w ' + r1(s.region.w));
    ok(t + ': ...the comments no higher than 300 px there', near(s.box.h, 300), r1(s.box.h) + ' high');
    ok(t + ': ...and side by side again once the column is wide', m.wide === 'row', String(m.wide));
    const w = m.wideContent;
    ok(t + ': content of the panel wider than its share (a wide picture in a ticket) leaves no room for both: one above the other, and it stays so', w.how === 'stack' && w.still === 'stack', JSON.stringify([w.how, w.still]));
    ok(t + ': ...in a section with room for that width too they stand side by side again, the panel as wide as its content, none of it reaching the comments',
        w.roomy.how === 'row' && w.roomy.panel.w >= 900 - PX && w.roomy.wide.r <= w.roomy.box.l + PX && w.roomy.box.w >= 320 - PX,
        w.roomy.how + ': section ' + r1(w.roomy.region.w) + ', panel ' + r1(w.roomy.panel.w) + ', its content to x ' + r1(w.roomy.wide.r) + ', comments from ' + r1(w.roomy.box.l) + ', ' + r1(w.roomy.box.w) + ' wide');
    ok(t + ': the comments gone with the Zendesk view leave no mark on the section, and none of the room they kept', m.gone.pane === false && m.gone.mark === null && m.gone.need === '', JSON.stringify(m.gone));
    ok(t + ': ...nor of where they stuck', m.gone.top === '' && m.gone.room === '', JSON.stringify(m.gone));
    ok(t + ': ...and drawn anew they start from the row of selects again: side by side in the section as it was', m.anew === 'row', String(m.anew));
    const where = (k) => 'bar y ' + r1(k.bar.t) + '-' + r1(k.bar.b) + ', comments y ' + r1(k.box.t) + '-' + r1(k.box.b) + ', column y ' + r1(k.col.t) + '-' + r1(k.col.b);
    ok(t + ': the column scrolled down a long panel, Jira\'s bar with the title sticks to its top and the comments 8 px under the bar, none of them covered', near(m.stuck.bar.t, m.stuck.col.t) && m.stuck.bar.h > 30 && near(m.stuck.box.t, m.stuck.bar.b + 8),
        where(m.stuck));
    ok(t + ': ...the bar grown, they follow', m.grown.bar.h > m.stuck.bar.h + 30 && near(m.grown.box.t, m.grown.bar.b + 8), where(m.grown));
    ok(t + ': ...in a low window they are as high as the room under the bar, 8 px left free below them', near(m.low.box.t, m.low.bar.b + 8) && near(m.low.box.b, m.low.col.b - 8) && m.low.box.h < 400, where(m.low));
}
// ---- Write a comment, and back ----
async function zdWriteView(data) {
    GM_setValue('sdZdComments', true);   // Zendesk Support first stays off: the way back is of its own
    const P = (0, eval)('(' + data.page + ')')(data), q = P.q, qa = P.qa, sleep = P.sleep, region = P.region, asked = P.asked;
    P.view('Zendesk Support');
    await sleep(420);
    const m = { pane: !!q('#jita-zdc') };
    if (!m.pane) { return m; }
    const cards = () => qa('#jita-zdc .jzc-c').map((c) => q('.jzc-who', c).textContent + ': ' + q('.jzc-body', c).textContent.replace(/\s+/g, ' ').trim().slice(0, 20));
    // Write a comment: Jira's own Comments view, its comment box opened with the keyboard in it, and the comments here gone with the Zendesk view
    q('#jita-zdc .jzc-write').click();
    await sleep(700);
    m.write = { comments: P.clicks.comments, label: P.label.textContent, pane: !!q('#jita-zdc'), mark: region.getAttribute('data-jita-zdc'), kids: region.children.length, line: P.clicks.line, editing: P.editing() };
    // the comment saved: back to Zendesk Support, the comments read anew
    const n = asked.length;
    let a = P.clicks.apps;
    if (P.shut) { P.shut('9100'); }
    await sleep(1000);   // the page watcher's look, the menu drawn, its item picked, the comments drawn and read
    m.saved = { label: P.label.textContent, apps: P.clicks.apps - a, pane: !!q('#jita-zdc'), asked: asked.slice(n), cards: cards(), n: q('#jita-zdc .jzc-n') ? q('#jita-zdc .jzc-n').textContent : null };
    // Reply on the third comment listed (9002), Jira's comment box at the foot coming open with a draft: that comment's
    // Reply button clicked in Jira's own list, and the keyboard put into the reply box, not into the draft
    const replies = qa('#jita-zdc .jzc-reply');
    P.draft = true;
    if (replies[2]) { replies[2].click(); }
    await sleep(650);
    m.reply = { buttons: replies.length, label: P.label.textContent, clicked: P.clicks.reply.slice(), replying: P.replying(), draft: qa('.ProseMirror', P.tabpanel).length };
    // the draft given up, then the reply saved: back to Zendesk Support, the reply among the comments
    if (P.shut) { P.shut(null); }
    await sleep(300);
    a = P.clicks.apps;
    if (P.shutReply) { P.shutReply('9101'); }
    await sleep(1000);
    m.replied = { label: P.label.textContent, apps: P.clicks.apps - a, cards: cards(), n: q('#jita-zdc .jzc-n') ? q('#jita-zdc .jzc-n').textContent : null };
    return m;
}
function zdWriteChecks(m) {
    const t = 'Zendesk write', J = JSON.stringify;
    ok(t + ': the comments are drawn beside Zendesk Support, with their Write a comment button', m.pane === true, 'no comments drawn');
    if (!m.pane) { return; }
    ok(t + ': Write a comment opens Jira\'s own Comments view, and its comment box with the keyboard in it', m.write.comments === 1 && m.write.label === 'Comments' && m.write.line === 1 && m.write.editing === true, J(m.write));
    ok(t + ': ...and the comments here go with the Zendesk view, as does their mark on the section', m.write.pane === false && m.write.mark === null && m.write.kids === 1, J(m.write));
    ok(t + ': a comment saved brings Zendesk Support back by itself, though Zendesk Support first is off', m.saved.label === 'Zendesk Support' && m.saved.apps === 1 && m.saved.pane === true, J(m.saved));
    ok(t + ': ...and the comments are read anew, the new one on top', m.saved.asked.length === 1 && m.saved.n === '4' && m.saved.cards.length === 4 && m.saved.cards[0] === 'ISD Me: My new comment.', J(m.saved));
    ok(t + ': Reply on a listed comment opens Jira\'s Comments view and clicks that very comment\'s Reply button there, once', m.reply.buttons === 4 && m.reply.label === 'Comments' && J(m.reply.clicked) === '["9002"]', J(m.reply));
    ok(t + ': ...the keyboard goes into the reply box that comes of it, not into the comment box at the foot, open with a draft', m.reply.replying === '9002' && m.reply.draft === 2, J(m.reply));
    ok(t + ': the reply saved brings Zendesk Support back, the reply among the comments read anew', m.replied.label === 'Zendesk Support' && m.replied.apps === 1 && m.replied.n === '5' && m.replied.cards[0] === 'ISD Me: My reply.', J(m.replied));
}
// ---- Write a comment, and back with none written ----
// The moment an editor shut with no new comment is waited (JiTA.zdsplit.GAVE_UP_MS, 1.2 s) is the real one here.
async function zdGaveUpView(data) {
    GM_setValue('sdZdComments', true);   // Zendesk Support first stays off: the way back is of its own
    const P = (0, eval)('(' + data.page + ')')(data), q = P.q, qa = P.qa, sleep = P.sleep, asked = P.asked;
    P.view('Zendesk Support');
    await sleep(420);
    const m = { pane: !!q('#jita-zdc') };
    if (!m.pane) { return m; }
    q('#jita-zdc .jzc-write').click();
    await sleep(700);
    m.write = { label: P.label.textContent, editing: P.editing() };
    // given up: the editor shut, and no new comment in Jira's list
    const a = P.clicks.apps, n = asked.length;
    if (P.shut) { P.shut(null); }
    await sleep(450);
    m.soon = { label: P.label.textContent, apps: P.clicks.apps - a };
    await sleep(1750);   // the rest of the moment, then the menu drawn, its item picked, the comments drawn and read
    m.then = { label: P.label.textContent, apps: P.clicks.apps - a, pane: !!q('#jita-zdc'), asked: asked.length - n, cards: qa('#jita-zdc .jzc-c').length };
    return m;
}
function zdGaveUpChecks(m) {
    const t = 'Zendesk given up', J = JSON.stringify;
    ok(t + ': the comments are drawn beside Zendesk Support, with their Write a comment button', m.pane === true, 'no comments drawn');
    if (!m.pane) { return; }
    ok(t + ': Write a comment opens Jira\'s comment box, the keyboard in it', m.write.label === 'Comments' && m.write.editing === true, J(m.write));
    ok(t + ': the comment given up (its editor shut, nothing new in Jira\'s list): the view is not switched at once, a comment could be on its way', m.soon.label === 'Comments' && m.soon.apps === 0, J(m.soon));
    ok(t + ': ...a moment later Zendesk Support is back by itself, though Zendesk Support first is off', m.then.label === 'Zendesk Support' && m.then.apps === 1 && m.then.pane === true, J(m.then));
    ok(t + ': ...its comments beside it, read anew', m.then.asked === 1 && m.then.cards === 3, J(m.then));
}

// ================= 14. The detail view =================
// The list beside the issue (JiTA.dv) on the made-up issue page, Jira's search and starred filters answered from memory:
// the cards of closed issues, the grip that sets the list's width, and the bar's one filter button.
async function dvView(data) {
    const { box, waitFor } = window.__lc;
    const q = (s, root) => (root || document).querySelector(s), qa = (s, root) => Array.prototype.slice.call((root || document).querySelectorAll(s));
    const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    GM_setValue('sdZdFirst', false);
    GM_setValue('sdZdComments', false);
    document.body.insertAdjacentHTML('beforeend', data.html);
    const D = JiTA.dv, st = (name, cat) => ({ name: name, statusCategory: { key: cat } }), type = { name: 'EVE Bug Report' };
    const LIST = [
        { key: 'EBR-1001', fields: { summary: 'A made-up report about a drone bay', issuetype: type, status: st('Open', 'new') } },
        { key: 'EBR-1002', fields: { summary: 'Closed since: the overview loses its columns after every jump through a gate, and again after docking', issuetype: type, status: st('Closed', 'done') } },
        { key: 'EBR-1003', fields: { summary: 'Attached to a defect', issuetype: type, status: st('Attached', 'done') } },
        { key: 'EBR-1004', fields: { summary: 'Still open', issuetype: type, status: st('Open', 'new') } }
    ];
    const posts = [];
    D._post = (path, body) => { posts.push({ path: path, fields: body && body.fields }); return Promise.resolve(path === '/rest/api/3/search/jql' ? { issues: LIST } : { count: LIST.length }); };
    D._get = (path) => Promise.resolve(path === '/rest/api/3/filter/favourite' ? [{ id: 10500, name: 'BH - Backlog', jql: 'project = EBR ORDER BY created DESC' }, { id: 10501, name: 'Another filter', jql: 'project = EDR' }] : {});
    D._locKey = () => 'EBR-1001';
    GM_setValue(D.STATE_KEY, { mode: 'basic', jql: 'project = EBR ORDER BY created DESC', basic: null, scope: { where: 'project = EBR', name: 'BH - Backlog', id: '10500' },
        filterName: 'BH - Backlog', filterId: '10500', collapsed: false });
    D._state = null;
    D.ensure();
    await waitFor(() => qa('#jdv-list a.jdv-card').length === LIST.length, 'the list');
    const bar = q('#jdv-bar'), col = q('#jdv-col'), host = D._host, grip = q('#jdv-grip');
    const search = posts.filter((p) => p.path === '/rest/api/3/search/jql')[0];
    const m = { fields: search ? search.fields : null, host: !!host };

    // ---- the cards: a closed issue has its key struck through ----
    m.cards = qa('#jdv-list a.jdv-card').map((a) => {
        const k = q('.jdv-key', a), s = q('.jdv-sum', a);
        return { key: k.textContent, cls: a.className, line: getComputedStyle(k).textDecorationLine, title: k.title, sum: getComputedStyle(s).textDecorationLine };
    });

    // ---- the GM tag: the ranking worker's answer played from memory, the rest as the script does it ----
    // It names two open reports, one with what it asks for and one without, and the closed one, which must show none.
    const W = JiTA.worker, usable0 = W.usable, call0 = W.call, gmAsked = [];
    W.usable = () => true;
    W.call = (type, payload) => { gmAsked.push([type, ((payload && payload.keys) || []).slice()]); return Promise.resolve({ results: { 'EBR-1001': 'a mission', 'EBR-1002': 'a reimbursement', 'EBR-1004': '' } }); };
    const gmChanged = await D._gmAsk();
    W.usable = usable0; W.call = call0;
    await frame();
    const textBox = (el) => { const rg = document.createRange(); rg.selectNodeContents(el); return rg.getBoundingClientRect(); };
    m.gm = { changed: gmChanged, asked: gmAsked, cards: qa('#jdv-list a.jdv-card').map((a) => {
        const meta = q('.jdv-meta', a), k = q('.jdv-key', a), g = q('.jdv-gm', a), av = q('.jdv-av', a), cs = g && getComputedStyle(g);
        return { key: k.textContent, meta: box(meta), k: box(k), kEnd: textBox(k).right, av: box(av), keyColor: getComputedStyle(k).color,
            tag: g ? { box: box(g), letters: textBox(g).width, text: g.textContent, title: g.title, color: cs.color, bg: cs.backgroundColor, size: cs.fontSize, weight: cs.fontWeight } : null };
    }) };

    // ---- the grip: the list as wide as it is dragged, the issue moved over with it ----
    const pad = () => parseFloat(getComputedStyle(host).paddingLeft), crumb = () => box(q(issueItem));
    const stored = () => GM_getValue(D.WIDTH_KEY, null);
    const now = () => ({ col: box(col), pad: pad(), crumb: crumb(), stored: stored(), lit: grip.classList.contains('on'), bar: box(bar), host: box(host) });
    const pe = (type, x) => grip.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: 300, pointerId: 1, button: 0, isPrimary: true }));
    m.grip = { box: box(grip), cursor: getComputedStyle(grip).cursor, title: grip.title };
    m.before = now();
    const gx = m.grip.box.l + 3;
    pe('pointerdown', gx); pe('pointermove', gx + 60); pe('pointermove', gx + 120);
    await frame();
    m.dragged = now();
    pe('pointerup', gx + 120);
    await frame();
    m.kept = now();
    pe('pointerdown', gx + 120); pe('pointermove', 5000);
    await frame();
    pe('pointerup', 5000);
    await frame();
    m.wide = now();
    m.wide.window = window.innerWidth;
    grip.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
    await frame();
    m.auto = now();

    // ---- the bar: one filter button, at the left ----
    const kids = () => Array.prototype.map.call(bar.children, (c) => ({ cls: c.className, tag: c.tagName, r: box(c).r }));
    const scope = () => {
        const p = q('#jdv-bar .jdv-scope'), b = p && p.children[0];
        return p ? { cls: p.className, text: b.textContent.trim(), n: p.children.length, anchor: b.getAttribute('data-f'), title: b.title, box: box(b), radius: getComputedStyle(b).borderTopRightRadius } : null;
    };
    const pickers = () => qa('#jdv-bar [data-f="saved"]').length;
    m.basic = { kids: kids(), scope: scope(), pickers: pickers(), bar: box(bar) };
    // What the page does to a focused button (Jira draws a ring around it), so the list's own rules are seen to win.
    document.head.insertAdjacentHTML('beforeend', '<style>button:focus { outline: 3px dotted red; }</style>');
    const fb = q('#jdv-bar .jdv-scope .jdv-btn'), ring = (el) => { const cs = getComputedStyle(el); return cs.outlineStyle + ' ' + cs.outlineWidth + ' ' + cs.outlineOffset; };
    fb.focus();   // as the keyboard reaches it
    m.focus = { keyboard: document.activeElement === fb && fb.matches(':focus-visible'), ring: ring(fb) };
    fb.blur(); fb.focus({ focusVisible: false });   // as a click with the mouse focuses it, where the browser can be told so
    m.focus.plain = fb.matches(':focus-visible') ? null : ring(fb);
    fb.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));   // a click with the mouse
    m.focus.afterMouse = document.activeElement === fb;
    const popAt = box(q('.jdv-pop')) || {};   // where it opens, measured at once: the list places an open one again whenever the page moves
    await waitFor(() => qa('.jdv-pop .jdv-item').length === 2, 'the starred filters');
    m.pop = { box: popAt, items: qa('.jdv-pop .jdv-item').map((i) => i.textContent + (i.classList.contains('on') ? '*' : '')), mode: D._load().mode };
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    m.pop.shut = !q('.jdv-pop');
    fb.focus();
    fb.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));   // pressed by keyboard: a click with no count
    m.focus.afterKey = document.activeElement === fb;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    D._setMode('jql');
    m.jql = { pickers: pickers(), scope: !!q('#jdv-bar .jdv-scope'), kids: kids().map((k) => k.cls) };
    D._setMode('basic');
    qa('#jdv-bar .jdv-scope .jdv-btn')[1].click();   // the x: no filter any more
    m.bare = { scope: scope(), pickers: pickers() };
    return m;
}
function dvChecks(m) {
    const t = 'Detail view', J = JSON.stringify;
    ok(t + ': the list is drawn beside the issue, the status asked for with it', m.host === true && Array.isArray(m.fields) && m.fields.indexOf('status') >= 0 && m.cards.length === 4, J(m.fields));
    if (m.cards.length !== 4) { return; }
    ok(t + ': the key of a closed issue is struck through, Closed and Attached alike', m.cards.map((c) => c.line).join() === 'none,line-through,line-through,none', m.cards.map((c) => c.key + ' ' + c.line).join(', '));
    ok(t + ': ...its title is not', m.cards.every((c) => c.sum === 'none'), m.cards.map((c) => c.sum).join());
    ok(t + ': the key names the status on hover', m.cards.map((c) => c.title).join() === 'Open,Closed,Attached,Open', m.cards.map((c) => c.title).join());
    const gm = m.gm || { cards: [] }, gc = gm.cards, tagged = gc.filter((c) => c.tag), c1 = gc[0] || {}, g1 = c1.tag;
    ok(t + ': the worker is asked about the open bug reports of the list, and the list drawn with its answer', gm.changed === true && J(gm.asked) === J([['gmMarks', ['EBR-1001', 'EBR-1004']]]), J(gm.changed) + ' ' + J(gm.asked));
    ok(t + ': the open reports it names carry a GM tag, the closed one it names does not', gc.map((c) => (c.tag ? c.tag.text : '-')).join() === 'GM,-,-,GM', gc.map((c) => c.key + ' ' + (c.tag ? c.tag.text : '-')).join(', '));
    if (g1 && tagged.length === 2) {
        const mid = (b) => (b.t + b.b) / 2;
        ok(t + ': the tag stands right after the key, on its line', tagged.every((c) => near(c.tag.box.l, c.kEnd + 6) && Math.abs(mid(c.tag.box) - mid(c.k)) <= 1.5 && c.tag.box.r <= c.av.l + PX),
            'key ends at ' + r1(c1.kEnd) + ', tag ' + J(g1.box) + ', key ' + J(c1.k));
        ok(t + ': ...small: the two letters and a little room', tagged.every((c) => near(c.tag.box.w, c.tag.letters + 8) && c.tag.box.w < 32 && near(c.tag.box.h, 16)) && g1.size === '10px' && g1.weight === '700', J(g1));
        ok(t + ': ...in a colour of its own on a pale ground, not the key\'s grey', g1.color === 'rgb(94, 77, 178)' && g1.bg === 'rgb(243, 240, 255)' && g1.color !== c1.keyColor, g1.color + ' on ' + g1.bg + ', key ' + c1.keyColor);
        ok(t + ': ...and says on hover what the report asks for, where the worker could tell', tagged.map((c) => c.tag.title).join('|') === 'Reads like a GM ticket (a mission)|Reads like a GM ticket', tagged.map((c) => c.tag.title).join('|'));
    }
    ok(t + ': the picture keeps to the right end of every card, tag or no tag', gc.length === 4 && gc.every((c) => near(c.av.r, c.meta.r) && c.av.l > c.kEnd + 20), gc.map((c) => r1(c.av.r) + ' of ' + r1(c.meta.r)).join(', '));
    ok(t + ': a tag makes its card\'s bottom line no taller', gc.length === 4 && gc.every((c) => near(c.meta.h, gc[1].meta.h)), gc.map((c) => r1(c.meta.h)).join(', '));
    const g = m.grip.box, c0 = m.before.col;
    // centred on the list's 1 px border: 3 px of it over the list, 3 px over the issue
    ok(t + ': the grip lies on the list\'s right border, top to bottom, 6 px wide', near(g.w, 6) && near(g.l + 3, c0.r - 1) && near(g.t, c0.t) && near(g.h, c0.h), J(g) + ' on ' + J(c0));
    ok(t + ': ...with the resize pointer and a word on what it does', m.grip.cursor === 'col-resize' && /double click/.test(m.grip.title), m.grip.cursor + ' / ' + m.grip.title);
    ok(t + ': never dragged, the list has its automatic width', near(c0.w, 240) && m.before.stored === null, r1(c0.w) + ' / ' + J(m.before.stored));
    const clear = (s) => s.crumb.l >= s.col.r - PX && near(s.pad - s.col.w, m.before.pad - c0.w);
    ok(t + ': dragged 120 px to the right, the list is 120 px wider, while the button is still down', near(m.dragged.col.w, c0.w + 120) && m.dragged.lit === true && m.dragged.stored === null, J(m.dragged.col) + ' ' + J(m.dragged.stored));
    ok(t + ': ...and the issue moved over by as much, nothing of it under the list', clear(m.before) && clear(m.dragged), 'breadcrumb at ' + r1(m.dragged.crumb.l) + ', list to ' + r1(m.dragged.col.r) + ', padding ' + r1(m.dragged.pad));
    ok(t + ': the bar keeps the full width', near(m.dragged.bar.w, m.before.bar.w) && near(m.dragged.bar.l, m.before.bar.l), J(m.dragged.bar));
    ok(t + ': let go, the width is kept and stored', near(m.kept.col.w, c0.w + 120) && m.kept.stored === 360 && m.kept.lit === false, J(m.kept.col) + ' ' + J(m.kept.stored));
    ok(t + ': dragged off the screen, the list stops at 45 % of the window', near(m.wide.col.w, Math.round(m.wide.window * 0.45)) && m.wide.stored === Math.round(m.wide.window * 0.45) && clear(m.wide), r1(m.wide.col.w) + ' of ' + m.wide.window);
    ok(t + ': a double click on the grip: the automatic width again', near(m.auto.col.w, 240) && m.auto.stored === 0 && clear(m.auto), r1(m.auto.col.w) + ' / ' + J(m.auto.stored));
    const b = m.basic, s = b.scope;
    ok(t + ': the filter button stands at the left of the bar, after Basic | JQL, named after the filter', !!s && b.kids[0].cls === 'jdv-seg' && b.kids[1].cls === 'jdv-scope' && s.text === 'BH - Backlog' && s.n === 2, J(b.kids.map((k) => k.cls)) + ' ' + J(s));
    if (!s) { return; }
    ok(t + ': it is the one filter picker, and nothing stands at the right end', b.pickers === 1 && s.anchor === 'saved' && Math.max.apply(null, b.kids.map((k) => k.r)) < b.bar.r - 100, b.pickers + ' picker(s), bar to ' + r1(b.bar.r) + ', last thing to ' + r1(Math.max.apply(null, b.kids.map((k) => k.r))));
    ok(t + ': a click on it lists the starred filters under it, the one shown lit, Basic kept', m.pop.items.join('|') === 'Another filter|BH - Backlog*' && m.pop.mode === 'basic' && near(m.pop.box.l, s.box.l) && m.pop.box.t >= s.box.b - PX,
        m.pop.items.join('|') + ' at ' + J(m.pop.box) + ', button ' + J(s.box));
    ok(t + ': Esc shuts the list of filters', m.pop.shut === true, String(m.pop.shut));
    const f = m.focus || {};
    ok(t + ': a button the keyboard is on shows a ring of its own, inside its edge, not the page\'s', f.keyboard === true && f.ring === 'solid 2px -2px', J(f));
    ok(t + ': ...focused by the mouse it shows none' + (f.plain === null ? ' (this browser cannot be told so: not measured)' : ''), f.plain === null || /^none /.test(f.plain), J(f.plain));
    ok(t + ': ...and clicked with the mouse it gives the focus up, so no ring stays on it', f.afterMouse === false, J(f));
    ok(t + ': ...pressed by keyboard it keeps the focus', f.afterKey === true, J(f));
    ok(t + ': in JQL mode there is no filter button, only the query and Search', m.jql.pickers === 0 && m.jql.scope === false && m.jql.kids.join('|') === 'jdv-seg|jdv-jqlwrap|jdv-btn jdv-primary', J(m.jql));
    const e = m.bare.scope;
    ok(t + ': its x drops the filter: the button reads Saved filters, with no x and a button\'s own corners', !!e && e.cls === 'jdv-scope solo' && e.text === 'Saved filters' && e.n === 1 && e.radius === '3px' && m.bare.pickers === 1, J(e));
}

// ================= 14b. The detail view's list, read again =================
// The same list, long enough to scroll, with Jira's answers changed under it: cards leave and come while the one first
// on screen stays where it is, the issue being read stays though it left, and a closed issue is struck through at once.
async function dvLiveView(data) {
    const { waitFor } = window.__lc;
    const q = (s, root) => (root || document).querySelector(s), qa = (s, root) => Array.prototype.slice.call((root || document).querySelectorAll(s));
    const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    GM_setValue('sdZdFirst', false);
    GM_setValue('sdZdComments', false);
    document.body.insertAdjacentHTML('beforeend', data.html);
    const D = JiTA.dv, st = (name, cat) => ({ name: name, statusCategory: { key: cat } }), type = { name: 'EVE Bug Report' };
    const open = D._crumbKey(), lozenge = jitaStatusText();   // the issue the made-up page shows, and its status
    const mk = (k, o) => ({ key: k, fields: Object.assign({ summary: 'A made-up report, number ' + k.split('-')[1], issuetype: type, status: st(lozenge || 'Open', 'new') }, o || {}) });
    const shut = { status: st('Closed', 'done') };
    let LIST = [];
    for (let i = 1; i <= 30; i++) { LIST.push(mk(i === 12 ? open : 'EBR-' + (2000 + i))); }
    const single = {}, gets = [];
    let searches = 0;
    D._post = (path) => { if (path === '/rest/api/3/search/jql') { searches++; return Promise.resolve({ issues: LIST }); } return Promise.resolve({ count: LIST.length }); };
    D._get = (path) => { gets.push(path); const k = (/\/issue\/([^?]+)/.exec(path) || [])[1]; return Promise.resolve(k && single[k] ? single[k] : {}); };
    const read = (k) => gets.filter((g) => g.indexOf('/issue/' + k + '?') >= 0).length;
    D._locKey = () => open;
    GM_setValue(D.STATE_KEY, { mode: 'jql', jql: 'project = EBR ORDER BY created DESC', basic: null, scope: null, filterName: '', filterId: '', collapsed: false });
    D._state = null;
    D.ensure();
    await waitFor(() => qa('#jdv-list a.jdv-card').length === 30, 'the list');
    const list = q('#jdv-list'), cards = () => qa('#jdv-list a.jdv-card'), cardOf = (k) => q('#jdv-list a.jdv-card[data-k="' + k + '"]');
    const keyLine = (k) => getComputedStyle(q('.jdv-key', cardOf(k))).textDecorationLine;
    const lit = () => { const a = q('#jdv-list a.jdv-card.on'); return a ? a.getAttribute('data-k') : null; };
    const firstSeen = () => {
        const top = list.getBoundingClientRect().top, a = cards().filter((c) => c.getBoundingClientRect().bottom > top + 0.5)[0];
        return { key: a.getAttribute('data-k'), top: a.getBoundingClientRect().top - top };
    };
    cards().forEach((a) => { a.__known = true; });   // to know an element again
    const m = { open: open, lozenge: lozenge, vis: document.visibilityState, timer: D._liveTimer != null, anchor: getComputedStyle(list).overflowAnchor };

    // ---- read again: cards leave above and come on top, one on screen was closed ----
    list.scrollTop = cardOf('EBR-2010').offsetTop + 7;
    await frame();
    m.before = { first: firstSeen(), scroll: list.scrollTop, lit: lit() };
    LIST = [mk('EBR-2101'), mk('EBR-2102')].concat(LIST.filter((it) => ['EBR-2002', 'EBR-2003', 'EBR-2005'].indexOf(it.key) < 0))
        .map((it) => (it.key === 'EBR-2011' ? mk('EBR-2011', shut) : it));
    m.refreshed = await D._refresh();
    await frame();
    m.after = { first: firstSeen(), scroll: list.scrollTop, lit: lit(), n: cards().length, top: cards().slice(0, 3).map((a) => a.getAttribute('data-k')),
        same: cards().filter((a) => a.__known).length, gone: ['EBR-2002', 'EBR-2003', 'EBR-2005'].filter((k) => !!cardOf(k)).length,
        closed: { fresh: !cardOf('EBR-2011').__known, line: keyLine('EBR-2011') }, foot: q('#jdv-foot').textContent };
    cards().forEach((a) => { a.__known = true; });
    m.again = await D._refresh();   // nothing changed this time
    await frame();
    m.quiet = { same: cards().filter((a) => a.__known).length, scroll: list.scrollTop };

    // ---- the page shows the open issue closed (Jira's own status menu): its card follows by itself ----
    const btn = $(SELECTORS.STATUS_FIELD_WRAP).find('button').first()[0];
    m.watch = null;
    m.stir = null;
    if (btn) { btn.click(); m.stir = D._stirred; D._stirred = null; }   // the status menu used: noticed, for a reader who goes straight on
    if (btn && lozenge) {
        single[open] = mk(open, shut);
        btn.textContent = 'Closed';
        D._watchOpen();
        const atOnce = read(open);
        await waitFor(() => read(open) > 0, 'the open issue read by itself');
        await frame();
        m.watch = { atOnce: atOnce, reads: read(open), line: keyLine(open), lit: lit() };
    }

    // ---- the issue being read is no longer in the query: its card stays, dimmed ----
    LIST = LIST.filter((it) => it.key !== open);
    const before = read(open);
    await D._refresh();
    await sleep(100);   // its own read answers at once here; no waiting for it, so a list that dropped the card is told as such
    await frame();
    const kept = cardOf(open);
    m.kept = kept ? { reads: read(open) - before, cls: kept.className, title: kept.title, opacity: getComputedStyle(kept).opacity, n: cards().length, foot: q('#jdv-foot').textContent, line: keyLine(open),
        after: cards()[cards().indexOf(kept) - 1].getAttribute('data-k') } : null;

    // ---- an issue of the list closed by one of JiTA's own actions: struck through before any search knows ----
    const s0 = searches;
    single['EBR-2020'] = mk('EBR-2020', shut);
    m.told = await D.changed('EBR-2020');
    await frame();
    m.struck = { line: keyLine('EBR-2020'), searches: searches - s0 };
    await waitFor(() => searches > s0, 'the list read again after the change');
    await sleep(100);
    await frame();
    m.lag = { line: keyLine('EBR-2020'), n: cards().length };   // the search still calls it open

    // ---- on to another issue: the card kept for its reader goes at once, and nothing else moves ----
    D._nav = () => {};   // the made-up page has no router to go anywhere
    list.scrollTop = cardOf('EBR-2015').offsetTop + 7;
    await frame();
    const f0 = firstSeen(), n0 = cards().length, had = !!cardOf(open);
    cardOf('EBR-2021').click();
    await frame();
    m.moved = { had: had, before: n0, n: cards().length, still: !!cardOf(open), lit: lit(), first0: f0, first: firstSeen(), foot: q('#jdv-foot').textContent };
    return m;
}
function dvLiveChecks(m) {
    const t = 'Detail view, read again', J = JSON.stringify;
    ok(t + ': the list is up on a page that is looked at, and set to read itself again', m.vis === 'visible' && m.timer === true && !!m.open, m.vis + ' / ' + m.timer + ' / ' + m.open);
    ok(t + ': the browser\'s own scroll anchoring is off for the list (ours holds the place)', m.anchor === 'none', m.anchor);
    ok(t + ': read again, the cards gone and come are, 29 in all', m.refreshed === true && m.after.n === 29 && m.after.gone === 0 && m.after.top.join() === 'EBR-2101,EBR-2102,EBR-2001', J(m.after.top) + ' ' + m.after.n);
    ok(t + ': ...and the card first on screen has not moved, though three went and two came above it', m.after.first.key === m.before.first.key && near(m.after.first.top, m.before.first.top) && Math.abs(m.after.scroll - m.before.scroll) > 10,
        J(m.before.first) + ' -> ' + J(m.after.first) + ', scrolled ' + r1(m.before.scroll) + ' -> ' + r1(m.after.scroll));
    ok(t + ': cards that show the same are the same elements still', m.after.same === 26, m.after.same + ' of 26');
    ok(t + ': the issue closed meanwhile has a new card, its key struck through', m.after.closed.fresh === true && m.after.closed.line === 'line-through', J(m.after.closed));
    ok(t + ': the open issue keeps its mark, the footer counts anew', m.before.lit === m.open && m.after.lit === m.open && m.after.foot === '29 of 29', m.after.lit + ' / ' + m.after.foot);
    ok(t + ': a read that finds nothing changed touches nothing', m.again === true && m.quiet.same === 29 && near(m.quiet.scroll, m.after.scroll), J(m.quiet));
    ok(t + ': the made-up page shows a status to watch', !!m.watch, String(m.lozenge));
    if (m.watch) {
        ok(t + ': the page shows the open issue closed: not believed at first sight, then its card is read and struck through', m.watch.atOnce === 0 && m.watch.reads === 1 && m.watch.line === 'line-through' && m.watch.lit === m.open, J(m.watch));
    }
    ok(t + ': the issue being read stays though the query no longer holds it, and is read by itself', !!m.kept && m.kept.n === 29 && m.kept.after === 'EBR-2011' && m.kept.reads === 1, J(m.kept));
    if (m.kept) {
        ok(t + ': ...dimmed, marked as the open one, and saying why on hover', /\bgone\b/.test(m.kept.cls) && /\bon\b/.test(m.kept.cls) && Math.abs(parseFloat(m.kept.opacity) - 0.55) < 0.01 && m.kept.title === 'No longer in this list', J(m.kept));
        ok(t + ': ...the footer counts the list without it', m.kept.foot === '28 of 28', m.kept.foot);
    }
    ok(t + ': a click on the status of the open issue is noticed, for a reader who closes it and goes straight on', m.stir === m.open, String(m.stir));
    ok(t + ': an issue closed by an action is struck through at once, before any search', m.told === true && m.struck.line === 'line-through' && m.struck.searches === 0, J(m.struck));
    ok(t + ': ...and stays so when the search that follows still calls it open', m.lag.line === 'line-through' && m.lag.n === 29, J(m.lag));
    ok(t + ': on to another issue, the card that was kept for its reader goes at once', !!m.moved && m.moved.had === true && m.moved.before === 29 && m.moved.n === 28 && m.moved.still === false && m.moved.lit === 'EBR-2021', J(m.moved));
    if (m.moved) {
        ok(t + ': ...and the card first on screen has not moved, nor the footer', m.moved.first.key === m.moved.first0.key && near(m.moved.first.top, m.moved.first0.top) && m.moved.foot === '28 of 28', J(m.moved.first0) + ' -> ' + J(m.moved.first) + ' / ' + m.moved.foot);
    }
}

const ISSUE_PAGES = require('./issuepage-fixture.js');
// What the two Zendesk views are given: the page, Jira's part of it (run in the page), and what Jira draws and answers.
const ZD_PAGE = { page: zendeskPage.toString(), html: ISSUE_PAGES.NEW, menu: ISSUE_PAGES.APPS_MENU, panel: ISSUE_PAGES.ZENDESK_PANEL, comments: ISSUE_PAGES.COMMENTS, commentsView: ISSUE_PAGES.COMMENTS_VIEW };
const VIEWS = [
    { title: 'Members', page: membersView, check: membersChecks },
    { title: 'Cards', page: cardsView, check: cardsChecks },
    { title: 'Cards, hover card', page: cardTipView, check: cardTipChecks },
    { title: 'Settings', page: settingsView, check: settingsChecks },
    { title: 'Quality control', page: qcView, check: qcChecks },
    { title: 'Lead duties tabs', page: ldTabsView, check: ldTabsChecks },
    { title: 'Settings window', page: setvView, check: setvChecks, data: SETV_FIXTURE },
    { title: 'Settings window, highlighted file', page: setvHlView, check: setvHlChecks, data: SETV_FIXTURE },
    { title: 'Player actions', page: actsView, check: actsChecks, data: ACTS_FILES },
    { title: 'Player actions, hover card', page: actsJumpView, check: actsCardChecks, data: { files: JUMP_FILES, part: 'card' } },
    { title: 'Player actions, rows to lines', page: actsJumpView, check: actsJumpChecks, data: { files: JUMP_FILES, part: 'jump' } },
    { title: 'Player actions, drawn again', page: actsJumpView, check: actsRedrawChecks, data: { files: JUMP_FILES, part: 'redraw' } },
    { title: 'Issue page', page: issueView, check: issueChecks, data: { html: ISSUE_PAGES.NEW, hide: ['Sentry', 'Automation', 'Development'], menu: ISSUE_PAGES.APPS_MENU, narrow: ISSUE_PAGES.ACTIVITY_NARROW } },
    { title: 'Issue page as it was', page: issueView, check: issueOldChecks, data: { html: ISSUE_PAGES.OLD, hide: ['Development'], oldMenu: true } },
    { title: 'Zendesk first', page: zdFirstView, check: zdFirstChecks, data: ZD_PAGE },
    { title: 'Zendesk comments', page: zdCommentsView, check: zdCommentsChecks, data: ZD_PAGE },
    { title: 'Zendesk room', page: zdRoomView, check: zdRoomChecks, data: ZD_PAGE },
    { title: 'Zendesk write', page: zdWriteView, check: zdWriteChecks, data: ZD_PAGE },
    { title: 'Zendesk given up', page: zdGaveUpView, check: zdGaveUpChecks, data: ZD_PAGE },
    { title: 'Detail view', page: dvView, check: dvChecks, data: { html: ISSUE_PAGES.NEW } },
    { title: 'Detail view, read again', page: dvLiveView, check: dvLiveChecks, data: { html: ISSUE_PAGES.NEW } }
];
// The files Tampermonkey fetches with the script (@resource), as the page's GM_getResourceText hands them out.
const RESOURCES = { settingswindow: fs.readFileSync(path.join(__dirname, '..', 'settings-window.json'), 'utf8') };

(async () => {
    // A browser that stops answering must not hold up a CI run for its whole timeout.
    setTimeout(() => { ok('the layout checks finish', false, 'still running after 180 s'); finish(); }, 180000).unref();
    const unknown = ONLY.filter((t) => !VIEWS.some((v) => v.title === t));
    if (unknown.length) { ok('JITA_LAYOUT_ONLY names views there are', false, 'no view called ' + unknown.join(', ')); finish(); }
    const views = ONLY.length ? VIEWS.filter((v) => ONLY.indexOf(v.title) >= 0) : VIEWS;
    const src = fs.readFileSync(SRC_FILE, 'utf8').replace(/\r\n/g, '\n');
    const exe = browser.find();
    if (!exe) { skip(process.env.JITA_BROWSER ? 'JITA_BROWSER is ' + process.env.JITA_BROWSER + ', which is no program here' : 'no Chrome, Chromium or Edge found (set JITA_BROWSER to one)'); }
    const jq = await requireJquery(src);
    if (jq.offline) { skip(jq.offline); }
    if (jq.error) { ok('jQuery as the @require line gives it', false, jq.error); finish(); }
    let b = null, why = '';
    for (let i = 0; i < 2 && !b; i++) {   // once more: a browser starting beside eight busy breakage suites can be slow
        try { b = await browser.launch({ executable: exe }); } catch (e) { why = String(e && e.message || e); }
    }
    if (!b) { ok('the browser starts (' + exe + ')', false, why); finish(); }
    console.log('  ----  ' + exe + ', ' + await b.version());
    for (const v of views) {
        let page = null, m = null, t0 = Date.now();
        try {
            page = await scriptPage(b, jq.text, src, gmFor(src), RESOURCES);
            m = await page.evaluate('(' + v.page.toString() + ')(' + (v.data === undefined ? '' : JSON.stringify(v.data)) + ')', 30000);
        } catch (e) {
            ok(v.title + ': the view opens and is measured', false, String(e && e.message || e) + (page && page.errors.length ? ' | the page said: ' + page.errors.slice(0, 3).join(' | ') : ''));
        }
        if (m) { v.check(m); }
        if (page) { await page.close(); }
        if (TIMES) { console.log('  ----  ' + v.title + ': ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s'); }
    }
    await b.close();
    finish();
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(2); });
