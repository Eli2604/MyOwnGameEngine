import { normalizeGroup, memberList } from '../groups.js';
import { normalizeAgent } from '../agents.js';
import { closeTree, NODES } from '../skills.js';
import { slotStations, stationAt } from '../stations.js';
import { mergeOrders } from '../orders.js';
import { Crew, CREW_ORDERS } from './crew.js';

/**
 * Ships' crews as groups (PLAN3 GO, FEAT-190…192): a crew is a group of the 👥 Groups (ai/groups.js)
 * of kind 'crew' with a vessel (behaviour.vessel), its members at her stations (formation 'stations',
 * its slots `station:<id>`: ai/stations.js, src/vehicles/water/shipStations.js) and its orders as data
 * (behaviour.orders: ai/orders.js, laid over src/ai/crews/crew.js CREW_ORDERS; those with a `when` given
 * by themselves). The group files public/examples/groups/frigate-crew.group.json and
 * gun-crew.group.json are written from these (scripts/scenes.mjs export: editor/libraryExamples.js).
 *
 *   SHIP_CREW_GROUPS            the frigate's crew (fifty: gunners, topmen, able seamen, the helmsmen,
 *                               the carpenters, the boys) and one gun's crew (a gun captain, three
 *                               hands, a powder boy: to quarters at their gun from the start)
 *   crewFromGroup(ship, def, o) her crew (src/ai/crews/crew.js Crew) from a group: each member a man of
 *                               it (his name, role, level and skill tree), at his station; its orders
 *                               over hers. o: { lib (the agents, for members not carried), seed, pace }
 */

const tree = (ids) => closeTree(ids.filter((id) => NODES[id]));
const look = (colour, extra = {}) => ({ garment: 'period', garmentColour: colour, outfitAmount: 0, ...extra });
/** The seamen of the crews (each member's definition carried in the group: it stands without the library). */
export const SHIP_AGENTS = [
  { name: 'Gunner', kind: 'human', archetype: 'soldier', role: 'gunner', skill: 'veteran', rank: '', notes: "A gun's captain: he lays it and fires it; seamanship and the loading drill besides.", skills: tree(['seamanship', 'loading', 'gunnery', 'fireParty', 'swim', 'knife']), looks: look('#2b3550', { hair: 'short', beard: 'stubble', age: 0.5 }) },
  { name: 'Topman', kind: 'human', archetype: 'soldier', role: 'topman', skill: 'veteran', rank: '', notes: 'Aloft to loose and furl the sails: the youngest and nimblest of the seamen.', skills: tree(['seamanship', 'rope', 'loading', 'fireParty', 'swim']), looks: look('#d8d2c0', { hair: 'ponytail', age: 0.2 }) },
  { name: 'Able seaman', kind: 'human', archetype: 'soldier', role: 'seaman', skill: 'regular', rank: '', notes: 'On the lines and the braces, at the capstan bars, at a gun at quarters, in the fire party.', skills: tree(['seamanship', 'loading', 'fireParty', 'swim']), looks: look('#9a8a6a', { hair: 'short', beard: 'stubble', age: 0.35 }) },
  { name: 'Helmsman', kind: 'human', archetype: 'soldier', role: 'helmsman', skill: 'veteran', rank: '', notes: 'At the wheel: he holds her course.', skills: tree(['seamanship', 'helm', 'swim']), looks: look('#4a3a2a', { hair: 'short', beard: 'full', age: 0.6 }) },
  { name: "Ship's carpenter", kind: 'human', archetype: 'soldier', role: 'carpenter', skill: 'veteran', rank: '', notes: 'Damage control: shot holes plugged, lines spliced, wreckage cut away, the pumps.', skills: tree(['seamanship', 'damageControl', 'fireParty', 'swim']), looks: look('#6a5a40', { hair: 'short', beard: 'full', age: 0.55 }) },
  { name: "Ship's boy", kind: 'human', archetype: 'soldier', role: 'boy', skill: 'recruit', rank: '', notes: 'A powder monkey: cartridges up from the magazine to the guns.', skills: tree(['loading', 'swim']), looks: look('#c8c0a8', { hair: 'short', age: 0 }) },
];
const agent = (name) => normalizeAgent(SHIP_AGENTS.find((a) => a.name === name));
const member = (name, count) => ({ agent: name, count, agentDef: agent(name) });
const gun = (side, n, role) => `station:gun.gun.${side}.${n}.${role}`;
const each = (list, f) => list.flatMap(f);

/** The orders a ship's crew carries (its doers src/ai/crews/crew.js's tasks): CREW_ORDERS' as data, the group's to change. */
const ORDERS = (ids) => ids.map((id) => ({ ...CREW_ORDERS[id] }));

export const SHIP_CREW_GROUPS = [
  {
    id: 'ship-frigate-crew',
    name: 'Frigate crew',
    kind: 'crew',
    side: 'friend',
    unit: 'Alpha',
    notes: "A frigate's fifty at their stations: gunners at their guns, topmen at the topsail halyards, able seamen on the braces and the capstan bars, helmsmen at the wheel, the carpenters at the pumps, the boys by the guns. Make sail takes the topmen aloft; a fire calls a party off the sheets; a leak sends the carpenters.",
    members: [member('Gunner', 8), member('Topman', 12), member('Able seaman', 22), member('Helmsman', 2), member("Ship's carpenter", 2), member("Ship's boy", 4)],
    formation: {
      shape: 'stations',
      spacing: 1,
      slots: [
        ...each(['starboard', 'port'], (s) => [5, 6, 7, 8].map((n) => gun(s, n, 'captain'))),
        ...each(['fore', 'main', 'mizzen'], (m) => [0, 1, 2, 3].map((k) => `station:line.${m}Topsail.halyard.${k}`)),
        ...each(['mainYard', 'foreYard'], (y) => each(['port', 'starboard'], (s) => [0, 1, 2].map((k) => `station:brace.${y}.brace.${s}.${k}`))),
        ...[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((b) => `station:capstan.${b}.0`),
        'station:helm.0',
        'station:helm.1',
        'station:pump.0',
        'station:pump.1',
        gun('starboard', 6, 'powder'),
        gun('starboard', 8, 'powder'),
        gun('port', 6, 'powder'),
        gun('port', 8, 'powder'),
      ],
    },
    behaviour: { mode: 'crew', vessel: 'frigate', tactics: [], orders: ORDERS(['setSail', 'furl', 'brace', 'letGo', 'weigh', 'beatToQuarters', 'fireParty', 'carpenter']), morale: { on: false } },
    home: { r: 30 },
  },
  {
    id: 'ship-gun-crew',
    name: 'Gun crew',
    kind: 'crew',
    side: 'friend',
    unit: 'Bravo',
    notes: "One gun's crew: its captain, three hands (sponger, loader, tackle) and a powder boy. To quarters at their gun from the start: the drill done by their clips' acts (sponge, load, ram, prime, run out, fire); a man down, the others double up, slower.",
    members: [member('Gunner', 1), member('Able seaman', 3), member("Ship's boy", 1)],
    formation: { shape: 'stations', spacing: 1, slots: ['captain', 'sponger', 'loader', 'tackle', 'powder'].map((r) => gun('starboard', 7, r)) },
    behaviour: {
      mode: 'crew',
      vessel: 'frigate',
      tactics: [],
      orders: [{ ...CREW_ORDERS.beatToQuarters, when: 'start', arg: 'starboard', o: { guns: 1, only: ['gun.starboard.7'] } }, { ...CREW_ORDERS.fireParty }],
      morale: { on: false },
    },
    home: { r: 10 },
  },
];

const yawOf = (f) => Math.atan2(f[0], f[2]);

/** Her crew from a group (see the top): its men at their stations, its orders over hers (its standing ones given by themselves). */
export function crewFromGroup(ship, def, o = {}) {
  const G = normalizeGroup(def);
  const list = memberList(G, o.lib ?? []).filter((m) => m.as === 'man');
  const crew = new Crew(ship, { size: list.length, seed: o.seed ?? 7, pace: o.pace ?? 1, pirate: !!o.pirate });
  crew.group = { id: G.id, name: G.name, vessel: G.behaviour.vessel ?? null };
  const ids = slotStations(G.formation.slots, ship, list.length);
  const count = {};
  list.forEach((M, k) => {
    const m = crew.men[k];
    const A = M.agent;
    count[A.name] = (count[A.name] ?? 0) + 1;
    m.name = `${A.name} ${count[A.name]}`;
    m.agent = A.name;
    m.role = A.role || 'seaman';
    if (A.skill) m.skill = A.skill;
    if (Array.isArray(A.skills)) m.skills = A.skills.slice();
    if (m.role === 'boy') m.look.height = 0.85;
    m.station = ids[k];
    // (he starts at his station, unless it is aloft: then on deck, about his duties until he is sent up)
    const S = ids[k] ? stationAt(ship, ids[k]) : null;
    if (S && !S.aloft) {
      m.p = S.at.slice();
      m.yaw = yawOf(S.facing);
      m.firstSpot = null;
    }
  });
  if (list.some((M) => Array.isArray(M.agent.skills))) crew.rated = { level: 'group', group: G.id };
  const orders = G.behaviour.orders ?? [];
  crew.orders = mergeOrders(crew.orders, orders);
  crew.standing = orders.filter((q) => q.when && q.when !== 'ordered').map((q) => ({ ...crew.orders[q.id] }));
  return crew;
}
