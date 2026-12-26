/**
 * A WebGL 2 stand-in for three's WebGLRenderer in node (WP-TAA2; test/taa.test.js, test/taaPrograms.test.js): enough of
 * the context for the renderer to start and compile programs (renderer.compile), recording every shaderSource (the
 * text the GPU would get, after any hook on it). Nothing is drawn. Plus a GLSL preprocessor (the #if/#ifdef/#define
 * subset three's programs use) and the program checks built on it.
 *
 *   const { gl, sources } = glStandIn();  new THREE.WebGLRenderer({ canvas, context: gl })
 *   preprocess(src) → the active text (directives evaluated, comments gone)
 *   varyingRows(vertexSrc) → the rows its outputs take by GLSL ES's packing (an estimate of the registers)
 */
const NAMES = new Map(); // number -> name
const NUMS = new Map(); // name -> number
const num = (name) => {
  if (!NUMS.has(name)) {
    const n = 0x10000 + NUMS.size;
    NUMS.set(name, n);
    NAMES.set(n, name);
  }
  return NUMS.get(name);
};

const PARAMS = {
  VERSION: 'WebGL 2.0 (stand-in)',
  SHADING_LANGUAGE_VERSION: 'WebGL GLSL ES 3.00',
  VENDOR: 'stand-in',
  RENDERER: 'stand-in',
  MAX_TEXTURE_IMAGE_UNITS: 16,
  MAX_VERTEX_TEXTURE_IMAGE_UNITS: 16,
  MAX_COMBINED_TEXTURE_IMAGE_UNITS: 32,
  MAX_TEXTURE_SIZE: 16384,
  MAX_CUBE_MAP_TEXTURE_SIZE: 16384,
  MAX_VERTEX_ATTRIBS: 16,
  MAX_VERTEX_UNIFORM_VECTORS: 4096,
  MAX_VARYING_VECTORS: 30,
  MAX_FRAGMENT_UNIFORM_VECTORS: 1024,
  MAX_SAMPLES: 4,
  MAX_DRAW_BUFFERS: 8,
  MAX_3D_TEXTURE_SIZE: 2048,
  MAX_ARRAY_TEXTURE_LAYERS: 2048,
  MAX_RENDERBUFFER_SIZE: 16384,
  SCISSOR_BOX: [0, 0, 1, 1],
  VIEWPORT: [0, 0, 1, 1],
  IMPLEMENTATION_COLOR_READ_FORMAT: 'RGBA',
  IMPLEMENTATION_COLOR_READ_TYPE: 'UNSIGNED_BYTE',
};

// (GLSL ES types → the GL enums getActiveUniform reports: three picks its setters by them)
const GL_TYPES = { float: 0x1406, vec2: 0x8b50, vec3: 0x8b51, vec4: 0x8b52, int: 0x1404, ivec2: 0x8b53, ivec3: 0x8b54, ivec4: 0x8b55, uint: 0x1405, bool: 0x8b56, mat2: 0x8b5a, mat3: 0x8b5b, mat4: 0x8b5c, sampler2D: 0x8b5e, sampler3D: 0x8b5f, samplerCube: 0x8b60, sampler2DShadow: 0x8b62, sampler2DArray: 0x8dc1, isampler2D: 0x8dca, usampler2D: 0x8dd2 };

/** The uniforms a linked program's active texts declare at global scope, as getActiveUniform gives them ({ name, type, size }; structs left out). */
export function activeUniforms(texts) {
  const seen = new Map();
  for (const t of texts) {
    let depth = 0;
    for (const line of preprocess(t).split('\n')) {
      if (depth === 0) {
        const m = line.match(/^\s*uniform\s+(?:(?:highp|mediump|lowp)\s+)?(\w+)\s+(\w+)\s*(?:\[\s*(\d+)\s*\])?\s*;/);
        if (m && GL_TYPES[m[1]] && !seen.has(m[2])) seen.set(m[2], { name: m[3] ? `${m[2]}[0]` : m[2], type: GL_TYPES[m[1]], size: m[3] ? +m[3] : 1 });
      }
      depth += (line.match(/\{/g) ?? []).length - (line.match(/\}/g) ?? []).length;
    }
  }
  return [...seen.values()];
}

/**
 * The stand-in. extensions: what it has. active: its programs report the uniforms their texts declare (activeUniforms) and
 * every draw is recorded in `draws`: { program (its texts), samplers: { name: { unit, texture } } } (the texture: the GL
 * object bound to that unit's 2D target at the draw; three's texture by renderer.properties.get(t).__webglTexture).
 */
export function glStandIn({ extensions = ['EXT_color_buffer_float', 'EXT_color_buffer_half_float', 'OES_texture_float_linear', 'KHR_parallel_shader_compile'], active = false } = {}) {
  globalThis.WebGL2RenderingContext ??= class WebGL2RenderingContext {};
  const sources = [];
  const draws = [];
  const base = Object.create(globalThis.WebGL2RenderingContext.prototype);
  let unit = 0, used = null, texN = 0;
  const bound = new Map(); // unit → texture
  const drawNow = () => {
    if (!active || !used) return;
    const samplers = {};
    for (const [name, v] of used.ints) if (used.samplers.has(name)) samplers[name] = { unit: v, texture: bound.get(v) ?? null };
    draws.push({ program: used, samplers });
  };
  const live = active
    ? {
        attachShader: (pr, sh) => (pr.shaders ??= []).push(sh),
        linkProgram(pr) {
          pr.uniforms = activeUniforms((pr.shaders ?? []).map((s) => s.src ?? ''));
          pr.samplers = new Set(pr.uniforms.filter((u) => [0x8b5e, 0x8b5f, 0x8b60, 0x8b62, 0x8dc1, 0x8dca, 0x8dd2].includes(u.type)).map((u) => u.name));
          pr.ints = new Map();
        },
        getActiveUniform: (pr, i) => pr.uniforms?.[i] ?? null,
        getUniformLocation: (pr, name) => ({ pr, name }),
        useProgram: (pr) => (used = pr),
        activeTexture: (u) => (unit = u - num('TEXTURE0')),
        bindTexture: (target, t) => target === num('TEXTURE_2D') && bound.set(unit, t),
        uniform1i: (loc, v) => loc?.pr.ints.set(loc.name, v),
        drawElements: drawNow,
        drawArrays: drawNow,
        drawElementsInstanced: drawNow,
        drawArraysInstanced: drawNow,
        createTexture: () => ({ id: ++texN }),
      }
    : {};
  const fns = {
    getParameter(p) {
      const v = PARAMS[NAMES.get(p)];
      if (typeof v === 'string' && NUMS.has(v)) return NUMS.get(v);
      return v ?? 0;
    },
    getExtension: (n) => (extensions.includes(n) ? new Proxy({}, { get: (t, k) => (typeof k === 'string' && /^[A-Z0-9_]+$/.test(k) ? num(k) : undefined) }) : null),
    getSupportedExtensions: () => extensions,
    getContextAttributes: () => ({ alpha: true, antialias: false, depth: true, stencil: false, premultipliedAlpha: true, preserveDrawingBuffer: false }),
    getShaderPrecisionFormat: () => ({ precision: 23, rangeMin: 127, rangeMax: 127 }),
    isContextLost: () => false,
    createShader: (type) => ({ type }),
    shaderSource(sh, src) {
      sh.src = src;
      sources.push({ type: sh.type === num('VERTEX_SHADER') ? 'vertex' : 'fragment', src });
    },
    getShaderParameter: (sh, p) => (p === num('SHADER_TYPE') ? sh.type : true),
    getShaderInfoLog: () => '',
    getShaderSource: (sh) => sh.src,
    createProgram: () => ({}),
    getProgramParameter: (pr, p) => (p === num('ACTIVE_UNIFORMS') ? (active ? pr.uniforms?.length ?? 0 : 0) : p === num('ACTIVE_ATTRIBUTES') ? 0 : true),
    getProgramInfoLog: () => '',
    checkFramebufferStatus: () => num('FRAMEBUFFER_COMPLETE'),
    getError: () => 0,
    getAttribLocation: () => -1,
    getUniformLocation: () => null,
    createTexture: () => ({}),
    createBuffer: () => ({}),
    createFramebuffer: () => ({}),
    createRenderbuffer: () => ({}),
    createVertexArray: () => ({}),
    fenceSync: () => ({}),
    clientWaitSync: () => num('ALREADY_SIGNALED'),
    ...live,
  };
  const gl = new Proxy(base, {
    get(t, k) {
      if (k in t) return t[k];
      if (typeof k !== 'string') return undefined;
      if (k in fns) return fns[k];
      if (/^[A-Z0-9_]+$/.test(k)) return num(k);
      if (k === 'drawingBufferWidth' || k === 'drawingBufferHeight') return 1;
      if (k === 'canvas') return null;
      return () => undefined;
    },
    set(t, k, v) {
      t[k] = v;
      return true;
    },
  });
  NAMES.set(0, 'NONE');
  return { gl, sources, draws };
}

/** A canvas for the renderer (no DOM). */
export const canvasStandIn = () => ({ width: 1, height: 1, style: {}, addEventListener() {}, removeEventListener() {}, getContext: () => null });

// ---- a GLSL preprocessor (the subset three's programs use) ----

function evalIf(expr, defs) {
  let e = expr.replace(/defined\s*\(\s*(\w+)\s*\)/g, (m, n) => (defs.has(n) ? '1' : '0')).replace(/defined\s+(\w+)/g, (m, n) => (defs.has(n) ? '1' : '0'));
  // macros by their values (a few rounds), unknown names 0
  for (let i = 0; i < 4; i++) e = e.replace(/\b[A-Za-z_]\w*\b/g, (n) => (defs.has(n) ? defs.get(n) || '1' : '0'));
  if (!/^[\d\s.()+\-*/%<>=!&|]*$/.test(e)) throw new Error(`#if ${expr} → ${e}`);
  // eslint-disable-next-line no-new-func
  return !!Function(`return (${e});`)();
}

/** src's active text: directives evaluated (#define with no arguments kept as values; function-like ones dropped), comments gone. */
export function preprocess(src) {
  const text = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  const defs = new Map();
  const stack = []; // { on, taken, parent }
  const out = [];
  const on = () => stack.every((s) => s.on);
  for (const raw of text.split('\n')) {
    const l = raw.trim();
    const d = l.match(/^#\s*(\w+)\s*(.*)$/);
    if (!d) {
      if (on()) out.push(raw);
      continue;
    }
    const [, k, rest] = d;
    if (k === 'ifdef' || k === 'ifndef' || k === 'if') {
      const parentOn = on();
      let v = false;
      if (parentOn) v = k === 'ifdef' ? defs.has(rest.trim()) : k === 'ifndef' ? !defs.has(rest.trim()) : evalIf(rest, defs);
      stack.push({ on: parentOn && v, taken: v, parentOn });
    } else if (k === 'elif') {
      const s = stack.at(-1);
      const v = s.parentOn && !s.taken && evalIf(rest, defs);
      s.on = v;
      s.taken ||= v;
    } else if (k === 'else') {
      const s = stack.at(-1);
      s.on = s.parentOn && !s.taken;
      s.taken = true;
    } else if (k === 'endif') stack.pop();
    else if (!on()) continue;
    else if (k === 'define') {
      const m = rest.match(/^(\w+)(\([^)]*\))?\s*(.*)$/);
      if (m && !m[2]) defs.set(m[1], m[3].trim());
      else if (m) defs.set(m[1], '1');
      out.push(raw);
    } else if (k === 'undef') {
      defs.delete(rest.trim());
      out.push(raw);
    } else out.push(raw);
  }
  if (stack.length) throw new Error('unbalanced #if');
  return out.join('\n');
}

const ROWS = { float: [1, 1], int: [1, 1], uint: [1, 1], vec2: [1, 2], ivec2: [1, 2], vec3: [1, 3], ivec3: [1, 3], vec4: [1, 4], ivec4: [1, 4], mat2: [2, 2], mat3: [3, 3], mat4: [4, 4] };

/**
 * The vertex outputs (varyings) at global scope of an active text (preprocess first): [{ type, name, n }] (n: array size).
 * `#define varying out` honoured.
 */
export function varyingsOf(active) {
  const list = [];
  const varyingIsOut = /#\s*define\s+varying\s+out/.test(active);
  let depth = 0;
  for (const line of active.split('\n')) {
    if (depth === 0) {
      const re = new RegExp(`^\\s*(?:(?:flat|smooth|centroid|invariant)\\s+)*(?:out${varyingIsOut ? '|varying' : ''})\\s+(?:(?:highp|mediump|lowp)\\s+)?(\\w+)\\s+([^;]+);`);
      const m = line.match(re);
      if (m) for (const part of m[2].split(',')) {
        const a = part.trim().match(/^(\w+)\s*(?:\[\s*(\d+)\s*\])?/);
        if (a) list.push({ type: m[1], name: a[1], n: a[2] ? +a[2] : 1 });
      }
    }
    depth += (line.match(/\{/g) ?? []).length - (line.match(/\}/g) ?? []).length;
  }
  return list;
}

/** The rows the varyings take by GLSL ES 1.00 appendix A's packing (columns of 4): an estimate of the registers used. */
export function varyingRows(vars) {
  let rows = 0;
  let two = 0; // vec2s waiting for a partner
  let ones = 0; // floats
  let three = 0; // vec3 rows, each with one column free
  for (const v of vars) {
    const [r, c] = ROWS[v.type] ?? [1, 4];
    for (let i = 0; i < v.n; i++) {
      if (c >= 4 || r > 1) rows += r;
      else if (c === 3) three++;
      else if (c === 2) two++;
      else ones++;
    }
  }
  rows += three;
  const free3 = three; // floats into the vec3 rows' free column
  ones = Math.max(0, ones - free3);
  rows += Math.ceil(two / 2);
  const freeHalf = two % 2 ? 2 : 0;
  ones = Math.max(0, ones - freeHalf);
  rows += Math.ceil(ones / 4);
  return rows;
}
