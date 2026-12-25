// mutate-gmtag.js - breaks, one at a time, what puts the GM tag on a report (v3.72.0): the weights, their offset and the
// cut, what a report's wording says it asks for (every way each kind is told, dropped in turn), the score, the ranking
// worker's answer, and the detail view's side: what a card shows, when the worker is asked, an answer come late.
// Requires gmtag-check.js to go red. A crashed harness counts as red, and so does one that ends without its closing line.
const fs = require('fs');
const { execSync } = require('child_process');
const { finished } = require('./finished');
const src = fs.readFileSync((process.env.JITA_SRC || require('path').join(__dirname, '..', 'JiTA.user.js')), 'utf8').replace(/\r\n/g, '\n');
const TAIL = "-0.1797, -3.024, -1.0048";   // the end of the weights
const FOR = "return { MODEL: G.MODEL, CUT: G.CUT, B: G.B, W: G.W, FAMILIES: G.FAMILIES.map(function (f) { return [f[0], f[1].source]; }) };";
const TITLE = "return 'Reads like a GM ticket' + (reason ? ' (' + reason + ')' : '');";
const NOVEC = "if (!vec || !G || !G.W || vec.length !== G.W.length) { return null; }";
const DOT = "for (var i = 0; i < vec.length; i++) { s += G.W[i] * vec[i]; }";
const FAM = "if (new RegExp(fams[i][1], 'i').test(text || '')) { return fams[i][0]; }";
const MODEL = "if (!G || G.MODEL !== cfg.MODEL_VERSION) { return { results: out }; }";
const WANT = "(payload.keys || []).forEach(function (k) { want[k] = true; });\n        vecCache.ebr.forEach(function (e) {\n            if (!want[e.key]) { return; }";
const NAMED = "if (s !== null && s >= G.CUT) { out[e.key] = SH.gmReason(e.hay, G); }";
const OF = "return (!it.done && Object.prototype.hasOwnProperty.call(G, it.key)) ? G[it.key] : null;";
const KEYS = "var keys = D._issues.filter(function (it) { return /^EBR-/.test(it.key) && !it.done; }).map(function (it) { return it.key; });";
const WHEN = "if (!D._mounted || !keys.length || !JiTA.worker.usable()) { return Promise.resolve(false); }";
const CALL = "return Promise.resolve().then(function () { return JiTA.worker.call('gmMarks', { keys: keys }); }).then(function (d) {";
const LATE = "if (seq !== D._gmSeq || !D._mounted) { return false; }";
const NOW = "var now = has.call(got, k) ? String(got[k] || '') : null, was = has.call(D._gm, k) ? D._gm[k] : null;";
const KEEP = "if (now === null) { delete D._gm[k]; } else { D._gm[k] = now; }";
const TAG = "var tag = D._el('span', 'jdv-gm', 'GM');";

// The kinds of asking, as the script has them: one line each, ['name', /pattern/]. Every way a kind is told (the
// pattern's alternatives, and for a pattern that is one group, the group's) is dropped in turn.
const famLines = src.split('\n').filter((l) => /^ {8}\['[^']+', \/.*\/\],?$/.test(l));
const parts = (re) => {   // the alternatives of a pattern, split at the | that stand in no group and no class
    const out = [];
    let depth = 0, cls = false, from = 0;
    for (let i = 0; i < re.length; i++) {
        const ch = re[i];
        if (ch === '\\') { i++; continue; }
        if (cls) { if (ch === ']') { cls = false; } continue; }
        if (ch === '[') { cls = true; } else if (ch === '(') { depth++; } else if (ch === ')') { depth--; } else if (ch === '|' && depth === 0) { out.push(re.slice(from, i)); from = i + 1; }
    }
    out.push(re.slice(from));
    return out;
};
const famMuts = [];
famLines.forEach((line) => {
    const m = /^( {8}\['([^']+)', \/)(.*)(\/\],?)$/.exec(line), name = m[2];
    let alts = parts(m[3]), head = m[1], tail = m[4];
    const group = alts.length === 1 && /^(\\b\(\?:)(.*)(\)\\b)$/.exec(alts[0]);
    if (group) { alts = parts(group[2]); head += group[1]; tail = group[3] + tail; }
    alts.forEach((alt, i) => {
        famMuts.push(['"' + name + '" is no longer told by ' + alt.slice(0, 50), line, head + alts.filter((a, k) => k !== i).join('|') + tail]);
    });
    famMuts.push(['"' + name + '" goes by another name', line, line.replace("['" + name + "'", "['" + name + " or so'")]);
});
for (let i = 0; i + 1 < famLines.length; i++) {
    const a = famLines[i], b = famLines[i + 1], comma = (l) => l.replace(/,?$/, ',');
    const last = i + 2 === famLines.length;   // the last line has no comma: the two keep their places' commas
    famMuts.push(['kind ' + (i + 2) + ' is asked before kind ' + (i + 1), a + '\n' + b, (last ? comma(b) : b) + '\n' + (last ? a.replace(/,$/, '') : a)]);
}
famMuts.push(['a kind is left out', famLines[2] + '\n', '']);

const muts = [
    // the constant
    ['the weights are said to be another model\'s', "    MODEL: 'gte-small-v6-tx',\n    CUT: 0.3,", "    MODEL: 'gte-small-v5',\n    CUT: 0.3,"],
    ['the cut is lower', "    CUT: 0.3,\n    B: -3.2129,", "    CUT: 0.2,\n    B: -3.2129,"],
    ['the cut is higher', "    CUT: 0.3,\n    B: -3.2129,", "    CUT: 0.4,\n    B: -3.2129,"],
    ['the cut is back where it was before v3.72.4', "    CUT: 0.3,\n    B: -3.2129,", "    CUT: 0.5,\n    B: -3.2129,"],
    ['the offset is off by a hundredth', "    B: -3.2129,\n    W: [", "    B: -3.2029,\n    W: ["],
    ['the offset has the other sign', "    B: -3.2129,\n    W: [", "    B: 3.2129,\n    W: ["],
    ['a weight is off by a thousandth', TAIL, "-0.1797, -3.025, -1.0048"],
    ['a weight is lost', TAIL, "-0.1797, -1.0048"],
    ['a weight stands twice', TAIL, "-0.1797, -3.024, -3.024, -1.0048"],
    ['two weights changed places', TAIL, "-3.024, -0.1797, -1.0048"],
    ['a weight has the other sign', TAIL, "-0.1797, 3.024, -1.0048"],
    ['the worker is not told the model', FOR, FOR.replace("MODEL: G.MODEL, ", '')],
    ['...nor the cut', FOR, FOR.replace("CUT: G.CUT, ", '')],
    ['...nor the offset', FOR, FOR.replace("B: G.B, ", '')],
    ['...nor the weights', FOR, FOR.replace("W: G.W, ", '')],
    ['the worker is sent patterns, which do not arrive', FOR, FOR.replace("f[1].source", "f[1]")],
    ['the worker gets the kinds without their names', FOR, FOR.replace("[f[0], f[1].source]", "[f[1].source, f[1].source]")],
    ['the hover text never says why', TITLE, "return 'Reads like a GM ticket';"],
    ['the hover text has empty brackets for no reason', TITLE, "return 'Reads like a GM ticket' + ' (' + reason + ')';"],
    ['the hover text says something else', TITLE, TITLE.replace("'Reads like a GM ticket'", "'A GM ticket'")],
    // the score
    ['no vector throws', NOVEC, NOVEC.replace("!vec || ", '')],
    ['no weights throw', NOVEC, NOVEC.replace("!G || !G.W || ", '')],
    ['weights that are not there throw', NOVEC, NOVEC.replace("!G.W || ", '')],
    ['a vector of another length is scored', NOVEC, "if (!vec || !G || !G.W) { return null; }"],
    ['a shorter vector is scored', NOVEC, NOVEC.replace("vec.length !== G.W.length", "vec.length > G.W.length")],
    ['a longer vector is scored', NOVEC, NOVEC.replace("vec.length !== G.W.length", "vec.length < G.W.length")],
    ['the score leaves out the offset', "var s = G.B;\n        " + DOT, "var s = 0;\n        " + DOT],
    ['the score leaves out the vector', DOT, DOT.replace("s += G.W[i] * vec[i];", "s += G.W[i];")],
    ['the score leaves out the weights', DOT, DOT.replace("s += G.W[i] * vec[i];", "s += vec[i];")],
    ['the score is counted down', DOT, DOT.replace("s += G.W[i] * vec[i];", "s -= G.W[i] * vec[i];")],
    ['the first dimension is left out', DOT, DOT.replace("var i = 0;", "var i = 1;")],
    ['the last dimension is left out', DOT, DOT.replace("i < vec.length;", "i < vec.length - 1;")],
    ['the score is not handed out', "leadWords: leadWords, gmScore: gmScore, gmReason: gmReason", "leadWords: leadWords, gmReason: gmReason"],
    // what the report asks for
    ['capitals hide what a report asks for', FAM, FAM.replace(", 'i')", ")")],
    ['no text is read as the word for it', FAM, FAM.replace("text || ''", "text")],
    ['the pattern is named instead of the kind', FAM, FAM.replace("return fams[i][0];", "return fams[i][1];")],
    ['every text is of the first kind', FAM, "if (fams[i]) { return fams[i][0]; }"],
    ['no kinds to tell throws', "var fams = (G && G.FAMILIES) || [];", "var fams = G.FAMILIES;"],
    ['...and so do kinds that are not there', "var fams = (G && G.FAMILIES) || [];", "var fams = (G && G.FAMILIES);"],
    ['a text of no kind is not the empty text', "        }\n        return '';\n    }\n\n    return {\n        MIN_FRAMES", "        }\n        return null;\n    }\n\n    return {\n        MIN_FRAMES"],
    ['the reason is not handed out', "leadWords: leadWords, gmScore: gmScore, gmReason: gmReason", "leadWords: leadWords, gmScore: gmScore"],
    // the worker
    ['a request with nothing in it throws', "payload = payload || {};\n        var G = cfg.GM, want = {}, out = {};", "var G = cfg.GM, want = {}, out = {};"],
    ['weights of another model tag reports', MODEL, "if (!G) { return { results: out }; }"],
    ['no weights throw in the worker', MODEL, "if (G.MODEL !== cfg.MODEL_VERSION) { return { results: out }; }"],
    ['matching weights tag nothing', MODEL, "if (!G || G.MODEL === cfg.MODEL_VERSION) { return { results: out }; }"],
    ['the worker reads its indexes before they are built', "await ensureIndexes();\n        " + WANT, WANT],
    ['...or without waiting for them', "await ensureIndexes();\n        " + WANT, "ensureIndexes();\n        " + WANT],
    ['no keys throw', WANT, WANT.replace("(payload.keys || [])", "payload.keys")],
    ['every report is answered about, asked or not', WANT, WANT.replace("\n            if (!want[e.key]) { return; }", '')],
    ['only what was not asked about is answered', WANT, WANT.replace("if (!want[e.key]) { return; }", "if (want[e.key]) { return; }")],
    ['the defects are scored instead of the reports', WANT, WANT.replace("vecCache.ebr.forEach", "vecCache.defects.forEach")],
    ['a report right at the cut is not named', NAMED, NAMED.replace("s >= G.CUT", "s > G.CUT")],
    ['the reports below the cut are named', NAMED, NAMED.replace("s >= G.CUT", "s < G.CUT")],
    ['every report with a score is named', NAMED, NAMED.replace("s !== null && s >= G.CUT", "s !== null")],
    ['a vector with no score is named under a low cut', NAMED, NAMED.replace("s !== null && ", '')],
    ['the cut is a fixed number', NAMED, NAMED.replace("s >= G.CUT", "s >= 0.3")],
    ['the worker gives no reason', NAMED, NAMED.replace("SH.gmReason(e.hay, G)", "''")],
    ['the reason is read from the title alone', NAMED, NAMED.replace("SH.gmReason(e.hay, G)", "SH.gmReason(e.summary, G)")],
    ['the worker scores with other weights than it was given', "var s = SH.gmScore(e.vec, G);", "var s = SH.gmScore(e.vec, { B: 0, W: e.vec });"],
    ['the worker does not know the request', "            else if (type === 'gmMarks') { result = await gmMarks(payload); }\n", ''],
    ['...or answers it without waiting', "else if (type === 'gmMarks') { result = await gmMarks(payload); }", "else if (type === 'gmMarks') { result = gmMarks(payload); }"],
    ['the worker is made without the weights', "            GM: JiTA.gmtag.forWorker(),   // the GM tag's weights, for gmMarks\n", ''],
    ['the worker is handed the patterns themselves', "GM: JiTA.gmtag.forWorker(),", "GM: JiTA.gmtag,"],
    // what a card shows
    ['a closed report keeps its tag', OF, OF.replace("!it.done && ", '')],
    ['only closed reports are tagged', OF, OF.replace("!it.done && ", "it.done && ")],
    ['a key every object has counts as tagged', OF, "return (!it.done && G[it.key] !== undefined) ? G[it.key] : null;"],
    ['no tag reads as a tag with nothing to add', OF, OF.replace("G[it.key] : null;", "G[it.key] : '';")],
    ['a tag with nothing to add reads as none', OF, OF.replace("? G[it.key] : null;", "? (G[it.key] || null) : null;")],
    ['a card is not drawn again when its tag changes', "!!it.done, !!it.gone, JiTA.dv._gmOf(it)]); },", "!!it.done, !!it.gone]); },"],
    ['...only when it comes or goes', "!!it.done, !!it.gone, JiTA.dv._gmOf(it)]); },", "!!it.done, !!it.gone, JiTA.dv._gmOf(it) !== null]); },"],
    ['a tag with nothing to add is not drawn', "if (gm !== null) {   // reads like a GM ticket", "if (gm) {   // reads like a GM ticket"],
    ['every card has the tag', "if (gm !== null) {   // reads like a GM ticket", "if (gm !== undefined) {   // reads like a GM ticket"],
    ['the tag is not put on the card', "tag.title = JiTA.gmtag.title(gm);\n            meta.appendChild(tag);", "tag.title = JiTA.gmtag.title(gm);"],
    ['the tag says nothing on hover', "tag.title = JiTA.gmtag.title(gm);\n            meta.appendChild(tag);", "meta.appendChild(tag);"],
    ['the tag\'s hover never says why', "tag.title = JiTA.gmtag.title(gm);", "tag.title = JiTA.gmtag.title('');"],
    ['the tag stands on the card, not beside the key', "tag.title = JiTA.gmtag.title(gm);\n            meta.appendChild(tag);", "tag.title = JiTA.gmtag.title(gm);\n            a.appendChild(tag);"],
    ['the tag is a block', TAG, TAG.replace("'span'", "'div'")],
    ['the tag has the key\'s look', TAG, TAG.replace("'jdv-gm'", "'jdv-key'")],
    ['the tag reads something else', TAG, TAG.replace("'GM')", "'gm')")],
    ['the key takes all the room, the tag far from it', "'.jdv-key { flex: none; font-size: 12px;", "'.jdv-key { flex: 1 1 auto; font-size: 12px;"],
    ['the picture stands right after the tag', "flex: none; display: inline-flex; margin-left: auto; }' +", "flex: none; display: inline-flex; }' +"],
    ['the tag has no colours of its own', "            ' color: var(--ds-text-accent-purple, #5E4DB2); background: var(--ds-background-accent-purple-subtlest, #F3F0FF); }' +\n", "            ' }' +\n"],
    ['the tag is as large as the key', "border-radius: 3px; font-size: 10px; font-weight: 700;", "border-radius: 3px; font-size: 12px; font-weight: 700;"],
    // asking the worker
    ['an answer come late is taken', "var D = JiTA.dv, seq = ++D._gmSeq;", "var D = JiTA.dv, seq = D._gmSeq;"],
    ['defects are asked about', KEYS, KEYS.replace("/^EBR-/.test(it.key) && ", '')],
    ['closed reports are asked about', KEYS, KEYS.replace(" && !it.done", '')],
    ['only closed reports are asked about', KEYS, KEYS.replace("&& !it.done", "&& it.done")],
    ['the cards are asked about, not their keys', KEYS, KEYS.replace(".map(function (it) { return it.key; })", '')],
    ['the worker is asked with no list on screen', WHEN, WHEN.replace("!D._mounted || ", '')],
    ['the worker is asked about nothing', WHEN, WHEN.replace("!keys.length || ", '')],
    ['a worker that cannot answer is asked', WHEN, WHEN.replace(" || !JiTA.worker.usable()", '')],
    ['only a worker that cannot answer is asked', WHEN, WHEN.replace("!JiTA.worker.usable()", "JiTA.worker.usable()")],
    ['nothing asked answers nothing at all', WHEN, WHEN.replace("return Promise.resolve(false);", "return;")],
    ['a call that throws breaks the list', CALL, "return JiTA.worker.call('gmMarks', { keys: keys }).then(function (d) {"],
    ['another request is sent', CALL, CALL.replace("'gmMarks'", "'cosines'")],
    ['no keys are sent', CALL, CALL.replace("{ keys: keys }", "{}")],
    ['an earlier answer overwrites a later one', LATE, "if (!D._mounted) { return false; }"],
    ['an answer for a list that is gone is taken', LATE, "if (seq !== D._gmSeq) { return false; }"],
    ['no answer is ever taken', LATE, "if (seq === D._gmSeq || !D._mounted) { return false; }"],
    ['an answer with nothing in it throws', "var got = (d && d.results) || {}, has = Object.prototype.hasOwnProperty, changed = false;", "var got = d.results, has = Object.prototype.hasOwnProperty, changed = false;"],
    ['a reason that is no text is kept as it came', NOW, NOW.replace("String(got[k] || '')", "got[k]")],
    ['no reason reads as the word for it', NOW, NOW.replace("String(got[k] || '')", "String(got[k])")],
    ['a report named with nothing said loses its tag', NOW, NOW.replace("has.call(got, k) ? String(got[k] || '') : null", "got[k] ? String(got[k]) : null")],
    ['a report never tagged counts as changed every time', NOW, NOW.replace("has.call(D._gm, k) ? D._gm[k] : null", "D._gm[k]")],
    ['the list is drawn again whatever the answer', "if (now === was) { return; }\n                changed = true;", "changed = true;"],
    ['the list is never drawn again', "if (now === was) { return; }\n                changed = true;", "if (now === was) { return; }"],
    ['a tag that changed is not kept', "if (now === was) { return; }\n                changed = true;", "if (now !== was) { return; }\n                changed = true;"],
    ['a report no longer named keeps its tag', KEEP, "if (now !== null) { D._gm[k] = now; }"],
    ['a report newly named gets no tag', KEEP, "if (now === null) { delete D._gm[k]; }"],
    ['what was not asked about is cleared', "keys.forEach(function (k) {\n                var now = has.call(got, k)", "Object.keys(D._gm).concat(keys).forEach(function (k) {\n                var now = has.call(got, k)"],
    ['what the worker names unasked is taken', "keys.forEach(function (k) {\n                var now = has.call(got, k)", "keys.concat(Object.keys(got)).forEach(function (k) {\n                var now = has.call(got, k)"],
    ['the list is drawn again though nothing changed', "if (changed) { D._patchList(); }", "D._patchList();"],
    ['a changed tag is not drawn', "if (changed) { D._patchList(); }", "/* mutated */"],
    ['the list is drawn anew, not patched', "if (changed) { D._patchList(); }", "if (changed) { D._renderList(); }"],
    ['asking never says whether anything changed', "            return changed;\n        }, function () { return false; });", "            return false;\n        }, function () { return false; });"],
    ['a worker that knows no such request breaks the list', "            return changed;\n        }, function () { return false; });", "            return changed;\n        });"],
    ['the list asks at a fourth place', "    _gmAsk: function () {\n        var D = JiTA.dv, seq", "    _gmAgain: function () { JiTA.dv._gmAsk(); var D = JiTA.dv; D._gmAsk(); },\n    _gmAsk: function () {\n        var D = JiTA.dv, seq"]
].concat(famMuts);
let allRed = true;
muts.forEach(([name, a, b]) => {
    if (a === b || src.split(a).length !== 2) { console.log('ANCHOR ' + (a === b ? 'unchanged' : (src.split(a).length - 1) + 'x') + ': ' + name); allRed = false; return; }
    fs.writeFileSync('mutgt.js', src.replace(a, () => b));
    let out = '';
    try { out = execSync('node gmtag-check.js', { env: Object.assign({}, process.env, { JITA_SRC: 'mutgt.js' }), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 60000 }); }
    catch (e) { out = e.stdout || ''; }
    const fails = out.split('\n').filter((l) => /^  FAIL  /.test(l));
    const crashed = !finished(out);   // it stopped before its closing line: thrown out, or left waiting
    const red = crashed || fails.length > 0;
    if (!red) { allRed = false; }
    console.log((red ? 'RED   ' : 'GREEN ') + name + '  (' + fails.length + ' failing' + (crashed ? ', crashed' : '') + ')' + (fails[0] ? '  e.g.' + fails[0].replace(/^  FAIL /, '').slice(0, 100) : ''));
});
if (fs.existsSync('mutgt.js')) { fs.unlinkSync('mutgt.js'); }
console.log(allRed ? '\nevery mutation caught' : '\nSOME MUTATION SURVIVED');
