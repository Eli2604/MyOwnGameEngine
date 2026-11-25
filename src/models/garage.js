/**
 * A single garage: block walls, a flat concrete roof, an up-and-over steel door at its front
 * (+x), shut or open. Shut, it is a closed room: a car's exhaust left running in it fills it
 * (sim/exhaust.js: the heat, the fumes and the steam build up, the oxygen goes down).
 */
export default {
  label: 'Garage',
  params: {
    length: { value: 6, min: 4, max: 10, step: 0.1, label: 'Length (m, back wall to door)' },
    width: { value: 3.2, min: 2.6, max: 7, step: 0.1, label: 'Width (m)' },
    height: { value: 2.6, min: 2.2, max: 4, step: 0.1, label: 'Height (m)' },
    door: { value: 'shut', options: ['shut', 'open'], label: 'Its door' },
    doorColor: { value: '#8c9299', color: true, label: 'Door colour' },
  },
  build(p, { h = 0.1 } = {}) {
    const L = p.length, W = p.width, H = p.height;
    const t = Math.max(h, 0.2);
    const block = { material: 'concrete', color: [0.7, 0.69, 0.66], variation: 0.04 };
    const prims = [
      // the back wall and the sides
      { shape: 'box', min: [-L / 2, 0, -W / 2], max: [-L / 2 + t, H, W / 2], ...block },
      { shape: 'box', min: [-L / 2, 0, -W / 2], max: [L / 2, H, -W / 2 + t], ...block },
      { shape: 'box', min: [-L / 2, 0, W / 2 - t], max: [L / 2, H, W / 2], ...block },
      // the roof, a little over the walls; the lintel over the door
      { shape: 'box', min: [-L / 2 - 0.1, H, -W / 2 - 0.1], max: [L / 2 + 0.1, H + t, W / 2 + 0.1], ...block },
      { shape: 'box', min: [L / 2 - t, 2.05, -W / 2], max: [L / 2, H, W / 2], ...block },
    ];
    const hexRgb = (s) => [1, 3, 5].map((k) => parseInt(String(s).slice(k, k + 2), 16) / 255);
    const steel = { material: 'steel', color: hexRgb(p.doorColor), variation: 0.02, density: Math.min(1, 0.0012 / h) };
    if (p.door === 'shut') prims.push({ shape: 'box', min: [L / 2 - t, 0, -W / 2 + t], max: [L / 2, 2.05, W / 2 - t], ...steel });
    // open: swung up under the roof
    else prims.push({ shape: 'box', min: [L / 2 - 2.1, 2.05 - t, -W / 2 + t], max: [L / 2 - t, 2.05, W / 2 - t], ...steel });
    return { prims };
  },
};
