/**
 * What a model file whose shape is one library entry adds to models/fileModel.js's hooks (FEAT-200, WP-MODELFILES3:
 * the brazier, deck, furnished house, house, mill, office block, smithy, temple, village house). The hooks (let, emit,
 * @if, @make …) are fileModel's; this module gives them an entry's own values, its makers, and the entry built by a
 * context or picked by the placement.
 *
 * An entry's own values (fileModel's `val` asks ENTRY_VALUES for an `@` key it does not know):
 *   { "@filePoint": type, name?, field?, else? }   its file's first layout point of that type (that name), or a field
 *                                                  of it, laid by its context (`shape.ctx`); none: `else`
 *   { "@filePoints": type, field? }                all of them (or that field of each)
 *   { "@shown": list }                             the list's items whose `when` holds for its context, `when` taken
 *                                                  off, and so in the lists of objects in them (WP-AUDITPORT1: the
 *                                                  carrier deck's drawn spots and their painted marks by the count)
 *   { "@ignite": true, else? }                     where its fire starts (models/buildingFile.js buildingIgnite)
 *   { "@lights": true }                            its lights (buildingLights; WP-AUDITPORT5: the file buildings')
 *   { "@furniture": ctx }                          its furniture as bodies for that context (buildingFurniture)
 *   { "@cell": [x, y, z] }                         a point on the voxel cell grid: x and z less half a voxel
 *   { "@cellBox": [x0, y0, z0, x1, y1, z1], …}     a box of cells (by its first and last cells' faces), a tenth of a
 *                                                  voxel in, its other fields as given (the smithy's charcoal)
 * Its makers (`@make`, ENTRY_MAKERS): `officeDress` (models/officeBlockFile.js: the office block's finishes' record
 * for render/officeDress.js, read from its file's spaces and points; shared with the office movie's code); the city building's
 * (models/cityFiles.js CITY_MAKERS, WP-CITYFILES3: its file's id, read or missing, its plan, its band of floors, its walls'
 * colour, its rooms furnished: cityFileOf, cityFileIdOf, cityFileMissing, cityFileRead, cityFloorBand, cityWallColor, cityFurnish).
 *
 * The entry built here (entryModel) when its shape says more than an id:
 *   clamp: [param …]           those parameters clamped to their min and max (rig/rigLayout.js layoutContext)
 *   shape.derive { name: v }   names worked out from the parameters before the entry is laid (each sees those before)
 *   shape.idParam              the parameter naming its file (empty: shape.id)
 *   shape.idOf                 a value naming its file, worked out on the names (WP-AUDITPORT5: "props/village/${kind}")
 *   shape.bare                 a condition on the names on which no file is laid: its hooks alone make what it builds
 *                              (WP-AUDITPORT5: a village prop drawn along a way, a cart that moves); the name `bare` its
 *                              hooks' too
 *   shape.pick { table: { <id>: { <param>: value … } }, match: [param …] }   the file whose sizes the placement's are
 *                              (its parameters filled with their defaults); none: shape.id, warned
 *   shape.ctx { name: v }      the context its layout is laid by (its `when`s, its "=…"; its points read with it)
 *   generator: '<name>'        the editor's generator of its files (models/modelGenerators.js: the house's)
 * then fileModel's hooks on what it built, with `fileId` (the file laid) and `fileCtx` (the context it was laid by) among the
 * names; derive, idOf, bare, ctx and the hooks read `{ "@params": true }` as the parameters given (before their defaults)
 * and `{ "@model": path }` in its model file.
 *
 * Pure: no three.js, no DOM.
 */
import { buildingPrims, buildingPoints, buildingFurniture, buildingIgnite, buildingLights } from './buildingFile.js';
import { layoutContext, layoutHolds } from '../rig/rigLayout.js';
import { applyHooks, hookValue, hookHolds } from './fileModel.js';
import { officeDress } from './officeBlockFile.js';
import { MODEL_GENERATORS } from './modelGenerators.js';
// (the city building's makers: read when called, for models/cityFiles.js imports world/gen/city/furnish.js, which imports fileModel.js)
import * as CITY from './cityFiles.js';
const CITY_MAKER_NAMES = ['cityFileOf', 'cityFileIdOf', 'cityFileMissing', 'cityFileRead', 'cityFloorBand', 'cityWallColor', 'cityFurnish'];

const isObj = (q) => q != null && typeof q === 'object' && !Array.isArray(q);

/** A list's items whose `when` holds for ctx (none: kept), `when` taken off; the lists of objects inside them so too. */
export function shownBy(list, ctx = {}) {
  if (!Array.isArray(list)) return [];
  return list.filter((q) => !isObj(q) || !q.when || layoutHolds(q.when, ctx)).map((q) => {
    if (!isObj(q)) return q;
    const { when, ...rest } = q;
    void when;
    for (const [k, x] of Object.entries(rest)) if (Array.isArray(x) && x.some(isObj)) rest[k] = shownBy(x, ctx);
    return rest;
  });
}

/** An entry's own values (see the head of this file): (v, c, val) → value; c.file its entry, c.layoutCtx its context. */
export const ENTRY_VALUES = {
  '@filePoint': (v, c, val) => {
    const all = buildingPoints(c.file, v['@filePoint'], c.layoutCtx ?? {});
    const P = v.name ? all.find((q) => q.name === v.name) : all[0];
    if (!P) return val(v.else, c);
    return v.field ? P[v.field] : P;
  },
  '@filePoints': (v, c) => {
    const all = buildingPoints(c.file, v['@filePoints'], c.layoutCtx ?? {});
    return v.field ? all.map((P) => P[v.field]) : all;
  },
  // (WP-AUDITPORT1: the items of a list its file's point holds kept where their `when` holds for its context, the `when`
  // taken off, and so in the lists of objects inside them: the carrier deck's drawn spots and their painted marks)
  '@shown': (v, c, val) => shownBy(val(v['@shown'], c), c.layoutCtx ?? {}),
  '@ignite': (v, c, val) => buildingIgnite(c.file, c.layoutCtx ?? {}) ?? ('else' in v ? val(v.else, c) : null),
  '@lights': (v, c) => buildingLights(c.file, c.layoutCtx ?? {}),
  '@furniture': (v, c, val) => buildingFurniture(c.file, val(v['@furniture'], c)),
  '@cell': (v, c, val) => {
    const [x, y, z] = val(v['@cell'], c), s = c.ctx.h / 2;
    return [x - s, y, z - s];
  },
  '@cellBox': (v, c, val) => {
    const [x0, y0, z0, x1, y1, z1] = val(v['@cellBox'], c), s = c.ctx.h / 2, m = c.ctx.h * 0.1;
    const { '@cellBox': _b, ...rest } = v;
    return { shape: 'box', min: [x0 - s + m, y0 + m, z0 - s + m], max: [x1 - s - m, y1 - m, z1 - s - m], ...val(rest, c) };
  },
};

/** Its makers (`@make`): code that is the engine's, shared with what is not a model. */
export const ENTRY_MAKERS = { officeDress, ...Object.fromEntries(CITY_MAKER_NAMES.map((k) => [k, (...a) => CITY.CITY_MAKERS[k](...a)])) };

/** The file a placement's parameters (filled) pick: idOf's (on the names v), idParam's, the table's whose sizes match, else the shape's id. */
function pickId(name, S, D, p, v = p, more = {}) {
  if (S.idOf != null) return hookValue(S.idOf, v, more);
  if (S.idParam && p[S.idParam]) return p[S.idParam];
  if (S.pick) {
    const q = { ...Object.fromEntries(Object.entries(D.params ?? {}).map(([k, s]) => [k, s.value])), ...p };
    const id = Object.keys(S.pick.table).find((f) => S.pick.match.every((k) => S.pick.table[f][k] === q[k]));
    if (!id) console.warn(`${name}: no file of these sizes (${S.pick.match.map((k) => q[k]).join(', ')}): its model file's shape.pick`);
    return id ?? S.id;
  }
  return S.id;
}

/** The model of a model file whose entry is laid by a context or picked by the placement (params: the editor's). */
export function entryModel(name, D, params = D.params ?? {}) {
  const S = D.shape ?? {};
  const G = D.generator ? MODEL_GENERATORS[D.generator] : null;
  if (D.generator && !G) console.warn(`${name}: no generator '${D.generator}' (models/modelGenerators.js)`);
  const clampSpecs = Object.fromEntries((D.clamp ?? []).map((k) => [k, params[k]]).filter(([, s]) => s));
  return {
    label: D.label,
    about: D.about,
    params,
    fromFile: true,
    file: S.id,
    ...(G ? { generator: G } : {}),
    build(p0, { h = S.h ?? 0.1 } = {}) {
      // (a parameter not given: its default)
      const p = { ...p0 };
      for (const [k, s] of Object.entries(params)) p[k] ??= s.value;
      const v = { ...p, ...layoutContext(clampSpecs, Object.fromEntries(Object.keys(clampSpecs).map((k) => [k, p[k]]))), h };
      // (the parameters as given and its model file: what `@params` and `@model` read, WP-AUDITPORT5)
      const more = { p: p0, def: D };
      for (const [k, x] of Object.entries(S.derive ?? {})) v[k] = hookValue(x, v, more);
      if (S.bare != null) {
        v.bare = hookHolds(S.bare, v, more);
        if (v.bare) {
          const { h: _h, ...names } = v;
          return D.hooks ? applyHooks({ prims: [] }, D.hooks, names, { h, def: D, params: p0 }) : { prims: [] };
        }
      }
      const id = pickId(name, S, D, p, v, more);
      v.fileId = id;
      const layoutCtx = hookValue(S.ctx ?? {}, v, more);
      const prims = buildingPrims(id, h, layoutCtx);
      if (!prims) {
        console.warn(`${name}: ${id} is not read (models/buildingFile.js loadBuildingFiles)`);
        return { prims: [] };
      }
      const { h: _h, ...names } = v;
      names.fileCtx = layoutCtx;
      return D.hooks ? applyHooks({ prims }, D.hooks, names, { h, file: id, layoutCtx, def: D, params: p0 }) : { prims };
    },
    fileStatus: (p = {}) => {
      if (S.idOf == null) return pickId(name, S, D, p);
      const q = { ...Object.fromEntries(Object.entries(params).map(([k, s]) => [k, s.value])), ...p };
      return pickId(name, S, D, q, q, { p, def: D });
    },
  };
}
