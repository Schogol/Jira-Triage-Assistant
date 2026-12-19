// mutate-tiprows.js - breaks, one at a time, how the rows of every list show the hover card (v3.71.0): the wait before
// it comes and before it goes, a click pinning it and what lets go, the buttons of a pinned card, the pinned card's own
// look, where it stands for a row of the Triage Assistant, and the lists wired through it. Requires tiprows-check.js to
// go red. A crashed harness counts as red, and so does one that ends without its closing line.
const fs = require('fs');
const { execSync } = require('child_process');
const { finished } = require('./finished');
const src = fs.readFileSync((process.env.JITA_SRC || require('path').join(__dirname, '..', 'JiTA.user.js')), 'utf8').replace(/\r\n/g, '\n');
const PINNED = "var pinned = !!anchor && JiTA.ui._tipPin === anchor, beside = box || JiTA.ui._tipHome(anchor);";
const XCLICK = ".on('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); JiTA.ui._hideTipNow(); }).appendTo($bar);";
const LOOKS = "if (!JiTA.ui._tipPinTimer) { JiTA.ui._tipPinTimer = setInterval(JiTA.ui._tipWatch, JiTA.ui.TIP_WATCH_MS); }";
const GONE = "U._tipKey = null; U._tipWant = null; U._tipPin = null;";
const ENTER = "clearTimeout(U._tipShowTimer);\n        var want = U._tipWant = { row: row };\n        U._tipShowTimer = setTimeout(function () { U._tipShowTimer = null; U._tipOpen(want, get); }, U.TIP_SHOW_MS);";
const LEFT = "if (U._tipWant && U._tipWant.row === row) { U._tipWant = null; clearTimeout(U._tipShowTimer); U._tipShowTimer = null; }";
const HIDE = "clearTimeout(U._tipHideTimer);\n        U._tipHideTimer = setTimeout(function () { U._tipHideTimer = null; U._hideTipNow(); }, U.TIP_HIDE_MS);";
const NONE = "if (!t || !t.r || !t.r.key || want.row.isConnected === false) { U._hideTipNow(); return; }";
const THEN = "if (got && typeof got.then === 'function') { got.then(show, function () { show(null); }); } else { show(got); }";
const BTN = "if (ev.defaultPrevented || (ev.button != null && ev.button !== 0)) { return; }";
const OWN = "if (own && own !== row && row.contains(own)) { return; }";
const PIN = "clearTimeout(U._tipShowTimer); U._tipShowTimer = null;\n        clearTimeout(U._tipHideTimer); U._tipHideTimer = null;\n        U._tipBind();\n        U._tipPin = row;\n        var want = U._tipWant = { row: row };\n        U._tipOpen(want, get);";
const ESC = "if (ev.key !== 'Escape' || !U._tipPinned()) { return; }";
const ESCDO = "ev.preventDefault();\n        ev.stopPropagation();\n        ev.stopImmediatePropagation();\n        U._hideTipNow();";
const INSIDE = "if ((tip && tip.contains(t)) || U._tipPin.contains(t)) { return; }";
const LABEL = "return t || String(b.getAttribute('aria-label') || b.title || '').trim().split(/\\s+/)[0] || '?';";
const SIG = "return [U._tipActLabel(b), b.title || '', String(b.className || ''), !!b.disabled]; }));";
const OFF = "mine.disabled = !!b.disabled || /(^|\\s)jita-sd-(linking|linked|noattach)(\\s|$)/.test(String(b.className || ''));";
const PRESS = "ev.preventDefault();\n                ev.stopPropagation();\n                if (!U._tipPinned() || !row.contains(b)) { return; }   // the row was drawn again meanwhile\n                b.click();\n                U._tipActs();   // what the row's button says now";
const HOME = "return (anchor && anchor.closest) ? anchor.closest('#jita-side-group, #jita-sd-panel') : null;";
const OWNS = "TIP_OWN: 'a, button, input, select, textarea, label, summary, [role=\"button\"], [contenteditable=\"true\"], .jita-sd-link, .jita-sd-hide',";
const ACTS = "TIP_ACTS: 'button, [role=\"button\"], .jita-sd-link, .jita-sd-hide',";
const CACHED = "if (Object.prototype.hasOwnProperty.call(JiTA.logsig._defCache, key)) { return tip(JiTA.logsig._defCache[key]); }";
const own = (drop) => OWNS.replace(drop, '');
const muts = [
    // the waits
    ['the card comes at once', "TIP_SHOW_MS: 150,", "TIP_SHOW_MS: 0,"],
    ['the card comes after a long while', "TIP_SHOW_MS: 150,", "TIP_SHOW_MS: 1500,"],
    ['the card goes at once', "TIP_HIDE_MS: 150,", "TIP_HIDE_MS: 0,"],
    ['the card stays long after the row was left', "TIP_HIDE_MS: 150,", "TIP_HIDE_MS: 1500,"],
    ['a pinned card looks at its row twice a minute', "TIP_WATCH_MS: 400,", "TIP_WATCH_MS: 40000,"],
    ['the wait before a card is not waited', "U._tipOpen(want, get); }, U.TIP_SHOW_MS);", "U._tipOpen(want, get); }, 0);"],
    ['the wait before a card goes is not waited', "U._hideTipNow(); }, U.TIP_HIDE_MS);", "U._hideTipNow(); }, 0);"],
    // the rows wired
    ['a row handed over by jQuery is not wired', "row = (el && el.jquery) ? el[0] : el;", "row = el;"],
    ['no row at all is wired', "if (!row || !row.addEventListener) { return; }", "/* mutated */"],
    ['a thing that is no element is wired', "if (!row || !row.addEventListener) { return; }", "if (!row) { return; }"],
    ['the pointer on a row shows nothing', "row.addEventListener('mouseenter', function () { U._tipEnter(row, get); });", "/* mutated */"],
    ['a row left keeps its card', "row.addEventListener('mouseleave', function () { U._tipLeave(row); });", "/* mutated */"],
    ['a click on a row pins nothing', "row.addEventListener('click', function (ev) { U._tipClick(row, get, ev); });", "/* mutated */"],
    // pinned or not
    ['a pinned row that left the page stays pinned', "if (U._tipPin && U._tipPin.isConnected === false) { U._hideTipNow(); }", "/* mutated */"],
    ['nothing ever counts as pinned', "return !!U._tipPin;\n    },\n    _tipEnter", "return false;\n    },\n    _tipEnter"],
    ['everything counts as pinned', "return !!U._tipPin;\n    },\n    _tipEnter", "return true;\n    },\n    _tipEnter"],
    // the pointer on a row
    ['hovering replaces a pinned card', "if (U._tipPinned()) { return; }\n        clearTimeout(U._tipHideTimer); U._tipHideTimer = null;   // on to the next row", "clearTimeout(U._tipHideTimer); U._tipHideTimer = null;   // on to the next row"],
    ['the card goes while the next row waits', "clearTimeout(U._tipHideTimer); U._tipHideTimer = null;   // on to the next row: the card that is up stays until this row's replaces it\n", "\n"],
    ['a row entered leaves the wait of the one before running', ENTER, ENTER.replace("clearTimeout(U._tipShowTimer);\n        ", '')],
    ['the row wanted is not noted', ENTER, ENTER.replace("var want = U._tipWant = { row: row };", "var want = { row: row };")],
    ['the row is never asked', ENTER, ENTER.replace("U._tipOpen(want, get); ", '')],
    // the row left
    ['leaving a pinned row lets go of its read', "if (U._tipPinned()) { return; }\n        if (U._tipWant && U._tipWant.row === row)", "if (U._tipWant && U._tipWant.row === row)"],
    ['a row left early still shows its card', LEFT, "/* mutated */"],
    ['a row left: its read still brings a card', LEFT, "if (U._tipWant && U._tipWant.row === row) { clearTimeout(U._tipShowTimer); U._tipShowTimer = null; }"],
    ['a row left early is still asked', LEFT, "if (U._tipWant && U._tipWant.row === row) { U._tipWant = null; }"],
    ['any row left takes the wanted one\'s card back', LEFT, "if (U._tipWant) { U._tipWant = null; clearTimeout(U._tipShowTimer); U._tipShowTimer = null; }"],
    ['a row left with nothing wanted throws', LEFT, "if (U._tipWant.row === row) { U._tipWant = null; clearTimeout(U._tipShowTimer); U._tipShowTimer = null; }"],
    ['the card never goes', HIDE, "clearTimeout(U._tipHideTimer);"],
    ['a row left twice starts two waits', HIDE, HIDE.replace("clearTimeout(U._tipHideTimer);\n        ", '')],
    // what the row shows
    ['a card comes for a row no longer wanted', "if (U._tipWant !== want) { return; }   // the pointer has moved on", "/* mutated */   // the pointer has moved on"],
    ['no answer throws', NONE, NONE.replace("!t || ", '')],
    ['an answer with no issue throws', NONE, NONE.replace("!t.r || ", '')],
    ['an issue with no key gets a card', NONE, NONE.replace("!t.r.key || ", '')],
    ['a row that left the page gets its card', NONE, NONE.replace(" || want.row.isConnected === false", '')],
    ['nothing to show: the card before stays, and the row stays pinned', NONE, NONE.replace("U._hideTipNow(); return;", "return;")],
    ['nothing to show is shown', NONE, NONE.replace("U._hideTipNow(); return;", "U._hideTipNow();")],
    ['the window a row names is not handed on', "U._showTip(t.r, want.row, t.meta, t.box);", "U._showTip(t.r, want.row, t.meta);"],
    ['the status line is not handed on', "U._showTip(t.r, want.row, t.meta, t.box);", "U._showTip(t.r, want.row, '', t.box);"],
    ['the card is put up for no row', "U._showTip(t.r, want.row, t.meta, t.box);", "U._showTip(t.r, null, t.meta, t.box);"],
    ['a row that cannot say throws', "try { got = get(); } catch (e) { got = null; }", "got = get();"],
    ['a read is taken for the card', THEN, "show(got);"],
    ['a read that fails is left unanswered', THEN, "if (got && typeof got.then === 'function') { got.then(show); } else { show(got); }"],
    ['an answer at once is waited for', THEN, "if (got && typeof got.then === 'function') { got.then(show, function () { show(null); }); }"],
    // a click
    ['marking text pins', "return !!(sel && String(sel).trim());", "return false;"],
    ['no selection counts as marked text', "return !!(sel && String(sel).trim());", "return !!String(sel).trim();"],
    ['marked blanks count as marked text', "return !!(sel && String(sel).trim());", "return !!(sel && String(sel));"],
    ['a click that marked text pins', "if (U._tipSelecting()) { return; }", "/* mutated */"],
    ['a click dealt with elsewhere pins', BTN, "if (ev.button != null && ev.button !== 0) { return; }"],
    ['the other mouse buttons pin', BTN, "if (ev.defaultPrevented) { return; }"],
    ['a click naming no button pins nothing', BTN, "if (ev.defaultPrevented || ev.button !== 0) { return; }"],
    ['a click on a link or button of the row pins', OWN, "/* mutated */"],
    ['a row that is a link itself is never pinned', OWN, "if (own && row.contains(own)) { return; }"],
    ['a row inside a label is never pinned', OWN, "if (own && own !== row) { return; }"],
    ['the same row clicked again pins again', "if (U._tipPin === row) { U._hideTipNow(); return; }", "/* mutated */"],
    ['...or lets go and pins at once', "if (U._tipPin === row) { U._hideTipNow(); return; }", "if (U._tipPin === row) { U._hideTipNow(); }"],
    ['a click leaves the card about to come', PIN, PIN.replace("clearTimeout(U._tipShowTimer); U._tipShowTimer = null;\n        ", '')],
    ['a click leaves the card about to go', PIN, PIN.replace("clearTimeout(U._tipHideTimer); U._tipHideTimer = null;\n        ", '')],
    ['Esc and a press elsewhere are not listened for', PIN, PIN.replace("U._tipBind();\n        ", '')],
    ['a click pins nothing', PIN, PIN.replace("U._tipPin = row;\n        ", '')],
    ['the pinned row is not the wanted one', PIN, PIN.replace("var want = U._tipWant = { row: row };", "var want = { row: row };")],
    ['a click shows no card', PIN, PIN.replace("\n        U._tipOpen(want, get);", '')],
    ['listened for again at every pin', "if (U._tipBound) { return; }\n        U._tipBound = true;", "U._tipBound = true;"],
    ['...as it is never noted', "if (U._tipBound) { return; }\n        U._tipBound = true;", "if (U._tipBound) { return; }"],
    ['Esc reaches the window behind first', "window.addEventListener('keydown', U._tipOnKey, true);", "window.addEventListener('keydown', U._tipOnKey, false);"],
    ['Esc is not listened for', "window.addEventListener('keydown', U._tipOnKey, true);", "/* mutated */"],
    ['a press is heard after the page has dealt with it', "document.addEventListener('mousedown', U._tipOnDown, true);", "document.addEventListener('mousedown', U._tipOnDown, false);"],
    ['a press is not listened for', "document.addEventListener('mousedown', U._tipOnDown, true);", "/* mutated */"],
    // letting go
    ['any key lets go', ESC, "if (!U._tipPinned()) { return; }"],
    ['Esc is taken with no card pinned', ESC, "if (ev.key !== 'Escape') { return; }"],
    ['Esc does its usual thing too', ESCDO, ESCDO.replace("ev.preventDefault();\n        ", '')],
    ['Esc goes on to the window behind', ESCDO, ESCDO.replace("ev.stopPropagation();\n        ", '')],
    ['Esc goes on to the other listeners', ESCDO, ESCDO.replace("ev.stopImmediatePropagation();\n        ", '')],
    ['Esc does not let go', ESCDO, ESCDO.replace("\n        U._hideTipNow();", '')],
    ['a press with nothing pinned throws', "if (!U._tipPinned()) { return; }\n        var tip = document.getElementById('jita-sd-tip'), t = ev.target;", "var tip = document.getElementById('jita-sd-tip'), t = ev.target;"],
    ['a press in the card lets go', INSIDE, "if (U._tipPin.contains(t)) { return; }"],
    ['a press in the pinned row lets go', INSIDE, "if (tip && tip.contains(t)) { return; }"],
    ['a press before the first card is up throws', INSIDE, "if (tip.contains(t) || U._tipPin.contains(t)) { return; }"],
    ['a press elsewhere does not let go', "U._hideTipNow();\n    },\n    // Every TIP_WATCH_MS", "},\n    // Every TIP_WATCH_MS"],
    // taking the card away
    ['taken away: the card about to come still comes', "clearTimeout(U._tipShowTimer); U._tipShowTimer = null;\n        clearTimeout(U._tipHideTimer); U._tipHideTimer = null;\n        if (U._tipPinTimer)", "clearTimeout(U._tipHideTimer); U._tipHideTimer = null;\n        if (U._tipPinTimer)"],
    ['taken away: the wait of a row left runs on', "clearTimeout(U._tipShowTimer); U._tipShowTimer = null;\n        clearTimeout(U._tipHideTimer); U._tipHideTimer = null;\n        if (U._tipPinTimer)", "clearTimeout(U._tipShowTimer); U._tipShowTimer = null;\n        if (U._tipPinTimer)"],
    ['taken away: a pinned card keeps looking', "if (U._tipPinTimer) { clearInterval(U._tipPinTimer); U._tipPinTimer = null; }", "/* mutated */"],
    ['taken away: the look is stopped but still counted as running', "if (U._tipPinTimer) { clearInterval(U._tipPinTimer); U._tipPinTimer = null; }", "if (U._tipPinTimer) { clearInterval(U._tipPinTimer); }"],
    ['taken away: the look is forgotten but runs on', "if (U._tipPinTimer) { clearInterval(U._tipPinTimer); U._tipPinTimer = null; }", "U._tipPinTimer = null;"],
    ['taken away: the key stays', GONE, "U._tipWant = null; U._tipPin = null;"],
    ['taken away: the row stays wanted', GONE, "U._tipKey = null; U._tipPin = null;"],
    ['taken away: the row stays pinned', GONE, "U._tipKey = null; U._tipWant = null;"],
    ['taken away: the card still looks pinned', "$('#jita-sd-tip').removeClass('jita-sd-tip-pinned').css('display', 'none');", "$('#jita-sd-tip').css('display', 'none');"],
    ['taken away: the card stays on screen', "$('#jita-sd-tip').removeClass('jita-sd-tip-pinned').css('display', 'none');", "$('#jita-sd-tip').removeClass('jita-sd-tip-pinned');"],
    ['_hideTip takes nothing away', "_hideTip: function () { JiTA.ui._hideTipNow(); },", "_hideTip: function () {},"],
    // the look every TIP_WATCH_MS
    ['a pinned row that is gone is not noticed', "if (JiTA.ui._tipPinned()) { JiTA.ui._tipActs(); }", "JiTA.ui._tipActs();"],
    ['the row\'s buttons are not followed', "if (JiTA.ui._tipPinned()) { JiTA.ui._tipActs(); }", "JiTA.ui._tipPinned();"],
    // the buttons of a pinned card
    ['a label keeps its line breaks', "var t = String(b.textContent || '').replace(/\\s+/g, ' ').trim();", "var t = String(b.textContent || '').trim();"],
    ['a label keeps its blanks around', "var t = String(b.textContent || '').replace(/\\s+/g, ' ').trim();", "var t = String(b.textContent || '').replace(/\\s+/g, ' ');"],
    ['an icon says its whole hover text', LABEL, "return t || String(b.getAttribute('aria-label') || b.title || '').trim() || '?';"],
    ['the hover text goes before the label for screen readers', LABEL, "return t || String(b.title || b.getAttribute('aria-label') || '').trim().split(/\\s+/)[0] || '?';"],
    ['an icon\'s label for screen readers is not used', LABEL, "return t || String(b.title || '').trim().split(/\\s+/)[0] || '?';"],
    ['an icon\'s hover text is not used', LABEL, "return t || String(b.getAttribute('aria-label') || '').trim().split(/\\s+/)[0] || '?';"],
    ['blanks in front leave an icon nameless', LABEL, "return t || String(b.getAttribute('aria-label') || b.title || '').split(/\\s+/)[0] || '?';"],
    ['a button with no words has no label', LABEL, "return t || String(b.getAttribute('aria-label') || b.title || '').trim().split(/\\s+/)[0];"],
    ['a button\'s words are not used', LABEL, "return String(b.getAttribute('aria-label') || b.title || '').trim().split(/\\s+/)[0] || '?';"],
    ['buttons with no card pinned throw', "if (!row || !box) { return; }\n        var own = Array.prototype.filter.call(", "if (!box) { return; }\n        var own = Array.prototype.filter.call("],
    ['buttons with no place for them throw', "if (!row || !box) { return; }\n        var own = Array.prototype.filter.call(", "if (!row) { return; }\n        var own = Array.prototype.filter.call("],
    ['a hidden button of the row is offered', "function (b) { return !b.hidden; });", "function () { return true; });"],
    ['new words are not followed', SIG, "return [b.title || '', String(b.className || ''), !!b.disabled]; }));"],
    ['a new hover text is not followed', SIG, "return [U._tipActLabel(b), String(b.className || ''), !!b.disabled]; }));"],
    ['a new look is not followed', SIG, "return [U._tipActLabel(b), b.title || '', !!b.disabled]; }));"],
    ['a button switched off is not followed', SIG, "return [U._tipActLabel(b), b.title || '', String(b.className || '')]; }));"],
    ['the buttons are drawn again at every look', "if (box._jitaSig === sig) { return; }\n        box._jitaSig = sig;", "box._jitaSig = sig;"],
    ['...as what was drawn is not noted', "if (box._jitaSig === sig) { return; }\n        box._jitaSig = sig;", "if (box._jitaSig === sig) { return; }"],
    ['the buttons pile up', "box._jitaSig = sig;\n        box.textContent = '';", "box._jitaSig = sig;"],
    ['a card\'s button would send a form', "mine.type = 'button';\n            mine.className = 'jita-sd-tip-act';", "mine.className = 'jita-sd-tip-act';"],
    ['a card\'s button has no look', "mine.type = 'button';\n            mine.className = 'jita-sd-tip-act';", "mine.type = 'button';"],
    ['a card\'s button has no words', "mine.textContent = U._tipActLabel(b);\n            mine.title = b.title || '';", "mine.title = b.title || '';"],
    ['a card\'s button has no hover text', "mine.textContent = U._tipActLabel(b);\n            mine.title = b.title || '';", "mine.textContent = U._tipActLabel(b);"],
    ['a button the row switched off is on', OFF, "mine.disabled = /(^|\\s)jita-sd-(linking|linked|noattach)(\\s|$)/.test(String(b.className || ''));"],
    ['busy, done and refused are on', OFF, "mine.disabled = !!b.disabled;"],
    ['busy is on', OFF, OFF.replace("(linking|linked|noattach)", "(linked|noattach)")],
    ['done is on', OFF, OFF.replace("(linking|linked|noattach)", "(linking|noattach)")],
    ['refused is on', OFF, OFF.replace("(linking|linked|noattach)", "(linking|linked)")],
    ['a class that only starts like a state is off', OFF, OFF.replace("(\\s|$)/", "/")],
    ['a press on a card\'s button does its usual thing too', PRESS, PRESS.replace("ev.preventDefault();\n                ", '')],
    ['a press on a card\'s button goes on', PRESS, PRESS.replace("ev.stopPropagation();\n                ", '')],
    ['a button of a row that is gone is pressed', PRESS, PRESS.replace("!U._tipPinned() || ", '')],
    ['a button no longer in the row is pressed', PRESS, PRESS.replace(" || !row.contains(b)", '')],
    ['the row\'s button is not pressed', PRESS, PRESS.replace("\n                b.click();", '')],
    ['what the row\'s button says after is not shown at once', PRESS, PRESS.replace("\n                U._tipActs();   // what the row's button says now", '')],
    ['the card gets no buttons', "            });\n            box.appendChild(mine);", "            });"],
    ['what a pinned card offers: no buttons', ACTS, ACTS.replace("button, ", '')],
    ['what a pinned card offers: nothing that acts as a button', ACTS, ACTS.replace("[role=\"button\"], ", '')],
    ['what a pinned card offers: no Attach', ACTS, ACTS.replace(".jita-sd-link, ", '')],
    ['what a pinned card offers: no hide', ACTS, ACTS.replace(", .jita-sd-hide", '')],
    // what keeps its own click
    ['a link pins', OWNS, own("a, ")],
    ['a button pins', OWNS, own("button, ")],
    ['an input pins', OWNS, own("input, ")],
    ['a select pins', OWNS, own("select, ")],
    ['a text box pins', OWNS, own("textarea, ")],
    ['a label pins', OWNS, own("label, ")],
    ['a fold pins', OWNS, own("summary, ")],
    ['a thing that acts as a button pins', OWNS, own("[role=\"button\"], ")],
    ['a thing typed into pins', OWNS, own("[contenteditable=\"true\"], ")],
    ['Attach pins', OWNS, own(".jita-sd-link, ")],
    ['the hide control pins', OWNS, own(", .jita-sd-hide")],
    // the card itself
    ['a card put up goes with the one before', "if (JiTA.ui._tipHideTimer) { clearTimeout(JiTA.ui._tipHideTimer); JiTA.ui._tipHideTimer = null; }   // the card of the row before", "/* mutated */   // the card of the row before"],
    ['every card is drawn as pinned', PINNED, PINNED.replace("!!anchor && JiTA.ui._tipPin === anchor", "true")],
    ['no card is drawn as pinned', PINNED, PINNED.replace("!!anchor && JiTA.ui._tipPin === anchor", "false")],
    ['a card with no row is a pinned one', PINNED, PINNED.replace("!!anchor && ", '')],
    ['a card of any row is drawn as pinned while one is', PINNED, PINNED.replace("!!anchor && JiTA.ui._tipPin === anchor", "!!anchor && !!JiTA.ui._tipPin")],
    ['a row of the Triage Assistant: not beside its panel', PINNED, PINNED.replace("box || JiTA.ui._tipHome(anchor)", "box")],
    ['the panel goes before a window named', PINNED, PINNED.replace("box || JiTA.ui._tipHome(anchor)", "JiTA.ui._tipHome(anchor) || box")],
    ['a row of the Triage Assistant gets the narrow look', "$tip.toggleClass('jita-sd-tip-side', !!box);", "$tip.toggleClass('jita-sd-tip-side', !!beside);"],
    ['a pinned card is not marked', "$tip.toggleClass('jita-sd-tip-pinned', pinned);", "/* mutated */"],
    ['every card is marked pinned', "$tip.toggleClass('jita-sd-tip-pinned', pinned);", "$tip.toggleClass('jita-sd-tip-pinned', true);"],
    ['a pinned card has no bar', "var $bar = $('<div class=\"jita-sd-tip-bar\"></div>').appendTo($tip);", "var $bar = $('<div class=\"jita-sd-tip-bar\"></div>');"],
    ['the bar has no place for buttons', "$('<span class=\"jita-sd-tip-acts\"></span>').appendTo($bar);", "/* mutated */"],
    ['the x says nothing', ".text('×').attr('title', 'Let go of this card (Esc)')", ".attr('title', 'Let go of this card (Esc)')"],
    ['the x has no hover text', ".text('×').attr('title', 'Let go of this card (Esc)')", ".text('×')"],
    ['the x does not let go', XCLICK, XCLICK.replace(" JiTA.ui._hideTipNow();", '')],
    ['the x\'s press does its usual thing too', XCLICK, XCLICK.replace("ev.preventDefault(); ", '')],
    ['the x\'s press goes on', XCLICK, XCLICK.replace("ev.stopPropagation(); ", '')],
    ['the x is not in the bar', XCLICK, XCLICK.replace(".appendTo($bar)", '')],
    ['the key of a pinned card opens in the same tab', "$('<a target=\"_blank\" rel=\"noopener\"></a>').attr('href', '/browse/' + r.key)", "$('<a rel=\"noopener\"></a>').attr('href', '/browse/' + r.key)"],
    ['...and hands the page over to what it opens', "$('<a target=\"_blank\" rel=\"noopener\"></a>').attr('href', '/browse/' + r.key)", "$('<a target=\"_blank\"></a>').attr('href', '/browse/' + r.key)"],
    ['the key of a pinned card goes nowhere', ".attr('href', '/browse/' + r.key).attr('title', 'Open ' + r.key + ' in a new tab')", ".attr('title', 'Open ' + r.key + ' in a new tab')"],
    ['...and does not say what it does', ".attr('href', '/browse/' + r.key).attr('title', 'Open ' + r.key + ' in a new tab')", ".attr('href', '/browse/' + r.key)"],
    ['the key of a pinned card is not in its heading', ".text(r.key).appendTo($title);", ".text(r.key);"],
    ['the heading of a pinned card loses its summary', "$title.append(document.createTextNode(' - ' + (r.summary || '')));", "/* mutated */"],
    ['a pinned card gets no buttons', "JiTA.ui._tipActs();\n            " + LOOKS, LOOKS],
    ['a pinned card does not look at its row', "JiTA.ui._tipActs();\n            " + LOOKS, "JiTA.ui._tipActs();"],
    ['a pinned card drawn again looks twice as often', LOOKS, "JiTA.ui._tipPinTimer = setInterval(JiTA.ui._tipWatch, JiTA.ui.TIP_WATCH_MS);"],
    ['the heading comes after the status line', "$title.appendTo($tip);\n        if (pinned) {", "if (pinned) {"],
    // where it stands
    ['a docked panel is not known', HOME, HOME.replace("#jita-side-group, ", '')],
    ['a floating panel is not known', HOME, HOME.replace(", #jita-sd-panel", '')],
    ['no row throws when asked for its panel', HOME, "return anchor.closest('#jita-side-group, #jita-sd-panel');"],
    // the styles
    ['the card takes the pointer', "overflow-y: auto; pointer-events: none;", "overflow-y: auto;"],
    ['a pinned card takes no pointer', "#jita-sd-tip.jita-sd-tip-pinned { pointer-events: auto; border-color: #4c9aff; }", "#jita-sd-tip.jita-sd-tip-pinned { border-color: #4c9aff; }"],
    ['a pinned card does not show it', "#jita-sd-tip.jita-sd-tip-pinned { pointer-events: auto; border-color: #4c9aff; }", "#jita-sd-tip.jita-sd-tip-pinned { pointer-events: auto; }"],
    ['the bar scrolls away', "#jita-sd-tip .jita-sd-tip-bar { position: sticky; top: -10px;", "#jita-sd-tip .jita-sd-tip-bar { top: -10px;"],
    ['the text shows through the bar', "padding: 8px 0 6px; background: #14181b; border-bottom: 1px solid #2c333a; }", "padding: 8px 0 6px; border-bottom: 1px solid #2c333a; }"],
    // the lists
    ['the log rows show no card', "if (JiTA.ui && JiTA.ui._tipFor) { JiTA.ui._tipFor(row, function () { return JiTA.logsig._defectTip(member.key); }); }", "/* mutated */"],
    ['the log groups show no card', "if (JiTA.ui && JiTA.ui._tipFor) { JiTA.ui._tipFor(mainEl, function () { return JiTA.logsig._defectTip(key); }); }", "/* mutated */"],
    ['the cards show no card', "JiTA.ui._tipFor($li, function () { return { r: r, meta: meta }; });", "/* mutated */"],
    ['the "in logs" rows show no card', "JiTA.ui._tipFor($li, function () { return JiTA.logsig._defectTip(k); });", "/* mutated */"],
    ['trending shows no card', "JiTA.ui._tipFor($row, function () { return { r: r, meta: st }; });", "/* mutated */"],
    ['the exception search shows no card', "JiTA.ui._tipFor($row, function () { return { r: { key: rep.key, summary: rep.summary, description: '' }, meta: rep.status, box: st.box }; });", "/* mutated */"],
    // the log rows' defect
    ['a defect the database does not hold throws', "rec = rec || { key: key };", "/* mutated */"],
    ['a log row\'s card has no status', "var meta = rec.status || '';", "var meta = '';"],
    ['...no resolution', "if (rec.resolution) { meta += (meta ? ' · ' : '') + rec.resolution; }", "/* mutated */"],
    ['a resolution alone starts with the dot', "if (rec.resolution) { meta += (meta ? ' · ' : '') + rec.resolution; }", "if (rec.resolution) { meta += ' · ' + rec.resolution; }"],
    ['a log row\'s card has no summary', "return { r: { key: key, summary: rec.summary, description: rec.description }, meta: meta };", "return { r: { key: key, description: rec.description }, meta: meta };"],
    ['...no description', "return { r: { key: key, summary: rec.summary, description: rec.description }, meta: meta };", "return { r: { key: key, summary: rec.summary }, meta: meta };"],
    ['...no status line', "return { r: { key: key, summary: rec.summary, description: rec.description }, meta: meta };", "return { r: { key: key, summary: rec.summary, description: rec.description } };"],
    ['a defect is read at every hover', CACHED, "/* mutated */"],
    ['a defect read is not kept', "JiTA.logsig._defCache[key] = rec || null;\n            return tip(rec);", "return tip(rec);"],
    ['a read that fails shows no card', "}, function () { return tip(null); });", "});"]
];
let allRed = true;
muts.forEach(([name, a, b]) => {
    if (a === b || src.split(a).length !== 2) { console.log('ANCHOR ' + (a === b ? 'unchanged' : (src.split(a).length - 1) + 'x') + ': ' + name); allRed = false; return; }
    fs.writeFileSync('muttr.js', src.replace(a, () => b));
    let out = '', crashed = false;
    try { out = execSync('node tiprows-check.js', { env: Object.assign({}, process.env, { JITA_SRC: 'muttr.js' }), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 60000 }); }
    catch (e) { out = e.stdout || ''; }
    const fails = out.split('\n').filter((l) => /^  FAIL  /.test(l));
    if (!finished(out)) { crashed = true; }   // it stopped before its closing line: thrown out, or left waiting
    const red = crashed || fails.length > 0;
    if (!red) { allRed = false; }
    console.log((red ? 'RED   ' : 'GREEN ') + name + '  (' + fails.length + ' failing' + (crashed ? ', crashed' : '') + ')' + (fails[0] ? '  e.g.' + fails[0].replace(/^  FAIL /, '').slice(0, 100) : ''));
});
if (fs.existsSync('muttr.js')) { fs.unlinkSync('muttr.js'); }
console.log(allRed ? '\nevery mutation caught' : '\nSOME MUTATION SURVIVED');
