import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scatter, patchInside, VEG_PARAMS, hasVegetation } from '../src/models/vegetation.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { MAT } from '../src/sim/materials.js';
import { shadeOf, stepGroundCover, bigWeb, MUSHROOM_KINDS, FLOWER_KINDS, GRASS_KINDS } from '../src/sim/groundCover.js';
import { stepWebs } from '../src/sim/webs.js';
import { brushThrough } from '../src/sim/undergrowth.js';
import { webGeometry } from '../src/render/webs.js';

const inside = patchInside({ shape: 'rectangle', width: 20, depth: 20 });
const box = [-10, -10, 10, 10];
const at = (x, z) => ({ x, z });
const cover = (v) => scatter({ vegSeed: 2, ...v }, inside, box, at).find((o) => o.type === 'groundCover');
const types = (gc) => [0, 1, 2].map((t) => gc?.params.points.filter((p) => p[2] === t).length ?? 0);

test('ground cover: the vegetation’s params put down mushrooms, grass and wildflowers, each by its own density, in any mix', () => {
  for (const k of ['mushrooms', 'mushroomKind', 'grassTufts', 'deadWood', 'webs', 'ecology']) assert.ok(VEG_PARAMS[k], k);
  assert.ok(VEG_PARAMS.flowerColor.options.includes('wildflowers'));
  assert.ok(hasVegetation({ trees: 'none', mushrooms: 1 }) && hasVegetation({ trees: 'none', grassTufts: 1 }));
  const m = types(cover({ trees: 'none', mushrooms: 1 }));
  assert.ok(Math.abs(m[0] - 400) < 20 && m[1] === 0 && m[2] === 0, `mushrooms only: ${m}`);
  const g = types(cover({ trees: 'none', grassTufts: 2 }));
  assert.ok(g[0] === 0 && Math.abs(g[1] - 800) < 30 && g[2] === 0, `grass only: ${g}`);
  const f = types(cover({ trees: 'none', flowers: 0.5, flowerColor: 'wildflowers' }));
  assert.ok(f[0] === 0 && f[1] === 0 && Math.abs(f[2] - 200) < 15, `wildflowers only: ${f}`);
  const all = types(cover({ trees: 'none', mushrooms: 0.5, grassTufts: 1, flowers: 1, flowerColor: 'wildflowers' }));
  assert.ok(all.every((n) => n > 150), `all three: ${all}`);
  // flowers of a colour stay a flower bed; nothing set, no ground cover
  assert.equal(cover({ trees: 'none', flowers: 1, flowerColor: 'red' }), undefined);
  assert.equal(cover({ trees: 'none', stones: 1 }), undefined);
  // dead wood: logs and stumps
  const dw = scatter({ trees: 'none', deadWood: 5, vegSeed: 2 }, inside, box, at).filter((o) => o.type === 'deadWood');
  assert.ok(dw.length > 12 && dw.some((o) => o.params.kind === 'stump') && dw.some((o) => o.params.kind === 'log'));
  // the same each time
  assert.deepEqual(cover({ trees: 'none', mushrooms: 0.5, grassTufts: 1 }), cover({ trees: 'none', mushrooms: 0.5, grassTufts: 1 }));
});

/** A small wood: a stand of trees over the west half, the east half open; dead wood under the trees; ground cover over all of it. */
let wood = null;
function woodScene() {
  if (wood) return wood;
  const trees = [[3, 3], [6.5, 4], [3.5, 8], [7, 9], [4.5, 12.5], [8, 13]].map(([x, z], k) => ({ type: 'tree', params: { species: k % 2 ? 'pine' : 'oak', height: 6.5, crownRadius: 2.6, seed: k + 1 }, x, z, y: 'auto' }));
  const shrubs = [[9, 6], [2, 10.5]].map(([x, z], k) => ({ type: 'tree', params: { species: 'shrub', height: 1.6, crownRadius: 0.9, seed: 20 + k }, x, z, y: 'auto' }));
  wood = createSimulation({
    world: { size: [24, 10, 16], h: 0.25, ground: 'soil' },
    weather: { windSpeed: 1, humidity: 0.85, ambient: 14 },
    objects: [
      ...trees,
      ...shrubs,
      { type: 'deadWood', params: { kind: 'log', length: 3, radius: 0.2, seed: 1 }, x: 5, z: 6, y: 'auto', rotation: 30 },
      { type: 'deadWood', params: { kind: 'log', length: 2.4, radius: 0.18, seed: 2 }, x: 6, z: 11, y: 'auto', rotation: 100 },
      { type: 'deadWood', params: { kind: 'stump', length: 0.4, radius: 0.22, seed: 3 }, x: 2, z: 5, y: 'auto' },
      { type: 'vegetation', params: { shape: 'rectangle', width: 23, depth: 15, trees: 'none', mushrooms: 1, grassTufts: 2, flowers: 2, flowerColor: 'wildflowers', webs: 12, vegSeed: 5 }, x: 12, z: 8 },
    ],
    noFire: true,
  });
  return wood;
}

test('ground cover by ecology: mushrooms in the shade under the trees and on the dead wood, flowers and grass in the open', () => {
  const sim = woodScene();
  const w = sim.world;
  assert.ok(w.mushrooms.length > 50 && w.grassTufts.length > 100 && w.flowers.length > 100, `${w.mushrooms.length} mushrooms, ${w.grassTufts.length} tufts, ${w.flowers.length} flowers`);
  const shade = shadeOf(w);
  const sh = (o) => shade.cover[Math.floor(o.p[0] / w.h) + w.nx * Math.floor(o.p[2] / w.h)];
  const west = (L) => L.filter((o) => o.p[0] < 11).length / Math.max(1, L.length);
  const mean = (L) => L.reduce((s, o) => s + sh(o), 0) / Math.max(1, L.length);
  // (the candidates fell evenly over both halves)
  const mush = w.mushrooms.filter((o) => MUSHROOM_KINDS[o.k] !== 'champignon');
  assert.ok(west(mush) > 0.75, `mushrooms under the trees: ${(west(mush) * 100).toFixed(0)}% in the wood`);
  assert.ok(west(w.flowers) < 0.35, `flowers in the open: ${(west(w.flowers) * 100).toFixed(0)}% in the wood`);
  assert.ok(west(w.grassTufts) < 0.5, `grass thinning in the shade: ${(west(w.grassTufts) * 100).toFixed(0)}% in the wood`);
  assert.ok(mean(mush) > 2.5 * mean(w.flowers) && mean(mush) > 0.2, `shade over mushrooms ${mean(mush).toFixed(2)}, over flowers ${mean(w.flowers).toFixed(2)}`);
  // on the dead wood: honey fungus on its top, brackets on its sides (standing on or against deadWood voxels)
  const onWood = w.mushrooms.filter((o) => {
    for (const [dx, dy, dz] of [[0, -0.05, 0], ...(o.n ? [[-o.n[0] * 0.1, 0, -o.n[2] * 0.1]] : [])]) {
      const i = w.idx(Math.floor((o.p[0] + dx) / w.h), Math.floor((o.p[1] + dy) / w.h), Math.floor((o.p[2] + dz) / w.h));
      if (w.mat[i] === MAT.deadWood) return true;
    }
    return false;
  });
  assert.ok(onWood.length >= 5, `${onWood.length} on the dead wood`);
  assert.ok(w.mushrooms.some((o) => MUSHROOM_KINDS[o.k] === 'bracket') && w.mushrooms.some((o) => MUSHROOM_KINDS[o.k] === 'honey'), 'brackets and honey fungus on it');
  // several kinds, of each family
  assert.ok(new Set(w.mushrooms.map((o) => o.k)).size >= 4);
  assert.ok(new Set(w.flowers.map((o) => o.k)).size >= 5);
  assert.ok(new Set(w.grassTufts.map((o) => o.k)).size === GRASS_KINDS.length);
  for (const f of w.flowers) assert.ok(FLOWER_KINDS[f.k] && f.s > 0.04 && f.s < 1.3);
  // no NaN, all on the ground
  for (const L of [w.mushrooms, w.grassTufts, w.flowers]) for (const o of L) assert.ok(o.p.every(Number.isFinite) && o.p[1] >= 0.25 && Number.isFinite(o.s), JSON.stringify(o));
});

test('webs in the wood: placed by the generator with valid anchors on the branches, the ground and the dead wood; a spider in some', () => {
  const sim = woodScene();
  const w = sim.world;
  const webs = w.webs.filter((b) => b.forest);
  assert.ok(webs.length >= 8, `${webs.length} webs`);
  assert.ok(webs.some((b) => b.spider));
  const segs = w.trees.flatMap((t) => t.segs);
  const segDist = (p, a, b) => {
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const L = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2 || 1e-9;
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1] + (p[2] - a[2]) * ab[2]) / L));
    return Math.hypot(p[0] - a[0] - ab[0] * t, p[1] - a[1] - ab[1] * t, p[2] - a[2] - ab[2] * t);
  };
  for (const b of webs) {
    assert.ok(b.ok && b.anchors.length >= 3, 'anchored');
    assert.ok(b.p.every(Number.isFinite) && b.n.every(Number.isFinite) && Math.abs(Math.hypot(...b.n) - 1) < 1e-6);
    // its hub clear, low enough to walk into, each anchor on a branch or on something solid
    assert.ok(b.p[1] > 0.3 && b.p[1] < 3.6, `hub at ${b.p[1].toFixed(2)} m`);
    for (const q of b.anchors) {
      const onBranch = segs.some((s) => segDist(q.p, s.a, s.b) < s.r + 0.03);
      const i = w.idx(Math.floor(q.p[0] / w.h), Math.floor(q.p[1] / w.h), Math.floor(q.p[2] / w.h));
      assert.ok(onBranch || w.mat[i] !== 0, 'an anchor in the air');
      // in the web's plane
      const d = (q.p[0] - b.p[0]) * b.n[0] + (q.p[1] - b.p[1]) * b.n[1] + (q.p[2] - b.p[2]) * b.n[2];
      assert.ok(Math.abs(d) < 1e-6);
    }
    const g = webGeometry(b);
    assert.ok(g.pos.length > 60 && g.pos.every(Number.isFinite));
  }
  // one of its own, a giant's
  const big = bigWeb({ p: [10, 3, 8], n: [0, 0, 2], radius: 3, spider: true });
  assert.ok(big.big && Math.hypot(...big.n) === 1 && big.radials > 30 && big.turns > 40);
});

test('webs break on contact (someone walking through) and in a fire; mushrooms and flowers wilt in the heat and burn', () => {
  const sim = woodScene();
  const w = sim.world;
  const web = w.webs.find((b) => b.forest && !b.torn && !b.burnt && b.p[1] < 1.6);
  assert.ok(web, 'a low web');
  // walking through it (sim/undergrowth.js brushThrough tears what he walks into)
  const r = brushThrough(w, { p: [web.p[0], web.p[1] - 0.8, web.p[2]], speed: 1.2, source: 'test' }, 0.05);
  assert.ok(r.websTorn >= 1 && web.torn, 'torn');
  assert.ok(w.events.some((e) => e.type === 'webGone' && e.cause === 'torn'));
  // standing still beside one does not
  const other = w.webs.find((b) => b.forest && !b.torn && Math.hypot(b.p[0] - web.p[0], b.p[2] - web.p[2]) > 2);
  brushThrough(w, { p: [other.p[0] + 3, 0.25, other.p[2]], speed: 1.2 }, 0.05);
  assert.ok(!other.torn);
  // hot gas at another: burnt
  w.airT[sim.airCellAt(other.p[0], other.p[1], other.p[2])] = 400;
  stepWebs(sim, 0.1, { rh: 0.5 });
  assert.ok(other.burnt, 'burnt');
  // heat at the ground: what grows there wilts, then burns
  const m = w.mushrooms[0], f = w.flowers[0];
  const hot = (o, T) => {
    const i = w.idx(Math.floor(o.p[0] / w.h), Math.floor((o.p[1] + 0.02) / w.h), Math.floor(o.p[2] / w.h));
    w.temp[i] = T;
  };
  hot(m, 90);
  hot(f, 90);
  const v0 = w.groundCoverVersion;
  for (let k = 0; k < 40; k++) stepGroundCover(sim, 0.1);
  assert.ok(m.wilt > 0.3 && !m.gone && f.wilt > 0.3 && !f.gone, `wilted ${m.wilt.toFixed(2)} ${f.wilt.toFixed(2)}`);
  assert.ok(w.groundCoverVersion > v0, 'redrawn');
  hot(m, 500);
  for (let k = 0; k < 8; k++) stepGroundCover(sim, 0.1);
  assert.ok(m.gone, 'burnt');
  for (const o of w.mushrooms) assert.ok(Number.isFinite(o.wilt));
});
