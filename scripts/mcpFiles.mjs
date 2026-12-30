/**
 * The MCP server's files (scripts/mcp-server.mjs): a generation tool's file (a path on this machine: the picture,
 * the point cloud, the video) read here and sent to the editor page as a data URL in its media argument, since
 * the page can't read the disk.
 */
import fs from 'node:fs';
import path from 'node:path';

/** The generation tools (FEAT-3, FEAT-4): a model made by TRELLIS.2 takes 8–15 min on an integrated GPU: up to 30. */
export const GENERATE = new Set(['modelFromPhoto', 'modelFromPointCloud', 'clipFromVideo', 'houseFromFloorplan', 'terrainFromMap']);
/** Their media argument, which file (a path on this machine) fills: read here, sent to the page as a data URL. */
const FILE_ARG = { modelFromPhoto: 'image', modelFromPointCloud: 'cloud', clipFromVideo: 'video', houseFromFloorplan: 'plan', importBlenderCables: 'data', lipSyncFromAudio: 'sound' };
const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.ply': 'application/octet-stream', '.xyz': 'text/plain', '.pts': 'text/plain', '.txt': 'text/plain', '.csv': 'text/csv', '.json': 'application/json', '.pdf': 'application/pdf', '.dxf': 'image/vnd.dxf', '.dwg': 'image/vnd.dwg', '.svg': 'image/svg+xml', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.flac': 'audio/flac', '.m4a': 'audio/mp4' };
const FILE_MAX = 200 * 1024 * 1024;
/** args.file (a generation tool's): the file read into its media argument, its name kept. */
export function inlineFile(name, args) {
  const k = FILE_ARG[name];
  if (!k || typeof args?.file !== 'string' || args[k]) return args;
  const p = path.resolve(args.file);
  let st;
  try {
    st = fs.statSync(p);
  } catch {
    throw new Error(`file: no such file on this machine: ${p}`);
  }
  if (!st.isFile()) throw new Error(`file: not a file: ${p}`);
  if (st.size > FILE_MAX) throw new Error(`file: ${Math.round(st.size / 1048576)} MB, more than ${FILE_MAX / 1048576} MB.`);
  const ext = path.extname(p).toLowerCase();
  const mime = MIME[ext] ?? 'application/octet-stream';
  const { file, ...rest } = args;
  return { ...rest, [k]: `data:${mime};base64,${fs.readFileSync(p).toString('base64')}`, fileName: path.basename(p), ...(name === 'modelFromPointCloud' && !rest.name ? { name: path.basename(p) } : {}) };
}
