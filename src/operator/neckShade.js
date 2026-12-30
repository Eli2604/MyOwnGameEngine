/**
 * The neck answering the head's turn in the figure's own program (FEAT-351, WP-NECK2): a few lines laid into
 * operator/garment.js's shaders, no program of their own (the Rig's program ceilings, WP-RIGLOAD: test/rigPrograms.test.js).
 * The numbers: src/files/rules/neckTurn.json shade; the same maths in JS for the tests: sim/neckTurn.js sculptNeckMove,
 * neckCrease, trapMove. Driven by uFE.z, uFE.w (sim/neckTurn.js neckShadeOf: operator/rig.js updateFace writes them into
 * FaceAnim E[2], E[3] from headTurnNow every frame; the rest exactly 0, when none of it runs).
 *
 *   NECK_VERT_DECL    the vertex stage's function: nkF(r, N) the sculpted head's neck moved along its normal at head-local r
 *   NECK_VERT_PRE     (before FACE_VERT) the drives read back (nkN: yaw, pitch, roll) and nkT, the body's move
 *   NECK_HEAD_GLSL    (in FACE_SHAPE, garment.js: r, fid, fIct, fn, d2) the sculpted head's neck moved (the ICT head has its
 *                     own, on the CPU: operator/neckBend.js), its normal by the move's slope
 *   NECK_TRAP_GLSL    (after FACE_VERT) the body's top between the neck and the shoulder (trapezius): its move (nkT) and normal
 *   NECK_TRAP_MOVE    (after begin_vertex's) transformed += nkT
 *   NECK_CREASE_VERT  (after begin_vertex, WP-GPUNECKHAIR) the creases' share smooth across a triangle into vNk (NECK_VARYING):
 *                     the band, the side's drive, the windows across the neck (sim/neckTurn.js neckCreaseAmps)
 *   NECK_CREASE_GLSL  (the fragment's skinSurf, with p and headL) the creases the neck's skin folds into by vNk: darker, let in
 *                     (sh) (sim/neckTurn.js neckCreaseAt; the WebGPU path's the same split: render/tslBody.js neckCreaseAmps)
 */
import { NECK_TURN, NECK_PACK } from '../sim/neckTurn.js';

const SH = NECK_TURN.shade, S = SH.sculpted, C = SH.crease, T = SH.trapezius;
const f = (v) => {
  const s = (+v).toFixed(6).replace(/0+$/, '');
  return s.endsWith('.') ? s + '0' : s;
};
const v2 = (a) => `vec2(${a.map(f).join(',')})`;
const v3 = (a) => `vec3(${a.map(f).join(',')})`;
// (a gaussian exp(-((v - c) / h)²) as GLSL)
const g1 = (v, c, h) => `exp(-sq((${v}${+c ? `-(${f(c)})` : ''})/${f(h)}))`;
const sm = (a, b, x) => `smoothstep(${f(a)},${f(b)},${x})`;

const M = S.scm, H = S.chin, TH = S.throat;
export const NECK_VERT_DECL = `float nkF(vec3 r,vec3 N){float sx=r.x<0.?-1.:1.,ax=abs(r.x);
 float m=0.,up=max(N.y,0.),dn=max(-N.y,0.),fr=${sm(0, S.front, 'r.z')};
 float a=pow(max(-N.x*sx,0.),${f(M.curve)})+${f(M.roll)}*pow(max(-N.z*sx,0.),${f(M.curve)})+${f(M.up)}*pow(up,${f(M.curve)});
 if(a>0.){vec2 c=normalize(mix(${v2(M.top)},${v2(M.foot)},clamp((r.y-(${f(M.y[0])}))/${f(M.y[1] - M.y[0])},0.,1.)));vec2 u=vec2(ax,r.z);u=u/max(length(u),1e-4)-c;m+=${f(M.out)}*a*exp(-dot(u,u)/${f(M.w * M.w)});}
 m+=pow(dn,${f(H.curve)})*(${f(H.bunch[2])}*${g1('r.y', H.bunch[0], H.bunch[1])}-${f(H.in)}*${g1('r.y', H.y, H.h)})*${g1('r.x', 0, H.x)}*fr;
 m-=pow(up,${f(TH.curve)})*${f(TH.in)}*${g1('r.y', TH.y, TH.h)}*${g1('r.x', 0, TH.x)}*fr;
 return m*(1.-${sm(S.top - S.fade, S.top, 'r.y')})*${sm(S.foot, S.foot + S.fade, 'r.y')};}`;

export const NECK_VERT_PRE = `float nkQ=floor(uFE.w+.5);vec3 nkN=vec3(uFE.z,nkQ*.001,(uFE.w-nkQ)/${f(NECK_PACK)});bool nkOn=uFE.zw!=vec2(0.);vec3 nkT=vec3(0.);
`;

export const NECK_HEAD_GLSL = `if(nkOn&&fid<3&&!fIct){float n0=nkF(r,nkN);vec3 ta=normalize(cross(fn,abs(fn.y)<.9?vec3(0.,1.,0.):vec3(1.,0.,0.))),tb=cross(fn,ta);
  d2+=fn*n0;fn=normalize(fn-(nkF(r+ta*${f(S.e)},nkN)-n0)/${f(S.e)}*ta-(nkF(r+tb*${f(S.e)},nkN)-n0)/${f(S.e)}*tb);}
`;

export const NECK_TRAP_GLSL = `
if(nkOn&&!fHead&&aG.x<.5&&aG.y>${f(T.c[1] - 3 * T.r[1])}){float sx=position.x<0.?-1.:1.;vec3 R=${v3(T.r)},q=(vec3(abs(position.x),position.yz)-${v3(T.c)})/R;
 float g=exp(-dot(q,q))*(${f(T.roll)}*max(nkN.z*sx,0.)+${f(T.stretch)}*max(-nkN.z*sx,0.)+${f(T.yaw)}*max(-nkN.x*sx,0.)+${f(T.up)}*max(nkN.y,0.));
 nkT=objectNormal*g;objectNormal=normalize(objectNormal+2.*g*q/R*vec3(sx,1.,1.));}
`;
export const NECK_TRAP_MOVE = `
transformed+=nkT;`;

const F = C.fold, CH = C.chin, P = C.nape;
/**
 * (WP-GPUNECKHAIR) The creases worked out at each vertex: x the fold's amount, y its lines' phase (head-local y + the slant × z:
 * affine on a side, so exact between the vertices), z the chin's (+) or the nape's (-) amount, w head-local y (affine: exact).
 */
export const NECK_VARYING = 'varying vec4 vNk;';
/**
 * (WP-GPUNECKHAIR, after begin_vertex; nkOn, nkN from NECK_VERT_PRE) what of the creases is smooth across a triangle, at the
 * vertex (sim/neckTurn.js neckCreaseAmps): the band down the neck, the side's drive (turned and tilted to), the fold's |x| window,
 * the chin's (looking down) and the nape's (looking up) x and z windows, at the bind place (the ICT head's rest).
 */
export const NECK_CREASE_VERT = `
vNk=vec4(0.);if(nkOn){vec3 nq=(aG.x>3.1&&aG.x<3.5?aRest:position)-HO,hn=vec3(dot(nq,HX),dot(nq,HY),dot(nq,HZ));float sx=hn.x<0.?-1.:1.,ty=max(nkN.x*sx,0.),tr=max(nkN.z*sx,0.),hx=abs(hn.x),
 nb=(1.-${sm(C.top - C.fade, C.top, 'hn.y')})*${sm(C.foot, C.foot + C.fade, 'hn.y')};
 vNk=nb*vec4(min(1.,pow(ty,${f(F.curve)})+pow(tr,${f(F.curve)}))*${sm(F.in, F.in + F.xFade, 'hx')}*(1.-${sm(F.out - F.xFade, F.out, 'hx')}),0.,
  pow(max(-nkN.y,0.),${f(CH.curve)})*${g1('hn.x', 0, CH.x)}*${sm(CH.z0, CH.z0 + C.zFade, 'hn.z')}-max(nkN.y,0.)*${g1('hn.x', 0, P.x)}*(1.-${sm(P.z1 - C.zFade, P.z1, 'hn.z')}),0.);
 vNk.yw=vec2(hn.y+${f(F.obl)}*ty/(ty+tr+.001)*hn.z,hn.y);}`;
/** (the fragment's skinSurf) the lines themselves, by vNk (sim/neckTurn.js neckCreaseAt): darker, let in (sh). */
export const NECK_CREASE_GLSL = `
 if(uFE.zw!=vec2(0.)){float lf=vNk.x*pow(.5+.5*cos(vNk.y*${f(F.freq * 2 * Math.PI)}),${f(F.sharp)}),
  lc=max(vNk.z,0.)*(${g1('vNk.w', CH.y, CH.h)}+${f(CH.second[1])}*${g1('vNk.w', CH.second[0], CH.h)}),ln=max(-vNk.z,0.)*${g1('vNk.w', P.y, P.h)};
  sc*=1.-${f(F.dark)}*lf-${f(CH.dark)}*lc-${f(P.dark)}*ln;sh-=${f(F.depth)}*lf+${f(CH.depth)}*lc+${f(P.depth)}*ln;}`;

/** The characters these lay into the figure's program (vertex, fragment): WP-NECK2's added size. */
export const NECK_GLSL_SIZE = {
  vertex: NECK_VERT_DECL.length + NECK_VERT_PRE.length + NECK_HEAD_GLSL.length + NECK_TRAP_GLSL.length + NECK_TRAP_MOVE.length + NECK_CREASE_VERT.length,
  fragment: NECK_CREASE_GLSL.length,
  // (WP-GPUNECKHAIR: the creases' smooth part in the vertex stage)
  crease: NECK_CREASE_VERT.length,
};
