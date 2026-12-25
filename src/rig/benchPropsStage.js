/**
 * The objects on the Rig's bench on the stage (FEAT-316): each 📦 library object of the rig's benchProps drawn beside
 * the item (in its frame: the figure's group), posed each frame at the workbench transport's time by its keys, its grabs
 * and releases (rig/benchProps.js propPose), and the figure's hands put on its grip points while it is held or reached
 * for (gripTargets: objects/carry.js armTo, after the pose).
 *
 *   const S = benchPropsStage({ scene, load })     load(id) → a promise of the object's model (the world's by default)
 *   S.set(def)                                     its objects (added, gone) as the rig says
 *   S.step({ def, anim, t, fig })                  posed at t (fig: the figure on the stage, its group the frame)
 *   S.carrier(bone, t)                             a carrier's frame at t (the item's frame): as recorded when the clip
 *                                                  passed t, else as it is now
 *   S.now(id)                                      → { at, rot } where it is drawn now (the item's frame)
 *   S.dispose()
 */
import * as THREE from 'three';
import { propPose, gripTargets, handsFrame } from './benchProps.js';
import { armTo } from '../objects/carry.js';

const CARRIER_BONES = { handL: 'handL', handR: 'handR', chest: 'chest', hips: 'hips' };
const STEP = 1 / 60;

export function benchPropsStage({ scene, load = null } = {}) {
  load ??= (id) => import('../render/importedModels.js').then((M) => M.loadImportedModel(id));
  const holders = new Map(); // id → { group, object, token }
  const tape = new Map(); // anim → Map(bucket → frames)
  let fig = null, anim = null;
  const inv = new THREE.Matrix4();

  /** Its carriers' frames now, in the item's frame. */
  function liveFrames() {
    if (!fig?.bones || !fig.group) return null;
    fig.group.updateMatrixWorld(true);
    inv.copy(fig.group.matrixWorld).invert();
    const local = (b) => {
      const m = inv.clone().multiply(b.matrixWorld);
      const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
      m.decompose(p, q, s);
      return { p: p.toArray(), q: q.toArray() };
    };
    const F = {};
    for (const [k, n] of Object.entries(CARRIER_BONES)) if (fig.bones[n]) F[k] = local(fig.bones[n]);
    if (F.handL && F.handR) F.hands = handsFrame(F.handL.p, F.handR.p);
    return F;
  }
  function carrier(bone, t) {
    const T = tape.get(anim);
    const k = Math.round(t / STEP);
    for (const d of [0, -1, 1, -2, 2]) {
      const f = T?.get(k + d)?.[bone];
      if (f) return f;
    }
    return liveFrames()?.[bone] ?? null;
  }
  function set(def) {
    const want = new Map((def?.benchProps ?? []).map((p) => [p.id, p]));
    for (const [id, h] of holders) {
      if (want.get(id)?.object === h.object) continue;
      h.group.parent?.remove(h.group);
      holders.delete(id);
    }
    for (const [id, p] of want) {
      if (holders.has(id)) continue;
      const group = new THREE.Group();
      group.name = `benchProp:${id}`;
      group.matrixAutoUpdate = false;
      group.userData.benchProp = id;
      const h = { group, object: p.object, token: {} };
      holders.set(id, h);
      scene.add(group);
      const token = h.token;
      Promise.resolve(load(p.object))
        .then((model) => {
          if (!model || holders.get(id)?.token !== token) return;
          const m = model.clone(true);
          m.traverse((o) => o.isMesh && (o.castShadow = o.receiveShadow = true));
          group.add(m);
        })
        .catch((e) => console.warn('rig: the bench object not loaded', p.object, e));
    }
  }
  function step({ def, anim: a, t = 0, fig: f } = {}) {
    fig = f ?? null;
    anim = a ?? null;
    const list = def?.benchProps ?? [];
    if (!fig?.group) {
      for (const h of holders.values()) h.group.visible = false;
      return;
    }
    // (the carriers recorded as the clip passes this time: a grab's moment is read back from here when scrubbed)
    if (anim) {
      if (!tape.has(anim)) tape.set(anim, new Map());
      const F = liveFrames();
      if (F) tape.get(anim).set(Math.round(t / STEP), F);
    }
    fig.group.updateMatrixWorld(true);
    const W = fig.group.matrixWorld;
    const reachL = [], reachR = [];
    for (const p of list) {
      const h = holders.get(p.id);
      if (!h) continue;
      const pose = propPose(def, anim, p.id, t, carrier);
      if (!pose) continue;
      h.pose = pose;
      h.group.matrix.copy(W).multiply(new THREE.Matrix4().compose(new THREE.Vector3(...pose.at), new THREE.Quaternion(...pose.q), new THREE.Vector3(p.scale, p.scale, p.scale)));
      h.group.matrixWorldNeedsUpdate = true;
      h.group.visible = true;
      const G = anim ? gripTargets(def, anim, p.id, t, carrier) : null;
      if (G?.L) reachL.push([G.L, G.w]);
      if (G?.R) reachR.push([G.R, G.w]);
    }
    // the hands on its grip points (after his pose: the clip's arms turned to reach them)
    for (const [s, R] of [['L', reachL], ['R', reachR]]) {
      if (!R.length) continue;
      const [g, w] = R.reduce((a, b) => (b[1] > a[1] ? b : a));
      const hand = fig.bones?.['hand' + s];
      if (!hand) continue;
      const target = new THREE.Vector3(...g).applyMatrix4(W);
      const from = hand.getWorldPosition(new THREE.Vector3());
      armTo(fig, s, from.lerp(target, w));
    }
    for (const [id, h] of holders) if (!list.some((p) => p.id === id)) h.group.visible = false;
  }
  function now(id) {
    const h = holders.get(id);
    if (!h?.pose) return null;
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion(...h.pose.q));
    return { at: h.pose.at, rot: [e.x, e.y, e.z].map((v) => Math.round((v * 180) / Math.PI * 100) / 100) };
  }
  function dispose() {
    for (const h of holders.values()) h.group.parent?.remove(h.group);
    holders.clear();
    tape.clear();
  }
  return { set, step, carrier, now, dispose, holders };
}
