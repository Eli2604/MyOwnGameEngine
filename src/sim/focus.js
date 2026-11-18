/**
 * Hyper-focus (PLAN3 X): a skill (ai/skills.js 'focus'). Called on, time slows round him: the
 * world at a quarter of its speed, he at half (quicker than it); sounds go dull, the view narrows,
 * and he sees the enemies' bodies through what they hide behind as the echo camera does
 * (render/anatomyVision.js: their bones, vessels, organs), so the shot goes where it counts.
 *
 * It costs him: a reserve (s of focus) that drains while he holds it and refills slowly after
 * (a few seconds held; minutes to have it all back); spent, it ends and cannot be called again
 * till a little is back. The agents with the skill take it in a tight moment (a man in his sights,
 * close, the fight going against him): their aim steadier and quicker while it lasts (ai/soldier.js).
 */
export const FOCUS = { reserve: 6, refill: 0.08, minStart: 1.5, world: 0.25, self: 0.5, aim: 0.3 };

export function focusState(o = {}) {
  return { reserve: FOCUS.reserve, on: false, ...o };
}

/** Call it on (true: on now), if he has enough of it. */
export function startFocus(F) {
  if (F.on || F.reserve < FOCUS.minStart) return false;
  F.on = true;
  return true;
}
export function stopFocus(F) {
  F.on = false;
}

/**
 * A step of real time dt: the reserve drains while on (ends at empty), refills while off. Returns
 * { world: the world's time scale (×), self: his own (×), vision: 'echo' | null, dull: 0..1 }.
 */
export function stepFocus(F, dt) {
  if (F.on) {
    F.reserve = Math.max(0, F.reserve - dt);
    if (F.reserve <= 0) F.on = false;
  } else F.reserve = Math.min(FOCUS.reserve, F.reserve + FOCUS.refill * dt);
  return F.on ? { world: FOCUS.world, self: FOCUS.self, vision: 'echo', dull: 1 } : { world: 1, self: 1, vision: null, dull: 0 };
}

/**
 * An agent with the skill: does he take it now? A man in his sights within 40 m and either close
 * (under 15 m) or the fight going against him (hurt, his side down a man). Then on for what it lasts.
 */
export function agentFocus(m, { targetD = Infinity, hurt = false, now = 0, dt = 0 } = {}) {
  if (!(m.skills ?? []).includes('focus') && !m.focusSkill) return false;
  const F = (m.focus ??= focusState());
  if (!F.on && targetD < 40 && (targetD < 15 || hurt)) startFocus(F);
  stepFocus(F, dt);
  m.focused = F.on;
  void now;
  return F.on;
}
