/**
 * The vehicles', boats' and props' bodies on the rigid-body core from their rig files (FEAT-203, PLAN3 HB: what HB did for the
 * creatures' ragdolls, for the cores): the shape, the stuff, the damping, the bounce and the mass's spread of a car's
 * chassis (car.rig.json carPlain.core), a helicopter's airframe (heli.rig.json heli.core) and a boat's hull
 * (boats.rig.json defaults.core) are their files', not numbers in physics/carCore.js, heliCore.js and boatCore.js; a ball's (ground-props.rig.json
 * football.core, sim/groundProps.js, WP-RIGID1) too.
 *
 * A rig's `core`:
 *   { shape: 'chassis' | 'compound' | 'hull' | 'sphere',
 *     chassis: inset (m in from its length and width), topShare (× its height), minTop (m over the clearance),
 *              bevelMax (m), bevelShare (× its sides' height), bevelSide (× the bevel across);
 *     compound: parts: [{ box: [hx, hy, hz] | capsule: r, a, b | sphere: r, pos: [x, y, z] }];
 *     sphere: radius (m; ctx.radius over it), inertiaK (I = k·m·r²: 0.4 a solid ball, 2/3 a thin shell);
 *     hull: stations (along it, + 1), depths (shares of its depth from the keel to the sheer: a ring each);
 *     material (or materials: the ones its spec may name), linearDamping, angularDamping, gravityScale, friction,
 *     restitution, rollingResistance, buoyant, canSleep; mass, centreOfMass, inertiaBox ([L, H, W] m of the box whose
 *     inertia it has), yawInertia { radius (× its length), k }, suspension { hz, zeta } }
 *
 *   coreOfRig(file, rig)            its rig's core (else the file's defaults' core), or null
 *   coreShape(core, ctx)            the shape: ctx { spec, clear } a chassis, { hull } a hull's lines, { radius } a sphere
 *   coreBodyOptions(core, o)        what new Body(...) takes from it (material, damping, gravity), o over it
 *   coreSurface(core, body)         its bounce, friction, rolling, buoyancy and sleep on the body made
 */
import { rigFile } from '../rig/rigFiles.js';
import { Box, Capsule, Compound, ConvexHull, Sphere } from './shapes.js';

/** A rig's core: rigs[rig].core, else the file's defaults.core (null: none). */
export function coreOfRig(file, rig = null) {
  const f = rigFile(file);
  if (!f) return null;
  const r = rig ? f.rigs?.[rig] : Object.values(f.rigs ?? {})[0];
  return r?.core ?? f.defaults?.core ?? null;
}
/** Its core, or throws (a vehicle's physics needs it). */
export function needCore(file, rig = null) {
  const C = coreOfRig(file, rig);
  if (!C) throw new Error(`No physics core in ${file}.rig.json${rig ? ` (${rig})` : ''} (FEAT-203: physics/rigCore.js)`);
  return C;
}

/** A car's chassis (its spec: L, W, H; clear: the height it starts at): its underside bevelled all round. */
function chassisPoints(C, S, clear) {
  const top = Math.max(clear + C.minTop, S.H * C.topShare);
  const hl = S.L / 2 - C.inset, hw = S.W / 2 - C.inset;
  const bev = Math.min(C.bevelMax, (top - clear) * C.bevelShare);
  const pts = [];
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    pts.push([x * (hl - bev), clear, z * (hw - bev * C.bevelSide)]);
    pts.push([x * hl, clear + bev, z * hw], [x * hl, top, z * hw]);
  }
  return pts;
}
/** A hull's lines as points: at stations from its stern to its stem, rings at shares of its depth (each side). */
export function hullPoints(C, hull) {
  const pts = [];
  const n = C.stations ?? 9;
  for (let i = 0; i <= n; i++) {
    const x = hull.x0 + ((hull.x1 - hull.x0) * i) / n;
    const xi = Math.max(hull.x0 + 1e-3, Math.min(hull.x1 - 1e-3, x));
    const k = hull.keel(xi), s = hull.sheer(xi);
    for (const t of C.depths ?? [0, 0.35, 1]) {
      const y = k + (s - k) * t;
      const hb = hull.half(xi, Math.min(s - 1e-4, Math.max(k + 1e-4, y)));
      pts.push([x, y, hb], [x, y, -hb]);
    }
  }
  return pts;
}
function partShape(p) {
  if (p.box) return new Box(...p.box);
  if (p.capsule != null) return new Capsule(p.capsule, p.a, p.b);
  if (p.sphere != null) return new Sphere(p.sphere);
  throw new Error(`A core part is a box, a capsule or a sphere (${JSON.stringify(p)})`);
}
/** The core's shape. */
export function coreShape(C, ctx = {}) {
  if (C.shape === 'chassis') return new ConvexHull(chassisPoints(C, ctx.spec, ctx.clear));
  if (C.shape === 'hull') return new ConvexHull(hullPoints(C, ctx.hull));
  if (C.shape === 'sphere') return new Sphere(ctx.radius ?? C.radius);
  if (C.shape === 'compound') return new Compound(C.parts.map((p) => ({ shape: partShape(p), pos: p.pos })));
  throw new Error(`A core's shape is chassis, hull, sphere or compound (not ${JSON.stringify(C.shape)})`);
}
/** What its Body is made with: its stuff (o.material, when the core allows it), damping, gravity. */
export function coreBodyOptions(C, o = {}) {
  const material = o.material && (C.materials ?? [C.material]).includes(o.material) ? o.material : C.material;
  const out = { material, linearDamping: C.linearDamping ?? 0, angularDamping: C.angularDamping ?? 0 };
  if (C.gravityScale != null) out.gravityScale = C.gravityScale;
  const { material: _m, ...rest } = o;
  return { ...out, ...rest };
}
/** Its surface and habits on the body made (those its core has). */
export function coreSurface(C, B) {
  for (const k of ['restitution', 'friction', 'rollingResistance', 'buoyant', 'canSleep']) if (C[k] !== undefined) B[k] = C[k];
  return B;
}
