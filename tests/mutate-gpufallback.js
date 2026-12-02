// mutate-gpufallback.js - breaks each part of embedding's fall back to the processor (v3.60.3) and requires gpufallback-check
// to go red. A crashed harness counts as red.
const fs = require('fs');
const { execSync } = require('child_process');
const src = fs.readFileSync(process.env.JITA_SRC || require('path').join(__dirname, '..', 'JiTA.user.js'), 'utf8').replace(/\r\n/g, '\n');
const H = 'gpufallback-check.js';
const muts = [
    // ---- which device ----
    [H, 'WebGPU tried with no adapter', '            if (await gpuAdapterOk()) { attempts.unshift(', '            if (true) { attempts.unshift('],
    [H, 'an adapter of null counts as one', '!!(self.navigator && self.navigator.gpu && await self.navigator.gpu.requestAdapter())', '!!(self.navigator && self.navigator.gpu)'],
    [H, 'asking for an adapter that throws counts as one', "try { return !!(self.navigator && self.navigator.gpu && await self.navigator.gpu.requestAdapter()); } catch (e) { return false; }",
        "try { return !!(self.navigator && self.navigator.gpu && await self.navigator.gpu.requestAdapter()); } catch (e) { return true; }"],
    [H, 'no adapter now, asked again later', '                gpuOff = true;   // no adapter now is none later in this worker\n', ''],
    [H, 'the processor\'s attempt imports the poisoned library', "                libUrl = cfg.LIB + (cfg.LIB.indexOf('?') < 0 ? '?' : '&') + 'fresh=' + (++libGen);   // the next attempt's own copy (above)\n", ''],
    [H, 'a fresh URL always starts its query', "(cfg.LIB.indexOf('?') < 0 ? '?' : '&')", "'?'"],
    [H, 'a card that failed to load is asked again', "                if (attempts[i].device === 'webgpu') { gpuOff = true; }   // a card that failed to load the model is not asked again\n", ''],
    [H, 'the card always gets 8 a batch', "BATCH = attempts[i].device === 'webgpu' ? gpuBatch : 1;", "BATCH = attempts[i].device === 'webgpu' ? 8 : 1;"],
    // ---- a usable vector ----
    [H, 'any finite vector is usable', '        return isFinite(s) && Math.abs(Math.sqrt(s) - 1) < 0.05;', '        return isFinite(s);'],
    [H, 'a lookup takes zeros', '                if (!unitVec(v)) { throw new Error(', "                if (!v || !v.length || !isFinite(v[0])) { throw new Error("],
    [H, 'the embed pass takes zeros', '                for (var g = 0; g < vecs.length; g++) { if (!unitVec(vecs[g])) { bad = true; break; } }', '                for (var g = 0; g < vecs.length; g++) { if (!vecs[g] || !vecs[g].length || !isFinite(vecs[g][0])) { bad = true; break; } }'],
    // ---- the embed pass ----
    [H, 'a failed batch on the card is not made smaller', '                    gpuBatch = Math.max(1, Math.floor(gpuBatch / 2));\n', ''],
    [H, 'the pass never leaves the card', '                    if (++gpuFails >= 2) { gpuOff = true; }', '                    ++gpuFails;'],
    [H, 'failures apart count as in a row', '                idx += slice.length; retries = 0; skipRun = 0; gpuFails = 0;', '                idx += slice.length; retries = 0; skipRun = 0;'],
    [H, 'the smaller batch waits for a reload', '                    BATCH = gpuOff ? 1 : gpuBatch;\n', ''],
    [H, 'a failure on the processor halves the card\'s batch', "var onGpu = !!bp && bp === pipe && backend.indexOf('webgpu') === 0;", 'var onGpu = !!bp;'],
    [H, 'a stale buffer is stored', "                if (last && last.head !== head && sameVec(last.vec, vecs[0])) { throw new Error('the same vector as the batch before, for another text (a stale buffer)'); }\n", ''],
    [H, 'two duplicates in a row count as a stale buffer', 'if (last && last.head !== head && sameVec(', 'if (last && sameVec('],
    [H, 'texts differing past MAX_CHARS count as different', "var head = (texts[0] || ' ').slice(0, cfg.MAX_CHARS);", "var head = (texts[0] || ' ');"],
    [H, 'the batch before is never kept', '                last = { head: head, vec: vecs[0] };\n', '']
];
let allRed = true;
muts.forEach(([h, name, a, b]) => {
    if (src.split(a).length !== 2) { console.log('ANCHOR ' + (src.split(a).length - 1) + 'x: ' + name); allRed = false; return; }
    fs.writeFileSync('mutgf.js', src.replace(a, () => b));
    let out = '', crashed = false;
    try { out = execSync('node ' + h, { env: Object.assign({}, process.env, { JITA_SRC: 'mutgf.js' }), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 60000 }); }
    catch (e) { out = e.stdout || ''; crashed = !/FAILURE|passed/.test(out); }
    const fails = out.split('\n').filter((l) => /^  FAIL  /.test(l));
    const red = crashed || fails.length > 0 || /FAILURE/.test(out);
    if (!red) { allRed = false; }
    console.log((red ? 'RED   ' : 'GREEN ') + h.replace('-check.js', '') + '  ' + name + '  (' + fails.length + (crashed ? ', crashed' : '') + ')' +
        (fails[0] ? '  e.g.' + fails[0].replace(/^  FAIL /, '').slice(0, 90) : ''));
});
if (fs.existsSync('mutgf.js')) { fs.unlinkSync('mutgf.js'); }
console.log(allRed ? '\nevery mutation caught' : '\nSOME MUTATION SURVIVED');
