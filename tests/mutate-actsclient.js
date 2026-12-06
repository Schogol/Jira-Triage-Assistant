// mutate-actsclient.js - breaks each guard of Player actions' rows of what happened to the client (v3.66.0) and requires
// actsclient-check to go red. A crashed harness counts as red.
const fs = require('fs');
const { execSync } = require('child_process');
const src = fs.readFileSync(process.env.JITA_SRC || require('path').join(__dirname, '..', 'JiTA.user.js'), 'utf8').replace(/\r\n/g, '\n');
const H = 'actsclient-check.js', TMP = 'mutac.js';
const muts = [
    // ---- logs.txt ----
    [H, 'a slice under 5 s is a row', '            if (!j || !(Number(j.time) >= A.SLICE)) { return true; }', '            if (!j) { return true; }'],
    [H, 'two lines of one slice are two rows', '            if (near(st.slice, 2000)) {', '            if (false) {'],
    [H, 'a slice in the client\'s first 2 minutes is a row', "(q.a === 'Started the client' && r.t >= q.t && r.t - q.t <= 120000) || ", ''],
    [H, 'a slice just after a session change is a row', ' || (A.SLICE_AFTER.test(q.a) && Math.abs(r.t - q.t) <= 45000)', ''],
    [H, 'a slice at a gap in processHealth.txt is no freeze', '            var gap = rows.filter(function (q) { return q.gap && !q.gone && q.gap[0] <= r.t && q.gap[1] >= r.t - r.slice; })[0];', '            var gap = null;'],
    [H, 'a freeze keeps its gap as a row of its own', '                gap.gone = true;\n', ''],
    [H, 'each wait on the server is a row of its own', '            if (!near(w, 15 * 60000)) {', '            if (true) {'],
    [H, 'a refused session change does not say what it was', "            if (r[1] && r[1] !== 'callable') { st.soon.x = 'Too soon after the last one: ' + r[1]; }\n", ''],
    [H, 'a refused session change is named "callable"', "if (r[1] && r[1] !== 'callable') {", 'if (r[1]) {'],
    [H, 'a session replaced is two rows', 'return near(st.sid, 2000) ? add(st.sid) :', 'return false ? add(st.sid) :'],
    [H, 'chat lost is two rows', 'return near(st.chat, 2000) ? add(st.chat) :', 'return false ? add(st.chat) :'],
    [H, 'VSync is said the other way round', "var vs = r[4] === 'one' ? 'VSync on' : r[4] === 'immediate' ? 'VSync off'", "var vs = r[4] === 'one' ? 'VSync off' : r[4] === 'immediate' ? 'VSync on'"],
    [H, 'the display leaves out another adapter', "(r[2] !== '0' ? ', adapter ' + r[2] : '')", "''"],
    [H, 'the display leaves out a maximized window', "(r[7] === 'maximized' ? ', maximized' : '')", "''"],
    [H, 'a graphics device reset does not say how long it took', "if (/Completed Successfully/.test(r[1])) { st.reset.x = 'Took ' + A._dur((t - st.reset.t) / 1000); st.reset = null; }", 'if (/Completed Successfully/.test(r[1])) { st.reset = null; }'],
    [H, 'a graphics device reset does not say why', "            else if (/Display Mode Changed/.test(r[1])) { st.reset.hint = 'Because the display mode changed.'; }\n", ''],
    [H, 'a lock\'s time is not read', "row('Tasklets blocked on a lock', 'For ' + A._dur(Number(r[1])));", "row('Tasklets blocked on a lock', '');"],
    // ---- methodcalls.txt ----
    [H, 'a call under 5 s is slow', 'SLOW: 5000,', 'SLOW: 4000,'],
    [H, 'a target lock\'s call is slow', "SLOW_SKIP: ['AddTarget', 'DoAction', 'charUnboundMgr::SelectCharacterID'],", "SLOW_SKIP: ['DoAction', 'charUnboundMgr::SelectCharacterID'],"],
    [H, 'selecting a character is slow', "SLOW_SKIP: ['AddTarget', 'DoAction', 'charUnboundMgr::SelectCharacterID'],", "SLOW_SKIP: ['AddTarget', 'DoAction'],"],
    [H, 'a call the server made counts as slow', ' && !c.server && A.SLOW_SKIP', ' && A.SLOW_SKIP'],
    [H, 'slow calls of the same moment are rows of their own', '            if (p && p.slow && c.t - p.t <= 2000) {', '            if (false) {'],
    [H, 'calls the server made to the client are not read', '            else if (kind === SERVER && base.indexOf(OBJ) !== 0) { name = base; }   // a call the server made to the client\n', ''],
    [H, 'an agent\'s yes or no says nothing of the answer', "var x = c.name === 'agents::YesNo' ? 'Answered after ' + A._dur(c.ms / 1000) : '';", "var x = '';"],
    [H, 'a listed call that was slow does not say so', "x || (slow ? slow.charAt(0).toUpperCase() + slow.slice(1) : '')", 'x'],
    // ---- processHealth.txt ----
    [H, 'a gap of 50 s between samples is none', 'HEALTH_GAP: 30000,', 'HEALTH_GAP: 60000,'],
    [H, 'a low frame rate in the client\'s first 30 s is a row', ' && s.t - H[0].t >= A.HEALTH_START;', ';'],
    [H, 'a good sample splits a spell of low frame rate', 'FPS_JOIN: 60000,', 'FPS_JOIN: 10000,'],
    [H, 'two spells of low frame rate far apart are one', '            if (low && run && s.t - run.end2 > A.FPS_JOIN) { run = null; }   // a spell of low frame rate: one row, a few good samples in it or not\n', ''],
    [H, 'every change of time dilation is a row', '(tidi === null || Math.abs(s.tidi - tidi) >= A.TIDI_STEP)', '(true)'],
    [H, 'the end of time dilation is not said', "ev.push(A._row(s.t, 'ctx', 'Time dilation ended', Math.round(s.tidi * 100) + ' %', null));", "ev.push(A._row(s.t, 'ctx', 'Time dilation', Math.round(s.tidi * 100) + ' %', null));"],
    [H, 'processHealth.txt does not date the list', 'base = A._base(L, C.length ? C : H)', 'base = A._base(L, C)'],
    [H, 'nothing marks where processHealth.txt starts', '        if (out.ph && others.length && out.phFrom < Math.min.apply(null, others)) {', '        if (false) {'],
    [H, 'a processHealth.txt line in a hover is not read by its parts', "        var msg = s.say || (mc ? (c[1] || '') : c.slice(3).join('\\t'));", "        var msg = (mc ? (c[1] || '') : c.slice(3).join('\\t'));"],
    [H, 'the top bar leaves out processHealth.txt', "        if (b.ph) { src.push('processHealth.txt ' + A._time(b.phFrom) + ' to ' + A._time(b.phTo)); }\n", ''],
    [H, 'Copy leaves out processHealth.txt', "data.ph && 'processHealth.txt'", 'false'],
    [H, 'an archive with only processHealth.txt holds nothing', 'var none = !b.logs && !b.mc && !b.ph ?', 'var none = !b.logs && !b.mc ?'],
    // ---- outstandingcalls.txt, lastcrashes.txt ----
    [H, 'a call with no answer is listed twice', "            if (m[8] !== 'RemoteServiceCall' && !/^ObjectCall/.test(m[8])) { return; }\n", ''],
    [H, 'a call with no answer does not say how long it waited', "(until > t ? ', ' + A._dur((until - t) / 1000) : '')", "''"],
    [H, 'an earlier crash is a row', 'if (from === null || t < from - 60000) {', 'if (from === null) {'],
    [H, 'a crash does not say the client started again', '            var next = starts.filter(function (s) { return s >= t && s - t <= 3600000; })[0];', '            var next = null;'],
    [H, 'the earlier crashes are not newest first', '            before.sort(function (a, b) { return b.t - a.t; });\n', ''],
    [H, 'the lastcrashes.txt is not read', "FILES: ['logs.txt', 'methodcalls.txt', 'processHealth.txt', 'outstandingcalls.txt', 'lastcrashes.txt'],", "FILES: ['logs.txt', 'methodcalls.txt', 'processHealth.txt', 'outstandingcalls.txt'],"],
    // ---- the lines of the three files ----
    [H, 'an outstandingcalls.txt line\'s time is the whole line', "/^(outstandingcalls|lastcrashes)\\.txt$/.test(s.f) ? l.split(' - ')[0] : ", ''],
    [H, 'a lastcrashes.txt line\'s time is cut', "return s.f === 'logs.txt' || s.f === 'lastcrashes.txt' ? c0 : c0.slice(-8);", "return s.f === 'logs.txt' ? c0 : c0.slice(-8);"],
    [H, 'the processHealth.txt view is not known', "ph: 'processHealth.txt', oc:", 'oc:']
];
let allRed = true;
try {
    execSync('node ' + H, { env: Object.assign({}, process.env, { JITA_SRC: process.env.JITA_SRC || require('path').join(__dirname, '..', 'JiTA.user.js') }), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 60000 });
} catch (e) {
    console.log('BASELINE ' + H + ' does not pass on the unbroken script, so no breakage below can count: ' + String((e.stdout || '').split('\n').filter((l) => /FAIL|Error/.test(l))[0] || e.message).slice(0, 160));
    allRed = false;
}
muts.forEach(([h, name, a, b]) => {
    if (src.split(a).length !== 2) { console.log('ANCHOR ' + (src.split(a).length - 1) + 'x: ' + name); allRed = false; return; }
    fs.writeFileSync(TMP, src.replace(a, () => b));
    let out = '', crashed = false;
    try { out = execSync('node ' + h, { env: Object.assign({}, process.env, { JITA_SRC: TMP }), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 60000 }); }
    catch (e) { out = e.stdout || ''; crashed = !/FAILURE|^  FAIL  /m.test(out); }
    const fails = out.split('\n').filter((l) => /^  FAIL  /.test(l));
    const red = crashed || fails.length > 0 || /FAILURE/.test(out);
    if (!red) { allRed = false; }
    console.log((red ? 'RED   ' : 'GREEN ') + name + '  (' + fails.length + ' failing' + (crashed ? ', crashed' : '') + ')' + (fails[0] ? '  e.g.' + fails[0].replace(/^  FAIL /, '').slice(0, 90) : ''));
});
if (fs.existsSync(TMP)) { fs.unlinkSync(TMP); }
console.log(allRed ? '\nevery mutation caught' : '\nSOME MUTATION SURVIVED');
