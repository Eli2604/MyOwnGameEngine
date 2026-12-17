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

export const JIG_UNIFORM = 'uJig';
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
 else if(aG.x<3.5)jo=uJig[7].xyz*(smoothstep(1.5,1.54,jy)*(1.-smoothstep(1.6,1.65,jy))*smoothstep(.015,.04,jax)*(1.-smoothstep(.07,.09,jax))*smoothstep(-.2,.4,objectNormal.z)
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
