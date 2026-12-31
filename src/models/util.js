/** Convert '#rrggbb' to [r,g,b] in 0..1 */
export function hexToRgb(hex) {
  const v = parseInt(String(hex).replace('#', ''), 16);
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
}

/** A colour '#rrggbb' as [r, g, b] 0..1, white when none or not one (a village prop's tint: library/models/villageProp.json; was models/villageProp.js's). */
export const hexRgb = (c) => {
  const v = parseInt(String(c ?? '#ffffff').replace('#', ''), 16);
  return Number.isFinite(v) ? [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255] : [1, 1, 1];
};
