// The frigate's drawing as the old code builds it (render/frigate.js FrigateDrawing, its hull, rig, sails, guns, capstan,
// helm, anchors), recorded before it is drawn from its library file (FEAT-200, PLAN3 GW), as test/krakenForcesGolden.mjs
// recorded the kraken's forces: what GN's damage does on it (shot holes and stove-in planks placed on her side, a sail
// torn and shot away, a mast lost), and what it costs (draw calls and triangles per level). Compared by outcome, not
// vertex by vertex: the file may be finer or coarser, not worse.
//
//   node test/frigateDrawingGolden.mjs --write   records test/fixtures/frigateDrawingGolden.json from the current code
import * as THREE from 'three';
import * as FRIGATE from '../src/render/frigate.js';
import { setHoles, setTorn } from '../src/render/frigateDamage.js';
import { SCENARIOS, cloneScene } from './scenes.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { damageState } from '../src/vehicles/core/shipDamage.js';
import { seeded } from './krakenForcesGolden.mjs';

const tris = (o) => {
  let n = 0;
  o.traverse((m) => {
    if (!m.isMesh || !m.visible) return;
    const g = m.geometry, c = g.index ? g.index.count : g.attributes.position?.count ?? 0;
    n += (c / 3) * (m.isInstancedMesh ? m.count : 1);
  });
  return Math.round(n);
};

/** What the drawing is, and what the damage does on it (its gun, anchor and capstan files in first, where it reads them). */
export const frigateDrawing = async () => {
  await FRIGATE.frigateParts?.();
  return seeded(frigateDrawing0);
};
function frigateDrawing0() {
  const d = new FRIGATE.FrigateDrawing({ p: [0, 0, 0], params: { seed: 3 } }, null);
  const levels = [];
  for (let lv = 0; lv < 3; lv++) {
    d.setLevel(lv);
    levels.push({ calls: d.drawCalls(), tris: tris(d.group) });
  }
  d.setLevel(0);
  const sails = Object.fromEntries(Object.entries(d.sails).map(([id, s]) => [id, { nu: s.nu, cells: s.cells }]));
  // her side holed: shot along her length both sides, a ram's breach, the kraken's stove-in planks
  const marks = [];
  for (let k = 0; k < 24; k++) marks.push({ q: [-16 + k * 1.4, 0.5 + (k % 4), k % 2 ? 5.5 : -5.5], kind: 'shot', r: 0.16 });
  marks.push({ q: [3, 0.4, 5.6], kind: 'ram', r: 1.2 }, { q: [-4, -1, -5.5], kind: 'crush', r: 1.4 });
  setHoles(d, marks);
  const M = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  const holes = [];
  for (let k = 0; k < d.holes.shot.count; k++) {
    d.holes.shot.getMatrixAt(k, M);
    M.decompose(p, q, s);
    const n = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    holes.push([p.x, p.y, p.z, n.x, n.y, n.z].map((v) => +v.toFixed(3)));
  }
  // a sail torn, then shot away (the cloth's shreds and ribbons), then mended
  const id = 'mainTopsail';
  setTorn(d, id, 0.6, false);
  const torn = { tears: d.sails[id].tears.length, cut: d.sails[id].cut, flaps: d.sails[id].flaps.length };
  setTorn(d, id, 1, true);
  const away = { cut: d.sails[id].cut, ribbons: d.sails[id].ribbons.length, cells: d.sails[id].cells };
  setTorn(d, id, 0, false);
  // a mast shot away: the stump stands, its sails gone
  const c0 = tris(d.group);
  d.setMastLost('main', true);
  const mastLost = { trisDrop: c0 - tris(d.group), stumps: Object.keys(d.stumps).sort() };
  const box = d.box ? [d.box.min.toArray(), d.box.max.toArray()] : null;
  return { levels, sails, holes, stove: d.holes.stove.count, torn, away, mastLost, box };
}

/**
 * GN's damage in the sea battle (?scenario=seaBattle, on the seeded stream: the same bit for bit run to run): every
 * 100 steps each frigate's place, roll and damage (her holes and where, her marks, the water in her, each sail's tear,
 * each mast's hits, her fires), and the drawings' own state once it is over (the holes drawn, the sails torn).
 */
export const seaBattle = (steps = 1500) => seeded(() => {
  const sim = createSimulation(cloneScene(SCENARIOS.seaBattle));
  const w = sim.world;
  const track = [];
  for (let k = 0; k <= steps; k++) {
    sim.step(sim.dt);
    if (k % 100 === 0)
      track.push([k, ...w.frigates.map((F) => {
        const D = damageState(F);
        return { p: F.ship.body ? [F.ship.body.X, F.ship.body.Z, F.ship.body.roll] : null, ...D, fires: (F.ship.fires ?? F.fires ?? []).length };
      })]);
  }
  return { track, events: [...new Set(w.events.map((e) => e.type + ':' + (e.kind ?? e.name ?? '')))].sort() };
});

// (only when run itself: imported by another golden, its --write is not this one's)
if (process.argv.includes('--write') && import.meta.url === (await import('node:url')).pathToFileURL(process.argv[1]).href) {
  const fs = await import('node:fs');
  const out = new URL('./fixtures/frigateDrawingGolden.json', import.meta.url);
  fs.writeFileSync(out, JSON.stringify({ drawing: await frigateDrawing(), battle: seaBattle() }, null, 1) + '\n');
  console.log('wrote', out.pathname);
}
