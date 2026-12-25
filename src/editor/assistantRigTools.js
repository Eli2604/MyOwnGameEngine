/**
 * The assistant rigs a model and moves the camera (FEAT-7, WP-ASSISTRIG; editor/assistantTools.js's rigModel in
 * the generate group, moveCamera in the movie group; assistantApi.js mixes these in):
 *
 *   rigModel     "rig this": a skeleton template fitted to a 📦 library object (named, the one open in 📦 Objects,
 *                or the one selected in the world), a person or a four-legged animal (kind auto: by its bounds,
 *                objects/rigTemplate.js), its skin weights by distance to the bones; the fit checked (the bones
 *                inside it, each vertex's weights summing to 1), kept on its entry as the Objects' 🦴 Prepare for
 *                the Rig keeps it (objects/motionEdit.js rigObject), then opened in the Rig (open: false: not).
 *                Done when called (as objectMotion is): taken off by objectMotion { rig: 'none' }.
 *   moveCamera   the editor's camera (the world's in Play/Edit, the stage's in the Rig): to a place, orbit round
 *                what it looks at, dolly in or out, frame an object whole (the editor's ⌖ Focus), at once or over
 *                seconds (editor/cameraMove.js); a new move stops the one playing.
 */
import { libraryObject } from './assistantGenerate.js';
import { planCameraMove, playCameraMove, CAMERA_RULES } from './cameraMove.js';

const r2 = (v) => Math.round(v * 100) / 100;
let moving = 0;

export const rigToolMethods = {
  async rigModel(a = {}) {
    let object = a.object;
    // (nothing named, a library object selected in the world: that one)
    if (object == null && this.ed.sel >= 0 && this.ed.mode !== 'objects') {
      const n = this.entries?.()[this.ed.sel]?.node;
      if (n?.type === 'imported' && n.params?.id) object = String(n.params.id).split('#')[0];
    }
    const { P, id } = await libraryObject(this, object);
    const M = await import('../objects/motionEdit.js');
    const { fitTemplate } = await import('../objects/rigTemplate.js');
    const pos = await M.objectPositions(id);
    const fit = fitTemplate(pos, { kind: a.kind, forward: a.forward, height: a.height, like: a.like });
    const r = await M.rigObject(P.store, id, { kind: fit.kind === 'human' ? 'human' : undefined, forward: fit.rig.forward, height: a.height, like: a.like });
    const out = {
      id,
      kind: fit.kind,
      summary: r.summary,
      bones: Object.keys(fit.rig.bones).length,
      check: fit.check,
      forward: fit.rig.forward,
      height: r2(fit.rig.height),
    };
    if (!fit.check.ok) out.note = `Look at the fit in the Rig: ${fit.check.outside.length ? `${fit.check.outside.join(', ')} outside it` : 'its weights do not sum to 1'} (its joints are handles there).`;
    if (P.doc?.().entry?.id === id) await P.select?.(id);
    if (a.open !== false && this.ed.setMode) {
      const E = await P.store.get(id);
      const { rigTargetForEntry } = await import('../rig/objects.js');
      await this.ed.setMode('rig', rigTargetForEntry(E) ?? { kind: 'human', standIn: { kind: 'rigged', name: E?.name, entry: id } });
      out.opened = 'rig';
    }
    return out;
  },

  async moveCamera(a = {}) {
    const N = this.viewNow();
    if (!N.camera) throw new Error('No view.');
    const V = N.camera.position.constructor;
    const local = (v) => N.toLocal(v.clone()).toArray();
    const from = { position: local(N.camera.position), target: N.controls ? local(N.controls.target) : local(N.camera.position.clone().add(new V(0, 0, -1).applyQuaternion(N.camera.quaternion))) };
    let to;
    if ((a.op ?? null) === 'frame') {
      // (the editor's ⌖ Focus works the pose out, its live bounds: taken, the camera put back, then moved there)
      if (N.kind !== 'world' || !this.ed.focusObject) throw new Error('frame: in Play or Edit, an object of the world (id, or the selected one).');
      if (a.id != null) this.select({ id: a.id });
      const keep = { p: N.camera.position.clone(), t: N.controls?.target.clone() };
      if (!this.ed.focusObject()) throw new Error('Nothing to frame: give an object id (getScene) or select one.');
      to = { position: local(N.camera.position), target: N.controls ? local(N.controls.target) : from.target };
      N.camera.position.copy(keep.p);
      if (keep.t) N.controls.target.copy(keep.t);
    } else to = planCameraMove(from, a);
    const apply = (q) => {
      N.camera.position.copy(N.toWorld(new V(...q.position)));
      if (N.controls) N.controls.target.copy(N.toWorld(new V(...q.target))), N.controls.update?.();
      else N.camera.lookAt(N.toWorld(new V(...q.target)));
    };
    const me = ++moving;
    const seconds = a.seconds ?? CAMERA_RULES.seconds;
    const run = playCameraMove(apply, from, to, seconds, { ease: a.ease, cancelled: () => me !== moving });
    // (a move over seconds plays on; the answer comes at once, with where it ends)
    if (!(seconds > 0)) await run;
    return { view: N.kind, op: a.op ?? 'to', from: { position: from.position.map(r2), target: from.target.map(r2) }, to: { position: to.position.map(r2), target: to.target.map(r2) }, seconds: Math.min(CAMERA_RULES.maxSeconds, +seconds || 0) };
  },
};
