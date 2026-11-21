import * as THREE from 'three';
import { halfBreadth, railY, stemX, KEEL_Y } from '../ship/frigateLayout.js';
import { villageMaterial } from './villageDrawing.js';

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
 *  - torn sails: holes cut out of the cloth (the sail's cells dropped from the shared sail mesh's
 *    index, so still one draw call), their edges frayed (darker, greyer), the shreds below a hole
 *    flapping; a sail shot away (`shotAway`) hangs from its yard in tatters, ribbons streaming
 *    down the wind;
 *  - the launch: hoisted out and in the water (abandoning her), it leaves her booms (its parts
 *    hidden in her hull's meshes) and is drawn where it floats, as built (its own few meshes).
 *
 *   holeMeshes(d)                   the two instanced meshes, made once (in her rig group)
 *   setHoles(d, marks)              the marks drawn ([{ q, n, kind, r }], her frame)
 *   setTorn(d, id, torn, away)      a sail's holes, or its tatters
 *   tatters(d, positions, s, t)     a sail shot away: its ribbons hanging from its head row
 *   setLaunchAway(d, away)          the launch's parts on her booms hidden (true) or shown
 *   launchModel(d)                  the launch as a group of its own (origin at its waterline amidships)
 */

export const HOLES = { max: 160, stove: 24, shot: 0.17 };

// ------------------------------------------------------------------ the holes

const _m = new THREE.Matrix4(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _p = new THREE.Vector3(), _s = new THREE.Vector3();

/** A ball's hole: the ragged black middle, the splinters round it standing out of the side (+z out). */
function shotHoleGeo() {
  const pos = [], col = [];
  const DARK = [0.03, 0.025, 0.02], CHAR = [0.16, 0.11, 0.07], WOOD = [0.78, 0.62, 0.42];
  const N = 16;
  const rnd = mulberry(5);
  const rim = [];
  for (let k = 0; k < N; k++) rim.push(0.5 + 0.22 * rnd());
  const at = (k, r, z = 0) => {
    const a = (k / N) * Math.PI * 2;
    return [Math.cos(a) * r, Math.sin(a) * r, z];
  };
  for (let k = 0; k < N; k++) {
    const k1 = (k + 1) % N;
    // the hole: a fan of black (a little sunk into her)
    pos.push(0, 0, -0.08, ...at(k, rim[k]), ...at(k1, rim[k1]));
    col.push(...DARK, ...DARK, ...DARK);
    // the torn rim: charred, then the splinters out to 1.0–1.7 of the hole, standing out of her
    const r2 = 0.85 + 0.15 * rnd();
    pos.push(...at(k, rim[k]), ...at(k + 0.5, r2, 0.03), ...at(k1, rim[k1]));
    col.push(...CHAR, ...CHAR, ...CHAR);
    const r3 = 1.0 + 0.7 * rnd();
    pos.push(...at(k + 0.3, rim[k] * 1.02), ...at(k + 0.5 + 0.3 * (rnd() - 0.5), r3, 0.05 + 0.12 * rnd()), ...at(k + 0.7, rim[k1] * 1.02));
    col.push(...WOOD, ...WOOD.map((v) => v * 1.08), ...WOOD);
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
    _m.scale(_s.set(r * (big ? 1.25 : 1), r, r));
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
  const { cut, holes } = away ? { ...tattersOf(nu, nv, seed), holes: [] } : holesOf(nu, nv, torn, seed);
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
  // the cloth's colour: frayed and darkened round the holes (the cells next to a cut one)
  const near = new Uint8Array(nu * nv);
  for (let j = 0; j < nv - 1; j++)
    for (let i = 0; i < nu - 1; i++)
      if (cut[j * (nu - 1) + i]) for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) near[(j + b) * nu + i + a] = 1;
  const UV = geo.attributes.uv;
  for (let k = 0; k < nu * nv; k++) {
    const v = UV.getY(s.start + k);
    const shade = 0.96 + 0.04 * Math.cos(v * 1.3);
    const f = near[k] ? 0.68 : 1;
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
