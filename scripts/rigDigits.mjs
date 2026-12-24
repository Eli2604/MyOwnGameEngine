#!/usr/bin/env node
/**
 * The human's digits written into his rig file (FEAT-202, PLAN3 HA): each finger's and thumb's joints where the sculpt
 * puts them (operator/sculpt.js HANDS: the gloves' and the bare hands' phalanges, as they hold the rifle), each toe
 * line at the ball of the foot, their curl axes and how bent they are as sculpted (rig/rigDetail.js digitFrame), in the
 * figure's bind space. What is the file's own (a digit's lod, label, range; the chains, poses, muscles and the bones'
 * lods) is kept; missing, the defaults below are written.
 *
 *   node scripts/rigDigits.mjs          write public/examples/rigs/human.rig.json
 *   node scripts/rigDigits.mjs --check  exit 1 when the file's digits are not where the sculpt puts them
 */
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const FILE = join(ROOT, 'public/examples/rigs/human.rig.json');
const { SC } = await import('../src/operator/sculpt.js');
const { digitFrame, r4 } = await import('../src/rig/rigDetail.js');
const { readRigFile } = await import('../src/rig/rigFiles.js');

const P = SC.P, F = P.R;
const fig = (p) => [0, 1, 2].map((k) => F.o[k] + F.x[k] * p[0] + F.y[k] * p[1] + F.z[k] * p[2]);
const lerp = (a, b, t) => a.map((v, k) => v + (b[k] - v) * t);
const R4 = (a) => a.map(r4);
/** The right index's joints along its length (the other fingers' phalanges, 3.8 / 3.6 / 3.1 cm: 0, 0.364, 0.708 of it). */
const INDEX_AT = [0, 0.364, 0.708];

/** The hands' digits from the sculpt: HANDS[0] the right (on the pistol grip, the index on the trigger), HANDS[1] the left (on the foregrip). */
function handDigits() {
  const out = {};
  const name = { thumb: 'Thumb', index: 'Index finger', middle: 'Middle finger', ring: 'Ring finger', little: 'Little finger' };
  const H = SC.HANDS;
  // (the segments: [a, b, r0, r1]; a finger three, the thumb two, the right index two (the trigger))
  const plan = {
    R: { hand: H[0], fingers: { middle: [0, 1, 2], ring: [3, 4, 5], little: [6, 7, 8] }, thumb: [9, 10], index2: [11, 12] },
    L: { hand: H[1], fingers: { index: [0, 1, 2], middle: [3, 4, 5], ring: [6, 7, 8], little: [9, 10, 11] }, thumb: [12, 13] },
  };
  for (const side of ['R', 'L']) {
    const S = plan[side], Hd = S.hand, seg = (i) => Hd.segs[i];
    const W = fig(Hd.W);
    const raw = {};
    for (const [role, ids] of Object.entries(S.fingers)) raw[role] = { joints: ids.map((i) => fig(seg(i)[0])), tip: fig(seg(ids[2])[1]), r: ids.map((i) => seg(i)[2]) };
    if (S.index2) {
      const [a, b] = S.index2.map(seg);
      // (the trigger finger is sculpted as two segments, the first 6.5 cm: its joints placed along it at the other fingers'
      // proportions, FEAT-284; at the sculpt's own joints it bent 6.5 cm from the knuckle, a claw with a hooked tip)
      const line = [fig(a[0]), fig(a[1]), fig(b[1])], L1 = Math.hypot(...line[1].map((v, k) => v - line[0][k])), L2 = Math.hypot(...line[2].map((v, k) => v - line[1][k]));
      const along = (q) => (q * (L1 + L2) <= L1 ? lerp(line[0], line[1], (q * (L1 + L2)) / L1) : lerp(line[1], line[2], (q * (L1 + L2) - L1) / L2));
      raw.index = { joints: [line[0], along(INDEX_AT[1]), along(INDEX_AT[2])], tip: line[2], r: [a[2], (a[2] + b[2]) / 2, b[3]] };
    }
    const [t0, t1] = S.thumb.map(seg);
    const tb = fig(t0[0]);
    raw.thumb = { joints: [lerp(W, tb, 0.45), tb, fig(t1[0])], tip: fig(t1[1]), r: [t0[2] * 1.1, t0[2], t1[2]] };
    // (the hand's curl axis: its middle finger's, for a finger held straight)
    const mid = digitFrame(W, raw.middle.joints, raw.middle.tip);
    for (const role of ['thumb', 'index', 'middle', 'ring', 'little']) {
      const D = raw[role];
      // (a finger held straight, the right index along the trigger: the hand's axis)
      const f = digitFrame(W, D.joints, D.tip, role === 'thumb' ? null : mid.axis, role === 'thumb' ? 0.25 : 0.6);
      out[`${role}${side}`] = {
        label: `${name[role]}, ${side === 'R' ? 'right' : 'left'}`, parent: `hand${side}`, role, kind: role === 'thumb' ? 'thumb' : 'finger', side,
        joints: D.joints.map((p, k) => ({ name: `${role}${side}${k + 1}`, at: R4(p), r: r4(D.r[k]) })), tip: R4(D.tip), axis: R4(f.axis), bind: f.bind.map(r4),
      };
    }
  }
  return out;
}

/** The toes: one joint at the ball of each foot (operator/sculpt.js the bare foot: the toes from z 0.135), bending about x. */
function toeDigits() {
  const out = {};
  for (const side of ['R', 'L']) {
    const sx = side === 'R' ? -1 : 1;
    out[`toes${side}`] = { label: `Toes, ${side === 'R' ? 'right' : 'left'}`, parent: `foot${side}`, role: 'toe', kind: 'toe', side, joints: [{ name: `toes${side}`, at: R4([sx * 0.127, 0.024, 0.122]), r: 0.022 }], tip: R4([sx * 0.13, 0.016, 0.172]), axis: [1, 0, 0], bind: [0] };
  }
  return out;
}

/* ---------------------------------------------------------------- the file's own, when it has none */
const DEFAULT_LOD = { thumb: 'close', finger: 'close', toe: 'close' };
const CHAINS = {
  handR: { label: 'Right hand (its pose as a whole)', parent: 'handR', digits: ['thumbR', 'indexR', 'middleR', 'ringR', 'littleR'], lod: 'close', whole: 'near' },
  handL: { label: 'Left hand (its pose as a whole)', parent: 'handL', digits: ['thumbL', 'indexL', 'middleL', 'ringL', 'littleL'], lod: 'close', whole: 'near' },
  footR: { label: 'Right foot’s toes', parent: 'footR', digits: ['toesR'], lod: 'close' },
  footL: { label: 'Left foot’s toes', parent: 'footL', digits: ['toesL'], lod: 'close' },
};
// (rad a joint, root first: the knuckle, the middle joint, the last; the thumb's base, its knuckle, its last)
const POSES = {
  open: { label: 'Open (flat, the fingers straight)', curl: { finger: [0.04, 0.04, 0.02], thumb: [0.05, 0.05, 0.03] } },
  relaxed: { label: 'Relaxed (hanging, half curled)', curl: { finger: [0.3, 0.45, 0.28], little: [0.4, 0.55, 0.32], thumb: [0.2, 0.18, 0.15] } },
  fist: { label: 'Fist', curl: { finger: [1.5, 1.7, 0.95], thumb: [0.55, 0.7, 0.85] } },
  grip: { label: 'Grip (round what the hand holds: its rig file’s grip radius)', grip: true, radius: 0.016 },
  pinch: { label: 'Pinch (thumb to index)', curl: { index: [0.7, 0.6, 0.35], middle: [0.55, 0.7, 0.4], finger: [0.4, 0.55, 0.35], thumb: [0.5, 0.35, 0.3] } },
  point: { label: 'Point (the index out)', curl: { index: [0.02, 0.02, 0.01], finger: [1.5, 1.7, 0.95], thumb: [0.55, 0.7, 0.85] } },
  crimp: { label: 'Crimp (a climber’s: the middle joints bent, the last ones back)', curl: { finger: [0.35, 1.75, -0.3], thumb: [0.4, 0.5, 0.45] } },
};
const MUSCLES = {
  bicepsR: { label: 'Right biceps (the elbow bent under load)', joint: 'foreArmR', chain: ['foreArmR', 'handR'], maxTorque: 60, bulge: 0.007, slot: 'bicepsR', veins: 'armR', lod: 'close' },
  bicepsL: { label: 'Left biceps', joint: 'foreArmL', chain: ['foreArmL', 'handL'], maxTorque: 60, bulge: 0.007, slot: 'bicepsL', veins: 'armL', lod: 'close' },
  forearmR: { label: 'Right forearm (the grip)', joint: 'handR', chain: ['handR'], maxTorque: 14, bulge: 0.004, slot: 'forearmR', veins: 'hands', lod: 'close' },
  forearmL: { label: 'Left forearm (the grip)', joint: 'handL', chain: ['handL'], maxTorque: 14, bulge: 0.004, slot: 'forearmL', veins: 'hands', lod: 'close' },
  quadR: { label: 'Right thigh (the knee bent under his weight)', joint: 'shinR', chain: ['shinR', 'footR'], maxTorque: 220, bulge: 0.006, slot: 'quadR', lod: 'close' },
  quadL: { label: 'Left thigh', joint: 'shinL', chain: ['shinL', 'footL'], maxTorque: 220, bulge: 0.006, slot: 'quadL', lod: 'close' },
  calfR: { label: 'Right calf (on his toes)', joint: 'footR', chain: ['footR'], maxTorque: 90, bulge: 0.007, slot: 'calfR', lod: 'close' },
  calfL: { label: 'Left calf', joint: 'footL', chain: ['footL'], maxTorque: 90, bulge: 0.007, slot: 'calfL', lod: 'close' },
  neck: { label: 'Neck (strain: the cords stand out, the face with it)', joint: 'head', chain: ['head'], maxTorque: 25, bulge: 0.003, slot: 'neck', veins: 'neck', face: true, lod: 'close' },
};
const MAIN_BONES = ['root', 'hips', 'spine', 'chest', 'neck', 'head', 'upperArmR', 'foreArmR', 'handR', 'upperArmL', 'foreArmL', 'handL', 'weapon', 'mag', 'bag', 'drone', 'thighR', 'shinR', 'footR', 'thighL', 'shinL', 'footL'];

const file = readRigFile(await readFile(FILE, 'utf8'));
const rig = file.rigs.human;
const geo = { ...handDigits(), ...toeDigits() };
const was = rig.digits ?? {};
const digits = {};
for (const [id, g] of Object.entries(geo)) {
  const own = was[id] ?? {};
  digits[id] = { ...g, label: own.label ?? g.label, ...(own.min ? { min: own.min } : {}), ...(own.max ? { max: own.max } : {}), lod: own.lod ?? DEFAULT_LOD[g.kind] };
}
const next = { ...rig, digits, chains: rig.chains ?? CHAINS, poses: rig.poses ?? POSES, muscles: rig.muscles ?? MUSCLES, bones: rig.bones ?? Object.fromEntries(MAIN_BONES.map((n) => [n, { lod: 'crowd' }])) };
// (written as the file is: one space a level, as the other tools write it)
const out = JSON.stringify({ ...file, rigs: { ...file.rigs, human: next } }, null, 1) + '\n';
if (process.argv.includes('--check')) {
  const now = await readFile(FILE, 'utf8');
  const same = JSON.stringify(JSON.parse(now).rigs.human.digits) === JSON.stringify(digits);
  console.log(same ? 'human.rig.json: the digits are where the sculpt puts them.' : 'human.rig.json: the digits differ from the sculpt (node scripts/rigDigits.mjs).');
  process.exit(same ? 0 : 1);
}
await writeFile(FILE, out);
console.log(`human.rig.json: ${Object.keys(digits).length} digits (${Object.values(digits).reduce((a, d) => a + d.joints.length, 0)} joints), ${Object.keys(next.chains).length} chains, ${Object.keys(next.poses).length} poses, ${Object.keys(next.muscles).length} muscles, ${Object.keys(next.bones).length} bones.`);
