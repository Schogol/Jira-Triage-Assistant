// mutate-translate.js - breaks each translate-pass fix (v3.38.26) and requires translate-check to go red. A crashed
// harness counts as red.
const fs = require('fs');
const { execSync } = require('child_process');
const src = fs.readFileSync(process.env.JITA_SRC || require('path').join(__dirname, '..', 'JiTA.user.js'), 'utf8').replace(/\r\n/g, '\n');
const H = 'translate-check.js';
const muts = [
    [H, 'a failed write ends the lane', "                            return JiTA.db.updateRecord(item.key, apply).then(null, function (e) {\n                                JiTA.log('[JiTA] translate: could not store ' + item.key + ':', e && e.message || e);\n                            }).then(function () {",
        '                            return JiTA.db.updateRecord(item.key, apply).then(function () {'],
    [H, 'a refusing endpoint is retried forever', '                                if (backoff >= JiTA.translate.BACKOFF_MAX && ++capped >= JiTA.translate.MAX_CAPPED) {', '                                if (false) {'],
    [H, 'the lane gives up before the cap', '                                if (backoff >= JiTA.translate.BACKOFF_MAX && ++capped >= JiTA.translate.MAX_CAPPED) {', '                                if (++capped >= JiTA.translate.MAX_CAPPED) {'],
    [H, 'a success does not reset the count', '                            backoff = JiTA.translate.BACKOFF0; capped = 0;', '                            backoff = JiTA.translate.BACKOFF0;'],
    [H, "the pass's progress is not in the toast", "JiTA.ui.work('translate', 'Translating foreign reports… '", "JiTA.ui.work('x', 'Translating foreign reports… '"],
    [H, "a pass that translated does not say how many", "if (JiTA.ui && JiTA.ui.workDone) { JiTA.ui.workDone('translate', 'Translated ' + translated", "if (false) { JiTA.ui.workDone('translate', 'Translated ' + translated"],
    [H, "a pass that ends leaves its progress in the toast", "var over = function () { JiTA.translate._running = null; if (JiTA.ui && JiTA.ui.workDone) { JiTA.ui.workDone('translate'); } };", "var over = function () { JiTA.translate._running = null; };"],
    [H, "a failed pass leaves its progress in the toast", "run.then(over, function (e) { over(); JiTA.log(", "run.then(over, function (e) { JiTA.translate._running = null; JiTA.log("],
    // ---- an answer left mostly untranslated (v3.58.5) ----
    [H, 'an answer left mostly untranslated is taken as it is', '        if (r && r.text !== null && jitaTxMostlyLeft(r.text)) {', '        if (false) {'],
    [H, "the other endpoint's answer kept though it leaves more", 'var other = !!(r2 && r2.text !== null && jitaTxLeft(r2.text) < jitaTxLeft(r.text));', 'var other = !!(r2 && r2.text !== null);'],
    [H, 'a failed other endpoint taken for an answer', 'var other = !!(r2 && r2.text !== null && jitaTxLeft(r2.text) <', 'var other = !!(r2 && jitaTxLeft(r2.text) <'],
    [H, 'the on-demand translator takes it as it is', '        if (out !== null && jitaTxMostlyLeft(out)) {', '        if (false) {'],
    [H, "the on-demand translator keeps the other's though it leaves more", '(o2 !== null && jitaTxLeft(o2) < jitaTxLeft(out)) ? o2 : out', 'o2 !== null ? o2 : out'],
    [H, 'exactly the limit counts as mostly untranslated', 'function jitaTxMostlyLeft(s) { return jitaTxLeft(s) > JITA_TX_LEFT; }', 'function jitaTxMostlyLeft(s) { return jitaTxLeft(s) >= JITA_TX_LEFT; }'],
    [H, 'Latin letters count as left untranslated', '[\\p{Script=Cyrillic}\\p{Script=Han}', '[\\p{Script=Latin}\\p{Script=Cyrillic}\\p{Script=Han}'],
    [H, 'spaces and signs count as letters', "letters = t.match(/\\p{L}/gu);", "letters = t.match(/./gu);"],
    [H, 'a stored translation never asked again', '                if (r.lang) { if (JiTA.translate._again(r)) { again.push(r); } continue; }', '                if (r.lang) { continue; }'],
    [H, 'a translation not marked as checked', 'cc.enText = en; cc.txv = JiTA.translate.V; cc.embedding', 'cc.enText = en; cc.embedding'],
    [H, 'a checked translation asked again', ' && (r.txv || 1) < JiTA.translate.V && jitaTxMostlyLeft(r.enText);', ' && jitaTxMostlyLeft(r.enText);'],
    [H, 'a pass with only stored ones to ask again does nothing', 'if (!candidates.length && !again.length) { return; }', 'if (!candidates.length) { return; }'],
    [H, 'a pass with nothing new still classifies', 'Promise.resolve(candidates.length ? classify() : null)', 'Promise.resolve(classify())']
];
let allRed = true;
muts.forEach(([h, name, a, b]) => {
    if (src.split(a).length !== 2) { console.log('ANCHOR ' + (src.split(a).length - 1) + 'x: ' + name); allRed = false; return; }
    fs.writeFileSync('mutd.js', src.replace(a, () => b));
    let out = '', crashed = false;
    try { out = execSync('node ' + h, { env: Object.assign({}, process.env, { JITA_SRC: 'mutd.js' }), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 60000 }); }
    catch (e) { out = e.stdout || ''; crashed = !(/FAILURE/.test(out) || require('./finished').finished(out)); }
    const fails = out.split('\n').filter((l) => /^  FAIL  /.test(l));
    const red = crashed || fails.length > 0 || /FAILURE/.test(out);
    if (!red) { allRed = false; }
    console.log((red ? 'RED   ' : 'GREEN ') + h.replace('-check.js', '') + '  ' + name + '  (' + fails.length + (crashed ? ', crashed' : '') + ')' +
        (fails[0] ? '  e.g.' + fails[0].replace(/^  FAIL /, '').slice(0, 90) : ''));
});
if (fs.existsSync('mutd.js')) { fs.unlinkSync('mutd.js'); }
console.log(allRed ? '\nevery mutation caught' : '\nSOME MUTATION SURVIVED');
