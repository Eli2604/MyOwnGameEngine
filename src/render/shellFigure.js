/**
 * A man of the world whose body is a picture's shell (his looks.shell: FEAT-472, WP-SHELLWORLD) drawn as himself: his
 * shell, dressed in his clothes and kit (render/shellCloth.js buildShellPerson, dressShell: as the Rig dresses him),
 * on the people's own figure. The people's renderer (render/enemies.js) builds him the operator figure every man has
 * (operator/rig.js OperatorFigure): the world's moves, his clips (walk, idle, acts), his IK and ragdoll drive its bones
 * as anyone's; here the shell is put on that figure, its bones turned as the operator's each frame (render/fittedPerson.js
 * retargetPose: each bone's world turn the operator's times its turn from its own rest), the operator's own body, clothes
 * and kit hidden, what he holds (a weapon, a mug, a torch: the objects on his hands, his weapon's and magazine's bones)
 * carried onto the shell. One path for every person: no renderer of its own, the same pool, rungs, culling and far crowd.
 *
 * By the people's rungs (render/people.js; numbers: src/files/rules/shellCloth.json world): close and near the full shell,
 * his live cloth close up (sim/clothDrape.js clothLod by his distance, as every person); on the figure rung (the operator
 * on his low meshes) the shell's far version, its entry's LOD level (sunk as the full one: objects/shellCloth.js
 * transferSink), his garments baked; past it the instanced crowd figure in his clothes' colours, as everyone. WebGL and
 * WebGPU alike (the shell's materials the library's, the garments the people's cloth material).
 *
 *   shellOn(f, e)     his shell put on the figure f (built once, in the background; another shell, clothes or kit: built
 *                     again) → f.shell { key, id, ready, failed, F, S }
 *   shellWaits(f)     true while his shell is being built (drawn meanwhile as his stand-in, as a figure not yet dressed)
 *   shellStep(f, dt, dist)   after the figure's update: the shell posed as the operator, his rung, his cloth, the operator hidden
 *   shellOff(f)       his shell taken off and let go (the figure given back)
 *   shellLooks(looks) his looks for the operator figure under the shell: no garments (his cloth is the shell's), the same
 *                     object for the same looks
 */
import * as THREE from 'three';
import { HUMAN_BONES } from '../objects/humanFit.js';
import { SHELL_CLOTH, shellKey, transferSink, hiddenPieces } from '../objects/shellCloth.js';
import { manShellOf } from '../ai/agents.js';
import { retargetPose, skinPlaced } from './fittedPerson.js';

const W = SHELL_CLOTH.world;
const _m = new THREE.Matrix4(), _n = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _s = new THREE.Vector3();
const _hips = new THREE.Vector3();
const LOOKS = new WeakMap();

/** His looks for the operator figure under the shell: no garments (his cloth is the shell's), cached per looks object. */
export function shellLooks(looks) {
  if (!looks || typeof looks !== 'object') return looks;
  let L = LOOKS.get(looks);
  if (!L) LOOKS.set(looks, (L = { ...looks, cloth: null }));
  return L;
}

/** His shell put on figure f (built in the background once; a new one when his shell, clothes or kit change). → f.shell. */
export function shellOn(f, e) {
  const id = manShellOf(e);
  if (!id) {
    if (f.shell) shellOff(f);
    return null;
  }
  // (his key worked out again only when his looks or kit are other objects: a frame's ask is cheap)
  if (f.shell && f.shell.looksRef === e.looks && f.shell.kitRef === e.kit) return f.shell;
  const key = shellKey(e);
  if (f.shell?.key === key) return Object.assign(f.shell, { looksRef: e.looks, kitRef: e.kit });
  if (f.shell) shellOff(f);
  const st = (f.shell = { key, id, ready: false, failed: null, F: null, S: null, far: null, held: new Map(), looksRef: e.looks, kitRef: e.kit });
  st.promise = build(f, st, e).catch((err) => {
    st.failed = err?.message ?? String(err);
    console.warn('shell', id, err);
    // (failed: the operator drawn as before, his own body shown again)
    unhide(f);
  });
  return st;
}

async function build(f, st, e) {
  const SC = await import('./shellCloth.js');
  const F = await SC.buildShellPerson(st.id);
  if (f.shell !== st) return disposeF(F);
  const S = await SC.dressShell(F, e);
  if (f.shell !== st) return S.dispose(), disposeF(F);
  // his far version: the entry's LOD level, skinned to the same bones, sunk as the full shell was (none: the full shell)
  try {
    await farShell(F, S, st.id);
  } catch (err) {
    console.warn('shell far version', st.id, err);
  }
  if (f.shell !== st) return S.dispose(), disposeF(F);
  F.root.name = 'shell:' + st.id;
  f.group.add(F.root);
  st.F = F;
  st.S = S;
  st.near = F.merged.filter((m) => m.visible !== false);
  st.ready = true;
}

/** His far rung's shell: the entry's LOD level W.farLevel skinned to F's bones (F.far), its paint sunk as the full one's. */
async function farShell(F, S, id) {
  const { getEntry } = await import('../objects/modelLibrary.js');
  const E = getEntry(id);
  if (!(E?.lod?.levels?.length >= W.farLevel)) return;
  const { loadImportedModel } = await import('./importedModels.js');
  const placed = await loadImportedModel(id, W.farLevel);
  skinPlaced(F, placed.clone(true), { far: true });
  const hide = hiddenPieces(F.far.map((m) => `${m.name} ${m.material?.name ?? ''}`), S.hideKinds ?? []);
  F.far.forEach((m, i) => {
    if (hide.has(i)) m.userData.shellHidden = true;
    const P = m.geometry.getAttribute('position');
    if (S.sinkFrom) {
      P.array.set(transferSink(P.array, S.sinkFrom.pos, S.sinkFrom.sunk));
      P.needsUpdate = true;
      m.geometry.computeVertexNormals();
    }
  });
}

/**
 * While his shell is being built: drawn as his stand-in (as a figure not dressed yet, operator/dressing.js dressGate), at
 * most rules world.wait s (now: seconds, any clock that runs on); past it the operator figure till the shell is in.
 */
export function shellWaits(f, now = 0) {
  const st = f.shell;
  if (!st || st.ready || st.failed) return false;
  st.t0 ??= now;
  return now - st.t0 <= W.wait;
}

/**
 * After the figure's update (render/enemies.js driveOperator): the shell's bones turned as the operator's, its hips moved as
 * his (scaled to its height), his rung's shell shown, his cloth stepped (live close up, baked further), what he holds
 * carried onto the shell, the operator's own meshes hidden. dist: his distance from the camera (m).
 */
export function shellStep(f, dt = 0, dist = 0) {
  const st = f.shell;
  if (!st?.ready) return;
  const F = st.F;
  if (!F.op) return;
  pose(F, f);
  // his rung: on the operator's low meshes (the people's FIGURE level) the far shell
  const far = f.detail === false && !!F.far?.length;
  if (far !== st.far) {
    st.far = far;
    for (const m of st.near) m.visible = !far;
    for (const m of F.far ?? []) m.visible = far && !m.userData.shellHidden;
  }
  const shadow = f.lodShadow !== false;
  if (st.shadow !== shadow) {
    st.shadow = shadow;
    for (const m of F.casters) m.castShadow = shadow;
  }
  // his cloth: live within its reach close up, baked on his bones further (and on the far rung, whatever the distance)
  st.S.update(dt, far ? Infinity : dist);
  held(f, st);
  hide(f, st);
}

/** The shell's bones as the operator figure's now (his clip, his IK, his posture): retargeted, its own lengths kept. */
function pose(F, f) {
  const B = f.bones;
  _hips.copy(B.hips.position);
  const P = retargetPose(F.rig, F.op, (n) => B[n]?.quaternion ?? null, _hips);
  for (const name of HUMAN_BONES) F.b[name].quaternion.copy(P.q[name]);
  F.b.hips.position.copy(P.hips);
  // (his root's move off its rest too, scaled as the hips': a lying man, one in a seat)
  const k = F.rig.bones.hips[1] / Math.max(1e-6, F.op.rest.hips[1]);
  const r0 = F.op.rest.root;
  F.b.root.position.copy(F.b.root.userData.rest).add(_v.set(B.root.position.x - r0[0], B.root.position.y - r0[1], B.root.position.z - r0[2]).multiplyScalar(k));
  F.root.updateMatrixWorld(true);
}

/**
 * What he holds carried onto the shell: each object (not a bone, not his skinned body) on the operator bones of rules
 * world.held moved under a holder on the shell bone named, placed each frame as it was on the operator's (his weapon held
 * as he holds it, his mug in his hand), its distance from that bone scaled by the shell's height over his.
 */
function held(f, st) {
  const F = st.F;
  const k = F.rig.bones.hips[1] / Math.max(1e-6, F.op?.rest.hips[1] ?? 0.97);
  f.group.updateMatrixWorld(true);
  for (const [from, onto] of Object.entries(W.held)) {
    const ob = f.bones[from], sb = F.b[onto], ab = f.bones[onto];
    if (!ob || !sb || !ab) continue;
    let h = st.held.get(from);
    if (!h) {
      h = new THREE.Group();
      h.name = 'held:' + from;
      h.matrixAutoUpdate = false;
      sb.add(h);
      st.held.set(from, h);
    }
    for (const c of [...ob.children]) if (!c.isBone && !c.isSkinnedMesh && !c.userData.zone && !c.userData.anatomy) h.add(c);
    // (where it is on the operator, from the bone it goes onto: that bone's turn from the shell's undone, so it points as his)
    _m.copy(ab.matrixWorld).invert().multiply(ob.matrixWorld);
    _m.decompose(_v, _q, _s);
    _v.multiplyScalar(k);
    _m.compose(_v, _q, _s);
    _n.makeRotationFromQuaternion(F.op.turns[onto]).invert();
    h.matrix.multiplyMatrices(_n, _m);
    h.matrixWorldNeedsUpdate = true;
  }
}

/** The operator's own meshes hidden (his body, clothes, hair, kit): every mesh of his group but the shell and what he holds. */
function hide(f, st) {
  const skip = st.F.root;
  const walk = (o) => {
    if (o === skip) return;
    if ((o.isMesh || o.isPoints || o.isLine) && o.visible) {
      o.visible = false;
      (st.hidden ??= new Set()).add(o);
    }
    for (const c of o.children) walk(c);
  };
  for (const c of f.group.children) walk(c);
}

/** The operator's own meshes shown again (his shell failed or taken off). */
function unhide(f) {
  for (const o of f.shell?.hidden ?? []) o.visible = true;
}

function disposeF(F) {
  F.root.removeFromParent();
  for (const m of [...F.merged, ...(F.far ?? [])]) m.geometry.dispose();
}

/** His shell taken off the figure and let go (what he held put back on the operator's bones). */
export function shellOff(f) {
  const st = f.shell;
  if (!st) return;
  f.shell = null;
  if (st.F) {
    for (const [from, h] of st.held) {
      const ob = f.bones?.[from];
      for (const c of [...h.children]) ob ? ob.add(c) : h.remove(c);
      h.removeFromParent();
    }
    for (const o of st.hidden ?? []) o.visible = true;
    st.S?.dispose();
    disposeF(st.F);
  }
}
