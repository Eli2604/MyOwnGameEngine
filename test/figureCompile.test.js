// The figure's program compiled in less time (WP-FIGCOMPILE, FEAT-372): the lead's timing on ANGLE/D3D11 (a Radeon 780M) had
// the figure's one physical program ~82 s in its link, behind the Rig's stand-ins. Here it is compiled as the Rig compiles
// it (the studio's lights, the point and spot lights' loops, the caustics) without a GPU, and what D3D's compiler (FXC)
// spends its time on counted (test/helpers/programStats.mjs) under src/files/rules/shaderCompile.json figure: no gradient
// operation under a loop or an if (under a loop behind an if, ANGLE's first compile fails and it compiles the whole program
// again; under an if, FXC flattens the branch), no indexed local arrays in the noise, two GGX lobes a light, not three.
// And the changes that keep the look: the same numbers by other means.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { glStandIn, canvasStandIn, preprocess } from './helpers/glStandIn.mjs';
import { programStats, statsLine } from './helpers/programStats.mjs';
import RULES from '../src/files/rules/shaderCompile.json' with { type: 'json' };
import '../src/render/lightLoops.js';
import '../src/render/caustics.js';

const R = RULES.figure;

/** The figure's program as the Rig's studio lights it: { vertex, fragment } (the active texts). */
async function figureProgram() {
  const { makeOperatorMaterial } = await import('../src/operator/shader.js');
  const { gl, sources } = glStandIn();
  const r = new THREE.WebGLRenderer({ canvas: canvasStandIn(), context: gl });
  r.shadowMap.enabled = true;
  const geo = new THREE.BoxGeometry(), n = geo.attributes.position.count;
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(n * 4), 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Float32Array(n * 4).fill(0.25), 4));
  const bone = new THREE.Bone(), mesh = new THREE.SkinnedMesh(geo, makeOperatorMaterial());
  mesh.add(bone);
  mesh.bind(new THREE.Skeleton([bone]));
  // (render/stage.js: the key (shadowed), the fill, the rim; the light rig's slots STUDIO.lights: 6 point, 4 spot, 1 shadowed)
  const S = new THREE.Scene();
  const key = new THREE.DirectionalLight();
  key.castShadow = true;
  S.add(key, new THREE.DirectionalLight(), new THREE.HemisphereLight());
  for (let i = 0; i < 6; i++) S.add(new THREE.PointLight());
  for (let i = 0; i < 4; i++) {
    const s = new THREE.SpotLight();
    s.castShadow = i === 0;
    S.add(s);
  }
  S.add(mesh);
  r.compile(S, new THREE.PerspectiveCamera());
  return { vertex: preprocess(sources[0].src), fragment: unmacro(preprocess(sources[1].src)) };
}

/**
 * (WP-FACELIGHT) The directional shadow's line as the driver's preprocessor writes it out on the stage (no sun lights: three's
 * getShadow; render/shadowCascades.js DIR_SHADOW and FIG_SHADOW), so the stats count the calls the macros hide.
 */
function unmacro(src) {
  return src.replace(
    /FIG_SHADOW\( (\d+), DIR_SHADOW\( \d+, ([^,]+), (\w+), ([^)]+?\]) \) \)/g,
    (_, k, map, ds, coord) => `${/float figShadow\(/.test(src) ? 'figShadow( ' + k + ', ' : '( '}getShadow( ${map}, ${ds}.shadowMapSize, ${ds}.shadowIntensity, ${ds}.shadowBias, ${ds}.shadowRadius, ${coord} ) )`,
  );
}

test("the figure's program as the Rig compiles it: no gradient under a loop or an if, its inlined size under the rules' ceiling", async () => {
  const { vertex, fragment } = await figureProgram();
  const f = programStats(fragment), v = programStats(vertex);
  console.log(`# fragment: ${statsLine(f)}`);
  console.log(`# vertex: ${statsLine(v)}`);
  console.log('# before WP-FIGCOMPILE: fragment 94 332 chars, inlined 174 729, calls 984, gradient ops 47, under a loop 3, ifs around a gradient 19, local arrays 121');
  assert.equal(f.gradientLoops, R.maxGradientLoops, `gradient operations under a loop:\n${f.gradientLoopsAt.join('\n')}`);
  assert.ok(f.gradientIfs <= R.maxGradientIfs, `${f.gradientIfs} ifs around a gradient operation`);
  assert.ok(f.localArrays <= R.maxLocalArrays, `${f.localArrays} local arrays`);
  assert.ok(f.chars <= R.maxFragmentChars, `the fragment's text ${f.chars}`);
  assert.ok(f.inlined <= R.maxInlined, `the fragment inlined ${f.inlined}`);
  const re = f.perFunction.get('RE_Direct_Physical');
  // (WP-OPCOMPILE2: the point lights' loop, the spot lights' loop and one loop for the sun and directional lights with the
  // caustics' mirrored sun, render/lightLoops.js oneDirectCall: three, not one a directional light and two with the caustics;
  // WP-OPCOMPILE3: the three one loop, render/lightLoops.js oneLightLoop)
  assert.equal(re?.uses, 1, 'RE_Direct once: every light in one loop');
  const body = fragment.slice(fragment.indexOf('void RE_Direct_Physical('));
  const own = body.slice(0, body.indexOf('\n}') + 2);
  assert.equal((own.match(/\bBRDF_GGX\s*\(/g) ?? []).length, R.ggxPerLight, 'two lobes a light at most, the first lobe the single lobe\'s call');
  // (the reads that were behind a branch: at their one level, or by their gradients)
  assert.match(fragment, /textureLod\(uPreInt,/);
  assert.match(fragment, /textureGrad\(uTatTex,/);
  // (WP-OPCOMPILE3: three's five PCF taps one loop of them, operator/shader.js figureShadows)
  assert.match(fragment, /for \( int opT = 0; opT < 5 \+ uLightLoop0; opT \+\+ \) shadow \+= textureLod\( shadowMap, vec3\( shadowCoord\.xy \+ vogelDiskSample\( opT, 5, phi \)/);
});

// (the GLSL's h31 and the two forms of its value noise, in doubles)
const fract = (x) => x - Math.floor(x);
const h31 = (p) => {
  const q = p.map((x) => fract(x * 0.3183099 + 0.1) * 17);
  return fract(q[0] * q[1] * q[2] * (q[0] + q[1] + q[2]));
};
const mix = (a, b, t) => a * (1 - t) + b * t;
function vnArray(x) {
  const i = x.map(Math.floor), f = x.map((v) => fract(v)).map((t) => t * t * (3 - 2 * t));
  const c = [];
  for (let k = 0; k < 8; k++) c[k] = h31([i[0] + (k & 1), i[1] + ((k >> 1) & 1), i[2] + (k >> 2)]);
  return mix(mix(mix(c[0], c[1], f[0]), mix(c[2], c[3], f[0]), f[1]), mix(mix(c[4], c[5], f[0]), mix(c[6], c[7], f[0]), f[1]), f[2]);
}
function vnSum(x) {
  const i = x.map(Math.floor), f = x.map((v) => fract(v)).map((t) => t * t * (3 - 2 * t));
  let s = 0;
  for (let k = 0; k < 8; k++) {
    const o = [k & 1, (k >> 1) & 1, k >> 2], w = o.map((b, j) => mix(1 - f[j], f[j], b));
    s += w[0] * w[1] * w[2] * h31([i[0] + o[0], i[1] + o[1], i[2] + o[2]]);
  }
  return s;
}

test('the value noise: each corner by its trilinear weight is the nested mixes\' value (no local array)', () => {
  let seed = 7, worst = 0;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 40 - 20;
  for (let n = 0; n < 2000; n++) {
    const p = [rnd(), rnd(), rnd()];
    worst = Math.max(worst, Math.abs(vnArray(p) - vnSum(p)));
  }
  assert.ok(worst < 1e-12, `the two forms differ by ${worst}`);
});

test("the lash card's edge: su's fwidth by the chain rule from vUV's is the pixel's own to first order", () => {
  // (garment.js: su of the card's u and t; a pixel's step in vUV of dx, dy)
  const K = 46 * (1 + 0.6 * 0.3);
  const su = (u, t) => (u + (0.05 * u + 0.02) * t * t) * K;
  for (const [u, t] of [[0.2, 0.3], [1.1, 0.7], [1.9, 0.05]]) {
    const dx = [3e-4, 1e-4], dy = [-1e-4, 2.5e-4];
    const fw = Math.abs(su(u + dx[0], t + dx[1]) - su(u, t)) + Math.abs(su(u + dy[0], t + dy[1]) - su(u, t));
    const sg = [(1 + 0.05 * t * t) * K, 2 * t * (0.05 * u + 0.02) * K];
    const chain = Math.abs(sg[0] * dx[0] + sg[1] * dx[1]) + Math.abs(sg[0] * dy[0] + sg[1] * dy[1]);
    assert.ok(Math.abs(chain - fw) / fw < 1e-3, `at u ${u}, t ${t}: ${chain} against ${fw}`);
  }
});

test("the tattoo's read by its gradients: the box's turn of vObj's, as the implicit read's (the map's uv is affine in vObj)", () => {
  const M = new THREE.Matrix4().compose(new THREE.Vector3(0.1, -0.9, 0.05), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.3, 1.1, -0.4)), new THREE.Vector3(7, 9, 5));
  const uv = (p, i) => {
    const q = p.clone().applyMatrix4(M);
    return [(q.x + 0.5 + i) * 0.25, q.y + 0.5];
  };
  const p = new THREE.Vector3(0.2, 1.0, 0.04), d = new THREE.Vector3(2e-4, -1e-4, 3e-4);
  const a = uv(p, 2), b = uv(p.clone().add(d), 2);
  const g = d.clone().applyMatrix3(new THREE.Matrix3().setFromMatrix4(M));
  assert.ok(Math.abs(b[0] - a[0] - g.x * 0.25) < 1e-9 && Math.abs(b[1] - a[1] - g.y) < 1e-9);
});
