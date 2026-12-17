import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildMotorcycleMesh, BIKE_LOD } from '../src/rig/motorcycleMesh.js';
import { bikeMaterial } from '../src/rig/bikeKit.js';
import { BIKES, BIKE_GEO, gripAt, pedalAt } from '../src/sim/bikeDynamics.js';
import { QUALITY_PRESETS } from '../src/render/quality.js';
import { CarRenderer } from '../src/render/cars.js';
import { newCar } from '../src/sim/cars.js';
import { loadObjectFiles, worldObjectFiles } from '../src/render/objectFiles.js';
import '../src/render/cars.js';

// (the vehicles drawn from their library files, FEAT-200: read first, as main.js does before a scene opens)
await loadObjectFiles(worldObjectFiles());

/**
 * The motorcycle and the bicycle drawn as real machines (rig/motorcycleMesh.js, rig/bikeKit.js; the
 * report: "the motorcycle and bicycle models are crude: boxes, flat panels, a block engine"), on
 * the rider's points: the grips where gripAt has the hands, the pegs and the pedals where the feet
 * go, the saddle's top at seatTop; cheap: one draw call a moving group, a near and a far build.
 */
const wp = (o) => o.getWorldPosition(new THREE.Vector3());
const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const shown = (o) => {
  for (let p = o; p; p = p.parent) if (!p.visible) return false;
  return true;
};
/** The vertices of a bike's shown meshes in its frame (the group at the origin). */
function vertsOf(M, filter = () => true) {
  M.group.updateMatrixWorld(true);
  const out = [];
  M.group.traverse((o) => {
    if (!o.isMesh || !shown(o) || !filter(o)) return;
    const P = o.geometry.attributes.position;
    for (let i = 0; i < P.count; i++) out.push(new THREE.Vector3().fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld));
  });
  return out;
}
const nearest = (pts, p) => pts.reduce((d, q) => Math.min(d, q.distanceTo(p)), Infinity);
const cm = (v) => (v * 100).toFixed(1) + ' cm';

test('on the rider\'s points: the grips round his hands on the turned bars, the pegs and pedals under his feet, the saddle at its height', () => {
  for (const kind of ['motorcycle', 'bicycle']) {
    const M = buildMotorcycleMesh({ kind, detail: 1 });
    M.animate({ steer: 0.3, bk: { crank: 1.1 } });
    M.group.updateMatrixWorld(true);
    const G = BIKE_GEO[kind];
    // the grips: the anchors at gripAt; the grip's rubber round them (its radius ~1.8 cm)
    const steerV = vertsOf(M, (o) => /steer-near/.test(o.name));
    for (const [i, side] of [[0, -1], [1, 1]]) {
      const at = wp(M.points.grips[i]);
      assert.ok(at.distanceTo(V(gripAt(kind, 0.3, side))) < 1e-3, `${kind}: the grip ${side} where gripAt has it`);
      const d = nearest(steerV, at);
      assert.ok(d > 0.008 && d < 0.025, `${kind}: the grip's rubber round the hand's place (${cm(d)} from it)`);
    }
    // the pedals: on the cranks' ends at pedalAt, a platform round each
    if (kind === 'bicycle') {
      for (const [i, side] of [[0, -1], [1, 1]]) {
        const pd = M.points.pedals[i];
        assert.ok(wp(pd).distanceTo(V(pedalAt(1.1, side))) < 1e-3, `the pedal ${side} on its crank`);
        const box = new THREE.Box3().setFromObject(pd.children.find((m) => m.isMesh && shown(m)));
        assert.ok(box.containsPoint(wp(pd)), 'the platform round it');
        // (kept level as the cranks turn)
        const q = pd.getWorldQuaternion(new THREE.Quaternion());
        assert.ok(Math.abs(q.angleTo(new THREE.Quaternion())) < 1e-6, 'level');
      }
    } else {
      // the pegs: the anchors at BIKE_GEO's, a serrated cleat under each boot
      const F = vertsOf(M, (o) => /frame-near/.test(o.name));
      for (const [i, s] of [[0, -1], [1, 1]]) {
        const at = wp(M.points.pegs[i]);
        assert.ok(at.distanceTo(V([G.peg[0], G.peg[1], s * G.peg[2]])) < 1e-3);
        assert.ok(nearest(F, at) < 0.03, `the ${s < 0 ? 'left' : 'right'} peg under the boot (${cm(nearest(F, at))})`);
        const pp = wp(M.points.pillionPegs[i]);
        assert.ok(nearest(F, pp) < 0.05, `the pillion's peg (${cm(nearest(F, pp))})`);
      }
    }
    // nothing of the frame down to the ground (a shape's outline once started at its origin: a spike to the road)
    const low = Math.min(...vertsOf(M, (o) => /frame-near|steer-near/.test(o.name)).map((v) => v.y));
    assert.ok(low > 0.15, `${kind}: its frame and steering clear of the ground (lowest ${cm(low)})`);
    // the saddle's top at seatTop where the rider sits (its foam rounded: within 1.5 cm; its top's vertices at its edges)
    const F = vertsOf(M, (o) => /frame-near/.test(o.name)).filter((v) => Math.abs(v.x - BIKES[kind].seatX) < 0.05 && Math.abs(v.z) < 0.13);
    const top = Math.max(...F.map((v) => v.y));
    assert.ok(Math.abs(top - G.seatTop) < 0.015, `${kind}: the saddle's top at ${top.toFixed(3)} (seatTop ${G.seatTop})`);
    M.dispose();
  }
});

test('cheap at medium: one draw call a moving group (5 a motorcycle, 8 a bicycle), the triangles bounded, the far build coarser', () => {
  const D = { motorcycle: 5, bicycle: 8 };
  const budget = { motorcycle: [90000, 20000], bicycle: [70000, 10000] };
  const report = [];
  for (const kind of ['motorcycle', 'bicycle']) {
    const M = buildMotorcycleMesh({ kind, detail: QUALITY_PRESETS.medium.carBody });
    const draws = () => {
      let n = 0;
      M.group.traverse((o) => o.isMesh && shown(o) && n++);
      return n;
    };
    assert.equal(M.lodNear, true);
    assert.equal(draws(), D[kind], `${kind}: ${draws()} draw calls near`);
    M.setLod(false);
    assert.equal(draws(), D[kind], `${kind}: as many far`);
    assert.ok(M.stats.near < budget[kind][0] && M.stats.far < budget[kind][1], `${kind}: ${M.stats.near} triangles near, ${M.stats.far} far`);
    // by triangles the same as the builder drew (motorcycle 50812 / 17256 at medium): its welded vertices counted 3x
    assert.ok(M.stats.far * 2.5 < M.stats.near, 'the far build well under half the near');
    // one material for all of it, shared by every bike: one shader program
    const mats = new Set();
    M.group.traverse((o) => o.isMesh && mats.add(o.material));
    assert.equal(mats.size, 1);
    assert.equal([...mats][0], bikeMaterial(1));
    report.push(`${kind}: ${D[kind]} draws, ${M.stats.near} / ${M.stats.far} triangles`);
    M.dispose();
  }
  // the lowest tier: the far build only; high and ultra: the clear coat on the paint
  const L = buildMotorcycleMesh({ kind: 'motorcycle', detail: QUALITY_PRESETS.lowest.carBody });
  assert.equal(L.stats.near, 0);
  let n = 0;
  L.group.traverse((o) => o.isMesh && shown(o) && n++);
  assert.equal(n, 5);
  assert.ok(buildMotorcycleMesh({ kind: 'motorcycle', detail: QUALITY_PRESETS.high.carBody }).group.getObjectByProperty('isMesh', true).material.isMeshPhysicalMaterial);
  console.log(report.join('; '));
});

test('near and far by the camera\'s distance as it is drawn; the vertices carry the looks (colour, roughness, metal, mud, the lamp\'s light)', () => {
  const M = buildMotorcycleMesh({ kind: 'motorcycle', detail: 1 });
  M.group.updateMatrixWorld(true);
  const cam = new THREE.PerspectiveCamera();
  const frameMesh = M.lod.near.find((m) => /frame/.test(m.name));
  cam.position.set(0, 1.5, BIKE_LOD.near[1] + 10);
  cam.updateMatrixWorld(true);
  frameMesh.onBeforeRender(null, null, cam);
  assert.equal(M.lodNear, false, 'far off: the far build');
  const far = M.lod.far.find((m) => /frame/.test(m.name));
  cam.position.set(0, 1.5, 4);
  cam.updateMatrixWorld(true);
  far.onBeforeRender(null, null, cam);
  assert.equal(M.lodNear, true, 'near: the near build');
  // the attributes the shared material reads
  const g = frameMesh.geometry;
  for (const k of ['position', 'normal', 'color', 'aPbr', 'aEmit']) assert.ok(g.attributes[k], k);
  const pbr = g.attributes.aPbr.array, idx = g.index.array, em = M.lod.near.find((m) => /steer/.test(m.name)).geometry.attributes.aEmit.array;
  let metal = 0, matte = 0, mud = 0;
  // by triangle (its first corner): the file's vertices are welded, so a smooth tyre has few
  for (let t = 0; t < idx.length; t += 3) {
    const i = idx[t] * 4;
    if (pbr[i + 1] > 0.8) metal++;
    if (pbr[i] > 0.7) matte++;
    if (pbr[i + 2] > 0.2) mud++;
  }
  assert.ok(metal > 1000 && matte > 1000 && mud > 1000, `metal ${metal}, matte ${matte}, muddy ${mud} triangles`);
  assert.ok(em.some((e) => e > 1), 'the headlight lit');
  // its paint the scene's
  const red = buildMotorcycleMesh({ kind: 'motorcycle', bodyColor: '#ff0000' });
  const col = red.lod.near.find((m) => /frame/.test(m.name)).geometry.attributes.color.array;
  let reds = 0;
  for (let i = 0; i < col.length; i += 3) if (col[i] > 0.9 && col[i + 1] < 0.05) reds++;
  assert.ok(reds > 500, 'the tank and shrouds in the paint');
});

test('the world draws it at its tier: render/cars.js builds the bike at the quality\'s detail and again when it changes', () => {
  const R = new CarRenderer(new THREE.Group());
  const c = newCar({}, { kind: 'motorcycle', x: 0, z: 0, yaw: 0 });
  c.body = { hidden: true }; // (on the move: its voxels lifted, its mesh drawn)
  const world = { cars: [c], time: 0 };
  R.setWorld(world);
  R.setQuality(QUALITY_PRESETS.medium);
  R.update(1 / 60);
  const m = R.items.get(c);
  assert.ok(m?.isBike && m.detail === QUALITY_PRESETS.medium.carBody, 'the new bike, at medium\'s detail');
  R.setQuality(QUALITY_PRESETS.ultra);
  R.update(1 / 60);
  assert.equal(R.items.get(c).detail, 2, 'built again at ultra\'s');
});

test('the radiator shrouds: an angular outline wrapped onto the tank and flaring over the radiator, with graphics (was a flat round disc with a white slash)', () => {
  const M = buildMotorcycleMesh({ kind: 'motorcycle', bodyColor: '#ff0000', detail: 1 });
  const fr = M.lod.near.find((m) => /frame/.test(m.name));
  M.group.updateMatrixWorld(true);
  const P = fr.geometry.attributes.position, C = fr.geometry.attributes.color;
  // the painted vertices on the right side, by the radiator (in front of the tank's middle, under its top)
  const red = [];
  for (let i = 0; i < P.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(P, i).applyMatrix4(fr.matrixWorld);
    if (C.getX(i) > 0.9 && C.getY(i) < 0.05 && v.z > 0.12 && v.x > 0.16 && v.x < 0.56 && v.y > 0.58 && v.y < 0.97) red.push(v);
  }
  assert.ok(red.length > 50, `${red.length} shroud vertices`);
  const band = (y0, y1) => red.filter((v) => v.y >= y0 && v.y < y1);
  const zMax = (a) => Math.max(...a.map((v) => v.z));
  // wrapped: on the tank's side at its top, further out over the radiator low down
  assert.ok(zMax(band(0.58, 0.66)) > zMax(band(0.9, 0.97)) + 0.02, `flares out below (${cm(zMax(band(0.58, 0.66)))} vs ${cm(zMax(band(0.9, 0.97)))})`);
  // angular: the scoop's point low at the front, and a straight raked front edge (not a round disc's arc)
  assert.ok(red.some((v) => v.x > 0.5 && v.y < 0.67), 'the scoop low at the front');
  assert.ok(red.some((v) => v.x > 0.53 && v.y > 0.78 && v.y < 0.82), 'the front edge forward of the radiator');
  // its graphics: white and black on it, outside its paint
  const col = (r, g, b) => {
    let n = 0;
    for (let i = 0; i < P.count; i++) {
      const v = new THREE.Vector3().fromBufferAttribute(P, i).applyMatrix4(fr.matrixWorld);
      if (v.z > 0.15 && v.x > 0.22 && v.x < 0.55 && v.y > 0.6 && v.y < 0.93 && Math.abs(C.getX(i) - r) < 0.08 && Math.abs(C.getY(i) - g) < 0.08 && Math.abs(C.getZ(i) - b) < 0.08) n++;
    }
    return n;
  };
  assert.ok(col(0.83, 0.83, 0.8) + col(0.92, 0.92, 0.89) > 10, 'a white band');
});
