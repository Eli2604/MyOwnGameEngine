/**
 * Body hair and wet skin drawn on the figure's skin (FEAT-379 stage 2, WP-BODYSCULPT2; docs/engine/people/body.md "Body hair
 * and wet skin"): detail in the skin's shader, no geometry and no material of its own. One set of numbers for both paths:
 * this module's GLSL (the operator's program, operator/skinShader.js) and render/tslBody.js's TSL (render/tslMaterials.js
 * figureSurface) read the same rules (src/files/rules/bodyHair.json look, bodyWet.json look).
 *
 *  - **Body hair** (`bodyHair(p)`; uniforms uBH = arms, chest, armpits, legs; uBH2 = back, growth: sim/bodyHair.js
 *    bodyHairVec): a density by region in the bind pose (the forearms most, the upper arm less, fading at the wrist; the
 *    chest's band and the line down the belly; the armpits' patch, curled; the shins more than the thighs; the upper back),
 *    drawn near as strands (a noise stretched along the hair's lie: down the limb, down the trunk) in the head hair's colour
 *    a little darker, far as the tint they leave (faded where finer than the pixel); a rougher, fuzzy sheen. Wet (the region's
 *    wet or sweat, uWx) the strands clump into fewer, darker, glossier locks lying flat. None under the briefs.
 *    (WP-HANDBACKS) On the hands (part 4) the backs of the hands and of the fingers' first segments, a share of the forearms'
 *    amount (uBH.x: by sex, age and growth as they are), lying from the wrist to the knuckles and down the fingers; never on
 *    the palm (`bhHand`, HAND_HAIR_GLSL; bodyHair.json look.hands).
 *    (WP-HAIRZONE4, FEAT-420) Where it grows is read from the figure's body hair chart (the sampler uBhM: operator/bodyHairMask.js,
 *    laid out as the trace map's chart, sim/traceMap.js TR_CHART): R the density's shape (the regions' formulas baked in, with
 *    what his body zones paint over them), × the region's amount (the trunk's front the chest's, its back the back's; the arms,
 *    none past the wrist; the legs; on the hands bhHand's share × the arms'), G the armpits' patch × uBH.z (also how curled),
 *    B the length (the strands drawn out further when longer: 128 as before), A the lie's turn in the skin's plane (about the
 *    chart axis's normal). The region read (`bhDensity`'s j): the trunk's by height and side (every trunk point inside its own
 *    tile), the rest wxRegion's; `bhUV` its tile's place (the trace map's trUV without its noise, half a texel inside the tile).
 *  - **Wet skin** (`wetSkin(p, wet, sweat)`, called from operator/skinShader.js wxSurf on the skin): over the darker,
 *    glossier base (`WET_BASE`) the sweat in beads (cells of jittered drops, each a glossy dome) once it is over its bead
 *    level, the rain's beads on skin wet under the hold, and the water over the hold in rivulets (thin stripes running down
 *    the trunk and the legs, along the limb on the arms), darker and glossier still.
 *    (WP-RIVULETS) Close up they run: each region's phase (uRv: sim/bodyWet.js rivuletFlow, m run down along the lie by the
 *    world's gravity, operator/bodyWeatherFig.js rivuletsOnFigure) moves the stripes a little (look.run.trail) and the gaps
 *    between the running drops in full (look.run.gap: a coarser noise, changing as it runs, fewer the wetter); beyond the
 *    rules' rivulets.maxRung the gate uRv[4].z is 0 and they are the still stripes of before. (WP-GPUVEINS) The arm mesh's band past
 *    the wrist (part 1, t ≥ 2: the hand's weather region, the forearm's lie) reads its own phase (RIV_WRIST + side), run along
 *    that lie, not the hand's.
 *
 *   BODY_HAIR_GLSL          `vec2 bhUV(vec3 p, int r)`, `float bhDensity(vec3 p, int k, out vec3 U, out float curl, out vec4 M)`,
 *                           `void bodyHair(vec3 p)` (after wxRegion; TRACE_GLSL's chart arrays and the sampler uBhM declared)
 *   HAND_HAIR_GLSL          `float bhHand(vec3 p, out vec3 U)` (in BODY_HAIR_GLSL; the uniform uHH skinShader.js's)
 *   WET_SKIN_GLSL           `void wetSkin(vec3 p, float wet, float sw)`
 *   WET_BASE                { dark, rough, sweatRough }: the wet skin's base (both paths)
 *   HAIR_LOOK, WET_LOOK     the rules' look blocks
 */
import HAIR from '../files/rules/bodyHair.json' with { type: 'json' };
import WET from '../files/rules/bodyWet.json' with { type: 'json' };
import { RIV_WRIST } from '../sim/bodyWet.js';
const BHM = HAIR.mask;

export const HAIR_LOOK = HAIR.look;
export const WET_LOOK = WET.look;
export const WET_BASE = WET.look.base;

/** A GLSL float literal. */
export const gf = (x) => {
  let s = (+x).toFixed(7).replace(/0+$/, '');
  if (s.endsWith('.')) s += '0';
  return s === '-0.0' ? '0.0' : s;
};
const v3 = (a) => `vec3(${a.map(gf).join(',')})`;
const L = HAIR_LOOK, B = WET_LOOK.bead, RN = WET_LOOK.run, GP = RN.gap;
/**
 * (WP-HAIRCOLD, FEAT-421) The chill's raise of the body hair on the paint (bodyHair.json look.cold; both paths): the strands' stretch
 * along the lie at stretch's (1 − stretch) × (1 + up × raise − wet × wetStretch's) over their length, the relief × (1 + height × raise),
 * the fuzz × (1 + sheen × raise); raise = max(0, chill − the region's wet): wet plasters them flat and cancels it.
 */
export const HAIR_COLD = (() => {
  const C = L.cold ?? {}, k = 1 - L.stretch;
  return { up: (1 - (C.stretch ?? L.stretch)) / k - 1, wet: 1 - (1 - (C.wetStretch ?? L.stretch)) / k, height: (C.height ?? 1) - 1, sheen: (C.sheen ?? 1) - 1 };
})();
const HC = HAIR_COLD;

/**
 * (WP-HANDSKIN) Where the arms' vein frames start in the figure's uniform uHH (vec4s; per arm 8 rows: S, E, u, b, out, f, fb, fo, the
 * right arm's first): operator/skinShader.js lays them there (HAND_BONE_UNIFORM) and checks it is this.
 */
export const ARM_ROW = 108;
/** The lie of the hair and the run of the water at p: along the limb on the arms (the bone's axis: u the upper arm's, f the forearm's), else down the body. */
const LIE_GLSL = `vec3 bsLie(vec3 p){float rg=vG.x,t=vG.y;if(rg>.5&&rg<1.5)return uHH[(p.x<0.?${ARM_ROW}:${ARM_ROW + 8})+(t<1.?2:5)].xyz;return vec3(0.,1.,0.);}
`;

const HB = L.hands;
/**
 * (WP-HANDBACKS) The backs of the hands' hair: at p on a hand (part 4) the share of the forearms' density, its lie the nearest
 * bone's: one loop over both hands' 18 bones in the uniform uHH (operator/skinShader.js HAND_HAIR_UNIFORM: [S, L], [D, w],
 * [Y, r] a bone), one window along every bone; only on its back (none on the palm, the fingers' sides). Kept short: the
 * figure's program's text is held under its budget (test/bodyFix.test.js).
 */
export const HAND_HAIR_GLSL = `float bhHand(vec3 p,out vec3 U){float b=1.,f=0.;for(int k=0;k<54;k+=3){vec4 A=uHH[k],D=uHH[k+1],Y=uHH[k+2];vec3 q=p-A.xyz;float s=dot(q,D.xyz),l=max(length(q-D.xyz*s),1e-5),e=l+max(0.,max(-s,s-A.w));if(e<b){b=e;U=D.xyz;s/=A.w;f=D.w*smoothstep(${gf(HB.along[0])},${gf(HB.along[1])},s)*(1.-smoothstep(${gf(HB.along[2])},${gf(HB.along[3])},s))*smoothstep(${gf(HB.facing[0])},${gf(HB.facing[1])},dot(q,Y.xyz)/l)*(1.-smoothstep(Y.w*${gf(HB.reach[0])},Y.w*${gf(HB.reach[1])},l));}}return f;}
`;

export const BODY_HAIR_GLSL = LIE_GLSL + HAND_HAIR_GLSL + `// (FEAT-379 stage 2; WP-HAIRZONE4) the body hair's place in its chart (operator/bodyHairMask.js chartUV): region r's tile, half a texel in
vec2 bhUV(vec3 p,int r){vec3 q=p-TRA[r];vec2 n=.5/(TRT[r].zw*vec2(${BHM.size[0]},${BHM.size[1]}));return TRT[r].xy+clamp(vec2(.5+atan(dot(q,TRS[r]),dot(q,TRF[r]))/(6.2832*TRL[r].y),dot(q,TRD[r])/TRL[r].x),n,1.-n)*TRT[r].zw;}
// the body hair: its chart's texel M (uBhM) at the region j (the trunk's by height and side, else wxRegion's): R × the region's
// amount (the hands' bhHand), the armpits' G × theirs (curled), the lie U turned by A; strands near (a noise drawn out along
// the lie, as long as B says), their tint far; clumped, darker and glossier wet; (WP-HAIRCOLD) raised by the chill (uSkM.w) less the wet: u
void bodyHair(vec3 p){
 float rg=vG.x;int g=wxRegion(p),b=p.z<-.02?1:0,j=rg<.5?(p.y>1.42?1:p.y<.97?3+2*b:p.y>1.17?2+2*b:3+b):g;
 vec3 U=bsLie(p),o=p-TRA[j];vec4 M=textureLod(uBhM,bhUV(p,j),0.);
 float cu=M.g*uBH.z,d=rg<.5?mix(uBH2.x,uBH.y,smoothstep(-.03,.03,p.z)):rg<1.5?uBH.x*step(vG.y,2.):rg<2.5?uBH.w:0.;
 if(rg>3.5&&rg<4.5)d=uBH.x*bhHand(p,U);
 float w=(M.a-.502)*${gf(+((BHM.turn * 255) / 127).toFixed(3))};U=U*cos(w)+cross(normalize(o-TRD[j]*dot(o,TRD[j])),U)*sin(w);
 d=max(M.r*d,cu);if(rg<2.5&&vUV.y>.001)d*=1.-smoothstep(.35,.65,vUV.y);
 if(d<.004)return;
 vec4 Wr=uWx[g];float wt=clamp(max(Wr.x,Wr.w*.8),0.,1.),u=max(0.,uSkM.w-wt);
 float F=${gf(L.freq)}*mix(1.,${gf(L.clumpFreq)},wt);
 vec3 q=p*F;q-=U*dot(q,U)*max(0.,1.-${gf(+(((1 - L.stretch) * 128) / 255).toFixed(4))}*(1.+${gf(+HC.up.toFixed(3))}*u-${gf(+HC.wet.toFixed(3))}*wt)/max(M.b,.01))*(1.-cu)*(.6+.4*uBH2.y);
 // (WP-BODYFIX: the strands' noise only where they are drawn (a > 0: not finer than the pixel); far their tint in patches)
 float a=aF(F),s=0.;if(a>0.){float n=vn(q)*.65+vn(q*2.1+7.3)*.35;s=smoothstep(.55-.3*d,.8-.2*d,n);}
 float fp=a<1.?${gf(1 - L.patch.amount)}+${gf(2 * L.patch.amount)}*vQ(p*${gf(L.patch.freq)},${gf(L.patch.freq)}):1.;
 float k=clamp(d*${gf(L.cover)}*mix(${gf(L.far)}*fp,s,a)*(1.+.35*wt),0.,1.);
 vec3 hc=(uHair.a>0.?uHair.rgb:lin(${v3(L.fallback)}))*${gf(L.dark)}*(1.-.35*wt);
 sc=mix(sc,hc,k);sr=mix(sr,mix(${gf(L.rough)},${gf(L.wetRough)},wt),k*.7);
 sh+=${gf(L.height)}*s*a*d*(1.-.6*wt+${gf(+HC.height.toFixed(3))}*u);sSheen+=hc*${gf(L.sheen)}*d*(1.-wt+${gf(+HC.sheen.toFixed(3))}*u);
}
`;

export const WET_SKIN_GLSL = `// (FEAT-379 stage 2) wet skin: the sweat in beads, the rain's beads, the water over the hold running down in rivulets
void wetSkin(vec3 p,float wet,float sw){
 float rn=smoothstep(${gf(RN.from)},${gf(RN.full)},wet);
 if(rn>0.){vec3 U=bsLie(p);int k=wxRegion(p);if(k>9&&vG.x<1.5)k+=${RIV_WRIST - 10};float g=uRv[4].z,f=uRv[k/4][k%4]*g;vec3 q=(p-U*f*${gf(RN.trail)})*${gf(RN.across)};q-=U*dot(q,U)*${gf(1 - RN.along / RN.across)};
  float r=smoothstep(${gf(RN.edge[0])},${gf(RN.edge[1])},vn(q))*rn*aF(${gf(RN.across)})*mix(1.,smoothstep(${gf(GP.edge[0])},${gf(GP.edge[1])},vn((p-U*f)*${gf(GP.freq)}+f*${gf(GP.morph)})+rn*${gf(GP.wet)}),g);
  sc*=mix(1.,${gf(RN.dark)},r);sr=mix(sr,${gf(RN.rough)},r);sh+=${gf(RN.height)}*r;}
 float ba=max(clamp((sw-${gf(B.from)})/${gf(1 - B.from)},0.,1.),wet*${gf(WET_LOOK.rainBead)}*(1.-rn));
 float a=aF(${gf(B.freq)});
 if(ba>0.&&a>0.){vec3 q=p*${gf(B.freq)};vec3 c=floor(q);float hb=h31(c+3.1);
  if(hb<ba){vec3 o=fract(hb*vec3(13.7,7.3,31.1))*.5+.25;float r=mix(${gf(B.size[0])},${gf(B.size[1])},fract(hb*53.3));
   float d=length(fract(q)-o),b=(1.-smoothstep(r*.6,r,d))*a;
   sr=mix(sr,${gf(B.rough)},b);sh+=${gf(B.height)}*b*sqrt(max(0.,1.-d*d/(r*r)));}}
}
`;
