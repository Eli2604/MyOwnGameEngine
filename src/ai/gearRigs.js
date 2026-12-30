/**
 * The hand weapons, the shields and what they fire or throw, read from their rig files (WP-W, the user's choice: "the
 * parameters are kept in the files of each weapon and shield rig"): one source per number, no code table. Each weapon
 * and each shield is a rig (public/examples/rigs/blades, axes, polearms, maces, bows, firearms, shields .rig.json),
 * attached to its 📦 kit object, with `gear: 'weapon' | 'sidearm' | 'launcher' | 'shield' | 'shieldMaterials'` and this driver:
 *
 *   a weapon   tuning: group, hands, dual, throw (how he holds it: the Agent tab), zero (a firearm's sight);
 *              munitions: what it fires or throws (rig/munitions.js: v0, mass, calibre, energy?, drag.bc?) — the
 *              rifle's round, the bow's arrow, the crossbow's bolt, the gladius's pilum, a dagger or spear thrown
 *              loadout.* (WP-LOADOUT, FEAT-200 a): kg (where ai/weapons.js HANDLING has no mass for it), magRounds,
 *              magKg, mags, sideMags (the pistol as a sidearm), burst, reload: ai/loadout.js PRIMARY and SIDEARM,
 *              ai/soldier.js ARMS; wound.*: dmg, pen, penHelmet, bleed (sim/wounds.js WEAPONS of its id, or of its
 *              `woundKind`: the bow's the arrow's, the crossbow's the bolt's); `drawnBy: 'figure'` (the figure draws
 *              it: operator/rig.js setSword, setPrimary) or `drawnFrom` (the object kitGear draws when it has none of
 *              its own: the banner spear the spear's): operator/kitGear.js WEAPON_OBJECTS
 *   a sidearm  the loadout's compact 9 mm carbine (the secondary, firearms#secondary): not a hand weapon of the Agent
 *              tab; its zero, loadout.*, wound.* (WEAPONS secondary) and its round as a munition (SIDEARM_MUNITIONS
 *              secondary: sim/bulletFlight.js ROUNDS, sim/wounds.js BALLISTICS, gearMunition; not in GEAR_MUNITIONS, the
 *              hand weapons' and missiles' alone). WP-SIDEARM: 'secondary' is the one name of that gun and its round (the
 *              5.56 mm carbine is firearms#carbine); an older file's sidearm with woundKind 'carbine' is read as its own id
 *   a launcher the same without a hand weapon (the slingers' sling)
 *   a shield   tuning: shape, w, h, kg (in wood), cover, block, boss, mat
 *   materials  tuning by material, '<mat>.<key>': label, face, layers, kgK, colour, rim
 *
 *   HAND_WEAPONS_RIGS     { key: { label, group, hands?, dual?, throw?, zero? } } in the index's order (ai/agentKit.js
 *                         HAND_WEAPONS lays 'none' before them); each live (rig/rigTuning.js tuned: the Rig's edit plays)
 *   SHIELD_RIGS           { kind: { label, shape, w, h, kg, cover, block, boss, mat? } } (live)
 *   SHIELD_MAT_RIGS       { mat: { label, face, layers, kgK, colour, rim? } } (live)
 *   GEAR_MUNITIONS        { id: munition + { weapon, rig: 'file#rig' } } every gear rig's rounds and missiles by id
 *                         ('rifle', 'arrow', 'bolt', 'stone', 'pilum', …), each id once
 *   gearMunition(kind)    the munition of a kind (a weapon, the sidearm's round or a missile; 'bullet' the rifle's), or null
 *   firedMunitions()      { id: munition } the hand weapons', launchers' and sidearms' munitions (sim/wounds.js BALLISTICS)
 *   munitionE(m)          its energy at the muzzle or release (J): its own (a firearm's), else ½ m v0²
 *   SIDEARM_RIGS          { id: { label, zero? } } the sidearm rigs (live); SIDEARM_MUNITIONS their rounds as GEAR_MUNITIONS
 *   GEAR_WOUNDS           { kind: { dmg, pen, penHelmet, bleed } } each weapon and sidearm rig's wound.* (live)
 *   GEAR_LOADOUTS         { id: { kg?, magRounds?, magKg?, mags?, sideMags?, burst?, reload? } } their loadout.* (live)
 *   gearRef(id)           'file#id' of a weapon, sidearm or launcher rig, or null; gearLoadout(id): GEAR_LOADOUTS[id] or {}
 *   onGearRetune(id, fn)  fn() after the Rig's edit of its tuning (rig/rigTuning.js onRetune): a table built from it
 *
 * Read at start with the rig files (rig/rigFiles.js waits for them: the page, a module worker and node alike).
 * Pure: no three.js, no DOM.
 */
import { RIG_FILE_NAMES, rigFile } from '../rig/rigFiles.js';
import { tuned, onRetune } from '../rig/rigTuning.js';
import { munitionsOf } from '../rig/munitions.js';

export const GEAR_DRIVER = 'ai/gearRigs.js';
/** The kinds the code names that are another's munition. */
const ALIAS = { bullet: 'rifle' };

/** Every gear rig of a kind ('weapon' …) in the index's order: [{ file, id, rig }]. */
export function gearRigs(gear) {
  const out = [];
  for (const file of RIG_FILE_NAMES) for (const [id, rig] of Object.entries(rigFile(file)?.rigs ?? {})) if (rig?.gear === gear) out.push({ file, id, rig });
  return out;
}

export const HAND_WEAPONS_RIGS = {};
export const SHIELD_RIGS = {};
export const SHIELD_MAT_RIGS = {};
export const GEAR_MUNITIONS = {};
export const SIDEARM_RIGS = {};
export const SIDEARM_MUNITIONS = {};
export const GEAR_WOUNDS = {};
export const GEAR_LOADOUTS = {};
/** id → 'file#id' of the weapon, sidearm and launcher rigs. */
const REFS = {};

/** A rig's tuning has keys of this group ('loadout', 'wound'). */
const hasGroup = (rig, g) => Object.keys(rig.tuning ?? {}).some((k) => k.startsWith(`${g}.`));

/** The tables filled again from the rig files (rig/rigFiles.js loadRigFiles first, when they were read again). */
export function loadGearRigs() {
  for (const T of [HAND_WEAPONS_RIGS, SHIELD_RIGS, SHIELD_MAT_RIGS, GEAR_MUNITIONS, SIDEARM_RIGS, SIDEARM_MUNITIONS, GEAR_WOUNDS, GEAR_LOADOUTS, REFS]) for (const k of Object.keys(T)) delete T[k];
  for (const { file, id, rig } of gearRigs('weapon')) HAND_WEAPONS_RIGS[id] = tuned(`${file}#${id}`, { label: rig.label ?? id });
  for (const { file, id, rig } of gearRigs('sidearm')) SIDEARM_RIGS[id] = tuned(`${file}#${id}`, { label: rig.label ?? id });
  for (const gear of ['weapon', 'sidearm', 'launcher'])
    for (const { file, id, rig } of gearRigs(gear)) {
      if (REFS[id]) throw new Error(`Gear rig “${id}” twice: ${REFS[id]} and ${file}#${id}`);
      REFS[id] = `${file}#${id}`;
      if (hasGroup(rig, 'loadout')) GEAR_LOADOUTS[id] = tuned(REFS[id], {}, { group: 'loadout' });
      if (hasGroup(rig, 'wound')) {
        // (WP-SIDEARM: the 9 mm secondary's wound was named 'carbine', the 5.56 mm carbine's name: an older copy of the
        // file read under the sidearm's own id)
        const kind = gear === 'sidearm' && rig.woundKind === 'carbine' ? id : rig.woundKind ?? id;
        if (GEAR_WOUNDS[kind]) throw new Error(`Wound “${kind}” twice (${file}#${id})`);
        GEAR_WOUNDS[kind] = tuned(REFS[id], {}, { group: 'wound' });
      }
    }
  for (const { file, id, rig } of gearRigs('shield')) SHIELD_RIGS[id] = tuned(`${file}#${id}`, { label: rig.label ?? id });
  for (const { file, id, rig } of gearRigs('shieldMaterials')) {
    const mats = [...new Set(Object.keys(rig.tuning ?? {}).filter((k) => k.indexOf('.') > 0).map((k) => k.slice(0, k.indexOf('.'))))];
    for (const m of mats) SHIELD_MAT_RIGS[m] = tuned(`${file}#${id}`, {}, { group: m });
  }
  for (const gear of ['weapon', 'launcher'])
    for (const { file, id, rig } of gearRigs(gear))
      for (const [mid, M] of Object.entries(munitionsOf(rig))) {
        if (GEAR_MUNITIONS[mid]) throw new Error(`Munition “${mid}” twice: ${GEAR_MUNITIONS[mid].rig} and ${file}#${id}`);
        GEAR_MUNITIONS[mid] = { ...M, weapon: id, rig: `${file}#${id}` };
      }
  // (the sidearm's round: its flight, report and ricochets, sim/bulletFlight.js ROUNDS and sim/wounds.js BALLISTICS; not a
  // hand weapon's munition, so not GEAR_MUNITIONS: gearMunition and firedMunitions read both)
  for (const { file, id, rig } of gearRigs('sidearm'))
    for (const [mid, M] of Object.entries(munitionsOf(rig))) {
      if (GEAR_MUNITIONS[mid] || SIDEARM_MUNITIONS[mid]) throw new Error(`Munition “${mid}” twice (${file}#${id})`);
      SIDEARM_MUNITIONS[mid] = { ...M, weapon: id, rig: `${file}#${id}` };
    }
}

/** 'file#id' of a weapon, sidearm or launcher rig, or null. */
export const gearRef = (id) => REFS[id] ?? null;
/** A weapon's or sidearm's loadout.* numbers (live), or {} when its rig has none. */
export const gearLoadout = (id) => GEAR_LOADOUTS[id] ?? {};
/** fn() after the Rig's edit of that gear rig's tuning (its live tables set first): nothing when there is no such rig. */
export function onGearRetune(id, fn) {
  if (REFS[id]) onRetune(REFS[id], () => fn());
}

/** Its energy (J) at the muzzle or at release: its own figure, else ½ m v0². */
export const munitionE = (m) => (m?.energy != null ? m.energy : 0.5 * (m?.mass ?? 0) * (m?.v0 ?? 0) ** 2);
/** The munition of a kind the code names (a weapon's round, a missile; 'bullet': the rifle's), or null. */
export const gearMunition = (kind) => GEAR_MUNITIONS[ALIAS[kind] ?? kind] ?? SIDEARM_MUNITIONS[kind] ?? null;
/** Every round and missile by id: the hand weapons' and launchers' (GEAR_MUNITIONS) and the sidearms' (SIDEARM_MUNITIONS). */
export const firedMunitions = () => ({ ...GEAR_MUNITIONS, ...SIDEARM_MUNITIONS });
/**
 * A firearm's weight in his hands (kg) from its loadout.* (gearLoadout, or a live table of the group): loadout.kg (empty,
 * with its optic) and the magazine in it (loadout.magKg); null without loadout.kg. One number for ai/weapons.js HANDLING,
 * ai/recoil.js GUNS and the loadout (ai/loadout.js counts kg and the magazines, the one in it among them).
 */
export const loadedKg = (L) => (L?.kg == null ? null : Math.round((L.kg + (L.magKg ?? 0)) * 1000) / 1000);

loadGearRigs();
