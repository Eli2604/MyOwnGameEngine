/**
 * The city's and the animals' behaviour as group graphs, read from their rules (WP-GROUPFLOW stage 1, WP-GROUPFLOW2
 * stage 2, FEAT-449): shown read-only in the 👥 Groups editor (Behaviour › the graph's preset menu, under City and
 * Animals) so their logic is seen as a graph, watched live where the world runs them (ai/groupFlowWatch.js), and
 * copied into a group to be changed there. Made from the rules files, not drawn by hand: a number changed there shows
 * here. Four of them drive their machines (cityFlow): the riot (world/life/riot.js), the danger and its call
 * (world/life/life.js alarm), the police (world/life/police.js) and the apes' troops (sim/apes.js), by the preset, or by
 * a group's copy set to drive it (setCityFlow).
 *
 *   FLOW_PRESETS: { [id]: { label, cat: 'city' | 'animals', rules (its rules file), machine? (the city's machine it
 *                   drives), runs? (what it runs, in words), why? (why it is not run from its graph), stage3? (what it
 *                   lacks, in words), make() → flow } }
 *   FLOW_CATS: { city, animals } the menu's headings
 *   riotFlow(R = riot.json)      the riot: gathering → marching (chants) → the rampage (windows smashed, shops looted) →
 *                                the fire-setting (cars, bins alight) → the police line → dispersed (WP-GROUPFLOW6: the
 *                                vandalism and the fires stages of their own); each stage's start sets what the crowd does
 *                                (riot.json phases' flags: march, chant, vandal, burn, disperse); its call to the police
 *                                after RIOT.call s; its links riot.js's own tests
 *   alarmFlow(R = cityAlarm.json) a danger (fire, a blast, gunfire, a riot, someone hurt, a crash, a fall): those in its
 *                                reach run (a riot: go in), the first calls the fire brigade, the police or an ambulance
 *                                (by its kind) → help on the way → the hurt taken away (WP-GROUPFLOW6) → over
 *   policeFlow(R = police.json)  a crime called in → a patrol car sent → the car chase (a stolen car; a speeder seen by
 *                                a patrol; its roadblock and its PIT the pursuit stage's choices, WP-GROUPFLOW6) or the
 *                                scene → the chase on foot → arrested, the report (a ticket), or lost
 *   gangsFlow()                  two hostile groups (ai/factions.js): on their turf → a rival seen: the fight → morale
 *                                broken: flight → rallied (ai/groupMorale.js's defaults)
 *   apesFlow(R = apes.json)      a gorilla troop by rank: foraging round the silverback → on to another spot → a man
 *                                near: the alert → the display → flight
 *   wolvesFlow(R = wolfPack.json) a wolf pack, the predator: the den → the howl → roaming → the hunt → at the prey; off
 *                                from a man
 *   herdFlow(R = herds.json)     a herd, the prey (its species' distances, library/models/animal.json SPECIES): grazing → the
 *                                alert → flight → stopped, looking back
 *   cityFlow(machine) → flow     the graph a city machine runs: a group's copy set to drive it, else its preset's
 *   setCityFlow(machine, flow | null), adoptCityFlows(groups)   a group's copy to drive it (flow.drives = machine)
 *   cityFlowSource(machine)      'copy' | 'scene' | 'preset'
 *   machineRun(machine, seed, now, own?) → a run of the graph driving it (WP-GROUPFLOW3: a crime's, a troop's), stepped
 *                                once; own: a group's graph of its own for this one (WP-GROUPFLOW5: an ape group's troop);
 *                                the sim reaches it through sim/flowHost.js (set when this loads)
 * WP-GROUPFLOW5 (stage 5): the scenes' groups run their graphs in Play (sim/groupFlows.js):
 *   playFlowOf(G) → flow | null  what a placed group runs in Play: its graph (flow.play false: none; flow.uses: the
 *                                preset's, made again from its rules file); shapedLike(flow, 'apes'): an ape group's copy
 *                                of the apes graph, run as its troop's machine (sim/apes.js) rather than by the group host
 *   drivesFlowOf(G) → { machine, flow } | null   a group's copy set to drive the city (saved in the scene)
 *   setSceneFlows({ machine: flow })   the copies set to drive the city saved in the scene now playing (its groups'
 *                                behaviour.graph.drives): they drive it in a game run without the editor; the editor's
 *                                (setCityFlow) go first
 * WP-GROUPFLOW3: the police and the apes run from their graphs too (police.json, apes.json driver): their links the
 * code's moments, the choices the graph's (ai/groupFlow.js flowGate), the outcomes told (flowTell); the gangs, the
 * wolves and the herds stay their code's (FLOW_PRESETS[id].why).
 * WP-GROUPGRAPH1 (FEAT-448): the squad drills of src/files/rules/groupDrills.json under Squad drills (cat 'squad', drill:
 *   true): read-only like the others, each with its arena (P.arena() → the arena it is played in: the stage shows and
 *   plays it with the drill; ⧉ Copy into this group takes it too when the group has none of its own).
 *   drillFlow(id) → flow, drillArena(id) → arena
 */
import RIOT_RULES from '../files/rules/riot.json' with { type: 'json' };
import ALARM_RULES from '../files/rules/cityAlarm.json' with { type: 'json' };
import POLICE_RULES from '../files/rules/police.json' with { type: 'json' };
import APE_RULES from '../files/rules/apes.json' with { type: 'json' };
import WOLF_RULES from '../files/rules/wolfPack.json' with { type: 'json' };
import HERD_RULES from '../files/rules/herds.json' with { type: 'json' };
import DRILL_RULES from '../files/rules/groupDrills.json' with { type: 'json' };
import { normalizeArena } from './groupArena.js';
import { normalizeFlow, newFlowRun, stepFlow, stepFlowSettled, flowGate, flowTell, flowChoose } from './groupFlow.js';
import { setFlowHost } from '../sim/flowHost.js';
import { normalizeMorale } from './groupMorale.js';
import { SPECIES } from '../files/creatures.js';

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
      marching: [start('march', `Along the avenue at a walk (${N.march} m/s), chanting (a chant every ${N.chant} s)`, [{ follow: 'leader' }, does('marching')])],
      rampage: [start('smash', `On along the avenue: a shop's window smashed or a smashed shop looted every ~${N.vandal} s`, [{ follow: 'leader' }, does('rampage')])],
      fires: [start('burn', `Parked cars and bins set alight (the world's fire; the fire brigade called), still smashing and looting, every ~${N.vandal} s`, [{ follow: 'leader' }, does('fires')])],
      confront: [start('halt', `Halted before the line; the bold throw stones (every ${N.throwEvery[0]}–${N.throwEvery[1]} s); gas every ${N.gasEvery} s, a snatch every ${N.snatch} s`, [{ hold: true }, does('confront')])],
      dispersed: [start('away', `Off down the side streets (gone ${N.gone} m off): the riot over`, [{ flee: 'threat', to: N.gone }, does('dispersed')])],
    }),
    rules: [{ id: 'call', name: `Someone calls the police (after ${N.call} s): ${N.vans[0]}–${N.vans[1]} vans of riot police`, on: { after: N.call }, do: [{ call: 'police', msg: 'riot' }] }],
    edges: [
      edge('marches', 'gathering', 'marching', { inStage: N.gather }, `${N.gather} s gathered`),
      edge('line1', 'gathering', 'confront', { event: 'policeLine' }, 'the police line formed'),
      edge('line2', 'marching', 'confront', { event: 'policeLine' }, 'the police line formed'),
      edge('rampage', 'marching', 'rampage', { inStage: N.rampageAfter }, `${N.rampageAfter} s marched: the rampage`),
      edge('fires', 'rampage', 'fires', { inStage: N.firesAfter }, `${N.firesAfter} s of it: fires set`),
      edge('line3', 'rampage', 'confront', { event: 'policeLine' }, 'the police line formed'),
      edge('line4', 'fires', 'confront', { event: 'policeLine' }, 'the police line formed'),
      edge('over1', 'gathering', 'dispersed', over, overLabel),
      edge('over2', 'marching', 'dispersed', over, overLabel),
      edge('over3', 'confront', 'dispersed', over, overLabel),
      edge('over4', 'rampage', 'dispersed', over, overLabel),
      edge('over5', 'fires', 'dispersed', over, overLabel),
    ],
  });
}

/**
 * A danger and the call for help (world/life/life.js alarm; cityAlarm.json): a 'danger' event each time it is seen
 * (its kind a flag: fire, explosion, gunfire, riot, hurt, crash, fall; other: a kind its services do not name; noCall:
 * the call already made by another, as a riot's), its rules in every stage: those in reach run (a riot: in off the
 * street; the hurt, a crash, a fall: nobody runs), onlookers a little further off stop and watch (WP-GROUPFLOW3: an order
 * 'watch'), the first calls whom its kind's services name (the fire brigade, the police, an ambulance); its stages: the
 * danger → help on the way (a 'called' event) → the hurt taken away (WP-GROUPFLOW6: a 'loaded' event, the ambulance's
 * crew has him aboard: world/life/ambulance.js) → over ('quiet': nothing seen of it for dangerFor s).
 */
export function alarmFlow(R = ALARM_RULES) {
  const A = R.alarm;
  const stay = A.stay ?? [];
  const O = A.onlookers;
  const reach = Object.entries(A.reach).filter(([k]) => k !== 'other').map(([k, v]) => `${k} ${v} m`).join(', ');
  const services = [];
  for (const list of Object.values(A.services)) for (const s of list) if (!services.includes(s)) services.push(s);
  const who = { fire: 'the fire brigade', police: 'the police', ambulance: 'an ambulance' };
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
    stages: stagesOf(R.stages, R.stages.some((s) => s.id === 'taken') ? { taken: [start('hospital', `Carried on the stretcher to the ambulance and loaded (first aid ${A.ambulance?.treat?.[0] ?? '?'} s or more); off to the hospital${A.ambulance?.player ? `; you, badly hurt: carried on it and treated at the ambulance (${A.ambulance.player.treat[0]} s or more), no hospital` : ''} (an order: the alarm's residents do nothing of it)`, { order: 'hospital', role: 'crew' })] } : {}),
    rules: [
      { id: 'run', name: `Those within its reach run to safety (${reach}; other ${A.reach.other} m; not from ${['riot', ...stay].join(', ')})`, on: { event: 'danger' }, if: { not: { any: ['riot', ...stay].map((k) => ({ flag: k })) } }, do: [{ flee: 'threat', to: A.fieldPad }] },
      // (FEAT-471: they gather in a loose ring round it, facing it, and drift off: cityAlarm.json onlookers.ring; a name is 60 characters at most)
      { id: 'watch', name: `Onlookers (${pct(O.share)}, to ${O.beyond} m past) gather round it`, on: { event: 'danger' }, if: O.kinds.length === 1 ? { flag: O.kinds[0] } : { any: O.kinds.map((k) => ({ flag: k })) }, do: [{ order: 'watch', role: 'onlookers' }] },
      { id: 'indoors', name: `A riot: those out of doors go in (home within ${A.homeNear} m, else a shop); within ${A.riotRun} m they run`, on: { event: 'danger' }, if: { flag: 'riot' }, do: [{ move: 'home' }] },
      ...calls,
    ],
    edges: [
      edge('called', 'danger', 'called', { event: 'called' }, 'a call made'),
      edge('quiet1', 'danger', 'over', { flag: 'quiet' }, quiet),
      edge('quiet2', 'called', 'over', { flag: 'quiet' }, quiet),
      ...(R.stages.some((s) => s.id === 'taken') ? [edge('loaded', 'called', 'taken', { event: 'loaded' }, 'the hurt aboard the ambulance'), edge('quiet3', 'taken', 'over', { flag: 'quiet' }, quiet)] : []),
    ],
  });
}

/**
 * A crime, the call and the police; a stolen car or a speeder chased (world/life/police.js, ai/commanders/pursuit.js;
 * police.json). Its links are the code's moments (WP-GROUPFLOW3): the choices (called in, a car sent, the car chase, the
 * chase on foot, a speeder seen) are the graph's to take when police.json `driver` is 'graph' (police.js crimeTo:
 * a choice it takes no link for is not taken); the outcomes (there, stopped, lost, caught, the report) are told to it.
 * WP-GROUPFLOW6: the chase's roadblock and its PIT are choices within the pursuit stage (its rules block and pit, an
 * order each: police.js crimeChoice, ai/groupFlow.js flowChoose): a copy without them has no roadblock, no PIT.
 */
export function policeFlow(R = POLICE_RULES) {
  const P = R.police, U = R.pursuit, V = R.speeder;
  const caught = `caught (${pct(P.surrender)} give up, the others resist)`;
  return normalizeFlow({
    version: 1,
    name: 'The city: a crime, the call and the police; a car chase (world/life/police.js, ai/commanders/pursuit.js)',
    preset: 'police',
    readOnly: true,
    start: 'crime',
    stages: stagesOf(R.stages, {
      crime: [start('felony', `A felon at work (${pct(P.felons)} of the adults, ${pct(P.crimeOdds)} an hour each); a car now and then too fast (${V.vf} × the limit)`, { behave: 'layers' })],
      reported: [start('call', 'A witness, the victim or the owner calls', { call: 'police', msg: 'crime' })],
      dispatched: [start('send', `The nearest free patrol car (${P.patrols.day} out by day, ${P.patrols.night} at night), lights and siren`, { move: 'threat', run: true })],
      pursuit: [
        start('close', `Close behind it; replanned every ${U.replan} s, ${U.ahead} m past it (a speeder: ${pct(V.flee)} flee, the others pull over${V.player ? `; you: pull over within ${V.player.pullOverIn} s or you flee` : ''})`, { attack: 'target' }),
        { id: 'block', name: `A second free patrol car across the road ahead on the fleeing car's route (there ${U.margin} s before it; planned again further on if he gets past first); stopped at it within ${U.block} m`, on: { event: 'roadblock' }, do: [{ order: 'roadblock', n: 1 }] },
        { id: 'pit', name: `The PIT: after ${U.pitAfter} s, within ${U.pitGap} m behind on a straight, both at ${U.pitV[0]}–${U.pitV[1]} m/s for ${U.pitHold} s: its rear quarter nudged, spun out (${U.pitKick?.yaw ?? 2.4} rad/s under the car dynamics)`, on: { event: 'pit' }, do: [{ order: 'pit', n: 1 }] },
      ],
      onScene: [start('question', `One questions the caller (${P.question} s), the other searches round (${P.search} s); a speeder: the ticket (${P.report} s)${V.player ? `; you: the ticket at your window, a fine (€${V.player.fine}; €${V.player.fineFled} after a chase)` : ''}`, { order: 'question', n: 1 })],
      footChase: [start('run', `The suspect seen within ${P.sight} m: both run him down (${P.run} m/s); caught within ${P.catchD} m`, { attack: 'target' })],
      arrested: [start('cells', `He gives up (${pct(P.surrender)}) or resists; cuffed, driven to the cells (${P.custody / 3600} h)`, { move: 'home' })],
      closed: [start('report', `The report (${P.report} s), back on patrol`, { behave: 'layers' })],
      lost: [start('back', `Lost: out of sight ${P.lose} s on foot; a car further than ${U.loseD} m for ${U.lose} s, or over ${U.maxT} s`, { behave: 'layers' })],
    }),
    rules: [],
    edges: [
      edge('called', 'crime', 'reported', { event: 'callPolice' }, 'called in'),
      edge('speeder', 'crime', 'pursuit', { event: 'speeder' }, `a patrol sees a car over ${V.over} × the limit (within ${V.sight} m); yours too`),
      edge('sent', 'reported', 'dispatched', { event: 'dispatch' }, 'a patrol car sent'),
      edge('chase', 'reported', 'pursuit', { event: 'pursuit' }, 'the thief still at the wheel: after the car'),
      edge('chase2', 'dispatched', 'pursuit', { event: 'pursuit' }, 'the thief still at the wheel'),
      edge('there', 'dispatched', 'onScene', { event: 'policeOnScene' }, 'there'),
      edge('stopped', 'pursuit', 'onScene', { event: 'policeOnScene' }, `stopped: boxed in (${U.box} m), at the roadblock, the PIT, pulled over`),
      edge('gone', 'pursuit', 'lost', { event: 'pursuitLost' }, 'got away'),
      edge('drivesOff', 'onScene', 'pursuit', { event: 'pursuit' }, `you drive off from the stop (over ${V.player?.driveOff ?? '?'} m/s): after you again`),
      edge('seen', 'onScene', 'footChase', { event: 'policeChase' }, `the suspect seen (${P.sight} m)`),
      edge('seen2', 'lost', 'footChase', { event: 'policeChase' }, 'seen again'),
      edge('seen3', 'closed', 'footChase', { event: 'policeChase' }, 'seen after all'),
      edge('lostFoot', 'footChase', 'lost', { event: 'lostOnFoot' }, `out of sight ${P.lose} s`),
      edge('caught', 'footChase', 'arrested', { event: 'arrest' }, caught),
      edge('caught2', 'onScene', 'arrested', { event: 'arrest' }, 'arrested'),
      edge('caught3', 'lost', 'arrested', { event: 'arrest' }, caught),
      edge('caught4', 'closed', 'arrested', { event: 'arrest' }, caught),
      edge('report', 'onScene', 'closed', { event: 'report' }, 'the report (nobody found; a speeder\'s ticket)'),
      edge('report2', 'footChase', 'closed', { event: 'report' }, 'nobody caught: the report'),
      edge('report3', 'lost', 'closed', { event: 'report' }, `lost on foot (${P.lose} s): the report`),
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

/**
 * A gorilla troop by rank (sim/apes.js; apes.json): the silverback leads, the others keep their places round him. Its
 * links are the troop's moments (WP-GROUPFLOW3): the choices (to flee, to go on the alert, to move on, to display) are
 * the graph's when apes.json `driver` is 'graph' (sim/apes.js troopTo); the ends (calm, the man gone, there, the
 * display done) are told to it.
 */
export function apesFlow(R = APE_RULES) {
  const A = R.ape;
  const fed = `fed (${A.forage[0]}–${A.forage[0] + A.forage[1]} s): on to another spot`;
  const man = `a man within ${A.alertAt} m`;
  const gone = `gone (${A.alarmHold} s)`;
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
      { id: 'fright', name: `A shot or a blast (${A.frightDb} dB within ${A.frightReach} m), fire within ${A.fireAt} m, or a man within ${A.displayAt} m with the silverback down: flight`, on: { event: 'fright' }, do: [{ stage: 'flee' }] },
    ],
    edges: [
      edge('moveOn', 'forage', 'travel', { event: 'moveOn' }, fed),
      edge('arrived', 'travel', 'forage', { event: 'arrived' }, `there (at most ${A.travelFor} s)`),
      edge('man1', 'forage', 'alarm', { event: 'man' }, man),
      edge('man2', 'travel', 'alarm', { event: 'man' }, man),
      edge('near', 'alarm', 'display', { event: 'display' }, `within ${A.displayAt} m, or coming on`),
      edge('back', 'display', 'alarm', { event: 'displayed' }, 'back to his troop'),
      edge('calm1', 'alarm', 'forage', { event: 'gone' }, gone),
      edge('calm1b', 'display', 'forage', { event: 'gone' }, gone),
      edge('calm2', 'flee', 'forage', { event: 'calm' }, `calm (${A.calm} s)`),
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

/** A herd, the prey (sim/herds.js; herds.json, its species' distances library/models/animal.json SPECIES). */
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

/* ---------------- the squad drills (WP-GROUPGRAPH1) ---------------- */

/** A drill of groupDrills.json as a read-only graph. */
export function drillFlow(id, R = DRILL_RULES) {
  const D = R.drills?.[id];
  return D ? normalizeFlow({ ...JSON.parse(JSON.stringify(D.flow)), readOnly: true, preset: id }) : null;
}
/** The arena a drill is played in (a copy). */
export const drillArena = (id, R = DRILL_RULES) => normalizeArena(R.drills?.[id]?.arena);

/* ---------------- the menu ---------------- */

export const FLOW_CATS = { city: 'City', animals: 'Animals', squad: 'Squad drills' };

/** The read-only graphs of the city's and the animals' behaviour. */
export const FLOW_PRESETS = {
  riot: { label: 'A riot (gathering → marching → police line → dispersed)', cat: 'city', rules: 'src/files/rules/riot.json', machine: 'riot', runs: 'riots', make: () => riotFlow(), stage3: 'the police on site before their line, the intervention as stages (its fire-setting and vandalism stages of their own since WP-GROUPFLOW6)' },
  alarm: { label: 'A danger: they run or watch, someone calls for help', cat: 'city', rules: 'src/files/rules/cityAlarm.json', machine: 'alarm', runs: 'dangers', make: () => alarmFlow(), stage3: 'a threat as a danger of its own (a crash, a fall and someone hurt are, and the ambulance takes the hurt away, since WP-GROUPFLOW6)' },
  police: { label: 'A crime, the police and a car chase; a speeder chased', cat: 'city', rules: 'src/files/rules/police.json', machine: 'police', runs: 'crimes and chases', make: () => policeFlow(), stage3: 'a helicopter overhead, spikes on the road (the roadblock and the PIT the graph\'s choices since WP-GROUPFLOW6)' },
  gangs: { label: 'Rival gangs meet: the fight', cat: 'city', rules: 'src/files/rules/factions.json', make: () => gangsFlow(), why: 'the gangs have no machine of their own to run: each man\'s state (engage, flee, patrol) is the squad AI\'s (ai/enemies.js), chosen man by man in several places; the graph reads the group from them', stage3: 'gangs of the city\'s own (now: any two hostile groups)' },
  apes: { label: 'Apes: the troop and its silverback (rank, display)', cat: 'animals', rules: 'src/files/rules/apes.json', machine: 'apes', runs: 'ape troops', make: () => apesFlow(), stage3: 'apes among each other (a challenge for the rank, grooming: stage 4)' },
  wolves: { label: 'Wolves: the pack hunts (predator)', cat: 'animals', rules: 'src/files/rules/wolfPack.json', make: () => wolvesFlow(), why: 'the pack has no state of its own: each wolf picks each turn by its priorities (a man near, asleep, the howl, the hunt, rest, roam: sim/animalLife.js wildDogStep), wolves of one pack in different moments; the graph\'s stage is read from them', stage3: 'other predators (big cats, the fox) as graphs (stage 4)' },
  herd: { label: 'A herd in flight (prey)', cat: 'animals', rules: 'src/files/rules/herds.json', make: () => herdFlow(), why: 'each beast is afraid or on the alert on its own (sight, smell, a bang, fire, a wound, a hunting pack; the alarm reaching the others a beat later by distance: sim/herds.js herdThink, sim/animals.js scare); the graph\'s stage is read from them', stage3: 'species against species beyond wolves and the hoofed (stage 4)' },
  // (WP-GROUPGRAPH1: the squad drills, each with its arena)
  ...Object.fromEntries(Object.entries(DRILL_RULES.drills).map(([id, D]) => [id, { label: D.label, cat: 'squad', rules: 'src/files/rules/groupDrills.json', drill: true, make: () => drillFlow(id), arena: () => drillArena(id) }])),
};

/* ---------------- the graphs the city runs ---------------- */

const CITY = new Map();
/** The city's and the animals' machines a graph drives (world/life/riot.js, life.js alarm, police.js, sim/apes.js): their presets. */
export const CITY_MACHINES = Object.keys(FLOW_PRESETS).filter((k) => FLOW_PRESETS[k].machine);

const SCENE = new Map();
/** The graph the city's machine runs: a group's copy set to drive it (the editor's, else the scene's), else its preset's. */
export function cityFlow(machine) {
  return CITY.get(machine) ?? SCENE.get(machine) ?? FLOW_PRESETS[machine]?.make() ?? null;
}
/** The scene now playing: its groups' copies set to drive the city (WP-GROUPFLOW5; sim/groupFlows.js when it is built); {}: none. */
export function setSceneFlows(map = {}) {
  SCENE.clear();
  for (const [m, f] of Object.entries(map ?? {})) {
    const F = CITY_MACHINES.includes(m) ? normalizeFlow(f) : null;
    if (F) SCENE.set(m, F);
  }
  return SCENE.size;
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
export const cityFlowSource = (machine) => (CITY.has(machine) ? 'copy' : SCENE.has(machine) ? 'scene' : 'preset');

/**
 * A run of the graph that drives `machine` (WP-GROUPFLOW3: a crime's, an ape troop's), started at `now` on its own clock
 * (F.clock) and stepped once, so its start stage's rules have run and its links can be taken from the next moment on;
 * strict (its times crossed, not reached, as the code's).
 */
export function machineRun(machine, seed = 1, now = 0, own = null) {
  const F = newFlowRun(normalizeFlow(own) ?? cityFlow(machine), { seed, strict: true });
  F.clock = now;
  stepFlowSettled(F, 0, {});
  return F;
}

/* ---------------- WP-GROUPFLOW5: the scenes' groups in Play ---------------- */

/** A copy of a preset's graph as a group's own (not read-only, not the preset's). */
function ownCopy(id) {
  const F = FLOW_PRESETS[id]?.make();
  if (!F) return null;
  delete F.readOnly;
  delete F.preset;
  return F;
}
/** Is flow a copy of the machine's graph (its start stage one of the preset's stages: the code's moments link them)? */
export function shapedLike(flow, machine) {
  const P = FLOW_PRESETS[machine]?.make();
  const F = normalizeFlow(flow);
  if (!P || !F) return false;
  const ids = new Set(P.stages.map((q) => q.id));
  return ids.has(F.start) && F.stages.filter((q) => ids.has(q.id)).length >= Math.min(2, ids.size);
}
/**
 * What a group placed in a scene runs in Play (sim/groupFlows.js): its graph, or null (no graph, its graph kept for the
 * editor (play false), or a copy that drives the city's machine (drives): the group runs as it always did).
 * flow.uses: the preset's graph made again from its rules file (its numbers as they are now). An ape group's copy of the
 * apes graph (shapedLike(flow, 'apes')) is run as its troop's machine instead (library/models/agentGroup.json, sim/apes.js troopTo).
 */
export function playFlowOf(G) {
  const own = normalizeFlow(G?.behaviour?.graph);
  if (!own || own.play === false || own.drives) return null;
  return own.uses && FLOW_PRESETS[own.uses] ? normalizeFlow({ ...ownCopy(own.uses), uses: own.uses }) : own;
}
/** A group's copy set to drive the city's machine: { machine, flow } or null (saved in a scene: setSceneFlows). */
export function drivesFlowOf(G) {
  const own = normalizeFlow(G?.behaviour?.graph);
  return own?.drives && CITY_MACHINES.includes(own.drives) ? { machine: own.drives, flow: own } : null;
}

// (the sim's machines (sim/apes.js) and the scenes' groups (sim/groupFlows.js) reach the graphs through sim/flowHost.js:
// sim/ imports nothing of ai/)
setFlowHost({
  run: machineRun,
  gate: flowGate,
  tell: flowTell,
  // (WP-GROUPFLOW6: a choice within a stage, an order of its rules)
  choose: flowChoose,
  // (WP-GROUPFLOW5: a scene's group's own run, its step as the Groups arena's, the scene's copies driving the city)
  newRun: (flow, seed = 1) => newFlowRun(flow, { seed }),
  step: (F, dt, ctx) => stepFlow(F, dt, ctx),
  sceneFlows: setSceneFlows,
});
