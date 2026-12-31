import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { MODELS, resolveParams } from '../src/models/index.js';
import { terrainField } from '../src/world/gen/terrain/terrain.js';
import { emptyLayer, encodeLayer, decodeLayer, layerFor, layerEmpty, applyStroke } from '../src/world/gen/terrain/terrainLayer.js';
import { ivyTextureData, ivyFaceGrowth, terrainIvy, IVY_DEFAULTS, IVY_KINDS } from '../src/world/gen/terrain/ivyPaint.js';
import { extractHolds } from '../src/models/climbRock.js';
import { climbLanes } from '../src/ai/climbAI.js';
import { buildScene } from '../src/models/voxelizer.js';
import { groundSampler } from '../src/editor/terrainMode.js';

const H = 0.2;
const P = (over = {}) => resolveParams(MODELS.terrain, { width: 24, depth: 24, base: 1, surface: 'grass', areas: [], ...over });
function stroke(p, s) {
  const D = layerFor(p);
  const cells = applyStroke(D, s, groundSampler(terrainField(p, H)));
  return { p: { ...p, layer: encodeLayer(D) }, cells, D };
}

test('the ivy leaf texture: seeded, opaque, mottled greens with veins', () => {
  const a = ivyTextureData(32, 'ivy', 3);
  const b = ivyTextureData(32, 'ivy', 3);
  const c = ivyTextureData(32, 'ivy', 4);
  assert.equal(a.data.length, 32 * 32 * 4);
  assert.deepEqual(a.data, b.data, 'the same seed: the same pixels');
  assert.notDeepEqual(a.data, c.data, 'another seed: another texture');
  let green = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    assert.equal(a.data[i + 3], 255, 'opaque');
    if (a.data[i + 1] > a.data[i] && a.data[i + 1] > a.data[i + 2]) green++;
  }
  assert.ok(green > 0.6 * 32 * 32, 'mostly green');
  const h = createHash('sha256').update(a.data).digest('hex');
  assert.equal(h.length, 64);
  // the creeper has its own texture (its own seed and colours), not the ivy's
  assert.deepEqual(IVY_KINDS, ['ivy', 'creeper']);
  const creeper = ivyTextureData(32, 'creeper', 3);
  assert.notDeepEqual(creeper.data, a.data, 'creeper: its own leaf texture');
});

test('the ivy brush: paints cells, saves and loads through the layer, erase clears it', () => {
  const p0 = P();
  const { p, D } = stroke(p0, { tool: 'ivy', points: [[0, 0], [2, 0]], radius: 3, falloff: 0.4, kind: 'ivy', density: 0.8, climb: true, seed: 5 });
  assert.ok(D.ivies.length === 1 && D.ivies[0].cells > 0, 'one ivy kept');
  assert.equal(D.ivies[0].kind, 'ivy');
  assert.equal(D.ivies[0].density, 0.8);
  assert.ok(!layerEmpty(D), 'not empty');
  const L = encodeLayer(D);
  const back = decodeLayer(L);
  assert.equal(back.ivies.length, 1);
  assert.equal(back.ivies[0].kind, 'ivy');
  assert.deepEqual([...back.ivy], [...D.ivy], 'the painted cells round trip');
  // the defaults of the brush
  assert.deepEqual(IVY_DEFAULTS, { kind: 'ivy', density: 0.7, climb: true });
  // erase: cells and the ivy record go
  const { D: E } = stroke(p, { tool: 'erase', points: [[0, 0], [2, 0]], radius: 8, falloff: 0, strength: 1 });
  assert.equal(E.ivies.length, 0, 'erased: no ivy left');
  assert.ok(E.ivy.every((v) => !v), 'no painted cells left');
  assert.ok(layerEmpty(E), 'empty again');
  const L2 = encodeLayer(E);
  assert.equal(L2.i, undefined, 'an empty layer saves no ivy fields');
});

test('ivy grows on a terrain: vines routed over the ground with leaves; a steep painted cliff makes a climbable face', () => {
  const p0 = P();
  // a steep hill: 6 m up in half a metre at its rim
  const hill = stroke(p0, { tool: 'raise', points: [[0, 0]], radius: 5, strength: 6, falloff: 0.1 }).p;
  const { p } = stroke(hill, { tool: 'ivy', points: [[0, 0]], radius: 6.5, falloff: 0.2, kind: 'ivy', density: 0.8, climb: true, seed: 7 });
  const F = terrainField(p, H);
  const D = decodeLayer(p.layer);
  const ivy = terrainIvy(D, F);
  assert.ok(ivy.vines.length > 0, 'ground vines grown');
  assert.ok(ivy.vines.some((v) => v.pts.length > 2 && v.leaves.length > 0), 'vines with leaves');
  assert.equal(ivy.climbs.length, 1, 'the steep cliff made one climb face');
  const cr = ivy.climbs[0];
  assert.ok(cr.spec.w >= 1.2 && cr.spec.h >= 1.8, `a face at least 1.2 × 1.8 m: ${cr.spec.w} × ${cr.spec.h}`);
  assert.ok(cr.spec.ivy && cr.spec.ivy.kind === 'ivy', 'the face carries its ivy');
  assert.ok(Number.isFinite(cr.heading) && cr.p.every(Number.isFinite), 'placed on the terrain');
  assert.equal(cr.object, 'nature/rocks/climb-rock');
  // (the face stands at the cliff's foot and looks downhill: its front is local +z, turned by heading)
  const fx = Math.sin(cr.heading), fz = Math.cos(cr.heading);
  const hy = (x, z) => F.ground[Math.max(0, Math.min(F.nx - 1, Math.round(x / H) + F.hx)) + F.nx * Math.max(0, Math.min(F.nz - 1, Math.round(z / H) + F.hz))];
  assert.ok(hy(cr.p[0] - fx * 0.7, cr.p[2] - fz * 0.7) > hy(cr.p[0] + fx * 0.7, cr.p[2] + fz * 0.7) + 0.5, 'the face looks downhill');
  assert.ok(Math.abs(cr.p[1] - hy(cr.p[0] + fx * 1.0, cr.p[2] + fz * 1.0)) < 0.7, 'its foot on the ground below the cliff, not at the hill top');
  // the terrain's build emits them: vines and climbRocks
  const built = MODELS.terrain.build(p, { h: H });
  assert.ok(built.ivy?.vines?.length > 0, 'build gives ivy vines');
  assert.equal(built.climbRocks?.length, 1, 'build gives the climb face');
  assert.ok(built.climbRocks[0].p && typeof built.climbRocks[0].heading === 'number');
  // holds on the face, and a way up it (the existing climbing logic)
  const holds = extractHolds(cr.spec).holds;
  assert.ok(holds.length > 0, 'holds on the ivy cliff');
  const rec = { spec: cr.spec, origin: [0, 0, 0], heading: 0, R: [1, 0, 0, 0, 1, 0, 0, 0, 1] };
  const lanes = climbLanes(rec);
  assert.ok(lanes.some((l) => l.ok), 'a lane up the ivy cliff');
  // climb: false: no climb face
  const noClimb = stroke(hill, { tool: 'ivy', points: [[0, 0]], radius: 6.5, falloff: 0.2, climb: false, seed: 7 });
  assert.equal(terrainIvy(decodeLayer(noClimb.p.layer), terrainField(noClimb.p, H)).climbs.length, 0, 'climb off: no rock face');
  // the face's own ivy growth: vines up the face with leaves, on its front
  const g = ivyFaceGrowth(cr.spec, cr.spec.ivy);
  assert.ok(g.vines.length > 0 && g.leaves.length > 0, 'ivy on the climb face');
  assert.ok(g.vines.some((v) => v.pts.length > 3), 'its vines climb up');
  assert.ok(g.leaves.every((l) => l.n[2] > 0.5), 'leaves on the face’s outward side');
  // a creeper face keeps its kind (its own leaf texture in the renderer)
  const cr2 = { ...cr.spec, ivy: { ...cr.spec.ivy, kind: 'creeper' } };
  const cp = stroke(hill, { tool: 'ivy', points: [[0, 0]], radius: 6.5, falloff: 0.2, kind: 'creeper', climb: true, seed: 7 });
  assert.equal(terrainIvy(decodeLayer(cp.p.layer), terrainField(cp.p, H)).climbs[0].spec.ivy.kind, 'creeper');
  assert.ok(ivyFaceGrowth(cr2, cr2.ivy).leaves.length > 0);
  // in a built world: the vines in the world's frame, the face placed at its point of the terrain
  const { world: w } = buildScene({ world: { size: [24, 6, 24], h: H }, weather: { ambient: 15 }, objects: [{ type: 'terrain', x: 12, z: 12, params: p }] });
  assert.ok(w.ivy?.vines?.length > 0, 'vines in the world');
  assert.ok(w.ivy.vines.every((v) => v.pts.every((q) => q.slice(0, 6).every(Number.isFinite))), 'world points finite');
  assert.equal(w.climbRocks?.length, 1, 'the climb face in the world');
  const rock = w.climbRocks[0];
  assert.ok(rock.origin.every(Number.isFinite) && rock.origin[1] > 1, 'placed at the terrain’s height, not at its origin');
  assert.equal(rock.spec.ivy.kind, 'ivy');
  assert.ok(rock.R.length === 9 && rock.R.every(Number.isFinite), 'its turn in R');
});
