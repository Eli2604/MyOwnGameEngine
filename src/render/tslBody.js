import { Fn, float, vec3, select, smoothstep, clamp, floor, fract, dot, length, abs, max, mix, sqrt, fwidth } from 'three/tsl';
import { VEIN_FRAMES } from '../operator/skinShader.js';
import { HAIR_LOOK as L, WET_LOOK, WET_BASE } from './bodySkin.js';

/**
 * Body hair and wet skin on the WebGPU path (FEAT-379 stage 2, WP-BODYSCULPT2): render/bodySkin.js's GLSL in TSL, the same
 * rules (src/files/rules/bodyHair.json look, bodyWet.json look), the same uniforms of the figure's material (userData.U.uBH,
 * uBH2: sim/bodyHair.js bodyHairVec; uWx: the body weather's wet, mud, snow, sweat per region). render/tslMaterials.js
 * figureSurface puts them on the bare skin; their heights go into skinPores' relief (the normal bent from
 * surfaceNormalView(), never normalView).
 *
 *   wxRegionNode(p, vG)                          operator/skinShader.js wxRegion: the weather's region at p (a float index)
 *   bodyHairNode(s, { p, vG, BH, BH2, hair, W }) → { color, rough, h }   the strands near, their tint far, clumped wet
 *   wetSkinNode(s, { p, vG, W })                 → { color, rough, h }   the wet base, the sweat's sheen, beads, rivulets
 */

/** shader.js h31, vn: the operator's hash and value noise (their own functions in the WGSL). */
const h31 = Fn(([p0]) => {
  const p = fract(p0.mul(0.3183099).add(0.1)).mul(17).toVar();
  return fract(p.x.mul(p.y).mul(p.z).mul(p.x.add(p.y).add(p.z)));
}).setLayout({ name: 'tsl_bsH31', type: 'float', inputs: [{ name: 'p0', type: 'vec3' }] });
const vn = Fn(([x]) => {
  const i = floor(x).toVar(), f0 = fract(x), f = f0.mul(f0).mul(f0.mul(-2).add(3)).toVar();
  const c = (a, b, d) => h31(i.add(vec3(a, b, d)));
  return mix(mix(mix(c(0, 0, 0), c(1, 0, 0), f.x), mix(c(0, 1, 0), c(1, 1, 0), f.x), f.y), mix(mix(c(0, 0, 1), c(1, 0, 1), f.x), mix(c(0, 1, 1), c(1, 1, 1), f.x), f.y), f.z);
}).setLayout({ name: 'tsl_bsVn', type: 'float', inputs: [{ name: 'x', type: 'vec3' }] });
const c3 = (a) => vec3(a[0], a[1], a[2]);
/** shader.js aF: 1 where a noise of frequency f (per m) is coarser than the pixel, fading to 0 where finer. */
const aF = (p, f) => float(1).sub(smoothstep(0.15, 0.45, length(fwidth(p)).mul(f)));
/** bodySkin.js bsLie: along the bone on the arms (right: x < 0), else down the body. */
function lie(p, vG) {
  const F0 = VEIN_FRAMES[0], F1 = VEIN_FRAMES[1];
  const right = p.x.lessThan(0), upper = vG.y.lessThan(1);
  const arm = select(upper, select(right, c3(F0.u), c3(F1.u)), select(right, c3(F0.f), c3(F1.f)));
  return select(vG.x.greaterThan(0.5).and(vG.x.lessThan(1.5)), arm, vec3(0, 1, 0));
}

/** skinShader.js wxRegion: the body weather's region at p (bind pose) on part vG.x, along vG.y → a float index (0..17). */
export function wxRegionNode(p, vG) {
  const rg = vG.x, t = vG.y;
  const sx = select(p.x.lessThan(0), float(1), float(0));
  const back = p.z.lessThan(-0.02);
  const f = (k) => float(k);
  const trunk = select(abs(p.x).greaterThan(0.19).and(p.y.greaterThan(1.28)), sx.add(6),
    select(p.y.greaterThan(1.45), f(1), select(p.y.lessThan(0.97), select(back, f(5), f(3)), select(p.y.greaterThan(1.18), select(back, f(4), f(2)), select(back, f(4), f(3))))));
  const arm = select(t.lessThan(1), sx.add(6), select(t.lessThan(2), sx.add(8), sx.add(10)));
  const leg = select(t.lessThan(0), f(5), select(t.lessThan(1), sx.add(12), select(t.lessThan(1.85), sx.add(14), sx.add(16))));
  const head = select(p.y.lessThan(1.53), f(1), f(0));
  return select(rg.lessThan(0.5), trunk, select(rg.lessThan(1.5), arm, select(rg.lessThan(2.5), leg, select(rg.lessThan(3.5), head, select(rg.lessThan(4.5), sx.add(10), f(3))))));
}

/** bodySkin.js bhDensity: { d, U, curl }. */
function density(p, vG, BH, BH2) {
  const rg = vG.x, t = vG.y;
  const q = vec3(abs(p.x), p.y, p.z);
  const pit = BH.z.mul(float(1).sub(smoothstep(L.armpit.r * 0.45, L.armpit.r, length(q.sub(c3(L.armpit.c))))));
  const fr = smoothstep(-0.03, 0.03, p.z);
  const ch = smoothstep(L.chest.y[0], L.chest.y[1], p.y).mul(float(1).sub(smoothstep(L.chest.y[2], L.chest.y[3], p.y))).mul(float(1).sub(smoothstep(L.chest.x[0], L.chest.x[1], q.x)));
  const tr = float(1).sub(smoothstep(L.trail.x[0], L.trail.x[1], q.x)).mul(smoothstep(L.trail.y[0], L.trail.y[0] + 0.03, p.y)).mul(float(1).sub(smoothstep(L.trail.y[1] - 0.03, L.trail.y[1], p.y)));
  const bk = BH2.x.mul(smoothstep(L.back.y[0], L.back.y[1], p.y)).mul(float(1).sub(smoothstep(1.42, 1.5, p.y)));
  const trunk = max(mix(bk, BH.y.mul(max(ch, tr)), fr), pit);
  const armD = BH.x.mul(select(t.lessThan(1), t.mul(0.4).add(0.6).mul(L.arms.upper), float(1))).mul(float(1).sub(smoothstep(L.arms.wrist[0], L.arms.wrist[1], t)));
  const arm = select(t.lessThan(0.4), max(armD, pit), armD);
  const leg = BH.w.mul(select(t.lessThan(0), float(0), select(t.lessThan(1), float(L.legs.thigh), select(t.lessThan(1.85), float(L.legs.shin), float(L.legs.foot)))));
  const d = select(rg.lessThan(0.5), trunk, select(rg.lessThan(1.5), arm, select(rg.lessThan(2.5), leg, float(0))));
  return { d, U: lie(p, vG), curl: pit };
}

/**
 * bodySkin.js bodyHair: s { color, rough }, o { p (bind pose), vG, BH, BH2 (vec4 uniforms), hair (the head hair's colour,
 * linear; w > 0 when set), W (the region's weather vec4), uv (the briefs' mark: the figure's aUV, or null) } → { color, rough, h }.
 */
export function bodyHairNode(s, { p, vG, BH, BH2, hair, W, uv = null }) {
  const D = density(p, vG, BH, BH2);
  let d = D.d;
  if (uv) d = d.mul(select(vG.x.lessThan(2.5).and(uv.y.greaterThan(0.001)), float(1).sub(smoothstep(0.35, 0.65, uv.y)), float(1)));
  d = d.toVar();
  const wt = clamp(max(W.x, W.w.mul(0.8)), 0, 1);
  const F = mix(float(1), float(L.clumpFreq), wt).mul(L.freq);
  let q = p.mul(F);
  q = q.sub(D.U.mul(dot(q, D.U)).mul(L.stretch).mul(float(1).sub(D.curl)).mul(BH2.y.mul(0.4).add(0.6)));
  const a = aF(p, F);
  const n = vn(q).mul(0.65).add(vn(q.mul(2.1).add(7.3)).mul(0.35));
  const st = smoothstep(float(0.55).sub(d.mul(0.3)), float(0.8).sub(d.mul(0.2)), n);
  const on = step01(d.sub(0.004));
  // (WP-BODYFIX: far the tint in patches, as bodySkin.js)
  const fp = vn(p.mul(L.patch.freq)).mul(2 * L.patch.amount).add(1 - L.patch.amount);
  const k = clamp(d.mul(L.cover).mul(mix(fp.mul(L.far), st, a)).mul(wt.mul(0.35).add(1)), 0, 1).mul(on);
  const hc = select(hair.w.greaterThan(0), hair.xyz, c3(L.fallback.map((x) => x ** 2.2))).mul(L.dark).mul(float(1).sub(wt.mul(0.35)));
  return {
    color: mix(s.color, hc, k),
    rough: mix(s.rough, mix(float(L.rough), float(L.wetRough), wt), k.mul(0.7)),
    h: st.mul(a).mul(d).mul(float(1).sub(wt.mul(0.6))).mul(L.height).mul(on),
  };
}
const step01 = (x) => select(x.greaterThan(0), float(1), float(0));

/** skinShader.js wxSurf's wet on the skin and bodySkin.js wetSkin: s { color, rough }, o { p, vG, W } → { color, rough, h }. */
export function wetSkinNode(s, { p, vG, W }) {
  const B = WET_LOOK.bead, RN = WET_LOOK.run;
  const wet = W.x, sw = W.w;
  let color = s.color.mul(mix(float(1), float(WET_BASE.dark), wet));
  let rough = mix(mix(s.rough, float(WET_BASE.rough), wet), float(WET_BASE.sweatRough), sw);
  // the rivulets: the water over the hold, thin stripes along the lie
  const rn = smoothstep(RN.from, RN.full, wet);
  const U = lie(p, vG);
  let q = p.mul(RN.across);
  q = q.sub(U.mul(dot(q, U)).mul(1 - RN.along / RN.across));
  const r = smoothstep(RN.edge[0], RN.edge[1], vn(q)).mul(rn).mul(aF(p, RN.across));
  color = color.mul(mix(float(1), float(RN.dark), r));
  rough = mix(rough, float(RN.rough), r);
  let h = r.mul(RN.height);
  // the beads: the sweat over its bead level, the rain's under the hold
  const ba = max(clamp(sw.sub(B.from).div(1 - B.from), 0, 1), wet.mul(WET_LOOK.rainBead).mul(float(1).sub(rn)));
  const qb = p.mul(B.freq);
  const hb = h31(floor(qb).add(3.1));
  const o = vec3(fract(hb.mul(13.7)), fract(hb.mul(7.3)), fract(hb.mul(31.1))).mul(0.5).add(0.25);
  const rad = mix(float(B.size[0]), float(B.size[1]), fract(hb.mul(53.3)));
  const dd = length(fract(qb).sub(o));
  const b = float(1).sub(smoothstep(rad.mul(0.6), rad, dd)).mul(aF(p, B.freq)).mul(step01(ba.sub(hb)));
  rough = mix(rough, float(B.rough), b);
  h = h.add(b.mul(sqrt(max(float(0), float(1).sub(dd.mul(dd).div(rad.mul(rad)))))).mul(B.height));
  const any = step01(wet.add(sw));
  return { color: mix(s.color, color, any), rough: mix(s.rough, rough, any), h: h.mul(any) };
}

