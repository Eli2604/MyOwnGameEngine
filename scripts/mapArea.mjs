/**
 * Start the local helper for world map tools (docs/engine/floorplan-and-map-tools.md):
 * terrainFromMap (three-map-terrain, ilu, meshcity, map2threejs, Google-Earth-3D-to-Blender) on
 * 127.0.0.1:8091, for the editor's assistant and MCP clients.
 *
 *   npm run map [-- --port 8091 --tool ilu]
 *
 * The helper listens on this machine only. Which external tool each job uses is chosen in the
 * editor (setWorldTools) or by the job's source; the tools' own commands are set by environment
 * variables (ILU_CMD, MESHCITY_CMD, THREE_MAP_TERRAIN_CMD, MAP2THREEJS_CMD, GOOGLE_EARTH_3D_CMD)
 * and MAP_TOOL is the default. A command gets {lat} {lon} {radius} {name} and writes {out} (a
 * .glb path). Nothing is installed in the project.
 */
import { startWorldHelper } from './worldHelper.mjs';

const argv = process.argv.slice(2);
const arg = (k) => {
  const i = argv.indexOf(k);
  return i >= 0 ? argv[i + 1] : undefined;
};
if (argv.includes('--help') || argv.includes('-h')) {
  process.stderr.write('npm run map [-- --port 8091 --tool three-map-terrain|ilu|meshcity|map2threejs|google-earth-3d]\n');
  process.exit(0);
}
const env = { ...process.env };
if (arg('--tool')) env.MAP_TOOL = arg('--tool');
const port = Number(arg('--port') ?? env.MAP_PORT ?? 8091);
const h = await startWorldHelper({ kind: 'map', port, env, log: (s) => process.stderr.write(`[map] ${s}\n`) });
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => h.close().then(() => process.exit(0)));
