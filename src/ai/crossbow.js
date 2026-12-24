/**
 * A crossbow's string (FEAT-198, WP-XBOW): spanned to the latch, a bolt laid, loosed, braced and empty, spanned again;
 * its numbers from the crossbow's rig file (public/examples/rigs/bows.rig.json, the crossbow's `draw.*` tuning; live:
 * the Rig's edit plays). The crossbow on the figure (operator/crossbowRig.js: the string from the prod's tips through
 * its nock, the prod bending, the bolt) and the soldier's shots (ai/soldier.js: one each XBOW.every s) read them here.
 *
 * The cycle after a shot (s since it):
 *   loose      [0, loose)                 the string off the latch, snapping forward to the tips' line; the bolt gone
 *   braced     [loose, spanAfter)         at the tips' line, quivering out; empty
 *   span       [spanAfter, + span)        drawn back to the latch, the prod bending
 *   load       [.., + load)               at the latch, a bolt being laid
 *   cocked     after (and before any shot) at the latch, the bolt laid against it
 *
 *   XBOW              { latch, bend, loose, quiver, spanAfter, span, load, every } (live)
 *   xbowPhase(s)      { stage, draw (0 at the tips' line .. 1 at the latch), bolt (laid), since (s since the snap; -1) }
 *   xbowCycle()       s from a shot to the next bolt laid (loose wait, span, load): the fastest it can shoot again
 *
 * Pure: no three.js, no DOM.
 */
import { gearRigs } from './gearRigs.js';
import { tuned } from '../rig/rigTuning.js';

const DEF = { latch: 0.2, bend: 0.015, loose: 0.04, quiver: 0.012, spanAfter: 0.8, span: 2.4, load: 0.9, every: 6 };
const REF = gearRigs('weapon').find((r) => r.id === 'crossbow');
/** The crossbow's string, from its rig file (defaults where it says nothing). */
export const XBOW = REF ? tuned(`${REF.file}#crossbow`, DEF, { group: 'draw' }) : { ...DEF };

const sm = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/** s from a shot until the next bolt is laid. */
export function xbowCycle() {
  const X = XBOW;
  return Math.max(X.loose, X.spanAfter) + X.span + X.load;
}

/** The string s seconds after the shot (Infinity, NaN or < 0: no shot yet, cocked as it is carried). */
export function xbowPhase(s) {
  const X = XBOW;
  if (!(s >= 0) || !Number.isFinite(s)) return { stage: 'cocked', draw: 1, bolt: true, since: -1 };
  const t1 = X.loose, t2 = Math.max(t1, X.spanAfter), t3 = t2 + X.span, t4 = t3 + X.load;
  // (the snap: off the latch, faster and faster to the tips' line)
  if (s < t1) {
    const u = s / Math.max(1e-3, t1);
    return { stage: 'loose', draw: 1 - u * u, bolt: false, since: -1 };
  }
  if (s < t2) return { stage: 'braced', draw: 0, bolt: false, since: s - t1 };
  if (s < t3) return { stage: 'span', draw: sm((s - t2) / Math.max(1e-3, X.span)), bolt: false, since: -1 };
  if (s < t4) return { stage: 'load', draw: 1, bolt: false, since: -1 };
  return { stage: 'cocked', draw: 1, bolt: true, since: -1 };
}
