import HORIZON from '../files/rules/horizon.json' with { type: 'json' };
import LODBAKE from '../files/rules/lodBake.json' with { type: 'json' };

/**
 * The ground's layers where they meet, and paths' relief (FEAT-335, the AAA roadmap's A11). Plain numbers, the
 * twins of the material library's shader (render/pbr.js PBR_GLSL pbrHB, pbrPom), so a node test can check them.
 * Numbers: src/files/rules/horizon.json heightBlend and pom.
 *
 *   heightBlendWeights(ws, hs, names)   a triangle's layers' shares where its corners' layers meet: each corner's
 *                                       weight (its barycentric share) and its layer's height map there (0..1) and
 *                                       bias: w^power · 2^(sharp·(h + bias)), normalised. The higher (sand low in
 *                                       the cracks of stones, grass up over earth) wins over a narrow band, not by a
 *                                       linear fade from corner to corner.
 *   layerBias(name)                     how high a layer sits over the others (rules' bias; 0 not listed)
 *   pomSteps(tier)                      parallax occlusion's steps a pixel on paths and paving (0: none)
 *   pomDepth(name, relief, tile)        a POM layer's depth in its tile's units (0: not a POM layer)
 *   pomTaps(tier)                       its texture lookups a pixel at most (one per step: the dominant hex tap)
 *   wallPomDepth(name, relief, tile)    a wall layer's march depth (FEAT-464, lodBake.json walls: brick, ashlar; 0 none)
 *   wallPomFade(metres)                 the walls' march by the eye's distance: 1 within near, 0 past far (the shader's)
 *   WALL_POM                            the walls' numbers (steps, near, far, layers)
 */
export const HEIGHT_BLEND = HORIZON.heightBlend;
export const POM = HORIZON.pom;

export const layerBias = (name) => HEIGHT_BLEND.bias[name] ?? 0;

/** One corner layer's raw weight (the shader's pbrHB). */
export const heightBlendK = (w, h, bias) => (w > 0 ? w ** HEIGHT_BLEND.power * 2 ** (HEIGHT_BLEND.sharp * (h + bias)) : 0);

/** The layers' shares (summing to 1) for their weights ws, their heights hs (0..1) and their names. */
export function heightBlendWeights(ws, hs, names) {
  const k = ws.map((w, i) => heightBlendK(w, hs[i], layerBias(names[i])));
  const s = k.reduce((a, b) => a + b, 0);
  return s > 0 ? k.map((v) => v / s) : ws.map(() => 1 / ws.length);
}

/** The layer that shows most (the highest share): its index. */
export function heightBlendTop(ws, hs, names) {
  const W = heightBlendWeights(ws, hs, names);
  return W.indexOf(Math.max(...W));
}

export const pomSteps = (tier) => POM.steps[tier] ?? 0;
export const pomDepth = (name, relief, tile) => (POM.layers.includes(name) ? (relief / tile) * POM.gain : 0);
export const pomTaps = (tier) => pomSteps(tier);

// the walls' parallax by distance (FEAT-464): layered brick close, a flat wall with its bricks mid, a brick wall far
export const WALL_POM = LODBAKE.walls;
export const wallPomDepth = (name, relief, tile) => (WALL_POM.layers[name] ? (relief / tile) * WALL_POM.layers[name] : 0);
export function wallPomFade(metres) {
  const t = Math.max(0, Math.min(1, (metres - WALL_POM.near) / Math.max(1e-6, WALL_POM.far - WALL_POM.near)));
  return 1 - t * t * (3 - 2 * t);
}
