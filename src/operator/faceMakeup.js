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
 *    its radius: colour, relief (sh) and roughness; nothing past the uniform's first empty slot.
 *
 *   MAKEUP_UNIFORM                  'uMK' (MK_N vec4s: the header, then the spots; sim/faceMakeup.js makeupUniforms)
 *   makeupUniformValue()            → { value: Float32Array } a material's own
 *   snapSpots(spots, H, n, out, at) the spots onto the head at rest (H head-local, its first n vertices the skin) → count
 *   applyMakeup(fig, face, ctx, head) the figure's uniform from his face (rig.js applyFace; head { H, D } his ICT head at rest and
 *                                   its data, operator/ictHead.js; null none yet); his mascara kept (fig.mascaraNow)
 *   MK_FN, MK_BLUSH, MK_EYES, MK_LIPS, MK_FRECKLES_FACE, MK_SPOTS, MK_LASH_CARD, MK_LASH_ICT, MK_FRECKLES_BODY  the GLSL
 */
import { MAKEUP, MK_N, MK_HEAD, SPOT_MAX, makeupUniforms, spotsOf, mascaraOf } from '../sim/faceMakeup.js';

export const MAKEUP_UNIFORM = 'uMK';
export { MK_N, MK_HEAD, SPOT_MAX };

const f = (v) => {
  const s = (+v).toFixed(6).replace(/0+$/, '');
  return s.endsWith('.') ? s + '0' : s;
};
const lin = (c) => Math.pow(c, 2.2);
const v3 = (a) => `vec3(${a.map(f).join(',')})`;
const v3l = (a) => v3(a.map(lin));
const MA = MAKEUP.mascara, SM = MA.smudge, BL = MAKEUP.blush, ES = MAKEUP.eyeshadow, LS = MAKEUP.lipstick, FR = MAKEUP.freckles;
const PI = MAKEUP.spots.pimples, WA = MAKEUP.spots.warts;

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
`;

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
 if(cr>0.&&vG.x>3.1&&uMK[${MK_HEAD}].w!=0.)mkSpots(h);`;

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
  const H = head?.H ?? null;
  const spots = spotsOf(face, ctx);
  const key = JSON.stringify(spots);
  if (!spots.length || !H) {
    fig.mkSpots = null;
    return;
  }
  const C = fig.mkSpots;
  if (C && C.H === H && C.key === key) A.set(keep, MK_HEAD * 4);
  else {
    // (the skin: the face, the back of the head and the neck: operator/ictHead.js skinEndOf)
    const hn = head.D?.parts?.find((p) => p.name === 'headNeck');
    snapSpots(spots, H, hn ? hn.s + hn.c : H.length / 3, A, MK_HEAD);
    fig.mkSpots = { H, key };
  }
}
