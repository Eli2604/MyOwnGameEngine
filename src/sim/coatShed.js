import RULES from '../files/rules/coverings.json' with { type: 'json' };

/**
 * How fast a creature's covering sheds what it took up (WP-FEATHERMUD, FEAT-197): fur, feathers and a waterfowl's
 * feathers (the numbers: src/files/rules/coverings.json). Feathers lose mud, wet and stains faster than fur (the
 * vane's smooth surface, preening, shaking the water off); a duck fastest of all with the water (its preen oil:
 * the water beads and runs off, little soaks in). Fur is the old behaviour (its entry all 1 and 0).
 *
 *   coveringOf(S, name)   a species (library/models/animal.json SPECIES entry, passed in) → 'fur' | 'feathers' | 'waterfowl'
 *   shedOf(covering)      → { dry, soak, flake, preen, stain } (fur's for an unknown one)
 *
 * Used by sim/bodyWeather.js stepCreatureWeather (its one value: st.covering) and sim/coatTrace.js feedCoat (its
 * map: map.shed, read by sim/traceMap.js stepOnce).
 */
export const COVERINGS = RULES.coverings;
export const COVERING_OF_SPECIES = RULES.species ?? {};

/** A species' covering: its own if it names one, else by its name in the rules, else a bird's feathers (a swimmer's waterfowl), else fur. */
export function coveringOf(S, name) {
  if (S?.covering && COVERINGS[S.covering]) return S.covering;
  if (name && COVERING_OF_SPECIES[name]) return COVERING_OF_SPECIES[name];
  if (S?.kind === 'bird') return S.swims ? 'waterfowl' : 'feathers';
  return 'fur';
}

/** A covering's shedding rates (fur's when unknown or none). */
export function shedOf(covering) {
  return COVERINGS[covering] ?? COVERINGS.fur;
}
