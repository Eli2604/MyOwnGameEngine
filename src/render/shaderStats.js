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
 */
const COMPLETION_STATUS_KHR = 0x91b1;

export const shaderStatsOn = (search = globalThis.location?.search ?? '') => /[?&]shaderStats=1(?:&|$)/.test(search);

/** A program's short name: its material's name, else the custom key its patches give it (render/shaderPatch.js: 'own|patch:hash,…'), else its kind. */
export function programLabel(p) {
  if (p?.name) return p.name;
  const m = /(?:^|,)([^,|]*)\|([A-Za-z][\w-]*(?::[A-Za-z][\w-]*)?)/.exec(String(p?.cacheKey ?? ''));
  return (m && (m[1] || m[2])) || p?.type || 'program';
}

export function installShaderStats(renderer, { log = (...a) => console.info(...a), now = () => performance.now(), pollMs = 250 } = {}) {
  const gl = renderer?.getContext?.();
  if (!gl || typeof gl.shaderSource !== 'function' || typeof gl.linkProgram !== 'function') return null;
  const parallel = !!gl.getExtension?.('KHR_parallel_shader_compile');
  const chars = new WeakMap(); // GL shader -> its source's length
  const links = new WeakMap(); // GL program -> { at, readyAt, waited, asked }
  const orig = { shaderSource: gl.shaderSource, linkProgram: gl.linkProgram, getProgramParameter: gl.getProgramParameter, getProgramInfoLog: gl.getProgramInfoLog };
  gl.shaderSource = function (sh, src) {
    chars.set(sh, String(src ?? '').length);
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
  const ours = { shaderSource: gl.shaderSource, linkProgram: gl.linkProgram, getProgramParameter: gl.getProgramParameter, getProgramInfoLog: gl.getProgramInfoLog };
  // (the vertex and fragment shaders of a program, as three keeps them: their sizes read when it is made, before three lets them go)
  const sizes = new WeakMap(); // three's program -> [vertex, fragment]
  const done = new WeakSet();
  const rows = [];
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
      const row = { name: programLabel(p), vertex, fragment, ms: Math.round(L.readyAt - L.at), waited: Math.round(L.waited) };
      rows.push(row);
      log(`[shaderStats] ${row.name}: vertex ${vertex} + fragment ${fragment} chars, compiled in ${row.ms} ms${row.waited > 1 ? `, the page waited ${row.waited} ms` : ''}`);
    }
  };
  const timer = setInterval(tick, pollMs);
  return {
    parallel,
    rows,
    tick,
    table: () => [...rows].sort((a, b) => b.ms - a.ms),
    uninstall() {
      clearInterval(timer);
      // (each call put back where it is still ours: a hook laid over it since (render/velocity.js on shaderSource) keeps it)
      for (const k of Object.keys(orig)) if (gl[k] === ours[k]) gl[k] = orig[k];
    },
  };
}
