import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/sim/world.js';
import { Simulation } from '../src/sim/simulation.js';
import { MAT } from '../src/sim/materials.js';
import { defaultWeather } from '../src/sim/weather.js';
import { followables, pickFollowable, startFollow, stepFollow, reframe, FOLLOW_SPEEDS } from '../src/cinema/followCam.js';
import { spawnCamRound, probeShot, stepCamRounds } from '../src/sim/camRound.js';
import { subjectsOf } from '../src/cinema/rig.js';

/** A field 40 m long with a wall at x = 30. */
function field() {
  const w = new World({ size: [40, 6, 10], h: 0.25, ambient: 15 });
  for (let z = 0; z < w.nz; z++) for (let x = 0; x < w.nx; x++) w.setVoxel(w.idx(x, 0, z), MAT.soil, { anchored: true });
  for (let z = 0; z < w.nz; z++) for (let y = 1; y < 12; y++) w.setVoxel(w.idx(120, y, z), MAT.concrete, { anchored: true });
  w.rebuildLists();
  return new Simulation(w, defaultWeather());
}
const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

test('the follow cam rides behind a grenade, slowed, and comes back when it lands', () => {
  const sim = field();
  const w = sim.world;
  sim.throwGrenade([2, 1.6, 5], [8, 5, 0], 8e5, 30);
  const f = pickFollowable(w, 'grenade');
  assert.ok(f, 'a grenade in the air to follow');
  const F = startFollow(f);
  assert.equal(F.speed, FOLLOW_SPEEDS.slow);
  let frames = 0, last = null, behind = 0, done = false, scaleIn = null;
  for (let i = 0; i < 2000 && !done; i++) {
    const real = 1 / 60;
    const c = stepFollow(F, real);
    if (!c.ended) {
      scaleIn = c.timeScale;
      const g = w.projectiles[0];
      // behind it along its way, looking ahead of it
      if (g.v[0] > 0.5 && c.pos[0] < g.p[0]) behind++;
      assert.ok(d(c.pos, g.p) < 2.5, 'close to it');
      frames++;
    }
    last = c;
    done = c.done;
    sim.advance(real * c.timeScale, 1);
  }
  assert.ok(frames > 30, `followed for ${frames} frames`);
  assert.ok(behind > frames * 0.8, 'from behind');
  assert.equal(scaleIn, FOLLOW_SPEEDS.slow, 'the world slowed while it flies');
  assert.ok(done && last.ended, 'it lands: the cam lingers, then is done');
  assert.equal(last.timeScale, 1, 'and the world is back to real time');
  assert.ok(w.projectiles[0].resting, 'it is lying there');
});

test('the bullet cam: a visible round along the ballistic path, the hit is the hitscan\'s when it arrives', () => {
  const sim = field();
  const w = sim.world;
  const from = [2, 1.5, 5], dir = [1, 0, 0];
  const pr = probeShot(sim, from, dir, 80);
  assert.ok(Math.abs(pr.p[0] - 30) < 0.3 && pr.wall, `the hitscan's end: the wall (${pr.p[0].toFixed(2)})`);
  const r = spawnCamRound(sim, from, dir, { weapon: 'marksman', range: 80 });
  assert.equal(w.events.filter((e) => e.type === 'shot').length, 0, 'not fired yet: it is on its way');
  const f = followables(w).find((x) => x.kind === 'bullet');
  assert.ok(f);
  const F = startFollow(f);
  assert.equal(F.speed, FOLLOW_SPEEDS.bullet);
  let mid = null, done = false, n = 0;
  for (let i = 0; i < 4000 && !done; i++) {
    const c = stepFollow(F, 1 / 60);
    if (!c.ended && r.t > r.tof * 0.4 && !mid) mid = { cam: c.pos.slice(), p: r.p.slice() };
    sim.advance((1 / 60) * c.timeScale, 1);
    done = c.done;
    n++;
  }
  assert.ok(mid && mid.cam[0] < mid.p[0] && d(mid.cam, mid.p) < 1, 'riding just behind the round');
  assert.ok(n > 60, `slowed: ${n} frames for a flight of ${(r.tof * 1000).toFixed(0)} ms`);
  assert.ok(done, 'back when it hits');
  assert.ok(r.arrived && r.hit?.wall, 'the hitscan fired on arrival, into the wall');
  const shot = w.events.find((e) => e.type === 'shot');
  assert.ok(shot && Math.abs(shot.end[0] - 30) < 0.3, 'the hit where the hitscan has it');
  assert.ok(Math.abs(r.p[0] - pr.p[0]) < 1e-6, 'the visible round ended there too');
});

test('a film camera can take what is in the air as its subject (bullet, grenade, rocket, arrow, drone)', () => {
  const sim = field();
  const w = sim.world;
  sim.fireRocket([2, 2, 5], [30, 2, 0]);
  sim.shootArrow([2, 2, 4], [25, 6, 0]);
  w.enemies.push({ p: [5, 0, 5], yaw: 0, droneP: [6, 8, 5], unit: 'Alpha', squad: 'UAV' });
  spawnCamRound(sim, [2, 1.5, 6], [1, 0, 0], { weapon: 'rifle' });
  const S = subjectsOf(w);
  for (const k of ['rocket', 'arrow', 'drone', 'bullet']) assert.ok(S.some((s) => s.kind === k), `a ${k} to follow`);
  assert.ok(S.find((s) => s.kind === 'drone').id.startsWith('drone:'));
  // the drone: from behind and above
  const F = startFollow(pickFollowable(w, 'drone'));
  stepFollow(F, 1 / 60);
  w.enemies[0].droneP = [7, 8, 5];
  const c = stepFollow(F, 1 / 60);
  assert.ok(c.pos[1] > 8 && c.pos[0] < 7, 'behind and above it');
  assert.equal(c.timeScale, 1, 'a drone in real time');
  stepCamRounds(sim, 1);
});

test('the bullet cam frames its round: close, a little up and to its side, the round well inside the picture; the round is drawn as a bullet with a trail', async () => {
  const sim = field();
  const r = spawnCamRound(sim, [2, 1.5, 5], [1, 0, 0], { weapon: 'rifle', range: 80 });
  const F = startFollow(followables(sim.world).find((x) => x.kind === 'bullet'));
  let c = null;
  for (let i = 0; i < 30; i++) {
    c = stepFollow(F, 1 / 60);
    sim.advance((1 / 60) * c.timeScale, 1);
    // (as main.js does: the camera put again on the round after the step, else it is 0.4 m ahead of it)
    c = { ...c, ...reframe(F) };
  }
  assert.ok(!c.ended);
  const dist = d(c.pos, r.p);
  assert.ok(dist > 0.12 && dist < 0.3, `close to the round (${dist.toFixed(3)} m)`);
  assert.ok(Math.abs(c.pos[2] - r.p[2]) > 0.03, 'off to its side: not straight behind it (its trail no line under the camera)');
  // the round within ~20° of where the camera looks (in the picture, not at its edge)
  const look = [c.look[0] - c.pos[0], c.look[1] - c.pos[1], c.look[2] - c.pos[2]], to = [r.p[0] - c.pos[0], r.p[1] - c.pos[1], r.p[2] - c.pos[2]];
  const cos = (look[0] * to[0] + look[1] * to[1] + look[2] * to[2]) / (Math.hypot(...look) * Math.hypot(...to));
  assert.ok(Math.acos(cos) < (20 * Math.PI) / 180, `the round in the picture (${((Math.acos(cos) * 180) / Math.PI).toFixed(1)}°)`);
  // drawn: a bullet along its flight (its tip +z), a trail behind it
  const { BrassRenderer, ROUND_SIZE } = await import('../src/render/brass.js');
  const THREE = await import('three');
  const B = new BrassRenderer(new THREE.Scene());
  B.setWorld(sim.world);
  B.update('high');
  assert.ok(B.round.visible && B.trail.visible);
  const tip = new THREE.Vector3(0, 0, 1).applyQuaternion(B.round.quaternion);
  assert.ok(tip.x > 0.99, 'pointing along its flight');
  assert.ok(Math.abs(B.round.scale.z - ROUND_SIZE.rifle.len) < 1e-9 && B.round.geometry.attributes.position.count > 60, 'a shaped round of its calibre, not a line');
});
