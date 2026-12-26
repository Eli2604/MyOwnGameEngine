import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { operatorClips, OperatorFigure, solve, pose0, weaponKit } from '../src/operator/rig.js';
import { astrideOn, seatRig, onAnimal, seatsOf } from '../src/sim/mounts.js';
import { mountIK, mountStandIn } from '../src/render/enemies.js';
import { CrowdFigures, CROWD_FIG, CROWD_ASTRIDE, CROWD_FOOT_X } from '../src/render/crowdFigures.js';
import { AnimalRenderer } from '../src/render/animals.js';
import { beastFigure, coatIsBare } from '../src/render/beasts.js';
import { groomBare } from '../src/sim/groom.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { diskScene } from '../src/editor/sceneKeys.js';
import HORSE from '../public/examples/rigs/horse.rig.json' with { type: 'json' };

// FEAT-321 (the user, ?scenario=fantasy, 2026-12-24: "rider on horse his legs and feet need to go either way around the
// horse. Up close they lack detail"): a mounted man's knees and feet down either side of the horse, clear of its body,
// by its rig's seat (rigs/horse.rig.json seat.*), his full figure and his stand-ins alike; close up he is drawn at the
// near rung as a walker is. FEAT-322 ("The elephtan up close starts to gain fur?"): no fur shells on a bare hide.

/** The sculpted operator in node: its skeleton and clips on stand-in meshes (as test/riders.test.js). */
function figure() {
  const geo = () => new THREE.BoxGeometry(0.05, 0.05, 0.05);
  const mat = new THREE.MeshStandardMaterial();
  const sl = solve(Object.assign(pose0(), { sling: 1 })), sl2 = solve(Object.assign(pose0(), { sling2: 1 }));
  const A = Object.assign({
    person: [geo()], carrier: geo(), sling: geo(), rifle: geo(), mag: geo(), helmet: geo(), pack: geo(), secondary: geo(), antenna: geo(), mic: geo(), foam: geo(),
    cords: [], black: mat, grenade: geo(), grenadeFuse: geo(), grenadeMat: mat, flashTex: null, drone: new THREE.Group(), goggles: new THREE.Group(), ctrl: new THREE.Group(),
    slungPos: sl.weaponPos, slungQ: sl.weapon, slung2Pos: sl2.weaponPos, slung2Q: sl2.weapon, clips: operatorClips(),
  }, weaponKit());
  const f = new OperatorFigure(A, { zones: false, loadout: 'unarmed' });
  f.play('idle');
  return f;
}
const wp = (o) => o.getWorldPosition(new THREE.Vector3());
const cm = (m) => `${(m * 100).toFixed(1)} cm`;

/** The horse's body (its rig's ragdoll capsules, at its size and turned with it): the gap from p (world) to the nearest, and which. */
function bodyGap(a, p) {
  const s = a.size ?? 1, y = a.yaw ?? 0, c = Math.cos(y), sn = Math.sin(y);
  // (p into the horse's bind frame: its left +x, ahead +z, at size 1)
  const dx = p[0] - a.p[0], dz = p[2] - a.p[2];
  const q = new THREE.Vector3((dx * c - dz * sn) / s, (p[1] - a.p[1]) / s, (dx * sn + dz * c) / s);
  let best = Infinity, at = '';
  for (const [n, P] of Object.entries(HORSE.rigs.horse.ragdoll.parts)) {
    if (!P.radius) continue;
    const L = new THREE.Line3(new THREE.Vector3(...P.a), new THREE.Vector3(...P.b));
    const d = (L.closestPointToPoint(q, true, new THREE.Vector3()).distanceTo(q) - P.radius) * s;
    if (d < best) (best = d), (at = n);
  }
  return { gap: best, at, side: q.x };
}
/** Points along a segment (world). */
const along = (A, B, n = 6) => Array.from({ length: n + 1 }, (_, k) => A.clone().lerp(B, k / n).toArray());
const horseAt = (yaw, size) => ({ species: 'horse', p: [10, 0.4, -3], yaw, size, tack: 'saddle' });

test('a knight in the saddle: his knees, shins and feet either side of the horse, clear of its body (every horse clip, turned and sized)', () => {
  const T = seatRig('horse');
  assert.ok(T, 'the horse rig has its seat');
  const clear = T.clear;
  assert.ok(clear > 0, 'and the least gap');
  for (const [yaw, size] of [[0, 1], [0.8, 1.1], [-2.4, 0.92]])
    for (const clip of ['horseRide', 'horseLance', 'horseSword', 'horseBow', 'horseBowBack']) {
      const a = horseAt(yaw, size);
      const seat = onAnimal(a, seatsOf(a)[0]);
      const e = { p: [seat[0], seat[1] - 0.45, seat[2]], yaw };
      const F = figure();
      const scene = new THREE.Scene();
      scene.add(F.group);
      F.group.position.set(...e.p);
      F.group.rotation.set(0, yaw, 0);
      F.play(clip, { fade: 0 });
      // (as render/enemies.js draws a mounted man: his clip, then the seat's IK over it)
      F.setIKPose(mountIK(F, astrideOn(a)));
      for (let k = 0; k < 6; k++) F.update(0.05);
      F.group.updateMatrixWorld(true);
      const b = F.bones;
      for (const s of ['L', 'R']) {
        const hip = wp(b['thigh' + s]), knee = wp(b['shin' + s]), foot = wp(b['foot' + s]);
        // (his thigh from its middle down against the horse's side, not in it: above that it is on the saddle, round the
        // top of the barrel; his knee, shin and foot clear of it by the rig's gap)
        for (const p of along(hip, knee).slice(3, -1)) {
          const G = bodyGap(a, p);
          assert.ok(G.gap > 0, `${clip} (yaw ${yaw}, size ${size}): his ${s} thigh in its ${G.at} (${cm(G.gap)})`);
        }
        for (const p of along(knee, foot)) {
          const G = bodyGap(a, p);
          assert.ok(G.gap > clear, `${clip} (yaw ${yaw}, size ${size}): his ${s} leg ${cm(G.gap)} from its ${G.at} (${p.map((v) => v.toFixed(2))})`);
        }
        // (his left leg down the horse's left side, his right down its right: not crossed under it)
        const side = bodyGap(a, foot.toArray()).side, kn = bodyGap(a, knee.toArray()).side;
        const want = s === 'L' ? 1 : -1;
        assert.ok(side * want > T.stirrup[0] * 0.6 && kn * want > 0.2, `${clip}: his ${s} knee and foot on its ${s === 'L' ? 'left' : 'right'} (knee ${kn.toFixed(2)}, foot ${side.toFixed(2)})`);
        // (his foot in the stirrup)
        const st = astrideOn(a).feet[s];
        assert.ok(foot.distanceTo(new THREE.Vector3(...st)) < 0.06, `${clip}: his ${s} foot in its stirrup (${cm(foot.distanceTo(new THREE.Vector3(...st)))} off)`);
      }
      // his hips over the saddle
      const mid = wp(b.thighL).add(wp(b.thighR)).multiplyScalar(0.5);
      assert.ok(mid.distanceTo(new THREE.Vector3(...astrideOn(a).hips)) < 0.03, `${clip}: his hips on the saddle`);
    }
});

test('the far crowd\'s stand-in astride too: his legs either side of the horse, not seated through it', () => {
  const T = seatRig('horse');
  for (const yaw of [0, 1.1]) {
    const a = horseAt(yaw, 1);
    const seat = onAnimal(a, seatsOf(a)[0]);
    const e = { p: [seat[0], seat[1] - 0.45, seat[2]], yaw, mount: a };
    const ms = mountStandIn(e);
    assert.ok(ms && ms.splay > 0.15, 'astride, his feet out');
    const C = new CrowdFigures(4);
    C.begin();
    C.add(ms.hip[0], ms.hip[1], ms.hip[2], yaw, { cloth: [1, 0, 0], legs: [0, 0, 1], head: [1, 1, 1], skin: [1, 0.8, 0.7] }, { astride: ms.thigh, splay: ms.splay, quat: ms.quat, pivot: CROWD_FIG.hip, seed: 1 });
    C.end(0);
    const M = new THREE.Matrix4();
    C.mesh.getMatrixAt(0, M);
    const hip = new THREE.Vector3(0, CROWD_FIG.hip, 0).applyMatrix4(M);
    assert.ok(hip.distanceTo(new THREE.Vector3(...ms.hip)) < 0.01, 'his hips on the saddle');
    for (const side of [1, -1]) {
      const x = side * CROWD_FOOT_X;
      // (his leg from the hip down: the knee, the shin, the foot)
      const pts = [0.75, 0.6, CROWD_ASTRIDE.kneeY, 0.35, 0.2, 0.04].map((y) => new THREE.Vector3(...C.legAt(0, [x, y, 0.02], side, 0)).applyMatrix4(M).toArray());
      for (const p of pts) {
        const G = bodyGap(a, p);
        assert.ok(G.gap > T.clear, `the stand-in's ${side > 0 ? 'left' : 'right'} leg ${cm(G.gap)} from the horse's ${G.at}`);
        assert.ok(G.side * side > 0, 'on its own side');
      }
    }
    // (the old stand-in: seated, his legs together through the horse)
  }
  // in a howdah, no saddle: seated in it as before
  assert.equal(astrideOn({ species: 'elephant', p: [0, 0, 0], yaw: 0 }), null);
});

test('the fantasy village\'s cavalry: the knights astride (their stirrups by their horses\' girth), the howdah\'s men over the elephant\'s back, in Edit world too', () => {
  const sim = createSimulation({ ...JSON.parse(JSON.stringify(diskScene('fantasy'))), zone: 'village', noFire: true });
  const riders = sim.world.enemies.filter((e) => e.mount);
  assert.ok(riders.filter((e) => e.mount.species === 'horse').length >= 2 && riders.filter((e) => e.mount.species === 'elephant').length >= 3, 'its knights and the howdahs\' men');
  for (const e of riders) {
    const a = e.mount;
    const S = astrideOn(a);
    if (a.species === 'horse') {
      assert.ok(S, `${e.name} astride`);
      const w = a.size ?? 1;
      assert.ok(Math.abs(Math.hypot(S.feet.L[0] - S.feet.R[0], S.feet.L[2] - S.feet.R[2]) - 2 * seatRig('horse').stirrup[0] * w) < 1e-6, 'his stirrups either side');
      assert.ok(bodyGap(a, S.feet.L).gap > seatRig('horse').clear && bodyGap(a, S.feet.R).gap > seatRig('horse').clear, `${e.name}'s stirrups clear of the horse`);
    } else {
      // (standing in the howdah: his feet on its floor, over the elephant's back)
      assert.equal(S, null);
      const q = onAnimal(a, seatsOf(a)[Math.min(e.seat ?? 0, 3)]);
      assert.ok(Math.abs(e.p[1] - q[1]) < 0.01 && e.p[1] > a.p[1] + 0.95 * 2.8 * (a.size ?? 1), `${e.name} on the howdah's floor`);
    }
  }
});

test('a rider close up is drawn at the near rung, as a walker is; farther off his low figure; never kept a stand-in once dressed', async () => {
  const { installFakeDom } = await import('./fakeDom.js');
  const doc = installFakeDom();
  const mk = doc.createElement.bind(doc);
  const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
  doc.createElement = (t) => Object.assign(mk(t), t === 'canvas' ? { getContext: () => ctx } : {});
  globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
  globalThis.cancelAnimationFrame ??= (i) => clearTimeout(i);
  const { groupRenderers, drawGroupMembers } = await import('../src/editor/groups/stage.js');
  const { loadOperatorAssets, loadAnatAssets } = await import('../src/operator/rig.js');
  const { lod } = await import('../src/render/lod.js');
  const { peopleState } = await import('../src/render/enemies.js');
  const { LEVEL, PEOPLE_FAR } = await import('../src/render/people.js');
  const { figureDressing } = await import('../src/operator/dressing.js');
  const G = await loadOperatorAssets({ lod: 'game', sync: true, distant: false });
  G.lo = await loadOperatorAssets({ lod: 'low', sync: true, distant: false });
  await loadAnatAssets({ lod: 'game', sync: true });
  await loadAnatAssets({ lod: 'low', sync: true });
  const sim = createSimulation({ ...JSON.parse(JSON.stringify(diskScene('fantasy'))), zone: 'village', noFire: true });
  const W = sim.world;
  const knight = W.enemies.find((e) => e.name === 'Knight 1');
  // (a walker beside him, a knight as he is but on foot, at his height: the same distance from the camera)
  const walker = { name: 'Walker', archetype: knight.archetype, kit: knight.kit, side: knight.side, skills: knight.skills, p: [0, 0, 0], yaw: 0, state: 'patrol', health: 100 };
  W.enemies.push(walker);
  const run = async (D) => {
    const R = groupRenderers(new THREE.Scene());
    R.men.op = G;
    // (on his open side, away from the rest of the cavalry: he is the nearest)
    const cam = [knight.p[0] - D, knight.p[1] + 0.4, knight.p[2] - 1];
    walker.p = [knight.p[0], knight.p[1], knight.p[2] - 2];
    walker.yaw = 0;
    for (let k = 0; k < 120; k++) {
      lod.begin(cam);
      W.time = (W.time ?? 0) + 1 / 30;
      drawGroupMembers(R, W, 1 / 30, new THREE.Vector3(...cam));
      if (k % 20 === 0) await new Promise((r) => setTimeout(r, 0));
    }
    const at = (e) => {
      const f = R.men.pool.of(e);
      return { lv: peopleState(e).lv, shown: !!f?.group.visible, detail: !!f?.detail, rung: f?.rung, dressing: f ? figureDressing(f) : null, standIns: R.men.crowd?.n ?? 0 };
    };
    return { k: at(knight), w: at(walker) };
  };
  const near = await run(4);
  assert.equal(near.k.lv, LEVEL.DETAIL, `the knight 4 m off at full detail (${JSON.stringify(near.k)})`);
  assert.ok(near.k.shown && near.k.detail, 'his figure shown, his full sculpt');
  assert.deepEqual(near.k.dressing, [], 'dressed: not kept his stand-in');
  assert.equal(near.k.lv, near.w.lv, 'as the walker beside him');
  assert.equal(near.k.detail, near.w.detail, 'his sculpt as the walker\'s');
  const mid = await run(PEOPLE_FAR.in - 3);
  assert.equal(mid.k.lv, LEVEL.FIGURE, `farther off his low figure (${JSON.stringify(mid.k)})`);
  assert.ok(mid.k.shown, 'still his figure, not the crowd\'s');
});

test('no fur on a near elephant: its hide one shell at every distance (its groom a bare coat); a horse keeps its coat\'s shells', () => {
  const E = beastFigure('elephant'), H = beastFigure('horse');
  assert.ok(E?.entry && H?.entry, 'their library entries read with their figures');
  assert.ok(coatIsBare(E.entry, 'elephant'), 'the elephant\'s groom: a bare hide');
  assert.ok(!coatIsBare(H.entry, 'bay'), 'the horse\'s: a coat');
  assert.equal(groomBare(null, 0.002), false);
  assert.equal(groomBare({ regions: { trunk: { len: 0.01, dens: 0 } } }, 0.002), true, 'no density: bare');
  const R = new AnimalRenderer(new THREE.Group());
  const ele = { species: 'elephant', coat: 'elephant', p: [0, 0, 0], yaw: 0, size: 1, howdah: true, seed: 0.2 };
  const horse = { species: 'horse', coat: 'bay', p: [6, 0, 0], yaw: 0, size: 1, seed: 0.4 };
  const world = { animals: [ele, horse], time: 0 };
  const shells = (a) => R.figs.get(a).merged[0].geometry.instanceCount;
  for (const d of [3, 20, 80]) {
    R.update(world, 0, 1 / 30, new THREE.Vector3(d, 2, 0));
    assert.equal(shells(ele), 1, `the elephant ${d} m off: its hide alone, no fur shells`);
  }
  R.update(world, 0, 1 / 30, new THREE.Vector3(8, 2, 0));
  assert.ok(shells(horse) > 1, 'a near horse in its coat\'s shells');
});
