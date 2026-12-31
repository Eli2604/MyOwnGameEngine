import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { installFakeDom } from './fakeDom.js';
import { CLOTH_MATERIALS, normalizeCloth, layered } from '../src/sim/clothPattern.js';
import { clearOver, clearUnder, skinUnder, smoothSkin, CLEAR_RULE, drapeGarment, fieldBytes, resetField } from '../src/sim/clothDrape.js';
import { dressFor, outfitDress } from '../src/people/kit/outfits.js';
import { kitObject, HEADGEAR } from '../src/ai/agentKit.js';
import { readGlbMesh } from '../src/objects/glbRead.js';
import GARMENTS from '../src/files/rules/garments.json' with { type: 'json' };

// FEAT-361 (WP-KITFIX2): the lead's browser shots of human.html?quality=high&head=ict&dist=2.2&outfit=pirate&pitch=-5
// &hands=rest after WP-KITFIX (front and &yaw=180): the waistcoat like corrugated plastic (strong horizontal waves and
// glossy bands, front and back), the shirt through the waistcoat in patches front and back and below the sash at his
// back in a large one (the trousers), holes in the sash, the "cocked hat" a flat black disc like a sombrero, and a
// dark round knob at his back right hip.

/**
 * Seen from the front (dir 1: the camera at +z) or the back (-1), rays along z on a grid over the over garment: where
 * the under garment is the first hit (its faces in keep, if given) and the over garment is hit within `within` behind it,
 * a ray through which the under one shows through the over one. Faces seen edge on (|n·z| under facing) are left out
 * (their order along the ray says nothing), and the over garment's faces only where they face the camera.
 */
function seenThrough(M, under, over, dir, { step = 0.004, within = 0.03, facing = 0.5 } = {}) {
  const C = 0.02,
    bins = new Map(),
    key = (i, j) => (i + 5000) * 100000 + (j + 5000);
  let x0 = Infinity,
    x1 = -Infinity,
    y0 = Infinity,
    y1 = -Infinity;
  for (const [name, m] of Object.entries(M)) {
    const P = m.pos,
      I = m.idx;
    for (let t = 0; t < I.length; t += 3) {
      const xs = [P[I[t] * 3], P[I[t + 1] * 3], P[I[t + 2] * 3]],
        ys = [P[I[t] * 3 + 1], P[I[t + 1] * 3 + 1], P[I[t + 2] * 3 + 1]];
      for (let i = Math.floor(Math.min(...xs) / C); i <= Math.floor(Math.max(...xs) / C); i++)
        for (let j = Math.floor(Math.min(...ys) / C); j <= Math.floor(Math.max(...ys) / C); j++)
          (bins.get(key(i, j)) ?? bins.set(key(i, j), []).get(key(i, j))).push(name, t);
      if (name === over) ((x0 = Math.min(x0, ...xs)), (x1 = Math.max(x1, ...xs)), (y0 = Math.min(y0, ...ys)), (y1 = Math.max(y1, ...ys)));
    }
  }
  const out = [];
  for (let x = x0; x <= x1; x += step)
    for (let y = y0; y <= y1; y += step) {
      const hits = [];
      for (const L of [bins.get(key(Math.floor(x / C), Math.floor(y / C)))].filter(Boolean))
        for (let q = 0; q < L.length; q += 2) {
          const P = M[L[q]].pos,
            I = M[L[q]].idx,
            t = L[q + 1];
          const [a, b, c] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3];
          const den = (P[b + 1] - P[c + 1]) * (P[a] - P[c]) + (P[c] - P[b]) * (P[a + 1] - P[c + 1]);
          if (Math.abs(den) < 1e-14) continue;
          const u = ((P[b + 1] - P[c + 1]) * (x - P[c]) + (P[c] - P[b]) * (y - P[c + 1])) / den,
            v = ((P[c + 1] - P[a + 1]) * (x - P[c]) + (P[a] - P[c]) * (y - P[c + 1])) / den,
            w = 1 - u - v;
          if (u < 0 || v < 0 || w < 0) continue;
          const ux = P[b] - P[a],
            uy = P[b + 1] - P[a + 1],
            uz = P[b + 2] - P[a + 2],
            vx = P[c] - P[a],
            vy = P[c + 1] - P[a + 1],
            vz = P[c + 2] - P[a + 2];
          const nx = uy * vz - uz * vy,
            ny = uz * vx - ux * vz,
            nz = ux * vy - uy * vx;
          hits.push([dir * (u * P[a + 2] + v * P[b + 2] + w * P[c + 2]), L[q], (dir * nz) / (Math.hypot(nx, ny, nz) || 1), t]);
        }
      if (!hits.length) continue;
      hits.sort((p, q) => q[0] - p[0]);
      const f = hits[0];
      if (f[1] !== under || (M[under].keep && !M[under].keep.has(f[3])) || Math.abs(f[2]) <= facing) continue;
      const h = hits.find((h) => h[1] === over);
      if (h && f[0] - h[0] < within && h[2] > facing) out.push([x, y, f[0] - h[0]]);
    }
  return out;
}

test("the waistcoat reads as wool, not corrugated plastic: the pirate's and the villager's of wool, and a fitted garment's strain ridges soft and wide", () => {
  for (const id of ['pirate', 'period']) {
    const W = outfitDress(dressFor(id, 7)).cloth.g.find((g) => g.t === 'waistcoat');
    assert.equal(W?.mat, 'wool', `${id}: its waistcoat of wool (it was the template's silk: rough 0.35, full sheen)`);
  }
  assert.ok(CLOTH_MATERIALS.wool.rough >= 0.9, 'wool is matte');
  // (silk's ridges 1.3 cm apart at full depth over the whole of it: the waves; a fitted, lined waistcoat's soft and wide)
  const F = GARMENTS.wrinkle.fitted.waistcoat;
  assert.ok(F.depth <= 0.4 && F.wave >= 2, `the waistcoat's ridges × ${F.depth} deep, × ${F.wave} apart`);
});

// WP-FIT4: run alone, the gentleman's layers crossed at his armholes on 44-51 rays; after other figures, on fewer. The
// drape's field grid (sim/clothDrape.js node) gave the first sample of a cell as the double and every later one as the
// float32 it keeps, so a drape on a cold grid parted from the same drape on a warm one, and the settling grew that.
test('a drape is the same on a cold field grid and a warm one', () => {
  resetField();
  assert.equal(fieldBytes(), 0, 'the grid cold');
  const g = layered(normalizeCloth(outfitDress(dressFor('gentleman', 7)).cloth)).find((g) => g.t === 'shirt');
  const a = drapeGarment(g).pos,
    b = drapeGarment(g).pos;
  let worst = 0;
  for (let i = 0; i < a.length; i++) worst = Math.max(worst, Math.abs(a[i] - b[i]));
  assert.equal(worst, 0, `the shirt draped cold and warm apart by ${worst} m`);
});

test('the layers held apart by their faces both ways: what is over pushed out of a crossing fold, what is under pulled in behind, and skinned as what covers it', () => {
  // (a face under it turned in (a fold of the trousers' seat): its front by the way out given, not its vertices' normals)
  const fold = {
    pos: Float32Array.from([-1, 0, -1, 1, 0, -1, 0, 0, 1]),
    nrm: Float32Array.from([0, -1, 0, 0, -1, 0, 0, -1, 0]),
    idx: Uint32Array.from([0, 2, 1]),
    n: 3,
  };
  const p = Float32Array.from([0, -0.01, 0]);
  clearOver([fold], p, 1, 0.004, { out: Float32Array.from([0, 1, 0]) });
  assert.ok(Math.abs(p[1] - 0.004) < 1e-6, `out over the fold, not in: ${p[1]}`);
  // (crossing faces: the nearest one under it, another over it within reach: out of that one too)
  const two = {
    pos: Float32Array.from([-1, 0, -1, 1, 0, -1, 0, 0, 1, -1, 0.02, -1, 1, 0.02, -1, 0, 0.02, 1]),
    nrm: new Float32Array(18).map((_, i) => (i % 3 === 1 ? 1 : 0)),
    idx: Uint32Array.from([0, 2, 1, 3, 5, 4]),
    n: 6,
  };
  const q = Float32Array.from([0, 0.005, 0]);
  clearOver([two], q, 1, 0.004);
  assert.ok(q[1] >= 0.024 - 1e-6, `out of the face it was behind, not only the nearest: ${q[1]}`);
  // the cloth under one held gap behind its faces, inside them only (not beside them: a sleeve out through an armhole)
  const over = {
    pos: Float32Array.from([-0.1, 0, -0.1, 0.1, 0, -0.1, 0, 0, 0.1]),
    nrm: Float32Array.from([0, 1, 0, 0, 1, 0, 0, 1, 0]),
    idx: Uint32Array.from([0, 2, 1]),
    n: 3,
  };
  const U = { pos: Float32Array.from([0, 0.003, 0, 0.5, 0.003, 0]), n: 2 };
  assert.equal(clearUnder(over, [U], 0.004), 1);
  assert.ok(Math.abs(U.pos[1] + 0.004) < 1e-6 && Math.abs(U.pos[4] - 0.003) < 1e-6, `behind it ${U.pos[1]}; beside it kept ${U.pos[4]}`);
  // skinned as it is there (its three vertices' weights by the point's barycentrics), of the same part only
  const sk = {
    ...over,
    si: Uint8Array.from([1, 0, 0, 0, 1, 2, 0, 0, 2, 0, 0, 0]),
    sw: Float32Array.from([1, 0, 0, 0, 0.5, 0.5, 0, 0, 1, 0, 0, 0]),
    part: new Uint8Array(3),
  };
  const V = {
    pos: Float32Array.from([0, -0.004, -0.02, 0, -0.004, -0.02]),
    n: 2,
    si: new Uint8Array(8),
    sw: Float32Array.from([1, 0, 0, 0, 1, 0, 0, 0]),
    part: Uint8Array.from([0, 1]),
  };
  assert.equal(skinUnder(sk, [V], 0.03), 1);
  assert.ok(
    V.sw[0] > 0.3 && V.sw[0] < 1 && V.si[4] === 0 && V.sw[4] === 1,
    `the trunk's under it took its skin ${[...V.si.slice(0, 4)]}/${[...V.sw.slice(0, 4)].map((x) => x.toFixed(2))}; the arm's kept its own`,
  );
  // a skin smoothed along the edges: its share across an edge less steep
  const si = Uint8Array.from([1, 0, 0, 0, 2, 0, 0, 0]),
    sw = Float32Array.from([1, 0, 0, 0, 1, 0, 0, 0]);
  smoothSkin(Uint32Array.from([0, 1]), 2, si, sw, 1);
  assert.ok(Math.abs(sw[0] - 0.5) < 1e-6 && Math.abs(sw[4] - 0.5) < 1e-6, 'half and half');
  assert.ok(
    CLEAR_RULE.gap.waistcoat > 0 && CLEAR_RULE.cross && CLEAR_RULE.under.includes('waistcoat') && CLEAR_RULE.skin > 0 && CLEAR_RULE.smooth.waistcoat > 0,
    'the waistcoat held clear (garments.json clear)',
  );
});

test("the cocked hat is a tricorne: its brim turned up on three sides, one point over his brow and two behind (not the felt hat's flat disc)", () => {
  // (the pirate's look wears the bandana since WP-PIRATEKIT: his cocked hat when asked for, a crew's hat=tricorne)
  for (const [id, o] of [['pirate', { hat: 'tricorne' }], ['gentleman', {}]]) assert.equal(outfitDress(dressFor(id, 7, o)).gear?.head, 'tricorne', `${id}: the tricorne`);
  assert.equal(outfitDress(dressFor('seaman', 7, { hat: 'cocked' })).gear?.head, 'tricorne', "a sailor's cocked hat too");
  assert.equal(outfitDress(dressFor('period', 7)).gear?.head, 'hat', 'the villager keeps his felt hat');
  assert.ok(HEADGEAR.tricorne && kitObject('head', 'tricorne')?.object === 'kit/headgear/tricorne', 'in the kit (public/library/tables/kit.json)');
  const m = readGlbMesh(readFileSync(new URL('../public/library/objects/kit/headgear/tricorne/object.glb', import.meta.url)));
  assert.deepEqual(m.regions.map((r) => r.name).sort(), ['Band', 'Brim', 'Crown']);
  // its reach from the crown's axis by the way round (from his front, +z), and its height there
  const reach = (deg) => {
    let r = 0,
      h = 0;
    const a = (deg * Math.PI) / 180;
    for (let v = 0; v < m.pos.length / 3; v++) {
      const x = m.pos[v * 3],
        y = m.pos[v * 3 + 1],
        z = m.pos[v * 3 + 2];
      const d = Math.abs(((Math.atan2(x, z) - a + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
      if (d < 0.06 && Math.hypot(x, z) > r) ((r = Math.hypot(x, z)), (h = y));
    }
    return [r, h];
  };
  const corners = [0, 120, 240].map(reach),
    sides = [60, 180, 300].map(reach);
  for (const [r] of corners)
    assert.ok(
      r > Math.max(...sides.map((s) => s[0])) + 0.04,
      `its points out past its sides: ${corners.map((c) => c[0].toFixed(3))} vs ${sides.map((s) => s[0].toFixed(3))}`,
    );
  assert.ok(corners[0][0] >= Math.max(corners[1][0], corners[2][0]), 'the longest point over his brow');
  // (its sides turned up into walls: high, near the crown; the felt hat's brim had stood out 18 cm at 1 cm high all round)
  for (const [r, h] of sides) assert.ok(r < 0.17 && h > 0.05, `a side turned up: ${r.toFixed(3)} out, ${h.toFixed(3)} high`);
});

// the faces page's figure: the sailor's bare body, the outfit by its id, the ICT head, the hands at rest
installFakeDom();
const doc = globalThis.document;
const mk = doc.createElement.bind(doc);
const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
doc.createElement = (t) => Object.assign(mk(t), t === 'canvas' ? { getContext: () => ctx } : {});
globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
globalThis.cancelAnimationFrame ??= (i) => clearTimeout(i);
const { parseIctHead, setIctHead } = await import('../src/operator/ictHead.js');
const DIR = new URL('../public/library/objects/anatomy/heads/ict-face/', import.meta.url);
const BIN = readFileSync(new URL('head.bin', DIR));
setIctHead(parseIctHead(JSON.parse(readFileSync(new URL('head.json', DIR), 'utf8')), BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength)));
const { loadSailorAssets, loadAnatAssets, OperatorFigure } = await import('../src/operator/rig.js');
const { stripKit } = await import('../src/render/bareFigure.js');
const CF = await import('../src/operator/clothFigure.js');
const S = await loadSailorAssets({ lod: 'game', sync: true });
const AN = await loadAnatAssets({ lod: 'game', sync: true });
CF.prefetchAnat(() => AN, 'game');
const settle = async (f, n, dt = 1 / 30) => {
  for (let i = 0; i < n; i++) {
    await new Promise((r) => setTimeout(r, 0));
    f.update(dt);
  }
};
const v3 = new THREE.Vector3();
const posed = (m) => {
  const P0 = m.geometry.getAttribute('position').array,
    out = new Float32Array(P0.length);
  for (let i = 0; i < P0.length / 3; i++) (v3.fromArray(P0, i * 3), m.applyBoneTransform(i, v3), v3.toArray(out, i * 3));
  return out;
};

/** human.html's figure in an outfit by its id: his ICT head, empty-handed (&hands=rest), idle, his cloth fitted. */
async function figure(id, o = {}) {
  const f = new OperatorFigure(S, { zones: false, loadout: 'unarmed' });
  f.autoDetail = false;
  stripKit(f, S);
  f.setOutfit(dressFor(id, 7, o));
  f.setLooks({ skin: 'light', hair: 'short', seed: 7 });
  f.weapon = 'none';
  f.handPose = null;
  // (from the idle's start: play starts a looping clip at a random time, and his chest and head moved by a few mm from
  // run to run, the counts below by several rays, WP-FIT4)
  f.play('idle', { fade: 0, restart: true });
  await settle(f, 6);
  await f.setHeadModel('ict');
  await settle(f, 6);
  f.cloth.force = 1;
  await settle(f, 10);
  f.group.updateMatrixWorld(true);
  return f;
}
/** Its garments posed (the shirt's sleeves drawn but not counted: an arm before his side is not through anything). */
function posedSet(f) {
  const M = {};
  for (const it of f.cloth.items) M[it.g.t] = { pos: posed(it.mesh), idx: it.mesh.geometry.index.array };
  const sh = f.cloth.items.find((it) => it.g.t === 'shirt');
  if (sh) {
    M.shirt.keep = new Set();
    const D = sh.D,
      I = M.shirt.idx;
    for (let t = 0; t < I.length; t += 3) if (!/^arm/.test(D.panelParts[D.panel[I[t]]])) M.shirt.keep.add(t);
  }
  return M;
}
const where = (R) =>
  R.slice(0, 4)
    .map((r) => r.map((x) => x.toFixed(3)).join('/'))
    .join(' ');

test("on the faces page's pirate, posed: nothing of the shirt or the trousers through the waistcoat, front or back, nor of anything through the sash; his tricorne on, its point forward; no knife at his hip", async () => {
  // (his cocked hat asked for: his look's bandana since WP-PIRATEKIT, test/pirateKit.test.js)
  const f = await figure('pirate', { hat: 'tricorne' });
  const by = Object.fromEntries(f.cloth.items.map((it) => [it.g.t, it]));
  assert.ok(by.shirt && by.waistcoat && by.sash && by.trousers, Object.keys(by).join(','));
  // its material matte, its ridges soft (the lead's shots: glossy bands and waves over the whole of it)
  const mat = by.waistcoat.mesh.material;
  assert.ok(mat.roughness >= 0.9, `the waistcoat's roughness ${mat.roughness}`);
  assert.ok(mat.userData.cloth.uWr.value.y <= GARMENTS.wrinkle.depth * 0.4 + 1e-6, `its ridges' depth ${mat.userData.cloth.uWr.value.y}`);
  const M = posedSet(f);
  // (before: the shirt seen through the waistcoat from the front on 68 rays (4 mm apart) at the armholes, the trousers
  // through it on 38 at its front hem and on 247 at the back below the sash, the waistcoat through the sash on 4; now the
  // shirt on up to ~15 at the top of his right armhole, 0-1 mm proud of it, the trousers and the sash on none; the count
  // moves by a few rays with what was draped before in the run)
  for (const dir of [1, -1]) {
    const side = dir > 0 ? 'front' : 'back';
    const sh = seenThrough(M, 'shirt', 'waistcoat', dir);
    assert.ok(sh.length <= 20, `${side}: the shirt through the waistcoat on ${sh.length} rays: ${where(sh)}`);
    const tr = seenThrough(M, 'trousers', 'waistcoat', dir);
    assert.ok(tr.length <= 12, `${side}: the trousers through the waistcoat on ${tr.length} rays: ${where(tr)}`);
    for (const u of ['waistcoat', 'shirt', 'trousers']) {
      const s = seenThrough(M, u, 'sash', dir);
      assert.ok(s.length <= 1, `${side}: the ${u} through the sash on ${s.length} rays: ${where(s)}`);
    }
  }
  // the waistcoat's fit: what is under it held behind it and skinned as it
  const fit = by.waistcoat.mesh.geometry.userData.drape.fit;
  assert.ok(fit.behind > 0 && fit.under > 0, JSON.stringify(fit));
  // his hat: the tricorne's pieces on his head, its longest point before his face
  f.group.updateMatrixWorld(true);
  const kit = [];
  f.group.traverse((o) => o.isMesh && o.name === 'kit' && o.visible && kit.push(o));
  const pts = (o) => {
    const P = o.geometry.getAttribute('position'),
      out = [];
    for (let i = 0; i < P.count; i++) {
      const v = new THREE.Vector3().fromBufferAttribute(P, i);
      if (o.isSkinnedMesh) o.applyBoneTransform(i, v);
      out.push(v.applyMatrix4(o.matrixWorld));
    }
    return out;
  };
  const all = kit.map(pts),
    band = all.reduce((a, p) => (p.length < a.length ? p : a));
  const axis = band.reduce((a, v) => a.add(v), new THREE.Vector3()).multiplyScalar(1 / band.length);
  let far = null,
    fd = 0;
  for (const P of all) for (const v of P) if (Math.hypot(v.x - axis.x, v.z - axis.z) > fd) ((fd = Math.hypot(v.x - axis.x, v.z - axis.z)), (far = v));
  const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(f.bones.head.getWorldQuaternion(new THREE.Quaternion()));
  assert.ok(kit.length >= 2 && fd > 0.2, `the hat's pieces ${kit.length}, its reach ${fd.toFixed(3)}`);
  assert.ok(
    (far.x - axis.x) * fwd.x + (far.z - axis.z) * fwd.z > 0.18,
    `its point over his brow: ${(far.x - axis.x).toFixed(3)}, ${(far.z - axis.z).toFixed(3)}`,
  );
  // the soldier's knife sheathed on his right hip: off under an outfit, and kept off when his kit is put on again
  const knife = f.parts.knife;
  assert.equal(knife.visible, false, 'no knife at his hip');
  f.setLoadout({ knife: true });
  await settle(f, 3);
  assert.equal(knife.visible, false, "kept off when his kit is put on again (setLoadout had shown it by the kit's flag)");
});

test('the villager, the gentleman and the seaman: no shirt through the waistcoat, the waistcoat or the shirt through the coat, the trousers or breeches through what is over them', async () => {
  for (const id of ['period', 'gentleman', 'seaman']) {
    const f = await figure(id);
    const M = posedSet(f);
    // (before: the gentleman's waistcoat through his coat on ~20 rays, more once the waistcoat was held off the shirt;
    // now small patches by his armpits, behind his hanging arms: up to ~20 rays, 4 mm apart. WP-FIT4: the same on every
    // run, alone or after other figures (the drape's field grid gave the first sample of a cell as a double, later ones
    // as a float32): on a cold run his shirt had come through the waistcoat on 50 rays and through the coat's sleeve in
    // his right armpit on 80; now 0-6 a pair)
    const pairs = [
      ['shirt', 'waistcoat'],
      ['breeches', 'waistcoat'],
      ['waistband', 'waistcoat'],
      ['waistcoat', 'periodCoat'],
      ['shirt', 'periodCoat'],
      ['shirt', 'scarf'],
    ].filter(([u, o]) => M[u] && M[o]);
    assert.ok(pairs.length, `${id}: ${Object.keys(M).join(',')}`);
    for (const [u, o] of pairs)
      for (const dir of [1, -1]) {
        const s = seenThrough(M, u, o, dir);
        assert.ok(s.length <= 24, `${id} ${dir > 0 ? 'front' : 'back'}: the ${u} through the ${o} on ${s.length} rays: ${where(s)}`);
      }
  }
});

// FEAT-361 (WP-KITFIX3): the lead's shots after WP-KITFIX2: from behind a dark round knob, 4-5 cm, still at his right hip
// past his elbow (not the knife: hidden, it stayed), and from the front the fingertips of a hand dark. Both his bare hand:
// the clothed man's hands (clothFigure: the bare body's, loadAnatAssets) carried the occlusion of the rifle grip's curl
// they are sculpted round unlightened (down to 0.08; the sailor's own bare hands' lightened, BARE_HAND_AO): the inside of
// his right hand's curl, on his hip, was seen from behind between his arm and his side near black, and his fingertips
// (their nails of the skin, id 1) dark.
test("from behind nothing dark nor foreign at his hips (his hand on his hip lit as skin), and his fingertips' nails not near black", async () => {
  const f = await figure('pirate');
  const vis = (o) => {
    for (let p = o; p; p = p.parent) if (!p.visible) return false;
    return true;
  };
  const meshes = [];
  f.group.traverse((o) => o.isMesh && vis(o) && o.geometry.getAttribute('position')?.count && meshes.push(o));
  const hands = meshes.find((m) => m.geometry.userData.digitsRigid);
  assert.ok(hands, 'his bare hands drawn');
  const ao = hands.geometry.getAttribute('aAO').array;
  // the occlusion as the sailor's bare hands' (the same sculpt, lightened the same)
  const own = S.person[3].getAttribute('aAO').array;
  assert.equal(ao.length, own.length);
  let worst = 0;
  for (let i = 0; i < ao.length; i++) worst = Math.max(worst, Math.abs(ao[i] - own[i]));
  assert.ok(worst < 1e-5, `the clothed man's hands' occlusion as the bare sailor's: off by ${worst}`);
  // what may be seen at his hips: his body, his hands, his outfit's cloth (nothing of the kit, nothing else)
  const ok = (o) => o === hands || o.userData.clothHook || o.userData.cloth;
  // human.html's view from behind (&dist=2.2&pitch=-5&yaw=180): rays over a box at each hip
  const head = f.bones.head.getWorldPosition(new THREE.Vector3());
  const d = 2.2,
    pitch = (-5 * Math.PI) / 180;
  const c = head.clone().add(new THREE.Vector3(0, 0.035 - Math.min(0.75, Math.max(0, (d - 0.9) * 0.32)), 0));
  const cam = new THREE.Vector3(c.x, c.y + 0.02 + Math.sin(pitch) * d, c.z - Math.cos(pitch) * d);
  const rc = new THREE.Raycaster(),
    bad = [],
    dark = [];
  let onHand = 0;
  for (const sx of [-1, 1])
    for (let x = 0.15; x <= 0.32; x += 0.015)
      // (FEAT-495, WP-SCRIPTRUN2: a calm man's hands hang lower, beside his thighs: the box from 0.8 m)
      for (let y = 0.8; y <= 1.16; y += 0.015) {
        rc.set(cam, new THREE.Vector3(sx * x, y, 0).sub(cam).normalize());
        const h = rc.intersectObjects(meshes, false)[0];
        if (!h) continue;
        if (!ok(h.object)) bad.push(`${h.object.name || h.object.type} at ${h.point.toArray().map((v) => v.toFixed(3))}`);
        else if (h.object === hands) {
          onHand++;
          const a = (ao[h.face.a] + ao[h.face.b] + ao[h.face.c]) / 3;
          if (a < 0.5) dark.push(`${a.toFixed(2)} at ${h.point.toArray().map((v) => v.toFixed(3))}`);
        }
      }
  assert.deepEqual(bad, [], 'nothing but his body, his hands and his outfit at his hips from behind');
  assert.ok(onHand > 0, 'his right hand on his hip seen past his side from behind (the knob was its curl)');
  assert.deepEqual(dark, [], 'his hand there lit as skin, not near black');
  // his fingertips (the hands' vertices furthest from the wrists, posed): their nails drawn as skin (id 1), not dark
  const P = posed(hands),
    wr = [f.bones.handR, f.bones.handL].map((b) => b.getWorldPosition(new THREE.Vector3()));
  const far = [];
  for (let i = 0; i < P.length / 3; i++) {
    v3.fromArray(P, i * 3).applyMatrix4(hands.matrixWorld);
    far.push([Math.min(...wr.map((w) => v3.distanceTo(w))), i]);
  }
  far.sort((a, b) => b[0] - a[0]);
  const tips = far.slice(0, Math.ceil(far.length * 0.05)).map((p) => p[1]);
  const id = hands.geometry.getAttribute('aId').array;
  assert.ok(
    tips.every((i) => Math.round(id[i]) === 1),
    'the nails of the skin',
  );
  const mean = tips.reduce((s, i) => s + ao[i], 0) / tips.length,
    min = Math.min(...tips.map((i) => ao[i]));
  assert.ok(mean >= 0.85 && min >= 0.5, `the fingertips' occlusion mean ${mean.toFixed(3)}, least ${min.toFixed(3)} (was 0.74, 0.08)`);
});
