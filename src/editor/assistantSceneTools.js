/**
 * The assistant's tools for the scene and rig updates (request 2026-12-15):
 *
 *   paintRiver / editRiver   terrain rivers (world/gen/terrain/terrainLayer.js): painted channels with flow
 *                            arrows and properties (width, depth, flow, bank, name)
 *   addLight / editLight / keyLight   scene lights (library/models/light.json) and their keyframes over time
 *                            (render/lightAnim.js)
 *   keyCamera                a film camera's keyframes (library/models/camera.json; relative to where it stands)
 *   listVfx / setVfx / keyVfx         Rig VFX particle effect shaders (rig/vfx.js): presets,
 *                            settings, and keys over time, in the browser's VFX library; an
 *                            effect fixed to a bone or a held prop and its light trail (FEAT-365:
 *                            attach, trail; rig/vfxTrail.js)
 */
import { MODELS, defaultParams, resolveParams } from '../models/index.js';
import { addLightKey, removeLightKey, lightKeys, keyLine } from '../render/lightAnim.js';
import { LIGHT_WHEN, LIGHT_SEASONS } from '../sim/lightWhen.js';
import { pathLength } from '../models/cable.js';
import { createCableNode, editCableNode, editCablesNodes, addPathNodesToCable, addCableHook, removeCableHook, addStrandToCable, removeStrandFromCable, splitCableNode, cableWorldPoints, blenderImportArgs } from './cableCommands.js';
import { resolveCableSources, findSceneObject, edgesOf, worldToObject } from '../objects/cableSources.js';
import { cableFromCurve, cableFromEdgePoints, createHangingCable, attachCablePoint, detachCablePoint, setCableSegment, setCableHang, insertCableHook, removeCableHookAt } from './cableCommands.js';
import { edgesFromSegments, edgeChain } from '../objects/cableShapes.js';
import { CURVE_TYPES, normalizeCurve } from '../objects/curveMath.js';
import { curveOfNode } from '../models/curve.js';
import { normalizeWhen } from '../sim/lightWhen.js';
import { setKey, sortKeys } from '../cinema/keyframes.js';
import { normalizeRiver, riverSpeed, riverArrows } from '../world/gen/terrain/terrainLayer.js';
import {
  VFX_PRESETS, VFX_PARAM_KEYS, VFX_PARAM_SPEC, VFX_NUMERIC, VFX_COLOURS,
  normalizeVfx, createVfx, sampleVfx, addVfxKey, removeVfxKey, vfxShader,
  loadVfxLibrary, saveVfxLibrary, ensureVfxLibrary,
} from '../rig/vfx.js';
import { VFX_ATTACH_BONES, VFX_PROPS, TRAIL_SPEC, TRAIL_KEYED, TRAIL_FADES, LIGHT_PAINT, normalizeAttach, normalizeTrail, normalizeWorld, defaultTrail } from '../rig/vfxTrail.js';

export const SCENE_TOOL_LIBRARY = { setVfx: 'vfx', keyVfx: 'vfx' };

const r2 = (v) => Math.round(v * 100) / 100;
const num = (v) => (Number.isFinite(+v) ? +v : undefined);
const HEX = /^#[0-9a-f]{6}$/i;

/** A box round world points [cx, cy, cz, sx, sy, sz] for a cable's ghost. */
function cableGhost(pts, turn = 0) {
  if (!pts?.length) return null;
  const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]), zs = pts.map((q) => q[2]);
  const lo = [Math.min(...xs), Math.min(...ys), Math.min(...zs)], hi = [Math.max(...xs), Math.max(...ys), Math.max(...zs)];
  const box = [0, 1, 2].map((i) => (lo[i] + hi[i]) / 2).concat([0, 1, 2].map((i) => Math.max(0.3, hi[i] - lo[i])));
  return { box, turn };
}

function lightParams(a) {
  const M = MODELS.light;
  if (!M) throw new Error('The scene has no light model.');
  const P = { ...defaultParams('light') };
  const bad = [];
  const allowed = ['name', 'kind', 'colour', 'intensity', 'range', 'when', 'from', 'to', 'season', 'castShadow', 'cone', 'pan', 'tilt', 'height'];
  for (const k of allowed) {
    if (a[k] === undefined) continue;
    if (!(k in M.params)) { bad.push(k); continue; }
    P[k] = a[k];
  }
  const R = resolveParams(M, P);
  const warn = [];
  if (a.kind !== undefined && !['omni', 'directional'].includes(a.kind)) warn.push('kind must be omni or directional');
  if (a.colour !== undefined && !HEX.test(String(a.colour))) warn.push('colour must be #rrggbb');
  if (a.when !== undefined && typeof a.when !== 'object' && !LIGHT_WHEN.includes(a.when)) warn.push(`when must be one of ${LIGHT_WHEN.join(', ')} or a schedule object`);
  if (a.season !== undefined && !LIGHT_SEASONS.includes(a.season)) warn.push(`season must be one of ${LIGHT_SEASONS.join(', ')}`);
  return { P: R, bad: [...bad, ...warn] };
}

function findOfType(T, a, type) {
  const e = T.scene.objects ?? [];
  const id = num(a.id);
  if (id !== undefined) {
    if (!e[id]) throw new Error(`No object ${id}.`);
    if (e[id].type !== type) throw new Error(`Object ${id} is a ${e[id].type}, not a ${type}.`);
    return { node: e[id], id };
  }
  let found = null, fid = -1;
  for (let i = 0; i < e.length; i++) if (e[i]?.type === type) { found = e[i]; fid = i; if ((e[i].params?.name ?? '') === a.name) break; }
  if (a.name) {
    const byName = e.findIndex((q) => q?.type === type && (q.params?.name ?? '') === a.name);
    if (byName >= 0) return { node: e[byName], id: byName };
    if (!found) throw new Error(`No ${type} named "${a.name}" in the scene.`);
  }
  if (!found) throw new Error(`The scene has no ${type}.`);
  return { node: found, id: fid };
}

/**
 * FEAT-365: an effect's attach and trail from setVfx's arguments: attach { bone | prop, offset } (null: off the
 * stage), trail { … } over its trail now (null: none; true: the defaults), lightPaint: true the light-painting
 * preset's attachment and trail; world { all } | { names } (WP-LIGHTPAINT2: also on the men in Play and films; false:
 * the Rig's stage only). changed: the summary's list.
 */
function stageParts(d, a, changed) {
  const out = { ...d };
  if (a.lightPaint) {
    out.attach = normalizeAttach(LIGHT_PAINT.attach);
    out.trail = defaultTrail(true);
    changed.push('light painting (on his right fingertip, its trail kept until cleared, the stage dark)');
  }
  if (a.attach !== undefined) {
    if (a.attach === null || a.attach === false || a.attach?.off) delete out.attach;
    else {
      if (a.attach.bone !== undefined && !VFX_ATTACH_BONES.includes(a.attach.bone)) throw new Error(`No bone "${a.attach.bone}" to fix it to: ${VFX_ATTACH_BONES.join(', ')}.`);
      if (a.attach.prop !== undefined && !VFX_PROPS.includes(a.attach.prop)) throw new Error(`No held prop "${a.attach.prop}": ${VFX_PROPS.join(', ')}.`);
      const A = normalizeAttach({ ...(out.attach ?? {}), ...a.attach, ...(a.attach.bone && !a.attach.prop ? { prop: undefined } : {}) });
      if (!A) throw new Error('attach: a bone or a prop.');
      out.attach = A;
    }
    changed.push(out.attach ? `fixed to ${out.attach.prop ? `the ${out.attach.prop}'s tip` : out.attach.bone}` : 'off the stage');
  }
  if (a.trail !== undefined) {
    if (a.trail === null || a.trail === false) delete out.trail;
    else out.trail = normalizeTrail({ ...(out.trail ?? defaultTrail(false)), ...(a.trail === true ? {} : a.trail) });
    changed.push(out.trail ? `trail ${out.trail.life > 0 ? `${out.trail.life} s` : 'until cleared'}, ${out.trail.width} m, glow ${out.trail.glow}` : 'no trail');
  }
  // (WP-LIGHTPAINT2: in Play and a film's world scene too: everyone, or the men named)
  if (a.world !== undefined) {
    const W = a.world === null || a.world === false ? null : normalizeWorld(a.world);
    if (W && !out.attach) throw new Error('world: fix it to a bone or a prop first (attach).');
    if (a.world && !W) throw new Error('world: { all: true } or { names: ["…"] }.');
    if (W) out.world = W;
    else delete out.world;
    changed.push(W ? `in Play and films on ${W.all ? 'everyone' : W.names.join(', ')}` : 'on the Rig stage only');
  }
  if (!out.attach) delete out.world;
  return normalizeVfx(out, 0);
}

export const sceneMethods = {
  async listVfx() {
    const lib = ensureVfxLibrary(this.o.storage);
    return {
      presets: Object.entries(VFX_PRESETS).map(([id, p]) => ({ id, label: p.label, params: p.params })),
      params: VFX_PARAM_SPEC,
      effects: Object.values(lib.items).map((d) => ({ ...d })),
      shader: 'Each effect is a particle shader (rig/vfx.js vfxShader: vertex + fragment GLSL from its params). The Rig ✨ VFX pane previews it and keys it.',
      // (FEAT-365: on the Rig's stage fixed to a bone or a held prop's tip, with its light trail)
      attach: { bones: VFX_ATTACH_BONES, props: Object.fromEntries(VFX_PROPS.map((p) => [p, LIGHT_PAINT.props[p].label])), fingertip: LIGHT_PAINT.fingertip, about: 'attach { bone | prop, offset [x,y,z] m in the bone frame }: the effect on the figure on the Rig stage, following his animation; none: preview only. A prop\'s tip is read from the 📦 object in that hand (its file\'s tip node, else its bounds\' far end); with none there, the prop\'s fixed tip (held: the palm)' },
      world: { about: 'world { all: true } | { names: [agent names] }: with an attach, the effect on those men in Play and in a film\'s world scene too (all with a prop: those holding a 📦 object in that hand); false: the Rig stage only. The world is never dimmed.' },
      trail: { spec: TRAIL_SPEC, fades: TRAIL_FADES, keyed: TRAIL_KEYED, lightPaint: LIGHT_PAINT.trail.lightPaint, about: 'trail { on, life (s, 0 = until cleared), width, glow, opacity, fadePow, colour, colour2, fade, dark }: a light trail of the attachment; keys may hold trail { on, width, glow, opacity, colour, colour2 }' },

    };
  },
};

/** A new cable's plan result (its id, ghost, selection). */
function planResult(api, S, node, h, summary) {
  const id = typeof api?.entries === 'function' ? api.entries(S).findIndex((e) => e.node === node) : S.objects.indexOf(node);
  const pts = cableWorldPoints(node, h);
  return { summary, ghost: cableGhost(pts, node.rotation ?? 0), select: node, result: { id, cable: { ...node.params, points: pts.length, strands: node.cable.strands.length } } };
}

/** Add a cable object to a scene copy (the createCable plan; addCable is its old name). */
function planCreateCable(a, T, api) {
  const h = T.scene.world?.h ?? api?.ed?.ctx?.scene?.world?.h ?? 0.25;
  const node = createCableNode(a, h);
  const S = T.scene;
  (S.objects ??= []).push(node);
  resolveCableSources(S, h);
  const id = typeof api?.entries === 'function' ? api.entries(S).findIndex((e) => e.node === node) : S.objects.length - 1;
  const worldPts = cableWorldPoints(node, h);
  const len = node.cable.strands.reduce((sum, st) => sum + pathLength(st.path.map((q) => q.point)), 0);
  return {
    summary: `Add a cable${node.params.name && node.params.name !== 'Cable' ? ` “${node.params.name}”` : ''} (${node.params.kind}) through ${worldPts.length} points${node.cable.strands.length > 1 ? ` in ${node.cable.strands.length} strands` : ''}: ${len.toFixed(2)} m between them${node.params.slack ? ` + ${node.params.slack} m slack` : ''}${node.params.diameter ? `, ${(node.params.diameter * 1000).toFixed(1)} mm across` : ''}; pinned at each hook`,
    ghost: cableGhost(worldPts, node.rotation ?? 0),
    select: node,
    result: { id, cable: { ...node.params, points: worldPts.length, strands: node.cable.strands.length, pathLength: r2(len) } },
  };
}

export const scenePlans = {
  /* ---------------- rivers ---------------- */
  async paintRiver(a, T) {
    const terrain = this.terrainIn(T.scene, a.id);
    const P = (a.points ?? []).map((p) => (Array.isArray(p) ? this.toTerrain(terrain.node, +p[0], +p[1]) : null)).filter(Boolean);
    if (P.length < 2) throw new Error('paintRiver needs points: at least two [x, z] pairs (world metres).');
    const width = Math.max(0.5, Math.min(60, num(a.width) ?? 4));
    const depth = Math.max(0.2, Math.min(6, num(a.depth) ?? 0.8));
    const flow = Math.max(0.05, Math.min(1000, num(a.flow) ?? 8));
    const bank = ['mud', 'sand', 'gravel', 'rock'].includes(a.bank) ? a.bank : 'mud';
    const name = a.name ? String(a.name).trim().slice(0, 60) : undefined;
    await this.strokeOn(terrain.node, { tool: 'river', points: P, width, depth, flow, bank, name });
    const R = normalizeRiver({ name, width, depth, flow, bank, points: P });
    const arrows = riverArrows(R).length;
    return {
      summary: `River${name ? ` “${name}”` : ''} painted on terrain ${terrain.k}: ${P.length} points, ${width} m wide, ${depth} m deep, flow ${flow} m³/s (${riverSpeed(R).toFixed(2)} m/s)`,
      result: { terrainId: terrain.k, name: name ?? undefined, width, depth, flow, bank, speed: r2(riverSpeed(R)), arrows },
    };
  },
  async editRiver(a, T) {
    const terrain = this.terrainIn(T.scene, a.id);
    const p = resolveParams(MODELS.terrain, terrain.node.params);
    const { layerFor, encodeLayer } = await import('../world/gen/terrain/terrainLayer.js');
    const L = layerFor(p);
    const rivers = L.rivers ?? [];
    let at = -1;
    if (a.river !== undefined) {
      const key = String(a.river);
      at = rivers.findIndex((r) => r.id === key || r.name === key);
      if (at < 0 && /^\d+$/.test(key)) at = +key;
    }
    if (at < 0) at = 0;
    const cur = rivers[at];
    if (!cur) throw new Error(`No river "${a.river ?? ''}" on terrain ${terrain.k} (paint one with paintRiver first).`);
    const next = normalizeRiver({ ...cur, ...Object.fromEntries(['name', 'width', 'depth', 'flow', 'bank'].filter((k) => a[k] !== undefined).map((k) => [k, a[k]])), points: cur.points }, at);
    if (L.rivers?.length) L.rivers[at] = next;
    else (L.rivers ??= []).push(next);
    terrain.node.params.layer = encodeLayer(L);
    return {
      summary: `River “${next.name}” changed: ${['name', 'width', 'depth', 'flow', 'bank'].filter((k) => a[k] !== undefined).map((k) => `${k} ${JSON.stringify(cur[k])} → ${JSON.stringify(next[k])}`).join(', ') || 'no change'} (${riverSpeed(next).toFixed(2)} m/s)`,
      result: { terrainId: terrain.k, river: next, speed: r2(riverSpeed(next)) },
    };
  },

  /* ---------------- cables (editor/cableCommands.js) ---------------- */
  createCable(a, T) {
    return planCreateCable(a, T, this);
  },
  // (the first assistant cable tool; kept as an alias of createCable)
  addCable(a, T) {
    return planCreateCable(a, T, this);
  },
  editCable(a, T) {
    const { node, id } = findOfType(T, a, 'cable');
    const h = T.scene.world?.h ?? this.ed?.ctx?.scene?.world?.h ?? 0.25;
    const patch = {};
    if (a.rename !== undefined) patch.rename = a.rename;
    for (const k of ['kind', 'diameter', 'width', 'profile', 'material', 'slack', 'colour']) if (a[k] !== undefined) patch[k] = a[k];
    if (a.strand !== undefined) patch.strand = a.strand;
    if (a.clear) patch.clear = true;
    const changed = editCableNode(node, patch);
    const pts = cableWorldPoints(node, h);
    return {
      summary: `Edit cable${node.params.name ? ` “${node.params.name}”` : ''}: ${changed.join('; ')}`,
      ghost: cableGhost(pts, node.rotation ?? 0),
      select: node,
      result: { id, cable: { ...node.params, strands: node.cable.strands.length, points: pts.length }, changed },
    };
  },
  editCables(a, T) {
    const S = T.scene;
    const entries = typeof this.entries === 'function' ? this.entries(S) : (S.objects ?? []).map((node, id) => ({ node, id }));
    const items = Array.isArray(a.ids) ? a.ids.map((i) => entries[i]).filter((e) => e?.node?.type === 'cable') : a.all ? entries.filter((e) => e.node?.type === 'cable') : [];
    if (!items.length) throw new Error('Give ids (cable object ids) or all: true: no cable selected to edit.');
    const h = S.world?.h ?? this.ed?.ctx?.scene?.world?.h ?? 0.25;
    const patch = {};
    for (const k of ['kind', 'diameter', 'width', 'profile', 'material', 'slack', 'colour']) if (a[k] !== undefined) patch[k] = a[k];
    const changed = editCablesNodes(items.map((e) => e.node), patch);
    const nodes = items.map((e) => e.node);
    const pts = nodes.flatMap((n) => cableWorldPoints(n, h));
    return {
      summary: `Edit ${nodes.length} cables: ${changed.slice(0, 8).join('; ')}${changed.length > 8 ? `; … (${changed.length} changes)` : ''}`,
      ghost: cableGhost(pts, nodes[0]?.rotation ?? 0),
      select: nodes[0],
      result: { ids: items.map((e) => e.id), cables: nodes.map((n, k) => ({ id: items[k].id, ...n.params })), changed },
    };
  },
  addPathNodes(a, T) {
    const { node, id } = findOfType(T, a, 'cable');
    const h = T.scene.world?.h ?? this.ed?.ctx?.scene?.world?.h ?? 0.25;
    const ptsIn = a.nodes ?? a.points;
    const r = addPathNodesToCable(node, ptsIn, { strand: a.strand, hooks: a.hooks }, h);
    resolveCableSources(T.scene, h);
    const pts = cableWorldPoints(node, h);
    return {
      summary: `Cable${node.params.name ? ` “${node.params.name}”` : ''}: added ${r.added} point${r.added === 1 ? '' : 's'} to strand ${r.strand + 1} (now ${r.path} points, ${pts.length} in the cable)`,
      ghost: cableGhost(pts, node.rotation ?? 0),
      select: node,
      result: { id, ...r },
    };
  },
  addHook(a, T) {
    const { node, id } = findOfType(T, a, 'cable');
    const h = T.scene.world?.h ?? this.ed?.ctx?.scene?.world?.h ?? 0.25;
    const r = addCableHook(node, a, h);
    const hk = r.hook;
    const what = hk.type === 'load' ? `load hook ${hk.load} kg` : hk.type === 'object' ? `object hook (${hk.object})` : hk.type === 'free' ? 'free point' : `anchor hook${hk.strength ? ` (${hk.strength} N)` : ''}`;
    return {
      summary: `Cable${node.params.name ? ` “${node.params.name}”` : ''}: ${what} at strand ${r.strand + 1} path node ${r.index}`,
      ghost: cableGhost(cableWorldPoints(node, h), node.rotation ?? 0),
      select: node,
      result: { id, ...r },
    };
  },
  removeHook(a, T) {
    const { node, id } = findOfType(T, a, 'cable');
    const h = T.scene.world?.h ?? this.ed?.ctx?.scene?.world?.h ?? 0.25;
    const r = removeCableHook(node, a, h);
    return {
      summary: `Cable${node.params.name ? ` “${node.params.name}”` : ''}: removed the ${r.removed.type} hook at strand ${r.strand + 1} path node ${r.index} (a plain anchor again)`,
      ghost: cableGhost(cableWorldPoints(node, h), node.rotation ?? 0),
      select: node,
      result: { id, ...r },
    };
  },
  addStrand(a, T) {
    const { node, id } = findOfType(T, a, 'cable');
    const h = T.scene.world?.h ?? this.ed?.ctx?.scene?.world?.h ?? 0.25;
    const spec = {};
    if (Array.isArray(a.strands)) spec.strands = a.strands;
    else {
      if (a.points || a.nodes || a.path) {
        spec.points = a.points ?? a.nodes ?? a.path;
        if (a.hooks) spec.hooks = a.hooks;
      }
      if (a.strand && typeof a.strand === 'object') Object.assign(spec, a.strand);
    }
    for (const k of ['strandName', 'rename', 'kind', 'diameter', 'width', 'profile', 'material', 'slack', 'colour', 'insert']) if (a[k] !== undefined) spec[k] = a[k];
    // `name` finds the cable when no id is given; otherwise it names the new strand
    if (a.id !== undefined && a.name !== undefined) spec.strandName = a.name;
    else if (a.strandName !== undefined) spec.strandName = a.strandName;
    const r = addStrandToCable(node, spec, {}, h);
    resolveCableSources(T.scene, h);
    const pts = cableWorldPoints(node, h);
    return {
      summary: `Cable${node.params.name ? ` “${node.params.name}”` : ''}: added strand ${r.strand + 1} (${r.path ?? r.added} points; ${r.strands ?? r.strandsCount} strands now)`,
      ghost: cableGhost(pts, node.rotation ?? 0),
      select: node,
      result: { id, ...r },
    };
  },
  removeStrand(a, T) {
    const { node, id } = findOfType(T, a, 'cable');
    const h = T.scene.world?.h ?? this.ed?.ctx?.scene?.world?.h ?? 0.25;
    const r = removeStrandFromCable(node, a.strand ?? a.index ?? a.id2, h);
    resolveCableSources(T.scene, h);
    const pts = cableWorldPoints(node, h);
    return {
      summary: `Cable${node.params.name ? ` “${node.params.name}”` : ''}: removed strand ${r.strand + 1} (${r.strands} strands left)`,
      ghost: cableGhost(pts, node.rotation ?? 0),
      select: node,
      result: { id, ...r },
    };
  },
  splitCable(a, T) {
    const { node } = findOfType(T, a, 'cable');
    const h = T.scene.world?.h ?? this.ed?.ctx?.scene?.world?.h ?? 0.25;
    const r = splitCableNode(node, { at: a.at, keepBundle: a.keepBundle });
    const S = T.scene;
    const arr = (S.objects ??= []);
    const at = arr.indexOf(node);
    if (at < 0) throw new Error('Split works on a cable of the scene’s top-level objects.');
    if (r.keepOriginal) arr.push(...r.nodes);
    else arr.splice(at, 1, ...r.nodes);
    const ids = r.nodes.map((n) => (typeof this.entries === 'function' ? this.entries(S).findIndex((e) => e.node === n) : arr.indexOf(n)));
    const pts = r.nodes.flatMap((n) => cableWorldPoints(n, h));
    return {
      summary: `Split cable${node.params.name ? ` “${node.params.name}”` : ''} into ${r.nodes.length} cables (${r.split === 'strands' ? 'one per strand' : `at path node ${a.at}`})${r.keepOriginal ? '; the original bundle is kept' : ''}`,
      ghost: cableGhost(pts, r.nodes[0]?.rotation ?? 0),
      select: r.nodes[0],
      result: { ids, split: r.split, keepBundle: r.keepOriginal, cables: r.nodes.map((n, k) => ({ id: ids[k], name: n.params.name, kind: n.params.kind, strands: n.cable.strands.length, points: n.cable.strands[0].path.length })) },
    };
  },
  importBlenderCables(a, T) {
    const h = T.scene.world?.h ?? this.ed?.ctx?.scene?.world?.h ?? 0.25;
    const list = blenderImportArgs(a);
    const nodes = list.map((spec) => createCableNode(spec, h));
    const S = T.scene;
    (S.objects ??= []).push(...nodes);
    const ids = nodes.map((n) => (typeof this.entries === 'function' ? this.entries(S).findIndex((e) => e.node === n) : S.objects.indexOf(n)));
    const pts = nodes.flatMap((n) => cableWorldPoints(n, h));
    return {
      summary: `Imported ${nodes.length} cable${nodes.length === 1 ? '' : 's'} from Blender: ${nodes.map((n) => `${n.params.name} (${n.params.kind}, ${n.cable.strands.length} strand${n.cable.strands.length === 1 ? '' : 's'})`).join(', ')}`,
      ghost: nodes.length ? cableGhost(pts, nodes[0].rotation ?? 0) : null,
      select: nodes[0],
      result: { ids, cables: nodes.map((n, k) => ({ id: ids[k], name: n.params.name, kind: n.params.kind, strands: n.cable.strands.length, points: n.cable.strands.reduce((q, st) => q + st.path.length, 0) })) },
    };
  },
  /* ---------------- WP-CABLES3: curves, cables from curves and edges, hanging, attach, hooks anywhere ---------------- */
  addCurve(a, T) {
    const h = T.scene.world?.h ?? this.ed?.ctx?.scene?.world?.h ?? 0.25;
    const pts = (Array.isArray(a.points) ? a.points : []).filter((p) => Array.isArray(p) && p.length >= 3 && p.slice(0, 3).every((v) => Number.isFinite(+v))).map((p) => p.slice(0, 3).map(Number));
    if (pts.length < 2) throw new Error('addCurve needs points: at least two [x, y, z] world points (its control points).');
    const type = a.type ?? 'bezier';
    if (!CURVE_TYPES.includes(type)) throw new Error(`type must be one of ${CURVE_TYPES.join(', ')}.`);
    const o = { type: 'curve', params: { ...defaultParams('curve'), curveType: type, closed: !!a.closed, ...(a.name ? { name: String(a.name).slice(0, 120) } : {}) }, x: r2(pts[0][0]), z: r2(pts[0][2]), y: r2(pts[0][1] - h), rotation: 0, ignite: false };
    o.curve = normalizeCurve({ type, points: pts.map((p) => worldToObject(o, p, h)) });
    const S = T.scene;
    (S.objects ??= []).push(o);
    const id = typeof this.entries === 'function' ? this.entries(S).findIndex((e) => e.node === o) : S.objects.length - 1;
    return {
      summary: `Add a ${type} curve${o.params.name !== 'Curve' ? ` “${o.params.name}”` : ''} of ${pts.length} control points${o.params.closed ? ', closed' : ''}`,
      ghost: cableGhost(pts, 0),
      select: o,
      result: { id, curve: { ...o.params, points: pts.length } },
    };
  },
  editCurve(a, T) {
    const { node, id } = findOfType(T, a, 'curve');
    const h = T.scene.world?.h ?? this.ed?.ctx?.scene?.world?.h ?? 0.25;
    const changed = [];
    if (a.rename !== undefined) (node.params.name = String(a.rename).slice(0, 120)), changed.push(`name → ${node.params.name}`);
    if (a.type !== undefined) {
      if (!CURVE_TYPES.includes(a.type)) throw new Error(`type must be one of ${CURVE_TYPES.join(', ')}.`);
      node.params.curveType = a.type;
      changed.push(`type → ${a.type}`);
    }
    if (a.closed !== undefined) (node.params.closed = !!a.closed), changed.push(`closed → ${!!a.closed}`);
    const C = curveOfNode(node);
    if (Array.isArray(a.points)) {
      const pts = a.points.filter((p) => Array.isArray(p) && p.length >= 3).map((p) => worldToObject(node, p.slice(0, 3).map(Number), h));
      if (pts.length < 2) throw new Error('points: at least two [x, y, z] world points.');
      C.points = pts;
      changed.push(`${pts.length} points`);
    }
    if (a.move) {
      const i = Number(a.move.index);
      if (!C.points[i]) throw new Error(`No control point ${a.move.index} (the curve has ${C.points.length}: 0 to ${C.points.length - 1}).`);
      if (!Array.isArray(a.move.to) || a.move.to.length < 3) throw new Error('move.to: [x, y, z] world point.');
      C.points[i] = worldToObject(node, a.move.to.slice(0, 3).map(Number), h);
      changed.push(`point ${i} moved`);
    }
    if (!changed.length) throw new Error('Nothing to change: give rename, type, closed, points or move { index, to }.');
    node.curve = normalizeCurve({ ...C, closed: undefined });
    // (the cables on it follow it)
    const moved = resolveCableSources(T.scene, h);
    return { summary: `Curve${node.params.name ? ` “${node.params.name}”` : ''}: ${changed.join(', ')}${moved ? `; ${moved} cable${moved === 1 ? '' : 's'} on it followed` : ''}`, select: node, result: { id, curve: { ...node.params, points: node.curve.points.length }, cablesFollowed: moved } };
  },
  addCableFromCurve(a, T) {
    const h = T.scene.world?.h ?? this.ed?.ctx?.scene?.world?.h ?? 0.25;
    const S = T.scene;
    const node = cableFromCurve(S, a, h);
    (S.objects ??= []).push(node);
    resolveCableSources(S, h);
    return planResult(this, S, node, h, `Add a cable on curve ${a.curve}${a.to ? ` to curve ${a.to.curve ?? a.to.object}` : ` from t ${a.t0 ?? 0} to ${a.t1 ?? 1}`}: ${node.cable.strands[0].path.length} nodes on it (it follows the curve)`);
  },
  addCableFromEdges(a, T) {
    const h = T.scene.world?.h ?? this.ed?.ctx?.scene?.world?.h ?? 0.25;
    const S = T.scene;
    let pts = a.points, closed = !!a.closed;
    if (!Array.isArray(pts)) {
      const target = findSceneObject(S, a.object);
      if (!target) throw new Error('Give object (its id or name) and edge (an edge index of edgesOf: its own edges or its box), or points (the vertices in order).');
      const E = edgesFromSegments(edgesOf(target, h));
      const chain = edgeChain(E, Number(a.edge ?? 0), a.mode ?? 'chain');
      if (!chain) throw new Error(`No edge ${a.edge} on that object (it has ${E.edges.length}).`);
      pts = chain.points;
      closed = false;
    }
    const node = cableFromEdgePoints(S, a.object ?? null, pts, { ...a, closed }, h);
    (S.objects ??= []).push(node);
    resolveCableSources(S, h);
    return planResult(this, S, node, h, `Add a cable along ${node.cable.strands[0].path.length} edge vertices${a.object != null ? ` of object ${a.object} (it follows it)` : ''}, pinned at each`);
  },
  addHangingCable(a, T) {
    const h = T.scene.world?.h ?? this.ed?.ctx?.scene?.world?.h ?? 0.25;
    const S = T.scene;
    const node = createHangingCable(S, a, h);
    (S.objects ??= []).push(node);
    resolveCableSources(S, h);
    const n = (a.anchors ?? a.points ?? []).length;
    return planResult(this, S, node, h, n === 1 ? `Add a cable hanging from one anchor${a.length ? `, ${a.length} m long${a.coil ? ', the rest coiled at its foot' : ''}` : ''}` : `Add a cable hanging between ${n} anchors in its catenary`);
  },
  attachCable(a, T) {
    const { node, id } = findOfType(T, a, 'cable');
    const h = T.scene.world?.h ?? this.ed?.ctx?.scene?.world?.h ?? 0.25;
    const op = a.op ?? 'attach';
    let r, what;
    if (op === 'attach') (r = attachCablePoint(node, T.scene, a, h)), (what = `node ${r.index} attached to object ${r.object}${r.part ? `, its part ${r.part}` : ''} (it follows it, in Play too)`);
    else if (op === 'detach') (r = detachCablePoint(node, a, h)), (what = `node ${r.index} let go of its object`);
    else if (op === 'segment' || op === 'unsegment') (r = setCableSegment(node, { ...a, on: op === 'segment' }, h)), (what = `the stretch from node ${r.from} to ${r.to} ${r.on ? 'held along what it lies on' : 'let go'}`);
    else if (op === 'hang' || op === 'unhang') (r = setCableHang(node, { strand: a.strand, hang: op === 'unhang' ? false : { slack: a.hangSlack, length: a.length, coil: a.coil } })), (what = r.hang ? 'hanging in its catenary' : 'laid straight');
    else throw new Error('op: attach, detach, segment, unsegment, hang or unhang.');
    resolveCableSources(T.scene, h);
    return { summary: `Cable${node.params.name ? ` “${node.params.name}”` : ''}: ${what}`, ghost: cableGhost(cableWorldPoints(node, h), node.rotation ?? 0), select: node, result: { id, ...r } };
  },
  setCableHook(a, T) {
    const { node, id } = findOfType(T, a, 'cable');
    const h = T.scene.world?.h ?? this.ed?.ctx?.scene?.world?.h ?? 0.25;
    const op = a.op ?? 'add';
    let r, what;
    if (op === 'add') (r = insertCableHook(node, a, h)), (what = `a ${r.hook.type} hook at node ${r.index}${r.added ? ' (put in there)' : ''}`);
    else if (op === 'remove') (r = removeCableHookAt(node, a, h)), (what = `the hook at node ${r.index} taken off (${r.removed === 'node' ? 'its node with it' : r.removed === 'free' ? 'it hangs free' : 'a plain anchor'})`);
    else throw new Error('op: add or remove.');
    resolveCableSources(T.scene, h);
    return { summary: `Cable${node.params.name ? ` “${node.params.name}”` : ''}: ${what}`, ghost: cableGhost(cableWorldPoints(node, h), node.rotation ?? 0), select: node, result: { id, ...r } };
  },
  addLight(a, T) {
    if (num(a.x) === undefined || num(a.z) === undefined) throw new Error('addLight needs x and z (metres).');
    const { P, bad } = lightParams(a);
    const o = { type: 'light', params: P, x: r2(a.x), z: r2(a.z), rotation: num(a.rotation) ?? 0, ignite: false, keys: [] };
    if (num(a.y) !== undefined) o.y = r2(a.y);
    const S = T.scene;
    S.objects.push(o);
    const id = S.objects.length - 1;
    return {
      summary: `Add a light${P.name ? ` “${P.name}”` : ''} (${P.kind}) at ${o.x}, ${o.z}${P.kind === 'directional' ? `, aim ${P.pan}° / ${P.tilt}° down, cone ${P.cone}°` : ''}: colour ${P.colour}, strength ${P.intensity}, reach ${P.range} m${bad.length ? ` (not taken: ${bad.join(', ')})` : ''}`,
      ghost: { box: [o.x, this.groundY(o.x, o.z) + P.height / 2, o.z, 0.6, P.height, 0.6], turn: 0 },
      select: o,
      result: { id, light: { ...P } },
    };
  },
  editLight(a, T) {
    const { node, id } = findOfType(T, a, 'light');
    const P = node.params ?? (node.params = {});
    const changed = [];
    const fields = ['name', 'kind', 'colour', 'intensity', 'range', 'when', 'from', 'to', 'season', 'castShadow', 'cone', 'pan', 'tilt', 'height'];
    for (const k of fields) {
      if (k === 'name' && a.rename !== undefined) {
        changed.push(`name ${JSON.stringify(P.name)} → ${JSON.stringify(a.rename)}`);
        P.name = a.rename;
        continue;
      }
      if (a[k] === undefined) continue;
      if (k === 'kind' && !['omni', 'directional'].includes(a[k])) throw new Error('kind must be omni or directional.');
      if (k === 'when' && typeof a[k] !== 'object' && !LIGHT_WHEN.includes(a[k])) throw new Error(`when must be one of ${LIGHT_WHEN.join(', ')} or a schedule object.`);
      if (k === 'when' && typeof a[k] === 'object') P[k] = normalizeWhen(a[k]);
      if (k === 'season' && !LIGHT_SEASONS.includes(a[k])) throw new Error(`season must be one of ${LIGHT_SEASONS.join(', ')}.`);
      if (k === 'colour' && !HEX.test(String(a[k]))) throw new Error('colour must be #rrggbb.');
      const was = P[k];
      P[k] = a[k];
      changed.push(`${k} ${JSON.stringify(was)} → ${JSON.stringify(a[k])}`);
    }
    if (!changed.length) throw new Error('Nothing to change: give name, kind, colour, intensity, range, when, from, to, season, castShadow, cone, pan, tilt or height.');
    return { summary: `Light ${id}${P.name ? ` “${P.name}”` : ''}: ${changed.join(', ')}`, select: node, result: { id } };
  },
  keyLight(a, T) {
    const { node, id } = findOfType(T, a, 'light');
    const op = a.op ?? 'addKey';
    if (op === 'clearKeys') {
      node.keys = [];
      return { summary: `Light ${id}: all keys removed (${node.params?.name ?? 'Light'} keeps its parameters).`, select: node, result: { id, keys: [] } };
    }
    const t = Math.max(0, num(a.t) ?? 0);
    if (op === 'removeKey') {
      const before = lightKeys(node).length;
      node.keys = removeLightKey(node, t);
      if (lightKeys(node).length === before) throw new Error(`No key of light ${id} at ${t} s.`);
      return { summary: `Light ${id}: key at ${r2(t)} s removed (${node.keys.length} left).`, select: node, result: { id, keys: node.keys } };
    }
    if (op !== 'addKey') throw new Error('op: addKey, removeKey or clearKeys.');
    const patch = {};
    for (const k of ['intensity', 'range', 'cone', 'pan', 'tilt', 'colour', 'ease']) if (a[k] !== undefined) patch[k] = a[k];
    if (patch.colour !== undefined && !HEX.test(String(patch.colour))) throw new Error('colour must be #rrggbb.');
    node.keys = addLightKey(node, t, patch);
    const key = lightKeys(node).find((q) => Math.abs(q.t - t) <= 0.051);
    return { summary: `Light ${id}${node.params?.name ? ` “${node.params.name}”` : ''} keyed at ${r2(t)} s: ${key ? keyLine(key) : ''}`, select: node, result: { id, key, keys: node.keys } };
  },
  keyCamera(a, T) {
    const { node, id } = findOfType(T, a, 'camera');
    const op = a.op ?? 'addKey';
    if (op === 'clearKeys') {
      node.keys = [];
      return { summary: `Camera ${id}: all keys removed.`, select: node, result: { id, keys: [] } };
    }
    const t = Math.max(0, num(a.t) ?? 0);
    if (op === 'removeKey') {
      const before = (node.keys ?? []).length;
      node.keys = (node.keys ?? []).filter((k) => Math.abs(k.t - t) > 0.05);
      if (node.keys.length === before) throw new Error(`No key of camera ${id} at ${t} s.`);
      return { summary: `Camera ${id}: key at ${r2(t)} s removed (${node.keys.length} left).`, select: node, result: { id, keys: node.keys } };
    }
    if (op !== 'addKey') throw new Error('op: addKey, removeKey or clearKeys.');
    const P = node.params ?? {};
    const origin = [num(node.x) ?? 0, num(node.y) ?? 0, num(node.z) ?? 0];
    // (keys are relative to where the camera stands: camera.js, cinema/rig.js)
    const rel = (v, d) => (Array.isArray(v) && v.length === 3 ? v.map((x, i) => r2((num(x) ?? d[i]) - (a.world === false ? 0 : origin[i]))) : d);
    const pos = Array.isArray(a.pos) ? rel(a.pos, origin) : Array.isArray(a.offset) ? a.offset.map((v) => r2(num(v) ?? 0)) : [0, 0, 0];
    const target = Array.isArray(a.target) ? rel(a.target, origin) : Array.isArray(a.look) ? a.look.map((v) => r2(num(v) ?? 0)) : [0, 0, 10];
    const key = { t: r2(t), pos, target, focal: num(a.focal) ?? P.focal ?? 35, ease: a.ease ?? 'easeInOut' };
    if (num(a.fstop) !== undefined) key.fstop = num(a.fstop);
    if (num(a.focus) !== undefined) key.focus = num(a.focus);
    if (num(a.roll) !== undefined) key.roll = num(a.roll);
    node.keys = setKey(node.keys ?? [], key);
    P.move = 'keys';
    return { summary: `Camera ${id}${P.name ? ` “${P.name}”` : ''} keyed at ${r2(t)} s: at ${pos.join(', ')} (relative), looking at ${target.join(', ')}${key.focal ? `, ${key.focal} mm` : ''}; its move is now “keys”`, select: node, result: { id, key, keys: node.keys } };
  },

  /* ---------------- VFX (library) ---------------- */
  setVfx(a, T) {
    const lib = T.lib;
    lib.items ??= {};
    const op = a.op ?? 'update';
    const find = () => {
      const key = String(a.effect ?? a.name ?? '');
      const byId = lib.items[key];
      if (byId) return { key, def: byId };
      const hit = Object.entries(lib.items).find(([, d]) => d.name.toLowerCase() === key.toLowerCase() || d.name.toLowerCase().includes(key.toLowerCase()));
      if (!hit) throw new Error(`No VFX effect "${key}" (listVfx lists them; make one with op create).`);
      return { key: hit[0], def: hit[1] };
    };
    if (op === 'create') {
      const preset = VFX_PRESETS[a.preset] ? a.preset : 'fire';
      let d = createVfx(preset, a.name);
      if (!a.name) d = normalizeVfx({ ...d, name: `${d.name} ${Object.keys(lib.items).length + 1}` });
      if (a.params && typeof a.params === 'object') d = normalizeVfx({ ...d, params: { ...d.params, ...a.params } });
      d = stageParts(d, a, []);
      let key = d.id;
      let n = 1;
      while (lib.items[key]) key = `${d.id}-${++n}`;
      d.id = key;
      lib.items[key] = d;
      return { summary: `VFX effect “${d.name}” made from the ${preset} preset (${key}): ${a.params ? 'with your settings' : 'preset settings'}`, result: { effect: key, def: d } };
    }
    if (op === 'remove') {
      const { key, def } = find();
      delete lib.items[key];
      return { summary: `VFX effect “${def.name}” (${key}) removed`, result: { effect: key } };
    }
    if (op === 'set') {
      const { key, def } = find();
      const d = normalizeVfx({ ...def, ...(a.def ?? {}), id: key }, 0);
      lib.items[key] = d;
      return { summary: `VFX effect “${d.name}” set whole (${d.keys.length} keys)`, result: { effect: key, def: d } };
    }
    if (op === 'update') {
      const { key, def } = find();
      let d = { ...def, params: { ...(def.params ?? {}) } };
      if (a.rename !== undefined) d.name = a.rename;
      if (a.preset !== undefined) {
        if (!VFX_PRESETS[a.preset]) throw new Error(`No preset "${a.preset}": ${Object.keys(VFX_PRESETS).join(', ')}.`);
        d.preset = a.preset;
      }
      const changed = [];
      if (a.params && typeof a.params === 'object') {
        for (const [k, v] of Object.entries(a.params)) {
          if (!VFX_PARAM_KEYS.includes(k)) throw new Error(`No VFX parameter "${k}": ${VFX_PARAM_KEYS.join(', ')}.`);
          changed.push(`${k} ${JSON.stringify(d.params[k])} → ${JSON.stringify(v)}`);
          d.params[k] = v;
        }
      }
      d = stageParts(normalizeVfx(d, 0), a, changed);
      d.id = key;
      lib.items[key] = d;
      return { summary: `VFX effect “${d.name}” (${key})${a.rename !== undefined ? ` renamed` : ''}${changed.length ? `: ${changed.join(', ')}` : ''}`, result: { effect: key, def: d } };
    }
    throw new Error('op: create, update, remove or set.');
  },
  keyVfx(a, T) {
    const lib = T.lib;
    lib.items ??= {};
    const key = String(a.effect ?? '');
    const hit = lib.items[key] ? [key, lib.items[key]] : Object.entries(lib.items).find(([, d]) => d.name.toLowerCase() === key.toLowerCase() || d.name.toLowerCase().includes(key.toLowerCase()));
    if (!hit) throw new Error(`No VFX effect "${key}" (listVfx lists them).`);
    const [id, def] = hit;
    const op = a.op ?? 'addKey';
    if (op === 'clearKeys') {
      def.keys = [];
      return { summary: `VFX “${def.name}” (${id}): all keys removed`, result: { effect: id, keys: [] } };
    }
    const t = Math.max(0, num(a.t) ?? 0);
    if (op === 'removeKey') {
      const before = (def.keys ?? []).length;
      def.keys = removeVfxKey(def, t);
      if (def.keys.length === before) throw new Error(`No key of VFX effect "${def.name}" at ${t} s.`);
      return { summary: `VFX “${def.name}” (${id}): key at ${r2(t)} s removed (${def.keys.length} left)`, result: { effect: id, keys: def.keys } };
    }
    if (op !== 'addKey') throw new Error('op: addKey, removeKey or clearKeys.');
    const patch = { ...(a.params ?? {}) };
    for (const k of VFX_PARAM_KEYS) if (a[k] !== undefined) patch[k] = a[k];
    for (const k of Object.keys(patch)) if (!VFX_PARAM_KEYS.includes(k)) throw new Error(`No VFX parameter "${k}": ${VFX_PARAM_KEYS.join(', ')}.`);
    if (a.ease !== undefined) patch.ease = a.ease;
    if (a.trail !== undefined) {
      if (!def.trail) throw new Error(`VFX effect "${def.name}" has no light trail (setVfx with trail first).`);
      for (const k of Object.keys(a.trail ?? {})) if (!TRAIL_KEYED.includes(k)) throw new Error(`A key's trail holds ${TRAIL_KEYED.join(', ')}; not "${k}".`);
      patch.trail = a.trail;
    }
    def.keys = addVfxKey(def, t, patch);
    const k = def.keys.find((q) => Math.abs(q.t - t) <= 0.051);
    const vals = (k ? VFX_PARAM_KEYS.filter((f) => k[f] !== undefined).map((f) => `${f} ${typeof k[f] === 'number' ? r2(k[f]) : k[f]}`).join(', ') : '') + (k?.trail ? `; trail ${Object.entries(k.trail).map(([f, v]) => `${f} ${typeof v === 'number' ? r2(v) : v}`).join(', ')}` : '');
    return { summary: `VFX “${def.name}” (${id}) keyed at ${r2(t)} s: ${vals}`, result: { effect: id, key: k, keys: def.keys } };
  },
};
