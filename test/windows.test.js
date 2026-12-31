import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { windowLayout, insideOutline } from '../src/sim/windowShape.js';
import { MAT } from '../src/sim/materials.js';
import { F_HIDDEN } from '../src/sim/world.js';
import { breakPane } from '../src/sim/windows.js';
import { impactSound } from '../src/audio/physics.js';

const base = { width: 1.2, height: 1.4, shape: 'rect', glass: 'float', frame: 'wood', frameWidth: 0.07, inlets: 'single', cols: 2, rows: 2, wall: 0, breakAt: -1, tint: '#dceaf0' };

test('the layout: a grid of panes between bars, a rose in sectors, a lancet pointed at the top', () => {
  const g = windowLayout({ ...base, inlets: 'grid', cols: 3, rows: 2 });
  assert.equal(g.panes.length, 6);
  assert.equal(g.bars.length, 3);
  const rose = windowLayout({ ...base, shape: 'rose', width: 2, height: 2 });
  assert.equal(rose.panes.length, 9);
  assert.equal(rose.bars.length, 8);
  const L = { ...base, shape: 'lancet', width: 1, height: 3 };
  assert.ok(insideOutline(L, 0, 2.9), 'the point of the arch');
  assert.ok(!insideOutline(L, 0.45, 2.9), 'not its top corner');
  assert.ok(insideOutline(L, 0.45, 1), 'its straight side');
  const stained = windowLayout({ ...base, glass: 'stained', inlets: 'grid', cols: 2, rows: 3 });
  assert.ok(stained.panes.every((q) => q.colour), 'stained panes have their colours');
});

// windows of each glass standing on the ground in a row, one breaking at a time
function gallery(glass, extra = {}) {
  return createSimulation({
    world: { size: [10, 4, 6], h: 0.1, ground: 'concrete' },
    weather: { windSpeed: 0 },
    objects: [{ type: 'window', params: { ...base, glass, ...extra }, x: 5, z: 3, y: 0.1 }],
  });
}

test('a window: its glass a layer of hidden, anchored voxels, its panes found', () => {
  const sim = gallery('float', { inlets: 'grid' });
  sim.step(sim.dt);
  const W = sim.world.windows[0];
  assert.equal(W.panes.length, 4);
  for (const P of W.panes) assert.ok(P.vox.length > 10, `pane voxels (${P.vox.length})`);
  const i = W.panes[0].vox[0];
  assert.equal(sim.world.mat[i], MAT.glass);
  assert.ok(sim.world.flags[i] & F_HIDDEN, 'drawn by the window renderer');
});

test('broken by its glass: float in long shards, tempered in small cubes, stained in coloured pieces, laminated crazes and stays', () => {
  const sizes = {};
  for (const glass of ['float', 'tempered', 'stained']) {
    const sim = gallery(glass);
    sim.step(sim.dt);
    const r = breakPane(sim, 0, 0, { side: 1, speed: 6 });
    const S = sim.world.shards;
    assert.ok(r.shards > 0 && S.length === r.shards);
    sizes[glass] = S.map((q) => q.size);
    assert.ok(sim.world.windows[0].panes[0].vox.every((i) => sim.world.mat[i] !== MAT.glass), `${glass}: the pane is gone`);
    if (glass === 'stained') assert.ok(S.every((q) => q.colour), 'coloured pieces');
  }
  const max = (a) => Math.max(...a), mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  assert.ok(max(sizes.float) > 0.12, `float: long shards (${max(sizes.float).toFixed(3)} m)`);
  assert.ok(max(sizes.tempered) <= 0.015, 'tempered: small cubes');
  assert.ok(sizes.tempered.length > 3 * sizes.float.length, 'tempered: many more pieces');
  assert.ok(mean(sizes.stained) < mean(sizes.float));
  // laminated
  const lam = gallery('laminated');
  lam.step(lam.dt);
  const r = breakPane(lam, 0, 0);
  assert.ok(r.crazed);
  assert.ok(!(lam.world.shards?.length), 'no shards');
  const P = lam.world.windows[0].panes[0];
  assert.ok(P.crazed && !P.broken);
  assert.ok(P.vox.every((i) => lam.world.mat[i] === MAT.glass), 'it stays in its frame');
});

test('the shards fall, bounce and come to rest on the ground; each landing heard by its size and speed', () => {
  const sim = gallery('float', { breakAt: 0.2 });
  for (let k = 0; k < 40; k++) sim.step(sim.dt);
  const S = sim.world.shards;
  assert.ok(S.length > 5);
  assert.ok(S.every((q) => q.rest), 'all lying');
  for (const q of S) assert.ok(q.p[1] < 0.2 + 0.01 && q.p[1] > 0.09, `on the floor (${q.p[1].toFixed(3)})`);
  // (the events list is drained each frame by the sound; count what the shards made in a fresh run)
  const sim2 = gallery('float', { breakAt: 0.2 });
  let n = 0, shatter = 0;
  for (let k = 0; k < 40; k++) {
    sim2.step(sim2.dt);
    for (const e of sim2.world.events) {
      if (e.type === 'impact' && e.kind === 'shard') n++;
      if (e.type === 'impact' && e.kind === 'shatter') shatter++;
    }
    sim2.world.events.length = 0;
  }
  assert.ok(shatter >= 1, 'the break heard');
  assert.ok(n > 3, `the shards landing heard (${n})`);
  // a bigger, faster shard rings louder than a small slow one
  const big = impactSound({ materials: ['glass', 'concrete'], energy: 0.5 * 0.05 * 4 ** 2, mass: 0.05, speed: 4, radius: 0.08, size: 0.16 });
  const small = impactSound({ materials: ['glass', 'concrete'], energy: 0.5 * 0.002 * 1.5 ** 2, mass: 0.002, speed: 1.5, radius: 0.005, size: 0.01 });
  assert.ok(big.db > small.db);
});

test('a blast breaks the window: its glass goes as shards, not as voxels flying', async () => {
  const { explode } = await import('../src/sim/explosions.js');
  const sim = gallery('float');
  sim.step(sim.dt);
  const fn = explode ?? null;
  if (!fn) return;
  fn(sim, [5, 0.8, 2.2], 4e5); // (a hand grenade, 0.8 m in front of it)
  for (let k = 0; k < 6; k++) sim.step(sim.dt);
  assert.ok(sim.world.windows[0].panes[0].broken, 'broken');
  assert.ok(sim.world.shards.length > 0);
  assert.ok(!(sim.world.debris ?? []).some((d) => d.mat === MAT.glass), 'no glass voxels flying');
});
