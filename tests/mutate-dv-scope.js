// mutate-dv-scope.js - breaks each guard of the Basic-mode scope (v3.33.0: Basic narrows a filter's query
// instead of replacing it) in turn and requires dv-check.js to go red. A crashed harness counts as red.
const fs = require('fs');
const { execSync } = require('child_process');
const src = fs.readFileSync((process.env.JITA_SRC || require('path').join(__dirname, '..', 'JiTA.user.js')), 'utf8').replace(/\r\n/g, '\n');
const muts = [
    ['a page of the list read asks for no GM tags', "if (first) { D._openFirst(gen); }\n            D._seek();\n            D._gmAsk();", "if (first) { D._openFirst(gen); }\n            D._seek();"],
    ['the GM tags are asked for before the page is there', "if (D._token) { body.nextPageToken = D._token; }\n        var p = D._post('/rest/api/3/search/jql', body).then(function (d) {", "if (D._token) { body.nextPageToken = D._token; }\n        D._gmAsk();\n        var p = D._post('/rest/api/3/search/jql', body).then(function (d) {"],
    ['the list read again asks for no GM tags', "D._saveCache();\n        D._gmAsk();\n        if (isNew) { D._left(act, !!token); }", "D._saveCache();\n        if (isNew) { D._left(act, !!token); }"],
    ['the list back from memory asks for no GM tags', "// back on an issue page in the same tab: the list is still in memory\n            D._gmAsk();", "// back on an issue page in the same tab: the list is still in memory"],
    ['a button clicked with the mouse keeps the focus, and the ring', "b.className = 'jdv-btn' + (cls ? ' ' + cls : '');\n        b.addEventListener('click', D._unfocus);", "b.className = 'jdv-btn' + (cls ? ' ' + cls : '');"],
    ['a button pressed by keyboard loses the focus', "if (ev.detail > 0) { ev.currentTarget.blur(); }", "ev.currentTarget.blur();"],
    ['the focus is never given up', "if (ev.detail > 0) { ev.currentTarget.blur(); }", "/* mutated */"],
    ['only a double click gives the focus up', "if (ev.detail > 0) { ev.currentTarget.blur(); }", "if (ev.detail > 1) { ev.currentTarget.blur(); }"],
    ['the page\'s ring around a focused button stays on', "'.jdv-btn:focus { outline: none; }' +", "'' +"],
    ['the keyboard\'s ring is gone too', "'.jdv-btn:focus-visible { outline: 2px solid var(--ds-border-focused, #388BFF); outline-offset: -2px; }' +", "'' +"],
    ['scope not bracketed', "return w ? '(' + sc + ') AND ' + w : sc;", "return w ? sc + ' AND ' + w : sc;"],
    ['scope ignored when narrowed', "return w ? '(' + sc + ') AND ' + w : sc;", "return w;"],
    ['search box drops the scope', "s.basic.text = t;\n        s.jql = D._join(D._scopedWhere(s)", "s.basic.text = t;\n        s.jql = D._join(D._buildWhere(s.basic)"],
    ['chips drop the scope', "var D = JiTA.dv, s = D._load();\n        s.jql = D._join(D._scopedWhere(s), D._splitOrder(s.jql).order || 'created DESC');\n        D._scopeOwner(s);\n        D._save();\n        D._renderBar();",
        "var D = JiTA.dv, s = D._load();\n        s.jql = D._join(D._buildWhere(s.basic), D._splitOrder(s.jql).order || 'created DESC');\n        D._scopeOwner(s);\n        D._save();\n        D._renderBar();"],
    ['narrowing unlights the filter', "s.filterName = s.scope ? s.scope.name : '';\n        s.filterId = s.scope ? s.scope.id : '';", "s.filterName = ''; s.filterId = '';"],
    ['no scope keeps a stale filter lit', "s.filterName = s.scope ? s.scope.name : '';\n        s.filterId = s.scope ? s.scope.id : '';", "if (s.scope) { s.filterName = s.scope.name; s.filterId = s.scope.id; }"],
    ['Basic always resets', "if (where !== D._scopedWhere(s)) {", "if (true) {"],
    ['stale filters kept on a new scope', "            if (where !== D._scopedWhere(s)) {\n                s.basic = D._emptyBasic();\n", "            if (where !== D._scopedWhere(s)) {\n"],
    ['empty query keeps a stale scope', "if (!where) { s.scope = null; }", "if (!where) { }"],
    ['typed-away narrowing not the filter again', "else if (s.scope && s.scope.where === where) { D._scopeOwner(s); }", "else if (false) { }"],
    ['new scope forgets the filter', "else { s.scope = { where: where, name: s.filterName || '', id: s.filterId || '' }; }", "else { s.scope = { where: where, name: '', id: '' }; }"],
    ['filter pick forces JQL', "if (!f || !f.jql) { return; }\n        s.jql = String(f.jql).trim();", "if (!f || !f.jql) { return; }\n        s.mode = 'jql';\n        s.jql = String(f.jql).trim();"],
    ['filter pick keeps the old search', "        s.basic = D._emptyBasic();\n        s.scope = where ? {", "        s.scope = where ? {"],
    ['filter pick sets no scope', "s.scope = where ? { where: where, name: s.filterName, id: s.filterId } : null;", "s.scope = null;"],
    ['x keeps the scope', "        D._load().scope = null;\n        D._applyBasic();", "        D._applyBasic();"],
    ['empty stored scope trusted', "typeof sc.where === 'string' && sc.where.trim()) ?", "typeof sc.where === 'string') ?"],
    // The filter button at the left of the bar (v3.69.0: the one filter picker, its name no longer the way to JQL).
    ['filter button never drawn', "bar.appendChild(scw);\n            var sw = D._el('div', 'jdv-search');", "var sw = D._el('div', 'jdv-search');"],
    ['no picker without a filter', "bar.appendChild(scw);\n            var sw = D._el('div', 'jdv-search');", "if (s.scope) { bar.appendChild(scw); }\n            var sw = D._el('div', 'jdv-search');"],
    ['the name switches to JQL again', "scb.onclick = function () { D._openSaved(scb); };", "scb.onclick = function () { D._setMode('jql'); };"],
    ['the list of filters hangs under nothing', "scb.onclick = function () { D._openSaved(scb); };", "scb.onclick = function () { D._openSaved(null); };"],
    ['an x with no filter', "if (s.scope) {   // the x: stop narrowing that query", "if (true) {   // the x: stop narrowing that query"],
    ['no x on a filter', "if (s.scope) {   // the x: stop narrowing that query", "if (false) {   // the x: stop narrowing that query"],
    ['the bare button looks like a filter', "var scw = D._el('span', 'jdv-scope' + (s.scope ? '' : ' solo'));", "var scw = D._el('span', 'jdv-scope');"],
    ['a filter looks like the bare button', "var scw = D._el('span', 'jdv-scope' + (s.scope ? '' : ' solo'));", "var scw = D._el('span', 'jdv-scope solo');"],
    ['no filter: the wrong name', "s.scope ? (s.scope.name || 'JQL query') : 'Saved filters'", "s.scope ? (s.scope.name || 'JQL query') : 'JQL query'"],
    ['a typed query has no name', "s.scope ? (s.scope.name || 'JQL query') : 'Saved filters'", "s.scope ? (s.scope.name || '') : 'Saved filters'"],
    ['the query is not on hover', "s.scope ? ('Searching within:\\n' + s.scope.where + '\\n\\nClick to pick another starred filter') : 'Your starred filters');", "'Your starred filters');"],
    ['the button is not the picker anchor', "scb.setAttribute('data-f', 'saved');", "/* mutated */"],
    ['a second picker at the right end', "        if (D._pop && D._popFor) { D._anchorPop(bar.querySelector(", "        var sv = D._btn('jdv-sub', 'Saved filters', D.ICON.down, ''); sv.setAttribute('data-f', 'saved'); bar.appendChild(sv);\n        if (D._pop && D._popFor) { D._anchorPop(bar.querySelector("],
    ['the right end is pushed out again', "        if (D._pop && D._popFor) { D._anchorPop(bar.querySelector(", "        bar.appendChild(D._el('span', 'jdv-gap'));\n        if (D._pop && D._popFor) { D._anchorPop(bar.querySelector("],
    ['lit by name and query only', "return s.filterId ? s.filterId === String(f.id) : (", "return ("],
    ['a state with no id is never lit', "return s.filterId ? s.filterId === String(f.id) : (s.filterName === f.name && s.jql === String(f.jql || '').trim());", "return s.filterId === String(f.id);"],
    ['a state with no id is lit by name alone', "(s.filterName === f.name && s.jql === String(f.jql || '').trim()); };", "(s.filterName === f.name); };"],
    ['the id compared as a number', "return s.filterId ? s.filterId === String(f.id) : (", "return s.filterId ? s.filterId === f.id : ("],
    ['pill x does nothing', "scx.onclick = D._dropScope;", "scx.onclick = function () {};"],
    ['placeholder never says so', "inp.placeholder = s.scope ? 'Search this list' : 'Search work';", "inp.placeholder = 'Search work';"]
];
let allRed = true;
muts.forEach(([name, a, b]) => {
    if (src.split(a).length !== 2) { console.log('ANCHOR MISSING: ' + name); allRed = false; return; }
    fs.writeFileSync('mutt.js', src.replace(a, () => b));
    let out = '', crashed = false;
    try { out = execSync('node dv-check.js', { env: Object.assign({}, process.env, { JITA_SRC: 'mutt.js' }), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); }
    catch (e) { out = e.stdout || ''; crashed = !/^(RED|GREEN)/m.test(out); }
    const fails = out.split('\n').filter((l) => /^  FAIL  /.test(l));
    const red = crashed || /^RED/m.test(out) || /harness crashed/.test(out);
    if (!red) { allRed = false; }
    console.log((red ? 'RED   ' : 'GREEN ') + name + '  (' + fails.length + ' failing' + (crashed ? ', crashed' : '') + ')' + (fails[0] ? '  e.g.' + fails[0].replace(/^  FAIL /, '') : ''));
});
fs.unlinkSync('mutt.js');
console.log(allRed ? '\nevery mutation caught' : '\nSOME MUTATION SURVIVED');
