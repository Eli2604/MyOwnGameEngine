import * as THREE from 'three';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { loadSailorAssets, loadOperatorAssets, OperatorFigure } from './src/operator/rig.js';
import { stripKit } from './src/render/bareFigure.js';
import { dressFor, outfitEntry } from './src/people/kit/outfits.js';
import { faceView } from './src/operator/faceAnim.js';
import { clayUniform } from './src/operator/shader.js';
import { editorStage, prepareEditorStage } from './src/render/stage.js';
import { mountGpuSwitch } from './src/ui/gpuSwitch.js';
import { LIVE, applyLive, presetOf, levelOf } from './src/render/quality.js';
import { loadIctHead } from './src/operator/ictHead.js';
import { TONGUE_TE } from './src/operator/faceTeeth.js';
import { personOf } from './src/sim/personLooks.js';
import { loadMhBrowsLashes, MhOnFigure } from './src/operator/mhBrowsLashes.js';
import { loadMhEyesTeeth } from './src/operator/mhEyesTeeth.js';
import { PerfReadout } from './src/ui/perfReadout.js';
import { FACE_TEST, FACE_TEST_EXPRESSIONS } from './src/rig/faceTest.js';
import { createBodyWeather } from './src/sim/bodyWeather.js';
import { applyBodyWeather } from './src/operator/bodyWeatherFig.js';
import { wetHead, dryHead, WET_TEST } from './src/sim/headWet.js';
import { JEWEL_KINDS, JEWEL_POINTS, jewelModelOf, jewelName, normalizeJewellery, withJewel } from './src/sim/headJewellery.js';
import { normalizeFaceScars, FACE_SCARS } from './src/sim/faceScars.js';
import { sexBody, sexOf, setFatness, setMuscle, setBodyFat } from './src/sim/bodyDesign.js';
import { reliefOn } from './src/operator/sculptLayers.js';
import { wearKitGear } from './src/operator/kitGear.js';
import { BodyWetLab } from './src/render/bodyWetLab.js';
import { dressedAs } from './src/ai/archetypes.js';
import { lipWeatherStep, createLips } from './src/sim/lipCracks.js';
import { applyTeethPreset, EACH_KEYS } from './src/sim/teethVary.js';
import { loadTeethSet } from './src/models/teethSet.js';
import { mountStrandPanel } from './src/rig/strandEditTab.js';
import { emotionEditor } from './src/rig/emotionEditor.js';
import { FACE_FIELDS } from './src/sim/faceSculpt.js';
import { mountHeadCloth } from './src/ui/headClothLab.js';

const qs = new URLSearchParams(location.search);
/** A figure's hands by name (&hands=, lab.hands): guard (null too), rest, or a hand pose (the rig file's) held in the guard. */
function handsOn(f, name) {
  if (f.loadout !== 'unarmed') return;
  f.weapon = name === 'rest' ? 'none' : 'fists';
  f.handPose = name && name !== 'rest' && name !== 'guard' ? { L: name, R: name } : null;
}
const num = (k, d) => (qs.has(k) ? Number(qs.get(k)) : d);
/** (FEAT-379) a figure's body: &body (female, male), &fatness, &muscle over it, &dress=gym, &effort, &heat; o: the same live (faceLab.body). */
function bodyOn(f, seed, o = {}) {
  const q = (k) => (k in o ? o[k] : qs.has(k) ? qs.get(k) : null);
  let B = q('body') ? sexBody(q('body'), { keep: f.body }) : f.body ?? null;
  if (q('fatness') != null) B = setFatness(B ?? sexBody('male'), +q('fatness'));
  if (q('muscle') != null) B = setMuscle(B ?? sexBody('male'), +q('muscle'));
  if (B !== (f.body ?? null)) f.setBody(B);
  if (q('dress') === 'gym') f.setLooks({ ...(f.looks ?? {}), cloth: dressedAs('gym', seed, { top: sexOf(B) === 'female' }).looks.cloth });
  if (q('effort') != null || q('heat') != null) reliefOn(f, { effort: +(q('effort') ?? 0), heat: +(q('heat') ?? 0) });
}
// drawn by the editor's one stage (render/stage.js): its studio's light (the world's sun as the key, its
// sky's light and environment, a rim), the world's exposure and grade: the face as the game shows it
const head = new THREE.Vector3(0, 1.6, 0);
// (its renderer: WebGL2, or WebGPU as chosen in the corner's switch, ui/gpuSwitch.js; ?stagegpu= for one visit)
await prepareEditorStage('faces');
const view = editorStage().view({ pixelRatio: 1, shadow: { half: 0.8, near: 0.05, far: 8, at: head, normalBias: 0.005 } });
mountGpuSwitch({ surface: 'faces', active: editorStage().gpu });
const renderer = view.renderer;
renderer.setSize(innerWidth, innerHeight);
renderer.domElement.style.cssText = 'display:block;width:100vw;height:100vh';
document.body.append(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x24272b);
const camera = new THREE.PerspectiveCamera(num('fov', 24), innerWidth / innerHeight, 0.05, 50);
const info = document.getElementById('info');
const lab = (window.faceLab = { ready: false, figs: [], times: { t0: performance.now() } });
// the tier's numbers for people (as the game's view: render/qualityApply.js applyLive), and the close eye forced (FEAT-233)
lab.quality = (q) => {
  const k = levelOf(q);
  if (k != null) applyLive(presetOf(k));
  if (qs.has('eyes')) LIVE.figureLadder = { ...LIVE.figureLadder, eyes: num('eyes', 1) };
  if (qs.has('teethClose')) LIVE.figureLadder = { ...LIVE.figureLadder, teeth: num('teethClose', 1) };
  return LIVE.figureLadder;
};
lab.quality(qs.get('quality'));

const who = qs.get('who') ?? 'sailor';
const n = num('n', 1);
// (FEAT-268 (1): MakeHuman's lashes and brows, or the head's own; the head read without its own lashes before any figure reads it)
const mhWant = { lashes: qs.get('lashes') === 'mh', brows: qs.get('brows') === 'mh' };
const MH = mhWant.lashes || mhWant.brows ? await loadMhBrowsLashes() : null;
// (FEAT-337, WP-HEADID: MakeHuman's eyes and teeth in place of the head's own, on each figure's looks: face.mhEyes, face.mhTeeth)
const etWant = { eyes: qs.get('mhEyes') === '1', teeth: qs.get('mhTeeth') === '1' };
const ET = etWant.eyes || etWant.teeth ? await loadMhEyesTeeth() : null;
if (mhWant.lashes && MH) await loadIctHead({ lashes: 'off' }).catch(() => {});
lab.mh = { want: mhWant, loaded: !!MH, eyesTeeth: { want: etWant, loaded: !!ET } };
info.textContent = 'sculpting…';
const A = await (who === 'soldier' ? loadOperatorAssets({ lod: qs.get('lod') ?? 'game', distant: false }) : loadSailorAssets({ lod: qs.get('lod') ?? 'game' }));
lab.times.sculpt = Math.round(performance.now() - lab.times.t0);
for (let i = 0; i < n; i++) {
  const fig = new OperatorFigure(A, { zones: false, loadout: who === 'soldier' ? 'rifle' : 'unarmed' });
  fig.autoDetail = false;
  if (who !== 'soldier') {
    stripKit(fig, A);
    // (&outfit=<id>: another outfit from the kit's outfits, e.g. pirate, seaman, gentleman, period: worn fully, as its
    // file's look has it and its seed's choices (people/kit/outfits.js dressFor, FEAT-361: the pirate by his id alone
    // had worn the seaman's shirt, trousers and red scarf); default the period dress)
    const oid = qs.get('outfit');
    fig.setOutfit?.(oid ? (outfitEntry(oid) ? dressFor(oid, 7 + i * 13) : { id: oid }) : { id: 'period', cloth: [0.62, 0.58, 0.5], waistcoat: [0.3, 0.22, 0.16], breeches: [0.32, 0.27, 0.2] });
    // (FEAT-291: each figure a different person by its seed, sim/personLooks.js: sex, face, hair, lashes, marks; on with n > 1
    // or &person=1, off with &person=0; &sex=woman|man forces it, &hair a style)
    // (WP-PERSON2: a person is every figure's default since; the bench's man off: person false; &who=k the people by hand)
    const seed = 7 + i * 13, who = qs.has('who') ? (parseInt(qs.get('who'), 10) || 0) + i : null;
    const person = who != null || (qs.has('person') ? qs.get('person') === '1' : n > 1);
    if (person) {
      const P = personOf(seed, undefined, { sex: qs.get('sex') ?? undefined, ...(who != null ? { variant: who } : {}) });
      if (P.body) fig.setBody(P.body);
      fig.setLooks({ person: who ?? true, seed, sex: P.sex, hair: qs.get('hair') ?? undefined });
    } else fig.setLooks({ person: false, skin: ['light', 'tan', 'medium', 'dark'][i % 4], hair: qs.get('hair') ?? 'short', hairColour: ['#3b2a1a', '#1c1712', '#6a4a2a'][i % 3], seed });
  }
  // (MakeHuman's brows instead of his groomed ones: those not grown)
  if (mhWant.brows && MH) {
    const L = fig.looks ?? {}, g = L.groom ?? { v: 1 };
    fig.setLooks({ ...L, groom: { ...g, regions: { ...(g.regions ?? {}), brows: { ...(g.regions?.brows ?? {}), dens: 0 } } } });
  }
  if (MH) fig.mh = new MhOnFigure(fig, MH, mhWant);
  if (ET) {
    const L = fig.looks ?? {};
    fig.setLooks({ ...L, face: { ...(L.face ?? {}), ...(etWant.eyes ? { mhEyes: true } : {}), ...(etWant.teeth ? { mhTeeth: true } : {}) } });
  }
  // (his hands, FEAT-284 WP-HANDS2: &hands=guard (none given: unarmed, a boxer's guard, the fists before his chest),
  // rest (empty-handed: the hands down at his sides, relaxed), or a hand pose held in the guard: fist, relaxed, open, point,
  // pinch, crimp, grip; lab.hands(name) live)
  handsOn(fig, qs.get('hands'));
  if (who !== 'soldier') bodyOn(fig, 7 + i * 13);
  fig.play('idle', { fade: 0 });
  fig.group.position.x = (i - (n - 1) / 2) * 0.55;
  scene.add(fig.group);
  lab.figs.push(fig);
}
const fig = (lab.fig = lab.figs[0]);
/** The figures' hands sculpted (FEAT-378: his looks.hands, sim/handShape.js; null: as sculpted). */
lab.handLooks = (h) => lab.figs.forEach((f) => f.setLooks({ ...(f.looks ?? {}), hands: h ?? undefined }));
if (['fingerLen', 'fingerThick', 'nails', 'nailShape', 'polish', 'handFat'].some((k) => qs.has(k))) {
  lab.handLooks({
    fingers: { all: { len: num('fingerLen', 1), thick: num('fingerThick', 1) } },
    nails: { len: num('nails', 0) / 1000, shape: qs.get('nailShape') ?? undefined },
    ...(qs.get('polish') ? { polish: { colour: qs.get('polish'), gloss: num('gloss', 0.85) } } : {}),
    ...(qs.has('handFat') ? { fat: num('handFat', 0.4) } : {}),
  });
}
/** The figures' hands: 'guard' (unarmed), 'rest' (empty-handed, at his sides) or a hand pose in the guard (FEAT-284). */
/** (FEAT-379) every figure's body live: { body: 'female' | 'male', fatness, muscle (0..1), dress: 'gym', effort, heat }. */
lab.body = (o) => lab.figs.forEach((f, i) => bodyOn(f, 7 + i * 13, o ?? {}));
lab.hands = (name) => lab.figs.forEach((f) => (handsOn(f, name), f.play('idle', { fade: 0.2 })));
/** The head on every face: 'ict' the ICT-FaceKit head (the default), 'sculpted' the old one (AAA-1 A5, FEAT-248). */
lab.head = (kind) => Promise.all(lab.figs.map((f) => f.setHeadModel(kind)));
if (qs.get('head')) await lab.head(qs.get('head'));
// (the ICT head's files read before the first frame (FEAT-286): with &still=1 the figures stop after three frames, and the
// sculpted head stood in for the ICT one that came in after them)
if (fig.headModelNow() === 'ict') await loadIctHead().catch(() => {});
/**
 * The view (FEAT-254): orbited with the mouse (drag: round and up and down; the wheel: nearer, further; a double click:
 * back to the start), the figures turned by the Turn slider (or &turn=<degrees>); &yaw, &pitch, &dist the start.
 * Further out the view looks lower, at his chest and then his middle, so the whole figure is seen.
 */
const view0 = { yaw: num('yaw', 12), pitch: num('pitch', 0), dist: num('dist', n > 1 ? 0.5 + n * 0.5 : 0.62) };
const orbit = (lab.view = { ...view0 });
let focusPart = 'head';
const smoothC = new THREE.Vector3(0, 1.6, 0);
let focusPart = 'head';
const frame = () => {
  scene.updateMatrixWorld(true);
  const focusBone = focusPart === 'hands' ? fig.bones.handR : focusPart === 'feet' ? fig.bones.footR : focusPart === 'body' ? fig.bones.chest : fig.bones.head;
  (focusBone || fig.bones.head).getWorldPosition(head);
  if (focusPart === 'hands') { const a = fig.bones.handL.getWorldPosition(new THREE.Vector3()); const b = fig.bones.handR.getWorldPosition(new THREE.Vector3()); head.copy(a).add(b).multiplyScalar(0.5); }
  if (focusPart === 'feet') { const a = fig.bones.footL.getWorldPosition(new THREE.Vector3()); const b = fig.bones.footR.getWorldPosition(new THREE.Vector3()); head.copy(a).add(b).multiplyScalar(0.5); }
  const d = orbit.dist, yaw = (orbit.yaw * Math.PI) / 180, pitch = (orbit.pitch * Math.PI) / 180;
  const low = Math.min(0.75, Math.max(0, (d - 0.9) * 0.32));
  const desired = n > 1 ? new THREE.Vector3(0, head.y + 0.03 - low, head.z) : head.clone().add(new THREE.Vector3(0, num('cy', 0.035) - low, 0));
  smoothC.lerp(desired, 0.12);
  const c = smoothC;
  camera.position.set(c.x + Math.sin(yaw) * Math.cos(pitch) * d, c.y + 0.02 + Math.sin(pitch) * d, c.z + Math.cos(yaw) * Math.cos(pitch) * d);
  camera.lookAt(c);
};
{
  const el = renderer.domElement;
  let drag = null;
  el.addEventListener('pointerdown', (e) => { if (!orbitEnabled) return; const r = el.getBoundingClientRect(); const n = new THREE.Vector2(((e.clientX-r.left)/r.width)*2-1, -((e.clientY-r.top)/r.height)*2+1); const rc = new THREE.Raycaster(); rc.setFromCamera(n, camera); if (rc.intersectObjects([focusMarker, lightMarker]).length) return; (drag = { x: e.clientX, y: e.clientY }); el.setPointerCapture(e.pointerId); });
  el.addEventListener('pointermove', (e) => {
    if (!drag) return;
    orbit.yaw -= (e.clientX - drag.x) * 0.35;
    orbit.pitch = Math.max(-70, Math.min(70, orbit.pitch + (e.clientY - drag.y) * 0.25));
    drag = { x: e.clientX, y: e.clientY };
  });
  el.addEventListener('pointerup', () => (drag = null));
  el.addEventListener('wheel', (e) => (e.preventDefault(), (orbit.dist = Math.max(0.25, Math.min(8, orbit.dist * (e.deltaY > 0 ? 1.1 : 1 / 1.1))))), { passive: false });
  el.addEventListener('dblclick', () => Object.assign(orbit, view0));
}
/** The figures turned about their feet (degrees). */
lab.turn = (deg) => lab.figs.forEach((f) => (f.group.rotation.y = (deg * Math.PI) / 180));
if (qs.has('turn')) lab.figs.forEach((f) => f.setHeadPose?.([num('turn', 0) * Math.PI / 180, 0, 0]));
if (qs.has('clay')) clayUniform.value = num('clay', 0); // (1 the bare sculpt, 2 its material ids in colours)
faceView.on = false; // (no view here: every face fully animated)
let manual = null;
lab.set = (e) => (lab.figs.forEach((f) => f.setFaceState(e)), (manual = null));
lab.say = (t, d) => lab.figs.forEach((f) => f.say(t, d));
lab.look = (y, p) => lab.figs.forEach((f) => f.face.lookAt(y, p));
lab.pose = (o) => (manual = o);
const applyManual = () => {
  if (!manual) return;
  for (const f of lab.figs) {
    const F = f.face, o = manual;
    F.A[0] = o.jaw ?? F.A[0];
    if (o.lid != null) F.A[1] = F.A[2] = o.lid;
    F.A[3] = o.wide ?? F.A[3];
    F.B[0] = o.browIn ?? F.B[0];
    F.B[1] = o.browOut ?? F.B[1];
    F.B[2] = o.corner ?? F.B[2];
    F.B[3] = o.lipUp ?? F.B[3];
    F.G[0] = o.gx ?? F.G[0];
    F.G[1] = o.gy ?? F.G[1];
    F.G[2] = o.squint ?? F.G[2];
    // (FEAT-233 T3: the tongue up and out, the lips' funnel; the press and the rolls let go unless given: a held jaw opens
    // the lips, not a speech's or expression's press holding them shut)
    F.T[0] = o.tUp ?? F.T[0];
    F.T[1] = o.tOut ?? F.T[1];
    F.T[2] = o.funnel ?? F.T[2];
    F.T[3] = o.press ?? 0;
    F.R[0] = o.rollU ?? 0;
    F.R[1] = o.rollL ?? 0;
    // (the ICT head's shapes and tongue by the held pose: also once the figures are still, &still=1)
    if (f.ictOn && f.ictHead && f.faceLevel === 2) f.ictHead.pose(F, f.mat?.userData?.garment?.uTE?.value?.subarray(TONGUE_TE, TONGUE_TE + 8) ?? null);
  }
};
/** A teeth set on every face (anatomy/teeth/<id>, models/teethSet.js; null: his own), his other looks kept. */
lab.teeth = (id) =>
  lab.figs.forEach((f) => {
    const t = id ? (String(id).includes('/') ? id : 'anatomy/teeth/' + id) : undefined;
    f.looks = { ...(f.looks ?? {}), face: { ...(f.looks?.face ?? {}), teeth: t } };
    f.applyFace();
  });
/** A tongue set on every face (anatomy/tongues/<id>, models/tongueSet.js: FEAT-233 T9; null: a human's), his other looks kept. */
lab.tongueSet = (id) =>
  lab.figs.forEach((f) => {
    const t = id ? (String(id).includes('/') ? id : 'anatomy/tongues/' + id) : undefined;
    f.looks = { ...(f.looks ?? {}), face: { ...(f.looks?.face ?? {}), tongue: t } };
    f.applyFace();
  });
/** A tongue motion on every face (flick, pant, lick, shot, curl; timed by his tongue set), looped unless loop is false; null: stopped. */
lab.tongueMotion = (name, loop = true) => lab.figs.forEach((f) => f.tongueMotion(name || null, { loop }));
/** The cost: ms a frame over `frames` with the faces animated, and with them still (gl.finish each frame). */
lab.cost = async (frames = 60) => {
  const gl = renderer.getContext?.(); // (WebGPU: no GL finish; the frame timed as submitted)
  const run = (anim) => {
    const t0 = performance.now();
    for (let i = 0; i < frames; i++) {
      for (const f of lab.figs) anim ? f.updateFace(1 / 60) : 0;
      renderer.render(scene, camera);
      gl?.finish?.();
    }
    return (performance.now() - t0) / frames;
  };
  run(true);
  const still = run(false), anim = run(true), still2 = run(false), anim2 = run(true);
  let cpu = performance.now();
  for (let i = 0; i < 2000; i++) for (const f of lab.figs) f.updateFace(1 / 60);
  cpu = ((performance.now() - cpu) / 2000 / lab.figs.length) * 1000;
  return { faces: lab.figs.length, stillMs: +((still + still2) / 2).toFixed(2), animMs: +((anim + anim2) / 2).toFixed(2), cpuUsPerFace: +cpu.toFixed(2), tris: renderer.info.render.triangles };
};
// (FEAT-360: wet hair, beard and skin, drying: the showcase of the face test's 💧 Wet, sim/headWet.js)
const wetSt = lab.figs.map(() => createBodyWeather(0));
const wetNow = { v: 0, dries: true };
lab.wet = (v) => {
  wetNow.v = Math.max(0, Math.min(1, +v || 0));
  lab.figs.forEach((f, i) => (wetHead(wetSt[i], wetNow.v), applyBodyWeather(f, wetSt[i], true)));
  return wetNow.v;
};
const dryWet = (dt) => {
  if (!wetNow.dries || !(wetNow.v > 0)) return;
  lab.figs.forEach((f, i) => ((wetNow.v = dryHead(wetSt[i], dt * WET_TEST.speed.start)), applyBodyWeather(f, wetSt[i])));
};
if (qs.has('wet')) lab.wet(num('wet', 0.9));
// (FEAT-379 stage 2: body hair and wet skin, render/bodyWetLab.js on the same weathers)
const bodyWet = new BodyWetLab(scene, lab.figs, wetSt);
lab.bodyWet = (o) => bodyWet.set(o);
lab.bodyHair = (v) => bodyWet.hair(v);
bodyWet.fromQuery(qs);
if (qs.get('expr')) lab.set(qs.get('expr'));
if (qs.get('say')) lab.say(qs.get('say'), num('dur', null));
if (qs.get('look')) lab.look(...qs.get('look').split(',').map(Number));
// (FEAT-351: the head held turned on the neck, &neck=yaw,pitch,roll in radians: the neck's answer, WP-NECKTURN, WP-NECK2)
if (qs.get('neck')) lab.figs.forEach((f) => f.setHeadPose(qs.get('neck').split(',').map(Number)));
if (qs.get('teeth')) lab.teeth(qs.get('teeth'));
if (qs.get('tongueSet')) lab.tongueSet(qs.get('tongueSet'));
if (qs.get('tongueMotion')) lab.tongueMotion(qs.get('tongueMotion'));
if (qs.has('jaw') || qs.has('tongue')) {
  const [tUp, tOut] = (qs.get('tongue') ?? '0,0').split(',').map(Number);
  lab.pose({ jaw: num('jaw', 0.6), tUp, tOut });
}
const bar = document.getElementById('bar');
// (the expressions and the lines: the editor's face test's own, rig/faceTest.js, FEAT-354; FEAT-375: the list live, new emotions too)
const inp = document.createElement('input');
inp.value = FACE_TEST.speech.lines[0];
inp.size = 50;
inp.onkeydown = (ev) => ev.key === 'Enter' && lab.say(inp.value);

// (the editor's face test on the Rig's man, with this page's query: rig/faceTest.js fromQuery; FEAT-354)
const ed = document.createElement('button');
ed.textContent = '↗ In the editor';
ed.title = 'The same face test on the character in the editor (the Rig, the 😀 Face tab\'s 🎬 Face test): hair, speech in a voice, gaze and light, quality';
ed.dataset.id = 'faceEditor';
ed.onclick = () => window.open('./?mode=rig&faceTest=1&' + [...qs].filter(([k]) => ['quality', 'head', 'dist', 'pitch', 'expr', 'say', 'hair'].includes(k)).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&'), '_blank');

// (the figures turned: FEAT-254)
const turnL = document.createElement('label');
turnL.textContent = 'Turn ';
turnL.title = 'The figure turned about his feet; drag the view to orbit it, the wheel to come nearer, a double click to start again';
const turn = Object.assign(document.createElement('input'), { type: 'range', min: -80, max: 80, step: 1, value: num('turn', 0) });
turn.dataset.id = 'faceTurn';
turn.oninput = () => lab.figs.forEach((f) => f.setHeadPose?.([( +turn.value) * Math.PI / 180, 0, 0]));
turnL.append(turn);

// (FEAT-360: wet, drying)
const wetL = document.createElement('label');
wetL.textContent = 'Wet ';
wetL.title = 'His hair, beard and face wet (darker, clumped, the wet highlight), drying over time when "dries" is ticked';
const wetI = Object.assign(document.createElement('input'), { type: 'range', min: 0, max: 1, step: WET_TEST.step, value: wetNow.v });
wetI.dataset.id = 'faceWet';
wetI.oninput = () => lab.wet(+wetI.value);
const wetD = Object.assign(document.createElement('input'), { type: 'checkbox', checked: true, title: 'Drying over time' });
wetD.onchange = () => (wetNow.dries = wetD.checked);
wetL.append(wetI, wetD, ' dries');

// (FEAT-379 stage 2: sweat on the skin, beading on the forehead and running down: bodyWet sweat, driven by effort/heat)
const sweatL = document.createElement('label');
sweatL.textContent = 'Sweat ';
sweatL.title = 'Sweat beading on the skin (forehead, chest, armpits): driven by effort and heat, running down and drying over time';
const sweatI = Object.assign(document.createElement('input'), { type: 'range', min: 0, max: 1, step: 0.01, value: 0 });
sweatI.dataset.id = 'faceSweat';
const setSweat = () => { lab.bodyWet({ sweat: +sweatI.value, effort: +effortI.value, heat: +heatI.value }); lab.figs.forEach((f) => (f.sweat = +sweatI.value)); };
sweatI.oninput = setSweat;
const effortL = document.createElement('label');
effortL.textContent = ' effort ';
const effortI = Object.assign(document.createElement('input'), { type: 'range', min: 0, max: 1, step: 0.01, value: 0 });
effortI.dataset.id = 'faceEffort';
effortI.oninput = setSweat;
const heatL = document.createElement('label');
heatL.textContent = ' heat ';
const heatI = Object.assign(document.createElement('input'), { type: 'range', min: 0, max: 1, step: 0.01, value: 0 });
heatI.dataset.id = 'faceHeat';
heatI.oninput = setSweat;
sweatL.append(sweatI, document.createElement('br'), effortL, effortI, document.createElement('br'), heatL, heatI);

// (FEAT-368, WP-JEWEL: head jewellery from the library and scars on the face, on every face: lab.jewels, lab.scars; the
// query's jewels=ear-drop,nose-stud metal=silver scars=x,y,len,rot,age[,w];… — head-local m and degrees, sim/faceScars.js)
lab.jewels = (list, metal) => lab.figs.forEach((f) => (f.looks = { ...(f.looks ?? {}), jewellery: normalizeJewellery(list) ?? undefined, ...(metal !== undefined ? { metal: metal || undefined } : {}) }));
lab.scars = (list) =>
  lab.figs.forEach((f) => {
    const face = { ...(f.looks?.face ?? {}) }, S = normalizeFaceScars(list);
    if (S) face.scars = S;
    else delete face.scars;
    f.looks = { ...(f.looks ?? {}), face };
    f.applyFace();
  });
if (qs.get('jewels') || qs.has('metal')) lab.jewels(qs.get('jewels') ?? lab.figs[0].looks?.jewellery, qs.get('metal') ?? undefined);
if (qs.get('scars')) lab.scars(qs.get('scars').split(';').map((s) => s.split(',').map(Number)).map(([x, y, len, rot, age, w]) => ({ x, y, len, rot, age, w })));
// (FEAT-373, WP-MOUTH: the lips' lines and cracks, chapped: lab.lips({ lines, chapped, balm, auto }); lab.cold(hours, { T, RH, wind })
// out in the weather (indoor: true, healing), lab.lick(); the query's lipLines, chapped, balm, cold=<h> (coldT, coldRH, coldWind),
// indoors=<h> after it, lick=1; the stretch by the pose: &expr=smile, &jaw=0.5)
const faceOf = (f, o) => {
  const face = { ...(f.looks?.face ?? {}) };
  for (const [k, v] of Object.entries(o)) if (v == null) delete face[k];
  else face[k] = v;
  f.looks = { ...(f.looks ?? {}), face };
  f.applyFace();
};
lab.lips = (o = {}) => lab.figs.forEach((f) => faceOf(f, { lipLines: o.lines, lipChapped: o.chapped, lipBalm: o.balm, lipAuto: o.auto === false ? false : undefined }));
lab.cold = (hours, env = {}) =>
  lab.figs.map((f, i) => {
    const st = wetSt[i], L = (st.lips ??= createLips()), E = { T: env.T ?? -8, RH: env.RH ?? 0.3, wind: [env.wind ?? 8, 0], indoor: !!env.indoor };
    for (let t = 0; t < hours * 3600; t += 30) lipWeatherStep(L, E, 30);
    applyBodyWeather(f, st, true);
    return +L.chap.toFixed(3);
  });
lab.lick = () => lab.figs.forEach((f) => f.tongueMotion('lick'));
if (qs.has('lipLines') || qs.has('chapped') || qs.has('balm')) lab.lips({ lines: qs.has('lipLines') ? num('lipLines', 0) : undefined, chapped: qs.has('chapped') ? num('chapped', 0) : undefined, balm: qs.has('balm') ? num('balm', 0) : undefined });
if (qs.has('cold')) lab.cold(num('cold', 2), { T: num('coldT', -8), RH: num('coldRH', 0.3), wind: num('coldWind', 8) });
if (qs.has('indoors')) lab.cold(num('indoors', 1), { indoor: true });
if (qs.get('lick') === '1') lab.lick();
// (FEAT-376: teeth that differ: lab.teethLook({ preset (straight, crowded, gapToothed, missingFront, braces), braces (steel, gold,
// clear, or ''), crooked, uneven, each: { <slot 0..31>: { turn, along, out, tilt, len } } }); the query's teethPreset, braces,
// crooked, uneven, tooth=<slot>:<turn>,<along>,<out>,<tilt>,<len>;…)
lab.teethLook = async (o = {}) => {
  for (const f of lab.figs) {
    let face = o.preset ? applyTeethPreset(f.looks?.face, o.preset) : { ...(f.looks?.face ?? {}) };
    if (o.braces !== undefined) face.braces = o.braces || undefined;
    if (o.crooked !== undefined) face.teethCrooked = o.crooked;
    if (o.uneven !== undefined) face.teethUneven = o.uneven;
    if (o.each) face.teethEach = { ...(face.teethEach ?? {}), ...o.each };
    if (face.teeth) await loadTeethSet(face.teeth).catch(() => {});
    f.looks = { ...(f.looks ?? {}), face };
    f.applyFace();
  }
};
if (qs.has('teethPreset') || qs.has('braces') || qs.has('crooked') || qs.has('uneven') || qs.has('tooth')) {
  const each = {};
  for (const s of (qs.get('tooth') ?? '').split(';').filter(Boolean)) {
    const [i, v] = s.split(':');
    const n = (v ?? '').split(',').map(Number);
    each[+i] = Object.fromEntries(EACH_KEYS.map((k, j) => [k, n[j] || 0]));
  }
  await lab.teethLook({ preset: qs.get('teethPreset') ?? undefined, braces: qs.has('braces') ? qs.get('braces') : undefined, crooked: qs.has('crooked') ? num('crooked', 0) : undefined, uneven: qs.has('uneven') ? num('uneven', 0) : undefined, each: qs.has('tooth') ? each : undefined });
}
// (FEAT-374, WP-HAIRSTRAND: his hair's guide strands as an overlay, picked and tweaked: lab.strands { tab, groom(), load(g), save() };
// &hair=long|bob|curly|ponytail|longWoman|bun|braids|updo for a style with strands)
lab.strands = mountStrandPanel({ fig, scene, camera, canvas: renderer.domElement, bar });
const strandBtn = bar.querySelector('[data-id="faceStrands"]');
strandBtn?.remove();
lab.strands.panel.style.display = 'none';
// (WP-HAIRSTRAND2: &strands=1 the panel open on load, &mirror=1 its mirror switch on, &strandPick=N guide N picked: its clump and,
// mirrored, its partners across the head coloured; tried again till his hair is made)
if (qs.get('strands') === '1') {
  let tries = 0;
  const tryOpen = () => lab.strands.open({ mirror: qs.has('mirror') ? qs.get('mirror') === '1' : undefined, pick: qs.has('strandPick') ? +qs.get('strandPick') : undefined }) || (++tries < 40 && setTimeout(tryOpen, 500));
  setTimeout(tryOpen, 500);
}
// (FEAT-375, WP-EMOTE: ✎ Emotions: new emotions by name, the face's control points as an overlay, dragged (Pose: the emotion
// edited; Move points: his face's sliders), rig/emotionEditor.js; lab.emotions the editor; &emote=1 open with the handles,
// &emoteMode=rest, &emotion=<name> the one edited)
const emo = (lab.emotions = emotionEditor({
  figs: () => lab.figs, camera, canvas: renderer.domElement, fields: FACE_FIELDS,
  express: (e) => lab.set(e), current: () => fig.face.expr,
  face: () => fig.looks?.face ?? {}, setFace: (F) => lab.figs.forEach((f) => faceOf(f, F)),
  changed: () => { if (rpActive === 'emotions') drawRightPane(); },
}));
const emoDialog = document.createElement('div');
emoDialog.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);width:320px;max-height:80vh;overflow:auto;background:#1f2226ee;border:1px solid #444;border-radius:6px;padding:6px;z-index:10000;display:none';
document.body.append(emoDialog);
const emoClose = document.createElement('button');
emoClose.textContent = '×';
emoClose.style.cssText = 'position:absolute;top:6px;right:6px;font-size:18px;line-height:1;border:none;background:transparent;color:#ddd;cursor:pointer';
emoClose.onclick = () => { emoDialog.style.display = 'none'; emo.show(false); };
emoDialog.append(emoClose);
const emoDragHandle = document.createElement('div');
emoDragHandle.textContent = 'New emotion';
emoDragHandle.style.cssText = 'cursor:move;padding:4px 8px;margin:-6px -6px 6px -6px;background:#2a2e33;border-bottom:1px solid #444;border-radius:6px 6px 0 0;user-select:none;font-weight:bold';
emoDialog.append(emoDragHandle);
let emoDragging = false, emoOff = { x: 0, y: 0 };
emoDragHandle.addEventListener('mousedown', (e) => {
  emoDragging = true;
  const r = emoDialog.getBoundingClientRect();
  emoOff.x = e.clientX - r.left;
  emoOff.y = e.clientY - r.top;
  emoDialog.style.transform = 'none';
  emoDialog.style.left = r.left + 'px';
  emoDialog.style.top = r.top + 'px';
  e.preventDefault();
});
document.addEventListener('mousemove', (e) => {
  if (!emoDragging) return;
  emoDialog.style.left = (e.clientX - emoOff.x) + 'px';
  emoDialog.style.top = (e.clientY - emoOff.y) + 'px';
});
document.addEventListener('mouseup', () => (emoDragging = false));
const sayDialog = document.createElement('div');
sayDialog.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);width:320px;background:#1f2226ee;border:1px solid #444;border-radius:6px;padding:6px;z-index:10000;display:none';
document.body.append(sayDialog);
const sayClose = document.createElement('button');
sayClose.textContent = '×';
sayClose.style.cssText = 'position:absolute;top:6px;right:6px;font-size:18px;line-height:1;border:none;background:transparent;color:#ddd;cursor:pointer';
sayClose.onclick = () => (sayDialog.style.display = 'none');
const sayBtn = document.createElement('button');
sayBtn.textContent = 'Say';
sayBtn.onclick = () => { lab.say(inp.value); sayDialog.style.display = 'none'; };
sayDialog.append(sayClose, inp, sayBtn);
if (qs.get('emote') === '1') {
  if (qs.get('emotion')) emo.select(qs.get('emotion'));
  if (qs.get('emoteMode')) emo.mode(qs.get('emoteMode'));
  emoDialog.style.display = 'block';
  emoDialog.append(emo.panel());
  emo.show(true);
}
// (FEAT-377, WP-HEADCLOTH: the head's skin as cloth: shift-drag pulls it, Stiffness, Shake, the dog's head; ui/headClothLab.js)
const headCloth = mountHeadCloth({ lab, scene, camera, renderer, bar, qs, orbit });
headCloth.box?.remove();
if (headCloth.box) headCloth.box.style.cssText = 'display:flex;flex-direction:column;gap:4px';
if (headCloth.headSelect) { headCloth.headSelect.style.position = 'fixed'; headCloth.headSelect.style.left = '8px'; headCloth.headSelect.style.top = '48px'; document.body.append(headCloth.headSelect); }
const focusSel = document.createElement('select');
focusSel.style.cssText = 'position:fixed;left:8px;top:76px;z-index:1000';
for (const o of ['head', 'hands', 'body', 'feet']) { const opt = document.createElement('option'); opt.value = o; opt.textContent = o; focusSel.append(opt); }
focusSel.value = focusPart;
focusSel.addEventListener('change', () => { focusPart = focusSel.value; drawRightPane(); });
document.body.append(focusSel);
const focusSel = document.createElement('select');
focusSel.style.cssText = 'position:fixed;left:8px;top:76px;z-index:1000';
for (const o of ['head', 'hands', 'body', 'feet']) { const opt = document.createElement('option'); opt.value = o; opt.textContent = o; focusSel.append(opt); }
focusSel.value = focusPart;
focusSel.addEventListener('change', () => { focusPart = focusSel.value; });
document.body.append(focusSel);
// (a right side pane, tabbed: emotions, jewellery, strands, actions)
const sceneLight = new THREE.DirectionalLight(0xffffff, 2);
sceneLight.position.set(2, 4, 3);
scene.add(sceneLight);
const lightMarker = new THREE.Mesh(new THREE.SphereGeometry(0.15), new THREE.MeshBasicMaterial({ color: 0xffffff }));
scene.add(lightMarker);
lightMarker.position.copy(sceneLight.position);
const focusMarker = new THREE.Mesh(new THREE.SphereGeometry(0.15), new THREE.MeshBasicMaterial({ color: 0xffd24a }));
scene.add(focusMarker);
focusMarker.position.set(0, 1.6, 0.5);
const gizmo = new TransformControls(camera, renderer.domElement);
const gizmoHelper = gizmo.getHelper();
scene.add(gizmoHelper);
gizmoHelper.visible = true;
gizmo.attach(focusMarker);
const canvasEl = renderer.domElement;
canvasEl.addEventListener('pointerdown', (e) => {
  const rect = canvasEl.getBoundingClientRect();
  const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
  const ray = new THREE.Raycaster(); ray.setFromCamera(ndc, camera);
  const hits = ray.intersectObjects([focusMarker, lightMarker]);
  if (hits.length) { hits[0].object.material.color.setHex(0x00ff00); gizmo.attach(hits[0].object); gizmo.visible = true;
gizmoHelper.visible = true; gizmo.enabled = true; orbitEnabled = false; }
  else { focusMarker.material.color.setHex(0xffd24a); lightMarker.material.color.setHex(0xffffff); gizmo.detach(); gizmo.visible = false;
gizmoHelper.visible = false; gizmo.enabled = false; orbitEnabled = true; }
}, true);
let orbitEnabled = true;
gizmo.addEventListener('dragging-changed', (ev) => { orbitEnabled = !ev.value; });
gizmo.addEventListener('change', () => {
  if (gizmo.object === focusMarker) {
    const headPos = new THREE.Vector3(); fig.bones.head.getWorldPosition(headPos);
    const v = focusMarker.position.clone().sub(headPos);
    lab.look(Math.max(-0.6, Math.min(0.6, v.x * 1.2)), Math.max(-0.4, Math.min(0.4, v.y * 1.2)));
  } else if (gizmo.object === lightMarker) {
    sceneLight.position.copy(lightMarker.position);
  }
});
const rightPane = document.createElement('div');
rightPane.style.cssText = 'position:fixed;right:8px;top:48px;width:280px;max-height:calc(100vh - 60px);overflow:auto;background:#1f2226ee;border:1px solid #444;border-radius:4px;padding:6px;z-index:9999';
document.body.append(rightPane);
const rpTabs = document.createElement('div');
rpTabs.style.cssText = 'display:flex;gap:4px;flex-wrap:wrap;margin-bottom:6px';
const rpBody = document.createElement('div');
rpBody.style.cssText = 'display:flex;flex-direction:column;gap:6px';
rightPane.append(rpTabs, rpBody);
let rpActive = 'emotions';
const rpTab = (name, label) => {
  const b = document.createElement('button');
  b.textContent = label;
  b.style.cssText = 'padding:2px 6px;font:inherit;background:#2a2d31;color:#ddd;border:1px solid #444;border-radius:4px' + (name === rpActive ? ';background:#3a6ea5' : '');
  b.onclick = () => { rpActive = name; drawRightPane(); };
  return b;
};
function drawRightPane() {
  if (rpActive !== 'emotions') emo.show(false);
  rpBody.replaceChildren();
  if (focusPart !== 'head') {
    rpTabs.replaceChildren();
    const title = document.createElement('div'); title.textContent = focusPart + ' focus'; title.style.fontWeight = 'bold'; rpBody.append(title);
    if (focusPart === 'hands') {
      const fingers = ['thumb','index','middle','ring','pinky'];
      const digitOf = { thumb: 'thumb', index: 'index', middle: 'middle', ring: 'ring', pinky: 'little' };
      const fingerModels = JEWEL_KINDS.finger?.models ?? [];
      for (const hand of ['L','R']) {
        const h = document.createElement('div'); h.textContent = hand === 'L' ? 'Left hand' : 'Right hand'; h.style.fontWeight = 'bold'; h.style.marginTop = '6px'; rpBody.append(h);
        for (const f of fingers) {
          const fid = f + hand;
          const point = digitOf[f] + hand + '1';
          const row = document.createElement('div'); row.style.cssText = 'display:flex;align-items:center;gap:4px;margin:2px 0';
          const lbl = document.createElement('span'); lbl.textContent = f; lbl.style.width = '60px';
          const jew = document.createElement('select');
          const noneOpt = document.createElement('option'); noneOpt.value = ''; noneOpt.textContent = 'none'; jew.append(noneOpt);
          for (const m of fingerModels) { const o = document.createElement('option'); o.value = m; o.textContent = m; jew.append(o); }
          jew.addEventListener('change', () => {
            const id = jew.value;
            lab.figs.forEach((fig) => { fig.looks = { ...(fig.looks ?? {}), jewellery: withJewel(fig.looks?.jewellery, 'finger', id, id ? point : null) ?? undefined }; });
          });
          const col = document.createElement('input'); col.type = 'color'; col.value = '#c0c0c0';
          col.addEventListener('change', () => {
            lab.figs.forEach((fig) => {
              const hands = { ...(fig.looks?.hands ?? {}) };
              const polish = { ...(hands.polish ?? {}) };
              const nails = { ...(polish.nails ?? {}) };
              nails[fid] = { colour: col.value, gloss: 0.8 };
              polish.nails = nails;
              hands.polish = polish;
              fig.setLooks({ ...(fig.looks ?? {}), hands });
            });
          });
          row.append(lbl, jew, col);
          rpBody.append(row);
        }
      }
    } else {
      const hint = document.createElement('div'); hint.className = 'hint'; hint.textContent = 'No controls for this focus yet.'; rpBody.append(hint);
    }
    return;
  }
  rpTabs.replaceChildren(...['emotions','jewelry','scars','controls','actions'].map((n) => rpTab(n, n)));
  if (rpActive === 'emotions') {
    const g = document.createElement('div'); g.style.cssText = 'display:grid;grid-template-columns:repeat(2,1fr);grid-template-rows:repeat(10,auto);gap:4px';
    for (const e of FACE_TEST_EXPRESSIONS) { const b = document.createElement('button'); b.textContent = e; b.onclick = () => { lab.set(e); if (e === 'swallow') { let t0 = performance.now(); const dur = 1.4; const tick = () => { const u = (performance.now() - t0) / 1000; if (u > dur) { lab.figs.forEach((f) => f.setHeadPose?.([0, 0, 0])); return; } const p = u < dur / 2 ? (u / (dur / 2)) * 0.35 : (1 - (u - dur / 2) / (dur / 2)) * 0.35; lab.figs.forEach((f) => f.setHeadPose?.([0, p, 0])); requestAnimationFrame(tick); }; requestAnimationFrame(tick); } }; g.append(b); }
    rpBody.append(g);
  } else if (rpActive === 'jewelry') {
    for (const [kind, K] of Object.entries(JEWEL_KINDS)) {
      rpBody.append(Object.assign(document.createElement('div'), { textContent: K.label, style: 'font-weight:bold;margin-top:6px' }));
      // Point selector for rings, brow and ear piercings (left/right or finger)
      let pointSel = null;
      let points = null;
      if (kind === 'finger') points = K.points ?? [];
      else if (kind === 'brow') points = ['browL', 'browR'];
      else if (kind === 'ear') points = ['helixL', 'helixR', 'industrialL', 'industrialR'];
      if (points && points.length > 1) {
        pointSel = document.createElement('select');
        for (const p of points) {
          const o = document.createElement('option'); o.value = p; o.textContent = (JEWEL_POINTS[p]?.label ?? p); pointSel.append(o);
        }
        const pl = document.createElement('label'); pl.textContent = 'Place '; pl.append(pointSel); rpBody.append(pl);
      }
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;flex-wrap:wrap;gap:2px';
      const none = document.createElement('button'); none.textContent = 'None'; none.onclick = () => lab.figs.forEach((f) => (f.looks = { ...(f.looks ?? {}), jewellery: withJewel(f.looks?.jewellery, kind, '', pointSel ? pointSel.value : null) ?? undefined })); row.append(none);
      for (const id of K.models) {
        const b = document.createElement('button'); b.textContent = jewelName(id);
        b.onclick = () => lab.figs.forEach((f) => (f.looks = { ...(f.looks ?? {}), jewellery: withJewel(f.looks?.jewellery, kind, id, pointSel ? pointSel.value : null) ?? undefined }));
        row.append(b);
      }
      rpBody.append(row);
    }
    // Glasses and orthodontic brace as choices
    rpBody.append(Object.assign(document.createElement('div'), { textContent: 'Glasses & braces', style: 'font-weight:bold;margin-top:6px' }));
    const glL = document.createElement('label'); glL.textContent = 'Glasses ';
    const glSel = document.createElement('select');
    for (const [v, t] of [['none', 'None'], ['glasses', 'Glasses']]) { const o = document.createElement('option'); o.value = v; o.textContent = t; glSel.append(o); }
    glSel.onchange = () => lab.figs.forEach((f) => {
      const face = glSel.value;
      const base = f.kitGearKit ?? {};
      const gear = { ...(base.gear ?? {}) };
      if (face === 'none') delete gear.face; else gear.face = face;
      wearKitGear(f, { ...base, gear });
    });
    glL.append(glSel);
    const brL = document.createElement('label'); brL.textContent = 'Braces ';
    const brSel = document.createElement('select');
    for (const [v, t] of [['', 'None'], ['steel', 'Steel'], ['gold', 'Gold'], ['clear', 'Clear']]) { const o = document.createElement('option'); o.value = v; o.textContent = t; brSel.append(o); }
    brSel.onchange = () => lab.teethLook({ braces: brSel.value });
    brL.append(brSel);
    rpBody.append(glL, brL);
  } else if (rpActive === 'scars') {
    const scar = { x: 0.045, y: -0.025, len: FACE_SCARS.defaults.len, w: FACE_SCARS.defaults.w, rot: 70, age: 0 };
    for (const [k, label, min, max, step] of [['x','Across',-0.08,0.08,0.002],['y','Up',-0.12,0.09,0.002],['len','Length',0.005,0.08,0.002],['w','Width',0.001,0.01,0.001],['rot','Rotation',-180,180,1],['age','Age',0,1,0.05]]) {
      const L = document.createElement('label'); L.textContent = label + ' ';
      const I = document.createElement('input'); I.type = 'range'; I.min = min; I.max = max; I.step = step; I.value = scar[k];
      I.oninput = () => { scar[k] = +I.value; lab.scars([scar]); };
      L.append(I); rpBody.append(L);
    }
  } else if (rpActive === 'controls') {
    rpBody.append(Object.assign(document.createElement('div'), { textContent: 'Controls', style: 'font-weight:bold' }));
    rpBody.append(Object.assign(document.createElement('div'), { textContent: 'Turn the figure; wet hair, beard and skin (dries over time when ticked); sweat driven by effort and heat.', style: 'margin:4px 0;font-size:12px;color:#aaa' }));
    rpBody.append(turnL, wetL, sweatL);
    rpBody.append(Object.assign(document.createElement('div'), { textContent: 'Body & skin', style: 'font-weight:bold;margin-top:6px' }));
    const fatL = document.createElement('label'); fatL.textContent = 'Fat ';
    const fatI = Object.assign(document.createElement('input'), { type: 'range', min: 0, max: 0.5, step: 0.01, value: 0.2 });
    const fatV = document.createElement('span'); fatV.textContent = ' 20%';
    fatI.oninput = () => {
      fatV.textContent = ' ' + Math.round(+fatI.value * 100) + '%';
      lab.figs.forEach((f) => {
        const b = f.looks?.body ?? {};
        const layers = setBodyFat(b.layers ?? null, +fatI.value);
        f.setLooks({ ...(f.looks ?? {}), body: { ...b, layers } });
      });
    };
    fatL.append(fatI, fatV);
    const stiffL = document.createElement('label'); stiffL.textContent = 'Skin stiffness ';
    const stiffI = Object.assign(document.createElement('input'), { type: 'range', min: Math.log(0.25), max: Math.log(4), step: 0.01, value: 0 });
    stiffI.oninput = () => { lab.headCloth?.stiffness(Math.exp(+stiffI.value)); };
    stiffL.append(stiffI);
    rpBody.append(fatL, stiffL);
    // lighting group
    rpBody.append(Object.assign(document.createElement('div'), { textContent: 'Lighting', style: 'font-weight:bold;margin-top:6px' }));
    const lightColourL = document.createElement('label'); lightColourL.textContent = 'Light colour ';
    const lightColourI = Object.assign(document.createElement('input'), { type: 'color', value: '#ffffff' });
    lightColourI.oninput = () => { sceneLight.color.set(lightColourI.value); };
    lightColourL.append(lightColourI);
    const lightLuxL = document.createElement('label'); lightLuxL.textContent = 'Light lux ';
    const lightLuxI = Object.assign(document.createElement('input'), { type: 'range', min: 0, max: 10, step: 0.1, value: 2 });
    lightLuxI.oninput = () => { sceneLight.intensity = +lightLuxI.value; };
    lightLuxL.append(lightLuxI);
    rpBody.append(lightColourL, lightLuxL);
    // colouring group
    rpBody.append(Object.assign(document.createElement('div'), { textContent: 'Colouring', style: 'font-weight:bold;margin-top:6px' }));
    const skinColourL = document.createElement('label'); skinColourL.textContent = 'Skin ';
    const skinColourI = Object.assign(document.createElement('input'), { type: 'color', value: '#c99a76' });
    skinColourI.oninput = () => {
      const hex = skinColourI.value;
      let nearest = 'medium', best = Infinity;
      const SK = { light: [0.88,0.7,0.6], medium: [0.8,0.58,0.45], tan: [0.66,0.46,0.33], dark: [0.38,0.25,0.18] };
      const c = new THREE.Color(hex);
      for (const [k, v] of Object.entries(SK)) { const d = (c.r-v[0])**2+(c.g-v[1])**2+(c.b-v[2])**2; if (d < best) { best = d; nearest = k; } }
      lab.figs.forEach((f) => (f.setLooks({ ...(f.looks ?? {}), skin: nearest })));
    };
    skinColourL.append(skinColourI);
    const hairColourL = document.createElement('label'); hairColourL.textContent = 'Hair ';
    const hairColourI = Object.assign(document.createElement('input'), { type: 'color', value: '#3b2a1a' });
    hairColourI.oninput = () => {
      lab.figs.forEach((f) => {
        f.setLooks({ ...(f.looks ?? {}), hairColour: hairColourI.value });
      });
    };
    hairColourL.append(hairColourI);
    const retinaColourL = document.createElement('label'); retinaColourL.textContent = 'Retina ';
    const retinaColourI = Object.assign(document.createElement('input'), { type: 'color', value: '#5a3a1e' });
    retinaColourI.oninput = () => {
      lab.figs.forEach((f) => {
        f.setLooks({ ...(f.looks ?? {}), face: { ...(f.looks?.face ?? {}), iris: retinaColourI.value } });
      });
    };
    retinaColourL.append(retinaColourI);
    const lipstickColourL = document.createElement('label'); lipstickColourL.textContent = 'Lipstick ';
    const lipstickColourI = Object.assign(document.createElement('input'), { type: 'color', value: '#c06060' });
    lipstickColourI.oninput = () => {
      lab.figs.forEach((f) => {
        f.setLooks({ ...(f.looks ?? {}), face: { ...(f.looks?.face ?? {}), lips: lipstickColourI.value } });
      });
    };
    lipstickColourL.append(lipstickColourI);
    rpBody.append(skinColourL, hairColourL, retinaColourL, lipstickColourL);
  } else if (rpActive === 'actions') {
    rpBody.append(ed);
    const sp = document.createElement('button'); sp.textContent = 'speak'; sp.style.cssText = 'margin:2px'; sp.onclick = () => (sayDialog.style.display = 'block'); rpBody.append(sp);
    const stb = document.createElement('button'); stb.textContent = 'strands'; stb.style.cssText = 'margin:2px'; stb.onclick = () => lab.strands.open(); rpBody.append(stb);
    const ne = document.createElement('button');
    ne.textContent = 'new emotion';
    ne.dataset.id = 'faceEmotions';
    ne.style.cssText = 'margin:2px';
    ne.onclick = () => { emoDialog.style.display = 'block'; emoDialog.append(emo.panel()); emo.show(true); };
    rpBody.append(ne);
    rpBody.append(Object.assign(document.createElement('div'), { textContent: 'Click a marker in the view to move it', style: 'font-size:12px;color:#aaa;margin:4px 0' }));
    if (headCloth?.box) rpBody.append(headCloth.box);
  }
}
drawRightPane();
if (qs.get('emote') === '1') {
  if (qs.get('emotion')) emo.select(qs.get('emotion'));
  if (qs.get('emoteMode')) emo.mode(qs.get('emoteMode'));
  rpActive = 'emotions';
  drawRightPane();
  emo.show(true);
}
// (the frame's readout in the top right corner, as the main page's: FPS, ms, triangles, draw calls; FEAT-293)
const perf = new PerfReadout();
if (qs.get('ui') === '0') bar.style.display = info.style.display = perf.el.style.display = 'none';
const clock = new THREE.Timer(); // (THREE.Clock: deprecated in r183)
let frames = 0, fpsT = performance.now(), fps = 0;
renderer.compileAsync(scene, camera).then(() => (lab.times.compiled = Math.round(performance.now() - lab.times.t0)));
function tick() {
  clock.update();
  const raw = clock.getDelta();
  const dt = Math.min(0.05, raw);
  if (qs.get('still') !== '1' || frames < 3 || (frames < 120 && lab.figs.some((f) => f.headModelNow() === 'ict' && !f.ictOn))) for (const f of lab.figs) f.update(dt);
  applyManual();
  if (wetNow.v > 0) (dryWet(dt), frames % 15 === 0 && (wetI.value = wetNow.v));
  bodyWet.step(dt, innerHeight / (2 * Math.tan((camera.fov * Math.PI) / 360)));
  for (const f of lab.figs) f.mh?.update();
  headCloth.update(dt);
  frame();
  renderer.render(scene, camera);
  perf.update(raw, renderer);
  if (++frames === 4) lab.ready = true;
  if (frames % 30 === 0) {
    const now = performance.now();
    fps = Math.round((30 * 1000) / Math.max(1, now - fpsT));
    fpsT = now;
  }
  if (frames % 30 === 0) info.textContent = `${fps} fps · ${who} · ${fig.ictOn ? 'ICT head' : 'sculpted head'} · ${fig.face.expr} · level ${fig.faceLevel} · eye ${fig.face.G[3]} · teeth ${(fig.mat?.userData?.garment?.uTE?.value?.[135] ?? 0).toFixed(2)} · jaw ${fig.face.A[0].toFixed(2)} lid ${fig.face.A[1].toFixed(2)} · sculpt ${lab.times.sculpt} ms`;
  requestAnimationFrame(tick);
}
tick();
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
});