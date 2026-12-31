/**
 * The fly-through of a city scene as a tool that writes files (FEAT-478, WP-FLYTHROUGH): the camera flight through a made
 * city that shows its crowd life (src/cinema/flyThrough.js; its numbers src/files/rules/flyThrough.json), written into the
 * scene as data: a film camera 'Fly-through' with its keys in the city's place and a sequence 'Fly-through' of that place's
 * 🎬 Movie (Edit world › Movie cameras and keys: it plays with ▶ Play movie, edits and records as any other shot).
 *
 *   node tools/authoring/makeFlyThrough.mjs parkCity                 an example scene by its id (public/examples/scenes/<id>/)
 *   node tools/authoring/makeFlyThrough.mjs portCity --zone city     one place of it (default: every place with a city
 *                                                                    layout; none: the start place as a town)
 *   node tools/authoring/makeFlyThrough.mjs bench/x/islands.scene.json   a scene file anywhere (a region's town: its houses
 *                                                                    and its terrain's roads, FEAT-474's islandsFromPlace)
 *        [--dry]   say what it would write, write nothing
 *
 * A city place (its zone's city.layout: the city generator's, src/world/gen/city/layout.js) flies its streets, square and
 * parks (parks[k].plan); its harbour, when a place of the same group is one (a zone with a terminal, or called harbour), is
 * where the flight ends. A town of a region scene (no layout) flies its terrain's road routes over its houses.
 * tools/authoring/makeCity.mjs adds it when it makes the Park city and the Port city again; scripts/islandsFromPlace.mjs
 * and scripts/movieScene.mjs end with it (their scene's start place).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { makeCityFlight, makeFlight, townPlan, addFlight, FLY_RULES } from '../../src/cinema/flyThrough.js';
import { decodeLayer, deltaAt } from '../../src/world/gen/terrain/terrainLayer.js';
import { sceneThumbnail } from '../../src/files/project.js';

const ROOT = fileURLToPath(new URL('../..', import.meta.url)).replace(/[\\/]$/, '');

/** Where a place of the same group that is a harbour lies in this place's frame (its middle), or null. */
export function harbourNear(scene, key, R = FLY_RULES) {
  const Z = scene.zones ?? {}, z = Z[key];
  if (!z?.origin || !z.group) return null;
  for (const [k, o] of Object.entries(Z)) {
    if (k === key || o?.group !== z.group || !o.origin || !(o.terminal || /harbou?r|port$/i.test(k))) continue;
    const [w, , d] = o.world?.size ?? [0, 0, 0];
    const at = [o.origin[0] - z.origin[0] + w / 2, o.origin[2] - z.origin[2] + d / 2];
    const [zw, , zd] = z.world?.size ?? [0, 0, 0];
    // (only a harbour near enough to fly out to: within the rules' route.harbourWithin of the place's middle)
    if (Math.hypot(at[0] - zw / 2, at[1] - zd / 2) <= R.route.harbourWithin) return at;
  }
  return null;
}

const HARBOUR_RE = /boat|ship|pier|quay|jetty|ferry|harbou?r|dock/i;
/**
 * A town of a region scene's place (no city layout: islandsFromPlace's): its terrain's road and path routes (the layer's
 * frame is the terrain's middle), its houses and big buildings (their footprints the rules' town.houseFoot, scaled), its
 * ground the terrain's base and the layer's heights, its harbour where its boats and piers are, its parks' plans where
 * the scene keeps them (zone.geo.parks: scripts/islandsFromPlace.mjs writes them); only what lies within the
 * rules' town.window of its houses' middle. → townPlan's input.
 */
export function townOfZone(zone, R = FLY_RULES) {
  const objs = zone.objects ?? [];
  const terr = objs.find((o) => o.type === 'terrain');
  const D = terr?.params?.layer ? decodeLayer(terr.params.layer) : null;
  const tx = terr?.x ?? 0, tz = terr?.z ?? 0, base = terr?.params?.base ?? 0;
  const groundAt = (x, z) => base + (D ? deltaAt(D, x - tx, z - tz) || 0 : 0);
  const houses = objs
    .filter((o) => o.type === 'house' || (o.type === 'imported' && /^buildings\//.test(o.params?.id ?? '')))
    .map((o) => {
      const k = o.params?.scale ?? 1;
      return { x: o.x ?? 0, z: o.z ?? 0, w: R.town.houseFoot[0] * k, d: R.town.houseFoot[1] * k, rotation: o.rotation ?? 0, height: R.town.houseHeight * k };
    });
  const mid = houses.length ? [houses.reduce((s, h) => s + h.x, 0) / houses.length, houses.reduce((s, h) => s + h.z, 0) / houses.length] : [tx, tz];
  const near = (x, z) => Math.hypot(x - mid[0], z - mid[1]) <= R.town.window;
  const routes = (D?.routes ?? [])
    .filter((r) => r.kind === 'road' || r.kind === 'path')
    .map((r) => ({ kind: r.kind, width: r.width, points: r.points.map((p) => [p[0] + tx, (p.length === 3 ? p[2] : p[1]) + tz]) }))
    .map((r) => ({ ...r, points: r.points.filter(([x, z]) => near(x, z)) }))
    .filter((r) => r.points.length >= 2);
  const hb = objs.filter((o) => HARBOUR_RE.test(`${o.type} ${o.params?.id ?? ''} ${o.params?.file ?? ''}`) && near(o.x ?? 0, o.z ?? 0));
  const harbour = hb.length ? [hb.reduce((s, o) => s + o.x, 0) / hb.length, hb.reduce((s, o) => s + o.z, 0) / hb.length] : null;
  const [w, , d] = zone.world?.size ?? [0, 0, 0];
  // (its parks' plans, in its frame, where the scene keeps them: zone.geo.parks, islandsFromPlace's)
  const parks = (zone.geo?.parks ?? []).filter((p) => p?.rect && near((p.rect[0] + p.rect[2]) / 2, (p.rect[1] + p.rect[3]) / 2));
  return { routes, houses: houses.filter((h) => near(h.x, h.z)), parks, centre: mid, harbour, groundAt, bounds: w && d ? [0, 0, w, d] : null };
}

/**
 * The flight made for a place of a scene (its `scene` part: { zones, startZone } or a scene of one place) and put into it.
 * → { key, made (makeFlight's), places (the labels), duration } or null (no such place).
 */
export function flightForZone(scene, key, { R = FLY_RULES, parks = null } = {}) {
  const z = key ? scene.zones?.[key] : scene;
  if (!z) return null;
  const worldH = z.world?.h ?? 0;
  let made;
  if (z.city?.layout) made = makeCityFlight(z.city.layout, { harbour: harbourNear(scene, key, R), worldH, R });
  else {
    const T = townOfZone(z, R);
    if (parks) T.parks = parks;
    made = makeFlight(townPlan(T, R), { worldH, R });
  }
  addFlight(z, made.camera, made.sequence);
  return { key, made, places: made.flight.marks.map((m) => `${m.label} (${m.t.toFixed(0)} s)`), duration: made.flight.duration };
}

/** Every city place of a scene file's scene (zones with a city layout) given its flight; none: its start place as a town. */
export function addFlights(F, { zone = null, R = FLY_RULES } = {}) {
  const S = F.scene ?? F;
  const keys = zone ? [zone] : Object.entries(S.zones ?? {}).filter(([, z]) => z?.city?.layout).map(([k]) => k);
  if (!keys.length) keys.push(S.zones ? S.startZone ?? Object.keys(S.zones)[0] : null);
  return keys.map((k) => flightForZone(S, k, { R })).filter(Boolean);
}

/**
 * A scene file written back as it was kept: one line (the examples') or indented, CRLF; an example's size in the scenes'
 * index (public/examples/scenes/index.json `bytes`, `movie`) and its thumbnail kept with it, as tools/authoring/makeCity.mjs
 * writeSceneFile and scripts/scenes.mjs export do.
 */
export function writeScene(file, F, text0 = null) {
  const compact = text0 == null || !/\n\s/.test(text0.slice(0, 400));
  const text = (compact ? JSON.stringify(F) : JSON.stringify(F, null, 1).replace(/\n/g, '\r\n')) + '\r\n';
  fs.writeFileSync(file, text);
  const ex = path.join(ROOT, 'public', 'examples', 'scenes');
  const rel = path.relative(ex, file);
  if (rel.startsWith('..') || path.isAbsolute(rel)) return;
  const key = rel.split(/[\\/]/)[0];
  const ip = path.join(ex, 'index.json');
  const I = fs.readFileSync(ip, 'utf8');
  const at = I.indexOf(`"id": "${key}",`);
  let I2 = I;
  const mm = at < 0 ? null : /"bytes": \d+/.exec(I2.slice(at));
  if (mm) I2 = I2.slice(0, at + mm.index) + `"bytes": ${Buffer.byteLength(text) - 1}` + I2.slice(at + mm.index + mm[0].length);
  // (its entry says it has a movie to play: the open dialog's 🎬 Movie, as scripts/scenes.mjs export writes it)
  const next = I2.indexOf('"id": ', at + 1);
  const entry = at < 0 ? '' : I2.slice(at, next < 0 ? undefined : next);
  if (at >= 0 && !/"movie": true/.test(entry)) {
    const sm = /\r?\n(\s*)"summary"/.exec(entry);
    if (sm) I2 = I2.slice(0, at + sm.index) + `\r\n${sm[1]}"movie": true,` + I2.slice(at + sm.index);
  }
  if (I2 !== I) fs.writeFileSync(ip, I2);
  // (its picture in the list drawn again from it, as scripts/scenes.mjs export draws it: the camera is in it)
  const thumb = path.join(ex, key, 'thumbnail.svg');
  if (fs.existsSync(thumb) && F.scene) fs.writeFileSync(thumb, sceneThumbnail(F.scene).replace(/\r?\n/g, '\r\n'));
}

const fileOf = (arg) => (fs.existsSync(arg) ? path.resolve(arg) : path.join(ROOT, 'public', 'examples', 'scenes', arg, `${arg}.scene.json`));

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const zi = args.indexOf('--zone');
  const zone = zi >= 0 ? args[zi + 1] : null;
  const dry = args.includes('--dry');
  const what = args.filter((a, i) => !a.startsWith('--') && !(zi >= 0 && i === zi + 1));
  if (!what.length) {
    console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('*/')[0]);
    process.exit(1);
  }
  for (const arg of what) {
    const file = fileOf(arg);
    const text = fs.readFileSync(file, 'utf8');
    const F = JSON.parse(text);
    const done = addFlights(F, { zone });
    for (const d of done) console.log(`${path.relative(ROOT, file).replace(/\\/g, '/')} › ${d.key ?? '(its place)'}: ${FLY_RULES.name}, ${d.duration.toFixed(0)} s, ${d.made.camera.keys.length} keys: ${d.places.join(' → ')}`);
    if (!dry) writeScene(file, F, text);
  }
}
