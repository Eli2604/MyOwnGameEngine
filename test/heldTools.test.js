import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { OperatorFigure } from '../src/operator/rig.js';
import { fullKit } from '../src/ai/loadout.js';
import { gripSpec, gripMode, shaftGrip, wristSwing, WRISTS } from '../src/operator/heldItems.js';
import { exampleAgent } from '../src/ai/kitAgents.js';
import { assets } from './opAssets.js';

// FEAT-313 (the user, the armoury: "the fire arrow and pickaxe agent still are weird"): the tools held in the hand by
// their grips, their rig files' (tools.rig.json: pickaxe, torch; operator/heldItems.js gripShafts, as WP-ARMS did for
// the shafts): the miner's pickaxe by its haft near the end, the head up, in both hands standing; the shaman's torch
// under its head, the flame up (it was held as a knife is, straight out before him: a fire arrow). Through the clips:
// the hands within 2 cm of their grips, the wrists within their limits, the tool upright standing.

const V = () => new THREE.Vector3();
const fig = (kit) => {
  const f = new OperatorFigure(assets(), { zones: false, loadout: 'unarmed' });
  f.setLoadout(fullKit(undefined, kit));
  return f;
};

for (const [agent, tool] of [['miner', 'pickaxe'], ['shaman', 'torch']]) {
  test(`the ${agent}'s ${tool} held by its grips: the main hand on it, upright standing, the wrists within their limits`, () => {
    const X = exampleAgent(agent);
    assert.ok(X.kit.gear.tools.some((t) => t.id === tool && t.at === 'hand'), `${agent}: his ${tool} in his hand`);
    const f = fig(X.kit);
    const o = f.kitGear?.held?.tool;
    assert.ok(o, `${agent}: a tool in his hand`);
    assert.equal(o.userData.kind, tool);
    const G = gripSpec(tool);
    assert.ok(G && Number.isFinite(G.main), `${tool}: its grips in tools.rig.json`);
    let gap = 0, wrist = 0, lean = 0, two = 0, at = '';
    for (const c of ['idle', 'walk', 'run']) {
      f.play(c, { fade: 0, restart: true });
      for (let k = 0; k < 12; k++) {
        f.setPhase(k / 12);
        f.update(0);
        f.group.updateMatrixWorld(true);
        const s = o.parent === f.bones.handL ? 'L' : 'R';
        const main = shaftGrip(f, s, G.across).p.applyMatrix4(f.bones['hand' + s].matrixWorld);
        const d = main.distanceTo(V().set(0, G.main, 0).applyMatrix4(o.matrixWorld));
        if (d > gap) (gap = d), (at = `${c}@${k}`);
        const mode = gripMode(f);
        if (mode === 'stand' && G.standOff) {
          const os = s === 'L' ? 'R' : 'L';
          const off = shaftGrip(f, os, G.across).p.applyMatrix4(f.bones['hand' + os].matrixWorld);
          const d2 = off.distanceTo(V().set(0, G.main + G.standOff, 0).applyMatrix4(o.matrixWorld));
          if (d2 > gap) (gap = d2), (at = `${c}@${k} off`);
          two++;
        }
        wrist = Math.max(wrist, wristSwing(f, s).swing - WRISTS.swing);
        if (mode === 'stand') {
          const up = V().set(0, 1, 0).applyQuaternion(o.getWorldQuaternion(new THREE.Quaternion()));
          lean = Math.max(lean, Math.abs(Math.acos(Math.min(1, up.y)) - G.standLean));
        }
      }
    }
    console.log(`  ${agent}'s ${tool}: hands ${(gap * 100).toFixed(1)} cm from their grips (${at}), wrists ${wrist > 0 ? wrist.toFixed(2) + ' rad past' : 'within'}, upright to ${lean.toFixed(2)} rad`);
    assert.ok(gap <= 0.02, `${tool}: a hand ${(gap * 100).toFixed(1)} cm off its grip (${at})`);
    assert.ok(wrist <= 0.01, `${tool}: a wrist past its limit`);
    assert.ok(lean <= 0.1, `${tool}: standing ${lean.toFixed(2)} rad off upright`);
    if (G.standOff) assert.ok(two >= 12, `${tool}: in both hands standing`);
  });
}
