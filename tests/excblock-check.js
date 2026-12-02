// excblock-check.js - an exception block ends at the first line logged under another facility or type (v3.60.2, from the
// Jira mirror's signature-hunt handover). An exception the server sent back often has no EXCEPTION END line in the client's
// log, and its block ran on to the next one, taking what other facilities logged meanwhile as more of its frames: the same
// exception made a signature per report, and matched its defect in few (EDR-7599). Evals the real logBlocks (jitaShared),
// the worker's copy of it, and the log parser's marks (JiTA.logsig.applyToTable), which must group the rows alike.
'use strict';
const S = require('./source');
const src = S.load();

let fail = 0;
const ok = (n, c, x) => { process.stdout.write((c ? '  PASS  ' : '  FAIL  ') + n + (c ? '' : '  -> ' + (x || '')) + '\n'); if (!c) fail++; };
const J = (x) => JSON.stringify(x);
const SH = S.shared(src);

// ---- logs as the client writes them ----
const col = (t, fac, type) => t + '\t' + fac + '\t' + type + '\t';
const B = '/build/eve/release/V24.02/';
const FRAMES = [B + 'packages/bluepy/__init__.py(54) CallWrapper', B + 'eve/client/script/ui/inventory/invWindow.py(812) _MoveItems',
    B + 'carbon/common/script/net/ExceptionMappingGPCS.py(86) CallDown', B + 'carbon/common/script/net/ExceptionMappingGPCS.py(63) _ProcessCall'];
const MSG = 'RuntimeError: zinventory.Items_UpdateLocationFlag (line 12) >> Update error (#)';
// An exception as the client logs it, line by line under its facility and type; `end` false: no END line, as for one the
// server sent back.
function exception(o) {
    const out = ['EXCEPTION #' + o.n + ' logged at 04/12/2026 ' + o.time + ' : Unhandled exception', ' ', 'Formatted exception info: ' + (o.msg || MSG), ' ',
        'Common path prefix = ', ' ', 'Caught at:'].concat(o.frames || FRAMES);
    if (o.end) { out.push(' ', 'EXCEPTION END'); }
    return out.map((l) => col(o.time, o.fac || 'client::general', o.type || 'error') + l);
}
// What other facilities log right after it: the server's traceback, a memory notice, each naming frames of its own.
const AFTER = [col('10:00:00', 'svc::eveMachoNet', 'error') + 'Exception traceback, origin {server-1}', col('10:00:00', 'svc::eveMachoNet', 'error') + B + 'server/inventory/inv.py(410) MoveItem',
    col('10:00:00', 'svc::eveMachoNet', 'error') + B + 'server/db/zinventory.py(77) UpdateLocationFlag', col('10:00:01', 'blue::Memory', 'notice') + 'Python memory: 128532K'];
// A line with no columns inside it (the log parser draws it with no facility or type): it goes with the block.
const OPEN = exception({ n: 4, time: '10:00:00' }).slice(0, 7).concat([' '], exception({ n: 4, time: '10:00:00' }).slice(7));
const LOG = [col('09:59:59', 'client::general', 'notice') + 'Docked'].concat(OPEN, AFTER, exception({ n: 5, time: '10:00:05', msg: 'KeyError: 7', frames: [B + 'k/a.py(1) A', B + 'k/b.py(2) B'], end: true })).join('\n');
const clean = SH.fingerprint(exception({ n: 1, time: '09:00:00', end: true }).map((l) => l.split('\t').slice(3).join('\t')).join('\n'));

// ================= the blocks =================
const bl = SH.logBlocks(LOG), fp = bl.map(SH.fingerprint);
ok('an exception with no END line ends at the first line logged under another facility', bl.length === 2 && bl[0].split('\n').length === OPEN.length &&
    !/eveMachoNet|origin|inv\.py|Python memory/.test(bl[0]), bl[0].split('\n').slice(-2).join(' | '));
ok('...so its signature is the one it has with its END line, without the server\'s frames', fp[0].sig === clean.sig && fp[0].crashSig === clean.crashSig && !/inv\.py|zinventory\.py/.test(fp[0].sig), fp[0].sig);
ok('...and the next exception is a block of its own', fp[1].msg === 'KeyError: 7' && fp[1].sig === 'keyerror: 7|a.py:a>b.py:b', fp[1].sig);
const withEnd = exception({ n: 2, time: '11:00:00', end: true }).concat(AFTER).join('\n');
ok('an exception with its END line ends there, as before', SH.logBlocks(withEnd).length === 1 && SH.fingerprint(SH.logBlocks(withEnd)[0]).sig === clean.sig);
const typeChange = exception({ n: 3, time: '12:00:00' }).concat([col('12:00:00', 'client::general', 'notice') + B + 'x/y.py(1) Other']).join('\n');
ok('...one ends at a line under the same facility and another type too', SH.fingerprint(SH.logBlocks(typeChange)[0]).sig === clean.sig, SH.fingerprint(SH.logBlocks(typeChange)[0]).sig);
const ticks = exception({ n: 6, time: '13:00:00' }).map((l, i) => (i > 5 ? l.replace('13:00:00', '13:00:01') : l)).join('\n');
ok('...not at a line under its facility and type a second later: an exception is logged line by line', SH.fingerprint(SH.logBlocks(ticks)[0]).sig === clean.sig);
const loose = OPEN.slice(0, 7).concat([B + 'packages/bluepy/__init__.py(54) CallWrapper', '\t\t\t' + FRAMES[1], col('10:00:00', 'client::general', 'error') + FRAMES[2], col('10:00:00', 'client::general', 'error') + FRAMES[3]]).join('\n');
ok('...nor at a line with fewer than four columns, or with no facility and type: they go with the block', SH.fingerprint(SH.logBlocks(loose)[0]).sig === clean.sig, SH.fingerprint(SH.logBlocks(loose)[0]).sig);
const trace = ['STACKTRACE #1 logged at 04/12/2026 14:00:00 : Something', 'Traced at:', B + 'a/one.py(1) One', B + 'a/two.py(2) Two'].map((l) => col('14:00:00', 'client::general', 'warning') + l)
    .concat([col('14:00:01', 'client::general', 'warning') + B + 'a/three.py(3) Three']).join('\n');
ok('a stacktrace still ends at the first line under another time, facility or type', SH.fingerprint(SH.logBlocks(trace)[0]).sig === '[stacktrace] something|one.py:one>two.py:two', SH.fingerprint(SH.logBlocks(trace)[0]).sig);
const W = S.workerLogsig(src);
ok('the worker\'s copy groups every log alike', [LOG, withEnd, typeChange, ticks, loose, trace].every((t) => J(W.SH.logBlocks(t)) === J(SH.logBlocks(t))));

// ================= a defect quoting the clean block =================
const recs = [{ key: 'EDR-7599', project: 'EDR', status: 'Open', created: '2026-10-01T00:00:00.000+0000', description: 'Items stuck. ' + exception({ n: 1, time: '09:00:00', end: true }).map((l) => l.split('\t').slice(3).join('\t')).join('\n') }];
const idx = SH.buildIndex(recs), m = SH.matchText(idx, LOG);
ok('a report whose log has it with no END line matches the defect quoting it exactly', m['EDR-7599'] && m['EDR-7599'].loose === false && m['EDR-7599'].count === 1, J(m));

// ================= the log parser's marks =================
function El(tag) {
    const n = { tagName: tag, kids: [], attrs: {}, title: '', className: '', style: {}, parentNode: null };
    const has = (x) => n.className.split(' ').indexOf(x) >= 0;
    n.classList = { add: (...c) => { c.forEach((x) => { if (!has(x)) { n.className = (n.className + ' ' + x).trim(); } }); }, remove: (...c) => { n.className = n.className.split(' ').filter((x) => x && c.indexOf(x) < 0).join(' '); }, contains: has };
    n.getAttribute = (k) => (k in n.attrs ? n.attrs[k] : null);
    n.setAttribute = (k, v) => { n.attrs[k] = String(v); };
    n.removeAttribute = (k) => { delete n.attrs[k]; };
    n.insertBefore = (c, ref) => { const i = ref ? n.kids.indexOf(ref) : -1; n.kids.splice(i < 0 ? n.kids.length : i, 0, c); c.parentNode = n; return c; };
    n.removeChild = (c) => { n.kids = n.kids.filter((k) => k !== c); c.parentNode = null; return c; };
    Object.defineProperty(n, 'firstChild', { get: () => n.kids[0] || null });
    Object.defineProperty(n, 'lastElementChild', { get: () => { for (let i = n.kids.length - 1; i >= 0; i--) { if (n.kids[i].tagName) { return n.kids[i]; } } return null; } });
    Object.defineProperty(n, 'textContent', { get: () => n.kids.map((k) => (k.tagName ? k.textContent : k.text)).join(''), set: (v) => { n.kids = [{ text: String(v) }]; } });
    n.querySelectorAll = (sel) => { const out = []; (function walk(x) { x.kids.forEach((k) => { if (k.tagName === 'A' && sel === 'a.jita-sig-link') { out.push(k); } if (k.tagName) { walk(k); } }); })(n); return out; };
    return n;
}
// A rendered row: time, facility, type and message cells, as the log parser draws one (a short line: empty facility and type).
const rowOf = (l) => { const p = l.split('\t'), tr = El('TR'); const c = p.length >= 4 ? [p[0], p[1], p[2], p.slice(3).join('\t')] : (p.length > 1 ? [p[0], '', '', p.slice(1).join(' ')] : ['', '', '', l]);
    c.forEach((t) => { const td = El('TD'); td.kids.push({ text: t }); td.parentNode = tr; tr.kids.push(td); }); tr.cells = tr.kids; return tr; };
global.gmGet = (k, d) => d;
global.gmSet = () => {};
global.flagOn = () => true;
global.JITA_SH = SH;
global.JiTA = { util: {}, logsig: {}, hidden: { isHidden: () => false }, worker: { usable: () => false }, excnoise: { isIgnored: () => false }, db: { allDefects: () => Promise.resolve(recs) } };
require('./logstub')(JiTA);
const L = JiTA.logsig;
Object.assign(L, S.logsigShared(src));
Object.assign(L, eval(S.members(src, 'JiTA.logsig', ['ensure', 'applyToTable', '_msgKey'])));
L._index = null; L._dirty = true; L._building = null;
JiTA.profile = { _sigTip: () => '' };
const rows = LOG.split('\n').map(rowOf);
let found = null;
global.document = { getElementById: (id) => (id === 'tableContent' ? {} : null), querySelectorAll: (sel) => (sel === '#tableContent tbody tr' ? rows : []), createElement: (t) => El(String(t).toUpperCase()) };
L.renderPanel = (f) => { found = f; };
(async () => {
    const log0 = console.log;
    console.log = () => {};
    await L.applyToTable();
    console.log = log0;
    const head = rows.find((r) => /EXCEPTION #4/.test(r.lastElementChild.textContent));
    const links = (r) => r.querySelectorAll('a.jita-sig-link').map((a) => a.textContent).join();
    const at = rows.indexOf(head), firstAfter = rows[at + OPEN.length];
    ok('the log parser marks the exception with no END line as its defect, exactly', links(head) === '[EDR-7599]' && head.classList.contains('sig-hit') && found && found['EDR-7599'] && found['EDR-7599'].loose === false,
        links(head) + ' ' + J(Object.keys(found || {})) + ' ' + head.className);
    ok('...its block ending at the first row under another facility, as logBlocks ends it', /Exception traceback/.test(firstAfter.lastElementChild.textContent) &&
        rows.slice(at + 1, at + OPEN.length).every((r) => r.getAttribute('data-jita-sig') === '0') && firstAfter.getAttribute('data-jita-sig') === '0');

    console.log('\n' + (fail ? fail + ' FAILURE(S)' : 'exception block checks passed.'));
    process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(2); });
