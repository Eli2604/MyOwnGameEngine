// FEAT-197: the assistant's splat on a library object (editor/assistantStudio.js splat { object }: the 📦 Objects'
// Physics › Splat it, objects/splatTool.js), and the trace map's snow reaching a figure's skin and garments
// (operator/traceFig.js: the map's extras bound to his materials; operator/skinShader.js, operator/clothFigure.js read it).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { installFakeDom } from './fakeDom.js';
import { ModelStore } from '../src/objects/modelStore.js';
import { mountObjectsPanel } from '../src/objects/panel.js';
import { saveDesign, startMesh } from '../src/objects/library.js';
import { toGeometry } from '../src/objects/design.js';
import { objectSplat } from '../src/objects/splatTool.js';
import { AssistantApi } from '../src/editor/assistantApi.js';
import { TOOLS } from '../src/editor/assistantTools.js';
import { attachTraces, stepTraces, detachTraces } from '../src/operator/traceFig.js';
import { traceUniformValues } from '../src/operator/traceFig.js';
import { SKIN_FRAG_FN } from '../src/operator/skinShader.js';
import { clothMaterial } from '../src/operator/clothFigure.js';

const doc = installFakeDom();

async function objectsWithSplat() {
  const S = new ModelStore();
  const E = await saveDesign(S, startMesh('box'), { name: 'Crate' });
  await saveDesign(S, startMesh('sphere'), { name: 'Ball' });
  const box = doc.createElement('div');
  doc.body.append(box);
  const P = mountObjectsPanel(box, { store: S, objectId: E.id });
  await P.ready;
  // (the stage's view: the open object's mesh, as objects/stage.js draws it)
  const scene = new THREE.Scene();
  let view = null, of = null;
  const camera = new THREE.PerspectiveCamera(40, 1, 0.01, 100);
  camera.position.set(0, 1, 3);
  const viewNow = () => {
    const D = P.doc();
    if (D.mesh && of !== D.mesh) {
      if (view) scene.remove(view);
      view = new THREE.Mesh(toGeometry(D.mesh), new THREE.MeshStandardMaterial());
      scene.add(view);
      of = D.mesh;
    }
    return view;
  };
  const said = [];
  const splat = objectSplat({ camera, view: viewNow, doc: () => P.doc(), say: (t) => said.push(t) });
  const st = { panel: P, splat };
  const ed = { undo: [], redo: [] };
  const api = new AssistantApi(ed, { objects: st });
  return { api, P, splat, said, view: () => view };
}

test('splat { object }: a library object opened in 📦 Objects, thrown at from a side, its readout; the object unchanged', async () => {
  const spec = TOOLS.find((t) => t.name === 'splat');
  assert.ok(spec.input.properties.object, 'the tool takes an object');
  const { api, P, splat, view } = await objectsWithSplat();
  const r = await api.call('splat', { object: 'Ball', fluid: 'wine', side: 'front', amount: 0.8 });
  assert.equal(r.object, 'Ball');
  assert.equal(P.doc().entry.name, 'Ball', 'opened there');
  assert.ok(r.hits > 0, `hits ${r.hits}`);
  assert.match(r.readout, /wet|stain/);
  const map = splat.map();
  assert.ok(map, 'its stand-in has a map');
  // (from the front: what it hit faces +z)
  let zf = 0, zb = 0;
  for (const t of map.L.list) if (map.W[t] + map.F[t] > 0.05) map.L.P[t * 3 + 2] > 0 ? zf++ : zb++;
  assert.ok(zf > zb * 3, `on its front ${zf}, back ${zb}`);
  assert.equal(view().visible, false, 'the stand-in shown in its place');
  // wait: its time passed at once (×60): drier
  const wet0 = map.summary().wet;
  const r2 = await api.call('splat', { object: 'open', speed: 60, wait: 10 });
  assert.equal(r2.object, 'Ball');
  assert.ok(map.summary().wet < wet0, `drying ${wet0.toFixed(3)} → ${map.summary().wet.toFixed(3)}`);
  // reset: clean; a bucket, rain and snow
  const r3 = await api.call('splat', { object: 'open', reset: true });
  assert.equal(r3.readout, 'Clean and dry.');
  await api.call('splat', { object: 'Ball', fluid: 'snow', side: 'top', amount: 1 });
  assert.ok(map.summary().snow > 0, 'snow on it');
  await api.call('splat', { object: 'Ball', reset: true, fluid: 'rain', amount: 1, speed: 1, wait: 5 });
  assert.ok(map.summary().wet > 0, 'rained on');
  // a name it does not know: said
  assert.match((await api.call('splat', { object: 'Nothing such' })).error ?? '', /No object/);
  splat.off();
  assert.equal(view().visible, true, 'Off: the object as it was');
});

test('the map\'s snow reaches his skin and garments: its extras bound to their uniforms, read by their shaders', () => {
  // a figure's materials as traceFig binds them: his skin's, a garment's
  const skin = { userData: traceUniformValues() };
  const cloth = clothMaterial({ t: 'shirt', mat: 'cotton', col: '#334455' });
  const fig = { mat: skin, cloth: { items: [{ mat: cloth, wx: [2, 3, 4, 5] }], bare: true } };
  const T = attachTraces(fig, { N: 16 });
  assert.equal(skin.userData.uTr.value, T.tex, 'his skin bound to his map');
  assert.equal(cloth.userData.cloth.uTr.value, T.tex, 'his garment too');
  assert.equal(cloth.userData.cloth.uTrOn.value.x, 1);
  // snow falling on him: on his head and shoulders (the outermost layer there), its extras block written
  for (let i = 0; i < 40; i++) T.map.snow(8, [0, 0], 0.5);
  T.map.env.T = -5;
  stepTraces(fig, 0.2);
  const N = T.N, W2 = N * 2, nl = 4;
  let snow = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) snow = Math.max(snow, T.data[((nl * N + y) * W2 + x) * 4]);
  assert.ok(snow > 60, `snow in the texture's extras ${snow}`);
  // the shaders read it: the skin's weather function and the garment's colour
  assert.match(SKIN_FRAG_FN, /tsn=clamp\(trX\(tuv\)\.x/);
  // (WP-SKINNING 55bb7605c: his programs carry three's skinning chunks, which operator/dqSkin.js patches round)
  const sh = { uniforms: {}, vertexShader: '#include <common>\n#include <skinning_pars_vertex>\n#include <skinbase_vertex>\n#include <begin_vertex>\n#include <skinning_vertex>\n#include <defaultnormal_vertex>', fragmentShader: '#include <common>\n#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <normal_fragment_maps>' };
  cloth.onBeforeCompile(sh);
  assert.match(sh.fragmentShader, /clSn=clamp\(trX\(tuv\)\.x/);
  assert.ok(sh.uniforms.uTr.value === T.tex);
  detachTraces(fig);
  assert.equal(cloth.userData.cloth.uTrOn.value.x, 0);
});
