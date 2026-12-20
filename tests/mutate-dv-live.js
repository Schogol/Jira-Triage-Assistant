// mutate-dv-live.js - breaks, one at a time, what keeps the detail view's list live (v3.70.0): the list read again by
// itself (when, how deep, what drops it), the issue being read kept though it left, one issue read by itself after a
// change, the status on screen watched against its card, an issue whose status is being changed followed and a search
// that is behind asked again soon (v3.72.1), the kept card going with its reader, and the redraw that touches only what changed. Requires
// dv-check.js to go red. A crashed harness counts as red, and so does one that ends without its closing line (a check
// left waiting for an answer that never comes).
const fs = require('fs');
const { execSync } = require('child_process');
const { finished } = require('./finished');
const src = fs.readFileSync((process.env.JITA_SRC || require('path').join(__dirname, '..', 'JiTA.user.js')), 'utf8').replace(/\r\n/g, '\n');
const GUARD = "if (!D._mounted || D._refreshing || D._loading || D._drag || D._pages === 0 || D._error) { return Promise.resolve(false); }";
const MAXR = "maxResults: Math.min(D.LIVE_PAGE, want - fresh.length) };";
const MORE = "if (token && fresh.length < want && asked < D.LIVE_ASKS) { return next(); }";
const END = "var end = function (v) { if (D._refreshing === run) { D._refreshing = null; } return v; };";
const TRUST = "if (t && now - t.at < D.LIVE_TRUST_MS) { fresh[i] = D._copyOf(t.it); }";
const GHOST = "if (act && oldIdx[act] != null && at[act] == null) {";
const POS = "for (i = oldIdx[act] - 1; i >= 0; i--) { if (at[old[i].key] != null) { pos = at[old[i].key] + 1; break; } }";
const LEFT = "if (gen !== D._gen || i == null || !d || d.count !== 0) { return false; }";
const SIG = "return JSON.stringify([it.summary, it.type, it.icon, it.who, it.avatar, it.status, !!it.done, !!it.gone, JiTA.dv._gmOf(it)]);";
const MARK = "if (marks.length < 40 && (marks.length || el.offsetTop + el.offsetHeight > box.scrollTop)) { marks.push([k, el.offsetTop - box.scrollTop]); }";
const SAME = "if (!el || el._jdvSig !== D._sig(it)) { el = D._card(it); }";
const TOUCHED = "if (gen !== D._gen || D._touchSeq[key] !== seq || i == null || !d || d.key !== key) { return false; }";
const MINE = "var mine = [].concat(key).filter(function (k, i, all) { return D._index[k] != null && all.indexOf(k) === i; });";
const LOOK = "if (!st || i == null || key !== D._locKey()) { return; }";
const AGREE = "if (!card || card.toLowerCase() === st.toLowerCase() || D._openTold[key] === st) { return; }";
const SINCE = "var since = (was && was.key === key && was.status === st) ? was.at : Date.now(),";
const VIS = "if (!D._mounted || !D._seen() || Date.now() - D._readAt < D.LIVE_BACK_MS) { return; }";
const BEHIND = "if (t && now - t.at < D.LIVE_TRUST_MS && D._sig(fresh[i]) !== D._sig(t.it)) { behind = true; }";
const F_STIR = "if (D._stirred === key) { D._stirred = null; }   // followed now";
const F_GUARD = "if (!D._mounted || D._index[key] == null || D._following[key]) { return false; }";
const F_OUT = "if (gen !== D._gen || !D._mounted || i == null) { end(); return; }";
const F_NEW = "if (D._issues[i].status !== was) { end(); D._liveArm(D.LIVE_AFTER_MS); return; }";
const STIR = "if (D._mounted && key && key === D._locKey() && D._index[key] != null) { D._stirred = key; }";
const CLICK = "if (t && t.closest && t.closest(SELECTORS.STATUS_FIELD_WRAP)) { JiTA.dv._stir(JiTA.dv._crumbKey()); }";
const DROP = "D._issues = D._issues.filter(function (it) { return !it.kept || it.key === act; });";
const DROPPED = "if (D._issues.length === n) { return false; }\n        D._reindex();\n        D._patchList();\n        return true;";
const MOVED = "var D = JiTA.dv, stirred = D._stirred;\n        D._stirred = null;\n        D._dropKept();";
const DIFFERS = "var differs = !!(st && card && st.toLowerCase() !== card.toLowerCase() && D._openTold[prev] !== st);";
const LEFTIT = "if (stirred === prev || differs) { D._follow(prev); }";
const muts = [
    // when
    ['a timer set again leaves the one before running', "clearTimeout(D._liveTimer);\n        D._liveTimer = setTimeout(D._liveTick, ms);", "D._liveTimer = setTimeout(D._liveTick, ms);"],
    ['stopping leaves the timer running', "clearTimeout(D._liveTimer);\n        D._liveTimer = null;\n    },\n    // Whether anyone is looking", "D._liveTimer = null;\n    },\n    // Whether anyone is looking"],
    ['stopping keeps the timer id', "clearTimeout(D._liveTimer);\n        D._liveTimer = null;\n    },\n    // Whether anyone is looking", "clearTimeout(D._liveTimer);\n    },\n    // Whether anyone is looking"],
    ['a hidden tab counts as looked at', "return document.visibilityState !== 'hidden' && !JiTA.dv._collapsed(); },", "return !JiTA.dv._collapsed(); },"],
    ['a list folded away counts as looked at', "return document.visibilityState !== 'hidden' && !JiTA.dv._collapsed(); },", "return document.visibilityState !== 'hidden'; },"],
    ['a tick sets no next one', "D._liveArm(D.LIVE_MS);\n        if (!D._seen()) { return; }\n        D._watchOpen();", "if (!D._seen()) { return; }\n        D._watchOpen();"],
    ['a hidden tab stops ticking for good', "D._liveArm(D.LIVE_MS);\n        if (!D._seen()) { return; }\n        D._watchOpen();", "if (!D._seen()) { return; }\n        D._liveArm(D.LIVE_MS);\n        D._watchOpen();"],
    ['a tick goes on for a list that is gone', "D._liveTimer = null;\n        if (!D._mounted) { return; }\n        D._liveArm(D.LIVE_MS);", "D._liveTimer = null;\n        D._liveArm(D.LIVE_MS);"],
    ['a tick reads nothing', "D._watchOpen();\n        D._refresh();\n    },", "D._watchOpen();\n    },"],
    ['a tick does not look at the page', "D._watchOpen();\n        D._refresh();\n    },", "D._refresh();\n    },"],
    ['back on the tab: read however short the look away', VIS, "if (!D._mounted || !D._seen()) { return; }"],
    ['becoming hidden reads the list', VIS, "if (!D._mounted || Date.now() - D._readAt < D.LIVE_BACK_MS) { return; }"],
    ['back on a tab whose list is gone: the timer is set', VIS, "if (!D._seen() || Date.now() - D._readAt < D.LIVE_BACK_MS) { return; }"],
    ['a read on coming back leaves the old clock running', "D._liveArm(D.LIVE_MS);\n        D._refresh();\n    },\n    _copyOf", "D._refresh();\n    },\n    _copyOf"],
    ['back on the tab: nothing is read', "D._liveArm(D.LIVE_MS);\n        D._refresh();\n    },\n    _copyOf", "D._liveArm(D.LIVE_MS);\n    },\n    _copyOf"],
    ['a copy is the thing itself', "for (var k in it) { if (Object.prototype.hasOwnProperty.call(it, k)) { o[k] = it[k]; } }\n        return o;", "return it;"],
    ['the visibility of the tab is not listened for', "document.addEventListener('visibilitychange', function () { try { D._onVisible(); } catch (e) { /* ignore */ } });", "/* mutated */"],
    ['opening the list again reads nothing', "if (!s.collapsed) { D._syncActive(true); D._onVisible(); }", "if (!s.collapsed) { D._syncActive(true); }"],
    ['leaving leaves the timer running', "D._liveStop();\n        D._refreshing = null;\n        clearTimeout(D._openTimer);", "D._refreshing = null;\n        clearTimeout(D._openTimer);"],
    ['leaving keeps the refresh under way', "D._liveStop();\n        D._refreshing = null;\n        clearTimeout(D._openTimer);", "D._liveStop();\n        clearTimeout(D._openTimer);"],
    ['leaving keeps the wait on the status', "clearTimeout(D._openTimer); D._openTimer = null; D._openSeen = null;\n        D._stirred = null;\n    },", "D._stirred = null;\n    },"],
    ['a list still in memory is never read again', "D._liveArm(Math.max(0, D.LIVE_MS - (Date.now() - D._readAt)));", "/* mutated */"],
    ['a list still in memory waits a full minute more', "D._liveArm(Math.max(0, D.LIVE_MS - (Date.now() - D._readAt)));", "D._liveArm(D.LIVE_MS);"],
    ['a list long in memory is due in the past', "D._liveArm(Math.max(0, D.LIVE_MS - (Date.now() - D._readAt)));", "D._liveArm(D.LIVE_MS - (Date.now() - D._readAt));"],
    ['a list just loaded is never read again', "D._run(false);\n        }\n        D._liveArm(D.LIVE_MS);\n    },", "D._run(false);\n        }\n    },"],
    ['a run does not count as a read', "D._runJql = s.jql; D._runAt = D._readAt = Date.now();", "D._runJql = s.jql; D._runAt = Date.now();"],
    // reading the list again
    ['read while the list is not on the page', GUARD, "if (D._refreshing || D._loading || D._drag || D._pages === 0 || D._error) { return Promise.resolve(false); }"],
    ['two refreshes at once', GUARD, "if (!D._mounted || D._loading || D._drag || D._pages === 0 || D._error) { return Promise.resolve(false); }"],
    ['read while a page loads', GUARD, "if (!D._mounted || D._refreshing || D._drag || D._pages === 0 || D._error) { return Promise.resolve(false); }"],
    ['read while the width is dragged', GUARD, "if (!D._mounted || D._refreshing || D._loading || D._pages === 0 || D._error) { return Promise.resolve(false); }"],
    ['read before page one answered', GUARD, "if (!D._mounted || D._refreshing || D._loading || D._drag || D._error) { return Promise.resolve(false); }"],
    ['read for a query Jira refused', GUARD, "if (!D._mounted || D._refreshing || D._loading || D._drag || D._pages === 0) { return Promise.resolve(false); }"],
    ['no limit to the depth read again', "if (want > D.LIVE_MAX) { return Promise.resolve(false); }", "/* mutated */"],
    ['LIVE_MAX itself is too deep', "if (want > D.LIVE_MAX) { return Promise.resolve(false); }", "if (want >= D.LIVE_MAX) { return Promise.resolve(false); }"],
    ['the kept issue counts for the depth', "{ if (!D._issues[i].kept) { want++; } }   // not the one only kept for its reader", "{ want++; }"],
    ['an empty list is not asked about', "want = Math.max(want, D.PAGE_SIZE);", "/* mutated */"],
    ['always a full page of LIVE_PAGE', MAXR, "maxResults: D.LIVE_PAGE };"],
    ['pages larger than LIVE_PAGE', MAXR, "maxResults: want - fresh.length };"],
    ['more is asked for than is missing', MAXR, "maxResults: Math.min(D.LIVE_PAGE, want) };"],
    ['the token is not sent on', "if (token) { body.nextPageToken = token; }\n            asked++;", "asked++;"],
    ['the requests are not counted', "if (token) { body.nextPageToken = token; }\n            asked++;", "if (token) { body.nextPageToken = token; }"],
    ['the answer to a dropped refresh is swapped in', "if (D._refreshing !== run) { return false; }   // dropped meanwhile", "/* mutated */   // dropped meanwhile"],
    ['a new query does not drop the refresh', "D._refreshing = null;   // a refresh of the list before is dropped: its answers belong to an older query", "/* mutated */"],
    ['an issue on two pages is listed twice', "if (it.key && !seen[it.key]) { seen[it.key] = true; fresh.push(it); }", "if (it.key) { fresh.push(it); }"],
    ['the token of the answer is dropped', "token = (d && d.nextPageToken) || null;\n                " + MORE, "token = null;\n                " + MORE],
    ['one page is all that is read', MORE, "/* mutated */"],
    ['small pages are asked for without end', MORE, "if (token && fresh.length < want) { return next(); }"],
    ['read on though all of it is there', MORE, "if (token && asked < D.LIVE_ASKS) { return next(); }"],
    ['the list is not swapped in', "D._merge(fresh, token);\n                D._count(gen);", "D._count(gen);"],
    ['the count is not asked again', "D._merge(fresh, token);\n                D._count(gen);", "D._merge(fresh, token);"],
    ['a refresh never ends', END, "var end = function (v) { return v; };"],
    ['a dropped refresh ends the one that followed', END, "var end = function (v) { D._refreshing = null; return v; };"],
    ['a refresh is not marked as under way', "D._refreshing = run;\n        run.p = next()", "run.p = next()"],
    ['Jira not answering is not survived', "run.p = next().then(end, function () { return end(false); });", "run.p = next().then(end);"],
    ['the next page does not wait for the refresh', "if (D._refreshing) { return D._refreshing.p.then(function () { return D._page(gen); }); }", "/* mutated */"],
    // the list as read becomes the list on screen
    ['a search that lags turns a just-read issue back', TRUST, "/* mutated */"],
    ['a single read is trusted for ever', TRUST, "if (t) { fresh[i] = D._copyOf(t.it); }"],
    ['the list shares the record of the single read', TRUST, "if (t && now - t.at < D.LIVE_TRUST_MS) { fresh[i] = t.it; }"],
    ['single reads are never forgotten', "Object.keys(D._touched).forEach(function (k) { if (now - D._touched[k].at >= D.LIVE_TRUST_MS) { delete D._touched[k]; } });", "/* mutated */"],
    ['an open issue never listed is added', GHOST, "if (act && at[act] == null) {"],
    ['an open issue still listed is listed twice', GHOST, "if (act && oldIdx[act] != null) {"],
    ['the issue being read goes with the others', GHOST, "if (false) {"],
    ['the kept issue is read again at every refresh', "isNew = !ghost.gone;", "isNew = true;"],
    ['the kept issue is never read by itself', "isNew = !ghost.gone;", "isNew = false;"],
    ['the kept issue is not marked as kept', "ghost.kept = true;\n            if (!token) { ghost.gone = true; }", "if (!token) { ghost.gone = true; }"],
    ['called gone though the list goes on', "ghost.kept = true;\n            if (!token) { ghost.gone = true; }", "ghost.kept = true;\n            ghost.gone = true;"],
    ['never called gone at once', "ghost.kept = true;\n            if (!token) { ghost.gone = true; }", "ghost.kept = true;"],
    ['the kept issue stands before its neighbour', POS, "for (i = oldIdx[act] - 1; i >= 0; i--) { if (at[old[i].key] != null) { pos = at[old[i].key]; break; } }"],
    ['the kept issue always stands first', POS, "/* mutated */"],
    ['the kept issue always stands last', "fresh.splice(pos, 0, ghost);", "fresh.push(ghost);"],
    ['the index keeps the old order', "D._issues = fresh;\n        D._reindex();\n        D._token = token; D._more = !!token;", "D._issues = fresh;\n        D._token = token; D._more = !!token;"],
    ['the old token is kept', "D._reindex();\n        D._token = token; D._more = !!token;", "D._reindex();\n        D._more = !!token;"],
    ['"more below" is not brought up to date', "D._reindex();\n        D._token = token; D._more = !!token;", "D._reindex();\n        D._token = token;"],
    ['the time of the read is not kept', "D._readAt = now;\n        D._patchList();", "D._patchList();"],
    ['the list on screen is not redrawn', "D._readAt = now;\n        D._patchList();\n        D._renderFoot();\n        D._saveCache();", "D._readAt = now;\n        D._renderFoot();\n        D._saveCache();"],
    ['the footer is not redrawn', "D._readAt = now;\n        D._patchList();\n        D._renderFoot();\n        D._saveCache();", "D._readAt = now;\n        D._patchList();\n        D._saveCache();"],
    ['the cache does not follow', "D._readAt = now;\n        D._patchList();\n        D._renderFoot();\n        D._saveCache();", "D._readAt = now;\n        D._patchList();\n        D._renderFoot();"],
    ['Jira is never asked whether the query holds it', "if (isNew) { D._left(act, !!token); }", "if (isNew) { D._left(act, false); }"],
    ['Jira is asked though the whole list was read', "if (isNew) { D._left(act, !!token); }", "if (isNew) { D._left(act, true); }"],
    ['the kept issue is not read by itself', "D._touch(key);\n        if (!ask) { return Promise.resolve(true); }", "if (!ask) { return Promise.resolve(true); }"],
    ['asked without the brackets around the query', "{ jql: '(' + where + ') AND key = ' + D._q(key) }).then(function (d) {\n            var i = D._index[key];", "{ jql: where + ' AND key = ' + D._q(key) }).then(function (d) {\n            var i = D._index[key];"],
    ['an answer about the query before marks it', LEFT, "if (i == null || !d || d.count !== 0) { return false; }"],
    ['an answer about an issue no longer listed is not survived', LEFT, "if (gen !== D._gen || !d || d.count !== 0) { return false; }"],
    ['an answer without a count marks it', LEFT, "if (gen !== D._gen || i == null || !d || d.count) { return false; }"],
    ['an issue the query still holds is called gone', LEFT, "if (gen !== D._gen || i == null || !d) { return false; }"],
    ['an issue the query no longer holds is not marked', "D._issues[i].gone = true;\n            D._patchList();\n            return true;", "D._patchList();\n            return true;"],
    ['...nor its card redrawn', "D._issues[i].gone = true;\n            D._patchList();\n            return true;", "D._issues[i].gone = true;\n            return true;"],
    ['a question Jira cannot answer is not survived', "return true;\n        }, function () { return false; });   // a key the query cannot be asked about: left as it is", "return true;\n        });"],
    ['the cache keeps the kept issue', "var keep = D._issues.filter(function (it) { return !it.kept; }).slice(0, D.CACHE_ISSUES);", "var keep = D._issues.slice(0, D.CACHE_ISSUES);"],
    ['a list of only the kept issue stores an empty cache', "if (!keep.length) { return; }\n        gmSet(D.CACHE_KEY,", "gmSet(D.CACHE_KEY,"],
    ['the footer counts the kept issue', "{ if (!D._issues[i].kept) { n++; } }   // not the one the search no longer lists", "{ n++; }"],
    // drawing
    ['a changed title looks the same', SIG, "return JSON.stringify([it.type, it.icon, it.who, it.avatar, it.status, !!it.done, !!it.gone, JiTA.dv._gmOf(it)]);"],
    ['a changed type looks the same', SIG, "return JSON.stringify([it.summary, it.icon, it.who, it.avatar, it.status, !!it.done, !!it.gone, JiTA.dv._gmOf(it)]);"],
    ['a changed type icon looks the same', SIG, "return JSON.stringify([it.summary, it.type, it.who, it.avatar, it.status, !!it.done, !!it.gone, JiTA.dv._gmOf(it)]);"],
    ['a changed assignee looks the same', SIG, "return JSON.stringify([it.summary, it.type, it.icon, it.avatar, it.status, !!it.done, !!it.gone, JiTA.dv._gmOf(it)]);"],
    ['a changed picture looks the same', SIG, "return JSON.stringify([it.summary, it.type, it.icon, it.who, it.status, !!it.done, !!it.gone, JiTA.dv._gmOf(it)]);"],
    ['a changed status looks the same', SIG, "return JSON.stringify([it.summary, it.type, it.icon, it.who, it.avatar, !!it.done, !!it.gone, JiTA.dv._gmOf(it)]);"],
    ['closed looks the same as open', SIG, "return JSON.stringify([it.summary, it.type, it.icon, it.who, it.avatar, it.status, !!it.gone, JiTA.dv._gmOf(it)]);"],
    ['gone looks the same as listed', SIG, "return JSON.stringify([it.summary, it.type, it.icon, it.who, it.avatar, it.status, !!it.done, JiTA.dv._gmOf(it)]);"],
    ['a missing mark differs from none', SIG, "return JSON.stringify([it.summary, it.type, it.icon, it.who, it.avatar, it.status, it.done, it.gone, JiTA.dv._gmOf(it)]);"],
    ['the key alone tells cards apart', SIG, "return JSON.stringify([it.key]);"],
    ['an emptied list keeps its cards', "if (!box) { return; }\n        if (!D._issues.length) { D._renderList(); return; }", "if (!box) { return; }"],
    ['the cards there are not known again', "if (!k) { continue; }\n            have[k] = el;", "if (!k) { continue; }"],
    ['a card half scrolled off is not the first on screen', MARK, "if (marks.length < 40 && (marks.length || el.offsetTop > box.scrollTop)) { marks.push([k, el.offsetTop - box.scrollTop]); }"],
    ['where a card stood is taken from the list\'s top', MARK, "if (marks.length < 40 && (marks.length || el.offsetTop + el.offsetHeight > box.scrollTop)) { marks.push([k, el.offsetTop]); }"],
    ['only the first card on screen is remembered', MARK, "if (!marks.length && el.offsetTop + el.offsetHeight > box.scrollTop) { marks.push([k, el.offsetTop - box.scrollTop]); }"],
    ['a changed issue keeps its old card', SAME, "if (!el) { el = D._card(it); }"],
    ['every card is made anew', SAME, "el = D._card(it);"],
    ['every card is put in again', "if (box.children[i] !== el) { box.insertBefore(el, box.children[i] || null); }", "box.insertBefore(el, box.children[i] || null);"],
    ['cards are not put in their place', "if (box.children[i] !== el) { box.insertBefore(el, box.children[i] || null); }", "if (!el.parentNode && box.children[i] !== el) { box.insertBefore(el, null); }"],
    ['gone cards stay', "while (box.children.length > D._issues.length) { box.removeChild(box.children[box.children.length - 1]); }", "/* mutated */"],
    ['a card that is gone is asked for its place', "if (D._index[marks[i][0]] == null) { continue; }", "/* mutated */"],
    ['the place is kept by the last card, not the first', "if (Math.abs(box.scrollTop - top) > 0.5) { box.scrollTop = top; }\n            break;", "if (Math.abs(box.scrollTop - top) > 0.5) { box.scrollTop = top; }"],
    ['the scroll position is written though it is right', "if (Math.abs(box.scrollTop - top) > 0.5) { box.scrollTop = top; }", "box.scrollTop = top;"],
    ['the scroll position is not kept', "if (Math.abs(box.scrollTop - top) > 0.5) { box.scrollTop = top; }", "/* mutated */"],
    ['the place is kept the wrong way round', "].offsetTop - marks[i][1];", "].offsetTop + marks[i][1];"],
    ['the open issue loses its mark', "            break;\n        }\n        D._syncActive(false);\n    },", "            break;\n        }\n    },"],
    ['the card of a kept issue is not marked', "+ (it.gone ? ' gone' : '');", ";"],
    ['a card does not carry what it shows', "a._jdvSig = D._sig(it);", "/* mutated */"],
    ['the kept card does not say why', "if (it.gone) { a.title = 'No longer in this list'; }", "/* mutated */"],
    ['every card says it is gone', "if (it.gone) { a.title = 'No longer in this list'; }", "a.title = 'No longer in this list';"],
    ['the kept card is not dimmed', "'a.jdv-card.gone { opacity: .55; }' +", "'a.jdv-card.gone { }' +"],
    // one issue read by itself
    ['an issue is read while the list is not up', "if (!D._mounted || D._index[key] == null) { return Promise.resolve(false); }\n        var seq", "if (D._index[key] == null) { return Promise.resolve(false); }\n        var seq"],
    ['an issue the list does not hold is read', "if (!D._mounted || D._index[key] == null) { return Promise.resolve(false); }\n        var seq", "if (!D._mounted) { return Promise.resolve(false); }\n        var seq"],
    ['the issue is read with every field', "'?fields=' + D.FIELDS.join(',')).then(", "'').then("],
    ['an answer for the query before is taken', TOUCHED, "if (D._touchSeq[key] !== seq || i == null || !d || d.key !== key) { return false; }"],
    ['an older read coming late wins', TOUCHED, "if (gen !== D._gen || i == null || !d || d.key !== key) { return false; }"],
    ['an issue that left meanwhile is not survived', TOUCHED, "if (gen !== D._gen || D._touchSeq[key] !== seq || !d || d.key !== key) { return false; }"],
    ['an empty answer is not survived', TOUCHED, "if (gen !== D._gen || D._touchSeq[key] !== seq || i == null || d.key !== key) { return false; }"],
    ['an answer under another key is taken for it', TOUCHED, "if (gen !== D._gen || D._touchSeq[key] !== seq || i == null || !d) { return false; }"],
    ['the single read is not remembered', "D._touched[key] = { it: it, at: Date.now() };", "/* mutated */"],
    ['the list and the record share one object', "var it = D._map(d), mine = D._copyOf(it);", "var it = D._map(d), mine = it;"],
    ['a read loses "kept"', "if (D._issues[i].kept) { mine.kept = true; }", "/* mutated */"],
    ['a read loses "gone"', "if (D._issues[i].gone) { mine.gone = true; }", "/* mutated */"],
    ['a read calls every kept issue gone', "if (D._issues[i].gone) { mine.gone = true; }", "if (D._issues[i].kept) { mine.gone = true; }"],
    ['the card is not put in the list', "D._issues[i] = mine;\n            D._patchList();\n            D._saveCache();", "D._patchList();\n            D._saveCache();"],
    ['the card is not redrawn', "D._issues[i] = mine;\n            D._patchList();\n            D._saveCache();", "D._issues[i] = mine;\n            D._saveCache();"],
    ['the cache does not hear of it', "D._issues[i] = mine;\n            D._patchList();\n            D._saveCache();", "D._issues[i] = mine;\n            D._patchList();"],
    ['an issue that cannot be read is not survived', "return true;\n        }, function () { return false; });\n    },\n\n    // An issue was changed", "return true;\n        });\n    },\n\n    // An issue was changed"],
    // told of a change
    ['a change is acted on while the list is not up', "if (!D._mounted) { return Promise.resolve(false); }\n            " + MINE, MINE],
    ['issues the list does not hold count', MINE, "var mine = [].concat(key).filter(function (k, i, all) { return all.indexOf(k) === i; });"],
    ['an issue named twice is read twice', MINE, "var mine = [].concat(key).filter(function (k) { return D._index[k] != null; });"],
    ['nothing changed still sets the clock', "if (!mine.length) { return Promise.resolve(false); }", "/* mutated */"],
    ['a hidden tab reads the issue', "if (!D._seen()) { D._readAt = 0; return Promise.resolve(false); }", "/* mutated */"],
    ['a hidden tab does not count its list as old', "if (!D._seen()) { D._readAt = 0; return Promise.resolve(false); }", "if (!D._seen()) { return Promise.resolve(false); }"],
    ['the list is not read again after a change', "D._liveArm(D.LIVE_AFTER_MS);\n            if (mine.length > D.LIVE_SINGLE)", "if (mine.length > D.LIVE_SINGLE)"],
    ['the list is read a full minute after a change', "D._liveArm(D.LIVE_AFTER_MS);\n            if (mine.length > D.LIVE_SINGLE)", "D._liveArm(D.LIVE_MS);\n            if (mine.length > D.LIVE_SINGLE)"],
    ['any number of issues is read one by one', "if (mine.length > D.LIVE_SINGLE) { return Promise.resolve(false); }", "/* mutated */"],
    ['LIVE_SINGLE issues are already too many', "if (mine.length > D.LIVE_SINGLE) { return Promise.resolve(false); }", "if (mine.length >= D.LIVE_SINGLE) { return Promise.resolve(false); }"],
    ['only the first read tells', "return r.indexOf(true) >= 0; });", "return r[0] === true; });"],
    ['a failure inside reaches the action', "} catch (e) { return Promise.resolve(false); }\n    },\n\n    // An issue whose status", "} catch (e) { throw e; }\n    },\n\n    // An issue whose status"],
    ['an action that re-reads the issue does not tell the list', "try { JiTA.dv.changed(jitaCurrentKey()); } catch (e2) { /* the detail view's list is not up */ }", "/* mutated */"],
    ['...or fails with it', "try { JiTA.dv.changed(jitaCurrentKey()); } catch (e2) { /* the detail view's list is not up */ }", "JiTA.dv.changed(jitaCurrentKey());"],
    ['reports leaving the open set are not told to the list', "try { JiTA.dv.changed(keys); } catch (e) { /* the list is not up */ }", "/* mutated */"],
    // the status on screen against the card
    ['the wait is kept when there is nothing to wait for', "var D = JiTA.dv, was = D._openSeen;\n        D._openSeen = null;\n        clearTimeout(D._openTimer); D._openTimer = null;", "var D = JiTA.dv, was = D._openSeen;\n        clearTimeout(D._openTimer); D._openTimer = null;"],
    ['every look adds a timer', "D._openSeen = null;\n        clearTimeout(D._openTimer); D._openTimer = null;\n        if (!D._seen()) { return; }", "D._openSeen = null;\n        if (!D._seen()) { return; }"],
    ['the page is watched in a hidden tab', "D._openTimer = null;\n        if (!D._seen()) { return; }\n        var key = D._crumbKey()", "D._openTimer = null;\n        var key = D._crumbKey()"],
    ['a page with no status counts as changed', LOOK, "if (i == null || key !== D._locKey()) { return; }"],
    ['an issue the list does not hold is not survived', LOOK, "if (!st || key !== D._locKey()) { return; }"],
    ['the page is believed mid-switch', LOOK, "if (!st || i == null) { return; }"],
    ['a card without a status counts as changed', AGREE, "if (card.toLowerCase() === st.toLowerCase() || D._openTold[key] === st) { return; }"],
    ['the case of the status matters', AGREE, "if (!card || card === st || D._openTold[key] === st) { return; }"],
    ['the page agreeing with the card still counts', AGREE, "if (!card || D._openTold[key] === st) { return; }"],
    ['the same status is acted on at every look', AGREE, "if (!card || card.toLowerCase() === st.toLowerCase()) { return; }"],
    ['a status that changed again is not waited for afresh', SINCE, "var since = (was && was.key === key) ? was.at : Date.now(),"],
    ['another issue is not waited for afresh', SINCE, "var since = (was && was.status === st) ? was.at : Date.now(),"],
    ['every look starts the wait anew', SINCE, "var since = Date.now(),"],
    ['believed at first sight', "left = D.LIVE_SURE_MS - (Date.now() - since);", "left = 0;"],
    ['never believed', "if (left <= 0) { D._openTold[key] = st; D._follow(key); return; }", "/* mutated */"],
    ['what was acted on is not remembered', "if (left <= 0) { D._openTold[key] = st; D._follow(key); return; }", "if (left <= 0) { D._follow(key); return; }"],
    ['the card is not read when the status is believed', "if (left <= 0) { D._openTold[key] = st; D._follow(key); return; }", "if (left <= 0) { D._openTold[key] = st; return; }"],
    ['nothing looks again after the wait', "D._openTimer = setTimeout(D._watchOpen, Math.max(50, left));", "/* mutated */"],
    ['the wait is not remembered', "D._openSeen = { key: key, status: st, at: since };", "/* mutated */"],
    ['the page is not looked at when it changes', "D._markSidebar();\n        D._watchOpen();\n    },", "D._markSidebar();\n    },"],
    // a search that is behind (v3.72.1)
    ['a search that is behind is not noticed', BEHIND, "/* mutated */"],
    ['a search counts as behind for ever', BEHIND, "if (t && D._sig(fresh[i]) !== D._sig(t.it)) { behind = true; }"],
    ['a search that agrees still counts as behind', BEHIND, "if (t && now - t.at < D.LIVE_TRUST_MS) { behind = true; }"],
    ['a search that is behind is not asked again soon', "if (behind) { D._liveArm(D.LIVE_LAG_MS); }", "/* mutated */"],
    ['a search that is behind is asked again a minute later', "if (behind) { D._liveArm(D.LIVE_LAG_MS); }", "if (behind) { D._liveArm(D.LIVE_MS); }"],
    ['the list is hurried at every read', "if (behind) { D._liveArm(D.LIVE_LAG_MS); }", "D._liveArm(D.LIVE_LAG_MS);"],
    ['leaving the issue view remembers whose status menu was used', "D._openSeen = null;\n        D._stirred = null;\n    },", "D._openSeen = null;\n    },"],
    // an issue whose status is being changed is followed
    ['a followed issue is followed once more when left', F_STIR, "/* mutated */   // followed now"],
    ['following one issue forgets another\'s status menu', F_STIR, "D._stirred = null;   // followed now"],
    ['followed while the list is not up', F_GUARD, "if (D._index[key] == null || D._following[key]) { return false; }"],
    ['an issue the list does not hold is followed', F_GUARD, "if (!D._mounted || D._following[key]) { return false; }"],
    ['two follows of one issue at once', F_GUARD, "if (!D._mounted || D._index[key] == null) { return false; }"],
    ['a hidden tab follows', "if (!D._seen()) { D._readAt = 0; return false; }", "/* mutated */"],
    ['a hidden tab that followed nothing does not count its list as old', "if (!D._seen()) { D._readAt = 0; return false; }", "if (!D._seen()) { return false; }"],
    ['a follow never ends', "var end = function () { delete D._following[key]; };", "var end = function () {};"],
    ['a follow goes on after a new query', F_OUT, "if (!D._mounted || i == null) { end(); return; }"],
    ['a follow goes on for a list that is gone', F_OUT, "if (gen !== D._gen || i == null) { end(); return; }"],
    ['an issue that left the list is not survived', F_OUT, "if (gen !== D._gen || !D._mounted) { end(); return; }"],
    ['the new status does not end the follow', F_NEW, "/* mutated */"],
    ['the first read ends the follow whatever it brings', F_NEW, "if (true) { end(); D._liveArm(D.LIVE_AFTER_MS); return; }"],
    ['the list is not read again once the status is new', F_NEW, "if (D._issues[i].status !== was) { end(); return; }"],
    ['the list is read a full minute after the new status', F_NEW, "if (D._issues[i].status !== was) { end(); D._liveArm(D.LIVE_MS); return; }"],
    ['the new status leaves the follow marked as under way', F_NEW, "if (D._issues[i].status !== was) { D._liveArm(D.LIVE_AFTER_MS); return; }"],
    ['a status that never changes is read for ever', "if (n >= D.LIVE_FOLLOW.length) { end(); return; }", "/* mutated */"],
    ['the last wait is not used', "if (n >= D.LIVE_FOLLOW.length) { end(); return; }", "if (n >= D.LIVE_FOLLOW.length - 1) { end(); return; }"],
    ['a follow given up stays marked as under way', "if (n >= D.LIVE_FOLLOW.length) { end(); return; }", "if (n >= D.LIVE_FOLLOW.length) { return; }"],
    ['every wait is the first', "setTimeout(read, D.LIVE_FOLLOW[n++]);", "setTimeout(read, D.LIVE_FOLLOW[0]); n++;"],
    ['the issue is not read a second time', "setTimeout(read, D.LIVE_FOLLOW[n++]);", "n++;"],
    ['a follow is not marked as under way', "D._following[key] = true;\n        read();", "read();"],
    ['a follow reads nothing', "D._following[key] = true;\n        read();", "D._following[key] = true;"],
    // the status menu of the issue on screen
    ['the status menu counts while the list is not up', STIR, "if (key && key === D._locKey() && D._index[key] != null) { D._stirred = key; }"],
    ['the status menu counts for a key the address does not name', STIR, "if (D._mounted && key && D._index[key] != null) { D._stirred = key; }"],
    ['the status menu counts for an issue the list does not hold', STIR, "if (D._mounted && key && key === D._locKey()) { D._stirred = key; }"],
    ['the status menu used is not remembered', STIR, "/* mutated */"],
    ['any click counts as the status menu', CLICK, "if (t) { JiTA.dv._stir(JiTA.dv._crumbKey()); }"],
    ['a click in the status field is nothing', CLICK, "/* mutated */"],
    ['another part of the page is taken for the status field', CLICK, "if (t && t.closest && t.closest(SELECTORS.VC_DETAILS_GROUP)) { JiTA.dv._stir(JiTA.dv._crumbKey()); }"],
    ['a click that cannot be read is not survived', "} catch (err) { /* nothing to follow */ }", "} catch (err) { throw err; }"],
    ['clicks are not listened for', "document.addEventListener('click', D._onStatusClick, true);", "/* mutated */"],
    ['clicks are heard only after Jira took them', "document.addEventListener('click', D._onStatusClick, true);", "document.addEventListener('click', D._onStatusClick, false);"],
    // going on to another issue
    ['the kept card goes while it is read', DROP, "D._issues = D._issues.filter(function (it) { return !it.kept; });"],
    ['the kept card never goes', DROP, "/* mutated */"],
    ['the list is drawn again though no card went', DROPPED, "D._reindex();\n        D._patchList();\n        return true;"],
    ['the index keeps the card that went', DROPPED, "if (D._issues.length === n) { return false; }\n        D._patchList();\n        return true;"],
    ['the card that went stays on screen', DROPPED, "if (D._issues.length === n) { return false; }\n        D._reindex();\n        return true;"],
    ['the status menu used on an issue is never forgotten', MOVED, "var D = JiTA.dv, stirred = D._stirred;\n        D._dropKept();"],
    ['going on leaves the kept card', MOVED, "var D = JiTA.dv, stirred = D._stirred;\n        D._stirred = null;"],
    ['an issue left that the list does not hold is not survived', "if (!prev || D._index[prev] == null) { return; }\n        var card", "if (!prev) { return; }\n        var card"],
    ['the status of whatever is on screen is taken for the issue left', "st = (D._crumbKey() === prev) ? jitaStatusText() : '';", "st = jitaStatusText();"],
    ['leaving: a page with no status counts as another status', DIFFERS, "var differs = !!(card && st.toLowerCase() !== card.toLowerCase() && D._openTold[prev] !== st);"],
    ['leaving: a card without a status counts as another status', DIFFERS, "var differs = !!(st && st.toLowerCase() !== card.toLowerCase() && D._openTold[prev] !== st);"],
    ['leaving: the case of the status matters', DIFFERS, "var differs = !!(st && card && st !== card && D._openTold[prev] !== st);"],
    ['leaving: a status acted on already is acted on again', DIFFERS, "var differs = !!(st && card && st.toLowerCase() !== card.toLowerCase());"],
    ['leaving: the page never counts', DIFFERS, "var differs = false;"],
    ['leaving: what was acted on is not remembered', "if (differs) { D._openTold[prev] = st; }", "/* mutated */"],
    ['leaving: the status menu used does not count', LEFTIT, "if (differs) { D._follow(prev); }"],
    ['leaving: the page does not count', LEFTIT, "if (stirred === prev) { D._follow(prev); }"],
    ['leaving: the status menu used on any issue counts for the one left', LEFTIT, "if (stirred || differs) { D._follow(prev); }"],
    ['the issue left is never followed', LEFTIT, "/* mutated */"],
    ['a click on another card is not a move', "if (prev !== key) { D._moved(prev); }", "/* mutated */"],
    ['the issue being read clicked again is a move', "if (prev !== key) { D._moved(prev); }", "D._moved(prev);"],
    ['a click moves before the new issue is the one read', "D._activeKey = key;\n        if (prev !== key) { D._moved(prev); }", "if (prev !== key) { D._moved(prev); }\n        D._activeKey = key;"],
    ['going on by a link is not a move', "if (prev !== loc) { D._moved(prev); }", "/* mutated */"],
    ['the address naming the issue being read is a move', "if (prev !== loc) { D._moved(prev); }", "D._moved(prev);"],
    ['a link moves before the new issue is the one read', "D._activeKey = loc;\n        if (prev !== loc) { D._moved(prev); }", "if (prev !== loc) { D._moved(prev); }\n        D._activeKey = loc;"]
];
let allRed = true;
muts.forEach(([name, a, b]) => {
    if (src.split(a).length !== 2) { console.log('ANCHOR ' + (src.split(a).length - 1) + 'x: ' + name); allRed = false; return; }
    fs.writeFileSync('mutdlv.js', src.replace(a, () => b));
    let out = '', crashed = false;
    try { out = execSync('node dv-check.js', { env: Object.assign({}, process.env, { JITA_SRC: 'mutdlv.js' }), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); }
    catch (e) { out = e.stdout || ''; }
    const fails = out.split('\n').filter((l) => /^  FAIL  /.test(l));
    if (!finished(out)) { crashed = true; }   // it stopped before its closing line: thrown out, or left waiting
    const red = crashed || fails.length > 0;
    if (!red) { allRed = false; }
    console.log((red ? 'RED   ' : 'GREEN ') + name + '  (' + fails.length + ' failing' + (crashed ? ', crashed' : '') + ')' + (fails[0] ? '  e.g.' + fails[0].replace(/^  FAIL /, '').slice(0, 100) : ''));
});
if (fs.existsSync('mutdlv.js')) { fs.unlinkSync('mutdlv.js'); }
console.log(allRed ? '\nevery mutation caught' : '\nSOME MUTATION SURVIVED');
