/**
 * Two men sparring (a showcase of ai/thrown.js, sim/thrown.js): one throws the other again and
 * again, ahead of the object (+z: towards whatever is put there, a wall, a ledge, open ground): a
 * hip throw and a shoulder throw take him over the thrower and on that way; a foot sweep puts him
 * down back the other way. The man thrown goes as a body (a ragdoll), hits what is there, lies a
 * moment and gets up; the thrower walks over to him and throws him again (sim/thrown.js
 * stepThrowPairs). Unhurt between bouts (a sparring partner: his health back each time).
 */
export const PAIR_KINDS = ['hipThrow', 'shoulderThrow', 'footSweep', 'mixed'];

export default {
  label: 'Throw pair (one throws the other, again and again)',
  params: {
    kind: { value: 'mixed', options: PAIR_KINDS, label: 'Throw (mixed: each in turn)' },
    every: { value: 7, min: 3, max: 60, step: 0.5, label: 'A throw every (s)' },
    delay: { value: 2, min: 0, max: 60, step: 0.5, label: 'The first after (s)' },
    up: { value: 0, min: 0, max: 10, step: 0.1, label: 'Standing on something this high (m: a terrace, a roof)' },
  },
  build(p) {
    const pair = { kind: p.kind, every: p.every, delay: p.delay };
    return {
      prims: [],
      enemies: [
        { p: [0, p.up ?? 0, 0], throwPair: { ...pair, role: 'thrown' }, guardCtl: true, loadout: 'unarmed', kit: { primary: 'none' } },
        { p: [0, p.up ?? 0, 0.6], throwPair: { ...pair, role: 'thrower' }, guardCtl: true, loadout: 'unarmed', kit: { primary: 'none' } },
      ],
    };
  },
};
