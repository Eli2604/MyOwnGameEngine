import * as THREE from 'three';
import PIPE from '../files/rules/modelPipeline.json' with { type: 'json' };

/**
 * Scanned CC0 PBR sets (Poly Haven, ambientCG) for the material library's main layers
 * (render/pbr.js): rock, bark, the forest floor, grass, sand, planks, plaster, brick, concrete,
 * asphalt, cobbles, rusty iron, rope, canvas... Fetched and packed by scripts/fetch-textures.mjs
 * into assets/textures/<layer>/ (albedo.jpg; nh.jpg: normal xy + height; arm.jpg: occlusion,
 * roughness, metalness), listed in assets/textures/manifest.json with each set's source, real
 * size (metres a tile) and mean albedo.
 *
 * At the bake (render/pbr.js bakePBR) a scanned layer is copied into the texture arrays by one
 * small shared program (SCAN_FRAG) instead of its procedural one: no compile of its own, so the
 * bake is mostly loading images. The procedural layer stays the fallback: a set missing (no file,
 * no server, a test in node) bakes as before. The copy matches the scan's mean colour to the
 * layer's (PBR_LAYERS base: a voxel's colour is measured against it), keeping a little of the
 * scan's own hue; the runtime's hex tiling and large-scale variation break up the repeat.
 *
 * Texture rungs by tier (FEAT-330, the AAA plan's A8; src/files/rules/modelPipeline.json textures): the repo keeps
 * the 1K files; a larger file (2K, 4K) only where a tier's tex asks for it, listed in the manifest under the layer's
 * rungs ({ "2048": { "albedo": "albedo-2k.webp", … } }), WebP only where the browser decodes it. scanRung picks it.
 */

export const SCAN_BASE = (() => {
  try {
    return new URL('../../assets/textures/', import.meta.url).href;
  } catch {
    return null;
  }
})();

let manifest = null;
/** The manifest ({ layer: { src, url, tile, mean } }), or {} without one. */
export function scanManifest() {
  if (!manifest)
    manifest =
      SCAN_BASE && typeof fetch === 'function' && typeof document !== 'undefined'
        ? fetch(SCAN_BASE + 'manifest.json')
            .then((r) => (r.ok ? r.json() : {}))
            .catch(() => ({}))
        : Promise.resolve({});
  return manifest;
}

const cache = new Map();
function tex(url, srgb) {
  if (!cache.has(url))
    cache.set(
      url,
      new THREE.TextureLoader().loadAsync(url).then((t) => {
        t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.minFilter = THREE.LinearMipmapLinearFilter;
        t.generateMipmaps = true;
        return t;
      }),
    );
  return cache.get(url);
}

/** Does this browser decode WebP (a canvas that writes it reads it; node and old browsers: no)? Asked once. */
let webp = null;
export function webpDecodes() {
  if (webp === null) {
    try {
      webp = typeof document !== 'undefined' && document.createElement('canvas').toDataURL('image/webp').startsWith('data:image/webp');
    } catch {
      webp = false;
    }
  }
  return webp;
}

/**
 * The file of a set's map (albedo, nh, arm) for a tier's texture size (render/quality.js tex): the largest of its
 * rungs (the manifest entry's rungs: { "2048": { map: file } }) above the repo's size that the size asks for (not more),
 * a WebP one only where it decodes; else the repo's file (map.jpg).
 */
export function scanRung(map, size, entry, { webp: canWebp = webpDecodes(), repoSize = PIPE.textures?.repoSize ?? 1024 } = {}) {
  const R = entry?.rungs;
  const own = `${map}.jpg`;
  if (!R || !(size > repoSize)) return own;
  const ok = (f) => typeof f === 'string' && (canWebp || !/\.webp$/i.test(f));
  const sizes = Object.keys(R).map(Number).filter((n) => n > repoSize && n <= size && ok(R[n]?.[map])).sort((a, b) => b - a);
  return sizes.length ? R[sizes[0]][map] : own;
}

/**
 * The scanned sets of the named layers (all in the manifest when names is null), each map at the rung for size (a
 * tier's tex: scanRung): a Map
 * layer name -> { albedo, nh, arm (THREE.Texture), tile, mean (linear rgb) }. A set that fails
 * to load is left out (its layer bakes procedurally).
 */
export async function loadScans(names = null, { size = PIPE.textures?.repoSize ?? 1024 } = {}) {
  const out = new Map();
  // (?scans=0: the procedural library only, to compare)
  if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('scans') === '0') return out;
  const m = await scanManifest();
  await Promise.all(
    Object.entries(m)
      .filter(([n]) => !names || names.includes(n))
      .map(async ([n, e]) => {
        try {
          // (each map at the rung the tier's size asks for: the 1K file unless a larger one is listed, FEAT-330)
          const at = (map) => `${SCAN_BASE}${n}/${scanRung(map, size, e)}`;
          const [albedo, nh, arm] = await Promise.all([tex(at('albedo'), true), tex(at('nh'), false), tex(at('arm'), false)]);
          out.set(n, { albedo, nh, arm, tile: e.tile, mean: e.mean });
        } catch {
          /* the procedural layer stands in */
        }
      }),
  );
  return out;
}

/**
 * Free the sources' GPU copies once baked into the arrays (the images stay, in case the arrays
 * are made again at another size: then they are uploaded again).
 */
export function disposeScans(scans) {
  for (const s of scans.values()) for (const t of [s.albedo, s.nh, s.arm]) t.dispose();
}

/**
 * The copy into the arrays (render/pbr.js's bake, the same vertex shader): PASS 0 writes
 * albedo (linear, matched to the layer's mean) + height, PASS 1 the normal's xy, roughness and
 * metalness. uKeep: how much of the scan's own hue stays (0: all the layer's). uFlat (the layer's
 * flat, render/pbr.js): the scan's light and dark, its height and its normal's tilt over a few
 * tenths of the tile taken out toward the whole scan's (a sand scan's dimples and damp blotches
 * made a lattice of dark smudges where it repeats); its grains, pebbles and shells kept, the
 * runtime's large-scale variation giving the broad changes instead. uCalm (the layer's calm): its
 * light and dark drawn in toward the layer's mean, its relief and normal's tilt with them (the
 * concrete's scan, a weathered floor's, pitted and blotched: on walls and pillars it was rock).
 */
export const SCAN_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uAlb;
uniform sampler2D uNH;
uniform sampler2D uARM;
uniform vec3 uBase;
uniform vec3 uMean;
uniform float uKeep;
uniform float uAO;
uniform float uFlat;
uniform float uCalm;
varying vec2 vUv;
const vec3 LUM = vec3(0.2126, 0.7152, 0.0722);
// a scan over a few tenths of its tile (a blur of a coarse mip level, wrapping as it tiles)
vec4 lowOf(sampler2D t, vec2 uv) {
  vec4 s = vec4(0.0);
  for (int i = -2; i <= 2; i++)
    for (int j = -2; j <= 2; j++) s += textureLod(t, uv + vec2(float(i), float(j)) * 0.045, 4.0);
  return s / 25.0;
}
void main() {
  vec4 nh = texture2D(uNH, vUv);
  vec4 arm = texture2D(uARM, vUv);
#if PASS == 0
  vec3 a = texture2D(uAlb, vUv).rgb;
  vec3 perC = uBase / max(uMean, vec3(0.002));
  float perL = dot(uBase, LUM) / max(dot(uMean, LUM), 0.002);
  a *= mix(perC, vec3(perL), uKeep);
  // (the scan's occlusion in the albedo, partly: the runtime adds its own from the height)
  a *= mix(1.0, arm.r, uAO);
  float h = nh.b;
  if (uFlat > 0.0) {
    float lo = dot(lowOf(uAlb, vUv).rgb, LUM) * mix(1.0, lowOf(uARM, vUv).r, uAO);
    float all = dot(textureLod(uAlb, vec2(0.5), 12.0).rgb, LUM) * mix(1.0, textureLod(uARM, vec2(0.5), 12.0).r, uAO);
    a *= mix(1.0, clamp(all / max(lo, 1e-3), 0.6, 1.7), uFlat);
    h = clamp(h - (lowOf(uNH, vUv).b - textureLod(uNH, vec2(0.5), 12.0).b) * uFlat, 0.0, 1.0);
  }
  if (uCalm > 0.0) {
    // (its light and dark drawn in toward the layer's mean, its hue kept; its relief with them)
    float l = dot(a, LUM);
    float lm = dot(uBase, LUM) * mix(1.0, textureLod(uARM, vec2(0.5), 12.0).r, uAO);
    a *= mix(1.0, clamp(lm / max(l, 1e-3), 0.5, 2.0), uCalm);
    // (its pits and pores shallower: the runtime darkens what lies low as dirt in the crevices)
    h = mix(h, 0.6, uCalm);
  }
  gl_FragColor = vec4(clamp(a, 0.0, 1.0), h);
#else
  vec2 n = nh.rg * 2.0 - 1.0;
  if (uFlat > 0.0) n -= (lowOf(uNH, vUv).rg * 2.0 - 1.0) * uFlat;
  n *= 1.0 - 0.6 * uCalm;
  gl_FragColor = vec4(n * 0.5 + 0.5, clamp(arm.g, 0.02, 1.0), arm.b);
#endif
}`;
