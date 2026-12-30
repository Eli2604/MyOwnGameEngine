// WP-FURBRUSH (round 325, FEAT-377 and FEAT-419): one brush set for people and animals (the user's 657, "make uniform"): a
// creature's coat zones (the built-in coat shaved or grown back, zones of its own) in the same 🌱 block, the same history and
// clippings; the built-in scalp, brows and beard with their own thickness and root darkness (693, 698); an object's "head" tag
// made skin by region (649); an object's brush grows on the piece under it alone (700).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { installFakeDom } from './fakeDom.js';
import { HAIR_MASK, normalizeZones, paintZone, zoneFields, ZONE_BASES, CREATURE_ZONE_BASES, builtInOf } from '../src/sim/hairMask.js';
import { normalizeGroom } from '../src/sim/groom.js';
import { coatZones, coatAt, coatField, coatKey } from '../src/sim/coatZones.js';
import { ownGroomKey } from '../src/sim/kindGroom.js';
import { paintedZones } from '../src/operator/hairZones.js';
import { hintForName, normalizePiece, skinRegionOf, PIECE_TAGS, SKIN_REGIONS } from '../src/objects/pieces.js';
import { headKindOfPiece } from '../src/objects/headFace.js';
import { paintObjectDabs, normalizeObjectGroom } from '../src/objects/hairGroom.js';
import { HairClippings } from '../src/operator/hairClippings.js';

const doc = installFakeDom();
const mk = doc.createElement.bind(doc);
const ctx2d = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
doc.createElement = (t) => Object.assign(mk(t), t === 'canvas' ? { getContext: () => ctx2d } : {});
globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
globalThis.cancelAnimationFrame ??= (i) => clearTimeout(i);

/** A stroke in a creature's rest frame (frames.coat): a line of points, its radius the coat brush's. */
const coatStroke = (pts, op = 'shave', strength = 1) => ({ pts, n: pts.length, r: HAIR_MASK.brush.radius.coat, strength, falloff: 'smooth', op, depth: HAIR_MASK.brush.presetDepth.coat });
const SIDE = [[0.08, 0.3, 0.1], [0.08, 0.3, 0.14], [0.08, 0.3, 0.18]];

test('the rules: a coat frame, a coat base for creatures only, the built-ins’ look keys', () => {
  assert.ok(HAIR_MASK.frames.coat?.cell > 0);
  assert.ok(HAIR_MASK.bases.coat?.creature);
  assert.ok(!ZONE_BASES.includes('coat'), 'a man has no coat base');
  assert.deepEqual(CREATURE_ZONE_BASES, ['coat']);
  assert.equal(builtInOf('coat', true), 'coat');
  assert.equal(builtInOf('coat'), undefined);
  assert.deepEqual(HAIR_MASK.builtInLook, ['thick', 'rootDark']);
});

test('a creature’s zones: the built-in coat and its own, all of base coat, kept by normalizeGroom for a dog', () => {
  const a = paintZone(null, 'coat', [coatStroke(SIDE)], { creature: true }).groom;
  const b = paintZone(a, 'ruff', [coatStroke(SIDE, 'grow')], { creature: true, props: { len: 0.12 } }).groom;
  assert.equal(b.zones.coat.base, 'coat');
  assert.equal(b.zones.ruff.base, 'coat');
  const Z = normalizeZones({ ...b.zones, odd: { base: 'beard', mask: b.zones.ruff.mask } }, { creature: true });
  assert.equal(Z.odd.base, 'coat', 'a creature’s own zone is its coat’s');
  const g = normalizeGroom(b, 'dog');
  assert.ok(g.zones?.coat?.mask && g.zones?.ruff?.mask, 'kept for a dog');
  // (a man’s groom does not take a coat base)
  const m = normalizeGroom({ v: 1, zones: { x: { base: 'coat', mask: b.zones.ruff.mask } } }, 'human');
  assert.notEqual(m?.zones?.x?.base, 'coat');
});

test('coatZones: the shaved coat shorter and thinner where shaved, as it was elsewhere; its own zone wins where painted', () => {
  const sh = normalizeZones(paintZone(null, 'coat', [coatStroke(SIDE)], { creature: true }).groom.zones, { creature: true });
  const Z = coatZones(sh);
  assert.ok(Z?.M, 'the coat’s mask');
  assert.equal(coatZones(sh), Z, 'cached by its zones');
  assert.ok(coatAt(Z, [0.08, 0.3, 0.14]).g < 0.5, 'shaved where brushed');
  assert.ok(coatAt(Z, [-0.08, 0.3, 0.14]).g < 0.5, 'and mirrored');
  assert.equal(coatAt(Z, [0, 0.6, -0.3]).g, 1, 'the rest as its kind has it');
  const f = { len: 0.03, dens: 1, clump: 0.2, curl: 0, lie: 0.6 };
  assert.equal(coatField(Z, [0.08, 0.3, 0.14], f), 'coat');
  assert.ok(f.len < 0.02 && f.dens < 1, JSON.stringify(f));
  const f2 = { len: 0.03, dens: 1 };
  assert.equal(coatField(Z, [0, 0.6, -0.3], f2), null);
  assert.equal(f2.len, 0.03);
  // a zone of its own: its length and colour where it grows
  const own = normalizeZones(paintZone(null, 'ruff', [coatStroke(SIDE, 'grow')], { creature: true, props: { len: 0.12, root: '#aa5500' } }).groom.zones, { creature: true });
  const f3 = { len: 0.03, dens: 1 };
  assert.equal(coatField(coatZones(own), [0.08, 0.3, 0.14], f3), 'own');
  assert.equal(f3.len, 0.12);
  assert.ok(f3.root && f3.paint === 1);
  assert.equal(coatZones(null), null);
  assert.equal(coatKey(null), '');
  assert.notEqual(coatKey(own), '');
});

test('a beast’s own groom key changes with its zones (its hide drawn again)', () => {
  const zones = normalizeZones(paintZone(null, 'coat', [coatStroke(SIDE)], { creature: true }).groom.zones, { creature: true });
  assert.notEqual(ownGroomKey({ v: 1, regions: {} }), ownGroomKey({ v: 1, regions: {}, zones }));
});

test('the built-in scalp, brows and beard keep their own thickness and root darkness; read without a painted mask', () => {
  const Z = normalizeZones({ beard: { thick: 1.4, rootDark: 0.5, len: 0.2 }, scalp: { rootDark: 0.3 } });
  assert.equal(Z.beard.thick, 1.4);
  assert.equal(Z.beard.rootDark, 0.5);
  assert.equal(Z.beard.len, undefined, 'its length is its region’s');
  assert.equal(Z.scalp.rootDark, 0.3);
  const F = zoneFields('beard', Z.beard, { beard: { len: 0.05, root: '#222222' } });
  assert.equal(F.thick, 1.4);
  assert.equal(F.len, 0.05);
  const P = paintedZones({ zones: Z }, 'beard');
  assert.equal(P?.builtIn?.look?.rootDark, 0.5, 'its look read though it has no mask');
  assert.equal(P.builtIn.M, null);
});

test('the head tag is skin by region; an old file’s head reads as skin:head; the face’s parts kept apart', () => {
  assert.ok(PIECE_TAGS.includes('skin') && SKIN_REGIONS.every((r) => PIECE_TAGS.includes('skin:' + r)));
  assert.ok(!PIECE_TAGS.includes('head'));
  assert.ok(hintForName('Head').tags.includes('skin:head'));
  assert.ok(hintForName('Upper lip').tags.includes('skin:lips'));
  assert.ok(hintForName('Left eyelid').tags.includes('skin:lids'));
  assert.ok(!hintForName('Jar lid')?.tags?.includes('skin'), 'a jar’s lid is not skin');
  const old = normalizePiece({ name: 'Head', regions: [0], tags: ['head'] });
  assert.ok(old.tags.includes('skin') && old.tags.includes('skin:head') && !old.tags.includes('head'), JSON.stringify(old.tags));
  assert.equal(skinRegionOf({ name: 'Mouth', tags: ['head'] }), 'mouth');
  assert.equal(skinRegionOf({ name: 'Tunic', tags: [] }), null);
  assert.equal(headKindOfPiece({ name: 'Head', tags: ['skin', 'skin:head'] }), 'head');
  assert.equal(headKindOfPiece({ name: 'Left eye', tags: ['head'] }), 'eyes');
});

test('an object’s brush keeps the piece under it: the zone grows on that piece alone; an erase keeps none', () => {
  const hits = [{ p: [0.02, 1.6, 0.1], n: [0, 0, 1], piece: 'Head' }, { p: [0.03, 1.58, 0.1], n: [0, 0, 1], piece: 'Head' }];
  const r = paintObjectDabs(null, 'beard', hits, { r: 0.02, h: 0.004 });
  assert.deepEqual(r.groom.zones.beard.pieces, ['Head']);
  const e = paintObjectDabs(r.groom, 'beard', [{ p: [0.02, 1.6, 0.1], n: [0, 0, 1], piece: 'Hat' }], { op: 'erase', r: 0.02, h: 0.004 });
  assert.deepEqual(e.groom.zones.beard.pieces, ['Head'], 'erasing on another piece adds none');
  const n = normalizeObjectGroom({ v: 1, object: true, zones: { beard: { mask: r.groom.zones.beard.mask, h: 0.004, pieces: ['Head', 3, ''] } } });
  assert.deepEqual(n.zones.beard.pieces, ['Head']);
  assert.ok(HAIR_MASK.objectPieces > 0);
});

test('a coat’s clippings: sprayed under the brush, fall to its own floor', () => {
  const group = new THREE.Group();
  const C = new HairClippings({ group }, { floor: -0.5 });
  assert.equal(C.floor, -0.5);
  const n = C.spray({ world: [0, 0.3, 0], radius: 0.03, strength: 1, colour: [0.4, 0.3, 0.2], len: 0.02 });
  assert.ok(n > 0, 'clippings dropped');
  assert.equal(C.spray({ world: null }), 0);
  C.tick(0.016);
  C.dispose?.();
});

test('the Groom tab on a dog: the 🌱 block with its coat, a shave saved and undone in one history, clippings sprayed', async () => {
  const { groomTab } = await import('../src/rig/groomPanel.js');
  const { DOG_HEAD_GROOM } = await import('../src/models/dogHead.js');
  const saved = [], lives = [];
  const T = groomTab({
    kind: 'dog',
    scene: new THREE.Scene(),
    stored: () => null,
    save: (g) => saved.push(g),
    live: (...a) => lives.push(a),
    ctx: () => DOG_HEAD_GROOM.ctx,
    models: DOG_HEAD_GROOM.models,
    pick: (R) => (R?.p ? { p: R.p, world: R.p.slice(), n: [1, 0, 0], region: 'trunk' } : null),
    h: HAIR_MASK.frames.coat.cell,
    clipFig: { group: new THREE.Group() },
    clipFloor: 0,
    weather: () => {},
  });
  const box = doc.createElement('div');
  T.draw(box);
  assert.ok(box.querySelector('[data-id="hairZones"]'), 'the 🌱 block');
  assert.ok(box.querySelector('[data-id="groom-zoneShave"]'), '🪒 Shave');
  T.zoneTool('shave');
  assert.equal(T.zones.state.zone, 'coat', 'the coat by default');
  assert.ok(T.down({ p: SIDE[0] }));
  T.move({ p: SIDE[1] });
  T.move({ p: SIDE[2] });
  assert.ok(T.up() > 0, 'cells shaved');
  const g = saved.at(-1);
  assert.ok(g?.zones?.coat?.mask, 'saved with the groom');
  assert.ok(lives.length, 'its coat drawn again');
  assert.ok(lives.at(-1)[3]?.coat, 'the zones given to live');
  T.undo();
  assert.ok(!saved.at(-1)?.zones?.coat?.mask, 'undone');
  T.close();
});
