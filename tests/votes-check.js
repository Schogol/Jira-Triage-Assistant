// votes-check.js - attached reports vote on a report's Similar defects (JiTA.votes, v3.60.0, from the Jira mirror's
// backtest handover). Evals the real JiTA.votes, JiTA.db.metaPrefix / metaBatch and the defect list's ranking against stubs:
//  - which reports vote (Attached, filed in the window, linked to a defect, not left out) and for which defects, each
//    with its link type's weight
//  - the votes for a report: the most similar attached reports, each counting more for a closer match and a nearer
//    date, only for defects the list's filters let through and the local copy has
//  - Similar defects keeps its order by % (v3.61.0: votes must not change it), in both Keyword and Hybrid: the votes only
//    mark the rows they are for, add no defect, and come back for the Attached to tab, which lists them by their sum
//  - a row only the keyword list found gets its cosine from the worker, so it reads and sorts by a real %; one with none
//    reads "kw" and goes last
//  - the fetch: every attached report the first time, then what was updated since, a report that no longer votes
//    deleted, the old ones swept, the mark moved only by a fetch that went through, every tab told when it changed
//  - the card: ⊞ with the count and its hover; the Settings switch
'use strict';
const S = require('./source');
const src = S.load();

let fail = 0;
const ok = (n, c, x) => { console.log((c ? '  PASS  ' : '  FAIL  ') + n + (c ? '' : '  -> ' + (x || ''))); if (!c) fail++; };
const J = JSON.stringify;
const cut = (head) => { const s = src.indexOf('\n' + head); if (s < 0) { throw new Error('no ' + head); } return src.slice(s + 1, src.indexOf('\n};\n', s) + 3); };

// ---- stubs ----
const gm = {};
global.gmGet = (k, d) => (Object.prototype.hasOwnProperty.call(gm, k) ? gm[k] : d);
global.gmSet = (k, v) => { gm[k] = v; };
let flags = { similarDefects: true };
global.flagOn = (f) => !!flags[f];
global.JITA_NO_JIRA_UI = false;
global.JITA_SH = S.shared(src);
const setNav = (v) => Object.defineProperty(global, 'navigator', { value: v, writable: true, configurable: true });
setNav({});
let meta = {}, defects = {}, hidden = {}, pages = [], asked = [], logs = [], renders = 0, swept = 0, works = [], dones = [];
global.JiTA = {
    PAGE_SIZE: 100, PAGE_DELAY_MS: 0, TOP_N: 5, LEFT_OUT: { labels: ['Vanguard', 'Launcher'], components: ['Launcher'] },
    log: (...a) => { logs.push(a.join(' ')); },
    util: {
        toPlainText: (x) => String(x || ''), delay: () => Promise.resolve(),
        jqlSince: (iso) => 'since(' + iso + ')',
        fmtDate: (iso) => 'D(' + String(iso).slice(0, 10) + ')',
        isLeftOut: (rec) => JITA_SH.isLeftOut(rec, JiTA.LEFT_OUT)
    },
    hidden: { isHidden: (k) => !!hidden[k] },
    ui: { currentKey: 'EBR-100', scheduleRender: () => { renders++; }, passesFilter: (d) => !d.filteredOut,
        work: (id, m) => { works.push(id + ': ' + m); }, workDone: (id, m) => { dones.push(id + (m ? ': ' + m : '')); } },
    rank: { _kwQuery: (text) => text, CAND: 50, RRF_K: 60 },
    db: {
        getMeta: (k) => Promise.resolve(meta[k] === undefined ? null : meta[k]),
        setMeta: (k, v) => { meta[k] = v; return Promise.resolve(); },
        getDefect: (k) => Promise.resolve(defects[k] || null),
        sweepMeta: (prefix, drop) => {
            let gone = 0;
            Object.keys(meta).forEach((k) => { if (k.indexOf(prefix) === 0 && drop(meta[k])) { delete meta[k]; gone++; } });
            swept += gone;
            return Promise.resolve(gone);
        }
    },
    sync: { _apiPost: (path, body) => { asked.push(body); const p = pages.shift() || { issues: [] }; return p.fail ? Promise.reject(new Error('HTTP 500')) : Promise.resolve({ data: p }); } }
};
// The local copy's meta store, as the real metaPrefix and metaBatch use it: a fake IndexedDB on `meta`.
function fakeDb() {
    return {
        transaction: () => {
            const tx = { oncomplete: null }, pending = [];
            const req = (fn) => { const r = { onsuccess: null }; pending.push(() => { r.result = fn(); if (r.onsuccess) { r.onsuccess(); } }); return r; };
            tx.objectStore = () => ({
                put: (row) => req(() => { meta[row.k] = row.v; }),
                delete: (k) => req(() => { delete meta[k]; }),
                getKey: (k) => req(() => (Object.prototype.hasOwnProperty.call(meta, k) ? k : undefined)),
                count: (range) => req(() => Object.keys(meta).filter((k) => k >= range.lo && k <= range.hi).length),
                getAll: (range) => req(() => Object.keys(meta).filter((k) => k >= range.lo && k <= range.hi).sort().map((k) => ({ k: k, v: meta[k] })))
            });
            setImmediate(function run() { if (pending.length) { pending.shift()(); setImmediate(run); } else if (tx.oncomplete) { tx.oncomplete(); } });
            return tx;
        }
    };
}
JiTA.db.open = () => Promise.resolve(fakeDb());
JiTA.db._keyRange = () => ({ bound: (lo, hi) => ({ lo: lo, hi: hi }) });
JiTA.db._req = (store, mode, mk, map) => JiTA.db.open().then((db) => new Promise((res) => { const r = mk(db.transaction().objectStore()); r.onsuccess = () => res(map ? map(r.result) : r.result); }));
Object.assign(JiTA.db, eval(S.members(src, 'JiTA.db', ['metaPrefix', 'countMeta', 'metaBatch'])));
(0, eval)(cut('JiTA.votes = {'));
const V = JiTA.votes;

const DAY = 86400000, now = Date.now(), iso = (daysAgo) => new Date(now - daysAgo * DAY).toISOString();
const link = (type, other, dir) => ({ type: { name: type }, [dir === 'in' ? 'inwardIssue' : 'outwardIssue']: { key: other } });
const iss = (key, o) => ({ key: key, fields: Object.assign({ summary: 'Ship explodes when docking', description: 'It blows up', created: iso(10), labels: [], status: { name: 'Attached' },
    issuelinks: [link('Duplicate', 'EDR-1')] }, o || {}) });

(async () => {
    // ================= who votes, for what =================
    ok('a report votes for the defects it duplicates, was cloned into or relates to, each with its weight', J(V._to([link('Duplicate', 'EDR-1'), link('Cloners', 'EDR-2', 'in'), link('Relates', 'EO-3'),
        link('Blocks', 'EO-4'), link('Duplicate', 'EBR-9')])) === J([{ k: 'EDR-1', w: 1 }, { k: 'EDR-2', w: 1 }, { k: 'EO-3', w: 0.5 }]), J(V._to([link('Duplicate', 'EDR-1')])));
    ok('...a defect linked twice taking the larger weight, whichever comes first', J(V._to([link('Relates', 'EDR-1'), link('Duplicate', 'EDR-1', 'in')])) === J([{ k: 'EDR-1', w: 1 }]) &&
        J(V._to([link('Duplicate', 'EDR-1'), link('Relates', 'EDR-1')])) === J([{ k: 'EDR-1', w: 1 }]) && J(V._to(null)) === '[]');
    const cutoff = now - V.DAYS * DAY;
    const row = V._row(iss('EBR-1', { description: 'x'.repeat(5000) }), cutoff);
    ok('an attached report filed in the window is kept, its description cut', row && row.key === 'EBR-1' && row.description.length === V.MAX_DESC && J(row.to) === J([{ k: 'EDR-1', w: 1 }]) && row.created === iso(10), J(row).slice(0, 160));
    ok('...not one that is not Attached, filed before the window, linked to no defect, or left out of matching',
        V._row(iss('EBR-2', { status: { name: 'Closed' } }), cutoff) === null && V._row(iss('EBR-3', { created: iso(V.DAYS + 1) }), cutoff) === null &&
        V._row(iss('EBR-4', { issuelinks: [link('Duplicate', 'EBR-1')] }), cutoff) === null && V._row(iss('EBR-5', { labels: ['Vanguard'] }), cutoff) === null &&
        V._row(iss('EBR-6', { created: 'nonsense' }), cutoff) === null && V._row(iss('EBR-7', { status: { name: ' attached ' } }), cutoff) !== null);
    ok('the window is a year, as the mirror measured it best', V.DAYS === 365 && V.VOTERS === 30 && V.KEEP === 8 && V.DECAY === 0.7 && V.TIME === 2 && V.TAU === 30);
    ok('a vote by rank: 20 for the closest, falling to the 30th', V.sim(0) === 20 && V.sim(16) === 10 && Math.abs(V.sim(29) - 20 * 3 / 32) < 1e-9);
    ok('the votes add up with each further one counting 0.7 of the one before, the largest 8 only', V.agg([1, 10]) === 10 + 0.7 && Math.abs(V.agg(Array(20).fill(1)) - (1 - Math.pow(0.7, 8)) / 0.3) < 1e-9 && V.agg([]) === 0);

    // ================= the fetch =================
    pages = [{ issues: [iss('EBR-11'), iss('EBR-12', { status: { name: 'Closed' } })], nextPageToken: 't2' }, { issues: [iss('EBR-13', { created: iso(400) })], isLast: true }];
    meta = { 'vt:EBR-50': { key: 'EBR-50', created: iso(400), to: [{ k: 'EDR-1', w: 1 }] } };   // stored before it left the window
    asked = []; swept = 0; renders = 0; works = []; dones = []; logs = [];
    ok('a browser that has not fetched yet says so under the switch', await V.state() === 'Not fetched in this browser yet: the first fetch starts a minute after a page load.');
    let n = await V.fetch();
    ok('the first fetch asks for every attached report filed in the window, a page at a time', asked.length === 2 && asked[0].jql === 'project = EBR AND created >= -365d AND status = Attached ORDER BY updated ASC' &&
        asked[1].nextPageToken === 't2' && J(asked[0].fields) === J(V.FIELDS), J(asked.map((a) => a.jql + ' ' + (a.nextPageToken || ''))));
    ok('...stores the ones that vote and none that does not', !!meta['vt:EBR-11'] && !meta['vt:EBR-12'] && !meta['vt:EBR-13'], J(Object.keys(meta)));
    ok('...sweeps out the ones filed before the window', !meta['vt:EBR-50'] && swept === 1);
    ok('...and, having gone through, leaves its mark, tells every tab and redraws a report', meta.votesAt && meta.votesAt.days === 365 && meta.votesAt.v === V.V && gm.jitaVotesStamp > 0 && renders === 1 && n === 2,
        J(meta.votesAt) + ' / ' + n + ' / ' + renders);
    ok('the first fetch shows how far it has got in the toast, and says how many it kept (v3.60.1)', J(works) === J(['votes: Fetching attached reports… 2 fetched', 'votes: Fetching attached reports… 3 fetched']) &&
        J(dones) === J(['votes: Fetched the attached reports: 1 kept for Similar defects.']), J(works) + ' ' + J(dones));
    ok('...says what it changed in the log, for Copy diagnostics', logs.some((l) => l === '[JiTA] attached reports: 2 changed, 1 kept for Similar defects'), J(logs));
    ok('...and keeps the count with its mark, which the switch shows with the time', meta.votesAt.n === 1 &&
        new RegExp('^1 report kept, last fetched D\\(' + meta.votesAt.at.slice(0, 10) + '\\) \\d\\d:\\d\\d\\.$').test(await V.state()), await V.state());
    meta.votesAt.n = 7214;
    ok('...many in the plural', /^7214 reports kept, last fetched /.test(await V.state()), await V.state());
    meta.votesAt.n = 1;
    const mark = meta.votesAt.at;
    pages = [{ issues: [iss('EBR-11', { status: { name: 'Open' } }), iss('EBR-14'), iss('EBR-15', { status: { name: 'Open' } })], isLast: true }];
    asked = []; gm.jitaVotesStamp = 0; renders = 0; works = []; dones = []; logs = [];
    n = await V.fetch();
    ok('a later fetch is quiet: nothing in the toast, a line in the log', works.length === 0 && dones.length === 0 && logs.some((l) => /^\[JiTA\] attached reports: 2 changed, \d+ kept/.test(l)), J(works) + ' ' + J(logs));
    ok('a later fetch asks for every report updated since the last one began, whatever its status', asked.length === 1 &&
        asked[0].jql === 'project = EBR AND created >= -365d AND updated >= "since(' + mark + ')" ORDER BY updated ASC', asked[0].jql);
    ok('...a report that no longer votes leaves, a new one comes, and one never stored counts for nothing', !meta['vt:EBR-11'] && !!meta['vt:EBR-14'] && n === 2 && gm.jitaVotesStamp > 0, n + ' ' + J(Object.keys(meta)));
    pages = [{ issues: [iss('EBR-16', { status: { name: 'Open' } })], isLast: true }];
    gm.jitaVotesStamp = 0; renders = 0; logs = [];
    n = await V.fetch();
    ok('a fetch that changed nothing tells no tab, redraws nothing and logs nothing', n === 0 && gm.jitaVotesStamp === 0 && renders === 0 && !logs.length, n + ' / ' + gm.jitaVotesStamp + ' / ' + J(logs));
    meta.votesAt = { at: mark, days: 180, v: V.V };
    pages = [{ issues: [], isLast: true }]; asked = [];
    await V.fetch();
    ok('a mark made for another window or another stored shape fetches everything again', /status = Attached/.test(asked[0].jql), asked[0].jql);
    meta.votesAt = { at: mark, days: 365, v: V.V };
    pages = [{ issues: [iss('EBR-17')], nextPageToken: 't2' }, { fail: true }];
    let threw = null;
    try { await V.fetch(); } catch (e) { threw = e; }
    ok('a fetch that fails on the way keeps what it stored, and leaves the mark where it was', !!threw && !!meta['vt:EBR-17'] && meta.votesAt.at === mark);
    delete meta.votesAt;
    pages = [{ issues: [iss('EBR-19')], nextPageToken: 't2' }, { fail: true }]; works = []; dones = [];
    threw = null;
    try { await V.fetch(); } catch (e) { threw = e; }
    ok('...and a first one that fails takes its progress out of the toast, saying nothing it did not do', !!threw && works.length === 1 && J(dones) === J(['votes']) && !meta.votesAt, J(works) + ' ' + J(dones));
    meta.votesAt = { at: mark, days: 365, v: V.V };
    pages = [{ issues: [iss('EBR-20')], nextPageToken: 't2' }]; works = []; dones = [];
    gm.jitaVotes = false;
    delete meta.votesAt;
    await V.fetch();
    ok('...as does a first one switched off on the way', J(dones) === J(['votes']) && !meta.votesAt, J(dones));
    gm.jitaVotes = true;
    meta.votesAt = { at: mark, days: 365, v: V.V };
    gm.jitaVotes = false;
    meta.votesAt = { at: '2026-01-01T00:00:00.000Z', days: 365, v: V.V };
    pages = [{ issues: [iss('EBR-18')], nextPageToken: 't2' }]; asked = [];
    await V.fetch();
    ok('switched off, a fetch asks nothing, and leaves the mark where it was', asked.length === 0 && meta.votesAt.at === '2026-01-01T00:00:00.000Z', J(meta.votesAt));
    await V.prepare();
    ok('...and none starts', asked.length === 0 && V._running === null);
    gm.jitaVotes = true;
    flags.similarDefects = false;
    await V.prepare();
    ok('...nor with the defect lists switched off', asked.length === 0);
    flags.similarDefects = true;
    let locked = null;
    setNav({ locks: { request: (name, o, fn) => { locked = name + ':' + o.ifAvailable; return Promise.resolve(fn(null)); } } });
    pages = [{ issues: [], isLast: true }];
    await V.prepare();
    ok('one tab fetches at a time: one that cannot have the lock fetches nothing', locked === 'jita-votes-fetch:true' && asked.length === 0, locked);
    setNav({});

    // ================= the votes for a report =================
    meta = {};
    const rows = {
        'EBR-21': { key: 'EBR-21', summary: 'Ship explodes when docking at a station', description: '', created: iso(3), labels: [], to: [{ k: 'EDR-1', w: 1 }] },
        'EBR-22': { key: 'EBR-22', summary: 'Ship explodes when docking', description: '', created: iso(300), labels: [], to: [{ k: 'EDR-1', w: 1 }, { k: 'EO-2', w: 0.5 }] },
        'EBR-23': { key: 'EBR-23', summary: 'Market window does not open', description: '', created: iso(3), labels: [], to: [{ k: 'EDR-3', w: 1 }] },
        'EBR-24': { key: 'EBR-24', summary: 'Ship explodes when docking', description: '', created: iso(2), labels: ['Vanguard'], to: [{ k: 'EDR-4', w: 1 }] }
    };
    Object.keys(rows).forEach((k) => { meta['vt:' + k] = rows[k]; });
    meta['zz:other'] = { key: 'not a vote' };
    defects = { 'EDR-1': { key: 'EDR-1', project: 'EDR', summary: 'Ship destroyed on docking', status: 'Open', created: iso(400) }, 'EO-2': { key: 'EO-2', project: 'EO', summary: 'Docking crash', status: 'Closed', resolution: 'Fixed' },
        'EDR-3': { key: 'EDR-3', project: 'EDR', summary: 'Market', status: 'Open' }, 'EDR-4': { key: 'EDR-4', project: 'EDR', summary: 'Vanguard', status: 'Open' } };
    gm.jitaVotesStamp = 5; V._dirty = true;
    let v = await V.forReport('ship explodes docking', 'EBR-100', iso(0));
    ok('the most similar attached reports vote for their defects: only the ones that match, none left out', J(Object.keys(v).sort()) === J(['EDR-1', 'EO-2']), J(Object.keys(v)));
    const t21 = 1 + 2 * Math.exp(-3 / 30), t22 = 1 + 2 * Math.exp(-300 / 30);
    const r21 = v['EDR-1'].by.indexOf('EBR-21'), r22 = v['EDR-1'].by.indexOf('EBR-22');
    ok('...each vote its rank\'s, times its nearness in time, times its link\'s weight', v['EDR-1'].by.length === 2 && r21 >= 0 && r22 >= 0 &&
        v['EDR-1'].cs.some((c) => Math.abs(c - V.sim(r21) * t21) < 1e-9) && v['EDR-1'].cs.some((c) => Math.abs(c - V.sim(r22) * t22) < 1e-9) &&
        Math.abs(v['EO-2'].cs[0] - V.sim(r22) * t22 * 0.5) < 1e-9 && v['EDR-1'].rec === defects['EDR-1'], J(v));
    const ix1 = V._ix;
    await V.forReport('market', 'EBR-100', iso(0));
    ok('the index is built once, from the stored reports only', V._ix === ix1 && ix1.idx.N === 3 && !ix1.rows['zz:other'], ix1.idx.N);
    gm.jitaVotesStamp = 6;
    await V.forReport('market', 'EBR-100', iso(0));
    ok('...and again once a fetch in any tab changed them', V._ix !== ix1);
    v = await V.forReport('ship explodes docking', 'EBR-21', iso(0));
    ok('a report does not vote on itself', v['EDR-1'].by.indexOf('EBR-21') < 0 && v['EDR-1'].by.length === 1, J(v['EDR-1']));
    hidden = { 'EDR-1': true };
    v = await V.forReport('ship explodes docking', 'EBR-100', iso(0));
    ok('a defect the list hides gets no votes', !v['EDR-1'] && !!v['EO-2']);
    hidden = {}; defects['EO-2'].filteredOut = true;
    v = await V.forReport('ship explodes docking', 'EBR-100', iso(0));
    ok('...nor one its Status or Created within filter leaves out', !!v['EDR-1'] && !v['EO-2']);
    delete defects['EO-2'].filteredOut;
    v = await V.forReport('ship explodes docking', 'EBR-100', iso(0), ['destroyed']);
    ok('...nor one without the filter box\'s words', !!v['EDR-1'] && !v['EO-2'], J(Object.keys(v)));
    const eo2 = defects['EO-2']; delete defects['EO-2'];
    v = await V.forReport('ship explodes docking', 'EBR-100', iso(0));
    ok('...nor one the local copy does not have', !!v['EDR-1'] && !v['EO-2']);
    defects['EO-2'] = eo2;
    gm.jitaVotes = false;
    ok('switched off, nothing votes', J(await V.forReport('ship explodes docking', 'EBR-100', iso(0))) === '{}');
    gm.jitaVotes = true; flags.similarDefects = false;
    ok('...nor with the defect lists switched off, nor for no text', J(await V.forReport('ship explodes docking', 'EBR-100', iso(0))) === '{}');
    flags.similarDefects = true;
    ok('...nor for no text', J(await V.forReport('', 'EBR-100', iso(0))) === '{}');
    const kw = JiTA.rank._kwQuery;
    let q = null;
    JiTA.rank._kwQuery = (text, key) => { q = text + '|' + key; return text; };
    await V.forReport('ship explodes docking', 'EBR-100', iso(0));
    ok('the reports are asked with the keyword query the list asks (a foreign report\'s own wording too)', q === 'ship explodes docking|EBR-100', q);
    JiTA.rank._kwQuery = kw;
    const b0 = V._building, db0 = JiTA.db.metaPrefix;
    gm.jitaVotesStamp = 7;
    JiTA.db.metaPrefix = () => Promise.reject(new Error('IndexedDB gone'));
    logs = [];
    v = await V.forReport('ship explodes docking', 'EBR-100', iso(0));
    ok('one that fails votes nothing, says so in the log, and builds again next time', J(v) === '{}' && logs.some((l) => /could not vote/.test(l)) && V._dirty === true && b0 === null && V._building === null, logs.join(' | '));
    JiTA.db.metaPrefix = db0;

    // ================= the votes mark Similar defects, and make the Attached to tab =================
    const L = (keys) => keys.map((k, i) => ({ key: k, summary: k, status: 'Open', pct: 90 - i }));
    const rows2 = L(['EDR-1', 'EDR-2', 'EDR-3']);
    const back = V.mark(rows2, { 'EDR-3': { cs: [15], by: ['EBR-1'], rec: {} }, 'EDR-9': { cs: [30], by: ['EBR-2'], rec: {} } });
    ok('the votes mark the rows they are for, saying by whom, and leave the order and every % as they were', back === rows2 &&
        J(rows2.map((r) => r.key + ':' + r.pct)) === J(['EDR-1:90', 'EDR-2:89', 'EDR-3:88']) && rows2[2].votes && rows2[2].votes.n === 1 &&
        J(rows2[2].votes.by) === '["EBR-1"]' && rows2[0].votes === undefined && rows2[1].votes === undefined, J(rows2));
    ok('...add no defect the list does not have', rows2.length === 3 && !rows2.some((r) => r.key === 'EDR-9'));
    ok('...and leave a list with no votes as it was', J(V.mark(L(['EDR-1']), {})) === J(L(['EDR-1'])) && J(V.mark(L(['EDR-1']), null)) === J(L(['EDR-1'])) &&
        J(V.mark([], { 'EDR-1': { cs: [1], by: ['A'] } })) === '[]');
    const VS = {
        'EDR-1': { cs: [10], by: ['EBR-1'], rec: { key: 'EDR-1', project: 'EDR', summary: 'One', status: 'Open', created: 'c1', description: 'd1' } },
        'EDR-2': { cs: [30, 30], by: ['EBR-2', 'EBR-3'], rec: { key: 'EDR-2', project: 'EDR', summary: 'Two', status: 'Closed', resolution: 'Fixed', resolutiondate: 'r2', created: 'c2' } },
        'EO-3': { cs: [10], by: ['EBR-4'], rec: { key: 'EO-3', project: 'EO', summary: 'Three', status: 'Open' } },
        'EDR-4': { cs: [10], by: ['EBR-5', 'EBR-6'], rec: { key: 'EDR-4', summary: 'Four' } }
    };
    const lst = V.list(VS);
    ok('Attached to lists every defect voted for, the largest sum first', lst.length === 4 && lst[0].key === 'EDR-2', J(lst.map((r) => r.key)));
    ok('...a tie going to the one more reports are attached to, then by key', J(lst.map((r) => r.key)) === J(['EDR-2', 'EDR-4', 'EDR-1', 'EO-3']), J(lst.map((r) => r.key)));
    ok('...each from its stored record, saying by whom, with no % until one is found', lst[0].summary === 'Two' && lst[0].resolution === 'Fixed' && lst[0].resolutiondate === 'r2' &&
        lst[0].created === 'c2' && lst[2].description === 'd1' && lst[0].pct === null && lst[0].votes.n === 2 && J(lst[0].votes.by) === '["EBR-2","EBR-3"]', J(lst[0]));
    ok('...and nothing for no votes', J(V.list({})) === '[]' && J(V.list(null)) === '[]' && J(V.list({ 'EDR-1': { cs: [], by: [], rec: {} } })) === '[]');
    const rows3 = L(['EDR-1']);
    V.mark(rows3, { 'EDR-1': { cs: [], by: [], rec: {} } });
    ok('...nor a mark for a defect no report is attached to', rows3[0].votes === undefined, J(rows3));
    ok('the hover names the reports, the first five', V.tip({ n: 1, by: ['EBR-1'] }) === '1 bug report like this one is attached to it: EBR-1.' &&
        V.tip({ n: 7, by: ['A', 'B', 'C', 'D', 'E', 'F', 'G'] }) === '7 bug reports like this one are attached to it: A, B, C, D, E and 2 more.', V.tip({ n: 7, by: ['A', 'B', 'C', 'D', 'E', 'F', 'G'] }));

    // ================= in the defect list =================
    JiTA.ui = Object.assign(JiTA.ui, { _statusCat: () => 'todo', _gateSpec: () => null });
    JiTA.util.staleFactor = () => ({ factor: 1 });
    let cosAsked = [], COS = {};
    JiTA.worker = { usable: () => true, call: (type, p) => {
        cosAsked.push(type + ':' + p.scope + ':' + p.keys.join() + ':' + p.text);
        return COS === 'old' ? Promise.reject(new Error('unknown worker request: cosines')) : Promise.resolve({ results: COS });
    } };
    JiTA.embed = { WARM_WAIT_MS: 1000 };
    JiTA.repexc = { FACTOR: {}, PCT_MAX: 99 };
    ['_boostMap', '_withBoost', '_fuse', '_cosines', '_hybridResults', '_pickMode', 'suggestBest'].forEach((name) => { (0, eval)(cut('JiTA.rank.' + name + ' = function (')); });
    const R = JiTA.rank;
    let votesFor = null, nAsked = 0;
    V.forReport = (text, key, created, terms) => { nAsked++; votesFor = [text, key, created, J(terms)].join('|'); return Promise.resolve(VOTES); };
    let VOTES = {};
    const bmRows = [{ key: 'EDR-1', project: 'EDR', summary: 'One', status: 'Open', score: 10 }, { key: 'EDR-2', project: 'EDR', summary: 'Two', status: 'Open', score: 5 }];
    R.suggest = () => Promise.resolve(bmRows.map((r) => Object.assign({}, r)));
    const kp = (res) => J(res.results.map((r) => r.key + ':' + r.pct));
    let res = await R.suggestBest('docking', 'EBR-100', 'created', 'Keyword', ['f']);
    ok('Keyword: the list by its keyword %, the votes asked with its text, key, date and filter box', kp(res) === J(['EDR-1:100', 'EDR-2:50']) &&
        votesFor === 'docking|EBR-100|created|["f"]' && J(res.votes) === '{}', kp(res) + ' ' + votesFor);
    VOTES = { 'EDR-2': { cs: [40], by: ['EBR-5'], rec: {} }, 'EDR-7': { cs: [10], by: ['EBR-6'], rec: { key: 'EDR-7', project: 'EDR', summary: 'Seven', status: 'Open' } } };
    res = await R.suggestBest('docking', 'EBR-100', 'created', 'Keyword', []);
    ok('Keyword: the votes change no order, the list still reads by its %', kp(res) === J(['EDR-1:100', 'EDR-2:50']) && res.results[1].votes.n === 1 && !res.results[0].votes, kp(res));
    ok('...a defect only the votes name is not added, and the votes come back for the Attached to tab', !res.results.some((r) => r.key === 'EDR-7') && res.votes === VOTES && res.mode === 'Keyword');
    JiTA.TOP_N = 1;
    res = await R.suggestBest('docking', 'EBR-100', 'created', 'Keyword', []);
    ok('...cut to the list\'s length', J(res.results.map((r) => r.key)) === J(['EDR-1']));
    JiTA.TOP_N = 5;
    R._workerSemantic = () => Promise.resolve([{ key: 'EDR-1', project: 'EDR', summary: 'One', status: 'Open', score: 0.8 }, { key: 'EDR-2', project: 'EDR', summary: 'Two', status: 'Open', score: 0.9 }]);
    R._gateScored = (c) => c;
    VOTES = {};
    nAsked = 0; cosAsked = [];
    res = await R.suggestBest('docking', 'EBR-100', 'created', null, []);
    ok('Hybrid: with no votes the list is drawn by its cosine %, no cosine asked when the semantic list has every row', res.mode === 'Hybrid' &&
        kp(res) === J(['EDR-2:90', 'EDR-1:80']) && nAsked === 1 && cosAsked.length === 0, res.mode + ' ' + kp(res) + ' ' + nAsked + ' ' + J(cosAsked));
    VOTES = { 'EDR-1': { cs: [60], by: ['EBR-5', 'EBR-6'], rec: {} }, 'EDR-7': { cs: [5], by: ['EBR-8'], rec: { key: 'EDR-7', project: 'EDR', summary: 'Seven', status: 'Open' } } };
    res = await R.suggestBest('docking', 'EBR-100', 'created', null, []);
    ok('Hybrid: the votes change no order either, marking only the rows they are for', kp(res) === J(['EDR-2:90', 'EDR-1:80']) && res.results[1].votes.n === 2 &&
        !res.results[0].votes && !res.results.some((r) => r.key === 'EDR-7') && res.votes === VOTES, kp(res));
    R.suggest = () => Promise.resolve(bmRows.concat([{ key: 'EDR-8', project: 'EDR', summary: 'Eight', status: 'Open', score: 4 },
        { key: 'EDR-9', project: 'EDR', summary: 'Nine', status: 'Open', score: 3 }]).map((r) => Object.assign({}, r)));
    VOTES = {}; COS = { 'EDR-8': 0.85 }; cosAsked = [];
    res = await R.suggestBest('docking', 'EBR-100', 'created', null, []);
    ok('a row only the keyword list found has its cosine asked of the worker, for those rows alone, with the text the list ranks by',
        J(cosAsked) === J(['cosines:defects:EDR-8,EDR-9:docking']), J(cosAsked));
    ok('...reads and sorts by it, and one with none reads no % and goes last', kp(res) === J(['EDR-2:90', 'EDR-8:85', 'EDR-1:80', 'EDR-9:null']), kp(res));
    COS = 'old';
    res = await R.suggestBest('docking', 'EBR-100', 'created', null, []);
    ok('a worker that cannot say (an older one) leaves them with no %, last, and the list Hybrid', res.mode === 'Hybrid' &&
        kp(res) === J(['EDR-2:90', 'EDR-1:80', 'EDR-8:null', 'EDR-9:null']), res.mode + ' ' + kp(res));
    COS = {};
    cosAsked = [];
    ok('no keys, or no usable worker: nothing is asked', J(await R._cosines('t', 'defects', [])) === '{}' && J(await R._cosines('t', 'defects', null)) === '{}' && cosAsked.length === 0);
    JiTA.worker.usable = () => false;
    ok('...no usable worker', J(await R._cosines('t', 'defects', ['EDR-1'])) === '{}' && cosAsked.length === 0);
    JiTA.worker.usable = () => true;
    JiTA.worker.call = () => { throw new Error('bug'); };
    ok('...and a call that throws answers {}', J(await R._cosines('t', 'defects', ['EDR-1'])) === '{}');
    // EDR-7 the embedding found 51st, past the CAND the fusion takes; EDR-6 only the keywords found.
    const sem51 = Array.from({ length: 50 }, (_, i) => ({ key: 'EO-' + (i + 1), score: 0.9 })).concat([{ key: 'EDR-7', score: 0.7 }]);
    const fused = R._fuse(sem51, [{ key: 'EDR-7' }, { key: 'EDR-6' }], null, { 'EDR-6': 0.42, 'EDR-7': 0.1 });
    const pf = (k) => (fused.filter((r) => r.key === k)[0] || {}).pct;
    ok('the fusion takes a cosine handed in for a row the semantic list lacks, never over one it gave', pf('EDR-6') === 42 && pf('EDR-7') === 70, J(fused.map((r) => r.key + ':' + r.pct)));
    ok('the open reports a defect lists are not voted on', /JiTA\.rank\._hybridResults\(text, key, filterTerms, 'ebr', JiTA\.rank\.suggestEbr, keywordOnly, null, boost\);/.test(src) &&
        !/votes/i.test(cut('JiTA.rank.suggestEbrBest = function (')));

    // ================= the card, the Settings switch, when it runs =================
    const foot = S.member(src, 'JiTA.ui', '_foot'), rowSrc = S.member(src, 'JiTA.ui', '_row');
    ok('a card with votes ends in ⊞ and their count, its hover naming the reports', /SYM: \{[^\n]*vote: '⊞' \}/.test(src) &&
        /if \(r\.votes && r\.votes\.n\) \{ U\._mark\('vote', S\.vote, JiTA\.votes\.tip\(r\.votes\), r\.votes\.n\)\.appendTo\(\$f\); \}/.test(foot));
    ok('...a row found by its keywords alone reads "kw", saying why in its hover, and one in Attached to with no % reads nothing',
        /else if \(opts && opts\.noScore\)/.test(rowSrc) && /else if \(r\.pct === null\) \{\s*\$\('<span class="jita-sd-score"><\/span>'\)\.text\('kw'\)\.attr\('title', 'Found by its keywords alone/.test(rowSrc) &&
        rowSrc.indexOf('opts.noScore') < rowSrc.indexOf('r.pct === null') && rowSrc.indexOf('r.pct === null') < rowSrc.indexOf("text(pct + '%')") &&
        /_voteItem: function \(r\) \{\s*return JiTA\.ui\._row\(r, '_self', [^\n]*\{ noScore: typeof r\.pct !== 'number' \}\);\s*\}/.test(src));
    ok('...and ⊞ is blue in both themes', /\.jita-mark-vote \{ color: #8fd3e8; \}/.test(src) && /#jita-side-group \.jita-mark-vote \{ color: var\(--ds-icon-information, #1d7afc\); \}/.test(src));
    ok('Settings > Triage Assistant has the switch, on by default, starting a fetch and redrawing', /<span class="lbl">Attached reports vote<\/span>/.test(src) &&
        /gmSet\(JiTA\.votes\.KEY, !JiTA\.votes\.on\(\)\);\n\s+if \(JiTA\.votes\.on\(\)\) \{ JiTA\.votes\.prepare\(\); \}\n\s+JiTA\.ui\._rerenderCurrent\(\);/.test(src) && V.on() === true);
    ok('...and shows under it how many this browser keeps and when it last fetched them (v3.60.1)', /var \$vtState = \$\('<span class="sub jita-vt-state"><\/span>'\)\.appendTo\(\$vtLbl\);\n\s+JiTA\.votes\.state\(\)\.then\(function \(t\) \{ \$vtState\.text\(t\); \}\);/.test(src));
    ok('a fetch starts after a page load and after a bug report sync', /setTimeout\(function \(\) \{ try \{ JiTA\.votes\.prepare\(\); \} catch \(e\) \{ JiTA\.caught\('votes\.prepare', e\); \} \}, JiTA\.votes\.START_MS\);/.test(src) &&
        /if \(ebr\) \{ JiTA\.votes\.prepare\(\); \}/.test(S.member(src, 'JiTA.sync', '_afterSync')));

    console.log('\n' + (fail ? fail + ' FAILURE(S)' : 'votes checks passed.'));
    process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(2); });
