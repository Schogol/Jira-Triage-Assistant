// mutate-finished.js - breaks tests/finished.js, how the breakage runners tell a harness that ran to its end from one that
// crashed, one rule at a time, in a copy (mutfin.js), and requires finished-check.js to go red. A crashed harness counts
// as red.
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const src = fs.readFileSync(path.join(__dirname, 'finished.js'), 'utf8').replace(/\r\n/g, '\n');
const H = 'finished-check.js', COPY = 'mutfin.js';
const muts = [
    ['a PASS line is an end', " && !/^\\s*PASS\\b/.test(last)", ''],
    ['any line saying "passed" is an end', '    const last = lastLine(out);', "    const last = String(out == null ? '' : out);"],
    ['a harness that skipped has not ended', " || /^\\s*SKIP\\b/m.test(String(out == null ? '' : out))", ''],
    ['an end in capitals is none', '(/passed/i.test(last)', '(/passed/.test(last)'],
    ['a blank line at the end is the last line', '.split(\'\\n\').filter((l) => l.trim());', ".split('\\n');"]
];
let allRed = true;
try {
    execSync('node ' + H, { cwd: __dirname, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 60000 });
} catch (e) {
    console.log('BASELINE ' + H + ' does not pass on finished.js as it is, so no breakage below can count');
    allRed = false;
}
muts.forEach(([name, a, b]) => {
    if (src.split(a).length !== 2) { console.log('ANCHOR ' + (src.split(a).length - 1) + 'x: ' + name); allRed = false; return; }
    fs.writeFileSync(path.join(__dirname, COPY), src.replace(a, () => b));
    let out = '', crashed = false;
    try { out = execSync('node ' + H, { cwd: __dirname, env: Object.assign({}, process.env, { JITA_FINISHED: path.join(__dirname, COPY) }), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 60000 }); }
    catch (e) { out = e.stdout || ''; crashed = !/FAILURE|^  FAIL  /m.test(out); }
    const fails = out.split('\n').filter((l) => /^  FAIL  /.test(l));
    const red = crashed || fails.length > 0;
    if (!red) { allRed = false; }
    console.log((red ? 'RED   ' : 'GREEN ') + name + '  (' + fails.length + ' failing' + (crashed ? ', crashed' : '') + ')' + (fails[0] ? '  e.g.' + fails[0].replace(/^  FAIL /, '').slice(0, 90) : ''));
});
if (fs.existsSync(path.join(__dirname, COPY))) { fs.unlinkSync(path.join(__dirname, COPY)); }
console.log(allRed ? '\nevery mutation caught' : '\nSOME MUTATION SURVIVED');
