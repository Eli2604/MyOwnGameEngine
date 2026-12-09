import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pairOf, surfaceOf, combine, breakOf, resolveContact, voxelBlow, applyMarks, markGround, CONTACT, BREAK } from '../src/sim/contact.js';
import { surfaceOf as physSurface, combine as physCombine } from '../src/physics/materials.js';
import { MATERIALS, MAT } from '../src/sim/materials.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { marksStats } from '../src/sim/groundMarks.js';

const drop = (h) => Math.sqrt(2 * 9.81 * h);

test('the pair table: friction and bounce of the pair, the physics reads the same', () => {
  assert.equal(physSurface, surfaceOf);
  assert.equal(physCombine, combine);
  const ss = pairOf('steel', 'steel'), sm = pairOf('steel', 'mud');
  assert.ok(ss.restitution > 0.4 && sm.restitution < 0.15, 'steel bounces off steel, not off mud');
  assert.ok(pairOf('rubber', 'concrete').friction > 0.85, 'rubber grips concrete (the pair measured)');
  assert.ok(pairOf('steel', 'ice').friction < 0.05, 'a blade on ice');
  assert.ok(Math.abs(pairOf('glass', 'mud').shareA) < 0.01, 'on mud the mud takes the blow');
  assert.ok(pairOf('glass', 'concrete').shareA > 0.2 && pairOf('glass', 'concrete').shareA < 0.5);
  assert.equal(surfaceOf(MAT.concrete).name, 'concrete');
  assert.equal(surfaceOf('ceramic').name, 'ceramic');
});

test('how each material breaks', () => {
  for (const [m, how] of [['glass', 'shatter'], ['ceramic', 'shatter'], ['ice', 'shatter'], ['brick', 'burst'], ['concrete', 'burst'], ['stone', 'burst'], ['wood', 'splinter'], ['oak', 'splinter'], ['steel', 'dent'], ['aluminium', 'dent'], ['fabric', 'tear'], ['plaster', 'crumble'], ['soil', 'crumble'], ['rubber', 'squash'], ['water', 'none']])
    assert.equal(breakOf(m).how, how, m);
  // every voxel material has a way (by its class when not listed)
  for (const M of MATERIALS.slice(1)) assert.ok(breakOf(M.name).how, M.name);
  assert.equal(breakOf(MAT.glass).how, 'shatter');
  assert.ok(BREAK.glass.J < BREAK.brick.J && BREAK.brick.J < BREAK.stone.J);
});

test('dropped on the floors: a pane, a pot, a brick, a crate, a drum, a sandbag, ice', () => {
  const on = (thing, floor, h) => resolveContact(thing, { material: floor, mass: Infinity }, { speed: drop(h) });
  const pane = { material: 'glass', mass: 2, fragile: 2, area: 0.02 };
  const pot = { material: 'ceramic', mass: 1.5, fragile: 3, area: 0.02 };
  const brick = { material: 'brick', mass: 2.5, area: 0.02 };
  const crate = { material: 'wood', mass: 25, fragile: 2, area: 0.1 };
  const drum = { material: 'steel', mass: 15, thin: 0.01, area: 0.05 };
  const bag = { material: 'fabric', mass: 25, how: 'squash', area: 0.1 };
  const ice = { material: 'ice', mass: 3, area: 0.02 };
  // concrete: what is brittle breaks, each its own way
  assert.equal(on(pane, 'concrete', 2).a.how, 'shatter');
  assert.ok(on(pane, 'concrete', 2).a.breaks && on(pane, 'concrete', 2).a.pieces >= 6);
  assert.ok(on(pot, 'concrete', 2).a.breaks);
  assert.ok(on(ice, 'concrete', 2).a.breaks);
  assert.ok(on(brick, 'concrete', 4).a.breaks && on(brick, 'concrete', 4).a.how === 'burst');
  assert.ok(!on(brick, 'concrete', 0.5).a.breaks, 'a brick dropped from a knee holds');
  assert.ok(on(crate, 'concrete', 3).a.breaks && on(crate, 'concrete', 3).a.how === 'splinter');
  assert.ok(!on(drum, 'concrete', 3).a.breaks, 'steel does not break, it dents');
  assert.ok(!on(bag, 'concrete', 3).a.breaks);
  // mud and grass take it: nothing breaks, the ground takes a print
  for (const t of [pane, pot, ice, brick, crate]) {
    const m = on(t, 'mud', 3), g = on(t, 'grass', 3);
    assert.ok(!m.a.breaks && !g.a.breaks, t.material);
    assert.equal(m.b.mark?.kind, 'imprint');
    assert.equal(g.b.mark?.kind, 'imprint');
    assert.equal(g.b.mark.crush, 1, 'grass laid flat');
  }
  // higher drops break more pieces
  assert.ok(on(pane, 'concrete', 5).a.pieces > on(pane, 'concrete', 1.2).a.pieces);
});

test('marks on the one struck: a dent, a crack, a chip, a scrape, blood, a scorch', () => {
  const door = { material: 'steel', mass: 20, thin: 0.003, area: 0.01 };
  const r = resolveContact({ material: 'brick', mass: 2.5, area: 0.01 }, door, { speed: 8 });
  assert.equal(r.b.mark?.kind, 'dent');
  assert.ok(r.b.dent > 0.003 && r.b.dent < 0.05, `dent ${r.b.dent}`);
  assert.ok(!r.a.breaks, 'the door gives: the brick holds');
  const crack = resolveContact({ material: 'wood', mass: 25, area: 0.01 }, { material: 'glass', mass: 10, fragile: 2 }, { speed: 4 });
  assert.equal(crack.b.mark?.kind, 'crack');
  assert.ok(resolveContact({ material: 'steel', mass: 4 }, { material: 'glass', mass: 10, fragile: 2 }, { speed: 6 }).b.breaks);
  const chip = resolveContact({ material: 'steel', mass: 6, area: 0.005 }, { material: 'concrete', mass: Infinity }, { speed: 8 });
  assert.equal(chip.b.mark?.kind, 'chip');
  // (a crate is too soft to chip concrete)
  assert.notEqual(resolveContact({ material: 'wood', mass: 25 }, { material: 'concrete', mass: Infinity }, { speed: drop(1) }).b.mark?.kind, 'chip');
  const scrape = resolveContact({ material: 'steel', mass: 15, area: 0.01 }, { material: 'wood', mass: Infinity }, { speed: 1, slide: 4 });
  assert.equal(scrape.b.mark?.kind, 'scrape');
  const blood = resolveContact({ material: 'flesh', mass: 80 }, { material: 'concrete', mass: Infinity }, { speed: 6 });
  assert.equal(blood.b.mark?.kind, 'blood');
  const hot = resolveContact({ material: 'steel', mass: 1, temp: 600 }, { material: 'wood', mass: Infinity }, { speed: 3 });
  assert.equal(hot.b.mark?.kind, 'scorch');
  // what broke spent the blow: a pane bursting does not chip the floor
  assert.equal(resolveContact({ material: 'glass', mass: 2, fragile: 2 }, { material: 'concrete', mass: Infinity }, { speed: drop(4) }).b.mark, null);
  // too soft a touch: nothing
  const soft = resolveContact({ material: 'wood', mass: 1 }, { material: 'concrete', mass: Infinity }, { speed: 0.5 });
  assert.equal(soft.a.mark, null);
  assert.equal(soft.b.mark, null);
});

test('energy, force, the pair shared both ways', () => {
  const r = resolveContact({ material: 'steel', mass: 10 }, { material: 'steel', mass: 10 }, { speed: 4 });
  assert.ok(Math.abs(r.energy - 0.5 * 5 * 16) < 1e-9, 'the reduced mass');
  assert.ok(Math.abs(r.a.taken - r.b.taken) < 1e-9, 'like on like: halves');
  assert.ok(r.force > 1e4, 'a hard short blow');
  const mud = resolveContact({ material: 'steel', mass: 10 }, { material: 'mud', mass: Infinity }, { speed: 4 });
  assert.ok(mud.force < r.force && mud.contactTime > r.contactTime, 'mud spreads the blow');
  // given an energy instead of a speed
  const E = resolveContact({ material: 'brick', mass: 2.5 }, { material: 'concrete', mass: Infinity }, { energy: 100 });
  assert.equal(E.energy, 100);
});

test('a piece striking what is built: glass goes, brittle cracks, anchored holds', () => {
  const glass = MATERIALS[MAT.glass], brick = MATERIALS[MAT.brick], plaster = MATERIALS[MAT.plaster];
  assert.equal(voxelBlow(glass, 6).outcome, 'shatter');
  assert.equal(voxelBlow(glass, 4).outcome, null);
  assert.equal(voxelBlow(glass, 60, true).outcome, null);
  if (plaster.wetFail !== Infinity || plaster.brittle) {
    const c = voxelBlow(plaster, 200);
    assert.equal(c.outcome, 'crack');
    assert.ok(Math.abs(c.crack - 200 / CONTACT.voxelCrackJ) < 1e-9);
  }
  assert.equal(voxelBlow(brick, 50).outcome, brick.brittle ? 'crack' : null);
});

test('the marks into the world: a print in the mud, decals on the hard floor, budgeted', () => {
  const sim = createSimulation({ world: { size: [6, 2, 6], h: 0.2, ground: 'mud' }, weather: { ambient: 15, windSpeed: 0 }, objects: [], noFire: true });
  const w = sim.world;
  w.decals = [];
  let y = 0;
  for (let k = 0; k < w.ny; k++) if (w.mat[w.idx(15, k, 15)]) y = (k + 1) * w.h;
  const p = [3.1, y, 3.1];
  const r = resolveContact({ material: 'brick', mass: 2.5, area: 0.02 }, { material: 'mud', mass: Infinity }, { speed: drop(2) });
  const d = markGround(w, p, 0.08, r.force);
  assert.ok(d > 0.005, `a print ${d}`);
  assert.ok(marksStats(w).tiles >= 1);
  const chip = resolveContact({ material: 'steel', mass: 6, area: 0.005 }, { material: 'concrete', mass: Infinity }, { speed: 8 });
  assert.equal(applyMarks(w, chip, { point: [1, 0.4, 1], normal: [0, 1, 0] }), 1);
  assert.equal(w.decals.at(-1).kind, 'chip');
  for (let k = 0; k < 40; k++) applyMarks(w, chip, { point: [1, 0.4, 1], normal: [0, 1, 0] });
  assert.ok(w.decals.length <= CONTACT.marksPerStep, 'the budget a step');
});

test('the impact lab: the same things break on concrete and the deck, lie whole in the mud and the grass, and mark them', async () => {
  const { SCENARIOS, cloneScene } = await import('../src/scenarios.js');
  const { labState } = await import('../src/sim/impactLab.js');
  const sim = createSimulation(cloneScene(SCENARIOS.impactLab));
  const w = sim.world;
  assert.ok(sim.rigid, 'rigid bodies on');
  // (the first act only: the things dropped, before the bricks and blocks are thrown)
  while (w.time < 12) sim.step(1 / 30);
  const on = (floor, kind) => w.loose.find((o) => o.lab?.floor === floor && o.kind === kind);
  for (const k of ['pane', 'ice']) assert.equal(on('concrete', k).brokeHow, 'shatter', `${k} on concrete`);
  assert.equal(on('concrete', 'crate').brokeHow, 'splinter');
  for (const f of ['grass', 'mud']) for (const k of ['pane', 'pot', 'brick', 'ice', 'crate']) assert.ok(!on(f, k).brokeHow, `${k} whole on ${f}`);
  assert.ok(!on('concrete', 'plate').brokeHow && !on('concrete', 'sandbag').brokeHow, 'steel and a sandbag do not break');
  const S = marksStats(w);
  assert.ok(S.crushed > 20, 'the grass laid flat');
  assert.ok(S.deepest > 0.02, 'prints in the mud');
  assert.ok(w.shards.length > 20, 'the shards lie');
  assert.ok(labState(w).broken.shatter >= 2);
  assert.ok(w.events.some((e) => e.type === 'broke' && e.how === 'shatter'));
});
