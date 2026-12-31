/**
 * The teeth close up (PLAN FEAT-233 T2): a mesh a tooth along the dental arch, the gums, and the enamel's shading, from a
 * teeth set (people/body/teethSet.js). Pure JS (no three.js): the sculpt's worker builds the mesh, the main thread packs the
 * uniforms, Node tests both.
 *
 * One mesh for every head (the sculpt is cached per name and spacing): each tooth a small lathe (TC.NU columns round it,
 * TC.NV rings from its root to its tip and a cap), each row's gums a band along the arch (TC.NG columns, TC.NC points
 * across), all laid folded (no area: nothing drawn, no shadow) in the head's own mesh (id 22, the teeth's: no material,
 * no draw call of their own). The vertex shader shapes them from the figure's set (its uniforms uTE, uTP: a set is data,
 * not a mesh) and opens them only where the figure's teeth fade (uTE[33].w) is above 0: the close rung on a tier whose
 * figureLadder.teeth allows it (operator/rig.js updateFace). Beyond it the painted strip stays (faceRig.js addMouth, the
 * set painted on it: teethSet.js stripOfSet); between them a dithered cross-fade over TC.FADE s, so the switch does not pop.
 *
 *  - aUV (id 22): the strip's x 0 (upper) or 1 (lower), y -1..1 across; a tooth's x 4 + its column (0..1 round it; 5.5 its
 *    cap's middle), y 8 + 2 × slot + t (t 0 its root under the gum .. 1 its tip); a gum's x 2 + c (0 its outer edge at the
 *    teeth, over the ridge, 1 its inner edge), y 80 + 4 × row + 1 + s (s -1..1 along the arch).
 *  - The arch: a parabola for each row through the teeth's middles, z = zc − D (x / hw)², hw half its width and D its
 *    depth (the set's arch; the lower row TC.LOW of the upper's, its front TC.BITE[0] × bite behind the upper's: an
 *    underbite's ahead). The teeth laid along it from the middle by their widths (by class, × size; the row scaled to
 *    the arch's length), the set's gap between them, a missing tooth's place kept (a gap) and the tooth folded.
 *  - A tooth (toothLocal): its cross-section an ellipse squared by class (an incisor a chisel, thin at its edge; a canine
 *    and a fang pointed; a premolar's and a molar's top dipped; a tusk a cone, curved out), its axis down (upper) or up
 *    (lower) leant out by its class and tilt; its length by class × len × (worn); broken: its tip cut on a slant (chip);
 *    a stump to the gum.
 *  - (FEAT-376, WP-TEETH3) Each tooth turned about its upright axis, shifted along the arch or out of it, tipped, longer or shorter, as
 *    the ICT head's (sim/teethVary.js): the set's slots' turn, along, out (× src/files/rules/teethVary.json slot) and the face's
 *    own (over.moves: teethVary.js toothMoves(face, ctx, null): his seed's crooked and uneven teeth, face.teethEach). Along
 *    moves its middle on the arch (cx), tilt and len its frame and crown; turn and out packed in TE's first number over the state
 *    and class (st + 8 × class + 64 × (turn's byte + 256 × out's byte), each a signed byte of ± teethVary.json sculpt.turnMax rad,
 *    outMax m: all 0 as before).
 *
 *   TC                               the measures
 *   teethLayout(set)                 → { rows: [{ hw, D, zc, K, xEnd }], slots: [{ cx, W, B, L, tilt, cls, … }] }
 *   teethUniforms(set, over, TE, TP) the uniforms (TE: 36 vec4s, TP: 32 vec4s) from a resolved set (null: a human's)
 *   teethPartPoint(ux, uy, TE, TP)   where a tooth's or gum's vertex goes (the vertex shader's maths, for the tests)
 *   teethPartNormal(ux, uy, TE, TP)  its normal (the shader's: by differences)
 *   isTeethPart(ux) · teethRow(uy)   a vertex of these parts? its row (0 upper, 1 lower: the jaw's)
 *   addTeeth(G, id)                  the parts added to a growing head mesh (faceRig.js addFaceParts)
 *   TEETH_DECL, TEETH_VERT, TEETH_FRAG   the GLSL (garment.js, faceRig.js FACE_VERT)
 */
import { TEETH_CLASSES, TEETH_STATES, HUMAN_ROW, STRIP_SLOTS } from '../people/body/teethSet.js';
import { teethShadeRgb } from '../sim/headShape.js';
import { TEETH_VARY } from '../sim/teethVary.js';

export const TC = {
  // the mouth's line (faceRig.js FC.MY), each row's gum line over it (upper, lower), the upper front teeth's front. The upper
  // incisors' edge 3.5 mm under the line (under the upper lip's edge, as a relaxed mouth shows them: the browser check had them
  // hidden at 2.2), the lower ones' 1 mm over it (behind them: the overbite); 1 mm ahead of the painted strip
  MY: -0.0528,
  YG: [0.006, -0.011],
  ZF: 0.0885,
  // the lower front behind the upper's by BITE[0] × the set's bite (an overbite), ahead of it by BITE[1] × −bite (an underbite:
  // less, so the lower gum stays inside the chin: an ogre's set on a human's head); the lower arch's width and depth × the upper's
  BITE: [1, 0.5],
  // (and never more than this ahead of the upper's: the chin's skin in front of it)
  AHEAD: 0.001,
  LOW: [0.93, 0.95],
  // a tooth's root under the gum; the gum's line moved towards the roots at recede 1; the gap at gap 1 (a width's mm)
  SINK: 0.0012,
  RECEDE: 0.0025,
  GAP: 1.2,
  // a gum's five points across (its outer edge at the teeth, down its outer side, the ridge, its inner side, its inner edge):
  // out from the arch (× the teeth's half thickness, + m) and along the tooth (m, + towards the tip); its outer side leans in
  // towards the roots (as the bone does: a gum stood out of the chin, the browser check's ogre)
  GUM_B: [1, 0.6, 0, -1, -1],
  GUM_N: [0, 0, -0.0015, -0.0012, 0],
  GUM_V: [0.0006, -0.003, -0.0055, -0.003, 0.0006],
  // a tusk (FEAT-233 T2, the browser check: its tip came out on the cheek): its axis forward out of the gum, then up in front
  // of the lips (its out at its tip TUSK_F × its length, rising TUSK_R of the way at once, the rest by t²), out to the side by
  // TUSK_S[0] + TUSK_S[1] × tilt of the arch's sideways (so it stands by the mouth's corners, not on the cheek), thicker
  TUSK_F: 0.85,
  TUSK_R: 0.15,
  TUSK_S: [0.1, 0.4],
  TUSK_W: 1.15,
  // the cross-fade between the strip and the teeth (s)
  FADE: 0.3,
  // a tooth's columns round it and its rings (t: TRING); a gum's columns along a row and its points across
  NU: 8,
  TRING: [0, 0.4, 0.75, 1],
  NG: 25,
  NC: 5,
  // the uniforms: TE 38 vec4s (the slots' 32, the arch, the gum's; 36, 37 the tongue set's: FEAT-233 T9, people/body/tongueSet.js
  // packTongue, kept by teethUniforms), TP 32 (each slot's place)
  NTE: 38,
  NTP: 32,
};
/** Where in TE the teeth's fade is (uTE[33].w: 0 the strip .. 1 the teeth). */
export const TEETH_SHOW = 33 * 4 + 3;
/** Where in TE the tongue set's 8 numbers are (uTE[36], uTE[37]: FEAT-233 T9, tongueSet.js packTongue; all 0 a human's). */
export const TONGUE_TE = 36 * 4;

// by class (TEETH_CLASSES' order: incisor, canine, premolar, molar, fang, tusk, peg), [upper, lower]: the width (mm, a
// tooth across the arch; an incisor beside the middle two LATERAL's), the thickness (× the width), the crown's length (m),
// the lean out (rad), the curve out (× its length, at its tip), the dip of its top (× its length)
const WID = [[8.5, 5.3], [7.6, 6.9], [6.9, 7.1], [9.6, 10.6], [7.6, 6.9], [8, 8], [5, 5]];
const LATERAL = [6.6, 5.9];
const THK = [[0.85, 1.1], [1.05, 1.05], [1.3, 1.25], [1.1, 1.05], [1, 1], [1, 1], [1, 1]];
const CL = [[0.0097, 0.0086], [0.0105, 0.0095], [0.0085, 0.008], [0.0072, 0.007], [0.0105, 0.0095], [0.0095, 0.0095], [0.006, 0.0055]];
const PROC = [[0.22, 0.15], [0.12, 0.08], [0.04, 0.03], [0, 0], [0.1, 0.06], [0.3, 0.3], [0.1, 0.1]];
const CLS = Object.fromEntries(TEETH_CLASSES.map((c, i) => [c, i]));
const STI = Object.fromEntries(TEETH_STATES.map((s, i) => [s, i]));
const FILL = { amalgam: 1, gold: 2 };
const GOLD = 0xd4a640;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const RAD = Math.PI / 180;
// (FEAT-376: a slot's turn and out as signed bytes of TE's first number, over its state and class; a tooth's tilt (-1..1) is TILT rad)
const TV = TEETH_VARY.slot, TSC = TEETH_VARY.sculpt, TILT = 0.45;
/** (WP-GPUTEETH2) A tooth's lean out by class [upper, lower] (rad) and its tilt's rad: the WebGPU port's (render/tslTeeth.js) from the same numbers. */
export const TOOTH_LEAN = { proc: PROC, tilt: TILT };
const byteOf = (v) => (Math.round(clamp(v, -1, 1) * 127) + 256) % 256;
const unbyte = (q) => (q > 127.5 ? q - 256 : q) / 127;
/** A slot's turn (rad) and out (m) from TE's first number (teethUniforms packs them). */
export function toothTurnOut(e) {
  const hi = Math.floor(e / 64 + 1e-6);
  return [unbyte(hi % 256) * TSC.turnMax, unbyte(Math.floor(hi / 256)) * TSC.outMax];
}
const rgb24 = (hex) => (/^#[0-9a-f]{6}$/i.test(hex ?? '') ? parseInt(hex.slice(1), 16) : null);

/** A human's set (teethSet.js's human-adult, as resolved): the teeth drawn while a face names none, or its set is not read yet. */
export const HUMAN_TEETH = {
  id: null,
  arch: { width: 0.037, depth: 0.03, bite: 0.002 },
  gum: { colour: '#b8606a', recede: 0 },
  // (FEAT-349: the natural off-white, src/files/rules/headShape.json teeth.natural; the library's human-adult set the same)
  shade: '#' + teethShadeRgb(0).map((c) => Math.round(c * 255).toString(16).padStart(2, '0')).join(''),
  wear: 0,
  gap: 0,
  slots: Array.from({ length: 32 }, (_, i) => ({ i, row: i < 16 ? 'upper' : 'lower', class: HUMAN_ROW[i % 16], state: 'present', size: 1, len: 1, tilt: 0, colour: null, filling: null, chip: 0 })),
};

/** A parabola's length from its middle: s(x) for z = −D (x / hw)², and its inverse x(s) (past its table: straight on). */
function arcOf(hw, D) {
  const N = 96, XM = 2, xs = [0], ss = [0];
  for (let i = 1; i <= N; i++) {
    const x = (hw * XM * i) / N, x0 = xs[i - 1];
    ss.push(ss[i - 1] + Math.hypot(x - x0, D * ((x / hw) ** 2 - (x0 / hw) ** 2)));
    xs.push(x);
  }
  const lerp = (A, B, v) => {
    let i = 1;
    while (i < N && A[i] < v) i++;
    return B[i - 1] + ((B[i] - B[i - 1]) * (v - A[i - 1])) / (A[i] - A[i - 1]);
  };
  return { len: (x) => lerp(xs, ss, x), at: (s) => lerp(ss, xs, s) };
}

/** A tooth's width in mm (by its class and place: the incisors beside the middle two narrower), before its size. */
const widthOf = (cls, j, r) => (cls === 0 && (j === 6 || j === 9) ? LATERAL[r] : WID[cls][r]);

/**
 * The teeth laid out from a resolved set (null: a human's): each row's arch (hw, D, zc the middle's z, K m a width's mm,
 * xEnd its last tooth's outer edge) and each slot's place: cx (its middle's x), W (half its width; 0: missing, folded),
 * B (half its thickness), L (its crown's length), tilt, cls (its class's index).
 */
export function teethLayout(set0 = null, moves = null) {
  const set = set0 ?? HUMAN_TEETH;
  const A = { ...HUMAN_TEETH.arch, ...(set.arch ?? {}) };
  const gap = clamp(set.gap ?? 0, 0, 1) * TC.GAP, wear = clamp(set.wear ?? 0, 0, 1);
  const slots = new Array(32);
  const rows = [0, 1].map((r) => {
    const hw = (A.width / 2) * (r ? TC.LOW[0] : 1), D = A.depth * (r ? TC.LOW[1] : 1);
    const ar = arcOf(hw, D);
    let base = 0;
    for (let j = 8; j < 16; j++) base += widthOf(CLS[HUMAN_ROW[j]], j, r);
    const K = ar.len(hw) / base;
    const zc = TC.ZF - (r ? Math.max(-TC.AHEAD, A.bite * (A.bite > 0 ? TC.BITE[0] : TC.BITE[1])) : 0) - 0.5 * WID[0][r] * K * THK[0][r];
    let xEnd = 0;
    for (const side of [1, -1]) {
      let s = 0.5 * gap * K;
      for (let q = 0; q < 8; q++) {
        const j = side > 0 ? 8 + q : 7 - q, k = r * 16 + j, S = set.slots?.[k] ?? HUMAN_TEETH.slots[k];
        const cls = CLS[S.class] ?? CLS[HUMAN_ROW[j]], size = S.size ?? 1;
        const w = widthOf(cls, j, r) * size * K;
        // (FEAT-376: the set's turn, along, out and the face's own moves, sim/teethVary.js; along: its middle on along the arch)
        const m = moves?.[k];
        const along = clamp(S.along ?? 0, -1, 1) * TV.along + (m?.along ?? 0);
        const cx = side * ar.at(s + w / 2 + along);
        s += w + gap * K;
        xEnd = Math.max(xEnd, Math.abs(cx) + w / 2);
        let W = w / 2, L = CL[cls][r] * (S.len ?? 1) * (0.85 + 0.15 * size) * (1 - 0.12 * wear);
        if (m?.len) L *= m.len;
        if (S.state === 'stump') (L = 0.0016), (W *= 0.92);
        if (S.state === 'missing') W = 0;
        slots[k] = { k, row: r, j, cx, W, B: (w / 2) * THK[cls][r], L, tilt: clamp(S.tilt ?? 0, -1, 1) + (m?.tilt ?? 0) / TILT, turn: clamp(S.turn ?? 0, -1, 1) * TV.turn * RAD + (m?.turn ?? 0), out: clamp(S.out ?? 0, -1, 1) * TV.out + (m?.out ?? 0), cls, state: S.state ?? 'present' };
      }
    }
    return { hw, D, zc, K, xEnd };
  });
  return { rows, slots };
}

/**
 * The uniforms for a set (resolved, people/body/teethSet.js; null: a human's), with a face's own over it (over: missing
 * (the strip's teeth 0..19, faceSculpt.js; WP-HUMANTEETH missingBack: the molars behind them by the set's slot, given in place of
 * the set's there: a listed one folded, the others put back), shade (-1 bleached .. 0 natural .. 1 stained: the slider's), gap): TE (NTE vec4s) a slot each
 * (state + 8 × class, its colour 0xrrggbb, B, filling + chip × 0.99: teethSet.js packTeethState's r, g and a), then the
 * arch's (hw, D, zc, xEnd of the upper row; hw, D, zc and the fade of the lower), the set's (wear, the gum's colour,
 * recede, the lower xEnd), the gum's thickness (front, back); TP a slot each (cx, W, L, tilt). The fade (TE[TEETH_SHOW])
 * is kept as it was. over.moves (FEAT-376: sim/teethVary.js toothMoves(face, ctx, null), by slot): the face's own turn, along,
 * out, tilt and len over the set's. → { TE, TP }.
 */
export function teethUniforms(set0 = null, over = {}, TE = new Float32Array(TC.NTE * 4), TP = new Float32Array(TC.NTP * 4)) {
  let set = set0 ?? HUMAN_TEETH;
  const miss = new Set((over?.missing ?? []).map((k) => STRIP_SLOTS[k]).filter((k) => k != null));
  const back = Array.isArray(over?.missingBack) ? new Set(over.missingBack) : null;
  const backOf = (s) => (STRIP_SLOTS.includes(s.i) ? s : back.has(s.i) ? { ...s, state: 'missing' } : s.state === 'missing' ? { ...s, state: 'present' } : s);
  if (miss.size || back || Number.isFinite(over?.gap)) set = { ...set, gap: Number.isFinite(over?.gap) ? over.gap : set.gap, slots: set.slots.map((s) => (miss.has(s.i) ? { ...s, state: 'missing' } : back ? backOf(s) : s)) };
  const show = TE[TEETH_SHOW];
  TE.fill(0, 0, TONGUE_TE);
  TP.fill(0);
  const Ly = teethLayout(set, Array.isArray(over?.moves) ? over.moves : null);
  let shade = rgb24(set.shade) ?? rgb24(HUMAN_TEETH.shade);
  if (Number.isFinite(over?.shade)) {
    // (the slider's: bleached .. natural .. stained, FEAT-349 sim/headShape.js, mixed as the strip mixes them: linear)
    shade = teethShadeRgb(over.shade).map((c) => Math.round(255 * c)).reduce((a, c) => a * 256 + c, 0);
  }
  for (const s of set.slots) {
    const L = Ly.slots[s.i], o = s.i * 4;
    TE[o] = (STI[s.state] ?? 0) + 8 * L.cls + 64 * (byteOf(L.turn / TSC.turnMax) + 256 * byteOf(L.out / TSC.outMax));
    TE[o + 1] = rgb24(s.colour) ?? (s.state === 'gold' ? GOLD : shade);
    TE[o + 2] = L.B;
    TE[o + 3] = (FILL[s.filling] ?? 0) + clamp(s.chip ?? 0, 0, 1) * 0.99;
    TP.set([L.cx, L.W, L.L, L.tilt], o);
  }
  const [U, D] = Ly.rows;
  TE.set([U.hw, U.D, U.zc, U.xEnd], 128);
  TE.set([D.hw, D.D, D.zc, show], 132);
  TE.set([clamp(set.wear ?? 0, 0, 1), rgb24(set.gum?.colour) ?? rgb24(HUMAN_TEETH.gum.colour), clamp(set.gum?.recede ?? 0, 0, 1), D.xEnd], 136);
  TE.set([0.5 * WID[0][0] * U.K * THK[0][0], 0.5 * WID[3][0] * U.K * THK[3][0], 0, 0], 140);
  return { TE, TP };
}

/** Is a teeth vertex (aUV.x) a tooth's or a gum's (not the strip's)? */
export const isTeethPart = (ux) => ux > 1.5;
/** A tooth's or gum's row (aUV.y): 0 the upper (the skull's), 1 the lower (the jaw's). */
export const teethRow = (uy) => ((uy >= 40 && uy < 79) || uy > 83.5 ? 1 : 0);

/**
 * A tooth's point in its own frame (m): u along the arch, n out from it, v along its growth (0 at the gum's line):
 * c its class, W, B half its width and thickness, L its length, ch its chip, sink its root under the gum, t 0 its root
 * .. 1 its tip, ph round it (rad), cap its top's middle. The GLSL's toothL.
 */
export function toothLocal(c, W, B, L, ch, sink, t, ph, cap, out = [0, 0, 0]) {
  let a, b, e = 0.7, cv = 0, dip = 0;
  const t2 = t * t;
  if (c === 0) (a = W * (0.78 + 0.22 * t)), (b = B * (1 - 0.8 * t));
  else if (c === 1 || c === 4) (a = W * (1 - 0.75 * t2)), (b = B * (1 - 0.6 * t2)), (e = 1), (cv = c === 4 ? -0.08 : 0);
  else if (c === 2) (a = W * (1 - 0.25 * t2)), (b = B * (1 - 0.25 * t2)), (dip = 0.05);
  else if (c === 3) (a = W * (1 - 0.12 * t2)), (b = B * (1 - 0.12 * t2)), (dip = 0.07);
  else if (c === 5) (a = W * TC.TUSK_W * (1 - 0.75 * t)), (b = B * TC.TUSK_W * (1 - 0.75 * t)), (e = 1);
  else (a = W * (1 - 0.5 * t2)), (b = B * (1 - 0.5 * t2)), (e = 1);
  const k = 0.86 + 0.14 * sstep(0, 0.3, t);
  a *= k;
  b *= k;
  const cs = Math.cos(ph), sn = Math.sin(ph);
  out[0] = cap ? 0 : a * Math.sign(cs) * Math.pow(Math.abs(cs), e);
  if (c === 5) {
    // (a tusk: its ring across its curved axis (n forward, v up), turned as the axis turns)
    const F = TC.TUSK_F * L, R0 = TC.TUSK_R, S = L + sink;
    const dn = F * (2 - 2 * t), dv = S * (R0 + 2 * (1 - R0) * t), dl = Math.hypot(dn, dv);
    const o = cap ? 0 : b * Math.sign(sn) * Math.pow(Math.abs(sn), e);
    out[1] = F * (2 * t - t2) + (o * dv) / dl;
    out[2] = -sink + S * (R0 * t + (1 - R0) * t2) - (o * dn) / dl;
    return out;
  }
  out[1] = (cap ? 0 : b * Math.sign(sn) * Math.pow(Math.abs(sn), e)) + cv * L * t2;
  let v = -sink + (L + sink) * t;
  if (cap) v -= dip * L;
  out[2] = v * (1 - ch * 0.55 * (cap ? 0.5 : 0.5 + 0.5 * cs) * t);
  return out;
}

const procOf = (c, r) => PROC[c]?.[r] ?? 0;
/** The arch's frame at x for a row (R: its TE vec4): its point's z, the tangent (along) and the normal (out), level. */
function archAt(x, hw, D, zc, o) {
  const m = (2 * D * x) / (hw * hw), kt = 1 / Math.hypot(1, m);
  o.z = zc - (D * x * x) / (hw * hw);
  o.tx = kt;
  o.tz = -m * kt;
  o.nx = m * kt;
  o.nz = kt;
  return o;
}
const _A = {}, _l = [0, 0, 0];

/**
 * Where a tooth's or gum's vertex goes (head-local, before the jaw turns it): its aUV (ux, uy), the figure's uniforms TE,
 * TP. A missing tooth: its root (folded). The vertex shader's teethP.
 */
export function teethPartPoint(ux, uy, TE, TP, out = [0, 0, 0]) {
  const r = teethRow(uy), R = r ? 132 : 128;
  const hw = TE[R], D = TE[R + 1], zc = TE[R + 2], rec = TE[138];
  const V = r ? 1 : -1; // (towards a tooth's tip: down for the upper row, up for the lower)
  const yg = TC.MY + TC.YG[r];
  if (ux < 3.5) {
    // a gum: across it (c 0..1: five points, its outer edge at the teeth, over the ridge towards the roots, its inner edge)
    const xEnd = r ? TE[139] : TE[131];
    const s = uy - 80 - 4 * r - 1, x = s * xEnd, A = archAt(x, hw, D, zc, _A);
    const ci = Math.round((ux - 2) * (TC.NC - 1));
    const Bg = TE[140] + (TE[141] - TE[140]) * sstep(0.3, 0.8, Math.abs(x) / hw) + 0.0004;
    const n = TC.GUM_B[ci] * Bg + TC.GUM_N[ci], v = TC.GUM_V[ci] - rec * TC.RECEDE;
    out[0] = x + A.nx * n;
    out[1] = yg + V * v;
    out[2] = A.z + A.nz * n;
    return out;
  }
  const k = Math.floor((uy - 8) * 0.5 + 1e-4), t = uy - 8 - 2 * k, o = k * 4;
  const cx = TP[o], W = TP[o + 1], L = TP[o + 2], tilt = TP[o + 3];
  const c = Math.floor((TE[o] % 64) / 8 + 1e-4), B = TE[o + 2], fr = TE[o + 3] - Math.floor(TE[o + 3] + 1e-4), ch = fr > 0 ? fr / 0.99 : 0;
  const A = archAt(cx, hw, D, zc, _A);
  if (!(W > 0)) {
    out[0] = cx;
    out[1] = yg;
    out[2] = A.z;
    return out;
  }
  // (FEAT-376: out of the arch, then turned about its upright axis: its frame turned, as sim/teethVary.js applyToothMoves)
  const [tu, ou] = toothTurnOut(TE[o]);
  const bx = cx + A.nx * ou, bz = A.z + A.nz * ou;
  if (tu) {
    const cu = Math.cos(tu), su = Math.sin(tu), tx = A.tx, tz = A.tz, nx = A.nx, nz = A.nz;
    (A.tx = tx * cu - tz * su), (A.tz = tx * su + tz * cu), (A.nx = nx * cu - nz * su), (A.nz = nx * su + nz * cu);
  }
  const th = c === 5 ? 0 : procOf(c, r) + TILT * tilt, ct = Math.cos(th), st = Math.sin(th);
  // (its axis: down or up, leant out by th; its "out" turned with it. A tusk's out mostly forward: its own curve)
  if (c === 5) {
    const sx = A.nx * (TC.TUSK_S[0] + TC.TUSK_S[1] * tilt), kn = 1 / Math.hypot(sx, A.nz);
    (A.nx = sx * kn), (A.nz *= kn), (A.tx = A.nz), (A.tz = -A.nx);
  }
  const ev = [st * A.nx, ct * V, st * A.nz], en = [ct * A.nx, -st * V, ct * A.nz];
  const cap = ux > 5.25, ph = cap ? 0 : (ux - 4) * Math.PI * 2;
  toothLocal(c, W, B, L, ch, TC.SINK + rec * TC.RECEDE, t, ph, cap, _l);
  out[0] = bx + A.tx * _l[0] + en[0] * _l[1] + ev[0] * _l[2];
  out[1] = yg + en[1] * _l[1] + ev[1] * _l[2];
  out[2] = bz + A.tz * _l[0] + en[2] * _l[1] + ev[2] * _l[2];
  return out;
}

/** A tooth's or gum's normal (the shader's: by differences along its two directions, turned out from its middle). */
export function teethPartNormal(ux, uy, TE, TP, out = [0, 0, 0]) {
  const p = teethPartPoint(ux, uy, TE, TP, [0, 0, 0]);
  const r = teethRow(uy), gum = ux < 3.5, cap = ux > 5.25;
  if (cap) {
    // (a cap's middle: along its tooth's axis, out of its tip)
    const q = teethPartPoint(ux, uy - 0.25, TE, TP, [0, 0, 0]);
    const d = [p[0] - q[0], p[1] - q[1], p[2] - q[2]], k = 1 / (Math.hypot(...d) || 1);
    out[0] = d[0] * k;
    out[1] = d[1] * k;
    out[2] = d[2] * k;
    return out;
  }
  const du = gum ? 0.02 : 0.01, dc = gum ? 1 / (TC.NC - 1) : 0.02;
  // (along: the arch's s for a gum, round the tooth for a tooth; across: c for a gum, t for a tooth: back from an end)
  const a = gum ? teethPartPoint(ux, uy + du, TE, TP, [0, 0, 0]) : teethPartPoint(4 + ((ux - 4 + du) % 1), uy, TE, TP, [0, 0, 0]);
  const vAt = gum ? ux - 2 : uy - 8 - 2 * Math.floor((uy - 8) * 0.5 + 1e-4);
  const fw = vAt + dc <= 1 + 1e-6;
  const b = gum ? teethPartPoint(fw ? ux + dc : ux - dc, uy, TE, TP, [0, 0, 0]) : teethPartPoint(ux, fw ? uy + dc : uy - dc, TE, TP, [0, 0, 0]);
  const e1 = [a[0] - p[0], a[1] - p[1], a[2] - p[2]], e2 = [(b[0] - p[0]) * (fw ? 1 : -1), (b[1] - p[1]) * (fw ? 1 : -1), (b[2] - p[2]) * (fw ? 1 : -1)];
  let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
  // (out from the middle: the tooth's axis at its height, the gum's ridge inside)
  const m = gum ? teethPartPoint(2.5, uy, TE, TP, [0, 0, 0]) : null;
  let c0 = m;
  // (a gum's middle: inside it, from its ridge towards the teeth)
  if (gum) c0 = [m[0], m[1] + (r ? 0.0035 : -0.0035), m[2]];
  else {
    // (the axis point at this ring's t: its cap's middle's maths there)
    c0 = teethPartPoint(5.5, 8 + 2 * Math.floor((uy - 8) * 0.5 + 1e-4) + vAt, TE, TP, [0, 0, 0]);
  }
  if (n[0] * (p[0] - c0[0]) + n[1] * (p[1] - c0[1]) + n[2] * (p[2] - c0[2]) < 0) n = n.map((q) => -q);
  const k = 1 / (Math.hypot(...n) || 1);
  out[0] = n[0] * k;
  out[1] = n[1] * k;
  out[2] = n[2] * k;
  return out;
}

/**
 * The teeth and gums added to a growing head mesh (faceRig.js grow: G.add, G.idx), as id `id`: laid folded (each
 * tooth at its root, each gum's column at one point: no area), wound to face out as a human's set shows them.
 * → { verts, tris } added.
 */
export function addTeeth(G, id) {
  const { TE, TP } = teethUniforms(null);
  TE[TEETH_SHOW] = 1;
  const n0 = G.n(), t0 = G.idx.length / 3;
  const shown = new Map();
  const at = (ux, uy, ao) => {
    ux = Math.fround(ux);
    uy = Math.fround(uy);
    const q = teethPartPoint(ux, uy, TE, TP, [0, 0, 0]), nn = teethPartNormal(ux, uy, TE, TP, [0, 0, 0]);
    // (laid folded: a tooth at its root (its cap's place with no width), a gum's column on its ridge)
    const f = isFold(ux, uy, TE, TP);
    const i = G.add(f, nn, id, ux, uy, ao);
    shown.set(i, q);
    return i;
  };
  const tri = (a, b, c) => {
    const A = shown.get(a), B = shown.get(b), C = shown.get(c), N = G.nrm;
    const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
    const tx = uy * vz - uz * vy, ty = uz * vx - ux * vz, tz = ux * vy - uy * vx;
    const d = tx * (N[a * 3] + N[b * 3] + N[c * 3]) + ty * (N[a * 3 + 1] + N[b * 3 + 1] + N[c * 3 + 1]) + tz * (N[a * 3 + 2] + N[b * 3 + 2] + N[c * 3 + 2]);
    if (d < 0) G.idx.push(a, c, b);
    else G.idx.push(a, b, c);
  };
  const NR = TC.TRING.length;
  for (let k = 0; k < 32; k++) {
    const I = [];
    for (let j = 0; j < NR; j++) for (let i = 0; i <= TC.NU; i++) I.push(at(4 + i / TC.NU, 8 + 2 * k + TC.TRING[j], 0.85 - 0.25 * (1 - TC.TRING[j])));
    for (let j = 0; j < NR - 1; j++)
      for (let i = 0; i < TC.NU; i++) {
        const a = I[i + j * (TC.NU + 1)], b = I[i + 1 + j * (TC.NU + 1)], c = I[i + 1 + (j + 1) * (TC.NU + 1)], d = I[i + (j + 1) * (TC.NU + 1)];
        tri(a, b, c);
        tri(a, c, d);
      }
    const cap = at(5.5, 8 + 2 * k + 1, 0.9), top = (NR - 1) * (TC.NU + 1);
    for (let i = 0; i < TC.NU; i++) tri(cap, I[top + i], I[top + i + 1]);
  }
  for (let r = 0; r < 2; r++) {
    const I = [];
    for (let j = 0; j < TC.NC; j++) for (let i = 0; i < TC.NG; i++) I.push(at(2 + j / (TC.NC - 1), 80 + 4 * r + 1 + (-1 + (2 * i) / (TC.NG - 1)), 0.6));
    for (let j = 0; j < TC.NC - 1; j++)
      for (let i = 0; i < TC.NG - 1; i++) {
        const a = I[i + j * TC.NG], b = I[i + 1 + j * TC.NG], c = I[i + 1 + (j + 1) * TC.NG], d = I[i + (j + 1) * TC.NG];
        tri(a, b, c);
        tri(a, c, d);
      }
  }
  return { verts: G.n() - n0, tris: G.idx.length / 3 - t0 };
}
/** A teeth vertex laid folded: a tooth's at its root's middle (the human set's), a gum's on its column's ridge. */
function isFold(ux, uy, TE, TP) {
  if (ux < 3.5) return teethPartPoint(2.5, uy, TE, TP, [0, 0, 0]);
  const k = Math.floor((uy - 8) * 0.5 + 1e-4), o = k * 4, W = TP[o + 1];
  TP[o + 1] = 0;
  const p = teethPartPoint(5.5, 8 + 2 * k, TE, TP, [0, 0, 0]);
  TP[o + 1] = W;
  return p;
}

/* ================= the GLSL ================= */

const g = (v) => {
  const s = (+v).toFixed(7).replace(/0+$/, '');
  return s.endsWith('.') ? s + '0' : s;
};
const tbl = (T, r) => T.map((x, i) => `c==${i}?${g(x[r])}`).join(':') + ':0.';

/**
 * The vertex shader's declarations (after the garment's uniforms): the uniforms (uTE in both shaders, uTP the vertex's),
 * toothL (toothLocal), teethP (teethPartPoint) and teethN (teethPartNormal).
 */
export const TEETH_VERT_DECL = `uniform vec4 uTP[${TC.NTP}];
vec3 toothL(int c,float W,float B,float L,float ch,float sk,float t,float ph,bool cap){
 float a,b,e=.7,cv=0.,dip=0.,t2=t*t;
 if(c==0){a=W*(.78+.22*t);b=B*(1.-.8*t);}
 else if(c==1||c==4){a=W*(1.-.75*t2);b=B*(1.-.6*t2);e=1.;cv=c==4?-.08:0.;}
 else if(c==2){a=W*(1.-.25*t2);b=B*(1.-.25*t2);dip=.05;}
 else if(c==3){a=W*(1.-.12*t2);b=B*(1.-.12*t2);dip=.07;}
 else if(c==5){a=W*${g(TC.TUSK_W)}*(1.-.75*t);b=B*${g(TC.TUSK_W)}*(1.-.75*t);e=1.;}
 else{a=W*(1.-.5*t2);b=B*(1.-.5*t2);e=1.;}
 float k=.86+.14*smoothstep(0.,.3,t);a*=k;b*=k;float cs=cos(ph),sn=sin(ph);
 if(c==5){float F=${g(TC.TUSK_F)}*L,S=L+sk,dn=F*(2.-2.*t),dv=S*(${g(TC.TUSK_R)}+${g(2 * (1 - TC.TUSK_R))}*t),dl=length(vec2(dn,dv));float o=cap?0.:b*sign(sn)*pow(abs(sn),e);
  return vec3(cap?0.:a*sign(cs)*pow(abs(cs),e),F*(2.*t-t2)+o*dv/dl,-sk+S*(${g(TC.TUSK_R)}*t+${g(1 - TC.TUSK_R)}*t2)-o*dn/dl);}
 vec3 l=vec3(cap?0.:a*sign(cs)*pow(abs(cs),e),(cap?0.:b*sign(sn)*pow(abs(sn),e))+cv*L*t2,-sk+(L+sk)*t);
 if(cap)l.z-=dip*L;l.z*=1.-ch*.55*(cap?.5:.5+.5*cs)*t;return l;}
float teethRow(float uy){return (uy>=40.&&uy<79.)||uy>83.5?1.:0.;}
vec3 teethP(float ux,float uy){
 float r=teethRow(uy);vec4 R=r>.5?uTE[33]:uTE[32];float hw=R.x,D=R.y,zc=R.z,rec=uTE[34].z,V=r>.5?1.:-1.;
 float yg=${g(TC.MY)}+(r>.5?${g(TC.YG[1])}:${g(TC.YG[0])});
 if(ux<3.5){float xe=r>.5?uTE[34].w:uTE[32].w;float s=uy-80.-4.*r-1.,x=s*xe;float m=2.*D*x/(hw*hw),kt=inversesqrt(1.+m*m);
  int ci=int((ux-2.)*${g(TC.NC - 1)}+.5);float Bg=mix(uTE[35].x,uTE[35].y,smoothstep(.3,.8,abs(x)/hw))+.0004;
  float n=${[0,1,2,3].map((i)=>`ci==${i}?${g(TC.GUM_B[i])}*Bg+${g(TC.GUM_N[i])}`).join(':')}:${g(TC.GUM_B[4])}*Bg+${g(TC.GUM_N[4])};float v=(${[0,1,2,3].map((i)=>`ci==${i}?${g(TC.GUM_V[i])}`).join(':')}:${g(TC.GUM_V[4])})-rec*${g(TC.RECEDE)};
  return vec3(x+m*kt*n,yg+V*v,zc-D*x*x/(hw*hw)+kt*n);}
 int k=int((uy-8.)*.5+1e-4);float t=uy-8.-2.*float(k);vec4 P=uTP[k],E=uTE[k];
 float cx=P.x,W=P.y,L=P.z;int c=int(mod(E.x,64.)/8.+1e-4);float fr=E.w-floor(E.w+1e-4),ch=fr>0.?fr/.99:0.;
 float m=2.*D*cx/(hw*hw),kt=inversesqrt(1.+m*m);vec3 Tg=vec3(kt,0.,-m*kt),N=vec3(m*kt,0.,kt);float z=zc-D*cx*cx/(hw*hw);
 if(W<=0.)return vec3(cx,yg,z);
 float hi=floor(E.x/64.+1e-6),qt=mod(hi,256.),qo=floor(hi/256.);qt-=qt>127.5?256.:0.;qo-=qo>127.5?256.:0.;
 float tu=qt*${g(TSC.turnMax / 127)},ou=qo*${g(TSC.outMax / 127)};vec3 bs=vec3(cx,yg,z)+N*ou;if(tu!=0.){float cu=cos(tu),su=sin(tu);Tg=vec3(Tg.x*cu-Tg.z*su,0.,Tg.x*su+Tg.z*cu);N=vec3(N.x*cu-N.z*su,0.,N.x*su+N.z*cu);}
 if(c==5){vec2 q=normalize(vec2(N.x*(${g(TC.TUSK_S[0])}+${g(TC.TUSK_S[1])}*P.w),N.z));N=vec3(q.x,0.,q.y);Tg=vec3(q.y,0.,-q.x);}
 float th=c==5?0.:(r>.5?(${tbl(PROC, 1)}):(${tbl(PROC, 0)}))+${g(TILT)}*P.w,ct=cos(th),st=sin(th);
 vec3 ev=vec3(st*N.x,ct*V,st*N.z),en=vec3(ct*N.x,-st*V,ct*N.z);bool cap=ux>5.25;
 vec3 l=toothL(c,W,E.z,L,ch,${g(TC.SINK)}+rec*${g(TC.RECEDE)},t,cap?0.:(ux-4.)*6.2831853,cap);
 return bs+Tg*l.x+en*l.y+ev*l.z;}
vec3 teethN(float ux,float uy,vec3 p){
 bool gum=ux<3.5;float r=teethRow(uy);int k=int((uy-8.)*.5+1e-4);float kb=8.+2.*float(k);
 if(ux>5.25){vec3 d=p-teethP(ux,uy-.25);return dot(d,d)<1e-30?vec3(0.,0.,1.):normalize(d);}
 float du=gum?.02:.01,dc=gum?${g(1 / (TC.NC - 1))}:.02,va=gum?ux-2.:uy-kb;float sg=va+dc<=1.000001?1.:-1.;
 vec3 a=gum?teethP(ux,uy+du):teethP(4.+mod(ux-4.+du,1.),uy);
 vec3 b=gum?teethP(ux+sg*dc,uy):teethP(ux,uy+sg*dc);
 vec3 n=cross(a-p,(b-p)*sg);
 vec3 c0;if(gum){c0=teethP(2.5,uy);c0.y+=r>.5?.0035:-.0035;}else c0=teethP(5.5,kb+va);
 if(dot(n,n)<1e-30)return vec3(0.,0.,1.);if(dot(n,p-c0)<0.)n=-n;return normalize(n);}
`;
/**
 * In faceRig.js FACE_VERT, for a teeth vertex (fid 22) instead of `w=aUV.x`: a tooth's or gum's row its jaw weight, opened
 * where the figure's teeth show (uTE[33].w > 0); the strip folded once they are all in (no area: a curve behind them).
 */
export const TEETH_VERT = `if(aUV.x>1.5){w=teethRow(aUV.y);if(uTE[33].w>0.){h=teethP(aUV.x,aUV.y);fn=teethN(aUV.x,aUV.y,h);}}
  else{w=aUV.x;if(uTE[33].w>.999){h.y=aUV.x>.5?${g(TC.MY - 0.012)}:${g(TC.MY + 0.009)};h.z=(aUV.x>.5?.086:.0875)-14.*h.x*h.x-.004;}}`;

/**
 * The fragment (garment.js GARMENT_FRAG, id 22 with vUV.x > 1.5): the teeth's enamel and the gums; the strip and they
 * cross-faded by a screen dither (td) as uTE[33].w goes 0..1. Enamel: the set's or the tooth's own colour, warmer at the
 * neck (the dentin through it), its biting edge translucent (a cool grey), worn edges yellower (the set's wear), a wet
 * highlight (low roughness), a little light under it (sSSS), darker towards the back of the mouth; a filling a metal mask
 * on its top (a premolar, a molar) or its front (the others): amalgam dark, gold; a gold crown all metal; a break's face
 * rough. The gums: the set's colour, wet, darker towards the back. A little of the light through the lips on both (sEm). (No noise calls: each is inlined, and the program's
 * compile on D3D is long already: shader.js vn.)
 */
export const TEETH_FRAG = `vec3 rgb24(float g){return vec3(floor(g/65536.),mod(floor(g/256.),256.),mod(g,256.))/255.;}`;
export const TEETH_FRAG_SURF = `{float td=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));if(uTE[33].w<=td)discard;
 sm=0.;sSheen=vec3(0.);sEm=vec3(0.);sh=0.;
 if(vUV.x<3.5){float ci=vUV.x-2.,s=vUV.y-80.-(vUV.y>83.5?5.:1.);
  sc=lin(rgb24(uTE[34].y))*(.92+.08*sin(s*90.+ci*7.))*mix(1.,.5,smoothstep(.4,.95,abs(s)))*mix(1.12,.9,abs(ci-.5)*2.);sr=.3;sSSS=1.;sEm=sc*.08;}
 else{int k=int((vUV.y-8.)*.5+1e-4);float t=clamp(vUV.y-8.-2.*float(k),0.,1.);vec4 E=uTE[k];int st=int(mod(E.x+.5,8.));int c=int(mod(E.x,64.)/8.+1e-4);
  float fl=floor(E.w+1e-4),fr=E.w-fl,ch=fr>0.?fr/.99:0.,wr=uTE[34].x;float j=float(k<16?k:k-16),back=smoothstep(2.5,7.,abs(j-7.5));
  vec3 tc=lin(rgb24(E.y));
  tc=mix(tc*vec3(.9,.82,.66),tc,smoothstep(.05,.45,t));
  tc=mix(tc,tc*vec3(.74,.8,.9),smoothstep(.72,1.,t)*(c==0?.7:.3));
  tc=mix(tc,lin(vec3(.74,.6,.38)),wr*.6*smoothstep(.8,1.,t));
  tc*=.94+.1*fract(sin(float(k)*12.9898)*43758.5453);tc*=mix(1.,.42,back);
  sc=tc;sr=mix(.12,.26,wr);sSSS=.45;sEm=tc*.04*(1.-back);
  if(st==2){sm=.9;sr=.24;sSSS=0.;}
  if(fl>.5){float ph=vUV.x>5.25?1.57:fract(vUV.x-4.)*6.2831853;
   float mk=(c==2||c==3)?smoothstep(.8,.92,t)*smoothstep(-.2,.4,sin(vUV.x*25.+float(k))):(1.-smoothstep(.12,.2,abs(t-.6)))*smoothstep(.55,.85,sin(ph));
   vec3 fc=fl>1.5?lin(vec3(.83,.63,.26)):lin(vec3(.34,.34,.36));sc=mix(sc,fc,mk);sm=mix(sm,.9,mk);sr=mix(sr,fl>1.5?.24:.36,mk);sSSS*=1.-mk;}
  if((ch>0.||st==5)&&t>.82){float bk=smoothstep(.82,.95,t)*(st==5?1.:.8);sc=mix(sc,lin(vec3(.72,.6,.42))*.9,bk*.6);sr=mix(sr,.55,bk);}}}`;
