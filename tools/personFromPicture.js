/**
 * The step pictures' page (tools/personFromPicture.html; FEAT-166, WP-PICPIPE): window.personShots, called by
 * scripts/personFromPicture.mjs over the DevTools protocol. It keeps the person being made between calls and draws
 * each step with the editor's stage (render/stage.js thumb: its studio light) from one fixed camera at one size, the
 * bench's floor under it (src/files/rules/personFromPicture.json shots), so the pictures can be joined into a movie.
 * What it draws comes from node (src/objects/pictureSteps.js): the cleaned .glb, the size, the rig, the outfit's
 * matrices, the scalp.
 *
 *   init(shots)                    the rules' shots (size, background, floor, camera)
 *   pose(dataUrl)                  MediaPipe's Pose Landmarker on the picture (objects/photoPose.js; its runtime and
 *                                  model from their CDNs, the first time) → its pose, or null (WP-PICPERSON)
 *   pixels(dataUrl)                the picture's pixels as a PNG data URL (a JPEG decoded for node)
 *   libraryPicture(picture)        the library's pirate (made by code) from the front on white, keyed pure white: a PNG
 *   agentPicture(picture, agent)   an agent preset (--agent, WP-SCRIPTRUN1: the operator's figure in his kit, looks,
 *                                  clothes and body, standing) drawn the same way: a PNG
 *   picture(dataUrl)               the input picture letterboxed to the frames' size
 *   shot(kind, state)              'mesh' | 'clean' { glb (base64) }, 'sized' { size }, 'rigged' { rig }, 'clothed'
 *                                  { worn: [{ id, bone, matrix }] }, 'groomed' { hair }, 'bench' → a PNG data URL;
 *                                  WP-PICPERSON: 'subject' { picture, pose, kind, label, found } (the picture, its
 *                                  landmarks and what it shows), 'person' | 'dressed' { agent } (the blank person shaped,
 *                                  then dressed: the operator's figure, ai/agents.js agent), 'animal' { entry, height }
 *                                  (the species' library model at its height); 'bench' after them shows what was made;
 *                                  WP-SHELLCLOTH (--shell): 'shellDressed' { agent } after 'rigged': the rigged shell in
 *                                  the agent's clothes and kit (render/shellCloth.js dressShell), its covered paint sunk;
 *                                  WP-SHELLWORLD: 'library' { glb (base64) } the shell as kept in the library, its far
 *                                  version (the world's figure rung: fewer triangles over the same points) at his size
 *   fps(n)                         the last step drawn again n times, each timed to the GPU finishing it (a pixel read
 *                                  back), with the renderer's draw calls and triangles → { ms, calls, tris } (FEAT-477:
 *                                  the step's frame rate, scripts/fpsLog.mjs; this page has no frame loop of its own)
 *   frame({ turn, clip, t, x, cam }) one frame of the turntable or a clip → { url, move (m: its hands and feet from where
 *                                  they stand) }; FEAT-495, WP-GOWN3: x where he is along the bench (the walk across), cam
 *                                  the camera moved with him; a person's figure calm (operator/rig.js CALM_AS: at rest,
 *                                  walking with loose arms) and his cloth simulated at the near rung against his limbs
 *   segment(dataUrl, tiles)        MediaPipe's Image Segmenter on the picture, then on each tile ([x0, y0, x1, y1] px)
 *                                  (objects/photoSegment.js) → { w, h, tiles, b64 (a class a pixel) } (WP-GOWN3)
 *   compose(panels, caption, o)    a summary picture: panels [{ url, label }] side by side, a caption bar → a PNG data
 *                                  URL (WP-GOWN3: each step's before and after)
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { modelStore } from '../src/objects/modelStore.js';
import { projectSource, PROJECT_LIBRARY } from '../src/objects/projectLibrary.js';
import { objectPath } from '../src/objects/libraryIds.js';
import { buildFittedPerson, posePerson, boneFrameMatrix } from '../src/render/fittedPerson.js';
import { resolveObjectGroom, objectHairFaces } from '../src/objects/hairGroom.js';
import { buildObjectGroom } from '../src/operator/objectGroom.js';
import { mat } from '../src/render/materials.js';
import { lod, projection } from '../src/render/lod.js';

const BASE = `/${PROJECT_LIBRARY.base}`;
const log = (t) => (document.getElementById('log').textContent += `${t}\n`);
const store = modelStore();
const S = { shots: null, floor: null, placed: null, size: null, F: null, helper: null, worn: [], hair: null, rest: null, fig: null, model: null, figRest: null, SC: null, clipT: 0 };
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
  // (FEAT-495, WP-GOWN3: following the walk across the bench: the camera shifted along x by the frame's cam)
  const k = S.camShift ?? 0;
  return { position: [C.position[0] + k, C.position[1], C.position[2]], target: [C.target[0] + k, C.target[1], C.target[2]], radius: S.shots.floor.radius + 0.6, fov: C.fovDeg, near: 0.05, far: d * 6 };
}

/**
 * The level of detail by the bench's camera (FEAT-495, WP-SCRIPTRUN2): the people's ladder and the hair's and cloth's levels
 * read where the camera stands and how it sees (render/lod.js: its place, its projection), as anywhere else; before, no
 * camera was known here, so everything was drawn at its closest (the long hair's every strand: 554k triangles at 0.4 fps).
 */
function benchLod() {
  if (!S.shots) return;
  const f = fixedFrame();
  lod.begin(f.position, projection(S.shots.height, f.fov));
}

/** content on the bench's floor, drawn from the fixed camera: a PNG data URL. */
async function render(content) {
  S.last = content;
  benchLod();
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

/** content drawn from the front on white, square, framed round its bounds, keyed pure white (the picture's rules). */
async function frontPicture(model, P, own = null) {
  model.updateMatrixWorld(true);
  const dir = new THREE.Vector3(...P.dir).normalize();
  const frame = (box) => {
    // (own: the bounds to frame instead of the stage's, which take every mesh in it, hidden ones too)
    const b = own ?? new THREE.Box3(new THREE.Vector3(...box.min), new THREE.Vector3(...box.max));
    const s = b.getBoundingSphere(new THREE.Sphere());
    const dist = (s.radius * P.margin) / Math.sin(THREE.MathUtils.degToRad(P.fovDeg / 2));
    return { position: s.center.clone().addScaledVector(dir, dist).toArray(), target: s.center.toArray(), radius: s.radius, fov: P.fovDeg, near: Math.max(0.01, dist - s.radius * 1.5), far: dist + s.radius * 4 };
  };
  const url = await (await stage()).thumb(model, { width: P.size, height: P.size, background: P.background, type: 'image/png', quality: 1, frame });
  return keyWhite(url, P.keyTolerance);
}

/** The library's figure (the pirate, made by code) from the front on white, square: the default picture. */
async function libraryPicture(P) {
  return frontPicture(await libraryModel(P.default), P);
}

/** An agent preset (--agent) from the front on white, square: the operator's figure as the Rig shows him. */
async function agentPicture(P, agent) {
  const f = await agentFigure(agent);
  // (framed on what is drawn of him: the operator's figure keeps hidden meshes (other levels, kit not worn) in its group;
  // a skinned mesh by its posed points)
  f.group.updateMatrixWorld(true);
  const box = new THREE.Box3();
  f.group.traverseVisible((o) => {
    if (!o.isMesh || o.isInstancedMesh) return;
    const b = new THREE.Box3().setFromObject(o, !!o.isSkinnedMesh);
    // (an object's children counted with it: only its own geometry here, its visible children in their turn)
    if (!b.isEmpty()) box.union(b);
  });
  return frontPicture(f.group, P, box.isEmpty() ? null : box);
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

/* ---------- WP-PICPERSON: what the picture shows, the person made, the animal ---------- */

/** An image (a data URL) decoded on a canvas. */
async function canvasOf(dataUrl) {
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  const c = Object.assign(document.createElement('canvas'), { width: img.naturalWidth, height: img.naturalHeight });
  c.getContext('2d').drawImage(img, 0, 0);
  return c;
}
/** MediaPipe's Pose Landmarker on the picture: its pose ({ lm, box, aspect }) or null (no one found). */
async function pose(dataUrl) {
  const c = await canvasOf(dataUrl);
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height);
  const { detectPhotoPose } = await import('../src/objects/photoPose.js');
  return detectPhotoPose({ data: d.data, w: c.width, h: c.height });
}
/**
 * The picture's pixels by what they are (FEAT-495, WP-GOWN3: objects/photoSegment.js, MediaPipe's Image Segmenter, its
 * selfie multiclass model): the whole picture, then the tiles given ([x0, y0, x1, y1] px) → { w, h, b64 (a class a pixel) }.
 */
async function segment(dataUrl, tiles = []) {
  const c = await canvasOf(dataUrl);
  const { segmentCanvas } = await import('../src/objects/photoSegment.js');
  const s = await segmentCanvas(c, { tiles });
  let bin = '';
  for (let i = 0; i < s.cls.length; i += 0x8000) bin += String.fromCharCode.apply(null, s.cls.subarray(i, i + 0x8000));
  return { w: s.w, h: s.h, tiles: s.tiles, b64: btoa(bin) };
}
/** The picture's pixels as a PNG (a JPEG decoded here for node's reader). */
async function pixels(dataUrl) {
  return (await canvasOf(dataUrl)).toDataURL('image/png');
}
/** The picture letterboxed, its landmarks and its bones drawn, what it shows written under it. */
async function subjectShot(st) {
  const url = await picture(st.picture);
  const c = await canvasOf(url);
  const x = c.getContext('2d');
  const src = await canvasOf(st.picture);
  const T = S.shots;
  const k = Math.min(T.width / src.width, T.height / src.height) * 0.92;
  const w = src.width * k, h = src.height * k, ox = (T.width - w) / 2, oy = (T.height - h) / 2;
  const at = (i) => [ox + st.pose.lm[i][0] * w, oy + st.pose.lm[i][1] * h];
  // (FEAT-495, WP-SCRIPTRUN2, the user: "why is it generating lines?": the landmarks and their bones only in the debug picture
  // (st.landmarks), not in the step's picture of the movie)
  if (st.landmarks && st.pose?.lm?.length === 33) {
    const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28], [27, 31], [28, 32], [7, 8], [9, 10]];
    x.strokeStyle = '#4fd1ff';
    x.lineWidth = 2;
    for (const [a, b] of BONES) {
      const p = at(a), q = at(b);
      x.beginPath();
      x.moveTo(...p);
      x.lineTo(...q);
      x.stroke();
    }
    x.fillStyle = '#ffd34f';
    for (let i = 0; i < 33; i++) {
      const p = at(i);
      x.beginPath();
      x.arc(p[0], p[1], 3, 0, 2 * Math.PI);
      x.fill();
    }
  }
  x.fillStyle = 'rgba(0,0,0,0.55)';
  x.fillRect(0, T.height - 64, T.width, 64);
  x.fillStyle = '#fff';
  x.font = '600 24px system-ui';
  x.fillText(st.label ?? st.kind, 20, T.height - 36);
  x.font = '15px system-ui';
  x.fillText(String(st.found ?? '').slice(0, 150), 20, T.height - 12);
  return c.toDataURL('image/png');
}
/**
 * The operator's figure of an agent (the blank person shaped, or dressed): his kit, his looks and clothes, his body.
 * As the design pictures make theirs (editor/designedThumb.js figureScene, WP-DESIGNTHUMBS3): his bare body awaited before he
 * is built, the soldier's kit stripped, his garments at the near rung on his bare body with the painted clothes off, stepped
 * until they are drawn. Before, 30 frames were stepped whatever was in, so on a fresh page he was pictured in the soldier's
 * painted camouflage, not the blank person in his clothes. Not dressed in time: no picture (an error), not the camouflage.
 */
async function agentFigure(agent) {
  const t0 = performance.now();
  const [{ loadOperatorAssets, OperatorFigure, loadAnatAssets }, { dressFigure }, { ownBody }, { normalizeAgent }, { stripKit }, { hairPending }, { drapesPending, dressedNow, prefetchAnat, paintedOn }, { DESIGNED, dressForPicture, pictureCloth }] = await Promise.all([
    import('../src/operator/rig.js'),
    import('../src/render/people.js'),
    import('../src/sim/body.js'),
    import('../src/ai/agents.js'),
    import('../src/render/bareFigure.js'),
    import('../src/operator/hairGroom.js'),
    import('../src/operator/clothFigure.js'),
    import('../src/editor/designedThumb.js'),
  ]);
  const D = DESIGNED;
  const A = await loadOperatorAssets({ lod: 'game', sync: true });
  const left = () => Math.max(0, D.settle.maxSec * 1000 - (performance.now() - t0));
  await Promise.race([prefetchAnat(loadAnatAssets, A.lod ?? 'game').catch(() => null), new Promise((ok) => setTimeout(ok, left()))]);
  const a = normalizeAgent(agent);
  S.fig?.dispose?.();
  const f = new OperatorFigure(A, { zones: false, loadout: 'unarmed' });
  // (FEAT-495, WP-GOWN3: a person from a picture is a civilian: his calm rest and walk, not the soldier's guard: rig.js calmNow)
  f.calm = true;
  f.autoDetail = false;
  stripKit(f, A);
  if (a.kit) f.setLoadout(a.kit);
  dressFigure(f, a);
  if (ownBody(a.body)) f.setBody(a.body);
  dressForPicture(f, D, paintedOn);
  // (WP-SCRIPTRUN2: her rest at once, no blend from the bind's rifle hold: a figure made when the assets are warm settles in a
  // few frames, and its picture caught the hands half way, turned at the wrist and their fingers half curled)
  f.play('idle', { force: true, fade: 0 });
  // (ok: his garments drawn on his bare body; or none yet (the shaped blank person, step 6) and nothing painted on him)
  const shown = (P) => P.ok || (P.garments === 0 && !P.painted);
  // (stepped until his hair and clothes are in, drawn on his bare body, nothing painted; then a few frames more)
  let settled = null;
  for (let k = 0; ; k++) {
    benchLod();
    f.update(D.settle.dt);
    if (f.cloth?.cloth && (f.cloth.tier !== (D.cloth?.tier ?? 0) || (f.cloth.items.length && !f.cloth.bare && !f.cloth.dressing))) dressForPicture(f, D, paintedOn);
    await new Promise((r) => setTimeout(r, 20));
    const inNow = k >= D.settle.minFrames && !hairPending() && !drapesPending() && !f.hair?.waiting && !f.cloth?.dressing && dressedNow(f) && shown(pictureCloth(f));
    if (inNow) settled ??= k;
    if ((settled != null && k - settled >= D.settle.afterFrames) || performance.now() - t0 > D.settle.maxSec * 1000) break;
  }
  // (FEAT-495, WP-SCRIPTRUN5: held at once (dt 0) before the picture: his rest's own touch (the palms to the thighs,
  // operator/handReach.js restTouch) eases in over its kind's in s, a third of the way after the settling frames, and the
  // hands' calm pose with it; the step pictures showed the hands off the thighs, the fingers spread)
  benchLod();
  f.update(0);
  const dressed = dressForPicture(f, D, paintedOn);
  if (!shown(dressed)) {
    f.dispose?.();
    throw new Error(`the person not dressed in ${D.settle.maxSec} s: cloth ${JSON.stringify(dressed)}`);
  }
  f.group.updateMatrixWorld(true);
  S.fig = f;
  S.figRest = Object.fromEntries(['handL', 'handR', 'footL', 'footR'].map((b) => [b, f.group.worldToLocal(f.bones[b].getWorldPosition(new THREE.Vector3()))]));
  return f;
}
/** The species' library model on the bench, standing at its height. */
async function animalModel(entryId, height) {
  const model = await libraryModel(entryId);
  const box = new THREE.Box3().setFromObject(model);
  const h = box.max.y - box.min.y;
  const g = new THREE.Group();
  g.add(model);
  if (h > 1e-6) model.scale.multiplyScalar(height / h);
  model.updateMatrixWorld(true);
  const b2 = new THREE.Box3().setFromObject(model);
  model.position.set(-(b2.min.x + b2.max.x) / 2, -b2.min.y, -(b2.min.z + b2.max.z) / 2);
  g.updateMatrixWorld(true);
  model.traverse((m) => m.isMesh && (m.castShadow = m.receiveShadow = true));
  S.model = g;
  return g;
}
/** What was made, on the bench: the person's figure, the animal, else the sized mesh. */
function made() {
  if (S.fig) return S.fig.group;
  if (S.model) return S.model;
  if (S.placed && S.size) {
    const h = new THREE.Group();
    h.matrixAutoUpdate = false;
    h.matrix.copy(boneFrameMatrix(S.size));
    h.add(S.placed);
    const g = new THREE.Group();
    g.add(h);
    S.model = g;
    return g;
  }
  return null;
}

async function shot(kind, st = {}) {
  if (kind === 'subject') return subjectShot(st);
  if (kind === 'person' || kind === 'dressed') return render((await agentFigure(st.agent)).group);
  if (kind === 'animal') return render(await animalModel(st.entry, st.height));
  if (kind === 'bench' && !S.F) {
    const m = made();
    if (!m) throw new Error('nothing made to show');
    m.rotation.y = 0;
    m.position.x = 0;
    S.camShift = 0;
    return render(m);
  }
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
  // (WP-SCRIPTRUN2: the rigged shell with its skeleton's lines: a debug picture beside the step's)
  if (kind === 'bones' && S.F) return render(person(true));
  if (kind === 'rigged') {
    S.F = buildFittedPerson({ id: 'picture-person', name: 'A person from a picture', rig: st.rig }, { placed: S.placed });
    if (!(await S.F.ready)) throw new Error('the fitted person did not build (see the console)');
    posePerson(S.F, 'stand', 0);
    S.helper = new THREE.SkeletonHelper(S.F.root);
    // (where its hands and feet stand: the clips' moves are measured from here)
    S.rest = Object.fromEntries(['handL', 'handR', 'footL', 'footR'].map((b) => [b, S.F.root.worldToLocal(S.F.b[b].getWorldPosition(new THREE.Vector3()))]));
    // (WP-SCRIPTRUN2: the skeleton's lines only in the debug picture (shot 'bones'), not in the step's)
    return render(person());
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
  if (kind === 'shellDressed') {
    // (WP-SHELLCLOTH: the shell itself dressed as any person, his clothes fitted to it, his kit's hat and belt on it)
    const { dressShell } = await import('../src/render/shellCloth.js');
    S.SC?.dispose();
    S.SC = await dressShell(S.F, st.agent);
    posePerson(S.F, 'stand', 0);
    S.SC.update(0);
    return render(person());
  }
  if (kind === 'library') {
    // (WP-SHELLWORLD: the shell kept as a library entry: its far version, the world's figure rung, sized as the person)
    const far = await loadGlb(st.glb);
    const h = new THREE.Group();
    h.matrixAutoUpdate = false;
    h.matrix.copy(boneFrameMatrix(S.size));
    h.add(far);
    return render(h);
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

/**
 * The animation begun (FEAT-495, WP-GOWN3): his cloth at the near rung (the rules' animate.cloth.tier, its distance held at 0:
 * simulated against his limbs' capsules, so a leg pushes the skirt and never goes through it), his rest played and stepped
 * for animate.preroll s, the cloth settled before the first frame.
 */
/**
 * His figure stepped dt with his skeleton's matrices brought to where he is now: his live cloth takes his skin's place from
 * them (operator/clothFigure.js stepLive), and the page draws only once a frame, so without this the cloth was simulated
 * against where he stood at the last picture (WP-GOWN3: the gown torn off him by the walk's first step).
 */
function stepFigure(f, dt) {
  benchLod();
  f.group.parent?.updateMatrixWorld(true);
  f.group.updateMatrixWorld(true);
  f.skel?.update?.();
  f.update(dt);
}
function animStart(f) {
  S.animOn = true;
  const A = S.shots.animate ?? {};
  if (f.cloth?.cloth) {
    f.cloth.tier = A.cloth?.tier ?? 3;
    f.cloth.force = 0;
    f.cloth.mode = null;
  }
  // (the bench's floor under her: a gown to the floor pools on it, not through it)
  f.clothFloor = f.group.getWorldPosition(new THREE.Vector3()).y;
  f.play('idle', { force: true, restart: true });
  const dt = 1 / (A.fps ?? 24);
  for (let k = 0; k < Math.round((A.preroll ?? 1) / dt); k++) stepFigure(f, dt);
  f.picT = 0;
}
/**
 * A summary picture (FEAT-495, WP-GOWN3): the panels side by side (each { url, label }: fitted in panel px, its label over
 * it), a caption bar under them → a PNG data URL.
 */
async function compose(panels, caption, o = {}) {
  const [pw, ph] = o.panel ?? [640, 360], capH = o.caption ?? 56;
  const c = Object.assign(document.createElement('canvas'), { width: pw * panels.length, height: ph + capH });
  const x = c.getContext('2d');
  x.fillStyle = '#1d2026';
  x.fillRect(0, 0, c.width, c.height);
  for (let i = 0; i < panels.length; i++) {
    const img = await canvasOf(panels[i].url);
    const k = Math.min(pw / img.width, ph / img.height), w = img.width * k, h = img.height * k;
    x.drawImage(img, i * pw + (pw - w) / 2, (ph - h) / 2, w, h);
    x.fillStyle = 'rgba(0,0,0,0.6)';
    x.fillRect(i * pw, 0, pw, 30);
    x.fillStyle = '#fff';
    x.font = '600 17px system-ui';
    x.fillText(String(panels[i].label ?? '').slice(0, 70), i * pw + 10, 21);
    if (i) (x.fillStyle = '#5b6170'), x.fillRect(i * pw - 1, 0, 2, ph);
  }
  x.fillStyle = '#fff';
  x.font = '600 18px system-ui';
  x.fillText(String(caption ?? '').slice(0, 150), 14, ph + 34);
  return c.toDataURL('image/png');
}
/** One frame: the person turned by turn (rad) in its clip at t (s), at x along the bench, the camera shifted by cam (m). */
async function frame({ turn = 0, clip = 'stand', t = 0, x = 0, cam = 0 }) {
  S.camShift = cam;
  // (WP-PICPERSON: the person's figure in his clip, or the animal or the object turned)
  if (!S.F) {
    const m = made();
    if (!m) throw new Error('nothing made to turn');
    let move = 0;
    if (S.fig) {
      const f = S.fig;
      // (placed and turned before he is stepped: his live cloth is simulated in the world, so a jump between steps (the turntable's
      // last view to the walk's start, 1.5 m along the bench) would tear it off him; WP-GOWN3)
      f.group.rotation.y = 0;
      m.rotation.y = turn;
      m.position.x = x;
      m.updateMatrixWorld(true);
      if (clip !== 'stand' && !S.animOn) animStart(f);
      if (f.shown !== (clip === 'stand' ? 'idle' : clip) || t === 0) f.play(clip === 'stand' ? 'idle' : clip, { force: true, restart: true });
      // (FEAT-495, WP-SCRIPTRUN4: at its start too, held: his hands' poses, his close-up detail, settled at once (dt 0,
      // figureDetail.js detailStep); not stepped, a restarted rest showed the fingers as sculpted round the rifle's grip,
      // the index out and the rest curled: the clawed hands of the step pictures and the turntable)
      stepFigure(f, t > 0 ? t - (f.picT ?? 0) : 0);
      f.picT = t;
      const v = new THREE.Vector3();
      f.group.rotation.y = 0;
      f.group.updateMatrixWorld(true);
      for (const [b, p] of Object.entries(S.figRest ?? {})) move = Math.max(move, f.group.worldToLocal(f.bones[b].getWorldPosition(v)).distanceTo(p));
    }
    m.rotation.y = turn;
    m.position.x = x;
    m.updateMatrixWorld(true);
    return { url: await render(m), move };
  }
  posePerson(S.F, clip, t);
  // (his cloth stepped with the clip: baked at the bench's distance, live close up; WP-SHELLCLOTH)
  if (S.SC) S.SC.update(t > S.clipT ? Math.min(0.1, t - S.clipT) : 0);
  S.clipT = t;
  S.F.root.rotation.y = turn;
  S.F.root.position.x = x;
  S.F.root.updateMatrixWorld(true);
  let move = 0;
  const v = new THREE.Vector3();
  for (const [b, p] of Object.entries(S.rest ?? {})) move = Math.max(move, S.F.root.worldToLocal(S.F.b[b].getWorldPosition(v)).distanceTo(p));
  const url = await render(person());
  return { url, move };
}

/** The last step drawn again n times from the fixed camera, each timed to the GPU finishing it (FEAT-477). */
async function fps(n = 60) {
  if (!S.last) return null;
  const st = await stage();
  if (!st.tv || !st.tScene) return null;
  const g = new THREE.Group();
  g.add(S.floor, S.last);
  g.updateMatrixWorld(true);
  const f = fixedFrame();
  const cam = new THREE.PerspectiveCamera(f.fov, S.shots.width / S.shots.height, f.near, f.far);
  cam.position.fromArray(f.position);
  cam.lookAt(new THREE.Vector3().fromArray(f.target));
  st.tScene.add(g);
  const gl = st.renderer.getContext?.();
  const px = new Uint8Array(4);
  const ms = [], calls = [], tris = [];
  try {
    for (let i = 0; i < n; i++) {
      await new Promise((r) => requestAnimationFrame(r));
      const t0 = performance.now();
      st.draw(st.tv, st.tScene, cam);
      if (gl?.readPixels) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      ms.push(performance.now() - t0);
      const I = st.renderer.info?.render;
      if (I) calls.push(I.calls), tris.push(I.triangles);
    }
  } finally {
    st.tScene.remove(g);
    g.remove(S.floor, S.last);
  }
  return { ms, calls, tris };
}

window.personShots = { init, libraryPicture, agentPicture, picture, pose, segment, pixels, shot, frame, compose, fps, ready: true };
