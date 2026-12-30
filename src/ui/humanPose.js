/**
 * human.html's wind and arm poses (WP-HUMANPOSE, round 315, FEAT-289): the controls to check the hair swing's wind
 * (WP-HAIRSWING) and a raised arm's rivulets (WP-RIVULETS: a raised forearm's water runs towards the elbow). Numbers in
 * src/files/rules/humanPose.json.
 *
 *   HUMAN_POSE                    the rules (wind, arms, aliases)
 *   ARM_MENU                      the controls tab's arm buttons: [{ id, label }]
 *   windVector(speed, heading)    → [x, y, z] m/s in the lab's world (he faces +z, his left +x): heading the way it blows,
 *                                   degrees about his up (0 from his face to his back, 90 from his right to his left)
 *   windOf(qs)                    → &wind=<speed>[,<heading>[,<gust>]]: { speed, heading, gust, v: [x, y, z] } or null
 *                                   (none given, or not a number); the speed within 0..wind.max, the gust within 0..1
 *   armId(x)                      → a pose's id ('raise', 'raiseL', 'raiseR', 'down'; any case, the aliases) or null
 *   armOf(qs)                     → &arm=: the pose's id, or null (none, or the clip's own: '', 'none', 'off')
 *   armIK(fig, id)                → his IK pose for it (operator/rig.js setIKPose: world targets for the hands, the elbows'
 *                                   way, limits: true, so each arm is bent about its own hinge within the human ranges,
 *                                   operator/jointLimits.js hingeIK), from his shoulders where his bones are now; null
 *                                   for no pose. Called again when he turns or moves (the targets are world points).
 *                                   armIK(fig, id, w): w (0..1) how much of it over the clip's arm (setIKPose's w.hands)
 *   armOnce(id)                   → (WP-TONGUESNEEZE, FEAT-457) a body expression played once (the arm's once: sneezeR's
 *                                   emotion, timing, head) or null for a held pose
 *   armOnceAt(id, t)              → its arm's weight t s from its start (0..1, eased up and down), or null when it is done
 *   armOnceHead(id, t, out?)      → the head's turn then ([yaw, pitch, roll] rad: the once's head × the weight)
 *   handOf(fig)                   → (FEAT-468) his handedness: 'L' a left-hander (fig.handed, else his kit's gear.hand 'left'),
 *                                   else 'R' (the default)
 *   handedArm(id, fig)            → (FEAT-468) the pose his handedness takes for id (humanPose.json handed: a left-hander's
 *                                   sneeze into the elbow the left arm's, sneezeL), else id
 */
import * as THREE from 'three';
import RULES from '../files/rules/humanPose.json' with { type: 'json' };

export const HUMAN_POSE = RULES;
// (FEAT-468: a pose with menu false is no button of its own: a handed one's mirror, humanPose.json handed)
export const ARM_MENU = Object.entries(RULES.arms).filter(([, A]) => A.menu !== false).map(([id, A]) => ({ id, label: A.label }));

const D2R = Math.PI / 180;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function windVector(speed, heading = RULES.wind.heading) {
  const h = heading * D2R;
  const r = (v) => (Math.abs(v) < 1e-12 ? 0 : v);
  return [r(Math.sin(h) * speed), 0, r(-Math.cos(h) * speed)];
}

export function windOf(qs) {
  const raw = qs?.get?.('wind');
  if (raw == null || raw === '') return null;
  const [s, h, g] = String(raw).split(',').map((x) => (x === '' || x == null ? NaN : Number(x)));
  if (!Number.isFinite(s)) return null;
  const speed = clamp(s, 0, RULES.wind.max);
  const heading = Number.isFinite(h) ? ((h % 360) + 360) % 360 : RULES.wind.heading;
  const gust = Number.isFinite(g) ? clamp(g, 0, 1) : RULES.wind.gust;
  return { speed, heading, gust, v: windVector(speed, heading) };
}

const ARM_IDS = Object.fromEntries(Object.keys(RULES.arms).map((k) => [k.toLowerCase(), k]));
export function armId(x) {
  if (typeof x !== 'string') return null;
  const s = x.trim().toLowerCase();
  return ARM_IDS[s] ?? ARM_IDS[(RULES.aliases?.[s] ?? '').toLowerCase()] ?? null;
}
export const armOf = (qs) => armId(qs?.get?.('arm') ?? null);

const _s = new THREE.Vector3(), _e = new THREE.Vector3(), _h = new THREE.Vector3();
export function armIK(fig, id, w = 1) {
  const A = RULES.arms[armId(id) ?? ''];
  const B = fig?.bones;
  if (!A || !B) return null;
  const g = fig.group;
  g.updateMatrixWorld(true);
  const m = g.matrixWorld;
  const up = new THREE.Vector3(0, 1, 0).transformDirection(m), fwd = new THREE.Vector3(0, 0, 1).transformDirection(m);
  const hands = {}, elbow = {};
  for (const s of A.sides) {
    const out = new THREE.Vector3(s === 'L' ? 1 : -1, 0, 0).transformDirection(m);
    const S = B['upperArm' + s].getWorldPosition(_s);
    // (his arm's length as his bones have it: shoulder to elbow to wrist, his size in it)
    const len = S.distanceTo(B['foreArm' + s].getWorldPosition(_e)) + _e.distanceTo(B['hand' + s].getWorldPosition(_h));
    const H = A.hand, E = A.elbow;
    hands[s] = S.clone().addScaledVector(out, H.out * len).addScaledVector(up, H.up * len).addScaledVector(fwd, H.fwd * len);
    elbow[s] = out.clone().multiplyScalar(E.out).addScaledVector(up, E.up).addScaledVector(fwd, E.fwd).normalize();
  }
  return w < 1 ? { hands, elbow, limits: true, arm: armId(id), w: { hands: Math.max(0, w) } } : { hands, elbow, limits: true, arm: armId(id) };
}

/** (FEAT-468) his handedness: 'L' a left-hander (fig.handed set, else his kit's gear.hand 'left': ai/agentKit.js), else 'R'. */
export function handOf(fig) {
  const h = fig?.handed ?? (fig?.kitOwn?.gear?.hand === 'left' ? 'L' : null);
  return h === 'L' || h === 'left' ? 'L' : 'R';
}
/** (FEAT-468) the pose his handedness takes for id: a left-hander's handed pose its mirror (humanPose.json handed), else id. */
export function handedArm(id, fig) {
  const a = armId(id);
  return a && handOf(fig) === 'L' && RULES.arms[RULES.handed?.[a]] ? RULES.handed[a] : a;
}

/** (WP-TONGUESNEEZE) a body expression played once (an arm's once), or null. */
export const armOnce = (id) => RULES.arms[armId(id) ?? '']?.once ?? null;
const ease = (u) => {
  const x = clamp(u, 0, 1);
  return x * x * (3 - 2 * x);
};
/** (WP-TONGUESNEEZE) its arm's weight t s from its start: up from 'from' over 'up' s, down from 'to' over 'down' s; null once done. */
export function armOnceAt(id, t) {
  const O = armOnce(id);
  if (!O || !(t >= 0) || t >= O.to + O.down) return null;
  return ease((t - O.from) / Math.max(1e-3, O.up)) * (1 - ease((t - O.to) / Math.max(1e-3, O.down)));
}
/** (WP-TONGUESNEEZE) the head's turn into the elbow t s from its start ([yaw, pitch, roll] rad). */
export function armOnceHead(id, t, out = [0, 0, 0]) {
  const O = armOnce(id), w = armOnceAt(id, t) ?? 0;
  for (let i = 0; i < 3; i++) out[i] = (O?.head?.[i] ?? 0) * w;
  return out;
}
