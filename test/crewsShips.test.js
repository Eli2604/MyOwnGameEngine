import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DISCIPLINES, NODES } from '../src/ai/skills.js';
import { postSkill, assignPosts, timeK, errK, crewOf, rateCrew, shipPosts, gunPosts, groupTactics, vehiclePosts } from '../src/ai/crewSkills.js';
import { startTraining, stepTraining, nextNode, TRAIN, trainForm, trainOfForm, trainAction } from '../src/ai/training.js';
import { squadFromAgents } from '../src/ai/agents.js';
import { SquadAI } from '../src/ai/squad.js';
import { vehicleOf, assignSeats } from '../src/ai/vehicles.js';
import { startBoarding, arcSlots } from '../src/ai/squadVehicle.js';
import { newStory, addNode, addEdge } from '../src/story/story.js';
import { StoryRunner } from '../src/story/runner.js';
import { Frigate } from '../src/vehicles/water/frigateSim.js';
import { Crew } from '../src/ai/crews/crew.js';
import { DECK_Y } from '../src/vehicles/water/frigateLayout.js';
import { damageOf, rigStruck, hullStruck, stepDamage, repair } from '../src/vehicles/core/shipDamage.js';
import { stepShipFire } from '../src/vehicles/water/shipFire.js';
import { stepShipParts, partsState, mastLoads, cutLine, igniteSail, arrowAboard, blastAboard, lowSide, dropMast, PARTS } from '../src/vehicles/water/shipParts.js';
import { partAt, vehiclePartHit, partsOf } from '../src/sim/vehicleParts.js';
import { wreckInput } from '../src/sim/suvParts.js';
import { makeTank, tankSpec, stepTank } from '../src/sim/tankDynamics.js';
import { dangling } from '../src/render/shipWreckage.js';

const DT = 1 / 30;
/** A frigate on her own (no world): her ship, and an F for the damage; sim: a world of events. */
function ship(o = {}) {
  const s = new Frigate({ sails: o.sails ?? 'set' });
  for (const Y of Object.values(s.yards)) Y.braceTarget = Y.brace = o.brace ?? 0.4;
  const F = { ship: s, level: 0, pr: { params: { seed: o.seed ?? 3 } }, mode: 'underWay', ...(o.F ?? {}) };
  const sim = { world: { time: 0, events: [] } };
  return { s, F, sim };
}
/** Step her n seconds in a wind (m/s, from dir), her parts with her (the cloth off: flat sails, as far from the camera). */
function sail(R, secs, U = 10, extra = null) {
  const { s, F, sim } = R;
  for (let k = 0; k < Math.round(secs / DT); k++) {
    s.step(DT, { wind: { speed: U, dir: 100 }, near: false });
    if (F.damage) stepDamage(sim, F, DT);
    if (F.fires?.length) stepShipFire(sim, F, DT);
    stepShipParts(sim, F, DT);
    sim.world.time += DT;
    extra?.();
  }
}
const names = (sim) => sim.world.events.map((e) => e.name);

/* ------------------------------------------------------------------ skills and posts */

test('the crew posts and the bow are in the skill tree; how good a man is at a post: his tree and his level, an unrated man as before', () => {
  assert.ok(DISCIPLINES.crew && DISCIPLINES.archery);
  for (const id of ['helm', 'seamanship', 'gunnery', 'loading', 'tankDriving', 'damageControl', 'fireParty', 'fireArrows']) assert.ok(NODES[id], id);
  assert.deepEqual(NODES.fireArrows.requires, ['bow']);
  // (no tree, no level: null, 1× everywhere)
  assert.equal(postSkill({}, 'gunner'), null);
  assert.equal(timeK(null), 1);
  assert.equal(errK(null), 1);
  // a regular is 1×
  assert.equal(postSkill({ skill: 'regular' }, 'gunner'), 0.5);
  assert.ok(Math.abs(timeK(0.5) - 1) < 1e-9);
  const gunner = { skill: 'veteran', skills: ['gunnery', 'loading', 'firearms'] };
  const novice = { skill: 'veteran', skills: ['firearms'] };
  assert.ok(postSkill(gunner, 'gunner') > 0.8, `a trained gunner (${postSkill(gunner, 'gunner')})`);
  assert.ok(postSkill(novice, 'gunner') < postSkill(gunner, 'gunner') - 0.2);
  assert.ok(postSkill({ skill: 'recruit', skills: [] }, 'gunner') < 0.15, 'untrained: next to nothing');
  assert.ok(timeK(postSkill(gunner, 'gunner')) < 0.85 && errK(postSkill(gunner, 'gunner')) < 0.5, 'quicker, steadier');
  // a tank's driver: tank driving over a car's
  const tanker = { skill: 'regular', skills: ['car', 'tankDriving'] }, carMan = { skill: 'regular', skills: ['car'] };
  assert.ok(postSkill(tanker, 'driver', 'tank') > postSkill(carMan, 'driver', 'tank'));
  assert.deepEqual(vehiclePosts('tank', 4), ['driver', 'gunner', 'commander', 'loader']);
});

test('a group fills its posts by skill: the best driver at the wheel, the archer kept for his bow, the medic; its skills shape its tactics', () => {
  const archer = { name: 'Ash', skill: 'regular', skills: ['bow', 'fireArrows', 'car'] };
  const archer2 = { name: 'Bram', skill: 'regular', skills: ['bow', 'fireArrows'] };
  const driver = { name: 'Cole', skill: 'regular', skills: ['car', 'offroad', 'motorcycle', 'bicycle'] };
  const medic = { name: 'Dana', skill: 'regular', skills: ['medic', 'firearms'] };
  const A = assignPosts([archer, archer2, driver, medic], [{ post: 'driver' }, { post: 'medic' }, { post: 'archer', n: 2 }]);
  assert.equal(A.of.get(driver), 'driver');
  assert.equal(A.of.get(medic), 'medic');
  assert.equal(A.of.get(archer), 'archer', 'the archer who can drive is kept for his bow: another drives better');
  const T = groupTactics([archer, archer2, driver, medic], null, { vehicle: 'car' });
  assert.equal(T.style, 'fire', T.why);
  assert.ok(T.posts.some((p) => p.post === 'driver' && p.name === 'Cole'));
  assert.ok(T.morale > 0.5, 'a medic with them');
  // a marksman and no breach drills: from range
  const sniper = { name: 'Eve', skill: 'veteran', skills: ['firearms', 'sniperRifle'] };
  assert.equal(groupTactics([sniper, { name: 'F', skill: 'regular', skills: ['firearms'] }], ['defend']).style, 'standoff');
  // a squad designed in the Rig: its men's posts saved in the scene, its tactics in its params
  const sq = squadFromAgents({ name: 'Rangers', members: [{ kind: 'human', name: 'Ash', skills: archer.skills }, { kind: 'human', name: 'Bram', skills: archer2.skills }, { kind: 'human', name: 'Cole', skills: driver.skills }], vehicle: 'jeep' });
  assert.equal(sq.params.style, 'fire');
  assert.equal(sq.params.men.find((m) => m.name === 'Cole').post, 'driver');
  // and the seat at the wheel goes to him when they mount (ai/vehicles.js assignSeats)
  const boat = { kind: 'boat', p: [10, 0, 0], yaw: 0, params: { length: 4.3, beam: 1.45, thwarts: 3 } };
  const B = vehicleOf(boat);
  const men = [{ p: [0, 0, 0], skill: 'regular', skills: ['bow'] }, { p: [0, 0, 1], skill: 'regular', skills: ['bow'] }, { p: [0, 0, 2], skill: 'veteran', skills: ['helm', 'seamanship'] }];
  const S = assignSeats(B, men);
  assert.equal(B.seats[S.get(men[2])].drive, true, 'the helmsman takes the helm, not the man before the last');
});

test('a tank crew by its skills: an elite loader reloads quicker, a recruit gunner lays off; a ship\'s gun crews and helm by theirs', () => {
  const V = (g, l) => ({ td: {}, spec: { tracked: true }, seats: [{ who: { skill: 'regular', skills: ['car', 'tankDriving'] } }, { who: { skill: 'regular', skills: ['radio', 'command'] } }, { who: g }, { who: l }] });
  const good = crewOf(V({ skill: 'elite', skills: ['gunnery', 'firearms'] }, { skill: 'elite', skills: ['loading'] }));
  const poor = crewOf(V({ skill: 'recruit', skills: [] }, { skill: 'recruit', skills: [] }));
  assert.ok(good.k.reload < 0.86 && poor.k.reload > 1.25, `reload ×${good.k.reload.toFixed(2)} / ×${poor.k.reload.toFixed(2)}`);
  assert.ok(good.k.lay < 0.5 && poor.k.lay > 1.6);
  assert.ok(good.k.drive > 1);
  // unrated men (an old scene): 1× everywhere
  const old = crewOf({ td: {}, seats: [{ who: {} }, { who: {} }] });
  assert.deepEqual(old.k, { reload: 1, lay: 1, drive: 1 });
  // a ship's crew rated: her helmsman, her carpenter's party, her gun crews in their places by skill
  const s = new Frigate({ sails: 'set' });
  const C = new Crew(s, { size: 50, seed: 4 });
  rateCrew(C, { level: 'elite', seed: 5 });
  const F = { ship: s, crew: C, level: 0 };
  shipPosts(F);
  assert.ok(F.posts.helm.skills.includes('helm'), 'a helmsman at the wheel');
  assert.ok(F.posts.carpenters.every((m) => m.skills.includes('damageControl')), 'the carpenter and his mates');
  assert.ok(s.helmK > 1 && s.sailK > 1 && F.crewK.repair < 1, 'elite: quicker at the helm, the sails, the repairs');
  const four = C.men.slice(4, 8);
  const [cap, , ld] = gunPosts(four);
  assert.ok(cap.skills.includes('gunnery'), 'the gunlayer is the gun captain');
  assert.ok(ld.skills.includes('loading'));
  // at quarters: an elite crew's drill quicker than an unrated one's
  C.order('beatToQuarters', 'starboard');
  for (let k = 0; k < 4; k++) C.step(0.1);
  const gcs = Object.values(C.guns);
  assert.ok(gcs.length > 0 && gcs.every((g) => g.k < 0.95), `their drill × ${gcs[0]?.k}`);
  const s2 = new Frigate({ sails: 'set' });
  const C2 = new Crew(s2, { size: 50, seed: 4 });
  C2.order('beatToQuarters', 'starboard');
  for (let k = 0; k < 4; k++) C2.step(0.1);
  assert.ok(Object.values(C2.guns).every((g) => g.k === 1), 'unrated: as before');
});

/* ------------------------------------------------------------------ training */

test('skills gained by training at a place: a camp teaches the bow, then fire arrows; away from it he learns nothing; the Story waits for it', () => {
  const w = { time: 0, events: [] };
  const man = { name: 'Ana', p: [0, 0, 0], skill: 'recruit', archetype: 'soldier' };
  const T = startTraining(w, man, { kind: 'camp', at: [0, 0, 0], r: 10, nodes: ['fireArrows'] });
  assert.ok(Array.isArray(man.skills) && !man.skills.includes('bow'), 'given his tree to learn into');
  assert.equal(nextNode(man, T.place), 'bow', 'what leads to what he came for first');
  // away from the camp: nothing
  man.p = [50, 0, 0];
  for (let t = 0; t < 120; t++) stepTraining(w, 1);
  assert.ok(!man.skills.includes('bow'));
  man.p = [2, 0, 1];
  let t = 0;
  for (; t < 400 && !man.skills.includes('fireArrows'); t++) stepTraining(w, 1);
  assert.ok(man.skills.includes('bow') && man.skills.includes('fireArrows'), man.skills.join(','));
  const need = 1 * TRAIN.perPoint * TRAIN.newDiscipline + 2 * TRAIN.perPoint;
  assert.ok(Math.abs(t - need) < 3, `${t} s of training (${need})`);
  assert.deepEqual(w.events.filter((e) => e.type === 'skillLearnt').map((e) => e.node), ['bow', 'fireArrows']);
  assert.ok(w.events.some((e) => e.type === 'trainingDone'));
  assert.ok(postSkill(man, 'archer') > 0.4, 'and he is an archer now');
  // a master teaches only what he knows, to the highest tier
  const master = { skills: ['bow', 'volley'] };
  const pupil = { name: 'Ben', p: [0, 0, 0], skills: ['bow'] };
  assert.equal(nextNode(pupil, { kind: 'master', master }), 'volley');
  // the Story: { train } as an action, a node waiting for the skill learnt
  const S = newStory('Learning');
  const start = S.nodes[0];
  const camp = addNode(S, { kind: 'moment', label: 'At the camp' });
  const end = addNode(S, { kind: 'ending', label: 'An archer' });
  addEdge(S, start.id, camp.id, { action: { train: { place: 'camp', nodes: ['fireArrows'], at: [0, 0, 0] } } });
  addEdge(S, camp.id, end.id, { when: { event: 'skillLearnt', match: { node: 'fireArrows' } } });
  const w2 = { time: 0, events: [] };
  const hero = { name: 'Cai', p: [1, 0, 0], skill: 'regular', archetype: 'soldier' };
  const R = new StoryRunner({ getSim: () => ({ world: w2, ai: { player: hero } }) });
  R.start(S);
  for (let k = 0; k < 400 && !R.run.done; k++) R.frame(1);
  assert.ok(R.run.done && R.run.at === end.id, `the story went on when he learnt it (${R.run.at})`);
  assert.ok(hero.skills.includes('fireArrows'));
});

test('the Story editor’s form for training (PLAN3 DI): the action as text and back, what is not known left out', () => {
  // (empty: you, where you stand, the place's reach and disciplines)
  assert.deepEqual(trainForm({ place: 'school' }), { place: 'school', who: '', at: '', r: '', disciplines: '', nodes: '', master: '' });
  assert.deepEqual(trainOfForm(trainForm({ place: 'school' })).train, { place: 'school' });
  // a master's, every field, labels taken for ids, an unknown one reported
  const { train, unknown } = trainOfForm({ place: 'master', who: 'Cai', at: '12, 30', r: '8', disciplines: 'Archery, military, juggling', nodes: 'fireArrows, Firearms', master: 'Old Ben' });
  assert.deepEqual(train, { place: 'master', who: 'Cai', at: [12, 30], r: 8, disciplines: ['archery', 'military'], nodes: ['fireArrows', 'firearms'], master: 'Old Ben' });
  assert.deepEqual(unknown, ['juggling']);
  // back to the form as it was written (by id), and the same action again
  assert.deepEqual(trainOfForm(trainForm(train)).train, train);
  // (a master only at a master's; 'player' is you; a 3-point place as x, z)
  assert.equal(trainOfForm({ place: 'camp', master: 'Old Ben', who: 'player' }).train.master, undefined);
  assert.equal(trainOfForm({ place: 'camp', who: 'player' }).train.who, undefined);
  assert.equal(trainForm({ place: 'camp', at: [1, 0, 2] }).at, '1, 2');
  // the form's action runs: Cai starts training at the camp where it says
  const w = { time: 0, events: [] };
  const cai = { name: 'Cai', p: [12, 0, 30], skill: 'regular', archetype: 'soldier' };
  const T = trainAction(w, trainOfForm({ place: 'camp', who: 'Cai', at: '12, 30', nodes: 'fireArrows' }).train, { find: (n) => (n === 'Cai' ? cai : null) });
  assert.ok(T && T.place.at[0] === 12 && T.place.at[2] === 30 && T.place.nodes[0] === 'fireArrows');
});

/* ------------------------------------------------------------------ securing a vehicle */

const solid = (x, y) => y < 0;
function team(o = {}) {
  const ms = [['CMD', -2, 0], ['R1', -0.7, 0.4], ['MG', 0.7, 0.2], ['R2', 2, 0.5], ['R3', 1, -1]].map(([r, x, z]) => ({ p: [x, 0, z], yaw: Math.PI, squad: r, unit: 'Alpha', health: 100, mag: 30, mags: 5, skill: 'regular' }));
  const log = [];
  const foes = o.foes ?? [];
  const sq = new SquadAI({
    unit: 'Alpha', members: () => ms, solid, lineOfSight: () => true, seed: 3, floor: () => 0,
    bounds: [-30, -30, 30, 40], threat: o.threat ?? null, hostiles: () => foes,
    radio: (m, t) => log.push(`radio: ${t}`), shout: (m, t) => log.push(`${m.squad}: ${t}`), fire: () => {},
    vehicles: () => o.vehicles ?? [], retreat: { order: false },
  });
  return { sq, ms, log, foes };
}

test('securing a vehicle before getting in: suspecting a threat, a ring covering every arc, a man round it looking under and in, "clear", then they mount', () => {
  const boat = { kind: 'boat', p: [0, 0, 14], yaw: 0, params: { length: 5.5, beam: 1.8, thwarts: 4 } };
  const { sq, ms, log } = team({ vehicles: [boat] });
  sq.suspect = true;
  const V = vehicleOf(boat);
  const B = startBoarding(sq, V, { men: ms, lead: ms[0], why: 'backup', dest: [0, 0, 60] });
  assert.ok(B && B.secure, 'suspecting: it is secured first');
  const facing = [];
  for (let t = 0; t < 120 && sq.board && !['depart', 'move'].includes(sq.board.phase); t += 0.05) {
    sq.step(0.05);
    if (sq.board?.phase === 'secure' && sq.board.sec?.t > 8) for (const m of sq.board.sec.ring) if (m.arc) facing.push(m);
  }
  const L = sq.vehicleLog;
  const iArc = L.findIndex((l) => /^vehicle:secure:arcs:\d/.test(l)), iChk = L.findIndex((l) => /^vehicle:secure:check:/.test(l));
  const iClr = L.indexOf('vehicle:secure:clear'), iB1 = L.findIndex((l) => /^vehicle:board:/.test(l));
  assert.ok(iArc >= 0 && iChk > iArc && iClr > iChk && iB1 > iClr, L.join(' | '));
  assert.ok(log.some((l) => /Covering arcs/.test(l)) && log.some((l) => /Vehicle clear/.test(l)), log.join(' | '));
  // a full ring: the arcs spread all round it
  const S = sq.lastBoard?.sec ?? sq.board?.sec;
  const angs = [...S.arcs.values()].map((A) => Math.atan2(A.at[2] - 14, A.at[0]));
  const spread = Math.max(...angs) - Math.min(...angs);
  assert.ok(S.ring.length >= 3 && spread > Math.PI, `all round (${S.ring.length} men, ${spread.toFixed(2)} rad)`);
  assert.ok(facing.length > 0, 'the ring at their arcs, facing out');
  assert.ok(ms.every((m) => !m.vehTask || m.vehTask.kind === 'aboard' || m.inVehicle), 'all in');
  // arcSlots on its own: the first arc on the threat's side
  const A = arcSlots(V, ms.slice(0, 4), [0, 0, 40]);
  const a0 = A.get(ms[0]).at;
  assert.ok(a0[2] > 14 + 3, 'towards the threat');
});

test('a hostile at the vehicle while they check it: "Contact at the vehicle!", the boarding given up; not suspecting, falling back under fire, they get in as before', () => {
  const boat = { kind: 'boat', p: [0, 0, 14], yaw: 0, params: { length: 5.5, beam: 1.8, thwarts: 4 } };
  const { sq, ms, log, foes } = team({ vehicles: [boat] });
  sq.suspect = true;
  startBoarding(sq, vehicleOf(boat), { men: ms, lead: ms[0], why: 'backup', dest: [0, 0, 60] });
  for (let t = 0; t < 60 && sq.board; t += 0.05) {
    sq.step(0.05);
    if (sq.board?.phase === 'secure' && !foes.length) foes.push({ p: [3, 0, 17] });
  }
  assert.ok(sq.vehicleLog.includes('vehicle:secure:contact') && sq.vehicleLog.includes('vehicle:abort:contact at the vehicle'), sq.vehicleLog.join(' | '));
  assert.ok(log.some((l) => /Contact at the vehicle/.test(l)));
  // a retreat under fire, nothing suspected: no securing (the guards round it as they get in, as before)
  const T2 = team({ vehicles: [{ kind: 'boat', p: [0, 0, 14], yaw: 0, params: { length: 5.5, beam: 1.8, thwarts: 4 } }], threat: [0, 0, -14] });
  const B2 = startBoarding(T2.sq, vehicleOf(T2.sq.host.vehicles()[0]), { men: T2.ms, lead: T2.ms[0], why: 'retreat', face: [0, 0, -14] });
  assert.equal(B2.secure, false);
});

/* ------------------------------------------------------------------ ship: lines, masts, sails */

test('round shot parts the lines it passes; a sheet parted, its sail flogs and draws little, and she slows; a halyard gone, the sail comes down', () => {
  const A = ship(), B = ship();
  const L = A.s.L.rigging.find((r) => r.id === 'main.shroud.port.3');
  const mid = [(L.from[0] + L.to[0]) / 2, (L.from[1] + L.to[1]) / 2, (L.from[2] + L.to[2]) / 2];
  // (a ball's step past it, outboard of her masts and their halyards)
  rigStruck(A.sim, A.F, [mid[0], mid[1], mid[2] + 2], [mid[0], mid[1], mid[2] - 0.6]);
  assert.ok(!A.s.parted?.['mainCourse.halyard'], 'only what it passed');
  assert.ok(A.s.parted?.['main.shroud.port.3'], `parted: ${Object.keys(A.s.parted ?? {}).join(', ')}`);
  assert.ok(A.sim.world.events.some((e) => e.type === 'shipPart' && e.by === 'shot'));
  // the sheets of her courses and topsails cut (a blade): flogging
  for (const id of ['mainCourse', 'foreCourse', 'mainTopsail', 'foreTopsail']) for (const sh of A.s.sails[id].def.sheets) cutLine(A.sim, A.F, sh, 'blade');
  sail(A, 40);
  sail(B, 40);
  assert.ok(A.s.sails.mainCourse.flogging && A.s.sails.mainCourse.keep <= PARTS.flog + 1e-9);
  assert.ok(A.s.state.speed < B.s.state.speed * 0.9, `slower: ${A.s.state.knots.toFixed(2)} kn against ${B.s.state.knots.toFixed(2)} kn`);
  // a halyard parted: it cannot be set
  cutLine(A.sim, A.F, A.s.sails.mizzenTopsail.def.halyard, 'blade');
  sail(A, 2);
  assert.equal(A.s.sails.mizzenTopsail.setTarget, 0);
  assert.equal(A.s.sails.mizzenTopsail.keep, 0);
  // her lines spliced at a yard
  repair(A.s, 'lines', 99);
  assert.equal(Object.keys(A.s.parted).length, 0);
});

test('a mast held by its rigging: its weather shrouds shot away, the load breaks it; it goes over the side to leeward and its wreckage, alongside, heels her and drags her round until her men cut it away', () => {
  const R = ship({ F: {} });
  sail(R, 30, 14);
  const ML0 = mastLoads(R.F);
  assert.ok(ML0.main.M < ML0.main.cap * 0.6, 'all standing: it holds with room to spare');
  // the weather side's shrouds and backstays of the mainmast cut
  const fz = Object.values(R.s.sails).reduce((a, q) => a + q.F[2], 0);
  const weather = fz > 0 ? 'starboard' : 'port';
  const ids = R.s.L.rigging.filter((r) => r.mast === 'main' && r.side === weather && /shroud|backstay|futtock/.test(r.kind)).map((r) => r.id);
  for (const id of ids) cutLine(R.sim, R.F, id, 'shot');
  sail(R, 15, 14);
  assert.equal(partsState(R.F).masts.main, 'gone', JSON.stringify(mastLoads(R.F)));
  const f = R.s.mastFall.main;
  assert.ok(f && Math.abs(f.side) === 1 && f.t >= 0, 'over one side or the other');
  assert.ok(names(R.sim).some((n) => /the main mast goes over the side \(its rigging/.test(n)), names(R.sim).join(' | '));
  assert.ok(R.s.sails.mainCourse.lost && R.s.sails.mainTopsail.lost);
  // alongside on its rigging: heeled to it; a crew rated cuts it away
  sail(R, 20, 14);
  assert.ok(R.F.wreckage[0].attached && R.s.partLoads.length >= 1);
  assert.ok(R.s.partLoads.some((l) => Math.sign(l.at[2]) === f.side && l.F[1] < 0), 'its weight on her side');
  // (in a calm, nothing else heeling her: she lies over to it)
  const Q = ship();
  sail(Q, 3, 2);
  dropMast(Q.sim, Q.F, 'fore', 'test');
  sail(Q, 30, 2);
  assert.equal(lowSide(Q.s).z, Q.s.mastFall.fore.side, 'she lies over to the wreck');
  assert.ok(lowSide(Q.s).heel > 0.01, `heeled ${lowSide(Q.s).heel.toFixed(3)} rad`);
  R.F.damageControl = true;
  R.F.crew = { men: Array.from({ length: 10 }, () => ({ p: [0, 4, 0] })) };
  sail(R, PARTS.cutAway + 2, 14);
  assert.ok(!R.F.wreckage[0].attached, 'cut away');
  // drawn: its fall (the pivot) is the drawing's, a stepped mast clears it
  repair(R.s, 'masts', 'main');
  assert.ok(!R.s.mastFall.main && !R.s.mastLost.main);
});

test('too much sail in a gale: her topgallants blow out of their bolt-ropes; her masts hold', () => {
  const R = ship();
  sail(R, 30, 22);
  const st = partsState(R.F);
  assert.ok(st.sails.mainTopgallant.lost || st.sails.foreTopgallant.lost, JSON.stringify(st.sails));
  assert.ok(!st.sails.mainCourse.lost, 'the courses stand');
  assert.deepEqual(Object.values(st.masts), ['standing', 'standing', 'standing']);
  // and a breeze holds all of it
  const Q = ship();
  sail(Q, 30, 12);
  assert.ok(Object.values(partsState(Q.F).sails).every((s) => !s.lost));
});

test('a sail burning: the fire goes up to the sail over it, burning scraps fall on her deck, its sheets and halyard burn through, it burns away', () => {
  const R = ship();
  sail(R, 2, 10);
  igniteSail(R.sim, R.F, 'mainCourse', 'a fire arrow');
  sail(R, 45, 10);
  const st = partsState(R.F);
  assert.ok(st.sails.mainCourse.burnt && st.sails.mainCourse.lost, JSON.stringify(st.sails.mainCourse));
  assert.ok(st.sails.mainTopsail.burn > 0 || st.sails.mainTopsail.burnt, 'up to the topsail');
  assert.ok(R.F.fires?.length > 0 && R.F.fires.some((f) => /burning canvas/.test(f.why)), 'scraps on her deck');
  assert.ok(st.parted.includes('mainCourse.halyard') || st.parted.some((id) => /mainCourse\.sheet/.test(id)), st.parted.join(', '));
});

test('fire arrows on her: into a sail (alight), into her deck (a fire), into a man (hurt, a fire at his feet); a fire on deck spreads downwind and burns through', () => {
  const R = ship();
  sail(R, 2, 8);
  const q = R.s.sails.mainCourse;
  let lit = false;
  for (let k = 0; k < 8 && !lit; k++) {
    assert.ok(arrowAboard(R.sim, R.F, R.s.toWorld(q.ce), { burnLeft: 20 }));
    lit = q.burn > 0;
  }
  assert.ok(lit, 'the sail alight');
  // her deck
  let fire = false;
  for (let k = 0; k < 30 && !fire; k++) {
    assert.ok(arrowAboard(R.sim, R.F, R.s.toWorld([6, DECK_Y.upper + 0.3, 1.2]), { burnLeft: 20 }));
    fire = (R.F.fires ?? []).some((f) => /fire arrow in her deck/.test(f.why));
  }
  assert.ok(fire, 'a fire in her deck');
  // a man
  const man = { p: [-4, DECK_Y.upper, 2], hurt: null };
  R.F.crew = { men: [man] };
  assert.ok(arrowAboard(R.sim, R.F, R.s.toWorld([-4, DECK_Y.upper + 1.3, 2]), { burnLeft: 20 }));
  assert.ok(man.hurt && man.burning, 'struck and burning');
  // a fire on her upper deck, left to burn: it spreads, and burns through to the gun deck
  const D = ship();
  D.F.fires = [{ q: [2, DECK_Y.upper + 0.2, 0], size: 2.6, t: 0, why: 'test', party: [] }];
  D.s.wind = { speed: 9, dir: 0 };
  for (let k = 0; k < Math.round(62 / DT); k++) {
    stepShipFire(D.sim, D.F, DT);
    stepShipParts(D.sim, D.F, DT);
  }
  assert.ok(D.F.fires.length >= 3, `spread (${D.F.fires.length} fires)`);
  assert.ok(D.F.fires.some((f) => f.q[1] < DECK_Y.upper - 1), 'through to the gun deck');
  assert.ok(names(D.sim).some((n) => /spreads along her deck/.test(n)));
});

test('her hull breached: she takes on water, lists to the holes and settles; her rudder struck: she answers her helm less', () => {
  const R = ship();
  sail(R, 3, 6);
  const y0 = R.s.toWorld([0, 0, 0])[1];
  for (let k = 0; k < 4; k++) hullStruck(R.sim, R.F, [-6 + 4 * k, -1.2, 5.4], [0, 0, -1], 3e5, { hole: 0.08 });
  sail(R, 90, 6);
  const D = damageOf(R.F);
  assert.ok(D.water > 30, `water ${D.water.toFixed(1)} m³`);
  assert.equal(lowSide(R.s).z, 1, 'she lists to port, the holes\' side');
  assert.ok(R.s.toWorld([0, 0, 0])[1] < y0 - 0.15, 'settled');
  // the rudder
  const A = ship(), B = ship();
  hullStruck(A.sim, A.F, [-21.6, 1.0, 0.4], [1, 0, 0], 4e5);
  hullStruck(A.sim, A.F, [-21.6, 0.5, -0.4], [1, 0, 0], 4e5);
  assert.ok(damageOf(A.F).rudder < 0.6 && A.s.rudderK < 0.6);
  sail(A, 8, 10);
  sail(B, 8, 10);
  for (const X of [A, B]) X.s.helm(1, 0.3);
  const h0 = [A.s.body.yaw, B.s.body.yaw];
  sail(A, 40, 10);
  sail(B, 40, 10);
  const turnA = Math.abs(A.s.body.yaw - h0[0]), turnB = Math.abs(B.s.body.yaw - h0[1]);
  assert.ok(Math.abs(A.s.rudder.angle) < Math.abs(B.s.rudder.angle) - 0.1, `the rudder goes over less (${A.s.rudder.angle.toFixed(2)} / ${B.s.rudder.angle.toFixed(2)})`);
  assert.ok(turnA < turnB, `she turns less (${turnA.toFixed(2)} / ${turnB.toFixed(2)} rad)`);
});

test('her gear and load: a cargo weighs her down; each gun fired takes its powder and shot; with no powder in her magazine a fire there does not blow her up', () => {
  const A = ship(), B = ship();
  A.F.load = { cargo: { kind: 'grain', kg: 120000, secured: true }, powder: 6000, shot: 30000 };
  sail(A, 25, 4);
  sail(B, 25, 4);
  assert.ok(A.s.toWorld([0, 0, 0])[1] < B.s.toWorld([0, 0, 0])[1] - 0.15, `deeper laden (${A.s.toWorld([0, 0, 0])[1].toFixed(2)} vs ${B.s.toWorld([0, 0, 0])[1].toFixed(2)})`);
  // a gun fired (her fx: what src/vehicles/water/frigateWorld.js hears)
  A.s.emit('muzzle', A.s.toWorld([0, 2, 5.5]), { gun: Object.keys(A.s.guns)[0], dir: [0, 0, 1] });
  sail(A, 0.2, 4);
  assert.ok(A.F.load.powder < 6000 && A.F.load.shot < 30000);
  // the magazine
  for (const [pw, boom] of [[50, false], [6000, true]]) {
    const R = ship();
    R.F.load = { cargo: null, powder: pw, shot: 0 };
    R.F.fires = [{ q: [-6, DECK_Y.gun + 0.2, 0], size: 5, t: 80, why: 'test', party: [] }];
    stepShipFire(R.sim, R.F, DT);
    assert.equal(!!R.F.exploded, boom, `powder ${pw} kg`);
    if (boom) assert.ok(R.sim.world.events.find((e) => e.type === 'explosion').energy > 1e10);
  }
});

test('a blast in her rig: the lines round it parted, the sails torn; a heavy one at a mast’s foot breaks it', () => {
  const R = ship();
  sail(R, 2, 8);
  const r1 = blastAboard(R.sim, R.F, R.s.toWorld([1, 13, 3]), 2e6);
  assert.ok(r1.lines.length > 0 && r1.sails.length > 0, JSON.stringify(r1));
  assert.equal(partsState(R.F).masts.main, 'standing');
  const r2 = blastAboard(R.sim, R.F, R.s.toWorld([1.5, 5, 0]), 3e7);
  assert.equal(r2.mast, 'main');
  assert.equal(partsState(R.F).masts.main, 'gone');
  assert.ok(R.s.mastFall.main);
  assert.equal(blastAboard(R.sim, R.F, R.s.toWorld([0, 5, 200]), 3e7), null, 'far off: nothing');
});

/* ------------------------------------------------------------------ vehicles */

test('vehicles piece by piece: a tyre shot flat pulls it, a wheel broken drags it; the steering jammed; a tank\'s track thrown, it only slews; its engine hit, less power', () => {
  const c = { spec: { L: 4.2, W: 1.8 }, input: { steer: 0, throttle: 1 }, u: 12 };
  assert.equal(partAt(c, 'tyres', [1.3, 0.3, 0.8]), 'wheel1');
  assert.equal(partAt(c, 'tyres', [-1.3, 0.3, -0.8]), 'wheel2');
  vehiclePartHit(c, 'wheel1', 0.6);
  // (the tyre holed: it goes down by its hole and the dynamics pull, sim/tyres.js; no input pull)
  assert.ok(c.tyre[1].holes > 0 && c.wreck.wheels[1] === 0 && c.wreck.pull === 0);
  vehiclePartHit(c, 'wheel1', 0.5);
  assert.equal(c.wreck.wheels[1], 2, 'broken');
  assert.equal(c.wreck.vmax, 5);
  c.input = { steer: 0.3, throttle: 1 };
  vehiclePartHit(c, 'steering', 1);
  c.input = { steer: -0.8, throttle: 1 };
  wreckInput(c);
  assert.equal(c.input.steer, 0.3, 'jammed where it was');
  vehiclePartHit(c, 'engine', 0.6);
  c.input = { steer: 0, throttle: 1 };
  wreckInput(c);
  assert.ok(c.input.throttle <= 0.4 + 1e-9, 'its power down');
  assert.ok(partsOf(c).power < 0.5);
  // a tank: low on its side, its track
  const T = makeTank(tankSpec(), { x: 0, y: 0, z: 0 });
  assert.equal(partAt(T, 'cabin', [0, 0.6, 1.6]), 'trackR');
  const U = makeTank(tankSpec(), { x: 0, y: 0, z: 0 });
  vehiclePartHit(T, 'trackL', 1);
  assert.ok(partsOf(T).vmax <= 1.5);
  for (const X of [T, U]) {
    for (let k = 0; k < 150; k++) {
      X.input = { throttle: 0.6, steer: 0 };
      stepTank(X, DT, {});
    }
  }
  const dT = Math.hypot(T.x, T.z), dU = Math.hypot(U.x, U.z);
  assert.ok(dU > 3 * dT, `the sound one drove off (${dU.toFixed(1)} m), the other slewed (${dT.toFixed(1)} m)`);
  assert.ok(Math.abs(T.yaw) > 0.2, `round its dead track (${T.yaw.toFixed(2)} rad)`);
});

test('drawn: a parted line hangs from its upper end, streaming to leeward', () => {
  const pts = [[0, 6, 5], [0, 14, 3], [0.5, 22, 0.5]];
  const d = dangling(pts, [10, 0, 0]);
  assert.deepEqual(d[0], [0.5, 22, 0.5]);
  assert.ok(d[d.length - 1][1] < 22 - 4 && d[d.length - 1][0] > 0.5, JSON.stringify(d));
});

test('costs: her parts a step, a crew\'s posts', () => {
  const R = ship();
  R.F.load = { cargo: { kind: 'rum', kg: 20000 }, powder: 6000, shot: 30000 };
  sail(R, 10, 14);
  const c = R.F.partsCost;
  assert.ok(c.avg < 0.5, `${c.avg.toFixed(3)} ms a step`);
  const s = new Frigate();
  const C = new Crew(s, { size: 50, seed: 2 });
  rateCrew(C, { level: 'regular' });
  const t0 = performance.now();
  for (let k = 0; k < 20; k++) shipPosts({ ship: s, crew: C });
  const ms = (performance.now() - t0) / 20;
  assert.ok(ms < 5, `shipPosts ${ms.toFixed(2)} ms (every 5 s)`);
  console.log(`# costs: shipParts ${c.avg.toFixed(4)} ms/step (max ${c.max.toFixed(3)}), shipPosts ${ms.toFixed(3)} ms`);
});
