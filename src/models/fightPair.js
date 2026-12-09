/**
 * Two men fighting bout after bout with the close-combat moves (PLAN3 ES: ai/closeCombat.js, its
 * world sim/closeCombat.js stepFightPairs) and the strikes and throws of ai/melee.js, each picking
 * by the situation and the skills he has (ai/skills.js). The style hands out what they start with:
 *  - knife: the second man has a knife; the first takes it off him (a wrist lock, a blow to the
 *    forearm, a kick) and uses it, or it goes on the floor, to be picked up or kicked away;
 *  - pistol: the same with a pistol (held on him once taken: the bout is over);
 *  - holster: the second man's pistol in its holster, to be stripped from it;
 *  - kicks: push kicks, front and round kicks, the kick caught and the leg swept, a stomp on a man down;
 *  - grapple: tackles, double-legs and the sprawl, the throws and the hip block, pins and turning him over.
 * The martial arts (PLAN3 FB; ai/martialArts.js), by what the two have been taught:
 *  - tricking: the tornado kick, the 540, the butterfly kick, the 360 hook, against a boxer who blocks,
 *    catches what can be caught and punishes a miss;
 *  - capoeira: two capoeiristas: the ginga, the aú, the esquiva, martelo and armada, the meia lua de
 *    compasso, the rasteira under a kick;
 *  - kungfu: two kung fu men: the horse stance, palm strikes and chain punches, side and crescent
 *    kicks, the low spinning sweep, the deflecting block;
 *  - arts: a capoeirista against a kung fu man.
 * Whole again between bouts (sparring partners); each walks back to his mark.
 */
export const FIGHT_STYLES = ['knife', 'pistol', 'holster', 'kicks', 'grapple', 'tricking', 'capoeira', 'kungfu', 'arts'];
const CAPOEIRA = ['ginga', 'esquiva', 'au', 'capoeiraKicks', 'rasteira', 'compasso'];
const KUNGFU = ['strikes', 'block', 'kicks', 'horseStance', 'palmStrikes', 'kungfuBlocks', 'kungfuKicks', 'kungfuSweeps'];
const LEVELS = ['recruit', 'regular', 'veteran', 'elite'];
/** The trees the two are given by style (a: the man who disarms, takes down; b: the armed one, the other). */
const TREES = {
  knife: { a: ['strikes', 'block', 'clinch', 'disarms', 'counters', 'kicks', 'kickTech'], b: ['knife', 'strikes', 'block', 'clinch', 'escape'] },
  pistol: { a: ['strikes', 'block', 'kicks', 'clinch', 'disarms', 'kickTech'], b: ['firearms', 'strikes', 'block', 'clinch'] },
  holster: { a: ['strikes', 'block', 'clinch', 'disarms', 'takedowns'], b: ['firearms', 'strikes', 'block', 'kicks'] },
  kicks: { a: ['strikes', 'block', 'kicks', 'kickTech', 'clinch', 'counters'], b: ['strikes', 'block', 'kicks', 'kickTech', 'clinch'] },
  grapple: { a: ['clinch', 'throws', 'takedowns', 'groundControl', 'escape', 'counters', 'strikes'], b: ['clinch', 'throws', 'takedowns', 'escape', 'strikes', 'block', 'counters'] },
  tricking: { a: ['strikes', 'block', 'kicks', 'kungfuKicks', 'tricking'], b: ['strikes', 'block', 'kicks', 'kickTech', 'clinch', 'counters'] },
  capoeira: { a: CAPOEIRA, b: CAPOEIRA },
  kungfu: { a: KUNGFU, b: KUNGFU },
  arts: { a: CAPOEIRA, b: KUNGFU },
};

export default {
  label: 'Fight pair (close combat: disarms, kicks, takedowns; the martial arts)',
  params: {
    style: { value: 'knife', options: FIGHT_STYLES, label: 'What they fight with and for' },
    levelA: { value: 'veteran', options: LEVELS, label: 'First man: experience' },
    levelB: { value: 'regular', options: LEVELS, label: 'Second man: experience' },
    heavyB: { value: 0, min: -30, max: 40, step: 5, label: 'Second man heavier by (kg)' },
    delay: { value: 1.5, min: 0, max: 30, step: 0.5, label: 'The first bout after (s)' },
  },
  build(p) {
    const T = TREES[p.style] ?? TREES.kicks;
    const one = (role, z) => ({
      p: [0, 0, z],
      fightPair: { style: p.style, role, delay: p.delay },
      guardCtl: true,
      loadout: 'unarmed',
      kit: { primary: 'none' },
      skill: role === 'a' ? p.levelA : p.levelB,
      skills: T[role].slice(),
      ...(role === 'b' && p.heavyB ? { bodyKg: 80 + p.heavyB } : {}),
      name: role === 'a' ? 'Red' : 'Blue',
    });
    return { prims: [], enemies: [one('a', -0.8), one('b', 0.8)] };
  },
};
