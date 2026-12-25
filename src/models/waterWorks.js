/**
 * Water works (PLAN3 FL: sim/waterForce.js; drawn by render/waterForce.js and render/waterworks.js):
 *
 *  - spout:      a village pump or a pipe on a post pouring a steady stream (a bucket under it fills)
 *  - hoseJet:    a hydrant and a hose's nozzle on a stand: a jet with momentum that pushes what it
 *                hits (crates go, a man is knocked over), from a time on
 *  - sluice:     a sluice gate (its leaf, frame and latch) held shut by its latch until its time (or the water's push
 *                beats the latch): then the water shoves it open; across a water path its width the channel's, or in
 *                the front wall of a pond of its own (a scene's: `length` > 0, props/water/reservoir) whose surge runs out
 *                over the ground
 *  - waterWheel: a water wheel, undershot (the current's drag on its paddles turns it: on a water path, the path's flow
 *                at its axle) or overshot under a flume (the water's weight in its buckets turns it); sim/river.js's mills
 *                (its race of its own, props/water/mill-race, retired in FEAT-235 W3: the path is its race)
 *  - flume:      a timber trough on trestles (FEAT-325): its head at the end of a water path, it carries that path's water
 *                (up to its own flow) to its lip and pours it there: into a pond (the waterWorks scene's is fed only by
 *                one), onto a wheel, onto the ground. An overshot wheel's flume does the same from its head
 *  - cistern:    a stone tank on a plinth (FEAT-325): its water a flume at its outlet takes, emptying it; refilled by its
 *                pipe and a water path ending at its back wall; its keeper shuts the outlet when low, opens it when full
 *  - tipFrame:   the posts a tipping trough swings between
 *  - weir, canalLock, culvert (FEAT-235 W2): a stone sill across a channel; a chamber between two gates; a bore under a bank.
 *    On a path (FEAT-235 W3, sim/pathReaches.js) a gate, a weir and a lock hold back the path's own water: the path is cut
 *    into reaches by them, each its own level; a lock's keeper fills and empties its chamber (its `cycle`)
 *
 * Their shapes are library objects with parameters (FEAT-235 W2): public/library/objects/props/water/<name>, each a
 * layout of boxes, cylinders and wedges sized by its parameters, laid for any value (models/layoutModel.js;
 * git e0001b44:scripts/makeWaterStructures.mjs wrote them from the old builders' shapes). What they pour, push and turn stays here:
 * each one's `pass` puts its water (spouts, jets, gates, ponds, mills) on the shape from the placement's parameters.
 * On a water path (models/pathStructures.js) a placement's width, depth and place follow the path.
 *
 * Local frames: x the way the water goes (a spout's, a jet's, the race's flow; the gate opens
 * towards +x), y up, origin on the ground (on a path: on its bed).
 */
import { layoutModel, layoutFilePrims } from './layoutModel.js';
import { objectEntry } from './buildingFile.js';

/** Their files (read with the buildings: models/buildingFile.js BUILDING_FILES). */
export { WATER_FILES } from './buildingFile.js';

/** A gate's leaf as the simulation's sluice (sim/waterForce.js): hinged at its top, swinging downstream (+x). */
function gateOf(label, leaf, h, { openAt = 0, latch = 60, reclose = false } = {}) {
  const hinge = [leaf.min[0] + (leaf.max[0] - leaf.min[0]) / 2, leaf.max[1], (leaf.min[2] + leaf.max[2]) / 2];
  const width = leaf.max[2] - leaf.min[2];
  // (its leaf's numbers on its hinge: the library entry's gate, FEAT-298)
  const Gt = objectEntry('props/water/sluice-gate')?.gate ?? {};
  return {
    label, p: hinge, n: [1, 0, 0], axis: [0, 0, 1], width, height: leaf.max[1], y0: 0, leaf, openAt: openAt || null, latch: latch * 1000,
    reclose: reclose ? Gt.relatch ?? 0.15 : 0, mass: width * leaf.max[1] * Math.max(h, 0.12) * (Gt.wood ?? 650), damping: Gt.damping ?? 400, stop: Gt.stop ?? 1.35,
    drag: Gt.waterDrag ?? 0, added: Gt.addedMass ?? 0, lag: Gt.levelLag ?? 0, angle: 0, omega: 0,
  };
}

export const spout = layoutModel('props/water/spout', {
  label: 'Spout (a pump or a pipe pouring water)',
  pass(out, p) {
    out.spouts = [{ p: [p.reach + 0.02, p.height, 0], v: [p.speed, 0, 0], Q: p.flow / 1000, spread: p.spread, from: p.from || null, until: p.until || null, kind: p.kind }];
    return out;
  },
  params: {
    speed: { value: 0.5, min: 0, max: 6, step: 0.1, label: 'Speed out of it (m/s)' },
    spread: { value: 0, min: 0, max: 4, step: 0.05, label: 'Width of the stream (m; 0: a spout)' },
    from: { value: 0, min: 0, max: 600, step: 1, label: 'Starts at (s)' },
    until: { value: 0, min: 0, max: 3600, step: 1, label: 'Stops at (s; 0: never)' },
  },
});

export const hoseJet = layoutModel('props/water/hose-jet', {
  label: 'Hose jet (pushes what it hits)',
  pass(out, p) {
    const H = p.height, e = (p.elevation * Math.PI) / 180, v = p.speed;
    out.waterJets = [{ p: [0.4 * Math.cos(e), H + 0.4 * Math.sin(e), 0], v: [v * Math.cos(e), v * Math.sin(e), 0], rate: p.flow, push: true, basin: null, from: p.from || null, until: p.until || null, label: 'hose' }];
    return out;
  },
  params: {
    flow: { value: 12, min: 1, max: 40, step: 0.5, label: 'Flow (kg/s)' },
    speed: { value: 24, min: 5, max: 45, step: 1, label: 'Speed out of the nozzle (m/s)' },
    from: { value: 6, min: 0, max: 600, step: 1, label: 'Turned on at (s)' },
    until: { value: 0, min: 0, max: 3600, step: 1, label: 'Turned off at (s; 0: never)' },
  },
});

export const sluice = layoutModel('props/water/sluice-gate', {
  label: 'Sluice gate (on a water path, or with a pond of its own)',
  // (a pond of its own: the reservoir's walls, floor, yard and flume laid with it; the waterWorks scene's)
  also: (p, h) => (p.length > 0 ? layoutFilePrims('props/water/reservoir', p, h) : []),
  pass(out, p, { h }) {
    const t = Math.max(0.5, h * 2), Hw = p.wallHeight, g = p.gateWidth / 2;
    // the gate's leaf: planks across the opening, up to near the top (the layout's leaf, its voxels while it is shut)
    const leaf = { min: [-t * 0.75, 0, -g], max: [-t * 0.75 + Math.max(h, 0.12), Hw - 0.05, g] };
    out.sluices = [gateOf('sluice gate', leaf, h, p)];
    out.spouts = [];
    out.reservoirs = [];
    if (p.length > 0) {
      const L = Math.max(3, Math.min(30, p.length)), W = Math.max(2, Math.min(30, p.width)) / 2;
      // the stream into the pond, over its back wall by the reservoir's flume
      const fw = Math.min(2 * W - 0.4, 2.5);
      if (p.refill > 0) out.spouts.push({ p: [-L + 0.25, Hw + 0.08, 0], v: [0.9, 0, 0], Q: p.refill / 1000, spread: fw * 0.9, kind: 'flume', feed: true });
      out.reservoirs.push({ min: [-L + 0.01, -W + 0.01], max: [-t - 0.01, W - 0.01], level: Math.min(p.depth, Hw - 0.1) });
    }
    return out;
  },
  params: {
    openAt: { value: 20, min: 0, max: 3600, step: 1, label: 'Let go at (s; 0: held by its latch)' },
    latch: { value: 60, min: 1, max: 500, step: 1, label: 'Latch holds up to (kN)' },
    reclose: { value: false, label: 'A flushing gate: shuts again when the pond is down, opens when full' },
    // its own pond (a scene's without a water path; props/water/reservoir): 0, none
    length: { value: 0, min: 0, max: 30, step: 0.5, label: 'Its own pond behind it (m long; 0: none, on a path)' },
    width: { value: 7, min: 2, max: 30, step: 0.5, label: 'Its pond’s width (m)' },
    depth: { value: 1.3, min: 0.3, max: 3, step: 0.05, label: 'Water depth in its pond (m)' },
    apron: { value: 0, min: 0, max: 40, step: 0.5, label: 'Paved yard in front of its pond (m; 0: none)' },
    apronWalls: { value: 0, min: 0, max: 2, step: 0.05, label: 'Walls along the yard (m high; 0: none)' },
    refill: { value: 0, min: 0, max: 5000, step: 50, label: 'Stream into its pond (l/s; 0: none)' },
  },
});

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

/** A wheel's numbers its kind decides (its axle, its piers'): the layout's "$axle", "$b", "$T", "$wallTop". */
function wheelDerive(p, h) {
  const R = p.radius, over = p.kind === 'overshot';
  const byKind = over ? R + 0.35 : R + 0.04;
  // (its axle where it is set (on a path: an undershot one's at the water level), never so low the wheel cuts its bed)
  const axle = p.axleHeight > 0 ? Math.max(p.axleHeight, R + 0.04) : byKind;
  return { axle, b: p.width / 2 + 0.12, T: Math.max(0.35, h * 1.5), wallTop: 0 };
}

export const waterWheel = layoutModel('props/water/water-wheel', {
  label: 'Water wheel (undershot or overshot; on a water path)',
  derive: wheelDerive,
  pass(out, p) {
    const R = p.radius, ww = p.width, over = p.kind === 'overshot';
    const Q = p.flow / 1000;
    // (its piers, its flume and trestles: hidden voxels, drawn as their own boxes with the wheel, from its axle:
    // render/waterworks.js; FEAT-298)
    const frame = out.prims.filter((q) => q.hidden && q.shape === 'box').map((q) => ({ min: [q.min[0], q.min[1] - p.axle, q.min[2]], max: [q.max[0], q.max[1] - p.axle, q.max[2]], material: q.material, color: q.color }));
    out.spouts = [];
    if (over) {
      // the flume's end a little past the top on the loaded side (+x: it turns the angle down, sim/river.js overshot); its
      // head flumeLength m upstream: at a water path's end (a leat, FEAT-325) it carries that path's flow, up to its own
      const fy = p.axle + R + 0.22, fe = 0.35 * R;
      out.spouts.push({ p: [fe + 0.02, fy + 0.05, 0], v: [0.7, 0, 0], Q, spread: ww * 0.7, from: p.from || null, kind: 'flume', head: [-p.flumeLength, fy, 0] });
    }
    // (undershot: the path's current at its axle turns it, sim/river.js stepMill)
    out.mills = [{
      label: over ? 'overshot wheel' : 'undershot wheel', kind: p.kind,
      p: [0, p.axle, 0], axis: [0, 0, 1], radius: R, width: ww, paddle: p.paddleDepth, paddles: p.paddles,
      cd: 1.8, turn: -1,
      // (the wheel's own: ~250 kg of oak at its rim, its gearing; no millstones on it)
      // and its load: what it drives (a pump, a saw, a pair of stones) takes damping·ω² of its power
      inertia: 250 * R * R + 120, friction: 10, damping: p.load, frame,
      // (the wheel itself drawn from its numbers, its axle the hidden one: FEAT-324)
      drawn: wheelDrawn({ radius: R, width: ww, paddle: p.paddleDepth, paddles: p.paddles, kind: p.kind }, out.prims.find((q) => q.part === 'axle' && q.shape === 'cylinder'), [0, p.axle, 0]),
    }];
    return out;
  },
  params: {
    paddles: { value: 12, min: 6, max: 32, step: 1, label: 'Paddles / buckets' },
    paddleDepth: { value: 0.32, min: 0.1, max: 0.8, step: 0.02, label: 'Paddle / bucket depth (m)' },
    flow: { value: 180, min: 5, max: 1000, step: 5, label: 'Most its flume carries (l/s; overshot: its leat’s flow at its head, else this)' },
    from: { value: 0, min: 0, max: 600, step: 1, label: 'Water on at (s)' },
    load: { value: 40, min: 0, max: 600, step: 5, label: 'Its load (N·m per rad/s: the work it drives)' },
  },
});

/**
 * A flume (FEAT-325: the pond's feed, a visible thing): a trough from its head (x = 0, at the end of a water path) to its
 * lip (x = length), pouring there. Its stream's `head`: where it takes its water (sim/waterForce.js: the path ending there,
 * its flow, up to the flume's own; none there: its own flow). `feed`: shut while the flushing gate of the pond it pours
 * into is open (its lip over the pond: sim/waterForce.js).
 */
export const flume = layoutModel('props/water/flume', {
  label: 'Flume (a trough on trestles from a water path’s end, pouring at its lip)',
  pass(out, p) {
    out.spouts = [{ p: [p.length + 0.02, p.height + 0.05, 0], v: [p.speed, 0, 0], Q: p.flow / 1000, spread: p.width * 0.9, kind: 'flume', feed: true, head: [0, p.height, 0], from: p.from || null, until: p.until || null }];
    return out;
  },
  params: {
    flow: { value: 400, min: 0, max: 5000, step: 10, label: 'Flow (l/s; at most what its water path brings)' },
    speed: { value: 0.9, min: 0.1, max: 4, step: 0.1, label: 'Speed over its lip (m/s)' },
    from: { value: 0, min: 0, max: 600, step: 1, label: 'Opened at (s)' },
    until: { value: 0, min: 0, max: 3600, step: 1, label: 'Shut at (s; 0: never)' },
  },
});

/**
 * A cistern (FEAT-325: a flume's source of its own): a stone tank on a plinth, its water the sheet's over its floor (laid
 * to `depth` at the start: sim/cisterns.js). Its `cisterns` entry (sim/cisterns.js): its box inside, its floor, its walls'
 * top, its outlet (the stub through its front wall, +x: a flume's head there takes its water, by its head over the sill,
 * up to the flume's own), its inlet (its back wall's top, -x: a water path ending there feeds it), its pipe's refill and its
 * keeper (the outlet shut at `low` m of water, opened again at `high`). The outlet's numbers: the library entry's cistern.
 */
export const cistern = layoutModel('props/water/cistern', {
  label: 'Cistern (a stone tank holding water: a flume at its outlet takes it)',
  pass(out, p, { h }) {
    const E = objectEntry('props/water/cistern')?.cistern ?? {};
    const L = p.length / 2, W = p.width / 2, T = Math.max(0.3, 2 * h), fl = p.plinth, top = fl + p.wallHeight;
    const depth = Math.max(0, Math.min(p.depth, p.wallHeight - 0.05));
    out.cisterns = [{
      label: 'cistern', min: [-L, -W], max: [L, W], floor: fl, top, sill: fl + p.sill,
      outlet: [L + T + 0.3, fl + p.sill, 0], inlet: [-L - T, top, 0],
      cd: E.cd ?? 0.62, area: E.area ?? 0.06, reach: E.reach ?? 1.5, rise: E.rise ?? 1.2,
      depth0: depth, refill: p.refill / 1000, keeper: p.keeper ? { low: p.low, high: Math.max(p.low + 0.05, p.high) } : null,
    }];
    return out;
  },
  params: {
    depth: { value: 1.2, min: 0, max: 4, step: 0.05, label: 'Water in it at the start (m)' },
    refill: { value: 20, min: 0, max: 2000, step: 5, label: 'Its pipe from a spring (l/s; 0: none)' },
    keeper: { value: true, label: 'Its keeper shuts the outlet when it is low, opens it when it is full again' },
    low: { value: 0.3, min: 0, max: 3.5, step: 0.05, label: 'Shut at (m of water)' },
    high: { value: 1.1, min: 0.1, max: 4, step: 0.05, label: 'Opened again at (m of water)' },
  },
});

export const tipFrame = layoutModel('props/water/tipping-trough', {
  label: 'Tipping trough on its frame (under a spout)',
});

export const weir = layoutModel('props/water/weir', {
  label: 'Weir (a stone sill across a water path)',
  // (on a path it holds the water behind it at its crest and spills over it: sim/pathReaches.js)
  pass(out, p) {
    out.weirs = [{ label: 'weir', p: [0, p.height, 0], crest: p.height, width: p.width }];
    return out;
  },
});

export const canalLock = layoutModel('props/water/lock', {
  label: 'Lock (a chamber between two gates, across a water path)',
  pass(out, p, { h }) {
    const t = Math.max(h, 0.12), L = p.length, g = p.width / 2, top = p.wallHeight - 0.05;
    out.sluices = [
      gateOf('upper lock gate', { min: [-L / 2, 0, -g], max: [-L / 2 + t, top, g] }, h, { openAt: p.upperOpenAt, latch: p.latch }),
      gateOf('lower lock gate', { min: [L / 2 - t, 0, -g], max: [L / 2, top, g] }, h, { openAt: p.lowerOpenAt, latch: p.latch }),
    ];
    // (its keeper's cycle on a path: sim/pathReaches.js)
    out.locks = [{ label: 'lock', cycle: p.cycle, paddles: p.paddles }];
    return out;
  },
  params: {
    cycle: { value: 0, min: 0, max: 600, step: 5, label: 'Its keeper works it: each gate open for (s; 0: by their times)' },
    paddles: { value: 0.5, min: 0.05, max: 4, step: 0.05, label: 'Its paddles, filling and emptying (m²)' },
    upperOpenAt: { value: 0, min: 0, max: 3600, step: 1, label: 'Upper gate let go at (s; 0: held)' },
    lowerOpenAt: { value: 0, min: 0, max: 3600, step: 1, label: 'Lower gate let go at (s; 0: held)' },
    latch: { value: 200, min: 1, max: 2000, step: 5, label: 'Each gate’s latch holds up to (kN)' },
  },
});

export const culvert = layoutModel('props/water/culvert', {
  label: 'Culvert (a water path under a bank)',
});
