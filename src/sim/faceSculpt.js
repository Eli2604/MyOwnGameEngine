/**
 * A face sculpted by sliders (the sculpting tool's face, the Rig's 😀 Face tab: rig/facePanel.js),
 * kept with the agent in his looks (`looks.face`) and compact: only what differs from the base face.
 * Pure data (no three.js): the figure turns it into one uniform array (`faceUniforms`, the operator
 * material's `uFX`: operator/faceRig.js FACE_VERT and FACE_SHAPE_GLSL move the head's vertices by
 * it, operator/garment.js paints the eyes, lips, teeth and brows by it), so every face is the same
 * shader program and no mesh of its own.
 *
 *  - **Eyes**: the iris's colour (its pattern, the limbal ring and the pupil drawn by the shader), the
 *    pupil's size (over the light's: operator/eyeLife.js), the sclera's tint (yellowed, bloodshot), a lazy eye (lazyX, lazyY,
 *    lazyLeft: one eye's aim off), the eyes' size, spacing, height and tilt,
 *    their shape (the upper lid's arc, the lower lid's, a hood over the lid, a monolid), the lashes'
 *    length, curl and density.
 *  - **Mouth**: its width, the upper and lower lip's fullness, the cupid's bow, the corners, the lips' colour.
 *  - **Teeth**: a teeth set by name (`teeth: 'anatomy/teeth/pirate'`: a 📦 library object of data only,
 *    people/body/teethSet.js: its shade, gaps, missing and gold teeth painted on the strip), and over it the sliders:
 *    their colour (white to stained), size, the gaps between them, missing teeth (0..9 the upper row from his
 *    right to his left, 10..19 the lower; given: in place of the set's); WP-HUMANTEETH the 12 further back (the molars,
 *    BACK_SLOTS) missing too: missingBack, the set's slots (0..31) given in place of the set's own there (the ICT head's
 *    and the close-up teeth's mesh fold them away; the far painted strip has only the 20, its mask bits those).
 *  - **Brows**: arch, angle (a peak), thickness, height, the gap between them, colour (null: his hair's).
 *  - **The rest**: the nose (length, width, bridge, tip), cheekbones, jaw, chin, ears (size, out),
 *    forehead, the face's width, age lines (over his age's).
 *  - **FEAT-349** (sim/headShape.js, src/files/rules/headShape.json): the eyes' opening (width, height) and the epicanthic
 *    fold, a brow ridge, a hooked nose, a pointed and a double chin, the ears' angle and height, sagging (his age adds it),
 *    the neck's muscles and Adam's apple, asymmetry (an amount by his seed, each side's own): the ICT head moved at rest
 *    (operator/ictHead.js ictHeadShape), not in the uniforms; the teeth's shade -1 bleached .. 0 natural .. 1 stained.
 *  - **FEAT-350** (sim/faceMakeup.js, src/files/rules/makeup.json): make-up and marks: mascara (and its smudge), blush, eyeshadow,
 *    lipstick (and gloss), freckles (an amount, density, size), pimples and warts (how many, their size, the warts' tint; by
 *    markSeed or his seed, or placed by hand: marks [{ k, x, y, s }]); their colours blushColor, shadowColor, lipstickColor.
 *  - **fem**: the woman's head (0 the man's .. 1 the woman's; null: by his body, sim/body.js preset
 *    'woman' → 1): her proportions as deltas over the sliders (FEM) and a softer brow ridge.
 *
 *   FACE_FIELDS, FACE_GROUPS   the sliders (key → { group, label, min, max })
 *   FACE_PRESETS               whole faces and parts (eye shapes, brow shapes, irises)
 *   normalizeFace(f)           → the compact face (null: the base)
 *   faceUniforms(f, ctx)       → Float32Array(FX_N * 4): the shader's uFX ({ woman, age })
 *   faceKey(f, ctx)            a short key (the hair's shells cached by it)
 *   faceTeeth(f)               his teeth on the painted strip: his teeth set's under his sliders
 *   missingSlots(f)            (WP-HUMANTEETH) every missing tooth by the set's slot (0..31): the strip's and the back ones
 *   withToothMissing(f, slot, gone)  the face with one tooth (any of the 32) missing or put back (missing or missingBack)
 *   (FEAT-337) face.mhEyes, face.mhTeeth: MakeHuman's eyes and teeth in place of the ICT head's own (operator/mhEyesTeeth.js)
 *   pupilScaleOf(f)            (FEAT-355) his pupil's ratio (pupilRatio) over the eye's own; his look limits: turn { yaw, up, down }
 *                              (sim/neckTurn.js normalizeLookMax), both kept by normalizeFace
 */
import { teethSet, teethSetId, stripOfSet, STRIP_SLOTS } from '../people/body/teethSet.js';
import { tongueSetId } from '../people/body/tongueSet.js';
import { headPresetId } from '../objects/headPreset.js';
import { SHAPE_FIELDS, shapeKey } from './headShape.js';
import { MAKEUP_FIELDS, MAKEUP_COLOURS, normalizeMakeup } from './faceMakeup.js';
import { LIP_FIELDS } from './lipCracks.js';
import { TEETH_VARY_FIELDS, normalizeTeethVary } from './teethVary.js';
import { normalizeLookMax } from './neckTurn.js';
import EYES from '../files/rules/eyes.json' with { type: 'json' };

export const FX_N = 14;

/** The sliders: key → [group, label, min, max] (each 0 at the base face but where noted). */
const F = (group, label, min = -1, max = 1) => ({ group, label, min, max });
export const FACE_FIELDS = {
  pupil: F('eyes', 'Pupil size'),
  sclera: F('eyes', 'Sclera: yellowed', 0, 1),
  scleraRed: F('eyes', 'Sclera: bloodshot', 0, 1),
  limbal: F('eyes', 'Limbal ring'),
  // (FEAT-348: a lazy eye, strabismus: one eye's aim off the other's, kept through every gaze; operator/eyeLife.js lazyOf, eyes.json aim.lazy)
  lazyX: F('eyes', 'Lazy eye: in .. out'),
  lazyY: F('eyes', 'Lazy eye: down .. up'),
  lazyLeft: F('eyes', 'Lazy eye: his right (0) .. his left (1)', 0, 1),
  eyeSize: F('eyes', 'Eye size'),
  eyeSpacing: F('eyes', 'Eye spacing'),
  eyeHeight: F('eyes', 'Eye height'),
  eyeTilt: F('eyes', 'Tilt (outer corner up)'),
  eyeOpen: F('eyes', 'Upper lid: arc'),
  eyeLower: F('eyes', 'Lower lid: arc'),
  hood: F('eyes', 'Hooded lid', 0, 1),
  monolid: F('eyes', 'Monolid', 0, 1),
  // (FEAT-233 T4: the lashes; length and curl move the lashes drawn at every tier, density the close eye's cards)
  lashLen: F('eyes', 'Lashes: length'),
  lashCurl: F('eyes', 'Lashes: curl'),
  lashDens: F('eyes', 'Lashes: density'),
  mouthWidth: F('mouth', 'Mouth width'),
  upperLip: F('mouth', 'Upper lip fullness'),
  lowerLip: F('mouth', 'Lower lip fullness'),
  bow: F('mouth', "Cupid's bow"),
  corners: F('mouth', 'Corners (down .. up)'),
  // (FEAT-349: 0 the natural off-white every head has, -1 bleached white, 1 stained: sim/headShape.js teethShadeRgb)
  teethShade: F('teeth', 'Teeth: bleached .. natural .. stained'),
  teethSize: F('teeth', 'Teeth size'),
  teethGap: F('teeth', 'Gaps between them', 0, 1),
  // (FEAT-376: crooked and uneven teeth by his seed on the ICT head, sim/teethVary.js; FEAT-373: the lips' lines, cracks, chapping, sim/lipCracks.js)
  ...TEETH_VARY_FIELDS,
  ...LIP_FIELDS,
  browArch: F('brows', 'Arch (straight .. arched)'),
  browAngle: F('brows', 'Angle (a peak)'),
  browThick: F('brows', 'Thickness'),
  browHeight: F('brows', 'Height'),
  browGap: F('brows', 'Gap between them'),
  noseLength: F('face', 'Nose length'),
  noseWidth: F('face', 'Nose width'),
  noseBridge: F('face', 'Nose bridge'),
  noseTip: F('face', 'Nose tip (up, out)'),
  cheekbones: F('face', 'Cheekbones'),
  jaw: F('face', 'Jaw width'),
  chin: F('face', 'Chin'),
  ears: F('face', 'Ears: size'),
  earsOut: F('face', 'Ears: out'),
  forehead: F('face', 'Forehead'),
  faceWidth: F('face', 'Face width'),
  lines: F('face', 'Age lines (over his age)'),
  fem: F('face', "Woman's head (0 man .. 1 woman)", 0, 1),
  // (FEAT-349, WP-FACESHAPE: the head's region moves, src/files/rules/headShape.json: the eyes' opening and fold, brow ridge,
  // hooked nose, pointed and double chin, the ears' angle and height, sagging, the neck, asymmetry; on the ICT head at rest)
  ...SHAPE_FIELDS,
  // (FEAT-350, WP-MAKEUP: make-up and marks, src/files/rules/makeup.json: mascara, blush, eyeshadow, lipstick, freckles, pimples,
  // warts; on the skin's shader, operator/faceMakeup.js, not in uFX)
  ...MAKEUP_FIELDS,
};
export const FACE_KEYS = Object.keys(FACE_FIELDS);
/** The colours (hex '#rrggbb'; null: the base's: the seed's iris, the skin's lips, his hair's brows). */
export const FACE_COLOURS = { iris: 'Iris', lips: 'Lips', brows: 'Brows', ...MAKEUP_COLOURS };
export const FACE_GROUPS = [
  ['eyes', '👁 Eyes'],
  ['mouth', '👄 Mouth and lips'],
  ['teeth', '🦷 Teeth'],
  ['brows', '〰 Eyebrows'],
  ['face', '👃 Nose, cheeks, jaw, ears'],
  ['neck', '🦒 Neck'],
  ['asym', '⚖ Asymmetry'],
  ['makeup', '💄 Make-up and marks'],
];
/** Teeth: 20 (10 a row), as the shader counts them (garment.js: across the arc, his right first). */
export const TEETH = 20;
/** (WP-HUMANTEETH) the set's slots (0..31, each row from his right) behind the strip's 20: each row's three molars at either end. */
export const BACK_SLOTS = Array.from({ length: 32 }, (_, i) => i).filter((i) => !STRIP_SLOTS.includes(i));

/** Irises (sRGB): what the swatches offer. */
export const IRISES = { brown: '#5a3a1e', dark: '#2e1d10', hazel: '#7a6a36', amber: '#a06a22', green: '#4f7a4a', blue: '#5a86b4', grey: '#8a96a0', violet: '#6a5a8c' };

/**
 * The presets: whole faces, and parts (an eye shape, a brow shape) laid over what is there
 * (`part: true`: only its own keys set).
 */
export const FACE_PRESETS = {
  base: { label: 'Base face', face: {} },
  woman: { label: "Woman's head", face: { fem: 1 } },
  delicate: { label: 'Delicate', face: { fem: 0.4, noseWidth: -0.4, noseLength: -0.3, jaw: -0.5, chin: -0.3, eyeSize: 0.3, upperLip: 0.2, lowerLip: 0.3, browThick: -0.3 } },
  rugged: { label: 'Rugged', face: { jaw: 0.8, chin: 0.6, cheekbones: 0.5, noseWidth: 0.4, noseBridge: 0.5, browThick: 0.6, browHeight: -0.5, browArch: -0.6, eyeSize: -0.2, forehead: -0.3 } },
  broad: { label: 'Broad', face: { faceWidth: 0.8, jaw: 0.6, noseWidth: 0.6, mouthWidth: 0.4, eyeSpacing: 0.4, ears: 0.3 } },
  narrow: { label: 'Narrow, long', face: { faceWidth: -0.7, jaw: -0.4, noseLength: 0.6, chin: 0.5, eyeSpacing: -0.4, mouthWidth: -0.3 } },
  // (their teeth: a teeth set, people/body/teethSet.js: the shade, gaps and missing ones these sliders had, and more)
  aged: { label: 'Weathered', face: { lines: 0.6, sclera: 0.45, scleraRed: 0.2, teeth: 'anatomy/teeth/old', hood: 0.5, lowerLip: -0.3, corners: -0.4 } },
  pirate: { label: 'Old salt', face: { lines: 0.5, teeth: 'anatomy/teeth/pirate', noseWidth: 0.5, noseTip: -0.3, browThick: 0.7, browAngle: 0.5, scleraRed: 0.35, sclera: 0.5 } },
  // (FEAT-349: made-up fantasy types, the asymmetry drawn from his seed)
  witch: { label: 'Witch', face: { noseHook: 0.9, noseLength: 0.7, noseTip: -0.5, chinPoint: 0.9, chin: 0.6, cheekbones: 0.6, faceWidth: -0.4, jaw: -0.4, lines: 0.8, sag: 0.6, asym: 0.5, browArch: 0.4, browThick: -0.3, upperLip: -0.4, lowerLip: -0.3, corners: -0.4, eyeWidth: -0.2, teethShade: 0.7, scleraRed: 0.2, warts: 0.5, wartSize: 0.6, wartTint: 0.55 } },
  ogre: { label: 'Ogre', face: { browRidge: 1, browThick: 0.8, browHeight: -0.5, jaw: 1, faceWidth: 0.9, chin: 0.5, doubleChin: 0.5, ears: 0.9, earsOut: 0.7, earAngle: -0.4, noseWidth: 1, noseLength: 0.4, noseBridge: -0.4, eyeWidth: -0.3, eyeOpening: -0.3, eyeSize: -0.3, mouthWidth: 0.6, lowerLip: 0.6, neckMuscles: 0.9, adamsApple: 0.6, asym: 0.35, teethShade: 0.6, teethGap: 0.4, lines: 0.3, warts: 0.34, wartSize: 0.85, wartTint: 0.3, pimples: 0.25 } },
  // the eyes' shapes
  almond: { label: 'Almond eyes', part: true, face: { eyeOpen: -0.15, eyeLower: -0.25, eyeTilt: 0.35, hood: 0, monolid: 0 } },
  round: { label: 'Round eyes', part: true, face: { eyeOpen: 0.7, eyeLower: 0.6, eyeTilt: 0, hood: 0, monolid: 0 } },
  hooded: { label: 'Hooded eyes', part: true, face: { eyeOpen: -0.1, eyeLower: 0, hood: 0.85, monolid: 0 } },
  mono: { label: 'Monolid', part: true, face: { eyeOpen: -0.35, eyeLower: -0.2, eyeTilt: 0.3, hood: 0.35, monolid: 1 } },
  // (FEAT-349: the East Asian eye: the fold over the inner corner, the opening lower, the outer corner up)
  eastAsian: { label: 'East Asian eyes', part: true, face: { epicanthic: 0.85, eyeOpening: -0.45, eyeWidth: 0.1, eyeTilt: 0.25, hood: 0.3, monolid: 0.6 } },
  // the brows' shapes
  straight: { label: 'Straight brows', part: true, face: { browArch: -0.9, browAngle: 0 } },
  arched: { label: 'Arched brows', part: true, face: { browArch: 0.9, browAngle: 0 } },
  angled: { label: 'Angled brows', part: true, face: { browArch: -0.2, browAngle: 0.9 } },
};
export const FACE_PRESET_KEYS = Object.keys(FACE_PRESETS);

/** The woman's head: what fem 1 adds to the sliders (her proportions, jaw and brow, lips). */
export const FEM = {
  jaw: -0.6, chin: -0.35, noseWidth: -0.4, noseLength: -0.3, noseBridge: -0.35, noseTip: 0.3, cheekbones: 0.35,
  upperLip: 0.45, lowerLip: 0.4, bow: 0.4, mouthWidth: -0.1, eyeSize: 0.3, eyeOpen: 0.15, browHeight: 0.45,
  browThick: -0.55, browArch: 0.5, faceWidth: -0.3, forehead: 0.35, ears: -0.25,
};

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const HEX = /^#?([0-9a-f]{6})$/i;
const hexOf = (v) => {
  const m = HEX.exec(String(v ?? ''));
  return m ? '#' + m[1].toLowerCase() : null;
};
const lin = (hex) => {
  const v = parseInt(hex.slice(1), 16);
  return [16, 8, 0].map((b) => Math.pow(((v >> b) & 255) / 255, 2.2));
};

/** A face made whole: the sliders in range (2 decimals), the colours hex, its teeth and tongue sets' ids, the missing teeth sorted; only what is set. null: the base. */
export function normalizeFace(f) {
  if (!f || typeof f !== 'object') return null;
  const o = {};
  for (const k of FACE_KEYS) {
    const v = f[k];
    if (!Number.isFinite(v)) continue;
    const D = FACE_FIELDS[k];
    const x = +clamp(v, D.min, D.max).toFixed(2);
    // (fem: 0 is kept, a man's head under a woman's body)
    if (x !== 0 || k === 'fem') o[k] = x;
  }
  for (const k of Object.keys(FACE_COLOURS)) {
    const h = hexOf(f[k]);
    if (h) o[k] = h;
  }
  const t = teethSetId(f.teeth);
  if (t) o.teeth = t;
  // (his tongue set, FEAT-233 T9: people/body/tongueSet.js)
  const tg = tongueSetId(f.tongue);
  if (tg) o.tongue = tg;
  // (his head preset, FEAT-248: objects/headPreset.js, the ICT head's identity under the sliders)
  const hp = headPresetId(f.head);
  if (hp) o.head = hp;
  if (Array.isArray(f.missing)) {
    const m = [...new Set(f.missing.filter((i) => Number.isInteger(i) && i >= 0 && i < TEETH))].sort((a, b) => a - b);
    // (with a set: [] kept, every tooth there in place of the set's missing ones)
    if (m.length || t) o.missing = m;
  }
  // (WP-HUMANTEETH: the back teeth missing, by the set's slot; with a set: [] kept, every one there)
  if (Array.isArray(f.missingBack)) {
    const m = [...new Set(f.missingBack.filter((i) => BACK_SLOTS.includes(i)))].sort((a, b) => a - b);
    if (m.length || t) o.missingBack = m;
  }
  // (FEAT-350: the marks' seed and the hand-placed pimples and warts, sim/faceMakeup.js)
  Object.assign(o, normalizeMakeup(f));
  // (FEAT-376: his own teeth turned, shifted, longer or shorter; his braces; FEAT-373 his lips kept from the weather: sim/teethVary.js)
  Object.assign(o, normalizeTeethVary(f));
  // (FEAT-355: his own pupil's size (eyes.json pupilRatio) and his own look limits (neckTurn.json look.person))
  if (Number.isFinite(f.pupilRatio)) o.pupilRatio = +clamp(f.pupilRatio, EYES.pupilRatio.min, EYES.pupilRatio.max).toFixed(3);
  const tl = normalizeLookMax(f.turn);
  if (tl) o.turn = tl;
  // (FEAT-337, WP-HEADID: MakeHuman's CC0 eyes and teeth in place of the ICT head's own, painted his: operator/mhEyesTeeth.js)
  for (const k of ['mhEyes', 'mhTeeth']) if (f[k] === true || f[k] === 1) o[k] = true;
  return Object.keys(o).length ? o : null;
}
/** The pupil ratio's rules (eyes.json pupilRatio: base, min, max, step). */
export const PUPIL_RATIO = EYES.pupilRatio;
/** His pupil's size ratio (face.pupilRatio) over the eye's own: the scale on the pupil the light gives (1: his eye's own). */
export const pupilScaleOf = (f) => (Number.isFinite(f?.pupilRatio) ? clamp(f.pupilRatio, EYES.pupilRatio.min, EYES.pupilRatio.max) / EYES.pupilRatio.base : 1);

/** A preset laid over a face (a part: over it; a whole face: in its place, its colours kept). */
export function applyFacePreset(f, k) {
  const P = FACE_PRESETS[k];
  if (!P) return normalizeFace(f);
  if (P.part) return normalizeFace({ ...(f ?? {}), ...P.face });
  const keep = {};
  // (his colours, and FEAT-355 his pupil's size and his look limits: not the face's shape)
  for (const c of [...Object.keys(FACE_COLOURS), 'pupilRatio', 'turn', 'mhEyes', 'mhTeeth']) if (f?.[c] != null) keep[c] = f[c];
  return normalizeFace({ ...keep, ...P.face });
}

/** How much of the woman's head (fem): his face's own, else by his body (ctx.woman). */
export const femOf = (f, ctx = {}) => (Number.isFinite(f?.fem) ? clamp(f.fem, 0, 1) : ctx.woman ? 1 : 0);

/** A slider's value as the shader gets it: his own plus the woman's head's (fem × FEM), in its range. */
export function faceValue(f, k, ctx = {}) {
  const D = FACE_FIELDS[k];
  return clamp((Number.isFinite(f?.[k]) ? f[k] : 0) + femOf(f, ctx) * (FEM[k] ?? 0), D.min, D.max);
}

/**
 * His teeth on the painted strip: his teeth set's (people/body/teethSet.js stripOfSet; none, or not read yet: the
 * base's, all 0) with his sliders over it (a slider set, or `missing`, wins). → { shade, size, gap, missing, gold }.
 */
export function faceTeeth(f) {
  const S = f?.teeth ? teethSet(f.teeth) : null;
  const st = S ? stripOfSet(S) : { missing: [], gold: [], shade: 0, size: 0, gap: 0 };
  const own = (k, d) => (Number.isFinite(f?.[k]) ? faceValue(f, k) : d);
  const missing = Array.isArray(f?.missing) ? f.missing : st.missing;
  return { shade: own('teethShade', st.shade), size: own('teethSize', st.size), gap: own('teethGap', st.gap), missing, gold: st.gold.filter((k) => !missing.includes(k)) };
}

/** (WP-HUMANTEETH) his missing back teeth (BACK_SLOTS): his face's (missingBack) given, else his teeth set's (state missing). */
export function backMissing(f) {
  if (Array.isArray(f?.missingBack)) return f.missingBack.filter((i) => BACK_SLOTS.includes(i));
  const S = f?.teeth ? teethSet(f.teeth) : null;
  return BACK_SLOTS.filter((i) => S?.slots?.[i]?.state === 'missing');
}
/** (WP-HUMANTEETH) every missing tooth by the set's slot (0..31): the strip's (faceTeeth: his or his set's) and the back ones. → a Set. */
export function missingSlots(f) {
  return new Set([...faceTeeth(f).missing.map((k) => STRIP_SLOTS[k]).filter((i) => i != null), ...backMissing(f)]);
}
/**
 * (WP-HUMANTEETH) the face with tooth slot (the set's 0..31, each row from his right, the upper first) missing (gone true) or
 * put back: a strip tooth in face.missing (0..19), a molar behind them in face.missingBack (the rest of each list as shown now:
 * his set's until one is toggled). → a face (not normalised).
 */
export function withToothMissing(f, slot, gone) {
  const k = STRIP_SLOTS.indexOf(slot);
  if (k >= 0) {
    const m = new Set(faceTeeth(f).missing);
    gone ? m.add(k) : m.delete(k);
    return { ...(f ?? {}), missing: [...m].sort((a, b) => a - b) };
  }
  if (!BACK_SLOTS.includes(slot)) return f;
  const m = new Set(backMissing(f));
  gone ? m.add(slot) : m.delete(slot);
  return { ...(f ?? {}), missingBack: [...m].sort((a, b) => a - b) };
}

/**
 * The shader's uniform array (FX_N vec4s; operator/faceRig.js and garment.js read it by these slots):
 *  0 iris rgb (linear), iris on · 1 pupil, sclera, scleraRed, limbal · 2 eyeSize, eyeSpacing, eyeHeight, eyeTilt
 *  3 eyeOpen, eyeLower, hood, monolid · 4 mouthWidth, upperLip, lowerLip, bow · 5 lips rgb, lips on
 *  6 corners, teethShade, teethSize, teethGap · 7 missing (a bit a tooth), browArch, browAngle, browThick
 *  8 browHeight, browGap, brows on, lines · 9 brows rgb, fem · 10 noseLength, noseWidth, noseBridge, noseTip
 *  11 cheekbones, jaw, chin, ears · 12 earsOut, forehead, faceWidth, gold teeth (a bit a tooth) · 13 lashLen, lashCurl, lashDens, 0
 *  (the teeth's, 6 and 7 and 12.w: faceTeeth, his teeth set's under his sliders)
 */
export function faceUniforms(f, ctx = {}, out = new Float32Array(FX_N * 4)) {
  out.fill(0);
  const v = (k) => faceValue(f, k, ctx);
  const put = (slot, a, b, c, d) => out.set([a, b, c, d], slot * 4);
  if (f?.iris) put(0, ...lin(f.iris), 1);
  put(1, v('pupil'), v('sclera'), v('scleraRed'), v('limbal'));
  put(2, v('eyeSize'), v('eyeSpacing'), v('eyeHeight'), v('eyeTilt'));
  put(3, v('eyeOpen'), v('eyeLower'), v('hood'), v('monolid'));
  put(4, v('mouthWidth'), v('upperLip'), v('lowerLip'), v('bow'));
  if (f?.lips) put(5, ...lin(f.lips), 1);
  const T = faceTeeth(f);
  put(6, v('corners'), T.shade, T.size, T.gap);
  let bits = 0, gold = 0;
  for (const i of T.missing) bits |= 1 << i;
  for (const i of T.gold) gold |= 1 << i;
  put(7, bits, v('browArch'), v('browAngle'), v('browThick'));
  put(8, v('browHeight'), v('browGap'), f?.brows ? 1 : 0, v('lines'));
  if (f?.brows) out.set(lin(f.brows), 36);
  out[39] = femOf(f, ctx);
  put(10, v('noseLength'), v('noseWidth'), v('noseBridge'), v('noseTip'));
  put(11, v('cheekbones'), v('jaw'), v('chin'), v('ears'));
  put(12, v('earsOut'), v('forehead'), v('faceWidth'), gold);
  put(13, v('lashLen'), v('lashCurl'), v('lashDens'), 0);
  return out;
}
/** Is a uniform array the base face's (every slot 0)? */
export const isBaseFace = (FX) => !FX || FX.every((x) => x === 0);
/** A short key for a face as drawn (his own and the woman's head): '' the base. */
export function faceKey(f, ctx = {}) {
  const U = faceUniforms(f, ctx);
  // (FEAT-349: the head's region moves too, sim/headShape.js: they are not in the uniforms)
  const S = shapeKey(f, ctx);
  return (isBaseFace(U) ? '' : Array.from(U, (x) => +x.toFixed(3)).join(',')) + (S ? '|' + S : '');
}
