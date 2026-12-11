import * as THREE from 'three';
import { PURE, PART, SILT } from './waterOptics.js';

/**
 * What a fish looks like (render/seaLife.js draws them, instanced): each species its own shape,
 * its own skin, its eyes, fins you see the light through, and the sea's light on it.
 *
 *  - The shape (FISH_LOOKS[kind].shape; fishGeometry): a body lofted along its length from the
 *    tail's root to the snout, each section a rounded oblong (flat sided), the back and the belly
 *    each their own curve (the deepest point where the species has it, the head's taper to the
 *    snout, the slim root of the tail); the tail fin (forked deep as a sardine's or a snapper's, a
 *    damselfish's less, a wrasse's square, a grouper's rounded), the dorsal fin(s) and the anal fin
 *    along their stretches of the back and the belly, the pectorals out behind the gill cover, the
 *    pelvics under the chest; an eye each side, a little proud of the head (an iris round a black
 *    pupil, wet). A fish one long: the snout at z +0.5, the tail's tips at −0.5.
 *    Each vertex carries aFish (part 0 body, 1 fin, 2 eye; u along the body 0 tail root .. 1 snout,
 *    or along a fin's base; h from −1 the belly's keel to 1 the back's ridge, or the fin's kind;
 *    finT 0 at a fin's root .. 1 at its edge, an eye's radius).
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
 *   FISH_LOOKS          per species: shape, colours, pattern, silver, iridescence, fins
 *   fishGeometry(kind, detail)  the mesh (detail 1 the finest: the quality tier's)
 *   fishFragment(sh, kind)      patch a sea material's fragment shader for a species (seaLife.js)
 *   fishLightAt(depth, o)       the light (×, linear RGB) reaching a fish this deep (the tests; the GLSL's twin)
 */

const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/*
 * shape: root (z of the tail's root), deep (the body's depth / length), at (where it is deepest, u
 * 0 root .. 1 snout), wide (its breadth / length), ped (the tail root's depth against the deepest),
 * snout (the head's taper: under 1 pointed, over 1 blunt), arch / belly (how much more the back,
 * the belly bulge), mouth (the snout's height, −1..1 of the depth), fork (the tail: 1 deeply forked,
 * 0 square, < 0 rounded), tailH (half the tail's height / length), dorsal / dorsal2 / anal: [u0, u1,
 * height (/length), the height's peak along it 0..1], pect: its length, eye: [u, h, radius].
 */
export const FISH_LOOKS = {
  // Sardine (pilchard): slim, round-bellied; the back a dark blue-green, a hard line onto silver
  // flanks with a row of dark spots under it; a deeply forked tail; one small dorsal mid-back
  sardine: {
    shape: { root: -0.34, deep: 0.2, at: 0.52, wide: 0.12, ped: 0.24, snout: 0.75, arch: 0.0, belly: 0.12, mouth: 0.1, fork: 1, tailH: 0.17, dorsal: [0.42, 0.6, 0.085, 0.25], anal: [0.08, 0.2, 0.035, 0.2], pect: 0.085, pelv: 0.04, eye: [0.86, 0.22, 0.034] },
    back: [0.02, 0.07, 0.085], belly: [0.62, 0.66, 0.68], mark: [0.015, 0.03, 0.04], accent: [0.25, 0.42, 0.35], fin: [0.4, 0.45, 0.45], iris: [0.55, 0.55, 0.5],
    line: 0.42, pat: 1, silver: 1, iri: 0.75, rough: 0.28,
  },
  // Yellowtail snapper: a yellow band from the snout along the flank widening into the yellow,
  // deeply forked tail; the back olive-blue with yellow spots; the belly silvery, pinkish
  snapper: {
    shape: { root: -0.32, deep: 0.28, at: 0.55, wide: 0.12, ped: 0.28, snout: 0.85, arch: 0.08, belly: 0.0, mouth: 0.05, fork: 1, tailH: 0.21, dorsal: [0.2, 0.72, 0.07, 0.7], anal: [0.1, 0.3, 0.07, 0.4], pect: 0.13, pelv: 0.06, eye: [0.85, 0.3, 0.038] },
    back: [0.06, 0.09, 0.16], belly: [0.7, 0.6, 0.58], mark: [0.95, 0.62, 0.02], accent: [0.85, 0.6, 0.05], fin: [0.9, 0.62, 0.06], iris: [0.8, 0.35, 0.05],
    line: 0.18, pat: 2, silver: 0.55, iri: 0.2, rough: 0.35,
  },
  // Sergeant major (a damselfish): a deep, flat, oval body; silvery white with a yellow wash over
  // its back and five black bars down its sides; a short snout; the tail forked less
  damsel: {
    shape: { root: -0.27, deep: 0.5, at: 0.52, wide: 0.1, ped: 0.26, snout: 1.25, arch: 0.05, belly: 0.0, mouth: 0.1, fork: 0.55, tailH: 0.25, dorsal: [0.16, 0.8, 0.12, 0.25], anal: [0.1, 0.42, 0.13, 0.25], pect: 0.13, pelv: 0.1, eye: [0.84, 0.32, 0.048] },
    back: [0.55, 0.5, 0.12], belly: [0.66, 0.68, 0.66], mark: [0.012, 0.012, 0.014], accent: [0.75, 0.62, 0.08], fin: [0.42, 0.44, 0.42], iris: [0.6, 0.5, 0.2],
    line: 0.35, pat: 3, silver: 0.45, iri: 0.15, rough: 0.4,
  },
  // Grouper: heavy, a big head and mouth; mottled brown with pale blotches; a rounded tail; matt
  grouper: {
    shape: { root: -0.33, deep: 0.29, at: 0.48, wide: 0.17, ped: 0.38, snout: 0.9, arch: 0.05, belly: 0.05, mouth: -0.05, fork: -0.6, tailH: 0.15, dorsal: [0.18, 0.74, 0.075, 0.6], anal: [0.1, 0.3, 0.08, 0.5], pect: 0.13, pelv: 0.08, eye: [0.83, 0.42, 0.024] },
    back: [0.11, 0.075, 0.045], belly: [0.3, 0.24, 0.17], mark: [0.38, 0.33, 0.24], accent: [0.05, 0.035, 0.025], fin: [0.12, 0.08, 0.05], iris: [0.5, 0.4, 0.15],
    line: 0.0, pat: 4, silver: 0, iri: 0, rough: 0.6,
  },
  // Wrasse (a rainbow wrasse's colours): long and slim, green with pink lines over the head and a
  // magenta band along the flank; a long low dorsal; a square tail
  wrasse: {
    shape: { root: -0.34, deep: 0.24, at: 0.55, wide: 0.1, ped: 0.36, snout: 0.75, arch: 0.04, belly: 0.04, mouth: 0.05, fork: 0.1, tailH: 0.15, dorsal: [0.14, 0.76, 0.045, 0.5], anal: [0.1, 0.45, 0.045, 0.5], pect: 0.1, pelv: 0.05, eye: [0.85, 0.3, 0.03] },
    back: [0.03, 0.2, 0.09], belly: [0.25, 0.4, 0.18], mark: [0.55, 0.08, 0.2], accent: [0.08, 0.25, 0.45], fin: [0.25, 0.3, 0.1], iris: [0.7, 0.2, 0.1],
    line: 0.1, pat: 5, silver: 0.15, iri: 0.35, rough: 0.4,
  },
};

/** The body's half-depth above (top) and below (bottom) and half-breadth at u (0 the tail's root .. 1 the snout). */
export function fishSection(S, u) {
  // (the girth: from the tail's root up to the deepest, then the head's taper to the snout)
  let g;
  if (u <= S.at) g = S.ped + (1 - S.ped) * Math.pow(Math.sin((Math.PI / 2) * (u / S.at)), 0.9);
  else {
    const t = (u - S.at) / (1 - S.at);
    g = Math.pow(Math.max(0, Math.cos((Math.PI / 2) * t)), S.snout * 0.55);
  }
  const d = S.deep / 2;
  // (the back's and the belly's own curves: the belly fuller forward, the back arched behind the head)
  const fore = smooth(0.2, 0.75, u) * (1 - smooth(0.85, 1, u));
  // (a mouth high on the snout takes from the head's top there, a low one from its chin)
  const top = d * g * (1 + S.arch * fore) * (1 - Math.max(0, S.mouth) * smooth(0.8, 1, u) * 0.5);
  const bottom = d * g * (1 + S.belly * fore) * (1 - Math.max(0, -S.mouth) * smooth(0.85, 1, u) * 0.5);
  // (broad over the head and the gill covers; flat sided down to the tail)
  const w = (S.wide / 2) * Math.pow(g, 0.8) * (0.75 + 0.25 * smooth(0.2, 0.7, u));
  // (where the section's middle is: the snout at the mouth's height)
  const mid = d * S.mouth * smooth(0.75, 1, u) * 0.6;
  return { top, bottom, w, mid };
}
/** z (fish frame: snout +0.5) of u along the body. */
const zOf = (S, u) => S.root + (0.5 - S.root) * u;
/** A section's point at angle a (0 the back's ridge, π the belly's keel; + to the fish's left, x > 0). */
function ringPoint(sec, a) {
  const c = Math.cos(a), s = Math.sin(a);
  const n = 2.3;
  const e = 1 / Math.pow(Math.pow(Math.abs(c), n) + Math.pow(Math.abs(s), n), 1 / n);
  return [s * e * sec.w, sec.mid + (c >= 0 ? c * e * sec.top : c * e * sec.bottom)];
}

/**
 * The mesh of a species (indexed: the body smooth): position, normal, aFish [part, u, h, finT].
 * detail: 1 the finest (rings along it, points round each), less on a lower tier.
 */
export function fishGeometry(kind, detail = 1) {
  const L = FISH_LOOKS[kind] ?? FISH_LOOKS.sardine;
  const S = L.shape;
  const P = [], A = [], I = [];
  const nU = Math.max(8, Math.round(17 * detail)), nA = Math.max(8, Math.round(13 * detail) & ~1);
  const vert = (x, y, z, part, u, h, t) => {
    P.push(x, y, z);
    A.push(part, u, h, t);
    return P.length / 3 - 1;
  };
  // the body: rings from the tail's root to just short of the snout, closed at each end
  const rings = [];
  for (let i = 0; i <= nU; i++) {
    // (closer together towards the snout: the head's curve)
    const u = 1 - Math.pow(1 - i / nU, 1.35) * 0.995;
    const sec = fishSection(S, u);
    const z = zOf(S, u);
    const row = [];
    for (let j = 0; j < nA; j++) {
      const a = (j / nA) * Math.PI * 2;
      const [x, y] = ringPoint(sec, a);
      const h = Math.cos(a) >= 0 ? (y - sec.mid) / (sec.top || 1e-6) : (y - sec.mid) / (sec.bottom || 1e-6);
      row.push(vert(x, y, z, 0, u, Math.max(-1, Math.min(1, h)), 0));
    }
    rings.push(row);
  }
  for (let i = 0; i < nU; i++)
    for (let j = 0; j < nA; j++) {
      const a = rings[i][j], b = rings[i][(j + 1) % nA], c = rings[i + 1][(j + 1) % nA], d = rings[i + 1][j];
      I.push(a, d, b, b, d, c);
    }
  // (the ends: the snout's tip, the tail's root under its fin)
  const tip = vert(0, fishSection(S, 1).mid, 0.5, 0, 1, 0, 0);
  const rootC = vert(0, 0, zOf(S, 0) - 0.005, 0, 0, 0, 0);
  for (let j = 0; j < nA; j++) {
    I.push(rings[nU][j], tip, rings[nU][(j + 1) % nA]);
    I.push(rings[0][(j + 1) % nA], rootC, rings[0][j]);
  }
  // fins: strips from a root line to an edge (both faces drawn: the material is double sided)
  const strip = (root, edge, kindH, n) => {
    const base = P.length / 3;
    for (let k = 0; k <= n; k++) {
      const r = root(k / n), e = edge(k / n);
      vert(r[0], r[1], r[2], 1, k / n, kindH, 0);
      vert(e[0], e[1], e[2], 1, k / n, kindH, 1);
    }
    for (let k = 0; k < n; k++) {
      const a = base + k * 2;
      I.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
  };
  const fn = Math.max(3, Math.round(6 * detail));
  // the tail fin: from the root's height to its trailing edge (a fork: the middle short, the lobes long)
  const s0 = fishSection(S, 0.02);
  const zr = zOf(S, 0.02);
  const tailLen = -0.5 - zr;
  strip(
    (t) => {
      const v = t * 2 - 1;
      return [0, v * (v > 0 ? s0.top : s0.bottom) * 0.95, zr];
    },
    (t) => {
      const v = t * 2 - 1, av = Math.abs(v);
      // (forked: the edge comes in at the middle; rounded: it bulges out there)
      const reach = S.fork >= 0 ? 1 - S.fork * 0.62 * (1 - Math.pow(av, 1.6)) : 1 + S.fork * 0.35 * (av * av - 0.4);
      const yy = v * S.tailH * (S.fork >= 0 ? 1 : 0.85 + 0.15 * (1 - av));
      return [0, yy, zr + tailLen * reach * (S.fork >= 0 ? 1 : 0.85)];
    },
    -2,
    Math.max(6, fn * 2),
  );
  // the dorsal and the anal fins: along the back's ridge and the belly's keel, raked back
  const ridgeFin = (F, up, kindH) => {
    if (!F) return;
    const [u0, u1, ht, peak] = F;
    strip(
      (t) => {
        const u = u0 + (u1 - u0) * t, sec = fishSection(S, u);
        return [0, sec.mid + (up ? sec.top : -sec.bottom) * 0.96, zOf(S, u)];
      },
      (t) => {
        const u = u0 + (u1 - u0) * t, sec = fishSection(S, u);
        // (its height along it: rising to its peak, down to the last ray)
        const k = t < peak ? Math.sin((Math.PI / 2) * (t / Math.max(peak, 1e-3))) : Math.cos((Math.PI / 2) * ((t - peak) / Math.max(1 - peak, 1e-3))) * 0.75 + 0.25;
        const hgt = ht * (0.15 + 0.85 * k);
        return [0, sec.mid + (up ? sec.top + hgt : -sec.bottom - hgt), zOf(S, u) - hgt * 0.55];
      },
      kindH,
      fn,
    );
  };
  ridgeFin(S.dorsal, true, 2);
  ridgeFin(S.anal, false, -3);
  // the pectorals (behind the gill cover, low on the flank, swept back and out) and the pelvics under the chest
  for (const sd of [1, -1]) {
    const up = 0.74, sec = fishSection(S, up);
    const a = Math.PI * 0.62;
    const [x0, y0] = ringPoint(sec, a);
    const z0 = zOf(S, up);
    strip(
      (t) => [sd * x0 * 0.95, y0 + (t - 0.5) * sec.bottom * 0.35, z0 - (t - 0.5) * 0.02],
      (t) => [sd * (x0 + S.pect * 0.45), y0 - S.pect * 0.3 + (t - 0.5) * S.pect * 0.5, z0 - S.pect * (0.8 + 0.2 * Math.sin(Math.PI * t))],
      4,
      3,
    );
    const pu = 0.62, ps = fishSection(S, pu);
    const pz = zOf(S, pu);
    strip(
      (t) => [sd * ps.w * 0.3, ps.mid - ps.bottom * 0.95, pz + (t - 0.5) * 0.03],
      (t) => [sd * (ps.w * 0.3 + S.pelv * 0.35), ps.mid - ps.bottom - S.pelv * 0.55, pz - S.pelv * (0.7 + 0.3 * t)],
      5,
      2,
    );
  }
  // the eyes: a shallow dome each side, a little proud of the head
  const [eu, eh, er] = S.eye;
  const es = fishSection(S, eu);
  const ez = zOf(S, eu);
  const eyeY = es.mid + eh * es.top;
  const eyeX = (() => {
    // (the flank's breadth at the eye's height)
    const a = Math.acos(Math.max(-1, Math.min(1, eh * 0.9)));
    return ringPoint(es, a)[0];
  })();
  const ne = Math.max(6, Math.round(9 * detail));
  for (const sd of [1, -1]) {
    const c = vert(sd * (eyeX + er * 0.35), eyeY, ez, 2, 0, 0, 0);
    const ringsE = [];
    for (const [rk, out] of [[0.55, 0.28], [0.85, 0.12], [1, -0.05]]) {
      const row = [];
      for (let j = 0; j < ne; j++) {
        const a = (j / ne) * Math.PI * 2;
        row.push(vert(sd * (eyeX + er * out), eyeY + Math.sin(a) * er * rk, ez + Math.cos(a) * er * rk, 2, rk, 0, rk));
      }
      ringsE.push(row);
    }
    for (let j = 0; j < ne; j++) {
      const j1 = (j + 1) % ne;
      if (sd > 0) I.push(c, ringsE[0][j], ringsE[0][j1]);
      else I.push(c, ringsE[0][j1], ringsE[0][j]);
      for (let r = 0; r < 2; r++) {
        const a = ringsE[r][j], b = ringsE[r][j1], cc = ringsE[r + 1][j1], d = ringsE[r + 1][j];
        if (sd > 0) I.push(a, d, b, b, d, cc);
        else I.push(a, b, d, b, cc, d);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('aFish', new THREE.Float32BufferAttribute(A, 4));
  g.setIndex(I);
  g.computeVertexNormals();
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
    c *= 1.0 - 0.6 * smoothstep(0.012, 0.0, abs(vSeaL.y - ${(L.shape.deep * L.shape.mouth * 0.3).toFixed(4)})) * smoothstep(0.955, 0.985, u);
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
