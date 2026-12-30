import { zoneMask, zoneGrow, zoneFields, HAIR_MASK } from '../sim/hairMask.js';
import CARD_RULES from '../files/rules/hairCards.json' with { type: 'json' };
import RULES from '../files/rules/hairZones.json' with { type: 'json' };

/**
 * The face's hair grown where its zones are painted (FEAT-418, WP-HAIRZONE2A: stage 2a of docs/plans/hair-growth-brushes.md).
 * Pure (no three.js). The generators ask a groom (sim/groom.js resolveGroom: its `zones`) for the zones of one base that
 * have something painted, and grow each where its mask says:
 *
 *   paintedZones(G, base)   → { builtIn: { name, M } | null, own: [{ name, M, R, look }] } or null (nothing painted: the
 *                             generators then run exactly as before, byte for byte). builtIn: the base's own zone (beard,
 *                             brows; scalp for stage 2b) with a mask, its delta over the formula; own: the user's zones of
 *                             that base with a mask (a goatee, sideburns…), R their fields as a groom region (groomAt reads
 *                             it: len, dens, clump, curl, lie, root, tip; sim/hairMask.js zoneFields), look { thick, rootDark }.
 *   builtInGrow(Z, def)     → the base's formula with its painted delta over it (def itself when its zone has no mask)
 *   ownGrow(z, h)           → a user's zone's grow at a head-local point (its mask alone: no default)
 *   rootShade(rgb, rd)      → a root colour with a zone's own rootDark baked in (none: the colour itself)
 *   zoneRegion(G, name)     → a user's face zone by name (the sculpted head's shells read their region so)
 *   ownZoneNames(G, base)   → the user's painted zones of a base (the ICT head grows them itself: hairGroom.js ictShellDrop)
 *
 * The scalp (stage 2b) is the same hook: paintedZones(G, 'scalp').
 */
export const HAIR_ZONE_RULES = RULES;
const CACHE = new WeakMap();

/** A zone's look the cards bake in: its thickness (× the cards' width) and its own root darkening (null: the shader's alone). */
const lookOf = (z) => ({ thick: Number.isFinite(z.thick) && z.thick > 0 ? z.thick : 1, rootDark: Number.isFinite(z.rootDark) ? z.rootDark : null });

export function paintedZones(G, base) {
  const Z = G?.zones;
  if (!Z || typeof Z !== 'object') return null;
  let C = CACHE.get(G);
  if (!C) CACHE.set(G, (C = {}));
  if (base in C) return C[base];
  let builtIn = null;
  const own = [];
  for (const [name, z] of Object.entries(Z)) {
    if (!z?.mask) continue;
    const b = HAIR_MASK.builtIn[name] ?? z.base;
    if (b !== base) continue;
    const M = zoneMask(z);
    if (!M || M.empty) continue;
    if (HAIR_MASK.builtIn[name]) {
      if (name === base) builtIn = { name, M };
      continue;
    }
    const R = zoneFields(name, z, G.regions ?? {});
    if (!(R.len > 0) || !(R.dens > 0)) continue;
    own.push({ name, M, R, look: lookOf(z) });
  }
  return (C[base] = builtIn || own.length ? { builtIn, own } : null);
}
/** The base's formula with its painted delta over it (sim/hairMask.js zoneGrow): def itself when its own zone has no mask. */
export function builtInGrow(Z, def) {
  const M = Z?.builtIn?.M;
  return M ? (h, ...rest) => zoneGrow(M, h, def(h, ...rest), 'head') : def;
}
/** A user's zone's grow at a head-local point: its mask alone (no default; the lips, eyelids and nostrils never grow). */
export const ownGrow = (z, h) => zoneGrow(z.M, h, 0, 'head');
/** A root colour (sRGB 0..1) with a zone's own rootDark baked in against the cards' shader's (hairCards.json shade.rootDark). */
export function rootShade(rgb, rootDark) {
  if (rootDark == null || !rgb) return rgb;
  const k = ((1 - Math.min(0.99, rootDark)) / (1 - CARD_RULES.shade.rootDark)) ** (1 / RULES.rootGamma);
  return rgb.map((x) => Math.min(1, x * k));
}
/** A user's face zone by name (beard or brows base), or null. */
export function zoneRegion(G, name) {
  for (const b of ['beard', 'brows']) {
    const z = paintedZones(G, b)?.own.find((o) => o.name === name);
    if (z) return z;
  }
  return null;
}
/** The user's painted zones of a base, by name. */
export const ownZoneNames = (G, base) => paintedZones(G, base)?.own.map((z) => z.name) ?? [];
/**
 * Which of a base's systems grows most at a head-local point: [grow, R, look] (look null: the built-in's) among the built-in
 * (def: its formula, its region R0 when it grows: len and dens over 0) and the user's zones; null when none.
 */
export function strongestAt(Z, h, def, R0) {
  let best = null;
  if (R0) {
    const g = Z?.builtIn ? zoneGrow(Z.builtIn.M, h, def(h), 'head') : def(h);
    best = [g, R0, null];
  }
  for (const z of Z?.own ?? []) {
    const g = ownGrow(z, h);
    if (!best || g > best[0]) best = [g, z.R, z.look];
  }
  return best;
}
