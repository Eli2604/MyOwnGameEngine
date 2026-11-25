/**
 * A great ape's anatomy (render/apes.js sculpts it: render/sculpt.js): its skeleton, and its body
 * as the masses that make it: the pelvis, the pot belly, the barrel of the ribs, the pectorals,
 * the trapezius and the great hump of neck muscle up to the skull's crest, the deltoids, the
 * biceps and triceps, the heavy forearms, the hands (a palm, four fingers of two joints each and a
 * short thumb: fingers that can curl onto their knuckles), the short bowed legs, the feet with
 * their grasping big toe; the head: the cranium and its sagittal crest (a silverback's), the brow
 * ridge over deep-set eyes, the cheek bones, the muzzle pushed forward, the broad flat nose with
 * its flared nostrils, the lips' line, the heavy jaw (its own bone: it opens), the small ears.
 *
 * In its bind pose it stands upright, its arms down and a little out (so the skin of an arm is
 * its own), metres for a silverback (1.7 m standing; arms a third longer than its legs: its
 * knuckles reach the ground with its back at a slope). A build (BUILDS) makes of it a silverback,
 * a blackback, a female, a young one, a chimpanzee: its bulk, its crest, its belly, the size of
 * its head and ears, its saddle of silver hair, its colours.
 *
 * Its face moves (render/apeFace.js; apePose.js solves them): bones of its own for the brows, the
 * upper lids (over the eyes: render/creatureSculpt.js adds them), the upper lip, the lower lip
 * (on the jaw), the mouth's corners; the mouth cut along its line, its inside and its teeth.
 *
 *   BONES            [name, parent]; BI: name → index (the face's bones last)
 *   faceOf(build)    where its face's parts are (the eyes, the mouth's line, the teeth): creatureSculpt.js
 *   restOf(build)    the bones' places at rest: [[x, y, z]]
 *   primsOf(build)   { body, head, hands: [L, R], feet: [L, R] }: each a list of prims for sculpt()
 *   BUILDS           silverback, blackback, female, young, chimpanzee (and its female, its young)
 */
export const BONES = [
  ['root', null], ['pelvis', 'root'], ['spine1', 'pelvis'], ['spine2', 'spine1'], ['neck', 'spine2'], ['head', 'neck'], ['jaw', 'head'],
  ['clavL', 'spine2'], ['upperArmL', 'clavL'], ['foreArmL', 'upperArmL'], ['handL', 'foreArmL'], ['fingAL', 'handL'], ['fingBL', 'fingAL'], ['thumbL', 'handL'],
  ['clavR', 'spine2'], ['upperArmR', 'clavR'], ['foreArmR', 'upperArmR'], ['handR', 'foreArmR'], ['fingAR', 'handR'], ['fingBR', 'fingAR'], ['thumbR', 'handR'],
  ['thighL', 'pelvis'], ['shinL', 'thighL'], ['footL', 'shinL'], ['toesL', 'footL'],
  ['thighR', 'pelvis'], ['shinR', 'thighR'], ['footR', 'shinR'], ['toesR', 'footR'],
  // the face (render/apeFace.js): the brows, the upper lids, the lips, the mouth's corners
  ['browL', 'head'], ['browR', 'head'], ['lidL', 'head'], ['lidR', 'head'], ['lipUp', 'head'], ['lipLo', 'jaw'], ['cornerL', 'head'], ['cornerR', 'head'],
  // the eyes (their gaze)
  ['eyeL', 'head'], ['eyeR', 'head'],
];
export const BI = Object.fromEntries(BONES.map(([n], i) => [n, i]));

// (linear colours) a gorilla's black coat and black leathery skin; a silverback's saddle; a chimpanzee's paler face
// (black hair is not a black hole: about 5% of the light back off its strands, more in its sheen: render/apes.js coatMaterial)
const BLACK = [0.05, 0.047, 0.048], SKIN = [0.032, 0.029, 0.029];
export const BUILDS = {
  // bulk: the breadth of its shoulders, chest and arms; crest: the sagittal crest and the neck's hump; belly; head: its head's size
  // against its body; muzzle: how far forward; ears; saddle: the silver of its back; fur: its hair's length (×)
  silverback: { bulk: 1, crest: 1, belly: 1, head: 1, muzzle: 1, ears: 1, saddle: 1, fur: 1, coat: BLACK, skin: SKIN, face: SKIN, limb: 1 },
  blackback: { bulk: 0.93, crest: 0.6, belly: 0.9, head: 1, muzzle: 1, ears: 1, saddle: 0.15, fur: 1, coat: BLACK, skin: SKIN, face: SKIN, limb: 0.97 },
  female: { bulk: 0.86, crest: 0.3, belly: 1.05, head: 1.04, muzzle: 0.95, ears: 1, saddle: 0, fur: 1.05, coat: [0.058, 0.05, 0.045], skin: SKIN, face: SKIN, limb: 0.92 },
  young: { bulk: 0.8, crest: 0.05, belly: 1.0, head: 1.32, muzzle: 0.8, ears: 1.25, saddle: 0, fur: 1.5, coat: [0.06, 0.049, 0.042], skin: SKIN, face: [0.05, 0.043, 0.041], limb: 0.86 },
  chimpanzee: { bulk: 0.84, crest: 0.05, belly: 0.82, head: 1.06, muzzle: 0.95, ears: 2.3, saddle: 0, fur: 1.25, coat: [0.046, 0.041, 0.039], skin: [0.05, 0.035, 0.03], face: [0.16, 0.1, 0.075], limb: 0.9, chimp: true },
  chimpanzeeFemale: { bulk: 0.78, crest: 0, belly: 0.86, head: 1.08, muzzle: 0.92, ears: 2.3, saddle: 0, fur: 1.25, coat: [0.046, 0.041, 0.039], skin: [0.05, 0.035, 0.03], face: [0.2, 0.13, 0.1], limb: 0.86, chimp: true },
  chimpanzeeYoung: { bulk: 0.74, crest: 0, belly: 0.9, head: 1.36, muzzle: 0.8, ears: 2.6, saddle: 0, fur: 1.5, coat: [0.05, 0.043, 0.039], skin: [0.2, 0.13, 0.1], face: [0.42, 0.28, 0.2], limb: 0.82, chimp: true },
};
/** The build of a member of a troop (sim/apes.js: its species and its role). */
export function buildOf(species, role) {
  if (species === 'chimpanzee') return role === 'young' ? 'chimpanzeeYoung' : role === 'female' ? 'chimpanzeeFemale' : 'chimpanzee';
  return BUILDS[role] ? role : 'female';
}

const ARM = [0.42, -0.9075, 0]; // (the left arm's line at rest: down and out)
/** The trunk, the arms and the head are written as on longer legs: they sit this much lower, on an ape's short ones. */
export const DY = -0.135;
const low = (p) => [p[0], p[1] + DY, p[2]];
const lowPrim = (q) => (q.leg ? q : { ...q, ...(q.a ? { a: low(q.a), b: low(q.b) } : { c: low(q.c) }) });
const along = (p, d, k) => [p[0] + d[0] * k, p[1] + d[1] * k, p[2] + d[2] * k];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

/** The face's parts at rest (size-1 metres, before the trunk's drop DY): the eye's middle, the brow, the lips, the corner, by the head's place and size. */
function faceJoints(B) {
  const HP = [0, 1.485, 0.07], hk = B.head, mz = B.muzzle;
  const h = (x, y, z) => [HP[0] + x * hk, HP[1] + y * hk, HP[2] + z * hk];
  return {
    eye: h(0.034, 0.086, 0.09), brow: h(0.036, 0.117, 0.092), lipUp: h(0, 0.008, 0.145 * mz + 0.012), lipLo: h(0, -0.022, 0.14 * mz + 0.005),
    corner: h(0.044, -0.006, 0.13 * mz + 0.015), mouth: h(0, -0.006, 0.165 * mz + 0.02), hk, mz,
  };
}

/** The joints (the left side's; the right mirrored) of a build. */
function joints(B) {
  const b = B.bulk;
  const SH = [0.262 * b, 1.335, 0.0];
  const EL = along(SH, ARM, 0.43);
  const WR = along(EL, ARM, 0.4);
  const KN = along(WR, ARM, 0.118);
  const F1 = along(KN, ARM, 0.06);
  const palmN = [-0.9075, -0.42, 0]; // (its palm's way: in towards the body)
  const TH = add(along(WR, ARM, 0.035), [palmN[0] * 0.012, palmN[1] * 0.012, 0.043]);
  return {
    pelvis: [0, 0.8, 0], spine1: [0, 0.93, 0.005], spine2: [0, 1.1, 0.012], neck: [0, 1.4, 0.035], head: [0, 1.485, 0.07], jaw: [0, 1.5, 0.105],
    clav: [0.05, 1.37, 0.03], SH, EL, WR, KN, F1, TH, palmN,
    HIP: [0.14, 0.645, 0.0], KNEE: [0.2, 0.365, 0.045], ANK: [0.18, 0.085, 0.0], TOE: [0.193, 0.03, 0.125],
  };
}

/** The bones' places at rest. */
export function restOf(build) {
  const J = joints(BUILDS[build] ?? BUILDS.silverback);
  const mx = (p) => [-p[0], p[1], p[2]];
  const P = {
    root: [0, 0, 0], pelvis: J.pelvis, spine1: J.spine1, spine2: J.spine2, neck: J.neck, head: J.head, jaw: J.jaw,
    clavL: J.clav, upperArmL: J.SH, foreArmL: J.EL, handL: J.WR, fingAL: J.KN, fingBL: J.F1, thumbL: J.TH,
    thighL: J.HIP, shinL: J.KNEE, footL: J.ANK, toesL: J.TOE,
  };
  const F = faceJoints(BUILDS[build] ?? BUILDS.silverback);
  Object.assign(P, { browL: F.brow, lidL: F.eye, eyeL: F.eye, lipUp: F.lipUp, lipLo: F.lipLo, cornerL: F.corner });
  for (const k of Object.keys(P)) if (!/^(root|thigh|shin|foot|toes)/.test(k)) P[k] = low(P[k]);
  for (const k of Object.keys(P)) if (k.endsWith('L')) P[k.slice(0, -1) + 'R'] = mx(P[k]);
  return BONES.map(([n]) => P[n]);
}

/**
 * Where its face's parts are, in its rest (the sculpt's frame, metres): eye (the left's middle) and
 * its radius re; mouth (the line's middle), its half-width mw, its height y and how deep its
 * inside goes; the teeth (canine: how long). render/creatureSculpt.js cuts and fits them.
 */
export function faceOf(build) {
  const B = BUILDS[build] ?? BUILDS.silverback;
  const F = faceJoints(B);
  const hk = F.hk;
  return {
    eye: low(F.eye), re: 0.0118 * hk, eyeAx: [0.18, -0.05, 1], lid: B.face, lidEdge: B.skin, iris: B.chimp ? [0.08, 0.04, 0.018] : [0.05, 0.026, 0.012], sclera: B.chimp ? 0.55 : 0.35,
    mouth: low(F.mouth), mw: 0.044 * hk, depth: 0.05 * hk, front: low(F.mouth)[2] - 0.05 * hk,
    teeth: { w: 0.034 * hk, r: 0.0045 * hk, len: 0.009 * hk, canine: (build === 'silverback' || build === 'blackback' || build === 'chimpanzee' ? 2.6 : 1.6) * 0.009 * hk, back: 0.012 * hk },
    inside: [0.09, 0.025, 0.025], hk,
  };
}

/** The prims of a build, each part's own list. */
export function primsOf(build) {
  const B = BUILDS[build] ?? BUILDS.silverback;
  const J = joints(B);
  const b = B.bulk, lb = B.limb;
  const furK = B.fur;
  const FUR = B.coat;
  // (the silver of a silverback's back: laid on by where on the body, render/apes.js; here its skin and hair)
  const cap = (a, b2, ra, rb, o = {}) => ({ type: 'cap', a, b: b2, ra, rb, k: 0.03, col: FUR, fur: 0.03 * furK, bare: 0, ...o });
  const ell = (c, r, o = {}) => ({ type: 'ell', c, r, k: 0.03, col: FUR, fur: 0.03 * furK, bare: 0, ...o });
  const bareO = { col: B.skin, fur: 0, bare: 1 };
  const mirror = (list) => {
    const out = [];
    for (const p of list) {
      out.push(p);
      if (p.mid) continue;
      const q = { ...p };
      for (const key of ['a', 'b', 'c', 'ax', 'ax2']) if (q[key]) q[key] = [-q[key][0], q[key][1], q[key][2]];
      const sw = (i) => {
        const n = BONES[i][0];
        return n.endsWith('L') ? BI[n.slice(0, -1) + 'R'] : i;
      };
      if (Array.isArray(q.bone)) q.bone = q.bone.map(([i, k]) => [sw(i), k]);
      else if (q.bone != null) q.bone = sw(q.bone);
      if (q.boneB != null) q.boneB = sw(q.boneB);
      out.push(q);
    }
    return out;
  };
  const M = { mid: true };

  /* the trunk, the arms to the wrist, the legs to the ankle */
  const { SH, EL, WR, KN, F1, TH, palmN, HIP, KNEE, ANK, TOE } = J;
  const chestBare = B.chimp ? 0.25 : 0.75; // (a gorilla's chest all but bare)
  const body = mirror([
    // the pelvis and the rump
    ell([0, 0.82, -0.015], [0.2 * b, 0.15, 0.165], { ...M, bone: BI.pelvis, k: 0.05 }),
    ell([0.095, 0.8, -0.105], [0.115, 0.12, 0.095], { bone: BI.pelvis, k: 0.04, fur: 0.02 * furK }),
    // the belly: a great pot, hanging forward
    ell([0, 0.975, 0.07], [0.235 * b * B.belly, 0.2, 0.215 * B.belly], { ...M, bone: [[BI.spine1, 0.75], [BI.pelvis, 0.25]], k: 0.06, fur: 0.022 * furK }),
    ell([0, 0.93, -0.06], [0.2 * b, 0.17, 0.14], { ...M, bone: BI.spine1, k: 0.06 }),
    // the barrel of the ribs, the shoulder blades' back
    ell([0, 1.17, 0.025], [0.262 * b, 0.215, 0.2], { ...M, bone: BI.spine2, k: 0.06 }),
    ell([0.12, 1.25, -0.105], [0.14 * b, 0.15, 0.08], { bone: BI.spine2, k: 0.05, ax: [0.25, 1, 0] }),
    // the latissimus down the flank
    ell([0.2 * b, 1.1, -0.045], [0.085, 0.19, 0.125], { bone: BI.spine2, k: 0.05 }),
    // the pectorals: two slabs, all but bare
    ell([0.105 * b, 1.245, 0.155], [0.125 * b, 0.095, 0.062], { bone: BI.spine2, k: 0.028, ax: [0.3, 1, 0], col: B.skin, fur: 0.006, bare: chestBare }),
    ell([0, 1.225, 0.165], [0.05, 0.1, 0.045], { ...M, bone: BI.spine2, k: 0.03, col: B.skin, fur: 0.006, bare: chestBare }),
    // the trapezius up to the neck, and the hump of muscle behind it (a silverback's: up to his crest)
    ell([0.1, 1.375, -0.03], [0.16 * b, 0.085, 0.115], { bone: [[BI.spine2, 0.7], [BI.neck, 0.3]], k: 0.06, ax: [-0.6, 1, 0] }),
    ell([0, 1.43, -0.055], [0.105 + 0.03 * B.crest, 0.1 + 0.03 * B.crest, 0.1 + 0.02 * B.crest], { ...M, bone: BI.neck, k: 0.05 }),
    // the neck: short, as thick as the head
    cap([0, 1.36, 0.02], [0, 1.5, 0.07], 0.118, 0.105, { ...M, bone: BI.spine2, boneB: BI.neck, joint: [0.1, 0.6], k: 0.04, fur: 0.025 * furK }),
    // the shoulder: the collar's line and the deltoid's cap
    cap([0.06, 1.365, 0.04], along(SH, [-1, 0, 0], 0.03), 0.07, 0.085 * b, { bone: BI.spine2, boneB: BI.clavL, joint: [0.2, 0.9], k: 0.04 }),
    ell(add(SH, [0.012, -0.01, 0]), [0.105 * b, 0.125 * b, 0.11 * b], { bone: [[BI.upperArmL, 0.55], [BI.clavL, 0.45]], k: 0.04, ax: ARM, fur: 0.035 * furK }),
    // the upper arm: its shaft, the biceps before it, the triceps behind
    cap(SH, EL, 0.078 * b, 0.066 * b, { bone: BI.upperArmL, k: 0.03, fur: 0.045 * furK }),
    ell(add(along(SH, ARM, 0.2), [0, 0, 0.034]), [0.056 * b, 0.13, 0.058 * b], { bone: BI.upperArmL, k: 0.025, ax: ARM, fur: 0.04 * furK }),
    ell(add(along(SH, ARM, 0.19), [0.012, 0.005, -0.04]), [0.06 * b, 0.15, 0.058 * b], { bone: BI.upperArmL, k: 0.025, ax: ARM, fur: 0.05 * furK }),
    // the elbow and the forearm: heavy, long-haired, its muscle near the elbow
    cap(along(SH, ARM, 0.36), along(EL, ARM, 0.09), 0.064 * b, 0.07 * b, { bone: BI.upperArmL, boneB: BI.foreArmL, joint: [0.25, 0.75], k: 0.025, fur: 0.05 * furK }),
    cap(EL, WR, 0.076 * b, 0.05, { bone: BI.foreArmL, k: 0.025, fur: 0.06 * furK }),
    ell(add(along(EL, ARM, 0.11), [0.008, 0, 0.012]), [0.07 * b, 0.14, 0.076 * b], { bone: BI.foreArmL, k: 0.025, ax: ARM, fur: 0.065 * furK }),
    // the thigh: short and thick, the quadriceps before it, the hamstrings behind
    cap(HIP, KNEE, 0.125 * lb, 0.085 * lb, { leg: true, bone: BI.pelvis, boneB: BI.thighL, joint: [0.0, 0.3], k: 0.04, fur: 0.035 * furK }),
    ell([0.165, 0.52, 0.06], [0.085 * lb, 0.14, 0.08 * lb], { leg: true, bone: BI.thighL, k: 0.03, ax: [0.2, -1, 0.14] }),
    ell([0.165, 0.53, -0.05], [0.08 * lb, 0.14, 0.075 * lb], { leg: true, bone: BI.thighL, k: 0.03, ax: [0.2, -1, 0.14] }),
    // the knee, the shin and its calf, the ankle
    cap(along(HIP, [0.2, -1, 0.14], 0.2), along(KNEE, [-0.07, -1, -0.16], 0.08), 0.082 * lb, 0.075 * lb, { leg: true, bone: BI.thighL, boneB: BI.shinL, joint: [0.3, 0.8], k: 0.025 }),
    cap(KNEE, ANK, 0.075 * lb, 0.045, { leg: true, bone: BI.shinL, k: 0.025, fur: 0.03 * furK }),
    ell([0.192, 0.26, -0.025], [0.058 * lb, 0.095, 0.065 * lb], { leg: true, bone: BI.shinL, k: 0.025, ax: [-0.07, -1, -0.16] }),
  ]).map(lowPrim);

  /* the head (and the neck it sits on) */
  const HP = J.head;
  const hk = B.head;
  const h = (x, y, z) => [HP[0] + x * hk, HP[1] + y * hk, HP[2] + z * hk];
  const hr = (x, y, z) => [x * hk, y * hk, z * hk];
  const mz = B.muzzle;
  const FACE = { col: B.face, fur: 0, bare: 1, bone: BI.head };
  const HAIR = { bone: BI.head, fur: 0.018 * furK };
  const head = mirror([
    cap([0, 1.39, 0.025], [0, 1.5, 0.07], 0.112, 0.103, { ...M, bone: BI.neck, k: 0.04, fur: 0.025 * furK }),
    ell([0, 1.43, -0.055], [0.1 + 0.03 * B.crest, 0.095 + 0.03 * B.crest, 0.095 + 0.02 * B.crest], { ...M, bone: BI.neck, k: 0.05 }),
    // the cranium; the crest along its top and the high cone of a silverback's head; the back of the skull
    ell(h(0, 0.105, -0.005), hr(0.087, 0.088, 0.104), { ...M, ...HAIR, k: 0.03 }),
    ell(h(0, 0.165 + 0.03 * B.crest, -0.045), hr(0.05 + 0.012 * B.crest, 0.05 + 0.055 * B.crest, 0.075 + 0.02 * B.crest), { ...M, ...HAIR, k: 0.035, ax: [0, 1, -0.35] }),
    ell(h(0, 0.09, -0.075), hr(0.08, 0.085, 0.07), { ...M, bone: [[BI.head, 0.7], [BI.neck, 0.3]], fur: 0.02 * furK, k: 0.04 }),
    // the face's plate: bare, from the brow down to the lips
    ell(h(0, 0.07, 0.075), hr(0.07, 0.075, 0.045), { ...M, ...FACE, k: 0.02 }),
    // the brow ridge: a heavy bar over the eyes
    // (heavy and jutting: it shades the eyes deep under it)
    cap(h(0.008, 0.117, 0.1), h(0.06, 0.109, 0.083), 0.027 * hk, 0.022 * hk, { ...FACE, bone: [[BI.browL, 0.85], [BI.head, 0.15]], k: 0.012 }),
    // the cheek bones and the temples' muscle
    ell(h(0.062, 0.065, 0.055), hr(0.026, 0.034, 0.045), { ...FACE, k: 0.02 }),
    ell(h(0.078, 0.11, 0.0), hr(0.022, 0.05, 0.06), { ...HAIR, k: 0.02 }),
    // the muzzle pushed forward; the nose broad and flat on it, its wings round the nostrils
    ell(h(0, 0.025, 0.105 + 0.02 * mz), hr(0.062, 0.05, 0.06 * mz), { ...M, ...FACE, k: 0.02 }),
    ell(h(0, 0.058, 0.142 * mz + 0.01), hr(0.03, 0.02, 0.022), { ...M, ...FACE, k: 0.012 }),
    // (the wings of the nose flared round its nostrils)
    ell(h(0.023, 0.05, 0.138 * mz + 0.008), hr(0.021, 0.016, 0.018), { ...FACE, k: 0.008 }),
    // the upper lip, long and full
    ell(h(0, 0.008, 0.145 * mz + 0.012), hr(0.05, 0.022, 0.03), { ...M, ...FACE, bone: [[BI.lipUp, 0.8], [BI.head, 0.2]], k: 0.014 }),
    // (the mouth's corners: their own, to draw back in a grin or in to a pout)
    ell(h(0.042, -0.004, 0.128 * mz + 0.012), hr(0.012, 0.016, 0.014), { ...FACE, bone: [[BI.cornerL, 0.7], [BI.head, 0.3]], k: 0.012 }),
    // the jaw: heavy, its own bone (it opens); the lower lip, the chin falling away
    ell(h(0, -0.03, 0.085 + 0.015 * mz), hr(0.06, 0.03, 0.075 * mz), { ...M, ...FACE, bone: BI.jaw, k: 0.014 }),
    ell(h(0, -0.022, 0.14 * mz + 0.005), hr(0.044, 0.017, 0.026), { ...M, ...FACE, bone: [[BI.lipLo, 0.8], [BI.jaw, 0.2]], k: 0.01 }),
    ell(h(0.05, -0.015, 0.03), hr(0.03, 0.04, 0.05), { ...FACE, bone: [[BI.jaw, 0.6], [BI.head, 0.4]], k: 0.02, col: FUR, fur: 0.015 * furK, bare: 0 }),
    // the ears: small, close to the skull (a chimpanzee's big and standing out)
    ell(h(0.088 + 0.006 * B.ears, 0.085, 0.0), hr(0.006 + 0.002 * B.ears, 0.02 * B.ears, 0.014 * B.ears), { ...FACE, k: 0.006, ax: [0.25, 1, 0] }),
    // the eye sockets cut under the brow, the eyes in them; the nostrils; the mouth's line
    // (the eyeballs are built, not sculpted: render/creatureSculpt.js faceParts, on their own bones)
    { type: 'ell', c: h(0.034, 0.085, 0.1), r: hr(0.019, 0.0135, 0.02), k: 0.007, carve: true, dark: 0.7 },
    { type: 'ell', c: h(0.021, 0.049, 0.157 * mz + 0.014), r: hr(0.011, 0.0085, 0.013), k: 0.004, carve: true, dark: 0.95, ax: [0.5, 1, 0] },
    { type: 'ell', c: h(0, -0.006, 0.165 * mz + 0.02), r: hr(0.046, 0.0035, 0.03), k: 0.004, carve: true, dark: 0.75, mid: true },
  ]).map(lowPrim);

  /* a hand: the wrist, the palm, the knuckles, four fingers of two joints, the thumb */
  const zf = [-0.048, -0.016, 0.016, 0.048], lf = [0.84, 1, 1.05, 0.95];
  const hand = [
    cap(along(WR, ARM, -0.07), along(WR, ARM, 0.02), 0.046, 0.044, { bone: BI.foreArmL, boneB: BI.handL, joint: [0.6, 1], k: 0.015, fur: 0.03 * furK }),
    // the palm: broad, thick at the heel of the hand; its back hairy
    ell(along(WR, ARM, 0.065), [0.03, 0.07, 0.066], { ...bareO, bone: BI.handL, k: 0.012, ax: ARM }),
    ell(add(along(WR, ARM, 0.06), [-palmN[0] * 0.012, -palmN[1] * 0.012, 0]), [0.022, 0.062, 0.06], { bone: BI.handL, k: 0.01, ax: ARM, fur: 0.02 * furK }),
    ell(add(along(WR, ARM, 0.03), [palmN[0] * 0.012, palmN[1] * 0.012, 0.02]), [0.02, 0.03, 0.028], { ...bareO, bone: BI.handL, k: 0.012, ax: ARM }),
  ];
  zf.forEach((z, i) => {
    const kn = add(along(KN, ARM, (lf[i] - 1) * 0.02), [0, 0, z]);
    const f1 = add(along(F1, ARM, (lf[i] - 1) * 0.05), [0, 0, z * 1.12]);
    const tip = add(along(F1, ARM, 0.07 * lf[i] + (lf[i] - 1) * 0.05), [0, 0, z * 1.2]);
    // (thick fingers: a gorilla's; the knuckle a little knob; the pad of the middle joint it walks on)
    hand.push(cap(kn, f1, 0.0148, 0.0136, { ...bareO, bone: BI.handL, boneB: BI.fingAL, joint: [0.0, 0.35], k: 0.005, w: 0.01 }));
    hand.push(cap(f1, tip, 0.0136, 0.0112, { ...bareO, bone: BI.fingAL, boneB: BI.fingBL, joint: [0.0, 0.3], k: 0.004, w: 0.01 }));
    hand.push(ell(add(f1, [-palmN[0] * 0.004, -palmN[1] * 0.004, 0]), [0.014, 0.014, 0.0145], { ...bareO, bone: BI.fingBL, k: 0.004, w: 0.008 }));
  });
  const thTip = add(TH, [ARM[0] * 0.04 + palmN[0] * 0.02, ARM[1] * 0.04 + palmN[1] * 0.02, 0.045]);
  hand.push(cap(TH, thTip, 0.0145, 0.0115, { ...bareO, bone: BI.handL, boneB: BI.thumbL, joint: [0.0, 0.3], k: 0.006, w: 0.01 }));
  const hands = [hand.map(lowPrim), mirror(hand).filter((_, i) => i % 2 === 1).map(lowPrim)];

  /* a foot: the ankle, the heel, the long sole, four toes, the big toe out to the side (it grasps) */
  const foot = [
    cap(along(ANK, [0.07, 1, 0.16], 0.07), ANK, 0.045, 0.044, { bone: BI.shinL, boneB: BI.footL, joint: [0.5, 1], k: 0.015, fur: 0.02 * furK }),
    ell([0.183, 0.045, -0.02], [0.04, 0.04, 0.05], { ...bareO, bone: BI.footL, k: 0.015 }),
    ell([0.187, 0.036, 0.055], [0.052, 0.03, 0.09], { ...bareO, bone: BI.footL, k: 0.015 }),
    ell([0.187, 0.058, 0.04], [0.04, 0.024, 0.075], { bone: BI.footL, k: 0.012, fur: 0.015 * furK }),
    // the big toe: off the inside of the foot, like a thumb
    cap([0.152, 0.03, 0.06], [0.092, 0.022, 0.14], 0.0175, 0.014, { ...bareO, bone: BI.footL, k: 0.006, w: 0.01 }),
  ];
  [-0.027, -0.006, 0.015, 0.035].forEach((x, i) => {
    const a = [TOE[0] + x, 0.028, TOE[2] - 0.01 * i], t = [TOE[0] + x * 1.2, 0.02, TOE[2] + 0.075 - 0.012 * i];
    foot.push(cap(a, t, 0.0135, 0.0115, { ...bareO, bone: BI.footL, boneB: BI.toesL, joint: [0.0, 0.35], k: 0.005, w: 0.01 }));
  });
  const feet = [foot, mirror(foot).filter((_, i) => i % 2 === 1)];
  for (const k of Object.keys(J)) if (!/^(HIP|KNEE|ANK|TOE|palmN)$/.test(k)) J[k] = low(J[k]);
  return { body, head, hands, feet, joints: J, build: B };
}
