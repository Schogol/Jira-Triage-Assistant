// mutate-names.js - breaks each guard of the names for IDs (JiTA.names and their use in Player actions, v3.64.0) and
// requires names-check to go red. A crashed harness counts as red.
const fs = require('fs');
const { execSync } = require('child_process');
const src = fs.readFileSync(process.env.JITA_SRC || require('path').join(__dirname, '..', 'JiTA.user.js'), 'utf8').replace(/\r\n/g, '\n');
const H = 'names-check.js', TMP = 'mutnm.js';
const muts = [
    // ---- the tables ----
    [H, 'the places table is asked for with the script\'s version', 'eve-places.json?v=2026-12-06', 'eve-places.json?v=3.64.0'],
    [H, 'the types table is not fetched', '// @resource    evetypes https://raw.githubusercontent.com/Schogol/Jira-Triage-Assistant/main/eve-types.json?v=2026-12-06\n', ''],
    [H, 'a table is parsed every time a name is asked of it', '        if (!(res in N._tables)) {', '        if (true) {'],
    [H, 'a table that does not parse breaks the list', '            } catch (e) { t = null; }\n', '            } catch (e) { throw e; }\n'],
    [H, 'a name is inherited from the object', 'return p && Object.prototype.hasOwnProperty.call(p, String(id)) ? p[String(id)] : null;', 'return p && p[String(id)] ? p[String(id)] : null;'],
    // ---- the names ----
    [H, 'a system has no security status', "return s[0] + ' (' + JiTA.names.sec(s[1]).toFixed(1) + (s[2] ? ', ' + s[2] : '') + ')';", "return s[0] + (s[2] ? ' (' + s[2] + ')' : '');"],
    [H, 'wormhole space is named like known space', "        if (n >= 31000000 && n < 32000000) { return s[0] + ' (wormhole system)'; }\n", ''],
    [H, 'Abyssal space is named like known space', "        if (n >= 32000000 && n < 33000000) { return s[0] + ' (Abyssal space)'; }\n", ''],
    [H, 'low security counts as high', "return v >= 0.5 ? 'high' : v > 0 ? 'low' : 'null';", "return v > 0 ? 'high' : 'null';"],
    [H, 'wormhole space has a security class', 'if (!s || n >= 31000000) { return \'\'; }', 'if (!s) { return \'\'; }'],
    // ---- Player actions ----
    [H, 'the rows keep their numbers', '        out.rows.forEach(A._named);\n', ''],
    [H, 'a row keeps no number once named', '        r.num = x !== num ? num : \'\';', "        r.num = '';"],
    [H, 'the hover leaves out the numbers', "        if (r.num) { out += '<div class=\"jpa-tip-hint jpa-tip-num\">As the log has it: ' + H(r.num) + '</div>'; }\n", ''],
    [H, 'Copy leaves out the numbers', " + (r.num ? '  [' + r.num + ']' : '')", ''],
    [H, 'the search leaves out the numbers', 'var q = [r.hint].concat(r.num ? [r.num] : [], r.raw', 'var q = [r.hint].concat([], r.raw'],
    [H, 'a station is not named', "low === 't' ? N.station(id) : low === 'f'", "low === 't' ? null : low === 'f'"],
    [H, 'a type is not named', "low === 'f' ? N.faction(id) : N.type(id)) : null;", "low === 'f' ? N.faction(id) : null) : null;"],
    [H, 'the autopilot\'s name for a system stays next to the table\'s', "var low = k.toLowerCase(), named = names && N ? (k === 's' ? N.system(id)", "var low = k.toLowerCase(), named = names && N ? (k === 's' ? (name ? null : N.system(id))"],
    [H, 'a hint keeps its marks', '        r.hint = A._say(r.hint, true);\n', ''],
    [H, 'a jump into another kind of security space does not say so', "        if (from && to && from !== to) { r.hint = (r.hint ? r.hint + '\\n' : '') + 'From ' + from + '-security into ' + to + '-security space.'; }\n", ''],
    [H, 'a jump does not keep its two systems', '        e.hop = [e.from, e.to];\n', ''],
    [H, 'a station is not marked in the login row', "if (ch.stationid && ch.stationid[1]) { at.push(A._id('t', ch.stationid[1])); }", "if (ch.stationid && ch.stationid[1]) { at.push('station ' + ch.stationid[1]); }"],
    [H, 'a fitting change\'s type is not marked', "ev.push(A._row(t, 'fit', 'Fitting changed', A._id('Y', r[2]), raw));", "ev.push(A._row(t, 'fit', 'Fitting changed', 'Item type ' + r[2], raw));"]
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
