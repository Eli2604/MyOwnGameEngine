/**
 * Projects (PLAN3 EP): a project is a folder, opened and saved whole, as a real engine's editor has it.
 *
 *   my-project/
 *     project.json              the project file: its title, description, category, thumbnail and
 *                               start scene (and how it starts), its scene files, what else it holds
 *     <name>.scene.json …       its scene file(s) (editor/sceneFile.js); a variant (`base`) of a scene
 *                               of the same folder, or of an example (referenced, not copied)
 *     library.json              its own agents, groups, stories, clips and their sounds (what a scene
 *                               file's `library` holds: sceneFile.js pickLibrary), when it has any
 *     models.json               the imported models its scenes place (models/modelLibrary.js, their
 *                               files inside), when it has any
 *     <name>.bake               its start scene's bake (sim/bake.js), when it has one
 *     thumbnail.svg | .png      its picture in the Open dialog
 *
 *   {
 *     "format": "fireSim.project", "version": 1,
 *     "id": "crag", "title": "…", "description": "…", "category": "Humans, skills and squads",
 *     "start": { "scene": "crag.scene.json", "as": "environment", "walk": false },
 *     "scenes": ["crag.scene.json"],
 *     "thumbnail": "thumbnail.svg",
 *     "uses": ["portCity"],          the example projects its scenes build on (a variant's base)
 *     "library": "library.json", "models": "models.json", "bake": "crag.bake",
 *     "showcase": "crag"             its card in showcase.html (an example's)
 *   }
 *
 * The examples are such projects, in public/examples/scenes/<id>/ (one per built-in scene, made from the
 * code by scripts/scenes.mjs export), listed in public/examples/scenes/index.json (what the Open dialog
 * shows without reading every folder: titles, descriptions, categories as the showcase groups them,
 * thumbnails, each relative to scenes/). ?scene=<id> and ?project=<id> open one (findExample). They were
 * at public/examples/<id>/ before: a link or a copy still there is read from the old place when the new
 * one has nothing (exampleUrls, movedExampleUrl).
 *
 * No DOM, no three.js (the tests and scripts/scenes.mjs use it in node).
 */
import { SCENE_EXT, START_MODES } from './sceneFile.js';
import { buildingRig } from '../models/buildingFile.js';

export const PROJECT_FORMAT = 'fireSim.project';
export const PROJECT_VERSION = 1;
export const PROJECT_FILE = 'project.json';
export const EXAMPLES_FORMAT = 'fireSim.examples';
/** The examples' folder (served from public/): the kinds' folders in it (agents/, groups/, objects/, rigs/, stories/), and scenes/. */
export const EXAMPLES_DIR = 'examples/';
/** The example projects' folder (one folder each) and their index.json. */
export const SCENES_DIR = `${EXAMPLES_DIR}scenes/`;
const KIND_FOLDERS = ['agents', 'groups', 'objects', 'rigs', 'stories', 'scenes'];
export const LIBRARY_FILE = 'library.json';
export const MODELS_FILE = 'models.json';
export const OTHER = 'Other examples';

const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

/** A project's folder name (and id) from its title: plain (a-z, 0-9, -). */
export function projectSlug(title) {
  return (
    String(title ?? 'project')
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'project'
  );
}

/** A start made sound: { scene, as, walk? }. */
function startOf(p, scenes) {
  const s = p?.start ?? {};
  const scene = typeof s.scene === 'string' && s.scene ? s.scene : scenes[0];
  const o = { scene, as: START_MODES.includes(s.as) ? s.as : 'environment' };
  if (s.walk) o.walk = true;
  return o;
}

/**
 * A project file. p: { id, title, description, category, start: { scene, as, walk }, scenes,
 * thumbnail, uses, library, models, bake, showcase }; the keys in a stable order, the empty left out.
 */
export function toProjectFile(p = {}) {
  const scenes = (p.scenes?.length ? p.scenes : [p.start?.scene].filter(Boolean)).map(String);
  if (!scenes.length) throw new Error('A project has a scene file');
  const f = { format: PROJECT_FORMAT, version: PROJECT_VERSION };
  if (p.id) f.id = String(p.id);
  f.title = String(p.title ?? p.id ?? 'Untitled project');
  if (p.description) f.description = String(p.description);
  if (p.category) f.category = String(p.category);
  f.start = startOf(p, scenes);
  if (!scenes.includes(f.start.scene)) scenes.unshift(f.start.scene);
  f.scenes = scenes;
  for (const k of ['thumbnail', 'library', 'models', 'bake', 'showcase']) if (p[k]) f[k] = String(p[k]);
  if (p.uses?.length) f.uses = [...p.uses].map(String);
  return f;
}

/** A project file's text (or its JSON) read: → the project (toProjectFile's). Throws with a reason when it is not one. */
export function readProjectFile(text) {
  let d;
  try {
    d = typeof text === 'string' ? JSON.parse(text) : text;
  } catch (e) {
    throw new Error(`Not a project file (not JSON: ${e.message})`);
  }
  if (!d || typeof d !== 'object' || d.format !== PROJECT_FORMAT) throw new Error(`Not a project file (format ${JSON.stringify(d?.format ?? null)})`);
  if (!Number.isInteger(d.version) || d.version < 1) throw new Error('Not a project file (no version)');
  if (d.version > PROJECT_VERSION) throw new Error(`A newer project file (version ${d.version}; this editor reads up to ${PROJECT_VERSION})`);
  if (!Array.isArray(d.scenes) && !d.start?.scene) throw new Error('A project file names its scene files');
  return toProjectFile(d);
}

/** The project file's text (indented: small, read by people too). */
export const projectFileText = (p) => JSON.stringify(toProjectFile(p), null, 1) + '\n';

/** A scene file's id from its file name (crag.scene.json → crag). */
export const sceneIdOf = (name) => String(name ?? '').split('/').pop().replace(/(\.scene)?\.json$/i, '');

/* ------------------------------------------------------------------ the examples' list */

/** The examples' index read (public/examples/scenes/index.json): → { categories, projects }. */
export function readExamplesIndex(json) {
  const d = typeof json === 'string' ? JSON.parse(json) : json;
  if (d?.format !== EXAMPLES_FORMAT || !Array.isArray(d.projects)) throw new Error('Not the examples index');
  return { categories: d.categories ?? [], projects: d.projects };
}

/**
 * An example by id: a project's id, or the id of a scene file in one (an old ?scene= or ?scenario=
 * key). → { project (its index entry), scene: its file name } or null.
 */
export function findExample(index, id) {
  const list = index?.projects ?? index ?? [];
  if (!id) return null;
  const p = list.find((e) => e.id === id) ?? list.find((e) => (e.scenes ?? []).some((s) => sceneIdOf(s) === id));
  if (!p) return null;
  const scene = p.id === id ? p.scene : (p.scenes ?? []).find((s) => sceneIdOf(s) === id);
  return { project: p, scene: scene ?? p.scene };
}

/** The address of an example's file (its folder under public/examples/scenes/). */
export const exampleUrl = (projectId, file, dir = SCENES_DIR) => `${dir}${encodeURIComponent(projectId)}/${file.split('/').map(encodeURIComponent).join('/')}`;
/** Where an example's file is looked for: its folder under scenes/, then where the examples were before (public/examples/<id>/). */
export const exampleUrls = (projectId, file) => [exampleUrl(projectId, file), exampleUrl(projectId, file, EXAMPLES_DIR)];
/**
 * An address of the old layout (…examples/<id>/<file>, …examples/index.json) as it is now (…examples/scenes/…);
 * null when it is not one (already under scenes/, a kind's folder, or not an example's).
 */
export function movedExampleUrl(url) {
  const m = /^(.*?(?:^|\/))examples\/([^/?#]+)(\/.*)?$/.exec(String(url ?? ''));
  if (!m || KIND_FOLDERS.includes(m[2]) || (!m[3] && m[2] !== 'index.json')) return null;
  return `${m[1]}examples/scenes/${m[2]}${m[3] ?? ''}`;
}

/** The examples the Open dialog shows: by category ('' or null: all) and search words (every word, anywhere in its title, description, category, id). */
export function filterExamples(list, { query = '', category = null } = {}) {
  const words = String(query).toLowerCase().trim().split(/\s+/).filter(Boolean);
  return (list ?? []).filter((e) => {
    if (e.page === 'rig.html') return false; // (the Rig is a mode of the editor, not a project)
    // (a folder's category: its sub-folders' too, Vehicles › Road under Vehicles: PLAN3 HC)
    if (category && (e.category ?? OTHER) !== category && !String(e.category ?? '').startsWith(category + ' › ')) return false;
    const text = `${e.title ?? ''} ${e.summary ?? ''} ${e.category ?? ''} ${e.id}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

/** The categories in the showcase's order, each with how many examples it holds. */
export function categoriesOf(index) {
  const list = index?.projects ?? [];
  const order = [...(index?.categories ?? [])];
  for (const e of list) if (!order.includes(e.category ?? OTHER)) order.push(e.category ?? OTHER);
  return order.map((name) => ({ name, n: list.filter((e) => (e.category ?? OTHER) === name && e.page !== 'rig.html').length })).filter((c) => c.n);
}

/* ------------------------------------------------------------------ a folder read and written */

/**
 * A folder's files (from a folder picked: the File System Access API's directory handle walked, or a
 * folder input's files with their webkitRelativePath) → the project in it:
 * { project, files: Map(name → file), sceneName } where name is the path inside the folder. files:
 * [{ path, file }] (file: a Blob/File with .text()/.arrayBuffer(), or anything with them).
 * A folder without a project.json is taken as a project of the scene files in it (the first, or
 * the one named like the folder, its start).
 */
export async function projectOfFolder(files, { folder = null } = {}) {
  // (the paths inside the folder: a folder input gives "folder/x.json"; a deeper project.json is not this one's)
  const strip = (p) => {
    const parts = String(p).replace(/\\/g, '/').split('/').filter(Boolean);
    return parts;
  };
  const all = files.map((f) => ({ parts: strip(f.path ?? f.file?.webkitRelativePath ?? f.file?.name ?? f.name), file: f.file ?? f }));
  // the shallowest project.json is the project's; its folder the root
  const pj = all.filter((f) => f.parts.at(-1) === PROJECT_FILE).sort((a, b) => a.parts.length - b.parts.length)[0];
  const rootDepth = pj ? pj.parts.length - 1 : Math.min(...all.map((f) => f.parts.length - 1));
  const rootName = pj ? pj.parts.slice(0, -1).join('/') : null;
  const map = new Map();
  for (const f of all) {
    if (pj && f.parts.slice(0, rootDepth).join('/') !== rootName) continue;
    map.set(f.parts.slice(rootDepth).join('/'), f.file);
  }
  let project;
  if (pj) project = readProjectFile(await pj.file.text());
  else {
    const scenes = [...map.keys()].filter((n) => n.endsWith(SCENE_EXT)).sort();
    if (!scenes.length) throw new Error(`No ${PROJECT_FILE} and no ${SCENE_EXT} in this folder`);
    const named = folder && scenes.find((s) => sceneIdOf(s) === folder);
    const start = named ?? scenes[0];
    project = toProjectFile({ id: folder ?? sceneIdOf(start), title: folder ?? sceneIdOf(start), start: { scene: start }, scenes: [start, ...scenes.filter((s) => s !== start)] });
  }
  if (!map.has(project.start.scene)) throw new Error(`Its start scene ${project.start.scene} is not in the folder`);
  return { project, files: map, sceneName: project.start.scene };
}

/**
 * What a project's folder holds when it is saved: [[name, data]] (data: a string, or bytes).
 * o: { project, scene: { name, file (sceneFile.js toSceneFile's, its library and bake in it) },
 * models: a model library JSON (or null), bake: { name, bytes } (or null), thumbnail: { name, data } }.
 * The library goes into library.json (the scene file keeps it too: a scene file alone opens as one).
 */
export function projectFolderFiles({ project, scene, sceneText, models = null, bake = null, thumbnail = null }) {
  const out = [];
  const p = { ...project, scenes: [...new Set([scene.name, ...(project.scenes ?? [])])], start: { ...(project.start ?? {}), scene: scene.name } };
  const lib = scene.file.library;
  if (lib && Object.keys(lib).length) {
    p.library = LIBRARY_FILE;
    out.push([LIBRARY_FILE, JSON.stringify({ format: 'fireSim.library', version: 1, ...clone(lib) }, null, 1) + '\n']);
  } else delete p.library;
  if (models?.entries?.length) {
    p.models = MODELS_FILE;
    out.push([MODELS_FILE, JSON.stringify(models) + '\n']);
  } else delete p.models;
  if (bake?.bytes) {
    p.bake = bake.name;
    out.push([bake.name, bake.bytes]);
  }
  if (thumbnail?.data) {
    p.thumbnail = thumbnail.name;
    out.push([thumbnail.name, thumbnail.data]);
  }
  out.unshift([scene.name, sceneText]);
  out.unshift([PROJECT_FILE, projectFileText(p)]);
  return out;
}

/** A project's library file read (library.json): the library ({ agents, groups, … }) or null. */
export function readLibraryFile(text) {
  try {
    const d = typeof text === 'string' ? JSON.parse(text) : text;
    if (d?.format !== 'fireSim.library') return null;
    const { format, version, ...lib } = d;
    return lib;
  } catch {
    return null;
  }
}

/** The model library's entries a scene places (an entry's id named anywhere in it). */
export function modelsUsed(scene, entries) {
  const s = JSON.stringify(scene ?? {});
  return (entries ?? []).filter((e) => e?.id && s.includes(JSON.stringify(e.id)));
}

/* ------------------------------------------------------------------ a thumbnail drawn from the scene */

const GROUND = { soil: '#7a6a4f', grass: '#5c7d45', sand: '#cdb88a', snow: '#e6ecf0', rock: '#7d7a76', concrete: '#9a9a96', asphalt: '#4c4d50', mud: '#5a4a35', none: '#3b6f8f', water: '#3b6f8f', ice: '#cfe3ee' };
const KIND = [
  [/^terrain/i, null], // (the ground itself: drawn as the ground)
  [/water|pond|lake|river|sea|pool|ocean|canal|fountain|wave/i, '#4f8fc0'],
  [/tree|forest|bush|hedge|grass|plant|crop|garden|meadow|flower|foliage|reed/i, '#3f7a3a'],
  [/agent|human|person|squad|soldier|crowd|group|people|enemy|player|figure/i, '#f0c040'],
  [/dog|horse|animal|deer|bird|ape|wolf|bear|cow|sheep|fish|dragon|kraken|creature/i, '#d98c3c'],
  [/car|truck|suv|bus|tank|vehicle|bike|moto|jet|heli|plane|boat|ship|frigate|carrier|train|drone|kart/i, '#d0503c'],
  [/fire|wood|log|camp|stove|fuel|gas|cylinder|barrel/i, '#e07a2e'],
  [/camera|light|sound|marker|zone|trigger|spawn|path|route/i, null],
  [/house|building|room|wall|tower|castle|shed|hall|office|shop|tavern|temple|bridge|fence|gate|door|stair|roof|block|street|road/i, '#b8aa96'],
];
const colourOf = (type) => {
  for (const [re, c] of KIND) if (re.test(type)) return c;
  return '#a8a8b0';
};
const num = (v, d) => (typeof v === 'number' && isFinite(v) ? v : d);

/**
 * A scene's picture for the Open dialog, drawn from it (no renderer: node, the export script): its
 * start place from above, its ground, its objects as marks coloured by their kind (water, plants,
 * people, animals, vehicles, fire, buildings). → an SVG's text (a few kB).
 */
export function sceneThumbnail(scene, { w = 160, h = 100 } = {}) {
  const sc = scene ?? {};
  const z = sc.zones ? sc.zones[sc.startZone] ?? Object.values(sc.zones)[0] : sc;
  const world = z?.world ?? { size: [20, 4, 20] };
  const objs = (z?.objects ?? []).filter((o) => o && typeof o.x === 'number' && typeof o.z === 'number');
  const [sx, , sz] = world.size ?? [20, 4, 20];
  let x0 = 0, z0 = 0, x1 = num(sx, 20), z1 = num(sz, 20);
  for (const o of objs) (x0 = Math.min(x0, o.x)), (z0 = Math.min(z0, o.z)), (x1 = Math.max(x1, o.x)), (z1 = Math.max(z1, o.z));
  const k = Math.min(w / Math.max(1, x1 - x0), h / Math.max(1, z1 - z0));
  const ox = (w - (x1 - x0) * k) / 2 - x0 * k, oz = (h - (z1 - z0) * k) / 2 - z0 * k;
  const r = (v) => Math.round(v * 10) / 10;
  const ground = GROUND[world.ground] ?? GROUND.soil;
  const sky = sc.weather?.time != null && (sc.weather.time < 6 || sc.weather.time > 20) ? '#141a2a' : '#8fb2cc';
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">`,
    `<rect width="${w}" height="${h}" fill="${sky}"/>`,
    `<rect x="${r(ox + x0 * k)}" y="${r(oz + z0 * k)}" width="${r((x1 - x0) * k)}" height="${r((z1 - z0) * k)}" fill="${ground}"/>`,
  ];
  // (the largest first, the small on top; at most 300 marks, those of a colour in one group: a few kB)
  const marks = objs
    .map((o) => {
      // (a generated building's size its generator's parameters: a house's file, PLAN3 HI)
      const P0 = o.params ?? {}, G = typeof P0.file === 'string' ? buildingRig(P0.file)?.generator?.params : null;
      const P = G ? { ...G, ...P0 } : P0;
      const c = colourOf(o.type ?? '');
      if (!c) return null;
      const round = num(P.radius, num(P.crownRadius, NaN)) * 2;
      const ow = Math.max(0.6, num(P.width ?? P.w ?? P.length ?? P.size, num(round, 1.2)));
      const od = Math.max(0.6, num(P.depth ?? P.d ?? P.width ?? P.size, num(round, 1.2)));
      return { o, c, ow: Math.min(ow, (x1 - x0) * 0.9), od: Math.min(od, (z1 - z0) * 0.9) };
    })
    .filter(Boolean)
    .sort((a, b) => b.ow * b.od - a.ow * a.od)
    .slice(0, 300);
  let g = null;
  for (const { o, c, ow, od } of marks) {
    const pw = Math.max(1.2, ow * k), pd = Math.max(1.2, od * k);
    const cx = ox + o.x * k, cz = oz + o.z * k;
    const rot = o.rotation ? ` transform="rotate(${Math.round(-o.rotation)} ${r(cx)} ${r(cz)})"` : '';
    if (c !== g) parts.push(`${g ? '</g>' : ''}<g fill="${(g = c)}" fill-opacity="0.9">`);
    parts.push(`<rect x="${r(cx - pw / 2)}" y="${r(cz - pd / 2)}" width="${r(pw)}" height="${r(pd)}"${rot}/>`);
  }
  if (g) parts.push('</g>');
  parts.push('</svg>');
  return parts.join('') + '\n';
}
