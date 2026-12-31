import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { faceView } from '../src/operator/faceAnim.js';
import { parseIctHead, setIctHead, ictShape, ictCoeffs, openEdge, LASH } from '../src/operator/ictHead.js';
import { ictShellDrop } from '../src/operator/hairGroom.js';
import { toHead, browMask } from '../src/operator/hairBuild.js';
import { EyeLife } from '../src/operator/eyeLife.js';
import { snapSpots, MK_HEAD, SPOT_MAX } from '../src/operator/faceMakeup.js';
import { TearSim, TEAR_SLOTS } from '../src/operator/faceTears.js';
import { SSS_FRAG, SSS_CLAMP } from '../src/render/skinSSS.js';
import { GARMENT_FRAG_FN } from '../src/operator/garment.js';
import { pigmentUniform, albedoAt } from '../src/render/skinPigment.js';
import { A6_VERT } from '../src/operator/skinA6.js';
import SKIN from '../src/files/rules/skin.json' with { type: 'json' };

// FEAT-352 (WP-FACEFIX): the user's browser check of faces.html (2026-12-25): the lashes doubled above the eye, the brows
// shown twice, two flickering black boxes by an eye, barely any blushing when embarrassed.

const DIR = new URL('../public/library/objects/anatomy/heads/ict-face/', import.meta.url);
const META = JSON.parse(readFileSync(new URL('head.json', DIR), 'utf8'));
const BIN = readFileSync(new URL('head.bin', DIR));
const buf = BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength);
const D = setIctHead(parseIctHead(META, buf));

test('the lashes: one row on each lid\'s margin (its open edge), none from the lid\'s fold above it; the lower ones below the eye', () => {
  const H = ictShape(D, ictCoeffs(D));
  const face = D.parts.find((p) => p.name === 'face'), part = D.parts.find((p) => p.name === 'lashCards');
  const edge = [...openEdge(D.idx, face.s, face.s + face.c)];
  const per = (LASH.segs + 1) * 2;
  let worst = 0, upper = 0, lower = 0;
  for (const sx of [1, -1]) {
    const cx = sx * 0.031, cy = 0.017;
    // (the margin: the skin's open edge round this eye)
    const rim = edge.filter((i) => Math.hypot(H[i * 3] - cx, H[i * 3 + 1] - cy) < 0.016 && H[i * 3 + 2] > 0.0765).map((i) => ({ th: Math.atan2(H[i * 3 + 1] - cy, (H[i * 3] - cx) * sx), r: Math.hypot(H[i * 3] - cx, H[i * 3 + 1] - cy) }));
    assert.ok(rim.length > 20, `the margin round the eye (${rim.length} vertices)`);
    for (let c = 0; c < part.c / per; c++) {
      const r0 = part.s + c * per, x = (H[r0 * 3] + H[r0 * 3 + 3]) / 2, y = (H[r0 * 3 + 1] + H[r0 * 3 + 4]) / 2;
      if (Math.sign(x) !== sx) continue;
      const th = Math.atan2(y - cy, (x - cx) * sx);
      let m = rim[0];
      for (const q of rim) if (Math.abs(q.th - th) < Math.abs(m.th - th)) m = q;
      worst = Math.max(worst, Math.hypot(x - cx, y - cy) - m.r);
      if (y > cy) upper++;
      else lower++;
    }
  }
  // (before: up to 4 mm out on the lid, a second row above the first)
  assert.ok(worst < LASH.band + LASH.lift + 0.0012, `the furthest root ${(worst * 1000).toFixed(2)} mm out past the margin`);
  assert.ok(upper >= 2 * LASH.upper - 4 && lower >= 2 * LASH.lower - 4, `${upper} roots above the eye's middle, ${lower} below`);
});

test('the brows: on the ICT head his shells leave out the brows where it grows its own brow cards (one pair, not two)', async () => {
  const G = { regions: { brows: { len: 0.008, dens: 1 }, beard: { len: 0, dens: 0 }, scalp: { len: 0.02, dens: 1 } } };
  assert.deepEqual(ictShellDrop(G), ['brows']);
  assert.deepEqual(ictShellDrop({ regions: { ...G.regions, beard: { len: 0.01, dens: 1 } } }), ['beard', 'brows']);
  assert.deepEqual(ictShellDrop(G, { 1: { brows: 0 } }), [], 'no level draws brow cards: the shells keep them');
  assert.deepEqual(ictShellDrop({ regions: { ...G.regions, brows: { len: 0.008, dens: 0 } } }), [], 'no brows (MakeHuman\'s instead)');
  // a figure on the ICT head: his shells have nothing in the brows' arch, the brow cards do
  const { OperatorFigure, loadSailorAssets } = await import('../src/operator/rig.js');
  const doc = globalThis.document;
  const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
  globalThis.document ??= { createElement: () => ({ getContext: () => ctx }) };
  let S;
  try {
    S = await loadSailorAssets({ lod: 'low', sync: true });
  } finally {
    globalThis.document = doc;
  }
  faceView.on = false;
  const f = new OperatorFigure(S, { zones: false, loadout: 'unarmed' });
  f.setLooks({ skin: 'tan', hair: 'short' });
  f.hair.force = 0.5;
  for (let i = 0; i < 3; i++) f.update(1 / 60);
  assert.ok(f.ictOn && f.hair.browCards, 'the ICT head and its brow cards');
  const inArch = (P) => {
    let n = 0;
    for (let i = 0; i < P.length; i += 3) {
      const h = toHead(P[i], P[i + 1], P[i + 2]);
      if (browMask(h[0], h[1], h[2]) > 0.3) n++;
    }
    return n;
  };
  const shells = f.hair.shells[0].geometry.getAttribute('position').array;
  assert.equal(inArch(shells), 0, 'no shell in the brows\' arch');
  assert.ok(inArch(f.hair.browCards.B.attrs.position[0]) > 100, 'the brow cards there');
  // (WP-BROWFIX, FEAT-291: one brow system on his ICT head: the brow cards; MakeHuman's only with human.html brows=mh)
  assert.equal(f.mh, undefined, 'no MakeHuman brows by default');
  assert.equal(f.hair.meshes.filter((m) => m.userData.hair === 'brows').length, 1, 'one brow mesh');
  // each card one hair (the single-strand branch, the outer layer: no hair's self-shadow), soft edges by coverage
  const bm = f.hair.browCards.mesh, lay = bm.geometry.getAttribute('aLay').array;
  for (let i = 0; i < lay.length; i += 4) if (lay[i + 2] !== 2 || lay[i] !== 1) assert.fail(`brow vertex ${i / 4}: aLay ${lay.slice(i, i + 4)}`);
  assert.ok(bm.material.alphaToCoverage, 'edges by coverage');
  // their colour: the groom's brows (his hair's), unless his face has its own brow colour
  const hex = (a, i) => '#' + [0, 1, 2].map((k) => a[i * 3 + k].toString(16).padStart(2, '0')).join('');
  // (WP-BROWHAIRS: an old man's brows salt and pepper: a share of the hairs his groom's brows' greyCol, the rest their tip colour)
  const B0 = f.hair.G.regions.brows, tips = bm.geometry.getAttribute('aTip').array, per = f.hair.browCards.B.userData.perCard / 6 * 2 + 2;
  let own = 0, grey = 0, cards = 0;
  for (let v = 0; v < tips.length / 3; v += per) (cards++, hex(tips, v) === B0.tip ? own++ : hex(tips, v) === B0.greyCol ? grey++ : 0);
  assert.equal(own + grey, cards, 'the groom\'s brow colour (or its grey hairs\')');
  assert.ok(own > cards * 0.4 && grey <= cards * ((B0.grey ?? 0) + 0.15), `${own} of ${cards} the groom's brow colour, ${grey} grey`);
  f.setLooks({ skin: 'tan', hair: 'short', face: { brows: '#c8a060' } });
  for (let i = 0; i < 3; i++) f.update(1 / 60);
  const bm2 = f.hair.browCards?.mesh;
  assert.ok(bm2, 'brow cards again');
  assert.equal(hex(bm2.geometry.getAttribute('aRoot').array, 5), '#c8a060', 'his face\'s brow colour');
  assert.equal(hex(bm2.geometry.getAttribute('aTip').array, 7), '#c8a060');
  f.dispose();
});

test('the black boxes: the skin\'s SSS blur takes no NaN and no Inf (one such pixel became a kernel-sized box); the eyes\', marks\' and tears\' values stay numbers', () => {
  const src = SSS_FRAG();
  assert.equal(SSS_CLAMP, SKIN.sss.clamp);
  assert.match(src, /vec3 sssOk\(vec3 v\)\{return clamp\(mix\(v,vec3\(0\.\),bvec3\(isnan/);
  assert.match(src, /c\.rgb=sssOk\(dif\(c\)\)/); // (WP-SKIN7: less the specular share, then made a number)
  assert.match(src, /s\.rgb=sssOk\(dif\(s\)\)/);
  // the eyes: NaN light, focus, tiredness, red and a dt of NaN leave the pupil and the aim numbers
  const E = new EyeLife();
  E.step(NaN, { lux: NaN, focus: NaN, tired: NaN, cryRed: NaN, lazy: { left: true, x: 0.5, y: 0 } });
  E.step(1 / 60, { lux: Infinity, focus: 0, tired: Infinity });
  for (const v of [...E.P, ...E.aim]) assert.ok(Number.isFinite(v), `${E.P} ${E.aim}`);
  // the marks: a spot not a number, or of no size, never placed (it would end the list or put NaN in the skin)
  const H = new Float32Array([0.03, -0.01, 0.09, 0.04, -0.02, 0.085, NaN, 0, 0]);
  const out = new Float32Array((MK_HEAD + SPOT_MAX) * 4);
  const k = snapSpots([{ k: 'pimple', x: NaN, y: 0, r: 0.002 }, { k: 'wart', x: 0.03, y: -0.01, r: 0 }, { k: 'pimple', x: 0.04, y: -0.02, r: 0.002 }], H, 3, out);
  assert.equal(k, 1);
  for (const v of out) assert.ok(Number.isFinite(v));
  assert.ok(out[MK_HEAD * 4 + 3] > 0 && out[(MK_HEAD + 1) * 4 + 3] === 0);
  // the tears: a node or a drop not a number left out of the shader's array
  const T = new TearSim(null);
  T.tracks = [{ side: 0, nodes: [{ x: 0.02, y: 0, z: 0.08, w: 1 }, { x: NaN, y: -0.01, z: 0.08, w: 1 }, { x: 0.021, y: -0.02, z: 0.08, w: 1 }] }];
  T.drops = [{ x: 0.02, y: -0.03, z: NaN, vol: 1 }, { x: 0.02, y: -0.03, z: 0.08, vol: 1 }];
  const P = T.pack(new Float32Array(TEAR_SLOTS * 4));
  for (const v of P) assert.ok(Number.isFinite(v));
  assert.equal(P[0], 2, 'two nodes');
  assert.equal(P[1], 1, 'one bead');
});

test('blushing: clearly seen on a light skin (the cheeks\' green a quarter down), less on a dark one (the melanin over it), still some', () => {
  // WP-SKINTONE: the blush is blood in the dermis under the pigment model (skinPigment.js hbAt), the old blushMul no longer drawn
  const ch = SKIN.pigment.map.find((R) => R.name === 'cheeks'), h = [ch.c[0], ch.c[1], 0.06];
  const mul = (t) => { const U = pigmentUniform(t), a = albedoAt(U, h), b = albedoAt(U, h, { blush: 1 }); return b.map((v, i) => v / a[i]); };
  const light = mul('light'), dark = mul('dark');
  assert.ok(light[1] < 0.8 && light[1] < light[0], `light ${light}`);
  assert.ok(dark[1] > light[1] + 0.08, `dark ${dark}`);
  assert.ok(dark[0] < 0.99, `dark still some ${dark}`);
  { const U = pigmentUniform('light'); assert.deepEqual(albedoAt(U, h, { blush: 0 }), albedoAt(U, h)); }
  // the shader's blush is the vertex's pigment colour, uFE.x its blush state (the garment's fragment no longer blends one)
  assert.ok(!/\*bdk\*uFE\.x/.test(GARMENT_FRAG_FN));
  assert.ok(A6_VERT.includes('uFE.x'));
});

test('blushing reaches the ICT head: human.html\'s embarrassed (setFaceState) brings uFE.x up within seconds, the head\'s material sharing it', async () => {
  const { OperatorFigure, loadSailorAssets } = await import('../src/operator/rig.js');
  const doc = globalThis.document;
  const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
  globalThis.document ??= { createElement: () => ({ getContext: () => ctx }) };
  let S;
  try {
    S = await loadSailorAssets({ lod: 'low', sync: true });
  } finally {
    globalThis.document = doc;
  }
  faceView.on = false;
  const f = new OperatorFigure(S, { zones: false, loadout: 'unarmed' });
  f.setLooks({ skin: 'light', hair: 'short' });
  for (let i = 0; i < 3; i++) f.update(1 / 60);
  assert.ok(f.ictOn, 'the ICT head');
  f.setFaceState('embarrassed');
  for (let i = 0; i < 6 * 30; i++) f.update(1 / 30);
  const U = f.mat.userData.garment.uFE, I = f.ictMat.userData.U.uFE;
  assert.equal(I, U, 'one uniform');
  assert.ok(U.value[0] > 0.7, `the blush ${U.value[0]}`);
  f.dispose();
});
