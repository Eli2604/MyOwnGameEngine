import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SprayCloud, KIND } from '../src/sim/waveSpray.js';
import { WaveSprayRenderer, greyed, SPRAY_AMB_GREY } from '../src/render/waveSpray.js';
import { makeGlare } from '../src/render/frigateSail.js';

const ENV = { wind: (x, y, z, o) => ((o[0] = 4), (o[1] = 0), (o[2] = 0), o), seaY: () => 0, seaTop: 1, T: 15, rh: 0.85, t: 0, drift: [4, 0], turb: 0.5 };

test('a round shot’s splash: a column of water ~10–15 m high, a few big parcels far off, more near; it bursts at the top', () => {
  for (const far of [false, true]) {
    const C = new SprayCloud(2000);
    const n = C.emitColumn({ p: [0, 0, 0], spray: 200, vUp: 20, r: 0.9 }, { far });
    assert.ok(far ? n <= 10 : n >= 20, `${n} parcels ${far ? 'far' : 'near'}`);
    let top = 0;
    let burst = false;
    for (let k = 0; k < 240; k++) {
      C.step(1 / 60, ENV);
      for (let i = 0; i < C.n; i++) {
        top = Math.max(top, C.py[i]);
        if (C.kind[i] === KIND.DROP) burst = true;
      }
    }
    assert.ok(top > 9 && top < 22, `${far ? 'far' : 'near'}: up to ${top.toFixed(1)} m`);
    assert.ok(burst, 'the jets burst into drops at the top');
    // (big enough to read far off: a metre and more of spread)
    const C2 = new SprayCloud(100);
    C2.emitColumn({ p: [0, 0, 0], spray: 200, vUp: 20, r: 0.9 }, { far });
    assert.ok(C2.sig[0] >= (far ? 0.9 : 0.45), `σ ${C2.sig[0].toFixed(2)} m`);
  }
});

test('the spray’s drawing throws a shot’s column at 450 m (a plain splash only within 90 m)', () => {
  const R = new WaveSprayRenderer(new THREE.Group());
  const mean = [0, 0, 0];
  const shot = { kind: 'splash', shot: true, p: [450, 0, 0], spray: 200, vUp: 20, r: 0.9, v: [0, 0, 0] };
  R.foam = [];
  R.time = 0;
  R.world = { sea: { level: 0 } };
  R.boatEvent(shot, 450, mean);
  assert.ok(R.cloud.n >= 6, `${R.cloud.n} parcels for the far column`);
  assert.equal(R.foam.length, 1, 'white water at its foot');
  const n0 = R.cloud.n;
  R.boatEvent({ kind: 'splash', p: [450, 0, 0], spray: 20, vUp: 6, r: 0.4, v: [0, 0, 0] }, 450, mean);
  assert.equal(R.cloud.n, n0, 'an oar’s splash that far is not drawn');
  // near: the full column
  R.boatEvent({ ...shot, p: [40, 0, 0] }, 40, mean);
  assert.ok(R.cloud.n - n0 >= 20, `${R.cloud.n - n0} parcels near`);
});

test('the guns’ glare: added at the port, fading out within its life; one draw of points, never under 5 px', () => {
  const root = new THREE.Group();
  const G = makeGlare(root);
  assert.ok(root.children.includes(G.points));
  G.add(new THREE.Vector3(1, 2, 3), 3, 0.15);
  G.add(new THREE.Vector3(3, 2, 3), 2, 0.1);
  G.update(0.02);
  assert.equal(G.points.geometry.drawRange.count, 2);
  assert.ok(G.points.visible);
  const a = G.points.geometry.getAttribute('aAlpha').array;
  assert.ok(a[0] > 0.7 && a[1] > 0.6);
  G.update(0.09);
  assert.equal(G.points.geometry.drawRange.count, 1, 'the shorter gone');
  G.update(0.1);
  assert.equal(G.points.geometry.drawRange.count, 0);
  assert.equal(G.points.visible, false);
  assert.match(G.points.material.vertexShader, /clamp\(px, 5\.0/);
  for (let k = 0; k < 100; k++) G.add(new THREE.Vector3(k, 0, 0), 2, 1);
  G.update(0.01);
  assert.equal(G.points.geometry.drawRange.count, 48, 'at most 48');
});

test("the sea's spray at night: lit by the night sky's light greyed, not a saturated blue cloud (its luminance kept)", () => {
  const night = new THREE.Color(0x5a6ea8).multiplyScalar(0.6 * 0.73);
  const lum = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  const l0 = lum(night);
  const g = greyed(night.clone(), SPRAY_AMB_GREY);
  assert.ok(Math.abs(lum(g) - l0) < 1e-9, 'as bright');
  assert.ok(g.b / g.r < 1.5 && night.b / night.r > 3, `blue over red ${(night.b / night.r).toFixed(2)} -> ${(g.b / g.r).toFixed(2)}`);
  // (and the renderer uses it: its ambient uniform greyed)
  const R = new WaveSprayRenderer(new THREE.Group());
  R.world = { sea: { level: 0 }, waveImpacts: [] };
  R.update(0.016, { cam: [0, 2, 0], weather: { windSpeed: 3, windDir: 0 }, sun: null, amb: night.clone(), scale: 800 });
  const u = R.material.uniforms.uAmb.value;
  assert.ok(Math.abs(u.b / u.r - g.b / g.r) < 1e-6);
});

test('the spray’s program compiled with the scene’s: its points drawn empty the first frame (not culled), then culled by their sphere', () => {
  const R = new WaveSprayRenderer(new THREE.Group());
  const P = R.points;
  assert.equal(P.frustumCulled, false, 'not culled till first drawn');
  assert.equal(P.geometry.drawRange.count, 0, 'empty');
  P.onBeforeRender();
  assert.equal(P.frustumCulled, true, 'culled again once drawn');
  assert.equal(P.onBeforeRender, THREE.Object3D.prototype.onBeforeRender, 'its own again');
});
