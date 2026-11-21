/**
 * A spider's web: an orb (radials and a capture spiral on a frame) or a tangle (a cobweb in a
 * corner), strung between whatever is round it.
 *
 * It has no voxels: it is a web in `world.webs` (sim/webs.js finds where its strands are
 * anchored by casting rays in its plane against the voxels: a corner, a doorframe, between a
 * chair's legs, under the eaves; with fewer than three anchors round it there is nothing to
 * hang it from and it is not drawn). Put it as a child of any object (models/composite.js), or
 * on its own anywhere in a scene: it sways in the air that moves past it (a draught through a
 * door, a fan, the wind), gathers dew in damp air, shrivels in heat and tears when someone walks
 * through it. It is drawn only close up (render/webs.js).
 *
 * Local frame: the hub at the origin; `facing` turns its plane about the vertical (0: the web's
 * normal along +x), `tilt` leans it (0: hanging upright).
 */
export default {
  label: 'Spider web (with dew)',
  params: {
    kind: { value: 'orb', options: ['orb', 'tangle'], label: 'Kind (orb web, cobweb tangle)' },
    radius: { value: 0.25, min: 0.05, max: 8, step: 0.01, label: 'Radius (m; a giant spider’s: metres)' },
    radials: { value: 18, min: 6, max: 40, step: 1, label: 'Radial threads' },
    turns: { value: 22, min: 4, max: 50, step: 1, label: 'Turns of the capture spiral' },
    dew: { value: 'weather', options: ['weather', 'none', 'light', 'heavy'], label: 'Dew' },
    facing: { value: 0, min: -180, max: 180, step: 5, label: 'Facing (°)' },
    tilt: { value: 0, min: -80, max: 80, step: 5, label: 'Tilt (°)' },
    seed: { value: 1, min: 1, max: 999, step: 1, label: 'Variation' },
  },
  build(p) {
    return { prims: [], webs: [webSpec(p, [0, 0, 0])] };
  },
};

const DEW = { none: 0, light: 0.35, heavy: 1 };

/** A web's record for a model's `webs` (at `at`, local), from the params above. */
export function webSpec(p, at = [0, 0, 0]) {
  const f = ((p.facing ?? 0) * Math.PI) / 180;
  const t = ((p.tilt ?? 0) * Math.PI) / 180;
  return {
    p: at,
    n: [Math.cos(f) * Math.cos(t), Math.sin(t), Math.sin(f) * Math.cos(t)],
    kind: p.kind ?? 'orb',
    radius: p.radius ?? 0.25,
    radials: p.radials ?? 18,
    turns: p.turns ?? 22,
    dewMode: p.dew ?? 'weather',
    dew: DEW[p.dew] ?? null, // ('weather': what the weather has given it by the time the scene starts: sim/webs.js)
    seed: p.seed ?? 1,
  };
}
