/**
 * The AI assistant's tools done in the page (PLAN3 FM): editor/assistantTools.js's table
 * implemented through the editor's own commands and its undo (editor/editor.js snapshot, rebuild,
 * select, doUndo; the Terrain mode's strokes, world/gen/terrain/terrainLayer.js; the agents' and the clips'
 * libraries, ai/agents.js, ai/customAnims.js; the film script, cinema/filmScript.js).
 *
 *   const api = new AssistantApi(editor);
 *   await api.call('getSelection');
 *   const p = await api.call('placeObject', { type: 'crate', x: 4, z: 6 });  // a preview: nothing changes
 *   await api.call('applyPreview', { previewId: p.previewId });           // done: one undo step
 *   await api.call('undo');
 *
 * An edit tool plans its change on a copy of what it changes (the scene as undo keeps it, the
 * library) to preview it: what would change (its summary, the fields before and after) and a ghost
 * in the view (a box where an object would go, a ring where a brush would paint). Applied, the same
 * plan runs on the real thing between the editor's snapshot and its rebuild (an edit of a library:
 * an undo entry of its own on the editor's stack), so Ctrl+Z takes it back as any edit.
 *
 * api.on(fn): fn({ type: 'call' | 'preview' | 'applied' | 'discarded', ... }) (the Assistant pane).
 * api.confirmRemote: an edit asked with apply: true from the MCP bridge waits for the user's Apply.
 */
import { TOOLS, toolNamed, checkArgs, FORESTS, helpTopics } from './assistantTools.js';
export { helpTopics };
import { MODELS, defaultParams, resolveParams } from '../models/index.js';
import { flattenObjects, isPlace, uniquifyPlaces, placeKeys, rotationMatrix } from '../models/composite.js';
import { GROUPS } from './editor.js';
import { studioMethods, studioPlans, STUDIO_LIBRARY } from './assistantStudio.js';
import { scriptMethods, scriptPlans, scriptLibrary, SCRIPT_EDITS } from './assistantScripts.js';
import { logicMethods, logicPlans } from '../logic/logicTools.js';
import { transportMethods, transportPlans } from './assistantTransport.js';
import { waterMethods, waterPlans } from './assistantWater.js';
import { groundMethods } from './assistantGround.js';
import { woundMethods } from './assistantWounds.js';
import { bandagePlans, BANDAGE_LIBRARY } from './assistantBandages.js';
import { emotionMethods } from './assistantEmotions.js';
import { cityTrafficMethods, cityTrafficPlans } from './assistantCityTraffic.js';
import { authoringMethods, authoringPlans, AUTHORING_LIBRARY } from './assistantAuthoring.js';
import { libraryFileMethods, libraryFilePlans, LIBRARY_FILE_EDITS, itemsTarget, itemsPutter } from './assistantLibrary.js';
import { objectMethods, objectPlans, objectTarget, objectPart, applyObject, OBJECT_LIBRARY } from './assistantObjects.js';
import { rigEventMethods, rigEventPlans, RIG_EVENT_LIBRARY } from '../rig/rigEvents.js';
import { rigDetailMethods, rigDetailPlans, RIG_DETAIL_LIBRARY } from '../rig/rigDetail.js';
import { rigTuningMethods, rigTuningPlans, RIG_TUNING_LIBRARY } from '../rig/rigTuningTools.js';
import { rigLayoutMethods, rigLayoutPlans, RIG_LAYOUT_LIBRARY } from '../rig/rigLayoutEdit.js';
import { speechMethods, speechPlans, SPEECH_LIBRARY } from './assistantSpeech.js';
import { sceneMethods, scenePlans, SCENE_TOOL_LIBRARY } from './assistantSceneTools.js';
import { generateMethods } from './assistantGenerate.js';
import { worldMethods } from './assistantWorld.js';
import { lipSyncMethods } from './assistantLipsync.js';
import { rigToolMethods } from './assistantRigTools.js';
import { libraryEntries, getEntry } from '../objects/modelLibrary.js';
import { paramSpecs, setParam } from '../objects/fileParams.js';
import { worldRouteNet, waypointProps as waypointPropsFn, showcaseKind } from '../world/transport/routes/routeNet.js';
import { importedParams, rigAnimalParams } from '../models/importedObject.js';
import { stampAirportStation } from '../world/transport/routes/transitRoutes.js';
import { objectLooks, lookedId, splitLook } from '../objects/objectLooks.js';
import { notesOf, setNotes, notePosition, objectIndex, ensureUid, filterNotes, noteBrief, findNote, addNote, replyNote, resolveNote, notesContext, RIG_PARTS } from './annotations.js';

const r2 = (v) => Math.round(v * 100) / 100;
const label = (type) => (MODELS[type]?.label ?? type).replace(/ \(.*\)$/, '');
const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

/** What changed between two JSON values: [{ path, from, to }] (at most max of them). */
export function diffJson(a, b, path = '', out = [], max = 40) {
  if (out.length >= max) return out;
  if (JSON.stringify(a) === JSON.stringify(b)) return out;
  const isObj = (v) => v && typeof v === 'object';
  if (isObj(a) && isObj(b) && Array.isArray(a) === Array.isArray(b)) {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const k of keys) diffJson(a[k], b[k], Array.isArray(a) ? `${path}[${k}]` : path ? `${path}.${k}` : k, out, max);
    return out;
  }
  const short = (v) => {
    const s = JSON.stringify(v);
    return s && s.length > 160 ? `${s.slice(0, 157)}…` : v;
  };
  out.push({ path, from: short(a), to: short(b) });
  return out;
}

/** A box round an object's place (world metres) for its ghost: [cx, cy, cz, sx, sy, sz]. */
function ghostBox(node, groundY = 0) {
  const p = resolveParams(MODELS[node.type] ?? { params: {} }, node.params ?? {});
  const sx = +(p.length ?? p.width ?? p.size ?? 1.2) || 1.2;
  const sz = +(p.depth ?? p.thickness ?? p.width ?? p.size ?? 1.2) || 1.2;
  const sy = +(p.height ?? p.size ?? 1.8) || 1.8;
  const y = (typeof node.y === 'number' ? node.y : 0) + groundY;
  return { box: [node.x ?? 0, y + sy / 2, node.z ?? 0, Math.min(sx, 60), Math.min(sy, 40), Math.min(sz, 60)], turn: node.rotation ?? 0 };
}

export class AssistantApi {
  /**
   * ed: the editor (editor/editor.js; or any object with its ctx, sel, entries(), snapshot(),
   * rebuild(), select(), selectNode(), doUndo(), doRedo(), pushUndo()). o: { fetchText(url) (help),
   * storage (the libraries' localStorage) }.
   */
  constructor(ed, o = {}) {
    this.ed = ed;
    this.o = o;
    this.pending = new Map();
    this.seq = 0;
    this.listeners = new Set();
    this.confirmRemote = false;
    this.tools = TOOLS;
  }
  on(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  emit(e) {
    for (const f of this.listeners) {
      try {
        f(e);
      } catch (err) {
        console.warn('assistant listener', err);
      }
    }
  }

  /**
   * A tool called: its arguments checked, then done. → its result (JSON-able), or { error }.
   * opts.source: 'ollama' | 'remote' (the MCP bridge) | 'user'.
   */
  async call(name, args = {}, opts = {}) {
    const T = toolNamed(name);
    if (!T) return { error: `No tool "${name}". The tools: ${TOOLS.map((t) => t.name).join(', ')}.` };
    args = args && typeof args === 'object' ? args : {};
    const bad = checkArgs(T.input, args);
    if (bad.length) return { error: `Arguments: ${bad.join('; ')}` };
    this.emit({ type: 'call', name, args, source: opts.source });
    try {
      if (T.kind !== 'edit') return await this[name](args, opts);
      return await this.edit(T, args, opts);
    } catch (e) {
      return { error: String(e?.message ?? e) };
    }
  }

  /** Place real scene objects for the procedural components generated at a waypoint of a route network. */

  // ------------------------------------------------------------------ edits: preview, apply

  async edit(T, args, opts) {
    const wait = args.apply && opts.source === 'remote' && this.confirmRemote;
    if (!args.apply || wait) {
      const P = await this.preview(T, args);
      if (wait) P.waitingForUser = 'The user applies or discards it in the editor’s Assistant pane.';
      return P;
    }
    return this.apply(T, args);
  }
  /** The plan run on a copy: what would change, nothing changed. */
  async preview(T, args) {
    const plan = this.plans[T.name];
    const target = await this.target(T.name, true, args);
    const before = clone(this.part(target));
    const r = await plan.call(this, args, target);
    const changes = diffJson(before, this.part(target));
    const previewId = `p${++this.seq}`;
    // (an object's mesh, PLAN3 GE: the result shown on the Objects' stage in its place)
    if (target.obj) this.showObjectPreview(target);
    const P = { preview: true, previewId, tool: T.name, summary: r.summary, changes, ghost: r.ghost ?? null, note: 'Nothing changed yet: applyPreview (or the same call with apply: true) does it as one undo step.' };
    this.pending.set(previewId, { name: T.name, args: { ...args, apply: undefined }, summary: r.summary, ghost: r.ghost });
    this.showGhost(r.ghost);
    this.emit({ type: 'preview', ...P, args });
    return P;
  }
  /** The plan run on the real thing: one undo step. */
  async apply(T, args) {
    const ed = this.ed;
    const C = ed.ctx;
    const plan = this.plans[T.name];
    const lib = libraryOf(T.name, args);
    let r;
    // (an object's mesh in 📦 Objects, PLAN3 GE: one step of its undo and of the editor's)
    if (lib === 'object') r = await applyObject(this, T, args);
    else if (lib) {
      const target = await this.target(T.name, false, args);
      const before = clone(this.part(target));
      r = await plan.call(this, args, target);
      const after = clone(this.part(target));
      const put = await this.putter(lib, { before, after });
      await put(after);
      if (r.afterApply) await r.afterApply();
      const entry = { label: r.summary, undo: () => put(clone(before)), redo: () => put(clone(after)) };
      if (ed.pushUndo) ed.pushUndo(entry);
      else (ed.undo ??= []).push(entry);
    } else {
      const target = await this.target(T.name, false, args);
      ed.snapshot();
      try {
        r = await plan.call(this, args, target);
      } catch (e) {
        ed.undo.pop(); // (nothing done: no undo step)
        throw e;
      }
      if (r.weatherOnly) (C.applyWeather?.(), ed.files?.changed?.());
      else if (r.filmOnly) (ed.files?.changed?.(), ed.cinema?.renderMovie?.(), ed.cinema?.pane?.render?.());
      else {
        if (r.select !== undefined) r.select === null ? (ed.sel = -1) : ed.selectNode(r.select);
        ed.rebuild();
      }
    }
    this.clearGhost();
    const out = { applied: true, tool: T.name, summary: r.summary, undo: 'One undo step: the undo tool (or Ctrl+Z) takes it back.', ...(r.result ?? {}) };
    this.emit({ type: 'applied', ...out });
    return out;
  }
  /** What a tool changes, live or a copy: { scene, weather } or { lib } or { clips }. */
  async target(name, copy, args = {}) {
    const C = this.ed.ctx;
    const lib = libraryOf(name, args);
    if (lib === 'agents') {
      const { ensureLibrary } = await import('../ai/agents.js');
      return { lib: ensureLibrary(this.o.storage), live: !copy };
    }
    if (lib === 'groups') {
      const { ensureGroups } = await import('../ai/groups.js');
      return { lib: ensureGroups(this.o.storage), live: !copy };
    }
    if (lib === 'clips') {
      const { loadCustom } = await import('../ai/customAnims.js');
      return { clips: loadCustom(this.o.storage) };
    }
    // (the Story library's storylines and their conversations: PLAN3 FT's script tools)
    if (lib === 'stories') {
      const { loadStories } = await import('../story/story.js');
      return { lib: loadStories(this.o.storage), live: !copy };
    }
    // (the factions, FEAT-268: ai/factions.js, the file's with the browser's edits; a copy, put in place whole)
    if (lib === 'factions') {
      const { loadFactions } = await import('../ai/factions.js');
      return { lib: loadFactions(this.o.storage), live: !copy };
    }
    // (the material library: render/materialLibrary.js)
    if (lib === 'materials') {
      const { loadMaterialLibrary } = await import('../render/materialLibrary.js');
      return { lib: loadMaterialLibrary(this.o.storage), live: !copy };
    }
    // (a rig item's animations and events: rig/rigEvents.js)
    if (lib === 'rigEvents') {
      const { loadRigEvents } = await import('../rig/rigEvents.js');
      const all = loadRigEvents(this.o.storage);
      return { lib: copy ? JSON.parse(JSON.stringify(all)) : all, live: !copy };
    }
    // (Rig VFX particle effects: rig/vfx.js)
    if (lib === 'vfx') {
      const { ensureVfxLibrary } = await import('../rig/vfx.js');
      const all = ensureVfxLibrary(this.o.storage);
      return { lib: copy ? JSON.parse(JSON.stringify(all)) : all, live: !copy };
    }
    // (text lines with text-to-speech: audio/speechLines.js)
    if (lib === 'speechLines') {
      const { loadSpeechLines } = await import('../audio/speechLines.js');
      const all = loadSpeechLines(this.o.storage);
      return { lib: copy ? JSON.parse(JSON.stringify(all)) : all, live: !copy };
    }
    // (the library files' edits (PLAN3 FW): every library they touch, and the objects the file names)
    if (lib === 'items') return itemsTarget(this, args, !copy);
    if (lib === 'object') return objectTarget(this, args, copy);
    // (the scene's notes: a copy either way, put in place whole: editor/annotations.js)
    if (lib === 'notes') return { notes: clone(notesOf(C.scene)), live: !copy };
    const W = C.weatherHere?.() ?? C.weather?.();
    if (!copy) return { scene: C.scene, weather: W };
    const scene = JSON.parse(JSON.stringify({ ...C.scene, weather: C.weather?.(), voxelScale: undefined }));
    // (the weather where you are: the scene's, or a place's own)
    let weather = scene.weather;
    if (W && W !== C.weather?.()) {
      const k = Object.keys(C.scene.zones ?? {}).find((z) => C.scene.zones[z]?.weather === W);
      weather = k ? scene.zones[k].weather : clone(W);
    }
    return { scene, weather };
  }
  part(t) {
    if (t.obj) return objectPart(t);
    return t.lib ?? t.clips ?? t.notes ?? { scene: t.scene, weather: t.weather === t.scene?.weather ? undefined : t.weather };
  }
  /** A planned mesh shown on the Objects' stage in the object's place (cleared with the ghost). */
  showObjectPreview(t) {
    const st = t.obj.st;
    if (!st?.previewMesh) return;
    this.objPreview = st;
    st.previewMesh(t.obj.mesh)?.catch?.((e) => console.warn('assistant: object preview', e));
  }
  /** (v) => a library put in place, at once (undo and redo call it as they do a scene's). */
  async putter(kind, opts = {}) {
    if (kind === 'items') return itemsPutter(this, opts);
    if (kind === 'notes')
      return (v) => {
        setNotes(this.ed.ctx.scene, clone(v));
        this.ed.files?.changed?.();
        this.ed.annotations?.refresh?.();
      };
    if (kind === 'agents') {
      const { saveLibrary, loadLibrary } = await import('../ai/agents.js');
      return (v) => {
        const was = loadLibrary(this.o.storage).find((a) => a.name === this.ed.rigAgent);
        saveLibrary(v, this.o.storage);
        // (the Rig's copy read again, its name in the bar; the agent it shows put on its figure again, his new
        // definition whole: a body, looks or clothes changed by a tool show at once)
        try {
          const rig = this.ed.stages?.rig;
          rig?.agents?.reload?.();
          const shown = this.ed.rigAgent;
          const now = v.find((a) => a.name === shown);
          if (rig && now) {
            // (the sculpt mode open on him and only his body changed: set on him there, live (its bare body is not
            // made again); his brush strokes made there by the tool (keepSculpt): as they are; else put on him whole)
            const S = globalThis.window?.rigSculpt;
            const strip = (a) => JSON.stringify({ ...a, body: null });
            const onlyBody = S && was && strip(was) === strip(now);
            const sameSculpt = JSON.stringify(was?.body?.sculpt ?? null) === JSON.stringify(now.body?.sculpt ?? null);
            // (another agent changed, not the one shown: he is left as he is)
            if (was && JSON.stringify(was) === JSON.stringify(now)) void 0;
            else if (onlyBody && this.keepSculpt) void 0;
            else if (onlyBody && sameSculpt) S.setDesign(now.body);
            else {
              S?.close();
              rig.selectAgent?.(shown);
            }
          }
          this.keepSculpt = false;
          if (this.ed.topBar) this.ed.showRigSelection?.();
        } catch (e) {
          console.warn('assistant: the Rig not refreshed', e);
        }
      };
    }
    if (kind === 'stories') {
      const { saveStories } = await import('../story/story.js');
      return (v) => {
        saveStories(v, this.o.storage);
        try {
          // (the Story page reads the library again when shown: now if it is)
          if (this.ed.mode === 'story') this.ed.stages?.story?.show?.();
        } catch (e) {
          console.warn('assistant: the Story page not refreshed', e);
        }
      };
    }
    if (kind === 'factions') {
      const { saveFactions } = await import('../ai/factions.js');
      return (v) => {
        saveFactions(v, this.o.storage);
        try {
          this.ed.stages?.story?.refresh?.();
          this.ed.stages?.groups?.reload?.();
        } catch (e) {
          console.warn('assistant: the factions not shown again', e);
        }
      };
    }
    if (kind === 'materials') {
      const { saveMaterialLibrary } = await import('../render/materialLibrary.js');
      return (v) => saveMaterialLibrary(v, this.o.storage);
    }
    if (kind === 'rigEvents') {
      const { saveRigEvents } = await import('../rig/rigEvents.js');
      return (v) => saveRigEvents(v, this.o.storage);
    }
    if (kind === 'vfx') {
      const { saveVfxLibrary } = await import('../rig/vfx.js');
      return (v) => saveVfxLibrary(v, this.o.storage);
    }
    if (kind === 'speechLines') {
      const { saveSpeechLines } = await import('../audio/speechLines.js');
      return (v) => {
        saveSpeechLines(v, this.o.storage);
        try {
          globalThis.__rigSpeechPanel?.reload?.();
        } catch {
          /* (no pane open) */
        }
      };
    }
    if (kind === 'groups') {
      const { saveGroups } = await import('../ai/groups.js');
      return (v) => {
        saveGroups(v, this.o.storage);
        try {
          this.ed.stages?.groups?.reload?.();
        } catch (e) {
          console.warn('assistant: the Groups not refreshed', e);
        }
      };
    }
    const { saveCustom, installCustom } = await import('../ai/customAnims.js');
    return (v) => {
      saveCustom(v, this.o.storage);
      installCustom(v);
    };
  }

  // ------------------------------------------------------------------ the ghost in the view

  showGhost(g) {
    this.o.ghost?.show?.(g);
    const v = this.ed.ctx?.view;
    if (!v?.root || !g || !globalThis.document) return;
    import('./assistantGhost.js').then(({ drawGhost }) => (this.ghostObj = drawGhost(v.root, g, this.ghostObj, (x, z) => this.groundY(x, z)))).catch((e) => console.warn('assistant ghost', e));
  }
  clearGhost() {
    this.o.ghost?.clear?.();
    if (this.objPreview) (this.objPreview.previewMesh?.(null), (this.objPreview = null));
    if (this.ghostObj) this.ghostObj.visible = false;
  }
  /**
   * The ground at a point of the world (m), from the world as built: the first air over solid from
   * the bottom up (where an object without a height stands: on the ground, not on a roof over it).
   */
  groundY(x, z) {
    const w = this.ed.ctx?.sim?.world;
    if (!w?.mat || !w.idx) return 0;
    const col = (cx, cz) => {
      if (cx < 0 || cz < 0 || cx >= w.nx || cz >= w.nz) return Infinity;
      // (with room to stand over it: the hollow under a terrain's shell (its base thicker than its shell), a cellar's crawl
      // space, are not the ground: PLAN3 FR, the test drive's casualty put under the farmhouse's yard)
      const room = Math.max(2, Math.round(1.2 / w.h));
      for (let y = 1; y < w.ny; y++) {
        if (w.mat[w.idx(cx, y, cz)] || !w.mat[w.idx(cx, y - 1, cz)]) continue;
        let free = true;
        for (let k = 1; k < room && y + k < w.ny; k++) if (w.mat[w.idx(cx, y + k, cz)]) (free = false), (k = room);
        if (free) return y * w.h;
      }
      return Infinity;
    };
    // (the lowest round it, a metre each way: beside a wall, the floor it stands on, not the wall's top)
    const d = Math.max(1, Math.round(1 / w.h));
    const cx = Math.floor(x / w.h), cz = Math.floor(z / w.h);
    let g = Infinity;
    for (const [i, k] of [[0, 0], [d, 0], [-d, 0], [0, d], [0, -d]]) g = Math.min(g, col(cx + i, cz + k));
    return Number.isFinite(g) ? g : 0;
  }

  // ------------------------------------------------------------------ helpers

  entries(scene = this.ed.ctx.scene) {
    return flattenObjects(scene.objects ?? []);
  }
  /** An object's entry by its id (left out: the selection) in a scene (the live one or a copy). */
  entry(id, scene) {
    const k = id ?? this.ed.sel;
    if (k === undefined || k === null || k < 0) throw new Error('Nothing is selected: give an id (getScene lists them), or select an object.');
    const e = this.entries(scene)[k];
    if (!e) throw new Error(`No object ${k} (the scene has ${this.entries(scene).length}).`);
    return { ...e, id: k };
  }
  /** An object in a few words: { id, type, label, x, z, y, rotation, in }. */
  brief(e, k) {
    const n = e.node;
    return { id: k, type: n.type, label: n.name ?? n.params?.name ?? label(n.type), x: n.x, z: n.z, ...(n.y !== undefined ? { y: n.y } : {}), ...(n.rotation ? { rotation: n.rotation } : {}), ...(e.parent >= 0 ? { in: e.parent } : {}) };
  }
  rec(k) {
    return this.ed.ctx.sim?.world?.objectTree?.[k]?.rec ?? null;
  }
  weatherNow() {
    const C = this.ed.ctx;
    const W = C.weatherHere?.() ?? C.weather?.() ?? {};
    const pick = ['ambient', 'windSpeed', 'windDir', 'rain', 'hail', 'fog', 'sunshine', 'humidity', 'season', 'time', 'snowCover'];
    return Object.fromEntries(pick.filter((k) => W[k] !== undefined).map((k) => [k, W[k]]));
  }
  /** The movie's sequence shown and the place it is of, in a scene (a copy, or the live one). */
  movieOf(scene) {
    const place = scene.zones ? scene.zones[scene.zone] ?? scene : scene;
    const M = place.movie;
    const seqs = Array.isArray(M?.sequences) ? M.sequences : null;
    const k = Math.min(this.ed.cinema?.seqIndex ?? M?.active ?? 0, (seqs?.length ?? 1) - 1);
    return { place, seq: seqs?.[Math.max(0, k)] ?? null, film: scene.film ?? place.film ?? null };
  }

  // ------------------------------------------------------------------ read

  getScene({ limit = 200 } = {}) {
    const ed = this.ed;
    const C = ed.ctx;
    const S = C.scene;
    const E = this.entries();
    return {
      name: S.name ?? 'Scene',
      description: S.description ?? '',
      world: { size: S.world?.size, voxel: S.world?.h, ground: S.world?.ground },
      mode: ed.mode,
      place: S.zones ? S.zone : null,
      places: S.zones ? Object.keys(S.zones) : undefined,
      selected: ed.sel >= 0 ? ed.sel : null,
      weather: this.weatherNow(),
      objectCount: E.length,
      objects: E.slice(0, limit).map((e, k) => this.brief(e, k)),
      ...(E.length > limit ? { more: E.length - limit } : {}),
      undoSteps: ed.undo?.length ?? 0,
    };
  }
  getSelection() {
    const ed = this.ed;
    const out = { mode: ed.mode, selected: null, rig: { kind: ed.rigKind ?? null, agent: ed.rigAgent ?? null } };
    const module = globalThis.document?.body?.dataset?.module ?? null;
    if (module) out.navigation = { module };
    if (ed.sel >= 0 && this.entries()[ed.sel]) out.selected = this.describe({ id: ed.sel });
    if (ed.mode === 'terrain' && ed.terrainMode?.k >= 0) out.terrain = ed.terrainMode.k;
    const pending = [...this.pending].map(([previewId, p]) => ({ previewId, tool: p.name, summary: p.summary }));
    if (pending.length) out.previews = pending;
    return out;
  }
  describe({ id } = {}) {
    const e = this.entry(id);
    const n = e.node;
    const M = MODELS[n.type];
    const params = {};
    // (its model's, then an object from a file its file's: FEAT-227, objects/fileParams.js; file: its role)
    for (const { key: k, spec, from, role, value } of paramSpecs(n, M, n.type === 'imported' ? getEntry(n.params?.id) : null)) {
      const f = { value };
      if (spec.label) f.label = spec.label;
      if (spec.options) f.options = spec.options;
      if (spec.min !== undefined) (f.min = spec.min), (f.max = spec.max);
      if (from === 'file') f.file = role;
      params[k] = f;
    }
    const rec = this.rec(e.id);
    const kids = this.entries().map((q, k) => [q, k]).filter(([q]) => q.parent === e.id).map(([q, k]) => this.brief(q, k));
    return {
      ...this.brief(e, e.id),
      typeLabel: M?.label ?? n.type,
      ...(rec && e.parent >= 0 ? { inWorld: { x: r2(rec.x), z: r2(rec.z) } } : {}),
      params,
      ...(kids.length ? { contains: kids } : {}),
      ...(isPlace(n) ? { place: true } : {}),
    };
  }
  listObjectTypes({ query } = {}) {
    const words = String(query ?? '').toLowerCase().split(/\s+/).filter(Boolean);
    const hit = (t) => words.every((w) => `${t} ${MODELS[t]?.label ?? ''}`.toLowerCase().includes(w));
    const seen = new Set();
    const groups = [];
    for (const [g, ks] of GROUPS) {
      const types = ks.filter((t) => MODELS[t] && hit(t)).map((t) => (seen.add(t), { type: t, label: MODELS[t].label }));
      if (types.length) groups.push({ group: g, types });
    }
    const other = Object.keys(MODELS).filter((t) => !seen.has(t) && t !== 'imported' && t !== 'agentGroup' && t !== 'cable' && hit(t)).map((t) => ({ type: t, label: MODELS[t].label }));
    if (other.length) groups.push({ group: 'Other', types: other });
    // (the 📦 Objects library's: placeObject { object: name })
    const objects = libraryEntries().filter((E) => E.shape && words.every((w) => `${E.name} ${(E.tags ?? []).join(' ')}`.toLowerCase().includes(w))).map((E) => ({ object: E.name, id: E.id, source: E.source }));
    return { groups, ...(objects.length ? { objects: objects.slice(0, 60) } : {}) };
  }
  async listAgents() {
    const { ensureLibrary, describeAgent } = await import('../ai/agents.js');
    return { rigAgent: this.ed.rigAgent ?? null, agents: ensureLibrary(this.o.storage).map((a) => ({ name: a.name, kind: a.kind, what: describeAgent(a), ...(a.notes ? { notes: a.notes } : {}) })) };
  }
  async getAgent({ name }) {
    const { ensureLibrary } = await import('../ai/agents.js');
    const a = ensureLibrary(this.o.storage).find((q) => q.name === name);
    if (!a) throw new Error(`No agent "${name}" (listAgents lists them).`);
    const { anim, sculpt, ...rest } = a;
    // (his looks' heavy parts in short: the cloth patterns, a face's sculpt)
    const looks = Object.fromEntries(Object.entries(a.looks ?? {}).map(([k, v]) => [k, typeof v === 'object' && JSON.stringify(v).length > 300 ? '(set)' : v]));
    // (FEAT-355: his age as a person reads it, in years: sim/ageYears.js; setAgentLooks takes years)
    if (Number.isFinite(looks.age)) looks.age = (await import('../sim/ageYears.js')).yearsOf(looks.age);
    return { ...rest, looks, anim: anim ? Object.keys(anim) : null, sculpt };
  }
  async listMaterials({ id } = {}) {
    const { MATERIAL_NAMES } = await import('../sim/materials.js');
    let kinds = [];
    try {
      kinds = (await import('../render/materials.js')).MATERIAL_KIND_NAMES;
    } catch {
      /* (no three.js here: the simulation's alone) */
    }
    const ML = await import('../render/materialLibrary.js');
    // (the material library's own: PLAN3 FT, makeMaterial, assignMaterial)
    const out = { simulation: MATERIAL_NAMES, look: kinds, library: ML.loadMaterialLibrary(this.o.storage), patterns: ML.PATTERNS, detailMaps: ML.DETAIL_MAPS };
    if (id !== undefined || this.ed.sel >= 0) {
      try {
        const e = this.entry(id);
        out.object = { id: e.id, type: e.node.type, params: this.materialParams(e.node.type) };
      } catch {
        /* (nothing selected) */
      }
    }
    return out;
  }
  /** A model's parameters that take a material (and its colour ones). */
  materialParams(type) {
    const P = MODELS[type]?.params ?? {};
    return Object.entries(P)
      .filter(([k, s]) => (/material$/i.test(k) && s.options) || /colou?r$/i.test(k))
      .map(([k, s]) => ({ param: k, label: s.label, ...(s.options ? { options: s.options } : { colour: true }) }));
  }
  async listClips({ query } = {}) {
    const words = String(query ?? '').toLowerCase().split(/\s+/).filter(Boolean);
    const hit = (id, l) => words.every((w) => `${id} ${l}`.toLowerCase().includes(w));
    let builtin = {};
    try {
      builtin = (await import('../operator/rig.js')).LABELS ?? {};
    } catch {
      /* (no figure code here) */
    }
    const { loadCustom } = await import('../ai/customAnims.js');
    const own = Object.values(loadCustom(this.o.storage).clips ?? {});
    const clips = Object.entries(builtin).filter(([id, l]) => !id.startsWith('c_') && hit(id, l)).map(([id, l]) => ({ id, label: l }));
    const mine = own.filter((c) => hit(c.id, c.label ?? c.name)).map((c) => ({ id: c.id, label: c.label ?? c.name, group: c.group, length: c.length, own: true }));
    return { clips: clips.slice(0, 300), own: mine, ...(clips.length > 300 ? { more: clips.length - 300 } : {}) };
  }
  getFilmScript() {
    const { place, seq, film } = this.movieOf(this.ed.ctx.scene);
    return { place: place.name ?? null, sequence: seq?.name ?? null, script: seq?.script ?? null, clips: seq?.clips?.length ?? 0, ...(film ? { film: { beats: (film.beats ?? []).map((b) => ({ id: b.id, title: b.title, dur: b.dur, cues: b.cues?.length ?? 0 })) } } : {}) };
  }
  getWeather() {
    return this.weatherNow();
  }
  async screenshot({ width = 800 } = {}) {
    // (the view shown: the Rig's stage in the Rig, the world's otherwise)
    const cv = this.viewNow().canvas;
    if (!cv?.toDataURL) throw new Error('No view to take a picture of.');
    // (after the next frame is drawn: its drawing buffer is still there in the same task)
    await new Promise((r) => (globalThis.requestAnimationFrame ? requestAnimationFrame(() => r()) : r()));
    const w = Math.min(1600, width, cv.width || width);
    const h = Math.round(((cv.height || w) * w) / (cv.width || w));
    let url;
    if (w < cv.width && globalThis.document) {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      c.getContext('2d').drawImage(cv, 0, 0, w, h);
      url = c.toDataURL('image/jpeg', 0.82);
    } else url = cv.toDataURL('image/jpeg', 0.82);
    return { image: url, width: w, height: h };
  }
  async help({ topic } = {}) {
    const get = this.o.fetchText ?? (async (u) => (await fetch(u)).text());
    const T = helpTopics(await get('./help.html'));
    if (!topic) return { topics: T.map((t) => ({ id: t.id, title: t.title })) };
    const t = T.find((x) => x.id === topic);
    if (!t) throw new Error(`No help topic "${topic}" (help without a topic lists them).`);
    return t;
  }

  // ------------------------------------------------------------------ annotations (editor/annotations.js)

  /** What notePosition needs of the world as built: the objects' records, origins, the ground. */
  noteWorld(scene = this.ed.ctx.scene) {
    const w = this.ed.ctx.sim?.world;
    const live = scene === this.ed.ctx.scene;
    return {
      entries: this.entries(scene),
      rec: (k) => (live ? this.rec(k) : null),
      originY: (k) => (live && w?.origins?.[k] ? w.origins[k][1] : undefined),
      groundY: w?.mat ? (x, z) => this.groundY(x, z) : null,
    };
  }
  /** The notes of the place you are in, each with where it is now. */
  notesNow() {
    const S = this.ed.ctx.scene;
    const W = this.noteWorld();
    const place = S.zones ? S.zone ?? null : null;
    const list = notesOf(S).filter((n) => (n.target?.place ?? null) === place || n.target?.kind === 'rig' || n.target?.kind === 'clip');
    return { list, W, positions: new Map(list.map((n) => [n, notePosition(n, W)])) };
  }
  /** What a note points at, in a few words (the object's id, type, position; the rig part; the moment). */
  noteAbout(n, W = this.noteWorld()) {
    const t = n.target;
    if (t.kind === 'object') {
      const k = objectIndex(W.entries, t.ref);
      return k >= 0 ? { object: this.brief(W.entries[k], k) } : { object: null, note: 'Its object is gone (deleted, or undone).' };
    }
    if (t.kind === 'rig') return { rig: { agent: t.ref, part: t.part ?? null } };
    if (t.kind === 'clip') return { clip: { id: t.ref, time: t.time ?? 0 } };
    if (t.kind === 'film') return { film: { ref: t.ref, time: t.time ?? 0 } };
    return { [t.kind]: n.position ? { x: n.position[0], z: n.position[2] } : null };
  }
  listAnnotations({ status, author, near, x, z, radius } = {}) {
    const { list, W, positions } = this.notesNow();
    let at = null;
    if (near !== undefined) {
      const e = this.entry(near);
      const rec = this.rec(e.id) ?? e.node;
      at = [rec.x ?? 0, rec.z ?? 0];
    } else if (typeof x === 'number' && typeof z === 'number') at = [x, z];
    const L = filterNotes(list, { status, author, near: at, radius, positions });
    const all = notesOf(this.ed.ctx.scene);
    return {
      count: L.length,
      total: all.length,
      open: all.filter((n) => n.status !== 'done').length,
      annotations: L.map((n) => ({ ...noteBrief(n, positions.get(n)), about: this.noteAbout(n, W) })),
    };
  }
  getAnnotation({ id } = {}) {
    const { list, W, positions } = this.notesNow();
    let n;
    if (id) n = findNote(notesOf(this.ed.ctx.scene), id);
    else {
      const sel = this.ed.sel >= 0 ? this.rec(this.ed.sel) ?? this.entries()[this.ed.sel]?.node : null;
      const near = notesContext(list, { near: sel ? [sel.x ?? 0, sel.z ?? 0] : null, positions, max: 1 })[0];
      if (!near) return { annotation: null, note: 'No open annotations in the scene.', selection: this.getSelection() };
      n = list.find((q) => q.id === near.id);
    }
    const t = n.target;
    const about = this.noteAbout(n, W);
    if (t.kind === 'object' && about.object) about.object = this.describe({ id: about.object.id });
    return { annotation: { ...JSON.parse(JSON.stringify(n)), at: positions.get(n) ?? notePosition(n, W) }, about, selection: this.getSelection() };
  }
  /** The open notes near the selection, for the Ollama pane's system prompt. */
  annotationsContext({ max = 8 } = {}) {
    const { list, W, positions } = this.notesNow();
    if (!list.length) return [];
    const sel = this.ed.sel >= 0 ? this.rec(this.ed.sel) ?? this.entries()[this.ed.sel]?.node : null;
    return notesContext(list, { near: sel ? [sel.x ?? 0, sel.z ?? 0] : null, positions, max, about: (n) => this.noteAbout(n, W) });
  }

  // ------------------------------------------------------------------ the view

  select({ id }) {
    const n = this.entries().length;
    if (id >= n) throw new Error(`No object ${id} (the scene has ${n}).`);
    this.ed.select(id, true);
    return { selected: id >= 0 ? this.brief(this.entries()[id], id) : null };
  }
  async setMode({ mode }) {
    await this.ed.setMode(mode, mode === 'rig' ? this.ed.rigTarget?.() : undefined);
    return { mode: this.ed.mode };
  }
  /** The panes of a module shown or hidden, docked, floated, tabbed together, resized (ui/panes.js). */
  async setPanes({ module, show = [], hide = [], hideAll, reset, dock = {}, size = {} }) {
    const P = await import('../ui/panes.js');
    const { moduleOf } = await import('./topBar.js');
    const m = module ?? moduleOf(this.ed.mode);
    const known = new Set(P.panesOf(m).map((q) => q.id));
    const bad = [...show, ...hide, ...Object.keys(dock ?? {}), ...Object.keys(size ?? {})].filter((id) => !known.has(id));
    if (bad.length) throw new Error(`No pane ${bad.join(', ')} in ${m} (its panes: ${[...known].join(', ') || 'none yet: open the module first'}).`);
    if (reset) P.resetPanes(m);
    if (hideAll !== undefined) P.hideAllPanes(m, !!hideAll);
    for (const id of show) P.setPane(m, id, false);
    for (const id of hide) P.setPane(m, id, true);
    // (dock: { id: 'left' | 'right' | 'bottom' | 'float' | 'with:<pane>' }; size: { id: px | null })
    for (const [id, to] of Object.entries(dock ?? {}))
      if (!P.movePane(m, id, String(to).startsWith('with:') ? { with: String(to).slice(5) } : { side: to })) throw new Error(`The pane ${id} cannot go to ${to} (its places: ${P.paneOf?.(m, id)?.sides?.join(', ') ?? 'left, right, bottom, float'}).`);
    for (const [id, px] of Object.entries(size ?? {})) P.resizePane(m, id, px == null ? null : +px);
    return { module: m, panes: P.panesOf(m).map((q) => ({ id: q.id, label: q.label, hidden: q.hidden, onScreen: q.shown, ...P.paneState(m, q.id) })) };
  }
  async play() {
    if (this.ed.mode !== 'play') await this.ed.setMode('play');
    this.ed.ctx.state.running = true;
    return { running: true };
  }
  pause() {
    this.ed.ctx.state.running = false;
    return { running: false };
  }
  undo() {
    const n = this.ed.undo?.length ?? 0;
    if (!n) return { undone: false, note: 'Nothing to undo.' };
    this.ed.doUndo();
    return { undone: true, left: this.ed.undo.length };
  }
  redo() {
    const n = this.ed.redo?.length ?? 0;
    if (!n) return { redone: false, note: 'Nothing to redo.' };
    this.ed.doRedo();
    return { redone: true };
  }
  async applyPreview({ previewId }) {
    const p = this.pending.get(previewId);
    if (!p) throw new Error(`No preview "${previewId}" (applied or discarded already?).`);
    this.pending.delete(previewId);
    return this.apply(toolNamed(p.name), p.args);
  }
  discardPreview({ previewId } = {}) {
    const ids = previewId ? [previewId] : [...this.pending.keys()];
    for (const k of ids) this.pending.delete(k);
    this.clearGhost();
    this.emit({ type: 'discarded', ids });
    return { discarded: ids };
  }
}

/** The edits of a library (not the scene): their own undo entry. */
const LIBRARY_TOOLS = { ...OBJECT_LIBRARY, ...LIBRARY_FILE_EDITS, ...RIG_EVENT_LIBRARY, ...RIG_DETAIL_LIBRARY, ...RIG_TUNING_LIBRARY, ...RIG_LAYOUT_LIBRARY, ...SPEECH_LIBRARY, ...SCENE_TOOL_LIBRARY, setAgentKit: 'agents', setAgentBody: 'agents', setAgentVoice: 'agents', makeClip: 'clips', addAnnotation: 'notes', replyToAnnotation: 'notes', resolveAnnotation: 'notes', ...STUDIO_LIBRARY, ...BANDAGE_LIBRARY, ...AUTHORING_LIBRARY, ...Object.fromEntries(SCRIPT_EDITS.map((n) => [n, scriptLibrary])) };
/** The library a tool edits (a name; or by its arguments: the script tools, a story's or a film's); null: the scene. */
const libraryOf = (name, args) => {
  const L = LIBRARY_TOOLS[name];
  return typeof L === 'function' ? L(args ?? {}) : L ?? null;
};
/** The object types nearest to a name that is none (its words in a type's name or label): at most 3. */
export function nearTypes(name) {
  const words = String(name ?? '').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1);
  const flat = String(name ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return Object.keys(MODELS)
    .filter((t) => t !== 'imported' && t !== 'agentGroup')
    .map((t) => {
      const text = `${t} ${MODELS[t]?.label ?? ''}`.toLowerCase();
      return { t, score: words.filter((w) => text.includes(w)).length + (t.length > 2 && flat.includes(t.toLowerCase()) ? 1 : 0) };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.t.length - b.t.length)
    .slice(0, 3)
    .map((x) => x.t);
}
const NOTE_COLOUR = { open: 0xffc040, question: 0x40a0ff, done: 0x40c060 };

/**
 * The edits' plans: (args, target) → { summary, ghost?, select?, weatherOnly?, filmOnly?, result? },
 * the change made in target (a copy for a preview; the real thing applied).
 */
AssistantApi.prototype.plans = {
  placeObject(a, T) {
    if (a.object != null || a.type === 'imported') return this.placeLibraryObject(a, T);
    if (!a.type) throw new Error('type (listObjectTypes) or object (a 📦 Objects library object).');
    const M = MODELS[a.type];
    if (!M) {
      const near = nearTypes(a.type);
      throw new Error(`No object type "${a.type}". ${near.length ? `Did you mean ${near.map((t) => `"${t}" (${MODELS[t].label})`).join(', ')}? Use the type exactly as listObjectTypes gives it.` : 'listObjectTypes lists them (its query finds them by words).'}`);
    }
    const P = { ...defaultParams(a.type) };
    const bad = [];
    for (const [k, v] of Object.entries(a.params ?? {})) (k in M.params ? (P[k] = v) : bad.push(k));
    let o = { type: a.type, params: P, x: r2(a.x), z: r2(a.z), rotation: a.rotation ?? 0, ignite: false };
    if (typeof a.y === 'number') o.y = r2(a.y);
    if (M.create) o = M.create(o);
    const S = T.scene;
    if (M.ground) {
      const [sx, , sz] = S.world.size;
      Object.assign(o, { x: sx / 2, z: sz / 2 });
      delete o.y;
      Object.assign(o.params, { width: sx, depth: sz });
      for (const q of S.objects) if (!isPlace(q) && q.y === undefined) q.y = 'auto';
    }
    if (M.children) o.children = M.children(o.params);
    uniquifyPlaces(o, placeKeys(S));
    if (M.ground) S.objects.unshift(o);
    else S.objects.push(o);
    const id = this.entries(S).findIndex((e) => e.node === o);
    return { summary: `Place a ${label(a.type).toLowerCase()} at ${o.x}, ${o.z}${o.rotation ? `, turned ${o.rotation}°` : ''}${bad.length ? ` (not its parameters: ${bad.join(', ')})` : ''}`, ghost: ghostBox(o, this.groundY(o.x, o.z)), select: o, result: { id } };
  },
  waypointProps(a, T) {
    const w = this.ed.ctx?.sim?.world ?? this.ed.ctx?.scene?.world ?? null;
    const net = worldRouteNet(w);
    if (!net) throw new Error('The scene has no route network.');
    const at = (a && (a.node !== undefined || a.waypoint !== undefined || a.id !== undefined))
      ? (a.node ?? a.waypoint ?? a.id)
      : (Number.isFinite(a?.x) && Number.isFinite(a?.z) ? { x: a.x, z: a.z } : null);
    const props = waypointPropsFn(net, at);
    if (!props.length) return { summary: 'No procedural props at this waypoint.', result: { count: 0, placed: [], props: [] } };
    const propObjectId = (p) => {
      switch (p.kind) {
        case 'streetlight': return 'props/city/lamp-post';
        case 'trafficLight': return 'props/signs/traffic-signal';
        case 'roundabout': return 'props/city/roundabout-island';
        case 'crossing': return 'props/signs/sign-post';
        case 'station': return p.type === 'train' ? 'props/city/train-station' : 'props/city/bus-shelter';
        case 'showcase': {
          const kind = showcaseKind(p.type || p.name);
          const map = { busStop: 'props/city/bus-shelter', trainStation: 'props/city/train-station', streetlight: 'props/city/lamp-post', sign: 'props/signs/sign-post', billboard: 'props/city/billboard', bench: 'props/city/bench', fountain: 'props/city/fountain', statue: 'props/city/statue', flag: 'props/city/flag', kiosk: 'props/city/kiosk', arch: 'props/city/arch', planter: 'props/city/planter', bin: 'props/city/litter-bin' };
          return map[kind] ?? 'props/signs/sign-post';
        }
        default: return null;
      }
    };
    const placed = [];
    let firstGhost = null;
    let firstNode = null;
    for (const p of props) {
      const oid = propObjectId(p);
      if (!oid) continue;
      const r = this.placeLibraryObject({ object: oid, x: p.x, z: p.z, ...(typeof p.y === 'number' ? { y: p.y } : {}), rotation: 0 }, T);
      placed.push({ prop: p.kind, object: oid, id: r.result?.id, x: p.x, z: p.z });
      if (!firstGhost) firstGhost = r.ghost;
      if (!firstNode) firstNode = r.select;
    }
    return { summary: `Placed ${placed.length} object(s) from ${props.length} waypoint prop(s).`, ghost: firstGhost, select: firstNode, result: { count: props.length, placed, props } };
  },
  moveObject(a, T) {
    const e = this.entry(a.id, T.scene);
    const n = e.node;
    const was = { x: n.x, z: n.z, y: n.y, rotation: n.rotation ?? 0 };
    for (const k of ['x', 'z', 'y', 'rotation']) if (typeof a[k] === 'number') n[k] = r2(a[k]);
    const ch = ['x', 'z', 'y', 'rotation'].filter((k) => typeof a[k] === 'number').map((k) => `${k} ${was[k] ?? '—'} → ${n[k]}`);
    if (!ch.length) throw new Error('Nothing to move: give x, z, y or rotation.');
    return { summary: `Move ${label(n.type).toLowerCase()} ${e.id}: ${ch.join(', ')}`, ghost: e.parent < 0 ? ghostBox(n, this.groundY(n.x, n.z)) : null, select: n };
  },
  deleteObject(a, T) {
    const e = this.entry(a.id, T.scene);
    const inside = e.end - e.id - 1;
    e.list.splice(e.at, 1);
    const rec = this.rec(e.id) ?? e.node;
    return { summary: `Delete ${label(e.node.type).toLowerCase()} ${e.id}${inside > 0 ? ` and the ${inside} object${inside > 1 ? 's' : ''} in it` : ''}`, ghost: { ...ghostBox({ ...e.node, x: rec.x, z: rec.z }, this.groundY(rec.x ?? 0, rec.z ?? 0)), colour: 0xff5050 }, select: null };
  },
  setParams(a, T) {
    const e = this.entry(a.id, T.scene);
    const n = e.node;
    const M = MODELS[n.type];
    const set = [], bad = [];
    n.params ??= {};
    for (const [k, v] of Object.entries(a.params ?? {})) {
      const s = M?.params?.[k];
      if (!s) {
        // (an object from a file: its file's pose and place parameters kept in the scene; a shape one makes a new file, the editor's panel writes it)
        const E = n.type === 'imported' ? getEntry(n.params?.id) : null;
        const F = E ? paramSpecs(n, null, E).find((q) => q.key === k) : null;
        const r = !F ? { error: 'no such parameter' } : F.role === 'shape' ? { error: 'a shape parameter: a new file (the editor’s panel writes it)' } : setParam(n, k, v, null, E);
        if (r.error) bad.push(r.error === 'no such parameter' ? `${k} (no such parameter)` : `${k}: ${r.error}`);
        else set.push(`${k} = ${JSON.stringify(r.value)}`);
        continue;
      }
      if (s.options && !s.options.includes(v)) {
        bad.push(`${k}: one of ${s.options.join(', ')}`);
        continue;
      }
      let w = v;
      if (typeof s.value === 'number') {
        w = Number(v);
        if (!Number.isFinite(w)) {
          bad.push(`${k}: a number`);
          continue;
        }
        if (s.min !== undefined) w = Math.max(s.min, Math.min(s.max, w));
      }
      n.params[k] = w;
      set.push(`${k} = ${JSON.stringify(w)}`);
    }
    if (!set.length) throw new Error(`No parameter set: ${bad.join('; ')}`);
    return { summary: `${label(n.type)} ${e.id}: ${set.join(', ')}${bad.length ? ` (left: ${bad.join('; ')})` : ''}`, ghost: e.parent < 0 ? ghostBox(n, this.groundY(n.x ?? 0, n.z ?? 0)) : null, select: n };
  },
  setMaterial(a, T) {
    const e = this.entry(a.id, T.scene);
    const n = e.node;
    const MP = this.materialParams(n.type);
    const mats = MP.filter((m) => m.options);
    const set = [];
    n.params ??= {};
    if (a.material) {
      const m = a.param ? mats.find((q) => q.param === a.param) : mats.find((q) => q.options.includes(a.material)) ?? mats[0];
      if (!m) throw new Error(`A ${label(n.type).toLowerCase()} has no material to choose (${MP.length ? `only colours: ${MP.map((q) => q.param).join(', ')}` : 'it is made as it is'}).`);
      if (!m.options.includes(a.material)) throw new Error(`Its ${m.param} is one of: ${m.options.join(', ')}.`);
      n.params[m.param] = a.material;
      set.push(`${m.param} = ${a.material}`);
    }
    if (a.color) {
      const c = MP.find((q) => q.colour && (!a.param || q.param === a.param)) ?? MP.find((q) => q.colour);
      if (!c) throw new Error(`A ${label(n.type).toLowerCase()} has no colour to set.`);
      if (!/^#[0-9a-f]{6}$/i.test(a.color)) throw new Error('A colour as #rrggbb.');
      n.params[c.param] = a.color;
      set.push(`${c.param} = ${a.color}`);
    }
    if (!set.length) throw new Error('Give a material (listMaterials with the id lists its options) or a colour.');
    return { summary: `${label(n.type)} ${e.id}: ${set.join(', ')}`, ghost: e.parent < 0 ? ghostBox(n, this.groundY(n.x ?? 0, n.z ?? 0)) : null, select: n };
  },
  async paintTerrain(a, T) {
    const { node, k } = this.terrainIn(T.scene, a.id);
    const r = a.radius ?? 3;
    const done = await this.strokeOn(node, { tool: a.tool, points: a.points.map(([x, z]) => this.toTerrain(node, x, z)), radius: r, strength: a.strength ?? (a.tool === 'reef' ? 1 : 0.6), falloff: 0.6, surface: a.tool === 'dune' ? a.surface : a.surface ?? 'grass', ...(a.tool === 'ivy' ? { kind: a.kind, density: a.density, climb: a.climb } : {}) });
    if (done?.refused === 'land') throw new Error('A reef goes only under water: there is land there (paint it where the sea or a lake is; placeReef finds the water off the beach).');
    return { summary: `${a.tool} with a ${r} m brush over ${a.points.length} point${a.points.length > 1 ? 's' : ''} of terrain ${k}${a.tool === 'paint' ? ` (${a.surface ?? 'grass'})` : ''}${a.tool === 'ivy' ? ` (${a.kind ?? 'ivy'}${a.climb === false ? ', not climbable' : ', climbable where steep'})` : ''}`, ghost: { rings: a.points.map(([x, z]) => [x, z, r]) }, select: node };
  },
  /** A reef (PLAN3 HG): the Reef brush at a point, or off the beach (world/gen/terrain/reef.js reefSpot), only under water. */
  async placeReef(a, T) {
    const { node, k } = this.terrainIn(T.scene, a.id);
    const [{ terrainField }, { reefSpot }, { groundSampler, waterSampler }] = await Promise.all([import('../world/gen/terrain/terrain.js'), import('../world/gen/terrain/reef.js'), import('./terrainMode.js')]);
    const p = resolveParams(MODELS.terrain, node.params);
    const h = this.ed.ctx.sim?.world?.h ?? this.ed.ctx.scene.world?.h ?? 0.2;
    const r = Math.max(2, Math.min(60, a.radius ?? 10));
    const len = a.length ?? 2 * r;
    let pts;
    if (a.x != null && a.z != null) {
      const [cx, cz] = this.toTerrain(node, a.x, a.z);
      pts = [[cx, cz]];
    } else {
      // (off the beach: the shallows nearest the shore, a strip along it)
      const F = terrainField(p, Math.max(h, 0.5));
      const spot = reefSpot(F, groundSampler(F), waterSampler(F, p), { radius: r, depth: a.depth ?? 2.5 });
      if (!spot) throw new Error('No water on this terrain to put a reef in: give it the sea (its sea parameter) or a lake first.');
      const half = Math.max(0, len / 2 - r);
      pts = half > 0 ? [[spot.x - spot.along[0] * half, spot.z - spot.along[1] * half], [spot.x + spot.along[0] * half, spot.z + spot.along[1] * half]] : [[spot.x, spot.z]];
    }
    const done = await this.strokeOn(node, { tool: 'reef', points: pts.map(([x, z]) => [r2(x), r2(z)]), radius: r, falloff: 0.6, depth: a.depth, crest: a.crest, life: a.life, seed: (Math.round(pts[0][0] * 7 + pts[0][1] * 13) % 997) + 1 });
    if (done?.refused === 'land') throw new Error('A reef goes only under water: there is land there (no x, z: off the beach).');
    // (the points back in the world, for the ghost)
    const R = rotationMatrix(node.rotation ?? 0, 0, 0);
    const world = pts.map(([x, z]) => [r2((node.x ?? 0) + R[0] * x + R[2] * z), r2((node.z ?? 0) + R[6] * x + R[8] * z)]);
    return { summary: `A reef ${r} m across${pts.length > 1 ? `, ${r2(len)} m along the shore` : ''} on terrain ${k} at ${world[0].join(', ')}: ${done.size} cells under water${done.land ? ` (${done.land} on land left)` : ''}, its sea life with it`, ghost: { rings: world.map(([x, z]) => [x, z, r]), colour: 0xff7a8a }, select: node };
  },
  /** Dunes (world/gen/terrain/dunePaint.js): the Dunes brush at a point, or on dry land near the middle; rows, height, wind, blow-out, paths, marram, material. */
  async placeDunes(a, T) {
    const { node, k } = this.terrainIn(T.scene, a.id);
    const [{ terrainField }, { duneSpot, DUNE_SURFACE_KEYS, DUNE_DEFAULTS }, { groundSampler, waterSampler }] = await Promise.all([import('../world/gen/terrain/terrain.js'), import('../world/gen/terrain/dunePaint.js'), import('./terrainMode.js')]);
    const p = resolveParams(MODELS.terrain, node.params);
    const h = this.ed.ctx.sim?.world?.h ?? this.ed.ctx.scene.world?.h ?? 0.2;
    const r = Math.max(2, Math.min(60, a.radius ?? 10));
    const len = a.length ?? 2 * r;
    const dir = ((a.dir ?? DUNE_DEFAULTS.dir) % 360 + 360) % 360;
    let pts;
    if (a.x != null && a.z != null) {
      const [cx, cz] = this.toTerrain(node, a.x, a.z);
      pts = [[cx, cz]];
    } else {
      // (on dry land near the middle: the rows run across the wind, along the stroke)
      const F = terrainField(p, Math.max(h, 0.5));
      const spot = duneSpot(F, groundSampler(F), waterSampler(F, p));
      if (!spot) throw new Error('No dry land on this terrain to put dunes on: give it ground above its water first.');
      const ac = Math.cos(((dir + 90) * Math.PI) / 180), as = Math.sin(((dir + 90) * Math.PI) / 180);
      const half = Math.max(0, len / 2 - r);
      pts = half > 0 ? [[spot.x - ac * half, spot.z - as * half], [spot.x + ac * half, spot.z + as * half]] : [[spot.x, spot.z]];
    }
    const surface = DUNE_SURFACE_KEYS.includes(a.surface) ? a.surface : DUNE_DEFAULTS.surface;
    const rows = Math.max(1, Math.min(6, Math.round(a.rows ?? DUNE_DEFAULTS.rows)));
    const done = await this.strokeOn(node, { tool: 'dune', points: pts.map(([x, z]) => [r2(x), r2(z)]), radius: r, falloff: 0.6, rows, height: a.height ?? DUNE_DEFAULTS.height, dir, blowout: a.blowout ?? DUNE_DEFAULTS.blowout, paths: a.paths ?? DUNE_DEFAULTS.paths, marram: a.marram ?? DUNE_DEFAULTS.marram, surface, seed: (Math.round(pts[0][0] * 7 + pts[0][1] * 13) % 997) + 1 });
    // (the points back in the world, for the ghost)
    const R = rotationMatrix(node.rotation ?? 0, 0, 0);
    const world = pts.map(([x, z]) => [r2((node.x ?? 0) + R[0] * x + R[2] * z), r2((node.z ?? 0) + R[6] * x + R[8] * z)]);
    return { summary: `Dunes ${r} m across${pts.length > 1 ? `, ${r2(len)} m along the rows` : ''} on terrain ${k} at ${world[0].join(', ')}: ${done?.size ?? 0} cells, ${rows} rows, ${surface}${a.marram === 0 ? ', no marram' : ', marram grass'}`, ghost: { rings: world.map(([x, z]) => [x, z, r]), colour: 0xe0b060 }, select: node };
  },
  async placeLavaStream(a, T) {
    const { node, k } = this.terrainIn(T.scene, a.id);
    const p = resolveParams(MODELS.terrain, node.params);
    const h = this.ed.ctx.sim?.world?.h ?? this.ed.ctx.scene.world?.h ?? 0.2;
    const r = Math.max(2, Math.min(60, a.radius ?? 10));
    const len = a.length ?? 2 * r;
    let pts;
    if (a.x != null && a.z != null) {
      const [cx, cz] = this.toTerrain(node, a.x, a.z);
      pts = [[cx, cz]];
    } else {
      pts = [[0, 0]];
    }
    const half = Math.max(0, len / 2 - r);
    if (half > 0 && pts.length === 1) {
      const [cx, cz] = pts[0];
      pts = [[cx - half, cz], [cx + half, cz]];
    }
    const width = a.width ?? 4;
    const depth = a.depth ?? 0.8;
    const done = await this.strokeOn(node, { tool: 'lava', points: pts.map(([x, z]) => [r2(x), r2(z)]), radius: r, falloff: 0.6, width, depth, flow: a.flow ?? 8, seed: (Math.round((pts[0]?.[0] ?? 0) * 7 + (pts[0]?.[1] ?? 0) * 13) % 997) + 1 });
    const R = rotationMatrix(node.rotation ?? 0, 0, 0);
    const world = pts.map(([x, z]) => [r2((node.x ?? 0) + R[0] * x + R[2] * z), r2((node.z ?? 0) + R[6] * x + R[8] * z)]);
    return { summary: `A lava stream ${width} m wide, ${r2(len)} m long on terrain ${k} at ${world[0].join(', ')}: ${done?.size ?? 0} cells`, ghost: { rings: world.map(([x, z]) => [x, z, r]), colour: 0xff4020 }, select: node };
  },
  async placeLava(a, T) { return this.placeLavaStream(a, T); },
  /** Ivy (world/gen/terrain/ivyPaint.js): the Ivy brush at a point (or a stroke along a length); its vines, leaves, and a climbable rock face on a steep cliff. */
  async placeIvy(a, T) {
    const { node, k } = this.terrainIn(T.scene, a.id);
    const { IVY_KINDS, IVY_DEFAULTS } = await import('../world/gen/terrain/ivyPaint.js');
    const r = Math.max(0.3, Math.min(40, a.radius ?? 3));
    const kind = IVY_KINDS.includes(a.kind) ? a.kind : IVY_DEFAULTS.kind;
    const density = Math.max(0.05, Math.min(1, Number.isFinite(+a.density) ? +a.density : IVY_DEFAULTS.density));
    const climb = !(a.climb === false || a.climb === 0 || a.climb === 'false');
    let pts = [this.toTerrain(node, a.x, a.z)];
    const len = Math.max(0, a.length ?? 0);
    const half = Math.max(0, len / 2 - r);
    if (half > 0) {
      const [cx, cz] = pts[0];
      pts = [[cx - half, cz], [cx + half, cz]];
    }
    const done = await this.strokeOn(node, { tool: 'ivy', points: pts.map(([x, z]) => [r2(x), r2(z)]), radius: r, falloff: 0.6, kind, density, climb, seed: (Math.round(pts[0][0] * 7 + pts[0][1] * 13) % 997) + 1 });
    // (the points back in the world, for the ghost)
    const R = rotationMatrix(node.rotation ?? 0, 0, 0);
    const world = pts.map(([x, z]) => [r2((node.x ?? 0) + R[0] * x + R[2] * z), r2((node.z ?? 0) + R[6] * x + R[8] * z)]);
    return { summary: `Ivy (${kind}) ${r} m across on terrain ${k} at ${world[0].join(', ')}: ${done?.size ?? 0} cells${climb ? ', a climbable rock face where the ground is a steep cliff' : ', not climbable'}`, ghost: { rings: world.map(([x, z]) => [x, z, r]), colour: 0x3f7d2a }, select: node };
  },
  async placeForest(a, T) {
    const kind = FORESTS.includes(a.forest) ? a.forest : 'broadleaf';
    const r = a.radius ?? 10;
    const { FORESTS: F, VEG_PARAMS, VEG_KEYS } = await import('../models/vegetation.js');
    const terrain = this.terrainsIn(T.scene)[0];
    if (terrain) {
      const veg = { ...Object.fromEntries(VEG_KEYS.filter((k) => k !== 'vegSeed').map((k) => [k, VEG_PARAMS[k].value])), ...F[kind] };
      await this.strokeOn(terrain.node, { tool: 'vegetation', points: [this.toTerrain(terrain.node, a.x, a.z)], radius: r, strength: 1, falloff: 0.3, veg, seed: (Math.round(a.x * 7 + a.z * 13) % 997) + 1 });
      return { summary: `Plant a ${kind} forest, ${r} m round ${a.x}, ${a.z} (terrain ${terrain.k}’s Plant brush)`, ghost: { rings: [[a.x, a.z, r]], colour: 0x2f9e44 }, select: terrain.node };
    }
    const M = MODELS.vegetation;
    const P = { ...defaultParams('vegetation'), ...Object.fromEntries(Object.entries(F[kind]).filter(([k]) => k in M.params)), width: 2 * r, depth: 2 * r };
    if (M.params.shape?.options?.includes('ellipse')) P.shape = 'ellipse';
    const o = { type: 'vegetation', params: P, x: r2(a.x), z: r2(a.z), rotation: 0, ignite: false };
    T.scene.objects.push(o);
    return { summary: `Plant a ${kind} forest, ${r} m round ${a.x}, ${a.z} (a vegetation patch: the scene has no terrain)`, ghost: { rings: [[a.x, a.z, r]], colour: 0x2f9e44 }, select: o };
  },
  setWeather(a, T) {
    const W = T.weather;
    const set = [];
    for (const k of ['ambient', 'windSpeed', 'windDir', 'rain', 'fog', 'sunshine', 'humidity', 'season', 'time'])
      if (a[k] !== undefined) {
        set.push(`${k} ${W[k] ?? '—'} → ${a[k]}`);
        W[k] = a[k];
      }
    if (!set.length) throw new Error('Nothing to set: give ambient, windSpeed, windDir, rain, fog, sunshine, humidity, season or time.');
    return { summary: `Weather: ${set.join(', ')}`, weatherOnly: true };
  },
  setTime(a, T) {
    const W = T.weather;
    const was = W.time;
    W.time = a.hour % 24;
    return { summary: `Time of day ${was ?? 12} → ${W.time} h`, weatherOnly: true };
  },
  async setAgentKit(a, T) {
    return this.agentField(a, T, 'kit');
  },
  async setAgentBody(a, T) {
    return this.agentField(a, T, 'body');
  },
  async setAgentVoice(a, T) {
    return this.agentField(a, T, 'voice');
  },
  async makeClip(a, T) {
    const { newClip, saveAsClip } = await import('../ai/customAnims.js');
    let known = null;
    if (a.from) {
      const L = await this.listClips({});
      known = L.clips.find((c) => c.id === a.from) ?? L.own.find((c) => c.id === a.from);
      if (!known) throw new Error(`No clip "${a.from}" (listClips lists them; e.g. listClips { query: "climb" }).`);
    }
    const c = newClip({ name: a.name, label: a.name, group: a.group ?? 'Moving', from: a.from ? 'duplicate' : 'blank', source: a.from, length: a.length ?? 2, loop: a.loop ?? !!a.from });
    const id = saveAsClip(T.clips, c, { name: a.name });
    return { summary: `A new clip "${a.name}" (${id})${a.from ? `, from ${a.from}` : ', blank'}, ${c.length} s${c.loop ? ', looping' : ''}: key it further in the Rig (🦴 Rig › Clips)`, result: { clipId: id } };
  },
  async editFilmScript(a, T) {
    const { normalizeScript, newBeat, newCue, newScript, sortCues } = await import('../cinema/filmScript.js');
    const { place, seq } = this.movieOf(T.scene);
    let S = seq;
    if (!S) {
      const { migrateMovie } = await import('../cinema/timeline.js');
      place.movie = migrateMovie(place.movie);
      S = place.movie.sequences[place.movie.active ?? 0];
    }
    const sc = (S.script = normalizeScript(S.script ?? newScript()));
    const beatOf = (b) => {
      const i = typeof b === 'number' ? b : sc.beats.findIndex((B) => B.id === b);
      if (!sc.beats[i]) throw new Error(`No beat ${JSON.stringify(b)} (the script has ${sc.beats.length}: getFilmScript).`);
      return [sc.beats[i], i];
    };
    let what;
    if (a.op === 'replace') {
      if (!a.script) throw new Error('replace: give the script ({ beats: [...] }).');
      S.script = normalizeScript(clone(a.script));
      what = `the script replaced (${S.script.beats.length} beats)`;
    } else if (a.op === 'addBeat') {
      const B = newBeat({ title: a.title ?? `Beat ${sc.beats.length + 1}`, dur: a.dur ?? 10 });
      sc.beats.push(B);
      what = `a beat "${B.title}" (${B.dur} s) added`;
    } else if (a.op === 'setBeat') {
      const [B, i] = beatOf(a.beat);
      if (a.title !== undefined) B.title = a.title;
      if (a.dur !== undefined) B.dur = a.dur;
      what = `beat ${i} set`;
    } else if (a.op === 'removeBeat') {
      const [B, i] = beatOf(a.beat);
      sc.beats.splice(i, 1);
      what = `beat ${i} "${B.title}" removed`;
    } else if (a.op === 'addCue') {
      const [B, i] = beatOf(a.beat ?? 0);
      B.cues.push(newCue({ at: a.at ?? 0, do: clone(a.actions ?? []) }));
      sortCues(B);
      what = `a cue at ${a.at ?? 0} s in beat ${i} (${(a.actions ?? []).map((q) => q.act).join(', ') || 'no actions yet'})`;
    } else if (a.op === 'removeCue') {
      const [B, i] = beatOf(a.beat ?? 0);
      const c = typeof a.cue === 'number' ? a.cue : B.cues.findIndex((q) => q.id === a.cue);
      if (!B.cues[c]) throw new Error(`No cue ${JSON.stringify(a.cue)} in beat ${i}.`);
      B.cues.splice(c, 1);
      what = `cue ${c} of beat ${i} removed`;
    }
    return { summary: `Film script of ${place.name ?? 'the place'}${S.name ? ` (${S.name})` : ''}: ${what}`, filmOnly: true };
  },
  // (the notes: T.notes a copy of the scene's, put in place whole when applied; T.live: applied)
  addAnnotation(a, T) {
    const S = this.ed.ctx.scene;
    const status = a.status ?? 'question';
    const place = S.zones ? S.zone ?? null : null;
    const h = typeof a.y === 'number' ? a.y : 1.5;
    let target, position = null, where, ghost = null;
    if (a.agent || a.part) {
      const agent = a.agent ?? this.ed.rigAgent;
      if (!agent) throw new Error('Which agent’s rig? Give agent (listAgents).');
      if (a.part && !RIG_PARTS.includes(a.part)) throw new Error(`A part of a rig is one of: ${RIG_PARTS.join(', ')}.`);
      target = { kind: 'rig', ref: agent, offset: null, ...(a.part ? { part: a.part } : {}) };
      where = `on ${agent}’s rig${a.part ? ` (${a.part})` : ''}`;
    } else if (a.clip || a.film) {
      target = { kind: a.clip ? 'clip' : 'film', ref: a.clip ?? a.film, offset: null, time: a.time ?? 0 };
      where = `at ${a.time ?? 0} s of ${a.clip ? `clip ${a.clip}` : `the film (${a.film})`}`;
    } else if (typeof a.x === 'number' && typeof a.z === 'number') {
      const g = this.groundY(a.x, a.z);
      position = [a.x, g + h, a.z];
      target = { kind: 'terrain', ref: null, offset: [0, h, 0], ...(place ? { place } : {}) };
      where = `on the ground at ${a.x}, ${a.z}`;
      ghost = { rings: [[a.x, a.z, 0.6]], colour: NOTE_COLOUR[status] };
    } else {
      const e = this.entry(a.id);
      const rec = this.rec(e.id) ?? e.node;
      const oy = this.ed.ctx.sim?.world?.origins?.[e.id]?.[1] ?? (typeof rec.y === 'number' ? rec.y : 0);
      // (its uid given to the object only when applied: a preview changes nothing of the scene)
      const ref = T.live ? ensureUid(e.node, (u) => this.entries().some((q) => q.node.uid === u)) : e.node.uid ?? '(given when applied)';
      const offset = [0, h, 0];
      position = [rec.x ?? 0, oy + h, rec.z ?? 0].map((v) => Math.round(v * 1000) / 1000);
      target = { kind: 'object', ref, offset, ...(place ? { place } : {}) };
      where = `on ${label(e.node.type).toLowerCase()} ${e.id}`;
      ghost = { rings: [[position[0], position[2], 0.6]], colour: NOTE_COLOUR[status] };
    }
    const n = addNote(T.notes, { target, position, text: a.text, author: 'assistant', status });
    return { summary: `A note (${status}) ${where}: “${a.text.length > 60 ? `${a.text.slice(0, 59)}…` : a.text}”`, ghost, result: { annotationId: n.id } };
  },
  replyToAnnotation(a, T) {
    const n = replyNote(T.notes, a.id, { author: 'assistant', text: a.text, status: a.status });
    return { summary: `A reply to note ${n.id}${a.status ? ` (now ${a.status})` : ''}: “${a.text.length > 60 ? `${a.text.slice(0, 59)}…` : a.text}”`, result: { annotationId: n.id } };
  },
  resolveAnnotation(a, T) {
    const n = resolveNote(T.notes, a.id, { author: 'assistant', text: a.text });
    return { summary: `Note ${n.id} marked done${a.text ? `: “${a.text.length > 60 ? `${a.text.slice(0, 59)}…` : a.text}”` : ''}`, result: { annotationId: n.id } };
  },
};

Object.assign(AssistantApi.prototype, {
  /** The scene's terrains: [{ k, node }]. */
  terrainsIn(scene) {
    const ed = this.ed;
    const T = this.entries(scene).map((e, k) => ({ k, node: e.node, parent: e.parent })).filter((e) => e.node.type === 'terrain' && e.parent < 0);
    // (the one the Terrain mode edits first)
    const at = T.findIndex((t) => t.k === ed.terrainMode?.k || t.k === ed.sel);
    if (at > 0) T.unshift(...T.splice(at, 1));
    return T;
  },
  terrainIn(scene, id) {
    const T = this.terrainsIn(scene);
    const t = id !== undefined ? T.find((q) => q.k === id) : T[0];
    if (!t) throw new Error(id !== undefined ? `Object ${id} is not a terrain.` : 'The scene has no terrain: ⛰ Terrain › + New terrain (or placeObject { type: "terrain" }) first.');
    return t;
  },
  /** A world point in a terrain's frame ([x, z]): about its centre, turned with it. */
  toTerrain(node, x, z) {
    const R = rotationMatrix(node.rotation ?? 0, 0, 0);
    const dx = x - (node.x ?? 0), dz = z - (node.z ?? 0);
    return [r2(R[0] * dx + R[6] * dz), r2(R[2] * dx + R[8] * dz)];
  },
  /** A brush stroke into a terrain's brush layer (as the Terrain mode's stroke: world/gen/terrain/terrainLayer.js). */
  async strokeOn(node, stroke) {
    const [{ layerFor, applyStroke, encodeLayer, layerEmpty }, { terrainField }, { groundSampler, waterSampler }] = await Promise.all([import('../world/gen/terrain/terrainLayer.js'), import('../world/gen/terrain/terrain.js'), import('./terrainMode.js')]);
    const p = resolveParams(MODELS.terrain, node.params);
    const h = this.ed.ctx.sim?.world?.h ?? this.ed.ctx.scene.world?.h ?? 0.2;
    const D = layerFor(p);
    const F = terrainField(p, h);
    const done = applyStroke(D, stroke, groundSampler(F), waterSampler(F, p));
    // (a reef on land: refused, the layer as it was)
    if (done?.refused) return done;
    node.params.layer = layerEmpty(D) ? null : encodeLayer(D);
    return done;
  },
  async agentField(a, T, field) {
    const { normalizeAgent } = await import('../ai/agents.js');
    const name = a.name ?? this.ed.rigAgent;
    const i = T.lib.findIndex((q) => q.name === name);
    if (i < 0) throw new Error(name ? `No agent "${name}" (listAgents lists them).` : 'Which agent? Give his name (listAgents), or pick one in the Rig.');
    const A = T.lib[i];
    if (field !== 'kit' && A.kind !== 'human') throw new Error(`${name} is a ${A.kind}: only a human has a ${field} to set.`);
    const want = a[field] ?? {};
    const was = A[field] ?? {};
    const next = normalizeAgent({ ...A, [field]: { ...was, ...want } });
    T.lib[i] = next;
    const kept = Object.keys(want).filter((k) => JSON.stringify(next[field]?.[k]) === JSON.stringify(want[k]));
    const dropped = Object.keys(want).filter((k) => !kept.includes(k));
    if (!kept.length) throw new Error(`None of those are fields of his ${field} (or their values are out of range): ${dropped.join(', ')}. getAgent shows them.`);
    return { summary: `${name}’s ${field}: ${kept.map((k) => `${k} ${JSON.stringify(was[k] ?? null)} → ${JSON.stringify(next[field][k])}`).join(', ')}${dropped.length ? ` (not taken: ${dropped.join(', ')})` : ''}` };
  },
});

// the studio's tools (PLAN3 FR: editor/assistantStudio.js): its reads and views as methods, its edits as plans
Object.assign(AssistantApi.prototype, studioMethods);
Object.assign(AssistantApi.prototype.plans, studioPlans);
// the scripts' tools (PLAN3 FT: editor/assistantScripts.js) and the authoring tools (editor/assistantAuthoring.js)
Object.assign(AssistantApi.prototype, scriptMethods, authoringMethods, libraryFileMethods, rigEventMethods, rigDetailMethods, rigTuningMethods, rigLayoutMethods, sceneMethods, speechMethods);
Object.assign(AssistantApi.prototype.plans, scriptPlans, authoringPlans, libraryFilePlans);
Object.assign(AssistantApi.prototype.plans, rigEventPlans, rigDetailPlans, rigTuningPlans, rigLayoutPlans, scenePlans, speechPlans);
// the game logic's tools (FEAT-152: logic/logicTools.js): the scene's rules and scripts
Object.assign(AssistantApi.prototype, logicMethods);
Object.assign(AssistantApi.prototype.plans, logicPlans);
// the transport tools (FEAT-238 RT4: editor/assistantTransport.js): routes with stations, lines, departures
Object.assign(AssistantApi.prototype, transportMethods);
Object.assign(AssistantApi.prototype.plans, transportPlans);
// the water path tools (FEAT-235 W4: editor/assistantWater.js): lay a path, a structure on it, work a gate or lock
Object.assign(AssistantApi.prototype, waterMethods);
Object.assign(AssistantApi.prototype.plans, waterPlans);
// the Rig's View › Ground (FEAT-258: editor/assistantGround.js): done when called
Object.assign(AssistantApi.prototype, groundMethods);
// the hit marks' numbers (WP-WOUNDTUNE, FEAT-273: editor/assistantWounds.js): done when called
Object.assign(AssistantApi.prototype, woundMethods);
// bandages on a person (FEAT-435: editor/assistantBandages.js): an edit of the agents' library, one undo step
Object.assign(AssistantApi.prototype.plans, bandagePlans);
// the face's emotions (FEAT-375: editor/assistantEmotions.js): done when called, kept in this browser
Object.assign(AssistantApi.prototype, emotionMethods);
// (a road's traffic density, the city's flow distance and buses' hours, FEAT-247: editor/assistantCityTraffic.js)
Object.assign(AssistantApi.prototype, cityTrafficMethods);
Object.assign(AssistantApi.prototype.plans, cityTrafficPlans);
// the 📦 Objects' tools (PLAN3 GE: editor/assistantObjects.js)
Object.assign(AssistantApi.prototype, objectMethods);
// the generation tools (FEAT-3, FEAT-4: editor/assistantGenerate.js): done when called
Object.assign(AssistantApi.prototype, generateMethods);
// the floor plan and world map tools (editor/assistantWorld.js): done when called; list/setWorldTools configure
Object.assign(AssistantApi.prototype, worldMethods);
// the lip sync / face capture tools (rig/faceMocapRun.js): done when called
Object.assign(AssistantApi.prototype, lipSyncMethods);
// FEAT-7: "rig this" (rigModel) and the camera moved (moveCamera): editor/assistantRigTools.js, done when called
Object.assign(AssistantApi.prototype, rigToolMethods);
/** A 📦 Objects library object (its name or id) placed as + Add's "From 📦 Objects" does (placeObject { object }). */
AssistantApi.prototype.placeLibraryObject = function (a, T) {
  // (one of its looks: look, or '<id>#<look>', PLAN3 HL: objects/objectLooks.js)
  const [w0, lk] = splitLook(a.object ?? a.params?.id ?? '');
  const w = w0.toLowerCase();
  const all = libraryEntries().filter((E) => E.shape);
  const E = getEntry(w0) ?? all.find((x) => x.name.toLowerCase() === w) ?? all.find((x) => x.name.toLowerCase().includes(w));
  if (!E) throw new Error(`No object "${a.object ?? a.params?.id}" in the 📦 Objects library${all.length ? ` (${all.slice(0, 12).map((x) => x.name).join(', ')}${all.length > 12 ? '…' : ''})` : ' (it is empty, or its objects are still loading)'}.`);
  const sc = a.scale ?? 1;
  const look = a.look ?? lk;
  const LK = objectLooks(E);
  if (look && !LK?.list.some((l) => l.key === look)) throw new Error(`${E.name} has no look "${look}"${LK ? ` (its looks: ${LK.list.map((l) => l.key).join(', ')})` : ' (it has none)'}.`);
  const id = lookedId(E, look);
  // (rigged: an animal with it as its body, objects/rigFit.js; else, or in another look, an imported object '<id>#<look>')
  const rig = id === E.id ? rigAnimalParams(E, sc) : null;
  const o = rig ? { type: 'animal', params: rig, x: r2(a.x), z: r2(a.z), rotation: a.rotation ?? 0 } : { type: 'imported', params: { ...importedParams(E, sc), id }, x: r2(a.x), z: r2(a.z), rotation: a.rotation ?? 0, ignite: false };
  if (typeof a.y === 'number') o.y = r2(a.y);
  const S = T.scene;
  uniquifyPlaces(o, placeKeys(S));
  // (a 📦 airport: its station's id unique in the scene, for flights to name)
  stampAirportStation(o, S.objects);
  S.objects.push(o);
  const at = this.entries(S).findIndex((e) => e.node === o);
  const [sx, sy, sz] = (E.shape.size ?? [1.2, 1.2, 1.2]).map((v) => v * sc);
  return { summary: `Place 📦 ${E.name}${id !== E.id ? ` (${look})` : ''}${rig ? ` (rigged: an animal, moving as a ${rig.species})` : ''} at ${o.x}, ${o.z}${o.rotation ? `, turned ${o.rotation}°` : ''}${sc !== 1 ? `, scaled ${sc}` : ''}`, ghost: { box: [o.x, (typeof o.y === 'number' ? o.y : 0) + this.groundY(o.x, o.z) + sy / 2, o.z, sx, sy, sz], turn: o.rotation }, select: o, result: { id: at } };
};
Object.assign(AssistantApi.prototype.plans, objectPlans);
