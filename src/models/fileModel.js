/**
 * A model made from its model file (FEAT-200, WP-MODELFILES; files/modelFiles.js reads public/library/models/<model>.json):
 * one generic loader for every model whose definition is a file. The file gives the label, the parameter list (the
 * editor's knobs), which parameters do not shape it (`free`, `flags`, `bake`), its shape (`shape.kind`: `generated`, a
 * baked file a parameter set, models/primFile.js; `entry`, one library object, models/buildingFile.js) and its
 * behaviour hooks as data, applied here to what its shape's file holds:
 *
 *   portalsTo { param }                    the file's portals lead to the zone the parameter names (none when empty)
 *   points { portals|heaters|drawing }     an entry's layout points made into portals (`to`: a parameter), heaters,
 *                                          and a drawn prop (`prop`: its type; the point's spec)
 *   units { when, as, list, fields, params }   men placed with it (world.enemies): each `list` item's place and role
 *                                          (`as`: { role, k } under that key), `fields` as given, `params` from the
 *                                          placement's; only when the parameter `when` is set
 *   with [{ model, params, at }]           another model built beside it (its prims and heaters moved by `at`)
 *   record { key, data, params }           a record for the simulation (built[key]: `data` and the placement's `params`)
 *
 * The simulation reads what these make (sim/catapult.js the catapult's record and crew, the portals and heaters the
 * world's); no model has code of its own here.
 *
 *   fileModel(name)        → the MODELS entry (null: no file)
 *   setModelRegistry(M)    the models a `with` hook builds (models/index.js gives its MODELS)
 */
import { modelDef } from '../files/modelFiles.js';
import { primModel } from './primFile.js';
import { buildingPrims, buildingPoints } from './buildingFile.js';

let REGISTRY = {};
/** The models a `with` hook may build (models/index.js MODELS). */
export function setModelRegistry(models) {
  REGISTRY = models;
}

/** A model's parts moved by d (its prims' points and bounds, a custom shape's tests, its heaters). */
export function movedBuild(built, d) {
  const add = (p) => (p ? [p[0] + d[0], p[1] + d[1], p[2] + d[2]] : p);
  const sh = (f) => (f ? (x, y, z) => f(x - d[0], y - d[1], z - d[2]) : f);
  return {
    prims: (built.prims ?? []).map((q) => ({
      ...q,
      ...(q.min ? { min: add(q.min), max: add(q.max) } : {}),
      ...(q.a ? { a: add(q.a), b: add(q.b) } : {}),
      ...(q.c ? { c: add(q.c) } : {}),
      ...(q.bounds ? { bounds: q.bounds.map(add) } : {}),
      ...(q.test ? { test: sh(q.test) } : {}),
      ...(q.densityAt ? { densityAt: sh(q.densityAt) } : {}),
    })),
    heaters: (built.heaters ?? []).map((h) => ({ ...h, pos: add(h.pos) })),
  };
}

const clone = (v) => (v == null ? v : structuredClone(v));

/** The hooks of a model file applied to what its shape built, for a placement's parameters p. */
export function applyHooks(out, hooks = {}, p = {}, { h } = {}) {
  if (hooks.portalsTo) {
    const to = p[hooks.portalsTo.param];
    out.portals = to ? (out.portals ?? []).map((q) => ({ ...q, to })) : [];
  }
  if (hooks.units) {
    const U = hooks.units;
    out.enemies = !U.when || p[U.when]
      ? U.list.map((c, k) => ({
          p: c.p.slice(),
          ...(U.as ? { [U.as]: { role: c.role, k } } : {}),
          ...clone(U.fields ?? {}),
          ...Object.fromEntries(Object.entries(U.params ?? {}).map(([field, param]) => [field, p[param]])),
        }))
      : [];
  }
  for (const W of hooks.with ?? []) {
    const M = REGISTRY[W.model];
    if (!M) {
      console.warn(`fileModel: no model '${W.model}' to build beside it`);
      continue;
    }
    const given = Object.fromEntries(Object.entries(M.params ?? {}).map(([k, s]) => [k, W.params?.[k] ?? s.value]));
    const br = movedBuild(M.build(given, { h }), W.at ?? [0, 0, 0]);
    out.prims.push(...br.prims);
    out.heaters = [...(out.heaters ?? []), ...br.heaters];
  }
  if (hooks.record) {
    const R = hooks.record;
    out[R.key] = { ...clone(R.data ?? {}), ...Object.fromEntries((R.params ?? []).map((k) => [k, p[k]])) };
  }
  return out;
}

/** An entry's layout points as the hooks `points` name them: portals, heaters, a drawn prop. */
function pointHooks(file, P = {}, p = {}) {
  const out = {};
  if (P.drawing) {
    const spec = buildingPoints(file, P.drawing.type ?? 'drawing')[0]?.spec;
    out.props = spec ? [{ type: P.drawing.prop, p: [0, 0, 0], spec }] : [];
  }
  if (P.portals) {
    const to = P.portals.to ? p[P.portals.to] : null;
    out.portals = !P.portals.to || to ? buildingPoints(file, P.portals.type ?? 'portal').map((q) => ({ p: q.position, r: q.r, to, label: q.label, arrive: q.arrive })) : [];
  }
  if (P.heaters) out.heaters = buildingPoints(file, P.heaters.type ?? 'heater').map((q) => ({ pos: q.position, power: q.power, radius: q.radius, height: q.height, light: q.light, label: q.label }));
  return out;
}

/** A model from its file (public/library/models/<name>.json): null when it has none. */
export function fileModel(name) {
  const D = modelDef(name);
  if (!D) {
    console.warn(`fileModel: no model file for '${name}' (public/library/models/index.json)`);
    return null;
  }
  const S = D.shape ?? { kind: 'generated' };
  if (S.kind === 'entry') {
    return {
      label: D.label,
      about: D.about,
      params: D.params ?? {},
      fromFile: true,
      file: S.id,
      build(p, { h = S.h ?? 0.1 } = {}) {
        const prims = buildingPrims(S.id, h);
        if (!prims) {
          console.warn(`${name}: ${S.id} is not read (models/buildingFile.js loadBuildingFiles)`);
          return { prims: [] };
        }
        return applyHooks({ prims, ...pointHooks(S.id, D.hooks?.points, p) }, D.hooks, p, { h });
      },
      fileStatus: () => S.id,
    };
  }
  return primModel(name, {
    label: D.label,
    params: D.params ?? {},
    free: D.free,
    flags: D.flags,
    bake: D.bake,
    pass: D.hooks ? (out, p, ctx) => applyHooks(out, D.hooks, p, ctx) : undefined,
  });
}
