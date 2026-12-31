import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { installFakeDom } from './fakeDom.js';
import { normalizeCloth, layered, templateGarment } from '../src/sim/clothPattern.js';
import { drapeCloth, legsWaist, clearOver, CLEAR_RULE } from '../src/sim/clothDrape.js';
import { dressFor, outfitDress, outfitEntry } from '../src/people/kit/outfits.js';
import { presetBody } from '../src/sim/body.js';

// FEAT-361 (WP-KITFIX): the user's browser check of faces.html?quality=high&head=ict&dist=2.2&outfit=pirate
// (2026-12-25): "&pirate results in sailor being drawn?!"; the red scarf flickering, stuck inside the shirt, and
// hanging down his front like a tie; a black bar (the soldier's torch) through his right thigh; the tucked shirt's
// waist a hard, jagged cut where the trousers start.

/**
 * Signed distance of each listed point over the nearest triangle of mesh (pos, idx) within near: its face's interior
 * only (not an open edge). least: the least over every face within near instead (a point under any of them is covered:
 * where a garment's two panels cross at a seam, one of them over it). tie (m): of the faces as near as the nearest within
 * tie, the one it lies furthest over (where the trousers' two front panels cross at the fly, the one under turned in:
 * the sash 1 cm in front of both was read 12 mm in it by which was 1-3 mm nearer, WP-KITFIX2).
 */
function over(points, mesh, near = 0.02, least = false, tie = 0) {
  const P = mesh.pos, I = mesh.idx, H = 0.05, cell = new Map(), K = (x, y, z) => `${Math.floor(x / H)},${Math.floor(y / H)},${Math.floor(z / H)}`;
  for (let t = 0; t < I.length; t += 3) {
    const k = K(...[0, 1, 2].map((q) => (P[I[t] * 3 + q] + P[I[t + 1] * 3 + q] + P[I[t + 2] * 3 + q]) / 3));
    (cell.get(k) ?? cell.set(k, []).get(k)).push(t);
  }
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), p = new THREE.Vector3(), q = new THREE.Vector3(), T = new THREE.Triangle(), n = new THREE.Vector3(), bc = new THREE.Vector3();
  const out = [];
  for (let i = 0; i < points.length / 3; i++) {
    p.fromArray(points, i * 3);
    let best = near * near, d = null;
    const C = tie > 0 ? [] : null;
    const [cx, cy, cz] = [Math.floor(p.x / H), Math.floor(p.y / H), Math.floor(p.z / H)];
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++)
      for (const t of cell.get(`${cx + x},${cy + y},${cz + z}`) ?? []) {
        T.set(a.fromArray(P, I[t] * 3), b.fromArray(P, I[t + 1] * 3), c.fromArray(P, I[t + 2] * 3));
        T.closestPointToPoint(p, q);
        const d2 = q.distanceToSquared(p);
        if (d2 >= (least || C ? near * near : best)) continue;
        T.getBarycoord(q, bc);
        const e = Math.min(bc.x, bc.y, bc.z) < 0.02 ? null : T.getNormal(n).dot(q.sub(p).negate());
        if (least) {
          if (e != null && (d == null || e < d)) d = e;
          continue;
        }
        if (C) C.push([Math.sqrt(d2), e]);
        else (best = d2), (d = e);
      }
    if (C?.length) {
      const lo = Math.min(...C.map((x) => x[0]));
      const ties = C.filter((x) => x[0] <= lo + tie);
      const nearest = C.find((x) => x[0] === lo)[1];
      d = nearest == null ? null : Math.max(...ties.map((x) => x[1] ?? -Infinity));
    }
    if (d != null) out.push(d);
  }
  return out;
}
const OUTFITS4 = ['pirate', 'seaman', 'gentleman', 'period'];

test('an outfit asked for by its id alone is worn fully, as its file\'s look has it: the pirate, the seaman, the gentleman and the villager each different', () => {
  // (the faces page's &outfit=seaman: the folder's name finds the 'sailor' outfit)
  assert.equal(outfitEntry('seaman')?.id, 'sailor');
  const D = Object.fromEntries(OUTFITS4.map((id) => [id, outfitDress(dressFor(id, 7))]));
  const kinds = (id) => D[id].cloth.g.map((g) => g.t).sort().join(',');
  // the pirate: his sash round the waist (not the neck scarf's tail), the waistcoat, sea boots; his bandana, baldric and
  // gold earring (WP-PIRATEKIT: the cocked hat was his look's hat before; a crew's hat=tricorne still wears it)
  const P = D.pirate.cloth.g;
  assert.ok(P.some((g) => g.t === 'sash' && g.n === 'Sash'), 'his sash, a sash');
  assert.ok(!P.some((g) => g.t === 'scarf'), 'no neck scarf');
  assert.ok(P.some((g) => g.t === 'waistcoat') && P.some((g) => g.n === 'Sea boots'), 'the waistcoat and sea boots');
  assert.ok(P.some((g) => g.t === 'bandana') && P.some((g) => g.t === 'baldric'), 'his bandana and baldric (WP-PIRATEKIT)');
  assert.deepEqual(D.pirate.jewellery, ['ear-hoop-large@lobeL'], 'a gold hoop in his left ear (WP-PIRATEKIT)');
  assert.equal(outfitDress(dressFor('pirate', 7, { hat: 'tricorne' })).gear?.head, 'tricorne', 'the cocked hat when asked for (WP-KITFIX2: the tricorne, not the felt hat)');
  // (by his id alone before: the shirt, the trousers and the red scarf: the seaman's look)
  assert.deepEqual(outfitDress({ id: 'pirate' }).cloth.g.map((g) => g.t).sort(), ['sash', 'shirt', 'trousers'], 'as asked (no look): only what is not conditional');
  // a crew's pirate (crew.js pirateLook) keeps his own: a null field leaves the look's off
  const crew = outfitDress(dressFor('pirate', 7, { waistcoat: null, boots: false, hat: 'none' }));
  assert.ok(!crew.cloth.g.some((g) => g.t === 'waistcoat' || g.t === 'boots') && !crew.gear?.head, 'his own fields over the look');
  // the four each different: their garments or their colours
  const sig = (id) => kinds(id) + '|' + D[id].cloth.g.map((g) => g.col).join(',');
  assert.equal(new Set(OUTFITS4.map(sig)).size, 4, OUTFITS4.map(sig).join('\n'));
  assert.notEqual(kinds('pirate'), kinds('seaman'));
  assert.ok(D.seaman.cloth.g.some((g) => g.n === 'Kerchief' && g.t === 'scarf'), 'the seaman\'s kerchief');
  assert.ok(D.gentleman.cloth.g.some((g) => g.t === 'periodCoat'), 'the gentleman\'s coat');
  assert.ok(D.period.cloth.g.some((g) => g.t === 'waistcoat') && D.period.gear?.head === 'hat', 'the villager\'s waistcoat and felt hat');
  // the faces page dresses him by it
  const page = readFileSync(new URL('../human.html', import.meta.url), 'utf8');
  // (WP-HUMANLABUX: through ui/humanLabUx.js outfitFor, the Body pane's choice; dressFor there)
  assert.ok(/fig\.setOutfit\?\.\(outfitFor\(bodyOf\(qs\), /.test(page), 'human.html: &outfit= through outfitFor');
  assert.ok(/dressFor\(choice, seed\)/.test(readFileSync(new URL('../src/ui/humanLabUx.js', import.meta.url), 'utf8')), 'outfitFor dresses by dressFor');
});

test('the neckerchief knotted at the throat with short ends, over the collar; the sash and the waistband over the shirt by their faces', () => {
  for (const id of ['seaman', 'pirate', 'period']) {
    const C = normalizeCloth(outfitDress(dressFor(id, 7)).cloth), gs = layered(C), D = drapeCloth(C);
    const at = (t) => gs.findIndex((g) => g.t === t);
    for (const t of ['scarf', 'sash', 'waistband']) {
      const i = at(t);
      if (i < 0) continue;
      const S = D[i], gap = CLEAR_RULE.gap[t];
      assert.ok(gap >= 0.003, `${t}: its gap ${gap}`);
      // nowhere in or on the faces under it (the scarf's wrap had lain in the collar: they crossed and flickered)
      const d = [];
      for (let j = 0; j < i; j++) if (D[j] && !gs[j].shell) d.push(...over(S.pos, D[j], 0.02, false, 0.004));
      const close = d.filter((x) => x < 0.0015).length;
      assert.ok(d.length > 40 && close <= Math.max(1, d.length * 0.005) && Math.min(...d) > -0.008, `${id} ${t}: ${close} of ${d.length} within 1.5 mm of the cloth under it, the least ${(Math.min(...d) * 1000).toFixed(1)} mm`);
      if (t === 'scarf') {
        // its ends short, at the throat (its tail had hung 50 cm down his front, a tie to the waist)
        let lo = Infinity;
        for (let v = 0; v < S.n; v++) lo = Math.min(lo, S.pos[v * 3 + 1]);
        assert.ok(lo > 1.32, `the ends down to ${lo.toFixed(3)} m`);
        assert.equal(S.live.some((x) => x > 0), false, 'its ends not simulated against his capsules (they fell into the shirt)');
      }
      if (t === 'sash' || t === 'waistband') {
        // round the waist of what he wears on his legs
        const w = legsWaist(gs);
        let lo = Infinity, hi = -Infinity;
        for (let v = 0; v < S.n; v++) if (gs[i].panels[S.panel[v]].n === 'band') (lo = Math.min(lo, S.pos[v * 3 + 1])), (hi = Math.max(hi, S.pos[v * 3 + 1]));
        assert.ok(lo < w - 0.015 && hi > w + 0.015, `${t}: its band ${lo.toFixed(3)}-${hi.toFixed(3)} over the waist ${w.toFixed(3)}`);
      }
    }
  }
  // the push itself: a point in a face brought out to the gap
  const face = { pos: Float32Array.from([-1, 0, -1, 1, 0, -1, 0, 0, 1]), nrm: Float32Array.from([0, 1, 0, 0, 1, 0, 0, 1, 0]), idx: Uint32Array.from([0, 2, 1]), n: 3 };
  const p = Float32Array.from([0, -0.005, 0, 0, 0.01, 0]);
  assert.equal(clearOver([face], p, 2, 0.004), 1);
  assert.ok(Math.abs(p[1] - 0.004) < 1e-6 && Math.abs(p[4] - 0.01) < 1e-6, 'out to its gap; one clear of it left');
});

test('the tucked shirt goes into the waistband: held in under it (not out through the trousers at his back), bloused a little over it', async () => {
  const C = normalizeCloth(outfitDress(dressFor('pirate', 7)).cloth), gs = layered(C), D = drapeCloth(C);
  const sh = D[gs.findIndex((g) => g.t === 'shirt')], tr = D[gs.findIndex((g) => g.t === 'trousers')], w = legsWaist(gs);
  const low = [];
  for (let i = 0; i < sh.n; i++) if (sh.pos[i * 3 + 1] < w - 0.03) low.push(sh.pos[i * 3], sh.pos[i * 3 + 1], sh.pos[i * 3 + 2]);
  const d = over(Float32Array.from(low), tr, 0.02, true);
  // (before: up to 3.7 cm off the small of his back, out over the trousers' seat)
  // bloused a little over the band: the shirt just over it further off his skin than higher up (the small of his back, his
  // belly's hollow), under the band and the trousers held in
  const mean = (lo, hi) => {
    let t = 0, k = 0;
    for (let i = 0; i < sh.n; i++) if (sh.pos[i * 3 + 1] - w > lo && sh.pos[i * 3 + 1] - w < hi) (t += sh.depth[i]), k++;
    return t / k;
  };
  assert.ok(mean(0.025, 0.045) > mean(0.1, 0.15) + 0.002, `bloused: ${(mean(0.025, 0.045) * 1000).toFixed(1)} mm off his skin over the band, ${(mean(0.1, 0.15) * 1000).toFixed(1)} mm higher`);
  assert.ok(d.length > 50 && d.filter((x) => x > 0.002).length <= 3, `the shirt out through the trousers: ${d.filter((x) => x > 0.002).length} of ${d.length}, the most ${(Math.max(...d) * 1000).toFixed(1)} mm`);
});

// the faces page's figure: the sailor's bare body, the outfit by its id, the ICT head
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
  const P0 = m.geometry.getAttribute('position').array, out = new Float32Array(P0.length);
  for (let i = 0; i < P0.length / 3; i++) v3.fromArray(P0, i * 3), m.applyBoneTransform(i, v3), v3.toArray(out, i * 3);
  return out;
};
const shown = (o) => {
  for (let x = o; x; x = x.parent) if (!x.visible) return false;
  return true;
};

/** The faces page's figure in an outfit by its id (human.html?outfit=<id>), his ICT head, idle, his cloth fitted (seed: his look's and his outfit's; body: a build's preset). */
async function figure(id, seed = 7, body = null) {
  const f = new OperatorFigure(S, { zones: false, loadout: 'unarmed' });
  f.autoDetail = false;
  stripKit(f, S);
  if (body) f.setBody(presetBody(body));
  f.setOutfit(dressFor(id, seed));
  f.setLooks({ skin: 'light', hair: 'short', seed });
  f.play('idle', { fade: 0 });
  await settle(f, 6);
  await f.setHeadModel('ict');
  await settle(f, 6);
  f.cloth.force = 1;
  await settle(f, 10);
  f.group.updateMatrixWorld(true);
  return f;
}

test('on the faces page\'s seaman: the kerchief round the ICT neck clear of the collar and the shirt as he stands, the waistband over the shirt', async () => {
  const f = await figure('seaman');
  assert.ok(f.ictOn, 'his ICT head');
  const by = Object.fromEntries(f.cloth.items.map((it) => [it.g.t, it]));
  assert.ok(by.scarf && by.shirt && by.waistband, Object.keys(by).join(','));
  const sh = { pos: posed(by.shirt.mesh), idx: by.shirt.mesh.geometry.index.array };
  // the scarf over the shirt and its collar by at least a mm and a half everywhere (it had lain in the collar and flickered)
  const d = over(posed(by.scarf.mesh), sh, 0.02, true);
  const close = d.filter((x) => x < 0.0015).length;
  assert.ok(d.length > 40 && close <= Math.max(1, d.length * 0.01), `the scarf within 1.5 mm of the shirt: ${close} of ${d.length}, the least ${(Math.min(...d) * 1000).toFixed(1)} mm`);
  assert.ok(by.scarf.mesh.geometry.userData.drape.fit.cleared >= 0, 'fitted clear of it');
  // no face of the shirt's collar coplanar with the scarf's (none within half a mm of it)
  assert.ok(d.every((x) => Math.abs(x) > 0.0005), 'no coplanar faces');
  const b = over(posed(by.waistband.mesh), sh, 0.02, true);
  assert.ok(b.filter((x) => x < 0.0005).length <= Math.max(2, b.length * 0.02), `the waistband in the shirt: ${b.filter((x) => x < 0.0005).length} of ${b.length}`);
});

// FEAT-291 (WP-NECKFIT): WP-PERSONFIX found the kerchief at 2 vertices within 1.5 mm of the shirt against a limit of 1 when
// the neck's lengths moved a millimetre, and seed 5 already over it. Its wrap fitted round the collar it goes over and
// skinned as it (sim/clothDrape.js ringFit), the collar's faces turned out from the neck: on every build and look, the
// same bounds.
test('the seaman\'s kerchief clear of the collar and the shirt as he stands, on the heavy man, the woman and the average man, by look', async () => {
  for (const body of [null, 'heavy', 'woman'])
    for (const seed of [3, 5, 11]) {
      const f = await figure('seaman', seed, body);
      const by = Object.fromEntries(f.cloth.items.map((it) => [it.g.t, it]));
      const sh = { pos: posed(by.shirt.mesh), idx: by.shirt.mesh.geometry.index.array };
      const d = over(posed(by.scarf.mesh), sh, 0.02, true);
      const close = d.filter((x) => x < 0.0015).length, who = `${body ?? 'average'} ${seed}`;
      assert.ok(d.length > 40 && close <= Math.max(1, d.length * 0.01), `${who}: the scarf within 1.5 mm of the shirt: ${close} of ${d.length}, the least ${(Math.min(...d) * 1000).toFixed(1)} mm`);
      assert.ok(d.every((x) => Math.abs(x) > 0.0005), `${who}: no coplanar faces`);
      assert.ok(by.scarf.mesh.geometry.userData.drape.fit.ring >= 0, `${who}: its ring fitted`);
    }
});

test('on the faces page\'s pirate: his sash over the shirt as he stands, and nothing of his belt\'s kit through his thighs as he walks and runs', async () => {
  const f = await figure('pirate');
  const by = Object.fromEntries(f.cloth.items.map((it) => [it.g.t, it]));
  assert.ok(by.sash && by.shirt && by.trousers && by.waistcoat, Object.keys(by).join(','));
  const mesh = (t) => ({ pos: posed(by[t].mesh), idx: by[t].mesh.geometry.index.array });
  // the sash fitted over the shirt and the trousers round his body as drawn (kept clear by the fit, fitDrapes)
  assert.ok(by.sash.mesh.geometry.userData.drape.clear > 0, 'the fit keeps its gap');
  for (const t of ['shirt', 'trousers']) {
    const d = over(posed(by.sash.mesh), mesh(t));
    const inIt = d.filter((x) => x < 0.0005).length;
    assert.ok(inIt <= Math.max(2, d.length * 0.02), `the sash in the ${t} as he stands: ${inIt} of ${d.length}`);
  }
  // the soldier's torch is not on his hip (holdTorch had put it back every frame)
  assert.equal(f.torchBelt.visible, false, 'no torch on his belt');
  // nothing hung on his hips or thighs through a thigh, over the walk and the run
  const radius = 0.075, A = new THREE.Vector3(), B = new THREE.Vector3(), Q = new THREE.Vector3();
  // (what hangs from his hips and thighs, not the bones under them; drawn)
  const hung = () => {
    const out = [];
    const walk = (o) => {
      for (const c of o.children) {
        if (c.isBone) continue;
        if (c.isMesh && !c.isSkinnedMesh && shown(c)) out.push(c);
        walk(c);
      }
    };
    for (const b of [f.bones.hips, f.bones.thighL, f.bones.thighR]) walk(b);
    return out;
  };
  // each of their points: how far into a thigh's capsule (the kit's soft follow's, kitFollow) and how far under the
  // trousers' cloth over his legs (the torch had stood in the loose trousers, outside the capsule)
  const inThigh = () => {
    let worst = 0, what = '';
    f.group.updateMatrixWorld(true);
    const items = hung(), tr = mesh('trousers'), pts = [];
    for (const o of items) {
      const P = o.geometry.getAttribute('position');
      for (let i = 0; i < P.count; i++) pts.push(o, Q.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld).clone());
    }
    for (let k = 0; k < pts.length; k += 2) {
      const o = pts[k], p = pts[k + 1];
      for (const side of ['L', 'R']) {
        f.bones['thigh' + side].getWorldPosition(A);
        f.bones['shin' + side].getWorldPosition(B);
        const r = new THREE.Line3(A, B).closestPointToPoint(p, true, v3).distanceTo(p);
        if (radius - r > worst) (worst = radius - r), (what = `${o.name || o.geometry.type} in the thigh`);
      }
      const d = over(Float32Array.from(p.toArray()), tr, 0.03, true)[0];
      if (d != null && -d > worst) (worst = -d), (what = `${o.name || o.geometry.type} under the trousers`);
    }
    return [worst, what, items.length];
  };
  for (const clip of ['walk', 'run']) {
    f.play(clip, { fade: 0, restart: true });
    let worst = 0, what = '';
    for (let k = 0; k < 24; k++) {
      await settle(f, 1, 1 / 24);
      const [w, n] = inThigh();
      if (w > worst) (worst = w), (what = n);
    }
    assert.ok(worst < 0.002, `${clip}: ${what}, ${(worst * 1000).toFixed(1)} mm`);
    assert.equal(f.torchBelt.visible, false, `${clip}: no torch on his belt`);
  }
});
