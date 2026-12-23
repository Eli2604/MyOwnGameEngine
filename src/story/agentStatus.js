/**
 * An agent's statuses, defined once (the Story's agent and group conditions read them here,
 * story.js agentState/groupState; the face rig reads them for its expressions, operator/faceAnim.js
 * faceStateOf; the plain figure's rest pose and mood lights read them, render/enemies.js restPose/setMood).
 * Pure logic (no imports, no three.js), so the rig and the story can both use it.
 *
 * A status is read off the fields the simulation already sets, in whichever way it sets them:
 *  - dead:     e.dead (a man, a dog, an animal).
 *  - down:     out of action but not dead: wounded down (e.down: ai/casualty.js), thrown (e.thrown),
 *              crawling hurt (e.crawling), or knocked out till a time (e.knockedUntil > now:
 *              ai/closeCombat.js isDown, the same list). now is the world's time (w.time).
 *  - asleep:   a man asleep (e.anim 'sleep': the city's residents, world/life/life.js, a voyage's crew,
 *              world/transport/sea/ashore.js; a resident not yet drawn: e.cur.kind 'sleep'), a dog or an animal
 *              asleep (e.asleep: sim/animalLife.js, sim/dogs.js), or e.state/e.sleeping 'sleep'/true.
 *  - alerted:  has seen you (or been frightened): e.alerted, e.alarm, e.alert, e.fear, in a panic,
 *              investigating, attacking, luring or stalking. Not while asleep.
 *  - fled:     fleeing or retreating, or well away from home (past 1.2x his range). Not while asleep.
 *  - joined:   on your side (e.side 'blue').
 *  - alive:    not dead (a down or asleep man is alive too).
 *
 * AGENT_STATES: the statuses in the order they are offered (the Story editor's selects), key → what to call it.
 */

/** The agent statuses, key → its name in words (the order the Story editor offers them). */
export const AGENT_STATES = {
  dead: 'dead',
  down: 'down (wounded, knocked out or thrown)',
  asleep: 'asleep',
  alerted: 'alerted (he has seen you)',
  fled: 'fled',
  joined: 'joined you (on your side)',
  alive: 'alive',
};

/** He is well away from home (past 1.2x his range)? (the fled test both reads shared before) */
const farHome = (m) => !!m.home && !!m.p && Math.hypot(m.p[0] - m.home[0], m.p[2] - m.home[2]) > (m.range ?? 30) * 1.2;

/**
 * An agent's statuses now, off his own fields: { dead, down, asleep, alerted, fled, joined, alive }
 * (each a boolean; they can overlap: a sleeping man is alive and may have joined you). now: the world's
 * time (for knockedUntil; 0 when none is known).
 */
export function statusOf(m, now = 0) {
  if (!m) return { dead: false, down: false, asleep: false, alerted: false, fled: false, joined: false, alive: false };
  const dead = !!m.dead;
  const asleep = !dead && (!!m.asleep || !!m.sleeping || m.anim === 'sleep' || m.cur?.kind === 'sleep' || m.state === 'sleep');
  return {
    dead,
    down: !dead && (!!m.down || !!m.thrown || !!m.crawling || (m.knockedUntil ?? -Infinity) > now),
    asleep,
    alerted: !dead && !asleep && (!!m.alerted || !!m.alarm || !!m.alert || !!m.fear || !!m.panic || ['investigate', 'attack', 'lure', 'stalk'].includes(m.state)),
    fled: !dead && !asleep && (m.state === 'flee' || m.state === 'retreat' || farHome(m)),
    joined: !dead && m.side === 'blue',
    alive: !dead,
  };
}

/** How many of a list of agents are in each status (the Story's agent and group counts). */
export function countStatuses(M = [], now = 0) {
  const c = { dead: 0, down: 0, asleep: 0, alerted: 0, fled: 0, joined: 0, alive: 0 };
  for (const m of M) {
    const s = statusOf(m, now);
    for (const k in c) if (s[k]) c[k]++;
  }
  return c;
}
