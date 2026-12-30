/**
 * The city's behaviour as group graphs, read from its rules (WP-GROUPFLOW stage 1, FEAT-449): shown read-only in
 * the 👥 Groups editor (Behaviour › the graph's ⧉ City and animals menu) so its logic is seen as a graph, and copied
 * into a group to be changed there. Made from the rules files, not drawn by hand: a number changed there shows here.
 *
 *   FLOW_PRESETS: { [id]: { label, make() → flow } }
 *   riotFlow(R = src/files/rules/riot.json) → the riot of world/life/riot.js (its state machine: riot.phase):
 *     gathering → marching (chants and vandalism) → the police line (riot.phase 'confront') → dispersed;
 *     each stage's rules the riot's own timers (RIOT.call, chant, vandal, throwEvery), each edge its own test
 *     (RIOT.gather s gathered; the 'policeLine' event; the crowd down to RIOT.dispersed of it after RIOT.endAfter s).
 *
 * Stage 2 (not yet: docs/engine/editor/group-behaviour-graph.md): the police and the witnesses (world/life/police.js),
 * the alarm and the onlookers (life.js alarm), the pursuit (police.js), the herds (sim/herds.js), the wolves and the
 * apes (sim/apes.js), the gangs.
 */
import RIOT_RULES from '../files/rules/riot.json' with { type: 'json' };
import { normalizeFlow } from './groupFlow.js';

/** The riot's graph (riot.json's numbers, its phases' labels). */
export function riotFlow(R = RIOT_RULES) {
  const N = R.riot;
  const label = Object.fromEntries(R.phases.map((p) => [p.id, p.label]));
  const chant = { id: 'chant', name: 'They chant (heard by the world)', on: { every: N.chant }, do: [{ noise: 'chant', loud: N.chantLoud }, { emit: 'chant' }] };
  const vandal = (id) => ({ id, name: 'Something smashed, set on fire or looted', on: { every: N.vandal }, do: [{ emit: 'vandalism' }] });
  // (the end: the crowd down to RIOT.dispersed of it, at least RIOT.endAfter s on)
  const over = { all: [{ time: N.endAfter }, { share: 'active', atMost: N.dispersed }] };
  return normalizeFlow({
    version: 1,
    name: 'The city: a riot (world/life/riot.js)',
    preset: 'riot',
    readOnly: true,
    start: 'gathering',
    stages: [
      {
        id: 'gathering',
        name: label.gathering,
        rules: [
          { id: 'gather', name: 'In along the avenue from both ways', on: { start: true }, do: [{ move: 'home' }, { emit: 'riotStarted' }] },
          { id: 'call', name: 'Someone calls the police', on: { after: N.call }, do: [{ call: 'police', msg: 'riot' }] },
          { ...chant, id: 'chant1' },
        ],
      },
      {
        id: 'marching',
        name: label.marching,
        rules: [
          { id: 'march', name: 'Along the avenue at a walk', on: { start: true }, do: [{ follow: 'leader' }] },
          { ...chant, id: 'chant2' },
          vandal('vandal2'),
        ],
      },
      {
        id: 'confront',
        name: label.confront,
        rules: [
          { id: 'halt', name: 'The crowd halts before the line', on: { start: true }, do: [{ hold: true }] },
          { ...chant, id: 'chant3' },
          vandal('vandal3'),
          { id: 'throw', name: 'The bold throw stones and bottles', on: { every: N.throwEvery[0] }, do: [{ emit: 'throw' }] },
        ],
      },
      {
        id: 'dispersed',
        name: label.dispersed,
        rules: [{ id: 'away', name: 'Off down the side streets', on: { start: true }, do: [{ flee: 'threat', to: N.gone }, { emit: 'riotDispersed' }] }],
      },
    ],
    rules: [],
    edges: [
      { id: 'marches', from: 'gathering', to: 'marching', when: { inStage: N.gather }, label: `${N.gather} s gathered` },
      { id: 'line1', from: 'gathering', to: 'confront', when: { event: 'policeLine' }, label: 'the police line formed' },
      { id: 'line2', from: 'marching', to: 'confront', when: { event: 'policeLine' }, label: 'the police line formed' },
      { id: 'over1', from: 'gathering', to: 'dispersed', when: over, label: `few left (${Math.round(N.dispersed * 100)} %)` },
      { id: 'over2', from: 'marching', to: 'dispersed', when: over, label: `few left (${Math.round(N.dispersed * 100)} %)` },
      { id: 'over3', from: 'confront', to: 'dispersed', when: over, label: `few left (${Math.round(N.dispersed * 100)} %)` },
    ],
  });
}

/** The read-only graphs of the city's and the animals' behaviour (stage 1: the riot). */
export const FLOW_PRESETS = {
  riot: { label: 'The city: a riot (gathering → marching → police line → dispersed)', make: () => riotFlow() },
};
