// mutate-livestatus.js - breaks the live status check on the open-report lists (v3.40.2) and requires livestatus-check to
// go red. A crashed harness counts as red.
const fs = require('fs');
const { execSync } = require('child_process');
const src = fs.readFileSync(process.env.JITA_SRC || require('path').join(__dirname, '..', 'JiTA.user.js'), 'utf8').replace(/\r\n/g, '\n');
const H = 'livestatus-check.js';
const muts = [
    [H, 'a report missing from the answer stays listed', "            keys.forEach(function (k) { out[k] = ''; });\n", ''],
    [H, 'a failed search takes every row off', "if (!e || e.status !== 400) { return out; }", "if (!e || e.status !== 400) { keys.forEach(function (k) { out[k] = ''; }); return out; }"],
    [H, 'a report that could not be read counts as gone', ".fail(function (xhr) { if (xhr && xhr.status === 404) { out[k] = ''; } resolve(); });", ".fail(function (xhr) { out[k] = ''; resolve(); });"],
    [H, 'a moved report counts as open', "(d && d.key === k && d.fields && d.fields.status", "(d && d.fields && d.fields.status"],
    [H, 'a lapsed session takes every row off (no session check)', '        }).then(JiTA.ui._ifSignedIn);\n', '        });\n'],
    [H, 'a session check that fails is taken for signed in', '                .fail(function () { resolve({}); });\n        });\n    },', '                .fail(function () { resolve(out); });\n        });\n    },'],
    [H, 'an answer with no account is taken for signed in', 'resolve(d && d.accountId ? out : {});', 'resolve(out);'],
    [H, 'every batch asks who is signed in', 'if (!ks.length || ks.some(function (k) { return out[k]; })) { return out; }', 'if (!ks.length) { return out; }'],
    [H, 'rows seen open are asked about on every redraw', "!(now - (U._openSeen[k] || 0) < U.OPEN_OK_MS)", 'true'],
    [H, 'defect rows are asked about too', String.raw`if (k && /^EBR-\d+$/.test(k) && keys.indexOf(k) < 0`, 'if (k && keys.indexOf(k) < 0'],
    [H, 'a row that could not be checked is taken off', "                if (!Object.prototype.hasOwnProperty.call(st, k)) { return; }   // not checked: left as it is\n", ''],
    [H, 'the list is drawn again before the worker dropped the report', '            return JiTA.sync._ebrRemoved(fresh);', '            JiTA.sync._ebrRemoved(fresh);'],
    [H, 'a report that came back is deleted and redrawn again', 'var U = JiTA.ui, fresh = keys.filter(function (k) { return !U._liveGone[k]; });', 'var U = JiTA.ui, fresh = keys.slice();'],
    [H, 'rows are taken off a list the user left', "        if (still()) {\n            $('#jita-sd-list').children('li').each(function () {", "        if (true) {\n            $('#jita-sd-list').children('li').each(function () {"],
    [H, 'a closed report stays in the local copy when the list was left', '        if (!fresh.length) { return Promise.resolve(); }\n        return JiTA.db.deleteDefects(fresh)', '        if (!fresh.length || !still()) { return Promise.resolve(); }\n        return JiTA.db.deleteDefects(fresh)'],
    [H, 'the list is redrawn even when the user left it', '            if (still()) { U.scheduleRender(); }', '            U.scheduleRender();'],
    // ---- Attach: linked whatever its status, never twice to the same defect (v3.58.3) ----
    [H, 'Attach refuses a report attached in Jira meanwhile again', "if (status === '' || JiTA.ui._dupOf(st, defectKey)) {", "if (status === '' || JiTA.ui._dupOf(st, defectKey) || shut) {"],
    [H, 'Attach links a defect the report duplicates already', "if (status === '' || JiTA.ui._dupOf(st, defectKey)) {", "if (status === '') {"],
    [H, 'Attach links a report Jira no longer has', "if (status === '' || JiTA.ui._dupOf(st, defectKey)) {", "if (JiTA.ui._dupOf(st, defectKey)) {"],
    [H, 'a refused report stays listed', "                        if (!status || shut) {", "                        if (false) {"],
    [H, "someone else's attached report is refused as theirs", "if (taken && !opts.anyAssignee && !shut) {", "if (taken && !opts.anyAssignee) {"],
    [H, 'a report attached meanwhile stays on the open list', "                        if (res.attached || shut) {", "                        if (res.attached) {"],
    [H, 'a report attached meanwhile is said to be not set Attached', "(shut ? ' (it stays ' + status + ').' : ' (could not set Attached).'));", "' (could not set Attached).');"],
    [H, 'the status read leaves out the links', "'?fields=status,issuelinks', dataType: 'json' })", "'?fields=status', dataType: 'json' })"],
    [H, 'the links are never kept with the status', "                    if (f) { Object.defineProperty(out, '_links', { value: JiTA.ui._dupKeys(f.issuelinks) }); }\n", ''],
    [H, 'any link counts as a duplicate', "if (t && other && other.key && (/^duplicates$/i.test(t.outward || '') || /^duplicates$/i.test(t.inward || ''))) { out.push(other.key); }", "if (other && other.key) { out.push(other.key); }"],
    [H, 'a duplicate link worded the other way round is missed', "(/^duplicates$/i.test(t.outward || '') || /^duplicates$/i.test(t.inward || ''))", "/^duplicates$/i.test(t.outward || '')"],
    [H, 'a moved report reads as open', "var f = (d && d.key === key && d.fields) || null;", "var f = (d && d.fields) || null;"],
    [H, "Attach asks the lagging search", "JiTA.ui._getAssignee(reportKey), JiTA.ui._statusNow(reportKey)])", "JiTA.ui._getAssignee(reportKey), JiTA.ui._liveStatus([reportKey])])"],
    [H, "a report taken off stays taken off when seen open", "U._openSeen[k] = t; delete U._liveGone[k]; }", "U._openSeen[k] = t; }"],
    [H, 'a collapsed row never hands on', "            if (done) { done(); }\n        }, 320);", '        }, 320);'],
    [H, '_ebrRemoved resolves before the worker dropped its indexes', "        return JiTA.sync._invalidateWorker().then(function () { gmSet('sdEbrRemoved', note); });", "        JiTA.sync._invalidateWorker().then(function () { gmSet('sdEbrRemoved', note); }); return Promise.resolve();"],
    [H, 'a defect\'s Matching bug reports are never checked', '                        JiTA.ui._checkReportRows(function () { return !stale(); });   // one attached or closed in Jira itself leaves now, not at the next sync\n', ''],
    [H, 'a report\'s Similar open reports are never checked', '                        JiTA.ui._checkReportRows(function () { return JiTA.ui.currentKey === key && JiTA.ui.simReportsMode; });\n', '']
];
let allRed = true;
muts.forEach(([h, name, a, b]) => {
    if (src.split(a).length !== 2) { console.log('ANCHOR ' + (src.split(a).length - 1) + 'x: ' + name); allRed = false; return; }
    fs.writeFileSync('mutls.js', src.replace(a, () => b));
    let out = '', crashed = false;
    try { out = execSync('node ' + h, { env: Object.assign({}, process.env, { JITA_SRC: 'mutls.js' }), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 60000 }); }
    catch (e) { out = e.stdout || ''; crashed = !(/FAILURE/.test(out) || require('./finished').finished(out)); }
    const fails = out.split('\n').filter((l) => /^  FAIL  /.test(l));
    const red = crashed || fails.length > 0 || /FAILURE/.test(out);
    if (!red) { allRed = false; }
    console.log((red ? 'RED   ' : 'GREEN ') + h.replace('-check.js', '') + '  ' + name + '  (' + fails.length + (crashed ? ', crashed' : '') + ')' +
        (fails[0] ? '  e.g.' + fails[0].replace(/^  FAIL /, '').slice(0, 90) : ''));
});
if (fs.existsSync('mutls.js')) { fs.unlinkSync('mutls.js'); }
console.log(allRed ? '\nevery mutation caught' : '\nSOME MUTATION SURVIVED');
