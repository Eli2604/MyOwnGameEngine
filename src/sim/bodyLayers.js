/**
 * A man's body from the inside out, its second layer (the sculpting tool's phase 2, docs/TODO.md):
 * the muscle over his bones, the fat over his muscle and the skin over all of it. Kept in his body
 * (sim/body.js `B.layers`), so it travels where the body does: the agent, the squad's men, the
 * world's man, his figure and his anatomy.
 *
 *  - **Muscle**: per group (MUSCLES: neck, shoulders, chest, biceps, triceps, forearms, back, core,
 *    glutes, quads, hamstrings, calves) its volume (−1 wasted .. 0 the average man's .. +1 a
 *    bodybuilder's) and definition (0 smooth .. 1 every muscle drawn: shown as much as his fat lets it).
 *  - **Fat**: his body fat (`total`, a fraction: 0.04 a lean athlete .. 0.18 the average man ..
 *    0.45 obese) and where it sits (FAT_REGIONS: belly, hips, chest, arms, face; 1 the average share).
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
  neck: { label: 'Neck', group: 'Head and trunk', thick: 0.012, segs: { neck: 1 }, mass: 0.04 },
  deltoids: { label: 'Shoulders (deltoids)', group: 'Arms', thick: 0.018, segs: { upperArm: 0.3, chest: 0.15 }, mass: 0.06 },
  chest: { label: 'Chest (pectorals)', group: 'Head and trunk', thick: 0.02, segs: { chest: 0.45 }, mass: 0.07 },
  biceps: { label: 'Biceps', group: 'Arms', thick: 0.016, segs: { upperArm: 0.45 }, mass: 0.04 },
  triceps: { label: 'Triceps', group: 'Arms', thick: 0.014, segs: { upperArm: 0.45 }, mass: 0.05 },
  forearms: { label: 'Forearms', group: 'Arms', thick: 0.01, segs: { foreArm: 1, hand: 0.3 }, mass: 0.05 },
  lats: { label: 'Back (lats, traps)', group: 'Head and trunk', thick: 0.015, segs: { chest: 0.4, abdomen: 0.25 }, mass: 0.12 },
  abs: { label: 'Core (abs, obliques)', group: 'Head and trunk', thick: 0.008, segs: { abdomen: 0.75 }, mass: 0.08 },
  glutes: { label: 'Glutes', group: 'Legs', thick: 0.02, segs: { pelvis: 1 }, mass: 0.1 },
  quads: { label: 'Thighs: quads', group: 'Legs', thick: 0.02, segs: { thigh: 0.55 }, mass: 0.17 },
  hamstrings: { label: 'Thighs: hamstrings', group: 'Legs', thick: 0.015, segs: { thigh: 0.45 }, mass: 0.12 },
  calves: { label: 'Calves', group: 'Legs', thick: 0.014, segs: { shin: 1 }, mass: 0.1 },
};
export const MUSCLE_KEYS = Object.keys(MUSCLES);
/** Where fat sits: label, its average thickness there (m, the average man's), the anatomy segments it covers (share). 'general': everywhere else. */
export const FAT_REGIONS = {
  belly: { label: 'Belly', thick: 0.026, segs: { abdomen: 1 } },
  hips: { label: 'Hips and seat', thick: 0.02, segs: { pelvis: 1, thigh: 0.4 } },
  chest: { label: 'Chest', thick: 0.012, segs: { chest: 0.6 } },
  arms: { label: 'Arms', thick: 0.008, segs: { upperArm: 1, foreArm: 0.5 } },
  face: { label: 'Face and chin', thick: 0.006, segs: { head: 0.6, neck: 0.8 } },
};
export const FAT_KEYS = Object.keys(FAT_REGIONS);
/** The surface's channels, in order: every muscle group, then every fat region, then the general fat. */
export const CHANNELS = [...MUSCLE_KEYS, ...FAT_KEYS.map((k) => 'fat:' + k), 'fat:general'];
export const NCH = CHANNELS.length;
const GENERAL_FAT = 0.006; // (m: what is under the skin everywhere, the average man's)
/** The average man's body fat. */
export const AVG_FAT = 0.18;
export const FAT_RANGE = [0.04, 0.45];
export const MAX_SCARS = 4;

/** The average man's layers (what null means). */
export const LAYERS_AVG = { muscle: Object.fromEntries(MUSCLE_KEYS.map((k) => [k, { v: 0, d: 0.3 }])), fat: { total: AVG_FAT, ...Object.fromEntries(FAT_KEYS.map((k) => [k, 1])) }, skin: { veins: null, tendons: null, age: null, scars: [] } };

/** Presets: whole builds to start from (what is not given: the average man's). */
export const LAYER_PRESETS = {
  average: { label: 'Average (18 % fat)' },
  lean: { label: 'Lean (10 %)', fat: { total: 0.1 }, muscle: { all: { v: 0.1, d: 0.55 } } },
  athletic: { label: 'Athletic (12 %)', fat: { total: 0.12 }, muscle: { all: { v: 0.45, d: 0.6 } } },
  bodybuilder: { label: 'Bodybuilder (6 %)', fat: { total: 0.06 }, muscle: { all: { v: 1, d: 0.95 } }, skin: { veins: 0.9 } },
  skinny: { label: 'Skinny (8 %)', fat: { total: 0.08 }, muscle: { all: { v: -0.6, d: 0.2 } } },
  heavy: { label: 'Heavy (30 %)', fat: { total: 0.3, belly: 1.3 }, muscle: { all: { v: 0.15, d: 0.1 } } },
  obese: { label: 'Obese (40 %)', fat: { total: 0.4, belly: 1.5, hips: 1.2, face: 1.4 }, muscle: { all: { v: 0, d: 0 } } },
  old: { label: 'Old (22 %)', fat: { total: 0.22, belly: 1.3, arms: 1.2 }, muscle: { all: { v: -0.45, d: 0.1 } }, skin: { age: 0.9, veins: 0.5 } },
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
  for (const k of FAT_KEYS) fat[k] = r3(clamp(num(L.fat?.[k], 1), 0, 2));
  const opt = (v) => (v == null || !Number.isFinite(v) ? null : r3(clamp(v, 0, 1)));
  const scars = (Array.isArray(L.skin?.scars) ? L.skin.scars : [])
    .filter((s) => Array.isArray(s) && s.length >= 7 && s.every(Number.isFinite))
    .slice(0, MAX_SCARS)
    .map((s) => [...s.slice(0, 6).map((x) => Math.round(x * 10000) / 10000), r3(clamp(s[6], 0.002, 0.03))]);
  const skin = { veins: opt(L.skin?.veins), tendons: opt(L.skin?.tendons), age: opt(L.skin?.age), scars };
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
  return L.skin.veins == null && L.skin.tendons == null && L.skin.age == null && !L.skin.scars.length;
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
 * sculpt's bind pose (the average man standing, facing +z, +x his left); g: [region, along]
 * (operator/rig.js skinWeights' aG: 0 the trunk, 1 an arm (0 the shoulder, 1 the elbow, 2 the
 * wrist), 2 a leg (below 0 the seat, 1 the knee, 2 the ankle), 3 the head, 4 a hand); F: armFrames.
 */
export function surfaceWeights(p, n, g, F, out) {
  out.fill(0);
  const rg = Math.round(g[0]), t = g[1];
  const ax = Math.abs(p[0]), y = p[1];
  const front = sm(0.1, 0.6, n[2]), back = sm(0.1, 0.6, -n[2]);
  const side = 1 - Math.min(1, Math.abs(n[2]) * 1.4);
  if (rg === 0) {
    // the trunk: by height, how far out and which way it faces
    out[CH.chest] = front * win(y, 1.18, 1.24, 1.4, 1.45) * win(ax, -0.02, 0.03, 0.15, 0.2);
    out[CH.abs] = front * win(y, 0.92, 0.98, 1.17, 1.23) * win(ax, -0.02, 0, 0.1, 0.15);
    out[CH.lats] = Math.min(1, back + 0.6 * side) * win(y, 0.98, 1.08, 1.36, 1.44) * win(ax, 0.01, 0.06, 0.2, 0.25) + back * win(y, 1.32, 1.38, 1.46, 1.5) * win(ax, -0.02, 0.02, 0.14, 0.2) * 0.8;
    out[CH.deltoids] = win(ax, 0.14, 0.18, 0.32, 0.38) * win(y, 1.28, 1.34, 1.5, 1.56);
    out[CH.neck] = win(y, 1.38, 1.44, 1.56, 1.6) * win(ax, -0.02, 0, 0.1, 0.15);
    out[CH.glutes] = back * win(y, 0.74, 0.8, 0.95, 1.0) * win(ax, -0.02, 0.02, 0.15, 0.2);
    out[CH['fat:belly']] = Math.min(1, front + 0.5 * side) * win(y, 0.88, 0.95, 1.13, 1.2) * win(ax, -0.02, 0, 0.15, 0.2);
    out[CH['fat:hips']] = Math.min(1, side + 0.8 * back) * win(y, 0.8, 0.88, 1.05, 1.12) * win(ax, 0.04, 0.09, 0.3, 0.35);
    out[CH['fat:chest']] = front * win(y, 1.16, 1.21, 1.33, 1.37) * win(ax, -0.02, 0.04, 0.15, 0.19);
    out[CH['fat:face']] = win(y, 1.44, 1.48, 1.54, 1.58) * front * 0.6;
    out[CH['fat:general']] = 0.7;
  } else if (rg === 1 || rg === 4) {
    const A = F[p[0] < 0 ? 'R' : 'L'];
    if (rg === 1 && t < 1.05) {
      // the upper arm: the biceps on the bend's side, the triceps behind, the deltoid capping it
      const d = sub(p, A.S);
      const along = dot(d, A.u);
      const r = nrm(sub(d, A.u.map((x) => x * along)));
      const f = (dot(r, A.b) + 1) / 2; // 1: the bend's side
      const o = dot(r, A.outU);
      out[CH.biceps] = bump(t, 0.18, 0.95) * sm(0.45, 0.85, f);
      out[CH.triceps] = bump(t, 0.12, 0.95) * sm(0.6, 0.2, f);
      out[CH.deltoids] = Math.max(out[CH.deltoids], (1 - sm(0.22, 0.42, t)) * sm(-0.5, 0.2, o));
      out[CH['fat:arms']] = bump(t, 0.05, 1) * (0.4 + 0.6 * sm(0.6, 0.15, f));
    } else if (rg === 1) {
      // the forearm: thickest below the elbow, tapering to the wrist
      out[CH.forearms] = bump(t, 0.98, 1.85) * (0.65 + 0.35 * (1 - sm(1.2, 1.7, t)));
      out[CH['fat:arms']] = bump(t, 0.95, 1.9) * 0.5;
    } else out[CH.forearms] = 0.15; // (a hand: a little)
    out[CH['fat:general']] = rg === 4 ? 0.15 : 0.5;
  } else if (rg === 2) {
    if (t < 0.15) {
      out[CH.glutes] = back * (1 - sm(-0.05, 0.15, t)) + back * win(y, 0.74, 0.8, 0.95, 1.0) * 0.5;
      out[CH['fat:hips']] = Math.min(1, side + back) * 0.9;
    }
    out[CH.quads] = bump(t, 0.02, 0.92) * Math.min(1, front + 0.55 * side);
    out[CH.hamstrings] = bump(t, 0.08, 0.88) * Math.min(1, back + 0.25 * side);
    out[CH.calves] = bump(t, 1.04, 1.6) * Math.min(1, back + 0.45 * side);
    out[CH['fat:hips']] = Math.max(out[CH['fat:hips']], bump(t, -0.3, 0.5) * Math.min(1, side + back) * 0.8);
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

/**
 * The surface's displacement for a vertex (m, along its normal), from its channel shares w (NCH)
 * and the body's values V (`surfaceValues`). Definition: the edges of each muscle (where its share
 * falls through a half) drawn in, its middle a little fuller, as far as his fat lets it show.
 */
export function surfaceOffset(w, V) {
  let d = 0;
  for (let i = 0; i < V.nm; i++) {
    const s = w[i];
    if (s <= 0) continue;
    d += s * V.vol[i];
    if (V.def[i] > 0) d += V.def[i] * (s * s * 0.0022 - 4 * s * (1 - s) * 0.0032);
  }
  for (let i = V.nm; i < NCH; i++) if (w[i] > 0) d += w[i] * V.fat[i - V.nm];
  return d;
}
/**
 * A body's values for surfaceOffset: { nm, vol (m per muscle at full share), def (definition
 * shown), fat (m per fat channel: its change from the average man's) }. null for the average man.
 */
export function surfaceValues(L) {
  if (!L) return null;
  const nm = MUSCLE_KEYS.length;
  const lean = clamp((0.25 - L.fat.total) / 0.15, 0, 1);
  const vol = new Float32Array(nm), def = new Float32Array(nm), fat = new Float32Array(NCH - nm);
  MUSCLE_KEYS.forEach((k, i) => {
    const v = L.muscle[k].v;
    vol[i] = MUSCLES[k].thick * (v > 0 ? v : 0.6 * v);
    // (definition: what is set over the average man's, shown by his leanness; volume shows it more)
    def[i] = Math.max(0, L.muscle[k].d * lean - LAYERS_AVG.muscle[k].d * 0.35) * (0.7 + 0.3 * Math.max(0, v));
  });
  const k = L.fat.total / AVG_FAT;
  FAT_KEYS.forEach((r, i) => (fat[i] = FAT_REGIONS[r].thick * (k * L.fat[r] - 1)));
  fat[FAT_KEYS.length] = GENERAL_FAT * (k - 1) * 1.6;
  return { nm, vol, def, fat };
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
