/**
 * A Rig bench clip played in the world, drawn (FEAT-316, WP-BENCHOBJ; rig/benchPlayWorld.js plays it): the man's clip
 * held at the play's time, the object drawn in his frame as the bench has it (rig/benchPropsStage.js: keyed, held by
 * his hands between the grab and the release, his hands on its grip points), and where it is drawn kept on the play
 * (play.last, in the world) for where it is put down.
 *
 *   const D = benchPlayDraw(scene)
 *   D.figure(f, e)        after his figure's update (render/enemies.js): f the operator figure, e the agent
 *   D.sweep()             the plays done or gone: their objects taken off the stage
 */
import * as THREE from 'three';
import { benchPropsStage } from '../rig/benchPropsStage.js';

export function benchPlayDraw(scene) {
  const live = new Map(); // play → { stage, seen }
  let frame = 0;
  function figure(f, e) {
    const play = e?.benchPlay;
    if (!play || play.done || !f?.group) return;
    let L = live.get(play);
    if (!L) {
      const P = (play.def.benchProps ?? []).filter((p) => p.id === play.prop);
      L = { stage: benchPropsStage({ scene }), def: { ...play.def, benchProps: P } };
      L.stage.set(L.def);
      live.set(play, L);
    }
    L.seen = frame;
    // (his clip at the play's time: the clip's phase over the bench clip's length)
    if (play.clip && f.A?.clips) {
      if (f.shown !== play.clip) f.play(play.clip, { restart: true, fade: 0.15 });
      f.setPhase?.(Math.max(0, Math.min(1, play.t / Math.max(1e-3, play.length))));
    }
    L.stage.step({ def: L.def, anim: play.anim, t: play.t, fig: f });
    const h = L.stage.holders.get(play.prop);
    if (h?.group) {
      h.group.updateMatrixWorld(true);
      const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
      h.group.matrixWorld.decompose(p, q, s);
      play.last = { at: p.toArray(), q: q.toArray() };
    }
  }
  function sweep() {
    frame++;
    for (const [play, L] of live) {
      if (!play.done && frame - L.seen < 3) continue;
      L.stage.dispose();
      live.delete(play);
    }
  }
  return { figure, sweep, live };
}
