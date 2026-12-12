/**
 * The Rig's human figure (operator/rig.js OperatorFigure: his skinned body, carrier and sling on one skeleton of
 * BONES, his kit on its bones) as a standard glTF 2.0 binary with his clips, for Blender and any glTF reader (the
 * Rig's ⤓ .glb for the man selected).
 *
 * Each clip is sampled off a figure as it plays it (fig.play, held at each frame by fig.setPhase, fig.update: the
 * clip as his weapon's style and the clips' adjustments have it, not only the raw keys), fps frames a second over
 * its length, every bone's turn and the place of those that move; on a figure of his own (the same assets and
 * loadout: a draw or a holster moves his kit, so the one on the stage is left as it is), the tracks put on his
 * bones (by their uuids, so nothing else named alike takes them). Written by three.js's GLTFExporter (his skin,
 * inverse binds, the kit on his bones, the animations). In a browser (the exporter reads its blobs with
 * FileReader; node: the tests give it one).
 */
import * as THREE from 'three';

export const FIGURE_FPS = 30;

/**
 * Clips sampled off figure fig into three.js AnimationClips (names: those to take, else every clip it has:
 * fig.A.clips), their tracks on the bones of 'to' (a figure of the same BONES: fig itself by default).
 * → [AnimationClip] (named as asked; a clip it cannot play here left out).
 */
export function sampleFigureClips(fig, { names = null, fps = FIGURE_FPS, maxLen = 20, to = fig } = {}) {
  const bones = fig.skel.bones, onto = to.skel.bones;
  const out = [];
  const list = names ?? Object.keys(fig.A.clips ?? {});
  for (const name of list) {
    // (played from its start, or refused: not his to play here, the one before still on)
    if (fig.current) fig.current.time = Math.max(fig.current.time, 1e-3);
    fig.play(name, { fade: 0, restart: true, force: true });
    const a = fig.current;
    if (!a || a.time !== 0) continue;
    const len = Math.min(maxLen, a.getClip().duration);
    if (!(len > 0)) continue;
    const N = Math.max(1, Math.round(len * fps));
    const times = new Float32Array(N + 1);
    const Q = bones.map(() => new Float32Array((N + 1) * 4));
    const P = bones.map(() => new Float32Array((N + 1) * 3));
    for (let i = 0; i <= N; i++) {
      times[i] = (i / N) * len;
      fig.setPhase(i / N);
      fig.update(0);
      bones.forEach((b, k) => {
        const q = b.quaternion;
        // (the short way from the frame before)
        const o = (i - 1) * 4, R = Q[k];
        const s = i > 0 && R[o] * q.x + R[o + 1] * q.y + R[o + 2] * q.z + R[o + 3] * q.w < 0 ? -1 : 1;
        R.set([q.x * s, q.y * s, q.z * s, q.w * s], i * 4);
        P[k].set([b.position.x, b.position.y, b.position.z], i * 3);
      });
    }
    const tracks = [];
    bones.forEach((b, k) => {
      const u = onto[k].uuid;
      tracks.push(new THREE.QuaternionKeyframeTrack(`${u}.quaternion`, times, Q[k]));
      const p = P[k];
      let moves = false;
      for (let i = 3; i < p.length && !moves; i++) moves = Math.abs(p[i] - p[i % 3]) > 1e-6;
      if (moves) tracks.push(new THREE.VectorKeyframeTrack(`${u}.position`, times, p));
    });
    out.push(new THREE.AnimationClip(name, len, tracks));
  }
  return out;
}

/**
 * The figure as a .glb with his clips (o: { names, fps, extras, onProgress(f), sampler (the figure the clips are sampled off: else
 * a new one of his assets and loadout) }). → { glb: Uint8Array, bones: [names], clips: [{ name, len }] }.
 */
export async function writeFigureGlb(fig, o = {}) {
  const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js');
  const g = fig.group;
  const was = { pos: g.position.clone(), q: g.quaternion.clone(), s: g.scale.clone(), user: g.userData };
  const S = o.sampler ?? new fig.constructor(fig.A, { zones: false, loadout: fig.loadout });
  let clips;
  try {
    // (a few clips at a time, the page drawn between: every clip he has is some 300)
    const names = o.names ?? Object.keys(S.A.clips ?? {});
    clips = [];
    for (let i = 0; i < names.length; i += 12) {
      clips.push(...sampleFigureClips(S, { ...o, names: names.slice(i, i + 12), to: fig }));
      o.onProgress?.(Math.min(1, (i + 12) / names.length));
      if (i + 12 < names.length) await new Promise((r) => setTimeout(r, 0));
    }
    // (at the origin: the file's own place)
    g.position.set(0, 0, 0);
    g.quaternion.identity();
    g.scale.set(1, 1, 1);
    g.updateMatrixWorld(true);
    // (his userData holds the figure itself: not for a file)
    g.userData = {};
    g.userData.fireSim = { format: 'fireSim.figure', v: 1, bones: fig.skel.bones.map((b) => b.name), clips: clips.map((c) => c.name), fps: o.fps ?? FIGURE_FPS, ...(o.extras ?? {}) };
    const ab = await new GLTFExporter().parseAsync(g, { binary: true, animations: clips, onlyVisible: true });
    return { glb: new Uint8Array(ab), bones: fig.skel.bones.map((b) => b.name), clips: clips.map((c) => ({ name: c.name, len: c.duration })) };
  } finally {
    g.userData = was.user;
    g.position.copy(was.pos);
    g.quaternion.copy(was.q);
    g.scale.copy(was.s);
    g.updateMatrixWorld(true);
    if (!o.sampler) S.mat?.dispose?.();
  }
}
