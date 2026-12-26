import * as THREE from 'three';
import MAPS from '../files/rules/skeletonMaps.json' with { type: 'json' };
import { parseBVH, retargetBVH } from './bvhImport.js';

/**
 * A skeleton's animation from a file the user downloaded (FEAT-369, WP-SOURCES3): a Mixamo FBX (with skin, or the
 * motion only), an FBX exported from an Agora community rig, a rigged GLB/glTF, as a clip of our human rig.
 *
 *   const m = await motionFromFile(file)        // .bvh, .fbx, .glb, .gltf → { joints, frames, frameTime, bind, skeleton }
 *   const r = retargetMotion(m, { rest, restLocal, travel })   // → retargetBVH's keys + { skeleton, licence, localOnly }
 *
 * The file's bones and its first animation are sampled into what parseBVH gives (rig/bvhImport.js): each bone a joint
 * (its rest offset; the root's position and every bone's turn as XYZ Euler degrees, the order poseBVH composes them)
 * with its bind pose's row (its bones' rest turns), so the BVH's retargeting is shared: its joints' points become the
 * landmarks the video's capture would give, and its rest pose, axes and size do not matter. Its joints for our roles
 * come from its skeleton's map (src/files/rules/skeletonMaps.json: Mixamo's mixamorig:Hips → hips, mixamorig:LeftArm →
 * upperArmL, …), told by its names' prefix; another skeleton's by name (src/files/rules/bvhNames.json). A Mixamo clip
 * is local-only (its licence forbids redistributing the raw files: the user's decision 2026-12-25).
 */

const rx = (s) => new RegExp(s, 'i');

/** A bone's name without its skeleton's prefix (mixamorig:Hips, mixamorig1:Hips, mixamorigHips → Hips). */
export function bareName(name, kind, maps = MAPS) {
  const K = maps.skeletons[kind];
  return K?.prefix ? String(name).replace(rx(K.prefix), '') : String(name);
}

/** Which skeleton's these names are ('mixamo', …): its prefix on them and minShare of its map's names among them; else null. */
export function detectSkeleton(names, maps = MAPS) {
  for (const [kind, K] of Object.entries(maps.skeletons)) {
    const keys = Object.keys(K.bones ?? {});
    if (!K.prefix || !keys.length || !names.some((n) => rx(K.prefix).test(n))) continue;
    const have = new Set(names.map((n) => bareName(n, kind, maps)));
    if (keys.filter((k) => have.has(k)).length / keys.length >= maps.minShare) return kind;
  }
  return null;
}

/** The joints for the retarget's roles by a skeleton's map → { map: { role: joint index }, missing: [role] }, or null (no such map). */
export function rolesByMap(joints, kind, maps = MAPS) {
  const K = maps.skeletons[kind];
  if (!K) return null;
  const map = {};
  joints.forEach((J, j) => {
    const role = maps.roleOfBone[K.bones[bareName(J.name, kind, maps)]];
    if (role && map[role] === undefined) map[role] = j;
  });
  return { map, missing: maps.required.filter((r) => map[r] === undefined) };
}

const ROOT_CH = ['Xposition', 'Yposition', 'Zposition', 'Xrotation', 'Yrotation', 'Zrotation'];
const ROT_CH = ['Xrotation', 'Yrotation', 'Zrotation'];

/**
 * Bones (THREE.Bone, parents before children: as traverse finds them) and an AnimationClip → the motion as parseBVH
 * gives it, its bind row and its skeleton. fps: the samples a second (the rules' sampleFps).
 */
export function motionFromSkeleton(bones, clip, { fps = MAPS.sampleFps, maps = MAPS } = {}) {
  if (!bones?.length) throw new Error('no skeleton (no bones) in the file');
  if (!(clip?.duration > 0)) throw new Error('no animation in the file (from Mixamo: download it with an animation, with or without skin)');
  const idx = new Map(bones.map((b, i) => [b, i]));
  let at = 0;
  const joints = bones.map((b) => {
    const parent = idx.has(b.parent) ? idx.get(b.parent) : -1;
    const channels = parent < 0 ? ROOT_CH : ROT_CH;
    const J = { name: b.name, parent, offset: b.position.toArray(), channels, at, end: null };
    at += channels.length;
    return J;
  });
  for (const J of joints) if (J.parent > joints.indexOf(J)) throw new Error('the bones are not in order (parents first)');
  // (its tracks by bone: three names them <bone>.quaternion and <bone>.position)
  const T = {};
  for (const tr of clip.tracks) {
    const m = /^(.*)\.(quaternion|position)$/.exec(tr.name);
    if (m) (T[m[1]] ??= {})[m[2]] = tr.createInterpolant();
  }
  const q = new THREE.Quaternion(), e = new THREE.Euler(), D = THREE.MathUtils.radToDeg;
  /** One row: at time t, or the bind pose (t null). */
  const row = (t) => {
    const r = new Array(at);
    joints.forEach((J, i) => {
      const b = bones[i], tr = T[b.name] ?? {};
      let k = J.at;
      if (J.channels.length === 6) {
        const p = t != null && tr.position ? Array.from(tr.position.evaluate(t)) : b.position.toArray();
        for (let a = 0; a < 3; a++) r[k++] = p[a] - J.offset[a];
      }
      if (t != null && tr.quaternion) q.fromArray(tr.quaternion.evaluate(t)).normalize();
      else q.copy(b.quaternion);
      e.setFromQuaternion(q, 'XYZ');
      r[k++] = D(e.x);
      r[k++] = D(e.y);
      r[k] = D(e.z);
    });
    return r;
  };
  const n = Math.max(1, Math.round(clip.duration * fps));
  const frames = [];
  for (let f = 0; f <= n; f++) frames.push(row(Math.min(clip.duration, f / fps)));
  return { joints, frames, frameTime: 1 / fps, bind: row(null), skeleton: detectSkeleton(bones.map((b) => b.name), maps), clipName: clip.name ?? null };
}

/** A model file's skeleton and first animation (an .fbx: three's FBXLoader; a .glb/.gltf: GLTFLoader) → the motion. */
export async function motionFromModelFile(name, bytes) {
  const buf = bytes instanceof ArrayBuffer ? bytes : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  let root, clips;
  if (/\.fbx$/i.test(name)) {
    const { FBXLoader } = await import('three/addons/loaders/FBXLoader.js');
    root = new FBXLoader().parse(buf, '');
    clips = root.animations;
  } else if (/\.(glb|gltf)$/i.test(name)) {
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
    const g = await new GLTFLoader().parseAsync(buf, '');
    root = g.scene;
    clips = g.animations;
  } else throw new Error(`${name}: a .bvh, .fbx, .glb or .gltf`);
  const bones = [];
  root.traverse((o) => o.isBone && bones.push(o));
  return motionFromSkeleton(bones, (clips ?? []).find((c) => c.duration > 0));
}

/** A file the user brings (a File, or { name, text(), arrayBuffer() }) → the motion. */
export async function motionFromFile(file) {
  if (/\.bvh$/i.test(file.name)) return parseBVH(await file.text());
  return motionFromModelFile(file.name, await file.arrayBuffer());
}

/**
 * The motion as our clip's keys (rig/bvhImport.js retargetBVH; o: its options): by its skeleton's map when it has a
 * complete one, else by name. → retargetBVH's result + { skeleton, licence, localOnly } (a Mixamo clip: local-only).
 */
export function retargetMotion(motion, o = {}, maps = MAPS) {
  const kind = motion.skeleton !== undefined ? motion.skeleton : detectSkeleton(motion.joints.map((j) => j.name), maps);
  const by = kind ? rolesByMap(motion.joints, kind, maps) : null;
  const r = retargetBVH(motion, { ...o, ...(by && !by.missing.length ? { jointMap: by.map } : {}) });
  const K = kind ? maps.skeletons[kind] : null;
  return { ...r, skeleton: kind, licence: K?.licence ?? null, localOnly: !!K?.localOnly };
}
