import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { OperatorFigure, PALM, P, REST, gunPoints } from '../src/operator/rig.js';
import { fullKit, PRIMARY } from '../src/ai/loadout.js';
import { gripSpec, gripMode, shaftGrip, wristSwing, WRISTS } from '../src/operator/heldItems.js';
import { assets } from './opAssets.js';

// FEAT-271 (WP-ARMS; the user, the armoury: "the agents with staff or fire weapons hold them weird"): each weapon held
// by its grip points. A long shaft (the staff, the spear, the banner spear, the pike, the halberd, the goedendag) by its
// rig file's grips (polearms.rig.json, tuning group grip): standing, upright beside him; on the march, pitched forward
// under his forearm; fighting, the hands spread along it; the other hand on it where it is free. The firearms by their
// grips (operator/rig.js gunPoints): the right hand on the grip, the left under the fore-end (the pistol cupped in
// both when aimed, one hand on the move), the stock in the shoulder when aiming. Through each weapon's clips: the hands
// within 2 cm of their grip points, the wrists within the human rig file's limits (human.rig.json ragdoll.wrists).

const V = () => new THREE.Vector3();
const fig = (kit) => {
  const f = new OperatorFigure(assets(), { zones: false, loadout: kit.primary in PRIMARY ? PRIMARY[kit.primary].loadout : 'unarmed' });
  f.setLoadout(fullKit(undefined, kit));
  return f;
};
const sample = (f, clips, fn) => {
  for (const c of clips) {
    f.play(c, { fade: 0, restart: true });
    for (let k = 0; k < 12; k++) {
      f.setPhase(k / 12);
      f.update(0);
      f.group.updateMatrixWorld(true);
      fn(c, k);
    }
  }
};
const worst = () => ({ d: 0, at: '' });
const note = (w, d, at) => d > w.d && ((w.d = d), (w.at = at));

test('a long shaft held by its grips: upright standing, under the forearm on the march, hands spread fighting; wrists within their limits', () => {
  const KITS = {
    staff: { primary: 'none', gear: { wand: 'staff' } },
    spear: { primary: 'spear' },
    pike: { primary: 'pike' },
    halberd: { primary: 'halberd' },
    goedendag: { primary: 'goedendag' },
    'banner spear and a kite shield': { primary: 'bannerSpear', gear: { shield: 'kite' } },
  };
  const rows = [];
  for (const [id, kit] of Object.entries(KITS)) {
    const f = fig(kit);
    const it = () => (f.sword?.parent ? f.sword : f.kitGear?.held?.wand);
    const kind = it().userData.kind ?? it().userData.wand;
    const G = gripSpec(kind);
    assert.ok(G && Number.isFinite(G.main) && Number.isFinite(G.off), `${id}: its grips in its rig file`);
    const free = !f.kitGear?.shield;
    const gap = worst(), wrist = worst(), lean = worst();
    let twoHanded = 0;
    const clips = kind === 'staff' ? ['idle', 'walk', 'run', 'crouch'] : ['idle', 'walk', 'run', 'crouch', 'swordGuard', 'swordCut', 'swordThrust'];
    sample(f, clips, (c, k) => {
      const o = it();
      const mode = gripMode(f);
      // the main hand closed on its grip
      const main = shaftGrip(f, 'R', G.across).p.applyMatrix4(f.bones.handR.matrixWorld);
      note(gap, main.distanceTo(V().set(0, G.main, 0).applyMatrix4(o.matrixWorld)), `${c}@${k} main`);
      // the other hand on it at its grip, where it is free
      const offAt = mode === 'fight' ? G.off : mode === 'stand' ? G.standOff : 0;
      if (free && offAt) {
        twoHanded++;
        const off = shaftGrip(f, 'L', G.across).p.applyMatrix4(f.bones.handL.matrixWorld);
        note(gap, off.distanceTo(V().set(0, G.main + offAt, 0).applyMatrix4(o.matrixWorld)), `${c}@${k} off`);
        note(wrist, wristSwing(f, 'L').swing - WRISTS.swing, `${c}@${k} L`);
      }
      note(wrist, wristSwing(f, 'R').swing - WRISTS.swing, `${c}@${k} R`);
      note(wrist, wristSwing(f, 'R').twist - WRISTS.twist, `${c}@${k} R twist`);
      // standing: upright, leant as its file says
      if (mode === 'stand' && c === 'idle') {
        const up = V().set(0, 1, 0).applyQuaternion(o.getWorldQuaternion(new THREE.Quaternion()));
        note(lean, Math.abs(Math.acos(Math.min(1, up.y)) - G.standLean), `${c}@${k}`);
      }
    });
    rows.push(`${id}: hands ${(gap.d * 100).toFixed(1)} cm from their grips (${gap.at}), the wrists ${wrist.d > 0 ? (wrist.d.toFixed(2) + ' rad past') : 'within'} their limits, upright to ${lean.d.toFixed(2)} rad`);
    assert.ok(gap.d <= 0.02, `${id}: a hand ${(gap.d * 100).toFixed(1)} cm off its grip (${gap.at})`);
    assert.ok(wrist.d <= 0.01, `${id}: a wrist ${wrist.d.toFixed(2)} rad past its limit (${wrist.at})`);
    assert.ok(lean.d <= 0.1, `${id}: standing ${lean.d.toFixed(2)} rad off upright (${lean.at})`);
    if (free) assert.ok(twoHanded > 12, `${id}: in both hands standing or fighting`);
  }
  console.log('  ' + rows.join('\n  '));
});

test('firearms by their grips: the right hand on the grip, the left under the fore-end, the stock in the shoulder aiming; the pistol in one or two hands', () => {
  const rows = [];
  for (const kind of ['rifle', 'carbine', 'shotgun', 'marksman', 'mg', 'pistol']) {
    const f = fig({ primary: kind === 'carbine' ? 'rifle' : kind });
    if (kind === 'carbine') f.setPrimary('carbine');
    const G = gunPoints(kind);
    const at = (x) => V().fromArray(P.rw(x)).sub(REST.weapon).applyMatrix4(f.bones.weapon.matrixWorld);
    const gap = worst(), butt = worst(), wrist = worst();
    const pistol = kind === 'pistol';
    sample(f, ['aim', 'shoot', 'idle', 'walk'], (c, k) => {
      // (the shotgun's left hand shooting runs the pump back and forward along the barrel: off the fore-end by design)
      const two = (!pistol || c === 'aim' || c === 'shoot') && !(kind === 'shotgun' && c === 'shoot');
      note(gap, PALM.R.clone().applyMatrix4(f.bones.handR.matrixWorld).distanceTo(at(G.grip)), `${c}@${k} R`);
      if (two) note(gap, PALM.L.clone().applyMatrix4(f.bones.handL.matrixWorld).distanceTo(at(G.fore)), `${c}@${k} L`);
      for (const s of two ? ['R', 'L'] : ['R']) {
        const w = wristSwing(f, s);
        note(wrist, Math.max(w.swing - WRISTS.swing, w.twist - WRISTS.twist), `${c}@${k} ${s}`);
      }
      // the stock in the shoulder's pocket, aimed (a long gun)
      if (!pistol && (c === 'aim' || c === 'shoot')) note(butt, f.bones.weapon.getWorldPosition(V()).distanceTo(f.bones.upperArmR.getWorldPosition(V())), `${c}@${k}`);
    });
    rows.push(`${kind}: hands ${(gap.d * 100).toFixed(1)} cm from their grips (${gap.at}), the wrists ${wrist.d > 0 ? `${wrist.d.toFixed(2)} rad past (${wrist.at})` : 'within'} their limits${pistol ? '' : `, the stock ${(butt.d * 100).toFixed(1)} cm from the shoulder's joint aiming`}`);
    assert.ok(gap.d <= 0.02, `${kind}: a hand ${(gap.d * 100).toFixed(1)} cm off its grip (${gap.at})`);
    if (!pistol) assert.ok(butt.d <= 0.14, `${kind}: the stock ${(butt.d * 100).toFixed(1)} cm from the shoulder (${butt.at})`);
  }
  console.log('  ' + rows.join('\n  '));
});
