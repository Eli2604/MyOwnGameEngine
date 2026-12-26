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
