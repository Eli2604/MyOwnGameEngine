import { normalizeGroup, memberList, withAgentDefs, GROUP_EXAMPLE_FILES } from '../groups.js';
import { slotStations, stationAt } from '../stations.js';
import { mergeOrders } from '../orders.js';
import { Crew } from './crew.js';

/**
 * Ships' crews as groups (PLAN3 GO, FEAT-190…192): a crew is a group of the 👥 Groups (ai/groups.js)
 * of kind 'crew' with a vessel (behaviour.vessel), its members at her stations (formation 'stations',
 * its slots `station:<id>`: ai/stations.js, src/vehicles/ship/stations.js) and its orders as data
 * (behaviour.orders: ai/orders.js, laid over src/ai/crews/crew.js CREW_ORDERS; those with a `when` given
 * by themselves). The crews are the group files public/examples/groups/frigate-crew.group.json and
 * gun-crew.group.json (FEAT-205: the files are the source; their groups' ids ship-…, read by ai/groups.js
 * GROUP_EXAMPLE_FILES), each member's definition carried in it from the file's agents (deps.agents).
 *
 *   SHIP_AGENTS                 the seamen (the crews' files' agents: gunner, topman, able seaman, helmsman,
 *                               carpenter, boy)
 *   SHIP_CREW_GROUPS            the frigate's crew (fifty: gunners, topmen, able seamen, the helmsmen,
 *                               the carpenters, the boys) and one gun's crew (a gun captain, three
 *                               hands, a powder boy: to quarters at their gun from the start)
 *   crewFromGroup(ship, def, o) her crew (src/ai/crews/crew.js Crew) from a group: each member a man of
 *                               it (his name, role, level and skill tree), at his station; its orders
 *                               over hers. o: { lib (the agents, for members not carried), seed, pace }
 */

const CREW_FILES = GROUP_EXAMPLE_FILES.filter((e) => (e.file?.groups ?? []).some((g) => String(g?.id ?? '').startsWith('ship-')));
/** The seamen of the crews (their files' agents, each once, in the files' order). */
export const SHIP_AGENTS = [];
for (const e of CREW_FILES) for (const A of e.file.deps?.agents ?? []) if (!SHIP_AGENTS.some((q) => q.name === A.name)) SHIP_AGENTS.push(A);
/** The ships' crews (each member's definition carried in the group: it stands without the library). */
export const SHIP_CREW_GROUPS = CREW_FILES.flatMap((e) => e.file.groups.filter((g) => String(g?.id ?? '').startsWith('ship-')).map((g) => withAgentDefs(g, e.file.deps?.agents ?? [])));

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
