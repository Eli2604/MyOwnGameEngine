import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { OperatorFigure } from '../src/operator/rig.js';
import { assets } from './opAssets.js';
import { KIT_AGENTS, exampleAgent } from '../src/ai/kitAgents.js';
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
  // (the kits that were, agents now: WP-KITS)
  ...Object.keys(KIT_AGENTS).map((id) => [id, exampleAgent(id).kit]),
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
