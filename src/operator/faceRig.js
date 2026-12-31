/**
 * The face's rig: what makes the sculpted head (sculpt.js gFace) a face that moves. Pure JS (no
 * three.js): it runs in the sculpt's worker, on the main thread and in Node.
 *
 * The parts (head-local metres: x to his left, y up, z forward; sculpt.js P.H places the head):
 *  - Eyes: a pit in the skull for each (sculpt.js, an ellipsoid cut), an eyeball in it (a cap of a
 *    sphere, id 23: turned about its middle by the gaze) and two lids over it (id 20: patches of a
 *    sphere round the eyeball, their edges an almond; the upper one comes down over the eye, the
 *    lower one rises a little in a squint). The lids are placed by the vertex shader from their
 *    (u, v) alone, so they close exactly and are smooth at any spacing of the sculpt.
 *  - Mouth: the skin cut along the mouth's line (cutMouth: the mesh's vertices nearest it laid on it,
 *    doubled, the upper lip's above and the lower lip's below), a rim behind each lip, the mouth's
 *    inside (id 21) and two rows of teeth (id 22). Below the line everything turns with the jaw
 *    about its hinge by the ears, by a weight (jawWeight: 1 on the chin, fading over the cheeks, 0
 *    above the line and on the neck).
 *  - Brows, the mouth's corners, the lips: the skin moved by smooth fields round each.
 *
 * A pose is twelve numbers (three vec4 uniforms, garment.js uFA, uFB, uFG):
 *   A = jaw 0..1 open · lidL, lidR -0.3 wide .. 0 open .. 1 shut (L: his left, x > 0) · wide -1 pursed .. 1 spread
 *   B = browIn -1 drawn down and together .. 1 raised · browOut -1..1 · corner -1 down .. 1 up · lipUp 0..1 the upper lip raised
 *   G = gazeX (rad, + to his left) · gazeY (rad, + up) · squint 0..1 the lower lids raised · lashes 0 folded .. 1 shown
 *       (the wedges) · 2 the close eye (FEAT-233 T4+T5: the lash cards, the tear line, the caruncle, the occlusion shell;
 *       the wedges folded): operator/rig.js updateFace at the close rung where the tier's figureLadder.eyes is 2
 * and, close up (FEAT-233 T3: garment.js uFT, uFR; 0 at rest, so a face far off costs nothing more):
 *   T = tongueUp 0..1 the tip to the ridge behind the upper teeth (t, d, n, l) · tongueOut -1 back (k, g) .. 1 out (th,
 *       ARKit tongueOut) · funnel 0..1 the lips pushed out in a ring (oo, w; ARKit mouthFunnel) · press 0..1 the lips
 *       pressed together, thinner, the lower lip kept up with the upper whatever the jaw (m, b, p; mouthPress, mouthClose)
 *   R = rollUpper, rollLower 0..1 each lip rolled in over the teeth (mouthRollUpper/Lower; the lower one up to the upper
 *       teeth: f, v) · 0 · 0
 *  - Tongue (id 21 as the mouth's inside, aUV.y 3 + v its top, 5 + v its underside, v 0 its root .. 1 its tip, aUV.x
 *    across it -1..1): a lens of a tongue on the mouth's floor (addTongue), turned with the jaw; its tip let go of the
 *    jaw as it rises, so it reaches the ridge with the mouth open (tongueAt).
 *
 * and close up (FEAT-233 T2: faceTeeth.js, uTE, uTP): a mesh a tooth along the arch and the gums, from the figure's teeth
 *   set, opened where uTE[33].w (the teeth's fade) is above 0; the painted strip folded once it is 1.
 *
 *   FC                      the rig's measures
 *   addFaceParts(mesh, o)   the eyes (o.eyes), the mouth's cut, inside and teeth added to a sculpted head
 *   deformHead(h, id, uv, pose, out)   where a vertex goes for a pose (the vertex shader's maths, for the tests)
 *   FACE_VERT               the same in GLSL (garment.js puts it in the operator's vertex shader)
 */
import { addTeeth, teethPartPoint, isTeethPart, teethRow, TEETH_SHOW, TONGUE_TE, TEETH_VERT } from './faceTeeth.js';
import FACE_RULES from '../files/rules/face.json' with { type: 'json' };
// (WP-OPCOMPILE: what the far program leaves out, render/shaderPatch.js notFar: OP_FAR defined there only)
const NF0 = '\n#ifndef OP_FAR\n', NF1 = '\n#endif\n';

export const FC = {
  // the eyes: the middle of the left one (the right mirrored), the eyeball's and the lids' radii
  E: [0.031, 0.017, 0.0765],
  RE: 0.0135,
  RLU: 0.0147,
  RLL: 0.0144,
  // the pit: an ellipsoid's half-axes, its middle's z: round the eyeball, the lids just inside its wall (a
  // deeper pit left a well round the eye, its walls a dark ring), the lids' roots in the skin (FLARE)
  PIT: [0.0162, 0.0084, 0.018],
  PITZ: 0.0765,
  PITY: 0.002,
  // the orbit's hollow round the pit: an ellipsoid's middle (x mirrored) and half-axes
  HOLLOW: [0.031, 0.016, 0.1, 0.021, 0.0135, 0.0155],
  // the lids: half the angle across, the upper and lower edges' rise at the middle (rad), the outer
  // corner's lift, where each lid's root is (under the brow, in the cheek)
  TH: 1.3,
  AU: 0.28,
  AL: 0.33,
  TILT: 0.05,
  ROOT_U: 1.25,
  ROOT_L: -1.2,
  // a lid's radius grows by this towards its root (v²): its root in the skin round the pit
  FLARE: 0.0013,
  // the lashes' length (upper, lower: the longest, mid-lid) and how many (upper, lower) on each eye
  LASH: [0.0052, 0.0019],
  NLASH: [64, 20],
  // the close eye's lash cards (FEAT-233 T4): columns along the lid (upper, lower), rows out along the lash, the
  // upper lid's layers (a second card behind the first, fanned up: the lashes' depth); the card's length over the wedge's
  CARD: [21, 11],
  CARD_T: 4,
  CARD_LAYERS: 2,
  CARD_LEN: 1.15,
  // the tear line's columns along the lower lid, the caruncle's grid (along the lid, edge to edge), its reach along u
  TEAR_N: 17,
  CAR: [5, 4],
  CAR_U: 0.15,
  WIDE: 0.16,
  // the mouth's line: y = MY - MC (1 - cos(MK x)), |x| < MW
  MY: -0.0528,
  MC: 0.0018,
  MK: 70,
  MW: 0.0235,
  // the jaw: its hinge (an axis along x through J), the angle wide open (rad)
  J: [0, -0.004, -0.005],
  JAW: 0.24,
  NUDGE: 4e-5,
  // the tongue at rest (addTongue): its root's z and its length forward, its half-width at the root, its middle's height
  // under the mouth's line at the root and its thickness there (the tip behind the lower teeth, below their edge)
  TZ: 0.059,
  TL: 0.0195,
  TW: 0.016,
  TY: 0.0075,
  TT: 0.0065,
};
/**
 * How much the eyes' size slider (sim/faceSculpt.js eyeSize, −1..1) scales the eye, its lids and pit: ±8 % (AAA-1: it was
 * ±14 %, the eyeball 15.4 mm across at 1, a doll's; an adult's eyeball varies by a few per cent, the look of a large or a
 * small eye is mostly the lids' opening: the arcs).
 */
export const EYE_SCALE = 0.08;
/**
 * The tongue out over the lower lip (FEAT-286; src/files/rules/face.json tongue): lifted by lift × tongueOut where it is
 * past z0 (head-local, before the jaw turns it), all of it past z1. The lower lip turns with the jaw as the tongue does,
 * so in the jaw's frame its top stays where it is: one lift for any jaw.
 */
export const TONGUE_LIP = FACE_RULES.tongue;
export const tongueLift = (z, T) => Math.min(Math.max(T?.[1] ?? 0, 0), 1) * TONGUE_LIP.lift * sstepF(TONGUE_LIP.z0, TONGUE_LIP.z1, z);
/**
 * The light in the mouth (FEAT-286; face.json mouthLight): the inside's normals (its walls, gums, tongue: id 21; the teeth:
 * 22) turned towards the head's forward by `forward`, as the light that reaches in comes through the lips: lit dimly, not
 * black. → n (head-local) turned, unit.
 */
export const MOUTH_LIGHT = FACE_RULES.mouthLight;
export function mouthNormal(n, out = [0, 0, 0]) {
  const k = MOUTH_LIGHT.forward, x = n[0] * (1 - k), y = n[1] * (1 - k), z = n[2] * (1 - k) + k, l = Math.hypot(x, y, z) || 1;
  out[0] = x / l;
  out[1] = y / l;
  out[2] = z / l;
  return out;
}
function sstepF(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
/** The sculpt's spacing up to which a head gets the rig's parts (operator/rig.js LOD: full and game; far and low are painted). */
export const FACE_REAL_H = 0.0035;
/** Ids (shader.js): a lid, the mouth's inside, teeth, an eyeball. */
export const FID = { lid: 20, mouth: 21, teeth: 22, eye: 23 };

const sq = (x) => x * x;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** The mouth's line: its height at x. */
export const mouthY = (x) => FC.MY - FC.MC * (1 - Math.cos(FC.MK * x));

/**
 * How far the skin goes with the jaw by the mouth's line (before the fade to the neck): 0 above
 * it, 1 below; towards the mouth's corners both lips come to the corner's own 0.35, so the open
 * mouth is a lens, not a box; beyond them a smooth step over the cheek.
 */
function lipWeight(x, y) {
  const ax = Math.abs(x);
  const s = 0.03 * clamp((ax - FC.MW) / 0.02, 0, 1) + 1e-6;
  const ym = mouthY(x);
  const tt = sstep(0.55, 1, ax / FC.MW) * (1 - sstep(FC.MW, FC.MW + 0.012, ax));
  return 0.35 * tt + (1 - tt) * (1 - sstep(ym - s, ym + s, y));
}
/** The jaw's weight of the skin at a head-local point (0: the skull's, 1: the jaw's). */
export function jawWeight(x, y, z) {
  return lipWeight(x, y) * sstep(0, 0.04, z) * sstep(-0.14, -0.112, y);
}

/**
 * A lid's point: side (1 his left, -1 his right), u -1 (by the nose) .. 1 (outer), v 0 (its edge)
 * .. 1 (its root); upper or lower; lid (how far shut, < 0 wide), squint. → out [x, y, z] and the
 * normal in out[3..5].
 */
export function lidPoint(side, u, v, upper, lid, squint, out = [], X = null) {
  const e = lidEdges(u, lid, squint, X);
  const phi = upper ? e.up + (FC.ROOT_U - e.up) * v : e.low + (FC.ROOT_L - e.low) * v;
  const r = (upper ? FC.RLU + 0.0008 * (X?.[15] ?? 0) * Math.sin(Math.PI * v) : FC.RLL) + FC.FLARE * v * v;
  return eyeSphere(side, u, phi, r, out);
}
/** The lids' edges at u (their angles up from the eye's middle, rad): the lower's (low) and the upper's (up) for this lid and squint. */
export function lidEdges(u, lid, squint, X = null, o = {}) {
  const k = 1 - u * u;
  const c = FC.TILT * u;
  // (the face's sculpt, sim/faceSculpt.js uFX: the upper lid's arc, the lower's, a monolid's fuller lid)
  const AU = FC.AU * (1 + 0.35 * (X?.[12] ?? 0)), AL = FC.AL * (1 + 0.3 * (X?.[13] ?? 0));
  const low = c - AL * k * (1 - 0.6 * squint);
  const open = c + AU * k;
  o.low = low;
  o.up = lid >= 0 ? open + (low - 0.03 * k - open) * Math.min(lid, 1) : open - lid * FC.WIDE * k;
  o.k = k;
  return o;
}
/** A point on a sphere round the eye's middle (side 1 his left): u along the lid (its angle across: u·TH), phi up, r its radius; its normal in out[3..5]. */
function eyeSphere(side, u, phi, r, out) {
  const th = u * FC.TH;
  const nx = side * Math.sin(th) * Math.cos(phi), ny = Math.sin(phi), nz = Math.cos(th) * Math.cos(phi);
  out[0] = side * FC.E[0] + r * nx;
  out[1] = FC.E[1] + r * ny;
  out[2] = FC.E[2] + r * nz;
  out[3] = nx;
  out[4] = ny;
  out[5] = nz;
  return out;
}

/**
 * The close eye's parts (FEAT-233 T4+T5), lid ids (20) told apart by their aUV.y as the lids' and lashes' are:
 *   8 + t   an upper lash card (t 0 its root .. 1 its tip; aUV.x the lid's u, + 4 on the second layer)
 *   10 + t  a lower lash card
 *   12 + s  the tear line: a wet strip from the lower lid's edge (s 0) in to the eyeball (s 1)
 *   14 + w  the caruncle: the pink of the inner corner, between the lids' edges (w 0 the lower's .. 1 the upper's),
 *           aUV.x 0 at the corner .. 1 CAR_U along the lid
 * All of it shown (show 1) only where the pose's G[3] is 2 (the close rung on a tier that draws it); else folded to a
 * point or a line on the lid's edge (no area: nothing drawn). The shader's maths (FACE_VERT).
 */
export const EYE_PART = { card: 8, cardLow: 10, tear: 12, car: 14, layer: 4 };
/** Which part an aUV.y is: 0 a lid, 1 a wedge lash, 2 a lash card, 3 the tear line, 4 the caruncle. */
export const lidPartOf = (y) => (y < 3.5 ? 0 : y < 7.5 ? 1 : y < 11.5 ? 2 : y < 13.5 ? 3 : 4);
/**
 * A lash card's point: p a lid's edge point (lidPoint's), out to t along it; upper; layer 0 or 1 (fanned up); show 0
 * folded; X the face's sculpt (slot 13: the lashes' length, curl). Its card a little longer than the wedge (CARD_LEN:
 * its strands, drawn on it, are 0.55..1 of it).
 */
export function lashCardAt(p, upper, u, t, show, layer = 0, X = null) {
  const s = upper ? 1 : -1, len = X?.[52] ?? 0, curl = X?.[53] ?? 0;
  const L = (upper ? FC.LASH[0] : FC.LASH[1]) * (1 - 0.55 * u * u) * show * (1 + 0.45 * len) * FC.CARD_LEN * (layer ? 0.85 : 1);
  let dx = p[3], dy = p[4] + (layer ? 0.5 : 0.25) * s, dz = p[5];
  const k = 1 / Math.hypot(dx, dy, dz);
  const c = (upper ? 0.0034 : 0.0012) * (1 + 0.8 * curl) * t * t * show;
  p[0] += dx * k * L * t + p[3] * 0.0003;
  p[1] += dy * k * L * t + p[4] * 0.0003 + s * c;
  p[2] += dz * k * L * t + p[5] * 0.0003;
  return p;
}
/**
 * A point of the lids' added parts (a lash's, a card's, the tear line's, the caruncle's: aUV x, y), as the vertex shader
 * places it: side, lid (how far shut), squint, g3 (the pose's G[3]), X the sculpt, tears (uFL.z). → out (normal in 3..5).
 */
export function lidPartPoint(side, x, y, lid, squint, g3, X = null, tears = 0, out = []) {
  const pk = lidPartOf(y), cs = g3 > 1.5 ? 1 : 0;
  if (pk <= 1) {
    const lash = pk === 1, upper = lash ? y < 5.5 : y < 1.5;
    lidPoint(side, x, lash ? 0 : upper ? y : y - 2, upper, lid, squint, out, X);
    return lash ? lashAt(out, upper, x, y - (upper ? 4 : 6), g3 > 1.5 ? 0 : g3, X) : out;
  }
  if (pk === 2) {
    const layer = x > 2 ? 1 : 0, u = x - 4 * layer, upper = y < 9.5;
    lidPoint(side, u, 0, upper, lid, squint, out, X);
    return lashCardAt(out, upper, u, y - (upper ? 8 : 10), cs, layer, X);
  }
  if (pk === 3) {
    const e = lidEdges(x, lid, squint, X), s = (y - 12) * cs;
    return eyeSphere(side, x, e.low + 0.03 * s * (0.3 + 0.7 * e.k) * (1 + 1.2 * tears), FC.RLL + (FC.RE + 0.00015 - FC.RLL) * s, out);
  }
  const u = -0.99 + FC.CAR_U * x * cs, w = y - 14, e = lidEdges(u, lid, squint, X);
  const m = 0.5 + (0.1 + 0.8 * w - 0.5) * cs;
  return eyeSphere(side, u, e.low + (e.up - e.low) * m, FC.RE + 0.0003 + 0.00055 * Math.sin(Math.PI * w) * Math.sin(Math.PI * x) * cs, out);
}

/**
 * A lash's point: p a lid's edge point (lidPoint's, its normal in p[3..5]), moved along the lash to t (0 its
 * root .. 1 its tip): out from the lid and curling up (the upper lid's) or down (the lower's); longest
 * mid-lid. show 0 (the face's level under 2: uFG.w) folds every lash to its root.
 */
/** A lash's own length (0.75..1.25), from its u: the same hash as the shader's. */
const lashLen = (u) => {
  const x = Math.sin(Math.fround(u * 91.7)) * 437.5;
  return 0.75 + 0.5 * (x - Math.floor(x));
};
export function lashAt(p, upper, u, t, show, X = null) {
  // (the face's sculpt, slot 13: the lashes' length and curl, FEAT-233)
  const s = upper ? 1 : -1, L = (upper ? FC.LASH[0] : FC.LASH[1]) * (1 - 0.55 * u * u) * show * lashLen(u) * (1 + 0.45 * (X?.[52] ?? 0));
  let dx = p[3], dy = p[4] + 0.3 * s, dz = p[5];
  const k = 1 / Math.hypot(dx, dy, dz);
  const c = (upper ? 0.0034 : 0.0012) * (1 + 0.8 * (X?.[53] ?? 0)) * t * t * show;
  p[0] += dx * k * L * t + p[3] * 0.0003;
  p[1] += dy * k * L * t + p[4] * 0.0003 + s * c;
  p[2] += dz * k * L * t + p[5] * 0.0003;
  return p;
}

/**
 * Where a head's vertex goes for a pose: h its place at rest (head-local), id its material id, uv
 * its aUV; pose { A, B, G } (each four numbers; T, R the tongue's and lips'; TE, TP the teeth's uniforms: faceTeeth.js).
 * The vertex shader's maths (FACE_VERT), for the tests.
 */
export function deformHead(h, id, uv, pose, out = [], X = null) {
  const A = pose.A, B = pose.B, G = pose.G;
  let x = h[0], y = h[1], z = h[2];
  const sx = x < 0 ? -1 : 1;
  if (id === FID.eye) {
    const ex = sx * FC.E[0];
    const qx = x - ex, qy = y - FC.E[1], qz = z - FC.E[2];
    const cp = Math.cos(G[1]), sp = Math.sin(G[1]), cy = Math.cos(G[0]), sy = Math.sin(G[0]);
    const y1 = qy * cp + qz * sp, z1 = -qy * sp + qz * cp;
    x = ex + qx * cy + z1 * sy;
    y = FC.E[1] + y1;
    z = FC.E[2] - qx * sy + z1 * cy;
  } else if (id === FID.lid) {
    const p = lidPartPoint(sx, uv[0], uv[1], sx > 0 ? A[1] : A[2], G[2], G[3], X, pose.L?.[2] ?? 0, []);
    x = p[0];
    y = p[1];
    z = p[2];
  } else if (id === 1 || id === 2 || id === FID.mouth || id === FID.teeth) {
    let w;
    if (id === 1 || id === 2) {
      const ax = Math.abs(x);
      const front = sstep(0.04, 0.06, z);
      const w0 = lipWeight(x, y);
      w = w0 * sstep(0, 0.04, z) * sstep(-0.14, -0.112, y);
      const gI = Math.exp(-(sq((ax - 0.016) / 0.012) + sq((y - 0.042) / 0.014))) * front;
      const gO = Math.exp(-(sq((ax - 0.045) / 0.014) + sq((y - 0.04) / 0.014))) * front;
      let dx = -sx * 0.002 * Math.max(-B[0], 0) * gI;
      let dy = 0.0045 * (B[0] * gI + B[1] * gO);
      let dz = 0;
      const yc = mouthY(FC.MW);
      const gC = Math.exp(-(sq(ax - FC.MW) + sq(y - yc)) / sq(0.012)) * front;
      const wd = A[3], pk = Math.max(-wd, 0);
      dx += sx * (0.0035 * wd + 0.0015 * Math.max(B[2], 0)) * gC;
      dz -= 0.002 * Math.max(wd, 0) * gC;
      dy += 0.004 * B[2] * gC;
      const gM = Math.exp(-(sq(x / 0.02) + sq((y - FC.MY) / 0.012))) * front;
      dz += 0.004 * pk * gM;
      dx -= x * 0.25 * pk * gM;
      const gU = Math.exp(-(sq(x / 0.018) + sq((y - FC.MY - 0.006) / 0.008))) * front;
      dy += 0.0035 * B[3] * gU * (1 - w0);
      const lw = lipChannels(x, y, z, w0, pose.T, pose.R, _lc);
      if (lw !== null) (dx += _lc[0]), (dy += _lc[1]), (dz += _lc[2]), (w *= lw);
      x += dx;
      y += dy;
      z += dz;
    } else {
      w = uv[0];
      if (id === FID.teeth) {
        // (FEAT-233 T2: a tooth or a gum, its row's jaw weight, opened by the teeth's fade; the strip folded once they are in)
        const TE = pose.TE, sh = TE ? TE[TEETH_SHOW] : 0;
        if (isTeethPart(uv[0])) {
          w = teethRow(uv[1]);
          if (sh > 0) [x, y, z] = teethPartPoint(uv[0], uv[1], TE, pose.TP, _tp);
        } else if (sh > 0.999) {
          y = uv[0] > 0.5 ? FC.MY - 0.012 : FC.MY + 0.009;
          z = (uv[0] > 0.5 ? 0.086 : 0.0875) - 14 * x * x - 0.004;
        }
      }
      // (the teeth's size: each row from its root, sim/faceSculpt.js)
      if (id === FID.teeth && X) {
        const y0 = w > 0.5 ? FC.MY - 0.012 : FC.MY + 0.009;
        y = y0 + (y - y0) * (1 + 0.15 * X[26]);
        x *= 1 + 0.06 * X[26];
      }
    }
    if (id === FID.mouth && uv[1] > 2.5) {
      // (FEAT-233 T9: its set's shape, the motions' side and flicker; then T3's shapes)
      const S = pose.TE ? pose.TE.subarray(TONGUE_TE, TONGUE_TE + 8) : null;
      [x, y, z] = tongueShape([x, y, z], uv[0], uv[1], S, pose.R);
      w = tongueAt(x, uv[1], pose.T, _lc, S);
      x += _lc[0];
      y += _lc[1];
      z += _lc[2];
      y += tongueLift(z, pose.T);
    }
    const a = A[0] * FC.JAW * w;
    if (a !== 0) {
      const qy = y - FC.J[1], qz = z - FC.J[2], c = Math.cos(a), s = Math.sin(a);
      y = FC.J[1] + qy * c - qz * s;
      z = FC.J[2] + qy * s + qz * c;
    }
  }
  if (X) {
    // the eyes moved by the sculpt (eyeMove: the eyeballs, the lids and the painted eyes all of the way, the skin
    // round them less as it is further out), then the face's own shape (faceShape) from where it is at rest
    const E = eyeMove(h, id, X, _em);
    if (E) {
      if (id === FID.eye || id === FID.lid || id === 16) {
        const q0 = x - sx * FC.E[0], q1 = y - FC.E[1], q2 = z - FC.E[2];
        x = E.c[0] + E.s * (q0 * E.ca - q1 * E.sa);
        y = E.c[1] + E.s * (q0 * E.sa + q1 * E.ca);
        z = E.c[2] + E.s * q2;
      } else (x += E.d[0]), (y += E.d[1]), (z += E.d[2]);
    }
    const d = faceShape(h, id, X, _fd);
    x += d[0];
    y += d[1];
    z += d[2];
  }
  out[0] = x;
  out[1] = y;
  out[2] = z;
  return out;
}
const _em = { c: [0, 0, 0], d: [0, 0, 0], s: 1, ca: 1, sa: 0 }, _fd = [0, 0, 0], _lc = [0, 0, 0], _tp = [0, 0, 0];

/**
 * The lips' own channels (FEAT-233 T3) at a skin vertex (x, y, z at rest, head-local; w0 its lipWeight): the funnel
 * (forward, narrower, the lips apart in a ring), the press (both lips towards the line, thinner, a little back), each
 * lip rolled in (towards the line and back over the teeth; the lower one a little up, to the upper teeth). T, R the
 * pose's (null: none). → its move in d, and the factor on its jaw weight (the lower lip kept up by the press and the
 * roll: mouthClose), or null when no channel is on (nothing moved).
 */
export function lipChannels(x, y, z, w0, T, R, d = [0, 0, 0]) {
  const fn = T?.[2] ?? 0, pr = T?.[3] ?? 0, ru = R?.[0] ?? 0, rl = R?.[1] ?? 0;
  if (fn + pr + ru + rl <= 0) return null;
  const gL = Math.exp(-(sq(x / 0.022) + sq((y - FC.MY) / 0.011))) * sstep(0.07, 0.085, z);
  const dl = y - mouthY(x), sg = 1 - 2 * w0, rr = ru * (1 - w0) + rl * w0;
  d[0] = -x * 0.22 * fn * gL;
  d[1] = (0.0022 * fn * sg - dl * Math.min(0.8, 0.4 * pr + 0.5 * rr) + 0.0015 * rl * w0) * gL;
  d[2] = (0.005 * fn - 0.001 * pr - 0.0035 * rr) * gL;
  return 1 - Math.min(1, pr + 0.6 * rl) * gL * w0;
}

/**
 * The tongue's shapes (FEAT-233 T3) at a vertex of it: x across at rest, ty its aUV.y (3 + v its top, 5 + v its
 * underside; v 0 its root .. 1 its tip); T the pose's (tongueUp, tongueOut -1 back .. 1 out). Up: the tip raised and a
 * little forward to the ridge behind the upper teeth, the middle arched. Out: the whole forward, its front raised over
 * the lower teeth and narrower. Back: drawn back, its back bunched up to the soft palate, the tip dropped. → its move
 * in d, and its jaw weight (1; the tip let go of the jaw as it rises).
 */
export function tongueAt(x, ty, T, d = [0, 0, 0], S = null) {
  const v = ty > 4.5 ? ty - 5 : ty - 3, up = T?.[0] ?? 0, o = T?.[1] ?? 0, op = Math.max(o, 0), bk = Math.max(-o, 0);
  // (FEAT-233 T9: a longer tongue's set reaches further out, the rest of its length (S[0]: length − 1) out with tongueOut)
  const tl = Math.max(S?.[0] ?? 0, 0);
  d[0] = -x * 0.3 * Math.min(op, 1) * v;
  d[1] = up * (0.011 * v * v + 0.002 * Math.sin(Math.PI * v)) * (1 + tl * op) + op * 0.006 * v + bk * (0.006 * Math.exp(-sq((v - 0.35) / 0.3)) - 0.002 * v);
  d[2] = up * 0.003 * v * v + op * (0.012 + 0.016 * v) - bk * 0.008 * (0.4 + 0.6 * v) + tl * FC.TL * v * Math.min(op, 1);
  return 1 - Math.max(up, 0) * 0.85 * sstep(0.35, 1, v);
}

/**
 * The tongue set's shape at a tongue vertex at rest (FEAT-233 T9; people/body/tongueSet.js packTongue: S its 8 numbers, all 0 a
 * human's, as the shader's uTE[36..37]): its width and thickness, its tip (pointed: narrowed; forked: split back from the
 * tip by the fork's depth, the tines a little apart; club: a sticky bulb behind the tip); and the motions' own channels
 * (R[2] the tip to his left +, a lick's sweep; R[3] a forked tip's flicker: the tines apart, the tip up). p its place
 * ([x, y, z] head-local), u across it (aUV.x), ty its aUV.y. → p moved (the shader's FACE_VERT, for the tests).
 */
export function tongueShape(p, u, ty, S, R, out = p) {
  const v = ty > 4.5 ? ty - 5 : ty - 3;
  let [x, y, z] = p;
  const s3 = S?.[3] ?? 0, tip = Math.floor(s3 + 1e-4), fork = Math.max(s3 - tip, 0.01);
  if (S && (S[0] || S[1] || S[2] || S[3])) {
    const yc = FC.MY - FC.TY + 0.001 * v;
    x *= 1 + S[1];
    y = yc + (y - yc) * (1 + S[2]);
    if (tip === 1) (x *= 1 - 0.55 * sstep(0.45, 1, v)), (z += 0.002 * sstep(0.6, 1, v) * (1 - u * u));
    else if (tip === 2) {
      const g = sstep(1 - fork, 1, v);
      z -= fork * FC.TL * g * (1 - sstep(0, 0.6, Math.abs(u)));
      x *= 1 + 0.25 * g;
    } else if (tip === 3) {
      const k = 1 + 1.3 * Math.exp(-sq((v - 0.85) / 0.12));
      x *= k;
      y = yc + (y - yc) * k;
    }
  }
  const side = R?.[2] ?? 0, fl = R?.[3] ?? 0;
  if (side !== 0 || fl !== 0) {
    const g = tip === 2 ? sstep(1 - fork, 1, v) : sstep(0.7, 1, v);
    x += side * 0.012 * v * v + Math.sign(u) * fl * 0.004 * g;
    y += fl * 0.003 * v * v;
  }
  out[0] = x;
  out[1] = y;
  out[2] = z;
  return out;
}

/**
 * The eyes as sculpted (sim/faceSculpt.js: size, spacing, height, tilt): about each eye's middle, its
 * new middle c, scale s, turn (ca, sa about z, the outer corner up); for a vertex of the skin, d: how
 * far it goes with them (all of the way in the pit, none 3.4 cm out). r its place at rest. null: unmoved.
 */
export function eyeMove(r, id, X, o = { c: [0, 0, 0], d: [0, 0, 0] }) {
  if (!X || (X[8] === 0 && X[9] === 0 && X[10] === 0 && X[11] === 0)) return null;
  const sx = r[0] < 0 ? -1 : 1, ex = sx * FC.E[0];
  o.c[0] = ex + sx * 0.003 * X[9];
  o.c[1] = FC.E[1] + 0.003 * X[10];
  o.c[2] = FC.E[2];
  o.s = 1 + EYE_SCALE * X[8];
  const a = sx * 0.18 * X[11];
  o.ca = Math.cos(a);
  o.sa = Math.sin(a);
  if (id === FID.eye || id === FID.lid || id === 16) return o;
  const q0 = r[0] - ex, q1 = r[1] - FC.E[1], q2 = r[2] - FC.E[2];
  const w = (1 - sstep(0.016, 0.034, Math.hypot(q0, q1, q2))) * sstep(0.035, 0.045, r[2]);
  o.d[0] = w * (o.c[0] + o.s * (q0 * o.ca - q1 * o.sa) - r[0]);
  o.d[1] = w * (o.c[1] + o.s * (q0 * o.sa + q1 * o.ca) - r[1]);
  o.d[2] = w * (o.c[2] + o.s * q2 - r[2]);
  return o;
}

/**
 * The face's own shape (sim/faceSculpt.js uFX, X): how far a head's vertex moves from where it is at
 * rest (r, head-local; id its material's), by smooth fields round each feature: the mouth's width, the
 * lips' fullness, the cupid's bow, the corners; the nose's length, width, bridge and tip; the
 * cheekbones, the jaw, the chin, the ears, the forehead, the face's width; a hood over the lid and a
 * monolid's fold; the woman's head's softer brow ridge, rounder jaw and narrower chin (X[39]). The
 * vertex shader's maths (FACE_SHAPE_GLSL); the hair's shells are moved by it too (hairGroom.js).
 */
export function faceShape(r, id, X, d = [0, 0, 0]) {
  d[0] = d[1] = d[2] = 0;
  if (!X) return d;
  const x = r[0], y = r[1], z = r[2], ax = Math.abs(x), sx = x < 0 ? -1 : 1;
  const front = sstep(0.04, 0.06, z);
  const lipK = id === FID.mouth || id === FID.teeth ? 0 : 1, eyeK = id === FID.eye || id === FID.lid ? 0 : 1;
  // the mouth: its width; the lips' fullness (forward and away from the line), the bow, the corners
  d[0] += x * 0.18 * X[16] * Math.exp(-(x * x / 0.0009 + sq(y - FC.MY) / 0.00016)) * front;
  // (at the mouth's line both lips alike, so a shut mouth stays shut: their mean forward, none apart)
  const ml = mouthY(x), upS = y >= ml ? 1 : 0, zl = sstep(0.07, 0.085, z) * lipK, lk = sstep(0, 0.003, Math.abs(y - ml));
  const gU = (yy) => 0.0022 * X[17] * Math.exp(-(x * x / 0.00045 + sq(yy + 0.0497) / 0.000036));
  const gL = (yy) => 0.0026 * X[18] * Math.exp(-(x * x / 0.0004 + sq(yy + 0.0575) / 0.00005));
  const own = upS ? gU(y) : gL(y), mean = 0.5 * (gU(ml) + gL(ml));
  d[2] += (mean + (own - mean) * lk) * zl;
  d[1] += (upS ? (0.001 / 0.0022) * own : -(0.0014 / 0.0026) * own) * lk * zl;
  d[1] += 0.0011 * X[19] * (Math.exp(-sq((ax - 0.0055) / 0.0035)) - 0.7 * Math.exp(-sq(x / 0.0025))) * Math.exp(-sq((y + 0.046) / 0.004)) * zl * upS * lk;
  d[1] += 0.0022 * X[24] * Math.exp(-(sq(ax - FC.MW) + sq(y - mouthY(FC.MW))) / 0.000144) * front * lipK;
  // the nose
  const gTip = Math.exp(-(x * x / 0.00018 + sq(y + 0.016) / 0.00012)) * sstep(0.08, 0.095, z);
  const gBr = Math.exp(-(x * x / 0.00006 + sq(y - 0.012) / 0.00035)) * sstep(0.078, 0.09, z);
  d[1] += -0.005 * X[40] * (gTip + 0.4 * gBr) + 0.0015 * X[43] * gTip;
  d[0] += x * 0.35 * X[41] * Math.exp(-(x * x / 0.0004 + sq(y + 0.016) / 0.00008)) * sstep(0.075, 0.09, z);
  d[2] += 0.0035 * X[42] * gBr + 0.004 * X[43] * gTip;
  // the cheekbones, the jaw, the chin
  const gCh = Math.exp(-(sq(ax - 0.05) / 0.0003 + sq(y + 0.004) / 0.00025)) * sstep(0.02, 0.05, z) * X[44];
  d[0] += sx * 0.0025 * gCh;
  d[1] += 0.0007 * gCh;
  d[2] += 0.0037 * gCh;
  d[0] += x * 0.12 * X[45] * Math.exp(-sq(y + 0.075) / 0.0012) * sstep(-0.02, 0.03, z) * sstep(-0.14, -0.11, y);
  const gCn = Math.exp(-(x * x + sq(y + 0.092)) / 0.0006) * sstep(0.02, 0.05, z);
  d[2] += 0.007 * X[46] * gCn;
  d[1] -= 0.005 * X[46] * gCn;
  // the ears: their size about their root, out from the head
  const gE = Math.exp(-(sq(ax - 0.085) / 0.0002 + sq(y - 0.004) / 0.0012 + sq(z + 0.014) / 0.0005));
  d[0] += sx * (0.18 * X[47] * (ax - 0.075) + 0.008 * X[48] * sstep(0.074, 0.09, ax)) * gE;
  d[1] += 0.18 * X[47] * (y - 0.004) * gE;
  d[2] += 0.18 * X[47] * (z + 0.014) * gE;
  // the forehead, the face's width (below the hairline, not the neck)
  d[2] += 0.004 * X[49] * Math.exp(-(x * x / 0.0025 + sq(y - 0.055) / 0.00025)) * sstep(0.03, 0.07, z);
  d[0] += x * 0.07 * X[50] * (1 - sstep(0.02, 0.06, y)) * sstep(-0.13, -0.1, y) * sstep(-0.03, 0.03, z);
  // a hood: the skin over the upper lid down over it; a monolid's fold over the inner corner
  const gH = Math.exp(-(sq(ax - 0.033) / 0.0002 + sq(y - 0.029) / 0.00004)) * sstep(0.06, 0.075, z) * eyeK * X[14];
  d[1] -= 0.0025 * gH;
  d[2] += 0.001 * gH;
  d[0] += sx * 0.0015 * X[15] * Math.exp(-(sq(ax - 0.017) / 0.00003 + sq(y - 0.018) / 0.00004)) * front * eyeK;
  // the woman's head: the brow ridge in, the jaw's angle in, the chin narrower
  const fm = X[39];
  if (fm) {
    d[2] -= 0.0028 * fm * Math.exp(-(sq(ax - 0.03) / 0.0006 + sq(y - 0.037) / 0.00008)) * sstep(0.06, 0.08, z);
    d[0] -= x * 0.15 * fm * gCn;
    d[0] -= sx * 0.004 * fm * Math.exp(-(sq(ax - 0.055) / 0.0003 + sq(y + 0.08) / 0.0004)) * sstep(-0.03, 0.02, z);
  }
  return d;
}

const f = (v) => {
  const s = v.toFixed(7).replace(/0+$/, '');
  return s.endsWith('.') ? s + '0' : s;
};
/**
 * The same in GLSL: after three's beginnormal_vertex (objectNormal), with the head's frame (HO, HX,
 * HY, HZ: garment.js) and aId, aUV, aG. Leaves fP (the vertex in the figure's space) and the
 * normal turned with it; `fH` its place at rest in the head (for the face's own shape after it).
 */
export const FACE_VERT = `
vec3 fP=position;vec3 fH=vec3(0.);bool fHead=aG.x>2.5&&aG.x<3.5,fIct=aG.x>3.1&&aG.x<3.5;
if(fHead){int fid=int(aId+.5);vec3 fq=position-HO;vec3 h=vec3(dot(fq,HX),dot(fq,HY),dot(fq,HZ));fH=h;
 vec3 fn=vec3(dot(objectNormal,HX),dot(objectNormal,HY),dot(objectNormal,HZ));float fsx=h.x<0.?-1.:1.;
 const vec3 FE=vec3(${f(FC.E[0])},${f(FC.E[1])},${f(FC.E[2])});const vec3 FJ=vec3(${f(FC.J[0])},${f(FC.J[1])},${f(FC.J[2])});
 // (FEAT-348: each eye its own aim over the gaze, uEyA his left xy, his right zw: the vergence, a lazy eye; operator/eyeShade.js)
 if(fid==${FID.eye}){vec3 e=vec3(fsx*FE.x,FE.yz);vec3 q=h-e;vec2 eg=uFG.xy+(fsx>0.?uEyA.xy:uEyA.zw);float cp=cos(eg.y),sp=sin(eg.y),cy=cos(eg.x),sy=sin(eg.x);
  float y1=q.y*cp+q.z*sp,z1=-q.y*sp+q.z*cp;h=e+vec3(q.x*cy+z1*sy,y1,-q.x*sy+z1*cy);
  y1=fn.y*cp+fn.z*sp;z1=-fn.y*sp+fn.z*cp;fn=vec3(fn.x*cy+z1*sy,y1,-fn.x*sy+z1*cy);}
${NF0} else if(fid==${FID.lid}){float yv=aUV.y;int pk=yv<3.5?0:yv<7.5?1:yv<11.5?2:yv<13.5?3:4;float u=aUV.x;bool ly=u>2.;if(ly)u-=4.;
  bool up=pk==0?yv<1.5:pk==1?yv<5.5:pk==2?yv<9.5:false;float v=pk==0?(up?yv:yv-2.):0.;float lid=fsx>0.?uFA.y:uFA.z;float cs=uFG.w>1.5?1.:0.;
  if(pk==4)u=-.99+${f(FC.CAR_U)}*aUV.x*cs;
  float k=1.-u*u,c=${f(FC.TILT)}*u;float low=c-${f(FC.AL)}*(1.+.3*uFX[3].y)*k*(1.-.6*uFG.z);
  float open=c+${f(FC.AU)}*(1.+.35*uFX[3].x)*k;float edge=lid>=0.?mix(open,low-.03*k,min(lid,1.)):open-lid*${f(FC.WIDE)}*k;
  float phi=up?mix(edge,${f(FC.ROOT_U)},v):mix(low,${f(FC.ROOT_L)},v);float rr=(up?${f(FC.RLU)}+.0008*uFX[3].w*sin(3.14159265*v):${f(FC.RLL)})+${f(FC.FLARE)}*v*v;
  if(pk==3){float s=(yv-12.)*cs;phi+=.03*s*(.3+.7*k)*(1.+1.2*uFL.z);rr=mix(${f(FC.RLL)},${f(FC.RE + 0.00015)},s);}
  else if(pk==4){float w=yv-14.;phi=mix(low,edge,.5+(.1+.8*w-.5)*cs);rr=${f(FC.RE + 0.0003)}+.00055*sin(3.14159265*w)*sin(3.14159265*aUV.x)*cs;}
  float th=u*${f(FC.TH)};fn=vec3(fsx*sin(th)*cos(phi),sin(phi),cos(th)*cos(phi));
  h=vec3(fsx*FE.x,FE.yz)+fn*rr;
  if(pk==1){float t=yv-(up?4.:6.),s=up?1.:-1.,sw=uFG.w>1.5?0.:uFG.w;float L=(up?${f(FC.LASH[0])}:${f(FC.LASH[1])})*(1.-.55*u*u)*sw*(.75+.5*fract(sin(u*91.7)*437.5))*(1.+.45*uFX[13].x);
   h+=normalize(fn+vec3(0.,.3*s,0.))*L*t+fn*.0003+vec3(0.,s*(up?.0034:.0012)*(1.+.8*uFX[13].y)*t*t*sw,0.);}
  else if(pk==2){float t=yv-(up?8.:10.),s=up?1.:-1.;float L=(up?${f(FC.LASH[0])}:${f(FC.LASH[1])})*(1.-.55*u*u)*cs*(1.+.45*uFX[13].x)*${f(FC.CARD_LEN)}*(ly?.85:1.);
   h+=normalize(fn+vec3(0.,(ly?.5:.25)*s,0.))*L*t+fn*.0003+vec3(0.,s*(up?.0034:.0012)*(1.+.8*uFX[13].y)*t*t*cs,0.);}}${NF1}
${NF0} else if(fid==1||fid==2||fid==${FID.mouth}||fid==${FID.teeth}){float w;
  if(fid<3&&fIct)w=0.;else if(fid<3){float ax=abs(h.x);float front=smoothstep(.04,.06,h.z);
   float s=.03*clamp((ax-${f(FC.MW)})/.02,0.,1.)+1e-6;float ym=${f(FC.MY)}-${f(FC.MC)}*(1.-cos(${f(FC.MK)}*h.x));
   float tt=smoothstep(.55,1.,ax/${f(FC.MW)})*(1.-smoothstep(${f(FC.MW)},${f(FC.MW + 0.012)},ax));
   float w0=.35*tt+(1.-tt)*(1.-smoothstep(ym-s,ym+s,h.y));w=w0*smoothstep(0.,.04,h.z)*smoothstep(-.14,-.112,h.y);
   float gI=exp(-(sq((ax-.016)/.012)+sq((h.y-.042)/.014)))*front;float gO=exp(-(sq((ax-.045)/.014)+sq((h.y-.04)/.014)))*front;
   vec3 d=vec3(-fsx*.002*max(-uFB.x,0.)*gI,.0045*(uFB.x*gI+uFB.y*gO),0.);
   float gC=exp(-(sq(ax-${f(FC.MW)})+sq(h.y-(${f(mouthY(FC.MW))})))/.000144)*front;float wd=uFA.w,pk=max(-wd,0.);
   d.x+=fsx*(.0035*wd+.0015*max(uFB.z,0.))*gC;d.z-=.002*max(wd,0.)*gC;d.y+=.004*uFB.z*gC;
   float gM=exp(-(sq(h.x/.02)+sq((h.y-(${f(FC.MY)}))/.012)))*front;d.z+=.004*pk*gM;d.x-=h.x*.25*pk*gM;
   float gU=exp(-(sq(h.x/.018)+sq((h.y-(${f(FC.MY + 0.006)}))/.008)))*front;d.y+=.0035*uFB.w*gU*(1.-w0);
   if(uFT.z+uFT.w+uFR.x+uFR.y>0.){float gL=exp(-(sq(h.x/.022)+sq((h.y-(${f(FC.MY)}))/.011)))*smoothstep(.07,.085,h.z);float dl=h.y-ym,sg=1.-2.*w0,rr=uFR.x*(1.-w0)+uFR.y*w0;
    d+=vec3(-h.x*.22*uFT.z,.0022*uFT.z*sg-dl*min(.8,.4*uFT.w+.5*rr)+.0015*uFR.y*w0,.005*uFT.z-.001*uFT.w-.0035*rr)*gL;w*=1.-min(1.,uFT.w+.6*uFR.y)*gL*w0;}
   h+=d;}
  else{if(fid==${FID.teeth}){${TEETH_VERT}}else w=aUV.x;if(fid==${FID.teeth}){float y0=w>.5?${f(FC.MY - 0.012)}:${f(FC.MY + 0.009)};h.y=y0+(h.y-y0)*(1.+.15*uFX[6].z);h.x*=1.+.06*uFX[6].z;}}
  if(fid==${FID.mouth}&&aUV.y>2.5&&!fIct){float tv=aUV.y>4.5?aUV.y-5.:aUV.y-3.,op=max(uFT.y,0.),bk=max(-uFT.y,0.);
   vec4 TS=uTE[36];float tl=max(TS.x,0.),tp=floor(TS.w+1e-4),fk=max(TS.w-tp,.01);
   if(TS!=vec4(0.)){float yc=${f(FC.MY - FC.TY)}+.001*tv;h.x*=1.+TS.y;h.y=yc+(h.y-yc)*(1.+TS.z);
    if(tp==1.){h.x*=1.-.55*smoothstep(.45,1.,tv);h.z+=.002*smoothstep(.6,1.,tv)*(1.-aUV.x*aUV.x);}
    else if(tp==2.){float g=smoothstep(1.-fk,1.,tv);h.z-=fk*${f(FC.TL)}*g*(1.-smoothstep(0.,.6,abs(aUV.x)));h.x*=1.+.25*g;}
    else if(tp==3.){float k=1.+1.3*exp(-sq((tv-.85)/.12));h.x*=k;h.y=yc+(h.y-yc)*k;}}
   if(uFR.z!=0.||uFR.w!=0.){float g=tp==2.?smoothstep(1.-fk,1.,tv):smoothstep(.7,1.,tv);h.x+=uFR.z*.012*tv*tv+sign(aUV.x)*uFR.w*.004*g;h.y+=uFR.w*.003*tv*tv;}
   h+=vec3(-h.x*.3*min(op,1.)*tv,uFT.x*(.011*tv*tv+.002*sin(3.14159265*tv))*(1.+tl*op)+op*.006*tv+bk*(.006*exp(-sq((tv-.35)/.3))-.002*tv),uFT.x*.003*tv*tv+op*(.012+.016*tv)-bk*.008*(.4+.6*tv)+tl*${f(FC.TL)}*tv*min(op,1.));
   h.y+=min(op,1.)*${f(TONGUE_LIP.lift)}*smoothstep(${f(TONGUE_LIP.z0)},${f(TONGUE_LIP.z1)},h.z);
   w=1.-max(uFT.x,0.)*.85*smoothstep(.35,1.,tv);}
  float a=fIct?0.:uFA.x*${f(FC.JAW)}*w;float ca=cos(a),sa=sin(a);vec2 q=h.yz-FJ.yz;h.yz=FJ.yz+vec2(q.x*ca-q.y*sa,q.x*sa+q.y*ca);
  fn.yz=vec2(fn.y*ca-fn.z*sa,fn.y*sa+fn.z*ca);}${NF1}
 if(uFX[2]!=vec4(0.)){vec3 E0=vec3(fsx*FE.x,FE.yz);vec3 E1=E0+vec3(fsx*.003*uFX[2].y,.003*uFX[2].z,0.);float es=1.+${f(EYE_SCALE)}*uFX[2].x;float ea=fsx*.18*uFX[2].w;float ce=cos(ea),se=sin(ea);
  if(fid==${FID.eye}||fid==${FID.lid}||fid==16){vec3 q=h-E0;h=E1+es*vec3(q.x*ce-q.y*se,q.x*se+q.y*ce,q.z);fn=vec3(fn.x*ce-fn.y*se,fn.x*se+fn.y*ce,fn.z);}
  else{vec3 q=fH-E0;float ew=(1.-smoothstep(.016,.034,length(q)))*smoothstep(.035,.045,fH.z);h+=ew*(E1+es*vec3(q.x*ce-q.y*se,q.x*se+q.y*ce,q.z)-fH);}}
 FACE_SHAPE
 if(fid==${FID.mouth}||fid==${FID.teeth})fn=normalize(mix(fn,vec3(0.,0.,1.),${f(MOUTH_LIGHT.forward)}));
 fP=HO+HX*h.x+HY*h.y+HZ*h.z;objectNormal=HX*fn.x+HY*fn.y+HZ*fn.z;}
`;

/**
 * faceShape in GLSL (garment.js puts it in FACE_SHAPE): with r (the vertex at rest, head-local: fH),
 * fid, and the face's sculpt uFX; leaves the move in d2 (added to h after it).
 */
export const FACE_SHAPE_GLSL = `if(uFX[4]!=vec4(0.)||uFX[6].x!=0.||uFX[10]!=vec4(0.)||uFX[11]!=vec4(0.)||uFX[12]!=vec4(0.)||uFX[3].z+uFX[3].w+uFX[9].w>0.){
 float ax=abs(r.x),sx=r.x<0.?-1.:1.;float front=smoothstep(.04,.06,r.z);
 float lipK=(fid==${FID.mouth}||fid==${FID.teeth})?0.:1.,eyeK=(fid==${FID.eye}||fid==${FID.lid})?0.:1.;
 d2.x+=r.x*.18*uFX[4].x*exp(-(r.x*r.x/.0009+sq(r.y-(${f(FC.MY)}))/.00016))*front;
 float ml=${f(FC.MY)}-${f(FC.MC)}*(1.-cos(${f(FC.MK)}*r.x));float upS=r.y>=ml?1.:0.;float zl=smoothstep(.07,.085,r.z)*lipK,lk=smoothstep(0.,.003,abs(r.y-ml));
 float rx2=r.x*r.x;float gU=.0022*uFX[4].y*exp(-(rx2/.00045+sq(r.y+.0497)/.000036)),gL=.0026*uFX[4].z*exp(-(rx2/.0004+sq(r.y+.0575)/.00005));
 float own=upS>.5?gU:gL,mean=.5*(.0022*uFX[4].y*exp(-(rx2/.00045+sq(ml+.0497)/.000036))+.0026*uFX[4].z*exp(-(rx2/.0004+sq(ml+.0575)/.00005)));
 d2.z+=(mean+(own-mean)*lk)*zl;d2.y+=(upS>.5?.4545455*own:-.5384615*own)*lk*zl;
 d2.y+=.0011*uFX[4].w*(exp(-sq((ax-.0055)/.0035))-.7*exp(-sq(r.x/.0025)))*exp(-sq((r.y+.046)/.004))*zl*upS*lk;
 d2.y+=.0022*uFX[6].x*exp(-(sq(ax-${f(FC.MW)})+sq(r.y-(${f(mouthY(FC.MW))})))/.000144)*front*lipK;
 float gTip=exp(-(r.x*r.x/.00018+sq(r.y+.016)/.00012))*smoothstep(.08,.095,r.z),gBr=exp(-(r.x*r.x/.00006+sq(r.y-.012)/.00035))*smoothstep(.078,.09,r.z);
 d2.y+=-.005*uFX[10].x*(gTip+.4*gBr)+.0015*uFX[10].w*gTip;
 d2.x+=r.x*.35*uFX[10].y*exp(-(r.x*r.x/.0004+sq(r.y+.016)/.00008))*smoothstep(.075,.09,r.z);
 d2.z+=.0035*uFX[10].z*gBr+.004*uFX[10].w*gTip;
 float gCh=exp(-(sq(ax-.05)/.0003+sq(r.y+.004)/.00025))*smoothstep(.02,.05,r.z)*uFX[11].x;d2+=vec3(sx*.0025,.0007,.0037)*gCh;
 d2.x+=r.x*.12*uFX[11].y*exp(-sq(r.y+.075)/.0012)*smoothstep(-.02,.03,r.z)*smoothstep(-.14,-.11,r.y);
 float gCn=exp(-(r.x*r.x+sq(r.y+.092))/.0006)*smoothstep(.02,.05,r.z);d2.z+=.007*uFX[11].z*gCn;d2.y-=.005*uFX[11].z*gCn;
 float gE=exp(-(sq(ax-.085)/.0002+sq(r.y-.004)/.0012+sq(r.z+.014)/.0005));
 d2.x+=sx*(.18*uFX[11].w*(ax-.075)+.008*uFX[12].x*smoothstep(.074,.09,ax))*gE;d2.y+=.18*uFX[11].w*(r.y-.004)*gE;d2.z+=.18*uFX[11].w*(r.z+.014)*gE;
 d2.z+=.004*uFX[12].y*exp(-(r.x*r.x/.0025+sq(r.y-.055)/.00025))*smoothstep(.03,.07,r.z);
 d2.x+=r.x*.07*uFX[12].z*(1.-smoothstep(.02,.06,r.y))*smoothstep(-.13,-.1,r.y)*smoothstep(-.03,.03,r.z);
 float gH=exp(-(sq(ax-.033)/.0002+sq(r.y-.029)/.00004))*smoothstep(.06,.075,r.z)*eyeK*uFX[3].z;d2.y-=.0025*gH;d2.z+=.001*gH;
 d2.x+=sx*.0015*uFX[3].w*exp(-(sq(ax-.017)/.00003+sq(r.y-.018)/.00004))*front*eyeK;
 float fm=uFX[9].w;if(fm>0.){d2.z-=.0028*fm*exp(-(sq(ax-.03)/.0006+sq(r.y-.037)/.00008))*smoothstep(.06,.08,r.z);
  d2.x-=r.x*.15*fm*gCn;d2.x-=sx*.004*fm*exp(-(sq(ax-.055)/.0003+sq(r.y+.08)/.0004))*smoothstep(-.03,.02,r.z);}}`;

/* ================= the parts added to a sculpted head ================= */

/** A growing mesh over the sculpt's arrays. */
function grow(m) {
  const G = { pos: Array.from(m.pos), nrm: Array.from(m.nrm), id: Array.from(m.id), uv: Array.from(m.uv), ao: Array.from(m.ao), idx: Array.from(m.idx) };
  G.n = () => G.pos.length / 3;
  G.add = (p, n, id, u, v, ao) => {
    G.pos.push(p[0], p[1], p[2]);
    G.nrm.push(n[0], n[1], n[2]);
    G.id.push(id);
    G.uv.push(u, v);
    G.ao.push(ao);
    return G.n() - 1;
  };
  G.copy = (i) => G.add([G.pos[i * 3], G.pos[i * 3 + 1], G.pos[i * 3 + 2]], [G.nrm[i * 3], G.nrm[i * 3 + 1], G.nrm[i * 3 + 2]], G.id[i], G.uv[i * 2], G.uv[i * 2 + 1], G.ao[i]);
  /** A triangle, wound so that it faces along its vertices' normals. */
  G.tri = (a, b, c) => {
    const P = G.pos, N = G.nrm;
    const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
    const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
    const tx = uy * vz - uz * vy, ty = uz * vx - ux * vz, tz = ux * vy - uy * vx;
    const d = tx * (N[a * 3] + N[b * 3] + N[c * 3]) + ty * (N[a * 3 + 1] + N[b * 3 + 1] + N[c * 3 + 1]) + tz * (N[a * 3 + 2] + N[b * 3 + 2] + N[c * 3 + 2]);
    if (d < 0) G.idx.push(a, c, b);
    else G.idx.push(a, b, c);
  };
  /** A grid of nu × nv points (at(i, j) → a vertex's index) as triangles. */
  G.grid = (nu, nv, at) => {
    const I = [];
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) I.push(at(i, j));
    for (let j = 0; j < nv - 1; j++)
      for (let i = 0; i < nu - 1; i++) {
        const a = I[i + j * nu], b = I[i + 1 + j * nu], c = I[i + 1 + (j + 1) * nu], d = I[i + (j + 1) * nu];
        G.tri(a, b, c);
        G.tri(a, c, d);
      }
  };
  return G;
}

/** The eyeballs (a cap of a sphere each, its uv from its middle in its radii) and the lids. */
function addEyes(G, detail) {
  const NU = detail ? 17 : 11, NV = detail ? 7 : 5, NE = detail ? 12 : 8, NR = detail ? 7 : 5;
  for (const side of [-1, 1]) {
    const ex = side * FC.E[0];
    // the eyeball: rings out from its front (to 105° from straight ahead)
    const mid = G.add([ex, FC.E[1], FC.E[2] + FC.RE], [0, 0, 1], FID.eye, 0, 0, 0.9);
    let prev = null;
    for (let r = 1; r <= NR; r++) {
      const a = (r / NR) * 1.83, ring = [];
      for (let k = 0; k < NE * 2; k++) {
        const b = (k / (NE * 2)) * Math.PI * 2;
        const n = [Math.sin(a) * Math.cos(b), Math.sin(a) * Math.sin(b), Math.cos(a)];
        ring.push(G.add([ex + FC.RE * n[0], FC.E[1] + FC.RE * n[1], FC.E[2] + FC.RE * n[2]], n, FID.eye, n[0], n[1], 0.9 - 0.25 * (r / NR)));
      }
      for (let k = 0; k < ring.length; k++) {
        const k1 = (k + 1) % ring.length;
        if (prev) (G.tri(prev[k], ring[k], ring[k1]), G.tri(prev[k], ring[k1], prev[k1]));
        else G.tri(mid, ring[k], ring[k1]);
      }
      prev = ring;
    }
    // the lids: v closer together by their edges
    for (const upper of [true, false]) {
      const p = [];
      G.grid(NU, NV, (i, j) => {
        const u = -1 + (2 * i) / (NU - 1), v = Math.pow(j / (NV - 1), 1.6);
        lidPoint(side, u, v, upper, 0, 0, p);
        return G.add(p, [p[3], p[4], p[5]], FID.lid, u, upper ? v : 2 + v, 0.8 + 0.15 * (1 - v));
      });
    }
    // the lashes: a thin wedge each from the lid's edge (aUV.y 4 + t the upper's, 6 + t the lower's, t 0 its root
    // .. 1 its tip; aUV.x the lid's u), both faces; the vertex shader moves them with the lid (lashAt)
    for (const upper of [true, false]) {
      const n = FC.NLASH[upper ? 0 : 1], p = [];
      for (let k = 0; k < n; k++) {
        const r1 = ((Math.sin((k + 1) * 12.9898 + side * 78.233) * 43758.5453) % 1 + 1) % 1, r2 = ((Math.sin((k + 1) * 4.1414 + side * 9.17) * 24634.6345) % 1 + 1) % 1;
        const u = -0.88 + (1.82 * (k + 0.8 * r1)) / n, du = 0.005 + 0.004 * r2, lean = (r2 - 0.5) * 0.06 + 0.04 * u;
        const vs = [[u - du, 0], [u + du, 0], [u + lean, 1]].map(([u0, t]) => {
          const uu = Math.fround(u0); // (as the attribute keeps it: its lash's length a hash of it)
          lidPoint(side, uu, 0, upper, 0, 0, p);
          lashAt(p, upper, uu, t, 1);
          return G.add(p, [p[3], p[4], p[5]], FID.lid, uu, (upper ? 4 : 6) + t, 0.7);
        });
        G.idx.push(vs[0], vs[1], vs[2], vs[0], vs[2], vs[1]);
      }
    }
    addCloseEye(G, side);
  }
}

/**
 * The close eye's parts on one eye (FEAT-233 T4+T5; EYE_PART, lidPartPoint): the lash cards (CARD columns along each
 * lid's edge, CARD_T rows out, both faces; the upper lid's CARD_LAYERS deep), the tear line along the lower lid and the
 * caruncle in the inner corner. Laid where the rest pose (G[3] 1) has them: folded (no area, no shadow: the shadow pass
 * draws the sculpt as laid); the vertex shader opens them where G[3] is 2. Each triangle wound by the part as shown.
 */
function addCloseEye(G, side) {
  const p = [], q = [];
  const shown = new Map();
  const at = (x, y, ao) => {
    // (as the attribute keeps them: the shader's and deformHead's places from the same numbers)
    x = Math.fround(x);
    y = Math.fround(y);
    lidPartPoint(side, x, y, 0, 0, 1, null, 0, p);
    lidPartPoint(side, x, y, 0, 0, 2, null, 0, q);
    const i = G.add(p, [q[3], q[4], q[5]], FID.lid, x, y, ao);
    shown.set(i, q.slice(0, 3));
    return i;
  };
  // (a triangle wound to face along its normals as the part is shown: G.tri's test, on the shown places)
  const triShown = (a, b, c) => {
    const A = shown.get(a), B = shown.get(b), C = shown.get(c), N = G.nrm;
    const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
    const tx = uy * vz - uz * vy, ty = uz * vx - ux * vz, tz = ux * vy - uy * vx;
    const d = tx * (N[a * 3] + N[b * 3] + N[c * 3]) + ty * (N[a * 3 + 1] + N[b * 3 + 1] + N[c * 3 + 1]) + tz * (N[a * 3 + 2] + N[b * 3 + 2] + N[c * 3 + 2]);
    if (d < 0) G.idx.push(a, c, b);
    else G.idx.push(a, b, c);
  };
  const grid = (nu, nv, vert, both) => {
    const I = [];
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) I.push(vert(i, j));
    for (let j = 0; j < nv - 1; j++)
      for (let i = 0; i < nu - 1; i++) {
        const a = I[i + j * nu], b = I[i + 1 + j * nu], c = I[i + 1 + (j + 1) * nu], d = I[i + (j + 1) * nu];
        if (both) G.idx.push(a, b, c, a, c, d, a, c, b, a, d, c);
        else (triShown(a, b, c), triShown(a, c, d));
      }
  };
  // the lash cards: u across the lid's edge (its corners left bare, as the lashes thin out there)
  for (const upper of [true, false])
    for (let layer = 0; layer < (upper ? FC.CARD_LAYERS : 1); layer++) {
      const nu = FC.CARD[upper ? 0 : 1], u0 = upper ? -0.9 : -0.8, u1 = upper ? 0.95 : 0.9;
      grid(nu, FC.CARD_T, (i, j) => at(u0 + ((u1 - u0) * i) / (nu - 1) + layer * EYE_PART.layer, (upper ? EYE_PART.card : EYE_PART.cardLow) + j / (FC.CARD_T - 1), 0.7), true);
    }
  // the tear line, the caruncle
  grid(FC.TEAR_N, 2, (i, j) => at(-0.97 + (1.94 * i) / (FC.TEAR_N - 1), EYE_PART.tear + j, 0.75), false);
  grid(FC.CAR[0], FC.CAR[1], (i, j) => at(i / (FC.CAR[0] - 1), EYE_PART.car + j / (FC.CAR[1] - 1), 0.7), false);
}

/**
 * The skin cut along the mouth's line. The vertices nearest the line are laid on it (until no
 * edge crosses it), each doubled: the upper lip's copy a hair above, the lower lip's a hair below
 * (so jawWeight tells them apart); the cut's two ends stay whole. → the cut's edges [[a, b], ...]
 * as upper copies and `low` (upper copy → lower copy), or null when the mesh has no mouth there.
 */
export function cutMouth(G) {
  const P = G.pos, I = G.idx, nt = I.length / 3, I0 = I.slice();
  const inR = (i) => Math.abs(P[i * 3]) < FC.MW && P[i * 3 + 2] > 0.06 && Math.abs(P[i * 3 + 1] - FC.MY) < 0.014 && (G.id[i] === 1 || G.id[i] === 2) && G.nrm[i * 3 + 2] > 0.2;
  const F = new Map(); // vertex → its height over the line (0: on it)
  const fOf = (i) => {
    let v = F.get(i);
    if (v === undefined) F.set(i, (v = inR(i) ? P[i * 3 + 1] - mouthY(P[i * 3]) : NaN));
    return v;
  };
  const tris = [];
  for (let t = 0; t < nt; t++) {
    const a = I[t * 3], b = I[t * 3 + 1], c = I[t * 3 + 2];
    if (!Number.isNaN(fOf(a)) && !Number.isNaN(fOf(b)) && !Number.isNaN(fOf(c)) && Math.min(Math.abs(fOf(a)), Math.abs(fOf(b)), Math.abs(fOf(c))) < 0.008) tris.push(t);
  }
  if (tris.length < 8) return null;
  const snap = (i) => {
    P[i * 3 + 1] = mouthY(P[i * 3]);
    F.set(i, 0);
  };
  for (let pass = 0, again = true; again && pass < 12; pass++) {
    again = false;
    for (const t of tris)
      for (let e = 0; e < 3; e++) {
        const a = I[t * 3 + e], b = I[t * 3 + ((e + 1) % 3)];
        const fa = F.get(a), fb = F.get(b);
        if (fa * fb < 0) {
          snap(Math.abs(fa) <= Math.abs(fb) ? a : b);
          again = true;
        }
      }
  }
  // each triangle above or below the line; a vertex on it with triangles of both is doubled (but
  // the line's two ends: whole)
  const side = new Map();
  const touch = new Map(); // a vertex on the line → 1 above, 2 below, 3 both
  for (const t of tris) {
    const s = F.get(I[t * 3]) + F.get(I[t * 3 + 1]) + F.get(I[t * 3 + 2]);
    side.set(t, s >= 0 ? 1 : -1);
    for (let e = 0; e < 3; e++) {
      const a = I[t * 3 + e];
      if (F.get(a) === 0) touch.set(a, (touch.get(a) ?? 0) | (s >= 0 ? 1 : 2));
    }
  }
  const on = [...touch.keys()].filter((v) => touch.get(v) === 3).sort((a, b) => P[a * 3] - P[b * 3]);
  if (on.length < 5) return null;
  const ends = new Set([on[0], on.at(-1)]);
  // (one on the line with triangles of one side only: that side's, a hair off the line as the copies are)
  for (const [v, s] of touch) if (s !== 3) P[v * 3 + 1] += s === 1 ? FC.NUDGE : -FC.NUDGE;
  const low = new Map();
  for (const v of on) {
    if (ends.has(v)) continue;
    const c = G.copy(v);
    low.set(v, c);
    G.pos[v * 3 + 1] += FC.NUDGE;
    G.pos[c * 3 + 1] -= FC.NUDGE;
  }
  for (const t of tris) {
    if (side.get(t) > 0) continue;
    for (let e = 0; e < 3; e++) {
      const c = low.get(I[t * 3 + e]);
      if (c !== undefined) G.idx[t * 3 + e] = c;
    }
  }
  // (triangles below the line that were not among `tris` but touch a doubled vertex: theirs the lower copy too)
  const seen = new Set(tris);
  for (let t = 0; t < nt; t++) {
    if (seen.has(t)) continue;
    for (let e = 0; e < 3; e++) {
      const v = G.idx[t * 3 + e];
      if (!low.has(v)) continue;
      const a = G.idx[t * 3], b = G.idx[t * 3 + 1], c = G.idx[t * 3 + 2];
      const cy = (G.pos[a * 3 + 1] + G.pos[b * 3 + 1] + G.pos[c * 3 + 1]) / 3, cx = (G.pos[a * 3] + G.pos[b * 3] + G.pos[c * 3]) / 3;
      if (cy < mouthY(cx)) G.idx[t * 3 + e] = low.get(v);
    }
  }
  // each lip's edge: the edges on the line of the triangles above it, and of those below
  const up = [], dn = [];
  for (const t of tris)
    for (let e = 0; e < 3; e++) {
      const a = G.idx[t * 3 + e], b = G.idx[t * 3 + ((e + 1) % 3)];
      const oa = F.get(I0[t * 3 + e]) === 0 && touch.get(I0[t * 3 + e]) === 3, ob = F.get(I0[t * 3 + ((e + 1) % 3)]) === 0 && touch.get(I0[t * 3 + ((e + 1) % 3)]) === 3;
      if (oa && ob) (side.get(t) > 0 ? up : dn).push([a, b]);
    }
  return { up, dn, n: on.length };
}

/** The mouth's inside's occlusion (its vertices' aAO) by its depth at rest: darker towards the back. */
export const MOUTH_AO = { back: 0.3, front: 0.8, z: [0.062, 0.088] };
export const mouthAO = (z) => MOUTH_AO.back + (MOUTH_AO.front - MOUTH_AO.back) * sstep(MOUTH_AO.z[0], MOUTH_AO.z[1], z);

/** The lips' rims (the cut's edges turned in), the mouth's inside and the teeth. */
function addMouth(G, C, detail) {
  // the rims: each lip's edge again, 4 mm in and a little away from the line. The cut's two ends (each
  // lip's edges meet there) one inner point for both rims: the corner sealed (two of them left a gap there,
  // through it the head's inside: a black pit at each corner)
  const upV = new Set(C.up.flat()), corner = new Map();
  for (const v of C.dn.flat()) if (upV.has(v) && !corner.has(v)) corner.set(v, G.add([G.pos[v * 3], G.pos[v * 3 + 1], G.pos[v * 3 + 2] - 0.0035], [0, 0, 1], G.id[v], 2, G.uv[v * 2 + 1], 0.4));
  for (const lower of [false, true]) {
    const inner = new Map(corner);
    const at = (v) => {
      if (!inner.has(v)) {
        const i = G.add([G.pos[v * 3], G.pos[v * 3 + 1] + (lower ? -0.0012 : 0.0012), G.pos[v * 3 + 2] - 0.0045], [0, lower ? 1 : -1, 0.2], G.id[v], 2, G.uv[v * 2 + 1], 0.45);
        inner.set(v, i);
      }
      return [v, inner.get(v)];
    };
    for (const [a, b] of lower ? C.dn : C.up) {
      const [a0, a1] = at(a), [b0, b1] = at(b);
      // (wound by the rim's own facing: down for the upper lip's, up for the lower lip's)
      const P = G.pos;
      const ux = P[b0 * 3] - P[a0 * 3], uz = P[b0 * 3 + 2] - P[a0 * 3 + 2], vx = P[a1 * 3] - P[a0 * 3], vz = P[a1 * 3 + 2] - P[a0 * 3 + 2];
      const ty = uz * vx - ux * vz;
      if (ty > 0 === lower) G.idx.push(a0, b0, b1, a0, b1, a1);
      else G.idx.push(a0, b1, b0, a0, a1, b1);
    }
  }
  // the inside: half an ellipsoid open to the front, its rim just behind the lips; its floor the jaw's
  const NA = detail ? 13 : 9, NB = detail ? 9 : 7;
  const zr = (x) => 0.0905 - 8 * x * x;
  G.grid(NA, NB, (i, j) => {
    const a = (-1 + (2 * i) / (NA - 1)) * 1.5, bq = -1 + (2 * j) / (NB - 1), b = bq * 1.5;
    const x = 0.029 * Math.sin(a) * Math.cos(b);
    const n = [-Math.sin(a) * Math.cos(b), -Math.sin(b), Math.cos(a) * Math.cos(b)];
    // (its occlusion by depth: 0.3 at the back, 0.8 at the front by the lips, MOUTH_AO; FEAT-233 T2's browser check: 0.3 all over
    // left the light from the sky (which the occlusion scales) none, a black hole)
    const z = zr(x) - 0.03 * Math.cos(a) * Math.cos(b);
    return G.add([x, FC.MY - 0.002 + 0.011 * Math.sin(b), z], n, FID.mouth, sstep(0.3, -0.3, bq), bq, mouthAO(z));
  });
  // the teeth: an arc's front and its biting edge; the upper row the skull's, the lower the jaw's
  const NT = detail ? 19 : 11;
  for (const lower of [false, true]) {
    const R = lower ? 0.0172 : 0.0185, zt = (x) => (lower ? 0.086 : 0.0875) - 14 * x * x;
    const y0 = lower ? FC.MY - 0.012 : FC.MY + 0.009, y1 = lower ? FC.MY - 0.0032 : FC.MY - 0.0022;
    const col = (i) => {
      const a = -1 + (2 * i) / (NT - 1), x = R * Math.sin(a * 1.35);
      return [a, x, zt(x), [Math.sin(a * 1.1), 0, Math.cos(a * 1.1)]];
    };
    G.grid(NT, 2, (i, j) => {
      const [a, x, z, n] = col(i);
      return G.add([x, j ? y1 : y0, z], n, FID.teeth, lower ? 1 : 0, a, 0.75);
    });
    G.grid(NT, 2, (i, j) => {
      const [a, x, z] = col(i);
      return G.add([x, y1, z - (j ? 0.004 : 0)], [0, lower ? 1 : -1, 0], FID.teeth, lower ? 1 : 0, a, 0.6);
    });
  }
}

/**
 * The tongue at rest (FEAT-233 T3): u across it -1..1, v its root (0, behind the inside's back wall) .. its tip (1, behind
 * the lower teeth, under their edge); its top (or underside) a lens across, both meeting along its sides and round its
 * tip; the tip rounded (its sides further back), narrower and thinner. → [x, y, z] head-local.
 */
export function tonguePoint(u, v, top, out = [0, 0, 0]) {
  const s = Math.sqrt(Math.max(0, 1 - u * u)) * Math.sqrt(Math.max(0, 1 - v ** 6)), T = FC.TT - 0.0025 * v;
  out[0] = u * FC.TW * (1 - 0.45 * v * v);
  out[1] = FC.MY - FC.TY + 0.001 * v + (top ? 0.5 : -0.35) * T * s;
  out[2] = FC.TZ + FC.TL * v - 0.006 * u * u * v * v;
  return out;
}
/** The tongue's mesh: a grid each for its top and its underside (aUV: u, 3 + v / 5 + v), id the mouth's inside's. */
function addTongue(G, detail) {
  const NU = detail ? 9 : 7, NV = detail ? 8 : 6, a = [], b = [], c = [];
  for (const top of [true, false])
    G.grid(NU, NV, (i, j) => {
      const u = -1 + (2 * i) / (NU - 1), v = j / (NV - 1), e = 1e-3;
      tonguePoint(u, v, top, a);
      // (its normal from the surface's own slopes, taken a hair inside its edges; out from the tongue)
      const uc = Math.max(-1 + 2 * e, Math.min(1 - 2 * e, u)), vc = Math.min(1 - 2 * e, v);
      tonguePoint(uc + e, vc, top, b);
      tonguePoint(uc - e, vc, top, c);
      const du = [b[0] - c[0], b[1] - c[1], b[2] - c[2]];
      tonguePoint(uc, vc + e, top, b);
      tonguePoint(uc, Math.max(0, vc - e), top, c);
      const dv = [b[0] - c[0], b[1] - c[1], b[2] - c[2]];
      let n = [du[1] * dv[2] - du[2] * dv[1], du[2] * dv[0] - du[0] * dv[2], du[0] * dv[1] - du[1] * dv[0]];
      if (n[0] * u + n[1] * (top ? 1 : -1) + n[2] * v * v * v < 0) n = n.map((q) => -q);
      const k = 1 / (Math.hypot(...n) || 1);
      return G.add([a[0], a[1], a[2]], [n[0] * k, n[1] * k, n[2] * k], FID.mouth, u, (top ? 3 : 5) + v, top ? 0.25 + 0.3 * v : 0.2);
    });
}

/**
 * A sculpted head (sculpt.js polygonize's { pos, nrm, id, uv, ao, idx }, head-local) with the rig's
 * parts: the mouth cut and filled; with o.eyes the eyeballs and lids (a bare head's: the soldier's
 * are behind his glasses), and the skin marked (aUV.x 1: the shader paints no eyes on it).
 * o.detail: the finer parts (the sculpt's full spacing). → the same object, its arrays replaced.
 */
export function addFaceParts(m, o = {}) {
  const G = grow(m);
  const nv0 = G.n();
  if (o.eyes) {
    for (let i = 0; i < nv0; i++) if (G.id[i] === 1) G.uv[i * 2] = 1;
    addEyes(G, !!o.detail);
  }
  const C = cutMouth(G);
  if (C) addMouth(G, C, !!o.detail);
  if (C) addTongue(G, !!o.detail);
  // (the teeth close up, FEAT-233 T2: a mesh a tooth and the gums, laid folded; faceTeeth.js)
  if (C) addTeeth(G, FID.teeth);
  const nv = G.n();
  m.pos = new Float32Array(G.pos);
  m.nrm = new Float32Array(G.nrm);
  m.id = new Float32Array(G.id);
  m.uv = new Float32Array(G.uv);
  m.ao = new Float32Array(G.ao);
  m.idx = nv > 65535 ? new Uint32Array(G.idx) : new Uint16Array(G.idx);
  m.face = { eyes: !!o.eyes, mouth: !!C, cut: C ? C.n : 0, added: nv - nv0 };
  return m;
}

/* ================= a beard ================= */

/**
 * Where a full beard grows, at a head-local point (0..1, the same both sides: by |x|): the jaw, the
 * chin and under it, the cheeks below a line from the sideburn to the mouth's corner, the moustache;
 * not the lips, the ears or the back of the neck. Its edge soft (a smooth step over a few mm).
 */
export function beardMask(x, y, z) {
  const ax = Math.abs(x);
  const top = -0.038 + 0.038 * sstep(0.022, 0.075, ax);
  let m = sstep(top, top - 0.008, y) * sstep(-0.13, -0.112, y) * sstep(-0.03, 0, z);
  m *= 1 - sstep(-0.095, -0.115, y) * (1 - sstep(-0.01, 0.03, z)); // (under the chin, not round the neck)
  m *= sstep(1, 1.25, Math.hypot(x / 0.027, (y + 0.0535) / 0.0098));
  return m * (1 - sstep(0.074, 0.082, ax));
}
/** The same in GLSL (garment.js: the beard painted under the shell, and on a far head). */
export const BEARD_GLSL = `float beardM(vec3 h){float ax=abs(h.x);float top=-.038+.038*smoothstep(.022,.075,ax);
 float m=(1.-smoothstep(top-.008,top,h.y))*smoothstep(-.13,-.112,h.y)*smoothstep(-.03,0.,h.z);
 m*=1.-smoothstep(-.095,-.115,h.y)*(1.-smoothstep(-.01,.03,h.z));
 m*=smoothstep(1.,1.25,length(vec2(h.x/.027,(h.y+.0535)/.0098)));return m*(1.-smoothstep(.074,.082,ax));}`;
/** A beard's thickness at a head-local point (m): fuller at the chin, short on the cheeks and the lip. */
export const beardDepth = (x, y, z) => 0.0028 + 0.0062 * sstep(-0.06, -0.1, y) + 0.0012 * sstep(0.03, 0.06, Math.abs(x));

/**
 * A beard's shell over a head's skin: its vertices where the beard grows (beardMask), each out along
 * its normal by the beard's thickness (to ~0.7 mm at its edge, where the painted beard under it takes
 * over); the triangles all of whose corners are kept. pos, nrm: the head's (head-local, or any space
 * with toHead(i) → its head-local [x, y, z]); id: the skin's 1. → { verts: [source index], off: [m out
 * along the normal], idx: the shell's triangles (into verts) }, or null where no beard grows.
 */
export function beardShell(pos, nrm, idx, id, toHead = (i) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]) {
  // (every triangle with a corner where it grows, and so a ring past its edge: there the shell sinks under
  // the skin (SINK), so its edge is where it meets the skin, the mask's smooth line, not the mesh's staircase)
  const n = pos.length / 3, at = new Int32Array(n).fill(-1), verts = [], off = [], M = new Float32Array(n), SINK = 0.0012;
  for (let i = 0; i < n; i++) if (id[i] === 1) {
    const h = toHead(i);
    M[i] = beardMask(h[0], h[1], h[2]);
  }
  const out = [];
  for (let t = 0; t < idx.length; t += 3) {
    const v = [idx[t], idx[t + 1], idx[t + 2]];
    if (v.some((i) => id[i] !== 1) || Math.max(M[v[0]], M[v[1]], M[v[2]]) < 0.05) continue;
    for (const i of v) {
      if (at[i] >= 0) continue;
      const h = toHead(i);
      at[i] = verts.length;
      verts.push(i);
      off.push((SINK + 0.0007 + beardDepth(h[0], h[1], h[2])) * Math.min(1, M[i] * 1.3) - SINK);
    }
    out.push(at[v[0]], at[v[1]], at[v[2]]);
  }
  return out.length ? { verts, off, idx: out } : null;
}
