import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { diskScene } from '../src/editor/sceneKeys.js';
import { portObjects } from '../tools/authoring/makePortFiles.mjs';

/**
 * The port's things as library objects, not voxels (FEAT-269, WP-CITY; tools/authoring/makePortFiles.mjs): the container
 * ship, the rail wagons and their locomotive, the light masts are 📦 objects placed in the Port city's scene where the
 * voxel models of models/port.js stood; the ship's numbers in her entry are the terminal's ship's.
 */
const scene = diskScene('portCity');
const entry = (id) => JSON.parse(readFileSync(new URL(`../public/library/objects/${id}/entry.json`, import.meta.url), 'utf8'));
const placed = (zd, id) => zd.objects.filter((o) => o.type === 'imported' && o.params.id.split('#')[0] === id);

test('the Port city places the port objects, no voxel ship, wagons or light masts', () => {
  for (const [k, zd] of Object.entries(scene.zones)) for (const o of zd.objects ?? []) assert.ok(!['containerShip', 'railWagons', 'lightMast'].includes(o.type), `${k}: ${o.type} still a voxel model`);
  const H = scene.zones.harbour;
  const ship = placed(H, 'ships/ships/container-ship');
  assert.equal(ship.length, 1);
  const T = H.terminal.ship;
  // (where the voxel ship lay: along the quay, her keel at the terminal's)
  assert.deepEqual([ship[0].x, ship[0].z], [T.x, T.z]);
  assert.equal(ship[0].y, -6, 'her keel where the voxel model had it');
  assert.equal(placed(H, 'props/lights/yard-light-mast').length, 6);
  assert.equal(placed(scene.zones.highway, 'props/lights/road-light-mast').length, 9);
  assert.equal(placed(H, 'vehicles/rail/shunting-loco').length, 1);
  assert.equal(placed(H, 'vehicles/rail/container-wagon').length, 15);
  // the boxes on the wagons: the container objects in a line's look, on a wagon's deck
  const boxes = [...placed(H, 'props/containers/container-40'), ...placed(H, 'props/containers/container-20')];
  assert.ok(boxes.length > 10);
  for (const b of boxes) assert.match(b.params.id, /#\w+/, 'in a line’s look');
});

test("the container ship's entry: her numbers the terminal's, her bays named", () => {
  const E = entry('ships/ships/container-ship');
  const T = scene.zones.harbour.terminal.ship;
  for (const k of ['length', 'beam', 'depth', 'draft']) assert.equal(E.vessel[k], T[k], k);
  assert.equal(E.vessel.bays, 8);
  assert.equal(Object.keys(E.layout.points).filter((k) => k.startsWith('bay')).length, 8);
  assert.deepEqual(E.collision, { mode: 'voxels', cell: 1 });
  for (const p of E.parts) assert.ok(['steel', 'glass'].includes(p.material), `${p.name}: a library material`);
  for (const id of ['vehicles/rail/container-wagon', 'vehicles/rail/shunting-loco', 'props/lights/yard-light-mast', 'props/lights/road-light-mast']) assert.ok(entry(id).parts.length >= 2, id);
});

test('the replacement: run again it changes nothing', () => {
  const H = scene.zones.harbour;
  assert.deepEqual(portObjects(H.objects), H.objects);
  // a voxel train: its loco, wagons and boxes, the same for its seed
  const a = portObjects([{ type: 'railWagons', params: { wagons: 3, fill: 1, seed: 4 }, x: 0, z: 5, y: 7 }]);
  assert.deepEqual(a, portObjects([{ type: 'railWagons', params: { wagons: 3, fill: 1, seed: 4 }, x: 0, z: 5, y: 7 }]));
  assert.equal(a.filter((o) => o.params.id === 'vehicles/rail/container-wagon').length, 3);
  assert.ok(a.filter((o) => o.params.id.startsWith('props/containers/')).length >= 3);
});
