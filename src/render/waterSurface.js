import * as THREE from 'three';
import { MATERIALS, MAT } from '../sim/materials.js';
import { WATER_GLSL, WATER_SURFACE_GLSL, WAKE_GLSL, DRY_GLSL, DRY_MAX, DRY_NX, DRY_NY, waterColour, waterSettings, SWASH, swashReach } from './waterOptics.js';
import { SWASH_GLSL } from './oceanShore.js';
import { patchShader } from './shaderPatch.js';
import { smallWaterFlow, useSmallWater } from './smallWater.js';
import { nearestStation } from '../sim/river.js';
import { RAMPED_M } from '../sim/groundRamp.js';
import { F_GROUND } from '../sim/world.js';
import HORIZON from '../files/rules/horizon.json' with { type: 'json' };

/** A pond's sheet (AAA-6): how far it is carried under its bank, its least murk (src/files/rules/horizon.json pond). */
export const POND = HORIZON.pond;
/** Per material id: 1 where it is a tree's crown (horizon.json pond.canopy: leaves, needles, twigs), which the sky's light and the rain pass through to the water under it. */
export const CANOPY_M = Uint8Array.from(MATERIALS, (m) => (POND.canopy.includes(m.name) ? 1 : 0));
/**
 * The top of what stands in a column under any crown over it (its voxel's y; -1: nothing): a tree's leaves
 * reaching over a pond's edge are not its surface. Under them the water's sheet stopped at the first leaf (the column
 * not water), the water's voxels drawn as an opaque slab (render/voxels.js waterTops): the near-left wedge of the
 * bench's teaser-pond, AAA-6.
 */
export function topUnderCanopy(w, cx, cz) {
  const { nx, ny, mat, colTop } = w;
  let y = colTop[cx + nx * cz];
  while (y >= 0) {
    const m = mat[cx + nx * (y + ny * cz)];
    if (m && !CANOPY_M[m]) break;
    y--;
  }
  return y;
}

/**
 * The water's light, shared by everything drawn in or under it (render/waterOptics.js has the
 * optics): the sun (its direction, colour and strength, for the glitter on the waves and the
 * caustics on the floor), the water's clarity, turbidity, grease and turbulence (the weather's
 * settings), the time; and for floors under the sea: its level, its depth map, a ship's hole.
 *
 *  - addUnderwater(shader, P): a floor under the sea (the island group's, the voxels) seen
 *    through the water: red going first, the deep water's colour in front, caustics in the shallows.
 *  - InlandWaterRenderer: the surface of ponds, lakes, streams, rivers, canals and races (voxel water; the one
 *    small-water shader, render/smallWater.js, with the ground's sheet): the colour of the water over its bed per
 *    column (waterColour), ripples, carried along its water path's flow where it runs, the scene or the sky mirrored
 *    (Fresnel, render/waterMirror.js), the bed seen bent through it (Snell's law) where the
 *    scene behind the water is there to be seen, the sun's glitter, an oil film's rainbow sheen.
 */
export const WATER_UNIFORMS = {
  uWSunDir: { value: new THREE.Vector3(0.4, 0.8, 0.3) },
  uWSunCol: { value: new THREE.Color(1, 0.95, 0.87) },
  uWSun: { value: 1 },
  uWTime: { value: 0 },
  uWClarity: { value: 0.9 },
  uWTurbid: { value: 0 },
  uWGrease: { value: 0 },
  uWTurb: { value: 0 },
  uWSky: { value: new THREE.Color(0x8fb7dc) },
  uWWind: { value: 0 },
  uWRain: { value: 0 }, // the rain's rings (0..1)
  uWWade: { value: Array.from({ length: 16 }, () => new THREE.Vector4()) }, // people wading: their rings (sim/wading.js)
  // the waves of bodies moving through the water (sim/waterWake.js) and the blood in it (sim/bloodWater.js): render/waterFx.js sets them
  uWWake: { value: null },
  uWWakeBox: { value: new THREE.Vector4(0, 0, 0, 0) },
  uWBlood: { value: null },
  uWBloodBox: { value: new THREE.Vector4(0, 0, 0, 0) },
  // no sea inside an open hull (FEAT-320, sim/hullMask.js; render/waterOptics.js DRY_GLSL): render/waterFx.js sets them
  uWDry: { value: Array.from({ length: DRY_MAX }, () => new THREE.Matrix4()) },
  uWDryBox: { value: Array.from({ length: DRY_MAX }, () => new THREE.Vector4()) },
  uWDryHalf: { value: new Float32Array(DRY_MAX * DRY_NX * DRY_NY) },
  uWDryN: { value: 0 },
  // splashes (sim/cetaceans.js: a dolphin's leap, a whale's breach): their rings and their foam (render/cetaceans.js sets them)
  uWSplash: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) },
  uWSplashW: { value: Array.from({ length: 8 }, () => new THREE.Vector4(1, 1, 1, 0)) },
  uWSplashFoam: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) },
  // a breath's bubbles boiling up (sim/waterBody.js w.bubblePatches, PLAN3 EO): x, z, radius, strength; age, seed, boil, rings (render/bubbles.js sets them)
  uWBubble: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) },
  uWBubbleT: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) },
  // the ground's tremble under still water (sim/shake.js: a tank, a rotor, a blast's wave): x, z, PPV0 (mm/s at 10 m), the ground's loss (1/m) (render/shakeFx.js sets them)
  uWShake: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) },
  // the air blowing hard over the water (sim/airOverWater.js, FEAT-364: a wash, a gust): x, z, reach (m), strength (0..1);
  // uWAirD: the way it blows (x, z), its speed (m/s), 1 out every way from its middle (render/shakeFx.js sets them)
  uWAir: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) },
  uWAirD: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) },
  // the sea, for the floors under it
  uWHasSea: { value: 0 },
  uWSeaLevel: { value: 0 },
  uWDepthTex: { value: null },
  uWDepthBox: { value: new THREE.Vector4(0, 0, 1, 1) },
  uWHole: { value: new THREE.Vector4(0, 0, 0, 0) },
  // a cenote (world/gen/terrain/cenote.js; render/cenote.js sets them: setWaterCenote): its opening (x, z, radius, the rim's
  // height; radius 0: none), the sun's rays in its water (towards the sun, bent by Snell's law; w its strength)
  // and in the air; its flooded passage (the mouth and how wide the cave's reach is; the exit and how far the
  // light of an end carries, m), how dark it is (0: as lit as the rest), 1 where the sun's own light is cut too
  // (a tier without shadows)
  uWCen: { value: new THREE.Vector4(0, 0, 0, 0) },
  uWCenSun: { value: new THREE.Vector4(0, 1, 0, 0) },
  uWCenAir: { value: new THREE.Vector3(0, 1, 0) },
  uWCaveA: { value: new THREE.Vector4(0, 0, 0, 0) },
  uWCaveB: { value: new THREE.Vector4(0, 0, 0, 4) },
  uWCaveOn: { value: new THREE.Vector2(0, 0) },
  // the swash on the shore (render/oceanShore.js SWASH_GLSL): its mean reach over the still sea (m),
  // waves a second (1/Tp), the sheet's depth at most (m), 1 where there is a shore (render/ocean.js);
  // where the waves run to (x, z: the ripple marks' crests across it)
  uWSwash: { value: new THREE.Vector4(0, 1 / SWASH.T, 0.05, 0) },
  uWSwashDir: { value: new THREE.Vector2(0, -1) },
  // the surface's optics (render/waterMirror.js, WATER_SURFACE_GLSL): the scene mirrored at one
  // level (its texture, the matrix into it, the part of it drawn), the scene behind the water
  // (colour and depth) for the refraction, the camera's matrix to find a point in it
  uWMirror: { value: null },
  uWMirrorMat: { value: new THREE.Matrix4() },
  uWMirrorRect: { value: new THREE.Vector4(0, 0, 1, 1) },
  uWMirrorOn: { value: 0 },
  uWMirrorY: { value: 0 },
  uWBehind: { value: null },
  uWBehindDepth: { value: null },
  uWBehindRes: { value: new THREE.Vector2(1, 1) },
  uWBehindZ: { value: 0 },
  uWRefr: { value: 0 },
  uWViewProj: { value: new THREE.Matrix4() },
};

/** The weather's water settings into the shared uniforms. */
export function setWaterWeather(weather) {
  const s = waterSettings(weather);
  const U = WATER_UNIFORMS;
  U.uWClarity.value = s.clarity;
  U.uWTurbid.value = s.turbidity;
  U.uWGrease.value = s.grease;
  U.uWTurb.value = s.turbulence;
  U.uWWind.value = weather.windSpeed ?? 0;
  // (the rain's rings: a drizzle a few, 20 mm/h a surface covered; none when it snows)
  U.uWRain.value = (weather.ambient ?? 10) < 0.5 ? 0 : Math.min(1, Math.sqrt((weather.rain ?? 0) / 20));
  return s;
}

/** The sun as it is now: the direction its light comes from, its colour, its strength (0..~1). */
export function setWaterSun(dir, color, strength) {
  WATER_UNIFORMS.uWSunDir.value.copy(dir).normalize();
  WATER_UNIFORMS.uWSunCol.value.copy(color);
  WATER_UNIFORMS.uWSun.value = Math.max(0, strength);
}

/**
 * The waves for the shore (render/ocean.js setWeather): their height Hs (m), the direction they run
 * to (radians), their period Tp (s): the swash runs up on each (its sheet SWASH.thick deep at most).
 */
export function setWaterSwash(Hs, dir, Tp = SWASH.T) {
  const U = WATER_UNIFORMS;
  U.uWSwash.value.set(swashReach(Hs), 1 / Math.max(1, Tp), swashThickness(Hs), U.uWSwash.value.w);
  U.uWSwashDir.value.set(Math.cos(dir), Math.sin(dir));
}
/** The swash's sheet's depth at most (m) behind its front, for waves Hs high. */
export const swashThickness = (Hs) => Math.min(0.14, 0.03 + 0.05 * Math.max(0, Hs));

/**
 * A cenote for the floors under its water (the voxels: addUnderwater): the sun's patch in its pool (where the
 * caustics dance: what of the opening's disc the rays, bent into the water, carry down), and its flooded
 * passage dark between its two ends. C: world.cenotes' (null: none); sunDir towards the sun; strength 0..1
 * (the clouds, the time of day); noShadows: the tier draws no shadows (the sun's own light cut in the cave too).
 */
export function setWaterCenote(C, sunDir = null, strength = 0, noShadows = false) {
  const U = WATER_UNIFORMS;
  if (!C) {
    U.uWCen.value.set(0, 0, 0, 0);
    U.uWCaveA.value.set(0, 0, 0, 0);
    U.uWCaveOn.value.set(0, 0);
    return;
  }
  U.uWCen.value.set(C.c[0], C.c[2], C.r, C.rim);
  const s = sunDir ?? [0, 1, 0];
  const hz = Math.hypot(s[0], s[2]);
  // (into the water: sin θ' = sin θ / 1.333)
  const k = 1 / 1.333, y = Math.sqrt(Math.max(1e-4, 1 - hz * hz * k * k));
  U.uWCenSun.value.set(s[0] * k, y, s[2] * k, s[1] > 0.02 ? strength : 0);
  U.uWCenAir.value.set(s[0], Math.max(0.02, s[1]), s[2]);
  U.uWCaveA.value.set(C.mouth[0], C.mouth[1], C.mouth[2], C.width * 1.2 + 3.5);
  U.uWCaveB.value.set(C.exit[0], C.exit[1], C.exit[2], Math.max(2.5, C.length * 0.3));
  U.uWCaveOn.value.set(1, noShadows ? 1 : 0);
}

/** The sea (its level, depth map, a ship's hole), or none. */
export function setWaterSea(world, ocean) {
  const U = WATER_UNIFORMS;
  const s = world?.sea && !world.vacuum ? world.sea : null;
  U.uWHasSea.value = s ? 1 : 0;
  if (!s) return;
  U.uWSeaLevel.value = s.level;
  U.uWDepthTex.value = ocean?.uniforms.uDepthTex.value ?? null;
  U.uWDepthBox.value.copy(ocean?.uniforms.uDepthBox.value ?? new THREE.Vector4(0, 0, world.size[0], world.size[2]));
  const [x0, z0, x1, z1] = s.box;
  U.uWHole.value.set(x0, z0, x1, z1);
}

/**
 * Patch a floor's fragment shader: what lies under the sea is seen through the water. P: a
 * GLSL expression for the fragment's world position. voxels: check the depth map (only what is
 * the bottom of open water, not a cellar under the shore).
 *
 * shore (the world's ground: a GLSL condition, true where the fragment is sand): the shore drawn
 * on the ground at the sea's edge (within SWASH.near of the water: the depth map's second channel):
 *  - the swash (its water is the sea's own surface, run up the sand on the same wave:
 *    render/oceanShore.js, render/ocean.js): the sand it just left glossy with the film of water
 *    draining into it and darker, drying to matt in seconds (swLeft: the time since its front went
 *    back down past it, this wave's or the last's); the sand it reaches dark up to a ragged line about
 *    its highest reach, dry and pale above;
 *  - ripple marks on the sand under the shallows and on the wet strand: ridges a hand apart, their
 *    crests along the waves' (across the way they run), forking; in the normal and a little in the
 *    colour (the troughs darker), near the camera only (they would shimmer far off).
 */
export function addUnderwater(shader, P, { voxels = false, shore = null, wet = null } = {}) {
  Object.assign(shader.uniforms, WATER_UNIFORMS);
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>
uniform float uWHasSea, uWSeaLevel;
uniform sampler2D uWDepthTex;
uniform vec4 uWDepthBox, uWHole${shore ? ', uWSwash' : ''};
${voxels ? `uniform vec4 uWCen, uWCenSun, uWCaveA, uWCaveB;
uniform vec3 uWCenAir;
uniform vec2 uWCaveOn;
float uwCave;
// a cenote's sun (render/cenote.js): is p, under its water, in the light that comes down its opening?
float uwCenLit(vec3 p) {
  vec3 s = p + uWCenSun.xyz * ((uWSeaLevel - p.y) / uWCenSun.y);
  vec3 r = s + uWCenAir * ((uWCen.w - uWSeaLevel) / uWCenAir.y);
  return (1.0 - smoothstep(uWCen.z - 0.45, uWCen.z + 0.1, distance(r.xz, uWCen.xy))) * uWCenSun.w;
}` : ''}
${shore ? 'uniform vec2 uWSwashDir;\n' + SWASH_GLSL : ''}
${WATER_GLSL}`,
    )
    .replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
{
  vec3 uwP = ${P};
  float uwD = uWSeaLevel - uwP.y;
  bool uwIn = uWHasSea > 0.5 && uwD > 0.0;
  float uwCen = 1.0;
  ${voxels ? 'uwCave = 1.0;' : ''}
  ${
    voxels
      ? `if (uwIn) {
    vec2 uv = (uwP.xz - uWDepthBox.xy) / (uWDepthBox.zw - uWDepthBox.xy);
    float col = texture2D(uWDepthTex, clamp(uv, 0.0, 1.0)).r * 12.0;
    // (not inside a ship's hull: its hold is dry)
    uwIn = (col > 11.5 || uwD <= col + 0.6) && !(uwP.x > uWHole.x && uwP.x < uWHole.z && uwP.z > uWHole.y && uwP.z < uWHole.w);
  }`
      : ''
  }
${shore ? `  // (on the shore: not where the swash's backwash has drawn the water off it, render/oceanShore.js)
  if (uwIn && uwD < 0.15 && uWSwash.w > 0.5 && -uwD > swashAt(uwP.xz, uWTime).x) uwIn = false;
` : ''}  if (uwIn) {
    float tE = wTurbidAt(uwD);
    // caustics: sharp near the surface, fading with depth and in murky water
    float cg = wAbsorb(tE).g + wScatter(tE);
    ${voxels ? `// (a cenote's pool: the caustics in the sun's patch only, gathered there; the rest of its floor in the shaft's shade)
    if (uWCen.z > 0.0 && distance(uwP.xz, uWCen.xy) < uWCen.z + 2.5) {
      float lit = uwCenLit(uwP);
      uwCen = 2.4 * lit;
      diffuseColor.rgb *= 0.62 + 0.5 * lit;
    }` : ''}
    float ca = wCaustic(uwP.xz, uWTime) * min(uWSun, 1.0) * exp(-uwD * cg * 1.2) * smoothstep(0.0, 0.5, uwD) * (1.0 - 0.6 * uWGrease) * uwCen;
    #ifdef CA_ON
    ca *= 1.0 - caHand(uwP); // (where the lit caustics reach, theirs: render/caustics.js, FEAT-370)
    #endif
    diffuseColor.rgb = wSeenK(diffuseColor.rgb * (1.0 + 0.8 * ca), uwD, tE, wPath(normalize(cameraPosition - uwP)));
  }
  ${voxels ? `// a flooded cave under the land (a cenote's passage): the water's colour over its rock by the way the light
  // came (from the nearer end), dark between its ends
  else if (uWHasSea > 0.5 && uwD > 0.3 && uWCaveA.w > 0.0) {
    vec3 cvAB = uWCaveB.xyz - uWCaveA.xyz;
    float cvT = clamp(dot(uwP - uWCaveA.xyz, cvAB) / dot(cvAB, cvAB), 0.0, 1.0);
    if (distance(uwP, uWCaveA.xyz + cvAB * cvT) < uWCaveA.w) {
      float cvD = min(distance(uwP, uWCaveA.xyz), distance(uwP, uWCaveB.xyz));
      uwCave = mix(1.0, 0.035 + 0.965 * exp(-cvD / uWCaveB.w), uWCaveOn.x);
      float tE = wTurbidAt(uwD);
      diffuseColor.rgb = wSeenK(diffuseColor.rgb, uwD + 0.6 * cvD, tE, wPath(normalize(cameraPosition - uwP)));
    }
  }` : ''}
  ${
    shore
      ? `float swH = -uwD;
  if (uWHasSea > 0.5 && swH > -1.5 && swH < max(uWSwash.x * ${SWASH.high.toFixed(2)} + 0.08, ${wet ? (wet.top + wet.ragged + wet.soft + 0.03).toFixed(3) : '0.0'}) && dot(normal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz) > 0.6) {
    vec2 swUv = (uwP.xz - uWDepthBox.xy) / (uWDepthBox.zw - uWDepthBox.xy);
    float swNear = texture2D(uWDepthTex, clamp(swUv, 0.0, 1.0)).g;
    if (swNear > 0.02) {
      if (${shore}) {
        // (their crests wander a crest's width and more, and they come in patches, fading out between:
        // warped a few centimetres only they were ruled straight stripes down the whole strand)
        float swA = (dot(uwP.xz, uWSwashDir) + 0.34 * wNoise(uwP.xz * 0.55) + 0.1 * wNoise(uwP.xz * 1.9) + 0.03 * wNoise(uwP.xz * 3.1)) * ${(6.2832 / SWASH.ripple).toFixed(2)};
        float swR = (1.0 - smoothstep(7.0, 18.0, distance(cameraPosition, uwP))) * smoothstep(uWSwash.x * ${SWASH.high.toFixed(2)} + 0.08, uWSwash.x * ${SWASH.high.toFixed(2)} - 0.04, swH) * smoothstep(0.25, 0.65, wNoise(uwP.xz * 0.3 + 5.3));
        // (its length kept: the normal here need not be of length 1, and normalized in this band and
        // not outside it the light changed at a hard line along the beach, the band's top)
        normal = normalize(normal + (viewMatrix * vec4(uWSwashDir.x, 0.0, uWSwashDir.y, 0.0)).xyz * (cos(swA) * 0.16 * swR)) * length(normal);
        diffuseColor.rgb *= 1.0 - 0.07 * swR * (0.5 - 0.5 * sin(swA));
      }
      ${
        wet
          ? `// the sand the swash wets: dark up to a ragged line about its reach, a damp fringe over it
      // fading into the dry (no hard edge along a contour of the slope)
      if (${wet.sand}) {
        // (about the highest the swash reaches now: render/oceanShore.js; the scene's own line without a sea's waves)
        float swTop = mix(${wet.top.toFixed(3)}, uWSwash.x * ${SWASH.high.toFixed(2)}, uWSwash.w) + ${wet.ragged.toFixed(3)} * (wNoise(uwP.xz * 0.55 + 3.1) * 1.3 + wNoise(uwP.xz * 2.2 + 1.7) * 0.7 - 1.0);
        float swDamp = smoothstep(swTop + ${wet.soft.toFixed(3)}, swTop - 0.02, swH + 0.015 * (wNoise(uwP.xz * 9.0) - 0.5)) * smoothstep(0.02, 0.2, swNear);
        diffuseColor.rgb *= mix(vec3(1.0), vec3(${wet.tint.map((v) => v.toFixed(3)).join(', ')}), swDamp);
        roughnessFactor = mix(roughnessFactor, min(roughnessFactor, 0.62), swDamp);
      }`
          : ''
      }
      if (uWSwash.w > 0.5 && swH > -0.3) {
        // the swash (render/oceanShore.js: the sea's own wave run up the sand; its water drawn by
        // render/ocean.js): under it the sand dark and smooth; behind it, as it drains back, a film
        // of water soaking in, glossy and darker, matt again in a few seconds
        float swLt = swLeft(uwP.xz, swH, uWTime);
        float swFilm = exp(-swLt / ${SWASH.film.toFixed(2)});
        diffuseColor.rgb *= 1.0 - 0.16 * swFilm;
        roughnessFactor = mix(roughnessFactor, 0.16, swFilm);
      }
    }
  }`
      : ''
  }
}`,
    );
  // (a flooded cave: what the sky and the surroundings throw on its rock is cut by how dark it is; a torch's light is not)
  if (voxels)
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>
  reflectedLight.indirectDiffuse *= uwCave;
  reflectedLight.indirectSpecular *= uwCave;
  if (uWCaveOn.y > 0.5) { reflectedLight.directDiffuse *= uwCave; reflectedLight.directSpecular *= uwCave; }`,
    );
}

/** How far (m) a still water's depth and bed colour are smoothed across its columns (InlandWaterRenderer). */
export const WATER_SMOOTH = 0.9;
// (the columns round a corner (cx, cz) of the grid: it is the far corner of (cx-1, cz-1))
const CORNER_COLS = [[-1, -1], [0, -1], [-1, 0], [0, 0]];

/**
 * Water columns (Map c → { cx, cz, y, depth, floor }) with their depth and bed colour each the mean
 * over the columns within r of it that lie at its level (a box r columns each way): a new Map.
 */
export function smoothWaterColumns(cols, nx, r) {
  const out = new Map();
  for (const [c, C] of cols) {
    let d = 0, f0 = 0, f1 = 0, f2 = 0, k = 0;
    for (let oz = -r; oz <= r; oz++)
      for (let ox = -r; ox <= r; ox++) {
        if (C.cx + ox < 0 || C.cx + ox >= nx) continue;
        const D = cols.get(c + ox + nx * oz);
        if (!D || D.y !== C.y) continue;
        // (nearer weighs more)
        const wgt = 1 / (1 + ox * ox + oz * oz);
        d += D.depth * wgt;
        f0 += D.floor[0] * wgt;
        f1 += D.floor[1] * wgt;
        f2 += D.floor[2] * wgt;
        k += wgt;
      }
    out.set(c, { ...C, depth: d / k, floor: [f0 / k, f1 / k, f2 / k] });
  }
  return out;
}

/**
 * The basins of a world: a fountain's pond (w.fountains: library/models/castleCourt.json), round, held in a
 * stone ring. Its water's voxels are a stair-stepped disc (and where the grid cuts the ring some
 * stand a voxel higher or lie under the coping), so its surface is not drawn column by column but
 * as one round sheet at its level, inside its ring. Each: { c: [x, z], r (the water's radius),
 * out (the ring's outer radius: the columns within it are the basin's), level (its surface, m),
 * depth (m), floor (its bed's colour), tilt? ([dy/dx, dy/dz]: in a gravity zone its surface lies across the pull,
 * sim/zoneModelled.js; brim: how far its stone stands over the water, the most it climbs) }. The level: the top of the
 * water voxels most of its columns end at (not one standing higher), never over its brim (the ground round it).
 * A garden fountain's basin (library/models/waterJet.json, w.waterJets' basin) is one too (FEAT-261: its disc of water voxels was
 * drawn column by column, a stair-stepped edge).
 */
export function basinsOf(w) {
  const out = [];
  const { nx, nz, ny, h, mat } = w;
  const water = MAT.water;
  const ponds = [...(w.fountains ?? []).map((F) => F.pond), ...(w.waterJets ?? []).map((J) => (J.basin?.depth ? { ...J.basin, tilt: J.tilt } : null))];
  for (const P of ponds) {
    if (!P) continue;
    const tops = new Map();
    let floor = null, n = 0;
    const x0 = Math.max(0, Math.floor((P.c[0] - P.r) / h)), x1 = Math.min(nx - 1, Math.floor((P.c[0] + P.r) / h));
    const z0 = Math.max(0, Math.floor((P.c[2] - P.r) / h)), z1 = Math.min(nz - 1, Math.floor((P.c[2] + P.r) / h));
    const y1 = Math.min(ny - 1, Math.floor((P.c[1] + 1) / h)), y0 = Math.max(0, Math.floor((P.c[1] - P.depth - 0.5) / h));
    for (let cz = z0; cz <= z1; cz++)
      for (let cx = x0; cx <= x1; cx++) {
        if (Math.hypot((cx + 0.5) * h - P.c[0], (cz + 0.5) * h - P.c[2]) > P.r) continue;
        let y = y1;
        while (y >= y0 && mat[cx + nx * (y + ny * cz)] !== water) y--;
        if (y < y0) continue;
        tops.set(y, (tops.get(y) ?? 0) + 1);
        n++;
        if (!floor) {
          let yb = y;
          while (yb > 0 && mat[cx + nx * (yb - 1 + ny * cz)] === water) yb--;
          floor = (yb > 0 ? MATERIALS[mat[cx + nx * (yb - 1 + ny * cz)]]?.color : null) ?? [0.4, 0.35, 0.28];
        }
      }
    if (!n) continue; // (dry: boiled off, drained)
    let top = -1, most = 0;
    for (const [y, k] of tops) if (k > most || (k === most && y < top)) (top = y), (most = k);
    const level = Math.max(P.c[1] - P.depth + 0.05, Math.min((top + 1) * h + 0.004, P.c[1] + 0.006));
    out.push({ c: [P.c[0], P.c[2]], r: P.r, out: P.r + (P.lining ?? 0.45) + h, level, depth: Math.max(0.05, Math.min(P.depth, level - (P.c[1] - P.depth))), floor: floor.map((v) => v * 0.9), tilt: P.tilt ?? null, brim: P.brim ?? 0 });
  }
  return out;
}

// (how far over the water's level a bank's column is looked down for its ground's top, voxels: what stands on it)
const GROUND_LOOK = 2;

/** Is (x, z) in a water path's channel (a river, a stream, a race: sim/river.js stations)? Then its water is not a pond's. */
export function onWaterPath(w, x, z) {
  for (const r of w.rivers ?? []) {
    if (!r.stations?.length) continue;
    const k = nearestStation(r, x, z);
    if (k < 0) continue;
    const s = r.stations[k];
    const dx = x - s.p[0], dz = z - s.p[2];
    if (Math.abs(dx * s.t[0] + dz * s.t[2]) <= 1.2 && Math.abs(-dx * s.t[2] + dz * s.t[0]) <= (s.half ?? 1) + 0.5) return true;
  }
  return false;
}

/**
 * A pond's bank under its sheet (AAA-6): from the still water's columns (pond: Map c → column, off every water
 * path) out over its bank's columns of ground (earth, grass, sand, mud: sim/groundRamp.js RAMPED_M, or laid as
 * ground) whose top stands at the water's level or a voxel over it, ring by ring, `reach` columns at most. The
 * ground's smooth surface (render/mesher.js: its height field blurred over the columns) dips under the voxels' tops
 * round a hollow; the sheet ending at the water's columns left that dip open under its edge (a dark band, a slab's
 * side) and drew its outline as the voxels' coverage (a digitised ellipse cut at its corners: an octagon). Carried
 * on under the bank, the ground hides it where it stands over the water: the outline is the ground's.
 * Returns Map c → { cx, cz, y, depth: 0, floor, bank: true, pond: true }.
 */
export function pondBank(w, pond, reach) {
  const { nx, nz, ny, mat, flags, colTop } = w;
  const out = new Map();
  let ring = [...pond.values()];
  for (let r = 0; r < reach && ring.length; r++) {
    const next = [];
    for (const C of ring)
      for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const bx = C.cx + ox, bz = C.cz + oz, b = bx + nx * bz;
        if (bx < 0 || bz < 0 || bx >= nx || bz >= nz || pond.has(b) || out.has(b)) continue;
        // (its ground's top: under a crown, a trunk, a stone standing on it, which hide the sheet where they stand)
        let t = Math.min(colTop[b], C.y + 1 + GROUND_LOOK);
        while (t >= C.y && !(RAMPED_M[mat[bx + nx * (t + ny * bz)]] === 1 || (flags && flags[bx + nx * (t + ny * bz)] & F_GROUND))) {
          if (mat[bx + nx * (t + ny * bz)] === MAT.water) t = -1;
          t--;
        }
        if (t < C.y || t > C.y + 1) continue;
        const i = bx + nx * (t + ny * bz);
        const B = { cx: bx, cz: bz, y: C.y, depth: 0, floor: (MATERIALS[mat[i]]?.color ?? [0.4, 0.35, 0.28]).map((v) => v * 0.9), bank: true, pond: true };
        out.set(b, B);
        next.push(B);
      }
    ring = next;
  }
  return out;
}

/** The basin a column's water (its middle x, z, its top y m) belongs to, or null. */
export const basinAt = (basins, x, z, y) => basins.find((B) => Math.hypot(x - B.c[0], z - B.c[1]) <= B.out && Math.abs(y - B.level) < 1.2) ?? null;

/**
 * A basin's surface: a round sheet at its level, n sides (a fan round its middle, rings in between
 * so the ripples' light has vertices to lie on); tilted (B.tilt) it is the plane across the pull through its middle,
 * held between its bed and its brim. Returns { pos: [x, y, z, ...], idx }.
 */
export function basinSheet(B, n = 40, rings = 3) {
  const t = B.tilt;
  const yAt = t ? (dx, dz) => B.level + Math.max(-(B.depth - 0.02), Math.min(B.brim ?? 0, t[0] * dx + t[1] * dz)) : () => B.level;
  const pos = [B.c[0], B.level, B.c[1]];
  const idx = [];
  for (let r = 1; r <= rings; r++)
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const dx = (Math.sin(a) * B.r * r) / rings, dz = (Math.cos(a) * B.r * r) / rings;
      pos.push(B.c[0] + dx, yAt(dx, dz), B.c[1] + dz);
    }
  for (let k = 0; k < n; k++) idx.push(0, 1 + k, 1 + ((k + 1) % n));
  for (let r = 1; r < rings; r++)
    for (let k = 0; k < n; k++) {
      const a = 1 + (r - 1) * n + k, b = 1 + (r - 1) * n + ((k + 1) % n);
      idx.push(a, a + n, b + n, a, b + n, b);
    }
  return { pos, idx };
}

/**
 * The surface of fresh water held in the voxels (ponds, lakes, the canal): a quad over every
 * column whose top is water, coloured by the water over its bed (render/waterOptics.js), with
 * the ripples, the sky, the sun and the grease done in its shader. A basin's water (a fountain's
 * pond in its stone ring: basinsOf) is one round sheet at its level instead.
 */
/**
 * The level (m) under which a water of the scene's own is the sea's (drowned by it: a river's mouth, a plain's
 * channel at a spring tide's high water), or null: no sea, or a ship's own (its hull's box: what floods in it is
 * drawn). The voxels' water there is under the sea's surface, which render/ocean.js draws over it (its depth map
 * finds the bed under that water); drawn too, the river's sheet lay under the sea's as a grey see-through plane
 * with the channel's V in it (the round-5 check's high tide on terrainWater: PLAN3 FO). margin: half a voxel, so
 * water standing at the sea's level (a cenote's pool, the sea's own) is kept.
 */
export function drownedBySea(w, margin = 0) {
  const s = w?.sea;
  if (!s || w.vacuum || s.ship || !Number.isFinite(s.level)) return null;
  if (s.box && s.box[2] - s.box[0] > 0.01) return null;
  return s.level - margin * 0.5;
}

export class InlandWaterRenderer {
  constructor(parent) {
    this.parent = parent;
    this.mesh = null;
    this.key = '';
    this.t = 0;
    // (the water's voxels under its surface not drawn: render/view.js setWaterReflections; then a pond's sheet sits at
    // its level within its top voxel, POND.sink; drawn, their top is the surface)
    this.seeThrough = true;
    this.material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.06, metalness: 0 });
    this.material.userData.noCaustics = true; // (it draws the net on its bed itself; the WebGPU path's caustics skip it: render/tslCaustics.js)
    patchShader(this.material, 'waterSurface:329', (sh) => {
      Object.assign(sh.uniforms, WATER_UNIFORMS);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vIW;\nvarying vec2 vIWL;\nattribute float aIWD;\nvarying float vIWD;\nattribute float aIWE;\nvarying float vIWE;\nvarying vec3 vIWK;\nattribute vec2 aIWF;\nvarying vec2 vIWF;\nattribute float aIWM;\nvarying float vIWM;\n${WAKE_GLSL}`)
        // (the waves of bodies moving through it: a real height on the surface, sim/waterWake.js; their
        // slope and the blood in it read here, handed on: the fragment shader takes no more textures)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvIWK = wWakeVary(transformed.xz);\ntransformed.y += wWakeH(transformed.xz);') // (the world's own x, z: as the rings')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvIW = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvIWL = transformed.xz;\nvIWD = aIWD;\nvIWE = aIWE;\nvIWF = aIWF;\nvIWM = aIWM;');
      // (its own light none of the caustics': it draws the net on the bed it shows, handing over to them: render/caustics.js)
      sh.fragmentShader = '#define CA_SKIP\n' + sh.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vIW;\nvarying vec2 vIWL;\nvarying float vIWD;\nvarying float vIWE;\nvarying vec3 vIWK;\nvarying vec2 vIWF;\nvarying float vIWM;\nuniform vec3 uWSky;\nuniform float uWWind;\nvec3 iwN; float iwSlick;\n${WATER_GLSL}\n${WATER_SURFACE_GLSL}\n${DRY_GLSL}`)
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
// (past its outline, the columns' coverage under a half: the water's edge rounded off the voxels' steps)
if (vIWE > 1.0) discard;
// (no water inside a boat's open hull: FEAT-320, render/waterOptics.js DRY_GLSL)
if (wDry(vIW)) discard;
iwSlick = wSlick(vIW.xz);
// ripples: the wind's, choppier when stirred, calmed by an oil film
float iwRip = (0.03 + 0.012 * min(uWWind, 12.0)) * (1.0 + 2.5 * uWTurb) * (1.0 - 0.85 * iwSlick);
vec2 iq1 = vIW.xz * 2.1 + vec2(uWTime * 0.5, uWTime * 0.2);
vec2 iq2 = vIW.xz * 5.3 - vec2(uWTime * 0.3, -uWTime * 0.6);
float ie = 0.05;
float ir0 = wNoise(iq1) + 0.5 * wNoise(iq2);
float irx = wNoise(iq1 + vec2(ie, 0.0)) + 0.5 * wNoise(iq2 + vec2(ie, 0.0));
float irz = wNoise(iq1 + vec2(0.0, ie)) + 0.5 * wNoise(iq2 + vec2(0.0, ie));
vec3 iwBub = wBubblePatch(vIWL); // (a breath's bubbles boiling up: PLAN3 EO)
vec2 iwRing = wRainRings(vIW.xz) + wWadeRings(vIWL) + wSplashRings(vIWL) + vIWK.xy + iwBub.yz; // (and the waves of bodies moving through it: sim/waterWake.js)
iwN = normalize(vec3(-(irx - ir0) / ie * iwRip + iwRing.x, 1.0, -(irz - ir0) / ie * iwRip + iwRing.y));
// running water (a stream, a river, a race): ripples carried along its water path's flow, streaks of foam the faster
// it runs (the one small-water shader's, render/smallWater.js swFlow; a pond's flow none)
vec4 iwF = swFlow(vIW.xz, vIWF, uWTime, vIWD);
iwN = normalize(iwN + vec3(iwF.x, 0.0, iwF.y) * (1.0 - 0.85 * iwSlick));
// stirred-up water: flecks of foam
float iwFoam = max(uWTurb * smoothstep(0.62, 0.9, wNoise(vIW.xz * 3.0 + uWTime * 0.4) * 0.7 + wNoise(vIW.xz * 11.0) * 0.3), iwF.z) * (1.0 - 0.7 * iwSlick);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.85, 0.88, 0.88), iwFoam);
// a splash's white water (sim/cetaceans.js), lacy
float iwSp = wSplashFoam(vIWL) * smoothstep(0.35, 0.75, wNoise(vIW.xz * 4.0 + uWTime * 0.2) * 0.6 + wNoise(vIW.xz * 13.0) * 0.4 + 0.2);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.95, 0.96), iwSp);
// a breath's bubbles boiling up: their froth (render/waterOptics.js wBubblePatch)
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.94, 0.95), iwBub.x);
// blood in it (sim/bloodWater.js): reddened by how much is over each square metre
diffuseColor.rgb = wBloodTint(diffuseColor.rgb, vIWK.z, 2.0, vec3(1.0));`,
        )
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize((viewMatrix * vec4(iwN, 0.0)).xyz);')
        .replace(
          '#include <opaque_fragment>',
          `{
  vec3 V = normalize(cameraPosition - vIW);
  // the share mirrored by the Fresnel equations (n = 1.333): 2 % looking down, all at a grazing look
  float fr = wFresnel(dot(iwN, V)) * (1.0 - iwFoam);
  if (wRefrOn() > 0.5 && V.y > 0.0) {
    // the rest goes in: the bed (the scene drawn behind the water) where the bent ray reaches it,
    // dimmed and tinted over the light's path down to it and back up, the water's own scattered
    // light in front (lit as the surface is lit), the caustics' net of light on it
    // (a pond's murk, AAA-6: its silt and plankton at least, vIWM; 0 on every other water)
    float t = max(wTurbidAt(vIWD), vIWM);
    vec3 a = wAbsorb(t);
    float s = wScatter(t);
    float k = wPathIn(V);
    vec3 T = exp(-k * (a + s) * vIWD);
    vec3 Ta = exp(-k * a * vIWD);
    float ca = wCaustic(vIW.xz, uWTime) * min(uWSun, 1.0) * exp(-vIWD * (a.g + s) * 1.2) * smoothstep(0.0, 0.3, vIWD) * (1.0 - 0.6 * uWGrease);
    ca *= 1.0 - caHand(vIW); // (the bed lit by the caustics where they reach: render/caustics.js, FEAT-370)
    vec3 bed = wRefracted(vIW, iwN, V, vIWD) * (1.0 + 0.8 * ca);
    vec3 lit = (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) / max(material.diffuseColor, vec3(1e-3));
    vec3 body = bed * (0.6 * T + 0.4 * Ta * exp(-0.5 * k * s * vIWD)) + wDeep(t) * (1.0 - T) * lit + reflectedLight.directSpecular;
    body = wBloodTint(body, vIWK.z, k, lit);
    outgoingLight = mix(body, outgoingLight, iwFoam);
  }
  outgoingLight = mix(outgoingLight, wReflection(vIW, iwN, uWSky * 0.95), fr);
  outgoingLight += wGlint(iwN, V, vIW.xz, iwSlick) + wSheen(iwN, V, vIW.xz, iwSlick) * uWSky;
  // (at its edge against the bank, seen through to it: the sheet's outline, a column's square steps
  // standing over the bank's smoothed slope, not seen)
  if (wRefrOn() > 0.5) outgoingLight = mix(outgoingLight, texture2D(uWBehind, gl_FragCoord.xy / uWBehindRes).rgb, smoothstep(0.45, 1.0, vIWE));
}
#include <opaque_fragment>`,
        );
    });
    useSmallWater(this.material, patchShader); // (the one small-water shader: render/smallWater.js)
    this.material.customProgramCacheKey = () => 'inland-water-v10';
  }

  setWorld(world) {
    this.world = world;
    this.key = '';
    this.clear();
  }

  clear() {
    this.levels = [];
    if (!this.mesh) return;
    this.parent.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mesh = null;
  }

  /** Rebuilt when the water, its settings or the ice change (a few times a second at most). */
  update(dt, weather) {
    const w = this.world;
    if (!w) return;
    // the wading rings: the newest sixteen (sim/wading.js)
    const R = w.wadeRings ?? [], U = WATER_UNIFORMS.uWWade.value;
    for (let k = 0; k < 16; k++) {
      const r = R[R.length - 1 - k];
      if (r) U[k].set(r.p[0], r.p[2], Math.max(0, (w.time ?? 0) - r.t), r.amp);
      else U[k].set(0, 0, 0, 0);
    }
    this.t += dt;
    if (this.t < 0.25 && this.mesh) return;
    this.t = 0;
    const s = waterSettings(weather ?? {});
    const vort = (w.stirrers ?? []).filter((q) => q.kind === 'vortex');
    // (and the sea's level by 5 cm, as the tide moves: what of the water it drowns, drownedBySea; a fountain basin's tilt in a gravity zone as it eases)
    const sl = drownedBySea(w, 0);
    const key = [w.geomVersion, this.seeThrough, w.ice?.version ?? -1, s.clarity, s.turbidity, s.grease, s.turbulence, vort.map((q) => q.p.join(',') + q.radius).join(';'), sl == null ? '' : Math.round(sl * 20), (w.waterJets ?? []).map((J) => (J.tilt ? Math.round(J.tilt[0] * 40) + ',' + Math.round(J.tilt[1] * 40) : '')).join(';')].join('|');
    if (key === this.key) return;
    this.key = key;
    this.build(s, vort);
  }

  build(s, vort) {
    const w = this.world;
    const { nx, nz, ny, h, mat, colTop } = w;
    const water = MAT.water;
    const pos = [];
    const col = [];
    const idx = [];
    const dep = [];
    const edg = []; // (1 at a corner on the water's edge: aIWE)
    const flo = []; // (the flow drawn, m/s in x and z: aIWF, along its water path; render/smallWater.js)
    const levels = {};
    const ice = w.ice;
    let n = 0;
    // the water's columns first: each one's depth to its bed and its bed's colour (then smoothed:
    // a pond's shallow shelf and its deep middle met along the voxels' steps, a pale part and a dark
    // one with a stair-stepped edge between them; now its depth and colour run smoothly across)
    const basins = basinsOf(w);
    const seaOver = drownedBySea(w, h);
    const cols = new Map();
    // (a vehicle or a boat standing in the water is seen through: the water under and round its hull)
    const own = w.carOwners?.size ? w.carOwners : null;
    for (let cz = 0; cz < nz && cols.size < 60000; cz++)
      for (let cx = 0; cx < nx; cx++) {
        const c = cx + nx * cz;
        // (down past a hull's voxels, and past the air a vehicle has just left: its column's top not
        // yet lowered; past a tree's crown reaching over it)
        let y = colTop[c];
        for (; y >= 0; y--) {
          const k = cx + nx * (y + ny * cz);
          if (mat[k] && !CANOPY_M[mat[k]] && !(own && own.has(w.owner[k]))) break;
        }
        if (y < 0 || mat[cx + nx * (y + ny * cz)] !== water) continue;
        if (ice && ice.thick[c] > 0.003) continue; // frozen: the ice is drawn (render/ice.js)
        // under the sea's surface: the sea is the water there (render/ocean.js draws it), not this sheet
        if (seaOver != null && (y + 1) * h < seaOver) continue;
        const x0 = cx * h;
        const z0 = cz * h;
        // a basin's water is drawn as its one round sheet (below)
        if (basins.length && basinAt(basins, x0 + h / 2, z0 + h / 2, (y + 1) * h)) continue;
        // a whirlpool's funnel is drawn there (render/stirrers.js)
        if (vort.some((q) => Math.hypot(x0 + h / 2 - q.p[0], z0 + h / 2 - q.p[2]) < q.radius * 0.9)) continue;
        // down to the bed
        let yb = y;
        while (yb > 0 && mat[cx + nx * (yb - 1 + ny * cz)] === water) yb--;
        const bed = yb > 0 ? MATERIALS[mat[cx + nx * (yb - 1 + ny * cz)]] : null;
        cols.set(c, { cx, cz, y, depth: (y + 1 - yb) * h, floor: (bed?.color ?? [0.4, 0.35, 0.28]).map((v) => v * 0.9) });
      }
    // (the columns for the caustics' cells: render/caustics.js, FEAT-370)
    this.columns = cols;
    this.version = (this.version ?? 0) + 1;
    const sm = smoothWaterColumns(cols, nx, Math.max(1, Math.round(WATER_SMOOTH / h)));
    // a pond (AAA-6): its still water off every water path, its sheet carried under its bank of ground (pondBank),
    // the columns there counted as its water for the outline (depth 0: the shore), its murk on all of it
    const pond = new Map();
    // (its level within its top voxel: the terrain's water level rounds up to a whole voxel, and its bank's ledge of
    // columns as high stood flush with it, the shore drawn where the two met within millimetres, along the voxels' rows)
    const sink = this.seeThrough ? POND.sink * h : 0;
    for (const [c, C] of sm)
      if (!onWaterPath(w, (C.cx + 0.5) * h, (C.cz + 0.5) * h)) {
        C.depth = Math.max(0, C.depth - sink);
        pond.set(c, C);
      }
    const pb = pond.size ? pondBank(w, pond, Math.max(1, Math.round(POND.bankReach / h))) : new Map();
    const colAt = (c) => sm.get(c) ?? pb.get(c);
    // (each corner: the mean of the columns round it at its level)
    const corner = (cx, cz, y) => {
      let d = 0, f0 = 0, f1 = 0, f2 = 0, k = 0, pk = 0;
      for (const [ox, oz] of CORNER_COLS) {
        const cc = cx + ox + nx * (cz + oz);
        const C = colAt(cc);
        if (!C || C.y !== y || cx + ox < 0 || cx + ox >= nx) continue;
        if (C.pond || pond.has(cc)) pk++;
        d += C.depth;
        f0 += C.floor[0];
        f1 += C.floor[1];
        f2 += C.floor[2];
        k++;
      }
      // (its coverage: the share of the four columns round it that are water at this level; the
      // outline is where it is a half, aIWE = (0.75 − coverage) / 0.25: 1 there, 0 well inside)
      if (!k) return { depth: 0, floor: [0.4, 0.35, 0.28], edge: 3, murk: 0, sink: 0 };
      return { depth: d / k, floor: [f0 / k, f1 / k, f2 / k], edge: (0.75 - k / 4) / 0.25, murk: (POND.murk * pk) / k, sink: (sink * pk) / k };
    };
    // the bank's columns round the water at its level or higher (the outline may cut across their
    // corner: a stair of columns along a slanting shore drawn as the slant it is); their sheet under
    // the bank's ground where that stands over it
    const bank = new Map();
    for (const C of [...sm.values(), ...pb.values()])
      for (let oz = -1; oz <= 1; oz++)
        for (let ox = -1; ox <= 1; ox++) {
          const bx = C.cx + ox, bz = C.cz + oz, b = bx + nx * bz;
          if (bx < 0 || bz < 0 || bx >= nx || bz >= nz || sm.has(b) || pb.has(b) || bank.has(b)) continue;
          if (topUnderCanopy(w, bx, bz) >= C.y) bank.set(b, { cx: bx, cz: bz, y: C.y, bank: true });
        }
    // each column in S × S quads (a 1 m voxel's water in quarters: the bow waves and rings of
    // sim/waterWake.js, a real height at the vertices, need ~0.25 m), fewer on a big water
    const corners = new Map();
    const cornerOf = (cx, cz, y) => {
      const key = (y * (nz + 1) + cz) * (nx + 1) + cx;
      let V = corners.get(key);
      if (!V) {
        V = corner(cx, cz, y);
        V.rgb = waterColour(V.depth, V.floor, V.murk > 0 ? { ...s, turbidity: Math.max(s.turbidity, V.murk) } : s);
        V.flow = smallWaterFlow(w, cx * h, cz * h, [0, 0]);
        corners.set(key, V);
      }
      return V;
    };
    let S = Math.max(1, Math.min(4, Math.round(h / 0.25)));
    while (S > 1 && (sm.size + pb.size + bank.size) * S * S > 48000) S--;
    const S1 = S + 1;
    let vn = 0;
    const mur = []; // (a pond's murk: aIWM)
    for (const C of [...sm.values(), ...pb.values(), ...bank.values()]) {
      if (vn >= 240000) break;
      const { cx, cz, y } = C;
      const x0 = cx * h;
      const z0 = cz * h;
      const top = (y + 1) * h + 0.004;
      // (each corner once: a column shares its four with its neighbours)
      const Q = [cornerOf(cx, cz, y), cornerOf(cx + 1, cz, y), cornerOf(cx, cz + 1, y), cornerOf(cx + 1, cz + 1, y)];
      // (a bank's column with none of it inside the outline: nothing)
      if (C.bank && Math.min(Q[0].edge, Q[1].edge, Q[2].edge, Q[3].edge) > 1) continue;
      const rgbQ = [Q[0].rgb, Q[1].rgb, Q[2].rgb, Q[3].rgb];
      for (let j = 0; j <= S; j++)
        for (let i = 0; i <= S; i++) {
          const u = i / S, v = j / S;
          const a = (1 - u) * (1 - v), b = u * (1 - v), c = (1 - u) * v, e = u * v;
          pos.push(x0 + u * h, top - (Q[0].sink * a + Q[1].sink * b + Q[2].sink * c + Q[3].sink * e), z0 + v * h);
          for (let q = 0; q < 3; q++) col.push(rgbQ[0][q] * a + rgbQ[1][q] * b + rgbQ[2][q] * c + rgbQ[3][q] * e);
          dep.push(Q[0].depth * a + Q[1].depth * b + Q[2].depth * c + Q[3].depth * e);
          edg.push(Q[0].edge * a + Q[1].edge * b + Q[2].edge * c + Q[3].edge * e);
          mur.push(Q[0].murk * a + Q[1].murk * b + Q[2].murk * c + Q[3].murk * e);
          for (let q = 0; q < 2; q++) flo.push(Q[0].flow[q] * a + Q[1].flow[q] * b + Q[2].flow[q] * c + Q[3].flow[q] * e);
        }
      for (let j = 0; j < S; j++)
        for (let i = 0; i < S; i++) {
          const k0 = vn + i + S1 * j;
          idx.push(k0, k0 + S1 + 1, k0 + 1, k0, k0 + S1, k0 + S1 + 1);
        }
      vn += S1 * S1;
      if (C.bank) continue;
      n++;
      // the levels the water lies at, and where (render/waterMirror.js mirrors the scene at one)
      const pd = pond.has(cx + nx * cz);
      const L = (levels[pd ? 'p' + y : y] ??= { y: top - (pd ? sink : 0), n: 0, box: [x0, z0, x0 + h, z0 + h] });
      L.n++;
      L.box[0] = Math.min(L.box[0], x0);
      L.box[1] = Math.min(L.box[1], z0);
      L.box[2] = Math.max(L.box[2], x0 + h);
      L.box[3] = Math.max(L.box[3], z0 + h);
    }
    this.stats = { columns: n, bank: bank.size, pondBank: pb.size, pond: pond.size, sub: S, vertices: vn };
    // the basins: each one round sheet at its level, inside its ring, one colour over its bed
    basins.forEach((B, k) => {
      if (ice && ice.thick[Math.floor(B.c[0] / h) + nx * Math.floor(B.c[1] / h)] > 0.003) return;
      const S = basinSheet(B);
      const rgb = waterColour(B.depth, B.floor, s);
      for (let q = 0; q < S.pos.length; q += 3) {
        pos.push(S.pos[q], S.pos[q + 1], S.pos[q + 2]);
        col.push(rgb[0], rgb[1], rgb[2]);
        dep.push(B.depth);
        edg.push(0);
        mur.push(0);
        flo.push(0, 0);
      }
      for (const q of S.idx) idx.push(vn + q);
      vn += S.pos.length / 3;
      levels['basin' + k] = { y: B.level, n: Math.round((Math.PI * B.r * B.r) / (h * h)), box: [B.c[0] - B.r, B.c[1] - B.r, B.c[0] + B.r, B.c[1] + B.r] };
    });
    this.clear();
    this.levels = Object.values(levels);
    if (vn === 0) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, k) => (k % 3 === 1 ? 1 : 0)), 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('aIWD', new THREE.Float32BufferAttribute(dep, 1)); // the depth down to the bed (m)
    g.setAttribute('aIWE', new THREE.Float32BufferAttribute(edg, 1)); // its edge (1 at a corner on the bank)
    g.setAttribute('aIWF', new THREE.Float32BufferAttribute(flo, 2)); // its flow (m/s in x and z: render/smallWater.js)
    g.setAttribute('aIWM', new THREE.Float32BufferAttribute(mur, 1)); // a pond's murk (its least turbidity; 0 elsewhere)
    g.setIndex(idx);
    g.computeBoundingSphere();
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.receiveShadow = true;
    this.mesh.renderOrder = 1;
    this.parent.add(this.mesh);
  }
}
