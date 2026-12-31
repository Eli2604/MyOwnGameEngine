import PORT_LINE from '../../public/examples/scenes/portCity/railLine.json' with { type: 'json' };

/**
 * The railways' lines as their scenes place them (FEAT-205 (c), WP-LANDDATA): a line's tracks (their points in the
 * world, speeds, links), its stations' platforms, signals, level crossings, crossovers and bridge are its scene's data
 * (the Port city's portCity.scene.json `railways.portLine`), not built at load. The scene is the source; the code reads
 * the copy beside it that `node scripts/scenes.mjs export` writes (railLine.json: the scene's places' frames and the
 * line; `check` fails when it differs from the scene), since it can not wait for the scene's 2 MB at start (as the
 * coast's coast.json, src/files/coastFile.js).
 *
 *   railLineFile(name) → { places: { <place>: { origin, size, h } }, line: { tracks, stations, signals, crossings,
 *                        crossovers, order, bridge, cars, floor, trackZ } } (throws for a line with no file)
 *
 * Pure: no three.js, no DOM.
 */
const LINES = { portLine: PORT_LINE };

export function railLineFile(name) {
  const F = LINES[name];
  if (!F?.line) throw new Error(`railLines: no line '${name}'`);
  return F;
}
