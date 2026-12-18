// zdsplit-check.js - Zendesk Support first, and the comments beside it (JiTA.zdsplit, v3.68.0). Evals the real module
// against a page of a few stubs and a clock moved by hand; what it draws, and where, is layout-check.js's ("Zendesk
// first", in a real browser).
//  - a bug report is put on Zendesk Support: once its views are drawn, not while that is under way, again when Jira went
//    back by itself, at most four times a visit and a second and a half apart; never a defect, never with the switch off
//  - a view the user picked is theirs for that visit: a trusted click or key on the Activity section's own controls, or
//    writing in the section; JiTA's own clicks, and clicks elsewhere, are not that
//  - picking the view leaves the reader where they were: the scrolling of every box around the views and the keyboard are
//    put back, three times within a quarter second, unless the reader scrolled, clicked or typed meanwhile
//  - Write a comment puts the keyboard into Jira's comment box: its line clicked once, its editor focused, for six seconds
//  - ...and once its editor is shut again, Zendesk Support is picked and the comments are read anew: at once for a comment
//    saved (Jira lists one of a higher number than any there was) or a click on Cancel, else 1.2 seconds later, with one
//    more reading 5 seconds on
//  - Reply on a listed comment: that comment's Reply button in Jira's list clicked once, the editor that comes of it
//    focused (not one that was open before), a comment Jira has not drawn said so
//  - both switches are off until their user turns them on
//  - the comments: what Jira is asked, what is kept and for how long, a read under way, a read that fails
const S = require('./source');
const src = S.load();

let fail = 0;
const ok = (n, c, x) => { console.log((c ? '  PASS  ' : '  FAIL  ') + n + (c ? '' : '  -> ' + (x || ''))); if (!c) fail++; };
const J = (x) => JSON.stringify(x);

// ---- a clock moved by hand ----
let now = 1000000, timers = [], seq = 0;
const hop = setImmediate;
const flush = () => new Promise((r) => hop(r));
Date.now = () => now;
global.setTimeout = (fn, ms) => { timers.push({ id: ++seq, at: now + (ms || 0), fn: fn }); return seq; };
async function advance(ms) {
    await flush();
    const end = now + ms;
    for (;;) {
        timers.sort((a, b) => a.at - b.at || a.id - b.id);
        const t = timers[0];
        if (!t || t.at > end) { break; }
        timers.shift(); now = t.at; t.fn();
        await flush();
    }
    now = end;
    await flush();
}

// ---- the page ----
const store = {};
global.gmGet = (k, d) => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : d);
global.gmSet = (k, v) => { store[k] = v; };
let key = 'EBR-1', shown = false, newPage = true, opener = null, active = null, ensures = [];
const BODY = { tagName: 'BODY', isConnected: true, focused: 0, focus() { BODY.focused++; } };
// An element: where it is (its ancestors, by the selectors that match them), how far it is scrolled, what it can do.
function El(inside, more) {
    const el = Object.assign({ tagName: 'DIV', scrollTop: 0, parentElement: null, isConnected: true, focused: [], blurred: 0, clicks: 0 }, more || {});
    el.closest = (sel) => ((inside || []).indexOf(sel) >= 0 ? el : null);
    el.focus = (o) => { el.focused.push(o || null); };
    el.blur = () => { el.blurred++; };
    el.click = () => { el.clicks++; };
    el.contains = (x) => x === el || (el.kids || []).indexOf(x) >= 0;
    return el;
}
const hears = { document: {}, window: {} }, unheard = [];
let commentsTab = null, compact = null, scrolled = [], line = null, editor = null;   // line, editor: Jira's comment box, shut and open
let listed = [];   // the numbers of the comments in Jira's own list (what its Comments view has drawn); { reply: n } for one marked as a reply is
let others = [], replyButtons = {}, askedFor = [];   // editors open besides the comment box; Jira's Reply buttons by comment; the comments a Reply button was looked for
const toasts = [];
global.jitaCurrentKey = () => key;
global.jitaZendeskShown = () => shown;
global.jitaNewIssuePage = () => newPage;
global.jitaEnsureZendeskTab = () => new Promise((resolve) => { ensures.push(resolve); });
global.SELECTORS = { ACTIVITY_APPS: 'APPS', ACTIVITY_COMPACT: 'COMPACT', ACTIVITY_PANEL: 'PANEL', ACTIVITY_REGION: 'REGION', ACTIVITY_COMMENTS: 'COMMENTS', COMMENT_LINE: 'LINE', COMMENT_EDITOR: 'EDITOR', COMMENT_ID: 'IDS', COMMENT_REPLY: 'REPLY', ANY_EDITOR: 'ANY' };
global.document = {
    body: BODY,
    get activeElement() { return active; },
    querySelector: (sel) => {
        const reply = /^\[data-testid="issue-comment-base\.ui\.comment\.custom-comment\.(.*)\.comment-actions"\] REPLY$/.exec(sel);
        if (reply) { askedFor.push(reply[1]); return replyButtons[reply[1]] || null; }
        return sel === 'APPS, COMPACT' ? opener : sel === 'COMMENTS' ? commentsTab : sel === 'COMPACT' ? compact : sel === 'LINE' ? line : sel === 'EDITOR' ? editor : null;
    },
    querySelectorAll: (sel) => {
        if (sel === 'ANY') { return (editor ? [editor] : []).concat(others); }   // every editor in the Activity section
        if (sel !== 'IDS') { throw new Error('the page was asked for every ' + sel); }
        return listed.map((n) => ({ getAttribute: (name) => (n && n.reply ? (name === 'data-comment-id' ? n.reply : null) : (name === 'data-pagination-comment-id' ? n : null)) }));
    },
    getElementById: () => null,   // no pane: drawing is the browser's
    addEventListener: (name, fn, capture) => { (hears.document[name] = hears.document[name] || []).push({ fn: fn, capture: capture }); }
};
global.window = {
    pageXOffset: 0, pageYOffset: 0,
    scrollTo: (x, y) => { scrolled.push([x, y]); window.pageXOffset = x; window.pageYOffset = y; },
    addEventListener: (name, fn, opts) => { (hears.window[name] = hears.window[name] || []).push({ fn: fn, opts: opts }); },
    removeEventListener: (name, fn) => { unheard.push(name); hears.window[name] = (hears.window[name] || []).filter((h) => h.fn !== fn); }
};
const caught = [], asked = [];
let answers = [];
global.$ = { ajax: (o) => {
    const r = { url: o.url, done(fn) { r.ok = fn; return r; }, fail(fn) { r.no = fn; return r; } };
    asked.push(o.url); answers.push(r);
    return r;
} };
global.JiTA = { HOST: 'https://jira.invalid', ui: { toast: (text) => { toasts.push(text); } }, util: { fmtDate: (iso) => 'on ' + String(iso).slice(0, 10) }, caught: (where) => { caught.push(where); } };
eval(S.top(src, 'JiTA.zdsplit'));
const Z = JiTA.zdsplit;
const fresh = () => { key = 'EBR-1'; shown = false; newPage = true; opener = El(); active = BODY; ensures = []; Z._for = ''; Z._tries = 0; Z._triedAt = 0; Z._chose = ''; Z._opening = false; Z._wrote = null; store.sdZdFirst = true; };   // the switch on, as its user turned it
const settle = async (v) => { ensures.forEach((r) => r(v)); await flush(); await flush(); };

(async () => {
    // ================= a bug report is put on Zendesk Support =================
    ok('both switches are off until turned on, each by itself', Z.firstOn() === false && Z.paneOn() === false && (store.sdZdFirst = true, Z.firstOn()) === true && Z.paneOn() === false &&
        (store.sdZdComments = true, Z.paneOn()) === true && (store.sdZdFirst = false, Z.firstOn()) === false && Z.paneOn() === true);
    delete store.sdZdComments; delete store.sdZdFirst;
    key = 'EBR-1'; opener = El(); active = BODY;
    Z.sync();
    ok('...so with its switch never touched, a bug report is left on the view Jira gives it', ensures.length === 0, ensures.length + ' picks');
    fresh();
    Z.sync();
    ok('a bug report whose views are drawn, on another view: Zendesk Support is picked', ensures.length === 1 && Z._opening === true, ensures.length + ' picks');
    ok('...and the user\'s own picks are listened for from then on, before Jira hears them', (hears.document.click || []).length === 1 && hears.document.click[0].capture === true &&
        (hears.document.keydown || []).length === 1 && hears.document.keydown[0].capture === true, J(Object.keys(hears.document)));
    Z.sync(); Z.sync();
    ok('...while that is under way, the page watcher\'s next looks pick nothing more, and listen no more', ensures.length === 1 && hears.document.click.length === 1, ensures.length + ' picks');
    shown = true;
    await settle(true);
    Z.sync();
    ok('...and once it is shown there is nothing to pick', ensures.length === 1 && Z._opening === false, ensures.length + ' picks');
    shown = false;   // Jira went back to Comments by itself (the issue drawn again)
    await advance(1000);
    Z.sync();
    ok('Jira gone back to another view by itself: not picked again within a second and a half of the last time', ensures.length === 1, ensures.length + ' picks');
    await advance(600);
    Z.sync();
    ok('...but after that it is', ensures.length === 2, ensures.length + ' picks');
    for (let i = 0; i < 6; i++) { await settle(false); await advance(1600); Z.sync(); }
    ok('...four times at most for one visit to a report', ensures.length === 4, ensures.length + ' picks');
    key = 'EBR-2';
    await settle(false);
    Z.sync();
    ok('another report starts anew', ensures.length === 5, ensures.length + ' picks');
    key = 'EBR-1';
    await settle(false);
    await advance(10);
    Z.sync();
    ok('...and so does the first one, come back to', ensures.length === 6, ensures.length + ' picks');
    const elsewhere = ['EDR-5', 'EO-9', ''].map((k) => { fresh(); key = k; Z.sync(); return ensures.length; });
    ok('a defect, or no issue at all, is left as it is', elsewhere.join() === '0,0,0', elsewhere.join());
    fresh();
    store.sdZdFirst = false;
    Z.sync();
    ok('with the switch off nothing is picked', ensures.length === 0);
    store.sdZdFirst = true;
    Z.sync();
    ok('...and turned on again it is, at the next look', ensures.length === 1);
    fresh();
    opener = null;
    Z.sync(); Z.sync(); Z.sync();
    ok('the new page\'s views not drawn yet: nothing is picked, and none of the four tries is spent', ensures.length === 0 && Z._tries === 0, ensures.length + ' picks, ' + Z._tries + ' tries');
    opener = El();
    Z.sync();
    ok('...drawn, it is picked', ensures.length === 1 && Z._tries === 1);
    fresh();
    newPage = false; opener = null;
    Z.sync();
    ok('the page as it was has no such dropdown to wait for: its tab is picked', ensures.length === 1);
    fresh();
    shown = true;
    Z.sync();
    ok('shown already, nothing is picked', ensures.length === 0);
    fresh();
    Z.sync();
    await advance(2000);   // a dropdown waited on for its item takes up to four seconds: longer than the gap between two tries
    Z.sync();
    ok('a pick under way is left to finish, however long it takes: no second one is started beside it', ensures.length === 1 && Z._opening === true, ensures.length + ' picks');
    await settle(false);

    // ================= a view the user picked =================
    const click = hears.document.click[0].fn, press = hears.document.keydown[0].fn;
    const VIEWS = Z.VIEWS;
    fresh();
    click({ isTrusted: true, target: El([VIEWS]) });
    Z.sync();
    ok('a click of the user\'s on the Activity section\'s views: the view is theirs, and nothing is picked', ensures.length === 0 && Z._chose === 'EBR-1', Z._chose);
    await advance(60000);
    Z.sync();
    ok('...for as long as that report is on screen', ensures.length === 0);
    key = 'EBR-2';
    Z.sync();
    ok('...the next report opens on Zendesk Support again', ensures.length === 1 && Z._chose === '');
    fresh();
    press({ isTrusted: true, target: El([VIEWS]) });
    Z.sync();
    ok('a key of theirs there counts as well', ensures.length === 0);
    fresh();
    click({ isTrusted: false, target: El([VIEWS]) });   // JiTA opening the dropdown and clicking its item
    click({ isTrusted: true, target: El([]) });         // the user, somewhere else on the page
    click({ isTrusted: true, target: null });
    click({ isTrusted: true, target: {} });             // the page itself: nothing to look up from
    Z.sync();
    ok('JiTA\'s own clicks there, and the user\'s clicks elsewhere, are no pick', ensures.length === 1 && Z._chose === '', Z._chose);
    fresh();
    active = El(['PANEL'], { tagName: 'DIV', isContentEditable: true });
    Z.sync();
    ok('someone writing a comment in the Activity section has picked their view', ensures.length === 0 && Z._chose === 'EBR-1', Z._chose);
    fresh();
    active = El(['PANEL'], { tagName: 'TEXTAREA' });
    Z.sync();
    ok('...in a plain text box there too', ensures.length === 0 && Z._chose === 'EBR-1');
    fresh();
    active = El([], { tagName: 'INPUT' });
    Z.sync();
    ok('...but typing elsewhere (a search, the title) is no pick', ensures.length === 1 && Z._chose === '');
    fresh();
    active = El(['PANEL'], { tagName: 'BUTTON' });
    Z.sync();
    ok('...nor is a button of the section that merely has the keyboard', ensures.length === 1);
    fresh();
    commentsTab = El();
    Z._write();
    Z.sync();
    ok('Write a comment clicks the Comments tab, and that is the user\'s pick', commentsTab.clicks === 1 && Z._chose === 'EBR-1' && ensures.length === 0, commentsTab.clicks + ' ' + Z._chose);
    commentsTab = null; compact = El();
    Z._write();
    ok('...in a narrow column, with no such tab, it opens the dropdown of views', compact.clicks === 1);
    compact = null;
    let threw = null;
    try { Z._write(); } catch (e) { threw = e; }
    ok('...and with neither it does nothing', threw === null, String(threw));

    // ---- ...and the keyboard goes into Jira's comment box ----
    fresh(); timers = [];
    commentsTab = El();
    Z._write();
    await advance(300);
    ok('Write a comment: while Jira draws its Comments view, the comment box is looked for', timers.length === 1 && commentsTab.clicks === 1, timers.length + ' timers');
    line = El();
    await advance(600);
    ok('...its Add a comment line is clicked, once, however long the editor takes to open', line.clicks === 1 && timers.length === 1, line.clicks + ' clicks');
    editor = El();
    await advance(200);
    ok('...and the editor that takes its place is given the keyboard, then left alone', editor.focused.length === 1 && line.clicks === 1 && timers.length === 0, editor.focused.length + ' times, ' + timers.length + ' timers');
    fresh(); timers = [];
    line = null; editor = El();
    const caret = El();
    editor.kids = [caret];
    active = caret;
    Z._write();
    await advance(200);
    ok('an editor Jira gave the keyboard itself is not given it again', editor.focused.length === 0 && timers.length === 0, editor.focused.length + ' times');
    fresh(); timers = [];
    line = null; editor = null;
    Z._write();
    await advance(200);
    key = 'EBR-2'; line = El();
    await advance(1000);
    ok('the report left meanwhile: the next report\'s comment box is not opened', line.clicks === 0 && timers.length === 0, line.clicks + ' clicks, ' + timers.length + ' timers');
    fresh(); timers = [];
    line = null; editor = null;
    Z._write();
    await advance(5900);
    ok('a comment box that is never drawn is looked for for six seconds', timers.length === 1, timers.length + ' timers');
    await advance(300);
    ok('...and no longer', timers.length === 0, timers.length + ' timers');
    line = null; editor = null; commentsTab = null;

    // ---- ...and back to Zendesk Support once the comment is saved ----
    // The report had comments 850 and 900 when they were read; the user presses Write a comment.
    const wrote = (had) => {
        fresh(); timers = [];
        line = null; editor = null; listed = [];
        delete Z._cache['EBR-1'];
        delete Z._busy['EBR-1'];
        if (had) { Z._cache['EBR-1'] = { at: now, total: had.length, list: had.map((n) => ({ id: String(n) })) }; }
        Z._write();
        timers = [];   // the comment box being looked for: checked above
        asked.length = 0;
    };
    wrote([900, 850]);
    ok('Write a comment remembers the report, and the highest number among the comments it had', J(Z._wrote) === J({ key: 'EBR-1', open: false, last: 900 }), J(Z._wrote));
    listed = ['850', '900']; editor = El();
    Z.sync(); Z.sync();
    ok('while the comment is written (the editor open) nothing is picked', ensures.length === 0 && !!Z._wrote && Z._wrote.open === true, ensures.length + ' picks');
    editor = null; listed = ['850', '900', '901'];
    Z.sync();
    ok('the editor shut again and a comment of a higher number in Jira\'s list: saved, so Zendesk Support is picked', ensures.length === 1 && Z._opening === true, ensures.length + ' picks');
    ok('...the view is the default one again, and the waiting is over', Z._chose === '' && Z._wrote === null, Z._chose + ' ' + J(Z._wrote));
    ok('...and what is kept of the comments counts as old, so they are asked for anew when they are drawn', Z._cache['EBR-1'].at === 0 && Z._cache['EBR-1'].list.length === 2, String(Z._cache['EBR-1'].at));
    Z.sync();
    ok('...once', ensures.length === 1, ensures.length + ' picks');
    await settle(true);
    wrote([900, 850]);
    listed = ['850', '900']; editor = El();
    Z.sync();
    editor = null;
    Z.sync();
    ok('an editor shut with no new comment in Jira\'s list: nothing is picked at once (its comment may still be on its way)', ensures.length === 0 && !!Z._wrote && Z._chose === 'EBR-1' && timers.length === 1, ensures.length + ' picks, ' + timers.length + ' timers');
    await advance(1100);
    Z.sync();
    ok('...nor a second later', ensures.length === 0, ensures.length + ' picks');
    await advance(150);
    ok('...but 1.2 seconds after it shut it was given up: Zendesk Support is picked, by a look of its own', ensures.length === 1 && Z._wrote === null && Z._chose === '' && Z._cache['EBR-1'].at === 0, ensures.length + ' picks');
    await settle(true);
    await advance(4800);
    ok('...the comments not asked for by that', asked.length === 0, J(asked));
    await advance(300);
    ok('...but once, five seconds on, in case the comment was on its way after all', asked.length === 1 && /\/issue\/EBR-1\/comment\?/.test(asked[0]) && timers.length === 0, J(asked));
    wrote([900, 850]);
    listed = ['850', '900']; editor = El();
    Z.sync();
    editor = null;
    Z.sync();
    await advance(1300);
    await settle(true);
    key = 'EBR-2'; shown = true;
    await advance(6000);
    ok('...and not once the report is left', asked.length === 0, J(asked));
    // a click on Cancel says so at once
    const cancel = (how) => Object.assign({ isTrusted: true, type: 'click', target: El(['button', 'PANEL'], { textContent: ' Cancel ' }) }, how);
    wrote([900, 850]);
    listed = ['850', '900']; editor = El();
    Z.sync();
    click(cancel());
    Z.sync();
    ok('a click on an editor\'s Cancel picks nothing while the editor is open (Jira may ask whether to throw the text away)', ensures.length === 0 && !!Z._wrote && Z._wrote.gaveUp === true, ensures.length + ' picks');
    editor = null;
    Z.sync();
    ok('...the editor shut after it: given up, and Zendesk Support is picked at once', ensures.length === 1 && Z._wrote === null && Z._chose === '', ensures.length + ' picks');
    await settle(true);
    Z._cache['EBR-1'].at = now;   // read anew as they were drawn beside Zendesk Support again
    await advance(5100);
    ok('...with the second reading as well, though the comments were read a moment ago: a comment on its way was not among them', asked.length === 1, J(asked));
    for (const [what, ev] of [['a click the page made up', cancel({ isTrusted: false })], ['a Cancel button outside the Activity section', cancel({ target: El(['button'], { textContent: 'Cancel' }) })],
        ['another button of the editor', cancel({ target: El(['button', 'PANEL'], { textContent: 'Save' }) })], ['a key pressed on it', cancel({ type: 'keydown' })], ['a click on no button', cancel({ target: El(['PANEL'], { textContent: 'Cancel' }) })]]) {
        wrote([900, 850]);
        listed = ['900']; editor = El();
        Z.sync();
        click(ev);
        editor = null;
        Z.sync();
        ok(what + ' is no Cancel of the user\'s: the moment is waited', ensures.length === 0 && !!Z._wrote && !Z._wrote.gaveUp, ensures.length + ' picks');
    }
    fresh(); timers = [];
    click(cancel());
    ok('...and with no comment waited for, a click on Cancel is nothing to JiTA', Z._wrote === null);
    // a comment slow on its way
    wrote([900, 850]);
    listed = ['900']; editor = El();
    Z.sync();
    editor = null; listed = ['900', 'temp-4', null, ''];
    Z.sync();
    ok('a comment still being sent has no number yet: not picked at once', ensures.length === 0 && !!Z._wrote, ensures.length + ' picks');
    await advance(600);
    listed = ['900', '931'];
    Z.sync();
    ok('...its number there within the moment: saved, and picked then', ensures.length === 1, ensures.length + ' picks');
    await settle(true);
    await advance(7000);
    ok('...with no second reading: the first has it', asked.length === 0 && timers.length === 0, J(asked) + ' ' + timers.length + ' timers');
    wrote([900, 850]);
    listed = ['900', 'temp-4']; editor = El();
    Z.sync();
    editor = null; listed = ['900', '940'];
    Z.sync();
    ok('an entry with no number listed while the editor was open does not spoil the count: the comment saved after it is picked at once', ensures.length === 1, ensures.length + ' picks');
    await settle(true);
    // opened again within the moment
    wrote([900, 850]);
    listed = ['900']; editor = El();
    Z.sync();
    editor = null;
    Z.sync();
    await advance(500);
    editor = El();
    Z.sync();
    await advance(1000);
    ok('an editor opened again within the moment is being written in: nothing is picked when the moment is over', ensures.length === 0 && !!Z._wrote, ensures.length + ' picks');
    editor = null;
    Z.sync();
    await advance(1100);
    ok('...shut again, the moment starts anew', ensures.length === 0, ensures.length + ' picks');
    await advance(150);
    ok('...and runs to its end', ensures.length === 1, ensures.length + ' picks');
    await settle(true);
    // the Comments view picked by hand
    wrote([900, 850]);
    click({ isTrusted: true, type: 'click', target: El([VIEWS], { textContent: ' Comments ' }) });
    ok('the Comments view picked by the user after Write a comment (a narrow column has them pick it from the dropdown) keeps the way back open', !!Z._wrote && Z._chose === 'EBR-1', J(Z._wrote));
    click({ isTrusted: true, type: 'click', target: El([VIEWS], { textContent: 'History' }) });
    ok('...any other view ends it', Z._wrote === null && Z._chose === 'EBR-1', J(Z._wrote));
    wrote([900, 850]);
    listed = ['850', '900']; editor = El();
    Z.sync();
    editor = null; listed = ['850', '900', '905'];
    Z.sync();
    ok('a comment saved is picked at once, as before', ensures.length === 1, ensures.length + ' picks');
    await settle(true);
    await advance(7000);
    ok('...with no second reading', asked.length === 0, J(asked));
    wrote([900, 850]);
    listed = ['850', '900']; editor = El();
    Z.sync();
    listed = ['850', '900', '910'];   // someone else's, while this user still writes
    Z.sync();
    ok('a comment someone else saved while the editor is open picks nothing', ensures.length === 0 && Z._wrote.last === 910, ensures.length + ' picks, last ' + (Z._wrote && Z._wrote.last));
    editor = null;
    Z.sync();
    ok('...and the user then giving theirs up is no comment saved: nothing at once', ensures.length === 0 && timers.length === 1, ensures.length + ' picks');
    wrote([900, 850]);
    listed = ['900']; editor = El();
    Z.sync();
    editor = null; listed = ['700', '850', '900'];
    Z.sync();
    ok('older comments Jira loads into its list later have lower numbers: no comment saved, nothing at once', ensures.length === 0 && timers.length === 1, ensures.length + ' picks');
    wrote([900, 850]);
    listed = ['100', '200']; editor = El();   // Jira's list shows the oldest first; the newest the report had are not drawn yet
    Z.sync();
    editor = null; listed = ['100', '200', '850', '900'];
    Z.sync();
    ok('...nor are the newest the report already had, drawn late: their numbers were known from the comments read', ensures.length === 0 && timers.length === 1, ensures.length + ' picks');
    wrote([900, 850]);
    listed = ['900', '950'];
    Z.sync();
    ok('a new comment in the list while the editor was never open is not the user\'s: nothing is picked, at once or later', ensures.length === 0 && timers.length === 0, ensures.length + ' picks');
    wrote([900, 850]);
    editor = El();
    Z.sync();
    click({ isTrusted: true, target: El([VIEWS]) });   // the user picks a view themselves
    editor = null; listed = ['950'];
    Z.sync();
    ok('a view the user picks meanwhile ends the waiting: theirs stays', ensures.length === 0 && Z._wrote === null && Z._chose === 'EBR-1', ensures.length + ' picks');
    wrote([900, 850]);
    editor = El();
    Z.sync();
    key = 'EBR-2'; shown = true;   // another report, already on Zendesk Support
    editor = null; listed = ['950'];
    Z.sync();
    ok('...and so does leaving the report: nothing is picked on the next one for it', ensures.length === 0 && Z._wrote === null, ensures.length + ' picks');
    wrote(null);
    ok('with no comments read for the report, the numbers in Jira\'s list while the editor is open are what there was', J(Z._wrote) === J({ key: 'EBR-1', open: false, last: 0 }), J(Z._wrote));
    listed = ['900']; editor = El();
    Z.sync();
    editor = null; listed = ['900', '901'];
    let broke = null;
    try { Z.sync(); } catch (e) { broke = e; }
    ok('...and a comment saved brings Zendesk Support back all the same', broke === null && ensures.length === 1, String(broke) + ' ' + ensures.length + ' picks');
    await settle(true);
    wrote([900, 850]);
    listed = ['900']; editor = El();
    Z.sync();
    Z._opening = true;   // a pick under way (the view being opened for another reason)
    editor = null; listed = ['900', '960'];
    Z.sync();
    ok('while a pick is under way no second one is started beside it', ensures.length === 0 && !!Z._wrote, ensures.length + ' picks');
    Z._opening = false;
    Z.sync();
    ok('...it comes after', ensures.length === 1, ensures.length + ' picks');
    await settle(true);
    wrote([900, 850]);
    listed = ['900']; editor = El();
    Z.sync();
    editor = null; listed = ['900', { reply: '905' }];
    Z.sync();
    ok('a reply saved counts as well: it has its number, though it is no entry of the list', ensures.length === 1, ensures.length + ' picks');
    await settle(true);
    wrote([900, 850]);
    shown = true;   // the view not switched yet: Zendesk Support's own composer is the one editor in the section
    others = [El()];
    Z.sync();
    shown = false; others = []; listed = ['900', '950'];
    Z.sync();
    ok('Zendesk Support\'s own composer, on the page a moment longer, is no editor of Jira\'s views: nobody has written yet', ensures.length === 0 && Z._wrote.open === false, ensures.length + ' picks, open ' + (Z._wrote && Z._wrote.open));
    line = null; editor = null; listed = []; others = []; timers = [];

    // ---- Reply on a listed comment ----
    const replying = (id) => { fresh(); timers = []; line = null; editor = null; others = []; replyButtons = {}; askedFor = []; toasts.length = 0; commentsTab = El(); Z._reply(id); };
    replying('9002');
    ok('Reply takes the way Write a comment takes: Jira\'s Comments tab clicked, the view the user\'s, the way back kept open', commentsTab.clicks === 1 && Z._chose === 'EBR-1' && !!Z._wrote && Z._wrote.key === 'EBR-1', commentsTab.clicks + ' ' + Z._chose);
    await advance(300);
    ok('...while Jira draws its list, that comment\'s Reply button is looked for, by the comment\'s number', timers.length === 1 && askedFor.length >= 2 && askedFor.every((x) => x === '9002'), J(askedFor));
    replyButtons['9002'] = El(); replyButtons['9003'] = El();
    await advance(450);
    ok('...clicked once, however long the reply box takes to open, and no other comment\'s', replyButtons['9002'].clicks === 1 && replyButtons['9003'].clicks === 0 && timers.length === 1, replyButtons['9002'].clicks + ' clicks');
    let box = El();
    others = [box];
    await advance(200);
    ok('...and the editor that comes of it is given the keyboard, then left alone', box.focused.length === 1 && replyButtons['9002'].clicks === 1 && timers.length === 0 && toasts.length === 0, box.focused.length + ' times, ' + timers.length + ' timers');
    replying('9002');
    editor = El();   // Jira's comment box at the foot, open with a draft
    replyButtons['9002'] = El();
    await advance(200);
    box = El();
    others = [box];
    await advance(200);
    ok('an editor open before the click (a draft in the comment box) is not taken for the reply box', replyButtons['9002'].clicks === 1 && box.focused.length === 1 && editor.focused.length === 0, box.focused.length + ' / ' + editor.focused.length);
    replying('9002');
    replyButtons['9002'] = El();
    await advance(200);
    box = El();
    const inBox = El();
    box.kids = [inBox];
    others = [box];
    active = inBox;
    await advance(200);
    ok('a reply box Jira gave the keyboard itself is not given it again', box.focused.length === 0 && timers.length === 0, box.focused.length + ' times');
    replying('9002');
    await advance(5900);
    ok('a comment Jira has not drawn is looked for for six seconds', timers.length === 1 && toasts.length === 0, timers.length + ' timers');
    await advance(300);
    ok('...then said so, once, for the user to reply there by hand', timers.length === 0 && toasts.length === 1 && /not drawn in Jira's Comments view/.test(toasts[0]), J(toasts));
    replying('9002');
    replyButtons['9002'] = El();
    await advance(6300);
    ok('a Reply button clicked whose box never came is not said to be missing', replyButtons['9002'].clicks === 1 && toasts.length === 0 && timers.length === 0, J(toasts));
    replying('9002');
    await advance(200);
    key = 'EBR-2'; shown = true;
    replyButtons['9002'] = El();
    await advance(6300);
    ok('the report left meanwhile: nothing is clicked on the next one, and nothing said', replyButtons['9002'].clicks === 0 && toasts.length === 0 && timers.length === 0, replyButtons['9002'].clicks + ' clicks');
    replying('9002"] *, [x="');
    await advance(6300);
    ok('a number that is none never reaches the page as a selector', askedFor.length === 0 && toasts.length === 1, J(askedFor));
    line = null; editor = null; listed = []; others = []; replyButtons = {}; timers = []; commentsTab = null;
    delete Z._cache['EBR-1'];   // put there by hand above, not by a read

    // ================= the reader is left where they were =================
    const trail = () => { const top = El(), mid = El(), low = El(); low.parentElement = mid; mid.parentElement = top; top.scrollTop = 5; mid.scrollTop = 120; return [low, mid, top]; };
    hears.window = {}; unheard.length = 0; scrolled = []; timers = [];
    let [low, mid, top] = trail();
    active = BODY;
    let back = Z._hold(low);
    ok('while the view is picked, what the reader does is listened for', ['wheel', 'touchmove', 'keydown', 'mousedown'].every((n) => (hears.window[n] || []).length === 1 && hears.window[n][0].opts.capture === true), J(Object.keys(hears.window)));
    mid.scrollTop = 900; top.scrollTop = 40; window.pageYOffset = 300;   // the browser scrolled the dropdown's button into view
    back();
    ok('the scrolling of every box around the views is put back, and the window\'s', mid.scrollTop === 120 && top.scrollTop === 5 && low.scrollTop === 0 && J(scrolled) === '[[0,0]]', mid.scrollTop + ' ' + top.scrollTop + ' ' + J(scrolled));
    mid.scrollTop = 700;
    await advance(1);
    ok('...again a moment later', mid.scrollTop === 120, String(mid.scrollTop));
    mid.scrollTop = 650;
    await advance(200);
    ok('...not on and on', mid.scrollTop === 650, String(mid.scrollTop));
    await advance(60);
    ok('...but once more a quarter second on, and then the listening ends', mid.scrollTop === 120 && unheard.slice().sort().join() === 'keydown,mousedown,touchmove,wheel' && timers.length === 0, mid.scrollTop + ' ' + unheard.join());
    for (const [what, e, theirs] of [['a turn of the wheel', { isTrusted: true }, true], ['an event the page made up', { isTrusted: false }, false]]) {
        hears.window = {}; unheard.length = 0; scrolled = []; timers = []; window.pageYOffset = 0;
        [low, mid, top] = trail();
        back = Z._hold(low);
        hears.window.wheel[0].fn(e);
        mid.scrollTop = 900;
        back();
        await advance(300);
        ok(theirs ? what + ' meanwhile: the scrolling is the reader\'s, and stays' : what + ' is not the reader: the scrolling is put back', mid.scrollTop === (theirs ? 900 : 120), String(mid.scrollTop));
    }
    timers = [];
    back = Z._hold(null);
    threw = null;
    try { back(); await advance(300); } catch (e) { threw = e; }
    ok('with no dropdown (the page as it was) there is nothing to put back, and nothing breaks', threw === null, String(threw));
    // the keyboard
    const control = El([Z.VIEWS]), input = El([], { tagName: 'INPUT' });
    active = control;
    Z._refocus(input);
    ok('the keyboard left on a control of the views goes back to what had it, without scrolling to it', J(input.focused) === '[{"preventScroll":true}]' && control.blurred === 0, J(input.focused));
    Z._refocus(BODY);
    ok('...and where nothing had it, the control lets go of it (the page\'s body, given the keyboard, takes it from nothing)', control.blurred === 1 && BODY.focused === 0, control.blurred + ' ' + BODY.focused);
    const gone = El([], { isConnected: false });
    Z._refocus(gone);
    ok('...as it does when what had it is no longer on the page', control.blurred === 2 && gone.focused.length === 0);
    active = El([]);
    Z._refocus(input);
    active = input;
    Z._refocus(input);
    ok('the keyboard anywhere else is left alone', input.focused.length === 1 && control.blurred === 2, input.focused.length + ' ' + control.blurred);
    active = BODY;
    timers = []; caught.length = 0;
    back = Z._hold(null);
    active = { tagName: 'X', closest: () => { throw new Error('boom'); } };   // what has the keyboard once the view is picked
    threw = null;
    try { back(); } catch (e) { threw = e; }
    ok('a keyboard that cannot be read is an error caught, not one thrown at the page watcher', threw === null && caught.join() === 'zdsplit._refocus', String(threw) + ' ' + caught.join());
    active = BODY; timers = [];

    // ================= the comments =================
    const said = [], drawn = [];
    Z._say = (k, text) => { said.push(k + ': ' + text); };
    Z._draw = (k) => { drawn.push(k); };
    const reset = () => { asked.length = 0; answers = []; said.length = 0; drawn.length = 0; };
    const comment = (id, more) => Object.assign({ id: String(id), author: { displayName: 'ISD ' + id }, created: '2026-12-17T10:15:00.000+0000', updated: '2026-12-17T10:15:00.000+0000', body: 'b' + id, renderedBody: '<p>r' + id + '</p>' }, more || {});
    reset();
    Z._read('EBR-7', false);
    ok('a report\'s comments are asked of Jira: the newest hundred, rendered', J(asked) === J(['https://jira.invalid/rest/api/2/issue/EBR-7/comment?expand=renderedBody&orderBy=-created&maxResults=100']), J(asked));
    ok('...saying so meanwhile', J(said) === J(['EBR-7: Reading the comments…']) && drawn.length === 0, J(said));
    Z._read('EBR-7', false); Z._read('EBR-7', true);
    ok('...and not asked again while that is under way, not even by the ↻ button', asked.length === 1);
    answers[0].ok({ total: 250, comments: [comment(3), comment(2, { updated: '2026-12-17T11:00:00.000+0000' }), comment(1, { author: null, renderedBody: null })] });
    const kept = Z._cache['EBR-7'];
    ok('the answer is kept and drawn: how many there are in all, and each comment', drawn.join() === 'EBR-7' && kept.total === 250 && kept.list.length === 3 && kept.at === now, J([drawn, kept && kept.total]));
    ok('...its number, who wrote it (Someone, for none), when, whether it was edited, its rendering, and its plain text for want of one', J(kept.list[0]) === J({ id: '3', who: 'ISD 3', at: '2026-12-17T10:15:00.000+0000', edited: false, html: '<p>r3</p>', text: 'b3' }) &&
        kept.list[1].edited === true && kept.list[2].who === 'Someone' && kept.list[2].html === '' && kept.list[2].text === 'b1', J(kept.list));
    ok('...a count Jira did not give is the number that came', (reset(), Z._read('EBR-8', false), answers[0].ok({ comments: [comment(1), comment(2)] }), Z._cache['EBR-8'].total) === 2 &&
        (reset(), Z._read('EBR-9', false), answers[0].ok(null), Z._cache['EBR-9'].list.length) === 0);
    reset();
    await advance(14000);
    Z._read('EBR-7', false);
    ok('read a moment ago, they are drawn again without asking', asked.length === 0 && drawn.join() === 'EBR-7' && said.length === 0, asked.length + ' ' + drawn.join());
    Z._read('EBR-7', true);
    ok('...unless the ↻ button asks', asked.length === 1 && drawn.join() === 'EBR-7,EBR-7');
    answers[0].no({ status: 503 });
    ok('a read that fails leaves what was read before, and says nothing over it', Z._cache['EBR-7'].list.length === 3 && said.length === 0, J(said));
    reset();
    await advance(1100);
    Z._read('EBR-7', false);
    ok('15 seconds after they were read they are asked for anew, what was read shown meanwhile', asked.length === 1 && drawn.join() === 'EBR-7' && said.length === 0, asked.length + ' ' + drawn.join());
    answers[0].ok({ total: 1, comments: [comment(9)] });
    ok('...and the new answer takes their place', Z._cache['EBR-7'].list.length === 1 && Z._cache['EBR-7'].at === now);
    reset();
    Z._read('EBR-10', false);
    answers[0].no({ status: 404 });
    ok('a first read that fails says so, with what Jira answered, and how to try again', said.length === 2 && /Could not read the comments \(Jira answered 404\)\. The ↻ button tries again\./.test(said[1]) && !Z._cache['EBR-10'], J(said));
    reset();
    Z._read('EBR-10', false);
    ok('...and the next look asks again', asked.length === 1);
    answers[0].no(null);
    ok('...a failure with no answer at all is said plainly', /Could not read the comments\. The/.test(said[said.length - 1]), said[said.length - 1]);
    reset();
    Z._read('A B/1', false);
    ok('the key goes into the address encoded', /\/issue\/A%20B%2F1\/comment\?/.test(asked[0]), asked[0]);
    answers[0].ok({ comments: [] });
    for (let i = 100; i < 125; i++) { reset(); Z._read('EBR-' + i, false); answers[0].ok({ comments: [comment(i)] }); }
    ok('the comments of the last twenty reports are remembered, the older ones let go', Object.keys(Z._cache).length === 20 && !Z._cache['EBR-7'] && !Z._cache['EBR-104'] && !!Z._cache['EBR-105'] && !!Z._cache['EBR-124'], Object.keys(Z._cache).length + ' kept');
    reset();
    await advance(20000);
    Z._read('EBR-105', false);
    answers[0].ok({ comments: [comment(1)] });
    reset(); Z._read('EBR-200', false); answers[0].ok({ comments: [] });
    ok('...one read again counts as new: it outlives the report read after it', !!Z._cache['EBR-105'] && !Z._cache['EBR-106'], Object.keys(Z._cache).slice(0, 3).join());
    const d = new Date('2026-12-17T10:15:00.000+0000'), p2 = (n) => (n < 10 ? '0' : '') + n;
    ok('a comment\'s time is its date and, in the reader\'s own time, the hour and minute', Z._when('2026-12-17T10:15:00.000+0000') === 'on 2026-12-17, ' + p2(d.getHours()) + ':' + p2(d.getMinutes()), Z._when('2026-12-17T10:15:00.000+0000'));
    ok('...and nothing for a date that is none', Z._when('') === '' && Z._when('soon') === '' && Z._when(null) === '');

    console.log(fail ? '\n' + fail + ' FAILURE(S)' : '\nZendesk first checks passed.');
    process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(2); });
