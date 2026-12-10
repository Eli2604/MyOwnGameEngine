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
 *
 * Local frames: x the way the water goes (a spout's, a jet's, the race's flow; the gate opens
 * towards +x), y up, origin on the ground.
 */
const stone = { material: 'stone', color: [0.56, 0.54, 0.5], variation: 0.12, anchored: true };
const timber = { material: 'wood', color: [0.42, 0.31, 0.2], variation: 0.08 };
const iron = { material: 'steel', color: [0.2, 0.2, 0.22] };

export const spout = {
  label: 'Spout (a pump or a pipe pouring water)',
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
  build(p) {
    const H = p.height, r = p.reach;
    const prims = [];
    if (p.kind === 'pump') {
      // a cast-iron village pump: its barrel, its cap, its handle, the spout
      prims.push(
        { shape: 'box', min: [-0.35, 0, -0.35], max: [0.35, 0.12, 0.35], ...stone },
        { shape: 'cylinder', a: [0, 0.12, 0], b: [0, H + 0.45, 0], r: 0.11, ...iron, color: [0.16, 0.24, 0.2] },
        { shape: 'cylinder', a: [0, H + 0.45, 0], b: [0, H + 0.55, 0], r: 0.14, ...iron, color: [0.16, 0.24, 0.2] },
        { shape: 'box', min: [-0.6, H + 0.48, -0.03], max: [0, H + 0.52, 0.03], ...iron },
        { shape: 'cylinder', a: [0.08, H + 0.05, 0], b: [r, H + 0.02, 0], r: 0.045, ...iron, color: [0.16, 0.24, 0.2] },
      );
    } else {
      prims.push(
        { shape: 'box', min: [-0.1, 0, -0.1], max: [0.1, H + 0.25, 0.1], ...timber },
        { shape: 'cylinder', a: [-0.05, H, 0], b: [r, H, 0], r: Math.max(0.05, Math.min(0.3, 0.02 + Math.sqrt(p.flow / 1000) * 0.4)), ...iron },
      );
    }
    return { prims, spouts: [{ p: [r + 0.02, H, 0], v: [p.speed, 0, 0], Q: p.flow / 1000, spread: p.spread, from: p.from || null, until: p.until || null, kind: p.kind }] };
  },
};

export const hoseJet = {
  label: 'Hose jet (pushes what it hits)',
  params: {
    height: { value: 1.1, min: 0.3, max: 3, step: 0.05, label: 'Nozzle height (m)' },
    flow: { value: 12, min: 1, max: 40, step: 0.5, label: 'Flow (kg/s)' },
    speed: { value: 24, min: 5, max: 45, step: 1, label: 'Speed out of the nozzle (m/s)' },
    elevation: { value: 4, min: -20, max: 45, step: 1, label: 'Aim up (°)' },
    from: { value: 6, min: 0, max: 600, step: 1, label: 'Turned on at (s)' },
    until: { value: 0, min: 0, max: 3600, step: 1, label: 'Turned off at (s; 0: never)' },
  },
  build(p) {
    const H = p.height;
    const e = (p.elevation * Math.PI) / 180;
    const red = { material: 'steel', color: [0.62, 0.1, 0.08] };
    const brass = { material: 'brass', color: [0.62, 0.48, 0.22] };
    const prims = [
      // the hydrant behind, the hose along the ground to the monitor's stand
      { shape: 'cylinder', a: [-1.6, 0, 0.3], b: [-1.6, 0.75, 0.3], r: 0.12, ...red },
      { shape: 'cylinder', a: [-1.6, 0.75, 0.3], b: [-1.6, 0.85, 0.3], r: 0.08, ...red },
      { shape: 'cylinder', a: [-1.5, 0.05, 0.3], b: [-0.1, 0.05, 0.05], r: 0.04, material: 'rubber', color: [0.75, 0.7, 0.6] },
      // the stand: three legs and the monitor's barrel
      { shape: 'cylinder', a: [0, 0, 0], b: [0, H - 0.05, 0], r: 0.05, ...iron },
      { shape: 'cylinder', a: [-0.35, 0, -0.3], b: [0, H * 0.55, 0], r: 0.025, ...iron },
      { shape: 'cylinder', a: [-0.35, 0, 0.3], b: [0, H * 0.55, 0], r: 0.025, ...iron },
      { shape: 'cylinder', a: [-0.15, H, 0], b: [0.35 * Math.cos(e), H + 0.35 * Math.sin(e), 0], r: 0.05, ...brass },
    ];
    const v = p.speed;
    return { prims, waterJets: [{ p: [0.4 * Math.cos(e), H + 0.4 * Math.sin(e), 0], v: [v * Math.cos(e), v * Math.sin(e), 0], rate: p.flow, push: true, basin: null, from: p.from || null, until: p.until || null, label: 'hose' }] };
  },
};

export const sluice = {
  label: 'Sluice gate and reservoir',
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
  build(p, { h }) {
    const L = p.length, W = p.width / 2, t = Math.max(0.5, h * 2), Hw = p.wallHeight, g = p.gateWidth / 2;
    const prims = [
      // the reservoir's walls (its front wall at x = 0, the gate's opening in it)
      { shape: 'box', min: [-L - t, 0, -W - t], max: [0, Hw, -W], ...stone },
      { shape: 'box', min: [-L - t, 0, W], max: [0, Hw, W + t], ...stone },
      { shape: 'box', min: [-L - t, 0, -W], max: [-L, Hw, W], ...stone },
      { shape: 'box', min: [-t, 0, -W], max: [0, Hw, -g], ...stone },
      { shape: 'box', min: [-t, 0, g], max: [0, Hw, W], ...stone },
      // its floor of flags (the water stands on it), the gate's sill
      { shape: 'box', min: [-L, -h, -W], max: [0, 0, W], ...stone, color: [0.5, 0.48, 0.45] },
      // a paved yard in front (the surge runs out over its flags)
      ...(p.apron > 0 ? [{ shape: 'box', min: [0, -h, -W - t - 2], max: [p.apron, 0, W + t + 2], material: 'concrete', color: [0.6, 0.58, 0.55], variation: 0.08, anchored: true }] : []),
      // its walls either side: the surge kept to the yard
      ...(p.apron > 0 && p.apronWalls > 0 ? [-1, 1].map((sg) => ({ shape: 'box', min: [0, 0, sg < 0 ? -W - t - 2 - 0.3 : W + t + 2], max: [p.apron, p.apronWalls, sg < 0 ? -W - t - 2 : W + t + 2 + 0.3], material: 'brick', color: [0.55, 0.35, 0.28], anchored: true })) : []),
      // the gate's posts on the wall either side (its hinge bar between them is drawn, render/waterForce.js: no
      // voxels over the water, the sheet would take them for its floor)
      { shape: 'box', min: [-t * 0.6, Hw, -g - 0.25], max: [-t * 0.6 + 0.2, Hw + 0.9, -g - 0.05], ...timber },
      { shape: 'box', min: [-t * 0.6, Hw, g + 0.05], max: [-t * 0.6 + 0.2, Hw + 0.9, g + 0.25], ...timber },
    ];
    // the gate's leaf: planks across the opening, up to near the wall's top (voxels while it is shut)
    const leaf = { min: [-t * 0.75, 0, -g], max: [-t * 0.75 + Math.max(h, 0.12), Hw - 0.05, g] };
    prims.push({ shape: 'box', ...leaf, material: 'wood', color: [0.36, 0.26, 0.17], variation: 0.1 });
    const hinge = [leaf.min[0] + (leaf.max[0] - leaf.min[0]) / 2, leaf.max[1], 0];
    // the stream into the pond: a flume over its back wall
    const spouts = [];
    if (p.refill > 0) {
      const fw = Math.min(2 * W - 0.4, 2.5);
      prims.push(
        { shape: 'box', min: [-L - t - 3, Hw - 0.05, -fw / 2 - 0.08], max: [-L, Hw + 0.02, fw / 2 + 0.08], ...timber },
        { shape: 'box', min: [-L - t - 3, Hw, -fw / 2 - 0.08], max: [-L, Hw + 0.3, -fw / 2], ...timber },
        { shape: 'box', min: [-L - t - 3, Hw, fw / 2], max: [-L, Hw + 0.3, fw / 2 + 0.08], ...timber },
      );
      spouts.push({ p: [-L + 0.25, Hw + 0.08, 0], v: [0.9, 0, 0], Q: p.refill / 1000, spread: fw * 0.9, kind: 'flume', feed: true });
    }
    return {
      prims,
      spouts,
      sluices: [{ label: 'sluice gate', p: hinge, n: [1, 0, 0], axis: [0, 0, 1], width: 2 * g, height: leaf.max[1], y0: 0, leaf, openAt: p.openAt || null, latch: p.latch * 1000, reclose: p.reclose ? 0.15 : 0, mass: 2 * g * leaf.max[1] * Math.max(h, 0.12) * 650, damping: 400, stop: 1.35, angle: 0, omega: 0 }],
      reservoirs: [{ min: [-L + 0.01, -W + 0.01], max: [-t - 0.01, W - 0.01], level: Math.min(p.depth, Hw - 0.1) }],
    };
  },
};

export const waterWheel = {
  label: 'Water wheel (undershot in a race, or overshot under a flume)',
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
  build(p, { h }) {
    const R = p.radius, ww = p.width, b = ww / 2 + 0.12, Lr = p.raceLength;
    const over = p.kind === 'overshot';
    const t = Math.max(0.35, h * 1.5);
    const wallTop = over ? 0.7 : Math.min(0.75, R * 0.55);
    const ay = over ? R + 0.35 : R + 0.04;
    // the race: its walls either side, its paved bed
    const x0 = over ? -1.4 : -Lr * 0.45, x1 = over ? Lr : Lr * 0.55;
    const prims = [
      { shape: 'box', min: [x0, 0, -b - t], max: [x1, wallTop, -b], ...stone },
      { shape: 'box', min: [x0, 0, b], max: [x1, wallTop, b + t], ...stone },
      { shape: 'box', min: [x0, -h, -b], max: [x1, 0, b], ...stone, color: [0.5, 0.48, 0.45] },
      // the bearings: a pier on each wall up to the axle; the axle itself (hidden: the wheel is drawn)
      { shape: 'box', min: [-0.3, wallTop, -b - t], max: [0.3, ay - 0.12, -b], ...stone },
      { shape: 'box', min: [-0.3, wallTop, b], max: [0.3, ay - 0.12, b + t], ...stone },
      { shape: 'cylinder', a: [0, ay, -b - t * 0.5], b: [0, ay, b + t * 0.5], r: 0.12, material: 'wood', color: [0.4, 0.3, 0.2], hidden: true },
    ];
    const Q = p.flow / 1000;
    const spouts = [];
    if (over) {
      // the flume: a wooden trough on trestles coming in over the top of the wheel, its end a little
      // past the top on the loaded side (+x: it turns the angle down, sim/river.js overshot)
      const fy = ay + R + 0.22;
      const fe = 0.35 * R;
      prims.push(
        { shape: 'box', min: [-6, fy - 0.05, -ww * 0.4 - 0.05], max: [fe, fy, ww * 0.4 + 0.05], ...timber },
        { shape: 'box', min: [-6, fy, -ww * 0.4 - 0.05], max: [fe, fy + 0.25, -ww * 0.4], ...timber },
        { shape: 'box', min: [-6, fy, ww * 0.4], max: [fe, fy + 0.25, ww * 0.4 + 0.05], ...timber },
      );
      for (const x of [-5.5, -3.5, -1.6]) prims.push({ shape: 'box', min: [x - 0.08, 0, -0.08], max: [x + 0.08, fy - 0.05, 0.08], ...timber });
      spouts.push({ p: [fe + 0.02, fy + 0.05, 0], v: [0.7, 0, 0], Q, spread: ww * 0.7, from: p.from || null, kind: 'flume' });
    } else {
      // the head race: its bed falls in steps of a voxel to the wheel (laid as a slope under the water,
      // sim/rainPuddles.js rampTerraces: the water gathers speed down it, up to critical flow), fed at
      // its head by a culvert's mouth in a head wall
      const steps = Math.max(1, Math.round(p.fall / Math.max(h, 0.05)));
      const run = -0.7 - x0;
      for (let k = 0; k < steps; k++) {
        const y1 = (steps - k) * Math.max(h, 0.05);
        prims.push({ shape: 'box', min: [x0 + (k * run) / steps, 0, -b], max: [-0.7, y1, b], ...stone, color: [0.5, 0.48, 0.45] });
      }
      const top = steps * Math.max(h, 0.05);
      prims.push(
        { shape: 'box', min: [x0, 0, -b - t], max: [-0.3, top + wallTop, -b], ...stone },
        { shape: 'box', min: [x0, 0, b], max: [-0.3, top + wallTop, b + t], ...stone },
        { shape: 'box', min: [x0 - 0.5, 0, -b - t], max: [x0, top + wallTop + 0.4, b + t], ...stone },
      );
      spouts.push({ p: [x0 + 0.15, top + 0.12, 0], v: [0.8, 0, 0], Q, spread: 2 * b - 0.1, from: p.from || null, kind: 'culvert' });
    }
    return {
      prims,
      spouts,
      mills: [{
        label: over ? 'overshot wheel' : 'undershot wheel', kind: p.kind,
        p: [0, ay, 0], axis: [0, 0, 1], radius: R, width: ww, paddle: p.paddleDepth, paddles: p.paddles,
        cd: 1.8, turn: -1,
        // (the wheel's own: ~250 kg of oak at its rim, its gearing; no millstones on it)
        // and its load: what it drives (a pump, a saw, a pair of stones) takes damping·ω² of its power
        inertia: 250 * R * R + 120, friction: 10, damping: p.load,
      }],
    };
  },
};

export const tipFrame = {
  label: 'Tipping trough on its frame (under a spout)',
  params: {
    axle: { value: 1.5, min: 0.6, max: 4, step: 0.05, label: 'Axle height (m)' },
    span: { value: 1.1, min: 0.6, max: 3, step: 0.05, label: 'Between the posts (m)' },
  },
  build(p) {
    const z = p.span / 2;
    // two posts either side (along z: the trough's axle runs between them), their braces; no beam over it
    // (the water it dumps falls clear of them)
    return {
      prims: [
        { shape: 'box', min: [-0.09, 0, -z - 0.18], max: [0.09, p.axle + 0.25, -z], ...timber },
        { shape: 'box', min: [-0.09, 0, z], max: [0.09, p.axle + 0.25, z + 0.18], ...timber },
        { shape: 'box', min: [-0.5, 0, -z - 0.15], max: [0.5, 0.15, -z - 0.03], ...timber },
        { shape: 'box', min: [-0.5, 0, z + 0.03], max: [0.5, 0.15, z + 0.15], ...timber },
      ],
    };
  },
};
