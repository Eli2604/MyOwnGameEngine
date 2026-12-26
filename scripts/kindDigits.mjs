/**
 * The other kinds' digits, muscles and per-bone lod (FEAT-202, WP-DIGITS): writes each kind's rig file's `bones`,
 * `digits`, `chains`, `poses` and `muscles` from its figure (the dog's, the big cat's and the bird's parts, the horse's
 * skinned bones) and src/files/rules/kindDigits.json (how many toes, their joints, lengths, ranges, lods, the poses and
 * muscles); the alien and the robot, which have no figure yet, from the rules' skeleton laid out there.
 *
 *   node scripts/kindDigits.mjs           write them (animals.rig.json dog, parted, bird; horse.rig.json; alien.rig.json; robot.rig.json)
 *   node scripts/kindDigits.mjs --check   say whether the files still match (exit 1 when not)
 *
 * Each table is the human's format (rig/rigDetail.js, scripts/rigDigits.mjs); a bone carries its `at` (m, the figure's
 * frame at its unit size) so the Rig's View › LOD draws a kind whose meshes do not name their bones.
 * kindTables() is exported for the tests.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { readFigure, figureFileNow } from '../src/objects/figureFile.js';
import { buildParts } from '../src/render/partFigures.js';
import { rigFileText, RIG_FILE_VERSION } from '../src/rig/rigFiles.js';

const RULES = JSON.parse(readFileSync(new URL('../src/files/rules/kindDigits.json', import.meta.url), 'utf8'));
const DIR = new URL('../public/examples/rigs/', import.meta.url);
const r4 = (x) => Math.round(x * 10000) / 10000 + 0;
const v4 = (v) => [r4(v.x ?? v[0]), r4(v.y ?? v[1]), r4(v.z ?? v[2])];
const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
/** The curl's axis: a positive turn bends a digit pointing along dir toward `toward` (the sole, the palm, the axis). */
const axisOf = (dir, toward) => {
  const a = new THREE.Vector3().crossVectors(dir, toward);
  return a.lengthSq() < 1e-9 ? [1, 0, 0] : v4(a.normalize());
};
const SIDES = { L: 'left', R: 'right' };
const LEG_NAMES = { LF: 'left fore', RF: 'right fore', LH: 'left hind', RH: 'right hind' };

/** The bones table: each named bone's lod (the rules' lists) and its place. */
function bonesTable(lists, at) {
  const out = {};
  for (const [lod, names] of Object.entries(lists)) for (const n of names) out[n] = { ...(at[n] ? { at: v4(at[n]) } : {}), lod };
  return out;
}
/** A digit: joints laid from p0 toward tip at shares t (0 its root), the curl's axis toward `toward`. */
function digit({ label, parent, role, kind, side, names, pts, tip, r, toward, min, max, lod, extra = {} }) {
  const dir = new THREE.Vector3().subVectors(tip, pts[0]).normalize();
  const rr = (k) => (Array.isArray(r) ? r[Math.min(k, r.length - 1)] : r);
  return {
    label, parent, role, kind, ...(side ? { side } : {}),
    joints: pts.map((p, k) => ({ name: names[k], at: v4(p), r: rr(k) })),
    tip: v4(tip), axis: axisOf(dir, toward), ...extra,
    min: min.slice(0, pts.length), max: max.slice(0, pts.length), lod,
  };
}
const along = (a, b, ts) => ts.map((t) => a.clone().lerp(b, t));
const shares = (n, last) => Array.from({ length: n }, (_, k) => (n > 1 ? (last * k) / (n - 1) : 0));

/* ---------------------------------------------------------------- the four-footed: a dog, a big cat */
function pawsOf(R) {
  const bytes = figureFileNow(R.figure);
  if (!bytes) throw new Error(`no figure for ${R.figure}`);
  const fig = readFigure(bytes);
  const { root, refs } = buildParts(fig, R.variant, 1);
  root.updateMatrixWorld(true);
  const W = (o) => o.getWorldPosition(new THREE.Vector3());
  const at = { body: W(refs.body), neck: W(refs.neck), head: W(refs.head), jaw: W(refs.jaw) };
  (refs.tail ?? []).forEach((o, i) => (at['tail' + i] = W(o)));
  (refs.ears ?? []).forEach((e, i) => (at['ear' + i] = W(e.m ?? e)));
  const digits = {}, chains = {};
  for (const [leg, L] of Object.entries(refs.legs)) {
    at[leg + 'top'] = W(L.top);
    at[leg + 'low'] = W(L.low);
    // (the paw: the lower leg's part lowest down)
    let paw = null, pb = null;
    for (const c of L.low.children) {
      if (!c.isMesh) continue;
      const b = new THREE.Box3().setFromObject(c);
      if (!pb || b.min.y < pb.min.y) (paw = c), (pb = b);
    }
    at[leg + 'paw'] = W(paw);
    const c = pb.getCenter(new THREE.Vector3()), hw = (pb.max.x - pb.min.x) / 2, Lz = pb.max.z - pb.min.z;
    const side = leg[0], ids = [];
    const down = new THREE.Vector3(0, -1, 0);
    for (let i = 0; i < R.toes; i++) {
      const u = (i - (R.toes - 1) / 2) / ((R.toes - 1) / 2);
      const x = c.x + u * R.spread * hw;
      const outer = i === 0 || i === R.toes - 1;
      const tip = new THREE.Vector3(x, pb.min.y + R.r, pb.max.z - R.r - (outer ? R.outerShort * Lz : 0));
      const p0 = new THREE.Vector3(x, c.y, c.z - R.root * Lz);
      // (the inside toe is the second: the paw's toes counted from the inside, as a vet's II … V)
      const n = c.x > 0 ? i : R.toes - 1 - i;
      const id = `toe${n + 2}${leg}`;
      ids.push(id);
      digits[id] = digit({
        label: `Toe ${n + 2}, ${LEG_NAMES[leg]} paw`, parent: leg + 'paw', role: 'toe', kind: 'toe', side,
        names: Array.from({ length: R.joints }, (_, k) => `${id}_${k + 1}`), pts: along(p0, tip, shares(R.joints, R.mid)), tip,
        r: R.r, toward: down, min: R.min, max: R.max, lod: R.lod.toes,
      });
    }
    const front = L.front ?? leg[1] === 'F';
    if (R.dewclaw && (!R.dewclaw.fore || front)) {
      const D = R.dewclaw;
      const base = new THREE.Vector3(c.x - Math.sign(c.x) * hw * 0.9, pb.max.y + D.up, c.z);
      const dir = new THREE.Vector3(0, -0.5, 0.85).normalize();
      const tip = base.clone().addScaledVector(dir, D.len);
      const id = `dewclaw${leg}`;
      ids.push(id);
      digits[id] = digit({
        label: `Dewclaw, ${LEG_NAMES[leg]} leg`, parent: leg + 'low', role: 'dewclaw', kind: 'toe', side,
        names: Array.from({ length: D.joints }, (_, k) => `${id}_${k + 1}`), pts: along(base, tip, shares(D.joints, 0.5)), tip,
        r: D.r, toward: down, min: R.min.slice(-D.joints), max: R.max.slice(-D.joints), lod: R.lod.dewclaw,
      });
    }
    chains['paw' + leg] = { label: `The ${LEG_NAMES[leg]} paw's toes (posed as a whole)`, parent: leg + 'paw', digits: ids, lod: R.lod.chain, whole: R.lod.whole };
  }
  return { at, digits, chains };
}

/* ---------------------------------------------------------------- a bird */
function birdOf(R) {
  const fig = readFigure(figureFileNow(R.figure));
  const { root, refs } = buildParts(fig, R.variant, 1);
  root.updateMatrixWorld(true);
  const W = (o) => o.getWorldPosition(new THREE.Vector3());
  const at = { body: W(refs.body), neck: W(refs.neck), head: W(refs.head), tail: W(refs.tail) };
  const digits = {}, chains = {};
  const down = new THREE.Vector3(0, -1, 0), back = new THREE.Vector3(0, 0, -1);
  for (const w of refs.wings) {
    const s = w.sgn > 0 ? 'L' : 'R';
    at['shoulder' + s] = W(w.shoulder);
    const wrist = (at['wrist' + s] = W(w.hand));
    const hb = new THREE.Box3().setFromObject(w.handM ?? w.hand);
    const hand = Math.max(hb.max.x - hb.min.x, 0.01);
    const out = new THREE.Vector3(Math.sign(w.sgn), 0, 0);
    const ids = [];
    for (const role of ['alula', 'major', 'minor']) {
      const D = R.wing[role];
      const base = wrist.clone().addScaledVector(out, D.at * hand);
      const dir = out.clone().add(new THREE.Vector3(0, 0, D.fwd)).normalize();
      const tip = base.clone().addScaledVector(dir, D.len * hand);
      const id = `${role}${s}`;
      ids.push(id);
      digits[id] = digit({
        label: `${{ alula: 'Alula (the thumb)', major: 'Major digit', minor: 'Minor digit' }[role]}, ${SIDES[s]} wing`, parent: 'wrist' + s, role, kind: role === 'alula' ? 'thumb' : 'finger', side: s,
        names: Array.from({ length: D.joints }, (_, k) => `${id}_${k + 1}`), pts: along(base, tip, shares(D.joints, 0.5)), tip,
        r: D.r, toward: back, min: new Array(D.joints).fill(R.wing.min), max: new Array(D.joints).fill(R.wing.max), lod: R.lod.wing,
      });
    }
    chains['wing' + s] = { label: `The ${SIDES[s]} wing's digits (folded or spread as a whole)`, parent: 'wrist' + s, digits: ids, lod: R.lod.wing, whole: R.lod.wholeWings };
  }
  for (const L of refs.legs) {
    const foot = W(L.foot);
    const s = foot.x > 0 ? 'L' : 'R';
    at['hip' + s] = W(L.hip);
    at['foot' + s] = foot;
    const ids = [];
    let fwd = 0;
    for (const c of L.foot.children) {
      if (!c.isMesh) continue;
      const hallux = Math.abs(c.rotation.y) > Math.PI / 2;
      const b = new THREE.Box3().setFromBufferAttribute(c.geometry.attributes.position);
      const len = Math.max(Math.abs(b.max.z), Math.abs(b.min.z), 0.005);
      const dir = new THREE.Vector3(Math.sin(c.rotation.y), 0, Math.cos(c.rotation.y));
      const p0 = foot.clone();
      const tip = p0.clone().addScaledVector(dir, len);
      const n = hallux ? R.toeJoints.hallux : R.toeJoints.forward;
      const id = hallux ? `hallux${s}` : `toe${s}${++fwd}`;
      ids.push(id);
      digits[id] = digit({
        label: hallux ? `Hallux (the hind toe), ${SIDES[s]} foot` : `Toe ${fwd}, ${SIDES[s]} foot`, parent: 'foot' + s, role: hallux ? 'hallux' : 'toe', kind: 'toe', side: s,
        names: Array.from({ length: n }, (_, j) => `${id}_${j + 1}`), pts: along(p0, tip, shares(n, (n - 1) / n)), tip,
        r: R.toeR, toward: down, min: R.toeMin, max: R.toeMax, lod: R.lod.toes,
      });
    }
    chains['foot' + s] = { label: `The ${SIDES[s]} foot's toes (perched or spread as a whole)`, parent: 'foot' + s, digits: ids, lod: R.lod.chainFeet, whole: R.lod.wholeFeet };
  }
  return { at, digits, chains };
}

/* ---------------------------------------------------------------- the horse */
function horseOf(R) {
  const fig = readFigure(figureFileNow(R.figure));
  const at = {};
  for (const b of fig.bones) at[b.name] = V(b.pos);
  const digits = {}, chains = {};
  const H = R.hoof, back = new THREE.Vector3(0, 0, -1);
  const d = new THREE.Vector3(0, -1, H.slope).normalize();
  for (const leg of ['LF', 'RF', 'LH', 'RH']) {
    const p0 = at[leg + '3'].clone();
    const p1 = p0.clone().addScaledVector(d, H.pastern);
    const p2 = p1.clone().addScaledVector(d, H.short);
    const tip = new THREE.Vector3(p2.x, 0, p2.z + H.toe);
    const id = 'hoof' + leg;
    digits[id] = digit({
      label: `Hoof, ${LEG_NAMES[leg]} (fetlock, pastern, coffin)`, parent: leg + '3', role: 'hoof', kind: 'toe', side: leg[0],
      names: [`fetlock${leg}`, `pastern${leg}`, `coffin${leg}`], pts: [p0, p1, p2], tip, r: H.r, toward: back, min: R.min, max: R.max, lod: R.lod.hoof,
    });
    chains[id] = { label: `The ${LEG_NAMES[leg]} hoof (its pose as a whole)`, parent: leg + '3', digits: [id], lod: R.lod.chain, whole: R.lod.whole };
  }
  return { at, digits, chains };
}

/* ---------------------------------------------------------------- a humanoid laid out (the alien, the robot) */
function skeletonOf(B) {
  const at = { root: [0, 0, 0], hips: [0, B.hipY, 0], spine: [0, (B.hipY + B.chestY) / 2, 0], chest: [0, B.chestY, 0], neck: [0, B.neckY, 0], head: [0, B.headY, 0] };
  for (const [s, x] of [['R', -1], ['L', 1]]) {
    const sy = B.chestY + 0.04;
    at['upperArm' + s] = [x * B.shoulderX, sy, 0];
    at['foreArm' + s] = [x * (B.shoulderX + 0.02), sy - B.upperArm, 0];
    at['hand' + s] = [x * (B.shoulderX + 0.03), sy - B.upperArm - B.foreArm, 0];
    at['thigh' + s] = [x * B.hipX, B.hipY, 0];
    at['shin' + s] = [x * B.hipX, B.hipY - B.thigh, 0.01];
    at['foot' + s] = [x * B.hipX, B.hipY - B.thigh - B.shin, 0];
  }
  for (const k of Object.keys(at)) at[k] = V(at[k]);
  return at;
}
function alienOf(R) {
  const at = skeletonOf(R.body);
  const digits = {}, chains = {};
  const Hd = R.hand, F = R.foot;
  const roles = ['index', 'middle', 'outer'];
  for (const [s, x] of [['R', -1], ['L', 1]]) {
    const wrist = at['hand' + s];
    const palmTo = new THREE.Vector3(-x, 0, 0); // (the palm faces the body)
    const ids = [];
    for (let i = 0; i < Hd.fingers; i++) {
      const id = `${roles[i]}${s}`;
      const p0 = wrist.clone().add(new THREE.Vector3(0, -Hd.palm, (1 - i) * Hd.spread));
      const pts = [p0];
      for (let k = 1; k < Hd.joints; k++) pts.push(pts[k - 1].clone().add(new THREE.Vector3(0, -Hd.len[k - 1], 0)));
      const tip = pts.at(-1).clone().add(new THREE.Vector3(0, -Hd.len[Hd.joints - 1], 0));
      ids.push(id);
      digits[id] = digit({
        label: `${roles[i][0].toUpperCase() + roles[i].slice(1)} finger, ${SIDES[s]}`, parent: 'hand' + s, role: roles[i], kind: 'finger', side: s,
        names: pts.map((_, k) => `${id}${k + 1}`), pts, tip, r: Hd.r, toward: palmTo, min: R.fingerMin, max: R.fingerMax, lod: R.lod.fingers, extra: { couple: 0.8 },
      });
    }
    const T = Hd.thumb;
    const t0 = wrist.clone().add(new THREE.Vector3(0, -Hd.palm * T.at, Hd.spread * 1.8));
    const tdir = new THREE.Vector3(0, -0.6, 0.8).normalize();
    const t1 = t0.clone().addScaledVector(tdir, T.len[0]);
    const ttip = t1.clone().addScaledVector(tdir, T.len[1]);
    const id = `thumb${s}`;
    ids.push(id);
    digits[id] = digit({
      label: `Thumb, ${SIDES[s]} (opposable)`, parent: 'hand' + s, role: 'thumb', kind: 'thumb', side: s,
      names: [`${id}1`, `${id}2`], pts: [t0, t1], tip: ttip, r: T.r, toward: palmTo, min: R.thumbMin, max: R.thumbMax, lod: R.lod.thumb, extra: { axis2: [0, -x, 0] },
    });
    chains['hand' + s] = { label: `${SIDES[s][0].toUpperCase() + SIDES[s].slice(1)} hand (its pose as a whole)`, parent: 'hand' + s, digits: ids, lod: R.lod.hand, whole: R.lod.whole };
    const tids = [];
    for (let i = 0; i < F.toes; i++) {
      const tid = `toe${i + 1}${s}`;
      const p0 = at['foot' + s].clone().add(new THREE.Vector3((i - (F.toes - 1) / 2) * F.spread, -at['foot' + s].y + F.r * 1.5, F.foot));
      const pts = [p0, p0.clone().add(new THREE.Vector3(0, 0, F.len[0]))];
      const tip = pts[1].clone().add(new THREE.Vector3(0, -F.r * 0.5, F.len[1]));
      tids.push(tid);
      digits[tid] = digit({
        label: `Toe ${i + 1}, ${SIDES[s]} foot`, parent: 'foot' + s, role: 'toe', kind: 'toe', side: s,
        names: [`${tid}_1`, `${tid}_2`], pts, tip, r: F.r, toward: new THREE.Vector3(0, -1, 0), min: R.toeMin, max: R.toeMax, lod: R.lod.toes,
      });
    }
    chains['foot' + s] = { label: `${SIDES[s][0].toUpperCase() + SIDES[s].slice(1)} foot's toes`, parent: 'foot' + s, digits: tids, lod: R.lod.toes };
  }
  return { at, digits, chains };
}
function robotOf(R) {
  const at = skeletonOf(R.body);
  const digits = {}, chains = {};
  const G = R.gripper;
  for (const [s] of [['R'], ['L']]) {
    const palm = at['hand' + s].clone().add(new THREE.Vector3(0, -G.palm, 0));
    const ids = [];
    for (let i = 0; i < G.jaws; i++) {
      const th = (i * 2 * Math.PI) / G.jaws;
      const u = new THREE.Vector3(Math.cos(th), 0, Math.sin(th));
      const p0 = palm.clone().addScaledVector(u, G.radius);
      const p1 = p0.clone().add(new THREE.Vector3(0, -G.len[0], 0));
      const tip = p1.clone().add(new THREE.Vector3(0, -G.len[1], 0));
      const id = `jaw${i + 1}${s}`;
      ids.push(id);
      digits[id] = digit({
        label: `Jaw ${i + 1}, ${SIDES[s]} gripper`, parent: 'hand' + s, role: 'jaw', kind: 'finger', side: s,
        names: [`${id}_pivot`, `${id}_finger`], pts: [p0, p1], tip, r: G.r, toward: u.clone().negate(), min: R.jawMin, max: R.jawMax, lod: R.lod.jaws,
      });
    }
    chains['gripper' + s] = { label: `${SIDES[s][0].toUpperCase() + SIDES[s].slice(1)} gripper (its jaws' pose as a whole)`, parent: 'hand' + s, digits: ids, lod: R.lod.hand, whole: R.lod.whole };
  }
  return { at, digits, chains };
}

const BUILD = { dog: pawsOf, bigCat: pawsOf, bird: birdOf, horse: horseOf, alien: alienOf, robot: robotOf };
const muscles = (R) => Object.fromEntries(Object.entries(R.muscles).map(([id, m]) => [id, { ...m, lod: R.muscleLod }]));

/** Each kind's tables: { <kind>: { file, rig, tables: { bones, digits, chains, poses, muscles } } }. */
export function kindTables() {
  const out = {};
  for (const [kind, R] of Object.entries(RULES)) {
    if (kind === 'about') continue;
    const { at, digits, chains } = BUILD[kind](R);
    out[kind] = { file: R.file, rig: R.rig, label: R.label, about: R.about, tables: { bones: bonesTable(R.bones, at), digits, chains, poses: R.poses, muscles: muscles(R) } };
  }
  return out;
}

/* ---------------------------------------------------------------- written into the files */
const KEYS = ['bones', 'digits', 'chains', 'poses', 'muscles'];
/** pretty-printed at an indent (the rig files' format: rig/rigFiles.js rigFileText). */
const block = (v, ind, nl) => rigFileText(v).replace(/\n$/, '').split('\n').map((l, i) => (i ? ind + l : l)).join(nl);
/** The text of a rig object of a file (indent 4 under rigs) with its detail tables put in (or replaced: they are last). */
export function spliceRig(text, id, tables) {
  const nl = text.includes('\r\n') ? '\r\n' : '\n';
  const head = `${nl}    ${JSON.stringify(id)}: {`;
  const s = text.indexOf(head);
  if (s < 0) throw new Error(`no rig ${id}`);
  // (its closing brace: the first line "    }" after it)
  const close = text.indexOf(`${nl}    }`, s + head.length);
  let body = text.slice(s + head.length, close);
  const cut = body.indexOf(`,${nl}      "bones": `);
  if (cut >= 0) body = body.slice(0, cut);
  const add = KEYS.map((k) => `,${nl}      ${JSON.stringify(k)}: ${block(tables[k], '      ', nl)}`).join('');
  return text.slice(0, s + head.length) + body + add + text.slice(close);
}
function newFile(K, nl) {
  const file = {
    kind: 'fireSim.rigEvents', version: RIG_FILE_VERSION,
    note: `${K.about} Written by scripts/kindDigits.mjs from src/files/rules/kindDigits.json (FEAT-202, WP-DIGITS): its bones (each its lod and its place, m), digits, chains, poses and muscles, the human's format (rig/rigDetail.js).`,
    rigs: { [K.rig]: { id: K.rig, label: K.label, driver: 'rig/rigDetail.js (its tables: no figure draws it yet)', animations: [], events: [], ...K.tables } },
  };
  return rigFileText(file).replace(/\n/g, nl);
}

function main() {
  const check = process.argv.includes('--check');
  const T = kindTables();
  const texts = {};
  const read = (f) => (texts[f] ??= (() => { try { return readFileSync(new URL(`${f}.rig.json`, DIR), 'utf8'); } catch { return null; } })());
  const stale = [];
  for (const [kind, K] of Object.entries(T)) {
    const now = read(K.file);
    const have = now ? JSON.parse(now).rigs?.[K.rig] : null;
    const same = have && KEYS.every((k) => JSON.stringify(have[k]) === JSON.stringify(K.tables[k]));
    if (!same) stale.push(`${K.file}#${K.rig} (${kind})`);
    if (check) continue;
    if (!same) texts[K.file] = now && have ? spliceRig(now, K.rig, K.tables) : newFile(K, '\r\n');
  }
  if (check) {
    console.log(stale.length ? `Not as the rules lay them: ${stale.join(', ')} (node scripts/kindDigits.mjs)` : 'The kinds\' digits match their rules.');
    process.exit(stale.length ? 1 : 0);
  }
  for (const [f, t] of Object.entries(texts)) if (t != null) writeFileSync(new URL(`${f}.rig.json`, DIR), t);
  console.log(stale.length ? `Wrote ${stale.join(', ')}.` : 'Nothing to write.');
}
if (process.argv[1]?.replace(/\\/g, '/').endsWith('scripts/kindDigits.mjs')) main();
