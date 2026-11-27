/**
 * The animations shipped with the game: built-in clips edited in the Rig and saved (overrides)
 * and new animations (clips, disciplines), as ai/customAnims.js keeps its library. The boot
 * (main.js installCustom) installs them under the browser's own library (an edit there wins).
 *
 * Written by tools, not by hand: the Rig's "⇪ To the project" (scripts/serve.mjs --dev-save:
 * POST /__dev/clips writes this file only), or `node scripts/clips.mjs merge <export.json>`.
 * The line after this comment is `export default <JSON>;` (scripts/clipData.mjs reads it back).
 */
export default {"kind":"fireSim.clips","version":1,"clips":{},"disciplines":{},"overrides":{}};
