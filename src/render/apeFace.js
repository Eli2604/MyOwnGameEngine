import { FaceAnim, faceLod, faceView } from '../operator/faceAnim.js';

/**
 * A great ape's face that moves (and a monkey's: the same bones), driven by the figures' facial
 * animation (operator/faceAnim.js FaceAnim: blinks, the brows, the lips, expressions eased in, its
 * level of detail by the distance and the tier: faceNear, faceFar). Its pose (twelve numbers) is
 * laid on the face's bones (render/apeAnatomy.js; apePose.js solves them): the brows up and down
 * and drawn together, the upper lids turned down over the eyes (a blink; heavy when content, wide
 * when alert), the upper lip raised off the teeth, the lower lip down, the corners drawn back (the
 * threat's bared teeth) or in and the lips pushed out (the pant-hoot's funnel), the jaw.
 *
 *   apeFaceState(m, time)          the expression for an ape now (sim/apes.js: its anim, its act)
 *   faceBones(A, B, k, out)        FaceAnim's pose → the face's bones' moves (k: the head's size), and the jaw's opening
 *   ApeFace                        one ape's: update(m, time, dt, dist) → { bones, jaw } (or null: its face still)
 */

/** The expression for an ape (or a monkey) now. */
export function apeFaceState(m, time = 0) {
  if (m.dead) return 'dead';
  const a = m.anim ?? 'stand';
  const st = m.act?.stage;
  // the display: hooting as it rises and beats its chest, the teeth bared as it throws, charges, slaps
  if (st === 'throw' || st === 'charge' || st === 'slap' || a === 'slap' || a === 'throw' || (m.charging != null && time - m.charging < 0.6)) return 'threat';
  if (a === 'beat' || a === 'rise' || a === 'call') return 'hoot';
  if (a === 'alert') return 'alert';
  if (a === 'run' && m.troop?.mode === 'flee') return 'fear';
  if (a === 'groom' || a === 'groomed' || a === 'sit' && m.troop?.mode !== 'alarm') return 'content';
  return 'calm';
}

/**
 * The face's bones for a pose (FaceAnim's A [jaw, lidL, lidR, wide], B [browIn, browOut, corner,
 * lipUp], G [gazeX, gazeY]): out { browL, browR, lipUp, lipLo, cornerL, cornerR: [x, y, z] (m, the
 * head's frame), lidL, lidR: the turn down (rad), eyeL, eyeR: { yaw, pitch } }; jaw: how far the
 * expression opens the jaw (rad). k: the head's size (metres of a silverback's face).
 */
export function faceBones(A, B, k = 1, out = {}, G = null) {
  const [jaw, lidL, lidR, wide] = A;
  const [browIn, browOut, corner, lipUp] = B;
  const mm = 0.001 * k;
  // the brows: up (raised) or down and in (drawn together)
  const by = (browIn * 0.6 + browOut * 0.4) * 4 * mm;
  const bx = Math.min(0, browIn) * 1.5 * mm;
  out.browL = [bx, by, (browIn < 0 ? -1 : 0.5) * Math.abs(browIn) * 1.2 * mm];
  out.browR = [-bx, by, out.browL[2]];
  // the lids: shut 1 (turned down ~80°), wide −0.3 (up under the brow)
  out.lidL = Math.max(-0.3, Math.min(1, lidL)) * 1.4;
  out.lidR = Math.max(-0.3, Math.min(1, lidR)) * 1.4;
  // the lips: the upper raised off the teeth (and back), the lower down off them; pursed: both pushed out, the corners in
  const purse = Math.max(0, -wide), spread = Math.max(0, wide);
  out.lipUp = [0, lipUp * 7 * mm, purse * 9 * mm - lipUp * 2 * mm];
  out.lipLo = [0, -spread * 5 * mm - lipUp * 2 * mm, purse * 9 * mm - spread * 1.5 * mm];
  out.cornerL = [(spread * 4 - purse * 6) * mm, corner * 4 * mm, (purse * 5 - spread * 6) * mm];
  out.cornerR = [-out.cornerL[0], out.cornerL[1], out.cornerL[2]];
  // the eyes: turned to the gaze (FaceAnim's G: its own glances, or what it looks at)
  out.eyeL = out.eyeL ?? { yaw: 0, pitch: 0 };
  out.eyeR = out.eyeR ?? { yaw: 0, pitch: 0 };
  out.eyeL.yaw = out.eyeR.yaw = G ? G[0] * 0.8 : 0;
  out.eyeL.pitch = out.eyeR.pitch = G ? G[1] * 0.8 : 0;
  out.jaw = jaw * 0.38;
  return out;
}

/** One ape's face: its FaceAnim, its level, its bones' moves (eased as FaceAnim eases its pose). */
export class ApeFace {
  constructor(seed = 1) {
    this.anim = new FaceAnim({ seed: Math.floor((seed ?? 0.5) * 1e6) });
    this.level = -1;
    this.bones = {};
    this.jaw = 0;
  }

  /**
   * A frame: m the ape (or monkey), dist its head's metres to the camera, k the head's size. The
   * level by the distance and the tier (faceLod; no view set: the nearest level), its state, its
   * pose. → this (bones, jaw), or null when it does not move (level 0, written once).
   */
  update(m, time, dt, dist, k = 1) {
    const lv = faceView.on ? faceLod(dist, faceView, { now: this.level }) : 2;
    const was = this.level;
    this.level = lv;
    this.anim.setState(apeFaceState(m, time));
    const moved = this.anim.update(dt, lv);
    if (moved || was !== lv) {
      faceBones(this.anim.A, this.anim.B, k, this.bones, this.anim.G);
      this.jaw = this.bones.jaw;
      // (a pant-hoot comes in its rhythm: hoo-hoo, the jaw with it)
      if (this.anim.expr === 'hoot' && lv === 2) this.jaw *= 0.6 + 0.4 * Math.max(0, Math.sin(time * 9 + (m.seed ?? 0) * 7));
    }
    if (lv === 2) faceView.full++;
    else if (lv === 1) faceView.blinking++;
    return lv === 0 && !moved ? null : this;
  }
}
