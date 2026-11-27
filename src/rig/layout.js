/**
 * The editor's layout rule for the Rig (docs/engine/editor-and-tools.md "The editor's layout"), as
 * numbers: the stage's CSS (rig/stage.js) is written from these, and the tests check the boxes they
 * give for overlaps at the laptop's and a desktop's size.
 *
 *   bar     the editor's top bar (src/style.css --bar-h): the modules, the sections, the read-outs (FPS, stats)
 *   left    the left dock: the outliner, or the section's overlay in its place (the skill tree, the
 *           animations, the sculpt panel, a clip editor: one at a time); folded to a tab on demand
 *   right   the right dock: the properties, the active section's panel only
 *   strip   the stage's own tools (the transport, the Force box) in one strip along the bottom
 *           between the docks; only in the sections that have them (Clips, a creature's or vehicle's acts)
 *   view    what is left of the stage between them: the figure framed in it
 */
export const RIG_LAYOUT = {
  bar: 70,
  gap: 8,
  outliner: 240,
  props: 300,
  overlay: { min: 380, frac: 0.46, max: 720 },
  fold: 40,
  strip: 132,
};
const L = RIG_LAYOUT;
/** The left dock's width at a stage's width w: the outliner's, an overlay's, or folded. */
export function leftDockWidth(w, { overlay = false, fold = false } = {}) {
  if (overlay) return Math.min(L.overlay.max, Math.max(L.overlay.min, w * L.overlay.frac));
  return fold ? L.fold : L.outliner;
}
/** The CSS custom properties of the docks (rig/stage.js): where the strip and the read-outs go between them. */
export const DOCK_CSS = `--dockL:${L.gap + L.outliner + L.gap}px;--dockR:${L.props + 2 * L.gap}px`;
export const DOCK_CSS_FOLD = `--dockL:${L.gap + L.fold + L.gap}px`;
export const DOCK_CSS_OVERLAY = `--dockL:calc(clamp(${L.overlay.min}px, ${L.overlay.frac * 100}%, ${L.overlay.max}px) + ${2 * L.gap}px)`;
export const OVERLAY_WIDTH_CSS = `clamp(${L.overlay.min}px, ${L.overlay.frac * 100}%, ${L.overlay.max}px)`;
/** The sections with the stage's strip (the transport, the Force box). */
export const STRIP_SECTIONS = ['anim', 'dragon', 'phoenix', 'heli', 'vehicle'];

/**
 * The boxes of the Rig's panels in a window of w × h (px), for a section, an overlay open or not, the
 * left dock folded or not, sculpting or not: { bar, left, right (null: folded away), strip (null: none in this section), view }. Each
 * { x, y, w, h }.
 */
export function rigBoxes(w, h, { section = 'anim', overlay = false, fold = false, sculpt = false } = {}) {
  // (sculpting: the sculpt panel is the left dock, the right dock folded away)
  if (sculpt) overlay = true;
  const g = L.gap;
  const top = L.bar + g;
  const bar = { x: 0, y: 0, w, h: L.bar };
  const lw = leftDockWidth(w, { overlay, fold });
  // (an overlay: the whole height under the bar; the outliner, the folded tab: as tall as they need, down to the bottom at most)
  const left = { x: g, y: top, w: lw, h: fold && !overlay ? L.fold : h - top - g };
  const right = sculpt ? null : { x: w - g - L.props, y: top, w: L.props, h: h - top - g };
  const sx = left.x + left.w + g, ex = right ? right.x - g : w - g;
  const strip = STRIP_SECTIONS.includes(section) ? { x: sx, y: h - g - L.strip, w: Math.max(0, ex - sx), h: L.strip } : null;
  const view = { x: sx, y: top, w: Math.max(0, ex - sx), h: (strip ? strip.y : h) - top - g };
  return { bar, left, right, strip, view };
}
/** Do two boxes overlap (touching edges do not)? */
export const overlaps = (a, b) => !!a && !!b && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
