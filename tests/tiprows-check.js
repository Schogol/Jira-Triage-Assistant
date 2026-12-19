// tiprows-check.js - how the rows of every list show the hover card (JiTA.ui._tipFor, v3.71.0), the real members cut
// out of the script and run against a made-up page with a clock of its own:
//  - the card comes a moment after the pointer came to rest on a row, and goes a moment after the row was left;
//  - a click on a row pins its card, and what lets go of it (Esc, a click elsewhere, the same row, another row, the row
//    leaving the page, an action);
//  - a pinned card's buttons: one for each of its row's, pressing that one;
//  - the card itself when pinned (the key as a link, the x), and where it stands for a row of the Triage Assistant.
// tip-check.js covers where a card is placed; layout-check.js draws all of it in a real browser.
'use strict';
const S = require('./source');
const src = S.load();

let fail = 0, pass = 0;
const ok = (n, c, x) => { console.log((c ? '  PASS  ' : '  FAIL  ') + n + (c ? '' : '  -> ' + (x === undefined ? '' : x))); if (c) { pass++; } else { fail++; } };
const J = JSON.stringify;

// ---- a clock of its own ----
let now = 1000000, seq = 0, timers = [];
global.setTimeout = (fn, ms) => { timers.push({ id: ++seq, at: now + (ms || 0), fn: fn, every: 0 }); return seq; };
global.setInterval = (fn, ms) => { timers.push({ id: ++seq, at: now + ms, fn: fn, every: ms }); return seq; };
global.clearTimeout = global.clearInterval = (id) => { timers = timers.filter((t) => t.id !== id); };
function advance(ms) {
    const end = now + ms;
    for (;;) {
        timers.sort((a, b) => a.at - b.at || a.id - b.id);
        const t = timers[0];
        if (!t || t.at > end) { break; }
        now = t.at;
        if (t.every) { t.at = now + t.every; } else { timers.shift(); }
        t.fn();
    }
    now = end;
}
const flush = () => new Promise((r) => setImmediate(r));

// ---- a page of its own ----
const matchOne = (n, s) => {
    if (s[0] === '.') { return (' ' + n.className + ' ').indexOf(' ' + s.slice(1) + ' ') >= 0; }
    if (s[0] === '#') { return n.id === s.slice(1); }
    const m = /^\[([\w-]+)="([^"]*)"\]$/.exec(s);
    if (m) { return n.getAttribute(m[1]) === m[2]; }
    return n.tagName === s.toUpperCase();
};
class N {
    constructor(tag, cls, text) { this.tagName = String(tag).toUpperCase(); this.className = cls || ''; this.kids = []; this.parentNode = null; this.attrs = {}; this.handlers = {};
        this._text = text || ''; this.title = ''; this.hidden = false; this.disabled = false; this.gone = false; this.style = {}; this.clicks = 0; }
    get isConnected() { for (let x = this; x; x = x.parentNode) { if (x.gone) { return false; } } return true; }
    appendChild(c) { c.parentNode = this; this.kids.push(c); return c; }
    get textContent() { return this._text + this.kids.map((k) => k.textContent).join(''); }
    set textContent(v) { this._text = String(v); this.kids = []; }
    addEventListener(t, f, capture) { (this.handlers[t] = this.handlers[t] || []).push(f); this.captured = this.captured || {}; this.captured[t] = !!capture; }
    fire(t, more) {
        const ev = Object.assign({ type: t, target: this, button: 0, defaultPrevented: false, stopped: false,
            preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.stopped = true; }, stopImmediatePropagation() { this.stoppedNow = true; } }, more || {});
        for (let n = this; n && !ev.stopped; n = n.parentNode) { (n.handlers[t] || []).slice().forEach((f) => f.call(n, ev)); }
        return ev;
    }
    click() { this.clicks++; return this.fire('click'); }
    contains(o) { for (let x = o; x; x = x.parentNode) { if (x === this) { return true; } } return false; }
    matches(sel) { return sel.split(',').some((s) => matchOne(this, s.trim())); }
    closest(sel) { for (let x = this; x; x = x.parentNode) { if (x.matches(sel)) { return x; } } return null; }
    querySelectorAll(sel) { const out = []; const walk = (n) => n.kids.forEach((k) => { if (k.matches(sel)) { out.push(k); } walk(k); }); walk(this); return out; }
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; }
    setAttribute(k, v) { this.attrs[k] = String(v); }
}
const el = (tag, cls, text, kids) => { const n = new N(tag, cls, text); (kids || []).forEach((k) => n.appendChild(k)); return n; };
const body = el('body');
let tipEl = null, selection = null;
const winHandlers = {}, docHandlers = {};
global.window = { addEventListener(t, f, c) { (winHandlers[t] = winHandlers[t] || []).push({ f: f, capture: !!c }); }, getSelection: () => selection, innerWidth: 1600, innerHeight: 900 };
global.document = {
    body: body,
    createElement: (tag) => new N(tag),
    createTextNode: (t) => new N('#text', '', t),
    getElementById: (id) => (id === 'jita-sd-tip' ? tipEl : null),
    querySelector: (sel) => { const m = /^#jita-sd-tip \.([\w-]+)$/.exec(sel); return (m && tipEl) ? (tipEl.querySelectorAll('.' + m[1])[0] || null) : null; },
    addEventListener(t, f, c) { (docHandlers[t] = docHandlers[t] || []).push({ f: f, capture: !!c }); }
};
// jQuery, as far as the card needs it.
function wrap(nodes) {
    const w = { length: nodes.length, jquery: 'stub' };
    nodes.forEach((n, i) => { w[i] = n; });
    const each = (f) => { nodes.forEach(f); return w; };
    w.appendTo = (p) => each((n) => { (p.jquery ? p[0] : p).appendChild(n); });
    w.append = (c) => each((n) => { n.appendChild(c.jquery ? c[0] : c); });
    w.empty = () => each((n) => { n.textContent = ''; });
    w.text = (t) => each((n) => { n.textContent = t; });
    w.html = (h) => each((n) => { n.textContent = ''; n.html = h; });
    w.attr = (k, v) => each((n) => { if (k === 'title') { n.title = v; } else { n.setAttribute(k, v); } });
    w.on = (t, f) => each((n) => { n.addEventListener(t, f); });
    w.css = (k, v) => each((n) => { if (typeof k === 'string') { n.style[k] = v; } else { Object.assign(n.style, k); } });
    w.toggleClass = (c, on) => each((n) => { const has = n.matches('.' + c); if (on && !has) { n.className = (n.className + ' ' + c).trim(); } if (!on && has) { n.className = (' ' + n.className + ' ').replace(' ' + c + ' ', ' ').trim(); } });
    w.addClass = (c) => w.toggleClass(c, true);
    w.removeClass = (c) => w.toggleClass(c, false);
    w.find = (sel) => wrap(nodes.reduce((a, n) => a.concat(n.querySelectorAll(sel)), []));
    return w;
}
global.$ = (x) => {
    if (x && x.jquery) { return x; }
    if (x instanceof N) { return wrap([x]); }
    if (x === '#jita-sd-tip') { return wrap(tipEl && tipEl.isConnected ? [tipEl] : []); }
    const m = /^<(\w+)((?:\s+[\w-]+="[^"]*")*)\s*><\/\1>$/.exec(x);
    if (!m) { throw new Error('the $ of this check does not know ' + x); }
    const n = new N(m[1]);
    (m[2].match(/[\w-]+="[^"]*"/g) || []).forEach((a) => { const kv = /^([\w-]+)="([^"]*)"$/.exec(a); if (kv[1] === 'class') { n.className = kv[2]; } else if (kv[1] === 'id') { n.id = kv[2]; if (kv[2] === 'jita-sd-tip') { tipEl = n; } } else { n.setAttribute(kv[1], kv[2]); } });
    return wrap([n]);
};

// ---- the real members ----
const NAMES = ['_tipKey', '_showTip', '_tipHideTimer', '_hideTip', '_hideTipNow', 'TIP_SHOW_MS', 'TIP_HIDE_MS', 'TIP_WATCH_MS', 'TIP_OWN', 'TIP_ACTS', '_tipShowTimer', '_tipPinTimer', '_tipWant', '_tipPin',
    '_tipBound', '_tipFor', '_tipPinned', '_tipEnter', '_tipLeave', '_tipOpen', '_tipSelecting', '_tipClick', '_tipBind', '_tipOnKey', '_tipOnDown', '_tipWatch', '_tipActLabel', '_tipActs', '_tipHome'];
global.JiTA = { ui: {} };
const REAL = eval(S.members(src, 'JiTA.ui', NAMES));
const U = JiTA.ui;
let shown = [], placed = [], rendered = {};
function reset() {
    Object.keys(U).forEach((k) => { delete U[k]; });
    Object.assign(U, REAL, { injectCss() {}, _watchMedia() {}, _killMedia() {}, _tipMediaObs: null, _renderedCache: rendered,
        _getRendered: () => new Promise(() => {}), _positionTip: (t, a, b) => { placed.push({ row: a, beside: b || null }); } });
    // The card itself is drawn for real (below); here every card put up is noted, with whether it was pinned.
    U._showTip = (r, row, meta, box) => { shown.push({ key: r.key, row: row, meta: meta, box: box || null, pinned: U._tipPin === row }); tipEl = tipEl || body.appendChild(Object.assign(el('div'), { id: 'jita-sd-tip' })); tipEl.style.display = 'block'; U._tipKey = r.key; };
    timers = []; shown = []; placed = []; rendered = {}; U._renderedCache = rendered; selection = null;
    Object.keys(winHandlers).forEach((k) => { delete winHandlers[k]; }); Object.keys(docHandlers).forEach((k) => { delete docHandlers[k]; });
    body.kids = []; tipEl = null;
}
const up = () => !!tipEl && tipEl.style.display !== 'none';
// A row as the lists draw them: a key link, a summary, an Attach and a hide control.
function mkRow(key, get) {
    const link = el('a', '', key), sum = el('div', 'jita-sd-sum', 'A summary'), att = el('span', 'jita-sd-link', 'Attach'), hide = el('span', 'jita-sd-hide');
    att.title = 'Link this bug report as a duplicate of ' + key;
    hide.title = 'Hide ' + key + ' from suggestions for a while';
    const row = el('li', '', '', [el('div', 'jita-sd-top', '', [link, att, hide]), sum]);
    body.appendChild(row);
    row.gets = 0;
    U._tipFor(row, get || function () { row.gets++; return { r: { key: key, summary: 'S ' + key }, meta: 'Open', box: null }; });
    return Object.assign(row, { link: link, sum: sum, att: att, hide: hide });
}
const enter = (row) => row.fire('mouseenter'), leave = (row) => row.fire('mouseleave');
const keys = () => shown.map((s) => s.key + (s.pinned ? '*' : '')).join();

(async function main() {
    // ================= a moment before it comes, a moment before it goes =================
    console.log('1. the card comes after the pointer came to rest, and goes when the row is left');
    reset();
    const SHOW = U.TIP_SHOW_MS, HIDE = U.TIP_HIDE_MS;
    ok('the two waits are short ones', SHOW >= 100 && SHOW <= 250 && HIDE >= 50 && HIDE <= 250, SHOW + ' / ' + HIDE);
    ok('...and a pinned card looks at its row a few times a second', U.TIP_WATCH_MS >= 200 && U.TIP_WATCH_MS <= 1000, String(U.TIP_WATCH_MS));
    let a = mkRow('EDR-1'), b = mkRow('EDR-2'), c = mkRow('EDR-3');
    enter(a);
    ok('the pointer on a row: no card at once', shown.length === 0 && a.gets === 0);
    advance(SHOW - 1);
    ok('...nor just before TIP_SHOW_MS', shown.length === 0);
    advance(1);
    ok('...then the row\'s card, with what the row says it shows', shown.length === 1 && shown[0].key === 'EDR-1' && shown[0].row === a && shown[0].meta === 'Open' && shown[0].pinned === false, J(keys()));
    advance(5000);
    ok('...once, however long the pointer stays', shown.length === 1 && up());
    leave(a);
    advance(HIDE - 1);
    ok('the row left: the card stays a moment', up());
    advance(1);
    ok('...and goes after TIP_HIDE_MS', !up() && U._tipKey === null);

    reset(); a = mkRow('EDR-1');
    enter(a); advance(SHOW - 1); leave(a); advance(5000);
    ok('a row left before the wait is over shows nothing, and is not even asked', shown.length === 0 && a.gets === 0, keys());

    reset(); a = mkRow('EDR-1'); b = mkRow('EDR-2'); c = mkRow('EDR-3');
    enter(a); advance(50); leave(a); enter(b); advance(50); leave(b); enter(c);
    advance(SHOW - 1);
    ok('the pointer crossing rows shows none of their cards', shown.length === 0);
    advance(1);
    ok('...the one it comes to rest on shows its own, TIP_SHOW_MS after it got there', keys() === 'EDR-3', keys());

    reset(); a = mkRow('EDR-1'); b = mkRow('EDR-2');
    enter(a); advance(SHOW);
    leave(a); advance(HIDE - 20); enter(b);
    advance(SHOW - 1);
    ok('on to the next row: the card that is up stays until that row\'s replaces it', up() && keys() === 'EDR-1', keys() + ' ' + up());
    advance(1);
    ok('...which it then does, with no gap between', up() && keys() === 'EDR-1,EDR-2', keys());

    reset(); a = mkRow('EDR-1'); b = mkRow('EDR-2');
    enter(a); advance(SHOW);
    leave(a); advance(HIDE - 20); enter(b); advance(SHOW - 30); leave(b);
    advance(HIDE - 1);
    ok('the next row crossed too: the card goes TIP_HIDE_MS after that one was left', up() && keys() === 'EDR-1');
    advance(1);
    ok('...and no card came for it', !up() && keys() === 'EDR-1', keys());

    reset(); a = mkRow('EDR-1'); b = mkRow('EDR-2');
    enter(a); advance(50); enter(b);   // rows inside one another: the outer one is not left
    advance(SHOW);
    ok('a row entered while another\'s wait runs: only the last one is asked, and shown', keys() === 'EDR-2' && a.gets === 0 && b.gets === 1, keys() + ' ' + a.gets + '/' + b.gets);
    reset(); a = mkRow('EDR-1'); b = mkRow('EDR-2');
    enter(a); advance(50); enter(b); leave(a);
    advance(SHOW);
    ok('...and the other row left after that does not take its card back', keys() === 'EDR-2', keys());
    reset(); a = mkRow('EDR-1');
    enter(a); advance(SHOW); leave(a); advance(HIDE - 50); leave(a);
    ok('a row left twice starts one wait, not two', timers.length === 1, String(timers.length));
    advance(HIDE - 1);
    ok('...counted from the last', up());
    advance(1);
    ok('...after which the card goes', !up());
    reset(); a = mkRow('EDR-1'); b = mkRow('EDR-2', () => null);
    enter(a); advance(SHOW); leave(a); enter(b);
    advance(SHOW - 1);
    ok('on to a row with nothing to show: the card of the row before is still up', up());
    advance(1);
    ok('...and goes when that row would have shown its own', !up() && keys() === 'EDR-1', keys());
    reset();
    const aWin = el('div', 'jx-box'); a = mkRow('EDR-1', () => ({ r: { key: 'EBR-4' }, meta: 'Open', box: aWin }));
    enter(a); advance(SHOW);
    ok('a window the row names for its card is handed on', keys() === 'EBR-4' && shown[0].box === aWin, keys());

    // a row whose card needs a read first
    reset();
    let land = null, fail0 = null;
    const slow = () => new Promise((res, rej) => { land = res; fail0 = rej; });
    a = mkRow('EDR-1', slow); b = mkRow('EDR-2');
    enter(a); advance(SHOW);
    ok('a card that needs a read first is not up before the read is back', shown.length === 0 && typeof land === 'function');
    land({ r: { key: 'EDR-1', summary: 's' }, meta: 'Closed' });
    await flush();
    ok('...and is once it is', keys() === 'EDR-1' && shown[0].meta === 'Closed', keys());

    reset(); a = mkRow('EDR-1', slow); b = mkRow('EDR-2');
    enter(a); advance(SHOW); leave(a);
    land({ r: { key: 'EDR-1', summary: 's' }, meta: '' });
    await flush();
    advance(5000);
    ok('a read that comes back after the pointer left shows no card (it would stay on screen)', shown.length === 0, keys());

    reset(); a = mkRow('EDR-1', slow); b = mkRow('EDR-2');
    enter(a); advance(SHOW); leave(a); enter(b);
    const landA = land;
    advance(SHOW);
    landA({ r: { key: 'EDR-1', summary: 's' }, meta: '' });
    await flush();
    ok('...nor one that comes back when the pointer is on another row, whose own card is up', keys() === 'EDR-2', keys());

    reset(); a = mkRow('EDR-1', slow);
    enter(a); advance(SHOW);
    fail0(new Error('the database is shut'));
    await flush();
    ok('a read that fails shows no card', shown.length === 0);
    reset(); a = mkRow('EDR-1', () => { throw new Error('boom'); });
    let threw = false;
    try { enter(a); advance(SHOW); } catch (e) { threw = true; }
    ok('...nor does a row that cannot say what to show, and nothing is thrown', !threw && shown.length === 0);
    for (const none of [null, undefined, {}, { r: null }, { r: { summary: 'no key' } }]) {
        reset(); a = mkRow('EDR-1', () => none);
        enter(a); advance(SHOW);
        if (shown.length) { ok('nothing to show: no card', false, J(none)); }
    }
    ok('nothing to show (no answer, no issue, no key): no card', true);
    reset(); a = mkRow('EDR-1', slow);
    enter(a); advance(SHOW);
    a.gone = true;
    land({ r: { key: 'EDR-1', summary: 's' }, meta: '' });
    await flush();
    ok('a row that left the page while its read was out gets no card', shown.length === 0);

    reset(); a = mkRow('EDR-1');
    enter(a); advance(SHOW - 10);
    U._hideTip();
    ok('a card taken away (an action, a menu) leaves no wait running', timers.length === 0, String(timers.length));
    advance(5000);
    ok('...the one that was about to come does not, and its row is not asked', shown.length === 0 && a.gets === 0);
    reset(); a = mkRow('EDR-1');
    enter(a); advance(SHOW); leave(a);
    U._hideTip();
    ok('...nor the wait of a row just left', timers.length === 0 && !up(), String(timers.length));
    reset(); a = mkRow('EDR-1', slow);
    enter(a); advance(SHOW);
    U._hideTip();
    land({ r: { key: 'EDR-1', summary: 's' }, meta: '' });
    await flush();
    ok('...and a read that was out when it was taken away brings no card', shown.length === 0);
    reset();
    U._tipFor(null, () => ({})); U._tipFor({}, () => ({}));
    ok('no row, or a thing that is no element: nothing is wired and nothing thrown', true);
    reset();
    const viaJq = el('li'); body.appendChild(viaJq);
    U._tipFor(wrap([viaJq]), () => ({ r: { key: 'EDR-7' }, meta: '' }));
    enter(viaJq); advance(SHOW);
    ok('a row handed over as jQuery has it is wired the same', keys() === 'EDR-7' && shown[0].row === viaJq, keys());

    // ================= pinned by a click =================
    console.log('\n2. a click on a row pins its card');
    reset(); a = mkRow('EDR-1'); b = mkRow('EDR-2');
    a.sum.click();
    ok('a click on a row puts its card up at once, pinned', keys() === 'EDR-1*' && U._tipPin === a && up(), keys());
    enter(b); advance(SHOW * 4);
    ok('hovering another row changes nothing then', keys() === 'EDR-1*' && b.gets === 0, keys());
    leave(b); leave(a); advance(HIDE * 4);
    ok('...nor does leaving the rows: the card stays', up() && U._tipPin === a);
    a.sum.click();
    ok('a click on the same row again lets go', !up() && U._tipPin === null && keys() === 'EDR-1*');
    enter(b); advance(SHOW);
    ok('...and hovering shows cards again', keys() === 'EDR-1*,EDR-2', keys());

    reset(); a = mkRow('EDR-1'); b = mkRow('EDR-2');
    enter(a); advance(SHOW);
    a.click();
    ok('a click on the row whose card is up already pins that card', keys() === 'EDR-1,EDR-1*' && U._tipPin === a, keys());
    U._tipOnDown({ target: b.sum });   // the press of the click on the other row
    b.sum.click();
    ok('a click on another row pins that one instead', keys() === 'EDR-1,EDR-1*,EDR-2*' && U._tipPin === b && up(), keys());

    reset(); a = mkRow('EDR-1');
    enter(a); advance(SHOW - 10);
    a.click();
    advance(5000);
    ok('a click before the card had come: one card, pinned, its row asked once', keys() === 'EDR-1*' && a.gets === 1, keys() + ' ' + a.gets);
    leave(a); advance(5000);
    ok('...which stays', up());
    reset(); a = mkRow('EDR-1');
    enter(a); advance(SHOW); leave(a); advance(HIDE - 10);
    a.click();
    advance(HIDE * 3);
    ok('a click on a row just left, its card about to go: pinned, and it stays', up() && U._tipPin === a && keys() === 'EDR-1,EDR-1*', keys());

    // what in a row keeps its own click
    for (const [what, pick] of [['its key link', (r) => r.link], ['its Attach', (r) => r.att], ['its hide control', (r) => r.hide]]) {
        reset(); a = mkRow('EDR-1');
        pick(a).click();
        ok('a click on ' + what + ' pins nothing: that click is theirs', shown.length === 0 && U._tipPin === null);
    }
    reset(); a = mkRow('EDR-1');
    const inner = el('b', '', 'bold'); a.link.appendChild(inner);
    inner.click();
    ok('...nor one on something inside a link', U._tipPin === null);
    for (const tag of ['button', 'input', 'select', 'textarea', 'label', 'summary']) {
        reset(); a = mkRow('EDR-1');
        const ctl = el(tag); a.appendChild(ctl); ctl.click();
        if (U._tipPin) { ok('a click on a ' + tag + ' of the row pins nothing', false); }
    }
    ok('...nor on any button, input, select, text box, label or fold of the row', true);
    reset(); a = mkRow('EDR-1');
    const rb = el('span'); rb.setAttribute('role', 'button'); a.appendChild(rb); rb.click();
    const ce = el('div'); ce.setAttribute('contenteditable', 'true'); a.appendChild(ce); ce.click();
    ok('...nor on a thing that acts as a button, or one that is typed into', U._tipPin === null);
    reset();
    const rowA = el('a', 'jita-row', 'a row that is a link itself'); body.appendChild(rowA);
    U._tipFor(rowA, () => ({ r: { key: 'EDR-5' }, meta: '' }));
    rowA.click();
    ok('a row that is itself a link is still pinned by a click on it', keys() === 'EDR-5*', keys());
    reset();
    const lab = el('label'), rowIn = el('div', 'row'), plain = el('span', '', 'text'); rowIn.appendChild(plain); lab.appendChild(rowIn); body.appendChild(lab);
    U._tipFor(rowIn, () => ({ r: { key: 'EDR-6' }, meta: '' }));
    plain.click();
    ok('...and so is a row that only stands inside a label', keys() === 'EDR-6*', keys());
    reset(); a = mkRow('EDR-1');
    a.sum.fire('click', { button: 2 });
    ok('the right mouse button pins nothing', U._tipPin === null && shown.length === 0);
    a.sum.fire('click', { button: 1 });
    ok('...nor the middle one', U._tipPin === null && shown.length === 0);
    a.sum.fire('click', { defaultPrevented: true });
    ok('...nor a click something else has dealt with', U._tipPin === null);
    a.sum.fire('click', { button: undefined });
    ok('...a click that names no button does (control)', U._tipPin === a);
    reset(); a = mkRow('EDR-1');
    selection = { isCollapsed: false, toString: () => 'A summ' };
    a.sum.click();
    ok('a click that ends marking text of the row pins nothing', U._tipPin === null);
    selection = { isCollapsed: true, toString: () => '' };
    a.sum.click();
    ok('...with no text marked it does', U._tipPin === a);
    reset(); a = mkRow('EDR-1');
    selection = { isCollapsed: false, toString: () => '  \n ' };
    a.sum.click();
    ok('...and with only blanks marked too', U._tipPin === a);
    selection = null;

    // letting go
    console.log('\n3. what lets go of a pinned card');
    const key = (k) => ({ key: k, defaultPrevented: false, stopped: false, stoppedNow: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.stopped = true; }, stopImmediatePropagation() { this.stoppedNow = true; } });
    reset(); a = mkRow('EDR-1');
    a.click();
    let ev = key('Escape'); U._tipOnKey(ev);
    ok('Esc lets go', !up() && U._tipPin === null);
    ok('...and is kept from everything else (a JiTA window behind would close on it)', ev.defaultPrevented && ev.stopped && ev.stoppedNow);
    ev = key('Escape'); U._tipOnKey(ev);
    ok('with no card pinned, Esc is left alone', !ev.defaultPrevented && !ev.stopped && !ev.stoppedNow);
    a.click();
    ev = key('Enter'); U._tipOnKey(ev); ev = key('a'); U._tipOnKey(ev);
    ok('other keys let go of nothing and are left alone', up() && U._tipPin === a && !ev.defaultPrevented && !ev.stopped);
    const elsewhere = el('div'); body.appendChild(elsewhere);
    U._tipOnDown({ target: elsewhere });
    ok('a press anywhere else lets go', !up() && U._tipPin === null);
    a.click();
    const inCard = el('p'); tipEl.appendChild(inCard);
    U._tipOnDown({ target: inCard }); U._tipOnDown({ target: tipEl });
    ok('a press in the card does not (it is read, scrolled, its buttons pressed)', up() && U._tipPin === a);
    U._tipOnDown({ target: a.sum }); U._tipOnDown({ target: a.att }); U._tipOnDown({ target: a });
    ok('...nor one in its own row (whose click lets go by itself, and whose buttons act)', up() && U._tipPin === a);
    U._hideTip();
    ok('an action that takes the card away takes a pinned one too', !up() && U._tipPin === null);
    U._tipOnDown({ target: elsewhere });
    ok('with no card pinned, a press does nothing', !up());
    reset(); a = mkRow('EDR-1', slow);
    a.click();
    let pressThrew = false;
    try { U._tipOnDown({ target: elsewhere }); U._tipWatch(); } catch (e) { pressThrew = true; }
    ok('a press elsewhere while the pinned row\'s card is still being read (no card yet) lets go, and nothing is thrown', !pressThrew && U._tipPin === null);
    reset(); a = mkRow('EDR-1');
    a.click();
    let watchThrew = false;
    try { U._tipWatch(); U._tipActs(); } catch (e) { watchThrew = true; }
    ok('a pinned card with no place for buttons is looked at without harm', !watchThrew && U._tipPin === a);
    reset(); a = mkRow('EDR-1'); b = mkRow('EDR-2');
    a.click(); b.click(); a.click(); a.click(); b.click();
    ok('Esc is listened for on the window, a press on the document, both before anything else gets them, once however many cards were pinned',
        (winHandlers.keydown || []).length === 1 && winHandlers.keydown[0].capture === true && winHandlers.keydown[0].f === REAL._tipOnKey &&
        (docHandlers.mousedown || []).length === 1 && docHandlers.mousedown[0].capture === true && docHandlers.mousedown[0].f === REAL._tipOnDown,
        J([(winHandlers.keydown || []).length, (docHandlers.mousedown || []).length]));

    reset(); a = mkRow('EDR-1'); b = mkRow('EDR-2');
    a.click();
    a.gone = true;   // its list was drawn again
    enter(b);
    ok('a pinned row that left the page counts as let go: the next row hovered is served', !up() && U._tipPin === null);
    advance(SHOW);
    ok('...with its own card', keys() === 'EDR-1*,EDR-2', keys());
    reset(); a = mkRow('EDR-1');
    a.click();
    a.gone = true;
    U._tipOnDown({ target: a.sum });
    ok('...a press in the row that is gone lets go too', !up() && U._tipPin === null);
    reset(); a = mkRow('EDR-1');
    a.click();
    a.gone = true;
    ev = key('Escape'); U._tipOnKey(ev);
    ok('...and Esc then finds nothing to keep to itself', !ev.defaultPrevented && !up());

    // a pin that needs a read
    reset();
    a = mkRow('EDR-1', slow); b = mkRow('EDR-2');
    a.click();
    ok('a click on a row whose card needs a read: pinned at once, the card when the read is back', U._tipPin === a && shown.length === 0);
    enter(b); advance(SHOW * 3);
    ok('...other rows are not served meanwhile', shown.length === 0 && b.gets === 0);
    land({ r: { key: 'EDR-1', summary: 's' }, meta: '' });
    await flush();
    ok('...and the card comes pinned', keys() === 'EDR-1*', keys());
    reset();
    a = mkRow('EDR-1', slow); b = mkRow('EDR-2');
    a.click();
    land(null);
    await flush();
    ok('a pinned row with nothing to show is let go of, so the lists are not left dead', U._tipPin === null && shown.length === 0);
    enter(b); advance(SHOW);
    ok('...hovering works on', keys() === 'EDR-2', keys());
    reset();
    a = mkRow('EDR-1', slow);
    a.click();
    fail0(new Error('x'));
    await flush();
    ok('...the same when its read fails', U._tipPin === null);

    // ================= the buttons of a pinned card =================
    console.log('\n4. a pinned card carries its row\'s buttons');
    const drawPinned = (row) => {   // the real card needs its acts box: stand in for _showTip's part
        U._showTip = (r, anchor) => {
            shown.push({ key: r.key, row: anchor, pinned: U._tipPin === anchor });
            tipEl = body.appendChild(Object.assign(el('div'), { id: 'jita-sd-tip' }));
            tipEl.appendChild(el('span', 'jita-sd-tip-acts'));
            U._tipActs();
            if (!U._tipPinTimer) { U._tipPinTimer = setInterval(U._tipWatch, U.TIP_WATCH_MS); }
        };
        row.click();
        return tipEl.kids[0];
    };
    const labels = (box) => box.kids.map((k) => k.textContent + (k.disabled ? ' (off)' : '')).join('|');
    reset(); a = mkRow('EDR-1');
    const okBtn = el('button', '', 'Looks fine'); okBtn.title = 'Mark it as fine'; a.appendChild(okBtn);
    const hid = el('button', '', 'Hidden one'); hid.hidden = true; a.appendChild(hid);
    let box = drawPinned(a);
    ok('one button for each of the row\'s, saying the same; an icon says the first word of its hover text; a hidden one is left out',
        labels(box) === 'Attach|Hide|Looks fine', labels(box));
    ok('...each with the hover text of its own', box.kids[0].title === a.att.title && box.kids[1].title === a.hide.title && box.kids[2].title === 'Mark it as fine', box.kids.map((k) => k.title).join(' | '));
    ok('...and each a button of the card\'s own look', box.kids.every((k) => k.tagName === 'BUTTON' && k.className === 'jita-sd-tip-act' && k.type === 'button'));
    let attClicks = 0;
    a.att.addEventListener('click', (e) => { attClicks++; e.stopPropagation(); a.att.className = 'jita-sd-link jita-sd-linking'; a.att.textContent = '...'; });
    ev = box.kids[0].fire('click');
    ok('pressing the card\'s button presses the row\'s, once', attClicks === 1 && a.att.clicks === 1 && a.hide.clicks === 0 && okBtn.clicks === 0, attClicks + ' / ' + a.att.clicks);
    ok('...and the press goes no further (it would count as a press outside the row)', ev.defaultPrevented && ev.stopped);
    ok('...what the row\'s button says now is shown at once, and it is off while busy', labels(tipEl.kids[0]) === '... (off)|Hide|Looks fine', labels(tipEl.kids[0]));
    ok('the pinned card is still up after it', U._tipPin === a);
    const before = tipEl.kids[0].kids.slice();
    advance(U.TIP_WATCH_MS);
    ok('a look that finds the row\'s buttons unchanged draws nothing again', tipEl.kids[0].kids.every((k, i) => k === before[i]));
    a.att.className = 'jita-sd-link jita-sd-linked'; a.att.textContent = 'attached';
    advance(U.TIP_WATCH_MS - 1);
    ok('a button of the row that changed by itself is not followed before TIP_WATCH_MS', labels(tipEl.kids[0]) === '... (off)|Hide|Looks fine');
    advance(1);
    ok('...and is then: attached, and off', labels(tipEl.kids[0]) === 'attached (off)|Hide|Looks fine', labels(tipEl.kids[0]));
    a.att.className = 'jita-sd-link jita-sd-noattach'; a.att.textContent = 'linked'; a.att.title = 'EBR-1 is linked to EDR-1 already';
    advance(U.TIP_WATCH_MS);
    ok('...a refused one is off too, and says why on hover', labels(tipEl.kids[0]) === 'linked (off)|Hide|Looks fine' && tipEl.kids[0].kids[0].title === 'EBR-1 is linked to EDR-1 already', labels(tipEl.kids[0]));
    a.att.className = 'jita-sd-link'; a.att.textContent = 'Attach';
    advance(U.TIP_WATCH_MS);
    ok('...back to what it was, it is on again', labels(tipEl.kids[0]) === 'Attach|Hide|Looks fine', labels(tipEl.kids[0]));
    okBtn.disabled = true;
    advance(U.TIP_WATCH_MS);
    ok('...a button the row has switched off is off on the card', labels(tipEl.kids[0]) === 'Attach|Hide|Looks fine (off)', labels(tipEl.kids[0]));
    okBtn.disabled = false;
    advance(U.TIP_WATCH_MS);
    ok('...and on again when the row switches it on', labels(tipEl.kids[0]) === 'Attach|Hide|Looks fine', labels(tipEl.kids[0]));
    a.att.className = 'jita-sd-link jita-sd-linked';
    advance(U.TIP_WATCH_MS);
    ok('...a state that shows in the row\'s look only (same words) is followed too', labels(tipEl.kids[0]) === 'Attach (off)|Hide|Looks fine', labels(tipEl.kids[0]));
    a.att.className = 'jita-sd-link jita-sd-linkedish';
    advance(U.TIP_WATCH_MS);
    ok('...only those three states count as off, not a class that merely starts like one', labels(tipEl.kids[0]) === 'Attach|Hide|Looks fine', labels(tipEl.kids[0]));
    okBtn.textContent = 'Looks good';
    advance(U.TIP_WATCH_MS);
    ok('...new words alone are followed', labels(tipEl.kids[0]) === 'Attach|Hide|Looks good', labels(tipEl.kids[0]));
    okBtn.textContent = 'Looks fine'; advance(U.TIP_WATCH_MS);
    a.hide.title = 'Hide EDR-1 for a week';
    advance(U.TIP_WATCH_MS);
    ok('...and a new hover text alone', tipEl.kids[0].kids[1].title === 'Hide EDR-1 for a week' && labels(tipEl.kids[0]) === 'Attach|Hide|Looks fine', tipEl.kids[0].kids[1].title);
    a.hide.addEventListener('click', () => { U._hideTip(); });   // as the hide menu does when it opens
    tipEl.kids[0].kids[1].fire('click');
    ok('a button whose action takes the card away: the card is gone, and nothing is drawn into it', !U._tipPin && a.hide.clicks === 1);
    ok('...and it no longer looks every TIP_WATCH_MS', timers.filter((t) => t.every).length === 0, String(timers.length));

    reset(); a = mkRow('EDR-1');
    box = drawPinned(a);
    ok('while a card is pinned it looks every TIP_WATCH_MS', timers.filter((t) => t.every === U.TIP_WATCH_MS).length === 1);
    const oldAtt = a.att;
    a.kids[0].kids = a.kids[0].kids.filter((k) => k !== oldAtt); oldAtt.parentNode = null;   // the row drew its controls again
    box.kids[0].fire('click');
    ok('a card\'s button whose own is no longer in the row presses nothing', oldAtt.clicks === 0);
    advance(U.TIP_WATCH_MS);
    ok('...and the next look draws the row\'s buttons as they are now', labels(tipEl.kids[0]) === 'Hide', labels(tipEl.kids[0]));
    a.gone = true;
    advance(U.TIP_WATCH_MS);
    ok('a look that finds the row gone lets go of the card', U._tipPin === null && timers.filter((t) => t.every).length === 0);
    reset(); a = mkRow('EDR-1');
    box = drawPinned(a);
    a.gone = true;
    box.kids[0].fire('click');
    ok('...a button pressed on a card whose row is gone presses nothing, and the card goes', a.att.clicks === 0 && U._tipPin === null);

    reset();
    const nameless = el('li'); body.appendChild(nameless);
    const b1 = el('button'), b2 = el('button'), b3 = el('span');
    b2.setAttribute('aria-label', '  Remove   this row'); b2.title = 'Something else';
    b3.setAttribute('role', 'button'); b3.textContent = '  Two\n  words ';
    [b1, b2, b3].forEach((x) => nameless.appendChild(x));
    U._tipFor(nameless, () => ({ r: { key: 'EDR-8' }, meta: '' }));
    box = drawPinned(nameless);
    ok('a button with no words at all still gets one; a label for screen readers goes before the hover text; blanks are tidied', labels(box) === '?|Remove|Two words', labels(box));
    ok('...and a button without hover text gets none', box.kids[0].title === '' && box.kids[2].title === '');
    reset(); a = mkRow('EDR-1');
    enter(a); advance(SHOW);
    tipEl.appendChild(el('span', 'jita-sd-tip-acts'));
    U._tipActs(); U._tipWatch();
    ok('a card that is not pinned gets no buttons', tipEl.kids[0].kids.length === 0);

    // ================= the card itself =================
    console.log('\n5. the card, pinned and not, and where it stands');
    const real = (row, box0) => { U._showTip = REAL._showTip; U._showTip({ key: 'EBR-9', summary: 'one & two' }, row, 'Closed', box0); return tipEl; };
    const cls = (n, c) => n.matches('.' + c);
    reset(); a = mkRow('EDR-1');
    let tip = real(a);
    ok('a card that is not pinned: its heading is the key and the summary, as text', !cls(tip, 'jita-sd-tip-pinned') && tip.kids[0].matches('.jita-sd-tip-title') && tip.kids[0].textContent === 'EBR-9 - one & two' && tip.kids[0].kids.length === 0,
        tip.kids.map((k) => k.className).join());
    ok('...no bar of buttons, and it does not look every TIP_WATCH_MS', tip.querySelectorAll('.jita-sd-tip-bar').length === 0 && timers.filter((t) => t.every).length === 0);
    ok('...then the status line and the description', tip.kids[1].matches('.jita-sd-tip-meta') && tip.kids[1].textContent === 'Closed' && tip.kids[2].matches('.jita-sd-tip-desc'));
    reset(); a = mkRow('EDR-1');
    U._tipPin = a;
    tip = real(a);
    const bar = tip.kids[0], title = tip.kids[1];
    ok('a pinned card is marked as such', cls(tip, 'jita-sd-tip-pinned'));
    ok('...it starts with a bar: the row\'s buttons, then an x', bar.matches('.jita-sd-tip-bar') && bar.kids.length === 2 && bar.kids[0].matches('.jita-sd-tip-acts') && bar.kids[1].matches('.jita-sd-tip-x') &&
        bar.kids[0].kids.map((k) => k.textContent).join('|') === 'Attach|Hide', bar.kids.map((k) => k.className).join());
    ok('...the x says what it does', bar.kids[1].tagName === 'BUTTON' && bar.kids[1].textContent === String.fromCharCode(215) && /Esc/.test(bar.kids[1].title), bar.kids[1].title);
    const link = title.kids[0];
    ok('...its heading has the key as a link that opens the issue in a new tab, then the summary', title.matches('.jita-sd-tip-title') && link.tagName === 'A' && link.getAttribute('href') === '/browse/EBR-9' &&
        link.getAttribute('target') === '_blank' && link.getAttribute('rel') === 'noopener' && link.textContent === 'EBR-9' && link.title === 'Open EBR-9 in a new tab' && title.textContent === 'EBR-9 - one & two', title.textContent + ' / ' + link.title);
    ok('...and it looks at its row every TIP_WATCH_MS', timers.filter((t) => t.every === U.TIP_WATCH_MS).length === 1);
    U._showTip({ key: 'EBR-9', summary: 'one & two' }, a, 'Closed');
    ok('...drawn again, it still has one such look only', timers.filter((t) => t.every).length === 1);
    ev = tipEl.kids[0].kids[1].fire('click');
    ok('the x lets go, and its press goes no further', U._tipPin === null && tipEl.style.display === 'none' && !cls(tipEl, 'jita-sd-tip-pinned') && ev.defaultPrevented && ev.stopped);
    ok('...and the card no longer looks at its row', timers.filter((t) => t.every).length === 0);
    U._tipPin = a;
    U._showTip({ key: 'EBR-9', summary: 'one & two' }, a, 'Closed');
    ok('pinned once more, it looks again', timers.filter((t) => t.every === U.TIP_WATCH_MS).length === 1 && cls(tipEl, 'jita-sd-tip-pinned'));
    U._hideTipNow();
    U._showTip({ key: 'EBR-9', summary: 's' }, null, '');
    ok('a card with no row is not a pinned one, though none is pinned', !cls(tipEl, 'jita-sd-tip-pinned') && tipEl.querySelectorAll('.jita-sd-tip-bar').length === 0);
    reset(); a = mkRow('EDR-1'); b = mkRow('EDR-2');
    U._tipPin = b;
    tip = real(a);
    ok('a card drawn for another row than the pinned one is not drawn as pinned', !cls(tip, 'jita-sd-tip-pinned') && tip.querySelectorAll('.jita-sd-tip-bar').length === 0);
    reset(); a = mkRow('EDR-1');
    enter(a); advance(SHOW); leave(a);
    U._showTip = REAL._showTip; U._showTip({ key: 'EBR-9', summary: 's' }, a, '');
    advance(HIDE * 3);
    ok('a card put up takes over from the one that was about to go: it is not taken away with it', tipEl.style.display !== 'none' && U._tipKey === 'EBR-9');

    // where it stands
    const panel = (id) => { const p = el('div'); p.id = id; body.appendChild(p); const row = el('li'); p.appendChild(el('ul')).appendChild(row); return { p: p, row: row }; };
    reset();
    const docked = panel('jita-side-group'), floating = panel('jita-sd-panel'), other = el('li'); body.appendChild(other);
    ok('a row of the Triage Assistant, docked or floating, knows its panel; another row has none',
        U._tipHome(docked.row) === docked.p && U._tipHome(floating.row) === floating.p && U._tipHome(other) === null && U._tipHome(null) === null && U._tipHome({}) === null);
    placed = []; real(docked.row);
    ok('its card stands beside the whole panel, not beside the row', placed.length === 1 && placed[0].row === docked.row && placed[0].beside === docked.p, J(placed.map((p) => !!p.beside)));
    ok('...in its usual look, not the narrow one of the exception search', !cls(tipEl, 'jita-sd-tip-side'));
    reset();
    const d2 = panel('jita-side-group'), win = el('div', 'jx-box');
    placed = []; real(d2.row, win);
    ok('a window named for the card goes before the panel, and has the narrow look', placed[0].beside === win && cls(tipEl, 'jita-sd-tip-side'));
    reset(); a = mkRow('EDR-1');
    placed = []; real(a);
    ok('a row that is in neither stands as it always did', placed[0].beside === null && !cls(tipEl, 'jita-sd-tip-side'));
    reset(); rendered['EBR-9'] = '<p>cached</p>';
    const d3 = panel('jita-sd-panel');
    placed = []; real(d3.row);
    ok('...the panel goes along when the description was fetched before', placed.length === 1 && placed[0].beside === d3.p);
    reset();
    const d4 = panel('jita-sd-panel');
    let landHtml = null;
    U._getRendered = () => new Promise((r) => { landHtml = r; });
    placed = []; real(d4.row);
    landHtml('<p>later</p>');
    await flush();
    ok('...and when it arrives later, to that placing too', placed.length === 2 && placed.every((p) => p.beside === d4.p), J(placed.map((p) => !!p.beside)));

    // ================= the styles and the lists =================
    console.log('\n6. the styles, and every list that shows the card');
    const rule = (sel) => { const m = new RegExp(sel.replace(/[.#]/g, '\\$&') + ' \\{([^}]*)\\}').exec(src); return m ? m[1] : ''; };
    ok('the card takes no pointer, so it is never in the way of what lies under it', /pointer-events: none;/.test(rule('#jita-sd-tip')), rule('#jita-sd-tip'));
    ok('...a pinned one does, and shows it is pinned', /pointer-events: auto;/.test(rule('#jita-sd-tip.jita-sd-tip-pinned')) && /border-color:/.test(rule('#jita-sd-tip.jita-sd-tip-pinned')), rule('#jita-sd-tip.jita-sd-tip-pinned'));
    ok('...its bar stays in sight while a long description is scrolled', /position: sticky;/.test(rule('#jita-sd-tip .jita-sd-tip-bar')) && /background: #14181b;/.test(rule('#jita-sd-tip .jita-sd-tip-bar')), rule('#jita-sd-tip .jita-sd-tip-bar'));
    const calls = (src.match(/JiTA\.ui\._tipFor\((row|mainEl|\$li|\$row), function \(\) \{/g) || []).length;
    ok('every list wires its rows through it: the cards, the log rows (three lists), duplicate finder, trending, exception search, Lead duties', calls === 8 && src.split('JiTA.ui._tipFor(').length - 1 === 8, calls + ' of ' + (src.split('JiTA.ui._tipFor(').length - 1));
    ok('...and none shows or takes the card away on its own any more', !/\.on\('mouseenter', function \(\) \{[^\n]*_showTip/.test(src) && !/addEventListener\('mouseenter', function \(\) \{[^\n]*_showDefectTip/.test(src) &&
        !/on\('mouseleave', function \(\) \{[^\n]*_hideTip/.test(src) && src.indexOf('_hoverKey') < 0);
    // The log rows read their defect from the local database.
    const reads = {};
    let readCount = 0;
    JiTA.db = { getDefect: (k) => { readCount++; return reads[k] === 'fail' ? Promise.reject(new Error('x')) : Promise.resolve(reads[k] || null); } };
    JiTA.logsig = eval(S.members(src, 'JiTA.logsig', ['_defCache', '_defectTip']));
    reads['EDR-1'] = { key: 'EDR-1', summary: 'Sum', description: 'Desc', status: 'Open', resolution: 'Fixed' };
    const first = JiTA.logsig._defectTip('EDR-1');
    ok('a log row asks the database for its defect', typeof first.then === 'function');
    const got1 = await first;
    ok('...and shows its key, summary, description, and status with resolution', got1.r.key === 'EDR-1' && got1.r.summary === 'Sum' && got1.r.description === 'Desc' && got1.meta === 'Open · Fixed', J(got1));
    const second = JiTA.logsig._defectTip('EDR-1');
    ok('...the second time at once, with no read', typeof second.then !== 'function' && second.r.key === 'EDR-1' && readCount === 1, String(readCount));
    reads['EDR-2'] = { key: 'EDR-2', summary: 'S', status: 'Open' };
    ok('...a status with no resolution stands alone', (await JiTA.logsig._defectTip('EDR-2')).meta === 'Open');
    reads['EDR-4'] = { key: 'EDR-4', summary: 'S', resolution: 'Done' };
    ok('...a resolution with no status too', (await JiTA.logsig._defectTip('EDR-4')).meta === 'Done');
    const unknown = await JiTA.logsig._defectTip('EDR-3');
    ok('a defect the database does not hold still gets a card, by its key', unknown.r.key === 'EDR-3' && unknown.meta === '', J(unknown));
    reads['EDR-5'] = 'fail';
    const failed = await JiTA.logsig._defectTip('EDR-5');
    ok('...and so does one whose read fails', failed.r.key === 'EDR-5', J(failed));
    readCount = 0;
    await JiTA.logsig._defectTip('EDR-5');
    ok('...which is read again the next time', readCount === 1);

    console.log('\n' + (fail ? fail + ' FAILURE(S)' : 'hover card row checks passed.') + (fail ? '' : '  (' + pass + ')'));
    process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(2); });
