import { AGE_MAX } from './ageYears.js';
import SCULPT from '../files/rules/bodySculpt.json' with { type: 'json' };
/**
 * A man's body from the inside out, its second layer (the sculpting tool's phase 2, PLAN3 CM):
 * the muscle over his bones, the fat over his muscle and the skin over all of it. Kept in his body
 * (sim/body.js `B.layers`), so it travels where the body does: the agent, the squad's men, the
 * world's man, his figure and his anatomy.
 *
 *  - **Muscle**: per group (MUSCLES: neck, shoulders, chest, biceps, triceps, forearms, back, core,
 *    glutes, quads, hamstrings, calves) its volume (−1 wasted .. 0 the average man's .. +1 a
 *    bodybuilder's) and definition (0 smooth .. 1 every muscle drawn: shown as much as his fat lets it).
 *  - **Fat**: his body fat (`total`, a fraction: 0.04 a lean athlete .. 0.18 the average man ..
 *    0.45 obese) and where it sits (FAT_REGIONS: belly, hips, buttocks, thighs, chest, arms,
 *    face and neck; 1 the average share).
 *  - **Skin**: what shows on it: veins (the forearms, the backs of the hands, the neck: by default
 *    by his leanness and muscle), tendons, age; scars (segments on the body, in the figure's bind space).
 *
 * What follows from them, each worked out once per body (none of it a frame):
 *  - the surface: `surfaceWeights` gives each vertex of the shared sculpt its share of every group
 *    and region (by where it is on the body: its region and place along a limb, its facing); a body's
 *    displacement along the normal is those shares times his values (operator/sculptLayers.js bakes it
 *    into his own copy of the meshes near the camera, a coarse one further off);
 *  - the anatomy (sim/anatomy.js): the depth of muscle and fat over every bone, vessel and organ
 *    (`tissueOf`): a heavy man's limbs are wider and their arteries deeper under the skin, so a round
 *    or a blade meets more before it reaches them;
 *  - his mass and strength (`layersStats`, sim/body.js bodyStats).
 */

/** The muscle groups: label, the UI's group, how far the surface moves at volume 1 (m), the anatomy segments it fills (share of each), its share of the skeletal muscle. */
export const MUSCLES = {
  // (thick: at a belly's middle, where its form (surfaceWeights) is 1; a bodybuilder's arm ~2.5 cm thicker all round than the average man's)
  neck: { label: 'Neck', group: 'Head and trunk', thick: 0.016, segs: { neck: 1 }, mass: 0.04 },
  deltoids: { label: 'Shoulders (deltoids)', group: 'Arms', thick: 0.026, segs: { upperArm: 0.3, chest: 0.15 }, mass: 0.06 },
  chest: { label: 'Chest (pectorals)', group: 'Head and trunk', thick: 0.022, segs: { chest: 0.45 }, mass: 0.07 },
  biceps: { label: 'Biceps', group: 'Arms', thick: 0.028, segs: { upperArm: 0.45 }, mass: 0.04 },
  triceps: { label: 'Triceps', group: 'Arms', thick: 0.026, segs: { upperArm: 0.45 }, mass: 0.05 },
  forearms: { label: 'Forearms', group: 'Arms', thick: 0.018, segs: { foreArm: 1, hand: 0.3 }, mass: 0.05 },
  lats: { label: 'Back (lats, traps)', group: 'Head and trunk', thick: 0.03, segs: { chest: 0.4, abdomen: 0.25 }, mass: 0.12 },
  abs: { label: 'Core (abs, obliques)', group: 'Head and trunk', thick: 0.012, segs: { abdomen: 0.75 }, mass: 0.08 },
  glutes: { label: 'Glutes', group: 'Legs', thick: 0.03, segs: { pelvis: 1 }, mass: 0.1 },
  quads: { label: 'Thighs: quads', group: 'Legs', thick: 0.034, segs: { thigh: 0.55 }, mass: 0.17 },
  hamstrings: { label: 'Thighs: hamstrings', group: 'Legs', thick: 0.026, segs: { thigh: 0.45 }, mass: 0.12 },
  calves: { label: 'Calves', group: 'Legs', thick: 0.026, segs: { shin: 1 }, mass: 0.1 },
};
export const MUSCLE_KEYS = Object.keys(MUSCLES);
/** Where fat sits: label, its average thickness there (m, the average man's), the anatomy segments it covers (share). 'general': everywhere else. */
export const FAT_REGIONS = {
  belly: { label: 'Belly', thick: 0.04, segs: { abdomen: 1 } },
  hips: { label: 'Hips (flanks)', thick: 0.026, segs: { pelvis: 0.5 } },
  // (PLAN3 FH: the seat and the thighs their own; what was 'Hips and seat' is these three, each at the hips' value where a file gives no more)
  buttocks: { label: 'Buttocks', thick: 0.026, segs: { pelvis: 0.5 }, from: 'hips' },
  thighs: { label: 'Thighs', thick: 0.026, segs: { thigh: 0.4 }, from: 'hips' },
  chest: { label: 'Chest (breasts)', thick: 0.018, segs: { chest: 0.6 }, max: 3 },
  arms: { label: 'Arms', thick: 0.01, segs: { upperArm: 1, foreArm: 0.5 } },
  face: { label: 'Face and neck',thick: 0.005, segs: { head: 0.6, neck: 0.8 } },
};
export const FAT_KEYS = Object.keys(FAT_REGIONS);
/**
 * The surface's channels, in order: every muscle group, then every fat region, then the general fat, then the arms' envelope
 * (FEAT-495, WP-SCRIPTRUN4: the upper arm's and the forearm's share of a slimmer arm's even loss of girth: bodySculpt.json
 * surface.envelope).
 */
export const ENV_KEYS = ['env:upperArm', 'env:foreArm'];
export const CHANNELS = [...MUSCLE_KEYS, ...FAT_KEYS.map((k) => 'fat:' + k), 'fat:general', ...ENV_KEYS];
export const NCH = CHANNELS.length;
/** Where the fat channels end (the envelope's begin). */
const NFAT_END = NCH - ENV_KEYS.length;
const GENERAL_FAT = 0.006; // (m: what is under the skin everywhere, the average man's)
/** The average man's body fat. */
export const AVG_FAT = 0.18;
export const FAT_RANGE = [0.04, 0.45];
export const MAX_SCARS = 4;

/** The average man's layers (what null means). */
export const LAYERS_AVG = { muscle: Object.fromEntries(MUSCLE_KEYS.map((k) => [k, { v: 0, d: 0.3 }])), fat: { total: AVG_FAT, ...Object.fromEntries(FAT_KEYS.map((k) => [k, 1])) }, skin: { veins: null, tendons: null, age: null, scars: [] } };

/**
 * Presets: whole builds to start from (what is not given: the average man's), each its own silhouette.
 * bones: a skeleton preset (sim/body.js BODY_PRESETS) the Rig's sculpt panel sets with it.
 */
export const LAYER_PRESETS = {
  average: { label: 'Average (18 % fat)' },
  skinny: { label: 'Skinny (8 %)', fat: { total: 0.08, belly: 0.6, hips: 0.6 }, muscle: { all: { v: -0.75, d: 0.15 } } },
  lean: { label: 'Lean (10 %)', fat: { total: 0.1 }, muscle: { all: { v: 0.1, d: 0.55 } } },
  athletic: { label: 'Athletic (11 %)', fat: { total: 0.11 }, muscle: { all: { v: 0.5, d: 0.65 }, deltoids: { v: 0.6, d: 0.7 }, lats: { v: 0.6, d: 0.65 } } },
  bodybuilder: { label: 'Bodybuilder (6 %)', fat: { total: 0.06 }, muscle: { all: { v: 1, d: 0.95 } }, skin: { veins: 0.9 } },
  heavy: { label: 'Heavy (30 %)', bones: 'heavy', fat: { total: 0.3, belly: 1.3 }, muscle: { all: { v: 0.2, d: 0.1 } } },
  obese: { label: 'Obese (40 %)', fat: { total: 0.4, belly: 1.6, hips: 1.3, chest: 1.5, arms: 1.3, face: 1.5 }, muscle: { all: { v: 0, d: 0 } } },
  old: { label: 'Old (22 %)', fat: { total: 0.22, belly: 1.4, arms: 1.2, chest: 1.3 }, muscle: { all: { v: -0.55, d: 0.1 }, chest: { v: -0.7, d: 0 } }, skin: { age: 0.9, veins: 0.5 } },
  woman: { label: 'Woman (26 %)', bones: 'woman', fat: { total: 0.26, chest: 3, hips: 1.6, belly: 0.75, arms: 1.15 }, muscle: { all: { v: -0.35, d: 0.2 }, neck: { v: -0.6, d: 0.1 }, deltoids: { v: -0.45, d: 0.2 }, lats: { v: -0.5, d: 0.2 } }, skin: { veins: 0.1, tendons: 0.2 } },
};
export const LAYER_PRESET_KEYS = Object.keys(LAYER_PRESETS);

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const num = (v, d) => (Number.isFinite(v) ? v : d);
const r3 = (v) => Math.round(v * 1000) / 1000;

/**
 * Layers made whole: every value a finite number in its range; null when they are the average
 * man's (nothing to keep, nothing to do). Muscles given as { all: { v, d } } fill every group.
 */
export function normalizeLayers(L) {
  if (!L || typeof L !== 'object') return null;
  const A = LAYERS_AVG;
  const all = L.muscle?.all;
  const muscle = {};
  for (const k of MUSCLE_KEYS) {
    const m = L.muscle?.[k] ?? all ?? {};
    muscle[k] = { v: r3(clamp(num(m.v, all?.v ?? 0), -1, 1)), d: r3(clamp(num(m.d, all?.d ?? A.muscle[k].d), 0, 1)) };
  }
  const fat = { total: r3(clamp(num(L.fat?.total, AVG_FAT), FAT_RANGE[0], FAT_RANGE[1])) };
  // (a region split off another later (the seat and the thighs off the hips): an older file's value for the one is all three's)
  for (const k of FAT_KEYS) fat[k] = r3(clamp(num(L.fat?.[k], num(L.fat?.[FAT_REGIONS[k].from], 1)), 0, FAT_REGIONS[k].max ?? 2));
  const opt = (v) => (v == null || !Number.isFinite(v) ? null : r3(clamp(v, 0, 1)));
  const scars = (Array.isArray(L.skin?.scars) ? L.skin.scars : [])
    .filter((s) => Array.isArray(s) && s.length >= 7 && s.every(Number.isFinite))
    .slice(0, MAX_SCARS)
    .map((s) => [...s.slice(0, 6).map((x) => Math.round(x * 10000) / 10000), r3(clamp(s[6], 0.002, 0.03))]);
  // (FEAT-360: the skin's age past 85 years, ageYears.json: above 1 on the adult line; a child's skin is none, a young man's)
  const age = L.skin?.age == null || !Number.isFinite(L.skin.age) ? null : r3(clamp(L.skin.age, 0, AGE_MAX));
  const skin = { veins: opt(L.skin?.veins), tendons: opt(L.skin?.tendons), age, scars };
  // (FEAT-379 stage 2: the body hair's growth, sim/bodyHair.js; kept only when set: none is his sex's own)
  const hair = opt(L.skin?.hair);
  if (hair != null) skin.hair = hair;
  const out = { muscle, fat, skin };
  return isAverageLayers(out) ? null : out;
}
/** A preset's layers (normalized; the average: null). */
export function layersPreset(k) {
  const P = LAYER_PRESETS[k] ?? {};
  return normalizeLayers({ muscle: P.muscle, fat: P.fat, skin: P.skin });
}
function isAverageLayers(L) {
  if (!L) return true;
  for (const k of MUSCLE_KEYS) if (L.muscle[k].v !== 0 || L.muscle[k].d !== LAYERS_AVG.muscle[k].d) return false;
  if (L.fat.total !== AVG_FAT) return false;
  for (const k of FAT_KEYS) if (L.fat[k] !== 1) return false;
  return L.skin.veins == null && L.skin.tendons == null && L.skin.age == null && L.skin.hair == null && !L.skin.scars.length;
}
/** Layers or the average man's (never null). */
export const layersOf = (L) => L ?? LAYERS_AVG;
/** A short key for caching what follows from the layers ('' the average man's). */
export function layersKey(L) {
  if (!L) return '';
  return MUSCLE_KEYS.map((k) => L.muscle[k].v + '/' + L.muscle[k].d).join(',') + '|' + L.fat.total + ',' + FAT_KEYS.map((k) => L.fat[k]).join(',');
}
/** What changes the shape (not the skin's detail): the key the surface bake is cached by. */
export const shapeKey = layersKey;

/** His leanness (0 average or fatter .. 1 very lean): what lets muscle and veins show. */
export const leanness = (L) => clamp((0.2 - layersOf(L).fat.total) / 0.14, 0, 1);
/**
 * The skin's detail as drawn (each 0..1): veins (given, or by his leanness and the forearms' and
 * neck's muscle), tendons (given, or by leanness), age (given, or none: his looks' age stays the face's).
 */
export function skinDetail(L) {
  const A = layersOf(L);
  const lean = leanness(A);
  const mus = Math.max(0, (A.muscle.forearms.v + A.muscle.biceps.v + A.muscle.neck.v) / 3);
  const fatK = clamp((A.fat.total - 0.2) / 0.12, 0, 1);
  const veins = A.skin.veins ?? clamp(0.12 + 0.55 * lean + 0.45 * mus - 0.3 * fatK, 0, 1);
  const tendons = A.skin.tendons ?? clamp(0.15 + 0.7 * lean - 0.3 * fatK, 0, 1);
  return { veins: r3(veins), tendons: r3(tendons), age: A.skin.age ?? 0, scars: A.skin.scars };
}

/* ---------- the body's surface: each vertex's share of every channel ---------- */
const sm = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** 1 between b and c, falling to 0 at a and d (smooth). */
const win = (x, a, b, c, d) => sm(a, b, x) * (1 - sm(c, d, x));
/** A bump over [a, b] (its shoulders a quarter of it). */
const bump = (x, a, b) => win(x, a, a + 0.25 * (b - a), b - 0.25 * (b - a), b);
const CH = Object.fromEntries(CHANNELS.map((k, i) => [k, i]));
// (WP-BODYFIX: the pecs' plate, the deltoid's cap off the armpit, the elbow's crease: src/files/rules/bodySculpt.json shape)
const PEC = SCULPT.shape.pec, DEL = SCULPT.shape.deltoid, CRE = SCULPT.shape.crease, LEAN_CHEST = SCULPT.shape.leanChest, FAT_CHEST = CH['fat:chest'], MUS_CHEST = CH.chest;
// (FEAT-495, WP-SCRIPTRUN4: a slimmer arm's even loss of girth, bodySculpt.json surface.envelope; the arm's muscles and fat it stands for)
const ENV = SCULPT.surface.envelope, ENV_U = CH['env:upperArm'], ENV_F = CH['env:foreArm'], FAT_ARMS = CH['fat:arms'];
const ENV_SEG = [ENV.upper, ENV.fore], ENV_MUS = Uint8Array.from(MUSCLE_KEYS, (k) => (ENV_SEG.some((e) => e.muscles[k] > 0) ? 1 : 0));
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const nrm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
/**
 * The joints the arms are measured by: { R: { S, E, W }, L: { S, E, W } } (shoulder, elbow, wrist
 * in the sculpt's bind pose, m), from operator/rig.js REST. The arms' bend tells where the biceps is
 * (the inside of the elbow), whatever pose the sculpt holds them in.
 */
export function armFrames(J) {
  const out = {};
  for (const s of ['R', 'L']) {
    const { S, E, W } = J[s];
    const u = nrm(sub(E, S)), f = nrm(sub(W, E));
    // the bend: the forearm's direction across the upper arm (the biceps' side)
    let b = sub(f, u.map((x) => x * dot(f, u)));
    if (Math.hypot(...b) < 1e-3) b = [0, 0, 1];
    b = nrm(b);
    const side = s === 'R' ? -1 : 1;
    // out from the body across each bone
    const outU = nrm(sub([side, 0, 0], u.map((x) => x * u[0] * side)));
    out[s] = { S, E, W, u, f, b, lu: Math.hypot(...sub(E, S)), lf: Math.hypot(...sub(W, E)), outU };
  }
  return out;
}
/**
 * A vertex's share of every channel (out: Float32Array NCH, 0..1). p, n: its place and normal in the
 * sculpt's bind pose (the average man standing, facing +z, +x his left; a garment's vertex: the point
 * of the skin under it); g: [region, along] (operator/rig.js skinWeights' aG: 0 the trunk, 1 an arm
 * (0 the shoulder, 1 the elbow, 2 the wrist), 2 a leg (below 0 the seat, 1 the knee, 2 the ankle),
 * 3 the head, 4 a hand); F: armFrames.
 *
 * Each muscle's share is the form of its belly over the skeleton, as anatomy has it (1 where it is
 * thickest, falling to 0 at its edges and into its tendons), so a volume grows it as that muscle
 * grows and a definition draws its edges: the pectorals a fan from the sternum to the arm, the lower
 * edge a shelf; the deltoids caps; the biceps and triceps bellies with tendons to the elbow; the lats
 * the back's V and the trapezius' diamond; the abs' six blocks (the tendinous lines between them) and
 * the obliques; the glutes; the quads' sweep and the teardrop over the knee; the calves' two heads.
 * Fat sits where it does: the belly and the flanks, the hips, seat and outer thighs, the chest, the
 * backs of the arms, the cheeks and under the chin.
 */
export function surfaceWeights(p, n, g, F, out) {
  out.fill(0);
  const rg = Math.round(g[0]), t = g[1];
  const ax = Math.abs(p[0]), y = p[1], z = p[2];
  const sx = p[0] < 0 ? -1 : 1;
  const front = sm(-0.05, 0.5, n[2]), back = sm(-0.05, 0.5, -n[2]);
  const side = 1 - Math.min(1, Math.abs(n[2]) * 1.4);
  if (rg === 0 || (rg === 2 && t < 0.15)) {
    // the seat: a dome each side (the trunk's and the thighs' tops alike)
    out[CH.glutes] = dome((ax - 0.075) / 0.09, (y - 0.875) / 0.105) * sm(-0.35, 0.25, -n[2]);
    // (the flanks the hips'; what the seat adds over them the buttocks': the two add up to what 'hips and seat' was)
    const hip = dome((ax - 0.13) / 0.085, (y - 0.9) / 0.12) * Math.min(1, side + back);
    out[CH['fat:hips']] = hip;
    out[CH['fat:buttocks']] = Math.max(0, dome((ax - 0.07) / 0.1, (y - 0.86) / 0.1) * back * 0.8 - hip);
  }
  if (rg === 0) {
    // the pectorals: a fan from the sternum (its lower edge a shelf, rising towards the armpit) to the arm
    const u = ax / 0.165;
    const yLow = PEC.low[0] + PEC.low[1] * Math.pow(Math.min(u, 1.2), 1.2) - PEC.low[2] * 4 * Math.max(0, u * (1 - u)), yHigh = PEC.high[0] - PEC.high[1] * u * u;
    const v = (y - yLow) / Math.max(0.03, yHigh - yLow);
    // (FEAT-379 stage 2: a flatter plate, its lower edge a softer fold. WP-BODYFIX, the lead's shot after it: still two round
    // masses low on the chest with a crease under each: the plate's lower edge down to under the nipple's line (it had begun
    // above the nipple's line, the lean man's chest fat taken off under it a trench), even over its height (no fuller
    // bottom), its lower edge's fade long: src/files/rules/bodySculpt.json shape.pec)
    const pv = sm(PEC.fadeLow[0], PEC.fadeLow[1], v) * (1 - sm(PEC.fadeHigh[0], PEC.fadeHigh[1], v));
    const pu = (0.35 + 0.65 * sm(0, 0.06, ax)) * (1 - 0.75 * sm(0.75, 1.12, u));
    // (by the facing only to keep it off the back: the nipple's own small normals, read sharply, punched 6 mm pits in the plate)
    out[CH.chest] = pv * pu * sm(-0.75, -0.15, n[2]) * (z > -0.03 ? 1 : 0);
    // (the serratus under the armpit: three fingers on the side's ribs)
    const ser = win(ax, 0.11, 0.13, 0.155, 0.17) * win(y, 1.13, 1.15, 1.22, 1.25) * sm(0.35, 0.8, Math.abs(n[0])) * sm(-0.1, 0.3, n[2]) * sm(0.3, 0.8, 0.5 + 0.5 * Math.cos(((y - 1.14) / 0.032) * Math.PI * 2 + ax * 30));
    out[CH.chest] = Math.max(out[CH.chest], ser * 0.35);
    // the abs: the rectus' blocks (the tendinous lines across, the linea alba down the middle) and the obliques
    const colX = (0.55 + 0.45 * sm(0.004, 0.02, ax)) * (1 - sm(0.06, 0.085, ax));
    let rows = sm(0.925, 0.97, y) * (1 - sm(1.17, 1.215, y));
    for (const yk of [1.055, 1.115, 1.168]) rows *= 1 - 0.55 * Math.exp(-(((y - yk) / 0.0075) ** 2));
    const rect = colX * rows * sm(0.15, 0.6, n[2]);
    const obl = win(ax, 0.08, 0.11, 0.15, 0.175) * win(y, 0.92, 0.97, 1.12, 1.18) * sm(-0.1, 0.45, Math.abs(n[0])) * 0.85;
    out[CH.abs] = Math.max(rect, obl);
    // the back: the lats' V (wide under the armpit, narrowing to the waist) and the trapezius' diamond
    const f = sm(1.0, 1.3, y);
    const xin = 0.035 + 0.035 * f, xout = 0.125 + 0.05 * f;
    const lv = (ax - xin) / (xout - xin);
    const lat = sm(-0.05, 0.25, lv) * (1 - sm(0.92, 1.12, lv)) * (0.35 + 0.65 * Math.max(0, Math.min(1, lv))) * sm(0.97, 1.08, y) * (1 - sm(1.28, 1.36, y)) * sm(-0.55, 0.05, -n[2]) * (1 - sm(-0.01, 0.05, z)); // (not round the front: the armpit's fold faces sideways there)
    const w = y >= 1.42 ? 0.05 + ((1.52 - y) / 0.1) * 0.12 : y >= 1.3 ? 0.17 - ((1.42 - y) / 0.12) * 0.08 : 0.09 * Math.max(0, (y - 1.12) / 0.18);
    const tr = (1 - sm(0.55, 1, ax / Math.max(0.01, w))) * sm(1.12, 1.2, y) * (1 - sm(1.5, 1.56, y)) * Math.max(sm(-0.3, 0.2, -n[2]), y > 1.4 ? sm(0.2, 0.6, n[1]) : 0) * (0.6 + 0.4 * sm(1.38, 1.46, y));
    out[CH.lats] = Math.max(lat, tr);
    // the deltoid's top (over the shoulder), the neck's base
    out[CH.deltoids] = dome((ax - 0.205) / 0.065, (y - 1.43) / 0.065);
    out[CH.neck] = win(y, 1.4, 1.45, 1.53, 1.57) * (1 - sm(0.06, 0.09, ax));
    // fat: the belly (lowest in front, out to the flanks), the chest, the face's lowest
    out[CH['fat:belly']] = Math.max(dome(p[0] / 0.16, (y - 1.02) / 0.15) * sm(-0.2, 0.5, n[2]), dome((ax - 0.13) / 0.065, (y - 1.0) / 0.075) * Math.min(1, side + 0.5 * back) * 0.75);
    out[CH['fat:chest']] = dome((ax - 0.095) / 0.085, (y - 1.245) / 0.08) * sm(-0.2, 0.4, n[2]);
    out[CH['fat:face']] = win(y, 1.44, 1.48, 1.54, 1.58) * front * 0.6;
    out[CH['fat:general']] = 0.7;
  } else if (rg === 1 || rg === 4) {
    const A = F[p[0] < 0 ? 'R' : 'L'];
    if (rg === 1 && t < 1.05) {
      // the upper arm: c towards the bend (the biceps' side), o out from the body
      const d = sub(p, A.S);
      const along = dot(d, A.u);
      const r = nrm(sub(d, A.u.map((x) => x * along)));
      const c = dot(r, A.b), o = dot(r, A.outU);
      // the biceps' belly (its tendon on to the elbow), the brachialis beside it below
      const bic = sm(0.12, 0.5, t) * (1 - sm(0.66, 0.93, t)) * sm(0.3, 0.85, c) + sm(0.8, 0.9, t) * (1 - sm(0.98, 1.05, t)) * sm(0.8, 0.95, c) * 0.3;
      const brach = sm(0.45, 0.62, t) * (1 - sm(0.85, 0.98, t)) * sm(0.2, 0.7, 0.75 * o + 0.4 * c) * 0.6;
      out[CH.biceps] = Math.max(bic, brach);
      // the triceps' horseshoe: the outer head high, the long head behind it, the flat tendon above the elbow
      const lh = sm(0.1, 0.3, t) * (1 - sm(0.45, 0.7, t)) * sm(0.45, 0.9, -0.5 * c + 0.85 * o);
      const lo = sm(0.15, 0.35, t) * (1 - sm(0.55, 0.8, t)) * sm(0.45, 0.9, -0.8 * c - 0.5 * o);
      const ten = sm(0.55, 0.65, t) * (1 - sm(0.85, 0.97, t)) * sm(0.6, 0.9, -c) * 0.3;
      out[CH.triceps] = Math.max(lh, lo, ten);
      // the deltoid: a cap over the shoulder (all round but the armpit), narrowing to its insertion
      // (WP-BODYFIX: off the armpit's front and back folds, shape.deltoid: all round but the armpit, a raised arm's front of
      // the shoulder folded into itself, the lead's shot's balloon at the deltoid)
      const k = sm(0.1, 0.42, t);
      out[CH.deltoids] = Math.max(out[CH.deltoids], DEL.arm * (1 - sm(0.2, 0.5, t)) * sm(DEL.armpit[0] + 0.95 * k, DEL.armpit[1] + 0.95 * k, o));
      out[CH['fat:arms']] = bump(t, 0.05, 1) * (0.4 + 0.6 * sm(0.3, -0.6, c));
    } else if (rg === 1) {
      // the forearm: its muscles full below the elbow (the outer side's the fuller), tapering into the wrist's tendons
      const d = sub(p, A.E);
      const ff = A.f, along = dot(d, ff);
      const r = nrm(sub(d, ff.map((x) => x * along)));
      const o = dot(r, A.outU);
      out[CH.forearms] = sm(1.0, 1.12, t) * (1 - sm(1.32, 1.8, t)) * (0.7 + 0.3 * sm(-0.5, 0.6, o)) + sm(1.7, 1.85, t) * 0.12;
      out[CH['fat:arms']] = bump(t, 0.95, 1.9) * 0.5;
    } else out[CH.forearms] = 0.1; // (a hand: a little)
    if (rg === 1) {
      // (WP-BODYFIX: the inside of the elbow, shape.crease: its muscles thinned there, the bent elbow's upper arm and forearm
      // not folded into each other (the lead's shot's ragged elbows); the bend's side by the bone the vertex is on)
      const fore = t >= 1.05, o0 = fore ? A.E : A.S, ax0 = fore ? A.f : A.u;
      const d = sub(p, o0), r = nrm(sub(d, ax0.map((x) => x * dot(d, ax0))));
      const bend = fore ? nrm(sub(A.u.map((x) => -x), A.f.map((x) => x * -dot(A.u, A.f)))) : A.b;
      const cr = CRE.k * win(t, CRE.t[0], CRE.t[1], CRE.t[2], CRE.t[3]) * sm(CRE.c[0], CRE.c[1], dot(r, bend));
      if (cr > 0) for (const m of [CH.biceps, CH.forearms, CH['fat:arms']]) out[m] *= 1 - cr;
    }
    // (FEAT-495, WP-SCRIPTRUN4: the arm's envelope: the upper arm's share falling into the forearm's across the elbow, the
    // forearm's fading out before the wrist (its tendons and bones: little to slim there); a hand none)
    if (rg === 1) {
      out[ENV_U] = sm(ENV.upper.rise[0], ENV.upper.rise[1], t) * (1 - sm(ENV.upper.fall[0], ENV.upper.fall[1], t));
      out[ENV_F] = sm(ENV.fore.rise[0], ENV.fore.rise[1], t) * (1 - sm(ENV.fore.fall[0], ENV.fore.fall[1], t));
    }
    out[CH['fat:general']] = rg === 4 ? 0.15 : 0.5;
  } else if (rg === 2) {
    // a leg: nf how far the surface faces forward, nl out from the body
    const nf = n[2], nl = n[0] * sx;
    if (t < 1.05) {
      const rf = sm(0.05, 0.35, t) * (1 - sm(0.7, 0.92, t)) * sm(0.3, 0.8, nf) * (1 - sm(0.6, 0.9, Math.abs(nl)));
      const vl = sm(0.1, 0.35, t) * (1 - sm(0.75, 0.95, t)) * sm(0.2, 0.7, 0.6 * nf + 0.8 * nl);
      const vm = sm(0.55, 0.75, t) * (1 - sm(0.88, 0.99, t)) * sm(0.15, 0.65, 0.6 * nf - 0.8 * nl);
      const ad = sm(0.02, 0.1, t) * (1 - sm(0.4, 0.65, t)) * sm(0.3, 0.8, -nl) * 0.7;
      out[CH.quads] = Math.max(rf, vl, vm, ad);
      out[CH.hamstrings] = sm(0.1, 0.3, t) * (1 - sm(0.75, 0.95, t)) * sm(0.2, 0.7, -nf) * (1 - 0.7 * sm(0.72, 0.88, t) * (1 - sm(0.3, 0.6, Math.abs(nl))));
    } else {
      // the calf's two heads (the inner lower), the soleus under them, the tibialis down the front of the shin
      const gm = sm(1.05, 1.15, t) * (1 - sm(1.38, 1.52, t)) * sm(0.3, 0.75, -0.75 * nf - 0.65 * nl);
      const gl = sm(1.04, 1.12, t) * (1 - sm(1.3, 1.44, t)) * sm(0.3, 0.75, -0.75 * nf + 0.65 * nl);
      const so = sm(1.25, 1.4, t) * (1 - sm(1.62, 1.75, t)) * sm(-0.2, 0.5, -nf) * 0.5;
      const ta = sm(1.05, 1.15, t) * (1 - sm(1.4, 1.65, t)) * sm(0.3, 0.8, 0.6 * nf + 0.6 * nl) * 0.45;
      out[CH.calves] = Math.max(gm, gl, so, ta);
    }
    // (the thighs' own: what the leg adds over the hips and the seat)
    out[CH['fat:thighs']] = Math.max(0, bump(t, -0.3, 0.55) * Math.min(1, side + back) * 0.8 - out[CH['fat:hips']] - out[CH['fat:buttocks']]);
    out[CH['fat:general']] = t > 1.85 ? 0.05 : t > 1 ? 0.35 : 0.6;
  } else if (rg === 3) {
    // the head: cheeks and jowls, under the chin; the neck below
    out[CH['fat:face']] = Math.max(win(y, 1.5, 1.54, 1.62, 1.66) * win(ax, 0.015, 0.035, 0.065, 0.085) * sm(-0.2, 0.4, n[2]), win(y, 1.46, 1.49, 1.53, 1.56) * sm(0.05, 0.5, -n[1]) * win(ax, -0.02, 0, 0.04, 0.06));
    out[CH.neck] = win(y, 1.38, 1.43, 1.52, 1.56) * (0.4 + 0.6 * side);
    out[CH['fat:general']] = y < 1.55 ? 0.4 : 0.1;
  } else out[CH['fat:general']] = 0.5;
  for (let i = 0; i < NCH; i++) if (out[i] > 1) out[i] = 1;
  return out;
}
/** A belly's form: 1 in its middle, 0 at its edge (u, v: across it, in its radii). */
function dome(u, v = 0) {
  const q = u * u + v * v;
  return q >= 1 ? 0 : (1 - q) * (1 - q);
}

/**
 * The surface's displacement for a vertex (m, along its normal), from its channel shares w (NCH)
 * and the body's values V (`surfaceValues`). Definition: the edges of each muscle (where its share
 * falls through a half) drawn in, its middle a little fuller, as far as his fat lets it show.
 */
export function surfaceOffset(w, V) {
  // (FEAT-379 stage 2, the lead's shot of stage 1: muscles that overlap (the deltoid's cap over the triceps' heads, the traps
  // over the lats) no longer add up in full: the fullest one and the rest at a share (src/files/rules/bodySculpt.json surface
  // overlap): summed, a muscled man's upper arm stood 3.4 cm out in a bulb. Their definitions likewise: the deepest groove and
  // the highest edge, not one for every channel's edge (stripes of grooves over the chest and the ribs' side)
  const S = SCULPT.surface;
  // (FEAT-495, WP-SCRIPTRUN4: on an arm (its envelope's share E) a slimmer muscle's and fat's loss taken evenly round it and
  // along it by the envelope (V.env), not by their bellies' forms: their inverse carved ridges, and left the elbow standing out)
  const E = Math.min(1, w[ENV_U] + w[ENV_F]);
  let up = 0, upSum = 0, dn = 0, dnSum = 0, gHi = 0, gLo = 0;
  for (let i = 0; i < V.nm; i++) {
    const s = w[i];
    if (s <= 0) continue;
    let m = s * V.vol[i];
    if (m < 0 && E > 0 && ENV_MUS[i]) m *= 1 - E;
    if (m > 0) (upSum += m), (up = Math.max(up, m));
    else (dnSum += m), (dn = Math.min(dn, m));
    if (V.def[i] > 0) {
      // (WP-BODYFIX: the pecs' lower edge's groove shallower, shape.pec.groove: drawn in full, a crease under each like a breast's)
      const g = V.def[i] * (s * s * 0.002 - 4 * s * (1 - s) * 0.0024 * (i === MUS_CHEST ? PEC.groove : 1));
      gHi = Math.max(gHi, g);
      gLo = Math.min(gLo, g);
    }
  }
  let d = up + S.overlap * (upSum - up) + dn + S.overlap * (dnSum - dn) + (gHi + gLo) * S.definition;
  // (WP-BODYFIX: the chest's fat taken off a lean man evenly over the plate, shape.leanChest: its dome is a breast's, peaked;
  // taken off by it, a crater under his pecs' plate, the plate a round mass above it)
  for (let i = V.nm; i < NFAT_END; i++) if (w[i] > 0) d += (i === FAT_CHEST && V.fat[i - V.nm] < 0 ? Math.min(1, w[i] * LEAN_CHEST.flat) * LEAN_CHEST.k : i === FAT_ARMS && V.fat[i - V.nm] < 0 ? w[i] * (1 - E) : w[i]) * V.fat[i - V.nm];
  if (E > 0 && V.env) d += w[ENV_U] * V.env[0] + w[ENV_F] * V.env[1];
  return d;
}
/**
 * A body's values for surfaceOffset: { nm, vol (m per muscle at full share), def (definition
 * shown), fat (m per fat channel: its change from the average man's), env (m: the upper arm's and the forearm's even loss
 * of girth, its muscles' and fat's under the average man's: bodySculpt.json surface.envelope) }. null for the average man.
 */
export function surfaceValues(L) {
  if (!L) return null;
  const nm = MUSCLE_KEYS.length;
  const lean = clamp((0.25 - L.fat.total) / 0.15, 0, 1);
  const vol = new Float32Array(nm), def = new Float32Array(nm), fat = new Float32Array(NFAT_END - nm);
  MUSCLE_KEYS.forEach((k, i) => {
    const v = L.muscle[k].v;
    vol[i] = MUSCLES[k].thick * (v > 0 ? v : 0.75 * v);
    // (definition: what is set over the average man's, shown by his leanness; volume shows it more)
    def[i] = Math.max(0, L.muscle[k].d * lean - LAYERS_AVG.muscle[k].d * 0.35) * (0.7 + 0.3 * Math.max(0, v));
  });
  const k = L.fat.total / AVG_FAT;
  FAT_KEYS.forEach((r, i) => (fat[i] = FAT_REGIONS[r].thick * (k * L.fat[r] - 1)));
  fat[FAT_KEYS.length] = GENERAL_FAT * (k - 1) * 1.6;
  const fa = Math.min(0, fat[FAT_ARMS - nm]);
  const env = ENV_SEG.map((e) => Object.entries(e.muscles).reduce((a, [m, x]) => a + Math.min(0, vol[MUSCLE_KEYS.indexOf(m)]) * x, fa * e.fat));
  return { nm, vol, def, fat, env };
}

/* ---------- the anatomy: muscle and fat over every segment ---------- */
/** The average man's tissue over each anatomy segment (m): skin, fat, muscle (sim/anatomy.js SEGMENTS by id, the limbs without their side). */
export const TISSUE_AVG = {
  head: { fat: 0.004, muscle: 0.003 },
  neck: { fat: 0.006, muscle: 0.02 },
  chest: { fat: 0.012, muscle: 0.025 },
  abdomen: { fat: 0.022, muscle: 0.012 },
  pelvis: { fat: 0.022, muscle: 0.03 },
  upperArm: { fat: 0.008, muscle: 0.025 },
  foreArm: { fat: 0.005, muscle: 0.02 },
  hand: { fat: 0.002, muscle: 0.005 },
  thigh: { fat: 0.012, muscle: 0.045 },
  shin: { fat: 0.006, muscle: 0.025 },
  foot: { fat: 0.002, muscle: 0.003 },
};
export const SKIN_T = 0.002;
const segKind = (id) => id.replace(/[LR]$/, '');
/**
 * The tissue over a segment for these layers: { skin, fat, muscle } (m, as thick as it is on him),
 * and how much his differ from the average man's there (dFat, dMuscle: what his segment's radius
 * grows or shrinks by).
 */
export function tissueOf(L, segId) {
  const k = segKind(segId);
  const T = TISSUE_AVG[k] ?? { fat: 0.005, muscle: 0.01 };
  if (!L) return { skin: SKIN_T, fat: T.fat, muscle: T.muscle, dFat: 0, dMuscle: 0 };
  // muscle: each group's volume, by its share of the segment (the rest the average man's)
  let share = 0, gain = 0;
  for (const g of MUSCLE_KEYS) {
    const s = MUSCLES[g].segs[k];
    if (!s) continue;
    share += s;
    const v = L.muscle[g].v;
    gain += s * (v > 0 ? 0.7 * v : 0.45 * v);
  }
  const muscle = T.muscle * (1 + (share ? gain / Math.max(1, share) : 0));
  // fat: by his body fat, and the regions over it
  let fs = 0, fw = 0;
  for (const r of FAT_KEYS) {
    const s = FAT_REGIONS[r].segs[k];
    if (!s) continue;
    fs += s;
    fw += s * L.fat[r];
  }
  const dist = fs ? (fw + Math.max(0, 1 - fs)) / Math.max(1, fs) : 1;
  const fat = Math.max(0.001, T.fat * (L.fat.total / AVG_FAT) * dist);
  return { skin: SKIN_T, fat: r4(fat), muscle: r4(muscle), dFat: r4(fat - T.fat), dMuscle: r4(muscle - T.muscle) };
}
const r4 = (v) => Math.round(v * 10000) / 10000;

/**
 * What follows from the layers for the whole man: { massK (× the mass his bones' volume gives),
 * fat (fraction), fatKg and leanKg (for the average man's frame), strengthK (× the strength his
 * limbs' cross-section gives), muscle (the mass-weighted volume, −1..1) }.
 */
export function layersStats(L) {
  const A = layersOf(L);
  let m = 0;
  for (const k of MUSCLE_KEYS) m += MUSCLES[k].mass * A.muscle[k].v;
  const lean0 = 80 * (1 - AVG_FAT);
  // (skeletal muscle is about 45 % of the lean mass; its volume ±: a bodybuilder's ~+60 %)
  const lean = lean0 * (1 + 0.45 * (m > 0 ? 0.6 * m : 0.4 * m));
  const f = A.fat.total;
  const fatKg = (lean * f) / (1 - f);
  const limbs = (A.muscle.biceps.v + A.muscle.triceps.v + A.muscle.forearms.v + A.muscle.quads.v + A.muscle.hamstrings.v + A.muscle.chest.v + A.muscle.lats.v) / 7;
  return { massK: r3((lean + fatKg) / 80), fat: f, fatKg: +fatKg.toFixed(1), leanKg: +lean.toFixed(1), strengthK: r3(1 + (limbs > 0 ? 0.6 * limbs : 0.45 * limbs)), muscle: r3(m) };
}
