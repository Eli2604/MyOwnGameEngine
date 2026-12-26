/**
 * A look-bench shot's scene for RayEngine's reference mode (FEAT-331; docs/engine/rendering/rayengine-reference.md): the
 * scene as it is drawn, copied into a plain one three's GLTFExporter writes as glTF, its materials mapped to plain PBR
 * (base colour, roughness, metalness, emissive, the colour and normal maps where they exist, vertex colours), the
 * skinned figures baked in their pose of the moment, an InstancedMesh expanded into nodes sharing one mesh, the shot's
 * camera and the sun (KHR_lights_punctual) as nodes, the sky's numbers in the scene's extras. What is not exported
 * (particles, media, water, the sky dome, the far objects, instances past the cap, materials that map to no plain PBR)
 * is listed, not approximated. The numbers: src/files/rules/rayRef.json `export`.
 *
 *   pbrOf(material)                                  -> { color, roughness, metalness, emissive, map, normalMap, … }
 *   skipOf(object)                                   -> 'particles' | 'media' | 'water' | 'sky' | null
 *   referenceScene(scene, { camera, target, size, sun, sky, info })
 *                                                    -> { scene, camera, sun, sky, missing, counts }
 *   exportGltf(ref.scene, GLTFExporter)              -> the glTF (JSON, the buffers embedded)
 *   exportFromPage()                                 -> in a bench page (window.lookBench ready): window.__rayRef
 *
 * three.js only (no DOM but in exportFromPage): node's tests build and export a small scene.
 */
import * as THREE from 'three';
import { RAYREF, cameraOf } from './rayRef.js';

const E = RAYREF.export;
const rgb = (c) => [c.r, c.g, c.b].map((v) => Math.round(v * 1e4) / 1e4);
const r4 = (v) => Math.round(v * 1e4) / 1e4;

/** A name's words, lower case (camelCase, kebab, snake and spaces split): 'seaFoam-01' → ['sea', 'foam', '01']. */
export const nameWords = (s) => String(s ?? '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
const named = (words, list) => words.some((w) => list.some((p) => w === p || w === `${p}s` || w === `${p}es`));

/** Why an object is left out (the rules' skip lists, by its type and its own and its material's names), or null. */
export function skipOf(o, rules = RAYREF) {
  const S = rules.export.skip;
  if (S.particles.includes(o.type) || o.isPoints || o.isSprite || o.isLine) return 'particles';
  const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
  const words = [o.name, ...mats.map((m) => m.name)].flatMap(nameWords);
  for (const k of ['media', 'water', 'sky']) if (named(words, S[k])) return k;
  if (mats.some((m) => m.isShadowMaterial)) return 'media';
  return null;
}

/** Whether a texture can be written by GLTFExporter (an image, a canvas, a bitmap or a DataTexture's 8-bit data). */
function exportable(tex) {
  if (!tex || tex.isCompressedTexture || tex.isCubeTexture || tex.isRenderTargetTexture || tex.isDepthTexture) return false;
  const im = tex.image;
  if (!im) return false;
  if (tex.isDataTexture) return im.data instanceof Uint8Array || im.data instanceof Uint8ClampedArray;
  const G = globalThis;
  return (G.HTMLImageElement && im instanceof G.HTMLImageElement) || (G.HTMLCanvasElement && im instanceof G.HTMLCanvasElement)
    || (G.ImageBitmap && im instanceof G.ImageBitmap) || (G.OffscreenCanvas && im instanceof G.OffscreenCanvas);
}

/** A colour uniform of a shader material (uColor, color, baseColor, diffuse, …) or null. */
function uniformColor(m) {
  const U = m.uniforms ?? {};
  for (const k of ['uColor', 'uBaseColor', 'baseColor', 'color', 'diffuse', 'uAlbedo', 'albedo', 'uTint', 'tint']) {
    const v = U[k]?.value;
    if (v?.isColor) return v;
    if (v?.isVector3) return new THREE.Color(v.x, v.y, v.z);
  }
  return null;
}

/**
 * A material as plain PBR: { color [r, g, b] linear, roughness, metalness, emissive [r, g, b] (times its intensity),
 * map, normalMap, normalScale, vertexColors, opacity, glass, unlit, approx (why it is a guess, or null), name }.
 */
export function pbrOf(m, rules = RAYREF) {
  const X = rules.export;
  const base = { color: [...X.defaultColor], roughness: X.defaultRoughness, metalness: 0, emissive: [0, 0, 0], map: null, normalMap: null, normalScale: 1, vertexColors: !!m?.vertexColors, opacity: m?.opacity ?? 1, glass: false, unlit: false, approx: null, name: m?.name || m?.type || 'material', side: m?.side ?? THREE.FrontSide };
  if (!m) return { ...base, approx: 'no material' };
  const tex = (t) => (exportable(t) ? t : null);
  if (m.color?.isColor) base.color = rgb(m.color);
  if (m.emissive?.isColor) base.emissive = rgb(m.emissive.clone().multiplyScalar(m.emissiveIntensity ?? 1));
  base.map = tex(m.map);
  base.normalMap = tex(m.normalMap);
  if (m.normalScale?.isVector2) base.normalScale = r4(m.normalScale.x);
  if (m.isMeshStandardMaterial) {
    base.roughness = r4(m.roughness);
    base.metalness = r4(m.metalness);
    base.glass = (m.transmission ?? 0) > 0 || (m.transparent && base.opacity < X.glassOpacity);
  } else if (m.isMeshPhongMaterial) {
    const k = X.phongRoughness.k;
    base.roughness = r4(Math.sqrt(k / ((m.shininess ?? 30) + k)));
    base.glass = m.transparent && base.opacity < X.glassOpacity;
  } else if (m.isMeshLambertMaterial || m.isMeshToonMaterial) {
    base.roughness = 1;
    base.glass = m.transparent && base.opacity < X.glassOpacity;
  } else if (m.isMeshBasicMaterial) {
    // (unlit: drawn as its colour whatever the light; as emissive, so the reference shows it as bright as we do)
    base.unlit = true;
    base.emissive = [...base.color];
    base.approx = 'unlit (MeshBasicMaterial): its colour as emissive';
  } else if (m.isShaderMaterial || m.isRawShaderMaterial) {
    const c = uniformColor(m);
    if (c) base.color = rgb(c);
    base.approx = `${m.type}${m.name ? ` ${m.name}` : ''}: ${c ? 'its colour uniform' : 'the default colour'}, the default roughness`;
  } else if (m.isNodeMaterial) {
    base.approx = `${m.type}: its colour, the default roughness`;
  } else {
    base.approx = `${m.type}: the default colour and roughness`;
  }
  return base;
}

/** A plain MeshStandardMaterial of a pbrOf (what the exporter writes as glTF's metallic-roughness). */
function standardOf(p) {
  const m = new THREE.MeshStandardMaterial({
    name: p.name,
    color: new THREE.Color(...p.color),
    roughness: p.roughness,
    metalness: p.metalness,
    emissive: new THREE.Color(...p.emissive),
    vertexColors: p.vertexColors,
    side: p.side,
  });
  if (p.map) m.map = p.map;
  if (p.normalMap) (m.normalMap = p.normalMap), m.normalScale.set(p.normalScale, p.normalScale);
  if (p.glass || p.opacity < 1) (m.transparent = true), (m.opacity = p.opacity);
  m.userData = { rayRef: { glass: p.glass, unlit: p.unlit, ...(p.approx ? { approx: p.approx } : {}) } };
  return m;
}

/** An attribute as plain floats (interleaved, normalised and quantised ones read through getX/getY/…). */
function floats(a, size = a.itemSize) {
  const out = new Float32Array(a.count * size);
  const get = ['getX', 'getY', 'getZ', 'getW'];
  for (let i = 0; i < a.count; i++) for (let k = 0; k < size; k++) out[i * size + k] = a[get[k]](i);
  return new THREE.BufferAttribute(out, size);
}

/** The geometry as the reference needs it: position, normal, uv, colour (when the material uses it), the index, the groups. */
function plainGeometry(g, { colors = false, positions = null } = {}) {
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', positions ?? floats(g.attributes.position, 3));
  if (g.attributes.normal && !positions) out.setAttribute('normal', floats(g.attributes.normal, 3));
  if (g.attributes.uv) out.setAttribute('uv', floats(g.attributes.uv, 2));
  if (colors && g.attributes.color) out.setAttribute('color', floats(g.attributes.color, Math.min(4, g.attributes.color.itemSize)));
  if (g.index) out.setIndex(Array.from(g.index.array));
  for (const gr of g.groups) out.addGroup(gr.start, gr.count, gr.materialIndex);
  if (positions || !g.attributes.normal) out.computeVertexNormals();
  return out;
}

/** A skinned or morphed mesh's positions in its pose of the moment (the mesh's own frame). */
function posedPositions(mesh) {
  const P = mesh.geometry.attributes.position;
  const out = new Float32Array(P.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) {
    mesh.getVertexPosition(i, v);
    out[i * 3] = v.x;
    out[i * 3 + 1] = v.y;
    out[i * 3 + 2] = v.z;
  }
  return new THREE.BufferAttribute(out, 3);
}

const triangles = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;

/** The brightest directional light of a scene: { position, target, color, intensity } (world), or null. */
export function sunOf(scene) {
  let best = null;
  scene.traverseVisible((o) => {
    if (o.isDirectionalLight && o.intensity > 0 && (!best || o.intensity > best.intensity)) best = o;
  });
  if (!best) return null;
  best.updateMatrixWorld(true);
  best.target.updateMatrixWorld(true);
  const p = new THREE.Vector3().setFromMatrixPosition(best.matrixWorld);
  const t = new THREE.Vector3().setFromMatrixPosition(best.target.matrixWorld);
  return { position: p.toArray().map(r4), target: t.toArray().map(r4), direction: t.clone().sub(p).normalize().toArray().map(r4), color: rgb(best.color), intensity: r4(best.intensity) };
}

/** What a scene says of its sky beyond the sun: the hemisphere and ambient lights, the fog, the background colour. */
export function skyOf(scene) {
  const sky = { hemisphere: [], ambient: [], fog: null, background: null, environment: !!scene.environment };
  scene.traverseVisible((o) => {
    if (o.isHemisphereLight) sky.hemisphere.push({ sky: rgb(o.color), ground: rgb(o.groundColor), intensity: r4(o.intensity) });
    else if (o.isAmbientLight) sky.ambient.push({ color: rgb(o.color), intensity: r4(o.intensity) });
  });
  const F = scene.fog;
  if (F) sky.fog = F.isFogExp2 ? { color: rgb(F.color), density: F.density } : { color: rgb(F.color), near: F.near, far: F.far };
  if (scene.background?.isColor) sky.background = rgb(scene.background);
  return sky;
}

/**
 * The reference's scene of a drawn scene: { scene (plain, for GLTFExporter), camera (rayRef.js cameraOf), sun, sky,
 * missing: [{ what, why, count, names }], counts: { meshes, nodes, triangles, materials } }.
 * opts: camera (the shot's three camera), target ([x, y, z] it looks at; else 10 m along its view), size [w, h] (its
 * aspect), sun (else the scene's brightest directional light), sky (more numbers: the sky dome's, the time, the
 * weather; merged over skyOf), info (written in the extras as it is: the shot, the tier).
 */
export function referenceScene(src, { camera, target = null, size = null, sun = null, sky = null, info = {} } = {}, rules = RAYREF) {
  const X = rules.export;
  src.updateMatrixWorld(true);
  camera.updateMatrixWorld(true);
  const camPos = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld);
  const out = new THREE.Scene();
  out.name = info.shot ? `look bench ${info.shot}` : 'reference';
  const missing = new Map();
  const miss = (what, why, name) => {
    const k = `${what}|${why}`;
    const m = missing.get(k) ?? { what, why, count: 0, names: [] };
    m.count++;
    if (name && m.names.length < 8 && !m.names.includes(name)) m.names.push(name);
    missing.set(k, m);
  };
  const mats = new Map(); // source material -> standard
  const geos = new Map(); // source geometry (+colours) -> plain
  const matOf = (m) => {
    if (!mats.has(m)) {
      const p = pbrOf(m, rules);
      if (p.approx) miss('material', p.approx, m?.name || m?.type);
      mats.set(m, standardOf(p));
    }
    return mats.get(m);
  };
  const counts = { meshes: 0, nodes: 0, triangles: 0, materials: 0 };
  const sphere = new THREE.Sphere();
  const tmp = new THREE.Matrix4();
  const addNode = (mesh, geometry, material, matrix) => {
    const n = new THREE.Mesh(geometry, material);
    n.name = mesh.name;
    matrix.decompose(n.position, n.quaternion, n.scale);
    out.add(n);
    counts.nodes++;
    counts.triangles += triangles(geometry);
  };
  src.traverseVisible((o) => {
    if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite)) return;
    const why = skipOf(o, rules);
    if (why) return miss(why, why === 'particles' ? o.type : `named ${why}`, o.name || o.type);
    if (!o.geometry?.attributes?.position) return;
    // (far off: left out; its bounds in the world)
    if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
    sphere.copy(o.geometry.boundingSphere).applyMatrix4(o.matrixWorld);
    if (!o.isInstancedMesh && sphere.center.distanceTo(camPos) - sphere.radius > X.maxDistance) return miss('far', `past ${X.maxDistance} m`, o.name);
    const list = Array.isArray(o.material) ? o.material : [o.material];
    const material = Array.isArray(o.material) ? list.map(matOf) : matOf(o.material);
    const colors = list.some((m) => m?.vertexColors);
    counts.meshes++;
    if (o.isSkinnedMesh || o.morphTargetInfluences?.some((v) => v)) {
      // (a figure in its pose of the moment: baked, its own geometry; its bones' matrices as of now)
      o.skeleton?.update();
      addNode(o, plainGeometry(o.geometry, { colors, positions: posedPositions(o) }), material, o.matrixWorld);
      return;
    }
    const key = o.geometry.uuid + (colors ? ':c' : '');
    if (!geos.has(key)) geos.set(key, plainGeometry(o.geometry, { colors }));
    const g = geos.get(key);
    if (o.isInstancedMesh) {
      const n = Math.min(o.count, X.maxInstances);
      for (let i = 0; i < n; i++) {
        o.getMatrixAt(i, tmp);
        tmp.premultiply(o.matrixWorld);
        sphere.copy(o.geometry.boundingSphere).applyMatrix4(tmp);
        if (sphere.center.distanceTo(camPos) - sphere.radius > X.maxDistance) {
          miss('far', `past ${X.maxDistance} m`, o.name);
          continue;
        }
        addNode(o, g, material, tmp.clone());
      }
      if (o.count > n) for (let i = n; i < o.count; i++) miss('instances', `past ${X.maxInstances} of one InstancedMesh`, o.name);
      return;
    }
    addNode(o, g, material, o.matrixWorld);
  });
  counts.materials = mats.size;

  // the shot's camera: its own fov and the picture's aspect, looking at the target
  const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(new THREE.Quaternion().setFromRotationMatrix(camera.matrixWorld));
  const tgt = target ? new THREE.Vector3(...target) : camPos.clone().addScaledVector(fwd, 10);
  const aspect = size ? size[0] / size[1] : camera.aspect;
  const cam = cameraOf({ position: camPos.toArray(), target: tgt.toArray(), fov: camera.fov, aspect, near: camera.near, far: camera.far });
  const C = new THREE.PerspectiveCamera(cam.fov, aspect, camera.near, camera.far);
  C.name = 'shot camera';
  C.position.copy(camPos);
  C.lookAt(tgt);
  out.add(C);

  // the sun: a directional light along its direction (glTF's lights shine along their node's -Z)
  const S = sun ?? sunOf(src);
  if (S) {
    const L = new THREE.DirectionalLight(new THREE.Color(...S.color), S.intensity);
    L.name = 'sun';
    L.position.set(...S.position);
    L.lookAt(new THREE.Vector3(...S.target));
    L.add(L.target);
    L.target.position.set(0, 0, -1);
    out.add(L);
  } else miss('sun', 'no directional light in the scene', null);
  const SKY = { ...skyOf(src), ...(sky ?? {}) };
  const list = [...missing.values()];
  out.userData = { rayRef: { ...info, camera: cam, sun: S, sky: SKY, missing: list, counts, units: 'm', upAxis: 'Y' } };
  return { scene: out, camera: cam, sun: S, sky: SKY, missing: list, counts };
}

/** The glTF (JSON; the buffers and images embedded) of a reference scene, by three's GLTFExporter (passed in). */
export async function exportGltf(scene, GLTFExporter, rules = RAYREF) {
  return new GLTFExporter().parseAsync(scene, { binary: false, trs: true, onlyVisible: true, embedImages: true, maxTextureSize: rules.export.maxTextureSize });
}

/**
 * In a bench page, once window.lookBench is ready (scripts/rayRefExport.mjs calls it): the shot's scene (the view's, or
 * the Rig's stage for a close-up) as glTF in window.__rayRef = { gltf (its JSON text), meta }; returns
 * { length (characters), meta } (the script reads the text in slices).
 */
export async function exportFromPage() {
  const B = globalThis.window?.lookBench;
  if (!B?.ready) throw new Error(`the bench page is not ready (${B?.error ?? 'no window.lookBench'})`);
  const fs = globalThis.window.__fs;
  let scene, camera, target, sky = {};
  if (fs?.editor?.mode === 'rig' && fs.editor.stages?.rig) {
    const st = fs.editor.stages.rig;
    ({ scene, camera } = st);
    target = st.controls?.target?.toArray?.() ?? null;
  } else {
    const v = fs.view;
    ({ scene, camera } = v);
    target = v.controls?.target?.toArray?.() ?? null;
    const U = v.skyR?.uniforms;
    if (U) for (const k of ['uSunDir', 'uSunCol', 'uZenith', 'uHorizon', 'uGlow']) {
      const x = U[k]?.value;
      if (x?.isColor) sky[k.slice(1, 2).toLowerCase() + k.slice(2)] = rgb(x);
      else if (x?.isVector3) sky[k.slice(1, 2).toLowerCase() + k.slice(2)] = x.toArray().map(r4);
    }
    sky.exposure = v.renderer?.toneMappingExposure ?? 1;
    sky.toneMapping = v.renderer?.toneMapping ?? null;
  }
  const size = [B.rect?.width ?? 1280, B.rect?.height ?? 720].map(Math.round);
  const ref = referenceScene(scene, { camera, target, size, sky, info: { shot: B.shot, tier: B.tier } });
  const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js');
  const gltf = await exportGltf(ref.scene, GLTFExporter);
  const meta = { shot: B.shot, tier: B.tier, size, camera: ref.camera, sun: ref.sun, sky: ref.sky, missing: ref.missing, counts: ref.counts };
  const text = JSON.stringify(gltf);
  globalThis.window.__rayRef = { gltf: text, meta };
  return { length: text.length, meta };
}
