/**
 * A light's settings in a Properties pane (WP-LIGHTUX, FEAT-452): library/models/light.json's params in their
 * groups (Light, Direction, Position), one builder for Edit world's selected light, the 💡 Light
 * button's new-light settings and human.html's studio lights, so there is one panel, not three.
 *
 *   const ctrls = lightParamFolders(gui, params, { onChange, onFinishChange, skip, folder, ranges });
 *
 *   gui            a lil-gui GUI (or folder)
 *   params         the light's params (written in place; missing ones get the model's defaults)
 *   onChange       (key, value) while a slider or the colour moves: live (the drawn light follows)
 *   onFinishChange (key, value) when it is let go: the change kept (undo, rebuild)
 *   skip           keys not shown (human.html's studio lights: they are suns, no reach or cone)
 *   folder         (group) => the folder a group's params go in (default: a folder each, the first open)
 *   ranges         { key: { min, max, step } } a key's slider range for this pane
 * Returns { controllers, update() } (update: every control shows its value again, after a handle's drag).
 */
import { fileModel } from '../models/fileModel.js';
import { LIGHT_KINDS } from '../models/lightWhen.js';
// (a light: its model file, library/models/light.json; FEAT-200 WP-MODELFILES4B)
const LIGHT = fileModel('light');

export const LIGHT_PARAMS = LIGHT.params;

/** The params the panel shows, in order, with their spec (skip left out). */
export function lightPanelKeys(skip = []) {
  return Object.keys(LIGHT.params).filter((k) => !skip.includes(k));
}

export function lightParamFolders(gui, params, { onChange = () => {}, onFinishChange = () => {}, skip = [], folder = null, ranges = {} } = {}) {
  const folders = {};
  const folderOf =
    folder ??
    ((g) => {
      if (!g) return gui;
      if (!folders[g]) {
        folders[g] = gui.addFolder(g);
        if (Object.keys(folders).length > 1) folders[g].close?.();
      }
      return folders[g];
    });
  const controllers = {};
  for (const key of lightPanelKeys(skip)) {
    const spec = { ...LIGHT.params[key], ...(ranges[key] ?? {}) };
    params[key] ??= spec.value;
    const f = folderOf(spec.group);
    let c;
    if (spec.options) c = f.add(params, key, key === 'kind' ? Object.fromEntries(Object.entries(LIGHT_KINDS).map(([k, v]) => [v, k])) : spec.options);
    else if (spec.color) c = f.addColor(params, key);
    else if (typeof spec.value === 'boolean' || typeof spec.value === 'string') c = f.add(params, key);
    else c = f.add(params, key, spec.min, spec.max, spec.step);
    c.name(spec.label ?? key);
    c.onChange?.((v) => onChange(key, v));
    c.onFinishChange?.((v) => onFinishChange(key, v));
    controllers[key] = c;
  }
  return {
    controllers,
    update() {
      for (const c of Object.values(controllers)) c?.updateDisplay?.();
    },
  };
}
