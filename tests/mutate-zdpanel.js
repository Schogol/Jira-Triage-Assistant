// mutate-zdpanel.js - breaks each guard of how Assign to GM finds the Zendesk Support panel with the composer (v3.67.3:
// jitaClickZendeskTab, jitaEnsureZendeskTab, jitaZdTicketState) in a copy of the script (mutzd.js) and requires
// zdpanel-check to go red. A crashed harness counts as red.
const fs = require('fs');
const { execSync } = require('child_process');
const src = fs.readFileSync(process.env.JITA_SRC || require('path').join(__dirname, '..', 'JiTA.user.js'), 'utf8').replace(/\r\n/g, '\n');
const H = 'zdpanel-check.js', COPY = 'mutzd.js';
const NAMED = "function jitaNamedZendesk(el) { return (el.textContent || '').trim().toLowerCase() === 'zendesk support'; }";
const SHOWN = 'var shown = document.querySelector(SELECTORS.ACTIVITY_SHOWN) || document.querySelector(SELECTORS.ACTIVITY_COMPACT);';
const STATE = "if (el.getAttribute('aria-selected') !== 'true' && el.getAttribute('aria-pressed') !== 'true') {";
const OPEN = "if (more.getAttribute('aria-expanded') !== 'true') { try { more.click(); } catch (e) { /* ignore */ } }";
const SEL = "var sel = SELECTORS.ACTIVITY_MORE + ', ' + SELECTORS.ACTIVITY_APPS + ', ' + SELECTORS.ACTIVITY_COMPACT;";
const COMPOSER = "                if (document.querySelector(SELECTORS.ADD_COMMENT_BTN)) { resolve('ticket'); return; }\n";
const NONE = "                if (jitaHasNoLinkedTicketsMsg()) { resolve('noticket'); return; }\n";
const muts = [
    // ---- the tab or item ----
    ['the name is read with the space around it', NAMED, "function jitaNamedZendesk(el) { return (el.textContent || '').toLowerCase() === 'zendesk support'; }"],
    ['the name is read in its own case alone', NAMED, "function jitaNamedZendesk(el) { return (el.textContent || '').trim() === 'Zendesk Support'; }"],
    ['anything holding the name is the tab', NAMED, "function jitaNamedZendesk(el) { return (el.textContent || '').trim().toLowerCase().indexOf('zendesk support') >= 0; }"],
    ["the header of the right column's group is taken for the tab, as in v3.67.2", 'if (jitaNamedZendesk(el) && !el.querySelector(SELECTORS.GROUP_TITLE)) {', 'if (jitaNamedZendesk(el)) {'],
    ['a selected tab is clicked again', STATE, "if (el.getAttribute('aria-pressed') !== 'true') {"],
    ['a pressed button is clicked again', STATE, "if (el.getAttribute('aria-selected') !== 'true') {"],
    ['a tab is found but never clicked', "                try { el.click(); } catch (e) { /* ignore */ }\n", ''],
    // ---- the view shown already ----
    ['the view shown already is clicked all the same', '    if (jitaZendeskShown()) { return true; }\n', ''],
    ['the name beside the heading is not read', SHOWN, 'var shown = document.querySelector(SELECTORS.ACTIVITY_COMPACT);'],
    ["the narrow column's dropdown is not read for the view shown", SHOWN, 'var shown = document.querySelector(SELECTORS.ACTIVITY_SHOWN);'],
    ['whatever view is named counts as Zendesk Support', 'return !!shown && jitaNamedZendesk(shown);', 'return !!shown;'],
    // ---- the dropdown ----
    ['with the tab there, a dropdown is looked for all the same', '        if (jitaClickZendeskTab()) { resolve(true); return; }\n        var sel = ', '        var sel = '],
    ['no dropdown breaks it', '        if (!more) { resolve(false); return; }\n', ''],
    ['a dropdown open already is clicked', OPEN, 'try { more.click(); } catch (e) { /* ignore */ }'],
    ['a dropdown is never opened', OPEN, ''],
    ['the item is given 400 ms', '            if (t >= 4000) {\n                var open', '            if (t >= 400) {\n                var open'],
    ['the item is given 40 seconds', '            if (t >= 4000) {\n                var open', '            if (t >= 40000) {\n                var open'],
    ['the dropdown is looked at every second and a half', '            t += 150; setTimeout(step, 150);', '            t += 1500; setTimeout(step, 1500);'],
    ['an item drawn is not clicked', '            if (jitaClickZendeskTab()) { resolve(true); return; }   // clicking the item also closes the dropdown\n', ''],
    ['a dropdown without the item is left open', "                if (open && open.getAttribute('aria-expanded') === 'true') { try { open.click(); } catch (e2) { /* ignore */ } }\n", ''],
    ['a dropdown shut meanwhile is clicked open', "if (open && open.getAttribute('aria-expanded') === 'true') { try { open.click(); }", 'if (open) { try { open.click(); }'],
    ['the button clicked before is the one shut', 'var open = document.querySelector(sel);   // looked up anew: Jira may have drawn the button again', 'var open = more;'],
    ['giving up is never said', '                resolve(false);\n                return;\n', '                return;\n'],
    ['the old page\'s "More" is not opened', SEL, "var sel = SELECTORS.ACTIVITY_APPS + ', ' + SELECTORS.ACTIVITY_COMPACT;"],
    ["the new page's Apps button is not opened", SEL, "var sel = SELECTORS.ACTIVITY_MORE + ', ' + SELECTORS.ACTIVITY_COMPACT;"],
    ["the narrow column's dropdown is not opened", SEL, "var sel = SELECTORS.ACTIVITY_MORE + ', ' + SELECTORS.ACTIVITY_APPS;"],
    // ---- the ticket state ----
    ['the composer is not looked for', COMPOSER, ''],
    ['"No linked tickets" is not looked for', NONE, ''],
    ['"No linked tickets" outweighs the composer', COMPOSER + NONE, NONE + COMPOSER],
    ['the panel is given 2.5 seconds', "if (t >= 25000) { resolve('unavailable'); return; }", "if (t >= 2500) { resolve('unavailable'); return; }"],
    ['the panel is waited for without end', "                if (t >= 25000) { resolve('unavailable'); return; }\n", ''],
    ['a panel the script could not open is not waited for', '    return jitaEnsureZendeskTab().then(function () {\n        return new Promise(function (resolve) {\n',
        "    return jitaEnsureZendeskTab().then(function (found) {\n        return new Promise(function (resolve) {\n            if (!found) { resolve('unavailable'); return; }\n"],
    ['the panel is not opened before it is watched', '    return jitaEnsureZendeskTab().then(function () {\n', '    return Promise.resolve().then(function () {\n'],
    // ---- what the user is told ----
    ['the message sends the user to a tab the new page has not got', "Open Zendesk Support in the Activity section and retry.'", "Open the Zendesk Support tab and retry.'"]
];
let allRed = true;
try {
    execSync('node ' + H, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 60000 });
} catch (e) {
    console.log('BASELINE ' + H + ' does not pass on the script as it is, so no breakage below can count');
    allRed = false;
}
muts.forEach(([name, a, b]) => {
    if (src.split(a).length !== 2) { console.log('ANCHOR ' + (src.split(a).length - 1) + 'x: ' + name); allRed = false; return; }
    fs.writeFileSync(COPY, src.replace(a, () => b));
    let out = '', crashed = false;
    try { out = execSync('node ' + H, { env: Object.assign({}, process.env, { JITA_SRC: COPY }), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 60000 }); }
    catch (e) { out = e.stdout || ''; crashed = !(/FAILURE/.test(out) || require('./finished').finished(out)); }
    const fails = out.split('\n').filter((l) => /^  FAIL  /.test(l));
    const red = crashed || fails.length > 0;
    if (!red) { allRed = false; }
    console.log((red ? 'RED   ' : 'GREEN ') + name + '  (' + fails.length + (crashed ? ', crashed' : '') + ')' + (fails[0] ? '  e.g.' + fails[0].replace(/^  FAIL /, '').slice(0, 90) : ''));
});
if (fs.existsSync(COPY)) { fs.unlinkSync(COPY); }
console.log(allRed ? '\nevery mutation caught' : '\nSOME MUTATION SURVIVED');
