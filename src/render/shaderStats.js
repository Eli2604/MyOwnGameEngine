/**
 * ?shaderStats=1 (WP-SHADERCOST): each WebGL shader program logged as it comes in, with its name (its material's name, else its
 * patches' key), its vertex and fragment sources' sizes (the text three hands the driver, its chunks written out), how long
 * the driver took to compile and link it (from linkProgram to the first time it says it is done: KHR_parallel_shader_compile's
 * completion status, polled every pollMs, so to within that), and how long the page itself stood waiting on it (the first
 * query three makes of a program, its info log or its uniforms, waits for the link: with the background compile
 * (render/asyncCompile.js) that is ~0; without KHR_parallel_shader_compile it is the whole compile, the page frozen).
 * The figure's (operator/shader.js) the one that matters: 'operator' his body's, 'operator:kit' his kit's.
 *
 *   shaderStatsOn(search)                 → whether the page asked for it (?shaderStats=1)
 *   const S = installShaderStats(renderer, { log, now, pollMs })   (WebGL only: null on WebGPU or without a context)
 *   S.rows   [{ name, vertex, fragment, ms, waited }] in the order they were ready
 *   S.table()  the rows, slowest first (console.table at the console: fire.shaderStats())
 *   S.parallel  whether the driver compiles in the background (KHR_parallel_shader_compile)
 *   S.uninstall()
 *
 * Nothing changes for the page: the context's calls are wrapped to time them, nothing more.
 *
 * (WP-OPCOMPILE2) And the first draw of each program: a program ready by its completion status can still hold the page when
 * first drawn (ANGLE on D3D11 compiles another variant of it there, on the GPU process's thread, for a vertex input layout or
 * a set of draw buffers its link did not foresee: an attribute of integers read as floats, the velocity's and the SSR's
 * outputs). Each frame (requestAnimationFrame) the programs first used since the last one are kept; a frame that came
 * stallMs or more after the one before is logged with them ('a frame of N ms after the first draw of …'), S.stalls
 * [{ ms, names }]. Where a long frame names a figure's program, that program's first draw is what the page waited on.
 * (WP-OPCOMPILE3) Kept per program and set of draw buffers (the bound framebuffer's, as drawBuffers last set them: '0' one
 * output, '0,1,2' the velocity's and the SSR's too, '-' an output not drawn), each name with its set ('another set': the
 * program drawn before with other draw buffers): ANGLE's D3D11 back end links the pixel shader for the program's first
 * output only and compiles it again for any other set when first drawn so, the page waiting, so a figure's program first
 * drawn into the scene's target (with the velocity) stalls by about its own compile time.
 *
 * And the text from one load to the next (WP-SHADERCACHE): each row has its program's key as it is across loads
 * (render/shaderText.js stableKey), its vertex and fragment texts' hashes (vh, fh: of the text the driver gets, its
 * SHADER_NAME line made the same, render/shaderText.js), and how it compares with the last load's (since: 'same', the
 * browser's GPU shader cache should have it; 'changed', compiled from the start again; 'new', no program of that key last
 * load). The load's table is kept in localStorage (STORE_KEY) and the texts in IndexedDB (TEXT_DB), each replaced by the
 * next load's; a program whose text changed is logged with the first line that differs and the lines round it.
 *   S.changes  [{ id, name, stage, line, before, after }] the programs whose text changed since the last load
 *   S.report() { same, changed, new, changes } (fire.shaderStats() prints it after the table)
 *   S.save()   the table and the texts kept now (done by itself a few seconds after the last new program)
 */
import { stableShaderText, textHash, firstDiff, stableKey } from './shaderText.js';

const COMPLETION_STATUS_KHR = 0x91b1;
export const STORE_KEY = 'fireSim.shaderStats.last';
export const TEXT_DB = 'fireSim.shaderStats';

/** The last load's table from storage: { at, rows: [{ id, name, vh, fh }] } or null. */
export function lastTable(storage = globalThis.localStorage) {
  try {
    const t = JSON.parse(storage?.getItem(STORE_KEY) ?? 'null');
    return t && Array.isArray(t.rows) ? t : null;
  } catch {
    return null;
  }
}

/** The texts kept in IndexedDB (one record: id -> { v, f }): get() -> Promise of the map or null; put(map). Null without IndexedDB. */
export function idbTexts(idb = globalThis.indexedDB) {
  if (!idb?.open) return null;
  const open = () =>
    new Promise((res, rej) => {
      const q = idb.open(TEXT_DB, 1);
      q.onupgradeneeded = () => q.result.createObjectStore('texts');
      q.onsuccess = () => res(q.result);
      q.onerror = () => rej(q.error);
    });
  const run = (mode, fn) =>
    open().then(
      (db) =>
        new Promise((res, rej) => {
          const tx = db.transaction('texts', mode);
          const r = fn(tx.objectStore('texts'));
          tx.oncomplete = () => (db.close(), res(r?.result ?? null));
          tx.onerror = () => (db.close(), rej(tx.error));
        }),
    );
  return { get: () => run('readonly', (st) => st.get('last')).catch(() => null), put: (map) => run('readwrite', (st) => st.put(map, 'last')).catch(() => null) };
}

export const shaderStatsOn = (search = globalThis.location?.search ?? '') => /[?&]shaderStats=1(?:&|$)/.test(search);

/** A program's short name: its material's name, else the custom key its patches give it (render/shaderPatch.js: 'own|patch:hash,…'), else its kind. */
export function programLabel(p) {
  if (p?.name) return p.name;
  const m = /(?:^|,)([^,|]*)\|([A-Za-z][\w-]*(?::[A-Za-z][\w-]*)?)/.exec(String(p?.cacheKey ?? ''));
  return (m && (m[1] || m[2])) || p?.type || 'program';
}

export function installShaderStats(renderer, { log = (...a) => console.info(...a), now = () => performance.now(), pollMs = 250, stallMs = 500, storage = globalThis.localStorage, texts = idbTexts(), saveMs = 5000 } = {}) {
  const gl = renderer?.getContext?.();
  if (!gl || typeof gl.shaderSource !== 'function' || typeof gl.linkProgram !== 'function') return null;
  const parallel = !!gl.getExtension?.('KHR_parallel_shader_compile');
  const chars = new WeakMap(); // GL shader -> its source's length
  const srcs = new WeakMap(); // GL shader -> its source as the driver gets it (its SHADER_NAME line made the same)
  const links = new WeakMap(); // GL program -> { at, readyAt, waited, asked }
  const orig = { shaderSource: gl.shaderSource, linkProgram: gl.linkProgram, getProgramParameter: gl.getProgramParameter, getProgramInfoLog: gl.getProgramInfoLog };
  gl.shaderSource = function (sh, src) {
    chars.set(sh, String(src ?? '').length);
    srcs.set(sh, stableShaderText(String(src ?? '')));
    return orig.shaderSource.call(this, sh, src);
  };
  gl.linkProgram = function (prog) {
    links.set(prog, { at: now(), readyAt: 0, waited: 0, asked: false });
    return orig.linkProgram.call(this, prog);
  };
  // (the completion poll never waits; the first other query of a program waits for its link: timed)
  const timed = (fn) =>
    function (prog, ...a) {
      const L = links.get(prog);
      const poll = fn === 'getProgramParameter' && a[0] === COMPLETION_STATUS_KHR;
      if (!L || poll || L.asked) {
        const r = orig[fn].call(this, prog, ...a);
        if (L && poll && r && !L.readyAt) L.readyAt = now();
        return r;
      }
      L.asked = true;
      const t = now();
      const r = orig[fn].call(this, prog, ...a);
      const t1 = now();
      L.waited = t1 - t;
      if (!L.readyAt) L.readyAt = t1;
      return r;
    };
  gl.getProgramParameter = timed('getProgramParameter');
  gl.getProgramInfoLog = timed('getProgramInfoLog');
  // (WP-OPCOMPILE2: the programs drawn for the first time this frame, for the stalls' log; WP-OPCOMPILE3: each program's first
  // draw with each set of draw buffers, the set named: ANGLE on D3D11 links a program's pixel shader for its first output alone
  // and compiles it again, on the GPU process's thread, at its first draw into more (the velocity's and the SSR's outputs))
  const used = new WeakMap(), firstNow = [];
  let curProg = null, curFb = null;
  const layouts = new WeakMap(); // framebuffer → its draw buffers ('0,1,-' …)
  const BACK = {};
  const layoutNow = () => layouts.get(curFb ?? BACK) ?? '0';
  const drew = () => {
    if (!curProg) return;
    const k = layoutNow();
    let ks = used.get(curProg);
    if (!ks) used.set(curProg, (ks = new Set()));
    if (!ks.has(k)) ks.add(k), firstNow.push({ prog: curProg, layout: k, again: ks.size > 1 });
  };
  if (typeof gl.useProgram === 'function') {
    orig.useProgram = gl.useProgram;
    gl.useProgram = function (prog) {
      curProg = prog;
      return orig.useProgram.call(this, prog);
    };
  }
  if (typeof gl.bindFramebuffer === 'function') {
    orig.bindFramebuffer = gl.bindFramebuffer;
    gl.bindFramebuffer = function (target, fb) {
      if (target !== gl.READ_FRAMEBUFFER) curFb = fb;
      return orig.bindFramebuffer.call(this, target, fb);
    };
  }
  if (typeof gl.drawBuffers === 'function') {
    orig.drawBuffers = gl.drawBuffers;
    gl.drawBuffers = function (bufs) {
      layouts.set(curFb ?? BACK, [...bufs].map((b) => (b === gl.NONE ? '-' : b === gl.BACK ? '0' : String(b - gl.COLOR_ATTACHMENT0))).join(','));
      return orig.drawBuffers.call(this, bufs);
    };
  }
  for (const fn of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements']) {
    if (typeof gl[fn] !== 'function') continue;
    orig[fn] = gl[fn];
    gl[fn] = function (...a) {
      drew();
      return orig[fn].apply(this, a);
    };
  }
  const ours = { shaderSource: gl.shaderSource, linkProgram: gl.linkProgram, getProgramParameter: gl.getProgramParameter, getProgramInfoLog: gl.getProgramInfoLog };
  for (const k of ['useProgram', 'bindFramebuffer', 'drawBuffers', 'drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements']) if (orig[k]) ours[k] = gl[k];
  // (the vertex and fragment shaders of a program, as three keeps them: their sizes read when it is made, before three lets them go)
  const sizes = new WeakMap(); // three's program -> [vertex, fragment]
  const done = new WeakSet();
  const rows = [];
  // (the last load's table, and its texts once read: what each new row is compared with)
  const prev = lastTable(storage);
  const prevRows = new Map((prev?.rows ?? []).map((r) => [r.id, r]));
  const textsNow = new Map(); // id -> { v, f }
  let prevTexts = null;
  const prevTextsP = prev && texts ? Promise.resolve(texts.get()).then((m) => (prevTexts = m ?? {})) : null;
  const changes = [];
  const ids = new Map(); // id -> how many programs of it this load (a second one of the same key: #2)
  let saveTimer = null;
  const diffOf = (row) => {
    const was = prevTexts?.[row.id];
    if (!was) return;
    const now1 = textsNow.get(row.id);
    for (const [stage, a, b] of [['vertex', was.v, now1.v], ['fragment', was.f, now1.f]]) {
      const d = firstDiff(a, b, 3);
      if (!d) continue;
      changes.push({ id: row.id, name: row.name, stage, ...d });
      log(`[shaderStats] ${row.name}: its ${stage} text changed since the last load, line ${d.line}:\n  was: ${d.before.join('\n       ')}\n  now: ${d.after.join('\n       ')}`);
    }
  };
  const save = () => {
    try {
      storage?.setItem(STORE_KEY, JSON.stringify({ at: new Date().toISOString(), rows: rows.map(({ id, name, vh, fh, vertex, fragment }) => ({ id, name, vh, fh, vertex, fragment })) }));
    } catch {
      // (storage full or off: the next load has nothing to compare with)
    }
    texts?.put(Object.fromEntries(textsNow));
  };
  log(`[shaderStats] on: KHR_parallel_shader_compile ${parallel ? 'yes (programs compile in the background)' : 'NO (each program compiles when first drawn, the page waiting)'}`);
  const tick = () => {
    for (const p of renderer.info?.programs ?? []) {
      if (done.has(p)) continue;
      if (!sizes.has(p)) sizes.set(p, [chars.get(p.vertexShader) ?? 0, chars.get(p.fragmentShader) ?? 0]);
      const L = links.get(p.program);
      if (!L) {
        done.add(p);
        continue;
      }
      // (three's own poll: the completion status where the driver has it, at once ready where it has not)
      if (!L.readyAt && parallel) p.isReady?.();
      if (!L.readyAt) continue;
      done.add(p);
      const [vertex, fragment] = sizes.get(p);
      const v = srcs.get(p.vertexShader) ?? '', f = srcs.get(p.fragmentShader) ?? '';
      const key = stableKey(p.cacheKey);
      const n = (ids.get(key) ?? 0) + 1;
      ids.set(key, n);
      const id = n > 1 ? `${key}#${n}` : key;
      const row = { name: programLabel(p), vertex, fragment, ms: Math.round(L.readyAt - L.at), waited: Math.round(L.waited), id, vh: textHash(v), fh: textHash(f), since: 'new' };
      const was = prevRows.get(id);
      if (was) row.since = was.vh === row.vh && was.fh === row.fh ? 'same' : 'changed';
      else if (!prev) row.since = 'first';
      textsNow.set(id, { v, f });
      rows.push(row);
      log(`[shaderStats] ${row.name}: vertex ${vertex} + fragment ${fragment} chars, compiled in ${row.ms} ms${row.waited > 1 ? `, the page waited ${row.waited} ms` : ''}${row.since === 'first' ? '' : `, text ${row.since === 'same' ? 'as last load' : row.since === 'changed' ? 'CHANGED since last load' : 'new (no program of its key last load)'}`}`);
      if (row.since === 'changed') {
        if (prevTexts) diffOf(row);
        else prevTextsP?.then(() => diffOf(row));
      }
      // (kept a few seconds after the last new program: the next load compares with all of this one)
      if (storage || texts) {
        clearTimeout(saveTimer);
        saveTimer = setTimeout(save, saveMs);
      }
    }
  };
  const timer = setInterval(tick, pollMs);
  // (WP-OPCOMPILE2: a long frame after programs' first draws)
  const stalls = [];
  const raf = globalThis.requestAnimationFrame, caf = globalThis.cancelAnimationFrame;
  let last = 0, rafId = 0;
  const nameOf = (prog) => {
    const p = (renderer.info?.programs ?? []).find((x) => x.program === prog);
    return p ? programLabel(p) : 'program';
  };
  const frame = () => {
    const t = now();
    if (last && t - last >= stallMs && firstNow.length) {
      const names = [...new Set(firstNow.map((f) => `${nameOf(f.prog)} [draw buffers ${f.layout}${f.again ? ', another set' : ''}]`))];
      stalls.push({ ms: Math.round(t - last), names });
      log(`[shaderStats] a frame of ${Math.round(t - last)} ms after the first draw of: ${names.join(', ')}`);
    }
    firstNow.length = 0;
    last = t;
    rafId = raf(frame);
  };
  if (typeof raf === 'function') rafId = raf(frame);
  return {
    parallel,
    rows,
    stalls,
    tick,
    changes,
    save,
    table: () => [...rows].sort((a, b) => b.ms - a.ms),
    report: () => ({ last: prev?.at ?? null, same: rows.filter((r) => r.since === 'same').length, changed: rows.filter((r) => r.since === 'changed').map((r) => r.name), new: rows.filter((r) => r.since === 'new').map((r) => r.name), changes }),
    uninstall() {
      clearInterval(timer);
      if (rafId && typeof caf === 'function') caf(rafId);
      clearTimeout(saveTimer);
      // (each call put back where it is still ours: a hook laid over it since (render/velocity.js on shaderSource) keeps it)
      for (const k of Object.keys(orig)) if (gl[k] === ours[k]) gl[k] = orig[k];
    },
  };
}

/**
 * fire.shaderStats() (WP-SHADERCACHE): the table at the console, slowest first, then how this load's texts compare
 * with the last load's: how many the same (from the browser's shader cache), which changed (each with the first line
 * that differs) and which are new. → { rows, report } (null without ?shaderStats=1).
 */
export function shaderStatsReport(S, out = console) {
  if (!S) {
    out.info?.('[shaderStats] off: open the page with ?shaderStats=1');
    return null;
  }
  const rows = S.table();
  out.table?.(rows.map(({ name, vertex, fragment, ms, waited, since }) => ({ name, vertex, fragment, ms, waited, since })));
  const report = S.report();
  out.info?.(`[shaderStats] against the load of ${report.last ?? '(none kept)'}: ${report.same} the same, ${report.changed.length} changed${report.changed.length ? ` (${report.changed.join(', ')})` : ''}, ${report.new.length} new${report.new.length ? ` (${report.new.join(', ')})` : ''}`);
  for (const c of report.changes) out.info?.(`[shaderStats] ${c.name} ${c.stage}, line ${c.line}:\n  was: ${c.before.join('\n       ')}\n  now: ${c.after.join('\n       ')}`);
  return { rows, report };
}
