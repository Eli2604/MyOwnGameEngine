/**
 * A model made from its model file (FEAT-200, WP-MODELFILES; files/modelFiles.js reads public/library/models/<model>.json):
 * one generic loader for every model whose definition is a file. The file gives the label, the parameter list (the
 * editor's knobs), which parameters do not shape it (`free`, `flags`, `bake`), its shape and its behaviour hooks as data,
 * applied here to what its shape's file holds. No model has code of its own here.
 *
 * Its shape (`shape.kind`):
 *   generated   a baked file a parameter set (models/primFile.js); `bare`: a condition on which it lays nothing (a ship
 *               at sea: its hooks alone make what it builds)
 *   entry       one library object (models/buildingFile.js), `id`, `h`
 *   layout      a library object with parameters laid for any value (models/layoutModel.js), `file`; `derive` { name:
 *               value } more of its layout's context worked out first (a wheel's axle by its kind); `also` [{ file, when }]
 *               another layout laid with it (a sluice's own pond)
 *   records     no voxels (WP-MODELFILES4): what it makes, its hooks emit (an agent, a zone, a drawn thing: a time zone's
 *               record, a troop's prop, the men of a fight pair); its file may be `hidden` from the palette; (WP-MODELFILES4B)
 *               `inert` (no fire), `paramGroups` (its parameters' folders), `create` { let?, value } (what a new scene
 *               object of it is, worked out on the object: a camera at eye height) and `children` (a value: what is
 *               placed with it, a group's vehicles)
 *   shapes      a small prop sized by its numbers (WP-MODELFILES5: a crate, a chair, a candle, a fence): its simple shapes
 *               (the voxelizer's prims: boxes, cylinders, capsules, spheres, ellipsoids, prisms) are what its hooks emit
 *               into `prims`, worked out from the placement's parameters, with what else it makes (a seat, a heater, an
 *               alarm, a lamp); the build's `rng` (`@rng`) and its rig (`@tuning`, `@rig`; the file's `rig`
 *               the default) are the hooks' too; a prim of `shape: 'cut'` (WP-MODELFILES5B: a box cut by tests on its
 *               coordinates and a pitched roof's slope, a hall's gables and its shingles) made the voxelizer's 'custom'
 *               prim (models/shapeModel.js cutPrim)
 *   land        a land (WP-MODELFILES7: an island, a beach, a coast): its ground and features a land file per parameter
 *               set and voxel size (models/landModel.js, src/files/landFiles.js), baked by tools/authoring/landFiles.mjs
 *
 * Its parameters: as the editor's (value, min, max, step, options, label), or `tuning: [rig, key]` (the value and range
 * a rig file's tuning key's, rig/rigTuning.js), `optionsFrom: '<list>'` (a named list: nations; formations, furniturePieces: models/recordModel.js). A file's `paramSets`
 * (['patrol']: parameters shared with code, models/recordModel.js PARAM_SETS) are appended to its own; an entry
 * { paramSet: name } among its own lays that set there instead, in its order (WP-MODELFILES4B: a squad's weapons per role);
 * `tuningValue: [rig, key]` its default a rig file's tuning key's value, its range its own (WP-MODELFILES4B: the SUV's size);
 * a { paramSet, values } entry's `values` its set's defaults this file's own (FEAT-490: the vegetation patch's trees).
 *
 * Its hooks, applied in this order (WP-MODELFILES2 added let, doors, set, drop, emit and the values below):
 *   let { name: value }                    names for the values below, worked out in turn (an array also gives name0…)
 *   doors [{ door, open }]                 the prims of that door shut or open by a condition ('gateOpen', '!raised')
 *   set [{ in, where?, index?, first?, keepIf?, fields?, remove?, last?, when?, unless? }]
 *                                          what its file built changed in place: `in` a path, 'heaters[]' (each item),
 *                                          'fountains[].spouts[]', 'settle' (an object, made when missing); `where` its
 *                                          items by their fields ({ event: 'pipeBurst' }, { label: { not: … } },
 *                                          { gasPipe: { truthy: true } }); `keepIf` a matched item dropped when false;
 *                                          `fields` set ('gasPipe.power': into a copy of that object); `remove` fields
 *                                          deleted; `last` the matched items moved to the end. An item's own fields are
 *                                          $its_<field> (an array's also $its_<field>0…), its index $i
 *   drop [{ key, when?, unless?, delete? }] a list emptied (or the key deleted) when it holds
 *   emit [{ into, when?, unless?, repeat?, let?, carry?, item | items | value, append? } | { assign }]
 *                                          a list made from the placement (the first emit into a key empties it, unless
 *                                          `append`: added to what its file built, the smithy's charcoal to its prims), or
 *                                          `value` a key set; `repeat` { as, count } | { as, over: […] } (as: a name or
 *                                          names for a tuple) | { as, from, step?, while } (a counter, or with `step` a
 *                                          sum, while the condition holds), several nested in turn; `carry`
 *                                          { init, next }: names carried from one repeat to the next (`next` worked
 *                                          out after its items: a pile's height so far, WP-MODELFILES5); `assign`
 *                                          a value (an object) whose keys are set on what it makes (WP-MODELFILES4B: a
 *                                          maker's whole build, an imported object's); (WP-MODELFILES6A) a repeat's own
 *                                          `let`, worked out once a turn at its level before the repeats inside it (a
 *                                          stack's height drawn before its tiers), and `spread` (each item a list, its
 *                                          items pushed: a row of posts, then the beam over them)
 *   portalsTo { param }                    the file's portals lead to the zone the parameter names (none when empty)
 *   points { portals|heaters|drawing }     an entry's layout points made into portals (`to`: a parameter), heaters,
 *                                          and a drawn prop (`prop`: its type; the point's spec)
 *   units { when, as, list, fields, params }   men placed with it (world.enemies): each `list` item's place and role
 *   with [{ model, params, at }]           another model built beside it (its prims and heaters moved by `at`; its params
 *                                          values of the placement's, WP-MODELFILES5B: the camp site's pit's moisture)
 *   record { key, data, params }           a record for the simulation (built[key]: `data` and the placement's `params`)
 *
 * A value: a number, a string, an array or object of values; "$name" (the placement's parameter, h, a let, a repeat's
 * name: as it is; "$name.key", "$name.0": a path into it), "=…" (a sum of them: rig/rigLayout.js layoutExpr, with mod), "…${name}…" (a string with it in);
 * { "@if": cond, then?, else? } (a branch missing: the field left out), { "@pick": i, from: list } (the i-th, round
 * again), { "@entry": 'block.key', else } (the layout's library entry's), { "@out": 'list[0].p', else } (what its file
 * built), { "@collect": list, where, item } (an item for each of its file's that match), { "@find": list, where } (the
 * first), { "@point": 'kind.name' } (a kind's point its code works out: rig/kindPoints.js), { "@make": maker, args }
 * (drawing or physics data from numbers: `wheelDrawn`, models/wheelDrawn.js; `gate`, a hinged gate's sluice record
 * from its leaf; a model of records's makers: dressedAs, drawnPatrol, placed, livingRoomPrims, hexToRgb, models/recordModel.js),
 * { "@literal": v }, and (WP-MODELFILES4) { "@params": true } (a copy of the placement's parameters), (FEAT-490) { "@buildCtx":
 * true } (the build's { h, rng, rig }: a generator kept in code built by its maker, models/recordModel.js), (WP-AUDITPORT5)
 * { "@model": 'path' } (a path into its own model file: a table it holds) and { "@clamped": specs, given } (the values given
 * read by a table of parameter specs: clamped, rounded by a step of 1 or more, an option not offered its default, colours
 * left out: a village prop's parameters by its kind), { "@or": [v, …], else? }
 * (the first that is not null), { "@key": k, from: table, else? } (a table's entry), { "@merge": [obj, …] } (objects
 * merged in turn: what a spread did), { "@each": repeat, let?, item } (a list made by a repeat, as emit's), { "@rule":
 * 'file.path' } (a rules file's number: models/recordModel.js RULE_FILES, models/shapeModel.js SHAPE_RULES); and
 * (WP-MODELFILES5) { "@rng": n } (the build's rng drawn n times, in turn: a list), { "@tuning": key } (its rig's tuning
 * key: the placement's rig, else the file's `rig`), { "@rig": path } (a path into the placement's rig: its file, its
 * events); a model of shapes's makers (models/shapeModel.js); (WP-MODELFILES6A) { "@build": model, params } (another
 * model's whole build at this one's voxel size: the SUV's body is the car's). A condition: rig/rigLayout.js layoutHolds's ('flag', '!flag', { param, is, min,
 * max }), all / any / not, { test: value, above?, below?, atLeast?, atMost? }, { has: key } (its file built that), { truthy: value }
 * (WP-MODELFILES4B: as the code's `x ? … : …` read it).
 * An entry's own values (models/entryModel.js): { "@filePoint": type, name?, field?, else? } and { "@filePoints": type,
 * field? } (its file's layout points, laid by its context), { "@ignite": true, else? } (where its fire starts),
 * { "@furniture": ctx } (its furniture as bodies), { "@cell": [x, y, z] } and { "@cellBox": [x0, y0, z0, x1, y1, z1], … }
 * (on the voxel cell grid: the smithy's); its makers `officeDress`. An entry laid by a context (`shape.ctx`), picked by
 * a parameter (`idParam`) or by its sizes (`pick`), with `derive`d names, `clamp`ed parameters or the editor's
 * `generator`: models/entryModel.js builds it, these hooks after.
 *
 *   fileModel(name)        → the MODELS entry (null: no file)
 *   setModelRegistry(M)    the models a `with` hook builds (models/index.js gives its MODELS)
 */
import { modelDef } from '../files/modelFiles.js';
import { primModel } from './primFile.js';
import { buildingPrims, buildingPoints, objectEntry } from './buildingFile.js';
import { layoutModel, layoutFilePrims } from './layoutModel.js';
import { wheelDrawn } from './wheelDrawn.js';
import { layoutExpr, layoutHolds } from '../rig/rigLayout.js';
import { tuningTable, tuningOf } from '../rig/rigTuning.js';
import { kindPoint } from '../rig/kindPoints.js';
import { NATION_IDS } from '../ai/nations.js';
// (an entry's own values (@filePoint, @ignite, @furniture, @cell …), its makers, and the entry laid by a context or
// picked by the placement: models/entryModel.js, WP-MODELFILES3)
import { entryModel, ENTRY_VALUES, ENTRY_MAKERS } from './entryModel.js';
// (a model of records' makers, lists, shared parameters and rules files: models/recordModel.js, WP-MODELFILES4)
import { RECORD_MAKERS, RECORD_LISTS, PARAM_SETS, RULE_FILES } from './recordModel.js';
// (a model of shapes' makers, lists and rules files: models/shapeModel.js, WP-MODELFILES5)
import { SHAPE_MAKERS, SHAPE_LISTS, SHAPE_RULES, cutPrim } from './shapeModel.js';
// (a land: its ground and features a land file per parameter set, WP-MODELFILES7)
import { landModel } from './landModel.js';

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

/* ---------------------------------------------------------------- values and conditions */

/** The lists a parameter's options may be (optionsFrom). */
const LISTS = { nations: NATION_IDS };

/**
 * A hinged gate's sluice record (sim/waterForce.js) from its leaf: hinged at its top, swinging downstream (+x); its
 * leaf's numbers (wood, damping, stop, …) its library entry's gate block (`numbers`: props/water/sluice-gate).
 */
function gate({ label, leaf, h, openAt = 0, latch = 60, reclose = false, numbers = 'props/water/sluice-gate' }) {
  const hinge = [leaf.min[0] + (leaf.max[0] - leaf.min[0]) / 2, leaf.max[1], (leaf.min[2] + leaf.max[2]) / 2];
  const width = leaf.max[2] - leaf.min[2];
  const Gt = objectEntry(numbers)?.gate ?? {};
  return {
    label, p: hinge, n: [1, 0, 0], axis: [0, 0, 1], width, height: leaf.max[1], y0: 0, leaf, openAt: openAt || null, latch: latch * 1000,
    reclose: reclose ? Gt.relatch ?? 0.15 : 0, mass: width * leaf.max[1] * Math.max(h, 0.12) * (Gt.wood ?? 650), damping: Gt.damping ?? 400, stop: Gt.stop ?? 1.35,
    drag: Gt.waterDrag ?? 0, added: Gt.addedMass ?? 0, lag: Gt.levelLag ?? 0, angle: 0, omega: 0,
  };
}

/** What `@make` makes: drawing or physics data from numbers (code that is the engine's, not a model's). */
const MAKERS = { wheelDrawn, gate };

const OMIT = Symbol('omit');
const isObj = (v) => v != null && typeof v === 'object' && !Array.isArray(v);

/** A value at a path ('sprinklers[0].p', 'cistern.cd') in o. */
function pathGet(o, path) {
  return String(path).replace(/\[(\d+)\]/g, '.$1').split('.').filter(Boolean).reduce((v, k) => v?.[k], o);
}

/** Whether an item's fields match `where`: each equal, or { not: v }, or { truthy: bool }. */
function matches(q, where) {
  if (!where) return true;
  return Object.entries(where).every(([k, w]) => {
    if (!isObj(w)) return q?.[k] === w;
    if ('not' in w) return q?.[k] !== w.not;
    if ('truthy' in w) return !!q?.[k] === !!w.truthy;
    return false;
  });
}

/** The context with an item's own fields as $its_<field> (an array's parts $its_<field>0…) and its index $i. */
function itemCtx(c, q, i) {
  const ctx = { ...c.ctx, i };
  if (isObj(q)) for (const [k, v] of Object.entries(q)) {
    ctx[`its_${k}`] = v;
    if (Array.isArray(v)) v.forEach((e, j) => { ctx[`its_${k}${j}`] = e; });
  }
  return { ...c, ctx };
}

/** The context with names worked out in turn (an array also gives name0…). */
function withLets(c, lets) {
  if (!lets) return c;
  const ctx = { ...c.ctx };
  const cc = { ...c, ctx };
  for (const [k, v] of Object.entries(lets)) {
    const y = val(v, cc);
    ctx[k] = y;
    if (Array.isArray(y)) y.forEach((e, j) => { ctx[`${k}${j}`] = e; });
  }
  return cc;
}

/** A condition on the context (and on what its file built: `has`). */
function holds(cond, c) {
  if (isObj(cond)) {
    if ('test' in cond) {
      const x = +val(cond.test, c);
      return (cond.above == null || x > cond.above) && (cond.below == null || x < cond.below) && (cond.atLeast == null || x >= cond.atLeast) && (cond.atMost == null || x <= cond.atMost);
    }
    if ('has' in cond) return !!c.out?.[cond.has];
    // (WP-MODELFILES4B: a value that is truthy, as the code's `x ? … : …` read it: a man's own skills, a list)
    if ('truthy' in cond) return !!val(cond.truthy, c);
    // (WP-MODELFILES6B: a value that is an object or a list, as the code's `x && typeof x === 'object'`: an agent given)
    if ('object' in cond) {
      const y = val(cond.object, c);
      return y != null && typeof y === 'object';
    }
    if (Array.isArray(cond.all)) return cond.all.every((q) => holds(q, c));
    if (Array.isArray(cond.any)) return cond.any.some((q) => holds(q, c));
    if ('not' in cond) return !holds(cond.not, c);
  }
  return layoutHolds(cond, c.ctx);
}

/** An op's own `when` and `unless`. */
const opHolds = (S, c) => (S.when == null || holds(S.when, c)) && (S.unless == null || !holds(S.unless, c));

/** A value of a hook (see the head of this file) in context c ({ ctx, out, entry }). */
function val(v, c) {
  if (typeof v === 'string') {
    if (v.includes('${')) return v.replace(/\$\{(\w+)\}/g, (_, k) => String(c.ctx[k]));
    if (v.startsWith('=')) return layoutExpr(v.slice(1), c.ctx);
    if (v.startsWith('$')) {
      // (a name, or a path into one: "$dress.kit", "$t0.0")
      const k = v.slice(1);
      return k in c.ctx || !k.includes('.') ? c.ctx[k] : pathGet(c.ctx, k);
    }
    return v;
  }
  if (Array.isArray(v)) return v.map((x) => val(x, c)).filter((x) => x !== OMIT);
  if (!isObj(v)) return v;
  if ('@if' in v) return holds(v['@if'], c) ? ('then' in v ? val(v.then, c) : OMIT) : 'else' in v ? val(v.else, c) : OMIT;
  if ('@literal' in v) return clone(v['@literal']);
  // (WP-MODELFILES4: the placement's parameters, the first value given, a table's entry, objects merged, a list made by
  // repeats, a rules file's number)
  if ('@params' in v) return { ...(c.p ?? {}) };
  // (FEAT-490 WP-AUDITPORT4: the build's own context, its voxel size and rng and rig: what a generator kept in code is built
  // with, its maker named by its model file: the tree, the climbing rock)
  if ('@buildCtx' in v) return { h: c.ctx.h, rng: c.rng, rig: c.rig };
  // (FEAT-486 WP-AUDITPORT5: a path into its own model file (a table it holds: the village props' parameters by kind), and
  // the parameters given read by a table of specs: each given or its default, an option not among its options its default,
  // a number clamped to its min and max and rounded when its step is 1 or more (not a number: its default), a colour left out)
  if ('@model' in v) return clone(pathGet(c.def, val(v['@model'], c)));
  if ('@clamped' in v) {
    const S = val(v['@clamped'], c) ?? {}, g = val(v.given ?? {}, c) ?? {}, o = {};
    for (const [k, s] of Object.entries(S)) {
      if (!isObj(s) || s.color) continue;
      let x = g[k] ?? s.value;
      if (Array.isArray(s.options)) x = s.options.includes(x) ? x : s.value;
      else if (typeof s.value === 'number') x = Math.max(s.min, Math.min(s.max, Number.isFinite(+x) ? (s.step >= 1 ? Math.round(+x) : +x) : s.value));
      o[k] = x;
    }
    return o;
  }
  if ('@or' in v) {
    for (const x of v['@or']) {
      const y = val(x, c);
      if (y != null && y !== OMIT) return y;
    }
    return 'else' in v ? val(v.else, c) : undefined;
  }
  if ('@key' in v) {
    const T = val(v.from, c), y = T?.[val(v['@key'], c)];
    return y === undefined ? ('else' in v ? val(v.else, c) : undefined) : y;
  }
  if ('@merge' in v) return Object.assign({}, ...val(v['@merge'], c).filter(isObj));
  if ('@each' in v) {
    // (WP-MODELFILES6B: its own `carry`, as emit's: names carried from one repeat to the next, a running place along a line)
    const L = [];
    let carried = v.carry ? val(v.carry.init ?? {}, c) : null;
    for (const rc of repeats(v['@each'], c)) {
      const ic = withLets(carried ? { ...rc, ctx: { ...rc.ctx, ...carried } } : rc, v.let);
      const y = val(v.item, ic);
      if (y !== OMIT) L.push(y);
      if (carried) carried = { ...carried, ...val(v.carry.next ?? {}, ic) };
    }
    return L;
  }
  // (WP-MODELFILES6B: lists joined in turn, a value that is not a list one item: a walk body's boxes, its footbridge's then its benches')
  // (WP-MODELFILES6B: an object from [key, value] pairs: a train's doors open, by their names)
  // (WP-MODELFILES6B: the least and the greatest number of a list: a park's corners)
  if ('@min' in v) return Math.min(...val(v['@min'], c));
  if ('@max' in v) return Math.max(...val(v['@max'], c));
  if ('@pairs' in v) return Object.fromEntries(val(v['@pairs'], c).filter((q) => Array.isArray(q)));
  if ('@concat' in v) return val(v['@concat'], c).flatMap((x) => (Array.isArray(x) ? x : x == null ? [] : [x]));
  if ('@rule' in v) {
    const s = String(v['@rule']), dot = s.indexOf('.');
    const R = (RULE_FILES[dot < 0 ? s : s.slice(0, dot)] ?? SHAPE_RULES[dot < 0 ? s : s.slice(0, dot)])?.();
    const x = R && dot >= 0 ? pathGet(R, s.slice(dot + 1)) : R;
    if (x === undefined) console.warn(`fileModel: no rule '${s}' (models/recordModel.js RULE_FILES)`);
    return clone(x);
  }
  // (WP-MODELFILES5: the build's rng drawn n times in turn, its rig's tuning key (the placement's rig, else the file's),
  // a path into its rig)
  if ('@rng' in v) {
    const n = Math.max(0, Math.floor(+val(v['@rng'], c)) || 0);
    if (!c.rng) console.warn('fileModel: @rng with no rng (the voxelizer gives one)');
    return Array.from({ length: n }, () => (c.rng ? c.rng() : 0));
  }
  if ('@tuning' in v) return clone(tuningOf(c.rig?.rig, tuningOf(c.modelRig))[val(v['@tuning'], c)]);
  if ('@rig' in v) return pathGet(c.rig, val(v['@rig'], c));
  // (WP-MODELFILES6A: another model's whole build, at this build's voxel size and rng: the SUV's body is the car's)
  if ('@build' in v) {
    const name = val(v['@build'], c), M = REGISTRY[name];
    if (!M) {
      console.warn(`fileModel: no model '${name}' to build (@build)`);
      return null;
    }
    // (WP-MODELFILES6B: `defaults`: its parameters' defaults under those given, as a whole parameter set: the tank's body)
    const given = val(v.params ?? {}, c);
    const P = v.defaults ? { ...Object.fromEntries(Object.entries(M.params ?? {}).map(([k, s]) => [k, s.value])), ...given } : given;
    return M.build(P, { h: c.ctx.h, rng: c.rng });
  }
  if ('@pick' in v) {
    const L = val(v.from, c) ?? [], k = Math.round(+val(v['@pick'], c));
    return L.length ? L[((k % L.length) + L.length) % L.length] : undefined;
  }
  if ('@entry' in v) {
    const x = pathGet(c.entry, v['@entry']);
    return x === undefined ? val(v.else, c) : clone(x);
  }
  if ('@out' in v) {
    const x = pathGet(c.out, v['@out']);
    return x === undefined ? val(v.else, c) : clone(x);
  }
  if ('@collect' in v) {
    const L = pathGet(c.out, v['@collect']) ?? [];
    return L.map((q, i) => [q, i]).filter(([q]) => matches(q, v.where)).map(([q, i]) => val(v.item, itemCtx(c, q, i)));
  }
  if ('@find' in v) return (pathGet(c.out, v['@find']) ?? []).find((q) => matches(q, v.where));
  if ('@point' in v) {
    const s = String(v['@point']), dot = s.indexOf('.');
    const p = kindPoint(s.slice(0, dot), s.slice(dot + 1));
    if (!p) console.warn(`fileModel: no point '${s}' (rig/kindPoints.js: its kind registers it)`);
    return p;
  }
  if ('@make' in v) {
    const f = MAKERS[v['@make']] ?? ENTRY_MAKERS[v['@make']] ?? RECORD_MAKERS[v['@make']] ?? SHAPE_MAKERS[v['@make']];
    if (!f) {
      console.warn(`fileModel: no maker '${v['@make']}'`);
      return null;
    }
    return f(...val(v.args ?? [], c));
  }
  for (const k in v) if (k[0] === '@' && ENTRY_VALUES[k]) return ENTRY_VALUES[k](v, c, val);
  const o = {};
  for (const [k, x] of Object.entries(v)) {
    const y = val(x, c);
    if (y !== OMIT) o[k] = y;
  }
  return o;
}

/** A value of the hooks' language (see the head of this file) for a context's names: the entry model's shape (models/entryModel.js). */
export const hookValue = (v, ctx, more = {}) => val(v, { ctx, out: {}, ...more });
/** A condition of the hooks' language for a context's names (WP-AUDITPORT5: an entry model's `bare`). */
export const hookHolds = (cond, ctx, more = {}) => holds(cond, { ctx, out: {}, ...more });

/** Every context a repeat (or several nested) makes. */
function* repeats(R, c) {
  const list = R == null ? [] : Array.isArray(R) ? R : [R];
  function* rec(j, cc) {
    if (j === list.length) {
      yield cc;
      return;
    }
    const S = list[j];
    // (WP-MODELFILES6A: a repeat's own `let`, worked out once a turn at its level, before the repeats inside it: a stack's
    // height drawn from the rng before its tiers)
    const bound = (v) => ({ ...cc, ctx: { ...cc.ctx, ...(Array.isArray(S.as) ? Object.fromEntries(S.as.map((n, k) => [n, v?.[k]])) : { [S.as]: v }) } });
    const bind = S.let ? (v) => withLets(bound(v), S.let) : bound;
    if (S.over != null) {
      for (const v of val(S.over, cc)) yield* rec(j + 1, bind(v));
    } else if (S.count != null) {
      const n = Math.max(0, Math.floor(+val(S.count, cc)) || 0);
      for (let k = 0; k < n; k++) yield* rec(j + 1, bind(k));
    } else {
      // (a counter from `from` up by one, or a sum up by `step`, while the condition holds)
      let x = +val(S.from ?? 0, cc);
      for (let guard = 0; guard < 100000; guard++) {
        // (its own let only on a turn the condition lets through: a draw of the rng is not spent on the turn that ends it)
        const b = bound(x);
        if (!holds(S.while, b)) break;
        yield* rec(j + 1, S.let ? withLets(b, S.let) : b);
        x = S.step != null ? x + +val(S.step, cc) : x + 1;
      }
    }
  }
  yield* rec(0, c);
}

/** A field set on an item (a dotted name into a copy of that object). */
function setField(q, k, y) {
  const dot = k.indexOf('.');
  if (dot < 0) q[k] = y;
  else q[k.slice(0, dot)] = { ...q[k.slice(0, dot)], [k.slice(dot + 1)]: y };
}

/** An item's fields set and removed, each worked out on the item as it was. */
function edit(q, S, c) {
  const ys = Object.entries(S.fields ?? {}).map(([k, v]) => [k, val(v, c)]);
  for (const [k, y] of ys) if (y !== OMIT) setField(q, k, y);
  for (const k of S.remove ?? []) delete q[k];
  return q;
}

/** A `set` op on what its file built (see the head of this file). */
function setOp(out, S, c) {
  const segs = String(S.in).split('.');
  const visit = (holder, j) => {
    const seg = segs[j], list = seg.endsWith('[]'), key = list ? seg.slice(0, -2) : seg;
    const last = j === segs.length - 1;
    if (!list) {
      holder[key] = { ...(holder[key] ?? {}) };
      if (last) edit(holder[key], S, itemCtx(c, holder[key], -1));
      else visit(holder[key], j + 1);
      return;
    }
    if (!last) {
      for (const q of holder[key] ?? []) if (isObj(q)) visit(q, j + 1);
      return;
    }
    const L = holder[key];
    if (!Array.isArray(L)) return;
    let hit = L.map((q, i) => i).filter((i) => (S.index == null || i === S.index) && matches(L[i], S.where));
    if (S.first) hit = hit.slice(0, 1);
    const on = new Set(hit), kept = [], moved = [];
    L.forEach((q, i) => {
      if (!on.has(i)) return kept.push(q);
      const ic = itemCtx(c, q, i);
      if (S.keepIf != null && !holds(S.keepIf, ic)) return;
      (S.last ? moved : kept).push(edit(q, S, ic));
    });
    holder[key] = [...kept, ...moved];
  };
  visit(out, 0);
}

/** The hooks of a model file applied to what its shape built, for a placement's parameters p. */
export function applyHooks(out, hooks = {}, p = {}, { h, entry, file, layoutCtx, rng, rig, modelRig, def, params } = {}) {
  // (WP-AUDITPORT5: `def` its model file (what `@model` reads), `params` the parameters as given when they are not p: an entry's)
  let c = { ctx: { ...p, h: p.h ?? h }, out, entry, file, layoutCtx, p: params ?? p, rng, rig, modelRig, def };
  c = withLets(c, hooks.let);
  for (const D of hooks.doors ?? []) {
    const open = holds(D.open, c);
    for (const q of out.prims ?? []) if (q.door === D.door) q.doorOpen = open;
  }
  for (const S of hooks.set ?? []) if (opHolds(S, c)) setOp(out, S, c);
  for (const D of hooks.drop ?? []) {
    if (!opHolds(D, c)) continue;
    if (D.delete) delete out[D.key];
    else out[D.key] = [];
  }
  const started = new Set();
  for (const E of hooks.emit ?? []) {
    const isValue = 'value' in E;
    if (!isValue && !('assign' in E) && !E.append && !started.has(E.into)) {
      started.add(E.into);
      out[E.into] = [];
    }
    if (!opHolds(E, c)) continue;
    if (isValue) {
      const y = val(E.value, c);
      if (y !== OMIT) out[E.into] = y;
      continue;
    }
    // (WP-MODELFILES4B: `assign`: an object's keys set on what it makes, a maker's whole build: an imported object's)
    if ('assign' in E) {
      const y = val(E.assign, c);
      if (isObj(y)) Object.assign(out, y);
      continue;
    }
    // (`carry`: names carried from one repeat to the next, WP-MODELFILES5: a stack's height so far, its last pile)
    let carried = E.carry ? val(E.carry.init ?? {}, c) : null;
    for (const rc of repeats(E.repeat, c)) {
      const ic = withLets(carried ? { ...rc, ctx: { ...rc.ctx, ...carried } } : rc, E.let);
      for (const t of E.items ?? [E.item]) {
        const y = val(t, ic);
        // (WP-MODELFILES6A: `spread`: each item a list, its items pushed: a row of posts and then its beam)
        if (y !== OMIT) E.spread && Array.isArray(y) ? out[E.into].push(...y) : out[E.into].push(y);
      }
      if (carried) carried = { ...carried, ...val(E.carry.next ?? {}, ic) };
    }
  }
  if (hooks.portalsTo) {
    const to = p[hooks.portalsTo.param];
    out.portals = to ? (out.portals ?? []).map((q) => ({ ...q, to })) : [];
  }
  if (hooks.units) {
    const U = hooks.units;
    out.enemies = !U.when || p[U.when]
      ? U.list.map((u, k) => ({
          p: u.p.slice(),
          ...(U.as ? { [U.as]: { role: u.role, k } } : {}),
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
    const given = Object.fromEntries(Object.entries(M.params ?? {}).map(([k, s]) => [k, (W.params?.[k] != null ? val(W.params[k], c) : null) ?? s.value]));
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

/** A model file's parameters as the editor's: a rig's tuning key's value and range, a named list's options. */
function paramsOf(P = {}) {
  return Object.fromEntries(Object.entries(P).map(([k, S]) => {
    if (Array.isArray(S.tuning)) {
      const T = tuningTable(S.tuning[0])[S.tuning[1]];
      if (!T) console.warn(`fileModel: no tuning key '${S.tuning[1]}' in ${S.tuning[0]}`);
      return [k, { value: T?.value, min: T?.min, max: T?.max, step: T?.step, label: S.label }];
    }
    // (WP-MODELFILES4B: `tuningValue: [rig, key]`: its default a rig file's tuning key's value, its range its own: the SUV's size)
    if (Array.isArray(S.tuningValue)) {
      const { tuningValue, ...own } = S;
      const T = tuningTable(tuningValue[0])[tuningValue[1]];
      if (!T) console.warn(`fileModel: no tuning key '${tuningValue[1]}' in ${tuningValue[0]}`);
      return [k, { ...own, value: T?.value }];
    }
    if (S.optionsFrom == null) return [k, S];
    const list = LISTS[S.optionsFrom] ?? (RECORD_LISTS[S.optionsFrom] ?? SHAPE_LISTS[S.optionsFrom])?.();
    if (!list) console.warn(`fileModel: no list '${S.optionsFrom}'`);
    return [k, Object.fromEntries(Object.entries(S).map(([f, v]) => (f === 'optionsFrom' ? ['options', list ?? []] : [f, v])))];
  }));
}

/**
 * A model file's own parameter entries (WP-MODELFILES6B): with `paramsFrom` another model file's (its own entries, in its
 * order, its `paramsFrom` followed in turn), each of this file's entries merged over the one of its name (a field given
 * replaces that field; `replace: true` the whole entry) or added after them; `paramsFirst` [names] moved to the front
 * in that order (the SUV's crew first). A parameter added to the other file is offered here too.
 */
function ownParamsOf(D, seen = new Set()) {
  if (!D.paramsFrom) return D.params ?? {};
  const from = String(D.paramsFrom), B = modelDef(from);
  if (!B || seen.has(from)) {
    console.warn(`fileModel: no model file '${from}' to take the parameters of (paramsFrom)`);
    return D.params ?? {};
  }
  const P = { ...ownParamsOf(B, new Set([...seen, from])) };
  for (const [k, S] of Object.entries(D.params ?? {})) {
    if (isObj(S) && S.replace) {
      const { replace, ...rest } = S;
      void replace;
      P[k] = rest;
    } else P[k] = isObj(S) && isObj(P[k]) ? { ...P[k], ...S } : S;
  }
  if (!Array.isArray(D.paramsFirst)) return P;
  return Object.fromEntries([...D.paramsFirst.filter((k) => k in P).map((k) => [k, P[k]]), ...Object.entries(P).filter(([k]) => !D.paramsFirst.includes(k))]);
}

/** A model file's parameters with its `paramSets` (parameters shared with code: models/recordModel.js) after them. */
function allParamsOf(D) {
  const set = (s) => {
    const P = PARAM_SETS[s]?.();
    if (!P) console.warn(`fileModel: no parameter set '${s}' (models/recordModel.js PARAM_SETS)`);
    return P ?? {};
  };
  // (WP-MODELFILES4B: an entry { paramSet: name } among its own lays that set's parameters there, in their order)
  const own = {};
  for (const [k, S] of Object.entries(ownParamsOf(D))) {
    // (FEAT-490 WP-AUDITPORT4: `values` { name: value } the set's defaults this file's own: the vegetation patch's trees)
    if (S?.paramSet) Object.assign(own, Object.fromEntries(Object.entries(set(S.paramSet)).map(([k, P]) => [k, S.values && k in S.values ? { ...P, value: S.values[k] } : P])));
    else own[k] = S;
  }
  const params = paramsOf(own);
  for (const s of D.paramSets ?? []) Object.assign(params, set(s));
  return params;
}

/** A model from its file (public/library/models/<name>.json): null when it has none. */
export function fileModel(name) {
  const D = modelDef(name);
  if (!D) {
    console.warn(`fileModel: no model file for '${name}' (public/library/models/index.json)`);
    return null;
  }
  const S = D.shape ?? { kind: 'generated' };
  const params = allParamsOf(D);
  if (S.kind === 'land') return landModel(name, D, params);
  if (S.kind === 'records' || S.kind === 'shapes') {
    // (no voxels: what it makes is what its hooks emit, WP-MODELFILES4; or its shapes, what its hooks emit into its
    // prims, WP-MODELFILES5: the build's rng and its rig theirs too)
    return {
      label: D.label,
      about: D.about,
      ...(D.hidden ? { hidden: true } : {}),
      ...(D.rig ? { rig: D.rig } : {}),
      // (WP-MODELFILES4B: no fire, no voxels (the editor leaves out 'Burning at start'), its params in folders; what a new
      // one of it is (`create`: its let and value, for the scene object o); its children placed with it (`children`))
      ...(D.inert ? { inert: true } : {}),
      ...(D.paramGroups ? { paramGroups: D.paramGroups.slice() } : {}),
      ...(D.create ? { create: (o) => val(D.create.value, withLets({ ctx: { ...o }, out: {}, p: o }, D.create.let)) } : {}),
      ...(D.children ? { children: (p = {}) => { const y = val(D.children, { ctx: { ...p }, out: {}, p }); return y === OMIT ? undefined : y; } } : {}),
      params,
      fromFile: true,
      build(p = {}, { h = 0.1, rng, rig } = {}) {
        const out = applyHooks({ prims: [] }, D.hooks, p, { h, rng, rig, modelRig: D.rig, def: D });
        // (its cut shapes the voxelizer's 'custom' prims, WP-MODELFILES5B)
        if (out.prims?.some((q) => q?.shape === 'cut')) out.prims = out.prims.map((q) => (q?.shape === 'cut' ? cutPrim(q) : q));
        return out;
      },
    };
  }
  if (S.kind === 'entry' && (S.ctx || S.idParam || S.idOf || S.bare != null || S.pick || S.derive || D.clamp || D.generator)) return entryModel(name, D, params);
  if (S.kind === 'entry') {
    return {
      label: D.label,
      about: D.about,
      params,
      fromFile: true,
      file: S.id,
      build(p, { h = S.h ?? 0.1 } = {}) {
        const prims = buildingPrims(S.id, h);
        if (!prims) {
          console.warn(`${name}: ${S.id} is not read (models/buildingFile.js loadBuildingFiles)`);
          return { prims: [] };
        }
        return applyHooks({ prims, ...pointHooks(S.id, D.hooks?.points, p) }, D.hooks, p, { h, file: S.id, def: D });
      },
      fileStatus: () => S.id,
    };
  }
  if (S.kind === 'layout') {
    const entry = () => objectEntry(S.file);
    // (its params a getter: the library entry's then the file's, once the entry is read; so assigned to, not spread)
    const M = layoutModel(S.file, {
      label: D.label,
      params,
      derive: S.derive ? (c0, h) => {
        const c = withLets({ ctx: { ...c0, h }, out: {}, entry: entry() }, S.derive);
        return Object.fromEntries(Object.keys(S.derive).map((k) => [k, c.ctx[k]]));
      } : undefined,
      also: S.also ? (ctx, h) => S.also.flatMap((A) => (holds(A.when ?? true, { ctx, out: {} }) ? layoutFilePrims(A.file, ctx, h) : [])) : undefined,
      // (its file and context the hooks' too: { "@filePoint" } and { "@filePoints" } read its layout's points laid for it, FEAT-485)
      pass: D.hooks ? (out, ctx, { h }) => applyHooks(out, D.hooks, ctx, { h, entry: entry(), file: S.file, layoutCtx: ctx }) : undefined,
    });
    return M;
  }
  return primModel(name, {
    label: D.label,
    params,
    free: D.free,
    flags: D.flags,
    bake: D.bake,
    bare: D.bare != null ? (p) => holds(D.bare, { ctx: p, out: {} }) : undefined,
    pass: D.hooks ? (out, p, ctx) => applyHooks(out, D.hooks, p, ctx) : undefined,
  });
}
