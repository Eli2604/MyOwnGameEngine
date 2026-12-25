/**
 * A figure shown only once he is dressed (FEAT-313; the user, the armoury: "flicker stil there but due to cloth loading
 * one by one? and adding the gear as well?"). His garments' drapes come from a worker, his bare body under them is made
 * once, his kit's 📦 objects (a helm, a shield, a pickaxe) and his worn objects are read when he first carries them, his
 * hair is grown in a worker: each in its own moment, so he was seen in his old painted clothes, then a garment, then his
 * helm, then his shield. Till all of them are in, he is drawn whole as his stand-in (the far crowd's figure in his
 * clothes' colours, render/enemies.js standIns), never piece by piece; once dressed he stays a figure (a later change,
 * the Rig's edit, shows as it comes). Waited for at most DRESS.wait seconds (human.rig.json tuning, group dress): a file
 * that never comes does not keep him a stand-in.
 *
 *   figureDressing(fig) → [what is still coming] ('cloth', 'kit', 'worn', 'hair'); empty: dressed
 *   dressGate(fig, now) → true while he is to be drawn as his stand-in (now: seconds, any clock that runs on)
 *   undressed(fig)      forgets that he was dressed (a pooled figure given to another man)
 */
import { tuned } from '../rig/rigTuning.js';
import { wornFilesComing } from './wornObjects.js';

export const DRESS = tuned('human#human', { wait: 12 }, { group: 'dress' });

/** What of his is still coming. */
export function figureDressing(fig) {
  const out = [];
  if (fig?.cloth?.dressing) out.push('cloth');
  if (fig?.kitGear) {
    let k = false;
    fig.group?.traverse?.((o) => {
      if (o.userData?.kitLoading) k = true;
    });
    if (k) out.push('kit');
    if (wornFilesComing() > 0) out.push('worn');
  }
  if ((fig?.hair?.waiting ?? 0) > 0) out.push('hair');
  return out;
}

/** Whether he is to be drawn as his stand-in now (not yet dressed, and not waited for longer than DRESS.wait). */
export function dressGate(fig, now) {
  if (!fig || fig.dressedOnce) return false;
  fig.dressT0 ??= now;
  if (!figureDressing(fig).length || now - fig.dressT0 > DRESS.wait) {
    fig.dressedOnce = true;
    return false;
  }
  return true;
}

/** A figure that is to be dressed afresh (given to another man): shown again only once dressed. */
export function undressed(fig) {
  if (!fig) return;
  fig.dressedOnce = false;
  fig.dressT0 = null;
}
