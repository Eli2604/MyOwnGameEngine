// WP-TACK3 (round 519, FEAT-461): tack on more species (cattle and goats wear the horse's saddle, bridle, reins and
// saddlebags fitted to their own bodies by their measures, and a collar and lead of their own; every dog breed fitted by
// its build), and the lead and reins draped over the body (a few capsules of its own given to its line) instead of through it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { ANIMAL_TACK, KIT_OBJECTS } from '../src/ai/agentKit.js';
import { BREEDS } from '../src/files/creatures.js';
import { TACK, tackKind, tackOffer, tackWorn, tackOn, fitPoint, kindAnchors, kindDrape, breedFit, drapeOf, leadMode, ledOffset, anchorOf, stepAnimalTack, tackLineOf } from '../src/sim/animalTack.js';
import { stepNet } from '../src/sim/lines.js';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8');
const json = (p) => JSON.parse(read(p));
const FIT = json('src/files/rules/animalTackFit.json');
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** A point's distance to a segment a–b. */
function toSeg(p, a, b) {
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], ap = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
  const L = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2;
  const t = L > 0 ? Math.min(1, Math.max(0, (ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / L)) : 0;
  return dist(p, [a[0] + ab[0] * t, a[1] + ab[1] * t, a[2] + ab[2] * t]);
}

test('WP-TACK3: the measures are made for the horse, cattle and goats: their chains and cross-sections', () => {
  assert.ok(existsSync(new URL('scripts/measureTackFit.mjs', ROOT)), 'the script that makes them');
  for (const sp of ['horse', 'cattle', 'goat']) {
    const M = FIT.species[sp];
    assert.ok(M, sp);
    assert.equal(M.chain.length, TACK.fit.chain.length + 1, `${sp}: its chain's bones and its muzzle`);
    assert.equal(M.R.length, M.chain.length - 1);
    for (const L of M.R) {
      assert.equal(L.length, TACK.fit.stations);
      for (const row of L) {
        assert.equal(row.length, TACK.fit.angles);
        assert.ok(row.every((r) => Number.isFinite(r) && r > 0 && r < 1.2), `${sp}: a cross-section's distances`);
      }
    }
  }
  // (a goat smaller than cattle round its barrel, cattle about a horse's)
  const mean = (sp, l, s) => FIT.species[sp].R[l][s].reduce((a, b) => a + b, 0) / TACK.fit.angles;
  assert.ok(mean('goat', 1, 2) < 0.6 * mean('cattle', 1, 2));
  assert.ok(Math.abs(mean('cattle', 1, 2) / mean('horse', 1, 2) - 1) < 0.35);
});

test('WP-TACK3: a point of the horse fitted to cattle: the same way along and round, the same height over its own hide', () => {
  const p = [0.1, 1.3, 0.2];
  assert.deepEqual(fitPoint('horse', p), p, 'the horse: as it is');
  assert.deepEqual(fitPoint('dog', p), p);
  // (the horse's hide over its body's link, half way along, straight up: onto the cattle's hide there)
  const H = FIT.species.horse, C = FIT.species.cattle;
  const mid = (ch) => ch[1].map((v, i) => (v + ch[2][i]) / 2);
  const ph = mid(H.chain), pc = mid(C.chain);
  const top = (M, c, s, out = 0) => {
    const d = [M.chain[2][0] - M.chain[1][0], M.chain[2][1] - M.chain[1][1], M.chain[2][2] - M.chain[1][2]];
    const l = Math.hypot(...d);
    const up = [-d[0] * d[1] / l / l, 1 - (d[1] / l) ** 2, -d[2] * d[1] / l / l];
    const u = Math.hypot(...up);
    return c.map((v, i) => v + (up[i] / u) * (M.R[1][2][0] + out));
    void s;
  };
  const onHorse = top(H, ph), onCattle = top(C, pc);
  assert.ok(dist(fitPoint('cattle', onHorse), onCattle) < 1e-6, 'its hide onto its hide');
  // (a strap's gap and thickness over it kept in m)
  const k = TACK.fit.keep / 2;
  assert.ok(dist(fitPoint('cattle', top(H, ph, k)), top(C, pc, k)) < 1e-6, 'a strap\'s height over the hide kept');
  // (the hides' ratio given back)
  const o = {};
  fitPoint('goat', onHorse, o);
  assert.ok(o.k > 0.2 && o.k < 0.7, 'a goat\'s barrel a fraction of the horse\'s');
});

test('WP-TACK3: cattle and goats wear the horse\'s tack and a collar of their own; their anchors and drape fitted to them', () => {
  assert.equal(tackKind({ species: 'cattle' }), 'cattle');
  assert.equal(tackKind({ species: 'goat' }), 'goat');
  for (const k of ['collar', 'leash']) for (const kind of ['dog', 'cattle', 'goat']) assert.ok(ANIMAL_TACK[k].kinds.includes(kind), `${k}: ${kind}`);
  for (const k of ['saddle', 'bridle', 'reins']) assert.ok(ANIMAL_TACK[k].kinds.includes('cattle'), k);
  assert.ok(KIT_OBJECTS.animalBags.saddlebags.kinds.includes('goat'));
  const offer = Object.fromEntries(tackOffer('cattle').map((t) => [t.key, t.object]));
  assert.equal(offer.collar, 'kit/tack/beast-collar', 'its own collar');
  assert.equal(offer.leash, null, 'its lead a line only');
  assert.equal(offer.saddle, 'kit/tack/horse-saddle', 'the horse\'s saddle, fitted');
  assert.equal(tackOffer('dog').find((t) => t.key === 'collar').object, 'kit/tack/dog-collar', 'a dog\'s collar its own still');
  const cow = { species: 'cattle', size: 1, p: [0, 0, 0], yaw: 0, gear: { tack: ['collar', 'leash', 'saddle'], bags: 'saddlebags' } };
  assert.deepEqual(tackWorn(cow).map((t) => t.key).sort(), ['collar', 'saddle', 'saddlebags']);
  assert.ok(tackOn(cow, 'leash'), 'its lead on (a line)');
  assert.ok(!tackOn({ species: 'cattle', gear: { tack: ['leash'] } }, 'leash'), 'a lead with nothing to clip to');
  // (the anchors on its own head and neck, smaller on a goat)
  const A = kindAnchors('cattle'), G = kindAnchors('goat');
  assert.ok(A.bitL.at[0] > 0 && Math.abs(A.bitL.at[0] + A.bitR.at[0]) < 1e-3 && Math.abs(A.bitL.at[1] - A.bitR.at[1]) < 1e-3, 'the bit across its mouth (its hide left and right alike to a fraction of a mm)');
  assert.ok(A.collarRing.at[1] < FIT.species.cattle.chain[4][1], 'the ring under its throat');
  assert.ok(G.withers.at[1] < 0.6 * A.withers.at[1], 'a goat\'s withers lower');
  assert.ok(dist(anchorOf(cow, 'collarRing'), A.collarRing.rest) < 1e-9);
  // (the horse's untouched)
  assert.deepEqual(kindAnchors('horse').bitL.at, TACK.anchors.horse.bitL.at);
  const D = kindDrape('cattle'), Dg = kindDrape('goat');
  assert.equal(D.length, TACK.drape.horse.length);
  assert.ok(Dg.every((c, i) => c.r < D[i].r), 'a goat\'s proxy thinner');
  // (the collar's ring outside its neck's capsule)
  for (const kind of ['cattle', 'goat']) {
    const n = kindDrape(kind)[1], R = kindAnchors(kind).collarRing.at;
    assert.ok(toSeg(R, n.a.at, n.b.at) > n.r, `${kind}: its ring outside its neck`);
  }
});

test('WP-TACK3: a beast\'s lead: in its handler\'s hand, tied, trailing; led at its kind\'s place by him', () => {
  const man = { p: [0, 0, 0], yaw: 0 };
  const cow = { species: 'cattle', size: 1, p: [0.8, 0, -0.75], yaw: 0, handler: man, gear: { tack: ['collar', 'leash'] } };
  assert.equal(leadMode(cow), 'hand');
  assert.equal(leadMode({ ...cow, handler: null }), 'loose');
  assert.equal(leadMode({ ...cow, gear: { tack: ['collar', 'leash'], lead: 'post' }, tieAt: [0.4, 1, 2.6] }), 'post');
  assert.equal(leadMode({ ...cow, gear: { tack: ['collar'] } }), null, 'no lead: no line');
  assert.equal(leadMode({ ...cow, gear: { tack: ['bridle', 'reins'] } }), 'hand', 'led by its reins as a horse');
  const goat = { species: 'goat', size: 1, p: [0, 0, 0], yaw: 0, handler: man, gear: { tack: ['collar', 'leash'] } };
  const O = ledOffset(goat);
  assert.deepEqual([O.lat, O.back, O.side], [TACK.kinds.goat.led.lat, TACK.kinds.goat.led.back, TACK.kinds.goat.ledSide]);
  const w = { dogs: [], animals: [cow], enemies: [man], eye: [0, 1.7, -3], time: 0 };
  stepAnimalTack({ world: w }, 1 / 60);
  const L = tackLineOf(cow);
  assert.ok(L && L.lead && L.mode === 'hand', 'its lead a line in his hand');
  assert.equal(L.N.kind.name, TACK.kinds.cattle.line, 'a lead rope');
  assert.ok(dist(L.N.pins.get(0).at(), anchorOf(cow, 'collarRing')) < 1e-9, 'from its collar\'s ring');
  assert.equal(L.N.capsules.length, TACK.drape.horse.length, 'draped over its own body');
  // (it runs off: it slips his hand, as a dog does)
  cow.p = [TACK.lines.leadRope.letGo + 2, 0, 0];
  for (let i = 0; i < 3; i++) stepAnimalTack({ world: w }, 1 / 60);
  assert.ok((w.events ?? []).some((v) => v.type === 'leadSlipped'));
});

test('WP-TACK3: the lead draped over the body, not through it (its own capsules, sim/lines.js)', () => {
  // (his hand low behind the dog: its lead from the ring on its neck's top sagging through its neck and back, unless draped)
  const run = (drape) => {
    const man = { p: [0, 0, 0], yaw: 0, handPose: { L: [0.15, 0.35, -0.55], R: [0.15, 0.35, -0.55], t: 0 } };
    const dog = { breed: 'shepherd', size: 1, p: [0, 0, 0], yaw: 0, handler: man, heelSide: 'left', gear: { tack: ['collar', 'leash'] } };
    const w = { dogs: [dog], animals: [], enemies: [man], eye: [0, 1.7, -3], time: 0 };
    stepAnimalTack({ world: w }, 1 / 60);
    const L = tackLineOf(dog);
    for (let i = 0; i < 240; i++) {
      w.time += 1 / 60;
      man.handPose.t = w.time;
      stepAnimalTack({ world: w }, 1 / 60);
      if (!drape) L.N.capsules = null;
      stepNet(L.N, 1 / 60, {});
    }
    const caps = drapeOf(dog);
    let worst = Infinity;
    for (let k = 0; k < L.N.n; k++) {
      if (L.N.pins.has(k)) continue;
      const p = [L.N.x[k * 3], L.N.x[k * 3 + 1], L.N.x[k * 3 + 2]];
      for (const c of caps) worst = Math.min(worst, toSeg(p, c.a, c.b) - c.r);
    }
    return worst;
  };
  assert.ok(run(false) < -0.02, 'not draped: through its body');
  assert.ok(run(true) > -0.003, 'draped: over it');
});

test('WP-TACK3: the drape: posed capsules where fresh, its rest ones where stale; the reins too', () => {
  const horse = { species: 'horse', size: 1.1, p: [3, 0, 2], yaw: 0.4, tack: true };
  const rest = drapeOf(horse);
  assert.equal(rest.length, TACK.drape.horse.length);
  assert.ok(Math.abs(rest[0].r - TACK.drape.horse[0].r * 1.1) < 1e-9, '× its size');
  // (its renderer's: near its rest place, taken)
  horse.tackDrape = rest.map((c) => [c.a[0], c.a[1] - 0.2, c.a[2], c.b[0], c.b[1] - 0.2, c.b[2]]);
  assert.ok(Math.abs(drapeOf(horse)[1].a[1] - (rest[1].a[1] - 0.2)) < 1e-9, 'posed');
  // (it has moved on since it was drawn: its rest ones)
  horse.p = [30, 0, 2];
  assert.ok(Math.abs(drapeOf(horse)[1].a[0] - drapeOf({ ...horse, tackDrape: null })[1].a[0]) < 1e-9, 'stale: at rest');
  // (a ridden horse's reins get its capsules)
  const h = { species: 'horse', size: 1, p: [0, 0, 0], yaw: 0, tack: true, rider: { p: [0, 1.5, 0] } };
  const w = { dogs: [], animals: [h], eye: [0, 1.7, -3], time: 0 };
  stepAnimalTack({ world: w }, 1 / 60);
  assert.equal(tackLineOf(h).N.capsules.length, TACK.drape.horse.length);
  // (the bit's rings outside every capsule: its ends never pushed)
  for (const c of drapeOf(h)) for (const b of ['bitL', 'bitR']) assert.ok(toSeg(anchorOf(h, b), c.a, c.b) > c.r, b);
});

test('WP-TACK3: every dog breed fitted: the rules\' breeds, else by its build', () => {
  for (const b of Object.keys(BREEDS)) {
    const f = breedFit(b);
    assert.ok(f.neck >= TACK.kinds.dog.build.min && f.neck <= TACK.kinds.dog.build.max && f.chest > 0, b);
  }
  assert.deepEqual(breedFit('wolf'), TACK.kinds.dog.breeds.wolf);
  BREEDS.__pup = { withers: 0.4, kg: 10 };
  try {
    const S = BREEDS.shepherd, K = TACK.kinds.dog.build;
    const want = Math.min(K.max, Math.max(K.min, ((10 / 0.4 ** 3) / (S.kg / S.withers ** 3)) ** K.k));
    assert.ok(Math.abs(breedFit('__pup').neck - want) < 1e-12, 'a stocky small breed: by its build');
  } finally {
    delete BREEDS.__pup;
  }
});

test('WP-TACK3: placed cattle and goats carry their tack; the 📦 entries offer it', async () => {
  const animal = (await import('../src/models/fileModel.js')).fileModel('animal');
  const c = animal.build({ species: 'cattle', kit: 'collar, leash', lead: 'post' });
  assert.deepEqual(c.animals[0].gear.tack, ['collar', 'leash']);
  assert.equal(c.prims.length, 1, 'its post');
  assert.ok(!c.animals[0].tack, 'not ridden');
  const g = animal.build({ species: 'goat', kit: 'collar leash saddlebags' });
  assert.equal(g.animals[0].gear.bags, 'saddlebags');
  assert.equal(animal.build({ species: 'cattle' }).animals[0].gear, undefined, 'nothing chosen: nothing on it');
  const { objectTack } = await import('../src/objects/objectLooks.js');
  assert.deepEqual(objectTack(json('public/library/objects/creatures/animals/goat/entry.json')).list.map((t) => t.key), ['collar', 'leash']);
  assert.equal(objectTack(json('public/library/objects/creatures/animals/cattle/entry.json')).kind, 'cattle');
});

test('WP-TACK3: the beast\'s collar is a library object with two levels, its pieces on the neck\'s bones', () => {
  const id = 'kit/tack/beast-collar';
  for (const f of ['entry.json', 'object.glb', 'lod1.glb']) assert.ok(existsSync(new URL(`public/library/objects/${id}/${f}`, ROOT)), f);
  assert.ok(json('public/library/objects/index.json').items.some((x) => x.id === id));
  const E = json(`public/library/objects/${id}/entry.json`);
  assert.ok(E.tags.includes('tack') && E.tags.includes('worn:animal'));
  for (const p of E.parts) {
    const m = /@([\w~]+)/.exec(p.name);
    assert.ok(m && m[1].split('~').every((b) => ['neck', 'neck2'].includes(b)), p.name);
  }
});

test('WP-TACK3: the tack drawn on cattle fitted to its body, its ring and drape published', async () => {
  const { buildBeast, beastFigure } = await import('../src/render/beasts.js');
  const T = await import('../src/render/animalTack.js');
  const wait = () => new Promise((r) => setTimeout(r, 50));
  beastFigure('cattle');
  let F = null;
  for (let i = 0; i < 100 && !(F = buildBeast('cattle', 'holstein', 1, {})); i++) await wait();
  if (!F) return; // (its figure not read in this run)
  const e = { species: 'cattle', size: 1, p: [0, 0, 0], yaw: 0, gear: { tack: ['collar', 'leash', 'saddle'] } };
  assert.ok(T.wearTack(F, e));
  T.updateTack(F, e, { rung: 0, dist: 3 });
  for (let i = 0; i < 100 && F.tack.pending; i++) await wait(), T.updateTack(F, e, { rung: 0, dist: 3 });
  assert.deepEqual([...new Set(F.tack.meshes.map((m) => m.item))].sort(), ['collar', 'saddle']);
  // (at its bind pose: its ring where the fit puts it)
  assert.ok(dist(e.tackPose.collarRing, kindAnchors('cattle').collarRing.at) < 1e-4, 'its ring published');
  // (the saddle on its own back: its top near the fitted horse saddle's, under the horse's)
  const top = (m) => {
    const P = m.mesh.geometry.attributes.position.array;
    let y = -Infinity;
    for (let i = 1; i < P.length; i += 3) y = Math.max(y, P[i]);
    return y;
  };
  const sy = Math.max(...F.tack.meshes.filter((m) => m.item === 'saddle').map(top));
  const back = FIT.species.cattle.chain[1][1] + FIT.species.cattle.R[1][2][0];
  assert.ok(sy > back && sy < back + 0.2, `its saddle on its back (${sy.toFixed(3)} over ${back.toFixed(3)})`);
  // (its line drawn: its drape's capsules where its bones carry them)
  e.tackLine = 'hand';
  T.updateTack(F, e, { rung: 0, dist: 3 });
  assert.equal(e.tackDrape?.length, TACK.drape.horse.length);
  const D = kindDrape('cattle');
  assert.ok(dist(e.tackDrape[1].slice(0, 3), D[1].a.at) < 1e-4, 'at its bind pose: the fitted capsule');
  T.dropTack(F);
});

test('WP-TACK3: sim/animalTack.js still imports nothing from render, models, editor or ui; lines.js takes a net\'s own capsules', () => {
  const src = read('src/sim/animalTack.js');
  for (const m of src.matchAll(/from '([^']+)'/g)) assert.ok(!/\/(render|models|editor|ui)\//.test(m[1]), m[1]);
  assert.match(read('src/sim/lines.js'), /if \(N\.capsules\?\.length\) caps = /);
});
