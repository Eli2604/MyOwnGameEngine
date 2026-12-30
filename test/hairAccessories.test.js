import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import * as THREE from 'three';

// FEAT-459 (WP-HAIRACC): hair accessories in long hair: a diadem or tiara on the crown sitting on the hair (the hair under it
// pressed, not through it), a hairband, clips and pins, a scrunchie or tie round a ponytail; in human.html's jewellery for the
// head, held by the hair's own groom (moving with the hair's chains where it is tied), saved with the look.
// sim/hairAccessories.js, src/files/rules/hairAccessories.json, the models in headJewellery.json, operator/hairStrands.js
// (the press in collide, the tie places), operator/headJewels.js (the band bent to the skull), operator/hairGroom.js
// (pressGroom, placeTies), operator/kitGear.js (their rungs, under a helmet).

const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
globalThis.document ??= { createElement: () => ({ getContext: () => ctx }) };

const { parseIctHead, setIctHead, ictShape, ictCoeffs, skinEndOf, headToFigure } = await import('../src/operator/ictHead.js');
const { scalpMask, ictSkull, bodyCapsules, strandArrays, tiePlaces, strandStyle } = await import('../src/operator/hairStrands.js');
const { clumpCardArrays } = await import('../src/operator/hairCards.js');
const { toHead } = await import('../src/operator/hairBuild.js');
const { resolveGroom } = await import('../src/sim/groom.js');
const A = await import('../src/sim/hairAccessories.js');
const HJ = await import('../src/sim/headJewellery.js');
const { jewelMeshes } = await import('../src/operator/rig.js');
const { jewelsUnder } = await import('../src/operator/kitGear.js');
const { HAIR_ACC, HAIR_POINTS, pressOf, pressKey, pressGroom, hairPress, bandFrame, bandFit, conformBand, tieScale } = A;

const DIR = new URL('../public/library/objects/anatomy/heads/ict-face/', import.meta.url);
const META = JSON.parse(readFileSync(new URL('head.json', DIR), 'utf8'));
const BIN = readFileSync(new URL('head.bin', DIR));
const D = setIctHead(parseIctHead(META, BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength)));
const H = ictShape(D, ictCoeffs(D)), n = D.n, se = skinEndOf(D), I = D.idx;
const P = headToFigure(H, n);
const N = new Float32Array(n * 3);
for (let t = 0; t < I.length; t += 3) {
  const [a, b, c] = [I[t], I[t + 1], I[t + 2]];
  const e1 = [0, 1, 2].map((k) => P[b * 3 + k] - P[a * 3 + k]), e2 = [0, 1, 2].map((k) => P[c * 3 + k] - P[a * 3 + k]);
  const nn = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
  for (const v of [a, b, c]) for (let k = 0; k < 3; k++) N[v * 3 + k] += nn[k];
}
for (let i = 0; i < n; i++) {
  const l = Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) || 1;
  for (let k = 0; k < 3; k++) N[i * 3 + k] /= l;
}
const RAG = JSON.parse(readFileSync(new URL('../public/examples/rigs/human.rig.json', import.meta.url), 'utf8')).rigs.human.ragdoll;
const caps = bodyCapsules(RAG), skull = ictSkull(H, se);
const sm = (i) => scalpMask([H[i * 3], H[i * 3 + 1], H[i * 3 + 2]]);
const BONES = { head: 5, neck: 4, chest: 3, nFig: 22 };
const src = { P, N, I, H, tri: (a, b, c) => (a < se && b < se && c < se ? Math.min(sm(a), sm(b), sm(c)) : 0), mask: (i) => (i < se ? sm(i) : 0), skull, caps, bones: BONES };
const groom = (style, jewellery = null) => pressGroom(resolveGroom('human', { hair: style, jewellery }, null), jewellery);
const HAIR_KINDS = ['haircrown', 'hairband', 'hairclip', 'hairtie'];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** (a head-local point round a band: across its plane, its angle, its distance from its middle in the plane) */
const inBand = (F, h) => {
  const d = h.map((v, k) => v - F.at[k]);
  return { e: dot(d, F.z), th: Math.atan2(dot(d, F.y), dot(d, F.x)), rho: Math.hypot(dot(d, F.x), dot(d, F.y)) };
};

test('FEAT-459: the hair accessories are models of the jewellery library: four kinds, their hair way, their points, their objects', () => {
  for (const k of HAIR_KINDS) assert.ok(HJ.JEWEL_KINDS[k]?.models?.length >= 2, `kind ${k}`);
  const ids = HAIR_KINDS.flatMap((k) => HJ.JEWEL_KINDS[k].models);
  assert.equal(ids.length, 10);
  const LIB = new URL('../public/library/objects/', import.meta.url);
  const listed = new Set(JSON.parse(readFileSync(new URL('index.json', LIB), 'utf8')).items.map((x) => x.id));
  for (const id of ids) {
    const M = HJ.JEWEL_MODELS[id], Hr = A.hairOf(id);
    assert.ok(M && Hr && A.isHairAcc(id), id);
    assert.equal(Object.keys(Hr).length, 1, `${id}: one way of sitting`);
    if (Hr.band) assert.ok(HAIR_ACC.bands[Hr.band] && M.at.includes('crown') && ['haircrown', 'hairband'].includes(M.kind), `${id}: a band`);
    if (Hr.patch) assert.ok(Hr.patch.len > 0 && Hr.patch.w > 0 && M.at.every((p) => HAIR_POINTS[p]) && M.kind === 'hairclip', `${id}: a clip`);
    if (Hr.tie) assert.ok(Hr.tie.R0 > 0.005 && M.at.includes('tie') && M.kind === 'hairtie', `${id}: a tie`);
    for (const p of M.at) assert.notEqual(HJ.pointLabel(p), p, `${id}: ${p} labelled`);
    const oid = HJ.jewelObjectId(id), dir = new URL(oid + '/', LIB);
    assert.ok(existsSync(new URL('entry.json', dir)) && existsSync(new URL('object.glb', dir)) && listed.has(oid), `${oid} baked and listed`);
    const E = JSON.parse(readFileSync(new URL('entry.json', dir), 'utf8'));
    assert.ok(E.tags.includes('worn:hair') && E.tags.includes('jewel:' + M.kind), `${oid}: tagged`);
  }
  // (their non-metals: the material library's plastic, fabric and rubber as stones)
  for (const s of ['plasticBlack', 'tortoise', 'velvetRed', 'satinBlack', 'rubberBlack']) assert.ok(['plastic', 'fabric', 'rubber'].includes(HJ.JEWEL_STONES[s]?.kind), s);
  assert.equal(HJ.jewelPieces('hairband-plain')[0].part, 'stone', 'a piece\'s own part over its type\'s');
  assert.equal(HJ.jewelPieces('hairband-plain')[0].stone, 'plasticBlack');
  // (the clip points: mirrored, labelled by side)
  assert.deepEqual(HJ.JEWEL_KINDS.hairclip.points, ['clipSideL', 'clipSideR', 'clipBack', 'pinTempleL', 'pinTempleR']);
  assert.equal(HAIR_POINTS.clipSideR.at[0], -HAIR_POINTS.clipSideL.at[0]);
  assert.match(HJ.pointLabel('clipSideR'), /right/);
});

test('FEAT-459: worn and saved as the rest of his jewellery: one an entry a place, several clips at once, a tie and a band beside earrings', () => {
  let L = HJ.withJewel(['ear-hoop-small'], 'haircrown', 'hair-tiara');
  L = HJ.withJewel(L, 'hairclip', 'hair-clip-barrette', 'clipSideL');
  L = HJ.withJewel(L, 'hairclip', 'hair-pins', 'pinTempleR');
  L = HJ.withJewel(L, 'hairtie', 'hair-scrunchie');
  assert.deepEqual(L, ['ear-hoop-small', 'hair-tiara', 'hair-clip-barrette', 'hair-pins@pinTempleR', 'hair-scrunchie']);
  assert.deepEqual(HJ.normalizeJewellery(L), L, 'kept as it is: saved and read back the same');
  // (another clip at the same place takes its place; the other place's kept)
  assert.deepEqual(HJ.withJewel(L, 'hairclip', 'hair-clip-pearl', 'clipSideL').filter((e) => /clip|pins/.test(e)), ['hair-pins@pinTempleR', 'hair-clip-pearl@clipSideL']);
  // (their press: the band's, a clip's at each of its points, the tie's; its key their ids and places)
  const Pr = pressOf(L);
  assert.deepEqual(Pr.map((p) => p.type), ['band', 'band', 'band', 'tie']);
  assert.equal(pressKey(Pr), 'hair-clip-barrette@clipSideL,hair-pins@pinTempleR,hair-scrunchie,hair-tiara');
  assert.equal(pressOf(['ear-hoop-small', 'neck-chain']), null, 'nothing in his hair: no press');
});

test('FEAT-459: the groom keyed by what he wears in his hair: the shells, cards and strands made again, the guides\' seed the same', () => {
  const G0 = groom('longWoman', ['ear-hoop-small']), G1 = groom('longWoman', ['ear-hoop-small', 'hairband-plain']);
  const B = resolveGroom('human', { hair: 'longWoman' }, null);
  assert.equal(G0.key, B.key, 'no hair accessory: the groom\'s key as before');
  assert.equal(G0.pressKey, '');
  assert.ok(!G0.press);
  assert.notEqual(G1.key, G0.key);
  assert.notEqual(G1.shapeKey, G0.shapeKey, 'the shells\' key too (they are shortened under it)');
  assert.ok(G1.key.startsWith(G1.shapeKey), 'the key after its shape key, as before');
  assert.equal(G1.seedKey, G0.seedKey, 'the same guides grown');
  assert.equal(G1.pressKey, 'hairband-plain');
});

test('FEAT-459: under a band the hair is pressed to the skull, inside the band (never through it); nothing worn, the hair as before', () => {
  const plain = strandArrays(src, groom('longWoman'), 'longWoman', { seed: 7, guides: true });
  const again = strandArrays(src, groom('longWoman', ['ear-hoop-small']), 'longWoman', { seed: 7, guides: true });
  assert.deepEqual(again.guides.map((g) => g.pts), plain.guides.map((g) => g.pts), 'no hair accessory: the same guides');
  for (const id of ['hairband-plain', 'hair-tiara', 'hair-diadem', 'hairband-velvet']) {
    const band = A.hairOf(id).band, B = HAIR_ACC.bands[band], F = bandFrame(band), fit = bandFit(F, (p) => skull.at(p), B.w);
    const g = strandArrays(src, groom('longWoman', [id]), 'longWoman', { seed: 7, guides: true });
    assert.equal(g.guides.length, plain.guides.length, `${id}: as many guides`);
    let under = 0, moved = 0, worst = -1;
    const check = (h, h0 = null) => {
      const { e, th, rho } = inBand(F, h);
      if (Math.abs(e) > B.w / 2 || th < (B.arc[0] * Math.PI) / 180 || th > (B.arc[1] * Math.PI) / 180) return;
      const [R] = fit.at(th, e);
      if (rho > R + 0.03) return;
      under++;
      worst = Math.max(worst, rho - (R + fit.gap));
      if (h0 && Math.hypot(h[0] - h0[0], h[1] - h0[1], h[2] - h0[2]) > 1e-4) moved++;
    };
    g.guides.forEach((G, i) => G.pts.forEach((h, s) => check(h, plain.guides[i].pts[s])));
    assert.ok(under > 5, `${id}: hair under it (${under})`);
    assert.ok(worst <= 1e-6, `${id}: no guide point through its inner side (${(worst * 1000).toFixed(2)} mm)`);
    if (id !== 'hair-diadem') assert.ok(moved > 0, `${id}: the hair under it pressed (${moved} points moved)`);
    // (the clump cards from the guides: pressed too)
    const cc = clumpCardArrays(src, groom('longWoman', [id]), 'longWoman', { seed: 7 }), pos = cc.attrs.position[0];
    under = 0;
    worst = -1;
    for (let i = 0; i < pos.length; i += 3) check(toHead(pos[i], pos[i + 1], pos[i + 2]));
    assert.ok(under > 10 && worst <= 1e-6, `${id}: the cards inside it (${under} under, ${(worst * 1000).toFixed(2)} mm)`);
  }
});

test('FEAT-459: a clip presses the hair under it to the skull plus its gap; the scalp\'s shells no longer than the gap there', () => {
  const Pr = pressOf(['hair-clip-barrette@clipSideL']), Q = hairPress(Pr), at = HAIR_POINTS.clipSideL.at;
  const sk = skull.at(at), lim = Q.radial(at.map((v) => v * 1.05), sk);
  assert.ok(Math.abs(lim - (sk + HAIR_ACC.press.clipGap)) < 1e-6, `held to the skull plus its gap (${lim.toFixed(4)})`);
  assert.equal(Q.radial([-at[0], at[1], at[2]], sk), Infinity, 'not on his other side');
  assert.equal(Q.radial(at.map((v) => v * 1.6), sk), Infinity, 'not hair hanging well away');
  assert.ok(Math.abs(Q.lenCap(at) - HAIR_ACC.press.clipGap) < 1e-6 && Q.lenCap([-at[0], at[1], at[2]]) === Infinity, 'the shells\' length under it');
  const g = strandArrays(src, groom('longWoman', ['hair-clip-barrette@clipSideL']), 'longWoman', { seed: 7, guides: true });
  let n = 0;
  for (const G of g.guides) for (const h of G.pts) {
    const L = Q.radial(h, skull.at(h));
    if (L === Infinity) continue;
    n++;
    assert.ok(Math.hypot(...h) <= L + 1e-6, 'no farther out than the clip allows');
  }
  assert.ok(n > 0, 'hair under the clip');
  // (the shells under a hairband: no longer than its gap on its line, free well past it)
  const Qb = hairPress(groom('longWoman', ['hairband-plain']).press), Fb = bandFrame('hairband'), top = Fb.x.map((v, k) => Fb.at[k] + v * 0.1);
  assert.ok(Math.abs(Qb.lenCap(top) - HAIR_ACC.press.gap) < 1e-6, 'on its line');
  assert.equal(Qb.lenCap(Fb.z.map((v, k) => top[k] + v * 0.05)), Infinity, 'well off it');
});

test('FEAT-459: a tie sits where the style ties it, the hair drawn into its ring, skinned as the hair there (the head, the chains, the knot\'s lock)', () => {
  for (const [style, want] of [['ponytail', 1], ['bun', 1], ['braids', 2]]) {
    const g = strandArrays(src, groom(style, ['hair-scrunchie']), style, { seed: 3, guides: true });
    assert.equal(g.ties?.length, want, `${style}: its tie places`);
    for (const t of g.ties) {
      assert.ok(t.R > 0.005 && Math.abs(Math.hypot(...t.z) - 1) < 1e-6 && Math.abs(dot(t.x, t.z)) < 1e-6, `${style}: a frame`);
      const ws = t.W.reduce((s, [, w]) => s + w, 0);
      assert.ok(Math.abs(ws - 1) < 0.02, `${style}: its skin weighs 1 (${ws})`);
    }
    if (style === 'ponytail') assert.deepEqual(g.ties[0].W.map(([b]) => b), [BONES.head], 'a ponytail\'s tie on the head');
    if (style === 'braids') for (const t of g.ties) assert.ok(t.W.some(([b]) => b >= BONES.nFig), 'a braid\'s end on the hair\'s chains');
    if (style === 'bun') assert.ok(g.ties[0].W.some(([b]) => b >= BONES.nFig), 'a bun\'s base partly on its knot\'s lock');
    // (the hair through it: drawn into its ring, head-local)
    const C = strandStyle(style).cards, places = tiePlaces(C, C.ties ?? [C.tie], null, 0.3);
    if (style !== 'braids') {
      const T = places[0], hw = HAIR_ACC.ties.ring.w / 2;
      let through = 0;
      for (const G of g.guides) for (const h of G.pts) {
        const d = h.map((v, k) => v - T.c[k]), a = dot(d, T.z);
        if (Math.abs(a) > hw) continue;
        const r = Math.hypot(d[0] - a * T.z[0], d[1] - a * T.z[1], d[2] - a * T.z[2]);
        if (r > T.R + HAIR_ACC.ties.ring.reach) continue;
        through++;
        assert.ok(r <= T.R + 1e-6, `${style}: inside its ring (${(r * 1000).toFixed(1)} mm)`);
      }
      if (style === 'ponytail') assert.ok(through > 20, `the tail through it (${through})`);
    }
    // (the full arrays and the clump cards carry them too)
    assert.equal(strandArrays(src, groom(style, ['hair-scrunchie']), style, { seed: 3 }).userData.ties?.length, want);
    assert.equal(clumpCardArrays(src, groom(style, ['hair-scrunchie']), style, { seed: 3 }).userData.ties?.length, want);
  }
  // (long hair, loose: nowhere to tie it; no tie worn: no places)
  assert.equal(strandArrays(src, groom('longWoman', ['hair-scrunchie']), 'longWoman', { seed: 3, guides: true }).ties, null);
  assert.equal(strandArrays(src, groom('ponytail'), 'ponytail', { seed: 3, guides: true }).ties, null);
  assert.ok(Math.abs(tieScale({ R: 0.0105 }, A.hairOf('hair-scrunchie')) - (0.0105 + HAIR_ACC.press.clear) / 0.011) < 1e-9);
});

test('FEAT-459: a band bent to his skull: its inner side the skull\'s distance plus the gap all round; its meshes on his head\'s frame', () => {
  const F = bandFrame('hairband'), fit = bandFit(F, (p) => skull.at(p), HAIR_ACC.bands.hairband.w);
  for (let k = -100; k <= 100; k += 20) {
    const th = (k * Math.PI) / 180, R0 = HAIR_ACC.bands.hairband.R0;
    const out = conformBand(new Float32Array([R0 * Math.cos(th), R0 * Math.sin(th), 0.002]), R0, fit);
    const rho = Math.hypot(out[0], out[1]), [R] = fit.at(th, 0.002);
    assert.ok(Math.abs(rho - (R + fit.gap)) < 1e-6 && out[2] === Math.fround(0.002), `at ${k}°: its inner side on the hair`);
    // (the skull there: the band's middle plus R along the angle is on the skull's surface)
    const d = [0, 1, 2].map((m) => F.x[m] * Math.cos(th) + F.y[m] * Math.sin(th)), p = d.map((v, m) => F.at[m] + F.z[m] * 0.002 + v * R);
    assert.ok(Math.abs(Math.hypot(...p) - skull.at(p)) < 1e-3, `at ${k}°: on the skull`);
  }
  const head = { model: 'ict', H, n: se };
  const J = jewelMeshes(['hairband-plain', 'hair-clip-barrette@clipBack', 'hair-scrunchie'], null, head);
  const band = J.filter((j) => j.object.endsWith('hairband-plain')), clip = J.filter((j) => j.object.endsWith('hair-clip-barrette')), tie = J.filter((j) => j.object.endsWith('hair-scrunchie'));
  assert.ok(band.length && clip.length && tie.length);
  for (const j of [...band, ...clip, ...tie]) assert.ok(j.bone === 'headFrame' && j.mesh.userData.hairAcc && !j.mesh.castShadow);
  assert.ok(band.every((j) => j.mesh.userData.hairAcc.kind === 'band'), 'a band');
  assert.ok(clip.every((j) => j.mesh.userData.point === 'clipBack'), 'the clip at its place');
  const c0 = clip[0].mesh.position.toArray(), sk = skull.at(HAIR_POINTS.clipBack.at);
  assert.ok(Math.abs(Math.hypot(...c0) - (sk + HAIR_ACC.press.clipGap + HAIR_ACC.press.clear)) < 1e-6, 'on the pressed hair over his skull');
  assert.deepEqual([...new Set(tie.map((j) => j.mesh.userData.hairAcc.slot))], [0, 1], 'a tie a braid');
  assert.ok(tie.every((j) => j.mesh.userData.unplaced), 'a tie not drawn till his hair hangs it');
  // (the sculpted head: the band as made)
  const S = jewelMeshes(['hairband-plain'], null, { model: 'sculpted' });
  assert.equal(S.length, band.length);
  assert.ok(S.every((j, i) => j.mesh.geometry !== band[i].mesh.geometry), 'bent on his ICT head, as made on the sculpted one');
  const again = jewelMeshes(['hairband-plain'], null, head);
  assert.ok(again.every((j, i) => j.mesh.geometry === band[i].mesh.geometry), 'bent once for his head');
});

test('FEAT-459: drawn by their own rung (close and near), under a helmet hidden, a tie only where placed', async () => {
  const { wearJewellery } = await import('../src/operator/kitGear.js');
  const headFrame = new THREE.Object3D();
  const f = { headFrame, bones: {}, kitGear: { hidesHair: false }, parts: {}, lod: [], cloth: null };
  const J = wearJewellery(f, ['hairband-plain', 'ear-stud-ball', 'hair-scrunchie'], null, { model: 'sculpted' });
  if (!J) return; // (the library's objects not read in node: nothing worn)
  const hair = J.userData.parts.filter((m) => m.userData.hairAcc), ear = J.userData.parts.filter((m) => !m.userData.hairAcc);
  J.visible = false;
  J.setHair(true);
  assert.ok(hair.filter((m) => m.userData.hairAcc.kind === 'band').every((m) => m.visible), 'the band at the near rung');
  assert.ok(hair.filter((m) => m.userData.hairAcc.kind === 'tie').every((m) => !m.visible), 'a tie not placed');
  assert.ok(ear.every((m) => !m.visible), 'the earrings at the close rung only');
  J.setHair(false);
  assert.ok(hair.every((m) => !m.visible), 'past the near rung');
  J.setHair(true);
  f.kitGear.hidesHair = true;
  jewelsUnder(f);
  assert.ok(hair.every((m) => !m.visible && m.userData.under), 'under a helmet or a hood');
});

test('FEAT-459: the pages and the rig wired: human.html\'s clip places, the hair made again for them, the ties placed, the rung in the rules', () => {
  const html = readFileSync(new URL('../human.html', import.meta.url), 'utf8');
  assert.match(html, /kind === 'hairclip'\) points = K\.points/);
  assert.match(html, /pointLabel\(p\)/);
  const rig = readFileSync(new URL('../src/operator/rig.js', import.meta.url), 'utf8');
  assert.match(rig, /pressKey\(pressOf\(list\)\)/);
  assert.match(rig, /setHair\?\.\(this\.rung != null && this\.rung <= HAIR_ACC\.lod\.rung\)/);
  const hg = readFileSync(new URL('../src/operator/hairGroom.js', import.meta.url), 'utf8');
  assert.match(hg, /pressGroom\(resolveGroom\('human', L, L\.groom \?\? null\), L\.jewellery\)/);
  assert.match(hg, /this\.placeTies\(\);/);
  const hb = readFileSync(new URL('../src/operator/hairBuild.js', import.meta.url), 'utf8');
  assert.match(hb, /pressGroom\(resolveGroom\('human', L, L\.groom \?\? null\), L\.jewellery\)/, 'the worker\'s shells pressed the same');
  assert.equal(HAIR_ACC.lod.rung, 1, 'the close and near rungs');
  // (no shader of the figure touched: the hair's own geometry carries the press)
  assert.doesNotMatch(readFileSync(new URL('../src/sim/hairAccessories.js', import.meta.url), 'utf8'), /from 'three'/);
});
