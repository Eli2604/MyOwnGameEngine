import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SCENARIOS, cloneScene } from './scenes.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { Frigate } from '../src/vehicles/water/frigateSim.js';
import { Crew, pirateLook } from '../src/ai/crews/crew.js';
import { CLIP, CREW_CLIPS, customClipDefs } from '../src/ai/crews/crewClips.js';
import { normalizeClip } from '../src/ai/customAnims.js';
import { SWORD } from '../src/ai/commanders/naval.js';
import { fallOnDeck, stepDeckBodies, deckBodiesOf } from '../src/vehicles/core/deckRagdoll.js';
import { DECK_Y, innerHalf } from '../src/vehicles/water/frigateLayout.js';
import { rot } from '../src/sim/buoyancy.js';
import { damageOf } from '../src/vehicles/core/shipDamage.js';

/** The seaBattle scene, the camera far off, the two ships placed. */
function battle(setup) {
  const sim = createSimulation(cloneScene(SCENARIOS.seaBattle));
  sim.world.eye = [-5000, 0, -5000];
  sim.step(sim.dt);
  const [A, B] = sim.world.frigates;
  for (let k = 0; k < 5; k++) sim.step(sim.dt);
  const place = (F, x, z, yaw, v) => Object.assign(F.ship.body, { X: x, Z: z, yaw, vx: Math.cos(yaw) * v, vz: -Math.sin(yaw) * v });
  setup({ A, B, place });
  return { sim, A, B, w: sim.world };
}

test('the boarding clips are the crew’s (the Rig’s editor lists them, group Ship): over the rail, along a line, the cutlass, the pistol, the prisoners', () => {
  const defs = customClipDefs();
  for (const id of [CLIP.boardVault, CLIP.boardRope, CLIP.cut, CLIP.thrust, CLIP.parry, CLIP.onGuard, CLIP.pistol, CLIP.kneel, CLIP.sitBound, CLIP.guard]) {
    const d = defs.find((q) => q.id === id);
    assert.ok(d, `${id} installed`);
    const c = normalizeClip(d);
    assert.equal(c.group, 'Ship');
    assert.ok(c.length > 0.3);
  }
  // (the cut and the thrust are timed as the logic times them)
  assert.ok(Math.abs(CREW_CLIPS[CLIP.cut].length - SWORD.cut.dur) < 1e-9 && Math.abs(CREW_CLIPS[CLIP.thrust].length - SWORD.thrust.dur) < 1e-9);
});

let RUN = null;
/** One boarding, watched from the first boarder over to the prize taken. */
function boarding() {
  if (RUN) return RUN;
  const R = battle(({ A, B, place }) => {
    place(A, 0, 0, 0, 1.5);
    place(B, 0, 30, 0, 1.5);
    damageOf(B).hull = 0.6;
    for (const m of B.crew.men.slice(0, 18)) m.hurt = { t: 0, lasting: true };
  });
  const { sim, w, A, B } = R;
  // (the eye near them: their falls in the physics; far off they are laid down at once)
  w.eye = [A.ship.body.X + 20, 25, A.ship.body.Z + 15];
  R.clips = new Set();
  R.crossing = { vault: 0, rope: 0, fightingWhileCrossing: 0, landed: 0 };
  R.bodies = 0;
  R.maxBodies = 0;
  for (let k = 0; k < 1200 && !B.prize; k++) {
    sim.step(sim.dt);
    const Bd = (w.boardings ?? [])[0];
    if (Bd) {
      R.bd ??= Bd;
      for (const f of Bd.fighters) {
        if (f.m.pose?.clip && f.alive && !f.m.dead && !f.pen) R.clips.add(f.m.pose.clip);
        if (f.cross) {
          if (f.cross.phase === 'vault') R.crossing.vault++;
          if (f.cross.phase === 'rope') R.crossing.rope++;
          if (f.m.meleeAt != null || /c_ship(Cut|Thrust)/.test(f.m.anim ?? '')) R.crossing.fightingWhileCrossing++;
        }
      }
    }
    R.maxBodies = Math.max(R.maxBodies, deckBodiesOf(A).length + deckBodiesOf(B).length);
  }
  for (let k = 0; k < 10; k++) sim.step(sim.dt);
  return (RUN = R);
}

test('boarders cross by a jump over the rails or along a grapnel’s line, not put there; only on his deck do they fight', () => {
  const R = boarding();
  assert.ok(R.bd, "boarders away");
  assert.ok(R.crossing.vault + R.crossing.rope > 20, `seen crossing (${R.crossing.vault} jumping, ${R.crossing.rope} on the line)`);
  assert.equal(R.crossing.fightingWhileCrossing, 0, 'not fighting on the way over');
  assert.ok(R.clips.has(CLIP.boardVault) || R.clips.has(CLIP.boardRope), 'their clips');
  // all of them that lived landed on his deck (his frame: inside his bulwarks, on a deck)
  const att = R.bd.fighters.filter((f) => f.side === 'att' && f.alive && !f.m.dead);
  assert.ok(att.length > 5);
  for (const f of att) {
    assert.ok(!f.cross, 'over');
    assert.ok(Math.abs(f.p[2]) < innerHalf(f.p[0], DECK_Y.upper) + 0.3, `inside his side (${f.p.map((v) => v.toFixed(1))})`);
  }
});

test('they fight with the cutlass (cut, thrust, parry) and a pistol shot, not boxing and judo', () => {
  const R = boarding();
  assert.ok(R.clips.has(CLIP.cut) && R.clips.has(CLIP.thrust), 'cuts and thrusts');
  assert.ok(R.clips.has(CLIP.onGuard), 'on guard between');
  assert.ok((R.bd.parries ?? 0) > 0 || R.clips.has(CLIP.parry), 'parries');
  assert.ok((R.bd.shots ?? 0) > 0 && R.clips.has(CLIP.pistol), `pistols (${R.bd.shots})`);
  for (const c of R.clips) assert.ok(!/^(jab|cross|hook|uppercut|frontKick|roundKick|lowKick|hipThrow|shoulderThrow|footSweep|clinch|block|slip|idle)$/.test(c), `no ${c}`);
});

test('the men who go down fall as ragdolls and lie on the deck they fell on; the prisoners kneel or sit under guard', () => {
  const R = boarding();
  const { A, B } = R;
  assert.ok(B.prize, 'the prize taken');
  const down = R.bd.fighters.filter((f) => !f.alive);
  assert.ok(down.length > 3);
  const bodies = down.filter((f) => f.m.body?.bones?.hips);
  assert.ok(bodies.length >= down.length - 1, `${bodies.length} of ${down.length} as bodies`);
  assert.ok(R.maxBodies > 0, 'falling in the physics');
  for (const f of bodies) {
    const b = f.m.body;
    // (a boarder's body lies on his deck: in his frame)
    if (f.side === 'att') assert.equal(b.on, B);
    const h = b.bones.hips.p;
    assert.ok(h.every(Number.isFinite));
    assert.ok(h[1] > DECK_Y.gun - 0.2 && h[1] < DECK_Y.quarterdeck + 1.2, `on a deck (${h[1].toFixed(2)})`);
    assert.ok(Math.abs(h[2]) < 5.6, `inside her (${h.map((v) => v.toFixed(2))}, ${b.laid ? 'laid' : 'fell'}, ${f.side})`);
  }
  // the 18 hurt before: bodies on their own deck too
  assert.ok(B.crew.men.slice(0, 18).filter((m) => m.body?.on === B).length >= 16);
  // the prisoners: kneeling or sitting in rows in her waist, a guard or two over them
  const pris = R.bd.fighters.filter((f) => f.pen && f.side === 'def');
  assert.ok(pris.length > 0, 'prisoners');
  for (const f of pris) {
    assert.ok(f.m.pose.clip === CLIP.kneel || f.m.pose.clip === CLIP.sitBound, f.m.pose.clip);
    assert.ok(Math.abs(f.p[2]) < 3.2 && f.p[0] > -2 && f.p[0] < 6, 'in her waist');
  }
  assert.ok(pris.some((f) => f.m.pose.clip === CLIP.sitBound) || pris.length < 3);
  const guards = R.bd.fighters.filter((f) => f.pen && f.side === 'att');
  assert.ok(guards.length >= 1 && guards.every((f) => f.m.pose.clip === CLIP.guard && f.m.pose.props.some((p) => p.kind === 'cutlass')));
  void A;
});

test('a body on her deck slides to her low side as she heels; it comes to rest inside her bulwarks and leaves the physics', () => {
  const s = new Frigate({});
  const crew = new Crew(s, { size: 4, seed: 3 });
  const F = { ship: s, crew, level: 0 };
  const sim = { world: { time: 0 } };
  const [m1, m2] = crew.men;
  m1.p = [0, DECK_Y.upper, 0];
  m2.p = [6, DECK_Y.upper, 1];
  m1.hurt = { t: 0, lasting: true, push: [0, 0.5, 0] };
  // she lies over ~26° (her frame's gravity has a component across her): he falls and slides to her low side
  const z0 = m1.p[2];
  const R = rot(s.body.yaw, 0.45, 0);
  // (which way her +z goes down: the side to slide to)
  const down = R[5] < 0 ? 1 : -1;
  s.body.R = R;
  let t = 0;
  while (!m1.body?.still && t < 12) {
    sim.world.time += 1 / 30;
    t += 1 / 30;
    stepDeckBodies(sim, F, 1 / 30);
  }
  assert.ok(m1.body, 'he fell as a body');
  assert.ok(!m2.body, 'the man still standing: none');
  const y = m1.body.bones.hips.p[1];
  assert.ok(y > DECK_Y.upper - 0.1 && y < DECK_Y.upper + 0.9, `down on her deck (${y.toFixed(2)})`);
  const z1 = m1.body.bones.hips.p[2];
  assert.ok((z1 - z0) * down > 1.5, `slid to her low side (${z0.toFixed(2)} → ${z1.toFixed(2)})`);
  assert.ok(Math.abs(z1) < innerHalf(0, DECK_Y.upper) + 0.1, 'stopped by her bulwark');
  assert.ok(m1.body.still, 'at rest: out of the physics');
  assert.equal(deckBodiesOf(F).length, 0);
  // knocked down only: up again when his hurt is over
  m2.hurt = { t: 0 };
  stepDeckBodies(sim, F, 1 / 30);
  assert.ok(m2.body);
  m2.hurt = null;
  stepDeckBodies(sim, F, 1 / 30);
  assert.equal(m2.body, null, 'up again: no body');
  // far from the eye: laid on his back at once where he fell, no physics
  const m3 = crew.men[2];
  m3.p = [-4, DECK_Y.upper, -1];
  sim.world.eye = [5000, 0, 5000];
  const b3 = fallOnDeck(sim, F, m3, { push: [2, 0.3, 0] });
  assert.ok(b3.laid && b3.still, 'laid down');
  assert.ok(Math.abs(b3.bones.hips.p[1] - DECK_Y.upper - 0.13) < 0.01);
  assert.ok(b3.bones.head.p[0] > b3.bones.footL.p[0] + 1, 'his head the way he was pushed');
});

test('pirates wear their own clothes: rough and mixed, bandanas and sashes, no navy’s coat', () => {
  const s = new Frigate({});
  const P = new Crew(s, { size: 30, seed: 5, pirate: true });
  const N = new Crew(s, { size: 10, seed: 5 });
  assert.ok(P.men.every((m) => m.look.outfit === 'pirate' && m.look.sash && !m.look.coat));
  assert.ok(P.men.filter((m) => m.look.hat === 'bandana' && m.look.bandana).length > 10, 'bandanas');
  assert.ok(new Set(P.men.map((m) => m.look.shirt.join())).size >= 4, 'mixed');
  assert.ok(P.men.some((m) => m.look.waistcoat) && P.men.some((m) => !m.look.waistcoat));
  assert.ok(N.men.every((m) => m.look.outfit === undefined), 'a navy crew as it was');
  // a pirate ship's crew in the battle scene (her flag the pirates')
  const sc = cloneScene(SCENARIOS.seaBattle);
  const fr = sc.objects.filter((o) => o.type === 'frigate');
  fr[1].params = { ...fr[1].params, nation: 'pirates' };
  const sim = createSimulation(sc);
  sim.step(sim.dt);
  const [A, B] = sim.world.frigates;
  assert.equal(B.nation, 'pirates');
  assert.ok(B.crew.men.every((m) => m.look.outfit === 'pirate'), 'the pirates’ crew');
  assert.ok(A.crew.men.every((m) => m.look.outfit !== 'pirate'), 'the navy’s');
  const R = { r: 0.3 };
  const L = pirateLook(() => (R.r = (R.r * 7.13 + 0.17) % 1));
  assert.equal(L.outfit, 'pirate');
});
