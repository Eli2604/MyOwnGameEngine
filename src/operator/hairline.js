import CARD_RULES from '../files/rules/hairCards.json' with { type: 'json' };
import { HAIR_RULES, tableAt } from './hairStrands.js';
import { yearsOf } from '../sim/ageYears.js';

/**
 * The scalp's hairline in metres (WP-HAIRLINE, round 409; FEAT-463): how far a head-local point is inside the hairline, so the
 * close rung's cap and strands thin out over a band of millimetres, not over the scalp mask's few hundredths. Pure (no three.js).
 * Read by operator/hairCards.js capInto (the cap's vertices carry it in aCard.x, the cap's along-the-card slot it never used:
 * no new vertex output) and operator/scalpStrands.js (each root's keep chance, length and width). Numbers hairCards.json
 * strands.hairline.
 *
 * Why: the scalp mask (hairStrands.js scalpMask) goes from 0 to 1 over ±hairline.soft (8 mm) of height, the cap's opacity
 * is that mask through cap.edge (0.12..0.55, ~5 mm), and the close cap's edge was that opacity again through ± capUnder.soft
 * round capUnder.mid: ~1.3 mm of height, interpolated between the ICT head's vertices ~6 mm apart at the hairline. At 0.5 to
 * 1 m (0.6 to 1.2 mm a pixel) that is a clean, hard line along the triangles, and its noise (± 0.175 of the opacity) moved it
 * by about half a millimetre: not seen.
 *
 *   HAIRLINE                          hairCards.json strands.hairline
 *   edgeNoise(h, k)                   → a smooth value noise in [0, 1] (head-local h, k cycles a metre)
 *   recedeOf(age, az, L)              → metres the hairline is moved back at the angle az round the head for a stored age
 *   peakOf(age, az, L)                → (WP-BROWHAIRS) metres the hairline's middle comes forward for a stored age (a widow's peak)
 *   hairlineDist(h, m, o)           → metres inside the hairline (< 0 in front of it) at head-local h with scalp grow m
 */
export const HAIRLINE = CARD_RULES.strands.hairline;
const LINE = HAIR_RULES.hairline;

const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** (WP-HAIRSTRANDS2) A smooth value noise in [0, 1] (head-local p, cycles a metre k): the hairline's unevenness. */
export function edgeNoise(p, k) {
  const q = p.map((x) => x * k), i = q.map(Math.floor), f = q.map((x, m) => x - i[m]), w = f.map((x) => x * x * (3 - 2 * x));
  const h = (x, y, z) => {
    const s = Math.sin((i[0] + x) * 127.1 + (i[1] + y) * 311.7 + (i[2] + z) * 74.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const l = (a, b, t) => a + (b - a) * t;
  return l(
    l(l(h(0, 0, 0), h(1, 0, 0), w[0]), l(h(0, 1, 0), h(1, 1, 0), w[0]), w[1]),
    l(l(h(0, 0, 1), h(1, 0, 1), w[0]), l(h(0, 1, 1), h(1, 1, 1), w[0]), w[1]),
    w[2],
  );
}

/**
 * Metres the hairline is moved back at az (|atan2(x, z)|, rad round the head from the front) for a stored age (sim/ageYears.js):
 * recede.mm × smoothstep(recede.years) × a bump round recede.az of width recede.w: the temple corners of an older man.
 */
export function recedeOf(age, az, L = HAIRLINE) {
  const R = L?.recede, y = yearsOf(age);
  if (!R || y == null) return 0;
  const k = sstep(R.years[0], R.years[1], y);
  return k > 0 ? R.mm * k * Math.exp(-(((az - R.az) / R.w) ** 2)) : 0;
}

/**
 * (WP-BROWHAIRS, round 423) Metres the hairline's middle comes forward at az for a stored age: recede.peak.mm × the temple corners'
 * own years' ramp × a bump round the front (az 0) of width recede.peak.w: as the corners go back the middle stays, a widow's peak.
 */
export function peakOf(age, az, L = HAIRLINE) {
  const R = L?.recede, K = R?.peak, y = yearsOf(age);
  if (!K || y == null) return 0;
  const k = sstep(R.years[0], R.years[1], y);
  return k > 0 ? K.mm * k * Math.exp(-((az / K.w) ** 2)) : 0;
}

/** sstep's inverse on [0, 1]: the t whose smoothstep is m. */
const invS = (m) => 0.5 - Math.sin(Math.asin(clamp(1 - 2 * m, -1, 1)) / 3);

/**
 * Metres inside the hairline at head-local h (≥ 0 inside the hair, < 0 in front of it), m the scalp's grow there (src.mask: the
 * hairline and a painted zone; undefined: the hairline alone); o: { age, noise } (noise false: without hairline.noise's
 * coarse unevenness). The built-in line's height over it (hairStyles.json hairline.y by the angle round the head), divided by
 * the line's slope there (its distance square to the line, not straight down, at the temples' corner); where the grow is lower
 * than the line's own (a painted bald patch, round the ears) the grow's own distance (its ramp's inverse, ± hairline.soft) when
 * that is less; the temple corners moved back by age (recede) and its middle forward (peakOf, WP-BROWHAIRS); a coarse value noise (± hairline.noise m at hairline.scale
 * cycles a metre): the line uneven along its length in small peaks, the same for the cap's vertices and the strands' roots.
 */
export function hairlineDist(h, m, o = {}, L = HAIRLINE) {
  const az = Math.abs(Math.atan2(h[0], h[2])), rh = Math.max(0.02, Math.hypot(h[0], h[2]));
  const dy = h[1] - tableAt(LINE.y, az), e = 0.05;
  const slope = (tableAt(LINE.y, Math.min(Math.PI, az + e)) - tableAt(LINE.y, Math.max(0, az - e))) / (2 * e * rh);
  let d = dy / Math.sqrt(1 + slope * slope);
  if (m != null && Number.isFinite(m)) {
    const ml = sstep(-LINE.soft, LINE.soft, dy);
    if (m < ml - 0.02) d = Math.min(d, LINE.soft * (2 * invS(m) - 1));
  }
  d -= recedeOf(o.age, az, L) - peakOf(o.age, az, L);
  if (o.noise !== false && L?.noise > 0) d += (edgeNoise(h, L.scale) - 0.5) * 2 * L.noise;
  return d;
}
