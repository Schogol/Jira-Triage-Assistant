// keywordlang-check.js - keyword matching in any language (v3.59.0, from the Jira mirror's non-English handover).
//  - the tokenizer keeps the letters and digits of every script (it kept only a-z and 0-9, so an untranslated report had
//    no words at all), cuts Chinese, Japanese and Korean into overlapping two-character words, and cuts English as before
//  - a translated report's index entry also holds the words of its own wording that its translation lacks, without
//    lengthening it: an English query ranks it exactly as before, a query in its language finds it by those words
//  - a report ranked by its translation queries with its own wording as well (JiTA.rank._kwQuery), for the keyword
//    ranking only: the embedding is asked the translation alone
'use strict';
const S = require('./source');
const src = S.load();
const SH = S.shared(src);

let fail = 0;
const ok = (n, c, x) => { console.log((c ? '  PASS  ' : '  FAIL  ') + n + (c ? '' : '  -> ' + (x || ''))); if (!c) fail++; };
const J = JSON.stringify;
const T = SH.tokenize;

// ================= the tokenizer =================
// What it did before, for English: a-z and 0-9 only.
const STOP = SH.STOP;
const before = (text) => (text || '').toLowerCase().replace(/[^a-z0-9\s]+/g, ' ').split(/\s+/).filter((t) => t.length >= 2 && !STOP[t]);
const ENGLISH = ["The Rifter's shield (x2) won't load: error #42!", 'Market window shows ISK 1,234.56 - then crashes [EVE-17]', 'KeyError: 2 in ship_fitting.py; see EBR-73718',
    'UI scaling at 125% breaks the Overview / Drone bay tabs', 'a b c de fgh'];
const offEn = ENGLISH.filter((t) => J(T(t)) !== J(before(t)));
ok('English is cut exactly as before: lowercased, signs out, stop words and one-letter words dropped', !offEn.length && J(T(ENGLISH[0])) === J(['rifter', 'shield', 'x2', 'won', 'load', 'error', '42']),
    offEn.map((t) => J(T(t))).join(' | '));
ok('Cyrillic words are kept', J(T('Корабль взрывается при стыковке')) === J(['корабль', 'взрывается', 'при', 'стыковке']), J(T('Корабль взрывается при стыковке')));
ok('...and accented Latin ones whole', J(T('Größe ändern über Café')) === J(['größe', 'ändern', 'über', 'café']), J(T('Größe ändern über Café')));
ok('Chinese is cut into overlapping two-character words', J(T('装备无法装配')) === J(['装备', '备无', '无法', '法装', '装配']), J(T('装备无法装配')));
ok('...the long vowel mark of katakana staying inside its word', J(T('サーバーに接続')) === J(['サー', 'ーバ', 'バー', 'ーに', 'に接', '接続']), J(T('サーバーに接続')));
ok('...a sign ending a run', J(T('装备、无法。')) === J(['装备', '无法']), J(T('装备、无法。')));
ok('...a run cut from the Latin word it touches', J(T('Rifter船体破损')) === J(['rifter', '船体', '体破', '破损']), J(T('Rifter船体破损')));
ok('...a single character being a word of its own', J(T('PLEX 1个')) === J(['plex', '个']), J(T('PLEX 1个')));
ok('...and a character outside the basic plane counted as one, not two halves', J(T('\u{20000}\u{20001}\u{20002}')) === J(['\u{20000}\u{20001}', '\u{20001}\u{20002}']), J(T('\u{20000}\u{20001}\u{20002}')));
ok('Korean is cut the same way, its particles inside the word', J(T('함선이 폭발')) === J(['함선', '선이', '폭발']), J(T('함선이 폭발')));
ok('...and cut from the Latin word it touches', J(T('EVE함선이')) === J(['eve', '함선', '선이']), J(T('EVE함선이')));
ok('nothing is nothing', J(T(null)) === '[]' && J(T('')) === '[]' && J(T('!!! ... ---')) === '[]');

// ================= a translated report's index entry =================
const clean = SH.cleanForCompare;
const rec = (key, summary, en) => ({ key: key, project: 'EBR', status: 'Open', summary: summary, description: '', enText: en === undefined ? null : clean(en, '') });
const A = rec('EBR-1', 'Ship explodes when docking');                                          // English
const B = rec('EBR-2', 'Корабль взрывается при стыковке', 'Ship explodes when docking');         // Russian, the same English
const C = rec('EBR-3', 'Рынок не открывается', 'Market does not open');                          // Russian, another bug
const E = { key: 'EBR-5', project: 'EBR', status: 'Open', summary: 'Окно рынка не открывается вообще', description: '' };   // Russian, not translated yet
const kb = SH.keywordTokens(B), en = T(B.enText);
ok('a translated report is indexed by its translation\'s words, then its own wording\'s', kb.len === en.length && J(kb.toks.slice(0, kb.len)) === J(en) &&
    J(kb.toks.slice(kb.len)) === J(T(clean(B.summary, B.description))), J(kb));
const R = rec('EBR-6', 'Rifter взрывается', 'Rifter explodes'), kr = SH.keywordTokens(R);
ok('...a word the two share taken once, from the translation', kr.toks.filter((t) => t === 'rifter').length === 2 && kr.toks.slice(kr.len).indexOf('rifter') < 0, J(kr));
ok('...while an English report is indexed by its text alone, as before', J(SH.keywordTokens(A)) === J({ toks: T(SH.effectiveText(A)), len: T(SH.effectiveText(A)).length }));
const idx = SH.keywordIndex([A, B, C, E], (r) => r.project === 'EBR');
const docOf = (k) => idx.docs.filter((d) => d.key === k)[0];
ok('...and its own words do not lengthen it: its length is its translation\'s', docOf('EBR-2').len === docOf('EBR-1').len && idx.avgdl === [A, B, C, E].reduce((n, r) => n + T(SH.effectiveText(r)).length, 0) / 4,
    docOf('EBR-2').len + ' / ' + docOf('EBR-1').len + ' / ' + idx.avgdl);

// ================= ranking =================
const scoreOf = (res, k) => (res.filter((r) => r.key === k)[0] || {}).score;
const enQ = clean('Ship blows up when docking at a station', '');
let res = SH.bm25Score(idx, enQ, null, 10);
ok('an English query ranks a translated report exactly as the English one with the same translation', scoreOf(res, 'EBR-1') > 0 && scoreOf(res, 'EBR-1') === scoreOf(res, 'EBR-2'), J(res));
const ownQ = clean('Корабль взрывается при стыковке со станцией', '');
res = SH.bm25Score(idx, enQ + '\n' + ownQ, null, 10);
ok('a Russian report\'s query, its translation and its own wording, puts the Russian report with the same words first', res[0].key === 'EBR-2' && res[0].score > scoreOf(res, 'EBR-1'), J(res.map((r) => r.key + ':' + r.score.toFixed(2))));
res = SH.bm25Score(idx, clean('Рынок не открывается', ''), null, 10);
ok('a report not translated yet is found by its own words, as a translated one is by the words its translation lacks', J(res.map((r) => r.key).sort()) === J(['EBR-3', 'EBR-5']), J(res));

// ================= the query =================
global.JiTA = { rank: {}, worker: { usable: () => false }, TOP_N: 10 };
Object.assign(JiTA.rank, eval(S.members(src, 'JiTA.rank', ['_wording', '_kwQuery', 'suggest', 'suggestEbr'])));
const K = JiTA.rank;
ok('no report\'s wording left: the query is the text', K._wording === null && K._kwQuery('x', 'EBR-4') === 'x');
K._wording = { key: 'EBR-4', en: enQ, own: ownQ };
ok('a report ranked by its translation queries with its own wording as well', K._kwQuery(enQ, 'EBR-4') === enQ + '\n' + ownQ);
ok('...not another report\'s, nor another text\'s', K._kwQuery(enQ, 'EBR-9') === enQ && K._kwQuery('other text', 'EBR-4') === 'other text' && K._kwQuery(enQ, null) === enQ);
K._wording = { key: 'EBR-4', en: enQ, own: '' };
ok('...and an empty wording adds nothing', K._kwQuery(enQ, 'EBR-4') === enQ);
K._wording = { key: 'EBR-4', en: enQ, own: ownQ };
const seen = [];
K._suggestLocal = (t) => { seen.push('defects:' + t); return Promise.resolve([]); };
K._suggestEbrLocal = (t) => { seen.push('ebr:' + t); return Promise.resolve([]); };
K._workerKeyword = (t, scope) => { seen.push('worker ' + scope + ':' + t); return Promise.resolve([]); };
K._gateScored = (c) => c;
(async () => {
    await K.suggest(enQ, 'EBR-4');
    await K.suggestEbr(enQ, 'EBR-4');
    JiTA.worker.usable = () => true;
    await K.suggest(enQ, 'EBR-4');
    await K.suggestEbr(enQ, 'EBR-4');
    ok('the keyword rankings ask with it, in the tab and in the worker, for defects and for open reports', J(seen) === J(['defects:' + enQ + '\n' + ownQ, 'ebr:' + enQ + '\n' + ownQ,
        'worker defects:' + enQ + '\n' + ownQ, 'worker ebr:' + enQ + '\n' + ownQ]), J(seen));
    const hy = /\nJiTA\.rank\._hybridResults = function[\s\S]*?\n\};\n/.exec(src)[0], sem = /\nJiTA\.rank\._workerSemantic = function[\s\S]*?\n\};\n/.exec(src)[0];
    ok('...while the embedding is asked the translation alone', /JiTA\.rank\._workerSemantic\(text, scope, key, filterTerms\)/.test(hy) && /bmFn\(text, key,/.test(hy) && !/_kwQuery/.test(hy + sem));

    console.log('\n' + (fail ? fail + ' FAILURE(S)' : 'keyword language checks passed.'));
    process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(2); });
