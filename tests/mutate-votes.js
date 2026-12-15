// mutate-votes.js - breaks each part of attached reports voting (JiTA.votes, v3.60.0; marks and the Attached to tab v3.61.0) and requires
// votes-check (or synctail-check, for the sync's tail) to go red. A crashed harness counts as red.
const fs = require('fs');
const { execSync } = require('child_process');
const src = fs.readFileSync(process.env.JITA_SRC || require('path').join(__dirname, '..', 'JiTA.user.js'), 'utf8').replace(/\r\n/g, '\n');
const H = 'votes-check.js', T = 'synctail-check.js';
const muts = [
    // ---- who votes, for what ----
    [H, 'a relates link votes in full', 'LINK_W: { duplicate: 1, cloners: 1, clone: 1, relates: 0.5 },', 'LINK_W: { duplicate: 1, cloners: 1, clone: 1, relates: 1 },'],
    [H, 'a link to another bug report votes', "if (!other || !lw || /^EBR-/.test(other)) { return; }", 'if (!other || !lw) { return; }'],
    [H, 'a second, weaker link takes the weight', 'if (!(w[other] >= lw)) { w[other] = lw; }', 'w[other] = lw;'],
    [H, 'a report not Attached votes', "if (!iss || !/^attached$/i.test(String((f.status && f.status.name) || '').trim()) || !(t >= cutoff)) { return null; }", 'if (!iss || !(t >= cutoff)) { return null; }'],
    [H, 'a report filed before the window votes', "|| '').trim()) || !(t >= cutoff)) { return null; }", "|| '').trim())) { return null; }"],
    [H, 'a report left out of matching votes', 'return (row.to.length && !JiTA.util.isLeftOut(row)) ? row : null;', 'return row.to.length ? row : null;'],
    [H, 'a description kept whole', 'JiTA.util.toPlainText(f.description).slice(0, V.MAX_DESC)', 'JiTA.util.toPlainText(f.description)'],
    [H, 'a window of 180 days', '    DAYS: 365, ', '    DAYS: 180, '],
    // ---- the fetch ----
    [H, 'a later fetch asks only for attached reports, so one no longer attached stays', "(since ? 'updated >= \"' + since + '\"' : 'status = Attached')", "(since ? 'updated >= \"' + since + '\" AND status = Attached' : 'status = Attached')"],
    [H, 'every fetch fetches everything', "var since = (mark && mark.at && mark.v === V.V && mark.days === V.DAYS) ? JiTA.util.jqlSince(mark.at) : null;", 'var since = null;'],
    [H, 'a mark for another window carried on', ' && mark.v === V.V && mark.days === V.DAYS)', ' && mark.v === V.V)'],
    [H, 'a fetch switched off on the way moves the mark', '                if (!V.on()) { return Promise.resolve(false); }', '                if (!V.on()) { return Promise.resolve(true); }'],
    [H, 'the old ones never swept', "return JiTA.db.sweepMeta(V.PREFIX, function (v) { return !v || !(Date.parse(v.created) >= cutoff); })", 'return JiTA.db.sweepMeta(V.PREFIX, function () { return false; })'],
    [H, 'the other tabs never told', '                gmSet(V.STAMP_KEY, Date.now());   // every tab builds its index again\n', ''],
    [H, 'a report on screen not redrawn', "                if (/^EBR-/.test(JiTA.ui.currentKey || '')) { JiTA.ui.scheduleRender(); }   // Similar defects can count them now\n", ''],
    [H, 'a report never stored counts as deleted', '                        changed += n.put + n.deleted;', '                        changed += n.put + dels.length;'],
    [H, 'the store counts a delete of nothing', 'req.onsuccess = function () { if (req.result !== undefined) { deleted++; store.delete(k); } };', 'req.onsuccess = function () { deleted++; store.delete(k); };'],
    [H, 'two tabs fetch at once', 'navigator.locks.request(V.LOCK, { ifAvailable: true }, function (lock) { return lock ? V.fetch() : null; })', 'navigator.locks.request(V.LOCK, { ifAvailable: true }, function () { return V.fetch(); })'],
    [H, 'a fetch with the defect lists switched off', "        if (JITA_NO_JIRA_UI || !flagOn('similarDefects') || !V.on()) { return Promise.resolve(); }\n        if (V._running)", '        if (JITA_NO_JIRA_UI || !V.on()) { return Promise.resolve(); }\n        if (V._running)'],
    // ---- the votes for a report ----
    [H, 'a vote counts the same however far apart in time', 'var c = V.sim(rank) * (1 + V.TIME * Math.exp(-(isNaN(days) ? Infinity : days) / V.TAU));', 'var c = V.sim(rank);'],
    [H, 'a vote counts the same whatever its link', '                    p.cs.push(c * x.w);', '                    p.cs.push(c);'],
    [H, 'a report votes on itself', 'JiTA.rank._kwQuery(text, key), key, V.VOTERS)', 'JiTA.rank._kwQuery(text, key), null, V.VOTERS)'],
    [H, 'a hidden defect gets votes', 'if (!rec || JiTA.hidden.isHidden(k) || !JiTA.ui.passesFilter(rec)', 'if (!rec || !JiTA.ui.passesFilter(rec)'],
    [H, 'a filtered-out defect gets votes', ' || !JiTA.ui.passesFilter(rec) || (terms.length', ' || (terms.length'],
    [H, 'the filter box\'s words ignored', '(terms.length && !JITA_SH.matchTerms(hay, terms))', '(false)'],
    [H, 'the reports asked without the report\'s own wording', 'JITA_SH.bm25Score(ix.idx, JiTA.rank._kwQuery(text, key), key, V.VOTERS)', 'JITA_SH.bm25Score(ix.idx, text, key, V.VOTERS)'],
    [H, 'switched off, the reports still vote', "if (!flagOn('similarDefects') || !V.on() || !text) { return Promise.resolve({}); }", 'if (!text) { return Promise.resolve({}); }'],
    [H, 'the index never built again', 'if (V._ix && !V._dirty && V._ixStamp === stamp) { return Promise.resolve(V._ix); }', 'if (V._ix && !V._dirty) { return Promise.resolve(V._ix); }'],
    [H, 'a report left out is indexed', "V._ix = { idx: JITA_SH.keywordIndex(recs, function (x) { return !JiTA.util.isLeftOut(x); }), rows: by };", 'V._ix = { idx: JITA_SH.keywordIndex(recs, function () { return true; }), rows: by };'],
    [H, 'an index that failed is not built again', '}, function (e) { V._dirty = true; V._building = null; throw e; });', '}, function (e) { V._building = null; throw e; });'],
    // ---- one sum, the marks, the Attached to tab ----
    [H, 'every vote counts in full', 'return s + c * Math.pow(V.DECAY, i); }, 0);', 'return s + c; }, 0);'],
    [H, 'every vote is summed, not the largest 8', '.sort(function (a, b) { return b - a; }).slice(0, V.KEEP).reduce(', '.sort(function (a, b) { return b - a; }).reduce('],
    [H, 'a voted row does not say by whom', '            if (v && v.by && v.by.length) { r.votes = { n: v.by.length, by: v.by.slice() }; }\n', ''],
    [H, 'a defect no report is attached to is marked', 'if (v && v.by && v.by.length) { r.votes = {', 'if (v && v.by) { r.votes = {'],
    [H, 'Attached to lists a defect no report is attached to', "var keys = Object.keys(votes || {}).filter(function (k) { return votes[k] && votes[k].by && votes[k].by.length; });", 'var keys = Object.keys(votes || {});'],
    [H, 'Attached to ordered by key alone', 'keys.sort(function (a, b) { return (sum[b] - sum[a]) || (votes[b].by.length - votes[a].by.length) || ', 'keys.sort(function (a, b) { return '],
    [H, 'Attached to the smallest sum first', 'keys.sort(function (a, b) { return (sum[b] - sum[a]) || ', 'keys.sort(function (a, b) { return (sum[a] - sum[b]) || '],
    [H, 'a tie in Attached to goes by key alone', '(sum[b] - sum[a]) || (votes[b].by.length - votes[a].by.length) || ', '(sum[b] - sum[a]) || '],
    [H, 'an Attached to row has a % before one is found', 'created: rec.created, description: rec.description, pct: null, votes:', 'created: rec.created, description: rec.description, pct: 0, votes:'],
    [H, 'an Attached to row is not read from its record', 'return { key: k, project: rec.project, summary: rec.summary, status: rec.status, resolution: rec.resolution,', 'return { key: k, project: rec.project, summary: k, status: rec.status, resolution: rec.resolution,'],
    // ---- in the defect list ----
    [H, 'Keyword does not mark the rows', '                list = JiTA.votes.mark(list.slice(0, JiTA.TOP_N), got[1]);', '                list = list.slice(0, JiTA.TOP_N);'],
    [H, 'Keyword does not hand the votes on', "return { mode: 'Keyword', results: list, votes: got[1] || null };", "return { mode: 'Keyword', results: list };"],
    [H, 'Hybrid is not handed the votes', "JiTA.rank.suggest, keywordOnly, demote, boost, voted);", 'JiTA.rank.suggest, keywordOnly, demote, boost);'],
    [H, 'Hybrid does not mark the rows', '                if (got[1]) { JiTA.votes.mark(results, got[1]); }\n', ''],
    [H, 'Hybrid does not hand the votes on', "return { mode: 'Hybrid', results: results, votes: got[1] || null };", "return { mode: 'Hybrid', results: results };"],
    [H, 'the votes asked with the plain text and no filter', 'return votes || (votes = JiTA.votes.forReport(text, key, brCreated, filterTerms));', 'return votes || (votes = JiTA.votes.forReport(text, key, brCreated));'],
    [H, 'a keyword-only row never asks its cosine', 'JiTA.rank._cosines(text, scope, kwOnly)]).then(function (got) {', 'null]).then(function (got) {'],
    [H, 'every row asks its cosine', 'var kwOnly = bm.filter(function (b) { return !seen[b.key]; }).map(', 'var kwOnly = bm.filter(function () { return true; }).map('],
    [H, 'the cosine asked with the report key, not its text', 'JiTA.rank._cosines(text, scope, kwOnly)]', 'JiTA.rank._cosines(key, scope, kwOnly)]'],
    [H, 'the fusion takes no cosine handed in', '    Object.keys(more || {}).forEach(function (k) { if (cosByKey[k] === undefined) { cosByKey[k] = more[k]; } });\n', ''],
    [H, 'a cosine handed in wins over the semantic one', 'if (cosByKey[k] === undefined) { cosByKey[k] = more[k]; }', 'cosByKey[k] = more[k];'],
    [H, 'a row with no cosine reads 0%', 'rrf: rrf[k], pct: hasCos ? Math.round(Math.max(0, Math.min(1, cosByKey[k])) * 100) : null', 'rrf: rrf[k], pct: hasCos ? Math.round(Math.max(0, Math.min(1, cosByKey[k])) * 100) : 0'],
    [H, 'the list not sorted by %', '    topN.sort(function (a, c2) { return (c2.pct === null ? -1 : c2.pct) - (a.pct === null ? -1 : a.pct); });\n', ''],
    [H, 'a row with no % goes first', '(c2.pct === null ? -1 : c2.pct) - (a.pct === null ? -1 : a.pct)', '(c2.pct === null ? 101 : c2.pct) - (a.pct === null ? 101 : a.pct)'],
    [H, 'an older worker fails the list', ".then(function (r) { return (r && r.results) || {}; }, function () { return {}; });", '.then(function (r) { return (r && r.results) || {}; });'],
    [H, 'a call that throws fails the list', "return Promise.resolve().then(function () { return JiTA.worker.call('cosines', { text: text, scope: scope, keys: keys }); })", "return Promise.resolve(JiTA.worker.call('cosines', { text: text, scope: scope, keys: keys }))"],
    [H, 'a cosine asked of a worker that cannot run', 'if (!keys || !keys.length || !JiTA.worker || !JiTA.worker.usable()) { return Promise.resolve({}); }', 'if (!keys || !keys.length || !JiTA.worker) { return Promise.resolve({}); }'],
    [H, 'a cosine asked for no rows', 'if (!keys || !keys.length || !JiTA.worker', 'if (!keys || !JiTA.worker'],
    // ---- the card, the switch, when it runs ----
    [H, 'a card with votes has no ⊞', "        if (r.votes && r.votes.n) { U._mark('vote', S.vote, JiTA.votes.tip(r.votes), r.votes.n).appendTo($f); }   // attached reports like this one\n", ''],
    [H, 'a row found by its keywords alone reads null%', "        else if (r.pct === null) {\n            $('<span class=\"jita-sd-score\"></span>').text('kw')", "        else if (false) {\n            $('<span class=\"jita-sd-score\"></span>').text('kw')"],
    [H, 'an Attached to row with no % reads kw', "{ noScore: typeof r.pct !== 'number' });", '{});'],
    [H, 'the switch does not redraw', '                if (JiTA.votes.on()) { JiTA.votes.prepare(); }\n                JiTA.ui._rerenderCurrent();\n', '                if (JiTA.votes.on()) { JiTA.votes.prepare(); }\n'],
    [H, 'no fetch after a page load', "    setTimeout(function () { try { JiTA.votes.prepare(); } catch (e) { JiTA.caught('votes.prepare', e); } }, JiTA.votes.START_MS);   // the attached reports that vote on Similar defects\n", ''],
    [T, 'no fetch after a bug report sync', '        if (ebr) { JiTA.votes.prepare(); }                  // the reports attached since, which vote on Similar defects\n', ''],
    [H, 'the hover names every report', 'shown = by.slice(0, 5);', 'shown = by;'],
    // ---- the fetch seen (v3.60.1) ----
    [H, 'the first fetch shows nothing in the toast', "                    if (first) { JiTA.ui.work('votes', ", "                    if (false) { JiTA.ui.work('votes', "],
    [H, 'every fetch shows in the toast', "                    if (first) { JiTA.ui.work('votes', ", "                    if (true) { JiTA.ui.work('votes', "],
    [H, 'the first fetch does not say how many it kept', "whole ? 'Fetched the attached reports: ' + kept + ' kept for Similar defects.' : null", 'null'],
    [H, 'a first fetch that did not go through says it fetched them', "whole ? 'Fetched the attached reports: ' + kept + ' kept for Similar defects.' : null", "'Fetched the attached reports: ' + kept + ' kept for Similar defects.'"],
    [H, 'a fetch that changed something says nothing in the log', "                if (changed) { JiTA.log('[JiTA] attached reports: ' + changed + ' changed, ' + kept + ' kept for Similar defects'); }\n", ''],
    [H, 'every fetch logs', "                if (changed) { JiTA.log('[JiTA] attached reports: '", "                if (true) { JiTA.log('[JiTA] attached reports: '"],
    [H, 'the mark keeps no count', '{ at: began, days: V.DAYS, v: V.V, n: kept }', '{ at: began, days: V.DAYS, v: V.V }'],
    [H, 'a first fetch that failed stays in the toast', "            if (first) { JiTA.ui.workDone('votes'); }   // its progress leaves the toast; prepare() logs why it stopped\n", ''],
    [H, 'one report kept reads 1 reports', "(m.n === 1 ? ' report' : ' reports')", "' reports'"],
    [H, 'the switch shows no time of day', " + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes()) + '.';", " + '.';"],
    [H, 'the count takes every meta row', 'return s.count(KR.bound(prefix, prefix + String.fromCharCode(0xFFFF)));', 'return s.count();'],
    [H, 'the switch shows no count', '            JiTA.votes.state().then(function (t) { $vtState.text(t); });\n', '']
];
let allRed = true;
muts.forEach(([h, name, a, b]) => {
    if (src.split(a).length !== 2) { console.log('ANCHOR ' + (src.split(a).length - 1) + 'x: ' + name); allRed = false; return; }
    fs.writeFileSync('mutvo.js', src.replace(a, () => b));
    let out = '', crashed = false;
    try { out = execSync('node ' + h, { env: Object.assign({}, process.env, { JITA_SRC: 'mutvo.js' }), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 60000 }); }
    catch (e) { out = e.stdout || ''; crashed = !(/FAILURE/.test(out) || require('./finished').finished(out)); }
    const fails = out.split('\n').filter((l) => /^  FAIL  /.test(l));
    const red = crashed || fails.length > 0 || /FAILURE/.test(out);
    if (!red) { allRed = false; }
    console.log((red ? 'RED   ' : 'GREEN ') + h.replace('-check.js', '') + '  ' + name + '  (' + fails.length + (crashed ? ', crashed' : '') + ')' +
        (fails[0] ? '  e.g.' + fails[0].replace(/^  FAIL /, '').slice(0, 90) : ''));
});
if (fs.existsSync('mutvo.js')) { fs.unlinkSync('mutvo.js'); }
console.log(allRed ? '\nevery mutation caught' : '\nSOME MUTATION SURVIVED');
