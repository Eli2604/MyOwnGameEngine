// WP-PLACEPARTS2 (FEAT-491 stage 2; the showcase audit's C1): the castle court's and great hall's drawn shapes are library
// parts, a file a parameter set (buildings/parts/castle/court-<key>, hall-<key>: render/placeParts.js), made by
// tools/authoring/makeCastleParts.mjs from render/castleCourt.js and render/greatHall.js at REV (read from git as
// test/placeParts1.test.js reads the church's), for every set the scenes place and the models' defaults. Here: the files
// are what the maker writes from the old code; and the new drawing is the old one, mesh by mesh (every object of its
// group in order: kinds, materials, places, shadows, the vertex counts, positions, normals, uv and the masonry's tints),
// for each set; the things the feast's people carry; a frame stepped alike.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CastleCourtDrawing } from '../src/render/castleCourt.js';
import { GreatHallDrawing } from '../src/render/greatHall.js';
import { placePartsId, placeParts } from '../src/render/placeParts.js';
import { REV, partSets, placements, placedProp, oldDrawing, checkCastleParts } from '../tools/authoring/makeCastleParts.mjs';

const POS = 1e-3; // metres: the pipeline's 16-bit step (half a millimetre at most) and its snap to the millimetre
const NRM = Math.cos((2.5 * Math.PI) / 180); // the pipeline's normals within 1.5° (8 bits, else 16)
const UV = 1e-3;
const TINT = 1e-5; // (the masonry's tints, kept to 1e-6 in the file's drawing)

const SETS = partSets();
const newDrawing = (S) => (S.place === 'court' ? new CastleCourtDrawing(S.pr, null) : new GreatHallDrawing(S.pr, null));

/** A geometry's corners as drawn (its index expanded): { n, pos, nrm, uv, col } of plain arrays. */
function corners(g) {
  const n = g.index ? g.index.count : g.attributes.position.count;
  const at = (k) => (g.index ? g.index.getX(k) : k);
  const take = (A, s) => {
    if (!A) return null;
    const out = new Float64Array(n * s);
    for (let k = 0; k < n; k++) for (let c = 0; c < s; c++) out[k * s + c] = A.getComponent(at(k), c);
    return out;
  };
  return { n, pos: take(g.attributes.position, 3), nrm: take(g.attributes.normal, 3), uv: take(g.attributes.uv, 2), col: take(g.attributes.color, 3) };
}

/** Every object of a drawing's group, depth first. */
const flat = (g, out = []) => {
  for (const c of g.children) (out.push(c), flat(c, out));
  return out;
};

/** What an object is: its kind, material and flags, its place. */
const kindOf = (m) => ({
  type: m.type,
  instanced: !!m.isInstancedMesh,
  mat: m.material ? { type: m.material.type, name: m.material.name, color: m.material.color?.getHex() ?? null, side: m.material.side, map: !!m.material.map } : null,
  castShadow: m.castShadow,
  receiveShadow: m.receiveShadow,
  renderOrder: m.renderOrder,
  visible: m.visible,
  noShadow: !!m.userData.noShadow,
});
const near = (a, b, e) => a.every((v, i) => Math.abs(v - b[i]) <= e);

function sameObject(a, b, at) {
  assert.deepEqual(kindOf(b), kindOf(a), `${at}: its kind and material`);
  assert.ok(near(b.position.toArray(), a.position.toArray(), 1e-5) && near(b.rotation.toArray().slice(0, 3), a.rotation.toArray().slice(0, 3), 1e-5) && near(b.scale.toArray(), a.scale.toArray(), 1e-9), `${at}: its place`);
  if (!a.geometry || a.isSprite) return;
  const A = corners(a.geometry), B = corners(b.geometry);
  assert.equal(B.n, A.n, `${at}: its vertex count (drawn)`);
  let dp = 0, dn = 1, du = 0, dc = 0;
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
  // (uv where the new drawing has them: a piece whose material lays its maps by uv keeps them; the others drop theirs)
  if (A.uv && B.uv) for (let i = 0; i < A.uv.length; i++) du = Math.max(du, Math.abs(A.uv[i] - B.uv[i]));
  if (A.col) for (let i = 0; i < A.col.length; i++) dc = Math.max(dc, Math.abs(A.col[i] - B.col[i]));
  assert.ok(dp <= POS, `${at}: positions within ${POS} m (${dp})`);
  assert.ok(dn >= NRM, `${at}: normals within 2.5° (cos ${dn})`);
  assert.ok(du <= UV, `${at}: uv within ${UV} (${du})`);
  assert.ok(dc <= TINT, `${at}: its parts' tints (${dc})`);
  if (A.uv && a.material?.map) assert.ok(B.uv, `${at}: uv for its painting`);
}

test('the castle part files: a file for every parameter set the scenes place and the models\' defaults, each what the maker writes from the old code now', async () => {
  const places = SETS.map((S) => S.place).sort();
  assert.deepEqual([...new Set(places)], ['court', 'hall']);
  for (const [model, place] of [['castleCourt', 'court'], ['greatHall', 'hall']])
    for (const q of placements(model)) {
      const id = placePartsId(place, placedProp(model, q.params, q.owner).params);
      const F = placeParts(id);
      assert.ok(F?.drawing && F.shapes.size, `${q.from}: its file ${id} read at once (node), with its drawing`);
    }
  for (const S of SETS) {
    const E = JSON.parse(readFileSync(new URL(`../public/library/objects/${S.id}/entry.json`, import.meta.url), 'utf8'));
    assert.equal(E.id, S.id);
    assert.equal(E.generator.rev, REV);
    assert.ok(E.pieces.every((p, i) => p.regions[0] === i), `${S.id}: a piece a region`);
  }
  assert.deepEqual(await checkCastleParts(), [], `the files are the code's at ${REV}`);
});

test('a placement\'s file by the parameters its fixed drawing follows: a jet\'s rate and the bridge up are the sim\'s, the pond\'s size is not', () => {
  const S = SETS.find((x) => x.place === 'court');
  const p = S.pr.params;
  const moved = { ...p, spoutRate: p.spoutRate * 3, raised: !p.raised, spouts: p.spouts.map((s) => ({ ...s, rate: s.rate * 3 })) };
  assert.equal(placePartsId('court', moved), S.id);
  assert.notEqual(placePartsId('court', { ...p, R: p.R + 0.1 }), S.id);
  assert.match(S.id, /^buildings\/parts\/castle\/court-[0-9a-f]{8}$/);
});

test('the court and the hall drawn from their files are the old drawings, object by object, for every parameter set; a frame stepped alike', async () => {
  for (const S of SETS) {
    const a = await oldDrawing(S.place, S.pr);
    const b = newDrawing(S);
    assert.ok(b.built, `${S.id}: built at once (its file read)`);
    const A = flat(a.group), B = flat(b.group);
    assert.equal(B.length, A.length, `${S.id}: its objects`);
    A.forEach((m, i) => sameObject(m, B[i], `${S.id} #${i} (${m.type} ${m.material?.name ?? ''})`));
    assert.ok(A.filter((m) => m.isMesh).length > (S.place === 'court' ? 20 : 60), `${S.id}: ${A.length} objects`);
    if (S.place === 'court') {
      // the masonry's parts: the same names, materials, voxel boxes, triangles
      const pa = a.masonry.parts.list, pb = b.masonry.parts.list;
      assert.equal(pb.length, pa.length, `${S.id}: its masonry's parts`);
      pa.forEach((p, i) => {
        const q = pb[i];
        assert.deepEqual([q.name, q.mat, q.detail], [p.name, p.mat, p.detail], `${S.id} part ${i}`);
        assert.equal(q.geos.reduce((s, g) => s + g.attributes.position.count, 0), p.geos.reduce((s, g) => s + g.attributes.position.count, 0), `${S.id} part ${i} (${p.name}): its triangles`);
        assert.ok(!p.bind === !q.bind && (!p.bind || near(q.bind.flat(), p.bind.flat(), 1e-5)), `${S.id} part ${i}: its voxel box`);
      });
      assert.ok(pa.length > 250, `${pa.length} parts`);
    } else {
      // tied to the voxels alike; the things carried and played (as a servant first takes them)
      assert.equal(b.bound.length, a.bound.length);
      b.bound.forEach((q, i) => assert.ok(near(q.box.flat(), a.bound[i].box.flat(), 1e-5) && !!q.cloth === !!a.bound[i].cloth, `bound ${i}`));
      for (const t of ['dish', 'jug', 'lute', 'drum']) sameObject(a.things[t](), b.things[t](), `${S.id} ${t}`);
    }
    a.update(0.3), b.update(0.3);
    if (S.place === 'hall') assert.deepEqual(b.banners.map((m) => m.rotation.z), a.banners.map((m) => m.rotation.z));
    else assert.deepEqual([b.pivot.rotation.z, b.wheel.rotation.x], [a.pivot.rotation.z, a.wheel.rotation.x]);
  }
});

test('a parameter set no file was made for: the court draws what follows the sim (its jets), says so, and does not hold', async () => {
  const S = SETS.find((x) => x.place === 'court');
  const pr = { ...S.pr, params: { ...S.pr.params, R: S.pr.params.R + 0.05 } };
  const warn = console.warn;
  const said = [];
  console.warn = (...m) => said.push(m.join(' '));
  try {
    const d = new CastleCourtDrawing(pr, null);
    await d.ready;
    assert.ok(d.built);
    assert.equal(d.jets.length, pr.params.spouts.length);
    assert.equal(d.masonry.parts.list.length, 0);
    assert.ok(!d.pivot, 'no bridge without its file');
    d.update(0.1);
  } finally {
    console.warn = warn;
  }
  assert.ok(said.some((s) => /no drawn parts/.test(s)), said.join('\n'));
});

test('render/castleCourt.js and greatHall.js build no fixed shapes of their own: their files\' pieces; the court the jets\' water and the hollows\' bowls (the sim\'s)', () => {
  const court = readFileSync(new URL('../src/render/castleCourt.js', import.meta.url), 'utf8');
  const hall = readFileSync(new URL('../src/render/greatHall.js', import.meta.url), 'utf8');
  for (const src of [court, hall]) {
    assert.ok(!/import \{[^}]*\b(box|beam|rod|lathe|lump|ring|prism|merge)\b[^}]*\} from '\.\/villageKit\.js'/.test(src), 'no shapes from villageKit');
    for (const g of ['ExtrudeGeometry', 'TubeGeometry', 'BoxGeometry', 'ConeGeometry', 'CylinderGeometry', 'CircleGeometry', 'ShapeGeometry', 'SphereGeometry', 'mergeGeometries']) assert.ok(!src.includes(g), `no ${g}`);
  }
  for (const g of ['PlaneGeometry', 'LatheGeometry', 'TorusGeometry']) assert.ok(!hall.includes(g), `hall: no ${g}`);
  assert.ok(court.split('\n').length < 600, 'the court: shorter than the 770 lines it was');
  assert.ok(hall.split('\n').length < 520, 'the hall: shorter than the 717 lines it was');
});
