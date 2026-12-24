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
 */
import RULES from '../files/rules/objectThumbs.json' with { type: 'json' };
import { frameSphere } from './focusFrame.js';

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

/** An object's model (as the world draws it) pictured by the editor's stage. → a data URL. */
export async function drawObject(id, rules = RULES) {
  const [{ loadImportedModel }, { editorStage }] = await Promise.all([import('../render/importedModels.js'), import('../render/stage.js')]);
  const g = await loadImportedModel(id);
  g.updateMatrixWorld(true);
  return editorStage().thumb(g, thumbOptions({ rules }));
}
