/**
 * The step pictures' page (tools/personFromPicture.html; FEAT-166, WP-PICPIPE): window.personShots, called by
 * scripts/personFromPicture.mjs over the DevTools protocol. It keeps the person being made between calls and draws
 * each step with the editor's stage (render/stage.js thumb: its studio light) from one fixed camera at one size, the
 * bench's floor under it (src/files/rules/personFromPicture.json shots), so the pictures can be joined into a movie.
 * What it draws comes from node (src/objects/pictureSteps.js): the cleaned .glb, the size, the rig, the outfit's
 * matrices, the scalp.
 *
 *   init(shots)                    the rules' shots (size, background, floor, camera)
 *   libraryPicture(picture)        the library's pirate (made by code) from the front on white, keyed pure white: a PNG
 *   picture(dataUrl)               the input picture letterboxed to the frames' size
 *   shot(kind, state)              'mesh' | 'clean' { glb (base64) }, 'sized' { size }, 'rigged' { rig }, 'clothed'
 *                                  { worn: [{ id, bone, matrix }] }, 'groomed' { hair }, 'bench' → a PNG data URL
 *   frame({ turn, clip, t })       one frame of the turntable or a clip → { url, move (m: its hands and feet from where
 *                                  they stand) }
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { modelStore } from '../src/editor/modelStore.js';
import { projectSource, PROJECT_LIBRARY } from '../src/objects/projectLibrary.js';
import { objectPath } from '../src/objects/libraryIds.js';
import { buildFittedPerson, posePerson, boneFrameMatrix } from '../src/render/fittedPerson.js';
import { resolveObjectGroom, objectHairFaces } from '../src/objects/hairGroom.js';
import { buildObjectGroom } from '../src/operator/objectGroom.js';
import { mat } from '../src/render/materials.js';

const BASE = `/${PROJECT_LIBRARY.base}`;
const log = (t) => (document.getElementById('log').textContent += `${t}\n`);
const store = modelStore();
const S = { shots: null, floor: null, placed: null, size: null, F: null, helper: null, worn: [], hair: null, rest: null };
let index = null;

/** The library's index read once; the store told where the objects' files are (as tools/objectThumbs.js). */
async function ready() {
  if (index) return index;
  const r = await fetch(`${BASE}index.json`, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`index.json: ${r.status}`);
  index = await r.json();
  store.setRemote(projectSource(index.items, { base: BASE }));
  return index;
}
/** An object's entry read from its folder into the store. */
async function entry(id) {
  await ready();
  const r = await fetch(`${BASE}${objectPath(id)}/entry.json`, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`${id} entry.json: ${r.status}`);
  const E = await r.json();
  await store.save(E);
  return E;
}
async function libraryModel(id) {
  await entry(id);
  const { loadImportedModel } = await import('../src/render/importedModels.js');
  return loadImportedModel(id);
}
const stage = async () => (await import('../src/render/stage.js')).editorStage();

function init(shots) {
  S.shots = shots;
  const geo = new THREE.CircleGeometry(shots.floor.radius, 96);
  geo.rotateX(-Math.PI / 2);
  S.floor = new THREE.Mesh(geo, mat(shots.floor.material));
  S.floor.name = 'bench floor';
  S.floor.receiveShadow = true;
  log(`ready: ${shots.width} × ${shots.height}`);
  return true;
}

/** The steady camera (the rules'), whatever is in view. */
function fixedFrame() {
  const C = S.shots.camera;
  const d = Math.hypot(...C.position.map((v, k) => v - C.target[k]));
  return { position: C.position, target: C.target, radius: S.shots.floor.radius + 0.6, fov: C.fovDeg, near: 0.05, far: d * 6 };
}

/** content on the bench's floor, drawn from the fixed camera: a PNG data URL. */
async function render(content) {
  const g = new THREE.Group();
  g.add(S.floor, content);
  g.updateMatrixWorld(true);
  const T = S.shots;
  const url = await (await stage()).thumb(g, { width: T.width, height: T.height, background: T.background, type: T.type, quality: 1, frame: fixedFrame });
  g.remove(S.floor, content);
  return url;
}

const bytesOf = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
async function loadGlb(b64) {
  const u8 = bytesOf(b64);
  const gltf = await new GLTFLoader().parseAsync(u8.buffer, '');
  const g = gltf.scene;
  g.traverse((m) => m.isMesh && (m.castShadow = m.receiveShadow = true));
  g.updateMatrixWorld(true);
  return g;
}

/** A picture (an image's URL) on a canvas: its pixels near its corner's colour made pure white (TRELLIS's threshold). */
async function keyWhite(url, tol) {
  const img = new Image();
  img.src = url;
  await img.decode();
  const c = Object.assign(document.createElement('canvas'), { width: img.naturalWidth, height: img.naturalHeight });
  const x = c.getContext('2d');
  x.drawImage(img, 0, 0);
  const d = x.getImageData(0, 0, c.width, c.height);
  const p = d.data;
  const [r0, g0, b0] = [p[0], p[1], p[2]];
  for (let i = 0; i < p.length; i += 4)
    if (Math.abs(p[i] - r0) <= tol && Math.abs(p[i + 1] - g0) <= tol && Math.abs(p[i + 2] - b0) <= tol) (p[i] = p[i + 1] = p[i + 2] = 255), (p[i + 3] = 255);
  x.putImageData(d, 0, 0);
  return c.toDataURL('image/png');
}

/** The library's figure (the pirate, made by code) from the front on white, square: the default picture. */
async function libraryPicture(P) {
  const model = await libraryModel(P.default);
  model.updateMatrixWorld(true);
  const dir = new THREE.Vector3(...P.dir).normalize();
  const frame = (box) => {
    const b = new THREE.Box3(new THREE.Vector3(...box.min), new THREE.Vector3(...box.max));
    const s = b.getBoundingSphere(new THREE.Sphere());
    const dist = (s.radius * P.margin) / Math.sin(THREE.MathUtils.degToRad(P.fovDeg / 2));
    return { position: s.center.clone().addScaledVector(dir, dist).toArray(), target: s.center.toArray(), radius: s.radius, fov: P.fovDeg, near: Math.max(0.01, dist - s.radius * 1.5), far: dist + s.radius * 4 };
  };
  const url = await (await stage()).thumb(model, { width: P.size, height: P.size, background: P.background, type: 'image/png', quality: 1, frame });
  return keyWhite(url, P.keyTolerance);
}

/** The input picture letterboxed to the frames' size, on their background. */
async function picture(dataUrl) {
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  const T = S.shots;
  const c = Object.assign(document.createElement('canvas'), { width: T.width, height: T.height });
  const x = c.getContext('2d');
  x.fillStyle = T.background;
  x.fillRect(0, 0, c.width, c.height);
  const k = Math.min(c.width / img.naturalWidth, c.height / img.naturalHeight) * 0.92;
  const w = img.naturalWidth * k, h = img.naturalHeight * k;
  x.drawImage(img, (c.width - w) / 2, (c.height - h) / 2, w, h);
  return c.toDataURL('image/png');
}

/** The fitted person's group: its root (bones, skinned mesh, what it wears, its hair), the skeleton drawn or not. */
function person(withBones = false) {
  const g = new THREE.Group();
  g.add(S.F.root);
  if (withBones) g.add(S.helper);
  return g;
}
/** Something carried by a bone, given in the bones' frame (its rest: the bone's world place is its joint). */
function onBone(bone, obj) {
  const at = new THREE.Group();
  const p = S.F.rig.bones[bone];
  at.position.set(-p[0], -p[1], -p[2]);
  at.add(obj);
  S.F.b[bone].add(at);
  return at;
}

async function shot(kind, st = {}) {
  if (kind === 'mesh' || kind === 'clean') {
    S.placed = await loadGlb(st.glb);
    const url = await render(S.placed);
    S.placed.removeFromParent();
    S.placed.updateMatrixWorld(true);
    return url;
  }
  if (kind === 'sized') {
    S.size = st.size;
    const h = new THREE.Group();
    h.matrixAutoUpdate = false;
    h.matrix.copy(boneFrameMatrix(st.size));
    h.add(S.placed);
    const url = await render(h);
    h.remove(S.placed);
    S.placed.updateMatrixWorld(true);
    return url;
  }
  if (kind === 'rigged') {
    S.F = buildFittedPerson({ id: 'picture-person', name: 'A person from a picture', rig: st.rig }, { placed: S.placed });
    if (!(await S.F.ready)) throw new Error('the fitted person did not build (see the console)');
    posePerson(S.F, 'stand', 0);
    S.helper = new THREE.SkeletonHelper(S.F.root);
    // (where its hands and feet stand: the clips' moves are measured from here)
    S.rest = Object.fromEntries(['handL', 'handR', 'footL', 'footR'].map((b) => [b, S.F.root.worldToLocal(S.F.b[b].getWorldPosition(new THREE.Vector3()))]));
    return render(person(true));
  }
  if (kind === 'clothed') {
    for (const w of st.worn ?? []) {
      const model = await libraryModel(w.id);
      const h = new THREE.Group();
      h.name = `worn:${w.id}`;
      h.matrixAutoUpdate = false;
      h.matrix.fromArray(w.matrix);
      h.add(model);
      model.traverse((m) => m.isMesh && (m.castShadow = true));
      S.worn.push(onBone(w.bone, h));
    }
    posePerson(S.F, 'stand', 0);
    return render(person());
  }
  if (kind === 'groomed') {
    const H = st.hair;
    const mesh = { pos: Float32Array.from(H.pos), idx: Uint32Array.from(H.idx), reg: new Int32Array(H.idx.length / 3), regions: H.regions };
    const G = resolveObjectGroom({}, H.pieces, mesh);
    const grp = buildObjectGroom(mesh, G, objectHairFaces({}, H.pieces, mesh));
    if (grp) S.hair = onBone('head', grp);
    posePerson(S.F, 'stand', 0);
    return render(person());
  }
  if (kind === 'bench') {
    S.F.root.rotation.y = 0;
    posePerson(S.F, 'stand', 0);
    return render(person());
  }
  throw new Error(`no shot of kind ${kind}`);
}

/** One frame: the person turned by turn (rad) in its clip at t (s). */
async function frame({ turn = 0, clip = 'stand', t = 0 }) {
  posePerson(S.F, clip, t);
  S.F.root.rotation.y = turn;
  S.F.root.updateMatrixWorld(true);
  let move = 0;
  const v = new THREE.Vector3();
  for (const [b, p] of Object.entries(S.rest ?? {})) move = Math.max(move, S.F.root.worldToLocal(S.F.b[b].getWorldPosition(v)).distanceTo(p));
  const url = await render(person());
  return { url, move };
}

window.personShots = { init, libraryPicture, picture, shot, frame, ready: true };
