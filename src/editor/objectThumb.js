/**
 * A library object's picture (FEAT-270): the one the Open dialog shows, the bake writes beside each object
 * (scripts/objectThumbs.mjs, tools/objectThumbs.html) and the editor writes when it saves one: the editor's
 * stage (render/stage.js thumb: its studio light, queued one a frame), the camera framing the WHOLE object
 * (its bounds' sphere in the narrower view angle, from a three-quarter view: editor/focusFrame.js frameSphere).
 * The numbers: src/files/rules/objectThumbs.json.
 *
 *   thumbFrame(box, aspect)        the camera: { position, target, radius, distance, fov, near, far } (pure)
 *   thumbOptions({ size })         the stage's thumb options (its size, background, type, quality, frame)
 *   thumbKey(id, rev)              the key this browser keeps an object's picture under (the store's thumbs)
 *   liveThumb(store, id, rev, o)   a picture for an object without a picture file: kept in this browser, drawn
 *                                  the first time (its model loaded as the world draws it), a few at a time
 *
 * An object composed of others (FEAT-303: a city building's file is its ground slab, its facades, windows, doors and
 * roof are pieces of buildings/city/parts laid by its layout, as the world builds it: models/buildingFile.js assembled)
 * is pictured composed: its model with each piece's model laid in where its layout says, for the context of the whole
 * building (every storey, roofed, seen from outside: pictureCtx). An object made by its design with no model file
 * (FEAT-303: a water prop's layout with parameters) is built from its layout's shapes (designedModel).
 *
 *   pictureCtx(entry)              the layout's context a picture is drawn for (its parameters' defaults; a city
 *                                  building's storeys, as world/gen/city/cityFiles.js fileCtx has them)
 *   composedParts(entry, ctx)      its layout's pieces of other objects: [{ object, matrix }] (pure)
 *   composedBounds(entry, boxOf)   its bounds with them laid in (boxOf(id) → a piece's { min, max }) (pure)
 *   designedShapes(entry, ctx)     a design-made object's shapes (its layout's boxes, cylinders, wedges) (pure)
 *   designedModel(entry)           those as a three group (null: none)
 *   voxelParts(entry)              its parts tagged `hidden` that double a drawn part ("Canvas (voxels)" of "Canvas": the
 *                                  world's voxels only, never drawn): their names (pure)
 *   hideVoxelParts(g, entry)       its model with those parts' meshes hidden, as the world draws it (models/buildingFile.js
 *                                  assembledDrawing leaves them out; WP-PICFIX: the drone camp's pieces showed their voxel
 *                                  blocks over the drawn tents and sandbags). A hidden part with no drawn part of its name
 *                                  stays: it stands for what another drawer draws (the mast foot's "Mast (voxels)" the radio
 *                                  mast render/campPower.js draws), the picture's only sight of it.
 *
 * An animal head (FEAT-354, WP-DOGTHUMB: an entry's `animalHead`, objects/animalHead.js; no model, no pieces, no shapes) is
 * built as human.html builds it (render/dogHead.js loadDogHead: its sculpt's masses, or its own model file, in the apes'
 * coat), its cloth preset the rules' (src/files/rules/headCloth.json presets[animalHead.cloth]).
 *
 *   animalHeadModel(entry, o)      → Promise of that head's three group (null: not an animal head)
 *
 * The other objects made by their design with no model file (FEAT-270, FEAT-303, WP-DESIGNTHUMBS: the head presets, the ICT
 * head, teeth, tongues, the outfits, the figure, the water wheel, the frigate's cabin light) are built as human.html builds
 * them and framed so the whole of each shows (a head its head, teeth and a tongue the open mouth, an outfit the whole
 * figure): editor/designedThumb.js designedPlan, designedScene, its numbers the rules' `designed`.
 */
import * as THREE from 'three';
import RULES from '../files/rules/objectThumbs.json' with { type: 'json' };
import { frameSphere } from './focusFrame.js';
import { mat } from '../render/materials.js';
import { layoutParts, layoutPoints, layoutContext, layoutShapes } from '../rig/rigLayout.js';

export const THUMB_RULES = RULES;

/** The camera's place to see box ({ min, max }) whole in a picture of this aspect (width / height). */
export function thumbFrame(box, aspect = RULES.width / RULES.height, rules = RULES) {
  const f = frameSphere(box, rules.dir, rules.fovDeg, aspect, { margin: rules.margin, minRadius: rules.minRadius, minElevationDeg: rules.minElevationDeg, defaultDir: rules.dir });
  return { ...f, fov: rules.fovDeg, near: Math.max(f.radius * rules.nearShare, f.distance - f.radius * 1.5), far: f.distance + f.radius * rules.farTimes };
}

/** The stage's thumb options for an object's picture (size: a square of that many pixels instead of the rules' width × height). */
export function thumbOptions({ size = null, rules = RULES } = {}) {
  return {
    width: size ?? rules.width,
    height: size ?? rules.height,
    background: rules.background,
    type: rules.type,
    quality: rules.quality,
    frame: (box, aspect) => thumbFrame(box, aspect, rules),
  };
}

/** The key an object's picture is kept under in this browser (its rev: a newer object, a new picture). */
export const thumbKey = (id, rev = 0) => `object:${id}@${rev ?? 0}`;

/* ------------------------------------------------------------------ the live pictures (a browser) */

const live = { running: 0, waiting: [] };
/** fn run when fewer than `max` are running (wanted(): still wanted when its turn comes, else skipped). */
function limited(max, fn, wanted) {
  return new Promise((resolve, reject) => {
    const go = () => {
      if (!wanted()) return void (resolve(null), next());
      live.running++;
      fn()
        .then(resolve, reject)
        .finally(() => (live.running--, next()));
    };
    const next = () => {
      while (live.running < max && live.waiting.length) live.waiting.shift()();
    };
    live.waiting.push(go);
    next();
  });
}

/**
 * An object's picture for a tile with no picture file: this browser's copy (store.thumb), else its model loaded as
 * the world draws it (render/importedModels.js) and pictured by the stage, then kept. → a data URL, or null (not
 * wanted any more, or it could not be loaded). o: { wanted() (the tile still shown), draw(id) (a test's) }.
 */
export async function liveThumb(store, id, rev = 0, { wanted = () => true, draw = null, rules = RULES } = {}) {
  const key = thumbKey(id, rev);
  const kept = await store.thumb?.(key).catch?.(() => null);
  if (kept) return kept;
  return limited(
    rules.live.concurrent,
    async () => {
      try {
        const url = await (draw ?? drawObject)(id, rules);
        if (url) await store.putThumb?.(key, url).catch?.(() => {});
        return url ?? null;
      } catch (e) {
        console.warn('object picture', id, e?.message ?? e);
        return null;
      }
    },
    wanted,
  );
}

/* ------------------------------------------------------------------ composed and design-made objects (FEAT-303) */

/** Its layout (the older table, an array with its turns in radians, read as parts: models/buildingFile.js placedPieces). */
const layoutOfEntry = (E) => (Array.isArray(E?.layout) ? { parts: E.layout.map((q) => ({ ...q, ...(q.rot ? { rot: q.rot.map((r) => (r * 180) / Math.PI) } : {}) })) } : E?.layout ?? null);

/** The layout's context a picture is drawn for: its parameters' defaults; a city building whole (every storey, roofed, from outside). */
export function pictureCtx(E) {
  const ctx = { ...layoutContext(E?.params ?? {}, {}), h: 0.1, coarse: false, fine: false, inside: false };
  const G = E?.generator?.model === 'cityBuilding' ? { ...(E.generator.params ?? {}) } : null;
  const floors = G?.floors ?? E?.plan?.floors;
  const floorH = G?.floorH ?? E?.plan?.floorH;
  if (floors > 0 && floorH > 0) {
    // (as world/gen/city/cityFiles.js fileCtx: its storeys' frames over its origin, the ground floor's top)
    const lay = layoutOfEntry(E);
    const y0 = lay?.points?.origin ? layoutPoints({ layout: lay }, 'origin')[0]?.position[1] ?? 0 : 0;
    Object.assign(ctx, { roofed: true, yTop: y0 + floors * floorH });
    for (let k = 0; k < floors; k++) Object.assign(ctx, { [`f${k}`]: true, [`y${k}`]: y0 + k * floorH, ...(k === floors - 1 ? { [`t${k}`]: true } : {}) });
  }
  return ctx;
}

/** Its layout's pieces of other library objects, placed: [{ object, matrix (column-major 4 × 4, its file's frame) }]. */
export function composedParts(E, ctx = pictureCtx(E)) {
  const lay = layoutOfEntry(E);
  if (!lay?.parts?.length) return [];
  return layoutParts({ layout: lay }, ctx)
    .filter((P) => P.object && !P.model && !P.shape)
    .map((P) => ({ object: P.object, matrix: P.matrix }));
}

const corners = (b) => [0, 1, 2, 3, 4, 5, 6, 7].map((k) => [k & 1 ? b.max[0] : b.min[0], k & 2 ? b.max[1] : b.min[1], k & 4 ? b.max[2] : b.min[2]]);
const placeAt = (m, [x, y, z]) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];

/**
 * Its bounds with its pieces laid in (each placed by its middle, as the world lays it: models/buildingFile.js assembled);
 * boxOf(id) → a piece's { min, max } (its entry's shape), null when unknown. → { min, max } or null.
 */
export function composedBounds(E, boxOf, ctx = pictureCtx(E)) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  const add = (p) => p.forEach((v, a) => ((lo[a] = Math.min(lo[a], v)), (hi[a] = Math.max(hi[a], v))));
  if (E?.shape?.min && E?.shape?.max && E.main !== null) corners(E.shape).forEach(add);
  for (const P of composedParts(E, ctx)) {
    const b = boxOf(P.object);
    if (!b) continue;
    const mid = b.min.map((v, a) => (v + b.max[a]) / 2);
    for (const c of corners({ min: b.min.map((v, a) => v - mid[a]), max: b.max.map((v, a) => v - mid[a]) })) add(placeAt(P.matrix, c));
  }
  for (const S of designedShapes(E, ctx)) corners(shapeBox(S)).forEach(add);
  return lo[0] <= hi[0] ? { min: lo, max: hi } : null;
}

/** A design-made object's shapes (its layout's boxes, cylinders, wedges, for its parameters' defaults): the voxelizer's prims. */
export function designedShapes(E, ctx = pictureCtx(E)) {
  const lay = layoutOfEntry(E);
  return lay?.parts?.length ? layoutShapes({ layout: lay }, ctx) : [];
}

/** A shape's box ({ min, max }): a box's own, a cylinder's round its ends, a custom one's bounds. */
function shapeBox(S) {
  if (S.min && S.max) return { min: S.min, max: S.max };
  if (S.a && S.b) return { min: S.a.map((v, k) => Math.min(v, S.b[k]) - S.r), max: S.a.map((v, k) => Math.max(v, S.b[k]) + S.r) };
  return { min: S.bounds[0], max: S.bounds[1] };
}

/** Those shapes as a three group (a cylinder along its ends, a box or a custom shape as its box), in their colours; null: none. */
export function designedModel(E, ctx = pictureCtx(E)) {
  const shapes = designedShapes(E, ctx);
  if (!shapes.length) return null;
  const g = new THREE.Group();
  g.name = `designed:${E.id}`;
  for (const S of shapes) {
    const col = new THREE.Color(...(Array.isArray(S.color) ? S.color : [0.6, 0.6, 0.6]));
    const material = mat('plasticMatte', { color: col, rough: 0.8 });
    let m;
    if (S.shape === 'cylinder') {
      const a = new THREE.Vector3(...S.a), b = new THREE.Vector3(...S.b);
      const len = a.distanceTo(b);
      m = new THREE.Mesh(new THREE.CylinderGeometry(S.r, S.r, len, 20), material);
      m.position.copy(a).add(b).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    } else {
      const B = shapeBox(S);
      const size = B.max.map((v, k) => Math.max(1e-3, v - B.min[k]));
      m = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
      m.position.set(...B.min.map((v, k) => v + size[k] / 2));
    }
    m.name = S.part ?? S.shape;
    g.add(m);
  }
  return g;
}

/**
 * Its parts tagged `hidden` (voxels only: the world builds them, never draws them) that double a drawn part of its name
 * ("Canvas (voxels)" beside "Canvas"), by their names in its model (the part's name less its "object / ").
 */
export function voxelParts(E) {
  const name = (p) => String(p?.name ?? '').replace(/^object \/ /, '');
  const hidden = (p) => (p?.tags ?? []).includes('hidden');
  const drawn = new Set((E?.parts ?? []).filter((p) => !hidden(p)).map(name));
  return new Set((E?.parts ?? []).filter((p) => hidden(p) && drawn.has(name(p).replace(/ \(voxels\)$/, ''))).map(name));
}

/** Its model with its voxel-only parts' meshes hidden (a mesh whose every material is one of them): as the world draws it. → g. */
export function hideVoxelParts(g, E) {
  const hid = voxelParts(E);
  if (!g || !hid.size) return g;
  g.traverse((o) => {
    if (!o.isMesh) return;
    const ms = Array.isArray(o.material) ? o.material : [o.material];
    if (ms.length && ms.every((m) => hid.has(m?.name))) o.visible = false;
  });
  return g;
}

/** Its model with its layout's pieces laid in (each piece's model as the world draws it, placed by its middle, its voxel-only parts left out). */
async function composedModel(E, g, load, entryOf = async () => null) {
  const parts = composedParts(E);
  if (!parts.length) return g;
  const ids = [...new Set(parts.map((P) => P.object))];
  const models = new Map(
    await Promise.all(
      ids.map(async (pid) => {
        const m = await load(pid).catch(() => null);
        // (a clone of it hidden so, not the cached model the world draws)
        const c = m ? m.clone(true) : null;
        return [pid, c ? hideVoxelParts(c, await Promise.resolve(entryOf(pid)).catch(() => null)) : null];
      }),
    ),
  );
  const G = new THREE.Group();
  G.name = `composed:${E.id}`;
  if (g) G.add(g);
  const mids = new Map();
  for (const P of parts) {
    const m = models.get(P.object);
    if (!m) continue;
    // (its middle by its whole model, hidden parts too: as models/buildingFile.js places a piece by its mesh's middle)
    if (!mids.has(P.object)) mids.set(P.object, new THREE.Box3().setFromObject(m).getCenter(new THREE.Vector3()));
    const at = new THREE.Group();
    at.matrixAutoUpdate = false;
    at.matrix.fromArray(P.matrix);
    const c = m.clone(true);
    c.position.sub(mids.get(P.object));
    at.add(c);
    G.add(at);
  }
  return G;
}

/**
 * An animal head's model (FEAT-354, WP-DOGTHUMB): the entry's `animalHead` built as human.html builds it (render/dogHead.js
 * loadDogHead: its sculpt's masses, or its model file read from the object's folder), the cloth preset its `cloth` names
 * (src/files/rules/headCloth.json presets). → Promise of a three group (its mesh in the apes' coat), or null (not an animal
 * head). o: { fetch, base (the library's url: objects/animalHead.js's default) }.
 */
export async function animalHeadModel(E, { fetch: F = globalThis.fetch, base } = {}) {
  if (!E?.animalHead) return null;
  const [{ registerAnimalHead }, { loadDogHead }, { HEAD_CLOTH }] = await Promise.all([import('../objects/animalHead.js'), import('../render/dogHead.js'), import('../sim/headCloth.js')]);
  const id = base ? registerAnimalHead(E, base) : registerAnimalHead(E);
  if (!id) throw new Error(`${E.id}: an animal head outside anatomy/animal-heads/`);
  const P = HEAD_CLOTH.presets?.[E.animalHead.cloth];
  if (!P) throw new Error(`${E.id}: no cloth preset "${E.animalHead.cloth}" (src/files/rules/headCloth.json presets)`);
  const D = await loadDogHead({ ...P, object: id }, { fetch: F });
  D.group.updateMatrixWorld(true);
  return D.group;
}

/** An object's model (as the world draws it; composed of its pieces; built from its design; or an animal head) pictured by the editor's stage. → a data URL. */
export async function drawObject(id, rules = RULES) {
  const [{ loadImportedModel }, { editorStage }, { modelStore }] = await Promise.all([import('../render/importedModels.js'), import('../render/stage.js'), import('../objects/modelStore.js')]);
  const E = await modelStore().get(id).catch(() => null);
  // (an animal head: its own builder, its model file too when it names one, not the plain imported model)
  if (E?.animalHead) return editorStage().thumb(await animalHeadModel(E), thumbOptions({ rules }));
  // (made by its design with no model file: a head preset, the ICT head, teeth, a tongue, an outfit, the figure, the water
  // wheel, the cabin light, built as human.html builds it and framed so the whole of it shows: editor/designedThumb.js)
  if (E?.design?.from) {
    const { designedPlan, designedScene } = await import('./designedThumb.js');
    const plan = designedPlan(E);
    if (plan) {
      const S = await designedScene(E, plan);
      const R = S.rules ?? rules;
      const o = thumbOptions({ rules: R });
      if (S.box) o.frame = (_b, aspect) => thumbFrame(S.box, aspect, R);
      try {
        return await editorStage().thumb(S.group, o);
      } finally {
        S.dispose?.();
      }
    }
  }
  const loaded = E?.main === null || (E && !(E.files ?? []).length) ? null : await loadImportedModel(id);
  // (its voxel-only parts left out, as the world draws it: WP-PICFIX)
  const own = loaded && voxelParts(E).size ? hideVoxelParts(loaded.clone(true), E) : loaded;
  const designed = E ? designedModel(E) : null;
  let g = E ? await composedModel(E, own, (pid) => loadImportedModel(pid), (pid) => modelStore().get(pid)) : own;
  if (designed) {
    if (!g) g = designed;
    else g.add(designed);
  }
  if (!g) throw new Error(`${id}: no model, no pieces and no shapes`);
  g.updateMatrixWorld(true);
  return editorStage().thumb(g, thumbOptions({ rules }));
}
