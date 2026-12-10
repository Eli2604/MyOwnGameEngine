/**
 * Force generators: functions (body, dt, world) called every substep for every awake dynamic body
 * (world.addForceGenerator) or for one body (body.forceGenerators.push), that apply forces with
 * body.applyForce(f, point).
 *
 *   buoyancy({ level, density = 1000, drag = 2, samples = 3, filter })
 *       Archimedes over sample points of the body's volume (shape.samples(): a voxel set its
 *       voxels; other shapes a 3×3×3 grid inside them): a point under the surface level(x, z, y)
 *       (→ the water's surface height there, or −Infinity: no water) is pushed up by
 *       ρ·g·(its volume × how much of it is under), at the point (so a body rights itself, and a
 *       plank floats flat), and dragged by the water (drag · ρ · submerged volume · its velocity:
 *       it does not bob for ever). Floating debris, crates in a pond, a boat's hull. onEnter(body,
 *       point, velocity): called once as the body first meets the water (sim/waterBody.js bodyEnters:
 *       the splash, the cavity, the bubbles: the one water engine's way in). flow(x, z, out): the
 *       water's current there ([vx, vz]): the drag is by the velocity relative to it, and the part
 *       under gets the form drag ½·ρ·cd·A·|u − v|·(u − v) (a stream, a flood's surge pushes and
 *       carries what stands or floats in it: PLAN3 FL).
 * A sim World's level() is sim/waterBody.js waterLevel (the one water body: sim/ground.js waterAt).
 */

export function buoyancy({ level, density = 1000, drag = 2, samples = 3, filter = null, g = 9.81, onEnter = null, flow = null, cd = 1.05 } = {}) {
  const U = [0, 0];
  return (body, dt) => {
    if (body.buoyant === false || (filter && !filter(body))) return;
    let S = body._buoy;
    if (!S || S.shape !== body.shape) {
      const pts = body.shape.samples(samples).map((s) => ({ p: [s.p[0] + body.shapeOffset[0], s.p[1] + body.shapeOffset[1], s.p[2] + body.shapeOffset[2]], vol: s.vol, half: Math.cbrt(s.vol) / 2 }));
      S = body._buoy = { shape: body.shape, pts };
    }
    // the water's own current where the body is (flow(x, z, out) → [vx, vz]): the drag is by the
    // velocity relative to the water, so a stream or a flood carries what is in it (PLAN3 FL)
    U[0] = U[1] = 0;
    // (looked up only for a body that was in the water a substep ago: the rivers' stations are a loop)
    if (flow && body.submerged > 0) flow(body.pos[0], body.pos[2], U);
    const ux = U[0], uz = U[1];
    let wet = 0, first = null, cx = 0, cy = 0, cz = 0;
    const x = [0, 0, 0], v = [0, 0, 0];
    for (const s of S.pts) {
      body.toWorld(s.p, x);
      const top = level(x[0], x[2], x[1]);
      if (!(top > x[1] - s.half)) continue;
      const f = Math.min(1, (top - (x[1] - s.half)) / (2 * s.half));
      const V = s.vol * f;
      wet += V;
      cx += x[0] * V;
      cy += x[1] * V;
      cz += x[2] * V;
      body.velocityAt(x, v);
      if (onEnter && !body.submerged && !first) first = [x[0], top, x[2], v[0], v[1], v[2]];
      const k = drag * density * V;
      body.applyForce([k * (ux - v[0]), density * g * V - k * v[1], k * (uz - v[2])], x);
    }
    body.submerged = wet;
    // the form drag of the part under water in a current: ½·ρ·Cd·A·|u − v|·(u − v), A its frontal
    // area (~1.2·V^⅔ of what is under, as sim/waterBody.js immersed), at the middle of the wet part
    if (flow && wet > 0 && (ux || uz)) {
      const p = [cx / wet, cy / wet, cz / wet];
      body.velocityAt(p, v);
      const dx = ux - v[0], dz = uz - v[2];
      // (no more than takes it to the water's speed in the step: explicit, it would overshoot)
      const k = Math.min(0.5 * density * cd * 1.2 * Math.cbrt(wet) ** 2 * Math.hypot(dx, dz), body.mass / Math.max(1e-4, dt) * 0.5);
      body.applyForce([k * dx, 0, k * dz], p);
    }
    if (first) onEnter(body, first.slice(0, 3), first.slice(3));
  };
}

