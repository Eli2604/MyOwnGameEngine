import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { diskScene } from '../src/editor/sceneKeys.js';
import { placeNear } from '../src/render/places.js';
import { ProxyRenderer } from '../src/render/proxies.js';
import { FAR_VIEW, farPlan, farRung, farCost, farGroup, placeSwitch, boxGap, vehicleFar, boardFar, placeBoxes, keptView } from '../src/render/farView.js';
import { projection } from '../src/render/lod.js';

/**
 * The region seen from afar (FEAT-318, WP-REGION2: render/farView.js, src/files/rules/farView.json): the mouse camera's
 * place switching, what the load builds from the start view and what is drawn for the places not built.
 */
const scene = diskScene('region');
const Z = scene.zones;
const START = scene.startZone;
const cam = Z[START].view.camera;
const target = Z[START].view.target;
const boxes = placeBoxes(Z, START);

test('the mouse camera: from the start view no other place takes over, the orbit point kept', () => {
  assert.ok(farGroup(Z[START]), 'the region is a far group');
  // (the old rule: the place under the camera, 90 m up over the country: it took over at once, and the orbit point
  // was put a metre ahead of the camera, the mouse turning the view about itself)
  assert.equal(placeNear(boxes, cam), 'country2', 'by the camera: the country under it');
  // (the new: the place the camera looks at, the start place itself)
  assert.equal(placeNear(boxes, target), null, 'by the target: none');
  // a place you pan to takes over only near and built
  const e = boxes.find((b) => b.name === 'eastgate');
  const size = e.max.map((v, k) => v - e.min[k]);
  assert.equal(placeSwitch({ dCam: boxGap(cam, e.min, size), built: true, far: true }), false, 'far from the camera: not');
  assert.equal(placeSwitch({ dCam: 40, built: false, far: true }), false, 'not built: built first');
  assert.equal(placeSwitch({ dCam: 40, built: true, far: true }), true, 'near and built: it runs');
});

// Both worlds of places with a start place (the region, Fantasy: the user, 2026-12-24, "the camera navigation is
// different here than other scenes"): their start cameras stand outside their place, by a neighbour.
for (const id of ['region', 'fantasy']) {
  test(`${id}: the start view keeps its place, and a place taking over keeps the orbit`, () => {
    const S = diskScene(id);
    const zd = S.zones[S.startZone];
    const B = placeBoxes(S.zones, S.startZone);
    const [sx, sy, sz] = zd.world.size;
    // (the orbit's point as render/view.js setWorld puts it: the scene's view.target, else the box's middle)
    const tg = zd.view.target ?? [sx / 2, sy * 0.22, sz / 2];
    assert.ok(placeNear(B, zd.view.camera), `${id}: by the camera a neighbour took over (the old rule)`);
    assert.equal(placeNear(B, tg), null, `${id}: by what the camera looks at, none`);
    // a neighbour taking over: the camera and its point moved together, their offset (the orbit) the same
    const next = B.find((b) => !b.active);
    const K = keptView(zd.view.camera, tg, zd.origin, S.zones[next.name].origin);
    const off = (c, t) => c.map((v, k) => v - t[k]);
    assert.deepEqual(off(K.camera, K.target).map((v) => +v.toFixed(6)), off(zd.view.camera, tg).map((v) => +v.toFixed(6)));
    const dist = Math.hypot(...off(K.camera, K.target));
    assert.ok(dist > 5, `${id}: the orbit's point ${dist.toFixed(1)} m from the camera, not a metre`);
  });
}

test('the load from the start view: only the places near the camera built, the rest their far rung', () => {
  const plan = farPlan(Z, START, cam, { proj: projection(1080, 50) });
  assert.equal(plan.length, 12, 'the twelve other places in the open (not the 169 insides)');
  const built = plan.filter((q) => q.build).map((q) => q.name).sort();
  assert.deepEqual(built, ['country2', 'portCity', 'portCityCoast'], 'the three near the camera');
  for (const q of plan) assert.equal(q.build, q.gap <= FAR_VIEW.buildNear, q.name);
  // (one built stays built till beyond dropFar: no build and drop as the camera moves a little)
  const again = farPlan(Z, START, cam, { built: new Set(['eastgateAirport']) });
  assert.ok(again.find((q) => q.name === 'eastgateAirport').build, 'kept within dropFar');
});

test('the draw list from the start view: each far place one draw, within the budget', () => {
  const plan = farPlan(Z, START, cam, { proj: projection(1080, 50) });
  const R = new ProxyRenderer(new THREE.Scene());
  R.update(plan.map((q) => ({ name: q.name, offset: q.offset, hint: Z[q.name].proxy, size: Z[q.name].world.size, sea: Z[q.name].proxy?.sea ?? 0, far: farRung(Z[q.name]) })));
  let draws = 0, tris = 0, instances = 0;
  R.group.traverse((o) => {
    if (!o.isMesh) return;
    draws++;
    const n = o.isInstancedMesh ? o.count : 1;
    instances += n;
    tris += ((o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3) * n;
  });
  assert.equal(draws, 12, 'one draw a place');
  // (the cities' buildings as boxes: their walls and roofs)
  const city = farRung(Z.portCity);
  assert.equal(city.length, 1 + 2 * Z.portCity.objects.filter((o) => o.type === 'cityBuilding').length, 'the ground, each building its walls and roof');
  const tall = city.slice(1).reduce((m, b) => Math.max(m, b.y + b.h), 0);
  assert.ok(tall > 10 && tall < Z.portCity.world.size[1] + 2, `the tallest as tall as the city (${tall.toFixed(1)} m)`);
  const cost = plan.reduce((t, q) => {
    const c = farCost(farRung(Z[q.name]));
    return { draws: t.draws + c.draws, triangles: t.triangles + c.triangles };
  }, { draws: 0, triangles: 0 });
  assert.equal(cost.draws, draws);
  assert.equal(cost.triangles, tris);
  // (the far places a sliver of the frame's budget: the columns they were drawn as were ~2.4 M instances)
  assert.ok(instances < 2000, `${instances} boxes`);
  assert.ok(tris < FAR_VIEW.budget.triangles / 100, `${tris} triangles`);
  assert.ok(draws < FAR_VIEW.budget.draws / 20, `${draws} draws`);
});

test('far vehicles and boards: plain bodies and hidden', () => {
  assert.equal(vehicleFar(FAR_VIEW.vehicles.modelFar - 1), false);
  assert.equal(vehicleFar(FAR_VIEW.vehicles.modelFar + 1), true);
  assert.equal(boardFar(FAR_VIEW.vehicles.boardFar + 1), true);
});
