import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CityLifeRenderer } from '../src/render/cityLife.js';
import { CrowdFigures, figureLook, FIG_FLAG } from '../src/render/crowdFigures.js';
import { FigurePool, FIGURE_BUILD } from '../src/render/figurePool.js';
import { resetFigure } from '../src/render/enemies.js';
import { OUTFITS } from '../src/world/life/crowd.js';

/** A city with nothing but its people (no streets, no cars): what render/cityLife.js draws of them. */
function city() {
  const out = (p, yaw = 0) => ({ cur: { place: { kind: 'out', p, yaw, anim: 'idle' } } });
  return {
    t: 100,
    S: { y: 0, nodes: [], edges: [] },
    cars: [],
    residents: [
      { id: 'r1', near: false, dead: false, p: [0, 0, 0], yaw: 0, cloth: [0.8, 0.1, 0.1], looks: { skin: 'dark', hairColour: '#151210' }, ...out([1, 0, 2]) },
      { id: 'r2', near: false, dead: false, p: [0, 0, 0], yaw: 0, age: 'child', cloth: [0.1, 0.5, 0.2], ...out([3, 0, 2]) },
      { id: 'r3', near: true, dead: false, p: [0, 0, 0], yaw: 0, cloth: [0.1, 0.1, 0.9], ...out([5, 0, 2]) }, // (a person of the world: render/enemies.js)
    ],
    agents: [
      { id: 'a1', role: 'police', p: [10, 0, 0], yaw: 1, anim: 'walk', speed: 1.4, outfit: OUTFITS.police },
      { id: 'a2', role: 'riot', p: [12, 0, 0], yaw: 1, anim: 'idle', speed: 1.4, outfit: OUTFITS.riot, shield: true },
      { id: 'a3', role: 'rioter', p: [14, 0, 0], yaw: 2, anim: 'run', speed: 3.3, outfit: { ...OUTFITS.rioter, cloth: [0.5, 0.1, 0.1] }, rioter: {} },
      { id: 'a4', role: 'rioter', p: [16, 0, 0], yaw: 2, anim: 'walk', speed: 1.4, outfit: { ...OUTFITS.rioter, cloth: [0.1, 0.1, 0.4] }, rioter: {} },
      { id: 'a5', role: 'rioter', p: [18, 0, 0], yaw: 2, anim: 'idle', dead: true, outfit: { ...OUTFITS.rioter, cloth: [0.1, 0.1, 0.4] }, rioter: {} },
    ],
  };
}

test('the far people: one instanced human each, in their outfit\'s colours, walking at their own phase', () => {
  const R = new CityLifeRenderer(new THREE.Group());
  const c = city();
  R.setWorld({ city: c, time: 5 });
  R.update(0.016);
  const P = R.people;
  assert.equal(P.mesh.count, 7, 'two far residents and five agents (the near one is a full figure)');
  const col = (k) => [...P.mesh.instanceColor.array.slice(k * 3, k * 3 + 3)].map((v) => +v.toFixed(3));
  const walk = (k) => [...P.walk.array.slice(k * 4, k * 4 + 4)];
  // the clothes: each his own; the police's hi-vis vest, the riot police in navy, a rioter's hood colour
  const shirts = new Set([0, 1, 2, 3, 4, 5].map((k) => col(k).join()));
  assert.equal(shirts.size, 6, 'six different shirts');
  assert.ok(col(2)[0] > 0.5 && col(2)[1] > 0.7 && col(2)[2] < 0.1, 'the officer\'s vest yellow');
  assert.ok(col(3).every((v) => v < 0.02), 'the riot police dark');
  assert.ok(col(4)[0] > col(4)[2] * 5, 'the rioter in his red');
  // what is on their heads, and the shields
  assert.equal(walk(3)[3] & FIG_FLAG.shield, FIG_FLAG.shield, 'the riot policeman\'s shield');
  assert.equal(walk(2)[3] & FIG_FLAG.shield, 0, 'no shield on a patrol officer');
  assert.equal(walk(4)[3] & FIG_FLAG.hood, FIG_FLAG.hood, 'the rioter\'s hood up');
  // the walk: a stride rate for those who go, none for those who stand; out of step with each other
  assert.equal(walk(0)[1], 0, 'a resident standing: still');
  assert.ok(walk(2)[1] > 0 && walk(2)[2] > 0, 'the officer walking');
  assert.ok(walk(4)[1] > walk(5)[1] && walk(4)[2] > walk(5)[2], 'running: faster and a longer swing than walking');
  assert.notEqual(walk(4)[0], walk(5)[0], 'two rioters out of step');
  assert.equal(walk(6)[2], 0, 'the dead: no walk');
  assert.ok(Math.abs(P.swingAt(2, 0) - P.swingAt(2, 0.3)) > 0.05, 'the legs swing as the time goes');
  // a child smaller; the dead lying
  const m = new THREE.Matrix4(), s = new THREE.Vector3(), q = new THREE.Quaternion(), p = new THREE.Vector3();
  P.mesh.getMatrixAt(1, m);
  m.decompose(p, q, s);
  assert.ok(s.y < 0.8, 'the child smaller');
  P.mesh.getMatrixAt(6, m);
  const up = new THREE.Vector3(0, 1, 0).applyMatrix4(m.setPosition(0, 0, 0));
  assert.ok(Math.abs(up.y) < 0.01, 'the dead lying down');
  // facing where they go (yaw 0 looks along +z)
  P.mesh.getMatrixAt(2, m);
  const fwd = new THREE.Vector3(0, 0, 1).applyMatrix4(m.setPosition(0, 0, 0));
  assert.ok(Math.abs(Math.atan2(fwd.x, fwd.z) - 1) < 1e-5, 'the officer facing his yaw');
});

test('the stand-in is shaped as a person, not a block: rounded, a face, hands, the period clothes and hats; one draw', async () => {
  const { crowdFigureGeometry } = await import('../src/render/crowdFigures.js');
  const g = crowdFigureGeometry();
  const tris = g.index.count / 3;
  assert.ok(tris > 700 && tris < 1300, `${tris} triangles`);
  const zones = new Set(g.attributes.aZone.array), parts = new Set(g.attributes.aPart.array);
  for (const z of [0, 1, 2, 3, 5, 6, 7, 8]) assert.ok(zones.has(z), `zone ${z}`);
  for (const p of [6, 7, 8, 9]) assert.ok(parts.has(p), `part ${p}`);
  // a townsman of the 1780s (the intro's passengers: operator/rig.js 'gentleman'): his coat, waistcoat,
  // breeches, white stockings, his tricorne
  const L = figureLook({ outfit: { id: 'gentleman', cloth: [0.33, 0.23, 0.15], waistcoat: [0.72, 0.62, 0.42], breeches: [0.24, 0.2, 0.16], hat: 'tricorne' }, looks: { skin: 'light', hairColour: '#6e6052' } });
  assert.equal(L.flags & (FIG_FLAG.tri | FIG_FLAG.coat | FIG_FLAG.stock), FIG_FLAG.tri | FIG_FLAG.coat | FIG_FLAG.stock);
  assert.ok(L.extra[0] > L.cloth[0] * 2, 'the waistcoat lighter than the coat');
  assert.ok(L.head[0] < 0.01, 'the felt hat dark');
  const R = figureLook({ outfit: { id: 'gentleman', cloth: [0.1, 0.1, 0.1], hat: 'round' } });
  assert.equal(R.flags & (FIG_FLAG.tri | FIG_FLAG.brim), FIG_FLAG.brim);
  const V = figureLook({ outfit: { id: 'period', cloth: [0.8, 0.8, 0.7], dress: [0.4, 0.2, 0.2], shawl: [0.5, 0.5, 0.3] } });
  assert.ok(V.flags & FIG_FLAG.coat, 'a long skirt');
  const C = new CrowdFigures(4);
  C.begin();
  C.add(0, 0, 0, 0, L, { speed: 1.2 });
  C.end(0);
  assert.equal(C.walk.array[3] & FIG_FLAG.tri, FIG_FLAG.tri);
  assert.ok(Math.abs(C.extra.array[0] - L.extra[0]) < 1e-6);
});

test('the far figure matches the full one: the same colours (as sRGB) and height', () => {
  const L = figureLook({ outfit: { id: 'civilian', cloth: [0.5, 0.5, 0.5] } });
  assert.ok(Math.abs(L.cloth[0] - 0.214) < 0.01, 'the cloth taken as sRGB (as the operator shader does)');
  const C = new CrowdFigures(4);
  C.mesh.geometry.computeBoundingBox();
  const h = C.mesh.geometry.boundingBox.max.y;
  assert.ok(h > 1.72 && h < 1.85, `${h.toFixed(2)} m tall, as the full figures`);
});

test('the full figures are built within a budget each frame, the nearest first, the rest waiting', () => {
  let clock = 0;
  const built = [];
  const P = new FigurePool({ now: () => clock, build: (e) => { clock += 1; built.push(e); return { e, loadout: 'unarmed' }; }, loadout: () => 'unarmed' });
  // a riot of 80 come near all at once
  const list = Array.from({ length: 80 }, (_, k) => ({ id: k, d: 80 - k, loadout: 'unarmed' }));
  let frames = 0, worst = 0;
  for (; frames < 100 && P.figs.size < 80; frames++) {
    const r = P.assign(list, (e) => e.d);
    worst = Math.max(worst, r.built);
    assert.equal(r.waiting.length + P.figs.size, 80, 'everyone has a figure or waits (and is drawn meanwhile)');
  }
  assert.ok(worst <= FIGURE_BUILD.perFrame, `at most ${FIGURE_BUILD.perFrame} a frame (${worst})`);
  assert.equal(frames, Math.ceil(80 / FIGURE_BUILD.perFrame));
  assert.equal(built[0].id, 79, 'the nearest first');
  // slow builds: no more once the frame's builds took their time (but one, always)
  const Q = new FigurePool({ now: () => clock, build: () => { clock += FIGURE_BUILD.ms; return { loadout: 'rifle' }; } });
  const r = Q.assign(list.slice(0, 10));
  assert.equal(r.built, 1, 'one slow build and the frame is done');
  assert.equal(r.waiting.length, 9);
});

test('figures given back are reused (made over), not rebuilt', () => {
  let n = 0;
  const disposed = [];
  const P = new FigurePool({
    build: (e, lo) => ({ id: ++n, loadout: lo, armed: true, group: { visible: true } }),
    reset: (f) => (f.resetFor = true),
    hide: (f) => (f.group.visible = false),
    reusable: (f) => f.armed,
    dispose: (f) => disposed.push(f),
  });
  const A = Array.from({ length: 3 }, (_, k) => ({ id: `a${k}`, loadout: 'unarmed' }));
  P.assign(A);
  const figs = A.map((e) => P.of(e));
  // they walk off; three others come
  const B = Array.from({ length: 3 }, (_, k) => ({ id: `b${k}`, loadout: 'unarmed' }));
  assert.equal(P.assign([]).built, 0);
  assert.ok(figs.every((f) => !f.group.visible), 'hidden while nobody has them');
  const r = P.assign(B);
  assert.equal(r.built, 0, 'nothing built');
  assert.deepEqual(new Set(B.map((e) => P.of(e))), new Set(figs), 'their figures reused');
  assert.equal(P.stats.reused, 3);
  assert.ok(figs.every((f) => f.resetFor), 'made over for the new ones');
  // a different loadout is a figure of its own; one that dropped its rifle is not reused
  P.of(B[0]).armed = false;
  P.assign([{ id: 'c', loadout: 'rifle' }]);
  assert.equal(P.stats.built, 4, 'an armed one built');
  assert.equal(disposed.length, 1, 'the disarmed figure disposed of');
  assert.equal(P.free.length, 2);
});

test('a pooled figure forgets the last one it drew', () => {
  const played = [];
  const f = { prev: [1, 2, 3], speed: 3, looksOf: {}, outfitShown: 'police', kitShown: {}, stainsSeen: 4, aiState: { x: 1 }, animT: 7, group: { visible: false }, play: (n) => played.push(n) };
  resetFigure(f);
  assert.equal(f.prev, null);
  assert.equal(f.outfitShown, null, 'his outfit put on again');
  assert.equal(f.kitShown, null);
  assert.equal(f.stainsSeen, 0);
  assert.equal(f.aiState, null);
  assert.ok(f.group.visible);
  assert.deepEqual(played, ['idle']);
});
