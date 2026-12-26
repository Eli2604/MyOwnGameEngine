import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildWorld } from '../src/sim/createSimulation.js';
import { MAT } from '../src/sim/materials.js';
import { castSpell, stepMagic, SPELLS } from '../src/ai/magic.js';
import { DISCIPLINES, knows } from '../src/ai/skills.js';
import { PASS, planPass, passDrag, inPass, roundThrough, breakPass, planThrough, clearPass, localOf } from '../src/sim/passThrough.js';
import { passable } from '../src/sim/undergrowth.js';
import { groundAt } from '../src/sim/ground.js';
import { pathTo } from '../src/sim/nav.js';
import { dispelAt } from '../src/ai/zoneMagic.js';
import { readFileSync } from 'node:fs';
import { SPELL_ORDER } from '../src/player/walk.js';

// sim/passThrough.js (PLAN3 ER): a doorway of a wall made fluid for a while.

/** A flat concrete court (h 0.25) with a wall of `mat` across it at z 10..10+thick, x 2..18, 3 m high. */
function court(mat = 'brick', thick = 0.5, o = {}) {
  const { world: w } = buildWorld({ world: { size: [20, 6, 20], h: 0.25, ground: 'concrete' } });
  let g = 0;
  for (let k = w.ny - 1; k >= 0; k--)
    if (w.mat[w.voxelAt(1, (k + 0.5) * w.h, 1)]) {
      g = k + 1;
      break;
    }
  const y = g * w.h;
  const h = w.h;
  const fill = (m, x0, x1, y0, y1, z0, z1) => {
    for (let x = Math.round(x0 / h); x < Math.round(x1 / h); x++)
      for (let z = Math.round(z0 / h); z < Math.round(z1 / h); z++)
        for (let yy = Math.round(y0 / h); yy < Math.round(y1 / h); yy++) w.setVoxel(w.idx(x, yy, z), MAT[m]);
  };
  fill(mat, o.x0 ?? 2, o.x1 ?? 18, y, y + 3, 10, 10 + thick);
  if (o.box) {
    // closed all round: a room x 2..18, z 4..10+thick (no door)
    fill(mat, 2, 2 + thick, y, y + 3, 4, 10 + thick);
    fill(mat, 18 - thick, 18, y, y + 3, 4, 10 + thick);
    fill(mat, 2, 18, y, y + 3, 4, 4 + thick);
  }
  w.rebuildLists?.();
  w.updateDerived?.();
  w.time = 0;
  w.events = [];
  w.enemies = [];
  return { w, y };
}
const hostOf = (w, extra = {}) => ({ world: w, solid: (x, yy, z) => { const i = w.voxelAt(x, yy, z); return i >= 0 && w.mat[i] !== 0; }, ignite: () => 0, casters: () => w.enemies, player: () => null, ...extra });
const mage = (y, o = {}) => ({ p: [10, y, 8], yaw: 0, focus: 100, magicSkill: 0.5, name: 'Magus', ...o }); // (facing +z: the wall 2 m ahead)
const run = (H, s, dt = 0.05) => {
  for (let t = 0; t < s; t += dt) {
    H.world.time += dt;
    stepMagic(H, dt);
  }
};

test('a node of the Magic branch; a spell with its cost and cooldown; cast by the player too', () => {
  const N = DISCIPLINES.magic.nodes.passThrough;
  assert.ok(N, 'the node');
  assert.deepEqual(N.acts, ['passThrough']);
  assert.ok(SPELLS.passThrough.cost > 0 && SPELLS.passThrough.cooldown > 0);
  assert.equal(knows({ skills: ['gust'] }, 'passThrough'), false);
  assert.equal(knows({ skills: ['ward', 'blink', 'passThrough'] }, 'passThrough'), true);
  assert.ok(SPELL_ORDER.includes('passThrough'), 'in the player’s spells (U)');
  // (the spell hall's film, its scene file's: cast at the stone wall's south face)
  const film = JSON.parse(readFileSync(new URL('../public/examples/scenes/spellHall/spellHall.scene.json', import.meta.url), 'utf8')).scene.film;
  const B = film.beats.find((b) => b.id === 'spell:passThrough');
  assert.ok(B, 'in the spell hall’s film');
  const cast = B.cues.flatMap((c) => c.do).find((a) => a.act === 'cast' && a.spell === 'passThrough');
  assert.deepEqual([cast.at.x, cast.at.z], [6, 4.77], 'cast in the spell hall at the stone wall');
});

test('cast on a brick wall: a doorway through its thickness turns fluid; walkers, the ground and the nav see an opening; it sets again', () => {
  const { w, y } = court('brick', 0.5);
  const H = hostOf(w);
  const m = mage(y);
  const before = pathTo(w, 'man', [10, y, 8], [10, y, 12.5]);
  const r = castSpell(H, m, 'passThrough', { at: [10, y + 1.2, 10] });
  assert.ok(r.ok, r.why);
  const A = w.passAreas[0];
  assert.equal(A.kind, 'wall');
  assert.ok(Math.abs(A.thick - 0.5) < 1e-6, `through its thickness: ${A.thick}`);
  assert.ok(Math.abs(A.c[1] - y) < 1e-6, 'from the floor he stands on');
  assert.ok(A.tMax >= PASS.hMin, 'a man’s height');
  assert.ok(m.focus < 100 && m.focus >= 100 - 60, `cost by area and thickness: ${100 - m.focus}`);
  const mid = w.voxelAt(10, y + 1, 10.25);
  assert.ok(inPass(w, mid) && passable(w, mid), 'a walker’s rule');
  assert.equal(w.mat[mid], MAT.brick, 'its material unchanged (it holds its load)');
  // (a walker's floor in the doorway: the court's, not the wall's voxels)
  assert.ok(Math.abs(groundAt(w, 10, 10.25, { from: y + 0.5, through: 'plants' }).y - y) < 1e-6, 'no floor in it');
  const after = pathTo(w, 'man', [10, y, 8], [10, y, 12.5]);
  assert.ok(after && !after.partial, 'a path');
  assert.ok(after.cost < (before?.cost ?? Infinity) - 4, `through it, not round: ${after.cost.toFixed(1)} vs ${before?.cost?.toFixed(1)}`);
  // a walker wades: slowed in it, not outside it
  assert.ok(passDrag(w, [10, y, 10.25]) < 0.5);
  assert.equal(passDrag(w, [10, y, 8]), 1);
  // its time: 14 s × (0.6 + 0.8 × 0.5) = 14 s, then it sets
  const dur = PASS.dur * (0.6 + 0.8 * 0.5);
  run(H, dur);
  assert.ok(w.passCells, 'still open');
  run(H, PASS.fadeIn + PASS.setT + 0.6);
  assert.equal(w.passCells, null, 'set again');
  assert.equal(passable(w, mid), false);
  assert.ok(w.events.some((e) => e.type === 'passSet'));
  const again = pathTo(w, 'man', [10, y, 8], [10, y, 12.5]);
  assert.ok(!again || again.partial || again.cost > after.cost + 4, 'the way through gone');
});

test('not through metal; too thick: not; its cost grows with the doorway and the wall', () => {
  const steel = court('steel', 0.5);
  const q = castSpell(hostOf(steel.w), mage(steel.y), 'passThrough', { at: [10, steel.y + 1.2, 10] });
  assert.equal(q.ok, false);
  assert.match(q.why, /metal/);
  const thick = court('stone', 2.4);
  assert.match(castSpell(hostOf(thick.w), mage(thick.y), 'passThrough', { at: [10, thick.y + 1.2, 10] }).why, /thick/);
  const a = court('stone', 0.5), b = court('stone', 1.0);
  const eye = (y) => [10, y + 1.5, 8];
  const pa = planPass(a.w, eye(a.y), [0, -0.1, 1], { r: 0.6, floor: a.y });
  const pb = planPass(b.w, eye(b.y), [0, -0.1, 1], { r: 0.6, floor: b.y });
  const pw = planPass(a.w, eye(a.y), [0, -0.1, 1], { r: 1.0, floor: a.y });
  assert.ok(pa.ok && pb.ok && pw.ok);
  assert.ok(pb.cost > pa.cost, 'thicker: dearer');
  assert.ok(pw.cost > pa.cost, 'wider: dearer');
});

test('a man walking into it: rings where he goes in, the faces pushed in round him, slowed; set with him in it: out the nearer side; broken: hurt', () => {
  const { w, y } = court('brick', 0.5);
  const H = hostOf(w);
  const m = mage(y);
  const e = { p: [10, y, 9.6], name: 'Bo', health: 100 };
  w.enemies.push(e);
  assert.ok(castSpell(H, m, 'passThrough', { at: [10, y + 1.2, 10] }).ok);
  const A = w.passAreas[0];
  run(H, 0.7);
  // he walks in: 0.3 m into the wall
  for (let k = 0; k < 10; k++) {
    e.p[2] += 0.07;
    w.time += 0.05;
    stepMagic(H, 0.05);
  }
  assert.ok(A.ripples.length >= 1, 'a ring where he went in');
  assert.ok(A.ripples.some((R) => R.face === 1), 'on the face he went in by');
  assert.ok(A.dents.length >= 1, 'the face pushed in round him');
  assert.ok(w.events.some((x) => x.type === 'passEnter'));
  // inside, nearer the far side when it sets: out on the far side
  e.p[2] = 10.4;
  w.time = A.until + PASS.setT + 0.01;
  stepMagic(H, 0.05);
  assert.ok(e.p[2] > 10.5 + PASS.bodyR - 1e-6, `pushed out the far side: z ${e.p[2].toFixed(2)}`);
  assert.equal(e.health, 100, 'not hurt (its time)');
  // a second, broken (a dispel) with a man in it: he is hurt
  w.time += 10;
  m.spellReady = {};
  m.focus = 100;
  assert.ok(castSpell(H, m, 'passThrough', { at: [10, y + 1.2, 10] }).ok);
  run(H, 0.7);
  e.p = [10, y, 10.1];
  stepMagic(H, 0.01);
  const hurt = [];
  H.hurt = (b, hp) => hurt.push([b, hp]);
  const c = { p: [10, y, 6], focus: 100, name: 'Their mage', skills: ['ward', 'dispel'] };
  assert.ok(castSpell(H, c, 'dispel', { at: [10, y + 1, 10] }).ok, 'dispelled');
  run(H, PASS.setT + 0.5);
  assert.equal(hurt.length, 1);
  assert.equal(hurt[0][1], PASS.hurt);
  assert.ok(e.p[2] < 10 - PASS.bodyR + 1e-6, 'and out the nearer side');
});

test('a round goes through it as through water (slowed); a thrown thing is slowed and goes on', async () => {
  const { w, y } = court('brick', 0.5);
  const H = hostOf(w);
  assert.ok(castSpell(H, mage(y), 'passThrough', { at: [10, y + 1.2, 10] }).ok);
  run(H, 0.7);
  const fl = roundThrough(w, [10, y + 1.2, 6], [0, 0, 1], 10);
  assert.ok(fl, 'its stretch');
  assert.ok(Math.abs(fl.t - 4) < 0.01 && Math.abs(fl.len - 0.5) < 0.01, `in at 4 m, 0.5 m of it: ${fl.t}, ${fl.len}`);
  assert.equal(roundThrough(w, [4, y + 1.2, 6], [0, 0, 1], 10), null, 'beside it: the wall');
  const { shoot } = await import('../src/sim/wounds.js');
  const sim = { world: w, rand: () => 0.5 };
  w.tracers = [];
  w.playerHits = [];
  const R = shoot(sim, [10, y + 1.2, 6], [0, 0, 1], { weapon: 'rifle', range: 12 });
  assert.ok(R?.fluid && R.through, 'through');
  const A = w.passAreas[0];
  assert.ok(A.ripples.filter((r) => r.face === 1).length >= 1 && A.ripples.some((r) => r.face === -1), 'a ring in and a ring out');
  // a stone thrown at it (sim/explosions.js)
  const { stepProjectiles: stepExplosions } = await import('../src/sim/explosions.js');
  if (stepExplosions) {
    w.projectiles = [{ type: 'stone', p: [10, y + 1.2, 9], v: [0, 1, 8], age: 0 }];
    for (let k = 0; k < 20; k++) stepExplosions({ world: w, rand: () => 0.5 }, 0.02);
    const g = w.projectiles[0];
    assert.ok(g && g.p[2] > 10.5, `on through: z ${g?.p[2].toFixed(2)}`);
    assert.ok(Math.hypot(...g.v) < 8, 'slowed');
  }
});

test('the AI: a wall in his way, the way round long or none: planThrough finds where to cast; his path then goes through it', () => {
  const { w, y } = court('brick', 0.5, { box: true });
  // shut in: no way out of the room at all
  const none = pathTo(w, 'man', [10, y, 7], [10, y, 13]);
  assert.ok(!none || none.partial, 'shut in');
  const P = planThrough(w, [10, y, 8], [10, y, 13]);
  assert.ok(P, 'a wall to cast through');
  assert.ok(Math.abs(P.at[2] - 10) < 0.05 && P.thick === 0.5);
  const H = hostOf(w);
  const m = mage(y, { skills: ['ward', 'blink', 'passThrough'] });
  assert.ok(castSpell(H, m, 'passThrough', { at: P.at }).ok);
  const way = pathTo(w, 'man', [10, y, 7], [10, y, 13]);
  assert.ok(way && !way.partial, 'out through it');
  assert.ok(way.pts.some((p) => p[2] > 9.9 && p[2] < 10.6 && Math.abs(p[0] - 10) < 0.7) || way.cost < 7, 'by the doorway');
  clearPass(w);
  assert.equal(w.passCells, null);
  assert.equal(breakPass(w, [10, y, 10], 5), null);
  void dispelAt;
  void localOf;
});
