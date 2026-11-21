/**
 * A greenhouse (PLAN3 phase BO, ?scenario=hailstorm): a low brick sill, a timber frame and panes
 * of glass, walls and a ridged roof, beds of crops inside (grass standing in for them). What a
 * hailstorm breaks first.
 */
export default {
  label: 'Greenhouse (glass on a timber frame)',
  params: {
    length: { value: 5, min: 2, max: 20, step: 0.5, label: 'Length (m)' },
    width: { value: 3, min: 1.5, max: 8, step: 0.5, label: 'Width (m)' },
    height: { value: 2.2, min: 1.6, max: 4, step: 0.1, label: 'Eaves height (m)' },
  },
  build(p, { h = 0.1 } = {}) {
    const L = p.length / 2, W = p.width / 2, H = p.height, t = Math.max(h, 0.05);
    const brick = { material: 'brick', color: [0.62, 0.32, 0.24] };
    const wood = { material: 'pine', color: [0.85, 0.85, 0.8] };
    const glass = { material: 'glass', color: [0.82, 0.9, 0.92] };
    const prims = [
      // the sill, the glass walls on it (a door gap at the front), the gable ends
      { shape: 'box', min: [-L, 0, -W], max: [L, 0.4, -W + t], ...brick },
      { shape: 'box', min: [-L, 0, W - t], max: [L, 0.4, W], ...brick },
      { shape: 'box', min: [-L, 0, -W], max: [-L + t, 0.4, W], ...brick },
      { shape: 'box', min: [L - t, 0, -W], max: [L, 0.4, W], ...brick },
      { shape: 'box', min: [-L, 0.4, -W], max: [L, H, -W + t], ...glass },
      { shape: 'box', min: [-L, 0.4, W - t], max: [L, H, W], ...glass },
      { shape: 'box', min: [-L, 0.4, -W], max: [-L + t, H, W], ...glass },
      { shape: 'box', min: [L - t, 0.4, -W], max: [L, H, -0.4], ...glass },
      { shape: 'box', min: [L - t, 0.4, 0.4], max: [L, H, W], ...glass },
      // the roof: two slopes of glass (a gable of panes) on the ridge
      { shape: 'gable', x0: -L, x1: L, y0: H, half: W, rise: 0.9, shell: t * 1.05, ...glass },
      // the beds: soil and crops
      { shape: 'box', min: [-L + 0.3, 0, -W + 0.3], max: [L - 0.3, 0.2, -0.3], material: 'soil', color: [0.3, 0.22, 0.15] },
      { shape: 'box', min: [-L + 0.3, 0.2, -W + 0.3], max: [L - 0.3, 0.5, -0.3], material: 'grass', color: [0.3, 0.55, 0.22] },
    ];
    // the frame: corner posts and a rafter every metre
    for (const x of [-L, L - t]) for (const z of [-W, W - t]) prims.push({ shape: 'box', min: [x, 0.4, z], max: [x + t, H, z + t], ...wood });
    return { prims };
  },
};
