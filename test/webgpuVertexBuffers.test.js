// The vertex buffers a draw binds on the WebGPU path (FEAT-332, WP-GPUSWITCH4; docs/engine/rendering/renderer-core.md "The
// WebGPU path"): WebGPU allows maxVertexBuffers (8 on most adapters) in a pipeline, and the ICT head (position, normal,
// skinIndex, skinWeight, aId, aG, aRest, aUV, aAO) and the hair cards read nine: their pipelines failed and faces.html was
// black. The stage's sailor (his figure, the ICT head, his hair) is built and every mesh compiled to WGSL in node as the
// path draws it; its vertex buffers counted through the guard (render/gpuVertexBuffers.js) and laid out by three's own
// WebGPU code. And the writeBuffer fault's guard (three's shared uniform groups uncounted only by what counted them).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import * as W from 'three/webgpu';
import { GPU_RULES } from '../src/render/gpuPath.js';
import { installNodeMaterials } from '../src/render/tslMaterials.js';
import { pbrContext } from '../src/render/pbr.js';
import { parseIctHead, setIctHead } from '../src/operator/ictHead.js';
import { vertexBuffersOf, vertexBufferLimitOf, packFor, packedOf, packable, hookRenderObject, guardVertexBuffers, guardSharedBindings, withPacked } from '../src/render/gpuVertexBuffers.js';

const LIMIT = GPU_RULES.vertexBuffers.limit;
const THREE_SRC = readFileSync(new URL('../node_modules/three/build/three.webgpu.js', import.meta.url), 'utf8');

// The offline compiler (as test/webgpuUniformLimit.test.js): three/webgpu's WGSL node builder on a renderer never initialised.
const R = new W.WebGPURenderer({ canvas: { getContext: () => null, style: {}, addEventListener() {}, width: 1, height: 1 } });
R._bindings = undefined;
R.hasFeature = () => false;
R.backend.device = { limits: { maxUniformBufferBindingSize: 65536 } }; // (the skinned meshes' bone matrices)
installNodeMaterials(R, { ctx: pbrContext(16), fill() {}, wantAll() {} });
const SCENE = new THREE.Scene();
const CAM = new THREE.PerspectiveCamera();
const LIGHT = new THREE.DirectionalLight();
const HEMI = new THREE.HemisphereLight();
SCENE.add(LIGHT, HEMI);
/** The node attributes a mesh's draw reads on the WebGPU path (its material as the path converts it). */
function nodeAttributesOf(o, m) {
  const n = R.library.fromMaterial(m);
  const oe = console.error, ow = console.warn;
  console.error = console.warn = () => {};
  try {
    const b = new W.WGSLNodeBuilder(o, R);
    b.scene = SCENE;
    b.camera = CAM;
    b.material = n;
    b.lightsNode = R.lighting.getNode(SCENE, CAM);
    b.lightsNode.setLights([LIGHT, HEMI]);
    b.environmentNode = null;
    b.fogNode = null;
    b.build();
    return { attrs: b.getAttributesArray(), name: n.name || n.type };
  } finally {
    console.error = oe;
    console.warn = ow;
  }
}

/** A render object as three's (RenderObject.getAttributes, getVertexBuffers, needsGeometryUpdate: the same steps). */
class MiniRenderObject {
  constructor(object, nodeAttributes) {
    this.object = object;
    this.geometry = object.geometry;
    this.material = object.material;
    this.attributes = null;
    this.attributesId = null;
    this.vertexBuffers = null;
    this.state = { nodeAttributes };
  }
  getNodeBuilderState() {
    return this.state;
  }
  getAttributes() {
    if (this.attributes !== null) return this.attributes;
    const attributes = [], vertexBuffers = new Set(), attributesId = {};
    for (const na of this.state.nodeAttributes) {
      let a;
      if (na.node && na.node.attribute) a = na.node.getObjectAttribute(this.object);
      else {
        a = this.geometry.getAttribute(na.name);
        if (a !== undefined) attributesId[na.name] = a.isInterleavedBufferAttribute ? a.data.uuid : a.id;
      }
      if (a === undefined) continue;
      attributes.push(a);
      vertexBuffers.add(a.isInterleavedBufferAttribute ? a.data : a);
    }
    this.attributes = attributes;
    this.attributesId = attributesId;
    this.vertexBuffers = [...vertexBuffers];
    return attributes;
  }
  getVertexBuffers() {
    if (this.vertexBuffers === null) this.getAttributes();
    return this.vertexBuffers;
  }
  get needsGeometryUpdate() {
    if (this.attributes !== null) {
      for (const name in this.attributesId) {
        const a = this.geometry.getAttribute(name);
        if (a === undefined) return true;
        if (this.attributesId[name] !== (a.isInterleavedBufferAttribute ? a.data.uuid : a.id)) return true;
      }
    }
    return false;
  }
}

// three's own steps the guard relies on (r187): the attributes by name from the geometry, compared by id each frame
test('three\'s RenderObject takes a draw\'s attributes from geometry.getAttribute by name, and compares them so each frame', () => {
  assert.match(THREE_SRC, /attribute = geometry\.getAttribute\( nodeAttribute\.name \);/);
  assert.match(THREE_SRC, /const attribute = this\.geometry\.getAttribute\( name \);\s+if \( attribute === undefined \) return true;\s+const id = attribute\.isInterleavedBufferAttribute \? attribute\.data\.uuid : attribute\.id;/);
  assert.match(THREE_SRC, /const renderObject = this\._objects\.get\( object, material, scene, camera, lightsNode, this\._currentRenderContext, clippingContext, passId \);/);
  assert.match(THREE_SRC, /exceeds|maxVertexBuffers|getVertexBufferLayout\( renderObject \)/);
});

let FIG = null;
async function sailor() {
  if (FIG) return FIG;
  const DIR = new URL('../public/library/objects/anatomy/heads/ict-face/', import.meta.url);
  const META = JSON.parse(readFileSync(new URL('head.json', DIR), 'utf8'));
  const BIN = readFileSync(new URL('head.bin', DIR));
  setIctHead(parseIctHead(META, BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength)));
  const { loadSailorAssets, OperatorFigure } = await import('../src/operator/rig.js');
  const { stripKit } = await import('../src/render/bareFigure.js');
  const { faceView } = await import('../src/operator/faceAnim.js');
  const doc = globalThis.document;
  const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
  globalThis.document ??= { createElement: () => ({ getContext: () => ctx }) };
  try {
    const S = await loadSailorAssets({ lod: 'low', sync: true });
    faceView.on = false;
    const f = new OperatorFigure(S, { zones: false, loadout: 'unarmed' });
    stripKit(f, S);
    // (as faces.html dresses him: the period dress, his skin and hair)
    f.setOutfit?.({ id: 'period', cloth: [0.62, 0.58, 0.5], waistcoat: [0.3, 0.22, 0.16], breeches: [0.32, 0.27, 0.2] });
    f.setLooks({ skin: 'tan', hair: 'short', hairColour: '#3b2a1a', seed: 7 });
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

test('the stage\'s sailor on WebGPU: every mesh\'s draw within the vertex buffers (the head and hair cards packed), laid out by three\'s own code', async () => {
  const f = await sailor();
  assert.ok(f.ictOn, 'the ICT head on');
  const root = f.root ?? f.group ?? f.object3d;
  SCENE.add(root);
  SCENE.updateMatrixWorld(true);
  const layout = new W.WebGPUBackend().attributeUtils;
  const over = [], seen = [];
  let meshes = 0;
  try {
    root.traverse((o) => {
      if (!o.isMesh || !o.material || !shown(o)) return;
      for (const m of [].concat(o.material)) {
        const { attrs, name } = nodeAttributesOf(o, m);
        const label = `${o.name || o.type} [${name}]`;
        meshes++;
        const before = vertexBuffersOf(attrs, o.geometry, o, (n) => o.geometry.attributes[n]).count;
        if (before > LIMIT) over.push(label);
        const ro = hookRenderObject(new MiniRenderObject(o, attrs), LIMIT);
        const bufs = ro.getVertexBuffers().length;
        assert.ok(bufs <= LIMIT, `${label}: ${bufs} vertex buffers (limit ${LIMIT})`);
        const lay = layout.getVertexBufferLayout(ro);
        assert.ok(lay.length <= LIMIT, `${label}: three lays out ${lay.length} vertex buffers`);
        // every attribute read still there, at its own location (as many as before)
        assert.equal(lay.reduce((s, l) => s + l.attributes.length, 0), attrs.filter((a) => (a.node?.attribute ? a.node.getObjectAttribute(o) : o.geometry.getAttribute(a.name)) !== undefined).length, label);
        assert.equal(ro.needsGeometryUpdate, false, `${label}: not rebuilt each frame`);
        seen.push([label, before, bufs]);
      }
    });
  } finally {
    SCENE.remove(root);
  }
  assert.ok(meshes > 5, `${meshes} meshes`);
  // (the fault reproduced: the head and the hair cards over before, both now within)
  assert.ok(over.some((l) => l.startsWith('ictHead')), `the ICT head was over: ${JSON.stringify(seen)}`);
  assert.ok(over.length >= 2, `the head and the hair cards: ${over.join('; ')}`);
  const head = f.ictMesh ?? null;
  if (head) {
    const P = packedOf(head.geometry);
    assert.ok(P, 'the head\'s geometry packed');
    for (const n of ['aId', 'aG', 'aRest', 'aUV', 'aAO']) assert.ok(P.names.includes(n), n);
    for (const n of ['position', 'normal']) assert.ok(!P.names.includes(n), `${n} kept its own (the CPU rewrites it)`);
    // its own attributes untouched for the CPU (their arrays as ever)
    assert.ok(head.geometry.attributes.aRest.array instanceof Float32Array);
    assert.equal(head.geometry.getAttribute('aRest').isInterleavedBufferAttribute, undefined);
  }
});

test('the packed copy: the values the geometry\'s own, followed when they change, planned again when one is replaced', () => {
  const g = new THREE.BufferGeometry();
  const n = 5;
  const add = (name, k, Arr = Float32Array, norm = false) => {
    const a = new THREE.BufferAttribute(new Arr(n * k).map((_, i) => i + k * 100), k, norm);
    g.setAttribute(name, a);
    return a;
  };
  for (const [nm, k] of [['position', 3], ['normal', 3], ['skinWeight', 4], ['aId', 1], ['aG', 2], ['aRest', 3], ['aUV', 2], ['aAO', 1]]) add(nm, k);
  add('skinIndex', 4, Uint16Array);
  add('aRoot', 3, Uint8Array, true);
  assert.ok(!packable(g.attributes.skinIndex) && !packable(g.attributes.aRoot), 'integers and normalized ones keep their own format');
  const obj = new THREE.Mesh(g);
  const attrs = Object.keys(g.attributes).map((name) => ({ name }));
  assert.equal(vertexBuffersOf(attrs, g, obj).count, 10);
  const plan = packFor(g, attrs, obj, LIMIT);
  assert.ok(plan.fits);
  assert.deepEqual([...plan.names].sort(), ['aAO', 'aG', 'aId', 'aRest', 'aUV', 'skinWeight']);
  assert.equal(vertexBuffersOf(attrs, g, obj).count, 5, 'position, normal, skinIndex, aRoot and the packed one');
  const same = (nm) => {
    const a = plan.attrs.get(nm), s = g.attributes[nm];
    for (let i = 0; i < n; i++) for (let c = 0; c < s.itemSize; c++) assert.equal(a.getComponent(i, c), s.array[i * s.itemSize + c], `${nm}[${i}].${c}`);
  };
  for (const nm of plan.names) same(nm);
  // changed on the CPU: copied at the next sync, the copy's version moved (three uploads it)
  const v0 = plan.data.version;
  g.attributes.aRest.array[4] = -7;
  g.attributes.aRest.needsUpdate = true;
  assert.equal(plan.sync(), true);
  same('aRest');
  assert.ok(plan.data.version > v0);
  // a render object drawn from it; one attribute replaced: rebuilt once, from a new copy
  const ro = hookRenderObject(new MiniRenderObject(obj, attrs), LIMIT);
  assert.equal(ro.getVertexBuffers().length, 5);
  assert.equal(ro.needsGeometryUpdate, false);
  add('aG', 2);
  assert.equal(ro.needsGeometryUpdate, true, 'the replaced one seen');
  ro.attributes = ro.vertexBuffers = null; // (three's setGeometry)
  assert.equal(ro.getVertexBuffers().length, 5);
  assert.notEqual(packedOf(g), plan);
  for (const nm of packedOf(g).names) assert.ok(g.attributes[nm]);
  assert.equal(ro.needsGeometryUpdate, false);
  // withPacked: the renderer's view only for the call
  withPacked(g, () => assert.ok(g.getAttribute('aId').isInterleavedBufferAttribute));
  assert.equal(g.getAttribute('aId'), g.attributes.aId);
  assert.ok(!Object.prototype.hasOwnProperty.call(g, 'getAttribute'));
  // within the limit: nothing packed
  const small = new THREE.BoxGeometry();
  const ro2 = hookRenderObject(new MiniRenderObject(new THREE.Mesh(small), ['position', 'normal', 'uv'].map((name) => ({ name }))), LIMIT);
  assert.equal(ro2.getVertexBuffers().length, 3);
  assert.equal(packedOf(small), null);
});

test('the guard on the renderer: every render object hooked, the device\'s limit, the copy kept in step each frame and freed with its geometry', () => {
  assert.equal(LIMIT, 8, 'WebGPU\'s default, and most adapters\'');
  assert.equal(vertexBufferLimitOf({ backend: { device: { limits: { maxVertexBuffers: 12 } } } }), 12);
  assert.equal(vertexBufferLimitOf({}), LIMIT);
  // (the WebGL path: no render objects, nothing installed)
  assert.equal(guardVertexBuffers({}), null);
  const g = new THREE.BufferGeometry();
  for (const nm of ['position', 'normal', 'a0', 'a1', 'a2']) g.setAttribute(nm, new THREE.BufferAttribute(new Float32Array(6), 2));
  const obj = new THREE.Mesh(g);
  const attrs = Object.keys(g.attributes).map((name) => ({ name }));
  const deleted = [];
  const r = { backend: { device: { limits: { maxVertexBuffers: 3 } } }, _attributes: { delete: (b) => deleted.push(b) }, _objects: { get: () => new MiniRenderObject(obj, attrs) } };
  const seen = [];
  const G = guardVertexBuffers(r, (m) => seen.push(m));
  assert.equal(guardVertexBuffers(r), G, 'installed once');
  const ro = r._objects.get();
  assert.equal(ro.getVertexBuffers().length, 3, 'position, normal and a0..a2 joined');
  assert.deepEqual(seen, []);
  assert.ok(G.packed.includes(g));
  const v = packedOf(g).data.version;
  g.attributes.a1.array[0] = 3;
  g.attributes.a1.needsUpdate = true;
  r._objects.get();
  assert.ok(packedOf(g).data.version > v, 'synced as the frame takes its render objects');
  const data = packedOf(g).data;
  g.dispose();
  assert.equal(packedOf(g), null);
  assert.deepEqual(deleted, [data], 'the copy\'s GPU buffer freed');
  // still over once packed (nothing packable): named, not hidden
  const h = new THREE.BufferGeometry();
  for (const nm of ['b0', 'b1', 'b2', 'b3']) h.setAttribute(nm, new THREE.BufferAttribute(new Uint16Array(4), 2));
  const r2 = { backend: { device: { limits: { maxVertexBuffers: 3 } } }, _objects: { get: () => new MiniRenderObject(new THREE.Mesh(h, new THREE.MeshBasicMaterial({ name: 'm' })), ['b0', 'b1', 'b2', 'b3'].map((name) => ({ name }))) } };
  const msgs = [];
  guardVertexBuffers(r2, (m) => msgs.push(m));
  r2._objects.get().getAttributes();
  assert.match(msgs[0], /^m: 4 vertex buffers \(the device allows 3\), not drawn/);
});

test('the writeBuffer fault: a render object disposed before its bindings were made does not uncount the shared groups', () => {
  // three's steps: the bindings counted when made (getForRender's initialized) and uncounted on dispose without asking
  assert.match(THREE_SRC, /if \( renderObjectData\.initialized !== true \) \{\s+\/\/ bind groups are created once per object\s+this\._createBindings\( bindings \);/);
  assert.match(THREE_SRC, /deleteForRender\( renderObject \) \{\s+const bindings = renderObject\.getBindings\(\);\s+this\._destroyBindings\( bindings \);/);
  // a Bindings as three's (a DataMap; usedTimes on the shared group)
  const shared = { usedTimes: 0, destroyed: false };
  const data = new WeakMap();
  const B = {
    get: (o) => (data.has(o) ? data.get(o) : (data.set(o, {}), data.get(o))),
    has: (o) => data.has(o),
    delete: (o) => data.delete(o),
    getForRender(ro) {
      const d = this.get(ro);
      if (d.initialized !== true) (shared.usedTimes++, (d.initialized = true));
    },
    deleteForRender(ro) {
      if (--shared.usedTimes === 0) shared.destroyed = true;
      this.delete(ro);
    },
  };
  const r = { _bindings: B };
  assert.equal(guardSharedBindings(r), true);
  assert.equal(guardSharedBindings(r), true, 'once');
  const drawn = {}, early = {};
  B.getForRender(drawn);
  B.deleteForRender(early); // (made by compileAsync, replaced before it was drawn)
  assert.equal(shared.usedTimes, 1, 'the drawn one still counted');
  assert.equal(shared.destroyed, false, 'its uniform buffer kept');
  B.deleteForRender(drawn);
  assert.equal(shared.destroyed, true, 'freed with its last user');
  assert.equal(guardSharedBindings({}), false);
});
