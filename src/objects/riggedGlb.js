/**
 * A rigged object of the library (an entry with a rig: objects/rigFit.js, a camel made from a photo) as one
 * standard glTF 2.0 binary that Blender and any glTF reader load skinned and moving (the 📦 Objects' Import/Export
 * › ⤓ Export rigged .glb, and the Rig's stand-in for it):
 *
 *  - its mesh (its regions' materials and textures as the plain GLB export writes them: objects/glb.js writeGlb),
 *    in its bones' frame (turned by the rig's yaw, scaled: its head along +z, glTF's front), skinned: JOINTS_0 /
 *    WEIGHTS_0 (objects/rigFit.js rigWeights, as render/fittedBeast.js skins it in the world), the skin with its
 *    inverse bind matrices, the joints named by bone (RIG_BONES) under a root joint ('root': its lift and roll);
 *  - its moves as glTF animations: each built-in move (render/beasts.js poseBeast, as the Rig plays it on the
 *    spot: rig/standIn.js animalPoser) baked at 30 fps over one stride (a gait) or its own time (an act:
 *    rig/beastClips.js bakeClip), a move saved by keys for it (rig/beastClips.js clipsFor) in its built-in's place
 *    and any new one; a rotation channel a bone that turns, a translation for its body and its root;
 *  - the engine's own in extras: each material's sim material, its part's physics and wind (glb.js), and the
 *    scene's extras.fireSim: { format, v, name, tags, category, kind, kg, wind, collision, rig (in the file's
 *    frame), from (its own frame: forward, yaw, scale), parts, clips (the keyed ones), moves, fps }.
 *
 * Read back by 📦 Objects' import (editor/modelStore.js importFiles: riggedImport): the entry's rig, parts,
 * wind and kind as they were, its keyed clips kept for it again. Pure JS but for the bake (three.js, in node
 * too: the tests).
 */
import { writeGlb, compactRegions, glbEngineExtras } from './glb.js';
import { normalizeRig, RIG_BONES, RIG_PARENT, rigWeights, turnY } from './rigFit.js';
import { CREASE_DEFAULT } from './design.js';
import { bakeClip, sampleClip, clipsFor, normalizeClip, isGaitId, ACT_LEN } from '../rig/beastClips.js';

export const RIGGED_FORMAT = 'fireSim.riggedObject';
export const RIGGED_VERSION = 1;
export const RIGGED_FPS = 30;
export const ROOT_JOINT = 'root';
const isDesignedEntry = (e) => e?.source === 'designed' || e?.source === 'scan' || e?.source === 'photo';

/** Its joints: RIG_BONES (their order: the skin's indices) and the root last; each { name, parent, translation, world }. */
export function rigJoints(rig) {
  const names = [...RIG_BONES, ROOT_JOINT];
  const at = Object.fromEntries(names.map((n, k) => [n, k]));
  return names.map((name) => {
    if (name === ROOT_JOINT) return { name, parent: -1, translation: [0, 0, 0], world: [0, 0, 0] };
    const p = rig.bones[name], par = RIG_PARENT[name];
    const pp = par ? rig.bones[par] : [0, 0, 0];
    return { name, parent: par ? at[par] : at[ROOT_JOINT], translation: [p[0] - pp[0], p[1] - pp[1], p[2] - pp[2]], world: [...p] };
  });
}

/**
 * A clip by keys (rig/beastClips.js) as a glTF animation of the joints (rigJoints): sampled at fps from 0 to its
 * length (a looped one ends where it began); a bone's turn a rotation channel (only a bone that turns), its body's
 * place and the root's lift and roll. → { name, len, times, channels: [{ joint, path, values }], extras }.
 */
export function clipAnimation(clip, rig, { fps = RIGGED_FPS, name = clip.id, extras = null } = {}) {
  const J = rigJoints(rig);
  const N = Math.max(1, Math.round(clip.len * fps));
  const times = new Float32Array(N + 1);
  const rot = J.map(() => new Float32Array((N + 1) * 4));
  const tr = J.map(() => new Float32Array((N + 1) * 3));
  for (let i = 0; i <= N; i++) {
    const t = (i / N) * clip.len;
    times[i] = t;
    const P = sampleClip(clip, t);
    J.forEach((j, k) => {
      let q;
      const T = [...j.translation];
      if (j.name === ROOT_JOINT) {
        q = [0, 0, Math.sin((P.roll ?? 0) / 2), Math.cos((P.roll ?? 0) / 2)];
        T[1] += P.lift ?? 0;
      } else {
        q = P.q[j.name] ?? [0, 0, 0, 1];
        if (j.name === 'body') for (let a = 0; a < 3; a++) T[a] += P.body?.[a] ?? 0;
      }
      const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
      q = q.map((v) => v / l);
      // (the short way from the frame before: q and -q are one turn)
      if (i > 0) {
        const o = (i - 1) * 4, R = rot[k];
        if (R[o] * q[0] + R[o + 1] * q[1] + R[o + 2] * q[2] + R[o + 3] * q[3] < 0) q = q.map((v) => -v);
      }
      rot[k].set(q, i * 4);
      tr[k].set(T, i * 3);
    });
  }
  const channels = [];
  J.forEach((j, k) => {
    const R = rot[k], T = tr[k];
    let turns = false, moves = false;
    for (let i = 0; i <= N && !turns; i++) turns = Math.abs(R[i * 4]) > 1e-5 || Math.abs(R[i * 4 + 1]) > 1e-5 || Math.abs(R[i * 4 + 2]) > 1e-5;
    for (let i = 0; i <= N && !moves; i++) moves = [0, 1, 2].some((a) => Math.abs(T[i * 3 + a] - j.translation[a]) > 1e-6);
    if (turns) channels.push({ joint: k, path: 'rotation', values: R });
    if (moves) channels.push({ joint: k, path: 'translation', values: T });
  });
  return { name, len: clip.len, times, channels, extras };
}

/**
 * Its built-in moves (editor/animations.js ANIMAL_CLIPS.ungulate: stand, walk … down) baked on its bones as the
 * Rig plays them (a gait over one stride, an act over its own time), a key a frame. ids: those only.
 * → [clip] (rig/beastClips.js's).
 */
export async function builtInMoves(E, { ids = null, fps = RIGGED_FPS } = {}) {
  const rig = normalizeRig(E.rig);
  if (!rig) return [];
  const [{ buildFittedBeast }, { poseBeast }, { animalPoser, clipMotion }, { ANIMAL_CLIPS }] = await Promise.all([import('../render/fittedBeast.js'), import('../render/beasts.js'), import('../rig/standIn.js'), import('../editor/animations.js')]);
  const sp = rig.like;
  const F = buildFittedBeast(E, sp, 1, { seed: 0 }, { skin: false });
  const A = { kind: 'animal', animal: { species: sp } };
  const pose = animalPoser(F, sp, rig.shoulder, poseBeast);
  const L = ANIMAL_CLIPS.ungulate;
  return (ids ?? Object.keys(L)).map((id) => bakeClip(F, (cid, t, dt) => pose(clipMotion(A, cid), t, dt), id, { gait: isGaitId(id), len: isGaitId(id) ? null : ACT_LEN[id] ?? 2, step: 1 / fps, label: L[id] ?? id }));
}

/** The mesh's positions in its entry's frame (a designed one's as the world places it: its transform; an imported one's: loadDesign's already). */
async function entryFramePos(E, mesh, crease) {
  if (!isDesignedEntry(E)) return Float32Array.from(mesh.pos);
  const [{ designRoot }, { entryMatrix, meshParts }] = await Promise.all([import('./library.js'), import('../models/meshTools.js')]);
  const { root } = designRoot(mesh, { crease });
  root.updateMatrixWorld(true);
  const e = entryMatrix(root, meshParts(root), E.transform).matrix.elements;
  const p = mesh.pos, out = new Float32Array(p.length);
  for (let k = 0; k < p.length; k += 3) {
    const x = p[k], y = p[k + 1], z = p[k + 2];
    out[k] = e[0] * x + e[4] * y + e[8] * z + e[12];
    out[k + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
    out[k + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
  }
  return out;
}

/**
 * A rigged entry E and its mesh (objects/library.js loadDesign's: its regions, uv, maps) as a skinned .glb.
 * o: { crease, baked, packedRM (as writeGlb's), fps, moves (built-in ids; null: all), keyed (id → clip: else those
 * saved for it, rig/beastClips.js clipsFor('entry:' + id)) }.
 * → { glb: Uint8Array, joints, animations: [{ name, len, channels, keyed }] }.
 */
export async function writeRiggedGlb(E, mesh, o = {}) {
  const rig = normalizeRig(E?.rig);
  if (!rig) throw new Error(`${E?.name ?? 'It'} is not rigged (📦 Objects › Physics: rig it first).`);
  // (a person's clips are the operator's, retargeted live: render/fittedPerson.js; not baked into a file yet, FEAT-166)
  if (rig.kind === 'human') throw new Error(`${E.name}: a person's rigged .glb is not written yet; export it as a plain .glb (its rig stays on its entry).`);
  const fps = o.fps ?? RIGGED_FPS;
  const crease = o.crease ?? CREASE_DEFAULT;
  // (in its bones' frame: its head along +z, as glTF's front is)
  const pos = turnY(await entryFramePos(E, mesh, crease), rig.yaw).map((v) => v * rig.scale);
  const { base: _b, ...rest } = mesh;
  const regions = mesh.regions.map((r, k) => ({ ...r, ...(E.parts?.[k]?.phys && !r.phys ? { phys: E.parts[k].phys } : {}), ...(E.parts?.[k]?.wind ? { wind: E.parts[k].wind } : {}) }));
  const m = { ...rest, pos, regions };
  const file = { ...rig, yaw: 0, scale: 1, forward: '+z' };
  const joints = rigJoints(file);
  // its moves: the built-in ones (a keyed one saved under the same id in its place, as the world plays it), then its own
  const saved = o.keyed ?? clipsFor('entry:' + E.id);
  const built = await builtInMoves(E, { ids: o.moves ?? null, fps });
  const list = built.map((c) => (saved[c.id] ? { clip: saved[c.id], keyed: true } : { clip: c, keyed: false }));
  for (const c of Object.values(saved)) if (c && !built.some((b) => b.id === c.id)) list.push({ clip: c, keyed: true });
  const animations = list.map(({ clip, keyed }) => ({ ...clipAnimation(clip, file, { fps, extras: { fireSim: { id: clip.id, label: clip.label, loop: clip.loop, keyed } } }), keyed }));
  const parts = compactRegions(m).regions.map((r) => ({ name: r.name, color: r.color, material: r.material, ...(r.phys ? { phys: r.phys } : {}), ...(r.wind ? { wind: r.wind } : {}), ...(r.look ? { look: r.look } : {}), ...(r.layers?.length ? { layers: r.layers } : {}) }));
  const extras = {
    fireSim: {
      format: RIGGED_FORMAT,
      v: RIGGED_VERSION,
      name: E.name,
      tags: E.tags ?? [],
      ...(E.category ? { category: E.category } : {}),
      ...(E.kind ? { kind: E.kind } : {}),
      ...(E.kg ? { kg: E.kg } : {}),
      ...(E.wind ? { wind: E.wind } : {}),
      collision: E.collision ?? null,
      crease,
      rig: file,
      from: { forward: rig.forward, yaw: rig.yaw, scale: rig.scale },
      parts,
      clips: Object.fromEntries(Object.entries(saved).filter(([, c]) => c)),
      moves: list.map(({ clip, keyed }) => ({ id: clip.id, label: clip.label, len: clip.len, loop: clip.loop, keyed })),
      fps,
    },
  };
  const glb = writeGlb(m, { name: E.name, crease, baked: o.baked ?? null, packedRM: o.packedRM ?? null, skin: { joints, weights: (p) => rigWeights(p, file) }, animations, extras });
  return { glb, joints: joints.map((j) => j.name), animations: animations.map((a) => ({ name: a.name, len: a.len, channels: a.channels.length, keyed: a.keyed })) };
}

/**
 * A .glb's engine data read for its entry (editor/modelStore.js importFiles): → null (not one of ours), else
 * { fields (normalizeEntry's: its name, tags, kind, wind, kg, collision, rig, its frame as the file's),
 * part(k) (the k-th part's material, physics, wind, look, layers), clips (id → clip: its moves by keys) }.
 */
export function riggedImport(bytes) {
  const X = glbEngineExtras(bytes);
  if (!X || X.format !== RIGGED_FORMAT) return null;
  const rig = normalizeRig(X.rig);
  const fields = {
    ...(X.name ? { name: String(X.name) } : {}),
    ...(Array.isArray(X.tags) ? { tags: X.tags } : {}),
    ...(X.category ? { category: X.category } : {}),
    ...(X.kind ? { kind: X.kind } : {}),
    ...(X.kg ? { kg: X.kg } : {}),
    ...(X.wind ? { wind: X.wind } : {}),
    ...(X.collision?.mode ? { collision: X.collision } : {}),
    ...(rig ? { rig } : {}),
    // (the file is in its bones' frame: kept as it is, so the rig fits it)
    transform: { scale: 1, up: 'y', rot: [0, 0, 0], pivot: 'origin' },
  };
  const P = Array.isArray(X.parts) ? X.parts : [];
  const part = (k) => {
    const p = P[k];
    if (!p) return {};
    return { ...(p.material ? { material: p.material } : {}), ...(p.color ? { color: p.color } : {}), ...(p.phys ? { phys: p.phys } : {}), ...(p.wind ? { wind: p.wind } : {}), ...(p.look ? { look: p.look } : {}), ...(p.layers?.length ? { layers: p.layers } : {}) };
  };
  const clips = Object.fromEntries(Object.entries(X.clips ?? {}).map(([id, c]) => [id, normalizeClip(c)]).filter(([, c]) => c));
  return { fields, part, clips, extras: X };
}

/**
 * A rigged object of the library by id, read from the store, as its skinned .glb (the Rig's stand-in for it).
 * layerMaps(mesh): its layers' bake (objects/layerTextures.js layerMaps, in a browser), else none.
 * → writeRiggedGlb's, and { entry, file (a name for it) }.
 */
export async function exportRiggedEntry(store, id, { layerMaps = null, ...o } = {}) {
  const { loadDesign, creaseOf } = await import('./library.js');
  const D = await loadDesign(store, id);
  if (!D) throw new Error('Its files are not in this browser (📦 Objects: import them again).');
  const { base: _b, ...mesh } = D.mesh;
  const need = mesh.regions.some((r) => r.layers?.length || (r.maps?.rough && r.maps?.metal));
  const made = need && layerMaps ? await layerMaps(mesh).catch((e) => (console.warn('rigged .glb: the layers not baked', e), {})) : {};
  const r = await writeRiggedGlb(D.entry, mesh, { crease: creaseOf(D.entry), baked: made.baked ?? null, packedRM: made.packedRM ?? null, ...o });
  return { ...r, entry: D.entry, file: `${D.entry.name.replace(/[^\w.-]+/g, '_') || 'object'}.glb` };
}
