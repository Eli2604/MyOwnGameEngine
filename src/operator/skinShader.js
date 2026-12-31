/**
 * The skin's detail and the weather's masks in the operator's one shared program (operator/shader.js;
 * the sculpting tool's phase 2): uniforms of each figure's material, so no figure has a program of
 * its own. Set by operator/sculptLayers.js (fleshFigure's applySkin, skinMasks).
 *
 *  - uSkL: veins, tendons, age (0..1 each; the age the skin's ageing, FEAT-455: sim/ageLook.js skinAgeOf, his looks' age when his
 *    body has none of its own), the sculpt view (1: his clothes drawn as his skin).
 *  - uSkG: the face's skin regions (FEAT-455, render/skinLook.js: the oil, dry, red and dark maps; shared, constant).
 *  - uVn: the veins raised under strain (FEAT-202: the right arm, the left, the neck, the hands; 0..1, the most of it and uSkL.x).
 *  - uSkM: x the scars' count, y the weather masks on.
 *  - uScA[4], uScB[4]: each scar a segment (a.xyz, its width; b.xyz), in the bind pose; b.w > 0 a wound's freshness (FEAT-273:
 *    sim/hitMarks.js woundSlots, 1 open and wet red .. 0 the scar's line; FEAT-462: a body scar's age, sim/bodyScars.js scarFresh, fresh
 *    red .. below 0 old, pale and sunken); a bruise its width < 0 (its radius), b.w its age.
 *  - uWx[18]: per region of the body (sculptLayers.js WX_REGIONS: head, neck, chest, belly, back, seat,
 *    each arm's upper and fore, each hand, each thigh, shin and foot) wet, mud, snow, sweat (0..1).
 *  - uWxE[2]: the weather's extras (sim/bodyWeather.js, phase 5): [0] the mud's colour (sRGB; 0: the
 *    old brown) and how dry it is (0 fresh and wet, 1 caked pale and cracking); [1] the water line's
 *    mark (its height in the bind pose, m), how wet it still is, the rime on his beard and brows.
 *  - uWxS[18]: per region the stains' tint (sRGB, amount: sim/bodyWeather.js stain; what a trace map left
 *    when it was freed, FEAT-197): the middle distance's stain.
 *  - uSkR: the bones and veins through the skin (FEAT-379; render/skinRelief.js reliefVec: bones, ribs, hips, veins 0..1).
 *  - uBH, uBH2: the body hair (FEAT-379 stage 2; sim/bodyHair.js bodyHairVec: arms, chest, armpits, legs; back, growth), drawn by
 *    render/bodySkin.js bodyHair; wet skin's beads and rivulets there too (wetSkin, from wxSurf).
 *  - uBhM: the body hair's chart (WP-HAIRZONE4, FEAT-420; operator/bodyHairMask.js, a texture in the trace map's chart: where
 *    it grows, the armpits', its length and turn; operator/bodyHairMaskFig.js binds each figure's: the shared default, or his own
 *    when his body zones are painted; operator/shader.js gives a new material the default).
 *  - uRv[6]: the rivulets running (WP-RIVULETS; sim/bodyWet.js rivuletFlow, put on by operator/bodyWeatherFig.js rivuletsOnFigure):
 *    per region of uWx its phase (m run along its lie), [18] (uRv[4].z) 1 where they run (the close rung), else 0: still; [20],
 *    [21] (uRv[5].xy, WP-GPUVEINS) the arm mesh's wrist bands' own phases (his left, his right), along the forearm's lie.
 *  - uTr, uTrOn: his trace map close up (operator/traceFig.js, sim/traceMap.js; FEAT-197): wet, mud, sand
 *    and the stains where they touched, on his skin and painted clothes; beads and a film on his glasses'
 *    lenses and frames (ids 7, 5: nothing soaks into glass).
 *
 * Veins: the superficial veins where anatomy runs them, raised over the skin (a rounded rise a few mm
 * wide, bluish under thin skin), as strong as his leanness and muscle show them (sim/bodyLayers.js
 * skinDetail): the cephalic up the forearm's thumb side and the biceps' outer edge, the basilic up its
 * little-finger side, the median cubital across the elbow's front between them, the median vein up the
 * forearm's middle, the back of the hand's network (the arch over the metacarpals, the veins from it
 * to the wrist), the external jugular down the neck's side from behind the jaw to the collarbone (the
 * anatomy's jugular runs deep at sim/anatomy.js's angle 1.1: this one over it, under the skin). Each
 * path is in the bone's own frame (along it, round it), so it stays on his arm whatever its muscle. Tendons: the backs of the hands' lines to the knuckles, the
 * wrist's front, the neck's cords. Age: blotches, a fine crepe, a drier skin.
 */
import { SC } from './sculpt.js';
import { TRACE_GLSL, traceUniformValues } from './traceFig.js';
import { MK_FRECKLES_BODY } from './faceMakeup.js';
import SKIN_RULES from '../files/rules/skin.json' with { type: 'json' };
import { HAND_UNIFORMS, handUniformValues, HAND_FRAG_DECL, HAND_FRAG_FN, HAND_AFTER, HAND_FINE_ROWS, HAND_FINE_AT, HAND_FRAMES } from './handShader.js';
import { BODY_RELIEF_GLSL, RELIEF_TINT, RELIEF_VEIN_H, RELIEF_BUMP } from '../render/skinRelief.js';
import { BODY_HAIR_GLSL, WET_SKIN_GLSL, WET_BASE, gf, HAIR_LOOK, ARM_ROW } from '../render/bodySkin.js';
import { glslVec } from '../render/shaderPatch.js';
// (WP-OPCOMPILE: what the far program leaves out, render/shaderPatch.js notFar: OP_FAR defined there only)
const NF0 = '\n#ifndef OP_FAR\n', NF1 = '\n#endif\n';
import { RIV_N, RIV_ROWS } from '../sim/bodyWet.js';
import { SKIN_LOOK_ROWS, SKIN_LOOK_DECL } from '../render/skinLook.js';

const GF = SKIN_RULES.spotFade.goose;

// (FEAT-378: the hands sculpted, operator/handShader.js: their relief and the nails' polish)
// (FEAT-455, WP-AGESKIN: uSkG the face's skin regions, render/skinLook.js SKIN_LOOK_ROWS: one array shared by every figure's material)
export const SKIN_UNIFORMS = ['uVn', 'uSkL', 'uSkR', 'uBH', 'uBH2', 'uSkM', 'uScA', 'uScB', 'uWx', 'uWxE', 'uWxS', 'uRv', 'uTr', 'uTrOn', 'uHH', 'uBhM', 'uSkG', ...HAND_UNIFORMS];

/* ---------- the frames the veins run in (bind space, shared by every figure: constants of the one program) ---------- */
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const nz = (a) => {
  const l = Math.hypot(...a) || 1;
  return a.map((x) => x / l);
};
const perp = (v, u) => nz(sub(v, u.map((x) => x * dot(v, u))));
const v3 = (a) => glslVec(a);
/** Per arm (0 right, 1 left): shoulder, elbow, wrist; the upper arm's along, front (the bend), out; the forearm's along, front, out. */
export const VEIN_FRAMES = SC.ARMS.map((A, i) => {
  const sx = i ? 1 : -1;
  const u = nz(sub(A.E, A.S)), f = nz(sub(A.C, A.E));
  // (each bone's two axes round it at right angles: the angle round the bone is then the arc on the skin)
  const cross = (a, c) => [a[1] * c[2] - a[2] * c[1], a[2] * c[0] - a[0] * c[2], a[0] * c[1] - a[1] * c[0]];
  const across = (ax, fr) => {
    const c = nz(cross(ax, fr));
    return c[0] * sx < 0 ? c.map((x) => -x) : c;
  };
  const b = perp(f, u), out = across(u, b);
  const fb = perp(u.map((x) => -x), f), fo = across(f, fb);
  return { S: A.S, E: A.E, C: A.C, u, b, out, f, fb, fo };
});
// (Per hand: the wrist, the knuckles' middle, across the knuckles, the back of the hand's way: operator/handShader.js, WP-HANDSKIN)
export { HAND_FRAMES };
/**
 * (WP-HANDBACKS) Per hand (0 right, 1 left) the bones the body hair on its back lies over, the bare hands' sculpt's
 * (sculpt.js handsBare) in figure space: 0..3 the metacarpals (index, middle, ring, little: from by the wrist to the
 * knuckle; kind 'meta'), 4..7 the fingers' first phalanges (from the knuckle; 'finger'), 8 the thumb's first phalanx (past its
 * metacarpal; 'thumb'). Each S its start, D along it (unit), L its length, Y out of its back (unit, square to D; the
 * metacarpals' away from the palm), r its radius, w its share of the forearms' density (bodyHair.json look.hands share,
 * fingers, thumb). A metacarpal's span is bodyHair.json look.hands.meta of it (from before it, towards the wrist, to past its
 * knuckle), so one window (look.hands.along) serves every bone. render/bodySkin.js bhHand (from the uniform uHH: HAND_HAIR_UNIFORM),
 * render/tslBody.js, operator/bodyHairCards.js bhHandAt.
 */
export const HAND_HAIR_SEGS = SC.HANDS.map((H) => {
  const R = SC.P.R, B = H.bare;
  const w = (q) => [0, 1, 2].map((k) => R.o[k] + R.x[k] * q[0] + R.y[k] * q[1] + R.z[k] * q[2]);
  const wd = (v) => [0, 1, 2].map((k) => R.x[k] * v[0] + R.y[k] * v[1] + R.z[k] * v[2]);
  const HH = HAIR_LOOK.hands;
  const seg = (kind, role, a, b, y, r) => {
    let S = w(a);
    const E = w(b), D = nz(sub(E, S));
    let L = Math.hypot(...sub(E, S));
    // (a metacarpal's span: from before it to past its knuckle, look.hands.meta of its length)
    if (kind === 'meta') (S = S.map((x, k) => x + D[k] * L * HH.meta[0])), (L *= HH.meta[1] - HH.meta[0]);
    return { kind, role, S, D, L, Y: perp(wd(y), D), r, w: kind === 'meta' ? HH.share : kind === 'finger' ? HH.fingers : HH.fingers * HH.thumb };
  };
  const fingers = B.digits.filter((g) => !g.thumb), thumb = B.digits.find((g) => g.thumb);
  const back = B.pal.map((x) => -x);
  return [
    ...B.meta.map((m, i) => seg('meta', fingers[i].role, m[0], m[1], back, m[2])),
    ...fingers.map((g) => seg('finger', g.role, g.segs[0][0], g.segs[0][1], g.segs[0][4].y, g.segs[0][2])),
    seg('thumb', 'thumb', thumb.segs[1][0], thumb.segs[1][1], thumb.segs[1][4].y, thumb.segs[1][2]),
  ];
});
/** (WP-HANDBACKS) the bones a hand's hair lies over (HAND_HAIR_SEGS[i].length). */
export const HAND_HAIR_N = 9;
/**
 * (WP-HANDBACKS) The uniform uHH (its first vec4[54]: after them the hand's fine relief's rows, HAND_BONE_UNIFORM; one array shared by every figure's material: constants in a uniform, not in the
 * program's text, WP-SHADERCOST): per bone (the right hand's 9, then the left's) [S, L], [D, w], [Y, r].
 */
export const HAND_HAIR_UNIFORM = Float32Array.from(HAND_HAIR_SEGS.flat().flatMap((g) => [...g.S, g.L, ...g.D, g.w, ...g.Y, g.r]));
/**
 * (WP-HANDSKIN) The whole of uHH: the hair's bones (HAND_HAIR_UNIFORM, its first 54 vec4s, all bhHand reads), then the hand's fine
 * relief's (operator/handShader.js HAND_FINE_ROWS: the fingers' second phalanges, the palms' frames, the joints' numbers, the
 * palm's lines; handFine reads them), then the arms' vein frames (ARM_ROWS_AT: per arm 8 rows, VEIN_FRAMES' S, E, u, b, out, f, fb, fo;
 * armVeins reads them: WP-HANDSKIN moved them out of the program's text, so the hand's relief fits its budget).
 */
export const ARM_ROWS_AT = HAND_FINE_AT.end;
export const HAND_BONE_UNIFORM = Float32Array.from([...HAND_HAIR_UNIFORM, ...HAND_FINE_ROWS, ...VEIN_FRAMES.flatMap((F) => ['S', 'E', 'u', 'b', 'out', 'f', 'fb', 'fo'].flatMap((k) => [...F[k], 0]))]);
if (HAND_HAIR_UNIFORM.length !== HAND_FINE_AT.mid * 4 || HAND_HAIR_UNIFORM.length + HAND_FINE_ROWS.length !== ARM_ROWS_AT * 4 || ARM_ROWS_AT !== ARM_ROW) throw new Error('uHH: its rows out of order');
/** Its uniforms' starting values (each material its own). */
export const skinUniformValues = () => ({ uVn: { value: [0, 0, 0, 0] }, uSkL: { value: [0, 0, 0, 0] }, uSkR: { value: [0, 0, 0, 0] }, uBH: { value: [0, 0, 0, 0] }, uBH2: { value: [0, 0, 0, 0] }, uSkM: { value: [0, 0, 0, 0] }, uScA: { value: new Float32Array(16) }, uScB: { value: new Float32Array(16) }, uWx: { value: new Float32Array(72) }, uWxE: { value: new Float32Array(8) }, uWxS: { value: new Float32Array(72) }, uRv: { value: new Float32Array(RIV_N) }, uHH: { value: HAND_BONE_UNIFORM }, uBhM: { value: null }, uSkG: { value: SKIN_LOOK_ROWS }, ...traceUniformValues(), ...handUniformValues() });

export const SKIN_FRAG_DECL = `uniform sampler2D uBhM;uniform vec4 uHH[${HAND_BONE_UNIFORM.length / 4}];uniform vec4 uVn;uniform vec4 uSkL;uniform vec4 uSkR;uniform vec4 uBH;uniform vec4 uBH2;uniform vec4 uSkM;uniform vec4 uScA[4];uniform vec4 uScB[4];uniform vec4 uWx[18];uniform vec4 uWxE[2];uniform vec4 uWxS[18];uniform vec4 uRv[${RIV_ROWS}];` + TRACE_GLSL + NF0 + BODY_RELIEF_GLSL + NF1 + HAND_FRAG_DECL + SKIN_LOOK_DECL;

const RELIEF_V3 = `vec3(${RELIEF_TINT.map((x) => x.toFixed(3)).join(',')})`, RELIEF_VH = RELIEF_VEIN_H.toFixed(5);
// (WP-BODYFIX: the relief's, veins' and tendons' heights in the bump × src/files/rules/skinRelief.json bump)
const RB = RELIEF_BUMP.toFixed(3), VEIN_SH = (0.0014 * RELIEF_BUMP).toFixed(6), TEND_SH = (0.0004 * RELIEF_BUMP).toFixed(6);
/** After the garment's functions (vn, vQ, fbm, lin, sc, sr, sh, vG in scope). */
export const SKIN_FRAG_FN = `${NF0}
// (a vein's rise at a distance d (m) from its line, w its half-width: a rounded ridge)
float vRise(float d,float w){float q=d/(w*3.);return exp(-2.5*q*q);} // (a soft ridge: no hard edge for the bump to alias on)
// (the angle between two angles, wrapped)
float dAng(float a,float b){float d=mod(a-b+3.14159,6.28318)-3.14159;return abs(d);}
// the arm's superficial veins at p: (rise 0..1) by its frame; t along it (0 the shoulder, 1 the elbow, 2 the wrist)
// (its frame from the uniform uHH's rows, ARM_ROWS_AT: i 0 the right arm, 1 the left)
float armVeins(vec3 p,float t,int i){int k=${ARM_ROWS_AT}+i*8;vec3 S=uHH[k].xyz,E=uHH[k+1].xyz,U=uHH[k+2].xyz,B=uHH[k+3].xyz,O=uHH[k+4].xyz,F=uHH[k+5].xyz,FB=uHH[k+6].xyz,FO=uHH[k+7].xyz;
 float r=0.;float wig=.05*sin(t*11.);
 if(t<1.05){vec3 d=p-S;vec3 q=d-U*dot(d,U);float R=max(length(q),.01);float th=atan(dot(q,O),dot(q,B));
  // the cephalic up the biceps' outer edge; the basilic up the inner side's lower half
  r=max(r,vRise(dAng(th,.95-.3*t+wig)*R,.0026)*smoothstep(.15,.35,t));
  r=max(r,vRise(dAng(th,-1.05+wig)*R,.0028)*smoothstep(.45,.65,t));
  // the median cubital: across the elbow's front, from the cephalic below to the basilic above
  float mc=mix(.6,-1.,clamp((1.02-t)/.14,0.,1.));
  r=max(r,vRise(dAng(th,mc)*R,.0026)*smoothstep(.84,.9,t));
 }else{vec3 d=p-E;vec3 q=d-F*dot(d,F);float R=max(length(q),.01);float th=atan(dot(q,FO),dot(q,FB));float s=clamp(t-1.,0.,1.);
  // the cephalic up the thumb's side (round towards the back at the wrist), the basilic up the little finger's,
  // the median vein up the middle, a branch across (a lean man's), the median cubital at the elbow
  r=max(r,vRise(dAng(th,.55+1.45*s*s+wig)*R,.0027-.0006*s));
  r=max(r,vRise(dAng(th,-.6-1.8*s*s+wig)*R,.0027-.0006*s)*smoothstep(1.,1.1,t));
  // (the back of the forearm: a vein up its middle from the wrist's back, where a pronated arm shows it)
  r=max(r,.85*vRise(dAng(th,3.14159-.25*sin(s*7.)+wig)*R,.0022)*smoothstep(1.4,1.5,t));
  r=max(r,vRise(dAng(th,.05+.12*sin(s*9.)+wig)*R,.0022)*smoothstep(1.1,1.2,t)*(1.-smoothstep(1.75,1.9,t)));
  r=max(r,.8*vRise(dAng(th,mix(-.35,.9,clamp((s-.3)/.35,0.,1.)))*R,.002)*smoothstep(1.28,1.34,t)*(1.-smoothstep(1.62,1.68,t)));
  r=max(r,vRise(dAng(th,mix(.55,-.6,clamp((t-.96)/.14,0.,1.)))*R,.0026)*(1.-smoothstep(1.08,1.14,t)));
  r*=1.-smoothstep(1.93,2.02,t);
 }
 return r;}
// the back of the hand's network: the arch over the metacarpals, the veins from the knuckles to it and from it to the wrist
// (its frame from the uniform uHH's rows at i: HAND_FINE_AT.frame, a hand 4: the wrist and the length, along and the width, across, its back)
float handVeins(vec3 p,int i){vec3 W=uHH[i].xyz,A=uHH[i+1].xyz,C=uHH[i+2].xyz,Bk=uHH[i+3].xyz;vec2 L=vec2(uHH[i].w,uHH[i+1].w);
 vec3 d=p-W;float back=dot(d,Bk);if(back<.004)return 0.;
 float u=dot(d,A)/L.x,v=dot(d,C)/L.y;float r=0.;
 float arch=.45+.12*v*v;r=max(r,vRise(abs(u-arch)*L.x,.0022)*(1.-smoothstep(.45,.62,abs(v))));
 for(int k=0;k<3;k++){float vk=-.32+.32*float(k)+.05*sin(u*9.+float(k));r=max(r,vRise(abs(v-vk)*L.y,.0019)*smoothstep(arch-.02,arch+.04,u)*(1.-smoothstep(.85,.95,u)));}
 for(int k=0;k<2;k++){float sd=float(k)*2.-1.;float vk=sd*(.48-.25*(arch-u));r=max(r,vRise(abs(v-vk)*L.y,.0023)*(1.-smoothstep(arch-.02,arch+.04,u))*smoothstep(-.15,0.,u));}
 return r*smoothstep(.004,.009,back);}${NF1}
void skinDetail(vec3 p){
 float rg=vG.x,t=vG.y,ax=abs(p.x);
 // (FEAT-379) the bones and veins through the skin: the clavicles, sternum, shoulder blades, the lower ribs, the hip bones,
 // the body's veins (render/skinRelief.js), as much as his fat, muscle, age, effort and heat let them show (uSkR)
${NF0} if(uSkR.x+uSkR.y+uSkR.z+uSkR.w>0.){vec2 rl=bodyRelief(p,rg,uSkR);rl.x*=${RB};sh+=rl.x;shM+=rl.x;sc=mix(sc,sc*${RELIEF_V3},clamp(rl.y/${RELIEF_VH},0.,1.)*.5);}
 // (their heights in shM too: the red's normal sees them, operator/shader.js; WP-BODYFIX: no red streak beside each)
 // veins: raised along their paths (armVeins, handVeins, the external jugular), bluish under the skin
 // (FEAT-202: under strain they rise more, uVn: the right arm, the left, the neck, the hands; operator/figureDetail.js)
 float vS=rg>.5&&rg<1.5?(p.x<0.?uVn.x:uVn.y):rg>3.5&&rg<4.5?uVn.w:uVn.z,vK=max(uSkL.x,vS);
 if(vK>0.){
  float v=0.;
  if(rg>.5&&rg<1.5)v=armVeins(p,t,p.x<0.?0:1);
  else if(rg>3.5&&rg<4.5&&uHd.w<.5)v=handVeins(p,length(p-uHH[${HAND_FINE_AT.frame}].xyz)<length(p-uHH[${HAND_FINE_AT.frame + 4}].xyz)?${HAND_FINE_AT.frame}:${HAND_FINE_AT.frame + 4});
  else if(rg<.5||(rg>2.5&&rg<3.5)){vec3 h=headL(p);if(h.y<-.06&&h.y>-.21){
   // the external jugular: from behind the jaw's angle down across the neck's side to the collarbone's middle
   float th=atan(abs(h.x),h.z),R=max(length(h.xz),.02);float k=clamp((-.07-h.y)/.13,0.,1.);
   v=vRise(dAng(th,1.2+.45*k+.05*sin(h.y*90.))*R,.0032)*smoothstep(-.065,-.085,h.y)*(1.-smoothstep(-.19,-.21,h.y))*.85;}}
  v*=vK;
  if(v>0.){sh+=${VEIN_SH}*v;shM+=${VEIN_SH}*v;sc=mix(sc,sc*vec3(.76,.83,1.04),v*.5);}
 }
 // tendons: the backs of the hands to the knuckles, the wrist's front, the neck's cords
 if(uSkL.y>0.){
  float te=0.;
  if(rg>3.5&&rg<4.5)te=uHd.w>.5?0.:pow(abs(sin(p.x*260.+p.z*120.)),10.)*.7;
  else if(rg>.5&&rg<1.5)te=smoothstep(1.8,1.95,t)*(1.-smoothstep(1.98,2.05,t))*pow(abs(sin((p.x+p.z)*300.)),8.);
  te+=(1.-smoothstep(.006,.011,abs(ax-.03-(1.5-p.y)*.25)))*smoothstep(1.4,1.44,p.y)*(1.-smoothstep(1.5,1.54,p.y))*.8;
  sh+=${TEND_SH}*te*uSkL.y;shM+=${TEND_SH}*te*uSkL.y;sc*=1.+.05*te*uSkL.y;
 }${NF1}
 // age: a fine, low-contrast mottling, a fine crepe, a drier skin (WP-AGESKIN4: fainter, .45 → .25; the crepe coarser, .00005 → .00008; WP-AGESKIN5: the ~1 cm blotches were hard-edged orange discs: soft (.62-.8 → .4-.9) and a neutral brown (.82,.7,.58 → .9,.86,.82))
 if(uSkL.z>0.){float a=uSkL.z;float sp=smoothstep(.4,.9,vQ(p*90.,90.));sc=mix(sc,sc*vec3(.9,.86,.82),sp*a*.25);
  sh+=.00008*a*vQ(vec3(p.x*900.,p.y*260.,p.z*900.),900.);sr=mix(sr,.68,a*.4);}
 // scars: a pale, raised, glossier line (in relief at the ladder's close rung only: uSkM.z, PLAN3 ET); a bruise (its
 // width < 0: its radius, PLAN3 ET): a soft blotch, dark red-purple fresh, yellowing green as it ages (uScB.w), a little swollen
 float rl=uSkM.z<.5||uSkM.z>2.5?1.:0.;
 // (WP-SHADERCOST: bounded by uOpN (4, a uniform the compiler cannot count, shader.js), so D3D keeps it one loop, not
 // four copies of its wounds and bruises with their noise)
 for(int i=0;i<uOpN;i++){if(float(i)>=uSkM.x)break;vec3 a=uScA[i].xyz,b=uScB[i].xyz,ab=b-a;
  float h=clamp(dot(p-a,ab)/max(dot(ab,ab),1e-8),0.,1.);float d=length(p-a-ab*h);
  if(uScA[i].w<0.){float R=-uScA[i].w;float bz=(1.-smoothstep(R*.25,R,d))*(.65+.35*vQ(p*240.,240.));float ag=uScB[i].w;
   vec3 bc=mix(mix(vec3(.5,.2,.32),vec3(.42,.3,.45),smoothstep(0.,.35,ag)),vec3(.86,.8,.46),smoothstep(.45,1.,ag));
   sc=mix(sc,sc*bc,bz*.75);sh+=.0004*bz*(1.-ag)*rl;continue;}
  // (FEAT-273: uScB.w > 0 a wound, its freshness: 1 open, wet and dark red, sunken; towards 0 closing to the scar's line;
  // FEAT-462 WP-BODYSCARS: below 0 an old body scar, paler and sunken, sim/bodyScars.js scarFresh)
  float w=max(uScA[i].w,.001),l=uScB[i].w;
  float s=1.-smoothstep(w*.45,w,d);sc=mix(sc,mix(sc*vec3(1.16,.9,.88),vec3(.3,.015,.02),l),s*(.75+.2*l));sh+=.0005*s*(1.-d/w)*rl*(1.-2.*l+min(l,0.)*20.);sr=mix(sr,.32-.17*l,s);}
}
${NF0}// (PLAN3 ET, the skin's life at the ladder's close rung: goosebumps (uSkM.w: cold, sim/bodyWeather.js chill, or fear) on the
// trunk, arms and legs: the follicles raised in small bumps, the skin paler and bluish, the fine hairs up (a little fuzz in the
// sheen); freckles (uFM.w, his looks') on the shoulders, the upper back and chest, the arms)
void skinLife(vec3 p,bool face){
 float rg=vG.x;bool body=rg<2.5&&!face;
 if(uSkM.w>0.&&body&&uSkM.z>2.5){float g=uSkM.w;float a1=aF(${(620 * GF).toFixed(1)}),a2=aF(${(1300 * GF).toFixed(1)});float gb=a1>0.?smoothstep(.55,.8,vn(p*620.))*a1:0.;float gb2=a2>0.?smoothstep(.6,.85,vn(p*1300.+7.))*a2:0.;
  // (each follicle raised: a bump with its own small shadow ring; the skin between paler)
  sh+=(.00012*gb+.00005*gb2)*g;sc*=1.-.08*g*gb;sc=mix(sc,sc*vec3(.88,.93,1.05),.6*g);sSheen+=vec3(.07,.065,.06)*g;sr=mix(sr,.62,.4*g);}
 // (FEAT-350: their density, size and seed, and an amount over his looks' own: operator/faceMakeup.js)
 ${MK_FRECKLES_BODY}
}
${HAND_FRAG_FN}${NF1}
// (the weather's region of the body: sculptLayers.js WX_REGIONS)
int wxRegion(vec3 p){
 float rg=vG.x,t=vG.y;int sx=p.x<0.?1:0;bool back=p.z<-.02;
 if(rg<.5){if(abs(p.x)>.19&&p.y>1.28)return 6+sx;if(p.y>1.45)return 1;if(p.y<.97)return back?5:3;if(p.y>1.18)return back?4:2;return back?4:3;}
 if(rg<1.5)return t<1.?6+sx:t<2.?8+sx:10+sx;
 if(rg<2.5)return t<0.?5:t<1.?12+sx:t<1.85?14+sx:16+sx;
 if(rg<3.5)return p.y<1.53?1:0;
 if(rg<4.5)return 10+sx;
 return 3;
}
${NF0}${BODY_HAIR_GLSL}${WET_SKIN_GLSL}${NF1}// (up: how far the surface faces up in the world, 0..1: worked out where the normal's varying is declared)
void wxSurf(vec3 p,int id,float up){
 int rg=wxRegion(p);vec4 W=uWx[rg];vec4 WS=uWxS[rg];
 // the water line's mark (wading: wet up to it, a soft, slightly ragged edge)
 if(uWxE[1].y>0.)W.x=max(W.x,uWxE[1].y*(1.-smoothstep(uWxE[1].x-.025,uWxE[1].x+.012,p.y+.01*vn(p*30.))));
 // rime on the beard and brows (the face's lower half and brow ridge)
 float rime=0.;if(uWxE[1].z>0.&&vG.x>2.5&&vG.x<3.5&&p.z>.03){vec3 h=headL(p);rime=uWxE[1].z*max(smoothstep(-.03,-.08,h.y)*(1.-smoothstep(-.16,-.2,h.y)),smoothstep(.03,.05,h.y)*(1.-smoothstep(.07,.09,h.y)))*(.5+.5*vn(p*260.));}
 // the traces close up (FEAT-197: his map, skin and clothes folded; the glasses' own layer): wet and mud by the texel
 vec4 ta=vec4(0.),tc=vec4(0.);bool hard=id==7||id==5;float tsn=0.;
 if(uTrOn.x>.5){vec2 tuv=trUV(p,rg);if(hard){ta=trA(tuv,3.);tc=trB(tuv,3.);tc.rgb=pow(tc.rgb*tc.rgb,vec3(2.2));}else trBody(tuv,ta,tc);
  float tn=.6+.8*vn(p*90.);ta.w=clamp(ta.w*tn,0.,1.);ta.y=clamp(sqrt(ta.y)*tn,0.,1.);
  // (the snow lying where it fell on him: the map's extras, FEAT-197)
  if(!hard){W.x=max(W.x,smoothstep(.05,.6,ta.x*tn));W.y=max(W.y,ta.y);tsn=clamp(trX(tuv).x*1.3,0.,1.);}}
 if(W.x+W.y+W.z+W.w+rime+ta.x+ta.z+ta.w+WS.w+tsn<=0.)return;
 bool skin=id==1||id==16||id==20;
 // (WP-OPCOMPILE4: its noises below in two batches, operator/shader.js vn4 and fbm4: the cracks', the flakes', the snow's edge's,
 // the stain's; the mud's two octaves and the sweat's. One copy of the noise each, not seven: each value as it was)
 bool wM=W.y>0.&&uMud.x+uMud.y+uMud.z<=0.;
 vec4 wN=vn4(p*70.,p*24.,p*40.,p*22.,bvec4(wM,wM,W.z+tsn>0.,!hard&&WS.w*.7>ta.w)),wF=fbm4(p*18.,p*55.,p*9.,p,bvec4(wM,wM,W.w>0.&&!skin,false));
 // (glass and metal: the liquid in beads, running; a film where they dried; nothing soaked in)
${NF0} if(hard&&ta.x+ta.w>0.){vec2 q=headL(p).xy*420.;vec2 ci=floor(q);float hb=fract(sin(dot(ci,vec2(127.1,311.7)))*43758.5453);
  vec2 bo=(vec2(fract(hb*13.7),fract(hb*7.3))-.5)*.3;float rb=.16+.28*fract(hb*31.1);vec2 fq=fract(q)-.5-bo;
  float bead=step(hb,ta.x*1.1)*(1.-smoothstep(rb*.7,rb,length(fq)));vec3 lc=ta.w>.01?tc.rgb:vec3(.8);
  sc=mix(sc,sc*(.5+lc*1.6)+lc*.02,ta.w*.75);sr=mix(sr,.45,ta.w*.6);
  sc=mix(sc,lc*.3+sc*.25,bead*.75);sr=mix(sr,.03,bead);sEm+=vec3(.7)*bead*(1.-smoothstep(0.,rb*.35,length(fq+vec2(.3,-.3)*rb)));
  W.x=0.;}${NF1}
 // wet: darker and glossier
 sc*=mix(1.,skin?${gf(WET_BASE.dark)}:.6,W.x);sr=mix(sr,skin?${gf(WET_BASE.rough)}:.3,W.x);
 // mud: caked earth, broken by its noise, its colour the ground's (uWxE[0]); drying paler and cracking
 // (where the coarse mud (uMud) is on, it draws it: not twice)
 if(wM){float mn=wF.x*.6+wF.y*.4;float mf=smoothstep(.35,.75,W.y*(.55+.9*mn));
  vec3 mc=uWxE[0].x+uWxE[0].y+uWxE[0].z>0.?lin(uWxE[0].rgb):lin(vec3(.42,.34,.24));float dr=max(uWxE[0].w,ta.y>.01?1.-smoothstep(.1,.5,ta.x):0.);
  mc=mix(mc*.72,mix(mc,vec3(dot(mc,vec3(.33))),.25)*1.45,dr);
  // (caked dry: hairline cracks, and flakes gone where it has broken off)
  float ck=dr*(1.-smoothstep(0.,.06,abs(wN.x-.5)));mf*=1.-.55*ck-dr*.35*step(.72,wN.y);
  sc=mix(sc,mc*(.85+.3*mn),mf);sr=mix(sr,mix(.38,.92,dr),mf);}
 if(rime>0.){sc=mix(sc,vec3(.82,.86,.9),rime);sr=mix(sr,.6,rime);}
 // snow: on what faces up
 // (close up the map's snow where it lies, its edge broken by the flakes)
 if(W.z+tsn>0.){float n4=wN.z;float s=max(W.z*smoothstep(.15,.7,up)*(.55+.45*n4),tsn*smoothstep(-.15,.35,up)*(.8+.2*n4));sc=mix(sc,vec3(.86,.88,.9),s);sr=mix(sr,.75,s);}
 // sweat: a sheen on the skin, dark patches in cloth
 if(W.w>0.){if(skin){sr=mix(sr,${gf(WET_BASE.sweatRough)},W.w);}else{float pt=smoothstep(.4,.7,wF.z)*W.w;sc*=1.-.35*pt;}}
 // (FEAT-379 stage 2) the sweat in beads, the rain's beads, the water running down in rivulets (render/bodySkin.js)
${NF0} if(skin&&W.x+W.w>0.)wetSkin(p,W.x,W.w);${NF1}
 // stains (blood, wine, oil, paint…): dyed into it, glossy while fresh, darker dry; far off the region's tint (uWxS)
 if(!hard){float st=ta.w;vec4 scl=tc;if(WS.w*.7>st){st=WS.w*.7*smoothstep(.3,.6,wN.w);scl=vec4(lin(WS.rgb),1.);}
  if(st>.005){sc=trStain(sc,scl,st*(skin?.85:1.));sr=mix(sr,mix(.18,sr,scl.w),st);}}
 // sand: grains where it stuck
 if(ta.z>.01){float g=trGrain(p,ta.z);sc=mix(sc,lin(vec3(.74,.64,.46))*(.75+.5*fract(sin(dot(floor(p*900.),vec3(3.1,7.7,1.3)))*91.7)),g);sr=mix(sr,.95,g);}
}
`;
/** In GARMENT_FRAG, before the skin is drawn: the sculpt view (his clothes as skin); after: its detail. */
export const SKIN_VIEW = ' if(uSkL.w>.5&&(id==0||id==17||id==18||id==9||id==12||id==4||id==15))gSkin=true;';
export const SKIN_AFTER = ' if(gSkin&&(uSkL.x+uSkL.y+uSkL.z+uSkM.x+uSkR.x+uSkR.y+uSkR.z+uSkR.w)>0.)skinDetail(p);' +
  // (WP-OPCOMPILE: the rest none on the far head, all of it face: render/shaderPatch.js notFar)
  '\n#ifndef OP_FAR\n' +
  HAND_AFTER +
  // (FEAT-379 stage 2: the body hair, render/bodySkin.js; not on the face: the beard's own)
  ' if(gSkin&&!gFace&&uBH.x+uBH.y+uBH.z+uBH.w+uBH2.x>0.)bodyHair(p);' + ' if(gSkin&&(uSkM.w>0.||uFM.w>0.))skinLife(p,gFace);' +
  // (the bare body's briefs, sculpt.js anat: its uv's v how much of them, smooth at their edges)
  ' if(id==1&&vG.x<2.5&&vUV.y>.001){float bf=smoothstep(.35,.65,vUV.y);sc=mix(sc,lin(vec3(.16,.17,.19))*(.9+.15*vA(p,600.)),bf);sr=mix(sr,.85,bf);sh=mix(sh,.00025*vA(p,1500.),bf);sSheen=mix(sSheen,vec3(.08),bf);sEm*=1.-bf;}' +
  // (the Body section's muscle view, PLAN3 FH (uSkL.w 2; operator/sculptLayers.js skinView): his skin drawn as the
  // muscle under it: red, its fibres running down the limbs and across the trunk, paler where it thins into tendon)
  ' if(gSkin&&uSkL.w>1.5&&id!=16&&id!=23){float mf=fbm(vec3(p.x*(vG.x>.5&&vG.x<2.5?160.:30.),p.y*(vG.x>.5&&vG.x<2.5?9.:120.),p.z*110.));float mt=vG.x>.5&&vG.x<2.5?smoothstep(.82,1.,vG.y)*(1.-smoothstep(1.,1.16,vG.y))+smoothstep(1.7,1.95,vG.y):0.;sc=mix(mix(lin(vec3(.42,.07,.06)),lin(vec3(.74,.2,.16)),mf),lin(vec3(.86,.8,.72)),mt*.7);sr=.42;sh*=.3;sSheen=vec3(.06,.02,.02);sEm=vec3(0.);}' +
  '\n#endif\n';
