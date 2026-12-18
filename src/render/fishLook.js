import * as THREE from 'three';
import { PURE, PART, SILT } from './waterOptics.js';
import { partFigure, partFigureSettled } from '../objects/figureCache.js';

/**
 * What a fish looks like (render/seaLife.js draws them, instanced): each species its own shape,
 * its own skin, its eyes, fins you see the light through, and the sea's light on it.
 *
 *  - The shape: a file (FEAT-200, PLAN3 GY), creatures/sea/fish/figure.glb (objects/figureFile.js),
 *    a variant a species at a quality tier's detail ('sardine@1.25' … 'wrasse@0.5'), each its mesh
 *    as drawn: a body lofted along its length from the tail's root to the snout, each section a
 *    rounded oblong (flat sided), the back and the belly each their own curve (the deepest point
 *    where the species has it, the head's taper to the snout, the slim root of the tail); the tail
 *    fin (forked deep as a sardine's or a snapper's, a damselfish's less, a wrasse's square, a
 *    grouper's rounded), the dorsal fin(s) and the anal fin along their stretches of the back and
 *    the belly, the pectorals out behind the gill cover, the pelvics under the chest; an eye each
 *    side, a little proud of the head. A fish one long: the snout at z +0.5, the tail's tips at
 *    −0.5. Each vertex carries aFish (part 0 body, 1 fin, 2 eye; u along the body 0 tail root ..
 *    1 snout, or along a fin's base; h from −1 the belly's keel to 1 the back's ridge, or the fin's
 *    kind; finT 0 at a fin's root .. 1 at its edge, an eye's radius). The numbers the shapes were
 *    lofted from are in its data (shapes); scripts/creatureFigures/makeFish.mjs made it from the
 *    code that lofted them.
 *  - The skin (fishFragment): counter-shaded (a dark back over a pale belly, the line between them
 *    where the species has it), the species' markings (a sardine's row of dark spots, a yellowtail
 *    snapper's yellow band into its yellow tail, a sergeant major's five black bars over a yellow
 *    back, a grouper's blotches, a wrasse's green with its pink lines), the gill cover's edge, the
 *    lateral line, the mouth. Silver where a fish is silver: its flank a mirror (the platelets in
 *    the scales), so what it reflects is the water round it, bright from the surface above and dark
 *    below: as a fish rolls into a turn its flank swings up to the light and flashes, and a school
 *    turning flickers through. A sheen of colour over it by the angle (iridescence, a sardine's
 *    greens and violets along its back's edge). The fins: thin, rayed, the light shining through
 *    them (their colour lit from behind as well as before), paler to their edges.
 *  - The sea's light: the sun's and the sky's light reaching the fish down through the water
 *    (fishLightAt: red going first, so the deeper, the bluer and the darker the fish), and seen
 *    from above, its colour through the water up to the eye; from under the water the scene's fog
 *    (render/submarine.js: the underwater murk) takes it into the blue with the distance.
 *
 *   FISH_LOOKS          per species: colours, pattern, silver, iridescence, fins, the mouth's line
 *   FISH_FIGURE         the 📦 library object whose figure.glb the fishes' meshes are
 *   fishFigure()        → its figure read, or null while it is coming (asked for here)
 *   fishFiguresSettled() → read, or given up on for now (the scene waits: SeaLifeRenderer filesReady)
 *   fishGeometry(kind, detail)  the mesh from the file (detail 1.25 the finest .. 0.5: the quality tier's; the nearest kept), or null before it is read
 *   fishFragment(sh, kind)      patch a sea material's fragment shader for a species (seaLife.js)
 *   fishLightAt(depth, o)       the light (×, linear RGB) reaching a fish this deep (the tests; the GLSL's twin)
 */

/*
 * A species' look: back, belly, mark, accent, fin, iris (linear RGB), line (where the back meets
 * the belly, h), pat (its markings), silver, iri (iridescence), rough, mouthLine (the mouth's
 * height on the snout, the fish's own y: drawn by the skin).
 */
export const FISH_LOOKS = {
  // Sardine (pilchard): slim, round-bellied; the back a dark blue-green, a hard line onto silver
  // flanks with a row of dark spots under it; a deeply forked tail; one small dorsal mid-back
  sardine: {
    back: [0.02, 0.07, 0.085], belly: [0.62, 0.66, 0.68], mark: [0.015, 0.03, 0.04], accent: [0.25, 0.42, 0.35], fin: [0.4, 0.45, 0.45], iris: [0.55, 0.55, 0.5],
    line: 0.42, pat: 1, silver: 1, iri: 0.75, rough: 0.28, mouthLine: 0.006,
  },
  // Yellowtail snapper: a yellow band from the snout along the flank widening into the yellow,
  // deeply forked tail; the back olive-blue with yellow spots; the belly silvery, pinkish
  snapper: {
    back: [0.06, 0.09, 0.16], belly: [0.7, 0.6, 0.58], mark: [0.95, 0.62, 0.02], accent: [0.85, 0.6, 0.05], fin: [0.9, 0.62, 0.06], iris: [0.8, 0.35, 0.05],
    line: 0.18, pat: 2, silver: 0.55, iri: 0.2, rough: 0.35, mouthLine: 0.0042,
  },
  // Sergeant major (a damselfish): a deep, flat, oval body; silvery white with a yellow wash over
  // its back and five black bars down its sides; a short snout; the tail forked less
  damsel: {
    back: [0.55, 0.5, 0.12], belly: [0.66, 0.68, 0.66], mark: [0.012, 0.012, 0.014], accent: [0.75, 0.62, 0.08], fin: [0.42, 0.44, 0.42], iris: [0.6, 0.5, 0.2],
    line: 0.35, pat: 3, silver: 0.45, iri: 0.15, rough: 0.4, mouthLine: 0.015,
  },
  // Grouper: heavy, a big head and mouth; mottled brown with pale blotches; a rounded tail; matt
  grouper: {
    back: [0.11, 0.075, 0.045], belly: [0.3, 0.24, 0.17], mark: [0.38, 0.33, 0.24], accent: [0.05, 0.035, 0.025], fin: [0.12, 0.08, 0.05], iris: [0.5, 0.4, 0.15],
    line: 0.0, pat: 4, silver: 0, iri: 0, rough: 0.6, mouthLine: -0.0043,
  },
  // Wrasse (a rainbow wrasse's colours): long and slim, green with pink lines over the head and a
  // magenta band along the flank; a long low dorsal; a square tail
  wrasse: {
    back: [0.03, 0.2, 0.09], belly: [0.25, 0.4, 0.18], mark: [0.55, 0.08, 0.2], accent: [0.08, 0.25, 0.45], fin: [0.25, 0.3, 0.1], iris: [0.7, 0.2, 0.1],
    line: 0.1, pat: 5, silver: 0.15, iri: 0.35, rough: 0.4, mouthLine: 0.0036,
  },
};

/** The 📦 library object whose figure.glb holds the fishes' meshes (FEAT-200, PLAN3 GY). */
export const FISH_FIGURE = 'creatures/sea/fish';
export const fishFigure = () => partFigure(FISH_FIGURE);
export const fishFigureSettled = () => (partFigure(FISH_FIGURE), partFigureSettled(FISH_FIGURE));

/**
 * The mesh of a species from its file (indexed: the body smooth): position, normal, aFish [part, u, h, finT];
 * its arrays the figure's (shared, not to be changed). detail: the quality tier's (1.25 the finest .. 0.5), the
 * nearest the file has. Null while the figure is coming.
 */
export function fishGeometry(kind, detail = 1) {
  const F = fishFigure();
  if (!F) return null;
  const D = F.data;
  const k = D.species.includes(kind) ? kind : D.species[0];
  let d = D.details[0];
  for (const x of D.details) if (Math.abs(x - detail) < Math.abs(d - detail)) d = x;
  const G = F.geometries[`${k}@${d}`];
  const g = new THREE.BufferGeometry();
  for (const n of ['position', 'normal', 'aFish']) {
    const a = G.attributes[n];
    g.setAttribute(n, new THREE.BufferAttribute(a.array, a.itemSize, a.normalized));
  }
  g.setIndex(new THREE.BufferAttribute(G.index.array, 1));
  g.userData.kind = kind;
  return g;
}

/**
 * The light (× per channel, linear) reaching a fish `depth` m down: the sun's and the sky's,
 * through the water above it (red goes first). o: { sunY (the sun's height, its direction's y),
 * clarity, turbid } (render/waterOptics.js). The GLSL in fishFragment is its twin.
 */
export function fishLightAt(depth, { sunY = 0.8, clarity = 0.9, turbid = 0 } = {}) {
  const d = Math.max(0, depth);
  // (the sun's way down, bent at the surface: steeper under the water than above it)
  const cosIn = Math.sqrt(1 - (1 - Math.min(1, Math.max(0.05, sunY)) ** 2) / (1.333 * 1.333));
  const k = 1 / Math.max(0.5, cosIn);
  const scat = 0.004 + 0.05 * (1 - clarity) + 1.0 * turbid;
  return [0, 1, 2].map((c) => Math.exp(-(PURE[c] + (1 - clarity) * PART[c] + turbid * SILT[c] + 0.5 * scat) * d * k));
}

/** A species' colours lit at a depth (the tests: the sardines' back and belly bluer and darker deeper). */
export function fishSeenColour(kind, depth, o = {}) {
  const L = FISH_LOOKS[kind] ?? FISH_LOOKS.sardine;
  const T = fishLightAt(depth, o);
  return { back: L.back.map((v, c) => v * T[c]), belly: L.belly.map((v, c) => v * T[c]), light: T };
}

const v3 = (a) => `vec3(${a.map((x) => x.toFixed(4)).join(', ')})`;

/**
 * A species' skin, in a sea material's fragment shader (render/seaLife.js seaMaterial: the
 * vertex shader passes vFish, vSeaL the fish's own frame, vSeaP the world's): its colours and
 * markings, the silver flank and its sheen, the fins, the eyes; the sea's light (fishLightAt)
 * and, from above the water, the colour through it up to the eye. Uses render/waterSurface.js's
 * uniforms (WATER_UNIFORMS, given to the shader by the caller).
 */
export function fishFragment(sh, kind) {
  const L = FISH_LOOKS[kind] ?? FISH_LOOKS.sardine;
  sh.fragmentShader = sh.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>
varying vec4 vFish;
float fH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float fN(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(fH(i), fH(i + vec2(1.0, 0.0)), f.x), mix(fH(i + vec2(0.0, 1.0)), fH(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fishSilver = 0.0;
float fishIri = 0.0;
float fishFin = 0.0;`,
    )
    .replace(
      '#include <color_fragment>',
      `#include <color_fragment>
{
  float part = vFish.x, u = vFish.y, h = vFish.z, ft = vFish.w;
  vec3 BACK = ${v3(L.back)}, BELLY = ${v3(L.belly)}, MARK = ${v3(L.mark)}, ACC = ${v3(L.accent)}, FIN = ${v3(L.fin)};
  vec3 c;
  if (part > 1.5) {
    // the eye: a black pupil, the iris round it, a dark rim
    float r = ft;
    c = mix(vec3(0.004), ${v3(L.iris)}, smoothstep(0.42, 0.5, r));
    c = mix(c, vec3(0.02), smoothstep(0.82, 0.95, r));
    fishSilver = 0.0;
  } else if (part > 0.5) {
    // a fin: its rays, paler to its edge; its colour by the species (the tail's and the dorsal's own)
    float rays = 0.75 + 0.25 * smoothstep(0.3, 0.0, abs(fract(u * (h < -1.5 ? 16.0 : 10.0)) - 0.5));
    c = FIN * rays * mix(1.0, 1.35, ft);
    ${L.pat === 2 ? 'if (h < -1.5 || abs(h - 2.0) < 0.5) c = mix(c, ACC, 0.8);' : ''}
    ${L.pat === 3 ? 'c = mix(c, MARK, smoothstep(0.75, 0.95, ft) * (h < -1.5 ? 0.8 : 0.4));' : ''}
    ${L.pat === 4 ? 'c = mix(c, BELLY * 0.6, step(0.62, fN(vec2(u * 18.0, ft * 6.0))) * 0.6); c = mix(c, ACC, smoothstep(0.85, 1.0, ft) * 0.7);' : ''}
    ${L.pat === 5 ? 'c = mix(c, ACC, smoothstep(0.7, 1.0, ft) * 0.8); if (h < -1.5) c = mix(c, MARK, 0.35);' : ''}
    fishFin = 1.0;
    fishSilver = 0.0;
  } else {
    // the body: counter-shaded, the line between back and belly a little wavy along it
    float wav = 0.04 * sin(u * 37.0) + 0.03 * sin(u * 13.0 + 1.0);
    float up = smoothstep(${(L.line - 0.07).toFixed(3)}, ${(L.line + 0.07).toFixed(3)}, h + wav);
    c = mix(BELLY, BACK, up);
    // (the belly's keel palest; the back's ridge darkest)
    c *= mix(1.08, 1.0, smoothstep(-1.0, -0.4, h)) * mix(1.0, 0.8, smoothstep(0.75, 1.0, h));
    float sil = ${L.silver.toFixed(2)} * (1.0 - up * 0.9);
    ${
      L.pat === 1
        ? `// sardine: a row of dark spots under the back's line; the sheen along that line
    {
      vec2 g = vec2(u * 13.0, 0.0);
      float cell = floor(g.x);
      float sp = smoothstep(0.3, 0.18, length(vec2(fract(g.x) - 0.5, (h - ${(L.line - 0.17).toFixed(3)}) * 4.0)));
      sp *= step(0.4, u) * step(u, 0.86) * step(0.25, fH(vec2(cell, 3.0)));
      c = mix(c, MARK, sp * 0.85);
      sil *= 1.0 - sp;
      fishIri = exp(-pow((h - ${(L.line - 0.05).toFixed(3)}) / 0.12, 2.0));
    }`
        : L.pat === 2
          ? `// snapper: the yellow band from the snout along the flank into the tail; yellow spots on the back
    {
      float bw = mix(0.06, 0.16, smoothstep(0.7, 0.0, u));
      float band = smoothstep(bw + 0.03, bw, abs(h - 0.12 + 0.1 * smoothstep(0.6, 1.0, u)));
      c = mix(c, MARK, band);
      vec2 g = vec2(u * 18.0, h * 7.0);
      float sp = smoothstep(0.32, 0.2, length(fract(g) - 0.5)) * step(0.35, h) * step(0.15, u) * step(u, 0.8);
      c = mix(c, ACC, sp * 0.8);
      sil *= 1.0 - band;
      fishIri = (1.0 - band) * smoothstep(0.0, -0.5, h) * 0.6;
    }`
          : L.pat === 3
            ? `// sergeant major: five black bars down the sides (from the back, tapering towards the belly)
    {
      float x = (u - 0.14) / 0.68;
      float b = fract(x * 5.0);
      float bar = smoothstep(0.24, 0.17, abs(b - 0.5)) * step(0.0, x) * step(x, 1.0) * smoothstep(-0.75, -0.35, h + 0.15 * (1.0 - abs(b - 0.5) * 2.0));
      c = mix(c, MARK, bar * 0.92);
      sil *= 1.0 - bar;
    }`
            : L.pat === 4
              ? `// grouper: blotches, pale and dark, over the whole of it; small dark speckles on the head
    {
      float n = fN(vec2(u * 9.0, h * 3.5)) * 0.65 + fN(vec2(u * 23.0, h * 9.0)) * 0.35;
      c = mix(c, MARK, smoothstep(0.55, 0.7, n) * 0.75);
      c = mix(c, ACC, smoothstep(0.38, 0.25, n) * 0.6);
      c = mix(c, ACC, step(0.8, fH(floor(vec2(u * 60.0, h * 14.0)))) * smoothstep(0.65, 0.85, u) * 0.7);
    }`
              : `// wrasse: pink lines wandering over the head, a magenta band along the flank, a blue cheek
    {
      float lines = smoothstep(0.08, 0.0, abs(fract((h + 0.25 * sin(u * 20.0)) * 3.0) - 0.5) - 0.38) * smoothstep(0.7, 0.85, u);
      c = mix(c, MARK, lines);
      float band = smoothstep(0.14, 0.06, abs(h + 0.05 + 0.04 * sin(u * 9.0))) * step(0.1, u) * step(u, 0.75);
      c = mix(c, MARK * 1.2, band * 0.85);
      c = mix(c, ACC, smoothstep(0.12, 0.0, abs(h + 0.3)) * smoothstep(0.75, 0.9, u) * (1.0 - lines));
      fishIri = band * 0.5;
    }`
    }
    // the gill cover's edge, the lateral line, the mouth
    float gill = abs(u - (0.79 + 0.035 * h * h + 0.01 * h));
    c *= 1.0 - 0.35 * smoothstep(0.012, 0.003, gill) * step(-0.95, h);
    c *= 1.0 - 0.12 * smoothstep(0.03, 0.0, abs(h - 0.32 + 0.12 * (1.0 - u) * (1.0 - u))) * step(0.08, u) * step(u, 0.78);
    c *= 1.0 - 0.6 * smoothstep(0.012, 0.0, abs(vSeaL.y - ${L.mouthLine.toFixed(4)})) * smoothstep(0.955, 0.985, u);
    // (the scales: a fine shimmer over the flank)
    c *= 0.94 + 0.06 * fH(floor(vec2(u * 60.0, h * 12.0)));
    fishSilver = sil;
  }
  diffuseColor.rgb = c;
}`,
    )
    .replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>
roughnessFactor = vFish.x > 1.5 ? 0.05 : vFish.x > 0.5 ? 0.55 : mix(${L.rough.toFixed(2)}, 0.2, fishSilver);`,
    )
    // (metalnessFactor is declared by its own chunk, after the roughness's: set there, or the shader does not compile and no fish is drawn)
    .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
metalnessFactor = 0.0;`)
    .replace(
      '#include <opaque_fragment>',
      `{
  // the sea's light: the sun's and the sky's down through the water to this depth (red first)
  float fD = uWSeaLevel - vSeaP.y;
  bool fIn = uWHasSea > 0.5 && fD > 0.0;
  vec3 fA = wAbsorb(wTurbidAt(max(fD, 0.0)));
  float fS = wScatter(wTurbidAt(max(fD, 0.0)));
  float sy = clamp(normalize(uWSunDir).y, 0.05, 1.0);
  float cosIn = sqrt(1.0 - (1.0 - sy * sy) / 1.777);
  vec3 Tdown = fIn ? exp(-(fA + 0.5 * fS) * fD / max(0.5, cosIn)) : vec3(1.0);
  vec3 Vw = normalize(cameraPosition - vSeaP);
  vec3 Nw = normalize(transformDirectionByInverseViewMatrix(normal, viewMatrix));
  vec3 Rw = reflect(-Vw, Nw);
  // what a silver flank mirrors: the water round it, bright towards the surface (and the sun's
  // window in it), dark below; a sheen of colour over it by the angle
  vec3 sunIn = normalize(vec3(uWSunDir.x * 0.75, max(cosIn, 0.05), uWSunDir.z * 0.75));
  vec3 skyL = uWSunCol * uWSun;
  vec3 waterL = skyL * (0.03 + 0.55 * smoothstep(-0.15, 0.9, Rw.y) + 3.5 * pow(max(dot(Rw, sunIn), 0.0), 40.0));
  float NdV = clamp(dot(Nw, Vw), 0.0, 1.0);
  vec3 iri = 0.5 + 0.5 * cos(6.2832 * (vec3(0.0, 0.33, 0.67) + NdV * 1.6 + vFish.y * 0.6));
  vec3 mirror = mix(vec3(0.85, 0.88, 0.9), iri * 1.2, ${L.iri.toFixed(2)} * fishIri);
  float fres = 0.25 + 0.75 * pow(1.0 - NdV, 2.0);
  outgoingLight += waterL * mirror * fishSilver * mix(0.55, 1.0, fres);
  // a fin: the light through it, its colour lit from behind as well
  outgoingLight += diffuseColor.rgb * skyL * fishFin * 0.28 * max(0.2, 1.0 - abs(dot(Nw, normalize(uWSunDir))));
  outgoingLight *= Tdown;
  // from above the water: its colour through the water up to the eye (under it: the scene's murk)
  if (fIn && cameraPosition.y > uWSeaLevel) {
    float k = 1.0 / max(0.3, abs(Vw.y));
    vec3 T = exp(-(fA + fS) * fD * k);
    outgoingLight = outgoingLight * T + wDeep(wTurbidAt(fD)) * skyL * Tdown * (1.0 - T);
  }
}
#include <opaque_fragment>`,
    );
}
