// mutate-ranklog.js - breaks each ranking / log-panel fix (v3.38.24) and requires ranklog-check to go red. A crashed
// harness counts as red.
const fs = require('fs');
const { execSync } = require('child_process');
const src = fs.readFileSync(process.env.JITA_SRC || require('path').join(__dirname, '..', 'JiTA.user.js'), 'utf8').replace(/\r\n/g, '\n');
const H = 'ranklog-check.js';
const muts = [
    [H, 'any late result redraws', "                if (res && res.mode === 'Hybrid') {\n                    try { if (onUpgrade) { onUpgrade(res); } else { JiTA.ui.scheduleRender(); } } catch (e) { /* ignore */ }\n                }",
        "                try { if (onUpgrade) { onUpgrade(res); } else { JiTA.ui.scheduleRender(); } } catch (e) { /* ignore */ }"],
    [H, 'the upgrade always redraws the panel', 'try { if (onUpgrade) { onUpgrade(res); } else { JiTA.ui.scheduleRender(); } } catch (e) { /* ignore */ }', 'try { JiTA.ui.scheduleRender(); } catch (e) { /* ignore */ }'],
    [H, 'suggestBest drops the hook', '    return JiTA.rank._pickMode(forceMode, keywordOnly, hybrid, onUpgrade);\n};\n\n// EDR (defect)', '    return JiTA.rank._pickMode(forceMode, keywordOnly, hybrid);\n};\n\n// EDR (defect)'],
    [H, 'hidden occurrences are cycled through', 'var rowsArr = entry.rows.filter(function (r) { return r.isConnected && r.offsetParent !== null; });', 'var rowsArr = entry.rows;'],
    [H, 'all hidden goes unsaid', "                    if (entry.rows.length) { try { JiTA.ui.toast('Every occurrence is hidden by the filters or Group Repeats.'); } catch (e) { /* ignore */ } }\n", ''],
    [H, 'a second render adds a second panel', '        var panel = existing;\n        if (!panel) {', '        var panel = null;\n        if (!panel) {'],
    // ---- the panel and Player actions (v3.55.2) ----
    [H, 'the panel stays over Player actions', "        panel.style.display = table.closest && table.closest('.jita-acts-open') ? 'none' : '';", "        panel.style.display = '';"],
    [H, 'the panel stays hidden once the log shows again', "        panel.style.display = table.closest && table.closest('.jita-acts-open') ? 'none' : '';",
        "        if (table.closest && table.closest('.jita-acts-open')) { panel.style.display = 'none'; }"],
    [H, 'a panel drawn while Player actions covers the log shows', '        JiTA.logsig.updateVisibility();   // drawn while Player actions covers the log', '        // drawn while Player actions covers the log'],
    [H, "the tab reads past EXCEPTION END", "    function splitBlocks(text) {\n        var blocks = [], re = /(EXCEPTION|STACKTRACE) #[\\s\\S]*?(?:\\1 END|(?=(?:EXCEPTION|STACKTRACE) #)|$)/gi, m, c;",
        "    function splitBlocks(text) {\n        var blocks = [], re = /(EXCEPTION|STACKTRACE) #[\\s\\S]*?(?=(?:EXCEPTION|STACKTRACE) #|$)/gi, m, c;"],
    [H, 'the tab strips only line-start prefixes', "        text = text.replace(/(^|\\s)\\d{1,2}:\\d{2}:\\d{2}\\t[^\\t\\n]*\\t[^\\t\\n]*\\t/g, '$1');",
        "        text = text.replace(/^[ \\t]*\\d{1,2}:\\d{2}:\\d{2}\\t[^\\t\\n]*\\t[^\\t\\n]*\\t/gm, '');"],
    [H, 'the tab index is marked clean after its build', '        R[dirtyKey] = false;\n        R[buildingKey] = JiTA.db.allDefects().then(function (records) {\n            R[indexKey] = build(records);\n            R[buildingKey] = null;',
        '        R[buildingKey] = JiTA.db.allDefects().then(function (records) {\n            R[indexKey] = build(records);\n            R[dirtyKey] = false;\n            R[buildingKey] = null;']
];
let allRed = true;
muts.forEach(([h, name, a, b]) => {
    if (src.split(a).length !== 2) { console.log('ANCHOR ' + (src.split(a).length - 1) + 'x: ' + name); allRed = false; return; }
    fs.writeFileSync('mutk.js', src.replace(a, () => b));
    let out = '', crashed = false;
    try { out = execSync('node ' + h, { env: Object.assign({}, process.env, { JITA_SRC: 'mutk.js' }), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); }
    catch (e) { out = e.stdout || ''; crashed = !(/FAILURE/.test(out) || require('./finished').finished(out)); }
    const fails = out.split('\n').filter((l) => /^  FAIL  /.test(l));
    const red = crashed || fails.length > 0 || /FAILURE/.test(out);
    if (!red) { allRed = false; }
    console.log((red ? 'RED   ' : 'GREEN ') + h.replace('-check.js', '') + '  ' + name + '  (' + fails.length + (crashed ? ', crashed' : '') + ')' +
        (fails[0] ? '  e.g.' + fails[0].replace(/^  FAIL /, '').slice(0, 90) : ''));
});
if (fs.existsSync('mutk.js')) { fs.unlinkSync('mutk.js'); }
console.log(allRed ? '\nevery mutation caught' : '\nSOME MUTATION SURVIVED');
