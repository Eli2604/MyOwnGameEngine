/**
 * Fat and muscle that jiggle, drawn (PLAN3 FH): the vertex stage's part of the one operator program (shader.js; no
 * program of its own, no attribute of its own). Each lump's offset for this frame (uJig[i].xyz, m, the bind space: the
 * bone's frame; operator/rig.js OperatorFigure.jiggleStep, sim/bodyDesign.js JIG_LUMPS' order: belly, chest, seat, the
 * right and left thigh, the right and left upper arm, the cheeks) moves the vertices of its region, weighted by where
 * the vertex is on the body (aG: its region and place along a limb; its place and facing in the bind pose), as the fat's
 * own domes are laid (sim/bodyLayers.js surfaceWeights). uJig[0].w: whether any of it is on (0: one branch a vertex,
 * nothing more). What is drawn on the body's meshes (painted clothes, the plate carrier) moves with it.
 */
import { JIG_N } from '../sim/bodyDesign.js';
import { tuned } from '../rig/rigTuning.js';
import { SOFT_SKIN } from '../sim/softSkin.js';
// (WP-OPCOMPILE: what the far program leaves out, render/shaderPatch.js notFar: OP_FAR defined there only)
const NF0 = '\n#ifndef OP_FAR\n', NF1 = '\n#endif\n';

export const JIG_UNIFORM = 'uJig';
/**
 * The cheeks' lump on a head (FEAT-283): a dome over each cheek in the head's own frame at rest (head-local m: its middle
 * at |x| x, y; its half-widths rx, ry; ahead of z0..z1), so the nose between the cheeks and the ears beside them do not
 * swing with it. It was laid in the bind space (y 1.5..1.65, |x| 0.015..0.09): the head is turned 0.42 rad there
 * (sculpt.js P.H), so the nose's tip and one ear sat in the band and swung with every step. human.rig.json tuning, group
 * cheek.
 */
export const CHEEK = tuned('human#human', { x: 0.045, rx: 0.022, y: -0.025, ry: 0.03, z0: 0.04, z1: 0.07 }, { group: 'cheek' });
const jDome = (u, v) => {
  const q = u * u + v * v;
  return q >= 1 ? 0 : (1 - q) * (1 - q);
};
const sstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** The cheeks' lump's weight at a head-local point at rest (the vertex shader's fHead branch, for the tests). */
export const cheekJiggle = (h, C = CHEEK) => jDome((Math.abs(h[0]) - C.x) / C.rx, (h[1] - C.y) / C.ry) * sstep(C.z0, C.z1, h[2]);
const g = (v) => {
  const t = v.toFixed(5).replace(/0+$/, '');
  return t.endsWith('.') ? t + '0' : t;
};
/**
 * Muscles that work (FEAT-202, PLAN3 HA): each slot's swell (m) for this frame (operator/figureDetail.js muscleStep, by
 * the torque its joint holds: rig/rigDetail.js MUSCLE_SLOTS' order: the biceps right and left, the forearms, the
 * thighs' fronts, the calves, the neck's cords; uMus[2].w: any on). Out along the bind normal over the muscle's belly:
 * the biceps and forearms round their limbs, the quadriceps in front, the calves behind, the neck's cords at its sides.
 * Off the close rung all 0 (one branch a vertex).
 */
export const MUS_UNIFORM = 'uMus';
export const musUniformValue = () => ({ value: new Float32Array(12) });
export const jiggleUniformValue = () => ({ value: new Float32Array(JIG_N * 4) });

const JIG_DECL_0 = `uniform vec4 uJig[${JIG_N}];uniform vec4 uMus[3];float jDome(float u,float v){float q=u*u+v*v;return q>=1.?0.:(1.-q)*(1.-q);}`;

/** After begin_vertex and the garment's (transformed, objectNormal, aG, aId in scope). */
const JIG_VERT_0 = `
if(uJig[0].w>.5){int jid=int(aId+.5);if(jid==0||jid==1||jid==2||jid==12||jid==17||jid==18){
 float jax=abs(position.x),jy=position.y;vec3 jo=vec3(0.);
 float jF=smoothstep(-.2,.5,objectNormal.z),jB=smoothstep(-.35,.25,-objectNormal.z);
 float jSeat=jDome((jax-.075)/.1,(jy-.875)/.115)*jB;
 if(aG.x<.5)jo=uJig[0].xyz*(jDome(position.x/.18,(jy-1.03)/.17)*jF)+uJig[1].xyz*(jDome((jax-.095)/.095,(jy-1.245)/.09)*jF)+uJig[2].xyz*jSeat;
 else if(aG.x<1.5)jo=(position.x<0.?uJig[5].xyz:uJig[6].xyz)*(smoothstep(.08,.35,aG.y)*(1.-smoothstep(.7,.98,aG.y)));
 else if(aG.x<2.5)jo=(position.x<0.?uJig[3].xyz:uJig[4].xyz)*(smoothstep(-.1,.2,aG.y)*(1.-smoothstep(.6,.95,aG.y)))+uJig[2].xyz*(jSeat*(1.-smoothstep(0.,.2,aG.y)));
 else if(aG.x<3.5)jo=uJig[7].xyz*((fHead?jDome((abs(fH.x)-${g(CHEEK.x)})/${g(CHEEK.rx)},(fH.y-(${g(CHEEK.y)}))/${g(CHEEK.ry)})*smoothstep(${g(CHEEK.z0)},${g(CHEEK.z1)},fH.z):smoothstep(1.5,1.54,jy)*(1.-smoothstep(1.6,1.65,jy))*smoothstep(.015,.04,jax)*(1.-smoothstep(.07,.09,jax))*smoothstep(-.2,.4,objectNormal.z))
  +smoothstep(1.46,1.49,jy)*(1.-smoothstep(1.53,1.56,jy))*smoothstep(.05,.5,-objectNormal.y)*(1.-smoothstep(.04,.06,jax)));
 transformed+=jo;}}
${NF0}if(uMus[2].w>.5){int mid=int(aId+.5);if(mid==0||mid==1||mid==12||mid==17||mid==18){
 float mo=0.,mx=position.x;
 if(aG.x>.5&&aG.x<1.5){vec4 m=mx<0.?vec4(uMus[0].x,uMus[0].z,0.,0.):vec4(uMus[0].y,uMus[0].w,0.,0.);
  mo=m.x*jDome((aG.y-.58)/.36,0.)+m.y*jDome((aG.y-1.28)/.3,0.);}
 else if(aG.x>1.5&&aG.x<2.5){vec2 m=mx<0.?vec2(uMus[1].x,uMus[1].z):vec2(uMus[1].y,uMus[1].w);
  mo=m.x*jDome((aG.y-.52)/.34,0.)*smoothstep(-.3,.4,objectNormal.z)+m.y*jDome((aG.y-1.3)/.22,0.)*smoothstep(-.2,.5,-objectNormal.z);}
 else if(aG.x<.5)mo=uMus[2].x*jDome((position.y-1.515)/.055,(abs(mx)-.038)/.018)*smoothstep(-.4,.3,objectNormal.z);
 transformed+=objectNormal*mo;}}${NF1}`;
/* ------------------------------------------------------------ the soft skin under the clothes (FEAT-24, WP-JIGGLE) */
/**
 * The press on his flesh (sim/softSkin.js pressValues; operator/rig.js pressStep writes it every frame): uPress[0] a tight
 * waistband (its middle y and half-height in the bind pose, how far it presses in, how far the flesh bulges out above
 * and below it; m), uPress[1] the seat (how far his buttocks and the backs of his thighs are flattened in, how far the
 * flesh is pushed out at their sides; m). All 0: nothing (one branch a vertex). His garments that lie on him take the
 * same press (CLOTH_SOFT_VERT), so the bulge does not come through his shirt.
 */
export const PRESS_UNIFORM = 'uPress';
export const pressUniformValue = () => ({ value: new Float32Array(8) });
const PB = SOFT_SKIN.band;
/** (the band's profile along his height: in under it, out in a dome above and below it) */
const PRESS_FN = `uniform vec4 uPress[2];float fpDome(float u){return u*u>=1.?0.:(1.-u*u)*(1.-u*u);}
float fpBand(float y){if(uPress[0].z<=0.)return 0.;float d=abs(y-uPress[0].x),h=uPress[0].y;
 return -uPress[0].z*(1.-smoothstep(h,h+${g(PB.edge)},d))+uPress[0].w*fpDome((d-h-${g(PB.edge + PB.reach / 2)})/${g(PB.reach / 2)});}`;
/** The band's profile (m out along the skin's normal) at height y for a press P (uPress's 8 floats): fpBand, for the tests. */
export function bandProfile(y, P) {
  if (!(P[2] > 0)) return 0;
  const d = Math.abs(y - P[0]), h = P[1], u = (d - h - PB.edge - PB.reach / 2) / (PB.reach / 2);
  return -P[2] * (1 - sstep(h, h + PB.edge, d)) + P[3] * (u * u >= 1 ? 0 : (1 - u * u) * (1 - u * u));
}

/** The body's meshes the jiggle and the press move (aId: the person's skin and painted clothes). */
export const SOFT_IDS = new Set([0, 1, 2, 12, 17, 18]);
/**
 * A body vertex's lumps (JIGGLE_VERT's weights, but the cheeks': nothing of a garment lies on them): p its bind position,
 * n its normal, G its aG (region, place along the limb) → into w (JIG_N weights).
 */
export function lumpWeights(p, n, G, w = new Float32Array(JIG_N)) {
  w.fill(0);
  const ax = Math.abs(p[0]), y = p[1], nz = n[2];
  const jF = sstep(-0.2, 0.5, nz), jB = sstep(-0.35, 0.25, -nz);
  const seat = jDome((ax - 0.075) / 0.1, (y - 0.875) / 0.115) * jB;
  if (G[0] < 0.5) {
    w[0] = jDome(p[0] / 0.18, (y - 1.03) / 0.17) * jF;
    w[1] = jDome((ax - 0.095) / 0.095, (y - 1.245) / 0.09) * jF;
    w[2] = seat;
  } else if (G[0] < 1.5) w[p[0] < 0 ? 5 : 6] = sstep(0.08, 0.35, G[1]) * (1 - sstep(0.7, 0.98, G[1]));
  else if (G[0] < 2.5) {
    w[p[0] < 0 ? 3 : 4] = sstep(-0.1, 0.2, G[1]) * (1 - sstep(0.6, 0.95, G[1]));
    w[2] = seat * (1 - sstep(0, 0.2, G[1]));
  }
  return w;
}
/**
 * A body vertex's share of the press (PRESS_VERT's weights): [the band's (his trunk and the top of his legs), the seat's
 * in (his buttocks and the backs of his thighs, facing back in the bind pose), the seat's out (their sides)].
 */
export function pressWeights(p, n, G, out = [0, 0, 0]) {
  const back = sstep(0.05, 0.6, -n[2]), side = sstep(0.4, 0.9, Math.abs(n[0]));
  out[0] = out[1] = out[2] = 0;
  if (G[0] < 0.5) {
    const s = jDome((Math.abs(p[0]) - 0.075) / 0.11, (p[1] - 0.86) / 0.12);
    out[0] = 1;
    out[1] = s * back;
    out[2] = s * side * (1 - back);
  } else if (G[0] > 1.5 && G[0] < 2.5) {
    const win = sstep(-0.05, 0.1, G[1]) * (1 - sstep(0.55, 0.8, G[1]));
    out[0] = 1 - sstep(0.1, 0.25, G[1]);
    out[1] = win * back;
    out[2] = win * side * (1 - back);
  }
  return out;
}

/** The press on his own skin: after JIGGLE_VERT (position, objectNormal, aG, aId in scope). */
export const PRESS_VERT = `${NF0}
if(uPress[0].z>0.||uPress[1].x>0.){int pid=int(aId+.5);if(pid==0||pid==1||pid==2||pid==12||pid==17||pid==18){
 float pbk=smoothstep(.05,.6,-objectNormal.z),psd=smoothstep(.4,.9,abs(objectNormal.x)),pe=0.,pi=0.,po=0.;
 if(aG.x<.5){float s=jDome((abs(position.x)-.075)/.11,(position.y-.86)/.12);pe=1.;pi=s*pbk;po=s*psd*(1.-pbk);}
 else if(aG.x>1.5&&aG.x<2.5){float w=smoothstep(-.05,.1,aG.y)*(1.-smoothstep(.55,.8,aG.y));pe=1.-smoothstep(.1,.25,aG.y);pi=w*pbk;po=w*psd*(1.-pbk);}
 transformed+=objectNormal*(fpBand(position.y)*pe-uPress[1].x*pi+uPress[1].y*po);}}${NF1}`;

/**
 * A garment's vertices on the soft skin under it (operator/clothFigure.js fittedFor, from sim/clothDrape.js fitDrapes'
 * near: each vertex's nearest point of his body, its triangle and barycentrics, how far out it is and its own offset):
 * the body's weights there blended (the same weights his skin moves by), faded out over SOFT_SKIN.follow.reach past its
 * offset and where it is live (near.fol, when fitDrapes gives it: each vertex's follow before the live fade, at least
 * that of the cloth under it: WP-PIRATEKIT3, the snug baldric had followed half as much as the waistcoat under it, which
 * came through it on his chest). body: the body mesh's arrays { pos, nrm (any scale), G (aG), id (aId) }. → { jig
 * (Float32Array n × 4: the two lumps' weight and index), pr (n × 3: the band's, the seat's in and out) }.
 */
export function clothSoftAttrs(near, body, live = null, R = SOFT_SKIN.follow) {
  const n = near.n, jig = new Float32Array(n * 4), pr = new Float32Array(n * 3);
  const W = new Float32Array(JIG_N), Wv = new Float32Array(JIG_N), P3 = [0, 0, 0], p = [0, 0, 0], q = [0, 0, 0], G = [0, 0];
  const BP = body.pos, BN = body.nrm, BG = body.G, BI = body.id;
  for (let i = 0; i < n; i++) {
    if (!near.has[i]) continue;
    const f = (near.fol ? near.fol[i] : 1 - sstep(near.off, near.off + R.reach, near.sd[i])) * (1 - (live?.[i] ?? 0));
    if (f <= 0.001) continue;
    W.fill(0);
    let e = 0, s = 0, o = 0;
    for (let c = 0; c < 3; c++) {
      const b = near.tri[i * 3 + c], u = near.bar[i * 3 + c];
      if (!(u > 0) || (BI && !SOFT_IDS.has(Math.round(BI[b])))) continue;
      for (let k = 0; k < 3; k++) (p[k] = BP[b * 3 + k]), (q[k] = BN[b * 3 + k]);
      const l = Math.hypot(q[0], q[1], q[2]) || 1;
      (q[0] /= l), (q[1] /= l), (q[2] /= l);
      (G[0] = BG[b * 2]), (G[1] = BG[b * 2 + 1]);
      lumpWeights(p, q, G, Wv);
      for (let k = 0; k < JIG_N; k++) W[k] += Wv[k] * u;
      pressWeights(p, q, G, P3);
      (e += P3[0] * u), (s += P3[1] * u), (o += P3[2] * u);
    }
    let a = -1, b2 = -1;
    for (let k = 0; k < JIG_N; k++) {
      if (!(W[k] > 0.001)) continue;
      if (a < 0 || W[k] > W[a]) (b2 = a), (a = k);
      else if (b2 < 0 || W[k] > W[b2]) b2 = k;
    }
    if (a >= 0) (jig[i * 4] = W[a] * f), (jig[i * 4 + 1] = a);
    if (b2 >= 0) (jig[i * 4 + 2] = W[b2] * f), (jig[i * 4 + 3] = b2);
    (pr[i * 3] = e * f), (pr[i * 3 + 1] = s * f), (pr[i * 3 + 2] = o * f);
  }
  return { jig, pr };
}

/** The cloth's declarations (operator/clothFigure.js clothMaterial; the figure's own uJig and uPress, shared). */
export const CLOTH_SOFT_DECL = `attribute vec4 aJig;attribute vec3 aPr;uniform vec4 uJig[${JIG_N}];uniform vec3 uFol;${PRESS_FN}`;
/**
 * A garment's vertex on the soft skin (after its transformed; normal, aBind in scope): the two lumps under it by their
 * weights (along his skin by its cloth's bend, out of it whole: nothing of the flesh through it), the band and the seat
 * pressing it as they press his skin. Skinned only: the live cloth's plain mesh is simulated where it is.
 */
export const CLOTH_SOFT_VERT = `
#ifdef USE_SKINNING
if(uJig[0].w>.5||uPress[0].z>0.||uPress[1].x>0.){vec3 sj=vec3(0.);
 if(uJig[0].w>.5&&aJig.x+aJig.z>0.)sj=uJig[int(aJig.y+.5)].xyz*aJig.x+uJig[int(aJig.w+.5)].xyz*aJig.z;
 float sn=dot(sj,normal);sj=(sj-normal*sn)*uFol.x+normal*(sn>0.?sn*uFol.z:sn*uFol.x);
 transformed+=sj+normal*((fpBand(aBind.y)*aPr.x-uPress[1].x*aPr.y+uPress[1].y*aPr.z)*uFol.y);}
#endif`;

/** The figure's declarations and its vertex stage's part (shader.js: his program's and his stand-in's): the jiggle, the muscles working and the press. */
export const JIGGLE_VERT_DECL = JIG_DECL_0 + PRESS_FN;
/** After begin_vertex and the garment's (transformed, objectNormal, aG, aId in scope). */
export const JIGGLE_VERT = JIG_VERT_0 + PRESS_VERT;
