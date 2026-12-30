// FEAT-464 (WP-LODBAKE): the full mesh's detail baked into the ladder's lighter rungs (objects/lodBake.js: normal,
// height+AO+roughness, colour with the edge decals' wear, in an atlas on uv1 / TEXCOORD_1), the rung's look by its
// place in the ladder (parallax near, the normal map mid, baked far: render/lodDetail.js, render/tslLodBake.js), and
// the walls' brick by distance (render/pbr.js, render/groundBlend.js wallPomDepth, wallPomFade).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { normalizeBake, normalizeLod, simplifyMesh } from '../src/objects/lod.js';
import { LOD_BAKE, rungLook, rungSize, withAtlas, bakeRung, bakedFiles, isBakeFile, traceRay, highDecals } from '../src/objects/lodBake.js';
import { primitive, VERTEX_ARRAYS } from '../src/objects/design.js';
import { writeGlb } from '../src/objects/glb.js';
import { readGlbMesh, readGlb } from '../src/objects/glbRead.js';
import { optimizeGlb, glbEligible } from '../src/objects/meshOpt.js';
import { TriGrid } from '../src/objects/meshQuery.js';
import { WALL_POM, wallPomDepth, wallPomFade } from '../src/render/groundBlend.js';
import { lodBakePatch, bakeUniforms, rungBake, LOD_LOOK } from '../src/render/lodDetail.js';
import { wantsBake } from '../scripts/optimizeModels.mjs';

const rules = (n) => JSON.parse(fs.readFileSync(new URL(`../src/files/rules/${n}.json`, import.meta.url), 'utf8'));
const MP = rules('modelPipeline');

test('the rules: lodBake.json read as the code reads it', () => {
  const R = rules('lodBake');
  assert.deepEqual(LOD_BAKE, R);
  assert.ok(R.bake.size.length >= 2 && R.bake.size.every((s) => s >= 16 && (s & (s - 1)) === 0), 'sizes powers of two');
  assert.ok(R.bake.cageOffset > 0 && R.bake.rayDistance > R.bake.cageOffset);
  assert.ok(R.look.rungs.length >= 2 && R.look.rungs[0].mode === 'pom');
  assert.ok(R.walls.near < R.walls.far && R.patterns.near < R.patterns.far);
  assert.equal(R.stage.distances.length, 3);
});

test('a rung\'s look by its place: parallax on the first, the normal map mid, baked on the last and on a billboard', () => {
  assert.equal(rungLook(1, 3).mode, 'pom');
  assert.ok(rungLook(1, 3).steps > 0);
  assert.equal(rungLook(2, 3).mode, 'normal');
  assert.equal(rungLook(3, 3).mode, 'baked');
  assert.equal(rungLook(1, 2).mode, 'pom');
  assert.equal(rungLook(2, 2).mode, 'baked');
  assert.equal(rungLook(1, 3, 'billboard').mode, 'baked');
  assert.equal(rungSize(1), LOD_BAKE.bake.size[0]);
  assert.equal(rungSize(9), LOD_BAKE.bake.size.at(-1));
  assert.equal(rungSize(1, 'billboard'), LOD_BAKE.bake.billboard);
});

test('a level\'s bake record cleaned: kept with the ladder, null when a file is missing or named oddly', () => {
  const b = { size: 256, normal: 'lod1.normal.png', orh: 'lod1.orh.png', color: 'lod1.color.png', uvScale: 1.8, height: 0.02 };
  assert.deepEqual(normalizeBake(b), b);
  assert.equal(normalizeBake({ ...b, normal: '../x.png' }), null);
  assert.equal(normalizeBake({ ...b, orh: null }), null);
  assert.equal(normalizeBake(null), null);
  assert.equal(normalizeBake({ ...b, cutout: 1 }).cutout, true);
  const L = normalizeLod({ thresholds: [80, 20], levels: [{ file: 'lod1.glb', triangles: 50, bake: b }, { file: 'lod2.glb', triangles: 10 }] });
  assert.deepEqual(L.levels[0].bake, b);
  assert.equal(L.levels[1].bake, undefined);
  assert.ok(isBakeFile('lod2.orh.png') && isBakeFile('LOD1.color.png') && !isBakeFile('object.glb') && !isBakeFile('lod1.glb') && !isBakeFile('thumb.webp'));
});

test('the atlas: a second uv (uv1) in [0, 1], the rung\'s own uv kept, metres a uv unit', () => {
  const box = primitive('box', { size: 1, detail: 0.25 });
  const A = withAtlas(box);
  const n = A.pos.length / 3;
  assert.equal(A.uv1.length, n * 2);
  assert.ok(A.uv1.every((v) => v >= -1e-6 && v <= 1 + 1e-6));
  if (box.uv) assert.equal(A.uv.length, n * 2, 'the rung\'s own uv carried to the split vertices');
  assert.ok(A.uvScale > 1, `a 1 m box's six faces in one unit: more than 1 m a unit (${A.uvScale})`);
  assert.ok(VERTEX_ARRAYS.some(([k, c]) => k === 'uv1' && c === 2), 'uv1 a vertex array the mesh tools carry');
});

test('uv1 written as TEXCOORD_1, read back, and kept through the optimiser', () => {
  const A = withAtlas(primitive('box', { size: 1, detail: 0.25 }));
  const bytes = writeGlb(A, { name: 'rung', crease: 40 });
  const G = readGlb(bytes);
  assert.ok('TEXCOORD_1' in G.json.meshes[0].primitives[0].attributes);
  const back = readGlbMesh(bytes);
  assert.ok(back.uv1, 'read as uv1');
  assert.equal(glbEligible(bytes), null, 'a TEXCOORD_1 the optimiser knows');
  const r = optimizeGlb(bytes, MP);
  assert.ok(!r.skipped, r.skipped);
  assert.equal(r.quant.TEXCOORD_1, 'unorm16');
  const q = readGlbMesh(r.bytes);
  assert.ok(q.uv1 && q.uv1.length === (q.pos.length / 3) * 2);
  assert.ok(q.uv1.every((v) => v >= -1e-3 && v <= 1 + 1e-3));
});

test('the ray march: a ray onto a plane stops at it, a ray away from it does not', () => {
  const plane = primitive('box', { size: 2, detail: 0.25 });
  const G = new TriGrid(plane.pos, plane.idx);
  const hit = {};
  const t = traceRay(G, 0, 3, 0, 0, -1, 0, 5, 1e-4, 64, hit);
  assert.ok(Math.abs(t - 2) < 0.01, `hit the top at 2 m (${t})`);
  assert.equal(traceRay(G, 0, 3, 0, 0, 1, 0, 5, 1e-4, 64, hit), -1);
});

test('a rung baked: its maps the size asked, flat where the full mesh is the rung, its relief where it is not', () => {
  const high = primitive('sphere', { size: 1, detail: 0.6 });
  const rung = simplifyMesh(high, 0.15);
  const B = bakeRung(high, rung, { size: 64 });
  for (const k of ['normal', 'orh', 'color']) assert.equal(B.images[k].length, 64 * 64 * 4, k);
  assert.ok(B.height > 0 && B.uvScale > 0);
  assert.ok(B.mesh.uv1, 'the rung drawn with its atlas');
  // the rung's faceted surface against the round one: the normals tilted somewhere, the heights not all 0.5
  let tilted = 0, raised = 0;
  for (let i = 0; i < 64 * 64; i++) {
    if (Math.abs(B.images.normal[i * 4] - 128) > 6 || Math.abs(B.images.normal[i * 4 + 1] - 128) > 6) tilted++;
    if (Math.abs(B.images.orh[i * 4 + 2] - 128) > 4) raised++;
  }
  assert.ok(tilted > 50, `normals tilted (${tilted})`);
  assert.ok(raised > 50, `heights off the rung (${raised})`);
  // a box onto itself: nothing to add, the normal map flat
  const box = primitive('box', { size: 1, detail: 0.25 });
  const F = bakeRung(box, box, { size: 32 });
  let off = 0;
  for (let i = 0; i < 32 * 32; i++) if (Math.abs(F.images.normal[i * 4] - 128) > 8 || Math.abs(F.images.normal[i * 4 + 1] - 128) > 8) off++;
  assert.ok(off < 32 * 32 * 0.05, `a box onto itself nearly flat (${off} texels off)`);
});

test('the edge decals baked into a rung\'s colour (A: the wear) when its part has an edge-decal layer', () => {
  const high = primitive('box', { size: 1, detail: 0.25 });
  const part = {
    name: 'object / Boards', color: '#a87b4f',
    layers: [{ id: 'edge-wornWood', kind: 'edgeDecal', on: true, color: '#e6d2b0', opacity: 0.85, mask: { src: 'edge' }, edge: { angle: 35, density: 1, seed: 3, width: 0.05 } }],
  };
  high.regions = (high.regions?.length ? high.regions : [{}]).map((r) => ({ ...r, name: part.name, color: part.color }));
  const S = highDecals(high, [part]);
  assert.ok(S && S.idx.length > 0, 'the strips along its edges');
  const B = bakeRung(high, high, { size: 64, parts: [part] });
  let worn = 0;
  for (let i = 0; i < 64 * 64; i++) if (B.images.color[i * 4 + 3] > 0) worn++;
  assert.ok(worn > 0, 'some texels worn');
  assert.equal(highDecals(high, null), null, 'no layers: nothing baked in');
});

test('the baked maps as PNGs beside the rung\'s file, and its record', async () => {
  const high = primitive('sphere', { size: 1, detail: 0.4 });
  const B = bakeRung(high, simplifyMesh(high, 0.3), { size: 32 });
  const { files, bake } = await bakedFiles('lod1.glb', B);
  assert.deepEqual(files.map((f) => f.name), ['lod1.normal.png', 'lod1.orh.png', 'lod1.color.png']);
  for (const f of files) assert.deepEqual([...f.data.slice(1, 4)].map((c) => String.fromCharCode(c)).join(''), 'PNG');
  assert.deepEqual(normalizeBake(bake), bake);
});

test('the rung\'s material: its patch and uniforms by its place', () => {
  const entry = { lod: normalizeLod({ thresholds: [80, 20], levels: [
    { file: 'lod1.glb', triangles: 50, bake: { size: 256, normal: 'lod1.normal.png', orh: 'lod1.orh.png', color: 'lod1.color.png', uvScale: 2, height: 0.02 } },
    { file: 'lod2.glb', triangles: 10, bake: { size: 256, normal: 'lod2.normal.png', orh: 'lod2.orh.png', color: 'lod2.color.png', uvScale: 2, height: 0.02 } },
  ] }) };
  assert.equal(rungBake(entry, 0), null, 'the full mesh: nothing baked');
  assert.equal(rungBake(entry, 1).normal, 'lod1.normal.png');
  const U1 = bakeUniforms(entry, 1), U2 = bakeUniforms(entry, 2);
  assert.equal(U1.uLb.value.x, 0, 'the first rung: parallax');
  assert.ok(U1.uLb.value.y > 0);
  assert.ok(Math.abs(U1.uLb.value.z - 0.02) < 1e-9, 'depth: 2 × height over the uv scale');
  assert.equal(U2.uLb.value.x, 2, 'the last: baked');
  assert.deepEqual(LOD_LOOK, LOD_BAKE.look);
  const sh = {
    vertexShader: '#include <common>\nvoid main() {\n#include <uv_vertex>\n}',
    fragmentShader: '#include <common>\nvoid main() {\n#include <roughnessmap_fragment>\n#include <emissivemap_fragment>\n#include <aomap_fragment>\n}',
    uniforms: {},
  };
  lodBakePatch(sh);
  assert.match(sh.vertexShader, /vLbUv/);
  assert.match(sh.fragmentShader, /tLbN/);
  assert.match(sh.fragmentShader, /uLb\b/);
  assert.match(sh.fragmentShader, /lbO/);
});

test('the WebGPU path ports the patch (gpuPath.json), its node beside vpaint', () => {
  const G = rules('gpuPath');
  const e = (G.ported ?? []).find((p) => p.patch === 'lodBake');
  assert.ok(e, 'lodBake ported');
  assert.equal(e.via, 'tsl:lodbake');
  const src = fs.readFileSync(new URL('../src/render/tslMaterials.js', import.meta.url), 'utf8');
  assert.match(src, /'tsl:lodbake'/);
  assert.match(src, /lodBakeSurface/);
});

test('the walls\' brick by distance: layered near, fading to flat by far; only the layers named', () => {
  assert.ok(wallPomDepth('brick', 0.02, 0.5) > 0);
  assert.equal(wallPomDepth('plaster', 0.02, 0.5), 0);
  assert.equal(wallPomFade(0), 1);
  assert.equal(wallPomFade(WALL_POM.near), 1);
  assert.equal(wallPomFade(WALL_POM.far), 0);
  assert.equal(wallPomFade(1e4), 0);
  const mid = wallPomFade((WALL_POM.near + WALL_POM.far) / 2);
  assert.ok(mid > 0.3 && mid < 0.7);
  const pbr = fs.readFileSync(new URL('../src/render/pbr.js', import.meta.url), 'utf8');
  assert.match(pbr, /uPbrPomW/);
  const pat = fs.readFileSync(new URL('../src/render/patterns.js', import.meta.url), 'utf8');
  assert.match(pat, /uPatPomF/);
});

test('--bake: a code-made ladder wants its maps; a locked one, or one baked already (unless forced), does not', () => {
  const dir = new URL('../public/library/objects/props/containers/crate/', import.meta.url);
  const entry = JSON.parse(fs.readFileSync(new URL('entry.json', dir), 'utf8'));
  const O = { id: entry.id, dir: fileURLToPath(dir), entry };
  const bare = { ...O, entry: { ...entry, lod: { ...entry.lod, levels: entry.lod.levels.map(({ bake, ...l }) => l) } } };
  assert.equal(wantsBake(bare), true);
  assert.equal(wantsBake({ ...bare, entry: { ...bare.entry, lod: { ...bare.entry.lod, levels: bare.entry.lod.levels.map((l) => ({ ...l, locked: true })) } } }), false);
  if (entry.lod.levels.every((l) => l.bake)) {
    assert.equal(wantsBake(O), false, 'baked already');
    assert.equal(wantsBake(O, { forced: true }), true);
  }
});

test('the demo crate: its rungs\' maps baked and listed beside them (the stage, scenes/lodBake)', () => {
  const dir = new URL('../public/library/objects/props/containers/crate/', import.meta.url);
  const entry = JSON.parse(fs.readFileSync(new URL('entry.json', dir), 'utf8'));
  for (const l of entry.lod.levels) {
    const b = normalizeBake(l.bake);
    assert.ok(b, `${l.file} baked`);
    for (const n of [b.normal, b.orh, b.color]) {
      assert.ok(fs.existsSync(new URL(n, dir)), n);
      assert.ok(entry.files.some((f) => f.name === n && f.type === 'image/png'), `${n} in its files`);
    }
    assert.ok(readGlbMesh(new Uint8Array(fs.readFileSync(new URL(l.file, dir)))).uv1, `${l.file} with its atlas`);
  }
  const scene = JSON.parse(fs.readFileSync(new URL('../public/examples/scenes/lodBake/lodBake.scene.json', import.meta.url), 'utf8')).scene;
  const types = scene.objects.map((o) => o.type);
  for (const t of ['wall', 'cityBuilding', 'imported']) assert.equal(types.filter((x) => x === t).length, 3, t);
});
