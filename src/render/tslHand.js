import * as THREE from 'three';
import { Fn, float, vec2, vec3, uniform, attribute, varying, select, smoothstep, clamp, exp, dot, length, max, abs, floor, mod, mix, pow, sin } from 'three/tsl';
import { HAND_FRAMES } from '../operator/skinShader.js';
import { KNUCKLES } from '../operator/handShader.js';
import HANDS from '../files/rules/hands.json' with { type: 'json' };
import RELIEF from '../files/rules/skinRelief.json' with { type: 'json' };

/**
 * The hands sculpted on the WebGPU path (FEAT-378, WP-HANDSCULPT): what operator/handShader.js lays on the hands' skin in
 * GLSL, in TSL, reading the figure material's own uniforms (userData.U.uHd, uNl; the code that sets them is the same on both
 * paths: operator/handSculpt.js handState) and the same rules (hands.json plain, skinRelief.json's live weights).
 *
 *   handSurface({ color, rough, vId, vG, p, uv }) → { color, rough, h }   on the hands' skin (id 1, region 4): a nail's bed, free edge
 *                                          and polish; the back of the hand's veins, tendons and knuckles (h: the relief's
 *                                          height, m: render/tslSkin.js bumpNormal puts it on the surface's own normal,
 *                                          surfaceNormalView)
 */

/** A vec4 of a figure uniform's array (userData.U.<key>.value from its i-th vec4), in the shared object group, read each draw. */
export function slice4(key, i = 0) {
  const v = new THREE.Vector4();
  return uniform(v).onObjectUpdate(({ material }) => {
    const a = material?.userData?.U?.[key]?.value;
    if (a) v.set(a[i * 4] ?? 0, a[i * 4 + 1] ?? 0, a[i * 4 + 2] ?? 0, a[i * 4 + 3] ?? 0);
    else v.set(0, 0, 0, 0);
    return v;
  });
}
const c3 = (a) => vec3(a[0], a[1], a[2]);
const vRise = (d, w) => {
  const q = d.div(w * 3);
  return exp(q.mul(q).mul(-2.5));
};
/** skinShader.js handVeins: the arch over the metacarpals, the veins from the knuckles to it and from it to the wrist. */
function handVeins(p, H) {
  const d = p.sub(c3(H.W)), A = c3(H.A), C = c3(H.across), Bk = c3(H.back);
  const back = dot(d, Bk), u = dot(d, A).div(H.L), v = dot(d, C).div(H.Wd);
  const arch = v.mul(v).mul(0.12).add(0.45);
  let r = vRise(abs(u.sub(arch)).mul(H.L), 0.0022).mul(float(1).sub(smoothstep(0.45, 0.62, abs(v))));
  for (let k = 0; k < 3; k++) {
    const vk = sin(u.mul(9).add(k)).mul(0.05).add(-0.32 + 0.32 * k);
    r = max(r, vRise(abs(v.sub(vk)).mul(H.Wd), 0.0019).mul(smoothstep(arch.sub(0.02), arch.add(0.04), u)).mul(float(1).sub(smoothstep(0.85, 0.95, u))));
  }
  for (const sd of [-1, 1]) {
    const vk = float(0.25).mul(arch.sub(u)).negate().add(0.48).mul(sd);
    r = max(r, vRise(abs(v.sub(vk)).mul(H.Wd), 0.0023).mul(float(1).sub(smoothstep(arch.sub(0.02), arch.add(0.04), u))).mul(smoothstep(-0.15, 0, u)));
  }
  return r.mul(smoothstep(0.004, 0.009, back));
}
/** handShader.js handSkin's tendons and knuckles for one hand: { te, kb }. */
function tendonsKnuckles(p, H, K) {
  const W = c3(H.W), C = c3(H.across), Bk = c3(H.back);
  let te = float(0), kb = float(0);
  for (const k of K) {
    const Kv = c3(k);
    const S = W.add(C.mul(dot(Kv.sub(W), C).mul(0.35)));
    let e = Kv.sub(S);
    e = e.sub(Bk.mul(dot(e, Bk)));
    let q = p.sub(S);
    q = q.sub(Bk.mul(dot(q, Bk)));
    const t = clamp(dot(q, e).div(max(dot(e, e), 1e-8)), 0, 1);
    const ds = length(q.sub(e.mul(t)));
    te = max(te, exp(ds.mul(ds).div(-0.0016 * 0.0016)).mul(smoothstep(0.12, 0.32, t)).mul(float(1).sub(smoothstep(0.86, 1, t))));
    const qk = p.sub(Kv), hb = dot(qk, Bk), qp = qk.sub(Bk.mul(hb));
    kb = max(kb, exp(dot(qp, qp).div(-0.0062 * 0.0062)).mul(smoothstep(0, 0.004, hb)));
  }
  return { te, kb };
}
const FRAMES = HAND_FRAMES.map((H) => ({ ...H, A: (() => {
  const a = [H.Km[0] - H.W[0], H.Km[1] - H.W[1], H.Km[2] - H.W[2]], l = Math.hypot(...a) || 1;
  return a.map((x) => x / l);
})() }));

/** The hands' skin: a nail's bed, free edge and polish (uNl), the back of the hand's relief (uHd). → { color, rough, h }. */
export function handSurface(b) {
  // (the nails' marks: the figure's meshes all have them; a stand-in's mesh without them reads none, no warning)
  // (WP-GPUVARY: the figure's own p and uv where given, not two more varyings of the same attributes)
  const uv = b.uv ?? Fn((builder) => (builder.geometry?.hasAttribute?.('aUV') ? varying(attribute('aUV', 'vec2')) : vec2(0)))();
  const p = b.p ?? varying(attribute('position', 'vec3'));
  const on = select(abs(b.vId.sub(1)).lessThan(0.5).and(b.vG.x.greaterThan(3.5)).and(b.vG.x.lessThan(4.5)), float(1), float(0)).toVar();
  const Hd = slice4('uHd'), Vn = slice4('uVn'), sweatL = slice4('uWx', 10), sweatR = slice4('uWx', 11);
  // the back of the hand (the nearer hand's frames): veins, tendons, knuckles, raised by warmth and effort as the GLSL's
  const right = length(p.sub(c3(FRAMES[0].W))).lessThan(length(p.sub(c3(FRAMES[1].W))));
  const sw = select(right, sweatR.w, sweatL.w), ef = Vn.w;
  const vk = clamp(Hd.x.add(sw.mul(RELIEF.hands.veins.warm)).add(ef.mul(RELIEF.hands.veins.effort)), 0, 1.2);
  const tk = clamp(Hd.y.add(sw.mul(RELIEF.hands.tendons.warm)).add(ef.mul(RELIEF.hands.tendons.effort)), 0, 1.2);
  const veins = select(right, handVeins(p, FRAMES[0]), handVeins(p, FRAMES[1])).mul(vk);
  const T0 = tendonsKnuckles(p, FRAMES[0], KNUCKLES[0]), T1 = tendonsKnuckles(p, FRAMES[1], KNUCKLES[1]);
  const Bk = select(right, c3(FRAMES[0].back), c3(FRAMES[1].back)), W = select(right, c3(FRAMES[0].W), c3(FRAMES[1].W));
  const bm = smoothstep(0.002, 0.008, dot(p.sub(W), Bk));
  const te = select(right, T0.te, T1.te).mul(bm), kb = select(right, T0.kb, T1.kb).mul(bm);
  const rel = on.mul(step01(Hd.w));
  let h = veins.mul(0.0013).add(te.mul(tk).mul(0.0005)).add(kb.mul(Hd.z).mul(0.0011)).mul(rel);
  let col = mix(b.color, b.color.mul(vec3(0.76, 0.83, 1.04)), veins.mul(0.5).mul(rel));
  col = col.mul(float(1).add(te.mul(tk).mul(0.04).add(kb.mul(max(Hd.z, 0)).mul(0.05)).mul(rel)));
  // a nail: its bed, its free edge, its polish by its slot (two a vec4)
  const PL = HANDS.plain;
  const nm = smoothstep(0.04, 0.22, uv.x).mul(on), fe = smoothstep(0.33, 0.42, uv.x);
  const slot = floor(uv.y.add(0.5)).sub(1);
  let pc = float(0), pg = float(0);
  for (let i = 0; i < 5; i++) {
    const P = slice4('uNl', i);
    pc = select(abs(slot.sub(2 * i)).lessThan(0.5), P.x, select(abs(slot.sub(2 * i + 1)).lessThan(0.5), P.z, pc));
    pg = select(abs(slot.sub(2 * i)).lessThan(0.5), P.y, select(abs(slot.sub(2 * i + 1)).lessThan(0.5), P.w, pg));
  }
  let nc = mix(col, col.mul(c3(PL.bed)), PL.bedMix);
  nc = mix(nc, vec3(...PL.edge.map((x) => x ** 2.2)), fe);
  const g = pc.sub(1);
  const rgb = vec3(floor(g.div(65536)), mod(floor(g.div(256)), 256), mod(g, 256)).div(255);
  const polished = pc.greaterThan(0.5);
  nc = select(polished, pow(rgb, vec3(2.2)), nc);
  const nr = select(polished, mix(float(0.5), float(0.06), pg), float(PL.rough));
  h = h.mul(float(1).sub(nm.mul(0.85)));
  return { color: mix(col, nc, nm), rough: mix(b.rough, nr, nm), h };
}
const step01 = (x) => select(x.greaterThan(0.5), float(1), float(0));
