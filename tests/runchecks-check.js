// runchecks-check.js - the harness runner (run-checks.js) calls a harness green only when it exits 0, prints no FAIL line,
// and ends by saying it passed, or why it skipped (v3.60.3). leftout-check.js was counted green while its embed pass waited
// on a timer its stub never fired: node had nothing left to do, quit with 0 halfway through, and its last checks never ran.
// Runs the real run-checks.js (JITA_RUNNER, or the one beside this) over a folder of made-up harnesses.
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), { spawnSync } = require('child_process');

let fail = 0;
const ok = (n, c, x) => { console.log((c ? '  PASS  ' : '  FAIL  ') + n + (c ? '' : '  -> ' + (x || ''))); if (!c) fail++; };

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jita-runchecks-'));
try {
    fs.writeFileSync(path.join(dir, 'run-checks.js'), fs.readFileSync(process.env.JITA_RUNNER || path.join(__dirname, 'run-checks.js'), 'utf8'));
    const HARNESS = {
        'done-check.js': "console.log('  PASS  one'); console.log('\\ndone checks passed.');",
        // It says "passed" on the way (a check's own words), just not at its end.
        'stuck-check.js': "console.log('  PASS  the setup passed'); new Promise(() => {}).then(() => console.log('stuck checks passed.'));",
        'skip-check.js': "console.log('  SKIP  no browser here');",
        'red-check.js': "console.log('  FAIL  two'); console.log('1 FAILURE(S)'); process.exit(1);",
        'tally-check.js': "console.log('  PASS  one'); console.log('GREEN  tally-check  1 passed, 0 failed');"
    };
    Object.keys(HARNESS).forEach((f) => fs.writeFileSync(path.join(dir, f), HARNESS[f]));
    const r = spawnSync(process.execPath, [path.join(dir, 'run-checks.js')], { encoding: 'utf8', env: Object.assign({}, process.env, { JITA_CHECK_WORKERS: '2' }) });
    const out = (r.stdout || '') + (r.stderr || ''), row = (f) => (out.split('\n').filter((l) => l.indexOf(f) >= 0 && /^(ok|FAIL|skip)\s/.test(l))[0] || '');
    ok('a harness that ends saying it passed is green', /^ok\s/.test(row('done-check.js')), row('done-check.js'));
    ok('...so is one that ends with its own tally of what passed', /^ok\s/.test(row('tally-check.js')), row('tally-check.js'));
    ok('...and one that skips, saying why', /^skip\s/.test(row('skip-check.js')), row('skip-check.js'));
    ok('one that exits 0 without saying it passed never reached its end: red, and says so', /^FAIL\s.*never finished/.test(row('stuck-check.js')), row('stuck-check.js'));
    ok('...as is one that fails (control)', /^FAIL\s/.test(row('red-check.js')) && !/never finished/.test(row('red-check.js')), row('red-check.js'));
    ok('...and the run is red', r.status === 1 && /5 test files, 2 red/.test(out), r.status + ' ' + out.split('\n').filter((l) => /test files/.test(l)).join());
} finally {
    fs.rmSync(dir, { recursive: true, force: true });
}

console.log('\n' + (fail ? fail + ' FAILURE(S)' : 'run-checks checks passed.'));
process.exit(fail ? 1 : 0);
