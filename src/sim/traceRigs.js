import { readPublicJson } from '../files/publicFiles.js';
import { rigOf } from '../rig/rigFiles.js';
import { GC, newContactImage, shareLoads } from './contactImage.js';
import { stampContacts, SOLES, treadId } from './groundMarks.js';
import { groundTop, surfaceAt } from './groundContact.js';
import { propGround } from './groundProps.js';

/**
 * Scenes of things moving together over the ground (FEAT-246): a horse pulling a cart, a man playing
 * with a football, a man pushing a crate, a man riding a horse. Every part of every one of them that is
 * on the ground (the horse's hooves, the cart's wheels, the man's soles, the ball, the crate's base) is
 * one part of one contact image each step (sim/contactImage.js), their weights shared by what links
 * them (shareLoads: the cart's tongue on the horse and its rolling resistance pulled through the
 * hooves, the crate's friction pushed through the man's boots, the rider on the horse), and the image
 * applied to the surface by its rules (sim/groundMarks.js applyContactImage). No kind is coded here:
 * a body is a rig (its mass, gait and ground contacts from its rig file's `ground` block), a thing of the
 * world (prop: 'ground-props#cart': its mass, cargo and parts on the ground from its rig file, as
 * sim/groundProps.js has them in the world, FEAT-258) or a library object (its mass its entry's kg) with
 * its parts on the ground, as public/library/ground/traces.json has them.
 *
 *   const scn = await loadTraceScene('horseCart', { x: 5, y: 0.2, z: 6, yaw: Math.PI / 2 });
 *   stepTraceScene(w, scn, dt)          each step: moved, its parts placed, loads shared, the image applied
 *   rigGround('human#human')            a rig's ground block (mass, band, gait, contacts)
 *
 * The motion is kinematic (the leader walks on at its speed, or after the ball; the others follow):
 * this is what the traces of things moving together look like, not how they move.
 */

export const TRACES_FILE = 'library/ground/traces.json';
export const TRACES_KIND = 'fireSim.groundTraces';
export function readTraces(d) {
  if (!d || d.kind !== TRACES_KIND || !d.examples || typeof d.examples !== 'object') throw new Error(`${TRACES_FILE}: not a ground traces file`);
  return d;
}
export const TRACES = readTraces(await readPublicJson(TRACES_FILE));

const G = 9.81;
const rot = (yaw, across, along) => [Math.cos(yaw) * across + Math.sin(yaw) * along, -Math.sin(yaw) * across + Math.cos(yaw) * along];

/** A rig's ground block ('file#rig'): { mass (its ragdoll's, else the block's), band, gait, contacts }. */
export function rigGround(ref) {
  const [file, id] = String(ref).split('#');
  const R = rigOf(file, id || null);
  if (!R?.ground) throw new Error(`Rig ${ref} has no ground block`);
  return { ...R.ground, mass: R.ground.mass ?? R.ragdoll?.mass ?? 80 };
}

/** A library object's mass (kg: its entry's), or null. */
async function entryKg(id) {
  try {
    return (await readPublicJson(`library/objects/${id}/entry.json`))?.kg ?? null;
  } catch {
    return null;
  }
}

/** A ground contact of a rig as a part: its shape (a patch an ellipse, a disc), its print's sole. */
function rigPart(id, k) {
  const sole = SOLES[k.print] ?? null;
  const size = k.size ?? [0.1];
  const c = k.shape === 'disc' || k.shape === 'sphere' ? { shape: 'disc', r: size[0] } : { shape: 'ellipse', W: size[0], L: size[1] ?? size[0] };
  return { id, limb: k.limb ?? id, across: k.across ?? 0, along: k.along ?? 0, ...c, sole, tread: sole ? treadId(sole.tread) : 0, touch: false, anchor: null, phase: 0 };
}

/**
 * A scene from its definition (traces.json's examples.<name>, or one of its own), placed at at: { x, y,
 * z, yaw } (its leader there, facing yaw), masses: { id: kg } (a library object's, when not in the file).
 */
export function traceScene(def, at = {}, masses = {}) {
  const yaw = at.yaw ?? 0;
  const bodies = def.bodies.map((b) => {
    const B = { id: b.id, def: b, p: [at.x ?? 0, at.y ?? 0, at.z ?? 0], yaw, speed: b.speed ?? 0, walked: 0, v: [0, 0], parts: [] };
    if (b.rig) {
      const R = rigGround(b.rig);
      B.mass = b.mass ?? R.mass;
      B.gait = R.gait;
      B.parts = Object.entries(R.contacts ?? {}).map(([id, k]) => rigPart(id, k));
    } else if (b.prop) {
      // (a cart, a ball, a crate: its rig file's, as the world's are: sim/groundProps.js)
      const P = propGround(b.prop);
      B.mass = (b.mass ?? P.mass) + (b.cargo ?? (b.ball ? 0 : P.cargo));
      B.parts = P.parts.map(({ roller, ...q }) => ({ ...q, ...(roller ? { rolling: true } : {}), touch: true }));
    } else {
      B.mass = (b.mass ?? masses[b.id] ?? 50) + (b.cargo ?? 0);
      B.parts = (b.parts ?? []).map((q) => ({ ...q, across: q.across ?? 0, along: q.along ?? 0, touch: true }));
    }
    return B;
  });
  const by = Object.fromEntries(bodies.map((b) => [b.id, b]));
  // (the followers placed where they start: behind, ahead, on, or the ball ahead of the man)
  for (const B of bodies) {
    const d = B.def;
    const L = by[d.follow ?? d.lead ?? d.on];
    if (d.follow && L) {
      const [dx, dz] = rot(yaw, 0, -(d.hitch ?? 1) - (d.behind ?? 2));
      B.p = [L.p[0] + dx, L.p[1], L.p[2] + dz];
    } else if (d.lead && L) {
      const [dx, dz] = rot(yaw, 0, d.ahead ?? 0.8);
      B.p = [L.p[0] + dx, L.p[1], L.p[2] + dz];
    } else if (d.ball) {
      const [dx, dz] = rot(yaw, 0, d.ball.start ?? 1);
      B.p = [B.p[0] + dx, B.p[1], B.p[2] + dz];
    }
  }
  return { def, bodies, by, links: def.links ?? [], t: 0, image: newContactImage(TRACES.image?.size ?? 128, GC.image.cell), stats: { steps: 0, applied: 0 } };
}

/** A scene of traces.json by name (its objects' masses read from their library entries). */
export async function loadTraceScene(name, at = {}) {
  const def = typeof name === 'string' ? TRACES.examples[name] : name;
  if (!def) throw new Error(`No trace scene “${name}” (${Object.keys(TRACES.examples).join(', ')})`);
  const masses = {};
  for (const b of def.bodies) if (b.object && b.mass == null) masses[b.id] = await entryKg(b.object);
  return traceScene(def, at, masses);
}

/** A walker's feet by its gait: each planted where it lands (ahead of its hip by half its stance) until it lifts. */
function gaitParts(B) {
  const g = B.gait ?? { stride: 1.4, duty: 0.6, phases: {} };
  const fwd = rot(B.yaw, 0, 1);
  for (const c of B.parts) {
    const ph = (((B.walked / g.stride + (g.phases?.[c.limb] ?? 0)) % 1) + 1) % 1;
    const stance = ph < g.duty;
    const [hx, hz] = rot(B.yaw, c.across, c.along);
    c.print = null;
    if (stance && !c.touch) {
      // (it lands ahead of its hip by half the way the body goes over it)
      const ahead = (g.stride * g.duty) / 2;
      c.anchor = [B.p[0] + hx + fwd[0] * ahead, B.p[2] + hz + fwd[1] * ahead];
      c.printed = false;
      c.printRec = null;
    }
    if (!stance) c.printRec = null;
    c.touch = stance;
    if (!c.anchor) c.anchor = [B.p[0] + hx, B.p[2] + hz];
    c.x = c.anchor[0];
    c.z = c.anchor[1];
    c.yaw = B.yaw;
    c.slip = 0;
    c.vx = c.vz = 0;
    c.y = B.p[1];
    // (its print kept as it lands: the press it makes then)
    if (stance && !c.printed && c.sole) {
      c.printed = true;
      c.print = { shape: c.sole.shape, L: c.L ?? c.r * 2, W: c.W ?? c.r * 2, tread: c.tread, side: c.across >= 0 ? 1 : -1, heel: 1, toe: 1, scuff: 0, sdir: 1 };
    }
    c.ph = ph;
  }
  if (!B.speed) for (const c of B.parts) c.touch = true;
}

/** An object's parts placed on it: across, along its own frame; moving with it (rolling or sliding). */
function objectParts(B) {
  const sp = Math.hypot(B.v[0], B.v[1]);
  for (const c of B.parts) {
    const [dx, dz] = rot(B.yaw, c.across, c.along);
    c.x = B.p[0] + dx;
    c.z = B.p[2] + dz;
    c.yaw = B.yaw;
    c.y = B.p[1];
    c.vx = B.v[0];
    c.vz = B.v[1];
    c.touch = true;
    // (a rolling part's bottom is still on the ground; a sliding one moves at the body's speed)
    c.slip = c.rolling ? 0 : sp;
    c.rollingNow = c.rolling && sp > 0.02;
  }
}

/**
 * The scene one step on (dt s): the leader walks on (or after the ball), the others follow (a cart
 * behind its hitch, a crate ahead of the man pushing it, a rider on his horse, the ball rolling and
 * slowing by its surface's resistance, kicked on when the man reaches it); each one's parts placed;
 * their surfaces found; the loads shared over them (links); all of them drawn into the scene's one
 * contact image and applied to the ground. o: { surface(part) → the surface under it, apply(parts) → its result }
 * (the Rig's ground view: its bed, rig/groundView.js; else the world's ground). → applyContactImage's result.
 */
export function stepTraceScene(w, scn, dt, o = {}) {
  scn.t += dt;
  const { bodies, by } = scn;
  for (const B of bodies) {
    const d = B.def;
    const p0 = [B.p[0], B.p[2]];
    if (d.chase && by[d.chase]) {
      // after the ball: towards it, kicking it on when it is at his feet
      const Bl = by[d.chase];
      const dx = Bl.p[0] - B.p[0], dz = Bl.p[2] - B.p[2];
      const dist = Math.hypot(dx, dz);
      if (dist > 0.05) B.yaw = Math.atan2(dx, dz);
      const K = Bl.def.ball;
      if (dist < K.reach && Math.hypot(Bl.v[0], Bl.v[1]) < 1) {
        Bl.v = [Math.sin(B.yaw) * K.kick, Math.cos(B.yaw) * K.kick];
        Bl.kicks = (Bl.kicks ?? 0) + 1;
      }
    }
    if (d.follow && by[d.follow]) {
      // a cart: its tongue's end on the hitch behind its leader, its middle behind that
      const L = by[d.follow];
      const [hx, hz] = rot(L.yaw, 0, -(d.hitch ?? 1));
      const H = [L.p[0] + hx, L.p[2] + hz];
      const ex = B.p[0] - H[0], ez = B.p[2] - H[1];
      const e = Math.hypot(ex, ez) || 1;
      B.p[0] = H[0] + (ex / e) * (d.behind ?? 2);
      B.p[2] = H[1] + (ez / e) * (d.behind ?? 2);
      B.yaw = Math.atan2(-ex, -ez);
    } else if (d.lead && by[d.lead]) {
      const L = by[d.lead];
      const [dx, dz] = rot(L.yaw, 0, d.ahead ?? 0.8);
      B.p[0] = L.p[0] + dx;
      B.p[2] = L.p[2] + dz;
      B.yaw = L.yaw;
    } else if (d.on && by[d.on]) {
      const L = by[d.on];
      B.p[0] = L.p[0];
      B.p[2] = L.p[2];
      B.yaw = L.yaw;
    } else if (d.ball) {
      // rolling: slowed by its surface's resistance (sim/contactImage.js rollingResistance), at rest under `rest`
      const sp = Math.hypot(B.v[0], B.v[1]);
      if (sp > 0) {
        const c = B.parts[0];
        const crr = (GC.load.crr[c?.S?.kind] ?? GC.load.crr.default) * (c?.S?.snow ? 1 + GC.load.snowDepthK * Math.min(1, c.S.snow.depth ?? 0) : 1);
        const ns = Math.max(0, sp - crr * G * dt);
        const k = ns < (d.ball.rest ?? 0.05) ? 0 : ns / sp;
        B.v = [B.v[0] * k, B.v[1] * k];
        B.p[0] += B.v[0] * dt;
        B.p[2] += B.v[1] * dt;
      }
    } else if (B.speed > 0) {
      B.p[0] += Math.sin(B.yaw) * B.speed * dt;
      B.p[2] += Math.cos(B.yaw) * B.speed * dt;
    }
    const moved = Math.hypot(B.p[0] - p0[0], B.p[2] - p0[1]);
    B.walked += moved;
    if (!d.ball) B.v = dt > 0 ? [(B.p[0] - p0[0]) / dt, (B.p[2] - p0[1]) / dt] : [0, 0];
  }
  // the parts on the ground, their surfaces
  const all = [];
  for (const B of bodies) {
    if (B.def.on) {
      for (const c of B.parts) c.touch = false;
      continue;
    }
    if (B.gait && B.def.rig) gaitParts(B);
    else objectParts(B);
    for (const c of B.parts) {
      c.rolling = !!c.rollingNow;
      c.S = null;
      c.by = B.id;
      if (!c.touch) continue;
      if (o.surface) c.S = o.surface(c);
      else {
        const g = groundTop(w, c.x, c.z, (c.y ?? 0) + 0.6);
        c.S = g ? surfaceAt(w, g, c.x, c.z) : null;
      }
      if (!c.S || c.S.ice || c.S.water > 0.03) c.touch = false;
      all.push(c);
    }
  }
  shareLoads(bodies.map((B) => ({ id: B.id, mass: B.mass, contacts: B.parts })), scn.links);
  // the scene's middle: the image framed round it
  let mx = 0, mz = 0;
  for (const B of bodies) (mx += B.p[0]), (mz += B.p[2]);
  const live = all.filter((c) => c.touch && c.load > 0);
  const r = o.apply ? o.apply(live) : stampContacts(w, live, { image: scn.image, at: [mx / bodies.length, mz / bodies.length] });
  // (a foot's print, made as it landed, deepened while it stays on it)
  for (const c of live) if (c._print) c.printRec = c._print;
  scn.stats.steps++;
  scn.stats.applied += (r.cells ?? r.changed ?? 0) + (r.snow ?? 0);
  return r;
}

/** Where each body is and what its parts bear (N): for the tests and the Rig's readout. */
export function sceneLoads(scn) {
  const out = {};
  for (const B of scn.bodies) out[B.id] = { p: B.p.slice(), parts: Object.fromEntries(B.parts.map((c) => [c.id, { load: c.load ?? 0, traction: c.traction ?? 0, touch: !!c.touch }])) };
  return out;
}
