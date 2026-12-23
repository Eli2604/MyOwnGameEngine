/**
 * The hand weapons, the shields and what they fire or throw, read from their rig files (WP-W, the user's choice: "the
 * parameters are kept in the files of each weapon and shield rig"): one source per number, no code table. Each weapon
 * and each shield is a rig (public/examples/rigs/blades, axes, polearms, maces, bows, firearms, shields .rig.json),
 * attached to its 📦 kit object, with `gear: 'weapon' | 'launcher' | 'shield' | 'shieldMaterials'` and this driver:
 *
 *   a weapon   tuning: group, hands, dual, throw (how he holds it: the Agent tab), zero (a firearm's sight);
 *              munitions: what it fires or throws (rig/munitions.js: v0, mass, calibre, energy?, drag.bc?) — the
 *              rifle's round, the bow's arrow, the crossbow's bolt, the gladius's pilum, a dagger or spear thrown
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
 *   gearMunition(kind)    the munition of a kind (a weapon or a missile; 'bullet' the rifle's), or null
 *   munitionE(m)          its energy at the muzzle or release (J): its own (a firearm's), else ½ m v0²
 *
 * Read at start with the rig files (rig/rigFiles.js waits for them: the page, a module worker and node alike).
 * Pure: no three.js, no DOM.
 */
import { RIG_FILE_NAMES, rigFile } from '../rig/rigFiles.js';
import { tuned } from '../rig/rigTuning.js';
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

/** The tables filled again from the rig files (rig/rigFiles.js loadRigFiles first, when they were read again). */
export function loadGearRigs() {
  for (const T of [HAND_WEAPONS_RIGS, SHIELD_RIGS, SHIELD_MAT_RIGS, GEAR_MUNITIONS]) for (const k of Object.keys(T)) delete T[k];
  for (const { file, id, rig } of gearRigs('weapon')) HAND_WEAPONS_RIGS[id] = tuned(`${file}#${id}`, { label: rig.label ?? id });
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
}

/** Its energy (J) at the muzzle or at release: its own figure, else ½ m v0². */
export const munitionE = (m) => (m?.energy != null ? m.energy : 0.5 * (m?.mass ?? 0) * (m?.v0 ?? 0) ** 2);
/** The munition of a kind the code names (a weapon's round, a missile; 'bullet': the rifle's), or null. */
export const gearMunition = (kind) => GEAR_MUNITIONS[ALIAS[kind] ?? kind] ?? null;

loadGearRigs();
