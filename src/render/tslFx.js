import * as THREE from 'three';
import { MeshBasicNodeMaterial, PointsNodeMaterial, Sprite } from 'three/webgpu';
import {
  Fn, float, vec2, vec3, vec4, reference, texture, attribute, varying, instancedBufferAttribute, If, Discard, uv, cameraPosition, positionLocal,
  modelViewMatrix, cameraProjectionMatrix, mix, smoothstep, clamp, floor, fract, dot, normalize, abs, max, min, pow, sqrt, exp, sin, cos, atan, select, step, length, acos, asin,
} from 'three/tsl';
import { FLAME_SAT } from './flameLook.js';
import { cloudDensity, liveTexture } from './tslLook.js';
import { SKY_RULES } from './atmosphere.js';

/**
 * The WebGPU path's ShaderMaterials and the clouds, stage 2 (FEAT-332, AAA roadmap A15 stage 2; the list:
 * src/files/rules/gpuPath.json `ported`): each tagged on its WebGL material (userData.tsl, not enumerable: nothing else
 * sees it), drawn here as a node material from the same uniforms.
 *
 *   particleMaterial(m)     render/particles.js (tag 'particles'): every pool and stream (flames, embers, sparks, smoke,
 *                           steam, dust, drops, spray, chips): the motion of each from its spawn data in the vertex stage,
 *                           the round puff, its broken edge, the blackbody's colour (emissive) or lit as a matt thing.
 *                           The overlay they live in is drawn inside the scene's pass on this path (render/view.js), so
 *                           the hardware's depth test stands for the soft depth fade (left: gpuPath.json notPorted)
 *   moonMaterial(m)         render/sky.js's moon (tag 'moon'): the maria, highlands, rays, the phase, the eclipse
 *   smokeSprites(points)    render/smoke.js's air cells (tag 'smoke', a THREE.Points: WebGPU draws points one pixel big):
 *                           the same buffers drawn as instanced sprites (pointsAsSprites, the renderer's object hook)
 *   skyPhysical(U)          the dome's newer sky (render/sky.js domeFrag, WP-HEADGPU): Hillaire's sky-view LUT by day
 *                           (render/atmosphere.js; .lut(col, d, h)), the Milky Way (.milky(col, d, h)), the eclipse (.cover,
 *                           .eclipse(col, q, r, c, h): the moon's disc over the sun, the corona and prominences, totality's
 *                           sunset all round)
 *   skyClouds(U, col, d)    the dome's flat cloud layer (sim/clouds.js's field, shaded as render/clouds.js flatCloud), the
 *                           stand-in for the volume clouds (a GLSL march into a GL target, skipped on this path)
 *
 * (WP-GPUWORLD: the particles' and the moon's colour is the material's outputNode, never its fragmentNode: three leaves
 * a fragmentNode out of the scene pass's MRT (render/nodePost.js: the TRAA's velocity, the SSR's normal and
 * metalness/roughness), so its pipeline had no output for targets[1] and the whole frame's commands were invalid: the
 * world view black. An outputNode is the colour output and every other MRT output is three's own.)
 */

const R = (obj, t) => reference('value', t, obj);

/* ------------------------------------------------------------------ particles ------------------------------------------------------------------ */

// particles.js BB_GLSL: the normalised blackbody by the temperature (°C)
const BB = [
  [550, [1.0, 0.031, 0.0]], [600, [1.0, 0.035, 0.0]], [700, [1.0, 0.064, 0.0]], [850, [1.0, 0.2, 0.02]], [1000, [1.0, 0.375, 0.083]],
  [1200, [1.0, 0.594, 0.25]], [1500, [1.0, 0.8, 0.55]], [2000, [1.0, 0.92, 0.8]],
];
export function bbColor(T) {
  let c = vec3(1.0, 0.03, 0.0);
  for (let k = 1; k < BB.length; k++) {
    const [t0, a] = BB[k - 1], [t1, b] = BB[k];
    const last = k === BB.length - 1;
    const f = last ? clamp(T.sub(t0).div(t1 - t0), 0.0, 1.0) : T.sub(t0).div(t1 - t0);
    c = select(T.greaterThanEqual(t0), mix(vec3(...a), vec3(...b), f), c);
  }
  return c;
}

/**
 * render/particles.js's program as nodes: the vertex stage moves each particle from its spawn data (a0..a6) by the time
 * (drag towards the air it rides in, the accel along up, the wind), its quad turned by its seed or streaked along its
 * motion on the screen, its envelope; the fragment the round puff (its edge broken by the noise), emissive by the
 * blackbody or lit by the sun, the sky and the fire's light, fogged. Blending as on WebGL (premultiplied).
 */
export function particleMaterial(m) {
  const U = m.uniforms;
  const time = R(U.uTime, 'float'), wind = R(U.uWind, 'vec3');
  const a = (k) => attribute(k, 'vec4');
  const a0 = a('a0'), a1 = a('a1'), a2 = a('a2'), a3 = a('a3'), a4 = a('a4'), a5 = a('a5'), a6 = a('a6');
  const t = time.sub(a0.w), life = a1.w;
  const dead = t.lessThan(0).or(t.greaterThanEqual(life)).or(a3.w.lessThanEqual(0));
  const u = t.div(max(life, 1e-4));
  const k = a2.z;
  const acc = vec3(0, a2.w, 0);
  const drift = a4.xyz.add(wind.mul(a4.w));
  const kk = max(k, 1e-3);
  const vT = drift.add(acc.div(kk));
  const e = exp(kk.negate().mul(t));
  const pFree = a0.xyz.add(a1.xyz.add(drift).mul(t)).add(acc.mul(t.mul(t).mul(0.5)));
  const vFree = a1.xyz.add(drift).add(acc.mul(t));
  const pDrag = a0.xyz.add(vT.mul(t)).add(a1.xyz.sub(vT).mul(float(1).sub(e)).div(kk));
  const vDrag = vT.add(a1.xyz.sub(vT).mul(e));
  const free = k.lessThan(1e-3);
  const p = select(free, pFree, pDrag), v = select(free, vFree, vDrag);
  const g = float(1).sub(float(1).sub(u).mul(float(1).sub(u)));
  const size = mix(a2.x, a2.y, g);
  const mv = modelViewMatrix.mul(vec4(p, 1));
  const ang = a6.z.mul(6.2832).add(t.mul(a6.z.sub(0.5)).mul(0.6));
  const vv = modelViewMatrix.mul(vec4(v, 0)).xyz;
  const sp = length(vv.xy);
  const streak = a5.z.greaterThan(0).and(sp.greaterThan(1e-3));
  const ax = select(streak, vv.xy.div(max(sp, 1e-3)), vec2(cos(ang), sin(ang)));
  const ext = vec2(select(streak, size.add(a5.z.mul(sp).mul(0.035)), size), size);
  const c = positionLocal.xy;
  const off = ax.mul(c.x).mul(ext.x).add(vec2(ax.y.negate(), ax.x).mul(c.y).mul(ext.y));
  const mvq = vec4(mv.xy.add(off), mv.z, mv.w);
  const clip = cameraProjectionMatrix.mul(mvq);
  const fi = a5.w;
  const env = select(fi.greaterThan(0).and(u.lessThan(fi)), u.div(max(fi, 1e-4)), float(1).sub(u.sub(fi).div(max(1e-3, float(1).sub(fi)))));
  const vUv = varying(c.mul(2));
  const vCol = varying(vec4(a3.xyz, a3.w.mul(clamp(env, 0.0, 1.0))));
  const vLook = varying(vec4(select(a5.x.greaterThan(0), mix(a5.x, a5.y, u), float(0)), a6.y, a6.w, a6.z));
  const vView = varying(mvq.xyz);
  const vAx = varying(ax);
  const n = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
  n.name = 'tsl:particles';
  n.blending = THREE.CustomBlending;
  n.blendEquation = THREE.AddEquation;
  n.blendSrc = THREE.OneFactor;
  n.blendDst = THREE.OneMinusSrcAlphaFactor;
  n.vertexNode = select(dead, vec4(0, 0, 2, 1), clip);
  const gain = R(U.uGain, 'float'), sunV = R(U.uSunV, 'vec3'), sun = R(U.uSun, 'color'), sky = R(U.uSky, 'color');
  const fireV = R(U.uFireV, 'vec3'), fire = R(U.uFire, 'color'), fogC = R(U.uFogColor, 'color'), fogD = R(U.uFogDensity, 'float');
  const noise = U.uNoise.value;
  n.outputNode = Fn(() => {
    const r2 = dot(vUv, vUv);
    If(r2.greaterThan(1), () => Discard());
    let al = vCol.w.mul(exp(r2.mul(-2.6)).sub(0.0743)).div(0.9257);
    const nz = texture(noise, vUv.mul(0.09).add(vec2(vLook.w.mul(7.3), vLook.w.mul(3.1).add(time.mul(0.02))))).x;
    al = al.mul(mix(1.0, smoothstep(0.15, 0.75, nz.add(float(1).sub(r2).mul(0.45))), max(vLook.z, 0.0)));
    If(al.lessThan(0.002), () => Discard());
    const viewDist = vView.z.negate();
    const fog = select(fogD.greaterThan(0), float(1).sub(exp(fogD.mul(fogD).mul(viewDist).mul(viewDist).negate())), float(0));
    // emissive: the blackbody's colour by its temperature, as bright as the flames' gain
    const emis = bbColor(vLook.x).mul(vCol.xyz).mul(gain).mul(float(1).sub(fog));
    // lit as a matt thing: its round normal against the sun, the sky, the fire's light; forward scattering for the thin kinds
    const nX = vec3(vAx, 0), nY = vec3(vAx.y.negate(), vAx.x, 0);
    const nrm = normalize(nX.mul(vUv.x).add(nY.mul(vUv.y)).add(vec3(0, 0, sqrt(max(0.0, float(1).sub(r2))))));
    const lam = max(0.0, dot(nrm, sunV)).mul(0.65).add(0.35);
    const fwd = vLook.y.mul(3).mul(pow(max(0.0, sunV.z.negate()), 6.0)).add(1);
    const toF = fireV.sub(vView);
    const fd2 = dot(toF, toF);
    const fl = fire.mul(max(0.0, dot(nrm, toF.div(sqrt(max(1e-4, fd2))))).mul(0.5).add(0.5)).div(fd2.add(1));
    const skyL = mix(vec3(dot(sky, vec3(0.3, 0.59, 0.11))), sky, 0.5);
    const litC = mix(vCol.xyz.mul(sun.mul(lam).mul(fwd).add(skyL).add(fl)).div(3.14159), fogC, fog);
    const hot = vLook.x.greaterThan(0);
    const col = select(hot, emis, litC);
    const outA = select(hot, al.div(FLAME_SAT), al);
    return vec4(col.mul(al), outA);
  })();
  return n;
}

/* ------------------------------------------------------------------- the moon ------------------------------------------------------------------- */

const mH = (p) => fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453));
const mN = (p) => {
  const i = floor(p);
  const f0 = fract(p);
  const f = f0.mul(f0).mul(f0.mul(-2).add(3));
  return mix(mix(mH(i), mH(i.add(vec2(1, 0))), f.x), mix(mH(i.add(vec2(0, 1))), mH(i.add(vec2(1, 1))), f.x), f.y);
};
const mF = (p) => mN(p).mul(0.5).add(mN(p.mul(2.03).add(1.7)).mul(0.25)).add(mN(p.mul(4.1).add(3.1)).mul(0.125)).add(mN(p.mul(8.3).add(5.3)).mul(0.0625));
const mare = (q, c, r, rag) => smoothstep(1.0, 0.55, length(q.sub(vec2(...c)).div(vec2(...r))).add(rag));
const MARIA = [
  [[-0.3, 0.42], [0.27, 0.24], 1], [[0.17, 0.42], [0.15, 0.15], 1], [[0.36, 0.14], [0.2, 0.17], 1], [[0.72, 0.3], [0.11, 0.13], 1],
  [[0.6, -0.12], [0.13, 0.18], 1], [[0.38, -0.3], [0.1, 0.1], 1], [[-0.17, -0.36], [0.18, 0.13], 1], [[-0.52, -0.38], [0.1, 0.1], 1],
  [[-0.62, 0.12], [0.26, 0.42], 1], [[0.02, 0.73], [0.42, 0.08], 1], [[-0.04, 0.2], [0.12, 0.08], 1], [[-0.33, 0.06], [0.13, 0.1], 0.85], [[0.0, 0.02], [0.07, 0.06], 1],
];
const RAYED = [[[-0.12, -0.72], 1.0], [[-0.33, 0.2], 0.6], [[-0.6, 0.15], 0.6]];
/** sky.js moonAlbedo: the near side's face (its maria, the mottled highlands with craters, the rayed craters). */
function moonAlbedo(q, n) {
  const s = n.xy.div(n.z.mul(0.4).add(0.6));
  const rag = mF(s.mul(6)).sub(0.5).mul(0.7).add(mF(s.mul(17)).sub(0.5).mul(0.25));
  let m = float(0);
  for (const [c, r, k] of MARIA) m = max(m, mare(q, c, r, rag).mul(k));
  let hi = mF(s.mul(9).add(11)).mul(0.24).add(0.86);
  const cg = s.mul(22);
  const ci = floor(cg), cf = fract(cg).sub(0.5);
  const cr = mH(ci);
  const jit = vec2(mH(ci.add(7.1)), mH(ci.add(3.3))).sub(0.5);
  const cl = length(cf.sub(jit.mul(0.4)));
  const big = step(0.8, cr);
  hi = hi.add(smoothstep(0.08, 0.0, abs(cl.sub(cr.mul(0.12)))).mul(big).mul(0.06)).sub(smoothstep(cr.mul(0.1), 0.0, cl).mul(big).mul(0.05));
  const sea = mF(s.mul(14).add(3)).mul(0.12).add(0.6);
  let a = mix(hi, sea, m);
  RAYED.forEach(([c, sz], k) => {
    const d = q.sub(vec2(...c));
    const L = length(d);
    const an = atan(d.y, d.x);
    const ray = pow(mN(vec2(an.mul(9), k * 7)), 6.0).mul(smoothstep(0.75 * sz, 0.05, L)).mul(mF(q.mul(30)).mul(0.4).add(0.6));
    a = a.add(ray.mul(0.12)).add(smoothstep(0.04 * sz, 0.01, L).mul(0.3));
  });
  return a;
}
/** render/sky.js's moon: its face at every phase, lit by the sun's direction in its frame, in the Earth's shadow in an eclipse. */
export function moonMaterial(m) {
  const U = m.uniforms;
  const light = R(U.uLight, 'vec3'), alpha = R(U.uAlpha, 'float'), tint = R(U.uTint, 'color'), shadow = R(U.uShadow, 'vec4');
  const n = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
  n.name = 'tsl:moon';
  const vUv = uv().mul(2).sub(1);
  n.outputNode = Fn(() => {
    const r2 = dot(vUv, vUv);
    If(r2.greaterThan(1), () => Discard());
    const nn = vec3(vUv, sqrt(max(0.0, float(1).sub(r2))));
    const lit = smoothstep(-0.04, 0.08, dot(nn, light));
    const ds = length(vUv.sub(shadow.xy));
    const pen = smoothstep(shadow.z, shadow.w, ds);
    const deep = ds.div(max(shadow.z, 1e-4));
    const umbra = mix(vec3(0.24, 0.045, 0.02), vec3(0.55, 0.16, 0.06), deep.mul(deep)).mul(0.5).add(vec3(0.04, 0.08, 0.12).mul(exp(pow(ds.sub(shadow.z).div(shadow.z.mul(0.12).add(1e-5)), 2.0).negate())));
    const inE = shadow.z.greaterThan(0);
    const ecl = select(inE, select(ds.lessThan(shadow.z), umbra, vec3(pow(pen, 0.9).mul(0.82).add(0.18))), vec3(1));
    const alb = moonAlbedo(vUv, nn).mul(nn.z.mul(0.12).add(0.88));
    const col = tint.mul(alb).mul(0.92).mul(lit.mul(0.94).add(0.06)).mul(ecl);
    const edge = smoothstep(1.0, 0.92, r2);
    return vec4(col, alpha.mul(edge).mul(max(lit, 0.18)));
  })();
  return n;
}

/* ----------------------------------------------------------------- smoke as sprites ----------------------------------------------------------------- */

const SPRITES = new WeakMap(); // Points -> { sprite, attrs: [[source, node]] }
/** render/smoke.js's material (tag 'smoke') for its points drawn as sprites: the colour per cell, the wisps, the round puff. */
function smokeSpriteMaterial(points) {
  const m = points.material;
  const U = m.uniforms;
  const G = points.geometry;
  // (instanced copies over the same arrays: each sprite one cell; sent again when the points' own change)
  const inst = (k) => {
    const src = G.getAttribute(k);
    return [src, new THREE.InstancedBufferAttribute(src.array, src.itemSize).setUsage(THREE.DynamicDrawUsage)];
  };
  const A = [inst('position'), inst('aColor'), inst('aWisp')];
  const pos = instancedBufferAttribute(A[0][1], 'vec3');
  const col = instancedBufferAttribute(A[1][1], 'vec4');
  const wispA = instancedBufferAttribute(A[2][1], 'float');
  const time = R(U.uTime, 'float');
  const h13 = (p0) => {
    let p = fract(p0.mul(0.1031));
    p = p.add(dot(p, p.zyx.add(31.32)));
    return fract(p.x.add(p.y).mul(p.z));
  };
  const vn3 = (p) => {
    const i = floor(p);
    const f0 = fract(p);
    const f = f0.mul(f0).mul(f0.mul(-2).add(3));
    const h = (a, b, c) => h13(i.add(vec3(a, b, c)));
    return mix(mix(mix(h(0, 0, 0), h(1, 0, 0), f.x), mix(h(0, 1, 0), h(1, 1, 0), f.x), f.y), mix(mix(h(0, 0, 1), h(1, 0, 1), f.x), mix(h(0, 1, 1), h(1, 1, 1), f.x), f.y), f.z);
  };
  const q = pos.mul(vec3(0.45, 0.28, 0.45)).add(vec3(0, time.mul(-0.35), time.mul(0.12)));
  const nz = vn3(q).mul(0.65).add(vn3(q.mul(2.3).add(7)).mul(0.35));
  const wisp = mix(1.0, smoothstep(0.38, 0.72, nz), wispA);
  const angR = h13(pos.mul(3.7)).mul(6.2832);
  const vCol = varying(vec4(col.xyz, col.w.mul(wisp)));
  const vWisp = varying(vec3(cos(angR), sin(angR), wispA));
  const n = new PointsNodeMaterial({ transparent: true, depthWrite: false, sizeAttenuation: true });
  n.name = 'tsl:smoke';
  n.positionNode = pos;
  // (the GL point's size: uSize × uScale / depth, uScale half the canvas's height: the sprite's size in metres, attenuated)
  n.sizeNode = select(col.w.mul(wisp).lessThan(0.004), float(0), R(U.uSize, 'float').mul(float(1).sub(wispA.mul(0.25))));
  n.colorNode = Fn(() => {
    let p = uv().sub(0.5);
    const d = vWisp.xy;
    const pw = vec2(dot(p, d), dot(p, vec2(d.y.negate(), d.x)).mul(mix(1.0, 2.2, vWisp.z)));
    p = select(vWisp.z.greaterThan(0), pw, p);
    const r2 = dot(p, p).mul(4);
    If(r2.greaterThan(1), () => Discard());
    return vec4(vCol.xyz, vCol.w.mul(exp(r2.mul(-2.5))).mul(float(1).sub(r2)));
  })();
  return { n, attrs: A };
}
/** The sprite a tagged THREE.Points is drawn with on this path (made once; its buffers re-sent when the points' change). */
export function spritesFor(points) {
  let S = SPRITES.get(points);
  if (!S) {
    const { n, attrs } = smokeSpriteMaterial(points);
    const sprite = new Sprite(n);
    sprite.frustumCulled = false;
    sprite.renderOrder = points.renderOrder;
    S = { sprite, attrs, ver: attrs.map(() => -1) };
    SPRITES.set(points, S);
  }
  const G = points.geometry;
  S.sprite.count = G.getAttribute('position').count;
  S.attrs.forEach(([src, copy], i) => {
    if (src.version !== S.ver[i]) {
      copy.needsUpdate = true;
      S.ver[i] = src.version;
    }
  });
  S.sprite.matrixWorld.copy(points.matrixWorld);
  S.sprite.visible = points.visible;
  return S.sprite;
}
/** Points with a material tagged for sprites ('smoke') drawn as their sprites: the renderer's object hook (once). */
export function pointsAsSprites(renderer) {
  if (!renderer?.setRenderObjectFunction || renderer.__tslSprites) return false;
  const base = renderer.getRenderObjectFunction?.() ?? null;
  renderer.setRenderObjectFunction((object, scene, camera, geometry, material, group, lightsNode, clippingContext, passId) => {
    if (object.isPoints && object.material?.userData?.tsl === 'smoke') {
      const s = spritesFor(object);
      object = s;
      geometry = s.geometry;
      material = s.material;
    }
    if (base) return base(object, scene, camera, geometry, material, group, lightsNode, clippingContext, passId);
    return renderer.renderObject(object, scene, camera, geometry, material, group, lightsNode, clippingContext, passId);
  });
  renderer.__tslSprites = true;
  return true;
}

/* -------------------------------------------------------------------- the clouds -------------------------------------------------------------------- */

/**
 * render/clouds.js SKY_CLOUDS_GLSL's flat layer on the dome's colour col along d (U: the dome's uniforms, the clouds'
 * among them): the layer bent down to the horizon, shaded from the field (a second look towards the light), its silver
 * lining and dark underside, lightning inside, faded into the haze far off. The stand-in for the volume on this path.
 */
export function skyClouds(U, col, d) {
  const cover = R(U.uCloudCover, 'float');
  const base = R(U.uCloudBase, 'float'), thick = R(U.uCloudThick, 'float'), dark = R(U.uCloudDark, 'float'), range = R(U.uCloudRange, 'float');
  const march = R(U.uCloudMarchDir, 'vec3'), ldir = R(U.uCloudLightDir, 'vec3');
  const light = R(U.uCloudLight, 'color'), top = R(U.uCloudAmbTop, 'color'), bot = R(U.uCloudAmbBot, 'color'), haze = R(U.uCloudHaze, 'color'), glow = R(U.uCloudGlow, 'color');
  const flash = R(U.uCloudFlash, 'vec4');
  const rise = base.sub(cameraPosition.y);
  const t = max(rise, 0.0).div(max(d.y, 0.0).add(0.045));
  const hit = cameraPosition.xz.add(d.xz.mul(t));
  const den = cloudDensity(hit);
  const sh = cloudDensity(hit.add(march.xz.div(max(march.y, 0.02)).mul(thick).mul(0.35)));
  const od = den.mul(0.6).add(sh.mul(1.4)).mul(dark.add(1));
  const mu = max(dot(d, ldir), 0.0);
  const lt = exp(od.negate()).mul(pow(mu, 8.0).mul(2.5).add(0.7)).add(exp(od.mul(-0.22)).mul(0.3));
  let cc = light.mul(lt).add(mix(top, bot, den.mul(0.8))).add(glow.mul(mu.mul(0.65).add(0.35))).mul(float(1).sub(dark.mul(0.55)));
  const fp = vec3(hit.x, base.add(thick.mul(0.3)), hit.y).sub(flash.xyz);
  const r2 = dot(fp, fp).mul(1.2e-5);
  cc = cc.add(vec3(0.72, 0.8, 1.0).mul(flash.w.div(r2.mul(r2).add(1))).mul(den));
  cc = mix(haze, cc, exp(t.negate().div(range)));
  const a = float(1).sub(exp(den.mul(-3.5))).mul(smoothstep(0.0, 0.06, d.y)).mul(float(1).sub(smoothstep(0.75, 1.0, t.div(range))));
  const on = step(1e-6, cover).mul(step(0.0, d.y)).mul(step(1e-6, rise));
  return mix(col, cc, a.mul(on));
}

/* --------------------------------------------------------------- the newer sky --------------------------------------------------------------- */

// render/sky.js domeFrag's mwHash, mwNoise
const mwHash = (p0) => {
  const p = fract(p0.mul(0.3183099).add(0.1)).mul(17.0);
  return fract(p.x.mul(p.y).mul(p.z).mul(p.x.add(p.y).add(p.z)));
};
const mwNoise = (x) => {
  const i = floor(x), f0 = fract(x), f = f0.mul(f0).mul(f0.mul(-2).add(3));
  const h = (a, b, c) => mwHash(i.add(vec3(a, b, c)));
  return mix(mix(mix(h(0, 0, 0), h(1, 0, 0), f.x), mix(h(0, 1, 0), h(1, 1, 0), f.x), f.y), mix(mix(h(0, 0, 1), h(1, 0, 1), f.x), mix(h(0, 1, 1), h(1, 1, 1), f.x), f.y), f.z);
};
/**
 * render/sky.js's dome by day and night beyond the keyed gradient, from the dome's own uniforms (U: SkyRenderer.uniforms): the
 * physical sky (the sky-view LUT, its share, gain and peak; its texture swapped as the baker finishes), the Milky Way (the
 * galactic frame, its octaves by the tier), the eclipse. Each step as domeFrag's, in its order (tslMaterials.js skyMaterial).
 */
export function skyPhysical(U) {
  const K = R(U.uSkyLutK, 'vec4'), sun = R(U.uSkyLutSun, 'vec2'), peak = R(U.uSkyLutPeak, 'float');
  const gal = R(U.uGal, 'mat3'), milky = R(U.uMilky, 'float'), oct = R(U.uMilkyOct, 'float');
  const ecl = R(U.uEcl, 'vec4'), eMoon = R(U.uEclMoon, 'vec3');
  /** domeFrag skyLut: the LUT's radiance along d, its brightness capped at the keyed sky's peak. */
  const lutAt = (d) => {
    const zh = K.z, beta = K.w;
    const z = acos(clamp(d.y, -1.0, 1.0));
    const v = select(z.lessThanEqual(zh), float(1).sub(sqrt(max(0.0, float(1).sub(z.div(zh))))).mul(0.5), sqrt(clamp(z.sub(zh).div(beta), 0.0, 1.0)).mul(0.5).add(0.5));
    const u = sqrt(clamp(dot(normalize(d.xz.add(1e-5)), sun).negate().mul(0.5).add(0.5), 0.0, 1.0));
    const L = liveTexture(U.uSkyLut, vec2(u, v)).rgb.mul(K.y);
    return L.mul(min(1.0, peak.div(max(dot(L, vec3(0.2126, 0.7152, 0.0722)), 1e-5))));
  };
  /** domeFrag milkyWay: the band along the galactic equator, the bulge, the star clouds, the dust lanes (the Great Rift). */
  const milkyAt = (d) => {
    const g = gal.mul(d);
    const b = asin(clamp(g.z, -1.0, 1.0));
    const l = atan(g.y, g.x);
    const cl = cos(l);
    const w = cl.mul(0.5).add(0.5).mul(0.05).add(0.09);
    const band = exp(b.mul(b).negate().div(w.mul(w)));
    const bulge = exp(l.mul(l).negate().div(0.12).sub(b.mul(b).div(0.026)));
    const bright = cl.mul(0.5).add(0.5).mul(0.55).add(0.45).add(exp(pow(l.sub(1.35).div(0.35), 2.0).negate()).mul(0.3));
    const o1 = step(0.5, oct), o2 = step(1.5, oct), o3 = step(2.5, oct);
    const n1 = mix(0.5, mwNoise(g.mul(17.0)), o1);
    const n = mix(n1, n1.mul(0.55).add(mwNoise(g.mul(43.0)).mul(0.45)), o2);
    const d1 = mix(0.5, mwNoise(g.mul(26.0).add(3.1)), o1);
    const dust = mix(d1, d1.mul(0.65).add(mwNoise(g.mul(70.0)).mul(0.35)), o3);
    let m = band.mul(bright).mul(n.mul(0.8).add(0.45)).add(bulge.mul(n.mul(0.5).add(0.7)));
    const rift = exp(pow(b.sub(0.03).sub(sin(l.mul(3.0)).mul(0.02)).div(0.025), 2.0).negate()).mul(smoothstep(1.3, 0.5, abs(l.sub(0.35))));
    m = m.mul(float(1).sub(rift.mul(0.8).mul(smoothstep(0.25, 0.65, dust))).sub(band.mul(0.35).mul(smoothstep(0.55, 0.85, dust))));
    return mix(vec3(0.62, 0.68, 0.85), vec3(0.95, 0.82, 0.62), bulge).mul(max(m, 0.0));
  };
  return {
    /** The physical sky over the keyed one by day (its share K.x), none below the horizon. */
    lut: (col, d, h) => mix(col, lutAt(d), K.x.mul(smoothstep(-SKY_RULES.dome.below, 0.0, h)).mul(step(1e-6, K.x))),
    /** The Milky Way, faint, over the night's dark. */
    milky: (col, d, h) => col.add(milkyAt(d).mul(milky).mul(0.016).mul(smoothstep(0.0, 0.25, h)).mul(step(1e-6, milky))),
    /** In an eclipse, how much of the sun's disc the moon's covers at the disc's point q (sr, su: the disc's frame), c its cosine. */
    cover: (q, sr, su, c) => {
      const qm = vec2(dot(eMoon, sr), dot(eMoon, su)).div(max(ecl.x, 1e-6));
      const km = ecl.y.div(max(ecl.x, 1e-6));
      return smoothstep(km.add(0.025), km.sub(0.025), length(q.sub(qm))).mul(step(1e-6, ecl.y)).mul(step(0.9, c));
    },
    /** The corona and the prominences round the covered sun, the moon's black disc, totality's sunset all round. */
    eclipse: (col, q, r, c, h, cover) => {
      const a = atan(q.y, q.x);
      const str = sin(a.mul(2.0).add(1.3)).mul(0.5).add(0.5).mul(sin(a.mul(9.0).add(0.7)).mul(0.45).add(0.55)).mul(sin(a.mul(23.0)).mul(0.3).add(0.7)).mul(0.5).add(0.5);
      const ro = max(r, 1.0);
      const cor = pow(ro, -7.0).mul(2.2).add(pow(ro, -2.6).mul(0.6).mul(str)).mul(smoothstep(0.97, 1.03, r));
      const prom = vec3(1.0, 0.22, 0.35).mul(smoothstep(1.09, 1.0, r)).mul(smoothstep(0.97, 1.0, r)).mul(pow(max(0.0, sin(a.mul(7.0).add(2.0)).mul(sin(a.mul(13.0).add(0.5)))), 3.0)).mul(3.0);
      const on = step(1e-6, ecl.z).mul(step(0.9, c));
      let out = col.add(vec3(0.92, 0.95, 1.0).mul(cor).add(prom).mul(ecl.z).mul(float(1).sub(cover)).mul(on));
      out = mix(out, out.mul(0.03), cover.mul(ecl.z).mul(on));
      return out.add(vec3(1.0, 0.52, 0.22).mul(ecl.w).mul(0.09).mul(exp(max(h, 0.0).mul(-8.0))).mul(smoothstep(-0.06, 0.01, h)).mul(step(1e-6, ecl.w)));
    },
  };
}
