/**
 * In through the windows off the roof (pure logic, no three.js; a drill of ai/ropeTeam.js).
 *
 * A team on a roof with its objective inside the building under it (the squad's goal, the threat,
 * what it investigates: below the roof and under a ceiling) and windows in the wall below the
 * roof's edge goes down the outside and in through them:
 *
 *  - The choice (considerWindow, the leader's look, each TEAM.every s; the squad has drilled it:
 *    ai/squadSkills.js windowEntry, and the men have learnt it: ai/skills.js): the windows of that
 *    wall on the objective's floor (entryWindows: sim/windows.js w.windows; wide and high enough
 *    for a man, not laminated glass, a floor inside), the nearest to the objective first, one for
 *    each man with a rope coil (at least two men with ropes, or all of a smaller team).
 *  - The ropes (ai/ropeTeam.js rig): the leader signals it ("window entry, on my mark"); each man
 *    with a rope goes to the edge over his window, anchors and throws his rope, and kneels by it;
 *    a man without one waits behind the nearest.
 *  - Down the facade (ai/rope.js, a rope with `window`): together over the edge, a controlled
 *    rappel down the wall to the windows, where each hangs braced beside his pane.
 *  - The glass, one of two ways (how: the squad model's Window entry; auto: by breaker when every
 *    man at a window carries one, m.breakers):
 *      'breaker'  each sets a high-frequency glass breaker on his pane (a small device, drawn:
 *                 w.glassBreakers); when all are set the leader calls "Go!", the devices fire and
 *                 every pane of those windows shatters at once (sim/windows.js breakPane: the
 *                 shards fall inside and out, the sound: sim/impact.js); they go in through the
 *                 openings;
 *      'swing'    by force: on "Go!" each pushes off hard, swings out from the wall and comes back
 *                 in through the pane feet first: the glass breaks where his boots meet it, struck
 *                 from outside (the shards fly into the room).
 *  - In, and the room: each lands in a crouch inside, moves to his side of the window (the points
 *    of domination: left and right along the wall, clear of the opening for the next man), weapon
 *    up into the room, and engages what the team has identified there; the men without a rope
 *    follow down the nearest one and in through its opening. With every man in and nothing left
 *    standing in sight for ENTRY.clear s the leader calls "Room clear" and the squad has them
 *    again, on that floor.
 *
 * The events (w.events): windowEntryCall, glassBreaker (set), windowGo, windowEntry (a man in:
 * ai/rope.js), roomClear. sq.winLog: what was decided and when.
 *
 *   considerWindow(sq, ms)            the leader's look: true if they go in by the windows
 *   stepWindowEntry(sq, ms, dt)       the drill, phase by phase
 *   stepWindowTask(sq, m, T, dt)      a man inside (m.ropeTask.kind 'window')
 *   entryWindows(S, ed, n, y0, O)     the windows of the wall below edge ed (out n) a man can go in by
 */
import { squadKnows } from './squadSkills.js';
import { knows } from './skills.js';
import { startRope, groundBelow, outward, RAPPEL, ROPE_T } from './rope.js';
import { edgeAhead, coils, toSpot, kneelCover, letGo, TEAM } from './ropeTeam.js';
import { breakPane, initWindows } from '../sim/windows.js';

/**
 * The least opening for a man (m), how far along the wall a window may be from the objective (m),
 * the feet over the sill as he hangs (m), how far inside he lands (m from the wall's inner face),
 * the longest wait for the ropes, for the men to reach their windows, for the breakers (s), the
 * pause before "Go!" (s), the room held clear before the call (s), the longest the whole drill
 * may take (s), the points of domination (m along the wall from the window, m in from it).
 */
export const ENTRY = { minW: 0.7, minH: 1.0, reach: 25, overSill: 0.12, in: 1.1, rigMax: 22, hangMax: 30, placeMax: 8, go: 0.6, clear: 3, max: 150, side: 1.7, deep: 1.2, room: 12 };
const hyp = Math.hypot;
const d2 = (a, b) => hyp(a[0] - b[0], a[2] - b[2]);
const simOf = (sq) => sq.host.ropeSim ?? null;
const solidOf = (S) => S?.solid ?? (S?.ai?.solidAt ? (x, y, z) => S.ai.solidAt(x, y, z) : null);

/**
 * The windows of the wall below a roof's edge (a point E on it, the way out n, the roof at y0) that
 * a man can go in by, for an objective O inside: each { wi, W, y (his feet as he hangs), sill,
 * inside ([x, y, z]: where he lands), top (the point of the edge over it), glass, depth }, the
 * nearest to O first. A window counts when it faces out of that wall, lies below the edge, is big
 * enough, is not laminated (it would hold), and has a floor inside on O's storey.
 */
export function entryWindows(S, E, n, y0, O) {
  const w = S.world, solid = solidOf(S);
  if (!w?.windows?.length || !solid) return [];
  if (w.mat) initWindows(w);
  const out = [];
  w.windows.forEach((W, wi) => {
    const P = W.params ?? {};
    if (!W.out || !W.origin || P.glass === 'laminated') return;
    if ((P.width ?? 0) < ENTRY.minW || (P.height ?? 0) < ENTRY.minH || P.shape === 'rose') return;
    // facing out of this wall, in its plane below the edge
    if (W.out[0] * n[0] + W.out[2] * n[1] < 0.85) return;
    const off = (W.origin[0] - E[0]) * n[0] + (W.origin[2] - E[2]) * n[1];
    if (Math.abs(off) > 1.2) return;
    const sill = W.origin[1], top = sill + P.height;
    if (top > y0 - 0.4 || y0 - sill < RAPPEL.minDepth || y0 - sill > RAPPEL.maxDepth) return;
    // the floor inside: a step in past the wall
    const half = Math.max(0.15, (P.wall ?? 0.3) / 2);
    const ix = W.origin[0] - n[0] * (half + ENTRY.in), iz = W.origin[2] - n[1] * (half + ENTRY.in);
    if (solid(ix, sill + 0.6, iz) || solid(ix, sill + 1.4, iz)) return; // (no room inside)
    const fy = groundBelow(S, ix, sill + 0.5, iz, -Infinity);
    if (!(fy > -Infinity) || sill - fy > 1.6 || sill - fy < -0.1) return; // (a sill a man lands off: not a clerestory)
    if (O && Math.abs(fy - O[1]) > 1.6) return; // (the objective's storey)
    if (O && d2(O, [ix, 0, iz]) > ENTRY.reach) return;
    // the edge over it (where his rope goes): out from the roof over the window's middle
    const ed = edgeAhead(S, [W.origin[0] - n[0] * (1.3 + Math.max(0, off)), y0, W.origin[2] - n[1] * (1.3 + Math.max(0, off))], n, 3);
    if (!ed || Math.abs(ed.E[1] - y0) > 0.3) return;
    out.push({ wi, W, sill, y: sill + ENTRY.overSill, inside: [ix, fy, iz], floor: fy, ed, glass: -off, depth: half * 2 + ENTRY.in - 0.15, dist: O ? d2(O, [ix, 0, iz]) : 0 });
  });
  return out.sort((a, b) => a.dist - b.dist);
}

/** Is the objective indoors (something solid over it within a storey or two)? */
function roofed(solid, O) {
  for (let h = 2; h <= 6; h += 0.25) if (solid(O[0], O[1] + h, O[2])) return true;
  return false;
}

/** The leader's look: objective inside below, windows under the edge towards it, ropes enough; then the signal. True: they go by the windows. */
export function considerWindow(sq, ms) {
  if (sq.winEntry || sq.host.windowEntry === false || !squadKnows(sq, 'windowEntry')) return false;
  if (sq.breach || sq.clearing || sq.retreating || sq.pursuit || sq.split) return false;
  const O = sq.goal ?? sq.threat ?? sq.inv?.p;
  if (!O) return false;
  const al = ms.filter((m) => !m.dead);
  if (al.length < 2 || al.some((m) => m.rope || m.guardCtl || m.aboard != null || m.down || m.rescueRole || m.crawling || m.ropeTask || m.trav || m.teamRope === false || m.windowEntry === 'off')) return false;
  if (al.some((m) => !knows(m, 'windowEntry'))) return false;
  const ys = al.map((m) => m.p[1]).sort((a, b) => a - b), y0 = ys[ys.length >> 1];
  if (al.some((m) => Math.abs(m.p[1] - y0) > 1) || !(O[1] < y0 - RAPPEL.minDepth)) return false;
  if (sq.winDoneY != null && Math.abs(sq.winDoneY - y0) < 1) return false;
  const S = simOf(sq), solid = solidOf(S);
  if (!solid || !S.world?.windows?.length || !roofed(solid, O)) return false;
  const ropers = al.filter((m) => coils(sq, m) > 0);
  if (ropers.length < Math.min(TEAM.minCoils, al.length)) return false;
  // the roof's edges round the team: each way out to where the roof ends, the wall below it looked at for windows
  const c = [al.reduce((a, m) => a + m.p[0], 0) / al.length, y0, al.reduce((a, m) => a + m.p[2], 0) / al.length];
  let best = null;
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2, dir = [Math.sin(a), Math.cos(a)];
    let E = null;
    for (let s = 0.25; s <= ENTRY.reach; s += 0.25) {
      const q = [c[0] + dir[0] * s, y0, c[2] + dir[1] * s];
      if (!solid(q[0], y0 - 0.05, q[2])) {
        E = [q[0] - dir[0] * 0.25, y0, q[2] - dir[1] * 0.25];
        break;
      }
    }
    if (!E) continue;
    const n = outward(S, { top: E, bottom: E });
    if (best?.some((b) => b.n[0] * n[0] + b.n[1] * n[1] > 0.95 && Math.abs((b.E[0] - E[0]) * n[0] + (b.E[2] - E[2]) * n[1]) < 1)) continue;
    const wins = entryWindows(S, E, n, y0, O);
    if (wins.length) (best ??= []).push({ E, n, wins });
  }
  if (!best) return false;
  // the wall with the window nearest the objective
  best.sort((a, b) => a.wins[0].dist - b.wins[0].dist);
  const { n, wins } = best[0];
  // (windows apart enough for two men on their ropes side by side)
  const picks = [];
  for (const W of wins) {
    if (picks.length >= ropers.length) break;
    if (picks.every((p) => d2(p.ed.E, W.ed.E) >= 1.2)) picks.push(W);
  }
  if (picks.length < Math.min(TEAM.minCoils, al.length, ropers.length) && picks.length < 1) return false;
  const cmd = al.find((m) => m.squad === 'CMD') ?? al[0];
  // how: by breaker when each man going down first carries one (and it is not ruled out), else the swing
  const first = ropers.slice(0, picks.length);
  const want = cmd.windowEntry ?? sq.host.windowEntryHow ?? 'auto';
  const how = want === 'swing' ? 'swing' : first.every((m) => (m.breakers ?? 0) > 0) ? 'breaker' : want === 'breaker' && sq.host.autoBreakers ? 'breaker' : 'swing';
  const WE = (sq.winEntry = { phase: 'signal', t: 0, y0, n, cmd, men: al, picks, ropers: first, how, O: O.slice(), devices: [], inside: [], log: [] });
  for (const m of al) {
    m.path = null;
    m.then = null;
    m.ropeSaved = null;
    m.ropeTask = { kind: 'window', phase: 'hold', t: 0 };
  }
  sq.setAnim(cmd, 'signalMove');
  cmd.signal = { text: 'WINDOW ENTRY · ON MY MARK', until: sq.time + 2.5 };
  const text = `${sq.unit}, window entry, ${how === 'breaker' ? 'breakers' : 'swing in'}, on my mark`;
  if (sq.time >= (sq.silentUntil ?? 0)) sq.host.radio?.(cmd, text, 'order');
  S.world.events?.push({ type: 'windowEntryCall', pos: cmd.p.slice(), time: S.world.time, name: text, how, windows: picks.length });
  sq.status = `Objective inside, below: in through the windows (${how === 'breaker' ? 'glass breakers' : 'swinging in'}).`;
  note(sq, WE, `decide:${how}:${picks.length} windows`);
  return true;
}
function note(sq, WE, what) {
  WE.log.push({ t: sq.time, what });
  (sq.winLog ??= []).push({ t: sq.time, what });
  if (sq.winLog.length > 40) sq.winLog.shift();
  sq.log?.push(`window:${what}`);
}

/** Every pane of a window broken: struck from outside (side +1), with what hit it. true if its glass is gone. */
function shatter(S, pick, speed) {
  const w = S.world;
  const W = w.windows?.[pick.wi];
  if (!W?.panes) return true; // (no glass to break in this world: an open hole)
  let open = true;
  W.panes.forEach((P, k) => {
    if (!P.broken) breakPane(S, pick.wi, k, { side: 1, speed });
    if (!P.broken) open = false;
  });
  pick.broken = open;
  return open;
}

/** The drill, phase by phase: the signal, the ropes over the windows, down to them, the glass, in, the room. */
export function stepWindowEntry(sq, ms, dt) {
  const WE = sq.winEntry;
  if (!WE) return;
  WE.t += dt;
  WE.T = (WE.T ?? 0) + dt;
  const S = simOf(sq), w = S.world;
  const al = WE.men.filter((m) => !m.dead);
  if (!al.length || WE.T > ENTRY.max) return end(sq, al, 'given up');
  const cmd = WE.cmd.dead ? al[0] : WE.cmd;
  const onRope = (m) => m.rope?.rope?.window && m.winEntry === WE;
  if (WE.phase === 'signal') {
    if (WE.t < TEAM.signal) return;
    WE.phase = 'edge';
    WE.t = 0;
    const free = WE.picks.slice();
    for (const m of WE.ropers.filter((o) => !o.dead)) {
      free.sort((a, b) => d2(a.ed.E, m.p) - d2(b.ed.E, m.p));
      const pick = free.shift();
      if (!pick) break;
      pick.man = m;
      m.winPick = pick;
      m.ropeTask = { kind: 'rig', ed: pick.ed, spot: [pick.ed.E[0] - WE.n[0] * TEAM.back, WE.y0, pick.ed.E[2] - WE.n[1] * TEAM.back], phase: 'walk', then: 'stack', quick: false, team: true, window: pick, t: 0 };
    }
    // the others: behind the nearest rope, to follow down it
    for (const m of al)
      if (m.ropeTask?.kind === 'window' && m.ropeTask.phase === 'hold') {
        const pick = WE.picks.filter((p) => p.man && !p.man.dead).sort((a, b) => d2(a.ed.E, m.p) - d2(b.ed.E, m.p))[0];
        if (!pick) {
          m.ropeTask = null;
          continue;
        }
        const k = (pick.followers = (pick.followers ?? 0) + 1);
        m.winPick = pick;
        m.ropeTask = { kind: 'window', phase: 'follow', pick, spot: [pick.ed.E[0] - WE.n[0] * (TEAM.back + 0.9 * k + 0.6), WE.y0, pick.ed.E[2] - WE.n[1] * (TEAM.back + 0.9 * k + 0.6)], t: 0 };
      }
    sq.status = 'Window entry: each man with a rope to the edge over his window, anchoring it and throwing it down.';
    return;
  }
  if (WE.phase === 'edge') {
    const rigging = al.some((m) => m.ropeTask?.kind === 'rig');
    if (rigging && WE.t < ENTRY.rigMax) return;
    const stack = al.filter((m) => m.ropeTask?.kind === 'stack');
    if (!stack.length) return end(sq, al, 'no rope down');
    // over the edge together, down to the windows
    for (const m of stack) {
      const r = m.ropeTask.rope;
      m.winEntry = WE;
      if (startRope(S, m, r)) {
        m.ropeTask = null;
        m.ropeSaved = null;
        m.winRope = r;
      } else m.winEntry = null;
    }
    if (al.some((m) => m.ropeTask?.kind === 'stack')) return; // (a rope not free yet: next step)
    WE.phase = 'descend';
    WE.t = 0;
    cmd.signal = { text: 'OVER THE EDGE', until: sq.time + 1.5 };
    sq.status = 'Window entry: over the edge, down the wall to the windows.';
    note(sq, WE, 'over the edge');
    return;
  }
  const first = al.filter((m) => m.winPick?.man === m);
  // (at his window: hanging by it, or setting his breaker on it)
  const hanging = first.filter((m) => onRope(m) && (m.rope.phase === 'hang' || m.rope.phase === 'place'));
  const coming = first.filter((m) => onRope(m) && m.rope.phase === 'down' || (onRope(m) && (m.rope.phase === 'hook' || m.rope.phase === 'over')));
  if (WE.phase === 'descend') {
    if (coming.length && WE.t < ENTRY.hangMax) return;
    if (!hanging.length) return end(sq, al, 'nobody reached a window');
    WE.t = 0;
    if (WE.how === 'breaker') {
      WE.phase = 'place';
      for (const m of hanging) m.rope.act = 'place';
      sq.status = 'Window entry: at the windows; a glass breaker on each pane.';
    } else {
      WE.phase = 'ready';
      WE.goAt = sq.time + ENTRY.go;
      sq.status = 'Window entry: at the windows, braced on the wall.';
    }
    return;
  }
  if (WE.phase === 'place') {
    // each device on its pane as his hand comes away
    for (const m of hanging) {
      if (m.rope.placed && !m.winPick.device) {
        const P = m.winPick, W = P.W;
        if (Number.isFinite(m.breakers)) m.breakers = Math.max(0, m.breakers - 1);
        P.device = { p: [W.origin[0] + W.out[0] * 0.02 + (W.across?.[0] ?? 0) * 0.18, P.sill + Math.min(1.25, (W.params?.height ?? 1.4) * 0.6), W.origin[2] + W.out[2] * 0.02 + (W.across?.[2] ?? 0) * 0.18], out: [W.out[0], 0, W.out[2]], t0: w.time ?? 0, fired: null, wi: P.wi };
        (w.glassBreakers ??= []).push(P.device);
        WE.devices.push(P.device);
        w.events?.push({ type: 'glassBreaker', pos: P.device.p.slice(), time: w.time, name: `${sq.name(m)} sets a glass breaker` });
      }
    }
    if (hanging.some((m) => !m.rope.placed || m.rope.phase === 'place') && WE.t < ENTRY.placeMax) return;
    WE.phase = 'ready';
    WE.t = 0;
    WE.goAt = sq.time + ENTRY.go;
    cmd.signal = { text: 'SET', until: sq.time + 1 };
    return;
  }
  if (WE.phase === 'ready') {
    if (sq.time < WE.goAt) return;
    // "Go!"
    WE.phase = 'go';
    WE.t = 0;
    WE.goT = w.time ?? sq.time;
    cmd.signal = { text: 'GO GO GO', until: sq.time + 1.5 };
    sq.host.shout?.(cmd, 'Go!');
    w.events?.push({ type: 'windowGo', pos: cmd.p.slice(), time: w.time, name: 'Go!', how: WE.how });
    note(sq, WE, `go:${WE.how}`);
    for (const m of hanging) {
      const P = m.winPick;
      if (WE.how === 'breaker' && P.device) {
        // the device fires: the pane resonates and shatters, all of it at once
        P.device.fired = w.time ?? 0;
        shatter(S, P, 3);
        m.rope.act = 'enter';
      } else {
        // by force: his boots through it (ai/rope.js calls back where they meet the glass)
        m.rope.onPane = () => shatter(S, P, 6.5);
        m.rope.act = P.broken ? 'enter' : 'swing';
      }
    }
    sq.status = WE.how === 'breaker' ? 'Window entry: "Go!": the breakers fire, the panes shatter, in through the openings.' : 'Window entry: "Go!": out from the wall and in through the glass, feet first.';
    return;
  }
  // 'go' / 'in': men coming in, the followers down after them, the room
  for (const m of al) {
    // a man through: his place in the room
    if (m.winEntry === WE && !m.rope && m.cameIn && !m.ropeTask) {
      const P = m.winPick, k = WE.inside.length;
      WE.inside.push(m);
      P.entered = (P.entered ?? 0) + 1;
      const side = P.entered % 2 ? 1 : -1, rank = Math.ceil(P.entered / 2);
      const t = [-WE.n[1], WE.n[0]];
      const spot = roomSpot(S, WE, P, side, rank);
      m.ropeTask = { kind: 'window', phase: 'room', spot, face: Math.atan2(-WE.n[0] - t[0] * side * 0.5, -WE.n[1] - t[1] * side * 0.5), t: 0, fireT: 0.2, k };
      m.winEntry = null;
      m.winRope = null;
      note(sq, WE, `in:${m.squad}`);
    }
    // a man who came off his rope otherwise (hit, fell): out of the drill
    if (m.winEntry === WE && !m.rope && !m.cameIn && !m.ropeTask) {
      m.winEntry = null;
      WE.lost = (WE.lost ?? 0) + 1;
    }
    // hanging with the glass still in (thrown back by a pane that held, or late down): again
    if (onRope(m) && m.rope.phase === 'hang' && !m.rope.act) {
      const P = m.winPick;
      if (P.broken) m.rope.act = 'enter';
      else if ((m.rope.bounced ?? 0) < 3) (m.rope.onPane = () => shatter(S, P, 6.5)), (m.rope.act = 'swing');
    }
    // a follower: down the rope once the man before him is in, and in through the opening
    const T = m.ropeTask;
    if (T?.kind === 'window' && T.phase === 'follow' && T.pick.entered && T.atSpot) {
      const r = T.pick.rope;
      if (r) {
        m.winEntry = WE;
        if (startRope(S, m, r)) m.ropeTask = null;
        else m.winEntry = null;
      }
    }
  }
  if (WE.phase === 'go') {
    WE.phase = 'in';
    WE.t = 0;
  }
  // everyone in (or lost), nothing standing in the room: clear
  const pending = al.some((m) => m.winEntry === WE || m.ropeTask?.kind === 'rig' || m.ropeTask?.kind === 'stack' || (m.ropeTask?.kind === 'window' && m.ropeTask.phase === 'follow'));
  if (pending) {
    WE.clearT = null;
    return;
  }
  const inMen = WE.inside.filter((m) => !m.dead);
  if (!inMen.length) return end(sq, al, 'nobody got in');
  const c = inMen[0].p;
  const foe = (sq.seen ?? []).some((h) => !h.dead && d2(h.p, c) < ENTRY.room && Math.abs(h.p[1] - c[1]) < 2);
  if (foe || inMen.some((m) => m.ropeTask?.kind === 'window' && !m.ropeTask.set)) {
    WE.clearT = null;
    return;
  }
  WE.clearT ??= sq.time + ENTRY.clear;
  if (sq.time < WE.clearT) return;
  const lead = inMen.find((m) => m === cmd) ?? inMen[0];
  lead.signal = { text: 'ROOM CLEAR', until: sq.time + 2 };
  sq.host.shout?.(lead, 'Clear!');
  if (sq.say) sq.say(lead, `${sq.unit}, we are in, room clear`, 'intel');
  w.events?.push({ type: 'roomClear', pos: lead.p.slice(), time: w.time, name: sq.unit });
  end(sq, al, 'clear');
}

/**
 * His point of domination in the room: to his side of the window along the wall (the second man
 * of a side further along and deeper in), where there is floor and room to stand and a clear
 * line from where he landed; else nearer, else straight in from the window.
 */
function roomSpot(S, WE, P, side, rank) {
  const solid = solidOf(S), n = WE.n, t = [-n[1], n[0]];
  const I = P.inside;
  const ok = (q) => {
    const L = d2(q, I), steps = Math.max(1, Math.ceil(L / 0.3));
    for (let k = 1; k <= steps; k++) {
      const x = I[0] + ((q[0] - I[0]) * k) / steps, z = I[2] + ((q[2] - I[2]) * k) / steps;
      if (solid(x, I[1] + 0.5, z) || solid(x, I[1] + 1.3, z) || !solid(x, I[1] - 0.15, z)) return false;
    }
    return !WE.inside.some((o) => o.ropeTask?.spot && d2(o.ropeTask.spot, q) < 0.8);
  };
  const tries = [];
  for (const a of [ENTRY.side * rank, ENTRY.side * (rank - 0.5), ENTRY.side * 0.6]) for (const b of [ENTRY.deep * (rank - 1) + 0.2, ENTRY.deep * rank, ENTRY.deep * (rank + 1)]) tries.push([side * a, b]);
  for (const b of [1.2, 2.2, 3.2]) tries.push([side * 0.5 * rank, b * rank]);
  for (const [a, b] of tries) {
    const q = [I[0] + t[0] * a - n[0] * b, I[1], I[2] + t[1] * a - n[1] * b];
    if (ok(q)) return q;
  }
  return [I[0] - n[0] * 0.6, I[1], I[2] - n[1] * 0.6];
}

/** A man of the drill not on a rope: holding for the signal, waiting to follow down a rope, or inside taking his corner of the room. */
export function stepWindowTask(sq, m, T, dt) {
  const WE = sq.winEntry;
  if (!WE) return letGo(sq, m);
  if (T.phase === 'hold') {
    m.moving = false;
    sq.setAnim(m, 'kneelAim');
    return;
  }
  if (T.phase === 'follow') {
    // on a knee behind the rope, covering the roof; down it when the man before him is in
    const pick = T.pick;
    if (!pick.rope && pick.man?.ropeTask?.rope) pick.rope = pick.man.ropeTask.rope;
    if (!pick.rope && pick.man?.rope?.rope) pick.rope = pick.man.rope.rope;
    if (!toSpot(sq, m, T, dt, false)) return;
    T.atSpot = true;
    return kneelCover(sq, m, T, [pick.ed.E[0] - WE.n[0] * 8, WE.y0 + 1, pick.ed.E[2] - WE.n[1] * 8], dt);
  }
  // 'room': to his point of domination, then weapon up into the room
  if (!T.set) {
    if (!toSpot(sq, m, T, dt, false) && T.t < 4) return;
    T.set = true;
  }
  const look = [m.p[0] + Math.sin(T.face) * 6, m.p[1] + 0.9, m.p[2] + Math.cos(T.face) * 6];
  kneelCover(sq, m, T, look, dt);
  if (m.anim === 'kneelAim') sq.setAnim(m, 'crouchAim');
}

function end(sq, al, why) {
  const WE = sq.winEntry;
  sq.winEntry = null;
  sq.winDoneY = WE?.y0;
  sq.ropeDoneY = WE?.y0; // (nor a team rope-down from the same roof straight after)
  if (WE) note(sq, WE, `end:${why}`);
  for (const m of al) {
    if (m.winEntry === WE && !m.rope) m.winEntry = null;
    if (m.ropeTask && (m.ropeTask.kind === 'window' || m.ropeTask.kind === 'stack')) letGo(sq, m);
    m.cameIn = null;
  }
  sq.winLast = { why, t: sq.time, inside: WE?.inside.length ?? 0, how: WE?.how };
  // a new level: the grid again, the next bound from in here
  sq.assigned = false;
  sq.navAge = Infinity;
}
void ROPE_T;

/**
 * The state of a window's glass for whoever looks at it (the senses: a later agent's mirrors,
 * reflections and glass): 'whole' | 'crazed' (laminated, cracked: it holds, and is no mirror any
 * more) | 'part' (some panes gone) | 'open' (all gone: a hole, no reflection, no glass in the way).
 */
export function paneState(W) {
  const P = W?.panes ?? [];
  if (!P.length) return 'whole';
  const gone = P.filter((q) => q.broken).length;
  if (gone === P.length) return 'open';
  if (gone) return 'part';
  return P.some((q) => q.crazed) ? 'crazed' : 'whole';
}
