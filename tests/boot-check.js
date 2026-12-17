// boot-check.js - the script loads on a bug report opened from a link or a reload (v3.40.1). When the breadcrumb is
// already on the page at load, waitForKeyElements runs checkIssueType -> addButtons on the spot, inside the script's
// own top-level code. Since v3.38.16 addButtons read jitaConvertBusy, which was declared further down and so still
// undefined then: the TypeError escaped the top level and nothing after it loaded (no JiTA, no panel, no pills).
// Runs the real file from its first line to that call in a fresh context - every function declared, every later
// var still undefined, exactly as in the browser - and checks the vendored waitForKeyElements on its own.
const fs = require('fs'), vm = require('vm');
const src = fs.readFileSync(process.env.JITA_SRC || require('path').join(__dirname, '..', 'JiTA.user.js'), 'utf8').replace(/\r\n/g, '\n');

let fail = 0;
const ok = (n, c, x) => { console.log((c ? '  PASS  ' : '  FAIL  ') + n + (c ? '' : '  -> ' + (x || ''))); if (!c) fail++; };

const CALL = '\nwaitForKeyElements (issueItem, checkIssueType);\n';
const at = src.indexOf(CALL);
if (at < 0 || src.indexOf(CALL, at + 1) >= 0) { throw new Error('could not find the first issue check exactly once'); }

// ---- the declaration order, said plainly ----
const decl = src.indexOf('\nvar jitaConvertBusy = {};\n');
ok('the Convert busy map is set up before the first call that can add the buttons', decl >= 0 && decl < at,
    'declared at ' + decl + ', first issue check at ' + at);

// ---- the real start-up, stopped right after the first issue check ----
// A small jQuery: every selector matches one element except an id (so each button is added), and the calls the
// start-up makes are recorded.
const STOP = '__BOOT_STOP__';
let seen = { errors: [], added: [], disabled: [], css: [] };
function $(sel) {
    const isId = typeof sel === 'string' && sel.charAt(0) === '#';
    const own = {
        length: isId ? 0 : 1,
        text: () => 'EBR-70152',
        attr: () => 'cls',
        data: () => undefined,
        each: (fn) => { fn.call({}); return proxy; },
        after: (b) => { seen.added.push(b); return proxy; },
        prop: (k, v) => { if (sel === '#convertToDefectButton' && k === 'disabled') { seen.disabled.push(v); } return proxy; }
    };
    const proxy = new Proxy(own, { get: (t, p) => (p in t ? t[p] : () => proxy) });
    return proxy;
}
$.trim = (s) => String(s == null ? '' : s).trim();
// A page element, as much of one as putting the buttons in asks for.
function El(tag) {
    const el = { tagName: String(tag).toUpperCase(), id: '', children: [], parentElement: null };
    Object.defineProperty(el, 'parentNode', { get: () => el.parentElement });
    Object.defineProperty(el, 'firstChild', { get: () => el.children[0] || null });
    el.appendChild = (c) => { el.children.push(c); c.parentElement = el; return c; };
    el.insertBefore = (c, ref) => { const i = ref ? el.children.indexOf(ref) : -1; el.children.splice(i < 0 ? el.children.length : i, 0, c); c.parentElement = el; return c; };
    el.removeChild = (c) => { el.children = el.children.filter((k) => k !== c); c.parentElement = null; return c; };
    el.contains = (c) => { for (let n = c; n; n = n.parentElement) { if (n === el) { return true; } } return false; };
    return el;
}
// The issue page as it was: the quick-add trigger is there. As it is now: a row holding the title's three icon buttons,
// the first of them a level down.
const OLD_PAGE = { querySelector: (sel) => (/quick-add-items-compact/.test(sel) ? El('button') : null), getElementById: () => null, createElement: El };
const newPage = () => {
    const row = El('div'), wrap = row.appendChild(El('div')), first = wrap.appendChild(El('button'));
    row.appendChild(El('div'));
    const last = row.appendChild(El('button'));
    El('div').appendChild(row);
    return { row: row, querySelector: (sel) => (/content-panel-quick-action/.test(sel) ? first : /work-item-agents-button/.test(sel) ? last : null),
        getElementById: (id) => row.children.filter((c) => c.id === id)[0] || null, createElement: El };
};
const store = {};
const boot = (document) => {
seen = { errors: [], added: [], disabled: [], css: [] };
const ctx = {
    $, document, location: { hostname: 'fenriscreations.atlassian.net', pathname: '/browse/EBR-70152' },
    GM_getValue: (k, d) => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : d),
    GM_setValue: (k, v) => { store[k] = v; },
    GM_addValueChangeListener: () => {}, GM_registerMenuCommand: () => {}, GM_addStyle: (css) => { seen.css.push(css); },
    setInterval: () => 1, clearInterval: () => {},
    console: { log: () => {}, warn: () => {}, error: function () { seen.errors.push([].slice.call(arguments).map(String).join(' ')); } }
};
let stopped = null;
// The whole file, so every function declared further down is hoisted as in the browser; the throw stops it there.
try { vm.runInNewContext(src.slice(0, at + CALL.length) + 'throw "' + STOP + '";\n' + src.slice(at + CALL.length), ctx, { filename: 'JiTA.user.js' }); }
catch (e) { stopped = e; }
return stopped;
};
let stopped = boot(OLD_PAGE);
ok('the start-up gets past the first issue check with the breadcrumb already on the page', stopped === STOP, String(stopped && (stopped.stack || stopped)));
ok('...without an error along the way', seen.errors.length === 0, seen.errors.join(' | '));
ok('the four buttons are added on the spot', seen.added.length === 4, seen.added.length + ' added');
ok('...and Convert to Defect is set from the busy map: enabled, as nothing converts yet', seen.disabled.length === 1 && seen.disabled[0] === false, JSON.stringify(seen.disabled));

// ---- the same start-up on the issue page as Jira draws it since December 2026 ----
// The buttons go into a holder of their own at the end of the title's row of icon buttons, styled by a rule that has to
// be declared by then as the busy map has: read while still undefined, the style added was the text "undefined".
const page = newPage();
stopped = boot(page);
const holder = page.row.children[page.row.children.length - 1];
ok('on the new issue page the start-up gets past the first issue check as well', stopped === STOP && seen.errors.length === 0, String(stopped && (stopped.stack || stopped)) + ' ' + seen.errors.join(' | '));
ok('...the four buttons in a holder at the end of the title\'s row, none put after a quick-add button that is not there',
    holder.id === 'jita-hbtns' && page.row.children.length === 4 && seen.added.length === 0 &&
    holder.children.map((b) => b.id).join() === 'closeButton,convertToDefectButton,GMButton,translateButton', holder.id + ': ' + holder.children.map((b) => b.id).join() + ' / ' + seen.added.length + ' after');
ok('...each a button of the holder\'s make, its label in a span', holder.children.every((b) => b.tagName === 'BUTTON' && b.className === 'jita-hbtn' && b.children.length === 1 && b.children[0].tagName === 'SPAN') &&
    holder.children.map((b) => b.children[0].textContent).join('|') === 'Close|Convert to Defect|Assign to GM|Translate', holder.children.map((b) => b.className + ':' + (b.children[0] || {}).textContent).join('|'));
const hcss = seen.css.filter((c) => /jita-hbtn|^undefined$/.test(String(c)));   // the start-up adds other styles too (the scrollbar's)
ok('...and their style is there to add: declared above the first issue check', hcss.length === 1 && /\.jita-hbtn \{/.test(hcss[0]) && /#jita-hbtns \{/.test(hcss[0]), JSON.stringify(seen.css.map((c) => String(c).slice(0, 60))));
ok('...Convert to Defect set from the busy map there too', seen.disabled.length === 1 && seen.disabled[0] === false, JSON.stringify(seen.disabled));

// ---- ...and on an issue page whose title row is not drawn yet: nothing to add them to, and nothing breaks ----
stopped = boot({ querySelector: () => null, getElementById: () => null, createElement: El });
ok('with neither the quick-add button nor the row of icon buttons there, the start-up goes on and adds nothing', stopped === STOP && seen.errors.length === 0 && seen.added.length === 0 && seen.disabled.length === 0,
    String(stopped && (stopped.stack || stopped)) + ' ' + seen.errors.join(' | ') + ' ' + seen.added.length);

// ---- waitForKeyElements: a callback that throws stays inside it ----
const ws = src.indexOf('function waitForKeyElements('), we = src.indexOf('\n}\n', ws);
if (ws < 0 || we < 0) { throw new Error('could not slice waitForKeyElements'); }
const logged = [], calls = [], els = [{ id: 'a', d: {} }, { id: 'b', d: {} }];
const wctx = {
    JITA_NO_JIRA_UI: false, setInterval: () => 1, clearInterval: () => {},
    console: { error: function () { logged.push([].slice.call(arguments).map(String).join(' ')); } },
    $: (x) => (typeof x === 'string'
        ? { length: els.length, each: (fn) => { els.forEach((el) => fn.call(el)); } }
        : { id: x.id, data: (k, v) => { if (v === undefined) { return x.d[k]; } x.d[k] = v; } })
};
vm.runInNewContext(src.slice(ws, we + 2), wctx);
const act = (j) => { calls.push(j.id); if (j.id === 'a') { throw new Error('boom'); } };
let escaped = null;
try { wctx.waitForKeyElements('.thing', act); } catch (e) { escaped = e; }
ok('a callback that throws does not escape waitForKeyElements', escaped === null, String(escaped));
ok('...the next element is still handled', calls.join() === 'a,b', calls.join());
ok('...the failure is logged, with the selector', logged.length === 1 && /\.thing/.test(logged[0]) && /boom/.test(logged[0]), logged.join(' | '));
ok('...and the failed element counts as handled, so it is not retried every poll', els[0].d.alreadyFound === true, JSON.stringify(els[0].d));
wctx.waitForKeyElements('.thing', act);
ok('a second pass leaves both elements alone', calls.join() === 'a,b' && logged.length === 1, calls.join() + ' / ' + logged.length);

console.log(fail ? '\nFAILURE: ' + fail + ' check(s) failed' : '\nall boot checks passed');
process.exit(fail ? 1 : 0);
