import RULES from '../files/rules/gpuSwitch.json' with { type: 'json' };

/**
 * The renderer's switch (FEAT-332, WP-GPUSWITCH; docs/engine/rendering/renderer-core.md "The switch"): which path a page
 * opens on, for playing and in the editor. Its numbers and rules: src/files/rules/gpuSwitch.json.
 *
 * Playing: Graphics > Renderer (ui/settings.js graphics.renderer) is Auto, WebGPU or WebGL2; Auto takes WebGPU where the
 * adapter passes autoVerdict, else WebGL2 (render/gpuPath.js openRenderer asks the adapter and calls it).
 * The editor: each surface (world: the world's view on a page opened in an editor mode; stage: the editor's one stage,
 * render/stage.js; faces: faces.html's) remembers WebGL2 or WebGPU on its own, in the browser (loadEditorGpu,
 * saveEditorGpu; the View menu, editor/gpuMenu.js, and faces.html's corner, ui/gpuSwitch.js, set them).
 * The link still overrides for one visit: ?gpu= for the world's view, ?stagegpu= for the stage.
 * Every choice is taken at the next load. Pure but for the storage handed in (node's tests give stand-ins).
 *
 *   autoVerdict(adapter)                         -> { good, why }: Auto's test of a WebGPU adapter
 *   loadEditorGpu(storage)                       -> { world, stage, faces }: 'webgl' | 'webgpu' each
 *   saveEditorGpu(surface, choice, storage)      -> the choices with that one changed (kept)
 *   isEditorMode(mode)                           -> the page opened in an editor mode (?mode=edit, rig, …)
 *   worldSetting({ search, gameSetting, storage }) -> { setting, owner: 'editor' | 'play' }: what the world's view opens with
 *   stageSetting(surface, { search, storage })   -> { setting, search, urlKey }: what a stage opens with (openRenderer's o)
 */
export const SWITCH_RULES = RULES;
export const GPU_CHOICES = RULES.choices;
export const EDITOR_SURFACES = Object.keys(RULES.editor.surfaces);

/** Auto's test of a WebGPU adapter (gpuSwitch.json auto): → { good, why } (why: the first rule it failed, '' when good). */
export function autoVerdict(adapter, rules = RULES.auto) {
  if (!adapter) return { good: false, why: 'no adapter' };
  const info = adapter.info ?? {};
  if (adapter.isFallbackAdapter || info.isFallbackAdapter) return { good: false, why: 'a fallback (software) adapter' };
  const name = [info.vendor, info.architecture, info.device, info.description].filter(Boolean).join(' ').toLowerCase();
  const soft = (rules.softwareNames ?? []).find((s) => name.includes(s));
  if (soft) return { good: false, why: `a software renderer (${soft})` };
  const vendor = String(info.vendor ?? '').toLowerCase();
  if (vendor && (rules.webglVendors ?? []).includes(vendor)) return { good: false, why: `vendor ${vendor} kept on WebGL2` };
  for (const [k, min] of Object.entries(rules.minLimits ?? {})) {
    const v = Number(adapter.limits?.[k] ?? 0);
    if (v < min) return { good: false, why: `${k} ${v} < ${min}` };
  }
  for (const f of rules.features ?? []) if (!adapter.features?.has?.(f)) return { good: false, why: `no ${f}` };
  return { good: true, why: '' };
}

const E = RULES.editor;
const editorDefaults = () => Object.fromEntries(EDITOR_SURFACES.map((s) => [s, E.default]));

/** The editor's choices read back (storage: localStorage or a stand-in), each mended to WebGL2 or WebGPU. */
export function loadEditorGpu(storage = globalThis.localStorage) {
  let s = null;
  try {
    s = JSON.parse(storage?.getItem?.(E.storageKey) ?? 'null');
  } catch {
    s = null;
  }
  const out = editorDefaults();
  if (s && typeof s === 'object') for (const k of EDITOR_SURFACES) if (E.choices.includes(s[k])) out[k] = s[k];
  return out;
}

/** One surface's choice changed and kept. → the choices now (an unknown surface or choice: an error). */
export function saveEditorGpu(surface, choice, storage = globalThis.localStorage) {
  if (!EDITOR_SURFACES.includes(surface)) throw new Error(`gpuChoice: no editor surface '${surface}' (${EDITOR_SURFACES.join(', ')})`);
  if (!E.choices.includes(choice)) throw new Error(`gpuChoice: '${choice}' is not one of ${E.choices.join(', ')}`);
  const out = { ...loadEditorGpu(storage), [surface]: choice };
  try {
    storage?.setItem?.(E.storageKey, JSON.stringify(out));
  } catch {
    // (storage full or blocked: this visit only)
  }
  return out;
}

/** The page opened in one of the editor's modes (?mode=edit, rig, …: gpuSwitch.json editor.editorModes). */
export const isEditorMode = (mode) => E.editorModes.includes(String(mode ?? ''));

/**
 * What the world's view opens with (main.js → gpuPath.js openRenderer's setting; ?gpu= is still read there and wins):
 * the editor's world choice when the page is opened in an editor mode, else the game's Graphics > Renderer.
 */
export function worldSetting({ search = '', gameSetting = null, storage = globalThis.localStorage } = {}) {
  const mode = new URLSearchParams(search ?? '').get('mode');
  if (isEditorMode(mode)) return { setting: loadEditorGpu(storage).world, owner: 'editor' };
  return { setting: gameSetting ?? RULES.play.default, owner: 'play' };
}

/**
 * What an editor stage opens with (render/stage.js prepareEditorStage → openRenderer): its surface's choice, and the
 * link's ?stagegpu= over it (not ?gpu=: that one is the world's view's, and the look bench's WebGPU shots keep the stage
 * as it was). → { setting, search, urlKey } (openRenderer's o).
 */
export function stageSetting(surface = 'stage', { search = '', storage = globalThis.localStorage } = {}) {
  return { setting: loadEditorGpu(storage)[surface] ?? E.default, search: search ?? '', urlKey: E.stageUrlKey };
}
