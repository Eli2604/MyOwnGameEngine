/**
 * The city's and the animals' behaviour as group graphs, read from their rules (WP-GROUPFLOW stage 1, WP-GROUPFLOW2
 * stage 2, FEAT-449): shown read-only in the 👥 Groups editor (Behaviour › the graph's preset menu, under City and
 * Animals) so their logic is seen as a graph, watched live where the world runs them (ai/groupFlowWatch.js), and
 * copied into a group to be changed there. Made from the rules files, not drawn by hand: a number changed there shows
 * here. Two of them drive the city (cityFlow): the riot (world/life/riot.js) and the danger and its call
 * (world/life/life.js alarm), by the preset, or by a group's copy set to drive it (setCityFlow).
 *
 *   FLOW_PRESETS: { [id]: { label, cat: 'city' | 'animals', rules (its rules file), machine? (the city's machine it
 *                   can drive), stage3? (what it lacks, in words), make() → flow } }
 *   FLOW_CATS: { city, animals } the menu's headings
 *   riotFlow(R = riot.json)      the riot: gathering → marching (chants, vandalism) → the police line → dispersed; each
 *                                stage's start sets what the crowd does (riot.json phases' flags: march, chant, vandal,
 *                                disperse); its call to the police after RIOT.call s; its links riot.js's own tests
 *   alarmFlow(R = cityAlarm.json) a danger (fire, a blast, gunfire, a riot): those in its reach run (a riot: go in), the
 *                                first calls the fire brigade or the police (by its kind) → help on the way → over
 *   policeFlow(R = police.json)  a crime called in → a patrol car sent → the car chase (a stolen car) or the scene →
 *                                the chase on foot → arrested, the report, or lost
 *   gangsFlow()                  two hostile groups (ai/factions.js): on their turf → a rival seen: the fight → morale
 *                                broken: flight → rallied (ai/groupMorale.js's defaults)
 *   apesFlow(R = apes.json)      a gorilla troop by rank: foraging round the silverback → on to another spot → a man
 *                                near: the alert → the display → flight
 *   wolvesFlow(R = wolfPack.json) a wolf pack, the predator: the den → the howl → roaming → the hunt → at the prey; off
 *                                from a man
 *   herdFlow(R = herds.json)     a herd, the prey (its species' distances, models/animal.js SPECIES): grazing → the
 *                                alert → flight → stopped, looking back
 *   cityFlow(machine) → flow     the graph a city machine runs: a group's copy set to drive it, else its preset's
 *   setCityFlow(machine, flow | null), adoptCityFlows(groups)   a group's copy to drive it (flow.drives = machine)
 *   cityFlowSource(machine)      'copy' | 'preset'
 */
import RIOT_RULES from '../files/rules/riot.json' with { type: 'json' };
import ALARM_RULES from '../files/rules/cityAlarm.json' with { type: 'json' };
import POLICE_RULES from '../files/rules/police.json' with { type: 'json' };
import APE_RULES from '../files/rules/apes.json' with { type: 'json' };
import WOLF_RULES from '../files/rules/wolfPack.json' with { type: 'json' };
import HERD_RULES from '../files/rules/herds.json' with { type: 'json' };
import { normalizeFlow } from './groupFlow.js';
import { normalizeMorale } from './groupMorale.js';
import { SPECIES } from '../models/animal.js';

const labels = (list) => Object.fromEntries(list.map((p) => [p.id, p.label]));
const pct = (v) => `${Math.round(v * 100)} %`;
const start = (id, name, act) => ({ id, name, on: { start: true }, do: Array.isArray(act) ? act : [act] });
/** A stage per entry of a rules file's list (its id, its label), with its rules. */
const stagesOf = (list, rules) => list.map((p) => ({ id: p.id, name: p.label, rules: rules[p.id] ?? [] }));
const edge = (id, from, to, when, label) => ({ id, from, to, when, label });

/* ---------------- the city ---------------- */

/** The riot's graph (riot.json's numbers, its phases' labels and flags). */
export function riotFlow(R = RIOT_RULES) {
  const N = R.riot;
  const label = labels(R.phases);
  const FLAGS = [...new Set(R.phases.flatMap((p) => p.flags ?? []))];
  // (what the crowd does in a phase: every flag set, true or false)
  const does = (id) => {
    const on = R.phases.find((p) => p.id === id)?.flags ?? [];
    return { set: { flags: Object.fromEntries(FLAGS.map((k) => [k, on.includes(k)])) } };
  };
  // (the end: the crowd down to RIOT.dispersed of it, at least RIOT.endAfter s on)
  const over = { all: [{ time: N.endAfter }, { share: 'active', atMost: N.dispersed }] };
  const overLabel = `few left (${pct(N.dispersed)}; ${N.fewest} or fewer)`;
  return normalizeFlow({
    version: 1,
    name: 'The city: a riot (world/life/riot.js)',
    preset: 'riot',
    readOnly: true,
    start: 'gathering',
    stages: stagesOf(R.phases, {
      gathering: [start('gather', `In along the avenue from both ways (${N.size} of them); a chant every ${N.chant} s`, [{ move: 'home' }, does('gathering')])],
      marching: [start('march', `Along the avenue at a walk (${N.march} m/s), chanting; something smashed, burnt or looted every ~${N.vandal} s`, [{ follow: 'leader' }, does('marching')])],
      confront: [start('halt', `Halted before the line; the bold throw stones (every ${N.throwEvery[0]}–${N.throwEvery[1]} s); gas every ${N.gasEvery} s, a snatch every ${N.snatch} s`, [{ hold: true }, does('confront')])],
      dispersed: [start('away', `Off down the side streets (gone ${N.gone} m off): the riot over`, [{ flee: 'threat', to: N.gone }, does('dispersed')])],
    }),
    rules: [{ id: 'call', name: `Someone calls the police (after ${N.call} s): ${N.vans[0]}–${N.vans[1]} vans of riot police`, on: { after: N.call }, do: [{ call: 'police', msg: 'riot' }] }],
    edges: [
      edge('marches', 'gathering', 'marching', { inStage: N.gather }, `${N.gather} s gathered`),
      edge('line1', 'gathering', 'confront', { event: 'policeLine' }, 'the police line formed'),
      edge('line2', 'marching', 'confront', { event: 'policeLine' }, 'the police line formed'),
      edge('over1', 'gathering', 'dispersed', over, overLabel),
      edge('over2', 'marching', 'dispersed', over, overLabel),
      edge('over3', 'confront', 'dispersed', over, overLabel),
    ],
  });
}

/**
 * A danger and the call for help (world/life/life.js alarm; cityAlarm.json): a 'danger' event each time it is seen
 * (its kind a flag: fire, explosion, gunfire, riot; other: a kind its services do not name; noCall: the call already
 * made by another, as a riot's), its rules in every stage: those in reach run (a riot: in off the street), the first
 * calls whom its kind's services name; its stages: the danger → help on the way (a 'called' event) → over ('quiet':
 * nothing seen of it for dangerFor s).
 */
export function alarmFlow(R = ALARM_RULES) {
  const A = R.alarm;
  const reach = Object.entries(A.reach).filter(([k]) => k !== 'other').map(([k, v]) => `${k} ${v} m`).join(', ');
  const services = [];
  for (const list of Object.values(A.services)) for (const s of list) if (!services.includes(s)) services.push(s);
  const who = { fire: 'the fire brigade', police: 'the police' };
  const calls = services.map((s) => {
    const by = Object.entries(A.services).filter(([, l]) => l.includes(s)).map(([k]) => ({ flag: k }));
    return {
      id: `call_${s}`,
      name: `The first of them calls ${who[s] ?? s} (${by.map((b) => b.flag).join(', ')})`,
      on: { event: 'danger' },
      if: { all: [by.length === 1 ? by[0] : { any: by }, { not: { flag: 'noCall' } }] },
      do: [{ call: s, msg: 'help' }],
    };
  });
  const quiet = `nothing seen of it for ${A.dangerFor} s`;
  return normalizeFlow({
    version: 1,
    name: 'The city: a danger, the residents and the call for help (world/life/life.js alarm)',
    preset: 'alarm',
    readOnly: true,
    start: 'danger',
    stages: stagesOf(R.stages, {}),
    rules: [
      { id: 'run', name: `Those within its reach run to safety (${reach}; other ${A.reach.other} m)`, on: { event: 'danger' }, if: { not: { flag: 'riot' } }, do: [{ flee: 'threat', to: A.fieldPad }] },
      { id: 'indoors', name: `A riot: those out of doors go in (home within ${A.homeNear} m, else a shop); within ${A.riotRun} m they run`, on: { event: 'danger' }, if: { flag: 'riot' }, do: [{ move: 'home' }] },
      ...calls,
    ],
    edges: [
      edge('called', 'danger', 'called', { event: 'called' }, 'a call made'),
      edge('quiet1', 'danger', 'over', { flag: 'quiet' }, quiet),
      edge('quiet2', 'called', 'over', { flag: 'quiet' }, quiet),
    ],
  });
}

/** A crime, the call and the police; a stolen car chased (world/life/police.js, ai/commanders/pursuit.js; police.json). */
export function policeFlow(R = POLICE_RULES) {
  const P = R.police, U = R.pursuit;
  return normalizeFlow({
    version: 1,
    name: 'The city: a crime, the call and the police; a stolen car chased (world/life/police.js, ai/commanders/pursuit.js)',
    preset: 'police',
    readOnly: true,
    start: 'crime',
    stages: stagesOf(R.stages, {
      crime: [start('felony', `A felon at work (${pct(P.felons)} of the adults, ${pct(P.crimeOdds)} an hour each)`, { behave: 'layers' })],
      reported: [start('call', 'A witness, the victim or the owner calls', { call: 'police', msg: 'crime' })],
      dispatched: [start('send', `The nearest free patrol car (${P.patrols.day} out by day, ${P.patrols.night} at night), lights and siren`, { move: 'threat', run: true })],
      pursuit: [
        start('close', `Close behind it; replanned every ${U.replan} s, ${U.ahead} m past it`, { attack: 'target' }),
        { id: 'block', name: `A second car's roadblock ahead (there ${U.margin} s before it)`, on: { event: 'roadblock' }, do: [{ order: 'roadblock', n: 1 }] },
        { id: 'pit', name: `The PIT: after ${U.pitAfter} s, within ${U.pitGap} m, both at ${U.pitV[0]}–${U.pitV[1]} m/s for ${U.pitHold} s`, on: { event: 'pit' }, do: [{ emit: 'spun' }] },
      ],
      onScene: [start('question', `One questions the caller (${P.question} s), the other searches round (${P.search} s)`, { order: 'question', n: 1 })],
      footChase: [start('run', `The suspect seen within ${P.sight} m: both run him down (${P.run} m/s); caught within ${P.catchD} m`, { attack: 'target' })],
      arrested: [start('cells', `He gives up (${pct(P.surrender)}) or resists; cuffed, driven to the cells (${P.custody / 3600} h)`, { move: 'home' })],
      closed: [start('report', `Nobody found: the report (${P.report} s), back on patrol`, { behave: 'layers' })],
      lost: [start('back', `Lost: out of sight ${P.lose} s on foot; a car further than ${U.loseD} m for ${U.lose} s, or over ${U.maxT} s`, { behave: 'layers' })],
    }),
    rules: [],
    edges: [
      edge('called', 'crime', 'reported', { event: 'callPolice' }, 'called in'),
      edge('sent', 'reported', 'dispatched', { event: 'dispatch' }, 'a patrol car sent'),
      edge('chase', 'dispatched', 'pursuit', { event: 'pursuit' }, 'the thief still at the wheel'),
      edge('there', 'dispatched', 'onScene', { event: 'policeOnScene' }, 'there'),
      edge('stopped', 'pursuit', 'onScene', { event: 'pursuitEnd' }, `stopped: boxed in (${U.box} m), at the roadblock, the PIT`),
      edge('gone', 'pursuit', 'lost', { event: 'pursuitLost' }, 'got away'),
      edge('seen', 'onScene', 'footChase', { event: 'policeChase' }, `the suspect seen (${P.sight} m)`),
      edge('caught', 'footChase', 'arrested', { event: 'arrest' }, 'caught'),
      edge('caught2', 'onScene', 'arrested', { event: 'arrest' }, 'arrested'),
      edge('report', 'onScene', 'closed', { event: 'report' }, 'the report'),
      edge('report2', 'footChase', 'closed', { event: 'report' }, `lost on foot (${P.lose} s): the report`),
    ],
  });
}

/** Two hostile groups meet (ai/factions.js: hostile; the squads' own fight, ai/enemies.js; their morale, ai/groupMorale.js). */
export function gangsFlow() {
  const M = normalizeMorale({});
  return normalizeFlow({
    version: 1,
    name: 'The city: rival gangs meet (ai/factions.js, ai/enemies.js, ai/groupMorale.js)',
    preset: 'gangs',
    readOnly: true,
    start: 'turf',
    stages: [
      {
        id: 'turf',
        name: 'On their own turf',
        rules: [
          start('own', 'Their own patrol, guard or hang-out (the group\'s behaviour)', { behave: 'layers' }),
          { id: 'shot', name: 'A shot heard: towards it', on: { heard: 'shot' }, do: [{ move: 'target', run: true }] },
        ],
      },
      { id: 'fight', name: 'The fight', rules: [start('engage', 'At them; their own side called', [{ attack: 'threat' }, { call: '*', msg: 'rivals' }])] },
      { id: 'flight', name: 'Broken: flight', rules: [start('run', 'Away from them, to their rally point', { flee: 'threat' })] },
      { id: 'rally', name: 'Rallied', rules: [start('regroup', 'Back together at home', { move: 'home' })] },
    ],
    rules: [],
    edges: [
      edge('meet', 'turf', 'fight', { seen: 'threat' }, 'a rival in sight (factions.json: hostile)'),
      edge('broken', 'fight', 'flight', { flag: 'broken' }, `morale under ${pct(M.breakAt)}`),
      edge('won', 'fight', 'turf', { not: { seen: 'threat' } }, 'no rival in sight'),
      edge('rallied', 'flight', 'rally', { flag: 'rallied' }, `morale back over ${pct(M.rallyAt)}`),
      edge('again', 'rally', 'fight', { seen: 'threat' }, 'a rival in sight'),
      edge('home', 'rally', 'turf', { not: { seen: 'threat' } }, 'no rival in sight: quiet again'),
    ],
  });
}

/* ---------------- the animals ---------------- */

/** A gorilla troop by rank (sim/apes.js; apes.json): the silverback leads, the others keep their places round him. */
export function apesFlow(R = APE_RULES) {
  const A = R.ape;
  return normalizeFlow({
    version: 1,
    name: 'Animals: a troop of apes and its silverback (sim/apes.js)',
    preset: 'apes',
    readOnly: true,
    start: 'forage',
    stages: stagesOf(R.modes, {
      forage: [start('feed', `The silverback feeds (${A.forage[0]}–${A.forage[0] + A.forage[1]} s); by rank round him, each within ${A.follow} m of its place`, [{ formation: 'circle' }, { hold: true }])],
      travel: [start('lead', `He leads on to another spot (at most ${A.travelFor} s); the troop follows`, { follow: 'leader' })],
      alarm: [start('watch', 'He rises and looks; between the man and the troop; the troop draws in behind him', [{ formation: 'wedge' }, { hold: true }])],
      display: [start('bluff', `Hoots, beats his chest, throws; charges and stops short (${A.stopShort} m), goes back`, [{ attack: 'threat' }, { noise: 'scream' }])],
      flee: [start('run', 'The females and the young first, the silverback last and between', [{ flee: 'threat' }, { noise: 'scream' }])],
    }),
    rules: [
      { id: 'bang', name: `A shot or a blast (${A.frightDb} dB within ${A.frightReach} m)`, on: { heard: 'shot', range: A.frightReach }, do: [{ stage: 'flee' }] },
      { id: 'fire', name: `Fire within ${A.fireAt} m`, on: { seen: 'fire', range: A.fireAt }, do: [{ stage: 'flee' }] },
    ],
    edges: [
      edge('moveOn', 'forage', 'travel', { inStage: A.forage[0] }, `fed (${A.forage[0]}–${A.forage[0] + A.forage[1]} s)`),
      edge('arrived', 'travel', 'forage', { inStage: A.travelFor }, `there (at most ${A.travelFor} s)`),
      edge('man1', 'forage', 'alarm', { seen: 'person', range: A.alertAt }, `a man within ${A.alertAt} m`),
      edge('man2', 'travel', 'alarm', { seen: 'person', range: A.alertAt }, `a man within ${A.alertAt} m`),
      edge('near', 'alarm', 'display', { seen: 'person', range: A.displayAt }, `within ${A.displayAt} m, or coming on`),
      edge('back', 'display', 'alarm', { inStage: A.alarmHold }, 'back to his troop'),
      edge('calm1', 'alarm', 'forage', { all: [{ not: { seen: 'person', range: A.alertAt } }, { inStage: A.alarmHold }] }, `gone (${A.alarmHold} s)`),
      edge('calm2', 'flee', 'forage', { inStage: A.calm }, `calm (${A.calm} s)`),
    ],
  });
}

/** A wolf pack hunting the hoofed (sim/animalLife.js wildDogStep; wolfPack.json): the predator. */
export function wolvesFlow(R = WOLF_RULES) {
  const W = R.wolves;
  return normalizeFlow({
    version: 1,
    name: 'Animals: a wolf pack, the predator (sim/animalLife.js)',
    preset: 'wolves',
    readOnly: true,
    start: 'den',
    stages: stagesOf(R.stages, {
      den: [start('lie', 'Curled round the den, asleep', [{ move: 'home' }, { hold: true }])],
      howl: [start('howl', `The leader starts, the others join in (every ${W.howlEvery[0]}–${W.howlEvery[0] + W.howlEvery[1]} s)`, { noise: 'scream', loud: 100 })],
      roam: [start('file', `In file behind the leader (${W.file} m apart), a trot, within ${W.roam * W.range} m of the den`, [{ formation: 'column', spacing: W.file }, { follow: 'leader' }])],
      hunt: [start('chase', `The nearest hoofed beast within ${W.preyReach * W.range} m; all at a gallop within ${W.gallopAt} m`, { attack: 'target' })],
      kill: [start('bite', `Biting (within ${W.bite} m); pulled down after ${W.pullDown} s`, { attack: 'target' })],
      off: [start('away', `Off from him, ${W.fear} s`, { flee: 'threat' })],
    }),
    rules: [{ id: 'man', name: `A man within ${W.shy} m (asleep: ${W.shy * W.sleepyShy} m)`, on: { seen: 'person', range: W.shy }, do: [{ stage: 'off' }] }],
    edges: [
      edge('dusk', 'den', 'howl', { flag: 'dusk' }, 'dusk: up'),
      edge('roam', 'howl', 'roam', { flag: 'howled' }, 'the howl done'),
      edge('hunt', 'roam', 'hunt', { flag: 'hunting' }, `their hunting hours (over ${W.hunt})`),
      edge('at', 'hunt', 'kill', { flag: 'atPrey' }, `at it (${W.bite} m)`),
      edge('down', 'kill', 'roam', { inStage: W.pullDown }, `pulled down (${W.pullDown} s)`),
      edge('rest', 'roam', 'den', { flag: 'resting' }, `day: resting (under ${W.rest})`),
      edge('calm', 'off', 'roam', { inStage: W.fear }, `${W.fear} s on`),
    ],
  });
}

/** A herd, the prey (sim/herds.js; herds.json, its species' distances models/animal.js SPECIES). */
export function herdFlow(R = HERD_RULES, species = R.preset) {
  const H = R.herd;
  const S = SPECIES[species] ?? SPECIES.deer;
  return normalizeFlow({
    version: 1,
    name: `Animals: a herd in flight, the prey (sim/herds.js; ${S.label})`,
    preset: 'herd',
    readOnly: true,
    start: 'graze',
    stages: stagesOf(R.stages, {
      graze: [start('graze', `Head down, a step at a time, within ${S.herdR} m of the others`, [{ formation: 'herd' }, { behave: 'layers' }])],
      alert: [start('look', `Heads up, that way (${H.alertHold} s; the others ${H.herdLook} s)`, { hold: true })],
      flight: [start('run', `Together, away; the others a beat later (${H.beat} s + 1 s each ${H.spread} m, within ${H.reach} m)`, { flee: 'threat', to: S.fleeTo })],
      lookBack: [start('stop', 'Stopped, turned, heads up', { hold: true })],
    }),
    rules: [
      { id: 'bang', name: 'A shot or a blast', on: { heard: 'shot' }, do: [{ stage: 'flight' }] },
      { id: 'wolves', name: `A hunting wolf pack within ${S.fleeAt} × ${WOLF_RULES.wolves.preyFlees} m`, on: { told: 'wolves' }, do: [{ stage: 'flight' }] },
    ],
    edges: [
      edge('seen', 'graze', 'alert', { seen: 'person', range: S.alertAt }, `a man within ${S.alertAt} m`),
      edge('close', 'alert', 'flight', { seen: 'person', range: S.fleeAt }, `within ${S.fleeAt} m`),
      edge('close2', 'graze', 'flight', { seen: 'person', range: S.fleeAt }, `within ${S.fleeAt} m`),
      edge('calm1', 'alert', 'graze', { inStage: H.alertHold }, `${H.alertHold} s`),
      edge('far', 'flight', 'lookBack', { not: { seen: 'person', range: S.fleeTo } }, `${S.fleeTo} m off`),
      edge('calm2', 'lookBack', 'graze', { inStage: S.calm }, `calm (${S.calm} s)`),
    ],
  });
}

/* ---------------- the menu ---------------- */

export const FLOW_CATS = { city: 'City', animals: 'Animals' };

/** The read-only graphs of the city's and the animals' behaviour. */
export const FLOW_PRESETS = {
  riot: { label: 'A riot (gathering → marching → police line → dispersed)', cat: 'city', rules: 'src/files/rules/riot.json', machine: 'riot', make: () => riotFlow(), stage3: 'its own stages for fire and for vandalism, the police on site before their line, the intervention as stages' },
  alarm: { label: 'A danger: they run, someone calls for help', cat: 'city', rules: 'src/files/rules/cityAlarm.json', machine: 'alarm', make: () => alarmFlow(), stage3: 'onlookers who gather and watch; a crash, a fall, a threat as dangers; the ambulance' },
  police: { label: 'A crime, the police and a car chase', cat: 'city', rules: 'src/files/rules/police.json', make: () => policeFlow(), stage3: 'a speeder seen by a patrol and chased (only a stolen car is chased now); run by the graph' },
  gangs: { label: 'Rival gangs meet: the fight', cat: 'city', rules: 'src/files/rules/factions.json', make: () => gangsFlow(), stage3: 'gangs of the city\'s own (now: any two hostile groups); run by the graph' },
  apes: { label: 'Apes: the troop and its silverback (rank, display)', cat: 'animals', rules: 'src/files/rules/apes.json', make: () => apesFlow(), stage3: 'apes among each other (a challenge for the rank); run by the graph (stage 4)' },
  wolves: { label: 'Wolves: the pack hunts (predator)', cat: 'animals', rules: 'src/files/rules/wolfPack.json', make: () => wolvesFlow(), stage3: 'other predators (big cats, the fox) as graphs; run by the graph (stage 4)' },
  herd: { label: 'A herd in flight (prey)', cat: 'animals', rules: 'src/files/rules/herds.json', make: () => herdFlow(), stage3: 'species against species beyond wolves and the hoofed; run by the graph (stage 4)' },
};

/* ---------------- the graphs the city runs ---------------- */

const CITY = new Map();
/** The city's machines a graph drives (world/life/riot.js, life.js alarm): their presets. */
export const CITY_MACHINES = Object.keys(FLOW_PRESETS).filter((k) => FLOW_PRESETS[k].machine);

/** The graph the city's machine runs: a group's copy set to drive it, else its preset's. */
export function cityFlow(machine) {
  return CITY.get(machine) ?? FLOW_PRESETS[machine]?.make() ?? null;
}
/** A group's copy to drive the city's machine (its riots, its dangers from now on); null: the preset's again. */
export function setCityFlow(machine, flow) {
  if (!CITY_MACHINES.includes(machine)) return false;
  const F = flow ? normalizeFlow(flow) : null;
  if (F) CITY.set(machine, F);
  else CITY.delete(machine);
  return true;
}
/** The copies the groups set to drive the city (behaviour.graph.drives), the first of each; the others' presets again. */
export function adoptCityFlows(groups = []) {
  for (const m of CITY_MACHINES) {
    const G = groups.find((g) => g?.behaviour?.graph?.drives === m);
    setCityFlow(m, G ? G.behaviour.graph : null);
  }
}
/** Who drives the city's machine: 'copy' (a group's) or 'preset'. */
export const cityFlowSource = (machine) => (CITY.has(machine) ? 'copy' : 'preset');
