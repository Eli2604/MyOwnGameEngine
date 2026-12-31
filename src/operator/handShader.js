/**
 * The hands sculpted in the operator's one shared program (FEAT-378, WP-HANDSCULPT; WebGL: spliced in by operator/skinShader.js;
 * the WebGPU port is render/tslHand.js): uniforms of each figure's material, so no figure has a program of its own.
 *
 *  - uHd: what shows through the back of the hand (render/skinRelief.js reliefOf by the body's fat, age and skin's stiffness, WP-HANDLOD): x veins, y tendons,
 *    z the knuckles' bones (< 0: dimples, a plump hand's), w on (the hand's own relief: skinShader.js skinDetail then leaves
 *    the hands to it). Warmth (the hand's sweat, uWx) and effort (its muscles' load, uVn.w) raise the veins and tendons live.
 *  - uNl[5]: the nails' polish, two slots a vec4 (the slots 1..10: sim/handShape.js DIGIT_IDS): its colour packed
 *    (1 + 0xRRGGBB; 0 a bare nail) and gloss.
 *
 * A nail is the hands' skin (id 1) with its uv's x over 0 (operator/handSculpt.js markNails: the nail's footprint .3, its
 * free edge past the fingertip .45), its slot in the uv's y: a bare nail pinker over its bed, its free edge pale, glossier
 * than the skin; polished, the colour and gloss of its slot.
 *
 * (WP-HANDSKIN) The hand's fine relief close up (handFine: uHd.w 2, hands.json lod.skin, and the skin's fine detail on, uSkM.z):
 * the wrinkles across the back of each finger joint (stronger with the skin's age, uSkL.z), the flexion creases on the palm's
 * side (the finger's base crease, the double crease of the middle joint, the last joint's, the thumb's), the palm's main lines
 * (heart, head, life: the thenar crease; the wrist's crease). Its numbers (hands.json skin) and the bones it is
 * laid on (the fingers' second phalanges, the palms' frames) go to the program in the uniform uHH after the hair's bones
 * (HAND_FINE_ROWS; operator/skinShader.js HAND_BONE_UNIFORM), not as text: one loop over the joints, one over the lines.
 *
 *   HAND_FINE                      per hand (0 right, 1 left) { bones: 9 [prox ×4, thumb, mid ×4] { S, D, L, Y, r, kind }, palm { o, x, y, z, su, sv } }
 *   PALM_LINES                     the palm's lines fitted (hands.json skin.palm.lines): { c: [c0, c1, c2], byV, t: [from, to], k }
 *   HAND_FINE_ROWS, HAND_FINE_AT   the rows (vec4s) after the hair's 54 and where each part of them starts
 *   handFineAt(p, h, o)            the same in JS (no pixel fade, no jitter): { k wrinkles, c creases, n lines, h height (m) }
 */
import { SC } from './sculpt.js';
import RELIEF from '../files/rules/skinRelief.json' with { type: 'json' };
import HANDS from '../files/rules/hands.json' with { type: 'json' };
import { glslNum } from '../render/shaderPatch.js';

export const HAND_UNIFORMS = ['uHd', 'uNl'];
export const handUniformValues = () => ({ uHd: { value: [0, 0, 0, 0] }, uNl: { value: new Float32Array(20) } });

const R = SC.P.R;
const fig = (q) => [0, 1, 2].map((k) => R.o[k] + R.x[k] * q[0] + R.y[k] * q[1] + R.z[k] * q[2]);
const f = (x) => (Number.isInteger(x) ? x.toFixed(1) : String(+x.toFixed(5)));
/** Per hand (0 right, 1 left): the knuckles (the metacarpals' heads, figure space). */
export const KNUCKLES = SC.HANDS.map((H) => H.bare.K.map(fig));
const PL = HANDS.plain;

// (WP-HANDSKIN: the knuckles read from the uniform uHH, the fingers' first phalanges' starts: no constants in the text)
export const HAND_FRAG_DECL = 'uniform vec4 uHd;uniform vec4 uNl[5];';

/* ---------------------------------------------------------------- the fine relief (WP-HANDSKIN) */
const SK = HANDS.skin, WR = SK.wrinkles, PM = SK.palm;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const nz = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const perp = (v, u) => nz(sub(v, u.map((x) => x * dot(v, u))));
const dirF = (v) => [0, 1, 2].map((k) => R.x[k] * v[0] + R.y[k] * v[1] + R.z[k] * v[2]);
/** A digit's segment as the hair's bones are (skinShader.js HAND_HAIR_SEGS: the same S, D, L, Y, r). */
const boneOf = (s, kind) => {
  const S = fig(s[0]), E = fig(s[1]), D = nz(sub(E, S)), y = dirF(s[4].y), Y = nz(sub(y, D.map((x) => x * dot(y, D))));
  return { S, D, L: Math.hypot(...sub(E, S)), Y, r: s[2], kind };
};
/** Per hand: the wrist, the knuckles' middle, across the knuckles, the back of the hand's way (figure space). */
export const HAND_FRAMES = SC.HANDS.map((H) => {
  const w = (q) => [0, 1, 2].map((k) => R.o[k] + R.x[k] * q[0] + R.y[k] * q[1] + R.z[k] * q[2]);
  const W = w(H.W), K0 = w(H.knuck[0]), K1 = w(H.knuck[1]), Km = K0.map((x, k) => (x + K1[k]) / 2);
  const c = w(H.palmF.o);
  const along = nz(sub(Km, W));
  const back = perp(sub(Km, c), along);
  return { W, Km, across: perp(sub(K1, K0), along), back, L: Math.hypot(...sub(Km, W)), Wd: Math.hypot(...sub(K1, K0)) };
});
export const JOINT_KINDS = ['prox', 'thumb', 'mid'];
/** Per hand the bones the joints' relief is laid on (the hair's 4..8, then the second phalanges) and the palm's frame (figure space). */
export const HAND_FINE = SC.HANDS.map((H) => {
  const B = H.bare, fingers = B.digits.filter((g) => !g.thumb), thumb = B.digits.find((g) => g.thumb), P = B.palmF;
  return {
    bones: [...fingers.map((g) => boneOf(g.segs[0], 0)), boneOf(thumb.segs[1], 1), ...fingers.map((g) => boneOf(g.segs[1], 2))],
    palm: { o: fig(P.o), x: dirF(P.x), y: dirF(P.y), z: dirF(P.z), su: B.palm[0], sv: B.palm[1] },
  };
});
/** A curve o = c0 + c1 t + c2 t² through three points (t, o). */
function quad(P) {
  const [[x0, y0], [x1, y1], [x2, y2]] = P;
  const d0 = (x0 - x1) * (x0 - x2), d1 = (x1 - x0) * (x1 - x2), d2 = (x2 - x0) * (x2 - x1);
  const a = [y0 / d0, y1 / d1, y2 / d2];
  return [a[0] * x1 * x2 + a[1] * x0 * x2 + a[2] * x0 * x1, -(a[0] * (x1 + x2) + a[1] * (x0 + x2) + a[2] * (x0 + x1)), a[0] + a[1] + a[2]];
}
/** The palm's lines (hands.json skin.palm.lines): its points [u, v] as (t, o) by its own coordinate. */
export const PALM_LINES = PM.lines.map((L) => {
  const byV = L.by === 'v', P = L.pts.map(([u, v]) => (byV ? [v, u] : [u, v]));
  const ts = P.map((q) => q[0]);
  return { n: L.n, c: quad(P), byV, t: [Math.min(...ts), Math.max(...ts)], k: L.k };
});
/** A line's fade in and out along its coordinate: from its first point in, to its last out (hands.json skin.palm.ends). */
const lineEnds = (L) => [L.t[0] - PM.ends[0], L.t[0] + PM.ends[1], L.t[1] - PM.ends[1], L.t[1] + PM.ends[0]];
/** Where the rows start in uHH (vec4s): the hair's 54 bones' rows, then the second phalanges, the palms, the joints' numbers, the lines, the hands' frames. */
export const HAND_FINE_AT = { mid: 54, palm: 78, joint: 86, line: 92, frame: 92 + 2 * PALM_LINES.length, end: 100 + 2 * PALM_LINES.length };
export const HAND_FINE_ROWS = Float32Array.from([
  ...[0, 1].flatMap((h) => HAND_FINE[h].bones.slice(5).flatMap((b) => [...b.S, b.L, ...b.D, 0, ...b.Y, b.r])),
  ...[0, 1].flatMap((h) => {
    const P = HAND_FINE[h].palm;
    return [...P.o, P.su, ...P.x, P.sv, ...P.y, 0, ...P.z, 0];
  }),
  ...JOINT_KINDS.flatMap((k) => {
    const J = SK.joints[k];
    return [...J.back, ...J.palm, ...J.at, ...J.sep];
  }),
  // (a line: its curve and its strength (< 0: by v), the ends' fades along it)
  ...PALM_LINES.flatMap((L) => [...L.c, L.byV ? -L.k : L.k, ...lineEnds(L)]),
  // (the hands' frames the veins, tendons and knuckles are drawn in: [W, L], [along, the width], [across, 0], [back, 0])
  ...HAND_FRAMES.flatMap((F) => [...F.W, F.L, ...nz(sub(F.Km, F.W)), F.Wd, ...F.across, 0, ...F.back, 0]),
]);
const sst = (a, b, x) => {
  const u = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
};
const KP = (2 * Math.PI) / WR.period;
/**
 * The hand's fine relief at a bind-pose point p (figure space) on hand h (0 right, 1 left), the skin's age o.age (0..1): as
 * handFine draws it (no pixel fade, no jitter). → { k (the wrinkles, 0..), c (the creases), n (the lines), h (m: its height) }.
 */
export function handFineAt(p, h, o = {}) {
  const age = Math.max(0, Math.min(1, o.age ?? 0));
  let k = 0, c = 0, n = 0;
  for (const b of HAND_FINE[h].bones) {
    const J = SK.joints[JOINT_KINDS[b.kind]];
    const q = sub(p, b.S);
    let s = dot(q, b.D);
    const y = dot(q, b.Y);
    if (s < -0.01 || s > b.L + 0.01 || Math.abs(y) > WR.reach * b.r) continue;
    const lv = sub(q, b.D.map((x, i) => x * s + b.Y[i] * y)), l = Math.hypot(...lv) / b.r;
    const f = 1 - sst(WR.across[0], WR.across[1], l), fb = f * sst(WR.side[0], WR.side[1], y / b.r), fp = f * sst(WR.side[0], WR.side[1], -y / b.r);
    s += WR.bow * l * l * b.r;
    for (let e = 0; e < 2; e++) {
      const d = s - e * b.L, oc = Math.abs(d - J.at[e]) - J.sep[e];
      k = Math.max(k, J.back[e] * fb * Math.exp(-(d * d) / (WR.band * WR.band)) * (0.5 + 0.5 * Math.cos(d * KP)));
      c = Math.max(c, J.palm[e] * fp * Math.exp(-(oc * oc) / (SK.creases.w * SK.creases.w)));
    }
  }
  const P = HAND_FINE[h].palm, q = sub(p, P.o), u = dot(q, P.x) / P.su, v = dot(q, P.y) / P.sv, z = sst(PM.side[0], PM.side[1], dot(q, P.z));
  if (z > 0)
    for (const L of PALM_LINES) {
      // (its offset across it in m: along the other coordinate, × that one's scale; the lines' slopes are low)
      const t = L.byV ? v : u, d = ((L.byV ? u : v) - L.c[0] - t * (L.c[1] + L.c[2] * t)) * (L.byV ? P.su : P.sv), E = lineEnds(L);
      n = Math.max(n, L.k * Math.exp(-(d * d) / (PM.w * PM.w)) * sst(E[0], E[1], t) * (1 - sst(E[2], E[3], t)));
    }
  k *= WR.base + WR.age * age;
  n *= z;
  return { k, c, n, h: -(WR.depth * k + SK.creases.depth * c + PM.depth * n) };
}
const A = HAND_FINE_AT;
/** (WP-HANDSKIN) GLSL: `void handFine(vec3 p, int h)` on hand h, from handSkin (aF, vA, vn, uSkL and uHH in scope). */
const g = (x) => glslNum(x);
export const HAND_FINE_GLSL = `
// (WP-HANDSKIN) the hand's fine relief close up: the joints' wrinkles (back) and creases (palm), the palm's lines
void handFine(vec3 p,int h){float a=aF(${g(SK.fade)});if(a<=0.)return;
 float k=0.,c=0.,n=0.,j=${g(WR.jitter)}*(vn(p*${g(WR.jitterF)})-.5);
 for(int i=0;i<uOpN*3;i++){if(i>8)break;int b=i<4?(h*9+4+i)*3:i<5?h*27+24:${A.mid}+(h*4+i-5)*3,m=${A.joint}+(i<4?0:i<5?2:4);
  vec4 A=uHH[b],D=uHH[b+1],Y=uHH[b+2],P=uHH[m],O=uHH[m+1];vec3 q=p-A.xyz;float s=dot(q,D.xyz),y=dot(q,Y.xyz);if(s<-.01||s>A.w+.01||abs(y)>${g(WR.reach)}*Y.w)continue;
  float l=length(q-D.xyz*s-Y.xyz*y)/Y.w,f=1.-smoothstep(${g(WR.across[0])},${g(WR.across[1])},l),fb=f*smoothstep(${g(WR.side[0])},${g(WR.side[1])},y/Y.w),fp=f*smoothstep(${g(WR.side[0])},${g(WR.side[1])},-y/Y.w);
  s+=j+${g(WR.bow)}*l*l*Y.w;
  for(int e=0;e<2;e++){float d=s-float(e)*A.w,o=abs(d-O[e])-O[e+2];k=max(k,P[e]*fb*exp(-d*d*${g(1 / (WR.band * WR.band))})*(.5+.5*cos(d*${g(KP)})));c=max(c,P[e+2]*fp*exp(-o*o*${g(1 / (SK.creases.w * SK.creases.w))}));}}
 vec4 Q=uHH[${A.palm}+h*4],X=uHH[${A.palm + 1}+h*4];vec3 q=p-Q.xyz;float u=dot(q,X.xyz)/Q.w,v=dot(q,uHH[${A.palm + 2}+h*4].xyz)/X.w,z=smoothstep(${g(PM.side[0])},${g(PM.side[1])},dot(q,uHH[${A.palm + 3}+h*4].xyz));
 if(z>0.)for(int i=${A.line};i<${A.end};i+=2){vec4 L=uHH[i],R=uHH[i+1];bool V=L.w<0.;float t=V?v:u,d=((V?u:v)-L.x-t*(L.y+L.z*t))*(V?Q.w:X.w);
  n=max(n,abs(L.w)*exp(-d*d*${g(1 / (PM.w * PM.w))})*smoothstep(R.x,R.y,t)*(1.-smoothstep(R.z,R.w,t)));}
 k*=a*(${g(WR.base)}+${g(WR.age)}*uSkL.z);c*=a;n*=a*z;
 sh-=${g(WR.depth)}*k+${g(SK.creases.depth)}*c+${g(PM.depth)}*n;sc*=1.-${g(WR.dark)}*k-${g(SK.creases.dark)}*c-${g(PM.dark)}*n;}
`;

/** After skinShader.js SKIN_FRAG_FN (vRise, handVeins in scope; the hands' frames in uHH, HAND_FINE_AT.frame). */
export const HAND_FRAG_FN = HAND_FINE_GLSL + `
// (FEAT-378) the back of the hand: its veins, the extensor tendons from the wrist to the knuckles, the knuckles' bones
// (WP-HANDSKIN: first, close up, its fine relief: the back's early return leaves the palm out)
void handSkin(vec3 p){
 int i=length(p-uHH[${A.frame}].xyz)<length(p-uHH[${A.frame + 4}].xyz)?0:1,f=${A.frame}+i*4;if(uHd.w>1.5&&abs(uSkM.z-1.5)>.9)handFine(p,i);
 vec3 W=uHH[f].xyz,C=uHH[f+2].xyz,Bk=uHH[f+3].xyz;
 vec3 d=p-W;float back=dot(d,Bk);if(back<.002)return;float bm=smoothstep(.002,.008,back);
 // (warmth and effort live: the hand's sweat, its muscles' load)
 float sw=uWx[p.x<0.?11:10].w,ef=uVn.w;
 float vk=clamp(uHd.x+${f(RELIEF.hands.veins.warm)}*sw+${f(RELIEF.hands.veins.effort)}*ef,0.,1.2),tk=clamp(uHd.y+${f(RELIEF.hands.tendons.warm)}*sw+${f(RELIEF.hands.tendons.effort)}*ef,0.,1.2);
 if(vk>0.){float v=handVeins(p,f)*vk;if(v>0.){sh+=.0013*v;shM+=.0013*v;sc=mix(sc,sc*vec3(.76,.83,1.04),v*.5);}}
 float te=0.,kb=0.;
 for(int k=0;k<4;k++){vec3 K=uHH[12+i*27+k*3].xyz;
  // the tendon: from the wrist's back (spread a little) to its knuckle, in the plane of the hand
  vec3 S=W+C*(dot(K-W,C)*.35);vec3 e=K-S;e-=Bk*dot(e,Bk);vec3 q=p-S;q-=Bk*dot(q,Bk);
  float t=clamp(dot(q,e)/max(dot(e,e),1e-8),0.,1.);float ds=length(q-e*t);
  te=max(te,exp(-ds*ds/(.0016*.0016))*smoothstep(.12,.32,t)*(1.-smoothstep(.86,1.,t)));
  // the knuckle: the metacarpal's head under the skin (lean: a rise; plump: a dimple)
  vec3 qk=p-K;float hb=dot(qk,Bk);vec3 qp=qk-Bk*hb;kb=max(kb,exp(-dot(qp,qp)/(.0062*.0062))*smoothstep(0.,.004,hb));}
 te*=bm;kb*=bm;
 sh+=.0005*te*tk+.0011*kb*uHd.z;shM+=.0005*te*tk+.0011*kb*uHd.z;
 sc*=1.+.04*te*tk+.05*kb*max(uHd.z,0.);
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
