import { Fn, If, float, int, vec2, vec3, vec4, select, attribute, positionLocal, normalLocal, normalize, cross, smoothstep, clamp, floor, fract, dot, length, abs, max, min, mix, sqrt, fwidth, exp, atan, sin, cos, pow, property } from 'three/tsl';
import { VEIN_FRAMES, HAND_FRAMES, HAND_HAIR_SEGS } from '../operator/skinShader.js';
import { NECK_TURN, NECK_PACK } from '../sim/neckTurn.js';
import { SC } from '../operator/sculpt.js';
import { RELIEF_BUMP } from './skinRelief.js';
import { HAIR_LOOK as L, WET_LOOK, WET_BASE, HAIR_COLD as HC } from './bodySkin.js';
import { RIV_WRIST } from '../sim/bodyWet.js';
import { slice4 } from './tslHand.js';
import HAIR_RULES from '../files/rules/bodyHair.json' with { type: 'json' };

/** (WP-HAIRZONE4) the body hair's chart's rules (bodyHair.json mask: its size, the turn). */
const BHM = HAIR_RULES.mask;

/**
 * Body hair and wet skin on the WebGPU path (FEAT-379 stage 2, WP-BODYSCULPT2): render/bodySkin.js's GLSL in TSL, the same
 * rules (src/files/rules/bodyHair.json look, bodyWet.json look), the same uniforms of the figure's material (userData.U.uBH,
 * uBH2: sim/bodyHair.js bodyHairVec; uWx: the body weather's wet, mud, snow, sweat per region). render/tslMaterials.js
 * figureSurface puts them on the bare skin; their heights go into the figure's relief (render/tslSkin.js bumpNormal) (the normal bent from
 * surfaceNormalView(), never normalView).
 *
 *   wxRegionNode(p, vG)                          operator/skinShader.js wxRegion: the weather's region at p (a float index)
 *   bhChartRegionNode(p, vG)                     (WP-HAIRZONE4) bodySkin.js bhDensity's j: the region its chart is read at
 *   bhChartUV(row, p)                            (WP-HAIRZONE4) bodySkin.js bhUV: the point's place in the chart (row(k): its region's rows)
 *   bodyHairNode(s, { p, vG, BH, BH2, hair, W, uv, chart, SkM }) → { color, rough, h }   the strands near, their tint far, clumped wet;
 *                                                (WP-HAIRCOLD) raised by the chill (SkM.w, the skin's uSkM) less the region's wet;
 *                                                (WP-HAIRZONE4) where it grows, how long and its lie's turn from the figure's body hair
 *                                                chart (chart { tap(uv), row(j, k) }: uBhM at level 0, the trace chart's rows); (WP-HANDBACKS)
 *                                                on the hands (part 4) the backs of the hands and the fingers' first segments
 *                                                (handHair: bodySkin.js bhHand, the nearest of HAND_HAIR_SEGS' bones, × uBH.x)
 *   wetSkinNode(s, { p, vG, W, Rv })             → { color, rough, h }   the wet base, the sweat's sheen, beads, rivulets; (WP-RIVULETS)
 *                                                Rv(i) the rivulets' row i of uRv (an int node → vec4; null: still): running
 *                                                close up as bodySkin.js wetSkin (the region's phase, the gate uRv[4].z)
 *   skinVeinsNode(s, { p, vG, SkL, Vn, SkM, SkR }) → { color, rough, h }  (WP-GPUMARKS) operator/skinShader.js skinDetail's veins:
 *                                                the arms' own superficial veins (armVeins: the cephalic, basilic, median cubital,
 *                                                the forearm's median and its back) and the external jugular down the neck's side,
 *                                                as strong as uSkL.x or the strain's uVn (FEAT-202), raised and bluish;
 *                                                (WP-GPUVEINS) head: true on the ICT head's material, the jugular alone
 *   VEIN_GLSL                                   the GLSL's own literals this port repeats, each as written in SKIN_FRAG_FN
 *                                                (test/webgpuMarks.test.js holds them to it)
 *                                                a hand not sculpted's veins (handVeins, uHd.w < .5: WP-GPUMARKS2) in it too
 *   skinMarksNode(s, { p, vG, SkL, SkM, SkR, Hd }) → { color, rough, h, hr, run }  (WP-GPUMARKS2) skinDetail after the veins: the
 *                                                tendons (uSkL.y), the age's blotches and crepe (uSkL.z), the scars, wounds and
 *                                                bruises in the slots uScA, uScB (uSkM.x of them; a wound uScB.w > 0, a bruise its
 *                                                width < 0); run at the fragment's top (the material's pre)
 *   scarMark(sc, sr, Aw, Bw, d, rl, nz)          one slot's mark (maths only: evaluated against the GLSL in test/webgpuMarks2.test.js)
 *   neckCreaseNode(FE, nk)                       → { dark, depth }  (WP-GPUMARKS2) operator/neckShade.js NECK_CREASE_GLSL: the neck's
 *                                                creases as the head turns (uFE.z, w), on the body's neck and the ICT head's, by
 *                                                nk: neckCreaseAmps(FE, p) worked out in the vertex stage (WP-GPUNECKHAIR)
 *   neckCreaseAmps(FE, p)                        → vec4  (WP-GPUNECKHAIR) NECK_CREASE_VERT: the creases' smooth share (for a varying)
 *   neckDrivesNode(FE)                           → vec3  the yaw, pitch and roll drives back from uFE (NECK_VERT_PRE's nkN)
 *   neckMoveNode(FE)                             → a void Fn  (WP-GPUNECKHAIR) neckShade.js's vertex stage before skinning: the
 *                                                sculpted head's neck moved (NECK_HEAD_GLSL), the trapezius (NECK_TRAP_GLSL)
 *   MARKS_GLSL                                   the GLSL's own lines the marks' port repeats (test/webgpuMarks2.test.js)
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

/* glsl:bhHand */
/**
 * (WP-HANDBACKS) bodySkin.js bhHand: at p on a hand (rg 4) → vec4(the share of the arms' amount, the lie): the nearest of both
 * hands' 18 bones (operator/skinShader.js HAND_HAIR_SEGS, here as constants: the GLSL reads them from the uniform uHH), its
 * share w by the one window along it, only on its back; elsewhere vec4(0, 0, 1, 0). Off the hands nothing is worked (an If).
 */
const HHR = L.hands;
const handHair = Fn(([p, rg]) => {
  const out = vec4(0, 0, 1, 0).toVar('tsl_bhH');
  If(rg.greaterThan(3.5).and(rg.lessThan(4.5)), () => {
    const bd = float(1).toVar('tsl_bhBd'), f = float(0).toVar('tsl_bhF'), U = c3(HAND_HAIR_SEGS[0][0].D).toVar('tsl_bhU');
    for (const g of HAND_HAIR_SEGS.flat()) {
      const D = c3(g.D), q = p.sub(c3(g.S)), s = dot(q, D);
      const l = max(length(q.sub(D.mul(s))), 1e-5);
      const e = l.add(max(float(0), max(s.negate(), s.sub(g.L))));
      If(e.lessThan(bd), () => {
        bd.assign(e);
        U.assign(D);
        const t = s.div(g.L);
        const w = smoothstep(HHR.along[0], HHR.along[1], t).mul(float(1).sub(smoothstep(HHR.along[2], HHR.along[3], t))).mul(g.w);
        f.assign(w.mul(smoothstep(HHR.facing[0], HHR.facing[1], dot(q, c3(g.Y)).div(l))).mul(float(1).sub(smoothstep(g.r * HHR.reach[0], g.r * HHR.reach[1], l))));
      });
    }
    out.assign(vec4(f, U));
  });
  return out;
}).setLayout({ name: 'tsl_bhHand', type: 'vec4', inputs: [{ name: 'p', type: 'vec3' }, { name: 'rg', type: 'float' }] });
/* /glsl:bhHand */

/**
 * (WP-HAIRZONE4) bodySkin.js bhDensity's j: the region the body hair's chart is read at, a float index: the trunk's (part 0) by
 * its height and side (the neck above 1.42 m, the chest or back down to 1.17 m, the belly or back to 0.97 m, the belly or seat
 * below: every trunk point inside its own tile), the rest skinShader.js wxRegion's. (operator/bodyHairMask.js chartRegion)
 */
export function bhChartRegionNode(p, vG) {
  const b = select(p.z.lessThan(-0.02), float(1), float(0));
  const trunk = select(p.y.greaterThan(1.42), float(1), select(p.y.lessThan(0.97), b.mul(2).add(3), select(p.y.greaterThan(1.17), b.mul(2).add(2), b.add(3))));
  return select(vG.x.lessThan(0.5), trunk, wxRegionNode(p, vG));
}
/**
 * (WP-HAIRZONE4) bodySkin.js bhUV: a bind-pose point's place in the body hair's chart, its region's tile (row(k): the region's
 * chart rows, render/tslWeather.js TRACE_ROWS: [a, L], [d, span], [F, 0], [S, 0], tile), half a texel inside it.
 */
export function bhChartUV(row, p) {
  const A = row(0), D = row(1), F = row(2), S = row(3), T = row(4);
  const q = p.sub(A.xyz);
  const h = vec2(0.5, 0.5).div(T.zw.mul(vec2(BHM.size[0], BHM.size[1])));
  const u = atan(dot(q, S.xyz), dot(q, F.xyz)).div(D.w.mul(6.2831853)).add(0.5);
  const v = dot(q, D.xyz).div(A.w);
  return T.xy.add(clamp(vec2(u, v), h, vec2(1, 1).sub(h)).mul(T.zw));
}
/**
 * bodySkin.js bhDensity (WP-HAIRZONE4: from the chart): { d, U, curl, len }. chart { tap(uv) → vec4 (uBhM at level 0), row(j, k) →
 * vec4 (region j's chart row k) }: R × the region's amount, the armpits' G × uBH.z, the lie turned by A, the length B.
 */
function density(p, vG, BH, BH2, chart) {
  const rg = vG.x, t = vG.y;
  const j = int(bhChartRegionNode(p, vG).add(0.5));
  const M = chart.tap(bhChartUV((k) => chart.row(j, k), p)).toVar();
  const curl = M.y.mul(BH.z);
  // (WP-HANDBACKS: the backs of his hands, a share of the forearms' amount, their lie the nearest bone's)
  const onHand = rg.greaterThan(3.5).and(rg.lessThan(4.5));
  const hh = handHair(p, rg);
  const a = select(rg.lessThan(0.5), mix(BH2.x, BH.y, smoothstep(-0.03, 0.03, p.z)), select(rg.lessThan(1.5), select(t.greaterThan(2), float(0), BH.x), select(rg.lessThan(2.5), BH.w, select(onHand, BH.x.mul(hh.x), float(0)))));
  // (the lie turned by A in the skin's plane: about the chart axis's normal at p)
  const q = p.sub(chart.row(j, 0).xyz), Ax = chart.row(j, 1).xyz;
  const nr = normalize(q.sub(Ax.mul(dot(q, Ax))));
  const w = M.w.sub(0.50196).mul((BHM.turn * 255) / 127);
  const U0 = select(onHand, hh.yzw, lie(p, vG));
  return { d: max(M.x.mul(a), curl), U: U0.mul(cos(w)).add(cross(nr, U0).mul(sin(w))), curl, len: M.z };
}

/**
 * bodySkin.js bodyHair: s { color, rough }, o { p (bind pose), vG, BH, BH2 (vec4 uniforms), hair (the head hair's colour,
 * linear; w > 0 when set), W (the region's weather vec4), uv (the briefs' mark: the figure's aUV, or null), chart (WP-HAIRZONE4:
 * the body hair's chart, density's), SkM (WP-HAIRCOLD: the skin's uSkM, its w the chill's goose bumps; or null) } → { color, rough, h }.
 * (WP-HAIRCOLD, FEAT-421) raised by the chill less the region's wet, as bodySkin.js HAIR_COLD: the strands shorter along the lie, the
 * relief up; wet drawn out further (plastered flat). The skin's fuzz (the GLSL's sSheen) is not on this path.
 */
export function bodyHairNode(s, { p, vG, BH, BH2, hair, W, uv = null, chart, SkM = null }) {
  const D = density(p, vG, BH, BH2, chart);
  let d = D.d;
  if (uv) d = d.mul(select(vG.x.lessThan(2.5).and(uv.y.greaterThan(0.001)), float(1).sub(smoothstep(0.35, 0.65, uv.y)), float(1)));
  d = d.toVar();
  const wt = clamp(max(W.x, W.w.mul(0.8)), 0, 1);
  const up = SkM ? max(float(0), SkM.w.sub(wt)) : float(0);
  const F = mix(float(1), float(L.clumpFreq), wt).mul(L.freq);
  let q = p.mul(F);
  // (WP-HAIRZONE4: drawn out further the longer the chart says: B 128 as before)
  q = q.sub(D.U.mul(dot(q, D.U)).mul(max(float(0), float(1).sub(float(((1 - L.stretch) * 128) / 255).mul(up.mul(HC.up).sub(wt.mul(HC.wet)).add(1)).div(max(D.len, 0.01))))).mul(float(1).sub(D.curl)).mul(BH2.y.mul(0.4).add(0.6)));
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
    h: st.mul(a).mul(d).mul(float(1).sub(wt.mul(0.6)).add(up.mul(HC.height))).mul(L.height).mul(on),
  };
}
const step01 = (x) => select(x.greaterThan(0), float(1), float(0));

/**
 * skinShader.js wxSurf's wet on the skin and bodySkin.js wetSkin: s { color, rough }, o { p, vG, W, Rv } → { color, rough, h }.
 * (WP-RIVULETS) Rv(i): uRv's row i (an int node → vec4: sim/bodyWet.js rivuletFlow's phases, 4 regions a row, the gate row 4's z;
 * WP-GPUVEINS: the wrist bands' row 5's x, y); none: the still rivulets.
 */
export function wetSkinNode(s, { p, vG, W, Rv = null }) {
  const B = WET_LOOK.bead, RN = WET_LOOK.run;
  const wet = W.x, sw = W.w;
  let color = s.color.mul(mix(float(1), float(WET_BASE.dark), wet));
  let rough = mix(mix(s.rough, float(WET_BASE.rough), wet), float(WET_BASE.sweatRough), sw);
  // the rivulets: the water over the hold, thin stripes along the lie
  const rn = smoothstep(RN.from, RN.full, wet);
  const U = lie(p, vG);
  // (WP-RIVULETS: running close up: the region's phase f (m along the lie) × the gate g; the stripes creep by trail of it, the
  // gaps between the drops run the whole of it, changing as they go, fewer the wetter)
  let f = float(0), g = float(0);
  if (Rv) {
    // (WP-GPUVEINS: the arm mesh's band past the wrist (its region the hand's, 10 + side) its own phase, RIV_WRIST + side: run
    // along the forearm's lie it is drawn by, not the hand's)
    const k0 = floor(wxRegionNode(p, vG).add(0.5));
    const k = select(k0.greaterThan(9.5).and(vG.x.lessThan(1.5)), k0.add(RIV_WRIST - 10), k0), row = floor(k.mul(0.25)), c = k.sub(row.mul(4));
    const R = Rv(int(row));
    g = Rv(int(4)).z;
    f = select(c.lessThan(0.5), R.x, select(c.lessThan(1.5), R.y, select(c.lessThan(2.5), R.z, R.w))).mul(g);
  }
  const GP = RN.gap;
  let q = p.sub(U.mul(f.mul(RN.trail))).mul(RN.across);
  q = q.sub(U.mul(dot(q, U)).mul(1 - RN.along / RN.across));
  const gap = smoothstep(GP.edge[0], GP.edge[1], vn(p.sub(U.mul(f)).mul(GP.freq).add(f.mul(GP.morph))).add(rn.mul(GP.wet)));
  const r = smoothstep(RN.edge[0], RN.edge[1], vn(q)).mul(rn).mul(aF(p, RN.across)).mul(mix(float(1), gap, g));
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
/* glsl:handVeins */
/**
 * (WP-GPUMARKS2) skinShader.js handVeins for one hand's frame (HAND_FRAMES[i]: the GLSL's HW, HA, HC, HB, HL constants, its HL
 * rounded as the GLSL writes it): the arch over the metacarpals, the veins from the knuckles to it and from it to the wrist.
 */
function handVeinsOf(H) {
  const A = (() => {
    const a = [H.Km[0] - H.W[0], H.Km[1] - H.W[1], H.Km[2] - H.W[2]], l = Math.hypot(...a) || 1;
    return a.map((x) => x / l);
  })();
  const LX = +H.L.toFixed(4), LY = +H.Wd.toFixed(4);
  return Fn(([p]) => {
    const d = p.sub(c3(H.W)), back = dot(d, c3(H.back));
    const u = dot(d, c3(A)).div(LX), v = dot(d, c3(H.across)).div(LY);
    const arch = v.mul(v).mul(0.12).add(0.45).toVar();
    const r = vRise(abs(u.sub(arch)).mul(LX), 0.0022).mul(inv(0.45, 0.62, abs(v))).toVar('tsl_hv');
    for (let k = 0; k < 3; k++) {
      const vk = sin(u.mul(9).add(k)).mul(0.05).add(-0.32 + 0.32 * k);
      r.assign(max(r, vRise(abs(v.sub(vk)).mul(LY), 0.0019).mul(sst(arch.sub(0.02), arch.add(0.04), u)).mul(inv(0.85, 0.95, u))));
    }
    for (let k = 0; k < 2; k++) {
      const sd = k * 2 - 1;
      const vk = float(0.48).sub(arch.sub(u).mul(0.25)).mul(sd);
      r.assign(max(r, vRise(abs(v.sub(vk)).mul(LY), 0.0023).mul(inv(arch.sub(0.02), arch.add(0.04), u)).mul(sst(-0.15, 0, u))));
    }
    // (the GLSL's early return under .004 from the back: the smoothstep's own 0 there)
    return r.mul(sst(0.004, 0.009, back));
  });
}
/* /glsl:handVeins */
const HAND_VEINS = HAND_FRAMES.map((H, i) => handVeinsOf(H).setLayout({ name: `tsl_handVeins${i}`, type: 'float', inputs: [{ name: 'p', type: 'vec3' }] }));
/**
 * skinDetail's veins at p on part rg along t: the arm's (by its side), a hand not sculpted's (hd: uHd.w < .5; the nearer wrist's
 * network: WP-GPUMARKS2; a sculpted hand's are render/tslHand.js's), the jugular on the trunk and head.
 */
const skinVeins = Fn(([p, rg, t, hd]) => {
  const v = float(0).toVar('tsl_veins');
  If(rg.greaterThan(0.5).and(rg.lessThan(1.5)), () => {
    If(p.x.lessThan(0), () => {
      v.assign(ARM_VEINS[0](p, t));
    }).Else(() => {
      v.assign(ARM_VEINS[1](p, t));
    });
  }).ElseIf(rg.greaterThan(3.5).and(rg.lessThan(4.5)).and(hd.lessThan(0.5)), () => {
    const d0 = length(p.sub(c3(HAND_FRAMES[0].W))), d1 = length(p.sub(c3(HAND_FRAMES[1].W)));
    v.assign(max(HAND_VEINS[0](p).mul(step(d0, d1)), HAND_VEINS[1](p).mul(step(d1, d0))));
  }).ElseIf(rg.lessThan(0.5).or(rg.greaterThan(2.5).and(rg.lessThan(3.5))), () => {
    v.assign(jugular(p));
  });
  return v;
}).setLayout({ name: 'tsl_skinVeins', type: 'float', inputs: [{ name: 'p', type: 'vec3' }, { name: 'rg', type: 'float' }, { name: 't', type: 'float' }, { name: 'hd', type: 'float' }] });
/** GLSL's step(edge, x): 1 where x >= edge. */
const step = (e, x) => select(x.greaterThanEqual(e), float(1), float(0));

/**
 * (WP-GPUMARKS) skinShader.js skinDetail's veins on the WebGPU path: s { color, rough }, o { p (bind pose), vG, SkL, Vn, SkM, SkR
 * (the figure's uniforms uSkL, uVn, uSkM, uSkR as vec4 nodes) } → { color, rough, h }: as strong as uSkL.x or the strain on that
 * part (uVn: the right arm, the left, the neck, the hands), only where the GLSL runs skinDetail (SKIN_AFTER's gate); the
 * height into the figure's relief (tslSkin.js bumpNormal) (the normal from surfaceNormalView()). The hands' network: a hand not
 * sculpted's here (Hd: uHd, its w < .5; WP-GPUMARKS2), a sculpted hand's render/tslHand.js's. head (WP-GPUVEINS): the ICT
 * head's material, the jugular alone (its only branch there), so the WebGPU head's neck shows it as WebGL's does.
 */
export function skinVeinsNode(s, { p, vG, SkL, Vn, SkM, SkR, Hd = null, head = false }) {
  const rg = vG.x;
  const gate = step01(SkL.x.add(SkL.y).add(SkL.z).add(SkM.x).add(SkR.x).add(SkR.y).add(SkR.z).add(SkR.w));
  // (WP-GPUVEINS, head: the ICT head's material (aG.x 3.25 on all of it) reaches only skinDetail's third branch, the jugular,
  // by the neck's strain (uVn.z): that Fn alone in its program, not the arms' and hands' networks it never draws)
  const vS = head ? Vn.z : select(rg.greaterThan(0.5).and(rg.lessThan(1.5)), select(p.x.lessThan(0), Vn.x, Vn.y), select(rg.greaterThan(3.5).and(rg.lessThan(4.5)), Vn.w, Vn.z));
  const vK = max(SkL.x, vS).mul(gate);
  const onNeck = rg.lessThan(0.5).or(rg.greaterThan(2.5).and(rg.lessThan(3.5)));
  const v = (head ? select(onNeck, jugular(p), float(0)) : skinVeins(p, rg, vG.y, Hd ? Hd.w : float(0))).mul(vK);
  return { color: mix(s.color, s.color.mul(c3(VEIN_TINT)), v.mul(0.5)), rough: s.rough, h: v.mul(VEIN_H), v };
}


/* --------------------------- the tendons, age, scars and bruises, the neck's crease (WP-GPUMARKS2: skinDetail's, skinSurf's) --------------------------- */

/**
 * The GLSL's own lines the marks' port repeats (operator/skinShader.js SKIN_FRAG_FN; the crease's from operator/neckShade.js, its
 * numbers sim/neckTurn.js's rules): each as written there (test/webgpuMarks2.test.js finds each in the GLSL, and every number of
 * the port's blocks marked glsl: in the GLSL's own).
 */
export const MARKS_GLSL = [
  'if(rg>3.5&&rg<4.5)te=uHd.w>.5?0.:pow(abs(sin(p.x*260.+p.z*120.)),10.)*.7;',
  'else if(rg>.5&&rg<1.5)te=smoothstep(1.8,1.95,t)*(1.-smoothstep(1.98,2.05,t))*pow(abs(sin((p.x+p.z)*300.)),8.);',
  'te+=(1.-smoothstep(.006,.011,abs(ax-.03-(1.5-p.y)*.25)))*smoothstep(1.4,1.44,p.y)*(1.-smoothstep(1.5,1.54,p.y))*.8;',
  'sc*=1.+.05*te*uSkL.y;',
  'if(uSkL.z>0.){float a=uSkL.z;float sp=smoothstep(.4,.9,vQ(p*90.,90.));sc=mix(sc,sc*vec3(.9,.86,.82),sp*a*.25);',
  'sh+=.00008*a*vQ(vec3(p.x*900.,p.y*260.,p.z*900.),900.);sr=mix(sr,.68,a*.4);}',
  'float rl=uSkM.z<.5||uSkM.z>2.5?1.:0.;',
  'for(int i=0;i<uOpN;i++){if(float(i)>=uSkM.x)break;vec3 a=uScA[i].xyz,b=uScB[i].xyz,ab=b-a;',
  'float h=clamp(dot(p-a,ab)/max(dot(ab,ab),1e-8),0.,1.);float d=length(p-a-ab*h);',
  'if(uScA[i].w<0.){float R=-uScA[i].w;float bz=(1.-smoothstep(R*.25,R,d))*(.65+.35*vQ(p*240.,240.));float ag=uScB[i].w;',
  'vec3 bc=mix(mix(vec3(.5,.2,.32),vec3(.42,.3,.45),smoothstep(0.,.35,ag)),vec3(.86,.8,.46),smoothstep(.45,1.,ag));',
  'sc=mix(sc,sc*bc,bz*.75);sh+=.0004*bz*(1.-ag)*rl;continue;}',
  'float w=max(uScA[i].w,.001),l=uScB[i].w;',
  'float s=1.-smoothstep(w*.45,w,d);sc=mix(sc,mix(sc*vec3(1.16,.9,.88),vec3(.3,.015,.02),l),s*(.75+.2*l));sh+=.0005*s*(1.-d/w)*rl*(1.-2.*l+min(l,0.)*20.);sr=mix(sr,.32-.17*l,s);}',
  'if(uFE.zw!=vec2(0.)){float lf=vNk.x*pow(.5+.5*cos(vNk.y*',
  ',ln=max(-vNk.z,0.)*',
  'float sx=hn.x<0.?-1.:1.,ty=max(nkN.x*sx,0.),tr=max(nkN.z*sx,0.),hx=abs(hn.x),',
  'vNk.yw=vec2(hn.y+',
];
/** The tendons' height in the bump at full (m): skinShader.js TEND_SH (0.0004 × skinRelief.json bump). */
const TEND_H = 0.0004 * RELIEF_BUMP;
/** shader.js gFw, aF, vQ: the band-limited value noise (its derivative once, at the caller's top: uniform control flow). */
const bandNoise = (p) => {
  const gFw = length(fwidth(p)).toVar('tsl_mkFw');
  const aFw = (f) => float(1).sub(smoothstep(0.15, 0.45, gFw.mul(f)));
  return (q, f) => mix(0.5, vn(q), aFw(f));
};

/* glsl:marks */
/** skinDetail's tendons: the backs of the hands (a hand not sculpted), the wrist's front, the neck's cords → te (0..). */
const tendons = (p, rg, t, hdw) => {
  const ax = abs(p.x);
  const hand = select(hdw.greaterThan(0.5), float(0), pow(abs(sin(p.x.mul(260).add(p.z.mul(120)))), 10).mul(0.7));
  const wrist = sst(1.8, 1.95, t).mul(inv(1.98, 2.05, t)).mul(pow(abs(sin(p.x.add(p.z).mul(300))), 8));
  const te = select(rg.greaterThan(3.5).and(rg.lessThan(4.5)), hand, select(rg.greaterThan(0.5).and(rg.lessThan(1.5)), wrist, float(0)));
  return te.add(inv(0.006, 0.011, abs(ax.sub(0.03).sub(float(1.5).sub(p.y).mul(0.25)))).mul(sst(1.4, 1.44, p.y)).mul(inv(1.5, 1.54, p.y)).mul(0.8));
};
/** A bruise's colour as it ages (ag 0 fresh .. 1 old): dark red-purple, then purple, yellowing green. */
const bruiseTint = (ag) => mix(mix(vec3(0.5, 0.2, 0.32), vec3(0.42, 0.3, 0.45), sst(0, 0.35, ag)), vec3(0.86, 0.8, 0.46), sst(0.45, 1, ag));
/**
 * One scar slot's mark on the skin (skinDetail's loop body): sc, sr the skin so far, Aw its first vec4's w (a width; < 0 a
 * bruise's radius), Bw its second's (a wound's freshness 1 open .. 0 closed; a bruise's age), d the distance to its segment, rl
 * the relief on (the close rung), nz the bruise's noise there (vQ(p*240.,240.)) → { color, rough, h } (h: the GLSL's sh).
 * Maths and selects only: test/webgpuMarks2.test.js evaluates it against the GLSL's own lines.
 */
export function scarMark(sc, sr, Aw, Bw, d, rl, nz) {
  // a bruise: a soft blotch, a little swollen while fresh
  const R = Aw.negate(), ag = Bw;
  const bz = inv(R.mul(0.25), R, d).mul(nz.mul(0.35).add(0.65));
  const bc = mix(sc, sc.mul(bruiseTint(ag)), bz.mul(0.75)), bh = bz.mul(0.0004).mul(float(1).sub(ag)).mul(rl);
  // a scar's pale raised line; a wound (its freshness l > 0): wet dark red and sunken, closing to that line; (FEAT-462) l < 0 an
  // old body scar (sim/bodyScars.js scarFresh): paler and sunken
  const w = max(Aw, 0.001), l = Bw;
  const sk = inv(w.mul(0.45), w, d);
  const wc = mix(sc, mix(sc.mul(vec3(1.16, 0.9, 0.88)), vec3(0.3, 0.015, 0.02), l), sk.mul(l.mul(0.2).add(0.75)));
  const wh = sk.mul(0.0005).mul(float(1).sub(d.div(w))).mul(rl).mul(float(1).sub(l.mul(2)).add(min(l, 0).mul(20)));
  const wr = mix(sr, float(0.32).sub(l.mul(0.17)), sk);
  const bruise = Aw.lessThan(0);
  return { color: select(bruise, bc, wc), rough: select(bruise, sr, wr), h: select(bruise, bh, wh) };
}
/**
 * (WP-GPUMARKS2) skinShader.js skinDetail after the veins, on the WebGPU path: s { color,
 * rough }, o { p (bind pose), vG, SkL, SkM, SkR, Hd (vec4 nodes of uSkL, uSkM, uSkR, uHd) } → { color, rough, h, hr, run }:
 * the tendons (uSkL.y: the backs of a hand not sculpted, the wrist's front, the neck's cords; raised, a little lighter), the
 * age (uSkL.z: blotches, a fine crepe, a drier skin), the scars, wounds and bruises in the four slots uScA, uScB (uSkM.x of
 * them: a scar pale, raised and glossier; a wound, uScB.w > 0, sim/hitMarks.js woundSlots, fresh wet dark red and sunken,
 * closing to the scar's pale line; a bruise, its width < 0, a soft blotch dark red-purple yellowing green with its age; in
 * relief at the close rung only, uSkM.z). h the heights the GLSL adds to sh alone, hr those to sh and shM (the red's normal:
 * the tendons'). Worked out at the fragment's top (run, in the material's pre: its derivative there); the slots each a vec4 of
 * the material's object group (no uniform buffer of their own), read each draw from the WebGL uniform's value.
 */
export function skinMarksNode(s, { p, vG, SkL, SkM, SkR, Hd }) {
  const out = { color: property('vec3', 'tsl_mkC'), rough: property('float', 'tsl_mkR'), h: property('float', 'tsl_mkH'), hr: property('float', 'tsl_mkHr') };
  const A = [0, 1, 2, 3].map((i) => slice4('uScA', i)), B = [0, 1, 2, 3].map((i) => slice4('uScB', i));
  const run = Fn(() => {
    const vQ = bandNoise(p);
    const rg = vG.x, t = vG.y;
    const sc = vec3(s.color).toVar('tsl_mkSc'), sr = float(s.rough).toVar('tsl_mkSr');
    const sh = float(0).toVar('tsl_mkSh'), shM = float(0).toVar('tsl_mkShM');
    // (SKIN_AFTER's gate: skinDetail runs only where one of them is on)
    const gate = SkL.x.add(SkL.y).add(SkL.z).add(SkM.x).add(SkR.x).add(SkR.y).add(SkR.z).add(SkR.w).greaterThan(0);
    If(gate, () => {
      // tendons: the backs of the hands to the knuckles, the wrist's front, the neck's cords
      If(SkL.y.greaterThan(0), () => {
        const te = tendons(p, rg, t, Hd.w).toVar('tsl_mkTe');
        shM.addAssign(te.mul(SkL.y).mul(TEND_H));
        sc.mulAssign(te.mul(SkL.y).mul(0.05).add(1));
      });
      // age: a fine, low-contrast mottling, a fine crepe, a drier skin (WP-AGESKIN4: fainter, .45 → .25; the crepe coarser, .00005 → .00008; WP-AGESKIN5: the ~1 cm blotches were hard-edged orange discs: soft (.62-.8 → .4-.9) and a neutral brown (.82,.7,.58 → .9,.86,.82))
      If(SkL.z.greaterThan(0), () => {
        const a = SkL.z;
        const sp = sst(0.4, 0.9, vQ(p.mul(90), 90));
        sc.assign(mix(sc, sc.mul(vec3(0.9, 0.86, 0.82)), sp.mul(a).mul(0.25)));
        sh.addAssign(a.mul(0.00008).mul(vQ(vec3(p.x.mul(900), p.y.mul(260), p.z.mul(900)), 900)));
        sr.assign(mix(sr, 0.68, a.mul(0.4)));
      });
      // scars, wounds and bruises: the slots in use (uSkM.x), each a segment a..b in the bind pose
      If(SkM.x.greaterThan(0), () => {
        const rl = select(SkM.z.lessThan(0.5).or(SkM.z.greaterThan(2.5)), float(1), float(0));
        const nz = vQ(p.mul(240), 240).toVar('tsl_mkNz');
        for (let i = 0; i < 4; i++) {
          If(SkM.x.greaterThan(i), () => {
            const a = A[i].xyz, ab = B[i].xyz.sub(a);
            const hh = clamp(dot(p.sub(a), ab).div(max(dot(ab, ab), 1e-8)), 0, 1);
            const d = length(p.sub(a).sub(ab.mul(hh))).toVar(`tsl_mkD${i}`);
            const S = scarMark(sc, sr, A[i].w, B[i].w, d, rl, nz);
            sc.assign(S.color);
            sr.assign(S.rough);
            sh.addAssign(S.h);
          });
        }
      });
    });
    out.color.assign(sc);
    out.rough.assign(sr);
    out.h.assign(sh);
    out.hr.assign(shM);
    return sc;
  });
  return { ...out, run };
}
/* /glsl:marks */

/* glsl:crease */
const NC = NECK_TURN.shade.crease, NF = NC.fold, NCH = NC.chin, NP = NC.nape;
const g1 = (v, c, h) => {
  const q = v.sub(c).div(h);
  return exp(q.mul(q).negate());
};
/** Head-local y at the bind place p (the sculpt's head frame: affine, so a varying's p gives it exactly). */
export const headY = (p) => dot(p.sub(c3(HF.o)), c3(HF.y));
/** The head's turn back from uFE (FE): its yaw, pitch and roll drives (sim/neckTurn.js neckUnpack; neckShade.js NECK_VERT_PRE's nkN). */
export function neckDrivesNode(FE) {
  const nq = floor(FE.w.add(0.5));
  return vec3(FE.z, nq.mul(0.001), FE.w.sub(nq).div(NECK_PACK));
}
/**
 * (WP-GPUNECKHAIR) operator/neckShade.js NECK_CREASE_VERT on the WebGPU path, for the vertex stage (the figure's port packs it
 * into its own varyings, render/tslMaterials.js figureNeckPack): what of the creases is smooth across a triangle at the bind
 * place p (the ICT head's rest) by the head's turn in FE (uFE) → vec4 (x the fold's amount, y its lines' phase, z the chin's (+)
 * or the nape's (-) amount, w head-local y; sim/neckTurn.js neckCreaseAmps).
 */
export function neckCreaseAmps(FE, p) {
  const q0 = p.sub(c3(HF.o));
  const hn = vec3(dot(q0, c3(HF.x)), dot(q0, c3(HF.y)), dot(q0, c3(HF.z)));
  const N = neckDrivesNode(FE);
  const sx = select(hn.x.lessThan(0), float(-1), float(1));
  const ty = max(N.x.mul(sx), 0), tr = max(N.z.mul(sx), 0), hx = abs(hn.x);
  const nb = inv(NC.top - NC.fade, NC.top, hn.y).mul(sst(NC.foot, NC.foot + NC.fade, hn.y));
  const fold = min(1, pow(ty, NF.curve).add(pow(tr, NF.curve))).mul(sst(NF.in, NF.in + NF.xFade, hx)).mul(inv(NF.out - NF.xFade, NF.out, hx));
  const chin = pow(max(N.y.negate(), 0), NCH.curve).mul(g1(hn.x, 0, NCH.x)).mul(sst(NCH.z0, NCH.z0 + NC.zFade, hn.z));
  const nape = max(N.y, 0).mul(g1(hn.x, 0, NP.x)).mul(inv(NP.z1 - NC.zFade, NP.z1, hn.z));
  const on = select(FE.z.notEqual(0).or(FE.w.notEqual(0)), nb, float(0));
  return vec4(on.mul(fold), hn.y.add(ty.mul(NF.obl).div(ty.add(tr).add(0.001)).mul(hn.z)), on.mul(chin.sub(nape)), hn.y);
}
/**
 * (WP-GPUMARKS2; WP-GPUNECKHAIR: by the vertex stage's share) operator/neckShade.js NECK_CREASE_GLSL on the WebGPU path: the
 * creases the neck's skin folds into as the head turns (FE: uFE, its z the yaw, its w the pitch and roll packed: sim/neckTurn.js
 * neckShadeOf; the rules neckTurn.json shade.crease), every head and the body's neck, by nk (neckCreaseAmps' four, interpolated:
 * sim/neckTurn.js neckCreaseAt) → { dark (the colour × 1 - dark), depth (m, let in: the height - depth) }, 0 where the head is
 * at rest (uFE.zw 0).
 */
export function neckCreaseNode(FE, nk) {
  const lf = nk.x.mul(pow(cos(nk.y.mul(NF.freq * 2 * Math.PI)).mul(0.5).add(0.5), NF.sharp));
  const lc = max(nk.z, 0).mul(g1(nk.w, NCH.y, NCH.h).add(g1(nk.w, NCH.second[0], NCH.h).mul(NCH.second[1])));
  const ln = max(nk.z.negate(), 0).mul(g1(nk.w, NP.y, NP.h));
  const on = select(FE.z.notEqual(0).or(FE.w.notEqual(0)), float(1), float(0));
  return {
    dark: on.mul(lf.mul(NF.dark).add(lc.mul(NCH.dark)).add(ln.mul(NP.dark))),
    depth: on.mul(lf.mul(NF.depth).add(lc.mul(NCH.depth)).add(ln.mul(NP.depth))),
  };
}
/* /glsl:crease */

/* --------------------------- the neck moved by the head's turn (WP-GPUNECKHAIR: neckShade.js's vertex stage) --------------------------- */

const NS = NECK_TURN.shade.sculpted, NM = NS.scm, NH = NS.chin, NT = NS.throat, NTR = NECK_TURN.shade.trapezius;
/**
 * operator/neckShade.js NECK_VERT_DECL's nkF: the sculpted head's neck moved along its normal (m) at head-local r by the drives D
 * (yaw, pitch, roll): the sternocleidomastoid, the chin's crease and the bunched skin, the throat.
 */
const nkF = Fn(([r, D]) => {
  const sx = select(r.x.lessThan(0), float(-1), float(1)), ax = abs(r.x), fr = sst(0, NS.front, r.z);
  const uD = max(D.y, 0), dD = max(D.y.negate(), 0);
  const a = pow(max(D.x.negate().mul(sx), 0), NM.curve).add(pow(max(D.z.negate().mul(sx), 0), NM.curve).mul(NM.roll)).add(pow(uD, NM.curve).mul(NM.up));
  const c = normalize(mix(vec2(...NM.top), vec2(...NM.foot), clamp(r.y.sub(NM.y[0]).div(NM.y[1] - NM.y[0]), 0.0, 1.0)));
  const u = vec2(ax, r.z).div(max(length(vec2(ax, r.z)), 1e-4)).sub(c);
  const m = a.mul(NM.out).mul(exp(dot(u, u).negate().div(NM.w * NM.w)))
    .add(pow(dD, NH.curve).mul(g1(r.y, NH.bunch[0], NH.bunch[1]).mul(NH.bunch[2]).sub(g1(r.y, NH.y, NH.h).mul(NH.in))).mul(g1(r.x, 0, NH.x)).mul(fr))
    .sub(pow(uD, NT.curve).mul(NT.in).mul(g1(r.y, NT.y, NT.h)).mul(g1(r.x, 0, NT.x)).mul(fr));
  return m.mul(inv(NS.top - NS.fade, NS.top, r.y)).mul(sst(NS.foot, NS.foot + NS.fade, r.y));
}).setLayout({ name: 'tsl_nkF', type: 'float', inputs: [{ name: 'r', type: 'vec3' }, { name: 'D', type: 'vec3' }] });

/**
 * (WP-GPUNECKHAIR) operator/neckShade.js's vertex stage on the WebGPU path, before skinning (as the GLSL's beginnormal and
 * begin_vertex; render/tslFace.js withMouthLight's hook): on the sculpted head (aG.x 2.5..3.1, parts below 3: the ICT head's own
 * is the CPU's, operator/neckBend.js) its neck moved along its normal and its normal by the move's slope (NECK_HEAD_GLSL); on the
 * body's trunk the trapezius out or in along its normal, its normal tilted (NECK_TRAP_GLSL). FE the material's uFE; nothing at
 * rest (uFE.zw 0). Writes positionLocal, normalLocal.
 */
export function neckMoveNode(FE) {
  return Fn(() => {
    const id = attribute('aId', 'float'), g = attribute('aG', 'vec2'), pos = attribute('position', 'vec3');
    const D = neckDrivesNode(FE);
    const nkOn = FE.z.notEqual(0).or(FE.w.notEqual(0));
    const head = g.x.greaterThan(2.5).and(g.x.lessThan(3.5)), ict = g.x.greaterThan(3.1).and(g.x.lessThan(3.5));
    const HO = c3(HF.o), HX = c3(HF.x), HY = c3(HF.y), HZ = c3(HF.z);
    // (the move and the normal worked out in the branches, put on positionLocal and normalLocal outside them: three sets each up
    // from the geometry where it is first read, and a first read inside a branch is set up again after it)
    const dP = vec3(0).toVar('tsl_nkDP'), nN = vec3(normalLocal).toVar('tsl_nkNN');
    If(nkOn.and(head).and(ict.not()).and(id.lessThan(2.5)), () => {
      // (the sculpted head's neck: head-local r and its normal fn; the move along fn, the normal by its slope over e)
      const q = pos.sub(HO), r = vec3(dot(q, HX), dot(q, HY), dot(q, HZ)).toVar('tsl_nkR');
      const fn = vec3(dot(nN, HX), dot(nN, HY), dot(nN, HZ)).toVar('tsl_nkFn');
      const n0 = nkF(r, D).toVar('tsl_nkN0');
      const ta = normalize(cross(fn, select(abs(fn.y).lessThan(0.9), vec3(0, 1, 0), vec3(1, 0, 0)))), tb = cross(fn, ta);
      const e = NS.e;
      const fn2 = normalize(fn.sub(ta.mul(nkF(r.add(ta.mul(e)), D).sub(n0).div(e))).sub(tb.mul(nkF(r.add(tb.mul(e)), D).sub(n0).div(e))));
      const d = fn.mul(n0);
      dP.assign(HX.mul(d.x).add(HY.mul(d.y)).add(HZ.mul(d.z)));
      nN.assign(HX.mul(fn2.x).add(HY.mul(fn2.y)).add(HZ.mul(fn2.z)));
    });
    // (the trapezius: the body's trunk, near the neck)
    If(nkOn.and(head.not()).and(g.x.lessThan(0.5)).and(g.y.greaterThan(NTR.c[1] - 3 * NTR.r[1])), () => {
      const sx = select(pos.x.lessThan(0), float(-1), float(1));
      const R = c3(NTR.r), q = vec3(abs(pos.x), pos.y, pos.z).sub(c3(NTR.c)).div(R).toVar('tsl_nkQ');
      const k = max(D.z.mul(sx), 0).mul(NTR.roll).add(max(D.z.negate().mul(sx), 0).mul(NTR.stretch)).add(max(D.x.negate().mul(sx), 0).mul(NTR.yaw)).add(max(D.y, 0).mul(NTR.up));
      const gT = exp(dot(q, q).negate()).mul(k).toVar('tsl_nkG');
      dP.assign(nN.mul(gT));
      nN.assign(normalize(nN.add(q.div(R).mul(vec3(sx, 1, 1)).mul(gT.mul(2)))));
    });
    positionLocal.addAssign(dP);
    normalLocal.assign(nN);
  }, 'void');
}

