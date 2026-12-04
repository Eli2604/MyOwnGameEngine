import * as THREE from 'three';
import { halfBreadth, railY, stemX, KEEL_Y } from '../ship/frigateLayout.js';
import { villageMaterial } from './villageDrawing.js';
import { patchShader } from './shaderPatch.js';

/**
 * A frigate's damage drawn at sea (render/frigate.js FrigateDrawing; the damage itself:
 * src/ship/shipDamage.js, `damage.marks`, the sails' `torn` and `shotAway`; the boats:
 * src/ship/tactics.js abandonShip), in her own frame, batched:
 *
 *  - shot holes in her side where the balls struck (a mark each: its place, the shot's way): a
 *    ragged black hole with the splinters of her planking standing out round it, bright fresh wood
 *    against her paint; one instanced mesh for all of them (one draw call);
 *  - a ram's or the kraken's stove-in planking (the bigger marks, 'ram' and 'crush'): the planks
 *    broken in over a metre or two, their broken ends showing, the dark of her hold behind them;
 *    a second instanced mesh;
 *  - torn sails: round shot holes and long tears down the cloth, cut in its shader (tearMaterial: a
 *    row per sail of a small float texture, its holes' places and sizes in metres of the cloth; the
 *    fragment discarded inside a hole's ragged, thread-frayed edge, the cloth round it darkened and
 *    greyed), so still one draw call and no square cells; the shreds below a hole flapping; a sail
 *    shot away (`shotAway`) hangs from its yard in tatters (its cells dropped from the shared
 *    index), ribbons streaming down the wind;
 *  - the grapnels' lines (world.shipLinks, kind 'grapnel': src/ship/tactics.js lash), drawn by the
 *    ship they were thrown from: each a hemp rope from her rail to his, sagging when slack and
 *    straight when it takes the strain; just thrown, the grapnel flies across the gap on its line
 *    (an arc over a second) before it bites (one mesh for all her lines);
 *  - the launch: hoisted out and in the water (abandoning her), it leaves her booms (its parts
 *    hidden in her hull's meshes) and is drawn where it floats, as built (its own few meshes).
 *
 *   holeMeshes(d)                   the two instanced meshes, made once (in her rig group)
 *   setHoles(d, marks)              the marks drawn ([{ q, n, kind, r }], her frame)
 *   tearMaterial(d, m)              the sails' material with the tears in its shader (once)
 *   tearsOf(w, h, torn, seed)       a sail's holes for a tear 0..1 (metres of its cloth)
 *   setTorn(d, id, torn, away)      a sail's holes, or its tatters
 *   tatters(d, positions, s, t)     a sail shot away: its ribbons hanging from its head row
 *   grapnelLines(d, F, world, t)    her grapnels' lines across to the ship she is lashed to
 *   setLaunchAway(d, away)          the launch's parts on her booms hidden (true) or shown
 *   launchModel(d)                  the launch as a group of its own (origin at its waterline amidships)
 */

export const HOLES = { max: 160, stove: 24, shot: 0.17, scale: 2.7 }; // (scale: a ball's hole drawn this many times its mark's r)

// ------------------------------------------------------------------ the holes

const _m = new THREE.Matrix4(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _p = new THREE.Vector3(), _s = new THREE.Vector3();

/**
 * A ball's hole (in units of the mark's r, drawn HOLES.scale times it: an 18-pounder's ball through
 * her side leaves a hole ~0.3 m across in a splintered patch near a metre wide): the ragged black
 * middle sunk into her, a charred rim, the broken faces of her planking in bright fresh wood round it,
 * the two strakes it went through broken off and sprung out of her side along her length (the grain),
 * and long splinters standing out, most of them along the planks (+z out, x along her).
 */
function shotHoleGeo() {
  const pos = [], col = [];
  const DARK = [0.004, 0.003, 0.003], CHAR = [0.06, 0.042, 0.028], SOOT = [0.035, 0.028, 0.022], WOOD = [0.86, 0.69, 0.46], PALE = [0.95, 0.82, 0.6], OLD = [0.42, 0.3, 0.19];
  const N = 22;
  const rnd = mulberry(5);
  const tri = (p, c) => {
    pos.push(...p);
    col.push(...c);
  };
  // (stretched a little along her planks: a ball tears along the grain)
  const at = (k, r, z = 0) => {
    const a = (k / N) * Math.PI * 2;
    return [Math.cos(a) * r * 1.18, Math.sin(a) * r * 0.9, z];
  };
  const rim = [], ring = [], out = [];
  for (let k = 0; k < N; k++) {
    rim.push(0.55 + 0.22 * rnd());
    ring.push(rim[k] + 0.14 + 0.12 * rnd());
    out.push(ring[k] + 0.25 + 0.45 * rnd() * rnd());
  }
  for (let k = 0; k < N; k++) {
    const k1 = (k + 1) % N;
    // the hole: a fan of black (the dark of her gun deck behind it; hardly sunk: her planking would hide it)
    tri([0, 0, -0.04, ...at(k, rim[k], -0.02), ...at(k1, rim[k1], -0.02)], [...DARK, ...DARK, ...DARK]);
    // the charred, torn rim
    tri([...at(k, rim[k], -0.02), ...at(k, ring[k], 0.02), ...at(k1, rim[k1], -0.02)], [...DARK, ...CHAR, ...DARK]);
    tri([...at(k1, rim[k1], -0.02), ...at(k, ring[k], 0.02), ...at(k1, ring[k1], 0.02)], [...DARK, ...CHAR, ...CHAR]);
    // the soot and the scorch of the ball's passage round it, fading out into her paint
    const so = out[k] * 1.25 + 0.15, so1 = out[k1] * 1.25 + 0.15;
    tri([...at(k, ring[k], 0.012), ...at(k, so, 0.008), ...at(k1, ring[k1], 0.012)], [...CHAR, ...SOOT, ...CHAR]);
    tri([...at(k1, ring[k1], 0.012), ...at(k, so, 0.008), ...at(k1, so1, 0.008)], [...CHAR, ...SOOT, ...SOOT]);
    // the broken faces of the planking: fresh wood, ragged, standing a little out of her
    tri([...at(k, ring[k], 0.02), ...at(k + 0.5, out[k], 0.06 + 0.06 * rnd()), ...at(k1, ring[k1], 0.02)], [...CHAR, ...PALE, ...CHAR].map((v, i) => (i < 3 ? v : v)));
    tri([...at(k, ring[k], 0.02), ...at(k + 0.25, (ring[k] + out[k]) / 2, 0.05), ...at(k + 0.5, out[k], 0.06)], [...WOOD, ...WOOD, ...PALE]);
  }
  // the two strakes it broke (each ~0.22 m, ~0.75 of r): their ends broken off along her and sprung out
  for (const sy of [-0.45, 0.42]) {
    for (const side of [-1, 1]) {
      const x0 = side * (0.55 + 0.15 * rnd());
      const len = 0.8 + 0.9 * rnd();
      const x1 = x0 + side * len;
      const h = 0.36;
      const lift = 0.1 + 0.18 * rnd();
      // (its face, sprung out at the broken end, pale where it split)
      tri([x0, sy - h / 2, 0.02, x1, sy - h / 2 + 0.04, 0.01, x0, sy + h / 2, lift], [...WOOD, ...OLD, ...PALE]);
      tri([x1, sy - h / 2 + 0.04, 0.01, x1, sy + h / 2 - 0.03, 0.01, x0, sy + h / 2, lift], [...OLD, ...OLD, ...PALE]);
      // its jagged broken end
      for (let t = 0; t < 3; t++) {
        const y0 = sy - h / 2 + (t / 3) * h, y1 = sy - h / 2 + ((t + 1) / 3) * h;
        tri([x0, y0, lift * (t / 3), x0 - side * (0.15 + 0.3 * rnd()), (y0 + y1) / 2, lift * 0.8 + 0.05, x0, y1, lift * ((t + 1) / 3)], [...PALE, ...PALE, ...PALE]);
      }
    }
  }
  // long splinters standing out of her, most along the grain
  for (let k = 0; k < 16; k++) {
    const along = rnd() < 0.7;
    const a = along ? (rnd() < 0.5 ? 0 : Math.PI) + (rnd() - 0.5) * 0.6 : rnd() * Math.PI * 2;
    const c = Math.cos(a), sn = Math.sin(a);
    const r0 = 0.6 + 0.2 * rnd(), r1 = r0 + 0.7 + 1.3 * rnd() * rnd();
    const w = 0.035 + 0.04 * rnd();
    tri([c * r0 * 1.18 - sn * w, sn * r0 * 0.9 + c * w, 0.03, c * r1 * 1.18, sn * r1 * 0.9, 0.1 + 0.3 * rnd(), c * r0 * 1.18 + sn * w, sn * r0 * 0.9 - c * w, 0.03], [...WOOD, ...PALE, ...WOOD]);
  }
  return finish(pos, col);
}

/** Stove-in planking: a dark breach along her strakes, the broken planks' ends bent in (+z out, x along her). */
function stoveGeo() {
  const pos = [], col = [];
  const DARK = [0.025, 0.02, 0.018], WOOD = [0.74, 0.58, 0.38], OLD = [0.32, 0.24, 0.16];
  const rnd = mulberry(11);
  // the breach: an irregular dark lozenge, sunk in
  const N = 14;
  const rim = [];
  for (let k = 0; k < N; k++) {
    const a = (k / N) * Math.PI * 2;
    const r = 0.75 + 0.3 * rnd();
    rim.push([Math.cos(a) * r, Math.sin(a) * r * 0.5]);
  }
  for (let k = 0; k < N; k++) {
    const a = rim[k], b = rim[(k + 1) % N];
    pos.push(0, 0, -0.35, a[0], a[1], -0.02, b[0], b[1], -0.02);
    col.push(...DARK, ...DARK, ...DARK);
  }
  // the planks (strakes 0.22 m) broken in: each a slab from the edge of the breach bent inwards, its end splintered
  for (let s = -2; s <= 2; s++) {
    const y = s * 0.2;
    for (const side of [-1, 1]) {
      if (rnd() < 0.25) continue;
      const x0 = side * (0.55 + 0.25 * rnd()) * Math.sqrt(Math.max(0, 1 - (y / 0.55) ** 2));
      const len = 0.3 + 0.45 * rnd();
      const x1 = x0 - side * len;
      const zin = -(0.12 + 0.3 * rnd());
      const h = 0.085;
      // its face (bent in towards the hold) and its splintered end
      pos.push(x0, y - h, 0, x1, y - h * 0.6, zin, x1, y + h * 0.6, zin, x0, y - h, 0, x1, y + h * 0.6, zin, x0, y + h, 0);
      col.push(...OLD, ...WOOD, ...WOOD, ...OLD, ...WOOD, ...OLD);
      const tip = x1 - side * (0.08 + 0.1 * rnd());
      pos.push(x1, y - h * 0.6, zin, tip, y + (rnd() - 0.5) * 0.05, zin - 0.05, x1, y + h * 0.6, zin);
      col.push(...WOOD, ...WOOD.map((v) => v * 1.1), ...WOOD);
    }
  }
  // splinters round its edge
  for (let k = 0; k < 18; k++) {
    const a = (k / 18) * Math.PI * 2 + 0.2 * rnd();
    const r0 = 0.8, r1 = 1.0 + 0.45 * rnd();
    const c = Math.cos(a), sn = Math.sin(a) * 0.5;
    pos.push(c * r0 - sn * 0.06, sn * r0 + c * 0.03, 0, c * r1, sn * r1, 0.04 + 0.08 * rnd(), c * r0 + sn * 0.06, sn * r0 - c * 0.03, 0);
    col.push(...WOOD, ...WOOD, ...WOOD);
  }
  return finish(pos, col);
}

function finish(pos, col) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  // (seen from outside her: the normals out of the side)
  const N = g.attributes.normal;
  for (let i = 0; i < N.count; i++) N.setXYZ(i, N.getX(i) * 0.3, N.getY(i) * 0.3, 1);
  N.needsUpdate = true;
  return g;
}

function mulberry(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The two instanced meshes (made once, in her rig's group: they ride her pose). */
export function holeMeshes(d) {
  if (d.holes) return d.holes;
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  mat.name = 'frigate:holes';
  const mk = (geo, n, name) => {
    const m = new THREE.InstancedMesh(geo, mat, n);
    m.name = name;
    m.count = 0;
    m.frustumCulled = false;
    m.castShadow = false;
    m.receiveShadow = true;
    d.rig.add(m);
    return m;
  };
  d.holes = { shot: mk(shotHoleGeo(), HOLES.max, 'frigate:shot holes'), stove: mk(stoveGeo(), HOLES.stove, 'frigate:stove in'), n: -1, key: '' };
  return d.holes;
}

/**
 * Where a mark lies on her side and how it faces: her planking's surface there (halfBreadth), its
 * normal out of her; a mark on her stem (a ram's) on the stem itself, facing forward. Returns
 * { p, n } (her frame), or null (not on her side).
 */
export function onHull(q) {
  const x = q[0], y = Math.max(KEEL_Y + 0.2, Math.min(q[1], railY(q[0]) - 0.15));
  const hb = halfBreadth(x, y);
  const sx = stemX(y);
  if (hb < 0.3 || x > sx - 0.6) {
    // the stem: forward
    return { p: [sx + 0.05, y, 0], n: [1, 0, 0] };
  }
  const sg = q[2] >= 0 ? 1 : -1;
  const e = 0.2;
  const hx = (halfBreadth(x + e, y) - halfBreadth(x - e, y)) / (2 * e);
  const hy = (halfBreadth(x, Math.min(y + e, railY(x))) - halfBreadth(x, y - e)) / (2 * e);
  const n = [-hx, -hy, 1];
  const l = Math.hypot(n[0], n[1], n[2]);
  return { p: [x, y, sg * (hb + 0.04)], n: [n[0] / l, n[1] / l, (sg * n[2]) / l] };
}

/** Draw her marks (shipDamage `damage.marks`): a ball's hole or a breach each (only when they change). */
export function setHoles(d, marks) {
  const H = holeMeshes(d);
  const key = `${marks.length}:${marks.length ? marks[marks.length - 1].q.join(',') : ''}`;
  if (H.key === key) return false;
  H.key = key;
  let ns = 0, nb = 0;
  for (const mk of marks) {
    const big = mk.kind === 'ram' || mk.kind === 'crush';
    const M = big ? H.stove : H.shot;
    const k = big ? nb : ns;
    if (k >= M.instanceMatrix.count) continue;
    const at = onHull(mk.q);
    _z.set(at.n[0], at.n[1], at.n[2]);
    // (along her strakes: her x laid on the side)
    _x.set(1, 0, 0).addScaledVector(_z, -_z.x);
    if (_x.lengthSq() < 1e-4) _x.set(0, 0, at.n[0] > 0 ? -1 : 1);
    _x.normalize();
    _y.crossVectors(_z, _x);
    const r = mk.r ?? (big ? 1 : HOLES.shot);
    // (each its own turn about its normal: no two alike)
    const spin = ((mk.q[0] * 7.13 + mk.q[1] * 3.7) % 1) * Math.PI * 2;
    if (!big) {
      const c = Math.cos(spin), s = Math.sin(spin);
      const ax = _x.clone().multiplyScalar(c).addScaledVector(_y, s), ay = _y.clone().multiplyScalar(c).addScaledVector(_x, -s);
      _x.copy(ax);
      _y.copy(ay);
    }
    _m.makeBasis(_x, _y, _z);
    const k2 = big ? 1 : HOLES.scale;
    _m.scale(_s.set(r * (big ? 1.25 : k2), r * k2, r * k2));
    _m.setPosition(_p.set(at.p[0], at.p[1], at.p[2]));
    M.setMatrixAt(k, _m);
    if (big) nb++;
    else ns++;
  }
  H.shot.count = ns;
  H.stove.count = nb;
  H.shot.instanceMatrix.needsUpdate = true;
  H.stove.instanceMatrix.needsUpdate = true;
  H.n = ns + nb;
  return true;
}

// ------------------------------------------------------------------ torn sails

export const TEARS = { holes: 14 };

const TEAR_GLSL = `
uniform sampler2D tTears;
varying vec4 vTear;
varying vec2 vTearUv;
float tearH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float tearN(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(tearH(i), tearH(i + vec2(1.0, 0.0)), f.x), mix(tearH(i + vec2(0.0, 1.0)), tearH(i + vec2(1.0, 1.0)), f.x), f.y);
}
// how far (m) outside the nearest hole's ragged edge this point of the cloth is (< 0: in it)
float tearField(vec2 p) {
  float best = 1e3;
  int row = int(vTear.x + 0.5), n = int(vTear.y + 0.5);
  for (int h = 0; h < ${TEARS.holes}; h++) {
    if (h >= n) break;
    vec4 H = texelFetch(tTears, ivec2(h, row), 0);
    vec2 q = p - H.xy;
    float dd;
    if (H.w < -5.0) {
      // a shot hole: round, its edge torn in and out
      float a = atan(q.y, q.x);
      float rr = H.z * (1.0 + 0.2 * sin(a * 5.0 + H.x * 3.1) + 0.12 * sin(a * 9.0 + H.y * 1.7) + 0.07 * sin(a * 17.0 + H.z * 9.0));
      dd = length(q) - rr;
    } else {
      // a tear: down the cloth (H.w from the vertical), widest in its middle, wandering
      vec2 dir = vec2(sin(H.w), cos(H.w));
      vec2 nr = vec2(-dir.y, dir.x);
      float t = dot(q, dir);
      float u = clamp(abs(t) / H.z, 0.0, 1.0);
      float side = dot(q, nr) + 0.06 * sin(t * 6.0 + H.x) + 0.03 * sin(t * 15.0 + H.y);
      float halfw = 0.03 + 0.17 * (1.0 - u * u);
      dd = max(abs(side) - halfw, abs(t) - H.z);
    }
    best = min(best, dd);
  }
  // (frayed: the edge eaten into by the loose threads)
  return best + (tearN(p * 16.0) - 0.5) * 0.1 + (tearN(p * 60.0) - 0.5) * 0.05;
}
`;

const TEAR_COLOR = `#include <color_fragment>
if (vTear.y > 0.5) {
  float tf = tearField(vTearUv);
  if (tf < 0.0) discard;
  // (round a hole the cloth singed and dirty, greyer)
  float e = smoothstep(0.0, 0.25, tf);
  diffuseColor.rgb *= mix(vec3(0.36, 0.31, 0.26), vec3(1.0), e);
}`;

/**
 * The sails' material with the tears in it (once a drawing): the tear texture (a row per sail,
 * TEARS.holes texels each: x, y m on the cloth, the size m, the tear's angle or -9 for a round hole)
 * and its aTear attribute (row, holes) on the sail mesh.
 */
export function tearMaterial(d, m) {
  // (the texture once a drawing; a material cloned from the sails' (three.js does not copy onBeforeCompile) wrapped again)
  if (!d.tearTex) {
    const ids = Object.keys(d.sails);
    ids.forEach((id, k) => (d.sails[id].row = k));
    const rows = Math.max(1, ids.length);
    d.tearTex = new THREE.DataTexture(new Float32Array(TEARS.holes * rows * 4), TEARS.holes, rows, THREE.RGBAFormat, THREE.FloatType);
    d.tearTex.magFilter = d.tearTex.minFilter = THREE.NearestFilter;
    d.tearTex.needsUpdate = true;
  }
  const tex = d.tearTex;
  const geo = d.sailMesh?.geometry;
  if (geo && !geo.attributes.aTear) geo.setAttribute('aTear', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 4), 4));
  const key = m.customProgramCacheKey();
  patchShader(m, 'frigateDamage:347', function (shader) {
    shader.uniforms.tTears = { value: tex };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aTear;\nvarying vec4 vTear;\nvarying vec2 vTearUv;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTear = aTear;\nvTearUv = uv;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${TEAR_GLSL}`).replace('#include <color_fragment>', TEAR_COLOR);
  });
  m.customProgramCacheKey = () => `${key}|tears`;
  return m;
}

/** A sail's holes for a tear 0..1 (seeded by the sail: the same holes grow): [{ x, y, r, ang }] in metres of its cloth (ang null: a round shot hole; else a tear r long each way, ang from the vertical). */
export function tearsOf(width, height, torn, seed) {
  const R = mulberry(seed * 3 + 1);
  const n = Math.round(Math.max(0, Math.min(1, torn)) * TEARS.holes);
  const out = [];
  for (let h = 0; h < TEARS.holes; h++) {
    const tear = h % 4 === 3;
    const x = (0.1 + 0.8 * R()) * width, y = (0.1 + 0.8 * R()) * height;
    const size = tear ? Math.min(height * 0.3, 0.7 + 1.3 * R()) : Math.min(0.12 * Math.min(width, height), 0.2 + 0.4 * R() * R() + 0.15 * R());
    const ang = tear ? (R() - 0.5) * 0.9 : null;
    if (h < n) out.push({ x, y, r: size, ang });
  }
  return out;
}

/**
 * The sail's cells (quads of its grid) and where its triangles are in the shared index (once):
 * s.cells (count), s.idx0 (its first index), and the index as built (to put a mended sail back).
 */
function cellsOf(d, s) {
  if (s.idx0 != null) return;
  const idx = d.sailMesh.geometry.index;
  if (!d._sailIdx) d._sailIdx = idx.array.slice();
  // (the sails were laid down in order: each its (nu-1)(nv-1) cells, 6 indices a cell)
  let at = 0;
  for (const o of Object.values(d.sails)) {
    o.idx0 = at;
    o.cells = (o.nu - 1) * (o.nv - 1);
    at += o.cells * 6;
  }
}

/** A sail's holes for a tear 0..1 (seeded by the sail: the same holes grow), and which cells they cut. */
export function holesOf(nu, nv, torn, seed) {
  const R = mulberry(seed);
  const cut = new Uint8Array((nu - 1) * (nv - 1));
  const n = Math.round(Math.max(0, Math.min(1, torn)) * 14);
  const holes = [];
  for (let h = 0; h < 14; h++) {
    const ci = 1 + R() * (nu - 3), cj = 1 + R() * (nv - 3);
    const r = 0.55 + 1.0 * R();
    const jag = [R(), R(), R(), R()];
    if (h >= n) continue;
    holes.push({ ci, cj, r });
    for (let j = 0; j < nv - 1; j++)
      for (let i = 0; i < nu - 1; i++) {
        const dx = i + 0.5 - ci, dy = j + 0.5 - cj;
        const a = Math.atan2(dy, dx);
        const rr = r * (0.8 + 0.35 * Math.sin(a * 3 + jag[0] * 6) * jag[1] + 0.2 * Math.sin(a * 5 + jag[2] * 6) * jag[3]);
        if (dx * dx + dy * dy * 1.2 < rr * rr) cut[j * (nu - 1) + i] = 1;
      }
  }
  return { cut, holes };
}

/** Tatters: the head row kept, ribbons hanging from it (every other column or so), the rest gone. */
export function tattersOf(nu, nv, seed) {
  const R = mulberry(seed * 7 + 3);
  const cut = new Uint8Array((nu - 1) * (nv - 1));
  const ribbons = [];
  for (let i = 0; i < nu - 1; i++) {
    const keep = R() < 0.55;
    const len = keep ? 2 + Math.floor(R() * (nv - 4)) : 1;
    if (keep) ribbons.push({ i, len, ph: R() * 6.283 });
    for (let j = 0; j < nv - 1; j++) if (j >= len) cut[j * (nu - 1) + i] = 1;
  }
  return { cut, ribbons };
}

/**
 * A sail torn (0..1: holes) or shot away (away: tatters): its cells cut out of the shared index, the
 * cloth round the holes frayed (darker, greyer), the shreds below them flapping (s.flaps: its
 * vertices and how far they swing). Only when it changes.
 */
export function setTorn(d, id, torn, away) {
  const s = d.sails[id];
  if (!s) return false;
  const key = away ? 'away' : (Math.round(torn * 14) / 14).toFixed(3);
  if (s.tornKey === key) return false;
  s.tornKey = key;
  cellsOf(d, s);
  const geo = d.sailMesh.geometry;
  const I = geo.index.array, I0 = d._sailIdx;
  const C = geo.attributes.color;
  const nu = s.nu, nv = s.nv;
  const seed = (s.sail.id.length * 131 + s.sail.id.charCodeAt(0) * 17 + (s.sail.id.charCodeAt(s.sail.id.length - 1) ?? 0)) | 0;
  // (the holes in the shader: none of its cells cut for them; shot away, its tatters' cells)
  const W = s.width ?? nu, Hh = s.height ?? nv;
  const tears = away ? [] : tearsOf(W, Hh, torn, seed);
  const cut = away ? tattersOf(nu, nv, seed).cut : new Uint8Array(s.cells);
  const holes = tears.map((t) => ({ ci: (t.x / W) * (nu - 1), cj: (t.y / Hh) * (nv - 1), r: Math.max(0.6, (t.ang == null ? t.r : t.r * 0.5) / (W / (nu - 1))) }));
  if (d.tearTex && s.row != null) {
    const T = d.tearTex.image.data;
    tears.forEach((t, k) => T.set([t.x, t.y, t.r, t.ang ?? -9], (s.row * TEARS.holes + k) * 4));
    d.tearTex.needsUpdate = true;
    const A = d.sailMesh.geometry.attributes.aTear;
    for (let k = 0; k < nu * nv; k++) A.setXYZW(s.start + k, s.row, tears.length, 0, 0);
    A.needsUpdate = true;
  }
  s.tears = tears;
  s.away = !!away;
  s.ribbons = away ? tattersOf(nu, nv, seed).ribbons : null;
  // the index: a cut cell's two triangles made nothing (all three on one vertex)
  let cutN = 0;
  for (let c = 0; c < s.cells; c++) {
    const o = s.idx0 + c * 6;
    if (cut[c]) {
      cutN++;
      for (let k = 0; k < 6; k++) I[o + k] = I0[o];
    } else for (let k = 0; k < 6; k++) I[o + k] = I0[o + k];
  }
  geo.index.needsUpdate = true;
  // the cloth's colour: a sail shot away, its rags weathered darker (the holes' frayed edges: the shader's)
  const UV = geo.attributes.uv;
  for (let k = 0; k < nu * nv; k++) {
    const v = UV.getY(s.start + k);
    const shade = 0.96 + 0.04 * Math.cos(v * 1.3);
    const f = away ? 0.78 : 1;
    C.setXYZ(s.start + k, 0.97 * shade * f, 0.94 * shade * f, 0.86 * shade * (f * 0.95));
  }
  C.needsUpdate = true;
  // the shreds: under each hole, the cloth's free bottom edge flaps (its vertices and how far)
  s.flaps = [];
  if (!away)
    for (const h of holes) {
      const j = Math.min(nv - 1, Math.floor(h.cj + h.r * 0.6) + 1);
      for (let i = Math.max(0, Math.floor(h.ci - h.r * 0.5)); i <= Math.min(nu - 1, Math.ceil(h.ci + h.r * 0.5)); i++) s.flaps.push({ k: j * nu + i, a: 0.25 + 0.2 * ((i * 7) % 3), ph: i * 1.7 + j });
    }
  s.cut = cutN;
  // (drawn so now: from the shape it was last given, or as it is in the mesh)
  if (!s.last) s.last = geo.attributes.position.array.slice(s.start * 3, (s.start + nu * nv) * 3);
  if (d.setSail) d.setSail(id, s.last);
  return true;
}

/**
 * A sail shot away: from its head row (as the cloth or the furl has it: positions' first row), its
 * ribbons hanging down (the seg of its grid each row, streaming aft and to lee with the wind,
 * swinging). positions: its nu × nv × 3 (written over below the head row).
 */
export function tatters(positions, s, t, wind = [0, 0, 0]) {
  const nu = s.nu, nv = s.nv, P = positions;
  const seg = Math.max(0.4, (s.height ?? 10) / (nv - 1)) * 0.92;
  const wl = Math.hypot(wind[0], wind[2]);
  const wx = wl > 0.1 ? (wind[0] / wl) * Math.min(1, wl / 12) : 0, wz = wl > 0.1 ? (wind[2] / wl) * Math.min(1, wl / 12) : 0;
  for (let i = 0; i < nu; i++) {
    const rb = s.ribbons?.find((r) => r.i === i || r.i === i - 1);
    const ph = rb?.ph ?? i;
    for (let j = 1; j < nv; j++) {
      const o = (j * nu + i) * 3, a = ((j - 1) * nu + i) * 3;
      const sw = Math.sin(t * (3.2 + 0.4 * (i % 3)) + ph + j * 0.9) * 0.35 * Math.min(1, j / 3);
      // (down from the one above, blown out with the wind)
      let dx = wx * 0.7 + sw * 0.6, dz = wz * 0.7 + sw * 0.5, dy = -1;
      const l = Math.hypot(dx, dy, dz);
      dx /= l;
      dy /= l;
      dz /= l;
      P[o] = P[a] + dx * seg;
      P[o + 1] = P[a + 1] + dy * seg;
      P[o + 2] = P[a + 2] + dz * seg;
    }
  }
  return P;
}

/** The shreds round a torn sail's holes: their vertices swung in and out of the cloth (along its normal), now. */
export function flapShreds(positions, normals, s, t) {
  if (!s.flaps?.length) return positions;
  for (const f of s.flaps) {
    const o = f.k * 3;
    const a = f.a * Math.sin(t * 7 + f.ph);
    positions[o] += normals[o] * a;
    positions[o + 1] += normals[o + 1] * a - Math.abs(a) * 0.4;
    positions[o + 2] += normals[o + 2] * a;
  }
  return positions;
}

// ------------------------------------------------------------------ the grapnels' lines

export const ROPE = { seg: 16, sides: 5, r: 0.045, max: 6, fly: 1.1 };

function ropeMesh(d) {
  if (d.ropes) return d.ropes;
  const per = (ROPE.seg + 1) * ROPE.sides;
  const pos = new Float32Array(ROPE.max * per * 3);
  const idx = [];
  for (let r = 0; r < ROPE.max; r++)
    for (let i = 0; i < ROPE.seg; i++)
      for (let k = 0; k < ROPE.sides; k++) {
        const a = r * per + i * ROPE.sides + k, b = r * per + i * ROPE.sides + ((k + 1) % ROPE.sides);
        idx.push(a, a + ROPE.sides, b, b, a + ROPE.sides, b + ROPE.sides);
      }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(pos.length), 3));
  geo.setIndex(idx);
  geo.setDrawRange(0, 0);
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x4a3b28, roughness: 0.95 }));
  m.name = 'frigate:grapnel lines';
  m.frustumCulled = false;
  m.castShadow = false;
  d.rig.add(m);
  return (d.ropes = { mesh: m, seen: new WeakMap(), n: 0 });
}

/**
 * Her grapnels' lines (thrown from her: the links with her as A), in her frame: from her rail to the
 * point of his side (her frame now), a catenary's sag by how slack each is; for its first ROPE.fly s,
 * the grapnel's end flying over in an arc. Returns how many are drawn.
 */
export function grapnelLines(d, F, w, t) {
  const links = (w?.shipLinks ?? []).filter((L) => L.kind === 'grapnel' && L.A === F && L.B?.ship).slice(0, ROPE.max);
  if (!links.length && !d.ropes?.n) return 0;
  const R = ropeMesh(d);
  const P = R.mesh.geometry.attributes.position.array, N = R.mesh.geometry.attributes.normal.array;
  const per = (ROPE.seg + 1) * ROPE.sides;
  links.forEach((L, r) => {
    if (!R.seen.has(L)) R.seen.set(L, t);
    const age = t - R.seen.get(L);
    const a = L.a;
    const b = F.ship.toShip(L.B.ship.toWorld(L.b));
    // (flying: its end on an arc from her rail towards his; then fast, sagging as it is slack)
    const u = Math.min(1, age / ROPE.fly);
    const end = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u + 4 * u * (1 - u) * 2.5, a[2] + (b[2] - a[2]) * u];
    const span = Math.hypot(end[0] - a[0], end[1] - a[1], end[2] - a[2]);
    const slack = u < 1 ? 0.04 * span : Math.max(0.01, Math.min(0.12, ((L.rest ?? 1) - (L.len ?? span) + 1.2) * 0.06)) * span;
    let prev = null;
    for (let i = 0; i <= ROPE.seg; i++) {
      const s = i / ROPE.seg;
      const c = [a[0] + (end[0] - a[0]) * s, a[1] + (end[1] - a[1]) * s - 4 * s * (1 - s) * slack, a[2] + (end[2] - a[2]) * s];
      const s2 = Math.min(1, (i + 1) / ROPE.seg), s1 = Math.max(0, (i - 1) / ROPE.seg);
      const T = [(end[0] - a[0]) * (s2 - s1), (end[1] - a[1]) * (s2 - s1) - 4 * slack * (s2 - s2 * s2 - s1 + s1 * s1), (end[2] - a[2]) * (s2 - s1)];
      const tl = Math.hypot(...T) || 1;
      T[0] /= tl, T[1] /= tl, T[2] /= tl;
      // (a frame round it: across it level, and up)
      let X = [T[2], 0, -T[0]];
      const xl = Math.hypot(...X);
      X = xl > 1e-4 ? X.map((v) => v / xl) : [1, 0, 0];
      const Y = [T[1] * X[2] - T[2] * X[1], T[2] * X[0] - T[0] * X[2], T[0] * X[1] - T[1] * X[0]];
      for (let k = 0; k < ROPE.sides; k++) {
        const ang = (k / ROPE.sides) * Math.PI * 2;
        const cs = Math.cos(ang), sn = Math.sin(ang);
        const n = [X[0] * cs + Y[0] * sn, X[1] * cs + Y[1] * sn, X[2] * cs + Y[2] * sn];
        const o = (r * per + i * ROPE.sides + k) * 3;
        P[o] = c[0] + n[0] * ROPE.r;
        P[o + 1] = c[1] + n[1] * ROPE.r;
        P[o + 2] = c[2] + n[2] * ROPE.r;
        N[o] = n[0];
        N[o + 1] = n[1];
        N[o + 2] = n[2];
      }
      prev = c;
    }
    void prev;
  });
  R.n = links.length;
  R.mesh.geometry.setDrawRange(0, links.length * ROPE.seg * ROPE.sides * 6);
  R.mesh.geometry.attributes.position.needsUpdate = true;
  R.mesh.geometry.attributes.normal.needsUpdate = true;
  return links.length;
}

// ------------------------------------------------------------------ the launch

const LAUNCH = /^launch|^thwart$|^oar$/;

/** The launch's parts in her hull's drawing (by name: render/frigateHull.js launch()). */
export function launchParts(d) {
  return (d._launchParts ??= d.hull.parts?.list.filter((p) => LAUNCH.test(p.name ?? '')) ?? []);
}

/** The launch off her booms (away: its parts out of her hull's meshes) or back on them. */
export function setLaunchAway(d, away) {
  if (!!d.launchAway === !!away) return false;
  d.launchAway = !!away;
  for (const p of launchParts(d)) {
    if (!p.mesh || !p.range) continue;
    const P = p.mesh.geometry.attributes.position;
    const [a, n] = p.range;
    if (away) {
      p._kept ??= P.array.slice(a * 3, (a + n) * 3);
      P.array.fill(0, a * 3, (a + n) * 3);
    } else if (p._kept) P.array.set(p._kept, a * 3);
    P.needsUpdate = true;
  }
  return true;
}

/**
 * The launch as a model of its own (its parts' geometry, merged by material): its origin at its
 * waterline amidships (her layout's boat: its place on the booms `at`, a draft of 0.3 m), facing +x.
 */
export function launchModel(d) {
  if (d._launchModel !== undefined) return d._launchModel;
  const Bt = d.L.boats?.[0];
  const parts = launchParts(d);
  if (!Bt || !parts.length) return (d._launchModel = null);
  const g = new THREE.Group();
  g.name = 'frigate:launch';
  const by = new Map();
  for (const p of parts) (by.get(p.mat) ?? by.set(p.mat, []).get(p.mat)).push(p);
  const off = [-Bt.at[0], -(Bt.at[1] - 0.25 + 0.3), -Bt.at[2]];
  for (const [mat, ps] of by) {
    let n = 0;
    for (const p of ps) for (const geo of p.geos) n += geo.attributes.position.count;
    const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3);
    let o = 0;
    for (const p of ps)
      for (const geo of p.geos) {
        const A = geo.attributes.position.array;
        for (let k = 0; k < geo.attributes.position.count; k++) {
          P[(o + k) * 3] = A[k * 3] + off[0];
          P[(o + k) * 3 + 1] = A[k * 3 + 1] + off[1];
          P[(o + k) * 3 + 2] = A[k * 3 + 2] + off[2];
          C.set(p.tint, (o + k) * 3);
        }
        N.set(geo.attributes.normal.array, o * 3);
        o += geo.attributes.position.count;
      }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(N, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(C, 3));
    geo.setAttribute('aGlow', new THREE.BufferAttribute(new Float32Array(n), 1));
    geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, villageMaterial(mat, true));
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  }
  return (d._launchModel = g);
}
