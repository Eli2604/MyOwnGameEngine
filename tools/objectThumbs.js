/**
 * The bake page's module (tools/objectThumbs.html, FEAT-270): window.objectThumbs.bake(ids) → [{ id, url } | { id, error }],
 * each library object loaded from the project's folder (its entry, its files when needed: objects/projectLibrary.js),
 * drawn as the world draws it (render/importedModels.js) and pictured by the editor's stage (render/stage.js thumb: the
 * studio light) with the camera framing the whole object (editor/objectThumb.js: src/files/rules/objectThumbs.json).
 * An object made by its design with no model file (a head preset, the ICT head, teeth, a tongue, an outfit, the figure, the
 * water wheel, the cabin light) is built as human.html builds it (editor/designedThumb.js, WP-DESIGNTHUMBS).
 */
import { modelStore } from '../src/objects/modelStore.js';
import { projectSource, PROJECT_LIBRARY } from '../src/objects/projectLibrary.js';
import { objectPath } from '../src/objects/libraryIds.js';
import { drawObject, composedParts, THUMB_RULES } from '../src/editor/objectThumb.js';

const BASE = `/${PROJECT_LIBRARY.base}`;
const log = (t) => (document.getElementById('log').textContent += `${t}\n`);
const store = modelStore();
let index = null;

/** The index read once; the store told where the objects' files are. */
async function ready() {
  if (index) return index;
  const r = await fetch(`${BASE}index.json`, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`index.json: ${r.status}`);
  index = await r.json();
  store.setRemote(projectSource(index.items, { base: BASE }));
  return index;
}

const timeout = (p, s, what) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error(`${what}: over ${s} s`)), s * 1000))]);

/** An object's entry read from its folder and put in the store (its picture's fields dropped). */
async function entry(id) {
  const r = await fetch(`${BASE}${objectPath(id)}/entry.json`, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`${id} entry.json: ${r.status}`);
  const E = await r.json();
  delete E.thumbFile;
  delete E.thumb;
  await store.save(E);
  return E;
}

/** One object's picture (a data URL). */
async function one(id) {
  const E = await entry(id);
  // (its pieces' entries too, for an object built from parts: a city building's facades and windows; FEAT-303)
  const pieces = [...new Set(composedParts(E).map((P) => P.object))];
  await Promise.all(pieces.map((pid) => entry(pid).catch(() => null)));
  return drawObject(id);
}

async function bake(ids) {
  await ready();
  const out = [];
  for (const id of ids) {
    try {
      const url = await timeout(one(id), THUMB_RULES.bake.objectTimeoutSec, id);
      if (!/^data:image\//.test(url ?? '')) throw new Error('no picture');
      out.push({ id, url });
      log(`ok   ${id}`);
    } catch (e) {
      out.push({ id, error: String(e?.message ?? e) });
      log(`FAIL ${id}: ${e?.message ?? e}`);
    }
  }
  return out;
}

window.objectThumbs = { bake, ready: true };

// (by hand: ?ids=a,b shows their pictures)
const ids = new URLSearchParams(location.search).get('ids');
if (ids)
  bake(ids.split(',').filter(Boolean)).then((L) => {
    for (const q of L) if (q.url) document.getElementById('shots').append(Object.assign(document.createElement('img'), { src: q.url, title: q.id }));
  });
