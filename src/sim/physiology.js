/**
 * What his wounds do to him (the records sim/wounds.js makes from sim/anatomy.js):
 *  - Blood: ~5 L. Each wound bleeds at what it cut: an artery its rate (the femoral ~2.5 L/min),
 *    an organ its, the flesh a little (0.12 L/min a round, 0.05 a cut). What is not arterial clots
 *    (in a minute or two; moving keeps it open); an artery bleeds on until it is stopped: a
 *    tourniquet (on a limb, below the groin and the armpit), packing and pressure (anywhere: the
 *    junctional bleeds too), a bandage (only what clots anyway).
 *  - Shock by the share lost: class II past 15 % (faster, paler, a little shakier), III past 30 %
 *    (confused, weak), IV past 40 % (he goes down, unconscious); past 50 % he dies.
 *  - Pain: a fracture, an organ, a round through flesh, a blow; it fades over minutes; pills and
 *    morphine take it down.
 *  - Instant: a round through the brain or the heart.
 *  - His limbs (`m.limbs`: armL, armR, legL, legR, 0..1 of what each can do): a broken bone leaves
 *    little (0.15), a round through the muscle half (0.5), a cut or a bruise most; a splint gives
 *    some back; a tourniquet stops the bleeding but in time the limb below it with it.
 *
 * For the code that reads the old fields they are kept, worked out from this: `m.bleed` (HP/s:
 * blood lost at 20 HP a litre), `m.canFire` (no two-handed weapon with an arm under 0.5),
 * `m.speedFactor` and `m.crawling` (a leg under 0.4: he limps; both: he crawls), and health falls
 * with the blood (`sim.ai.damage`).
 */
import { coversWound } from './bandages.js';

export const BLOOD_L = 5;
const HP_PER_L = 20;
const FLESH = { penetrating: 0.12, stab: 0.1, cut: 0.15, blunt: 0.01 };
const CLOT_T = 90; // s: what clots, clotted to a third
const PAIN = { fracture: 30, organ: 25, penetrating: 15, stab: 18, cut: 12, blunt: 8 };

/** The limb a segment belongs to (or null: the trunk, the head). */
export function limbOf(seg) {
  const m = /^(upperArm|foreArm|hand|thigh|shin|foot)([LR])$/.exec(seg ?? '');
  if (!m) return null;
  return (m[1] === 'upperArm' || m[1] === 'foreArm' || m[1] === 'hand' ? 'arm' : 'leg') + m[2];
}

/**
 * A limb tourniquet can stop it: on a limb, and not junctional (sim/anatomy.js: an artery cut at the
 * groin, the armpit, the shoulder or the neck, above where a tourniquet goes: packing and pressure).
 */
export const tourniquetable = (r) => !!limbOf(r.seg) && !r.junctional;

/** A wound's state, made the first time physiology sees it. */
function init(r) {
  if (r.ph) return r.ph;
  // (an artery, the aorta, a vena cava: they do not clot shut)
  const arterial = (r.vessels ?? []).some((v) => /artery|aorta|vena cava/.test(v));
  const organ = (r.organs ?? []).length > 0;
  r.ph = {
    arterial: arterial ? r.bleed - organBleed(r) : 0,
    organ: organBleed(r),
    other: (r.vessels ?? []).length && !arterial ? r.bleed : 0,
    flesh: FLESH[r.type] ?? 0.1,
    clot: 1, // what is left of what clots
    tourniquet: null, // when one went on
    packed: false,
    bandaged: false,
    splinted: false,
    pain: (r.bone ? PAIN.fracture : 0) + (organ ? PAIN.organ : 0) + (PAIN[r.type] ?? 10),
  };
  return r.ph;
}
const organBleed = (r) => {
  let s = 0;
  for (const name of r.organs ?? []) s += { heart: 4, brain: 0.5, liver: 0.9, spleen: 0.7, 'left kidney': 0.5, 'right kidney': 0.5, 'left lung': 0.6, 'right lung': 0.6, bowel: 0.15, stomach: 0.3, pancreas: 0.4, bladder: 0.1, trachea: 0.1, brainstem: 0.5 }[name] ?? 0.3;
  return s;
};

/** How fast a wound bleeds now (L/min). */
export function bleedRate(r) {
  const p = init(r);
  if (p.tourniquet != null) return 0;
  const arterial = p.packed ? p.arterial * 0.15 : p.arterial;
  return arterial + p.organ * (p.packed ? 0.5 : 1) + (p.other + p.flesh) * p.clot * (p.bandaged ? 0.2 : 1);
}

/** His physiology, made the first time (or after a new life). */
export function physOf(m) {
  return (m.phys ??= { blood: BLOOD_L, pain: 0, painkiller: 0, morphine: 0, shock: 0, conscious: true });
}

/** How much each limb can do (0..1). */
export function limbsOf(m, now = 0) {
  const L = { armL: 1, armR: 1, legL: 1, legR: 1 };
  for (const r of m.woundList ?? []) {
    const limb = limbOf(r.seg);
    if (!limb) continue;
    const p = init(r);
    let f = r.bone ? (p.splinted ? 0.45 : 0.15) : r.type === 'blunt' ? 0.85 : r.type === 'cut' || r.type === 'stab' ? 0.7 : 0.5;
    // a tourniquet: the limb below it goes over the next half hour or so
    if (p.tourniquet != null) f = Math.min(f, Math.max(0.1, 1 - (now - p.tourniquet) / 1800));
    L[limb] = Math.min(L[limb], f);
  }
  return L;
}

/** Shock class 0..4 from the share of blood lost. */
export function shockClass(lostShare) {
  return lostShare > 0.4 ? 4 : lostShare > 0.3 ? 3 : lostShare > 0.15 ? 2 : lostShare > 0.05 ? 1 : 0;
}

/**
 * Every step, every man with a wound record: blood, pain, consciousness, limbs; and the old fields
 * kept from them. `sim.ai.damage(m, hp)` takes his health down with the blood.
 */
export function stepPhysiology(sim, dt) {
  const w = sim.world;
  for (const m of w.enemies) {
    if (!m.woundList?.length) continue;
    const P = physOf(m);
    if (m.dead) continue;
    // instant: the brain, the heart
    if (m.woundList.some((r) => r.effects?.includes('instant') && !r.ph?.instantDone)) {
      for (const r of m.woundList) if (r.effects?.includes('instant')) init(r).instantDone = true;
      sim.ai?.damage(m, Math.max(1000, (m.health ?? 0) + 1));
      continue;
    }
    // bleeding (moving keeps what clots open)
    let rate = 0;
    const moving = m.moving || (m.speed ?? 0) > 0.5;
    for (const r of m.woundList) {
      const p = init(r);
      // (FEAT-435: a bandage he wears from the editor (his looks' bandages, sim/bandages.js) over a wound bandages it; looked at
      // again when his bandages change)
      const bl = m.looks?.bandages ?? null;
      if (!p.bandaged && p.bandageSeen !== bl) {
        p.bandageSeen = bl;
        if (bl && coversWound(bl, r)) p.bandaged = true;
      }
      p.clot *= Math.exp(-(dt / CLOT_T) * (moving ? 0.5 : 1) * 1.1);
      p.clot = Math.max(p.clot, p.bandaged ? 0 : 0.0);
      rate += bleedRate(r);
    }
    const lost = (rate / 60) * dt;
    P.blood = Math.max(0, P.blood - lost);
    const share = 1 - P.blood / BLOOD_L;
    P.shock = shockClass(share);
    // pain: what the wounds give, fading; less with pills, much less with morphine
    let pain = 0;
    for (const r of m.woundList) pain += init(r).pain * Math.exp(-(w.time - (r.t ?? w.time)) / 600);
    P.painkiller = Math.max(0, P.painkiller - dt / 1800);
    P.morphine = Math.max(0, P.morphine - dt / 2400);
    P.pain = pain * (1 - 0.35 * Math.min(1, P.painkiller)) * (1 - 0.7 * Math.min(1, P.morphine));
    // the old fields, kept for what reads them
    m.bleed = (rate / 60) * HP_PER_L;
    const L = (m.limbs = limbsOf(m, w.time));
    // (only ever taken away here: something else may have taken it too)
    if (Math.min(L.armL, L.armR) <= 0.5) m.canFire = false;
    const legs = [L.legL, L.legR];
    const bad = legs.filter((f) => f < 0.4).length;
    m.speedFactor = bad === 2 ? 0.18 : bad === 1 ? 0.45 : Math.min(1, Math.min(...legs) + 0.3);
    if (bad === 2) m.crawling = true;
    // aim and noticing: pain and shock make him shakier and slower (like gas: m.gasK)
    m.painK = 1 + Math.min(2, P.pain / 60) + (P.shock >= 2 ? 0.3 * (P.shock - 1) : 0);
    // self-aid: a limb's artery bleeding, a tourniquet in his kit and a good arm to put it on with
    // (a few seconds' work; the casualty drill, ai/casualty.js, does the rest)
    if (P.conscious && !m.selfAidAt) {
      const art = m.woundList.find((r) => init(r).arterial > 0 && init(r).tourniquet == null && tourniquetable(r));
      const good = Math.max(L.armL, L.armR) > 0.5;
      if (art && good && (medsOf(m).tourniquets ?? 0) > 0) m.selfAidAt = w.time + (limbOf(art.seg).startsWith('arm') ? 9 : 7);
    }
    if (m.selfAidAt && w.time >= m.selfAidAt) {
      m.selfAidAt = 0;
      const did = treatNext(m, medsOf(m), w.time);
      if (did) w.events.push({ type: 'treated', pos: m.p.slice(), what: did, self: true, time: w.time });
    }
    // unconscious in class IV; dead past half his blood
    if (share > 0.5) sim.ai?.damage(m, Math.max(1000, (m.health ?? 0) + 1));
    else if (P.shock >= 4 && P.conscious) {
      P.conscious = false;
      m.down = true;
      m.unconscious = true;
    }
  }
}

/* ---------------------------------------------------------------- treatment */

/** The wounds that bleed most first: an arterial bleed on a limb (a tourniquet), then the rest. */
export function triage(m) {
  return [...(m.woundList ?? [])].sort((a, b) => bleedRate(b) - bleedRate(a));
}

/**
 * Treat one thing, the most urgent (by the drill: massive bleeding, then the rest): returns what
 * was done ('tourniquet', 'packing', 'bandage', 'splint', 'painkiller', 'morphine') or null.
 * kit: { tourniquets, bandages, packing, splints, pills, morphine } (counts; taken from).
 */
export function treatNext(m, kit, now = 0) {
  const W = triage(m);
  for (const r of W) {
    const p = init(r);
    if (p.tourniquet == null && p.arterial > 0 && !p.packed) {
      if (tourniquetable(r) && (kit.tourniquets ?? 0) > 0) {
        kit.tourniquets--;
        p.tourniquet = now;
        return 'tourniquet';
      }
      if ((kit.packing ?? 0) > 0) {
        kit.packing--;
        p.packed = true;
        return 'packing';
      }
    }
  }
  for (const r of W) {
    const p = init(r);
    if (!p.bandaged && p.tourniquet == null && bleedRate(r) > 0.02 && (kit.bandages ?? 0) > 0) {
      kit.bandages--;
      p.bandaged = true;
      return 'bandage';
    }
  }
  for (const r of W) {
    const p = init(r);
    if (r.bone && limbOf(r.seg) && !p.splinted && (kit.splints ?? 0) > 0) {
      kit.splints--;
      p.splinted = true;
      return 'splint';
    }
  }
  const P = physOf(m);
  if (P.pain > 40 && (kit.morphine ?? 0) > 0 && P.morphine < 0.5) {
    kit.morphine--;
    P.morphine = 1;
    return 'morphine';
  }
  if (P.pain > 15 && (kit.pills ?? 0) > 0 && P.painkiller < 0.5) {
    kit.pills--;
    P.painkiller = 1;
    return 'painkiller';
  }
  return null;
}

/** What each medical kit holds (ai/loadout.js medkit: none, ifak, bag). */
export const MED_KIT = {
  none: {},
  ifak: { tourniquets: 1, bandages: 2, packing: 1, pills: 2 },
  bag: { tourniquets: 4, bandages: 8, packing: 4, splints: 2, pills: 8, morphine: 3 },
};
/** His own medical supplies (made from his kit the first time). */
export function medsOf(m) {
  return (m.meds ??= { ...(MED_KIT[m.kit?.medkit ?? 'ifak'] ?? MED_KIT.ifak) });
}
