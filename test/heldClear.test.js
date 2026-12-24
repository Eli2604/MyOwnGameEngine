import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { operatorClips, OperatorFigure, solve, pose0, weaponKit, P, BI } from '../src/operator/rig.js';
import { KIT_PRESETS } from '../src/ai/kitPresets.js';
import { AGENT_PRESETS } from '../src/ai/agents.js';
import { SHIELD_KINDS } from '../src/ai/agentKit.js';
import { fullKit, PRIMARY } from '../src/ai/loadout.js';
import { HELD_CLEAR, bodyCapsules, shieldShape, shieldDepth } from '../src/operator/heldItems.js';

// FEAT-271 (WP-ARMS; the user, the armoury: "weapons that are drawn through the shields"): what an armed figure holds
// never goes through his shield or his own body (the trunk, the head, the legs: the ragdoll's capsules of his rig
// file), in rest, on the march, on guard, in every cut and thrust, aiming, shooting, reloading. Every kit preset that
// holds something (the armoury's), the agents' kitted examples and every shield kind with a sword and a spear; each
// clip its weapon plays sampled through: no point of what he holds (any of its vertices) in the shield's board or
// past it where its line goes through it, nor inside his body, beyond 2 cm. The worst, before (the clips and the kit's
// pose alone, HELD_CLEAR off) and after, are printed.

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
/** The operator's boxes for meshes (test/agentKit.test.js's): the bones are what is measured. */
export function assets() {
  const geo = () => new THREE.BoxGeometry(0.05, 0.05, 0.05);
  const mat = new THREE.MeshStandardMaterial();
  const sl = solve(Object.assign(pose0(), { sling: 1 })), sl2 = solve(Object.assign(pose0(), { sling2: 1 }));
  const body = mergeGeometries([skinnedBox(P.ER, BI.foreArmR, 0, 0.08), skinnedBox(P.EL, BI.foreArmL, 0, 0.08), skinnedBox([0, 1.3, 0], BI.chest, 17, 0.3)]);
  const hands = mergeGeometries([skinnedBox(P.WR, BI.handR), skinnedBox(P.WL, BI.handL)]);
  const rifle = new THREE.BoxGeometry(1, 0.06, 0.04).translate(0.49, 0.045, 0);
  rifle.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(...P.R.x), new THREE.Vector3(...P.R.y), new THREE.Vector3(...P.R.z)));
  return Object.assign({
    person: [body, geo(), geo(), hands], carrier: geo(), sling: geo(), rifle, mag: geo(), helmet: geo(), pack: geo(), secondary: geo(), antenna: geo(), mic: geo(), foam: geo(),
    cords: [], black: mat, grenade: geo(), grenadeFuse: geo(), grenadeMat: mat, flashTex: null, drone: new THREE.Group(), goggles: new THREE.Group(), ctrl: new THREE.Group(),
    slungPos: sl.weaponPos, slungQ: sl.weapon, slung2Pos: sl2.weaponPos, slung2Q: sl2.weapon, clips: operatorClips(),
  }, weaponKit());
}
const V = () => new THREE.Vector3();
const visibleUp = (o, top) => {
  for (let p = o; p && p !== top; p = p.parent) if (!p.visible) return false;
  return true;
};
/** Up to n of an object's visible vertices, in its own frame. */
function vertices(obj, n = 600) {
  obj.updateMatrixWorld(true);
  const inv = obj.matrixWorld.clone().invert(), out = [];
  obj.traverse((m) => {
    if (!m.isMesh || !m.geometry?.attributes?.position || !visibleUp(m, obj.parent)) return;
    const p = m.geometry.attributes.position, M = inv.clone().multiply(m.matrixWorld);
    for (let i = 0; i < p.count; i++) out.push(V().fromBufferAttribute(p, i).applyMatrix4(M));
  });
  const step = Math.max(1, Math.floor(out.length / n));
  return out.filter((_, i) => i % step === 0);
}
const segDepth = (p, C) => {
  const ab = C.b.clone().sub(C.a), t = Math.max(0, Math.min(1, p.clone().sub(C.a).dot(ab) / ab.lengthSq()));
  return C.r - p.distanceTo(C.a.clone().addScaledVector(ab, t));
};
const GUN_CLIPS = ['idle', 'walk', 'run', 'crouch', 'aim', 'shoot', 'reload'];
const BLADE_CLIPS = ['idle', 'walk', 'run', 'crouch', 'swordGuard', 'swordCut', 'swordThrust'];

/** The worst point of what he holds in his shield or his body over the clips his weapon plays: { d, at }. */
export function worstThrough(kit) {
  const loadout = PRIMARY[kit.primary]?.loadout ?? 'unarmed';
  const fig = new OperatorFigure(assets(), { zones: false, loadout });
  fig.setLoadout(fullKit(undefined, JSON.parse(JSON.stringify(kit))));
  const K = fig.kitGear;
  const B = fig.bones;
  // (what is in his hands: the kit's, the figure's own sword, the firearm on the weapon bone; not the crutch, set on
  // the ground beside him by design)
  const held = [...B.handL.children, ...B.handR.children].filter((w) => w !== K?.crutch?.obj && vertices(w, 10).length);
  const gun = fig.parts.rifle;
  const items = held.map((w) => ({ w, pts: vertices(w) }));
  if (gun && loadout !== 'unarmed') items.push({ w: gun, pts: vertices(gun), gun: true });
  const S = K?.shield ? shieldShape(K.shield) : null;
  let worst = { d: 0, at: '' };
  for (const c of loadout === 'unarmed' ? BLADE_CLIPS : GUN_CLIPS) {
    fig.play(c, { fade: 0, restart: true });
    for (let k = 0; k < 12; k++) {
      fig.setPhase(k / 12);
      fig.update(0);
      fig.group.updateMatrixWorld(true);
      const caps = bodyCapsules(fig);
      const Si = S ? K.shield.matrixWorld.clone().invert() : null;
      for (const { w, pts, gun: isGun } of items) {
        if (!visibleUp(w, null) || w.parent === B.hips || w.parent === B.chest) continue;
        const s = w.parent === B.handL ? 'L' : 'R';
        const g = S ? B['hand' + s].getWorldPosition(V()).applyMatrix4(Si) : null;
        for (const l of pts) {
          const p = l.clone().applyMatrix4(w.matrixWorld);
          if (S && s === 'R') {
            const d = shieldDepth(S, p.clone().applyMatrix4(Si), g);
            if (d > worst.d) worst = { d, at: `${c} @${k}/12: ${w.userData.kind ?? w.name} in the shield` };
          }
          if (isGun) continue;
          for (const C of caps) {
            const d = segDepth(p, C);
            if (d > worst.d) worst = { d, at: `${c} @${k}/12: ${w.userData.kind ?? w.name} in his ${C.name}` };
          }
        }
      }
    }
  }
  return worst;
}

const KITS = [
  ...Object.entries(KIT_PRESETS).map(([id, X]) => [id, X.kit]),
  ...AGENT_PRESETS.filter((a) => a.kit?.gear?.shield).map((a) => ['agent ' + a.name, a.kit]),
  ...Object.keys(SHIELD_KINDS).filter((k) => k !== 'none').flatMap((k) => [[`sabre and ${k}`, { primary: 'sabre', gear: { shield: k } }], [`spear and ${k}`, { primary: 'spear', gear: { shield: k } }]]),
];

test('held weapons: never through his shield or his body, in every clip they play (before and after)', () => {
  const rows = [];
  let before = 0, after = 0;
  const bad = [];
  for (const [id, kit] of KITS) {
    HELD_CLEAR.on = false;
    const b = worstThrough(kit);
    HELD_CLEAR.on = true;
    const a = worstThrough(kit);
    before = Math.max(before, b.d);
    after = Math.max(after, a.d);
    rows.push(`${id}: ${(b.d * 100).toFixed(1)} cm → ${(a.d * 100).toFixed(1)} cm${a.d > 0.005 ? ` (${a.at})` : ''}`);
    if (a.d > 0.02) bad.push(`${id}: ${(a.d * 100).toFixed(1)} cm through (${a.at})`);
  }
  console.log(`the worst point through a shield or his body: ${(before * 100).toFixed(1)} cm before, ${(after * 100).toFixed(1)} cm after\n  ` + rows.join('\n  '));
  assert.deepEqual(bad, []);
  assert.ok(before > 0.15, 'the check sees what it fixes (the clips alone drove weapons through shields)');
});

test('a second weapon with a shield: on his belt, not in the shield\'s fist', () => {
  const fig = new OperatorFigure(assets(), { zones: false, loadout: 'unarmed' });
  fig.setLoadout(fullKit(undefined, { primary: 'crossbow', gear: { shield: 'tower', offhand: 'dagger' } }));
  const K = fig.kitGear;
  assert.ok(K.offBelt, 'the dagger on the belt');
  assert.equal(K.offBelt.parent, fig.bones.hips);
  assert.ok(!fig.bones.handL.children.some((c) => c.userData.kind === 'dagger'), 'not in the left hand');
  // (no shield: in the left hand, as the raider's second axe)
  const f2 = new OperatorFigure(assets(), { zones: false, loadout: 'unarmed' });
  f2.setLoadout(fullKit(undefined, { primary: 'handAxe', gear: { offhand: 'handAxe' } }));
  assert.equal(f2.kitGear.held.offhand.parent, f2.bones.handL);
});
