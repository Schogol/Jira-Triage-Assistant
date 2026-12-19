// mutate-dv-list.js - breaks, one at a time, what makes the detail view's list show a closed issue (its key struck
// through, v3.69.0) and what makes the list as wide as it was dragged, and requires dv-check.js to go red.
// A crashed harness counts as red.
const fs = require('fs');
const { execSync } = require('child_process');
const src = fs.readFileSync((process.env.JITA_SRC || require('path').join(__dirname, '..', 'JiTA.user.js')), 'utf8').replace(/\r\n/g, '\n');
const COLW = "return Math.round(Math.max(D.W_MIN, Math.min(own, vw * D.W_MAX_PART)));";
const AUTO = "return Math.round(Math.max(240, Math.min(340, vw * 0.17)));";
const KEEP = "if (D._dragW != null) { D._ownW = D._colW(); gmSet(D.WIDTH_KEY, D._ownW); }";
const RESET = "D._drag = null; D._dragW = null; D._ownW = null;\n        gmSet(D.WIDTH_KEY, 0);\n        D._placed = ''; D._place();";
const muts = [
    // closed issues
    ['the status is not asked for', "FIELDS: ['summary', 'issuetype', 'assignee', 'status'],", "FIELDS: ['summary', 'issuetype', 'assignee'],"],
    ['closed told by the name Closed', "done: cat.key === 'done' };", "done: st.name === 'Closed' };"],
    ['every issue counts as closed', "done: cat.key === 'done' };", "done: true };"],
    ['the status name is dropped', "status: st.name || '', done:", "status: '', done:"],
    ['a status with no category is not survived', "var st = f.status || {}, cat = st.statusCategory || {};", "var st = f.status || {}, cat = st.statusCategory;"],
    ['a closed card is not marked', "a.className = 'jdv-card' + (it.done ? ' done' : '') + (it.gone", "a.className = 'jdv-card' + (it.gone"],
    ['every card is marked closed', "a.className = 'jdv-card' + (it.done ? ' done' : '') + (it.gone", "a.className = 'jdv-card done' + (it.gone"],
    ['the key does not name its status', "if (it.status) { ke.title = it.status; }", "/* mutated */"],
    ['the key is not struck through', "'a.jdv-card.done .jdv-key { text-decoration: line-through; }' +", "'a.jdv-card.done .jdv-key { }' +"],
    // the width
    ['the stored width is ignored', "var own = D._dragW != null ? D._dragW : D._ownW;", "var own = D._dragW;"],
    ['the drag does not lead the stored width', "var own = D._dragW != null ? D._dragW : D._ownW;", "var own = D._ownW != null ? D._ownW : D._dragW;"],
    ['no least width', COLW, "return Math.round(Math.min(own, vw * D.W_MAX_PART));"],
    ['no greatest width', COLW, "return Math.round(Math.max(D.W_MIN, own));"],
    ['a stored text is taken for a width', "D._ownW = (typeof v === 'number' && v > 0) ? v : null;", "D._ownW = v ? v : null;"],
    ['the automatic width goes under 240', AUTO, "return Math.round(Math.min(340, vw * 0.17));"],
    ['the automatic width goes over 340', AUTO, "return Math.round(Math.max(240, vw * 0.17));"],
    ['the drag does not follow the pointer', "D._dragW = d.w + (e.clientX - d.x);", "D._dragW = d.w;"],
    ['the drag starts from the automatic width', "D._drag = { x: e.clientX, w: D._colW(), id: e.pointerId };", "D._drag = { x: e.clientX, w: 272, id: e.pointerId };"],
    ['a layout per move', "if (D._dragRaf) { return; }   // one layout per frame, however many moves arrive", "/* mutated */"],
    ['one frame, then never again', "D._dragRaf = requestAnimationFrame(function () { D._dragRaf = 0; D._placed = ''; D._place(); });", "D._dragRaf = requestAnimationFrame(function () { D._placed = ''; D._place(); });"],
    ['the frame lays nothing out', "D._dragRaf = requestAnimationFrame(function () { D._dragRaf = 0; D._placed = ''; D._place(); });", "D._dragRaf = requestAnimationFrame(function () { D._dragRaf = 0; });"],
    ['nothing stored at the end', KEEP, "if (D._dragW != null) { D._ownW = D._colW(); }"],
    ['stored as dragged, outside its limits', KEEP, "if (D._dragW != null) { D._ownW = D._dragW; gmSet(D.WIDTH_KEY, D._ownW); }"],
    ['a click stores a width', KEEP, "{ D._ownW = D._colW(); gmSet(D.WIDTH_KEY, D._ownW); }"],
    ['the drag goes on after letting go', "D._drag = null;\n        try { g.releasePointerCapture(d.id); }", "try { g.releasePointerCapture(d.id); }"],
    ['the pointer is not taken', "try { g.setPointerCapture(e.pointerId); } catch (err) {", "try { } catch (err) {"],
    ['the pointer is not released', "try { g.releasePointerCapture(d.id); } catch (err) {", "try { } catch (err) {"],
    ['the grip stays lit', "g.classList.remove('on');", "/* mutated */"],
    ['text is selected on the way', "e.preventDefault();   // no text selected on the way", "/* mutated */"],
    ['any mouse button drags', "if (e.button != null && e.button !== 0) { return; }\n        e.preventDefault();   // no text", "e.preventDefault();   // no text"],
    ['a double click keeps the width', RESET, "D._drag = null; D._dragW = null;\n        gmSet(D.WIDTH_KEY, 0);\n        D._placed = ''; D._place();"],
    ['a double click forgets nothing', RESET, "D._drag = null; D._dragW = null; D._ownW = null;\n        D._placed = ''; D._place();"],
    ['a double click waits for the next layout', RESET, "D._drag = null; D._dragW = null; D._ownW = null;\n        gmSet(D.WIDTH_KEY, 0);"],
    ['the grip is not pressed', "grip.addEventListener('pointerdown', D._gripDown);", "/* mutated */"],
    ['a cancelled drag never ends', "grip.addEventListener('pointercancel', D._gripUp);", "/* mutated */"],
    ['a double click does nothing', "grip.addEventListener('dblclick', D._gripReset);", "/* mutated */"],
    ['no resize pointer on the grip', "cursor: col-resize; touch-action: none; }' +", "touch-action: none; }' +"]
];
let allRed = true;
muts.forEach(([name, a, b]) => {
    if (src.split(a).length !== 2) { console.log('ANCHOR MISSING: ' + name); allRed = false; return; }
    fs.writeFileSync('mutdl.js', src.replace(a, () => b));
    let out = '', crashed = false;
    try { out = execSync('node dv-check.js', { env: Object.assign({}, process.env, { JITA_SRC: 'mutdl.js' }), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); }
    catch (e) { out = e.stdout || ''; crashed = !/^(RED|GREEN)/m.test(out); }
    const fails = out.split('\n').filter((l) => /^  FAIL  /.test(l));
    const red = crashed || /^RED/m.test(out) || /harness crashed/.test(out);
    if (!red) { allRed = false; }
    console.log((red ? 'RED   ' : 'GREEN ') + name + '  (' + fails.length + ' failing' + (crashed ? ', crashed' : '') + ')' + (fails[0] ? '  e.g.' + fails[0].replace(/^  FAIL /, '') : ''));
});
fs.unlinkSync('mutdl.js');
console.log(allRed ? '\nevery mutation caught' : '\nSOME MUTATION SURVIVED');
