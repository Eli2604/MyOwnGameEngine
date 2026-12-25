/**
 * The assistant's ground tool (FEAT-258, WP-TRACE2; editor/assistantApi.js mixes it in, editor/assistantTools.js lists
 * GROUND_TOOLS in its own 'ground' group): set the Rig's View › Ground (FEAT-246: rig/groundView.js) — the soil under
 * the thing on the stage (public/library/ground/contact.json soils: snow, dust, mud, sand, grass, wet ground), its
 * depth in metres (kept in the soil's range) and, if asked, one of the trace scenes played on its bed instead
 * (public/library/ground/traces.json examples). Done when called, as the Rig's own controls are.
 *
 * With the Rig workbench open the panel sets it (its status line and the ground under the stage change at once);
 * else the item's stored workbench (localStorage fireSim.rigWorkbench) is changed, read when the Rig opens. Not for
 * a thing of the sky or the water (rig/rigWorkbench.js groundWhyNot): the result says why.
 */
import { GC } from '../sim/contactImage.js';
import { GROUND_SOILS, GROUND_SCENES, normalizeGround, groundWhyNot, normalizeWorkbenchItem, loadWorkbench, saveWorkbench } from '../rig/rigWorkbench.js';

const str = (description, extra = {}) => ({ type: 'string', description, ...extra });
const obj = (properties = {}, required = [], description) => ({ type: 'object', ...(description ? { description } : {}), properties, required, additionalProperties: false });

/** The tool table's entries (editor/assistantTools.js TOOLS). */
export const GROUND_TOOLS = [
  { name: 'setRigGround', kind: 'view', title: 'Rig ground: soil, depth', description: 'The Rig’s View › Ground: the soil under its item and its depth (m, kept in the soil’s range), its traces previewed as it moves; or a trace scene on it. Not for fliers or swimmers.', input: obj({ soil: str('Soil [as set].', { enum: GROUND_SOILS }), depth: { type: 'number', description: 'Depth (m) [the soil’s].' }, scene: str('A trace scene, "" none.', { enum: [...GROUND_SCENES, ''] }), item: str('Rig item [the workbench’s].'), show: { type: 'boolean', description: 'View › Ground on [true].' } }) },
];
export const GROUND_TOOL_NAMES = GROUND_TOOLS.map((t) => t.name);

/** What the ground reads as, for the result. */
function groundSummary(g) {
  const S = GC.soils[g.soil];
  return { soil: g.soil, label: S.label, depth: g.depth, range: [S.min ?? 0, S.max ?? 1], ...(g.scene ? { scene: g.scene } : {}) };
}

export const groundMethods = {
  async setRigGround(a = {}) {
    if (a.soil != null && !GROUND_SOILS.includes(a.soil)) throw new Error(`soil: one of ${GROUND_SOILS.join(', ')}.`);
    if (a.scene && !GROUND_SCENES.includes(a.scene)) throw new Error(`scene: one of ${GROUND_SCENES.join(', ')}, or "".`);
    if (a.depth != null && !Number.isFinite(+a.depth)) throw new Error('depth in metres.');
    const patch = {};
    if (a.soil != null) {
      patch.soil = a.soil;
      if (a.depth == null) patch.depth = GC.soils[a.soil].depth; // (a new soil: its own depth unless one is given)
    }
    if (a.depth != null) patch.depth = +a.depth;
    if ('scene' in a) patch.scene = a.scene || undefined;
    const show = a.show !== false;
    const P = globalThis.__rigWorkbenchPanel;
    const live = P && (a.item == null || a.item === P.id);
    if (live) {
      const why = P.groundWhyNot?.();
      if (why) return { item: P.id, done: false, why };
      P.setGround({ ...patch, ...('scene' in a ? { scene: a.scene || '' } : {}) });
      const it = P.curItem();
      if (show && !it.view?.ground) P.toggleView('ground');
      return { item: P.id, live: true, view: !!P.curItem().view?.ground, ...groundSummary(P.curItem().ground) };
    }
    const id = a.item ?? null;
    if (!id) return { done: false, why: 'No Rig item: open the Rig (?mode=rig) or name an item.' };
    const storage = this.o?.storage ?? globalThis.localStorage;
    const all = loadWorkbench(storage);
    const it = all[id] ?? normalizeWorkbenchItem({}, id);
    const why = groundWhyNot({ item: id, environment: it.environment });
    if (why) return { item: id, done: false, why };
    it.ground = normalizeGround({ ...it.ground, ...patch });
    if ('scene' in a && !a.scene) delete it.ground.scene;
    if (show) it.view = { ...it.view, ground: true };
    all[id] = it;
    if (!saveWorkbench(all, storage)) throw new Error('The workbench could not be kept in this browser.');
    return { item: id, live: false, view: !!it.view.ground, ...groundSummary(it.ground), note: 'Kept for the item; shown when the Rig opens it.' };
  },
};
