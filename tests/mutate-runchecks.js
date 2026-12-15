// mutate-runchecks.js - breaks the harness runner's rule that a harness must end saying it passed (v3.60.3) and requires
// runchecks-check to go red. It breaks run-checks.js, not the userscript: the harness runs the copy JITA_RUNNER names.
const fs = require('fs'), path = require('path');
const { execSync } = require('child_process');
const src = fs.readFileSync(path.join(__dirname, 'run-checks.js'), 'utf8').replace(/\r\n/g, '\n');
const H = 'runchecks-check.js';
const muts = [
    [H, 'a harness that never finished is green', '    const good = r.code === 0 && fails.length === 0 && finished;', '    const good = r.code === 0 && fails.length === 0;'],
    [H, 'only the last line counts, a tally in it not', "    const finished = (/passed/i.test(lastLine) && !/^\\s*PASS\\b/.test(lastLine)) || lines.some((l) => /^\\s*SKIP\\b/.test(l));", "    const finished = (/passed\\.$/i.test(lastLine) && !/^\\s*PASS\\b/.test(lastLine)) || lines.some((l) => /^\\s*SKIP\\b/.test(l));"],
    [H, 'a harness that skips is red', "    const finished = (/passed/i.test(lastLine) && !/^\\s*PASS\\b/.test(lastLine)) || lines.some((l) => /^\\s*SKIP\\b/.test(l));", '    const finished = (/passed/i.test(lastLine) && !/^\\s*PASS\\b/.test(lastLine));'],
    [H, 'a check named so counts as the end', '/passed/i.test(lastLine) && !/^\\s*PASS\\b/.test(lastLine)', '/passed/i.test(lastLine)'],
    [H, 'any line saying passed will do', '    const finished = (/passed/i.test(lastLine) && !/^\\s*PASS\\b/.test(lastLine))', '    const finished = /passed/i.test(r.out)']
];
let allRed = true;
muts.forEach(([h, name, a, b]) => {
    if (src.split(a).length !== 2) { console.log('ANCHOR ' + (src.split(a).length - 1) + 'x: ' + name); allRed = false; return; }
    fs.writeFileSync('mutrc.js', src.replace(a, () => b));
    let out = '', crashed = false;
    try { out = execSync('node ' + h, { env: Object.assign({}, process.env, { JITA_RUNNER: 'mutrc.js' }), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 60000 }); }
    catch (e) { out = e.stdout || ''; crashed = !(/FAILURE/.test(out) || require('./finished').finished(out)); }
    const fails = out.split('\n').filter((l) => /^  FAIL  /.test(l));
    const red = crashed || fails.length > 0 || /FAILURE/.test(out);
    if (!red) { allRed = false; }
    console.log((red ? 'RED   ' : 'GREEN ') + h.replace('-check.js', '') + '  ' + name + '  (' + fails.length + (crashed ? ', crashed' : '') + ')' +
        (fails[0] ? '  e.g.' + fails[0].replace(/^  FAIL /, '').slice(0, 90) : ''));
});
if (fs.existsSync('mutrc.js')) { fs.unlinkSync('mutrc.js'); }
console.log(allRed ? '\nevery mutation caught' : '\nSOME MUTATION SURVIVED');
