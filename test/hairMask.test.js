// FEAT-417 (WP-HAIRZONE1, stage 1 of docs/plans/history/hair-growth-brushes.md): the hair growth zones' masks (sim/hairMask.js),
// kept in the groom (sim/groom.js normalizeGroom, resolveGroom's keys) and saved with the agent. Nothing painted: every
// formula's value exactly as before; a stroke, its mirror, shave, erase, undo; the encoding's round trip; the presets.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HairMask, HAIR_MASK, HAIR_PRESETS, HAIR_PRESET_KEYS, presetStrokes, zoneGrow, growFn, zoneMask, normalizeZones, zonesKey, paintZone, setZone, zoneFields, excludedAt, strokeDabs, strandsPerCm2, FALLOFFS } from '../src/sim/hairMask.js';
import { normalizeGroom, resolveGroom, groomKey, GROOM_FALLOFFS } from '../src/sim/groom.js';
import { normalizeAgent } from '../src/ai/agents.js';
import { scalpMask, ictBeardMask } from '../src/operator/hairStrands.js';
import { browMask } from '../src/operator/hairBuild.js';
import { bhDensityAt } from '../src/operator/bodyHairCards.js';

const HC = HAIR_MASK.frames.head.cell;
/** Points over the head (head-local m) and the body (bind pose). */
const headPts = () => {
  const P = [];
  for (let x = -0.09; x <= 0.09; x += 0.011) for (let y = -0.13; y <= 0.11; y += 0.013) for (let z = -0.1; z <= 0.12; z += 0.017) P.push([x, y, z]);
  return P;
};
const bodyPts = () => {
  const P = [];
  for (let x = -0.3; x <= 0.3; x += 0.037) for (let y = 0.1; y <= 1.5; y += 0.071) for (let z = -0.15; z <= 0.3; z += 0.05) P.push([x, y, z]);
  return P;
};

test('nothing painted: every formula exactly as now (scalp, beard, brows, body hair)', () => {
  const empty = new HairMask(HC, 'head');
  const zones = [undefined, null, { base: 'scalp' }, { base: 'beard', mask: '' }, { base: 'brows', mask: empty.encode() }];
  for (const z of zones) {
    assert.equal(growFn(z, scalpMask), scalpMask, 'the same function back');
    assert.equal(growFn(z, ictBeardMask), ictBeardMask);
  }
  for (const p of headPts()) {
    const s = scalpMask(p), b = ictBeardMask(p), w = browMask(p[0], p[1], p[2]);
    assert.equal(zoneGrow(null, p, s), s);
    assert.equal(zoneGrow(empty, p, s), s);
    assert.equal(zoneGrow(empty, p, b), b);
    assert.equal(zoneGrow(empty, p, w), w);
  }
  const BH = [1, 1, 1, 1], BH2 = [1, 1];
  const bind = new HairMask(HAIR_MASK.frames.bind.cell, 'bind');
  for (const p of bodyPts())
    for (const rg of [0, 1, 2]) {
      const d = bhDensityAt(p, rg, 0.5, 0, BH, BH2).d;
      assert.equal(zoneGrow(bind, p, d, 'bind'), d);
    }
  // (painted elsewhere: a point the paint does not reach keeps its formula's value exactly)
  const M = new HairMask(HC, 'head');
  M.stroke({ pts: [[0, -0.09, 0.088]], n: [0, -0.3, 1], r: 0.01, strength: 1 });
  for (const p of [[0, 0.1, 0.05], [0.06, 0.05, 0.04], [-0.05, -0.03, 0.07]]) assert.equal(zoneGrow(M, p, scalpMask(p)), scalpMask(p));
});

test('the groom\'s falloffs are the masks\' (one table)', () => {
  assert.equal(GROOM_FALLOFFS, FALLOFFS);
  assert.deepEqual(Object.keys(FALLOFFS), HAIR_MASK.brush.falloffs);
});

test('a stroke grows, mirrored by x; shave takes away; erase goes back; undo and redo by stroke; no build-up within a stroke', () => {
  const M = new HairMask(HC, 'head');
  const p = [0.03, -0.08, 0.09], n = [0.2, -0.3, 1];
  const c = M.stroke({ pts: [p], n, r: 0.01, strength: 1, falloff: 'constant' }, true);
  assert.ok(c > 20, `${c} cells`);
  assert.ok(M.sample(p) > 0.9, `${M.sample(p)}`);
  assert.ok(Math.abs(M.sample([-p[0], p[1], p[2]]) - M.sample(p)) < 1e-9, 'mirrored');
  assert.equal(M.sample([0.03, -0.08 + 0.02, 0.09]), 0, 'outside its radius');
  assert.ok(zoneGrow(M, p, 0) > 0.999, 'a zone of his own: grown');
  assert.equal(zoneGrow(M, p, 0.4), 1, 'over a default: clamped at 1');
  // (a long stroke at half strength: its dabs overlap, the middle stays at half)
  const L = new HairMask(HC, 'head');
  L.stroke({ pts: [[0, 0, 0.1], [0.03, 0, 0.1]], n: [0, 0, 1], r: 0.01, strength: 0.5, falloff: 'constant' });
  assert.ok(Math.abs(L.sample([0.015, 0, 0.1]) - 0.5) < 0.01, `${L.sample([0.015, 0, 0.1])}`);
  // (a second stroke adds)
  L.stroke({ pts: [[0.015, 0, 0.1]], n: [0, 0, 1], r: 0.005, strength: 0.5, falloff: 'constant' });
  assert.ok(L.sample([0.015, 0, 0.1]) > 0.95);
  // shave: under the default; erase: back to it
  const S = new HairMask(HC, 'head');
  S.stroke({ pts: [p], n, r: 0.01, strength: 1, op: 'shave', falloff: 'constant' });
  assert.ok(S.sample(p) < -0.9);
  assert.equal(zoneGrow(S, p, 0.8), 0, 'shaved bare');
  assert.equal(S.sample([-p[0], p[1], p[2]]), 0, 'not mirrored');
  S.stroke({ pts: [p], n, r: 0.012, strength: 1, op: 'erase', falloff: 'constant' });
  assert.equal(S.sample(p), 0);
  assert.equal(S.size, 0, 'cells back to nothing dropped');
  // undo, redo
  assert.ok(S.undo());
  assert.ok(S.sample(p) < -0.9);
  assert.ok(S.redo());
  assert.equal(S.sample(p), 0);
  assert.ok(S.undo() && S.undo());
  assert.equal(S.size, 0, 'both strokes undone');
  assert.equal(S.undo(), false);
  // a disc, not a ball: the cells far under the surface untouched
  assert.equal(M.sample([p[0], p[1], p[2] - 0.02]), 0);
  // a ball where no normal is given (the body)
  const B = new HairMask(HAIR_MASK.frames.bind.cell, 'bind');
  B.stroke({ pts: [[0.165, 1.32, 0]], r: 0.05, strength: 1, falloff: 'constant' });
  assert.ok(B.sample([0.165, 1.32, 0.03]) > 0.3 && B.sample([0.165, 1.35, 0]) > 0.3);
  // clear: one undo step
  assert.ok(B.clear() > 0);
  assert.equal(B.size, 0);
  assert.ok(B.undo() && B.size > 0);
});

test('a stroke\'s dabs: spaced along it, a tube a dab per segment, the head\'s default normal away from its middle', () => {
  const D = strokeDabs({ pts: [[0, 0, 0.1], [0.04, 0, 0.1]], r: 0.01 }, 'head');
  assert.ok(D.length >= 10);
  assert.ok(D[0].n[2] > 0.9, 'outward');
  assert.equal(strokeDabs({ pts: [[0, 0, 0]], r: 0.01 }, 'bind')[0].n, null);
  assert.equal(strokeDabs({ pts: [[0, 1, 0], [0, 0.5, 0], [0, 0.1, 0]], tube: [0.02, 0.06] }, 'bind').length, 2);
  // a tube: the limb's shell
  const T = new HairMask(HAIR_MASK.frames.bind.cell, 'bind');
  T.stroke({ pts: [[0.1, 0.95, 0], [0.115, 0.52, 0.045]], tube: [0.05, 0.1], strength: 1 });
  assert.ok(T.sample([0.1 + 0.075, 0.75, 0.02]) > 0.5, 'on the shell');
  assert.equal(T.sample([0.105, 0.75, 0.02]), 0, 'not inside the bone');
});

test('the excluded places only lose hair: the lips, the eyelids, the nostrils, the eyeballs', () => {
  for (const p of [[0, -0.056, 0.104], [0.033, 0.018, 0.09], [-0.033, 0.018, 0.09], [0.016, -0.03, 0.104]]) assert.ok(excludedAt(p), JSON.stringify(p));
  for (const p of [[0, -0.09, 0.088], [0.05, -0.03, 0.075], [0, 0.1, 0.05]]) assert.ok(!excludedAt(p), JSON.stringify(p));
  // (WP-BEARDGROOM, the user's answer 653: and the eyeballs)
  for (const p of [[0.031, 0.017, 0.082], [-0.031, 0.017, 0.082], [0.031, 0.017, 0.071]]) assert.ok(excludedAt(p), 'an eyeball ' + JSON.stringify(p));
  const M = new HairMask(HC, 'head');
  M.stroke({ pts: [[0, -0.056, 0.104]], n: [0, 0, 1], r: 0.02, strength: 1 });
  assert.equal(zoneGrow(M, [0, -0.056, 0.104], 0), 0, 'none grows on his lips');
  const S = new HairMask(HC, 'head');
  S.stroke({ pts: [[0, -0.056, 0.104]], n: [0, 0, 1], r: 0.02, strength: 1, op: 'shave' });
  assert.equal(zoneGrow(S, [0, -0.056, 0.104], 0.5), 0, 'shaving there still works');
  // (the body's frame has none)
  const B = new HairMask(HAIR_MASK.frames.bind.cell, 'bind');
  B.stroke({ pts: [[0, -0.056, 0.104]], r: 0.03, strength: 1 });
  assert.ok(zoneGrow(B, [0, -0.056, 0.104], 0, 'bind') > 0.5);
});

test('saved and loaded: the encoding\'s round trip (every cell, its value), empty as \'\', junk as nothing', () => {
  const M = new HairMask(HC, 'head');
  M.stroke({ pts: [[0, -0.07, 0.1], [0.03, -0.08, 0.09]], n: [0, -0.2, 1], r: 0.012, strength: 0.7 }, true);
  M.stroke({ pts: [[0.02, -0.06, 0.1]], n: [0, 0, 1], r: 0.006, strength: 1, op: 'shave', falloff: 'constant' });
  const s = M.encode();
  assert.match(s, /^[A-Za-z0-9+/]+=*$/);
  const D = HairMask.decode(s, HC, 'head');
  assert.equal(D.size, M.size);
  for (const [k, v] of M.cells) assert.equal(D.cells.get(k), v);
  assert.equal(D.encode(), s, 'stable');
  for (const p of headPts()) assert.equal(D.sample(p), M.sample(p));
  assert.equal(new HairMask().encode(), '');
  assert.equal(HairMask.decode('').size, 0);
  assert.equal(HairMask.decode('!!not base64!!').size, 0);
  assert.equal(HairMask.decode('AAAA').size, 0, 'another version: nothing');
  // (big and far: keys round negative cells, a constant run and a varied one)
  const B = new HairMask(HAIR_MASK.frames.bind.cell, 'bind');
  B.stroke({ pts: [[-0.2, 0.3, -0.1], [-0.25, 1.4, 0.2]], tube: [0.02, 0.07], strength: 1 });
  B.stroke({ pts: [[-0.2, 0.6, -0.1]], r: 0.06, strength: 0.6, op: 'shave' });
  const E = HairMask.decode(B.encode(), B.h, 'bind');
  assert.equal(E.size, B.size);
  for (const [k, v] of B.cells) assert.equal(E.cells.get(k), v);
});

test('the presets: each paints its zone; the one-sided have their R twin; a goatee on the chin, none on the cheeks; sizes small', () => {
  for (const k of Object.keys(HAIR_MASK.presets)) assert.ok(HAIR_PRESETS[k], k);
  for (const k of ['goatee', 'soulPatch', 'chinstrap', 'sideburns', 'muttonChops', 'horseshoe', 'pencilMoustache', 'recede', 'widowsPeak', 'undercut', 'unibrow', 'chest', 'belly', 'armpits', 'upperArms', 'forearms', 'thighs', 'shins', 'back', 'handsBack']) assert.ok(HAIR_PRESET_KEYS.includes(k), k);
  assert.ok(HAIR_PRESETS.armpitR && HAIR_PRESETS.armR && HAIR_PRESETS.legR && HAIR_PRESETS.browSlitR);
  for (const k of HAIR_PRESET_KEYS) {
    const P = presetStrokes(k);
    assert.ok(HAIR_MASK.bases[P.base], k);
    const r = paintZone(null, P.zone, P.strokes, { mirror: P.mirror, base: P.base, props: P.props });
    assert.ok(r.cells > 0, k);
    assert.ok(r.groom.zones[P.zone].mask.length < HAIR_MASK.maxMask, `${k} ${r.groom.zones[P.zone].mask.length}`);
  }
  const G = presetStrokes('goatee');
  const g = paintZone(null, 'goatee', G.strokes, { mirror: G.mirror, base: 'beard', props: G.props }).groom;
  const M = zoneMask(g.zones.goatee);
  assert.ok(M.sample([0, -0.09, 0.104]) > 0.5, 'the chin'); // (WP-HAIRZONE2A: the preset's chin points moved out onto the ICT head's skin)
  assert.ok(M.sample([0, -0.038, 0.107]) > 0.5, 'the moustache');
  assert.equal(M.sample([0.055, -0.03, 0.068]), 0, 'not the cheeks');
  assert.ok(g.zones.goatee.mask.length < 4000, `${g.zones.goatee.mask.length} chars`);
  // the R twin is the L one mirrored
  const L = zoneMask(paintZone(null, 'armpits', presetStrokes('armpitL').strokes, { mirror: false }).groom.zones.armpits, 'bind');
  const R = zoneMask(paintZone(null, 'armpits', presetStrokes('armpitR').strokes, { mirror: false }).groom.zones.armpits, 'bind');
  assert.ok(L.sample([0.165, 1.32, 0]) > 0.5 && L.sample([-0.165, 1.32, 0]) === 0);
  assert.ok(Math.abs(R.sample([-0.165, 1.32, 0]) - L.sample([0.165, 1.32, 0])) < 1e-9);
  // a preset shaves when told (or by its own op)
  assert.equal(presetStrokes('recede').strokes[0].op, 'shave');
  assert.equal(presetStrokes('cheeks', { op: 'shave' }).strokes[0].op, 'shave');
  assert.equal(presetStrokes('nope'), null);
});

test('groom.zones: cleaned, old saves unchanged, keys unchanged with none, the scalp\'s mask in the seed', () => {
  // old saves: exactly as before
  const old = { v: 1, regions: { beard: { len: 0.01, dens: 0.8 } }, cells: 'AAEC', h: 0.012 };
  const n0 = normalizeGroom(old, 'human');
  assert.ok(!('zones' in n0));
  assert.equal(normalizeGroom({ v: 1 }, 'human'), null);
  assert.equal(normalizeGroom({ v: 1, zones: {} }, 'human'), null);
  assert.equal(normalizeGroom({ v: 1, zones: { beard: {} } }, 'human'), null, 'a built-in zone with nothing dropped');
  const ctx = { hair: 'short', beard: 'full', hairColour: '#3a2a1a', age: 0.3 };
  assert.deepEqual(JSON.parse(groomKey('human', ctx, n0)).slice(0, 3), ['human', [ctx.hair, ctx.beard, ctx.hairColour, Math.round(ctx.age * 20)], n0.regions]);
  assert.equal(JSON.parse(groomKey('human', ctx, n0)).length, 4, 'no zones: the key as before');
  // cleaned
  const G = presetStrokes('goatee');
  const mask = paintZone(null, 'goatee', G.strokes, { mirror: true }).groom.zones.goatee.mask;
  const z = normalizeZones({
    goatee: { base: 'beard', label: '  Goatee  ', mask, len: 0.5, dens: 2, curl: -1, thick: 9, rootDark: 0.3, root: '2A1A10', tip: 'nope', flow: 'comb', turn: 0.5, junk: 1 },
    beard: { mask, len: 0.03 },
    chest: { len: 0.02, turn: 3, root: '#112233' },
    scalp: { mask: '!!' },
    '9bad': { base: 'beard', mask },
    odd: { base: 'nope', len: 0.01 },
  });
  assert.deepEqual(Object.keys(z).sort(), ['beard', 'chest', 'goatee', 'odd']);
  assert.deepEqual(z.goatee, { base: 'beard', label: 'Goatee', mask, len: HAIR_MASK.bases.beard.len[1], dens: 1, curl: 0, thick: HAIR_MASK.props.thick[1], rootDark: 0.3, root: '#2a1a10', flow: 'comb' });
  assert.deepEqual(z.beard, { base: 'beard', mask }, 'a built-in region zone: its mask alone');
  assert.deepEqual(z.chest, { base: 'body', len: 0.02, turn: 1, root: '#112233' });
  assert.equal(z.odd.base, 'beard');
  // in the groom and its keys
  const g = normalizeGroom({ ...old, zones: { goatee: { base: 'beard', mask } } }, 'human');
  assert.deepEqual(g.zones, { goatee: { base: 'beard', mask } });
  assert.notEqual(groomKey('human', ctx, g), groomKey('human', ctx, n0));
  assert.equal(JSON.parse(groomKey('human', ctx, g))[4], zonesKey(g.zones));
  const R0 = resolveGroom('human', ctx, n0), R1 = resolveGroom('human', ctx, g);
  assert.equal(R0.zones, null);
  assert.deepEqual(R1.zones, g.zones);
  assert.equal(R1.seedKey, R0.seedKey, 'a face zone: the scalp\'s guides as before');
  const sc = paintZone(g, 'scalp', presetStrokes('recede').strokes, { mirror: true }).groom;
  const R2 = resolveGroom('human', ctx, normalizeGroom(sc, 'human'));
  assert.notEqual(R2.seedKey, R0.seedKey, 'a painted hairline: the guides grow anew');
  assert.equal(R2.seedKey.startsWith(R0.seedKey), true);
  // (WP-FURBRUSH, the user's 657: a creature keeps its zones too, all of them its coat's, in its rest frame; a man's save and keys as before)
  assert.equal(normalizeGroom({ v: 1, zones: { goatee: { mask } } }, 'dog').zones.goatee.base, 'coat');
  // an object's groom: its zones in the object's frame, its cell kept
  const og = normalizeGroom({ v: 1, object: true, zones: { beard2: { base: 'beard', mask, h: 0.004 } } }, 'human');
  assert.equal(og.zones.beard2.h, 0.004);
});

test('saved with the agent: a goatee and a shaved chest survive normalizeAgent and a JSON round trip', () => {
  const G = presetStrokes('goatee');
  let g = paintZone({ v: 1 }, 'goatee', G.strokes, { mirror: true, base: 'beard', props: G.props, preset: 'goatee' }).groom;
  g = paintZone(g, 'chest', presetStrokes('chest', { op: 'shave' }).strokes, { mirror: true }).groom;
  g = setZone(g, 'goatee', { props: { len: 0.025, root: '#2a1a10', rootDark: 0.4 } });
  const A = normalizeAgent({ name: 'Zed', kind: 'human', looks: { hair: 'short', groom: g } });
  const back = normalizeAgent(JSON.parse(JSON.stringify(A)));
  const z = back.looks.groom.zones;
  assert.equal(z.goatee.preset, 'goatee');
  assert.equal(z.goatee.len, 0.025);
  assert.equal(z.goatee.root, '#2a1a10');
  assert.equal(z.goatee.mask, g.zones.goatee.mask);
  assert.ok(zoneMask(z.chest, 'bind').sample([0.04, 1.3, 0.095]) < -0.5, 'the chest shaved');
  assert.equal(zoneGrow(zoneMask(z.chest, 'bind'), [0.04, 1.3, 0.095], 0.7, 'bind'), 0);
});

test('the pure operations leave their groom untouched; setZone makes, sets, clears and removes', () => {
  const g0 = { v: 1, regions: { scalp: { len: 0.03 } } };
  const snap = JSON.stringify(g0);
  const r = paintZone(g0, 'sideburns', presetStrokes('sideburns').strokes, { mirror: true, base: 'beard' });
  assert.equal(JSON.stringify(g0), snap);
  const s1 = JSON.stringify(r.groom);
  const g2 = setZone(r.groom, 'sideburns', { props: { len: 0.01 }, label: 'Burns' });
  assert.equal(JSON.stringify(r.groom), s1);
  assert.equal(g2.zones.sideburns.len, 0.01);
  assert.equal(g2.zones.sideburns.label, 'Burns');
  const g3 = setZone(g2, 'sideburns', { clear: true, props: { len: null } });
  assert.ok(!g3.zones.sideburns.mask && !('len' in g3.zones.sideburns));
  const g4 = setZone(g3, 'sideburns', { remove: true });
  assert.ok(!g4.zones);
  const g5 = setZone({ v: 1 }, 'tuft', { base: 'scalp' });
  assert.equal(g5.zones.tuft.base, 'scalp');
  assert.throws(() => paintZone(g0, 'no good', []), /name/);
  assert.throws(() => setZone(g0, '', {}), /name/);
});

test('a zone\'s fields: the region\'s for the built-in ones, its base\'s defaults under its own; strands a cm²', () => {
  const regions = { beard: { len: 0.02, dens: 0.9, root: '#111111', tip: '#222222' } };
  assert.equal(zoneFields('beard', {}, regions).len, 0.02);
  const f = zoneFields('goatee', { base: 'beard', len: 0.03, thick: 1.5 }, regions);
  assert.equal(f.len, 0.03);
  assert.equal(f.thick, 1.5);
  assert.equal(f.root, '#111111', 'its base region\'s colour');
  assert.equal(f.rootDark, HAIR_MASK.bases.beard.props.rootDark);
  assert.equal(strandsPerCm2('scalp', 1), HAIR_MASK.bases.scalp.perCm2);
  assert.equal(strandsPerCm2('beard', 0.5), Math.round(HAIR_MASK.bases.beard.perCm2 * 0.5));
});
