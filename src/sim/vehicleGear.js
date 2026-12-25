/**
 * Vehicles modelled from real pieces: their physics comes from the pieces' body types and tags
 * (objects/partPhysics.js) and changes how they drive.
 *
 * A car or bike is made of pieces such as: the wheel (rigid), its tyre's rubber band (soft, tag
 * 'tyre'), the suspension spring (spring, tag 'suspension'), the chassis, the engine. A flat tyre
 * loses grip and pulls the steering to its side; a broken suspension takes that wheel's steering
 * away and drops its load. All of it comes from the parts' own physics, not a fixed car table.
 *
 * Engine code (FEAT-200: moved here from objects/vehicleParts.js, beside vehicles/core/damage.js, which hurts
 * the parts in play): a vehicle's running gear derived from the pieces of its library object, not a model.
 *
 * Pure: no three.js, no DOM.
 */
import { normalizePhys, bodyOfName, BODY_TAGS, physicsTags, BODY_KEYS } from '../objects/partPhysics.js';
import { piecesOf, normalizePiece } from '../objects/pieces.js';

const hasTag = (tags, ...names) => names.some((n) => (tags ?? []).map((t) => String(t).toLowerCase()).includes(n));
const isWheelPart = (name, tags, phys) => hasTag(tags, 'wheel', 'tyre', 'tire', 'rubber band', 'wheel') || /wheel|tyre|tire|rim|rubber|band|hub/i.test(name) || phys?.role === 'wheel' || phys?.body === 'soft';
const isSuspension = (name, tags, phys) => phys?.body === 'spring' || hasTag(tags, 'suspension', 'spring', 'shock', 'strut') || /suspension|spring|shock|strut|damper/i.test(name);
const isTyre = (name, tags, phys) => hasTag(tags, 'tyre', 'tire', 'rubber', 'rubber band') || /tyre|tire|rubber|band/i.test(name) || (phys?.body === 'soft' && /wheel/i.test(name));

/**
 * A vehicle's pieces as its running gear. entry + mesh (pieces as saved; else one per region).
 * → { pieces, wheels: [{ name, rim, tyre, suspension, flat, suspensionBroken, grip, radius, breakForce }],
 *     bodies: { rigid: n, soft: n, spring: n, … }, tags }
 */
export function vehicleModel(entry, mesh, tags = null) {
  const pieces = mesh ? piecesOf(entry, mesh) : Array.isArray(entry?.pieces) && entry.pieces.length ? entry.pieces.map((p, k) => normalizePiece(p, k)) : [];
  const allTags = [...new Set([...(entry?.tags ?? []), ...(tags ?? [])].map((t) => String(t).toLowerCase()))];
  const P = pieces.map((p) => ({ ...p, phys: normalizePhys(p.phys) ?? { body: bodyOfName(p.name) ?? 'rigid', stiffness: 1 } }));
  const wheels = [];
  const take = (pred, list = P) => list.find((p) => !p._used && pred(p.name, p.tags, p.phys));
  const tyres = P.filter((p) => isTyre(p.name, p.tags, p.phys) && p.phys.body !== 'spring');
  const susp = P.filter((p) => isSuspension(p.name, p.tags, p.phys));
  const rims = P.filter((p) => isWheelPart(p.name, p.tags, p.phys) && !isTyre(p.name, p.tags, p.phys) && !isSuspension(p.name, p.tags, p.phys));
  // (a wheel: a rim's piece, its nearest tyre and its nearest suspension; else a tyre alone is a wheel)
  const group = [...rims, ...(rims.length ? [] : tyres)];
  group.forEach((rim, k) => {
    rim._used = true;
    const tyre = tyres[k] ?? tyres[k % Math.max(1, tyres.length)] ?? null;
    if (tyre) tyre._used = true;
    const suspension = susp[k] ?? susp[k % Math.max(1, susp.length)] ?? null;
    if (suspension) suspension._used = true;
    const tp = tyre?.phys ?? null;
    const sp = suspension?.phys ?? null;
    wheels.push({
      name: rim.name,
      rim: rim.name,
      tyre: tyre?.name ?? null,
      suspension: suspension?.name ?? null,
      flat: false,
      suspensionBroken: false,
      grip: tyre ? Math.max(0.2, Math.min(1.6, (tp?.friction ?? 0.7) + (tp?.body === 'soft' ? 0.2 : 0))) : 0.85,
      radius: 0.34,
      tyreSoft: tp?.body === 'soft',
      tyreBreakForce: tp?.breakForce ?? 120,
      suspensionBreakForce: sp?.breakForce ?? 250,
      suspensionStiffness: sp?.stiffness ?? 0.5,
    });
  });
  // (the pieces are the entry's: do not leave markers on them)
  for (const p of P) delete p._used;
  const bodies = Object.fromEntries(BODY_KEYS.map((b) => [b, 0]));
  for (const p of P) bodies[BODY_KEYS.includes(p.phys?.body) ? p.phys.body : bodyOfName(p.name) ?? 'rigid']++;
  return { pieces: P, wheels, bodies, tags: physicsTags(entry), allTags, pieceTags: [...new Set(P.flatMap((p) => p.tags ?? []))] };
}

/**
 * Damage a named piece (a tyre band, a suspension spring, an engine…): a force at or above its
 * break force (or a hole: a puncture) changes it. → the model with the part's state changed and
 * what happened.
 */
export function damageVehiclePart(model, name, force = 0, { puncture = false } = {}) {
  const n = String(name ?? '').toLowerCase();
  const hit = [];
  for (const w of model.wheels) {
    if (w.tyre && w.tyre.toLowerCase() === n && (puncture || force >= w.tyreBreakForce || w.tyreSoft && force >= w.tyreBreakForce * 0.5)) {
      if (!w.flat) hit.push(`${w.tyre}: flat tyre`);
      w.flat = true;
      w.grip = Math.min(w.grip, 0.3);
    }
    if (w.suspension && w.suspension.toLowerCase() === n && force >= w.suspensionBreakForce) {
      if (!w.suspensionBroken) hit.push(`${w.suspension}: suspension broken`);
      w.suspensionBroken = true;
      w.grip = Math.min(w.grip, 0.4);
    }
  }
  const piece = model.pieces.find((p) => String(p.name).toLowerCase() === n || String(p.id).toLowerCase() === n);
  if (piece && !hit.length) {
    const bf = piece.phys?.breakForce ?? 0;
    if (bf > 0 && force >= bf) hit.push(`${piece.name}: broken off (${piece.phys?.body ?? 'rigid'})`);
  }
  return { model, hit, changed: hit.length > 0 };
}

/**
 * How the car steers now, from its wheels' state and the driver's input.
 * input: { steer (-1..1), throttle (-1..1), speed (m/s), dt (s), grip (ground grip 0..1) }
 * → { speed, yawRate (rad/s), steerAngle (rad), grip, pull (steer pull -1..1), warning }
 */
export function vehicleSteer(model, input = {}, dt = 1 / 60) {
  const steer = Math.max(-1, Math.min(1, Number(input.steer) || 0));
  const throttle = Math.max(-1, Math.min(1, Number(input.throttle) || 0));
  let speed = Number(input.speed) || 0;
  const ground = Number.isFinite(+input.grip) ? Math.max(0, Math.min(1, +input.grip)) : 1;
  const wheels = model.wheels ?? [];
  const n = Math.max(1, wheels.length);
  let grip = wheels.reduce((s, w) => s + (w.suspensionBroken ? w.grip * 0.5 : w.grip), 0) / n;
  grip *= ground;
  // (a flat tyre pulls to its side: left wheels index 0, 2; right 1, 3)
  let pull = 0;
  let steerLoss = 1;
  const warnings = [];
  wheels.forEach((w, k) => {
    const side = k % 2 === 0 ? 1 : -1;
    if (w.flat) {
      pull += side * 0.35;
      warnings.push(`flat tyre (${w.tyre ?? w.name}) pulls ${side > 0 ? 'left' : 'right'}`);
    }
    if (w.suspensionBroken) {
      steerLoss *= 0.45;
      warnings.push(`suspension broken (${w.suspension})`);
    }
  });
  pull = Math.max(-1, Math.min(1, pull));
  // (no wheels at all: the old simple rigid steer; else the tyres' grip and the suspension set it)
  const steerAngle = steer * 0.5 * steerLoss;
  const wheelbase = 2.6;
  let yawRate = wheels.length ? (Math.tan(steerAngle) * speed) / wheelbase : steer * 0.8 * Math.min(1, Math.abs(speed) / 4);
  // (low grip slides: less turn, more speed loss in the turn)
  if (wheels.length) {
    const slip = Math.min(1, (0.85 - grip) / 0.85);
    if (slip > 0.05) {
      yawRate *= 1 - slip * 0.6;
      speed *= 1 - Math.max(0, slip) * Math.abs(steer) * dt * 2;
    }
    yawRate += pull * (0.4 + 0.02 * Math.max(0, speed)); // (a flat tyre steers the car by itself)
  }
  const accel = throttle * (3.2 - (wheels.some((w) => w.flat) ? 0.9 : 0) - (wheels.some((w) => w.suspensionBroken) ? 0.6 : 0));
  speed += accel * dt - speed * 0.35 * dt;
  if (Math.abs(speed) < 0.01 && !throttle) speed = 0;
  return {
    speed,
    yawRate,
    steerAngle,
    grip: Math.round(grip * 100) / 100,
    pull,
    warning: warnings.join('; '),
  };
}
