import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { nearestPanel } from '../src/ui/frigateOrders.js';
import { shipFoamOf, frigateWaterline, SHIP_FOAM, waterlineOut } from '../src/render/ocean.js';
import { wetBandGeometry, WET_BAND } from '../src/render/frigateHull.js';
import { halfBreadth } from '../src/vehicles/ship/frigateLayout.js';
import { HOLES } from '../src/render/frigateDamage.js';
import { SubmarineFx, TRACK, torpedoLook } from '../src/render/submarine.js';

test("the ships' orders panels: only the nearest ship's within 180 m shows (two drew one over the other)", () => {
  const A = {}, B = {};
  assert.equal(nearestPanel([[A, 120], [B, 60]]), B);
  assert.equal(nearestPanel([[A, 20], [B, 60]]), A);
  assert.equal(nearestPanel([[A, 200], [B, 400]]), null, 'none near');
  assert.equal(nearestPanel([]), null);
});

/** A frigate stand-in: her frame turned by yaw about y (x forward), at (x, z) on a sea at level 0. */
function fakeFrigate(x, z, yaw, speed = 0) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return { level: 0, ship: { level: 0, state: { speed }, toWorld: (p) => [x + p[0] * c + p[2] * s, p[1], z - p[0] * s + p[2] * c] } };
}

test("the sea's foam round the ships: their waterline, heading and speed, the nearest first, none sunk", () => {
  const WL = frigateWaterline();
  assert.ok(WL.halfLength > 18 && WL.halfLength < 30, `half her length on the waterline ${WL.halfLength}`);
  assert.ok(WL.halfBeam > 3.5 && WL.halfBeam < 6.5, `half her beam ${WL.halfBeam}`);
  const sunk = fakeFrigate(0, 0, 0);
  sunk.damage = { sunk: true, sinkT: 60 };
  const w = { frigates: [fakeFrigate(500, 0, 0, 4), fakeFrigate(50, 20, Math.PI / 2, 1), sunk] };
  const L = shipFoamOf(w, [40, 5, 20]);
  assert.equal(L.length, 2, 'the sunk one has none');
  assert.equal(L[0].x, 50, 'the nearest first');
  // (her heading's way on the sea: yaw pi/2 → her x along −z)
  assert.ok(Math.abs(L[0].c) < 1e-9 && Math.abs(L[0].s + 1) < 1e-9);
  assert.equal(L[1].speed, 4);
  const many = { frigates: Array.from({ length: 10 }, (_, k) => fakeFrigate(k * 100, 0, 0)) };
  assert.equal(shipFoamOf(many).length, SHIP_FOAM);
});

test('the foam line hugs her waterline: just outside her planking all along her, none of it under her side', () => {
  const WL = frigateWaterline();
  const L = WL.halfLength, W = WL.halfBeam;
  let worst = 0, n = 0;
  for (let k = 1; k < 80; k++) {
    const x = WL.mid - L + (2 * L * k) / 80;
    const hb = halfBreadth(x, 0);
    if (hb < 0.3) continue;
    const a = x - WL.mid;
    // (her side itself: at the foam's edge, within a few centimetres; the band is ~0.5 m wide)
    const at = waterlineOut(a, hb, L, W);
    worst = Math.max(worst, Math.abs(at));
    // (0.3 m off her side: well inside the band, out of her)
    const off = waterlineOut(a, hb + 0.3, L, W);
    assert.ok(off > 0.15 && off < 0.45, `0.3 m off her side at x ${x.toFixed(1)}: ${off.toFixed(2)} m out`);
    // (inside her: under her planking)
    assert.ok(waterlineOut(a, hb - 0.6, L, W) < 0);
    n++;
  }
  assert.ok(n > 60);
  assert.ok(worst < 0.15, `her side and the foam's edge apart by ${worst.toFixed(2)} m at most`);
  // (the lens it was: 0.75 m inside her planking amidships-forward, the line hidden by her side)
  const u = 0.5, lens = W * Math.sqrt(1 - u * u);
  assert.ok(halfBreadth(WL.mid + u * L, 0) - lens > 0.3, 'the old lens lay inside her');
  // (off her stem and her transom: the distance runs on round the ends)
  assert.ok(Math.abs(waterlineOut(L + 2, 0, L, W) - 2) < 1e-6);
  assert.ok(waterlineOut(-L - 1, 0, L, W) > 0.99);
});

test('her wet band: just off her side, from under the waterline to half a metre over it, fading out at the top', () => {
  const g = wetBandGeometry(32);
  const P = g.attributes.position, C = g.attributes.color;
  assert.equal(C.itemSize, 4);
  let top = 0, low = 0;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
    assert.ok(y >= WET_BAND[0][0] - 1e-6 && y <= WET_BAND[WET_BAND.length - 1][0] + 1e-6);
    const hb = halfBreadth(x, y);
    if (hb > 0.5) assert.ok(Math.abs(z) >= hb && Math.abs(z) < hb + 0.1, 'just off her planking');
    if (y > 0.45) top = Math.max(top, C.getW(i));
    if (Math.abs(y) < 1e-6) low = Math.max(low, C.getW(i));
  }
  assert.equal(top, 0, 'faded out at the top');
  assert.ok(low > 0.4, 'dark at the waterline');
});

test('shot holes drawn bigger: ~0.9 m across their black and scorch for an 18-pounder', () => {
  assert.ok(HOLES.scale >= 2.5);
  assert.ok(HOLES.shot * HOLES.scale * 2 > 0.85);
});

test("a torpedo's track on the sea: white water where its trail's bubbles come up, growing and fading; none from deep", () => {
  const fx = new SubmarineFx(new THREE.Group());
  const w = { time: 0, sea: { level: 10 }, subs: [], torpedoes: [{ state: 'run', p: [0, 6, 0], yaw: 0, pitch: 0 }], subTrail: [] };
  for (let k = 1; k <= 40; k++) w.subTrail.push({ p: [k * 2.4, 6, 0], t: k * 0.12 });
  w.subTrail.push({ p: [0, -40, 0], t: 4.9 }); // (50 m down: no track)
  fx.update(w, 5, 0.1);
  assert.equal(fx.track.items.length, 40, 'a patch for each shallow trail point');
  for (let k = 0; k < 30; k++) fx.update(w, 5 + k * 0.1, 0.1);
  const M = fx.track.mesh;
  assert.equal(M.count, 40, 'drawn once their bubbles are up');
  const m = new THREE.Matrix4();
  M.getMatrixAt(0, m);
  const p = new THREE.Vector3().setFromMatrixPosition(m);
  assert.ok(Math.abs(p.y - 10.06) < 0.01, 'on the sea');
  assert.ok(fx.track.fade.array[0] > 0.3, 'white');
  for (let k = 0; k < (TRACK.life + 2) * 10; k++) fx.update(w, 8 + k * 0.1, 0.1);
  assert.equal(fx.track.mesh.count, 0, 'gone after its life');
});

test("a torpedo's track is a lane, not a row of spots: the gaps between its trail points filled", () => {
  const fx = new SubmarineFx(new THREE.Group());
  const w = { time: 0, sea: { level: 10 }, subs: [], torpedoes: [{ state: 'run', p: [0, 6, 0], yaw: 0, pitch: 0 }], subTrail: [] };
  // (one torpedo at ~20 m/s, a trail point every 0.2 s: 4 m apart)
  for (let k = 0; k <= 10; k++) w.subTrail.push({ p: [k * 4, 6, 0], t: 0.1 + k * 0.2, id: 7 });
  fx.update(w, 2.5, 0.1);
  const xs = fx.track.items.map((it) => it.x).sort((a, b) => a - b);
  for (let j = 1; j < xs.length; j++) assert.ok(xs[j] - xs[j - 1] < TRACK.gap + 0.7, `no gap: ${xs[j - 1].toFixed(2)} .. ${xs[j].toFixed(2)}`);
  assert.ok(xs[0] < 0.5 && xs[xs.length - 1] > 39.5, 'from the first point to the last');
  // (the same torpedo's next point far off, a jump: no lane drawn across to it)
  const n = fx.track.items.length;
  w.subTrail.push({ p: [500, 6, 0], t: 2.4, id: 7 });
  fx.update(w, 2.6, 0.1);
  assert.equal(fx.track.items.length, n + 1);
});

test("abandoning ship: her men sit in the launch (rowers on the thwarts' ends facing aft, an oar each, in step), not standing packed", async () => {
  const { boatPlaces, rowPhase, BOAT_STROKE } = await import('../src/ai/commanders/naval.js');
  const { oarPose } = await import('../src/render/frigateSail.js');
  const { rowBoatHull } = await import('../src/sim/buoyancy.js');
  const Bt = { length: 7.4, beam: 2.1, depth: 0.8, room: Math.round(7.4 * 3.4) };
  const P = boatPlaces(Bt);
  assert.ok(P.length >= Bt.room, `a place for each (${P.length} for ${Bt.room})`);
  const H = rowBoatHull({ length: 7.4, beam: 2.1, depth: 0.8, transom: 0.7 });
  const rowers = P.filter((p) => p.rower);
  assert.equal(rowers.length, 10, 'five thwarts, a rower at each end');
  for (const p of P) {
    assert.ok(p.x > H.x0 && p.x < H.x1, 'in the boat');
    assert.ok(Math.abs(p.z) < H.half(p.x, H.sheer(p.x) - 0.3), 'inside her sides');
    assert.ok(p.seat > p.floor && p.seat < -0.3 + H.sheer(p.x), 'sat below the gunwale, over the bottom boards');
  }
  // (no two in one place)
  for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) assert.ok(Math.hypot(P[i].x - P[j].x, P[i].z - P[j].z) > 0.3, `${i} and ${j} apart`);
  // the oars: swept through the water on the drive (the blade down), feathered back over it
  const drive = oarPose(BOAT_STROKE.drive * 0.5, true), back = oarPose(0.7, true), rest = oarPose(0, false);
  assert.ok(drive.dip < -0.15 && back.dip > -0.1 && rest.sweep === 0);
  assert.ok(oarPose(0.01, true).sweep > 0.4 && oarPose(BOAT_STROKE.drive - 0.01, true).sweep < -0.4, 'from forward to aft');
  assert.equal(rowPhase({ rowT: BOAT_STROKE.period * 2.25 }).toFixed(2), '0.25');
});

test("a torpedo's track rides the waves corner by corner (a crest through a patch no longer cuts it off)", () => {
  const fx = new SubmarineFx(new THREE.Group());
  const T = fx.track;
  assert.ok(T.mesh.geometry.attributes.position.count >= 49, 'each patch a grid, not one flat quad');
  const ocean = { uniforms: { uWaves: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) }, uSteep: { value: 0.6 }, uTime: { value: 3 }, uLevel: { value: 7.5 } } };
  T.setOcean(ocean);
  assert.equal(T.mat.uniforms.uWaves, ocean.uniforms.uWaves, "the ocean's own waves");
  assert.equal(T.mat.uniforms.uOnWaves.value, 1);
  assert.match(T.mat.vertexShader, /oceanRise\(p\.xz\)/);
  T.setOcean(null);
  assert.equal(T.mat.uniforms.uOnWaves.value, 0, 'no ocean: flat where waveAt says');
});

test("the foam at her side: the wet band's shader draws white where the sea's waves meet her (the ocean's own wave uniforms)", async () => {
  const { wetBandFoam } = await import('../src/render/frigate.js');
  const { SEA_WAVES } = await import('../src/render/ocean.js');
  const sh = { uniforms: {}, vertexShader: '#include <common>\n#include <worldpos_vertex>', fragmentShader: '#include <common>\n#include <color_fragment>' };
  wetBandFoam(sh);
  assert.equal(sh.uniforms.uWaves, SEA_WAVES.uWaves, "the sea's own waves");
  assert.equal(sh.uniforms.uSeaOn, SEA_WAVES.uSeaOn);
  assert.match(sh.fragmentShader, /oceanRise\(vWbP\.xz\)/);
  assert.match(sh.vertexShader, /vWbP = /);
});

test('the torpedo from its file (FEAT-200: public/library/objects/vehicles/military/torpedo, no code builds it): 7.2 m along x, centred, faceted, every torpedo drawn with it once it is in', async () => {
  const g = await torpedoLook();
  g.computeBoundingBox();
  const b = g.boundingBox;
  assert.ok(Math.abs(b.max.x - b.min.x - 7.2) < 0.01 && Math.abs(b.max.x + b.min.x) < 1e-3, `${b.min.x.toFixed(3)} .. ${b.max.x.toFixed(3)}`);
  assert.ok(Math.abs(b.max.y + b.min.y) < 1e-3 && Math.abs(b.max.z + b.min.z) < 1e-3 && b.max.y < 0.35, 'round its axis');
  assert.equal(g.index, null, 'faceted: each triangle its own normal');
  assert.equal(g.attributes.position.count / 3, 472);
  const fx = new SubmarineFx(new THREE.Group());
  const w = { subs: [], torpedoes: [{}] };
  assert.equal(fx.filesReady(w), true);
  fx.update({ subs: [], torpedoes: [] }, 0, 0.016, new THREE.PerspectiveCamera());
  assert.equal(fx.torps.geometry, g, 'the running torpedoes drawn from it');
});

test("the frigate's guns, anchors and capstan from their files (FEAT-200: ships/parts/ship-gun, ships/parts/bower-anchor, ships/parts/capstan; no code builds them), each in the frame the drawing moves it in", async () => {
  const { FrigateDrawing, frigateParts, frigatePartsReady } = await import('../src/render/frigate.js');
  const { PropsRenderer } = await import('../src/render/props.js');
  // a drawing made before they are in (the first in this run): drawn empty, fitted on its next frame
  const d = new FrigateDrawing({ p: [0, 0, 0], params: { seed: 1 } }, null);
  assert.equal(!!d.partsFitted, false);
  assert.equal(d.gunBarrels.geometry.attributes.position.count, 0, 'drawn empty');
  const mats = [d.capstanDrum.material, ...d.wheelMeshes, ...d.rudderMeshes].map((m) => m.material ?? m);
  const still = new Set(d.still.mats.values());
  const hullMats = new Set(d.hull.meshes.map((m) => m.material));
  assert.ok(!d.hull.parts.list.some((p) => p.name === 'figurehead'), 'her hull built bare: no lion yet');
  // (drawn empty meanwhile, never culled: their programs compile with the scene's, not after it said it was ready)
  assert.ok(!d.gunBarrels.frustumCulled && !d.capstanDrum.frustumCulled && d.capstanDrum.userData.waitsFile, 'empty, not culled');
  const R = new PropsRenderer(new THREE.Group());
  R.drawings = [d];
  assert.equal(R.filesReady(), false, 'not ready while she is still to be fitted');
  const P = await frigateParts();
  assert.ok(frigatePartsReady());
  assert.equal(R.filesReady(), false, 'the files read but her parts not yet fitted: not ready (its readiness would go back)');
  d.update(0);
  assert.equal(R.filesReady(), true, 'fitted: ready');
  assert.ok(d.gunBarrels.frustumCulled && d.capstanDrum.frustumCulled && !d.capstanDrum.userData.waitsFile, 'culled by their bounds again');
  const tris = (g) => g.attributes.position.count / 3;
  // the shapes as the old code built them (render/frigate.js buildGuns, buildAnchors, buildCapstan): their triangles, and where
  assert.deepEqual([P.barrel, P.carriage, P.anchorIron, P.anchorStock, P.drum, P.hoops, P.bars, P.rim, P.pawls].map(tris), [648, 480, 800, 28, 1264, 240, 320, 120, 48]);
  const box = (g) => (g.computeBoundingBox(), [...g.boundingBox.min.toArray(), ...g.boundingBox.max.toArray()].map((v) => +v.toFixed(2) + 0));
  assert.deepEqual(box(P.barrel), [-0.32, -0.27, -1.04, 0.32, 0.27, 1.71], 'the barrel about its trunnions, the muzzle along +z');
  assert.deepEqual(box(P.carriage), [-0.5, 0, -0.75, 0.5, 0.94, 0.75], 'the carriage on its trucks, under them');
  assert.deepEqual(box(P.anchorIron).slice(1, 5), [-4.8, -1.43, 1.41, 0.03], 'the anchor from its ring, the shank down');
  assert.deepEqual(box(P.drum).slice(1, 5), [0.12, -0.62, 0.63, 1.55], 'the capstan about its axis, on the deck');
  assert.ok(P.carriage.attributes.color && !P.barrel.attributes.color, "the carriage's paint its file's; the barrel the drawing's iron");
  assert.equal(d.partsFitted, true, 'fitted once they are in');
  assert.equal(d.capstanDrum.material, mats[0], 'no material made late (made with the drawing: one made later drew white)');
  assert.deepEqual([d.capstanDrum, ...d.wheelMeshes, ...d.rudderMeshes].map((m) => m.material), mats, 'the capstan, wheel and rudder keep the materials made with the drawing');
  for (const m of d.rig.children.filter((q) => /^frigate:rig:/.test(q.name))) assert.ok(still.has(m.material), m.name + ': merged again with a material made with the drawing');
  assert.equal(tris(d.gunBarrels.geometry), 648);
  assert.equal(new FrigateDrawing({ p: [0, 0, 0], params: { seed: 2 } }, null).partsFitted, true, 'one made after: fitted as it is built');
  assert.deepEqual([d.capstanDrum, d.capstanHoops, d.capstanBars].map((m) => tris(m.geometry)), [1264, 240, 320], 'the drum and head, the hoops, the bars');
  assert.equal(d.capstan.children.length, 3);
  // the fittings (FEAT-200: ships/parts/port-lid, -ship-wheel, -rudder, -gun-deck-lantern, -stern-lantern, -figurehead-lion, -ships-launch)
  assert.equal(tris(d.lids.geometry), 60, 'a port lid, hinged at its head');
  assert.deepEqual(d.wheelMeshes.map((m) => tris(m.geometry)), [2400, 384], 'the wheel (its rims, spokes and drum) and its gilt hubs, as the old code built them');
  assert.deepEqual(d.rudderMeshes.map((m) => tris(m.geometry)), [50, 110, 28], 'the rudder: copper, black, the tiller');
  assert.equal(tris(d.lanternGlass.geometry), 200, "the seven lanterns' glass");
  const { buildFrigateHull } = await import('../src/render/frigateHull.js');
  const B = buildFrigateHull(1, P);
  assert.ok(B.list.some((p) => p.name === 'figurehead'), 'the lion on the knee of the head, a part of her hull');
  assert.equal(B.list.filter((p) => p.name.startsWith('launch: ')).length, 6, "the launch's regions, parts of her hull");
  assert.ok(!buildFrigateHull(1, null).list.some((p) => p.name === 'figurehead'), 'without its files: built without them');
  // (the one built before they were in: her hull built again with them, the lion and the launch drawn: none were in the page)
  assert.ok(d.hull.parts.list.some((p) => p.name === 'figurehead'), 'her hull built again with the lion');
  assert.equal(d.hull.parts.list.filter((p) => p.name.startsWith('launch: ')).length, 6, 'and the launch');
  assert.ok(d.group.children.includes(d.hull.group) && d.group.children.filter((g) => /^village:/.test(g.name)).length === 1, 'the new hull in place of the bare one');
  for (const m of d.hull.meshes) assert.ok(hullMats.has(m.material), 'the hull built again with the bare one\'s materials (none made late)');
  // the scene waits for them where a frigate is drawn
  assert.equal(R.filesReady(), true);
});

test('the submarine against her file: each of its pivots where the drawing turns that part (one shift: the bake stands her on her keel), each naming a part the file has; the ships’ files likewise', async () => {
  const { readFile, readdir } = await import('node:fs/promises');
  const { Submarine } = await import('../src/vehicles/sub/sim.js');
  const { SubmarineDrawing } = await import('../src/render/submarine.js');
  const lib = new URL('../public/library/objects/', import.meta.url);
  const E = JSON.parse(await readFile(new URL('ships/ships/submarine/entry.json', lib), 'utf8'));
  const D = new SubmarineDrawing({ pr: { p: [0, 0, 0] }, sub: new Submarine({}), level: 0 });
  D.group.updateMatrixWorld(true);
  const of = { bowPlane: D.bowPlanes, sternPlane: D.sternPlanes, rudder: [D.rudder], screw: D.props, hatch: Object.values(D.hatches), tubeDoor: Object.values(D.doors), periscope: D.scopes };
  let shift = null;
  for (const P of E.rig.pivots) {
    const [, k, i] = P.name.match(/^(\D+)(\d+)$/);
    const o = of[k]?.[i - 1];
    assert.ok(o, `${P.name}: a part the drawing turns`);
    const w = o.getWorldPosition(new THREE.Vector3()).toArray();
    const d = P.at.map((v, j) => v - w[j]);
    shift ??= d;
    for (let j = 0; j < 3; j++) assert.ok(Math.abs(d[j] - shift[j]) < 1e-3, `${P.name}: at ${P.at} (the drawing's ${w.map((v) => v.toFixed(3))})`);
  }
  assert.ok(E.rig.pivots.some((P) => P.name === 'screw1'), 'the screws on their pivots');
  const ships = [];
  // (a folder of parts, ships/parts/frigate since WP-PLACEPARTS6, holds its objects one level down)
  const hasEntry = async (id) => readFile(new URL(`${id}/entry.json`, lib)).then(() => true, () => false);
  for (const sub of ['ships', 'boats', 'parts']) for (const d of await readdir(new URL(`ships/${sub}/`, lib))) {
    const id = `ships/${sub}/${d}`;
    if (await hasEntry(id)) ships.push(id);
    else for (const e of await readdir(new URL(`${id}/`, lib))) if (await hasEntry(`${id}/${e}`)) ships.push(`${id}/${e}`);
  }
  for (const id of ships) {
    const F = JSON.parse(await readFile(new URL(`${id}/entry.json`, lib), 'utf8'));
    for (const P of F.rig?.pivots ?? []) for (const n of P.parts ?? []) assert.ok(F.parts.some((e) => e.name === `object / ${n}` || e.name === n) || (F.pieces ?? []).some((q) => q.name === n), `${id}: ${P.name}'s part ${n} is in the file (a part or a piece of it, as objects/fileCheck.js has it)`);
  }
});

test('the submarine’s moving parts from her file (FEAT-200: no code builds them): empty and drawn unculled till it is in, then each where her file has it, the fins a stern plane’s foil sized', async () => {
  const { readFile } = await import('node:fs/promises');
  const { Submarine } = await import('../src/vehicles/sub/sim.js');
  const { SubmarineDrawing, subParts } = await import('../src/render/submarine.js');
  const { SUB } = await import('../src/vehicles/sub/layout.js');
  const D = new SubmarineDrawing({ pr: { p: [0, 0, 0] }, sub: new Submarine({}), level: 0 });
  const screw = D.props[0];
  if (!screw.geometry.attributes.position) assert.equal(screw.frustumCulled, false, 'waiting: drawn so its program compiles');
  assert.ok(await subParts(), 'her parts read');
  D.fitParts();
  assert.ok(D.partsFitted);
  assert.equal(screw.frustumCulled, true, 'culled again once fitted');
  const E = JSON.parse(await readFile(new URL('../public/library/objects/ships/ships/submarine/entry.json', import.meta.url), 'utf8'));
  const piv = (n) => E.rig.pivots.find((p) => p.name === n).at;
  // (the file's frame: hers shifted by one offset, the bow plane's pivot to hers)
  D.group.updateMatrixWorld(true);
  const shift = piv('bowPlane1').map((v, j) => v - D.bowPlanes[0].getWorldPosition(new THREE.Vector3()).getComponent(j));
  const tris = (m) => (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3;
  const one = (o) => o.isMesh ? o : o.children.find((c) => c.isMesh);
  assert.equal(tris(one(D.bowPlanes[0])), 80);
  assert.equal(tris(one(D.rudder)), 80);
  assert.equal(tris(screw), 84);
  assert.equal(tris(one(Object.values(D.hatches)[0])), 72);
  // each part's box in her frame is where the file's region is (its world box less the shift)
  const { fileModel, pieceGeometry } = await import('../src/render/fileModels.js');
  const M = await fileModel('ships/ships/submarine');
  for (const [m, region] of [[one(D.bowPlanes[1]), 'Bow plane 2'], [one(D.sternPlanes[0]), 'Stern plane 1'], [one(D.rudder), 'Rudder'], [D.props[1], 'Screw 2'], [one(Object.values(D.hatches)[2]), 'Hatch 3']]) {
    const b = new THREE.Box3().setFromObject(m), f = pieceGeometry(M, null, { only: [region] });
    f.computeBoundingBox();
    for (const k of ['min', 'max']) for (let j = 0; j < 3; j++) assert.ok(Math.abs(b[k].getComponent(j) + shift[j] - f.boundingBox[k].getComponent(j)) < 1e-3, `${region} ${k}[${j}]`);
  }
  const fin = D.group.children.find((c) => c.name === 'submarine:fin');
  fin.geometry.computeBoundingBox();
  const s = fin.geometry.boundingBox.getSize(new THREE.Vector3());
  assert.ok(Math.abs(s.x - 1.6) < 1e-3 && Math.abs(s.z - SUB.sternPlanes.span * 0.9) < 1e-3 && Math.abs(s.y - 0.14) < 1e-3, `the fin ${s.toArray()}`);
  const c = fin.geometry.boundingBox.getCenter(new THREE.Vector3());
  assert.ok(c.length() < 0.05, 'the fin centred');
  D.dispose();
  assert.ok(screw.geometry.attributes.position.count > 0, 'her parts kept for the others');
});

test('the submarine all from her file (PLAN3 GW): her hull, casing, sail, fittings, doors, periscopes and inside, a mesh by the look, the triangles the code made', async () => {
  const { Submarine } = await import('../src/vehicles/sub/sim.js');
  const { SubmarineDrawing, subParts } = await import('../src/render/submarine.js');
  await subParts();
  const D = new SubmarineDrawing({ pr: { p: [0, 0, 0] }, sub: new Submarine({}), level: 0 });
  D.fitParts();
  D.insideGroup = new THREE.Group();
  D.group.add(D.insideGroup);
  assert.ok(D.buildInside(), 'her inside built from her file');
  const by = {};
  D.group.traverse((m) => {
    if (!m.isMesh || m.isInstancedMesh) return;
    const g = m.geometry;
    by[m.name] = (by[m.name] ?? 0) + (g.attributes.position ? (g.index ? g.index.count : g.attributes.position.count) / 3 : 0);
  });
  // (as render/submarine.js built them before her file: the hull's 170 stations of 56 points over her waterline with
  // the casing's sides and the sail, under it; the rims and the staff with the dark fittings; the shell with the tower)
  const want = { 'submarine:hull:hull': 5252, 'submarine:hull:bottom': 15240, 'submarine:outside:deck': 492, 'submarine:outside:hole': 4040, 'submarine:outside:steel': 248, 'submarine:outside:dark': 972, 'submarine:outside:brass': 88, 'submarine:tubeDoor': 280, 'submarine:periscope': 80, 'submarine:periscopeHead': 80, 'submarine:periscopeWindow': 24, 'submarine:shell': 9016, 'submarine:inside:paint': 46528, 'submarine:inside:lampLit': 2000, 'submarine:inside:dial': 1744 };
  for (const [n, t] of Object.entries(want)) assert.equal(by[n], t, n);
  assert.equal(D.lampPts.length, D.L.lights.length, 'her lamps where her layout has them');
  D.dispose();
});

test('the submarines’ bubbles, spray, torpedoes and tracks drawn once, empty, their first frame (their programs compiled with the scene’s), then culled as before', () => {
  const F = new SubmarineFx(new THREE.Group());
  const all = [F.torps, F.bubbles.points, F.spray.points, F.track.mesh];
  for (const o of all) assert.equal(o.frustumCulled, false, `${o.name}: drawn the first frame`);
  for (const o of all) o.onBeforeRender();
  for (const o of all) assert.equal(o.frustumCulled, true, `${o.name}: culled again`);
});

test('the submarine scene not ready before her sim and her drawing are made (her prop’s sim at the first step, her drawing the next frame)', async () => {
  const F = new SubmarineFx(new THREE.Group());
  await torpedoLook();
  const pr = { type: 'submarine' };
  const w = { props: [pr], subs: null };
  assert.equal(F.filesReady(w), false, 'her prop, no sim yet');
  const S = { pr };
  pr.sub = {};
  w.subs = [S];
  assert.equal(F.filesReady(w), false, 'her sim, no drawing yet');
  F.drawings.set(S, {});
  const { subParts } = await import('../src/render/submarine.js');
  await subParts();
  assert.equal(F.filesReady(w), true);
  assert.equal(F.filesReady({ props: [] }), true, 'no submarine: nothing to wait for');
});

test('the frigate’s hull lines from her rig file (FEAT-206 R3: offset tables, frigate.rig.json), as the formulas drew her to the millimetre', async () => {
  const { rigOf } = await import('../src/rig/rigFiles.js');
  const { checkLayout, layoutOf } = await import('../src/rig/rigLayout.js');
  const F = await import('../src/vehicles/ship/frigateLayout.js');
  const R = rigOf('frigate', 'frigate');
  assert.deepEqual(checkLayout(R), []);
  for (const k of ['stemX', 'sternX', 'railY', 'halfBreadth']) assert.ok(layoutOf(R).tables[k], k);
  // (values the formulas gave, to the millimetre: her widest, her stem and stern at the waterline, the rail amidships)
  assert.ok(Math.abs(F.halfBreadth(0, 1) - 5.75) < 0.002, `half beam ${F.halfBreadth(0, 1)}`);
  assert.ok(Math.abs(F.stemX(0) - 22.431) < 0.002 && Math.abs(F.sternX(0) - 21.981 * -1) < 0.002, 'stem and stern at the waterline');
  assert.ok(Math.abs(F.railY(0) - 7.05) < 0.002, 'the rail');
  // (0 outside her: under the keel, before the stem, abaft the stern; the same either side)
  assert.equal(F.halfBreadth(0, -5.5), 0);
  assert.equal(F.halfBreadth(F.stemX(2) + 0.01, 2), 0);
  assert.equal(F.halfBreadth(F.sternX(2) - 0.01, 2), 0);
  // (fair: no step between neighbouring stations amidships)
  for (let x = -6; x < 2; x += 0.25) assert.ok(Math.abs(F.halfBreadth(x + 0.25, -2) - F.halfBreadth(x, -2)) < 0.01, `fair at ${x}`);
});

test('the submarine’s lines from her rig file (FEAT-206 R3: offset tables, submarine.rig.json), as the formulas drew her to the millimetre', async () => {
  const { rigOf } = await import('../src/rig/rigFiles.js');
  const { checkLayout, layoutOf } = await import('../src/rig/rigLayout.js');
  const S = await import('../src/vehicles/sub/layout.js');
  const R = rigOf('submarine', 'submarine');
  assert.deepEqual(checkLayout(R), []);
  for (const k of ['beam', 'top', 'keel', 'section', 'pressureR', 'casingHalf', 'casingY', 'sailHalf']) assert.ok(layoutOf(R).tables[k], k);
  const near = (a, b, what) => assert.ok(Math.abs(a - b) < 0.002, `${what}: ${a} for ${b}`);
  // (values the formulas gave: amidships, the fore and after bodies, the pressure hull, the casing and the sail)
  near(S.outerHalf(0, -2), 3.2, 'her beam');
  near(S.outerTop(0), 1, 'her top');
  near(S.outerBottom(0), -5, 'her keel');
  near(S.outerHalf(25, -1), 2.7823, 'the fore body');
  near(S.outerHalf(-28, -3), 2.3776, 'the after body');
  near(S.outerHalf(0, 0.5), 2.1408, 'over the waterline');
  near(S.pressureR(0), 2.9, 'the pressure hull');
  near(S.pressureR(24.5), 2.3, 'its cone');
  near(S.casingHalf(0), 1.4, 'the casing');
  near(S.casingY(31), 2.35, 'its sheer');
  near(S.sailHalf(3), 0.9266, 'the sail');
  // (0 outside her: over her top, past her ends, past the pressure hull's domes, the casing's and the sail's ends)
  for (const v of [S.outerHalf(0, 1.01), S.outerHalf(0, -5.01), S.outerHalf(34.5, -2), S.pressureR(28.5), S.casingHalf(-30.5), S.casingHalf(31.5), S.sailHalf(-5.7), S.sailHalf(3.7)]) assert.equal(v, 0);
});
