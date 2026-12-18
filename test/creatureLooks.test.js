import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tickWet, krakenFoam, krakenStreams } from '../src/render/kraken.js';
import { GiantSpiderRenderer, SPIDER_FIGURE } from '../src/render/giantSpider.js';
import { partFigure } from '../src/render/partFigures.js';

/** A kraken of one arm for the water round it: its points along x, a hump of it out of the sea (level 0). */
function oneArm(heights) {
  const n = heights.length;
  const x = new Float32Array(n * 3), v = new Float32Array(n * 3), rad = new Float32Array(n);
  heights.forEach((h, k) => {
    x[k * 3] = k * 2;
    x[k * 3 + 1] = h;
    rad[k] = 1.5 - k * 0.1;
  });
  return { size: 30, p: [0, -40, 0], A: [0, 0, 1], arms: [{ n, x, v, rad }] };
}

test('kraken: white water where an arm goes through the surface, and round its mantle awash', () => {
  const K = oneArm([-3, -1, 2, 6, 8, 6, 2, -1, -4]);
  const W = K.arms.map((a) => new Float32Array(a.n));
  tickWet(K, W, 0, 0.5);
  assert.deepEqual([...W[0]].map((t) => t > 0), [false, false, true, true, true, true, true, false, false]);
  const F = krakenFoam(K, W, 0);
  assert.equal(F.length, 2, 'two places it breaks the surface');
  // (between the points either side of the level: at x 2..4 and 12..14)
  assert.ok(F.some((f) => f[0] > 2 && f[0] < 4) && F.some((f) => f[0] > 12 && f[0] < 14));
  for (const f of F) assert.ok(f[2] > 1.2 && f[3] > 0.4 && f[3] <= 0.95, 'as wide as the arm, white');
  // out a long time: still foam where it stands in the water, but less
  for (let i = 0; i < 40; i++) tickWet(K, W, 0, 0.5);
  const F2 = krakenFoam(K, W, 0);
  assert.ok(F2[0][3] < F[0][3]);
  // the mantle awash
  K.p = [0, 0, 0];
  assert.ok(krakenFoam(K, W, 0).some((f) => f[2] > 10), 'the ring round its mantle');
});

test('kraken: water streams off what is out of the sea, thinning as it has been out longer', () => {
  const K = oneArm([-3, -1, 2, 6, 8, 6, 2, -1, -4]);
  const W = K.arms.map((a) => new Float32Array(a.n));
  tickWet(K, W, 0, 0.1);
  const top = new Float32Array(30 * 3), dims = new Float32Array(30 * 4);
  const n = krakenStreams(K, W, 0, top, dims, 0, 30);
  assert.ok(n >= 2, 'from the points out of the water');
  for (let i = 0; i < n; i++) {
    assert.ok(top[i * 3 + 1] > 0, 'from over the sea');
    assert.ok(Math.abs(top[i * 3 + 1] - dims[i * 4] + 0.3) < 0.01, 'down to the sea');
    assert.ok(dims[i * 4 + 2] > 0.9, 'fresh out: wet');
  }
  for (let i = 0; i < 60; i++) tickWet(K, W, 0, 0.5);
  assert.equal(krakenStreams(K, W, 0, top, dims, 0, 30), 0, 'dried off after half a minute');
  assert.equal(krakenStreams(oneArm([-5, -4, -3, -2]), [new Float32Array(4)], 0, top, dims, 0, 30), 0, 'none under the sea');
});

test('giant spider: jointed, bristly legs (pinched at every joint, spines and setae, claws at the foot), from its figure', () => {
  const R = new GiantSpiderRenderer({ add() {}, remove() {} });
  assert.equal(R.makeShared(), true, 'its figure read (node: at once)');
  for (const [kind, spec] of Object.entries(partFigure(SPIDER_FIGURE).data.segments)) {
    const g = R.shared.segG[kind];
    const pos = g.getAttribute('position'), sh = g.getAttribute('aShell'), aj = g.getAttribute('aJ'), av = g.getAttribute('aV');
    assert.ok(aj && av, kind + ': joint and along attributes');
    // the skin's radius along it: narrower at each joint inside it than in the middle of the sclerites either side
    const radAt = (v) => {
      let best = 0, bd = 9;
      for (let i = 0; i < pos.count; i++) {
        if (sh.getX(i) !== 0) continue;
        const d = Math.abs(av.getX(i) - v);
        if (d < bd - 1e-6) (bd = d), (best = Math.hypot(pos.getX(i), pos.getZ(i)));
      }
      return best;
    };
    for (const j of spec.joints) {
      const r = radAt(j);
      assert.ok(r < radAt(j / 2) && r < radAt((j + 1) / 2), `${kind}: pinched at its joint at ${j}`);
    }
    let spines = 0, setae = 0;
    for (let i = 0; i < sh.count; i++) {
      if (sh.getX(i) < -1.5) setae++;
      else if (sh.getX(i) === -1) spines++;
    }
    assert.ok(setae >= spec.setae * 0.99, `${kind}: its pelt of setae`);
    assert.ok(spines >= spec.spines, `${kind}: its spines`);
    // (cheap enough for ten instanced legs: a few thousand triangles a segment)
    assert.ok(g.index.count / 3 < 6000, `${kind}: ${g.index.count / 3} triangles`);
  }
  // the legs' material: chitin (a clear coat), not a bright sheen that turns a dark leg pale
  assert.ok(R.shared.legM.clearcoat > 0.05 && R.shared.legM.sheen < 0.3 && R.shared.legM.sheenColor.r < 0.2);
});

test('pasture: the opening camera frames the herds (the horses, sheep, cattle, deer and the elephant in view, one herd near)', async () => {
  const THREE = await import('three');
  const { SCENARIOS, cloneScene } = await import('../src/scenarios.js');
  const { createSimulation } = await import('../src/sim/createSimulation.js');
  const sc = cloneScene(SCENARIOS.pasture);
  const sim = createSimulation(sc);
  sim.step(sim.dt);
  const c = new THREE.PerspectiveCamera(50, 1100 / 660, 0.1, 1000);
  c.position.set(...sc.view.camera);
  // (inside the place: from outside it the place's edge filled half the frame)
  assert.ok(sc.view.camera[0] > 0 && sc.view.camera[0] < sc.world.size[0] && sc.view.camera[2] > 0 && sc.view.camera[2] < sc.world.size[2], 'the camera inside the place');
  c.lookAt(...sc.view.target);
  c.updateMatrixWorld();
  const V = new THREE.Vector3();
  let seen = 0, all = 0, near = Infinity;
  for (const a of sim.world.animals) {
    if (!['horse', 'sheep', 'cattle', 'deer', 'elephant'].includes(a.species)) continue;
    all++;
    V.set(a.p[0], a.p[1] + 0.8, a.p[2]).project(c);
    if (Math.abs(V.x) < 0.95 && Math.abs(V.y) < 0.95 && V.z < 1) {
      seen++;
      near = Math.min(near, Math.hypot(a.p[0] - c.position.x, a.p[2] - c.position.z));
    }
  }
  assert.ok(seen >= 0.85 * all, `${seen} of ${all} in view`);
  assert.ok(near < 40, `the nearest herd ${near.toFixed(0)} m off`);
});

test('monkeys: no part of the body stretched off it in any pose (the rump was hung on the root and drawn out to the ground sitting)', async () => {
  const THREE = await import('three');
  const { MonkeyRenderer } = await import('../src/render/monkeys.js');
  for (const species of ['macaque', 'capuchin', 'langur'])
    for (const anim of ['walk', 'run', 'climb', 'leap', 'hang', 'sit', 'eat', 'groom', 'groomed', 'call', 'alert', 'dead']) {
      const R = new MonkeyRenderer({ add() {}, remove() {} });
      // (at the middle level's distance: the coarsest made first with no worker, then that one)
      const W = { monkeys: [{ species, p: [0, 0, 0], yaw: 0, anim, phase: 0.3, speed: 1, look: [1, 0.5, 2] }] };
      for (let k = 0; k < 2; k++) R.update(W, 1, 0.03, new THREE.Vector3(8, 1, 1));
      const F = [...R.figs.values()][0];
      assert.equal(F.lod, 1);
      const mesh = F.mesh;
      mesh.parent.updateMatrixWorld(true);
      mesh.skeleton.update();
      const g = mesh.geometry, idx = g.index.array, P = g.attributes.position;
      const pos = (i) => mesh.applyBoneTransform(i, new THREE.Vector3().fromBufferAttribute(P, i));
      const at = (i) => new THREE.Vector3().fromBufferAttribute(P, i);
      // (each edge against itself at rest: drawn out by no more than a few centimetres where a joint folds)
      let worst = 0;
      for (let t = 0; t < idx.length; t += 3)
        for (const [i, j] of [[idx[t], idx[t + 1]], [idx[t + 1], idx[t + 2]], [idx[t + 2], idx[t]]]) worst = Math.max(worst, pos(i).distanceTo(pos(j)) - at(i).distanceTo(at(j)));
      assert.ok(worst < 0.08, `${species} ${anim}: an edge drawn out ${worst.toFixed(3)} m`);
    }
});

test("the water streaming off the kraken's arms is lit as the scene is (a fixed white glowed at night: bright columns, out of focus discs)", async () => {
  const THREE = await import('three');
  const { KrakenRenderer } = await import('../src/render/kraken.js');
  const R = new KrakenRenderer(new THREE.Group());
  const night = new THREE.Color(0.12, 0.14, 0.22);
  R.update({ krakens: [], sea: { level: 0 } }, 0, 0.1, new THREE.Vector3(), { night: 1, light: night });
  const L = R.streams.material.uniforms.uLight.value;
  assert.ok(L.r < 0.2 && L.g < 0.2 && L.b < 0.3, `dim at night: ${L.toArray().map((v) => v.toFixed(2))}`);
});
