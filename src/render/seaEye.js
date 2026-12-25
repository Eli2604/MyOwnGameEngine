/**
 * The orbit camera at the sea's surface (render/view.js keepEyeOutOfSea): never left with its eye in the
 * surface (a crest passing through it split the view down a hard line into the water's underside and the
 * sky), but taken through it when it is moved through it (FEAT-282: it was always lifted back over the
 * wave, so zooming or orbiting down never got under the water: "really hard to get the camera in the sea").
 *
 *   seaEyeStep(y, prevY, surf, Hs, side) → { dy, side }
 *     y: the eye's height now (m), prevY: the last frame's (null: none), surf: the surface under it (the
 *     wave there), Hs: the sea's significant height (m: the band about the surface grows with it),
 *     side: where it was last ('above' | 'below' | null). dy: how far to move the eye (and its target);
 *     side: where it is now. Moved down into the band from above: on through, under it; moved up into
 *     it from below: up over it; standing in it (a wave came to it): back to the side it was on.
 */
export function seaEyeStep(y, prevY, surf, Hs = 0, side = null) {
  const up = 0.25 + 0.5 * Hs, down = 0.35 + 0.5 * Hs;
  if (y >= surf + up) return { dy: 0, side: 'above' };
  if (y < surf - down) return { dy: 0, side: 'below' };
  const moved = prevY == null ? 0 : y - prevY;
  // (a step of the eye of more than a few millimetres is the viewer's: through the surface the way it went)
  let to = side ?? 'above';
  if (moved < -0.005) to = 'below';
  else if (moved > 0.005) to = 'above';
  return to === 'below' ? { dy: surf - down - 0.02 - y, side: 'below' } : { dy: surf + up - y, side: 'above' };
}
