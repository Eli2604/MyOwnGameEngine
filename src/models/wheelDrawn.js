/**
 * A water wheel as it is drawn (FEAT-324): its shapes from its numbers and the water wheel's library entry (its wheel
 * block: props/water/water-wheel). Drawing data, not a model: the water wheel's model file
 * (public/library/models/waterWheel.json, its `@make: wheelDrawn` hook: models/fileModel.js) and the mill (library/models/mill.json)
 * put what it returns on their mill for render/waterworks.js. Moved here from models/waterWorks.js when the water works
 * became model files (FEAT-200, WP-MODELFILES2).
 *
 *   wheelShapes(m, S)                 the shapes of a wheel of numbers m (radius, width, paddle, paddles, kind) by S
 *   wheelDrawn(m, axle, centre)       → { shapes, looks, segments } (null: the library entry not read)
 */
import { objectEntry } from './buildingFile.js';

/**
 * A water wheel as it is drawn, turning (FEAT-324: the wheel itself, not voxels): its shapes in its own frame (the axle
 * along z, the wheel in x-y about its axle) from its radius, width, paddles and paddle depth (m) and the library entry's
 * wheel block (S: props/water/water-wheel). Each { part, type: 'ring' (inner, outer, thick along z, at z) | 'torus'
 * (r, tube, at z) | 'box' (size, pos, rz) | 'cylinder' (r, length, at z), look: one of S.looks }.
 */
export function wheelShapes(m, S) {
  const R = m.radius, W = m.width, pd = m.paddle, n = m.paddles, over = m.kind === 'overshot';
  const rIn = R - pd - S.rim.width; // (the felloe's inside: the arms meet it, the iron band round it)
  const L = rIn - S.hub.r, c = S.hub.r + L / 2;
  const out = [];
  for (const z of [-W / 2, W / 2]) {
    out.push({ part: 'rim', type: 'ring', inner: rIn, outer: R - pd, thick: S.rim.thick, z, look: 'timber' });
    out.push({ part: 'band', type: 'torus', r: rIn, tube: S.band.r, z, look: 'iron' });
    for (let k = 0; k < S.arms.count; k++) {
      const a = (k / S.arms.count) * Math.PI * 2;
      out.push({ part: 'arm', type: 'box', size: [L, S.arms.section[0], S.arms.section[1]], pos: [Math.cos(a) * c, Math.sin(a) * c, z], rz: a, look: 'timber' });
    }
    // (an overshot wheel's shrouds: the side boards closing each pair of paddles into a bucket)
    if (over) out.push({ part: 'shroud', type: 'ring', inner: R - pd, outer: R, thick: S.shroud.thick, z, look: 'soaked' });
  }
  out.push({ part: 'hub', type: 'cylinder', r: S.hub.r, length: W + 2 * S.hub.past, z: 0, look: 'timber' });
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2;
    out.push({ part: 'paddle', type: 'box', size: [pd, S.paddle.thick, W], pos: [Math.cos(a) * (R - pd / 2), Math.sin(a) * (R - pd / 2), 0], rz: a, look: 'soaked' });
  }
  // (and its buckets' floor: the sole board round the paddles' roots)
  if (over) out.push({ part: 'sole', type: 'ring', inner: R - pd - S.sole.thick, outer: R - pd, thick: W, z: 0, look: 'soaked' });
  return out;
}

/**
 * A mill's wheel as it is drawn (render/waterworks.js): its shapes, the looks they take (the material library's kinds,
 * render/materials.js) and its segments near and further off, from the water wheel's library entry; its axle the
 * hidden one's (a cylinder prim along z, in the model's frame, from the wheel's centre at `centre`; none: the entry's). null:
 * not read.
 */
export function wheelDrawn(m, axle = null, centre = [0, 0, 0]) {
  const S = objectEntry('props/water/water-wheel')?.wheel;
  if (!S) return null;
  const shapes = wheelShapes(m, S);
  if (axle) shapes.push({ part: 'axle', type: 'cylinder', r: axle.r, length: Math.abs(axle.b[2] - axle.a[2]), z: (axle.a[2] + axle.b[2]) / 2 - centre[2], look: 'timber' });
  // (a wheel without one in its layout: the mill's, through its wall)
  else shapes.push({ part: 'axle', type: 'cylinder', r: S.axle.r, length: m.width + 2 * S.axle.past, z: 0, look: 'iron' });
  return { shapes, looks: S.looks, segments: S.segments };
}
