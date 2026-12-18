// zdpanel-check.js - Assign to GM finds the Zendesk Support panel with the composer (v3.67.3). The composer is a view of
// the Activity section: a tab on the issue page as it was (in a "More" dropdown when the window is narrow); on the page
// Jira draws since December 2026 an item of the Activity row's Apps dropdown, or in a narrow column of the one dropdown
// of every view. v3.67.2 took the right column's group of the same name for it, which lists the linked tickets and has no
// composer: once that group was open its header read "Zendesk Support" alone, so Assign to GM clicked it (shutting it),
// counted the panel as found, and gave up 25 seconds later with "Could not load the Zendesk Support panel".
// Evals the real jitaClickZendeskTab, jitaEnsureZendeskTab and jitaZdTicketState against a page of a few elements and a
// clock moved by hand; layout-check.js runs the same code on the page's real markup in a browser.
//  - what counts as the view's tab or item, and what is clicked: not one selected or pressed, not the group's header
//  - the view shown already (named beside the heading, or on the narrow column's dropdown): nothing is clicked
//  - a dropdown is opened (not one open already), waited on for 4 seconds, and shut again when the item is not in it
//  - the ticket state: the composer, the "No linked tickets" message, or neither after 25 seconds
const S = require('./source');
const src = S.load();

let fail = 0;
const ok = (n, c, x) => { console.log((c ? '  PASS  ' : '  FAIL  ') + n + (c ? '' : '  -> ' + (x || ''))); if (!c) fail++; };
const J = (x) => JSON.stringify(x);

// ---- a clock moved by hand ----
let now = 0, timers = [], seq = 0;
const hop = setImmediate;
const flush = () => new Promise((r) => hop(r));
global.setTimeout = (fn, ms) => { timers.push({ id: ++seq, at: now + (ms || 0), fn: fn }); return seq; };
async function advance(ms) {   // runs each timer due within ms, in time order, letting promises settle first and after each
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

// ---- the page: what can be clicked, the Activity section's dropdowns, the name of the view shown, the composer ----
function El(text, attrs, groupHeader) {
    const el = { textContent: text, attrs: Object.assign({}, attrs), clicks: 0 };
    el.getAttribute = (k) => (k in el.attrs ? el.attrs[k] : null);
    el.querySelector = (sel) => (sel === 'GROUP_TITLE' && groupHeader ? {} : null);   // the header of a right-column group holds its title
    el.click = () => { el.clicks++; if (el.onclick) { el.onclick(); } };
    return el;
}
let page = null;
const fresh = () => { page = { list: [], more: null, apps: null, compact: null, shown: null, composer: false, text: '' }; timers = []; now = 0; };
global.SELECTORS = { ACTIVITY_MORE: 'MORE', ACTIVITY_APPS: 'APPS', ACTIVITY_COMPACT: 'COMPACT', ACTIVITY_SHOWN: 'SHOWN', GROUP_TITLE: 'GROUP_TITLE', ADD_COMMENT_BTN: 'ADD' };
const one = { MORE: () => page.more, APPS: () => page.apps, COMPACT: () => page.compact, SHOWN: () => page.shown, ADD: () => (page.composer ? {} : null) };
global.document = {
    querySelector: (sel) => {
        for (const name of String(sel).split(', ')) {
            if (!one[name]) { throw new Error('the page was asked for ' + sel); }
            const el = one[name]();
            if (el) { return el; }
        }
        return null;
    },
    // every tab, menu item, button and link there is: the dropdowns' own buttons among them
    querySelectorAll: () => page.list.concat([page.more, page.apps, page.compact].filter(Boolean)),
    get body() { return { textContent: page.text }; }
};
(0, eval)(S.fn(src, 'jitaNamedZendesk'));
(0, eval)(S.fn(src, 'jitaZendeskShown'));
(0, eval)(S.fn(src, 'jitaClickZendeskTab'));
(0, eval)(S.fn(src, 'jitaEnsureZendeskTab'));
(0, eval)(S.fn(src, 'jitaHasNoLinkedTicketsMsg'));
(0, eval)(S.fn(src, 'jitaZdTicketState'));

// A dropdown's button: a click opens it, and its Zendesk Support item is drawn `after` ms later (never, for null); a
// click on an open one shuts it.
const dropdown = (text, after) => {
    const btn = El(text, { 'aria-expanded': 'false' });
    btn.item = El('Zendesk Support', {});
    btn.item.onclick = () => { btn.attrs['aria-expanded'] = 'false'; page.list = page.list.filter((e) => e !== btn.item); };
    btn.onclick = () => {
        if (btn.attrs['aria-expanded'] === 'true') { btn.attrs['aria-expanded'] = 'false'; return; }
        btn.attrs['aria-expanded'] = 'true';
        if (after !== null) { setTimeout(() => { page.list.push(btn.item); }, after); }
    };
    return btn;
};
const run = (p) => { const r = { v: undefined, done: false }; p.then((v) => { r.v = v; r.done = true; }); return r; };

(async () => {
    // ================= the tab or item, and what is clicked =================
    fresh();
    let tab = El('Zendesk Support', { 'aria-selected': 'false' });
    page.list = [El('Comments', { 'aria-selected': 'true' }), tab];
    ok('the Zendesk Support tab is found and clicked', jitaClickZendeskTab() === true && tab.clicks === 1 && page.list[0].clicks === 0, tab.clicks + ' clicks');
    tab = El('Zendesk Support', { 'aria-selected': 'true' });
    page.list = [tab];
    ok('...one selected already is found, and left as it is', jitaClickZendeskTab() === true && tab.clicks === 0, tab.clicks + ' clicks');
    tab = El('Zendesk Support', { 'aria-pressed': 'true' });
    page.list = [tab];
    ok('...and so is one pressed already', jitaClickZendeskTab() === true && tab.clicks === 0, tab.clicks + ' clicks');
    tab = El('\n   zendesk SUPPORT  ', {});
    page.list = [tab];
    ok('the name is read whatever its case and the space around it', jitaClickZendeskTab() === true && tab.clicks === 1, tab.clicks + ' clicks');
    page.list = [El('App: Zendesk Support', {}), El('Zendesk Support (2)', {}), El('Zendesk', {})];
    ok('...and it is the whole text: a button that only holds the name is no tab', jitaClickZendeskTab() === false && page.list.every((e) => e.clicks === 0), J(page.list.map((e) => e.clicks)));
    fresh();
    const header = El('Zendesk Support', { 'aria-expanded': 'true' }, true);
    page.list = [header];
    ok('the header of the right column\'s group of that name is no tab: not found, not clicked (it shut the group, and nothing else, in v3.67.2)', jitaClickZendeskTab() === false && header.clicks === 0, header.clicks + ' clicks');
    tab = El('Zendesk Support', {});
    page.list = [header, tab];
    ok('...and the real one after it is the one clicked', jitaClickZendeskTab() === true && header.clicks === 0 && tab.clicks === 1, header.clicks + ' / ' + tab.clicks);

    // ================= the view shown already =================
    fresh();
    page.shown = El('Zendesk Support', {});
    let item = El('Zendesk Support', {});
    page.list = [item];
    page.apps = El('App: Zendesk Support', { 'aria-expanded': 'true' });
    ok('a wide column naming Zendesk Support as the view shown: found, and nothing clicked, not even its item in the open dropdown', jitaClickZendeskTab() === true && item.clicks === 0 && page.apps.clicks === 0, item.clicks + ' / ' + page.apps.clicks);
    page.shown = El('Comments', {});
    ok('...naming another view, the item is clicked', jitaClickZendeskTab() === true && item.clicks === 1, item.clicks + ' clicks');
    fresh();
    page.compact = El('Zendesk Support', { 'aria-expanded': 'false' });
    ok('a narrow column whose dropdown reads Zendesk Support: found, and the dropdown not opened (it is a button of that very name)', jitaClickZendeskTab() === true && page.compact.clicks === 0, page.compact.clicks + ' clicks');
    page.compact = El('Comments', { 'aria-expanded': 'false' });
    ok('...reading another view: not found, and still not clicked here', jitaClickZendeskTab() === false && page.compact.clicks === 0, page.compact.clicks + ' clicks');

    // ================= the dropdown =================
    fresh();
    tab = El('Zendesk Support', {});
    page.list = [tab];
    let r = run(jitaEnsureZendeskTab());
    await flush();
    ok('with the tab on the page there is no dropdown to open: found at once', r.done && r.v === true && tab.clicks === 1 && timers.length === 0, J(r) + ' ' + timers.length + ' timers');
    for (const kind of ['more', 'apps', 'compact']) {
        const what = { more: 'the old page\'s "More"', apps: 'the new page\'s Apps button', compact: 'the narrow column\'s dropdown of views' }[kind];
        fresh();
        const d = dropdown(kind === 'compact' ? 'Comments' : 'Apps', 1000);
        page[kind] = d;
        r = run(jitaEnsureZendeskTab());
        await advance(900);
        ok(what + ' is opened, and its item waited for', !r.done && d.clicks === 1 && d.attrs['aria-expanded'] === 'true', J(r) + ' ' + d.clicks + ' clicks');
        await advance(200);
        ok('...and clicked once it is drawn, the dropdown\'s button left alone', r.done && r.v === true && d.item.clicks === 1 && d.clicks === 1 && timers.length === 0, J(r) + ' item ' + d.item.clicks + ', button ' + d.clicks + ', ' + timers.length + ' timers');
    }
    fresh();
    let d = dropdown('Apps', 300);
    d.attrs['aria-expanded'] = 'true';   // opened by the user a moment ago, its item not drawn yet
    setTimeout(() => { page.list.push(d.item); }, 300);
    page.apps = d;
    r = run(jitaEnsureZendeskTab());
    await advance(500);
    ok('a dropdown open already is not clicked (that would shut it): its item is waited for and clicked', r.v === true && d.clicks === 0 && d.item.clicks === 1, J(r) + ' button ' + d.clicks + ', item ' + d.item.clicks);
    fresh();
    d = dropdown('Apps', null);
    page.apps = d;
    r = run(jitaEnsureZendeskTab());
    await advance(3900);
    ok('a dropdown that does not hold it is given 4 seconds', !r.done && d.clicks === 1, J(r));
    await advance(200);
    ok('...then not found is said, and the dropdown shut again', r.done && r.v === false && d.clicks === 2 && d.attrs['aria-expanded'] === 'false' && timers.length === 0, J(r) + ' ' + d.clicks + ' clicks, ' + timers.length + ' timers');
    fresh();
    d = dropdown('Apps', null);
    page.apps = d;
    r = run(jitaEnsureZendeskTab());
    await advance(2000);
    d.attrs['aria-expanded'] = 'false';   // the user shut it meanwhile
    await advance(2200);
    ok('...one shut meanwhile is not clicked again (that would open it)', r.v === false && d.clicks === 1, J(r) + ' ' + d.clicks + ' clicks');
    fresh();
    d = dropdown('Apps', null);
    page.apps = d;
    r = run(jitaEnsureZendeskTab());
    await advance(2000);
    const redrawn = dropdown('Apps', null);   // Jira drew the row again: another button, as open as the one before
    redrawn.attrs['aria-expanded'] = 'true';
    page.apps = redrawn;
    await advance(2200);
    ok('...and it is the button on the page then that is shut, not the one clicked 4 seconds before', r.v === false && redrawn.clicks === 1 && d.clicks === 1, J(r) + ' new ' + redrawn.clicks + ', old ' + d.clicks);
    fresh();
    r = run(jitaEnsureZendeskTab());
    await flush();
    ok('no tab and no dropdown: not found, said at once', r.done && r.v === false && timers.length === 0 && now === 0, J(r) + ' ' + timers.length + ' timers');

    // ================= the ticket state =================
    fresh();
    page.shown = El('Zendesk Support', {});
    setTimeout(() => { page.composer = true; }, 2000);
    r = run(jitaZdTicketState());
    await advance(1900);
    ok('the panel is watched for its composer', !r.done, J(r));
    await advance(400);
    ok('...there: a ticket is linked', r.done && r.v === 'ticket' && timers.length === 0, J(r));
    fresh();
    page.shown = El('Zendesk Support', {});
    setTimeout(() => { page.text = 'Zendesk Support  No linked tickets  Link a ticket'; }, 1000);
    r = run(jitaZdTicketState());
    await advance(1400);
    ok('the panel saying "No linked tickets": none is', r.done && r.v === 'noticket' && timers.length === 0, J(r));
    fresh();
    page.shown = El('Zendesk Support', {});
    page.composer = true; page.text = 'No linked tickets';
    r = run(jitaZdTicketState());
    await advance(300);
    ok('...with the composer there as well, the composer counts: a ticket is linked', r.v === 'ticket', J(r));
    fresh();
    page.shown = El('Zendesk Support', {});
    r = run(jitaZdTicketState());
    await advance(24900);
    ok('neither is waited for 25 seconds', !r.done, J(r));
    await advance(400);
    ok('...then the panel counts as not loaded', r.done && r.v === 'unavailable' && timers.length === 0, J(r));
    fresh();
    setTimeout(() => { page.composer = true; }, 10000);   // no way to the panel was found: the user opens it by hand
    r = run(jitaZdTicketState());
    await advance(10400);
    ok('a panel the script could not open, opened by hand meanwhile, still counts', r.done && r.v === 'ticket', J(r));
    fresh();
    d = dropdown('Apps', 300);
    d.item.onclick = () => { d.attrs['aria-expanded'] = 'false'; setTimeout(() => { page.composer = true; }, 1500); };
    page.apps = d;
    r = run(jitaZdTicketState());
    await advance(2500);
    ok('the whole way: the Apps dropdown opened, Zendesk Support picked, its composer drawn', r.done && r.v === 'ticket' && d.clicks === 1 && d.item.clicks === 1, J(r) + ' button ' + d.clicks + ', item ' + d.item.clicks);

    // ================= what the user is told =================
    const told = /throw new Error\('(Could not load the Zendesk Support panel[^']*)'\)/.exec(src);
    ok('the message for a panel that did not load says where to open it by hand, on either page', !!told && /Activity section/.test(told[1]) && !/Zendesk Support tab\b/.test(told[1]), told ? told[1] : 'no message');

    console.log(fail ? '\n' + fail + ' FAILURE(S)' : '\nZendesk panel checks passed.');
    process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(2); });
