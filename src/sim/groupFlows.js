/**
 * The scenes' groups running their behaviour graphs in Play (WP-GROUPFLOW5, FEAT-449 stage 5): a group of the 👥 Groups
 * placed in a scene (library/models/agentGroup.json) whose graph is set to run (ai/groupFlowPresets.js playFlowOf: its own graph,
 * or a preset by reference, flow.uses) leaves a 'groupFlow' prop in the world: { group, groupId, kind, flow, seed } where it was
 * placed. Here its graph is stepped on the world (ai/groupFlow.js stepFlow, reached through sim/flowHost.js: sim/
 * imports nothing of ai/), and what it does drives the world's own AIs for its members, never in their place:
 *
 *   - its men in a squad (the squad AI, ai/squad.js): the host's `squad` driver (ai/groupFlowPlay.js) sends the team to
 *     a point (move: its goal), holds it (hold), sends it at a point (attack: its threat), pulls it back (flee: its
 *     retreat); behave / follow: the squad AI's own again. The squad's retreat is put to the graph (the gate: taken
 *     only where its graph has a stage groupFlow.json play.retreatStage and goes there).
 *   - its men on a patrol (the guard AI, ai/enemies.js): e.flowGo { kind: 'move' | 'hold', to } read where the patrol
 *     picks its next leg; attack: an urgent look round that point; flee: back away from it.
 *   - its animals (sim/animals.js, sim/herds.js): move / hold their home (the herd drifts there); flee: frightened of
 *     that point (scare); behave / follow: their own home again. Its dogs: their home.
 *
 * The code's moments are told to the graph (the tell): 'start'; 'alarm' and 'calm' (the first of them alerted, none
 * any more: cue triggers and events { type: 'contact' }, { type: 'calm' }); { type: 'memberDown' } (one of them dead);
 * { type: 'retreat' } (its squad falling back); the drills' moments (WP-GROUPGRAPH3, as the arena tells them, ai/groupBehaviour.js):
 * { type: 'inCover' } (its squad's men at the covers the squad AI found them), { type: 'doorBreached', door, p } (the squad's
 * room breach, ai/tactics.js, sending its men in; a breach act's room reached without one: bang false), { type: 'groupArrived',
 * at } (a move's point reached, or a breach act's room): pushed into world.events with the group's name and read by its own
 * graph only (another group's moments are not its own). Its effects: a call ('groupTold') and an emit into world.events, a
 * noise into world.noises, { type: 'groupStage', group, from, to } on a stage change, an order's men marked (task).
 *
 * The scene's copies set to drive the city (the prop's drives, drivesFlow) are handed to the host when the world is
 * first stepped (H.sceneFlows): the riots, dangers, crimes and ape troops of this world run them, editor or not.
 *
 *   stepGroupFlows(sim, dt)   once a step (sim/simulation.js): nothing when the world has no such prop
 *   groupFlowsOf(w) → [{ name, kind, run, members… }]   the groups running (the Groups editor's watch, the tests)
 *
 * Its numbers: src/files/rules/groupFlow.json `play`. The format: docs/engine/editor/group-behaviour-graph.md.
 */
import RULES from '../files/rules/groupFlow.json' with { type: 'json' };
import { flowHost } from './flowHost.js';
import { fireNear } from './fear.js';
import { scare } from './animals.js';

const P = RULES.play;
const M = P.moments;
const MOMENTS = new Set(M.types);
const ORDER_PRIORITY = RULES.flow.orderPriority;

const alive = (q) => q && !q.dead && (q.health == null || q.health > 0);
const hd = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

/** The groups running their graphs in world w. */
export const groupFlowsOf = (w) => w?.groupFlows ?? [];

/** Each member's group name as first seen (WP-GROUPGRAPH3; not on the member: its own fields left as they are). */
const GROUP_OF = new WeakMap();

/** The members of a group by its name: its men, dogs and animals. */
function membersOf(w, name) {
  // (a squad's man moved as one with his team has that move in e.group (ai/tactics.js): his group's name kept aside)
  const mine = (q) => (q.group === name ? (GROUP_OF.set(q, name), true) : GROUP_OF.get(q) === name);
  return {
    men: (w.enemies ?? []).filter(mine),
    dogs: (w.dogs ?? []).filter((d) => d.group === name),
    animals: (w.animals ?? []).filter((a) => a.group === name),
  };
}
const counts = (w) => `${w.enemies?.length ?? 0}/${w.dogs?.length ?? 0}/${w.animals?.length ?? 0}`;

/** The world's groups with a graph to run, and the scene's copies driving the city (once a world; the members again when more come). */
function scan(sim) {
  const w = sim.world;
  const H = flowHost();
  const props = (w.props ?? []).filter((pr) => pr.type === 'groupFlow' && pr.params);
  // (the scene's copies set to drive the city: theirs while it plays, the first of each machine)
  const drives = {};
  for (const pr of props) {
    const c = pr.params;
    if (c.drives && c.drivesFlow && !drives[c.drives]) drives[c.drives] = c.drivesFlow;
  }
  H?.sceneFlows?.(drives);
  const groups = [];
  if (H?.newRun && H?.step) {
    for (const pr of props) {
      const c = pr.params;
      if (!c.flow || !c.group || groups.some((g) => g.name === c.group)) continue;
      const run = H.newRun(c.flow, c.seed ?? 1);
      groups.push({
        name: c.group,
        groupId: c.groupId ?? null,
        kind: c.kind ?? 'squad',
        origin: [pr.p?.[0] ?? 0, pr.p?.[1] ?? 0, pr.p?.[2] ?? 0],
        run,
        // (the stage that gates the squad's retreat: its id or its name)
        retreatStage: run.flow.stages.find((s) => s.id === P.retreatStage || String(s.name).toLowerCase() === P.retreatStage)?.id ?? null,
        acc: P.every,
        evN: (w.events ?? []).length,
        evRef: w.events?.[w.events.length - 1] ?? null,
        noiseT: w.time ?? 0,
        started: false,
        alarmed: false,
        retreating: false,
        dead: 0,
        key: null,
        // (WP-GROUPGRAPH3: the moments told: the directive they were told under, in cover, the squads' breaches seen)
        told: { key: null },
        inCover: false,
        breachN: {},
        ctx: null,
        ...membersOf(w, c.group),
      });
    }
  }
  w.groupFlows = groups;
  w._groupFlowScan = counts(w);
}

/** The group's members alive, its centre. */
function present(g) {
  const all = [...g.men, ...g.dogs, ...g.animals].filter(alive);
  let x = 0, y = 0, z = 0;
  for (const m of all) (x += m.p[0]), (y += m.p[1]), (z += m.p[2]);
  const n = all.length || 1;
  return { all, C: all.length ? [x / n, y / n, z / n] : g.origin.slice() };
}

/** Is a member alarmed: a man alerted, fleeing or falling back; an animal afraid or on the alert; a dog roused. */
function alarmedOf(m) {
  return !!(m.alerted || m.fear || m.alert || m.state === 'flee' || m.state === 'retreat' || (m.state === 'investigate' && m.urgent) || m.alarmed);
}

/** The side of the group's men (the host's sideOf); 'beast' for animals and dogs only (every man a threat to them). */
function sideOfGroup(H, g) {
  const m = g.men[0];
  return m ? H?.sideOf?.(m) ?? m.side ?? 'red' : 'beast';
}
/** Is x a threat to the group (its men: hostile sides; its animals: any man). */
function threatTo(H, g, side, x) {
  if (side === 'beast') return true;
  if (H?.hostile) return H.hostile(side, x.isPlayer ? H.playerSide ?? 'blue' : H.sideOf?.(x) ?? x.side ?? 'red');
  return (x.isPlayer ? 'blue' : x.side ?? 'red') !== side;
}

/** What the group may see round its centre: the player and the other men (person, and threat when hostile), fires, cars. */
function thingsNear(sim, g, C, H) {
  const w = sim.world;
  const side = sideOfGroup(H, g);
  const out = [];
  const add = (kind, p, id) => {
    const d = hd(p, C);
    if (d <= P.thingRange) out.push({ kind, p: [p[0], p[1], p[2]], id, d });
  };
  const pl = sim.ai?.player;
  if (pl && !pl.dead && pl.p) {
    const me = { isPlayer: true, p: pl.p };
    add('person', pl.p, 'player');
    if (threatTo(H, g, side, me)) add('threat', pl.p, 'player');
  }
  for (const e of w.enemies ?? []) {
    if (e.group === g.name || !alive(e) || !e.p) continue;
    if (Math.abs(e.p[0] - C[0]) > P.thingRange || Math.abs(e.p[2] - C[2]) > P.thingRange) continue;
    add('person', e.p, e.name ?? 'man');
    if (threatTo(H, g, side, e)) add('threat', e.p, e.name ?? 'man');
  }
  const f = fireNear(sim, C, P.fireRange);
  if (f) add('fire', f.p, 'fire');
  for (const c of w.cars ?? []) if (Number.isFinite(c.x)) add('car', [c.x, c.y ?? 0, c.z], c.id ?? 'car');
  out.sort((a, b) => a.d - b.d);
  return out.slice(0, P.maxThings);
}

/** The world's events new since the group's last step (w.events may have been trimmed from the front). */
function newEvents(w, g) {
  const E = w.events ?? [];
  let from = g.evN;
  if (g.evRef && E[from - 1] !== g.evRef) {
    const k = E.lastIndexOf(g.evRef);
    from = k >= 0 ? k + 1 : E.findIndex((ev) => (ev.time ?? 0) >= g.noiseT);
    if (from < 0) from = E.length;
  }
  // (the drills' moments of another group are not this one's)
  const out = E.slice(from).filter((ev) => !(MOMENTS.has(ev?.type) && ev.group != null && ev.group !== g.name));
  g.evN = E.length;
  g.evRef = E[E.length - 1] ?? null;
  return out;
}

/** The threat the squads of the group's men know (their squad AI's, ai/squad.js sq.threat), or null. */
function squadThreat(sim, g) {
  for (const e of g.men) {
    const T = e.squad && alive(e) ? sim.squadMap?.get(e.unit ?? 'Alpha')?.threat : null;
    if (Array.isArray(T)) return T;
  }
  return null;
}

/** The graph's context in the world (ai/groupFlow.js stepFlow's ctx), and what the code tells it this step. */
function contextOf(sim, g, H, tells) {
  const w = sim.world;
  const { all, C } = present(g);
  const things = thingsNear(sim, g, C, H);
  // (WP-GROUPGRAPH3: else the threat its squad knows, so a cover act of a squad has something to take cover from)
  const threat = things.find((q) => q.kind === 'threat')?.p ?? g.men.find((e) => e.threat)?.threat ?? squadThreat(sim, g) ?? null;
  const noises = (w.noises ?? []).filter((n) => (n.time ?? 0) > g.noiseT && n.p);
  const events = [...newEvents(w, g), ...tells];
  const moments = [];
  if (!g.started) moments.push('start');
  const alarmed = all.some(alarmedOf);
  if (alarmed !== g.alarmed) {
    moments.push(alarmed ? 'alarm' : 'calm');
    events.push({ type: alarmed ? 'contact' : 'calm', group: g.name, pos: C.slice() });
  }
  g.alarmed = alarmed;
  const total = g.men.length + g.dogs.length + g.animals.length || 1;
  const eyeY = C[1] + P.eye;
  const ai = sim.ai;
  return {
    all,
    C,
    ctx: {
      name: g.name,
      origin: [g.origin[0], g.origin[2]],
      home: [g.origin[0], g.origin[2]],
      threat: threat ? [threat[0], threat[2]] : null,
      centre: C.slice(),
      members: () => all,
      things: () => things,
      noises: () => noises,
      events: () => events,
      moments: () => moments,
      blocks: ai?.sightLine ? (a, b) => !ai.sightLine([a[0], eyeY, a[1]], [b[0], eyeY - 0.4, b[1]]) : undefined,
      share: (k) => (k === 'alarmed' ? all.filter(alarmedOf).length / total : all.filter((m) => !m.fled && !m.gone).length / total),
    },
  };
}

/** The graph's effects done in the world. */
function applyEffects(sim, g, out, C) {
  const w = sim.world;
  const now = w.time ?? 0;
  for (const e of out) {
    if (e.kind === 'emit') (w.events ??= []).push({ ...e.event, time: now });
    else if (e.kind === 'stage') (w.events ??= []).push({ type: 'groupStage', group: g.name, from: e.from, to: e.to, pos: C.slice(), time: now });
    else if (e.kind === 'noise') (w.noises ??= []).push({ p: [C[0], C[1] + P.eye, C[2]], loud: Number.isFinite(e.noise.loud) ? e.noise.loud : P.noiseLoud, time: now, kind: e.noise.kind, source: { group: g.name } });
    else if (e.kind === 'say') (w.events ??= []).push({ type: 'groupSay', group: g.name, text: e.text, pos: C.slice(), time: now });
    else if (e.kind === 'order') {
      // (whom it takes: n of them, of a role (a man's squad role, an animal's species) or any; they carry it as task)
      const pool = [...g.men, ...g.dogs, ...g.animals].filter(alive).filter((m) => !e.role || m.squadRole === e.role || m.species === e.role || m.breed === e.role);
      for (const m of pool.slice(0, e.n ?? pool.length)) m.task = { order: e.order, priority: ORDER_PRIORITY };
    }
  }
}

/** The directive in the world's terms: its points [x, y, z] at the group's height. */
function directiveAt(D, C) {
  const at = (q) => (q ? [q[0], C[1], q[1]] : null);
  if (!D) return { kind: 'behave' };
  if (D.kind === 'move') return { kind: 'move', to: at(D.to), run: !!D.run };
  if (D.kind === 'attack') return { kind: 'attack', at: at(D.at) };
  if (D.kind === 'flee') return { kind: 'flee', from: at(D.from), to: D.to };
  // (WP-GROUPGRAPH1: the drills. Take cover: a squad's own AI takes it (ai/tactics.js, under fire), the others hold where
  // they are; breach a door (WP-GROUPGRAPH3): a squad into the room, its own room breach on the way in (ai/groupFlowPlay.js);
  // the others to its point when the act gives one, else their own)
  if (D.kind === 'cover') return { kind: 'cover', from: at(D.from) };
  if (D.kind === 'breach') return { kind: 'breach', door: D.door ?? 'nearest', at: at(D.at) };
  return { kind: D.kind };
}
const keyOf = (D) => {
  // (a flee's to is a distance, a move's a point: on the ground, its x and z (WP-GROUPGRAPH3: the group's height changing,
  // up a stair, is not a new directive))
  const r = (v) => (Array.isArray(v) ? (v.length === 3 ? [v[0], v[2]] : v).map((x) => Math.round(x / P.arrive)).join(',') : Number.isFinite(v) ? String(Math.round(v / P.arrive)) : '');
  return `${D.kind}:${r(D.to)}:${r(D.at)}:${r(D.from)}:${D.run ? 1 : 0}${D.door ? `:${D.door}` : ''}`;
};
/** A point `to` m from `from` away through p (on the ground at p's height). */
function awayFrom(p, from, to) {
  const dx = p[0] - from[0], dz = p[2] - from[2], d = Math.hypot(dx, dz) || 1;
  return [from[0] + (dx / d) * to, p[1], from[2] + (dz / d) * to];
}

/** What its graph has the group do, given to the world's AIs for its members (when it changed). */
function drive(sim, g, D, C, H) {
  const w = sim.world;
  const now = w.time ?? 0;
  // (its squads: their AI's order; the squad AI is made on its first step, so given again until it is there)
  const units = [...new Set(g.men.filter((e) => e.squad && !e.guard && alive(e)).map((e) => e.unit ?? 'Alpha'))];
  let ok = true;
  for (const u of units) {
    const sq = sim.squadMap?.get(u);
    if (!sq || !H?.squad) {
      ok = false;
      continue;
    }
    sq.flowGroup = g;
    if (g.key !== keyOf(D)) H.squad(sq, D.kind === 'cover' ? { kind: 'behave' } : D.kind === 'flee' ? { ...D, rally: D.from ? awayFrom(C, D.from, D.to ?? RULES.flow.fleeTo) : null } : D, g);
  }
  if (g.key === keyOf(D)) return;
  const key = keyOf(D);
  // (the others' breach: to its point, else their own)
  if (D.kind === 'breach') D = D.at ? { kind: 'move', to: D.at, run: true } : { kind: 'behave' };
  // (WP-GROUPGRAPH2: its own behaviour as the first thing it is given: nothing to give back (their homes, legs and goals
  // are their own already), so a group whose graph only runs its own behaviour moves exactly as it did without one)
  if (g.key == null && D.kind === 'behave') {
    if (ok) g.key = key;
    return;
  }
  // (its men on a patrol: the guard AI's legs)
  for (const e of g.men) {
    if (!alive(e) || (e.squad && !e.guard)) continue;
    if (D.kind === 'move') e.flowGo = { kind: 'move', to: D.to.slice(), run: D.run };
    else if (D.kind === 'hold' || D.kind === 'cover') e.flowGo = { kind: 'hold' };
    else {
      e.flowGo = null;
      if (D.kind === 'attack' && D.at) Object.assign(e, { state: 'investigate', urgent: true, searchAt: D.at.slice(), searchUntil: now + P.searchFor, goal: D.at.slice(), repath: 0 });
      else if (D.kind === 'flee' && D.from) Object.assign(e, { state: 'retreat', goal: awayFrom(e.p, D.from, D.to ?? RULES.flow.fleeTo), repath: 0 });
    }
  }
  // (its animals and dogs: their home; a flight, frightened of that point)
  for (const a of [...g.animals, ...g.dogs]) {
    if (!alive(a)) continue;
    a.flowHome0 ??= (a.home ?? a.p).slice();
    let home = null;
    if (D.kind === 'move') home = D.to;
    else if (D.kind === 'attack') home = D.at;
    else if (D.kind === 'hold' || D.kind === 'cover') home = C;
    else if (D.kind === 'flee' && D.from && g.animals.includes(a)) scare(a, D.from, now, P.fleeCalm);
    else home = a.flowHome0;
    if (home) {
      a.home = [home[0], a.flowHome0[1], home[2]];
      // (its herd picks its next spot round the new home at once: sim/herds.js)
      const Hd = a.herdKey ? w.herds?.[a.herdKey] : null;
      if (Hd) Hd.goalT = -1;
    }
  }
  if (ok) g.key = key;
}

/**
 * The drills' moments in Play (WP-GROUPGRAPH3), told into world.events with the group's name before its graph's step reads
 * them (src/files/rules/groupFlow.json play.moments): inCover, doorBreached, groupArrived, as the arena tells them. D: the
 * directive the group was under (the world's terms, directiveAt); each told once under it (inCover again once out of cover).
 */
function moments(sim, g, D, C, all) {
  const w = sim.world;
  const now = w.time ?? 0;
  const tell = (ev) => (w.events ??= []).push({ ...ev, group: g.name, pos: C.slice(), time: now });
  // (the directive as its graph gave it, [x, z]: the group's height changing is not a new one)
  const key = g.Dkey ?? null;
  if (g.told.key !== key) g.told = { key };
  const men = g.men.filter((e) => e.squad && !e.guard && e.squad !== 'UAV' && alive(e));
  // (in cover: the covers the squad AI found them, a cover cell or higher ground, reached by coverShare of them and by
  // every man it sent to one (bounding overwatch: one team moves to cover while the other covers it))
  if (men.length) {
    const at = (e) => (e.coverCell >= 0 || e.highGround) && e.cover && e.arrived && !e.path && hd(e.p, e.cover) <= M.coverNear;
    const sent = (e) => (e.coverCell >= 0 || e.highGround) && e.cover;
    const inCover = men.filter(at).length >= Math.max(1, Math.ceil(men.length * M.coverShare - 1e-9)) && men.every((e) => !sent(e) || at(e));
    if (inCover && !g.inCover) tell({ type: 'inCover', men: men.filter(at).length, ...(D?.from ? { from: D.from.slice() } : {}) });
    g.inCover = inCover;
  }
  // (the squads' room breaches: one that sent any of its men in)
  let breachedNow = false;
  for (const u of new Set(men.map((e) => e.unit ?? 'Alpha'))) {
    const sq = sim.squadMap?.get(u);
    const B = sq?.breached;
    const seen = g.breachN[u];
    g.breachN[u] = B?.n ?? 0;
    if (seen == null || !B || B.n === seen || !B.men?.some((m) => g.men.includes(m))) continue;
    tell({ type: 'doorBreached', door: B.room ?? null, p: B.door?.slice() ?? null, bang: true });
    g.told.breached = breachedNow = true;
  }
  if (!D || g.told.arrived) return;
  // (arrived: a move's point; a breach act's room (the squad's), else its point)
  const near = (p) => p && (hd(C, p) <= M.arrived || all.some((m) => hd(m.p, p) <= M.arrivedNear));
  if (D.kind === 'move' && near(D.to)) {
    g.told.arrived = true;
    return void tell({ type: 'groupArrived', at: D.to.slice() });
  }
  if (D.kind !== 'breach') return;
  const sqs = [...new Set(men.map((e) => e.unit ?? 'Alpha'))].map((u) => sim.squadMap?.get(u)).filter((sq) => sq?.flowBreach?.group === g.name);
  const B = sqs.find((sq) => sq.flowBreach.arrived)?.flowBreach;
  if (B || (!sqs.length && D.at && near(D.at))) {
    // (in without a bang: a team that has not drilled the breach, no one to throw it, or the room open: the door told passed)
    // (then groupArrived on the graph's next step: a link waiting on it from the stage doorBreached leads to sees it)
    if (!g.told.breached) {
      g.told.breached = true;
      return void tell({ type: 'doorBreached', door: B?.room ?? null, p: null, bang: false });
    }
    if (breachedNow) return;
    g.told.arrived = true;
    tell({ type: 'groupArrived', at: (B?.at ?? D.at).slice() });
  }
}

/**
 * A choice of the code put to the group's graph (the gate, as the police's and the apes': WP-GROUPFLOW3): true when the
 * graph has no stage for it (not gated), is in it, or goes there once told; false: its graph takes no link there.
 */
function gate(g, stage, type) {
  const H = flowHost();
  if (!stage || !H?.step) return true;
  if (g.run.stage === stage) return true;
  const ctx = g.ctx ?? {};
  const out = H.step(g.run, 0, { ...ctx, events: () => [{ type, group: g.name }], noises: () => [], moments: () => [] });
  g.pendingOut = [...(g.pendingOut ?? []), ...out];
  return g.run.stage === stage;
}

/** One step of the scene's groups' graphs. */
export function stepGroupFlows(sim, dt) {
  const w = sim.world;
  if (!w) return;
  if (!w._groupFlowScan) scan(sim);
  const G = w.groupFlows;
  if (!G?.length) return;
  // (men or animals added since: the members looked up again)
  const n = counts(w);
  if (n !== w._groupFlowScan) {
    w._groupFlowScan = n;
    for (const g of G) Object.assign(g, membersOf(w, g.name));
  }
  const H = flowHost();
  if (!H?.step) return;
  for (const g of G) {
    g.acc += dt;
    if (g.acc < P.every) continue;
    const step = g.acc;
    g.acc = 0;
    // (what the code tells it: one of them down; its squad falling back)
    const tells = [];
    const dead = g.men.filter((e) => !alive(e)).length + g.dogs.filter((d) => !alive(d)).length + g.animals.filter((a) => !alive(a)).length;
    if (dead > g.dead) tells.push({ type: 'memberDown', group: g.name, count: dead });
    g.dead = dead;
    const retreating = g.men.some((e) => e.squad && sim.squadMap?.get(e.unit ?? 'Alpha')?.retreating);
    if (retreating && !g.retreating) tells.push({ type: 'retreat', group: g.name });
    g.retreating = retreating;
    // (the drills' moments under the directive it was given, told before its step reads the world's events)
    const here = present(g);
    if (here.all.length && g.key != null) moments(sim, g, g.D ?? null, here.C, here.all);
    const { all, C, ctx } = contextOf(sim, g, H, tells);
    if (!all.length) continue;
    g.ctx = ctx;
    g.gate = (type) => gate(g, g.retreatStage, type);
    const out = [...(g.pendingOut ?? []), ...H.step(g.run, step, ctx)];
    g.pendingOut = null;
    g.started = true;
    g.noiseT = w.time ?? 0;
    applyEffects(sim, g, out, C);
    g.D = directiveAt(g.run.directive, C);
    g.Dkey = JSON.stringify(g.run.directive ?? null);
    drive(sim, g, g.D, C, H);
  }
}
