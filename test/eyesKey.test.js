// WP-EYES2 (FEAT-494 point 6): the key light on the eye. The sclera's scattering, the iris's caustic (a crescent on the far
// side from the light, growing with grazing light), the lid's band and the lashes' shadow, the light at his eyes in shadow
// (the voxel world toward the sun and up, a helmet's brim: a face indoors dilates), the key's uniforms by the tier, the chunks
// in the figure's program and MakeHuman's eye, and WebGPU's port.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { EYE_RULES } from '../src/operator/eyeLife.js';
import { eyeLuxAt, stepEyes, keyLightOf, openToward, eyeShadow, EYE_VIEW } from '../src/operator/eyeAim.js';
import { scleraScatter, irisCaustic, lidBand, lashShadow, EYE_KEY_GLSL, EYE_KEY_SHADOW_HOOK, EYE_SPLICES, eyeUniforms } from '../src/operator/eyeShade.js';
import { makeOperatorMaterial } from '../src/operator/shader.js';
import { mhEyeShader } from '../src/operator/skinA6.js';
import { patchShader } from '../src/render/shaderPatch.js';
import { matUnique } from '../src/render/materials.js';
import { LIVE } from '../src/render/quality.js';
import { readFileSync } from 'node:fs';

const K = EYE_RULES.key, SH = EYE_RULES.shadow;

test('the caustic: a bright crescent on the iris\'s side away from the light, the near side darker, growing with grazing light', () => {
  const far = irisCaustic(1, 0.75, 0.8, 0.2), near = irisCaustic(-1, 0.75, 0.8, 0.2);
  assert.ok(far.bright > 0.3, `far side ${far.bright}`);
  assert.equal(near.bright, 0, 'none on the near side');
  assert.ok(near.dark > 0 && far.dark === 0, 'the near side darker');
  // (grazing: s the light's sine to the normal; frontal light no crescent)
  assert.ok(irisCaustic(1, 0.75, 0.1, 0.99).bright < 1e-6, 'frontal: none');
  let last = -1;
  for (const s of [0.3, 0.5, 0.7, 0.85]) {
    const b = irisCaustic(1, 0.75, s, Math.sqrt(1 - s * s)).bright;
    assert.ok(b > last, `grows with grazing: s ${s} → ${b}`);
    last = b;
  }
  // (wider as it grazes: off the far side's middle (far .6) a larger share of its peak)
  const share = (s) => irisCaustic(0.6, 0.75, s, 0.3).bright / irisCaustic(1, 0.75, s, 0.3).bright;
  assert.ok(share(0.9) > share(0.5), 'the crescent widens');
  // (the iris's outer part, not the pupil; none past the iris onto the white)
  assert.ok(irisCaustic(1, 0.2, 0.8, 0.2).bright < 1e-6 && irisCaustic(1, 1.15, 0.8, 0.2).bright < 1e-6);
  // (light from behind the eye: none)
  assert.equal(irisCaustic(1, 0.75, 0.8, -0.6).bright, 0);
  // (the fibres catch it)
  assert.ok(irisCaustic(1, 0.75, 0.8, 0.2, 0.8).bright > irisCaustic(1, 0.75, 0.8, 0.2, 0.3).bright);
});

test('the sclera\'s scattering: warm pink, the wrapped light past the terminator, none where lit square on', () => {
  const S = K.scatter;
  assert.ok(S.color[0] >= S.color[1] && S.color[1] >= S.color[2], 'warm: red over green over blue');
  const t = scleraScatter(0), lit = scleraScatter(1), back = scleraScatter(-1);
  assert.ok(t[0] > 0.1 && t[0] > t[2], `at the terminator ${t}`);
  assert.ok(lit.every((v) => Math.abs(v) < 1e-9), 'none where lit square on');
  assert.ok(back.every((v) => v === 0), 'none on the far side');
  assert.ok(scleraScatter(-0.2)[0] > 0, 'a little past the terminator');
  // (the shader's numbers are the rules')
  const c = S.color.map((v) => v * S.amount);
  assert.ok(EYE_KEY_GLSL.includes(`(nl+${String(S.wrap).replace(/^0/, '')})`), 'the wrap');
  assert.ok(EYE_KEY_GLSL.includes(String(+c[1].toFixed(3)).replace(/^0/, '')), 'the colour');
  // (the veins under the surface on the close eye: wider, fainter; the limbus greyer)
  const fn = EYE_SPLICES.fn.map((s) => s[1]).join('\n');
  assert.ok(fn.includes(`uA6.y>1.5?${String(S.veinSoft)}:1.`) && fn.includes(`uA6.y>1.5?${String(S.veinFade).replace(/^0/, '')}:1.`));
  assert.ok(S.limbus.every((v) => v < 1) && S.limbus[2] >= S.limbus[0], 'greyer, a little bluer');
});

test('the lid\'s band follows its openness; the lashes\' shadow under its edge when the key is above', () => {
  assert.ok(lidBand(0) === 0.22 && lidBand(0.5) > lidBand(0) && lidBand(1) > lidBand(0.5), 'wider as it closes');
  assert.equal(lidBand(-0.5), lidBand(0), 'a wide eye: the open band');
  assert.equal(lashShadow(0.1, 0), 0, 'the key level or below: none');
  const at = (e) => {
    let best = 0, bi = 0;
    for (let b = 0; b < 0.4; b += 0.002) if (lashShadow(b, e) > best) (best = lashShadow(b, e)), (bi = b);
    return [bi, best];
  };
  const [lo, lv] = at(0.3), [hi, hv] = at(0.9);
  assert.ok(lv > 0 && hv >= lv, 'darker as the key is higher (to its full)');
  assert.ok(hi < lo, 'higher key: the shadow nearer the lid\'s edge');
  const frag = EYE_SPLICES.frag.map((s) => s[1]).join('\n');
  assert.ok(frag.includes(`float lb=.22*(1.+${String(K.lid.widen).replace(/^0/, '')}*clamp(ld,0.,1.))`), 'the band by the lid (ld)');
  assert.ok(frag.includes('uEyK.w') && frag.includes('eyKeySh()') && frag.includes(`sin(u*${K.lash.freq}.)`), 'the lashes by the key, striped');
});

test('the light at his eyes in shadow: a solid toward the sun hides it, the sky by two rays, a helmet\'s brim; open: all of it', () => {
  const p = new THREE.Vector3(0, 1.6, 0), n = new THREE.Vector3(0, 0, 1), up = new THREE.Vector3(0, 1, 0);
  assert.equal(openToward(null, p, up), 1, 'no world: open');
  const roof = (x, y, z) => y > 3 && y < 3.3;
  roof.step = 0.1;
  assert.equal(openToward(roof, p, up), 0);
  assert.equal(openToward(roof, p, new THREE.Vector3(1, 0, 0)), 1);
  const sunDir = new THREE.Vector3(0.3, 0.8, 0.5).normalize();
  const o = eyeShadow(roof, p, n, sunDir);
  assert.equal(o.sun, SH.sunHidden);
  assert.ok(Math.abs(o.sky - SH.skyHidden) < 1e-9, 'both sky rays met the roof');
  assert.deepEqual(eyeShadow(() => false, p, n, sunDir), { sun: 1, sky: 1 });
  assert.deepEqual(eyeShadow(null, p, n, sunDir), { sun: 1, sky: 1 });
  // (a thin wall of the world's voxel between the steps: found at the world's step)
  const wall = (x, y, z) => x > 2 && x < 2.1;
  wall.step = 0.1;
  assert.equal(openToward(wall, p, new THREE.Vector3(1, 0, 0)), 0);
  // (eyeLuxAt: the key hidden, the sky's less)
  const sc = new THREE.Scene();
  const sun = new THREE.DirectionalLight(0xffffff, 2);
  sun.position.copy(sunDir).multiplyScalar(10);
  sc.add(sun, new THREE.HemisphereLight(0xffffff, 0x444444, 0.6));
  sc.updateMatrixWorld(true);
  const out = {};
  const open = eyeLuxAt(sc, p, n, { key: sun, sun: 1, sky: 1 }, out);
  assert.ok(out.key > 0 && out.key < out.all);
  const hid = eyeLuxAt(sc, p, n, { key: sun, sun: SH.sunHidden, sky: SH.skyHidden });
  assert.ok(hid < open * 0.2, `indoors ${hid} vs ${open}`);
  assert.equal(eyeLuxAt(sc, p, n), open, 'no shade: as before');
  const k = keyLightOf(sc);
  assert.equal(k.light, sun);
  assert.ok(k.dir.distanceTo(sunDir) < 1e-6);
});

/** A figure on a scene with a sun (a test's: rig.js OperatorFigure's parts the eyes read). */
function figure(extra = {}) {
  const m = makeOperatorMaterial();
  const head = new THREE.Bone();
  head.position.set(0, 1.6, 0);
  const group = new THREE.Group();
  group.add(head);
  const sc = new THREE.Scene();
  sc.add(group);
  const sun = new THREE.DirectionalLight(0xfff2e0, 3);
  sun.position.set(2, 8, 6);
  sc.add(sun, new THREE.HemisphereLight(0xbfd8ff, 0x403020, 0.5));
  sc.updateMatrixWorld(true);
  return { mat: m, bones: { head }, group, face: { eyes: true, ew: {} }, looks: { face: {} }, ...extra };
}
const settle = (fig, n = 80) => {
  for (let i = 0; i < n; i++) stepEyes(fig, 0.1, 2, new THREE.Vector3(), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0));
  return fig.eyeLife.mm;
};

test('the pupil wider when his face is in shadow: indoors (the voxel world over him), under a helmet\'s brim', () => {
  EYE_VIEW.solid = null;
  const out = settle(figure());
  const house = (x, y, z) => y > 3 && y < 3.4; // (a roof over him)
  house.step = 0.2;
  EYE_VIEW.solid = house;
  const inside = settle(figure());
  EYE_VIEW.solid = null;
  assert.ok(inside > out + 0.6, `indoors ${inside} mm, outside ${out} mm`);
  const helm = settle(figure({ parts: { helmet: { visible: true } } }));
  assert.ok(helm > out + 0.05, `a helmet's brim with the sun high (the sky still bright: a little): ${helm} vs ${out}`);
  const hat = settle(figure({ eyeBrim: 0.8 }));
  assert.ok(hat > helm, 'a wider brim: wider still');
});

test('the key light\'s uniforms: its way, its elevation, its colour by what reaches him and its share; off far out and on low', () => {
  EYE_VIEW.solid = null;
  const fig = figure();
  settle(fig, 2);
  const U = fig.mat.userData;
  const [kx, ky, kz, ke] = U.uEyK.value, [r, g, b, share] = U.uEyC.value;
  const d = new THREE.Vector3(2, 8, 6).normalize();
  assert.ok(Math.abs(kx - d.x) + Math.abs(ky - d.y) + Math.abs(kz - d.z) < 1e-6, 'toward the sun (world)');
  assert.ok(ke > 0.5 && ke <= 1, `above and in front: ${ke}`);
  assert.ok(r > b && r > 0.5, `warm sun × intensity / pi: ${r} ${g} ${b}`);
  assert.ok(share > 0.5 && share < 1, `the sun's share ${share}`);
  // (in shadow: its colour × what reaches him)
  const fig2 = figure();
  const roof = (x, y, z) => y > 3 && y < 3.4;
  EYE_VIEW.solid = roof;
  settle(fig2, 2);
  EYE_VIEW.solid = null;
  assert.ok(fig2.mat.userData.uEyC.value[0] < r * 0.1, 'the key hidden: hardly any');
  // (far out: off)
  stepEyes(fig, 0.1, 1, new THREE.Vector3(), new THREE.Vector3(0, 0, 1));
  assert.equal(U.uEyC.value[3], 0);
  // (a tier without it: off)
  const was = LIVE.name;
  LIVE.name = 'low';
  try {
    assert.ok(!K.tiers.includes('low'));
    settle(fig, 1);
    assert.equal(U.uEyC.value[3], 0);
  } finally {
    LIVE.name = was;
  }
  assert.ok(K.tiers.includes('high') && K.tiers.includes('ultra'));
  const u = eyeUniforms();
  assert.deepEqual([...u.uEyC.value], [0, 0, 0, 0], 'off till bound');
});

test('the chunks: the key light in the figure\'s program (the eye\'s own branch), the hook for the close shadow, MakeHuman\'s eye too', () => {
  const m = makeOperatorMaterial();
  const L = THREE.ShaderLib.physical;
  const sh = { uniforms: THREE.UniformsUtils.clone(L.uniforms), vertexShader: L.vertexShader, fragmentShader: L.fragmentShader };
  m.onBeforeCompile(sh, {});
  const fs = sh.fragmentShader;
  for (const k of ['uniform vec4 uEyK;', 'uniform vec4 uEyC;', EYE_KEY_SHADOW_HOOK, 'vec4 eyKeyL(', 'eyT=(Tu*uv.x+Tv*uv.y)/det;', 'vec4 e=eyKeyL(a6N,eyT,', 'eyF=fib-.5*crypt;', 'float lb=.22*'])
    assert.ok(fs.includes(k), k);
  assert.ok(fs.indexOf('vec4 eyKeyL(') < fs.indexOf('void eyAfter('), 'before its use');
  // (the hook once: WP-FACELIGHT's splice replaces it)
  assert.equal(fs.split(EYE_KEY_SHADOW_HOOK).length, 2);
  for (const k of ['uEyK', 'uEyC']) assert.ok(sh.uniforms[k], k);
  // (MakeHuman's eye)
  const map = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  const mat = matUnique('organic', { map, color: '#ffffff', rough: 0.15, metal: 0, vary: 0, settle: 0 });
  const uEyK = { value: [0, 1, 0, 0] }, uEyC = { value: [1, 1, 1, 0.5] };
  patchShader(mat, 'mhEye:a6:key', (s) => {
    mhEyeShader(s);
    Object.assign(s.uniforms, { uEyK, uEyC });
  });
  const ML = THREE.ShaderLib[mat.type === 'MeshPhysicalMaterial' ? 'physical' : 'standard'];
  const s2 = { uniforms: THREE.UniformsUtils.clone(ML.uniforms), vertexShader: ML.vertexShader, fragmentShader: ML.fragmentShader };
  mat.onBeforeCompile(s2, {});
  for (const k of ['vec4 eyKeyL(', 'a6T=(Tu*(vMapUv-mid).x', 'eyKeyL(a6Nv,a6T,a6Er,.5)', 'totalEmissiveRadiance+=a6KE;']) assert.ok(s2.fragmentShader.includes(k), k);
  assert.match(readFileSync(new URL('../src/operator/mhEyesTeeth.js', import.meta.url), 'utf8'), /\['uEyK', 'uEyC'\]/, 'the figure\'s uniforms on the eye');
});
