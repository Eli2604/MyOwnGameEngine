/**
 * Scene files (PLAN3 DH): a scene as a data file, opened, edited, saved, played; the built-in
 * scenes are such files, each in an example project (public/examples/scenes/<id>/, files/project.js; written
 * by scripts/scenes.mjs).
 *
 * A scene file is JSON (`<name>.scene.json`), one file: the scene and what it brings with it.
 *
 *   {
 *     "format": "fireSim.scene", "version": 1,
 *     "id": "suvTrack",                    the example's key (?scenario=…); a scene of your own: none
 *     "name": "…", "description": "…",
 *     "start": { "as": "environment" | "movie" | "edit", "walk": false, "zone": null, "story": null },
 *                                          how it starts by default (startOf): played as a place
 *                                          (walk: walking in it), its movie played, or opened to edit;
 *                                          story: a storyline of its library (its id or name) run as it
 *                                          starts in Play (WP-MOVIESCENE: editor/fileMenu.js play)
 *     "scene": { world, weather, timeScale, view, objects | zones + startZone, places, … }
 *                                          the scene's description: the
 *                                          engine's models (src/models/index.js MODELS) with their
 *                                          parameters, the terrain's areas and brush layer
 *                                          (world/gen/terrain/terrainLayer.js, in its params), the weather,
 *                                          the film cameras and the movie (cinema/), the groups
 *                                          placed (library/models/agentGroup.json: their definitions with them);
 *                                          a sequence's script track (movie.sequences[i].script) and a
 *                                          film of places (scene.film: the intro's, the office raid's):
 *                                          beats, cues at a time or on an event, actions, shots (PLAN3 DO:
 *                                          cinema/filmScript.js); a sequence's and a clip's `look`
 *     — or, a variant of another file (the old scenario keys that are now a place of a world):
 *     "base": "fantasy", "at": { "zone": "temple", "weather": {…}, "view": {…}, "walkStart": {…} },
 *     and, a world that is its base plus a little (FEAT-493: the intro the Fantasy world with its wreck and film,
 *     heliBattle the carrier world with its helicopters, region over the Port city's cities):
 *     "patch": {…}                         its differences from its base (after its at): places, objects and
 *                                          settings added, taken away or changed (files/scenePatch.js: a merge
 *                                          patch with $seq, $from, $order, $value); written by the editor's save
 *                                          and scripts/scenes.mjs (variantOf), never by hand
 *     "library": { "agents": […], "groups": […], "stories": […], "clips": {…}, "partClips": {…},
 *                  "animSets": {…} }      what of the editor's libraries it uses (pickLibrary):
 *                                          the agents and groups it names, the stories that play
 *                                          it, the clips edited (their sound cues: audio/cues.js)
 *     "bake": { "file": "suvTrack.bake", "version": 1, "keys": […] }
 *                                          its bake beside it (sim/bake.js), if it has one
 *   }
 *
 * An older file (the editor's Export JSON: the scene description bare) opens too (readSceneFile).
 *
 * No DOM, no three.js (the tests and scripts/scenes.mjs use it in node).
 */
import { renameObjectIds } from '../objects/libraryIds.js';
import { playsFilm } from '../cinema/filmKinds.js';
import { citiesSaved } from '../world/gen/city/citySaved.js';
import { liftPlaces } from '../models/composite.js';
import { normalizeCableNodesInScene } from './cableData.js';
import { rebasePeople } from '../ai/oldKits.js';
import { graphSceneGroups } from '../ai/groupGraphs.js';
import { scenePatch, applyScenePatch } from './scenePatch.js';

export const SCENE_FORMAT = 'fireSim.scene';
export const SCENE_VERSION = 1;
export const SCENE_EXT = '.scene.json';
/** How a scene file starts: played as a place you are in, its movie played, opened to edit. */
export const START_MODES = ['environment', 'movie', 'edit'];

const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

/** Is it a scene's description (world and objects, or zones)? */
export function isSceneDesc(d) {
  if (!d || typeof d !== 'object') return false;
  if (d.page) return true; // (a page of its own: the Rig, the drone camp)
  if (d.zones && typeof d.zones === 'object') return Object.values(d.zones).every((z) => z?.world && Array.isArray(z.objects));
  return !!d.world && Array.isArray(d.objects);
}

/** Does the scene have a movie to play: the intro's or the office's film, or a place's movie of camera clips (cinema/)? */
export function hasMovie(scene) {
  if (!scene) return false;
  if (playsFilm(scene) || scene.film?.beats?.length) return true;
  const seqs = (m) => (m?.sequences ?? []).some((s) => (s.clips ?? s.shots ?? []).length || s.script?.beats?.some((B) => B.cues?.length));
  if (seqs(scene.movie)) return true;
  return Object.values(scene.zones ?? {}).some((z) => seqs(z.movie));
}

/** The default start of a scene: its film played if it is one (the intro, the office, the spell hall), else played as a place. */
export function defaultStart(scene) {
  if (playsFilm(scene)) return { as: 'movie' };
  return { as: 'environment' };
}

/** A file's start, made sound: { as, walk, zone, story } (zone and story only when given). */
export function startOf(file) {
  const s = file?.start ?? {};
  const as = START_MODES.includes(s.as) ? s.as : defaultStart(file?.scene).as;
  const o = { as, walk: !!s.walk };
  if (typeof s.zone === 'string' && s.zone) o.zone = s.zone;
  // (WP-MOVIESCENE: the storyline run as it starts in Play, a story of its library by id or name)
  if (typeof s.story === 'string' && s.story) o.story = s.story;
  return o;
}

/**
 * A scene as a file. scene: its description (as the editor has it: the simulation's additions
 * left out); opts: { id, start, library, bake, weather (the weather as it is now, for the scene's) }.
 */
export function toSceneFile(scene, opts = {}) {
  const s = clone({ ...scene, ...(opts.weather ? { weather: opts.weather } : {}) });
  // (cables saved in their canonical form: path nodes, hooks, strands and params)
  normalizeCableNodesInScene(s);
  // (what the page added as it ran: not the scene's)
  delete s.voxelScale;
  if (s.zones) delete s.zone;
  if (s.zones) {
    delete s.world;
    delete s.objects;
    // (a place lifted out of its object, models/composite.js liftPlaces: kept once, in its object; liftPlaces lifts it
    // again on reading and drops such copies, so an older file holding both still reads the same. FEAT-220: a city's
    // insides and their furniture were stored twice)
    for (const [k, z] of Object.entries(s.zones)) if (z?.type === 'place') delete s.zones[k];
  }
  // (a city placed in the editor: what the generator made for it as it opened kept in the file, read the next time;
  // world/gen/city/citySaved.js, FEAT-220)
  citiesSaved(s);
  // (WP-GROUPGRAPH2: its placed groups written with their graphs, one made from the old fields where it had none)
  graphSceneGroups(s);
  const f = { format: SCENE_FORMAT, version: SCENE_VERSION };
  if (opts.id) f.id = opts.id;
  f.name = s.name ?? 'Untitled scene';
  if (s.description) f.description = s.description;
  const st = startOf({ start: { ...defaultStart(s), ...(opts.start ?? {}) }, scene: s });
  f.start = { as: st.as, ...(st.walk ? { walk: true } : {}), ...(st.zone ? { zone: st.zone } : {}), ...(st.story ? { story: st.story } : {}) };
  f.scene = s;
  const lib = opts.library && libraryEmpty(opts.library) ? null : opts.library;
  if (lib) f.library = clone(lib);
  if (opts.bake) f.bake = clone(opts.bake);
  return f;
}

/**
 * A variant of another file: its base (an id) and where it starts (zone, weather, view, walkStart); meta.patch: its
 * differences from its base (FEAT-493: variantOf makes it), meta.library, meta.bake as a scene file has them.
 */
export function variantFile(id, base, at, meta = {}) {
  const f = { format: SCENE_FORMAT, version: SCENE_VERSION };
  if (id) f.id = id;
  if (meta.name) f.name = meta.name;
  if (meta.description) f.description = meta.description;
  f.start = { as: 'environment', ...(meta.start ?? {}) };
  f.base = base;
  if (at && Object.keys(at).length) f.at = clone(at);
  else if (!meta.patch) f.at = {};
  if (meta.patch !== undefined) f.patch = clone(meta.patch);
  if (meta.library) f.library = clone(meta.library);
  if (meta.bake) f.bake = clone(meta.bake);
  return f;
}

/**
 * A scene saved as a variant of its base (FEAT-493): only its differences. baseScene: the base's scene as its file
 * reads (a variant's resolved, not lifted: resolveVariant); file: the scene's own file (toSceneFile: its name,
 * description, start, scene, library, bake); at: where the variant starts in its base (kept when the scene is that,
 * the patch on top of it otherwise). → the variant file, whose scene reads back as file.scene to its key order.
 */
export function variantOf(file, base, baseScene, at = null) {
  const from = applyAt(baseScene, at ?? {});
  const patch = scenePatch(from, file.scene);
  return variantFile(file.id ?? null, base, at, {
    name: file.name,
    description: file.description,
    start: file.start,
    patch: patch ?? (at && Object.keys(at).length ? undefined : {}),
    library: file.library,
    bake: file.bake,
  });
}

/** A file read is a world on another's (base and patch: its own scene, its own key), not a place of it (base and at). */
export const isWorldVariant = (read) => !!(read?.base && (read.patch ?? read.file?.patch));
/** The base a variant opens as (the page's and the bake's key): a place variant's base; a world variant is its own. */
export const placeBaseOf = (read) => (read?.base && !isWorldVariant(read) ? read.base : null);

/** The file's text: stable (keys as they are), indented when small, compact when large. */
export function sceneFileText(file, { pretty = null } = {}) {
  const compact = JSON.stringify(file);
  if (pretty === false || (pretty == null && compact.length > 200000)) return compact + '\n';
  return JSON.stringify(file, null, 1) + '\n';
}

/**
 * A file's text (or its parsed JSON) read: → { file, scene?, base?, at?, start, library, id, name, legacy }.
 * Throws with a reason when it is not a scene file. An old file (a bare scene description) is
 * taken as version 1's scene (legacy: true).
 */
export function readSceneFile(text) {
  let d;
  try {
    d = typeof text === 'string' ? JSON.parse(text) : text;
  } catch (e) {
    throw new Error(`Not a scene file (not JSON: ${e.message})`);
  }
  if (!d || typeof d !== 'object') throw new Error('Not a scene file');
  // (a 📦 object named by an old id, before the library was in folders: the id it has now, PLAN3 HC)
  d = renameObjectIds(d);
  const legacy = d.format === undefined && isSceneDesc(d);
  if (legacy) d = toSceneFile(d, {});
  else if (d.format !== SCENE_FORMAT) throw new Error(`Not a scene file (format ${JSON.stringify(d.format ?? null)})`);
  if (!Number.isInteger(d.version) || d.version < 1) throw new Error('Not a scene file (no version)');
  if (d.version > SCENE_VERSION) throw new Error(`A newer scene file (version ${d.version}; this editor reads up to ${SCENE_VERSION})`);
  if (d.base) {
    if (typeof d.base !== 'string') throw new Error('A variant names its base by id');
    if (d.patch !== undefined && (!d.patch || typeof d.patch !== 'object' || Array.isArray(d.patch))) throw new Error("A variant's patch is an object (its differences from its base)");
  } else if (!isSceneDesc(d.scene)) throw new Error('Not a scene file (no world and objects, nor places)');
  // (cables as files in the world are read in their canonical form: path nodes, hooks, strands)
  if (d.scene) normalizeCableNodesInScene(d.scene);
  // (an old file's people, their kits naming no base, read as the blank person with their own kit or as the soldier they
  // are, once: FEAT-274 WP-REBASE stage 3, ai/oldKits.js; its squads' men, its agents placed, its groups' and library's)
  if (d.scene) rebasePeople(d.scene);
  // (WP-GROUPGRAPH2: an old file's placed groups, no graph of their own, read as the graph of their old fields: they play
  // from it, and are saved with it; ai/groupGraphs.js)
  if (d.scene) graphSceneGroups(d.scene);
  if (d.library) rebasePeople(d.library);
  return { file: d, scene: d.scene ?? null, base: d.base ?? null, at: d.at ?? null, patch: d.patch ?? null, start: startOf(d), library: d.library ?? null, id: d.id ?? null, name: d.name ?? d.scene?.name ?? null, legacy };
}

/**
 * A variant's scene: its base's scene with where it starts (as files/sceneKeys.js openKey does
 * for an old key): the start place, its weather (over the weather it has, or shares: weatherOf),
 * its camera, where you start walking. weathers: named weathers (a name instead of the values).
 */
export function applyAt(baseScene, at = {}, weathers = {}) {
  const sc = clone(baseScene);
  const zone = at.zone;
  // (a place in an object, kept there by its file: lifted to be started in, FEAT-220)
  if (zone && sc.zones && !sc.zones[zone]) liftPlaces(sc);
  if (zone && sc.zones?.[zone]) {
    sc.startZone = zone;
    const w = typeof at.weather === 'string' ? weathers[at.weather] : at.weather;
    if (w) {
      const zd = sc.zones[zone];
      const src = sc.zones[zd.weatherOf] ?? zd;
      src.weather = { ...(src.weather ?? {}), ...w };
    }
    if (at.view) sc.zones[zone].view = { ...(sc.zones[zone].view ?? {}), ...at.view };
    if (at.walkStart) sc.zones[zone].walkStart = { ...at.walkStart, p: at.walkStart.p.slice() };
  }
  return sc;
}

/**
 * A variant's scene from its base's (the base's file read, or a variant's resolved: not lifted): its start applied
 * (applyAt), then its patch (FEAT-493), the result read as a file's scene is (its cables, its people).
 * weathers: named weathers. → a copy.
 */
export function resolveVariant(baseScene, read, weathers = {}) {
  let sc = applyAt(baseScene, read.at ?? {}, weathers);
  if (read.patch) {
    sc = applyScenePatch(sc, read.patch);
    normalizeCableNodesInScene(sc);
    rebasePeople(sc);
  }
  return sc;
}

/**
 * A file read (readSceneFile) to its scene: a variant's base loaded (loadBase(id) → a promise of
 * the base's file read; a base may be a variant itself) and its start and patch applied. → Promise<scene> (a copy, to edit).
 */
export async function sceneOfFile(read, loadBase = null) {
  if (!read.base) return clone(read.scene);
  return resolveVariant(await baseSceneOf(read, loadBase), read);
}

/**
 * A variant's base's scene as it reads (its file's, or a variant's resolved; not lifted): what the variant's start
 * and patch apply to, and what the editor's save takes its differences from (variantOf). → Promise<scene>.
 */
export async function baseSceneOf(read, loadBase = null, seen = new Set()) {
  if (!loadBase) throw new Error(`This scene is a variant of "${read.base}": open it from the examples`);
  if (seen.has(read.base)) throw new Error(`A variant's bases go round: "${read.base}" again`);
  seen.add(read.base);
  const b = await loadBase(read.base);
  return b.base ? resolveVariant(await baseSceneOf(b, loadBase, seen), b) : b.scene;
}

/* ------------------------------------------------------------------ the editor's libraries */

/** Every string in a value (deep): what a scene names. */
function stringsIn(v, out = new Set()) {
  if (typeof v === 'string') out.add(v);
  else if (Array.isArray(v)) for (const x of v) stringsIn(x, out);
  else if (v && typeof v === 'object') for (const x of Object.values(v)) stringsIn(x, out);
  return out;
}

const libraryEmpty = (L) => !L || Object.values(L).every((v) => (Array.isArray(v) ? !v.length : !v || !Object.keys(v).length || Object.values(v).every((x) => x && typeof x === 'object' && !Object.keys(x).length)));

/**
 * What of the editor's libraries a scene file takes with it: the agents (ai/agents.js) and groups
 * (ai/groups.js) it names (by name or id, anywhere in it: a group placed, an agent in a group), the
 * agents those groups name, the stories that play it (story/story.js: a node of the scene `id`), and
 * the clip libraries edited (ai/customAnims.js clips with their sound cues, rig/rigParts.js part
 * clips, ai/agents.js anim sets) when they hold anything. lib: { agents, groups, stories, clips,
 * partClips, animSets } as the editor has them.
 */
export function pickLibrary(scene, lib = {}, { id = null } = {}) {
  const named = stringsIn(scene);
  const groups = (lib.groups ?? []).filter((g) => named.has(g.id) || named.has(g.name));
  const agentNames = new Set([...named, ...groups.flatMap((g) => (g.members ?? []).map((m) => m.agent).filter(Boolean))]);
  const agents = (lib.agents ?? []).filter((a) => agentNames.has(a.name));
  const stories = id ? (lib.stories ?? []).filter((s) => (s.nodes ?? []).some((n) => n.scene === id)) : [];
  const out = {};
  if (agents.length) out.agents = clone(agents);
  if (groups.length) out.groups = clone(groups);
  if (stories.length) out.stories = clone(stories);
  const hasAny = (o) => o && Object.values(o).some((v) => v && typeof v === 'object' && Object.keys(v).length);
  if (hasAny(lib.clips)) out.clips = clone(lib.clips);
  if (hasAny(lib.partClips)) out.partClips = clone(lib.partClips);
  if (lib.animSets && Object.keys(lib.animSets).length) out.animSets = clone(lib.animSets);
  return out;
}

/**
 * A file's library merged into the editor's (a new entry added, one of the same name or id
 * replaced by the file's; the clip libraries by clip id). → { agents, groups, stories, clips,
 * partClips, animSets, added: { agents, groups, stories, clips } } (the libraries as they are to be kept).
 */
export function mergeLibrary(cur = {}, file = {}) {
  const added = { agents: 0, groups: 0, stories: 0, clips: 0 };
  const byKey = (list, extra, key, what) => {
    const out = [...(list ?? [])];
    for (const e of extra ?? []) {
      const i = out.findIndex((q) => key(q) === key(e));
      if (i >= 0) out[i] = clone(e);
      else out.push(clone(e));
      added[what]++;
    }
    return out;
  };
  const clipLib = (a, b) => {
    if (!b) return a;
    const o = clone(a ?? {}) ?? {};
    for (const [k, v] of Object.entries(b)) {
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        o[k] = { ...(o[k] ?? {}), ...clone(v) };
        added.clips += Object.keys(v).length;
      } else o[k] = clone(v);
    }
    return o;
  };
  return {
    agents: byKey(cur.agents, file.agents, (a) => a.name, 'agents'),
    groups: byKey(cur.groups, file.groups, (g) => g.id ?? g.name, 'groups'),
    stories: byKey(cur.stories, file.stories, (s) => s.id ?? s.name, 'stories'),
    clips: clipLib(cur.clips, file.clips),
    partClips: clipLib(cur.partClips, file.partClips),
    animSets: { ...(cur.animSets ?? {}), ...(clone(file.animSets) ?? {}) },
    added,
  };
}

/* ------------------------------------------------------------------ names */

/** A file name for a scene: its name, plain (a-z, 0-9, -), with .scene.json. */
export function sceneFileName(name, ext = SCENE_EXT) {
  const base =
    String(name ?? 'scene')
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'scene';
  return base + ext;
}
