import * as THREE from 'three';
import {
  Fn, Loop, Break, float, vec2, vec3, vec4, uniformArray, property, attribute, varying, reference, If, positionView, positionViewDirection,
  mix, smoothstep, clamp, floor, fract, dot, normalize, abs, max, min, pow, sin, cos, sqrt, exp, exp2, atan, select, step, fwidth, length, cross, refract, dFdx, dFdy, mod, normalLocal,
  uniform, diffuseColor,
} from 'three/tsl';
import FACE_RULES from '../files/rules/face.json' with { type: 'json' };
import EYES from '../files/rules/eyes.json' with { type: 'json' };
import SKIN from '../files/rules/skin.json' with { type: 'json' };
import SIGHT from '../files/rules/eyeSight.json' with { type: 'json' };
import { SC } from '../operator/sculpt.js';
import { FX_N } from '../sim/faceSculpt.js';
import { HEAD_SHAPE } from '../sim/headShape.js';
import { MAKEUP, MK_N, MK_HEAD, MK_LIP, MK_SCAR, SPOT_MAX } from '../sim/faceMakeup.js';
import { FACE_SCARS, SCAR_MAX } from '../sim/faceScars.js';
import { LIPS } from '../sim/lipCracks.js';
import { TEARS, TEAR_SLOTS } from '../operator/faceTears.js';
import { WRINKLES, WRINKLE_EYE, WRINKLE_RED } from '../operator/faceWrinkles.js';
import { MOUTH_IN, ICT_LIP_GLSL } from '../operator/garment.js';
import { MOUTH_LIGHT, FID } from '../operator/faceRig.js';
import { linHex } from '../operator/eyeShade.js';
import { A6_UNIFORM } from '../operator/skinA6.js';
import { matVec4, surfaceNormalView, eyeKeyNode } from './tslLook.js';
import { h31, vn, facePores, regionPores, faceMap, skinLookFace } from './tslSkin.js';
import { SKIN_LOOK, SKIN_LOOK_FLUSH_AGE } from './skinLook.js';
import { neckCreaseNode, neckCreaseAmps } from './tslBody.js';

/**
 * The head on the WebGPU path (FEAT-332 A15, WP-HEADGPU; docs/engine/rendering/renderer-core.md "The WebGPU path"): what the
 * figure's GLSL lays on the ICT head (operator/garment.js skinSurf and its fragment, operator/skinA6.js, operator/eyeShade.js,
 * operator/faceMakeup.js, operator/faceTears.js, operator/faceWrinkles.js) in TSL, over the stand-in's colours tslMaterials.js
 * figureSurface draws, each reading the figure material's own uniforms (userData.U: the code that drives them is the same on
 * both paths) and the same rules (face.json, eyes.json, skin.json, makeup.json, headShape.json).
 *
 *   faceSurface(U, b)   → { color, rough, metal, h, em, oil, hr } on the ICT head's material (b: the base { color, rough, metal, vId,
 *                         vG, tone }: the stand-in's); h the relief's height (m: render/tslSkin.js bumpNormal puts it on the normal);
 *                         hr the wrinkles' share of it the red's normal sees (WP-AGESKIN3: tslMaterials.js n0, the GLSL's shM)
 *   neckBlush(U, b)     → the colour with blushing's neck and throat (the body's material: its skin round the neck)
 *   FACE_GLSL_NUMBERS   the GLSL's own literals this port repeats (shapes on the head written in the shader, not in a rules
 *                       file), each with the GLSL text it is in: test/webgpuHead.test.js holds them to the GLSL
 *
 * The skin's regions: blushing (face.json blush, its dark-skin scale), the seed's flush, the lips (their colour, the
 * lipstick), the forehead's, frown's and other wrinkles (with the ICT head's own shapes, uWrk), red rims, tears (the painted
 * track and the simulated trails and beads, uTD), make-up (blush, eyeshadow, the mascara's smudge, lipstick, freckles,
 * pimples and warts) and the inner corner (caruncle, plica, the wet margin). The eyeball (id 23): the iris as it grows, its
 * colour by seed or the sculpt, the pupil by the light, the white's veins by tiredness, crying's red, the refraction, the
 * limbal ring and the tear film's gloss. The teeth's strip (id 22): their shade, gaps, the missing and a gold one. The mouth's
 * inside (id 21) and (WP-MOUTHGPU2) its tongue, mascara on the lash cards (id 19); (FEAT-460, WP-SIGHT) a blind eye, the lens's
 * haze by his sight and the arcus (eyeSight.json). Left (gpuPath.json notPorted): the scene mirrored on the cornea (the
 * reflection probes are off on this path: three's environment reflects in it), the lids' shade on the ball, the painted
 * brows, beard and stubble, the lips' fine detail. The face's scars and moles (faceMakeup.js mkScars:
 * the uMK slots from MK_SCAR, sim/faceScars.js's rules) are drawn as on WebGL (WP-GPUMARKS).
 */

/* ------------------------------------------------------------- small helpers ------------------------------------------------------------- */

const sq = (x) => x.mul(x);
const e2 = (d) => exp(dot(d, d).negate());
const lin3 = (a) => vec3(...a.map((c) => Math.pow(c, 2.2)));
const one = float(1);
// (shader.js h31, vn: the operator's hash and value noise, render/tslSkin.js: one WGSL function each, shared with the body's surface)
/** A plain [x, y, z, w] array uniform of the material (userData.U.<k>), as a vec4 in the shared object group (tslLook.js matVec4). */
const U4 = (k) => matVec4(`userData.U.${k}.value`);
/**
 * An array of n vec4s of the material's (uFX, uTD, uMK: a Float32Array), sent each frame from the uniform's value; parts:
 * several such [holder, n] in one array (one uniform buffer, not one each: WP-GPUSWITCH3, the stage's 12 a stage), each
 * part's first index in at. → the uniformArray node (its .at the parts' offsets).
 */
export function vec4s(holder, n, parts = [[holder, n]]) {
  const at = [];
  let total = 0;
  for (const [, k] of parts) at.push(total), (total += k);
  const list = Array.from({ length: total }, () => new THREE.Vector4());
  const node = uniformArray(list, 'vec4');
  node.onUpdate(() => {
    parts.forEach(([h, k], j) => {
      const v = h?.value;
      if (v) for (let i = 0; i < k; i++) list[at[j] + i].set(v[i * 4] ?? 0, v[i * 4 + 1] ?? 0, v[i * 4 + 2] ?? 0, v[i * 4 + 3] ?? 0);
    });
  }, 'render');
  node.at = at;
  return node;
}

/* --------------------------------------------- the GLSL's own literals this port repeats --------------------------------------------- */

/**
 * Shapes the GLSL writes in its text, not read from a rules file: the port uses these and the tests find each `glsl` in the
 * operator's fragment (garment.js GARMENT_FRAG_FN / GARMENT_FRAG, eyeShade.js), so the two cannot drift apart unseen.
 */
export const FACE_GLSL_NUMBERS = {
  eye: { at: [0.031, 0.017, 0.071], glsl: 'vec3 E=vec3(sign(h.x)*.031,.017,.071)' },
  nose: { c: [0, -0.012], r: [0.011, 0.02], z: 0.085, glsl: 'e2(vec2(h.x,h.y+.012)/vec2(.011,.02))*step(.085,h.z)' },
  ears: { x: [0.066, 0.08], glsl: 'smoothstep(.066,.08,ax)' },
  cheekZ: { z: 0.03, glsl: '*step(.03,h.z)' },
  flush: { glsl: 'skw=min(skw,1.);float flush=skw.z;' },
  // (WP-FIXPEOPLE: the age term from skinLook.js as garment.js writes it; skinLook.json face.red.age went 0.8 → 1.3 in WP-AGESKIN4/5)
  flushMix: { glsl: 'sc=mix(sc,t*vec3(1.04,.74,.7),.3*flush*clamp(.5+.5*uFace2.z+1.3*max(uFM.z,0.)' + SKIN_LOOK_FLUSH_AGE + ',0.,2.2));' },
  pale: { glsl: 'if(uFM.z<0.)sc=mix(sc,vec3(dot(sc,vec3(.3,.5,.2)))*vec3(.98,1.,1.02),-.45*uFM.z);' },
  neck: { glsl: '*smoothstep(-.03,.02,hn.z)*(1.-smoothstep(.05,.075,abs(hn.x)))' },
  brow: { glsl: 'float browY(float ax){return .041+.004*uFX[8].x+.005*(1.-sq((ax-.033)/.024))-.004*smoothstep(.042,.058,ax)' },
  lips: { glsl: 'lyy/(lyy>0.?.0064*(1.+.3*uFX[4].y):.0082*(1.+.3*uFX[4].z)));float lip=' + ICT_LIP_GLSL + 'step(.07,h.z)*(1.-smoothstep(.8,1.,length(lq)));' },
  lipColour: { glsl: 't*mix(vec3(.84,.52,.52),vec3(.7,.43,.43),uFace2.y))*mix(.86,1.,step(h.y,-.0528)),lip);' },
  lipLine: { glsl: 'float ml=lip*(1.-smoothstep(.0004,.0011,abs(h.y+.0528+.0018*(1.-cos(h.x*70.)))));' },
  rim: { glsl: 'float rim=exp(-sq((de-.0115)/.0035))*step(.05,h.z);sc=mix(sc,sc*vec3(1.12,.7,.7),uFL.w*.55*rim);' },
  track: { glsl: 'float ty=clamp((.012-h.y)/.075,0.,1.);float tx=.02+.014*ty+.0015*sin(h.y*110.);' },
  lidWet: { glsl: 'float lw=exp(-sq((de-.0105)/.0018))*step(h.y,.017)*step(.06,h.z);float wt=uFL.z*max(tr*(1.-.6*smoothstep(.6,1.,ty)),lw);' },
  iris: { glsl: 'const float IR=.425;float pr=clamp(.145*eyPupilK()*(1.+.45*uFX[1].x),.07,.34);' },
  scl: { glsl: 'vec3 scl=mix(mix(lin(vec3(.86,.83,.79)),lin(vec3(.82,.74,.5)),uFX[1].y),lin(vec3(.8,.62,.58)),smoothstep(.75,1.,er)*.4);' },
  redEye: { glsl: 'sc=mix(sc,sc*vec3(1.3,.5,.46),uFL.w*.7*smoothstep(.42,.9,er))' },
  teeth: { glsl: 'float ta=vUV.y*4.5;float tf=fract(ta);float db=min(tf,1.-tf);' },
  gold: { glsl: 'if(gd)tc=lin(vec3(.83,.63,.26));' },
  // (WP-MOUTHGPU2: the tongue, garment.js GARMENT_FRAG's id 21 with aUV.y > 2.5; slot: uTE's vec4 of the set's colour and wetness)
  tongue: {
    rgb: [0.66, 0.3, 0.3], mean: 0.88, vary: 0.18, noise: 900, root: 0.3, tip: 0.75, under: 0.6, rough: 0.38, setRough: [0.6, 0.35], slot: 37,
    glsl: 'bool ts=uTE[37].x>0.;sc=lin(ts?rgb24(uTE[37].x):vec3(.66,.3,.3))*(.88+.18*vn(p*900.))*mix(.3,1.,smoothstep(0.,.75,tv))*(vUV.y>4.5?.6:1.);sr=ts?.6-.35*uTE[37].y:.38;',
  },
  // (WP-GPUMARKS: a scar's width along it, its core's edge and how much it covers: faceMakeup.js mkScars)
  scarWidth: { w: [0.35, 0.65], glsl: 'float w=A.w*(.35+.65*smoothstep(0.,' },
  scarCore: { core: 0.55, glsl: 'core=1.-smoothstep(.55,1.,x)' },
  scarCover: { cover: 0.92, glsl: 'sc=mix(sc,col,core*.92);' },
  // (WP-GPULOOK: the bare skin's own roughness, garment.js skinSurf's: the WebGPU figure's base under the face's and the
  // body's looks, not its material's 0.8, the matte skin the old scar's smooth line stood out on as a white streak)
  skinRough: { base: 0.5, vary: 0.12, freq: 90, glsl: 'sr=.5+.12*vn(p*90.);' },
  // (WP-WGPU3C: the T-zone's shine on the forehead and the nose)
};

/** (WP-GPULOOK) The bare skin's roughness at p (garment.js skinSurf: its base and the value noise's share). */
export const skinRoughNode = (p) => vn(p.mul(FACE_GLSL_NUMBERS.skinRough.freq)).mul(FACE_GLSL_NUMBERS.skinRough.vary).add(FACE_GLSL_NUMBERS.skinRough.base);

/* ------------------------------------------------------------------ the skin ------------------------------------------------------------------ */

const HF = SC.P.H;
/** (FEAT-373, WP-LIPS3) The ICT head's lips' outline (face.json ictLips.outline: soft, across). */
const LO = FACE_RULES.ictLips.outline;
const BL = FACE_RULES.blush;
const lumOf = (t) => dot(t, vec3(0.2126, 0.7152, 0.0722));
/** The head-local point (garment.js headL): HO, HX, HY, HZ the sculpt's head frame. */
export const headL = (p) => {
  const q = p.sub(vec3(...HF.o));
  return vec3(dot(q, vec3(...HF.x)), dot(q, vec3(...HF.y)), dot(q, vec3(...HF.z)));
};
/**
 * (WP-MOUTHGPU, FEAT-332) The light in the mouth on the WebGPU path: the inside's normals (its walls, gums, tongue: id 21; the
 * teeth: 22) on a head (aG.x 2.5..3.5) turned towards the head's forward by face.json mouthLight.forward, as faceRig.js
 * FACE_VERT does on WebGL (mouthNormal: in the head's frame, mixed with +z, unit, back to the figure's), so the light that
 * comes in at the lips reaches it. Without it (the figure's vertex shader is not ported) the inside drew black on WebGPU at
 * an open jaw, as it did on WebGL before FEAT-286. On the bind normal before three's skinning turns it (normalLocal), as the
 * GLSL's objectNormal: the base normal every slot reads (tslLook.js surfaceNormalView) carries it. No uniform: the frame and
 * the weight are literals.
 */
export const mouthNormalTilt = Fn(() => {
  const id = attribute('aId', 'float'), g = attribute('aG', 'vec2');
  const on = g.x.greaterThan(2.5).and(g.x.lessThan(3.5)).and(abs(id.sub(FID.mouth)).lessThan(0.5).or(abs(id.sub(FID.teeth)).lessThan(0.5)));
  const HX = vec3(...HF.x), HY = vec3(...HF.y), HZ = vec3(...HF.z), n = normalLocal;
  const t = normalize(mix(vec3(dot(n, HX), dot(n, HY), dot(n, HZ)), vec3(0, 0, 1), MOUTH_LIGHT.forward));
  normalLocal.assign(select(on, HX.mul(t.x).add(HY.mul(t.y)).add(HZ.mul(t.z)), n));
}, 'void');
/**
 * The figure's node material n with the mouth's light (mouthNormalTilt) put in its vertex stage before skinning (three's
 * NodeMaterial.setupPosition skins first, then positionNode: the tilt must come before it). On a geometry with aId, aG and
 * normals only (the figure's). also: another void Fn run there first (WP-GPUNECKHAIR: render/tslBody.js neckMoveNode, the neck
 * moved by the head's turn, as the GLSL's beginnormal and begin_vertex have it before the face's mouth turn reads the normal). → n.
 */
export function withMouthLight(n, also = null) {
  const setup = n.setupPosition;
  n.setupPosition = function (builder) {
    const G = builder.geometry;
    if (also && G?.hasAttribute?.('aId') && G.hasAttribute('aG') && G.hasAttribute('normal')) also();
    if (G?.hasAttribute?.('aId') && G.hasAttribute('aG') && G.hasAttribute('normal')) mouthNormalTilt();
    return setup.call(this, builder);
  };
  n.userData.mouthLight = MOUTH_LIGHT.forward;
  return n;
}

/**
 * (WP-MOUTHGPU2, FEAT-332) The head's debug views on the WebGPU path, one input of the light at a time, so one shot says
 * which is wrong: human.html `&mouthDbg=<mode>` (read when the head's node material is built; setMouthDebug for the tests).
 *   albedo    the surface's colour, unlit (three's diffuseColor after the face's look)
 *   normal    the base normal (tslLook.js surfaceNormalView: the mouth's turn in it), view space as rgb (0.5 + 0.5 n)
 *   light     every light on a white surface (the colour 1: what reaches it)
 *   indirect  the same with the directional lights left out (the hemisphere fill and the environment only)
 *   ao        the occlusion the indirect light is multiplied by (aAO's smoothstep), grey
 *   id        the part by its id (21 the mouth's inside red, 22 the teeth white, 1 the skin tan, 23 the eyes blue, others grey)
 */
export const MOUTH_DEBUG_MODES = ['albedo', 'normal', 'light', 'indirect', 'ao', 'id'];
let MOUTH_DEBUG = null;
/** The debug mode set for the tests (null: the page's), else the page's `mouthDbg` (one of MOUTH_DEBUG_MODES) or null. */
export function mouthDebugMode() {
  if (MOUTH_DEBUG !== null) return MOUTH_DEBUG || null;
  let q = null;
  try {
    q = new URLSearchParams(globalThis.location?.search ?? '').get('mouthDbg');
  } catch {
    q = null;
  }
  return MOUTH_DEBUG_MODES.includes(q) ? q : null;
}
/** Set the debug mode (a mode, '' off, null: back to the page's). */
export function setMouthDebug(mode) {
  MOUTH_DEBUG = mode === null || mode === undefined ? null : MOUTH_DEBUG_MODES.includes(mode) ? mode : '';
}
/**
 * The head's node material n shown as one input (mode, MOUTH_DEBUG_MODES): P { ao, id } its occlusion and part id nodes. The
 * material's own colour function still runs (its properties set at the fragment's top); the output replaced after the
 * light (n.outputNode), or the colour made white for the light's views. → n (o: litWith's options, with direct for 'indirect').
 */
export function withMouthDebug(n, mode, P, o) {
  if (!mode) return o;
  n.userData.mouthDbg = mode;
  const rgb = (v) => vec4(v, 1);
  if (mode === 'light' || mode === 'indirect') {
    const c = n.colorNode;
    // (the colour function kept for its properties, its colour taken out: a white surface)
    n.colorNode = vec3(c).mul(0).add(1);
    if (mode === 'indirect') return { ...o, direct: () => {} };
    return o;
  }
  if (mode === 'albedo') n.outputNode = rgb(diffuseColor.rgb);
  else if (mode === 'normal') n.outputNode = rgb(surfaceNormalView().mul(0.5).add(0.5));
  else if (mode === 'ao') n.outputNode = rgb(vec3(P.ao));
  else if (mode === 'id') {
    const id = P.id ?? varying(attribute('aId', 'float')).setInterpolation('flat');
    const at = (k) => abs(id.sub(k)).lessThan(0.5);
    n.outputNode = rgb(select(at(FID.mouth), vec3(0.8, 0.05, 0.05), select(at(FID.teeth), vec3(0.95), select(at(1), vec3(0.75, 0.55, 0.4), select(at(23), vec3(0.1, 0.3, 0.9), vec3(0.3))))));
  }
  return o;
}

/**
 * (WP-MOUTHGPU2) One vec4 of an array uniform of the material's (userData.U.<k>.value, a Float32Array) at vec4 index i, read
 * each draw from the drawn material (as tslLook.js matVec4: the object group, no buffer of its own).
 */
const U4At = (k, i) => {
  const v = new THREE.Vector4();
  return uniform(v).onObjectUpdate(({ material }) => {
    const a = material?.userData?.U?.[k]?.value;
    if (a) v.set(a[i * 4] ?? 0, a[i * 4 + 1] ?? 0, a[i * 4 + 2] ?? 0, a[i * 4 + 3] ?? 0);
    else v.set(0, 0, 0, 0);
    return v;
  });
};
/** faceTeeth.js TEETH_FRAG rgb24: a colour packed in one number (people/body/tongueSet.js packTongue), 0..1 sRGB. */
const rgb24 = (g) => vec3(floor(g.div(65536)), mod(floor(g.div(256)), 256), mod(g, 256)).div(255);
/** The dark-skin scale of blushing (garment.js bdk; face.json blush.dark; blushMul's k). */
const blushDark = (t) => mix(BL.dark.k, 1, smoothstep(BL.dark.lum[0], BL.dark.lum[1], lumOf(t)));
/** blushing's neck and throat (garment.js skinSurf, face.json blush.neck), its weight at head-local hn. */
const neckW = (hn) =>
  smoothstep(BL.neck.y0, BL.neck.y0 + 0.04, hn.y).mul(one.sub(smoothstep(BL.neck.y1 - 0.02, BL.neck.y1, hn.y))).mul(smoothstep(-0.03, 0.02, hn.z)).mul(one.sub(smoothstep(0.05, 0.075, abs(hn.x))));

/** The body's skin round the neck blushing too (on the figure's body material; its p the bind place: b.p, the figure's own varying, WP-GPUVARY). */
export function neckBlush(U, b) {
  const fe = U4('uFE');
  const hn = headL(b.p ?? varying(attribute('position', 'vec3')));
  const k = fe.x.mul(BL.amount * BL.neck.w).mul(blushDark(b.tone)).mul(neckW(hn)).mul(b.skin);
  return mix(b.color, b.color.mul(vec3(...BL.tint)), k);
}

const W = WRINKLES, WF = W.fore, WC = W.crow, WN = W.naso, WR = W.frown, BR = W.brows, FRO = BR.frontalis, COR = BR.corrugator, PRO = BR.procerus, WO = W.old ?? {}, WNO = W.nose;
// (WP-AGESKIN3: a line's cross-section, its variation, the crow's feet's fan: face.json wrinkles.crease, vary, fan)
const WK = W.crease, WV = W.vary, WFA = W.fan;
const TT = TEARS.trail, TB = TEARS.bead, MA = MAKEUP.mascara, SM = MA.smudge, MB = MAKEUP.blush, ES = MAKEUP.eyeshadow, LS = MAKEUP.lipstick, FR = MAKEUP.freckles;
const PI = MAKEUP.spots.pimples, WA = MAKEUP.spots.warts;
// (WP-GPUMARKS: the face's scars and moles, sim/faceScars.js's rules; the GLSL's own shapes of a scar in FACE_GLSL_NUMBERS)
const FS = FACE_SCARS, MO = FS.moles, SCAR_TAPER = FS.taper / 2;
/** '#rrggbb' → sRGB 0..1 (faceMakeup.js hexRgb). */
const hexRgb = (hx) => {
  const v = parseInt(String(hx).replace('#', ''), 16);
  return [16, 8, 0].map((k) => ((v >> k) & 255) / 255);
};
const IC = EYES.innerCorner, T = EYES.tired, RF = EYES.reflect, EY = SKIN.eye;
// (FEAT-460, WP-SIGHT: the haze and the arcus on the eyeball, operator/eyeShade.js EYE_SIGHT_GLSL's numbers)
const SG = SIGHT.look;
const N = FACE_GLSL_NUMBERS;
const SN = { width: N.scarWidth.w, core: N.scarCore.core, cover: N.scarCover.cover };
/**
 * (WP-GPULOOK) A scar's colour over the skin sc (faceMakeup.js mkScars, line for line): aw its age slot (C.w: 0 fresh .. 1
 * old), x its distance from the line × its width (within the halo). → { ag, core, col (its own colour, from sc as it is),
 * halo(s) (the red round a fresh one over s), cover(s, c) (its colour c over s) }. A mole's (C.w > 1): moleColour.
 */
export function scarColour(sc, aw, x) {
  const ag = clamp(aw, 0.0, 1.0), on = one.sub(step(FS.halo.width, x));
  const core = one.sub(smoothstep(SN.core, 1.0, x)).mul(on), hl = one.sub(smoothstep(1.0, FS.halo.width, x)).mul(one.sub(core)).mul(on);
  const fr = sc.mul(vec3(...FS.colour.fresh)), he = sc.mul(vec3(...FS.colour.healing)), ol = mix(sc, lin3(hexRgb(FS.colour.old)), FS.colour.oldMix);
  const col = select(ag.lessThan(0.5), mix(fr, he, ag.mul(2)), mix(he, ol, ag.mul(2).sub(1)));
  return {
    ag,
    core,
    col,
    halo: (s) => mix(s, s.mul(vec3(...FS.halo.tint)), hl.mul(one.sub(ag)).mul(FS.halo.strength)),
    cover: (s, c) => mix(s, c, core.mul(SN.cover)),
  };
}
/** (WP-GPULOOK) A mole's colour over sc (mkScars' mole): aw its age slot (1 + dark), x its distance from it × its radius. → { m, color }. */
export function moleColour(sc, aw, x) {
  const m = one.sub(smoothstep(MO.edge, 1.0, x));
  return { m, color: mix(sc, sc.mul(vec3(...MO.colour)), m.mul(min(aw.sub(1), 1))) };
}

/** eyeShade.js eyIris: the seed's palette by the bins' cumulative weights, a little lighter or darker within its bin. */
function irisOfSeed(w) {
  const S = EYES.iris.seed;
  let acc = 0;
  let a = float(0), b = float(1), c = vec3(...linHex(S[S.length - 1].color));
  const bins = S.map((s) => {
    const lo = acc;
    acc += s.w;
    return [lo, acc, linHex(s.color)];
  });
  // (from the last to the first: each a select over what follows, as the GLSL's if-chain)
  for (let i = bins.length - 2; i >= 0; i--) {
    const [lo, hi, col] = bins[i];
    const inBin = w.lessThan(hi);
    a = select(inBin, float(lo), a);
    b = select(inBin, float(hi), b);
    c = select(inBin, vec3(...col), c);
  }
  a = select(w.lessThan(bins[bins.length - 2][1]), a, float(bins[bins.length - 1][0]));
  const t = clamp(w.sub(a).div(max(b.sub(a), 1e-4)), 0.0, 1.0);
  return c.mul(t.mul(2).sub(1).mul(EYES.iris.vary).add(1));
}
/** sim/headShape.js teethShadeGlsl: bleached .. natural .. stained by the slider s. */
function teethShade(s) {
  const Th = HEAD_SHAPE.teeth;
  return select(s.lessThan(0), mix(lin3(Th.natural), lin3(Th.bleach), min(s.negate(), 1)), mix(lin3(Th.natural), lin3(Th.stained), min(s, 1)));
}
/** Bit k of a slot's mask (the gold and missing teeth: people/body/teethSet.js), as the GLSL's (int(v+.5)>>k)&1. */
const bitOf = (v, k) => mod(floor(floor(v.add(0.5)).div(exp2(k))), 2);

/**
 * (FEAT-376, WP-TEETH4) the painted teeth strip's tooth at its (u, v) as operator/garment.js's GLSL reads it: k its slot (0..19,
 * ten a row: u > 0.5 the lower), own 1 on one of the ten, 0 on a molar a band past them (operator/ictHead.js ictAttributes: the
 * end slot's shade but not its missing or gold, the GLSL's ow); gold and gone its slot's bits of the masks, 0 past the ten.
 */
export function teethStripMarks(u, v, goldMask, goneMask) {
  const ki = floor(v.mul(4.5)).add(5);
  const own = step(0, ki).mul(step(ki, 9));
  const k = clamp(ki, 0, 9).add(select(u.greaterThan(0.5), float(10), float(0)));
  return { k, own, gold: bitOf(goldMask, k).mul(own), gone: bitOf(goneMask, k).mul(own) };
}

/**
 * (FEAT-373) the lips' texture (operator/faceMakeup.js MK_LIP_TEX, the same rules: src/files/rules/lips.json): the upright lines,
 * the cracks opening with the stretch (the face's pose: uFA, uFB, uFT) and the chapping (mk(MK_LIP): lines, chapped, moist),
 * chapped paler, rougher, flaking, moist glossier; the pattern by the freckles' seed (mk(4).z). Within the face's If.
 */
function lipTexture({ lip, lq, lyy, h, cr, mk, aF, sc, sr, sh, ict, vG }) {
  const L = LIPS, S = L.stretch, LL = L.lines, C = L.cracks, CH = L.chapped, F = L.flakes;
  const FA = U4('uFA'), FB = U4('uFB'), FT = U4('uFT'), LM = mk(MK_LIP), seed = mk(4).z;
  If(cr.greaterThan(0).and(lip.greaterThan(0)).and(LM.x.greaterThan(0).or(LM.y.greaterThan(0))), () => {
    const lch = LM.y.toVar('tsl_lipTex'), lmo = LM.z;
    const lst = clamp(max(FA.x, 0).mul(S.jaw).add(max(FA.w, 0).mul(S.wide)).add(max(FA.w.negate(), 0).mul(S.pucker)).add(max(FB.z, 0).mul(S.smile)).add(max(FT.z, 0).mul(S.pout)), 0.0, 1.0);
    const lop = clamp(lst.mul(C.open.stretch).add(lch.mul(C.open.chapped)).add(C.open.rest), 0.0, 1.0);
    const lla = aF(LL.freq), lca = aF(LL.freq * 0.5);
    // (WP-LIPS3: on the ICT head how far across its lip from its outline, vG.y; face.json ictLips.outline across)
    const ay = select(ict, clamp(vG.y.div(LO.across).add(1), 0.0, 1.0), abs(lq.y));
    const lu = h.x.mul(LL.freq).mul(ay.mul(LL.border).add(1)).add(vn(vec3(h.x.mul(260), lyy.mul(700), seed.mul(37))).mul(LL.wave));
    const fu = abs(fract(lu).sub(0.5));
    const sd = vec3(floor(lu), step(0, lyy), seed.mul(91));
    const r1 = h31(sd.add(3)), r2 = h31(sd.add(11)), r3 = h31(sd.add(17));
    const ln = one.sub(smoothstep(0, LL.width, fu)).mul(one.sub(smoothstep(0.75, 1.0, ay))).mul(lla).mul(r2.mul(0.5).add(0.5));
    const cl = r3.mul(C.len[1] - C.len[0]).add(C.len[0]), cw = lop.mul(C.width[1] - C.width[0]).add(C.width[0]);
    const ck = step(one.sub(lch.mul(C.chapShare).add(C.share)), r1).mul(one.sub(smoothstep(cw.mul(0.55), cw, fu))).mul(one.sub(smoothstep(cl.mul(0.7), cl, abs(ay.sub(0.25).sub(r2.mul(0.5)))))).mul(lca);
    sh.subAssign(LM.x.mul(LL.depth).mul(ln).add(ck.mul(lop).mul(lch.mul(CH.depth).add(1)).mul(max(LM.x, 0.35)).mul(C.depth)).mul(lip));
    sc.mulAssign(one.sub(LM.x.mul(LL.dark).mul(ln).mul(lip)));
    sc.assign(mix(sc, sc.mul(vec3(...C.tint)), ck.mul(lop).mul(lip).mul(0.8)));
    sc.mulAssign(one.sub(ck.mul(lop).mul(lip).mul(C.dark)));
    // chapped: paler, rougher, the dry flakes
    sc.assign(mix(sc, vec3(dot(sc, vec3(0.3, 0.5, 0.2))).mul(vec3(...CH.paleTo)).mul(1.25), lch.mul(CH.pale).mul(lip)));
    sr.assign(mix(sr, CH.rough, lch.mul(lip).mul(one.sub(lmo))));
    const fth = one.sub(lch.mul(F.share));
    const fl = smoothstep(fth, fth.add(0.08), vn(vec3(h.x.mul(F.freq), lyy.mul(F.freq * 1.7), seed.mul(53)))).mul(aF(F.freq)).mul(lip).mul(one.sub(lmo.mul(0.7))).mul(step(1e-4, lch));
    sc.assign(mix(sc, max(sc, lin3(F.colour).mul(0.55)), fl.mul(0.75)));
    sh.addAssign(fl.mul(F.height));
    sr.assign(mix(sr, F.rough, fl));
    // moist: licked or balmed
    sr.assign(mix(sr, L.moist.rough, lmo.mul(lip)));
  });
}

/** The head's three arrays as weatherRows parts (render/tslWeather.js): uFX, uTD, uMK, in that order (faceSurface's b.W). */
export const faceRows = (U) => [['uFX', U.uFX, FX_N], ['uTD', U.uTD, TEAR_SLOTS], ['uMK', U.uMK, MK_N]];

/**
 * The ICT head's look (its material: userData.head) over the stand-in's base b: { color, rough, metal, vId, vG, tone (the skin's
 * linear colour), uv (aUV), W (optional: the joined rows, faceRows(U) first) }. → { color, rough, metal, h, em } (property nodes set at the fragment's top: pre).
 */
export function faceSurface(U, b) {
  const FE = U4('uFE'), FL = U4('uFL'), FM = U4('uFM'), FACE2 = U4('uFace2'), BUILD = U4('uBuild');
  const SKM = U4('uSkM'), EYP = U4('uEyP'), SKL = U4('uSkL');
  // (WP-EYES2: the key light on the eye, operator/eyeAim.js)
  const EYK = U4('uEyK'), EYC = U4('uEyC');
  // (WP-FACEFOLDS: the wrinkles' expression per side, uWrk's three vec4s: his left, his right, the middle; faceWrinkles.js foldWeights)
  const WKL = U4At('uWrk', 0), WKR = U4At('uWrk', 1), WKC = U4At('uWrk', 2);
  const A6 = reference('value', 'vec4', A6_UNIFORM);
  // (the three arrays in one uniform buffer: uFX, then uTD, then uMK; on the figure's head material the weather's rows after them
  // in the same one, b.W: render/tslWeather.js weatherRows with faceRows(U) first, WP-WGPU3F)
  const ALL = b.W ? b.W.node : vec4s(null, 0, faceRows(U).map(([, h, n]) => [h, n]));
  const [oFX, oTD, oMK] = b.W ? [b.W.at.uFX, b.W.at.uTD, b.W.at.uMK] : ALL.at;
  const at = (o) => (i) => ALL.element(typeof i === 'number' ? i + o : i.add(o));
  const fx = at(oFX), td = at(oTD), mk = at(oMK);
  const TD = { element: td }, MK = { element: mk };
  const { vId, vG } = b;
  const vUV = b.uv ?? varying(attribute('aUV', 'vec2'));
  const rest = attribute('aRest', 'vec3'), pos = attribute('position', 'vec3');
  // (the figure's port hands its own in: one varying for both, WP-WGPU3C)
  const vObj = b.p ?? varying(select(vG.x.greaterThan(3.1).and(vG.x.lessThan(3.5)), rest, pos));
  const is = (k) => abs(vId.sub(k)).lessThan(0.5);
  const out = {
    color: property('vec3', 'tsl_fc'),
    rough: property('float', 'tsl_fr'),
    metal: property('float', 'tsl_fm'),
    h: property('float', 'tsl_fh'),
    em: property('vec3', 'tsl_fe'),
    oil: property('float', 'tsl_foil2'),
    // (WP-AGESKIN3: the wrinkles' relief the red's normal sees, as the GLSL's shM)
    hr: property('float', 'tsl_fhr2'),
  };
  const run = Fn(() => {
    const p = vObj;
    const gFw = length(fwidth(p)).toVar('tsl_gFw');
    const aF = (f) => one.sub(smoothstep(0.15, 0.45, gFw.mul(f)));
    const vQ = (q, f) => mix(0.5, vn(q), aF(f));
    const vA = (pp, f) => vQ(pp.mul(f), f);
    // (the eye's refraction: the surface's derivatives, at the top: not inside a branch)
    const Nv = surfaceNormalView().toVar('tsl_fNv'), V = positionViewDirection, Pv = positionView;
    const dp1 = dFdx(Pv).toVar('tsl_dp1'), dp2 = dFdy(Pv).toVar('tsl_dp2'), du1 = dFdx(vUV).toVar('tsl_du1'), du2 = dFdy(vUV).toVar('tsl_du2');
    // (WP-SKINMAPS: the rest position's derivatives for the detail map's reads, at the top)
    const gOx = dFdx(p).toVar('tsl_fgOx'), gOy = dFdy(p).toVar('tsl_fgOy');
    const h = headL(p).toVar('tsl_h');
    const ax = abs(h.x).toVar('tsl_ax');
    const t = b.tone;
    const sc = vec3(b.color).toVar('tsl_sc'), sr = float(b.rough).toVar('tsl_sr'), sm = float(b.metal).toVar('tsl_sm');
    const sh = float(0).toVar('tsl_sh'), em = vec3(0).toVar('tsl_sEm'), oil = float(1).toVar('tsl_fOil'), hr = float(0).toVar('tsl_fhr');
    const kA = min(SKL.z, 1).toVar('tsl_kA');
    const cr = select(SKM.z.lessThan(0.5).or(SKM.z.greaterThan(2.5)), float(1), float(0));
    const ict = vG.x.greaterThan(3.1).and(vG.x.lessThan(3.5));
    const face = is(1).and(vG.x.greaterThan(2.5)).and(vG.x.lessThan(3.5));
    const bdk = blushDark(t);

    /* the skin */
    If(face, () => {
      // blushing's neck and throat
      sc.assign(mix(sc, sc.mul(vec3(...BL.tint)), FE.x.mul(BL.amount * BL.neck.w).mul(bdk).mul(neckW(h))));
      // the neck's creases as the head turns (operator/neckShade.js, WP-GPUMARKS2: render/tslBody.js neckCreaseNode)
      // (WP-GPUNECKHAIR: its smooth share from the vertex stage, b.nk: the figure's packed varyings; worked out here without them)
      const nc = neckCreaseNode(FE, b.nk ?? neckCreaseAmps(FE, p));
      sc.mulAssign(one.sub(nc.dark));
      sh.subAssign(nc.depth);
      // the nose's and the cheeks' larger pores (skinSurf's face part, WP-WGPU3C: render/tslSkin.js)
      facePores({ sc, sr, sh }, { h, ax, cr, aF });
      // the seed's flush of effort and heat; pale with fear (garment.js skinSurf)
      // (FEAT-455: the face's regions are the flush's map, and they set the roughness, the oil and the under-eye's darker: skinLook.js)
      const LF = skinLookFace({ sc, sr }, { h, kA });
      const flush = LF.flush;
      oil.assign(LF.oil);
      sc.assign(mix(sc, t.mul(vec3(1.04, 0.74, 0.7)), flush.mul(0.3).mul(clamp(FACE2.z.mul(0.5).add(0.5).add(max(FM.z, 0).mul(1.3)).add(kA.mul(SKIN_LOOK.face.red.age)), 0.0, 2.2))));
      sc.assign(mix(sc, vec3(dot(sc, vec3(0.3, 0.5, 0.2))).mul(vec3(0.98, 1.0, 1.02)), max(FM.z.negate(), 0).mul(0.45)));
      // blushing (FEAT-347): the cheeks most, the ears, the nose; less on a dark skin
      const bl = e2(vec2(ax.sub(BL.cheeks.c[0]), h.y.sub(BL.cheeks.c[1])).div(vec2(...BL.cheeks.r))).mul(step(N.cheekZ.z, h.z)).mul(BL.cheeks.w)
        .add(e2(vec2(h.x.sub(N.nose.c[0]), h.y.sub(N.nose.c[1])).div(vec2(...N.nose.r))).mul(step(N.nose.z, h.z)).mul(BL.nose))
        .add(smoothstep(N.ears.x[0], N.ears.x[1], ax).mul(BL.ears));
      sc.assign(mix(sc, sc.mul(vec3(...BL.tint)), FE.x.mul(BL.amount).mul(bdk).mul(min(bl, 1))));
      // the make-up's blush on the cheeks' apples (FEAT-350)
      sc.assign(mix(sc, mk(1).xyz, mk(0).z.mul(MB.opacity).mul(e2(vec2(ax.sub(MB.c[0]), h.y.sub(MB.c[1])).div(vec2(...MB.r)))).mul(step(MB.z, h.z))));
      // round the eyes: the eyeshadow up to under the brow, the mascara's smudge on the rims
      const E = vec3(select(h.x.lessThan(0), float(-N.eye.at[0]), float(N.eye.at[0])), N.eye.at[1], N.eye.at[2]);
      const de = length(h.sub(E)).toVar('tsl_de');
      const by = float(0.041).add(fx(8).x.mul(0.004)).add(one.sub(sq(ax.sub(0.033).div(0.024))).mul(0.005)).sub(smoothstep(0.042, 0.058, ax).mul(0.004))
        .add(fx(7).y.mul(0.004).mul(one.sub(sq(ax.sub(0.035).div(0.02))))).add(fx(7).z.mul(0.0045).mul(max(0, one.sub(abs(ax.sub(0.044)).div(0.026))).sub(0.4)));
      const ey = h.y.sub(E.y);
      const es = smoothstep(ES.y0 - 0.002, ES.y0 + 0.002, ey).mul(one.sub(smoothstep(ES.y1 - 0.004, ES.y1, ey)))
        .mul(one.sub(smoothstep(by.sub(ES.gap + 0.003), by.sub(ES.gap), h.y))).mul(exp(sq(ax.sub(ES.x).div(ES.r)).negate())).mul(step(ES.z, h.z));
      sc.assign(mix(sc, mk(2).xyz, mk(0).w.mul(ES.opacity).mul(es)));
      const rm = exp(sq(de.sub(SM.at).div(SM.width)).negate()).mul(step(0.05, h.z)).mul(select(h.y.greaterThan(E.y), float(SM.upper), float(SM.lower)));
      sc.assign(mix(sc, lin3(MA.colour), mk(0).y.mul(SM.dark).mul(rm)));
      // the lips: their colour (the sculpt's or the skin's, darker by the seed), the line between them; lipstick over it
      const ly0 = h.y.add(0.0528);
      const lyy = ly0.sub(step(0, ly0).mul(0.0011).mul(fx(4).w).mul(exp(sq(ax.sub(0.0055).div(0.0035)).negate()).sub(exp(sq(h.x.div(0.0025)).negate()).mul(0.7))));
      const lq = vec2(
        h.x.mul(select(ict, float(FACE_RULES.ictLips.widthK), float(1))).div(fx(4).x.mul(0.16).add(1).mul(0.0215)),
        lyy.div(select(lyy.greaterThan(0), fx(4).y.mul(0.3).add(1).mul(0.0064), fx(4).z.mul(0.3).add(1).mul(0.0082))),
      );
      // (FEAT-373, WP-LIPS3: on the ICT head its own lips' outline, each vertex's loops past their border in aG.y: operator/ictHead.js
      // ictLipLoops, garment.js ICT_LIP_GLSL; the sculpted head's the ellipse round the mouth)
      const lipO = one.sub(smoothstep(-LO.soft, LO.soft, vG.y)).toVar('tsl_lipOutline');
      const lip = select(ict, lipO, step(0.07, h.z).mul(one.sub(smoothstep(0.8, 1.0, length(lq))))).toVar('tsl_lip');
      const lipC = select(fx(5).w.greaterThan(0.5), fx(5).xyz, t.mul(mix(vec3(0.84, 0.52, 0.52), vec3(0.7, 0.43, 0.43), FACE2.y)));
      sc.assign(mix(sc, lipC.mul(mix(0.86, 1.0, step(h.y, -0.0528))), lip));
      const ml = lip.mul(one.sub(smoothstep(0.0004, 0.0011, abs(h.y.add(0.0528).add(one.sub(cos(h.x.mul(70))).mul(0.0018))))));
      sc.mulAssign(one.sub(ml.mul(0.65)));
      sr.assign(mix(sr, 0.3, lip));
      const ls = lip.mul(mk(1).w);
      sc.assign(mix(sc, mk(3).xyz.mul(mix(LS.upper, 1.0, step(h.y, -0.0528))), ls.mul(LS.opacity)));
      sr.assign(mix(sr, mix(LS.rough[0], LS.rough[1], mk(2).w), ls));
      // the lips' lines and cracks, opening as they stretch, chapped in the cold (FEAT-373: faceMakeup.js MK_LIP_TEX)
      lipTexture({ lip, lq, lyy, h, cr, mk, aF, sc, sr, sh, ict, vG });
      // the T-zone's shine, the finest relief off the lips and the pores by region at the close rung (WP-WGPU3C: skinA6.js a6Pores)
      // (the T-zone's shine is the regions' oil now: skinLookFace above, FEAT-455)
      regionPores({ sc, sr, sh }, { h, ax, lip, aF, vA, cr });
      // (WP-SKINMAPS: the micro-detail map in the pores' place where it is on: skinA6.js a6Face)
      faceMap({ sc, sr, sh, oil }, { h, ax, lip, cr, p, gx: gOx, gy: gOy, aF });
      // the wrinkles (operator/faceWrinkles.js WRINKLE_GLSL; the expression's share per side, uWrk: WP-FACEFOLDS)
      const ag = clamp(smoothstep(0.35, 1.0, BUILD.z).add(fx(8).w).add(FE.y), 0.0, 1.0);
      const wS = select(h.x.greaterThan(0), WKL, WKR);
      // (FEAT-455 stage 2, WP-AGESKIN2: an old face's own lines by the skin's old ramp, render/skinLook.js; face.json wrinkles.old)
      const kO = smoothstep(SKIN_LOOK.old.ramp[0], SKIN_LOOK.old.ramp[1], kA);
      const wc = smoothstep(W.eyeClear * 0.8, W.eyeClear, length(vec3(ax, h.y, h.z).sub(vec3(...WRINKLE_EYE))));
      // (WP-AGESKIN3, operator/faceWrinkles.js WRINKLE_FN, crease: each line a fold with a low ridge each side; at the close and
      // near rungs (uSkM.z not 1) the lines bent by a warp of sines (wv) and each broken and deepened by its own along it; the far rung's
      // regular and without the noise)
      const near = abs(SKM.z.sub(1)).greaterThan(0.5);
      // (WP-FACEFOLDS2: the warp by x on the forehead, by |x| off it: the crow's feet and the nose's lines each side alike)
      const wv = float(0).toVar('tsl_wv'), wva = float(0).toVar('tsl_wva');
      const warp = (u) => sin(u.mul(WV.warp[0]).add(sin(h.y.mul(WV.warp[2]).add(u.mul(WV.warp[3]))).mul(WV.warp[1]))).mul(WV.bend / 2);
      If(near, () => {
        wv.assign(warp(h.x));
        wva.assign(warp(ax));
      });
      // (WP-FACEFOLDS2, faceWrinkles.js WRINKLE_FN: g the phase's rate (cycles a metre); by the pixel's size no crease thinner than
      // its pixel (its power at most crease.aa[0] / d²), and faded out where the lines come closer than a couple of pixels)
      const fold = (q, s0, g) => {
        const c = max(cos(q.mul(6.2832)).mul(0.5).add(0.5), 0.0);
        const d = gFw.mul(g);
        const s = min(s0, float(WK.aa[0]).div(d.mul(d).add(1e-9)));
        return pow(c, s).mul(1 + WK.ridge).sub(pow(c, s.mul(WK.wide)).mul(WK.ridge)).mul(one.sub(smoothstep(WK.aa[1], WK.aa[2], d)));
      };
      const lenOf = (q, x) => {
        const l = float(1).toVar();
        If(near, () => {
          const n = h31(vec3(floor(q.add(0.5))));
          l.assign(smoothstep(WV.len[0], WV.len[1], sin(x.mul(n.add(1)).add(n.mul(6.2832))).mul(0.5).add(0.5)));
        });
        return l;
      };
      const qF = h.y.sub(WKC.w.mul(FRO.arch).mul(one.sub(smoothstep(0, WF.halfW, ax)))).mul(WF.freq).add(sin(h.x.mul(60)).mul(0.3)).add(wv).toVar('tsl_qF');
      const wFo = smoothstep(WF.y0, WF.y0 + 0.008, h.y).mul(one.sub(smoothstep(WF.y1 - 0.008, WF.y1, h.y))).mul(one.sub(smoothstep(WF.halfW * 0.7, WF.halfW, ax))).mul(step(0.06, h.z))
        .mul(fold(qF, kO.mul(-(WO.sharp ?? 0)).add(WF.sharp), WF.freq + WK.warpRate)).mul(lenOf(qF, h.x.mul(WV.lenF))).mul(wc);
      // (the crow's feet: rays fanning out from the eye's outer corner, shallower where they reach in under the eye)
      // (WP-HAIRSOFT, fan.old by kO: fewer, finer, curving apart as they go out, each ray's length its own; faceWrinkles.js)
      const wq = vec2(ax.sub(WFA.c[0]), h.y.sub(WFA.c[1])), wr = length(wq), FO = WFA.old;
      const qC = atan(wq.y, wq.x).mul(WFA.rays).mul(one.sub(kO.mul(wr.mul(FO.curve).add(FO.fewer)))).add(WFA.phase).add(wva).toVar('tsl_qC');
      const gC = float(WFA.rays).div(max(wr, 0.005)).add(kO.mul(Math.round((WFA.rays * FO.curve * Math.PI) / 2))).add(WK.warpRate);
      const wCr = smoothstep(WC.x0, WC.x0 + 0.004, ax.add(kO.mul(WO.crowX ?? 0))).mul(one.sub(smoothstep(WC.x1 - 0.008, WC.x1, ax))).mul(one.sub(smoothstep(0, kO.mul(WO.crowH ?? 0).add(WC.halfH), abs(h.y.sub(WRINKLE_EYE[1]).add(kO.mul(WO.crowDown ?? 0))))))
        .mul(fold(qC, kO.mul(FO.sharp).add(WFA.sharp), gC)).mul(lenOf(qC, wr.mul(kO.mul(FO.lenF - WFA.lenF).add(WFA.lenF)))).mul(smoothstep(WFA.r0[0], WFA.r0[1], wr)).mul(mix(WFA.under, 1.0, smoothstep(WFA.c[0] + WFA.underX[0], WFA.c[0] + WFA.underX[1], ax))).mul(wc);
      const wNa = exp(sq(ax.sub(0.018).sub(h.y.negate().sub(0.012).mul(0.35)).div(0.0035)).negate()).mul(smoothstep(-0.05, -0.042, h.y)).mul(smoothstep(-0.012, -0.02, h.y)).mul(smoothstep(0.07, 0.08, h.z)).mul(0.45).mul(wc);
      // (WP-FACEFOLDS2: the frown's "11" each deepest in its middle, fading to both ends, bowed out at them: face.json frown.len, bow, w)
      const ym = (WR.y0 + WR.y1) / 2;
      const wFr = exp(sq(ax.sub(0.006).sub(sq(h.y.sub(ym)).mul(WR.bow)).div(WR.w)).negate()).add(exp(sq(ax.sub(COR.x2).sub(h.y.sub(WR.y0).mul(COR.tilt)).div(WR.w)).negate()).mul(COR.second))
        .mul(exp(sq(h.y.sub(ym).div(WR.len)).negate())).mul(smoothstep(0.08, 0.09, h.z))
        .mul(one.sub(smoothstep(WR.halfX + COR.x2 - 0.006, WR.halfX + COR.x2 - 0.002, ax))).mul(wc);
      // (WP-FACEFOLDS: the nose wrinkler's lines across the bridge's sides, face.json wrinkles.nose; WP-FACEFOLDS2: a few creases, level
      // over the bridge and curving down outwards, each its own breaks and depth; the procerus a band of the same creases)
      const qN = h.y.sub(PRO.y).add(ax.mul(ax).mul(WNO.bow)).mul(WNO.freq).add(wva).toVar('tsl_qN');
      const kN = fold(qN, float(WNO.sharp), ax.mul(WNO.freq * WNO.bow).add(WNO.freq + WK.warpRate)).mul(lenOf(qN, ax.mul(WNO.lenF))).toVar('tsl_kN');
      const wPr = one.sub(smoothstep(PRO.h / 2, PRO.h, abs(h.y.sub(PRO.y)))).mul(one.sub(smoothstep(PRO.halfX * 0.6, PRO.halfX, ax))).mul(smoothstep(0.08, 0.09, h.z)).mul(kN).mul(wc);
      const wMid = one.sub(smoothstep(FRO.mid, FRO.mid + FRO.midFade, ax));
      const wNo = kN.mul(e2(vec2(ax.sub(WNO.c[0]), h.y.sub(WNO.c[1])).div(vec2(...WNO.r)))).mul(step(WNO.z, h.z)).mul(wc);
      const lines = wFo.mul(ag.mul(0.6).add(0.4).mul(WF.rest).add(kO.mul(WO.fore ?? 0)).add(mix(wS.x, WKC.x, wMid)))
        .add(wCr.mul(ag.mul(WC.rest).add(kO.mul(WO.crow ?? 0)).mul(0.6).add(wS.y)))
        .add(wNa.mul(ag.mul(0.7).add(0.3).mul(WN.rest).add(kO.mul(WO.naso ?? 0)).mul(0.8).add(wS.z)))
        .add(wFr.mul(ag.mul(WR.rest).add(WKC.y))).add(wPr.mul(WKC.z)).add(wNo.mul(wS.w));
      // (WP-AGESKIN3: the fold's colour a little darker and its specular less (the crease's occlusion); its relief in the red's
      // normal too, as much as crease.redFollow (out.hr: tslMaterials.js puts it in n0, the GLSL's shM): without it each line's side
      // away from the light was a red stripe and the side towards it a bluish-white one)
      const wl = max(lines, 0.0), wd = lines.mul(ag.mul(W.age.deeper).add(kO.mul(WO.deeper ?? 0)).add(1)).mul(W.depth);
      sc.mulAssign(one.sub(wl.mul(W.dark)));
      oil.mulAssign(one.sub(wl.mul(WK.spec)));
      sh.subAssign(wd);
      hr.subAssign(wd.mul(WRINKLE_RED));
      // red rims (PLAN3 ET: uFL.w), the painted tear track where the tears are not simulated, the lower lid's wet rim
      const rim = exp(sq(de.sub(0.0115).div(0.0035)).negate()).mul(step(0.05, h.z));
      sc.assign(mix(sc, sc.mul(vec3(1.12, 0.7, 0.7)), FL.w.mul(0.55).mul(rim)));
      const ty = clamp(float(0.012).sub(h.y).div(0.075), 0.0, 1.0);
      const tx = ty.mul(0.014).add(0.02).add(sin(h.y.mul(110)).mul(0.0015));
      const tr = select(td(0).x.greaterThan(0.5), float(0), one.sub(smoothstep(0.001, 0.0028, abs(ax.sub(tx)))).mul(step(h.y, 0.012)).mul(one.sub(smoothstep(-0.07, -0.085, h.y))).mul(step(0.055, h.z)));
      const lw = exp(sq(de.sub(0.0105).div(0.0018)).negate()).mul(step(h.y, 0.017)).mul(step(0.06, h.z));
      const wt = FL.z.mul(max(tr.mul(one.sub(smoothstep(0.6, 1.0, ty).mul(0.6))), lw));
      sc.mulAssign(one.sub(wt.mul(0.14)));
      sr.assign(mix(sr, 0.05, wt));
      sh.addAssign(tr.mul(FL.z).mul(0.00015));
      // his tears as they run (operator/faceTears.js TEAR_GLSL: uTD, the close rung's simulation)
      If(td(0).x.greaterThan(0.5).and(h.z.greaterThan(0.02)).and(ax.lessThan(0.085)), () => {
        const nN = td(0).x, nB = td(0).y;
        const tw = float(0).toVar('tsl_tw');
        Loop({ start: 2, end: TEARS.nodes, condition: '<=' }, ({ i }) => {
          // (the GLSL's break past the trail's count)
          If(float(i).greaterThan(nN), () => {
            Break();
          });
          const bb = TD.element(i), aa = TD.element(i.sub(1));
          const ab = bb.xy.sub(aa.xy);
          const tt = clamp(dot(h.xy.sub(aa.xy), ab).div(max(dot(ab, ab), 1e-9)), 0.0, 1.0);
          const tdist = length(h.xy.sub(aa.xy).sub(ab.mul(tt)));
          const dz = abs(h.z.sub(mix(aa.z, bb.z, tt)));
          const w = mix(abs(aa.w), bb.w, tt).mul(one.sub(smoothstep(TT.width * 0.45, TT.width, tdist))).mul(one.sub(smoothstep(0.005, 0.009, dz)));
          // (and its continue on a node marked < 0)
          tw.assign(max(tw, w.mul(step(0, bb.w))));
        });
        sc.mulAssign(one.sub(tw.mul(TT.dark)));
        sr.assign(mix(sr, TT.shine, smoothstep(0, 0.35, tw)));
        sh.addAssign(tw.mul(0.00004));
        Loop({ start: 0, end: TEARS.beads }, ({ i: j }) => {
          If(float(j).greaterThanEqual(nB), () => {
            Break();
          });
          const q = TD.element(j.add(1 + TEARS.nodes));
          const rb = q.w, db = length(h.sub(q.xyz));
          const u = db.div(max(rb, 1e-9));
          const on = step(db, rb).mul(step(1e-9, rb));
          sh.addAssign(rb.mul(TB.height / TB.r).mul(sqrt(max(one.sub(u.mul(u)), 0))).mul(on));
          sr.assign(mix(sr, 0.03, one.sub(u.mul(u)).mul(on)));
          sc.mulAssign(one.sub(one.sub(u).mul(0.12).mul(on)));
        });
      });
      // freckles over the nose and the cheeks (his looks' or the make-up's amount, density, size, seed)
      const fA = max(FM.w, mk(3).w).mul(select(abs(SKM.z.sub(1)).lessThan(0.5), float(0), float(1)));
      const fz = e2(vec2(ax.sub(FR.face.c[0]), h.y.sub(FR.face.c[1])).div(vec2(...FR.face.r))).mul(step(FR.face.z, h.z));
      const fq = exp2(mk(4).y.negate()).mul(FR.freq);
      const th = float(FR.threshold[0]).sub(mk(4).x.mul(FR.threshold[1]));
      const fr = smoothstep(th, th.add(0.12), vQ(h.add(mk(4).z.mul(7)).mul(fq), fq)).mul(fz);
      sc.assign(mix(sc, sc.mul(vec3(...FR.colour)), fr.mul(0.9).add(one.sub(aF(fq)).mul(FR.far).mul(mk(4).x.mul(0.6).add(1)).mul(fz)).mul(fA)));
      // pimples and warts (the close rung, the ICT head): each a point on his head at rest, its radius signed
      If(cr.greaterThan(0).and(ict).and(abs(mk(MK_HEAD).w).greaterThan(0)), () => {
        Loop({ start: 0, end: SPOT_MAX }, ({ i }) => {
          const S = MK.element(i.add(MK_HEAD)).toVar('tsl_spot');
          // (the first empty slot the end)
          If(S.w.equal(0), () => {
            Break();
          });
          const r = abs(S.w), q = h.sub(S.xyz);
          const d2 = dot(q, q).div(max(r.mul(r), 1e-12));
          const pim = step(0, S.w).mul(step(d2, PI.halo * PI.halo));
          const dm = max(0, one.sub(d2));
          sc.assign(mix(sc, sc.mul(vec3(...PI.tint)), exp(d2.mul(-3 / (PI.halo * PI.halo))).mul(PI.red).mul(pim)));
          sh.addAssign(r.mul(dm).mul(dm).mul(PI.height).mul(pim));
          sr.assign(mix(sr, PI.rough, dm.mul(pim)));
          sc.assign(mix(sc, lin3(PI.head.colour), one.sub(smoothstep(0, 0.3, d2)).mul(0.85).mul(pim).mul(step(h31(S.xyz.mul(997)), PI.head.share))));
          const wart = step(S.w, 0).mul(step(d2, 1));
          const wd = one.sub(smoothstep(0.6, 1.0, sqrt(d2))).mul(wart);
          const bu = vn(h.mul(WA.rough.freq).add(S.xyz.mul(311)));
          sh.addAssign(r.mul(wd).mul(bu.mul(WA.rough.amount).add(1 - WA.rough.amount)).mul(WA.height));
          sc.assign(mix(sc, sc.mul(mix(vec3(1), vec3(...WA.colour), mk(4).w)).mul(bu.mul(0.2).add(0.9)), wd.mul(0.9)));
          sr.assign(mix(sr, WA.roughness, wd));
        });
      });
      // the face's scars and moles (FEAT-368, FEAT-291; faceMakeup.js mkScars: the same rung and head, the uMK slots from MK_SCAR,
      // three a scar: [a, w], [c, age], [b, raise]; age > 1 a mole): WP-GPUMARKS
      If(cr.greaterThan(0).and(ict).and(abs(mk(MK_SCAR).w).greaterThan(0)), () => {
        Loop({ start: 0, end: SCAR_MAX }, ({ i }) => {
          const A = MK.element(i.mul(3).add(MK_SCAR)).toVar('tsl_scar');
          // (the first empty slot the end)
          If(A.w.equal(0), () => {
            Break();
          });
          const C = MK.element(i.mul(3).add(MK_SCAR + 1)), B = MK.element(i.mul(3).add(MK_SCAR + 2));
          const a = A.xyz, c = C.xyz, ac = c.sub(a), cb = B.xyz.sub(c);
          If(C.w.greaterThan(1), () => {
            // a mole: a round brown spot, raised on some
            const x = length(h.sub(c)).div(A.w);
            const { m, color } = moleColour(sc, C.w, x);
            sc.assign(color);
            sh.addAssign(A.w.mul(MO.raise).mul(B.w).mul(m).mul(one.sub(x.mul(x))));
            sr.assign(mix(sr, MO.rough, m));
          }).Else(() => {
            // a scar: a line along its ends and middle, narrowing at its ends; fresh red and raised .. old pale silver and sunken
            const t1 = clamp(dot(h.sub(a), ac).div(max(dot(ac, ac), 1e-10)), 0.0, 1.0), t2 = clamp(dot(h.sub(c), cb).div(max(dot(cb, cb), 1e-10)), 0.0, 1.0);
            const d1 = length(h.sub(a).sub(ac.mul(t1))), d2 = length(h.sub(c).sub(cb.mul(t2)));
            const d = min(d1, d2), s = select(d1.lessThan(d2), t1.mul(0.5), t2.mul(0.5).add(0.5));
            const w = A.w.mul(smoothstep(0, SCAR_TAPER, min(s, one.sub(s))).mul(SN.width[1]).add(SN.width[0]));
            const x = d.div(w);
            // (its colour: scarColour, the node test's; test/webgpuLook.test.js holds it to the GLSL's)
            const S = scarColour(sc, C.w, x), ag = S.ag, core = S.core;
            const col = S.col.toVar('tsl_scarC');
            sc.assign(S.halo(sc));
            sc.assign(S.cover(sc, col));
            sh.addAssign(A.w.mul(mix(FS.relief.raise, -FS.relief.dent, ag)).mul(core).mul(one.sub(x.mul(x))));
            sr.assign(mix(sr, mix(FS.rough.fresh, FS.rough.old, ag), core));
          });
        });
      });
    });
    // the inner corner (eyeShade.js eyCorner: caruncle, plica, the wet margin round the eye; tiredness and crying redden them)
    If(A6.y.greaterThan(0.5).and(ict).and(is(1).or(is(21))), () => {
      const q = vec3(ax, h.y, h.z);
      const ell = (R) => {
        const d = q.sub(vec3(...R.c)).div(vec3(...R.r));
        return exp(dot(d, d).mul(-2));
      };
      const wc = ell(IC.caruncle), wp = ell(IC.plica);
      const dm = length(q.sub(vec3(...IC.margin.eye))).sub(IC.margin.r).div(IC.margin.width);
      const wm = exp(dm.mul(dm).negate()).mul(smoothstep(IC.margin.z - 0.002, IC.margin.z + 0.002, q.z));
      sc.assign(mix(sc, vec3(...linHex(IC.caruncle.color)).mul(vn(q.mul(2600)).mul(0.24).add(0.88)), wc.mul(IC.caruncle.mix)));
      sr.assign(mix(sr, IC.caruncle.rough, wc));
      sc.assign(mix(sc, vec3(...linHex(IC.plica.color)), wp.mul(IC.plica.mix)));
      sr.assign(mix(sr, IC.plica.rough, wp));
      sc.assign(mix(sc, vec3(...linHex(IC.margin.color)), wm.mul(IC.margin.mix)));
      sr.assign(mix(sr, IC.margin.rough, wm));
      const rr = clamp(EYP.y.mul(T.rim).add(EYP.z), 0.0, 1.0).mul(max(wm, max(wc, wp)));
      sc.assign(mix(sc, sc.mul(vec3(...T.rimTint)), rr));
      sh.mulAssign(one.sub(wc));
    });

    /* the eyeball (garment.js eyeSurf, skinA6.js a6EyeUV and a6EyeAfter, eyeShade.js eyAfter) */
    If(is(23), () => {
      // the iris seen through the cornea (eyeShade 2)
      const r0 = length(vUV).div(EY.iris);
      const m0 = one.sub(smoothstep(1.0, 1.12, r0));
      const dp2p = cross(dp2, Nv), dp1p = cross(Nv, dp1);
      const det = dot(dp1, dp2p);
      const Tu = dp2p.mul(du1.x).add(dp1p.mul(du2.x)), Tv = dp2p.mul(du1.y).add(dp1p.mul(du2.y));
      const Rr = refract(V.negate(), Nv, 1 / EY.ior);
      const off = Rr.mul(max(0, one.sub(r0.mul(r0))).mul(EY.depth).div(max(dot(Rr, Nv).negate(), 0.25)));
      const dUv = clamp(vec2(dot(Tu, off), dot(Tv, off)).div(select(abs(det).greaterThan(1e-20), det, float(1))), -0.25, 0.25);
      const on = step(1.5, A6.y).mul(step(1e-20, abs(det)));
      const eUV = vUV.add(dUv.mul(m0).mul(on));
      // (WP-EYES2: the iris's outward way here for the key light's caustic, skinA6.js a6EyeUV's eyT; 0 off the iris or below eyeShade 2)
      const eyT = Tu.mul(vUV.x).add(Tv.mul(vUV.y)).div(select(abs(det).greaterThan(1e-20), det, float(1))).mul(on).mul(step(r0, 1.12));
      const er = length(eUV).toVar('tsl_er'), an = atan(eUV.y, eUV.x);
      const IR = EY.iris;
      const pupK = select(EYP.x.greaterThan(0), EYP.x.div(EYES.pupil.base), float(1));
      const pr = clamp(fx(1).x.mul(0.45).add(1).mul(pupK).mul(0.145), 0.07, 0.34);
      const tI = clamp(er.sub(pr).div(float(IR).sub(pr)), 0.0, 1.0);
      const dd = aF(2200), d2 = aF(5000);
      const ic = select(fx(0).w.greaterThan(0.5), fx(0).xyz, irisOfSeed(FACE2.w));
      const fib = mix(0.5, vn(vec3(an.mul(15), er.mul(4), 1)), dd).mul(0.6).add(mix(0.5, vn(vec3(an.mul(44), er.mul(9), 4)), d2).mul(0.4));
      const crypt = dd.mul(smoothstep(0.62, 0.8, vn(vec3(an.mul(9), tI.mul(7), 8)))).mul(one.sub(smoothstep(0.55, 0.8, tI))).mul(smoothstep(0.25, 0.4, tI));
      let c = ic.mul(fib.mul(0.75).add(0.55));
      c = mix(c, ic.mul(1.45).add(vec3(0.03, 0.02, 0)), exp(sq(tI.sub(0.33).div(0.07)).negate()).mul(0.45).mul(dd).add(exp(sq(tI.sub(0.33).div(0.12)).negate()).mul(0.15)));
      c = mix(c, ic.mul(vec3(1.25, 1, 0.55)).add(lin3([0.25, 0.16, 0.04]).mul(0.3)), one.sub(smoothstep(0, 0.3, tI)).mul(0.4));
      c = c.mul(one.sub(crypt.mul(0.5)));
      const eyF = fib.sub(crypt.mul(0.5)); // (WP-EYES2: the fibres' height, for the caustic)
      c = c.mul(one.sub(max(fx(1).w.add(0.4), 0).mul(0.45).add(0.3).mul(smoothstep(0.72, 1.0, tI))));
      let scl = mix(mix(lin3([0.86, 0.83, 0.79]), lin3([0.82, 0.74, 0.5]), fx(1).y), lin3([0.8, 0.62, 0.58]), smoothstep(0.75, 1.0, er).mul(0.4));
      // the veins: the sculpt's bloodshot or tiredness's (eyeShade.js eyRed)
      const red = max(fx(1).z, EYP.y.mul(T.veins));
      // (WP-EYES2: on the close eye the veins under the surface: wider, fainter; eyes.json key.scatter)
      const close = A6.y.greaterThan(1.5), KS = EYES.key.scatter, KR = EYES.key.ruff;
      const vein = smoothstep(0.45, 0.95, er).mul(one.sub(smoothstep(0, red.mul(T.veinWidth).add(0.06).mul(select(close, float(KS.veinSoft), float(1))), abs(vn(vec3(an.mul(11), er.mul(5), 9)).sub(0.5)))))
        .mul(mix(0.5, 1.0, smoothstep(0.4, 0.6, vn(vec3(an.mul(5), er.mul(3), 5)))));
      scl = mix(scl, lin3([0.72, 0.2, 0.18]), vein.mul(red.mul(0.88).add(0.12)).mul(0.85).mul(mix(0.4, 1.0, dd)).mul(select(close, float(KS.veinFade), float(1))));
      let e = mix(scl, c, one.sub(smoothstep(IR - 0.02, IR + 0.015, er)));
      e = e.mul(one.sub(one.sub(smoothstep(0, 0.035, abs(er.sub(IR)))).mul(0.35)));
      // (WP-EYES2: the pupil's dark ruff on the close eye)
      e = e.mul(one.sub(exp(sq(er.sub(pr).sub(KR.at).div(KR.width)).negate()).mul(dd).mul(step(1.5, A6.y)).mul(KR.dark)));
      e = mix(e, vec3(0.004), one.sub(smoothstep(pr.sub(0.025), pr.add(0.02), er)));
      sc.assign(e);
      sr.assign(0.06);
      sm.assign(0);
      sh.assign(0);
      // the limbal ring by the view's angle, the cornea's gloss (eyeShade 1)
      const a6 = step(0.5, A6.y);
      const nv = clamp(dot(Nv, V), 0.0, 1.0);
      const lr = er.sub(EY.iris).div(EY.limbalWidth);
      sc.mulAssign(one.sub(exp(lr.mul(lr).negate()).mul(EY.limbal).mul(one.sub(nv).mul(0.45).add(0.55)).mul(a6)));
      // the white reddened (tiredness, crying), the tear film's gloss (eyeShade.js eyAfter; the probe's mirrored scene left)
      const rd = clamp(EYP.y.mul(T.white).add(EYP.z), 0.0, 1.0);
      sc.assign(mix(sc, sc.mul(vec3(...T.whiteTint)), rd.mul(0.7).mul(smoothstep(IR, 0.9, er))));
      // (WP-EYES2, eyeShade.js eyAfter: the close eye's white greyer toward the limbus; the key light: the white's scattering, the iris's caustic)
      If(close, () => {
        sc.mulAssign(select(er.greaterThan(IR), mix(vec3(...KS.limbus), vec3(1), smoothstep(IR, IR * KS.limbusWidth, er)), vec3(1)));
        const kl = eyeKeyNode(Nv, eyT, er.div(IR), eyF, EYK, EYC);
        em.addAssign(sc.mul(kl.add));
        sc.mulAssign(one.sub(kl.dark));
      });
      const onC = one.sub(smoothstep(IR, IR * 1.15, er));
      sr.assign(mix(sr, mix(RF.tearFilm.sclera, RF.tearFilm.cornea, onC), a6));
      // red eyes (PLAN3 ET), tears' wetter film
      sc.assign(mix(sc, sc.mul(vec3(1.3, 0.5, 0.46)), FL.w.mul(0.7).mul(smoothstep(0.42, 0.9, er))));
      // (FEAT-460, WP-SIGHT: operator/eyeShade.js EYE_SIGHT_GLSL) the arcus's grey-white ring inside the iris's edge (uEyP.w's
      // fraction, the close level only); each eye's state (uFM.x his left, uFM.y his right): up to 1 the lens's haze over the
      // pupil spreading over the iris (1 the clouded blind eye's milky white-grey), 2 a scarred blind eye, dull and grey
      const AR = SG.arcus, HR = SG.hazeR;
      const arc = exp(sq(er.sub(AR.r).div(AR.width)).negate()).mul(fract(EYP.w));
      sc.assign(mix(sc, vec3(...linHex(AR.color).map((c) => +c.toFixed(3))), arc));
      const bs = select(h.x.greaterThan(0), FM.x, FM.y);
      const haze = one.sub(smoothstep(HR[0], HR[0] + HR[2], er.sub(bs.mul(HR[1])))).mul(bs).mul(0.95);
      const milky = mix(sc, lin3([0.78, 0.8, 0.83]).mul(vn(vec3(vUV.mul(30), 1)).mul(0.12).add(0.9)), haze);
      const scar = mix(sc, lin3([0.62, 0.58, 0.57]).mul(vn(vec3(vUV.mul(24), 2)).mul(0.15).add(0.9)), 0.95);
      sc.assign(select(bs.greaterThan(1.5), scar, milky));
      sr.assign(mix(sr, 0.02, FL.z));
    });

    /* the teeth's strip (id 22: the ICT head's teeth by its slots), their shade by the slider (FEAT-349) */
    If(is(22).and(vUV.x.lessThanEqual(1.5)), () => {
      const ta = vUV.y.mul(4.5), tf = fract(ta), db = min(tf, one.sub(tf));
      // (FEAT-376, WP-TEETH4: the ICT head's molars a band past the ten keep the end slot's shade, not its missing or gold)
      const { gold, gone } = teethStripMarks(vUV.x, vUV.y, fx(12).w, fx(7).x);
      let tc = teethShade(fx(6).y).mul(vA(p, 3000).mul(0.1).add(0.92));
      tc = mix(tc, lin3([0.83, 0.63, 0.26]), gold);
      let s2 = tc.mul(one.sub(one.sub(smoothstep(0, 0.07, db)).mul(0.45)));
      const gp = fx(6).w.mul(0.13);
      s2 = mix(s2, vec3(0.012, 0.003, 0.003), one.sub(smoothstep(gp, gp.add(0.05), db)).mul(step(1e-6, gp)));
      s2 = mix(s2, vec3(0.012, 0.003, 0.003), gone);
      const gd = gold.mul(one.sub(gone));
      sc.assign(s2);
      sr.assign(mix(0.22, 0.3, gd));
      sm.assign(gd.mul(0.85));
      sh.assign(0);
    });

    /* the mouth's inside (id 21; garment.js MOUTH_IN), its floor; the tongue (WP-MOUTHGPU2: it was left, the stand-in's near-black red) */
    If(is(21), () => {
      const M = MOUTH_IN;
      const tg = one.sub(smoothstep(-0.6, -0.15, vUV.y));
      const fd = smoothstep(M.z[0], M.z[1], h.z);
      const mc = lin3(M.rgb);
      sc.assign(mc.mul(mix(M.back, M.front, fd)).mul(mix(1, M.floor, tg)));
      sr.assign(0.55);
      sm.assign(0);
      em.assign(mc.mul(M.em).mul(fd));
      // the tongue (faceRig.js addTongue, ictHead.js ictTongue: aUV.y 3 + v its top, 5 + v its underside): wet, darker towards its
      // root, its underside darker; its set's colour and wetness (uTE[37]: people/body/tongueSet.js packTongue; 0 a human's)
      If(vUV.y.greaterThan(2.5), () => {
        const TG = FACE_GLSL_NUMBERS.tongue, TS = U4At('uTE', TG.slot);
        const under = vUV.y.greaterThan(4.5);
        const tv = select(under, vUV.y.sub(5), vUV.y.sub(3));
        const ts = TS.x.greaterThan(0);
        const base = pow(select(ts, rgb24(TS.x), vec3(...TG.rgb)), vec3(2.2));
        sc.assign(base.mul(vn(p.mul(TG.noise)).mul(TG.vary).add(TG.mean)).mul(mix(TG.root, 1, smoothstep(0, TG.tip, tv))).mul(select(under, float(TG.under), one)));
        sr.assign(select(ts, float(TG.setRough[0]).sub(TS.y.mul(TG.setRough[1])), float(TG.rough)));
      });
    });

    /* mascara on the ICT head's lash cards (id 19, aUV.y 1: faceMakeup.js MK_LASH_ICT) */
    If(is(19).and(ict).and(vUV.y.greaterThan(0.999)), () => {
      sc.assign(mix(sc, lin3(MA.colour), mk(0).x.mul(MA.darken)));
      sr.assign(mix(sr, MA.rough, mk(0).x));
    });

    out.color.assign(sc);
    out.rough.assign(sr);
    out.metal.assign(sm);
    out.h.assign(sh);
    out.em.assign(em);
    out.oil.assign(oil);
    out.hr.assign(hr);
    return sc;
  });
  return { ...out, run };
}
