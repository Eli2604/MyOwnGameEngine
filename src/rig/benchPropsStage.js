/**
 * The objects on the Rig's bench on the stage (FEAT-316): each 📦 library object of the rig's benchProps drawn beside
 * the item (in its frame: the figure's group), posed each frame at the workbench transport's time by its keys, its grabs
 * and releases (rig/benchProps.js propPose), and the figure's hands put on its grip points while it is held or reached
 * for (gripTargets: objects/carry.js armTo, after the pose).
 *
 *   const S = benchPropsStage({ scene, load })     load(id) → a promise of the object's model (the world's by default)
 *   S.set(def)                                     its objects (added, gone) as the rig says
 *   S.step({ def, anim, t, fig, clipCarrier })     posed at t (fig: the figure on the stage, its group the frame;
 *                                                  clipCarrier(bone, t): his clip read at t, rig/benchClips.js)
 *   S.carrier(bone, t)                             a carrier's frame at t (the item's frame): as recorded when the clip
 *                                                  passed t, else read from his clip (clipCarrier: no playing it
 *                                                  through first), else as it is now
 *   S.showGrips(id | null)                         its grip points drawn as balls (BP.ballColours: L, R)
 *   S.handle(id, mode) → Object3D                  WP-BENCHOBJ: what the stage's gizmo moves: the object (mode 'move')
 *                                                  or a grip point ('L', 'R'), put where it is drawn; while it is held
 *                                                  the object (or the ball) follows it
 *   S.handleValue() → { id, mode, at, rot } | { id, mode, grip }   where it was moved to: the item's frame (at m, rot
 *                                                  deg), or the grip point in the object's own frame
 *   S.setDragging(on)                              the gizmo dragged (it follows the handle) or not (the handle it)
 *   S.letGo()                                      the gizmo let go of it
 *   S.now(id)                                      → { at, rot } where it is drawn now (the item's frame)
 *   S.dispose()
 *
 * WP-BENCHTIP (FEAT-365): what his hands hold now is put on his figure each step (fig.benchHeld: the objects' groups,
 * each group's userData.benchHeld { bones, grip, model }) so the VFX read a held prop's tip from a bench object as
 * from the 📦 object he carries (rig/vfxStage.js heldOn, heldTip): a prop swung on the bench paints its trail. The
 * Rig's stage and a bench clip played in the world (render/benchPlayDraw.js) alike.
 */
import * as THREE from 'three';
import { BP, propPose, gripTargets, handsFrame } from './benchProps.js';
import { armTo } from '../objects/carry.js';

const CARRIER_BONES = { handL: 'handL', handR: 'handR', chest: 'chest', hips: 'hips' };
const STEP = 1 / 60;

export function benchPropsStage({ scene, load = null } = {}) {
  load ??= (id) => import('../render/importedModels.js').then((M) => M.loadImportedModel(id));
  const holders = new Map(); // id → { group, object, token }
  const tape = new Map(); // anim → Map(bucket → frames)
  let fig = null, anim = null, clipCarrier = null, gripsOf = null, lastDef = null, heldFig = null;
  const inv = new THREE.Matrix4();
  // (the gizmo's handle: an object in the scene the stage's TransformControls moves; held: { id, mode })
  const proxy = new THREE.Object3D();
  proxy.name = 'benchProp:handle';
  let held = null, dragging = false;
  const ballGeo = new THREE.SphereGeometry(BP.ball, 12, 8);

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
    return clipCarrier?.(bone, t) ?? liveFrames()?.[bone] ?? null;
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
      const h = { group, object: p.object, token: {}, balls: {} };
      // (its grip points: two balls in its own frame, shown when picked)
      for (const side of ['L', 'R']) {
        const b = new THREE.Mesh(ballGeo, new THREE.MeshBasicMaterial({ color: BP.ballColours[side], depthTest: false, transparent: true, opacity: 0.9 }));
        b.renderOrder = 9;
        b.visible = false;
        b.userData.benchGrip = { id, side };
        group.add(b);
        h.balls[side] = b;
      }
      holders.set(id, h);
      scene.add(group);
      const token = h.token;
      Promise.resolve(load(p.object))
        .then((model) => {
          if (!model || holders.get(id)?.token !== token) return;
          const m = model.clone(true);
          m.traverse((o) => o.isMesh && (o.castShadow = o.receiveShadow = true));
          group.add(m);
          holders.get(id).model = m;
        })
        .catch((e) => console.warn('rig: the bench object not loaded', p.object, e));
    }
  }
  function step({ def, anim: a, t = 0, fig: f, clipCarrier: cc = null } = {}) {
    fig = f ?? null;
    anim = a ?? null;
    clipCarrier = cc;
    lastDef = def ?? null;
    const list = def?.benchProps ?? [];
    // (WP-BENCHTIP: the objects in his hands told to his figure, this step's only; another figure: the old one's taken)
    if (heldFig && heldFig !== fig) delete heldFig.benchHeld;
    heldFig = fig?.bones ? fig : null;
    const heldNow = [];
    if (heldFig) heldFig.benchHeld = heldNow;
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
      // (moved by the gizmo: where its handle is, till it is let go)
      if (dragging && held?.id === p.id && held.mode === 'move') {
        proxy.updateMatrixWorld(true);
        h.group.matrix.copy(proxy.matrixWorld).multiply(new THREE.Matrix4().makeScale(p.scale, p.scale, p.scale));
      } else h.group.matrix.copy(W).multiply(new THREE.Matrix4().compose(new THREE.Vector3(...pose.at), new THREE.Quaternion(...pose.q), new THREE.Vector3(p.scale, p.scale, p.scale)));
      for (const side of ['L', 'R']) {
        const b = h.balls[side];
        b.visible = gripsOf === p.id || held?.id === p.id && held.mode === side;
        if (dragging && held?.id === p.id && held.mode === side) {
          h.group.updateMatrixWorld(true);
          b.position.copy(h.group.worldToLocal(proxy.getWorldPosition(new THREE.Vector3())));
        } else b.position.set(...p.grip[side]);
      }
      // (the gizmo's handle, not being dragged: on the object or its grip point as posed now)
      if (held?.id === p.id && !dragging) {
        h.group.updateMatrixWorld(true);
        if (held.mode === 'move') {
          const s = new THREE.Vector3();
          h.group.matrixWorld.decompose(proxy.position, proxy.quaternion, s);
        } else h.balls[held.mode].getWorldPosition(proxy.position);
        proxy.updateMatrixWorld(true);
      }
      h.group.matrixWorldNeedsUpdate = true;
      h.group.visible = true;
      // (held by his hands: its tip read by the VFX, rig/vfxStage.js heldOn; its grip points the hands' in its frame)
      const hb = pose.held === 'hands' ? ['handL', 'handR'] : pose.held === 'handL' || pose.held === 'handR' ? [pose.held] : null;
      if (hb && h.model) {
        h.group.userData.benchHeld = { bones: hb, grip: { handL: p.grip?.L ?? [0, 0, 0], handR: p.grip?.R ?? [0, 0, 0] }, model: h.model };
        heldNow.push(h.group);
      } else delete h.group.userData.benchHeld;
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
  function showGrips(id) {
    gripsOf = id ?? null;
  }
  /** The gizmo's handle on the object or one of its grip points, put where it is drawn. */
  function handle(id, mode = 'move') {
    const h = holders.get(id);
    if (!h) return null;
    if (!proxy.parent) scene.add(proxy);
    h.group.updateMatrixWorld(true);
    if (mode === 'move') {
      const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
      h.group.matrixWorld.decompose(p, q, s);
      proxy.position.copy(p);
      proxy.quaternion.copy(q);
    } else {
      proxy.position.copy(h.balls[mode].getWorldPosition(new THREE.Vector3()));
      proxy.quaternion.identity();
      gripsOf = id;
      h.balls.L.visible = h.balls.R.visible = true;
    }
    proxy.updateMatrixWorld(true);
    held = { id, mode };
    return proxy;
  }
  /** Where the handle has it: the object in the item's frame, or the grip point in its own. */
  function handleValue() {
    if (!held) return null;
    const P = (lastDef?.benchProps ?? []).find((p) => p.id === held.id);
    const h = holders.get(held.id);
    if (!P || !h) return null;
    proxy.updateMatrixWorld(true);
    if (held.mode === 'move') {
      if (!fig?.group) return null;
      fig.group.updateMatrixWorld(true);
      const m = fig.group.matrixWorld.clone().invert().multiply(proxy.matrixWorld);
      const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
      m.decompose(p, q, s);
      const e = new THREE.Euler().setFromQuaternion(q);
      return { id: held.id, mode: 'move', at: p.toArray().map((v) => Math.round(v * 1e4) / 1e4), rot: [e.x, e.y, e.z].map((v) => Math.round(((v * 180) / Math.PI) * 100) / 100) };
    }
    h.group.updateMatrixWorld(true);
    const g = h.group.worldToLocal(proxy.getWorldPosition(new THREE.Vector3()));
    return { id: held.id, mode: held.mode, grip: g.toArray().map((v) => Math.round(v * 1e4) / 1e4) };
  }
  function letGo() {
    held = null;
    dragging = false;
  }
  /** The gizmo is being dragged (the object or ball follows its handle) or not (the handle follows them). */
  function setDragging(v) {
    dragging = !!v;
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
    proxy.parent?.remove(proxy);
    held = null;
    if (heldFig) delete heldFig.benchHeld;
    heldFig = null;
  }
  return { set, step, carrier, now, dispose, holders, showGrips, handle, handleValue, letGo, setDragging, proxy, get held() { return held; } };
}
