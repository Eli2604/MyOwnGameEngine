// The figure's skin surface on WebGPU (FEAT-332 A15 stage 3, WP-WGPU3C; docs/engine/rendering/renderer-core.md "The figure's skin
// on WebGPU"): operator/shader.js's procedural surface (each part by its id, the period clothes, the bare skin), the pre-integrated
// skin (the curvature's table, the light through the thin parts, two lobes) and the pores by region ported to TSL
// (render/tslFigure.js, render/tslSkin.js, render/tslFace.js). The stage's sailor (as faces.html dresses him) compiled to WGSL in
// node: his skin's materials read the GLSL's uniforms, the table is bound, the limits hold; the GLSL's own literals held to its text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import * as W from 'three/webgpu';
import { installNodeMaterials, portOf } from '../src/render/tslMaterials.js';
import { pbrContext } from '../src/render/pbr.js';
import { GPU_RULES, uniformBuffersPerStage } from '../src/render/gpuPath.js';
import { parseIctHead, setIctHead } from '../src/operator/ictHead.js';
import { SKIN_GLSL_NUMBERS, preInt } from '../src/render/tslSkin.js';
import { FACE_GLSL_NUMBERS } from '../src/render/tslFace.js';

const src = (p) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const SHADER = src('operator/shader.js'), GARMENT = src('operator/garment.js'), A6 = src('operator/skinA6.js');
const FIGURE = src('render/tslFigure.js'), SKINSH = src('operator/skinShader.js');

// The offline compiler (as test/webgpuSkin.test.js): three/webgpu's WGSL node builder on a renderer never initialised.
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
  const warned = [];
  const ow = console.warn;
  console.warn = (...a) => warned.push(a.join(' '));
  try {
    b.build();
  } finally {
    console.warn = ow;
  }
  const vstruct = b.vertexShader.match(/struct VaryingsStruct \{([\s\S]*?)\n\}/)?.[1] ?? '';
  return { n, b, fs: b.fragmentShader, warned, locations: (vstruct.match(/@location\(/g) ?? []).length };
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
async function figureMeshes() {
  const f = await sailor();
  const out = [];
  f.group.traverse((o) => {
    if (!o.isMesh || !o.material || !shown(o)) return;
    for (const m of [].concat(o.material)) if (portOf(m).via === 'tsl:figure') out.push([o, m]);
  });
  return { f, out };
}
const label = (o) => `${o.name || o.geometry.name || o.type} (${o.skeleton?.bones.length ?? 0} bones)`;

test('the sailor\'s skin on WebGPU: his procedural surface, the pre-integrated table and the pores by region compiled, within the limits', async () => {
  const { f, out } = await figureMeshes();
  assert.ok(f.ictOn, 'the ICT head on');
  SCENE.add(f.group);
  SCENE.updateMatrixWorld(true);
  try {
    assert.ok(out.length >= 3, `his skin's meshes: ${out.map(([o]) => label(o))}`);
    for (const [o, m] of out) {
      const { n, b, fs, warned, locations } = build(o, m);
      const at = label(o);
      assert.deepEqual(warned.filter((w) => /TSL|Invalid|reserved/.test(w)), [], `${at}: no TSL warnings`);
      // the limits: uniform buffers a stage, inter-stage variables, vertex buffers (packed by the guard where over)
      const ub = uniformBuffersPerStage(b);
      for (const st of ['vertex', 'fragment']) assert.ok(ub[st] <= GPU_RULES.limits.uniformBuffersPerStage, `${at}: ${ub[st]} uniform buffers in its ${st} stage`);
      assert.ok(locations <= 16, `${at}: ${locations} inter-stage locations`);
      // (the vertex buffers after the guard's packing: test/webgpuVertexBuffers.test.js; the attributes the port reads, each a real one)
      for (const a of b.getAttributesArray()) assert.ok(o.geometry.getAttribute(a.name) || /^(position|normal|skin)/.test(a.name), `${at}: ${a.name} on the geometry`);
      // the procedural surface and the skin's light in the program
      assert.match(fs, /fn tsl_camo\b/, `${at}: shader.js camo`);
      assert.match(fs, /fn tsl_fbm\b/, `${at}: shader.js fbm`);
      assert.match(fs, /textureSampleLevel\(/, `${at}: the pre-integrated table read at its one level in the light`);
      assert.ok(n.sheenNode, `${at}: the cloth's sheen per part`);
      assert.ok(n.aoNode && n.emissiveNode && n.normalNode, `${at}: the occlusion, the glow, the relief`);
      const tex = b.getBindings().flatMap((g) => g.bindings).filter((x) => x.texture?.name === 'skin:preIntegrated');
      assert.equal(tex.length > 0, true, `${at}: the table bound`);
      if (m.userData.head) {
        assert.match(fs, /fn tsl_a6Cell\b/, 'the ICT head: the pores by region (skinA6.js a6Cell)');
        assert.ok(o.geometry.getAttribute('aCurv'), 'the ICT head has its baked curvature');
        assert.match(b.vertexShader, /aCurv/, 'the ICT head\'s curvature read');
      }
    }
  } finally {
    SCENE.remove(f.group);
  }
});

test('the port reads the GLSL\'s uniforms (the figure material\'s own, userData.U)', async () => {
  const { makeOperatorMaterial, makeOperatorHeadMaterial } = await import('../src/operator/shader.js');
  const body = makeOperatorMaterial();
  const head = makeOperatorHeadMaterial(body);
  // (the GLSL's name for each of U's keys the port reads)
  const GLSL = { skin: 'uSkin', cloth: 'uCloth', mud: 'uMud', clay: 'uClay', tattoo: 'uTattoo', hit: 'uHit', cov: 'uCov', cov2: 'uCov2', skc: 'uSkC', skc2: 'uSkC2' };
  const keys = new Set([...FIGURE.matchAll(/\b(?:U4|UF)\('(\w+)'\)/g)].map((x) => x[1]));
  assert.ok(keys.size >= 20, `${keys.size} uniforms read`);
  for (const k of keys) {
    for (const m of [body, head, body.userData.standIn]) assert.ok(m.userData.U[k], `${k} on the material's U`);
    const g = GLSL[k] ?? k;
    assert.match(SHADER + GARMENT + SKINSH, new RegExp(`uniform [^;]*\\b${g}\\b`), `${k}: the GLSL's ${g}`);
  }
  // the skin's light: the tier (uA6) and the table (uPreInt) are A6's own, shared
  assert.ok(body.userData.uA6 && body.userData.uPreInt?.value?.isDataTexture, 'uA6, uPreInt on the material');
  assert.equal(preInt.length, 3);
});

/** The numbers written in a piece of code (a GLSL or JS block; comments out), as a set of their absolute values. */
const literals = (s) =>
  new Set([...s.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/(?<![\w.])(\d+\.?\d*(?:e-?\d+)?|\.\d+(?:e-?\d+)?)/g)].map((x) => Math.abs(parseFloat(x[1]))));
const between = (s, a, b, what) => {
  const i = s.indexOf(a);
  assert.ok(i >= 0, `${what}: its start in the GLSL`);
  const j = s.indexOf(b, i + a.length);
  assert.ok(j > i, `${what}: its end in the GLSL`);
  return s.slice(i, j + b.length);
};
const block = (name) => {
  const a = `/* glsl:${name} */`, b = `/* /glsl:${name} */`;
  const i = FIGURE.indexOf(a), j = FIGURE.indexOf(b);
  assert.ok(i >= 0 && j > i, `the port's block ${name}`);
  return FIGURE.slice(i + a.length, j);
};

test('the procedural surface\'s literals: every number of each GLSL block in the port\'s block of the same name, nothing else there', () => {
  const GLSL = {
    camo: between(SHADER, 'vec3 camo(vec3 p){', ' return c;}', 'camo'),
    surf: between(SHADER, 'float wv=vA(p,1400.);', 'uCloth.rgb)*(.85+.3*vn(p*60.)),uCloth.a);}', 'surf'),
    garment: between(GARMENT, 'void cloth(vec3 c,int k,vec3 p){', '\n return false;\n}', 'garment'),
    skinpick: between(GARMENT, ' bool gSkin=false,gFace=false;', ' if(gSkin)skinSurf(p,gFace);', 'skinpick'),
    hair: between(GARMENT, ' if(id==19&&uHair.a>0.)', 'sSheen*=hm;}', 'hair'),
    lite: between(SHADER, ' if(id==16||id==23)return', 'lin(vec3(.8,.78,.7));', 'lite'),
    clay: between(SHADER, ' if(uClay>.5){', 'sr=1.;}', 'clay'),
    cover: between(SHADER, 'void coverCut(){', '\n}`;', 'cover'),
    hairline: between(GARMENT, ' if(gFace&&id==1&&vUV.y>.001){', 'sr=mix(sr,.8,hm);}', 'hairline'),
    after: between(SHADER, 'if(uTattoo>0.', '*.85);}', 'tattoo') + between(SHADER, 'if(uMud.x+uMud.y+uMud.z>0.){', 'mf);}', 'mud'),
  };
  // (the port's own small numbers: a JS loop's bounds, lin's 2.2, 0.5 and 1 in its helpers' arguments)
  const OWN = new Set([0, 1, 2, 3, 0.5, 2.2]);
  for (const [name, g] of Object.entries(GLSL)) {
    const G = literals(g), P = literals(block(name));
    const missing = [...G].filter((x) => !P.has(x));
    const extra = [...P].filter((x) => !G.has(x) && !OWN.has(x));
    assert.deepEqual(missing, [], `${name}: the GLSL's numbers not in the port`);
    assert.deepEqual(extra, [], `${name}: the port's numbers not in the GLSL`);
  }
});

test('the skin\'s literals: each held to the GLSL text it is in (garment.js skinSurf, skinA6.js, shader.js)', () => {
  const all = SHADER + GARMENT + A6;
  for (const [k, e] of Object.entries({ ...SKIN_GLSL_NUMBERS, tZone: FACE_GLSL_NUMBERS.tZone })) {
    assert.ok(all.includes(e.glsl), `${k}: ${e.glsl}`);
    const L = literals(e.glsl);
    const nums = Object.entries(e).filter(([n]) => n !== 'glsl').flatMap(([, v]) => [v].flat(2));
    for (const x of nums) assert.ok(L.has(Math.abs(x)), `${k}: ${x} in ${e.glsl}`);
  }
});

test('the skin\'s light in the port: the wrap at skinShade 0, the table at 1, the light through, two lobes at 2 (skin.json\'s numbers)', () => {
  const S = src('render/tslSkin.js');
  for (const s of ['select(A6.x.greaterThan(0.5), pi, gj)', 'step(1.5, A6.x)', 'SP.lobe0', 'SP.lobe1', 'SP.mix', 'TR.distortion', 'TR.power', 'P.fallback', 'P.cMax'])
    assert.ok(S.includes(s), s);
  const M = src('render/tslMaterials.js');
  assert.match(M, /const lit = \{ probe: true, caustic: causticOn\(m\), skin: \{ mask: skinP, n0: n0P, curv: curvP, ao: aoP, wrap: RULES\.look\.skin\.wrap \} \};/);
  assert.match(M, /litWith\(n, m\.userData\?\.head \? withMouthDebug\(n, mouthDebugMode\(\), \{ ao: aoP \}, lit\) : lit\)/);
  assert.deepEqual(GPU_RULES.look.skin.wrap, SKIN_GLSL_NUMBERS.wrap.w, 'the wrap the GLSL\'s');
});
