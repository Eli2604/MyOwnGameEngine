/**
 * The Rig stage's side of the objects on the bench (FEAT-316, WP-BENCHOBJ), kept apart from rig/stage.js: the gizmo
 * that moves an object or one of its grip points on the stage, his own clips for the workbench to pick, his clip read
 * for the grab (where his hands are at any time of it: rig/benchClips.js), and his clip held at the workbench
 * transport's time while the objects' clip plays or is scrubbed.
 *
 *   const W = benchPropsWiring({ scene, camera, renderer, controls, stage, panel, figure, ownClips })
 *       stage() → the benchPropsStage; panel() → the workbench panel; figure() → the selected man ({ fig, play }) or
 *       null; ownClips() → { id: clip } (ai/customAnims.js customLibrary().clips)
 *   W.panelHooks() → { onPropGizmo, ownClips, clipCarrier, onPlay }   for mountRigWorkbenchPanel
 *   W.clipCarrier(anim) → carrier(bone, t) | null                    his clip of that animation read at t
 *   W.gizmo(id, mode)                                               ✥: on (translate), again (rotate, an object), off
 */
import * as THREE from 'three';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { BP } from './benchProps.js';
import { ownClipCarrier, sampledCarrier } from './benchClips.js';

export function benchPropsWiring({ scene, camera, renderer, controls, stage, panel, figure, ownClips = () => ({}) } = {}) {
  let drag = null;
  const cache = new Map(); // key → carrier

  function makeDrag() {
    const g = new TransformControls(camera, renderer.domElement);
    g.setSize(BP.gizmoSize);
    scene.add(g.getHelper());
    g.addEventListener('dragging-changed', (ev) => {
      if (controls) controls.enabled = !ev.value;
      const S = stage();
      S?.setDragging(ev.value);
      if (ev.value) return;
      const v = S?.handleValue();
      const P = panel();
      if (!v || !P) return;
      if (v.mode === 'move') P.propMoved(v.id, { at: v.at, rot: v.rot });
      else P.setGrip(v.id, v.mode, v.grip);
    });
    return g;
  }
  function off() {
    drag?.detach();
    const S = stage();
    S?.letGo();
    S?.showGrips(null);
  }
  /** ✥ pressed: the gizmo on it; pressed again: an object's turn (rotate), then off. */
  function gizmo(id, mode = 'move') {
    const S = stage();
    if (!S) return 'No objects on the stage.';
    drag ??= makeDrag();
    const same = S.held?.id === id && S.held?.mode === mode && drag.object;
    if (same) {
      if (mode === 'move' && drag.mode === 'translate') return drag.setMode('rotate'), 'rotate';
      return off(), 'off';
    }
    const h = S.handle(id, mode);
    if (!h) return 'Not on the stage yet.';
    drag.setMode('translate');
    drag.attach(h);
    return mode === 'move' ? 'move' : 'grip';
  }

  /** His clip of the animation read at t (in his figure's frame: the item's): his own clip's hand keys, else the clip sampled on a copy of his skeleton. */
  function clipCarrier(anim) {
    const P = panel();
    const a = P?.curRig?.().animations?.find((x) => x.id === anim);
    if (!a?.clip) return null;
    const own = ownClips()[a.clip];
    const M = figure();
    const key = `${a.id}|${a.clip}|${a.length}|${own ? JSON.stringify(own.ik ?? null).length : ''}|${M?.fig?.group?.uuid ?? ''}`;
    if (cache.has(key)) return cache.get(key);
    let c = own ? ownClipCarrier(own, a.length) : null;
    if (!c && M?.fig?.bones?.hips) {
      const f = M.fig;
      const clip = f.A?.clips?.[own?.base && own.base !== '_rest' ? own.base : a.clip] ?? null;
      if (clip) {
        let root = f.bones.hips;
        while (root.parent?.isBone) root = root.parent;
        f.group.updateMatrixWorld(true);
        const base = f.group.matrixWorld.clone().invert().multiply(root.parent?.matrixWorld ?? new THREE.Matrix4());
        const bones = {};
        for (const n of ['handL', 'handR', 'chest', 'hips']) if (f.bones[n]?.name) bones[n] = f.bones[n].name;
        const S = sampledCarrier(root, clip, { bones, base });
        const k = clip.duration / Math.max(1e-3, a.length);
        c = (bone, t) => S(bone, t * k);
      }
    }
    if (cache.size > 16) cache.clear();
    cache.set(key, c);
    return c;
  }

  /** His clip held at the workbench transport's time (the objects' clip names it): scrubbed or played, he goes with it. */
  function onPlay(a, T) {
    const M = figure();
    if (!M?.fig || !a?.clip) return;
    if (M.fig.shown !== a.clip) M.play?.(a.clip);
    M.fig.setPhase?.(Math.max(0, Math.min(1, (T?.t ?? 0) / Math.max(1e-3, a.length))));
  }

  function panelHooks() {
    return {
      onPropGizmo: (id, mode) => gizmo(id, mode),
      ownClips: () => Object.values(ownClips()).map((c) => ({ id: c.id, label: c.label ?? c.name ?? c.id, length: c.length ?? null })),
      clipCarrier: (anim) => clipCarrier(anim),
      onPlay: (a, T) => onPlay(a, T),
    };
  }
  return { panelHooks, clipCarrier, gizmo, off };
}
