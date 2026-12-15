/**
 * Animated textures for an object's region (a movie on a flat pane, an animated GIF; no three.js, no DOM,
 * so node tests it): what a region keeps as `anim`, and the file name its bytes are kept under in the
 * object's library entry (object.glb carries only its meta; the bytes are a file beside it, as the
 * photo is):
 *
 *   anim  { name, mime, data (Uint8Array, on the edited mesh only), loop: true, speed: 1 }
 *   meta  { file, name, mime, loop, speed } (the .glb material's extras, the entry's part)
 *
 * A region's animation is its base colour (drawn where its map would be), in place of its look.
 */
const MIME = { mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', ogv: 'video/ogg', gif: 'image/gif' };
export const ANIM_ACCEPT = '.mp4,.webm,.mov,.m4v,.ogv,.gif';
export const ANIM_MIMES = Object.values(MIME);

const baseName = (s) => String(s ?? '').split(/[?#]/)[0].split(/[\\/]/).pop() ?? '';
const extOf = (s) => (/\.([a-z0-9]+)$/i.exec(baseName(s))?.[1] ?? '').toLowerCase();

/** The MIME type of an animation file (by its extension, else its own type); null: not an animation. */
export function animMimeOf(name, mime = '') {
  const e = extOf(name);
  if (MIME[e]) return MIME[e];
  const m = String(mime ?? '').toLowerCase();
  return /^(video\/|image\/gif$)/.test(m) ? m : null;
}
/** Is this file an animation (a movie or a GIF)? A File (name, type) or a map ({ name, mime }). */
export const isAnimFile = (f) => !!f && !!animMimeOf(f.name, f.type || f.mime);
/** Is this name (or MIME) an animation? */
export const isAnimName = (name, mime = '') => !!animMimeOf(name, mime);

/** A clean animation's meta (loop by default, speed 0.05..4); null when it is not one. */
export function normalizeAnim(a) {
  if (!a || typeof a !== 'object') return null;
  const name = String(a.name ?? 'anim.mp4').slice(0, 120);
  const mime = animMimeOf(name, a.mime) ?? 'video/mp4';
  const speed = Number.isFinite(+a.speed) ? Math.max(0.05, Math.min(4, +a.speed)) : 1;
  const out = { name, mime, loop: a.loop !== false, speed: Number.isFinite(+a.speed) ? speed : 1 };
  if (a.file) out.file = String(a.file).slice(0, 160);
  if (a.data) out.data = a.data;
  return out;
}

/** The file name a region's animation is kept under in the object's files (as its .glb's extras name it). */
export function animFileName(regionName, k, animName = 'anim.mp4') {
  const ext = extOf(animName) || 'mp4';
  const slug = String(regionName ?? 'region').replace(/[^\w-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 24) || 'region';
  return `anim-${k}-${slug}.${MIME[ext] ? ext : 'mp4'}`;
}

/** The meta an entry's part (and the .glb's extras) keeps: the animation without its bytes. */
export function animMetaOf(a, file) {
  const n = normalizeAnim(a);
  return n ? { file: String(file ?? n.file ?? ''), name: n.name, mime: n.mime, loop: n.loop, speed: n.speed } : null;
}
