/**
 * Piece light schedules in the world: an object's light pieces (rig/pieceLights.js, piece.light)
 * become real lights where the object stands, and a car's head/tail lamp pieces drive its
 * headlights and lamps. The schedule (`when`, sim/lightWhen.js) is checked with the world's
 * state (night, hour, season, sunUp).
 *
 *   pieceLightsFromEntry(E, mesh?, o?)      a library/building entry's light pieces as world
 *                                           lights (library/models/light.json shape: { kind, colour, intensity,
 *                                           range, cone, when, p, dir, name, piece })
 *   carLampWhen(c, kind, objId?)            a car's lamp schedule (kind 'head' | 'tail'): from the
 *                                           matching piece of its object file, else 'night'
 *   carLampOn(c, kind, ctx, objId?)         is that lamp on in ctx?
 *   worldLampCtx(world)                     the world's light state (w.lightCtx, else night by skyLight)
 *
 * Pure: no three.js, no DOM.
 */
import { getEntry, normalizeEntry, shapeCells } from '../objects/modelLibrary.js';
import { normalizePiece } from '../objects/pieces.js';
import { isLightPiece, baseLightOf, lightFromState } from './pieceLights.js';
import { whenIsOn, normalizeWhen } from '../sim/lightWhen.js';
import { familyOf } from '../sim/carShape.js';
import { resolveObjectId, objectPath } from '../objects/libraryIds.js';

const isNode = typeof process !== 'undefined' && !!process.versions?.node && typeof process.getBuiltinModule === 'function';
const DISK = new Map();

/** A library entry by id: the registered one, else (node) read from the project's files. */
export function lightEntry(id) {
  if (!id) return null;
  const known = getEntry(id);
  if (known) return known;
  const rid = resolveObjectId(id);
  if (DISK.has(rid)) return DISK.get(rid);
  let E = null;
  if (isNode) {
    const fs = process.getBuiltinModule('node:fs');
    try {
      const raw = JSON.parse(fs.readFileSync(new URL(`../../public/library/objects/${objectPath(rid)}/entry.json`, import.meta.url), 'utf8'));
      E = normalizeEntry(raw);
    } catch {
      E = null;
    }
  }
  DISK.set(rid, E);
  return E;
}

/** The entry's pieces (its listed ones, else one per part), normalized. */
export function entryPieces(E) {
  if (!E) return [];
  if (Array.isArray(E.pieces) && E.pieces.length) return E.pieces.map((p, k) => normalizePiece(p, k));
  const parts = Array.isArray(E.parts) ? E.parts : [];
  return parts.map((q, k) =>
    normalizePiece(
      {
        name: String(q.name ?? '').split(' / ').pop() || `Part ${k + 1}`,
        regions: [k],
        ...(q.material ? { material: q.material } : {}),
        ...(Array.isArray(q.tags) ? { tags: q.tags } : {}),
        ...(q.light && typeof q.light === 'object' ? { light: q.light } : {}),
      },
      k,
    ),
  );
}

/** The centre of a piece: from the entry's voxel shape, or from the mesh's triangles, else [0, 0, 0]. */
function pieceCentre(E, mesh, piece, scale = 1) {
  const regions = new Set(piece.regions ?? []);
  const S = E?.shape;
  const cells = S?.cells && regions.size ? shapeCells(E) : null;
  if (cells && S.n && S.cell) {
    const [nx, ny, nz] = S.n;
    const o = S.origin ?? [0, 0, 0];
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (let q = 0; q < nz; q++)
      for (let j = 0; j < ny; j++)
        for (let i = 0; i < nx; i++) {
          const v = cells[i + nx * (j + ny * q)];
          if (!v || !regions.has(v - 1)) continue;
          sx += o[0] + (i + 0.5) * S.cell;
          sy += o[1] + (j + 0.5) * S.cell;
          sz += o[2] + (q + 0.5) * S.cell;
          n++;
        }
    if (n) return [sx / n * scale, sy / n * scale, sz / n * scale];
  }
  if (mesh?.pos && mesh.regions && regions.size) {
    const P = mesh.pos;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (const r of regions) {
      const R = mesh.regions[r];
      if (!R?.index) continue;
      for (const vi of R.index) {
        sx += P[vi * 3];
        sy += P[vi * 3 + 1];
        sz += P[vi * 3 + 2];
        n++;
      }
    }
    if (n) return [sx / n * scale, sy / n * scale, sz / n * scale];
  }
  return [0, 0, 0];
}

/**
 * A library/building entry's light pieces as world lights, at their piece centres (scaled, shifted).
 * Each light keeps its schedule (`when`), colour, strength, reach, beam and direction.
 */
export function pieceLightsFromEntry(E, mesh = null, { scale = 1, shift = null } = {}) {
  const out = [];
  for (const piece of entryPieces(E)) {
    if (!isLightPiece(piece)) continue;
    const at = pieceCentre(E, mesh, piece, scale);
    if (shift) at[0] -= shift[0], at[1] -= shift[1], at[2] -= shift[2];
    const L = lightFromState(piece, {}, at);
    // (a piece with its own light object keeps its schedule; without one, baseLightOf's default)
    out.push({ ...L, piece: piece.name });
  }
  return out;
}

/** Does a piece have an explicit light schedule of its own? */
function explicitLight(piece) {
  return !!(piece?.light && typeof piece.light === 'object');
}

/** The object file a car's lamps come from (shaped family, luxury SUV, else plain car). */
export function carLightObjectId(c) {
  if (!c) return null;
  if (c.kind === 'suv' || c.label === 'Luxury SUV' || c.spec?.dyn === 'multibody') return 'vehicles/road/luxury-suv';
  if (c.bk || c.rl || c.spec?.tracked || c.td) return null;
  const fam = familyOf(c.spec ?? {});
  return `vehicles/road/${fam}`;
}

const WHEN_CACHE = new WeakMap();
/** A car's lamp schedule ('head' | 'tail'): from its object file's matching light piece, else 'night'. */
export function carLampWhen(c, kind = 'head', objId = null) {
  if (!c) return 'night';
  // (a car built by the world has its scene object, `c.obj`; a bare test car keeps the old night rule)
  const id = objId ?? c.objId ?? (c.obj ? carLightObjectId(c) : null);
  if (!id) return 'night';
  const E = lightEntry(id);
  if (!E) return 'night';
  let byKind = WHEN_CACHE.get(E);
  if (!byKind) {
    byKind = {};
    for (const piece of entryPieces(E)) {
      if (!isLightPiece(piece) || !explicitLight(piece)) continue;
      const nm = piece.name ?? '';
      const re = /head/i.test(nm) ? 'head' : /tail/i.test(nm) ? 'tail'
        : /indicator|turn|signal/i.test(nm) ? (/left/i.test(nm) || /\bl\b/i.test(nm) ? 'indicatorL' : /right/i.test(nm) || /\br\b/i.test(nm) ? 'indicatorR' : 'indicator')
        : /fog/i.test(nm) ? (/front/i.test(nm) ? 'fogFront' : /rear|back/i.test(nm) ? 'fogRear' : 'fog') : null;
      if (!re || byKind[re] !== undefined) continue;
      byKind[re] = normalizeWhen(baseLightOf(piece).when);
    }
    WHEN_CACHE.set(E, byKind);
  }
  return byKind[kind] ?? 'night';
}

/** Is car c's lamp (kind 'head' | 'tail') on in ctx? An explicit piece schedule wins; else night. */
export function carLampOn(c, kind, ctx = {}, objId = null) {
  return whenIsOn(carLampWhen(c, kind, objId), ctx);
}

const ENTRY_WHEN_CACHE = new WeakMap();
/**
 * A schedule from an entry's light piece: `match` picks the piece (RegExp, string, or null: the
 * first light piece). Returns fallback if the entry or a matching light piece is not found.
 */
export function entryLightWhen(id, match = null, fallback = 'always') {
  const E = lightEntry(id);
  if (!E) return fallback;
  const key = match == null ? '*' : match instanceof RegExp ? `${match.source}/${match.flags}` : String(match).toLowerCase();
  let cache = ENTRY_WHEN_CACHE.get(E);
  if (!cache) ENTRY_WHEN_CACHE.set(E, (cache = new Map()));
  if (cache.has(key)) return cache.get(key);
  let when = fallback;
  for (const piece of entryPieces(E)) {
    if (!isLightPiece(piece)) continue;
    const n = piece.name ?? '';
    const ok = match == null ? true : match instanceof RegExp ? match.test(n) : String(n).toLowerCase() === String(match).toLowerCase();
    if (!ok) continue;
    when = normalizeWhen(baseLightOf(piece).when);
    break;
  }
  cache.set(key, when);
  return when;
}

/** Is an entry's light piece (`match`: RegExp, name, or null) on in ctx? */
export function entryLightOn(id, match, ctx = {}, fallback = 'always') {
  return whenIsOn(entryLightWhen(id, match, fallback), ctx);
}

/** The world's light state now: the simulation's last state, else night by skyLight. */
export function worldLampCtx(world) {
  if (world?.lightCtx) return world.lightCtx;
  return { night: (world?.skyLight ?? 1) < 0.3 };
}
