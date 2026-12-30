import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseIctHead, setIctHead, ictShape, ictCoeffs, skinEndOf, headToFigure, jawLine } from '../src/operator/ictHead.js';
import { ictBeardArrays } from '../src/operator/hairStrands.js';
import { beardCardArrays, browCardArrays, mergeBeards, CARD_RULES } from '../src/operator/hairCards.js';
import { toHead, faceRegions, shellArrays } from '../src/operator/hairBuild.js';
import { paintedZones, rootShade, zoneRegion, ownZoneNames, HAIR_ZONE_RULES } from '../src/operator/hairZones.js';
import { ictShellDrop } from '../src/operator/hairGroom.js';
import { resolveGroom } from '../src/sim/groom.js';
import { paintZone, presetStrokes, zoneMask, zoneGrow, HAIR_PRESETS } from '../src/sim/hairMask.js';

// FEAT-418 (WP-HAIRZONE2A, stage 2a of docs/plans/history/hair-growth-brushes.md): the face's hair grown where its zone is painted.
// The beard's cards (beardCardArrays), the ICT head's beard shells (ictBeardArrays), the brows (browCardArrays) and the
// sculpted head's shells (faceRegions, shellArrays) read the groom's painted zones (operator/hairZones.js); nothing painted
// gives the very same arrays as before.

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

/** His looks and a groom with presets painted (name or name:shave). */
const LOOKS = (beard) => ({ hair: 'short', beard, hairColour: '#3b2a1a' });
function groomWith(beard, presets = [], props = {}) {
  let g = { v: 1 };
  for (const it of presets) {
    const [name, op] = it.split(':');
    const S = presetStrokes(name, { op: op ?? null });
    g = paintZone(g, S.zone, S.strokes, { mirror: S.mirror, base: S.base, props: { ...(S.props ?? {}), ...(props[S.zone] ?? {}) } }).groom;
  }
  return resolveGroom('human', LOOKS(beard), g);
}
const beardOf = (G, seed) => beardCardArrays(H, P, N, I, se, G, { jawLine, ...(seed ? { seed } : {}) });
const headOf = (p) => toHead(p[0], p[1], p[2]);
/** Each card's root (its first segment's middle), head-local. */
const roots = (B) => {
  const per = B.userData.perV, pos = B.attrs.position[0], out = [];
  for (let c = 0; c < B.userData.cards; c++) {
    const v = c * per;
    out.push(headOf([0, 1, 2].map((k) => (pos[v * 3 + k] + pos[(v + 1) * 3 + k]) / 2)));
  }
  return out;
};
const bytes = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength);
/** Two results' typed arrays all the same, byte for byte (attrs, index and the rest). */
function sameArrays(A, B, what) {
  assert.ok(A && B, `${what}: both built`);
  const flat = (R) => {
    const o = {};
    for (const [k, v] of Object.entries(R)) {
      if (k === 'attrs') for (const [a, [arr]] of Object.entries(v)) o['attrs.' + a] = arr;
      else if (ArrayBuffer.isView(v)) o[k] = v;
    }
    return o;
  };
  const a = flat(A), b = flat(B);
  assert.deepEqual(Object.keys(a).sort(), Object.keys(b).sort(), `${what}: the same arrays`);
  for (const k of Object.keys(a)) assert.equal(Buffer.compare(bytes(a[k]), bytes(b[k])), 0, `${what}: ${k} byte for byte`);
  assert.deepEqual(A.userData, B.userData, `${what}: userData`);
}

test('nothing painted: the beard\'s cards, its shells, the brows and the sculpted head\'s regions byte for byte as before', () => {
  const G0 = resolveGroom('human', LOOKS('full'), null);
  // (a zone with fields but no mask, and a built-in zone with nothing painted: no paint, so nothing grows from them)
  const G1 = resolveGroom('human', LOOKS('full'), { v: 1, zones: { goatee: { base: 'beard', len: 0.03, thick: 2, rootDark: 0.6 }, beard: { mask: '' } } });
  assert.equal(paintedZones(G0, 'beard'), null);
  assert.equal(paintedZones(G1, 'beard'), null, 'a zone without a mask paints nothing');
  sameArrays(beardOf(G0), beardOf(G1), 'beard cards');
  sameArrays(ictBeardArrays(H, P, N, I, n, se, G0, { jawLine }), ictBeardArrays(H, P, N, I, n, se, G1, { jawLine }), 'ICT beard shells');
  sameArrays(browCardArrays(H, P, N, I, se, G0, 70, { seed: 5 }), browCardArrays(H, P, N, I, se, G1, 70, { seed: 5 }), 'brow cards');
  // the sculpted head's regions: the same with and without the groom passed
  const geo = { attributes: { position: { array: P, itemSize: 3 }, normal: { array: N, itemSize: 3 }, aId: { array: new Float32Array(n).fill(1), itemSize: 1 } }, index: { array: I } };
  const r0 = faceRegions(geo, null), r1 = faceRegions(geo, null, G1);
  for (let i = 0; i < se; i += 7) assert.deepEqual(r1(i, headOf([P[i * 3], P[i * 3 + 1], P[i * 3 + 2]])), r0(i, headOf([P[i * 3], P[i * 3 + 1], P[i * 3 + 2]])));
  sameArrays(shellArrays(geo, G0, faceRegions(geo, null), 'short'), shellArrays(geo, G1, faceRegions(geo, null, G1), 'short'), 'sculpted shells');
  assert.deepEqual(ictShellDrop(G1), ictShellDrop(G0));
});

test('a goatee on a clean face: its cards rooted inside its mask, none on the cheeks, fewer than a full beard\'s; one draw', () => {
  const G = groomWith('clean', ['goatee']);
  const Z = paintedZones(G, 'beard');
  assert.ok(Z && Z.own.length === 1 && Z.own[0].name === 'goatee' && !Z.builtIn, 'the goatee is a zone of its own');
  const B = beardOf(G);
  assert.ok(B && B.userData.cards > 0, 'a goatee on a clean face grows cards');
  const M = zoneMask(G.zones.goatee);
  const R = roots(B);
  let inside = 0, cheeks = 0;
  for (const h of R) {
    if (zoneGrow(M, h, 0) > 0) inside++;
    if (Math.abs(h[0]) > 0.045 && h[1] > -0.06) cheeks++;
  }
  // (a root on a triangle astride the lips' clearance may sample none: most, not all)
  assert.ok(inside >= R.length * 0.9, `${inside} of ${R.length} roots inside the goatee's mask`);
  assert.equal(cheeks, 0, 'none on the cheeks');
  const full = beardOf(resolveGroom('human', LOOKS('full'), null));
  assert.ok(B.userData.counts[4].cards < full.userData.counts[4].cards * 0.6, `levels by area: ${B.userData.counts[4].cards} cards against the full beard's ${full.userData.counts[4].cards}`);
  // its shells on the ICT head too, only inside the mask
  const S = ictBeardArrays(H, P, N, I, n, se, G, { jawLine });
  assert.ok(S, 'its shells');
  for (let i = 0; i < se; i++) if (S.weight[i] > 0) assert.ok(zoneGrow(M, [H[i * 3], H[i * 3 + 1], H[i * 3 + 2]], 0) > 0, 'a shell vertex outside the mask');
  // the ICT head's shells and cards grow it: the sculpted head's dropped there
  assert.deepEqual(ictShellDrop(G), ['beard', 'goatee', 'brows']);
  assert.deepEqual(ownZoneNames(G, 'beard'), ['goatee']);
});

test('a full beard with a goatee and sideburns: one geometry, a prefix a level, the counts summed', () => {
  const G = groomWith('full', ['goatee', 'sideburns']);
  const B = beardOf(G), U = B.userData;
  assert.equal(U.zones, 3, 'the beard, the goatee and the sideburns');
  assert.equal(B.index.length, U.cards * U.perCard);
  assert.equal(B.sgn.length, U.cards);
  assert.equal(B.attrs.position[0].length, U.cards * U.perV * 3);
  const lv = Object.keys(CARD_RULES.beard.levels).map(Number).sort((a, b) => a - b);
  for (let i = 1; i < lv.length; i++) assert.ok(U.byLevel[lv[i]] >= U.byLevel[lv[i - 1]]);
  assert.equal(U.byLevel[lv.at(-1)], B.index.length);
  for (const l of lv) assert.equal(U.byLevel[l], (U.counts[l].cards + U.counts[l].strands) * U.perCard, `level ${l}: its counts' cards`);
  for (let j = 0; j < B.index.length; j++) assert.ok(B.index[j] < U.cards * U.perV);
  // the beard's own cards first at each level: the full beard alone's level 1 is the merged one's first cards
  const alone = beardOf(resolveGroom('human', LOOKS('full'), null));
  const k = alone.userData.byLevel[lv[0]] / alone.userData.perCard;
  assert.equal(Buffer.compare(bytes(alone.attrs.position[0].subarray(0, k * U.perV * 3)), bytes(B.attrs.position[0].subarray(0, k * U.perV * 3))), 0, 'the beard\'s own cards untouched by the zones added');
  assert.equal(mergeBeards([alone]), alone, 'one system: itself');
  // the sideburns rooted at the sides, in front of the ears
  const SB = beardOf(groomWith('clean', ['sideburns']));
  assert.ok(SB, 'sideburns on a clean face grow cards');
  for (const h of roots(SB)) assert.ok(Math.abs(h[0]) > 0.05 && h[1] > -0.03, `a sideburn root at ${h.map((x) => x.toFixed(3))}`);
});

test('shaved cheeks: the beard\'s own zone painted bare there', () => {
  const S = presetStrokes('cheeks', { op: 'shave' });
  const near = (h) => S.strokes[0].pts.some((p) => Math.hypot(Math.abs(h[0]) - p[0], h[1] - p[1], h[2] - p[2]) < S.strokes[0].r * 0.4);
  const count = (B) => roots(B).filter(near).length;
  const full = beardOf(resolveGroom('human', LOOKS('full'), null));
  const G = groomWith('full', ['cheeks:shave']);
  assert.ok(paintedZones(G, 'beard').builtIn, 'the beard\'s own zone painted');
  const shaved = beardOf(G);
  assert.ok(count(full) > 10, `the full beard has cards on the cheeks: ${count(full)}`);
  // (the preset's smooth falloff: bare along its line, thinning out towards its radius)
  assert.ok(count(shaved) < count(full) * 0.35, `shaved: ${count(shaved)} against ${count(full)}`);
  assert.ok(shaved.userData.counts[4].cards < full.userData.counts[4].cards, 'fewer cards: less beard');
  const sh = ictBeardArrays(H, P, N, I, n, se, G, { jawLine }), fu = ictBeardArrays(H, P, N, I, n, se, resolveGroom('human', LOOKS('full'), null), { jawLine });
  // (the shells thin by their weight, the grow: a vertex kept with a little weight is near bare)
  let a = 0, b = 0;
  for (let i = 0; i < se; i++) if (near([H[i * 3], H[i * 3 + 1], H[i * 3 + 2]])) (a += sh?.weight[i] ?? 0), (b += fu.weight[i]);
  assert.ok(b > 0 && a < b * 0.5, `its shells shaved too: ${a.toFixed(2)} against ${b.toFixed(2)}`);
});

test('a zone\'s own thickness and root darkening on its cards (the same roots: width × thick, the root darker)', () => {
  const thin = beardOf(groomWith('clean', ['goatee'])), thick = beardOf(groomWith('clean', ['goatee'], { goatee: { thick: 2, rootDark: 0.6 } }));
  assert.equal(thin.userData.cards, thick.userData.cards);
  const sd = (B, v) => Math.hypot(...B.attrs.aSide[0].subarray(v * 3, v * 3 + 3));
  let ratio = 0, darker = 0;
  for (let c = 0; c < thin.userData.cards; c++) {
    const v = c * thin.userData.perV;
    ratio += sd(thick, v) / Math.max(1e-9, sd(thin, v));
    darker += thick.attrs.aRoot[0][v * 3] <= thin.attrs.aRoot[0][v * 3] ? 1 : 0;
  }
  assert.ok(Math.abs(ratio / thin.userData.cards - 2) < 1e-3, `width × ${(ratio / thin.userData.cards).toFixed(3)}`);
  assert.equal(darker, thin.userData.cards, 'every root at most as light');
  const c0 = [0.4, 0.3, 0.2];
  assert.equal(rootShade(c0, null), c0, 'no rootDark: the colour itself');
  assert.ok(rootShade(c0, 0.6)[0] < c0[0] && rootShade(c0, CARD_RULES.shade.rootDark)[0] === c0[0]);
  assert.ok(HAIR_ZONE_RULES.rootGamma > 1);
});

test('the brows: joined by the unibrow preset, a slit shaved in one', () => {
  const G0 = resolveGroom('human', LOOKS('clean'), null);
  const mid = (B) => {
    let k = 0;
    const per = (CARD_RULES.brows.segs + 1) * 2, pos = B.attrs.position[0];
    for (let c = 0; c < B.attrs.position[0].length / 3 / per; c++) {
      const h = headOf([pos[c * per * 3], pos[c * per * 3 + 1], pos[c * per * 3 + 2]]);
      if (Math.abs(h[0]) < 0.008) k++;
    }
    return k;
  };
  const B0 = browCardArrays(H, P, N, I, se, G0, 70, { seed: 5 }), B1 = browCardArrays(H, P, N, I, se, groomWith('clean', ['unibrow']), 70, { seed: 5 });
  assert.equal(mid(B0), 0, 'his brows apart');
  assert.ok(mid(B1) > 0, `joined: ${mid(B1)} hairs between them`);
  assert.equal(B1.userData.cards, B0.userData.cards, 'the count a side as the level\'s');
  assert.ok(HAIR_PRESETS.browSlitR, 'the slit\'s R twin');
  const G = groomWith('clean', ['browSlitL']);
  assert.ok(paintedZones(G, 'brows')?.builtIn, 'the brows\' own zone painted');
});

test('the sculpted head\'s shells: a goatee its own region there, its fields', () => {
  const G = groomWith('clean', ['goatee']);
  const geo = { attributes: { position: { array: P, itemSize: 3 }, normal: { array: N, itemSize: 3 }, aId: { array: new Float32Array(n).fill(1), itemSize: 1 } }, index: { array: I } };
  const reg = faceRegions(geo, null, G);
  let got = 0;
  let beard = 0;
  for (let i = 0; i < se; i++) {
    const r = reg(i, headOf([P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]));
    if (r?.[0] === 'goatee') got++;
    if (r?.[0] === 'beard') beard++;
  }
  assert.equal(beard, 0, 'a clean face\'s beard not in the running: the goatee\'s there');
  assert.ok(got > 0, 'goatee vertices');
  assert.ok(zoneRegion(G, 'goatee')?.R.len > 0, 'its fields');
  const S = shellArrays(geo, G, reg, 'short');
  assert.ok(S && S.userData.verts > 0, 'its shells');
});
