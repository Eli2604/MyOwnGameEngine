// WP-ANIMALRIDE (round 483): FEAT-480, an animal as a group's vehicle (the user, 2026-12-31: "For the grouping also allow
// adding an animal as a vehicle for the people (eg. elephant with many people on it in a "saddle")"): the howdah a library
// object (kit/tack/elephant-howdah, baked from numbers by scripts/bakeAnimalTack.mjs) worn on the elephant's back, its seats
// anchors on its bones (src/files/rules/animalTack.json anchors.elephant) its riders sit on as its gait carries them
// (sim/animalRide.js), a group's behaviour.ride (ai/groupRide.js) expanded into the elephant with its men on its seats
// (models/groupExpand.js) and ridden along the group's route (sim/mounts.js), the Groups editor's Ridden animal.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { installFakeDom } from './fakeDom.js';
import { ANIMAL_TACK, KIT_OBJECTS } from '../src/ai/agentKit.js';
import { TACK, tackKind, tackWorn, tackOffer } from '../src/sim/animalTack.js';
import { RIDE, rideSeats, seatPlace, astrideSeat, seatAnchor } from '../src/sim/animalRide.js';
import { astrideOn, seatsOf } from '../src/sim/mounts.js';
import { RIDE_ANIMALS, normalizeRide, rideSeatList, seatAssignment, expandRide } from '../src/ai/groupRide.js';
import { normalizeGroup, groupObject, exportGroups, importGroups, loadGroups, saveGroups, ensureGroups, describeGroup } from '../src/ai/groups.js';
import { normalizeAgent } from '../src/ai/agents.js';
import { expandGroup } from '../src/models/groupExpand.js';
import { createSimulation } from '../src/sim/createSimulation.js';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8');
const json = (p) => JSON.parse(read(p));
const ID = 'kit/tack/elephant-howdah';
const civilian = normalizeAgent(json('public/examples/agents/civilian.agent.json').agents[0]);
const H = TACK.bake.elephantHowdah;
const elephant = (o = {}) => ({ species: 'elephant', size: 1, p: [0, 0, 0], yaw: 0, gear: { tack: ['howdah'] }, ...o });
const near = (a, b, eps = 1e-6) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < eps;
function memory() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}
/** A group of seven civilians riding one elephant along a route (patrol). */
const rideGroup = (o = {}) => normalizeGroup({
  id: 'test-elephant-ride', name: 'Elephant ride', kind: 'patrol', side: 'neutral',
  members: [{ agent: 'Civilian', count: 8, agentDef: civilian }],
  formation: { shape: 'column', spacing: 2.5 },
  behaviour: { mode: 'patrol', route: [{ x: 0, z: 0 }, { x: 0, z: -30 }], order: 'loop', ride: { animal: 'elephant', count: 1 }, ...o },
});

test('FEAT-480: the howdah a library object of two levels, in the index and the kit, every piece on an elephant bone', () => {
  for (const f of ['entry.json', 'object.glb', 'lod1.glb']) assert.ok(existsSync(new URL(`public/library/objects/${ID}/${f}`, ROOT)), f);
  assert.ok(json('public/library/objects/index.json').items.some((x) => x.id === ID), 'in the index');
  const E = json(`public/library/objects/${ID}/entry.json`);
  assert.ok(E.tags.includes('tack') && E.tags.includes('worn:animal') && E.tags.includes('tack:elephant'));
  const bones = ['body', 'chest', 'hips', 'neck'];
  for (const p of E.parts) {
    const m = /@([\w~]+)/.exec(p.name);
    assert.ok(m, `${p.name} on a bone`);
    for (const b of m[1].split('~')) assert.ok(bones.includes(b), `${p.name}: ${b}`);
  }
  for (const piece of ['Quilt', 'Girths', 'Frame', 'Benches', 'Rail', 'Canopy', 'Neck pad']) assert.ok(E.parts.some((p) => p.name.includes(piece)), piece);
  assert.ok(ANIMAL_TACK.howdah.rides && ANIMAL_TACK.howdah.seats);
  assert.deepEqual(ANIMAL_TACK.howdah.kinds, ['elephant']);
  assert.equal(KIT_OBJECTS.tack.howdah.object, ID);
  assert.equal(tackKind(elephant()), 'elephant');
  assert.ok(tackOffer('elephant').some((o) => o.key === 'howdah'));
  assert.deepEqual(tackWorn(elephant()).map((t) => t.key), ['howdah']);
  // (the war elephant of the cavalry wears no kit: its baked howdah as before)
  assert.equal(tackWorn({ species: 'elephant', howdah: true }).length, 0);
});

test('FEAT-480: the howdah\'s seats on the elephant\'s back: the mahout on its neck, six on the benches, turned and moved with it', () => {
  const a = elephant();
  const S = rideSeats(a);
  assert.equal(S.length, 7);
  assert.equal(S[0].role, 'driver');
  assert.equal(S.filter((s) => s.how === 'sit').length, 6);
  const F = H.floor;
  for (let k = 0; k < S.length; k++) {
    const P = seatPlace(a, k);
    assert.ok(P.hips[1] > 2.82, `seat ${k} above its back`);
    if (k === 0) {
      assert.ok(P.hips[2] > F.z[1], 'the mahout ahead of the howdah, on its neck');
      assert.equal(P.anim, RIDE.astride.anim);
    } else {
      assert.ok(Math.abs(P.hips[0]) < F.half && P.hips[2] > F.z[0] && P.hips[2] < F.z[1], `seat ${k} over the floor`);
      assert.ok(Math.abs(P.hips[1] - (F.top + H.bench.top)) < 1e-9, `seat ${k} on its bench`);
      assert.ok(Math.abs(P.root[1] - (P.hips[1] - RIDE.sit.drop)) < 1e-9, 'his feet on the floor');
      assert.equal(P.anim, RIDE.sit.anim);
    }
  }
  // turned and moved with it, scaled by its size
  const b = elephant({ p: [10, 2, -4], yaw: Math.PI / 2, size: 1.2 });
  for (let k = 0; k < S.length; k++) {
    const q = seatPlace(a, k).hips, r = seatPlace(b, k).hips;
    // (its +z ahead turned to +x by a yaw of 90°: its left +x to −z)
    assert.ok(near(r, [10 + q[2] * 1.2, 2 + q[1] * 1.2, -4 - q[0] * 1.2], 1e-9), `seat ${k} turned with it`);
    assert.ok(Math.abs(seatPlace(b, k).yaw - Math.PI / 2) < 1e-9);
  }
  // the mahout astride its neck: his feet down either side, a seated rider not astride
  const M = astrideSeat(a, 0);
  assert.ok(M.feet.L[0] > 0.4 && M.feet.R[0] < -0.4 && M.feet.L[1] < M.hips[1]);
  assert.equal(astrideSeat(a, 1), null);
  assert.deepEqual(astrideOn(a, { seat: 0 }).feet, M.feet);
  assert.equal(astrideOn(a, { seat: 3 }), null);
  // (sim/mounts.js seatsOf: the rest seats, bind space)
  assert.equal(seatsOf(a).length, 7);
});

test('FEAT-480: the seats follow the elephant\'s pose: its body bone raised and rolled, the riders carried with it', async () => {
  const { buildBeast, beastFigure } = await import('../src/render/beasts.js');
  const T = await import('../src/render/animalTack.js');
  const wait = () => new Promise((r) => setTimeout(r, 50));
  beastFigure('elephant');
  let F = null;
  for (let i = 0; i < 200 && !(F = buildBeast('elephant', 'elephant', 1, {})); i++) await wait();
  assert.ok(F, 'the elephant\'s figure read');
  const e = elephant();
  assert.ok(T.wearTack(F, e), 'it wears its howdah');
  T.updateTack(F, e, { rung: 0, dist: 5 });
  for (let i = 0; i < 200 && F.tack.pending; i++) await wait(), T.updateTack(F, e, { rung: 0, dist: 5 });
  assert.ok(F.tack.meshes.some((m) => m.item === 'howdah' && m.mesh.isSkinnedMesh), 'drawn, skinned to its bones');
  // at its bind pose: the rules' seats
  for (const n of ['mahout', 'seat1', 'seat6']) assert.ok(near(e.tackLocal[n], TACK.anchors.elephant[n].at, 1e-3), `${n} at rest`);
  const rest = [0, 1, 4].map((k) => seatPlace(e, k).hips);
  // its gait: the body up 0.12 m and rolled 4° (its stride's rise and sway), the chest with it
  const body = F.tack.bones.list.find((b) => b.name === 'body').o;
  body.position.y += 0.12;
  body.rotation.z += 4 * (Math.PI / 180);
  T.updateTack(F, e, { rung: 0, dist: 5 });
  const posed = [0, 1, 4].map((k) => seatPlace(e, k).hips);
  posed.forEach((q, k) => assert.ok(q[1] - rest[k][1] > 0.05, `seat ${k} rose with it`));
  assert.ok(Math.abs(posed[1][1] - rest[1][1] - 0.12) > 0.01, 'the left bench seat rolled with it, not only raised');
  // moved since it was drawn: the riders stay on it (its pose kept in its own frame)
  const at = seatPlace(e, 1).hips;
  e.p = [5, 0, 7];
  e.yaw = 0.6;
  const moved = seatPlace(e, 1).hips;
  const c = Math.cos(0.6), s = Math.sin(0.6);
  assert.ok(near(moved, [5 + at[0] * c + at[2] * s, at[1], 7 - at[0] * s + at[2] * c], 1e-6));
  // far off (no pose published, or one far from its rest): its rest place
  assert.ok(near(seatAnchor({ ...elephant(), tackLocal: { seat1: [9, 9, 9] } }, 'seat1'), TACK.anchors.elephant.seat1.rest, 1e-9));
  T.dropTack(F);
});

test('FEAT-480: a group\'s ride: the seats in order or picked, the men left over on foot', () => {
  assert.ok(RIDE_ANIMALS.elephant && RIDE_ANIMALS.horse);
  assert.equal(normalizeRide({ animal: 'zebra' }), null);
  assert.deepEqual(normalizeRide({ animal: 'elephant' }), { animal: 'elephant', count: 1 });
  assert.equal(normalizeRide({ animal: 'elephant', count: 99 }).count, RIDE_ANIMALS.elephant.most);
  const list = rideSeatList({ animal: 'elephant', count: 2 });
  assert.equal(list.length, 14);
  assert.deepEqual([list[7].animal, list[7].seat], [1, 0]);
  const A = seatAssignment({ animal: 'elephant', count: 1 }, 9);
  assert.deepEqual(A.seated.map((s) => s.man), [0, 1, 2, 3, 4, 5, 6]);
  assert.deepEqual(A.walkers, [7, 8]);
  // picked: man 3 the mahout, man 0 behind; a man picked twice taken once, one past the men none
  const B = seatAssignment({ animal: 'elephant', count: 1, seats: [3, null, null, null, 0, 3, 12] }, 5);
  assert.deepEqual(B.seated.map((s) => [s.man, s.seat]), [[3, 0], [0, 4]]);
  assert.deepEqual(B.walkers, [1, 2, 4]);
});

test('FEAT-480: a group with an elephant as its vehicle: its men seated in the howdah, ridden along the group\'s route', () => {
  const G = rideGroup();
  assert.match(describeGroup(G), /riding 1 × elephant/);
  const B = expandGroup({ def: G, name: G.name, seed: 2 });
  const el = B.animals.filter((a) => a.species === 'elephant');
  assert.equal(el.length, 1);
  assert.deepEqual(el[0].gear.tack, ['howdah']);
  assert.equal(el[0].cav.kind, 'ride');
  assert.equal(el[0].cav.charge, false);
  assert.deepEqual(el[0].cav.route, [[0, 0], [0, -30]]);
  const riders = B.enemies.filter((e) => e.rides != null);
  assert.equal(riders.length, 7, 'the mahout and six riders');
  assert.deepEqual(riders.map((e) => e.seat), [0, 1, 2, 3, 4, 5, 6]);
  assert.equal(B.enemies.length - riders.length, 1, 'one on foot');
  // in a world: seated as it is made, then along the route, every rider on his seat
  const obj = { ...groupObject(G, [civilian]), x: 40, z: 50 };
  const sim = createSimulation({ world: { size: [80, 10, 100], h: 0.5, ground: 'grass' }, weather: { windSpeed: 0 }, noFire: true, objects: [obj] });
  const w = sim.world;
  const a = w.animals.find((q) => q.species === 'elephant' && q.mountId != null);
  assert.ok(a, 'the elephant in the world');
  const seated = w.enemies.filter((e) => e.mount === a);
  assert.equal(seated.length, 7);
  const onSeat = () => {
    for (const e of seated) {
      const P = seatPlace(a, e.seat);
      assert.ok(near(e.p, P.root, 1e-6), `${e.name} seat ${e.seat} on it`);
      assert.equal(e.state, 'mounted');
      assert.equal(e.anim, P.anim);
    }
  };
  onSeat();
  assert.equal(a.rider?.seat, 0, 'the mahout drives');
  const z0 = a.p[2];
  for (let i = 0; i < 400; i++) sim.step(0.05);
  assert.ok(z0 - a.p[2] > 5, `along its route toward its second point: ${(z0 - a.p[2]).toFixed(1)} m`);
  assert.ok(Math.abs(a.p[0] - 40) < 4, 'on the route');
  onSeat();
  for (const e of seated) assert.ok(e.p.every(Number.isFinite));  // placed turned (90°): its route turned with it, as its walkers' patrol path is
  const sim2 = createSimulation({ world: { size: [100, 10, 80], h: 0.5, ground: 'grass' }, weather: { windSpeed: 0 }, noFire: true, objects: [{ ...obj, x: 70, z: 40, rotation: 90 }] });
  const a2 = sim2.world.animals.find((q) => q.species === 'elephant' && q.mountId != null);
  const x0 = a2.p[0];
  for (let i = 0; i < 400; i++) sim2.step(0.05);
  assert.ok(x0 - a2.p[0] > 5 && Math.abs(a2.p[2] - 40) < 4, `along its turned route: ${a2.p.map((v) => v.toFixed(1))}`);
});

test('FEAT-480: the editor\'s ridden animal: picked, its seats given, saved and read back', () => {
  installFakeDom();
  return import('../src/editor/groups/panel.js').then(({ mountGroupsPanel }) => {
    const S = memory();
    const lib = ensureGroups(S);
    const G0 = rideGroup({ ride: undefined });
    delete G0.behaviour.ride;
    lib.push(normalizeGroup(G0));
    saveGroups(lib, S);
    const box = document.createElement('div');
    document.body.append(box);
    const P = mountGroupsPanel(box, { groups: () => loadGroups(S), agents: () => [civilian], save: (L) => saveGroups(L, S), groupId: G0.id });
    P.section('behaviour');
    const q = (id) => P.el.props.querySelector(`[data-id="${id}"]`);
    assert.ok(q('grpRide'), 'the Ridden animal field');
    q('grpRide').value = 'elephant';
    q('grpRide').dispatch('change');
    assert.deepEqual(P.group().behaviour.ride, { animal: 'elephant', count: 1 });
    assert.ok(q('grpRideSeat-6'), 'a field for each seat');
    // man 3 the mahout: the seats picked
    q('grpRideSeat-0').value = '3';
    q('grpRideSeat-0').dispatch('change');
    assert.equal(P.group().behaviour.ride.seats[0], 3);
    assert.equal(P.group().behaviour.ride.seats.filter((v) => v === 3).length, 1, 'he left his old seat');
    P.flush();
    const back = loadGroups(S).find((g) => g.id === G0.id);
    assert.deepEqual(back.behaviour.ride, P.group().behaviour.ride, 'saved and read back');
    // exported and imported as JSON, placed in a scene: the same
    const [again] = importGroups([], exportGroups([back], [civilian]));
    assert.deepEqual(again.behaviour.ride, back.behaviour.ride);
    assert.deepEqual(groupObject(back, [civilian]).params.def.behaviour.ride, back.behaviour.ride);
    assert.deepEqual(normalizeGroup(JSON.parse(JSON.stringify(back))).behaviour.ride, back.behaviour.ride);
    // none again: gone from the group, a group without one as before (drawn again after the flush)
    P.section('behaviour');
    q('grpRide').value = 'none';
    q('grpRide').dispatch('change');
    assert.equal(P.group().behaviour.ride, undefined);
    assert.equal(normalizeGroup({ kind: 'squad' }).behaviour.ride, undefined);
    box.remove();
  });
});
