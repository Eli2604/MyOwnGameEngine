import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { diskScene } from '../src/editor/sceneKeys.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { registerEntries, normalizeEntry, getEntry } from '../src/models/modelLibrary.js';
import { vesselSpec, floatsAsShip, gangwayPose, stepGangways, SHIP_AFLOAT } from '../src/sim/shipAfloat.js';
import { bodyFromSpec, equilibrium, framePose, toWorld } from '../src/sim/buoyancy.js';
import { bodyFloorAt } from '../src/sim/walkBodies.js';

/**
 * The Port city's container ship afloat and her gangway rigged (FEAT-269, WP-PORTCITY2: sim/shipAfloat.js; her drawing in
 * her float's pose, render/floatPoses.js): she floats at her draught on an even keel, moored where she lies, rising and
 * rolling on the harbour's water; her gangway hinged on her deck, its foot on the quay, walked from one to the other,
 * following her as she rises and falls.
 */
const read = (id) => normalizeEntry(JSON.parse(readFileSync(new URL(`../public/library/objects/${id}/entry.json`, import.meta.url), 'utf8')));
const scene = diskScene('portCity');
const ids = new Set(['ships/parts/gangway']);
for (const o of scene.zones.harbour.objects) if (o.type === 'imported') ids.add(o.params.id.split('#')[0]);
registerEntries([...ids].map(read));
const SHIP = getEntry('ships/ships/container-ship');
const GW = getEntry('ships/parts/gangway');

test('her entry: a vessel of the sea, her centre of mass and her gangway; the gangway\'s numbers and hinge', () => {
  assert.ok(floatsAsShip(SHIP));
  assert.deepEqual(SHIP.vessel.afloat, { kg: 8, run: 3 });
  assert.equal(SHIP.vessel.gangway.object, 'ships/parts/gangway');
  assert.ok(SHIP.layout.points[SHIP.vessel.gangway.point], 'her gangway point');
  assert.ok(!floatsAsShip(GW), 'a gangway is not a ship');
  assert.equal(GW.gangway.length, 7);
  const hinge = GW.rig.pivots.find((p) => p.name === 'hinge');
  assert.equal(hinge.role, 'hinge');
  assert.deepEqual(hinge.at, [-GW.gangway.length / 2, GW.gangway.deck, 0]);
  for (const p of GW.parts) assert.ok(['aluminium', 'rubber'].includes(p.material), p.name);
});

test('her float: at her draught, on an even keel, stable', () => {
  const V = SHIP.vessel;
  const eq = equilibrium(bodyFromSpec(vesselSpec(V)));
  assert.ok(Math.abs(eq.draft - V.draft) < 0.05, `afloat at ${eq.draft.toFixed(3)} m, her draught ${V.draft}`);
  assert.ok(Math.abs(eq.pitch) < 0.002, `trim ${eq.pitch}`);
  assert.ok(!eq.sinks);
  assert.ok(SHIP_AFLOAT.deepWater > V.draft);
});

test('in the harbour: moored, she rises and rolls on the water; her gangway rigged to the quay and walked', () => {
  const sim = createSimulation({ ...JSON.parse(JSON.stringify(scene)), zone: 'harbour', noFire: true });
  const w = sim.world;
  const f = w.floats.find((q) => q.drawnBy === 'prop');
  assert.ok(f, 'her float');
  const prop = w.props.find((p) => p.imported === 'ships/ships/container-ship');
  assert.equal(prop.follow, 'float', 'her drawing in its pose');
  assert.equal(prop.owner, f.owner);
  assert.ok(w.props.some((p) => p.type === 'gangway' && p.owner === f.owner), 'her gangway drawn');
  const level = w.sea.level;
  assert.ok(Math.abs(f.at[1] - level) < 0.01, 'her waterline at the sea');
  const ys = [], rolls = [];
  let p0 = null;
  for (let k = 0; k < 150; k++) {
    sim.step(0.1);
    const P = f.body.pose;
    p0 ??= P.p.slice();
    ys.push(P.p[1]);
    rolls.push(P.roll);
  }
  const P = f.body.pose;
  // (moored: where she lies, her heading as she was put)
  assert.ok(Math.hypot(P.p[0] - p0[0], P.p[2] - p0[2]) < 0.05, 'she does not drift');
  assert.ok(Math.abs(P.yaw - f.yaw) < 1e-6);
  // (afloat: her keel her draught under the sea, give or take the waves; not aground, deep water under her)
  const keel = level - SHIP.vessel.draft;
  assert.ok(ys.every((y) => Math.abs(y - keel) < 0.5), `her keel ${Math.min(...ys).toFixed(2)}…${Math.max(...ys).toFixed(2)}, ${keel} at rest`);
  assert.ok(!f.body.aground);
  assert.ok(f.bottom < keel - 5, 'deep water under her');
  assert.ok(Math.max(...ys) - Math.min(...ys) > 0.005 || Math.max(...rolls) - Math.min(...rolls) > 1e-4, 'she moves on the water');
  // her gangway: rigged to the quay (its top), its head on her deck, its foot on the quay
  const g = f.gangway;
  assert.ok(g.rig, 'its foot found the quay');
  const B = w.walkBodies.find((b) => b.id === 'gangway' && b.owner === f.owner);
  assert.ok(B.R, 'turned as it hangs');
  const head = toWorld(f.body, g.head);
  assert.ok(Math.hypot(B.origin[0] - head[0], B.origin[1] - head[1], B.origin[2] - head[2]) < 1e-6, 'its head on her deck');
  const foot = [B.origin[0] + B.R[0] * g.length, B.origin[1] + B.R[3] * g.length, B.origin[2] + B.R[6] * g.length];
  assert.ok(Math.abs(foot[1] - g.rig.quay) < 0.05, `its foot ${foot[1].toFixed(3)} on the quay ${g.rig.quay}`);
  assert.ok(foot[2] < head[2] - 2, 'down her port side, over the quay');
  // walked: its floor from the quay up to her deck, no step more than a hand
  let last = null;
  for (let s = 0.2; s < g.length - 0.1; s += 0.4) {
    const x = B.origin[0] + B.R[0] * s, z = B.origin[2] + B.R[6] * s;
    const y = bodyFloorAt(w, x, z, B.origin[1] + 2);
    assert.ok(Number.isFinite(y), `its floor at ${s} m`);
    if (last !== null) assert.ok(Math.abs(y - last) < 0.15, `even underfoot at ${s} m`);
    last = y;
  }
  // she rises half a metre (a tide, a lighter load): its head goes with her, its foot stays on the quay, it hangs steeper
  const a0 = g.angle;
  f.body.Y += 0.5;
  f.body.pose = framePose(f.body);
  stepGangways(sim);
  const P2 = gangwayPose(f);
  assert.ok(Math.abs(B.origin[1] - (head[1] + 0.5)) < 0.05, 'its head with her');
  assert.ok(P2.angle > a0, 'steeper down to the quay');
  const foot2 = B.origin[1] + B.R[3] * g.length;
  assert.ok(Math.abs(foot2 - g.rig.quay) < 0.05, 'its foot still on the quay');
});
