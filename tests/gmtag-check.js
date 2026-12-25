// gmtag-check.js - the GM tag (v3.72.0): the bug reports that read like GM tickets get a small "GM" beside their key in
// the detail view's list. Four pieces, each the real code against stubs: the constant (JiTA.gmtag: the weights, their
// offset and the cut, checked against the scores they must give for five made-up vectors, so a weight changed or lost is
// seen), what the page and the worker share (gmScore, gmReason), the ranking worker's gmMarks, and the detail view's
// side (_gmOf, _gmAsk, the card's tag, what a card's signature holds). No model runs here, as none runs for the tag.
'use strict';
const S = require('./source');
const src = S.load();

let pass = 0, fail = 0;
const J = JSON.stringify;
const ok = (name, cond, got) => { if (cond) { pass++; console.log('  PASS  ' + name); } else { fail++; console.log('  FAIL  ' + name + (got === undefined ? '' : '  -> ' + got)); } };
const eq = (name, a, b) => ok(name, J(a) === J(b), 'got ' + J(a) + ' want ' + J(b));
const section = (t) => console.log('\n' + t);
const flush = async () => { for (let i = 0; i < 12; i++) { await new Promise((r) => setImmediate(r)); } };
const deferred = () => { const d = {}; d.promise = new Promise((a, b) => { d.resolve = a; d.reject = b; }); return d; };

global.JiTA = {};
(0, eval)(S.top(src, 'JiTA.gmtag'));
const G = JiTA.gmtag, SH = S.shared(src);
const near = (a, b, by) => typeof a === 'number' && Math.abs(a - b) <= by;

(async function main() {
    // ---- 1. the constant ------------------------------------------------------------------------------------------
    section('1. the constant');
    const version = (/^ {4}MODEL_VERSION: '([^']+)'/m.exec(src) || [])[1];
    eq('the weights are those of the model JiTA embeds with', G.MODEL, version);
    eq('384 weights, one a dimension of the vector', G.W.length, 384);
    ok('...every one a number', G.W.every((w) => typeof w === 'number' && isFinite(w)));
    // What the weights add up to, as they were learned: a weight changed, dropped or doubled moves one of the two.
    const norm = Math.sqrt(G.W.reduce((a, w) => a + w * w, 0)), sum = G.W.reduce((a, w) => a + w, 0);
    ok('...of the length they were learned with', near(norm, 34.18363, 0.00002), norm.toFixed(6));
    ok('...and the sum', near(sum, -0.278, 0.00002), sum.toFixed(6));
    eq('the offset', G.B, -3.2129);
    eq('the cut: where Schogol placed it after the second sample (v3.72.4; 0.5 before)', G.CUT, 0.3);
    eq('eight kinds of asking, each a name and a pattern', G.FAMILIES.map((f) => [typeof f[0], f[1] instanceof RegExp, f.length]), Array(8).fill(['string', true, 2]));
    eq('...no name twice', G.FAMILIES.map((f) => f[0]).filter((n, i, all) => all.indexOf(n) !== i), []);
    ok('...and none says nothing', G.FAMILIES.every((f) => f[0].trim() === f[0] && f[0].length > 3));
    const FW = G.forWorker();
    eq('the worker gets plain data: nothing is lost on the way to it', JSON.parse(J(FW)), FW);
    eq('...the model, the cut, the offset and the weights as they are', [FW.MODEL, FW.CUT, FW.B, FW.W], [G.MODEL, G.CUT, G.B, G.W]);
    eq('...and every pattern as its source, under its name', FW.FAMILIES, G.FAMILIES.map((f) => [f[0], f[1].source]));
    eq('the tag\'s hover text', G.title(''), 'Reads like a GM ticket');
    eq('...with what the report asks for, where its wording says', G.title('a mission'), 'Reads like a GM ticket (a mission)');
    eq('...and nothing odd for no reason at all', [G.title(null), G.title(undefined)], ['Reads like a GM ticket', 'Reads like a GM ticket']);

    // ---- 2. the score ---------------------------------------------------------------------------------------------
    section('2. the score');
    // Five made-up vectors of length one, and what the weights as they were learned give for each.
    const probe = (k) => { const v = []; let n = 0; for (let j = 0; j < 384; j++) { v.push(Math.sin((k + 1) * (j + 1) * 0.37)); n += v[j] * v[j]; } n = Math.sqrt(n); return v.map((x) => x / n); };
    const WANT = [-4.900105, -2.698526, 0.323643, -4.021291, -2.325601];
    WANT.forEach((want, k) => { const got = SH.gmScore(probe(k), G); ok('made-up vector ' + (k + 1) + ' scores ' + want, near(got, want, 0.00001), String(got)); });
    ok('the same for a vector as the database holds it (32 bit)', near(SH.gmScore(new Float32Array(probe(2)), G), WANT[2], 0.0001), String(SH.gmScore(new Float32Array(probe(2)), G)));
    ok('...and for the worker\'s copy of the weights', SH.gmScore(probe(2), FW) === SH.gmScore(probe(2), G));
    eq('a vector of nothing scores the offset', SH.gmScore(new Array(384).fill(0), G), G.B);
    const T = { B: -1, W: [1, 2] };
    eq('the vector times the weights, plus the offset', [SH.gmScore([1.5, 0], T), SH.gmScore([0, 1], T), SH.gmScore([2, 3], T), SH.gmScore([-1, 0.25], T)], [0.5, 1, 7, -1.5]);
    // (told by ===: a score that is no number at all would print as null too)
    const nulls = (list) => list.every((x) => x === null);
    ok('no vector, no score', nulls([SH.gmScore(null, G), SH.gmScore(undefined, G)]));
    ok('a vector of another length (another model\'s) has none either: shorter', nulls([SH.gmScore(probe(0).slice(1), G), SH.gmScore([], G), SH.gmScore([1], T)]));
    ok('...or longer', nulls([SH.gmScore(probe(0).concat([0]), G), SH.gmScore([1, 2, 3], T)]), String(SH.gmScore([1, 2, 3], T)));
    ok('...nor has anything without weights to score it', nulls([SH.gmScore([1, 2], null), SH.gmScore([1, 2], {})]));

    // ---- 3. what the report asks for --------------------------------------------------------------------------------
    section('3. what the report asks for');
    const why = (t) => SH.gmReason(t, FW);
    const SAYS = [
        ['a reimbursement', ['please reimburse my ship', 'i would like a refund', 'some compensation would be nice', 'please give me my drones back', 'i want it back', 'can i get the skin back', 'please restore my character', 'kindly return our structure']],
        ['skill points', ['my skill points are gone', '500000 skillpoints', 'the 15k sp never came', 'i used a skill injector', 'two skill extractors']],
        ['PLEX, Omega or a payment', ['my plex is not there', 'i paid for omega', 'the subscription ended early', 'the payment went through', 'i purchased a pack', 'i was charged twice', 'a billing problem', 'my credit card', 'paid by paypal', 'the new eden store']],
        ['a lost ship', ['i lost my ship', 'destroyed my capsule', 'killed in my pod', 'i lost a freighter', 'my ship is gone', 'my ship just vanished', 'the ship has disappeared', 'i got killed by sleepers']],
        ['a mission', ['the mission will not complete', 'this quest is bugged', 'the epic arc stopped', 'my storyline is gone', 'the agent will not talk to me', 'the career path', 'three missions', 'two agents', 'the epic arcs']],
        ['missing items', ['the items in my hangar are missing', 'my cargo disappeared', 'the loot vanished', 'a blueprint is gone', 'my isk is lost', 'missing drones', 'the vanished container', 'i did not receive it', 'i didnt get anything', 'it never got here', 'never received', 'not recieved', 'the isk did not credit', 'i didn\'t receive the pack']],
        ['an account matter', ['my account was hacked', 'the account is locked', 'account recovery', 'i was banned', 'my 2fa is broken', 'the authenticator', 'a character transfer']],
        ['stuck', ['i am stuck', 'trapped in the station', 'i cant undock', 'i cannot warp', 'i can\'t log in', 'cant login', 'unable to move', 'i can\'t jump']]
    ];
    eq('the kinds are asked in this order', G.FAMILIES.map((f) => f[0]), SAYS.map((s) => s[0]));
    SAYS.forEach(([name, texts]) => {
        const wrong = texts.filter((t) => why(t) !== name).map((t) => t + ' = ' + J(why(t)));
        ok('"' + name + '" is told from its wording (' + texts.length + ' ways)', wrong.length === 0, wrong.join('; '));
    });
    eq('wording that asks for none of them names none', ['the overview flickers after a jump', 'the window is spelled wrong', '', 'trapping a lost soul'].map(why), ['', '', '', '']);
    eq('words that only start or end like one are not it', ['the display is in my esp', 'the questionable agentless spaceship', 'a complex problem', 'plexiglass', 'i do not get it'].map(why), ['', '', '', '', '']);
    eq('the first kind that matches is the one named', [why('i lost my ship in a mission, please reimburse it'), why('i lost my ship in a mission'), why('the mission reward is missing, the item never came'),
        why('my skill points from the omega pack'), why('i am stuck and my items are missing')], ['a reimbursement', 'a lost ship', 'a mission', 'skill points', 'missing items']);
    eq('capitals make no difference', [why('Please REIMBURSE my Ship'), why('My PLEX'), why('STUCK')], ['a reimbursement', 'PLEX, Omega or a payment', 'stuck']);
    eq('a report far apart in its wording is not put together', [why('i lost ' + 'x'.repeat(60) + ' ship'), why('my items ' + 'x'.repeat(60) + ' missing')], ['', '']);
    eq('...over a line break it still is', [why('i lost\nmy ship'), why('my items\nare missing')], ['a lost ship', 'missing items']);
    eq('no text is no text, not the word for it', [SH.gmReason(null, { FAMILIES: [['x', 'null']] }), SH.gmReason(undefined, { FAMILIES: [['x', 'undefined']] })], ['', '']);
    eq('no text, or no kinds to tell: none', [SH.gmReason(null, FW), SH.gmReason(undefined, FW), SH.gmReason('refund', null), SH.gmReason('refund', {}), SH.gmReason('refund', { FAMILIES: [] })], ['', '', '', '', '']);

    // ---- 4. the worker ----------------------------------------------------------------------------------------------
    section('4. the ranking worker');
    const body = S.fn(src, 'jitaWorkerBody');
    const CFG = { MODEL_VERSION: 'm1', GM: { MODEL: 'm1', CUT: 0.5, B: -1, W: [1, 2], FAMILIES: [['a refund', 'refund'], ['a mission', 'mission']] } };
    const rec = (key, vec, hay) => ({ key: key, vec: vec, hay: hay || key.toLowerCase() });
    const worker = (cfg, caches) => {
        const st = { built: 0 };
        const w = new Function('SH', 'cfg', 'build', 'var vecCache = null;\nasync function ensureIndexes() { await null; vecCache = build(); }\n' + S.block(body, body.indexOf('    async function gmMarks(payload) {')) + '\nreturn gmMarks;')(
            SH, cfg, () => { st.built++; return caches; });
        return { marks: w, st: st };
    };
    const EBR = [rec('EBR-1', [2, 0], 'ebr-1 please refund my ship'), rec('EBR-2', [1.5, 0], 'ebr-2 the mission and a refund'), rec('EBR-3', [1.25, 0], 'ebr-3 refund'), rec('EBR-4', [0, 1], 'ebr-4 the overview flickers'),
        rec('EBR-5', [3], 'ebr-5 refund'), rec('EBR-6', [9, 9], 'ebr-6 refund')];
    const caches = { ebr: EBR, defects: [rec('EDR-1', [9, 9], 'edr-1 refund')] };
    let w = worker(CFG, caches);
    eq('the reports at or above the cut are named, each with what it asks for', await w.marks({ keys: ['EBR-1', 'EBR-2', 'EBR-3', 'EBR-4', 'EBR-5'] }),
        { results: { 'EBR-1': 'a refund', 'EBR-2': 'a refund', 'EBR-4': '' } });
    eq('...the indexes built first, once', w.st.built, 1);
    eq('one right at the cut is named', Object.keys((await w.marks({ keys: ['EBR-2'] })).results), ['EBR-2']);
    eq('one below it is not', (await w.marks({ keys: ['EBR-3'] })).results, {});
    eq('one whose wording says nothing is named all the same, with no reason', (await w.marks({ keys: ['EBR-4'] })).results, { 'EBR-4': '' });
    eq('one whose vector is another model\'s is not', (await w.marks({ keys: ['EBR-5'] })).results, {});
    eq('...under no cut, however low', Object.keys((await worker(Object.assign({}, CFG, { GM: Object.assign({}, CFG.GM, { CUT: -5 }) }), caches).marks({ keys: ['EBR-3', 'EBR-5'] })).results), ['EBR-3']);
    eq('only what was asked about is answered', (await w.marks({ keys: ['EBR-1'] })).results, { 'EBR-1': 'a refund' });
    eq('a defect is never one, whatever it scores', (await w.marks({ keys: ['EDR-1'] })).results, {});
    eq('no keys: nothing', [(await w.marks({ keys: [] })).results, (await w.marks({})).results, (await w.marks()).results, (await w.marks(null)).results], [{}, {}, {}, {}]);
    eq('a key the worker does not hold: nothing', (await w.marks({ keys: ['EBR-99', 'toString'] })).results, {});
    w = worker({ MODEL_VERSION: 'm2', GM: CFG.GM }, caches);
    eq('weights of another model than the vectors: nothing is named', (await w.marks({ keys: ['EBR-1', 'EBR-6'] })).results, {});
    w = worker({ MODEL_VERSION: 'm1' }, caches);
    eq('no weights at all: nothing either', (await w.marks({ keys: ['EBR-1'] })).results, {});
    w = worker(Object.assign({}, CFG, { GM: Object.assign({}, CFG.GM, { CUT: 3 }) }), caches);
    eq('the cut is the one it was given', Object.keys((await w.marks({ keys: ['EBR-1', 'EBR-2', 'EBR-6'] })).results), ['EBR-6']);
    {
        // The real weights and the real cut: probe 3 scores 0.32 by them, just above the cut, and probe 1 far below it.
        const real = { MODEL_VERSION: G.MODEL, GM: FW };
        const v = worker(real, { ebr: [rec('EBR-7', new Float32Array(probe(2)), 'ebr-7 my quest is bugged'), rec('EBR-8', new Float32Array(probe(0)), 'ebr-8 my quest is bugged')], defects: [] });
        eq('with the real weights and cut: the report that scores above the cut, and what its wording asks for', (await v.marks({ keys: ['EBR-7', 'EBR-8'] })).results, { 'EBR-7': 'a mission' });
        const was = worker({ MODEL_VERSION: G.MODEL, GM: Object.assign({}, FW, { CUT: 0.5 }) }, { ebr: [rec('EBR-7', new Float32Array(probe(2)), 'ebr-7 my quest is bugged')], defects: [] });
        eq('...which the cut of before (0.5) left without a tag', (await was.marks({ keys: ['EBR-7'] })).results, {});
    }
    const onmsg = body.slice(body.indexOf('    self.onmessage = async function (e) {'));
    ok('the worker answers the request by its name', /else if \(type === 'gmMarks'\) \{ result = await gmMarks\(payload\); \}/.test(onmsg));
    ok('...and is handed the weights when it is made', /\bGM: JiTA\.gmtag\.forWorker\(\),/.test(S.member(src, 'JiTA.worker', '_src')));

    // ---- 5. the detail view ---------------------------------------------------------------------------------------
    section('5. the detail view');
    const mkEl = (tag) => ({ tagName: String(tag).toUpperCase(), className: '', textContent: '', title: '', children: [], attrs: {},
        appendChild(c) { this.children.push(c); return c; }, setAttribute(k, v) { this.attrs[k] = String(v); }, set innerHTML(v) { this._html = v; } });
    global.document = { createElement: mkEl };
    const D = (0, eval)(S.members(src, 'JiTA.dv', ['_gm', '_gmSeq', '_gmOf', '_gmAsk', '_sig', '_card', '_el']));
    JiTA.dv = D;
    D.ICON = { nobody: '<svg></svg>' };
    let usable = true, asked = [], answer = null, patched = 0;
    JiTA.worker = { usable: () => usable, call: (type, payload) => { asked.push([type, payload.keys.slice()]); return typeof answer === 'function' ? answer() : answer; } };
    D._patchList = () => { patched++; };
    const it = (key, o) => Object.assign({ key: key, summary: 'S ' + key }, o || {});
    const reset = (keys) => {
        D._gm = {}; D._gmSeq = 0; D._mounted = true; usable = true; asked = []; patched = 0; answer = Promise.resolve({ results: {} });
        D._issues = (keys || ['EBR-1', 'EBR-2', 'EBR-3']).map((k) => (typeof k === 'string' ? it(k) : k));
    };

    // -- what a card shows
    reset();
    eq('a report nobody named has no tag', D._gmOf(it('EBR-1')), null);
    D._gm = { 'EBR-1': 'a refund', 'EBR-2': '' };
    eq('one that was named has its reason', D._gmOf(it('EBR-1')), 'a refund');
    eq('...or a tag with nothing to add', D._gmOf(it('EBR-2')), '');
    eq('a closed report shows none, named or not', [D._gmOf(it('EBR-1', { done: true })), D._gmOf(it('EBR-2', { done: true }))], [null, null]);
    ok('a key that is a name every object has is no tag', D._gmOf(it('toString')) === null && D._gmOf(it('constructor')) === null);
    const meta = (o) => D._card(o).children[1].children;
    eq('the tag stands after the key and before the picture', meta(it('EBR-1', { icon: 'i.png' })).map((n) => n.className), ['jdv-ti', 'jdv-key', 'jdv-gm', 'jdv-av']);
    const tag = meta(it('EBR-1')).filter((n) => n.className === 'jdv-gm')[0], bare = meta(it('EBR-2')).filter((n) => n.className === 'jdv-gm')[0];
    eq('...it reads GM, a span', [tag.textContent, tag.tagName], ['GM', 'SPAN']);
    eq('...and says why on hover', [tag.title, bare.title], ['Reads like a GM ticket (a refund)', 'Reads like a GM ticket']);
    eq('a card with no tag is as it was', meta(it('EBR-3')).map((n) => n.className), ['jdv-key', 'jdv-av']);
    eq('...a closed one too', meta(it('EBR-1', { done: true })).map((n) => n.className), ['jdv-key', 'jdv-av']);
    const sig = (o) => D._sig(o);
    ok('a card is drawn again when its tag comes', sig(it('EBR-1')) !== sig(it('EBR-3', { key: 'EBR-3', summary: 'S EBR-1' })));
    D._gm = {};
    const none = sig(it('EBR-1'));
    D._gm = { 'EBR-1': '' };
    const plain = sig(it('EBR-1'));
    D._gm = { 'EBR-1': 'a refund' };
    const told = sig(it('EBR-1'));
    ok('...when it goes, and when its reason changes', none !== plain && plain !== told && none !== told, [none, plain, told].join(' / '));
    eq('...and left alone while it says the same', sig(it('EBR-1')), told);
    eq('the card carries what it shows, the tag with it', D._card(it('EBR-1'))._jdvSig, told);
    const css = S.member(src, 'JiTA.dv', '_injectCss');
    ok('the key takes only the room it needs, so the tag stands right beside it', /'\.jdv-key \{ flex: none; /.test(css));
    ok('...and the picture keeps to the right end', /'\.jdv-av \{ [^']*flex: none; display: inline-flex; margin-left: auto; \}'/.test(css));
    ok('the tag is small text coloured by the page\'s own colours, no picture', /'\.jdv-gm \{ flex: none; [^']*font-size: 10px; font-weight: 700;[^']*'\s*\+\s*\n\s*' color: var\(--ds-text-accent-purple, #5E4DB2\); background: var\(--ds-background-accent-purple-subtlest, #F3F0FF\); \}'/.test(css));

    // -- asking the worker
    reset(['EBR-1', 'EDR-5', it('EBR-2', { done: true }), 'EBR-3', it('EBR-4', { gone: true })]);
    answer = Promise.resolve({ results: { 'EBR-1': 'a refund', 'EBR-3': '' } });
    let r = await D._gmAsk();
    eq('the open bug reports of the list are asked about, in one go: no defect, no closed report', asked, [['gmMarks', ['EBR-1', 'EBR-3', 'EBR-4']]]);
    eq('what the worker names is kept', D._gm, { 'EBR-1': 'a refund', 'EBR-3': '' });
    eq('...and the list drawn again, once', [patched, r], [1, true]);
    r = await D._gmAsk();
    eq('the same answer again: nothing is drawn', [patched, r, asked.length], [1, false, 2]);
    answer = Promise.resolve({ results: { 'EBR-1': 'a mission', 'EBR-3': '' } });
    r = await D._gmAsk();
    eq('another reason: kept, and drawn', [D._gm, patched, r], [{ 'EBR-1': 'a mission', 'EBR-3': '' }, 2, true]);
    answer = Promise.resolve({ results: { 'EBR-3': '' } });
    r = await D._gmAsk();
    eq('a report the worker no longer names loses its tag', [D._gm, patched, r], [{ 'EBR-3': '' }, 3, true]);
    D._gm['EBR-77'] = 'a refund';
    answer = Promise.resolve({ results: { 'EBR-3': '', 'EBR-88': 'a refund' } });
    r = await D._gmAsk();
    eq('what was not asked about is left as it is, and nothing taken that was not asked for', [D._gm, patched, r], [{ 'EBR-3': '', 'EBR-77': 'a refund' }, 3, false]);
    answer = Promise.resolve({ results: { 'EBR-1': null, 'EBR-3': undefined, 'EBR-4': 7 } });
    await D._gmAsk();
    eq('a reason is text, whatever came', [D._gm['EBR-1'], D._gm['EBR-3'], D._gm['EBR-4'], D._gm['EBR-77'], Object.keys(D._gm).length], ['', '', '7', 'a refund', 4]);
    for (const odd of [null, undefined, {}, { results: null }]) {
        reset(); D._gm = { 'EBR-1': 'a refund' };
        answer = Promise.resolve(odd);
        r = await D._gmAsk();
        eq('an answer that names nothing (' + J(odd) + ') takes the tags asked about', [D._gm, patched, r], [{}, 1, true]);
    }

    // -- when nothing is asked
    reset(); D._mounted = false; D._gm = { 'EBR-1': 'a refund' };
    r = await D._gmAsk();
    eq('no list on screen: nothing is asked, nothing changes', [asked, D._gm, patched, r], [[], { 'EBR-1': 'a refund' }, 0, false]);
    reset(['EDR-1', 'EDR-2', it('EBR-9', { done: true })]);
    r = await D._gmAsk();
    eq('a list with no open bug report: nothing is asked', [asked, r], [[], false]);
    reset([]);
    eq('an empty list neither', [await D._gmAsk(), asked], [false, []]);
    reset(); usable = false; D._gm = { 'EBR-1': 'a refund' };
    r = await D._gmAsk();
    eq('no ranking worker to ask: nothing is asked, the tags that are there stay', [asked, D._gm, patched, r], [[], { 'EBR-1': 'a refund' }, 0, false]);

    // -- answers that come late, or never
    reset(); D._gm = { 'EBR-1': 'a refund' };
    answer = Promise.reject(new Error('unknown worker request: gmMarks'));
    r = await D._gmAsk();
    eq('a worker from before the tag (it knows no such request): no error, the tags stay', [D._gm, patched, r], [{ 'EBR-1': 'a refund' }, 0, false]);
    answer = () => { throw new Error('no worker'); };
    let threw = false;
    try { r = await D._gmAsk(); } catch (e) { threw = true; }
    eq('a call that throws outright is no error either', [threw, r, patched], [false, false, 0]);
    reset();
    const first = deferred(), second = deferred();
    answer = first.promise;
    const p1 = D._gmAsk();
    await flush();
    answer = second.promise;
    const p2 = D._gmAsk();
    await flush();
    second.resolve({ results: { 'EBR-2': 'a mission' } });
    eq('asked twice, the later answer counts', [await p2, D._gm, patched], [true, { 'EBR-2': 'a mission' }, 1]);
    first.resolve({ results: { 'EBR-1': 'a refund' } });
    eq('...and the earlier one, come late, changes nothing', [await p1, D._gm, patched], [false, { 'EBR-2': 'a mission' }, 1]);
    reset();
    const late = deferred();
    answer = late.promise;
    const p3 = D._gmAsk();
    await flush();
    D._mounted = false;
    late.resolve({ results: { 'EBR-1': 'a refund' } });
    eq('an answer for a list that is gone meanwhile changes nothing', [await p3, D._gm, patched], [false, {}, 0]);

    // -- where the list asks
    const dv = S.top(src, 'JiTA.dv');
    // (when: dv-check.js, by what happens - after a page of the list lands, after it was read again, back from memory)
    eq('the list asks at three places, no more', dv.split('D._gmAsk()').length - 1, 3);

    console.log('\n' + (fail ? 'RED' : 'GREEN') + '  gmtag-check  ' + pass + ' passed, ' + fail + ' failed');
    process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('FAIL  harness crashed: ' + (e && e.stack || e)); process.exit(1); });
