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

export const JIGGLE_VERT_DECL = `uniform vec4 uJig[${JIG_N}];uniform vec4 uMus[3];float jDome(float u,float v){float q=u*u+v*v;return q>=1.?0.:(1.-q)*(1.-q);}`;

/** After begin_vertex and the garment's (transformed, objectNormal, aG, aId in scope). */
export const JIGGLE_VERT = `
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
if(uMus[2].w>.5){int mid=int(aId+.5);if(mid==0||mid==1||mid==12||mid==17||mid==18){
 float mo=0.,mx=position.x;
 if(aG.x>.5&&aG.x<1.5){vec4 m=mx<0.?vec4(uMus[0].x,uMus[0].z,0.,0.):vec4(uMus[0].y,uMus[0].w,0.,0.);
  mo=m.x*jDome((aG.y-.58)/.36,0.)+m.y*jDome((aG.y-1.28)/.3,0.);}
 else if(aG.x>1.5&&aG.x<2.5){vec2 m=mx<0.?vec2(uMus[1].x,uMus[1].z):vec2(uMus[1].y,uMus[1].w);
  mo=m.x*jDome((aG.y-.52)/.34,0.)*smoothstep(-.3,.4,objectNormal.z)+m.y*jDome((aG.y-1.3)/.22,0.)*smoothstep(-.2,.5,-objectNormal.z);}
 else if(aG.x<.5)mo=uMus[2].x*jDome((position.y-1.515)/.055,(abs(mx)-.038)/.018)*smoothstep(-.4,.3,objectNormal.z);
 transformed+=objectNormal*mo;}}`;
