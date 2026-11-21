import * as THREE from 'three';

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

/**
 * The scanned sets of the named layers (all in the manifest when names is null): a Map
 * layer name -> { albedo, nh, arm (THREE.Texture), tile, mean (linear rgb) }. A set that fails
 * to load is left out (its layer bakes procedurally).
 */
export async function loadScans(names = null) {
  const out = new Map();
  // (?scans=0: the procedural library only, to compare)
  if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('scans') === '0') return out;
  const m = await scanManifest();
  await Promise.all(
    Object.entries(m)
      .filter(([n]) => !names || names.includes(n))
      .map(async ([n, e]) => {
        try {
          const [albedo, nh, arm] = await Promise.all([tex(`${SCAN_BASE}${n}/albedo.jpg`, true), tex(`${SCAN_BASE}${n}/nh.jpg`, false), tex(`${SCAN_BASE}${n}/arm.jpg`, false)]);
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
 * metalness. uKeep: how much of the scan's own hue stays (0: all the layer's).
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
varying vec2 vUv;
void main() {
  vec4 nh = texture2D(uNH, vUv);
  vec4 arm = texture2D(uARM, vUv);
#if PASS == 0
  vec3 a = texture2D(uAlb, vUv).rgb;
  const vec3 LUM = vec3(0.2126, 0.7152, 0.0722);
  vec3 perC = uBase / max(uMean, vec3(0.002));
  float perL = dot(uBase, LUM) / max(dot(uMean, LUM), 0.002);
  a *= mix(perC, vec3(perL), uKeep);
  // (the scan's occlusion in the albedo, partly: the runtime adds its own from the height)
  a *= mix(1.0, arm.r, uAO);
  gl_FragColor = vec4(clamp(a, 0.0, 1.0), nh.b);
#else
  vec2 n = nh.rg * 2.0 - 1.0;
  gl_FragColor = vec4(n * 0.5 + 0.5, clamp(arm.g, 0.02, 1.0), arm.b);
#endif
}`;
