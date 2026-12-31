import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../sim/rng.js';

/**
 * The kit the village's buildings and props are modelled with (the old render/villageHouse.js the house files were
 * made with, read from git by tools/authoring/makeVillageHouses.mjs; render/villageProps.js, the docks, the castle
 * court, the frigate): seeded random numbers, a few hand-made shapes (chamfered beams and
 * boards, turned and lathed pieces, staves) and the parts list a model is collected in.
 *
 * A model is a list of parts. A part is one piece that lives and dies with its own voxels (a post,
 * a wall panel, a tile, a stave): its material (a key of the palette, render/villageDrawing.js),
 * its geometry in the model's frame (metres, y up, origin at the middle of its footprint on the
 * ground, as the voxel model), a tint (the seeded variation of its colour), and whether it is
 * fine detail (`detail`: nails, studs, hinges; left out a little further away). Repeated pieces
 * (tiles, planks, staves, cobbles) are instances of one shape (`inst`: a key and a matrix): one
 * instanced mesh draws them all. A part may `follow` another (a hinge its door): it has no voxels
 * of its own and goes when that one goes.
 *
 * Everything here is plain geometry (no DOM): the tests build the models in node.
 */

/** Seeded random numbers in [0, 1) (mulberry32). */
export function rng(seed) {
  const f = mulberry32((seed * 2654435761) >>> 0 || 0x9e3779b9);
  /** A number in [a, b). */
  f.range = (lo, hi) => lo + (hi - lo) * f();
  /** Around 0, ±s. */
  f.jit = (s) => (f() * 2 - 1) * s;
  /** True with probability p. */
  f.chance = (p) => f() < p;
  /** One of a list. */
  f.pick = (list) => list[Math.floor(f() * list.length) % list.length];
  return f;
}

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/** Position and normal only (the drawing adds its own attributes; the PBR materials need no uv). */
export function clean(geo) {
  let g = geo.index ? geo.toNonIndexed() : geo;
  for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
  if (!g.attributes.normal) g.computeVertexNormals();
  return g;
}

/** A box w × h × d centred on (x, y, z). */
export function box(w, h, d, x = 0, y = 0, z = 0) {
  return clean(new THREE.BoxGeometry(w, h, d)).translate(x, y, z);
}

/** A box between two corners. */
export function boxMinMax(mn, mx) {
  return box(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2], (mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, (mn[2] + mx[2]) / 2);
}

/**
 * A prism: a closed polygon (in its own x, y) extruded `len` along +z, flat-shaded (each side its
 * own normal), its ends capped. The beams, boards and staves are made of it.
 */
export function prism(section, len) {
  const P = [];
  const N = [];
  const n = section.length;
  const push = (p, nn) => {
    P.push(p[0], p[1], p[2]);
    N.push(nn[0], nn[1], nn[2]);
  };
  for (let k = 0; k < n; k++) {
    const a = section[k];
    const b = section[(k + 1) % n];
    const ex = b[0] - a[0];
    const ey = b[1] - a[1];
    const l = Math.hypot(ex, ey) || 1;
    const nn = [ey / l, -ex / l, 0]; // (the polygon counter-clockwise: outward)
    const a0 = [a[0], a[1], 0], b0 = [b[0], b[1], 0], a1 = [a[0], a[1], len], b1 = [b[0], b[1], len];
    push(a0, nn); push(b0, nn); push(b1, nn);
    push(a0, nn); push(b1, nn); push(a1, nn);
  }
  // the ends: fans from the first corner (the sections are convex)
  for (let k = 1; k < n - 1; k++) {
    const a = section[0], b = section[k], c = section[k + 1];
    push([a[0], a[1], 0], [0, 0, -1]); push([c[0], c[1], 0], [0, 0, -1]); push([b[0], b[1], 0], [0, 0, -1]);
    push([a[0], a[1], len], [0, 0, 1]); push([b[0], b[1], len], [0, 0, 1]); push([c[0], c[1], len], [0, 0, 1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  return g;
}

/** A rectangle w × t (x, y) with its corners cut by c (an octagon; c 0: the rectangle). */
export function chamferSection(w, t, c) {
  const x = w / 2, y = t / 2;
  c = Math.min(c, x * 0.45, y * 0.45);
  if (c <= 1e-4) return [[-x, -y], [x, -y], [x, y], [-x, y]];
  return [[-x + c, -y], [x - c, -y], [x, -y + c], [x, y - c], [x - c, y], [-x + c, y], [-x, y - c], [-x, -y + c]];
}

/**
 * The frame that takes a piece made along +z (its section in x, y) from a to b: its x the
 * horizontal across it (or `side` given), its y the rest. Then `roll` about its own length.
 */
export function frameAlong(a, b, roll = 0, side = null) {
  const A = Array.isArray(a) ? V(...a) : a;
  const Bv = Array.isArray(b) ? V(...b) : b;
  const z = Bv.clone().sub(A);
  const len = z.length();
  z.normalize();
  let x = side ? (Array.isArray(side) ? V(...side) : side.clone()) : V(0, 1, 0).cross(z);
  if (x.lengthSq() < 1e-8) x = V(1, 0, 0).cross(z);
  x.sub(z.clone().multiplyScalar(x.dot(z))).normalize();
  const y = z.clone().cross(x);
  const m = new THREE.Matrix4().makeBasis(x, y, z).setPosition(A);
  if (roll) m.multiply(new THREE.Matrix4().makeRotationZ(roll));
  return { m, len };
}

/** A beam from a to b, w across (horizontal) by t, its long edges chamfered by c. */
export function beam(a, b, w, t, c = 0.012, o = {}) {
  const { m, len } = frameAlong(a, b, o.roll ?? 0, o.side);
  return prism(chamferSection(w, t, c), len).applyMatrix4(m);
}

/** A round piece (a pole, a pile, a log) from a to b, radius r0 at a and r1 at b. */
export function rod(a, b, r0, r1 = r0, seg = 8, capped = true) {
  const A = Array.isArray(a) ? V(...a) : a;
  const Bv = Array.isArray(b) ? V(...b) : b;
  const d = Bv.clone().sub(A);
  const g = clean(new THREE.CylinderGeometry(r1, r0, d.length(), seg, 1, !capped));
  const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.clone().normalize());
  return g.applyQuaternion(q).translate(A.x + d.x / 2, A.y + d.y / 2, A.z + d.z / 2);
}

/** A lathed shape: profile [[r, y], ...] turned round y (a slice phi0..phi0+dphi of it, or all). */
export function lathe(profile, seg = 16, phi0 = 0, dphi = Math.PI * 2) {
  return clean(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(Math.max(1e-4, r), y)), seg, phi0, dphi));
}

/** A ring (a hoop, a band) round y at height y: radius r, its section w tall and t thick. */
export function hoop(r, y, w, t, seg = 24) {
  return lathe([[r, y - w / 2], [r + t, y - w / 2 + t * 0.3], [r + t, y + w / 2 - t * 0.3], [r, y + w / 2]], seg);
}

/** A torus (rope coils, rings) round y. */
export function ring(R, r, seg = 20, tube = 6) {
  return clean(new THREE.TorusGeometry(R, r, tube, seg)).rotateX(Math.PI / 2);
}

/** A sphere-ish lump (a stone, a sack): radius r squashed by [sx, sy, sz], lumpy by `rough`. */
export function lump(r, s = [1, 1, 1], rough = 0.15, R = Math.random, detail = 1) {
  const g = clean(new THREE.IcosahedronGeometry(r, detail));
  const p = g.attributes.position;
  // (the same corner moved the same way wherever it is repeated: keyed by its position)
  const off = new Map();
  for (let k = 0; k < p.count; k++) {
    const key = `${p.getX(k).toFixed(4)},${p.getY(k).toFixed(4)},${p.getZ(k).toFixed(4)}`;
    if (!off.has(key)) off.set(key, 1 + (R() * 2 - 1) * rough);
    const f = off.get(key);
    p.setXYZ(k, p.getX(k) * f * s[0], p.getY(k) * f * s[1], p.getZ(k) * f * s[2]);
  }
  g.computeVertexNormals();
  return g;
}

/** Merge geometries (position, normal only). */
export function merge(geos) {
  const list = geos.filter(Boolean).map(clean);
  if (!list.length) return null;
  let n = 0;
  for (const g of list) n += g.attributes.position.count;
  const P = new Float32Array(n * 3);
  const Nn = new Float32Array(n * 3);
  let o = 0;
  for (const g of list) {
    P.set(g.attributes.position.array, o * 3);
    Nn.set(g.attributes.normal.array, o * 3);
    o += g.attributes.position.count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(Nn, 3));
  return g;
}

/**
 * The parts of a model, as it is built. `part(mat, o)` starts one (o: detail, tint [r, g, b],
 * bind: a box [min, max] in the model's frame to find its voxels in, instead of its geometry's
 * bounds); `.add(geo)` gives it geometry. `inst(key, make, mat, matrix, o)`: an instance of a
 * shape made once by `make()`.
 */
export class Parts {
  constructor(seed = 1) {
    this.list = [];
    this.shapes = new Map(); // inst key -> { geo, mat }
    this.marks = []; // for the decals (render/decals.js)
    this.R = rng(seed);
  }

  /**
   * A mark for the decals (render/decals.js), in the model's frame: 'sill', 'eaves', 'opening'
   * (a, b the ends along the wall's face, out its outward normal, y the height: the sill's, the
   * eaves', the opening's head), 'pipe' (a downpipe: a its foot on the wall's face, out), 'flue'
   * (a, b the corners of a box round a chimney's top or a hood, y where the soot starts).
   */
  mark(kind, a, b, out, y = 0) {
    this.marks.push({ kind, a, b, out, y });
  }

  part(mat, o = {}) {
    const p = { id: this.list.length, mat, geos: [], tint: o.tint ?? [1, 1, 1], detail: !!o.detail, bind: o.bind ?? null, follow: o.follow ?? null, name: o.name ?? '', lit: o.lit ?? 0 };
    p.add = (...g) => {
      for (const x of g) if (x) p.geos.push(x);
      return p;
    };
    this.list.push(p);
    return p;
  }

  /** A whole part from one or more geometries. */
  piece(mat, geos, o = {}) {
    return this.part(mat, o).add(...(Array.isArray(geos) ? geos : [geos]));
  }

  inst(key, make, mat, matrix, o = {}) {
    if (!this.shapes.has(key)) this.shapes.set(key, { geo: clean(make()), mat });
    const p = this.part(mat, o);
    p.inst = key;
    p.matrix = matrix;
    return p;
  }

  /** The part's bounds in the model's frame (its `bind` box, else its geometry's). */
  bounds(p) {
    if (p.bind) return new THREE.Box3(V(...p.bind[0]), V(...p.bind[1]));
    const b = new THREE.Box3();
    if (p.inst) {
      const s = this.shapes.get(p.inst).geo;
      s.computeBoundingBox();
      return b.copy(s.boundingBox).applyMatrix4(p.matrix);
    }
    for (const g of p.geos) {
      g.computeBoundingBox();
      b.union(g.boundingBox);
    }
    return b;
  }

  /** All of it: its bounds, and counts (parts, instances by shape, triangles). */
  stats() {
    const box = new THREE.Box3();
    const inst = {};
    let tris = 0;
    for (const p of this.list) {
      box.union(this.bounds(p));
      if (p.inst) {
        inst[p.inst] = (inst[p.inst] ?? 0) + 1;
        tris += this.shapes.get(p.inst).geo.attributes.position.count / 3;
      } else for (const g of p.geos) tris += g.attributes.position.count / 3;
    }
    return { parts: this.list.length, inst, tris, box };
  }
}

/** Plain triangles (non-indexed positions) as a geometry, its normals creased (flat across a beam's edge, smooth over a curve). */
function fromTriangles(pos) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  return toCreasedNormals(g, Math.PI / 5);
}

/**
 * A model's parts read back from its file (models/buildingFile.js buildingDrawing: PLAN3 HI, FEAT-200): its pieces as
 * parts (their triangles, tints, what they follow), its instances as instances of its stored shapes, its marks.
 */
export function partsFromDrawing(D) {
  const B = new Parts(1);
  for (const q of D.pieces) {
    const p = B.part(q.key, { tint: q.tint, detail: !!q.detail, bind: q.bind ?? null, follow: q.follow ?? null, name: q.name, lit: q.lit ?? 0 });
    if (q.pos.length) p.add(fromTriangles(q.pos));
  }
  for (const L of D.insts) {
    const S = D.shapes.get(L.object);
    if (!S) continue;
    B.inst(L.inst, () => fromTriangles(S.pos), S.key, new THREE.Matrix4().fromArray(L.matrix), { tint: L.tint, name: L.name });
  }
  B.marks = D.marks;
  return B;
}

/** A matrix: translate (x, y, z), turn by Euler angles (rx, ry, rz; order 'YXZ'), scale s. */
export function mat4(x, y, z, rx = 0, ry = 0, rz = 0, s = 1) {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ'));
  const sc = Array.isArray(s) ? V(...s) : V(s, s, s);
  return new THREE.Matrix4().compose(V(x, y, z), q, sc);
}

/** A colour tint around 1 (seeded): brightness ±b, warmth ±w. */
export function tint(R, b = 0.08, w = 0.03, base = [1, 1, 1]) {
  const k = 1 + R.jit(b);
  const t = R.jit(w);
  return [base[0] * k * (1 + t), base[1] * k, base[2] * k * (1 - t)];
}
