/**
 * A group of the 👥 Groups library expanded into its members when the world is built (FEAT-200, WP-MODELFILES4B: was
 * library/models/agentGroup.json's; the group's placement is a model file, public/library/models/agentGroup.json, whose hook names
 * `expandGroup`, models/recordModel.js). Engine code, not a model's: the group's definition (its members, formation,
 * behaviour: ai/groups.js) is the data, carried in the placement's params (def); this is the Groups module's reading of it,
 * shared with the crews (src/ai/crews/crewGroups.js), the Story and the tests. Its men are a squad of their own (the squad's
 * model file: its AI, tactics, side; a patrol on its route), or a formation in its drill (the formation's); its animals a
 * herd (the animal's); its dogs, apes and fish as those of their placements; the animals it rides (FEAT-480: behaviour.ride,
 * an elephant with its howdah) with its men on their seats (ai/groupRide.js expandRide).
 *
 *   expandGroup(p)        → { prims, enemies, dogs, animals, props, seaLife }
 *   groupChildren(def)    its vehicles beside it (a crew's, its vehicle members): children of their own, or undefined
 *   teamDefaults(type)    an old team model's params' values (campPatrol, cavalry: ai/groupTeams.js reads no model file)
 *   convertSceneTeams(tree, o)  a scene's camp patrols and cavalry made groups in place (ai/groupTeams.js convertTeams) → how many
 *
 * A group keeping its old team (WP-GROUPGRAPH4: behaviour.team, a scene's camp patrol or cavalry made a group) has its members
 * built by that model from the group's count, route and side (ai/groupTeams.js teamParams), each tagged with the group's
 * name, so they stand, walk, ride and fight as before and the group's graph runs over them in Play.
 *
 * Pure: no three.js, no DOM.
 */
import { normalizeGroup, placeMembers, groupVehicles, SIDES, groupSide, isFaction, rigForMember, primaryModeOf } from '../ai/groups.js';
import { agentToMan } from '../ai/agents.js';
import { SPECIES, BREEDS } from '../files/creatures.js';
import { DRILLS } from '../ai/formations.js';
import { playFlowOf, drivesFlowOf, shapedLike } from '../ai/groupFlowPresets.js';
import { fileModel } from './fileModel.js';
import R from '../files/rules/groupExpand.json' with { type: 'json' };
import { expandRide } from '../ai/groupRide.js';
import { teamParams, convertTeams } from '../ai/groupTeams.js';
// (the squad driver the scenes' groups' graphs use, added to sim/flowHost.js as it loads: WP-GROUPFLOW5)
import '../ai/groupFlowPlay.js';

const defaults = (M) => Object.fromEntries(Object.entries(M.params).map(([k, s]) => [k, s.value]));
/** A member's model (squad, formation, animal) from its file, made once when first asked for. */
const MODELS = {};
const model = (name) => (MODELS[name] ??= fileModel(name));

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
  // (WP-GROUPGRAPH4: its old team, a camp patrol's or cavalry's: built by that model from the group's own fields, as before)
  if (G.behaviour.team) {
    const T = G.behaviour.team;
    const B = model(T.model).build(teamParams(G, p, defaults(model(T.model)), { men: L.filter((m) => m.as === 'man').length, side }));
    for (const k of Object.keys(out)) for (const r of Array.isArray(B[k]) ? B[k] : []) {
      if (k !== 'prims' && k !== 'props') r.group = name;
      out[k].push(r);
    }
    return out;
  }
  // a ship's crew: its men aboard her (the vessel its child, src/ai/crews/crewGroups.js crewFromGroup at her stations), none on the ground
  if (G.behaviour.vessel) return out;
  // a formation in its drill: its men (their own kit, looks, trees) in its ranks, run by sim/formations.js
  if (G.behaviour.mode === 'drill' && DRILLS[G.formation.shape]) {
    const men = L.filter((m) => m.as === 'man');
    const D = G.behaviour.drill;
    const B = model('formation').build({ ...defaults(model('formation')), kind: G.formation.shape, count: men.length, side, heading: 180 + G.formation.facing, order: D.order, then: D.then, after: D.after, target: `${p.threatX ?? G.behaviour.threat[0]},${p.threatZ ?? G.behaviour.threat[1]}`, seed: p.seed ?? 1 });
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
      ...defaults(model('squad')),
      name,
      unit,
      side,
      size: Math.max(R.squadMin, men.length),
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
    const E = model('squad').build(sq).enemies.slice(0, men.length);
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
    // (FEAT-480: the animals it rides, its men on their seats: the elephant with its howdah, ai/groupRide.js; sim/mounts.js runs them)
    const ride = expandRide(G, E, { name, side, seed: p.seed ?? 1, patrolPath: p.patrolPath ?? '' });
    if (ride) out.animals.push(...ride.animals);
  }
  // the dogs: a squad's at heel, a pack ranging round, a herd's dog guarding it
  const dogMode = G.kind === 'pack' ? 'search' : men.length ? 'heel' : 'guard';
  for (const m of L.filter((q) => q.as === 'dog')) {
    const breed = BREEDS[m.ref] ? m.ref : R.dog.breed;
    const B = BREEDS[breed];
    const D = m.agent?.dog ?? {};
    const size = D.size ?? 1;
    out.dogs.push({ p: m.slot.slice(), yaw: Math.PI, breed, size, name: m.agent?.name ?? B.label, side, unit: men.length ? unit : null, mode: dogMode, skills: { tracking: D.tracking ?? R.dog.skills.tracking, hunting: D.hunting ?? R.dog.skills.hunting, guarding: D.guarding ?? R.dog.skills.guarding, search: D.search ?? R.dog.skills.search }, health: Math.round(B.kg * R.dog.healthPerKg), kg: B.kg * size ** 3, group: name, ...(m.agent?.tracking ? { tracking: { ...m.agent.tracking } } : {}) });
  }
  // the animals: one herd or flock (sim/animals.js: the animals of one object, of a species), in the formation
  const An = L.filter((q) => q.as === 'animal');
  const range = G.home.r;
  // (its home a place in the world: the placed group's homeArea, FEAT-232)
  const place = typeof p.homeArea === 'string' && p.homeArea.trim() ? p.homeArea.trim() : '';
  for (const [sp, list] of Object.entries(Object.groupBy ? Object.groupBy(An, (q) => q.ref) : An.reduce((o, q) => ((o[q.ref] ??= []).push(q), o), {}))) {
    if (!SPECIES[sp]) continue;
    const S = SPECIES[sp];
    const B = model('animal').build({ ...defaults(model('animal')), species: sp, count: list.length, range, seed: (p.seed ?? 1) + list.length, aloft: S.kind === 'bird' && G.kind === 'flock' ? 'yes' : 'auto' }).animals;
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
  for (const [species, count] of Object.entries(apes)) out.props.push({ type: 'apes', params: { species, count: Math.min(R.apes.most, count), range: Math.max(R.apes.range[0], Math.min(R.apes.range[1], range)), seed: p.seed ?? 1, group: name, ...(troopFlow ? { flow: troopFlow } : {}) }, p: [0, 0, 0] });
  // the fish: a school in the water round the group (sim/seaLife.js), of each kind
  const fish = {};
  for (const m of L.filter((q) => q.as === 'fish')) fish[m.ref] = (fish[m.ref] ?? 0) + 1;
  for (const [species, n] of Object.entries(fish)) {
    const r = Math.max(R.fish.range, range);
    out.seaLife.push({ box: [-r, -r, r, r], kind: 'open', seed: p.seed ?? 1, hunts: false, hunger: R.fish.hunger, sharks: 0, schools: 1, fishPerSchool: n, schoolKinds: [species], bigFish: 0, octopi: 0, jellies: 0, crabs: 0, rays: 0, dolphins: 0, podSize: 0, whales: 0, roam: r, kelp: 0, wrack: 0, seagrass: 0, coral: 0, group: name });
  }
  return out;
}

/** Its vehicles beside it (a crew's, its vehicle members): children of their own (editor/editor.js on placing). */
export function groupChildren(def) {
  const V = groupVehicles(def ?? {}, []);
  return V.length ? V : undefined;
}

/** An old team model's params' values (WP-GROUPGRAPH4: ai/groupTeams.js, which reads no model file). */
export const teamDefaults = (type) => defaults(model(type));
/** A scene's camp patrols and cavalry made groups in place (ai/groupTeams.js convertTeams) → how many. o: { prefix }. */
export const convertSceneTeams = (tree, o = {}) => convertTeams(tree, teamDefaults, o);
