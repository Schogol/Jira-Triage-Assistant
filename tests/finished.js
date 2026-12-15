// finished.js - whether a harness's output says it ran to its end, as run-checks.js judges it: its last line says it
// passed (and is no PASS line: a check's own name can have the word, "a card that was passed over") or it skipped. The
// breakage runners take a harness that failed with no FAILURE and no such end for a crash, which counts as red. Before,
// they took any "passed" anywhere in the output for an end, so a crash after a check named so counted as green.
function lastLine(out) {
    const lines = String(out == null ? '' : out).split('\n').filter((l) => l.trim());
    return lines.length ? lines[lines.length - 1] : '';
}
function finished(out) {
    const last = lastLine(out);
    return (/passed/i.test(last) && !/^\s*PASS\b/.test(last)) || /^\s*SKIP\b/m.test(String(out == null ? '' : out));
}
module.exports = { finished: finished, lastLine: lastLine };
