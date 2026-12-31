/**
 * The parameters of a placed object's file in the editor's panel (FEAT-227: objects/fileParams.js): a 📦 library
 * object placed in a scene (type 'imported') shows its file's `params` under its own (the model's, from code):
 *   pose    a control; its value the placement's (node.params.fileParams), its pieces moved by it (posePieces)
 *   place   a control; the placement's value
 *   shape   a control when the file is laid from its parameters (a layout): a new value writes a new file (the entry
 *           with that value, its id; this browser's library, then the project's: POST /__dev/objects) and the
 *           placement names it; a file its maker made (a mesh: tools/authoring) shows the value only
 *
 *   fileParamsFolder(gui, ob, E, change)   the folder (none when its file has no parameters)
 */
import { paramSpecs, setParam, laidFromParams } from '../objects/fileParams.js';
import { remember } from './settingsPanel.js';
import { modelStore } from '../objects/modelStore.js';

/** A new shape file kept: its files the old one's (its layout lays it), in this browser, then in the project. */
async function keepShapeFile(E, file) {
  const store = modelStore();
  const files = await store.files(E.id);
  if (files.length) await store.putFiles(file.id, files);
  await store.save(file);
  try {
    const { saveToProject } = await import('../objects/projectLibrary.js');
    await saveToProject(store, file.id);
    return { saved: true };
  } catch (e) {
    return { saved: false, error: String(e?.message ?? e) };
  }
}

export function fileParamsFolder(gui, ob, E, change) {
  const specs = paramSpecs(ob, null, E);
  if (!specs.length) return null;
  const f = remember(gui.addFolder('Its file’s parameters'), `group:imported:file`, true);
  const holder = Object.fromEntries(specs.map((p) => [p.key, p.value]));
  const status = { s: E.id };
  const laid = laidFromParams(E);
  for (const { key, spec, role } of specs) {
    const name = `${spec.label ?? key}${role === 'pose' ? ' (pose)' : role === 'shape' ? ' (shape: a new file)' : ''}`;
    let c;
    if (spec.options) c = f.add(holder, key, spec.options);
    else if (spec.color) c = f.addColor(holder, key);
    else if (typeof spec.value === 'boolean' || typeof spec.value === 'string') c = f.add(holder, key);
    else c = f.add(holder, key, spec.min, spec.max, spec.step);
    c.name(name);
    if (role === 'shape' && !laid) {
      c.disable();
      continue;
    }
    c.onFinishChange(async (v) => {
      const r = setParam(ob, key, v, null, E);
      if (r.error) {
        status.s = `${key}: ${r.error}`;
        return f.controllersRecursive?.().forEach((x) => x.updateDisplay?.());
      }
      if (r.file) {
        status.s = 'writing…';
        const w = await keepShapeFile(E, r.file);
        status.s = r.file.id + (w.saved ? '' : ` (this browser only: ${w.error})`);
      }
      change();
    });
  }
  f.add(status, 's').name('Its file').disable();
  return f;
}
