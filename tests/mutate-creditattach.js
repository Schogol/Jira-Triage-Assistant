// mutate-creditattach.js - breaks each part of Reports Attached counting only reports moved from Open to Attached, and of
// November being counted and recorded once more under the new rules (v3.60.4), and requires the harness that guards it to
// go red. A crashed harness counts as red.
const fs = require('fs');
const { execSync } = require('child_process');
const src = fs.readFileSync(process.env.JITA_SRC || require('path').join(__dirname, '..', 'JiTA.user.js'), 'utf8').replace(/\r\n/g, '\n');
const A = 'creditattach-check.js', C = 'credits-check.js', M = 'members-check.js';
const TO = 'status CHANGED FROM "\' + crc.OPEN_STATUS + \'" TO "\' + crc.ATTACHED_STATUS + \'"\';';
const muts = [
    // ---- the count ----
    [A, 'the full count takes a move from any status', "        var toAtt = '" + TO + "\n        var movedOut = {};", "        var toAtt = 'status CHANGED TO \"' + crc.ATTACHED_STATUS + '\"';\n        var movedOut = {};"],
    [A, 'your own count takes a move from any status', "        var toAtt = '" + TO + "   // only from Open", "        var toAtt = 'status CHANGED TO \"' + crc.ATTACHED_STATUS + '\"';   // only from Open"],
    [A, 'a moved-out report counts whatever it was attached from', "last = (items[j].fromString === fromStatus && items[j].toString === toStatus) ? histories[i] : null;", 'last = items[j].toString === toStatus ? histories[i] : null;'],
    [A, 'linking an attached report again counts as a change', "if (items[j].field !== 'status' || items[j].fromString === items[j].toString) { continue; }", "if (items[j].field !== 'status') { continue; }"],
    [A, 'the full count asks a moved-out report about the wrong move', 'var an = acctToName[crEffectiveActioner(hist, crc.OPEN_STATUS, crc.ATTACHED_STATUS, b)];', 'var an = acctToName[crEffectiveActioner(hist, crc.ATTACHED_STATUS, crc.ATTACHED_STATUS, b)];'],
    [A, 'your own count asks a moved-out report about the wrong move', 'var actioner = crEffectiveActioner(hist, crc.OPEN_STATUS, crc.ATTACHED_STATUS, b);', 'var actioner = crEffectiveActioner(hist, crc.ATTACHED_STATUS, crc.ATTACHED_STATUS, b);'],
    // ---- which rules a count was made under ----
    [C, 'a count says no rules', 'computedAt: new Date().toISOString(), rules: crc.RULES || 1, header:', 'computedAt: new Date().toISOString(), header:'],
    [C, 'the worker is not told the rules', 'CONVERT_COMMENT: C.CONVERT_COMMENT, RULES: C.RULES,', 'CONVERT_COMMENT: C.CONVERT_COMMENT,'],
    [C, 'a count by older rules is final', "            !JiTA.credits.stale(res && res.rules, y + '-' + (m < 10 ? '0' : '') + m);", '            true;'],
    [C, 'every month before the rules counts as out of date', "return String(ym) >= C.RULES_FROM && (+rules || 1) < C.RULES;", 'return (+rules || 1) < C.RULES;'],
    [C, 'last month counted once is never counted again under new rules', "        _prevMark: function (ym) { return ym + '@' + JiTA.credits.RULES; },", '        _prevMark: function (ym) { return ym; },'],
    [C, 'a count by an older worker is marked done', "                        if (r && JiTA.credits.stale(r.rules, prev.ym)) { throw new Error('credits: counted under older rules'); }\n", ''],
    // ---- the Members tab records November again ----
    [M, 'a month recorded by older rules counts as recorded', '_have: function (frozen, ym) { var f = frozen && frozen[ym]; return !!f && !JiTA.credits.stale(f.rules, ym); },', '_have: function (frozen, ym) { return !!(frozen && frozen[ym]); },'],
    [M, 'a month recorded is never replaced', "if (!f || (v.frozen[ym] && !(C.stale(v.frozen[ym].rules, ym) && !C.stale(f.rules, ym)))) { return; }", 'if (!f || v.frozen[ym]) { return; }'],
    [M, 'a count by the old rules replaces one by the old rules', "if (!f || (v.frozen[ym] && !(C.stale(v.frozen[ym].rules, ym) && !C.stale(f.rules, ym)))) { return; }", 'if (!f || (v.frozen[ym] && !C.stale(v.frozen[ym].rules, ym))) { return; }'],
    [M, 'a replaced month keeps the old counts', "            if (v.frozen[ym]) { drop(ym); }   // counted under older rules: its counts go with it\n", ''],
    [M, 'a record says no rules', '            if (f.rules > 1) { rec.rules = f.rules; }\n', ''],
    [M, 'gather records no rules', "counts: M.fromCredits(res).counts, gm: {}, rules: res.rules };", 'counts: M.fromCredits(res).counts, gm: {} };'],
    [M, 'Count records no rules', 'freezes[ym] = { at: out.res.computedAt, counts: fc.counts, gm: gm, rules: out.res.rules };', 'freezes[ym] = { at: out.res.computedAt, counts: fc.counts, gm: gm };'],
    [M, 'Count skips a month recorded by older rules', "                    return !M._have(frozen, ym) && !tried[ym] && M.over(ym)", "                    return !frozen[ym] && !tried[ym] && M.over(ym)"],
    [M, 'Count gives up on a month recorded by older rules', '            if (M._have(v.frozen, ym)) { return null; }', '            if (v.frozen && v.frozen[ym]) { return null; }'],
    [M, 'the Count button leaves out a month recorded by older rules', 'missing: wins.filter(function (ym) { return !M._have(frozen, ym) && M.over(ym); }) };', 'missing: wins.filter(function (ym) { return !frozen[ym] && M.over(ym); }) };']
];
let allRed = true;
muts.forEach(([h, name, a, b]) => {
    if (src.split(a).length !== 2) { console.log('ANCHOR ' + (src.split(a).length - 1) + 'x: ' + name); allRed = false; return; }
    fs.writeFileSync('mutca.js', src.replace(a, () => b));
    let out = '', crashed = false;
    try { out = execSync('node ' + h, { env: Object.assign({}, process.env, { JITA_SRC: 'mutca.js' }), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 120000 }); }
    catch (e) { out = e.stdout || ''; crashed = !(/FAILURE/.test(out) || require('./finished').finished(out)); }
    const fails = out.split('\n').filter((l) => /^  FAIL  /.test(l));
    const red = crashed || fails.length > 0 || /FAILURE/.test(out);
    if (!red) { allRed = false; }
    console.log((red ? 'RED   ' : 'GREEN ') + h.replace('-check.js', '') + '  ' + name + '  (' + fails.length + (crashed ? ', crashed' : '') + ')' +
        (fails[0] ? '  e.g.' + fails[0].replace(/^  FAIL /, '').slice(0, 90) : ''));
});
if (fs.existsSync('mutca.js')) { fs.unlinkSync('mutca.js'); }
console.log(allRed ? '\nevery mutation caught' : '\nSOME MUTATION SURVIVED');
