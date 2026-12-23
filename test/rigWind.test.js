// FEAT-169, the rest: the Rig's weather on a rig of pivots (the frigate's sails, flags and cords on her simulation's
// cloth and lines in the Rig's wind: render/rigShipWeather.js; the tank stands) and on an animal (its tail, ears, head
// and lean, its fur, its stride into a gale: rig/rigWind.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { installFakeDom } from './fakeDom.js';

installFakeDom();
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
if (!globalThis.localStorage) globalThis.localStorage = mem();

const SW = await import('../src/render/rigShipWeather.js');
const RW = await import('../src/rig/rigWind.js');
const { buildRiggedFigure, poseRigged } = await import('../src/render/riggedObject.js');
const { rigTargetForEntry } = await import('../src/rig/objects.js');
const { skillRows } = await import('../src/rig/standIn.js');
const { buildFittedBeast } = await import('../src/render/fittedBeast.js');
const { poseBeast } = await import('../src/render/beasts.js');

const LIB = new URL('../public/library/objects/', import.meta.url);
const entryOf = (id) => JSON.parse(fs.readFileSync(new URL(`${id}/entry.json`, LIB), 'utf8'));

/** The world's hanging-cloth drawing as far as it is asked here (its sail look draws on a canvas: none in node). */
class StubSheets {
  constructor(g) {
    this.group = g;
    this.cloths = new Map();
  }
  begin() {}
  end() {}
  clear() {
    this.cloths.clear();
  }
  draw(N) {
    this.cloths.set(N, { mesh: null });
  }
  prune(nets) {
    for (const N of this.cloths.keys()) if (!nets.includes(N)) this.cloths.delete(N);
  }
}
/** The frigate's figure on its pivots, a mesh a part of hers named as the library's (no .glb read in node). */
function frigateFigure(E) {
  const placed = new THREE.Group();
  for (const p of E.parts ?? []) {
    const name = String(p.name).replace(/^object \/ /, '');
    const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ name }));
    m.name = name;
    placed.add(m);
  }
  return buildRiggedFigure(E, { fit: 3.6, placed });
}

test('the frigate in the Rig’s wind: her sails’ cloth bellies downwind, her cords sag, her flags stream, her yards trimmed; the baked canvas hidden', async () => {
  const E = entryOf('ships/ships/frigate');
  assert.ok(SW.isFrigateEntry(E));
  assert.deepEqual(SW.layoutOffset(E.rig).map((v) => Math.round(v * 100) / 100), [-5.51, 5.45, 0], 'her layout into the figure: by her fore yards');
  const F = frigateFigure(E);
  await F.ready;
  let W = { speed: 0, dir: Math.PI / 2, gust: 0, rain: 0 };
  const L = await SW.shipWeather(F, E, () => W, { Sheets: StubSheets });
  assert.ok(L, 'a layer for her');
  // still air: the baked sails stand, nothing simulated
  poseRigged(F, 'stand', 0);
  L.update('stand', 0, 1 / 30);
  assert.equal(L.active, false);
  assert.equal(L.steps, 0);
  const sail = F.merged.find((m) => m.material.name === 'Main sails');
  assert.equal(sail.visible, true);
  // a strong wind across her (towards +z: from starboard, to port)
  W = { speed: 14, dir: Math.PI / 2, gust: 0, rain: 0 };
  let t = 0;
  for (let k = 0; k < 30 * 12; k++) {
    poseRigged(F, 'stand', t);
    L.update('stand', t, 1 / 30);
    t += 1 / 30;
  }
  assert.equal(L.active, true);
  assert.equal(sail.visible, false, 'the baked canvas hidden');
  assert.equal(F.merged.find((m) => m.material.name === 'Hull: ochre strake').visible, true, 'her hull as it was');
  assert.ok(L.steps >= 300, `her simulation stepped (${L.steps})`);
  const top = L.ship.sails.mainTopsail;
  assert.ok(top.net && top.belly > 0.8, `the main topsail bellies (${top.belly?.toFixed(2)} m)`);
  // its middle to port (+z) of its head: blown downwind
  const P = top.net.x, nu = top.net.cols;
  const mid = (4 * nu + 4) * 3, head = 4 * 3;
  assert.ok(P[mid + 2] > P[head + 2] + 0.3, `its middle ${(P[mid + 2] - P[head + 2]).toFixed(2)} m downwind of its head`);
  assert.ok(L.sheets.cloths.size >= 10, `her sails drawn as the world's hanging cloth (${L.sheets.cloths.size})`);
  // her yards braced for the wind on the beam, and the figure's yards with them
  const br = L.ship.yards.mainYard.brace;
  assert.ok(Math.abs(br) > 0.2, `braced round (${br.toFixed(2)} rad)`);
  const q = F.b.mainYards.quaternion;
  assert.ok(Math.abs(2 * Math.asin(q.y) - br) < 0.02, 'the figure’s main yards where hers are');
  // her cords: written, sagging (a line's middle below the straight line between its ends somewhere)
  const lp = L.lineMesh.geometry.attributes.position.array;
  assert.ok(lp.some((v) => v !== 0), 'her cords drawn');
  let sag = 0;
  for (let i = 0; i + 41 < lp.length; i += 42) {
    // (a line's 7 segments: its middle point against the straight line between its ends, in height)
    const y0 = lp[i + 1], y1 = lp[i + 40], ym = lp[i + 3 * 7 + 1];
    if (Math.abs(lp[i] - lp[i + 39]) + Math.abs(y0 - y1) > 2) sag = Math.max(sag, (y0 + y1) / 2 - ym);
  }
  assert.ok(sag > 0.05, `a cord sags under its own weight (${sag.toFixed(2)} m)`);
  // her flags (the world's: render/frigate.js) streaming down the wind, to port (+z)
  assert.ok(L.flags?.flagMesh, 'her flags built');
  const FP = L.flags.flagMesh.geometry.attributes.position.array, en = L.flags.flags[0];
  const fly = (en.start + en.nu - 1) * 3, hoist = en.start * 3;
  assert.ok(FP[fly + 2] - FP[hoist + 2] > 2, `her ensign streams to port (${(FP[fly + 2] - FP[hoist + 2]).toFixed(2)} m)`);
  // the wind drops: the baked canvas back
  W = { speed: 0, dir: 0, gust: 0, rain: 0 };
  L.update('stand', t, 1 / 30);
  assert.equal(L.active, false);
  assert.equal(sail.visible, true);
  L.dispose();
});

test('the wind turned into the figure’s frame: a stand-in turned on the stage feels it from where it blows', () => {
  const root = new THREE.Group();
  root.rotation.y = Math.PI / 2; // (its +x now the world's −z)
  root.updateMatrixWorld(true);
  const w = SW.localWind({ speed: 10, dir: -Math.PI / 2 }, root); // (blowing towards −z in the world)
  assert.ok(Math.abs(w.dir) < 1e-6, `along its own +x (${w.dir})`);
  assert.equal(SW.localWind({ speed: 10, dir: 1 }).dir, 1);
});

test('the tank in the Rig’s weather: nothing of it moves (its parts rigid; no antenna, tarp or flag), no layer; its row says so', async () => {
  const E = entryOf('vehicles/military/tank');
  assert.equal(SW.isFrigateEntry(E), false);
  assert.deepEqual(SW.pivotsWindParts(E), []);
  assert.ok(SW.pivotsWindParts(entryOf('ships/ships/frigate')).includes('Main sails'));
  const F = buildRiggedFigure(E, { fit: 3.6, placed: new THREE.Group() });
  assert.equal(await SW.shipWeather(F, E, () => ({ speed: 24, dir: 0 })), null);
  assert.equal(skillRows(rigTargetForEntry(E).standIn).find((r) => r.label === 'In the wind').value, 'stands');
  assert.equal(skillRows(rigTargetForEntry(entryOf('ships/ships/frigate')).standIn).find((r) => r.label === 'In the wind').value, 'sails, flags, cords');
});

test('a camel walking into a gale: its tail streamed and lifted, ears back, head down, its body leant in, its stride shortened; still air leaves its pose', () => {
  const E = entryOf('imported/camel');
  const F = buildFittedBeast(E, E.rig.like ?? 'horse', 1, { seed: 0.3 }, { skin: false });
  F.root.updateMatrixWorld(true);
  const pose = (W, anim = 'walk', speed = 1.6, n = 90) => {
    const B = RW.beastWind(F, () => W);
    let t = 0;
    const out = {};
    for (let k = 0; k < n; k++) {
      const m = B.pace({ anim, speed });
      poseBeast(F, { species: F.species, anim: m.anim, speed: m.speed, seed: 0.3 }, t, 1 / 30);
      out.still = {};
      for (const b of ['tail0', 'tail1', 'earL', 'neck', 'body']) out.still[b] = F.b[b].rotation.clone();
      B.apply(t, 1 / 30);
      t += 1 / 30;
      out.m = m;
    }
    for (const b of ['tail0', 'tail1', 'earL', 'neck', 'body']) out[b] = F.b[b].rotation.clone();
    return out;
  };
  // still air: the clip's pose untouched
  const calm = pose({ speed: 0, dir: 0, gust: 0 });
  for (const b of ['tail0', 'earL', 'neck', 'body']) assert.ok(calm[b].equals(calm.still[b]), `${b} as its clip poses it`);
  assert.equal(calm.m.speed, 1.6);
  // a gale into its face (it looks along +z: the wind towards −z)
  const gale = pose({ speed: 24, dir: -Math.PI / 2, gust: 0 });
  assert.ok(gale.tail0.x - gale.still.tail0.x > 0.15, `its tail lifted back (${(gale.tail0.x - gale.still.tail0.x).toFixed(2)} rad)`);
  assert.ok(gale.earL.x - gale.still.earL.x < -0.1, 'its ears laid back');
  assert.ok(gale.neck.x - gale.still.neck.x > 0.1, 'its head lowered into it');
  assert.ok(gale.body.x - gale.still.body.x > 0.02, 'its body leant into it');
  assert.ok(gale.m.speed < 1.6 * 0.75, `its stride shortened (${gale.m.speed.toFixed(2)} m/s)`);
  // a gale from its left (towards +x): its tail streams to +x, its body leans to −x (into the wind)
  const side = pose({ speed: 24, dir: 0, gust: 0 }, 'stand', 0);
  assert.ok(side.tail0.z - side.still.tail0.z > 0.15, 'its tail streamed downwind');
  assert.ok(side.body.z - side.still.body.z > 0.02, 'leant into the wind');
  assert.ok(Math.abs(side.neck.x - side.still.neck.x) < 0.02, 'no headwind: its head not lowered');
  // a breeze moves it less than a gale
  const breeze = pose({ speed: 5, dir: 0, gust: 0 }, 'stand', 0);
  assert.ok(breeze.tail0.z - breeze.still.tail0.z < 0.3 * (side.tail0.z - side.still.tail0.z), 'a breeze: a little');
});

test('its fur blown by the Rig’s wind, and its motion map’s tail its forces', () => {
  const F = { root: null, b: {}, shells: [{}] };
  const B = RW.beastWind(F, () => ({ speed: 12, dir: Math.PI / 2, gust: 0 }));
  B.apply(0, 1 / 30);
  assert.ok(F.windLocal && Math.abs(F.windLocal.z - 12) < 1e-6 && Math.abs(F.windLocal.x) < 1e-6, 'the fur’s wind the Rig’s, towards +z');
  B.dispose();
  assert.equal(F.windLocal, null);
  const parts = RW.beastWindParts({ parts: [{ name: 'Tail', phys: { role: 'tail', wind: 'flutter', stiffness: 0.9 } }] });
  const tail = parts.find((p) => p.name === 'Tail');
  assert.equal(tail.phys.stiffness, 0.9);
  assert.ok(tail.params.give < RW.beastWindParts().find((p) => p.name === 'Tail').params.give, 'a stiffer tail gives less');
});

test('FEAT-181’s walk-through through FEAT-169: the palm, the tank and the frigate, each an object, a rigged item in the Rig’s weather, a group', async () => {
  const rigs = await import('../src/rig/rigFiles.js');
  const { buildMappedFigure, poseMapped } = await import('../src/render/riggedObject.js');
  const { normalizeGroup, memberList } = await import('../src/ai/groups.js');
  let W = { speed: 24, dir: 0, gust: 0.6, rain: 0 };
  const weather = () => W;
  const out = {};
  for (const id of ['imported/palm-tree', 'vehicles/military/tank', 'ships/ships/frigate']) {
    const E = entryOf(id);
    // a rigged item: listed in the Rig, on its stand-in
    const T = rigTargetForEntry(E);
    assert.equal(T.standIn.kind, 'rigged', id);
    const kind = T.standIn.rigged.kind;
    // in the Rig's gale
    let moved = false;
    if (kind === 'mapped') {
      const placed = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.4, 8, 6, 8).translate(0, 4, 0), new THREE.MeshBasicMaterial());
      const F = buildMappedFigure(E, { fit: 3.6, placed, rigs, weather });
      await F.ready;
      for (let t = 0; t < 3; t += 1 / 30) poseMapped(F, 'weather', t, 1 / 30);
      moved = Object.values(F.b).some((b) => Math.abs(b.quaternion.w) < 0.9999);
    } else {
      const F = id.includes('frigate') ? frigateFigure(E) : buildRiggedFigure(E, { fit: 3.6, placed: new THREE.Group() });
      await F.ready;
      const L = await SW.shipWeather(F, E, weather, { Sheets: StubSheets, flags: false, rigs });
      if (L) {
        for (let t = 0; t < 2; t += 1 / 30) (poseRigged(F, 'stand', t), L.update('stand', t, 1 / 30));
        moved = L.active && L.steps > 0;
        L.dispose();
      }
    }
    // a group of it (ai/groups.js: Rigged objects), its rig file named
    const file = rigs.rigsOfObject(E.id)[0];
    const G = normalizeGroup({ id: `grp-${E.id.split('/').pop()}`, name: `${E.name} group`, kind: 'objects', members: [{ object: E.id, count: 3, ...(file ? { rig: `${file.file}#${file.id}` } : {}) }], formation: { shape: 'line', spacing: 4 } });
    out[id] = { kind, moved, members: memberList(G).length };
  }
  assert.deepEqual(out, {
    'imported/palm-tree': { kind: 'mapped', moved: true, members: 3 },
    'vehicles/military/tank': { kind: 'pivots', moved: false, members: 3 },
    'ships/ships/frigate': { kind: 'pivots', moved: true, members: 3 },
  });
});
