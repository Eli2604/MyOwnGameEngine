/**
 * The renderer's switch in the editor's ▦ View menu (WP-GPUSWITCH, FEAT-332; docs/engine/editor/editor.md "▦ View →
 * Renderer"): for the world's view and for the editor's stage (the Rig, the Objects, the Groups, the pictures), WebGL2
 * or WebGPU, remembered in the browser (render/gpuChoice.js), with the path each is drawing on now. The renderer cannot
 * be swapped under a running page (the world's and the stage's materials, targets and views are made for one), so a
 * change says so and offers ↻ Reload, which opens the page again in the editor's mode (?mode=…) so the choice is taken.
 *
 *   gpuViewGroups({ active, mode, storage, reload }) → the View menu's groups (editor/topBar.js drawView), each
 *     { title, items: [{ key, label, on, hint, select() }] }
 *   active: { world: view.gpu, stage: the stage's gpu record or null (not made yet) }
 *
 * No three.js, only the choices (the tests drive it with stand-ins).
 */
import { SWITCH_RULES, loadEditorGpu, saveEditorGpu, isEditorMode } from '../render/gpuChoice.js';

const NAMES = { webgl: 'WebGL2', webgpu: 'WebGPU' };
const ITEM = { webgl: 'WebGL2 (as ever)', webgpu: 'WebGPU (WebGL2 where the browser has none)' };

/**
 * The page opened again in the editor's mode (the choice is read as it loads: render/gpuChoice.js worldSetting), the
 * link's one-visit overrides (?gpu=, ?stagegpu=) dropped so the choice is what is taken.
 */
export function reloadUrl(href, mode) {
  const u = new URL(href);
  u.searchParams.set('mode', isEditorMode(mode) ? mode : 'edit');
  u.searchParams.delete('gpu');
  u.searchParams.delete(SWITCH_RULES.editor.stageUrlKey);
  return u.href;
}

/** The editor choice a surface's record was opened with ('webgl', or 'webgpu' for WebGPU or Auto asked for). */
const askedOf = (g) => (g.want === 'webgl' ? 'webgl' : 'webgpu');

/** What a surface draws on now, in words: 'WebGPU · <gpu>' or 'WebGL2' (and why, where WebGPU was asked for). */
export function activeText(g) {
  if (!g) return 'not open yet';
  const now = g.label || NAMES[g.path] || g.path;
  if (g.path !== 'webgpu' && g.want && g.want !== 'webgl') return `${now} (${g.want === 'auto' ? 'Auto' : 'WebGPU asked for'}: ${g.reason || 'not available'})`;
  return now;
}

export function gpuViewGroups({ active = {}, mode = 'edit', storage = globalThis.localStorage, reload = null } = {}) {
  const chosen = loadEditorGpu(storage);
  const S = SWITCH_RULES.editor;
  const out = [];
  for (const surface of ['world', 'stage']) {
    const g = active[surface] ?? null;
    // (the world's view of a page opened to play takes the game's setting: said, the choice kept for the editor's next load)
    const playOwned = surface === 'world' && g?.owner === 'play';
    // (a choice other than the one this page opened with, or one the link overrode: taken at the next load)
    const pending = !!g && (playOwned || g.from === 'url' || chosen[surface] !== askedOf(g));
    const items = S.choices.map((c) => ({
      key: `gpu:${surface}:${c}`,
      label: ITEM[c] ?? c,
      on: chosen[surface] === c,
      hint: g?.path === c ? 'now' : '',
      select: () => saveEditorGpu(surface, c, storage),
    }));
    if (pending && reload) items.push({ key: `gpu:${surface}:reload`, label: '↻ Reload to apply', on: false, hint: playOwned ? 'opened to play: the game’s Graphics › Renderer draws' : 'taken at the next load', select: () => reload(mode) });
    out.push({ title: `Renderer · ${S.surfaces[surface]}: now ${activeText(g)}`, items });
  }
  return out;
}
