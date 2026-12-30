import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { faceView } from '../src/operator/faceAnim.js';
import { parseIctHead, setIctHead, ictShape, ictCoeffs, radialMap, LASH, SKULL } from '../src/operator/ictHead.js';
import { SC } from '../src/operator/sculpt.js';
import HAIR_CARDS from '../src/files/rules/hairCards.json' with { type: 'json' };
import { browShare } from '../src/operator/browPaint.js';
const BROWS_ULTRA = HAIR_CARDS.levels[4].brows;

// FEAT-254 (WP-HEADP): the ICT head's lashes (cards on its lash strips, moving with the lids) and the hair, brows and
// beard grown on the sculpted head moved onto its skull.

const DIR = new URL('../public/library/objects/anatomy/heads/ict-face/', import.meta.url);
const META = JSON.parse(readFileSync(new URL('head.json', DIR), 'utf8'));
const BIN = readFileSync(new URL('head.bin', DIR));
const buf = BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength);
const D = setIctHead(parseIctHead(META, buf));

test('the lashes: cards on each lid\'s strip, the upper longer and curling up, the lower down; a blink takes them with the lid', () => {
  const bare = parseIctHead(META, buf, { lashes: false });
  assert.equal(bare.n, META.n);
  const part = D.parts.find((p) => p.name === 'lashCards');
  const per = (LASH.segs + 1) * 2;
  assert.equal(part.c, 2 * (LASH.upper + LASH.lower) * per, `${part.c} vertices`);
  assert.equal(part.id, 19);
  const H = ictShape(D, ictCoeffs(D));
  let up = 0, down = 0, ahead = 0;
  for (let c = 0; c < part.c / per; c++) {
    const r = part.s + c * per, t = r + per - 2;
    const rootY = (H[r * 3 + 1] + H[r * 3 + 4]) / 2, tipY = (H[t * 3 + 1] + H[t * 3 + 4]) / 2;
    if (tipY > rootY) up++;
    else down++;
    if (H[t * 3 + 2] > H[r * 3 + 2]) ahead++;
    const len = Math.hypot(H[t * 3] - H[r * 3], tipY - rootY, H[t * 3 + 2] - H[r * 3 + 2]);
    assert.ok(len > 0.002 && len < 0.017, `a lash ${len.toFixed(4)} m`);
  }
  assert.equal(up, 2 * LASH.upper, 'the upper lashes curl up');
  assert.equal(down, 2 * LASH.lower, 'the lower down');
  assert.equal(ahead, part.c / per, 'all of them ahead of the lid');
  // a blink: the left upper lashes' roots go down with the lid
  const blink = D.exprs[D.byName.eyeBlink_L];
  const moved = [...blink.idx].filter((v) => v >= part.s).length;
  assert.ok(moved >= LASH.upper * per * 0.8, `${moved} lash vertices in the blink`);
  let dy = 0;
  blink.idx.forEach((v, j) => v >= part.s && v < part.s + LASH.upper * per && (dy += blink.d[j * 3 + 1]));
  assert.ok(dy < 0, 'down');
});

/** (WP-NOSCULPTHEAD) off the ICT head's own and near copies: his far rung (his low meshes' rung; the old sculpted head is gone). */
async function farRung(f) {
  const { loadIctFar } = await import('../src/operator/ictFar.js');
  await loadIctFar();
  f.detail = false;
}
async function sailor() {
  const { loadSailorAssets } = await import('../src/operator/rig.js');
  const doc = globalThis.document;
  const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
  globalThis.document ??= { createElement: () => ({ getContext: () => ctx }) };
  try {
    return await loadSailorAssets({ lod: 'low', sync: true });
  } finally {
    globalThis.document = doc;
  }
}

test('his hair, brows and beard on the ICT skull: grown on the sculpted scaffold, moved onto the one he wears; as grown past the near rung', async () => {
  const { OperatorFigure } = await import('../src/operator/rig.js');
  const S = await sailor();
  faceView.on = false;
  const f = new OperatorFigure(S, { zones: false, loadout: 'unarmed' });
  f.setLooks({ skin: 'tan', hair: 'short', beard: 'full' });
  f.hair.force = 0.5;
  for (let i = 0; i < 3; i++) f.update(1 / 60);
  assert.ok(f.ictOn, 'the ICT head');
  const shells = f.hair.shells[0];
  assert.ok(shells, 'his shells');
  // (fitted from his shells as grown, less the beard: the ICT head grows its own, FEAT-289)
  const src = shells.geometry.userData.fittedFrom;
  assert.ok(src && src !== shells.userData.src && src.userData.verts < shells.userData.src.userData.verts, 'fitted to it, the beard left out');
  assert.ok(f.hair.beardIct?.geometry.getAttribute('position') === f.ictMesh.geometry.getAttribute('position'), 'the beard on the ICT head\'s own vertices');
  const P0 = src.getAttribute('position').array, P1 = shells.geometry.getAttribute('position').array;
  let moved = 0, max = 0;
  for (let i = 0; i < P0.length; i += 3) {
    const d = Math.hypot(P1[i] - P0[i], P1[i + 1] - P0[i + 1], P1[i + 2] - P0[i + 2]);
    if (d > 5e-4) moved++;
    max = Math.max(max, d);
  }
  assert.ok(moved > P0.length / 3 / 4 && max <= SKULL.max + 1e-6, `${moved} of ${P0.length / 3} moved, at most ${max.toFixed(4)} m`);
  // the roots on the skin of the ICT skull: within a few millimetres of its radius where they grow
  const C = SC.P.H.o, R = f.ictHead.rest;
  const skin = new Set(['face', 'headNeck']), parts = D.parts.filter((p) => skin.has(p.name));
  const ict = radialMap(R.P0, (i) => parts.some((p) => i >= p.s && i < p.s + p.c), C);
  const errs = (P) => {
    const out = [];
    const nA = SKULL.nA, nE = SKULL.nE;
    for (let i = 0; i < P.length; i += 3) {
      const x = P[i] - C[0], y = P[i + 1] - C[1], z = P[i + 2] - C[2], r = Math.hypot(x, y, z);
      if (y < 0.03) continue; // (the scalp's top: no ears nor nose in its directions)
      const a = Math.floor(((Math.atan2(x, z) / (2 * Math.PI) + 1) % 1) * nA) % nA, e = Math.min(nE - 1, Math.floor((Math.asin(y / r) / Math.PI + 0.5) * nE));
      const b = ict[e * nA + a];
      if (b > 0) out.push(Math.abs(r - b));
    }
    out.sort((p, q) => p - q);
    return out[Math.floor(out.length / 2)];
  };
  const before = errs(P0), after = errs(P1);
  assert.ok(after < before || after < 0.003, `the scalp's roots ${(before * 1000).toFixed(1)} → ${(after * 1000).toFixed(1)} mm from the ICT skull`);
  assert.ok(after < 0.004, `${(after * 1000).toFixed(1)} mm`);
  // past the near rung (WP-NOSCULPTHEAD: the ICT head's far rung): the hair as grown, painted there
  await farRung(f);
  f.update(1 / 60);
  assert.ok(f.ictOn && f.ictMesh.geometry.userData.ictFar, 'the far rung');
  assert.equal(f.hair.shells[0].geometry, f.hair.shells[0].userData.src);
  assert.ok(!f.hair.shells[0].visible, 'painted past the near rung');
  f.dispose();
});

test('long hair on the ICT head (FEAT-289): fine cards grown on its own scalp (not the sculpted head\'s moved), the strands drawn a few to a card; as grown past the near rung', async () => {
  const { OperatorFigure } = await import('../src/operator/rig.js');
  const { LIVE, QUALITY_PRESETS } = await import('../src/render/quality.js');
  const was = { hair: LIVE.hair, hairNear: LIVE.hairNear, figureLadder: LIVE.figureLadder };
  Object.assign(LIVE, { hair: QUALITY_PRESETS.ultra.hair, hairNear: QUALITY_PRESETS.ultra.hairNear, figureLadder: QUALITY_PRESETS.ultra.figureLadder });
  try {
    const S = await sailor();
    faceView.on = false;
    const f = new OperatorFigure(S, { zones: false, loadout: 'unarmed' });
    f.setLooks({ skin: 'tan', hair: 'longWoman', hairColour: '#6a4a2a' });
    f.hair.force = 0.5;
    for (let i = 0; i < 3; i++) f.update(1 / 60);
    assert.ok(f.ictOn, 'the ICT head');
    const c = f.hair.cards;
    assert.ok(c?.visible, 'the cards drawn');
    assert.equal(c.geometry.userData.style, 'longWoman');
    assert.notEqual(c.geometry, c.userData.src, 'grown on the ICT head');
    assert.ok(c.geometry === f.ictHead.rest.hairStrands.values().next().value, 'kept with its rest head');
    assert.equal(f.hair.cardMat.userData.hair.uStrands.value, 4, 'four strands a card');
    assert.ok(f.hair.cardMat.alphaToCoverage, 'their edges by coverage');
    // (FEAT-342, AAA A7: on ultra those fine cards are a share over the cards from the guides, grown on the ICT scalp too)
    const k = f.hair.clump, St = f.hair.stats();
    assert.ok(k?.visible && St.level === 4, 'the cards from the guides drawn, level 4');
    const onIct = k.geometry;
    assert.ok(onIct === f.ictHead.rest.hairClump.values().next().value, 'grown on the ICT head, kept with its rest head');
    assert.equal(k.geometry.drawRange.count, k.geometry.userData.byLevel[4], 'every card a guide');
    assert.ok(St.cap && St.clump === k.geometry.userData.cards + k.geometry.userData.fly.reduce((x, y) => x + y, 0), 'the scalp\'s cap under them, the flyaways over');
    assert.ok(c.geometry.drawRange.count < c.geometry.index.count * 0.5, 'a share of the fine strands');
    // (WP-BROWHAIRS: as many as his brows' thinning by his age keeps, browShare: the default figure's body has an age past 45)
    console.log(`# the brow cards: ${St.brows} (his groom's age ${f.hair.G.age}, share ${browShare(f.hair.G).toFixed(3)})`);
    assert.ok(f.hair.browCards?.mesh.visible && St.brows === Math.round(BROWS_ULTRA * browShare(f.hair.G)) * 2 && St.brows > BROWS_ULTRA, `the brow cards (${St.brows})`);
    await farRung(f);
    f.update(1 / 60);
    assert.equal(f.hair.cards.geometry, f.hair.cards.userData.src);
    assert.ok(f.hair.clump.geometry !== onIct && f.hair.clump.geometry.userData.guides > 0, 'the cards as grown past the near rung');
    assert.ok(!f.hair.browCards?.mesh.visible, 'no brow cards off the ICT head');
    f.dispose();
  } finally {
    Object.assign(LIVE, was);
  }
});

test('a beard on the ICT head (FEAT-357): cards and strands at the tier\'s level over its shells, following the head as drawn; none off it', async () => {
  const { OperatorFigure } = await import('../src/operator/rig.js');
  const { LIVE, QUALITY_PRESETS } = await import('../src/render/quality.js');
  const { CARD_RULES } = await import('../src/operator/hairCards.js');
  const was = { hair: LIVE.hair, hairNear: LIVE.hairNear, figureLadder: LIVE.figureLadder };
  const tier = (t) => Object.assign(LIVE, { hair: QUALITY_PRESETS[t].hair, hairNear: QUALITY_PRESETS[t].hairNear, figureLadder: QUALITY_PRESETS[t].figureLadder });
  tier('ultra');
  try {
    const S = await sailor();
    faceView.on = false;
    const f = new OperatorFigure(S, { zones: false, loadout: 'unarmed' });
    f.setLooks({ skin: 'tan', hair: 'short', beard: 'full', hairColour: '#3b2a1a' });
    f.hair.force = 0.5;
    for (let i = 0; i < 3; i++) f.update(1 / 60);
    assert.ok(f.ictOn, 'the ICT head');
    const C = f.hair.beardCards, BL = CARD_RULES.beard.levels;
    assert.ok(C?.mesh?.visible, 'the beard\'s cards drawn');
    assert.equal(f.hair.stats().beard, BL[4].cards + BL[4].strands, 'ultra: its cards and strands');
    assert.ok(f.hair.beardIct?.visible, 'its shells under them (density)');
    assert.equal(C.mesh.material, f.hair.clumpMat, 'the head hair\'s card material');
    // the head as drawn moves (the jaw, the lips): the cards follow it
    const P = C.drawn.getAttribute('position'), B = C.B, c = 5, a = B.tri[c * 3];
    const before = C.mesh.geometry.getAttribute('position').array.slice(c * B.userData.perV * 3, c * B.userData.perV * 3 + 3);
    // (the root's height on its triangle of the skin as drawn: WP-FIX12, the skin as cloth, FEAT-377 WP-HEADCLOTH2, moves the
    // drawn skin too, pulling the push back a little in the frame; the root follows the skin as drawn, wherever that is)
    const tv = [B.tri[c * 3], B.tri[c * 3 + 1], B.tri[c * 3 + 2]], skinY = () => tv.reduce((s, v, k) => s + B.bary[c * 3 + k] * P.array[v * 3 + 1], 0);
    const skin0 = skinY();
    for (const v of tv) P.array[v * 3 + 1] -= 0.01;
    P.needsUpdate = true;
    f.update(1 / 60);
    const after = C.mesh.geometry.getAttribute('position').array.slice(c * B.userData.perV * 3, c * B.userData.perV * 3 + 3);
    const dSkin = skinY() - skin0;
    assert.ok(dSkin < -0.008, `the skin pushed down (${dSkin.toFixed(4)})`);
    assert.ok(Math.abs(after[1] - before[1] - dSkin) < 1e-4, `its root went down with the skin (${(after[1] - before[1]).toFixed(4)}, the skin ${dSkin.toFixed(4)})`);
    assert.ok(a < P.count);
    tier('medium');
    f.hair.lodNow = null;
    f.update(1 / 60);
    assert.equal(f.hair.stats().beard, BL[2].cards, 'medium: fewer cards, no strands');
    tier('ultra');
    await farRung(f);
    f.update(1 / 60);
    assert.ok(!f.hair.beardCards?.mesh?.visible, 'no beard cards off the ICT head');
    f.dispose();
  } finally {
    Object.assign(LIVE, was);
  }
});
