import { loadSailorAssets } from '../operator/rig.js';

/**
 * The bare body (operator/rig.js loadSailorAssets: the sculpt without the soldier's ear
 * defenders, goggles band and neck scarf, the hands bare) for people who are no soldiers: a
 * voyage's seamen, a tavern's keeper and its locals (render/enemies.js, e.body 'bare'), the
 * boatmen of a boat's `crew` (render/boatCrew.js). The frigate's crew has its own
 * (render/frigateCrew.js), made the same way.
 *
 *   bareAssets()            the assets, loaded once in the browser (null until then)
 *   stripKit(fig, A)        none of the soldier's kit on the figure: armour, the knife's sheath on
 *                           his thigh, the flash-bang on his belt, the headset's microphone
 *   seamanOutfit(seed, o)   a seaman's clothes (src/people/kit/outfits.js: the library object kit/outfits/seaman)
 */
let A = null, loading = false;
export function bareAssets() {
  if (A) return A;
  if (!loading && typeof window !== 'undefined' && typeof Worker !== 'undefined') {
    loading = true;
    loadSailorAssets({ lod: 'game' }).then((a) => (A = a), () => (loading = false));
  }
  return null;
}
/** (the tests: assets given) */
export function setBareAssets(a) {
  A = a;
}

export function stripKit(fig, assets) {
  fig.autoFlash = false;
  fig.setArmour?.(false);
  for (const o of fig.bones?.thighR?.children ?? []) if (!o.isBone) o.visible = false;
  fig.kitFlags = { ...(fig.kitFlags ?? {}), flash: false };
  if (fig.flashBelt) fig.flashBelt.visible = false;
  for (const o of fig.headFrame?.children ?? []) if (o.geometry === assets?.mic || o.geometry === assets?.foam) o.visible = false;
  return fig;
}

export { seamanOutfit } from '../people/kit/outfits.js';
