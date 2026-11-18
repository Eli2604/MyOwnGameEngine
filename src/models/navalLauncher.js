/**
 * A naval canister launcher (PLAN2 I: after the Mk 141 class: four anti-ship missile canisters side
 * by side on a deck rack, raised 35° to the horizontal; no markings). Put it on a ship's deck or a
 * pier. Every `every` s (0: never by itself) a missile leaves the next canister: its booster's
 * flame, then its long burn (sim/launchers.js). It points +z.
 */
export default {
  label: 'Naval missile launcher (4 canisters)',
  params: {
    every: { value: 0, min: 0, max: 600, step: 1, label: 'A missile by itself every (s; 0: never)' },
  },
  build(p) {
    const steel = { material: 'steel', color: [0.55, 0.57, 0.58], anchored: true };
    const prims = [
      // the deck foundation and the rack's two A-frames
      { shape: 'box', min: [-1.6, 0, -1.6], max: [1.6, 0.25, 1.4], ...steel },
      { shape: 'box', min: [-1.55, 0.25, -1.4], max: [-1.4, 1.3, 1.2], ...steel },
      { shape: 'box', min: [1.4, 0.25, -1.4], max: [1.55, 1.3, 1.2], ...steel },
    ];
    // the four canisters (square tubes, 4.5 m), raised 35°
    const a = (35 * Math.PI) / 180;
    for (let k = 0; k < 4; k++) {
      const x = (k - 1.5) * 0.7;
      const c0 = [x, 0.9, -1.3], c1 = [x, 0.9 + Math.sin(a) * 4.5, -1.3 + Math.cos(a) * 4.5];
      prims.push({ shape: 'capsule', a: c0, b: c1, r: 0.3, material: 'steel', color: [0.62, 0.64, 0.64], anchored: true });
    }
    return { prims, navalLauncher: { p: [0, 0, 0], every: p.every } };
  },
};
