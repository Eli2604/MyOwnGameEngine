/**
 * Code-built objects as library files (FEAT-177): models the engine builds in code baked into 📦 Objects entries with
 * meshes, pieces, rigs, part physics and hit zones. The examples (objects/examples.js) and the project library
 * (scripts/codeObjects.mjs) write them as files the editor can open, update, place in a scene and reuse.
 *
 * FEAT-200: an object whose file is its source is no longer made here (objects/fileObjects.js FILE_OBJECT_RECIPES, a
 * recipe with `file: true`; scripts/codeObjects.mjs checks it as a file, objects/fileCheck.js): the dog and the human
 * face of pieces, the vehicles, the birds, the dragon and the phoenix (PLAN3 GX, GY), and the house, the brick house, the
 * brazier, the fence, the furniture, the couch, the shipyard, the terminal, the cenote and the climbing gym, whose
 * builders here are deleted (PLAN3 HN). What is still made by code: what the world draws with its own builders, baked
 * as they are built (objects/bakedObjects.js, objects/bakedModels.js).
 */
import { BAKED_RECIPES } from './bakedObjects.js';
import { BAKED_MODEL_RECIPES, TREE_RECIPES } from './bakedModels.js';
import { FILE_OBJECT_RECIPES } from './fileObjects.js';

const recipes = [];

/** What the world draws with its own builders (render/*), baked as they are built (objects/bakedObjects.js): the rest of
 * the creatures and dog breeds, the detailed helicopter, the train car, the shaped cars, the village and the docks. */
recipes.push(...BAKED_RECIPES);
/** The second pass (objects/bakedModels.js): every tree kind, nature, props, vehicles, buildings, the frigate's gun,
 *  anchor and capstan, the drone camp's pieces and the port's boxes and cranes, from their models and drawings. */
recipes.push(...TREE_RECIPES, ...BAKED_MODEL_RECIPES);
// (the objects whose files are their source, their code deleted: FEAT-200, objects/fileObjects.js)
recipes.push(...FILE_OBJECT_RECIPES);

/** The code-built object examples: recipes with their builders (objects/examples.js). */
export const CODE_OBJECT_EXAMPLES = recipes;
