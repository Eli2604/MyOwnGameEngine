import { fileModel, fileModelNow, pieceGeometry } from './fileModels.js';
import { drawsFrom } from './objectFiles.js';

/**
 * Library objects as shapes for the renderers that draw many copies of them, instanced or merged (WP-L: what
 * render/* made in code, three.js geometry by geometry, is now files: public/library/objects/<id>/, made by
 * git e0001b44:scripts/makeRenderFiles.mjs from the code that made it, `--check`: the same triangles). Each piece of an
 * object's file is one geometry (position, normal: the file's, its sharp edges split; color where the file has its own
 * vertex colours), in the file's own frame (a piece on a pivot: in the pivot's, its origin there: a kit of things
 * laid out side by side in the file, each drawn about its own origin),
 * shared by every drawing of it (never disposed: userData.shared); the renderer keeps its own materials.
 *
 *   fileShapes(id)             → Map(piece name → BufferGeometry) once read, else null (its reading started);
 *                                node reads it at once (render/fileModels.js fileModelNow)
 *   fileShape(id, piece)       → that piece's geometry, or null
 *   fileShapeAt(id, piece, k)  → that piece's geometry at the file's level k (lod<k>.glb; the last it has), or null:
 *                                a renderer drawing it by rung (render/streetKit.js, FEAT-412)
 *   fileShapesReady(...ids)    → each read (or given up on: a missing file draws nothing, it does not hold the scene)
 *   loadFileShapes(...ids)     → a promise, when each is read
 *   fileShapesSettled()        → every one asked for read (or given up on): main.js waits for it before a scene shows
 *   drawsShapesFrom(...ids)    → a renderer's files, said when its module loads: main.js reads them before it opens
 *                                anything (render/objectFiles.js drawsFrom), and their shapes are asked for
 *
 * A renderer says its files when its module loads (drawsShapesFrom), so they are in before it draws.
 */
const SHAPES = new Map(); // id → Map
const WAIT = new Map(); // id → promise
const MODELS = new Map(); // id → the file read (its levels: fileShapeAt)
const AT_LEVEL = new Map(); // 'id|piece|level' → BufferGeometry

const keep = function () {};

function shapesOf(M, id) {
  MODELS.set(id, M);
  const out = new Map();
  for (const p of M.entry.pieces ?? []) {
    // (a piece on a pivot in its pivot's frame: a kit laid out side by side, each thing about its own origin)
    const at = M.entry.rig?.pivots?.find((q) => q.parts?.includes(p.name))?.at ?? null;
    const g = pieceGeometry(M, p.name, { at });
    // (the renderer's own materials: the regions' colours not needed; a file's own vertex colours kept, its shading)
    if (!M.levels[0].col) g.deleteAttribute('color');
    g.userData.shared = true;
    g.dispose = keep; // (as render/objectFiles.js's: a drawing let go frees its own, never the file's)
    out.set(p.name, g);
  }
  return out;
}

export function fileShapes(id) {
  const S = SHAPES.get(id);
  if (S) return S;
  if (!WAIT.has(id)) {
    const now = fileModelNow(id);
    if (now) {
      const m = shapesOf(now, id);
      SHAPES.set(id, m);
      return m;
    }
    WAIT.set(
      id,
      fileModel(id).then(
        (M) => SHAPES.set(id, shapesOf(M, id)),
        (e) => {
          console.warn(`render/fileShapes: ${id} not read`, e);
          SHAPES.set(id, new Map());
        },
      ),
    );
  }
  return null;
}

export const fileShape = (id, piece) => fileShapes(id)?.get(piece) ?? null;
/** A piece's geometry at the file's level k (its last level if it has fewer; level 0: fileShape's), shared as fileShape's. */
export function fileShapeAt(id, piece, level = 0) {
  if (!(level > 0)) return fileShape(id, piece);
  if (!fileShapes(id)) return null;
  const M = MODELS.get(id);
  if (!M || !M.entry.pieces?.some((p) => p.name === piece)) return null;
  const k = Math.min(level, M.levels.length - 1);
  if (k === 0) return fileShape(id, piece);
  const key = `${id}|${piece}|${k}`;
  let g = AT_LEVEL.get(key);
  if (!g) {
    const at = M.entry.rig?.pivots?.find((q) => q.parts?.includes(piece))?.at ?? null;
    g = pieceGeometry(M, piece, { level: k, at });
    if (!M.levels[0].col) g.deleteAttribute('color');
    g.userData.shared = true;
    g.dispose = keep;
    AT_LEVEL.set(key, g);
  }
  return g;
}
export const fileShapesReady = (...ids) => ids.flat(Infinity).every((id) => fileShapes(id));
export const loadFileShapes = (...ids) => Promise.all(ids.flat(Infinity).map((id) => (fileShapes(id) ? null : WAIT.get(id))));
/** Every file asked for so far read (or given up on): the scene waits for them (main.js files.ready). */
export const fileShapesSettled = () => [...WAIT.keys()].every((id) => SHAPES.has(id));
export function drawsShapesFrom(...ids) {
  drawsFrom(...ids.flat(Infinity));
  fileShapesReady(ids);
}
