// WP-FACELIGHT (FEAT-494 point 4, FEAT-358): the light on a face. The key's close map round the nearest figure's head
// (render/figureShadow.js, its lookup render/shadowCascades.js FIG_GLSL), GTAO's bent normals on the ambient (WP-FOG2's,
// checked here by tier) and its multi-bounce colour (render/specularOcclusion.js), the stage's studio light set
// (render/stage.js lightSet, src/files/rules/studioLights.json).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { glStandIn, canvasStandIn, preprocess } from './helpers/glStandIn.mjs';
import { QUALITY_LEVELS, QUALITY_PRESETS } from '../src/render/quality.js';
import { FIG, FIG_U, figureFit, pickFigure, figureShadowHead, figureShadowHeads, figureCloseShadow, FigureShadowMap } from '../src/render/figureShadow.js';
import { texelOf } from '../src/render/shadowCascades.js';
import { BENT_PATCH, BOUNCE_RULES, multiBounce, bounceConfig, bentConfig, SO_BLEND_FRAG, installSpecOcc, soFrame } from '../src/render/specularOcclusion.js';
import STUDIO_LIGHTS from '../src/files/rules/studioLights.json' with { type: 'json' };

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const V = (x, y, z) => new THREE.Vector3(x, y, z);

test('the close map by tier: 1024² every frame on ultra, 512² every other frame on high, off below (no target, no pass)', () => {
  const C = Object.fromEntries(QUALITY_LEVELS.map((L) => [L, QUALITY_PRESETS[L].cascades.figure]));
  assert.deepEqual(C.ultra, { on: true, size: 1024, every: 1 });
  assert.deepEqual(C.high, { on: true, size: 512, every: 2 });
  for (const L of ['medium', 'low', 'lowest']) assert.equal(C[L].on, false, L);
  // (a texel of the box round the head: under a millimetre on ultra, under 1.5 on high; the near cascade's 2-5 mm before)
  assert.ok((2 * FIG.radius) / C.ultra.size < 0.001 && (2 * FIG.radius) / C.high.size < 0.0015);
  const M = new FigureShadowMap();
  let drawn = 0;
  const r = { render: () => drawn++, compileAsync: () => Promise.resolve(), shadowMap: {} };
  assert.equal(M.update(r, { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), lightDir: V(0, 1, 0), tier: C.medium }), false);
  assert.equal(drawn, 0);
  assert.equal(M.size, 0, 'no target made');
  assert.equal(FIG_U.uFigShP.value.x, 0, 'the programs skip the lookup');
  // (WebGPU: the node materials keep the key's own map)
  assert.equal(M.update({ ...r, isWebGPURenderer: true }, { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), lightDir: V(0, 1, 0), tier: C.ultra }), false);
});

test('the close map\'s box: round the head, snapped to whole texels in the light\'s frame (no crawl), the nearest head within reach', () => {
  const sd = V(-0.45, 0.68, 0.57).normalize().toArray();
  const F = figureFit([0.3, 1.62, -0.2], sd, 1024);
  assert.ok(Math.abs(F.texel - (2 * FIG.radius) / 1024) < 1e-12 && F.r === FIG.radius);
  const [x, y] = texelOf(F, [0.3, 1.62, -0.2]);
  assert.ok(Math.abs(x - 512) <= 0.5 + 1e-9 && Math.abs(y - 512) <= 0.5 + 1e-9, 'the head in the middle (within half a texel)');
  // (the head and both shoulders, ~0.2 m out and 0.2 m down from the head bone, inside the box from any key)
  for (const [dx, dy] of [[0, 0.22], [0.2, -0.2], [-0.2, -0.2]]) {
    const [u, v] = texelOf(F, [0.3 + dx, 1.62 + dy, -0.2]);
    assert.ok(u > 0 && u < 1024 && v > 0 && v < 1024, `${dx}, ${dy} inside`);
  }
  // (a head moved by a sub-texel keeps the box on whole texels: a fixed point's place in its texel the same)
  const P = [0.31, 1.6, -0.19];
  const f0 = texelOf(F, P);
  for (let k = 1; k < 20; k++) {
    const G = figureFit([0.3 + k * 0.00013, 1.62 - k * 0.00007, -0.2], sd, 1024);
    const f = texelOf(G, P);
    for (const i of [0, 1]) assert.ok(Math.abs(f[i] - f0[i] - Math.round(f[i] - f0[i])) < 1e-6);
  }
  const eye = V(0, 1.6, 1);
  assert.equal(pickFigure([{ c: V(0, 1.6, -9) }], eye), null, 'out of the close rung\'s reach: off');
  const near = { c: V(0.2, 1.6, 0) };
  assert.equal(pickFigure([{ c: V(-1, 1.6, -1) }, near], eye), near, 'the nearest');
  assert.equal(pickFigure([near], eye, 0.5), null, 'the tier\'s close rung nearer than the rules\' range');
});

/** A figure stand-in: a skinned head mesh (its head bone at y), a body that casts, a kit mesh that casts not, under a group. */
function figure(y = 1.6) {
  const g = new THREE.BoxGeometry(0.2, 0.25, 0.22);
  const n = g.attributes.position.count;
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(n * 4), 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Float32Array(n * 4).fill(0.25), 4));
  const root = new THREE.Group();
  const head = new THREE.SkinnedMesh(g, new THREE.MeshStandardMaterial());
  head.castShadow = true;
  const bone = new THREE.Bone();
  bone.name = 'head';
  bone.position.set(0, y, 0);
  root.add(head, bone);
  head.bind(new THREE.Skeleton([bone]));
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.6, 0.25), new THREE.MeshStandardMaterial());
  body.position.set(0, y - 0.45, 0);
  body.castShadow = true;
  const prop = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshStandardMaterial());
  prop.castShadow = false;
  root.add(body, prop);
  return { root, head, body, prop };
}

test('the close map drawn: the nearest figure\'s casting meshes into its own target, their materials put back, the map handed to the programs', async () => {
  const { gl } = glStandIn();
  const R = new THREE.WebGLRenderer({ canvas: canvasStandIn(), context: gl });
  R.shadowMap.enabled = true;
  const S = new THREE.Scene();
  const fig = figure();
  S.add(fig.root);
  figureShadowHead(fig.head, fig.root);
  S.updateMatrixWorld(true);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.05, 100);
  cam.position.set(0, 1.6, 1.2);
  cam.updateMatrixWorld();
  const M = new FigureShadowMap();
  const lightDir = V(-0.45, 0.68, 0.57).normalize();
  const calls = [];
  const render = R.render.bind(R);
  R.render = (o, c) => (calls.push([o, o.material, R.getRenderTarget(), o.children.length]), render(o, c));
  const tier = QUALITY_PRESETS.ultra.cascades.figure;
  // (its depth programs compiled in the background first: off till they are in)
  assert.equal(M.update(R, { scene: S, camera: cam, lightDir, tier }), false);
  await new Promise((res) => setTimeout(res, 50));
  calls.length = 0;
  const mats = [fig.head.material, fig.body.material];
  assert.equal(M.update(R, { scene: S, camera: cam, lightDir, tier }), true);
  assert.deepEqual(calls.map((c) => c[0]).sort((a, b) => a.id - b.id), [fig.head, fig.body].sort((a, b) => a.id - b.id), 'the casting meshes, not the prop');
  assert.ok(calls.every((c) => c[2] === M.target && c[1].isMeshDepthMaterial && c[3] === 0), 'into its target, a depth material, the mesh alone');
  assert.deepEqual([fig.head.material, fig.body.material], mats, 'their own materials put back');
  assert.equal(fig.head.children.length, 0);
  assert.equal(M.size, tier.size);
  assert.equal(FIG_U.uFigSh.value, M.target.depthTexture);
  assert.equal(M.target.depthTexture.compareFunction, THREE.LessEqualCompare, 'read as a shadow map (sampler2DShadow)');
  assert.equal(FIG_U.uFigShP.value.x, 1);
  // (the head bone, lifted, in the middle of the map; the depth inside it)
  const c = V(0, 1.6 + FIG.lift, 0).applyMatrix4(FIG_U.uFigShM.value);
  assert.ok(Math.abs(c.x - 0.5) < 2 / tier.size && Math.abs(c.y - 0.5) < 2 / tier.size && c.z > 0 && c.z < 1, c.toArray().join());
  // (the normal offset in texels of the box, the filter's radius in its uv)
  assert.ok(Math.abs(FIG_U.uFigShP.value.y - (FIG.normal * 2 * FIG.radius) / tier.size) < 1e-9);
  assert.ok(Math.abs(FIG_U.uFigShP.value.w - FIG.soft / (2 * FIG.radius)) < 1e-9);
  // (high: drawn every other frame, the map and its matrix kept between)
  const high = QUALITY_PRESETS.high.cascades.figure;
  calls.length = 0;
  for (let k = 0; k < 4; k++) M.update(R, { scene: S, camera: cam, lightDir, tier: high });
  await new Promise((res) => setTimeout(res, 50));
  calls.length = 0;
  for (let k = 0; k < 4; k++) assert.equal(M.update(R, { scene: S, camera: cam, lightDir, tier: high }), true);
  assert.equal(calls.length, 2 * 2, 'two meshes, every other frame of four');
  // (out of the close rung's reach: off, nothing drawn)
  cam.position.set(0, 1.6, 30);
  cam.updateMatrixWorld();
  calls.length = 0;
  assert.equal(M.update(R, { scene: S, camera: cam, lightDir, tier }), false);
  assert.equal(calls.length, 0);
  assert.equal(FIG_U.uFigShP.value.x, 0);
  // (a head gone from the scene: forgotten)
  fig.root.remove(fig.head);
  M.update(R, { scene: S, camera: cam, lightDir, tier });
  assert.ok(!figureShadowHeads().has(fig.head));
  M.dispose();
});

test('the close map\'s lookup: in the figure\'s, his ICT head\'s and the hair cards\' programs, the coordinate from the vertex stage, eight reads at their one level', async () => {
  const { makeOperatorMaterial, makeOperatorHeadMaterial } = await import('../src/operator/shader.js');
  const { hairCardMaterial } = await import('../src/operator/hairCardMaterial.js');
  const op = makeOperatorMaterial();
  const skinned = (mat) => {
    const g = new THREE.BoxGeometry();
    const n = g.attributes.position.count;
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(n * 4), 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Float32Array(n * 4).fill(0.25), 4));
    const b = new THREE.Bone();
    const m = new THREE.SkinnedMesh(g, mat);
    m.add(b);
    m.bind(new THREE.Skeleton([b]));
    return m;
  };
  const compile = (o) => {
    const { gl, sources } = glStandIn();
    const r = new THREE.WebGLRenderer({ canvas: canvasStandIn(), context: gl });
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    const S = new THREE.Scene();
    const key = new THREE.DirectionalLight();
    key.castShadow = true;
    S.add(key, new THREE.DirectionalLight(), new THREE.HemisphereLight(), o);
    r.compile(S, new THREE.PerspectiveCamera());
    const last = sources.slice(-2).map((s) => preprocess(s.src));
    return { vertex: last[0], fragment: last[1] };
  };
  const head = makeOperatorHeadMaterial(op);
  assert.equal(op.customProgramCacheKey(), head.customProgramCacheKey(), 'his body and ICT head: one program');
  for (const [label, mat] of [['the figure', op], ['the hair cards', hairCardMaterial()]]) {
    const { vertex, fragment } = compile(skinned(mat));
    assert.match(vertex, /vFigC = \( uFigShM \* vec4\( worldPosition\.xyz \+ shadowWorldNormal \* uFigShP\.y, 1\.0 \) \)\.xyz;/, `${label}: the coordinate in the vertex stage`);
    assert.match(fragment, /float figShadow\( const in int k, float s \)/, `${label}: the lookup`);
    assert.match(fragment, /FIG_SHADOW\( 0, DIR_SHADOW\( 0,/, `${label}: on the key's shadow line`);
    assert.equal((fragment.match(/textureLod\( uFigSh,/g) ?? []).length, 1, `${label}: one read in a constant loop`);
    // (WP-OPCOMPILE3: the figure's loop bounded by its count plus a uniform 0, operator/shader.js figureShadows: one copy of the read for D3D)
    const bound = label === 'the figure' ? `${FIG.taps} \\+ uLightLoop0` : `${FIG.taps}`;
    assert.match(fragment, new RegExp(`for \\( int j = 0; j < ${bound}; j \\+\\+ \\) c \\+= textureLod\\( uFigSh,`));
    assert.ok(!/textureLod\( uFigSh[^;]*\n[^;]*dFd/.test(fragment) && !/texture\( uFigSh/.test(fragment), `${label}: no implicit-level read`);
  }
  // (WP-EYES2's hook: the figure's eye takes the key's close shadow at the point, all its key-light terms)
  const { fragment: ff } = compile(skinned(makeOperatorMaterial()));
  assert.match(ff, /float figKey\(\);\s*float eyKeySh\(\)\{return figKey\(\);\}/);
  assert.match(ff, /float figKey\(\) \{ return figShadow\( 0, 1\.0 \); \}/);
  assert.ok(!ff.includes('float eyKeySh(){return 1.;}'));
  // (any other lit program: FIG_SHADOW is its argument, no map, no varying)
  const plain = compile(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()));
  assert.ok(!/uFigSh|vFigC/.test(plain.vertex + plain.fragment));
  assert.match(plain.fragment, /#define FIG_SHADOW\( k, s \) s/);
  // (a text without three's shadow chunks (a test's stand-in): left as it is, no define, the key's own shadow)
  const bare = { uniforms: {}, vertexShader: 'void main(){}', fragmentShader: 'void main(){}' };
  figureCloseShadow(new THREE.MeshStandardMaterial()).onBeforeCompile(bare);
  assert.deepEqual(bare, { uniforms: {}, vertexShader: 'void main(){}', fragmentShader: 'void main(){}' });
});

test('GTAO\'s bent normal: in its output beside the AO, the ambient (diffuse) and the specular read it on high and ultra only', () => {
  // (WP-FOG2's patch of three's GTAO: the bisector of each slice's horizons summed, written in G and B)
  assert.match(BENT_PATCH.out[1], /gl_FragColor = vec4\(ao, vec2\(dot\(bentN, bentA\), dot\(bentN, bentB\)\) \* 0\.5 \+ 0\.5, 1\.0\);/);
  assert.match(SO_BLEND_FRAG, /B = soBent\(texel\.gb, V\);\s*fd = mix\(1\.0, mix\(texel\.r, soBentDiffuse\(texel\.r, dot\(B, uUp\), dot\(N, uUp\)\), uBent\), intensity\);/, 'the diffuse ambient by the bent cone');
  for (const L of QUALITY_LEVELS) {
    const P = QUALITY_PRESETS[L];
    const on = bentConfig(P.aoBent, { ao: !!P.ao }).on;
    assert.equal(on, L === 'ultra' || L === 'high', L);
  }
});

test('GTAO\'s multi-bounce: never darker than the AO, more back on a brighter surface, skin warm, on high and ultra only', () => {
  for (let ao = 0; ao <= 1.0001; ao += 0.05) {
    assert.ok(multiBounce(ao, 0.4) >= ao - 1e-12);
    assert.ok(multiBounce(ao, 0.8) >= multiBounce(ao, 0.4) - 1e-12);
  }
  assert.ok(Math.abs(multiBounce(1, 0.6) - 1) < 1e-3, 'open: nothing changed');
  const sk = BOUNCE_RULES.skin.map((a) => multiBounce(0.5, a));
  assert.ok(sk[0] > sk[1] && sk[1] >= sk[2], 'a crease on skin keeps more red: warm, not grey');
  for (const L of QUALITY_LEVELS) assert.equal(bounceConfig(QUALITY_PRESETS[L].aoBounce, { ao: !!QUALITY_PRESETS[L].ao }).on, L === 'ultra' || L === 'high', L);
  // (the blend: the diffuse share given back per channel, the skin's albedo where the material output marks skin)
  assert.match(SO_BLEND_FRAG, /vec3 soBounce\(float ao, vec3 al\)/);
  assert.match(SO_BLEND_FRAG, /m\.g > 0\.3 && m\.g < 0\.48 \? vec3\(0\.78, 0\.5, 0\.4\) : vec3\(0\.4\)/);
  const ao = { blendMaterial: new THREE.ShaderMaterial({ uniforms: { tDiffuse: { value: null }, intensity: { value: 1 } } }), userData: {} };
  installSpecOcc(ao);
  soFrame(ao, { depth: null, mat: null, strength: 1, bounce: 1 });
  assert.equal(ao.blendMaterial.uniforms.uBounce.value, 1);
  // (the skin mark: the figure's program says where his SSS weight is (MAT_SKIN), the material output sets its metalness to -0.1 there: 0.45)
  assert.match(read('src/operator/shader.js'), /#define MAT_SKIN \(sSSS>0\.\)\\n#include <lights_physical_fragment>/);
  assert.match(read('src/render/velocity.js'), /#ifdef MAT_SKIN\\n\\tif \( MAT_SKIN \) velMetal = -0\.1;/);
  assert.match(read('src/render/velocity.js'), /0\.5 \+ 0\.5 \* clamp\(velMetal, -0\.1, 1\.0\)/);
  assert.ok(0.5 + 0.5 * -0.1 > 0.3 && 0.5 + 0.5 * -0.1 < 0.48 && 0.5 + 0.5 * 0 > 0.48, 'skin apart from a dielectric (0.5) and from no trace (0)');
});

test('the studio light set: a warm key, a cool-neutral fill, a rim, a neutral grey ambient and environment, from the rules; the game\'s sky the default', async () => {
  const { lightSet, lightingOf, STUDIO } = await import('../src/render/stage.js');
  const S = STUDIO_LIGHTS.studio;
  const L = lightSet('studio');
  assert.deepEqual(L.key, S.key);
  assert.deepEqual(L.rim, S.rim);
  assert.deepEqual(L.fill, S.fill);
  assert.deepEqual(L.ambient, S.ambient);
  assert.equal(L.env.hdri, 'assets/hdri/studio_small_09_1k.hdr');
  const c = (h) => new THREE.Color(h);
  assert.ok(c(S.key.color).r > c(S.key.color).b, 'the key warm');
  assert.ok(c(S.fill.color).b >= c(S.fill.color).r, 'the fill cool or neutral');
  // (the shade grey: the ambient's sky and ground nearly neutral, not the sky's saturated blue)
  for (const h of [S.ambient.sky, S.ambient.ground]) {
    const k = c(h);
    assert.ok(Math.max(k.r, k.g, k.b) - Math.min(k.r, k.g, k.b) < 0.05, `${h} neutral`);
  }
  // (three-point: the key the strongest, the fill under half of it, the rim from behind against the key from the front)
  assert.ok(S.key.intensity > S.fill.intensity * 2 && S.rim.dir[2] < 0 && S.key.dir[2] > 0 && S.fill.from[0] * S.key.dir[0] < 0, 'the fill on the side away from the key');
  const sky = lightSet('sky');
  assert.equal(sky.key.intensity, STUDIO.key.intensity);
  assert.equal(sky.fill, null);
  assert.equal(lightSet('sky', { lights: 0.35 }).key.intensity, STUDIO.key.intensity * 0.35, 'the look bench\'s older HDRI studio');
  assert.equal(STUDIO_LIGHTS.default, 'sky');
  assert.equal(lightingOf(''), 'sky');
  assert.equal(lightingOf('?light=studio'), 'studio');
  assert.equal(lightingOf('?light=disco'), 'sky');
  // (the Rig's choice beside the game's sky, the look bench's close-ups in the studio)
  assert.match(read('src/rig/stage.js'), /<select data-id="lightSel"[^>]*><option value="sky">Game sky<\/option><option value="studio">Studio<\/option><\/select>/);
  assert.equal(JSON.parse(read('src/files/rules/lookBench.json')).studio.light, 'studio');
  // (the stage's own lights only: its key, rim, hemisphere and a light rig slot for the fill; no light made)
  const src = read('src/render/stage.js');
  assert.equal((src.match(/new THREE\.(DirectionalLight|HemisphereLight)\(/g) ?? []).length, 3);
  assert.match(src, /this\.rig\.request\(\{ key: 'studioFill', kind: 'point'/);
});
