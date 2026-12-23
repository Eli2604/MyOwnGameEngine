/**
 * Water works (PLAN3 FL: sim/waterForce.js; drawn by render/waterForce.js and render/waterworks.js):
 *
 *  - spout:      a village pump or a pipe on a post pouring a steady stream (a bucket under it fills)
 *  - hoseJet:    a hydrant and a hose's nozzle on a stand: a jet with momentum that pushes what it
 *                hits (crates go, a man is knocked over), from a time on
 *  - sluice:     a stone-walled reservoir full of water with a sluice gate in its front wall, held
 *                shut by its latch until its time (or the water's push beats the latch): then the
 *                water shoves it open and the reservoir's surge runs out over the ground
 *  - waterWheel: a water wheel on its own, undershot in a stone race fed at its head (the current's
 *                drag on its paddles turns it) or overshot under a flume (the water's weight in its
 *                buckets turns it); sim/river.js's mills
 *  - tipFrame:   the posts a tipping trough swings between
 *
 * Their shapes are files now (FEAT-200, WP-E, code-to-files): what their builders laid at 3b48ab19 for the scenes' and
 * the tests' parameters and their defaults, generated/<model>/<hash>-h<cm> (scripts/makeWaterWorksFiles.mjs,
 * scripts/primFiles.mjs; read by models/primFile.js). What they pour, push and turn stays here: each one's `pass`
 * puts its water (spouts, jets, gates, ponds, mills) on the file's shape from the placement's parameters.
 *
 * Local frames: x the way the water goes (a spout's, a jet's, the race's flow; the gate opens
 * towards +x), y up, origin on the ground.
 */
import { primModel } from './primFile.js';

export const spout = primModel('spout', {
  label: 'Spout (a pump or a pipe pouring water)',
  // (how fast it pours, how wide and when do not shape it; its flow does, a pipe's bore)
  free: ['speed', 'spread', 'from', 'until'],
  pass(out, p) {
    out.spouts = [{ p: [p.reach + 0.02, p.height, 0], v: [p.speed, 0, 0], Q: p.flow / 1000, spread: p.spread, from: p.from || null, until: p.until || null, kind: p.kind }];
    return out;
  },
  params: {
    kind: { value: 'pump', options: ['pump', 'pipe'], label: 'Kind' },
    height: { value: 0.75, min: 0.2, max: 4, step: 0.05, label: 'Spout height (m)' },
    reach: { value: 0.35, min: 0.1, max: 1.5, step: 0.05, label: 'Spout reach from its post (m)' },
    flow: { value: 0.6, min: 0.05, max: 300, step: 0.05, label: 'Flow (l/s)' },
    speed: { value: 0.5, min: 0, max: 6, step: 0.1, label: 'Speed out of it (m/s)' },
    spread: { value: 0, min: 0, max: 4, step: 0.05, label: 'Width of the stream (m; 0: a spout)' },
    from: { value: 0, min: 0, max: 600, step: 1, label: 'Starts at (s)' },
    until: { value: 0, min: 0, max: 3600, step: 1, label: 'Stops at (s; 0: never)' },
  },
});

export const hoseJet = primModel('hoseJet', {
  label: 'Hose jet (pushes what it hits)',
  // (its flow, speed and times do not shape it: its height and aim do)
  free: ['flow', 'speed', 'from', 'until'],
  pass(out, p) {
    const H = p.height, e = (p.elevation * Math.PI) / 180, v = p.speed;
    out.waterJets = [{ p: [0.4 * Math.cos(e), H + 0.4 * Math.sin(e), 0], v: [v * Math.cos(e), v * Math.sin(e), 0], rate: p.flow, push: true, basin: null, from: p.from || null, until: p.until || null, label: 'hose' }];
    return out;
  },
  params: {
    height: { value: 1.1, min: 0.3, max: 3, step: 0.05, label: 'Nozzle height (m)' },
    flow: { value: 12, min: 1, max: 40, step: 0.5, label: 'Flow (kg/s)' },
    speed: { value: 24, min: 5, max: 45, step: 1, label: 'Speed out of the nozzle (m/s)' },
    elevation: { value: 4, min: -20, max: 45, step: 1, label: 'Aim up (°)' },
    from: { value: 6, min: 0, max: 600, step: 1, label: 'Turned on at (s)' },
    until: { value: 0, min: 0, max: 3600, step: 1, label: 'Turned off at (s; 0: never)' },
  },
});

export const sluice = primModel('sluice', {
  label: 'Sluice gate and reservoir',
  // (the water's depth, when it goes, its latch do not shape it; a stream into the pond does by being there, its flume)
  free: ['depth', 'openAt', 'latch', 'reclose'],
  flags: ['refill'],
  pass(out, p, { h }) {
    const L = p.length, W = p.width / 2, t = Math.max(0.5, h * 2), Hw = p.wallHeight, g = p.gateWidth / 2;
    // the gate's leaf: planks across the opening, up to near the wall's top (the file's voxels while it is shut)
    const leaf = { min: [-t * 0.75, 0, -g], max: [-t * 0.75 + Math.max(h, 0.12), Hw - 0.05, g] };
    const hinge = [leaf.min[0] + (leaf.max[0] - leaf.min[0]) / 2, leaf.max[1], 0];
    // the stream into the pond, over its back wall by the file's flume
    const fw = Math.min(2 * W - 0.4, 2.5);
    out.spouts = p.refill > 0 ? [{ p: [-L + 0.25, Hw + 0.08, 0], v: [0.9, 0, 0], Q: p.refill / 1000, spread: fw * 0.9, kind: 'flume', feed: true }] : [];
    out.sluices = [{ label: 'sluice gate', p: hinge, n: [1, 0, 0], axis: [0, 0, 1], width: 2 * g, height: leaf.max[1], y0: 0, leaf, openAt: p.openAt || null, latch: p.latch * 1000, reclose: p.reclose ? 0.15 : 0, mass: 2 * g * leaf.max[1] * Math.max(h, 0.12) * 650, damping: 400, stop: 1.35, angle: 0, omega: 0 }];
    out.reservoirs = [{ min: [-L + 0.01, -W + 0.01], max: [-t - 0.01, W - 0.01], level: Math.min(p.depth, Hw - 0.1) }];
    return out;
  },
  params: {
    length: { value: 9, min: 3, max: 30, step: 0.5, label: 'Reservoir length (m, behind the gate)' },
    width: { value: 7, min: 2, max: 30, step: 0.5, label: 'Reservoir width (m)' },
    depth: { value: 1.3, min: 0.3, max: 3, step: 0.05, label: 'Water depth (m)' },
    wallHeight: { value: 1.7, min: 0.6, max: 3.5, step: 0.05, label: 'Wall height (m)' },
    gateWidth: { value: 1.6, min: 0.5, max: 4, step: 0.1, label: 'Gate width (m)' },
    openAt: { value: 20, min: 0, max: 3600, step: 1, label: 'Let go at (s; 0: held by its latch)' },
    latch: { value: 60, min: 1, max: 500, step: 1, label: 'Latch holds up to (kN)' },
    apron: { value: 0, min: 0, max: 40, step: 0.5, label: 'Paved yard in front of it (m; 0: none)' },
    apronWalls: { value: 0, min: 0, max: 2, step: 0.05, label: 'Walls along the yard (m high; 0: none)' },
    refill: { value: 0, min: 0, max: 5000, step: 50, label: 'Stream into the pond (l/s; 0: none)' },
    reclose: { value: false, label: 'A flushing gate: shuts again when the pond is down, opens when full' },
  },
});

export const waterWheel = primModel('waterWheel', {
  label: 'Water wheel (undershot in a race, or overshot under a flume)',
  // (its paddles, the water fed to it, when and its load do not shape it: the wheel itself is drawn)
  free: ['paddles', 'paddleDepth', 'flow', 'from', 'load'],
  pass(out, p, { h }) {
    const R = p.radius, ww = p.width, b = ww / 2 + 0.12;
    const over = p.kind === 'overshot';
    const ay = over ? R + 0.35 : R + 0.04;
    const Q = p.flow / 1000;
    if (over) {
      // the flume's end a little past the top on the loaded side (+x: it turns the angle down, sim/river.js overshot)
      const fy = ay + R + 0.22, fe = 0.35 * R;
      out.spouts = [{ p: [fe + 0.02, fy + 0.05, 0], v: [0.7, 0, 0], Q, spread: ww * 0.7, from: p.from || null, kind: 'flume' }];
    } else {
      // the culvert's mouth at the head race's top (its bed falls in steps of a voxel to the wheel: the file's)
      const x0 = -p.raceLength * 0.45, top = Math.max(1, Math.round(p.fall / Math.max(h, 0.05))) * Math.max(h, 0.05);
      out.spouts = [{ p: [x0 + 0.15, top + 0.12, 0], v: [0.8, 0, 0], Q, spread: 2 * b - 0.1, from: p.from || null, kind: 'culvert' }];
    }
    out.mills = [{
      label: over ? 'overshot wheel' : 'undershot wheel', kind: p.kind,
      p: [0, ay, 0], axis: [0, 0, 1], radius: R, width: ww, paddle: p.paddleDepth, paddles: p.paddles,
      cd: 1.8, turn: -1,
      // (the wheel's own: ~250 kg of oak at its rim, its gearing; no millstones on it)
      // and its load: what it drives (a pump, a saw, a pair of stones) takes damping·ω² of its power
      inertia: 250 * R * R + 120, friction: 10, damping: p.load,
    }];
    return out;
  },
  params: {
    kind: { value: 'undershot', options: ['undershot', 'overshot'], label: 'Kind' },
    radius: { value: 1.2, min: 0.5, max: 3, step: 0.05, label: 'Wheel radius (m)' },
    width: { value: 0.8, min: 0.3, max: 2, step: 0.05, label: 'Wheel width (m)' },
    paddles: { value: 12, min: 6, max: 32, step: 1, label: 'Paddles / buckets' },
    paddleDepth: { value: 0.32, min: 0.1, max: 0.8, step: 0.02, label: 'Paddle / bucket depth (m)' },
    flow: { value: 180, min: 5, max: 1000, step: 5, label: 'Water fed to it (l/s)' },
    raceLength: { value: 9, min: 3, max: 40, step: 0.5, label: 'Race length (m)' },
    from: { value: 0, min: 0, max: 600, step: 1, label: 'Water on at (s)' },
    fall: { value: 0.5, min: 0, max: 2, step: 0.05, label: 'Head race fall to the wheel (m; undershot)' },
    load: { value: 40, min: 0, max: 600, step: 5, label: 'Its load (N·m per rad/s: the work it drives)' },
  },
});

export const tipFrame = primModel('tipFrame', {
  label: 'Tipping trough on its frame (under a spout)',
  params: {
    axle: { value: 1.5, min: 0.6, max: 4, step: 0.05, label: 'Axle height (m)' },
    span: { value: 1.1, min: 0.6, max: 3, step: 0.05, label: 'Between the posts (m)' },
  },
});
