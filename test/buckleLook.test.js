// FEAT-409 (WP-FASTEN2, round 510): the buckle reads as a metal buckle (the lead's shot of the pirate's baldric: flat,
// unshaded mint bars 40 % wider than the strap, floating across it, its frame drawn in two halves). One closed rounded
// frame of round bar sized to the strap (its width + the rules' margin), a centre bar and the prong, lying on the strap as
// drawn and following it, the strap's tail through it under the far bar; a lit metal of the rules (not a basic material);
// close and mid only (src/operator/clothFasten.js buckleParts, buckleMaterial; src/sim/clothFasten.js bandAt w;
// src/files/rules/fastenings.json buckle).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { CLOTH_TEMPLATES, templateGarment, normalizeCloth } from '../src/sim/clothPattern.js';
import { FASTEN, bandAt } from '../src/sim/clothFasten.js';
import { drapeGarment } from '../src/sim/clothDrape.js';
import { fastenHardware, fastenGeometry, fastenMaterials, buckleMaterial, fastenFrame, locate, drawnLift, fastenRung } from '../src/operator/clothFasten.js';
import { outfitDress } from '../src/people/kit/outfits.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const Bk = FASTEN.buckle;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => {
  const l = Math.hypot(...a) || 1;
  return a.map((x) => x / l);
};
const pointOf = (D, L) => [0, 1, 2].map((q) => D.pos[L.a * 3 + q] * L.w0 + D.pos[L.b * 3 + q] * L.w1 + D.pos[L.c * 3 + q] * L.w2);
/** The pirate's own baldric (his outfit's), its drape, its buckle's place and its hardware placed in the bind pose. */
function pirate(rung = 'close') {
  const g = normalizeCloth(outfitDress({ id: 'pirate', baldric: true }).cloth).g.find((x) => x.t === 'baldric');
  const D = drapeGarment(g);
  const b = bandAt(g, CLOTH_TEMPLATES.baldric);
  const H = fastenHardware(D, g, rung);
  const geo = fastenGeometry(H, D, null, 1 + (g.ease ?? 0));
  return { g, D, b, H, P: geo.attributes.position.array, geo };
}
/** The vertices of a part's triangles. */
const partVerts = (H, name) => {
  const [s, c] = H.parts[name];
  return [...new Set(H.idx.slice(s, s + c))];
};

test('one closed frame: its triangles one piece, round its middle all the way', () => {
  const { D, b, H, P } = pirate();
  assert.equal(b.dv > 0.5 && b.du > 0.3, true, 'along the strap');
  assert.ok(H.parts.frame && H.parts.bar && H.parts.prong && H.parts.tail, Object.keys(H.parts).join());
  // (one piece: its triangles joined through shared vertices)
  const [s, c] = H.parts.frame;
  const up = new Map();
  const find = (x) => {
    while (up.has(x) && up.get(x) !== x) x = up.get(x);
    return x;
  };
  for (let k = s; k < s + c; k += 3) {
    const r = [H.idx[k], H.idx[k + 1], H.idx[k + 2]].map(find);
    for (const x of r) if (!up.has(x)) up.set(x, x);
    up.set(r[1], r[0]);
    up.set(find(r[2]), r[0]);
  }
  const roots = new Set(partVerts(H, 'frame').map(find));
  assert.equal(roots.size, 1, `the frame in ${roots.size} pieces`);
  // (round its middle: every eighth of the turn about the buckle's place has some of the frame)
  const L = locate(D, b.p, b.u, b.v, 1);
  const o = pointOf(D, L);
  const n = unit([0, 1, 2].map((q) => D.nrm[L.a * 3 + q] * L.w0 + D.nrm[L.b * 3 + q] * L.w1 + D.nrm[L.c * 3 + q] * L.w2));
  const e1 = unit(sub([1, 0, 0], n.map((x) => x * n[0])));
  const e2 = [n[1] * e1[2] - n[2] * e1[1], n[2] * e1[0] - n[0] * e1[2], n[0] * e1[1] - n[1] * e1[0]];
  const bins = new Set();
  for (const v of partVerts(H, 'frame')) {
    const d = sub([P[v * 3], P[v * 3 + 1], P[v * 3 + 2]], o);
    bins.add(Math.floor(((Math.atan2(dot(d, e2), dot(d, e1)) + Math.PI) / (2 * Math.PI)) * 8) % 8);
  }
  assert.equal(bins.size, 8, `the frame round ${bins.size} of 8 eighths: a closed ring, not two halves`);
});

test('sized to the strap: its inside the strap\'s width + the margin, no wider than that and the bar', () => {
  const { D, b, H, P } = pirate();
  // the strap's width at the buckle on the drape: its two edges, square to its way
  const px = -b.dv, py = b.du;
  const E1 = pointOf(D, locate(D, b.p, b.u + (px * b.w) / 2, b.v + (py * b.w) / 2, 1));
  const E2 = pointOf(D, locate(D, b.p, b.u - (px * b.w) / 2, b.v - (py * b.w) / 2, 1));
  const strap = Math.hypot(...sub(E1, E2));
  assert.ok(strap > 0.05 && strap < 0.075, `the baldric's strap ${strap.toFixed(4)} m`);
  const across = unit(sub(E1, E2));
  const mid = E1.map((x, i) => (x + E2[i]) / 2);
  let lo = Infinity, hi = -Infinity;
  for (const v of partVerts(H, 'frame')) {
    const d = dot(sub([P[v * 3], P[v * 3 + 1], P[v * 3 + 2]], mid), across);
    (lo = Math.min(lo, d)), (hi = Math.max(hi, d));
  }
  const outer = hi - lo, want = strap + 2 * (Bk.margin + Bk.bar);
  assert.ok(outer >= strap + 2 * Bk.bar * 0.8, `round the strap: ${outer.toFixed(4)} over ${strap.toFixed(4)}`);
  assert.ok(outer <= want + 0.004, `no wider than the strap + margin + bar: ${outer.toFixed(4)} / ${want.toFixed(4)} (it had been 40 % wider)`);
  assert.ok(Math.abs((lo + hi) / 2) < 0.004, `centred on the strap (${((lo + hi) / 2).toFixed(4)})`);
  // (its size from the rules and the band, no size of its own)
  assert.equal(Bk.size, undefined);
  assert.ok(b.w > 0.055 && b.w < 0.07, `bandAt's width ${b.w}`);
  assert.equal(bandAt(templateGarment('waistband', { fasten: 'buckle' }), CLOTH_TEMPLATES.waistband).w.toFixed(4), '0.0450');
});

test('on the strap as drawn: within a few mm of its surface, following it; the tail under the far bar', () => {
  const { g, D, H } = pirate();
  // each frame vertex's height over the cloth at its own anchor, less the strap's drawn lift there
  const { lp, aid, anchors } = H;
  const [s, c] = H.parts.frame;
  const vs = [...new Set(H.idx.slice(s, s + c))];
  let low = Infinity, high = -Infinity;
  const own = new Set();
  for (const v of vs) {
    const A = anchors[aid[v]];
    own.add(aid[v]);
    const y = lp[v * 3 + 1] - drawnLift(D, g, A);
    (low = Math.min(low, y)), (high = Math.max(high, y));
  }
  assert.ok(low >= 0 && low <= Bk.tail.thick + Bk.clear + 0.0005, `its underside on the strap as drawn (${(low * 1000).toFixed(2)} mm over it)`);
  assert.ok(high <= Bk.tail.thick + Bk.bar + Bk.clear + 0.0005, `its top a bar's thickness over it (${(high * 1000).toFixed(2)} mm)`);
  assert.ok(own.size >= 12, `its points each on the cloth where they are (${own.size} anchors): it follows the strap's curve`);
  // the drawn lift: the strap's hem lip (the shot's split: the strap's edges stood 5 mm out over the frame's 3.5 mm bars)
  const lip = Math.max(...anchors.map((A) => drawnLift(D, g, A)));
  assert.ok(lip > 0.001 && lip < 0.008, `the strap's lip ${lip.toFixed(4)}`);
  // the tail: past the far bar and lower than it there (along the strap in 3D: its way from the buckle's place)
  const { b } = pirate();
  const P = fastenGeometry(H, D, null, 1).attributes.position.array;
  const O = pointOf(D, locate(D, b.p, b.u, b.v, 1)), Fw = pointOf(D, locate(D, b.p, b.u + b.du * 0.02, b.v + b.dv * 0.02, 1));
  const way = unit(sub(Fw, O));
  const x = (v) => dot(sub([P[v * 3], P[v * 3 + 1], P[v * 3 + 2]], O), way);
  const far = Math.max(...vs.map(x));
  const tail = partVerts(H, 'tail');
  assert.ok(tail.some((v) => x(v) > far + Bk.tail.len * 0.5), 'the strap\'s end out past the far bar');
  const under = tail.filter((v) => Math.abs(x(v) - (far - Bk.bar / 2)) < 0.004);
  const barBottom = Math.min(...vs.filter((v) => x(v) > far - Bk.bar * 1.5).map((v) => lp[v * 3 + 1] - drawnLift(D, g, anchors[aid[v]])));
  assert.ok(under.length > 0, 'some of the tail at the far bar');
  for (const v of under) assert.ok(lp[v * 3 + 1] - drawnLift(D, g, anchors[aid[v]]) <= barBottom + 1e-4, 'the tail under the far bar');
  // and in 3D: every frame vertex within ~1 cm of some drape vertex's place (on the strap, not floating off it)
  for (const v of vs) {
    let d = Infinity;
    for (let i = 0; i < D.n; i++) d = Math.min(d, Math.hypot(P[v * 3] - D.pos[i * 3], P[v * 3 + 1] - D.pos[i * 3 + 1], P[v * 3 + 2] - D.pos[i * 3 + 2]));
    assert.ok(d < 0.03, `a frame vertex ${d.toFixed(4)} m from the cloth`);
  }
});

test('a lit metal of the rules: brass on the pirate, steel by default; not a basic material; skinned as the cloth', () => {
  const { H } = pirate();
  assert.ok(H.groups.some((x) => x[2] === 2), 'the buckle in its own group');
  const M = fastenMaterials('baldric');
  assert.equal(M.length, 3);
  for (const [t, kind] of [['baldric', 'brass'], ['waistband', Bk.metal.default.kind]]) {
    const m = buckleMaterial(t), R = Bk.metal[t] ?? Bk.metal.default;
    assert.equal(R.kind, kind);
    assert.ok(m.isMeshStandardMaterial, `${t}: a lit material (${m.type})`);
    assert.ok(!m.isMeshBasicMaterial);
    assert.equal(m.metalness, R.metalness);
    assert.ok(Math.abs(m.roughness - R.rough) < 1e-6);
    assert.equal(m.vertexColors, false, 'its colour its own, not the vertex colour read as linear');
    assert.equal(m.userData.matKind, kind);
  }
  const c = buckleMaterial('baldric').color;
  assert.ok(c.r > c.g && c.g > c.b, 'brass: warm');
  assert.ok(read('src/operator/clothFasten.js').includes('dqSkinMaterial(m)'));
});

test('detail by distance: the prong close up, the frame and bar mid way, nothing far; on his garment, casting shadow', () => {
  const C = pirate('close'), M = pirate('mid');
  assert.ok(C.H.parts.prong && !M.H.parts.prong, 'the prong close up only');
  assert.ok(M.H.parts.frame && M.H.parts.bar && M.H.parts.tail);
  assert.ok(M.H.n < C.H.n);
  assert.equal(fastenRung('medium', FASTEN.rungs.mid * 2), null, 'none far off');
  // on his baked garment: its own metal, its shadow skinned as the cloth's
  const { g, D } = C;
  const bone = new THREE.Bone();
  bone.name = 'chest';
  const skel = new THREE.Skeleton([bone]);
  const person = new THREE.Group();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(D.pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(D.nrm, 3));
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(D.n * 4), 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(D.sw, 4));
  geo.setIndex(new THREE.BufferAttribute(D.idx, 1));
  const mesh = new THREE.SkinnedMesh(geo, new THREE.MeshStandardMaterial());
  person.add(mesh);
  mesh.bind(skel, new THREE.Matrix4());
  const it = { g, D, i: 0, mesh, liveMesh: null };
  fastenFrame({ fig: { detail: true, skel }, on: true, items: [it] }, 0.8, 'medium');
  const m = it.fasten.R.close.skinned;
  assert.ok(m.visible && m.castShadow && m.receiveShadow);
  assert.equal(m.material[2], buckleMaterial('baldric'));
  assert.ok(m.customDepthMaterial, 'its shadow skinned as the cloth is');
});
