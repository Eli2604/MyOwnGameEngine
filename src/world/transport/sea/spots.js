/**
 * A model's voyages and voyage spots into the world's frame (models/voxelizer.js, as it places
 * each object): the stops of a voyage model (library/models/voyage.json), the camp sites and taverns.
 *
 * Spots (world.voyageSpots), each { kind, id, p, ... } with points [x, y, z] and facings [fx, fz]:
 *   camp    { fire, beds: [[x, y, z, fx, fz]] (a bedroll: its head end's way), wood: [[x, y, z]],
 *             tent: [x, y, z, fx, fz] }
 *   tavern  { name, r (its chairs within r of p), door, bar: [[x, y, z, fx, fz]] (where one stands
 *             at the counter, facing it), keeper: [x, y, z, fx, fz], locals (how many) }
 */
export function spotToWorld(sp, toWorld, dirToWorld) {
  const P = (q) => (q ? toWorld(q[0], q[1], q[2]) : q);
  const PF = (q) => {
    if (!q) return q;
    const p = toWorld(q[0], q[1], q[2]);
    const d = dirToWorld([q[3] ?? 0, 0, q[4] ?? 1]);
    return [p[0], p[1], p[2], d[0], d[2]];
  };
  const out = { ...sp, p: P(sp.p ?? [0, 0, 0]) };
  for (const k of ['fire', 'door']) if (sp[k]) out[k] = P(sp[k]);
  for (const k of ['tent', 'keeper']) if (sp[k]) out[k] = PF(sp[k]);
  if (sp.wood) out.wood = sp.wood.map(P);
  for (const k of ['beds', 'bar']) if (sp[k]) out[k] = sp[k].map(PF);
  return out;
}

/** A voyage model's spec into the world's frame: its stops' points, headings. */
export function voyageToWorld(v, toWorld, rot) {
  const xz = (x, z) => {
    const p = toWorld(x, 0, z);
    return [p[0], p[2]];
  };
  return {
    ...v,
    stops: v.stops.map((s) => {
      const p = xz(s.p[0], s.p[1]);
      const yaw = ((s.yawDeg ?? 0) * Math.PI) / 180 + rot;
      const fx = Math.cos(yaw), fz = -Math.sin(yaw);
      const rel = s.landRel ?? [0, s.kind === 'beach' ? 3.5 : 1.7];
      // (ashore: `land` from the boat, along its bow and across it to starboard; moored ahead of its bow)
      const L = [p[0] + fx * rel[0] - fz * rel[1], null, p[1] + fz * rel[0] + fx * rel[1]];
      return { ...s, p, yaw, land: s.land ?? L, moor: s.moor ?? [p[0] + fx * 2.6, null, p[1] + fz * 2.6] };
    }),
  };
}
