// mutate-acts.js - breaks each guard of Player actions (JiTA.acts, v3.55.0) and requires acts-check to go red. A crashed
// harness counts as red. The entry in the viewer's file list and the list in its pane are broken in mutate-layout.js.
const fs = require('fs');
const { execSync } = require('child_process');
const src = fs.readFileSync(process.env.JITA_SRC || require('path').join(__dirname, '..', 'JiTA.user.js'), 'utf8').replace(/\r\n/g, '\n');
const H = 'acts-check.js', TMP = 'mutpa.js';
const muts = [
    // ---- reading the files ----
    [H, 'midnight is not counted', '            if (prev >= 0 && s < prev - 3600) { day++; }   // the clock went back by more than an hour: midnight passed\n', ''],
    [H, 'a service call counts twice or three times', "if (kind === 'RemoteServiceCall' && base.indexOf(OBJ) !== 0) { name = base; }", "if (kind.indexOf('ServiceCall') >= 0 && base.indexOf(OBJ) !== 0) { name = base; }"],
    [H, 'calls stay in the order they ended', '        return out.sort(function (a, b) { return a.t - b.t || a.o - b.o; });', '        return out;'],
    // ---- dates ----
    [H, 'an exception\'s day-first date is not read', '        if (a > 12 && b <= 12) { return { y: y, mo: b, d: a, tod: tod }; }\n', ''],
    [H, 'an exception\'s date that could be either dates the log', '        return start && a <= 12 ? { y: y, mo: a, d: b, tod: tod } : null;', '        return a <= 12 ? { y: y, mo: a, d: b, tod: tod } : null;'],
    [H, 'a line dated before midnight and logged after it stays on that day', 'if (w.tod - L[i].s > 43200) { day += 86400000; }', 'if (false) { day += 86400000; }'],
    [H, 'methodcalls.txt dates a log that ended before midnight on the next day', '        if (t > last + 3600000) { base -= 86400000; } else if (t < last - 82800000) { base += 86400000; }', ''],
    // ---- the actions ----
    [H, 'lines inside a stacktrace block are read as actions', String.raw`            if (e.s === st.blk.s && e.d === st.blk.d && !/^(EXCEPTION|STACKTRACE) #\d+/.test(m)) {`, '            if (false) {'],
    [H, 'an exception\'s message is not read', String.raw`                if (st.blk.exc && !st.blk.info && (r = /^Formatted exception info:\s*(.*)$/.exec(m))) { st.blk.info = r[1]; }`, ''],
    [H, 'the client\'s start is listed each time it is logged', "            if (once('start')) {", '            if (true) {'],
    [H, 'the bug report window is listed for each of its lines', "            if (once('report')) {", '            if (true) {'],
    [H, 'logging in is three rows', "                ev.push(A._row(t, 'session', 'Logged in', at.length ? 'In ' + at.join(', ') : '', raw));\n                return;", "                ev.push(A._row(t, 'session', 'Logged in', at.length ? 'In ' + at.join(', ') : '', raw));"],
    [H, 'the game\'s own label stays on a destination', String.raw`.replace(/^[^:：]{1,30}[:：]\s*/, '')`, ''],
    [H, 'a warp is never paired with its landing', '            var s = starts.length && e.t - starts[starts.length - 1].t <= A.WARP_MAX ? starts.pop() : null;', '            var s = null;'],
    [H, 'a replaced warp is lost', "        else if (replaced) { A._turn(o, 'move', 'Tried to warp', 'No landing was logged after it: the warp was stopped, refused, or replaced by another warp.', o.hint); }\n", ''],
    [H, 'a landing from before methodcalls.txt begins is taken for one with no command', '                var late = mcFrom !== null && e.t >= mcFrom;', '                var late = true;'],
    [H, 'a wormhole jump is not paired with its arrival', "gatecmd: 'gate', wh: 'wh', whcmd: 'wh',", "gatecmd: 'gate', whcmd: 'wh',"],
    [H, 'a jump bridge request is not paired with its arrival', "bridgecmd: 'bridge', cynocmd", 'cynocmd'],
    [H, 'a stargate request stays a row of its own', "apjump: 'gate', gatecmd: 'gate',", "apjump: 'gate',"],
    [H, 'docking stays a row of its own', "                if (dock) { dock.raw = e.raw.concat(dock.raw); e.k = 'gone'; }", "                if (false) { dock.raw = e.raw.concat(dock.raw); e.k = 'gone'; }"],
    // ---- travel and ship changes (v3.62.0) ----
    [H, 'a mission warp is no warp start', "        'WarpToLocation': ['warp', '', 'A warp to a mission location: an agent\\'s bookmark.'],", ''],
    [H, 'an acceleration gate is not paired with its landing', "if (e.k === 'warp' || e.k === 'accel') { starts.push(e); continue; }", "if (e.k === 'warp') { starts.push(e); continue; }"],
    [H, 'an acceleration gate\'s request and its line are two', 'cynocmd: [-60000, 60000], accel: [-60000, 0] },', 'cynocmd: [-60000, 60000] },'],
    [H, 'a jump bridge line is not one with its call', 'JOIN: { bridgecmd: [0, 15 * 60000], ', 'JOIN: { '],
    [H, 'a cyno jump\'s line and its call are two', ' cynocmd: [-60000, 60000],', ''],
    [H, 'an acceleration gate with no landing says it was taken whether its line came or not', "o.log ? 'Took an acceleration gate' : 'Tried to take an acceleration gate'", "'Took an acceleration gate'"],
    [H, 'the autopilot\'s jump line is not read', "            ev.push({ t: t, k: 'apjump', gate: r[1], name: r[3], raw: [raw] });\n", ''],
    [H, 'an autopilot jump is not named', "(ap ? A._id('s', e.to, ap.name) + ', on autopilot' : A._id('s', e.to))", "A._id('s', e.to)"],
    [H, 'the autopilot through a jump bridge is a stargate jump', "q.k === 'apjump' && bridge ? 'bridge' : A.JUMPS[q.k]", 'A.JUMPS[q.k]'],
    [H, 'a cyno jump line is not read', '        } else if ((r = A._cyno(m))) {', '        } else if (false) {'],
    [H, 'a cyno jump line is the jump to any system', "            if (q.k === 'cynocmd' && q.to && q.to !== e.to) { continue; }\n", ''],
    [H, 'a stargate jump line from another system is the jump', "            if ((q.k === 'gate' || q.k === 'wh') && q.from !== e.from) { continue; }\n", ''],
    [H, 'a jump looks back past the system before', 'for (j = i - 1; j > prev && e.t - ev[j].t <= A.WARP_MAX; j--) {', 'for (j = i - 1; j >= 0 && e.t - ev[j].t <= A.WARP_MAX; j--) {'],
    [H, 'the first request found, not the nearest, says which jump', 'if (!near || at > (near.t2 || near.t)) { near = q; }', 'if (!near) { near = q; }'],
    [H, 'only one line of a jump goes into its row', 'mine = got.filter(function (q) { return kind(q) === g; }).reverse()', 'mine = [near]'],
    [H, 'a cyno or other jump has no text of its own', 'named ? named.a : A.JUMP_ROW[g]', 'A.JUMP_ROW[g]'],
    [H, 'an arrival with no jump does not say what it can have been', "'No jump was logged before it: a jump clone, for example, or an Abyssal gate or a shipcaster before methodcalls.txt begins.'", "''"],
    [H, 'an Abyssal entry with no jump says it entered', '(x.left || /^Jumped /.test(x.a))', '(/^Jumped /.test(x.a))'],
    [H, 'a ship change\'s two logs are two rows', "                if (q.k === 'ship' && q.from === e.from && (!q.to || !e.to || q.to === e.to)) {", '                if (false) {'],
    [H, 'a ship change in space is said to be docked', '                    e.space = e.space || q.space;\n', ''],
    [H, 'the fitting\'s line naming the new ship is not read', 'var ld = st.load && st.load.d === e.d && e.s - st.load.s <= 5 ? st.load : null;', 'var ld = null;'],
    [H, 'boarding is not read', "(q.k === 'board' && q.id === e.to) || ", ''],
    [H, 'ejecting is not read', " || (q.k === 'eject' && q.id === e.from)", ''],
    [H, 'a self-destruct is not tied to the ship change it led to', '                else if (q.sd && q.sd === e.from) { why = q; }\n', ''],
    [H, 'the capsule\'s death takes no clone station', "                else if (q.k === 'row' && q.dock && !dk && Math.abs(dt) <= A.DEATH_NEAR) { dk = q; parts.push(q); }\n", ''],
    [H, 'the capsule\'s death takes the ship lost before it', "else if (q.k === 'ship' && dt >= 0 && dt <= A.DEATH_NEAR)", "else if (q.k === 'ship' && dt >= -A.SHIP_NEAR && dt <= A.DEATH_NEAR)"],
    [H, 'the capsule\'s death lists the session change twice', '.filter(function (s, k, all) { return all.indexOf(s) === k; });', ';'],
    [H, 'why the autopilot went off is not put in words', 'A.AP_OFF[r] || A._apHand(r) || r', 'r'],
    [H, 'steering by hand is not put in words', 'A.AP_OFF[r] || A._apHand(r) || r', 'A.AP_OFF[r] || r'],
    [H, 'a dock request is not paired with the dock', "(e.k === 'dockcmd' || q.dock === e.id)", 'q.dock === e.id'],
    [H, 'a structure dock is not known from its undock', "                else if (e.name === 'structureDocking::Dock' && (out = A._undockAfter(ev, i))) {", '                else if (false) {'],
    [H, 'a structure dock is known from an undock after the ship moved on', "            if (q.k === 'sys' || (q.k === 'row' && /^(Warped|Landed|Jumped|Took an acceleration gate|Docked|Lost the capsule|Logged off|Logged in|At the character selection)/.test(q.a))) { return null; }\n", ''],
    [H, 'a structure undock request is not paired with the undock', "                var und = A._after(ev, i, function (q) { return q.k === 'row' && q.undock === 'structure'; });", '                var und = null;'],
    [H, 'a request in the same second as its line, sorted after it, is missed', '        while (j > 0 && ev[j - 1].t === ev[i].t) { j--; }\n', ''],
    // ---- more commands and kinds of row (v3.63.0) ----
    [H, 'a contract read from both files is two rows', "SAME: ['Created a contract', 'Bought items with Multibuy', 'Asked for a safe log off'],", "SAME: ['Bought items with Multibuy', 'Asked for a safe log off'],"],
    [H, 'a Multibuy read from both files is two rows', "SAME: ['Created a contract', 'Bought items with Multibuy', 'Asked for a safe log off'],", "SAME: ['Created a contract', 'Asked for a safe log off'],"],
    [H, 'a call\'s line goes after the log line in the hover, whenever it came', 'to.raw = r.t <= to.t ? r.raw.concat(to.raw) : to.raw.concat(r.raw);', 'to.raw = to.raw.concat(r.raw);'],
    [H, 'what a Multibuy bought is not read', "        while ((m = re.exec(msg))) { got.push(A._id('y', m[1]) + ': ' + m[3] + ' at ' + isk(m[2])); }\n", ''],
    [H, 'a Multibuy\'s total is left out', "(tot ? ', ' + isk(tot[1]) : '')", "''"],
    [H, 'local chat\'s kinds are not put in words', "(A.LOCAL[r[1]] || r[1]) + ' to ' + (A.LOCAL[r[2]] || r[2])", "r[1] + ' to ' + r[2]"],
    [H, 'an asset search is not read', "            ev.push(A._row(t, 'ui', 'Searched assets', '', raw));\n", ''],
    [H, 'the hacking game is not one row', "        'hackingMgr::UsedUtilityElement': ['act', 'Played the hacking game'],", "        'hackingMgr::UsedUtilityElement': ['act', 'Used a utility in the hacking game'],"],
    [H, 'a call that only reads is listed', "        'search::QuickQuery': ['ui', 'Searched'],\n", "        'search::QuickQuery': ['ui', 'Searched'],\n        'insuranceSvc::GetInsurancePrice': ['ui', 'Looked at insurance'],\n"],
    [H, 'a kind\'s button does not count its rows', '        b.rows.forEach(function (r) { count[r.cat] = (count[r.cat] || 0) + 1; });', '        b.rows.forEach(function (r) { count[r.cat] = 1; });'],
    [H, 'the marks get a button', "['no', 'Game messages'], ['ctx', 'Client']],", "['no', 'Game messages'], ['ctx', 'Client'], ['mark', 'Marks']],"],
    [H, 'a contract keeps the category it had', "            ev.push(A._row(t, 'market', 'Created a contract',", "            ev.push(A._row(t, 'act', 'Created a contract',"],
    [H, 'the directional scanner is not listed', "        'ConeScan': ['act', 'Used the directional scanner'],\n", ''],
    // ---- the list ----
    [H, 'repeats are not folded', "            if (p && p.cat !== 'mark' && p.a === r.a && (p.fold ? p.fold === r.fold : p.x === r.x) && r.t - (p.end || p.t) <= 300000) {", '            if (false) {'],
    [H, 'nothing marks where methodcalls.txt starts', "            ev.push(A._row(out.mcFrom, 'mark', 'methodcalls.txt starts here', 'From here on the server calls are listed too: warp starts, d-scan, target locks, modules.'));\n            ev[ev.length - 1].first = true;\n", ''],
    [H, 'the mark sorts after what happened in its second', "(b.first ? 1 : 0) - (a.first ? 1 : 0) || ", ''],
    [H, 'Copy leaves out the days', "            if (day && day !== lastDay) { out.push('', day); lastDay = day; }\n            out.push(A._time(r.t)", '            out.push(A._time(r.t)'],
    [H, 'what the files say is not escaped', '<td class="jpa-a">\' + H(r.a) +', '<td class="jpa-a">\' + r.a +'],
    // ---- a row's lines: the hover card, the chooser, finding a line in the log parser's view (v3.57.0) ----,
    [H, "lines that read the same are not counted (logs.txt)", "            same[line] = k + 1;\n            out.push({ s: s,", "            out.push({ s: s,"],
    [H, "lines that read the same are not counted (methodcalls.txt)", "            same[line] = n + 1;\n", ""],
    [H, "a log line is cut at 400 again", "raw = { f: 'logs.txt', line: e.line, k: e.k }", "raw = { f: 'logs.txt', line: e.line.slice(0, 400), k: e.k }"],
    [H, "the card leaves out why the row says what it says", "        if (r.hint) { out += '<div class=\"jpa-tip-hint\">' + H(r.hint) + '</div>'; }\n", ""],
    [H, "the card leaves out how many there were", "        if (r.n > 1) { out += '<div class=\"jpa-tip-hint\">' + r.n + ' times, the last at ' + A._time(r.end) + '</div>'; }\n", ""],
    [H, "the card shows every line", "shown = lines.slice(0, A.TIP_LINES)", "shown = lines"],
    [H, "the card shows a message whole", "        if (msg.length > A.TIP_CHARS) { msg = msg.slice(0, A.TIP_CHARS) + '…'; }\n", ""],
    [H, "the card does not escape a message", "'<div class=\"jpa-tip-msg\">' + H(msg) + '</div></div>'", "'<div class=\"jpa-tip-msg\">' + msg + '</div></div>'"],
    [H, "a warning is not in its colour", "(/^(warning|error)$/.test(type) ? ' jpa-tip-' + type : '')", "''"],
    [H, "a call keeps its date in the card", "return s.f === 'logs.txt' || s.f === 'lastcrashes.txt' ? c0 : c0.slice(-8);", "return c0;"],
    [H, "a row read from both files says a click opens one", "(files.length > 1 ? 'Click to open it in ' + files.join(' or ') : 'Click to open this line in ' + files[0])", "('Click to open this line in ' + files[0])"],
    [H, "the chooser has no times", "H(A._lineTime(A._firstIn(r, f)))", "''"],
    [H, "a mark can be clicked", "(r.raw.length ? ' jpa-go' : '')", "' jpa-go'"],
    [H, "the search does not look through the lines", "var q = [r.hint].concat(r.num ? [r.num] : [], r.raw.map(function (s) { return s.f + ' ' + s.line; })).join(' ');", "var q = [r.hint].concat(r.num ? [r.num] : []).join(' ');"],
    [H, "seek takes a view still being drawn", "if (!tc || tc.style.display !== 'table' || !tc.tBodies", "if (!tc || !tc.tBodies"],
    [H, "seek takes another file's view", " || A._viewOf(tc) !== src.f) { return null; }", ") { return null; }"],
    [H, "seek takes the first of lines that read the same", "if (n++ === (src.k || 0)) { return rows[i]; }", "if (n++ === 0) { return rows[i]; }"],
    [H, "seek reads a count of repeats or a defect's link as the line", "(n.classList.contains('jita-sig-link') || n.classList.contains('jita-rep-badge'))", "false"],
    [H, "seek compares spacing", "    _squeeze: function (s) { return String(s == null ? '' : s).replace(/\\s+/g, ' ').trim(); },", "    _squeeze: function (s) { return String(s == null ? '' : s).trim(); },"],
    [H, "seek takes the first row of the time over the one that starts most like the line", "if (c > most) { most = c; like = rows[i]; }", "if (most < 0) { most = c; like = rows[i]; }"],
    [H, "seek takes the last of the rows that start alike", "if (c > most) { most = c; like = rows[i]; }", "if (c >= most) { most = c; like = rows[i]; }"],
    [H, "seek waits on for a line not in the view", "        return last || like || false;", "        return last || like || null;"],
    // ---- which igbr.zip ----
    [H, 'of two igbr.zip, the newest, whatever the viewer shows', '(shown ? Math.abs((a.size || 0) - shown) - Math.abs((b.size || 0) - shown) : 0) || ', ''],
    [H, 'any zip is read', "        var zips = (att || []).filter(function (a) { return JiTA.acts.ZIP.test(a.filename || '') && a.content; });", '        var zips = (att || []).filter(function (a) { return a.content; });']
];
let allRed = true;
// The harness has to pass on the script as it is first: one that cannot even start would count every breakage below as
// red, caught by nothing.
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
