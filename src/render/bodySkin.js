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
 *  - **Wet skin** (`wetSkin(p, wet, sweat)`, called from operator/skinShader.js wxSurf on the skin): over the darker,
 *    glossier base (`WET_BASE`) the sweat in beads (cells of jittered drops, each a glossy dome) once it is over its bead
 *    level, the rain's beads on skin wet under the hold, and the water over the hold in rivulets (thin stripes running down
 *    the trunk and the legs, along the limb on the arms), darker and glossier still.
 *
 *   BODY_HAIR_GLSL          `float bhDensity(vec3 p, out vec3 U, out float curl)`, `void bodyHair(vec3 p)` (after wxRegion)
 *   HAND_HAIR_GLSL          `float bhHand(vec3 p, out vec3 U)` (in BODY_HAIR_GLSL; the constants HHS…, HW0 skinShader.js's)
 *   WET_SKIN_GLSL           `void wetSkin(vec3 p, float wet, float sw)`
 *   WET_BASE                { dark, rough, sweatRough }: the wet skin's base (both paths)
 *   HAIR_LOOK, WET_LOOK     the rules' look blocks
 */
import HAIR from '../files/rules/bodyHair.json' with { type: 'json' };
import WET from '../files/rules/bodyWet.json' with { type: 'json' };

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
const L = HAIR_LOOK, B = WET_LOOK.bead, RN = WET_LOOK.run;

/** The lie of the hair and the run of the water at p: along the limb on the arms (the bone's axis), else down the body. */
const LIE_GLSL = `vec3 bsLie(vec3 p){float rg=vG.x,t=vG.y;if(rg>.5&&rg<1.5)return t<1.?(p.x<0.?VU0:VU1):(p.x<0.?VF0:VF1);return vec3(0.,1.,0.);}
`;

const HB = L.hands;
/**
 * (WP-HANDBACKS) The backs of the hands' hair: at p on a hand (part 4) the share of the forearms' density, its lie the nearest
 * bone's (operator/skinShader.js HAND_HAIR_SEGS as the constants HHS, HHD, HHY, HHL: the metacarpals 0..3 from by the wrist to
 * the knuckles, the fingers' first phalanges 4..7, the thumb's 8), only on its back (none on the palm, the fingers' sides).
 */
export const HAND_HAIR_GLSL = `// (WP-HANDBACKS) the backs of the hands and the fingers' first segments: the share of the forearms' density, the nearest bone's lie
float bhHand(vec3 p,out vec3 U){
 bool r=length(p-HW0)<length(p-HW1);float bd=1e9,f=0.;U=r?HHD0[0]:HHD1[0];
 for(int k=0;k<9;k++){vec3 S=r?HHS0[k]:HHS1[k],D=r?HHD0[k]:HHD1[k];vec2 Lr=r?HHL0[k]:HHL1[k];
  vec3 q=p-S;float s=dot(q,D);vec3 rd=q-D*s;float rl=length(rd),dd=rl+max(0.,max(-s,s-Lr.x));
  if(dd<bd){bd=dd;U=D;float t=s/Lr.x;vec3 Y=r?HHY0[k]:HHY1[k];
   float w=k<4?${gf(HB.share)}*smoothstep(${gf(HB.meta[0])},${gf(HB.meta[1])},t)*(1.-smoothstep(${gf(HB.meta[2])},${gf(HB.meta[3])},t)):(k<8?${gf(HB.fingers)}:${gf(HB.fingers * HB.thumb)})*smoothstep(${gf(HB.along[0])},${gf(HB.along[1])},t)*(1.-smoothstep(${gf(HB.along[2])},${gf(HB.along[3])},t));
   f=w*smoothstep(${gf(HB.facing[0])},${gf(HB.facing[1])},dot(rd,Y)/max(rl,1e-5))*(1.-smoothstep(Lr.y*${gf(HB.reach[0])},Lr.y*${gf(HB.reach[1])},rl));}}
 return f;}
`;

export const BODY_HAIR_GLSL = LIE_GLSL + HAND_HAIR_GLSL + `// (FEAT-379 stage 2) the body hair's density at p (0..1), its lie U and how curled (the armpits')
float bhDensity(vec3 p,out vec3 U,out float curl){
 float rg=vG.x,t=vG.y;vec3 q=vec3(abs(p.x),p.y,p.z);U=bsLie(p);
 float pit=uBH.z*(1.-smoothstep(${gf(L.armpit.r * 0.45)},${gf(L.armpit.r)},length(q-${v3(L.armpit.c)})));curl=pit;
 float d=0.;
 if(rg<.5){float fr=smoothstep(-.03,.03,p.z);
  float ch=smoothstep(${gf(L.chest.y[0])},${gf(L.chest.y[1])},p.y)*(1.-smoothstep(${gf(L.chest.y[2])},${gf(L.chest.y[3])},p.y))*(1.-smoothstep(${gf(L.chest.x[0])},${gf(L.chest.x[1])},q.x));
  float tr=(1.-smoothstep(${gf(L.trail.x[0])},${gf(L.trail.x[1])},q.x))*smoothstep(${gf(L.trail.y[0])},${gf(L.trail.y[0] + 0.03)},p.y)*(1.-smoothstep(${gf(L.trail.y[1] - 0.03)},${gf(L.trail.y[1])},p.y));
  float bk=uBH2.x*smoothstep(${gf(L.back.y[0])},${gf(L.back.y[1])},p.y)*(1.-smoothstep(1.42,1.5,p.y));
  d=max(mix(bk,uBH.y*max(ch,tr),fr),pit);}
 else if(rg<1.5){d=uBH.x*(t<1.?${gf(L.arms.upper)}*(.6+.4*t):1.)*(1.-smoothstep(${gf(L.arms.wrist[0])},${gf(L.arms.wrist[1])},t));if(t<.4)d=max(d,pit);}
 else if(rg<2.5)d=uBH.w*(t<0.?0.:t<1.?${gf(L.legs.thigh)}:t<1.85?${gf(L.legs.shin)}:${gf(L.legs.foot)});
 else if(rg>3.5&&rg<4.5&&uBH.x>0.)d=uBH.x*bhHand(p,U);
 return d;}
// the body hair: strands near (a noise drawn out along the lie), their tint far; clumped, darker and glossier wet
void bodyHair(vec3 p){
 vec3 U;float cu;float d=bhDensity(p,U,cu);
 if(vG.x<2.5&&vUV.y>.001)d*=1.-smoothstep(.35,.65,vUV.y);
 if(d<.004)return;
 vec4 Wr=uWx[wxRegion(p)];float wt=clamp(max(Wr.x,Wr.w*.8),0.,1.);
 float F=${gf(L.freq)}*mix(1.,${gf(L.clumpFreq)},wt);
 vec3 q=p*F;q-=U*dot(q,U)*${gf(L.stretch)}*(1.-cu)*(.6+.4*uBH2.y);
 // (WP-BODYFIX: the strands' noise only where they are drawn (a > 0: not finer than the pixel); far their tint in patches)
 float a=aF(F),s=0.;if(a>0.){float n=vn(q)*.65+vn(q*2.1+7.3)*.35;s=smoothstep(.55-.3*d,.8-.2*d,n);}
 float fp=a<1.?${gf(1 - L.patch.amount)}+${gf(2 * L.patch.amount)}*vQ(p*${gf(L.patch.freq)},${gf(L.patch.freq)}):1.;
 float k=clamp(d*${gf(L.cover)}*mix(${gf(L.far)}*fp,s,a)*(1.+.35*wt),0.,1.);
 vec3 hc=(uHair.a>0.?uHair.rgb:lin(${v3(L.fallback)}))*${gf(L.dark)}*(1.-.35*wt);
 sc=mix(sc,hc,k);sr=mix(sr,mix(${gf(L.rough)},${gf(L.wetRough)},wt),k*.7);
 sh+=${gf(L.height)}*s*a*d*(1.-.6*wt);sSheen+=hc*${gf(L.sheen)}*d*(1.-wt);
}
`;

export const WET_SKIN_GLSL = `// (FEAT-379 stage 2) wet skin: the sweat in beads, the rain's beads, the water over the hold running down in rivulets
void wetSkin(vec3 p,float wet,float sw){
 float rn=smoothstep(${gf(RN.from)},${gf(RN.full)},wet);
 if(rn>0.){vec3 U=bsLie(p);vec3 q=p*${gf(RN.across)};q-=U*dot(q,U)*${gf(1 - RN.along / RN.across)};
  float r=smoothstep(${gf(RN.edge[0])},${gf(RN.edge[1])},vn(q))*rn*aF(${gf(RN.across)});
  sc*=mix(1.,${gf(RN.dark)},r);sr=mix(sr,${gf(RN.rough)},r);sh+=${gf(RN.height)}*r;}
 float ba=max(clamp((sw-${gf(B.from)})/${gf(1 - B.from)},0.,1.),wet*${gf(WET_LOOK.rainBead)}*(1.-rn));
 float a=aF(${gf(B.freq)});
 if(ba>0.&&a>0.){vec3 q=p*${gf(B.freq)};vec3 c=floor(q);float hb=h31(c+3.1);
  if(hb<ba){vec3 o=vec3(fract(hb*13.7),fract(hb*7.3),fract(hb*31.1))*.5+.25;float r=mix(${gf(B.size[0])},${gf(B.size[1])},fract(hb*53.3));
   float d=length(fract(q)-o);float b=(1.-smoothstep(r*.6,r,d))*a;
   sr=mix(sr,${gf(B.rough)},b);sh+=${gf(B.height)}*b*sqrt(max(0.,1.-d*d/(r*r)));}}
}
`;
