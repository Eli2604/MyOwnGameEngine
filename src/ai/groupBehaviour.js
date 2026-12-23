import { SPECIES } from '../models/animal.js';
import { steerAlong, profileOf } from '../sim/nav.js';
import { normalizeGroup, placeMembers, inHome, homePolygon, rngOf, SIDES, cuesForEvent, rigForMember, primaryModeOf, layerOf } from './groups.js';
import { newMorale, stepMorale } from './groupMorale.js';
import { DRILLS, newFormation, order as drillOrder, stepDrill, circleGoal, stepHorseArchers, bowShot, slotWorld } from './formations.js';

/**
 * A group's behaviour played in a small area (the Groups module's ▶ Preview: src/editor/groups/stage.js;
 * the tests). Pure logic: a little world of the group's members ({ enemies, dogs, animals, apes,
 * fish }, as the world's renderers take them: render/enemies.js, dogs.js, animals.js, apes.js) and a
 * step that moves them as the group's behaviour says:
 *
 *  - flocking (a flock, a school): each a boid steering by its neighbours: separation (away from
 *    those too close), alignment (with their heading), cohesion (towards their centre), a wander
 *    target in the home area renewed now and then, and back inside the home area when out of it;
 *  - grazing and moving on (a herd): each grazes a step at a time, head down, drifting towards the
 *    herd's goal, back towards the others when it strays, a body's length apart; the goal moved on
 *    to another spot of the home area every moveOn seconds;
 *  - following the leader (a pack, a troop, a squad holding, a crew): the leader wanders the home
 *    area (or goes for the threat: a squad), the others keep their places in the formation behind him,
 *    turned as he is;
 *  - a patrol route: the leader walks it point by point (a post: he waits there its seconds, looking
 *    round), in order (loop, back and forth, one way), the others in file behind him;
 *  - fleeing from threats (any group with flee on): a threat within `at` m of any of them alarms
 *    them all; they run away from it together, until `to` m off, then stop and look back;
 *  - the drill (a cohort, a troop of horse: ai/formations.js): formed, then its next order after a
 *    while (advance on the threat, wheel, open and close, charge, retreat), each man to his slot in
 *    his stance (shields locked, pikes levelled); horse archers ride their loop round the threat.
 *
 * In Play the world's own AIs run the members (models/agentGroup.js: the squad AI on its route, the
 * herds of sim/herds.js, the birds' flocks of sim/animals.js, the dogs, the apes, the fish schools);
 * this is the group's own behaviour in the editor, quick and with nothing else in the world.
 */

const TAU = Math.PI * 2;
/** The drill's stances that have a clip of their own on the move (operator/rig.js: shieldFrontWalk...). */
export const WALKS = { shieldFront: 1, shieldOver: 1, shieldSide: 1, shieldBack: 1, pikeLevel: 1, pikeUp: 1 };
const len2 = (x, z) => Math.hypot(x, z);
/** How fast each kind goes (m/s): walk, run. */
function paces(m) {
  if (m.as === 'man') return [1.4, 4.5];
  if (m.as === 'dog') return [1.4, 7];
  if (m.as === 'ape') return [0.9, 4];
  if (m.as === 'fish') return [0.6, 3];
  const S = SPECIES[m.species ?? m.ref];
  return [S?.gaits?.walk ?? 1, S?.gaits?.run ?? 6];
}

/**
 * What the world's renderers read of a sim World beside its members (render/enemies.js: the events
 * it plays, the voxels its ragdolls, physics and lights fall on, physics/voxelCollider.js fromWorld):
 * an empty grid over flat ground at y = 0 (the collider's floor), no events. The preview has no voxels.
 */
export function emptyGround(w, h = 0.25) {
  return Object.assign(w, {
    h,
    nx: 0,
    ny: 0,
    nz: 0,
    mat: new Uint8Array(0),
    flags: new Uint8Array(0),
    owner: new Int32Array(0),
    events: [],
    inBounds: () => false,
    idx: () => -1,
    voxelAt: () => -1,
  });
}

/**
 * The group's little world: its members in formation at the origin, the group facing −z. `home`: the
 * home it keeps to in the world's coordinates when it is a place in the world (ai/placeAreas.js
 * placeHome: a polygon); else its own home round the origin.
 */
export function previewWorld(g, lib = [], { seed = 1, home = null } = {}) {
  const G = normalizeGroup(g);
  const L = placeMembers(G, lib);
  const side = SIDES[G.side].side;
  const w = { time: 0, group: G, members: [], enemies: [], dogs: [], animals: [], apes: [], fish: [], threat: null, goal: [0, 0], goalT: 0, leg: 0, dir: 1, wait: 0, visited: [], alarm: false, rand: rngOf(seed), size: [80, 10, 80] };
  emptyGround(w);
  // (its home: a place in the world, else its own round it; the middle the flock turns back to)
  w.home = home ?? G.home;
  const HP = home ? homePolygon(home) : null;
  w.homeC = HP ? [HP.reduce((s, q) => s + q[0], 0) / HP.length, HP.reduce((s, q) => s + q[1], 0) / HP.length] : [0, 0];
  let apeK = 0;
  L.forEach((m, k) => {
    const base = { p: m.slot.slice(), vel: [0, 0, 0], yaw: Math.PI, speed: 0, slot: m.slot.slice(), as: m.as, k, home: m.slot.slice(), group: G.name, seed: w.rand() };
    let e;
    const rig = rigForMember(G.behaviour, { index: k, agent: m.agent?.name, species: m.species ?? m.ref });
    if (m.as === 'man') {
      const A = m.agent;
      e = Object.assign(base, { name: A.name, archetype: rig?.archetype ?? A.archetype, ...(rig?.sculpt ?? A.sculpt ? { sculpt: rig?.sculpt ?? A.sculpt } : {}), kit: { ...(A.kit ?? {}) }, looks: { ...A.looks }, ...(A.body ? { body: { ...A.body } } : {}), ...(rig?.voice ?? A.voice ? { voice: { ...(rig?.voice ?? A.voice) } } : {}), voiceSeed: `${G.name}|${A.name}|${k}`, skill: A.skill, side, health: 100, state: 'patrol', anim: 'idle', loadout: 'rifle' });
      w.enemies.push(e);
    } else if (m.as === 'dog') {
      e = Object.assign(base, { breed: m.ref ?? 'shepherd', size: m.agent?.dog?.size ?? 1, anim: 'stand', mode: 'heel', name: m.agent?.name ?? 'Dog', side });
      w.dogs.push(e);
    } else if (m.as === 'animal') {
      const sp = m.ref ?? 'cat';
      const S = SPECIES[sp] ?? SPECIES.cat;
      e = Object.assign(base, { species: sp, coat: m.agent?.animal?.coat && m.agent.animal.coat !== 'auto' ? m.agent.animal.coat : S.coats[k % S.coats.length], size: (m.agent?.animal?.size ?? 1) * (0.92 + 0.16 * w.rand()), anim: 'stand', health: 30, ...(S.kind === 'bird' && m.slot[1] > 1 ? { air: true } : {}), ...(S.male && k === 0 ? { male: true } : {}) });
      w.animals.push(e);
    } else if (m.as === 'ape') {
      const a = (apeK / Math.max(1, L.length)) * TAU, r = apeK ? 1.5 + 0.6 * apeK : 0;
      e = Object.assign(base, { p: [Math.cos(a) * r, 0, Math.sin(a) * r], species: m.ref, size: apeK ? 0.8 : 1, role: apeK ? (apeK > 3 ? 'young' : 'female') : 'silverback', anim: 'walk', phase: 0, troop: 0, pitch: 0 });
      e.slot = e.p.slice();
      apeK++;
      w.apes.push(e);
    } else if (m.as === 'fish') {
      const a = w.rand() * TAU, r = Math.sqrt(w.rand()) * Math.max(1, G.formation.spacing * Math.sqrt(L.length) * 0.5);
      e = Object.assign(base, { p: [Math.cos(a) * r, 1 + (w.rand() - 0.5) * 1.2, Math.sin(a) * r], species: m.ref, anim: 'swim' });
      e.slot = e.p.slice();
      w.fish.push(e);
    } else return;
    if (rig) {
      if (rig.voice) e.voice = { ...rig.voice };
      if (rig.coat && e.species) e.coat = rig.coat;
      if (rig.size != null) e.size = (e.size ?? 1) * rig.size;
      e.rig = rig;
    }
    w.members.push(e);
  });
  return w;
}

/** The members' centre (x, z) and their mean velocity. */
function centre(M) {
  let x = 0, y = 0, z = 0, vx = 0, vz = 0;
  for (const m of M) (x += m.p[0]), (y += m.p[1]), (z += m.p[2]), (vx += m.vel[0]), (vz += m.vel[2]);
  const n = Math.max(1, M.length);
  return { x: x / n, y: y / n, z: z / n, vx: vx / n, vz: vz / n };
}
/** A point of the home area (random). */
function homePoint(w) {
  const H = w.home ?? w.group.home;
  const [cx, cz] = w.homeC ?? [0, 0];
  const P = homePolygon(H);
  const xs = P.map((q) => q[0]), zs = P.map((q) => q[1]);
  for (let t = 0; t < 20; t++) {
    const x = Math.min(...xs) + w.rand() * (Math.max(...xs) - Math.min(...xs));
    const z = Math.min(...zs) + w.rand() * (Math.max(...zs) - Math.min(...zs));
    if (inHome(H, x, z)) return [cx + (x - cx) * 0.8, cz + (z - cz) * 0.8];
  }
  return [cx, cz];
}
/** Steer m's velocity towards (vx, vz) by rate k (per s), its speed clamped. */
function steer(m, vx, vz, k, dt, max) {
  const t = Math.min(1, k * dt);
  m.vel[0] += (vx - m.vel[0]) * t;
  m.vel[2] += (vz - m.vel[2]) * t;
  const s = len2(m.vel[0], m.vel[2]);
  if (s > max) (m.vel[0] *= max / s), (m.vel[2] *= max / s);
}
/** The profile a member moves by (sim/nav.js: its radius in the steering). */
const profileFor = (m) => (m.as === 'man' ? 'man' : m.as === 'dog' ? 'dog' : profileOf(SPECIES[m.species ?? m.ref] ?? null));
/**
 * Walk m towards (x, z) at up to v m/s; arrived: within r. M: the group's members: their way bent
 * round the others by the one steering (sim/nav.js steerAlong, sim/bodies.js avoidOthers).
 */
function goTo(m, x, z, v, dt, r = 0.4, M = null) {
  const dx = x - m.p[0], dz = z - m.p[2], d = len2(dx, dz);
  if (d < r) return steer(m, 0, 0, 6, dt, v), true;
  const s = Math.min(v, d * 1.5);
  let ux = dx / d, uz = dz / d;
  if (M && M.length > 1) {
    const St = steerAlong({ p: m.p, vel: m.vel }, [[x, m.p[1], z]], { profile: profileFor(m), speed: s, reach: r, others: (cb) => M.forEach((o) => o !== m && cb(o)), velOf: (b) => [b.vel[0], b.vel[2]] });
    if (!St.arrived) (ux = St.ux), (uz = St.uz);
  }
  steer(m, ux * s, uz * s, 4, dt, v);
  return false;
}

/** Boids: separation, alignment, cohesion, a wander target, the home area. */
function flock(w, M, dt) {
  const B = w.group.behaviour.flock;
  const sp = w.group.formation.spacing;
  const max = w.alarm ? B.speed * 1.6 : B.speed;
  const view = Math.max(sp * 6, 8);
  const all = centre(M);
  if (w.time >= w.goalT) (w.goal = homePoint(w)), (w.goalT = w.time + 6 + w.rand() * 6);
  for (const m of M) {
    let sx = 0, sz = 0, sy = 0, ax = 0, az = 0, cx = 0, cz = 0, cy = 0, n = 0;
    for (const o of M) {
      if (o === m) continue;
      const dx = o.p[0] - m.p[0], dy = o.p[1] - m.p[1], dz = o.p[2] - m.p[2];
      const d = Math.hypot(dx, dy, dz);
      if (d > view) continue;
      n++;
      ax += o.vel[0];
      az += o.vel[2];
      cx += o.p[0];
      cz += o.p[2];
      cy += o.p[1];
      // (separation: harder the closer; within the spacing)
      if (d < sp * 2.5 && d > 1e-6) {
        const f = (sp * 2.5 - d) / (sp * 2.5) / d;
        sx -= dx * f;
        sz -= dz * f;
        sy -= dy * f;
      }
    }
    let fx = 0, fz = 0;
    if (n) {
      fx += B.alignment * (ax / n - m.vel[0]) * 1.0;
      fz += B.alignment * (az / n - m.vel[2]) * 1.0;
      fx += B.cohesion * (cx / n - m.p[0]) * 0.3;
      fz += B.cohesion * (cz / n - m.p[2]) * 0.3;
      m.vy = (m.vy ?? 0) + (B.cohesion * (cy / n - m.p[1]) * 0.3 + B.separation * sy * 3) * dt;
    }
    // (and the whole flock's centre, weaker: a straggler out of sight of the others comes back)
    fx += B.cohesion * (all.x - m.p[0]) * 0.1;
    fz += B.cohesion * (all.z - m.p[2]) * 0.1;
    fx += B.separation * sx * max * 1.2;
    fz += B.separation * sz * max * 1.2;
    // (the wander target; away from the threat when alarmed)
    if (w.alarm && w.threat) {
      const dx = m.p[0] - w.threat[0], dz = m.p[2] - w.threat[1], d = Math.max(0.5, len2(dx, dz));
      fx += (dx / d) * max * 2;
      fz += (dz / d) * max * 2;
    } else {
      const dx = w.goal[0] - m.p[0], dz = w.goal[1] - m.p[2], d = Math.max(0.5, len2(dx, dz));
      fx += B.wander * (dx / d) * max * 0.5;
      fz += B.wander * (dz / d) * max * 0.5;
    }
    // (back into the home area)
    if (!inHome(w.home ?? w.group.home, m.p[0], m.p[2])) {
      const [cx, cz] = w.homeC ?? [0, 0];
      const ox = m.p[0] - cx, oz = m.p[2] - cz, d = Math.max(0.5, len2(ox, oz));
      fx -= (ox / d) * max * 1.5;
      fz -= (oz / d) * max * 1.5;
    }
    m.vel[0] += fx * dt;
    m.vel[2] += fz * dt;
    const s = len2(m.vel[0], m.vel[2]);
    // (birds and fish keep moving: never slower than half their speed)
    const lo = max * 0.5;
    if (s > max) (m.vel[0] *= max / s), (m.vel[2] *= max / s);
    else if (s < lo) {
      const a = s > 1e-6 ? 1 : 0;
      m.vel[0] = a ? (m.vel[0] / s) * lo : Math.sin(m.yaw) * lo;
      m.vel[2] = a ? (m.vel[2] / s) * lo : Math.cos(m.yaw) * lo;
    }
    // (height: a bird's between 3 and 20 m, a fish's between 0.3 and 3 m; damped)
    const [y0, y1] = m.as === 'fish' ? [0.3, 3] : m.air ? [3, 20] : [m.p[1], m.p[1]];
    m.vy = ((m.vy ?? 0) + (m.p[1] < y0 ? 2 : m.p[1] > y1 ? -2 : 0) * dt) * 0.96;
    m.p[1] = Math.max(y0 - 0.5, Math.min(y1 + 0.5, m.p[1] + m.vy * dt));
  }
}

/** Grazing and moving on: the herd's goal, each drifting to it a step at a time, head down; back to the others when strayed. */
function graze(w, M, dt) {
  const B = w.group.behaviour.graze;
  const sp = w.group.formation.spacing;
  if (w.time >= w.goalT) (w.goal = homePoint(w)), (w.goalT = w.time + B.moveOn * (0.7 + 0.6 * w.rand()));
  const C = centre(M);
  const spread = sp * Math.sqrt(M.length) * 0.9 + sp;
  for (const m of M) {
    // (each its own rhythm: a few steps, then head down a while)
    m.bite = (m.bite ?? m.seed * 4) - dt;
    if (m.bite < 0) m.bite = 2 + 4 * w.rand();
    const stepping = m.bite < 1.2;
    let tx = w.goal[0] - C.x, tz = w.goal[1] - C.z;
    const dg = len2(tx, tz);
    tx = dg > 1 ? tx / dg : 0;
    tz = dg > 1 ? tz / dg : 0;
    // (strayed: back towards the others)
    const dx = C.x - m.p[0], dz = C.z - m.p[2], dc = len2(dx, dz);
    if (dc > spread) (tx += (dx / dc) * 1.5), (tz += (dz / dc) * 1.5);
    let sx = 0, sz = 0;
    for (const o of M) {
      if (o === m) continue;
      const ox = m.p[0] - o.p[0], oz = m.p[2] - o.p[2], d = len2(ox, oz);
      if (d < sp * 0.7 && d > 1e-6) (sx += ox / d), (sz += oz / d);
    }
    tx += sx;
    tz += sz;
    const t = len2(tx, tz);
    const v = stepping ? B.speed * 1.5 : sx || sz ? B.speed * 0.5 : 0;
    steer(m, t > 1e-6 ? (tx / t) * v : 0, t > 1e-6 ? (tz / t) * v : 0, 3, dt, Math.max(B.speed * 2, 0.6));
    m.grazing = !stepping;
  }
}

/** Following the leader: the leader to a goal, the others to their places in the formation behind him, turned as he is. */
function follow(w, M, dt, leaderGoal, v) {
  const L = M[0];
  if (!L) return;
  if (leaderGoal) goTo(L, leaderGoal[0], leaderGoal[1], v, dt, 0.5, M);
  else steer(L, 0, 0, 4, dt, v);
  const yaw = len2(L.vel[0], L.vel[2]) > 0.2 ? Math.atan2(L.vel[0], L.vel[2]) : L.yaw;
  // (the slots are for a group facing −z, i.e. yaw π: turned by the leader's yaw from that)
  const a = yaw - Math.PI, c = Math.cos(a), s = Math.sin(a);
  for (const m of M) {
    if (m === L) continue;
    const ox = m.slot[0] - L.slot[0], oz = m.slot[2] - L.slot[2];
    const x = L.p[0] + ox * c + oz * s, z = L.p[2] - ox * s + oz * c;
    goTo(m, x, z, v * 1.4, dt, 0.3, M);
  }
}

/** The patrol route: the leader point to point, waiting at each its seconds; a post: looking round. */
function patrol(w, M, dt) {
  const B = w.group.behaviour;
  const R = B.route;
  const [walk] = paces(M[0] ?? { as: 'man' });
  if (!R.length) return follow(w, M, dt, null, walk);
  const q = R[w.leg];
  const L = M[0];
  if (w.wait > 0) {
    w.wait -= dt;
    L.looking = !!q.post;
    if (q.post) L.yaw += Math.sin(w.time * 0.8) * dt * 0.8;
    follow(w, M, dt, null, walk);
    if (w.wait <= 0) next(w, R.length, B.order);
    return;
  }
  L.looking = false;
  follow(w, M, dt, [q.x, q.z], walk);
  if (len2(L.p[0] - q.x, L.p[2] - q.z) < 0.6) {
    w.visited.push(w.leg);
    w.wait = q.wait || 0.01;
  }
}
function next(w, n, order) {
  if (order === 'back and forth') {
    if (w.leg + w.dir >= n || w.leg + w.dir < 0) w.dir = -w.dir;
    w.leg = Math.max(0, Math.min(n - 1, w.leg + w.dir));
  } else if (order === 'one way') w.leg = Math.min(n - 1, w.leg + 1);
  else w.leg = (w.leg + 1) % n;
}

/** Fleeing from threats: alarmed when a threat comes within `at` of any of them; calm again `to` m off. */
function flee(w, M, dt) {
  const F = w.group.behaviour.flee, Mo = w.group.behaviour.morale;
  if (!w.threat) return void (w.alarm = false);
  const near = Math.min(...M.map((m) => len2(m.p[0] - w.threat[0], m.p[2] - w.threat[1])));
  // its morale (ai/groupMorale.js): under fire the nearer the threat (within half again its alarm distance); quiet, back up
  if (Mo?.on) {
    w.morale ??= newMorale(Mo);
    stepMorale(w.morale, Mo, { fire: Math.max(0, 1 - near / Math.max(4, F.at * 1.5)), size: M.length }, dt);
  }
  // (broken: they flee whatever the switch, until they rally)
  const broken = w.morale?.state === 'fleeing';
  if (!F.on && !broken) return void (w.alarm = false);
  if (broken) w.alarm = true;
  else if (!w.alarm && F.on && near < F.at) w.alarm = true;
  else if (w.alarm && (near > F.to || !F.on)) w.alarm = false;
  if (!w.alarm || (w.group.behaviour.mode === 'flock' && !broken)) return w.alarm;
  // (together: away from the threat, along the group's own heading, a body's length apart)
  const C = centre(M);
  const dx = C.x - w.threat[0], dz = C.z - w.threat[1], d = Math.max(0.5, len2(dx, dz));
  for (const m of M) {
    const [, run] = paces(m);
    let tx = dx / d + (C.x - m.p[0]) * 0.05, tz = dz / d + (C.z - m.p[2]) * 0.05;
    for (const o of M) {
      if (o === m) continue;
      const ox = m.p[0] - o.p[0], oz = m.p[2] - o.p[2], e = len2(ox, oz);
      if (e < w.group.formation.spacing * 0.6 && e > 1e-6) (tx += (ox / e) * 0.5), (tz += (oz / e) * 0.5);
    }
    const t = Math.max(1e-6, len2(tx, tz));
    steer(m, (tx / t) * run, (tz / t) * run, 3, dt, run);
  }
  return true;
}

/**
 * The drill (ai/formations.js): the formation made once from the members as they stand (facing −z:
 * heading π), its first order, then its next after `after` s (advance, charge: on the threat); each
 * man walked to his slot, turned to its face, posed in its stance; horse archers round the threat.
 */
function drill(w, M, dt) {
  const G = w.group;
  const B = G.behaviour.drill;
  const shape = G.formation.shape;
  if (!DRILLS[shape]) return follow(w, M, dt, null, paces(M[0])[0]);
  if (!w.drill) {
    const men = w.members.filter((m) => m.as === 'man' || m.as === 'animal');
    w.drill = newFormation(shape, men, { c: [0, 0], heading: Math.PI + (G.formation.facing * Math.PI) / 180, spacing: G.formation.spacing, bySkill: false, drill: B.skill ?? 0.6 });
    w.drill.base = [0, 0];
    // (its first man where he stands: the slots are the group's, the leader at the origin)
    const W0 = slotWorld(w.drill, 0), m0 = w.drill.members[0];
    if (m0) w.drill.c = [w.drill.c[0] + m0.p[0] - W0.p[0], w.drill.c[1] + m0.p[2] - W0.p[1]];
    drillOrder(w.drill, B.order);
  }
  const F = w.drill;
  const threat = G.behaviour.threat;
  if (F.orderT > B.after && F.order === B.order && B.then !== B.order) drillOrder(F, B.then, B.then === 'wheel' ? F.heading + Math.PI / 2 : B.then === 'advance' || B.then === 'charge' ? threat : null);
  if (shape === 'cantabrian') {
    stepHorseArchers(F, dt, { c: threat });
    F.members.forEach((m, k) => {
      if (!m || m.dead) return;
      const Gk = circleGoal(F, k, F.loopT, threat);
      goTo(m, Gk.p[0], Gk.p[1], DRILLS.cantabrian.run, dt, 0.5);
      m.drillAnim = bowShot([m.p[0], m.p[2]], m.yaw, threat) ? 'horseBow' : null;
    });
    return;
  }
  for (const g of stepDrill(F, dt)) {
    goTo(g.m, g.p[0], g.p[1], DRILLS[shape].run, dt, 0.15);
    g.m.drillYaw = g.yaw;
    g.m.drillAnim = g.stance;
  }
}

/** Fire a group's cue rules for an event (behaviour.cues): one event per rule, the member it is by (leader/all/random). Returns them; callers push them to the world (preview) or play them (Play). */
export function fireGroupCues(w, M, event) {
  const rules = cuesForEvent(w.group.behaviour, event);
  if (!rules.length || !M.length) return [];
  const out = [];
  for (const cue of rules) {
    const by = cue.who === 'all' ? M.slice() : cue.who === 'random' ? [M[Math.floor(w.rand() * M.length)]] : [M[0]];
    for (const b of by) out.push({ type: 'groupCue', cue, by: b, pos: b.p?.slice(), time: w.time });
  }
  (w.events ??= []).push(...out);
  return out;
}

/** One step of the group's behaviour (dt s): its members moved, turned and posed for the renderers. */
export function stepGroup(w, dt) {
  w.time += dt;
  const G = w.group;
  const B = G.behaviour;
  const M = w.members.filter((m) => !m.dead);
  if (!M.length) return w;
  const fleeing = flee(w, M, dt);
  if (fleeing && !w._cueAlarm) { w._cueAlarm = true; fireGroupCues(w, M, 'alarm'); }
  if (!fleeing && w._cueAlarm) { w._cueAlarm = false; fireGroupCues(w, M, 'calm'); }
  const mode = primaryModeOf(B);
  const speedMult = (t) => layerOf(B, t)?.params?.speedMult ?? 1;
  if (mode === 'flock') flock(w, M, dt);
  else if (!fleeing) {
    const [walk] = paces(M[0]);
    if (mode === 'graze') {
      if (B.follow && M.some((m) => m.as === 'dog')) {
        // (a herd with its dog: the dog keeps to the edge, behind the others)
        graze(w, M.filter((m) => m.as !== 'dog'), dt);
        const C = centre(M.filter((m) => m.as !== 'dog'));
        for (const d of M.filter((m) => m.as === 'dog')) {
          const a = w.time * 0.05 + d.seed * TAU, r = G.formation.spacing * Math.sqrt(M.length) + 3;
          goTo(d, C.x + Math.sin(a) * r, C.z + Math.cos(a) * r, 2, dt, 1);
        }
      } else graze(w, M, dt);
    } else if (mode === 'patrol') patrol(w, M, dt);
    else if (mode === 'follow') {
      if (w.time >= w.goalT) { w.goal = homePoint(w); w.goalT = w.time + B.graze.moveOn * (0.5 + w.rand()); fireGroupCues(w, M, 'moveOn'); }
      follow(w, M, dt, w.goal, walk * speedMult('follow'));
    } else if (mode === 'tactics') follow(w, M, dt, B.threat, walk * 0.8 * speedMult('tactics'));
    else if (mode === 'drill') drill(w, M, dt);
    else if (mode === 'crew') follow(w, M, dt, null, walk * speedMult('crew'));
    else follow(w, M, dt, null, walk * (B.mode === 'hold' ? speedMult('hold') : 1));
  }
  for (const m of M) {
    m.p[0] += m.vel[0] * dt;
    m.p[2] += m.vel[2] * dt;
    m.speed = len2(m.vel[0], m.vel[2]);
    if (m.speed > 0.05) m.yaw = Math.atan2(m.vel[0], m.vel[2]);
    const [walk, run] = paces(m);
    // (in the drill: turned to his slot's face when he stands in it, posed in its stance)
    if (m.drillYaw != null && m.speed < 0.3) m.yaw = m.drillYaw;
    if (m.drillAnim && m.as === 'man') m.anim = m.drillAnim + (m.speed > 0.3 && WALKS[m.drillAnim] ? 'Walk' : '');
    else if (m.as === 'man') m.anim = m.speed < 0.1 ? 'idle' : m.speed > (walk + run) / 2 ? 'run' : 'walk';
    else if (m.as === 'animal') m.anim = m.air ? 'fly' : m.speed < 0.08 ? (m.grazing ? 'graze' : 'stand') : m.speed > (walk + run) / 2 ? 'run' : 'walk';
    else if (m.as === 'dog') m.anim = m.speed < 0.1 ? 'stand' : 'walk';
    else if (m.as === 'ape') m.anim = m.speed < 0.1 ? 'sit' : 'walk';
  }
  return w;
}

/** The nearest two of the members (the tests: separation) and their spread from their centre (cohesion). */
export function flockStats(M) {
  const C = centre(M);
  let nn = Infinity, spread = 0, sum = 0;
  for (const m of M) {
    let d0 = Infinity;
    for (const o of M) if (o !== m) d0 = Math.min(d0, Math.hypot(o.p[0] - m.p[0], o.p[1] - m.p[1], o.p[2] - m.p[2]));
    nn = Math.min(nn, d0);
    sum += d0;
    spread = Math.max(spread, len2(m.p[0] - C.x, m.p[2] - C.z));
  }
  return { nearest: nn, meanNearest: sum / Math.max(1, M.length), spread, centre: C };
}
