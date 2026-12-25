/**
 * The 📦 Objects' fields of an edge-decal layer (FEAT-366; objects/layerPanel.js draws them in the picked layer's place
 * of a mask): the rule that lays the strips (edges sharper than an angle, convex and/or concave, a density and its
 * seed, the strips' widths, the atlas's tile along the edge, the convex edges' mix of chipped paint, bevel highlight and
 * dents) and how many strips it makes on the ★ region now; the brush (layerPanel's 🖌 / ⌫) adds or takes away the strips
 * of the edges under it. The DOM only.
 *
 *   drawEdgeDecalFields(to, { layer, mesh, region, set })   set(patch, commit, label): layerPanel's
 */
import { mk, slider as rangeRow } from '../ui/dom.js';
import { normalizeEdgeRule, selectEdges } from './edgeDecals.js';

export function drawEdgeDecalFields(to, { layer, mesh, region, set }) {
  const R = normalizeEdgeRule(layer.edge);
  const put = (patch, commit = true, label = '') => set({ edge: { ...(layer.edge ?? {}), ...patch } }, commit, label);
  const s = (label, v, min, max, step, key, id, k = 1) => rangeRow(label, { value: +(v * k).toFixed(4), min, max, step, id, commit: true }, (x, commit) => put({ [key]: x / k }, commit));
  to.append(mk('div', 'sub', 'Edge decals: which edges'));
  to.append(s('Sharper than (°)', R.angle, 1, 179, 1, 'angle', 'objEdgeAngle'));
  const sides = mk('div', 'row');
  for (const [key, label] of [['convex', 'Convex (chips, bevel, dents)'], ['concave', 'Concave (grime)']]) {
    const l = mk('label', 'ck');
    const i = mk('input');
    i.type = 'checkbox';
    i.checked = R[key];
    i.dataset.id = `objEdge-${key}`;
    i.addEventListener('change', () => put({ [key]: i.checked }, true, `${layer.name}: ${key} edges ${i.checked ? 'on' : 'off'}.`));
    l.append(i, mk('span', null, ` ${label}`));
    sides.append(l);
  }
  to.append(sides);
  to.append(s('Density (share kept)', R.density, 0, 1, 0.01, 'density', 'objEdgeDensity'));
  const seed = mk('button', null, 'Other edges');
  seed.type = 'button';
  seed.dataset.id = 'objEdgeSeed';
  seed.title = 'Another seeded choice of the edges kept (and of their cells) at the same density';
  seed.addEventListener('click', () => put({ seed: (R.seed % 9999) + 1 }, true, `${layer.name}: another choice of edges.`));
  to.append(seed);
  to.append(mk('div', 'sub', 'Edge decals: the strips'));
  to.append(s('Width (mm, convex)', R.width, 1, 150, 1, 'width', 'objEdgeWidth', 1000));
  to.append(s('Width (mm, concave)', R.concaveWidth, 1, 150, 1, 'concaveWidth', 'objEdgeCWidth', 1000));
  to.append(s('Pattern length (m)', R.tile, 0.05, 4, 0.05, 'tile', 'objEdgeTile'));
  to.append(mk('div', 'sub', 'Convex edges: the mix'));
  for (const [key, label] of [['chips', 'Chipped paint'], ['bevel', 'Bevel highlight'], ['dents', 'Dents']])
    to.append(rangeRow(label, { value: R.mix[key], min: 0, max: 1, step: 0.05, id: `objEdgeMix-${key}`, commit: true }, (x, commit) => put({ mix: { ...R.mix, [key]: x } }, commit)));
  let n = 0;
  try {
    n = selectEdges(mesh, R, { region, strokes: layer.mask?.strokes ?? null }).length;
  } catch {
    n = 0;
  }
  to.append(mk('p', 'hint', `${n} edges of this region get a strip (${layer.mask?.strokes?.length ?? 0} dabs painted). Strips along the sharp edges, a hair off the surface, drawing the edge atlas (made from src/files/rules/edgeDecals.json): not baked into the maps. The colour above tints them, the opacity fades them. In the world they are drawn close up only (by the quality).`));
}
