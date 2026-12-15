// mutate-votestab.js - breaks each part of the Attached to tab (v3.61.0: _tabs, _pickTab, render's switch, renderVotes,
// the snapshot, the worker's cosines) and requires votestab-check to go red. A crashed harness counts as red.
const fs = require('fs');
const { execSync } = require('child_process');
const src = fs.readFileSync(process.env.JITA_SRC || require('path').join(__dirname, '..', 'JiTA.user.js'), 'utf8').replace(/\r\n/g, '\n');
const H = 'votestab-check.js';
const NULLTABS = "\n        JiTA.ui._tabs(null);   // a bug report's tabs belong to its own two lists";
const muts = [
    // ---- the tabs ----
    [H, 'the tabs shown with the votes off', 'if (!active || !JiTA.votes.on()) { $t.empty(); return; }', 'if (!active) { $t.empty(); return; }'],
    [H, 'another list keeps the tabs', 'if (!active || !JiTA.votes.on()) { $t.empty(); return; }', 'if (!JiTA.votes.on()) { $t.empty(); return; }'],
    [H, 'the count never kept', "        if (typeof n === 'number') { U._tabN = { key: U.currentKey, n: n }; }\n", ''],
    [H, 'another report\'s count shown', 'var known = (U._tabN && U._tabN.key === U.currentKey) ? U._tabN.n : null;', 'var known = U._tabN ? U._tabN.n : null;'],
    [H, 'none reads no count', "(typeof known === 'number' ? ' (' + known + ')' : '')", "(known ? ' (' + known + ')' : '')"],
    [H, 'the title kept beside the tabs', "        $('#jita-sd-title').text('');\n        $t.empty();\n", '        $t.empty();\n'],
    [H, 'the tabs drawn twice', "        $t.empty();\n        [['similar'", "        [['similar'"],
    [H, 'no tab picked', 'var on = tab[0] === active;', 'var on = false;'],
    [H, 'the picked tab not said', ".attr('aria-selected', on ? 'true' : 'false')", ".attr('aria-selected', 'false')"],
    [H, 'a tab no keyboard reaches', 'role="tab" tabindex="0"></span>\')', 'role="tab"></span>\')'],
    // ---- picking one ----
    [H, 'picking the tab shown draws it again', '        if (!!U.votesMode === want) { return; }\n', ''],
    [H, 'a pick leaves the filter menu open', '        U.votesMode = want;\n        U._closeFilterMenu();\n', '        U.votesMode = want;\n'],
    [H, 'a pick draws nothing', '        U._closeFilterMenu();\n        U._rerenderCurrent();\n', '        U._closeFilterMenu();\n'],
    [H, 'a click on a tab does nothing', "        $(document).on('click', '.jita-sd-tab', function () { JiTA.ui._pickTab(this.getAttribute('data-tab')); });\n", ''],
    [H, 'Enter on a tab does nothing', "if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); JiTA.ui._pickTab(", "if (false) { e.preventDefault(); JiTA.ui._pickTab("],
    // ---- render: which list ----
    [H, 'a funnel view keeps the tab open', '        if (JiTA.ui.reporterMode || JiTA.ui.simReportsMode || JiTA.ui.trendMode) { JiTA.ui.votesMode = false; }\n', ''],
    [H, 'Attached to never drawn', '        if (JiTA.ui.votesMode && JiTA.votes.on()) { return JiTA.ui.renderVotes(key, background); }\n', ''],
    [H, 'Attached to drawn with the votes off', 'if (JiTA.ui.votesMode && JiTA.votes.on()) {', 'if (JiTA.ui.votesMode) {'],
    [H, 'the tab left open with the votes off', '        JiTA.ui.votesMode = false;   // the votes switched off in Settings while the tab was open\n', ''],
    [H, 'Attached to always drawn in the foreground', 'return JiTA.ui.renderVotes(key, background); }', 'return JiTA.ui.renderVotes(key); }'],
    [H, 'Similar defects draws no tabs', "        JiTA.ui._tabs('similar');                       // ...which the tabs take the place of, while the votes are on\n", ''],
    [H, 'Similar defects drawn under Attached to', 'JiTA.ui.simReportsMode || JiTA.ui.trendMode || JiTA.ui.votesMode; };', 'JiTA.ui.simReportsMode || JiTA.ui.trendMode; };'],
    [H, 'the tab\'s count never told', "                    if (out.votes) { JiTA.ui._tabs('similar', Math.min(Object.keys(out.votes).length, JiTA.TOP_N)); }\n", ''],
    [H, 'the tab\'s count not cut as the list is', 'Math.min(Object.keys(out.votes).length, JiTA.TOP_N)', 'Object.keys(out.votes).length'],
    // ---- the Attached to list ----
    [H, 'Attached to has no tabs', "        U._tabs('votes');\n", ''],
    [H, 'Attached to keeps the ranking mode', "        $('#jita-sd-mode').text('');                                  // the votes are no ranking mode of their own\n", ''],
    [H, 'Attached to reads no log', '        U.renderLogLink(key, background);\n', ''],
    [H, 'Attached to blanks the list in the background', "if (!background) { $('#jita-sd-list').empty(); U.setStatus('Finding the defects", "if (true) { $('#jita-sd-list').empty(); U.setStatus('Finding the defects"],
    [H, 'Attached to never goes stale', 'var stale = function () { return U.currentKey !== key || !U.votesMode || U.reporterMode || U.simReportsMode || U.trendMode; };', 'var stale = function () { return false; };'],
    [H, 'Attached to drawn after Similar defects is picked', 'return U.currentKey !== key || !U.votesMode || U.reporterMode', 'return U.currentKey !== key || U.reporterMode'],
    [H, 'Attached to drawn under a funnel view', ' || !U.votesMode || U.reporterMode || U.simReportsMode || U.trendMode; };', ' || !U.votesMode; };'],
    [H, 'the votes asked without the filter box', 'return JiTA.votes.forReport(text, key, created, terms);', 'return JiTA.votes.forReport(text, key, created, []);'],
    [H, 'a report with no text asks anyway', "            if (!text) { U.setStatus('Could not read this issue’s text.'); return null; }\n", ''],
    [H, 'the list not cut', 'var rows = JiTA.votes.list(votes).slice(0, JiTA.TOP_N);', 'var rows = JiTA.votes.list(votes);'],
    [H, 'the tab not told the count', "            U._tabs('votes', rows.length);\n", ''],
    [H, 'no % asked', "return JiTA.rank._cosines(text, 'defects', rows.map(function (r) { return r.key; })).then(function (cos) {", 'return Promise.resolve({}).then(function (cos) {'],
    [H, 'the % uncapped', 'r.pct = Math.round(Math.max(0, Math.min(1, cos[r.key])) * 100); }', 'r.pct = Math.round(cos[r.key] * 100); }'],
    [H, 'a cosine not a number read as one', "if (typeof cos[r.key] === 'number' && isFinite(cos[r.key])) {", "if (typeof cos[r.key] === 'number') {"],
    [H, 'drawn after the % for a list left behind', '                if (stale()) { return; }\n                rows.forEach(function (r) {', '                rows.forEach(function (r) {'],
    [H, 'nothing fetched reads as nothing like it', "U.setStatus(!stored ? 'The attached reports", "U.setStatus(false ? 'The attached reports"],
    [H, 'the filters left out of the word', ": (terms.length || U._filtersActive()) ? 'No report attached", ": (false) ? 'No report attached"],
    [H, 'the filter box left out of the word', '(terms.length || U._filtersActive())', '(U._filtersActive())'],
    [H, 'a store that cannot count fails the list', '.then(null, function () { return 1; })', ''],
    [H, 'the rows never drawn', '                for (var i = 0; i < rows.length; i++) { $list.append(U._voteItem(rows[i])); }\n', ''],
    [H, 'a failure without Retry', "U.setStatusAction('Error: ' + (e && e.message || e), 'Retry', function () { U._rerenderCurrent(); });", "U.setStatus('Error');"],
    // ---- the snapshot, and the other lists ----
    [H, 'the snapshot keeps no tabs', "            tabs: tb ? tb.innerHTML : '',\n", ''],
    [H, 'the tabs not put back', "        if (tb) { tb.innerHTML = s.tabs || ''; }", ''],
    [H, 'a snapshot put back over Attached to', '|| JiTA.ui.trendMode || JiTA.ui.votesMode) { return; }', '|| JiTA.ui.trendMode) { return; }'],
    [H, 'Matching bug reports keep the tabs', "$('#jita-sd-title').text('Matching bug reports');" + NULLTABS, "$('#jita-sd-title').text('Matching bug reports');"],
    [H, 'the reporter\'s reports keep the tabs', "$('#jita-sd-title').text('Reports by this reporter');" + NULLTABS, "$('#jita-sd-title').text('Reports by this reporter');"],
    [H, 'similar open reports keep the tabs', "$('#jita-sd-title').text('Similar open reports');" + NULLTABS, "$('#jita-sd-title').text('Similar open reports');"],
    [H, 'the trending list keeps the tabs', "$('#jita-sd-title').text('Trending defects');" + NULLTABS, "$('#jita-sd-title').text('Trending defects');"],
    [H, 'a new issue opens on Attached to', '            JiTA.ui.votesMode = false;       // ...and to the Similar defects tab\n', ''],
    [H, 'the floating panel has no tab row', "            '  <div id=\"jita-sd-tabs\" role=\"tablist\"></div>' +\n", ''],
    [H, 'the sidebar has no tab row', "return '<div id=\"jita-sd-tabs\" role=\"tablist\"></div>' +", "return '' +"],
    [H, 'an empty tab row shows', '#jita-sd-tabs:empty { display: none; }', '#jita-sd-tabs:empty { display: flex; }'],
    [H, 'an empty title shows', '#jita-sd-title:empty { display: none; }', '#jita-sd-title:empty { display: block; }'],
    [H, 'the tabs show on a folded panel', '#jita-sd-panel.collapsed #jita-sd-tabs, ', ''],
    [H, 'the picked tab not underlined', '.jita-sd-tab.on { color: #e6e6e6; border-bottom-color: #4c9aff; }', '.jita-sd-tab.on { color: #e6e6e6; }'],
    [H, 'the picked tab not underlined in the sidebar', '#jita-side-group .jita-sd-tab.on { color: var(--ds-text-selected, #0c66e4); border-bottom-color: var(--ds-border-selected, #0c66e4); }', '#jita-side-group .jita-sd-tab.on { color: var(--ds-text-selected, #0c66e4); }'],
    [H, 'a tab reached by keyboard shows nothing', '.jita-sd-tab:focus-visible { background: #2c333a; }', '.jita-sd-tab:focus-visible { }'],
    // ---- the worker's cosines ----
    [H, 'the worker does not take the request', "            else if (type === 'cosines') { result = await cosines(payload); }\n", ''],
    [H, 'the worker scores every row', 'if (want[entries[i].key]) { hits.push(entries[i]); }', 'hits.push(entries[i]);'],
    [H, 'the worker embeds with nothing to score', '        if (!hits.length) { return { results: out }; }\n        var q = await qEmbed', '        var q = await qEmbed'],
    [H, 'the bug reports scored from the defects', "var entries = payload.scope === 'ebr' ? vecCache.ebr : vecCache.defects, want = {}", 'var entries = vecCache.defects, want = {}'],
    [H, 'the worker scores before its index is ready', "        await ensureIndexes();\n        var entries = payload.scope === 'ebr' ? vecCache.ebr : vecCache.defects, want = {}", "        var entries = payload.scope === 'ebr' ? vecCache.ebr : vecCache.defects, want = {}"],
    [H, 'the worker answers something else than the cosine', 'out[e.key] = s;', 'out[e.key] = s * s;']
];
let allRed = true;
muts.forEach(([h, name, a, b]) => {
    if (src.split(a).length !== 2) { console.log('ANCHOR ' + (src.split(a).length - 1) + 'x: ' + name); allRed = false; return; }
    fs.writeFileSync('mutvt.js', src.replace(a, () => b));
    let out = '', crashed = false;
    try { out = execSync('node ' + h, { env: Object.assign({}, process.env, { JITA_SRC: 'mutvt.js' }), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 60000 }); }
    catch (e) { out = e.stdout || ''; crashed = !(/FAILURE/.test(out) || require('./finished').finished(out)); }
    const fails = out.split('\n').filter((l) => /^  FAIL  /.test(l));
    const red = crashed || fails.length > 0 || /FAILURE/.test(out);
    if (!red) { allRed = false; }
    console.log((red ? 'RED   ' : 'GREEN ') + h.replace('-check.js', '') + '  ' + name + '  (' + fails.length + (crashed ? ', crashed' : '') + ')' +
        (fails[0] ? '  e.g.' + fails[0].replace(/^  FAIL /, '').slice(0, 90) : ''));
});
if (fs.existsSync('mutvt.js')) { fs.unlinkSync('mutvt.js'); }
console.log(allRed ? '\nevery mutation caught' : '\nSOME MUTATION SURVIVED');
