// mutate-excblock.js - breaks the exception block's end at a line under another facility or type (v3.60.2) and requires
// excblock-check (or profile-check, for the readings kept) to go red. A crashed harness counts as red.
const fs = require('fs');
const { execSync } = require('child_process');
const src = fs.readFileSync(process.env.JITA_SRC || require('path').join(__dirname, '..', 'JiTA.user.js'), 'utf8').replace(/\r\n/g, '\n');
const H = 'excblock-check.js', P = 'profile-check.js';
const muts = [
    [H, 'an exception runs on to the next block again', ' || (pre && pres[j] && pres[j] !== pre) || (ft && fts[j] && fts[j] !== ft)) { break; }', ' || (pre && pres[j] && pres[j] !== pre)) { break; }'],
    [H, 'an exception ends a second later', "fts.push((parts.length >= 4 && (parts[1] || parts[2])) ? parts[1] + '\\t' + parts[2] : '');", "fts.push(parts.length >= 4 ? parts.slice(0, 3).join('\\t') : '');"],
    [H, 'a line with no facility or type ends it', "fts.push((parts.length >= 4 && (parts[1] || parts[2])) ? parts[1] + '\\t' + parts[2] : '');", "fts.push(parts.length >= 4 ? parts[1] + '\\t' + parts[2] : '');"],
    [H, 'another type does not end it', "fts.push((parts.length >= 4 && (parts[1] || parts[2])) ? parts[1] + '\\t' + parts[2] : '');", "fts.push((parts.length >= 4 && (parts[1] || parts[2])) ? parts[1] : '');"],
    [H, 'the log parser runs an exception on', ' || (p2 && p2 !== pre) || (f2 && f2 !== ft)) { break; }', ' || (p2 && p2 !== pre)) { break; }'],
    [H, 'the log parser ends an exception at a row with no facility or type', '                if (!c || c.length < 4 || !(c[1].textContent || c[2].textContent)) { return \'\'; }', '                if (!c || c.length < 4) { return \'\'; }'],
    [P, 'a reading of 3 read again', 'return !!rec && (rec.lv === P.LOG_V || rec.lv === 3 || (rec.lv === 2', 'return !!rec && (rec.lv === P.LOG_V || (rec.lv === 2'],
    [P, 'the reader not raised to 4', '    LOG_V: 4,', '    LOG_V: 3,']
];
let allRed = true;
muts.forEach(([h, name, a, b]) => {
    if (src.split(a).length !== 2) { console.log('ANCHOR ' + (src.split(a).length - 1) + 'x: ' + name); allRed = false; return; }
    fs.writeFileSync('mutxb.js', src.replace(a, () => b));
    let out = '', crashed = false;
    try { out = execSync('node ' + h, { env: Object.assign({}, process.env, { JITA_SRC: 'mutxb.js' }), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 60000 }); }
    catch (e) { out = e.stdout || ''; crashed = !(/FAILURE/.test(out) || require('./finished').finished(out)); }
    const fails = out.split('\n').filter((l) => /^  FAIL  /.test(l));
    const red = crashed || fails.length > 0 || /FAILURE/.test(out);
    if (!red) { allRed = false; }
    console.log((red ? 'RED   ' : 'GREEN ') + h.replace('-check.js', '') + '  ' + name + '  (' + fails.length + (crashed ? ', crashed' : '') + ')' +
        (fails[0] ? '  e.g.' + fails[0].replace(/^  FAIL /, '').slice(0, 90) : ''));
});
if (fs.existsSync('mutxb.js')) { fs.unlinkSync('mutxb.js'); }
console.log(allRed ? '\nevery mutation caught' : '\nSOME MUTATION SURVIVED');
