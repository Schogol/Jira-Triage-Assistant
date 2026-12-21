// mutate-pageui.js - breaks each small page fix (v3.38.20) and requires pageui-check to go red. A crashed harness counts
// as red.
const fs = require('fs');
const { execSync } = require('child_process');
const src = fs.readFileSync(process.env.JITA_SRC || require('path').join(__dirname, '..', 'JiTA.user.js'), 'utf8').replace(/\r\n/g, '\n');
const H = 'pageui-check.js';
const muts = [
    // ---- header dates ----
    [H, 'dates are never refetched', 'var due = (!c || now - c.at >= JITA_DATES_TTL_MS || closedSince) &&', 'var due = (!c || closedSince) &&'],
    [H, 'a failed fetch is retried at once', ' && !(jitaDatesFail[key] && now - jitaDatesFail[key] < JITA_DATES_TTL_MS);', ';'],
    [H, 'a refetch already on its way is started again', "    if (el && (!due || el.getAttribute('data-fetching'))) { return; }", '    if (el && !due) { return; }'],
    [H, 'a failed fetch leaves its element', "            if (!jitaDatesCache[key] && el.parentNode) { el.parentNode.removeChild(el); }   // gone, so a later pass tries again\n", ''],
    [H, 'a failure is not remembered', '            jitaDatesFail[key] = Date.now();\n', ''],
    [H, 'fetched dates carry no time', 'native: nat, at: Date.now() };', 'native: nat };'],
    [H, 'cached dates wait for the refetch', '    if (c) { paint(c); }\n', ''],
    // ---- the Resolved date (v3.72.3) ----
    [H, 'Resolved is not asked for', "'?fields=created,updated,resolutiondate'", "'?fields=created,updated'"],
    [H, 'Resolved is asked for and not kept', 'resolved: f.resolutiondate || null, ', 'resolved: null, '],
    [H, 'Resolved is not shown', "        part('Resolved', d.resolved);   // Jira's order; no row on an issue never resolved\n", ''],
    [H, 'Resolved stands above Updated', "        part('Updated', d.updated);\n        part('Resolved', d.resolved);", "        part('Resolved', d.resolved);\n        part('Updated', d.updated);"],
    [H, 'Resolved gets a row on an issue never resolved', '            if (!iso) { return; }\n            var row = document.createElement', '            var row = document.createElement'],
    [H, 'an issue closed on the page waits its minute', ' || closedSince) &&', ') &&'],
    [H, 'an open issue is read at every look', 'var closedSince = !!c && nat && !c.native && !c.resolved;', 'var closedSince = !!c && !c.native && !c.resolved;'],
    [H, 'a resolved issue is read again when Jira draws its row', 'var closedSince = !!c && nat && !c.native && !c.resolved;', 'var closedSince = !!c && nat && !c.native;'],
    [H, 'an answer without Resolved is asked for over and over', 'var closedSince = !!c && nat && !c.native && !c.resolved;', 'var closedSince = !!c && nat && !c.resolved;'],
    [H, 'the row there at the read is not remembered', 'native: nat, at: Date.now() };', 'native: false, at: Date.now() };'],
    [H, 'the row is remembered as there at every read', 'native: nat, at: Date.now() };', 'native: true, at: Date.now() };'],
    [H, 'the going of Jira\'s row is not noticed', '    if (c && !nat) { c.native = false; }\n', ''],
    // ---- declutter ----
    [H, 'only what this pass found is reconciled', '            if (keep.indexOf(hidden[h]) !== -1) { continue; }', '            if (true) { continue; }'],
    [H, 'detection runs with nothing configured', '        if (cfg && (cfg.fields.length || cfg.sections.length)) {', '        if (cfg) {'],
    [H, 'the hidden count is never reset', '        D._lastHidden = keep.length;', '        D._lastHidden = D._lastHidden || keep.length;'],
    // ---- Extra Buttons listener ----
    [H, 'another tab\'s toggle leaves this tab\'s setting', '    savedVariables[FLAG.buttons][1] = !!newValue;\n', ''],
    [H, 'switching on skips the bug-report check', '        ensureButtonsPresent();   // a bug report only: addButtons() alone put them on a defect too', '        addButtons();'],
    [H, 'the buttons listener runs on the wiki', "    if (JITA_NO_JIRA_UI) { return; }\n    // Another tab's toggle", "    // Another tab's toggle"],
    // ---- Translate ----
    [H, 'a partial translation is not said', '                if (missed.length) {', '                if (false) {'],
    [H, 'the wrong parts are named', "var missed = ['title', 'description', 'steps to reproduce'].filter(function (n, i) { return tr[i] === null; });",
        "var missed = ['title', 'description', 'steps to reproduce'].filter(function (n, i) { return tr[i] !== null; });"],
    [H, 'a failing translation is not caught', "            .catch(function (e) { JiTA.log('[JiTA] translate failed:', e); });", '            .catch(function () {});'],
    // ---- a clicked button gives the focus up (v3.72.2) ----
    [H, 'a click never takes the focus off', 'if (e && e.detail > 0 && e.currentTarget && e.currentTarget.blur) { e.currentTarget.blur(); }', 'if (e && e.detail > 0 && e.currentTarget && e.currentTarget.blur) { /* kept */ }'],
    [H, 'only a single click takes the focus off', 'if (e && e.detail > 0 && e.currentTarget', 'if (e && e.detail === 1 && e.currentTarget'],
    [H, 'a press by keyboard takes the focus off too', 'if (e && e.detail > 0 && e.currentTarget', 'if (e && e.currentTarget'],
    [H, 'a click with no event breaks', 'if (e && e.detail > 0 && e.currentTarget', 'if (e.detail > 0 && e.currentTarget'],
    [H, 'a click that names no button breaks', 'e.detail > 0 && e.currentTarget && e.currentTarget.blur) {', 'e.detail > 0 && e.currentTarget.blur) {'],
    [H, 'a thing that cannot give the focus up breaks', 'e.detail > 0 && e.currentTarget && e.currentTarget.blur) {', 'e.detail > 0 && e.currentTarget) {'],
    // ---- launcher, wiki pills, scrollbar ----
    [H, 'a held key is a double tap', ' || e.repeat || e.isComposing) { return; }', ') { return; }'],
    [H, 'an input method\'s keys are a double tap', ' || e.repeat || e.isComposing) { return; }', ' || e.repeat) { return; }'],
    [H, 'the wiki does not watch for menus', "        try { new MutationObserver(function () { try { jitaPillsYieldSoon(); } catch (e) { /* ignore */ } }).observe(document.body, { childList: true, subtree: true }); } catch (e) { /* ignore */ }\n", ''],
    [H, 'the scrollbar gradient is invalid again', 'linear-gradient(to right, #96A6BF, #63738C)', 'linear-gradient(left, #96A6BF, #63738C)']
];
let allRed = true;
muts.forEach(([h, name, a, b]) => {
    if (src.split(a).length !== 2) { console.log('ANCHOR ' + (src.split(a).length - 1) + 'x: ' + name); allRed = false; return; }
    fs.writeFileSync('mutj.js', src.replace(a, () => b));
    let out = '', crashed = false;
    try { out = execSync('node ' + h, { env: Object.assign({}, process.env, { JITA_SRC: 'mutj.js' }), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); }
    catch (e) { out = e.stdout || ''; crashed = !(/FAILURE/.test(out) || require('./finished').finished(out)); }
    const fails = out.split('\n').filter((l) => /^  FAIL  /.test(l));
    const red = crashed || fails.length > 0 || /FAILURE/.test(out);
    if (!red) { allRed = false; }
    console.log((red ? 'RED   ' : 'GREEN ') + h.replace('-check.js', '') + '  ' + name + '  (' + fails.length + (crashed ? ', crashed' : '') + ')' +
        (fails[0] ? '  e.g.' + fails[0].replace(/^  FAIL /, '').slice(0, 90) : ''));
});
if (fs.existsSync('mutj.js')) { fs.unlinkSync('mutj.js'); }
console.log(allRed ? '\nevery mutation caught' : '\nSOME MUTATION SURVIVED');
