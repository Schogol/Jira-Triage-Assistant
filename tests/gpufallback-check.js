// gpufallback-check.js - embedding falls back to the processor when the graphics card cannot run it (v3.60.3, Schogol's
// work PC: Firefox on an AMD Radeon R5 240 with 1 GB). Evals the real worker code (loadModel to the embed pass) against a
// stand-in transformers.js whose module, once its first model session failed, fails every later one with that error, as
// createInferenceSession does (its module-level wasmInitPromise):
//  - no graphics adapter (none offered, no navigator.gpu, or asking throws): no WebGPU attempt, the processor at once
//  - a WebGPU load that fails: the processor's attempt imports the library afresh, under a URL of its own, and loads; the
//    card is not asked again in this worker
//  - a usable vector has length 1 (the model normalizes): zeros, NaN and other lengths are refused
//  - the embed pass: a batch the card failed halves the next one (kept over a reload), two in a row move the pass to the
//    processor, a batch answering the vector the one before answered for another text is refused (a stale buffer)
'use strict';
const S = require('./source');
const src = S.load();

let fail = 0;
const ok = (n, c, x) => { console.log((c ? '  PASS  ' : '  FAIL  ') + n + (c ? '' : '  -> ' + (x || ''))); if (!c) fail++; };
const J = JSON.stringify;
const cut = (from, to) => {
    const s = src.indexOf(from), e = src.indexOf(to, s);
    if (s < 0 || e < 0 || src.indexOf(from, s + 1) >= 0) { throw new Error('could not slice from ' + from.trim().slice(0, 60)); }
    return src.slice(s, e);
};
const uv = (t) => { let h = 0; for (const c of String(t)) { h = (h * 31 + c.charCodeAt(0)) % 1000; } return [Math.cos(h), Math.sin(h)]; };

// ---- the stand-in library and graphics card ----
let imports = [], calls = [], runs = [], runPlan = [], gpuLoadFails = false, adapterAsks = 0, warns = [], stored = [], lastOut = null, posts = [], swapHook = null;
const mods = {};
// A pipeline of a library copy (mod). 'lose' is a PC woken from standby: the copy's graphics device is gone, and every
// model run in that copy fails from then on, the processor's too, as ONNX Runtime's does. 'swap' is a lookup that failed
// and loaded the model again while this batch ran.
const mkPipe = (device, mod) => {
    const p = (input) => {
        const texts = Array.isArray(input) ? input : [input], how = runPlan.shift() || 'ok';
        runs.push(device + ':' + texts.length);
        if (mod && mod.lost) { return Promise.reject(new Error('releasing data does not exist')); }
        if (how === 'lose') { mod.lost = true; return Promise.reject(new Error('device lost')); }
        if (how === 'swap') { return swapHook().then(() => Promise.reject(new Error('device lost'))); }
        if (how === 'throw') { return Promise.reject(new Error('device lost')); }
        if (how === 'stale' && lastOut) { return Promise.resolve(lastOut); }
        const data = new Float32Array(texts.length * 2);
        texts.forEach((t, i) => { const v = how === 'zero' ? [0, 0] : uv(t); data[i * 2] = v[0]; data[i * 2 + 1] = v[1]; });
        lastOut = { data: data, dims: [texts.length, 2] };
        return Promise.resolve(lastOut);
    };
    p.device = device;
    p.dispose = () => Promise.resolve();
    return p;
};
const lib = (url) => mods[url] || (mods[url] = {
    env: { backends: { onnx: { wasm: {} } } },
    poison: null,
    pipeline(task, model, opt) {
        calls.push(url + ':' + opt.device);
        if (this.poison) { return Promise.reject(this.poison); }   // the module's first session failed: so does every later one
        if (opt.device === 'webgpu' && gpuLoadFails) { this.poison = new Error('[webgpu] Error: Failed to get GPU adapter'); return Promise.reject(this.poison); }
        return Promise.resolve(mkPipe(opt.device, this));
    }
});
const A = cut('    function loadModel() {', '    // ---- embed pass'), B = cut('    async function embedBatch(texts, p) {', '    // A bug report the matching lists leave out'),
    C = cut('    async function embedPass() {', '\n    function openDb() {');
const libbed = A.replace('await import(libUrl)', 'await importLib(libUrl)');
if (libbed === A) { throw new Error('loadModelOnce no longer imports libUrl'); }
let recs = [];
const mkWorker = (cfg, self) => {
    imports = []; calls = []; runs = []; runPlan = []; warns = []; stored = []; lastOut = null; adapterAsks = 0; posts = [];
    Object.keys(mods).forEach((k) => { delete mods[k]; });
    return new Function('cfg', 'importLib', 'self', 'allRecords', 'SH', 'leftOut', 'putEmbeddingsMerged', 'dropIndexes', 'setTimeout', 'clearTimeout', 'console',
        'var pipe = null, backend = "none", pipeP = null, gpuOff = false, gpuBatch = 8, BATCH = 8, embedding = false, embedAgain = false;\n' + libbed + B + C +
        '\nreturn { loadModel: loadModel, dropPipe: dropPipe, qEmbed: qEmbed, embedPass: embedPass, unitVec: unitVec,' +
        ' state: function () { return { backend: backend, gpuOff: gpuOff, gpuBatch: gpuBatch, BATCH: BATCH, libUrl: libUrl }; } };')(
        Object.assign({ LIB: 'lib', MODEL: 'm', tryGpu: true, QUERY_MS: 7000, MAX_CHARS: 1500, MODEL_VERSION: 'm2' }, cfg || {}),
        (url) => { imports.push(url); return Promise.resolve(lib(url)); }, self,
        () => Promise.resolve(recs.slice()), { isClosedStatus: () => false, effectiveText: (r) => r.text }, () => false,
        (slice, vecs) => { stored.push.apply(stored, slice.map((r) => r.key)); return Promise.resolve(); }, () => {},
        (fn, ms) => { if (ms !== 45000 && ms !== 7000) { setImmediate(fn); } return 1; }, () => {},
        { log() {}, warn: (m) => { warns.push(String(m)); } });
};
const withAdapter = (a) => ({ navigator: { gpu: { requestAdapter: () => { adapterAsks++; return a instanceof Error ? Promise.reject(a) : Promise.resolve(a); } } }, postMessage: (m) => { posts.push(m); } });

(async () => {
    // ================= which device =================
    let W = mkWorker({}, withAdapter(null));
    gpuLoadFails = false;
    await W.loadModel();
    ok('a browser that offers no graphics adapter loads the model on the processor at once, no WebGPU attempt', J(calls) === J(['lib:wasm']) && W.state().backend === 'wasm/q8' &&
        W.state().gpuOff === true && W.state().BATCH === 1 && warns.some((m) => /no WebGPU adapter/.test(m)), J(calls) + ' ' + J(W.state()));
    W = mkWorker({}, { navigator: {}, postMessage() {} });
    await W.loadModel();
    ok('...as does one with no navigator.gpu', J(calls) === J(['lib:wasm']) && W.state().gpuOff === true);
    W = mkWorker({}, withAdapter(new Error('blocked')));
    await W.loadModel();
    ok('...or one where asking for it throws', J(calls) === J(['lib:wasm']) && W.state().gpuOff === true);
    W = mkWorker({ tryGpu: false }, withAdapter({}));
    await W.loadModel();
    ok('switched to the processor in Settings, the card is not even asked', J(calls) === J(['lib:wasm']) && adapterAsks === 0);
    W = mkWorker({}, withAdapter({}));
    await W.loadModel();
    ok('a card that offers an adapter and loads the model runs it, 8 texts a batch', J(calls) === J(['lib:webgpu']) && W.state().backend === 'webgpu/fp32' && W.state().BATCH === 8 && !W.state().gpuOff);

    gpuLoadFails = true;
    W = mkWorker({}, withAdapter({}));
    let threw = null;
    try { await W.loadModel(); } catch (e) { threw = e; }
    ok('a WebGPU load that fails does not poison the processor\'s: it imports the library afresh, under a URL of its own, and loads',
        !threw && J(imports) === J(['lib', 'lib?fresh=1']) && J(calls) === J(['lib:webgpu', 'lib?fresh=1:wasm']) && W.state().backend === 'wasm/q8',
        (threw ? threw.message : '') + ' ' + J(imports) + ' ' + J(calls));
    ok('...says why the card was passed over, and leaves it alone from then on', warns.some((m) => /backend webgpu\/fp32 unavailable: .*Failed to get GPU adapter/.test(m)) && W.state().gpuOff === true, J(warns));
    W.dropPipe();
    calls = []; imports = [];
    const asked = adapterAsks;
    await W.loadModel();
    ok('...so a reload goes straight to the processor, on the fresh copy, asking the card nothing', J(calls) === J(['lib?fresh=1:wasm']) && J(imports) === J(['lib?fresh=1']) && adapterAsks === asked,
        J(calls) + ' ' + J(imports));
    W = mkWorker({ LIB: 'lib?v=3' }, withAdapter({}));
    await W.loadModel();
    ok('a library URL with a query of its own gets the fresh one added to it', J(imports) === J(['lib?v=3', 'lib?v=3&fresh=1']), J(imports));
    gpuLoadFails = false;

    // ================= a usable vector =================
    ok('a usable vector has length 1: the model normalizes', W.unitVec(new Float32Array([0.6, 0.8])) && W.unitVec([0.98, 0]) && !W.unitVec(new Float32Array([0, 0])) &&
        !W.unitVec([NaN, 1]) && !W.unitVec([]) && !W.unitVec(null) && !W.unitVec([0.5]) && !W.unitVec([Infinity]));
    W = mkWorker({}, withAdapter({}));
    runPlan = ['zero', 'ok'];
    const qv = await W.qEmbed('hello');
    ok('a lookup answered with zeros (a card out of memory) is asked again', qv && Math.abs(qv[0] - uv('hello')[0]) < 1e-6 && runs.length === 2, J(runs));

    // ================= the embed pass =================
    recs = Array.from({ length: 20 }, (_, i) => ({ key: 'EDR-' + (i + 1), text: 'text number ' + (i + 1), project: 'EDR' }));
    W = mkWorker({}, withAdapter({}));
    runPlan = ['zero'];
    let r = await W.embedPass();
    ok('a batch the card answered with zeros is not stored, and the next is half as big', runs[0] === 'webgpu:8' && runs[1] === 'webgpu:4' && W.state().gpuBatch === 4 && !W.state().gpuOff &&
        r.embedded === 20 && stored.length === 20 && runs.slice(1).every((x) => x === 'webgpu:4'), J(runs));
    W.dropPipe();
    await W.loadModel();
    ok('...a size kept over a reload of the model', W.state().BATCH === 4 && W.state().backend === 'webgpu/fp32', J(W.state()));
    W = mkWorker({}, withAdapter({}));
    runPlan = ['zero', 'ok', 'throw', 'ok'];
    r = await W.embedPass();
    ok('a failure after a success halves it again, but is no second failure in a row', runs.slice(0, 4).join() === 'webgpu:8,webgpu:4,webgpu:4,webgpu:2' && !W.state().gpuOff && stored.length === 20, J(runs));
    W = mkWorker({}, withAdapter({}));
    runPlan = ['zero', 'throw'];
    r = await W.embedPass();
    ok('two failures in a row on the card move the pass to the processor, which embeds the rest', runs.slice(0, 3).join() === 'webgpu:8,webgpu:4,wasm:1' && W.state().gpuOff === true &&
        W.state().backend === 'wasm/q8' && r.embedded === 20 && stored.length === 20, J(runs.slice(0, 4)) + ' ' + J(W.state()));
    ok('...saying so in the log', warns.some((m) => /on the graphics card, now 4 a batch/.test(m)) && warns.some((m) => /on the graphics card, now on the processor/.test(m)), J(warns));
    W = mkWorker({ tryGpu: false }, withAdapter({}));
    runPlan = ['throw'];
    r = await W.embedPass();
    ok('a failure on the processor leaves the card\'s batch size alone', W.state().gpuBatch === 8 && stored.length === 20 && runs.every((x) => x === 'wasm:1'), J(W.state()));
    W = mkWorker({}, withAdapter({}));
    runPlan = ['ok', 'stale'];
    r = await W.embedPass();
    ok('a batch answering the vectors of the batch before, for other texts, is refused as a stale buffer', runs.slice(0, 3).join() === 'webgpu:8,webgpu:8,webgpu:4' && stored.length === 20 &&
        warns.some((m) => /stale buffer/.test(m)), J(runs) + ' ' + J(warns));
    recs = [{ key: 'A', text: 'same', project: 'EDR' }, { key: 'B', text: 'same', project: 'EDR' }];
    W = mkWorker({ tryGpu: false }, withAdapter({}));
    r = await W.embedPass();
    ok('...but two reports with the same text in a row are both stored', J(stored) === J(['A', 'B']) && !warns.some((m) => /stale/.test(m)), J(stored) + ' ' + J(warns));
    recs = [{ key: 'A', text: 'x'.repeat(1500) + ' one', project: 'EDR' }, { key: 'B', text: 'x'.repeat(1500) + ' two', project: 'EDR' }];
    W = mkWorker({ tryGpu: false }, withAdapter({}));
    r = await W.embedPass();
    ok('...nor two whose texts only differ after MAX_CHARS, which the model never sees', J(stored) === J(['A', 'B']), J(stored) + ' ' + J(warns));

    // ================= a PC woken from standby (v3.67.1) =================
    recs = Array.from({ length: 20 }, (_, i) => ({ key: 'EDR-' + (i + 1), text: 'text number ' + (i + 1), project: 'EDR' }));
    W = mkWorker({}, withAdapter({}));
    runPlan = ['lose'];
    r = await W.embedPass();
    ok('after standby (the library copy lost its graphics device) the pass loads a fresh copy of the library and goes on on the card',
        r.embedded === 20 && stored.length === 20 && J(imports.slice(0, 2)) === J(['lib', 'lib?fresh=1']) && calls[1] === 'lib?fresh=1:webgpu' && !W.state().gpuOff &&
        !runs.some((x, i) => i > 0 && /^wasm/.test(x)), J(imports) + ' ' + J(calls) + ' ' + J(runs.slice(0, 4)));
    ok('...and says so in the tab\'s log (Copy diagnostics), not only in the worker\'s console', posts.some((m) => m.event === 'workerNote' && /^embed batch failed \(try 1, on the graphics card, now 4 a batch\): device lost$/.test(m.text)),
        J(posts.filter((m) => m.event === 'workerNote')));
    W = mkWorker({}, withAdapter({}));
    runPlan = ['lose', 'throw'];
    r = await W.embedPass();
    ok('...a second failure on the fresh copy moves the pass to the processor, on a copy of its own again, which embeds the rest',
        r.embedded === 20 && W.state().gpuOff === true && W.state().backend === 'wasm/q8' && calls[2] === 'lib?fresh=2:wasm', J(calls) + ' ' + J(W.state()));
    W = mkWorker({ tryGpu: false }, withAdapter({}));
    runPlan = ['throw'];
    r = await W.embedPass();
    ok('a failure on the processor imports no fresh copy (only the graphics card is lost in standby)', imports.every((u) => u === 'lib') && stored.length === 20, J(imports));
    W = mkWorker({}, withAdapter({}));
    swapHook = () => { W.dropPipe(); return W.loadModel(); };
    runPlan = ['swap'];
    r = await W.embedPass();
    ok('a batch that failed on the card while a lookup loaded the model again still counts as the card\'s failure', W.state().gpuBatch === 4 && runs[2] === 'webgpu:4' && stored.length === 20,
        J(runs.slice(0, 4)) + ' ' + J(W.state()));
    W = mkWorker({}, withAdapter({}));
    runPlan = ['lose'];
    const qv2 = await W.qEmbed('after standby');
    ok('a lookup the card failed loads a fresh copy of the library for its next try, and logs it to the tab', qv2 && J(imports) === J(['lib', 'lib?fresh=1']) &&
        posts.some((m) => m.event === 'workerNote' && /^query embed failed \(try 1 of 3, on the graphics card\): device lost$/.test(m.text)), J(imports) + ' ' + J(posts));

    console.log('\n' + (fail ? fail + ' FAILURE(S)' : 'GPU fallback checks passed.'));
    process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(2); });
