import { frigateLayout } from './frigateLayout.js';
import { vehicleStations, stationOf as station } from '../core/stations.js';

/**
 * The frigate's stations (PLAN3 GO, FEAT-190: ai/stations.js), in her frame, from her layout
 * (src/vehicles/ship/frigateLayout.js crewStations, the guns' crew spots): what a group's formation slot
 * names as `station:<id>`.
 *
 *   gun.<gun>.<role>        a gun's crew: captain, loader, sponger, tackle, tackle2 (…), handspike, powder
 *   brace.<line>.<k>        a man on a brace (its k-th hand along the deck from the pin)
 *   line.<line>.<k>         a man on another running line: a sheet, a halyard, a clewline, a tack
 *   yard.<yard>.<k>         out on a yard's footrope (aloft: where the topmen loose and furl it)
 *   capstan.<bar>.<0|1>     at a capstan bar: the outer man, the inner
 *   helm.<k>                at the wheel (0 the helmsman)
 *   anchor.<anchor>.<task>  at the cathead (cat), the stopper, the cable at the bitts
 *   pump.<k>                at her pumps (the carpenter's)
 *
 * frigateStations(L) the list; registered for any object with her layout (a Frigate: ship.L), as any
 * vehicle's are (src/vehicles/core/stations.js).
 */
export function frigateStations(L = frigateLayout()) {
  const out = [];
  const S = L.crewStations;
  for (const g of L.guns) {
    const seen = {};
    for (const q of g.crewSpots) {
      const n = (seen[q.role] = (seen[q.role] ?? 0) + 1);
      out.push(station(`gun.${g.id}.${q.role}${n > 1 ? n : ''}`, q.at, q.facing, { kind: 'gun', role: q.role, of: g.id, deck: g.deck }));
    }
  }
  for (const q of S.sails) {
    if (q.kind === 'aloft') {
      q.at.forEach((at, k) => out.push(station(`yard.${q.yard}.${k}`, at, q.facing, { kind: 'aloft', role: 'topman', of: q.yard, sail: q.sail, aloft: true })));
      continue;
    }
    const brace = q.kind === 'brace';
    q.at.forEach((at, k) => out.push(station(`${brace ? 'brace' : 'line'}.${q.line}.${k}`, at, q.facing, { kind: brace ? 'brace' : 'haul', role: 'seaman', of: q.line, sail: q.sail, pin: q.pin })));
  }
  S.capstan.forEach((q, i) => out.push(station(`capstan.${q.bar}.${i % 2}`, q.at, q.facing, { kind: 'capstan', role: 'seaman', of: 'capstan', bar: q.bar })));
  S.helm.forEach((q, k) => out.push(station(`helm.${k}`, q.at, q.facing, { kind: 'helm', role: q.role })));
  (L.pumps ?? []).forEach((at, k) => out.push(station(`pump.${k}`, at, [0, 0, at[2] >= 0 ? -1 : 1], { kind: 'pump', role: 'carpenter', of: 'pumps' })));
  for (const q of S.anchors) out.push(station(`anchor.${q.anchor}.${q.task}`, q.at, q.facing, { kind: 'anchor', role: 'seaman', of: q.anchor }));
  return out;
}

// (any object with her layout: src/vehicles/core/stations.js, the shared layout's list made once)
vehicleStations((obj) => !!obj?.L?.crewStations && !!obj.L.guns, frigateStations, frigateLayout);
