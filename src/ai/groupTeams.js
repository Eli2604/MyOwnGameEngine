import T from '../files/rules/groupTeams.json' with { type: 'json' };
import RIDE from '../files/rules/animalRide.json' with { type: 'json' };
import { AGENT_EXAMPLE_FILES } from './agents.js';

/**
 * The scenes' camp patrols and cavalry as 👥 Groups groups (WP-GROUPGRAPH4, FEAT-448 stage 3, first part: "the scenes'
 * other teams as groups with graphs"). A soldier squad on its round (library/models/campPatrol.json) and mounted men
 * (library/models/cavalry.json: knights on barded horses, war elephants with a king and archers) become a placed group
 * (library/models/agentGroup.json) whose definition keeps its old team in behaviour.team: { model, params }. Its members
 * are then built by that model (models/groupExpand.js), so they stand, walk, ride and fight exactly as before, from the
 * group's own fields where it has them:
 *
 *   a camp patrol   its men's count (the members), its round (its params: radius, corners, clockwise) or, the route changed
 *                   in Groups, that route walked as a drawn path; the placement's drawn path, area and home (homeArea)
 *   cavalry         how many mounts (behaviour.ride's count, else the team's), its route (behaviour.route), its side
 *                   (blue: friend, red: enemy)
 *
 * and the rest (a call sign Groups does not have, the expertise, the cloth, the king, the archers, the seed) from the team.
 * A group's graph runs over them in Play (sim/groupFlows.js), as any placed group's (ai/groupGraphs.js gives it one).
 * The numbers and names: src/files/rules/groupTeams.json. Pure: no three.js, no DOM; the models' defaults are given
 * (defaultsOf(model) → its params' values: models/groupExpand.js teamDefaults), ai/ reads no model file.
 *
 *   TEAM_MODELS                     the old models a group may keep as its team
 *   normalizeTeam(t)                a team made sound ({ model, params: the kept params only }), or null
 *   roundOf(P)                      a camp patrol's round, as its model makes it: [[x, z]…] in its frame
 *   teamParams(G, p, D, o)          the old model's params for a normalized group G placed with params p (D: the model's
 *                                   defaults; o: { men: its men's count, side: the side it fights for })
 *   teamGroupOf(obj, D, o)          an old camp patrol or cavalry object → { def, params } (the group and its placement's
 *                                   params); o: { id, name }
 *   teamObjectOf(obj, D, o)         the same as a scene object of type agentGroup (its place, turn and name kept)
 *   convertTeams(tree, defaultsOf, o)  every camp patrol and cavalry of a scene tree (its objects, children, places, any
 *                                   depth) replaced in place by its group → how many; o: { prefix (the groups' ids) }
 */
export const TEAM_MODELS = Object.keys(T.teams);
export const TEAM_RULES = T;

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const r2 = (v) => Math.round(v * 100) / 100;
const fmt = (s, o) => String(s).replace(/\{(\w+)\}/g, (_, k) => String(o[k] ?? ''));
const clone = (v) => JSON.parse(JSON.stringify(v));

/** A team made sound: its model one of TEAM_MODELS, its params only those kept (plain values). */
export function normalizeTeam(t) {
  if (!isObj(t) || !T.teams[t.model]) return null;
  const params = {};
  for (const k of T.teams[t.model].keep) {
    const v = t.params?.[k];
    if (typeof v === 'number' && Number.isFinite(v)) params[k] = v;
    else if (typeof v === 'boolean') params[k] = v;
    else if (typeof v === 'string') params[k] = v.slice(0, 80);
  }
  return { model: t.model, params };
}

/** A camp patrol's round in its frame: its corners on a circle of its radius (library/models/campPatrol.json's ring). */
export function roundOf(P) {
  const n = Math.max(3, Math.round(+P.corners || 0));
  const s = P.clockwise === false ? -1 : 1;
  const r = +P.radius || 0;
  return Array.from({ length: n }, (_, k) => {
    const t = s * (k / n) * Math.PI * 2;
    return [Math.cos(t) * r, Math.sin(t) * r];
  });
}
const sameRoute = (route, pts) => route.length === pts.length && route.every((q, k) => Math.hypot(q.x - pts[k][0], q.z - pts[k][1]) <= T.round);
const routeTextOf = (route) => route.map((q) => `${q.x},${q.z}${q.wait ? ` ${q.wait}s` : ''}${q.post ? ' look' : ''}`).join('; ');
const PATROL_KEYS = ['patrolPath', 'patrolOrder', 'patrolArea', 'areaSweep', 'leash', 'homeArea'];

/**
 * The old model's params for a group G (normalized, ai/groups.js normalizeGroup) placed with params p: the model's
 * defaults D, its team's kept params, then the group's own fields (see the module's head).
 */
export function teamParams(G, p = {}, D = {}, o = {}) {
  const t = normalizeTeam(G?.behaviour?.team);
  if (!t) return null;
  const P = { ...D, ...t.params };
  const B = G.behaviour;
  const route = Array.isArray(B.route) ? B.route : [];
  if (t.model === 'campPatrol') {
    if (o.men > 0) P.count = o.men;
    for (const k of PATROL_KEYS) if (p[k] != null) P[k] = p[k];
    // (its route changed in Groups, no path drawn where it is placed: that route walked as a drawn path)
    if (!(typeof P.patrolPath === 'string' && P.patrolPath.trim()) && route.length >= 2 && !sameRoute(route, roundOf(P))) {
      P.patrolPath = routeTextOf(route);
      P.patrolOrder = B.order ?? P.patrolOrder;
    }
  } else if (t.model === 'cavalry') {
    if (B.ride?.count > 0) P.count = B.ride.count;
    if (route.length) P.route = route.map((q) => `${q.x},${q.z}`).join('; ');
    if (o.side === 'blue' || o.side === 'red') P.side = o.side;
  }
  // (only the model's own params)
  return Object.fromEntries(Object.keys(D).length ? Object.keys(D).map((k) => [k, P[k]]) : Object.entries(P));
}

/** An example agent by its title (public/examples/agents/), or the one written in the rules. */
function agentOf(M) {
  if (M.agent) return clone(M.agent);
  const e = AGENT_EXAMPLE_FILES.find((x) => x.title === M.example);
  const A = (e?.file?.agents ?? []).find((a) => a?.name === M.example) ?? e?.file?.agents?.[0];
  return A ? clone(A) : { name: M.example, kind: 'human' };
}
const member = (M, count) => {
  const A = agentOf(M);
  return { agent: A.name, count, agentDef: A };
};

/** An old camp patrol or cavalry object → its group ({ def, params }: the definition and its placement's params). */
export function teamGroupOf(obj, D = {}, o = {}) {
  const R = T.teams[obj?.type];
  if (!R) return null;
  const given = isObj(obj.params) ? obj.params : {};
  const P = { ...D, ...given };
  const team = normalizeTeam({ model: obj.type, params: Object.fromEntries(R.keep.filter((k) => P[k] != null).map((k) => [k, P[k]])) });
  const id = o.id ?? `${obj.type}-group`;
  // (the patrol params where it is placed: as the object had them)
  const place = Object.fromEntries(PATROL_KEYS.filter((k) => given[k] != null).map((k) => [k, given[k]]));
  let def;
  if (obj.type === 'campPatrol') {
    const n = Math.max(1, Math.round(+P.count || 1));
    def = {
      id,
      name: o.name ?? obj.name ?? fmt(R.name, P),
      kind: R.kind,
      notes: `WP-GROUPGRAPH4: was a soldier squad on patrol (campPatrol): ${n} soldiers of ${P.unit} on a round of ${P.radius} m, ${P.corners} corners, in file; its team (behaviour.team) builds them as before.`,
      side: 'enemy',
      members: [member(R.members.soldier, n)],
      formation: { ...R.formation, facing: 0 },
      behaviour: { mode: 'patrol', route: roundOf(P).map(([x, z]) => ({ x: r2(x), z: r2(z), wait: 0 })), order: P.patrolOrder ?? 'loop', team },
    };
  } else {
    const eleph = P.kind === 'elephants';
    const kind = eleph ? 'elephants' : 'knights';
    const n = Math.max(1, Math.round(+P.count || 1));
    const A = eleph ? Math.min(3, Math.round(+P.archers || 0)) : 0;
    const animal = R.ride[kind];
    const members = eleph ? [...(P.king !== false ? [member(R.members.king, 1)] : []), ...(A > 0 ? [member(R.members.archer, n * A)] : [])] : [member(R.members.knight, n)];
    const route = String(P.route ?? '0,0').split(';').map((q) => q.split(',').map(Number)).filter((q) => q.length === 2 && q.every(Number.isFinite));
    def = {
      id,
      name: o.name ?? obj.name ?? fmt(R.name, { ...P, kind }),
      kind: R.kind,
      notes: `WP-GROUPGRAPH4: was cavalry: ${n} ${eleph ? 'war elephants with their howdahs' : 'knights on barded horses'}, riding their route; its team (behaviour.team) builds them as before.`,
      side: P.side === 'red' ? 'enemy' : 'friend',
      members,
      formation: { ...R.formation[kind], facing: 0 },
      behaviour: {
        mode: 'patrol',
        route: route.map(([x, z]) => ({ x, z, wait: 0 })),
        order: 'loop',
        // (how many it rides: the Groups editor's Ridden animal; past what a group may ride, the team's count)
        ...(n <= (RIDE.animals[animal]?.most ?? 0) ? { ride: { animal, count: n } } : {}),
        team,
      },
    };
  }
  const params = { name: def.name, groupId: id, kind: def.kind, side: def.side, def, ...place };
  return { def, params };
}

/** An old camp patrol or cavalry object as a placed group (agentGroup): its place, turn, height and name kept. */
export function teamObjectOf(obj, D = {}, o = {}) {
  const g = teamGroupOf(obj, D, o);
  if (!g) return null;
  // (its keys in their order: its type and params in their places)
  return Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, k === 'type' ? 'agentGroup' : k === 'params' ? g.params : v]).concat(obj.params ? [] : [['params', g.params]]));
}

/** Every camp patrol and cavalry of a scene tree replaced in place by its group → how many. o: { prefix }. */
export function convertTeams(tree, defaultsOf = () => ({}), o = {}) {
  const prefix = o.prefix ?? 'team';
  const names = new Set();
  const found = [];
  const seen = new Set();
  const walk = (x, holder, key) => {
    if (!x || typeof x !== 'object' || seen.has(x)) return;
    seen.add(x);
    if (Array.isArray(x)) return void x.forEach((y, k) => walk(y, x, k));
    if (x.type === 'agentGroup' && x.params?.name) names.add(x.params.name);
    if (T.teams[x.type] && holder) found.push({ x, holder, key });
    for (const k of Object.keys(x)) if (x[k] && typeof x[k] === 'object') walk(x[k], x, k);
  };
  walk(tree, null, null);
  const count = {};
  for (const { x, holder, key } of found) {
    const k = (count[x.type] = (count[x.type] ?? 0) + 1);
    const g0 = teamGroupOf(x, defaultsOf(x.type), { id: `${prefix}-${x.type}-${k}` });
    // (one name a group in the scene: the graphs in Play are the groups' by their names)
    let name = g0.def.name;
    for (let j = 2; names.has(name); j++) name = `${g0.def.name} ${j}`;
    names.add(name);
    holder[key] = teamObjectOf(x, defaultsOf(x.type), { id: g0.def.id, name });
  }
  return found.length;
}
