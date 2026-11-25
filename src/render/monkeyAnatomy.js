import { BONES as APE_BONES } from './apeAnatomy.js';

/**
 * A monkey's anatomy (render/monkeys.js sculpts it: render/creatureSculpt.js, render/sculpt.js), in
 * the great apes' form (render/apeAnatomy.js): the same skeleton (so render/apePose.js solves its
 * limbs to their aims, its face moves by the same bones: render/apeFace.js) and a tail of five
 * bones from the root of the spine; its body as the masses that make it: the narrow pelvis and
 * the rump (a macaque's bare pink sitting pads), the lean belly, the deep narrow chest, the
 * shoulder blades, the slim limbs with their muscles, hands in proportion (a narrow palm, four
 * long slender fingers of two joints, a short thumb), long grasping feet (the big toe out to the
 * side, a thumb of its own), the tail tapering; the head: a round cranium, the brow over the
 * forward-facing eyes in their sockets, the face's bare plate, the muzzle (a macaque's longer),
 * the nose, the lips' line, the jaw, the ears.
 *
 * In its bind pose it stands upright, arms down and a little out (metres for a size-1 macaque:
 * 0.5 m head and body, 0.6 m stood up). A build (MONKEY_BUILDS) makes of it a macaque, a capuchin,
 * a langur: its head, its muzzle, its tail's length, its colours (a macaque's olive-brown with a
 * pink face, a capuchin's dark coat with a cream face, throat and shoulders under a dark cap, a
 * langur's grey with a black face, hands and feet).
 *
 *   MBONES, MBI          the apes' bones and the tail's; name → index
 *   MONKEY_BUILDS        macaque, capuchin, langur
 *   monkeyRest(build)    the bones' places at rest
 *   monkeyPrims(build)   { body, head, hands: [L, R], feet: [L, R] } for sculpt()
 *   monkeyFace(build)    its face's parts for creatureSculpt.js (as apeAnatomy.js faceOf)
 */
export const TAIL = ['tail1', 'tail2', 'tail3', 'tail4', 'tail5'];
export const MBONES = [...APE_BONES, ['tail1', 'pelvis'], ['tail2', 'tail1'], ['tail3', 'tail2'], ['tail4', 'tail3'], ['tail5', 'tail4']];
export const MBI = Object.fromEntries(MBONES.map(([n], i) => [n, i]));

// (linear colours)
export const MONKEY_BUILDS = {
  macaque: { head: 1, muzzle: 1.25, tail: 0.2, ears: 1, brow: 1, back: [0.13, 0.085, 0.045], belly: [0.24, 0.19, 0.13], face: [0.3, 0.13, 0.095], hands: [0.12, 0.07, 0.05], mantle: null, cap: null, pads: [0.4, 0.15, 0.12], fur: 0.012, eye: [0.2, 0.09, 0.03] },
  capuchin: { head: 1.04, muzzle: 0.8, tail: 0.45, ears: 0.9, brow: 0.8, back: [0.085, 0.055, 0.035], belly: [0.15, 0.1, 0.06], face: [0.3, 0.19, 0.14], hands: [0.06, 0.04, 0.03], mantle: [0.5, 0.4, 0.27], cap: [0.03, 0.022, 0.016], pads: null, fur: 0.014, eye: [0.07, 0.035, 0.015] },
  langur: { head: 0.98, muzzle: 0.85, tail: 0.75, ears: 0.9, brow: 1.25, back: [0.45, 0.45, 0.43], belly: [0.66, 0.65, 0.62], face: [0.025, 0.022, 0.022], hands: [0.03, 0.028, 0.028], mantle: [0.58, 0.57, 0.54], cap: null, pads: null, fur: 0.016, eye: [0.1, 0.05, 0.02] },
};
export const monkeyBuild = (species, coat) => (MONKEY_BUILDS[coat] ? coat : MONKEY_BUILDS[species] ? species : 'macaque');

const unit = (a) => {
  const L = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / L, a[1] / L, a[2] / L];
};
const along = (p, d, k) => [p[0] + d[0] * k, p[1] + d[1] * k, p[2] + d[2] * k];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const ARM = unit([0.68, -1, 0]); // (the left arm's line at rest: down and well out, clear of the chest even on a coarse grid)
const PALM = unit([-1, -0.68, 0]); // (its palm's way: in towards the body)

/** The joints (the left side's) of a build. */
function joints(B) {
  const SH = [0.068, 0.578, 0.0];
  const EL = along(SH, ARM, 0.135);
  const WR = along(EL, ARM, 0.128);
  const KN = along(WR, ARM, 0.042);
  const F1 = along(KN, ARM, 0.022);
  const TH = add(along(WR, ARM, 0.014), [PALM[0] * 0.006, PALM[1] * 0.006, 0.011]);
  const hk = B.head, mz = B.muzzle;
  const HP = [0, 0.635, 0.02];
  const h = (x, y, z) => [HP[0] + x * hk, HP[1] + y * hk, HP[2] + z * hk];
  return {
    pelvis: [0, 0.36, 0], spine1: [0, 0.43, 0.004], spine2: [0, 0.515, 0.008], neck: [0, 0.59, 0.012], head: HP, jaw: h(0, -0.006, 0.028),
    clav: [0.018, 0.582, 0.012], SH, EL, WR, KN, F1, TH,
    HIP: [0.048, 0.335, 0.0], KNEE: [0.054, 0.19, 0.022], ANK: [0.05, 0.048, -0.004], TOE: [0.053, 0.012, 0.072],
    h, hk, mz,
    // the face's: the eye, the brow, the lips, the corner, the mouth's line
    eye: h(0.0155, 0.029, 0.0355), brow: h(0.018, 0.047, 0.042), lipUp: h(0, -0.004, 0.053 + 0.013 * mz), lipLo: h(0, -0.015, 0.05 + 0.013 * mz), corner: h(0.016, -0.008, 0.046 + 0.012 * mz), mouth: h(0, -0.009, 0.058 + 0.013 * mz),
  };
}

/** The bones' places at rest (the tail straight out behind, level). */
export function monkeyRest(build) {
  const B = MONKEY_BUILDS[build] ?? MONKEY_BUILDS.macaque;
  const J = joints(B);
  const P = {
    root: [0, 0, 0], pelvis: J.pelvis, spine1: J.spine1, spine2: J.spine2, neck: J.neck, head: J.head, jaw: J.jaw,
    clavL: J.clav, upperArmL: J.SH, foreArmL: J.EL, handL: J.WR, fingAL: J.KN, fingBL: J.F1, thumbL: J.TH,
    thighL: J.HIP, shinL: J.KNEE, footL: J.ANK, toesL: J.TOE,
    browL: J.brow, lidL: J.eye, eyeL: J.eye, lipUp: J.lipUp, lipLo: J.lipLo, cornerL: J.corner,
  };
  for (const k of Object.keys(P)) if (k.endsWith('L')) P[k.slice(0, -1) + 'R'] = [-P[k][0], P[k][1], P[k][2]];
  const seg = B.tail / TAIL.length;
  TAIL.forEach((n, i) => (P[n] = [0, 0.352, -0.05 - seg * i]));
  return MBONES.map(([n]) => P[n]);
}

/** Its face's parts for render/creatureSculpt.js (apeAnatomy.js faceOf's fields). */
export function monkeyFace(build) {
  const B = MONKEY_BUILDS[build] ?? MONKEY_BUILDS.macaque;
  const J = joints(B);
  const hk = B.head;
  return {
    eye: J.eye, re: 0.0062 * hk, eyeAx: [0.08, -0.04, 1], lid: B.face, lidEdge: B.face.map((c) => c * 0.4), iris: B.eye, sclera: 0.45,
    mouth: J.mouth, mw: 0.0165 * hk, depth: 0.024 * hk, front: J.mouth[2] - 0.022 * hk,
    teeth: { w: 0.0125 * hk, r: 0.0017 * hk, len: 0.0035 * hk, canine: (build === 'langur' ? 2 : 2.4) * 0.0035 * hk, back: 0.005 * hk },
    inside: [0.03, 0.02, 0.01], hk: hk * 0.4,
  };
}

/** The prims of a build, each part's own list (index into MBI). */
export function monkeyPrims(build) {
  const B = MONKEY_BUILDS[build] ?? MONKEY_BUILDS.macaque;
  const J = joints(B);
  const BI = MBI;
  const FUR = B.back, fk = B.fur;
  const cap = (a, b2, ra, rb, o = {}) => ({ type: 'cap', a, b: b2, ra, rb, k: 0.012, col: FUR, fur: fk, bare: 0, ...o });
  const ell = (c, r, o = {}) => ({ type: 'ell', c, r, k: 0.012, col: FUR, fur: fk, bare: 0, ...o });
  const bare = { col: B.hands, fur: 0, bare: 1 };
  const M = { mid: true };
  const mirror = (list) => {
    const out = [];
    for (const p of list) {
      out.push(p);
      if (p.mid) continue;
      const q = { ...p };
      for (const key of ['a', 'b', 'c', 'ax', 'ax2']) if (q[key]) q[key] = [-q[key][0], q[key][1], q[key][2]];
      const sw = (i) => {
        const n = MBONES[i][0];
        return n.endsWith('L') ? BI[n.slice(0, -1) + 'R'] : i;
      };
      if (Array.isArray(q.bone)) q.bone = q.bone.map(([i, k]) => [sw(i), k]);
      else if (q.bone != null) q.bone = sw(q.bone);
      if (q.boneB != null) q.boneB = sw(q.boneB);
      out.push(q);
    }
    return out;
  };
  const { SH, EL, WR, KN, F1, TH, HIP, KNEE, ANK, TOE } = J;
  const chest = B.mantle ?? B.belly;
  /* the trunk, the arms to the wrist, the legs to the ankle, the tail */
  const body = mirror([
    // the pelvis and the rump; a macaque's sitting pads, bare
    ell([0, 0.36, -0.008], [0.056, 0.05, 0.046], { ...M, bone: BI.pelvis, k: 0.02 }),
    ell([0.026, 0.343, -0.03], [0.03, 0.036, 0.03], { bone: BI.pelvis, k: 0.015 }),
    ...(B.pads ? [ell([0.02, 0.322, -0.042], [0.014, 0.012, 0.007], { bone: BI.pelvis, k: 0.006, col: B.pads, fur: 0, bare: 1 })] : []),
    // the belly, lean; the chest deep and narrow; the shoulder blades
    ell([0, 0.43, 0.014], [0.054, 0.062, 0.05], { ...M, bone: [[BI.spine1, 0.75], [BI.pelvis, 0.25]], k: 0.025, col: B.belly }),
    ell([0, 0.43, -0.022], [0.05, 0.06, 0.035], { ...M, bone: BI.spine1, k: 0.025 }),
    ell([0, 0.51, 0.004], [0.063, 0.07, 0.054], { ...M, bone: BI.spine2, k: 0.025 }),
    ell([0, 0.52, 0.04], [0.042, 0.05, 0.024], { ...M, bone: BI.spine2, k: 0.02, col: chest }),
    ell([0.03, 0.54, -0.036], [0.03, 0.042, 0.018], { bone: BI.spine2, k: 0.018, ax: [0.25, 1, 0] }),
    // the trapezius to the neck; the neck
    ell([0.028, 0.574, -0.008], [0.045, 0.022, 0.033], { bone: [[BI.spine2, 0.6], [BI.neck, 0.4]], k: 0.02, ax: [-0.5, 1, 0] }),
    cap([0, 0.56, 0.006], [0, 0.635, 0.02], 0.03, 0.027, { ...M, bone: BI.spine2, boneB: BI.neck, joint: [0.15, 0.7], k: 0.015, col: B.mantle ?? FUR }),
    // the shoulder: the collar's line and the deltoid
    cap([0.016, 0.578, 0.012], along(SH, [-1, 0, 0], 0.01), 0.018, 0.024, { bone: BI.spine2, boneB: BI.clavL, joint: [0.2, 0.9], k: 0.012, col: B.mantle ?? FUR }),
    ell(add(SH, [0.004, -0.006, 0]), [0.025, 0.033, 0.027], { bone: [[BI.upperArmL, 0.6], [BI.clavL, 0.4]], k: 0.012, ax: ARM, col: B.mantle ?? FUR }),
    // the upper arm and its muscles; the elbow; the forearm, slimmer to the wrist
    cap(SH, EL, 0.021, 0.017, { bone: BI.upperArmL, k: 0.01, col: B.mantle ?? FUR, w: 0.03 }),
    ell(add(along(SH, ARM, 0.065), [0, 0, 0.008]), [0.014, 0.04, 0.015], { bone: BI.upperArmL, k: 0.008, ax: ARM }),
    ell(add(along(SH, ARM, 0.06), [0.003, 0, -0.01]), [0.015, 0.045, 0.015], { bone: BI.upperArmL, k: 0.008, ax: ARM }),
    cap(along(SH, ARM, 0.11), along(EL, ARM, 0.03), 0.016, 0.017, { bone: BI.upperArmL, boneB: BI.foreArmL, joint: [0.3, 0.7], k: 0.008 }),
    cap(EL, WR, 0.018, 0.012, { bone: BI.foreArmL, k: 0.008 }),
    ell(add(along(EL, ARM, 0.035), [0.002, 0, 0.003]), [0.017, 0.042, 0.018], { bone: BI.foreArmL, k: 0.008, ax: ARM }),
    // the thigh and its muscles; the knee; the shin and its calf
    cap(HIP, KNEE, 0.034, 0.022, { bone: BI.pelvis, boneB: BI.thighL, joint: [0.08, 0.5], k: 0.014, w: 0.03 }),
    ell([0.054, 0.27, 0.014], [0.024, 0.055, 0.024], { bone: BI.thighL, k: 0.01, ax: [0.05, -1, 0.15] }),
    ell([0.052, 0.275, -0.016], [0.024, 0.055, 0.022], { bone: BI.thighL, k: 0.01, ax: [0.05, -1, 0.15] }),
    cap(along(HIP, [0.05, -1, 0.15], 0.1), along(KNEE, [-0.03, -1, -0.18], 0.03), 0.022, 0.02, { bone: BI.thighL, boneB: BI.shinL, joint: [0.3, 0.8], k: 0.008 }),
    cap(KNEE, ANK, 0.02, 0.012, { bone: BI.shinL, k: 0.008 }),
    ell([0.053, 0.135, -0.004], [0.017, 0.04, 0.019], { bone: BI.shinL, k: 0.008, ax: [-0.03, -1, -0.18] }),
  ]);
  // the tail: from the root of the spine, tapering, each stretch carried from one bone to the next
  const R = monkeyRest(build);
  const tp = [[0, 0.355, -0.035], ...TAIL.map((n) => R[BI[n]]), add(R[BI.tail5], [0, 0, -B.tail / TAIL.length])];
  const tr = (i) => 0.017 * (1 - 0.7 * (i / (tp.length - 1))) + 0.004 * (B.tail < 0.3 ? 1 : 0);
  for (let i = 0; i < tp.length - 1; i++) {
    const bA = i === 0 ? BI.pelvis : BI[TAIL[i - 1]], bB = BI[TAIL[Math.min(i, TAIL.length - 1)]];
    body.push(cap(tp[i], tp[i + 1], tr(i), tr(i + 1), { ...M, bone: bA, boneB: bB, joint: [0.0, 0.6], k: 0.006, fur: fk * (i === tp.length - 2 && B.tail > 0.5 ? 1.6 : 1) }));
  }

  /* the head */
  const { h, hk, mz } = J;
  const hr = (x, y, z) => [x * hk, y * hk, z * hk];
  const FACE = { col: B.face, fur: 0, bare: 1, bone: BI.head };
  const HAIR = { bone: BI.head, fur: fk * 0.7, col: B.cap ?? FUR };
  const SIDE = { bone: BI.head, fur: fk * 0.8, col: B.mantle ?? FUR };
  const head = mirror([
    cap([0, 0.585, 0.01], [0, 0.635, 0.02], 0.028, 0.026, { ...M, bone: BI.neck, k: 0.012, col: B.mantle ?? FUR }),
    // the cranium (round, big against the face), the back of the skull
    ell(h(0, 0.036, -0.004), hr(0.04, 0.038, 0.046), { ...M, ...HAIR, k: 0.012 }),
    ell(h(0, 0.026, -0.028), hr(0.036, 0.034, 0.03), { ...M, bone: [[BI.head, 0.75], [BI.neck, 0.25]], fur: fk * 0.8, k: 0.014 }),
    // the cheeks and the sides of the face (a capuchin's cream, a langur's grey whiskers)
    ell(h(0.026, 0.012, 0.022), hr(0.016, 0.022, 0.02), { ...SIDE, k: 0.01 }),
    // the face's plate, bare
    ell(h(0, 0.022, 0.034), hr(0.025, 0.027, 0.015), { ...M, ...FACE, k: 0.008 }),
    // the brow over the eyes
    cap(h(0.004, 0.047, 0.043), h(0.028, 0.044, 0.036), 0.0072 * hk * B.brow, 0.0058 * hk * B.brow, { ...FACE, bone: [[BI.browL, 0.85], [BI.head, 0.15]], k: 0.005 }),
    // the muzzle; the nose on it; the upper lip; the jaw, the lower lip, the chin
    ell(h(0, 0.002, 0.04 + 0.01 * mz), hr(0.021, 0.018, 0.022 * mz), { ...M, ...FACE, k: 0.008 }),
    ell(h(0, 0.016, 0.05 + 0.014 * mz), hr(0.009, 0.007, 0.008), { ...M, ...FACE, k: 0.005 }),
    ell(h(0, -0.003, 0.048 + 0.013 * mz), hr(0.017, 0.008, 0.011), { ...M, ...FACE, bone: [[BI.lipUp, 0.8], [BI.head, 0.2]], k: 0.005 }),
    ell(h(0.015, -0.008, 0.042 + 0.012 * mz), hr(0.005, 0.006, 0.006), { ...FACE, bone: [[BI.cornerL, 0.7], [BI.head, 0.3]], k: 0.005 }),
    ell(h(0, -0.02, 0.03 + 0.01 * mz), hr(0.022, 0.011, 0.03 * mz), { ...M, ...FACE, bone: BI.jaw, k: 0.006 }),
    ell(h(0, -0.014, 0.046 + 0.012 * mz), hr(0.015, 0.006, 0.009), { ...M, ...FACE, bone: [[BI.lipLo, 0.8], [BI.jaw, 0.2]], k: 0.004 }),
    ell(h(0.02, -0.012, 0.012), hr(0.012, 0.016, 0.02), { ...SIDE, bone: [[BI.jaw, 0.6], [BI.head, 0.4]], k: 0.01 }),
    // the ears: round, out at the sides
    ell(h(0.04, 0.026, -0.004), hr(0.0035, 0.013 * B.ears, 0.011 * B.ears), { ...FACE, col: B.face.map((c) => c * 0.8), k: 0.004, ax: [0.3, 1, 0] }),
    // the eye sockets, the eyes in them; the nostrils; the mouth's line
    // (the eyeballs are built, not sculpted: render/creatureSculpt.js faceParts)
    { type: 'ell', c: h(0.0155, 0.029, 0.042), r: hr(0.0095, 0.0072, 0.0095), k: 0.003, carve: true, dark: 0.7 },
    { type: 'ell', c: h(0.0045, 0.0135, 0.057 + 0.014 * mz), r: hr(0.003, 0.0022, 0.004), k: 0.0015, carve: true, dark: 0.9, ax: [0.4, 1, 0] },
    { type: 'ell', c: h(0, -0.009, 0.058 + 0.013 * mz), r: hr(0.017, 0.0014, 0.012), k: 0.0015, carve: true, dark: 0.75, mid: true },
  ]);

  /* a hand: the wrist, the narrow palm, four long slender fingers of two joints, the short thumb */
  const zf = [-0.0117, -0.0039, 0.0039, 0.0117], lf = [0.85, 1, 1.04, 0.95];
  const hand = [
    cap(along(WR, ARM, -0.025), along(WR, ARM, 0.008), 0.0125, 0.012, { bone: BI.foreArmL, boneB: BI.handL, joint: [0.6, 1], k: 0.005 }),
    ell(along(WR, ARM, 0.022), [0.0072, 0.024, 0.0165], { ...bare, bone: BI.handL, k: 0.004, ax: ARM }),
    ell(add(along(WR, ARM, 0.02), [-PALM[0] * 0.003, -PALM[1] * 0.003, 0]), [0.0058, 0.022, 0.015], { bone: BI.handL, k: 0.004, ax: ARM, fur: fk * 0.5 }),
  ];
  zf.forEach((z, i) => {
    const kn = add(along(KN, ARM, (lf[i] - 1) * 0.01), [0, 0, z]);
    const f1 = add(along(F1, ARM, (lf[i] - 1) * 0.02), [0, 0, z * 1.08]);
    const tip = add(along(F1, ARM, 0.022 * lf[i] + (lf[i] - 1) * 0.02), [0, 0, z * 1.14]);
    hand.push(cap(kn, f1, 0.0037, 0.0033, { ...bare, bone: BI.handL, boneB: BI.fingAL, joint: [0.0, 0.35], k: 0.0016, w: 0.004 }));
    hand.push(cap(f1, tip, 0.0032, 0.0026, { ...bare, bone: BI.fingAL, boneB: BI.fingBL, joint: [0.0, 0.3], k: 0.0014, w: 0.004 }));
  });
  const thTip = add(TH, [ARM[0] * 0.016 + PALM[0] * 0.008, ARM[1] * 0.016 + PALM[1] * 0.008, 0.014]);
  hand.push(cap(TH, thTip, 0.0042, 0.0034, { ...bare, bone: BI.handL, boneB: BI.thumbL, joint: [0.0, 0.3], k: 0.0018, w: 0.004 }));
  const hands = [hand, mirror(hand).filter((_, i) => i % 2 === 1)];

  /* a foot: the ankle, the heel, the long sole, four long toes, the big toe out to the side (it grasps) */
  const foot = [
    cap(along(ANK, [0.03, 1, 0.18], 0.025), ANK, 0.0125, 0.012, { bone: BI.shinL, boneB: BI.footL, joint: [0.5, 1], k: 0.005 }),
    ell([0.05, 0.022, -0.004], [0.012, 0.014, 0.016], { ...bare, bone: BI.footL, k: 0.005 }),
    ell([0.051, 0.014, 0.032], [0.015, 0.008, 0.036], { ...bare, bone: BI.footL, k: 0.005 }),
    ell([0.051, 0.022, 0.026], [0.012, 0.007, 0.03], { bone: BI.footL, k: 0.004, fur: fk * 0.5 }),
    cap([0.04, 0.012, 0.02], [0.022, 0.009, 0.05], 0.0055, 0.0042, { ...bare, bone: BI.footL, k: 0.002, w: 0.004 }),
  ];
  [-0.009, -0.002, 0.005, 0.012].forEach((x, i) => {
    const a = [TOE[0] + x, 0.01, TOE[2] - 0.004 * i], t = [TOE[0] + x * 1.2, 0.007, TOE[2] + 0.03 - 0.004 * i];
    foot.push(cap(a, t, 0.0042, 0.0034, { ...bare, bone: BI.footL, boneB: BI.toesL, joint: [0.0, 0.35], k: 0.0016, w: 0.004 }));
  });
  const feet = [foot, mirror(foot).filter((_, i) => i % 2 === 1)];
  return { body, head, hands, feet, joints: J, build: B };
}
