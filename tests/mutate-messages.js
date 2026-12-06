// mutate-messages.js - breaks each guard of what the game told the player (v3.65.0: the game's message table and the
// Player actions row of a UserError) and requires messages-check to go red. A crashed harness counts as red.
const fs = require('fs');
const { execSync } = require('child_process');
const src = fs.readFileSync(process.env.JITA_SRC || require('path').join(__dirname, '..', 'JiTA.user.js'), 'utf8').replace(/\r\n/g, '\n');
const H = 'messages-check.js', TMP = 'mutms.js';
const muts = [
    [H, 'the message table is asked for with the script\'s version', 'eve-messages.json?v=2026-12-06', 'eve-messages.json?v=3.65.0'],
    [H, 'the message table is not read', "    gameMessage: function (key) { return JiTA.names._get('evemessages', 'messages', key); }", '    gameMessage: function (key) { return null; }'],
    [H, 'the row says the key, not the message', "        if (m && m[2]) { x = A._msgText(A._fillMsg(m[2], d && typeof d === 'object' && !Array.isArray(d) ? d : {})) || key; }\n", ''],
    [H, 'the markup stays in the message', 'x = A._msgText(A._fillMsg(m[2],', 'x = (A._fillMsg(m[2],'],
    [H, 'the row still says the game refused', "ev.push(JiTA.acts._row(b.t, 'no', 'The game said', said.x, b.raw, said.hint));", "ev.push(JiTA.acts._row(b.t, 'no', 'The game refused', said.x, b.raw, said.hint));"],
    [H, 'the same message with other numbers is a row of its own', "            ev[ev.length - 1].fold = r[1];   // the same message folds whatever its numbers\n", ''],
    [H, 'a fold looks at the text only', '(p.fold ? p.fold === r.fold : p.x === r.x)', 'p.x === r.x'],
    [H, 'the hover leaves out how the game showed it', "(m ? ', shown as ' + (A.MSG_KINDS[m[0]] || m[0]) + (m[1] ? ', titled \"' + m[1] + '\"' : '') : '')", "''"],
    [H, 'the hover leaves out the title', "(m[1] ? ', titled \"' + m[1] + '\"' : '')", "''"],
    [H, 'the hover leaves out the dict', "(dict ? '\\nWith ' + dict.slice(0, 300) : '')", "''"],
    [H, 'a long message is not cut', "x: x.length > 300 ? x.slice(0, 300) + '…' : x,", 'x: x,'],
    [H, 'a pair\'s format code is not read', "            if (Array.isArray(v) && v.length === 2 && typeof v[0] === 'number') { code = v[0]; v = v[1]; }\n", ''],
    [H, 'an item type is not named', "            if (kind === 'item' || code === 4) { return item(v); }\n", ''],
    [H, 'a list of item types is not named', "            if (code === 29 && Array.isArray(v)) { return v.map(item).join(', '); }\n", ''],
    [H, 'a place is not named', "            if (kind === 'location' || code === 3) { return (N && (N.system(v) || N.station(v))) || '[' + name + ']'; }\n", ''],
    [H, 'a time interval is a bare number', "            if (kind === 'timeinterval' && typeof v === 'number') { return A._dur(v / 1e7); }\n", ''],
    [H, 'an owner\'s ID is shown as a number', "|| [2, 7, 9].indexOf(code) >= 0) { return '[' + name + ']'; }", ") { return '[' + name + ']'; }"],
    [H, 'a number has no grouping', "return v.toLocaleString('en-US', { maximumFractionDigits: 2 }); }", 'return String(v); }'],
    [H, 'a choice of words ignores the number', "return typeof v === 'number' && opts.length > 1 ? opts[v === 1 ? 0 : 1] : opts.join('/'); }", "return opts[0]; }"],
    [H, 'a name inherited from the object is a value', "var v = Object.prototype.hasOwnProperty.call(d, name) ? d[name] : undefined, code = null;", 'var v = d[name], code = null;'],
    [H, 'a long\'s L is kept', "return Number(m[0].replace(/L$/, '')); }", 'return Number(m[0]); }'],
    [H, 'a unicode string is not read', "            if (c === 'u' && /[\"']/.test(s.charAt(i + 1))) { i++; c = s.charAt(i); }\n", ''],
    [H, 'an escaped quote ends the string', '                while (i < s.length && s.charAt(i) !== c) { if (s.charAt(i) === BS) { i++; } out += s.charAt(i); i++; }', '                while (i < s.length && s.charAt(i) !== c) { out += s.charAt(i); i++; }'],
    [H, 'a string cut off is taken whole', "                if (i >= s.length) { throw new Error('open string'); }\n", ''],
    [H, 'None, True and False are not read', "            if ((m = /^(None|True|False)\\b/.exec(s.slice(i)))) { i += m[0].length; return m[1] === 'None' ? null : m[1] === 'True'; }\n", ''],
    [H, 'a set is not read', '            if ((m = /^(?:frozen)?set\\(/.exec(s.slice(i)))) {   // set([1, 2]): a list of item types (format code 29)', '            if (false) {'],
    [H, 'a dict that does not parse breaks the list', '        try { return val(); } catch (e) { return null; }', '        return val();'],
    [H, 'the kind\'s button keeps the old name', "['no', 'Game messages']],", "['no', 'Refused']],"]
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
