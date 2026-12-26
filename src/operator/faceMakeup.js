/**
 * Make-up and marks on the figure's face (FEAT-350, WP-MAKEUP): the skin shader's layers and the figure's uniform. Its numbers:
 * src/files/rules/makeup.json; the sliders, colours and spots: sim/faceMakeup.js. No material of its own: chunks the garment's
 * skin (operator/garment.js skinSurf, the lashes) and the body's (operator/skinShader.js skinLife) take at named spots.
 *
 *  - mascara: the ICT head's lash cards darker (its lash cards made fuller at rest: operator/ictHead.js ictRest), the
 *    sculpted head's close lash cards' strands wider and darker, its painted lashes a wider band, MakeHuman's lashes tinted
 *    (operator/mhBrowsLashes.js); the smudge a soft dark line along the lids' rims;
 *  - blush (make-up), eyeshadow, lipstick: colours over the skin at every rung (a few instructions, off at 0);
 *  - freckles: their density, size and seed over the face's and the body's (an amount over his looks' own);
 *  - pimples and warts: at the close rung only (the skin's fine detail, the ICT head), each a point on his head at rest with
 *    its radius: colour, relief (sh) and roughness; nothing past the uniform's first empty slot;
 *  - scars (FEAT-368, sim/faceScars.js): the face's own (looks.face.scars: placed, sized, oriented, aged) and the body's that
 *    lie on his head (sim/bodyLayers.js skin.scars), the same rung and head: a line, fresh red and raised to pale silver and
 *    sunken (MK_FN mkScars, the slots from MK_SCAR); FEAT-291 WP-PERSON2: moles in the slots after them (looks.face.moles, sim/faceScars.js
 *    molesAsScars: a point, its age slot 1 + dark), a round brown spot, raised on some.
 *
 *   MAKEUP_UNIFORM                  'uMK' (MK_N vec4s: the header, then the spots; sim/faceMakeup.js makeupUniforms)
 *   makeupUniformValue()            → { value: Float32Array } a material's own
 *   snapSpots(spots, H, n, out, at) the spots onto the head at rest (H head-local, its first n vertices the skin) → count
 *   applyMakeup(fig, face, ctx, head) the figure's uniform from his face (rig.js applyFace; head { H, D } his ICT head at rest and
 *                                   its data, operator/ictHead.js; null none yet); his mascara kept (fig.mascaraNow)
 *   applyLips(fig, L)               (FEAT-373) the uniform's lips slot again: his face's lips over his exposure L (his body
 *                                   weather's st.lips, sim/lipCracks.js; default fig.bwOwner's, else his own fig.lipState)
 *   MK_FN, MK_BLUSH, MK_EYES, MK_LIPS, MK_LIP_TEX, MK_FRECKLES_FACE, MK_SPOTS, MK_LASH_CARD, MK_LASH_ICT, MK_FRECKLES_BODY  the GLSL
 */
import { MAKEUP, MK_N, MK_HEAD, MK_SCAR, MK_LIP, SPOT_MAX, makeupUniforms, spotsOf, mascaraOf } from '../sim/faceMakeup.js';
import { LIPS, lipUniform } from '../sim/lipCracks.js';
import { FACE_SCARS, SCAR_MAX, normalizeFaceScars, normalizeFaceMoles, molesAsScars, bodyScarsOnFace, snapScars } from '../sim/faceScars.js';
import { SC } from './sculpt.js';
import FACE_RULES from '../files/rules/face.json' with { type: 'json' };

export const MAKEUP_UNIFORM = 'uMK';
export { MK_N, MK_HEAD, MK_SCAR, MK_LIP, SPOT_MAX };

const f = (v) => {
  const s = (+v).toFixed(6).replace(/0+$/, '');
  return s.endsWith('.') ? s + '0' : s;
};
const lin = (c) => Math.pow(c, 2.2);
const v3 = (a) => `vec3(${a.map(f).join(',')})`;
const v3l = (a) => v3(a.map(lin));
const MA = MAKEUP.mascara, SM = MA.smudge, BL = MAKEUP.blush, ES = MAKEUP.eyeshadow, LS = MAKEUP.lipstick, FR = MAKEUP.freckles;
const PI = MAKEUP.spots.pimples, WA = MAKEUP.spots.warts;
const FS = FACE_SCARS, MO = FS.moles;

/** A material's own make-up uniform (all 0: none). */
export const makeupUniformValue = () => ({ value: new Float32Array(MK_N * 4) });

/** The uniform's declaration (operator/garment.js UNI). */
export const MK_DECL = `uniform vec4 uMK[${MK_N}];`;

/** (before skinSurf) the pimples and warts at h (head-local at rest): their colour, relief and roughness. */
export const MK_FN = `
// (FEAT-350) the pimples and warts (uMK[${MK_HEAD}..]: each a point on his ICT head at rest, its radius signed: + a pimple, - a
// wart; the first 0 the end, operator/faceMakeup.js): a pimple a red halo, a raised dome with a shiny top, a whitehead on some;
// a wart a flat-topped mound, its top bumpy and rough, skin-coloured to brown (uMK[4].w)
void mkSpots(vec3 h){
 for(int i=0;i<${SPOT_MAX};i++){vec4 S=uMK[${MK_HEAD}+i];if(S.w==0.)break;float r=abs(S.w);vec3 q=h-S.xyz;float d2=dot(q,q)/(r*r);
  if(S.w>0.){if(d2>=${f(PI.halo * PI.halo)})continue;float dm=max(0.,1.-d2);
   sc=mix(sc,sc*${v3(PI.tint)},${f(PI.red)}*exp(-3.*d2/${f(PI.halo * PI.halo)}));
   sh+=${f(PI.height)}*r*dm*dm;sr=mix(sr,${f(PI.rough)},dm);
   if(h31(S.xyz*997.)<${f(PI.head.share)})sc=mix(sc,${v3l(PI.head.colour)},.85*(1.-smoothstep(.0,.3,d2)));}
  else{if(d2>=1.)continue;float d=sqrt(d2);float wd=1.-smoothstep(.6,1.,d);if(wd<=0.)continue;
   float bu=vn(h*${f(WA.rough.freq)}+S.xyz*311.);
   sh+=${f(WA.height)}*r*wd*(${f(1 - WA.rough.amount)}+${f(WA.rough.amount)}*bu);
   sc=mix(sc,sc*mix(vec3(1.),${v3(WA.colour)},uMK[4].w)*(.9+.2*bu),wd*.9);sr=mix(sr,${f(WA.roughness)},wd);}}}
// (FEAT-368) the face's scars (uMK[${MK_SCAR}..]: three a scar, its ends and middle on his ICT head at rest, its width and age;
// sim/faceScars.js snapScars): a line along them, narrowing at its ends; fresh (age 0) red, raised, moist, a red halo round it;
// healing pink; old (1) pale silver, a little sunken, smooth and shiny; (FEAT-291) a mole (age slot > 1: a point) a round brown spot
void mkScars(vec3 h){
 for(int i=0;i<${SCAR_MAX};i++){vec4 A=uMK[${MK_SCAR}+i*3];if(A.w==0.)break;vec4 C=uMK[${MK_SCAR + 1}+i*3];vec3 B=uMK[${MK_SCAR + 2}+i*3].xyz;
  vec3 a=A.xyz,c=C.xyz,ac=c-a,cb=B-c;
  if(C.w>1.){float x=length(h-c)/A.w;if(x<1.){float m=1.-smoothstep(${f(MO.edge)},1.,x);sc=mix(sc,sc*${v3(MO.colour)},m*min(C.w-1.,1.));sh+=A.w*${f(MO.raise)}*uMK[${MK_SCAR + 2}+i*3].w*m*(1.-x*x);sr=mix(sr,${f(MO.rough)},m);}continue;}float t1=clamp(dot(h-a,ac)/max(dot(ac,ac),1e-10),0.,1.),t2=clamp(dot(h-c,cb)/max(dot(cb,cb),1e-10),0.,1.);
  float d1=length(h-a-ac*t1),d2=length(h-c-cb*t2);float d=min(d1,d2),s=d1<d2?t1*.5:.5+t2*.5;
  float w=A.w*(.35+.65*smoothstep(0.,${f(FS.taper / 2)},min(s,1.-s)));float x=d/w;if(x>=${f(FS.halo.width)})continue;
  float ag=clamp(C.w,0.,1.),core=1.-smoothstep(.55,1.,x),hl=(1.-smoothstep(1.,${f(FS.halo.width)},x))*(1.-core);
  vec3 fr=sc*${v3(FS.colour.fresh)},he=sc*${v3(FS.colour.healing)},ol=mix(sc,${v3l(hexRgb(FS.colour.old))},${f(FS.colour.oldMix)});
  vec3 col=ag<.5?mix(fr,he,ag*2.):mix(he,ol,ag*2.-1.);
  sc=mix(sc,sc*${v3(FS.halo.tint)},hl*(1.-ag)*${f(FS.halo.strength)});sc=mix(sc,col,core*.92);
  sh+=A.w*mix(${f(FS.relief.raise)},-${f(FS.relief.dent)},ag)*core*(1.-x*x);sr=mix(sr,mix(${f(FS.rough.fresh)},${f(FS.rough.old)},ag),core);}}
`;

/** '#rrggbb' → sRGB 0..1. */
function hexRgb(h) {
  const v = parseInt(String(h).replace('#', ''), 16);
  return [16, 8, 0].map((b) => ((v >> b) & 255) / 255);
}

/** (skinSurf, after the emotional blush) the make-up's blush on the cheeks' apples. */
export const MK_BLUSH = `
 // (FEAT-350) the make-up's blush (uMK[0].z, its colour uMK[1].rgb): on the cheeks' apples, apart from the emotional blush above
 if(uMK[0].z>0.)sc=mix(sc,uMK[1].rgb,${f(BL.opacity)}*uMK[0].z*e2(vec2(ax-${f(BL.c[0])},h.y-(${f(BL.c[1])}))/vec2(${f(BL.r[0])},${f(BL.r[1])}))*step(${f(BL.z)},h.z));`;

/** (skinSurf, after the painted lashes: E, de, by in scope) the eyeshadow on the upper lids, the mascara's smudge on the rims. */
export const MK_EYES = `
 // (FEAT-350) eyeshadow (uMK[0].w, its colour uMK[2].rgb) on the upper lid up to under the brow; the mascara's smudge (uMK[0].y)
 if(uMK[0].w>0.){float ey=h.y-E.y;float es=smoothstep(${f(ES.y0 - 0.002)},${f(ES.y0 + 0.002)},ey)*(1.-smoothstep(${f(ES.y1 - 0.004)},${f(ES.y1)},ey))
   *(1.-smoothstep(by-${f(ES.gap + 0.003)},by-${f(ES.gap)},h.y))*exp(-sq((ax-${f(ES.x)})/${f(ES.r)}))*step(${f(ES.z)},h.z);
  sc=mix(sc,uMK[2].rgb,${f(ES.opacity)}*uMK[0].w*es);}
 if(uMK[0].y>0.){float rm=exp(-sq((de-${f(SM.at)})/${f(SM.width)}))*step(.05,h.z)*(h.y>E.y?${f(SM.upper)}:${f(SM.lower)});sc=mix(sc,${v3l(MA.colour)},${f(SM.dark)}*uMK[0].y*rm);}`;

/** (skinSurf, after the lips' colour: lip in scope) the lipstick: its colour, matte .. glossy. */
export const MK_LIPS = `
 // (FEAT-350) lipstick (uMK[1].w, its colour uMK[3].rgb; the upper lip a little darker), matte .. glossy (uMK[2].w)
 if(uMK[1].w>0.){float ls=lip*uMK[1].w;sc=mix(sc,uMK[3].rgb*mix(${f(LS.upper)},1.,step(h.y,-.0528)),${f(LS.opacity)}*ls);sr=mix(sr,mix(${f(LS.rough[0])},${f(LS.rough[1])},uMK[2].w),ls);}`;

/**
 * (skinSurf, after the lipstick: lip, lq, lyy, cr in scope) the lips' texture (FEAT-373, sim/lipCracks.js; src/files/rules/lips.json):
 * their upright lines and, some of them, fine cracks (a piece of its lip each) opening as the lips stretch (the face's pose: the
 * jaw, a wide mouth or a pucker, a smile, a pout; lipStretch) and the more chapped they are; chapped paler, rougher, deeper,
 * with dry flakes; moist (licked, balm) glossier. uMK[MK_LIP]: lines, chapped, moist; the pattern by the freckles' seed (uMK[4].z).
 */
const LP = LIPS, LS2 = LP.stretch, LL = LP.lines, LC = LP.cracks, LCH = LP.chapped, LF2 = LP.flakes;
// (FEAT-373, WP-LIPS3: on the ICT head how far across its lip a point is from its outline, vG.y: face.json ictLips.outline across)
const ICT_ACROSS = FACE_RULES.ictLips.outline.across;
export const MK_LIP_TEX = `
 // (FEAT-373) the lips' lines and cracks, opening as they stretch; chapped in the cold (uMK[${MK_LIP}]: lines, chapped, moist)
 if(cr>0.&&lip>0.&&(uMK[${MK_LIP}].x>0.||uMK[${MK_LIP}].y>0.)){vec4 LM=uMK[${MK_LIP}];float lch=LM.y,lmo=LM.z;
  float lst=clamp(${f(LS2.jaw)}*max(uFA.x,0.)+${f(LS2.wide)}*max(uFA.w,0.)+${f(LS2.pucker)}*max(-uFA.w,0.)+${f(LS2.smile)}*max(uFB.z,0.)+${f(LS2.pout)}*max(uFT.z,0.),0.,1.);
  float lop=clamp(${f(LC.open.rest)}+${f(LC.open.stretch)}*lst+${f(LC.open.chapped)}*lch,0.,1.);
  float lla=aF(${f(LL.freq)}),lca=aF(${f(LL.freq * 0.5)});
  if(lca>0.){float ay=vG.x>3.1?clamp(1.+vG.y/${f(ICT_ACROSS)},0.,1.):abs(lq.y);
   float lu=h.x*${f(LL.freq)}*(1.+${f(LL.border)}*ay)+${f(LL.wave)}*vn(vec3(h.x*260.,lyy*700.,uMK[4].z*37.));float fu=abs(fract(lu)-.5);
   vec3 sd=vec3(floor(lu),step(0.,lyy),uMK[4].z*91.);float r1=h31(sd+3.),r2=h31(sd+11.),r3=h31(sd+17.);
   float ln=(1.-smoothstep(0.,${f(LL.width)},fu))*(1.-smoothstep(.75,1.,ay))*lla*(.5+.5*r2);
   float cl=${f(LC.len[0])}+${f(LC.len[1] - LC.len[0])}*r3,cw=${f(LC.width[0])}+${f(LC.width[1] - LC.width[0])}*lop;
   float ck=step(1.-(${f(LC.share)}+${f(LC.chapShare)}*lch),r1)*(1.-smoothstep(cw*.55,cw,fu))*(1.-smoothstep(cl*.7,cl,abs(ay-.25-.5*r2)))*lca;
   sh-=(${f(LL.depth)}*LM.x*ln+${f(LC.depth)}*ck*lop*(1.+${f(LCH.depth)}*lch)*max(LM.x,.35))*lip;
   sc*=1.-${f(LL.dark)}*LM.x*ln*lip;sc=mix(sc,sc*${v3(LC.tint)},ck*lop*lip*.8);sc*=1.-${f(LC.dark)}*ck*lop*lip;}
  if(lch>0.){sc=mix(sc,vec3(dot(sc,vec3(.3,.5,.2)))*${v3(LCH.paleTo)}*1.25,${f(LCH.pale)}*lch*lip);sr=mix(sr,${f(LCH.rough)},lch*lip*(1.-lmo));
   float fa=aF(${f(LF2.freq)});if(fa>0.){float fth=1.-${f(LF2.share)}*lch;float fl=smoothstep(fth,fth+.08,vn(vec3(h.x*${f(LF2.freq)},lyy*${f(LF2.freq * 1.7)},uMK[4].z*53.)))*fa*lip*(1.-.7*lmo);
    sc=mix(sc,max(sc,${v3l(LF2.colour)}*.55),fl*.75);sh+=${f(LF2.height)}*fl;sr=mix(sr,${f(LF2.rough)},fl);}}
  sr=mix(sr,${f(LP.moist.rough)},lmo*lip);}`;

/** The freckles' frequency and cut by the sliders (uMK[4].y the size, uMK[4].x the density). */
const frq = (base) => `${f(base)}*exp2(-uMK[4].y)`;
const cut = `${f(FR.threshold[0])}-${f(FR.threshold[1])}*uMK[4].x`;

/** (skinSurf: in place of the face's freckles) the freckles over the nose and cheeks: their amount (his looks' or the face's, the larger), density, size and seed. */
export const MK_FRECKLES_FACE = `{float fA=max(uFM.w,uMK[3].w);if(fA>0.&&uSkM.z!=1.){float fz=e2(vec2(ax-${f(FR.face.c[0])},h.y-(${f(FR.face.c[1])}))/vec2(${f(FR.face.r[0])},${f(FR.face.r[1])}))*step(${f(FR.face.z)},h.z);
  float fq=${frq(FR.freq)};float fa=aF(fq*${f(FR.spot)});float th=${cut};float fr=fa>0.?smoothstep(th,th+max(.12,${f(FR.edge)}*gFw*fq),vn((h+uMK[4].z*7.)*fq))*fa*fz:0.;
  // (each freckle where it resolves; their mean, a warm tint, where it does not: the rung's baked colour far off; FEAT-350: their density, size and seed)
  sc=mix(sc,sc*${v3(FR.colour)},(fr*.9+(1.-fa)*${f(FR.far)}*(1.+.6*uMK[4].x)*fz)*fA);}}`;

/** (skinLife: in place of the body's freckles) the freckles on the shoulders, upper back and chest, the arms. */
export const MK_FRECKLES_BODY = `{float fA=max(uFM.w,uMK[3].w);if(fA>0.&&uSkM.z!=1.&&body){float fz=min(smoothstep(1.05,1.35,p.y)+(rg>.5&&rg<1.5?.7:0.),1.);float fq=${frq(FR.bodyFreq)};float th=${cut};
  float fa=aF(fq*${f(FR.spot)});float fr=fa>0.?smoothstep(th,th+max(.12,${f(FR.edge)}*gFw*fq),vn((p+uMK[4].z*7.)*fq))*fa*fz:0.;
  sc=mix(sc,sc*${v3(FR.colour)},(fr*.85+(1.-fa)*${f(FR.far * 0.9)}*(1.+.6*uMK[4].x)*fz)*fA);}}`;

/** (skinSurf, at its end) the pimples and warts: the close rung's fine detail on the ICT head only. */
export const MK_SPOTS = `
 // (FEAT-350) the pimples and warts: the fine detail's rung (cr) on his ICT head (vG.x 3.25) only
 if(cr>0.&&vG.x>3.1&&uMK[${MK_HEAD}].w!=0.)mkSpots(h);
 // (FEAT-368) the face's scars, the same rung and head
 if(cr>0.&&vG.x>3.1&&uMK[${MK_SCAR}].w!=0.)mkScars(h);`;

/** (the sculpted head's close lash cards, after their colour lc) mascara darker. */
export const MK_LASH_CARD = `lc=mix(lc,${v3l(MA.colour)},${f(MA.darken)}*uMK[0].x);`;
/** (the sculpted head's close lash cards' strand width w) wider with mascara: the factor. */
export const MK_CARD_WIDEN = `(1.+${f(MA.cardWiden)}*uMK[0].x)`;
/** (the sculpted head's painted lashes' band) wider with mascara: the factor. */
export const MK_PAINTED_WIDEN = `(1.+${f(MA.painted)}*uMK[0].x)`;
/** (the ICT head's lash cards: id 19, aUV.y 1, after the hair's colour) mascara darker, a little glossier. */
export const MK_LASH_ICT = `
 // (FEAT-350) mascara on his ICT head's lash cards (uMK[0].x; fuller at rest: operator/ictHead.js ictRest)
 if(id==19&&vG.x>3.1&&vUV.y>.999&&uMK[0].x>0.){sc=mix(sc,${v3l(MA.colour)},${f(MA.darken)}*uMK[0].x);sr=mix(sr,${f(MA.rough)},uMK[0].x);}`;

/**
 * The spots onto the head at rest: each (x, y) to the front-most of H's first n vertices (the skin) within the rules' snap of
 * it (else three times that), its radius signed (+ a pimple, - a wart), into out from vec4 slot at; the rest of the spots'
 * slots 0. → how many placed.
 */
export function snapSpots(spots, H, n, out, at = MK_HEAD) {
  // (FEAT-352: a spot not a number, or of no size, left out: its slot would end the list or put NaN in the skin's colour)
  const S = spots.filter((q) => Number.isFinite(q?.x) && Number.isFinite(q?.y) && Number.isFinite(q?.r) && q.r > 0).slice(0, SPOT_MAX), best = S.map(() => [-Infinity, -1, -Infinity, -1]);
  const s0 = MAKEUP.spots.snap, s1 = s0 * 3;
  for (let i = 0; i < n; i++) {
    const x = H[i * 3], y = H[i * 3 + 1], z = H[i * 3 + 2];
    if (!Number.isFinite(x + y + z)) continue;
    for (let j = 0; j < S.length; j++) {
      const dx = Math.abs(x - S[j].x), dy = Math.abs(y - S[j].y);
      if (dx > s1 || dy > s1) continue;
      const B = best[j];
      // (FEAT-355: a mark clicked on the head has its depth: the skin nearest it there, not the front-most: a cheek's side, under the jaw)
      const sc = Number.isFinite(S[j].z) ? -Math.abs(z - S[j].z) - Math.hypot(dx, dy) : z;
      if (dx <= s0 && dy <= s0) {
        if (sc > B[0]) (B[0] = sc), (B[1] = i);
      } else if (sc > B[2]) (B[2] = sc), (B[3] = i);
    }
  }
  out.fill(0, at * 4, (at + SPOT_MAX) * 4);
  let k = 0;
  for (let j = 0; j < S.length; j++) {
    const i = best[j][1] >= 0 ? best[j][1] : best[j][3];
    if (i < 0) continue;
    out.set([H[i * 3], H[i * 3 + 1], H[i * 3 + 2], S[j].k === 'wart' ? -S[j].r : S[j].r], (at + k++) * 4);
  }
  return k;
}

/**
 * The figure's make-up from his face (operator/rig.js applyFace): the uniform's header, and the pimples and warts on his ICT head
 * at rest (his own copy's or the near rung's: the spots' places worked out again only when the head or the spots change; none
 * till the head is read); his mascara kept for MakeHuman's lashes (fig.mascaraNow).
 */
export function applyMakeup(fig, face, ctx = {}, head = null) {
  const U = fig.mat?.userData?.U?.[MAKEUP_UNIFORM];
  fig.mascaraNow = mascaraOf(face);
  if (!U) return;
  const A = U.value;
  const keep = A.slice(MK_HEAD * 4);
  makeupUniforms(face, ctx, A);
  // (FEAT-373: his lips' settings kept for his weather's exposure laid over them, applyLips)
  fig.lipFace = face ?? null;
  applyLips(fig);
  const H = head?.H ?? null;
  const spots = spotsOf(face, ctx);
  // (FEAT-368: the face's scars, and the body's that lie on his head, sim/faceScars.js)
  // (FEAT-291 WP-PERSON2: his moles after them, in the slots left: molesAsScars)
  const scars = [...(normalizeFaceScars(face?.scars) ?? []), ...bodyScarsOnFace(fig.flesh?.B?.layers?.skin?.scars, SC.P.H), ...molesAsScars(normalizeFaceMoles(face?.moles))].slice(0, SCAR_MAX);
  const key = JSON.stringify([spots, scars]);
  if ((!spots.length && !scars.length) || !H) {
    fig.mkSpots = null;
    return;
  }
  const C = fig.mkSpots;
  if (C && C.H === H && C.key === key) A.set(keep, MK_HEAD * 4);
  else {
    // (the skin: the face, the back of the head and the neck: operator/ictHead.js skinEndOf)
    const hn = head.D?.parts?.find((p) => p.name === 'headNeck');
    const n = hn ? hn.s + hn.c : H.length / 3;
    snapSpots(spots, H, n, A, MK_HEAD);
    snapScars(scars, H, n, A, MK_SCAR, MAKEUP.spots.snap);
    fig.mkSpots = { H, key };
  }
}

/**
 * (FEAT-373) the make-up uniform's lips slot again: his face's lips (fig.lipFace, applyMakeup's) over his exposure L (sim/lipCracks.js
 * { chap, moist }: his body weather's st.lips, sim/bodyWeather.js; else his own fig.lipState: a lick, the face test's weather).
 */
export function applyLips(fig, L = fig?.bwOwner?.lips ?? fig?.lipState ?? null) {
  const A = fig?.mat?.userData?.U?.[MAKEUP_UNIFORM]?.value;
  if (A) lipUniform(fig.lipFace ?? null, L, A, MK_LIP);
}
