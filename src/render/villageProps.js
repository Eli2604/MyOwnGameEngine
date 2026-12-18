import * as THREE from 'three';
import { propLayout } from '../models/villageProp.js';
import { Parts, box, boxMinMax, beam, rod, lathe, hoop, ring, lump, prism, mat4, tint, clean } from './villageKit.js';

/**
 * The village's props modelled (models/villageProp.js, and the landing stage of
 * models/fantasyIsland.js): barrels of staves and hoops, slatted crates, a hand cart on spoked
 * wheels, the well with its winch and bucket, split-rail fences, the woodpile and its chopping
 * block, grain sacks, a lantern on its post, a market stall under a striped awning, the smith's
 * open forge, cobbles, and the landing stage (planks with gaps on stringers, piles with weed and
 * barnacles at the waterline, mooring posts, rope, a coil, a net, a ladder).
 *
 * Each returns { parts } (render/villageKit.js); the drawing ties them to their voxels
 * (render/villageDrawing.js). `ctx.ground(x, z)`: the ground's height under a point of the
 * prop's frame (cobbles lie on it), 0 without a world.
 */

const OAK = [0.92, 0.82, 0.72];

export function buildProp(kind, p, ctx = {}) {
  const B = new Parts((p.seed ?? 1) * 53 + kind.length);
  const Lo = p.layout ?? (kind === 'landing' ? null : propLayout(kind, p));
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

/** A spoked wheel round the z axis at (x, y, z): hub, spokes, felloes, an iron tyre. */
function wheel(B, x, y, z, r, spokes = 10) {
  const R = B.R;
  const wood = tint(R, 0.06, 0.03, OAK);
  const wh = B.part('oak', { tint: wood, name: 'wheel' });
  const ax = (u, v) => [x + u, y + v, z];
  for (let k = 0; k < spokes; k++) {
    const a = (k / spokes) * Math.PI * 2;
    const a1 = ((k + 1) / spokes) * Math.PI * 2;
    wh.add(rod(ax(Math.cos(a) * 0.09, Math.sin(a) * 0.09), ax(Math.cos(a) * (r - 0.07), Math.sin(a) * (r - 0.07)), 0.022, 0.017, 6));
    // the felloes: a segment of the rim between this spoke and the next
    wh.add(beam(ax(Math.cos(a) * (r - 0.045), Math.sin(a) * (r - 0.045)), ax(Math.cos(a1) * (r - 0.045), Math.sin(a1) * (r - 0.045)), 0.07, 0.08, 0.01, { side: [0, 0, 1] }));
  }
  wh.add(lathe([[0.03, -0.12], [0.08, -0.1], [0.1, -0.03], [0.1, 0.03], [0.08, 0.1], [0.03, 0.12]], 12).rotateX(Math.PI / 2).translate(x, y, z));
  const tyre = B.part('iron', { tint: [0.8, 0.78, 0.76], follow: wh.id, name: 'tyre' });
  tyre.add(lathe([[r - 0.005, -0.04], [r + 0.012, -0.04], [r + 0.012, 0.04], [r - 0.005, 0.04]], 32).rotateX(Math.PI / 2).translate(x, y, z));
  return wh;
}

/** A sack: a lumpy bag, its neck tied (the tie: rope). */
function sack(B, x, y, z, turn, fat = 1, col = [0.78, 0.68, 0.5]) {
  const R = B.R;
  const g = lump(0.25, [1.05 * fat, 0.95, 0.8 * fat], 0.1, R, 2);
  // flattened where it rests, pinched up to the neck
  const P = g.attributes.position;
  for (let k = 0; k < P.count; k++) {
    let yy = P.getY(k);
    if (yy < -0.12) yy = -0.12 - (yy + 0.12) * 0.15;
    const pinch = yy > 0.1 ? 1 - (yy - 0.1) * 2.2 : 1;
    P.setXYZ(k, P.getX(k) * pinch, yy, P.getZ(k) * pinch);
  }
  g.computeVertexNormals();
  g.rotateY(turn).translate(x, y + 0.13, z);
  const s = B.piece('sack', g, { tint: tint(R, 0.08, 0.04, col), name: 'sack' });
  B.part('rope', { detail: true, follow: s.id }).add(ring(0.05, 0.012, 10, 4).translate(x, y + 0.36, z), lump(0.06, [1, 0.6, 1], 0.3, R, 0).translate(x, y + 0.42, z));
  return s;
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
  barrel(B, Lo) {
    for (const b of Lo.barrels) barrel(B, b);
  },
  crate(B, Lo) {
    for (const c of Lo.crates) crate(B, c);
  },
  cart(B, Lo) {
    const R = B.R;
    const { L, W, bed, wheelR } = Lo;
    const wood = tint(R, 0.06, 0.03, OAK);
    const deck = B.part('board', { tint: wood, name: 'deck' });
    for (let z = -W / 2 + 0.07; z < W / 2 - 0.05; z += 0.14) deck.add(beam([-L / 2, bed, z], [L / 2, bed, z], 0.125, 0.035, 0.006));
    for (const s of [-1, 1]) {
      const side = B.part('board', { tint: tint(R, 0.05, 0.02, wood), name: 'side' });
      for (const y of [bed + 0.1, bed + 0.24]) side.add(beam([-L / 2, y, s * (W / 2 - 0.02)], [L / 2, y, s * (W / 2 - 0.02)], 0.03, 0.11, 0.006));
      for (let x = -L / 2 + 0.05; x <= L / 2; x += L / 3) side.add(beam([x, bed - 0.02, s * (W / 2 - 0.02)], [x, bed + 0.32, s * (W / 2 - 0.02)], 0.06, 0.04, 0.008, { side: [1, 0, 0] }));
      wheel(B, 0, wheelR, s * (W / 2 + 0.16), wheelR);
      // the shafts, from under the bed forward and down to the ground
      B.piece('oak', beam([-L / 2 + 0.1, bed - 0.06, s * 0.4], [L / 2 + 1.25, 0.06, s * 0.33], 0.07, 0.08, 0.012), { tint: wood, name: 'shaft' });
    }
    B.piece('iron', rod([0, wheelR, -W / 2 - 0.28], [0, wheelR, W / 2 + 0.28], 0.03, 0.03, 8), { tint: [0.8, 0.8, 0.8], name: 'axle' });
    B.piece('oak', beam([-L / 2 + 0.3, bed - 0.08, -W / 2], [-L / 2 + 0.3, bed - 0.08, W / 2], 0.08, 0.08, 0.01), { tint: wood, name: 'bolster' });
    if (Lo.load === 'sacks') {
      sack(B, -0.45, bed, -0.2, 0.3, 1.05);
      sack(B, 0.1, bed, 0.15, 1.6, 0.95);
      sack(B, -0.2, bed + 0.24, 0.0, 2.6, 0.9, [0.7, 0.62, 0.48]);
    } else {
      const hay = lump(0.6, [1.35, 0.55, 0.85], 0.18, R, 2).translate(0, bed + 0.28, 0);
      B.piece('straw', hay, { tint: tint(R, 0.06, 0.03, [1.0, 0.92, 0.7]), name: 'hay' });
      const wisps = B.part('straw', { detail: true, tint: [1.05, 0.95, 0.72] });
      for (let k = 0; k < 24; k++) wisps.add(rod([R.jit(0.7), bed + 0.3 + R.jit(0.2), R.jit(0.45)], [R.jit(0.9), bed + 0.15 + R() * 0.4, R.jit(0.6)], 0.008, 0.004, 3));
    }
  },
  well(B, Lo) {
    const R = B.R;
    const { r, ri, H, roofH } = Lo;
    // the wall: courses of stones round the shaft (instances), coping stones on top
    const courses = 4;
    const ch = (H - 0.12) / courses;
    for (let c = 0; c < courses; c++) {
      const n = 14;
      for (let k = 0; k < n; k++) {
        const a = ((k + (c % 2) * 0.5) / n) * Math.PI * 2;
        const rm = (r + ri) / 2;
        const m = mat4(Math.cos(a) * rm, ch * (c + 0.5), Math.sin(a) * rm, R.jit(0.04), -a, R.jit(0.04), [ (r - ri) * 0.95, ch * 0.92, (2 * Math.PI * rm) / n * 0.92 ]);
        B.inst('wellStone', () => lump(0.5, [1, 1, 1], 0.08, R, 1), 'stone', m, { tint: tint(R, 0.1, 0.04), name: 'stone' });
      }
    }
    for (let k = 0; k < 10; k++) {
      const a0 = (k / 10) * Math.PI * 2;
      const a1 = ((k + 1) / 10) * Math.PI * 2 - 0.03;
      const g = lathe([[ri - 0.02, H - 0.13], [r + 0.04, H - 0.13], [r + 0.04, H - 0.02], [r - 0.02, H + 0.01], [ri + 0.02, H + 0.01], [ri - 0.02, H - 0.02]], 3, a0, a1 - a0);
      B.piece('ashlar', g, { tint: tint(R, 0.06, 0.03, [0.88, 0.85, 0.8]), name: 'coping' });
    }
    B.piece('water', lathe([[ri, 0.15], [0.001, 0.15]], 20), { name: 'water' });
    B.piece('stone', lathe([[ri, H - 0.1], [ri, 0.1]], 20), { tint: [0.45, 0.45, 0.42], name: 'shaft' });
    // the posts, the winch on them, its crank; the little roof
    const wood = tint(R, 0.06, 0.03, OAK);
    const posts = [];
    for (const s of [-1, 1]) posts.push(B.piece('oak', beam([s * (r - 0.05), 0.2, 0], [s * (r - 0.05), roofH, 0], 0.13, 0.13, 0.015), { tint: wood, name: 'post' }));
    const winch = B.piece('oak', rod([-r + 0.02, 1.25, 0], [r - 0.02, 1.25, 0], 0.075, 0.075, 10), { tint: wood, name: 'winch' });
    const crank = B.part('iron', { follow: winch.id, tint: [0.75, 0.72, 0.7], name: 'crank' });
    crank.add(rod([r - 0.05, 1.25, 0], [r + 0.15, 1.25, 0], 0.016, 0.016, 6), rod([r + 0.15, 1.25, 0], [r + 0.15, 1.05, 0.08], 0.016, 0.016, 6), rod([r + 0.15, 1.05, 0.08], [r + 0.3, 1.05, 0.08], 0.022, 0.022, 6));
    const rope = B.part('rope', { follow: winch.id, name: 'rope' });
    for (let k = 0; k < 6; k++) rope.add(ring(0.085, 0.013, 14, 4).rotateZ(Math.PI / 2).translate(-0.15 + k * 0.03, 1.25, 0));
    rope.add(rod([0.0, 1.17, 0.06], [0.05, H + 0.32, 0.2], 0.012, 0.012, 4));
    // the bucket on the coping: staves and a hoop, its bail
    const bk = B.part('board', { tint: tint(R, 0.06, 0.03, [0.82, 0.7, 0.55]), name: 'bucket' });
    bk.add(lathe([[0.001, 0], [0.12, 0], [0.13, 0.01], [0.15, 0.28], [0.135, 0.28], [0.115, 0.03], [0.001, 0.03]], 14).translate(0.05, H + 0.01, 0.3));
    const bh = B.part('iron', { follow: bk.id, detail: true });
    bh.add(hoop(0.14, 0.06, 0.025, 0.005, 16).translate(0.05, H + 0.01, 0.3), hoop(0.147, 0.24, 0.025, 0.005, 16).translate(0.05, H + 0.01, 0.3));
    bh.add(ring(0.15, 0.007, 16, 4).rotateX(Math.PI / 2).rotateY(0.3).translate(0.05, H + 0.3, 0.3));
    // the roof: two boarded slopes with shingles (instances) on a ridge beam
    B.piece('oak', beam([-r - 0.2, roofH + 0.05, 0], [r + 0.2, roofH + 0.05, 0], 0.12, 0.14, 0.012), { tint: wood, name: 'ridge' });
    const pitch = Math.atan2(0.55, 0.75);
    for (const s of [-1, 1]) {
      const bd = B.part('board', { tint: wood, name: 'roofBoards' });
      bd.add(box(2 * r + 0.3, 0.03, 0.93).applyMatrix4(mat4(0, roofH + 0.22, s * 0.37, s * pitch, 0, 0, 1)));
      for (let row = 0; row < 5; row++)
        for (let x = -r - 0.15 + (row % 2) * 0.08 + 0.08; x < r + 0.15; x += 0.16) {
          // (t: up the slope from the eaves; the boards' top under them)
          const t = 0.13 + row * 0.17;
          const m = mat4(x, roofH - 0.05 + t * Math.sin(pitch) + 0.035, s * (0.75 - t * Math.cos(pitch)), s * (pitch + 0.04), R.jit(0.03), 0, [0.15, 0.014, 0.26]);
          B.inst('wellShingle', () => box(1, 1, 1), 'shingle', m, { tint: tint(R, 0.15, 0.04, [0.85, 0.8, 0.72]), name: 'shingle' });
        }
    }
    void posts;
  },
  fence(B, Lo) {
    const R = B.R;
    const wood = tint(R, 0.06, 0.03, [0.82, 0.76, 0.66]);
    for (const q of Lo.posts) {
      const top = [q.x + q.lean * q.h, q.h, q.lean * 0.3];
      const pt = B.piece('bark', rod([q.x, -0.1, 0], top, 0.065, 0.055, 7), { tint: tint(R, 0.06, 0.03, wood), name: 'post' });
      B.part('wood', { follow: pt.id, tint: wood }).add(lathe([[0.056, 0], [0.04, 0.05], [0.001, 0.1]], 7).translate(top[0], top[1], top[2]));
    }
    for (let k = 1; k < Lo.posts.length; k++) {
      const a = Lo.posts[k - 1];
      const b = Lo.posts[k];
      for (const y of [0.42, 0.85]) {
        if (k === Lo.broken && y > 0.6) {
          // a broken rail: one half hanging down to the ground
          const mid = [(a.x + b.x) / 2, 0.1, 0.12];
          B.piece('wood', beam([a.x + a.lean * y, y, 0.07], mid, 0.07, 0.05, 0.015, { roll: 0.4 }), { tint: wood, name: 'rail' });
          continue;
        }
        const sag = 0.025 + R() * 0.02;
        const pa = [a.x + a.lean * y - 0.05, y + R.jit(0.02), 0.07 + a.lean * 0.3 * y];
        const pb = [b.x + b.lean * y + 0.05, y + R.jit(0.02), 0.07 + b.lean * 0.3 * y];
        const pm = [(pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2 - sag, (pa[2] + pb[2]) / 2];
        // a split rail: rough, triangular in section, its two halves meeting at a slight kink
        const sec = [[-0.045, -0.03], [0.045, -0.03], [0.0, 0.045]];
        const half = (p0, p1) => {
          const { m, len } = frameAlongLocal(p0, p1, R.jit(0.3));
          return prism(sec, len).applyMatrix4(m);
        };
        B.piece('wood', [half(pa, pm), half(pm, pb)], { tint: tint(R, 0.07, 0.03, wood), name: 'rail' });
      }
    }
  },
  woodpile(B, Lo) {
    const R = B.R;
    const { L, H, D } = Lo;
    // split logs, stacked in rows, ends out (instances: split and round)
    const rows = Math.round(H / 0.14);
    for (let r = 0; r < rows; r++) {
      const y = 0.08 + r * 0.135;
      for (let x = -L / 2 + 0.07 + (r % 2) * 0.06; x < L / 2 - 0.05; x += 0.135 + R() * 0.02) {
        const len = D * R.range(0.92, 1.08);
        const split = R() < 0.65;
        const m = mat4(x + R.jit(0.01), y + R.jit(0.012), R.jit(0.04), R.jit(0.04), 0, R() * 6.28, [1 + R.jit(0.15), 1 + R.jit(0.15), len]);
        B.inst(split ? 'logSplit' : 'logRound', split ? () => prism(splitSection(), 1).translate(0, 0, -0.5) : () => rod([0, 0, -0.5], [0, 0, 0.5], 0.06, 0.06, 8), split ? 'wood' : 'bark', m, { tint: tint(R, 0.12, 0.05, split ? [1, 0.9, 0.75] : [0.9, 0.85, 0.8]), name: 'log' });
      }
    }
    const wood = tint(R, 0.06, 0.03, OAK);
    for (const s of [-1, 1]) B.piece('bark', rod([s * (L / 2 + 0.06), 0, 0], [s * (L / 2 + 0.06) + R.jit(0.04), H + 0.15, 0], 0.05, 0.045, 7), { tint: wood, name: 'post' });
    // a rough roof board over it
    B.piece('board', box(L + 0.35, 0.03, D + 0.25).applyMatrix4(mat4(0, H + 0.12, 0, -0.12, 0, 0, 1)), { tint: wood, name: 'cover' });
    // the chopping block with an axe in it, chips round it
    const bx = L / 2 + 0.55;
    const blk = B.piece('bark', rod([bx, 0, 0.25], [bx, 0.45, 0.25], 0.22, 0.21, 12), { tint: wood, name: 'block' });
    B.part('endgrain', { follow: blk.id, tint: [0.95, 0.85, 0.7] }).add(lathe([[0.2, 0.451], [0.001, 0.451]], 12).translate(bx, 0, 0.25));
    const axe = B.part('oak', { follow: blk.id, detail: true, tint: OAK });
    axe.add(rod([bx + 0.02, 0.5, 0.22], [bx + 0.45, 0.78, 0.15], 0.018, 0.016, 6));
    B.part('iron', { follow: blk.id, detail: true }).add(box(0.12, 0.09, 0.015).applyMatrix4(mat4(bx + 0.01, 0.47, 0.23, 0, 0.15, 0.55, 1)));
    const chips = B.part('wood', { detail: true, tint: [1, 0.92, 0.78] });
    for (let k = 0; k < 18; k++) chips.add(box(0.05 + R() * 0.04, 0.012, 0.025).applyMatrix4(mat4(bx + R.jit(0.45), 0.008, 0.25 + R.jit(0.3), 0, R() * 6.28, 0, 1)));
  },
  sacks(B, Lo) {
    for (const s of Lo.sacks) sack(B, s.x, s.y, s.z, s.turn, s.fat);
  },
  lantern(B, Lo) {
    const R = B.R;
    const H = Lo.H;
    const post = B.piece('oak', beam([0, -0.1, 0], [0, H, 0], 0.12, 0.12, 0.02), { tint: tint(R, 0.06, 0.03, OAK), name: 'post' });
    const arm = B.part('iron', { follow: post.id, tint: [0.7, 0.68, 0.66], name: 'arm' });
    arm.add(beam([0, H - 0.15, 0.04], [0, H - 0.15, 0.45], 0.02, 0.03, 0.004), beam([0, H - 0.45, 0.05], [0, H - 0.18, 0.3], 0.015, 0.02, 0.004));
    arm.add(ring(0.06, 0.008, 12, 4).rotateZ(Math.PI / 2).translate(0, H - 0.27, 0.32));
    const lamp = B.part('iron', { tint: [0.55, 0.5, 0.48], name: 'lantern', bind: [[-0.12, H - 0.8, 0.22], [0.12, H - 0.35, 0.48]] });
    const cx = 0;
    const cz = 0.35;
    const y0 = H - 0.72;
    const y1 = H - 0.42;
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) lamp.add(box(0.015, y1 - y0, 0.015, cx + sx * 0.075, (y0 + y1) / 2, cz + sz * 0.075));
    lamp.add(box(0.18, 0.025, 0.18, cx, y0, cz), lathe([[0.11, y1], [0.11, y1 + 0.02], [0.03, y1 + 0.1], [0.015, y1 + 0.14], [0.001, y1 + 0.14]], 4, Math.PI / 4).translate(cx, 0, cz));
    lamp.add(ring(0.03, 0.006, 10, 4).rotateX(Math.PI / 2).translate(cx, y1 + 0.17, cz));
    // the glass, lit from inside (its own glow: the drawing keeps it lit)
    const glass = B.part('glass', { follow: lamp.id, tint: [1, 0.85, 0.6], name: 'lanternGlass', lit: 0.6 });
    glass.add(box(0.14, y1 - y0 - 0.03, 0.14, cx, (y0 + y1) / 2, cz));
  },
  stall(B, Lo) {
    const R = B.R;
    const { W, D, H, counter } = Lo;
    const wood = tint(R, 0.06, 0.03, OAK);
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) B.piece('oak', beam([sx * W / 2, 0, sz * D / 2], [sx * W / 2, sz > 0 ? H - 0.25 : H, sz * D / 2], 0.09, 0.09, 0.012), { tint: wood, name: 'post' });
    const top = B.part('board', { tint: wood, name: 'counter' });
    for (let z = -D / 2 + 0.06; z < D / 2; z += 0.13) top.add(beam([-W / 2 - 0.05, counter - 0.02, z], [W / 2 + 0.05, counter - 0.02, z], 0.12, 0.035, 0.006));
    const front = B.part('board', { tint: wood.map((v) => v * 0.9), name: 'front' });
    for (let x = -W / 2 + 0.07; x < W / 2; x += 0.14) front.add(beam([x, 0.1, D / 2 + 0.02], [x, counter - 0.04, D / 2 + 0.02], 0.13, 0.025, 0.006, { side: [1, 0, 0] }));
    // the awning: a striped cloth on its frame, sloping to the front, its front edge scalloped
    const red = Lo.stripes === 'red' ? [0.85, 0.22, 0.18] : [0.25, 0.4, 0.75];
    const n = 9;
    const zb = -D / 2 - 0.1;
    const zf = D / 2 + 0.4;
    const yb = H - 0.02;
    const yf = H - 0.47;
    for (let k = 0; k < n; k++) {
      const xa = -W / 2 - 0.15 + ((W + 0.3) * k) / n;
      const xb = -W / 2 - 0.15 + ((W + 0.3) * (k + 1)) / n;
      const P = [];
      const seg = 6;
      for (let j = 0; j < seg; j++) {
        const t0 = j / seg;
        const t1 = (j + 1) / seg;
        const pt = (x, t) => [x, yb + (yf - yb) * t - Math.sin(Math.PI * t) * 0.05, zb + (zf - zb) * t];
        const a = pt(xa, t0), b = pt(xb, t0), c = pt(xb, t1), d = pt(xa, t1);
        P.push(...a, ...c, ...b, ...a, ...d, ...c);
      }
      // the scallop: a half disc hanging off the front edge
      const fc = [(xa + xb) / 2, yf, zf];
      for (let j = 0; j < 6; j++) {
        const a0 = Math.PI + (Math.PI * j) / 6;
        const a1 = Math.PI + (Math.PI * (j + 1)) / 6;
        const rr = (xb - xa) / 2;
        P.push(fc[0], fc[1], fc[2], fc[0] + Math.cos(a0) * rr, fc[1] + Math.sin(a0) * rr * 0.9, fc[2] + 0.01, fc[0] + Math.cos(a1) * rr, fc[1] + Math.sin(a1) * rr * 0.9, fc[2] + 0.01);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      g.computeVertexNormals();
      // (both faces: under the awning too)
      const back = g.clone();
      const bp = back.attributes.position;
      for (let v = 0; v < bp.count; v += 3) {
        const x = bp.getX(v), y = bp.getY(v), z = bp.getZ(v);
        bp.setXYZ(v, bp.getX(v + 1), bp.getY(v + 1), bp.getZ(v + 1));
        bp.setXYZ(v + 1, x, y, z);
      }
      back.computeVertexNormals();
      B.piece('cloth', [g, back], { tint: k % 2 ? [0.95, 0.92, 0.85] : red.map((c) => c * (1 + R.jit(0.05))), name: 'awning' });
    }
    B.part('oak', { tint: wood }).add(beam([-W / 2 - 0.15, yf - 0.02, zf - 0.02], [W / 2 + 0.15, yf - 0.02, zf - 0.02], 0.04, 0.05, 0.008), beam([-W / 2 - 0.15, yb, zb], [W / 2 + 0.15, yb, zb], 0.05, 0.05, 0.008));
    // baskets of produce on the counter: apples, cabbages, a few loaves
    const goods = [[[0.85, 0.15, 0.1], 0.04], [[0.55, 0.75, 0.3], 0.07], [[0.75, 0.5, 0.25], 0.06]];
    for (let k = 0; k < 3; k++) {
      const x = -W / 2 + 0.4 + k * ((W - 0.8) / 2);
      const bkt = B.part('straw', { tint: [0.85, 0.7, 0.5], name: 'basket' });
      bkt.add(lathe([[0.001, 0], [0.2, 0.0], [0.24, 0.14], [0.22, 0.14], [0.18, 0.02], [0.001, 0.02]], 14).translate(x, counter, 0));
      const [col, rr] = goods[k];
      const g = B.part(k === 2 ? 'board' : 'petal', { follow: bkt.id, tint: col });
      for (let j = 0; j < (k === 1 ? 6 : 12); j++) g.add(lump(rr, k === 2 ? [1.6, 0.8, 1] : [1, 0.95, 1], 0.12, R, 1).translate(x + R.jit(0.13), counter + 0.1 + R() * 0.06, R.jit(0.13)));
    }
    ropeCoil(B, W / 2 + 0.4, 0, -0.2, 0.18);
  },
  forge(B, Lo) {
    const R = B.R;
    const { W, D, H, back } = Lo;
    const stoneT = tint(R, 0.05, 0.02);
    const wood = tint(R, 0.06, 0.03, OAK);
    // the walls in pieces
    for (let x = -W / 2; x < W / 2 - 0.01; x += W / 3)
      for (const [y0, y1] of [[0, H / 2], [H / 2, H]]) B.piece('stone', boxMinMax([x, y0, -D / 2], [x + W / 3, y1, -D / 2 + 0.4]), { tint: tint(R, 0.04, 0.02, stoneT), name: 'wall' });
    for (const s of [-1, 1]) B.piece('stone', boxMinMax([s > 0 ? W / 2 - 0.35 : -W / 2, 0, -D / 2 + 0.4], [s > 0 ? W / 2 : -W / 2 + 0.35, 1.1, D / 2 - 0.6]), { tint: stoneT, name: 'sideWall' });
    for (const s of [-1, 1]) B.piece('ashlar', boxMinMax([s > 0 ? W / 2 - 0.38 : -W / 2 - 0.03, 1.1, -D / 2 + 0.4], [s > 0 ? W / 2 + 0.03 : -W / 2 + 0.38, 1.18, D / 2 - 0.58]), { tint: [0.85, 0.82, 0.78], name: 'coping' });
    // the posts and the lean-to roof: rafters, boards, shingles
    for (const s of [-1, 1]) B.piece('oak', beam([s * (W / 2 - 0.15), 0, D / 2 - 0.16], [s * (W / 2 - 0.15), back, D / 2 - 0.16], 0.17, 0.17, 0.02), { tint: wood, name: 'post' });
    B.piece('oak', beam([-W / 2 - 0.2, back + 0.08, D / 2 - 0.16], [W / 2 + 0.2, back + 0.08, D / 2 - 0.16], 0.18, 0.2, 0.02), { tint: wood, name: 'beam' });
    const zb = -D / 2 - 0.2;
    const zf = D / 2 + 0.4;
    const yb = H + 0.2;
    const yf = back;
    const roofAt = (z) => yb + ((z - zb) / (zf - zb)) * (yf - yb);
    const pitch = Math.atan2(yb - yf, zf - zb);
    for (let x = -W / 2 + 0.1; x <= W / 2; x += 0.6) B.piece('oak', beam([x, roofAt(zb) - 0.1, zb], [x, roofAt(zf) - 0.1, zf], 0.07, 0.12, 0.01), { tint: wood, name: 'rafter' });
    const Ls = Math.hypot(zf - zb, yb - yf);
    for (let row = 0, d = 0.12; d < Ls - 0.05; d += 0.15, row++)
      for (let x = -W / 2 - 0.25 + (row % 2) * 0.09 + 0.09; x < W / 2 + 0.25; x += 0.18) {
        if (x > -W / 2 + 0.55 && x < -W / 2 + 1.55 && Math.abs(zf - d * Math.cos(pitch) - (-D / 2 + 0.7)) < 0.32) continue; // (the chimney through it)
        const z = zf - d * Math.cos(pitch);
        const m = mat4(x + R.jit(0.01), roofAt(z) + 0.012, z, pitch + 0.035, R.jit(0.03), 0, [0.17 * R.range(0.85, 1), 0.013, 0.36]);
        B.inst('shingle', () => box(1, 1, 1), 'shingle', m, { tint: tint(R, 0.15, 0.04, [0.82, 0.76, 0.68]), name: 'shingle' });
      }
    // the hearth: a block of stone, its fire pot of glowing coal, the hood and chimney
    const hx0 = -W / 2 + 0.45;
    const hx1 = -W / 2 + 1.65;
    const hz0 = -D / 2 + 0.4;
    const hz1 = -D / 2 + 1.25;
    B.piece('stone', boxMinMax([hx0, 0, hz0], [hx1, 0.75, hz1]), { tint: stoneT.map((c) => c * 0.85), name: 'hearth' });
    B.piece('ashlar', boxMinMax([hx0 - 0.03, 0.75, hz0], [hx1 + 0.03, 0.82, hz1 + 0.03]), { tint: [0.6, 0.58, 0.55], name: 'hearthTop' });
    const coal = B.part('coal', { name: 'coal', lit: 0.75, bind: [[hx0 + 0.3, 0.75, hz0 + 0.15], [hx1 - 0.3, 0.95, hz1 - 0.2]] });
    for (let k = 0; k < 40; k++) coal.add(lump(0.035 + R() * 0.02, [1, 0.7, 1], 0.3, R, 0).translate(R.range(hx0 + 0.35, hx1 - 0.35), 0.83 + R() * 0.04, R.range(hz0 + 0.18, hz1 - 0.22)));
    const hood = B.part('brick', { tint: tint(R, 0.05, 0.02), name: 'hood' });
    hood.add(lathe([[0.62, 0], [0.62, 0.08], [0.3, 0.6], [0.3, 0.65]], 4, Math.PI / 4).scale(1, 1, 0.75).translate((hx0 + hx1) / 2, 1.55, -D / 2 + 0.72));
    hood.add(box(0.5, H + 1.4 - 2.2, 0.4, (hx0 + hx1) / 2, (2.2 + H + 1.4) / 2, -D / 2 + 0.72));
    B.piece('ashlar', box(0.6, 0.08, 0.5, (hx0 + hx1) / 2, H + 1.42, -D / 2 + 0.72), { tint: [0.55, 0.52, 0.5], name: 'chimneyCap' });
    // (the soot over the hood and up the wall behind it: render/decals.js)
    B.mark('flue', [hx0, 0, hz0], [hx1, 0, hz1], null, 1.45);
    // the bellows: two boards, the leather between them pleated, a nozzle to the hearth, the lever
    const bx = -W / 2 + 2.1;
    const bz = -D / 2 + 0.8;
    const bel = B.part('leather', { tint: tint(R, 0.08, 0.04, [0.9, 0.85, 0.8]), name: 'bellows' });
    bel.add(lathe([[0.001, 0], [0.3, 0.0], [0.33, 0.05], [0.29, 0.1], [0.33, 0.15], [0.29, 0.2], [0.31, 0.24], [0.001, 0.24]], 12).scale(1, 1, 0.6).translate(bx, 0.68, bz));
    const bb = B.part('board', { follow: bel.id, tint: wood });
    bb.add(box(0.72, 0.035, 0.46, bx - 0.03, 0.67, bz), box(0.72, 0.035, 0.46, bx - 0.03, 0.93, bz));
    B.part('iron', { follow: bel.id, tint: [0.7, 0.6, 0.5] }).add(rod([bx - 0.35, 0.8, bz], [hx1 - 0.05, 0.8, bz], 0.03, 0.02, 6));
    B.part('oak', { follow: bel.id, tint: wood }).add(rod([bx + 0.1, 0.95, bz], [bx + 0.15, 1.7, bz + 0.2], 0.025, 0.025, 6), box(0.08, 0.6, 0.08, bx + 0.32, 0.3, bz));
    // the anvil on its stump
    const stump = B.piece('bark', rod([0.55, 0, 0.1], [0.55, 0.5, 0.1], 0.25, 0.24, 12), { tint: wood, name: 'stump' });
    B.part('endgrain', { follow: stump.id, tint: [0.8, 0.7, 0.55] }).add(lathe([[0.23, 0.501], [0.001, 0.501]], 12).translate(0.55, 0, 0.1));
    const anv = B.part('iron', { tint: [0.55, 0.55, 0.57], name: 'anvil', bind: [[0.25, 0.48, -0.05], [0.9, 0.82, 0.25]] });
    anv.add(box(0.36, 0.08, 0.2, 0.55, 0.54, 0.1), box(0.2, 0.12, 0.12, 0.55, 0.64, 0.1), box(0.42, 0.09, 0.15, 0.55, 0.745, 0.1));
    anv.add(lathe([[0.07, 0], [0.045, 0.1], [0.001, 0.2]], 8).rotateZ(-Math.PI / 2).scale(1, 0.75, 1).translate(0.76, 0.74, 0.1));
    // the quench trough of planks, its water dark
    const tx = W / 2 - 0.675;
    const tz = -D / 2 + 1.0;
    const tr = B.part('board', { tint: tint(R, 0.06, 0.03, [0.7, 0.6, 0.5]), name: 'trough' });
    tr.add(box(0.55, 0.05, 1.1, tx, 0.05, tz), box(0.05, 0.55, 1.1, tx - 0.25, 0.3, tz), box(0.05, 0.55, 1.1, tx + 0.25, 0.3, tz), box(0.55, 0.55, 0.05, tx, 0.3, tz - 0.53), box(0.55, 0.55, 0.05, tx, 0.3, tz + 0.53));
    B.part('water', { follow: tr.id }).add(box(0.45, 0.01, 1.0, tx, 0.47, tz));
    // the tools on the back wall: a rail of pegs, tongs, hammers, horseshoes
    const wz = -D / 2 + 0.41;
    const rail = B.piece('oak', box(1.8, 0.08, 0.05, 0.6, 1.75, wz + 0.025), { tint: wood, name: 'toolRail' });
    const tools = B.part('iron', { follow: rail.id, tint: [0.5, 0.5, 0.52], name: 'tools' });
    for (let k = 0; k < 5; k++) {
      const x = -0.1 + k * 0.35;
      if (k % 2) {
        tools.add(rod([x - 0.03, 1.72, wz + 0.06], [x - 0.06, 1.05, wz + 0.06], 0.009, 0.009, 4), rod([x + 0.03, 1.72, wz + 0.06], [x + 0.07, 1.05, wz + 0.06], 0.009, 0.009, 4));
      } else {
        B.part('oak', { follow: rail.id, tint: wood }).add(rod([x, 1.7, wz + 0.06], [x, 1.25, wz + 0.06], 0.014, 0.014, 5));
        tools.add(box(0.12, 0.05, 0.05, x, 1.22, wz + 0.06));
      }
    }
    for (let k = 0; k < 3; k++) tools.add(ring(0.06, 0.009, 10, 4).rotateX(Math.PI / 2).translate(1.35 + k * 0.15, 1.6, wz + 0.04));
    // coal and a bucket by the hearth, a scatter of scale on the floor
    const sacks = B.part('sack', { tint: [0.4, 0.38, 0.36], name: 'coalSack' });
    sacks.add(lump(0.2, [1, 1.2, 0.9], 0.12, R, 1).translate(hx1 + 0.1, 0.2, hz1 + 0.35));
  },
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
  /** Bee skeps on a bench (models/villageProp.js 'hive'): domes of coiled straw rope, an entrance at each one's foot. */
  hive(B, Lo) {
    const R = B.R;
    const { L, D, bench, skeps } = Lo;
    const wood = tint(R, 0.06, 0.03, OAK);
    const top = B.part('board', { tint: wood, name: 'bench' });
    for (let z = -D / 2 + 0.08; z < D / 2; z += 0.17) top.add(beam([-L / 2, bench - 0.02, z], [L / 2, bench - 0.02, z], 0.16, 0.04, 0.006));
    for (const s of [-1, 1]) B.piece('oak', beam([s * (L / 2 - 0.12), 0, 0], [s * (L / 2 - 0.12), bench - 0.04, 0], 0.1, 0.1, 0.012), { tint: wood, name: 'leg' });
    for (const k of skeps) {
      // the coils: one torus of straw rope a turn, smaller up the dome
      const coils = Math.round(k.H / 0.045);
      const straw = tint(R, 0.07, 0.03, [1.02, 0.9, 0.62]);
      const sk = B.part('straw', { tint: straw, name: 'skep', bind: [[k.x - k.r, bench, k.z - k.r], [k.x + k.r, bench + k.H, k.z + k.r]] });
      for (let c = 0; c < coils; c++) {
        const y = (c + 0.5) / coils;
        const rr = k.r * Math.sqrt(Math.max(0.02, 1 - y * y));
        sk.add(ring(rr, 0.026, Math.max(10, Math.round(rr * 90)), 5).translate(k.x, bench + y * k.H, k.z));
      }
      sk.add(lump(k.r * 0.32, [1, 0.6, 1], 0.1, R, 1).translate(k.x, bench + k.H - 0.01, k.z));
      // the binding of split bramble round the coils, the entrance a dark notch at the foot
      const bind = B.part('bark', { detail: true, follow: sk.id, tint: [0.7, 0.55, 0.4] });
      for (let a = 0; a < 8; a++) {
        const t = (a / 8) * Math.PI * 2;
        bind.add(rod([k.x + Math.sin(t) * k.r, bench + 0.02, k.z + Math.cos(t) * k.r], [k.x + Math.sin(t) * k.r * 0.4, bench + k.H * 0.92, k.z + Math.cos(t) * k.r * 0.4], 0.006, 0.005, 3));
      }
      B.part('coal', { follow: sk.id, tint: [0.25, 0.22, 0.2], name: 'entrance' }).add(box(0.09, 0.035, 0.03, k.x, bench + 0.018, k.z + k.r - 0.005));
    }
  },
  /** A dung heap (models/villageProp.js 'dung'): a dark, wet heap of manure, lumps and old straw in it. */
  dung(B, Lo) {
    const R = B.R;
    const { r, H } = Lo;
    // (the heap sits on the ground: its lower half, under the ground, pressed flat a little below
    // the ground's face, so its bounds are its voxels', not a heap's height buried under the ground)
    const heap = lump(1, [r, H, r * 0.85], 0.12, R, 3);
    const hp = heap.attributes.position;
    for (let k = 0; k < hp.count; k++) if (hp.getY(k) < -0.04) hp.setY(k, -0.04);
    heap.computeVertexNormals();
    B.piece('soil', heap, { tint: tint(R, 0.05, 0.02, [0.42, 0.32, 0.22]), name: 'dung' });
    const lumps = B.part('soil', { detail: true, tint: [0.38, 0.29, 0.2], name: 'lumps' });
    for (const q of Lo.lumps) {
      const x = Math.cos(q.a) * q.d * r, z = Math.sin(q.a) * q.d * r * 0.85;
      const y = H * Math.sqrt(Math.max(0, 1 - q.d * q.d)) - 0.03;
      lumps.add(lump(q.s * 0.35, [1, 0.55, 1], 0.25, R, 1).translate(x, y, z));
    }
    const wisps = B.part('straw', { detail: true, tint: [0.85, 0.72, 0.45] });
    for (let k = 0; k < 30; k++) {
      const a = R() * 6.28, d = Math.sqrt(R()) * 0.95;
      const x = Math.cos(a) * d * r, z = Math.sin(a) * d * r * 0.85;
      const y = H * Math.sqrt(Math.max(0, 1 - d * d));
      wisps.add(rod([x, y, z], [x + R.jit(0.18), y + R.jit(0.04), z + R.jit(0.18)], 0.006, 0.004, 3));
    }
  },
  /** The landing stage (models/fantasyIsland.js landingStage): p.length, p.ph (deck), p.sea. */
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
