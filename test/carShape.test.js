import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { newCar, initCars } from '../src/sim/cars.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { F_BURNING, F_HIDDEN } from '../src/sim/world.js';
import { familyOf, carShapeOf, shapeFor, shapePanels } from '../src/sim/carShape.js';
import { winterPanels, carWinter } from '../src/sim/carWinter.js';
import { windscreenOf } from '../src/sim/crashGlass.js';
import { buildShapedCar, shapedGeometry, SHAPED_OBJECTS } from '../src/render/carShape.js';
import { loadObjectFiles } from '../src/render/objectFiles.js';
import { CarRenderer } from '../src/render/cars.js';
import { CarWinterRenderer, paneSheet, snowCushion } from '../src/render/carWinter.js';
import { frostCrystals } from '../src/render/frostCrystals.js';
import { startEngine, pedals } from '../src/sim/carPhysics.js';

// (the shaped cars drawn from their families' files, FEAT-200: read first, as main.js does)
await loadObjectFiles(SHAPED_OBJECTS);

/** A car standing on a street of its own (h = 0.2 m voxels). */
function street(params = {}) {
  const sim = createSimulation({ world: { size: [40, 5, 12], h: 0.2 }, weather: { ambient: 15, windSpeed: 0 }, objects: [{ type: 'car', params, x: 6, z: 6, rotation: 0 }] });
  const c = initCars(sim.world)[0];
  return { sim, w: sim.world, c };
}
const ownCells = (w, c) => {
  if (w.listDirty) w.rebuildLists();
  const out = [];
  for (let k = 0; k < w.solidCount; k++) if (w.owner[w.solids[k]] === c.owner) out.push(w.solids[k]);
  return out;
};
/** Half a second on (the renderer looks at the voxels twice a second). */
const later = (w, R, s = 0.6) => {
  w.time = (w.time ?? 0) + s;
  R.update(0);
};

test('the family is picked from the car model\'s size: a car a sedan, a jeep an SUV, a tall long one a van, a long heavy one a truck', () => {
  assert.equal(carShapeOf(newCar({})).family, 'sedan');
  assert.equal(carShapeOf(newCar({ length: 4.4, height: 1.8 })).family, 'suv');
  assert.equal(carShapeOf(newCar({ length: 5.2, width: 2.0, height: 2.0, powertrain: 'diesel' })).family, 'van');
  assert.equal(carShapeOf(newCar({ length: 5.5, width: 2.2, height: 2.0 })).family, 'van');
  assert.equal(familyOf({ L: 7, W: 2.4, H: 2.8, heavy: true }), 'truck');
  // each family a body: its paint, glass and detail, four wheels where the voxel car has them (±0.32 L)
  for (const [L, W, H] of [[4.2, 1.8, 1.45], [4.4, 1.85, 1.8], [5.2, 2, 2], [7, 2.4, 2.8]]) {
    const c = newCar({ length: L, width: W, height: H });
    const m = buildShapedCar(c);
    assert.ok(m.shaped && m.paint.geometry.attributes.position.count > 500, `${m.shape.family}: a lofted body`);
    assert.equal(m.wheels.length, 4);
    for (const wl of m.wheels) assert.ok(Math.abs(Math.abs(wl.steer.position.x) - 0.32 * L) < 1e-9 && Math.abs(wl.steer.position.y - 0.33) < 1e-9);
    m.paint.geometry.computeBoundingBox();
    const bb = m.paint.geometry.boundingBox;
    assert.ok(Math.abs(bb.max.x - bb.min.x - L) < 0.02 && Math.abs(bb.max.z - bb.min.z - W) < 0.05 && Math.abs(bb.max.y - H) < 0.03, `${m.shape.family}: its size the car's`);
    m.dispose();
  }
  // a better GPU: finer sections (render/quality.js carBody: the file's levels)
  const S = shapeFor('sedan', 4.2, 1.8, 1.45);
  assert.ok(shapedGeometry(S, 2).paint.attributes.position.count > 1.4 * shapedGeometry(S, 0).paint.attributes.position.count);
});

test('a parked car is drawn as its shaped body over its hidden voxels; on the move it follows its pose, its wheels turn and steer', () => {
  const { sim, w, c } = street({ bodyColor: '#aa2020' });
  const R = new CarRenderer(new THREE.Group());
  R.setWorld(w);
  assert.equal(w.carShapes, true, 'the sim told: the plain cars are drawn as shapes');
  R.update(0);
  const m = R.items.get(c);
  assert.ok(m?.shaped, 'standing, never moved: its shaped body');
  assert.equal(m.paintMat.color.getHexString(), 'aa2020', 'in its paint');
  const cells = ownCells(w, c);
  assert.ok(cells.length > 50 && cells.every((i) => w.flags[i] & F_HIDDEN), 'its voxels hidden under it');
  assert.ok(Math.abs(m.group.position.x - c.x) < 1e-9 && Math.abs(m.group.position.z - c.z) < 1e-9);
  // driven: its pose, its wheels
  c.player = true;
  startEngine(c);
  for (let t = 0; t < 3; t += 1 / 30) {
    c.input = { ...pedals(c, t > 1 ? 0.5 : 0, 0), steer: t > 2 ? 0.5 : 0 };
    sim.step(1 / 30);
    R.update(1 / 30);
  }
  const m2 = R.items.get(c);
  assert.ok(m2?.shaped && c.body?.hidden, 'moving: its shaped body, its voxels (its moving body\'s) hidden');
  assert.ok(Math.abs(m2.group.position.x - c.x) < 1e-9 && Math.abs(m2.group.rotation.y - c.yaw) < 1e-9);
  assert.ok(m2.wheels.filter((q) => q.front).every((q) => q.steer.rotation.y > 0.02), 'the front wheels steered');
  assert.ok(m2.wheels.every((q) => q.spin.rotation.z < -1), 'rolling forward');
  // stopped: still its body; the voxels stay hidden
  for (let t = 0; t < 3; t += 1 / 30) {
    c.input = { throttle: 0, brake: 1, steer: 0 };
    sim.step(1 / 30);
    R.update(1 / 30);
  }
  assert.ok(R.items.get(c)?.shaped && c.body.hidden);
});

test('its damage from its voxels: dents where they are gone, its glass broken where its glass is, its paint burnt as they char; burning, its voxels again', () => {
  const { w, c } = street();
  const R = new CarRenderer(new THREE.Group());
  R.setWorld(w);
  R.update(0);
  const m = R.items.get(c);
  const rest = m.paint.geometry.attributes.position.array.slice();
  const glassTris0 = m.glass[0].geometry.index.count;
  later(w, R);
  const cells = ownCells(w, c);
  const local = (i) => {
    const [x, y, z] = w.coords(i).map((v) => (v + 0.5) * w.h);
    return [x - c.x, y - c.y, z - c.z]; // (yaw 0)
  };
  // the bonnet's voxels charred
  const bonnet = cells.filter((i) => {
    const l = local(i);
    return l[0] > 1.2 && l[1] > 0.8 && w.mat[i];
  });
  assert.ok(bonnet.length > 3);
  for (const i of bonnet) w.char[i] = 1;
  later(w, R);
  const col = m.paint.geometry.attributes.color;
  let dark = 0, n = 0;
  for (let v = 0; v < col.count; v++) {
    const x = rest[v * 3], y = rest[v * 3 + 1];
    if (x > 1.3 && y > 0.75) {
      n++;
      if (col.getX(v) < 0.3) dark++;
    }
  }
  assert.ok(n > 10 && dark > 0.6 * n, `the bonnet's paint burnt (${dark}/${n})`);
  // the roof's side knocked in on the right (+z): gone voxels
  const side = cells.filter((i) => {
    const l = local(i);
    return l[2] > 0.75 && l[1] > 0.3 && l[1] < 0.9 && Math.abs(l[0]) < 0.6 && w.mat[i];
  });
  assert.ok(side.length > 2);
  for (const i of side) w.mat[i] = 0;
  // and the glass on the left (−z) of the cabin gone
  const glass = cells.filter((i) => {
    const l = local(i);
    return w.mat[i] && l[2] < -0.6 && l[1] > 1.0 && l[0] > -1.0 && l[0] < 0.6 && R.snaps.get(c).glass[R.snaps.get(c).cells.indexOf(i)];
  });
  assert.ok(glass.length > 2, 'glass voxels there');
  for (const i of glass) w.mat[i] = 0;
  later(w, R);
  assert.ok(m.voxDents.length >= side.length, 'a dent for each voxel gone');
  const pos = m.paint.geometry.attributes.position;
  let moved = 0;
  for (let v = 0; v < pos.count; v++) if (rest[v * 3 + 2] > 0.7 && Math.abs(rest[v * 3]) < 0.6 && rest[v * 3 + 1] > 0.3 && rest[v * 3 + 1] < 0.9 && pos.getZ(v) < rest[v * 3 + 2] - 0.02) moved++;
  assert.ok(moved > 3, `its side dented in (${moved} vertices)`);
  assert.ok(m.glass[0].geometry.index.count < glassTris0, 'its glass gone there');
  // a voxel of it burning: its voxels drawn again (the fire's), the shaped body gone
  w.flags[cells.find((i) => w.mat[i])] |= F_BURNING;
  later(w, R);
  assert.ok(!R.items.has(c), 'burning: not its shaped body');
  assert.ok(ownCells(w, c).every((i) => !w.mat[i] || !(w.flags[i] & F_HIDDEN)), 'its voxels shown');
});

test('the winter sheets lie on the shaped body\'s glass; the snow on its roof, bonnet and boot along its lines', () => {
  for (const params of [{}, { length: 4.4, height: 1.8 }, { length: 5.2, width: 2, height: 2 }]) {
    const c = newCar(params);
    const m = buildShapedCar(c);
    const P = winterPanels(c);
    assert.ok(P.ws.quad && P.ws.n[0] > 0.45 && P.ws.n[1] > 0.3, 'its windscreen raked');
    m.body.updateMatrixWorld(true);
    const rc = new THREE.Raycaster();
    for (const id of ['ws', 'rear', 'sideL', 'sideR']) {
      const g = P[id];
      const sheet = paneSheet(g, 0.012);
      const p = sheet.attributes.position, uv = sheet.attributes.uv;
      let hit = 0, tried = 0;
      for (let i = 0; i < p.count; i++) {
        const u = uv.getX(i), v = uv.getY(i);
        if (u < 0.1 || u > 0.9 || v < 0.1 || v > 0.9) continue;
        tried++;
        const o = new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i)).addScaledVector(new THREE.Vector3(...g.n), 0.05);
        rc.set(o, new THREE.Vector3(...g.n).negate());
        rc.far = 0.15;
        const h = rc.intersectObject(m.glass[0])[0];
        // (just off the glass: 1-4 cm)
        if (h && h.distance > 0.05 + 0.002 && h.distance < 0.05 + 0.05) hit++;
      }
      assert.ok(tried > 0 && hit >= 0.8 * tried, `${m.shape.family} ${id}: on the glass (${hit}/${tried})`);
    }
    // the windscreen the crash's (sim/crashGlass.js) is the same pane
    const G = windscreenOf(c);
    assert.ok(Math.abs(G.foot[0] - P.ws.quad[0][0]) < 0.01 && Math.abs(G.top[1] - P.ws.quad[3][1]) < 0.01);
    // the bonnet's snow: on the bonnet, sloping to the nose as it does
    const { pos } = snowCushion(P.bonnet, 8);
    const ys = [];
    for (let k = 0; k < pos.length; k += 3) ys.push(pos[k + 1]);
    const paint = m.paint.geometry;
    paint.computeBoundingBox();
    assert.ok(Math.max(...ys) <= paint.boundingBox.max.y + 0.03 && Math.min(...ys) > 0.5, 'on the body, not in the air');
    if (m.shape.family === 'sedan') assert.ok(pos[1] - pos[pos.length / 3 - 2] > 0.05 || ys[0] > ys[8], 'the bonnet slopes down to its nose');
    m.dispose();
  }
  // the renderer puts them there for a frosted car
  const c = newCar({ frost: 'heavy', snowOnCar: 0.05 });
  carWinter(c, { Tamb: -7, RH: 0.85 });
  const R = new CarWinterRenderer(new THREE.Group());
  R.update(0.1, { cars: [c] }, 800, () => ({ T: -7, RH: 0.85, wind: [0, 0, 0] }), [0.5, 0.2, 0.3]);
  const it = R.items.get(c);
  assert.ok(it?.shaped, 'its sheets on its shaped glass');
  assert.ok(it.panes.ws.mesh.material.uniforms.uCrys.value, 'the frost\'s crystals');
});

test('fern frost: feathers grown from scratches and specks, each pixel when it grew (thin frost shows the early ones)', () => {
  const { data, size } = frostCrystals(256, 3);
  let crystal = 0, early = 0;
  for (let i = 0; i < size * size; i++) {
    if (data[i * 4] > 100) {
      crystal++;
      if (data[i * 4 + 1] < 0.3 * 255) early++;
    }
  }
  const share = crystal / (size * size);
  assert.ok(share > 0.03 && share < 0.6, `crystals over ${(share * 100).toFixed(0)}% of it`);
  assert.ok(early > 0.05 * crystal && early < 0.9 * crystal, 'some grew first, the rest later');
});

test('the plume leaves the pipe low, drifts downwind and spreads; not a column, though the air rises over the warm pipe', () => {
  const R = new CarWinterRenderer(new THREE.Group());
  R.wind = [1.2, 0, 0];
  const c = newCar({});
  c.x = 0;
  c.z = 0;
  c.exhaust = { on: true, p: [-2.15, 0.3, -0.5], dir: [-1, -0.08, 0], v: [0, 0, 0], mist: 1, soot: 0, rate: 2e-4, puff: 0, load: 0, cold: 1, dark: 0 };
  // the air's: a breeze along +x, and the updraft its coarse cell has over the warm exhaust
  const air = () => ({ T: -7, RH: 0.85, wind: [1.2, 1.5, 0] });
  const world = { cars: [c] };
  for (let t = 0; t < 8; t += 1 / 30) R.update(1 / 30, world, 800, air);
  assert.ok(R.n > 30, `puffs (${R.n})`);
  let mx = 0, my = 0, maxY = 0, sMin = 1e9, sMax = 0;
  const xs = [];
  for (let i = 0; i < R.n; i++) {
    mx += R.pos[i * 3];
    my += R.pos[i * 3 + 1];
    maxY = Math.max(maxY, R.pos[i * 3 + 1]);
    xs.push(R.pos[i * 3]);
    sMin = Math.min(sMin, R.size[i]);
    sMax = Math.max(sMax, R.size[i]);
  }
  mx /= R.n;
  my /= R.n;
  const reach = Math.max(...xs) - -2.15;
  assert.ok(reach > 4, `downwind ${reach.toFixed(1)} m`);
  assert.ok(maxY < 1.8 && my < 1.0, `low (mean ${my.toFixed(2)} m, top ${maxY.toFixed(2)} m)`);
  assert.ok(reach > 3 * (maxY - 0.3), 'it drifts more than it rises');
  assert.ok(sMax > 4 * sMin, 'the old puffs grown');
  // its puffs curl: across the wind they wander (z spreads)
  const zs = [];
  for (let i = 0; i < R.n; i++) zs.push(R.pos[i * 3 + 2]);
  assert.ok(Math.max(...zs) - Math.min(...zs) > 0.3, 'spread across the wind');
  // a calm day: it hangs near the car
  const R2 = new CarWinterRenderer(new THREE.Group());
  R2.wind = [0, 0, 0];
  for (let t = 0; t < 6; t += 1 / 30) R2.update(1 / 30, world, 800, () => ({ T: -7, RH: 0.85, wind: [0, 0, 0] }));
  let far = 0;
  for (let i = 0; i < R2.n; i++) far = Math.max(far, Math.hypot(R2.pos[i * 3] + 2.15, R2.pos[i * 3 + 2] + 0.5));
  assert.ok(far < reach, 'calm: it stays nearer');
});
