import * as THREE from 'three';

/**
 * Shader patches chained (PLAN3 EA; docs/engine/engine-audit.md §10, stability hazard 8).
 *
 * `material.onBeforeCompile = fn` replaced whatever patch the material had: a material patched by
 * two modules (the PBR library's triplanar and the rain's wetness, a hull's foam and its damage)
 * silently lost the first. And three.js tells programs apart by `customProgramCacheKey()`, by default
 * the text of onBeforeCompile: two materials alike but for their patches must not share a program.
 *
 *   patchShader(material, name, fn)   // fn(shader, renderer), `this` the material, as onBeforeCompile
 *
 * adds fn to the material's patches (run in the order added; a patch of the same name is replaced,
 * not run twice) and gives the material one onBeforeCompile that runs them all, and a
 * customProgramCacheKey made of the material's own key (one it is given, before or after) and its
 * patches' names and sources: a program for each set of patches, shared by the materials that have
 * the same. `patchesOf(material)` lists the names.
 */
/**
 * A number as GLSL float text at digits decimals, the same value toFixed gives in its fewest characters (no trailing
 * zeros, no leading 0; always a float literal): 0.50000 → .5, 1.00000 → 1., -0.25000 → -.25. glslVec: a vecN of them.
 * (The tables laid into the figure's program, WP-FIX11: their padding was ~1 k of its fragment text.)
 */
export const glslNum = (x, digits = 5) => (+x).toFixed(digits).replace(/0+$/, '').replace(/^(-?)0\.(?=\d)/, '$1.');
export const glslVec = (a, digits = 5) => `vec${a.length}(${a.map((x) => glslNum(x, digits)).join(',')})`;
/**
 * (WP-OPCOMPILE) GLSL left out of the figure's far program (operator/shader.js makeOperatorFarHeadMaterial: its #define
 * OP_FAR): what the far rung never draws (an id or a region its head has not, a switch its rung has off, detail its
 * distance fades to its mean). The close program's text the same once the preprocessor has run: OP_FAR is not defined there.
 * notFar(s) the text dropped on the far program; farElse(s, far) s there, far in its place on the far program.
 */
export const notFar = (s) => `\n#ifndef OP_FAR\n${s}\n#endif\n`;
export const farElse = (s, far) => `\n#ifndef OP_FAR\n${s}\n#else\n${far}\n#endif\n`;
/**
 * (WP-OPCOMPILE2) GLSL left out of the figure's near program (operator/shader.js makeOperatorNearMaterial: its #define OP_NEAR,
 * the close program's text without what the near rung and further never draw: the skin's fine detail (uSkM.z 3 only at the
 * close rung: pores, the lips' texture, pimples, warts, face scars), the goosebumps (uSkM.w, the close rung only), the hands'
 * fine relief (uHd.w 2, hands.json lod.skin 0), the simulated tears and sweat (faceTears.js: their slots cleared off the close
 * rung). The same pixels at the near rung: each of these is off there by its uniform. notNear(s) dropped on the near program,
 * nearElse(s, near) near in its place there.
 */
export const notNear = (s) => `\n#ifndef OP_NEAR\n${s}\n#endif\n`;
export const nearElse = (s, near) => `\n#ifndef OP_NEAR\n${s}\n#else\n${near}\n#endif\n`;
/**
 * (WP-OPCOMPILE) The far program's text with its notFar parts resolved before the driver has it (the far side of each
 * `#ifndef OP_FAR` kept, the rest dropped; directives nested in one kept balanced): the text it is handed the far program's
 * own, not the close program's with most of it switched off. (WP-OPCOMPILE2: name another define, 'OP_NEAR', for the near
 * program's: resolveNear.)
 */
export function resolveFar(s, name = 'OP_FAR') {
  const lines = s.split('\n'), out = [], stack = []; // { own: an OP_FAR block, keep: whether its lines are kept now }
  const keep = () => stack.every((b) => b.keep);
  for (const l of lines) {
    const d = l.trim().match(/^#\s*(ifndef|ifdef|if|else|elif|endif)\b\s*(.*)$/);
    if (!d) {
      if (keep()) out.push(l);
      continue;
    }
    const [, k, rest] = d;
    if ((k === 'ifndef' || k === 'ifdef') && rest.trim() === name) stack.push({ own: true, keep: k === 'ifdef' });
    else if (k === 'ifndef' || k === 'ifdef' || k === 'if') {
      stack.push({ own: false, keep: true });
      if (keep()) out.push(l);
    } else if (k === 'else' && stack.at(-1)?.own) stack.at(-1).keep = !stack.at(-1).keep;
    else if (k === 'endif' && stack.at(-1)?.own) stack.pop();
    else {
      if (k === 'endif') stack.pop();
      if (keep() || (k === 'endif' && stack.every((b) => b.keep))) out.push(l);
    }
  }
  if (stack.length) throw new Error('shaderPatch resolveFar: unbalanced #if');
  return out.join('\n');
}
export const resolveNear = (s) => resolveFar(s, 'OP_NEAR');
/**
 * (WP-OPCOMPILE3) Loops kept loops on D3D: FXC (behind ANGLE) unrolls a loop whose count it can work out (its body written
 * out each turn, every call in it inlined each time): the figure's make-up spots (18 turns), tears and sweat (27 each),
 * scars (6), the hand's hair (18). Each `for(int i=A;i<B;i++)` (<=, i+=n) with number bounds and at least minTrips turns
 * gets its bound plus `zero`, an int uniform that is always 0 (the compiler cannot count it): the same turns, the same
 * values, one copy of the body. Not a loop whose body indexes a sampler array (that needs a constant index). → { text,
 * count }.
 */
const LOOP_HEAD = /for\s*\(\s*int\s+(\w+)\s*=\s*(-?\d+)\s*;\s*(\w+)\s*(<=|<)\s*(-?\d+)\s*;\s*(\w+)\s*(\+\+|\+=\s*\d+)\s*\)/g;
export function uniformBounds(s, zero, minTrips = 2) {
  let count = 0;
  const text = s.replace(LOOP_HEAD, (m, v, a, v2, op, b, v3, inc, at) => {
    if (v2 !== v || v3 !== v) return m;
    const step = inc === '++' ? 1 : +inc.replace(/\D/g, '');
    const trips = Math.max(0, Math.ceil((+b - +a + (op === '<=' ? 1 : 0)) / step));
    if (trips < minTrips) return m;
    // (the body: a sampler array indexed in it keeps the loop as it is)
    let i = at + m.length;
    while (/\s/.test(s[i])) i++;
    let j = i;
    if (s[i] === '{') for (let d = 0; j < s.length; j++) { if (s[j] === '{') d++; else if (s[j] === '}' && --d === 0) break; }
    else j = s.indexOf(';', i);
    if (/\b\w*(?:Map|Tex|Sh)\s*\[/.test(s.slice(i, j))) return m;
    count++;
    return `for(int ${v}=${a};${v}${op}${b}+${zero};${v}${inc})`;
  });
  return { text, count };
}
/**
 * (WP-OPCOMPILE) The far program's noise octaves that its distance fades to their mean, written as that mean: each call of
 * the figure's band-limited noise (operator/shader.js vA(p, f), vQ(q, f): .5 where aF(f) is 0; aF(f) itself 0) whose
 * frequency f (cycles a metre, a number in the text) is at least `freq`, the frequency whose cells are under a third of a
 * pixel (aF: 1 - smoothstep(.15, .45, gFw f)) at the far rung's nearest on the largest screen (src/files/rules/shaderCompile.json
 * far.fadeFreq). The same pixels there, the call's inlined noise gone from the text. → the text and how many calls it wrote out.
 */
export function fadeFar(s, freq) {
  let out = '', i = 0, n = 0;
  const re = /\b(vA|vQ|aF)\(/g;
  for (let m; (m = re.exec(s)); ) {
    // (a declaration, `float vQ(vec3 q,float f)`: its last argument is not a number, left as it is)
    let d = 0, j = m.index + m[1].length, last = j + 1;
    for (; j < s.length; j++) {
      const c = s[j];
      if (c === '(') d++;
      else if (c === ')' && --d === 0) break;
      else if (c === ',' && d === 1) last = j + 1;
    }
    const arg = s.slice(last, j).trim();
    if (!/^(?:\d+\.?\d*|\.\d+)$/.test(arg) || +arg < freq) continue;
    out += s.slice(i, m.index) + (m[1] === 'aF' ? '0.' : '.5');
    i = j + 1;
    re.lastIndex = i;
    n++;
  }
  return { text: out + s.slice(i), n };
}

/**
 * (WP-OPCOMPILE2) The near program's statements that are off at its rung written out of its text: each `if(cond)` whose
 * condition starts with one of `heads` (a statement or a block after it; never one with an else, which throws), and each
 * [from, to] of `swaps` (found at least once) put as `to`. → { text, n: the ifs cut, counts: per head }. A head found
 * nowhere throws (the text it cuts has changed: its anchor moved).
 */
export function cutIfs(s, heads, swaps = []) {
  const counts = Object.fromEntries(heads.map((h) => [h, 0]));
  for (const [a, b] of swaps) {
    if (!s.includes(a)) throw new Error(`shaderPatch cutIfs: ${a.slice(0, 60)} not found`);
    s = s.split(a).join(b);
  }
  let out = '', i = 0, n = 0;
  const re = /\bif\s*\(/g;
  for (let m; (m = re.exec(s)); ) {
    const c0 = s.indexOf('(', m.index) + 1;
    let d = 1, j = c0;
    for (; j < s.length && d; j++) d += s[j] === '(' ? 1 : s[j] === ')' ? -1 : 0;
    const cond = s.slice(c0, j - 1).replace(/\s+/g, '');
    const h = heads.find((x) => cond.startsWith(x));
    if (!h) continue;
    // (its body: a block, or one statement to its ;)
    let k = j;
    while (/\s/.test(s[k])) k++;
    let e;
    if (s[k] === '{') {
      let b = 0;
      for (e = k; e < s.length; e++) if (s[e] === '{') b++;
      else if (s[e] === '}' && --b === 0) break;
      e++;
    } else {
      let b = 0;
      for (e = k; e < s.length; e++) if (s[e] === '(' || s[e] === '{') b++;
      else if (s[e] === ')' || s[e] === '}') b--;
      else if (s[e] === ';' && b <= 0) break;
      e++;
    }
    if (/^\s*else\b/.test(s.slice(e))) throw new Error(`shaderPatch cutIfs: if(${cond.slice(0, 40)}) has an else`);
    out += s.slice(i, m.index);
    i = e;
    re.lastIndex = e;
    counts[h]++;
    n++;
  }
  for (const h of heads) if (!counts[h]) throw new Error(`shaderPatch cutIfs: no if(${h}...) found`);
  return { text: out + s.slice(i), n, counts };
}

const PATCHES = new WeakMap();
const KEYS = new Map(); // (a patch's source -> a short key: the source itself would make every program's key as long)
const defaultKey = THREE.Material.prototype.customProgramCacheKey;

function keyOf(fn) {
  const src = String(fn);
  let k = KEYS.get(src);
  if (k === undefined) {
    let h = 2166136261;
    for (let i = 0; i < src.length; i++) h = Math.imul(h ^ src.charCodeAt(i), 16777619);
    k = (h >>> 0).toString(36) + src.length.toString(36);
    KEYS.set(src, k);
  }
  return k;
}

function runPatches(shader, renderer) {
  for (const p of PATCHES.get(this) ?? []) p.fn.call(this, shader, renderer);
}

export function patchShader(m, name, fn) {
  if (!m || typeof fn !== 'function') return m;
  let list = PATCHES.get(m);
  if (!list) {
    list = [];
    PATCHES.set(m, list);
    // (a patch assigned the old way before this one: kept, the first of the chain)
    const had = m.onBeforeCompile;
    if (typeof had === 'function' && had !== THREE.Material.prototype.onBeforeCompile && had !== runPatches) list.push({ name: 'own', fn: had, key: keyOf(had) });
    m.onBeforeCompile = runPatches;
    // the program's key: the material's own (given before or after this) and its patches'
    let own = Object.prototype.hasOwnProperty.call(m, 'customProgramCacheKey') ? m.customProgramCacheKey : null;
    Object.defineProperty(m, 'customProgramCacheKey', {
      configurable: true,
      get: () =>
        function () {
          const base = own ? own.call(this) : '';
          return `${base}|${list.map((p) => `${p.name}:${p.key}`).join(',')}`;
        },
      set: (f) => {
        own = f === defaultKey ? null : f;
      },
    });
  }
  const p = { name, fn, key: keyOf(fn) };
  const i = list.findIndex((q) => q.name === name);
  if (i >= 0) list[i] = p;
  else list.push(p);
  return m;
}

/** The names of a material's patches, in the order they run. */
export function patchesOf(m) {
  return (PATCHES.get(m) ?? []).map((p) => p.name);
}

/** The patches of one material put on another (a clone: three's clone drops them), in their order. */
export function copyPatches(from, to) {
  for (const p of PATCHES.get(from) ?? []) patchShader(to, p.name, p.fn);
  return to;
}
