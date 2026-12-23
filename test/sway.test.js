import { test } from 'node:test';
import assert from 'node:assert/strict';
import { swayState, stepSway, swayAmp, stanceOf, sniperReady, holdMaxOf, BREATH, STANCE_SWAY } from '../src/ai/sway.js';
import { sniperTrigger, kit, aimPoint } from '../src/ai/soldier.js';
import { AGENT_PRESETS, normalizeAgent, agentToMan } from '../src/ai/agents.js';
import { knows } from '../src/ai/skills.js';
import { PlayerArms } from '../src/player/arms.js';

/** The largest reticle offset (mrad) over a window of steps. */
function peak(s, secs, ctx, hold, dt = 1 / 60) {
  let m = 0;
  for (let t = 0; t < secs; t += dt) {
    stepSway(s, dt, ctx, hold);
    m = Math.max(m, Math.hypot(s.x, s.y));
  }
  return m;
}

test('the sway drops while holding the breath, then the shake comes back stronger; a recovery follows', () => {
  const ctx = { hr: 80, stance: 'standing' };
  const s = swayState({ holdMax: 4 });
  const free = peak(s, 6, ctx, false);
  const held = peak(s, 3, ctx, true);
  assert.equal(s.breath, 'hold');
  assert.ok(held < free * 0.5, `held ${held.toFixed(2)} vs free ${free.toFixed(2)} mrad`);
  peak(s, 1.5, ctx, true); // past the hold's end
  assert.equal(s.breath, 'strain');
  const strain = peak(s, 1.5, ctx, true);
  assert.ok(strain > free, `straining ${strain.toFixed(2)} > free ${free.toFixed(2)} mrad`);
  assert.ok(s.hr > 80, 'the heart climbs');
  stepSway(s, 1 / 60, ctx, false);
  assert.equal(s.breath, 'recover');
  assert.ok(s.k > 1, 'breathing hard after it');
  // it cannot be held again during the recovery
  stepSway(s, 1 / 60, ctx, true);
  assert.equal(s.breath, 'recover');
  peak(s, BREATH.recover * 1.5, ctx, false);
  assert.equal(s.breath, 'free');
});

test('heart, stance and fatigue shape the sway; experience and fitness lengthen the hold', () => {
  assert.ok(swayAmp({ hr: 140 }) > swayAmp({ hr: 70 }) * 2);
  assert.ok(swayAmp({ stance: 'prone' }) < swayAmp({ stance: 'kneeling' }) && swayAmp({ stance: 'kneeling' }) < swayAmp({ stance: 'standing' }));
  assert.ok(swayAmp({ stance: 'bipod' }) < swayAmp({ stance: 'rested' }));
  assert.ok(swayAmp({ fatigue: 1 }) > swayAmp({ fatigue: 0 }) * 2);
  assert.equal(stanceOf({ prone: true, bipod: true }), 'bipod');
  assert.equal(stanceOf({ crouch: true, bipod: true }), 'kneeling', 'the bipod needs something under it');
  assert.ok(holdMaxOf('elite', 0.8) > holdMaxOf('recruit', 0.3));
  assert.equal(STANCE_SWAY.standing, 1);
  // the player: running sends the heart up, and the sway with it
  const a = new PlayerArms({ primary: 'marksman' });
  for (let t = 0; t < 20; t += 0.05) a.step(0.05, t, { stance: { running: true, moving: true } });
  const hr = a.heartRate();
  assert.ok(hr > 120, `heart ${hr.toFixed(0)}`);
  for (let t = 20; t < 60; t += 0.05) a.step(0.05, t, { stance: {} });
  assert.ok(a.heartRate() < hr - 30, 'eases standing still');
});

test('the AI sniper waits for a steady moment, his breath held, before he fires', () => {
  const ctx = { hr: 75, stance: 'prone' };
  const s = swayState({ holdMax: 5 });
  let fired = -1;
  for (let i = 0; i < 600 && fired < 0; i++) if (sniperReady(s, 1 / 60, ctx)) fired = i / 60;
  assert.ok(fired >= 0.45, `not at once (${fired.toFixed(2)} s)`);
  assert.ok(fired < 5, 'nor never');
  assert.equal(s.breath, 'hold', 'on a held breath');
  assert.ok(s.amp < 0.9, `steady (${s.amp.toFixed(2)} mrad)`);
  // winded (a high heart) he waits longer, to the end of his hold
  const s2 = swayState({ holdMax: 5 });
  let f2 = -1;
  for (let i = 0; i < 900 && f2 < 0; i++) if (sniperReady(s2, 1 / 60, { hr: 170, stance: 'standing' })) f2 = i / 60;
  assert.ok(f2 > fired, `winded: ${f2.toFixed(2)} s vs ${fired.toFixed(2)} s`);
  // the Sniper agent: his tree has the marksman's branch, his kit the scope, bipod and ghillie
  const sn = normalizeAgent(AGENT_PRESETS.find((a) => a.name === 'Sniper'));
  const m = { ...agentToMan(sn), p: [0, 0, 0], yaw: 0 };
  kit(m);
  assert.ok(knows(m, 'sniperScope') && knows(m, 'holdBreath') && knows(m, 'bipod') && knows(m, 'ghillie'));
  assert.equal(m.kit.attach.optic, 'scope');
  assert.ok(m.kit.ghillie);
  m.crawling = true;
  let first = -1;
  for (let i = 0; i < 600 && first < 0; i++) if (sniperTrigger(m, 1 / 60, { now: i / 60 })) first = i / 60;
  assert.ok(first > 0.4 && first < 9, `he waited ${first.toFixed(2)} s`);
  // where his round goes follows his reticle
  const hit = aimPoint(m, [0, 0, 300], () => 0.5);
  assert.ok(Math.abs(hit[0] - (-m.sway.x * 0.3)) < 0.2, 'the sway across, in the shot');
  // a rifleman without the branch fires as always
  const r = { p: [0, 0, 0], skills: ['firearms'], skill: 'regular', kit: { primary: 'marksman' } };
  kit(r);
  assert.equal(sniperTrigger(r, 1 / 60), true);
});
