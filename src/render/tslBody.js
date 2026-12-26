import { Fn, If, float, vec3, select, smoothstep, clamp, floor, fract, dot, length, abs, max, mix, sqrt, fwidth, exp, atan, sin } from 'three/tsl';
import { VEIN_FRAMES } from '../operator/skinShader.js';
import { SC } from '../operator/sculpt.js';
import { RELIEF_BUMP } from './skinRelief.js';
import { HAIR_LOOK as L, WET_LOOK, WET_BASE } from './bodySkin.js';

/**
 * Body hair and wet skin on the WebGPU path (FEAT-379 stage 2, WP-BODYSCULPT2): render/bodySkin.js's GLSL in TSL, the same
 * rules (src/files/rules/bodyHair.json look, bodyWet.json look), the same uniforms of the figure's material (userData.U.uBH,
 * uBH2: sim/bodyHair.js bodyHairVec; uWx: the body weather's wet, mud, snow, sweat per region). render/tslMaterials.js
 * figureSurface puts them on the bare skin; their heights go into the figure's relief (render/tslSkin.js bumpNormal) (the normal bent from
 * surfaceNormalView(), never normalView).
 *
 *   wxRegionNode(p, vG)                          operator/skinShader.js wxRegion: the weather's region at p (a float index)
 *   bodyHairNode(s, { p, vG, BH, BH2, hair, W }) → { color, rough, h }   the strands near, their tint far, clumped wet
 *   wetSkinNode(s, { p, vG, W })                 → { color, rough, h }   the wet base, the sweat's sheen, beads, rivulets
 *   skinVeinsNode(s, { p, vG, SkL, Vn, SkM, SkR }) → { color, rough, h }  (WP-GPUMARKS) operator/skinShader.js skinDetail's veins:
 *                                                the arms' own superficial veins (armVeins: the cephalic, basilic, median cubital,
 *                                                the forearm's median and its back) and the external jugular down the neck's side,
 *                                                as strong as uSkL.x or the strain's uVn (FEAT-202), raised and bluish
 *   VEIN_GLSL                                    the GLSL's own literals this port repeats, each as written in SKIN_FRAG_FN
 *                                                (test/webgpuMarks.test.js holds them to it)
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


/* ---------------------------------------------- the veins (WP-GPUMARKS: operator/skinShader.js skinDetail's) ---------------------------------------------- */

/**
 * The GLSL's own shapes the veins' port repeats (operator/skinShader.js SKIN_FRAG_FN writes them in its text, not in a rules
 * file: the angles round the bone, the widths, the gates along it): each line as written there, so the two cannot drift apart
 * unseen (test/webgpuMarks.test.js finds each in SKIN_FRAG_FN).
 */
export const VEIN_GLSL = [
  'float vRise(float d,float w){float q=d/(w*3.);return exp(-2.5*q*q);}',
  'float dAng(float a,float b){float d=mod(a-b+3.14159,6.28318)-3.14159;return abs(d);}',
  'float r=0.;float wig=.05*sin(t*11.);',
  'if(t<1.05){vec3 d=p-S;vec3 q=d-U*dot(d,U);float R=max(length(q),.01);float th=atan(dot(q,O),dot(q,B));',
  'r=max(r,vRise(dAng(th,.95-.3*t+wig)*R,.0026)*smoothstep(.15,.35,t));',
  'r=max(r,vRise(dAng(th,-1.05+wig)*R,.0028)*smoothstep(.45,.65,t));',
  'float mc=mix(.6,-1.,clamp((1.02-t)/.14,0.,1.));',
  'r=max(r,vRise(dAng(th,mc)*R,.0026)*smoothstep(.84,.9,t));',
  '}else{vec3 d=p-E;vec3 q=d-F*dot(d,F);float R=max(length(q),.01);float th=atan(dot(q,FO),dot(q,FB));float s=clamp(t-1.,0.,1.);',
  'r=max(r,vRise(dAng(th,.55+1.45*s*s+wig)*R,.0027-.0006*s));',
  'r=max(r,vRise(dAng(th,-.6-1.8*s*s+wig)*R,.0027-.0006*s)*smoothstep(1.,1.1,t));',
  'r=max(r,.85*vRise(dAng(th,3.14159-.25*sin(s*7.)+wig)*R,.0022)*smoothstep(1.4,1.5,t));',
  'r=max(r,vRise(dAng(th,.05+.12*sin(s*9.)+wig)*R,.0022)*smoothstep(1.1,1.2,t)*(1.-smoothstep(1.75,1.9,t)));',
  'r=max(r,.8*vRise(dAng(th,mix(-.35,.9,clamp((s-.3)/.35,0.,1.)))*R,.002)*smoothstep(1.28,1.34,t)*(1.-smoothstep(1.62,1.68,t)));',
  'r=max(r,vRise(dAng(th,mix(.55,-.6,clamp((t-.96)/.14,0.,1.)))*R,.0026)*(1.-smoothstep(1.08,1.14,t)));',
  'r*=1.-smoothstep(1.93,2.02,t);',
  'float vS=rg>.5&&rg<1.5?(p.x<0.?uVn.x:uVn.y):rg>3.5&&rg<4.5?uVn.w:uVn.z,vK=max(uSkL.x,vS);',
  'float th=atan(abs(h.x),h.z),R=max(length(h.xz),.02);float k=clamp((-.07-h.y)/.13,0.,1.);',
  'v=vRise(dAng(th,1.2+.45*k+.05*sin(h.y*90.))*R,.0032)*smoothstep(-.065,-.085,h.y)*(1.-smoothstep(-.19,-.21,h.y))*.85;',
  'sc=mix(sc,sc*vec3(.76,.83,1.04),v*.5);',
  "const SKIN_AFTER = ' if(gSkin&&(uSkL.x+uSkL.y+uSkL.z+uSkM.x+uSkR.x+uSkR.y+uSkR.z+uSkR.w)>0.)skinDetail(p);'",
];
/** The veins' height in the bump at full rise (m): skinShader.js VEIN_SH (0.0014 × skinRelief.json bump). */
const VEIN_H = 0.0014 * RELIEF_BUMP;
/** The veins' tint under the skin at full rise (× the skin's colour). */
const VEIN_TINT = [0.76, 0.83, 1.04];

/** skinShader.js vRise: a vein's rise at d (m) from its line, w its half-width (a number or a node). */
const vRise = (d, w) => {
  const q = d.div(float(w).mul(3));
  return exp(q.mul(q).mul(-2.5));
};
const TAU = 6.28318, PI = 3.14159;
/** skinShader.js dAng: the angle between two angles, wrapped (GLSL's mod: x - y floor(x / y)). */
const dAng = (a, b) => {
  const d = a.sub(b).add(PI);
  return abs(d.sub(floor(d.div(TAU)).mul(TAU)).sub(PI));
};
const sst = (a, b, x) => smoothstep(a, b, x);
const inv = (a, b, x) => float(1).sub(smoothstep(a, b, x));

/** skinShader.js armVeins for one arm's frame F (VEIN_FRAMES[i]): p the bind place, t along the arm (aG.y) → the rise 0..1. */
function armVeinsOf(F) {
  return Fn(([p, t]) => {
    const r = float(0).toVar('tsl_av');
    const wig = sin(t.mul(11)).mul(0.05);
    If(t.lessThan(1.05), () => {
      const U = c3(F.u), d = p.sub(c3(F.S));
      const q = d.sub(U.mul(dot(d, U)));
      const R = max(length(q), 0.01), th = atan(dot(q, c3(F.out)), dot(q, c3(F.b)));
      // the cephalic up the biceps' outer edge; the basilic up the inner side's lower half
      r.assign(max(r, vRise(dAng(th, t.mul(-0.3).add(0.95).add(wig)).mul(R), 0.0026).mul(sst(0.15, 0.35, t))));
      r.assign(max(r, vRise(dAng(th, wig.add(-1.05)).mul(R), 0.0028).mul(sst(0.45, 0.65, t))));
      // the median cubital: across the elbow's front, from the cephalic below to the basilic above
      const mc = mix(0.6, -1.0, clamp(float(1.02).sub(t).div(0.14), 0, 1));
      r.assign(max(r, vRise(dAng(th, mc).mul(R), 0.0026).mul(sst(0.84, 0.9, t))));
    }).Else(() => {
      const Fa = c3(F.f), d = p.sub(c3(F.E));
      const q = d.sub(Fa.mul(dot(d, Fa)));
      const R = max(length(q), 0.01), th = atan(dot(q, c3(F.fo)), dot(q, c3(F.fb)));
      const s = clamp(t.sub(1), 0, 1), ss = s.mul(s), w = s.mul(-0.0006).add(0.0027);
      // the cephalic up the thumb's side, the basilic up the little finger's, the back's, the median, the branch across, the median cubital
      r.assign(max(r, vRise(dAng(th, ss.mul(1.45).add(0.55).add(wig)).mul(R), w)));
      r.assign(max(r, vRise(dAng(th, ss.mul(-1.8).sub(0.6).add(wig)).mul(R), w).mul(sst(1.0, 1.1, t))));
      r.assign(max(r, vRise(dAng(th, float(PI).sub(sin(s.mul(7)).mul(0.25)).add(wig)).mul(R), 0.0022).mul(sst(1.4, 1.5, t)).mul(0.85)));
      r.assign(max(r, vRise(dAng(th, sin(s.mul(9)).mul(0.12).add(0.05).add(wig)).mul(R), 0.0022).mul(sst(1.1, 1.2, t)).mul(inv(1.75, 1.9, t))));
      r.assign(max(r, vRise(dAng(th, mix(-0.35, 0.9, clamp(s.sub(0.3).div(0.35), 0, 1))).mul(R), 0.002).mul(sst(1.28, 1.34, t)).mul(inv(1.62, 1.68, t)).mul(0.8)));
      r.assign(max(r, vRise(dAng(th, mix(0.55, -0.6, clamp(t.sub(0.96).div(0.14), 0, 1))).mul(R), 0.0026).mul(inv(1.08, 1.14, t))));
      r.mulAssign(inv(1.93, 2.02, t));
    });
    return r;
  });
}
const ARM_VEINS = VEIN_FRAMES.map((F, i) => armVeinsOf(F).setLayout({ name: `tsl_armVeins${i}`, type: 'float', inputs: [{ name: 'p', type: 'vec3' }, { name: 't', type: 'float' }] }));
const HF = SC.P.H;
/** skinShader.js skinDetail's external jugular: from behind the jaw's angle down across the neck's side to the collarbone (p the bind place). */
const jugular = Fn(([p]) => {
  const q0 = p.sub(c3(HF.o));
  const h = vec3(dot(q0, c3(HF.x)), dot(q0, c3(HF.y)), dot(q0, c3(HF.z)));
  const th = atan(abs(h.x), h.z), R = max(length(vec3(h.x, 0, h.z)), 0.02);
  const k = clamp(float(-0.07).sub(h.y).div(0.13), 0, 1);
  const on = select(h.y.lessThan(-0.06).and(h.y.greaterThan(-0.21)), float(1), float(0));
  return vRise(dAng(th, k.mul(0.45).add(1.2).add(sin(h.y.mul(90)).mul(0.05))).mul(R), 0.0032).mul(sst(-0.065, -0.085, h.y)).mul(inv(-0.19, -0.21, h.y)).mul(0.85).mul(on);
}).setLayout({ name: 'tsl_jugular', type: 'float', inputs: [{ name: 'p', type: 'vec3' }] });
/** skinDetail's veins at p on part rg along t: the arm's (by its side), the jugular on the trunk and head, none on the hands (render/tslHand.js's). */
const skinVeins = Fn(([p, rg, t]) => {
  const v = float(0).toVar('tsl_veins');
  If(rg.greaterThan(0.5).and(rg.lessThan(1.5)), () => {
    If(p.x.lessThan(0), () => {
      v.assign(ARM_VEINS[0](p, t));
    }).Else(() => {
      v.assign(ARM_VEINS[1](p, t));
    });
  }).ElseIf(rg.lessThan(0.5).or(rg.greaterThan(2.5).and(rg.lessThan(3.5))), () => {
    v.assign(jugular(p));
  });
  return v;
}).setLayout({ name: 'tsl_skinVeins', type: 'float', inputs: [{ name: 'p', type: 'vec3' }, { name: 'rg', type: 'float' }, { name: 't', type: 'float' }] });

/**
 * (WP-GPUMARKS) skinShader.js skinDetail's veins on the WebGPU path: s { color, rough }, o { p (bind pose), vG, SkL, Vn, SkM, SkR
 * (the figure's uniforms uSkL, uVn, uSkM, uSkR as vec4 nodes) } → { color, rough, h }: as strong as uSkL.x or the strain on that
 * part (uVn: the right arm, the left, the neck, the hands), only where the GLSL runs skinDetail (SKIN_AFTER's gate); the
 * height into the figure's relief (tslSkin.js bumpNormal) (the normal from surfaceNormalView()). The hands' network is render/tslHand.js's.
 */
export function skinVeinsNode(s, { p, vG, SkL, Vn, SkM, SkR }) {
  const rg = vG.x;
  const vS = select(rg.greaterThan(0.5).and(rg.lessThan(1.5)), select(p.x.lessThan(0), Vn.x, Vn.y), select(rg.greaterThan(3.5).and(rg.lessThan(4.5)), Vn.w, Vn.z));
  const gate = step01(SkL.x.add(SkL.y).add(SkL.z).add(SkM.x).add(SkR.x).add(SkR.y).add(SkR.z).add(SkR.w));
  const vK = max(SkL.x, vS).mul(gate);
  const v = skinVeins(p, rg, vG.y).mul(vK);
  return { color: mix(s.color, s.color.mul(c3(VEIN_TINT)), v.mul(0.5)), rough: s.rough, h: v.mul(VEIN_H), v };
}
