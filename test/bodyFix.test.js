// The lean muscled body as the lead's shot shows it (FEAT-379, WP-BODYFIX; docs/engine/people/body.md "The lean muscled
// body fixed"): human.html?n=1&body=male&dress=gym&dist=2.2&pitch=-5&fatness=0.1&muscle=0.9 after WP-BODYSCULPT2 still
// showed one upper arm a balloon, the pecs two round low masses with a crease under each, red streaks over the collarbones,
// chest, elbow and ribs, ragged elbows, no body hair, and a figure program grown by the night's packages. Each check below
// measures what the shot showed, on the figure human.html builds (its pose, its camera).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { sexBody, setFatness, setMuscle } from '../src/sim/bodyDesign.js';
import { RELIEF_FEATURES, reliefAt, reliefVec, BODY_RELIEF_GLSL, RELIEF_TINT, RELIEF_RED, RELIEF_BUMP } from '../src/render/skinRelief.js';
import { HAIR_LOOK, BODY_HAIR_GLSL } from '../src/render/bodySkin.js';
import { SKIN_FRAG_FN } from '../src/operator/skinShader.js';
import { HAND_FRAG_FN } from '../src/operator/handShader.js';
import { glStandIn, canvasStandIn, preprocess } from './helpers/glStandIn.mjs';
import SCULPT from '../src/files/rules/bodySculpt.json' with { type: 'json' };

const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
globalThis.document ??= { createElement: () => ({ getContext: () => ctx }) };

/** human.html's body (bodyOn: &body=male&fatness=0.1&muscle=0.9). */
const shotBody = () => setMuscle(setFatness(sexBody('male'), 0.1), 0.9);

/** Edges of one set of triangles piercing others of the set (sharing no vertex): the mesh folded through itself. */
function selfHits(I, pos, tris, cell = 0.01) {
  const box = (t) => {
    const mn = [9, 9, 9], mx = [-9, -9, -9];
    for (let e = 0; e < 3; e++) for (let k = 0; k < 3; k++) (mn[k] = Math.min(mn[k], pos[I[t + e] * 3 + k])), (mx[k] = Math.max(mx[k], pos[I[t + e] * 3 + k]));
    return [mn, mx];
  };
  const B = tris.map(box), V = (v) => [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const segTri = (p, q, A, Bv, C) => {
    const e1 = sub(Bv, A), e2 = sub(C, A), d = sub(q, p), h = cr(d, e2), det = dt(e1, h);
    if (Math.abs(det) < 1e-12) return false;
    const f = 1 / det, s = sub(p, A), u = f * dt(s, h);
    if (u < 0 || u > 1) return false;
    const qq = cr(s, e1), v = f * dt(d, qq);
    if (v < 0 || u + v > 1) return false;
    const t = f * dt(e2, qq);
    return t > 0 && t < 1;
  };
  const grid = new Map();
  B.forEach(([mn, mx], i) => {
    for (let x = Math.floor(mn[0] / cell); x <= Math.floor(mx[0] / cell); x++)
      for (let y = Math.floor(mn[1] / cell); y <= Math.floor(mx[1] / cell); y++)
        for (let z = Math.floor(mn[2] / cell); z <= Math.floor(mx[2] / cell); z++) {
          const k = x + ',' + y + ',' + z;
          if (!grid.has(k)) grid.set(k, []);
          grid.get(k).push(i);
        }
  });
  const seen = new Set(), hit = new Set();
  for (const arr of grid.values())
    for (const i of arr)
      for (const j of arr) {
        const ti = tris[i], tj = tris[j];
        if (i === j || hit.has(ti) || seen.has(ti * 1e7 + tj)) continue;
        seen.add(ti * 1e7 + tj);
        const vi = [I[ti], I[ti + 1], I[ti + 2]], vj = [I[tj], I[tj + 1], I[tj + 2]];
        if (vi.some((v) => vj.includes(v))) continue;
        const [a1, b1] = B[i], [a2, b2] = B[j];
        if (a1[0] > b2[0] || a2[0] > b1[0] || a1[1] > b2[1] || a2[1] > b1[1] || a1[2] > b2[2] || a2[2] > b1[2]) continue;
        for (let e = 0; e < 3; e++) if (segTri(V(vi[e]), V(vi[(e + 1) % 3]), V(vj[0]), V(vj[1]), V(vj[2]))) (hit.add(ti), (e = 3));
      }
  return hit.size;
}

/**
 * human.html's figure (the sailor's game meshes, the kit stripped, the gym's bare chest, the boxer's guard, idle) posed;
 * from its camera (&dist=2.2&pitch=-5, yaw 12): each upper arm's area on the picture (pixels of a 400 grid), and the
 * folds through itself at each shoulder and elbow.
 */
async function posed(B) {
  const Rg = await import('../src/operator/rig.js');
  const CF = await import('../src/operator/clothFigure.js');
  const { stripKit } = await import('../src/render/bareFigure.js');
  const { dressedAs } = await import('../src/ai/archetypes.js');
  CF.DRAPE_WORKER.on = false;
  const A = await Rg.loadSailorAssets({ lod: 'game', sync: true });
  await Rg.loadAnatAssets({ lod: 'game', sync: true });
  const fig = new Rg.OperatorFigure(A, { zones: false, loadout: 'unarmed' });
  fig.autoDetail = false;
  stripKit(fig, A);
  fig.setLooks({ skin: 'light', hair: 'short', seed: 7 });
  fig.weapon = 'fists';
  fig.setBody(B);
  fig.setLooks({ ...(fig.looks ?? {}), cloth: dressedAs('gym', 7, { top: false }).looks.cloth });
  fig.play('idle', { fade: 0 });
  await new Promise((r) => setTimeout(r, 30));
  for (let i = 0; i < 60; i++) fig.update(1 / 60);
  fig.group.updateMatrixWorld(true);
  let body;
  fig.group.traverse((o) => {
    if (o.isSkinnedMesh && o.visible && o.material === fig.mat && o.geometry.attributes.position.count > 20000 && o.geometry.attributes.aG) body = body && body.geometry.attributes.position.count > o.geometry.attributes.position.count ? body : o;
  });
  const head = fig.bones.head.getWorldPosition(new THREE.Vector3());
  const d = 2.2, yaw = (12 * Math.PI) / 180, pitch = (-5 * Math.PI) / 180, low = Math.min(0.75, Math.max(0, (d - 0.9) * 0.32));
  const c = head.clone().add(new THREE.Vector3(0, 0.035 - low, 0));
  const cam = new THREE.PerspectiveCamera(24, 16 / 9, 0.05, 50);
  cam.position.set(c.x + Math.sin(yaw) * Math.cos(pitch) * d, c.y + 0.02 + Math.sin(pitch) * d, c.z + Math.cos(yaw) * Math.cos(pitch) * d);
  cam.lookAt(c);
  cam.updateMatrixWorld();
  cam.updateProjectionMatrix();
  const g = body.geometry, G = g.attributes.aG.array, I = g.index.array, P0 = (g.userData.fleshOf ?? g).attributes.position.array;
  const n = g.attributes.position.count, S = new Float32Array(n * 2), W = new Float32Array(n * 3), v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    body.getVertexPosition(i, v);
    v.applyMatrix4(body.matrixWorld);
    W.set([v.x, v.y, v.z], i * 3);
    v.project(cam);
    S[i * 2] = v.x;
    S[i * 2 + 1] = v.y;
  }
  const res = 400, cov = { R: new Set(), L: new Set() }, sh = { R: [], L: [] }, el = { R: [], L: [] };
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t];
    if (Math.round(G[a * 2]) !== 1) continue;
    const tt = G[a * 2 + 1], s = P0[a * 3] < 0 ? 'R' : 'L';
    if (tt >= -0.3 && tt <= 0.5) sh[s].push(t);
    if (tt >= 0.75 && tt <= 1.3) el[s].push(t);
    if (tt > 0.95) continue;
    const xs = [0, 1, 2].map((e) => S[I[t + e] * 2] * res), ys = [0, 1, 2].map((e) => S[I[t + e] * 2 + 1] * res);
    for (let x = Math.floor(Math.min(...xs)); x <= Math.ceil(Math.max(...xs)); x++)
      for (let y = Math.floor(Math.min(...ys)); y <= Math.ceil(Math.max(...ys)); y++) {
        const e = (i, j) => (xs[j] - xs[i]) * (y + 0.5 - ys[i]) - (ys[j] - ys[i]) * (x + 0.5 - xs[i]);
        const w0 = e(0, 1), w1 = e(1, 2), w2 = e(2, 0);
        if ((w0 >= 0 && w1 >= 0 && w2 >= 0) || (w0 <= 0 && w1 <= 0 && w2 <= 0)) cov[s].add(x + ',' + y);
      }
  }
  return { area: { R: cov.R.size, L: cov.L.size }, shoulder: { R: selfHits(I, W, sh.R), L: selfHits(I, W, sh.L) }, elbow: { R: selfHits(I, W, el.R), L: selfHits(I, W, el.L) }, uBH: [...fig.mat.userData.uBH.value] };
}
let POSED = null;
const posedPair = async () => (POSED ??= { avg: await posed(null), m: await posed(shotBody()) });

test('1. the upper arms: baked the same on both sides; posed and seen as the shot sees them, neither a balloon, no fold at the shoulder', async () => {
  const Rg = await import('../src/operator/rig.js');
  const SL = await import('../src/operator/sculptLayers.js');
  const anat = await Rg.loadAnatAssets({ lod: 'game', sync: true });
  const g = anat[0], P = g.attributes.position.array, G = g.attributes.aG.array;
  const { pos } = SL.bakeBody(g, shotBody(), 'person');
  const st = { R: [0, 0, 0], L: [0, 0, 0] };
  for (let i = 0; i < P.length / 3; i++) {
    if (Math.round(G[i * 2]) !== 1 || G[i * 2 + 1] >= 1) continue;
    const d = Math.hypot(pos[i * 3] - P[i * 3], pos[i * 3 + 1] - P[i * 3 + 1], pos[i * 3 + 2] - P[i * 3 + 2]);
    const s = st[P[i * 3] < 0 ? 'R' : 'L'];
    (s[0] = Math.max(s[0], d)), (s[1] += d), s[2]++;
  }
  const mean = (s) => s[1] / s[2];
  console.log(`# upper arm out: right ${(st.R[0] * 1000).toFixed(1)} mm (mean ${(mean(st.R) * 1000).toFixed(1)}), left ${(st.L[0] * 1000).toFixed(1)} mm (mean ${(mean(st.L) * 1000).toFixed(1)})`);
  assert.ok(Math.abs(st.R[0] - st.L[0]) < 0.1 * st.R[0] && Math.abs(mean(st.R) - mean(st.L)) < 0.05 * mean(st.R), 'the bake the same on both sides (no channel counted twice on one)');
  assert.ok(st.R[0] < 0.024 && st.L[0] < 0.024, 'within a muscled man\'s');
  // the deltoid's cap: its share on the arm and kept off the armpit (src/files/rules/bodySculpt.json shape.deltoid)
  assert.ok(SCULPT.shape.deltoid.arm < 1 && SCULPT.shape.deltoid.armpit[0] > -0.3);
  const { avg, m } = await posedPair();
  const kR = m.area.R / avg.area.R, kL = m.area.L / avg.area.L;
  console.log(`# posed, from the shot's camera: the upper arm's area over the average man's: right ${kR.toFixed(2)}, left ${kL.toFixed(2)} (before WP-BODYFIX 1.19, 1.33-1.40); folds at the shoulder ${JSON.stringify(m.shoulder)} (average ${JSON.stringify(avg.shoulder)}; before 84-172 on the right)`);
  assert.ok(kL < 1.31 && kR < 1.31, 'neither upper arm a balloon from the shot\'s camera (the one pointing at it seen end on, the deltoid\'s cap a ball)');
  for (const s of ['R', 'L']) assert.ok(m.shoulder[s] <= avg.shoulder[s] + 25, `no fold through itself at the ${s} shoulder: ${m.shoulder[s]}`);
});

test('2. the pecs: a plate even to its top, its lower edge low and soft: no round mass low on the chest, no trench or crease under it', async () => {
  const Rg = await import('../src/operator/rig.js');
  const SL = await import('../src/operator/sculptLayers.js');
  const anat = await Rg.loadAnatAssets({ lod: 'game', sync: true });
  const g = anat[0], P = g.attributes.position.array, G = g.attributes.aG.array, N = g.attributes.normal.array;
  const { pos } = SL.bakeBody(g, shotBody(), 'person');
  // the move out along the normal by height, on the plate's middle (x 9 cm): its profile
  const prof = [];
  for (let y = 1.12; y <= 1.425; y += 0.01) {
    let s = 0, c = 0;
    for (let i = 0; i < P.length / 3; i++) {
      if (Math.round(G[i * 2]) !== 0 || N[i * 3 + 2] < 0.3 || Math.abs(Math.abs(P[i * 3]) - 0.09) > 0.008 || Math.abs(P[i * 3 + 1] - y) > 0.006) continue;
      s += (pos[i * 3] - P[i * 3]) * N[i * 3] + (pos[i * 3 + 1] - P[i * 3 + 1]) * N[i * 3 + 1] + (pos[i * 3 + 2] - P[i * 3 + 2]) * N[i * 3 + 2];
      c++;
    }
    prof.push({ y, d: c ? s / c : 0 });
  }
  const top = Math.max(...prof.map((q) => q.d)), at = prof.find((q) => q.d === top).y;
  const under = Math.min(...prof.filter((q) => q.y < at && q.y > at - 0.085).map((q) => q.d));
  const hi = prof.find((q) => Math.abs(q.y - 1.36) < 0.004).d;
  console.log(`# the pec's middle: most ${(top * 1000).toFixed(1)} mm at y ${at.toFixed(2)}, the least in 8 cm under it ${(under * 1000).toFixed(1)} mm (before -15), at its top (1.36) ${(hi * 1000).toFixed(1)} mm`);
  assert.ok(under > -0.005, 'no trench under the plate (the lean man\'s chest fat taken off under its edge)');
  assert.ok(hi > 0.8 * top, 'full to its top: a plate, not a round mass low on the chest');
  assert.ok(at > 1.28, 'its fullest high, not low like a breast');
  // its edge's groove shallow, its fade long (the rules), the lower edge under the nipple's line at the middle
  const S = SCULPT.shape.pec;
  assert.ok(S.groove < 0.5 && S.fadeLow[1] - S.fadeLow[0] >= 0.35 && S.low[2] > 0);
});

test('3. no red streaks: the bones\', veins\' and tendons\' relief in the red light\'s normal too; its tint bluish', () => {
  // the light under the skin's red is lit by sN0 (operator/shader.js): with the relief left out of it, each ridge's side away
  // from the light kept its red while green and blue fell: a saturated red line. Modelled as the shader's wrap (sw .42, .16,
  // .1; red by sN0, green and blue by the bumped normal) across the clavicle's ridge, the light 50° off the skin's normal; the relief's height × skinRelief.json bump.
  const sw = [0.42, 0.16, 0.1], alb = [0.62, 0.43, 0.33], k = reliefVec(shotBody().layers);
  const L = [0, Math.sin((50 * Math.PI) / 180), Math.cos((50 * Math.PI) / 180)];
  const sat = (follow, bump) => {
    let most = 0;
    for (let s = -0.02; s <= 0.02; s += 0.0005) {
      // across the clavicle (its axis about z, its line about x): up and down through it at x 9 cm
      const p = [0.09, 1.445 + s, 0.05], dy = 0.0002;
      const h0 = reliefAt(RELIEF_FEATURES, [p[0], p[1] - dy, p[2]], 0, k)[0], h1 = reliefAt(RELIEF_FEATURES, [p[0], p[1] + dy, p[2]], 0, k)[0];
      const gy = ((h1 - h0) / (2 * dy)) * 1.4 * bump;
      const nb = [0, -gy, 1], l = Math.hypot(...nb), n = nb.map((x) => x / l);
      const n0b = [0, -gy * follow, 1], l0 = Math.hypot(...n0b), n0 = n0b.map((x) => x / l0);
      const nl = n[1] * L[1] + n[2] * L[2], nl0 = n0[1] * L[1] + n0[2] * L[2];
      const c = [nl0, nl, nl].map((x, i) => alb[i] * Math.min(1, Math.max(0, (x + sw[i]) / (1 + sw[i]))));
      most = Math.max(most, (c[0] - Math.min(c[1], c[2])) / Math.max(1e-6, c[0]));
    }
    return most;
  };
  const flat = (alb[0] * (L[2] + sw[0]) / (1 + sw[0]) - alb[2] * (L[2] + sw[2]) / (1 + sw[2])) / (alb[0] * (L[2] + sw[0]) / (1 + sw[0]));
  const before = sat(0, 1), now = sat(RELIEF_RED, RELIEF_BUMP);
  console.log(`# red's saturation across the clavicle: flat skin ${flat.toFixed(2)}, the relief out of the red's normal (before) ${before.toFixed(2)}, now ${now.toFixed(2)}`);
  assert.ok(before > flat + 0.15, 'the check sees the streak as it was');
  assert.ok(now < flat + 0.08, 'no saturated red beside the ridge');
  // the shader: sN0 bumped by shM, which the relief, the veins and the tendons add to (the body's and the hand's)
  assert.ok(RELIEF_RED >= 0.9 && RELIEF_BUMP > 0.4 && RELIEF_BUMP <= 1);
  assert.match(SKIN_FRAG_FN, /bodyRelief\(p,rg,uSkR\);rl\.x\*=[\d.]+;sh\+=rl\.x;shM\+=rl\.x;/);
  assert.match(SKIN_FRAG_FN, /sh\+=([\d.]+)\*v;shM\+=\1\*v;/);
  assert.match(SKIN_FRAG_FN, /shM\+=[\d.]+\*te\*uSkL\.y/);
  assert.match(HAND_FRAG_FN, /shM\+=\.0013\*v/);
  // the veins' tint bluish (blue over red), the relief's too
  assert.ok(RELIEF_TINT[2] > RELIEF_TINT[0] && RELIEF_TINT[0] < 1, `the relief's tint ${RELIEF_TINT}`);
  assert.match(SKIN_FRAG_FN, /sc=mix\(sc,sc\*vec3\(\.76,\.83,1\.04\),v\*\.5\)/);
});

test('3b. the operator program: sN0 from shM (the relief), the bump from sh', async () => {
  const { makeOperatorMaterial } = await import('../src/operator/shader.js');
  const m = makeOperatorMaterial();
  // (WP-SKINNING: the figure's program carries three's skinning chunks, which operator/dqSkin.js patches round)
  const sh = { uniforms: {}, vertexShader: '#include <common>\n#include <skinning_pars_vertex>\n#include <beginnormal_vertex>\n#include <skinbase_vertex>\n#include <skinnormal_vertex>\n#include <begin_vertex>\n#include <skinning_vertex>', fragmentShader: ['common', 'color_fragment', 'roughnessmap_fragment', 'metalnessmap_fragment', 'lights_physical_fragment', 'emissivemap_fragment', 'aomap_fragment', 'normal_fragment_maps', 'lights_physical_pars_fragment'].map((k) => `#include <${k}>`).join('\n') };
  m.onBeforeCompile(sh);
  assert.match(sh.fragmentShader, /sN0=bumpN\(-vViewPosition,normal,shM\*[\d.]+\);normal=bumpN\(-vViewPosition,normal,sh\*1\.4\);/);
  assert.match(sh.fragmentShader, /float sr,sm,sh,shM;/);
  assert.match(sh.fragmentShader, /sh=0\.;shM=0\.;/);
});

test('4. the elbows: a bent elbow\'s upper arm and forearm folded into each other no more than the average man\'s', async () => {
  const { avg, m } = await posedPair();
  const a = avg.elbow.R + avg.elbow.L, b = m.elbow.R + m.elbow.L;
  console.log(`# folds at the elbows: the shot's man ${JSON.stringify(m.elbow)} (before WP-BODYFIX about 51 and 145), the average man ${JSON.stringify(avg.elbow)}`);
  assert.ok(b <= a * 1.2 + 10, `the elbows' folds ${b} against the average man's ${a}`);
  const C = SCULPT.shape.crease;
  assert.ok(C.k > 0.5 && C.t[0] < 0.85 && C.t[3] > 1.15, 'the inside of the elbow thinned (shape.crease)');
});

test('5. body hair on this man and to be seen from 2.2 m: his growth in his uniforms, its tint far enough to read', async () => {
  const { avg, m } = await posedPair();
  void avg;
  const [arms, chest] = m.uBH;
  assert.ok(arms > 0.4 && chest > 0.3, `human.html's man has his body hair: ${m.uBH}`);
  // far (the strands finer than the pixel at 2.2 m: freq × the pixel's footprint over 0.45) the darkening is d × cover × far
  const px = (2 * 2.2 * Math.tan((12 * Math.PI) / 180)) / 1080;
  assert.ok(HAIR_LOOK.freq * px * Math.SQRT2 > 0.45, 'at 2.2 m the strands are the far tint');
  const fore = arms * HAIR_LOOK.cover * HAIR_LOOK.far, ch = chest * HAIR_LOOK.cover * HAIR_LOOK.far;
  console.log(`# far off, his forearms ${(fore * 100).toFixed(0)} % of the way to the hair's colour, his chest ${(ch * 100).toFixed(0)} % (before 13 %, 7 %)`);
  assert.ok(fore >= 0.25 && ch >= 0.18, 'enough to read as hair at the shot\'s distance');
  assert.ok(HAIR_LOOK.patch.amount > 0.2, 'in patches, not a flat tint');
  // the strands' noise worked out only where they are drawn
  assert.match(BODY_HAIR_GLSL, /float a=aF\(F\),s=0\.;if\(a>0\.\)\{float n=vn\(q\)/);
});

test('6. the figure\'s program: the relief one loop (not 29 inlined copies), culled per line; within the night\'s size; its samplers few', async () => {
  const { makeOperatorMaterial } = await import('../src/operator/shader.js');
  const { gl, sources } = glStandIn();
  const R = new THREE.WebGLRenderer({ canvas: canvasStandIn(), context: gl });
  R.shadowMap.enabled = true;
  const geo = new THREE.BoxGeometry(), n = geo.attributes.position.count;
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(n * 4), 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Float32Array(n * 4).fill(0.25), 4));
  const bone = new THREE.Bone(), mesh = new THREE.SkinnedMesh(geo, makeOperatorMaterial());
  mesh.add(bone);
  mesh.bind(new THREE.Skeleton([bone]));
  const S = new THREE.Scene();
  const L = new THREE.DirectionalLight();
  L.castShadow = true;
  S.add(mesh, L, new THREE.HemisphereLight());
  R.compile(S, new THREE.PerspectiveCamera());
  const f = preprocess(sources[1].src).replace(/\/\/[^\n]*/g, '').replace(/[ \t]+/g, ' ').replace(/\n\s*\n/g, '\n');
  const calls = (nm) => (f.match(new RegExp('\\b' + nm + '\\(', 'g')) ?? []).length;
  const samplers = [...f.matchAll(/uniform\s+sampler\w+\s+(\w+)/g)].length;
  console.log(`# the figure's fragment program: ${f.length} chars (before the night's packages 75 683; after them 85 997), rlSeg ${calls('rlSeg')} (was 30), vn ${calls('vn')}, samplers ${samplers}`);
  assert.ok(calls('rlSeg') <= 2, 'rlSeg declared and called once: the relief a loop');
  assert.match(BODY_RELIEF_GLSL, /for\(int i=0;i<uOpN\*\d+;i\+\+\)/, 'its bound one the compiler cannot see (not unrolled)');
  assert.match(BODY_RELIEF_GLSL, /if\(dot\(e,e\)>S\.w\)continue;/, 'each line skipped outside its sphere');
  assert.ok(f.length < 91500, `the fragment's text ${f.length}`); // WP-OPCOMPILE4 (FEAT-337): the batched noises (operator/shader.js vn4, fbm4: one copy of the noise for up to four) 90 627 → 91 265 in text while ~1 800 fewer inlined: 91 000 → 91 500; WP-MAINMERGE (2026-12-31): main's head and skin work (below) on top of WP-OPCOMPILE and WP-OPCOMPILE2 (the noises one call a slot, the directional lights' RE_Direct once: 87 808 → 88 664 with 89 000): 88 664 → 90 874, the bound main's own 91 000; WP-FACELIGHT (FEAT-494): the key's close map's lookup (render/shadowCascades.js figShadow) and the skin's mark (MAT_SKIN), ~89 933 → ~90 650: 90 000 → 91 000; WP-EYES2 (FEAT-494): the key light on the close eye (eyeShade.js eyKeyL, the lashes' shadow, the ruff), ~88 880 → 89 933: 89 000 → 90 000; WP-SKINMAPS (FEAT-494): the skin's micro-detail map (skinA6.js a6Tri, a6Map, a6Face, the pores' regions shared), 87 948 → ~88 880: 88 000 → 89 000; 87 500 → 88 500: the user's sweat (garment.js SWEAT_UNIFORM, 2026-12-29) +~900; WP-GPUNECKHAIR: the neck's creases' and the skin table's row moved to the vertex stage, 88 313 → 87 808: 88 500 → 88 000
  assert.ok(samplers <= 9, `${samplers} samplers (the 780M's 16 units)`); // (WP-SKINMAPS: 7 → 8, the detail map uSkD; WP-FACELIGHT: 8 → 9, the key's close map uFigSh)
});

test('6b. the relief\'s loop draws what reliefAt does (its tables and its cull)', () => {
  const arr = (nm) => [...BODY_RELIEF_GLSL.match(new RegExp(`const vec4 bodyRelief${nm}\\[\\d+\\]=vec4\\[\\d+\\]\\((.*?)\\);`))[1].matchAll(/vec4\(([^)]*)\)/g)].map((q) => q[1].split(',').map(Number));
  const A = arr('A'), B = arr('B'), N = arr('N'), Sp = arr('S'), regs = RELIEF_FEATURES.map((q) => q.region).sort((a, b) => a - b);
  const sst = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const seg = (p, a, b, nn, w) => {
    let pa = p.map((x, i) => x - a[i]);
    const s = sst(-0.05, -0.028, dot(pa, nn));
    if (s <= 0) return 0;
    let ba = b.map((x, i) => x - a[i]);
    const dp = dot(pa, nn), db = dot(ba, nn);
    pa = pa.map((x, i) => x - nn[i] * dp);
    ba = ba.map((x, i) => x - nn[i] * db);
    const t = Math.min(1, Math.max(0, dot(pa, ba) / Math.max(1e-8, dot(ba, ba))));
    const e = pa.map((x, i) => x - ba[i] * t);
    return Math.exp(-dot(e, e) / (w * w)) * s;
  };
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  let worst = 0;
  for (let it = 0; it < 40000; it++) {
    const p = [(rnd() - 0.5) * 0.4, 0.1 + rnd() * 1.4, (rnd() - 0.5) * 0.3], rg = rnd() < 0.8 ? 0 : 2, k = [1, 1, 1, 1], q = [Math.abs(p[0]), p[1], p[2]];
    let h = 0;
    for (let i = 0; i < A.length; i++) {
      if (Math.abs(rg - regs[i]) >= 0.5) continue;
      const e = q.map((x, j) => x - Sp[i][j]);
      if (dot(e, e) > Sp[i][3]) continue;
      h += k[Math.round(N[i][3])] * B[i][3] * seg(q, A[i].slice(0, 3), B[i].slice(0, 3), N[i].slice(0, 3), A[i][3]);
    }
    worst = Math.max(worst, Math.abs(h - reliefAt(RELIEF_FEATURES, p, rg, k)[0]));
  }
  assert.ok(worst < 5e-6, `the GLSL's tables against reliefAt: ${worst} m at worst`);
});
