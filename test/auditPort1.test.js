// WP-AUDITPORT1 (FEAT-483, FEAT-487; the showcase audit's G12 and G8): the surveillance kit (cctv, powerCabinet,
// serverRack, monitorWall, mirror) model files of shapes, the carrier's flight deck an `entry` model file laid by its spots'
// count and the carrier a model file of the deck's build with its `children`. Each built the same as the code it replaced
// (models/surveillance.js and models/carrier.js at c2a4352d, read from git): their parameters, their prims and records for
// their defaults, each parameter changed in turn, the kinds crossed and every placement of the scenes that place them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import './scenes.js';
import { MODELS, resolveParams } from '../src/models/index.js';
import { shownBy } from '../src/models/entryModel.js';
import { oldModule } from '../scripts/creatureFigures/lib.mjs';
import { diskSceneFile } from '../src/files/sceneKeys.js';

const ROOT = new URL('../', import.meta.url);
const REV = 'c2a4352d';
const SURVEIL = ['cctv', 'powerCabinet', 'serverRack', 'monitorWall', 'mirror'];

/** Every object of a scene's file (its places', children's and zones' too) of these types. */
function placements(scene, types) {
  // (its file as if whole: a world on another, FEAT-493, read with its base's)
  const S = diskSceneFile(scene);
  const out = [];
  const walk = (x) => {
    if (Array.isArray(x)) return x.forEach(walk);
    if (!x || typeof x !== 'object') return;
    if (types.includes(x.type)) out.push(x);
    for (const v of Object.values(x)) walk(v);
  };
  walk(S);
  return out;
}

/** Parameter sets: the defaults, each parameter at each option (or its min, max and a middle value, or flipped). */
function variants(M) {
  const base = resolveParams(M, {});
  const out = [base];
  for (const [k, S] of Object.entries(M.params)) {
    if (Array.isArray(S.options)) for (const o of S.options) out.push({ ...base, [k]: o });
    else if (typeof S.value === 'boolean') out.push({ ...base, [k]: !S.value });
    else if (typeof S.value === 'number') for (const x of [S.min, S.max, (S.min + S.max) / 2 + (S.step ?? 0)]) if (Number.isFinite(x)) out.push({ ...base, [k]: x });
    else if (typeof S.value === 'string') out.push({ ...base, [k]: `${S.value}x` }, { ...base, [k]: '' });
  }
  return out;
}

const plain = (v) => JSON.parse(JSON.stringify(v ?? null));

test('the surveillance kit: model files of shapes, the same parameters and the same build as models/surveillance.js', async () => {
  const { SURVEIL_MODELS: OLD } = await oldModule(REV, 'src/models/surveillance.js');
  for (const k of SURVEIL) {
    const M = MODELS[k];
    assert.ok(M?.fromFile, `${k}: from its file`);
    assert.deepEqual(M.params, OLD[k].params, `${k}: its parameters`);
    assert.equal(M.label, OLD[k].label);
    const sets = variants(OLD[k]);
    // (the camera's kinds crossed: its mount, kind and housing; the mirror's kind with its pole)
    if (k === 'cctv') for (const mount of ['wall', 'pole', 'ceiling']) for (const kind of ['fixed', 'pan', 'dome']) for (const hardening of ['plain', 'vandal', 'armoured']) sets.push(resolveParams(OLD[k], { mount, kind, hardening, pan: 35, tilt: 40 }));
    if (k === 'mirror') for (const kind of ['mirror', 'convex', 'metal', 'water']) for (const pole of [false, true]) sets.push(resolveParams(OLD[k], { kind, pole, pan: -30, tilt: 12, width: 1.3, height: 0.7 }));
    for (const scene of ['surveilPost', 'officeMovie']) for (const o of placements(scene, [k])) sets.push(resolveParams(OLD[k], o.params ?? {}));
    for (const P of sets) for (const h of [0.1, 0.25]) {
      assert.deepEqual(plain(M.build({ ...P }, { h })), plain(OLD[k].build({ ...P }, { h })), `${k} ${JSON.stringify(P)} h ${h}`);
    }
  }
  assert.ok(!existsSync(new URL('src/models/surveillance.js', ROOT)), 'models/surveillance.js is gone');
});

test('the surveillance kit: every placement of surveilPost and officeMovie builds, its record where the code put it', () => {
  const n = { surveilPost: 0, officeMovie: 0 };
  for (const scene of Object.keys(n)) for (const o of placements(scene, SURVEIL)) {
    const b = MODELS[o.type].build(resolveParams(MODELS[o.type], o.params ?? {}), { h: 0.1 });
    const key = { cctv: 'cctv', powerCabinet: 'cabinet', serverRack: 'server', monitorWall: 'monitor', mirror: 'mirror' }[o.type];
    assert.ok(b.prims.length >= 1 && b[key], `${scene} ${o.type}: its prims and its ${key}`);
    n[scene]++;
  }
  assert.ok(n.surveilPost >= 12 && n.officeMovie >= 10, JSON.stringify(n));
});

test('@shown: the items whose `when` holds, `when` taken off, the lists of objects in them so too', () => {
  const L = [{ a: 1 }, { a: 2, when: { param: 'n', min: 2 } }, { a: 3, marks: [{ m: 1, when: { param: 'n', min: 1 } }, { m: 2, when: { param: 'n', min: 3 } }], p: [1, 2] }];
  assert.deepEqual(shownBy(L, { n: 1 }), [{ a: 1 }, { a: 3, marks: [{ m: 1 }], p: [1, 2] }]);
  assert.deepEqual(shownBy(L, { n: 3 }).map((q) => q.a), [1, 2, 3]);
  assert.deepEqual(shownBy(null), []);
});

test("the carrier's flight deck and the carrier: model files, the same parameters, build and children as models/carrier.js", async () => {
  const OLD = await oldModule(REV, 'src/models/carrier.js');
  for (const k of ['carrierDeck', 'carrier']) {
    const M = MODELS[k], O = OLD[k];
    assert.ok(M?.fromFile, `${k}: from its file`);
    assert.deepEqual(M.params, O.params, `${k}: its parameters`);
    assert.equal(M.label, O.label);
    const sets = variants(O);
    for (let n = 0; n <= 6; n++) sets.push(resolveParams(O, { helipads: n, boatTo: n % 2 ? 'islet' : '', hatchTo: n % 3 ? 'below' : '' }));
    sets.push(resolveParams(O, { helipads: 2.6 }), resolveParams(O, { helipads: '4' }), resolveParams(O, { boatTo: 'islet', boatLabel: '' }));
    for (const scene of ['carrier', 'heliBattle']) for (const o of placements(scene, [k])) sets.push(resolveParams(O, o.params ?? {}));
    for (const P of sets) {
      assert.deepEqual(plain(M.build({ ...P }, { h: 0.5 })), plain(O.build({ ...P }, { h: 0.5 })), `${k} ${JSON.stringify(P)}`);
    }
  }
  // (a carrier's objects: the jets, the flight, the deck's kit, below deck and the lower decks, by the deck's height)
  for (const p of [{}, resolveParams(MODELS.carrier, {}), { deckHeight: 9 }]) assert.deepEqual(MODELS.carrier.children(p), OLD.carrierChildren(p), JSON.stringify(p));
  assert.ok(placements('carrier', ['carrier']).length + placements('heliBattle', ['carrier']).length >= 2, 'both scenes place the carrier');
  assert.ok(!existsSync(new URL('src/models/carrier.js', ROOT)), 'models/carrier.js is gone');
});

test('the carrier deck at the default: its drawn spots and marks by the count, its portals by where they lead', () => {
  const M = MODELS.carrierDeck;
  const spots = (n) => M.build(resolveParams(M, { helipads: n }), { h: 0.5 }).props.find((q) => q.type === 'deckMarks').marks.length;
  assert.ok(spots(6) > spots(3) && spots(3) > spots(0));
  const b = M.build(resolveParams(M, { boatTo: 'islet', hatchTo: '' }), { h: 0.5 });
  assert.deepEqual(b.portals.map((q) => q.to), ['islet']);
  assert.ok(b.props.every((q) => !('when' in q)), 'no `when` left on the drawn props');
  assert.ok(b.sea && b.spawn, 'its sea and spawn');
});
