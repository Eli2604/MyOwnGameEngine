import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { installFakeDom } from './fakeDom.js';
import { normalizeCloth, layered, templateGarment, encodeCloth } from '../src/sim/clothPattern.js';
import { drapeCloth, drapeGarment, seamTakes, legsWaist, TUCK, OVER } from '../src/sim/clothDrape.js';
import { outfitDress } from '../src/people/kit/outfits.js';
import { presetBody } from '../src/sim/body.js';

// FEAT-353 (WP-CLOTHFIX): the user's browser check of faces.html?quality=high&head=ict&dist=1, a man in the period
// outfit (shirt, waistcoat, breeches): the shoulders' seams open on his skin, the skin at the collar, skin through the
// back, the breeches through the white shirt at the front. Measured here:
//  - the seams welded: each pair's one side on the other's edge, skinned as one (the shoulder seams were held 1-1.8 cm
//    open; posed, the armholes parted 4.4 cm);
//  - the shirt tucked into the breeches (put on before them, its tail cut short inside them) for the 1780s outfits;
//    an untucked one over trousers skinned as the trousers under it;
//  - the collar fitted round the ICT head's neck, not the bare body's narrower one inside it.

const PERIOD = { id: 'period', cloth: [0.62, 0.58, 0.5], waistcoat: [0.3, 0.22, 0.16], breeches: [0.32, 0.27, 0.2] };
const gap = (D, P = D.pos) => {
  let w = 0;
  for (let s = 0; s < D.seams.length; s += 4) {
    const v = D.seams[s], j0 = D.seams[s + 1], j1 = D.seams[s + 2], f = D.seams[s + 3];
    w = Math.max(w, Math.hypot(...[0, 1, 2].map((q) => P[j0 * 3 + q] * (1 - f) + P[j1 * 3 + q] * f - P[v * 3 + q])));
  }
  return w;
};

/**
 * Signed distance of each listed point over the nearest triangle of mesh (pos, idx): its face's interior only (not an open
 * edge). open: only a point nearest an open edge of the mesh (one used by one triangle) left out, not one nearest an edge
 * between two of its faces (the ICT head's neck is a fine, uneven mesh: half the collar's vertices were nearest an edge or
 * a corner of its 3 mm faces and were left out, and the count measured flipped with a millimetre of the neck's lengths;
 * FEAT-291 WP-NECKFIT).
 */
function over(points, mesh, near = 0.015, open = false) {
  const P = mesh.pos, I = mesh.idx, H = 0.05, cell = new Map(), K = (x, y, z) => `${Math.floor(x / H)},${Math.floor(y / H)},${Math.floor(z / H)}`;
  const uses = new Map(), ek = (a, b) => (a < b ? a * 4294967296 + b : b * 4294967296 + a);
  if (open) for (let t = 0; t < I.length; t += 3) for (let k = 0; k < 3; k++) uses.set(ek(I[t + k], I[t + ((k + 1) % 3)]), (uses.get(ek(I[t + k], I[t + ((k + 1) % 3)])) ?? 0) + 1);
  for (let t = 0; t < I.length; t += 3) {
    const k = K(...[0, 1, 2].map((q) => (P[I[t] * 3 + q] + P[I[t + 1] * 3 + q] + P[I[t + 2] * 3 + q]) / 3));
    (cell.get(k) ?? cell.set(k, []).get(k)).push(t);
  }
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), p = new THREE.Vector3(), q = new THREE.Vector3(), T = new THREE.Triangle(), n = new THREE.Vector3();
  const out = [];
  for (let i = 0; i < points.length / 3; i++) {
    p.fromArray(points, i * 3);
    let best = near * near, d = null;
    const [cx, cy, cz] = [Math.floor(p.x / H), Math.floor(p.y / H), Math.floor(p.z / H)];
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++)
      for (const t of cell.get(`${cx + x},${cy + y},${cz + z}`) ?? []) {
        T.set(a.fromArray(P, I[t] * 3), b.fromArray(P, I[t + 1] * 3), c.fromArray(P, I[t + 2] * 3));
        T.closestPointToPoint(p, q);
        const d2 = q.distanceToSquared(p);
        if (d2 >= best) continue;
        best = d2;
        const bc = T.getBarycoord(q, new THREE.Vector3());
        // (on its rim: an open edge, a hem's, where the cloth under it is seen past it)
        const w = [bc.x, bc.y, bc.z], rim = open ? [0, 1, 2].some((k) => w[k] < 0.02 && uses.get(ek(I[t + ((k + 1) % 3)], I[t + ((k + 2) % 3)])) === 1) : Math.min(...w) < 0.02;
        d = rim ? null : T.getNormal(n).dot(q.sub(p).negate());
      }
    if (d != null) out.push(d);
  }
  return out;
}

test('the seams welded: the shoulders closed, both sides of every seam skinned as one', () => {
  const C = normalizeCloth(outfitDress(PERIOD).cloth);
  const gs = layered(C), D = drapeCloth(C);
  for (const [i, g] of gs.entries()) {
    if (g.shell) continue;
    // (the shirt's shoulder seams held 1.1-1.3 cm open, the waistcoat's 1.8 cm)
    assert.ok(D[i].stats.seamGap < 0.005, `${g.t}: its seams within ${(D[i].stats.seamGap * 100).toFixed(2)} cm`);
    // each seam's two sides skinned alike (the taking side the other's along its edge)
    const W = (k) => {
      const m = new Map();
      for (let q = 0; q < 4; q++) if (D[i].sw[k * 4 + q] > 0) m.set(D[i].si[k * 4 + q], (m.get(D[i].si[k * 4 + q]) ?? 0) + D[i].sw[k * 4 + q]);
      return m;
    };
    let worst = 0;
    const SM = D[i].seams;
    for (let s = 0; s < SM.length; s += 4) {
      if (!seamTakes(SM, D[i].panel, s)) continue;
      const a = W(SM[s]), b0 = W(SM[s + 1]), b1 = W(SM[s + 2]), f = SM[s + 3];
      let d = 0;
      for (const k of new Set([...a.keys(), ...b0.keys(), ...b1.keys()])) d += Math.abs((a.get(k) ?? 0) - (b0.get(k) ?? 0) * (1 - f) - (b1.get(k) ?? 0) * f);
      worst = Math.max(worst, d);
    }
    // (before: the collar's and the shirt's front 2.0 apart, the seat's two halves too)
    assert.ok(worst < 0.1, `${g.t}: its seams' skins ${worst.toFixed(3)} apart`);
  }
  // the library's kit garments were baked from the drape as it was: weld false gives it back
  const g = templateGarment('tshirt');
  assert.ok(drapeGarment(g, { weld: false }).stats.seamGap > 0.008, 'the old drape: its shoulder seams open');
});

test('the shirt tucked into the breeches: put on first, its tail inside them, under their waistband', () => {
  const C = normalizeCloth(outfitDress(PERIOD).cloth);
  assert.equal(C.g.find((g) => g.t === 'shirt').tuck, 1, 'the period outfit tucks its shirt');
  assert.equal(encodeCloth(C).g.find((g) => g.t === 'shirt').tuck, 1, 'kept when saved');
  const gs = layered(C);
  // (and the waistband over the shirt where it goes into them, FEAT-361)
  assert.deepEqual(gs.map((g) => g.t), ['shirt', 'breeches', 'waistband', 'waistcoat', 'boots']);
  // (untucked: the shirt over them, as before)
  assert.deepEqual(layered({ g: C.g.map((g) => ({ ...g, tuck: 0 })) }).map((g) => g.t), ['breeches', 'shirt', 'waistband', 'waistcoat', 'boots']);
  const D = drapeCloth(C), waist = legsWaist(gs);
  assert.ok(waist > 1.05 && waist < 1.15, `the breeches' waist ${waist}`);
  const sh = D[0], br = D[1];
  let tail = Infinity;
  for (let i = 0; i < sh.n; i++) if (gs[0].panels[sh.panel[i]].part === 'torso') tail = Math.min(tail, sh.pos[i * 3 + 1]);
  assert.ok(tail < waist - 0.06 && tail > waist - TUCK.below - 0.02, `the tail at ${tail.toFixed(3)}, inside the breeches (their waist ${waist.toFixed(3)})`);
  // the breeches over it: none of the shirt through them, their pinned waistband over it
  // (under the band's top: within 2.5 cm of it the shirt comes out of them, bloused over its edge)
  const tuckedPos = [];
  for (let i = 0; i < sh.n; i++) if (sh.pos[i * 3 + 1] < waist - 0.025) tuckedPos.push(sh.pos[i * 3], sh.pos[i * 3 + 1], sh.pos[i * 3 + 2]);
  const shIn = over(Float32Array.from(tuckedPos), { pos: br.pos, idx: br.idx });
  // (a few vertices a few mm where the breeches' 2.5 cm triangles cross its own; untucked, the breeches came 1.35 cm through it;
  // FEAT-361: the tail held in to his skin, one at the seat's centre seam lies between the two back panels where they
  // cross, under the one over it: test/kitFix.test.js measures it against every face near it)
  assert.ok(shIn.length > 50 && shIn.filter((d) => d > 0.001).length <= 4 && shIn.every((d) => d < 0.008), `the shirt through the breeches: ${shIn.filter((d) => d > 0.001).length}, ${Math.max(...shIn).toFixed(4)} m`);
  const band = [];
  for (let i = 0; i < br.n; i++) if (br.pin[i]) band.push(br.pos[i * 3], br.pos[i * 3 + 1], br.pos[i * 3 + 2]);
  const bandOver = over(Float32Array.from(band), { pos: sh.pos, idx: sh.idx }, 0.02);
  // (where the shirt blouses over the band's top at his back it lies over it: a few)
  const under = bandOver.filter((d) => d < 0.001).length;
  assert.ok(bandOver.length > 4 && under <= bandOver.length * 0.15, `the waistband over the shirt: ${under} of ${bandOver.length} under it, ${Math.min(...bandOver).toFixed(4)} m`);
  // (the shirt's own offset as by its layer: its cuffs as loose as they were, the skin under them cut as far)
  assert.ok(Math.abs(sh.off - 0.0094) < 1e-4, `the shirt's offset ${sh.off}`);
});

// the figure of the faces page: the sailor's bare body, the period outfit, the ICT head, idle
installFakeDom();
const doc = globalThis.document;
const mk = doc.createElement.bind(doc);
const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
doc.createElement = (t) => Object.assign(mk(t), t === 'canvas' ? { getContext: () => ctx } : {});
globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
globalThis.cancelAnimationFrame ??= (i) => clearTimeout(i);
const { parseIctHead, setIctHead, skinEndOf } = await import('../src/operator/ictHead.js');
const DIR = new URL('../public/library/objects/anatomy/heads/ict-face/', import.meta.url);
const BIN = readFileSync(new URL('head.bin', DIR));
const ICT = setIctHead(parseIctHead(JSON.parse(readFileSync(new URL('head.json', DIR), 'utf8')), BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength)));
const SE = skinEndOf(ICT);
const { loadSailorAssets, loadAnatAssets, OperatorFigure } = await import('../src/operator/rig.js');
const { stripKit } = await import('../src/render/bareFigure.js');
const CF = await import('../src/operator/clothFigure.js');
const GARMENTS = JSON.parse(readFileSync(new URL('../src/files/rules/garments.json', import.meta.url), 'utf8'));
const S = await loadSailorAssets({ lod: 'game', sync: true });
const AN = await loadAnatAssets({ lod: 'game', sync: true });
CF.prefetchAnat(() => AN, 'game');
const settle = async (f, n) => {
  for (let i = 0; i < n; i++) {
    await new Promise((r) => setTimeout(r, 0));
    f.update(1 / 30);
  }
};
async function figure(outfit, looks = null, body = null) {
  const f = new OperatorFigure(S, { zones: false, loadout: 'unarmed' });
  f.autoDetail = false;
  stripKit(f, S);
  if (body) f.setBody(presetBody(body));
  f.setOutfit(outfit);
  f.setLooks({ skin: 'light', hair: 'short', seed: 7, ...(looks ?? {}) });
  // (from the clip's start: play() starts a looping clip at a random time, and the unarmed sailor's idle (his guard clip)
  // moves his arms and the shirt's armholes with it: the seams' gap posed ran 1.16-1.23 cm over it, a run's result its luck)
  f.play('idle', { fade: 0, restart: true });
  await settle(f, 6);
  await f.setHeadModel('ict');
  await settle(f, 6);
  f.cloth.force = 1;
  await settle(f, 10);
  f.group.updateMatrixWorld(true);
  return f;
}
const v3 = new THREE.Vector3();
// (its skeleton's bone matrices brought up to now first, as the renderer does before it draws: his body close up is skinned
// to a skeleton of its own (his digits' bones too), kept current, while his garments' (his own skeleton) were refreshed only
// when something skinned them on the CPU, frames before: his body measured as he stands now against the shirt as he stood
// then, his forearms and chest "through the shirt" by up to 1.5 cm at most of the clip's times, none at any once both were
// current; the count flipped from run to run with the clip's random start)
const posed = (m) => {
  m.skeleton.update();
  const P0 = m.geometry.getAttribute('position').array, out = new Float32Array(P0.length);
  for (let i = 0; i < P0.length / 3; i++) v3.fromArray(P0, i * 3), m.applyBoneTransform(i, v3), v3.toArray(out, i * 3);
  return out;
};
const meshOf = (it, bind = false) => ({ pos: bind ? it.mesh.geometry.getAttribute('position').array : posed(it.mesh), idx: it.mesh.geometry.index.array });

test('on the faces page\'s figure: the collar round the ICT neck, the seams shut as he stands, nothing through the shirt', async () => {
  const f = await figure(PERIOD);
  const R = f.cloth;
  assert.ok(f.ictOn, 'his ICT head');
  // fitted with the head's neck in his body (close up his meshes are skinned to his digits too: fitted all the same)
  assert.ok(R.fitGeo?.userData?.neckOf, 'fitted to his body with the ICT neck');
  const by = Object.fromEntries(R.items.map((it) => [it.g.t, it]));
  // the collar and the shirt's top outside the head's neck (bind): 26 of the collar's vertices were 0.5-1.5 cm in it
  const hg = f.ictMesh.geometry, HI = hg.index.array, nIdx = [];
  for (let t = 0; t < HI.length; t += 3) if (HI[t] < SE && HI[t + 1] < SE && HI[t + 2] < SE) nIdx.push(HI[t], HI[t + 1], HI[t + 2]);
  const neck = { pos: hg.getAttribute('position').array, idx: Uint32Array.from(nIdx) };
  const sh = by.shirt, D = sh.mesh.geometry.userData.drape, SP = sh.mesh.geometry.getAttribute('position').array, col = [];
  for (let i = 0; i < D.n; i++) if (sh.g.panels[D.panel[i]].part === 'neck') col.push(SP[i * 3], SP[i * 3 + 1], SP[i * 3 + 2]);
  const cd = over(Float32Array.from(col), neck, 0.03, true);
  const inside = cd.filter((d) => d < -0.002).length;
  assert.ok(cd.length > 20 && inside <= cd.length * 0.08, `the collar in his neck: ${inside} of ${cd.length}`);
  // the seams as he stands (the armholes parted 4.4 cm, the waistcoat's shoulders 1.8 cm)
  for (const t of ['shirt', 'waistcoat', 'breeches']) {
    const g = gap(by[t].mesh.geometry.userData.drape, posed(by[t].mesh));
    assert.ok(g < 0.012, `${t}: its seams posed within ${(g * 100).toFixed(2)} cm`);
  }
  // the shirt not through the breeches over it, nor his skin through the shirt
  const shirtIn = over(posed(sh.mesh), meshOf(by.breeches)).filter((d) => d > 0.004);
  assert.ok(shirtIn.length <= 3, `the shirt through the breeches at ${shirtIn.length}`);
  const C = CF.skinCover(f), bm = f.lod.find(([, k, i]) => k === 'person' && i === 0)[0], bg = bm.geometry;
  const G = bg.getAttribute('aG').array, ID = bg.getAttribute('aId').array, B0 = bg.getAttribute('position').array, BP = posed(bm), skin = [];
  // (FEAT-495, WP-SCRIPTRUN5: his body's own neck under the ICT head's (inside it in the bind: FEAT-307, the head's neck covers
  // it) is not seen, the head's is, and the collar's place on that is the check above; since WP-SCRIPTRUN4's smooth fit of
  // the neck one such vertex at his nape, 1 mm under the head's neck, measured 1.2 cm 'through' the collar)
  const underHead = (j) => B0[j * 3 + 1] > 1.44 && (over(Float32Array.from(B0.subarray(j * 3, j * 3 + 3)), neck, 0.03, true)[0] ?? 1) < 0;
  for (let j = 0; j < B0.length / 3; j++) if (Math.round(ID[j]) === 1 && !CF.skinCovered(C, G[j * 2], G[j * 2 + 1], B0[j * 3 + 1]) && !underHead(j)) skin.push(BP[j * 3], BP[j * 3 + 1], BP[j * 3 + 2]);
  const through = over(Float32Array.from(skin), meshOf(sh)).filter((d) => d > 0.002);
  assert.equal(through.length, 0, 'his skin through the shirt');
});

// FEAT-291 (WP-NECKFIT): the collar fitted to the neck it sits on (sim/clothDrape.js ringFit), on every build and look:
// WP-PERSONFIX found the count above flipping with a millimetre of the neck's lengths. Each figure as he stands, the
// collar and his neck both posed; the same bounds.
const SWEEP = [['average', null], ['heavy', 'heavy'], ['woman', 'woman']].flatMap(([k, b]) => [3, 5, 11].map((seed) => ({ k, b, seed })));
test('the collar round the neck it sits on, as he stands, on the heavy man, the woman and the average man, by look', async () => {
  const rows = [];
  for (const { k, b, seed } of SWEEP) {
    const f = await figure(PERIOD, { seed }, b);
    assert.ok(f.ictOn && f.cloth.fitGeo?.userData?.neckOf, `${k} ${seed}: his ICT head, the cloth fitted with its neck`);
    const sh = f.cloth.items.find((it) => it.g.t === 'shirt'), D = sh.mesh.geometry.userData.drape, SP = posed(sh.mesh), col = [];
    for (let i = 0; i < D.n; i++) if (sh.g.panels[D.panel[i]].part === 'neck') col.push(SP[i * 3], SP[i * 3 + 1], SP[i * 3 + 2]);
    const HI = f.ictMesh.geometry.index.array, nIdx = [];
    for (let t = 0; t < HI.length; t += 3) if (HI[t] < SE && HI[t + 1] < SE && HI[t + 2] < SE) nIdx.push(HI[t], HI[t + 1], HI[t + 2]);
    const cd = over(Float32Array.from(col), { pos: posed(f.ictMesh), idx: Uint32Array.from(nIdx) }, 0.03, true);
    const inside = cd.filter((d) => d < -0.002).length;
    rows.push(`${k} ${seed}: ${inside} of ${cd.length} in it`);
    assert.ok(cd.length > 20 && inside <= cd.length * 0.08, `the collar in his neck: ${rows.at(-1)}`);
    // (fitted to it: each of its vertices moved to his neck within the ring's reach)
    assert.ok(D.fit.ring > 0 && D.fit.ringWorst <= GARMENTS.ring.reach + GARMENTS.ring.collar, `${k} ${seed}: ${D.fit.ring} moved, the most ${D.fit.ringWorst}`);
  }
});

test('an untucked shirt over trousers: its tail skinned as the trousers under it', async () => {
  const f = await figure({ id: 'soldier' }, { cloth: { g: [templateGarment('shirt'), templateGarment('trousers'), templateGarment('boots')] } });
  const by = Object.fromEntries(f.cloth.items.map((it) => [it.g.t, it]));
  const sh = by.shirt.mesh.geometry, tr = by.trousers.mesh.geometry, D = sh.userData.drape;
  assert.ok(D.fit.overUnder > 30, `skinned over the trousers: ${D.fit.overUnder}`);
  // (each tail vertex near the trousers: its main bone the trousers' there, a thigh's, not the hips' it had)
  const SP = sh.getAttribute('position').array, TP = tr.getAttribute('position').array;
  const top = (g, i) => {
    const si = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight');
    let b = 0;
    for (let k = 1; k < 4; k++) if (sw.getComponent(i, k) > sw.getComponent(i, b)) b = k;
    return si.getComponent(i, b);
  };
  let n = 0, same = 0;
  for (let i = 0; i < D.n; i++) {
    if (SP[i * 3 + 1] > 0.95) continue;
    let bj = -1, bd = OVER.near ** 2;
    for (let j = 0; j < TP.length / 3; j++) {
      const d = (TP[j * 3] - SP[i * 3]) ** 2 + (TP[j * 3 + 1] - SP[i * 3 + 1]) ** 2 + (TP[j * 3 + 2] - SP[i * 3 + 2]) ** 2;
      if (d < bd) (bd = d), (bj = j);
    }
    if (bj < 0) continue;
    n++;
    if (top(sh, i) === top(tr, bj)) same++;
  }
  assert.ok(n > 20 && same >= n * 0.85, `the tail's bones the trousers': ${same} of ${n}`);
});

// the coordinator's shot (human.html?quality=high&head=ict&dist=1.4&hands=open&pitch=-20): a strong moiré on the
// sailor's white shirt, zigzag and chevron bands over the chest and sleeves, and glossy streaks on its front
test('the shirt\'s fabric faded by its pixel: the strain wrinkles at their own spacing, the scan by its finest detail, the highlight widened', async () => {
  const { clothStrain } = await import('../src/sim/clothDrape.js');
  const GARMENTS = JSON.parse(readFileSync(new URL('../src/files/rules/garments.json', import.meta.url), 'utf8'));
  const WR = GARMENTS.wrinkle;
  // the cause, on a real shirt's strain: one wave along the squeeze's way d, its phase 2π q·d / L, packs its ridges
  // where d turns (∇(q·d) = d + q·∇d, q a panel's metre): many times tighter than L, past the fade's fw / L
  const D = drapeGarment(templateGarment('shirt'));
  const S = clothStrain(D, WR), uv = D.uv, I = D.idx, L = WR.waveSoft;
  const th = (v) => 0.5 * Math.atan2(S[v * 3 + 2], S[v * 3 + 1] + 1e-6);
  let tight = 0, n = 0;
  for (let t = 0; t + 2 < I.length; t += 3) {
    const [a, b, c] = [I[t], I[t + 1], I[t + 2]];
    if (Math.min(S[a * 3], S[b * 3], S[c * 3]) < 0.05) continue;
    const ph = (v) => (2 * Math.PI * (uv[v * 2] * Math.cos(th(a)) + uv[v * 2 + 1] * Math.sin(th(a)))) / L;
    // (the phase at each corner by its own way against the first corner's: the turn's share of the gradient)
    const phv = (v) => (2 * Math.PI * (uv[v * 2] * Math.cos(th(v)) + uv[v * 2 + 1] * Math.sin(th(v)))) / L;
    const e = Math.max(Math.hypot(uv[b * 2] - uv[a * 2], uv[b * 2 + 1] - uv[a * 2 + 1]), Math.hypot(uv[c * 2] - uv[a * 2], uv[c * 2 + 1] - uv[a * 2 + 1]));
    if (!(e > 1e-4)) continue;
    const g = Math.max(Math.abs(phv(b) - phv(a) - (ph(b) - ph(a))), Math.abs(phv(c) - phv(a) - (ph(c) - ph(a)))) / e;
    n++;
    if (g > (4 * 2 * Math.PI) / L) tight++;
  }
  assert.ok(n > 50 && tight > n * 0.05, `the old wave's ridges over 4× tighter than their spacing: ${tight} of ${n}`);
  // the fix in the shader: four waves of fixed ways (each exactly L apart), the scan's relief by the footprint, the
  // specular anti-aliasing on the bent normal, all faded by the pixel
  const m = CF.clothMaterial({ t: 'shirt', mat: 'cotton', col: '#e8e4da', col2: '#ffffff', print: 'plain' });
  const lib = m.isMeshPhysicalMaterial ? THREE.ShaderLib.physical : THREE.ShaderLib.standard;
  const sh = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
  m.onBeforeCompile(sh, null);
  const fs = sh.fragmentShader;
  assert.ok(!/float ph=TP\*dot\(q,d\)\/L\+uWr\.z/.test(fs) && !fs.includes('atan(vStr.z,vStr.y'), 'no wave along a turning way');
  assert.ok(fs.includes('for(int i=0;i<4;i++)') && fs.includes('float ph=TP*dot(q,d)/L+wn'), 'four fixed ways');
  assert.ok(fs.includes('aw=(1.-smoothstep(.3,.7,fw/L))*det'), 'the wrinkles faded by fw / L');
  assert.ok(fs.includes('float sca=(1.-smoothstep(.3,.7,fw/uScF))*det') && fs.includes('fabG=sca*uScan.w') && fs.includes('fabR=.06*sca*'), 'the scan\'s relief faded by its footprint');
  assert.ok(fs.indexOf('roughnessFactor=min(1.,sqrt(roughnessFactor*roughnessFactor+kv))') > fs.indexOf('normal=normalize(abs(fdt)*normal-sgv)'), 'the specular AA after the bent normal');
  assert.ok(fs.includes('(clN(q*120.)-.5)*(1.-smoothstep(.3,.7,fabFw*120.))'), 'the fine mottle faded');
  const U = m.userData.cloth;
  assert.equal(U.uScF.value, GARMENTS.scans.fine);
  assert.ok(GARMENTS.scans.fine > 0.0005 && GARMENTS.scans.fine < 0.005 && GARMENTS.scans.aniso >= 4);
  assert.deepEqual([U.uSAA.value.x, U.uSAA.value.y], [GARMENTS.specAA.variance, GARMENTS.specAA.max]);
  // (cloth-v8: the user's faux fur and glitter, FEAT-408, 2026-12-29; cloth-v9: the glitter's share and dust by tier, WP-CLOTHMAT)
  assert.ok(m.customProgramCacheKey().startsWith('cloth-v9'));
  // (the four waves' weights: the squeeze's way in its double angle, all on the nearest way, summing to 1)
  const wts = (a) => {
    const e = [Math.cos(2 * a), Math.sin(2 * a)];
    const w = [e[0], e[1], -e[0], -e[1]].map((x) => Math.max(0, x) ** 2);
    const s = w.reduce((p, q) => p + q, 0);
    return w.map((x) => x / s);
  };
  for (const [a, i] of [[0, 0], [Math.PI / 4, 1], [Math.PI / 2, 2], [(3 * Math.PI) / 4, 3]]) assert.ok(Math.abs(wts(a)[i] - 1) < 1e-9, `way ${i}`);
});
