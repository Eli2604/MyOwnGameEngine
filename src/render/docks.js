import * as THREE from 'three';
import { docksLayout, DOCKS_PLAN } from '../world/gen/port/docksLayout.js';
import { Parts, box, beam, rod, lathe, hoop, ring, lump, tint, prism, chamferSection, frameAlong } from './villageKit.js';
import { placePartsId, placeParts, loadPlaceParts, drawnPiece, DOCKS_KIT } from './placeParts.js';

/**
 * The docks and the shipyard (world/gen/port/docksLayout.js: the layout, and what of it is voxels; drawn through
 * render/villageDrawing.js as the village's props are: merged per material, the repeated pieces instanced, tied to its
 * voxels where it has them: its timber chars and burns with them).
 *
 * Their fixed drawing is library parts (FEAT-491 stage 7, WP-PLACEPARTS5): the quay's ashlar walls with their coping,
 * the flagged apron, bollards, rope fenders, the boat steps, lanterns, the sheers and the crane; the slip (ground ways,
 * keel blocks) in its scaffolding; the sawpit with a log on it, the stacks of plank, baulks and spars, the steam box and
 * its boiler, the pitch pots on their fires, the rope walk, the workshop with its bench and grindstone. A file a
 * parameter set, buildings/parts/docks/docks-<key> (docksPartsId: the quay's level, the berth, the seed), its pieces a
 * material each (its parts' triangles in the drawing's order), its drawing the parts list (each part's name, material,
 * tint, voxel box, what it follows, its glow; a run of its piece's triangles, or an instance of a shape of the kit
 * buildings/parts/docks/kit and its matrix); made by tools/authoring/makeDocksParts.mjs from the code that drew them
 * (this file at its REV, read from git). Asked for when the docks are drawn (VillageDrawing waits for it:
 * render/props.js filesReady).
 *
 * Kept here, as they follow the sim: the hull on the stocks (`slipHull`: framed and planked as the yard gets on with
 * her, render/shipyardDrawing.js; drawn here after the rest only when the docks are asked for it, `slipHull` not false:
 * the model never does) and the pieces that come and go with a ship (`buildDockPiece`: their files are FEAT-200's,
 * world/gen/building/docksDesign.js; made here for a size no file has: a stage slung where her shot holes are). The
 * brow's shapes (browShapes; its file buildings/docks/brow) are laid to its length by layBrow.
 *
 * The model's frame (world/gen/port/docksLayout.js): x along the quay, z across it (0 its face), y up from the sea.
 */

const OAK = [0.85, 0.74, 0.62];
const PINE = [1.05, 0.95, 0.78];

/** The parameters the docks' fixed drawing is made from (the model's numbers: the quay's level, the berth, the seed). */
export const docksDrawn = (p = {}) => ({ level: p.level ?? DOCKS_PLAN.defaults.level, shipX: p.shipX ?? DOCKS_PLAN.defaults.shipX, shipZ: p.shipZ ?? DOCKS_PLAN.defaults.shipZ, seed: p.seed ?? 1 });
/** The docks' parts file for a placement's parameters (its prop's params, as the scene gives them). */
export const docksPartsId = (params) => placePartsId('docks', docksDrawn(params));

/**
 * The docks drawn from their file (p: as render/villageDrawing.js gives it, its seed the owner's; ctx.params: the
 * placement's own, which name the file). → { parts }; { wait } while the file is read; null when no maker made one.
 */
export function buildDocks(p, ctx = {}) {
  const id = docksPartsId(ctx.params ?? p);
  const F = placeParts(id), K = placeParts(DOCKS_KIT);
  if (!F || !K) return { wait: Promise.all([loadPlaceParts(id), loadPlaceParts(DOCKS_KIT)]) };
  if (!F.drawing || !K.shapes.size) {
    console.warn(`docks: no drawn parts for its parameters (${id}): node tools/authoring/makeDocksParts.mjs`);
    return null;
  }
  const B = docksParts(F.shapes, F.drawing, K.shapes);
  B.R = new Parts((p.seed ?? 1) * 71 + 5).R;
  // (the hull on the stocks: the yard's drawing has it, as far as it has got: render/shipyardDrawing.js)
  if (p.slipHull !== false) {
    const wood = (base = OAK) => tint(B.R, 0.07, 0.03, base);
    slipHull(B, p.layout ?? docksLayout(p), B.R, wood);
  }
  return { parts: B };
}

/**
 * The docks' parts from their file: in the drawing's order, each part a run of its material's piece's triangles (its
 * piece 'parts:<material>[.detail]') or an instance of the kit's shape (its matrix the drawing's); its name, tint, voxel
 * box, what it follows and its glow the drawing's.
 */
export function docksParts(S, drawing, kit) {
  const B = new Parts(1);
  const at = new Map(); // piece → its triangles taken so far
  for (const q of drawing?.parts ?? []) {
    const o = { tint: q.tint, detail: !!q.detail, bind: q.bind ?? null, follow: q.follow ?? null, name: q.name, lit: q.lit ?? 0 };
    if (q.inst) {
      B.inst(q.inst, () => drawnPiece(kit.get(q.inst), { plain: true }), q.key, new THREE.Matrix4().fromArray(q.m), o);
      continue;
    }
    const p = B.part(q.key, o);
    if (!q.tris) continue;
    const name = `parts:${q.key}${q.detail ? '.detail' : ''}`;
    const g = drawnPiece(S.get(name), { plain: true });
    if (!g) continue;
    const t0 = at.get(name) ?? 0;
    at.set(name, t0 + q.tris);
    const part = new THREE.BufferGeometry();
    for (const a of ['position', 'normal']) part.setAttribute(a, new THREE.BufferAttribute(g.attributes[a].array.slice(t0 * 9, (t0 + q.tris) * 9), 3));
    p.add(part);
  }
  return B;
}

const madd3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
/** The direction across a plank lying on the frames between two points of a section (for the beam's width). */
const sideOf = (a, b) => {
  const d = [0, b[1] - a[1], b[2] - a[2]];
  const l = Math.hypot(d[1], d[2]) || 1;
  // (the plank's face normal: across the section's line, in its plane)
  return [0, -d[2] / l, d[1] / l];
};

/** Strakes of plank from the keel to the frames' heads, all planked (the hull on the stocks). */
const STRAKES = 11;

/**
 * The hull on the stocks (the slip of world/gen/port/docksLayout.js): its keel, stem and sternpost, its frames, the
 * ribbands holding them fair, its planking, the shores under her bilges and the cross spalls over.
 * o.frames: how many of its frames are up (from the stern; all by default); o.planks: the share of
 * its strakes planked (0..1, the whole length; none given: the first strakes low down aft, as the
 * docks are drawn at rest). In the docks' frame.
 */
export function slipHull(B, Lo, R, wood, o = {}) {
  const lv = Lo.level;
  const S = Lo.slip;
  const F = Lo.frames;
  const nf = Math.max(0, Math.min(F.length, o.frames ?? F.length));
  const kx0 = S.x0 + 0.6, kx1 = S.x1 - 1.3;
  const ky = (x) => lv + S.keel0 + ((S.keel1 - S.keel0) * (x - S.x0)) / (S.x1 - S.x0);
  const keel = B.piece('oak', [beam([kx0, ky(kx0) + 0.18, S.z], [kx1, ky(kx1) + 0.18, S.z], 0.3, 0.36, 0.02), beam([kx0 + 0.5, ky(kx0) + 0.5, S.z], [kx1 - 0.4, ky(kx1) + 0.5, S.z], 0.24, 0.26, 0.02)], { tint: wood(), name: 'keel' });
  // the stem (curved up and forward) and the sternpost (raked aft)
  const st = [];
  for (let k = 0; k < 6; k++) {
    const a0 = (k / 6) * 1.25, a1 = ((k + 1) / 6) * 1.25;
    const pt = (a) => [kx1 - 0.3 + Math.sin(a) * 2.3, ky(kx1) + 0.2 + (1 - Math.cos(a)) * 3.0 + a * 0.9, S.z];
    st.push(beam(pt(a0), pt(a1), 0.26, 0.32, 0.02, { side: [0, 0, 1] }));
  }
  B.part('oak', { tint: wood(), name: 'stem', follow: keel.id }).add(...st);
  B.part('oak', { tint: wood(), name: 'sternpost', follow: keel.id }).add(beam([kx0 + 0.2, ky(kx0) + 0.2, S.z], [kx0 - 0.55, ky(kx0) + S.depth + 0.9, S.z], 0.26, 0.34, 0.02, { side: [0, 0, 1] }), beam([kx0 - 0.5, ky(kx0) + S.depth * 0.72, S.z - 1.5], [kx0 - 0.5, ky(kx0) + S.depth * 0.72, S.z + 1.5], 0.2, 0.26, 0.02));
  // the frames: each a rib of futtocks either side of the keel, their heads free
  const NV = 6;
  const sect = (f, v) => [f.y + v * f.h, f.b * Math.min(1, 0.25 + 0.75 * Math.sqrt(Math.max(0, 1 - Math.abs(1 - v) ** 2.2)))];
  const at = (f, v, s) => {
    const [y, b] = sect(f, v);
    return [f.x, y, S.z + s * b];
  };
  F.forEach((f, k) => {
    if (k >= nf) return;
    const rib = B.part('oak', { tint: wood(), name: `frame${k}` });
    // (floor timber across the keel, then the futtocks up each side)
    rib.add(beam(at(f, 0, -1), at(f, 0, 1), 0.2, 0.22, 0.015));
    for (const s of [-1, 1]) for (let i = 0; i < NV; i++) rib.add(beam(at(f, i / NV, s), at(f, (i + 1) / NV + (i === NV - 1 ? 0.04 * R() : 0), s), 0.17, 0.2, 0.015, { side: [1, 0, 0] }));
  });
  // ribbands holding the frames fair, the first strakes of plank low down aft
  const rb = B.part('wood', { tint: wood(PINE), name: 'ribbands' });
  const pl = B.part('board', { tint: wood([0.95, 0.84, 0.68]), name: 'planking' });
  for (let k = 1; k < F.length; k++) {
    const a = F[k - 1], b = F[k];
    for (const s of [-1, 1]) {
      if (k < nf) for (const v of [0.42, 0.74, 1.0]) rb.add(beam(madd3(at(a, v, s), [0, 0, s * 0.12]), madd3(at(b, v, s), [0, 0, s * 0.12]), 0.09, 0.07, 0));
      const ns = o.planks == null ? (k < F.length * 0.62 ? 3 - (k > F.length * 0.4 ? 1 : 0) - (s > 0 && k > 5 ? 1 : 0) : 0) : k < nf ? Math.round(o.planks * STRAKES) : 0;
      for (let i = 0; i < ns; i++) {
        const v0 = 0.02 + i * 0.085, v1 = v0 + 0.08;
        const m0 = mid(at(a, v0, s), at(a, v1, s)), m1 = mid(at(b, v0, s), at(b, v1, s));
        pl.add(beam(madd3(m0, [0, 0, s * 0.11]), madd3(m1, [0, 0, s * 0.11]), 0.05, Math.hypot(at(a, v1, s)[1] - at(a, v0, s)[1], at(a, v1, s)[2] - at(a, v0, s)[2]) * 0.96, 0, { side: sideOf(at(a, v0, s), at(a, v1, s)) }));
      }
    }
  }
  // shores under her bilges, cross spalls holding the frames' heads
  const sh = B.part('bark', { tint: wood([0.8, 0.72, 0.62]), name: 'shores' });
  for (let k = 1; k < Math.min(nf, F.length - 1); k += 3) for (const s of [-1, 1]) sh.add(rod([F[k].x, lv, S.z + s * (F[k].b + 1.5)], at(F[k], 0.55, s), 0.07, 0.055, 6));
  const sp = B.part('wood', { tint: wood(PINE), name: 'crossSpalls' });
  for (let k = 2; k < Math.min(nf, F.length - 1); k += 3) sp.add(beam(at(F[k], 0.97, -1), at(F[k], 0.97, 1), 0.1, 0.06, 0));
  return B;
}

// ------------------------------------------------------------------ the pieces that come and go with a ship

/**
 * A piece by kind (each in a frame of its own, as the yard's drawing places it):
 *   brow    { a, b, width }: the gangplank from a (its foot on the quay) up to b, cleats, stanchions and man-ropes
 *   stage   { len, drop }: planks slung on ropes, the ropes up `drop` m to the rail (origin: the middle of the planks)
 *   sheers  { h }: two spars from heels ±2.3 m either side to a lashed head h up, a tackle hanging from it
 *   spar    { len }: a mast, lying along +x from its heel at the origin
 *   cart    { load }: a hand cart (its shafts along +x), load { planks, canvas, spar }
 *   launch  {}: the yard's boat (bow +z), thwarts, oars
 *   line    {}: a hawser, a unit long along +y (scaled between its ends)
 */
export function buildDockPiece(kind, p = {}) {
  const B = new Parts((p.seed ?? 1) * 31 + kind.length * 7);
  const R = B.R;
  const wood = (base = OAK) => tint(R, 0.07, 0.03, base);
  switch (kind) {
    case 'slipHull':
      // (the hull on the stocks as far as it has got: { layout, frames, planks })
      slipHull(B, p.layout ?? docksLayout(p), R, wood, { frames: p.frames, planks: p.planks ?? 0 });
      break;
    case 'brow':
      // (its shapes made here, as its file has them: buildings/docks/brow, render/shipyardDrawing.js lays the file's)
      return layBrow(shapesOf(browShapes(p.width ?? 0.9, p.seed)), p);
    case 'stage': {
      const len = p.len ?? 3.6, drop = p.drop ?? 5.3;
      const pl = B.part('board', { tint: wood([0.92, 0.82, 0.66]), name: 'stage' });
      for (const z of [-0.2, 0.08]) pl.add(box(len, 0.05, 0.27, 0, -0.025, z));
      const bars = B.part('oak', { tint: wood(), follow: pl.id });
      const rp = B.part('rope', { tint: [0.82, 0.72, 0.56], follow: pl.id });
      for (const x of [-len / 2 + 0.3, len / 2 - 0.3]) {
        bars.add(beam([x, -0.08, -0.45], [x, -0.08, 0.3], 0.07, 0.06, 0));
        // (the ropes up to her rail: inboard as the side tumbles home)
        rp.add(rod([x, -0.08, -0.42], [x, drop, p.inboard ?? 0.5], 0.014, 0.014, 4), rod([x, -0.08, 0.27], [x, drop, p.inboard ?? 0.5], 0.014, 0.014, 4));
      }
      // a pitch bucket and a pile of oakum on it
      B.part('wood', { follow: pl.id, tint: [0.5, 0.4, 0.3] }).add(lathe([[0.001, 0], [0.1, 0], [0.12, 0.2], [0.1, 0.2], [0.09, 0.02]], 10).translate(len / 2 - 0.7, 0, -0.1));
      B.part('straw', { follow: pl.id, tint: [0.75, 0.62, 0.42] }).add(lump(0.12, [1.2, 0.5, 1], 0.3, R, 1).translate(-len / 2 + 0.7, 0.04, -0.1));
      break;
    }
    case 'sheers': {
      const h = p.h ?? 13;
      const legs = B.part('bark', { tint: wood([1.0, 0.9, 0.74]), name: 'sheers' });
      for (const s of [-1, 1]) legs.add(rod([0, 0, s * 2.3], [0, h, s * 0.1], 0.14, 0.09, 10));
      const rp = B.part('rope', { tint: [0.82, 0.72, 0.56], follow: legs.id });
      rp.add(ring(0.18, 0.045, 12, 6).translate(0, h - 0.25, 0), rod([0, h - 0.1, 0], [9, 0.4, 0], 0.02, 0.02, 5), rod([0, h - 0.1, 0], [-9, 0.4, 0], 0.02, 0.02, 5));
      for (const dz of [-0.04, 0.04]) rp.add(rod([0.25, h - 0.7, dz], [0.25, 2.2, dz], 0.012, 0.012, 4));
      B.part('oak', { tint: [0.6, 0.5, 0.4], follow: legs.id }).add(lump(0.15, [0.6, 1.2, 1], 0.05, R, 0).translate(0.25, h - 0.7, 0), lump(0.14, [0.6, 1.2, 1], 0.05, R, 0).translate(0.25, 2.2, 0));
      break;
    }
    case 'spar': {
      const len = p.len ?? 14;
      const sp = B.piece('bark', rod([0, 0, 0], [len, 0, 0], 0.3, 0.2, 14), { tint: wood([1.02, 0.92, 0.74]), name: 'spar' });
      B.part('iron', { follow: sp.id, tint: [0.4, 0.38, 0.36] }).add(...[0.12, 0.4, 0.68, 0.94].map((u) => hoop(0.3 - 0.1 * u + 0.004, 0, 0.07, 0.008, 14).rotateZ(-Math.PI / 2).translate(len * u, 0, 0)));
      B.part('rope', { follow: sp.id, tint: [0.82, 0.72, 0.56] }).add(ring(0.27, 0.03, 12, 6).rotateZ(Math.PI / 2).translate(len * 0.62, 0, 0));
      break;
    }
    case 'cart': {
      const L = 2.0, W = 1.05, bed = 0.66, wr = 0.56;
      const body = B.part('board', { tint: wood([0.74, 0.64, 0.5]), name: 'cart' });
      body.add(box(L, 0.05, W, 0, bed, 0), box(L, 0.22, 0.04, 0, bed + 0.13, -W / 2), box(L, 0.22, 0.04, 0, bed + 0.13, W / 2), box(0.04, 0.22, W, -L / 2, bed + 0.13, 0));
      const fr = B.part('oak', { tint: wood(), follow: body.id });
      for (const s of [-1, 1]) fr.add(beam([-L / 2, bed - 0.07, s * 0.42], [L / 2 + 1.3, bed + 0.02, s * 0.36], 0.07, 0.07), ring(wr, 0.04, 20, 6).rotateX(Math.PI / 2).translate(0, wr, s * (W / 2 + 0.12)), rod([0, wr, s * (W / 2 + 0.04)], [0, wr, s * (W / 2 + 0.2)], 0.08, 0.08, 8));
      for (const s of [-1, 1]) for (let k = 0; k < 4; k++) fr.add(rod([-Math.cos((k * Math.PI) / 4) * wr, wr - Math.sin((k * Math.PI) / 4) * wr, s * (W / 2 + 0.12)], [Math.cos((k * Math.PI) / 4) * wr, wr + Math.sin((k * Math.PI) / 4) * wr, s * (W / 2 + 0.12)], 0.022, 0.022, 4));
      fr.add(rod([0, wr, -W / 2 - 0.2], [0, wr, W / 2 + 0.2], 0.045, 0.045, 6), beam([L / 2 + 1.25, bed + 0.02, -0.4], [L / 2 + 1.25, bed + 0.02, 0.4], 0.05, 0.05), beam([L / 2 - 0.1, 0, 0], [L / 2 - 0.1, bed - 0.05, 0], 0.07, 0.07));
      const ld = p.load ?? {};
      if (ld.planks) {
        const pk = B.part('board', { tint: wood(PINE), name: 'cartPlanks', follow: body.id });
        for (let k = 0; k < 6; k++) pk.add(box(2.6 + R() * 0.3, 0.045, 0.24, 0.2 + R.jit(0.08), bed + 0.06 + Math.floor(k / 2) * 0.05, -0.14 + (k % 2) * 0.27 + (ld.canvas ? -0.12 : 0)));
        B.part('iron', { follow: body.id, tint: [0.3, 0.29, 0.28] }).add(lathe([[0.001, 0], [0.13, 0], [0.15, 0.26], [0.13, 0.26], [0.12, 0.02]], 10).translate(-0.75, bed + 0.03, 0.3)); // a pitch kettle
        B.part('straw', { follow: body.id, tint: [0.75, 0.62, 0.42] }).add(lump(0.18, [1.3, 0.6, 1], 0.3, R, 1).translate(-0.7, bed + 0.12, -0.25)); // oakum
        for (const q of B.list.slice(pk.id)) q.when = 'planks';
      }
      if (ld.canvas) B.part('cloth', { tint: [1.05, 1.0, 0.86], name: 'cartCanvas', follow: body.id }).add(rod([-0.9, bed + 0.3, 0.3], [0.95, bed + 0.3, 0.3], 0.17, 0.17, 10), rod([-0.8, bed + 0.58, 0.18], [0.85, bed + 0.58, 0.18], 0.15, 0.15, 10)).when = 'canvas';
      // (`when`: its file draws the load when the yard's ctx says so: world/gen/building/docksDesign.js, render/shipyardDrawing.js)
      break;
    }
    case 'launch': {
      // a yard boat: flat-floored, her sides flared, a transom; thwarts and a pair of oars along them
      const Lb = 5.2, Bm = 1.7, Dp = 0.62;
      const hull = B.part('board', { tint: wood([0.5, 0.46, 0.4]), name: 'launch' });
      const N = 8;
      const half = (u) => (Bm / 2) * Math.min(1, 0.34 + 1.5 * Math.sqrt(Math.max(0, u * (1.02 - u))) * (u > 0.5 ? 1 : 1.25));
      const zAt = (u) => -Lb / 2 + u * Lb;
      for (let k = 0; k < N; k++) {
        const u0 = k / N, u1 = (k + 1) / N;
        for (const s of [-1, 1]) {
          const a0 = [s * half(u0) * 0.7, 0.02 + (u0 > 0.8 ? (u0 - 0.8) * 1.1 : 0), zAt(u0)], a1 = [s * half(u1) * 0.7, 0.02 + (u1 > 0.8 ? (u1 - 0.8) * 1.1 : 0), zAt(u1)];
          const t0 = [s * half(u0), Dp + (u0 > 0.8 ? (u0 - 0.8) * 0.5 : 0), zAt(u0)], t1 = [s * half(u1), Dp + (u1 > 0.8 ? (u1 - 0.8) * 0.5 : 0), zAt(u1)];
          hull.add(quad(a0, a1, t1, t0, s > 0), quad(a0, a1, t1, t0, s < 0));
        }
        const b0 = [half(u0) * 0.7, 0.02 + (u0 > 0.8 ? (u0 - 0.8) * 1.1 : 0), zAt(u0)], b1 = [half(u1) * 0.7, 0.02 + (u1 > 0.8 ? (u1 - 0.8) * 1.1 : 0), zAt(u1)];
        hull.add(quad([-b0[0], b0[1], b0[2]], [b0[0], b0[1], b0[2]], [b1[0], b1[1], b1[2]], [-b1[0], b1[1], b1[2]], true), quad([-b0[0], b0[1], b0[2]], [b0[0], b0[1], b0[2]], [b1[0], b1[1], b1[2]], [-b1[0], b1[1], b1[2]], false));
      }
      hull.add(quad([-half(0) * 0.7, 0.02, zAt(0)], [half(0) * 0.7, 0.02, zAt(0)], [half(0), Dp, zAt(0)], [-half(0), Dp, zAt(0)], false), quad([-half(0) * 0.7, 0.02, zAt(0)], [half(0) * 0.7, 0.02, zAt(0)], [half(0), Dp, zAt(0)], [-half(0), Dp, zAt(0)], true));
      const in2 = B.part('oak', { tint: wood(), follow: hull.id, name: 'thwarts' });
      for (const u of [0.2, 0.42, 0.62, 0.8]) in2.add(box(half(u) * 2 - 0.06, 0.04, 0.24, 0, Dp - 0.2, zAt(u)));
      for (const s of [-1, 1]) in2.add(rod([s * 0.3, Dp - 0.12, -1.9], [s * 0.36, Dp - 0.1, 1.7], 0.025, 0.02, 5), box(0.12, 0.02, 0.5, s * 0.3, Dp - 0.12, -2.0));
      B.part('rope', { follow: hull.id, tint: [0.82, 0.72, 0.56] }).add(ring(0.22, 0.03, 12, 5).translate(0, 0.08, Lb / 2 - 0.9));
      break;
    }
    case 'line':
    default:
      B.piece('rope', rod([0, 0, 0], [0, 1, 0], 1, 1, 6, false), { tint: [0.8, 0.7, 0.54], name: 'hawser' });
      break;
  }
  return { parts: B };
}

// ------------------------------------------------------------------ the brow: its shapes once, laid to its length

/**
 * The brow's shapes (FEAT-200, PLAN3 GW: its file buildings/docks/brow, world/gen/building/docksDesign.js), each made once along
 * its own axis, a unit long: the stringers, the deck's planks (a third of its width each), a cleat, a stanchion, the
 * man-ropes (upper and lower), a step and the steps' side, the trestle's leg and its cap; each part its look and tint.
 * layBrow lays them to the brow's length: how long a thing is is its parameters', the file holds its shapes once.
 */
export function browShapes(w = 0.9, seed = 1) {
  const B = new Parts((seed ?? 1) * 31 + 'brow'.length * 7);
  const R = B.R;
  const wood = (base = OAK) => tint(R, 0.07, 0.03, base);
  // (the tints drawn in the order the brow's parts were made: its deck, cleats, stanchions, steps, trestle)
  const deck = wood([0.8, 0.7, 0.58]), cleat = wood(PINE), post = wood(), step = wood([0.8, 0.7, 0.58]), trestle = wood();
  const rope = [0.82, 0.72, 0.56];
  const unit = (sec) => prism(sec, 1); // (a beam's section along +z, a unit long: frameAlong lays it)
  B.piece('board', unit(chamferSection(0.1, 0.16, 0.01)), { tint: deck, name: 'stringer' });
  B.piece('board', unit(chamferSection(w / 3 - 0.012, 0.045, 0)), { tint: deck, name: 'plank' });
  B.piece('wood', unit(chamferSection(0.045, 0.03, 0)), { tint: cleat, name: 'cleat' });
  B.piece('oak', rod([0, 0, 0], [0, 1, 0], 0.022, 0.018, 5), { tint: post, name: 'stanchion' });
  B.piece('rope', rod([0, 0, 0], [0, 1, 0], 0.013, 0.013, 4), { tint: rope, name: 'manRope' });
  B.piece('rope', rod([0, 0, 0], [0, 1, 0], 0.01, 0.01, 4), { tint: rope, name: 'lowerRope' });
  B.piece('board', box(w, 0.045, 0.27), { tint: step, name: 'step' });
  B.piece('board', unit(chamferSection(0.04, 0.2, 0)), { tint: step, name: 'stepSide' });
  B.piece('oak', unit(chamferSection(0.1, 0.1, 0.012)), { tint: trestle, name: 'trestleLeg' });
  B.piece('oak', unit(chamferSection(0.12, 0.12, 0.012)), { tint: trestle, name: 'trestleCap' });
  return B;
}

/** A Parts list's shapes by name: { name: { mat, tint, geo() } } (a geometry of its own each time). */
export function shapesOf(B) {
  return Object.fromEntries(B.list.map((q) => [q.name, { mat: q.mat, tint: q.tint, geo: () => q.geos[0].clone() }]));
}

const _S = new THREE.Matrix4(), _Q = new THREE.Quaternion(), _Yv = new THREE.Vector3(0, 1, 0);
/** A unit beam (its shape along +z) laid from a to b (frameAlong: its side, its roll). */
function laid(S, a, b, side = null) {
  const { m, len } = frameAlong(a, b, 0, side);
  return S.geo().applyMatrix4(m.clone().multiply(_S.makeScale(1, 1, len)));
}
/** A unit rod (from its foot up y a unit) stood from a to b. */
function stood(S, a, b) {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const L = d.length();
  _Q.setFromUnitVectors(_Yv, d.normalize());
  return S.geo().applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(a[0], a[1], a[2]), _Q, new THREE.Vector3(1, L, 1)));
}

/**
 * The brow laid from its shapes (browShapes, or its file's: render/shipyardDrawing.js) to its parameters: { a (its foot
 * on the quay), b (its head on her rail), width, steps (down inboard from its head to her deck), deck, trestle (where
 * it leaves the quay's edge), ground }. Its planks and stringers as long as it is, a cleat every 0.36 m, a stanchion
 * every ~1.9 m with its man-ropes between their heads. → { parts }.
 */
export function layBrow(S, p = {}) {
  const B = new Parts(1);
  const a = p.a, b = p.b, w = p.width ?? 0.9;
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const len = Math.hypot(d[0], d[1], d[2]);
  const u = d.map((v) => v / len);
  const side = norm3([u[2], 0, -u[0]]);
  const up = norm3([-u[0] * u[1], u[0] * u[0] + u[2] * u[2], -u[2] * u[1]]);
  const at = (s, x, y) => [a[0] + u[0] * s + side[0] * x + up[0] * y, a[1] + u[1] * s + side[1] * x + up[1] * y, a[2] + u[2] * s + side[2] * x + up[2] * y];
  const deck = B.part(S.plank.mat, { tint: S.plank.tint, name: 'brow' });
  for (const x of [-w / 2 + 0.06, w / 2 - 0.06]) deck.add(laid(S.stringer, at(-0.2, x, -0.09), at(len + 0.2, x, -0.09), side));
  for (let i = 0; i < 3; i++) deck.add(laid(S.plank, at(-0.25, (i - 1) * (w / 3), 0), at(len + 0.25, (i - 1) * (w / 3), 0), side));
  const cl = B.part(S.cleat.mat, { tint: S.cleat.tint, name: 'cleats', follow: deck.id });
  for (let s = 0.35; s < len; s += 0.36) cl.add(laid(S.cleat, at(s, -w / 2 + 0.05, 0.04), at(s, w / 2 - 0.05, 0.04), u));
  const st = B.part(S.stanchion.mat, { tint: S.stanchion.tint, name: 'stanchions', follow: deck.id });
  const rp = B.part(S.manRope.mat, { tint: S.manRope.tint, name: 'manRopes', follow: deck.id });
  const n = Math.max(2, Math.round(len / 1.9));
  for (const x of [-w / 2 - 0.02, w / 2 + 0.02]) {
    let prev = null;
    for (let k = 0; k <= n; k++) {
      const s = 0.15 + ((len - 0.3) * k) / n;
      const foot = at(s, x, -0.05);
      const head = [foot[0], foot[1] + 1.0, foot[2]];
      st.add(stood(S.stanchion, foot, head));
      if (prev) rp.add(stood(S.manRope, prev, head), stood(S.lowerRope, [prev[0], prev[1] - 0.45, prev[2]], [head[0], head[1] - 0.45, head[2]]));
      prev = head;
    }
  }
  // the steps down inboard from its head (over her rail) to her deck
  if (p.steps) {
    const sp = B.part(S.step.mat, { tint: S.step.tint, name: 'browSteps', follow: deck.id });
    for (let k = 0; k < p.steps; k++) sp.add(S.step.geo().translate(b[0], b[1] - (k + 1) * 0.25, b[2] + 0.25 + k * 0.25));
    for (const x of [-w / 2 + 0.03, w / 2 - 0.03]) sp.add(laid(S.stepSide, [b[0] + x, b[1] - 0.05, b[2] + 0.05], [b[0] + x, p.deck ?? b[1] - 1, b[2] + 0.2 + p.steps * 0.25]));
  }
  // a trestle under it where it leaves the quay's edge
  if (p.trestle) {
    const [tx, ty, tz] = p.trestle;
    const g = p.ground ?? a[1];
    const tr = B.part(S.trestleLeg.mat, { tint: S.trestleLeg.tint, name: 'browTrestle' });
    tr.add(laid(S.trestleLeg, [tx - side[0] * 0.75, g, tz - side[2] * 0.75], [tx - side[0] * 0.45, ty - 0.2, tz - side[2] * 0.45]), laid(S.trestleLeg, [tx + side[0] * 0.75, g, tz + side[2] * 0.75], [tx + side[0] * 0.45, ty - 0.2, tz + side[2] * 0.45]), laid(S.trestleCap, [tx - side[0] * 0.6, ty - 0.22, tz - side[2] * 0.6], [tx + side[0] * 0.6, ty - 0.22, tz + side[2] * 0.6]));
  }
  return { parts: B };
}

const norm3 = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
/** A flat four-cornered face (two triangles, one normal), wound a → b → c → d or the other way. */
function quad(a, b, c, d, flip = false) {
  const P = flip ? [a, c, b, a, d, c] : [a, b, c, a, c, d];
  const e1 = [P[1][0] - P[0][0], P[1][1] - P[0][1], P[1][2] - P[0][2]];
  const e2 = [P[2][0] - P[0][0], P[2][1] - P[0][1], P[2][2] - P[0][2]];
  const n = norm3([e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P.flat(), 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(P.flatMap(() => n), 3));
  return g;
}
