/**
 * The hands sculpted in the operator's one shared program (FEAT-378, WP-HANDSCULPT; WebGL: spliced in by operator/skinShader.js;
 * the WebGPU port is render/tslHand.js): uniforms of each figure's material, so no figure has a program of its own.
 *
 *  - uHd: what shows through the back of the hand (render/skinRelief.js reliefOf by its fat, age): x veins, y tendons,
 *    z the knuckles' bones (< 0: dimples, a plump hand's), w on (the hand's own relief: skinShader.js skinDetail then leaves
 *    the hands to it). Warmth (the hand's sweat, uWx) and effort (its muscles' load, uVn.w) raise the veins and tendons live.
 *  - uNl[5]: the nails' polish, two slots a vec4 (the slots 1..10: sim/handShape.js DIGIT_IDS): its colour packed
 *    (1 + 0xRRGGBB; 0 a bare nail) and gloss.
 *
 * A nail is the hands' skin (id 1) with its uv's x over 0 (operator/handSculpt.js markNails: the nail's footprint .3, its
 * free edge past the fingertip .45), its slot in the uv's y: a bare nail pinker over its bed, its free edge pale, glossier
 * than the skin; polished, the colour and gloss of its slot.
 */
import { SC } from './sculpt.js';
import RELIEF from '../files/rules/skinRelief.json' with { type: 'json' };
import HANDS from '../files/rules/hands.json' with { type: 'json' };
import { glslVec } from '../render/shaderPatch.js';

export const HAND_UNIFORMS = ['uHd', 'uNl'];
export const handUniformValues = () => ({ uHd: { value: [0, 0, 0, 0] }, uNl: { value: new Float32Array(20) } });

const R = SC.P.R;
const fig = (q) => [0, 1, 2].map((k) => R.o[k] + R.x[k] * q[0] + R.y[k] * q[1] + R.z[k] * q[2]);
const v3 = (a) => glslVec(a);
const f = (x) => (Number.isInteger(x) ? x.toFixed(1) : String(+x.toFixed(5)));
/** Per hand (0 right, 1 left): the knuckles (the metacarpals' heads, figure space). */
export const KNUCKLES = SC.HANDS.map((H) => H.bare.K.map(fig));
const PL = HANDS.plain;

export const HAND_FRAG_DECL = 'uniform vec4 uHd;uniform vec4 uNl[5];' + KNUCKLES.map((K, i) => `const vec3 HK${i}[4]=vec3[4](${K.map(v3).join(',')});`).join('');

/** After skinShader.js SKIN_FRAG_FN (vRise, handVeins and the hands' frames HW0… in scope). */
export const HAND_FRAG_FN = `
// (FEAT-378) the back of the hand: its veins, the extensor tendons from the wrist to the knuckles, the knuckles' bones
void handSkin(vec3 p){
 bool r=length(p-HW0)<length(p-HW1);
 vec3 W=r?HW0:HW1,A=r?HA0:HA1,C=r?HC0:HC1,Bk=r?HB0:HB1;vec2 L=r?HL0:HL1;
 vec3 d=p-W;float back=dot(d,Bk);if(back<.002)return;float bm=smoothstep(.002,.008,back);
 // (warmth and effort live: the hand's sweat, its muscles' load)
 float sw=uWx[p.x<0.?11:10].w,ef=uVn.w;
 float vk=clamp(uHd.x+${f(RELIEF.hands.veins.warm)}*sw+${f(RELIEF.hands.veins.effort)}*ef,0.,1.2),tk=clamp(uHd.y+${f(RELIEF.hands.tendons.warm)}*sw+${f(RELIEF.hands.tendons.effort)}*ef,0.,1.2);
 if(vk>0.){float v=handVeins(p,W,A,C,Bk,L)*vk;if(v>0.){sh+=.0013*v;shM+=.0013*v;sc=mix(sc,sc*vec3(.76,.83,1.04),v*.5);}}
 float te=0.,kb=0.;
 for(int k=0;k<4;k++){vec3 K=r?HK0[k]:HK1[k];
  // the tendon: from the wrist's back (spread a little) to its knuckle, in the plane of the hand
  vec3 S=W+C*(dot(K-W,C)*.35);vec3 e=K-S;e-=Bk*dot(e,Bk);vec3 q=p-S;q-=Bk*dot(q,Bk);
  float t=clamp(dot(q,e)/max(dot(e,e),1e-8),0.,1.);float ds=length(q-e*t);
  te=max(te,exp(-ds*ds/(.0016*.0016))*smoothstep(.12,.32,t)*(1.-smoothstep(.86,1.,t)));
  // the knuckle: the metacarpal's head under the skin (lean: a rise; plump: a dimple)
  vec3 qk=p-K;float hb=dot(qk,Bk);vec3 qp=qk-Bk*hb;kb=max(kb,exp(-dot(qp,qp)/(.0062*.0062))*smoothstep(0.,.004,hb));}
 te*=bm;kb*=bm;
 sh+=.0005*te*tk+.0011*kb*uHd.z;shM+=.0005*te*tk+.0011*kb*uHd.z;
 sc*=1.+.04*te*tk+.05*kb*max(uHd.z,0.);
 // subtle procedural noise to break the plastic look
 sc*=1.+.012*(fract(sin(dot(p,vec3(12.9898,78.233,37.719)))*43758.5453)-.5);
}
// (FEAT-378) a nail: its bed, its free edge, its polish (uNl by its slot; its colour unpacked by rgb24, operator/faceTeeth.js
// TEETH_FRAG, earlier in the same program: its own copy dropped, WP-FIX11)
void nailSurf(vec3 p){
 float nm=smoothstep(.04,.22,vUV.x),fe=smoothstep(.33,.42,vUV.x);
 int k=clamp(int(vUV.y+.5)-1,0,9);vec4 P=uNl[k/2];vec2 q=(k-(k/2)*2)==0?P.xy:P.zw;
 vec3 nc=mix(sc,sc*vec3(${PL.bed.map(f).join(',')}),${f(PL.bedMix)});nc=mix(nc,lin(vec3(${PL.edge.map(f).join(',')})),fe);float nr=${f(PL.rough)};
 if(q.x>.5){nc=lin(rgb24(q.x-1.))*(.94+.06*vn(p*2400.));nr=mix(.5,.06,q.y);}
 sc=mix(sc,nc,nm);sr=mix(sr,nr,nm);sSheen*=1.-nm;sSSS*=1.-.7*nm;sh*=1.-.85*nm;
}
`;
/** In GARMENT_FRAG after the skin is drawn (skinShader.js SKIN_AFTER): the hand's region (vG.x 4) of the skin. */
export const HAND_AFTER = ' if(gSkin&&vG.x>3.5&&vG.x<4.5){if(uHd.w>.5)handSkin(p);if(vUV.x>.001)nailSurf(p);}';
