/**
 * Attachments on a weapon (user, 2026-11-28: "some gear can have sub-items such as grenade launcher,
 * zoom, silencer on it"). Pure logic (no three.js): the weapon state (ai/weaponState.js), the
 * loadout's weight (ai/loadout.js kitMass), the player's arms (player/arms.js), the AI (ai/soldier.js),
 * the shot (sim/wounds.js: its loudness, the report's sound), the Rig's Attachments panel
 * (rig/attachPanel.js) and the meshes on the weapon (operator/attachMeshes.js) all read this.
 *
 * A weapon's attachments are a small object kept in the kit (kit.attach), saved with the agent:
 *   optic    none | reddot (a reflex sight: ×1.5, a dot) | scope (a variable telescopic sight:
 *            its zoom levels, a mil-dot reticle)
 *   muzzle   none | suppressor (the report ~27 dB down, so heard over a much shorter range; the
 *            flash mostly gone; ~2 % off the muzzle velocity; 18 cm and 0.55 kg more)
 *   under    none | foregrip (a vertical grip: ~15 % less muzzle rise) | gl (a 40 mm under-barrel
 *            grenade launcher: its own rounds, an arcing shot, its own reload)
 *   bipod    folding legs under the handguard: deployed prone or rested, the sway much less
 *   light    a weapon light;  laser  an aiming laser (a dot where the bore points)
 *   glRounds the launcher's 40 mm rounds carried (with the gl)
 *
 * What fits: FITS[slot][value] lists the primaries it goes on (a launcher on the rifle and the
 * carbine; a bipod on the rifle, the marksman rifle and the gunner's MG; a suppressor on anything
 * but the shotgun; the scope not on the pistol). normalizeAttach drops what does not fit.
 */

/** Each slot's options: label, kg, length (m added), and what it does. */
export const ATTACH = {
  optic: {
    none: { label: 'Iron sights', kg: 0 },
    reddot: { label: 'Red dot (reflex sight, ×1.5)', kg: 0.25, zoom: [1.5], overlay: 'reddot' },
    scope: { label: 'Telescopic sight (4–12×, mil-dot)', kg: 0.75, zoom: [4, 8, 12], overlay: 'scope', length: 0 },
  },
  muzzle: {
    none: { label: 'Flash hider', kg: 0 },
    suppressor: { label: 'Suppressor', kg: 0.55, length: 0.18, dB: -27, flashK: 0.15, velK: 0.98 },
  },
  under: {
    none: { label: 'None', kg: 0 },
    foregrip: { label: 'Vertical foregrip (less muzzle rise)', kg: 0.12, recoilK: 0.85 },
    gl: { label: 'Under-barrel grenade launcher (40 mm)', kg: 1.4, recoilK: 0.95 },
  },
  bipod: { label: 'Bipod (steadier deployed, prone or rested)', kg: 0.35 },
  light: { label: 'Weapon light', kg: 0.12 },
  laser: { label: 'Aiming laser', kg: 0.09 },
};
/** A 40 mm round: kg each, its muzzle velocity (m/s), the blast (J), its reload (s, a regular's). */
export const GL = { roundKg: 0.23, v: 76, energy: 3e5, reload: 2.4, maxRounds: 12, defaultRounds: 6 };

/** The primaries each option goes on (absent: every gun). */
export const FITS = {
  optic: { reddot: ['rifle', 'carbine', 'mg', 'shotgun', 'marksman', 'pistol', 'secondary'], scope: ['rifle', 'carbine', 'mg', 'marksman'] },
  muzzle: { suppressor: ['rifle', 'carbine', 'mg', 'marksman', 'pistol', 'secondary'] },
  under: { foregrip: ['rifle', 'carbine', 'mg', 'shotgun', 'marksman', 'secondary'], gl: ['rifle', 'carbine'] },
  bipod: ['rifle', 'marksman', 'mg'],
  light: ['rifle', 'carbine', 'shotgun', 'pistol', 'mg', 'marksman', 'secondary'],
  laser: ['rifle', 'carbine', 'shotgun', 'pistol', 'mg', 'marksman', 'secondary'],
};
/** Guns at all (no attachments on a flame gun, a sword, bare hands). */
export const GUN_KINDS = ['rifle', 'carbine', 'mg', 'shotgun', 'marksman', 'pistol', 'secondary'];

/** What each primary comes with when nothing is said (the marksman rifle: its scope and bipod). */
export const DEFAULT_ATTACH = {
  rifle: { optic: 'reddot' },
  carbine: { optic: 'reddot' },
  marksman: { optic: 'scope', bipod: true },
  mg: { bipod: true },
};
export const EMPTY_ATTACH = Object.freeze({ optic: 'none', muzzle: 'none', under: 'none', bipod: false, light: false, laser: false, glRounds: 0 });

/** Does this option fit that gun? */
export function fits(gun, slot, value = true) {
  if (!GUN_KINDS.includes(gun)) return false;
  const F = FITS[slot];
  if (Array.isArray(F)) return !value || F.includes(gun);
  if (!value || value === 'none') return true;
  const L = F?.[value];
  return !L || L.includes(gun);
}

/** A weapon's attachments made complete and valid for that gun (what does not fit dropped). */
export function normalizeAttach(gun, a) {
  const src = a ?? DEFAULT_ATTACH[gun] ?? {};
  const o = { ...EMPTY_ATTACH };
  if (!GUN_KINDS.includes(gun)) return o;
  for (const slot of ['optic', 'muzzle', 'under']) {
    const v = src[slot];
    if (v && ATTACH[slot][v] && fits(gun, slot, v)) o[slot] = v;
  }
  for (const f of ['bipod', 'light', 'laser']) o[f] = !!src[f] && fits(gun, f, true);
  o.glRounds = o.under === 'gl' ? Math.max(0, Math.min(GL.maxRounds, Math.round(Number.isFinite(+src.glRounds) ? +src.glRounds : GL.defaultRounds))) : 0;
  return o;
}

/**
 * What a weapon's attachments do, together: { kg, length (m added), dB (to the report), flashK,
 * velK (muzzle velocity ×), recoilK (muzzle rise ×), zoom ([×] levels; [1] with iron sights),
 * overlay (null | 'reddot' | 'scope'), gl, bipod, light, laser, suppressed, items: [[label, kg]] }.
 */
export function attachEffects(gun, a) {
  const A = normalizeAttach(gun, a);
  const items = [];
  let kg = 0, length = 0, dB = 0, flashK = 1, velK = 1, recoilK = 1;
  for (const slot of ['optic', 'muzzle', 'under']) {
    const O = ATTACH[slot][A[slot]];
    if (!O || A[slot] === 'none') continue;
    kg += O.kg;
    length += O.length ?? 0;
    dB += O.dB ?? 0;
    flashK *= O.flashK ?? 1;
    velK *= O.velK ?? 1;
    recoilK *= O.recoilK ?? 1;
    items.push([O.label, O.kg]);
  }
  for (const f of ['bipod', 'light', 'laser'])
    if (A[f]) {
      kg += ATTACH[f].kg;
      items.push([ATTACH[f].label, ATTACH[f].kg]);
    }
  if (A.under === 'gl' && A.glRounds > 0) {
    kg += A.glRounds * GL.roundKg;
    items.push([`${A.glRounds} × 40 mm grenade`, +(A.glRounds * GL.roundKg).toFixed(2)]);
  }
  const O = ATTACH.optic[A.optic];
  return {
    attach: A, kg: +kg.toFixed(3), length, dB, flashK, velK, recoilK,
    zoom: O.zoom ?? [1], overlay: O.overlay ?? null,
    gl: A.under === 'gl', bipod: A.bipod, light: A.light, laser: A.laser,
    suppressed: A.muzzle === 'suppressor', items,
  };
}

/** How the weight and length of what is fitted changes the handling (× the time to bring it up, swing it). */
export function handlingK(gun, a) {
  const E = attachEffects(gun, a);
  return 1 + 0.06 * Math.max(0, E.kg - 0.4) + 0.6 * E.length; // (a red dot, a light: nothing to speak of)
}

/** The loudness (dB at 1 m) of a round from this gun with these attachments (ai/perception.js LOUDNESS). */
export function shotLoudness(base, gun, a) {
  return base + attachEffects(gun, a).dB;
}

/** A one-line readout of what is fitted (the Rig's panel, the HUD). */
export function attachSummary(gun, a) {
  const E = attachEffects(gun, a);
  if (!E.items.length) return 'Nothing fitted';
  const bits = E.items.map(([l]) => l.replace(/ \(.*\)$/, ''));
  const fx = [];
  if (E.suppressed) fx.push(`report ${E.dB} dB`);
  if (E.recoilK < 1) fx.push(`rise ×${E.recoilK.toFixed(2)}`);
  if (E.zoom.length > 1 || E.zoom[0] > 1) fx.push(`zoom ${E.zoom.map((z) => z + '×').join(' / ')}`);
  return `${bits.join(', ')} · +${E.kg.toFixed(2)} kg${E.length ? `, +${Math.round(E.length * 100)} cm` : ''}${fx.length ? ' · ' + fx.join(', ') : ''}`;
}
