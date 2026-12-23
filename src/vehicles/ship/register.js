/**
 * The ship's world steps, registered with the engine (sim/worldSteps.js, ENG-134: the engine imports
 * no ship): the frigates (her hull on the waves, her sails, anchors and guns: frigateWorld.js) in the
 * 'ships' slot, the shipyards (shipyard.js) in the 'yards' slot. Loaded by the models that put them
 * in a scene (models/frigate.js; every model is loaded with the simulation, models/index.js).
 */
import { onWorldStep } from '../../sim/worldSteps.js';
import { stepFrigates } from './frigateWorld.js';
import { stepShipyards } from '../../world/transport/sea/shipyard.js';
import { PREY } from '../../sim/kraken.js';
import { halfBreadth, railY, stemX, sternX, KEEL_Y, KEEL_DEPTH, DECK_Y } from './frigateLayout.js';
import { hullStruck, rigStruck, damageOf } from './damage.js';
import { getUnderWay, floorAt } from './frigateWorld.js';
import { abandonShip } from '../../ai/commanders/naval.js';
import { limbOnSails } from './sails.js';
import '../core/deckRagdoll.js'; // (her men's falls on her decks: registered with sim/flung.js)

onWorldStep('ships', 'frigates', stepFrigates);
onWorldStep('yards', 'shipyards', stepShipyards);

// the kraken's prey (sim/kraken.js PREY): her shape, what its blows do to her (its arms through her canvas too), her crew abandoning her
Object.assign(PREY, { halfBreadth, railY, stemX, sternX, KEEL_Y, KEEL_DEPTH, DECK_Y, hullStruck, rigStruck, damageOf, getUnderWay, floorAt, abandonShip, limbOnSails });
