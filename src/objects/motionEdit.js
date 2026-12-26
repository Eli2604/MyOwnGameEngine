/**
 * How an object of the library moves, set on its entry (📦 Objects › Physics › Motion; the assistant's
 * rigObject and setObjectWind, editor/assistantGenerate.js): a skeleton fitted to it (objects/rigFit.js:
 * a camel that walks as a horse does) or its sway in the wind (objects/wind.js: a palm's trunk and
 * leaves). Read from its mesh as the world places it (render/importedModels.js). In a browser.
 */
import { normalizeEntry } from '../models/modelLibrary.js';
import { loadImportedModel } from '../render/importedModels.js';
import { fitQuadruped, fitOctopus, rigWeights, rigSummary, turnY, describeRig } from './rigFit.js';
import { meshesWind, normalizeWind, WIND_MODES } from './wind.js';
import { normalizePhys, normalizeKind, partWindOf, movesByParts } from './partPhysics.js';
import { motionFields } from './motionMap.js';
import { fitHuman, toHumanFrame, personHeight, normalizeHuman } from './humanFit.js';

/** Its meshes as the world places them: [{ wp (xyz, one frame), uv, map, colors, tint, name }]. */
async function placedMeshes(id) {
  const THREE = await import('three');
  const g = await loadImportedModel(id);
  g.updateMatrixWorld(true);
  const out = [];
  const v = new THREE.Vector3();
  g.traverse((m) => {
    if (!m.isMesh) return;
    const geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry;
    const p = geo.getAttribute('position');
    const wp = new Float32Array(p.count * 3);
    for (let k = 0; k < p.count; k++) v.fromBufferAttribute(p, k).applyMatrix4(m.matrixWorld).toArray(wp, k * 3);
    const b = m.material;
    out.push({ wp, uv: geo.getAttribute('uv'), map: b?.map, colors: b?.vertexColors ? geo.getAttribute('color') : null, tint: b?.color && !b.map ? [b.color.r * 255, b.color.g * 255, b.color.b * 255] : null, name: b?.name ?? '' });
  });
  if (!out.length) throw new Error('It has no mesh to read.');
  return out;
}

/** Its vertices as the world places them, all its meshes' in one xyz array (FEAT-7: the assistant's rigModel). */
export async function objectPositions(id) {
  const list = await placedMeshes(id);
  const pos = new Float32Array(list.reduce((s, x) => s + x.wp.length, 0));
  let k = 0;
  for (const x of list) pos.set(x.wp, k), (k += x.wp.length);
  return pos;
}

/**
 * Fit a four-legged skeleton to it and keep it on its entry. o: { forward ('+x' | '-x' | '+z' | '-z':
 * where its head is; else found), like ('horse' …: how it moves), height (m: its size as an animal),
 * kind ('octopus': an octopus's instead, its arms in chains: objects/rigFit.js fitOctopus; arms, segs; 'human': a person's,
 * the operator's bones: objects/humanFit.js fitHuman; photo: the pose of the picture it was made from, objects/photoPose.js,
 * else the one kept on its rig) }.
 * → { entry, rig, summary }.
 */
export async function rigObject(store, id, o = {}) {
  const E = await store.get(id);
  if (!E) throw new Error(`No object ${id} in the library.`);
  const list = await placedMeshes(id);
  const n = list.reduce((s, x) => s + x.wp.length, 0);
  const pos = new Float32Array(n);
  let k = 0;
  for (const x of list) pos.set(x.wp, k), (k += x.wp.length);
  const pct = (v) => `${Math.round(v * 100)} %`;
  if (o.kind === 'human') {
    const kept = normalizeHuman(E.rig);
    const photo = o.photo ?? kept?.photo ?? null;
    const rig = fitHuman(pos, { forward: o.forward || undefined, height: o.height > 0 ? o.height : personHeight(pos), photo });
    const share = rigSummary(rigWeights(toHumanFrame(pos, rig), rig), rig);
    // (the entry kept whole: motionFields gives only its motion fields)
    const entry = await store.save(normalizeEntry({ ...E, ...motionFields(E, { rig, model: 'humanoid', kind: 'creature' }), rig }));
    return { entry, rig, share, summary: `${E.name}: ${describeRig(rig)}; looking towards ${rig.forward}; its vertices go with its head ${pct(share.head)}, trunk ${pct(share.trunk)}, arms ${pct(share.arms)}, legs ${pct(share.legs)}. In the Rig: its clips (walk, run, crouch…), its joints as handles to fix the fit.` };
  }
  if (o.kind === 'octopus') {
    const rig = fitOctopus(pos, o);
    const share = rigSummary(rigWeights(turnY(pos, rig.yaw).map((v) => v * rig.scale), rig), rig);
    const entry = await store.save(normalizeEntry({ ...E, ...motionFields(E, { rig, model: 'creature', kind: 'creature' }), rig }));
    return { entry, rig, share, summary: `${E.name}: ${describeRig(rig)}; looking towards ${rig.forward}; its vertices go with its arms ${pct(share.arms)}, head ${pct(share.head)}, mantle ${pct(share.mantle)}. In the Rig: its moves and its 🦴 Keys (each arm dragged by its tip).` };
  }
  if (o.kind === 'pivots') {
    const B = await placedMeshes(id);
    const bounds = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
    for (const mesh of B) for (let k = 0; k < mesh.wp.length; k += 3) for (let a = 0; a < 3; a++) {
      bounds.min[a] = Math.min(bounds.min[a], mesh.wp[k + a]);
      bounds.max[a] = Math.max(bounds.max[a], mesh.wp[k + a]);
    }
    const body = [(bounds.min[0] + bounds.max[0]) / 2, bounds.min[1], (bounds.min[2] + bounds.max[2]) / 2];
    const pivots = [];
    const roles = o.roles ?? E.parts?.map((p) => ({ role: p.phys?.role ?? p.name.replace(/^object \/ /, ''), parts: [p.name] }));
    for (const [k, item] of (roles ?? []).entries()) {
      const role = typeof item === 'string' ? item : item.role;
      if (!role || role === 'body') continue;
      const matching = typeof item === 'string' ? null : item.parts;
      // (a hoist, a spreader, a lift, a piston: it slides up and down, objects/rigFit.js joint 'slide')
      const slides = /hoist|spreader|lift|piston|slide/i.test(role);
      const pivotRole = ['rudder', 'wheel', 'capstan', 'yard', 'gaff', 'gun', 'hinge', 'hoist'].includes(role) ? role : slides ? 'hoist' : role.includes('wheel') ? 'wheel' : role.includes('door') || role.includes('hatch') ? 'hinge' : 'other';
      const mesh = matching?.[0] ? B.find((x) => x.name?.replace(/^object \/ /, '').toLowerCase().includes(String(matching[0]).replace(/^object \/ /, '').toLowerCase())) : null;
      let at = body;
      if (mesh?.wp?.length) {
        at = [0, 0, 0];
        for (let i = 0; i < mesh.wp.length; i += 3) { at[0] += mesh.wp[i]; at[1] += mesh.wp[i + 1]; at[2] += mesh.wp[i + 2]; }
        at = at.map((v) => v / (mesh.wp.length / 3));
      }
      if (pivotRole === 'hoist') pivots.push({ name: `${pivotRole}${k + 1}`, label: role, role: pivotRole, joint: 'slide', parent: 'body', at, axis: [0, 1, 0], min: -Math.max(0, at[1] - bounds.min[1]), max: Math.max(0, bounds.max[1] - at[1]), parts: matching ?? [] });
      else pivots.push({ name: `${pivotRole}${k + 1}`, label: role, role: pivotRole, parent: 'body', at, axis: pivotRole === 'hinge' ? [0, 1, 0] : [0, 0, 1], min: -Math.PI, max: Math.PI, parts: matching ?? [] });
    }
    if (!pivots.length) throw new Error('No moving parts were found. Add named regions such as wheel, door, rudder or gun, or split those parts in the outliner.');
    const rig = { kind: 'pivots', like: o.like ?? 'vehicle', forward: '+z', yaw: 0, scale: 1, height: Math.max(0.1, bounds.max[1] - bounds.min[1]), length: Math.max(0.1, bounds.max[2] - bounds.min[2]), width: Math.max(0.1, bounds.max[0] - bounds.min[0]), body, pivots };
    const F = motionFields(E, { rig, model: 'creature' });
    const entry = await store.save(normalizeEntry({ ...E, ...F, parts: E.parts, rig }));
    return { entry, rig, share: { body: 1, moving: pivots.length }, summary: `${E.name}: rigged by ${pivots.length} moving part${pivots.length === 1 ? '' : 's'} (${pivots.map((q) => q.label).join(', ')}). Its skeleton and pivots are ready in the Rig.` };
  }
  const rig = fitQuadruped(pos, o);
  const share = rigSummary(rigWeights(turnY(pos, rig.yaw).map((v) => v * rig.scale), rig));
  const entry = await store.save(normalizeEntry({ ...E, ...motionFields(E, { rig, model: 'quadruped' }), rig }));
  return {
    entry,
    rig,
    share,
    summary: `${E.name}: rigged as a four-legged animal (moves as a ${rig.like}): its head towards ${rig.forward}, ${rig.height.toFixed(2)} m high, ${rig.length.toFixed(2)} m long, shoulder ${rig.shoulder.toFixed(2)} m; its vertices go with its legs ${pct(share.legs)}, body ${pct(share.body)}, neck ${pct(share.neck)}, head ${pct(share.head)}, tail ${pct(share.tail)}. Placed, it is an animal with it as its body.`,
  };
}

/** Its rig taken off (a still object again). → its entry. */
export async function unrigObject(store, id) {
  const E = await store.get(id);
  if (!E) throw new Error(`No object ${id} in the library.`);
  const { rig: _r, motion: _m, ...rest } = E;
  return store.save(normalizeEntry(rest));
}

/**
 * How it sways in the wind (objects/wind.js), kept on its entry: wind { leaves ('colour' | 'height' |
 * 'parts' | 'none'), strength, leafFrom }, parts { name: a role ('trunk', 'leaves', 'glass'…) | 'none' |
 * { role, wind, stiffness, hit } } (its parts' physics: objects/partPhysics.js), kind (a plant, a vehicle…).
 * → { entry, summary }.
 */
export async function setObjectWind(store, id, wind, parts = null, kind = null) {
  const E = await store.get(id);
  if (!E) throw new Error(`No object ${id} in the library.`);
  let P = E.parts;
  if (parts) {
    const names = E.parts.map((p) => p.name);
    for (const w of Object.keys(parts)) if (!names.some((nm) => nm === w || nm.toLowerCase() === w.toLowerCase())) throw new Error(`No part "${w}" (its parts: ${names.join(', ')}).`);
    P = E.parts.map((p) => {
      const k = Object.keys(parts).find((w) => w === p.name || w.toLowerCase() === p.name.toLowerCase());
      if (!k) return p;
      const { wind: _w, phys: _p, ...rest } = p;
      const v = parts[k];
      if (v === 'none' || v == null) return rest;
      const phys = normalizePhys(typeof v === 'string' ? { role: v } : v);
      return phys ? { ...rest, phys } : rest;
    });
  }
  // (wind undefined: as it was; null or 'none': still as a whole, its parts as they are)
  const W = wind === undefined ? normalizeWind(E.wind) : wind === null || wind?.leaves === 'none' ? null : normalizeWind({ ...(E.wind ?? {}), ...wind });
  const { wind: _old, motion: _m, ...rest } = E;
  const base = { ...rest, parts: P, ...(W ? { wind: W } : {}), ...(normalizeKind(kind) ? { kind } : {}), ...(E.rig ? { rig: E.rig } : {}) };
  const entry = await store.save(normalizeEntry({ ...base, ...motionFields(base, {}) }));
  if (!W && movesByParts(entry)) {
    const moving = entry.parts.filter((p) => partWindOf(p)).map((p) => `${p.name.replace(/^object \/ /, '')} (${p.phys?.role ?? p.wind})`);
    return { entry, summary: `${E.name}: its parts in the wind: ${moving.join(', ')}.` };
  }
  if (!W) return { entry, summary: `${E.name}: still in the wind.` };
  // (the summary counts its vertices: when its files aren't in this browser the change still stands)
  let list;
  try { list = await placedMeshes(id); } catch { return { entry, summary: `${E.name}: sways in the wind (${WIND_MODES[W.leaves]}, strength ${W.strength}).` }; }
  const partWind = Object.fromEntries(entry.parts.filter((p) => partWindOf(p)).map((p) => [String(p.name).replace(/^object \/ /, ''), partWindOf(p)]));
  const R = meshesWind(list.map((x) => ({ ...x, part: partWind[x.name] })), W);
  const pct = (v) => `${Math.round(v * 100)} %`;
  return {
    entry,
    leaves: R.summary.leaves,
    summary: `${E.name}: sways in the wind (${WIND_MODES[W.leaves]}, strength ${W.strength}): leaves ${pct(R.summary.leaves)} of its vertices, moving ${pct(R.summary.moving)}${W.leaves === 'parts' && !Object.keys(partWind).length ? ': no part is marked trunk or leaves yet (parts)' : ''}.`,
  };
}
