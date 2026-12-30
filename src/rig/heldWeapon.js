/**
 * What he holds, as the kit names it (WP-RIGFIX5, FEAT-445): the Gear & loadout section's Weapon field shows the
 * weapon in his hands, not a kit that was put on him before (a squad's member is given a loadout and a kit apart, the
 * Gear tab's primary changes his loadout and a kit he had not: the field read the kit and his hands held another).
 *
 *   heldPrimary(kit, loadout, primaryKind)  the kit's primary key (ai/loadout.js PRIMARY) of what he holds
 *   heldKit(kit, loadout, primaryKind)      the kit with that primary (the same object when it already is)
 *   weaponChoices(HAND_WEAPONS, groups)     the field's options: the hand weapons by group, then the kit's primaries
 *                                           that are no hand weapon (the flame gun) so his own is never a blank field
 *
 * Pure: no three.js, no DOM.
 */
import { PRIMARY } from '../ai/loadout.js';

/** The primary key of what his hands hold: the kit's when its rig is his loadout, else the loadout's own. */
export function heldPrimary(kit, loadout, primaryKind) {
  const k = kit?.primary;
  if (!loadout) return k ?? 'none';
  // (the kit's weapon is drawn by his loadout: a flintlock by the pistol's, a sword by bare hands')
  if (k && PRIMARY[k]?.rig === loadout) return k;
  if (loadout === 'torch') return 'flamer';
  if (loadout === 'unarmed') return 'none';
  if (primaryKind && PRIMARY[primaryKind]?.rig === loadout) return primaryKind;
  return PRIMARY[loadout] ? loadout : k ?? 'none';
}

/** The kit with the primary he holds (itself when it already names it). */
export function heldKit(kit, loadout, primaryKind) {
  const p = heldPrimary(kit, loadout, primaryKind);
  return kit && kit.primary === p ? kit : { ...(kit ?? {}), primary: p };
}

/** The Weapon field's options: [{ group }, [key, label], …]; the primaries no hand weapon names last, under 'Other'. */
export function weaponChoices(HAND_WEAPONS, groups) {
  const out = [];
  for (const g of groups) {
    out.push({ group: g });
    for (const [k, W] of Object.entries(HAND_WEAPONS)) if (W.group === g) out.push([k, W.label]);
  }
  const other = Object.entries(PRIMARY).filter(([k]) => !HAND_WEAPONS[k]);
  if (other.length) {
    out.push({ group: 'Other' });
    for (const [k, P] of other) out.push([k, P.label ?? k]);
  }
  return out;
}
