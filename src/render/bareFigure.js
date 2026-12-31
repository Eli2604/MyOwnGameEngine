import { loadSailorAssets } from '../operator/rig.js';
import { BLANK_KIT } from '../ai/loadout.js';

/**
 * The bare body (operator/rig.js loadSailorAssets: the sculpt without the soldier's ear
 * defenders, goggles band and neck scarf, the hands bare) for people who are no soldiers: a
 * voyage's seamen, a tavern's keeper and its locals (render/enemies.js, e.body 'bare'), the
 * boatmen of a boat's `crew` (render/boatCrew.js). The frigate's crew has its own
 * (render/frigateCrew.js), made the same way.
 *
 *   bareAssets()            the assets, loaded once in the browser (null until then)
 *   stripKit(fig, A)        the blank person's kit on the figure (ai/loadout.js BLANK_KIT, FEAT-274 WP-REBASE
 *                           stage 2: setLoadout): nothing of the soldier's, no armour, helmet, pack, knife's sheath,
 *                           flash-bang or torch on his belt, no headset; it was those pieces hidden one by one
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
  // (a figure of the tests' without one: the pieces as before)
  if (fig.setLoadout) fig.setLoadout(BLANK_KIT);
  else {
    fig.setArmour?.(false);
    fig.kitFlags = { ...(fig.kitFlags ?? {}), flash: false };
    if (fig.flashBelt) fig.flashBelt.visible = false;
  }
  // (the headset's foam too: the bare body's head may carry its mesh, as the frigate's crew's did)
  fig.headFrame?.traverse((o) => { if (o.geometry === assets?.mic || o.geometry === assets?.foam) o.visible = false; }); // (in the mic's own group: operator/rig.js parts.mic)
  return fig;
}

export { seamanOutfit } from '../people/kit/outfits.js';
