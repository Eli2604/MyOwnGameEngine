// The dragon's figure (render/dragon.js): its head (the lofted skull and jaw, palate, brows, nostrils, eyes, gill
// covers, horns, both rows of teeth, the tongue), its four feet, its legs' and wings' bones and joints, the wings' thumb
// claws, each captured from the old renderer built at k = 1 and 2 (capture.mjs: a geometry kept once at k = 1, scaled
// by the dragon's size when it is built; a limb's unit length along y kept as it is). Its countershaded parts keep
// their lift (the colours made from the palette when the dragon is built, render/dragon.js countershade); the
// lofted body and its fins, posed every frame, keep their fixed data (the rings' topology, uv, the throat's glow
// weights, the colours' recipe, the ring's outline, the radius and the fins' height along the body); the wings'
// membrane its rays, topology and colours' recipe. Old code at REV.
//   node scripts/creatureFigures/makeDragon.mjs <out.glb>
import { writeFileSync } from 'node:fs';
import * as THREE from 'three';
import { oldModule, repo } from './lib.mjs';
import { makeWriter, capture, write } from './capture.mjs';
const REV = process.env.REV ?? '0a7d1c00';
const D = await oldModule(REV, 'src/render/dragon.js');
const { PLAN, bodyRadius } = await repo('src/ai/dragon.js');
const { createSimulation } = await repo('src/sim/createSimulation.js');

// (the bronze palette: the lifts are found against it; the colours are not kept, each palette's made when built)
const PAL = { back: '#1d3830', flank: '#7d6d3e', belly: '#ddd6bd', fin: '#4f3a22', ray: '#1e140a', iris: ['#ffe06a', '#d88a14', '#5a2a04'] };
const KINDS = ['skin', 'body', 'fin', 'mouth', 'tooth', 'claw', 'horn', 'tongue', 'eye'];
const mats = () => ({ pal: PAL, ...Object.fromEntries(KINDS.map((k) => [k, new THREE.MeshBasicMaterial({ name: k })])) });
const M = mats();
const R = new D.DragonRenderer(new THREE.Group(), null);
R.mats = { bronze: M };
R.stainTex = new THREE.Texture();
const desc = (m) => {
  if (!KINDS.includes(m.name)) throw new Error('a material not the dragon’s');
  return { kind: m.name };
};

// (the countershade's lift a part was coloured with: the one that gives its colours back exactly)
const lin = (hex) => new THREE.Color(hex);
function shade(g, lift) {
  const n = g.attributes.normal, out = new Float32Array(n.count * 3), c = new THREE.Color();
  const back = lin(PAL.back), flank = lin(PAL.flank), belly = lin(PAL.belly);
  for (let i = 0; i < n.count; i++) {
    const y = Math.max(-1, Math.min(1, n.getY(i) + lift));
    if (y > 0.25) c.copy(flank).lerp(back, Math.min(1, (y - 0.25) / 0.55));
    else c.copy(flank).lerp(belly, Math.min(1, (0.25 - y) / 0.75));
    (out[i * 3] = c.r), (out[i * 3 + 1] = c.g), (out[i * 3 + 2] = c.b);
  }
  return out;
}
const LIFTS = [0.4, 0.3, 0.2, 0, -0.1, -0.15, -0.6];
const node = (mesh, N) => {
  const col = mesh.geometry.getAttribute('color');
  if (!col) return;
  const L = LIFTS.find((l) => shade(mesh.geometry, l).every((v, i) => v === col.array[i]));
  if (L == null) throw new Error('a countershaded part of no known lift');
  N.shade = L;
};
function pairs(a, b, f) {
  f(a, b);
  a.children.forEach((c, i) => pairs(c, b.children[i], f));
}
// (a part made at unit size and scaled by k as a node, a brow, a palm: its scale moved into its geometry)
function scaleIntoGeometry(a, b) {
  pairs(a, b, (x, y) => {
    if (!x.isMesh || !(Math.abs(y.scale.x - 2 * x.scale.x) < 1e-9 && Math.abs(y.scale.y - 2 * x.scale.y) < 1e-9 && Math.abs(y.scale.z - 2 * x.scale.z) < 1e-9)) return;
    y.geometry = y.geometry.clone().scale(2, 2, 2);
    y.scale.multiplyScalar(0.5);
  });
}
const Wr = makeWriter();
const cap = (key, F1, F2) => {
  scaleIntoGeometry(F1.root, F2.root);
  return capture(Wr, key, F1, F2, desc, { node });
};
// the head
const H1 = R.buildHead(M, 1), H2 = R.buildHead(M, 2);
const head = (H) => ({ root: H.g, jaw: H.jaw, tongue: H.tongue, L: H.L, Lj: H.Lj, gills: H.g.userData.gills, gillSides: H.g.userData.gills.map((g) => g.userData.side) });
cap('head', head(H1), head(H2));
// the feet: front and hind, left and right
for (const [front, side] of [[1, 1], [1, -1], [0, 1], [0, -1]]) cap(`foot${front ? 'F' : 'H'}${side > 0 ? 'L' : 'R'}`, { root: R.buildFoot(M, 1, front, side) }, { root: R.buildFoot(M, 2, front, side) });

// the legs and the wings as the old figure built them, for a real dragon (its spine as the sim makes it)
const sim = createSimulation({ world: { size: [60, 3, 60], h: 0.4, ground: 'soil' }, objects: [{ type: 'dragon', params: { start: 'ground' }, x: 30, z: 30, rotation: 90 }], noFire: true });
const d0 = sim.world.dragons[0];
const fig = (k) => R.figure({ ...d0, k, colours: 'bronze' });
const f1 = fig(1), f2 = fig(2);
// legs: their bones (a unit length along y), the knee and the hip
for (const i of [0, 2]) {
  const leg = (f) => {
    const L = f.legs[i], g = new THREE.Group();
    for (const m of [L.up, L.lo, L.joint, L.hipJ]) g.add(m);
    return { root: g, up: L.up, lo: L.lo, joint: L.joint, hipJ: L.hipJ, a: L.a, b: L.b };
  };
  cap(i === 0 ? 'legF' : 'legH', leg(f1), leg(f2));
}
// wings: the three bones, their joints, the thumb's claw; the rays the membrane spans (bone, where along it, length, spread)
const wing = (f, s) => {
  const W = f.wings[s], g = new THREE.Group();
  for (const x of [...W.segs.map((q) => q.m), ...W.joints, W.thumb]) g.add(x);
  return { root: g, segs: W.segs.map((q) => ({ m: q.m, len: q.len })), joints: W.joints, thumb: W.thumb, rays: W.rays };
};
cap('wingL', wing(f1, 0), wing(f2, 0));
cap('wingR', wing(f1, 1), wing(f2, 1));

// (a colour's recipe: palette keys a → b by t, then × m (and × m2): kept per vertex, the colours made per palette)
const KEYS = ['back', 'flank', 'belly', 'fin', 'ray'];
const close = (a, b) => Math.abs(a - b) < 1e-6;
function recipeOf(col, cands) {
  // cands: [[a, b, t, m, m2], …] tried in order: the first that gives the colour (float32) back
  const out = [];
  for (let i = 0; i < col.length / 3; i++) {
    const c = [col[i * 3], col[i * 3 + 1], col[i * 3 + 2]];
    const hit = cands(i).find(([a, b, t, m = 1, m2 = 1]) => {
      const x = lin(PAL[a]).lerp(lin(PAL[b]), t).multiplyScalar(m).multiplyScalar(m2);
      return close(x.r, c[0]) && close(x.g, c[1]) && close(x.b, c[2]);
    });
    if (!hit) throw new Error(`a colour of no recipe at ${i}`);
    out.push(hit);
  }
  return out;
}
// the body: rings (m) × the ring's points (j); its colours: back or belly from the flank by how the ring's point faces, the
// lateral line darker; its glow: the throat's, by the point and along the body
const B = f1.body.geometry, rings = f1.rings, RS = f1.RS;
const ring = [];
for (let j = 0; j <= RS; j++) {
  const th = (j / RS) * Math.PI * 2;
  ring.push([Math.cos(th), Math.sin(th)]);
}
const shadeJ = ring.map(([, sn]) => (sn > 0.2 ? ['flank', 'back', Math.min(1, (sn - 0.2) / 0.55)] : ['flank', 'belly', Math.min(1, (0.2 - sn) / 0.7)]));
// (the lateral line: from the neck to 0.8 of the tail, × k when built)
const LINE = [PLAN.neck, PLAN.neck + PLAN.trunk + PLAN.tail * 0.8];
const lineM = [];
for (let m = 0; m < rings; m++) {
  const s = m * ((PLAN.ds * 1) / 2);
  lineM.push(s > LINE[0] * 1 && s < LINE[1] * 1 ? 1 : 0);
}
const lineJ = ring.map(([, sn]) => (Math.abs(sn - 0.12) < 0.08 ? 1 : 0));
const bodyCol = B.attributes.color.array;
recipeOf(bodyCol, (i) => {
  const m = Math.floor(i / (RS + 1)), j = i % (RS + 1);
  return [[...shadeJ[j], lineM[m] && lineJ[j] ? 0.72 : 1]];
});
const glowJ = ring.map(([, sn]) => (sn < 0.15 ? Math.min(1, (0.15 - sn) * 1.6) : 0));
const radius = [], fins = [];
for (let m = 0; m < rings; m++) {
  const sn = (m * PLAN.ds) / 2;
  radius.push(bodyRadius(sn));
  // (the dorsal fin's height; the tail fin under's, × tailFin)
  fins.push([sn < 1.8 ? 0.1 + 0.32 * (sn / 1.8) : sn < 4.2 ? 0.42 - 0.2 * ((sn - 1.8) / 2.4) : 0.22 + 0.33 * Math.max(0, (sn - 5.5) / 2.3) ** 1.5, sn > 6.1 ? ((sn - 6.1) / 1.7) ** 1.2 : 0]);
}
// the crest (the dorsal fin, the tail fin under): two points a ring a side, its triangles from where each begins
const C = f1.crest.geometry;
const crestCol = recipeOf(C.attributes.color.array, () => [['fin', 'fin', 0, 0.8], ['fin', 'fin', 0], ['ray', 'ray', 0]]);
// the wings' membrane: its triangles and its colours' recipe
const Wg = f1.wings[0].geo;
const memCol = recipeOf(Wg.attributes.color.array, () => {
  const out = [['ray', 'fin', 0.25], ['ray', 'fin', 0.25, 0.7], ['fin', 'fin', 0, 0.85]];
  for (let r = 0; r < 5; r++) out.push(['fin', 'fin', 0, 1 + 0.15 * (r / 4)], ['fin', 'fin', 0, 1 + 0.15 * (r / 4), 0.7]);
  return out;
});
const glb = write(Wr, 'dragon', 'head', {
  unit: 'metres at k = 1 (a 9 m dragon): each part scaled by its k when built',
  keys: KEYS,
  body: {
    rings, RS, ring, belly: 0.85, uv: { s: 0.9, v: 6 }, shade: shadeJ, line: { j: lineJ, s: LINE, k: 0.72 },
    glow: { j: glowJ, s: [0.1, 1.9, 1.8] }, radius, fins, finShort: 0.72, tailFin: 0.42, crest: { from: [0.35, 6.1], colours: crestCol },
  },
  membrane: { index: [...Wg.index.array], vertices: Wg.attributes.position.count, colours: memCol },
});
const dest = process.argv[2];
if (!dest) throw new Error('usage: makeDragon.mjs <out.glb>');
writeFileSync(dest, glb);
console.log('dragon geometries', Object.keys(Wr.geos).length, 'variants', Object.keys(Wr.variants).join(' '), 'bytes', glb.length, 'rings', rings);
