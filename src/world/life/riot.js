import { rng } from '../gen/city/layout.js';
import { buildingIn, entranceFor } from '../gen/city/indoor.js';
import { nearestEdge } from '../gen/city/streets.js';
import { sendCar, lanePointNear } from '../transport/routes/traffic.js';
import { alarm, posNow, clockText } from './life.js';
import { policeCall, launchUnit, toStation } from './police.js';
import { addAgent, removeAgent, moveAgent, face, act, OUTFITS, agentPos, cityFrame } from './crowd.js';
import { throwCanister } from '../../sim/gas.js';
import { impact } from '../../sim/impact.js';
import { MAT } from '../../sim/materials.js';
import { cursor } from '../../sim/events.js';
import RIOT_RULES from '../../files/rules/riot.json' with { type: 'json' };
import { newFlowRun, stepFlowSettled } from '../../ai/groupFlow.js';
import { cityFlow } from '../../ai/groupFlowPresets.js';

/**
 * Riots (no three.js): a crowd that gathers on an avenue, marches and chants, smashes, burns and
 * loots; the riot police who come in vans, form a line with their shields, advance, gas it and
 * make arrests until it breaks up.
 *
 *   startRiot(sim, { at, size })   at: a point (the city's frame; none: by the player, else the
 *                                  city's middle), size: how many in the crowd. Returns the riot.
 *   stepRiots(city, sim, dtc, dt)  (src/world/life/life.js advanceCity, each step)
 *
 * The crowd is a group, cheap at any size: its centre on the avenue's line (an axis along it, its
 * straight run through the junctions), each rioter a slot in the crowd round it (along, across:
 * in the road and on its pavements) that he walks to; the nearest to the player (src/world/life/crowd.js)
 * are people of the world (their own outfit: a hood, a scarf over the face), the rest instances
 * (render/cityLife.js). Its phases:
 *  - gathering: they come in along the avenue from both ways to the crowd ('riotStarted' at once);
 *    the residents out of doors near it go in (life.js alarm 'riot': home, or the nearest shop;
 *    those right by it run), the shops near it close (`unit.shut`); a little later someone calls
 *    the police (policeCall 'riot': the riot police are sent, RIOT.vans vans of four);
 *  - marching: the crowd along the avenue at a walk, chanting (a noise every few seconds, heard by
 *    the world: ai/perception.js), turning back at the end of its run;
 *  - the rampage (WP-GROUPFLOW6: a stage of its own, RIOT.rampageAfter s into the march): as it goes
 *    (every RIOT.vandal s) a shop's window smashed (the shop's glass voxels by its door, when the
 *    world has them: its shards' sound, sim/impact.js) or a smashed shop looted (a few of them in
 *    at its door and back: `unit.looted`, 'shopLooted');
 *  - the fire-setting (RIOT.firesAfter s into the rampage): among the smashing and looting a parked
 *    car or a bin set on fire (the fire sim: sim.addTorch, a 'fire' event: the fire brigade
 *    called); the police line ends either (its own stage) with both still going on;
 *  - the police line: the vans stop ahead of the crowd, the riot police (helmets, shields) form
 *    a line across the avenue and its pavements ('policeLine'), facing it; the crowd halts and
 *    the bold ones come forward to throw stones and bottles (a stone of the world's near the
 *    player: sim.throwStone; else a hit, mostly on a shield); the line advances at a slow walk to
 *    RIOT.hold m from the crowd's front, throws tear gas (a canister of sim/gas.js when the world
 *    has its air; a cloud the crowd feels either way: 'tearGas') and snatches those who come too
 *    close ('arrest': a rioter, his hands bound, walked to a van);
 *  - dispersal: the crowd's will (its morale: down in the gas, at each arrest, with the line
 *    close; a little up while it chants) against each rioter's boldness: one by one they run off
 *    along the avenue and down the side streets and are gone; when few are left the riot is over
 *    ('riotDispersed'), the police go back to their vans and to the station.
 * Who runs its phases (WP-GROUPFLOW2): riot.json `driver` 'graph' (the Groups editor's riot graph,
 * ai/groupFlowPresets.js riotFlow, or a group's copy set to drive the city's riots: riot.flow, a run of ai/groupFlow.js;
 * its stage is riot.phase, its stages' flags what the crowd does: march, chant, vandal, burn, disperse; its call act calls the
 * police) or 'code' (the phases above on their own, each doing what riot.json's phases' flags say). The two are the same
 * with the preset's graph: the graph is stepped where the code tests its phases (before the crowd's step: the time; on
 * the police line; after the crowd's step: the share left, measured only then). city.opts.riotDriver (or startRiot's
 * o.driver) overrides the file's (the tests compare the two).
 * The player in it (a story's conversation sets the flags: story/dialogue.js 'said'): `joinedRiot`
 * he is one of the crowd (close to the line, he is arrested: 'arrest', suspect 'player');
 * `helpedPolice` a rioter he knocks down is arrested; `guardShop` the shopkeeper's shop is not
 * looted while he stands by its door.
 */
// (its numbers in src/files/rules/riot.json, WP-GROUPFLOW: the Groups editor's riot graph reads them there too, ai/groupFlowPresets.js)
export const RIOT = { ...RIOT_RULES.riot, vans: [...RIOT_RULES.riot.vans], throwEvery: [...RIOT_RULES.riot.throwEvery] };
/** Its phases in order (riot.phase): the rules file's, the graph's stages. */
export const RIOT_PHASES = RIOT_RULES.phases.map((p) => p.id);
/** What the crowd does in each phase (riot.json phases' flags): the code's own, by riot.phase. */
const PHASE_DOES = Object.fromEntries(RIOT_RULES.phases.map((p) => [p.id, new Set(p.flags ?? [])]));
/** Does the crowd do `what` now (march, chant, vandal, burn, disperse): its graph's flag, else its phase's. */
export function riotDoing(riot, what) {
  return riot.flow ? !!riot.flow.flags[what] : !!PHASE_DOES[riot.phase]?.has(what);
}
const NAMES = ['Kai', 'Rex', 'Dani', 'Jojo', 'Ash', 'Sven', 'Milo', 'Tess', 'Bo', 'Ravi', 'Nico', 'Lou', 'Max', 'Yara', 'Finn', 'Ines', 'Remy', 'Zara'];
const HOODS = [[0.12, 0.12, 0.13], [0.2, 0.22, 0.25], [0.25, 0.12, 0.1], [0.1, 0.16, 0.22], [0.3, 0.3, 0.28], [0.18, 0.2, 0.12]];
const hyp = Math.hypot;

/* ------------------------------------------------------------------ the crowd's ground */

/** The straight run of road edge e through its junctions (where a road goes on straight): its axis. */
function axisOf(S, e) {
  const E = S.edges[e];
  const A = S.nodes[E.a];
  const u = [E.ux, E.uz];
  let s0 = 0, s1 = E.len;
  // (on through the junctions at either end while a road of the same kind goes on in line)
  for (const end of [1, -1]) {
    let cur = e, n = end > 0 ? E.b : E.a;
    for (let k = 0; k < 20; k++) {
      const N = S.nodes[n];
      let next = null;
      for (const e2 of N.edges) {
        if (e2 === cur) continue;
        const v = N.out.get(e2);
        if (v[0] * u[0] * end + v[1] * u[1] * end > 0.97 && S.edges[e2].kind === E.kind) next = e2;
      }
      const sN = (N.x - A.x) * u[0] + (N.z - A.z) * u[1];
      if (end > 0) s1 = Math.max(s1, sN);
      else s0 = Math.min(s0, sN);
      if (next == null) break;
      const E2 = S.edges[next];
      cur = next;
      n = E2.a === n ? E2.b : E2.a;
    }
  }
  return { A: [A.x, A.z], u, n: [-u[1], u[0]], s0, s1, half: E.halfW + E.pave * 0.7, road: E.halfW, e };
}
const at = (X, s, x) => [X.A[0] + X.u[0] * s + X.n[0] * x, X.A[1] + X.u[1] * s + X.n[1] * x];
const sOf = (X, p) => (p[0] - X.A[0]) * X.u[0] + (p[2] - X.A[1]) * X.u[1];
const xOf = (X, p) => (p[0] - X.A[0]) * X.n[0] + (p[2] - X.A[1]) * X.n[1];

/* ------------------------------------------------------------------ starting one */

/**
 * A riot breaks out near `at` (the city's frame; [x, z] or [x, y, z]), `size` people: on the
 * nearest avenue (else the nearest road). Returns the riot (sim.world.city.riots).
 */
export function startRiot(sim, o = {}) {
  const city = o.city ?? sim?.world?.city;
  if (!city) return null;
  const S = city.S, t = city.t;
  const R = rng((city.seed ?? 1) * 977 + (city.riotN = (city.riotN ?? 0) + 1) * 31);
  let p = o.at ?? null;
  if (p && p.length === 2) p = [p[0], S.y, p[1]];
  if (!p) {
    const pl = sim?.ai?.player?.p;
    p = pl ? cityFrame(city, pl) : city.focus ?? [S.nodes.reduce((a, n) => a + n.x, 0) / S.nodes.length, S.y, S.nodes.reduce((a, n) => a + n.z, 0) / S.nodes.length];
  }
  // the avenue nearest (a street if there is none)
  let e = nearestEdge(S, p[0], p[2]);
  let bd = Infinity;
  for (const E of S.edges) {
    if (E.kind !== 'avenue') continue;
    const A = S.nodes[E.a];
    const tt = Math.max(0, Math.min(E.len, (p[0] - A.x) * E.ux + (p[2] - A.z) * E.uz));
    const d = hyp(A.x + E.ux * tt - p[0], A.z + E.uz * tt - p[2]);
    if (d < bd) {
      bd = d;
      e = E.i;
    }
  }
  const X = axisOf(S, e);
  const size = Math.max(4, Math.round(o.size ?? RIOT.size));
  // (the crowd's centre: on the axis by the point, a little up the road from it: in sight, not on top of him)
  const sP = Math.max(X.s0 + 25, Math.min(X.s1 - 25, sOf(X, p) + (o.offset ?? 18)));
  const riot = {
    id: city.riotN, X, size, s: sP, dir: R() < 0.5 ? 1 : -1, t0: t, phase: 'gathering', R, morale: 1, crowd: [], police: [], vans: [],
    line: null, gas: [], arrests: 0, smashed: [], burning: [], looted: [], called: false, log: [], chantT: 0, vandalT: RIOT.vandal * 0.5,
    gasT: 0, snatchT: 0, player: { joined: false, police: false, guard: false }, keeper: null, over: false,
  };
  (city.riots ??= []).push(riot);
  // the crowd: in along the avenue from both ways, to their places in it
  const depth = Math.max(6, Math.sqrt(size) * 1.6);
  for (let k = 0; k < size; k++) {
    const from = sP + (R() < 0.5 ? -1 : 1) * (35 + R() * 50);
    const q = at(X, Math.max(X.s0 + 2, Math.min(X.s1 - 2, from)), (R() - 0.5) * 2 * X.half);
    const hood = HOODS[Math.floor(R() * HOODS.length)];
    const a = addAgent(city, {
      role: 'rioter', name: `${NAMES[Math.floor(R() * NAMES.length)]}`, unit: 'rioters', p: [q[0], S.y, q[1]], speed: 1.3 + R() * 0.4,
      outfit: { ...OUTFITS.rioter, cloth: hood }, cloth: hood,
      extra: { rioter: riot, bold: 0.2 + R() * 0.8, slot: [(R() - 0.5) * 2 * depth, (R() - 0.5) * 2 * X.half * 0.95], throwT: t + RIOT.throwEvery[0] + R() * 10, state: 'crowd' },
    });
    riot.crowd.push(a);
  }
  const c = at(X, sP, 0);
  riot.centre = [c[0], S.y, c[1]];
  // the people out of doors near it go in; the shops near it close
  alarm(city, 'riot', riot.centre, { r: 70, noCall: true, why: 'riot' });
  riot.shops = shopsNear(city, X, sP, 90);
  for (const sh of riot.shops) if (hyp(sh.door[0] - c[0], sh.door[1] - c[1]) < 50 && sh.unit) shutShop(city, sh, t);
  // a shopkeeper at the door of the nearest shop to the crowd (who would rather it stood)
  const keep = riot.shops.slice().sort((a2, b2) => hyp(a2.door[0] - c[0], a2.door[1] - c[1]) - hyp(b2.door[0] - c[0], b2.door[1] - c[1]))[0];
  if (keep) {
    const out = [keep.door[0] + keep.n[0] * 1.2, keep.door[1] + keep.n[1] * 1.2];
    riot.keeper = addAgent(city, { role: 'shopkeeper', name: 'Mr Haddad, the shopkeeper', unit: 'shopkeeper', p: [out[0], S.y, out[1]], outfit: OUTFITS.keeper, cloth: OUTFITS.keeper.cloth, extra: { shop: keep } });
    riot.keeper.yaw = Math.atan2(keep.n[0], keep.n[1]);
    keep.keeper = riot.keeper;
  }
  pushEvent(city, { type: 'riotStarted', pos: riot.centre.slice(), size, riot: riot.id, name: `a riot on the avenue: ${size} people` });
  logR(city, riot, `a riot breaks out (${size})`);
  // (its phases run by the graph: its start stage entered now)
  if ((o.driver ?? city.opts?.riotDriver ?? RIOT_RULES.driver) === 'graph') {
    riot.flow = newFlowRun(cityFlow('riot'), { seed: riot.id, strict: true });
    riotFlowStep(city, sim, riot);
  }
  return riot;
}

/** The shops along the axis near s: { bi, unit, door: [x, z], n (out of its door), smashed, looted }. */
/**
 * The shops' roller shutters (`unit.shut`): a shop that closes for a riot lets its shutter down over
 * its front (SHUTTER.width across its door, SHUTTER.height high, coming down in SHUTTER.down s of
 * the clock); forced up by the rioters who smash it (bent, half open); up again SHUTTER.reopen s
 * after the riot is over. city.shutters (drawn by render/cityLife.js): { shop, door, n, t, up, forced }.
 */
export const SHUTTER = { ...RIOT_RULES.shutter };
export function shutShop(city, sh, t, riot = sh.riot ?? null) {
  if (sh.unit) sh.unit.shut = t;
  const list = (city.shutters ??= []);
  if (list.some((q) => q.shop === sh && q.up == null)) return;
  list.push({ shop: sh, riot: riot ?? city.riots?.at(-1) ?? null, door: sh.door.slice(), n: sh.n.slice(), t, up: null, forced: null });
}
/** How far down a shutter is at clock t (0 up … 1 down; forced: half). */
export function shutterDown(q, t) {
  const d = Math.max(0, Math.min(1, (t - q.t) / SHUTTER.down));
  const u = q.up == null ? 0 : Math.max(0, Math.min(1, (t - q.up) / SHUTTER.down));
  return Math.min(d, 1 - u) * (q.forced != null ? 0.5 : 1);
}
/** The shutters all the way up again: off the list, the shops open. */
function shuttersUp(city, t) {
  if (!city.shutters?.length) return;
  city.shutters = city.shutters.filter((q) => {
    if (q.up == null || t < q.up + SHUTTER.down) return true;
    if (q.shop.unit) q.shop.unit.shut = null;
    return false;
  });
}

function shopsNear(city, X, s, r) {
  const out = [];
  const seen = new Set();
  for (const q of city.shops) {
    if (seen.has(q.bi)) continue; // (a building's shops: its front, one)
    seen.add(q.bi);
    const B = buildingIn(city, q.bi);
    const E = entranceFor(B, q.unit);
    const p = [E.p[0], 0, E.p[1]];
    if (Math.abs(xOf(X, p)) > X.half + 25 || Math.abs(sOf(X, p) - s) > r) continue;
    const b = city.layout.buildings[q.bi];
    out.push({ bi: q.bi, id: b.id, unitId: q.unit, unit: b.units?.find((u) => u.id === q.unit) ?? null, door: [E.p[0], E.p[1]], n: E.n, smashed: false, looted: false, y0: B.y0 });
  }
  return out;
}

function pushEvent(city, ev) {
  const w = city.sim?.world;
  const e = { time: w?.time ?? 0, clock: city.t, ...ev };
  w?.events?.push(e);
  city.events.push(e);
  return e;
}
function logR(city, riot, s) {
  riot.log.push(`${clockText(city.t)} ${s}`);
  if (riot.log.length > 120) riot.log.splice(0, 30);
}

/* ------------------------------------------------------------------ the step */

export function stepRiots(city, sim, dtc, dt) {
  if (city.shutters?.length) shuttersUp(city, city.t);
  if (!city.riots?.length || !(dtc > 0)) return;
  // (in chunks of at most half a second of the clock)
  const n = Math.max(1, Math.ceil(dtc / 0.5));
  for (let k = 0; k < n; k++) for (const riot of city.riots.slice()) stepRiot(city, sim, riot, dtc / n);
  city.riots = city.riots.filter((r) => !r.over);
}

function active(riot) {
  return riot.crowd.filter((a) => a.state === 'crowd' || a.state === 'loot');
}

function stepRiot(city, sim, riot, dt) {
  const t = city.t, X = riot.X, R = riot.R, S = city.S;
  riot.t = t;
  listen(city, sim, riot);
  landHits(city, sim, riot);
  const act0 = active(riot);
  // the crowd's front (towards the police, or the way it goes)
  const side = riot.line ? riot.line.side : riot.dir;
  let front = riot.s;
  for (const a of act0) {
    const s = sOf(X, a.p);
    if ((s - front) * side > 0) front = s;
  }
  riot.front = front;
  // the phases (the graph's: its time on, its call; the code's own)
  if (riot.flow) riotFlowStep(city, sim, riot);
  else {
    if (riot.phase === 'gathering' && t - riot.t0 > RIOT.gather) {
      riot.phase = 'marching';
      riot.phaseT = t;
      logR(city, riot, 'the crowd marches');
    } else if (riot.phase === 'marching' && t - riot.phaseT > RIOT.rampageAfter) {
      // (WP-GROUPFLOW6: the vandalism and the fire-setting stages of their own)
      riot.phase = 'rampage';
      riot.phaseT = t;
      logR(city, riot, 'the rampage: windows smashed, shops looted');
    } else if (riot.phase === 'rampage' && t - riot.phaseT > RIOT.firesAfter) {
      riot.phase = 'fires';
      riot.phaseT = t;
      logR(city, riot, 'fires set');
    }
    if (!riot.called && t - riot.t0 > RIOT.call) {
      riot.called = true;
      callPolice(city, sim, riot);
    }
  }
  if (riotDoing(riot, 'march')) {
    riot.s += riot.dir * RIOT.march * dt;
    if (riot.s > X.s1 - 25 || riot.s < X.s0 + 25) {
      riot.dir = -riot.dir;
      riot.s = Math.max(X.s0 + 25, Math.min(X.s1 - 25, riot.s));
    }
    // (not on into the police coming up the avenue: it halts short of their vans)
    if (riot.line && (riot.line.s - riot.s) * riot.line.side < RIOT.hold + 10) riot.s -= riot.dir * RIOT.march * dt;
  }
  const c = at(X, riot.s, 0);
  riot.centre = [c[0], S.y, c[1]];
  // chanting (heard by the world)
  riot.chantT += dt;
  if (riot.chantT > RIOT.chant && riotDoing(riot, 'chant') && act0.length) {
    riot.chantT = 0;
    const w = sim?.world;
    if (w) (w.noises ??= []).push({ p: agentPos(city, riot.centre), loud: RIOT.chantLoud, dB: RIOT.chantDb, time: w.time ?? 0, kind: 'chant', source: null });
    for (const a of act0) if (R() < 0.3 && !a.act) act(a, R() < 0.5 ? 'fistsUp' : 'signalHalt', t, 1.2);
  }
  // vandalism and fires as it goes (the stage's flags: vandal, burn)
  if (riotDoing(riot, 'vandal') || riotDoing(riot, 'burn')) {
    riot.vandalT -= dt;
    if (riot.vandalT <= 0) {
      riot.vandalT = RIOT.vandal * (0.6 + R() * 0.8);
      vandalise(city, sim, riot);
    }
  }
  // the crowd's will
  morale(city, riot, act0, dt);
  // the rioters
  for (const a of riot.crowd.slice()) stepRioter(city, sim, riot, a, dt);
  // the police
  stepPolice(city, sim, riot, dt);
  // over: few left (the graph's links out to its end, the share left measured now)
  if (riot.flow) riotFlowStep(city, sim, riot, [], true);
  else if (riot.phase !== 'dispersed' && t - riot.t0 > RIOT.endAfter && active(riot).length <= Math.max(RIOT.fewest, riot.size * RIOT.dispersed)) {
    riot.phase = 'dispersed';
    disperse(city, riot, t);
  }
  if (riot.endT != null && !riot.crowd.length && !riot.police.some((a) => !a.inCar) && t - riot.endT > 30) {
    riot.over = true;
    if (riot.keeper) removeAgent(city, riot.keeper);
  }
}

/** The riot over: those still in the crowd walk off, 'riotDispersed', the shutters up again later. */
function disperse(city, riot, t) {
  riot.endT = t;
  for (const a of riot.crowd) if (a.state !== 'arrested' && a.state !== 'gone' && a.state !== 'fleeing') goAway(riot, a, 'walk');
  pushEvent(city, { type: 'riotDispersed', pos: riot.centre.slice(), riot: riot.id, arrests: riot.arrests, looted: riot.looted.length, name: `the riot over: ${riot.arrests} arrested` });
  // the shutters up again half an hour on (the shops open again)
  for (const S2 of city.shutters ?? []) if (S2.riot === riot && S2.up == null) S2.up = t + SHUTTER.reopen;
  logR(city, riot, `dispersed (${riot.arrests} arrests)`);
}

/** The share of the crowd still in it (0..1; RIOT.fewest or fewer: none left). */
function activeShare(riot) {
  const n = active(riot).length;
  return n <= RIOT.fewest ? 0 : n / Math.max(1, riot.size);
}

/**
 * The riot's graph on (riot.flow, driver 'graph'): on to the riot's age, with `events` (the police line's), its
 * stage riot.phase, its effects done (its call to the police: callPolice once; its world events pushed), and its
 * flags' disperse the riot's end. end: after the crowd's step (the share of the crowd left is measured only then;
 * before it, the crowd counts as whole).
 */
function riotFlowStep(city, sim, riot, events = [], end = false) {
  const F = riot.flow;
  const before = F.stage;
  const dt = Math.max(0, city.t - riot.t0 - F.t);
  const L = riot.line;
  const ctx = {
    name: 'rioters',
    members: () => [],
    events: () => events,
    share: (k) => (k === 'active' && end ? activeShare(riot) : 1),
    centre: riot.centre?.slice(),
    home: riot.centre ? [riot.centre[0], riot.centre[2]] : [0, 0],
    threat: L ? at(riot.X, L.s, 0) : null,
  };
  const { out } = stepFlowSettled(F, dt, ctx);
  riot.phase = F.stage;
  if (F.stage !== before) logR(city, riot, `the graph: ${before} → ${F.stage}`);
  for (const e of out) {
    if (e.kind !== 'emit') continue;
    const ev = e.event;
    if (ev.type === 'groupTold' && /police/i.test(String(ev.to))) {
      if (!riot.called) {
        riot.called = true;
        callPolice(city, sim, riot);
      }
    } else pushEvent(city, { ...ev, pos: riot.centre.slice(), riot: riot.id });
  }
  if (riotDoing(riot, 'disperse') && riot.endT == null) disperse(city, riot, city.t);
}

/** The flags a story's conversation set (its 'said' events): the player's part in it. */
function listen(city, sim, riot) {
  const w = sim?.world;
  if (!w?.events) return;
  for (const ev of cursor(riot, 'listen', { from: 'now' }).read(w)) {
    const f = ev?.set?.flags;
    if (!f) continue;
    if (f.joinedRiot) riot.player.joined = true;
    if (f.helpedPolice) riot.player.police = true;
    if (f.guardShop) riot.player.guard = true;
  }
}

function callPolice(city, sim, riot) {
  // (someone at a window near it: a resident indoors within 80 m, or a passer-by)
  let by = null, bd = 80;
  for (const r of city.residents) {
    if (r.dead || r.ctl || !r.inside) continue;
    const q = posNow(city, r, city.t);
    const d = hyp(q[0] - riot.centre[0], q[2] - riot.centre[2]);
    if (d < bd) {
      bd = d;
      by = r;
    }
  }
  riot.crime = policeCall(city, { crime: 'riot', at: riot.centre, by });
  if (city.opts.dispatch === false || !city.police?.station) return;
  // the riot police: vans of four, to a point on the avenue ahead of the crowd
  const nv = Math.max(RIOT.vans[0], Math.min(RIOT.vans[1], Math.ceil(riot.size / 20)));
  const side = riot.dir;
  const sL = Math.max(riot.X.s0 + 8, Math.min(riot.X.s1 - 8, riot.s + side * 50));
  riot.line = { side, s: sL, formed: false, n: 0 };
  for (let k = 0; k < nv; k++) {
    const u = launchUnit(city, { kind: 'riot', crew: RIOT.perVan });
    if (!u) break;
    u.riot = riot;
    u.state = 'toRiot';
    u.car.siren = u.car.emergency = true;
    const q = at(riot.X, Math.max(riot.X.s0 + 5, Math.min(riot.X.s1 - 5, sL + side * (6 + k * 7))), 0);
    sendCar(city, u.car, lanePointNear(city.S, q[0], q[1], city.S.edges[riot.X.e].id), { onArrive: () => vanThere(city, riot, u) });
    riot.vans.push(u);
  }
  logR(city, riot, `the police called: ${riot.vans.length} vans of riot police`);
}

function vanThere(city, riot, u) {
  u.state = 'riot';
  u.car.siren = false;
  for (const a of u.crew) {
    a.inCar = null;
    a.p[0] = u.car.x + Math.sin(u.car.yaw) * 1.3;
    a.p[2] = u.car.z + Math.cos(u.car.yaw) * 1.3;
    a.task = 'line';
    riot.police.push(a);
  }
  // their places in the line, across the avenue (in the middle, if they are too few to span it)
  const L = riot.line, n = riot.police.length;
  const span = Math.min(2 * riot.X.half, (n - 1) * RIOT.gap);
  riot.police.forEach((a, j) => (a.slotX = -span / 2 + (n > 1 ? (j * span) / (n - 1) : 0)));
  L.n = n;
  logR(city, riot, `a van there: ${n} in the line`);
}

/* ------------------------------------------------------------------ the crowd */

function morale(city, riot, act0, dt) {
  const L = riot.line;
  let inGas = 0;
  for (const a of act0) if (gasAt(riot, a.p, city.t)) inGas++;
  const gasK = act0.length ? inGas / act0.length : 0;
  const close = L?.formed && Math.abs(L.s - riot.front) < RIOT.hold + 6 ? 1 : 0;
  const tired = city.t - riot.t0 > RIOT.tire ? 0.004 : 0;
  riot.morale = Math.max(0, Math.min(1, riot.morale + dt * (0.0015 - 0.006 * gasK - 0.0015 * close - tired)));
  riot.gasK = gasK;
}

function gasAt(riot, p, t) {
  for (const g of riot.gas) if (t < g.until && t > g.t0 && hyp(p[0] - g.p[0], p[2] - g.p[2]) < g.r) return g;
  return null;
}

/** Off he goes: along the avenue away from the police (or down a side street), and is gone. */
function goAway(riot, a, how = 'run') {
  const X = riot.X, R = riot.R;
  a.state = 'fleeing';
  a.act = null;
  const away = riot.line ? -riot.line.side : R() < 0.5 ? 1 : -1;
  const s = sOf(X, a.p) + away * (RIOT.gone + 10 + R() * 30);
  a.goal = at(X, s, (R() - 0.5) * 2 * X.half);
  a.reach = 1;
  a.speed = how === 'run' ? 3.6 + R() * 0.8 : 1.4;
}

function dropRioter(city, riot, a) {
  removeAgent(city, a);
  const k = riot.crowd.indexOf(a);
  if (k >= 0) riot.crowd.splice(k, 1);
}

function stepRioter(city, sim, riot, a, dt) {
  const t = city.t, X = riot.X, R = riot.R;
  if (a.dead) {
    a.state = 'gone';
    if (t - (a.deadT ??= t) > 120) dropRioter(city, riot, a);
    return;
  }
  if (a.state === 'fleeing') {
    moveAgent(a, dt);
    if (hyp(a.p[0] - riot.centre[0], a.p[2] - riot.centre[2]) > RIOT.gone || !a.goal) dropRioter(city, riot, a);
    return;
  }
  if (a.state === 'gone') return;
  if (a.state === 'arrested') {
    // walked to a van, his hands bound; in
    const v = a.van?.car;
    if (!v) {
      if (t - (a.arrestT ??= t) > 30) dropRioter(city, riot, a);
      return;
    }
    a.goal = [v.x - Math.cos(v.yaw) * 3, v.z + Math.sin(v.yaw) * 3];
    a.speed = 1.2;
    a.reach = 0.6;
    if (moveAgent(a, dt, 'boundIdle')) {
      dropRioter(city, riot, a);
      if (a.escort) a.escort.task = 'line';
    } else a.anim = 'boundWalk';
    return;
  }
  // a knocked down rioter by a player who is with the police: arrested
  if (a.downed && riot.player.police && a.near) return arrestRioter(city, riot, a, null, 'you');
  // breaking: in the gas, or the crowd's will less than his
  const g = gasAt(riot, a.p, t);
  if ((g && R() < dt * 0.05 * (1.2 - a.bold)) || riot.morale < (1 - a.bold) * 0.75 || riotDoing(riot, 'disperse')) {
    if (g) act(a, 'hitHead', t, 0.8); // (coughing, eyes streaming)
    goAway(riot, a, 'run');
    return;
  }
  const L = riot.line;
  if (a.state === 'loot') {
    // in at a smashed shop's door, a while, and back out to the crowd
    moveAgent(a, dt);
    if (!a.goal && t > a.lootUntil) {
      a.state = 'crowd';
      a.carrying = true;
    }
    return;
  }
  // his place in the crowd; the bold ones up to the front to throw, once the police are there
  let slot = at(X, riot.s + a.slot[0], a.slot[1]);
  if (L?.formed && a.bold > 0.55) slot = at(X, L.s - L.side * (RIOT.hold - 4 + (1 - a.bold) * 8), a.slot[1]);
  a.goal = slot;
  a.reach = 0.8;
  a.speed = riotDoing(riot, 'march') ? 1.1 : 1.6;
  const there = moveAgent(a, dt);
  if (there) {
    // facing the police (or the way they march)
    const ahead = at(X, sOf(X, a.p) + (L ? L.side : riot.dir) * 10, xOf(X, a.p));
    face(a, ahead[0], ahead[1]);
  }
  // a stone or a bottle at the line
  if (L?.formed && a.bold > 0.45 && t >= a.throwT && Math.abs(sOf(X, a.p) - L.s) < 25) {
    a.throwT = t + RIOT.throwEvery[0] + R() * (RIOT.throwEvery[1] - RIOT.throwEvery[0]);
    throwAt(city, sim, riot, a);
  }
}

function throwAt(city, sim, riot, a) {
  const R = riot.R, t = city.t;
  // you, with the police (their side: the story's flag, or in their riot gear) and in his reach: a stone at you now and then
  const me = playerIn(city, sim);
  if (me && (riot.player.police || me.riotGear) && !riot.player.joined && hyp(me.p[0] - a.p[0], me.p[2] - a.p[2]) < 28 && R() < 0.3) return stoneAtPlayer(city, sim, riot, a, me);
  const targets = riot.police.filter((o) => !o.inCar && !o.dead && o.task === 'line');
  if (!targets.length) return;
  const o = targets[Math.floor(R() * targets.length)];
  face(a, o.p[0], o.p[2]);
  act(a, 'throwGrenade', t, 1.0);
  const bottle = R() < 0.3;
  const fire = bottle && R() < 0.12;
  riot.thrown = (riot.thrown ?? 0) + 1;
  // near the player: a stone of the world's (it flies, lands, is heard)
  if (sim?.throwStone && a.near && sim.world?.projectiles) {
    const from = agentPos(city, [a.p[0], a.p[1] + 1.8, a.p[2]]);
    const to = agentPos(city, o.p);
    const dx = to[0] - from[0], dz = to[2] - from[2];
    const tf = Math.max(0.4, hyp(dx, dz) / 14);
    sim.throwStone(from, [dx / tf, (to[1] + 1.2 - from[1]) / tf + 4.9 * tf, dz / tf], 'rioter');
  }
  // what it does: mostly on a shield; a man hit now and then; a petrol bomb's fire on the ground
  if (R() < 0.4) {
    const onShield = o.shield && R() < 0.85;
    if (!onShield) {
      o.health -= bottle ? 10 : 7;
      if (o.rec) o.rec.health = o.health;
      if (o.health < 45) {
        o.task = 'van'; // (hurt: back to the van)
        logR(city, riot, `${o.name} hurt, back to the van`);
      }
    }
  }
  if (fire) burn(city, sim, [o.p[0] + (R() - 0.5) * 3, o.p[1] + 0.2, o.p[2] - riot.line.side * 2], 2.5e5, 25, 0.8, 'a petrol bomb', false);
}

/** You in the city's street (its frame), or null. */
function playerIn(city, sim) {
  const pl = sim?.ai?.player;
  if (!pl?.p || city.view) return null;
  return pl;
}
/**
 * A stone (or a bottle) thrown at you: it flies (a stone of the world's, sim.throwStone) and, half
 * the time, finds you when it lands (world.playerHits, weapon 'stone' or 'bottle': player/walk.js
 * takeHits, where your riot shield and helmet take it).
 */
function stoneAtPlayer(city, sim, riot, a, me) {
  const R = riot.R, t = city.t;
  face(a, me.p[0], me.p[2]);
  act(a, 'throwGrenade', t, 1.0);
  riot.thrown = (riot.thrown ?? 0) + 1;
  const from = agentPos(city, [a.p[0], a.p[1] + 1.8, a.p[2]]);
  const dx = me.p[0] - from[0], dz = me.p[2] - from[2];
  const tf = Math.max(0.4, hyp(dx, dz) / 14);
  if (sim?.throwStone && sim.world?.projectiles) sim.throwStone(from, [dx / tf, (me.p[1] + 1.4 - from[1]) / tf + 4.9 * tf, dz / tf], 'rioter');
  if (R() < 0.5) (riot.pendingHits ??= []).push({ t: t + tf, hit: { zone: R() < 0.35 ? 'head' : R() < 0.75 ? 'torso' : 'legs', from, weapon: R() < 0.3 ? 'bottle' : 'stone' } });
  riot.atPlayer = (riot.atPlayer ?? 0) + 1;
}
/** The stones thrown at you that land now: on you. */
function landHits(city, sim, riot) {
  const P = riot.pendingHits;
  if (!P?.length) return;
  const w = sim?.world;
  riot.pendingHits = P.filter((q) => {
    if (city.t < q.t) return true;
    if (w) (w.playerHits ??= []).push({ ...q.hit, time: w.time ?? 0 });
    return false;
  });
}

/**
 * Riot gear for you (a shield and a helmet, the riot police's: operator/rig.js riotPolice): from
 * the back of a riot police van standing in the street, or at the police station's door; within
 * 5 m of it (player/walk.js: E). The van (or the station), or null.
 */
export function riotKitNear(sim, p) {
  const city = sim?.world?.city;
  if (!city || city.view) return null;
  for (const riot of city.riots ?? [])
    for (const u of riot.vans ?? []) {
      const c = u.car;
      if (c && c.state !== 'drive' && hyp(c.x - p[0], c.z - p[2]) < 5) return { kind: 'van', car: c };
    }
  const st = city.police?.station;
  if (st && hyp(st.door[0] - p[0], st.door[1] - p[2]) < 5) return { kind: 'station' };
  return null;
}
/** What riot gear does to a blow on you (player/walk.js): the shield takes what comes at it from the front, the helmet a blow to the head. */
export function riotGearHit(gear, hit, me) {
  if (!gear) return { mult: 1, on: null };
  const blunt = hit.weapon === 'stone' || hit.weapon === 'bottle' || hit.weapon === 'fist' || hit.weapon === 'fragment';
  if (gear.shield && hit.from && hit.zone !== 'legs' && me?.dir) {
    const dx = hit.from[0] - me.p[0], dz = hit.from[2] - me.p[2], d = hyp(dx, dz) || 1;
    // (held before you: what comes from within 60° of where you face)
    if ((dx * me.dir[0] + dz * me.dir[2]) / d > 0.5 && (blunt || hit.weapon === 'knife')) return { mult: 0, on: 'shield' };
  }
  if (gear.helmet && hit.zone === 'head' && blunt) return { mult: 0.25, on: 'helmet' };
  return { mult: 1, on: null };
}

/* ------------------------------------------------------------------ vandalism */

function vandalise(city, sim, riot) {
  const R = riot.R, t = city.t, X = riot.X;
  const c = riot.centre;
  const near = (p, r) => hyp(p[0] - c[0], p[1] - c[2]) < r;
  const playerAt = sim?.ai?.player?.p ? cityFrame(city, sim.ai.player.p) : null;
  const guarded = (sh) => riot.player.guard && sh.keeper && playerAt && hyp(playerAt[0] - sh.door[0], playerAt[2] - sh.door[1]) < 8;
  // (what the stage lets them do: vandal, smash and loot; burn, cars and bins set alight. Their odds, of a roll, in turn:
  // loot 0.35, smash 0.35, a car 0.2, a bin the rest; with both as before WP-GROUPFLOW6, with one its own share of them)
  const smash = riotDoing(riot, 'vandal'), fire = riotDoing(riot, 'burn');
  const W = [smash ? 0.35 : 0, smash ? 0.35 : 0, fire ? 0.2 : 0, fire ? 0.1 : 0];
  const sum = W[0] + W[1] + W[2] + W[3];
  if (!(sum > 0)) return;
  const cut = [W[0] / sum, (W[0] + W[1]) / sum, (W[0] + W[1] + W[2]) / sum];
  const roll = R();
  // loot a smashed shop (a few of them in at its door)
  const smashed = riot.shops.filter((sh) => sh.smashed && !sh.looted && near(sh.door, 40) && !guarded(sh));
  if (smash && smashed.length && roll < cut[0]) {
    const sh = smashed[0];
    sh.looted = true;
    if (sh.unit) sh.unit.looted = t;
    riot.looted.push(sh);
    const crew = active(riot).sort((p, q) => hyp(p.p[0] - sh.door[0], p.p[2] - sh.door[1]) - hyp(q.p[0] - sh.door[0], q.p[2] - sh.door[1])).slice(0, 3);
    for (const a of crew) {
      a.state = 'loot';
      a.goal = [sh.door[0] - sh.n[0] * 0.5, sh.door[1] - sh.n[1] * 0.5];
      a.reach = 0.6;
      a.lootUntil = t + 15 + R() * 10;
    }
    pushEvent(city, { type: 'shopLooted', pos: [sh.door[0], city.S.y, sh.door[1]], shop: sh.id, unit: sh.unitId, keeper: !!sh.keeper, name: `shop ${sh.id} looted` });
    logR(city, riot, `shop ${sh.id} looted`);
    return;
  }
  // a shop's window smashed
  const whole = riot.shops.filter((sh) => !sh.smashed && near(sh.door, 30) && !guarded(sh));
  if (smash && whole.length && roll < cut[1]) {
    const sh = whole[Math.floor(R() * whole.length)];
    sh.smashed = true;
    // (a shutter down over it forced up first: bent, half open)
    const shu = city.shutters?.find((q) => q.shop === sh && q.up == null);
    if (shu) shu.forced = t;
    if (sh.unit) sh.unit.smashed = t;
    riot.smashed.push(sh);
    const n = smashGlass(city, sim, sh);
    pushEvent(city, { type: 'shopSmashed', pos: [sh.door[0], city.S.y, sh.door[1]], shop: sh.id, keeper: !!sh.keeper, glass: n, name: `shop ${sh.id}: its window smashed` });
    logR(city, riot, `shop ${sh.id}: window smashed (${n} glass voxels)`);
    return;
  }
  // a parked car set on fire
  let car = null, bd = 22;
  for (const q of city.cars) {
    if (q.state !== 'parked' || q.burning || q.kind === 'police' || q.kind === 'van') continue;
    const d = hyp(q.x - c[0], q.z - c[2]);
    if (d < bd) {
      bd = d;
      car = q;
    }
  }
  if (!fire) return;
  if (car && roll < cut[2]) {
    car.burning = t;
    riot.burning.push(car);
    burn(city, sim, [car.x, city.S.y + 0.8, car.z], 1.2e6, 900, 1.4, `car ${car.id}`);
    pushEvent(city, { type: 'carBurning', pos: [car.x, city.S.y, car.z], car: car.id, name: 'a car set on fire' });
    logR(city, riot, `car ${car.id} set on fire`);
    return;
  }
  // a bin on the pavement
  if ((riot.bins = (riot.bins ?? 0) + 1) > 6) return;
  const q = at(X, riot.s + (R() - 0.5) * 16, (R() < 0.5 ? -1 : 1) * (X.road + 1.2));
  const p = [q[0], city.S.y + 0.5, q[1]];
  riot.burning.push({ bin: true, p });
  burn(city, sim, p, 1.5e5, 420, 0.6, 'a bin');
  pushEvent(city, { type: 'binBurning', pos: p.slice(), name: 'a bin set on fire' });
  logR(city, riot, 'a bin set on fire');
}

/** A fire of the world's (its air: flames, smoke, heat) where the world has one; a 'fire' event (the fire brigade). */
function burn(city, sim, p, power, dur, r, what, call = true) {
  const q = agentPos(city, p);
  if (sim?.addTorch && sim.world?.airT && !city.view) {
    try {
      sim.addTorch(q, power, dur, r);
      sim.ignite?.(q, r + 0.5);
    } catch {
      /* (out of the world) */
    }
  }
  const w = sim?.world;
  if (call) w?.events?.push({ type: 'fire', pos: q.slice(), time: w.time ?? 0, name: what });
}

/** The shop window's glass by its door knocked out (the world's voxels, if it is built here). */
function smashGlass(city, sim, sh) {
  const w = sim?.world;
  if (!w?.mat || !w.voxelAt || city.view) return 0;
  let n = 0;
  const h = w.h;
  const across = [-sh.n[1], sh.n[0]];
  const base = city.S.y;
  try {
    for (let u = -4; u <= 4; u += h * 0.5)
      for (let s = -0.6; s <= 0.8; s += h * 0.5)
        for (let y = base + 0.4; y < base + 3.6; y += h * 0.5) {
          const x = sh.door[0] + across[0] * u - sh.n[0] * s, z = sh.door[1] + across[1] * u - sh.n[1] * s;
          const q = agentPos(city, [x, y, z]);
          const i = w.voxelAt(q[0], q[1], q[2]);
          if (i >= 0 && w.mat[i] === MAT.glass) {
            w.clearVoxel(i);
            n++;
          }
        }
    if (n) {
      const pos = agentPos(city, [sh.door[0], base + 1.5, sh.door[1]]);
      impact(sim, { pos, mass: Math.min(20, n * 2), velocity: [-sh.n[0] * 4, 0, -sh.n[1] * 4], materials: ['glass', 'glass'], kind: 'shatter', name: 'a shop window', radius: 0.05, size: 1.5, effects: { crush: false, damage: false, knock: false, shockwave: false } });
    }
  } catch {
    /* (a world without them) */
  }
  return n;
}

/* ------------------------------------------------------------------ the riot police */

const dxz = (p, q) => [p[0] - q[0], (p.length === 2 ? p[1] : p[2]) - (q.length === 2 ? q[1] : q[2])];

function stepPolice(city, sim, riot, dt) {
  const L = riot.line, t = city.t, X = riot.X;
  if (!L || !riot.police.length) return;
  const onFoot = riot.police.filter((a) => !a.inCar);
  const dispersed = riotDoing(riot, 'disperse');
  // formed: all at their places
  if (!L.formed && !dispersed) {
    const ok = onFoot.length >= Math.min(L.n, 4) && onFoot.every((a) => a.task !== 'line' || hyp(...dxz(at(X, L.s, a.slotX), a.p)) < 1.2);
    if (ok && riot.vans.every((u) => u.state === 'riot')) {
      L.formed = true;
      L.t = t;
      const q = at(X, L.s, 0);
      const ev = pushEvent(city, { type: 'policeLine', pos: agentPos(city, [q[0], city.S.y, q[1]]), riot: riot.id, officers: onFoot.length, name: 'the riot police form a line' });
      // (the graph's link on the line's event, now; the code's own phase)
      if (riot.flow) riotFlowStep(city, sim, riot, [ev]);
      else riot.phase = 'confront';
      logR(city, riot, `the line formed (${onFoot.length})`);
    }
  }
  // the line advances to its distance from the crowd's front, and holds
  if (L.formed && !dispersed) {
    const gap = (L.s - riot.front) * L.side;
    if (gap > RIOT.hold) L.s -= L.side * Math.min(gap - RIOT.hold, RIOT.advance * dt);
    // tear gas into the crowd, now and then
    riot.gasT += dt;
    if (gap < 28 && riot.gasT > RIOT.gasEvery) {
      riot.gasT = 0;
      tearGas(city, sim, riot);
    }
    // a snatch: one who came too close (or you, one of them)
    riot.snatchT += dt;
    if (riot.snatchT > RIOT.snatch) {
      const close = active(riot).filter((a) => Math.abs(sOf(X, a.p) - L.s) < RIOT.hold - 2);
      if (close.length) {
        riot.snatchT = 0;
        const v = close.sort((p, q) => Math.abs(sOf(X, p.p) - L.s) - Math.abs(sOf(X, q.p) - L.s))[0];
        const by = onFoot.filter((o) => o.task === 'line').sort((p, q) => hyp(...dxz(p.p, v.p)) - hyp(...dxz(q.p, v.p)))[0];
        if (by) arrestRioter(city, riot, v, by);
      }
      const pl = sim?.ai?.player?.p ? cityFrame(city, sim.ai.player.p) : null;
      if (riot.player.joined && pl && Math.abs(sOf(X, pl) - L.s) < 4 && Math.abs(xOf(X, pl)) < X.half + 2 && !riot.playerArrested) {
        riot.playerArrested = true;
        riot.arrests++;
        pushEvent(city, { type: 'arrest', suspect: 'player', name: 'You are under arrest', crime: 'riot', pos: pl.slice(), riot: riot.id });
        logR(city, riot, 'you are arrested');
      }
    }
  }
  for (const a of riot.police) {
    if (a.inCar || a.downed) continue;
    if (dispersed || a.task === 'van') {
      // back to the van, in
      const v = a.police?.car;
      if (!v) continue;
      a.goal = [v.x + Math.sin(v.yaw) * 1.3, v.z + Math.cos(v.yaw) * 1.3];
      a.speed = 1.6;
      a.reach = 0.6;
      if (moveAgent(a, dt) && (!dispersed || t - riot.endT > 15)) a.inCar = a.police;
      continue;
    }
    if (a.task === 'snatch') {
      const v = a.target;
      if (!v || v.state !== 'arrested' || v.gone) {
        a.task = 'line';
        continue;
      }
      a.goal = [v.p[0] + Math.sin(v.yaw) * 0.7, v.p[2] + Math.cos(v.yaw) * 0.7];
      a.speed = 1.3;
      a.reach = 0.4;
      moveAgent(a, dt);
      continue;
    }
    // in the line: at his place, facing the crowd, the shield up
    a.goal = at(X, L.s, a.slotX);
    a.reach = 0.3;
    a.speed = L.formed ? 1.2 : 2.2;
    if (moveAgent(a, dt, 'block')) {
      const f = at(X, L.s - L.side * 10, a.slotX);
      face(a, f[0], f[1]);
    }
  }
  // the vans home once their crews are in
  for (const u of riot.vans) {
    if (u.state === 'riot' && u.crew.every((a) => a.inCar)) {
      u.state = 'home';
      for (const a of u.crew) {
        const k = riot.police.indexOf(a);
        if (k >= 0) riot.police.splice(k, 1);
      }
      toStation(city, u);
    }
  }
}

function arrestRioter(city, riot, v, by, who = null) {
  v.state = 'arrested';
  v.act = null;
  v.anim = 'boundIdle';
  v.goal = null;
  v.escort = by;
  // (to the nearest van)
  let van = null, bd = Infinity;
  for (const u of riot.vans) {
    const d = hyp(u.car.x - v.p[0], u.car.z - v.p[2]);
    if (d < bd) {
      bd = d;
      van = u;
    }
  }
  v.van = van;
  if (by) {
    by.task = 'snatch';
    by.target = v;
  }
  riot.arrests++;
  riot.morale = Math.max(0, riot.morale - 0.02);
  pushEvent(city, { type: 'arrest', suspect: v.name, rioter: true, crime: 'riot', pos: v.p.slice(), riot: riot.id, by: who ?? by?.name ?? 'police', name: `${v.name} arrested` });
  logR(city, riot, `${v.name} arrested${who ? ' (by you)' : ''}`);
}

function tearGas(city, sim, riot) {
  const R = riot.R, t = city.t, X = riot.X, L = riot.line;
  const sTo = riot.front - L.side * (4 + R() * 6);
  const q = at(X, sTo, (R() - 0.5) * X.half);
  const p = [q[0], city.S.y, q[1]];
  riot.gas = riot.gas.filter((g) => t < g.until);
  riot.gas.push({ p, r: RIOT.gasR, t0: t + 1.6, until: t + RIOT.gasT });
  // a canister of the world's (its cloud in the air: sim/gas.js), from one of the line
  const w = sim?.world;
  const by = riot.police.find((a) => !a.inCar && a.task === 'line');
  if (by) act(by, 'throwGrenade', t, 1.0);
  if (w?.projectiles && w.NA && !city.view && by) {
    const from = agentPos(city, [by.p[0], by.p[1] + 1.7, by.p[2]]);
    const to = agentPos(city, p);
    const dx = to[0] - from[0], dz = to[2] - from[2];
    const tf = Math.max(0.6, hyp(dx, dz) / 13);
    try {
      throwCanister(w, 'gas', from, [dx / tf, (to[1] - from[1]) / tf + 4.9 * tf, dz / tf], null);
    } catch {
      /* (no air) */
    }
  }
  riot.gasN = (riot.gasN ?? 0) + 1;
  pushEvent(city, { type: 'tearGas', pos: agentPos(city, p), riot: riot.id, name: 'tear gas' });
  logR(city, riot, 'tear gas');
}

/** The riots going on in a city, in words (an inspector, a test). */
export function riotReport(city) {
  return (city.riots ?? []).map((r) => `riot ${r.id}: ${r.phase}, ${active(r).length}/${r.size} in it, morale ${r.morale.toFixed(2)}, ${r.police.length} police${r.line?.formed ? ' (line)' : ''}, ${r.arrests} arrests, ${r.smashed.length} smashed, ${r.looted.length} looted, ${r.burning.length} fires`).join('\n');
}
