import { SUB, ladderAt } from '../../vehicles/water/subLayout.js';
import { registerStations } from '../stations.js';

/**
 * A submarine's crew (src/vehicles/water/subSim.js), cheaply: ~40 men, each at his station below (the
 * helmsman and the planesmen in the control room, the sound man, the torpedomen, the engine room's
 * watch, the off watch in the messes), walking the decks in her frame and climbing her ladders.
 *
 *  - Surfaced (and not clearing the bridge): the watch goes up, the lookouts by the tower and
 *    bridge ladders to the bridge, a deck party out of the forward and after hatches onto the
 *    casing; the hatches open as the first man comes up to them.
 *  - Diving: "clear the bridge": every man topside down the nearest hatch (in a crash dive at a
 *    run: they drop through the hatch), the last one shuts it.
 *  - A reload: the torpedomen of that room at the tube (their number sets the pace: subSim.js).
 *
 * Each man: { id, role, home (her frame), p, yaw, path: [points], speed, where: 'below' | 'up' |
 * 'topside', climbing }. The drawing (render/submarine.js) puts a figure at each (instanced, in
 * her frame), climbing where he is on a ladder.
 *
 *   new SubCrew(sub, { size })   sub.crew = it; step(dt) each step (src/vehicles/water/subWorld.js)
 */
const ROLES = [
  ['helm', 1], ['planes', 2], ['periscope', 1], ['manifold', 2], ['sound', 1], ['radio', 1],
  ['torpedoFore', 5], ['torpedoAft', 2], ['engine', 4], ['motor', 2], ['galley', 1], ['pump', 1],
];
/** Who goes up when she is surfaced: [role at the top, how many, the way up]. */
const WATCH = [
  { spot: [[1.8, SUB.bridge, 0.7], [1.8, SUB.bridge, -0.7], [-3.6, SUB.bridge, 0.55], [-3.6, SUB.bridge, -0.55]], via: ['tower', 'bridge'], from: 'control' },
  { spot: [[22.5, null, 0.4], [25.5, null, -0.3], [12.0, null, 0.5]], via: ['fore'], from: 'fore' },
  { spot: [[-13.5, null, 0.3], [-17.0, null, -0.4]], via: ['aft'], from: 'aft' },
];
const BUNKS = { fore: [[13.5, 0], [15.2, 0.3], [16.8, -0.3], [18.6, 0.2], [14.6, -0.2]], aft: [[-5.2, 0.5], [-6.6, 0.4], [-8.6, 0.6]] };

/**
 * Her crew's home stations (PLAN3 GO, FEAT-190: ai/stations.js), in her frame: each man's place
 * below, as a group's formation slot names it (`station:home.<role>.<k>`; the off watch's bunks
 * `mess.fore.<k>`, `mess.aft.<k>`), for a crew of `size`. [{ id, role, at, face, facing }]
 */
export function subHomeStations(L, size = 40) {
  const out = [];
  const st = L.stations;
  const add = (id, role, at, face) => out.push({ id, role, at: at.slice(), face, facing: [face?.[0] ?? 1, 0, face?.[2] ?? 0], kind: 'home' });
  for (const [role, n] of ROLES) {
    const S = st[role];
    for (let k = 0; k < n; k++) add(`home.${role}.${k}`, role, [S.at[0] - k * 0.7 * Math.sign(S.face[0] || 1) * (S.face[2] ? 0 : 1) + (S.face[2] ? k * 0.8 : 0), S.at[1], S.at[2] + (S.face[0] ? (k % 2 ? 0.5 : 0) : 0)], S.face);
  }
  // the off watch in the messes
  let b = 0;
  const nf = { fore: 0, aft: 0 };
  while (out.length < size) {
    const fore = b % 2 === 0;
    const list = fore ? BUNKS.fore : BUNKS.aft;
    const [x, z] = list[Math.floor(b / 2) % list.length];
    const w = fore ? 'fore' : 'aft';
    add(`mess.${w}.${nf[w]++}`, fore ? 'offFore' : 'offAft', [x + Math.floor(b / 10) * 0.3, SUB.main, z], [0, 0, z >= 0 ? -1 : 1]);
    b++;
  }
  return out;
}
// (a sub's stations: her men's homes, ai/stations.js; her layout's named posts besides)
registerStations(
  (obj) => !!obj?.L?.stations && !!obj.L.ladders && !obj.L.crewStations,
  (obj) => [...subHomeStations(obj.L, obj.crew?.men?.length ?? 40), ...Object.entries(obj.L.stations).map(([id, q]) => ({ id, at: q.at, facing: [q.face[0], 0, q.face[2]], kind: 'post', role: id }))],
);

export class SubCrew {
  constructor(sub, o = {}) {
    this.sub = sub;
    this.men = [];
    let id = 0;
    // each man at his home station (her frame: ai/stations.js `station:home.<role>.<k>`)
    for (const H of subHomeStations(sub.L, o.size ?? 40)) this.men.push({ id: id++, role: H.role, station: H.id, home: H.at.slice(), p: H.at.slice(), yaw: Math.atan2(-(H.face?.[2] ?? 0), H.face?.[0] ?? 1), path: null, where: 'below', climbing: false, up: null });
    // who stands the watch topside (the off watch's men, the lookouts from the control room)
    const off = this.men.filter((m) => m.role.startsWith('off'));
    let k = 0;
    for (const W of WATCH) {
      for (const spot of W.spot) {
        const m = W.from === 'control' ? this.men.find((q) => q.role === 'periscope' && !q.up) ?? off[k++] : off[k++];
        if (!m) continue;
        m.up = { spot: [spot[0], spot[1] ?? SUB.deck, spot[2]], via: W.via };
      }
    }
    this.topside = 0;
    this.want = false;
  }

  /** How many men at a station (the reload's pace). */
  at(role) {
    return this.men.filter((m) => m.role === role && m.where === 'below' && !m.path && !m.down).length;
  }

  step(dt) {
    const S = this.sub;
    const want = S.state === 'surfaced' && !S.clearing && !S.seq && !S.damage.sunk && S.watchUp !== false;
    const hurry = S.clearing === 'crash' ? 2.4 : 1;
    if (want !== this.want) {
      this.want = want;
      for (const m of this.men) {
        if (!m.up) continue;
        if (want && m.where === 'below') this.send(m, 'up');
        else if (!want && m.where !== 'below') this.send(m, 'down');
      }
    }
    // (the hatch a man is coming up to or going down through: open; shut after the last is through, unless the watch is up)
    const need = { bridge: false, fore: false, aft: false };
    let top = 0;
    for (const m of this.men) {
      if (m.path) this.walk(m, dt * hurry);
      if (m.where !== 'below' || m.path) {
        if (m.where !== 'below') top++;
        if (m.via) for (const v of m.via) need[v === 'tower' || v === 'bridge' ? 'bridge' : v] = true;
      }
    }
    this.topside = top;
    S.crewTopside = top > 0;
    for (const k of Object.keys(need)) S.hatchWant[k] = (need[k] || (k === 'bridge' && want)) && !S.clearing;
    // (clearing: the men below do not wait for the hatch to shut; the last one down shuts it)
    if (S.clearing && top === 0) for (const k of Object.keys(S.hatchWant)) S.hatchWant[k] = false;
  }

  /** Up to his spot topside, or down to his station. */
  send(m, way) {
    const L = this.sub.L;
    const lad = (id) => L.ladders.find((l) => l.id === id);
    const path = [];
    const up = m.up;
    if (way === 'up') {
      path.push([m.home[0], SUB.main, 0]);
      for (const id of up.via) {
        const Ld = lad(id);
        path.push([Ld.foot[0], Ld.foot[1], Ld.foot[2], 'foot', id]);
        path.push([Ld.top[0], Ld.top[1], Ld.top[2], 'top', id]);
      }
      path.push(up.spot);
      m.where = 'up';
    } else {
      for (const id of [...up.via].reverse()) {
        const Ld = lad(id);
        path.push([Ld.top[0], Ld.top[1], Ld.top[2], 'top', id]);
        path.push([Ld.foot[0], Ld.foot[1], Ld.foot[2], 'foot', id]);
      }
      path.push([m.home[0], SUB.main, 0]);
      path.push(m.home.slice());
      m.where = 'down';
    }
    m.via = up.via;
    m.path = path;
    m.leg = 0;
  }

  walk(m, dt) {
    const P = m.path;
    const to = P[m.leg];
    const from = m.p;
    const dx = to[0] - from[0], dy = to[1] - from[1], dz = to[2] - from[2];
    // (between a ladder's foot and its top: on its steps, slower)
    const prev = P[m.leg - 1];
    const onLadder = !!(prev?.[4] && prev[4] === to[4] && prev[3] !== to[3]);
    m.ladder = onLadder ? to[4] : null;
    m.climbing = onLadder;
    const v = onLadder ? 0.7 : 1.4;
    const d = Math.hypot(dx, onLadder ? dy : 0, dz) || Math.abs(dy);
    if (d < v * dt + 1e-3) {
      m.p = [to[0], to[1], to[2]];
      m.leg++;
      if (m.leg >= P.length) {
        m.path = null;
        m.climbing = false;
        if (m.where === 'up') m.where = 'topside';
        else if (m.where === 'down') m.where = 'below';
        m.via = m.where === 'topside' ? m.via : null;
      }
      return;
    }
    const k = (v * dt) / d;
    m.p[0] += dx * k;
    m.p[2] += dz * k;
    m.p[1] = onLadder ? from[1] + dy * k : to[1];
    if (Math.abs(dx) + Math.abs(dz) > 1e-3) m.yaw = Math.atan2(-dz, dx);
  }
}

export { ladderAt };
