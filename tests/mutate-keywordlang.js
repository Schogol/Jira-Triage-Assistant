// mutate-keywordlang.js - breaks each part of keyword matching in any language (v3.59.0) and requires keywordlang-check
// (or panelattach-check, for what getIssueText leaves) to go red. A crashed harness counts as red.
const fs = require('fs');
const { execSync } = require('child_process');
const src = fs.readFileSync(process.env.JITA_SRC || require('path').join(__dirname, '..', 'JiTA.user.js'), 'utf8').replace(/\r\n/g, '\n');
const H = 'keywordlang-check.js', P = 'panelattach-check.js';
const muts = [
    // ---- the tokenizer ----
    [H, 'only a-z and 0-9 kept again', String.raw`.replace(/[^\p{L}\p{N}\s]+/gu, ' ')`, String.raw`.replace(/[^a-z0-9\s]+/g, ' ')`],
    [H, 'a Chinese run not cut from the Latin word it touches', ".replace(CJK_RUN, ' $& ')", ''],
    [H, 'Chinese not cut into two-character words', '            if (CJK_WORD.test(t)) {', '            if (false) {'],
    [H, 'two-character words cut by UTF-16 unit', '                var cs = Array.from(t);', "                var cs = t.split('');"],
    [H, 'a single Chinese character dropped', '                if (cs.length === 1) { out.push(t); }\n', ''],
    [H, 'the katakana long vowel mark splits its word', String.raw`var CJK_RUN = /[\p{scx=Han}\p{scx=Hiragana}\p{scx=Katakana}\p{scx=Hangul}]+/gu`, String.raw`var CJK_RUN = /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}]+/gu`],
    [H, 'Korean left whole', String.raw`\p{scx=Katakana}\p{scx=Hangul}]+/gu`, String.raw`\p{scx=Katakana}]+/gu`],
    // ---- a translated report's index entry ----
    [H, 'a translated report\'s own words not indexed', '        if (rec && rec.enText) {\n            var have = {}', '        if (false) {\n            var have = {}'],
    [H, 'a word the two share counted twice', '            for (var j = 0; j < own.length; j++) { if (!have[own[j]]) { toks.push(own[j]); } }', '            for (var j = 0; j < own.length; j++) { toks.push(own[j]); }'],
    [H, 'its own words lengthen it', '            totalLen += kt.len;', '            totalLen += toks.length;'],
    [H, 'its own words lengthen its entry', 'tf: tf, len: kt.len, hay:', 'tf: tf, len: toks.length, hay:'],
    [H, 'its own words put ahead of its translation\'s', '        return { toks: toks, len: len };', '        return { toks: toks.slice(len).concat(toks.slice(0, len)), len: len };'],
    // ---- the query ----
    [H, 'the defect ranking asks without the wording', "        text = JiTA.rank._kwQuery(text, excludeKey);\n        if (JiTA.worker && JiTA.worker.usable()) {\n            return JiTA.rank._workerKeyword(text, 'defects'",
        "        if (JiTA.worker && JiTA.worker.usable()) {\n            return JiTA.rank._workerKeyword(text, 'defects'"],
    [H, 'the open-report ranking asks without the wording', "        text = JiTA.rank._kwQuery(text, excludeKey);\n        if (JiTA.worker && JiTA.worker.usable()) {\n            return JiTA.rank._workerKeyword(text, 'ebr'",
        "        if (JiTA.worker && JiTA.worker.usable()) {\n            return JiTA.rank._workerKeyword(text, 'ebr'"],
    [H, 'another report\'s wording taken', '(w && key && w.key === key && w.en === text && w.own)', '(w && w.en === text && w.own)'],
    [H, 'the wording taken for another text', '(w && key && w.key === key && w.en === text && w.own)', '(w && key && w.key === key && w.own)'],
    [H, 'the embedding asked with the wording too', 'return JiTA.rank._workerSemantic(text, scope, key, filterTerms).then(function (cands) {',
        'return JiTA.rank._workerSemantic(JiTA.rank._kwQuery(text, key), scope, key, filterTerms).then(function (cands) {'],
    // ---- what getIssueText leaves ----
    [P, 'a translation handed out leaves no wording', 'var said = function (en, own) { JiTA.rank._wording = { key: key, en: en, own: own }; return en; };', 'var said = function (en) { return en; };'],
    [P, 'a cached translation loses the wording', 'JiTA.ui._qtx = { key: key, text: out.en, own: t };', 'JiTA.ui._qtx = { key: key, text: out.en };'],
    [P, 'a stored translation leaves the wording uncleaned', 'return said(rec.enText, JiTA.util.cleanForCompare(rec.summary, rec.description));', "return said(rec.enText, rec.summary + ' ' + rec.description);"]
];
let allRed = true;
muts.forEach(([h, name, a, b]) => {
    if (src.split(a).length !== 2) { console.log('ANCHOR ' + (src.split(a).length - 1) + 'x: ' + name); allRed = false; return; }
    fs.writeFileSync('mutkl.js', src.replace(a, () => b));
    let out = '', crashed = false;
    try { out = execSync('node ' + h, { env: Object.assign({}, process.env, { JITA_SRC: 'mutkl.js' }), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 60000 }); }
    catch (e) { out = e.stdout || ''; crashed = !(/FAILURE/.test(out) || require('./finished').finished(out)); }
    const fails = out.split('\n').filter((l) => /^  FAIL  /.test(l));
    const red = crashed || fails.length > 0 || /FAILURE/.test(out);
    if (!red) { allRed = false; }
    console.log((red ? 'RED   ' : 'GREEN ') + h.replace('-check.js', '') + '  ' + name + '  (' + fails.length + (crashed ? ', crashed' : '') + ')' +
        (fails[0] ? '  e.g.' + fails[0].replace(/^  FAIL /, '').slice(0, 90) : ''));
});
if (fs.existsSync('mutkl.js')) { fs.unlinkSync('mutkl.js'); }
console.log(allRed ? '\nevery mutation caught' : '\nSOME MUTATION SURVIVED');
