// mutate-zdsplit.js - breaks each guard of Zendesk Support first and the comments beside it (JiTA.zdsplit, v3.68.0) in a
// copy of the script (mutzs.js) and requires zdsplit-check to go red: when the view is picked and how often, what counts
// as the user's own pick, the reader left where they were, and the comments read and kept. What is drawn, and where, is
// mutate-layout.js's (the views "Zendesk first" and "Zendesk comments"). A crashed harness counts as red.
const fs = require('fs');
const { execSync } = require('child_process');
const src = fs.readFileSync(process.env.JITA_SRC || require('path').join(__dirname, '..', 'JiTA.user.js'), 'utf8').replace(/\r\n/g, '\n');
const H = 'zdsplit-check.js', COPY = 'mutzs.js';
const GATE = "if (Z._opening || !key || key.indexOf('EBR') < 0 || Z._chose === key || !Z.firstOn()) { return; }";
const LIMIT = 'if (jitaZendeskShown() || Z._tries >= Z.TRIES || Date.now() - Z._triedAt < Z.TRY_MS) { return; }';
const WRITING = "if (at && at.closest && (at.isContentEditable || /^(INPUT|TEXTAREA)$/.test(at.tagName)) && at.closest(SELECTORS.ACTIVITY_PANEL)) { Z._chose = key; return; }";
const ANEW = "if (key !== Z._for) { Z._for = key; Z._tries = 0; Z._triedAt = 0; if (Z._chose !== key) { Z._chose = ''; } }";
const PICKED = 'if (e && e.isTrusted && e.target && e.target.closest && e.target.closest(Z.VIEWS)) { Z._chose = jitaCurrentKey(); Z._wrote = null; }';
const SKIP = 'if (Z._busy[key] || (c && !force && Date.now() - c.at < Z.FRESH_MS)) { return; }';
const TOTAL = 'total: Math.max(+(d && d.total) || 0, list.length)';
const REFOCUS = 'if (was && was !== document.body && was.isConnected && was.focus) { was.focus({ preventScroll: true }); } else { at.blur(); }';
const muts = [
    // ---- a bug report is put on Zendesk Support ----
    ['a switch is on unless turned off', 'on: function (flag) { return !!gmGet(flag, false); },', 'on: function (flag) { return !!gmGet(flag, true); },'],
    ['Zendesk Support first goes by the switch of the comments', 'firstOn: function () { return JiTA.zdsplit.on(JiTA.zdsplit.FIRST_KEY); },', 'firstOn: function () { return JiTA.zdsplit.on(JiTA.zdsplit.PANE_KEY); },'],
    ['the comments go by the switch of Zendesk Support first', 'paneOn: function () { return JiTA.zdsplit.on(JiTA.zdsplit.PANE_KEY); },', 'paneOn: function () { return JiTA.zdsplit.on(JiTA.zdsplit.FIRST_KEY); },'],
    ['a defect is put on Zendesk Support too', GATE, "if (Z._opening || !key || Z._chose === key || !Z.firstOn()) { return; }"],
    ['the view is picked again while it is being picked', GATE, "if (!key || key.indexOf('EBR') < 0 || Z._chose === key || !Z.firstOn()) { return; }"],
    ['the switch is not asked', GATE, "if (Z._opening || !key || key.indexOf('EBR') < 0 || Z._chose === key) { return; }"],
    ["the user's pick is overridden", GATE, "if (Z._opening || !key || key.indexOf('EBR') < 0 || !Z.firstOn()) { return; }"],
    ['a view shown already is picked', LIMIT, 'if (Z._tries >= Z.TRIES || Date.now() - Z._triedAt < Z.TRY_MS) { return; }'],
    ['the view is picked without end', LIMIT, 'if (jitaZendeskShown() || Date.now() - Z._triedAt < Z.TRY_MS) { return; }'],
    ['the view is picked at every look', LIMIT, 'if (jitaZendeskShown() || Z._tries >= Z.TRIES) { return; }'],
    ['views not drawn yet spend a try', "        if (!document.querySelector(SELECTORS.ACTIVITY_APPS + ', ' + SELECTORS.ACTIVITY_COMPACT) && jitaNewIssuePage()) { return; }   // its views are not drawn yet: the next look tries again\n", ''],
    ['the page as it was waits for a dropdown it has not got', "SELECTORS.ACTIVITY_COMPACT) && jitaNewIssuePage()) { return; }   // its views", "SELECTORS.ACTIVITY_COMPACT)) { return; }   // its views"],
    ['a try is not counted', '        Z._tries++;\n', ''],
    ['the time of a try is not kept', '        Z._triedAt = Date.now();\n', ''],
    ['picking is under way for ever', 'var done = function () { Z._opening = false; back(); };', 'var done = function () { back(); };'],
    ['another report keeps the tries of the one before', ANEW, "if (key !== Z._for) { Z._for = key; if (Z._chose !== key) { Z._chose = ''; } }"],
    ['a pick made on one report holds for the next', ANEW, 'if (key !== Z._for) { Z._for = key; Z._tries = 0; Z._triedAt = 0; }'],
    ['a pick made before the first look is forgotten', ANEW, "if (key !== Z._for) { Z._for = key; Z._tries = 0; Z._triedAt = 0; Z._chose = ''; }"],
    // ---- a view the user picked ----
    ["JiTA's own clicks count as the user's", PICKED, 'if (e && e.target && e.target.closest && e.target.closest(Z.VIEWS)) { Z._chose = jitaCurrentKey(); Z._wrote = null; }'],
    ['a click anywhere is a pick', PICKED, 'if (e && e.isTrusted && e.target && e.target.closest) { Z._chose = jitaCurrentKey(); Z._wrote = null; }'],
    ['a click on nothing breaks the listener', PICKED, 'if (e && e.isTrusted && e.target.closest(Z.VIEWS)) { Z._chose = jitaCurrentKey(); Z._wrote = null; }'],
    ['keys are not listened for', "            document.addEventListener('keydown', Z._picked, true);\n", ''],
    ['the picks are heard after Jira', "document.addEventListener('click', Z._picked, true);", "document.addEventListener('click', Z._picked, false);"],
    ['listened for anew at every look', '        if (!Z._heard) {\n            Z._heard = true;\n', '        if (true) {\n'],
    ['writing in the Activity section is no pick', WRITING, WRITING.replace('{ Z._chose = key; return; }', '{ return; }')],
    ['someone writing there is switched away', WRITING, WRITING.replace('{ Z._chose = key; return; }', '{ Z._chose = key; }')],
    ['typing anywhere is a pick', WRITING, WRITING.replace(' && at.closest(SELECTORS.ACTIVITY_PANEL)) {', ') {')],
    ['a button with the keyboard is a pick', WRITING, WRITING.replace('(at.isContentEditable || /^(INPUT|TEXTAREA)$/.test(at.tagName)) && ', '')],
    ['a plain text box is no writing', WRITING, WRITING.replace('/^(INPUT|TEXTAREA)$/', '/^(INPUT)$/')],
    ['an editor is no writing', WRITING, WRITING.replace('(at.isContentEditable || /^(INPUT|TEXTAREA)$/.test(at.tagName))', '(/^(INPUT|TEXTAREA)$/.test(at.tagName))')],
    ["Write a comment is not the user's pick", '        Z._chose = key;\n        // The way back is kept open', '        // The way back is kept open'],
    ['Write a comment breaks with nothing to click', '        if (to) { to.click(); }', '        to.click();'],
    ['Write a comment has no way in a narrow column', 'to = document.querySelector(SELECTORS.ACTIVITY_COMMENTS) || document.querySelector(SELECTORS.ACTIVITY_COMPACT), c =', 'to = document.querySelector(SELECTORS.ACTIVITY_COMMENTS), c ='],
    ['Write a comment leaves the keyboard where it was', '        Z._toEditor(Z._leave());\n', '        Z._leave();\n'],
    ['the Add a comment line is clicked at every look', 'if (line && !clicked) { clicked = true; line.click(); }', 'if (line) { line.click(); }'],
    ['the Add a comment line is never clicked', 'if (line && !clicked) { clicked = true; line.click(); }', 'if (line && !clicked) { clicked = true; }'],
    ['an editor Jira gave the keyboard is given it again', 'if (!editor.contains(document.activeElement)) { editor.focus(); }', 'editor.focus();'],
    ['an open editor is not given the keyboard', '                if (!editor.contains(document.activeElement)) { editor.focus(); }\n', ''],
    ['the comment box is looked for on and on once it is open', '{ editor.focus(); }\n                return;\n', '{ editor.focus(); }\n'],
    ["the next report's comment box is opened", '            if (jitaCurrentKey() !== key) { return; }\n            var editor', '            var editor'],
    ['the comment box is looked for without end', '            if (t >= Z.EDITOR_MS) { return; }\n', ''],
    ['the comment box is looked for for half a second', 'EDITOR_MS: 6000,', 'EDITOR_MS: 500,'],
    // ---- back to Zendesk Support once the comment is saved ----
    ['a comment saved leaves the user on Comments', '        Z._afterWrite(key);\n', ''],
    ['Write a comment does not remember the report', "        Z._wrote = { key: key, open: false, last: (c ? c.list : []).reduce(function (top, one) { return Math.max(top, +one.id || 0); }, 0) };\n", ''],
    ['the comments the report had are not counted', 'last: (c ? c.list : []).reduce(function (top, one) { return Math.max(top, +one.id || 0); }, 0) };', 'last: 0 };'],
    ['a report with no comments read breaks Write a comment', 'last: (c ? c.list : []).reduce(', 'last: c.list.reduce('],
    ['a comment loses its number', "return { id: String(c.id || ''), who:", 'return { who:'],
    ["someone else's comment while the editor is open is taken for the user's", 'w.open = true; w.last = Math.max(w.last, top); }', 'w.open = true; }'],
    ['a new comment counts though the editor was never open', 'if (!w.open || top <= w.last) { return; }', 'if (top <= w.last) { return; }'],
    ['an editor shut is a comment saved', 'if (!w.open || top <= w.last) { return; }', 'if (!w.open) { return; }'],
    ['the highest number there was counts as new', 'if (!w.open || top <= w.last) { return; }', 'if (!w.open || top < w.last) { return; }'],
    ['a comment with no number yet counts', "|| ids[i].getAttribute('data-comment-id')) || 0); }", "|| ids[i].getAttribute('data-comment-id'))); }"],
    ['a reply saved is not seen: its mark is not read', "+(ids[i].getAttribute('data-pagination-comment-id') || ids[i].getAttribute('data-comment-id')) || 0", "+ids[i].getAttribute('data-pagination-comment-id') || 0"],
    ["Zendesk Support's own composer counts as an editor of Jira's views", 'return jitaZendeskShown() ? [] : Array.prototype.slice.call(document.querySelectorAll(SELECTORS.ANY_EDITOR));', 'return Array.prototype.slice.call(document.querySelectorAll(SELECTORS.ANY_EDITOR));'],
    // ---- Reply on a listed comment ----
    ['Reply does not take the way to the Comments view', '        Z._toReply(Z._leave(), id);\n', '        Z._toReply(jitaCurrentKey(), id);\n'],
    ['Reply leaves the keyboard where it was', '        Z._toReply(Z._leave(), id);\n', '        Z._leave();\n'],
    ['a number that is none goes into the selector', "return /^\\d+$/.test(id) ? document.querySelector(", 'return true ? document.querySelector('],
    ['the Reply button is clicked at every look', 'var button = had ? null : Z._replyButton(id);', 'var button = Z._replyButton(id);'],
    ['the Reply button is found but not clicked', 'if (button) { had = Z._editors(); button.click(); }', 'if (button) { had = Z._editors(); }'],
    ['an editor open before the click is taken for the reply box', 'var fresh = had ? Z._editors().filter(function (e) { return had.indexOf(e) < 0; })[0] : null;', 'var fresh = had ? Z._editors()[0] : null;'],
    ['a reply box Jira gave the keyboard is given it again', 'if (!fresh.contains(document.activeElement)) { fresh.focus(); }', 'fresh.focus();'],
    ['the reply box is not given the keyboard', '                if (!fresh.contains(document.activeElement)) { fresh.focus(); }\n', ''],
    ['the reply box is looked for on and on once it is open', '{ fresh.focus(); }\n                return;\n', '{ fresh.focus(); }\n'],
    ['a comment Jira has not drawn is not said', "if (!had) { JiTA.ui.toast(", 'if (false) { JiTA.ui.toast('],
    ['a comment is said to be missing though its Reply button was clicked', "if (!had) { JiTA.ui.toast(", 'if (true) { JiTA.ui.toast('],
    ["the next report's comment is replied to", '            if (jitaCurrentKey() !== key) { return; }\n            var button', '            var button'],
    ['a comment is looked for without end', '            if (t >= Z.EDITOR_MS) {\n                if (!had)', '            if (false) {\n                if (!had)'],
    ['the waiting goes on after the report was left', 'if (w.key !== key) { Z._wrote = null; return; }', 'if (w.key !== key) { return; }'],
    ['a comment on the report left is waited for on the next', '        if (w.key !== key) { Z._wrote = null; return; }\n', ''],
    ['a second pick is started beside one under way', 'if (!w || Z._opening) { return; }', 'if (!w) { return; }'],
    ['after a saved comment the view still counts as picked by the user', "        Z._wrote = null;\n        Z._chose = '';\n", '        Z._wrote = null;\n'],
    ['after a saved comment the waiting goes on', "        Z._wrote = null;\n        Z._chose = '';\n", "        Z._chose = '';\n"],
    ['the comments kept still count as fresh after a comment is saved', "        if (Z._cache[key]) { Z._cache[key].at = 0; }   // what is kept lacks the new comment: asked for anew as soon as it is drawn\n", ''],
    ['a comment saved with none kept breaks', 'if (Z._cache[key]) { Z._cache[key].at = 0; }', 'Z._cache[key].at = 0;'],
    ['a comment saved, but Zendesk Support is not picked', 'asked for anew as soon as it is drawn\n        Z._pick();\n', 'asked for anew as soon as it is drawn\n'],
    ['a view picked meanwhile is waited through', '{ Z._chose = jitaCurrentKey(); Z._wrote = null; }', '{ Z._chose = jitaCurrentKey(); }'],
    // ---- the reader is left where they were ----
    ['the scrolling is not put back', '            boxes.forEach(function (b) { if (b[0].scrollTop !== b[1]) { b[0].scrollTop = b[1]; } });\n', ''],
    ['the window is not put back', '            if (window.pageXOffset !== x || window.pageYOffset !== y) { window.scrollTo(x, y); }\n', ''],
    ['only the box of the dropdown itself is remembered', 'for (var n = el; n; n = n.parentElement) { boxes.push([n, n.scrollTop]); }', 'if (el) { boxes.push([el, el.scrollTop]); }'],
    ["the reader's own scrolling is undone", '            if (theirs) { return; }\n', ''],
    ['an event the page made up counts as the reader', 'var mark = function (e) { if (e.isTrusted) { theirs = true; } };', 'var mark = function (e) { theirs = true; };'],
    ['the reader is not listened for', "        EVENTS.forEach(function (name) { window.addEventListener(name, mark, { capture: true, passive: true }); });\n", ''],
    ['put back once only', '            setTimeout(back, 0);\n', ''],
    ['not put back a quarter second on', '            setTimeout(function () {\n                back();\n                EVENTS.forEach', '            setTimeout(function () {\n                EVENTS.forEach'],
    ['put back for two and a half seconds', '            }, 250);\n        };\n    },', '            }, 2500);\n        };\n    },'],
    ['the listening never ends', "                EVENTS.forEach(function (name) { window.removeEventListener(name, mark, { capture: true }); });\n", ''],
    ['the keyboard is given back with a scroll', REFOCUS, REFOCUS.replace('was.focus({ preventScroll: true });', 'was.focus();')],
    ['a control keeps the keyboard when nothing had it', REFOCUS, REFOCUS.replace(' else { at.blur(); }', '')],
    ['what is gone from the page is given the keyboard', REFOCUS, REFOCUS.replace('was.isConnected && ', '')],
    ['the page itself is given the keyboard', REFOCUS, REFOCUS.replace('was !== document.body && ', '')],
    ['the keyboard is taken from anything', 'if (!at || !at.closest || !at.closest(JiTA.zdsplit.VIEWS)) { return; }', 'if (!at) { return; }'],
    ['a keyboard that cannot be read breaks the page watcher', "try { JiTA.zdsplit._refocus(was); } catch (e) { JiTA.caught('zdsplit._refocus', e); }", 'JiTA.zdsplit._refocus(was);'],
    // ---- the comments ----
    ['the oldest comments first', "'/comment?expand=renderedBody&orderBy=-created&maxResults='", "'/comment?expand=renderedBody&orderBy=created&maxResults='"],
    ['the comments are not asked for rendered', "'/comment?expand=renderedBody&orderBy=-created&maxResults='", "'/comment?orderBy=-created&maxResults='"],
    ['fifty comments are read', 'MAX: 100,', 'MAX: 50,'],
    ['the key goes into the address as it is', "'/rest/api/2/issue/' + encodeURIComponent(key) + '/comment?", "'/rest/api/2/issue/' + key + '/comment?"],
    ['nothing is said while the comments are read', "if (c) { Z._draw(key); } else { Z._say(key, 'Reading the comments…'); }", 'if (c) { Z._draw(key); }'],
    ['what was read before is not shown while it is read again', "if (c) { Z._draw(key); } else { Z._say(key, 'Reading the comments…'); }", "if (!c) { Z._say(key, 'Reading the comments…'); }"],
    ['asked again while a read is under way', SKIP, 'if (c && !force && Date.now() - c.at < Z.FRESH_MS) { return; }'],
    ['asked at every look', SKIP, 'if (Z._busy[key]) { return; }'],
    ['the ↻ button does not ask', SKIP, 'if (Z._busy[key] || (c && Date.now() - c.at < Z.FRESH_MS)) { return; }'],
    ['comments stay fresh for a minute', 'FRESH_MS: 15000,', 'FRESH_MS: 60000,'],
    ['a read answered is under way for ever', '            .done(function (d) {\n                delete Z._busy[key];\n', '            .done(function (d) {\n'],
    ['a read that failed is under way for ever', '            .fail(function (xhr) {\n                delete Z._busy[key];\n', '            .fail(function (xhr) {\n'],
    ['the answer is kept but not drawn', "                while (Z._order.length > Z.KEPT) { delete Z._cache[Z._order.shift()]; }\n                Z._draw(key);\n", "                while (Z._order.length > Z.KEPT) { delete Z._cache[Z._order.shift()]; }\n"],
    ['the count is the number that came', TOTAL, 'total: list.length'],
    ['a count Jira did not give is none', TOTAL, 'total: +(d && d.total) || 0'],
    ['when they were read is not kept', '{ at: Date.now(), total: ', '{ at: 0, total: '],
    ['an answer with nothing in it breaks', "var list = ((d && d.comments) || []).map(Z._one),", 'var list = d.comments.map(Z._one),'],
    ['every report is remembered', '                while (Z._order.length > Z.KEPT) { delete Z._cache[Z._order.shift()]; }\n', ''],
    ['a report read again keeps its old place', '                if (at >= 0) { Z._order.splice(at, 1); }\n', ''],
    ['a failed read wipes what is shown', "if (!Z._cache[key]) { Z._say(key, 'Could not read the comments'", "if (true) { Z._say(key, 'Could not read the comments'"],
    ['a failed first read says nothing', "if (!Z._cache[key]) { Z._say(key, 'Could not read the comments'", "if (false) { Z._say(key, 'Could not read the comments'"],
    ["what Jira answered is not said", "(xhr && xhr.status ? ' (Jira answered ' + xhr.status + ')' : '')", "''"],
    ['a failure with no answer breaks', "(xhr && xhr.status ? ' (Jira answered ' + xhr.status + ')' : '')", "(xhr.status ? ' (Jira answered ' + xhr.status + ')' : '')"],
    ['a comment with no author breaks', "who: (c.author && c.author.displayName) || 'Someone'", "who: c.author.displayName || 'Someone'"],
    ['every comment is marked edited', 'edited: !!(c.updated && c.updated !== c.created)', 'edited: !!c.updated'],
    ['a rendering that is none is kept as it came', "html: typeof c.renderedBody === 'string' ? c.renderedBody : ''", 'html: c.renderedBody'],
    ['the plain text is not kept', "text: typeof c.body === 'string' ? c.body : '' };", "text: '' };"],
    ["a comment's time is its date alone", "return JiTA.util.fmtDate(iso) + ', ' + p(d.getHours()) + ':' + p(d.getMinutes());", 'return JiTA.util.fmtDate(iso);'],
    ['a date that is none is written out', "        if (!iso || isNaN(d.getTime())) { return ''; }\n        var p = function", '        var p = function']
];
let allRed = true;
try {
    execSync('node ' + H, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 60000 });
} catch (e) {
    console.log('BASELINE ' + H + ' does not pass on the script as it is, so no breakage below can count');
    allRed = false;
}
muts.forEach(([name, a, b]) => {
    if (src.split(a).length !== 2) { console.log('ANCHOR ' + (src.split(a).length - 1) + 'x: ' + name); allRed = false; return; }
    fs.writeFileSync(COPY, src.replace(a, () => b));
    let out = '', crashed = false;
    try { out = execSync('node ' + H, { env: Object.assign({}, process.env, { JITA_SRC: COPY }), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 60000 }); }
    catch (e) { out = e.stdout || ''; crashed = !(/FAILURE/.test(out) || require('./finished').finished(out)); }
    const fails = out.split('\n').filter((l) => /^  FAIL  /.test(l));
    const red = crashed || fails.length > 0;
    if (!red) { allRed = false; }
    console.log((red ? 'RED   ' : 'GREEN ') + name + '  (' + fails.length + (crashed ? ', crashed' : '') + ')' + (fails[0] ? '  e.g.' + fails[0].replace(/^  FAIL /, '').slice(0, 90) : ''));
});
if (fs.existsSync(COPY)) { fs.unlinkSync(COPY); }
console.log(allRed ? '\nevery mutation caught' : '\nSOME MUTATION SURVIVED');
