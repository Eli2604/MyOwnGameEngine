/**
 * A breath's bubbles boiling up near you (sim/waterBody.js: w.plantEvents of kind 'burble', each a
 * plume reaching the surface; PLAN3 EO): a low gurgle under a quick run of small pops, more of them
 * the more air, placed where the patch is (its distance, the walls, you under water: audio/sound.js
 * `place`) and made of its noise (`noiseTo`). Kept out of audio/sound.js: it only uses those two.
 */
export function burble(sound, s) {
  if (!sound?.running || typeof sound.place !== 'function' || typeof sound.noiseTo !== 'function') return;
  const l = Math.max(0.1, Math.min(4, s.litres ?? 1));
  const pl = sound.place(s.pos, Math.min(1, s.gain ?? 0.3), 1.0);
  if (!pl) return;
  const g = (k) => Math.max(0.0002, k * pl.gain);
  // the gurgle: the boil's wash, a second or less
  sound.noiseTo(pl.out, pl.t0, 0.35 + 0.15 * l, 'lowpass', 280 + 60 * l, 0.9, g(0.35));
  // the pops: bubbles bursting, each a short ring (the smaller, the higher)
  const n = Math.round(4 + 4 * l);
  for (let k = 0; k < n; k++) sound.noiseTo(pl.out, pl.t0 + Math.random() * (0.3 + 0.2 * l), 0.015 + Math.random() * 0.03, 'bandpass', 450 + Math.random() * 1100, 9, g(0.45));
}
