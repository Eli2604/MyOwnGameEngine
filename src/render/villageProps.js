import * as THREE from 'three';
import { Parts, box, boxMinMax, beam, rod, lathe, hoop, ring, lump, prism, mat4, tint, clean } from './villageKit.js';

/**
 * What of the village is still modelled in code: the landing stage of library/models/landingStage.json (planks with gaps on
 * stringers, piles with weed and barnacles at the waterline, mooring posts, rope, a coil, a net, a ladder, a barrel and
 * crates at its end) and a cobbled way (library/models/villageProp.json 'cobbles': stones laid along its line on the ground).
 * The props themselves (barrel, crate, cart, well, fence, woodpile, sacks, lantern, stall, forge, hive, dung) are
 * files, drawn from them (library/models/villageProp.json, its file named by its kind; FEAT-200, PLAN3 HN: made by
 * git e0001b44:scripts/makePropFiles.mjs from the builders that were here).
 *
 * Each returns { parts } (render/villageKit.js); the drawing ties them to their voxels
 * (render/villageDrawing.js). `ctx.ground(x, z)`: the ground's height under a point of the
 * prop's frame (cobbles lie on it), 0 without a world.
 */

const OAK = [0.92, 0.82, 0.72];

export function buildProp(kind, p, ctx = {}) {
  const B = new Parts((p.seed ?? 1) * 53 + kind.length);
  const Lo = p.layout ?? null;
  const fn = BUILD[kind];
  if (fn) fn(B, Lo, p, ctx);
  return { parts: B };
}

// ---------------------------------------------------------------- pieces

/** A barrel at (x, z): staves (instances), hoops, its head of boards (or open, a dark inside). */
function barrel(B, b) {
  const R = B.R;
  const n = 16;
  const H = b.H;
  const r = b.r;
  const belly = r * 1.1;
  const prof = (y) => r + (belly - r) * Math.sin((Math.PI * y) / H);
  // one stave: a slice of the lathed belly, a little short of its share (the joints show)
  const key = `stave${Math.round(r * 100)}x${Math.round(H * 100)}`;
  const make = () => {
    const pts = [];
    for (let k = 0; k <= 8; k++) {
      const y = (H * k) / 8;
      pts.push([prof(y), y]);
    }
    const outer = lathe(pts, 3, -Math.PI / n + 0.012, (2 * Math.PI) / n - 0.024);
    // (its inner face, for an open barrel: the same slice turned inside out, a little in)
    const inner = lathe(pts.map(([rr, y]) => [rr - 0.022, y]).reverse(), 3, -Math.PI / n + 0.012, (2 * Math.PI) / n - 0.024);
    return mergeTwo(outer, inner);
  };
  const wood = tint(R, 0.08, 0.04, [0.85, 0.72, 0.58]);
  for (let k = 0; k < n; k++) {
    const m = mat4(b.x, 0, b.z, 0, b.turn + (k * 2 * Math.PI) / n, 0, 1);
    B.inst(key, make, 'board', m, { tint: tint(R, 0.06, 0.03, wood), name: 'stave' });
  }
  const hoops = B.part('iron', { tint: tint(R, 0.1, 0.03, [0.85, 0.8, 0.78]), name: 'hoops', bind: [[b.x - r, 0, b.z - r], [b.x + r, H, b.z + r]] });
  for (const y of [0.08, 0.27, H - 0.27, H - 0.08]) hoops.add(hoop(prof(y * 1) + 0.002, y, 0.045, 0.006, 24).translate(b.x, 0, b.z));
  if (b.lid) {
    const head = B.part('board', { tint: wood.map((c) => c * 0.92), name: 'head', bind: [[b.x - r, H - 0.2, b.z - r], [b.x + r, H, b.z + r]] });
    const rr = r - 0.015;
    for (let k = -1; k <= 1; k++) {
      const w = (rr * 2) / 3;
      const zc = (k * w);
      const half = Math.sqrt(Math.max(0.01, rr * rr - (Math.abs(zc) + (k ? w / 2 : 0)) ** 2));
      head.add(box(half * 2, 0.03, w - 0.006, b.x, H - 0.05, b.z + zc));
    }
  } else {
    B.piece('water', lathe([[r - 0.02, H - 0.12], [0.001, H - 0.12]], 16).translate(b.x, 0, b.z), { name: 'inside', bind: [[b.x - r, 0, b.z - r], [b.x + r, H, b.z + r]] });
  }
}

/** Two geometries as one (position and normal). */
function mergeTwo(a, b) {
  const g = new THREE.BufferGeometry();
  const pa = a.attributes.position.array;
  const pb = b.attributes.position.array;
  const P = new Float32Array(pa.length + pb.length);
  P.set(pa);
  P.set(pb, pa.length);
  const na = a.attributes.normal.array;
  const nb = b.attributes.normal.array;
  const N = new Float32Array(na.length + nb.length);
  N.set(na);
  N.set(nb, na.length);
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  return g;
}

/** A crate of size s at (x, y, z): slats on every side (instances), corner battens, nails. */
function crate(B, c) {
  const R = B.R;
  const s = c.s;
  const wood = tint(R, 0.1, 0.05, [1, 0.9, 0.76]);
  const M = new THREE.Matrix4().compose(new THREE.Vector3(c.x, c.y, c.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), c.turn), new THREE.Vector3(1, 1, 1));
  const slats = 4;
  const sw = s / slats;
  const at = (x, y, z, rx, ry, rz, sc) => M.clone().multiply(mat4(x, y, z, rx, ry, rz, sc));
  for (let k = 0; k < slats; k++) {
    const t = -s / 2 + sw * (k + 0.5);
    const lift = R.jit(0.004);
    // the four sides (horizontal slats), the top and the bottom
    for (const [x, z, ry] of [[0, s / 2 - 0.01, 0], [0, -s / 2 + 0.01, 0], [s / 2 - 0.01, 0, Math.PI / 2], [-s / 2 + 0.01, 0, Math.PI / 2]]) B.inst('slat', () => box(1, 1, 1), 'board', at(x, s / 2 + t + lift, z, 0, ry, R.jit(0.01), [s - 0.02, sw - 0.012, 0.02]), { tint: tint(R, 0.07, 0.03, wood), name: 'slat' });
    if (R() > 0.06) B.inst('slat', () => box(1, 1, 1), 'board', at(t, s - 0.01, 0, 0, 0, 0, [sw - 0.012, 0.02, s - 0.02]), { tint: tint(R, 0.07, 0.03, wood), name: 'slat' });
  }
  const bat = B.part('board', { tint: wood.map((v) => v * 0.85), name: 'battens' });
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) bat.add(box(0.045, s, 0.045).applyMatrix4(at(sx * (s / 2 - 0.005), s / 2, sz * (s / 2 - 0.005), 0, 0, 0, 1)));
  const nails = B.part('iron', { detail: true, follow: bat.id, name: 'nails' });
  for (const [sx, sz] of [[-1, 1], [1, 1]])
    for (let k = 0; k < slats; k++) nails.add(box(0.012, 0.012, 0.006).applyMatrix4(at(sx * (s / 2 - 0.03), sw * (k + 0.5), sz * (s / 2 + 0.003), 0, 0, 0, 1)));
}

/** A coil of rope lying on the ground at (x, y, z). */
function ropeCoil(B, x, y, z, R0 = 0.22) {
  const c = B.part('rope', { tint: tint(B.R, 0.08, 0.04), name: 'coil' });
  for (let k = 0; k < 5; k++) c.add(ring(R0 - k * 0.025 + B.R.jit(0.005), 0.016, 22, 5).translate(x, y + 0.016 + (k % 2) * 0.026, z));
  c.add(ring(R0 * 0.95, 0.016, 22, 5).rotateX(0.15).translate(x + 0.02, y + 0.06, z));
  return c;
}

// ---------------------------------------------------------------- the props

const BUILD = {
  cobbles(B, Lo, p, ctx) {
    const R = B.R;
    const ground = ctx.ground ?? (() => 0);
    const { pts, half } = Lo;
    for (let k = 1; k < pts.length; k++) {
      const [ax, az] = pts[k - 1];
      const [bx, bz] = pts[k];
      const len = Math.hypot(bx - ax, bz - az);
      const ux = (bx - ax) / len;
      const uz = (bz - az) / len;
      for (let t = 0; t < len; t += 0.17) {
        for (let s = -half; s <= half; s += 0.17) {
          // worn: fewer stones towards the edges, some gone in the middle too (dirt between)
          const edge = Math.abs(s) / half;
          if (R() < 0.12 + edge * edge * 0.75) continue;
          const x = ax + ux * t - uz * s + R.jit(0.03);
          const z = az + uz * t + ux * s + R.jit(0.03);
          const sc = R.range(0.11, 0.16);
          const m = mat4(x, ground(x, z) + 0.006, z, R.jit(0.06), R() * 6.28, R.jit(0.06), [sc, sc * R.range(0.45, 0.6), sc * R.range(0.8, 1.1)]);
          B.inst('cobble', () => lump(0.5, [1, 1, 1], 0.14, R, 0), 'cobble', m, { tint: tint(R, 0.14, 0.04), name: 'cobble' });
        }
      }
    }
  },
  /** The landing stage (library/models/landingStage.json): p.length, p.ph (deck), p.sea. */
  landing(B, Lo, p) {
    const R = B.R;
    const L = p.length;
    const ph = p.ph;
    const sea = p.sea;
    const wood = tint(R, 0.06, 0.03, [0.82, 0.76, 0.68]);
    // planks across the stage, gaps between them, some shorter, a few darker (newer) or worn
    const pw = 0.19;
    for (let z = 0.05; z < L - 0.05; z += pw + 0.018) {
      const off = R.jit(0.04);
      const wl = 1.6 + R.jit(0.05);
      const m = mat4(off, ph - 0.025 + R.jit(0.004), z + pw / 2, R.jit(0.008), R.jit(0.012), R.jit(0.01), [wl, 0.045, pw]);
      const newer = R() < 0.08;
      B.inst('plank', () => box(1, 1, 1), 'board', m, { tint: newer ? [0.95, 0.8, 0.62] : tint(R, 0.12, 0.04, wood), name: 'plank' });
    }
    // stringers under them, along the stage; cross heads on each pair of piles
    for (const x of [-0.7, -0.25, 0.25, 0.7]) B.piece('oak', beam([x, ph - 0.12, 0], [x, ph - 0.12, L], 0.09, 0.15, 0.012), { tint: wood.map((c) => c * 0.85), name: 'stringer' });
    const pileZ = Array.from({ length: Math.floor(L / 2) + 1 }, (_, k) => Math.min(L - 0.2, k * 2 + 0.3));
    for (const z of pileZ) {
      B.piece('oak', beam([-0.85, ph - 0.27, z], [0.85, ph - 0.27, z], 0.14, 0.14, 0.015), { tint: wood.map((c) => c * 0.8), name: 'head' });
      for (const sx of [-1, 1]) {
        const x = sx * 0.7;
        const lean = R.jit(0.03);
        const pile = B.piece('bark', rod([x - lean, -1.5, z], [x, ph - 0.2, z + lean * 0.5], 0.12, 0.105, 10), { tint: tint(R, 0.06, 0.03, [0.62, 0.58, 0.52]), name: 'pile' });
        // the waterline: weed hanging in a ragged band, barnacles under it
        const weed = B.part('weed', { follow: pile.id, tint: tint(R, 0.12, 0.05) });
        const prof = [];
        for (let k = 0; k <= 6; k++) prof.push([0.13 + 0.02 * Math.sin(k * 2.1) + (k === 0 ? -0.01 : 0), sea - 0.5 + k * 0.11]);
        weed.add(lathe(prof, 12).translate(x, 0, z));
        for (let k = 0; k < 9; k++) {
          const a = R() * 6.28;
          const y = sea - 0.4 + R() * 0.2 + 0.25 + R.jit(0.1);
          weed.add(rod([x + Math.cos(a) * 0.125, y, z + Math.sin(a) * 0.125], [x + Math.cos(a) * 0.15, y - 0.18 - R() * 0.15, z + Math.sin(a) * 0.15], 0.02, 0.004, 3));
        }
        for (let k = 0; k < 26; k++) {
          const a = R() * 6.28;
          const y = sea - 0.6 + R() * 0.55;
          const m = mat4(x + Math.cos(a) * 0.115, y, z + Math.sin(a) * 0.115, 0, -a, Math.PI / 2, R.range(0.02, 0.035));
          B.inst('barnacle', () => lathe([[1, 0], [0.8, 0.6], [0.35, 0.8], [0.3, 0.6], [0.001, 0.55]], 6), 'barnacle', m, { tint: tint(R, 0.12, 0.04), follow: pile.id, name: 'barnacle' });
        }
      }
    }
    // the mooring posts at the end, rope round them and off to the boat; a coil, a net, a ladder
    for (const sx of [-1, 1]) {
      const z = L - 0.25;
      const post = B.piece('oak', rod([sx * 0.95, -1.0, z], [sx * 0.95, ph + 0.55, z], 0.14, 0.13, 10), { tint: tint(R, 0.06, 0.03, [0.7, 0.62, 0.55]), name: 'mooring' });
      B.part('iron', { follow: post.id, detail: true }).add(lathe([[0.135, ph + 0.53], [0.145, ph + 0.53], [0.145, ph + 0.57], [0.001, ph + 0.57]], 10).translate(sx * 0.95, 0, z));
      const rope = B.part('rope', { follow: post.id, name: 'mooringRope' });
      for (let k = 0; k < 3; k++) rope.add(ring(0.15, 0.016, 14, 4).translate(sx * 0.95, ph + 0.25 + k * 0.035, z));
      if (sx > 0) {
        const end = [0.6, sea + 0.35, L + 1.0];
        const mid = [0.85, sea + 0.25, L + 0.45];
        rope.add(rod([sx * 0.95 + 0.1, ph + 0.27, z + 0.08], mid, 0.016, 0.016, 5), rod(mid, end, 0.016, 0.016, 5));
      }
    }
    ropeCoil(B, -0.45, ph, L - 1.1);
    // a net drying over the side rail: a draped cloth, its floats
    const rail = B.piece('oak', beam([0.85, ph + 0.6, 1.0], [0.85, ph + 0.6, 3.6], 0.06, 0.06, 0.01), { tint: wood, name: 'netRail' });
    for (const z of [1.0, 3.6]) B.part('oak', { follow: rail.id, tint: wood }).add(beam([0.85, ph, z], [0.85, ph + 0.6, z], 0.07, 0.07, 0.01));
    const net = B.part('net', { follow: rail.id, tint: [0.75, 0.72, 0.62], name: 'net' });
    {
      const P = [];
      const nu = 14;
      const nv = 6;
      const pt = (u, v) => {
        const z = 1.05 + (2.5 * u) / nu;
        const hang = (v / nv) * 0.75;
        const sag = Math.sin((Math.PI * u) / nu) * 0.04;
        return [0.85 + (v < 3 ? -0.03 - v * 0.02 : 0.05 + (v - 3) * 0.04) * (v ? 1 : 0), ph + 0.63 - hang - sag + 0.03 * Math.sin(u * 1.7 + v), z];
      };
      for (let v = 0; v < nv; v++)
        for (let u = 0; u < nu; u++) {
          const a = pt(u, v), b = pt(u + 1, v), c = pt(u + 1, v + 1), d = pt(u, v + 1);
          P.push(...a, ...b, ...c, ...a, ...c, ...d, ...a, ...c, ...b, ...a, ...d, ...c);
        }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      g.computeVertexNormals();
      net.add(g);
      const floats = B.part('cloth', { follow: rail.id, detail: true, tint: [0.95, 0.75, 0.3] });
      for (let u = 1; u < nu; u += 3) {
        const q = pt(u, nv);
        floats.add(lump(0.04, [1, 0.8, 1], 0.1, R, 0).translate(q[0] + 0.02, q[1], q[2]));
      }
    }
    // the ladder down into the water off the end
    const lad = B.piece('oak', [beam([-0.35, ph, L + 0.02], [-0.35, sea - 0.6, L + 0.02], 0.05, 0.06, 0.008, { side: [1, 0, 0] }), beam([0.05, ph, L + 0.02], [0.05, sea - 0.6, L + 0.02], 0.05, 0.06, 0.008, { side: [1, 0, 0] })], { tint: wood, name: 'ladder' });
    const rungs = B.part('oak', { follow: lad.id, tint: wood });
    for (let y = ph - 0.25; y > sea - 0.55; y -= 0.28) rungs.add(rod([-0.35, y, L + 0.02], [0.05, y, L + 0.02], 0.02, 0.02, 6));
    // a fish crate and a barrel at the landward end
    crate(B, { x: 0.45, y: ph, z: 0.6, s: 0.48, turn: 0.2 });
    barrel(B, { x: -0.45, z: 0.75, r: 0.25, H: 0.75, lid: true, turn: 0.4 });
    // (the barrel and the crate on the deck: lifted onto it)
    liftLast(B, ph, 0.7);
  },
};

/** The parts added for the barrel at the landing's end stand on the deck (lift those made at y 0). */
function liftLast(B, ph) {
  for (const q of B.list) {
    if (q.name !== 'stave' && q.name !== 'hoops' && q.name !== 'head') continue;
    if (q.lifted) continue;
    q.lifted = true;
    if (q.inst) q.matrix.premultiply(new THREE.Matrix4().makeTranslation(0, ph, 0));
    else for (const g of q.geos) g.translate(0, ph, 0);
    if (q.bind) q.bind = [[q.bind[0][0], q.bind[0][1] + ph, q.bind[0][2]], [q.bind[1][0], q.bind[1][1] + ph, q.bind[1][2]]];
  }
}

/** The section of a split log (a wedge of a round, its bark side curved). */
function splitSection() {
  const r = 0.075;
  const pts = [[0, -r * 0.5]];
  for (let k = 0; k <= 5; k++) {
    const a = -0.2 + (k / 5) * (Math.PI / 2 + 0.4);
    pts.push([Math.cos(a) * r - r * 0.3, Math.sin(a) * r - r * 0.5]);
  }
  return pts;
}

/** frameAlong without importing it twice (a piece along +z from a to b, rolled). */
function frameAlongLocal(a, b, roll) {
  const A = new THREE.Vector3(...a);
  const z = new THREE.Vector3(...b).sub(A);
  const len = z.length();
  z.normalize();
  let x = new THREE.Vector3(0, 1, 0).cross(z);
  if (x.lengthSq() < 1e-8) x = new THREE.Vector3(1, 0, 0);
  x.normalize();
  const y = z.clone().cross(x);
  const m = new THREE.Matrix4().makeBasis(x, y, z).setPosition(A).multiply(new THREE.Matrix4().makeRotationZ(roll));
  return { m, len };
}

void clean;
