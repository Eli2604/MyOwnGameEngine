import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import lightsBegin from 'three/src/renderers/shaders/ShaderChunk/lights_fragment_begin.glsl.js';
import shadowPars from 'three/src/renderers/shaders/ShaderChunk/shadowmap_pars_fragment.glsl.js';
import { glStandIn, canvasStandIn, preprocess } from './helpers/glStandIn.mjs';
import { QUALITY_LEVELS, QUALITY_PRESETS } from '../src/render/quality.js';
import { sliceSphere, nearCascadeFit, texelOf, cascadeSlices, blockerDistance, penumbraOf, installCascadeChunks, NearCascades, CASCADES_INSTALLED, CASCADE_FIT, PCSS } from '../src/render/shadowCascades.js';
import { contactMarch, ContactShadowPass, installContactShadows, CONTACT } from '../src/render/contactShadows.js';
import { cardShadow, setCardShadows, hairCardDepth, coatCardDepth } from '../src/render/cardShadows.js';
import { patchesOf } from '../src/render/shaderPatch.js';

// FEAT-346 (AAA A12): the sun's near cascades, PCSS, the contact shadows, the cards' shadow pools.

test('the cascades by tier: more near ones up the tiers, none on medium and below (the lowest as before)', () => {
  const C = Object.fromEntries(QUALITY_LEVELS.map((L) => [L, QUALITY_PRESETS[L].cascades]));
  assert.equal(C.ultra.near, 3);
  assert.equal(C.high.near, 2);
  for (const L of ['medium', 'low', 'lowest']) {
    assert.equal(C[L].near, 0, L);
    assert.equal(C[L].pcss, false, L);
    assert.equal(C[L].contact.on, false, L);
    assert.equal(C[L].cards, false, L);
  }
  // the lowest's own shadow fields untouched (no shadows at all there)
  assert.equal(QUALITY_PRESETS.lowest.shadows, false);
  assert.equal(QUALITY_PRESETS.lowest.shadowMap, 1024);
  for (const L of ['ultra', 'high']) {
    const T = C[L];
    assert.equal(T.splits.length, T.near, `${L}: a split a cascade`);
    for (let i = 1; i < T.splits.length; i++) assert.ok(T.splits[i] > T.splits[i - 1] * 1.5, `${L}: splits grow`);
    assert.ok(T.pcss && T.contact.on && T.cards && T.tile >= 1024 && T.farEvery >= 1);
    assert.ok(T.near * T.tile <= 8192, `${L}: the atlas within a GPU's texture size`);
  }
  assert.deepEqual(cascadeSlices(C.high), [[0, 6], [6, 24]]);
  assert.deepEqual(cascadeSlices(C.ultra), [[0, 4], [4, 12], [12, 32]]);
  assert.deepEqual(cascadeSlices(C.medium), []);
  // ultra's nearest is finer than high's
  assert.ok(C.ultra.splits[0] < C.high.splits[0] && C.ultra.contact.steps > C.high.contact.steps);
});

test('the slice sphere holds the slice and does not change as the camera turns', () => {
  const tanV = Math.tan((25 * Math.PI) / 180), aspect = 16 / 9;
  for (const [n, f] of [[0, 6], [6, 24], [12, 32]]) {
    const { c, r } = sliceSphere(n, f, tanV, aspect);
    for (const z of [n, f]) for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      const d = Math.hypot(sx * z * tanV * aspect, sy * z * tanV, z - c);
      assert.ok(d <= r + 1e-9, `corner at ${z} inside`);
    }
    assert.ok(r < Math.hypot(f * tanV * aspect, f * tanV, f), 'smaller than round the eye');
  }
});

test('texel snapping: a fixed point keeps its place in a texel as the camera moves and turns', () => {
  const sd = new THREE.Vector3(0.4, 0.8, 0.3).normalize().toArray();
  const P = [13.37, 0.2, -4.21];
  const tanV = Math.tan((25 * Math.PI) / 180);
  let first = null;
  let moved = 0;
  for (let k = 0; k < 60; k++) {
    const pos = [10 + k * 0.037, 1.7 + Math.sin(k) * 0.05, -2 - k * 0.021];
    const yaw = k * 0.013;
    const dir = [Math.sin(yaw), -0.2, -Math.cos(yaw)];
    const l = Math.hypot(...dir);
    const F = nearCascadeFit(pos, dir.map((v) => v / l), tanV, 16 / 9, 0, 6, 2048, CASCADE_FIT.inset, sd);
    const [x, y] = texelOf(F, P);
    if (!first) first = { x, y, r: F.r, texel: F.texel };
    assert.equal(F.r, first.r, 'the size never changes');
    // the same place inside its texel: only whole texels moved
    const fx = x - first.x, fy = y - first.y;
    assert.ok(Math.abs(fx - Math.round(fx)) < 1e-6 && Math.abs(fy - Math.round(fy)) < 1e-6, `step ${k}: ${fx}, ${fy}`);
    if (Math.round(fx) || Math.round(fy)) moved++;
  }
  assert.ok(moved > 0, 'the cascade did follow the camera');
});

test('PCSS: the penumbra grows with the blocker\'s distance, between the PCF\'s and the cap', () => {
  const S = PCSS.steps;
  // a blocker at h m above: blocked at every step below h
  const est = (h) => blockerDistance(S, S.map((s) => (h > s ? 1 : 0)));
  assert.equal(est(0), 0, 'nothing above: no blocker');
  // the blockers' share at each step: a low one (under the top step), part of them high, all of them high
  const shares = [S.map((s, j) => (j ? 0 : 1)), S.map((s, j) => (j ? 0.5 : 1)), S.map(() => 1)];
  const pens = shares.map((b) => penumbraOf(blockerDistance(S, b), 0.0005));
  for (let i = 1; i < pens.length; i++) assert.ok(pens[i] > pens[i - 1], `${shares[i]}: wider than ${shares[i - 1]}`);
  assert.ok(est(0.1) < est(S.at(-1) + 1), 'a blocker over the top step farther than one under it');
  assert.ok(pens[0] >= 0.0005, 'at least the PCF');
  assert.equal(penumbraOf(1000, 0.002), PCSS.maxPenumbra, 'capped');
  // half the taps blocked at the second step: the mean between
  const mid = blockerDistance(S, S.map((s, j) => (j ? 0.5 : 1)));
  assert.ok(mid > S[0] && mid < S.at(-1));
});

test('the contact march finds an occluder over the point, not the open ground nor a wall far in front', () => {
  // view space, the camera at the origin looking down -z; the ground at y = -1; the sun straight up in view space
  const project = (q) => (q[2] < 0 ? [q[0] / -q[2], q[1] / -q[2]] : null);
  const ground = (u, v) => (v < 0 ? 1 / v : -1e6);
  const p = [0, -1, -5];
  const sun = [0, 1, 0];
  // a foot's sole 0.1-0.3 m over the point, its front face 5 cm nearer the eye
  const foot = (u, v) => (Math.abs(u) < 0.05 && v > -0.9 / 4.95 && v < -0.7 / 4.95 ? -4.95 : ground(u, v));
  const k = contactMarch(p, sun, foot, project, { steps: 12 });
  assert.ok(k >= 0, 'blocked by the foot');
  assert.equal(contactMarch(p, sun, ground, project, { steps: 12 }), -1, 'the open ground: lit');
  const wall = (u, v) => (Math.abs(u) < 0.05 && v > -0.3 && v < -0.05 ? -3 : ground(u, v));
  assert.equal(contactMarch(p, sun, wall, project, { steps: 12 }), -1, 'a wall 2 m in front: thicker than thickness, no contact');
  assert.ok(CONTACT.thickness < 0.5 && CONTACT.length < 1);
});

test('the chunks: installed once, the directional shadow by DIR_SHADOW, the sun loop skips a light giving none; anchors kept', () => {
  assert.equal(CASCADES_INSTALLED, true);
  const C = { lights_fragment_begin: lightsBegin, shadowmap_pars_fragment: shadowPars };
  assert.equal(installCascadeChunks(C), true);
  assert.equal(installCascadeChunks(C), true, 'idempotent');
  assert.equal(C.lights_fragment_begin.split('DIR_SHADOW( UNROLLED_LOOP_INDEX').length, 2);
  assert.ok(C.lights_fragment_begin.includes('if ( dot( directLight.color, vec3( 1.0 ) ) > 0.0 )'));
  // (the clouds', the snow's and the trees' patches hook this line)
  assert.equal(C.lights_fragment_begin.split('getDirectionalLightInfo( directionalLight, directLight );').length, 2);
  assert.equal(C.shadowmap_pars_fragment.split('float cascadeShadow(').length, 2);
  // the live chunks the same
  assert.ok(THREE.ShaderChunk.lights_fragment_begin.includes('DIR_SHADOW('));
  // another three (no anchors): nothing changed
  const other = { lights_fragment_begin: 'x', shadowmap_pars_fragment: 'y' };
  assert.equal(installCascadeChunks(other), false);
  assert.deepEqual(other, { lights_fragment_begin: 'x', shadowmap_pars_fragment: 'y' });
});

test('the near cascades: their tiles, the fit\'s centre in the middle of its tile, PCSS on the nearest only', () => {
  const NC = new NearCascades(2, 1024);
  assert.equal(NC.isSunLight, true);
  assert.equal(NC.type, 'SunLight');
  assert.equal(NC.intensity, 0, 'no light of its own');
  assert.equal(NC.shadow.getViewportCount(), 2);
  assert.deepEqual(NC.shadow.getFrameExtents().toArray(), [2, 1]);
  const cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.05, 1000);
  cam.position.set(5, 1.7, 9);
  cam.lookAt(5, 0.5, 0);
  const sd = new THREE.Vector3(0.3, 0.9, 0.2).normalize();
  assert.equal(NC.fit(cam, sd, 200, QUALITY_PRESETS.high.cascades), false, 'hidden: nothing fitted');
  NC.show(true);
  assert.equal(NC.fit(cam, sd, 200, QUALITY_PRESETS.high.cascades), true);
  assert.equal(NC.shadow.needsUpdate, true);
  NC.shadow.updateMatrices(NC, cam);
  for (let i = 0; i < 2; i++) {
    const F = NC.fits[i];
    const c = new THREE.Vector3(...F.right).multiplyScalar(F.a).addScaledVector(new THREE.Vector3(...F.up), F.b).addScaledVector(sd, F.d);
    const p = c.clone().applyMatrix4(NC.shadow.getMatrix(i));
    assert.ok(Math.abs(p.x - (i + 0.5) / 2) < 1e-6 && Math.abs(p.y - 0.5) < 1e-6, `cascade ${i}: centre at its tile's middle (${p.x}, ${p.y})`);
    assert.ok(p.z > 0 && p.z < 1, 'between the planes');
    const cd = NC.shadow._cascadeData[i];
    assert.ok(Math.abs(cd.x - CASCADE_FIT.inset / 1024) < 1e-9 && cd.y > 0 && cd.z > 0);
    assert.equal(cd.w > 0, i === 0, 'PCSS on the nearest only');
  }
  assert.ok(NC.fits[1].texel > NC.fits[0].texel, 'the farther coarser');
  NC.show(false);
  assert.equal(NC.shadow.intensity, 0);
  assert.equal(NC.shadow.needsUpdate, false);
});

test('a lit program with the sun and its near cascades: the cascades read in it, the sun loop guarded; without them three\'s lookup', () => {
  const { gl, sources } = glStandIn();
  const R = new THREE.WebGLRenderer({ canvas: canvasStandIn(), context: gl });
  R.shadowMap.enabled = true;
  R.shadowMap.type = THREE.PCFShadowMap;
  const build = (near) => {
    const S = new THREE.Scene();
    const sun = new THREE.DirectionalLight(0xffffff, 2);
    sun.castShadow = true;
    S.add(sun, sun.target);
    if (near) S.add(near);
    const m = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
    m.castShadow = m.receiveShadow = true;
    S.add(m);
    return S;
  };
  const cam = new THREE.PerspectiveCamera(50, 1.5, 0.05, 500);
  cam.position.set(0, 2, 6);
  cam.lookAt(0, 0, 0);
  const frag = (S) => {
    const n0 = sources.length;
    R.compile(S, cam);
    const fs = sources.slice(n0).map((s) => s.src).filter((s) => /cascadeShadow|getShadow/.test(s) && /gl_FragColor|pc_fragColor|out highp vec4/.test(s));
    return fs.map(preprocess).find((s) => /\bgetShadow\s*\(/.test(s)) ?? '';
  };
  const plain = frag(build(null));
  assert.ok(plain.length, 'a program with the sun\'s shadow');
  assert.ok(!/cascadeShadow\(/.test(plain), 'without the near light: three\'s lookup alone');
  const NC = new NearCascades(2, 512);
  NC.show(true);
  const S = build(NC);
  const withNear = frag(S);
  assert.ok(/float cascadeShadow\(/.test(withNear), 'the cascades\' lookup in the program');
  assert.ok(/DIR_SHADOW\( 0,/.test(withNear), 'the sun\'s shadow through it (the loop unrolled)');
  assert.ok(/#define SUN_LIGHT_CASCADES 2/.test(withNear));
  assert.ok(/csmPcss\(/.test(withNear), 'PCSS in it');
  // a frame drawn on the stand-in: the near maps drawn (the renderer took them for a sun light's atlas)
  NC.fit(cam, new THREE.Vector3(0.3, 0.9, 0.2).normalize(), 50, QUALITY_PRESETS.high.cascades);
  R.render(S, cam);
  assert.ok(NC.shadow.map, 'its atlas made');
  assert.equal(NC.shadow.map.width, 1024);
  assert.equal(NC.shadow.map.height, 512);
  assert.equal(NC.shadow.needsUpdate, false, 'drawn once');
});

test('the contact pass: after the skin\'s SSS (or the scene), off unless the tier and the sun ask', () => {
  const rp = { camera: new THREE.PerspectiveCamera() };
  const sss = {};
  const passes = [rp, sss, { name: 'ao' }];
  const post = { renderPass: rp, skinSSS: sss, composer: { passes, insertPass: (p, i) => passes.splice(i, 0, p) } };
  const p = installContactShadows(post);
  assert.ok(p instanceof ContactShadowPass);
  assert.equal(passes.indexOf(p), 2);
  assert.equal(installContactShadows(post), p, 'once');
  assert.equal(p.needsSwap, false);
  const sd = new THREE.Vector3(0, 1, 0);
  p.set(QUALITY_PRESETS.medium.cascades, sd, 1, null, false);
  assert.equal(p.enabled, false, 'medium: off');
  p.set(QUALITY_PRESETS.high.cascades, sd, 0, null, false);
  assert.equal(p.enabled, false, 'no sun: off');
  p.set(QUALITY_PRESETS.high.cascades, sd, 1, null, true);
  assert.equal(p.enabled, true);
  assert.equal(p.mask.uniforms.uMarch.value.w, QUALITY_PRESETS.high.cascades.contact.steps);
  assert.equal(p.res, 0.5);
  assert.ok(Math.abs(p.mask.uniforms.uFade.value.w - CONTACT.strength) < 1e-9);
  p.dispose();
});

test('the cards\' shadow pools: depth materials of their shapes, cast by the tier\'s switch', () => {
  const U = { uCardW: { value: 0.02 }, uFlow: { value: new THREE.Vector3() } };
  const h = hairCardDepth(U);
  assert.ok(h.isMeshDepthMaterial && patchesOf(h).includes('cards:hairDepth'));
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.depth.vertexShader, fragmentShader: THREE.ShaderLib.depth.fragmentShader };
  h.onBeforeCompile(sh);
  assert.equal(sh.uniforms.uCardW, U.uCardW, 'the hair\'s own width uniform');
  assert.ok(sh.vertexShader.includes('aSide * (aCard.y - 0.5) * uCardW') && sh.fragmentShader.includes('discard'));
  const c = coatCardDepth(5);
  const shc = { uniforms: {}, vertexShader: THREE.ShaderLib.depth.vertexShader, fragmentShader: THREE.ShaderLib.depth.fragmentShader };
  c.onBeforeCompile(shc);
  assert.ok(shc.vertexShader.includes('vCu = aCu;') && shc.fragmentShader.includes('vCu.x * 5.0'));
  const S = new THREE.Scene();
  const m = cardShadow(new THREE.Mesh());
  S.add(m);
  setCardShadows(true, S);
  assert.equal(m.castShadow, true);
  setCardShadows(false, S);
  assert.equal(m.castShadow, false);
  assert.equal(cardShadow(new THREE.Mesh()).castShadow, false, 'a new card: the switch as it stands');
});

test('the biggest programs with the near cascades on: at most 16 samplers a stage (D3D11 through ANGLE), the varyings within bounds', async () => {
  const { makeOperatorMaterial, makeOperatorHeadMaterial } = await import('../src/operator/shader.js');
  const { hairCardMaterial } = await import('../src/operator/hairCardMaterial.js');
  const { WorldSurface } = await import('../src/render/worldSurface.js');
  const { ProbeGrid } = await import('../src/render/probeGI.js');
  const { fitLightCounts } = await import('../src/render/textureUnits.js');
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
  const op = makeOperatorMaterial();
  const terrain = new THREE.Mesh(new THREE.BoxGeometry(), new WorldSurface(new THREE.Group()).material);
  const families = [['the figure', skinned(op)], ['the ICT head', skinned(makeOperatorHeadMaterial(op))], ['the hair cards', skinned(hairCardMaterial())], ['the terrain', terrain], ['standard, skinned', skinned(new THREE.MeshStandardMaterial({ map: new THREE.Texture(), normalMap: new THREE.Texture(), roughnessMap: new THREE.Texture() }))]];
  const cam = new THREE.PerspectiveCamera(50, 1.5, 0.05, 500);
  // the ultra tier's lights: the sun and its near cascades, the rig's shadowed points and spots (2 and 3, fitted to 16 units
  // with the near cascades' atlas counted, as the View does: unfitted the terrain asked for 17), the probes' grid, the sky's map
  const rig = fitLightCounts({ point: 12, spot: 8, pointShadows: 2, spotShadows: 3 }, 16, undefined, 1);
  assert.ok(rig.pointShadows + rig.spotShadows < 5, 'the near cascades\' atlas takes a rig shadow slot on a 16-unit GPU');
  const lights = () => {
    const out = [];
    const sun = new THREE.DirectionalLight(0xffffff, 2);
    sun.castShadow = true;
    out.push(sun, sun.target);
    const NC = new NearCascades(3, 256);
    NC.show(true);
    out.push(NC);
    for (let i = 0; i < rig.pointShadows; i++) {
      const p = new THREE.PointLight(0xffffff, 1, 10);
      p.castShadow = true;
      out.push(p);
    }
    for (let i = 0; i < rig.spotShadows; i++) {
      const s = new THREE.SpotLight(0xffffff, 1, 10);
      s.castShadow = true;
      out.push(s, s.target);
    }
    const G = new ProbeGrid();
    G.texture = new THREE.Data3DTexture(new Uint16Array(4), 1, 1, 1);
    out.push(G);
    return out;
  };
  const samplers = (src) => {
    let n = 0;
    for (const m of preprocess(src).matchAll(/^\s*uniform\s+(?:(?:highp|mediump|lowp)\s+)?(?:sampler\w+|isampler\w+|usampler\w+)\s+\w+\s*(?:\[\s*(\d+)\s*\])?\s*;/gm)) n += m[1] ? +m[1] : 1;
    return n;
  };
  let checked = 0;
  for (const [label, o] of families) {
    // (a renderer each: a program another family made already is not compiled again)
    const { gl, sources } = glStandIn();
    const R = new THREE.WebGLRenderer({ canvas: canvasStandIn(), context: gl });
    R.shadowMap.enabled = true;
    R.shadowMap.type = THREE.PCFShadowMap;
    const S = new THREE.Scene();
    S.environment = new THREE.Texture();
    S.add(o, ...lights());
    R.compile(S, cam);
    const ps = sources.map((s) => s.src);
    for (const src of ps) {
      if (!/cascadeShadow|SUN_LIGHT/.test(src) && !/\bvoid\s+main/.test(src)) continue;
      const k = samplers(src);
      assert.ok(k <= 16, `${label}: ${k} samplers in a stage`);
      checked++;
    }
    const frag = ps.find((s) => /float cascadeShadow\(/.test(s));
    assert.ok(frag, `${label}: the near cascades read in its program`);
  }
  assert.ok(checked >= families.length * 2);
});
