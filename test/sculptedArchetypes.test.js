import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ARCHETYPES, ARCHETYPE_KEYS, SCULPTS, SCULPT_KEYS, sculptOf, sculptKeyOf, sculptedLooks, sculptBody } from '../src/ai/archetypes.js';
import { AGENT_PRESETS, normalizeAgent, agentToMan } from '../src/ai/agents.js';
import { squadMen } from '../src/models/squad.js';
import { normalizeCloth, layered } from '../src/sim/clothPattern.js';
import { drapeCloth } from '../src/sim/clothDrape.js';
import { BODY_PRESETS, bodyStats } from '../src/sim/body.js';
import { OperatorFigure, BONES } from '../src/operator/rig.js';

test('each archetype is sculpted: its own build, groom and outfit by patterns, and they differ', () => {
  for (const k of ARCHETYPE_KEYS) assert.ok(SCULPTS[k], `${k} has a sculpt`);
  const builds = new Set(), grooms = new Set(), outfits = new Set();
  for (const k of SCULPT_KEYS) {
    const S = sculptOf(k);
    assert.ok(S.body && BODY_PRESETS[S.body.preset], `${k}: a body`);
    assert.ok(S.groom?.regions, `${k}: a groom`);
    const C = normalizeCloth(S.cloth);
    assert.ok(C && C.g.length >= 3, `${k}: an outfit of ${C?.g.length} garments`);
    assert.ok(C.g.some((g) => g.shell === 'feet'), `${k}: something on his feet`);
    assert.ok(C.g.some((g) => g.panels?.some((p) => p.part === 'torso')), `${k}: something on his torso`);
    builds.add(JSON.stringify(S.body));
    grooms.add(JSON.stringify([S.looks.hair, S.looks.beard, S.looks.hairColour, S.groom]));
    outfits.add(JSON.stringify(S.cloth));
  }
  assert.equal(builds.size, SCULPT_KEYS.length, 'every build its own');
  assert.equal(grooms.size, SCULPT_KEYS.length, 'every groom its own');
  assert.equal(outfits.size, SCULPT_KEYS.length, 'every outfit its own');
  // the roles read in their builds: the knight heavier and stronger than the magician, the medic shorter than the officer
  const st = (k) => bodyStats(sculptOf(k).body);
  assert.ok(st('knight').mass > st('magician').mass + 10);
  assert.ok(st('knight').strength > st('magician').strength);
  assert.ok(st('medic').stature < st('officer').stature);
  // the magician's robe is long and live, the samurai's hakama wide
  const robe = normalizeCloth(sculptOf('magician').cloth).g.find((g) => g.t === 'dress');
  assert.ok(robe.panels.some((p) => p.live));
  assert.ok(normalizeCloth(sculptOf('samurai').cloth).g.find((g) => g.t === 'trousers').ease >= 0.4);
});

test('a sculpt drapes on its own build (a few garments, layered, finite)', () => {
  const S = sculptOf('kungfu');
  const C = normalizeCloth(S.cloth);
  const D = drapeCloth(C, { L: S.body.layers });
  assert.equal(D.length, layered(C).length);
  for (const d of D) assert.ok(d.pos.length > 30 && d.pos.every(Number.isFinite));
});

test('which sculpt a man is drawn as: his own, his role\'s as a soldier, else his archetype\'s', () => {
  assert.equal(sculptKeyOf({ archetype: 'knight' }), 'knight');
  assert.equal(sculptKeyOf({ archetype: 'soldier', role: 'medic' }), 'medic');
  assert.equal(sculptKeyOf({ archetype: 'soldier', role: 'leader' }), 'officer');
  assert.equal(sculptKeyOf({ archetype: 'soldier', role: 'rifleman' }), 'soldier');
  assert.equal(sculptKeyOf({ archetype: 'soldier', sculpt: 'civilian' }), 'civilian');
  assert.equal(sculptKeyOf({}), 'soldier');
  // his own looks win; his own clothes and groom too
  const L = sculptedLooks('knight', { hair: 'long', cloth: { v: 1, g: [{ t: 'tshirt' }] } });
  assert.equal(L.hair, 'long');
  assert.equal(L.beard, 'full');
  assert.deepEqual(L.cloth, { v: 1, g: [{ t: 'tshirt' }] });
  assert.ok(L.groom.regions.beard);
  // fresh copies (a man's to keep)
  sculptBody('knight').shoulders = 9;
  assert.notEqual(sculptOf('knight').body.shoulders, 9);
});

test('the agent presets use the sculpts: each his own build, groom and clothes', () => {
  const by = Object.fromEntries(AGENT_PRESETS.map(normalizeAgent).map((a) => [a.name, a]));
  const seven = { 'Foot soldier': 'soldier', Sniper: 'marksman', Knight: 'knight', Samurai: 'samurai', Medic: 'medic', Officer: 'officer', Civilian: 'civilian' };
  const cloths = new Set(), bodies = new Set();
  for (const [n, k] of Object.entries(seven)) {
    const a = by[n];
    assert.equal(sculptKeyOf(a), k, n);
    assert.deepEqual(normalizeCloth(a.looks.cloth), normalizeCloth(sculptOf(k).cloth), `${n}: the sculpt's outfit`);
    assert.deepEqual(a.looks.groom, sculptOf(k).groom, `${n}: the sculpt's groom`);
    assert.deepEqual(a.body, sculptOf(k).body, `${n}: the sculpt's build`);
    cloths.add(JSON.stringify(a.looks.cloth));
    bodies.add(JSON.stringify(a.body));
  }
  assert.equal(cloths.size, 7);
  assert.equal(bodies.size, 7);
  // into a squad: the man keeps them (and the civilian his sculpt)
  const m = agentToMan(by.Civilian);
  assert.equal(m.sculpt, 'civilian');
  assert.ok(m.looks.cloth && m.body);
});

test('a squad of knights is sculpted where the men have no looks of their own; soldiers keep the painted uniform', () => {
  const men = squadMen({ archetype: 'knight', men: [{}, { archetype: 'magician' }, { looks: { hair: 'none' } }] });
  assert.deepEqual(normalizeCloth(men[0].looks.cloth), normalizeCloth(sculptOf('knight').cloth));
  assert.deepEqual(men[0].body, sculptOf('knight').body);
  assert.equal(men[1].sculpt, 'magician');
  assert.deepEqual(men[1].body, sculptOf('magician').body);
  assert.deepEqual(men[2].looks, { hair: 'none' }, 'his own looks kept');
  assert.ok(men[0].mob && men[0].mass > 0);
  const soldiers = squadMen({});
  assert.ok(soldiers.every((s) => !s.looks && !s.body && !s.sculpt), 'the default team as before');
});

/** A figure's skeleton without the sculpt (as test/archetypes.test.js). */
function standIn() {
  const bones = {};
  for (const [name] of BONES) bones[name] = new THREE.Object3D();
  return Object.assign(Object.create(OperatorFigure.prototype), {
    bones,
    headFrame: new THREE.Object3D(),
    parts: { helmet: new THREE.Object3D(), pack: new THREE.Object3D() },
    mat: { userData: { uCloth: { value: [0.5, 0.5, 0.5, 0] } } },
    setArmour() {},
  });
}

test('the outfit\'s cloth-like pieces give way to the garments near; the plate stays', () => {
  const f = standIn();
  for (const k of ['magician', 'kungfu', 'samurai']) {
    f.setOutfit(ARCHETYPES[k].outfit);
    const P = f.outfitParts[k];
    assert.ok(P.some((m) => m.userData.clothLike), `${k}: a cloth-like piece`);
    assert.ok(P.some((m) => !m.userData.clothLike), `${k}: the rest stays (a staff, plate, a headband)`);
  }
  // his clothes by patterns drawn: the outfit set again hides its cloth-like pieces, keeps the rest
  f.cloth = { mode: 'baked' };
  f.setOutfit(ARCHETYPES.magician.outfit);
  for (const m of f.outfitParts.magician) assert.equal(m.visible, !m.userData.clothLike);
  f.cloth = { mode: 'painted' };
  f.setOutfit(ARCHETYPES.magician.outfit);
  assert.ok(f.outfitParts.magician.every((m) => m.visible), 'far: all of it, his silhouette');
});

test('people dressed for where they are (browser check round 5: soldiers in full kit on the sofa, at the wheel, on the crag)', async () => {
  const { dressedAs, DRESS_KINDS } = await import('../src/ai/archetypes.js');
  const { MODELS, defaultParams } = await import('../src/models/index.js');
  const { SCENARIOS } = await import('../src/scenarios.js');
  const noKit = (m, what) => {
    assert.equal(m.outfit?.id, 'civilian', `${what}: in his own clothes`);
    assert.ok(m.kitGiven && m.kit.armour === 'none' && !m.kit.helmet && m.kit.pack === 'none' && m.kit.radio === 'none' && !m.kit.nvg, `${what}: no soldier's kit`);
    assert.ok(m.looks?.cloth && m.looks.groom, `${what}: clothes by patterns, his own groom`);
  };
  for (const kind of DRESS_KINDS) for (let k = 0; k < 4; k++) noKit(dressedAs(kind, k), `${kind} ${k}`);
  const txt = (kind, k = 0) => JSON.stringify(dressedAs(kind, k).looks.cloth);
  assert.ok(/coat/.test(txt('winter')) && /scarf/.test(txt('winter')) && !/coat/.test(txt('home')), 'a coat and a scarf out on a winter morning');
  assert.ok(/Climbing shoes/.test(txt('climber')), 'climbing shoes on the rock');
  assert.notEqual(JSON.stringify(dressedAs('home', 0).looks), JSON.stringify(dressedAs('home', 1).looks), 'each his own');
  // the crag's climbers, the furnished house's family
  const climber = MODELS.climber.build(defaultParams('climber')).enemies[0];
  noKit(climber, 'the climber');
  assert.equal(climber.kit.primary, 'none');
  const sit = (o) => MODELS.actor.build({ ...defaultParams('actor'), ...o }).enemies[0];
  noKit(sit({ dress: 'civilian' }), 'a civilian actor');
  assert.equal(sit({}).outfit, undefined, 'an actor a soldier unless dressed otherwise');
  const fam = SCENARIOS.furnishedHouse.objects.filter((o) => o.type === 'actor');
  assert.ok(fam.length === 4 && fam.every((o) => o.params.dress === 'civilian'), 'the house’s people at home');
});
