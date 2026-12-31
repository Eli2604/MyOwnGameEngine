/**
 * The assistant's tools for the 📦 Objects (PLAN3 GE, FEAT-60; editor/assistantTools.js's table, its "objects" group):
 * the object open in the Objects module (or one named: opened there) read (getObject), shown (setObjectView: the
 * view mode, the section, the camera), and changed: editMesh (the Edit mode's operations on a selection made by
 * the tool's arguments), previewBoolean (the tool's middle, turn and size; the result shown before it is done),
 * importTexture (an image into a region's slot), setMaterialLayers (a region's material layers), unwrapUV, remesh
 * (voxel: closed at a voxel size; decimate: fewer faces, uv kept) and quadRemesh (clean quads at a face count, a normal
 * map baked from the original): objects/remesh.js, PLAN3 GQ. FEAT-211: setObjectPieces { use } sets a piece's rig use
 * (objects/partPhysics.js PART_USES), getObject lists each piece's use and objectRig reads the rig its pieces prepare
 * (objects/rigPrep.js prepareRig); saveObjectRig saves it as a rig file and makeObjectRigGroup makes its 👥 group (the
 * Objects panel's Save rig file and Make group: panel.saveRigFile, panel.makeRigGroup), and proposePieceSplit says what
 * work each piece starts (objects/pieceWork.js: its face in §Head, its groom in §Hair, its part of the rig). FEAT-422:
 * paintObjectHair grows hair where it is painted on any piece (a zone's mask in the object's frame: objects/hairGroom.js
 * paintObjectZone, at named spots of a piece or the object), saved with its entry as its groom's zones.
 *
 * Each edit is planned on a copy of the object's mesh (objects/design.js cloneMesh) and shown on the Objects' stage
 * in its place (the preview: stage.previewMesh); applied, the mesh is put in as one step of the Objects' own undo
 * (panel.applyMesh) and one of the editor's (the undo tool, Ctrl+Z), which puts the mesh before it back.
 *
 *   objectTarget(api, args, copy)   → { obj: { mesh, P, st } }   (assistantApi.js target, 'object')
 *   objectPart(t)                   what a preview's changes are listed by: the object in brief
 *   applyObject(api, T, args)       the edit done (one undo step)
 */
import { cloneMesh, primitive, transformMesh, defaultRegion, meshBounds } from '../objects/design.js';
import { emptySel, selVerts, extrude, inset, bevelFaces, bevelEdges, loopCut, mergeVerts, deleteSel, fillHoles, mirror, moveVerts, setOrigin, bridgeLoops, knifeCut } from '../objects/meshEdit.js';
import { unwrap, islands } from '../objects/uv.js';
import { booleanAsync } from '../objects/csg.js';
import { remeshAsync, remapPieces } from '../objects/remesh.js';
import { newLayer, normalizeLayer, normalizeLayers, MAX_LAYERS } from '../objects/materialLayers.js';
import { setSlot } from '../objects/texturePanel.js';
import { splitObject, promotePiece, absorbObject } from '../objects/library.js';
import { normalizeEntry } from '../objects/modelLibrary.js';
import { piecesOf, proposePieces, proposePiecesFromSeen, normalizePieces, normalizePieceRig, findPiece, pieceFaces, paintPiece } from '../objects/pieces.js';
import { normalizePhys, normalizeHitZone, physicsTags, bodyOfName, PART_USE_KEYS, useOfPart } from '../objects/partPhysics.js';
import { prepareRig, describePrep } from '../objects/rigPrep.js';
import { bonePlaces } from '../rig/rigSkeleton.js';
import { RIG_FILE_EXT } from '../rig/rigFiles.js';
import { proposalWork, describeWork } from '../objects/pieceWork.js';
import { editStack, applyModifier, describeModifier, normalizeStack } from '../objects/modifiers.js';
import { objectHairSpot, objectZoneRadius, objectZoneCell, paintObjectZone, setObjectZone, objectHairOf, OBJECT_HAIR_SPOTS, OBJECT_REGIONS } from '../objects/hairGroom.js';
import { ZONE_PROPS, zoneMask } from '../sim/hairMask.js';

/** The edits of an object's mesh: their own undo (assistantApi.js). */
export const OBJECT_EDITS = ['editMesh', 'previewBoolean', 'importTexture', 'setMaterialLayers', 'splitObject', 'proposePieceSplit', 'setObjectPieces', 'promotePiece', 'absorbObject', 'setObjectPhysics', 'unwrapUV', 'remesh', 'quadRemesh', 'paintObjectHair'];
export const OBJECT_LIBRARY = Object.fromEntries(OBJECT_EDITS.map((n) => [n, 'object']));

/** The Objects module's stage (the page's; a test's own: api.o.objects), shown. */
export async function objectsStage(api, show = true) {
  if (api.o?.objects) return api.o.objects;
  const ed = api.ed;
  if (show && ed.mode !== 'objects') await ed.setMode?.('objects');
  const st = await ed.stage?.('objects');
  if (!st?.panel) throw new Error('The 📦 Objects module is not in this editor.');
  return st;
}
/** The object the tool means (an id or a name of the library: opened), its document (assistantStudio.js splat too). */
export async function docOf(api, args, show = true) {
  const st = await objectsStage(api, show);
  const P = st.panel;
  if (args.object != null && args.object !== '') {
    const all = (await P.store?.list?.()) ?? [];
    const w = String(args.object).toLowerCase();
    const E = all.find((e) => e.id === args.object) ?? all.find((e) => e.name.toLowerCase() === w) ?? all.find((e) => e.name.toLowerCase().includes(w));
    if (!E) throw new Error(`No object "${args.object}" in the library (${all.slice(0, 12).map((e) => e.name).join(', ')}${all.length > 12 ? '…' : ''}).`);
    if (P.doc().entry?.id !== E.id) await P.select(E.id);
  }
  // (GG: an object just opened elsewhere, e.g. by openExample, may still be reading its mesh: waited for, up to 10 s)
  for (let i = 0; i < 100 && P.doc().loading; i++) await new Promise((r) => setTimeout(r, 100));
  const D = P.doc();
  if (!D.entry) throw new Error('No object open in 📦 Objects: name one (object), or open one there.');
  if (!D.mesh) throw new Error(`${D.entry.name}: ${D.error ?? 'its mesh is not read yet'}.`);
  return { st, P, D };
}
export async function objectTarget(api, args, copy) {
  const { st, P, D } = await docOf(api, args);
  return { obj: { mesh: cloneMesh(D.mesh), entry: normalizeEntry(D.entry), P, st, name: D.entry.name, copy } };
}
/** The object in brief (what a preview's changes list). */
/** A region's middle in the mesh's own metres (the picture names it; the model maps it back). */
function regionCenter(m, k) {
  const c = [0, 0, 0];
  let n = 0;
  for (let t = 0; t < m.reg.length; t++) {
    if (m.reg[t] !== k) continue;
    for (let q = 0; q < 3; q++) for (let a = 0; a < 3; a++) (c[a] += m.pos[m.idx[t * 3 + q] * 3 + a]), n++;
  }
  return n ? c.map((v) => +(v / n).toFixed(3)) : null;
}

export function objectBrief(m, name = null) {
  const B = meshBounds(m);
  return {
    ...(name ? { name } : {}),
    faces: m.idx.length / 3,
    vertices: m.pos.length / 3,
    size: B.size.map((v) => +v.toFixed(3)),
    min: B.min.map((v) => +v.toFixed(3)),
    max: B.max.map((v) => +v.toFixed(3)),
    uv: m.uv ? `${islands(m).length} islands` : 'none',
    regions: m.regions.map((r, k) => ({
      index: k,
      name: r.name,
      material: r.material,
      faces: m.reg.reduce((s, x) => s + (x === k ? 1 : 0), 0),
      ...(r.look ? { look: r.look.name } : {}),
      ...(r.map || r.maps ? { maps: [...(r.map ? ['map'] : []), ...Object.keys(r.maps ?? {})] } : {}),
      ...(r.tex ? { tex: r.tex } : {}),
      ...(r.layers?.length ? { layers: r.layers.map((l) => ({ name: l.name, kind: l.kind, on: l.on, color: l.color, opacity: l.opacity, blend: l.blend, mask: l.mask.src, painted: l.mask.strokes?.length ?? 0 })) } : {}),
    })),
  };
}
export const objectPart = (t) => objectBrief(t.obj.mesh, t.obj.name);

/** A region by its index or name. */
function regionOf(m, which) {
  if (which == null) return 0;
  if (Number.isInteger(+which) && m.regions[+which]) return +which;
  const w = String(which).toLowerCase();
  const k = m.regions.findIndex((r) => r.name.toLowerCase() === w);
  if (k < 0) throw new Error(`No region "${which}" (its regions: ${m.regions.map((r, i) => `${i} ${r.name}`).join(', ')}).`);
  return k;
}
/** Faces picked by the arguments: all, their numbers, those facing a direction, those in a box, a region's. */
export function facesOf(m, sel = {}) {
  const nt = m.idx.length / 3;
  const out = new Set();
  const P = m.pos;
  const cos = Math.cos(((sel.angle ?? 30) * Math.PI) / 180);
  let n = sel.facing ?? null;
  if (typeof n === 'string') n = { up: [0, 1, 0], down: [0, -1, 0], front: [0, 0, 1], back: [0, 0, -1], right: [1, 0, 0], left: [-1, 0, 0], top: [0, 1, 0], bottom: [0, -1, 0] }[n] ?? null;
  const region = sel.region != null ? regionOf(m, sel.region) : null;
  const want = sel.faces ? new Set(sel.faces) : null;
  for (let t = 0; t < nt; t++) {
    if (want && !want.has(t)) continue;
    if (region != null && m.reg[t] !== region) continue;
    const a = m.idx[t * 3] * 3, b = m.idx[t * 3 + 1] * 3, c = m.idx[t * 3 + 2] * 3;
    if (n) {
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
      const l = Math.hypot(x, y, z) * Math.hypot(...n) || 1;
      if ((x * n[0] + y * n[1] + z * n[2]) / l < cos) continue;
    }
    if (sel.box) {
      const cx = (P[a] + P[b] + P[c]) / 3, cy = (P[a + 1] + P[b + 1] + P[c + 1]) / 3, cz = (P[a + 2] + P[b + 2] + P[c + 2]) / 3;
      const [lo, hi] = [sel.box.min ?? [-Infinity, -Infinity, -Infinity], sel.box.max ?? [Infinity, Infinity, Infinity]];
      if (cx < lo[0] || cy < lo[1] || cz < lo[2] || cx > hi[0] || cy > hi[1] || cz > hi[2]) continue;
    }
    if (!sel.all && !n && !sel.box && !want && region == null) continue;
    out.add(t);
  }
  return out;
}

const EDIT_OPS = ['extrude', 'inset', 'bevel', 'bevelEdges', 'loopCut', 'merge', 'delete', 'fill', 'mirror', 'move', 'scale', 'origin', 'knife', 'bridge', 'modifier'];
export { EDIT_OPS };

/** The edits' plans (args, target) → { summary }: target.obj.mesh replaced by the result. */
export const objectPlans = {
  async editMesh(a, T) {
    const m = T.obj.mesh;
    const F = facesOf(m, a.select ?? {});
    const S = { ...emptySel('face'), faces: F };
    const need = () => {
      if (!F.size) throw new Error('Nothing picked: select { all, facing ("up", or [x, y, z]), box { min, max }, region, faces [numbers] }.');
    };
    let R, what;
    const axis = a.axis ?? 'x';
    switch (a.op) {
      case 'extrude':
        need();
        (R = extrude(m, F, a.amount ?? 0.1)), (what = `${F.size} faces extruded ${a.amount ?? 0.1} m`);
        break;
      case 'inset':
        need();
        (R = inset(m, F, a.k ?? 0.7)), (what = `${F.size} faces inset`);
        break;
      case 'bevel':
        need();
        (R = bevelFaces(m, F, a.k ?? 0.7, a.amount ?? 0.05)), (what = `${F.size} faces bevelled`);
        break;
      case 'bevelEdges': {
        need();
        R = bevelEdges(m, F, a.amount ?? 0.03, { sharp: a.angleSharp ?? 30 });
        what = `${R.bevelled ?? 0} edges bevelled by ${a.amount ?? 0.03} m`;
        break;
      }
      case 'loopCut': {
        const B = meshBounds(m);
        const at = a.at ?? B.center;
        R = loopCut(m, at, { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }[axis]);
        what = `a loop cut across ${axis} at ${at.map((v) => +v.toFixed(3)).join(', ')} (${R.cuts} faces cut)`;
        break;
      }
      case 'merge':
        need();
        (R = mergeVerts(m, selVerts(m, S))), (what = `${selVerts(m, S).size} vertices merged`);
        break;
      case 'delete':
        need();
        (R = deleteSel(m, S)), (what = `${F.size} faces deleted`);
        break;
      case 'fill':
        (R = fillHoles(m, F.size ? selVerts(m, S) : null)), (what = 'holes filled');
        break;
      case 'mirror':
        (R = mirror(m, axis, a.keep !== false)), (what = `mirrored across ${axis}`);
        break;
      case 'move': {
        need();
        const d = a.move ?? [0, 0, 0];
        R = moveVerts(m, selVerts(m, S), [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, d[0], d[1], d[2], 1]);
        what = `${F.size} faces moved by ${d.join(', ')} m`;
        break;
      }
      case 'scale': {
        need();
        const k = a.scale ?? 1;
        const ks = Array.isArray(k) ? k : [k, k, k];
        const c = a.at ?? (() => {
          const V = selVerts(m, S);
          const s = [0, 0, 0];
          for (const i of V) for (let q = 0; q < 3; q++) s[q] += m.pos[i * 3 + q] / V.size;
          return s;
        })();
        R = moveVerts(m, selVerts(m, S), [ks[0], 0, 0, 0, 0, ks[1], 0, 0, 0, 0, ks[2], 0, c[0] * (1 - ks[0]), c[1] * (1 - ks[1]), c[2] * (1 - ks[2]), 1]);
        what = `${F.size} faces scaled ${ks.join(' × ')}`;
        break;
      }
      case 'origin':
        (R = setOrigin(m, a.at ?? a.where ?? 'base')), (what = `its origin at ${JSON.stringify(a.at ?? a.where ?? 'base')}`);
        break;
      case 'knife': {
        if (!a.from || !a.to) throw new Error('knife: from and to ([x, y, z] on its surface) and the direction it is seen along (view, default the -z).');
        R = knifeCut(m, a.from, a.to, a.view ?? [0, 0, -1]);
        what = `a knife cut (${R.cuts ?? 0} faces cut)`;
        break;
      }
      case 'bridge':
        R = bridgeLoops(m);
        what = 'two open rims bridged';
        break;
      case 'modifier': {
        // (its modifier stack, FEAT-143: objects/modifiers.js; the mesh itself kept, unless one is applied)
        const was = normalizeStack(T.obj.entry?.design?.modifiers);
        const act = a.action ?? 'add';
        const idx = a.index ?? (act === 'apply' ? 0 : undefined);
        if (act === 'apply') {
          const out = await applyModifier(m, was, idx);
          (R = out.mesh), (T.obj.modifiers = out.stack);
          what = `${describeModifier(was[idx])} applied into the mesh (${m.idx.length / 3} → ${R.idx.length / 3} faces)`;
        } else {
          T.obj.modifiers = editStack(was, { action: act, index: idx, modifier: a.modifier, ...(Number.isInteger(a.modifier?.to ?? a.to) ? { to: a.modifier?.to ?? a.to } : {}), by: a.by ?? a.modifier?.by, on: a.on ?? a.modifier?.on });
          R = cloneMesh(m);
          what = `modifier ${act}: the stack now ${T.obj.modifiers.map(describeModifier).join(' → ') || 'empty'}`;
        }
        T.obj.entry = { ...T.obj.entry, design: { ...(T.obj.entry?.design ?? {}), modifiers: T.obj.modifiers } };
        break;
      }
      default:
        throw new Error(`No operation "${a.op}" (${EDIT_OPS.join(', ')}).`);
    }
    delete R.sel;
    delete R.cuts;
    delete R.bevelled;
    T.obj.mesh = R;
    return { summary: `${T.obj.name}: ${what}.` };
  },
  async previewBoolean(a, T) {
    const m = T.obj.mesh;
    const P = T.obj.P;
    const op = a.op ?? 'subtract';
    const kind = a.tool ?? 'sphere';
    const size = a.size ?? 0.5;
    const sz = Array.isArray(size) ? size : [size, size, size];
    const tool = primitive(kind, { size: 1, detail: 0.5 });
    tool.regions = [{ ...defaultRegion(m.regions.length), name: op === 'subtract' ? 'Cut' : kind }];
    const at = a.at ?? [0, 0, 0];
    const [x, y, z] = (a.rot ?? [0, 0, 0]).map((d) => (d * Math.PI) / 180);
    const ca = Math.cos(x), sa = Math.sin(x), cb = Math.cos(y), sb = Math.sin(y), cc = Math.cos(z), sc = Math.sin(z);
    // (three.js's Euler XYZ, then its size on each axis of its own)
    const R = [cb * cc, ca * sc + sa * sb * cc, sa * sc - ca * sb * cc, -cb * sc, ca * cc - sa * sb * sc, sa * cc + ca * sb * sc, sb, -sa * cb, ca * cb];
    transformMesh(tool, [R[0] * sz[0], R[1] * sz[0], R[2] * sz[0], 0, R[3] * sz[1], R[4] * sz[1], R[5] * sz[1], 0, R[6] * sz[2], R[7] * sz[2], R[8] * sz[2], 0, at[0], at[1], at[2], 1]);
    // (the stage's ghost at the tool: shown where it goes)
    if (P?.boolean) {
      Object.assign(P.boolean, { op, tool: kind, at: at.slice(), rot: (a.rot ?? [0, 0, 0]).slice(), size: Math.max(...sz), ...(Array.isArray(size) ? { scale: sz.map((v) => v / Math.max(...sz)) } : { scale: null }) });
      try {
        P.section?.('shape');
        T.obj.st?.tools?.tool?.('boolean');
      } catch {
        /* (no stage: a test) */
      }
    }
    const out = await booleanAsync(m, tool, op);
    T.obj.mesh = out;
    return { summary: `${T.obj.name}: ${op} a ${kind} of ${sz.map((v) => +v.toFixed(3)).join(' × ')} m at ${at.map((v) => +v.toFixed(3)).join(', ')}${a.rot ? ` turned ${a.rot.join(', ')}°` : ''} (${m.idx.length / 3} → ${out.idx.length / 3} faces).` };
  },
  async importTexture(a, T) {
    let m = T.obj.mesh;
    const k = regionOf(m, a.region);
    const slot = a.slot ?? 'map';
    const src = String(a.image ?? '');
    let mime = a.mime ?? 'image/png', data;
    const du = /^data:(image\/[a-z]+);base64,(.*)$/i.exec(src);
    if (du) (mime = du[1]), (data = Uint8Array.from(atob(du[2]), (c) => c.charCodeAt(0)));
    else if (/^(https?:|\/)/.test(src) && typeof fetch !== 'undefined') {
      const r = await fetch(src);
      if (!r.ok) throw new Error(`${src}: ${r.status}`);
      mime = r.headers.get('content-type')?.split(';')[0] || mime;
      data = new Uint8Array(await r.arrayBuffer());
    } else if (src) data = Uint8Array.from(atob(src), (c) => c.charCodeAt(0));
    if (!data?.length) throw new Error('image: a data URL (data:image/png;base64,…), base64 of a PNG / JPG / WebP, or a URL the page can fetch.');
    const name = a.name ?? `${slot}.${mime.split('/')[1] === 'jpeg' ? 'jpg' : mime.split('/')[1]}`;
    let first = '';
    if (!m.uv) (m = unwrap(m, 'smart', { seams: T.obj.P?.edit?.seams })), (first = '; it had no uv: unwrapped (smart) first');
    setSlot(m.regions[k], slot, { name, mime, data, ...(a.packed ? { packed: true } : {}) });
    if (a.tint || a.repeat || a.offset) m.regions[k].tex = { tint: a.tint ?? m.regions[k].tex?.tint ?? '#ffffff', repeat: a.repeat ?? m.regions[k].tex?.repeat ?? [1, 1], offset: a.offset ?? m.regions[k].tex?.offset ?? [0, 0], ...(m.regions[k].tex?.slots ? { slots: m.regions[k].tex.slots } : {}) };
    if (a.slotRepeat) m.regions[k].tex = { ...(m.regions[k].tex ?? { tint: '#ffffff', repeat: [1, 1], offset: [0, 0] }), slots: { ...(m.regions[k].tex?.slots ?? {}), [slot]: { repeat: a.slotRepeat, offset: a.slotOffset ?? [0, 0] } } };
    T.obj.mesh = m;
    const SLOT_NAME = { map: 'base colour', normal: 'normal', rough: 'roughness', metal: 'metalness', ao: 'occlusion', emissive: 'emissive' };
    return { summary: `${T.obj.name} › ${m.regions[k].name}: ${name} as its ${SLOT_NAME[slot] ?? slot} map (${data.length} bytes)${a.slotRepeat ? `, tiled ${a.slotRepeat.join(' × ')} of its own` : ''}${first}.` };
  },
  async setMaterialLayers(a, T) {
    let m = T.obj.mesh;
    const k = regionOf(m, a.region);
    const r = m.regions[k];
    const make = (d) => (d?.id && r.layers?.some((l) => l.id === d.id) ? normalizeLayer(d) : newLayer(d?.kind ?? 'custom', d ?? {}));
    let L = normalizeLayers(r.layers);
    if (a.layers) L = a.layers.map(make);
    const find = (w) => L.findIndex((l) => l.id === w || l.name.toLowerCase() === String(w).toLowerCase());
    for (const w of a.remove ?? []) {
      const i = find(w);
      if (i < 0) throw new Error(`No layer "${w}" (its layers: ${L.map((l) => l.name).join(', ') || 'none'}).`);
      L.splice(i, 1);
    }
    for (const [w, patch] of Object.entries(a.set ?? {})) {
      const i = find(w);
      if (i < 0) throw new Error(`No layer "${w}" (its layers: ${L.map((l) => l.name).join(', ') || 'none'}).`);
      L[i] = normalizeLayer({ ...L[i], ...patch, mask: { ...L[i].mask, ...(patch.mask ?? {}) }, ...(patch.decal || L[i].decal ? { decal: { ...(L[i].decal ?? {}), ...(patch.decal ?? {}) } } : {}) });
    }
    for (const d of a.add ?? []) L.push(make(d));
    if (L.length > MAX_LAYERS) throw new Error(`At most ${MAX_LAYERS} layers.`);
    let first = '';
    if (L.length && !m.uv) (m = unwrap(m, 'smart', { seams: T.obj.P?.edit?.seams })), (first = '; it had no uv: unwrapped (smart) first');
    if (L.length) m.regions[k].layers = L;
    else delete m.regions[k].layers;
    T.obj.mesh = m;
    return { summary: `${T.obj.name} › ${m.regions[k].name}: ${L.length ? L.map((l) => `${l.name} (${l.kind}, ${l.mask.src}${l.opacity < 1 ? `, ${l.opacity}` : ''})`).join(' under ') : 'no layers'}${first}; its sim material (${m.regions[k].material}) as it was.` };
  },
  async splitObject(a, T) {
    const m = T.obj.mesh;
    const refs = a.all ? m.regions.map((_, k) => k) : (a.regions ?? []);
    if (!refs.length) throw new Error('regions: name one region, or all: true.');
    const count = refs.map((ref) => typeof ref === 'number' ? ref : m.regions.findIndex((r) => r.name.toLowerCase() === String(ref).toLowerCase())).filter((k) => k >= 0);
    if (!count.length) throw new Error(`No matching region (${m.regions.map((r, k) => `${k}: ${r.name}`).join(', ')})`);
    return { summary: `${T.obj.name}: split ${count.length} region${count.length === 1 ? '' : 's'} into independent subobjects (${count.map((k) => m.regions[k].name).join(', ')}).` };
  },
  async proposePieceSplit(a, T) {
    const E = T.obj.entry;
    // (from what the model saw in the picture: its labels for each region or connected part,
    // mapped back onto the mesh with materials and physics validated; else from names/shape)
    const seen = Array.isArray(a.seen) ? a.seen : null;
    const r = seen?.length ? proposePiecesFromSeen(E, T.obj.mesh, seen) : proposePieces(E, T.obj.mesh);
    T.obj.entry = normalizeEntry({ ...E, pieces: r.pieces, tags: [...new Set([...(E.tags ?? []), ...r.tags])] });
    // (FEAT-211: what work each piece starts: styling, animation, and where it is done)
    const work = proposalWork(r.pieces);
    const said = describeWork(work);
    const summary = `${T.obj.name}: proposed ${r.pieces.length} piece${r.pieces.length === 1 ? '' : 's'} (${r.pieces.map((p) => `${p.name}${p.tags?.length ? ` [${p.tags.join(', ')}]` : ''}`).join(', ')}${r.note ? `; ${r.note}` : ''})${r.tags.length ? `; tags: ${r.tags.join(', ')}` : ''}.${said ? ` Starts: ${said}.` : ''}`;
    if (a.picture) {
      // (the picture is attached to the argument only when the caller wants it back: off by default)
      const pic = await this.objectPicture({ object: a.object });
      return { summary, result: { pieces: r.pieces, tags: r.tags, work, image: pic.image, width: pic.width, height: pic.height } };
    }
    return { summary, result: { pieces: r.pieces, tags: r.tags, work } };
  },
  setObjectPieces(a, T) {
    const E = T.obj.entry, m = T.obj.mesh;
    let pieces = a.pieces !== undefined ? normalizePieces(a.pieces) : piecesOf(E, m);
    if (a.pieces !== undefined) pieces = piecesOf({ pieces }, m);
    if (a.paint) {
      const P = a.paint;
      let F = P.faces ?? [];
      if (!F.length && Array.isArray(P.regions)) {
        const R = new Set(P.regions);
        F = [];
        for (let t = 0; t < m.reg.length; t++) if (R.has(m.reg[t])) F.push(t);
      }
      if (!F.length) throw new Error('paint: give faces (triangle numbers) or regions.');
      paintPiece(pieces, P.piece, m, F, { remove: !!P.remove });
    }
    for (const [ref, nn] of Object.entries(a.rename ?? {})) {
      const [p] = findPiece(pieces, /^\d+$/.test(ref) ? Number(ref) : ref);
      p.name = String(nn).trim().slice(0, 60) || p.name;
    }
    // (FEAT-211: one piece's use for its rig: cloth, pivot, flutter…, with its axis or where it is pinned)
    let used = '';
    if (a.use) {
      const [p] = findPiece(pieces, a.use.piece);
      if (!PART_USE_KEYS.includes(a.use.use)) throw new Error(`No piece use "${a.use.use}" (${PART_USE_KEYS.join(', ')}).`);
      p.rig = normalizePieceRig({ ...(p.rig ?? {}), use: a.use.use, ...(a.use.axis !== undefined ? { axis: a.use.axis } : {}), ...(a.use.pin !== undefined ? { pin: a.use.pin } : {}) });
      if (!p.rig) throw new Error('use: axis x, y or z for a pivot; pin top, bottom, front or back for cloth.');
      used = `${p.name}: for its rig ${p.rig.use}${p.rig.axis ? ` (axis ${p.rig.axis})` : ''}${p.rig.pin ? ` (pinned ${p.rig.pin})` : ''}`;
    }
    for (const ref of a.remove ?? []) {
      const [, k] = findPiece(pieces, /^\d+$/.test(String(ref)) ? Number(ref) : ref);
      pieces.splice(k, 1);
    }
    const tags = a.tags ? [...new Set(a.tags.map((s) => String(s).trim().toLowerCase()).filter(Boolean))] : E.tags;
    T.obj.entry = normalizeEntry({ ...E, pieces, tags });
    return { summary: `${T.obj.name}: ${pieces.length} piece${pieces.length === 1 ? '' : 's'} (${pieces.map((p) => `${p.name}${p.tags?.length ? ` [${p.tags.join(', ')}]` : ''}`).join(', ') || 'one per region'})${used ? `; ${used}` : ''}${a.tags ? `; tags: ${tags.join(', ') || 'none'}` : ''}.`, result: { pieces, tags } };
  },
  promotePiece(a, T) {
    const [piece] = findPiece(piecesOf(T.obj.entry, T.obj.mesh), a.piece);
    return { summary: `${T.obj.name}: piece “${piece.name}” becomes an object of the library${a.name ? ` “${a.name}”` : ''}${a.garment ? `, a garment (${a.garment === 'auto' ? 'its kind by its name and place' : a.garment}) another figure can wear: wearGarment` : ''}.`, result: { piece: piece.name } };
  },
  async absorbObject(a, T) {
    const all = (await T.obj.P.store.list?.()) ?? [];
    const w = String(a.child ?? '').toLowerCase();
    const C = all.find((e) => e.id === a.child) ?? all.find((e) => e.name.toLowerCase() === w) ?? all.find((e) => e.name.toLowerCase().includes(w));
    if (!C) throw new Error(`No object "${a.child}" in the library (${all.map((e) => e.name).join(', ')}).`);
    if (C.id === T.obj.entry.id) throw new Error('An object cannot be pulled into itself.');
    return { summary: `${T.obj.name}: pull “${C.name}” in as the piece${a.name ? ` “${a.name}”` : ''} (it leaves the library).`, result: { child: C.id, childName: C.name } };
  },
  async setObjectPhysics(a, T) {
    const E = normalizeEntry({ ...T.obj.entry,
      ...(Array.isArray(a.tags) ? { tags: a.tags.map((s) => String(s).trim().toLowerCase()).filter(Boolean) } : {}),
      ...(a.kind ? { kind: a.kind } : {}),
      ...(a.collision || a.cell != null ? { collision: { ...(T.obj.entry.collision ?? {}), ...(a.collision ? { mode: a.collision } : {}), ...(a.cell != null ? { cell: a.cell } : {}) } } : {}),
      ...(a.kg != null ? { kg: a.kg > 0 ? a.kg : null } : {}),
      ...(Array.isArray(a.hitZones) ? { hitZones: a.hitZones.map(normalizeHitZone) } : {}),
    });
    if (a.gravity != null || a.buoyancy != null || a.wind != null || a.environment) {
      E.physics = normalizeEntry({
        ...T.obj.entry,
        physics: { ...(T.obj.entry.physics ?? {}), ...(a.gravity != null ? { gravity: a.gravity } : {}), ...(a.buoyancy != null ? { buoyancy: a.buoyancy } : {}), ...(a.wind != null ? { wind: a.wind } : {}), ...(a.environment ? { environment: a.environment } : {}) },
      }).physics;
    }
    if (a.material) {
      E.parts = (E.parts?.length ? E.parts : T.obj.mesh.regions.map((r) => ({ name: r.name, color: r.color, material: r.material }))).map((p) => ({ ...p, material: a.material }));
      T.obj.mesh.regions.forEach((r) => (r.material = a.material));
    }
    if (a.parts) {
      for (const [ref, patch] of Object.entries(a.parts)) {
        const k = typeof ref === 'string' && /^\d+$/.test(ref) ? Number(ref) : T.obj.mesh.regions.findIndex((r) => r.name.toLowerCase() === String(ref).toLowerCase());
        if (k < 0) continue;
        const r = T.obj.mesh.regions[k];
        const base = patch.role !== undefined ? { role: patch.role } : patch.body !== undefined ? { ...(r.phys?.role ? { role: r.phys.role } : {}), body: patch.body, ...patch } : { ...(r.phys ?? {}) };
        const phys = normalizePhys({ ...base, ...patch });
        if (phys) r.phys = phys;
        if (patch.material) r.material = patch.material;
        if (Array.isArray(patch.tags)) r.tags = [...new Set(patch.tags.map((s) => String(s).trim().toLowerCase()).filter(Boolean))];
        const body = phys?.body ?? bodyOfName(r.name) ?? 'rigid';
        const tags = new Set([...(r.tags ?? []), ...physicsTags(null, { name: r.name, phys: phys ?? { body }, tags: r.tags ?? [] }).filter((t) => t.startsWith('physics:'))]);
        if (tags.size) r.tags = [...tags];
      }
      E.parts = T.obj.mesh.regions.map((r, k) => ({ ...(E.parts?.[k] ?? {}), name: `object / ${r.name}`, color: r.color, material: r.material, ...(r.phys ? { phys: r.phys } : {}), ...(r.tags?.length ? { tags: r.tags } : {}) }));
    }
    T.obj.entry = E;
    const bodies = [...new Set((E.parts ?? []).map((p) => p.phys?.body).filter(Boolean))];
    return { summary: `${T.obj.name}: physics set (kind ${E.kind ?? 'unchanged'}, collision ${E.collision.mode}, ${E.kg == null ? 'solid' : `${E.kg} kg`}, environment ${E.physics?.environment ?? 'land'}${bodies.length ? `, bodies: ${bodies.join(', ')}` : ''}${E.tags?.length ? `, tags: ${E.tags.join(', ')}` : ''}).` };
  },
  // (FEAT-422, WP-HAIRZONE6: hair grown where it is painted on any piece: a zone's mask in the object's frame, objects/hairGroom.js)
  paintObjectHair(a, T) {
    const m = T.obj.mesh, E = T.obj.entry;
    const pieces = piecesOf(E, m);
    let tris = null, on = 'the object';
    if (a.piece !== undefined && a.piece !== null && a.piece !== '') {
      const [p] = findPiece(pieces, a.piece);
      tris = pieceFaces(m, p);
      on = p.name;
    }
    const zone = a.zone ?? 'beardZone';
    const props = a.props ?? null;
    if (props) {
      const keys = [...ZONE_PROPS, 'root', 'tip', 'flow'];
      const bad = Object.keys(props).filter((k) => !keys.includes(k));
      if (bad.length) throw new Error(`props: ${bad.join(', ')} (a zone’s: ${keys.join(', ')}).`);
      // (WP-FURBRUSH, the user's 693: a built-in's thickness and root darkness are its own, its length and colours its groom region's)
      const notOwn = Object.keys(props).filter((k) => !['thick', 'rootDark'].includes(k));
      if (OBJECT_REGIONS.includes(zone) && notOwn.length) throw new Error(`${zone}’s ${notOwn.join(', ')} are its groom region’s (the Hair section’s brushes); its thick and rootDark its own; paint a zone of its own (beardZone…) for all its own properties.`);
    }
    const had = !!E.groom?.zones?.[zone];
    let g = E.groom ?? null, cells = 0;
    const words = [];
    for (const s of a.strokes ?? []) {
      const op = s.erase ? 'erase' : s.shave ? 'shave' : 'grow';
      let p, n = null;
      if (s.at) {
        const S = objectHairSpot(m, s.at, tris);
        if (!S) throw new Error(`No spot "${s.at}" (${OBJECT_HAIR_SPOTS.join(', ')}).`);
        ({ p, n } = S);
      } else if (Array.isArray(s.point) && s.point.length === 3 && s.point.every(Number.isFinite)) p = s.point;
      else throw new Error('Each stroke: at (a spot) or point ([x, y, z] in the object’s frame, m).');
      const r = s.radius ?? objectZoneRadius(m, tris);
      const pts = Array.isArray(s.along) ? [p, p.map((v, j) => v + (s.along[j] ?? 0))] : [p];
      const res = paintObjectZone(g, zone, [{ pts, ...(n && pts.length === 1 ? { n } : {}), r, strength: s.strength ?? 1, falloff: 'smooth', op }], { mirror: a.symmetry === false ? false : 'x', base: a.base ?? null, props, h: objectZoneCell(m, tris, r), pieces: tris ? [on] : null });
      g = res.groom;
      cells += res.cells;
      words.push(`${op === 'grow' ? 'grown' : op === 'shave' ? 'shaved' : 'erased'} at ${s.at ?? 'a point'}${s.along ? ' along a line' : ''}`);
    }
    if (!cells) throw new Error(`Nothing changed (already so, or the points off ${on}?).`);
    if (had && props && Object.keys(props).length) g = setObjectZone(g, zone, { props });
    T.obj.entry = normalizeEntry({ ...E, groom: g ?? undefined });
    const H = objectHairOf(T.obj.entry, pieces, m);
    const painted = zoneMask(T.obj.entry.groom?.zones?.[zone], 'object')?.size ?? 0;
    const grows = H?.hf?.faces?.get(zone)?.size ?? 0;
    return { summary: `${T.obj.name} › ${zone} on ${on}: ${words.join(', ')}${a.symmetry !== false ? ', mirrored' : ''} (${cells} cells; ${grows} triangles grow it)`, result: { zone, cells, painted, triangles: grows } };
  },
  async unwrapUV(a, T) {
    const m = T.obj.mesh;
    const kind = a.kind ?? 'smart';
    const U = unwrap(m, kind, { seams: T.obj.P?.edit?.seams, ...(a.axis ? { axis: a.axis } : {}), ...(a.angle ? { angle: a.angle } : {}) });
    T.obj.mesh = U;
    return { summary: `${T.obj.name}: unwrapped (${kind}): ${islands(U).length} islands.` };
  },
  async remesh(a, T) {
    const method = a.method ?? 'voxel';
    if (method !== 'voxel' && method !== 'decimate') throw new Error('method: voxel or decimate (quadRemesh for quads).');
    const R = await remeshAsync(T.obj.mesh, { method, ...(a.voxel ? { voxel: a.voxel } : {}), ...(a.faces ? { faces: a.faces } : {}), symmetry: a.symmetry ? 'x' : null, normalMap: !!a.normalMap });
    return remeshed(T, R);
  },
  async quadRemesh(a, T) {
    const R = await remeshAsync(T.obj.mesh, { method: 'quad', faces: a.faces ?? 2000, symmetry: a.symmetry ? 'x' : null, sharp: a.sharp ?? 40, pure: !!a.pure, normalMap: a.normalMap !== false });
    return remeshed(T, R);
  },
};

/** A remesh's result as the plan's mesh (its pieces' faces carried over), and its summary. */
function remeshed(T, R) {
  const s = R.stats;
  const before = T.obj.mesh.idx.length / 3;
  T.obj.mesh = R.mesh;
  if (s.method !== 'decimate' && T.obj.entry?.pieces?.some((p) => p.faces?.length)) T.obj.entry = { ...T.obj.entry, pieces: remapPieces(T.obj.entry.pieces, R.srcFace) };
  return { summary: `${T.obj.name}: ${s.method} remesh, ${before} → ${s.faces} faces${s.quads ? ` (${Math.round((100 * s.quads) / Math.max(1, s.faces))} % quads)` : ''}, ${s.closed ? 'closed' : 'open'}${R.mesh.regions.some((r) => r.maps?.normal) ? ', normal map baked' : ''} (${(s.ms / 1000).toFixed(1)} s).`, result: { faces: s.faces, quads: s.quads, closed: s.closed, ms: s.ms } };
}

/** The edit done: the plan on a copy, put in as one step of the Objects' undo and of the editor's. */
export async function applyObject(api, T, args) {
  const target = await objectTarget(api, args, false);
  const { P } = target.obj;
  const before = cloneMesh(P.doc().mesh);
  const beforeEntry = JSON.parse(JSON.stringify(P.doc().entry));
  const beforeStack = normalizeStack(P.doc().entry?.design?.modifiers);
  const entryId = P.doc().entry.id;
  const r = await objectPlans[T.name].call(api, args, target);
  const after = target.obj.mesh;
  let afterEntry = beforeEntry;
  const put = async (m) => {
    if (P.doc().entry?.id !== entryId) await P.select(entryId);
    P.applyMesh(cloneMesh(m), 'edit', '');
  };
  // (a remesh: the pieces' faces carried over, saved with the mesh)
  if ((T.name === 'remesh' || T.name === 'quadRemesh') && target.obj.entry?.pieces) P.doc().entry = { ...P.doc().entry, pieces: target.obj.entry.pieces };
  await put(after);
  // (a modifier stack changed: kept in the open object's entry, shown and saved; undone with the mesh)
  const stackNow = target.obj.modifiers ?? null;
  // (with the mesh's step just put in: one step of the Objects' own undo too)
  const putStack = (S) => stackNow && P.modifiers?.set(S, '', { withMesh: true, what: `Assistant: ${T.name}` });
  putStack(stackNow);
  const entryOnly = T.name === 'setObjectPhysics' || T.name === 'proposePieceSplit' || T.name === 'setObjectPieces' || T.name === 'paintObjectHair';
  // (hair painted: the stage draws it again, the Hair section shows it: FEAT-422)
  const hairShown = () => T.name === 'paintObjectHair' && P.hairZonesChanged?.();
  if (T.name === 'splitObject') {
    const regions = args.all ? after.regions.map((_, k) => k) : (args.regions ?? []);
    const result = await splitObject(P.store, entryId, { regions, names: args.names ?? null });
    r.children = result.children;
    afterEntry = await P.store.get(entryId);
  } else if (T.name === 'promotePiece') {
    const res = await promotePiece(P.store, entryId, args.piece, { name: args.name ?? null, garment: args.garment ? (args.garment === 'auto' ? true : args.garment) : null });
    afterEntry = res.parent;
    r.result = { ...(r.result ?? {}), child: { id: res.child.id, name: res.child.name, ...(res.child.garment ? { garment: res.child.garment.kind } : {}) } };
    await P.select(entryId);
  } else if (T.name === 'absorbObject') {
    const all = (await P.store.list()) ?? [];
    const w = String(args.child ?? '').toLowerCase();
    const C = all.find((e) => e.id === args.child) ?? all.find((e) => e.name.toLowerCase() === w) ?? all.find((e) => e.name.toLowerCase().includes(w));
    const res = await absorbObject(P.store, entryId, C.id, { name: args.name ?? null });
    afterEntry = res.parent;
    r.result = { ...(r.result ?? {}), piece: res.piece.name };
    await P.select(entryId);
  } else if (entryOnly) {
    afterEntry = normalizeEntry(target.obj.entry);
    await P.store.save(afterEntry);
    // (the open document shows the entry just saved: its pieces, physics or tags)
    P.doc().entry = afterEntry;
    hairShown();
  }
  const entry = { label: r.summary, undo: () => {
    put(before);
    putStack(beforeStack);
    if (entryOnly) {
      P.store.save(normalizeEntry(beforeEntry));
      P.doc().entry = normalizeEntry(beforeEntry);
      hairShown();
    }
  }, redo: () => {
    put(after);
    putStack(stackNow);
    if (entryOnly) {
      P.store.save(normalizeEntry(afterEntry));
      P.doc().entry = normalizeEntry(afterEntry);
      hairShown();
    }
  } };
  if (api.ed.pushUndo) api.ed.pushUndo(entry);
  else (api.ed.undo ??= []).push(entry);
  return r;
}

/** The reads and views: getObject, setObjectView. */
export const objectMethods = {
  async getObject(args = {}) {
    // (a read: no object, or no Objects module, said, not an error)
    let got;
    try {
      got = await docOf(this, args, false);
    } catch (e) {
      return { object: null, note: String(e?.message ?? e) };
    }
    const { st, P, D } = got;
    const all = (await P.store?.list?.()) ?? [];
    return {
      object: {
        id: D.entry.id,
        ...objectBrief(D.mesh, D.entry.name),
        parentId: D.entry.parentId ?? null,
        children: D.entry.children ?? [],
        kind: D.entry.kind ?? null,
        physics: D.entry.physics ?? null,
        kg: D.entry.kg ?? null,
        collision: D.entry.collision,
        parts: D.entry.parts ?? [],
        tags: D.entry.tags ?? [],
        pieces: piecesOf(D.entry, D.mesh).map((p, k) => ({ index: k, id: p.id, name: p.name, regions: p.regions, faces: p.faces ? p.faces.length : null, triangles: pieceFaces(D.mesh, p).size, material: p.material ?? null, phys: p.phys ?? null, tags: p.tags ?? [], rig: p.rig ?? null, use: useOfPart(p) })),
        hitZones: D.entry.hitZones ?? [],
        // (its modifier stack, FEAT-143: the mesh above is the one under it)
        modifiers: normalizeStack(D.entry.design?.modifiers).map((m, k) => ({ index: k, ...m, says: describeModifier(m) })),
      },
      section: P.active?.(),
      view: st.tools?.state?.view ?? null,
      library: all.slice(0, 60).map((e) => ({ id: e.id, name: e.name })),
      note: 'Positions are the object’s own metres (its middle at x = z = 0); editMesh picks faces by select { all, facing, box, region, faces }. To propose its pieces from what you see: objectPicture, then proposePieceSplit with seen = [{ region, name, material, phys, tags }] (or part for a merged mesh).',
    };
  },
  /**
   * What the object's pieces make for a rig (FEAT-211, read): objects/rigPrep.js prepareRig on its pieces
   * as they are now (no file is saved, nothing changes): the bones, IK chains, each part's rig and a summary.
   */
  async objectRig(args = {}) {
    let got;
    try {
      got = await docOf(this, args, false);
    } catch (e) {
      return { object: null, note: String(e?.message ?? e) };
    }
    const { D } = got;
    const pieces = piecesOf(D.entry, D.mesh);
    const prep = prepareRig(D.entry, D.mesh, pieces);
    const at = bonePlaces(prep.skeleton);
    return {
      object: D.entry.name,
      summary: describePrep(prep),
      bones: prep.skeleton.bones.map((b) => ({ name: b.name, label: b.label ?? null, parent: b.parent ?? null, pivot: b.pivot, at: at[b.name], axis: b.axis ?? null, parts: b.parts ?? [] })),
      ik: prep.skeleton.ik ?? [],
      parts: prep.parts,
      uses: pieces.map((p, k) => ({ index: k, name: p.name, use: useOfPart(p), ...(p.rig ? { set: p.rig } : {}), tags: p.tags ?? [] })),
      note: 'A read: the rig is not saved. saveObjectRig saves it as a rig file; makeObjectRigGroup makes its group.',
    };
  },
  /**
   * The object's rig saved as a rig file (FEAT-211; the Objects panel's Save rig file): prepared from its pieces
   * when it was not, kept in this browser (🎬 Rig events opens it; its motion map reads it), downloaded only when
   * asked. Done when called (no undo: a rig file is saved again over itself).
   */
  async saveObjectRig(args = {}) {
    const { P, D } = await docOf(this, args, false);
    if (!P.saveRigFile) throw new Error('This Objects panel cannot save a rig file.');
    const F = P.saveRigFile({ download: !!args.download });
    if (!F) throw new Error(`${D.entry.name}: no rig prepared from its pieces.`);
    const rid = Object.keys(F.file.rigs ?? {})[0] ?? null;
    const prep = P.doc().rigPrep;
    return {
      object: D.entry.name,
      file: `${F.name}${RIG_FILE_EXT}`,
      rig: rid ? `${F.name}#${rid}` : null,
      summary: prep ? describePrep(prep) : null,
      downloaded: !!args.download,
      note: 'Kept in this browser: 🎬 Rig events opens it, its motion map reads it. makeObjectRigGroup makes a group of it.',
    };
  },
  /**
   * A 👥 group of three of the object with its rig (FEAT-211; the Objects panel's Make group): its rig file saved
   * first when it has none. Done when called (deleteGroup takes it out).
   */
  async makeObjectRigGroup(args = {}) {
    const { P, D } = await docOf(this, args, false);
    if (!P.makeRigGroup) throw new Error('This Objects panel cannot make a group.');
    const g = P.makeRigGroup({ download: !!args.download });
    if (!g) throw new Error(`${D.entry.name}: no rig prepared from its pieces.`);
    return {
      object: D.entry.name,
      group: g.name,
      kind: g.kind ?? null,
      members: (g.members ?? []).map((m) => ({ object: m.object ?? null, label: m.label ?? null, count: m.count ?? 1, rig: m.rig ?? null })),
      file: P.doc().rigFile ? `${P.doc().rigFile}${RIG_FILE_EXT}` : null,
      note: 'In 👥 Groups: placeGroup puts it in the scene, editGroup changes it.',
    };
  },
  /**
   * A picture of the opened object on the Objects stage (the picture the model sees to name its
   * pieces: cloth, beard, eyes, knife, glass…), framed as setObjectView's camera. The image is
   * returned so a vision model can read it; it is also shown to the user in the pane.
   */
  async objectPicture(args = {}) {
    const { st, D } = await docOf(this, args);
    const cv = st.canvas ?? st.renderer?.domElement;
    if (!cv?.toDataURL) throw new Error('No Objects view to take a picture of.');
    // (framed on the object, as setObjectView frames it: centred, a three-quarter view by default)
    if (args.camera !== null && st.camera && st.controls) {
      const B = meshBounds(D.mesh);
      const R = Math.max(0.2, Math.hypot(...B.size) / 2) * (args.distance ?? 2.6);
      const dir = { front: [0, 0.15, 1], back: [0, 0.15, -1], left: [-1, 0.15, 0], right: [1, 0.15, 0], top: [0.001, 1, 0.001], bottom: [0.001, -1, 0.001], threeQuarter: [0.6, 0.45, 0.8] }[args.camera ?? 'threeQuarter'] ?? [0.6, 0.45, 0.8];
      const l = Math.hypot(...dir) || 1;
      const c = [0, B.size[1] / 2, 0];
      st.controls.target.set(...c);
      st.camera.position.set(c[0] + (dir[0] / l) * R, c[1] + (dir[1] / l) * R, c[2] + (dir[2] / l) * R);
      st.controls.update?.();
    }
    // (after the next frame is drawn: its drawing buffer is still there in the same task)
    await new Promise((r) => (globalThis.requestAnimationFrame ? requestAnimationFrame(() => r()) : r()));
    if (typeof st.frame === 'function') st.frame();
    const width = Math.min(1600, args.width ?? 800, cv.width || 800);
    const h = Math.round((((cv.height || width) * width) / (cv.width || width)) || width);
    let url;
    if (width < cv.width && globalThis.document) {
      const c = document.createElement('canvas');
      c.width = width;
      c.height = h;
      c.getContext('2d').drawImage(cv, 0, 0, width, h);
      url = c.toDataURL('image/jpeg', 0.82);
    } else url = cv.toDataURL('image/jpeg', 0.82);
    const regions = (D.mesh.regions ?? []).map((r, k) => ({ index: k, name: r.name ?? null, material: r.material ?? null, center: regionCenter(D.mesh, k) }));
    return { image: url, width, height: h, object: D.entry.name, regions, merged: D.mesh.regions.length === 1 };
  },
  async setObjectView(args = {}) {
    const { st, P, D } = await docOf(this, args);
    if (args.section) P.section(args.section);
    if (args.view) {
      if (!st.tools?.VIEW_MODES?.[args.view] && st.tools) throw new Error(`No view "${args.view}" (${Object.keys(st.tools.VIEW_MODES).join(', ')}).`);
      st.tools?.setView?.(args.view);
    }
    if (args.camera && st.camera && st.controls) {
      const B = meshBounds(D.mesh);
      const r = Math.max(0.2, Math.hypot(...B.size) / 2) * (args.distance ?? 2.6);
      const dir = { front: [0, 0.15, 1], back: [0, 0.15, -1], left: [-1, 0.15, 0], right: [1, 0.15, 0], top: [0.001, 1, 0.001], bottom: [0.001, -1, 0.001], threeQuarter: [0.6, 0.45, 0.8] }[args.camera] ?? args.camera;
      const l = Math.hypot(...dir) || 1;
      const c = [0, B.size[1] / 2, 0];
      st.controls.target.set(...c);
      st.camera.position.set(c[0] + (dir[0] / l) * r, c[1] + (dir[1] / l) * r, c[2] + (dir[2] / l) * r);
      st.controls.update?.();
    }
    return { object: D.entry.name, section: P.active?.(), view: st.tools?.state?.view ?? args.view ?? null, camera: args.camera ?? null };
  },
};
