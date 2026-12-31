// FEAT-348 (WP-EYES2): the eyes. The pupil by the light and the focus, the vergence and a lazy eye, tiredness, the iris by
// seed, the light at the eye from the scene's lights, the chunks spliced into the operator program and MakeHuman's eye.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { EYE_RULES, pupilMm, nearPupil, pupilStep, vergence, eyeAim, lazyOf, tiredOf, irisOfSeed, EyeLife } from '../src/operator/eyeLife.js';
import { eyeLuxAt, EYE_VIEW, stepEyes, eyeProbeWanted, bindEyeProbe } from '../src/operator/eyeAim.js';
import { EYE_ENV, EYE_SPLICES, linHex } from '../src/operator/eyeShade.js';
import { makeOperatorMaterial, makeOperatorHeadMaterial } from '../src/operator/shader.js';
import { mhEyeShader } from '../src/operator/skinA6.js';
import { eyeVertices } from '../src/operator/mhEyesTeeth.js';
import { FACE_FIELDS, normalizeFace } from '../src/sim/faceSculpt.js';
import { EXPRESSIONS, lifeOf } from '../src/operator/faceAnim.js';
import { faceView } from '../src/operator/faceAnim.js';
import { patchShader } from '../src/render/shaderPatch.js';
import { matUnique } from '../src/render/materials.js';
import { Reflections } from '../src/render/reflections.js';

const P = EYE_RULES.pupil;

test('the pupil by the light: about 2 mm in sunlight, about 7 to 8 in the dark, wider as it darkens', () => {
  assert.ok(pupilMm(100000) < 2.4, `sunlight ${pupilMm(100000)}`);
  assert.ok(pupilMm(0.05) > 6.8, `night ${pupilMm(0.05)}`);
  assert.ok(pupilMm(0) <= P.max && pupilMm(1e9) >= P.min, 'within its range');
  let last = 0;
  for (const lux of [1e5, 1e4, 1000, 100, 10, 1, 0.1, 0.01]) {
    const d = pupilMm(lux);
    assert.ok(d > last, `${lux} lx: ${d}`);
    last = d;
  }
  // (a room's light: between)
  assert.ok(pupilMm(300) > 3 && pupilMm(300) < 4.5, `room ${pupilMm(300)}`);
});

test('constriction is faster than dilation; the near response narrows it', () => {
  const dt = 0.2;
  const down = 6 - pupilStep(6, 2, dt), up = pupilStep(2, 6, dt) - 2;
  assert.ok(down > 2 * up, `constrict ${down} dilate ${up}`);
  assert.equal(nearPupil(10), 0);
  assert.ok(Math.abs(nearPupil(0.1) - P.near.mm) < 1e-9);
  assert.ok(nearPupil(0.5) > 0 && nearPupil(0.5) < P.near.mm);
  const E = new EyeLife();
  for (let i = 0; i < 200; i++) E.step(0.05, { lux: 300, focus: 5 });
  const far = E.mm;
  for (let i = 0; i < 200; i++) E.step(0.05, { lux: 300, focus: 0.3 });
  assert.ok(E.mm < far - 0.5, `near ${E.mm} far ${far}`);
  for (let i = 0; i < 200; i++) E.step(0.05, { lux: 80000, focus: 5 });
  assert.ok(E.mm < 2.5, `bright ${E.mm}`);
  assert.equal(E.P[0], E.mm, 'the uniform carries the mm');
});

test('the eyes converge on a near point; a lazy eye keeps its offset through any gaze', () => {
  assert.ok(vergence(0.3) > vergence(3) && vergence(100) < 0.001);
  assert.ok(vergence(0.001) <= EYE_RULES.aim.max);
  const a = eyeAim(0.05, null);
  assert.ok(a[0] < 0 && a[2] > 0, 'his left eye to his right, his right to his left');
  const L = lazyOf({ lazyX: 1, lazyLeft: 1 });
  assert.deepEqual(L, { left: true, x: 1, y: 0 });
  const b = eyeAim(0, L);
  assert.ok(Math.abs(b[0] - EYE_RULES.aim.lazy.x) < 1e-9 && b[2] === 0, 'his left eye out (to his left)');
  const R = eyeAim(0, lazyOf({ lazyX: 1, lazyY: -0.5 }));
  assert.ok(R[2] < 0 && R[3] < 0 && R[0] === 0, 'his right eye out (to his right) and down');
  assert.equal(lazyOf({}), null);
  // (the offsets are over the shared gaze: the same whatever the gaze; the shader adds uFG.xy to them)
  const E = new EyeLife();
  E.step(0.1, { lazy: L, focus: 100 });
  assert.ok(E.aim[0] > 0.25, 'kept in the EyeLife');
  // (the sculpt keeps the sliders)
  assert.ok(FACE_FIELDS.lazyX && FACE_FIELDS.lazyY && FACE_FIELDS.lazyLeft);
  assert.deepEqual(normalizeFace({ lazyX: 0.5, lazyLeft: 1 }), { lazyX: 0.5, lazyLeft: 1 });
});

test('tiredness: an agent\'s fatigue or stamina, a face state; crying its own input', () => {
  assert.equal(tiredOf({ fatigue: 0.7 }), 0.7);
  assert.equal(tiredOf({ exhausted: true }), 1);
  assert.ok(Math.abs(tiredOf({ stamina: 0 }) - EYE_RULES.tired.staminaK) < 1e-9);
  assert.equal(tiredOf({}), 0);
  assert.equal(lifeOf({ fatigue: 0.4 }).tired, 0.4);
  assert.ok(EXPRESSIONS.tired && EXPRESSIONS.tired.lid > 0.2, 'the tired face state, lids heavy');
  const E = new EyeLife();
  for (let i = 0; i < 100; i++) E.step(0.1, { tired: 1, cryRed: 0.5 });
  assert.ok(E.P[1] > 0.95 && E.P[2] === 0.5);
});

test('the iris by seed: the palette\'s bins (brown first, so a dark skin\'s seed below .25 is brown); all of them reachable', () => {
  const S = EYE_RULES.iris.seed;
  assert.ok(Math.abs(S.reduce((a, b) => a + b.w, 0) - 1) < 1e-9, 'the weights sum to 1');
  for (let w = 0; w < 0.25; w += 0.01) assert.ok(['dark', 'brown'].includes(irisOfSeed(w).name), `${w}`);
  const seen = new Set();
  for (let w = 0; w < 1; w += 0.005) seen.add(irisOfSeed(w).name);
  for (const n of ['brown', 'blue', 'green', 'hazel', 'grey']) assert.ok(seen.has(n), n);
  assert.deepEqual(linHex('#ffffff'), [1, 1, 1]);
});

test('the light at the eye: the sun on his face, less from behind, lamps by 1/d², the view\'s exposure', () => {
  const sc = new THREE.Scene();
  const sun = new THREE.DirectionalLight(0xffffff, 2.4);
  sun.position.set(0, 0, 10);
  sc.add(sun, sun.target);
  sc.updateMatrixWorld(true);
  const p = new THREE.Vector3(), front = new THREE.Vector3(0, 0, 1), back = new THREE.Vector3(0, 0, -1);
  const lit = eyeLuxAt(sc, p, front);
  assert.ok(lit > 50000, `facing the sun ${lit}`);
  assert.ok(eyeLuxAt(sc, p, back) < lit * 0.05, 'turned away');
  const night = new THREE.Scene();
  const lamp = new THREE.PointLight(0xffffff, 5, 20);
  lamp.position.set(0, 0, 1);
  night.add(lamp);
  night.updateMatrixWorld(true);
  const near = eyeLuxAt(night, p, front);
  lamp.position.set(0, 0, 4);
  night.updateMatrixWorld(true);
  // (the scan is cached: a fresh scene for the moved lamp's reading is not needed, its position is read each time)
  const far = eyeLuxAt(night, p, front);
  assert.ok(near > 10 * far, `1/d²: ${near} ${far}`);
  EYE_VIEW.exposure = 4;
  assert.ok(eyeLuxAt(night, p, front) > far * 1.5, 'brighter drawn, brighter counted');
  EYE_VIEW.exposure = 1;
  assert.ok(pupilMm(far) > pupilMm(lit) + 2, 'a lamp at night: a wider pupil');
});

test('on a figure: his material\'s uniforms bound to his EyeLife; nothing driven further out but a lazy eye', () => {
  const m = makeOperatorMaterial();
  const h = makeOperatorHeadMaterial(m);
  assert.equal(h.userData.U.uEyA, m.userData.U.uEyA, 'the ICT head shares his eyes\' uniforms');
  assert.equal(m.userData.uEyeEnv, EYE_ENV, 'the probe shared');
  const head = new THREE.Bone();
  const group = new THREE.Group();
  group.add(head);
  const sc = new THREE.Scene();
  sc.add(group);
  const sun = new THREE.DirectionalLight(0xffffff, 2.4);
  sun.position.set(0, 1, 10);
  sc.add(sun);
  sc.updateMatrixWorld(true);
  const fig = { mat: m, bones: { head }, group, face: { eyes: true, ew: {} }, looks: { face: { lazyX: -1 } }, lookTarget: new THREE.Vector3(0, 0, 0.4) };
  stepEyes(fig, 0.1, 0, new THREE.Vector3(), new THREE.Vector3(0, 0, 1));
  assert.equal(m.userData.uEyA.value, fig.eyeLife.aim);
  assert.ok(fig.eyeLife.aim[2] > 0, 'his right eye in (esotropia) far off too');
  assert.equal(fig.eyeLife.mm, P.base, 'no light read far off');
  for (let i = 0; i < 50; i++) stepEyes(fig, 0.1, 2, new THREE.Vector3(), new THREE.Vector3(0, 0, 1));
  assert.ok(fig.eyeLife.mm < 3, `in the sun: ${fig.eyeLife.mm}`);
  assert.ok(fig.eyeLife.verg > 0.05, 'converged on the near point');
  fig.face.ew = { tired: 1 };
  for (let i = 0; i < 100; i++) stepEyes(fig, 0.1, 2, new THREE.Vector3(), new THREE.Vector3(0, 0, 1));
  assert.ok(fig.eyeLife.tired > 0.7, 'the tired face state');
});

test('the probe: asked for by a close face on high and ultra, bound for every cornea; the reflections draw it with no mirror', () => {
  bindEyeProbe(null);
  assert.equal(EYE_ENV.value, null);
  const t = new THREE.CubeTexture();
  bindEyeProbe(t);
  assert.equal(EYE_ENV.value, t);
  bindEyeProbe(null);
  assert.equal(typeof eyeProbeWanted(), 'boolean');
  assert.ok(EYE_RULES.reflect.probe.tiers.includes('high') && EYE_RULES.reflect.probe.tiers.includes('ultra'));
  const R = new Reflections(null);
  assert.equal(R.eyesWant, false);
  // (no renderer: nothing drawn, no throw)
  R.eyesWant = true;
  R.frame({ camera: new THREE.PerspectiveCamera(), scene: new THREE.Scene() });
  void faceView;
});

test('the chunks: spliced into the operator program (each eye\'s aim, the pupil, tiredness, the probe, the inner corner, the seed\'s iris)', () => {
  const m = makeOperatorMaterial();
  const L = THREE.ShaderLib.physical;
  const sh = { uniforms: THREE.UniformsUtils.clone(L.uniforms), vertexShader: L.vertexShader, fragmentShader: L.fragmentShader };
  m.onBeforeCompile(sh, {});
  const fs = sh.fragmentShader, vs = sh.vertexShader;
  for (const k of ['uniform samplerCube uEyeEnv;', 'eyIris(uFace2.w)', 'eyPupilK()*(1.+.45*uFX[1].x),.07,.34)', '.4*eyPupilK()', 'vein*(.12+.88*eyRed())', 'eyAfter(er);', 'uFG.xy+(fsx>0.?uEyA.xy:uEyA.zw)', '*eySpO;sEm*=oc*oc;', 'eyCorner(headL(p))', 'textureLod(uEyeEnv,Rw,0.)'])
    assert.ok(fs.includes(k), k);
  assert.ok(vs.includes('uniform vec4 uEyA;') && vs.includes('vec2 eg=uFG.xy+(fsx>0.?uEyA.xy:uEyA.zw)'), 'the eyeball turned per eye');
  assert.ok(vs.indexOf('uniform vec4 uEyA;') < vs.indexOf('vec2 eg=uFG.xy'), 'declared before use');
  assert.ok(fs.indexOf('void eyAfter(') < fs.indexOf('void eyeSurf('), 'the eye\'s functions before the surface');
  for (const k of ['uEyA', 'uEyP', 'uEyeEnv']) assert.ok(sh.uniforms[k], k);
  // (each anchor once: the splices throw otherwise; their count as written)
  assert.equal(EYE_SPLICES.fn.length + EYE_SPLICES.frag.length, 12); // (WP-EYES2: + the fibres' height, the pupil's ruff)
});

test('MakeHuman\'s eye: the pupil remapped by the light, the white reddened, each eye its own aim', () => {
  const map = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  const mat = matUnique('organic', { map, color: '#ffffff', rough: 0.15, metal: 0, vary: 0, settle: 0 });
  const uEyP = { value: [6, 0.5, 0, 0] };
  patchShader(mat, 'mhEye:a6', (sh) => {
    mhEyeShader(sh);
    sh.uniforms.uEyP = uEyP;
  });
  const L = THREE.ShaderLib[mat.type === 'MeshPhysicalMaterial' ? 'physical' : 'standard'];
  const sh = { uniforms: THREE.UniformsUtils.clone(L.uniforms), vertexShader: L.vertexShader, fragmentShader: L.fragmentShader };
  mat.onBeforeCompile(sh, {});
  assert.ok(sh.fragmentShader.includes('uniform vec4 uEyP;') && sh.fragmentShader.includes('a6Uv=mid+(a6Uv-mid)*(r2/r)'));
  assert.equal(sh.uniforms.uEyP, uEyP);
  // (eyeVertices: each eye turned by the gaze plus its own aim)
  const S = { n: 2, side: [0, 1], local: [0, 0, 0.01, 0, 0, 0.01] };
  const C = [[0.03, 0, 0], [-0.03, 0, 0]], A = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
  const o = eyeVertices(S, C, [A, A], [0, 0], undefined, [-0.2, 0, 0.2, 0]);
  assert.ok(o[0] < 0.03 && o[3] > -0.03, 'both turned in');
  const o0 = eyeVertices(S, C, [A, A], [0, 0]);
  assert.ok(Math.abs(o0[0] - 0.03) < 1e-9, 'no aim: as before');
});
