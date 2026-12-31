/**
 * Clothes drawn on the body itself (the period outfits of operator/rig.js: a seaman's, a villager's,
 * a gentleman's, a pirate's, a captain's coat), and the face's features: the parts of the operator
 * shader (shader.js) that make the bare sculpt a dressed person of the 1780s.
 *
 * The clothes are not rigid shells on the bones: the skinned body (sculpt.js personBare and the legs)
 * is shaded as the garment where it is worn (garmentOf: which garment on which part of him, by where
 * a vertex is on the body: rig.js skinWeights aG, the trunk, an arm (shoulder 0, elbow 1, wrist 2), a
 * leg (seat < 0, knee 1, ankle 2)), so a coat, a waistcoat, breeches and stockings bend with him, with
 * no gap at the waist or a joint. Each cloth its own weave (linen, wool broadcloth, silk brocade,
 * knitted stockings, canvas, leather), seams, buttons, lace and facings, folds at the elbows, the
 * knees, the waist and down a coat's back (bump, from the cloth's height); a little thickness (the
 * vertices pushed out along their normals: a coat stands off the shirt). A long coat's skirts are a
 * skinned mesh of their own (rig.js coatSkirtGeometry: its aG region 5, its lining 6).
 *
 * The face (the head's region, 3): skin of a sane tone (no orange glow: a little light through it,
 * cheeks, nose and ears flushed, roughness varied, the T-zone shinier), brows of his hair's colour,
 * lids and lashes, the socket's shadow, lips, stubble; eyes with their own colour; and a little
 * shape of his own (jaw, nose, chin: uFace). Each person his own from a seed (faceOf).
 *
 *   garmentOf(id, o)    → { on, shirt, waist, coat, facing, legs, stock, trim, sash, stripe, shoe }:
 *                         the uniforms (rgb linear, a: the garment's kind or 0) for an outfit
 *   faceOf(seed, L)     → { face, face2, hair }: a face's uniforms from a seed and his looks
 *   GARMENT_*           the shader's pieces (vertex and fragment)
 */
import { SC } from './sculpt.js';
import { SKIN_LOOK_COMMON, SKIN_LOOK_BODY, SKIN_LOOK_FACE, SKIN_LOOK_FLUSH_AGE, SMS } from '../render/skinLook.js';
import { FACE_VERT, FACE_SHAPE_GLSL, BEARD_GLSL, FID, FC } from './faceRig.js';
import { FX_N } from '../sim/faceSculpt.js';
import { TC as TEETH_TC, TEETH_VERT_DECL, TEETH_FRAG, TEETH_FRAG_SURF } from './faceTeeth.js';
import { WRINKLE_GLSL, WRINKLE_FN, WRINKLES } from './faceWrinkles.js';
// (FEAT-360: the age the wrinkles read goes on past 85 years: face.json wrinkles.age over, max)
const FACE_AGE = WRINKLES.age;
import { teethShadeGlsl, HS_N, sculptedShapeGlsl } from '../sim/headShape.js';
import { TEAR_GLSL, TEAR_SLOTS, SWEAT_GLSL, SWEAT_SLOTS } from './faceTears.js';
import { MK_DECL, MK_FN, MK_BLUSH, MK_EYES, MK_LIPS, MK_LIP_TEX, MK_FRECKLES_FACE, MK_SPOTS, MK_LASH_CARD, MK_CARD_WIDEN, MK_PAINTED_WIDEN, MK_LASH_ICT } from './faceMakeup.js';
import FACE_RULES from '../files/rules/face.json' with { type: 'json' };
import SKIN_RULES from '../files/rules/skin.json' with { type: 'json' };
// (FEAT-351, WP-NECK2: the neck answering the head's turn, a few lines in this program: operator/neckShade.js)
// (WP-GPUNECKHAIR: the creases' smooth share at the vertex, vNk: NECK_VARYING, NECK_CREASE_VERT)
import { NECK_VERT_DECL, NECK_VERT_PRE, NECK_HEAD_GLSL, NECK_TRAP_GLSL, NECK_TRAP_MOVE, NECK_CREASE_VERT, NECK_CREASE_GLSL, NECK_VARYING } from './neckShade.js';
import { glslVec } from '../render/shaderPatch.js';
// (WP-OPCOMPILE: what the far program leaves out, render/shaderPatch.js notFar: OP_FAR defined there only)
const NF0 = '\n#ifndef OP_FAR\n', NF1 = '\n#endif\n', NFE = '\n#else\n';
import { EYE_SIGHT_GLSL } from './eyeShade.js';

/** The lips' colour on the ICT head (aG.x 3.25): its wider mouth (FEAT-288; face.json ictLips: the colour reached short of its corners): its x × widthK. */
const ICT_LIP_K = (+FACE_RULES.ictLips.widthK).toFixed(4).replace(/0+$/, '');
/** (FEAT-373, WP-LIPS3) The lips' mask on the ICT head from its own outline (vG.y: operator/ictHead.js ictLipLoops; face.json ictLips.outline soft). */
const ICT_LIP_SOFT = (+FACE_RULES.ictLips.outline.soft).toFixed(4).replace(/0+$/, '');
export const ICT_LIP_GLSL = `vG.x>3.1?1.-smoothstep(-${ICT_LIP_SOFT},${ICT_LIP_SOFT},vG.y):`;

const lin1 = (v) => Math.pow(Math.max(0, v), 2.2);
const linA = (c) => c.map(lin1);
const OFF = [0, 0, 0, 0];
/** The period outfits drawn on the body. */
export const DRAWN = new Set(['sailor', 'period', 'gentleman', 'pirate']);
const SKIN = { light: [0.88, 0.7, 0.6], medium: [0.8, 0.58, 0.45], tan: [0.66, 0.46, 0.33], dark: [0.38, 0.25, 0.18] };

/**
 * The garment uniforms for an outfit (operator/rig.js setOutfit's o): the shirt (o.cloth, sRGB as the
 * shader's uCloth had it), the rest of its colours linear (as its materials had them). a: on (and its
 * kind): waist 1 a closed waistcoat (brocade), 2 open (plain); coat 1 with skirts to the knee; legs 1
 * knee breeches, 2 loose trousers to the calf (a pirate's, ragged); shoe 1 shoes, 2 sea boots, 0 bare;
 * shirt.a 1: a white stock at the throat.
 */
export function garmentOf(id, o = {}) {
  const G = { on: OFF, shirt: OFF, waist: OFF, coat: OFF, facing: OFF, legs: OFF, stock: OFF, trim: OFF, sash: OFF, stripe: OFF, shoe: OFF };
  if (!DRAWN.has(id)) return G;
  const shirt = linA(o.cloth ?? [0.86, 0.84, 0.78]);
  const brass = o.trim ?? o.facings ?? [0.78, 0.6, 0.26];
  G.on = [1, 0, 0, 0];
  G.trim = [...brass, 0];
  G.shoe = [0.03, 0.025, 0.022, 1];
  if (id === 'sailor') {
    const coat = !!o.coat;
    G.shirt = [...(coat ? [0.9, 0.88, 0.84] : shirt), coat ? 1 : 0];
    G.legs = [...(o.breeches ?? [0.85, 0.82, 0.74]), 1];
    G.stock = o.barefoot ? OFF : [0.86, 0.84, 0.78, 1];
    G.shoe = o.barefoot ? OFF : G.shoe;
    if (o.stripe && !coat) G.stripe = [...linA(o.stripe), 1];
    if (coat) {
      G.coat = [...o.coat, 1];
      // (a captain's: its facings and cuffs, gold lace and buttons; under it a waistcoat as his breeches)
      if (o.facings) (G.facing = [0.82, 0.8, 0.76, 1]), (G.trim = [...o.facings, 1]);
      G.waist = [...(o.facings ? (o.breeches ?? [0.85, 0.82, 0.74]) : o.coat.map((v) => v * 0.8)), 3];
    }
  } else if (id === 'period') {
    G.shirt = [...shirt, 0];
    if (o.waistcoat) G.waist = [...o.waistcoat, 3];
    if (!o.dress) {
      G.legs = [...(o.breeches ?? [0.4, 0.33, 0.25]), 1];
      G.stock = [...(o.stockings ?? [0.86, 0.84, 0.78]), 1];
    } else G.stock = [0.8, 0.78, 0.72, 1];
  } else if (id === 'gentleman') {
    // (the coat is the cloth: o.cloth, sRGB as the shader's uCloth had it)
    G.shirt = [0.9, 0.88, 0.84, 1];
    G.coat = [...shirt, 1];
    G.waist = [...(o.waistcoat ?? [0.7, 0.6, 0.4]), 1];
    G.legs = [...(o.breeches ?? [0.2, 0.18, 0.15]), 1];
    G.stock = [0.88, 0.87, 0.83, 1];
  } else if (id === 'pirate') {
    G.shirt = [...shirt, 0];
    if (o.stripe) G.stripe = [...linA(o.stripe), 1];
    G.legs = [...(o.breeches ?? [0.36, 0.3, 0.22]), 2];
    G.sash = [...(o.sash ?? [0.66, 0.1, 0.08]), 1];
    if (o.waistcoat) G.waist = [...o.waistcoat, 2];
    G.shoe = o.boots ? [0.2, 0.13, 0.08, 2] : OFF;
  }
  // (WP-HUMANLABUX: barefoot in any outfit: no shoes and no stockings painted far off, as the seaman's barefoot has it)
  if (o.barefoot) (G.shoe = OFF), (G.stock = OFF);
  return G;
}

/** A small hash → 0..1. */
const h01 = (n) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
/**
 * A face's uniforms from a seed (his id, his name) and his looks: face = (seed, stubble, jaw, nose),
 * face2 = (brows, lips' darkness, flush, eyes' colour: 0 dark brown, .5 hazel, 1 blue), hair (rgb linear, a: given),
 * build = (girth -1 lean .. 1 stout, belly 0..1, age 0 young .. 1 old: grey, lined, a full beard 1: L.hair 'beard' or
 * L.beard true: painted under his groom's beard, operator/hairGroom.js), from L.build / L.age when given.
 */
/**
 * (FEAT-352) Blushing as skinSurf paints it, for the tests: the skin's colour t (linear rgb, its own: uSkin), the region's
 * weight w (0..1: the cheeks' middle 1) and the blush e (uFE.x 0..1). → the colour × this (linear rgb).
 */
export function blushMul(t, w = 1, e = 1, B = FACE_RULES.blush) {
  const lum = 0.2126 * t[0] + 0.7152 * t[1] + 0.0722 * t[2];
  const k = B.dark ? B.dark.k + (1 - B.dark.k) * ss(B.dark.lum[0], B.dark.lum[1], lum) : 1;
  const a = Math.max(0, Math.min(1, B.amount * k * e * Math.min(w, 1)));
  return B.tint.map((c) => 1 + (c - 1) * a);
}
/** (FEAT-352) A looks' skin (light, medium, tan, dark) as the shader's linear colour (uSkin). */
export const skinLin = (name) => (SKIN[name] ?? SKIN.medium).map(lin1);
export function faceOf(seed = 1, L = {}) {
  const s = Number.isFinite(seed) ? seed : [...String(seed)].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) % 9973;
  const r = (k) => h01(s * 13.37 + k * 7.11);
  const dark = L.skin === 'dark' || L.skin === 'tan';
  const hex = /^#?([0-9a-f]{6})$/i.exec(String(L.hairColour ?? ''));
  const hair = hex ? [0, 8, 16].map((b) => lin1(((parseInt(hex[1], 16) >> (16 - b)) & 255) / 255)).concat(1) : [0, 0, 0, 0];
  return {
    face: [r(1), L.beard === false || L.beard === 'clean' || L.beard === 'full' || L.beard === 'short' || L.beard === 'moustache' || L.hair === 'beard' ? 0 : 0.15 + 0.75 * r(2), (r(3) - 0.5) * 2, (r(4) - 0.5) * 2],
    face2: [r(5), dark ? 0.6 + 0.4 * r(6) : r(6) * 0.6, r(7), dark ? r(8) * 0.25 : r(8)],
    hair,
    build: [L.build?.girth ?? (r(9) - 0.5) * 2, L.build?.belly ?? Math.max(0, r(10) * 1.6 - 0.7), L.age ?? r(11) * 0.85, L.hair === 'beard' || L.beard === true || L.beard === 'full' ? 1 : L.beard === 'short' ? 0.7 : 0],
  };
}

const HF = SC.P.H;
const BL = FACE_RULES.blush;
const SF = SKIN_RULES.spotFade;
const BP = FACE_RULES.browPaint;
const f = (v) => {
  const s = (+v).toFixed(6).replace(/0+$/, '');
  return s.endsWith('.') ? s + '0' : s;
};
const v3f = (a) => `vec3(${a.map(f).join(',')})`;
const v3 = (a) => glslVec(a, 6);
const HEAD = `const vec3 HO=${v3(HF.o)};const vec3 HX=${v3(HF.x)};const vec3 HY=${v3(HF.y)};const vec3 HZ=${v3(HF.z)};`;
// (uFX: the face's sculpt, sim/faceSculpt.js faceUniforms: its eyes, mouth, teeth, brows and shape; one array, no
// program of its own: every figure the same program, its values its own)
const UNI = `uniform vec4 uGOn,uGShirt,uGWaist,uGCoat,uGFace,uGLegs,uGStock,uGTrim,uGSash,uGStripe,uGShoe,uFace,uFace2,uHair,uBuild,uFA,uFB,uFG,uFL,uFM,uFT,uFR,uFE;uniform vec4 uFX[${FX_N}];uniform vec4 uHS[${HS_N}];uniform vec4 uTD[${TEAR_SLOTS}];uniform vec4 uSD[${SWEAT_SLOTS}];uniform vec4 uTE[${TEETH_TC.NTE}];`;
// (PLAN3 ET, operator/faceAnim.js FaceAnim L, M: uFL the nostrils' flare, the ears' twitch, tears, red eyes; uFM a blind
// eye (his left, his right: 1 clouded, 2 scarred), the flush (< 0: pale), freckles; FEAT-233 T3: uFT the tongue (up, out) and the
// lips' funnel and press, uFR the lips rolled in (upper, lower) and the tongue's side and flicker (FEAT-233 T9): faceRig.js;
// FEAT-347: uFE (FaceAnim E) the blush, the static age-wrinkle amount; uTD his tears close up: operator/faceTears.js)
/** The face's sculpt's uniform (an array of FX_N vec4s: sim/faceSculpt.js faceUniforms). */
export const FACE_FX_UNIFORM = 'uFX';
/** (FEAT-349 WP-PERSONBODY) the head's region moves on the sculpted head (HS_N vec4s: sim/headShape.js headShapeUniforms; each figure's material its own as uFX). */
export const HEAD_SHAPE_UNIFORM = 'uHS';
/**
 * The teeth's uniforms close up (FEAT-233 T2, operator/faceTeeth.js teethUniforms: a figure's set and its fade; uTE in both
 * shaders, uTP the vertex's): their names and sizes (vec4s), each figure's material its own as uFX.
 */
export const TEETH_UNIFORMS = { uTE: TEETH_TC.NTE, uTP: TEETH_TC.NTP };

/**
 * The mouth's inside (id 21; faceRig.js addMouth): its colour (sRGB) times back .. front by its depth at rest (z), its floor
 * (aUV.y < 0) × floor, a little of the light through the lips as emission (em × the colour, at the front). With its
 * occlusion (faceRig.js MOUTH_AO: the sky's light it gets) a dark red-brown at the front, near black at the back.
 */
export const MOUTH_IN = { rgb: [0.5, 0.17, 0.17], back: 0.15, front: 0.7, floor: 1.3, em: 0.06, z: [0.06, 0.088] };
const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/**
 * The mouth's inside as the fragment shades it (GARMENT_FRAG's id 21), for the tests: hz its depth at rest (head-local z),
 * uvy its aUV.y, ao its aAO, E the light from the sky on it (1: as much as on the face's front). → { albedo, emissive,
 * radiance } (linear rgb; radiance: the indirect light's diffuse after the occlusion (shader.js aoD) plus the emission).
 */
export function mouthInside(hz, uvy, ao, E = 1) {
  const M = MOUTH_IN, tg = 1 - ss(-0.6, -0.15, uvy), fd = ss(M.z[0], M.z[1], hz), aoD = ao * ao * (3 - 2 * ao);
  const mc = M.rgb.map(lin1);
  const albedo = mc.map((c) => c * (M.back + (M.front - M.back) * fd) * (1 + (M.floor - 1) * tg));
  const emissive = mc.map((c) => c * M.em * fd);
  const radiance = albedo.map((c, i) => c * (1 - 0.45 + 0.45 * aoD) * E * aoD + emissive[i] * aoD);
  return { albedo, emissive, radiance };
}

/** The uniforms' names (shader.js: each figure's material its own). */
export const GARMENT_UNIFORMS = ['uGOn', 'uGShirt', 'uGWaist', 'uGCoat', 'uGFace', 'uGLegs', 'uGStock', 'uGTrim', 'uGSash', 'uGStripe', 'uGShoe', 'uFace', 'uFace2', 'uHair', 'uBuild', 'uFA', 'uFB', 'uFG', 'uFL', 'uFM', 'uFT', 'uFR', 'uFE'];
/** (FEAT-347) his tears close up: TEAR_SLOTS vec4s (operator/faceTears.js TearSim pack; each figure's material its own as uFX). */
export const TEAR_UNIFORM = 'uTD';
export const SWEAT_UNIFORM = 'uSD';

export const GARMENT_VERT_DECL = `attribute vec2 aG;varying vec2 vG;${NECK_VARYING}${UNI}${HEAD}float sq(float x){return x*x;}${TEETH_VERT_DECL}${NECK_VERT_DECL}`;
/**
 * After beginnormal_vertex: the face moved by its rig (faceRig.js FACE_VERT: the jaw, the lids, the
 * eyes' gaze, the brows and lips, by the pose uFA, uFB, uFG), then its own shape (uFace: jaw, nose,
 * chin, cheeks, from where the vertex is at rest); the normal turned with it.
 */
export const GARMENT_VERT_NORMAL = NECK_VERT_PRE + FACE_VERT.replace('FACE_SHAPE', `{vec3 r=fH;vec3 d2=vec3(0.);
 d2.x+=r.x*uFace.z*.08*(1.-smoothstep(-.075,-.02,r.y));
 d2.z+=uFace.w*.006*exp(-(r.x*r.x/.0003+(r.y+.012)*(r.y+.012)/.0011))*smoothstep(.07,.095,r.z);
 d2.z+=(uFace.x-.5)*.01*exp(-(r.x*r.x+(r.y+.092)*(r.y+.092))/.0007)*step(.03,r.z);
 d2.x+=sign(r.x)*(uFace2.z-.5)*.005*exp(-((abs(r.x)-.05)*(abs(r.x)-.05)+(r.y+.005)*(r.y+.005))/.0005)*step(.02,r.z);
 // (a painted face's eyes (the far and low sculpts) a little forward in their sockets: the sculpt sets them deep)
${NF0} if(fid==16)d2+=normalize(r-vec3(sign(r.x)*.031,.017,.06))*.0022+vec3(0.,0.,.0012);${NF1}
 // (the face as sculpted: sim/faceSculpt.js, faceRig.js faceShape)
 ${FACE_SHAPE_GLSL}
 // (FEAT-349 WP-PERSONBODY: the head's region moves, sim/headShape.js: built into the ICT head at rest, here the sculpted head's)
${NF0} ${sculptedShapeGlsl('uHS', [FID.eye, 16])}${NF1}
 // (its life, PLAN3 ET: the nostrils' wings flared and lifted (effort, anger, disgust's wrinkle), the ears' twitch up and back)
 if(uFL.x+uFL.y!=0.&&fid!=${FID.eye}&&fid!=${FID.lid}){float gN=exp(-(r.x*r.x/.0003+sq(r.y+.022)/.00006))*smoothstep(.07,.085,r.z);d2.x+=r.x*.25*uFL.x*gN;d2.y+=.0006*uFL.x*gN;
  float gE=exp(-(sq(abs(r.x)-.085)/.0002+sq(r.y-.004)/.0012+sq(r.z+.014)/.0005));d2.y+=.0012*uFL.y*gE;d2.z-=.001*uFL.y*gE;}
${NF0} ${NECK_HEAD_GLSL}${NF1} h+=d2;}`) + NF0 + NECK_TRAP_GLSL + NF1;
/** After begin_vertex: the garment's thickness, and the face where its rig put it. */
export const GARMENT_VERT = `vG=aG;${NF0}
if(uGOn.x>.5&&aG.x<2.5){int gid=int(aId+.5);if(gid==0||gid==17||gid==18||gid==1||gid==12){float gd=0.;
 if(aG.x<.5)gd=uGCoat.a>0.?.007:(uGWaist.a>0.?.0035:.002);
 else if(aG.x<1.5)gd=(uGCoat.a>0.?.0065:.002)*(1.-smoothstep(1.84,1.9,aG.y));
 else{float e=uGLegs.a>1.5?1.42:1.08;gd=(uGLegs.a>1.5?.011:.0045)*(1.-smoothstep(e,e+.05,aG.y))+(uGStock.a>0.?.0012:0.);}
 // (his build: lean or stout, a belly over the waistband)
 if(aG.x<.5)gd+=uBuild.x*.009+uBuild.y*.045*exp(-sq(position.y-1.07)/.011-position.x*position.x/.03)*smoothstep(0.,.09,position.z);
 else if(aG.x<1.5)gd+=uBuild.x*.004;
 else gd+=uBuild.x*.006*(1.-smoothstep(.6,1.1,aG.y));
 if(aG.x>1.5&&aG.y>-.05&&aG.y<1.9){float sx=position.x<0.?-1.:1.;
  vec3 A=vec3(sx*.1,.95,0.),K=vec3(sx*.115,.52,.045),N=vec3(sx*.125,.12,.005);
  vec3 a=aG.y<1.?A:K,b=aG.y<1.?K:N;vec3 ab=b-a;float u=clamp(dot(position-a,ab)/dot(ab,ab),0.,1.);vec3 c=a+ab*u;
  vec3 r=transformed-c;float dr=length(r.xz);float tt=aG.y<1.?u:1.+u;
  float lim=(tt<1.?mix(.088,.062,tt):mix(.06,.042,tt-1.))*1.12;
  if(dr>lim)transformed.xz=c.xz+r.xz/dr*(lim+(dr-lim)*.2);}
 transformed+=normal*gd;}}${NF1}
if(fHead)transformed=fP;${NF0}${NECK_TRAP_MOVE}${NF1}${NECK_CREASE_VERT}`;

// (FEAT-350: uMK his make-up and marks, operator/faceMakeup.js: the fragment's only)
export const GARMENT_FRAG_DECL = `varying vec2 vG;${NECK_VARYING}${UNI}${HEAD}${MK_DECL}`;
/**
 * The fragment's functions (after the operator's helpers: lin, vn, fbm, and its surface's
 * globals sc, sr, sm, sh, sSheen, sEm): the skin, the face, a cloth, a garment.
 */
/** The iris's colour (GLSL irisC(); uFX, uFace2, lin): the face's sculpt's, else his seed's. MakeHuman's eyes too (operator/mhEyesTeeth.js, WP-HEADID). */
export const IRIS_GLSL = `// the iris's colour: the face's sculpt's (uFX[0]), else his seed's (uFace2.w: dark brown, hazel, blue)
vec3 irisC(){return uFX[0].w>.5?uFX[0].rgb:mix(mix(lin(vec3(.2,.12,.06)),lin(vec3(.36,.36,.2)),smoothstep(0.,.5,uFace2.w)),lin(vec3(.32,.46,.62)),smoothstep(.5,1.,uFace2.w));}`;
export const GARMENT_FRAG_FN = `
${BEARD_GLSL}
${TEETH_FRAG}
vec3 headL(vec3 p){vec3 q=p-HO;return vec3(dot(q,HX),dot(q,HY),dot(q,HZ));}
float e2(vec2 d){return exp(-dot(d,d));}
float sq(float x){return x*x;}
// (gReal: a head with eyes of its own, faceRig.js: none painted on it)
bool gReal=false;
${IRIS_GLSL}
// the brows as sculpted (sim/faceSculpt.js; hairGroom.js browMask the same): their line's height at |x|, half their
// thickness, where they start by the nose
float browY(float ax){return .041+.004*uFX[8].x+.005*(1.-sq((ax-.033)/.024))-.004*smoothstep(.042,.058,ax)
 +.004*uFX[7].y*(1.-sq((ax-.035)/.02))+.0045*uFX[7].z*(max(0.,1.-abs(ax-.044)/.026)-.4);}
// (WP-AGESKIN2: smoothstep's short name in the wrinkles and the skin's look, render/skinLook.js SMS: the program at its size budget)
#define ${SMS} smoothstep
// (WP-AGESKIN3: a wrinkle's cross-section, the fold and its ridges, each line its own: operator/faceWrinkles.js)
${NF0}${WRINKLE_FN}
${MK_FN}${NF1}void skinSurf(vec3 p,bool face){
 vec3 t=lin(uSkin.a>0.?uSkin.rgb:vec3(.80,.58,.45));
 sc=t*(.94+.1*vn(p*45.));
 sc=mix(sc,t*vec3(1.06,.88,.84),.3*smoothstep(.45,.75,fbm(p*120.)));
 sc*=.95+.06*vA(p,700.);
 sr=.5+.12*vn(p*90.);sm=0.;
 // (pores: a fine, shallow grain, only where it resolves (vA); the old 2.6 and 5.2 mm^-1 octaves were a stipple)
 // (the ladder's skin rung, PLAN3 ET: uSkM.z 0 unset (all of it), 1 none, 2 baked colours, 3 the fine detail too: the pores at 3 only)
 float cr=uSkM.z<.5||uSkM.z>2.5?1.:0.;
${NF0} sh=(.000016*vA(p,1600.)+.000008*vA(p,3200.))*cr;${NFE} sh=0.;${NF1}
 sSheen=vec3(0.);
 sEm=t*vec3(.05,.016,.011);
 // (AAA-2) the light under the skin (shader.js: the terminator wrapped, red the furthest; the red lit through the pores'
 // relief): every rung, a few instructions a light
 sSSS=1.;
 // (AAA-2) the close rung's micro detail where it resolves: pores, small pits (rougher and a little darker in them), and the
 // skin's fine criss-cross of lines; too fine to see, the highlight a little broader for them (its roughness)
 // (FEAT-284: each faded by its pits' and lines' own size, skin.json spotFade: by their cells', a speckle at 0.6-1.4 m)
${NF0} if(cr>0.){float pa=aF(${f(1100 * SF.pores)}),la=aF(${f(560 * SF.lines)});
  float po=pa>0.?smoothstep(.62,.84,vn(p*1100.+3.))*pa:0.;
  float ln=0.;if(la>0.){float wv=.35*vn(p*70.);
   ln=(1.-smoothstep(.0,.16,abs(fract(dot(p,vec3(.62,.74,.26))*560.+wv)-.5)))+(1.-smoothstep(.0,.16,abs(fract(dot(p,vec3(-.66,.71,-.24))*560.+wv)-.5)));ln*=la*.5;}
  sh-=.00008*po+.000028*ln;sr+=.16*po+.04*ln+.06*(1.-pa);sc*=1.-.08*po-.04*ln;}${NF1}
 // (FEAT-455, WP-AGESKIN: the oil's base, the sheen broken at the 4 mm scale, the skin's own uneven colour: render/skinLook.js)
 ${SKIN_LOOK_COMMON}
 // (FEAT-347) blushing's neck and throat: below the jaw, front and sides (face.json blush.neck), body or head skin alike
 // (FEAT-352: the darker the skin, the less of it: face.json blush.dark, blushDarkK)
 float bdk=uFE.x>0.?mix(${f(BL.dark.k)},1.,smoothstep(${f(BL.dark.lum[0])},${f(BL.dark.lum[1])},dot(t,vec3(.2126,.7152,.0722)))):0.;
 if(uFE.x>0.){vec3 hn=headL(p);float nk=smoothstep(${f(BL.neck.y0)},${f(BL.neck.y0 + 0.04)},hn.y)*(1.-smoothstep(${f(BL.neck.y1 - 0.02)},${f(BL.neck.y1)},hn.y))*smoothstep(-.03,.02,hn.z)*(1.-smoothstep(.05,.075,abs(hn.x)));
  sc=mix(sc,sc*${v3f(BL.tint)},${f(BL.amount * BL.neck.w)}*bdk*uFE.x*nk);}${NECK_CREASE_GLSL}
 // (FEAT-455: the elbows and knees rougher and darker, more with age; his age's creases across them: render/skinLook.js)
 ${NF0}${SKIN_LOOK_BODY}${NF1}
 vec3 h=headL(p);float ax=abs(h.x);
 // (AAA-2) the face's larger pores: the nose and the cheeks
${NF0} if(cr>0.){float pz=e2(vec2(h.x,h.y+.012)/vec2(.016,.03))*step(.07,h.z)+e2(vec2(ax-.04,h.y+.02)/vec2(.022,.02))*step(.04,h.z);float pa=aF(${f(800 * SF.pores)});
  if(pz*pa>0.){float po=smoothstep(.64,.84,vn(h*800.+7.))*pa*min(pz,1.);sh-=.0001*po;sr+=.14*po;sc*=1.-.07*po;}}${NF1}
 // (FEAT-455, WP-AGESKIN: the face's regions, render/skinLook.js, src/files/rules/skinLook.json: the T-zone oily (the old T-zone
 // line's place), the cheeks, temples and ears dry, the skin under the eyes darker with his skin's age (kA); their red the flush's map)
 ${SKIN_LOOK_FACE}
 // (the flush of effort and heat over his own (uFM.z, faceAnim.js); pale with fear, grey in death (< 0))
 sc=mix(sc,t*vec3(1.04,.74,.7),.3*flush*clamp(.5+.5*uFace2.z+1.3*max(uFM.z,0.)${SKIN_LOOK_FLUSH_AGE},0.,2.2));
 // (FEAT-455: the per-pixel hash's speckle that was here gone: the skin's unevenness is render/skinLook.js's, WebGPU's too)
 if(uFM.z<0.)sc=mix(sc,vec3(dot(sc,vec3(.3,.5,.2)))*vec3(.98,1.,1.02),-.45*uFM.z);
 // (FEAT-347) blushing (uFE.x, faceAnim.js E[0]): the blood under the skin, the cheeks most, the ears, the nose; a multiply by the
 // haemoglobin's tint, so a dark skin shows less of it (face.json blush)
 if(uFE.x>0.){float bl=${f(BL.cheeks.w)}*e2(vec2(ax-${f(BL.cheeks.c[0])},h.y-(${f(BL.cheeks.c[1])}))/vec2(${f(BL.cheeks.r[0])},${f(BL.cheeks.r[1])}))*step(.03,h.z)
   +${f(BL.nose)}*e2(vec2(h.x,h.y+.012)/vec2(.011,.02))*step(.085,h.z)+${f(BL.ears)}*smoothstep(.066,.08,ax);
  sc=mix(sc,sc*${v3f(BL.tint)},${f(BL.amount)}*bdk*uFE.x*min(bl,1.));}${MK_BLUSH}
 float by=browY(ax);
 float bth=.0032*(.75+.7*uFace2.x)*(1.-.6*smoothstep(.03,.058,ax))*(1.+.5*uFX[7].w);
 // (WP-BROWFIX2: soft at the inner end, browPaint.inner: a hard step there drew a square block at each brow's head)
 float brow=smoothstep(${f(BP.inner[0])}+.004*uFX[8].y,${f(BP.inner[1])}+.004*uFX[8].y,ax)*(1.-smoothstep(.054,.06,ax))*(1.-smoothstep(bth*.55,bth,abs(h.y-by)))*step(.05,h.z);
 float strand=smoothstep(.3,.7,vQ(vec3(h.x*1400.,h.y*300.+ax*600.,2.),1400.));
 vec3 hc=mix(uHair.a>0.?uHair.rgb:lin(vec3(.23,.16,.11)),lin(vec3(.62,.6,.57)),smoothstep(.65,1.,uBuild.z))*.75;
 sc=mix(sc,uFX[8].z>.5?uFX[9].rgb:hc,brow*(.55+.45*strand));sr=mix(sr,.75,brow);
 vec3 E=vec3(sign(h.x)*.031,.017,.071);float de=length(h-E);
 // the eye open over its socket (the sculpt sets the eyeball too deep to read): an almond of white, the iris and
 // pupil, the upper lid's lashes dark along it, the lower lid's edge, the lid's crease above, the socket shaded
 float ex=(ax-.031)/.0128,ey=(h.y-.0165-.0012*(1.-ex*ex))/.0056;float al=max(0.,1.-ex*ex);float alm=ey*ey-al*sqrt(al);
 float open=(1.-smS(-.06,0.,alm))*step(.055,h.z);
 float lash=(1.-smoothstep(0.,.35*${MK_PAINTED_WIDEN},abs(alm)))*step(-.2,ey)*step(abs(ex),1.05);
 float lowl=(1.-smS(0.,.25,abs(alm)))*step(ey,0.)*.5;
 if(gReal){open=0.;lash=0.;lowl=0.;}
 sc*=mix(gReal?vec3(.9,.86,.88):vec3(.8),vec3(1.),smoothstep(.6,2.2,length(vec2(ex,ey*.5)))); // (the socket's shade: a rig's eye its own shadow, a little)
${NF0} if(open>0.){vec2 ir=vec2((ax-.0305)/.0058,(h.y-.0168)/.0058);float r=length(ir);
  // (painted far off: the sculpt's iris, its limbal ring, the pupil's size, the sclera's tint)
  vec3 ic=irisC()*(.7+.55*vn(vec3(atan(ir.y,ir.x)*5.,r*9.,3.)));float pp=.4*(1.+.45*uFX[1].x);
  vec3 scl=mix(mix(lin(vec3(.84,.8,.76)),lin(vec3(.8,.72,.5)),uFX[1].y),lin(vec3(.82,.5,.46)),.5*uFX[1].z);
  vec3 ec=mix(scl*(.85+.15*smS(1.,.3,abs(ex))),ic*(1.-(.45+.35*uFX[1].w)*smoothstep(.75,1.,r)),1.-smS(.92,1.,r));
  ec=mix(ec,vec3(.005),1.-smS(pp-.04,pp+.04,r));
  ec*=1.-.45*smS(-.2,.9,ey);
  // (a blind eye painted far off: clouded over its iris and pupil, a scarred one dull; red eyes' whites)
  float bs=h.x>0.?uFM.x:uFM.y;if(bs>.5)ec=mix(ec,lin(vec3(.66,.68,.7))*(bs>1.5?.8:1.),(1.-smS(.85,1.05,r))*(bs>1.5?.85:.7));
  ec=mix(ec,ec*vec3(1.2,.62,.58),uFL.w*.55*smS(.9,1.1,r));
  sc=mix(sc,ec,open);sr=mix(sr,.05,open);sEm*=1.-open;}
 sc=mix(sc,lin(vec3(.05,.035,.03)),.9*lash+.35*lowl);${NF1}${MK_EYES}
 // the lips (sculpt.js: their volume): the upper's red over its roll, the lower's fuller; fine upright creases on them
 // (as sculpted, sim/faceSculpt.js: wider, each lip fuller, the cupid's bow's peaks; their own colour)
 float lyy=h.y+.0528;lyy-=step(0.,lyy)*.0011*uFX[4].w*(exp(-sq((ax-.0055)/.0035))-.7*exp(-sq(h.x/.0025)));
 vec2 lq=vec2(h.x*(vG.x>3.1?${ICT_LIP_K}:1.)/(.0215*(1.+.16*uFX[4].x)),lyy/(lyy>0.?.0064*(1.+.3*uFX[4].y):.0082*(1.+.3*uFX[4].z)));float lip=${ICT_LIP_GLSL}step(.07,h.z)*(1.-smoothstep(.8,1.,length(lq)));
 sh+=.000022*lip*sin(h.x*2300.+3.*sin(h.x*310.))*aF(370.);
 sc=mix(sc,(uFX[5].w>.5?uFX[5].rgb:t*mix(vec3(.84,.52,.52),vec3(.7,.43,.43),uFace2.y))*mix(.86,1.,step(h.y,-.0528)),lip);
 float ml=lip*(1.-smoothstep(.0004,.0011,abs(h.y+.0528+.0018*(1.-cos(h.x*70.)))));
 sc*=1.-.65*ml;sr=mix(sr,.3,lip);${MK_LIPS}${NF0}${MK_LIP_TEX}${NF1}
 // (AAA-1) the lips' detail at a close-up: their colour deeper towards the line between them and paler at the border, the
 // upper's white roll (the skin's pale ridge along its border), the lower's middle wetter (its highlight)
 {float lr=length(lq);sc*=mix(1.,mix(.8,1.,smS(.0,.65,abs(lq.y))),lip);
  sc*=1.+.07*step(0.,lyy)*exp(-sq((lr-1.04)/.07))*step(.07,h.z)*(1.-lip);
  sr=mix(sr,.2,lip*step(lyy,0.)*(1.-smS(.15,.75,abs(lq.x)))*smS(.15,.5,-lq.y));}
 float bm=smS(-.016,-.03,h.y)*smS(-.128,-.108,h.y)*step(-.015,h.z)*(1.-lip)*(1.-smoothstep(.074,.084,ax));
 float dots=smS(.4,.56,vQ(h*2600.,2600.));
 sc=mix(sc,sc*vec3(.5,.5,.55),bm*uFace.y*(.4+.6*dots));sr=mix(sr,.68,bm*uFace.y);
 // a full beard (uBuild.w): painted where it grows, its edge soft, under its shell (rig.js beardGeometry)
 if(uBuild.w>0.){float bd=beardM(h);vec3 bc=hc*1.3*(.7+.5*vQ(vec3(h.x*900.,h.y*260.,h.z*900.),900.));sc=mix(sc,bc,bd*uBuild.w*(.55+.4*dots));sr=mix(sr,.8,bd);}
 sh+=.00001*vA(h,2400.)*(1.-lip);
 // the wrinkles (FEAT-287, FEAT-290; operator/faceWrinkles.js): the forehead's lines, the crow's feet, the folds from the nose
 // to the mouth's corners, the frown's lines: masks on the head at rest (they move with the skin, never over an eye or a lid),
 // faint at rest by his age (and the static age-wrinkle amount, uFE.y: faceWrinkles.js wrinkleAge), deep as the expression that makes each has it (uFB the brows, corners, upper lip; uFG.z the squint)
 float ag=min(clamp(smoothstep(.35,1.,uBuild.z)+uFX[8].w+uFE.y,0.,1.)+${(FACE_AGE.over ?? 0).toFixed(3)}*max(uBuild.z-1.,0.),${Math.max(1, FACE_AGE.max ?? 1).toFixed(3)});
 ${NF0}${WRINKLE_GLSL}${NF1}
 // (PLAN3 ET) red eyes: the lids' rims and round the eyes reddened; tears: the lower lid's rim wet and a wet track
 // from the inner corner down beside the nose over the cheek (darker, glossy); a scarred blind eye: a pale, raised
 // line down through the brow and the lids; freckles over the nose and the cheeks (the skin rung's: colour from 2)
 if(uFL.w>0.){float rim=exp(-sq((de-.0115)/.0035))*step(.05,h.z);sc=mix(sc,sc*vec3(1.12,.7,.7),uFL.w*.55*rim);}
 // (FEAT-347) close up his tears as they run (uTD: operator/faceTears.js), the painted track only where they are not simulated
 if(uFL.z>0.){float ty=clamp((.012-h.y)/.075,0.,1.);float tx=.02+.014*ty+.0015*sin(h.y*110.);
  float tr=uTD[0].x>.5?0.:(1.-smS(.001,.0028,abs(ax-tx)))*step(h.y,.012)*(1.-smS(-.07,-.085,h.y))*step(.055,h.z);
  float lw=exp(-sq((de-.0105)/.0018))*step(h.y,.017)*step(.06,h.z);float wt=uFL.z*max(tr*(1.-.6*smoothstep(.6,1.,ty)),lw);
  sc*=1.-.14*wt;sr=mix(sr,.05,wt);sh+=.00015*tr*uFL.z;}
${NF0} {${TEAR_GLSL}}
 {${SWEAT_GLSL}}${NF1}
 float bsc=h.x>0.?uFM.x:uFM.y;if(bsc>1.5){float lx=abs(ax-.031-.12*(h.y-.017));float sl=(1.-smoothstep(.0008,.0022,lx))*smS(-.012,-.002,h.y)*(1.-smS(.05,.06,h.y))*step(.05,h.z);
  sc=mix(sc,sc*vec3(1.15,.92,.9),sl*.8);sh+=.0004*sl;sr=mix(sr,.3,sl);}
 // (FEAT-350: the freckles' density, size and seed, operator/faceMakeup.js; then the pimples and warts)
${NF0} ${MK_FRECKLES_FACE}${MK_SPOTS}${NF1}
}
// an eyeball (faceRig.js, id 23; its vUV from its front, the iris's edge at .425): the iris as it grows (fibres out
// from the pupil, the collarette's ring, crypts, a warmer ring round the pupil, the limbal ring at its edge) in the
// sculpt's colour; the pupil its size; the sclera tinted (yellowed, bloodshot veins from its edge). Its fine detail
// only where it resolves (aF: near the camera), painted plain further off
void eyeSurf(){
 float er=length(vUV),an=atan(vUV.y,vUV.x);
 const float IR=.425;float pr=clamp(.145*(1.+.45*uFX[1].x),.07,.3);float t=clamp((er-pr)/(IR-pr),0.,1.);float dd=aF(2200.),d2=aF(5000.);vec3 ic=irisC();
${NF0} float fib=mix(.5,vn(vec3(an*15.,er*4.,1.)),dd)*.6+mix(.5,vn(vec3(an*44.,er*9.,4.)),d2)*.4;float crypt=dd*smoothstep(.62,.8,vn(vec3(an*9.,t*7.,8.)))*(1.-smoothstep(.55,.8,t))*smS(.25,.4,t);${NFE} const float fib=.5,crypt=0.;${NF1}
 vec3 c=ic*(.55+.75*fib);c=mix(c,ic*1.45+vec3(.03,.02,0.),exp(-sq((t-.33)/.07))*.45*dd+.15*exp(-sq((t-.33)/.12))); // the collarette
 c=mix(c,ic*vec3(1.25,1.,.55)+lin(vec3(.25,.16,.04))*.3,(1.-smoothstep(0.,.3,t))*.4);  // the pupil's warm ring
 c*=1.-.5*crypt;c*=1.-(.3+.45*max(uFX[1].w+.4,0.))*smoothstep(.72,1.,t); // the limbal ring
 vec3 scl=mix(mix(lin(vec3(.86,.83,.79)),lin(vec3(.82,.74,.5)),uFX[1].y),lin(vec3(.8,.62,.58)),smoothstep(.75,1.,er)*.4);float vein=smS(.45,.95,er)*(1.-smoothstep(.0,.06+.05*uFX[1].z,abs(vn(vec3(an*11.,er*5.,9.))-.5)))*mix(.5,1.,smoothstep(.4,.6,vn(vec3(an*5.,er*3.,5.))));scl=mix(scl,lin(vec3(.72,.2,.18)),vein*(.12+.88*uFX[1].z)*.85*mix(.4,1.,dd));
 sc=mix(scl,c,1.-smS(IR-.02,IR+.015,er));sc*=1.-.35*(1.-smS(.0,.035,abs(er-IR)));sc=mix(sc,vec3(.004),1.-smS(pr-.025,pr+.02,er));
 sr=.06;sm=0.;sSheen=vec3(0.);sEm=vec3(0.);sh=0.;
}
${NF0}void cloth(vec3 c,int k,vec3 p){
 sm=0.;sEm=vec3(0.);float aa=aF(1000.); // (gFw: |fwidth(p)|, taken in surf() before its branches: in one, D3D flattens the chain)
 // (WP-OPCOMPILE: each cloth's noises in three slots, one call each whatever the cloth (its own frequency, its own lattice
 // point: the same values), not one copy a branch: every call is inlined on D3D, and the six cloths' fourteen were ~4 000 chars of the program)
 float fA=k==0||k==3?900.:k==1?520.:k==2?1600.:k==4?600.:400.,nA=vA(p,fA),nB=k==1||k==5?vA(p,k==1?800.:620.):0.,
  nN=k==2||k==4?0.:vn(k==0?vec3(p.y*120.,p.x*3.,p.z*3.):p*(k==1?30.:k==3?55.:22.));
 if(k==0){float wv=abs(fract(p.x*650.+p.z*650.)-.5)+abs(fract(p.y*650.)-.5);c*=.93+.08*nA+.05*(nN-.5);sr=.8;sh+=(.00012*wv+.00008*vQ(vec3(p.x*40.,p.y*600.,p.z*40.),600.))*aa;sSheen=c*.45+.02;}
 else if(k==1){float tw=fract((p.x+p.z)*700.+p.y*700.);c*=.88+.14*nN+.04*nA;sr=.86;sh+=(.00007*tw+.00011*nB)*aa;sSheen=c*.75+.02;}
 else if(k==2){vec2 q=vec2((abs(p.x)+p.z*.3)*44.,p.y*34.);float m=sin(q.x*3.1416)*sin(q.y*3.1416)+.6*sin((q.x+q.y*.5)*6.283)*cos(q.y*3.1416);float pat=smS(.3,.65,m);
  c=mix(c*.86,c*1.28+uGTrim.rgb*.08,pat);sr=mix(.55,.3,pat);sh+=.00028*pat+.00005*nA;sSheen=c*.9+.03;}
 else if(k==3){c*=.82+.25*nN;sr=.32+.22*vn(p*80.);sh+=.00008*nA;sSheen=vec3(0.);}
 else if(k==4){float rib=abs(sin((p.x*.7+p.z)*1700.));c*=.9+.1*nA+.04*rib*aa;sr=.88;sh+=.00008*rib*aa;sSheen=c*.55+.02;}
 else{c*=.84+.2*nN+.05*nA;sr=.94;sh+=.00018*nB+.0001*abs(sin(p.y*900.+p.x*300.))*aF(300.);sSheen=c*.5+.02;}
 sc=c;
}
void metal(vec3 c){sc=c;sm=.85;sr=.32;sSheen=vec3(0.);sEm=vec3(0.);}
// (-> whether the part is bare skin: skinSurf then, called once from surf(), as cloth() is called once
// here: every call is inlined, and on D3D (ANGLE) cloth's ten calls and skinSurf's two, their noises
// each copied in, took ~40 s of the figures' ~55 s compile, the people stand-ins meanwhile)
bool garment(int id,vec3 p){
 float rg=vG.x,t=vG.y,ax=abs(p.x);bool coat=uGCoat.a>0.;
 int part=0;float fold=0.;float open=mix(.028,.15,smS(1.3,.96,p.y));bool front=p.z>.02;
 // (WP-OPCOMPILE: the folds' noises in three slots, one call each whatever the region (its own frequency: the same values), not one a branch)
 int gr=id==11?-1:rg<.5?0:rg<1.5?1:rg<2.5?2:rg>4.5?5:-1;
 float g1=gr<0?0.:vn(p*(gr==0?14.:gr==1?18.:gr==2?16.:6.)),g2=gr<0||gr==5?0.:vn(p*(gr==0?7.:gr==1?9.:10.)),g3=gr==0||gr==2?vn(p*(gr==0?9.:80.)):0.;
 if(id==11)part=uGShoe.a<.5?6:(uGShoe.a>1.5?10:5);
 else if(rg<.5){
  bool inOpen=front&&ax<open;
  if(coat&&!inOpen)part=2;
  else if(uGWaist.a>0.&&p.y<1.43&&!(front&&ax<max(0.,(p.y-1.24)*.62))&&!(uGWaist.a>1.5&&uGWaist.a<2.5&&front&&ax<.05))part=1;
  if(part==2&&uGFace.a>0.&&front&&ax<open+.05&&p.y>1.1)part=9;
  if(uGLegs.a>0.&&((p.y<.985&&part==0)||(p.y<.945-.03*smoothstep(.0,.06,ax)&&part==1)))part=3; // (below the waist: the breeches, the shirt tucked in)
  if(uGSash.a>0.&&p.y>.95&&p.y<1.08&&part!=2)part=7;
  if(uGShirt.a>0.&&front&&ax<.06&&p.y>1.385)part=8;
  fold=.0006*sin(p.y*85.+g1*5.)*smS(1.17,.98,p.y);
  if(part==2)fold+=.0009*sin(p.x*42.+g2*6.)*step(p.z,0.)*smS(1.36,1.,p.y)+.0005*sin(p.y*60.+ax*30.+g3*5.)*smoothstep(.12,.2,ax);
 }else if(rg<1.5){
  float e=coat?1.84:1.97;
  if(t<e){part=coat?2:0;if(coat&&t>1.62&&uGFace.a>0.)part=9;}
  else part=(coat&&t<1.93)?0:6;
  fold=.0012*sin(t*48.+g1*5.)*exp(-sq((t-1.)/.17))+.00045*sin(t*23.+g2*6.);
  if(coat&&t>1.6&&t<e)fold=.0004*sin(t*90.);
 }else if(rg<2.5){
  float e=uGLegs.a>1.5?1.42+.05*(g3-.5):1.08;
  if(uGLegs.a>0.&&t<e)part=3;else part=uGStock.a>0.?4:6;
  if(uGShoe.a>1.5&&t>1.47)part=10;
  if(uGSash.a>0.&&t<0.&&p.y>.95)part=7;
  fold=.0012*sin(t*46.+g1*5.)*exp(-sq((t-1.)/.12))+.0007*sin(p.y*70.+ax*90.+g2*4.)*smS(.35,0.,t);
  if(uGLegs.a>1.5&&part==3)fold+=.0014*sin(atan(p.x-sign(p.x)*.11,p.z)*5.+vn(p*6.)*4.+p.y*20.);
  if(part==4)fold=.0002*sin(t*70.)*smS(1.3,1.1,t);
 }else if(rg>4.5){
  part=rg>5.5?11:2;
  if(rg<5.5&&uGFace.a>0.&&vUV.x<.05)part=9;
  fold=.002*sin(vUV.x*80.+g1*3.)*smS(0.,.6,vUV.y);
 }
 if(part==6)return true;
 vec3 cc=vec3(0.);int ck=-1;
 // (a striped shirt: its stripes box-filtered over the pixel (gFw) and wandering a little with the cloth, going to their mix where finer than a
 // pixel: hard 0/1 bands aliased into a striped cylinder on the far meshes, the browser check round 5)
 if(part==0){cc=uGShirt.rgb;if(uGStripe.a>0.){float sy=p.y*15.+.07*(vn(p*7.)-.5);float w=max(gFw*15.,1e-4);float a0=sy-.5*w,a1=sy+.5*w;float k=((floor(a1)*.42+min(fract(a1),.42))-(floor(a0)*.42+min(fract(a0),.42)))/w;k=mix(k,.42,smS(.25,.6,w));cc=mix(cc,uGStripe.rgb,clamp(k,0.,1.));}ck=0;}
 else if(part==8){cc=vec3(.86,.85,.81);ck=0;}
 else if(part==1){cc=uGWaist.rgb;ck=uGWaist.a>1.5?1:2;}
 else if(part==2){cc=uGCoat.rgb;ck=1;}
 else if(part==9){cc=uGFace.rgb;ck=1;}
 else if(part==3){cc=uGLegs.rgb;ck=uGLegs.a>1.5?5:1;}
 else if(part==4){cc=uGStock.rgb;ck=4;}
 else if(part==5){cc=uGShoe.rgb;ck=3;}
 else if(part==10){cc=uGShoe.rgb;ck=3;}
 else if(part==7){cc=uGSash.rgb;ck=5;}
 else if(part==11){cc=mix(uGCoat.rgb,vec3(.7,.66,.58),.55);ck=0;}
 if(ck>=0)cloth(cc,ck,p);
 sh+=fold;
 // seams: the shoulder, the cuff's edge, the waistcoat's edge, the knee band
 if(rg>.5&&rg<1.5&&t>.02&&t<.045){sc*=.78;sh-=.0004;}
 if(rg>.5&&rg<1.5&&coat&&abs(t-1.62)<.008){sc*=.8;sh+=.0005;}
 if(part==3&&uGLegs.a<1.5&&t>.99&&t<1.08){sc*=.9;sh+=.0003*step(1.,t);}
 // gold lace along a coat's edges (the opening, the cuffs, the skirts' front)
 if(uGTrim.a>0.&&((rg<.5&&front&&(part==2||part==9)&&ax<open+.007)||(rg>.5&&rg<1.5&&coat&&t>1.62&&t<1.64)||(rg>4.5&&rg<5.5&&vUV.x<.007))){metal(uGTrim.rgb*.9);sr=.42;sh+=.0003*sin(p.y*900.);}
 // buttons: a coat's down its front edge, a waistcoat's down its middle, a cuff's
 if(rg<.5&&coat&&front&&p.y>1.&&p.y<1.42){vec2 q=vec2(ax-open-.022,mod(p.y-1.,.062)-.031);float d=length(q);if(d<.0085){metal(uGTrim.rgb);sh+=.0016*sqrt(max(0.,1.-d*d/.000072));}}
 if(part==1&&front&&p.y>.94&&p.y<1.36&&uGWaist.a<2.5){vec2 q=vec2(ax-(uGWaist.a>1.5?.06:0.),mod(p.y,.034)-.017);float d=length(q);if(d<.0048){metal(uGTrim.rgb);sh+=.001*sqrt(max(0.,1.-d*d/.000023));}}
 if(part==9&&rg>.5&&rg<1.5&&p.z>.0){float d=abs(fract(t*16.)-.5);if(d<.12&&t<1.8&&t>1.66){metal(uGTrim.rgb);}}
 // a shoe's buckle
 if(part==5&&p.z>.035&&p.y>.09&&p.y<.15){vec2 q=abs(vec2(ax-.125,p.y-.12));float b=max(q.x/1.4,q.y);if(b<.017&&b>.011)metal(vec3(.75,.74,.7));}
 return false;
}${NF1}
`;
/** In surf(), after its own ids and uCloth: the clothes over the body, the face, the eyes, the hair. */
export const GARMENT_FRAG = `
 bool gSkin=false,gFace=false;gReal=id==20||(id==1&&vUV.x>.5);
${NF0} if(uGOn.x>.5&&(vG.x>4.5||(vG.x<2.5&&(id==0||id==17||id==18||id==11||id==12||(id==1&&vG.x>.5)))))gSkin=garment(id,p);
 else ${NF1} if(id==1||id==16||id==20||(uGOn.x>.5&&vG.x>3.5&&vG.x<4.5)){gSkin=true;gFace=vG.x>2.5&&vG.x<3.5;} // (a period hand bare: no glove knuckles)
 if(gSkin)skinSurf(p,gFace);
 // a triangle reaching into the hair or the beard (sculpt.js uvHead: v 1 there): its colour taken in by v, so
 // their edge is smooth, not the mesh's staircase
 if(gFace&&id==1&&vUV.y>.001){vec3 h=headL(p);vec3 he=uHair.a>0.?uHair.rgb*.9:(h.y<-.012?lin(vec3(.48,.28,.14)):lin(vec3(.39,.235,.125)));
  he=mix(he,lin(vec3(.62,.6,.57)),smoothstep(.65,1.,uBuild.z)*.6);float hm=smoothstep(.35,.75,vUV.y);sc=mix(sc,he,hm);sr=mix(sr,.8,hm);}
 // the face's rig (faceRig.js): a lid (20: its lashes along its edge), an eyeball (23: shaded under the upper
 // lid), the mouth's inside (21: the tongue on its floor), the teeth (22)
 // (FEAT-233 T4+T5, the close eye: faceRig.js EYE_PART) the tear line (12..13: a wet strip, pink by the lid, clear by the
 // ball) and the caruncle (14..15: the inner corner's pink, moist); red eyes redden them
${NF0} if(id==20&&vUV.y>11.5){if(vUV.y>13.5){sc=lin(vec3(.78,.44,.42))*(.82+.25*vn(vec3(vUV*vec2(60.,9.),3.)));sr=.16;}
  else{float s=vUV.y-12.;sc=mix(mix(sc,lin(vec3(.8,.5,.47)),.7),lin(vec3(.86,.8,.78)),s);sr=.03;}
  sc=mix(sc,sc*vec3(1.2,.6,.58),uFL.w*.6);sm=0.;sh=0.;sSheen=vec3(0.);sEm=vec3(0.);}
 else if(id==20&&vUV.y>3.5){
  // a lash card (8..11, the close eye): its strands drawn on it, alpha-tested by a screen dither on their coverage (their
  // edge by the pixel's footprint: su's fwidth by the chain rule from vUV's, gUx and gUy, taken in surf() before its
  // branches; WP-FIGCOMPILE: a gradient operation in this branch made D3D flatten the chain), each its own length and
  // lean; the face's sculpt's density (uFX[13].z)
  if(vUV.y>7.5){bool lu=vUV.y<9.5;float t=vUV.y-(lu?8.:10.),u=vUV.x,ly=u>2.?1.:0.;u-=4.*ly;
   float K=(lu?46.:18.)*(1.+.6*uFX[13].z),su=(u+(.05*u+.02)*t*t)*K+ly*.5;float i=floor(su),hh=fract(sin(i*12.9898+ly*78.233)*43758.5453);
   float ln=.55+.45*hh,fs=fract(su)-.5+(hh-.5)*.3*t,w=.36*${MK_CARD_WIDEN}*(1.-.85*min(t/ln,1.));vec2 sg=vec2(1.+.05*t*t,2.*t*(.05*u+.02))*K;float aa=(abs(dot(sg,gUx))+abs(dot(sg,gUy)))*.75+1e-4;
   float cov=(1.-smS(w-aa,w+aa,abs(fs)))*(1.-smS(ln-.05,ln,t));
   if(cov<max(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))),.04))discard;}
  vec3 lc=(uHair.a>0.?uHair.rgb:lin(vec3(.23,.16,.11)))*.45;${MK_LASH_CARD}sc=lc*(.8+.4*fract(vUV.x*37.));sr=.55;sh=0.;sSheen=vec3(0.);sEm=vec3(0.);} // (a lash: faceRig.js)
 else if(id==20){float lv=vUV.y>1.5?vUV.y-2.:vUV.y;float up=vUV.y>1.5?0.:1.;float la=1.-smS(.02,.07+.05*up,lv);
  sc=mix(sc,lin(vec3(.06,.04,.035)),la*(.3+.4*up));sc*=mix(.9,1.,smS(0.,.6,lv));sr=mix(sr,.4,la);}
 else ${NF1} if(id==1&&vUV.x>1.001){float rd=smS(1.,1.35,vUV.x);sc*=mix(1.,.22,rd);sr=mix(sr,.35,rd);} // (a lip's rim into the mouth: faceRig.js, darker in)
 else if(id==23){eyeSurf();vec3 hl=headL(p);
  // (PLAN3 ET) red eyes: the white reddened, more towards its edge (by 0: as it was); tears: a wetter, brighter film; a blind
  // eye: clouded milky over the iris and pupil (1), or scarred, dull and grey all over (2); (FEAT-460, WP-SIGHT) below 1 the
  // lens's haze by his sight, and the arcus's ring (operator/eyeShade.js EYE_SIGHT_GLSL)
  float er=length(vUV);sc=mix(sc,sc*vec3(1.3,.5,.46),uFL.w*.7*smoothstep(.42,.9,er));${EYE_SIGHT_GLSL}sr=mix(sr,.02,uFL.z);
  // (AAA-1) the lids' shade on the ball, as a close-up shows it: a soft band under the upper lid's edge (its lashes and
  // its own shadow), less over the lower, the corners darker; the edges where this pose has them (faceRig.js lidPoint:
  // the lid, the squint, the sculpt's arcs) and the ball's point turned by the gaze as the vertex shader turns it (it
  // was a shade by height on the ball at rest, which turned with the eye and left the white bright round the iris)
  {float fsx=hl.x<0.?-1.:1.;vec3 q=hl-vec3(fsx*${FC.E[0]},${FC.E[1]},${FC.E[2]});
   float cp=cos(uFG.y),sp=sin(uFG.y),cy=cos(uFG.x),sy=sin(uFG.x);float y1=q.y*cp+q.z*sp,z1=-q.y*sp+q.z*cp;q=normalize(vec3(q.x*cy+z1*sy,y1,-q.x*sy+z1*cy));
   float u=clamp(atan(fsx*q.x,q.z)/${FC.TH},-1.,1.),k=1.-u*u,c=${FC.TILT}*u,ph=asin(clamp(q.y,-1.,1.)),ld=fsx>0.?uFA.y:uFA.z;
   float lo=c-${FC.AL}*(1.+.3*uFX[3].y)*k*(1.-.6*uFG.z),op=c+${FC.AU}*(1.+.35*uFX[3].x)*k;
   float ed=ld>=0.?mix(op,lo-.03*k,min(ld,1.)):op-ld*${FC.WIDE}*k;
   sc*=mix(.28,1.,smoothstep(0.,.22,ed-ph))*mix(.7,1.,smoothstep(0.,.12,ph-lo))*mix(.72,1.,smS(0.,.45,k));
   // (FEAT-233 T5, the close eye: uFG.w 2) the eye-occlusion shell, drawn on the ball itself (a shell over it would be
   // blended: a material and a draw of its own): a softer, wider shade under both lids and into the corners, the
   // ball's sharp reflections dulled there (as the lids hide the sky from it), a little colour taken out of it
   if(uFG.w>1.5){float oc=(1.-.42*(1.-smS(0.,.38,ed-ph)))*(1.-.22*(1.-smoothstep(0.,.22,ph-lo)))*(1.-.3*(1.-smS(.12,.6,k)));
    sc=mix(vec3(dot(sc,vec3(.3333))),sc,.75+.25*oc)*oc;sr=mix(.35,sr,oc*oc);}}}
 // (the mouth's inside: dark red-pink, not black (FEAT-233 T2's browser check: the teeth read against it), darker towards the
 // back (its depth at rest, fd), its floor pinker; a little of the light through the lips (sEm), most at the front)
 else if(id==21){float tg=1.-smoothstep(-.6,-.15,vUV.y);float fd=smoothstep(${MOUTH_IN.z[0]},${MOUTH_IN.z[1]},headL(p).z);vec3 mc=lin(vec3(${MOUTH_IN.rgb.join(',')}));
  sc=mc*mix(${MOUTH_IN.back},${MOUTH_IN.front},fd)*mix(1.,${MOUTH_IN.floor},tg);sr=.55;sm=0.;sSheen=vec3(0.);sEm=mc*${MOUTH_IN.em}*fd;sh=0.;
  // (the tongue, faceRig.js addTongue: aUV.y 3 + v its top, 5 + v its underside; wet, darker towards its root, its underside darker;
  // its set's colour and wetness, FEAT-233 T9: uTE[37] (0: a human's), people/body/tongueSet.js packTongue)
  if(vUV.y>2.5){float tv=vUV.y>4.5?vUV.y-5.:vUV.y-3.;bool ts=uTE[37].x>0.;sc=lin(ts?rgb24(uTE[37].x):vec3(.66,.3,.3))*(.88+.18*vn(p*900.))*mix(.3,1.,smoothstep(0.,.75,tv))*(vUV.y>4.5?.6:1.);sr=ts?.6-.35*uTE[37].y:.38;}}
 // (the teeth close up, FEAT-233 T2: a mesh a tooth and the gums, faceTeeth.js; cross-faded with the strip by uTE[33].w)
${NF0} else if(id==22&&vUV.x>1.5)${TEETH_FRAG_SURF}
 // (teeth as sculpted, sim/faceSculpt.js: their shade, the gaps between them, the missing ones the mouth's dark, a gold one gold;
 // ten a row across vUV.y, the upper row vUV.x 0, the lower 1; dithered out as the teeth close up fade in; FEAT-376: the ICT head's
 // molars past the ten (ow false): the end slot's shade, not its missing or gold, ictHead.js ictAttributes)
 else if(id==22){if(uTE[33].w>0.&&uTE[33].w>fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))))discard;float ta=vUV.y*4.5;float tf=fract(ta);float db=min(tf,1.-tf);int ki=int(floor(ta))+5;bool ow=ki>=0&&ki<=9;int k=clamp(ki,0,9)+(vUV.x>.5?10:0);
  vec3 tc=${teethShadeGlsl('uFX[6].y')}*(.92+.1*vA(p,3000.)); // (FEAT-349: bleached .. natural off-white .. stained, sim/headShape.js)
  bool gd=ow&&((int(uFX[12].w+.5)>>k)&1)==1;if(gd)tc=lin(vec3(.83,.63,.26)); // (a gold tooth: its teeth set's, people/body/teethSet.js)
  sc=tc*(1.-.45*(1.-smS(0.,.07,db)));float gp=.13*uFX[6].w;
  if(gp>0.)sc=mix(sc,vec3(.012,.003,.003),1.-smS(gp,gp+.05,db));
  if(ow&&((int(uFX[7].x+.5)>>k)&1)==1){sc=vec3(.012,.003,.003);gd=false;}
  sr=gd?.3:.22;sm=gd?.85:0.;sSheen=vec3(0.);sEm=vec3(0.);sh=0.;}${NF1}
 // (the eyeball (16) drawn as the face paints the eye over it: skinSurf)
 if(id==19&&uHair.a>0.)sc=mix(uHair.rgb,lin(vec3(.62,.6,.57)),smoothstep(.65,1.,uBuild.z)*(.5+.5*vA(p,900.)))*(.75+.4*vn(p*160.))*(.8+.3*sh/.0004);${MK_LASH_ICT}
 // (hair or beard by the skin: its triangle's skin side the skin's, sculpt.js uvHead)
 if((id==2||id==19)&&vG.x>2.5&&vG.x<3.5&&vUV.y<.999){float hm=smS(.25,.65,vUV.y);vec3 st=lin(uSkin.a>0.?uSkin.rgb:vec3(.8,.58,.45))*.95;sc=mix(st,sc,hm);sh*=hm;sr=mix(.5,sr,hm);sSheen*=hm;}
`;
