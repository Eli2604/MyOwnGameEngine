// WP-PLACEPARTS1 (FEAT-491 stage 1; the showcase audit's C1): the church's drawn stonework, glass, furnishings and timber
// are library parts (buildings/parts/church/*, made by tools/authoring/makeChurchParts.mjs from render/church.js at
// REV, read from git as test/auditPort1.test.js reads its old models), drawn by render/church.js through
// render/fileShapes.js. Here: the files are what the maker writes from the old code; and the new drawing is the old one,
// part by part and mesh by mesh: its meshes in the same order, their materials, their vertex counts, bounds, positions
// (within the model pipeline's quantisation), normals and uv, the light through the glass and its shafts, the flames.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { oldModule } from '../scripts/creatureFigures/lib.mjs';
import { ChurchDrawing, CHURCH_PART_FILES } from '../src/render/church.js';
import { fileShapes, fileShapesReady } from '../src/render/fileShapes.js';
import { REV, CHURCH_PART_FILES as MADE, churchSpec, oldChurchDrawing, drawnPieces, checkChurchParts, fileOfPiece } from '../tools/authoring/makeChurchParts.mjs';

// (a canvas to paint on, its strokes dropped: the drawings paint their glass, so the sun through it is drawn and compared;
// node has none, and without it neither drawing lights its glass)
const ctx2d = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (t[k] = String(k).startsWith('create') ? () => ({ addColorStop() {} }) : () => {})), set: (t, k, v) => ((t[k] = v), true) });
globalThis.document ??= { createElement: () => ({ width: 1, height: 1, getContext: () => ctx2d }) };

const POS = 1e-3; // metres: the pipeline's 16-bit step (half a millimetre at most) and its snap to the millimetre
const NRM = Math.cos((2.5 * Math.PI) / 180); // the pipeline's normals within 1.5° (8 bits, else 16)
const UV = 1e-3;
const SUNS = [new THREE.Vector3(0.6, 1.2, 0.4), new THREE.Vector3(-0.5, 0.9, -0.7)];

/** A mesh's corners as drawn (its index expanded): { pos, nrm, uv, fade } of plain arrays. */
function corners(g) {
  const n = g.index ? g.index.count : g.attributes.position.count;
  const at = (k) => (g.index ? g.index.getX(k) : k);
  const take = (A, s) => {
    if (!A) return null;
    const out = new Float64Array(n * s);
    for (let k = 0; k < n; k++) for (let c = 0; c < s; c++) out[k * s + c] = A.getComponent(at(k), c);
    return out;
  };
  return { n, pos: take(g.attributes.position, 3), nrm: take(g.attributes.normal, 3), uv: take(g.attributes.uv, 2), fade: take(g.attributes.aFade, 1) };
}

/** What a mesh is: its kind, material and flags. */
const kindOf = (m) => ({
  type: m.material.type,
  mat: m.userData.mat ?? null,
  glass: !!m.userData.glass,
  floor: !!m.userData.floor,
  color: m.material.color ? m.material.color.getHex() : m.material.uniforms ? 'shader' : null,
  side: m.material.side,
  castShadow: m.castShadow,
  renderOrder: m.renderOrder,
  noShadow: !!m.userData.noShadow,
  shaft: m.material.uniforms?.shaft?.value ?? null,
  base: m.material.userData?.base ?? null,
  scale: m.scale.toArray(),
  position: m.position.toArray(),
});

function sameMesh(a, b, at) {
  assert.deepEqual(kindOf(b), kindOf(a), `${at}: its kind and material`);
  const A = corners(a.geometry), B = corners(b.geometry);
  assert.equal(B.n, A.n, `${at}: its vertex count (drawn)`);
  let dp = 0, dn = 1, du = 0, df = 0;
  for (let i = 0; i < A.pos.length; i++) dp = Math.max(dp, Math.abs(A.pos[i] - B.pos[i]));
  if (A.nrm) {
    assert.ok(B.nrm, `${at}: normals`);
    for (let k = 0; k < A.n; k++) {
      const [x, y, z] = [A.nrm[k * 3], A.nrm[k * 3 + 1], A.nrm[k * 3 + 2]];
      const l = Math.hypot(x, y, z);
      if (l < 0.5) continue; // (a degenerate corner's)
      dn = Math.min(dn, (x * B.nrm[k * 3] + y * B.nrm[k * 3 + 1] + z * B.nrm[k * 3 + 2]) / l / (Math.hypot(B.nrm[k * 3], B.nrm[k * 3 + 1], B.nrm[k * 3 + 2]) || 1));
    }
  }
  if (A.uv) for (let i = 0; i < A.uv.length; i++) du = Math.max(du, Math.abs(A.uv[i] - B.uv[i]));
  if (A.fade) for (let i = 0; i < A.fade.length; i++) df = Math.max(df, Math.abs(A.fade[i] - B.fade[i]));
  assert.ok(dp <= POS, `${at}: positions within ${POS} m (${dp})`);
  assert.ok(dn >= NRM, `${at}: normals within 2.5° (cos ${dn})`);
  assert.ok(du <= UV, `${at}: uv within ${UV} (${du})`);
  assert.equal(df, 0, `${at}: the shafts' fade`);
  const ba = new THREE.Box3().setFromBufferAttribute(a.geometry.attributes.position), bb = new THREE.Box3().setFromBufferAttribute(b.geometry.attributes.position);
  assert.ok(ba.min.distanceTo(bb.min) <= POS * 2 && ba.max.distanceTo(bb.max) <= POS * 2, `${at}: its bounds`);
}

test('the church part files: the four ids, their pieces those the old code drew, each in its file; the files what the maker writes from the old code now', async () => {
  assert.deepEqual(CHURCH_PART_FILES, Object.values(MADE));
  assert.ok(fileShapesReady(CHURCH_PART_FILES), 'read (node reads them at once)');
  const old = await oldChurchDrawing();
  const want = drawnPieces(old).map((P) => `${fileOfPiece(P.part, P.mat)} ${P.name}`).sort();
  const have = [];
  for (const [k, id] of Object.entries(MADE)) for (const [name, g] of fileShapes(id)) (have.push(`${k} ${name}`), assert.ok(g.attributes.normal && g.attributes.uv, `${id} ${name}: normals and uv`));
  assert.deepEqual(have.sort(), want);
  assert.ok(want.length >= 100, `${want.length} pieces`);
  assert.deepEqual(await checkChurchParts(), [], `the files are the code's at ${REV}`);
  for (const id of CHURCH_PART_FILES) {
    const E = JSON.parse(readFileSync(new URL(`../public/library/objects/${id}/entry.json`, import.meta.url), 'utf8'));
    assert.equal(E.id, id);
    assert.ok(E.pieces.every((p, i) => p.regions[0] === i && /^[\w-]+:[a-z]+$/.test(p.name)), `${id}: a piece a region, '<part>:<material>'`);
  }
});

test('the church drawn from its files is the old drawing: its parts, each part\'s meshes in order, materials, counts, bounds, positions, normals, uv; the sun through the glass from either side', async () => {
  const spec = churchSpec();
  const { ChurchDrawing: Old } = await oldModule(REV, 'src/render/church.js');
  for (const sun of SUNS) {
    const a = new Old(spec, null, { p: [0, 0, 0], heading: 0 }, sun.clone(), { intensity: 2.4 });
    const b = new ChurchDrawing(spec, null, { p: [0, 0, 0], heading: 0 }, sun.clone(), { intensity: 2.4 });
    assert.ok(b.built, 'built at once (its files read)');
    assert.deepEqual([...b.parts.keys()].sort(), [...a.parts.keys()].sort(), 'the same parts');
    let meshes = 0, lights = 0;
    for (const [name, pa] of a.parts) {
      const pb = b.parts.get(name);
      const ma = pa.group.children.filter((m) => m.isMesh), mb = pb.group.children.filter((m) => m.isMesh);
      assert.equal(mb.length, ma.length, `${name}: its meshes`);
      ma.forEach((m, i) => sameMesh(m, mb[i], `${name} #${i} (${m.userData.mat ?? m.material.type})`));
      assert.equal(!!pb.isGlass, !!pa.isGlass, `${name}: glass`);
      meshes += ma.length;
      lights += ma.filter((m) => m.material.isShaderMaterial).length;
    }
    assert.equal(b.lightMats.length, a.lightMats.length, 'the light through the glass');
    assert.equal(b.glassInner.length, a.glassInner.length);
    assert.equal(b.flames.length, 2);
    assert.ok(meshes > 120 && lights > 10, `${meshes} meshes, ${lights} of light`);
    // each frame alike: the light as bright as the sun, the flames' flicker
    a.update(0.3), b.update(0.3);
    assert.deepEqual(b.lightMats.map((m) => m.uniforms.strength.value), a.lightMats.map((m) => m.uniforms.strength.value));
    assert.deepEqual(b.flames.map((f) => f.scale.y), a.flames.map((f) => f.scale.y));
  }
});

test('render/church.js builds no fixed geometry of its own: the files\' pieces, its glass painted and lit, its flames', () => {
  const src = readFileSync(new URL('../src/render/church.js', import.meta.url), 'utf8');
  for (const g of ['ExtrudeGeometry', 'TubeGeometry', 'LatheGeometry', 'BoxGeometry', 'ConeGeometry', 'TorusGeometry', 'CylinderGeometry', 'PlaneGeometry', 'CircleGeometry', 'ShapeGeometry', 'mergeGeometries'])
    assert.ok(!src.includes(g), `no ${g}`);
  assert.ok(src.split('\n').length < 1200, 'shorter than the 1621 lines it was');
});
