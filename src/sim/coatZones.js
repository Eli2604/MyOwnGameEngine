/**
 * A creature's coat grown from its painted zones (WP-FURBRUSH, the user's answer 657, 2026-12-30: "make uniform": the dogs, the
 * horses and the rest, and the dog head object, get the people's hair brushes: zones, 🌱 Grow here, 🪒 Shave, length, fill,
 * thin, one panel, one undo history). Pure (no three.js): render/furGroom.js (the merged coats: dogs, cats, the merged
 * animals), render/beasts.js (the hoofed beasts' and the fox's hide, through sim/kindGroom.js hideGroom) and render/dogHead.js
 * (the dog head object) read a groom's zones (sim/groom.js normalizeGroom keeps them for a dog or an animal:
 * sim/hairMask.js normalizeZones(Z, { creature: true })) at each vertex's rest point.
 *
 * The zones are masks in the creature's rest frame (hairMask.json frames.coat: x its left, y up, z its nose):
 *  - the built-in **coat** (hairMask.json creature.builtIn): the coat as its kind has it is its default (1 everywhere); its
 *    paint takes it away (🪒 Shave) or puts it back (🌱 Grow here). Where it grows g its coat's length × g^lenPow and density ×
 *    min(1, g × densGain) (hairMask.json creature.grow): a light shave shortens, a full one leaves it bare.
 *  - a zone of its own (base coat: a longer ruff, a clipped patch, another colour): where its mask grows gz and it beats the
 *    coat (a tie goes to it: painted over the coat, it is its there), its own length, density × min(1, gz × densGain), clump,
 *    curl, lie and colours.
 *
 *   coatZones(zones)          → { M (the built-in coat's mask or null), own: [{ name, M, R (its fields), root, tip (rgb 0..1 or
 *                               null) }] } or null (nothing painted, no zone of its own: every coat drawn as before)
 *   coatAt(Z, p, out)         → out { g (the coat's grow at p), z (the zone of its own winning there, or null), gz (its grow) }
 *   coatField(Z, p, f)        the fields groomAt gave at p (len, dens, clump, curl, lie, root, tip, paint) changed by the zones in
 *                             place → 'own' | 'coat' (changed) | null (as it was)
 *   coatKey(zones)            what the shells read of the zones ('' none: an own groom's key as before)
 */
import { zoneMask, zoneGrow, zoneFields, HAIR_MASK, zonesKey, hasZoneMask } from './hairMask.js';
import { hexRGB } from './groom.js';

const CR = HAIR_MASK.creature;
const FRAME = 'coat';
const CACHE = new WeakMap();
const min1 = (x) => (x < 1 ? x : 1);

export function coatZones(zones) {
  if (!zones || typeof zones !== 'object') return null;
  if (CACHE.has(zones)) return CACHE.get(zones);
  let M = null;
  const own = [];
  for (const [name, z] of Object.entries(zones)) {
    if (!hasZoneMask(z)) continue;
    const K = zoneMask(z, FRAME);
    if (!K || K.empty) continue;
    if (CR.builtIn[name]) {
      M = K;
      continue;
    }
    const R = zoneFields(name, { ...z, base: 'coat' }, {});
    if (!(R.len > 0) || !(R.dens > 0)) continue;
    own.push({ name, M: K, R, root: hexRGB(z.root), tip: hexRGB(z.tip) });
  }
  const out = M || own.length ? { M, own } : null;
  CACHE.set(zones, out);
  return out;
}

export function coatAt(Z, p, out = {}) {
  out.g = Z?.M ? zoneGrow(Z.M, p, 1, FRAME) : 1;
  out.z = null;
  out.gz = 0;
  for (const o of Z?.own ?? []) {
    const g = zoneGrow(o.M, p, 0, FRAME);
    if (g > 0 && g >= out.g && g > out.gz) (out.z = o), (out.gz = g);
  }
  return out;
}

const _a = {};
export function coatField(Z, p, f) {
  if (!Z) return null;
  coatAt(Z, p, _a);
  const G = CR.grow;
  if (_a.z) {
    const R = _a.z.R;
    f.len = R.len;
    f.dens = R.dens * min1(_a.gz * G.densGain);
    f.clump = R.clump ?? f.clump;
    f.curl = R.curl ?? f.curl;
    f.lie = R.lie ?? f.lie;
    if (_a.z.root) {
      f.root = _a.z.root;
      f.tip = _a.z.tip ?? _a.z.root;
      f.paint = 1;
    }
    return 'own';
  }
  if (_a.g >= 1) return null;
  f.len *= _a.g ** G.lenPow;
  f.dens *= min1(_a.g * G.densGain);
  return 'coat';
}

/** The zones' part of a creature's own groom key (render/beasts.js setBeastGroom, sim/kindGroom.js ownGroomKey). */
export const coatKey = (zones) => (zones && Object.keys(zones).length ? zonesKey(zones) : '');
