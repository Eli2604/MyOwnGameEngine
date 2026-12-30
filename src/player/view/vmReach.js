import RULES from '../../files/rules/handReach.json' with { type: 'json' };

/**
 * The first-person hands on what they touch (AAA-23 stage 4, WP-ANIM4; docs/engine/editor/animation-editor.md#hands-on-what-they-touch).
 * The same contact hook as the people's (sim/handContacts.js: you as player/walk.js touchMe has you, e.handTouch): the
 * view model's free hand (its left bone: the right hand stays on the weapon's grip, the weapon where it is) goes to the
 * contact, within the view model's own arm (its shoulder in camera space, its reach; rules viewModel in
 * src/files/rules/handReach.json), eased on and off by the contact's kind (kinds.*.in, out) and following it (follow).
 * Pure numbers: walk.js updateGun turns the world point into camera space and the result into the gun group's frame.
 *
 *   vmTouchOf(T)                         the contact the free hand takes: the left one, else the right (or null)
 *   vmClampReach(p, R?)                  a camera-space point brought within the arm's reach of its shoulder:
 *                                        { p, d (m from the shoulder), far (beyond letGo × reach: not reached) }
 *   stepVmReach(S, c, toCam, dt, ok, R?) the hand's state S { w, p, kind } a step on: towards the contact c (world,
 *                                        toCam(p) → camera space) while ok (not aiming, reloading or firing); → the
 *                                        eased weight (0 none … 1 on it); S.p the camera-space point it reaches for
 */
export const VM_REACH_RULES = RULES.viewModel;

const smooth = (w) => w * w * (3 - 2 * w);

/** The contact the view model's free hand takes: the left hand's, else the right's (it reaches for that instead). */
export function vmTouchOf(T) {
  return T?.L ?? T?.R ?? null;
}

/** A camera-space point within the view model's arm (from its shoulder at most reach m); far: beyond letGo × reach. */
export function vmClampReach(p, R = RULES) {
  const V = R.viewModel, s = V.shoulder;
  const dx = p[0] - s[0], dy = p[1] - s[1], dz = p[2] - s[2];
  const d = Math.hypot(dx, dy, dz);
  const k = d > V.reach ? V.reach / d : 1;
  return { p: [s[0] + dx * k, s[1] + dy * k, s[2] + dz * k], d, far: d > V.reach * V.letGo };
}

/**
 * The free hand a step on: its weight towards 1 over the contact's kind's `in` s while there is a contact within the
 * arm's letGo and ok is true, else towards 0 over the kind's `out`; its point (camera space) following the contact with
 * a time constant of the rules' follow (at once when it starts from nothing). → the eased weight.
 */
export function stepVmReach(S, c, toCam, dt, ok = true, R = RULES) {
  let target = null;
  if (c && ok && toCam) {
    const q = vmClampReach(toCam(c.p), R);
    if (!q.far) target = q.p;
  }
  const kind = R.kinds[target ? c.kind : S.kind] ?? R.kinds.door;
  if (target) {
    if (!S.p || S.w <= 1e-4) S.p = target.slice();
    else {
      const a = 1 - Math.exp(-dt / Math.max(1e-3, R.follow));
      for (let i = 0; i < 3; i++) S.p[i] += (target[i] - S.p[i]) * a;
    }
    S.kind = c.kind;
    S.w = Math.min(1, (S.w ?? 0) + dt / Math.max(1e-3, kind.in));
  } else S.w = Math.max(0, (S.w ?? 0) - dt / Math.max(1e-3, kind.out));
  return smooth(S.w);
}
