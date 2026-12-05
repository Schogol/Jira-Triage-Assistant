// creditattach-check.js - Reports Attached counts only reports moved from Open to Attached (v3.60.4). A closed report a
// member attached to a defect later, or an attached one linked to another defect, was counted as an attach too: someone
// had handled it already (Schogol's sweep through closed reports on 29 and 30 November counted 195). Evals the real worker
// count (crReportsActioned, crReportsActionedSelf, crEffectiveActioner, sliced from jitaWorkerBody) against a stand-in
// Jira that answers each search by evaluating its JQL over the reports' histories below, so a query asking the wrong
// thing gets the wrong answer, as it would from Jira:
//  - a member's move from Open to Attached counts, and the automation's (Convert to Defect) for the assignee
//  - a move from Closed to Attached, the automation's too, counts for no one, nor a move from Attached to Attached
//  - a report that left Attached this month counts for whoever made its latest status change, when that moved it from
//    Open to Attached: a move to the status it had is no change, so linking an attached report again takes nothing away
//  - your own count and the full one agree
// monthly_report.py counts the same way (PARITY in JiTA.credits).
'use strict';
const S = require('./source');
const src = S.load();

let fail = 0;
const ok = (n, c, x) => { console.log((c ? '  PASS  ' : '  FAIL  ') + n + (c ? '' : '  -> ' + (x || ''))); if (!c) fail++; };
const J = JSON.stringify;

// ---- the reports, as their changelogs say (November unless dated otherwise) ----
const at = (d) => (d.length > 2 ? d : '2026-11-' + d) + 'T10:00:00.000+0000';
const st = (by, from, to, d) => ({ author: { accountId: by }, created: at(d), items: [{ field: 'status', fromString: from, toString: to }] });
const as = (to, d) => ({ author: { accountId: 'A-LEAD' }, created: at(d), items: [{ field: 'assignee', from: null, to: to }] });
const HIST = {
    'EBR-1': [st('A-ANN', 'Open', 'Attached', '03')],                                                         // Ann attached it
    'EBR-2': [st('A-FC', 'Open', 'Closed', '2026-10-01'), st('A-ANN', 'Closed', 'Attached', '29')],             // closed, attached by Ann later
    'EBR-3': [st('A-FC', 'Open', 'Attached', '2026-10-08'), st('A-ANN', 'Attached', 'Attached', '30')],         // attached before, linked again by Ann
    'EBR-4': [st('A-ANN', 'Open', 'Attached', '15'), st('A-BOB', 'Attached', 'Attached', '16')],                // Ann attached it, Bob linked it again
    'EBR-5': [as('A-BOB', '01'), st('AUTO', 'Open', 'Attached', '05')],                                       // converted to a defect, Bob's
    'EBR-6': [st('A-ANN', 'Open', 'Attached', '06'), st('A-FC', 'Attached', 'Open', '07')],                     // attached, reopened
    'EBR-7': [st('A-ANN', 'Open', 'Attached', '06'), st('A-FC', 'Attached', 'Closed', '08'), st('A-ANN', 'Closed', 'Attached', '20')],   // attached, closed, attached again
    'EBR-8': [st('A-FC', 'Open', 'Attached', '2026-10-02'), st('A-BOB', 'Attached', 'Open', '02'), st('A-BOB', 'Open', 'Attached', '03')],   // reopened and attached by Bob
    'EBR-9': [st('A-ANN', 'Open', 'Attached', '2026-10-30')],                                                 // October's
    'EBR-10': [as('A-BOB', '01'), st('A-FC', 'Open', 'Closed', '02'), st('AUTO', 'Closed', 'Attached', '10')]   // closed, converted later
};

// ---- a stand-in Jira: each search answered by evaluating its JQL over HIST ----
const unknown = [], searches = [];
const qs = (s) => (s.match(/"[^"]*"/g) || []).map((q) => q.slice(1, -1));
const day = (e) => e.created.slice(0, 10);
const assigneeAt = (h, d) => { let who = null; h.forEach((e) => e.items.forEach((it) => { if (it.field === 'assignee' && day(e) < d) { who = it.to; } })); return who; };
const clause = (c, h) => {
    let m;
    if (c === 'project = EBR') { return true; }
    if ((m = /^status CHANGED( FROM "([^"]*)")?( TO "([^"]*)")?( BY "([^"]*)")? DURING \("([^"]*)", "([^"]*)"\)$/.exec(c))) {
        return h.some((e) => day(e) >= m[7] && day(e) < m[8] && (!m[6] || e.author.accountId === m[6]) &&
            e.items.some((it) => it.field === 'status' && (!m[1] || it.fromString === m[2]) && (!m[3] || it.toString === m[4])));
    }
    if ((m = /^assignee in \(([^)]*)\)$/.exec(c))) { return qs(m[1]).indexOf(assigneeAt(h, '9999')) >= 0; }
    if ((m = /^assignee WAS IN \(([^)]*)\) DURING \("([^"]*)", "([^"]*)"\)$/.exec(c))) {
        const who = qs(m[1]), seen = [assigneeAt(h, m[2])];
        h.forEach((e) => e.items.forEach((it) => { if (it.field === 'assignee' && day(e) >= m[2] && day(e) < m[3]) { seen.push(it.to); } }));
        return seen.some((x) => who.indexOf(x) >= 0);
    }
    unknown.push(c);
    return false;
};
const crAllKeys = (jql) => {
    searches.push(jql);
    const out = {};
    Object.keys(HIST).forEach((k) => { if (jql.split(' AND ').every((c) => clause(c, HIST[k]))) { out[k] = true; } });
    return Promise.resolve(out);
};

const W = S.fn(src, 'jitaWorkerBody');
const fn = (n) => S.fn(src, n, W) + '\n';
const acc = /\n    function crAccList\([^\n]*\n/.exec(W)[0];
const crc = { EBR: 'EBR', ATTACHED_STATUS: 'Attached', OPEN_STATUS: 'Open', CLOSED_STATUS: 'Closed', CONVERT_COMMENT: 'converted', AUTOMATION_ID: 'AUTO',
    AUTOMATION_EMAIL: 'automation@x', CONCURRENCY: 4, CRAWL_DELAY_MS: 0 };
const A = new Function('crc', 'crAllKeys', 'crCount', 'crAllHistories', 'crTick', 'crProgress', 'crSleep',
    acc + fn('crParallel') + fn('crSerial') + fn('crIsAutomation') + fn('crAssigneeAt') + fn('crEffectiveActioner') + fn('crReportsActioned') + fn('crReportsActionedSelf') +
    'return { full: crReportsActioned, self: crReportsActionedSelf, eff: crEffectiveActioner };')(
    crc, crAllKeys, () => Promise.resolve(0), (k) => Promise.resolve(HIST[k] || []), () => {}, () => {}, () => Promise.resolve());
const B = { start: '2026-11-01', end: '2026-12-01' };

(async () => {
    // ================= who a moved-out report is credited to =================
    const eff = (k) => A.eff(HIST[k], 'Open', 'Attached', B);
    ok('a report attached from Open counts for whoever attached it', eff('EBR-1') === 'A-ANN');
    ok('one attached from Closed counts for no one', eff('EBR-2') === null && eff('EBR-10') === null, J([eff('EBR-2'), eff('EBR-10')]));
    ok('...nor does linking an attached report again, which moves it to the status it had', eff('EBR-3') === null, J(eff('EBR-3')));
    ok('...and that takes nothing from whoever attached it', eff('EBR-4') === 'A-ANN', J(eff('EBR-4')));
    ok('the automation\'s attach from Open counts for the assignee then', eff('EBR-5') === 'A-BOB');
    ok('one reopened since counts for no one; nor one closed and attached again from Closed', eff('EBR-6') === null && eff('EBR-7') === null);
    ok('one reopened and attached again from Open counts for whoever attached it again', eff('EBR-8') === 'A-BOB');
    ok('one attached in another month counts for no one in this one', eff('EBR-9') === null);

    // ================= the counts =================
    const rows = { Ann: { attached: 0 }, Bob: { attached: 0 } };
    await A.full({ Ann: ['A-ANN'], Bob: ['A-BOB'] }, B, rows, { 'A-ANN': 'Ann', 'A-BOB': 'Bob' });
    ok('the full count: Ann attached EBR-1 and EBR-4 from Open, Bob EBR-8 and, by converting it, EBR-5', rows.Ann.attached === 2 && rows.Bob.attached === 2, J(rows));
    const per = searches.filter((q) => / BY "A-(ANN|BOB)" /.test(q) || / BY "AUTO" .*assignee in /.test(q));
    ok('...each member\'s searches, and the automation\'s, ask for a move from Open to Attached', per.length === 4 &&
        per.every((q) => q.indexOf('status CHANGED FROM "Open" TO "Attached" BY "') >= 0), J(per));
    const ann = await A.self(['A-ANN'], B), bob = await A.self(['A-BOB'], B);
    ok('your own count is the full count\'s, for each of them', ann.attached === rows.Ann.attached && bob.attached === rows.Bob.attached, J([ann, bob]));
    ok('...every search made is one the stand-in understands (control)', unknown.length === 0, J(unknown));

    console.log('\n' + (fail ? fail + ' FAILURE(S)' : 'credit attach checks passed.'));
    process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(2); });
