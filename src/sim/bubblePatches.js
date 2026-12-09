/**
 * The patch of bubbles a breath boils up in on the surface (PLAN3 EO): its numbers and the pure
 * rules on it, shared by the water (sim/waterBody.js: the plumes rising, the patches made, fed and
 * gone: w.bubblePatches), the eyes on it (ai/perception.js noticePatch) and its drawing on the one
 * water surface (render/bubbles.js, render/waterOptics.js wBubblePatch). No imports: the water
 * and the senses both lean on it.
 */

/**
 * The surface patch: max patches kept (the oldest dropped), plumes on their way up; rise (m/s);
 * radius r0 + rDepth·depth + rLitre·√litres (m: the plume spreads as it rises, the bigger the
 * wider); merge (× its radius: a plume of the same man surfacing that near a live patch feeds it, a
 * moving diver leaves a trail of new ones); boil s after its last feed (+ boilDepth a metre: the
 * small bubbles straggle up behind); tau (s) its showing decays; full: l (at the surface) that make
 * a patch show at full strength; burble: s between the noises of one patch.
 */
export const PATCH = { max: 32, plumes: 96, rise: 0.45, r0: 0.25, rDepth: 0.12, rLitre: 0.12, merge: 0.9, boil: 2, boilDepth: 0.4, tau: 2.5, full: 2.5, burble: 2 };

/** A patch's radius (m) for a plume from depth d (m) of `litres` (at the surface). */
export const patchRadius = (d, litres) => PATCH.r0 + PATCH.rDepth * Math.max(0, d) + PATCH.rLitre * Math.sqrt(Math.max(0, litres));

/**
 * How the surface hides a patch there (0 calm .. 1 nothing to be made out): the rain's rings
 * (weather.rain mm/h), the wind's waves and whitecaps (windSpeed m/s; a sea's more than a pond's),
 * a current's chop (W.flow), the water stirred (waterTurbulence).
 */
export function surfaceClutter(weather = {}, W = null) {
  const rain = Math.min(1, Math.max(0, weather.rain ?? 0) / 8);
  const U = Math.max(0, weather.windSpeed ?? 0);
  const waves = Math.min(1, Math.max(0, (U - 3) / (W?.kind === 'sea' ? 9 : 14)));
  const fl = W?.flow ? Math.hypot(W.flow[0], W.flow[1]) : 0;
  const chop = Math.min(1, Math.max(0, (fl - 0.4) / 1.2));
  const stir = Math.min(1, Math.max(0, weather.waterTurbulence ?? 0));
  // (each takes its share of what is left: rain on a windy river hides it all)
  return 1 - (1 - 0.85 * rain) * (1 - 0.8 * waves) * (1 - 0.7 * chop) * (1 - 0.7 * stir);
}

/** How strongly a patch shows now (0..1): its air of late (amt, decaying), faded after its boil. */
export function patchShow(P, now) {
  if (!P || now < P.t0) return 0;
  const left = P.tLast + P.boil - now;
  const fade = left > 0 ? 1 : Math.max(0, 1 + left / 2);
  return Math.min(1, P.amt / PATCH.full) ** 0.6 * fade * Math.min(1, (now - P.t0) * 3 + 0.2);
}

/** The newest live patch of src (an agent, the player), or null. */
export function patchOf(w, src) {
  const P = w?.bubblePatches;
  if (!P?.length || !src) return null;
  for (let k = P.length - 1; k >= 0; k--) if (P[k].src === src) return P[k];
  return null;
}
