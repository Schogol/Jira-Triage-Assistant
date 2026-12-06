// mutate-actswindows.js - breaks each guard of Player actions' windows opened and the more of the session (v3.67.0) and
// requires actswindows-check to go red. A crashed harness counts as red.
const fs = require('fs');
const { execSync } = require('child_process');
const src = fs.readFileSync(process.env.JITA_SRC || require('path').join(__dirname, '..', 'JiTA.user.js'), 'utf8').replace(/\r\n/g, '\n');
const H = 'actswindows-check.js', TMP = 'mutaw.js';
const muts = [
    // ---- reading calls ----
    [H, 'the reading calls are not read', "var read = own(A.READS), def = own(A.CALLS) || (read ? ['ui', read] : null),", "var read = null, def = own(A.CALLS),"],
    [H, 'a reading call\'s hover does not say it may be a reload', "                ev[ev.length - 1].hint = 'A call that only reads, sent as a window or tab shows what it reads: when it opens, or when it reloads while open.';\n", ''],
    [H, 'the windows restored at login are rows of their own', "        out.rows = A._fold(A._restored(A._slices(", "        out.rows = A._fold((A._slices("],
    [H, 'windows long after logging in count as restored', 'r.t >= lg.t - 10000 && r.t - lg.t <= A.READ_BURST;', 'r.t >= lg.t - 10000;'],
    [H, 'the windows restored do not say what they are', " + names.join('; ') + '.';", " + '.';"],
    [H, 'the windows restored keep only the first call', '            got.forEach(function (r) { if (names.indexOf(r.a) < 0) { names.push(r.a); } if (r !== first) { first.raw = first.raw.concat(r.raw); r.gone = true; } });', "            got.forEach(function (r) { if (names.indexOf(r.a) < 0) { names.push(r.a); } if (r !== first) { r.gone = true; } });"],
    [H, 'a call not tied to one window is listed', "        'userSvc::CastUpvote': 'Gave a thumbs up in the feedback box'\n", "        'userSvc::CastUpvote': 'Gave a thumbs up in the feedback box',\n        'bountyProxy::GetKillRightsOnCharacters': 'Looked up kill rights'\n"],
    // ---- log lines ----
    [H, 'the fitting simulation is not read', '        } else if ((r = /PAT: Wrap: \\W*Enter MakeShipActive with self= <[^>]*fittingDogmaLocation[^>]*>', '        } else if ((r = /PAT: Wrap: \\W*Enter MakeShipActive with self= <[^>]*fittingDogmaLocationX[^>]*>'],
    [H, 'the simulation\'s nested lines are rows of their own', '            if (st.sim && st.sim.ty === r[1] && t - st.sim.t <= 2000) { st.sim.raw.push(raw); return; }\n', ''],
    [H, 'the safe log off and its call are two rows', "SAME: ['Created a contract', 'Bought items with Multibuy', 'Asked for a safe log off'],", "SAME: ['Created a contract', 'Bought items with Multibuy'],"],
    [H, 'the shipcaster line is not read', "            ev.push({ t: t, k: 'jumpcmd', log: true, to: r[2] || null, a: 'Jumped through a shipcaster', hint: '', left: '', raw: [raw] });\n", ''],
    [H, 'character customization is a row a line', '            if (st.doll && t - st.doll.t <= 5000) { if (st.doll.raw.length < 12) { st.doll.raw.push(raw); } return; }\n', ''],
    [H, 'an item with no preview is not named', "ev.push(A._row(t, 'ui', 'Previewed an item that has no preview', A._id('Y', r[1]), raw));", "ev.push(A._row(t, 'ui', 'Previewed an item that has no preview', '', raw));"],
    [H, 'local chat switching late does not say where', "'To ' + A._id('s', r[1]) + ' while in ' + A._id('s', r[2])", "''"],
    // ---- the session line ----
    [H, 'a move to another station is no row', '            if (ch.stationid && ch.stationid[0] && ch.stationid[1] && ch.stationid[0] !== ch.stationid[1]) {', '            if (false) {'],
    [H, 'a new region is not said', "        if (r.region) { r.hint = (r.hint ? r.hint + '\\n' : '') + 'Entered region ' + ((N && N.region(r.region)) || r.region) + '.'; }", ''],
    [H, 'a region is not kept with the jump', 'region: rg && rg[0] && rg[1] && rg[0] !== rg[1] ? rg[1] : null,', 'region: null,'],
    [H, 'the roles where the player is count as roles changed', "ROLES: ['rolesAtAll', 'rolesAtHQ', 'rolesAtBase', 'rolesAtOther'],", "ROLES: ['corprole', 'rolesAtAll', 'rolesAtHQ', 'rolesAtBase', 'rolesAtOther'],"],
    [H, 'roles changed does not say which', "row('Corporation roles changed', '', 'The corporation gave or took roles (' + roles.join(', ') + ' changed).');", "row('Corporation roles changed', '', '');"],
    [H, 'a new corporation is no row', "        if (co && co[0] && co[1] && co[0] !== co[1]) { row('Changed corporation', 'Corporation ' + co[0] + ' to corporation ' + co[1]); }\n", ''],
    [H, 'leaving an alliance is said as joining one', "row(!al[0] ? 'Joined an alliance' : !al[1] ? 'Left the alliance' : 'Changed alliance'", "row(al[1] ? 'Joined an alliance' : 'Changed alliance'"],
    [H, 'a militia is not named', "A._id('F', wf[1] || wf[0])", "'Faction ' + (wf[1] || wf[0])"],
    [H, 'a faction is not looked up', "low === 'f' ? N.faction(id) : N.type(id)", 'N.type(id)']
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
