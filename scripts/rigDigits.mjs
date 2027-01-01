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
const { digitFrame, digitHinges, r4 } = await import('../src/rig/rigDetail.js');
const { readRigFile } = await import('../src/rig/rigFiles.js');

const P = SC.P, F = P.R;
const fig = (p) => [0, 1, 2].map((k) => F.o[k] + F.x[k] * p[0] + F.y[k] * p[1] + F.z[k] * p[2]);
const lerp = (a, b, t) => a.map((v, k) => v + (b[k] - v) * t);
const R4 = (a) => a.map(r4);
/** The hands' digits from the sculpt (operator/sculpt.js buildHand: each digit's chain at a man's proportions, laid along
 * the path the grip gives it): HANDS[0] the right (on the pistol grip, the index along the trigger), HANDS[1] the left (on
 * the foregrip). FEAT-284 (WP-HANDS2): the sculpt's chains are the bones, the gloves' fingers and the bare hand's alike. */
function handDigits() {
  const out = {};
  const name = { thumb: 'Thumb', index: 'Index finger', middle: 'Middle finger', ring: 'Ring finger', little: 'Little finger' };
  const H = SC.HANDS;
  for (const [side, Hd] of [['R', H[0]], ['L', H[1]]]) {
    // (the root bends measured from the carpus's point, where the wrist was before WP-HANDS3 moved it 3 cm back: the poses' angles kept)
    const W = fig(Hd.Wc ?? Hd.W);
    const raw = {};
    for (const [role, d] of Object.entries(Hd.digits)) raw[role] = { joints: d.joints.map(fig), tip: fig(d.tip), r: d.r };
    // (the hand's curl axis: its middle finger's, for a finger held straight)
    const mid = digitFrame(W, raw.middle.joints, raw.middle.tip);
    for (const role of ['thumb', 'index', 'middle', 'ring', 'little']) {
      const D = raw[role], id = `${role}${side}`, own = WAS[id] ?? {};
      // (a finger held straight, the right index along the trigger: the hand's axis)
      const f = digitFrame(W, D.joints, D.tip, role === 'thumb' ? null : mid.axis, role === 'thumb' ? 0.25 : 0.6);
      // (each joint's own hinge across its bone, a finger's knuckle tilted to close toward the thumb's root: WP-HANDS3)
      const converge = own.converge ?? CONVERGE[role] ?? 0;
      const h = digitHinges(W, D.joints, D.tip, f.axis, converge, raw.thumb.joints[0]);
      out[id] = {
        label: `${name[role]}, ${side === 'R' ? 'right' : 'left'}`, parent: `hand${side}`, role, kind: role === 'thumb' ? 'thumb' : 'finger', side,
        joints: D.joints.map((p, k) => ({ name: `${id}${k + 1}`, at: R4(p), r: r4(D.r[k]) })), tip: R4(D.tip), axis: R4(f.axis), bind: h.bind.map(r4),
        axes: h.axes.map(R4), ...(converge ? { converge } : {}), ...(role === 'thumb' ? {} : { couple: own.couple ?? COUPLE }),
      };
      // (a finger sculpted swung out of the hand's plane, the right index along the trigger 28° off it: its knuckle's side
      // swing as its axis2 (across its hinge and its bone), so a pose brings it in line with the others (the pose's oppose
      // for it, rad; rigDetail.js poseOppose): curled on its own hinge as it lies, it closed into the thumb)
      const b0 = unit3(D.joints[1].map((v, k) => v - D.joints[0][k]));
      // (or marked swing in the file (FEAT-495, WP-SCRIPTRUN5: the left index, sculpted round the rifle's fore-end, stood out of
      // a calm hand under the swing's threshold; its axis2 lets the calm pose draw it in, the pose's oppose)
      if (role !== 'thumb' && (own.swing || Math.abs(Math.asin(b0.reduce((a, v, k) => a + v * f.axis[k], 0))) > SWUNG)) out[id].axis2 = R4(unit3(cross3(h.axes[0], b0)));
      if (own.swing) out[id].swing = true;
      // (the thumb's opposition: its root's second axis, across its hinge and its metacarpal: the thumb swung over the palm)
      if (role === 'thumb') {
        const m = D.joints[1].map((v, k) => v - D.joints[0][k]), a = f.axis;
        const c = [a[1] * m[2] - a[2] * m[1], a[2] * m[0] - a[0] * m[2], a[0] * m[1] - a[1] * m[0]], l = Math.hypot(...c) || 1;
        out[`${role}${side}`].axis2 = R4(c.map((v) => v / l));
      }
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
// (a man's ranges, rad a joint (WP-HANDS3): a finger's knuckle (MCP) 0–90°, its middle joint (PIP) 0–100°, its last (DIP)
// 0–80°, none past straight; the thumb's base (CMC) −20–45° (it swings back as well as across), its knuckle 0–60°, its
// last 0–80°)
const RANGE = { finger: { min: [0, 0, 0], max: [1.571, 1.745, 1.396] }, thumb: { min: [-0.35, 0, 0], max: [0.785, 1.047, 1.396] } };
// (the fingers' knuckles tilted toward the thumb's root, rad: a fist's fingertips closing in a row on the palm's thumb side;
// the little finger the most)
const CONVERGE = { index: 0.03, middle: 0.07, ring: 0.12, little: 0.17 };
// (a finger's last joint bends 2/3 of its middle one: one tendon over both)
const COUPLE = 0.67;
// (a finger more than this (rad) out of the hand's plane as sculpted gets its knuckle's side swing)
const SWUNG = 0.15;
const unit3 = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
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
  fist: { label: 'Fist (the thumb across the fingers\' middle joints, opposed over them; FEAT-284)', curl: { finger: [1.5, 1.7, 0.95], thumb: [-0.3, 1, 1.1] }, oppose: { thumb: 0.25 } },
  grip: { label: 'Grip (round what the hand holds: its rig file’s grip radius)', grip: true, radius: 0.016 },
  pinch: { label: 'Pinch (thumb to index: the thumb opposed, pad to pad; FEAT-284)', curl: { index: [0.7, 0.6, 0.35], middle: [0.55, 0.7, 0.4], finger: [0.4, 0.55, 0.35], thumbR: [0.15, 0.05, 0.1], thumbL: [0.05, 0.3, 0.9] }, oppose: { thumbR: 0.3, thumbL: 0.1 } },
  point: { label: 'Point (the index out)', curl: { index: [0.02, 0.02, 0.01], finger: [1.5, 1.7, 0.95], thumb: [-0.3, 1, 1.1] }, oppose: { thumb: 0.25 } },
  crimp: { label: 'Crimp (a climber’s: the middle joints bent, the last ones straight, not by the middle ones; none past straight: WP-HANDS3)', uncouple: true, curl: { finger: [0.35, 1.75, 0], thumb: [0.4, 0.5, 0.45] } },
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
const WAS = rig.digits ?? {};
const geo = { ...handDigits(), ...toeDigits() };
const was = WAS;
const digits = {};
for (const [id, g] of Object.entries(geo)) {
  const own = was[id] ?? {};
  const rg = RANGE[g.kind];
  digits[id] = { ...g, label: own.label ?? g.label, ...(own.min ?? rg?.min ? { min: own.min ?? rg.min } : {}), ...(own.max ?? rg?.max ? { max: own.max ?? rg.max } : {}), lod: own.lod ?? DEFAULT_LOD[g.kind] };
}
const next = { ...rig, digits, chains: rig.chains ?? CHAINS, poses: rig.poses ?? POSES, muscles: rig.muscles ?? MUSCLES, bones: rig.bones ?? Object.fromEntries(MAIN_BONES.map((n) => [n, { lod: 'crowd' }])) };
// (written as the file is: one space a level, as the other tools write it; a file that has its digits already gets only
// that block replaced, its other sections kept as they are laid out there (WP-HANDS2), with its own line ends)
const text = await readFile(FILE, 'utf8');
const nl = text.includes('\r\n') ? '\r\n' : '\n';
function spliceDigits(t) {
  const at = t.indexOf('\n   "digits": {');
  if (at < 0 || !rig.digits || !rig.chains || !rig.poses || !rig.muscles || !rig.bones) return null;
  const s = at + 1 + 3 + '"digits": '.length;
  let depth = 0, e = s, str = false;
  for (; e < t.length; e++) {
    const c = t[e];
    if (str) (c === '\\' ? e++ : c === '"' && (str = false));
    else if (c === '"') str = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) break;
  }
  const block = JSON.stringify(digits, null, 1).split('\n').map((l, i) => (i ? '   ' + l : l)).join(nl);
  return t.slice(0, s) + block + t.slice(e + 1);
}
const out = spliceDigits(text) ?? JSON.stringify({ ...file, rigs: { ...file.rigs, human: next } }, null, 1).replace(/\n/g, nl) + nl;
if (process.argv.includes('--check')) {
  const now = await readFile(FILE, 'utf8');
  const same = JSON.stringify(JSON.parse(now).rigs.human.digits) === JSON.stringify(digits);
  console.log(same ? 'human.rig.json: the digits are where the sculpt puts them.' : 'human.rig.json: the digits differ from the sculpt (node scripts/rigDigits.mjs).');
  process.exit(same ? 0 : 1);
}
await writeFile(FILE, out);
console.log(`human.rig.json: ${Object.keys(digits).length} digits (${Object.values(digits).reduce((a, d) => a + d.joints.length, 0)} joints), ${Object.keys(next.chains).length} chains, ${Object.keys(next.poses).length} poses, ${Object.keys(next.muscles).length} muscles, ${Object.keys(next.bones).length} bones.`);
