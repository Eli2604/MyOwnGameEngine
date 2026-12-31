// WP-PLACEPARTS4 (FEAT-491 stages 4 and 5; the showcase audit's C1): the office's fixed trims and fittings are library
// parts a parameter set (buildings/parts/office/office-<key>: tools/authoring/makeOfficeParts.mjs), the camp's fixed
// housings one kit for every camp, turbine and park (buildings/parts/camp/kit: tools/authoring/makeCampParts.mjs, its
// arrangement the kit's drawing), both made from the old code read from git (render/officeDress.js and campPower.js at
// REV). Here: the files are what the makers write from the old code; and each new drawing is the old one, object by
// object and part by part in the old order (kinds, materials, places, shadows, visibility, the vertex counts,
// positions, normals and uv; the tiles' instances), the office's for every set the scenes place, the camp's, the
// turbine's and the park's with their cables; then a frame stepped alike, the camp's power switched.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { oldModule } from '../scripts/creatureFigures/lib.mjs';
import { OfficeDress } from '../src/render/officeDress.js';
import { CampDrawing, TurbineDrawing, ParkDrawing } from '../src/render/campPower.js';
import { placeParts, placePartsId, CAMP_KIT } from '../src/render/placeParts.js';
import { REV as OFFICE_REV, officeSets, oldOffice, checkOfficeParts } from '../tools/authoring/makeOfficeParts.mjs';
import { REV as CAMP_REV, placedProp, checkCampParts, KIT_DRAWING, KIT_PIECES } from '../tools/authoring/makeCampParts.mjs';

const POS = 1e-3; // metres: the pipeline's 16-bit step (half a millimetre at most over the office) and its snap
const NRM = Math.cos((2.5 * Math.PI) / 180); // the pipeline's normals within 1.5° (8 bits, else 16)
const UV = 1e-3;

/** A geometry's corners as drawn (its index expanded): { n, pos, nrm, uv } of plain arrays. */
function corners(g) {
  const n = g.index ? g.index.count : g.attributes.position.count;
  const at = (k) => (g.index ? g.index.getX(k) : k);
  const take = (A, s) => {
    if (!A) return null;
    const out = new Float64Array(n * s);
    for (let k = 0; k < n; k++) for (let c = 0; c < s; c++) out[k * s + c] = A.getComponent(at(k), c);
    return out;
  };
  return { n, pos: take(g.attributes.position, 3), nrm: take(g.attributes.normal, 3), uv: take(g.attributes.uv, 2) };
}

/** Every object of a drawing's group, depth first. */
const flat = (g, out = []) => {
  for (const c of g.children) (out.push(c), flat(c, out));
  return out;
};

/** What an object is: its kind, material and flags. */
const kindOf = (m) => ({
  type: m.type,
  name: m.name,
  instanced: !!m.isInstancedMesh,
  count: m.count ?? null,
  mat: m.material ? { type: m.material.type, name: m.material.name, color: m.material.color?.getHex() ?? null, side: m.material.side, map: !!m.material.map, emissiveMap: !!m.material.emissiveMap, vertexColors: !!m.material.vertexColors } : null,
  castShadow: m.castShadow,
  receiveShadow: m.receiveShadow,
  renderOrder: m.renderOrder,
  visible: m.visible,
  noShadow: !!m.userData.noShadow,
  merged: m.userData.merged ?? null,
  children: m.children.length,
});
const near = (a, b, e) => a.every((v, i) => Math.abs(v - b[i]) <= e);

function sameObject(a, b, at) {
  assert.deepEqual(kindOf(b), kindOf(a), `${at}: its kind and material`);
  assert.ok(near(b.position.toArray(), a.position.toArray(), 1e-5) && near(b.rotation.toArray().slice(0, 3), a.rotation.toArray().slice(0, 3), 1e-5) && near(b.scale.toArray(), a.scale.toArray(), 1e-9), `${at}: its place`);
  if (a.isInstancedMesh) assert.ok(near(Array.from(b.instanceMatrix.array), Array.from(a.instanceMatrix.array), 1e-6), `${at}: its instances`);
  if (!a.geometry) return;
  const A = corners(a.geometry), B = corners(b.geometry);
  assert.equal(B.n, A.n, `${at}: its vertex count (drawn)`);
  if (!A.n) return;
  let dp = 0, dn = 1, du = 0;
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
  assert.equal(!!B.uv, !!A.uv, `${at}: uv or none, as drawn`);
  if (A.uv) for (let i = 0; i < A.uv.length; i++) du = Math.max(du, Math.abs(A.uv[i] - B.uv[i]));
  assert.ok(dp <= POS, `${at}: positions within ${POS} m (${dp})`);
  assert.ok(dn >= NRM, `${at}: normals within 2.5° (cos ${dn})`);
  assert.ok(du <= UV, `${at}: uv within ${UV} (${du})`);
}

/** Two drawings' groups the same, object by object in order. */
function sameDrawing(a, b, what) {
  const A = flat(a.group), B = flat(b.group);
  assert.deepEqual(B.map((m) => `${m.type} ${m.name}`), A.map((m) => `${m.type} ${m.name}`), `${what}: its objects in order`);
  A.forEach((m, i) => sameObject(m, B[i], `${what} #${i} (${m.type} ${m.material?.name ?? ''})`));
  return A.length;
}

const SETS = officeSets();

test('the office part files: a file for every parameter set the scenes place and the defaults, each what the maker writes from the old code now', async () => {
  assert.ok(SETS.length >= 1);
  for (const S of SETS) {
    assert.match(S.id, /^buildings\/parts\/office\/office-[0-9a-f]{8}$/);
    assert.equal(S.id, placePartsId('office', S.pr.params));
    const F = placeParts(S.id);
    assert.ok(F?.drawing && F.shapes.size, `${S.from}: its file ${S.id} read at once (node), with its drawing`);
    const E = JSON.parse(readFileSync(new URL(`../public/library/objects/${S.id}/entry.json`, import.meta.url), 'utf8'));
    assert.equal(E.generator.rev, OFFICE_REV);
    assert.ok(E.pieces.every((p, i) => p.regions[0] === i), `${S.id}: a piece a region`);
    assert.ok(F.drawing.meshes.length >= 6 && F.drawing.plant.ac.length && F.drawing.plant.vent.length, `${S.id}: its meshes and its roof plant's spots`);
  }
  assert.deepEqual(await checkOfficeParts(), [], `the files are the code's at ${OFFICE_REV}`);
});

test('the camp\'s kit: its pieces and drawing what the maker writes from the old code now', async () => {
  const F = placeParts(CAMP_KIT);
  assert.ok(F?.drawing, 'read at once (node), with its drawing');
  assert.deepEqual([...F.shapes.keys()], KIT_PIECES.map(([n]) => n));
  assert.deepEqual(F.drawing, KIT_DRAWING);
  const E = JSON.parse(readFileSync(new URL(`../public/library/objects/${CAMP_KIT}/entry.json`, import.meta.url), 'utf8'));
  assert.equal(E.generator.rev, CAMP_REV);
  assert.deepEqual(await checkCampParts(), [], `the kit is the code's at ${CAMP_REV}`);
});

test('the office drawn from its file is the old drawing, object by object (the tiles, then the fittings and the roof plant), for every set; a frame stepped alike', async () => {
  for (const S of SETS) {
    const a = await oldOffice(S.pr);
    const b = new OfficeDress(S.pr, null);
    assert.ok(b.built, `${S.id}: its fittings put in at once (its file read)`);
    const n = sameDrawing(a, b, S.id);
    assert.deepEqual(b.counts, a.counts, `${S.id}: its tiles by kind`);
    assert.ok(n > 20, `${S.id}: ${n} objects`);
    const fit = flat(b.group).filter((m) => m.isMesh && !m.isInstancedMesh);
    assert.equal(fit.length, placeParts(S.id).drawing.meshes.length, `${S.id}: a mesh a drawn piece`);
    // (the light panels switched by their cabinets' power)
    const world = { cabinets: [{ name: 'Cabinet A', on: false }], voxelAt: () => -1, mat: [], flags: [] };
    a.world = b.world = world;
    a.update(0.3), b.update(0.3);
    assert.deepEqual(['ceilA', 'ceilB'].map((k) => b.mats[k].userData.dress.uDEmit.value), ['ceilA', 'ceilB'].map((k) => a.mats[k].userData.dress.uDEmit.value));
  }
});

/** The camp's props as the scenes place them, with cables (one of three points: two struts merged). */
function campProps() {
  const camp = placedProp('droneCamp');
  const turbine = placedProp('windTurbine');
  const park = placedProp('solarPark');
  turbine.cable ??= [[0.8, 0.05, 0], [-3.2, 0.05, 26.4]];
  park.cable = [[park.container[0], 0.05, park.container[2]], [park.container[0] + 4, 0.05, park.container[2] + 1], [park.container[0] + 9, 0.05, park.container[2] - 2]];
  return { CampDrawing: camp, TurbineDrawing: turbine, ParkDrawing: park };
}
const NEW = { CampDrawing, TurbineDrawing, ParkDrawing };

test('the camp, the turbine and the solar park drawn with the kit are the old drawings, object by object; the power switched alike', async () => {
  const Old = await oldModule(CAMP_REV, 'src/render/campPower.js');
  for (const [cls, pr] of Object.entries(campProps())) {
    const a = new Old[cls](pr, null);
    const b = new NEW[cls](pr, null);
    assert.ok(b.built, `${cls}: its kit put in at once (read)`);
    await Promise.all([a.ready, b.ready, a.dronesReady, b.dronesReady]);
    const n = sameDrawing(a, b, cls);
    assert.ok(n >= (cls === 'CampDrawing' ? 20 : 3), `${cls}: ${n} objects`);
    assert.equal(b.detail.length, a.detail.length, `${cls}: its details`);
    assert.equal(b.fine.length, a.fine.length, `${cls}: its fine things`);
    if (cls === 'CampDrawing') {
      assert.deepEqual([b.screens.length, b.lamps.length, b.lights.length, b.leds.length, b.jamLeds.length], [a.screens.length, a.lamps.length, a.lights.length, a.leds.length, a.jamLeds.length]);
      // short of power at night: the screens dark, the lamps out; then back
      for (const power of [{ ops: false, lights: false, night: true }, { ops: true, lights: true, night: true }]) {
        a.world = b.world = { power: { [pr.grid]: power } };
        a.update(0.4), b.update(0.4);
        const lit = (d) => [...d.screens.map((s) => s.material.emissiveIntensity), ...d.lamps.map((h) => h.material.emissiveIntensity), ...d.lights.map((l) => l.intensity), ...d.jamLeds.map((l) => l.material.emissiveIntensity), d.beacon.material.emissiveIntensity];
        assert.deepEqual(lit(b), lit(a), `the camp's lights with ${JSON.stringify(power)}`);
      }
    } else {
      a.update(0.2), b.update(0.2);
      sameDrawing(a, b, `${cls} stepped`);
    }
  }
});

test('render/officeDress.js and campPower.js build no fixed shapes of their own: their files\' pieces (the office its tiles\' quad, the camp its cables along their paths)', () => {
  const office = readFileSync(new URL('../src/render/officeDress.js', import.meta.url), 'utf8');
  const camp = readFileSync(new URL('../src/render/campPower.js', import.meta.url), 'utf8');
  for (const g of ['BoxGeometry', 'CylinderGeometry', 'SphereGeometry', 'ExtrudeGeometry']) assert.ok(!office.includes(g), `office: no ${g}`);
  assert.equal(office.match(/PlaneGeometry/g)?.length, 1, 'office: the tiles\' quad only');
  for (const g of ['BoxGeometry', 'SphereGeometry', 'PlaneGeometry']) assert.ok(!camp.includes(g), `camp: no ${g}`);
  assert.equal(camp.match(/CylinderGeometry/g)?.length, 1, 'camp: the cables\' struts only');
});
