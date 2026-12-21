// mutate-boot.js - breaks the start-up on a bug report opened from a link (v3.40.1), on the issue page as it was and as
// Jira draws it since December 2026, and requires boot-check to go red.
// A mutation is a list of [find, replace] pairs, applied in order. A crashed harness counts as red.
const fs = require('fs');
const { execSync } = require('child_process');
const src = fs.readFileSync(process.env.JITA_SRC || require('path').join(__dirname, '..', 'JiTA.user.js'), 'utf8').replace(/\r\n/g, '\n');
const H = 'boot-check.js';
const CATCH = "catch (e) {\n                    try {\n                        if (typeof JiTA !== 'undefined' && JiTA && JiTA.error) { JiTA.error('[JiTA] could not handle ' + selectorTxt + ':', e); }\n" +
    "                        else { console.error('[JiTA] could not handle ' + selectorTxt + ':', e); }\n                    } catch (e2) { /* ignore */ }\n                }";
const TRY = "try { cancelFound = actionFunction(jThis); }\n                " + CATCH;
const muts = [
    [H, 'the busy map is declared below the first issue check again', [
        ["var jitaConvertBusy = {};\n// The buttons' look on the new issue page", "// The buttons' look on the new issue page"],
        ['// The Convert to Defect button reflects the report on screen', 'var jitaConvertBusy = {};\n// The Convert to Defect button reflects the report on screen']]],
    [H, 'a callback that throws escapes waitForKeyElements', [[TRY, 'cancelFound = actionFunction(jThis);']]],
    [H, 'a failed callback is retried every poll', [[CATCH, CATCH.replace('catch (e) {', 'catch (e) { cancelFound = true;')]]],
    [H, 'a failed callback is swallowed in silence', [[CATCH, 'catch (e) { /* ignore */ }']]],
    [H, 'a failed callback is not said before JiTA exists', [["                        else { console.error('[JiTA] could not handle ' + selectorTxt + ':', e); }\n", '']]],
    [H, 'the start-up stops on a throwing callback after all', [[TRY, TRY.replace('catch (e) {', 'catch (e) { if (selectorTxt.indexOf("current-issue") >= 0) { throw e; }')], ["var jitaConvertBusy = {};\n// The buttons' look on the new issue page", "var jitaConvertBusy;\n// The buttons' look on the new issue page"]]],
    // ---- the issue page as Jira draws it since December 2026 (v3.67.2) ----
    [H, "the new page's button style is declared below the first issue check", [
        ["var JITA_HBTN_CSS = '#jita-hbtns {", "var JITA_HBTN_CSS_LATE = '#jita-hbtns {"],
        ['// The Convert to Defect button reflects the report on screen', 'var JITA_HBTN_CSS = JITA_HBTN_CSS_LATE;\n// The Convert to Defect button reflects the report on screen']]],
    [H, "the new page's buttons are made without their style", [['try { GM_addStyle(JITA_HBTN_CSS); } catch (eCss)', 'try { /* none */ } catch (eCss)']]],
    [H, 'on the new page the buttons are put after a quick-add button that is not there', [['        if (holder) {   // its label in a span', '        if (false) {   // its label in a span']]],
    [H, "a new page's button has its label as bare text", [['            b.appendChild(s);\n            holder.insertBefore', '            b.textContent = label;\n            holder.insertBefore']]],
    [H, 'the buttons are added to a place that is not there yet', [['    if (!anchor) { return; }\n    // The new page: one holder', '    // The new page: one holder']]],
    [H, 'the holder is put in front of the icon buttons', [['if (holder.parentNode !== anchor.row) { anchor.row.appendChild(holder); }', 'if (holder.parentNode !== anchor.row) { anchor.row.insertBefore(holder, anchor.row.firstChild); }']]],
    // ---- the buttons on a line of their own under the title (v3.72.2) ----
    [H, 'at load the holder goes into the row though the title is drawn', [['return row && row !== document.body ? { row: row, under: jitaButtonUnder(row) } : null;', 'return row && row !== document.body ? { row: row, under: null } : null;']]],
    [H, "the holder is put before the box of the title's line", [['anchor.under.parentNode.insertBefore(holder, anchor.under.nextSibling);', 'anchor.under.parentNode.insertBefore(holder, anchor.under);']]],
    [H, 'the holder under the title has the look of the one in the row', [["var cls = anchor.under ? 'jita-under' : '';", "var cls = '';"]]],
    [H, 'the holder in the row has the look of the one under the title', [["var cls = anchor.under ? 'jita-under' : '';", "var cls = 'jita-under';"]]]
];
let allRed = true;
muts.forEach(([h, name, pairs]) => {
    let out = src, anchored = true;
    pairs.forEach(([a, b]) => {
        if (!anchored) { return; }
        if (out.split(a).length !== 2) { console.log('ANCHOR ' + (out.split(a).length - 1) + 'x: ' + name); anchored = false; return; }
        out = out.replace(a, () => b);
    });
    if (!anchored) { allRed = false; return; }
    fs.writeFileSync('mutr.js', out);
    let res = '', crashed = false;
    try { res = execSync('node ' + h, { env: Object.assign({}, process.env, { JITA_SRC: 'mutr.js' }), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 60000 }); }
    catch (e) { res = e.stdout || ''; crashed = !(/FAILURE/.test(res) || require('./finished').finished(res)); }
    const fails = res.split('\n').filter((l) => /^  FAIL  /.test(l));
    const red = crashed || fails.length > 0 || /FAILURE/.test(res);
    if (!red) { allRed = false; }
    console.log((red ? 'RED   ' : 'GREEN ') + h.replace('-check.js', '') + '  ' + name + '  (' + fails.length + (crashed ? ', crashed' : '') + ')' +
        (fails[0] ? '  e.g.' + fails[0].replace(/^  FAIL /, '').slice(0, 90) : ''));
});
if (fs.existsSync('mutr.js')) { fs.unlinkSync('mutr.js'); }
console.log(allRed ? '\nevery mutation caught' : '\nSOME MUTATION SURVIVED');
