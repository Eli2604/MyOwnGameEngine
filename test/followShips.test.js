import { test } from 'node:test';
import assert from 'node:assert/strict';
import { followShips, battlePoints } from '../src/render/followShips.js';
import { SCENARIOS } from './scenes.js';

const ship = (X, Z, o = {}) => ({ level: 7.5, ship: { level: 7.5, body: { X, Y: 7, Z } }, ...o });
const v = (x, y, z) => ({ x, y, z });

test('follow the battle: the orbit target eased to the middle of the ships, the camera carried with it (your angle kept)', () => {
  const world = { frigates: [ship(0, 0), ship(200, 0)] };
  const cam = v(-100, 60, -300), target = v(-100, 10, -100);
  const off0 = [cam.x - target.x, cam.y - target.y, cam.z - target.z];
  for (let k = 0; k < 200; k++) followShips(cam, target, world, 1 / 30);
  assert.ok(Math.abs(target.x - 100) < 1 && Math.abs(target.z) < 1, `on the middle (${target.x.toFixed(1)}, ${target.z.toFixed(1)})`);
  // the same direction from the target as before (only farther or nearer)
  const off = [cam.x - target.x, cam.y - target.y, cam.z - target.z];
  const cos = (off[0] * off0[0] + off[1] * off0[1] + off[2] * off0[2]) / (Math.hypot(...off) * Math.hypot(...off0));
  assert.ok(cos > 0.999, 'the same angle');
  // far enough back for both
  assert.ok(Math.hypot(...off) >= 100 * 1.5 * 2 - 1, `${Math.hypot(...off).toFixed(0)} m back`);
});

test('follow the battle: they close, the camera comes in; the wheel turned, it keeps your distance a while; a sunk ship long gone is left out; the kraken when it is up', () => {
  // (240 m apart: all of them framed, under FOLLOW.apart; a mile apart the nearest is held near instead, FEAT-47)
  const world = { frigates: [ship(0, 0), ship(240, 0)] };
  const cam = v(120, 400, -1400), target = v(120, 10, 0);
  const S = {};
  for (let k = 0; k < 60; k++) followShips(cam, target, world, 1 / 30, { state: S });
  const far = Math.hypot(cam.x - target.x, cam.y - target.y, cam.z - target.z);
  world.frigates[1].ship.body.X = 60;
  for (let k = 0; k < 600; k++) followShips(cam, target, world, 1 / 30, { state: S });
  const near = Math.hypot(cam.x - target.x, cam.y - target.y, cam.z - target.z);
  assert.ok(near < far * 0.5, `in closer (${far.toFixed(0)} → ${near.toFixed(0)} m)`);
  // (your wheel: 3x farther; held there)
  cam.y = target.y + (cam.y - target.y) * 3;
  cam.z = target.z + (cam.z - target.z) * 3;
  const mine = Math.hypot(cam.x - target.x, cam.y - target.y, cam.z - target.z);
  for (let k = 0; k < 60; k++) followShips(cam, target, world, 1 / 30, { state: S });
  assert.ok(Math.abs(Math.hypot(cam.x - target.x, cam.y - target.y, cam.z - target.z) - mine) < mine * 0.02, 'your distance kept');
  world.frigates.push(ship(5000, 5000, { damage: { sunk: true, sinkT: 200 } }));
  assert.equal(battlePoints(world).length, 2, 'the sunk one left out');
  world.krakens = [{ p: [30, -20, 30], level: 7.5, state: 'seize' }, { p: [0, -60, 0], state: 'lurk' }];
  assert.equal(battlePoints(world).length, 3, 'the kraken at work, not one lurking');
  assert.equal(followShips(v(0, 0, 0), v(0, 0, 0), { frigates: [] }, 0.1), null);
});

test('the sea battle and the kraken scenes follow their ships', () => {
  for (const id of ['seaBattle', 'kraken', 'krakenStorm']) assert.equal(SCENARIOS[id].view.follow, 'ships', id);
});
