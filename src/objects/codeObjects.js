/**
 * Code-built objects as library files (FEAT-177): models the engine builds in code baked into 📦 Objects entries with
 * meshes, pieces, rigs, part physics and hit zones. The examples (objects/examples.js) and the project library
 * (scripts/codeObjects.mjs) write them as files the editor can open, update, place in a scene and reuse.
 *
 * FEAT-200: no object is made by code any more: every recipe is a file's (objects/fileObjects.js FILE_OBJECT_RECIPES,
 * `file: true`; scripts/codeObjects.mjs checks it as a file, objects/fileCheck.js), the objects the world still draws
 * with its own builders too (the trees, the props, the frigate: their object files are the source; the world's own
 * builders stay in models/ and render/ until the world draws the files). The recipes that baked models' prims and
 * drawings (objects/bakedModels.js, objects/bakedObjects.js BAKED_RECIPES) are deleted.
 */
import { FILE_OBJECT_RECIPES } from './fileObjects.js';

/** The object examples: the file recipes (its file the source). */
export const CODE_OBJECT_EXAMPLES = FILE_OBJECT_RECIPES;
