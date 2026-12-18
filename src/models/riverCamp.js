/**
 * A patrol base on a river bank (the great forest's river: the Fantasy world's file): two tents of
 * canvas on its levelled ground, a stone ring for the fire (the fire itself a woodPile beside it in
 * the scene), sandbags along its back, a jetty of planks on piles out into the river where its
 * patrol boat lies, and a footbridge across the river on piles to the far bank (the team on that
 * bank goes out over it and comes back over it).
 *
 * Frame: its origin on the water (y 0: the river's level), x east, z south (the river to +z, the
 * far bank beyond it). `ground`: the level of its ground over the water. The jetty and the bridge
 * are given in this frame: the jetty from (jettyX, jettyZ0) out to jettyZ1, its deck `jettyDeck`
 * over the water; the bridge along z at bridgeX from bridgeZ0 to bridgeZ1, its deck at the banks'
 * heights at its ends (bridgeY0, bridgeY1) rising to `bridgeRise` over the water in the middle.
 * Everything is voxels: the canvas burns, a blast tears it, the planks char.
 */
export default {
  label: 'River patrol base (tents, fire ring, jetty, footbridge)',
  params: {
    ground: { value: 1.5, min: 0, max: 10, step: 0.05, label: 'Its ground over the water (m)' },
    tents: { value: 2, min: 0, max: 4, step: 1, label: 'Tents' },
    tentMoisture: { value: 0.25, min: 0.02, max: 1, step: 0.01, label: 'Canvas moisture (kg/kg: damp in the rainforest)' },
    jettyX: { value: -3, min: -30, max: 30, step: 0.1, label: 'Jetty: across (m)' },
    jettyZ0: { value: 4.5, min: -30, max: 30, step: 0.1, label: 'Jetty: from (m, along z)' },
    jettyZ1: { value: 9, min: -30, max: 30, step: 0.1, label: 'Jetty: out to (m)' },
    jettyDeck: { value: 0.6, min: 0.1, max: 3, step: 0.05, label: 'Jetty: its deck over the water (m)' },
    bridgeX: { value: 2, min: -30, max: 30, step: 0.1, label: 'Footbridge: across (m)' },
    bridgeZ0: { value: 4, min: -30, max: 40, step: 0.1, label: 'Footbridge: from (m, along z)' },
    bridgeZ1: { value: 21, min: -30, max: 40, step: 0.1, label: 'Footbridge: to (m)' },
    bridgeY0: { value: 1.3, min: -1, max: 10, step: 0.05, label: 'Footbridge: deck at its near end (m over the water)' },
    bridgeY1: { value: 1.0, min: -1, max: 10, step: 0.05, label: 'Footbridge: deck at its far end (m)' },
    bridgeRise: { value: 1.8, min: 0.5, max: 10, step: 0.05, label: 'Footbridge: deck over the middle (m)' },
    bridgeWidth: { value: 1.5, min: 0.8, max: 3, step: 0.1, label: 'Footbridge: width (m)' },
  },
  build(p, { h }) {
    const prims = [];
    const G = p.ground;
    const t = Math.max(h, 0.05);
    const thin = (m) => Math.min(1, Math.max(0.004, m / h));
    const canvas = { material: 'fabric', color: [0.33, 0.37, 0.24], moisture: p.tentMoisture, density: thin(0.0015), anchored: true };
    const wood = { material: 'wood', color: [0.45, 0.34, 0.22], moisture: 0.3, anchored: true };
    const plank = { ...wood, color: [0.52, 0.4, 0.26] };
    // a tent: canvas walls, a gable roof (its ridge along x), its door (a gap) in the side to +z (the fire)
    const tent = (cx, cz, w, d) => {
      const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2;
      const wh = 1.1;
      const y = G - h * 0.5; // (its foot a little into the ground: the voxels' ground is within half a voxel)
      prims.push(
        { shape: 'box', min: [x0, y, z0], max: [x1, y + wh, z0 + t], ...canvas },
        { shape: 'box', min: [x0, y, z0], max: [x0 + t, y + wh, z1], ...canvas },
        { shape: 'box', min: [x1 - t, y, z0], max: [x1, y + wh, z1], ...canvas },
        // (the door: the middle of its front wall open)
        { shape: 'box', min: [x0, y, z1 - t], max: [cx - 0.5, y + wh, z1], ...canvas },
        { shape: 'box', min: [cx + 0.5, y, z1 - t], max: [x1, y + wh, z1], ...canvas },
      );
      const layers = Math.max(2, Math.round(1.0 / h));
      for (let k = 0; k < layers; k++) {
        const y0 = y + wh + (1.0 * k) / layers, y1 = y + wh + (1.0 * (k + 1)) / layers;
        const half = (d / 2 + 0.15) * (1 - (k + 0.5) / layers);
        const sh = Math.min(half, t * 1.6);
        prims.push(
          { shape: 'box', min: [x0 - 0.1, y0, cz - half], max: [x1 + 0.1, y1, cz - half + sh], ...canvas },
          { shape: 'box', min: [x0 - 0.1, y0, cz + half - sh], max: [x1 + 0.1, y1, cz + half], ...canvas },
        );
      }
    };
    const spots = [[-3.2, -2], [3.2, -2], [-3.2, -5.2], [3.2, -5.2]];
    for (const [x, z] of spots.slice(0, p.tents)) tent(x, z, 3.6, 2.6);
    // sandbags along its back (north) and the west side of its yard
    for (let x = -5.5; x <= 5.5; x += 1) prims.push({ shape: 'box', min: [x - 0.45, G - h * 0.5, -4.2], max: [x + 0.45, G + 0.6, -3.6], material: 'quarrySand', color: [0.6, 0.53, 0.38], anchored: true });
    // the stone ring of the fire pit (the fire: a woodPile in the scene, at its middle)
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2;
      prims.push({ shape: 'sphere', c: [Math.cos(a) * 0.75, G + 0.05, 1 + Math.sin(a) * 0.75], r: Math.max(0.12, h * 0.5), material: 'concrete', color: [0.48, 0.47, 0.45], variation: 0.25, anchored: true });
    }
    // two logs to sit on by the fire
    prims.push({ shape: 'cylinder', a: [-1.8, G + 0.15, 0.2], b: [-1.8, G + 0.15, 1.8], r: 0.16, ...wood }, { shape: 'cylinder', a: [1.8, G + 0.15, 0.2], b: [1.8, G + 0.15, 1.8], r: 0.16, ...wood });
    // the jetty: a deck of planks on piles driven into the river bed
    {
      const x = p.jettyX, z0 = p.jettyZ0, z1 = p.jettyZ1, y = p.jettyDeck;
      prims.push({ shape: 'box', min: [x - 0.75, y - 0.15, z0], max: [x + 0.75, y, z1], ...plank });
      for (let z = z0 + 0.3; z < z1; z += 2) for (const s of [-0.65, 0.65]) prims.push({ shape: 'cylinder', a: [x + s, -1.6, z], b: [x + s, y + 0.5, z], r: 0.11, ...wood });
      prims.push({ shape: 'cylinder', a: [x - 0.65, -1.6, z1 - 0.15], b: [x - 0.65, y + 0.5, z1 - 0.15], r: 0.11, ...wood }, { shape: 'cylinder', a: [x + 0.65, -1.6, z1 - 0.15], b: [x + 0.65, y + 0.5, z1 - 0.15], r: 0.11, ...wood });
    }
    // the footbridge: its deck in short lengths, from the bank's height at each end up to the
    // rise over the middle (a gentle arch: no step in it higher than a stride takes), on piles
    {
      const x = p.bridgeX, z0 = p.bridgeZ0, z1 = p.bridgeZ1, W = p.bridgeWidth / 2;
      const L = z1 - z0;
      const n = Math.max(2, Math.ceil(L / 0.5));
      const yAt = (u) => {
        // (u 0..1 along it: the ends at the banks' heights, the middle at the rise)
        const base = p.bridgeY0 + (p.bridgeY1 - p.bridgeY0) * u;
        return base + (p.bridgeRise - (p.bridgeY0 + p.bridgeY1) / 2) * Math.sin(Math.PI * u);
      };
      for (let k = 0; k < n; k++) {
        const za = z0 + (L * k) / n, zb = z0 + (L * (k + 1)) / n;
        const y = yAt((k + 0.5) / n);
        prims.push({ shape: 'box', min: [x - W, y - 0.2, za], max: [x + W, y, zb], ...plank });
      }
      for (let z = z0 + 1.5; z < z1 - 1; z += 3) {
        const y = yAt((z - z0) / L);
        for (const s of [-W + 0.1, W - 0.1]) prims.push({ shape: 'cylinder', a: [x + s, -1.6, z], b: [x + s, y - 0.2, z], r: 0.12, ...wood });
      }
      // a post at each corner of its ends
      for (const [z, y] of [[z0 + 0.2, p.bridgeY0], [z1 - 0.2, p.bridgeY1]]) for (const s of [-W - 0.1, W + 0.1]) prims.push({ shape: 'cylinder', a: [x + s, y - 0.5, z], b: [x + s, y + 0.9, z], r: 0.08, ...wood });
    }
    return { prims };
  },
};
