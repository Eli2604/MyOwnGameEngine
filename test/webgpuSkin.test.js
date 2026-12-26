// The figure's skin on the WebGPU path (FEAT-332, WP-GPUSKIN; docs/engine/rendering/renderer-core.md "The WebGPU path"):
// faces.html on WebGPU drew the ICT face, the ears and both hands solid black. The figure's port (render/tslMaterials.js
// figureSurface) sets the material's normal (normalNode: the pores' relief, now render/tslSkin.js bumpNormal) and worked it out
// from normalView, but on the WebGPU path normalView IS the material's normalNode: three wrote normalView = tsl_normal at
// its first read, at the top of the colour's function, before tsl_normal was set, so the whole light had a zero normal
// (normalize(0) = NaN in normalWorld: the hemisphere, the probes, the caustics; the face's own Nv NaN too). The stage's
// sailor is built as faces.html builds him and his skin's materials (body, hands, the ICT head) compiled to WGSL in node:
// the normal is set before it is read, every uniform the fragment reads has a finite value once the nodes are updated,
// every texture bound is a real one with data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import * as W from 'three/webgpu';
import { installNodeMaterials, portOf } from '../src/render/tslMaterials.js';
import { pbrContext } from '../src/render/pbr.js';
import { parseIctHead, setIctHead } from '../src/operator/ictHead.js';

// The offline compiler (as test/webgpuVertexBuffers.test.js): three/webgpu's WGSL node builder on a renderer never initialised.
const R = new W.WebGPURenderer({ canvas: { getContext: () => null, style: {}, addEventListener() {}, width: 1, height: 1 } });
R._bindings = undefined;
R.hasFeature = () => false;
R.backend.device = { limits: { maxUniformBufferBindingSize: 65536 } };
installNodeMaterials(R, { ctx: pbrContext(16), fill() {}, wantAll() {} });
const SCENE = new THREE.Scene();
const CAM = new THREE.PerspectiveCamera();
const LIGHT = new THREE.DirectionalLight();
const HEMI = new THREE.HemisphereLight();
SCENE.add(LIGHT, HEMI);

/** The mesh's draw as the path builds it: its node material, the WGSL, and its bindings with the nodes updated for a draw. */
function build(o, m) {
  const n = R.library.fromMaterial(m);
  const b = new W.WGSLNodeBuilder(o, R);
  b.scene = SCENE;
  b.camera = CAM;
  b.material = n;
  b.lightsNode = R.lighting.getNode(SCENE, CAM);
  b.lightsNode.setLights([LIGHT, HEMI]);
  b.environmentNode = null;
  b.fogNode = null;
  b.build();
  // (as a draw: the frame's material and object, every node's update once)
  const fr = new W.NodeFrame();
  Object.assign(fr, { material: n, object: o, camera: CAM, scene: SCENE, renderer: R });
  for (const u of [...b.updateBeforeNodes, ...b.updateNodes]) fr.updateNode(u);
  return { n, b, fs: b.fragmentShader };
}

let FIG = null;
async function sailor() {
  if (FIG) return FIG;
  const DIR = new URL('../public/library/objects/anatomy/heads/ict-face/', import.meta.url);
  const META = JSON.parse(readFileSync(new URL('head.json', DIR), 'utf8'));
  const BIN = readFileSync(new URL('head.bin', DIR));
  setIctHead(parseIctHead(META, BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength)));
  const { loadSailorAssets, OperatorFigure } = await import('../src/operator/rig.js');
  const { stripKit } = await import('../src/render/bareFigure.js');
  const doc = globalThis.document;
  const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
  globalThis.document ??= { createElement: () => ({ getContext: () => ctx }) };
  try {
    const S = await loadSailorAssets({ lod: 'low', sync: true });
    const f = new OperatorFigure(S, { zones: false, loadout: 'unarmed' });
    stripKit(f, S);
    // (as faces.html dresses him: the period dress, his skin and hair; the ICT head; the close rung's hands)
    f.setOutfit?.({ id: 'period', cloth: [0.62, 0.58, 0.5], waistcoat: [0.3, 0.22, 0.16], breeches: [0.32, 0.27, 0.2] });
    f.setLooks({ skin: 'tan', hair: 'short', hairColour: '#3b2a1a', seed: 7 });
    await f.setHeadModel('ict');
    for (let i = 0; i < 3; i++) f.update(1 / 60);
    FIG = f;
    return f;
  } finally {
    globalThis.document = doc;
  }
}
const shown = (o) => {
  for (let p = o; p; p = p.parent) if (!p.visible) return false;
  return true;
};
/** His shown meshes drawn with the figure's port (the skin's: body, hands, the ICT head). */
async function skinMeshes() {
  const f = await sailor();
  const out = [];
  f.group.traverse((o) => {
    if (!o.isMesh || !o.material || !shown(o)) return;
    for (const m of [].concat(o.material)) if (portOf(m).via === 'tsl:figure') out.push([o, m]);
  });
  return { f, out };
}
const label = (o) => `${o.name || o.geometry.name || o.type} (${o.skeleton?.bones.length ?? 0} bones)`;
/** The fragment's main body. */
const mainOf = (fs) => fs.slice(fs.indexOf('@fragment'));

test('the skin\'s normal on WebGPU: the material\'s normal set before the light reads it (no zero normal, no normalize(0))', async () => {
  const { f, out } = await skinMeshes();
  assert.ok(f.ictOn, 'the ICT head on');
  SCENE.add(f.group);
  SCENE.updateMatrixWorld(true);
  try {
    const names = out.map(([o]) => label(o));
    assert.ok(out.some(([, m]) => m.userData.head), `the ICT head among them: ${names}`);
    assert.ok(out.some(([o]) => o.skeleton?.bones.length > 22), `the hands on the digit bones among them: ${names}`);
    for (const [o, m] of out) {
      const { n, fs } = build(o, m);
      const main = mainOf(fs);
      assert.ok(n.normalNode, `${label(o)}: the port sets the normal (the pores' relief)`);
      const set = main.indexOf('tsl_normal = ');
      const first = main.indexOf('normalView = ');
      assert.ok(set > 0, `${label(o)}: the normal worked out in the fragment`);
      assert.ok(first > set, `${label(o)}: normalView taken from tsl_normal before tsl_normal is set (${first} < ${set})`);
      // nothing before it reads normalView or normalWorld (the self-reference: a zero normal, normalize(0) = NaN)
      assert.doesNotMatch(main.slice(0, set), /\bnormalView\b|\bnormalWorld\b/, `${label(o)}: the normal read before it is set`);
      if (m.userData.head) assert.match(main, /tsl_fNv = normalize\( normalViewGeometry \)/, 'the face\'s Nv the surface\'s own normal');
    }
  } finally {
    SCENE.remove(f.group);
  }
});

test('the skin\'s uniforms and textures on WebGPU: every uniform the fragment and vertex read finite once the nodes are updated, every texture a real one with data', async () => {
  const { f, out } = await skinMeshes();
  SCENE.add(f.group);
  SCENE.updateMatrixWorld(true);
  const flat = (v) => {
    if (typeof v === 'number') return [v];
    if (v?.isMatrix3 || v?.isMatrix4) return [...v.elements];
    if (v?.toArray) return v.toArray();
    if (Array.isArray(v) || ArrayBuffer.isView(v)) return [...v].flatMap(flat);
    return [NaN];
  };
  try {
    for (const [o, m] of out) {
      const { b } = build(o, m);
      let uniforms = 0, textures = 0, buffers = 0;
      for (const g of b.getBindings()) {
        for (const x of g.bindings) {
          const at = `${label(o)} ${g.name}.${x.name}`;
          if (x.uniforms) {
            for (const u of x.uniforms) {
              const vals = flat(u.getValue());
              assert.ok(vals.length > 0 && vals.every(Number.isFinite), `${at}.${u.name}: ${JSON.stringify(vals).slice(0, 80)}`);
              uniforms++;
            }
          } else if (x.isNodeUniformBuffer || x.isUniformBuffer) {
            const buf = x.buffer;
            assert.ok(buf && buf.length > 0, `${at}: a buffer`);
            assert.ok([...buf].every(Number.isFinite), `${at}: finite`);
            buffers++;
          } else if (x.texture !== undefined) {
            const t = x.texture, img = t?.image;
            assert.ok(t?.isTexture, `${at}: a texture`);
            assert.ok(img && img.width > 0 && img.height > 0, `${at}: an image ${img?.width}×${img?.height}`);
            if (img.data) assert.ok(img.data.length >= img.width * img.height, `${at}: its data`);
            textures++;
          }
        }
      }
      assert.ok(uniforms > 20, `${label(o)}: ${uniforms} uniforms read`);
      assert.ok(buffers >= 1 && textures >= 1, `${label(o)}: ${buffers} buffers, ${textures} textures`);
    }
  } finally {
    SCENE.remove(f.group);
  }
});

test('the ports work a normal out from the surface\'s own (tslLook.js surfaceNormalView), not from normalView, where they set the material\'s', () => {
  const look = readFileSync(new URL('../src/render/tslLook.js', import.meta.url), 'utf8');
  const face = readFileSync(new URL('../src/render/tslFace.js', import.meta.url), 'utf8');
  assert.match(look, /export const surfaceNormalView = \(\) => normalize\(negateOnBackSide\(normalViewGeometry\)\)/);
  // (WP-WGPU3C: the relief by render/tslSkin.js bumpNormal, on the surface's own normal the figure's port hands it)
  const skin = readFileSync(new URL('../src/render/tslSkin.js', import.meta.url), 'utf8');
  const mats = readFileSync(new URL('../src/render/tslMaterials.js', import.meta.url), 'utf8');
  const bump = skin.slice(skin.indexOf('export function bumpNormal'), skin.indexOf('/* -----', skin.indexOf('export function bumpNormal')));
  assert.doesNotMatch(bump, /normalView/);
  assert.match(mats, /const N0 = surfaceNormalView\(\);/);
  assert.match(mats, /normal: bumpNormal\(h\.mul\(BUMP_K\), N0\)/);
  assert.doesNotMatch(face, /\bnormalView\b/, 'the face (its fragment\'s top, before the normal is set) reads no normalView');
});
