/**
 * The bones and veins showing through the skin (FEAT-379 WP-BODYSCULPT; one module for the body and the hands, FEAT-378
 * WP-HANDSCULPT reuses it; docs/engine/people/body.md "Bodies sculpted"). The relief is detail on the skin (a height for
 * the bump, a tint for the veins), not geometry: the build's shape (fat and muscle) is baked into his meshes
 * (operator/sculptLayers.js), the relief drawn over it, as much as his body lets it show.
 *
 *  - **How much shows** (`reliefAmounts(L, { effort, heat })` → { bones, ribs, hips, veins } each 0..1): by his body fat
 *    (each group from a fat where it starts to show to one where it shows fully), his muscle (its volume over the average
 *    covering the ribs, a wasted man's bones showing; the veins on a muscular man), its definition, his skin's age, and
 *    for the veins effort and heat. Numbers: src/files/rules/skinRelief.json `groups`.
 *  - **Where** (`RELIEF_FEATURES`, or a caller's own list of the same shape: the hands' knuckles and tendons): lines in
 *    the bind pose (mirrored to both sides), each a ridge or a hollow of a half-width round its segment, measured across
 *    the way the skin faces there (its axis: the depth along it does not count, so a line need only lie near the skin),
 *    on its region of the body (aG.x) and only on the side its axis points to; each of a group (bones, ribs, hips,
 *    veins) weighted by that group's amount.
 *  - **Drawn** on both paths from the same list: `reliefGLSL(features, name)` a GLSL function (the operator's program,
 *    operator/skinShader.js skinDetail: `vec2 name(vec3 p, float region, vec4 k)` → (height m, the veins' share of it));
 *    render/tslLook.js `skinReliefNode` the same in TSL (render/tslMaterials.js figureSurface: the height into the figure's
 *    relief, so the normal is bent from surfaceNormalView()). `reliefAt` the same in JS (tests, picking).
 *
 *   reliefAmounts(L, o)       → { bones, ribs, hips, veins } (L: a body's layers, sim/bodyLayers.js; null the average man)
 *   reliefVec(L, o)           → [bones, ribs, hips, veins] (the uniform's order: uSkR)
 *   RELIEF_FEATURES           the body's lines (the rules' `features`)
 *   reliefGLSL(F, name)       → GLSL source of `vec2 name(vec3 p, float rg, vec4 k)` and its helper (once: RELIEF_GLSL_SEG)
 *   reliefAt(F, p, rg, k)     → [height, veins] in JS
 *   reliefOf({ fat, muscle, age, warm, effort, stiffness }) → { veins, tendons, bones } the back of the hand (FEAT-378;
 *                             WP-HANDLOD: the body's fat read as a hand's, his body's age, his skin's stiffness; the rules'
 *                             `hands`; drawn by operator/handShader.js and render/tslHand.js; bones < 0 dimples)
 */
import RULES from '../files/rules/skinRelief.json' with { type: 'json' };

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const r3 = (v) => Math.round(v * 1000) / 1000;

/** The groups in the uniform's order (x, y, z, w). */
export const RELIEF_GROUPS = ['bones', 'ribs', 'hips', 'veins'];
export const RELIEF_RULES = RULES;

/** The muscle's mass-weighted mean volume and mean definition of a body's layers (the average man's: 0, 0.3). */
function muscleOf(L) {
  const M = L?.muscle;
  if (!M) return { v: 0, d: 0.3 };
  let v = 0, d = 0, n = 0;
  for (const k of Object.keys(M)) (v += M[k].v), (d += M[k].d), n++;
  return { v: v / Math.max(1, n), d: d / Math.max(1, n) };
}

/**
 * How much of each group of the relief shows on a body (0..1): L his layers (sim/bodyLayers.js; null the average man),
 * effort and heat 0..1 (the veins filled: working, hot). Falls as his fat rises (never rises with it).
 */
export function reliefAmounts(L, { effort = 0, heat = 0, age: ageIn = null } = {}, rules = RULES) {
  const fat = L?.fat?.total ?? 0.18;
  const { v, d } = muscleOf(L);
  // (FEAT-455: the skin's ageing given (sim/ageLook.js skinAgeOf: his looks' age when his body has none), else his layers' own)
  const age = clamp(Number.isFinite(ageIn) ? ageIn : L?.skin?.age ?? 0, 0, 1);
  const out = {};
  for (const g of RELIEF_GROUPS) {
    const G = rules.groups[g];
    const f = sstep(G.fat[0], G.fat[1], fat); // (from[0] > to[1]: 1 lean, 0 fat)
    const body = f * Math.max(0, (G.lean ?? 1) + (G.muscle ?? 0) * Math.max(0, v) + (G.waste ?? 0) * Math.max(0, -v) + (G.def ?? 0) * d);
    const extra = ((G.age ?? 0) * age + (G.effort ?? 0) * clamp(effort, 0, 1) + (G.heat ?? 0) * clamp(heat, 0, 1)) * (1 - rules.fatHide + rules.fatHide * f);
    out[g] = r3(clamp((G.base ?? 0) + body + extra, 0, 1));
  }
  return out;
}
/** The amounts as the uniform's vec4 (uSkR: bones, ribs, hips, veins). */
export const reliefVec = (L, o) => {
  const A = reliefAmounts(L, o);
  return RELIEF_GROUPS.map((g) => A[g]);
};

/* ---------------------------------------------------------------- the lines */

const nz = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
/** A list of lines made whole (each axis of unit length; region and group numbers). */
export const reliefFeatures = (list) => list.map((f) => ({ ...f, axis: nz(f.axis), region: f.region | 0, group: clamp(f.group | 0, 0, 3) }));
/** The body's lines (the rules' features): clavicles, sternum, shoulder blades, C7; the lower ribs, the costal margin, the spine; the hip bones and the groin's line; the veins of the lower belly, the flank, the chest's edge and the legs. */
export const RELIEF_FEATURES = reliefFeatures(RULES.features);

/** One line's share at p (0..1): its profile across the axis, on the side the axis points to. */
function segAt(p, f, side = RULES.side) {
  const a = f.a, b = f.b, n = f.axis;
  let pa = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
  const s = sstep(side[0], side[1], pa[0] * n[0] + pa[1] * n[1] + pa[2] * n[2]);
  if (s <= 0) return 0;
  let ba = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const dp = pa[0] * n[0] + pa[1] * n[1] + pa[2] * n[2], db = ba[0] * n[0] + ba[1] * n[1] + ba[2] * n[2];
  pa = [pa[0] - n[0] * dp, pa[1] - n[1] * dp, pa[2] - n[2] * dp];
  ba = [ba[0] - n[0] * db, ba[1] - n[1] * db, ba[2] - n[2] * db];
  const bb = ba[0] * ba[0] + ba[1] * ba[1] + ba[2] * ba[2];
  const t = clamp((pa[0] * ba[0] + pa[1] * ba[1] + pa[2] * ba[2]) / Math.max(bb, 1e-8), 0, 1);
  const d = Math.hypot(pa[0] - ba[0] * t, pa[1] - ba[1] * t, pa[2] - ba[2] * t);
  return Math.exp(-(d * d) / (f.w * f.w)) * s;
}
/** The relief at p (bind pose, m) on region rg with the groups' amounts k ([4]) → [height (m), the veins' height]. */
export function reliefAt(F, p, rg, k) {
  const q = [Math.abs(p[0]), p[1], p[2]];
  let h = 0, v = 0;
  for (const f of F) {
    if (Math.abs(rg - f.region) >= 0.5 || !k[f.group]) continue;
    const x = k[f.group] * f.h * segAt(q, f);
    h += x;
    if (f.group === 3) v += x;
  }
  return [h, v];
}

const g5 = (x) => (Math.abs(x) < 5e-6 ? '0.' : x.toFixed(5));
const v3 = (a) => `vec3(${a.map(g5).join(',')})`;
/** The GLSL helper every relief function calls (once in a program). */
export const RELIEF_GLSL_SEG = `float rlSeg(vec3 p,vec3 a,vec3 b,vec3 n,float w){vec3 pa=p-a,ba=b-a;float s=smoothstep(${g5(RULES.side[0])},${g5(RULES.side[1])},dot(pa,n));if(s<=0.)return 0.;pa-=n*dot(pa,n);ba-=n*dot(ba,n);float t=clamp(dot(pa,ba)/max(dot(ba,ba),1e-8),0.,1.);vec3 e=pa-ba*t;return exp(-dot(e,e)/(w*w))*s;}
`;
/**
 * A GLSL function `vec2 name(vec3 p, float rg, vec4 k)` → (height m, the veins' height) of a list of lines, p mirrored to
 * x ≥ 0; k the groups' amounts. (WP-BODYFIX: one loop over the lines' constants (name + A, B, N, S: each line's end and
 * half-width, other end and height, axis and group, the sphere round it), the region's range of them, each skipped where p
 * is outside its sphere (where its profile is under e^-w² of its height: `cull`): unrolled, its 30 lines
 * were 30 inlined copies of rlSeg in the figures' one program, and every pixel of the trunk worked out 26 of them. Its
 * bound uOpN × n/4 (the operator's uniform, 4: a bound the compiler cannot see, so not unrolled.)
 */
export function reliefGLSL(F, name) {
  const L = [...F].sort((a, b) => a.region - b.region);
  const n = L.length;
  if (!n) return `vec2 ${name}(vec3 p,float rg,vec4 k){return vec2(0.);}\n`;
  const C = RULES.cull ?? { reach: 0.25, w: 3 };
  // (short literals: 4 decimals, no trailing zeros; always a dot)
  const c4 = (x, d = 4) => { let t = (+x).toFixed(d).replace(/0+$/, '').replace(/^(-?)0\./, '$1.'); if (t.endsWith('.')) t += '0'; return t === '-.0' || t === '.0' ? '0.' : t; };
  const v4 = (a, w, d = 4) => `vec4(${c4(a[0])},${c4(a[1])},${c4(a[2])},${c4(w, d)})`;
  const box = (f) => {
    const lo = [9, 9, 9], hi = [-9, -9, -9], r = C.w * f.w;
    for (const e of [f.a, f.b])
      for (const dz of [RULES.side[0], C.reach])
        for (let k = 0; k < 3; k++) (lo[k] = Math.min(lo[k], e[k] + f.axis[k] * dz - r)), (hi[k] = Math.max(hi[k], e[k] + f.axis[k] * dz + r));
    const c = lo.map((x, k) => (x + hi[k]) / 2);
    return { c, r: Math.hypot(hi[0] - c[0], hi[1] - c[1], hi[2] - c[2]) };
  };
  const B = L.map(box);
  const arr = (suffix, fn) => `const vec4 ${name}${suffix}[${n}]=vec4[${n}](${L.map(fn).join(',')});`;
  let decl = arr('A', (f) => v4(f.a, f.w)) + arr('B', (f) => v4(f.b, f.h, 6)) + arr('N', (f) => v4(f.axis, f.group)) + arr('S', (f, i) => v4(B[i].c, Math.ceil((B[i].r + 0.0002) ** 2 * 1e4) / 1e4));
  let range = '';
  const regions = [...new Set(L.map((f) => f.region))];
  regions.forEach((r, j) => {
    const i0 = L.findIndex((f) => f.region === r), i1 = L.findLastIndex((f) => f.region === r) + 1;
    range += `${j ? 'else ' : ''}if(abs(rg-${r}.)<.5){i0=${i0};i1=${i1};}`;
  });
  return `${decl}
vec2 ${name}(vec3 p,float rg,vec4 k){vec3 q=vec3(abs(p.x),p.y,p.z);int i0=0,i1=0;${range}float h=0.,v=0.;
 for(int i=0;i<uOpN*${Math.ceil(n / 4)};i++){if(i>=i1)break;if(i<i0)continue;vec4 S=${name}S[i];vec3 e=q-S.xyz;if(dot(e,e)>S.w)continue;
  vec4 a=${name}A[i],b=${name}B[i],ax=${name}N[i];int g=int(ax.w+.5);float kg=k[g];if(kg==0.)continue;float x=kg*b.w*rlSeg(q,a.xyz,b.xyz,ax.xyz,a.w);h+=x;if(g==3)v+=x;}
 return vec2(h,v);}
`;
}
/** The body's relief in GLSL: `vec2 bodyRelief(vec3 p, float rg, vec4 k)`. */
export const BODY_RELIEF_GLSL = RELIEF_GLSL_SEG + reliefGLSL(RELIEF_FEATURES, 'bodyRelief');
/** The veins' tint under the skin at full height (× the skin's colour), and that height (m). */
export const RELIEF_TINT = RULES.tint;
export const RELIEF_VEIN_H = RULES.veinH;
/** (WP-BODYFIX) how much of the bones', veins' and tendons' relief the skin's red light sees (operator/shader.js sN0: the normal its
 * red is lit by; 0 none, as the pores: each line's side away from the light a saturated red streak). */
export const RELIEF_RED = RULES.redFollow ?? 1;
/** (WP-BODYFIX) the relief's, veins' and tendons' heights × this in the skin's bump (operator/skinShader.js skinDetail). */
export const RELIEF_BUMP = RULES.bump ?? 1;

/* ---------------------------------------------------------------- the hands (FEAT-378 WP-HANDSCULPT) */

/** The hands' groups (the rules' `hands`; the uniform uHd's x, y, z). */
export const HAND_RELIEF_KEYS = ['veins', 'tendons', 'bones'];
const num = (x, d) => (Number.isFinite(x) ? x : d);
/**
 * How much shows through the back of the hand (each in its rules' range): fat the hand's (the body's read as a hand's,
 * 0 lean .. 1 plump; its leanness weighed), muscle, age, warmth and effort 0..1, stiffness the skin's (× its springs, 1 the
 * default: its looseness log2(1 / stiffness) / looseSpan, −1 .. 1, weighed: loose skin shows more; WP-HANDLOD). bones
 * below 0: dimples over the knuckles.
 */
export function reliefOf(o = {}, rules = RULES) {
  const H = rules.hands;
  const fat = clamp(num(o.fat, 0.4), 0, 1);
  const st = num(o.stiffness, 1) > 0 ? num(o.stiffness, 1) : 1;
  const loose = clamp(Math.log2(1 / st) / (H.looseSpan ?? 2), -1, 1);
  const x = { lean: 1 - fat, muscle: clamp(num(o.muscle, 0), 0, 1), age: clamp(num(o.age, 0), 0, 1), warm: clamp(num(o.warm, 0), 0, 1), effort: clamp(num(o.effort, 0), 0, 1), loose };
  const out = {};
  for (const k of HAND_RELIEF_KEYS) {
    const R = H[k];
    let v = R.base;
    for (const w of ['lean', 'muscle', 'age', 'warm', 'effort', 'loose']) v += (R[w] ?? 0) * x[w];
    out[k] = +clamp(v, R.range[0], R.range[1]).toFixed(3);
  }
  return out;
}
