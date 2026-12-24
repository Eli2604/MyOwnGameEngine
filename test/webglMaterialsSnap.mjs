// FEAT-332 (AAA A15 stage 1): what the WebGL path draws the core materials with, as data, to compare before and after
// the WebGPU path came in (test/webgpuPath.test.js; the fixture: test/fixtures/webglMaterials.json, made on the round's
// base commit): per material of the library, every PBR set, the voxel surface, the sea, the sky and the figure, its
// three.js type, its fields, its shader patches, its program's key and its uniforms' values.
//
//   node test/webglMaterialsSnap.mjs [srcRoot] > test/fixtures/webglMaterials.json
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';

const r4 = (v) => (typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : v);
function val(v) {
  if (v == null) return v ?? null;
  if (typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean') return r4(v);
  if (v.isColor) return v.getHexString();
  if (v.isTexture) return 'texture';
  if (typeof v.toArray === 'function') return v.toArray().map(r4);
  if (Array.isArray(v) || ArrayBuffer.isView(v)) return Array.from(v, val);
  return typeof v;
}
const uniformsOf = (U) => Object.fromEntries(Object.keys(U ?? {}).sort().map((k) => [k, val(U[k]?.value)]));

export async function snapshot(root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src')) {
  const imp = (p) => import(pathToFileURL(path.join(root, p)).href);
  const THREE = await import('three');
  const { mat, MATERIAL_KIND_NAMES, setMaterialQuality } = await imp('render/materials.js');
  const { material: pbrMaterial, PBR_NAMES } = await imp('render/pbr.js');
  const { patchesOf } = await imp('render/shaderPatch.js');
  setMaterialQuality({ materials: { maps: 2, detail: 1 } });
  const desc = (m) => ({
    type: m.type,
    color: m.color?.getHexString() ?? null,
    roughness: val(m.roughness),
    metalness: val(m.metalness),
    transparent: m.transparent,
    opacity: val(m.opacity),
    side: m.side,
    depthWrite: m.depthWrite,
    vertexColors: m.vertexColors,
    sheen: val(m.sheen ?? null),
    clearcoat: val(m.clearcoat ?? null),
    patches: patchesOf(m),
    key: m.customProgramCacheKey(),
    mat: uniformsOf(m.userData.matU),
    pbr: uniformsOf(m.userData.pbrUniforms),
    shader: m.isShaderMaterial ? { uniforms: Object.keys(m.uniforms).sort(), vertex: m.vertexShader.length, fragment: m.fragmentShader.length } : null,
  });
  const out = {};
  for (const k of MATERIAL_KIND_NAMES) {
    out[`mat:${k}`] = desc(mat(k));
    out[`mat:${k}:plain`] = desc(mat(k, { maps: false }));
  }
  for (const n of PBR_NAMES) {
    out[`pbr:${n}`] = desc(pbrMaterial(n));
    out[`pbr:${n}:object`] = desc(pbrMaterial(n, { space: 'object', color: '#7a4a2a', scale: 0.5 }));
  }
  const { WorldSurface } = await imp('render/worldSurface.js');
  out.terrain = desc(new WorldSurface(new THREE.Group()).material);
  const { Ocean } = await imp('render/ocean.js');
  const oc = new Ocean();
  out.sea = desc(oc.material ?? oc.makeMaterial());
  const { SkyRenderer } = await imp('render/sky.js');
  const sky = new SkyRenderer(new THREE.Scene());
  out.sky = desc(sky.dome.material);
  out.moon = desc(sky.moon.material);
  const { makeOperatorMaterial } = await imp('operator/shader.js');
  const fig = makeOperatorMaterial();
  out.figure = desc(fig);
  out.figureLite = desc(fig.userData.standIn);
  const { clothMaterial } = await imp('operator/clothFigure.js');
  out.cloth = desc(clothMaterial({ mat: 'cotton', col: '#884422', col2: '#224488', print: 'stripes' }));
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const snap = await snapshot(process.argv[2] ? path.resolve(process.argv[2]) : undefined);
  process.stdout.write(JSON.stringify(snap, null, 1).replace(/\n/g, '\r\n') + '\r\n');
}
