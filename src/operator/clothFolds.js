/**
 * Folds and rolled hems on the garments at every rung they are drawn on (FEAT-477 point 1, WP-GARMENTS2; numbers:
 * src/files/rules/garments.json `folds`, `hem`, `sole`; docs/engine/people/clothes-and-kit.md "Folds at the joints, rolled
 * hems, soles"). At a full figure's distance the clothes read as body paint: no folds where the cloth bunches, no
 * thickness at the edges. The close rung's simulated cloth folds by itself; the baked and far garments did not.
 *
 *  - **Folds at the bent joints**: each frame the bends of his elbows, knees, hips and waist from his bones
 *    (`jointBends`: the angle between the joint's two segments, 0 straight; eight numbers, a few µs a figure), each joint's
 *    depth by `foldDepth`; each garment vertex has its joint, its weight, its side and its phase (`foldAttributes`: the
 *    attribute aFold, once a drape). The vertex stage puffs the cloth out where it bunches (outward only), the fragment lays
 *    ridges round the limb and darkens their valleys (operator/clothFigure.js clothMaterial). The trousers' break over the
 *    boot is a joint of its own whose depth never changes.
 *  - **Rolled hems**: a garment's open edges (its panels' border edges that are no seam: hems, cuffs, collar, waistband)
 *    turned back in a lip (`hemNearness`: the attribute aHem, 1 at the edge, 0 at hem.reach in): the edge stood out by its
 *    thickness, the lip's roll and the groove under it as a bump, the inside seen past the edge darker.
 *
 *   FOLD_SLOTS                       the joints' slots: elbowR, elbowL, kneeR, kneeL, hipR, hipL, waist, break
 *   bendAngle(a, b, c) → rad         the bend at b between a→b and b→c (0: straight on)
 *   foldDepth(rad, J) → 0..depth     a joint's fold depth by its bend (J: garments.json folds.joints.<kind>)
 *   jointBends(pos, out) → out       the eight slots' depths from the bones' places (pos(name) → [x, y, z] or null)
 *   foldJoints(rest) → joints        each slot's points in the bind pose (rest(name) → [x, y, z])
 *   foldAttributes(D, joints, names, brk) → Float32Array(n × 4): slot (−1 none), weight, concave side 0..1, phase (m)
 *   hemNearness(D, reach) → Float32Array(n): 1 at an open edge, 0 from reach in
 *   foldAmount(a, depths, K) → 0..1  one vertex's fold amount (the shader's vFd.x, for the tests); foldPuff: its puff (m)
 *   tierFolds(name) → 0..1           the quality's share (folds.tiers)
 *
 * Pure: no three.js.
 */
import GARMENTS from '../files/rules/garments.json' with { type: 'json' };

export const FOLDS = GARMENTS.folds;
export const HEM = GARMENTS.hem;
export const SOLE = GARMENTS.sole;
export const FOLD_SLOTS = ['elbowR', 'elbowL', 'kneeR', 'kneeL', 'hipR', 'hipL', 'waist', 'break'];
/** Each slot's kind (folds.joints) and its three bones: the bend is at the second, between the first's and the third's. */
const CHAINS = {
  elbowR: ['elbow', 'upperArmR', 'foreArmR', 'handR'],
  elbowL: ['elbow', 'upperArmL', 'foreArmL', 'handL'],
  kneeR: ['knee', 'thighR', 'shinR', 'footR'],
  kneeL: ['knee', 'thighL', 'shinL', 'footL'],
  hipR: ['hip', 'chest', 'thighR', 'shinR'],
  hipL: ['hip', 'chest', 'thighL', 'shinL'],
  waist: ['waist', 'neck', 'spine', 'hips'],
};
/** The bones a vertex may fold by each slot (its strongest bone among them). */
const LOWER = { elbowR: 'foreArmR', elbowL: 'foreArmL', kneeR: 'shinR', kneeL: 'shinL', hipR: 'thighR', hipL: 'thighL', waist: 'hips' };
const SLOT_BONES = {
  elbowR: ['upperArmR', 'foreArmR'],
  elbowL: ['upperArmL', 'foreArmL'],
  kneeR: ['thighR', 'shinR'],
  kneeL: ['thighL', 'shinL'],
  hipR: ['thighR', 'hips'],
  hipL: ['thighL', 'hips'],
  waist: ['spine', 'hips', 'chest'],
};

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const nrm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const sm = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const DEG = Math.PI / 180;

/** The bend at b between a→b and b→c (radians; 0: the three in a line). */
export function bendAngle(a, b, c) {
  const u = sub(b, a), v = sub(c, b);
  const lu = len(u), lv = len(v);
  if (!(lu > 1e-9) || !(lv > 1e-9)) return 0;
  return Math.acos(Math.max(-1, Math.min(1, dot(u, v) / (lu * lv))));
}

/** A joint's fold depth by its bend (rad): 0 up to J.from degrees, J.depth from J.full on, smooth between. */
export function foldDepth(rad, J) {
  if (!J) return 0;
  return sm(J.from * DEG, J.full * DEG, rad) * (J.depth ?? 1);
}

/**
 * The eight slots' depths now (FOLD_SLOTS' order) from the bones' places: pos(name) → [x, y, z] (world or his own space:
 * only angles are read) or null. The break's is constant (folds.break.depth).
 */
export function jointBends(pos, out = new Float32Array(8)) {
  for (let s = 0; s < 7; s++) {
    const [kind, a, b, c] = CHAINS[FOLD_SLOTS[s]];
    const A = pos(a), B = pos(b), C = pos(c);
    out[s] = A && B && C ? foldDepth(bendAngle(A, B, C), FOLDS.joints[kind]) : 0;
  }
  out[7] = FOLDS.break?.depth ?? 0;
  return out;
}

/**
 * Each slot's points in the bind pose (rest(name) → [x, y, z]): its joint's middle (the bone's place + at) and, for each of its
 * two segments (up: the first to the joint, lo: the joint to the third), its axis, the concave side across it (folds.joints'
 * inner, else from the bind pose's own bend: from the joint towards the middle of its two ends) and the across way (the
 * slant's). A vertex is measured along its own segment's axis: the bind pose's elbow is bent near square, and the two
 * segments' bisector put the upper arm's cloth by the shoulder within the elbow's reach.
 */
export function foldJoints(rest) {
  const J = {};
  for (let s = 0; s < 7; s++) {
    const slot = FOLD_SLOTS[s];
    const [kind, a, b, c] = CHAINS[slot];
    const R = FOLDS.joints[kind];
    const A = rest(a), B = rest(b), C = rest(c);
    if (!A || !B || !C) continue;
    const at = R.at ?? [0, 0, 0];
    const mid = [B[0] + at[0], B[1] + at[1], B[2] + at[2]];
    const u = nrm(sub(B, A)), v = nrm(sub(C, B));
    const in0 = R.inner ? R.inner.slice() : sub([(A[0] + C[0]) / 2, (A[1] + C[1]) / 2, (A[2] + C[2]) / 2], B);
    const seg = (axis) => {
      // (the concave side across this segment's axis only)
      const k = dot(in0, axis);
      let inner = sub(in0, [axis[0] * k, axis[1] * k, axis[2] * k]);
      if (!(len(inner) > 1e-6)) inner = Math.abs(axis[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
      inner = nrm(inner);
      return { axis, inner, across: nrm(cross(axis, inner)) };
    };
    J[slot] = { kind, mid, up: seg(u), lo: seg(v), lower: LOWER[slot], reach: R.reach };
  }
  return J;
}

/**
 * Each vertex of a drape (D: sim/clothDrape.js's: pos in the bind pose, si and sw by names[], n) its fold: slot (FOLD_SLOTS'
 * index, −1 none), weight 0..1, its side 0 (convex) .. 1 (concave), its phase along the limb (m, aslant by folds.slant).
 * brk: the drape's hemNearness over folds.break.reach (the break: the trousers' shins and ankles near their hem, under folds.break.below m). A shell (the
 * boots) folds nowhere. names: the bones' names si indexes (sim/clothDrape.js BONE_NAMES).
 */
export function foldAttributes(D, joints, names, brk = null) {
  const n = D.n, out = new Float32Array(n * 4);
  const B = FOLDS.break, slant = FOLDS.slant ?? 0;
  for (let i = 0; i < n; i++) out[i * 4] = -1;
  if (D.shell) return out;
  const p = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    p[0] = D.pos[i * 3];
    p[1] = D.pos[i * 3 + 1];
    p[2] = D.pos[i * 3 + 2];
    // (his strongest bone)
    let best = 0;
    for (let k = 1; k < 4; k++) if (D.sw[i * 4 + k] > D.sw[i * 4 + best]) best = k;
    const bone = names[D.si[i * 4 + best]];
    let top = 0, slotTop = -1, side = 0, phase = 0;
    for (let s = 0; s < 7; s++) {
      const slot = FOLD_SLOTS[s];
      if (!SLOT_BONES[slot].includes(bone)) continue;
      const J = joints[slot];
      if (!J) continue;
      // (along its own segment's axis: negative up the limb, positive down it)
      const G = bone === J.lower ? J.lo : J.up;
      const d = sub(p, J.mid);
      const t = dot(d, G.axis);
      const w = Math.exp(-((t / J.reach) ** 2));
      if (w <= top) continue;
      const r = sub(d, [G.axis[0] * t, G.axis[1] * t, G.axis[2] * t]);
      const rn = nrm(r);
      top = w;
      slotTop = s;
      side = sm(-0.2, 0.7, dot(rn, G.inner));
      phase = t + slant * dot(r, G.across);
    }
    // the trousers' break over the boot: the shins (and what the feet carry of them) near the hem, low on the leg
    if (brk && B && /^(shin|foot)[LR]$/.test(bone) && p[1] < B.below) {
      const w = Math.max(0, Math.min(1, brk[i]));
      if (w > top) {
        top = w;
        slotTop = 7;
        side = 0.5 + 0.5 * sm(-0.3, 0.8, nrm([p[0] - (p[0] < 0 ? -0.12 : 0.12), 0, p[2]])[2]);
        phase = p[1] + slant * 0.5 * p[0];
      }
    }
    if (slotTop < 0 || top < 0.02) continue;
    out[i * 4] = slotTop;
    out[i * 4 + 1] = top;
    out[i * 4 + 2] = side;
    out[i * 4 + 3] = phase;
  }
  return out;
}

/**
 * Each vertex's nearness to an open edge of its panel (a hem, a cuff, the collar, an opening: a border edge (a triangle edge
 * used once) whose two ends are not both seam vertices (D.seams: v, j0, j1, f fours)): 1 − its distance (m, in the pattern)
 * over reach, 0 past it. A shell (the boots: no pattern) by its triangles' border alone (its shaft's top).
 */
export function hemNearness(D, reach = HEM.reach) {
  const n = D.n, uv = D.uv, idx = D.idx, P = D.panel;
  const out = new Float32Array(n);
  if (!uv || !idx || !n) return out;
  const seam = new Uint8Array(n);
  const SM = D.seams;
  for (let s = 0; s < (SM?.length ?? 0); s += 4) seam[SM[s]] = seam[SM[s + 1]] = seam[SM[s + 2]] = 1;
  const pan = (i) => (P ? P[i] : 0);
  const count = new Map();
  for (let t = 0; t < idx.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = idx[t + k], b = idx[t + ((k + 1) % 3)];
      const key = a < b ? a * n + b : b * n + a;
      count.set(key, (count.get(key) ?? 0) + 1);
    }
  const R = reach, grid = new Map();
  const cellKey = (p, cx, cy) => `${p}|${cx}|${cy}`;
  let open = 0;
  for (const [key, c] of count) {
    if (c !== 1) continue;
    const a = Math.floor(key / n), b = key - a * n;
    if (pan(a) !== pan(b) || (seam[a] && seam[b])) continue;
    open++;
    const x0 = Math.floor(Math.min(uv[a * 2], uv[b * 2]) / R), x1 = Math.floor(Math.max(uv[a * 2], uv[b * 2]) / R);
    const y0 = Math.floor(Math.min(uv[a * 2 + 1], uv[b * 2 + 1]) / R), y1 = Math.floor(Math.max(uv[a * 2 + 1], uv[b * 2 + 1]) / R);
    for (let cx = x0; cx <= x1; cx++)
      for (let cy = y0; cy <= y1; cy++) {
        const k = cellKey(pan(a), cx, cy);
        let L = grid.get(k);
        if (!L) grid.set(k, (L = []));
        L.push(a, b);
      }
  }
  if (!open) return out;
  for (let i = 0; i < n; i++) {
    const px = uv[i * 2], py = uv[i * 2 + 1];
    const cx = Math.floor(px / R), cy = Math.floor(py / R);
    let best = R;
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++) {
        const L = grid.get(cellKey(pan(i), cx + dx, cy + dy));
        if (!L) continue;
        for (let s = 0; s < L.length; s += 2) {
          const a = L[s], b = L[s + 1];
          const ax = uv[a * 2], ay = uv[a * 2 + 1], ex = uv[b * 2] - ax, ey = uv[b * 2 + 1] - ay;
          const l2 = ex * ex + ey * ey;
          const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * ex + (py - ay) * ey) / l2)) : 0;
          const d = Math.hypot(px - ax - ex * t, py - ay - ey * t);
          if (d < best) best = d;
        }
      }
    out[i] = 1 - best / R;
  }
  return out;
}

/** The quality's share of the folds and hems (folds.tiers by the tier's name; 1 where it has none). */
export const tierFolds = (name) => FOLDS.tiers?.[name] ?? 1;

/**
 * The vertex stage's outward puff (m) for one vertex's aFold (a: [slot, weight, side, phase]) with the slots' depths and
 * the quality's share K (the shader's own sum: CLOTH_FOLD_VERT). Never negative: the cloth only bunches outward.
 */
export function foldAmount(a, depths, K = 1) {
  if (!(a[0] > -0.5)) return 0;
  const d = depths[Math.round(a[0])] ?? 0;
  return Math.max(0, d * a[1] * (FOLDS.convex + (1 - FOLDS.convex) * a[2]) * K);
}
export const foldPuff = (a, depths, K = 1) => foldAmount(a, depths, K) * FOLDS.puff;

/* ---------------------------------------------------------------- the shader's pieces (operator/clothFigure.js) */
// (the stages' declarations are clothFigure.js's own, beside the rest of its patch's: CLOTH_FOLD_DECL, CLOTH_FOLD_FRAG_DECL there:
// aFold, aHem; uFoldA, uFoldB the eight slots' depths; uFoldK (wave m, the convex side's share, puff m, the quality's share);
// uHemK.x the hem's lift (m); uFoldF, uHemF the fragment's; vFd)
/**
 * The vertex stage (after `transformed` is set, before the skinning): the fold's amount (vFd.x), its phase in waves
 * (vFd.y, wandering a little over the cloth), the hem's nearness (vFd.z); the cloth puffed out where it bunches and its
 * open edge stood out by its thickness (both along the bind normal, outward only).
 */
export const CLOTH_FOLD_VERT = `
{float fdF=0.;if(aFold.x>-.5){int fs=int(aFold.x+.5);vec4 fv=fs<4?uFoldA:uFoldB;fdF=max(0.,fv[fs<4?fs:fs-4]*aFold.y*mix(uFoldK.y,1.,aFold.z)*uFoldK.w);}
 float fdP=aFold.w/uFoldK.x+.35*sin(position.x*31.+position.z*23.)+.3*sin(position.y*19.+position.x*13.);
 vFd=vec3(fdF,fdP,aHem*uFoldK.w);
 transformed+=normal*(fdF*uFoldK.z+aHem*aHem*uHemK.x*uFoldK.w);}`;
/**
 * The fragment's colour part (outside any branch: the height's derivatives taken here): the folds' ridges round the limb
 * and the hem's roll as one height fdH (m), faded under ~2 pixels (fw: the pattern's footprint, m); the valleys' and the
 * groove's darkening, the cloth's inside past the edge darker. extra: a height of the caller's added (m: a boot's laces). uFoldF: x relief (m), y ao; uHemF: x width (m), y relief
 * (m), z groove's darkening, w the inside's colour (×).
 */
export const CLOTH_FOLD_FRAG = (fw, extra = '0.') => `
 {float fa=1.-smoothstep(.3,.7,${fw}/uFoldK.x);float rg=.5+.5*cos(6.2831853*vFd.y);
  float hu=(1.-clamp(vFd.z,0.,1.))*${(HEM.reach).toFixed(4)};float ha=1.-smoothstep(.3,.7,${fw}/uHemF.x);
  float lip=hu<uHemF.x?sin(3.14159*hu/uHemF.x):0.;float gr=exp(-pow((hu-uHemF.x)/(.22*uHemF.x),2.))*step(.001,vFd.z);
  fdH=vFd.x*rg*fa*uFoldF.x+lip*ha*uHemF.y*step(.001,vFd.z)+${extra};fdDx=dFdx(fdH);fdDy=dFdy(fdH);
  diffuseColor.rgb*=(1.-uFoldF.y*vFd.x*mix(.5,1.-rg,fa))*(1.-uHemF.z*gr*mix(.4,1.,ha));
  if(!gl_FrontFacing)diffuseColor.rgb*=mix(1.,uHemF.w,clamp(vFd.z*1.6,0.,1.));}`;
/** The fragment's normal part (after the fabric's relief): the fold and hem height as a bump (Mikkelsen's surface gradient). */
export const CLOTH_FOLD_NORMAL = `
 {vec3 fq1=dFdx(-vViewPosition),fq2=dFdy(-vViewPosition);vec3 s1=cross(fq2,normal),s2=cross(normal,fq1);float fde=dot(fq1,s1);
  if(abs(fde)>0.)normal=normalize(abs(fde)*normal-sign(fde)*(fdDx*s1+fdDy*s2));}`;
