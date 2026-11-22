/**
 * Upload only the part of a dynamic attribute that is drawn. three uploads a whole attribute when it
 * is flagged (bufferSubData of all of it): the flames' and the spray's pools (16 000 and 4 000
 * particles) went up whole every frame with a handful alive or none, and the smoke's one point per
 * air cell (a few hundred thousand: 5-6 MB) every step though most cells are clear: a frame's buffer
 * traffic the same on every quality tier.
 *
 *   uploadRange(attr, first, count, state)   items first..first+count (×itemSize) go up; nothing
 *                                            when count is 0 and was 0 last time (state: an object
 *                                            kept by the caller, per attribute)
 */
export function uploadRange(attr, first, count, state = attr) {
  if (count <= 0) {
    if (!state.__upWas) return false;
    state.__upWas = 0;
    return false;
  }
  state.__upWas = count;
  const n = attr.itemSize;
  attr.clearUpdateRanges?.();
  attr.addUpdateRange?.(first * n, count * n);
  attr.needsUpdate = true;
  return true;
}
