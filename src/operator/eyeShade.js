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
 */
import EYES from '../files/rules/eyes.json' with { type: 'json' };
import SKIN from '../files/rules/skin.json' with { type: 'json' };
import SIGHT from '../files/rules/eyeSight.json' with { type: 'json' };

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
  return { uEyA: { value: [0, 0, 0, 0] }, uEyP: { value: [EYES.pupil.base, 0, 0, 0] }, uEyeEnv: EYE_ENV };
}
export const EYE_UNIFORM_NAMES = ['uEyA', 'uEyP', 'uEyeEnv'];

/** (vertex, the common section) */
export const EYE_VERT_DECL = 'uniform vec4 uEyA;';
/** (fragment, the common section) */
export const EYE_FRAG_DECL = 'uniform vec4 uEyA;uniform vec4 uEyP;uniform samplerCube uEyeEnv;float eySpO=1.;';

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
const ell = (k, R) => `vec3 d${k}=(q-${v3(R.c)})/${v3(R.r)};float w${k}=exp(-2.*dot(d${k},d${k}));`;

/** (fragment, after A6's functions: uFX, uFace2, sc, sr, sh, sEm, sSheen, sSpO, a6N, uA6 in scope) */
export const EYE_FRAG_FN = `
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
    ['.06+.05*uFX[1].z', `.06+${f(T.veinWidth)}*eyRed()`],
    ['vein*(.12+.88*uFX[1].z)', 'vein*(.12+.88*eyRed())'],
    // after the eyeball's surface (A6's a6EyeAfter first)
    ['a6EyeAfter(er);\n}', 'a6EyeAfter(er);\n eyAfter(er);\n}'],
  ],
  frag: [
    // each eye's own aim in the lids' shade on the ball (as the vertex shader turns it)
    ['float cp=cos(uFG.y),sp=sin(uFG.y),cy=cos(uFG.x),sy=sin(uFG.x);float y1=q.y*cp', 'vec2 eg=uFG.xy+(fsx>0.?uEyA.xy:uEyA.zw);float cp=cos(eg.y),sp=sin(eg.y),cy=cos(eg.x),sy=sin(eg.x);float y1=q.y*cp'],
    // the cornea's mirrored scene under the lids: none
    ['sc*=mix(.28,1.,smoothstep(0.,.22,ed-ph))', 'sEm*=smoothstep(0.,.22,ed-ph)*smoothstep(0.,.12,ph-lo);sc*=mix(.28,1.,smoothstep(0.,.22,ed-ph))'],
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
