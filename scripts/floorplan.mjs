/**
 * Start the local helper for floor plan tools (docs/engine/floorplan-and-map-tools.md):
 * houseFromFloorplan (PlanTo3D, CAD-BLENDER-UNREAL-auto-flat, Floorplan CAD, PlanForge) on
 * 127.0.0.1:8090, for the editor's assistant and MCP clients.
 *
 *   npm run floorplan [-- --port 8090 --tool planto3d]
 *
 * The helper listens on this machine only. Which external tool each job uses is chosen in the
 * editor (setWorldTools) or by the job's source; the tools' own servers and commands are set by
 * environment variables (PLANTO3D_URL, AUTOFLAT_URL, FLOORPLAN_CAD_CMD, PLANFORGE_CMD) and
 * FLOORPLAN_TOOL is the default. Nothing is installed in the project: install the chosen tool
 * outside it (docs/engine/floorplan-and-map-tools.md).
 */
import { startWorldHelper } from './worldHelper.mjs';

const argv = process.argv.slice(2);
const arg = (k) => {
  const i = argv.indexOf(k);
  return i >= 0 ? argv[i + 1] : undefined;
};
if (argv.includes('--help') || argv.includes('-h')) {
  process.stderr.write('npm run floorplan [-- --port 8090 --tool planto3d|auto-flat|floorplan-cad|planforge]\n');
  process.exit(0);
}
const env = { ...process.env };
if (arg('--tool')) env.FLOORPLAN_TOOL = arg('--tool');
if (arg('--planto3d')) env.PLANTO3D_URL = arg('--planto3d');
if (arg('--autoflat')) env.AUTOFLAT_URL = arg('--autoflat');
const port = Number(arg('--port') ?? env.FLOORPLAN_PORT ?? 8090);
const h = await startWorldHelper({ kind: 'floorplan', port, env, log: (s) => process.stderr.write(`[floorplan] ${s}\n`) });
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => h.close().then(() => process.exit(0)));
