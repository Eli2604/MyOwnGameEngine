import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Frigate } from '../src/vehicles/water/frigateSim.js';
import { catenary, cablePoints, ANCHOR } from '../src/vehicles/water/anchors.js';

const D = Math.PI / 180;
const A = 'bower.starboard';

test('the cable hangs as a catenary: slack, lying on the bottom; taut as the ship drifts back; the pull rises steeply with the scope run out', () => {
  const h = 16, S = 60;
  const slack = catenary(20, h, S);
  assert.ok(!slack.taut && slack.lying > 30 && slack.H < 100, `close in: ${slack.lying.toFixed(0)} m on the bottom, ${slack.H.toFixed(0)} N`);
  const mid = catenary(50, h, S);
  const far = catenary(55, h, S);
  assert.ok(mid.H > slack.H && far.H > mid.H && mid.lying > 0, `50 m off: ${(mid.H / 1000).toFixed(1)} kN, 55 m: ${(far.H / 1000).toFixed(1)} kN`);
  // the hanging part's shape: a catenary down from the hawse to where it touches the bottom
  const pts = cablePoints([0, h, 0], [50, 0, 0], mid.H, S, ANCHOR.wSub, 24);
  assert.deepEqual(pts[0], [0, h, 0]);
  assert.ok(pts.every((p, k) => k === 0 || p[1] <= pts[k - 1][1] + 1e-9), 'it falls all the way down');
  assert.ok(pts.some((p) => p[1] < 0.01 && p[0] < 49), 'some of it lies along the bottom');
  // beyond its length it stretches: the pull leaps
  const taut = catenary(Math.sqrt(S * S - h * h) + 0.5, h, S);
  assert.ok(taut.taut && taut.H > 5 * far.H, `taut: ${(taut.H / 1000).toFixed(0)} kN`);
});

test('let go, the anchor falls through the water to the bottom (a puff of sediment), the cable running out and the capstan turning backwards; she drifts back on it and lies head to wind', () => {
  // the wind blowing towards −x: she lies head to it heading 0; let go with her beam to it
  const s = new Frigate({ heading: Math.PI / 2 });
  const env = { wind: { speed: 10, dir: 180 }, floor: () => -12, near: false };
  assert.equal(s.letGo('bower.port').ok, true);
  assert.equal(s.letGo('bower.port').ok, false, 'once');
  const a = s.anchors['bower.port'];
  const y0 = a.p[1];
  let t = 0;
  let wet = false;
  let maxV = 0;
  while (a.state === 'falling' && t < 20) {
    s.step(1 / 30, env);
    t += 1 / 30;
    if (a.p[1] < 0) wet = true;
    maxV = Math.max(maxV, -a.v[1]);
  }
  assert.equal(a.state, 'bottom');
  assert.ok(wet && t > 2 && t < 8, `on the bottom after ${t.toFixed(1)} s, ${(y0 + 12).toFixed(1)} m down`);
  assert.ok(maxV < 12, `through the water at no more than ${maxV.toFixed(1)} m/s`);
  assert.ok(Math.abs(a.p[1] - (-12 + 0.15)) < 1e-6, 'on the sea bed');
  const sed = s.fx.find((e) => e.kind === 'sediment');
  assert.ok(sed && Math.abs(sed.p[1] + 11.85) < 0.01, 'a puff of sediment off the bottom');
  assert.ok(a.out > 12 && s.capstan.angle < -10 && !s.capstan.pawls, `${a.out.toFixed(1)} m of cable out, the capstan run back ${(-s.capstan.angle / (2 * Math.PI)).toFixed(1)} turns, its pawls off`);
  // veered to its scope (three times the depth, and some), she drifts back and swings head to wind
  for (let k = 0; k < 30 * 600; k++) s.step(1 / 30, env);
  assert.ok(Math.abs(a.out - a.scope) < 1e-6 && a.scope > 50 && a.scope < 70, `scope ${a.scope.toFixed(0)} m`);
  const hawse = s.toWorld(a.def.hawse.out);
  const off = Math.hypot(hawse[0] - a.p[0], hawse[2] - a.p[2]);
  assert.ok(off > 25 && off < a.out, `lying ${off.toFixed(0)} m off her anchor`);
  assert.ok(Math.abs(Math.atan2(Math.sin(s.body.yaw), Math.cos(s.body.yaw))) < 30 * D, `swung head to wind (heading ${(s.body.yaw / D).toFixed(0)}°)`);
  assert.ok(hawse[0] < a.p[0], 'downwind of it');
  assert.ok(a.H > 500 && a.H < a.hold, `held: ${(a.H / 1000).toFixed(1)} kN, the anchor holds ${(a.hold / 1000).toFixed(0)} kN`);
  // the wind veers: she swings to it round her anchor
  env.wind = { speed: 10, dir: 90 };
  for (let k = 0; k < 30 * 600; k++) s.step(1 / 30, env);
  const yaw = Math.atan2(Math.sin(s.body.yaw), Math.cos(s.body.yaw));
  assert.ok(Math.abs(yaw - Math.PI / 2) < 35 * D, `swung to the new wind (heading ${(yaw / D).toFixed(0)}°)`);
  const hw2 = s.toWorld(a.def.hawse.out);
  assert.ok(hw2[2] > a.p[2] + 15, 'downwind of her anchor again');
});

test('weighed: the capstan turned by its bars hauls the cable in (its pawls clicking), heaves her up to the anchor, breaks it out and brings it home', () => {
  const s = new Frigate({});
  const env = { wind: { speed: 6, dir: 180 }, floor: () => -10, near: false };
  s.letGo(A, { scope: 40 });
  for (let k = 0; k < 30 * 300; k++) s.step(1 / 30, env);
  const a = s.anchors[A];
  assert.equal(a.out, 40);
  // the men cannot heave against more than they can push: the capstan stands
  s.weigh(A, 0.5, 10);
  for (let k = 0; k < 30 * 5; k++) s.step(1 / 30, env);
  assert.ok(s.capstan.stalled && a.out === 40, 'a weak crew: it stands, held by its pawls');
  s.weigh(A, 0.5);
  const ang0 = s.capstan.angle;
  const out0 = a.out;
  let maxTorque = 0, broke = null, t = 0;
  while (a.state !== 'stowed' && t < 600) {
    s.step(1 / 30, env);
    t += 1 / 30;
    maxTorque = Math.max(maxTorque, s.capstan.torque);
    if (a.state === 'hanging' && broke == null) broke = t;
  }
  assert.equal(a.state, 'stowed', `home at her cathead after ${t.toFixed(0)} s`);
  const turns = (s.capstan.angle - ang0) / (2 * Math.PI);
  assert.ok(Math.abs(turns * s.L.capstan.haulPerTurn - out0) < 1, `${turns.toFixed(1)} turns of the capstan hauled ${out0} m in`);
  // 0.5 rad/s: 0.23 m/s of cable
  assert.ok(Math.abs(t - out0 / ((0.5 * s.L.capstan.haulPerTurn) / (2 * Math.PI))) < 5, `at the capstan's pace (${t.toFixed(0)} s)`);
  assert.ok(s.capstan.clicks >= Math.floor(turns * 8) - 1, `${s.capstan.clicks} clicks of the pawls`);
  assert.ok(broke != null && broke < t, 'broken out of the ground on the way');
  assert.ok(s.fx.some((e) => e.kind === 'breakOut') && s.fx.some((e) => e.kind === 'catted'));
  assert.ok(maxTorque > 3000 && maxTorque < 2e5, `the torque at the drum up to ${(maxTorque / 1000).toFixed(1)} kN·m`);
});

test('an anchor pulled harder than it holds drags, and digs itself in as it drags', () => {
  const s = new Frigate({});
  s.letGo(A, { scope: 30 });
  const env = { wind: { speed: 4, dir: 180 }, floor: () => -8, near: false };
  for (let k = 0; k < 30 * 120; k++) s.step(1 / 30, env);
  const a = s.anchors[A];
  const p0 = a.p.slice();
  const dug0 = a.dug;
  // a squall: 30 m/s on her bow
  env.wind = { speed: 30, dir: 180 };
  let dragged = 0;
  for (let k = 0; k < 30 * 120; k++) {
    s.step(1 / 30, env);
    dragged = Math.max(dragged, a.dragging ?? 0);
  }
  const moved = Math.hypot(a.p[0] - p0[0], a.p[2] - p0[2]);
  assert.ok(dragged > 0 && moved > 0.3, `it dragged ${moved.toFixed(1)} m`);
  assert.ok(a.dug > dug0, `bedding in (${dug0.toFixed(2)} → ${a.dug.toFixed(2)})`);
});
