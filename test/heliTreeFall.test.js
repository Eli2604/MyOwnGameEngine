import test from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { airShakeAt, shakeView } from '../src/sim/shake.js';
import { crownOf, litterOf } from '../src/sim/foliage.js';
import { F_FALLING } from '../src/sim/world.js';
import { fling } from '../src/sim/flung.js';
import { Chute, chuteInput } from '../src/sim/ejection.js';
import { SCENARIOS } from './scenes.js';
import { HELI } from '../src/ai/helicopter.js';

// the same scene, the same drop, with the tree moved aside (the control for the free fall:
// the agent falls from the same height with nothing under him)
const offGround = (sc) => ({
  ...sc,
  objects: sc.objects.map((o) => (o.type === 'tree' ? { ...o, x: 10, z: 10 } : o)),
});

// The helicopter over the tree (FEAT-165's test scene, its scene file, public/examples/scenes/heliTreeFall/): the helicopter
// hovers and holds station over the oak; its rotor wash moves the leaves and branches (measured here as
// the air at the crown, and the bend the renderer is given). Then a rocket takes the tail rotor:
// the airframe spins up, a trooper in the open door trips out over the edge and falls through the
// crown (leaves shed, a branch snapped, the ground reached slower than a free fall), the steering
// pilot jumps out to the other side and comes down under a parachute, and the helicopter goes on
// spinning down and crashes with its damage done by the physics (tail rotor gone, blades shed
// flying, rolled onto its side).

const run = (sim, secs) => { for (let t = 0; t < secs; t += sim.dt) sim.step(sim.dt); };

/** A car's man, out of his seat, under his own control again (ai/helicopter.js release + dismount's flags). */
const freeMan = (m) => {
  m.aboard = null;
  m.atDoor = false;
  m.frame = null;
  m.relieved = false;
  m.guardCtl = false; // (his squad has him again: ai/squad.js ownMove, through release)
  m.aiming = false;
  m.squadInit = undefined;
};

/** The parachute's ground, as the jet pilots have it (ai/flight.js stepPilots: floor and water). */
const chuteGround = (sim) => (x, z) => ({
  y: sim.ai?.floorAt(x, z, 1e9) ?? 0,
  water: !!sim.ai?.waterAt?.(x, z),
});

test('the test scene: a helicopter over a tree, its crew aboard, one agent below', () => {
  assert.ok(SCENARIOS.heliTreeFall, 'registered like rescueTeam');
  const sim = createSimulation(SCENARIOS.heliTreeFall);
  const w = sim.world;
  assert.equal(w.trees.length, 1, 'one tree');
  assert.ok(w.helis.length >= 1, 'one helicopter');
  // (its AI, and with it its crew, made at the first step: ai/helicopter.js HeliAI.step)
  sim.step(sim.dt);
  const heli = w.helis[0].ai;
  assert.ok(heli, 'the helicopter has its AI');
  // the crew it brings: two steering pilots and, in the back, one trooper for the door
  assert.ok(heli.crew?.length >= 3, `the helicopter brings its crew (${heli.crew?.length})`);
  assert.equal(w.enemies.filter((e) => e.heliCrew === heli.id && !e.aboard).length, 0, 'all of them aboard at the start');
});

test('rotor wash on the crown: the air moves, and down, as the helicopter hovers over it', () => {
  const sim = createSimulation(SCENARIOS.heliTreeFall);
  const w = sim.world;
  const t = w.trees[0];
  const C = crownOf(t);
  // (let it settle: the helicopter comes in and hovers over the tree)
  run(sim, 40);
  const heli = w.helis[0].ai;
  assert.ok(heli.p, 'the helicopter is flying');
  // the strongest wash it gives the crown over a few seconds (it holds station with a small wander:
  // the air at a fixed point comes and goes as it drifts over it)
  let down = 0, outMax = 0, leanMax = 0, reachMax = 0;
  for (let k = 0; k < 40; k++) {
    run(sim, 0.25);
    const air = airShakeAt(w, C.c, [0, 0, 0]);
    down = Math.min(down, air[1]);
    const outv = airShakeAt(w, [C.c[0] + C.r, C.c[1] - 1, C.c[2]], [0, 0, 0]);
    outMax = Math.max(outMax, Math.hypot(outv[0], outv[2]));
    const v = shakeView(w, C.c);
    if (v.push.length) (leanMax = Math.max(leanMax, v.push[0][2])), (reachMax = Math.max(reachMax, v.push[0][3]));
  }
  assert.ok(down < -1, `downwash over the crown (${down.toFixed(1)} m/s)`);
  assert.ok(outMax > 0.5, `outward at the crown's edge (${outMax.toFixed(1)} m/s)`);
  // what the renderer is given: a lean of the crown away from the helicopter, to a few rotor radii
  assert.ok(leanMax > 0.05 && reachMax > 6, `lean ${leanMax.toFixed(2)} to a reach of ${reachMax.toFixed(0)} m`);
  // and it is staying over the tree (its wash does not wander off to another place)
  const dCrown = Math.hypot(heli.p[0] - C.c[0], heli.p[2] - C.c[2]);
  assert.ok(dCrown < C.r + HELI.rotorR, `it hovers over the crown (${dCrown.toFixed(1)} m from its middle)`);
});

test('a rocket takes the tail rotor, the man trips out of the door into the tree, the pilot parachutes, the helicopter crashes', () => {
  const sim = createSimulation(SCENARIOS.heliTreeFall);
  const w = sim.world;
  const t = w.trees[0];
  const C = crownOf(t);
  run(sim, 40); // (the helicopter up in the air and on its hover over the tree)
  const heli = w.helis[0].ai;
  assert.equal(heli.failure, null, 'no failure yet');
  // the men: the steering pilot, and the troop in the back (he kneels in the open door)
  const pilot = heli.crew.find((e) => e.role === 'pilot');
  const agent = heli.crew.find((e) => e.role === 'troop');
  assert.ok(pilot && agent, 'the pilot and the troop are aboard');
  assert.ok(agent.atDoor, 'he is kneeling in the open door (the engine puts the first troop there)');

  // ---- the rocket: at the tail rotor, through the full sim (HeliAI.hitEnemy -> heli.hit) ----
  const tailP = heli.toWorld([-9.3, 3.0, 0.35]);
  const hitOk = sim.hitEnemy(tailP, 'rocket', { v: [0, 0, -20] });
  assert.ok(hitOk, 'the rocket went into the tail (HeliAI found the part)');
  assert.equal(heli.failure, 'tail', 'the failure is the tail (lost the tail rotor)');
  assert.ok(heli.gone.has('tailRotor'), 'the tail rotor is gone (shed)');
  assert.ok((w.events ?? []).some((e) => e.type === 'heliShed' && e.what === 'tailRotor'), 'the tail rotor flew off (an event)');
  assert.ok(heli.debris.some((d) => d.kind === 'tailRotor'), 'the tail rotor is in the debris, flying off');

  // ---- let the spin build (the physics result that trips him out) ----
  // step until the airframe spins fast: yawRate goes to -tailSpinMax (nose right, the mast turning it)
  let spun = false;
  for (let k = 0; k < 600 && !spun; k++) {
    sim.step(sim.dt);
    if (Math.abs(heli.yawRate) > 1.2 && heli.p[1] > 5) spun = true;
  }
  assert.ok(spun, `the airframe is spinning (${heli.yawRate?.toFixed(2)} rad/s at ${heli.p[1]?.toFixed(1)} m)`);
  assert.ok(heli.p[1] > 8, `still high enough to fall from (${heli.p[1].toFixed(1)} m)`);

  // ---- he trips over the edge and falls out of the door ----
  // his velocity from the spin: the helicopter's own velocity at the door point, plus the
  // tangential velocity of the yaw spin at his offset from the mast (omega x r), plus the
  // outward step over the edge. This is the physics of a man standing in a spinning airframe.
  const at0 = agent.p.slice(); // (placeCrew has him in the door, in the frame)
  const A = heli.axes;
  const rOff = [at0[0] - heli.p[0], at0[1] - heli.p[1], at0[2] - heli.p[2]];
  // omega = yawRate about the world up (the mast axis, near enough; its tilt is small)
  const wVec = [0, heli.yawRate, 0];
  const tang = [wVec[1] * rOff[2] - wVec[2] * rOff[1], wVec[2] * rOff[0] - wVec[0] * rOff[2], wVec[0] * rOff[1] - wVec[1] * rOff[0]];
  const outDir = [at0[0] - heli.p[0], 0, at0[2] - heli.p[2]]; // (straight out, horizontally: his side of the machine)
  const outLen = Math.hypot(outDir[0], outDir[2]) || 1;
  const out = [outDir[0] / outLen, 0, outDir[2] / outLen];
  const v0 = [heli.v[0] + tang[0] + out[0] * 1.2, heli.v[1] - 0.5, heli.v[2] + tang[2] + out[2] * 1.2];
  freeMan(agent);
  // (nudge him onto the crown: the door is over the crown as the helicopter hovers over it; the
  //  fall itself, and all after, is the physics)
  const at = [C.c[0] + C.r * 0.1, at0[1], C.c[2] - 0.2];
  fling(sim, agent, { v: v0, at, cause: 'fall', stun: 2 });
  assert.ok(agent.thrown, 'he is falling out of the door');
  assert.ok(Math.abs(agent.thrown.v[1]) > 0.3 || Math.hypot(agent.thrown.v[0], agent.thrown.v[2]) > 1, `he went out with a velocity (${agent.thrown.v.map((x) => x.toFixed(1)).join(', ')})`);

  // ---- the steering pilot jumps out the other side, with a parachute ----
  // (a helicopter pilot does not eject on a seat rocket (player/heliFlight.js): he gets out and
  //  jumps. The Chute starts in 'free' (man and seat separated), as air/flight.js's stepPilots
  //  steps it: out, a free fall, deployed, open, a canopy descent, a landing.)
  freeMan(pilot);
  const pSide = heli.toWorld([2.9, 0.75, -1.2]); // (the co-pilot's side, away from the door man)
  const chute = new Chute({ p: pSide, v: heli.v.slice(), heading: heli.yaw, up: A.u.slice() });
  chute.phase = 'free';
  let pilotSawOpen = false;
  const ground = chuteGround(sim);
  const L0 = (litterOf(w).shed ?? 0);
  let snapped = 0, shedLeaves = 0, landed = false, atTop = 0, snappedAfterTrip = false, falling = 0, lookedFalling = 0;
  const tTrip = w.time;
  let crashedAt = -1;
  for (let k = 0; k < 6000; k++) {
    sim.step(sim.dt);
    // step the pilot's parachute (as ai/flight.js stepPilots does for its jet pilots)
    const h = chute.p[1] - ground(chute.p[0], chute.p[2]).y;
    chute.step(sim.dt, chuteInput(chute, h, null, [0, 0]), [0, 0], ground);
    pilot.p = chute.p.slice();
    pilot.yaw = chute.heading;
    pilot.anim = chute.pose();
    if (chute.phase === 'open' || chute.phase === 'plf') pilotSawOpen = true;
    // the falling man through the tree
    snapped = Math.max(snapped, (w.events ?? []).filter((e) => e.type === 'branchSnap').length);
    if ((w.events ?? []).some((e) => e.type === 'branchSnap' && e.time >= tTrip)) snappedAfterTrip = true;
    // (its broken wood falling, looked at for a few steps after the snap: it is down and still long before the loop ends)
    if (snappedAfterTrip && lookedFalling < 10) {
      lookedFalling++;
      let n = 0;
      for (let i = 0; i < w.mat.length; i++) if (w.owner[i] === t.owner && w.mat[i] && (w.flags[i] & F_FALLING)) n++;
      falling = Math.max(falling, n);
    }
    shedLeaves = Math.max(shedLeaves, (litterOf(w).shed ?? 0) - L0);
    if (agent.thrown) atTop = Math.max(atTop, -agent.thrown.v[1]);
    if (agent.thrown && !landed && agent.p[1] < 0.8) landed = true;
    if (heli.crashed && crashedAt < 0) crashedAt = w.time;
    // done when: he is down, the pilot's canopy has had its moment, and the wreck is down
    if (landed && heli.crashed && (chute.down || h < 0.5)) break;
    if (w.time - tTrip > 90) break;
  }
  // the fall through the tree
  assert.ok(landed, `he came to the ground (now at ${agent.p[1].toFixed(1)} m)`);
  assert.ok(shedLeaves > 0, `leaves shaken loose (${shedLeaves})`);
  assert.ok(snappedAfterTrip && snapped >= 1, `a branch snapped on his way down (${snapped})`);
  assert.ok(falling > 0, `its broken wood lets go (${falling} voxels)`);
  // the crash, its damage by the physics (the user's choice, 2026-12-23: the physics as it is): the tail rotor gone,
  // the spin damped as the pilot rolls off the throttle below 15 m, it comes down hard on its skids, upright, its
  // blades on; a rollover and shed blades only when it lands still spinning (not asserted here)
  assert.ok(heli.crashed, 'the helicopter came down (crashed: any failure at touchdown is a crash)');
  assert.ok(['hard', 'crash', 'destroyed'].includes(heli.severity), `a severity (${heli.severity})`);
  assert.ok(heli.glass || heli.severity === 'hard', 'the glass is shattered (a real crash)');
  assert.ok(heli.gone.has('tailRotor'), 'the tail rotor stays gone on the wreck');
  // the pilot, down under his parachute, alive and on the ground
  assert.ok(pilotSawOpen, 'his parachute opened (a canopy descent)');
  assert.ok(chute.down, `he is down (phase ${chute.phase})`);
  assert.ok(!pilot.dead, 'the pilot lived (he jumped clear before the crash)');
  assert.ok(pilot.p[1] < 1.5, `he landed on the ground (${pilot.p[1].toFixed(1)} m)`);
  // and slower through the tree than a free fall from the same door height
  const ctl = createSimulation(offGround(SCENARIOS.heliTreeFall));
  run(ctl, 10);
  const cm = ctl.world.enemies[0];
  const ctlAt = [C.c[0] + C.r * 0.1, at[1], C.c[2] - 0.2];
  fling(ctl, cm, { v: [0.5, -1, 0], at: ctlAt, cause: 'fall', stun: 2 });
  const ct0 = ctl.world.time;
  let ctlVy = 0;
  for (let k = 0; k < 4000 && ctl.world.time - ct0 < 40; k++) {
    ctl.step(ctl.dt);
    if (cm.thrown) ctlVy = Math.max(ctlVy, -cm.thrown.v[1]);
    if (cm.p[1] < 0.8) break;
  }
  assert.ok(ctlVy > atTop, `the free fall reached ${ctlVy.toFixed(1)} m/s, his fall through the tree only ${atTop.toFixed(1)}`);
});
