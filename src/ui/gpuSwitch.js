/**
 * A page's own renderer switch in a corner (WP-GPUSWITCH, FEAT-332): faces.html's head drawn on WebGL2 or WebGPU,
 * remembered in the browser (render/gpuChoice.js, its surface 'faces'), the path drawing now beside it. The renderer
 * cannot be swapped under the running page, so a change offers ↻ Reload (the link's ?stagegpu= dropped so the choice is
 * what is taken).
 *
 *   mountGpuSwitch({ surface, active, host, storage }) → the element (active: the stage's record, render/stage.js
 *   prepareEditorStage / stageGpu)
 */
import { SWITCH_RULES, loadEditorGpu, saveEditorGpu } from '../render/gpuChoice.js';

const NAMES = { webgl: 'WebGL2', webgpu: 'WebGPU' };

export function mountGpuSwitch({ surface = 'faces', active = null, host = globalThis.document?.body, storage = globalThis.localStorage } = {}) {
  const doc = globalThis.document;
  const box = doc.createElement('div');
  box.id = 'gpuSwitch';
  box.style.cssText = 'position:fixed;right:8px;bottom:8px;z-index:20;font:12px system-ui,sans-serif;color:#ddd;background:#000a;padding:4px 8px;border-radius:4px';
  const now = doc.createElement('span');
  const sel = doc.createElement('select');
  sel.title = `${SWITCH_RULES.editor.surfaces[surface] ?? surface}: the renderer, taken at the next load`;
  for (const c of SWITCH_RULES.editor.choices) sel.add(new Option(NAMES[c] ?? c, c, false, loadEditorGpu(storage)[surface] === c));
  const reload = doc.createElement('button');
  reload.textContent = '↻ Reload to apply';
  const asked = active ? (active.want === 'webgl' ? 'webgl' : 'webgpu') : 'webgl';
  const show = () => (reload.hidden = sel.value === asked && active?.from !== 'url');
  sel.addEventListener('change', () => (saveEditorGpu(surface, sel.value, storage), show()));
  reload.addEventListener('click', () => {
    const u = new URL(globalThis.location.href);
    u.searchParams.delete(SWITCH_RULES.editor.stageUrlKey);
    globalThis.location.assign(u.href);
  });
  const fell = active && active.want !== 'webgl' && active.path !== 'webgpu' ? ` (${active.reason || 'no WebGPU'})` : '';
  now.textContent = `Now: ${active?.label || NAMES[active?.path] || 'WebGL2'}${fell} · `;
  box.dataset.path = active?.path ?? 'webgl';
  box.append(now, sel, reload);
  show();
  host?.append?.(box);
  return box;
}
