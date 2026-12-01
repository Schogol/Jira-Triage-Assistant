// translate-check.js - the foreign-report translate pass (v3.38.26). Evals the real JiTA.translate against stubs:
//  - one report whose translation cannot be stored is logged and skipped; the pass goes on and ends normally (a
//    rejected write ended one lane while the other went on, and the next prepare() started a second pass beside it)
//  - an endpoint that refuses everything is given up after MAX_CAPPED waits at the backoff cap instead of being
//    retried for as long as the tab is open; the other lane takes the rest, and with both refusing the pass still ends
//  - the pass shows its progress in the toast (JiTA.ui.work) and takes it out when it ends, however it ends, saying how many
//    it translated; the view is not redrawn for it
const fs = require('fs');
const src = fs.readFileSync(process.env.JITA_SRC || require('path').join(__dirname, '..', 'JiTA.user.js'), 'utf8').replace(/\r\n/g, '\n');
const s0 = src.indexOf('\nJiTA.translate = {'), e0 = src.indexOf('\n};\n', s0);
if (s0 < 0 || e0 < 0) { throw new Error('could not slice JiTA.translate'); }

let fail = 0;
const ok = (n, c, x) => { console.log((c ? '  PASS  ' : '  FAIL  ') + n + (c ? '' : '  -> ' + (x || ''))); if (!c) fail++; };

let applied = {}, recs = [], stored = [], refuse = {}, waits = [], renders = 0, statuses = [], dones = [], ep = null, logs = [];
const log0 = console.log;
global.navigator = {};
global.JiTA = {
    db: {
        allDefects: () => Promise.resolve(recs.slice()),
        mergeEach: () => Promise.resolve(),
        setMeta: () => Promise.resolve(),
        updateRecord: (key, apply) => { if (refuse[key]) { return Promise.reject(new Error('QuotaExceededError')); } const c = {}; apply(c); applied[key] = c; stored.push(key + ':' + c.lang); return Promise.resolve(true); }
    },
    util: {
        isClosedStatus: () => false, isLeftOut: () => false,
        cleanForCompare: (s) => s, detectLang: (t) => (/^en /.test(t) ? 'english' : 'foreign'),
        // A pass that never gives up would spin here for good: fail it instead of hanging the harness.
        delay: (ms) => { waits.push(ms); return waits.length > 1000 ? Promise.reject(new Error('runaway retries')) : new Promise((r) => setImmediate(r)); }
    },
    ui: { work: (id, m) => { statuses.push(id + ': ' + m); }, workDone: (id, m) => { dones.push(id + (m ? ': ' + m : '')); }, scheduleRender: () => { renders++; }, currentKey: null },
    rank: {}, embed: { prepare() {} }
};
require('./logstub')(JiTA);
eval(src.slice(s0 + 1, e0) + '\n};');
const T = JiTA.translate;
// The translators themselves (jitaTranslateRR, jitaTranslateFree) with their check of an answer left mostly untranslated
// (v3.58.5), made apart from the stand-in jitaTranslateRR the pass runs with: each endpoint answers what `answer` says
// (null: it fails), and `asked` lists the endpoints asked, in order.
const S = require('./source');
let answer = {}, asked = [];
const TX = new Function('jitaTranslateViaLang', 'jitaTranslateVia', 'gmGet', 'gmSet', 'JITA_TX_ENDPOINTS',
    /^var JITA_TX_LEFT = [^\n]+$/m.exec(src)[0] + '\n' + S.fn(src, 'jitaTxLeft') + '\n' + S.fn(src, 'jitaTxMostlyLeft') + '\nvar JITA_TX_RR = 0;\n' + S.fn(src, 'jitaTranslateRR') + '\n' +
    S.fn(src, 'jitaTranslateFree') + '\nreturn { left: jitaTxLeft, mostly: jitaTxMostlyLeft, rr: jitaTranslateRR, free: jitaTranslateFree, LEFT: JITA_TX_LEFT };')(
    (e, t) => { asked.push(e.name); const a = answer[e.name]; return Promise.resolve(a === null ? { text: null, lang: '', status: 429 } : { text: a, lang: 'ja', status: 200 }); },
    (e, t) => { asked.push(e.name); const a = answer[e.name]; return Promise.resolve(a === null ? null : a); },
    () => 0, () => {}, [{ name: 'gtx' }, { name: 'dict' }]);
global.jitaTxMostlyLeft = TX.mostly;   // the pass asks it of a stored translation
const reports = (n) => Array.from({ length: n }, (_, i) => ({ key: 'EBR-' + (i + 1), project: 'EBR', status: 'Open', summary: 'texto ' + i, description: '' }));
const run = async () => {
    stored = []; waits = []; renders = 0; statuses = []; dones = []; logs = [];
    console.log = (...a) => { logs.push(a.join(' ')); };
    let outcome = 'pending';
    try { await T.pass(); outcome = 'done'; } catch (e) { outcome = 'threw ' + e.message; }
    console.log = log0;
    return outcome;
};

(async () => {
    // ================= a write that fails =================
    recs = reports(4);
    refuse = { 'EBR-2': true };
    global.jitaTranslateRR = (text) => Promise.resolve({ en: 'translated ' + text, src: 'de' });
    let outcome = await run();
    ok('a report whose translation cannot be stored does not end the pass', outcome === 'done', outcome);
    ok('...every other report is still stored', stored.sort().join() === 'EBR-1:de,EBR-3:de,EBR-4:de', stored.join());
    ok('...and the failure is logged', logs.some((l) => /could not store EBR-2/.test(l)), logs.join(' | '));
    refuse = {};

    // ================= an endpoint that refuses everything =================
    recs = reports(5);
    let calls = [0, 0];
    global.jitaTranslateRR = (text, e) => { calls[e]++; return Promise.resolve(e === 0 ? { fail: true, hard: false } : { en: 'ok ' + text, src: 'fr' }); };
    outcome = await run();
    ok('a refusing endpoint is given up while the other lane translates the rest', outcome === 'done' && stored.length === 4, outcome + ' / ' + stored.join());
    ok('...after MAX_CAPPED waits at the cap, not forever', waits.filter((w) => w === T.BACKOFF_MAX).length === T.MAX_CAPPED - 1 && calls[0] < 20, calls[0] + ' tries, ' + waits.filter((w) => w === T.BACKOFF_MAX).length + ' capped waits');
    ok('...and says so', logs.some((l) => /endpoint 0 keeps refusing/.test(l)), logs.join(' | '));

    recs = reports(3);
    global.jitaTranslateRR = () => Promise.resolve({ fail: true, hard: false });
    outcome = await run();
    ok('with both endpoints refusing, the pass still ends and lets go of its lock', outcome === 'done' && stored.length === 0, outcome);

    recs = reports(2);
    let n = 0;
    global.jitaTranslateRR = (text) => { n++; return Promise.resolve(n % 3 === 0 ? { en: 'ok', src: 'de' } : { fail: true, hard: false }); };
    outcome = await run();
    ok('refusals that never reach the cap never give up (control)', outcome === 'done' && stored.length === 2, stored.join());
    recs = reports(14);
    const per = [0, 0];
    global.jitaTranslateRR = (text, e) => { per[e]++; return Promise.resolve(per[e] % 8 === 0 ? { en: 'ok', src: 'de' } : { fail: true, hard: false }); };
    outcome = await run();
    ok('a lane that reaches the cap again and again, with a success each time, starts its count again every time', outcome === 'done' && stored.length === 14, stored.length + ' of 14');

    // ================= the toast =================
    ok('the pass shows its progress in the toast, as the translation pass, to the last report', statuses.length > 0 && statuses.every((m) => /^translate: /.test(m)) &&
        statuses[statuses.length - 1] === 'translate: Translating foreign reports… 14 / 14', statuses.slice(-2).join(' | '));
    ok('...says how many it translated when it ends', dones.indexOf('translate: Translated 14 foreign reports.') >= 0, JSON.stringify(dones));
    ok('...and leaves the view alone: its status line is its own', renders === 0, String(renders));
    recs = [];
    dones = [];
    await T.prepare();
    ok('a pass, however it ends, takes its progress out of the toast', dones.indexOf('translate') >= 0 && T._running === null, JSON.stringify(dones));
    JiTA.db.allDefects = () => Promise.reject(new Error('the store is gone'));
    dones = [];
    console.log = () => {};
    await T.prepare();
    console.log = log0;
    ok('...one that failed too', dones.indexOf('translate') >= 0 && T._running === null, JSON.stringify(dones));

    // ================= the translators: an answer left mostly untranslated (v3.58.5) =================
    const JA = '変なアイコンが出てる';
    ok('the share left counts the letters in a script English does not use, not accented Latin, digits or signs', TX.left('A strange icon appears') === 0 && TX.left(JA) === 1 &&
        TX.left('Größe ändern') === 0 && TX.left('Привет world') === 6 / 11 && TX.left('') === 0 && TX.left('123 !?') === 0 && TX.left(null) === 0, TX.left('Привет world'));
    ok('...and more than JITA_TX_LEFT of them is mostly untranslated', TX.LEFT === 0.15 && !TX.mostly('abcdefghijklmnopq世界人') && TX.mostly('abcdefghijklmnop世界人'));
    answer = { gtx: JA + ' appears', dict: 'A strange icon appears' }; asked = [];
    let o = await TX.rr('x', 0);
    ok('an answer left mostly untranslated is asked of the other endpoint, and the one with less left kept', o.en === 'A strange icon appears' && o.src === 'ja' && asked.join() === 'gtx,dict',
        JSON.stringify(o) + ' ' + asked.join());
    answer = { gtx: 'A strange icon appears', dict: 'x' }; asked = [];
    o = await TX.rr('x', 0);
    ok('...one translated is taken as it is, the other endpoint not asked', o.en === 'A strange icon appears' && asked.join() === 'gtx', asked.join());
    answer = { gtx: JA + ' a', dict: JA }; asked = [];
    o = await TX.rr('x', 0);
    ok('...the first kept when the other leaves more', o.en === JA + ' a' && asked.join() === 'gtx,dict', JSON.stringify(o));
    answer = { gtx: JA + ' a', dict: null }; asked = [];
    o = await TX.rr('x', 0);
    ok('...or does not answer', o.en === JA + ' a' && !o.fail, JSON.stringify(o));
    answer = { gtx: null, dict: JA }; asked = [];
    o = await TX.rr('x', 0);
    ok('...while a failover that lands on one left untranslated asks no third time', o.en === JA && asked.join() === 'gtx,dict', asked.join());
    answer = { gtx: JA, dict: 'A strange icon appears' }; asked = [];
    let fr = await TX.free('x');
    ok('the on-demand translator does the same', fr === 'A strange icon appears' && asked.join() === 'gtx,dict', fr + ' ' + asked.join());
    answer = { gtx: JA + ' a', dict: JA }; asked = [];
    fr = await TX.free('x');
    ok('...keeping its first answer when the other leaves more', fr === JA + ' a', fr);
    answer = { gtx: 'fine', dict: 'x' }; asked = [];
    fr = await TX.free('x');
    ok('...and asking once for one translated', fr === 'fine' && asked.join() === 'gtx', asked.join());

    // ================= a stored translation left mostly untranslated (v3.58.5) =================
    JiTA.db.allDefects = () => Promise.resolve(recs.slice());
    recs = [
        { key: 'EBR-61', project: 'EBR', status: 'Open', summary: 'a', description: '', lang: 'ja', enText: JA + ' icon' },             // mostly left, from before the check
        { key: 'EBR-62', project: 'EBR', status: 'Open', summary: 'b', description: '', lang: 'ja', enText: 'A strange icon appears' },  // translated
        { key: 'EBR-63', project: 'EBR', status: 'Open', summary: 'c', description: '', lang: 'ja', enText: JA, txv: 2 },               // asked of both already
        { key: 'EBR-64', project: 'EBR', status: 'Open', summary: 'd', description: '', lang: 'en', enText: null }                      // English
    ];
    const sent = [];
    global.jitaTranslateRR = (text) => { sent.push(text); return Promise.resolve({ en: 'A strange icon appears', src: 'ja' }); };
    applied = {};
    outcome = await run();
    ok('a stored translation still mostly untranslated, from before the check, is translated once more', outcome === 'done' && sent.join() === 'a' && stored.join() === 'EBR-61:ja' &&
        !!applied['EBR-61'] && applied['EBR-61'].enText === 'A strange icon appears', outcome + ' / ' + stored.join() + ' / ' + sent.join('|'));
    ok('...marked as from the checking translator, so it is not asked again', T.V === 2 && !!applied['EBR-61'] && applied['EBR-61'].txv === 2 && !T._again(Object.assign({}, recs[0], { txv: 2 })) && T._again(recs[0]));
    ok('...without being classified again: it is foreign already', !statuses.some((m) => /Checking reports/.test(m)), statuses.join(' | '));
    recs = reports(1);
    global.jitaTranslateRR = (text) => Promise.resolve({ en: 'ok', src: 'de' });
    applied = {};
    await run();
    ok('...and a first translation is marked so too', applied['EBR-1'] && applied['EBR-1'].txv === 2, JSON.stringify(applied));

    console.log('\n' + (fail ? fail + ' FAILURE(S)' : 'translate checks passed.'));
    process.exit(fail ? 1 : 0);
})().catch((e) => { console.log = log0; console.log('CRASH ' + (e && e.stack || e)); process.exit(2); });
