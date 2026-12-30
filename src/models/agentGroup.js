/**
 * A group of agents (the 👥 Groups module: ai/groups.js) placed in a scene: one object that expands
 * into its members when the world is built, in the group's formation, keeping its behaviour:
 *
 *  - its men: a squad of their own (models/squad.js: the squad AI, its tactics drilled, its call sign
 *    and side; a patrol walks its route, drawn as the object's patrol path: editable in Edit world,
 *    editor/patrolPanel.js; a crew boards its vehicle);
 *  - its dogs (sim/dogs.js: at a squad's heel; a pack's ranging round where they are; a herd's dog
 *    guarding it), its animals (sim/animals.js: one herd, its species' grazing and flight in
 *    sim/herds.js; a flock of birds that lifts off and settles together), its apes (sim/apes.js: a
 *    troop behind its silverback), its fish (sim/seaLife.js: a school, each fish a boid);
 *  - its vehicles: objects beside it (its children), crewed by its men;
 *  - a ship's crew (behaviour.vessel: PLAN3 GO): the vessel its child (a frigate at sea), its men
 *    aboard her at her stations with their orders (src/ai/crews/crewGroups.js), none of them on the ground;
 *  - a cohort or a troop of horse in its drill (behaviour 'drill' on a historic formation: ai/formations.js):
 *    a formation (models/formation.js, sim/formations.js) of its men as they were designed, its first
 *    order, the next after a while, on the threat (horse archers: their horses with them).
 *
 * Every member carries the group's name (`group`): the Story names groups (story/story.js).
 * Its behaviour graph (WP-GROUPFLOW5): run in Play where it is set to (ai/groupFlowPresets.js playFlowOf): a 'groupFlow'
 * prop where the group stands, { group, kind, flow, seed }, that sim/groupFlows.js steps on the world; an ape group's
 * copy of the apes graph its troop's own (the apes prop's flow, sim/apes.js); a copy set to drive the city (drives,
 * drivesFlow) driving it while the scene plays, editor or not.
 * The params hold the group's id and a copy of its definition, its agents' own with it (def): the
 * scene loads without the library.
 */
import { PATROL_PARAMS } from '../ai/patrol.js';
import { normalizeGroup, placeMembers, groupVehicles, SIDES, UNITS, groupSide, isFaction, rigForMember, primaryModeOf } from '../ai/groups.js';
import { agentToMan } from '../ai/agents.js';
import squad from './squad.js';
import animal, { SPECIES } from './animal.js';
import { BREEDS } from './dog.js';
import formation from './formation.js';
import { DRILLS } from '../ai/formations.js';
import { FACTION_IDS } from '../ai/factions.js';
import { playFlowOf, drivesFlowOf, shapedLike } from '../ai/groupFlowPresets.js';
// (the squad driver the scenes' groups' graphs use, added to sim/flowHost.js as it loads: WP-GROUPFLOW5)
import '../ai/groupFlowPlay.js';

const defaults = (M) => Object.fromEntries(Object.entries(M.params).map(([k, s]) => [k, s.value]));

/** The members of a group's definition as the world takes them (a model's build: enemies, dogs, animals, props, seaLife). */
export function expandGroup(p) {
  const G = normalizeGroup(p.def ?? {});
  // (its faction, FEAT-268: the scene's own over the group's; else a side changed in the scene, else the group's)
  const side = isFaction(p.faction) ? p.faction : p.side && p.side !== G.side ? SIDES[p.side]?.side ?? 'red' : groupSide(G);
  const unit = p.unit ?? G.unit;
  const name = p.name || G.name;
  const L = placeMembers(G, []);
  const out = { prims: [], enemies: [], dogs: [], animals: [], props: [], seaLife: [] };
  // (WP-GROUPFLOW5: its graph run in Play (sim/groupFlows.js), an ape group's copy of the apes graph its troop's; a copy
  // set to drive the city, the scene's while it plays)
  const flow = playFlowOf(G);
  const troopFlow = flow && L.some((m) => m.as === 'ape') && shapedLike(flow, 'apes') ? flow : null;
  const drv = drivesFlowOf(G);
  if ((flow && !troopFlow) || drv) out.props.push({ type: 'groupFlow', params: { group: name, groupId: G.id, kind: G.kind, seed: p.seed ?? 1, ...(flow && !troopFlow ? { flow } : {}), ...(drv ? { drives: drv.machine, drivesFlow: drv.flow } : {}) }, p: [0, 0, 0] });
  // a ship's crew: its men aboard her (the vessel its child, src/ai/crews/crewGroups.js crewFromGroup at her stations), none on the ground
  if (G.behaviour.vessel) return out;
  // a formation in its drill: its men (their own kit, looks, trees) in its ranks, run by sim/formations.js
  if (G.behaviour.mode === 'drill' && DRILLS[G.formation.shape]) {
    const men = L.filter((m) => m.as === 'man');
    const D = G.behaviour.drill;
    const B = formation.build({ ...defaults(formation), kind: G.formation.shape, count: men.length, side, heading: 180 + G.formation.facing, order: D.order, then: D.then, after: D.after, target: `${p.threatX ?? G.behaviour.threat[0]},${p.threatZ ?? G.behaviour.threat[1]}`, seed: p.seed ?? 1 });
    B.enemies.forEach((e, k) => {
      const own = agentToMan(men[k].agent, p.animSets ?? null);
      Object.assign(e, { ...own, name: own.name ? `${own.name} ${k + 1}` : e.name, group: name });
      // (his own kit, but a weapon of the formation's if he came with none of its kind)
      if (!own.kit) e.kit = B.enemies[k].kit;
    });
    out.enemies.push(...B.enemies);
    out.animals.push(...B.animals);
    return out;
  }
  // the men: a squad of their own (its AI, tactics, side; a patrol on its route)
  const men = L.filter((m) => m.as === 'man');
  if (men.length) {
    const sq = {
      ...defaults(squad),
      name,
      unit,
      side,
      size: Math.max(2, men.length),
      men: men.map((m) => agentToMan(m.agent, p.animSets ?? null)),
      ...(Array.isArray(G.behaviour.tactics) ? { training: 'custom', squadSkills: G.behaviour.tactics.slice() } : {}),
      threatX: p.threatX ?? G.behaviour.threat[0],
      threatZ: p.threatZ ?? G.behaviour.threat[1],
      patrolPath: p.patrolPath ?? '',
      patrolOrder: p.patrolOrder ?? G.behaviour.order,
      patrolArea: p.patrolArea ?? '',
      areaSweep: p.areaSweep ?? 'random',
      leash: p.leash ?? 15,
      homeArea: p.homeArea ?? '',
    };
    const E = squad.build(sq).enemies.slice(0, men.length);
    E.forEach((e, k) => {
      e.p = [men[k].slot[0], 0, men[k].slot[2]];
      e.group = name;
      e.groupBehaviour = G.behaviour;
      const rig = rigForMember(G.behaviour, { index: k, agent: men[k].agent?.name });
      if (rig) Object.assign(e, { ...(rig.archetype ? { archetype: rig.archetype } : {}), ...(rig.sculpt ? { sculpt: rig.sculpt } : {}), ...(rig.voice ? { voice: { ...rig.voice } } : {}), rig });
      // (the group's morale, live: the squad AI brings it down and breaks off when it falls: ai/strategy.js)
      if (G.behaviour.morale?.on) e.moraleLive = G.behaviour.morale;
    });
    out.enemies.push(...E);
  }
  // the dogs: a squad's at heel, a pack ranging round, a herd's dog guarding it
  const dogMode = G.kind === 'pack' ? 'search' : men.length ? 'heel' : 'guard';
  for (const m of L.filter((q) => q.as === 'dog')) {
    const breed = BREEDS[m.ref] ? m.ref : 'shepherd';
    const B = BREEDS[breed];
    const D = m.agent?.dog ?? {};
    const size = D.size ?? 1;
    out.dogs.push({ p: m.slot.slice(), yaw: Math.PI, breed, size, name: m.agent?.name ?? B.label, side, unit: men.length ? unit : null, mode: dogMode, skills: { tracking: D.tracking ?? 0.8, hunting: D.hunting ?? 0.6, guarding: D.guarding ?? 0.7, search: D.search ?? 0.6 }, health: Math.round(B.kg * 2.5), kg: B.kg * size ** 3, group: name, ...(m.agent?.tracking ? { tracking: { ...m.agent.tracking } } : {}) });
  }
  // the animals: one herd or flock (sim/animals.js: the animals of one object, of a species), in the formation
  const An = L.filter((q) => q.as === 'animal');
  const range = G.home.r;
  // (its home a place in the world: the placed group's homeArea, FEAT-232)
  const place = typeof p.homeArea === 'string' && p.homeArea.trim() ? p.homeArea.trim() : '';
  for (const [sp, list] of Object.entries(Object.groupBy ? Object.groupBy(An, (q) => q.ref) : An.reduce((o, q) => ((o[q.ref] ??= []).push(q), o), {}))) {
    if (!SPECIES[sp]) continue;
    const S = SPECIES[sp];
    const B = animal.build({ ...defaults(animal), species: sp, count: list.length, range, seed: (p.seed ?? 1) + list.length, aloft: S.kind === 'bird' && G.kind === 'flock' ? 'yes' : 'auto' }).animals;
    B.forEach((a, k) => {
      const m = list[k];
      a.p = m.slot.slice();
      if (S.kind !== 'bird') a.p[1] = 0;
      a.home = [0, 0, 0];
      a.group = name;
      // (a place in the world as its home: its outline, linked when the world is built, ai/placeAreas.js)
      if (place) a.place = place;
      // (its agent's own tracking override, WP-TRACK2: sim/tracking.js signSkill)
      if (m.agent?.tracking) a.tracking = { ...m.agent.tracking };
      if (m.agent?.animal) Object.assign(a, { size: m.agent.animal.size ?? a.size, ...(m.agent.animal.coat && m.agent.animal.coat !== 'auto' ? { coat: m.agent.animal.coat } : {}), hunts: !!m.agent.animal.hunts && S.kind === 'feline' && sp !== 'cat' });
      // (the group's own behaviour kept with it: a flock's weights, how long a herd grazes before it moves on)
      a.groupBehaviour = { mode: primaryModeOf(G.behaviour), layers: G.behaviour.layers, rigs: G.behaviour.rigs, cues: G.behaviour.cues, flock: G.behaviour.flock, graze: G.behaviour.graze, follow: G.behaviour.follow, flee: G.behaviour.flee };
      const rig = rigForMember(G.behaviour, { index: L.indexOf(m), species: m.ref ?? m.species });
      if (rig) { if (rig.coat) a.coat = rig.coat; if (rig.size != null) a.size = (a.size ?? 1) * rig.size; a.rig = rig; }
    });
    out.animals.push(...B);
  }
  // the apes: a troop where the group stands (sim/apes.js), of each kind
  const apes = {};
  for (const m of L.filter((q) => q.as === 'ape')) apes[m.ref] = (apes[m.ref] ?? 0) + 1;
  for (const [species, count] of Object.entries(apes)) out.props.push({ type: 'apes', params: { species, count: Math.min(12, count), range: Math.max(6, Math.min(50, range)), seed: p.seed ?? 1, group: name, ...(troopFlow ? { flow: troopFlow } : {}) }, p: [0, 0, 0] });
  // the fish: a school in the water round the group (sim/seaLife.js), of each kind
  const fish = {};
  for (const m of L.filter((q) => q.as === 'fish')) fish[m.ref] = (fish[m.ref] ?? 0) + 1;
  for (const [species, n] of Object.entries(fish)) {
    const r = Math.max(4, range);
    out.seaLife.push({ box: [-r, -r, r, r], kind: 'open', seed: p.seed ?? 1, hunts: false, hunger: 0.5, sharks: 0, schools: 1, fishPerSchool: n, schoolKinds: [species], bigFish: 0, octopi: 0, jellies: 0, crabs: 0, rays: 0, dolphins: 0, podSize: 0, whales: 0, roam: r, kelp: 0, wrack: 0, seagrass: 0, coral: 0, group: name });
  }
  return out;
}

export default {
  label: 'Group (from 👥 Groups: a squad, patrol, crew, flock, herd, pack, school, troop, cohort or troop of horse)',
  about: 'A group of the Groups library: its members in its formation, with its behaviour. Made in the 👥 Groups module; placed from there or from + Add › From Groups.',
  params: {
    name: { value: '', label: 'Name (the group’s: the Story names it)' },
    groupId: { value: '', label: 'Group (its id in the library)' },
    kind: { value: 'squad', options: ['squad', 'patrol', 'crew', 'flock', 'herd', 'pack', 'school', 'troop', 'cohort', 'horse'], label: 'Kind' },
    side: { value: 'enemy', options: Object.keys(SIDES), label: 'Side (friend: yours; enemy; neutral: nobody’s)' },
    faction: { value: '', options: ['', 'neutral', ...FACTION_IDS], label: 'Faction (empty: the group’s; its friends and foes: src/files/rules/factions.json, the Story’s Factions pane)' },
    unit: { value: 'Alpha', options: UNITS, label: 'Call sign (its men)' },
    threatX: { value: 0, min: -60, max: 60, step: 0.5, label: 'Squad: threat offset X (m)' },
    threatZ: { value: -20, min: -60, max: 60, step: 0.5, label: 'Squad: threat offset Z (m)' },
    seed: { value: 1, min: 1, max: 99, step: 1, label: 'Seed' },
    // its definition as it was placed, with its agents' own (the scene stands without the library)
    def: { value: null, list: true, label: 'The group as designed' },
    animSets: { value: null, list: true, label: 'Its men’s clips adjusted per archetype' },
    ...PATROL_PARAMS,
  },
  build(p) {
    return expandGroup(p);
  },
  /** Its vehicles beside it (a crew's, its vehicle members): children of their own (editor/editor.js on placing). */
  children(p) {
    const V = groupVehicles(p.def ?? {}, []);
    return V.length ? V : undefined;
  },
};
