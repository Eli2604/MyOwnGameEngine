/**
 * The ship's world steps, registered with the engine (sim/worldSteps.js, ENG-134: the engine imports
 * no ship): the frigates (her hull on the waves, her sails, anchors and guns: frigateWorld.js) in the
 * 'ships' slot, the shipyards (shipyard.js) in the 'yards' slot. Loaded with the models (models/index.js: the frigate's
 * model file, public/library/models/frigate.json, puts her in a scene); after the frigates in that slot, their fleets
 * (src/ai/commanders/fleet.js, FEAT-193). Her points a model file's hooks name (rig/kindPoints.js: `frigate.entryPort`,
 * where the boat alongside takes you down her side) worked out here from her layout.
 */
import { onWorldStep } from '../../sim/worldSteps.js';
import { stepFrigates } from './frigateWorld.js';
import { stepShipyards } from '../../world/transport/sea/shipyard.js';
import { PREY } from '../../sim/kraken.js';
import { halfBreadth, railY, stemX, sternX, KEEL_Y, KEEL_DEPTH, DECK_Y, frigateLayout } from './frigateLayout.js';
import { registerKindPoints } from '../../rig/kindPoints.js';
import { hullStruck, rigStruck, damageOf } from './damage.js';
import { getUnderWay, floorAt } from './frigateWorld.js';
import { abandonShip } from '../../ai/commanders/naval.js';
import { limbOnSails } from './sails.js';
import './aboard.js'; // (her men's falls on her decks: registered with sim/flung.js)
// (her fleet, FEAT-193: imported last, after her own modules: the order they register in is kept)
import { stepWorldFleets } from '../../ai/commanders/fleet.js';

onWorldStep('ships', 'frigates', stepFrigates);
// (the fleets after the frigates' step: the scene's bound once, each fleet's command a step on: src/ai/commanders/fleet.js)
onWorldStep('ships', 'fleets', stepWorldFleets);
onWorldStep('yards', 'shipyards', stepShipyards);

// her points for her model file's hooks (FEAT-200, WP-MODELFILES2): the entry port, on the starboard gangway at the top of
// the steps up her side, at the quarterdeck's height (where you come aboard from a boat, and E takes you down into it)
registerKindPoints('frigate', () => {
  const E = frigateLayout().entry;
  return { entryPort: [E.top[0], DECK_Y.quarterdeck, E.top[2]] };
});

// the kraken's prey (sim/kraken.js PREY): her shape, what its blows do to her (its arms through her canvas too), her crew abandoning her
Object.assign(PREY, { halfBreadth, railY, stemX, sternX, KEEL_Y, KEEL_DEPTH, DECK_Y, hullStruck, rigStruck, damageOf, getUnderWay, floorAt, abandonShip, limbOnSails });
