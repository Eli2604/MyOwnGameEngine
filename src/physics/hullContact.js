/**
 * Hulls meeting hulls and the bed (ENG-134): the laws of a ship's ram and of her keel on the bottom,
 * the engine's for any hull that floats by its own dynamics (src/ai/commanders/naval.js puts the frigates'
 * through them: her stem in his side, her keel on a reef or a sand bar).
 *
 *  - ramContact: two hulls meeting along the normal u (into the struck one) at the closing speed v
 *    of the points that meet: an impulse J = (1 + e)·μ·v on each (μ the reduced mass of the two in
 *    that way: the striker's surge, the struck one's sway, their added masses with them), the energy
 *    of it ½·μ·v² shared out as damage (most to the struck side), and the breach it opens: under
 *    her waterline (and a little over: the sea washing in) a stove-in hole the bigger the blow.
 *  - bedContact: a keel on the bottom at the point's speed vp (world): rock stops her (her way off her,
 *    no bounce: J = 0.9·M·vp), the energy of it holing her low; a soft bottom (sand, mud) only drags
 *    at her keel (2 % of her way a touch) and opens nothing.
 *
 *   ramContact({ mA, mB, vrel, e, qB }) → { J, E, EA, EB, holeB, holeA } (no contact if vrel < 0.2: null)
 *   bedContact({ M, vp, rock })        → { J: [x, 0, z] (on her, world), E, hole, stop }
 */
export const HULL_CONTACT = { minClose: 0.2, struckShare: 0.7, breachY: 1.2, breach: 0.3, started: 0.05, stem: 0.04, rockStop: 0.9, sandDrag: 0.02, keelHole: 0.4, keelStart: 0.06, holeSpeed: 0.8 };

export function ramContact({ mA, mB, vrel, e = 0.1, qB = [0, 0, 0] }) {
  const C = HULL_CONTACT;
  if (!(vrel >= C.minClose)) return null;
  const mu = (mA * mB) / (mA + mB);
  const J = (1 + e) * mu * vrel;
  const E = 0.5 * mu * vrel * vrel;
  // (his side stove in: under the waterline a breach, over it a started plank; her stem started)
  return { J, E, EB: E * C.struckShare, EA: E * (1 - C.struckShare), holeB: qB[1] < C.breachY ? C.breach : C.started, holeA: C.stem };
}

export function bedContact({ M, vp, rock }) {
  const C = HULL_CONTACT;
  const v = Math.hypot(vp[0], vp[2]);
  if (!rock) return { J: [-vp[0] * M * C.sandDrag, 0, -vp[2] * M * C.sandDrag], E: 0, hole: 0, stop: false, v };
  const E = 0.5 * M * v * v;
  return { J: [-vp[0] * M * C.rockStop, 0, -vp[2] * M * C.rockStop], E, hole: v > C.holeSpeed ? C.keelHole : C.keelStart, stop: true, v };
}
