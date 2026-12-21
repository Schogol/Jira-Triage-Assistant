// mutate-layout.js - breaks what keeps each view in line, in turn, and requires layout-check (a real headless Chromium) to
// go red: the Members tab's note columns (the v3.49.1 fix) and month numbers, the Quality control columns, the cards'
// footers and grid, Settings' and the Lead duties window's fixed size and steady tabs, the Settings window's width, and the Player actions entry and
// list in the igbr.zip viewer, with the "Defects in log" panel hidden under the list, its rows' hover cards, and a row opened
// at its line in logs.txt or methodcalls.txt. Every breakage starts a browser, so there are only a few, and each runs only
// the view it breaks; run-breakages.js splits the suite in shards of whole views (JITA_BREAK_SHARD, COST below).
//
// The check runs on the unbroken script first: a breakage proves nothing in a browser that fails anyway. Only a FAIL line
// counts as red here, not a crash: no breakage below can crash the check, so a crash is the browser, and it is reported.
// With no browser to run them in, the anchors are still checked and it says SKIP; CI sets JITA_LAYOUT_REQUIRED=1, so the
// check fails there instead, and so does this.
const fs = require('fs');
const { execSync } = require('child_process');
const src = fs.readFileSync((process.env.JITA_SRC || require('path').join(__dirname, '..', 'JiTA.user.js')), 'utf8').replace(/\r\n/g, '\n');
const LC = 'layout-check.js';
// Each breakage names the view of layout-check.js it breaks (a title in its VIEWS), and only that view runs for it
// (JITA_LAYOUT_ONLY): run with every view, each breakage took 13 s or more, most of it in views it never touches.
const MEM = 'Members', QC = 'Quality control', CARDS = 'Cards', SET = 'Settings', LDT = 'Lead duties tabs', SETV = 'Settings window',
    PA = 'Player actions', PCARD = 'Player actions, hover card', PJUMP = 'Player actions, rows to lines', PDRAW = 'Player actions, drawn again',
    SETVH = 'Settings window, highlighted file', ISSUE = 'Issue page', OLDP = 'Issue page as it was', ZF = 'Zendesk first', ZC = 'Zendesk comments', ZR = 'Zendesk room', ZW = 'Zendesk write', ZG = 'Zendesk given up', DV = 'Detail view', DVL = 'Detail view, read again', CTIP = 'Cards, hover card';
const NEWPAGE = "function jitaNewIssuePage() { return !!document.querySelector('[data-testid=\"work-item-layout.columns\"]'); }";
const muts = [
    [MEM, 'the note columns are sized by their notes again (v3.49.0)', "'.jita-leadduty-view .ld-mnote { flex: 1 1 0;", "'.jita-leadduty-view .ld-mnote { flex: 1 1 auto;"],
    [MEM, 'the month numbers are not right-aligned', '.ld-mnum { flex: 0 0 46px; text-align: right;', '.ld-mnum { flex: 0 0 46px; text-align: left;'],
    [QC, 'a checked row lets its action column collapse', '.ld-qc .ld-act { flex: 0 0 132px; justify-content: flex-end; }', '.ld-qc .ld-act { flex: 0 0 auto; justify-content: flex-end; }'],
    [QC, 'a row with no status has no status column', `var $stcol = $('<span class="ld-stcol"></span>').appendTo($row);\n        if (it.status) { $('<span class="ld-st"></span>').text(it.status).appendTo($stcol); }`,
        `if (it.status) { $('<span class="ld-stcol"></span>').append($('<span class="ld-st"></span>').text(it.status)).appendTo($row); }`],
    [CARDS, 'a card\'s footer follows its summary instead of the bottom of the card', '.jita-foot { display: flex; align-items: center; gap: 7px; margin-top: auto;',
        '.jita-foot { display: flex; align-items: center; gap: 7px;'],
    [CARDS, 'the sidebar grid needs 280 px for a column', 'grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));', 'grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));'],
    [SET, 'Settings is as high as its open tab', '#jita-menu.jita-settings-view { width: 460px; max-width: 94vw; height: 620px;', '#jita-menu.jita-settings-view { width: 460px; max-width: 94vw;'],
    [SET, 'the open tab in bold pushes the others along', '#jita-menu .jita-menu-tab::after { content: attr(data-label); display: block; height: 0; overflow: hidden; visibility: hidden; font-weight: 700; }', ''],
    // ---- the Lead duties window, the same on every tab (v3.53.9) ----
    [LDT, 'the Lead duties window is as high as its open tab', '#jita-menu.jita-leadduty-view { width: 1180px; max-width: 96vw; height: 82vh; max-height: 82vh;', '#jita-menu.jita-leadduty-view { width: 1180px; max-width: 96vw; max-height: 82vh;'],
    [LDT, 'the open Lead duties tab in bold pushes the others along', "'.jita-leadduty-view .ld-tab::after { content: attr(data-label); display: block; height: 0; overflow: hidden; visibility: hidden; font-weight: 700; }'", "''"],
    [LDT, 'a count on a Lead duties tab keeps the bold width of the label before it', ".text(text).attr('data-label', text);", '.text(text);'],
    [LDT, 'the Applications list grows the tab instead of filling it', "var $b = U._body().empty().addClass('ld-fill');", 'var $b = U._body().empty();'],
    [LDT, 'the Applications fill stays on the next tab', "        U._body().removeClass('ld-fill');", '        U._body();'],
    // ---- the Settings window of a settings.yaml: one width on every tab (v3.54.1) ----
    [SETV, 'the Settings window is as wide as its widest line again', '#jita-setv { display: flex; flex-direction: column; box-sizing: border-box; width: 950px;',
        '#jita-setv { display: flex; flex-direction: column; box-sizing: border-box;'],
    [SETV, 'the Settings window runs past the right edge of a small screen', "            el.style.maxWidth = Math.max(480, window.innerWidth - r.left - 12) + 'px';\n", ''],
    [SETVH, "a settings.yaml is read without its highlighted comments", "text = JiTA.logparser.readBlock(true)", "text = JiTA.logparser.readBlock()"],
    [SETVH, "the code-block's comments are dropped whatever the reader asks", "        if (!keepComments) { $(SELECTORS.CODE_BLOCK).find('span > span.comment').remove(); }", "        $(SELECTORS.CODE_BLOCK).find('span > span.comment').remove();"],
    // ---- Player actions in the igbr.zip viewer (v3.55.0) ----
    [PA, 'the Player actions entry keeps its download button', "if (!b.querySelector('[data-item-title]') && b.parentNode) { b.parentNode.removeChild(b); }", "if (!b.querySelector('[data-item-title]') && b.parentNode) { /* kept */ }"],
    [PA, 'the Player actions entry goes in again on every look', '        if (own) {\n            if (own.nextElementSibling !== logs) { list.insertBefore(own, logs); }\n            return;\n        }\n', ''],
    [PA, 'the Player actions list covers the viewer\'s top bar', "        el.style.top = A.TOP + 'px';\n", "        el.style.top = '0px';\n"],
    [PA, 'what the pane showed shows through the Player actions list', '.jita-acts-open > :not(#jita-acts) { visibility: hidden !important; }\n', ''],
    [PA, 'a click on a file of the archive leaves the Player actions list open', "if ((b.querySelector('[data-item-title]') && b.closest('[data-testid=\"archive-sidebar-folder-wrapper\"]')) || b.closest('#media-viewer-navigation')) {",
        "if (b.closest('#media-viewer-navigation')) {"],
    [PA, 'the log parser\'s view of logs.txt left in the pane restyles the Player actions list', '#jita-acts * { all: revert; box-sizing', '#jita-acts * { box-sizing'],
    // ---- Player actions: the hover card, and a row opened at its line (v3.57.0) ----
    [PCARD, "the hover card takes the mouse", " pointer-events: none;\n    padding: 10px 12px;", "\n    padding: 10px 12px;"],
    [PCARD, "the hover card covers its row", "y = rect.bottom - o.top + 4;", "y = rect.top - o.top;"],
    [PCARD, "the hover card stays under a row at the bottom", "        if (y + h > el.clientHeight - 8 && rect.top - o.top - h - 4 >= 8) { y = rect.top - o.top - h - 4; }\n", ""],
    [PCARD, "the hover card stays when the mouse leaves the row", "        $el.on('mouseleave', 'tr.jpa-r', unCard);\n", ""],
    [PCARD, "the hover card's message is small", "font-family: Consolas, \"Courier New\", monospace; font-size: 12px; white-space: pre-wrap;", "font-family: Consolas, \"Courier New\", monospace; font-size: 10px; white-space: pre-wrap;"],
    [PCARD, "a row read from both files opens the first without asking", "            if (files.length === 1) { A.go(A._firstIn(r, files[0]), el); return; }", "            if (files.length) { A.go(A._firstIn(r, files[0]), el); return; }"],
    [PCARD, "the viewer hears the Esc that closes the chooser", "if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); unPick(); }", "if (e.key === 'Escape') { unPick(); }"],
    [PJUMP, "the file shown under the list is loaded again", "if (shown) { A.close(); } else { stale = before; btn.click(); }", "stale = before; btn.click();"],
    [PDRAW, "a line whose table is drawn again is not marked again", "            if (!done || !done.isConnected) {", "            if (!done) {"],
    [PDRAW, "the table from before the click is marked at once", "                if (tr && stale && stale.contains(tr) && late < A.GO_STALE) { tr = null; }   // Jira may draw the file again yet\n", ""],
    [PDRAW, "the watch ends with the first mark", "            if (late < A.GO_MS) { setTimeout(poll, A.GO_POLL); return; }", "            if (late < A.GO_MS && !done) { setTimeout(poll, A.GO_POLL); return; }"],
    [PDRAW, "a marked line scrolled away stays away", "            if (done && done.isConnected && !touched && !A._inView(done)) { done.scrollIntoView({ block: 'center' }); }\n", ""],
    [PDRAW, "the user's own scrolling is undone", "!touched && !A._inView(done)", "!A._inView(done)"],
    [PJUMP, "a line the log's notices hide stays hidden", "            $('#gnav a#notice, #gnav a#warning, #gnav a#error, #gnav a#exception').removeClass('toggle');\n            $('#jita-log-search').val('');\n            JiTA.logparser.filter();\n", ""],
    [PJUMP, "the marked line is not scrolled to", "        at.scrollIntoView({ block: 'center' });\n", ""],
    [PJUMP, "the marked line has no look of its own", "#tableContent tr.jita-jump > td { background-image:", "#tableContent tr.jita-nojump > td { background-image:"],
    [PJUMP, "the list opens again at its start", "            A._restore(el, data);\n", ""],
    [PJUMP, "the search does not look through the lines in the card", "(this.textContent + ' ' + (this.getAttribute('data-q') || ''))", "(this.textContent + ' ' + (this.getAttribute('title') || ''))"],
    // ---- Player actions: the buttons of the kinds of row (v3.63.0) ----
    [PA, "a kind's button does not hide its rows", "!(cat && hide[cat[1]]) && ", ""],
    [PA, "a kind's button stays off after a second click", "this.getAttribute('aria-pressed') === 'false' ? 'true' : 'false'", "'false'"],
    [PA, "a hidden kind's button is not crossed out", "border-style: dashed; text-decoration: line-through; }", "border-style: dashed; }"],
    [PJUMP, "the kinds of row hidden are shown again when the list opens again", "        (k.hide || []).forEach(function (c) { $(el).find('.jpa-cat[data-c=\"' + c + '\"]').attr('aria-pressed', 'false'); });\n", ""],
    // ---- the "Defects in log" panel and Player actions (v3.55.2) ----
    [PA, 'the "Defects in log" panel stays up as the Player actions list opens', "        $(lay).find('.jita-acts-entry').addClass('jita-acts-on');\n        A._logPanel();\n", "        $(lay).find('.jita-acts-entry').addClass('jita-acts-on');\n"],
    [PA, 'the "Defects in log" panel stays away when the Player actions list closes', "        $('.jita-acts-on').removeClass('jita-acts-on');\n        JiTA.acts._logPanel();\n", "        $('.jita-acts-on').removeClass('jita-acts-on');\n"],
    // ---- the issue page, as Jira draws it since December 2026 and as it was (v3.67.2) ----
    [ISSUE, 'the new issue page is not told from the old', NEWPAGE, 'function jitaNewIssuePage() { return false; }'],
    [OLDP, 'every issue page is taken for the new one', NEWPAGE, 'function jitaNewIssuePage() { return true; }'],
    [ISSUE, "an issue's address under /jira is not read", 'var JITA_ISSUE_PATH = /^(?:\\/jira)?\\/browse\\/', 'var JITA_ISSUE_PATH = /^\\/browse\\/'],
    [ISSUE, 'any address with /browse/ in it is an issue', 'var JITA_ISSUE_PATH = /^(?:\\/jira)?\\/browse\\/', 'var JITA_ISSUE_PATH = /\\/browse\\/'],
    [ISSUE, 'the new title is not read', ", h1[data-testid='work.item.summary.heading']\",", '",'],
    [ISSUE, 'the new status box is not read', ", div[data-testid='status-category-actions-container.status-category-actions-container']\",", '",'],
    // the buttons
    [ISSUE, "the buttons' row is looked for from the app-actions button alone", 'var first = q(SELECTORS.HEADER_QUICK) || q(SELECTORS.HEADER_ADD) || q(SELECTORS.HEADER_AGENTS);', 'var first = q(SELECTORS.HEADER_QUICK);'],
    [ISSUE, 'the row need not hold the last icon button there is', 'var last = q(SELECTORS.HEADER_AGENTS) || q(SELECTORS.HEADER_ADD) || first, row', 'var last = q(SELECTORS.HEADER_AGENTS) || first, row'],
    [ISSUE, 'the row is the first box with two things in it', '(!row.contains(last) || row.children.length < 2)', '(row.children.length < 2)'],
    [ISSUE, "a lone icon button's own box is taken for the row", '(!row.contains(last) || row.children.length < 2)', '(!row.contains(last))'],
    [ISSUE, 'the buttons stand in the order they were made', 'holder.insertBefore(b, holder.firstChild);', 'holder.appendChild(b);'],
    [ISSUE, 'a holder outside the row stays there', 'if (holder.parentNode !== anchor.row) { anchor.row.appendChild(holder); }', 'if (!holder.parentNode) { anchor.row.appendChild(holder); }'],
    [ISSUE, 'a holder outside the row is not seen', "if ($('#translateButton').length && !astray) { return; }", "if ($('#translateButton').length) { return; }"],
    [ISSUE, 'the buttons stay on a defect', "        if (key.indexOf('EBR') < 0) { holder.parentNode.removeChild(holder); return; }\n", ''],
    [ISSUE, 'Convert to Defect keeps the state of the report before', "        holder.setAttribute('data-key', key);\n        jitaConvertButtonState();\n", "        holder.setAttribute('data-key', key);\n"],
    [ISSUE, 'the holder forgets its issue', "        holder.setAttribute('data-key', key);\n        jitaConvertButtonState();\n", "        jitaConvertButtonState();\n"],
    [ISSUE, "a button's label may wrap", " cursor: pointer; white-space: nowrap;' +\n    ' border: 1px solid var(--ds-border", " cursor: pointer;' +\n    ' border: 1px solid var(--ds-border"],
    [ISSUE, 'the buttons are lower than the icon buttons', 'line-height: 1; height: 32px; padding: 0 10px; border-radius: 4px; cursor: pointer;', 'line-height: 1; height: 24px; padding: 0 10px; border-radius: 4px; cursor: pointer;'],
    // the buttons on a line of their own under the title, and the focus they give up (v3.72.2)
    [ISSUE, 'the buttons stand in the row of icon buttons again', 'return row && row !== document.body ? { row: row, under: jitaButtonUnder(row) } : null;', 'return row && row !== document.body ? { row: row, under: null } : null;'],
    [ISSUE, "the row of icon buttons is taken for the title's line", '    while (line && line !== document.body && !line.contains(sum)) { line = line.parentElement; }\n', ''],
    [ISSUE, 'a row of boxes counts as a stack of them', '(/flex$/.test(d) && /^column/.test(cs.flexDirection))', '/flex$/.test(d)'],
    [ISSUE, 'a column of boxes is no stack', "if (d === 'block' || d === 'flow-root' || (/flex$/.test(d) && /^column/.test(cs.flexDirection))) { return box; }", "if (d === 'block' || d === 'flow-root') { return box; }"],
    [ISSUE, 'a plain block of boxes is no stack', "if (d === 'block' || d === 'flow-root' || (", "if (d === 'flow-root' || ("],
    [ISSUE, 'the box to stand after is looked for outside the header too', 'box.parentElement && box !== head && (inHead || n < 3)', 'box.parentElement && (inHead || n < 3)'],
    [ISSUE, 'with no header known the box may be four up', '(inHead || n < 3)', '(inHead || n < 4)'],
    [ISSUE, 'with no header known there is no box', '(inHead || n < 3)', '(inHead)'],
    [ISSUE, 'a title and icon buttons that share no box share the page', '    if (!line || line === document.body) { return null; }   // the title', '    if (!line) { return null; }   // the title'],
    [ISSUE, 'the title is known by its heading alone', 'var sum = document.querySelector(SELECTORS.SUMMARY_WRAP) || document.querySelector(SELECTORS.SUMMARY_HEADING);', 'var sum = document.querySelector(SELECTORS.SUMMARY_HEADING);'],
    [ISSUE, 'the title is known by its box alone', 'var sum = document.querySelector(SELECTORS.SUMMARY_WRAP) || document.querySelector(SELECTORS.SUMMARY_HEADING);', 'var sum = document.querySelector(SELECTORS.SUMMARY_WRAP);'],
    [ISSUE, 'a holder in the right box that does not follow the line is not seen', 'return anchor.under ? anchor.under.nextSibling !== holder : holder.parentNode !== anchor.row;',
        'return anchor.under ? holder.parentNode !== anchor.under.parentNode : holder.parentNode !== anchor.row;'],
    [ISSUE, 'a holder under the title keeps the look it has in the row', "var cls = anchor.under ? 'jita-under' : '';", "var cls = '';"],
    [ISSUE, 'a holder back in the row keeps the look it has under the title', "var cls = anchor.under ? 'jita-under' : '';", "var cls = 'jita-under';"],
    [ISSUE, 'the holder under the title starts 8 px in', ' #jita-hbtns.jita-under { display: flex; margin: 6px 0 4px;', ' #jita-hbtns.jita-under { display: flex; margin: 6px 0 4px 8px;'],
    [ISSUE, 'the holder under the title goes where its box sets things', ' margin: 6px 0 4px; align-self: flex-start; }', ' margin: 6px 0 4px; }'],
    [ISSUE, 'the buttons do not wrap in a narrow column', "margin-left: 8px; flex-wrap: wrap; }'", "margin-left: 8px; }'"],
    [ISSUE, 'a clicked button keeps the focus', "    $('#translateButton, #GMButton, #convertToDefectButton, #closeButton').off('click.jitafocus').on('click.jitafocus', jitaUnfocus);\n", ''],
    [OLDP, 'Translate alone gives the focus up', "$('#translateButton, #GMButton, #convertToDefectButton, #closeButton').off('click.jitafocus')", "$('#translateButton').off('click.jitafocus')"],
    [ISSUE, 'a button pressed by keyboard loses the focus too', 'if (e && e.detail > 0 && e.currentTarget && e.currentTarget.blur)', 'if (e && e.detail >= 0 && e.currentTarget && e.currentTarget.blur)'],
    [OLDP, 'the handlers that give the focus up pile up', ".off('click.jitafocus').on('click.jitafocus', jitaUnfocus)", ".on('click.jitafocus', jitaUnfocus)"],
    [OLDP, 'the old page gets the new holder when it has the icon buttons too', '    if (old) { return { old: old }; }\n    var first = q(SELECTORS.HEADER_QUICK)', '    var first = old || q(SELECTORS.HEADER_QUICK)'],
    // the dates
    [ISSUE, 'the dates on the new page are set as in the old bar', 'return top ? { row: top, before: null, flow: true } : null;', 'return top ? { row: top, before: null } : null;'],
    [ISSUE, 'dates in the flow are positioned all the same', "el.style.cssText = (tgt.flow ? 'margin-top:6px;", "el.style.cssText = (false ? 'margin-top:6px;"],
    [OLDP, "the old bar's dates are put in the flow", "el.style.cssText = (tgt.flow ? 'margin-top:6px;", "el.style.cssText = (true ? 'margin-top:6px;"],
    // ...Resolved with them (v3.72.3)
    [ISSUE, "Jira's own Resolved stays at the foot of the column", `[data-testid="updated-date.ui.read.meta-date"], ' + JITA_NATIVE_RESOLVED);`, `[data-testid="updated-date.ui.read.meta-date"]');`],
    [OLDP, 'every date row at the foot is hidden, shown on top or not', `[data-testid="updated-date.ui.read.meta-date"], ' + JITA_NATIVE_RESOLVED);`, `[data-testid="updated-date.ui.read.meta-date"], [data-testid$="-date.ui.read.meta-date"]');`],
    [ISSUE, 'the rows of the dates stand side by side', "' display:flex; flex-direction:column; gap:1px;'", "' display:flex; flex-direction:row; gap:1px;'"],
    [OLDP, 'a date follows its label, wherever that ends', "            val.style.marginLeft = 'auto';", "            val.style.marginLeft = '0';"],
    // the cards
    [ISSUE, 'the card is copied from a Jira group on the new page too', '        if (!jitaNewIssuePage()) {\n            var inners = document.querySelectorAll(', '        if (true) {\n            var inners = document.querySelectorAll('],
    [ISSUE, "the new page's Details section is no place for the cards", ', [data-testid="work-item-layout.layout-sidebar.reorder-section.details"]\',', "',"],
    // Declutter
    [ISSUE, "the new page's fields are not known by their labels", ', label[data-testid^="work-item-field."][data-testid$=".label"]\',', "',"],
    [ISSUE, 'a field alone in its box of fields takes the box', "            if (el.parentElement.matches && el.parentElement.matches(SELECTORS.FIELD_BOX)) { break; }\n", ''],
    [ISSUE, 'a group alone in its section is not the section', 'return sec && sec.querySelectorAll(SELECTORS.GROUP_TITLE).length === 1 ? sec : el;', 'return el;'],
    [ISSUE, 'a group among others is their whole section', 'return sec && sec.querySelectorAll(SELECTORS.GROUP_TITLE).length === 1 ? sec : el;', 'return sec || el;'],
    [ISSUE, 'the plain sections are not listed', "            add((heads[j].textContent || '').replace(/\\s+/g, ' ').trim(), heads[j].closest(SELECTORS.SIDE_SECTION));\n", ''],
    [ISSUE, 'a plain section is its heading alone', 'heads[j].closest(SELECTORS.SIDE_SECTION));', 'heads[j]);'],
    // Assign to GM: the Zendesk Support view of the Activity section (v3.67.3; its waits are zdpanel-check.js's)
    [ISSUE, "the header of the right column's Zendesk Support group is taken for the panel, as in v3.67.2", 'if (jitaNamedZendesk(el) && !el.querySelector(SELECTORS.GROUP_TITLE)) {', 'if (jitaNamedZendesk(el)) {'],
    [ISSUE, "the Activity row's Apps button is not known", `'button[data-testid="work-item-activity-feed.ui.buttons.apps"]',`, `'button[data-testid="work-item-activity-feed.ui.buttons.app"]',`],
    [ISSUE, "the narrow column's dropdown of views is not known", `'button[data-testid="work-item-activity-feed.ui.compact-activity-dropdown--trigger"]',`, `'button[data-testid="work-item-activity-feed.ui.compact-activity-dropdown"]',`],
    [ISSUE, 'the name of the view shown is not read', `'[data-testid="activity-feed.selected-tab-label"]',`, `'[data-testid="activity-feed.selected-tab"]',`],
    [ISSUE, 'a view shown already is opened again', '    if (jitaZendeskShown()) { return true; }\n', ''],
    [OLDP, 'a selected Zendesk Support tab is clicked again', "if (el.getAttribute('aria-selected') !== 'true' && el.getAttribute('aria-pressed') !== 'true') {", "if (el.getAttribute('aria-pressed') !== 'true') {"],
    // Close
    [ISSUE, 'Close clicks every button of the status box', ".find('button').first().click();   // the first:", ".find('button').click();   // the first:"],
    [ISSUE, 'Close picks the first entry with Closed in it', "return $.trim($(this).text()) === 'Closed'; }).first();", "return $(this).text().indexOf('Closed') >= 0; }).first();"],
    [ISSUE, "Close knows the old page's status menu alone", 'if (!opt.length) {   // the new page:', 'if (false) {   // the new page:'],
    // ---- Zendesk Support first (v3.68.0; when it is picked and how often is zdsplit-check.js's) ----
    [ZF, 'the page watcher never looks at it', "        try { if (typeof JiTA !== 'undefined' && JiTA.zdsplit) { JiTA.zdsplit.sync(); } } catch (eZ) { JiTA.caught('zdsplit.sync', eZ); }   // Zendesk Support first, the comments beside it\n", ''],
    [ZF, 'the reader is thrown down to the Activity section', 'var done = function () { Z._opening = false; back(); };', 'var done = function () { Z._opening = false; };'],
    [ZF, "the keyboard stays on the dropdown's button", "            try { JiTA.zdsplit._refocus(was); } catch (e) { JiTA.caught('zdsplit._refocus', e); }\n", ''],
    [ZF, "the Activity section is not known for the user's writing", `    ACTIVITY_PANEL:    '[data-testid="activity-feed.activity-panel"]',`, `    ACTIVITY_PANEL:    '[data-testid="activity-feed.panel"]',`],
    [ZF, 'the Settings switch shows on whatever is kept', "if (JiTA.zdsplit.on(o[0])) { $sw.addClass('on'); }", "$sw.addClass('on');"],
    [ZF, 'a Settings switch turned keeps nothing', '                gmSet(o[0], !JiTA.zdsplit.on(o[0]));\n', ''],
    [ZF, 'Zendesk Support first is on unless turned off', 'on: function (flag) { return !!gmGet(flag, false); },', 'on: function (flag) { return !!gmGet(flag, true); },'],
    [ZF, 'Zendesk Support first has no switch of that name', "'Zendesk Support first', 'A bug report opens", "'Zendesk first', 'A bug report opens"],
    // ---- the comments beside Zendesk Support (v3.68.0) ----
    [ZC, 'the comments are drawn beside every view', 'var region = key && Z.paneOn() && jitaZendeskShown() ? document.querySelector(SELECTORS.ACTIVITY_REGION) : null;',
        'var region = key && Z.paneOn() ? document.querySelector(SELECTORS.ACTIVITY_REGION) : null;'],
    [ZC, 'the comments switch is not asked', 'var region = key && Z.paneOn() && jitaZendeskShown() ? document.querySelector(SELECTORS.ACTIVITY_REGION) : null;',
        'var region = key && jitaZendeskShown() ? document.querySelector(SELECTORS.ACTIVITY_REGION) : null;'],
    [ZC, 'the box of the view shown is not known', `    ACTIVITY_REGION:   '[data-testid="activity-feed.activity-panel"] [role="region"]',`, `    ACTIVITY_REGION:   '[data-testid="activity-feed.activity-panel"] [role="main"]',`],
    [ZC, "the last report's comments stay", "if (pane && (pane.parentNode !== region || pane.getAttribute('data-key') !== key)) { Z._unpane(pane); pane = null; }", 'if (pane && pane.parentNode !== region) { Z._unpane(pane); pane = null; }'],
    [ZW, 'the comments stay when the Zendesk view goes', "if (pane && (pane.parentNode !== region || pane.getAttribute('data-key') !== key)) { Z._unpane(pane); pane = null; }",
        "if (pane && pane.getAttribute('data-key') !== key) { Z._unpane(pane); pane = null; }"],
    [ZC, 'the mark stays when the comments go', "            region.removeAttribute('data-jita-zdc');\n", ''],
    [ZC, "a page with no bar of Jira's breaks the comments", '(over.bar ? Math.ceil(over.bar.getBoundingClientRect().height) : 0)', 'Math.ceil(over.bar.getBoundingClientRect().height)'],
    [ZR, 'the room needed stays on the section when the comments go', "['--jita-zdc-need', '--jita-zdc-top', '--jita-zdc-room'].forEach(", "['--jita-zdc-top', '--jita-zdc-room'].forEach("],
    [ZR, 'where the comments stuck stays on the section when they go', "['--jita-zdc-need', '--jita-zdc-top', '--jita-zdc-room'].forEach(", "['--jita-zdc-need'].forEach("],
    [ZR, "the comments stick to the top of the column, under Jira's bar", '(over.bar ? Math.ceil(over.bar.getBoundingClientRect().height) : 0) + Z.STICK_PX;', 'Z.STICK_PX;'],
    [ZR, 'the bar is taken for the header in it, not for the box around it that sticks', "        while (bar && !bar.contains(region) && getComputedStyle(bar).position !== 'sticky') { bar = bar.parentElement; }\n", ''],
    [ZR, 'the comments touch the bar', 'STICK_PX: 8,', 'STICK_PX: 0,'],
    [ZR, 'where they stick is not told to the page', "        if (region.style.getPropertyValue('--jita-zdc-top') !== top + 'px') { region.style.setProperty('--jita-zdc-top', top + 'px'); }\n", ''],
    [ZR, 'a bar grown is not seen', '[over.bar, over.port].forEach(', '[over.port].forEach('],
    [ZR, 'a window made lower is not seen', '[over.bar, over.port].forEach(', '[over.bar].forEach('],
    [ZR, 'in a low window the comments reach below it', 'max-height: min(640px, var(--jita-zdc-room, 70vh)); }', 'max-height: min(640px, 70vh); }'],
    [ZR, 'nothing is left free under the comments in a low window', 'over.port.clientHeight - top - Z.STICK_PX)', 'over.port.clientHeight - top)'],
    [ZC, 'the comments go in before the view shown', '        region.appendChild(Z._build(key));\n', '        region.insertBefore(Z._build(key), region.firstChild);\n'],
    [ZR, 'a narrow column keeps the two side by side', "var how = region.clientWidth >= Z._need + Z.GAP_PX + Z.PANE_PX + Z.EDGE_PX ? 'row' : 'stack', need = Z._need + 'px';", "var how = 'row', need = Z._need + 'px';"],
    [ZR, 'the room is measured once only', '        if (Z._sizer) { Z._sizer.observe(region); }\n', ''],
    [ZR, 'side by side with no room left for the comments', "Z._need + Z.GAP_PX + Z.PANE_PX + Z.EDGE_PX ? 'row' : 'stack',", "Z._need ? 'row' : 'stack',"],
    [ZR, 'side by side 8 px too early', "Z._need + Z.GAP_PX + Z.PANE_PX + Z.EDGE_PX ? 'row' : 'stack',", "Z._need + Z.GAP_PX + Z.PANE_PX ? 'row' : 'stack',"],
    [ZR, 'the comments ask for more room than there is', 'ZD_PX: 680, PANE_PX: 320,', 'ZD_PX: 680, PANE_PX: 900,'],
    [ZR, 'Zendesk Support is squeezed under its row of selects, which then lies over the comments', 'flex: 3 1 0; min-width: var(--jita-zdc-need); }', 'flex: 3 1 0; min-width: 0; }'],
    [ZR, 'content wider than the panel lies over the comments', "        if (region.getAttribute('data-jita-zdc') === 'row' && panel.scrollWidth > panel.clientWidth + 1) { Z._need = Math.max(Z._need, panel.scrollWidth); }\n", ''],
    [ZR, 'the room is not looked at again when the panel grows', '        if (pane) { Z._measure(region); return; }   // the panel beside it may have grown since the last look\n        if (!region) { return; }', '        if (!region || pane) { return; }'],
    [ZR, 'the room one panel needed is kept for the next comments', '        Z._need = Z.ZD_PX;\n', '        Z._need = Math.max(Z._need, Z.ZD_PX);\n'],
    [ZR, 'the room needed is not told to the page', "        if (region.style.getPropertyValue('--jita-zdc-need') !== need) { region.style.setProperty('--jita-zdc-need', need); }\n", ''],
    [ZR, 'Zendesk Support is given 600 px', 'ZD_PX: 680, PANE_PX: 320,', 'ZD_PX: 600, PANE_PX: 320,'],
    [ZR, 'nothing between Zendesk Support and the comments', `' [data-jita-zdc] { column-gap: ' + Z.GAP_PX + 'px; }`, `' [data-jita-zdc] { }`],
    [ZR, 'the comments run under the scrollbar at the edge', `#jita-zdc { margin-right: ' + Z.EDGE_PX + 'px; }`, '#jita-zdc { }'],
    [ZW, "Jira's Add a comment line is not known", `'button[data-testid="issue-view-activity-comment.comment-add-editor.textarea"]',`, `'button[data-testid="issue-view-activity-comment.comment-add-editor"]',`],
    [ZW, "Jira's comment editor is not known", `'[data-testid="issue.activity.comment"] [contenteditable="true"]',`, `'[data-testid="issue.activity.comments"] [contenteditable="true"]',`],
    [ZR, 'in a narrow column the comments go under Zendesk Support', '[data-jita-zdc="stack"] { flex-direction: column-reverse; }', '[data-jita-zdc="stack"] { flex-direction: column; }'],
    [ZR, 'the comments are as wide as Zendesk Support', '[data-jita-zdc="row"] > #jita-zdc { flex: 2 1 0;', '[data-jita-zdc="row"] > #jita-zdc { flex: 3 1 0;'],
    [ZR, 'a long list is as high as it is long', 'position: sticky; top: var(--jita-zdc-top, 0px); max-height: min(640px, var(--jita-zdc-room, 70vh)); }', 'position: sticky; top: var(--jita-zdc-top, 0px); }'],
    [ZR, 'a long list in a narrow column is as high as it is long', `        ' [data-jita-zdc="stack"] > #jita-zdc { max-height: 300px; }' +\n`, ''],
    [ZR, 'the list does not scroll in a box of its own', '#jita-zdc .jzc-list { overflow-y: auto; min-height: 0; padding: 0 10px; }', '#jita-zdc .jzc-list { padding: 0 10px; }'],
    [ZC, 'a folded list keeps its room', `        ' [data-jita-zdc="row"] > #jita-zdc.shut { flex: 0 0 auto; }' +\n`, ''],
    [ZC, 'a folded list is still shown', `        ' #jita-zdc.shut .jzc-list, #jita-zdc.shut .jzc-again, #jita-zdc.shut .jzc-write { display: none; }' +\n`, ''],
    [ZC, 'the fold is not remembered', '            gmSet(Z.SHUT_KEY, now);\n', ''],
    [ZC, 'the fold does not say it is shut', "            fold.setAttribute('aria-expanded', now ? 'false' : 'true');\n", ''],
    [ZC, 'the ↻ button reads from memory', "again.addEventListener('click', function () { Z._read(key, true); });", "again.addEventListener('click', function () { Z._read(key, false); });"],
    [ZW, 'Write a comment does nothing', "        write.addEventListener('click', Z._write);\n", ''],
    [ZW, "the tab of Jira's Comments view is not known", `'button[data-testid="work-item-activity-feed.ui.buttons.Comments"]',`, `'button[data-testid="work-item-activity-feed.ui.buttons.Comment"]',`],
    [ZC, 'the comments are on unless turned off', 'on: function (flag) { return !!gmGet(flag, false); },', 'on: function (flag) { return !!gmGet(flag, true); },'],
    [ZC, 'a listed comment has no Reply button', '                meta.appendChild(reply);\n', ''],
    [ZW, 'Reply on a listed comment does nothing', "                reply.addEventListener('click', function () { Z._reply(one.id); });\n", ''],
    [ZW, 'Reply replies to another comment', "reply.addEventListener('click', function () { Z._reply(one.id); });", "reply.addEventListener('click', function () { Z._reply(c.list[0].id); });"],
    [ZW, "Jira's Reply button is not known", `'button[data-testid="issue-comment-base.ui.comment.custom-comment.reply-tooltip"]',`, `'button[data-testid="issue-comment-base.ui.comment.custom-comment.reply"]',`],
    [ZW, "a comment's actions are not known by its number", `'[data-testid="issue-comment-base.ui.comment.custom-comment.' + id + '.comment-actions"] '`, `'[data-testid="issue-comment-base.ui.comment.custom-comment.' + id + '.actions"] '`],
    [ZW, 'the editors of the Activity section are not known', `'[data-testid="activity-feed.activity-panel"] [contenteditable="true"]',`, `'[data-testid="activity-feed.activity-panel"] [contenteditable="plaintext-only"]',`],
    [ZW, "a reply's number is not read from Jira's list", `, [data-testid="issue.activity.comments-list"] [data-comment-id]',`, `',`],
    [ZW, "Jira's list of comments is not known", `'[data-testid="issue.activity.comments-list"] [data-pagination-comment-id], [data-testid="issue.activity.comments-list"] [data-comment-id]',`,
        `'[data-testid="issue.activity.comment-list"] [data-pagination-comment-id], [data-testid="issue.activity.comment-list"] [data-comment-id]',`],
    [ZW, 'a comment saved leaves the user on Comments', '        Z._afterWrite(key);\n', ''],
    [ZW, 'the comments kept still count as fresh after a comment is saved', "        if (Z._cache[key]) { Z._cache[key].at = 0; }   // what is kept may lack a new comment: asked for anew as soon as it is drawn\n", ''],
    [ZG, 'an editor shut is a comment saved: the view is switched at once', 'var saved = top > w.last;', 'var saved = true;'],
    [ZG, 'a comment given up leaves the user on Comments', 'var saved = top > w.last;\n', 'var saved = top > w.last;\n        if (!saved) { return; }\n'],
    // ---- the detail view's list: closed issues, the grip, the one filter button (v3.69.0) ----
    [DV, 'the key of a closed issue is not struck through', "'a.jdv-card.done .jdv-key { text-decoration: line-through; }' +", "'' +"],
    [DV, 'every key is struck through', "'a.jdv-card.done .jdv-key { text-decoration: line-through; }' +", "'a.jdv-card .jdv-key { text-decoration: line-through; }' +"],
    [DV, 'the grip lies inside the list', "'#jdv-grip { position: absolute; top: 0; right: -3px;", "'#jdv-grip { position: absolute; top: 0; right: 12px;"],
    [DV, 'the grip has no height', 'width: 6px; height: 100%; cursor: col-resize;', 'width: 6px; height: 0; cursor: col-resize;'],
    [DV, 'the issue is not moved over with a wider list', "root.setProperty('--jdv-w', w + 'px');", "root.setProperty('--jdv-w', (coll ? w : Math.min(w, 240)) + 'px');"],
    [DV, 'the lone Saved filters button keeps the square corner of a filter with an x', "'.jdv-scope.solo .jdv-btn { border-radius: 3px; padding-right: 10px; }' +", "'' +"],
    [DV, 'the list of filters opens away from its button', 'scb.onclick = function () { D._openSaved(scb); };', 'scb.onclick = function () { D._openSaved(bar); };'],
    [DV, "a button clicked with the mouse keeps the focus", "b.className = 'jdv-btn' + (cls ? ' ' + cls : '');\n        b.addEventListener('click', D._unfocus);", "b.className = 'jdv-btn' + (cls ? ' ' + cls : '');"],
    [DV, "a button pressed by keyboard loses the focus", "if (ev.detail > 0) { ev.currentTarget.blur(); }", "ev.currentTarget.blur();"],
    [DV, "the page's ring shows on a button focused by the mouse", "'.jdv-btn:focus { outline: none; }' +", "'' +"],
    [DV, "the keyboard gets no ring", "'.jdv-btn:focus-visible { outline: 2px solid var(--ds-border-focused, #388BFF); outline-offset: -2px; }' +", "'' +"],
    [DV, 'the list is not drawn again when the GM tags come', "if (changed) { D._patchList(); }", "/* mutated */"],
    [DV, 'a card is not drawn again for its tag', "!!it.done, !!it.gone, JiTA.dv._gmOf(it)]); },", "!!it.done, !!it.gone]); },"],
    [DV, 'closed reports are asked about', "return /^EBR-/.test(it.key) && !it.done; }).map(function (it) { return it.key; });", "return /^EBR-/.test(it.key); }).map(function (it) { return it.key; });"],
    [DV, 'a GM tag with nothing to add is not drawn', "if (gm !== null) {   // reads like a GM ticket", "if (gm) {   // reads like a GM ticket"],
    [DV, 'the GM tag stands under the card\'s bottom line', "tag.title = JiTA.gmtag.title(gm);\n            meta.appendChild(tag);", "tag.title = JiTA.gmtag.title(gm);\n            a.appendChild(tag);"],
    [DV, 'the GM tag says nothing on hover', "tag.title = JiTA.gmtag.title(gm);\n            meta.appendChild(tag);", "meta.appendChild(tag);"],
    [DV, 'the key takes all the room, the GM tag far from it', "'.jdv-key { flex: none; font-size: 12px;", "'.jdv-key { flex: 1 1 auto; font-size: 12px;"],
    [DV, 'the picture stands right after the key', "flex: none; display: inline-flex; margin-left: auto; }' +", "flex: none; display: inline-flex; }' +"],
    [DV, 'the GM tag has no colours of its own', "            ' color: var(--ds-text-accent-purple, #5E4DB2); background: var(--ds-background-accent-purple-subtlest, #F3F0FF); }' +\n", "            ' }' +\n"],
    [DV, 'the GM tag is as large as the key', "border-radius: 3px; font-size: 10px; font-weight: 700;", "border-radius: 3px; font-size: 12px; font-weight: 700;"],
    [DV, 'the GM tag is not bold', "border-radius: 3px; font-size: 10px; font-weight: 700;", "border-radius: 3px; font-size: 10px;"],
    [DV, 'the GM tag makes its card taller', "font-weight: 700; line-height: 16px; letter-spacing: .3px;", "font-weight: 700; line-height: 34px; letter-spacing: .3px;"],
    [DV, 'the GM tag fills the line', "'.jdv-gm { flex: none; padding: 0 4px;", "'.jdv-gm { flex: 1 1 auto; padding: 0 4px;"],
    [DV, 'the GM tag has no room around its letters', "'.jdv-gm { flex: none; padding: 0 4px;", "'.jdv-gm { flex: none; padding: 0;"],
    [DV, "the keyboard's ring is outside the button, cut by its neighbours", "outline: 2px solid var(--ds-border-focused, #388BFF); outline-offset: -2px; }' +", "outline: 2px solid var(--ds-border-focused, #388BFF); }' +"],
    [DVL, 'the place on screen is not held when cards come and go above', "if (Math.abs(box.scrollTop - top) > 0.5) { box.scrollTop = top; }", "/* mutated */"],
    [DVL, 'the place is held the wrong way round', "].offsetTop - marks[i][1];", "].offsetTop + marks[i][1];"],
    [DVL, 'the browser\'s own scroll anchoring is left on', "overflow-y: auto; overflow-anchor: none; padding: 2px 8px 96px;", "overflow-y: auto; padding: 2px 8px 96px;"],
    [DVL, 'every card is made anew at a read', "if (!el || el._jdvSig !== D._sig(it)) { el = D._card(it); }", "el = D._card(it);"],
    [DVL, 'a changed issue keeps its old card', "if (!el || el._jdvSig !== D._sig(it)) { el = D._card(it); }", "if (!el) { el = D._card(it); }"],
    [DVL, 'cards that left the list stay', "while (box.children.length > D._issues.length) { box.removeChild(box.children[box.children.length - 1]); }", "/* mutated */"],
    [DVL, 'the issue being read goes with the others', "if (act && oldIdx[act] != null && at[act] == null) {", "if (false) {"],
    [DVL, 'the kept card is not dimmed', "'a.jdv-card.gone { opacity: .55; }' +", "'' +"],
    [DVL, 'the kept card does not say why', "if (it.gone) { a.title = 'No longer in this list'; }", "/* mutated */"],
    [DVL, 'the footer counts the kept issue', "{ if (!D._issues[i].kept) { n++; } }   // not the one the search no longer lists", "{ n++; }"],
    [DVL, 'a search that lags turns a closed issue back', "if (t && now - t.at < D.LIVE_TRUST_MS) { fresh[i] = D._copyOf(t.it); }", "/* mutated */"],
    [DVL, 'the status on the page is believed at first sight', "left = D.LIVE_SURE_MS - (Date.now() - since);", "left = 0;"],
    [DVL, 'a click on the status of the open issue is not listened for', "document.addEventListener('click', D._onStatusClick, true);", "/* mutated */"],
    [DVL, 'going on leaves the card kept for its reader', "var D = JiTA.dv, stirred = D._stirred;\n        D._stirred = null;\n        D._dropKept();", "var D = JiTA.dv, stirred = D._stirred;\n        D._stirred = null;"],
    [DVL, 'the card that went stays on screen', "if (D._issues.length === n) { return false; }\n        D._reindex();\n        D._patchList();\n        return true;", "if (D._issues.length === n) { return false; }\n        D._reindex();\n        return true;"],
    [DVL, 'the list is not set to read itself again', "D._run(false);\n        }\n        D._liveArm(D.LIVE_MS);\n    },", "D._run(false);\n        }\n    },"],
    [CTIP, "the card comes at once: crossing a list shows every card", "U._tipOpen(want, get); }, U.TIP_SHOW_MS);", "U._tipOpen(want, get); }, 0);"],
    [CTIP, "the card goes the moment its row is left", "U._hideTipNow(); }, U.TIP_HIDE_MS);", "U._hideTipNow(); }, 0);"],
    [CTIP, "the card stays when its row is left", "row.addEventListener('mouseleave', function () { U._tipLeave(row); });", "/* mutated */"],
    [CTIP, "a row of the Triage Assistant: the card beside the row, over the other column", "beside = box || JiTA.ui._tipHome(anchor);", "beside = box;"],
    [CTIP, "a row of the Triage Assistant gets the narrow card", "$tip.toggleClass('jita-sd-tip-side', !!box);", "$tip.toggleClass('jita-sd-tip-side', !!beside);"],
    [CTIP, "the card takes the pointer: what lies under it cannot be reached", "overflow-y: auto; pointer-events: none;", "overflow-y: auto;"],
    [CTIP, "a pinned card takes no pointer", "#jita-sd-tip.jita-sd-tip-pinned { pointer-events: auto; border-color: #4c9aff; }", "#jita-sd-tip.jita-sd-tip-pinned { border-color: #4c9aff; }"],
    [CTIP, "a click on a card pins nothing", "row.addEventListener('click', function (ev) { U._tipClick(row, get, ev); });", "/* mutated */"],
    [CTIP, "a hovered card is drawn as a pinned one", "var pinned = !!anchor && JiTA.ui._tipPin === anchor,", "var pinned = true,"],
    [CTIP, "a pinned card is not marked as one", "$tip.toggleClass('jita-sd-tip-pinned', pinned);", "/* mutated */"],
    [CTIP, "the bar scrolls away with the text", "#jita-sd-tip .jita-sd-tip-bar { position: sticky; top: -10px;", "#jita-sd-tip .jita-sd-tip-bar { top: -10px;"],
    [CTIP, "the bar sticks below the card's top edge", "#jita-sd-tip .jita-sd-tip-bar { position: sticky; top: -10px;", "#jita-sd-tip .jita-sd-tip-bar { position: sticky; top: 0;"],
    [CTIP, "the x is not at the right end of the bar", "#jita-sd-tip .jita-sd-tip-acts { display: flex; flex-wrap: wrap; gap: 6px; flex: 1 1 auto; min-width: 0; }", "#jita-sd-tip .jita-sd-tip-acts { display: flex; flex-wrap: wrap; gap: 6px; min-width: 0; }"],
    [CTIP, "the key of a pinned card opens in the same tab", "$('<a target=\"_blank\" rel=\"noopener\"></a>').attr('href', '/browse/' + r.key)", "$('<a rel=\"noopener\"></a>').attr('href', '/browse/' + r.key)"],
    [CTIP, "hovering another card replaces a pinned one", "if (U._tipPinned()) { return; }\n        clearTimeout(U._tipHideTimer); U._tipHideTimer = null;   // on to the next row", "clearTimeout(U._tipHideTimer); U._tipHideTimer = null;   // on to the next row"],
    [CTIP, "a card's button does not press the row's", "\n                b.click();\n                U._tipActs();   // what the row's button says now", "\n                U._tipActs();   // what the row's button says now"],
    [CTIP, "what the row's button says later is not followed", "if (JiTA.ui._tipPinned()) { JiTA.ui._tipActs(); }", "JiTA.ui._tipPinned();"],
    [CTIP, "an icon of the row has no name on the card", "return t || String(b.getAttribute('aria-label') || b.title || '').trim().split(/\\s+/)[0] || '?';", "return t || '?';"],
    [CTIP, "a press inside the pinned card lets go of it", "if ((tip && tip.contains(t)) || U._tipPin.contains(t)) { return; }", "if (U._tipPin.contains(t)) { return; }"],
    [CTIP, "Esc closes the window behind before the card", "window.addEventListener('keydown', U._tipOnKey, true);", "window.addEventListener('keydown', U._tipOnKey, false);"],
    [CTIP, "Esc goes on to the page after letting go", "ev.stopPropagation();\n        ev.stopImmediatePropagation();\n        U._hideTipNow();", "U._hideTipNow();"],
    [CTIP, "Esc is taken with no card pinned", "if (ev.key !== 'Escape' || !U._tipPinned()) { return; }", "if (ev.key !== 'Escape') { return; }"],
    [CTIP, "a press elsewhere does not let go", "U._hideTipNow();\n    },\n    // Every TIP_WATCH_MS", "},\n    // Every TIP_WATCH_MS"],
    [CTIP, "the same card clicked again stays pinned", "if (U._tipPin === row) { U._hideTipNow(); return; }", "if (U._tipPin === row) { return; }"],
    [CTIP, "a click on a card's key link pins", "TIP_OWN: 'a, button, input,", "TIP_OWN: 'button, input,"],
    [CTIP, "a click that marked text pins", "if (U._tipSelecting()) { return; }", "/* mutated */"],
    [CTIP, "a pinned card whose row is gone stays", "if (U._tipPin && U._tipPin.isConnected === false) { U._hideTipNow(); }", "/* mutated */"],
    [ZC, 'the Settings switch turned does not look at the page', '                if (!JITA_NO_JIRA_UI) { JiTA.zdsplit.sync(); }\n', ''],
    [ZC, 'no number of comments in the heading', "        pane.querySelector('.jzc-n').textContent = String(c.total);\n", ''],
    [ZC, 'who wrote a comment is not drawn', '            who.textContent = one.who;\n', ''],
    [ZC, 'an edited comment is not marked', " + (one.edited ? ' (edited)' : '')", ''],
    [ZC, 'the plain text of a comment with no rendering is not drawn', 'if (one.html) { body.appendChild(Z._clean(one.html)); } else { body.textContent = one.text; }', 'if (one.html) { body.appendChild(Z._clean(one.html)); }'],
    [ZC, "a comment's HTML goes in as it came", 'if (one.html) { body.appendChild(Z._clean(one.html)); } else { body.textContent = one.text; }', 'if (one.html) { body.innerHTML = one.html; } else { body.textContent = one.text; }'],
    [ZC, 'a script is let through', "root.querySelectorAll('script, style, link,", "root.querySelectorAll('style, link,"],
    [ZC, 'a frame and a form are let through', 'base, iframe, frame, object, embed, video, audio, source, form, input, button,', 'base, frame, object, embed, video, audio, source, button,'],
    [ZC, 'a drawing is let through', "textarea, select, svg, math, template, noscript'", "textarea, select, math, template, noscript'"],
    [ZC, 'handlers are let through', "if (name.indexOf('on') === 0 || name === 'style' ||", "if (name === 'style' ||"],
    [ZC, 'a style is let through', "name.indexOf('on') === 0 || name === 'style' || name === 'id' ||", "name.indexOf('on') === 0 || name === 'id' ||"],
    [ZC, 'an id is let through', "name.indexOf('on') === 0 || name === 'style' || name === 'id' ||", "name.indexOf('on') === 0 || name === 'style' ||"],
    [ZC, 'any address is let through', "(isUrl && !/^(https?:|\\/|#|mailto:)/i.test(attrs[k].value.replace(/\\s+/g, '')))", '(false)'],
    [ZC, 'a link opens in this tab', "            if (el.tagName === 'A') { el.setAttribute('target', '_blank'); el.setAttribute('rel', 'noopener noreferrer'); }\n", ''],
    [ZC, 'pictures are loaded at once', "            if (el.tagName === 'IMG') { el.setAttribute('loading', 'lazy'); }\n", '']
];
// The check's output on a copy, run on the views named (every view for none): { out, fails, passed, skip }. Only a check
// that ran to its end says passed or FAILURE.
function check(text, views) {
    fs.writeFileSync('mutly.js', text);
    let out = '';
    try {
        out = execSync('node ' + LC, { env: Object.assign({}, process.env, { JITA_SRC: 'mutly.js', JITA_LAYOUT_ONLY: (views || []).join('|') }), encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'ignore'], timeout: 240000 });
    } catch (e) { out = e.stdout || ''; }
    const fails = out.split('\n').filter((l) => /^  FAIL  /.test(l));
    return { out: out, fails: fails, passed: /^layout checks passed\.$/m.test(out), ran: /FAILURE/.test(out) || require('./finished').finished(out), skip: (/^  SKIP  (.*)$/m.exec(out) || [])[1] };
}
// JITA_BREAK_SHARD=k/n (run-breakages.js splits this suite over several workers) makes only shard k's breakages, each
// with its anchor check; without it, every breakage. A shard takes whole views, so its control runs only those: the views
// go, the costliest first, each to the shard that costs least so far. A view costs a run of it (COST, in seconds, as
// JITA_LAYOUT_TIMES=1 layout-check.js measured it with Edge, the browser's start included; 3 for a view not in it) for
// each of its breakages and once for the control.
const COST = { [MEM]: 1.2, [QC]: 1.2, [CARDS]: 1.1, [SET]: 1.1, [LDT]: 3.3, [SETV]: 2.5, [PA]: 3.2, [PCARD]: 1.5, [PJUMP]: 3.8, [PDRAW]: 6.7, [SETVH]: 1.0, [ISSUE]: 2.4, [OLDP]: 1.4, [ZF]: 4.8, [ZC]: 2.3, [ZR]: 3.9, [ZW]: 4.3, [ZG]: 3.5, [DV]: 1.6, [DVL]: 3.3, [CTIP]: 4.1 };
const SHARD = /^(\d+)\/(\d+)$/.exec(process.env.JITA_BREAK_SHARD || '0/1'), K = SHARD ? +SHARD[1] : 0, N = SHARD ? +SHARD[2] : 0;
if (!SHARD || N < 1 || K >= N) { console.log('JITA_BREAK_SHARD must be k/n with 0 <= k < n, not ' + process.env.JITA_BREAK_SHARD); process.exit(2); }
const byView = {}, shardOf = {}, load = new Array(N).fill(0);
muts.forEach((m) => { (byView[m[0]] = byView[m[0]] || []).push(m); });
const viewCost = (v) => (COST[v] || 3) * (byView[v].length + 1);
Object.keys(byView).sort((a, b) => viewCost(b) - viewCost(a) || (a < b ? -1 : 1)).forEach((v) => {
    const k = load.indexOf(Math.min.apply(null, load));
    load[k] += viewCost(v);
    shardOf[v] = k;
});
const mine = muts.filter((m) => shardOf[m[0]] === K);
if (process.env.JITA_BREAK_SHARD) { console.log('shard ' + K + '/' + N + ': ' + mine.length + ' of ' + muts.length + ' breakages (' + Object.keys(shardOf).filter((v) => shardOf[v] === K).join(', ') + ')'); }
if (!mine.length) { console.log('\nevery mutation caught'); process.exit(0); }   // more shards than views: nothing here
let allRed = true;
const anchored = mine.filter(([view, name, a]) => {
    if (src.split(a).length === 2) { return true; }
    console.log('ANCHOR ' + (src.split(a).length - 1) + 'x: ' + name);
    allRed = false;
    return false;
});
// The control runs the views of the breakages to make, each once, on the unbroken script.
const views = anchored.map((m) => m[0]).filter((v, n, all) => all.indexOf(v) === n);
const control = check(src, views);
if (control.skip) {
    if (fs.existsSync('mutly.js')) { fs.unlinkSync('mutly.js'); }
    console.log('SKIP  ' + control.skip + ': no breakage made' + (allRed ? ' (every anchor is there)' : ''));
    process.exit(allRed ? 0 : 1);
}
if (!control.passed || control.fails.length) {
    console.log('CONTROL layout-check is not green on the unbroken script (' + (views.join(', ') || 'every view') + '), so no breakage would prove anything:\n' + control.out);
    allRed = false;
} else {
    anchored.forEach(([view, name, a, b]) => {
        const r = check(src.replace(a, () => b), [view]);
        const red = r.fails.length > 0;
        if (!red) { allRed = false; }
        console.log((red ? 'RED   ' : 'GREEN ') + view + '  ' + name + '  (' + r.fails.length + (r.ran ? '' : ', crashed') + ')' +
            (r.fails[0] ? '  e.g.' + r.fails[0].replace(/^  FAIL /, '').slice(0, 90) : (r.ran ? '' : '  ' + r.out.trim().split('\n').pop())));
    });
}
if (fs.existsSync('mutly.js')) { fs.unlinkSync('mutly.js'); }
console.log(allRed ? '\nevery mutation caught' : '\nSOME MUTATION SURVIVED');
