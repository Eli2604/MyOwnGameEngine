import { HIT_MARKS, woundSlots, holeSlots, washMarks, hitMarksTuneV, retuneMarks, bloodColour } from '../sim/hitMarks.js';
import { FLUIDS } from '../sim/traceMap.js';

/**
 * A hit's marks on his figure (FEAT-273, WP-WOUNDS; the marks: sim/hitMarks.js, kept on the one hit, e.hitMarks):
 *  - the wounds on his skin: the scars' slots of his material (operator/skinShader.js uScA, uScB: a cut's line, a stab's
 *    slit, a puncture's hole, fresh and wet red closing to a line; a bruise's blotch), after his own scars and before his
 *    bruises (operator/rig.js showBruises reads fig.woundSlots), snapped to his skin's own surface;
 *  - the blood where it struck, on his trace map (sim/traceMap.js FLUIDS.blood: fresh red, running, drying darker): on
 *    his skin and on the garment over it (it soaks wider in the weave); a mark painted on a map made after it as dry as
 *    its age; fresh blood at his newest wound while he bleeds (e.bleed);
 *  - the hole or tear in every garment over it (operator/clothFigure.js uHoA, uHoB, uHoN: discarded, its edge frayed).
 * Called each frame for a figure whose one has marks, or that showed some (a figure handed to another): a figure never
 * hit pays nothing (render/bodyWeatherFx.js, rig/stage.js).
 *
 *   hitMarksOn(fig, e, now, st?)   his marks on his figure at the time now (st: his weather, sim/bodyWeather.js: wading washes)
 *   clearHitMarks(fig)             none on it (its slots, its holes; his map's blood stays till it is washed)
 *
 * The rules tuned live (WP-WOUNDTUNE: the Rig's ▸ Wounds, the assistant's tuneHitMarks): his marks take their new sizes at
 * the next look (sim/hitMarks.js retuneMarks: the skin's slots and the holes again); the blood painted from then on in
 * the rules' colour (paint.col), what is on his map already stays as it was painted.
 */
const P = HIT_MARKS.paint, B = HIT_MARKS.bleed, EVERY = HIT_MARKS.heal.every;

export function hitMarksOn(fig, e, now = 0, st = null) {
  const M = e?.hitMarks;
  if (!M?.length) {
    if (fig.hitMarksOf) clearHitMarks(fig);
    return false;
  }
  if (st?.inWater > 0) washMarks(e, st.inWater);
  // (WP-WOUNDTUNE: the rules tuned since his marks were sized: their new sizes, the slots and holes again)
  if (e.hitMarksTuneV !== hitMarksTuneV()) retuneMarks(e);
  // the skin's slots and the garments' holes: when the marks changed, another one came, or now and then (healing)
  const items = fig.cloth?.items ?? null;
  if (fig.hitMarksOf !== e || fig.hitMarksV !== e.hitMarksV || fig.hitMarksItems !== items || now - (fig.hitMarksAt ?? -1e9) >= EVERY) {
    fig.hitMarksOf = e;
    fig.hitMarksV = e.hitMarksV;
    fig.hitMarksItems = items;
    fig.hitMarksAt = now;
    for (const m of M) if (!m.skinP) m.skinP = onSkin(fig, m.p);
    fig.woundSlots = woundSlots(M, now, HIT_MARKS.slots);
    setHoles(fig, holeSlots(M, HIT_MARKS.slots));
  }
  // the blood on his map: the marks not on it yet (a map made after them: as dry as they are by now)
  const T = fig.traces;
  if (!T) return true;
  const map = T.map;
  if (map.marksOf !== e) (map.marksOf = e), (map.marksId = 0), (map.bleedAcc = 0), (map.marksT = now);
  for (const m of M) {
    if (m.id <= map.marksId) continue;
    map.marksId = m.id;
    if (m.washed || !(m.blood > 0)) continue;
    paintBlood(map, m, Math.min(1, Math.max(0, ((now - m.t) / (FLUID_DRY_S || 1)) * P.dryK)));
  }
  // while he bleeds: fresh blood at his newest open wound
  const dt = Math.max(0, Math.min(1, now - (map.marksT ?? now)));
  map.marksT = now;
  if ((e.bleed ?? 0) > B.min && !e.dead) {
    map.bleedAcc += dt * e.bleed * B.rate;
    if (map.bleedAcc >= 1) {
      map.bleedAcc = 0;
      const m = [...M].reverse().find((q) => q.type !== 'bruise');
      if (m) splatBoth(map, m.skinP ?? m.p, B.amount, B.radius, 0);
    }
  }
  return true;
}

const FLUID_DRY_S = FLUIDS.blood.dryS;

/** A mark's blood: on his skin (along a cut's line, a spot or a few), and on the garment over it where there is one. */
function paintBlood(map, m, dry) {
  const n = Math.max(1, m.along ?? 1);
  const p0 = m.skinP ?? m.p;
  for (let i = 0; i < n; i++) {
    const s = n === 1 ? 0 : (i / (n - 1) - 0.5) * m.len;
    const p = [p0[0] + m.tan[0] * s, p0[1] + m.tan[1] * s, p0[2] + m.tan[2] * s];
    splatBoth(map, p, m.blood / Math.sqrt(n), m.bloodR, dry);
  }
}
function splatBoth(map, p, amount, radius, dry) {
  const colour = bloodColour();
  map.splat(0, p, { fluid: 'blood', amount, radius, dry, colour });
  if (map.read(1, p).on) map.splat(1, p, { fluid: 'blood', amount: amount * P.cloth, radius: radius * P.spread, dry, colour });
}

/** The garments' holes (each garment's own uniforms: a garment put on later gets them at the next look). */
function setHoles(fig, H) {
  for (const it of fig.cloth?.items ?? []) {
    const C = it.mat?.userData?.cloth;
    if (!C?.uHoA) continue;
    const A = C.uHoA.value, Bv = C.uHoB.value, N = C.uHoN.value;
    A.fill(0);
    Bv.fill(0);
    N.fill(0);
    H.forEach((h, i) => {
      A.set([h.a[0], h.a[1], h.a[2], h.w], i * 4);
      Bv.set([h.b[0], h.b[1], h.b[2], 0], i * 4);
      N.set([h.n[0], h.n[1], h.n[2], 0], i * 4);
    });
  }
}

/** None of a hit's marks on this figure (its skin's slots, its garments' holes). */
export function clearHitMarks(fig) {
  fig.hitMarksOf = null;
  fig.hitMarksV = null;
  fig.hitMarksItems = null;
  fig.woundSlots = null;
  setHoles(fig, []);
}

/**
 * The nearest point of his skin (his body mesh's vertices as bound: the bind pose) to a bind-pose point, within 6 cm;
 * else the point itself. Once per mark (a scan of his mesh's vertices).
 */
export function onSkin(fig, p) {
  const g = skinGeometry(fig);
  const pos = g?.attributes?.position;
  if (!pos) return p.slice();
  let best = 0.06 * 0.06, bi = -1;
  for (let i = 0; i < pos.count; i++) {
    const dx = pos.getX(i) - p[0], dy = pos.getY(i) - p[1], dz = pos.getZ(i) - p[2];
    const d = dx * dx + dy * dy + dz * dz;
    if (d < best) (best = d), (bi = i);
  }
  return bi < 0 ? p.slice() : [pos.getX(bi), pos.getY(bi), pos.getZ(bi)];
}
/** His body's mesh drawn with his own material (the one with the scars' slots): the largest. */
function skinGeometry(fig) {
  if (!fig?.mat) return null;
  let best = null;
  for (const L of fig.lod ?? []) {
    const m = L?.[0];
    if (!m?.geometry || (m.material !== fig.mat && m.material !== fig.nearMat) || m.isRigidSkin) continue;
    const n = m.geometry.attributes?.position?.count ?? 0;
    if (!best || n > best.attributes.position.count) best = m.geometry;
  }
  return best;
}
