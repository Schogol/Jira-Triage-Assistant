// finished-check.js - how the breakage runners tell a harness that ran to its end from one that crashed (tests/finished.js,
// 2026-12-15). A crash counts as red; an end read where there was none hid one: mutate-gpufallback took any "passed" in
// the output for an end, a check's name said "passed over", and two breakages that crashed the harness counted as green.
//  - finished(): the last line says passed, and is no PASS line; or the harness skipped. Blank lines at the end, upper and
//    lower case, a FAILURE summary (no end of a passing run), an empty output
//  - every breakage runner judges by it: none keeps the old test, any "passed" anywhere
//  - a control: the old test reads the crash below as an end, the new one does not
const fs = require('fs');
const path = require('path');
const F = require(process.env.JITA_FINISHED ? path.resolve(process.env.JITA_FINISHED) : './finished');

let fail = 0;
const ok = (n, c, x) => { console.log((c ? '  PASS  ' : '  FAIL  ') + n + (c ? '' : '  -> ' + (x || ''))); if (!c) fail++; };

const CRASH = '  PASS  a WebGPU load that fails says why the card was passed over\n  PASS  a lookup answered with zeros is asked again\n';
const CRASH_ON_IT = '  PASS  a card that was passed over\n';
ok('a harness that ran to its end: its last line says so', F.finished('  PASS  a\n  PASS  b\n\nall Player actions checks passed\n') && F.finished('  PASS  a\nGPU fallback checks passed.\n'), '');
ok('...whatever the case, and with blank lines after it', F.finished('  PASS  a\n\nLayout checks PASSED.\n\n\n') && F.finished('static checks passed.\r\n'), '');
ok('a crash after a check whose name says "passed" is no end', !F.finished(CRASH), F.lastLine(CRASH));
ok('...nor one right on such a check (a PASS line is no end)', !F.finished(CRASH_ON_IT), F.lastLine(CRASH_ON_IT));
ok('a harness that skipped (no browser here) has ended', F.finished('  SKIP  no Edge or Chrome found\n'), '');
ok('...an empty output, or one ended by a failure summary, has not', !F.finished('') && !F.finished(null) && !F.finished('  FAIL  x\n\n1 FAILURE(S)\n'), '');
ok('the last line is the last one with something on it', F.lastLine('a\nb\n  \n\n') === 'b' && F.lastLine('') === '', F.lastLine('a\nb\n  \n\n'));
ok('control: the old test, any "passed" anywhere, read that crash as an end', /FAILURE|passed/.test(CRASH), '');

// ---- every breakage runner judges by it ----
const runners = fs.readdirSync(__dirname).filter((f) => /^mutate-.*\.js$/.test(f));
const loose = runners.filter((f) => /\/FAILURE\|passed\//.test(fs.readFileSync(path.join(__dirname, f), 'utf8')));
ok('no breakage runner keeps the old test, any "passed" in the output for an end', loose.length === 0, loose.join(', '));
// A runner's crash test that looks for "passed" at all asks finished.js (others tell a crash by no FAIL line at all, or by
// the RED and GREEN lines of the runner they run, and never read "passed").
const judging = [], own = [];
runners.forEach((f) => {
    fs.readFileSync(path.join(__dirname, f), 'utf8').split('\n').forEach((l, i) => {
        // what is left once finished.js, a whole-line match of a closing line (/^layout checks passed\.$/m) and a field's
        // name (passed:) are taken out
        const rest = l.replace(/require\('\.\/finished'\)\.finished\(\w+\)/g, '').replace(/\/\^[^/]*passed[^/]*\$\/m/g, '').replace(/\bpassed: /g, '');
        if (!/crashed = |crashed = true|ran: /.test(l) || !/passed/.test(rest)) {
            if (/require\('\.\/finished'\)\.finished\(/.test(l)) { judging.push(f); }
            return;
        }
        own.push(f + ':' + (i + 1));
    });
});
ok('a runner\'s crash test that reads "passed" asks finished.js for it (' + new Set(judging).size + ' runners do)', own.length === 0 && new Set(judging).size >= 60, own.join(', '));

console.log(fail ? '\n' + fail + ' FAILURE(S)' : '\nfinished checks passed.');
process.exit(fail ? 1 : 0);
