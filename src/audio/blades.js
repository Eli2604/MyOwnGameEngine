import { modes } from './physics.js';

/**
 * The sound of blades (PLAN3 DX): swords and knives by their physics, as numbers (no Web Audio:
 * audio/sound.js SoundScape.swish / scrape / impact play them; tested in Node).
 *
 *  - The swing (swingWhoosh): the air shed off the blade in vortices at the Strouhal frequency,
 *    f = St·v/d (St ≈ 0.2, d the blade's thickness across the flow), from the hilt's speed to the
 *    tip's: a band swept up and down with the swing's speed; its power as a compact dipole's,
 *    ∝ ρ v⁶ L d / c³ (+60 dB a decade of speed): a fast cut a loud whoosh, a slow one a breath.
 *  - The blow (bladeHit): what the edge meets, as an impact's fields for audio/physics.js
 *    impactSound (the material pair, the shapes, how they are held): blade on blade (two steel bars
 *    held in the hands: they ring, a little damped by the grip), on plate armour (steel on a steel
 *    plate over padding: a clang, damped), on lamellar (steel on lacquered scales: a clack), on a
 *    shield (steel into oak: a knock), on flesh (a thud, no ring). The effective mass is the blade's
 *    at its centre of percussion; the speed the edge's.
 *  - The bind (bladeScrape): one blade sliding along the other after a parry: the asperities
 *    excite the blades' own modes (the struck bar's) as a rough noise, as long as the slide is
 *    over its speed, brighter the faster.
 */
export const BLADES = {
  longsword: { len: 0.95, thick: 0.006, chord: 0.045, mass: 1.4, tip: 15 },
  katana: { len: 0.72, thick: 0.007, chord: 0.032, mass: 1.15, tip: 17 },
  knife: { len: 0.18, thick: 0.004, chord: 0.025, mass: 0.25, tip: 9 },
  sabre: { len: 0.82, thick: 0.006, chord: 0.035, mass: 0.9, tip: 18 },
  machete: { len: 0.45, thick: 0.003, chord: 0.05, mass: 0.6, tip: 14 },
  spear: { len: 0.3, thick: 0.03, chord: 0.04, mass: 1.8, tip: 8 }, // (the shaft swung: a thick pole, a low whoosh)
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const bladeOf = (b) => (typeof b === 'object' && b ? b : BLADES[b] ?? BLADES.longsword);

/** A cut's or a thrust's edge speed (m/s): a cut swung from the shoulders, a thrust driven by the body. */
export const edgeSpeed = (blade, move = 'cut', power = 1) => (move === 'thrust' ? 0.45 : 1) * bladeOf(blade).tip * power;

/**
 * The swing's whoosh: { f (Hz, at the tip at its fastest), lo (at the hilt), q, db (at 1 m), gain
 * (0..1 for the mix), dur (s), rise (s to the fastest) }.
 */
export function swingWhoosh({ blade = 'longsword', speed = null, move = 'cut' } = {}) {
  const B = bladeOf(blade);
  const v = Math.max(0.5, speed ?? edgeSpeed(B, move));
  const f = (0.2 * v) / B.thick;
  // (a compact dipole: ~60 dB at 1 m for a longsword's cut at 15 m/s; +60 dB a decade of speed, + its size)
  const db = 60 + 60 * Math.log10(v / 15) + 10 * Math.log10((B.len * B.chord) / (0.95 * 0.045));
  const dur = clamp((1.4 * B.len) / Math.max(1, v) + 0.12, 0.12, 0.6);
  return { f: clamp(f, 150, 6000), lo: clamp(f * 0.3, 80, 3000), q: 1.4, db, gain: clamp(10 ** ((db - 70) / 30), 0, 1), dur, rise: dur * 0.45 };
}

/** What a blow lands on, by the man it lands on and where (a parry: the blade). */
export function targetOf(h, move = 'cut', parried = false) {
  if (parried) return 'blade';
  const o = h?.outfit?.id ?? h?.archetype; // (the arena's knights are dressed by their archetype: ai/archetypes.js)
  if (h?.shield || h?.kit?.shield) return move === 'thrust' ? 'shield' : 'flesh';
  // (a cut goes for where the armour is not; a thrust into the body meets it)
  if (move === 'thrust') {
    if (o === 'knight' || o === 'king' || h?.kit?.armour === 'plate') return 'plate';
    if (o === 'samurai') return 'lamellar';
  }
  return 'flesh';
}

const STRUCK = {
  blade: { mat: 'steel', shape: 'bar', size: null, damp: 0.0006 }, // (held in the hands: it still rings)
  plate: { mat: 'steel', shape: 'plate', size: 0.35, damp: 0.006 }, // (on its padding: the ring cut short)
  lamellar: { mat: 'scales', shape: 'plate', size: 0.12, damp: 0.03 },
  shield: { mat: 'oak', shape: 'plate', size: 0.6, damp: 0.04 },
  flesh: { mat: 'flesh', shape: 'soft', size: 0.4, damp: 0 },
};

/**
 * A blow's impact fields (an event for audio/sound.js impact → audio/physics.js impactSound):
 * { materials, shapes, damp, mass, speed, energy, radius, size, sizeA, scrape? }.
 */
export function bladeHit({ blade = 'longsword', target = 'flesh', move = 'cut', speed = null, other = null } = {}) {
  const B = bladeOf(blade);
  const T = STRUCK[target] ?? STRUCK.flesh;
  const v = Math.max(0.5, speed ?? edgeSpeed(B, move) * (target === 'blade' ? 0.6 : 0.8));
  const mass = B.mass * 0.55; // (at its centre of percussion)
  const size = T.size ?? bladeOf(other ?? blade).len;
  const out = {
    materials: ['steel', T.mat],
    shapes: ['bar', T.shape],
    // (the blade rings across its width, edge to edge: its modes in the hundreds of Hz to kHz; the struck one's too)
    thick: [B.chord / B.len, target === 'blade' ? bladeOf(other ?? blade).chord / bladeOf(other ?? blade).len : null],
    damp: [0.0006, T.damp], // (the blade held in the hands rings a little shorter than one hanging free)
    mass,
    speed: v,
    energy: 0.5 * mass * v * v,
    radius: target === 'flesh' ? 0.004 : 0.0015, // (an edge: a small contact, a bright one on metal)
    size,
    sizeA: B.len,
  };
  if (target === 'blade') out.scrape = bladeScrape({ blade, speed: v * 0.35, length: 0.15 + 0.25 * Math.min(1, v / 12) });
  return out;
}

/** The bind after a parry: { dur, band (Hz), q, partials (the blade's ring), gain }. */
export function bladeScrape({ blade = 'longsword', speed = 3, length = 0.3 } = {}) {
  const B = bladeOf(blade);
  const v = Math.max(0.3, speed);
  const dur = clamp(length / v, 0.05, 0.6);
  const md = modes('steel', B.len, 'bar', B.chord / B.len, 0.0006);
  const partials = md.f.slice(0, 4).map((f, i) => ({ f, tau: Math.min(md.tau[i], 0.4), amp: md.amp[i] }));
  return { dur, band: clamp(1800 + 700 * v, 1500, 9000), q: 1.1, partials, gain: clamp(0.15 + 0.08 * v, 0.1, 0.6) };
}
