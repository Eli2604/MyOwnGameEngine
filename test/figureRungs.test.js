import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { installFakeDom } from './fakeDom.js';

// One figure at every rung (FEAT-262, WP-FIT): a man walked from far to near keeps his shape and his clothes at the
// switch between his low meshes (the figure rung, render/people.js level 1) and his full sculpt (the near rung): his
// silhouette (the most any of him reaches out from his middle, by height and by bearing) within a tolerance, the same
// garments on him, his height. The figures as the arena has them (a knight, a samurai, a kung-fu fighter) and a
// soldier and a medic as the Groups' fire team has them. Before WP-FIT the figure rung drew his old painted clothes
// (another shape and colour) with only the loose garments over them: a samurai's hakama and a kung-fu fighter's loose
// trousers came and went at the switch (mean 3.7 and 3.4 cm, up to 20 cm at the hakama's hem).

const doc = installFakeDom();
const mk = doc.createElement.bind(doc);
const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
doc.createElement = (t) => Object.assign(mk(t), t === 'canvas' ? { getContext: () => ctx } : {});
globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
globalThis.cancelAnimationFrame ??= (i) => clearTimeout(i);
const { loadOperatorAssets, loadAnatAssets, OperatorFigure } = await import('../src/operator/rig.js');
const { dressFigure } = await import('../src/render/people.js');
// (as the game has them: the full sculpt at the game's spacing, the low meshes for the figure rung)
const G = await loadOperatorAssets({ lod: 'game', sync: true, distant: false });
const L = await loadOperatorAssets({ lod: 'low', sync: true, distant: false });
await loadAnatAssets({ lod: 'game', sync: true });
await loadAnatAssets({ lod: 'low', sync: true });

const settle = async (f) => {
  for (let i = 0; i < 4; i++) {
    await new Promise((r) => setTimeout(r, 0));
    f.update(1 / 30);
  }
};
/** What of him is drawn: every visible mesh under his group (not the instanced hair cards: the hair has its own ladder). */
function drawnMeshes(root) {
  const out = [];
  const walk = (o) => {
    if (!o.visible) return;
    if (o.isMesh && !o.isInstancedMesh && !o.geometry?.isInstancedBufferGeometry && o.geometry?.attributes?.position?.count) out.push(o);
    for (const c of o.children) walk(c);
  };
  walk(root);
  return out;
}
const BANDS = 40, BEARINGS = 16, BAND = 0.05;
/** His silhouette: the most he reaches out from his vertical axis in each 5 cm of height and 22.5° of bearing; his height. */
export function silhouette(f) {
  f.group.updateMatrixWorld(true);
  f.skel.update();
  const R = new Float32Array(BANDS * BEARINGS), v = new THREE.Vector3();
  let top = 0;
  for (const m of drawnMeshes(f.group)) {
    const n = m.geometry.attributes.position.count;
    for (let i = 0; i < n; i++) {
      m.getVertexPosition(i, v);
      v.applyMatrix4(m.matrixWorld);
      const r = Math.hypot(v.x, v.z);
      if (r > 0.6) continue; // (his weapon held out: the same at both rungs, not his figure)
      const h = Math.floor(v.y / BAND);
      if (h < 0 || h >= BANDS) continue;
      top = Math.max(top, v.y);
      const a = Math.floor(((Math.atan2(v.z, v.x) + Math.PI) / (2 * Math.PI)) * BEARINGS) % BEARINGS;
      if (r > R[h * BEARINGS + a]) R[h * BEARINGS + a] = r;
    }
  }
  return { R, top };
}
/** Two silhouettes apart: { mean, p95, max } over the cells either has, and the heights' difference. */
export function apart(a, b) {
  const d = [];
  for (let i = 0; i < a.R.length; i++) if (a.R[i] || b.R[i]) d.push(Math.abs(a.R[i] - b.R[i]));
  d.sort((x, y) => x - y);
  return { mean: d.reduce((s, x) => s + x, 0) / d.length, p95: d[Math.floor(d.length * 0.95)], max: d.at(-1), dh: Math.abs(a.top - b.top) };
}
const garments = (f) => (f.cloth?.items ?? []).filter((it) => it.mesh.visible || it.liveMesh?.visible).map((it) => it.g.t).sort();

const WHO = [
  ['a knight (the arena)', { archetype: 'knight', side: 'blue' }],
  ['a samurai (the arena)', { archetype: 'samurai', side: 'red' }],
  ['a kung-fu fighter (the arena)', { archetype: 'kungfu', side: 'green' }],
  ['a soldier (the fire team)', { side: 'blue', squad: 'Alpha' }],
  ['a medic', { archetype: 'medic', side: 'blue' }],
];

test('walked from far to near, a figure keeps his shape and his clothes at the switch from his low meshes to his full sculpt', async () => {
  for (const [name, who] of WHO) {
    const f = new OperatorFigure({ ...G, lo: L });
    f.play('idle', { fade: 0 });
    dressFigure(f, who);
    await settle(f);
    // far (the figure rung), then near (his full sculpt, his cloth baked: past the live distance)
    if (f.cloth) f.cloth.force = 30;
    f.setDetail(false);
    f.update(1 / 30);
    const far = silhouette(f), farG = garments(f);
    f.setDetail(true);
    f.update(1 / 30);
    const near = silhouette(f), nearG = garments(f);
    const d = apart(near, far);
    console.log(`# ${name}: mean ${(d.mean * 100).toFixed(1)} cm, p95 ${(d.p95 * 100).toFixed(1)} cm, max ${(d.max * 100).toFixed(1)} cm, height ${(d.dh * 100).toFixed(1)} cm; garments ${nearG.join(' ') || '(painted)'}`);
    assert.deepEqual(farG, nearG, `${name}: the same garments on him at both rungs`);
    assert.ok(d.mean < 0.012, `${name}: his silhouette within 1.2 cm on average at the switch (${(d.mean * 100).toFixed(1)} cm)`);
    assert.ok(d.p95 < 0.04, `${name}: and within 4 cm at 95 % of it (${(d.p95 * 100).toFixed(1)} cm)`);
    assert.ok(d.dh < 0.02, `${name}: his height the same (${(d.dh * 100).toFixed(1)} cm apart)`);
    // and back out again: as near (his garments now fitted to his sculpted body: within the same tolerance of before)
    f.setDetail(false);
    f.update(1 / 30);
    const back = apart(silhouette(f), near);
    assert.ok(back.mean < 0.012 && back.p95 < 0.04, `${name}: far again as he was near (${(back.mean * 100).toFixed(1)} cm)`);
  }
});
