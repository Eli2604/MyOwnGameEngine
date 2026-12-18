/**
 * What lies on a reef's bed (PLAN3 HG, FEAT-207): shells (cowries, conches, clams, scallops,
 * urchins' tests), coral rubble, sponges and stones; each kind one small file here (its label, its
 * sim material, its sizes, colours and how much of it lies in each of a reef's zones, its one
 * geometry), drawn instanced by render/underseaDressing.js (one mesh a kind, never a copy per
 * variant: the instances' scale, turn and colour make the variety) and baked into the 📦 Objects
 * library as nature/sea/sea-bed (objects/bakedModels.js).
 *
 * Their sim materials: the shells, the tests and the rubble are calcium carbonate, the sim's
 * `stone` (limestone, CaCO₃; its `coral` is the living reef's rock), the sponges `foam` (soft,
 * porous), the stones `stone`. The sea grass between them is the sim's `seagrass`.
 */
import cowrie from './cowrie.js';
import conch from './conch.js';
import clam from './clam.js';
import scallop from './scallop.js';
import urchinTest from './urchinTest.js';
import rubble from './rubble.js';
import sponge from './sponge.js';
import stone from './stone.js';

export const SEABED_KINDS = [cowrie, conch, clam, scallop, urchinTest, rubble, sponge, stone];
export const SEABED = Object.fromEntries(SEABED_KINDS.map((k) => [k.id, k]));
