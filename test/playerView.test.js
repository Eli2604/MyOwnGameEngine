import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { operatorClips, OperatorFigure, solve, pose0, weaponKit, P, BI, REST } from '../src/operator/rig.js';
import { buildViewModel, reloadPose, localToVM, deltaToVM, VIEWMODEL_LAYER, VM_POINTS, VM_HOLD, SUPPORT, TRIGGER, moveGrip, fingerLines, ELBOW_PISTOL, PISTOL_LIFT } from '../src/player/view/viewModel.js';
import { reloadPlan } from '../src/ai/weaponState.js';

/**
 * Your own figure and weapon (browser check round 3): in third person the figure is the operator's,
 * made with the weapon in your hands and your loadout, drawn with the figure's lit material (it was
 * the async compile's flat grey stand-in, its program started only when you pressed H, and made
 * unarmed); in first person the viewmodel is the figure's sculpted rifle, hands and sleeves in one
 * skinned mesh (one draw, its own camera layer), and the reload moves the left hand and the magazine.
 */

/** A box at a figure-space point, its vertices skinned to one bone, with the figure's attributes. */
function skinnedBox(at, bone, id = 4, s = 0.04) {
  const g = new THREE.BoxGeometry(s, s, s).translate(at[0], at[1], at[2]);
  const n = g.attributes.position.count;
  g.setAttribute('aId', new THREE.BufferAttribute(new Float32Array(n).fill(id), 1));
  g.setAttribute('aUV', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  g.setAttribute('aAO', new THREE.BufferAttribute(new Float32Array(n).fill(1), 1));
  g.deleteAttribute('uv');
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let v = 0; v < n; v++) (si[v * 4] = bone), (sw[v * 4] = 1);
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  return g;
}
/** The operator's assets in node: boxes for the meshes (the body's forearms and chest, the gloves on the grips), the real clips and weapons. */
function assets() {
  const geo = () => new THREE.BoxGeometry(0.05, 0.05, 0.05);
  const mat = new THREE.MeshStandardMaterial();
  const sl = solve(Object.assign(pose0(), { sling: 1 })), sl2 = solve(Object.assign(pose0(), { sling2: 1 }));
  const body = mergeGeometries([skinnedBox(P.ER, BI.foreArmR, 0, 0.08), skinnedBox(P.EL, BI.foreArmL, 0, 0.08), skinnedBox([0, 1.3, 0], BI.chest, 17, 0.3)]);
  // (the hands' boxes on the palms: 3 cm before the wrists' pivots, which WP-HANDS3 moved back to a man's 8 cm behind the knuckles)
  const hands = mergeGeometries([skinnedBox(P.WRc, BI.handR), skinnedBox(P.WLc, BI.handL)]);
  // the rifle: a long box along its barrel, in weapon-bone space (as operator/rig.js geometryOf(R.gun, REST.weapon))
  const rifle = new THREE.BoxGeometry(1, 0.06, 0.04).translate(0.49, 0.045, 0);
  const Rm = new THREE.Matrix4().makeBasis(new THREE.Vector3(...P.R.x), new THREE.Vector3(...P.R.y), new THREE.Vector3(...P.R.z));
  rifle.applyMatrix4(Rm);
  const A = Object.assign({
    person: [body, geo(), geo(), hands], carrier: geo(), sling: geo(), rifle, mag: geo(), helmet: geo(), pack: geo(), secondary: geo(), antenna: geo(), mic: geo(), foam: geo(),
    cords: [], black: mat, grenade: geo(), grenadeFuse: geo(), grenadeMat: mat, flashTex: null, drone: new THREE.Group(), goggles: new THREE.Group(), ctrl: new THREE.Group(),
    slungPos: sl.weaponPos, slungQ: sl.weapon, slung2Pos: sl2.weaponPos, slung2Q: sl2.weapon, clips: operatorClips(),
  }, weaponKit());
  return A;
}

test('third person: your figure is the operator, with the rifle in your hands and your loadout on, drawn with its lit material', async () => {
  globalThis.document ??= { createElement: () => ({ style: {}, remove() {} }), body: { appendChild() {} }, getElementById: () => null, querySelector: () => null };
  const { Walkthrough, ME_STAND } = await import('../src/player/walk.js');
  const scene = new THREE.Scene();
  const me = Object.create(Walkthrough.prototype);
  Object.assign(me, {
    third: true, tool: 'rifle', opAssets: assets(), view: { scene, camera: new THREE.PerspectiveCamera() },
    pos: new THREE.Vector3(2, 0.1, 2), yaw: 0, pitch: 0, scoped: false, arms: null, armsEv: [], crawl: false, aimK: 0,
    gear: () => ({ kit: { primary: 'rifle', mags: 3, pack: 'assault', helmet: true, armour: 'carrier' } }),
  });
  const w = { voxelAt: () => -1, mat: [], time: 0 };
  me.thirdView(1 / 60, false, w);
  const f = me.meFig;
  assert.ok(f instanceof OperatorFigure, 'the operator figure');
  assert.equal(f.loadout, 'rifle', 'made with the rifle in his hands (it was made unarmed)');
  assert.ok(f.group.visible && f.group.parent === scene);
  // its body: the figure's own material, lit and shaded per pixel (not a basic, unlit one)
  const body = [];
  f.group.traverse((o) => o.isSkinnedMesh && body.push(o));
  assert.ok(body.length > 0 && body.every((m) => m.material === f.mat));
  assert.ok(f.mat.isMeshPhysicalMaterial && !f.mat.isMeshBasicMaterial, 'a lit physical material');
  assert.ok(typeof f.mat.onBeforeCompile === 'function' && f.mat.userData.uCloth && f.mat.customProgramCacheKey() === new OperatorFigure(me.opAssets, { zones: false }).mat.customProgramCacheKey(), "the soldiers' program");
  // (while it compiles, the stand-in is khaki, not grey)
  assert.deepEqual(f.mat.userData.standColor, ME_STAND);
  assert.ok(ME_STAND[0] > ME_STAND[2] * 1.4, 'a warm khaki');
  // your loadout worn
  assert.ok(f.kitShown && JSON.parse(f.kitShown).pack === 'assault');
  // something else in your hands: the bare-handed figure (its own loadout), the rifle's kept for later
  me.tool = 'hose';
  me.thirdView(1 / 60, false, w);
  assert.equal(me.meFig.loadout, 'unarmed');
  assert.equal(f.group.visible, false, 'the rifle figure hidden');
  me.tool = 'rifle';
  me.thirdView(1 / 60, false, w);
  assert.equal(me.meFig, f, 'the same figure again');
});

test('first person: the viewmodel is the sculpted rifle, gloved hands and sleeves in one skinned mesh, one draw, on its own layer', () => {
  const A = assets();
  const mat = new THREE.MeshPhysicalMaterial();
  const vm = buildViewModel(A, { kind: 'rifle', attach: { optic: 'reddot', muzzle: 'suppressor', under: 'gl', light: true }, mat });
  const meshes = [];
  vm.group.traverse((o) => o.isMesh && meshes.push(o));
  assert.equal(meshes.length, 1, 'one mesh');
  assert.equal(vm.draws, 1);
  const m = meshes[0];
  assert.ok(m.isSkinnedMesh && m.material === mat && m.skeleton.bones.length === 3);
  assert.equal(m.layers.mask, 1 << VIEWMODEL_LAYER, 'only on its layer');
  const g = m.geometry, n = g.attributes.position.count;
  const ids = new Set(g.attributes.aId.array);
  assert.ok(ids.has(4) && ids.has(0) && ids.has(6), 'gloves, sleeves and metal (the attachments as metal) in it');
  assert.ok(!ids.has(17), 'not his chest: only the forearms and hands');
  // the left hand on its own bone, the magazine on its own; the rest with the gun
  const bones = new Set();
  for (let v = 0; v < n; v++) bones.add(g.attributes.skinIndex.getX(v));
  assert.deepEqual([...bones].sort(), [0, 1, 2]);
  // the barrel along −z, the muzzle (with the suppressor) well out in front, the sight on the axis
  assert.ok(vm.muzzle[2] < -0.8 && Math.abs(vm.muzzle[0]) < 0.01 && Math.abs(vm.muzzle[1] + 0.07) < 0.01, `the muzzle ${vm.muzzle.map((x) => x.toFixed(2))}`);
  // the rifle's frame is a proper rotation: a hand on its right is on the right in view
  const rightHand = localToVM(P.rl(P.WR)), leftHand = localToVM(P.rl(P.WL));
  assert.ok(leftHand[2] < rightHand[2] - 0.2, 'the left hand further out along the barrel');
  g.computeBoundingBox();
  assert.ok(g.boundingBox.max.z > 0 && g.boundingBox.min.z < -0.8, 'from the stock behind the eye to the muzzle');
  // other primaries: their own meshes, still one draw
  for (const kind of ['carbine', 'marksman', 'shotgun', 'pistol', 'mg', 'secondary']) {
    const v = buildViewModel(A, { kind, attach: {}, mat });
    let k = 0;
    v.group.traverse((o) => o.isMesh && k++);
    assert.equal(k, 1, kind);
    assert.ok(v.mesh.geometry.attributes.position.count > 24, `${kind}: its gun in it`);
  }
});

test('first person: the hands hold the gun (browser check round 5): the forefinger on the trigger, the left hand on the handguard, the pistol in a two-handed grip on the sight line', () => {
  const A = assets();
  const mat = new THREE.MeshPhysicalMaterial();
  const near = (a, b, e) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < e;
  // the forefinger: from its knuckle, no longer along the receiver but curled onto the trigger's face
  for (const T of [TRIGGER.rifle, TRIGGER.pistol]) {
    const { straight, curled } = fingerLines(T);
    assert.deepEqual(curled[0], straight[0], 'from the same knuckle');
    assert.ok(near(curled.at(-1), T, 0.008), `its tip on the trigger (${curled.at(-1).map((x) => x.toFixed(3))})`);
    assert.ok(straight.at(-1)[0] - T[0] > 0.05, 'it was laid along the receiver, out past the trigger');
  }
  // the left hand: its grip moved from the vertical grip to the handguard's axis
  const M = moveGrip(P.fgp.c, Math.PI / 2, [...SUPPORT.rifle, 0]);
  const at = new THREE.Vector3(...P.rw(P.fgp.c)).applyMatrix4(M);
  assert.ok(near(P.rl(at.toArray()), [...SUPPORT.rifle, 0], 1e-6));
  const vm = buildViewModel(A, { kind: 'rifle', attach: {}, mat });
  const g = vm.mesh.geometry, si = g.attributes.skinIndex, pos = g.attributes.position;
  let ly = -1e9;
  for (let v = 0; v < pos.count; v++) if (si.getX(v) === 1) ly = Math.max(ly, pos.getY(v));
  assert.ok(ly > localToVM([0, SUPPORT.rifle[1] - 0.06, 0])[1], `the left hand up at the handguard (its top ${ly.toFixed(3)})`);
  // the pistol: raised so its sights are on the line of sight, held out further, its own hold
  const pv = buildViewModel(A, { kind: 'pistol', attach: {}, mat });
  pv.mesh.geometry.computeBoundingBox();
  const top = pv.mesh.geometry.boundingBox.max.y;
  assert.ok(Math.abs(top) < 0.015, `the pistol's sights on the line of sight (top ${top.toFixed(3)})`);
  assert.deepEqual([pv.hip, pv.eye], [VM_HOLD.pistol.hip, VM_HOLD.pistol.eye]);
  assert.ok(pv.eye[2] < vm.eye[2] - 0.15, 'the pistol out at arm’s length');
  assert.ok(pv.muzzle[2] < -0.05 && Math.abs(pv.muzzle[1]) < 0.04, `the pistol's muzzle (${pv.muzzle.map((x) => x.toFixed(2))})`);
  // its left hand cupped round the right, on the grip (not out at the rifle's handguard)
  let lz = -1e9;
  for (let v = 0; v < pv.mesh.geometry.attributes.position.count; v++) if (pv.mesh.geometry.attributes.skinIndex.getX(v) === 1) lz = Math.max(lz, pv.mesh.geometry.attributes.position.getZ(v));
  assert.ok(lz > -0.05, `the left hand by the grip (${lz.toFixed(3)})`);
  // at the hip both hands and the gun in a 72° view: the right glove in front of the camera
  const R = localToVM(P.rl(P.WR)), z = vm.hip[2] + R[2], y = vm.hip[1] + R[1];
  assert.ok(z < -0.25 && Math.atan2(-y, -z) < (36 * Math.PI) / 180, `the right hand in the view at the hip (${((Math.atan2(-y, -z) * 180) / Math.PI).toFixed(0)}° down)`);
});

test('first person: the reload takes the left hand to the magazine, to the pouch and back, the magazine with it; the gun does not tip', () => {
  const plan = reloadPlan('rifle');
  const toMag = VM_POINTS.magGrab.map((x, k) => x - VM_POINTS.left[k]);
  const near = (a, b, e = 0.02) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < e;
  assert.deepEqual(reloadPose(plan, -1).hand, [0, 0, 0]);
  const tD = plan.phases.find((p) => p.name === 'draw').at, tI = plan.phases.find((p) => p.name === 'insert').at, tB = plan.phases.find((p) => p.name === 'bolt').at;
  // release: the hand on the magazine, then the empty one falls
  assert.ok(near(reloadPose(plan, tD * 0.56).hand, toMag), 'the hand on the magazine');
  const drop = reloadPose(plan, tD * 0.9);
  assert.ok(drop.mag[1] < -0.2, `the empty one falling (${drop.mag[1].toFixed(2)})`);
  // draw: down to the pouch (out of view), the fresh one in the hand
  const pouch = reloadPose(plan, tD + (tI - tD) * 0.5);
  assert.ok(pouch.hand[1] < -0.3);
  const back = reloadPose(plan, tD + (tI - tD) * 0.8);
  assert.ok(back.shown && near(back.mag, back.hand.map((x, k) => x - toMag[k]), 1e-9), 'the magazine in his hand');
  // insert: home in the well
  assert.ok(near(reloadPose(plan, tI + (tB - tI) * 0.6).mag, [0, 0, 0], 1e-9));
  // the bolt, then the hand back on the handguard
  const atBolt = reloadPose(plan, tB + (plan.total - tB) * 0.4).hand;
  assert.ok(atBolt[1] > 0.01 && atBolt[0] < -0.3, 'back and up at the charging handle (from the handguard)');
  assert.ok(near(reloadPose(plan, plan.total - 1e-4).hand, [0, 0, 0], 0.005), 'back on the handguard');
  for (let t = 0; t < plan.total; t += 0.05) assert.ok(Math.abs(reloadPose(plan, t).cant) <= 0.15, 'a little cant, no tipping');
  // a tactical reload (no bolt): the hand back after the insert
  const tac = reloadPlan('rifle', { empty: false, tactical: true });
  assert.ok(near(reloadPose(tac, tac.total - 1e-4).hand, [0, 0, 0], 0.005));
  assert.deepEqual(deltaToVM([1, 0, 0]), [0, 0, -1], 'along the barrel is forward in view');
});
test('first person: the pistol aimed, the forearms fall away to the lower corners, not along the line of sight over the hands (PLAN3 FO)', () => {
  // (browser check round 5 and after ET: aimed, both sleeves ran back towards the eye, hid the hands and the grip and
  // filled the lower third of the view; measured on the sculpted figure, 13 % of the view sleeves, now ~8 %)
  for (const side of ['right', 'left']) {
    const W = P.rl(side === 'right' ? P.WR : P.WL);
    const w = localToVM(W);
    const wrist = [VM_HOLD.pistol.eye[0] + w[0], VM_HOLD.pistol.eye[1] + w[1] + PISTOL_LIFT, VM_HOLD.pistol.eye[2] + w[2]];
    const toEye = wrist.map((v) => -v);
    const arm = deltaToVM(ELBOW_PISTOL[side]);
    const cos = (a, b) => (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / Math.hypot(...a) / Math.hypot(...b);
    const ang = (Math.acos(cos(arm, toEye)) * 180) / Math.PI;
    assert.ok(ang > 60, `the ${side} forearm ${ang.toFixed(0)}° off the line from the wrist to the eye`);
    assert.ok(arm[1] < 0 && Math.sign(arm[0]) === (side === 'right' ? 1 : -1), `the ${side} forearm down and out to its side`);
  }
});
