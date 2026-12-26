import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { glStandIn, canvasStandIn } from './helpers/glStandIn.mjs';
import { parseIctHead, setIctHead } from '../src/operator/ictHead.js';
import { faceView } from '../src/operator/faceAnim.js';

// WP-TAA2 (FEAT-339): the Rig's skinned ICT head with the velocity (render/velocity.js) installed on the world's renderer.
// The editor stage's renderer (render/stage.js: no hook, no TAA) gets the same program texts and the same textures on the
// same units as without it (the uniforms' setValue wrap, bindPrevBones, is on three's prototype, shared by every renderer);
// the hooked renderer binds the bones and the previous bones on units of their own.

const DIR = new URL('../public/library/objects/anatomy/heads/ict-face/', import.meta.url);
const BIN = readFileSync(new URL('head.bin', DIR));
setIctHead(parseIctHead(JSON.parse(readFileSync(new URL('head.json', DIR), 'utf8')), BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength)));

async function figure() {
  const { loadSailorAssets, OperatorFigure } = await import('../src/operator/rig.js');
  const doc = globalThis.document;
  const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
  globalThis.document ??= { createElement: () => ({ getContext: () => ctx }) };
  let S;
  try {
    S = await loadSailorAssets({ lod: 'low', sync: true });
  } finally {
    globalThis.document = doc;
  }
  const fig = new OperatorFigure(S, { zones: false, loadout: 'unarmed' });
  fig.setLooks({ skin: 'tan' });
  await fig.setHeadModel('ict');
  faceView.on = false;
  fig.update(1 / 60);
  return fig;
}

/**
 * Two frames of the figure drawn by a renderer on a stand-in: { sources, draws: the draws with his program (his body's and
 * the ICT head's: one program, operator/shader.js makeOperatorHeadMaterial), sampler → [unit, what is bound: 'bones' a
 * skeleton's bone texture, 'prev' its previous bones, 'other', null] }.
 */
function draw(fig, G, r) {
  const scene = new THREE.Scene();
  scene.add(fig.group, new THREE.DirectionalLight());
  const cam = new THREE.PerspectiveCamera();
  cam.position.set(0, 1.6, 1);
  for (let f = 0; f < 2; f++) {
    fig.update(1 / 60);
    r.render(scene, cam);
  }
  scene.remove(fig.group);
  const progs = new Set([...(r.properties.get(fig.ictMat).programs?.values() ?? [])].map((p) => p.program));
  const glOf = (t) => (t ? r.properties.get(t)?.__webglTexture : undefined);
  const bones = new Set(), prev = new Set();
  fig.group.traverse((o) => {
    const bt = o.isSkinnedMesh ? o.skeleton?.boneTexture : null;
    if (bt) bones.add(glOf(bt)), bt.velPrevBones && prev.add(glOf(bt.velPrevBones.tex));
  });
  const what = (t) => (!t ? null : bones.has(t) ? 'bones' : prev.has(t) ? 'prev' : 'other');
  const draws = G.draws.filter((d) => progs.has(d.program)).map((d) => Object.fromEntries(Object.entries(d.samplers).map(([k, v]) => [k, [v.unit, what(v.texture)]])));
  return { sources: G.sources.map((s) => s.src), draws };
}

test('the skinned ICT head: the stage unchanged by the velocity on another renderer; the hooked one binds the bones and the previous bones apart', async () => {
  const fig = await figure();
  assert.ok(fig.ictOn && fig.ictMesh.visible, 'the ICT head shown');
  const G0 = glStandIn({ active: true });
  const before = draw(fig, G0, new THREE.WebGLRenderer({ canvas: canvasStandIn(), context: G0.gl }));
  assert.ok(before.draws.length > 0, 'his program drawn');
  assert.ok(before.draws.every((d) => d.boneTexture?.[1] === 'bones'), 'a skeleton\'s bones bound at each draw');

  const { installVelocity } = await import('../src/render/velocity.js');
  const V = glStandIn({ active: true });
  const view = new THREE.WebGLRenderer({ canvas: canvasStandIn(), context: V.gl });
  assert.equal(installVelocity(view), true);

  // the stage after: the same texts, the same samplers on the same units, bound to the same kind of texture
  const G1 = glStandIn({ active: true });
  const after = draw(fig, G1, new THREE.WebGLRenderer({ canvas: canvasStandIn(), context: G1.gl }));
  assert.deepEqual(after.sources, before.sources, 'the stage\'s program texts');
  assert.deepEqual(after.draws, before.draws, 'the stage\'s draws: their samplers, units and textures');
  assert.ok(after.sources.every((s) => !s.includes('velPrevBoneTexture') && !s.includes('VEL_ON')), 'no velocity text on the stage');

  // the hooked renderer: the previous bones on a unit of their own, every sampler on its own unit
  const hooked = draw(fig, V, view);
  assert.ok(hooked.draws.length > 0);
  for (const d of hooked.draws) {
    assert.equal(d.boneTexture?.[1], 'bones', JSON.stringify(d));
    assert.equal(d.velPrevBoneTexture?.[1], 'prev', JSON.stringify(d));
    const units = Object.values(d).map((v) => v[0]);
    assert.equal(new Set(units).size, units.length, `distinct units: ${JSON.stringify(d)}`);
  }
});
