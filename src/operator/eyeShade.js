/**
 * The eyes' shading (FEAT-348, WP-EYES2) on the operator's one program, spliced as operator/skinA6.js splices A6 (each
 * anchor checked: test/eyes2.test.js): no new material, no new program per figure, its numbers src/files/rules/eyes.json.
 *
 *  - each eye its own aim over the shared gaze (uEyA: the vergence toward what he looks at, a lazy eye's offset): the
 *    eyeball turned so in the vertex shader (operator/faceRig.js FACE_VERT) and the lids' shade on it (garment.js id 23);
 *  - the pupil by the light and the focus (uEyP.x mm: operator/eyeLife.js), the sculpt's pupil slider over it;
 *  - tiredness (uEyP.y) and crying's red (uEyP.z): the white reddened toward its edge, the bloodshot veins drawn, the lid
 *    margins and the inner corner reddened;
 *  - the cornea's wet tear film (its roughness) and, on the tiers eyes.json reflect.probe lists, the scene round the camera
 *    (render/reflections.js's cube probe, uEyeEnv) mirrored on it in place of the sky's map (uEyP.w on);
 *  - the inner corner (the caruncle, the plica, the wet lid margin) on the ICT head: its own pink, moist, glossy look;
 *  - the iris by seed from eyes.json's palette (brown to blue, green, hazel, grey), the editor's colour over it;
 *  - (FEAT-460, WP-SIGHT) his sight's look on the close eyeball (EYE_SIGHT_GLSL, garment.js's id 23): the lens's haze over the
 *    pupil spreading over the iris (uFM.x, uFM.y: operator/faceAnim.js eyesM), the arcus's grey-white ring inside the iris's
 *    edge (uEyP.w's fraction: operator/eyeLife.js), numbers src/files/rules/eyeSight.json.
 *
 *   eyeUniforms()           → { uEyA, uEyP, uEyeEnv } for a material (uEyeEnv shared)
 *   EYE_ENV                 the probe's cube map, shared (operator/eyeAim.js bindEyeProbe)
 *   EYE_* GLSL              the chunks; EYE_SPLICES { fn, frag } after A6's; EYE_MH the MakeHuman eye's
 *   EYE_SIGHT_GLSL          (FEAT-460) the haze, a blind eye and the arcus on the eyeball (garment.js, id 23: er, hl, vUV in scope)
 *   EYE_KEY_GLSL            (WP-EYES2, FEAT-494) eyKeySh() (the key's shadow at the point: WP-FACELIGHT's hook) and eyKeyL(): the
 *                           key light on the ball, the sclera's scattering and the iris's caustic; the figure's eye and MakeHuman's
 *   EYE_KEY_SHADOW_HOOK     the hook's text as written (1), for a splice that replaces it
 *   scleraScatter, irisCaustic, lidBand, lashShadow  the same models in JS (pure: the tests)
 *
 * (WP-EYES2, FEAT-494 point 6) the key light (uEyK its world direction and its elevation over his head, uEyC its colour ×
 * intensity / pi × its visibility at his face and its share of his eyes' light; operator/eyeAim.js) on the close eye, by the
 * tier (eyes.json key.tiers: uEyC 0 off): the sclera's soft subsurface look (a wrapped diffuse's extra, warm pink), the white
 * greyer toward the limbus, its veins softer; the cornea's caustic on the iris (a bright crescent on the side away from the
 * light, the near side darker, the fibres catching it); the upper lashes' fine shadow under the lid's edge, the lid's band
 * wider as it closes; the pupil's dark ruff.
 */
import EYES from '../files/rules/eyes.json' with { type: 'json' };
import SKIN from '../files/rules/skin.json' with { type: 'json' };
import SIGHT from '../files/rules/eyeSight.json' with { type: 'json' };
import { notFar } from '../render/shaderPatch.js';

// (short literals, WP-AGESKIN2: no leading 0, no trailing zeros, '1.' not '1.0': the figure's program at its size budget, test/bodyFix.test.js)
const f = (v) => {
  const s = (+v).toFixed(6).replace(/0+$/, '').replace(/^(-?)0\./, '$1.');
  return s === '.' || s === '-.' ? '0.' : s;
};
const v3 = (a) => `vec3(${a.map(f).join(',')})`;
const lin1 = (c) => Math.pow(c, 2.2);
/** sRGB hex → the shader's linear (its lin(): pow 2.2). */
export const linHex = (hex) => {
  const v = parseInt(String(hex).replace('#', ''), 16);
  return [16, 8, 0].map((b) => lin1(((v >> b) & 255) / 255));
};

/** The probe's cube map (render/reflections.js's), shared by every figure; null: three's empty cube. */
export const EYE_ENV = { value: null };
/** A material's eye uniforms: uEyA, uEyP its own (operator/eyeAim.js binds the figure's EyeLife arrays), uEyeEnv shared. */
export function eyeUniforms() {
  return { uEyA: { value: [0, 0, 0, 0] }, uEyP: { value: [EYES.pupil.base, 0, 0, 0] }, uEyeEnv: EYE_ENV, uEyK: { value: [0, 1, 0, 0] }, uEyC: { value: [0, 0, 0, 0] } };
}
export const EYE_UNIFORM_NAMES = ['uEyA', 'uEyP', 'uEyeEnv', 'uEyK', 'uEyC'];

/** (vertex, the common section) */
export const EYE_VERT_DECL = 'uniform vec4 uEyA;';
/** (fragment, the common section) */
export const EYE_FRAG_DECL = 'uniform vec4 uEyA;uniform vec4 uEyP;uniform samplerCube uEyeEnv;uniform vec4 uEyK;uniform vec4 uEyC;float eySpO=1.;vec3 eyT=vec3(0.);float eyF=.5;';

const IR = SKIN.eye.iris, T = EYES.tired, RF = EYES.reflect, IC = EYES.innerCorner;
/** The seed's palette as the shader picks it: an if-chain over the bins' cumulative weights. */
function irisGlsl() {
  const S = EYES.iris.seed;
  let acc = 0;
  const parts = S.map((b, i) => {
    const a = acc;
    acc += b.w;
    const c = v3(linHex(b.color));
    return i < S.length - 1 ? `if(w<${f(acc)}){a=${f(a)};b=${f(acc)};c=${c};}` : `{a=${f(a)};b=1.;c=${c};}`;
  });
  return `vec3 eyIris(float w){float a,b;vec3 c;${parts.join('else ')}
 float t=clamp((w-a)/max(b-a,1e-4),0.,1.);return c*(1.+${f(EYES.iris.vary)}*(t*2.-1.));}`;
}
const K = EYES.key, KS = K.scatter, KC = K.caustic, KL = K.lash, KR = K.ruff;
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const sm = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** (WP-EYES2) the sclera's scattering at N.L: the wrapped diffuse's extra over N.L × its colour × amount (rgb, × the albedo × the light). */
export function scleraScatter(nl, S = KS) {
  const e = clamp01((nl + S.wrap) / (1 + S.wrap)) - Math.max(nl, 0);
  return S.color.map((c) => c * S.amount * e);
}
/**
 * (WP-EYES2) the iris's caustic: far 1 on the iris's side away from the light .. -1 toward it, r the iris's radius 0..1, s the
 * light's sine to the normal (1 grazing), nl N.L, F the fibres' height (.5 flat). → { bright (× the albedo × the light, added),
 * dark (the albedo × 1 - dark) } as eyKeyL draws them (the key's share 1).
 */
export function irisCaustic(far, r, s, nl, F = 0.5, C = KC) {
  const g = sm(C.grazing[0], C.grazing[1], s) * sm(C.enter[0], C.enter[1], nl) * sm(C.ring[0], C.ring[1], r) * (1 - sm(1, 1.1, r));
  const p = C.spread[0] + (C.spread[1] - C.spread[0]) * s;
  return { bright: g * Math.pow(Math.max(far, 0), p) * C.gain * (1 + C.fibres * (F - 0.5)), dark: g * Math.max(-far, 0) * C.dark };
}
/** (WP-EYES2) the shade's band under the upper lid (rad below its edge) by the lid's closing ld (faceRig's: 0 open, 1 shut; below 0 wide). */
export const lidBand = (ld, L = K.lid) => 0.22 * (1 + L.widen * clamp01(ld));
/** (WP-EYES2) the lashes' shadow (the albedo × 1 - this, before its stripes) at below rad under the lid's edge, the key at elev (uEyK.w). */
export const lashShadow = (below, elev, L = KL) => L.dark * Math.min(3 * elev, 1) * Math.exp(-(((below - L.drop * (1 - elev)) / L.width) ** 2));

/** (WP-EYES2) the hook: the key light's shadow at the point, 1 (WP-FACELIGHT's close shadow map replaces this text). */
export const EYE_KEY_SHADOW_HOOK = 'float eyKeySh(){return 1.;}';
/** (WP-EYES2) the key light on the ball: the figure's eye (eyAfter) and MakeHuman's (skinA6.js mhEyeShader). uEyK, uEyC, viewMatrix. */
export const EYE_KEY_GLSL = `
// (WP-EYES2, FEAT-494) the key light's shadow at this point (vViewPosition): 1; WP-FACELIGHT's close shadow map in its place
${EYE_KEY_SHADOW_HOOK}
// (WP-EYES2) the key light on the ball (N the view-space normal, T the iris's outward way there (any length; 0 off it), r the
// radius in the iris's (1 its edge), F the fibres' height (.5 flat)): rgb × the albedo added as light (the white's scattering,
// the iris's caustic crescent on the side away from the light), a: the albedo × 1 - a (the caustic's near side). uEyC.w 0: off
vec4 eyKeyL(vec3 N,vec3 T,float r,float F){if(uEyC.w<=0.)return vec4(0.);
 vec3 L=normalize((viewMatrix*vec4(uEyK.xyz,0.)).xyz),Lt=L-N*dot(N,L);float nl=dot(N,L),s=length(Lt),k=eyKeySh(),ws=smoothstep(1.,1.1,r);
 float g=smoothstep(${f(KC.grazing[0])},${f(KC.grazing[1])},s)*smoothstep(${f(KC.enter[0])},${f(KC.enter[1])},nl)*smoothstep(${f(KC.ring[0])},${f(KC.ring[1])},r)*(1.-ws),fa=-dot(T,Lt)/max(length(T)*s,1e-6);
 return vec4(uEyC.rgb*k*(${v3(KS.color.map((c) => c * KS.amount))}*(clamp((nl+${f(KS.wrap)})/${f(1 + KS.wrap)},0.,1.)-max(nl,0.))*ws+g*pow(max(fa,0.),mix(${f(KC.spread[0])},${f(KC.spread[1])},s))*${f(KC.gain)}*(1.+${f(KC.fibres)}*(F-.5))),g*max(-fa,0.)*${f(KC.dark)}*uEyC.w*k);}`;
const ell = (k, R) => `vec3 d${k}=(q-${v3(R.c)})/${v3(R.r)};float w${k}=exp(-2.*dot(d${k},d${k}));`;

/** (fragment, after A6's functions: uFX, uFace2, sc, sr, sh, sEm, sSheen, sSpO, a6N, uA6 in scope) */
export const EYE_FRAG_FN = `${EYE_KEY_GLSL}
// (FEAT-348) the seed's iris: eyes.json's palette by weight (brown first), a little lighter or darker within its bin
${irisGlsl()}
// (FEAT-348) the pupil's scale by the light and the focus (uEyP.x mm; 0: not driven), the bloodshot amount (the sculpt's, tiredness's)
float eyPupilK(){return uEyP.x>0.?uEyP.x/${f(EYES.pupil.base)}:1.;}
float eyRed(){return max(uFX[1].z,uEyP.y*${f(T.veins)});}
// (FEAT-348) after the eyeball's surface: the white reddened (tiredness, crying), the tear film's gloss, and on high and
// ultra the scene round the camera mirrored on the cornea (the probe) in place of the sky's map
void eyAfter(float er){
 float wh=smoothstep(${f(IR)},.9,er),rd=clamp(uEyP.y*${f(T.white)}+uEyP.z,0.,1.);sc=mix(sc,sc*${v3(T.whiteTint)},rd*.7*wh);
 if(uA6.y<.5)return;
 // (WP-EYES2) the close eye: the white greyer toward the limbus; the key light (the white's scattering, the iris's caustic)
 // (WP-MAINMERGE: not on the far program, OP_FAR: the eye a pixel or two there, as the iris's refraction, skinA6.js a6EyeUV)
 ${notFar(`if(uA6.y>1.5){if(er>${f(IR)})sc*=mix(${v3(KS.limbus)},vec3(1.),smoothstep(${f(IR)},${f(IR * KS.limbusWidth)},er));vec4 e=eyKeyL(a6N,eyT,er/${f(IR)},eyF);sEm+=sc*e.rgb;sc*=1.-e.a;}`)}
 float onC=1.-smoothstep(${f(IR)},${f(IR * 1.15)},er);sr=mix(${f(RF.tearFilm.sclera)},${f(RF.tearFilm.cornea)},onC);
 if(uA6.y>1.5&&uEyP.w>=1.){vec3 V=normalize(vViewPosition);vec3 Rw=normalize((vec4(reflect(-V,a6N),0.)*viewMatrix).xyz);
  float nv=clamp(dot(a6N,V),0.,1.),F=${f(RF.probe.f0)}+${f(1 - RF.probe.f0)}*pow(1.-nv,5.),k=mix(${f(RF.probe.sclera)},1.,onC);
  sEm+=textureLod(uEyeEnv,Rw,0.).rgb*F*${f(RF.probe.strength)}*k;eySpO=1.-k;sSpO*=eySpO;}}
// (FEAT-348) the inner corner on the ICT head (head-local h): the caruncle and the plica, pink, moist, a little glossy; the
// wet lid margin round the eye; reddened by tiredness and crying
void eyCorner(vec3 h){vec3 q=vec3(abs(h.x),h.y,h.z);${ell('c', IC.caruncle)}${ell('p', IC.plica)}float de=length(q-${v3(IC.margin.eye)}),dm=(de-${f(IC.margin.r)})/${f(IC.margin.width)};float wm=exp(-dm*dm)*smoothstep(${f(IC.margin.z - 0.002)},${f(IC.margin.z + 0.002)},q.z);
 if(wc+wp+wm<.01)return;
 sc=mix(sc,${v3(linHex(IC.caruncle.color))}*(.88+.24*vn(q*2600.)),wc*${f(IC.caruncle.mix)});sr=mix(sr,${f(IC.caruncle.rough)},wc);sc=mix(sc,${v3(linHex(IC.plica.color))},wp*${f(IC.plica.mix)});sr=mix(sr,${f(IC.plica.rough)},wp);sc=mix(sc,${v3(linHex(IC.margin.color))},wm*${f(IC.margin.mix)});sr=mix(sr,${f(IC.margin.rough)},wm);
 float rr=clamp(uEyP.y*${f(T.rim)}+uEyP.z,0.,1.)*max(wm,max(wc,wp));sc=mix(sc,sc*${v3(T.rimTint)},rr);float wet=max(wc,max(wp,wm));sSheen*=1.-wet;sh*=1.-wc;}
`;

/** The splices: [anchor, replacement] per chunk (after A6's); each anchor must be found exactly once. */
export const EYE_SPLICES = {
  fn: [
    // the iris by seed from the palette
    [
      'vec3 irisC(){return uFX[0].w>.5?uFX[0].rgb:mix(mix(lin(vec3(.2,.12,.06)),lin(vec3(.36,.36,.2)),smoothstep(0.,.5,uFace2.w)),lin(vec3(.32,.46,.62)),smoothstep(.5,1.,uFace2.w));}',
      'vec3 irisC(){return uFX[0].w>.5?uFX[0].rgb:eyIris(uFace2.w);}',
    ],
    // the pupil by the light (the close eye; the painted far one)
    ['float pr=clamp(.145*(1.+.45*uFX[1].x),.07,.3);', 'float pr=clamp(.145*eyPupilK()*(1.+.45*uFX[1].x),.07,.34);'],
    ['float pp=.4*(1.+.45*uFX[1].x);', 'float pp=.4*eyPupilK()*(1.+.45*uFX[1].x);'],
    // the veins: the sculpt's bloodshot or tiredness's
    // (WP-EYES2: on the close eye the veins under the surface: wider, fainter)
    ['.06+.05*uFX[1].z', `(.06+${f(T.veinWidth)}*eyRed())*(uA6.y>1.5?${f(KS.veinSoft)}:1.)`],
    ['vein*(.12+.88*uFX[1].z)', `vein*(.12+.88*eyRed())*(uA6.y>1.5?${f(KS.veinFade)}:1.)`],
    // (WP-EYES2) the fibres' height for the caustic (eyF); the pupil's dark ruff on the close eye
    ['c*=1.-.5*crypt;', 'c*=1.-.5*crypt;eyF=fib-.5*crypt;'],
    ['sc=mix(sc,vec3(.004),1.-smS(pr-.025,pr+.02,er));', `sc*=1.-${f(KR.dark)}*dd*step(1.5,uA6.y)*exp(-sq((er-pr-${f(KR.at)})/${f(KR.width)}));sc=mix(sc,vec3(.004),1.-smS(pr-.025,pr+.02,er));`],
    // after the eyeball's surface (A6's a6EyeAfter first)
    ['a6EyeAfter(er);\n}', 'a6EyeAfter(er);\n eyAfter(er);\n}'],
  ],
  frag: [
    // each eye's own aim in the lids' shade on the ball (as the vertex shader turns it)
    ['float cp=cos(uFG.y),sp=sin(uFG.y),cy=cos(uFG.x),sy=sin(uFG.x);float y1=q.y*cp', 'vec2 eg=uFG.xy+(fsx>0.?uEyA.xy:uEyA.zw);float cp=cos(eg.y),sp=sin(eg.y),cy=cos(eg.x),sy=sin(eg.x);float y1=q.y*cp'],
    // the cornea's mirrored scene under the lids: none
    // (WP-EYES2: the band under the upper lid wider as it closes; the lashes' fine shadow under its edge when the key is above)
    ['sc*=mix(.28,1.,smoothstep(0.,.22,ed-ph))', `float lb=.22*(1.+${f(K.lid.widen)}*clamp(ld,0.,1.));sEm*=smoothstep(0.,lb,ed-ph)*smoothstep(0.,.12,ph-lo);sc*=mix(.28,1.,smoothstep(0.,lb,ed-ph))*(1.-${f(KL.dark)}*min(uEyK.w*3.,1.)*uEyC.w*eyKeySh()*exp(-sq((ed-ph-${f(KL.drop)}*(1.-uEyK.w))/${f(KL.width)}))*(.6+.4*sin(u*${f(KL.freq)})))`],
    ['*step(1.5,uA6.y));', '*step(1.5,uA6.y))*eySpO;sEm*=oc*oc;'],
    // the inner corner on the ICT head's skin and its eye sockets, last
    ['sr=mix(.5,sr,hm);sSheen*=hm;}', 'sr=mix(.5,sr,hm);sSheen*=hm;}\n if(uA6.y>.5&&vG.x>3.1&&vG.x<3.5&&(id==1||id==21))eyCorner(headL(p));'],
  ],
};

const SL = SIGHT.look, HR = SL.hazeR, AR = SL.arcus;
/**
 * (FEAT-460, WP-SIGHT) his sight on the close eyeball (garment.js's id 23, after the red eyes: er the ball's uv radius, hl
 * head-local, vUV): the arcus, a grey-white ring just inside the iris's edge (uEyP.w's fraction: operator/eyeLife.js, the
 * close level only); each eye's state (uFM.x his left, uFM.y his right: operator/faceAnim.js eyesM): 2 a scarred blind eye,
 * dull and grey all over; up to 1 the lens's haze, milky over the pupil and spreading over the iris as it thickens (its edge
 * at hazeR from + by x haze), 1 the clouded blind eye (the milky white-grey over the iris and pupil, as before).
 */
export const EYE_SIGHT_GLSL = `sc=mix(sc,${v3(linHex(AR.color).map((c) => +c.toFixed(3)))},fract(uEyP.w)*exp(-sq((er-${f(AR.r)})/${f(AR.width)})));float bs=hl.x>0.?uFM.x:uFM.y;sc=bs>1.5?mix(sc,lin(vec3(.62,.58,.57))*(.9+.15*vn(vec3(vUV*24.,2.))),.95):mix(sc,lin(vec3(.78,.8,.83))*(.9+.12*vn(vec3(vUV*30.,1.))),(1.-smS(${f(HR[0])},${f(HR[0] + HR[2])},er-${f(HR[1])}*bs))*.95*bs);`;

/**
 * MakeHuman's eye (operator/skinA6.js mhEyeShader's, after its own): the pupil by the light (the texture's pupil, mhPupil in
 * iris units, remapped radially to the one wanted: the iris's fibres squeezed, not cut), the white reddened. uEyP the figure's.
 */
export const EYE_MH = {
  decl: 'uniform vec4 uEyP;',
  // (before the texture is read: a6Uv, mid, a6Er in scope)
  uv: `{float p0=${f(EYES.mhPupil)},p1=clamp(${f(0.145 / IR)}*(uEyP.x>0.?uEyP.x/${f(EYES.pupil.base)}:1.),.15,.8);float r=a6Er;
 if(r<1.&&r>1e-4){float r2=r<p1?r*p0/p1:p0+(r-p1)*(1.-p0)/(1.-p1);a6Uv=mid+(a6Uv-mid)*(r2/r);}}`,
  // (after the colour: the white reddened)
  red: `{float rd=clamp(uEyP.y*${f(T.white)}+uEyP.z,0.,1.);if(rd>0.)diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*${v3(T.whiteTint)},rd*.7*smoothstep(1.,2.1,a6Er));}`,
};
