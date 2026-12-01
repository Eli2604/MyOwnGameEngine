/**
 * The showcase's warm-up scene (showcase.html: the page that opens its scenes inside it, main.js
 * openPage). Loaded in the background while you look at the cards (index.html?warm=1), so the
 * programs most scenes share are compiled once, ahead (render/asyncCompile.js compiles what is
 * drawn, in the background; the figures' sculpt and textures load with it): the figures (two men
 * walking), the terrain's surface (grass, soil, a bank), water (a stream), the sky, the foliage (a
 * tree, grass tufts, flowers, stones). Small, so it builds in a few seconds and holds little memory.
 */
export function warmScene() {
  return {
    name: 'Showcase (warming up)',
    description: 'The programs the scenes share, compiled while the showcase is open.',
    world: { size: [20, 5, 16], h: 0.25, ground: 'none' },
    weather: { ambient: 16, humidity: 0.6, windSpeed: 1.5, windDir: 90, rain: 0, fog: 0, sunshine: 0.9, time: 15, season: 'summer', day: 190 },
    timeScale: 1,
    view: { camera: [15.5, 3.2, 3.5], target: [8, 1.2, 8] },
    walkStart: { p: [16, null, 8], yaw: -Math.PI / 2 },
    objects: [
      { type: 'terrain', params: { width: 20, depth: 16, base: 1.25, surface: 'grass', moisture: 0.5, areas: [{ name: 'Stream', shape: 'rectangle', x: -5, z: 0, width: 3, depth: 18, height: -1, slope: 0.6, surface: 'water', level: -0.35 }] }, x: 10, z: 8 },
      { type: 'tree', params: { species: 'oak', height: 6, crownRadius: 2, seed: 5 }, x: 13, z: 12, y: 'auto' },
      { type: 'vegetation', params: { shape: 'rectangle', width: 8, depth: 6, trees: 'none', grassTufts: 6, flowers: 2, flowerColor: 'wildflowers', stones: 3, stoneSize: 0.15, ecology: 0.3, vegSeed: 3 }, x: 12, z: 6 },
      { type: 'enemy', params: { count: 2, weapon: 'unarmed', patrol: 'route', patrolWidth: 2, patrolDepth: 8, patrolOffsetX: 0, patrolOffsetZ: 0 }, x: 11, z: 8 },
    ],
  };
}
