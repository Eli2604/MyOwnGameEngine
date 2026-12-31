/**
 * Film looks, drawn styles, techniques and lens effects (PLAN3 EL), without
 * three.js: what a look's name stands for, the style passes' modes and their settings, the
 * techniques' sums (a rack focus, a dolly zoom, a speed ramp, a wipe or an iris) and the lens
 * flare's layout. The passes themselves: render/filmStylePass.js, run by render/cinePost.js.
 *
 * A look (cinema/filmLook.js) is params over the camera's (library/models/camera.json); these are the new ones:
 *   style        a style pass (STYLES: old film, VHS, CCTV, heat haze, manga, anime, comic, pencil,
 *                charcoal, ink and wash, watercolour, oil paint, pixel art, blueprint, toon, tilt-shift)
 *   styleAmount  0..1 (the picture through the style, mixed with the picture as it was)
 *   impact       0..1 a manga impact frame (the picture in black ink on white; 1 white, −1 black ground)
 *   flare        0..1 lens flare from the sun and the lit lights (ghosts, a halo, a starburst or,
 *                anamorphic, a long blue streak); flareKind 'spherical' | 'anamorphic' (the lens's by default)
 *   motionBlur   'auto' (the tier's), 'velocity' (the camera's motion per pixel, by the shutter),
 *                'history' (the frames before), 'off'
 *   rack         [from m, to m, over s, after s] a rack focus: the focus pulled during the shot
 *   dollyZoom    0..1 the focal length follows the distance to what it looks at (the subject keeps its size)
 *   worldSpeed   a number (slow motion: 0.25) or [from, to] (a speed ramp over the clip): the world's time
 *   freeze       true: the shot's first picture held (a freeze frame)
 *   split, pip   another camera's name: a split screen (side by side) or a picture in picture
 *   title, subtitle   words over the picture (a title card in the middle, a subtitle under)
 */

/** The style passes: id → { name, kind ('photo' | 'drawn' | 'technique'), mode (the shader's), depth (outlines or haze from the depth), taps (samples a pixel, on high) }. */
export const STYLES = {
  oldFilm: { name: 'Old film', kind: 'photo', mode: 1, depth: false, taps: 2 },
  vhs: { name: 'VHS', kind: 'photo', mode: 2, depth: false, taps: 8 },
  cctv: { name: 'CCTV', kind: 'photo', mode: 3, depth: false, taps: 2 },
  heatHaze: { name: 'Heat haze', kind: 'photo', mode: 4, depth: true, taps: 2 },
  manga: { name: 'Manga', kind: 'drawn', mode: 10, depth: true, taps: 10 },
  anime: { name: 'Anime', kind: 'drawn', mode: 11, depth: true, taps: 14 },
  comic: { name: 'Comic book', kind: 'drawn', mode: 12, depth: true, taps: 10 },
  pencil: { name: 'Pencil sketch', kind: 'drawn', mode: 13, depth: true, taps: 10 },
  charcoal: { name: 'Charcoal', kind: 'drawn', mode: 14, depth: true, taps: 14 },
  sumie: { name: 'Ink and wash (sumi-e)', kind: 'drawn', mode: 15, depth: true, taps: 14 },
  watercolour: { name: 'Watercolour', kind: 'drawn', mode: 16, depth: true, taps: 22 },
  oil: { name: 'Oil paint', kind: 'drawn', mode: 17, depth: false, taps: 50 },
  pixel: { name: 'Pixel art', kind: 'drawn', mode: 18, depth: true, taps: 6 },
  blueprint: { name: 'Blueprint', kind: 'drawn', mode: 19, depth: true, taps: 10 },
  toon: { name: 'Toon', kind: 'drawn', mode: 20, depth: true, taps: 10 },
  tiltShift: { name: 'Tilt-shift miniature', kind: 'technique', mode: 30, depth: false, taps: 17 },
};
export const STYLE_IDS = Object.keys(STYLES);

/**
 * The looks by name (the dropdowns in the film pane, the clip rows, the sequence, the game menu):
 * camera params with a `preset` naming them. The camera's grades (cinema/look.js GRADES, the film
 * stocks among them) come first in the lists; these follow, by group.
 */
const P = (group, o) => ({ group, ...o });
export const LOOKS = {
  // photographic: the print and the tape
  'Old film': P('Photographic', { style: 'oldFilm', grade: 'Sepia', grain: 0.45, vignette: 0.6, chromatic: 0.05 }),
  'Silent film': P('Photographic', { style: 'oldFilm', grade: 'Black & white', grain: 0.5, vignette: 0.7, chromatic: 0 }),
  'Film noir': P('Photographic', { grade: 'Noir', grain: 0.3, vignette: 0.55, chromatic: 0, bloom: 0.6 }),
  VHS: P('Photographic', { style: 'vhs', grain: 0.12, chromatic: 0.35, vignette: 0.25, letterbox: '1.33:1', bloom: 0.5 }),
  CCTV: P('Photographic', { style: 'cctv', grade: 'Black & white', distortion: 0.2, grain: 0.25, vignette: 0.3, chromatic: 0, bloom: 0.2 }),
  'Heat haze': P('Photographic', { style: 'heatHaze', grade: 'Warm', gradeAmount: 0.6 }),
  // drawn styles (non-photorealistic): the frame's colour, depth and normals drawn over
  Manga: P('Drawn', { style: 'manga', grain: 0, vignette: 0, chromatic: 0, bloom: 0, flare: 0 }),
  'Manga impact frame': P('Drawn', { style: 'manga', impact: 1, grain: 0, vignette: 0, chromatic: 0, bloom: 0, flare: 0 }),
  Anime: P('Drawn', { style: 'anime', grain: 0, vignette: 0.1, chromatic: 0, bloom: 0.7, flare: 0.5 }),
  'Comic book': P('Drawn', { style: 'comic', grain: 0, vignette: 0, chromatic: 0, bloom: 0.2 }),
  'Pencil sketch': P('Drawn', { style: 'pencil', grain: 0, vignette: 0, chromatic: 0, bloom: 0, flare: 0 }),
  Charcoal: P('Drawn', { style: 'charcoal', grain: 0, vignette: 0.2, chromatic: 0, bloom: 0, flare: 0 }),
  'Ink and wash': P('Drawn', { style: 'sumie', grain: 0, vignette: 0, chromatic: 0, bloom: 0, flare: 0 }),
  Watercolour: P('Drawn', { style: 'watercolour', grain: 0, vignette: 0, chromatic: 0, bloom: 0.2, flare: 0 }),
  'Oil paint': P('Drawn', { style: 'oil', grain: 0, vignette: 0.15, chromatic: 0, bloom: 0.3 }),
  'Pixel art': P('Drawn', { style: 'pixel', grain: 0, vignette: 0, chromatic: 0, bloom: 0, flare: 0 }),
  Blueprint: P('Drawn', { style: 'blueprint', grain: 0, vignette: 0, chromatic: 0, bloom: 0, flare: 0 }),
  Toon: P('Drawn', { style: 'toon', grain: 0, vignette: 0, chromatic: 0, bloom: 0.3 }),
  // techniques
  'Letterbox 2.39:1': P('Technique', { letterbox: '2.39:1' }),
  'Academy 4:3': P('Technique', { letterbox: '1.33:1' }),
  'Tilt-shift miniature': P('Technique', { style: 'tiltShift', grade: 'Kodachrome', gradeAmount: 0.6 }),
  'Freeze frame': P('Technique', { freeze: true }),
  'Slow motion ×¼': P('Technique', { worldSpeed: 0.25 }),
  'Speed ramp 1 → ¼': P('Technique', { worldSpeed: [1, 0.2] }),
  'Speed ramp ¼ → 1': P('Technique', { worldSpeed: [0.2, 1] }),
  'Dolly zoom': P('Technique', { dollyZoom: 1 }),
  'Rack focus near → far': P('Technique', { rack: [1.5, 40, 1.2, 1], dof: true, fstop: 1.8 }),
  'Rack focus far → near': P('Technique', { rack: [40, 1.5, 1.2, 1], dof: true, fstop: 1.8 }),
  'Split screen': P('Technique', { split: '' }),
  'Picture in picture': P('Technique', { pip: '' }),
  // the lens
  'Lens flare': P('Lens', { flare: 0.8 }),
  'Anamorphic flare': P('Lens', { flare: 0.9, flareKind: 'anamorphic', streaks: 0.4 }),
  'Shallow focus': P('Lens', { dof: true, fstop: 1.4 }),
  'Long shutter (motion blur)': P('Lens', { shutter: 300, motionBlur: 'velocity' }),
  'Sharp shutter (45°)': P('Lens', { shutter: 45 }),
  // the tone curve (render/toneCurve.js, FEAT-371; src/files/rules/tone.json): the frame's highlights rolled off by AgX
  // or PBR Neutral instead of ACES filmic, the mid-grey kept
  'AgX tone': P('Tone', { tone: 'agx' }),
  'PBR Neutral tone': P('Tone', { tone: 'neutral' }),
  'ACES filmic tone': P('Tone', { tone: 'aces' }),
};
for (const [name, L] of Object.entries(LOOKS)) L.preset = name;
export const LOOK_GROUPS = ['Photographic', 'Drawn', 'Technique', 'Lens', 'Tone'];

/** A look preset's own params (without its group and name), a copy. */
export function presetLook(name) {
  const L = LOOKS[name];
  if (!L) return null;
  const { group, ...o } = L;
  return JSON.parse(JSON.stringify(o));
}

/* ---------------- the style pass's settings ---------------- */

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (v) => v * v * (3 - 2 * v);

/**
 * The style pass's settings for a camera's params (its look laid over): null when it has none.
 * T: the tier's row (render/quality.js TIER_SECTIONS.filmLooks); move: { speed m/s, foe [u, v] the
 * point the camera moves towards on the screen } for the speed lines.
 */
export function styleSettings(Pm, T = FILM_LOOK_TIERS.high, move = null) {
  const S = STYLES[Pm?.style];
  if (!S || !T.styles) return null;
  const speedLines = ['manga', 'anime', 'comic'].includes(Pm.style) ? clamp01(((move?.speed ?? 0) - 6) / 18) : 0;
  return {
    style: Pm.style,
    mode: S.mode,
    amount: clamp01(Pm.styleAmount ?? 1),
    impact: Math.max(-1, Math.min(1, +Pm.impact || 0)),
    speedLines,
    foe: move?.foe ?? [0.5, 0.5],
    // (the depth for outlines by depth and normals, haze far off, the anime's sky: else edges from the colour)
    depth: !!(S.depth && T.depth),
    taps: T.taps,
  };
}

/* ---------------- techniques ---------------- */

/** A rack focus at time t (s into the shot): rack = [from m, to m, over s, after s]; null: none. */
export function rackFocus(rack, t) {
  if (!Array.isArray(rack) || rack.length < 2) return null;
  const [a, b, dur = 1, delay = 0] = rack;
  const u = dur > 0 ? clamp01((t - delay) / dur) : t >= delay ? 1 : 0;
  // (the focus puller's hand: even in distance's reciprocal, as a lens's focus ring turns)
  const ia = 1 / Math.max(0.1, a), ib = 1 / Math.max(0.1, b);
  return 1 / (ia + (ib - ia) * smooth(u));
}

/** The dolly zoom's focal length: the subject at distance d keeps the size it had at d0 with f0 (amount 0..1). */
export function dollyFocal(f0, d0, d, amount = 1) {
  if (!(d0 > 0) || !(d > 0)) return f0;
  return f0 * (d / d0) ** clamp01(amount);
}

/** The world's speed at u (0..1 of the clip) for a look's speed (a number, or a ramp [from, to]). */
export function speedAt(speed, u) {
  if (speed == null) return 1;
  if (Array.isArray(speed)) {
    const [a, b] = speed;
    return Math.max(0.01, a + (b - a) * smooth(clamp01(u)));
  }
  return Math.max(0.01, +speed || 1);
}

/** The transitions a clip comes in with (cinema/timeline.js TRANSITIONS); the picture mixes: 0 dissolve, 1 wipe, 2 iris. */
export const MIX_MODES = { dissolve: 0, wipe: 1, iris: 2 };

/**
 * How much of the picture before still shows at (u, v) (0..1 of the screen) during a transition with
 * w its weight (1 at the cut, 0 when done): the shader's sums. aspect: the screen's.
 */
export function transitionMix(mode, w, u, v, aspect = 16 / 9) {
  if (mode === 'wipe') {
    const p = 1 - w; // (the edge going left to right)
    return u > p ? 1 : 0;
  }
  if (mode === 'iris') {
    const r = (1 - w) * Math.hypot(aspect, 1) * 0.5;
    return Math.hypot((u - 0.5) * aspect, v - 0.5) > r ? 1 : 0;
  }
  return w;
}

/* ---------------- lens flare ---------------- */

/** The ghosts along the line from the light through the middle: [t (0 at the light, 1 the middle, 2 opposite), size (of the screen's height), rgb]. */
export const GHOSTS = [
  [0.55, 0.03, [0.9, 0.6, 0.3]],
  [0.85, 0.018, [0.4, 0.9, 0.5]],
  [1.25, 0.05, [0.4, 0.5, 1.0]],
  [1.45, 0.012, [1.0, 0.5, 0.8]],
  [1.7, 0.09, [0.5, 0.7, 1.0]],
  [1.95, 0.035, [1.0, 0.85, 0.4]],
  [2.3, 0.14, [0.35, 0.55, 0.9]],
  [0.3, 0.008, [1.0, 1.0, 0.8]],
];

/** Where the ghosts of a light at uv (0..1) fall: [{ uv, size, rgb }] (the first n). */
export function ghostLayout(uv, n = GHOSTS.length) {
  return GHOSTS.slice(0, n).map(([t, size, rgb]) => ({ uv: [uv[0] + (0.5 - uv[0]) * t, uv[1] + (0.5 - uv[1]) * t], size, rgb }));
}

/**
 * The lights a flare comes from, brightest first (the first n): from the sun (dir, a unit vector from
 * the scene towards it; its colour and intensity) and the light rig's lit lights ({ pos, rgb,
 * intensity, distance (m from the camera) }). Each { kind, rgb, weight }: a lamp's by its intensity
 * over its distance squared; the sun's by its height over the horizon.
 */
export function flareLights(sun, lights, n = 4) {
  const out = [];
  if (sun && sun.intensity > 0 && sun.dir[1] > -0.05) {
    const up = clamp01((sun.dir[1] + 0.05) / 0.15);
    out.push({ kind: 'sun', ref: sun, rgb: sun.rgb, weight: Math.min(1, sun.intensity / 2) * up });
  }
  for (const L of lights ?? []) {
    if (!(L.intensity > 0)) continue;
    const d = Math.max(1, L.distance ?? 1);
    const w = Math.min(1, (L.intensity / (d * d)) * 0.25);
    if (w > 0.02) out.push({ kind: 'light', ref: L, rgb: L.rgb, weight: w });
  }
  out.sort((a, b) => b.weight - a.weight);
  return out.slice(0, n);
}

/* ---------------- tiers ---------------- */

/**
 * What the film looks and the lens cost per tier (render/quality.js TIER_SECTIONS.filmLooks):
 *   styles      the style passes (0: none)
 *   depth       the depth pre-pass for outlines by depth and normals, haze and the sky (else edges from the colour)
 *   taps        × the style pass's samples (the watercolour's blur, the oil's Kuwahara, the tilt-shift's)
 *   dof         the depth of field's samples (0: none)
 *   motion      'velocity' (each pixel along its own motion, by the shutter), 'history' (the frames before), 'off'
 *   motionTaps  the velocity blur's samples
 *   flare       how many lights a flare at most; ghosts: how many ghosts each; flareDepth: occluded by the depth (else by the brightness there)
 *   inset       the split screen's or the picture in picture's resolution (× the screen's; 0: not drawn)
 */
export const FILM_LOOK_TIERS = {
  ultra: { styles: 1, depth: true, taps: 1.5, dof: 64, motion: 'velocity', motionTaps: 16, flare: 8, ghosts: 8, flareDepth: true, inset: 0.75 },
  high: { styles: 1, depth: true, taps: 1, dof: 48, motion: 'velocity', motionTaps: 10, flare: 6, ghosts: 7, flareDepth: true, inset: 0.5 },
  medium: { styles: 1, depth: true, taps: 0.75, dof: 32, motion: 'history', motionTaps: 6, flare: 4, ghosts: 5, flareDepth: true, inset: 0.5 },
  low: { styles: 1, depth: false, taps: 0.5, dof: 16, motion: 'history', motionTaps: 4, flare: 2, ghosts: 4, flareDepth: false, inset: 0.35 },
  lowest: { styles: 1, depth: false, taps: 0.35, dof: 0, motion: 'off', motionTaps: 0, flare: 1, ghosts: 3, flareDepth: false, inset: 0 },
};
