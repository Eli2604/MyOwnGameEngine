#!/usr/bin/env node
/**
 * The skeletons of the rig files made uniform (WP-C, FEAT-175 follow-up): every bone's pivot in its PARENT's frame
 * (from its parent's pivot; a root's from the object's origin), as a rig file's joints and three.js bones are.
 * A one-time conversion: a skeleton written in the object's frame (`frame: 'object'`, or any skeleton of a version 1
 * rig file that does not say `frame: 'parent'`) is rewritten in the parent frame, its `frame` field dropped and its
 * file's version made 2 (rig/rigFiles.js RIG_FILE_VERSION). Each bone's place in the object is worked out before and
 * after (rig/rigSkeleton.js bonePlaces) and must be the same (within 1e-6 m), else nothing is written.
 *
 *   node scripts/skeletonFrames.mjs            convert the files of public/examples/rigs/ (and say what changed)
 *   node scripts/skeletonFrames.mjs --check    only say which files are still in the object's frame (exit 1 if any)
 *   node scripts/skeletonFrames.mjs <file…>    those files only
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bonePlaces, parentFrameOf } from '../src/rig/rigSkeleton.js';
import { rigFileText, RIG_FILE_VERSION } from '../src/rig/rigFiles.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'public', 'examples', 'rigs');
const EPS = 1e-6;
const round = (v) => Math.round(v * 1e6) / 1e6 + 0;

/** Is this skeleton (of a file of that version) in the object's frame? */
export const inObjectFrame = (S, version) => S?.frame === 'object' || (version < 2 && S?.frame !== 'parent');

/** Where each bone is in the object, the skeleton read as it was written. */
export function placesAsWritten(S, version) {
  if (!inObjectFrame(S, version)) return bonePlaces({ ...S, frame: undefined });
  return Object.fromEntries((S.bones ?? []).map((b) => [b.name, (b.pivot ?? b.at ?? [0, 0, 0]).slice(0, 3).map(Number)]));
}

/**
 * A rig file (its JSON) converted: → { file, changed: [rig ids], worst (m: the largest move of a bone) }. Throws when
 * a bone would move.
 */
export function convertRigFile(d, name = 'file') {
  const version = Number.isInteger(d?.version) ? d.version : 1;
  const out = JSON.parse(JSON.stringify(d));
  const changed = [];
  let worst = 0;
  for (const [id, r] of Object.entries(out.rigs ?? {})) {
    const S = r?.skeleton;
    if (!S || !Array.isArray(S.bones)) continue;
    const before = placesAsWritten(S, version);
    let after;
    if (inObjectFrame(S, version)) {
      const P = parentFrameOf(S);
      P.bones = P.bones.map((b) => ({ ...b, pivot: b.pivot.map(round) }));
      r.skeleton = P;
      changed.push(id);
      // (its joints made from it in the object's frame too, objects/rigPrep.js before WP-C: a joint's pivot that is its
      // bone's old one is that bone's new one; joints are in the parent frame, as the drivers read them)
      const was = new Map(S.bones.map((b) => [b.name, b.pivot]));
      for (const b of P.bones) {
        const J = r.joints?.[b.name], o = was.get(b.name);
        if (J && Array.isArray(J.pivot) && Array.isArray(o) && J.pivot.every((v, k) => Math.abs(v - o[k]) < 1e-9)) J.pivot = b.pivot.slice();
      }
    } else if ('frame' in S) {
      delete S.frame;
      changed.push(id);
    }
    after = bonePlaces(r.skeleton);
    for (const b of r.skeleton.bones) {
      const a = before[b.name], c = after[b.name];
      const dd = Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]);
      worst = Math.max(worst, dd);
      if (!(dd <= EPS)) throw new Error(`${name} ${id}: bone ${b.name} would move ${dd} m (${a} → ${c})`);
    }
  }
  if (changed.length || version < RIG_FILE_VERSION) out.version = Math.max(version, RIG_FILE_VERSION);
  return { file: out, changed, worst };
}

const main = () => {
  const args = process.argv.slice(2);
  const check = args.includes('--check');
  const files = args.filter((a) => !a.startsWith('--'));
  const list = files.length ? files.map((f) => path.resolve(f)) : fs.readdirSync(DIR).filter((f) => f.endsWith('.rig.json')).map((f) => path.join(DIR, f));
  let left = 0;
  for (const f of list) {
    const text = fs.readFileSync(f, 'utf8');
    const d = JSON.parse(text);
    const version = Number.isInteger(d?.version) ? d.version : 1;
    const has = Object.values(d.rigs ?? {}).filter((r) => r?.skeleton?.bones?.length);
    if (!has.length) continue;
    const old = has.filter((r) => inObjectFrame(r.skeleton, version) || 'frame' in r.skeleton);
    if (check) {
      if (old.length) (left++, console.log(`${path.basename(f)}: ${old.length} skeleton(s) in the object's frame (or with a frame field)`));
      continue;
    }
    if (!old.length) continue;
    const { file, changed, worst } = convertRigFile(d, path.basename(f));
    const eol = text.includes('\r\n') ? '\r\n' : '\n';
    fs.writeFileSync(f, rigFileText(file).replace(/\n/g, eol));
    console.log(`${path.basename(f)}: ${changed.join(', ')} to the parent frame (bones moved at most ${worst.toExponential(1)} m), version ${file.version}`);
  }
  if (check) {
    console.log(left ? `${left} file(s) to convert: node scripts/skeletonFrames.mjs` : 'Every skeleton is in the parent frame.');
    process.exitCode = left ? 1 : 0;
  }
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
