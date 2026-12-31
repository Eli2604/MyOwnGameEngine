/**
 * A group's behaviour as a graph (WP-GROUPFLOW, FEAT-448): its format, its node graph view and its interpreter.
 * Pure logic (no three.js, no DOM, no render/ or editor/ imports): the Groups editor draws it
 * (editor/groups/flowEditor.js on ui/nodeGraph.js), the Groups preview runs it (ai/groupBehaviour.js
 * stepGroupFlow), and the sim may run it on any world that gives it a context (stepFlow's ctx).
 * The format in docs/engine/editor/group-behaviour-graph.md.
 *
 * Saved in the group (behaviour.graph), the rules of logic/rules.js (on / if / do) grouped in stages joined by
 * the story's `when` edges (story/story.js):
 *
 *   behaviour.graph = { version: 1, start: stageId,
 *     stages: [{ id, name, at: [x, y], rules: [rule …] }],     a rule runs while its stage is the group's
 *     rules: [rule …],                                        (any stage: rules wired to no stage)
 *     edges: [{ id, from, to, when, label? }],                from stage to stage when `when` holds
 *     loose: [{ kind, at, fields }] }                          (the editor's nodes not wired yet; not run)
 *   rule = { id, on, if?, do: [act …], once?, cooldown?, at: { on: [x, y], if: [[x, y] …], do: [[x, y] …] } }
 *
 *   on (a trigger, TRIGGERS): { start: true } (on entering its stage) · { every: s } · { after: s } (in its stage) ·
 *     { seen: 'threat' | 'fire' | 'car' | 'person' | 'any', range? } (a member sees one: ai/perception.js senses, the
 *     view cone, nothing tall between) · { heard: noise kind | 'any', range? } (a new noise of world.noises a member
 *     hears: ai/perception.js hears) · { told: message | '' } (another group's call: a 'groupTold' event to it) ·
 *     { cue: 'start' | 'alarm' | 'calm' | 'halt' | 'moveOn' } (the group's moments: ai/groups.js CUE_EVENTS) ·
 *     { event: type, match? } (a world event, logic/rules.js matchEvent) · { when: condition } (each time it turns true)
 *   if, when (conditions): story.js holds and logic/rules.js evalCond (flag, counter, chance, time, all/any/not …) and
 *     { inStage: s } · { seen: what, range? } · { event: type, match?, count? } (in this stage) · { told: message } ·
 *     { share: 'active' | 'alarmed', atMost?: 0..1, atLeast?: 0..1 } (of the members)
 *   do (acts, ACTS): { behave: mode | 'layers' } (the group's own behaviour, ai/groupBehaviour.js; 'layers': its stack
 *     as it is) · { move: 'home' | 'threat' | 'target' | 'point', at?: [x, z], run? } · { hold: true } ·
 *     { formation: shape, spacing? } · { follow: 'leader' } · { flee: 'threat' | 'target' | 'fire', to? } ·
 *     { attack: 'threat' | 'target' } · { call: group name | '*', msg? } (a 'groupTold' event) · { order: id, n?, role? }
 *     (ai/orders.js: whom it takes) · { set: { flags } } · { stage: id } · { noise: kind, loud? } · and the rules'
 *     own (say, emit, wait, log, if/then/else: logic/rules.js runActions).
 *   target: what the last trigger saw or heard (its place), for move / flee / attack 'target'.
 *
 *   FLOW_KINDS                      the node kinds (ui/nodeGraph.js): stage, trigger, cond, act
 *   TRIGGER_TYPES, COND_TYPES, ACT_TYPES   each type's label and fields (the editor's forms): typeOf, toFields, fromFields
 *   normalizeFlow(f) → flow         made sound (ids unique, places filled in); null when not a flow
 *   flowFromBehaviour(B) → flow     an old group's graph: one stage whose start runs its behaviour as it is
 *   flowOf(G) → flow                the group's graph, or the one made from its behaviour
 *   flowToGraph(flow) → G           the node graph (ids: s:<stage>, r:<rule>, r:<rule>:if<k>, r:<rule>:do<k>, l<k>)
 *   graphToFlow(G) → { flow, problems }
 *   nodeIdsOf(rule) → { on, if: [..], do: [..] } the graph's node ids of a rule (the trace lights them)
 *   newFlowRun(flow, { seed, strict }) → F; stepFlow(F, dt, ctx) → effects
 *     strict: its times (inStage, after, time) crossed, not reached (> not >=): the city's own tests, so a host that
 *     drives the city by its clock acts on the same step the code did (WP-GROUPFLOW2)
 *     ctx: { name, members(), things(), noises(), events(), moments(), blocks(a, b), share(kind), home, threat }
 *     effects: { kind: 'emit', event } · { kind: 'formation', shape, spacing } · { kind: 'order', order, n, role } ·
 *              { kind: 'noise', noise } · { kind: 'stage', from, to } · and the rules' (say, world, log)
 *     F.directive: { kind: 'behave', mode? } | { kind: 'move', to, run } | { kind: 'hold' } | { kind: 'follow' } |
 *                  { kind: 'flee', from, to } | { kind: 'attack', at } (what the group's movement does now)
 *     F.lit: { [node id]: time it last fired } · F.stage · F.trace · F.did: the group acts that fired in the last step
 *   stepFlowSettled(F, dt, ctx) → { out, did }   a step, then (dt 0, no events) again while it moved on to a stage, so
 *                                   the new stage's start rules have run: what a host driving the city reads (WP-GROUPFLOW2)
 *   flow.drives: 'riot' | 'alarm' | 'police' | 'apes' (a city's graph copied into a group and set to drive the city's
 *                machine of that name: ai/groupFlowPresets.js setCityFlow)
 *   flow.play: false (WP-GROUPFLOW5: kept for the editor, not run in Play) · flow.uses: a preset's id (run as that preset,
 *                made from its rules file when the world is built: ai/groupFlowPresets.js playFlowOf); ctx.origin [x, z]:
 *                where a scene's group was placed (a 'point' act's at is round it; sim/groupFlows.js)
 *   flowTell(F, now, type, ctx?, extra?)        a machine's moment told to its graph (on to now on F.clock, settled)
 *   flowChoose(F, now, type, order, ctx?, extra?) a choice within a stage put to its graph (WP-GROUPFLOW6: the chase's
 *                                   roadblock and PIT): true when, told the moment, a rule of it fires an order `order`
 *   flowGate(F, now, type, to, ctx?, extra?)    a choice put to its graph: true when it is (now) in stage `to`
 *                                   (WP-GROUPFLOW3: the police's and the apes' choices; their outcomes told)
 * WP-GROUPGRAPH1 (FEAT-448 stage 1 of 2): the drills' acts { cover: 'threat' | 'target' } (directive { kind: 'cover',
 *   from }: each man behind the cover nearest, turned from it, crouched) and { breach: 'nearest' | door id, at?: [x, z] }
 *   (directive { kind: 'breach', door, at? }: the stack beside a shut door, the kick, through it); the host tells the
 *   moments back as events a link's when or an event trigger reads: inCover, doorBreached { door }, groupArrived (a
 *   move's point or the room past a breached door reached): ai/groupBehaviour.js in the arena, sim/groupFlows.js in Play.
 *   validateFlow(raw) → [problem …]   the file's check before it is made sound (the format's schema: its keys and
 *                                   kinds, the stages its start, links and acts name, each trigger, condition and act known)
 */
import RULES from '../files/rules/groupFlow.json' with { type: 'json' };
import { evalCond, matchEvent, runActions, trace as logTrace } from '../logic/rules.js';
import { senses, hears } from './perception.js';
import { parkMiller } from '../sim/rng.js';

const NODE_W = 172;
const STEP = NODE_W + 22;
const ROW = 150;
const FLOW_RULES = RULES.flow;
/** A new trigger's, condition's or act's value when its form gives none (src/files/rules/groupFlow.json flow.defaults). */
export const DEFAULTS = FLOW_RULES.defaults;
const SENSE = RULES.senses;
const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const ID = /^[A-Za-z0-9_.-]{1,40}$/;

/** The node kinds of a group's graph (ui/nodeGraph.js kinds): a stage leads to its rules' triggers; stages link to stages. */
export const FLOW_KINDS = {
  stage: { label: 'Stage', accepts: [], outs: 32, link: true, colour: '#c58af9' },
  trigger: { label: 'When', accepts: ['stage'], colour: '#e8b03a' },
  cond: { label: 'If', accepts: ['trigger', 'cond'], colour: '#5aa7e8' },
  act: { label: 'Do', accepts: ['trigger', 'cond', 'act'], colour: '#7fd69a' },
};

/* ---------------- the types (the editor's forms; the checks) ---------------- */

/**
 * The option lists the forms' selects name (a string: filled by the editor from ai/groups.js: 'behaviours' its BEHAVIOURS'
 * keys, 'formations' FORMATIONS', 'cues' CUE_EVENTS; not imported here: groups.js reads this module to keep a graph sound).
 */
export const FLOW_OPTIONS = { behaviours: [], formations: [], cues: ['start', 'alarm', 'calm', 'halt', 'moveOn'] };
const SEEN_WHAT = ['threat', 'fire', 'car', 'person', 'any'];
const NOISE_KINDS = ['any', 'shot', 'blast', 'chant', 'scream', 'shout', 'footsteps', 'glass', 'engine', 'siren'];
const TARGETS = ['threat', 'target', 'home', 'point'];
/** A field: [key, 'num' | 'text' | 'bool' | 'select' | 'xz', options?] */
export const TRIGGER_TYPES = {
  start: { label: 'On entering the stage', fields: [] },
  every: { label: 'Every … s', fields: [['every', 'num']] },
  after: { label: 'After … s in the stage', fields: [['after', 'num']] },
  seen: { label: 'Sees …', fields: [['seen', 'select', SEEN_WHAT], ['range', 'num']] },
  heard: { label: 'Hears …', fields: [['heard', 'select', NOISE_KINDS], ['range', 'num']] },
  told: { label: 'Told (another group calls)', fields: [['told', 'text']] },
  cue: { label: 'A moment of the group', fields: [['cue', 'select', 'cues']] },
  event: { label: 'A world event', fields: [['event', 'text']] },
  when: { label: 'When (a condition turns true)', fields: [['when', 'json']] },
};
export const COND_TYPES = {
  flag: { label: 'A flag is …', fields: [['flag', 'text'], ['is', 'bool']] },
  chance: { label: 'By chance (0..1)', fields: [['chance', 'num']] },
  inStage: { label: '… s in the stage', fields: [['inStage', 'num']] },
  time: { label: '… s since the start', fields: [['time', 'num']] },
  seen: { label: 'Sees …', fields: [['seen', 'select', SEEN_WHAT], ['range', 'num']] },
  told: { label: 'Was told …', fields: [['told', 'text']] },
  event: { label: 'A world event (this stage)', fields: [['event', 'text'], ['count', 'num']] },
  share: { label: 'Share of the members', fields: [['share', 'select', ['active', 'alarmed']], ['atMost', 'num'], ['atLeast', 'num']] },
  counter: { label: 'A counter at least …', fields: [['counter', 'text'], ['atLeast', 'num']] },
  json: { label: 'Any (JSON)', fields: [['json', 'json']] },
};
export const ACT_TYPES = {
  behave: { label: 'Its own behaviour', fields: [['behave', 'select', 'behaviours']] },
  move: { label: 'Move to', fields: [['move', 'select', TARGETS], ['at', 'xz'], ['run', 'bool']] },
  hold: { label: 'Hold', fields: [] },
  formation: { label: 'Formation', fields: [['formation', 'select', 'formations'], ['spacing', 'num']] },
  follow: { label: 'Follow the leader', fields: [] },
  flee: { label: 'Flee from', fields: [['flee', 'select', ['threat', 'target', 'fire']], ['to', 'num']] },
  attack: { label: 'Attack', fields: [['attack', 'select', ['threat', 'target']]] },
  // (WP-GROUPGRAPH1: the drills: behind cover from it; the stack at a shut door, the kick, in)
  cover: { label: 'Take cover from', fields: [['cover', 'select', ['threat', 'target']]] },
  breach: { label: 'Breach a door', fields: [['breach', 'text'], ['at', 'xz']] },
  call: { label: 'Call (tell a group)', fields: [['call', 'text'], ['msg', 'text']] },
  order: { label: 'Play an order', fields: [['order', 'text'], ['n', 'num'], ['role', 'text']] },
  setFlag: { label: 'Set a flag', fields: [['flag', 'text'], ['is', 'bool']] },
  stage: { label: 'Go to a stage', fields: [['stage', 'text']] },
  noise: { label: 'Make a noise', fields: [['noise', 'select', NOISE_KINDS.slice(1)], ['loud', 'num']] },
  emit: { label: 'A world event', fields: [['emit', 'text']] },
  say: { label: 'Say', fields: [['say', 'text']] },
  wait: { label: 'Wait … s', fields: [['wait', 'num']] },
  json: { label: 'Any (JSON)', fields: [['json', 'json']] },
};
export const TRIGGERS = Object.keys(TRIGGER_TYPES);
export const ACTS = Object.keys(ACT_TYPES).filter((k) => k !== 'json');
const GROUP_ACTS = ['behave', 'move', 'hold', 'formation', 'follow', 'flee', 'attack', 'cover', 'breach', 'call', 'order', 'stage', 'noise'];

/** The type of a trigger, condition or act (its first known key). */
export function typeOf(kind, v) {
  if (!isObj(v)) return kind === 'trigger' ? 'start' : kind === 'cond' ? 'flag' : 'hold';
  if (kind === 'trigger') return TRIGGERS.find((k) => v[k] !== undefined) ?? 'start';
  if (kind === 'cond') return ['flag', 'chance', 'inStage', 'time', 'seen', 'told', 'event', 'share', 'counter'].find((k) => v[k] !== undefined && !(k === 'counter' && v.below != null)) ?? 'json';
  if (v.set?.flags && Object.keys(v.set.flags).length === 1 && Object.keys(v).length === 1 && Object.keys(v.set).length === 1) return 'setFlag';
  return ACTS.find((k) => k !== 'setFlag' && v[k] !== undefined && Object.keys(v).every((q) => q === k || ACT_TYPES[k].fields.some((f) => f[0] === q))) ?? 'json';
}
/** The form's values of a trigger, condition or act (its type's fields). */
export function toFields(kind, v) {
  const t = typeOf(kind, v);
  if (t === 'json') return { type: t, json: JSON.stringify(v ?? {}) };
  if (t === 'setFlag') {
    const [flag, is] = Object.entries(v.set.flags)[0];
    return { type: t, flag, is };
  }
  if (t === 'when') return { type: t, when: JSON.stringify(v.when ?? {}) };
  const out = { type: t };
  const T = (kind === 'trigger' ? TRIGGER_TYPES : kind === 'cond' ? COND_TYPES : ACT_TYPES)[t];
  for (const [k] of T.fields) if (v[k] !== undefined) out[k] = v[k];
  return out;
}
/** A trigger, condition or act from the form's values (empty fields left out; a type of no value: true). */
export function fromFields(kind, f) {
  const t = f?.type;
  const T = (kind === 'trigger' ? TRIGGER_TYPES : kind === 'cond' ? COND_TYPES : ACT_TYPES)[t];
  if (!T) return null;
  const parse = (s) => {
    try {
      const v = JSON.parse(s);
      return isObj(v) ? v : null;
    } catch {
      return null;
    }
  };
  if (t === 'json') return parse(f.json);
  if (t === 'setFlag') return { set: { flags: { [String(f.flag || DEFAULTS.flag)]: f.is !== false } } };
  if (t === 'when') return { when: parse(f.when) ?? {} };
  const out = {};
  for (const [k, ty] of T.fields) {
    const v = f[k];
    if (v === undefined || v === '' || v === null) continue;
    if (ty === 'num') {
      if (Number.isFinite(+v)) out[k] = +v;
    } else if (ty === 'bool') out[k] = !!v;
    else if (ty === 'xz') {
      if (Array.isArray(v) && v.length === 2 && v.every((q) => Number.isFinite(+q))) out[k] = [+v[0], +v[1]];
    } else out[k] = String(v);
  }
  // (a type whose own key has no value: its default (the rules file's), else true, as { start: true }, { hold: true })
  if (out[t] === undefined) out[t] = DEFAULTS[t] ?? true;
  if (t === 'flag' && out.is === undefined) out.is = true;
  return out;
}

/* ---------------- the format ---------------- */

function cleanRule(r, used) {
  if (!isObj(r)) return null;
  let id = typeof r.id === 'string' && ID.test(r.id) ? r.id : null;
  if (!id || used.has(id)) {
    let i = 1;
    while (used.has(`rule${i}`)) i++;
    id = `rule${i}`;
  }
  used.add(id);
  const on = isObj(r.on) && TRIGGERS.some((k) => r.on[k] !== undefined) ? clone(r.on) : { start: true };
  const ifs = isObj(r.if) && Object.keys(r.if).length ? (Array.isArray(r.if.all) && r.if.all.length === 1 && Object.keys(r.if).length === 1 ? clone(r.if.all[0]) : clone(r.if)) : undefined;
  const acts = (Array.isArray(r.do) ? r.do : []).filter(isObj).map(clone).slice(0, 32);
  const out = { id, on };
  if (ifs) out.if = ifs;
  out.do = acts;
  if (r.once) out.once = true;
  if (Number.isFinite(+r.cooldown) && +r.cooldown > 0) out.cooldown = +r.cooldown;
  if (r.name) out.name = String(r.name).slice(0, 60);
  if (isObj(r.at)) out.at = clone(r.at);
  return out;
}
const condsOf = (rule) => (isObj(rule.if) && Array.isArray(rule.if.all) && rule.if.all.length >= 2 && Object.keys(rule.if).length === 1 ? rule.if.all : isObj(rule.if) ? [rule.if] : []);
const pt = (p, d) => (Array.isArray(p) && p.length === 2 && p.every((v) => Number.isFinite(+v)) ? [Math.max(0, Math.round(+p[0])), Math.max(0, Math.round(+p[1]))] : d);

/** The places of a rule's nodes, in a row from (x, y) where it has none. */
function layRule(rule, x, y) {
  const n = condsOf(rule).length;
  const A = rule.at ?? {};
  rule.at = {
    on: pt(A.on, [x, y]),
    if: condsOf(rule).map((_, k) => pt(A.if?.[k], [x + STEP * (k + 1), y])),
    do: rule.do.map((_, k) => pt(A.do?.[k], [x + STEP * (n + k + 1), y])),
  };
  if (!rule.at.if.length) delete rule.at.if;
}

/** A group's graph made sound: ids unique (a stage's, a rule's, an edge's), every node's place filled in. null: not a flow. */
export function normalizeFlow(f) {
  if (!isObj(f)) return null;
  const used = new Set();
  const sUsed = new Set();
  const stages = [];
  let y = 10;
  for (const s of Array.isArray(f.stages) ? f.stages.slice(0, 32) : []) {
    if (!isObj(s)) continue;
    let id = typeof s.id === 'string' && ID.test(s.id) && !sUsed.has(s.id) ? s.id : null;
    if (!id) {
      let i = 1;
      while (sUsed.has(`stage${i}`)) i++;
      id = `stage${i}`;
    }
    sUsed.add(id);
    const at = pt(s.at, [10, y]);
    const rules = (Array.isArray(s.rules) ? s.rules : []).map((r) => cleanRule(r, used)).filter(Boolean);
    rules.forEach((r, k) => layRule(r, at[0] + STEP, at[1] + k * ROW));
    stages.push({ id, name: String(s.name ?? id).slice(0, 60), at, rules });
    y = Math.max(y, at[1]) + Math.max(1, rules.length) * ROW;
  }
  const rules = (Array.isArray(f.rules) ? f.rules : []).map((r) => cleanRule(r, used)).filter(Boolean);
  rules.forEach((r, k) => layRule(r, 10 + STEP, y + k * ROW));
  const eUsed = new Set();
  const edges = [];
  for (const e of Array.isArray(f.edges) ? f.edges : []) {
    if (!isObj(e) || !sUsed.has(e.from) || !sUsed.has(e.to) || e.from === e.to) continue;
    let id = typeof e.id === 'string' && ID.test(e.id) && !eUsed.has(e.id) ? e.id : null;
    if (!id) {
      let i = 1;
      while (eUsed.has(`e${i}`)) i++;
      id = `e${i}`;
    }
    eUsed.add(id);
    edges.push({ id, from: e.from, to: e.to, when: isObj(e.when) ? clone(e.when) : {}, ...(e.label ? { label: String(e.label).slice(0, 60) } : {}) });
  }
  const loose = (Array.isArray(f.loose) ? f.loose : []).filter((q) => isObj(q) && FLOW_KINDS[q.kind] && q.kind !== 'stage').slice(0, 64).map((q) => ({ kind: q.kind, at: pt(q.at, [10, 10]), fields: isObj(q.fields) ? clone(q.fields) : {} }));
  const out = { version: 1, start: sUsed.has(f.start) ? f.start : stages[0]?.id ?? null, stages, rules, edges };
  if (loose.length) out.loose = loose;
  if (f.readOnly) out.readOnly = true;
  if (typeof f.preset === 'string') out.preset = f.preset.slice(0, 40);
  if (typeof f.drives === 'string' && f.drives) out.drives = f.drives.slice(0, 40);
  // (WP-GROUPFLOW5: play false: the graph kept for the editor, not run in Play; uses: a preset's id, the graph made again from its rules file when the world is built)
  if (f.play === false) out.play = false;
  if (typeof f.uses === 'string' && f.uses) out.uses = f.uses.slice(0, 40);
  if (f.name) out.name = String(f.name).slice(0, 80);
  return out;
}

/** An old group's graph: one stage whose start runs its behaviour as it is (its layer stack: the same moves). */
export function flowFromBehaviour(B = {}) {
  const mode = B.mode ?? 'hold';
  return normalizeFlow({
    version: 1,
    start: 'default',
    stages: [{ id: 'default', name: `Its own behaviour (${mode})`, rules: [{ id: 'own', on: { start: true }, do: [{ behave: 'layers' }] }] }],
    rules: [],
    edges: [],
  });
}
/** The group's graph: its own, or the one made from its behaviour. */
export const flowOf = (G) => normalizeFlow(G?.behaviour?.graph) ?? flowFromBehaviour(G?.behaviour);

/** A rule's node ids in the graph. */
export function nodeIdsOf(rule) {
  return { on: `r:${rule.id}`, if: condsOf(rule).map((_, k) => `r:${rule.id}:if${k}`), do: (rule.do ?? []).map((_, k) => `r:${rule.id}:do${k}`) };
}

/** The node graph of a flow (ui/nodeGraph.js's model, with its stage links in G.edges). */
export function flowToGraph(flow) {
  const F = normalizeFlow(flow) ?? normalizeFlow({ stages: [] });
  const G = { nodes: [], wires: [], edges: [] };
  const node = (id, kind, at, fields) => (G.nodes.push({ id, kind, x: at[0], y: at[1], fields }), id);
  const addRule = (r, from) => {
    const ids = nodeIdsOf(r);
    const fields = { id: r.id, on: clone(r.on) };
    if (r.once) fields.once = true;
    if (r.cooldown) fields.cooldown = r.cooldown;
    if (r.name) fields.name = r.name;
    let prev = node(ids.on, 'trigger', r.at.on, fields);
    if (from) G.wires.push({ from, to: prev });
    condsOf(r).forEach((c, k) => {
      const id = node(ids.if[k], 'cond', r.at.if[k], { cond: clone(c) });
      G.wires.push({ from: prev, to: id });
      prev = id;
    });
    r.do.forEach((a, k) => {
      const id = node(ids.do[k], 'act', r.at.do[k], { act: clone(a) });
      G.wires.push({ from: prev, to: id });
      prev = id;
    });
  };
  for (const s of F.stages) {
    const sid = node(`s:${s.id}`, 'stage', s.at, { id: s.id, name: s.name, ...(F.start === s.id ? { start: true } : {}) });
    for (const r of s.rules) addRule(r, sid);
  }
  for (const r of F.rules) addRule(r, null);
  (F.loose ?? []).forEach((q, k) => node(`l${k}`, q.kind, q.at, clone(q.fields)));
  for (const e of F.edges) G.edges.push({ id: e.id, from: `s:${e.from}`, to: `s:${e.to}`, when: clone(e.when), ...(e.label ? { label: e.label } : {}) });
  for (const k of ['readOnly', 'preset', 'name', 'drives', 'play', 'uses']) if (F[k] !== undefined) G[k] = F[k];
  return G;
}

/** The flow again from its node graph: { flow (normalized), problems } (a rule that does nothing, a node wired to none). */
export function graphToFlow(G) {
  const problems = [];
  const byId = new Map(G.nodes.map((n) => [n.id, n]));
  const outs = (id) => G.wires.filter((w) => w.from === id).map((w) => byId.get(w.to)).filter(Boolean);
  const ins = (id) => G.wires.filter((w) => w.to === id).map((w) => byId.get(w.from)).filter(Boolean);
  const stageIdOf = (n) => (typeof n.fields?.id === 'string' && n.fields.id ? n.fields.id : n.id.replace(/^s:/, ''));
  const on = new Set();
  const ruleOf = (T) => {
    on.add(T.id);
    const ifs = [], dos = [], atIf = [], atDo = [];
    // (along the chain: the first wire out of each)
    let cur = outs(T.id)[0];
    const seen = new Set([T.id]);
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id);
      on.add(cur.id);
      if (cur.kind === 'cond' && !dos.length) (ifs.push(clone(cur.fields?.cond ?? {})), atIf.push([cur.x, cur.y]));
      else if (cur.kind === 'act') (dos.push(clone(cur.fields?.act ?? {})), atDo.push([cur.x, cur.y]));
      else break;
      cur = outs(cur.id)[0];
    }
    const id = typeof T.fields?.id === 'string' && T.fields.id ? T.fields.id : T.id.replace(/^r:/, '');
    if (!dos.length) problems.push(`rule ${id} does nothing: wire a Do after it`);
    const r = { id, on: clone(T.fields?.on ?? { start: true }) };
    if (ifs.length) r.if = ifs.length === 1 ? ifs[0] : { all: ifs };
    r.do = dos;
    if (T.fields?.once) r.once = true;
    if (T.fields?.cooldown) r.cooldown = T.fields.cooldown;
    if (T.fields?.name) r.name = T.fields.name;
    r.at = { on: [T.x, T.y], ...(atIf.length ? { if: atIf } : {}), do: atDo };
    return r;
  };
  const stages = [];
  let start = null;
  for (const S of G.nodes.filter((n) => n.kind === 'stage')) {
    on.add(S.id);
    const id = stageIdOf(S);
    if (S.fields?.start && !start) start = id;
    stages.push({ id, name: String(S.fields?.name ?? id), at: [S.x, S.y], rules: outs(S.id).filter((n) => n.kind === 'trigger').map(ruleOf) });
  }
  const rules = G.nodes.filter((n) => n.kind === 'trigger' && !on.has(n.id) && !ins(n.id).some((q) => q.kind === 'stage')).map(ruleOf);
  const loose = G.nodes.filter((n) => !on.has(n.id)).map((n) => ({ kind: n.kind, at: [n.x, n.y], fields: clone(n.fields ?? {}) }));
  for (const q of loose) problems.push(`${FLOW_KINDS[q.kind]?.label ?? q.kind} node at ${q.at.join(', ')} is wired to no rule (kept, not run)`);
  const sid = (nid) => {
    const n = byId.get(nid);
    return n?.kind === 'stage' ? stageIdOf(n) : null;
  };
  const edges = (G.edges ?? []).map((e) => ({ id: e.id, from: sid(e.from), to: sid(e.to), when: clone(e.when ?? {}), ...(e.label ? { label: e.label } : {}) })).filter((e) => e.from && e.to);
  if (!stages.length) problems.push('no stage: add one (its rules run while it is the group’s)');
  const flow = normalizeFlow({ version: 1, start: start ?? stages[0]?.id, stages, rules, edges, ...(loose.length ? { loose } : {}), ...(G.readOnly ? { readOnly: true } : {}), ...(G.preset ? { preset: G.preset } : {}), ...(G.name ? { name: G.name } : {}), ...(G.drives ? { drives: G.drives } : {}), ...(G.play === false ? { play: false } : {}) });
  return { flow, problems };
}

/** What is wrong with a flow (empty: nothing): triggers, acts unknown; an edge's stages; a stage act's stage. */
export function checkFlow(flow) {
  const F = normalizeFlow(flow);
  if (!F) return ['not a graph'];
  const out = [];
  const ids = new Set(F.stages.map((s) => s.id));
  const each = (r, where) => {
    if (!TRIGGERS.some((k) => r.on[k] !== undefined)) out.push(`${where}: no trigger`);
    if (!r.do.length) out.push(`${where}: does nothing`);
    for (const a of r.do) if (a.stage !== undefined && !ids.has(a.stage)) out.push(`${where}: no stage "${a.stage}"`);
  };
  for (const s of F.stages) for (const r of s.rules) each(r, `${s.id}/${r.id}`);
  for (const r of F.rules) each(r, `any/${r.id}`);
  if (!F.stages.length) out.push('no stage');
  return out;
}

/* ---------------- the file's check (WP-GROUPGRAPH1) ---------------- */

/** The rules' own acts a graph may carry beside the group's (logic/rules.js runActions). */
const RULE_ACTS = ['set', 'emit', 'say', 'wait', 'if', 'then', 'else', 'log', 'add', 'give', 'take'];
/** The conditions' keys a graph may carry (the graph's own and the rules': story/story.js holds, logic/rules.js evalCond). */
const COND_KEYS = ['all', 'any', 'not', 'flag', 'is', 'chance', 'inStage', 'time', 'seen', 'range', 'told', 'event', 'match', 'count', 'share', 'atMost', 'atLeast', 'counter', 'below', 'item', 'said', 'talked', 'met', 'state', 'agent', 'value', 'gte', 'lte', 'eq'];
const FLOW_KEYS = ['version', 'start', 'stages', 'rules', 'edges', 'loose', 'readOnly', 'preset', 'drives', 'play', 'uses', 'name', 'notes'];
const RULE_KEYS = ['id', 'name', 'on', 'if', 'do', 'once', 'cooldown', 'at', 'enabled'];
const TRIGGER_KEYS = [...TRIGGERS, 'range', 'match'];
/**
 * A graph as written in a file (a group's behaviour.graph, before normalizeFlow makes it sound): what is wrong with it,
 * [] when nothing. The format's schema: a version 1 object of known keys; stages with unique ids (letters, digits, _ . -),
 * each rule a trigger of TRIGGER_TYPES, its conditions known keys, its acts each a group act (ACT_TYPES) or a rules' own;
 * start, the links' from and to and the acts' stage name stages; a link's when an object.
 */
export function validateFlow(f) {
  const out = [];
  if (!isObj(f)) return ['not an object'];
  if (f.version !== undefined && f.version !== 1) out.push(`version ${JSON.stringify(f.version)}: 1 expected`);
  for (const k of Object.keys(f)) if (!FLOW_KEYS.includes(k)) out.push(`unknown key "${k}"`);
  if (!Array.isArray(f.stages) || !f.stages.length) out.push('stages: a list of one or more');
  const ids = new Set();
  for (const [k, S] of (Array.isArray(f.stages) ? f.stages : []).entries()) {
    if (!isObj(S)) {
      out.push(`stages[${k}]: not an object`);
      continue;
    }
    if (typeof S.id !== 'string' || !ID.test(S.id)) out.push(`stages[${k}]: id "${S.id}" (letters, digits, _ . -)`);
    else if (ids.has(S.id)) out.push(`stages[${k}]: id "${S.id}" twice`);
    else ids.add(S.id);
    if (S.rules !== undefined && !Array.isArray(S.rules)) out.push(`${S.id}: rules not a list`);
  }
  const ruleIds = new Set();
  const cond = (c, where) => {
    if (c === undefined) return;
    if (!isObj(c)) return void out.push(`${where}: a condition is an object`);
    for (const k of Object.keys(c)) if (!COND_KEYS.includes(k)) out.push(`${where}: unknown condition "${k}"`);
    for (const q of [...(Array.isArray(c.all) ? c.all : []), ...(Array.isArray(c.any) ? c.any : [])]) cond(q, where);
    if (c.not !== undefined) cond(c.not, where);
    if ((c.all !== undefined && !Array.isArray(c.all)) || (c.any !== undefined && !Array.isArray(c.any))) out.push(`${where}: all / any a list`);
  };
  const acts = (list, where) => {
    for (const a of Array.isArray(list) ? list : []) {
      if (!isObj(a)) {
        out.push(`${where}: an act is an object`);
        continue;
      }
      const keys = Object.keys(a);
      const own = keys.find((k) => ACTS.includes(k) && k !== 'setFlag');
      if (!own && !keys.some((k) => RULE_ACTS.includes(k))) out.push(`${where}: unknown act ${JSON.stringify(a)}`);
      if (a.stage !== undefined && !ids.has(a.stage)) out.push(`${where}: no stage "${a.stage}"`);
      if (a.formation !== undefined && FLOW_OPTIONS.formations.length && !FLOW_OPTIONS.formations.includes(a.formation)) out.push(`${where}: no formation "${a.formation}"`);
      if (a.at !== undefined && !(Array.isArray(a.at) && a.at.length === 2 && a.at.every((v) => Number.isFinite(+v)))) out.push(`${where}: at is [x, z]`);
      if (a.if !== undefined) cond(a.if, where), acts(a.then, where), acts(a.else, where);
    }
  };
  const rule = (r, where) => {
    if (!isObj(r)) return void out.push(`${where}: a rule is an object`);
    const at = `${where}/${r.id ?? '?'}`;
    if (typeof r.id === 'string') {
      if (ruleIds.has(r.id)) out.push(`${at}: rule id twice`);
      ruleIds.add(r.id);
    }
    for (const k of Object.keys(r)) if (!RULE_KEYS.includes(k)) out.push(`${at}: unknown key "${k}"`);
    if (!isObj(r.on) || !TRIGGERS.some((k) => r.on[k] !== undefined)) out.push(`${at}: no trigger`);
    else for (const k of Object.keys(r.on)) if (!TRIGGER_KEYS.includes(k)) out.push(`${at}: unknown trigger key "${k}"`);
    if (isObj(r.on?.when)) cond(r.on.when, at);
    cond(r.if, at);
    if (!Array.isArray(r.do) || !r.do.length) out.push(`${at}: does nothing`);
    acts(r.do, at);
  };
  for (const S of Array.isArray(f.stages) ? f.stages : []) if (isObj(S)) for (const r of Array.isArray(S.rules) ? S.rules : []) rule(r, S.id);
  if (f.rules !== undefined && !Array.isArray(f.rules)) out.push('rules: not a list');
  for (const r of Array.isArray(f.rules) ? f.rules : []) rule(r, 'any');
  if (f.start !== undefined && !ids.has(f.start)) out.push(`start: no stage "${f.start}"`);
  if (f.edges !== undefined && !Array.isArray(f.edges)) out.push('edges: not a list');
  for (const [k, e] of (Array.isArray(f.edges) ? f.edges : []).entries()) {
    const at = `edges[${k}]${e?.id ? ` (${e.id})` : ''}`;
    if (!isObj(e)) {
      out.push(`${at}: not an object`);
      continue;
    }
    if (!ids.has(e.from)) out.push(`${at}: from no stage "${e.from}"`);
    if (!ids.has(e.to)) out.push(`${at}: to no stage "${e.to}"`);
    if (e.from === e.to) out.push(`${at}: from a stage to itself`);
    if (e.when !== undefined && !isObj(e.when)) out.push(`${at}: when is a condition (an object)`);
    else cond(e.when, at);
  }
  return out;
}

/* ---------------- the interpreter ---------------- */

/** A run of a flow: its stage, its time, its flags and counters (logic/rules.js's state, the rules' own actions use it), its directive. */
export function newFlowRun(flow, { seed = 1, strict = false } = {}) {
  const F = normalizeFlow(flow) ?? flowFromBehaviour({});
  return {
    flow: F,
    t: 0,
    since: 0,
    stage: F.start,
    stageT: 0,
    entered: true,
    first: true,
    flags: {},
    counters: {},
    counts: {},
    said: {},
    talked: {},
    met: {},
    items: [],
    rules: {},
    pending: [],
    trace: [],
    events: [],
    directive: { kind: 'behave' },
    did: [],
    target: null,
    lit: {},
    rand: parkMiller(Math.abs(Math.round(seed)) || 1),
    ...(strict ? { strict: true } : {}),
  };
}

const rs = (F, r) => (F.rules[r.id] ??= { fired: 0, last: -Infinity, next: null, was: false, inStage: 0, off: null });
const lit = (F, id) => (F.lit[id] = F.t);
const pushStageEvent = (F, ev) => {
  F.events.push(ev);
  if (F.events.length > FLOW_RULES.stageEvents) F.events.splice(0, F.events.length - FLOW_RULES.stageEvents);
};

/** What a member sees now of `what` within range: the nearest thing, or null (ai/perception.js senses: his range, his view cone; ctx.blocks: something tall between). */
export function seenThing(ctx, what = 'any', range = SENSE.seenRange) {
  let best = null, bd = Infinity;
  const things = (ctx.things?.() ?? []).filter((q) => what === 'any' || q.kind === what);
  if (!things.length) return null;
  for (const m of ctx.members?.() ?? []) {
    const prof = senses(m);
    const R = Math.min(range ?? SENSE.seenRange, prof.sightRange);
    const fx = Math.sin(m.yaw ?? 0), fz = Math.cos(m.yaw ?? 0);
    for (const q of things) {
      const dx = q.p[0] - m.p[0], dz = q.p[2] - m.p[2], d = Math.hypot(dx, dz);
      if (d > R || d >= bd) continue;
      // (in his view: within half his field of view of where he faces; close by (2 m) all round)
      if (d > 2 && prof.fov < 360) {
        const cos = (dx * fx + dz * fz) / Math.max(1e-6, d);
        if (cos < Math.cos(((prof.fov / 2) * Math.PI) / 180)) continue;
      }
      if (ctx.blocks?.([m.p[0], m.p[2]], [q.p[0], q.p[2]])) continue;
      best = q;
      bd = d;
    }
  }
  return best;
}
/** A new noise of `kind` a member hears within range (ai/perception.js hears): the noise, or null. */
export function heardNoise(ctx, F, kind = 'any', range = SENSE.heardRange) {
  for (const n of ctx.noises?.() ?? []) {
    if (kind !== 'any' && n.kind !== kind) continue;
    for (const m of ctx.members?.() ?? []) {
      const h = hears(m, n, { walls: false, rand: F.rand, at: [m.p[0], (m.p[1] ?? 0) + 1.6, m.p[2]] });
      if (h && h.d <= (range ?? SENSE.heardRange)) return { ...n, guess: h.p };
    }
  }
  return null;
}
const toldMatch = (ev, name, msg) => ev?.type === 'groupTold' && (ev.to === '*' || String(ev.to ?? '').toLowerCase() === String(name ?? '').toLowerCase()) && (!msg || String(ev.msg ?? '').toLowerCase().includes(String(msg).toLowerCase()));

/** Is condition c true now (the rules' conditions and the graph's own: inStage, seen, told, event in this stage, share)? */
export function flowCond(c, F, ctx = {}) {
  if (!isObj(c) || !Object.keys(c).length) return true;
  if (c.all) return c.all.every((q) => flowCond(q, F, ctx));
  if (c.any) return c.any.some((q) => flowCond(q, F, ctx));
  if (c.not) return !flowCond(c.not, F, ctx);
  if (c.inStage != null) return F.strict ? F.stageT > +c.inStage : F.stageT + 1e-9 >= +c.inStage;
  if (c.time != null && F.strict) return F.since > +c.time;
  if (c.seen) return !!seenThing(ctx, c.seen, c.range);
  if (c.told !== undefined) return F.events.some((ev) => toldMatch(ev, ctx.name, c.told));
  if (c.event) return F.events.filter((ev) => matchEvent(ev, c)).length >= (c.count ?? 1);
  if (c.share) {
    const v = ctx.share?.(c.share) ?? 0;
    return (c.atMost == null || v <= c.atMost + 1e-9) && (c.atLeast == null || v >= c.atLeast - 1e-9);
  }
  return evalCond(c, F, { ...ctx, random: F.rand });
}

/** A point an act names: [x, z], or null. */
function pointOf(F, ctx, what, at) {
  // (a scene's group, WP-GROUPFLOW5: its points round where it was placed, ctx.origin [x, z]; the arena's round 0, 0)
  if (what === 'point') return Array.isArray(at) ? [+at[0] + (ctx.origin?.[0] ?? 0), +at[1] + (ctx.origin?.[1] ?? 0)] : null;
  if (what === 'home') return ctx.home ? [ctx.home[0], ctx.home[1]] : [0, 0];
  if (what === 'threat') return ctx.threat ? [ctx.threat[0], ctx.threat[1]] : null;
  if (what === 'fire') {
    const f = (ctx.things?.() ?? []).find((q) => q.kind === 'fire');
    return f ? [f.p[0], f.p[2]] : null;
  }
  return F.target ? [F.target[0], F.target[1]] : null;
}

function goStage(F, to, out, why) {
  if (!F.flow.stages.some((s) => s.id === to) || to === F.stage) return false;
  out.push({ kind: 'stage', from: F.stage, to, ...(why ? { edge: why } : {}) });
  logTrace(F, { stage: to, from: F.stage, ...(why ? { edge: why } : {}) });
  if (F.trace.length > FLOW_RULES.traceMax) F.trace.splice(0, F.trace.length - FLOW_RULES.traceMax);
  F.stage = to;
  F.stageT = 0;
  F.entered = true;
  F.events = [];
  // (its rules from nothing again: their timers, their once)
  const S = F.flow.stages.find((s) => s.id === to);
  for (const r of S?.rules ?? []) F.rules[r.id] = { fired: 0, last: -Infinity, next: null, was: false, inStage: 0, off: F.rules[r.id]?.off ?? null };
  return true;
}

/** Do a rule's acts from i (a wait: the rest later). */
function runActs(list, i, F, ctx, out, src, ev, ids) {
  for (; i < (list?.length ?? 0); i++) {
    const a = list[i];
    if (!isObj(a)) continue;
    if (ids?.[i]) lit(F, ids[i]);
    if (a.wait != null) {
      if (F.pending.length < FLOW_RULES.pendingMax) F.pending.push({ at: F.t + Math.max(0, +a.wait || 0), list, i: i + 1, src, ev, ids, stage: F.stage });
      return;
    }
    if (a.if !== undefined && (a.then || a.else)) {
      runActs(flowCond(a.if, F, ctx) ? a.then : a.else, 0, F, ctx, out, src, ev, null);
      continue;
    }
    if (!GROUP_ACTS.some((k) => a[k] !== undefined)) {
      runActions([a], 0, F, ctx, out, src, ev);
      continue;
    }
    // (the acts that fired this step: a host driving the city reads them, WP-GROUPFLOW2)
    (F.did ??= []).push(a);
    if (a.behave !== undefined) F.directive = { kind: 'behave', ...(typeof a.behave === 'string' && a.behave !== 'layers' ? { mode: a.behave } : {}) };
    else if (a.move !== undefined) {
      const to = pointOf(F, ctx, a.move, a.at);
      F.directive = to ? { kind: 'move', to, run: !!a.run } : { kind: 'hold' };
    } else if (a.hold !== undefined) F.directive = { kind: 'hold' };
    else if (a.follow !== undefined) F.directive = { kind: 'follow' };
    else if (a.flee !== undefined) {
      const from = pointOf(F, ctx, a.flee, null);
      F.directive = from ? { kind: 'flee', from, to: Number.isFinite(+a.to) ? +a.to : FLOW_RULES.fleeTo } : F.directive;
    } else if (a.attack !== undefined) {
      const at = pointOf(F, ctx, a.attack, null);
      if (at) F.directive = { kind: 'attack', at };
    } else if (a.cover !== undefined) {
      // (WP-GROUPGRAPH1: behind cover from it; nothing to take cover from: they hold)
      const from = pointOf(F, ctx, a.cover === 'target' ? 'target' : 'threat', null);
      F.directive = from ? { kind: 'cover', from } : { kind: 'hold' };
    } else if (a.breach !== undefined) {
      const at = Array.isArray(a.at) ? pointOf(F, ctx, 'point', a.at) : null;
      F.directive = { kind: 'breach', door: typeof a.breach === 'string' && a.breach ? a.breach : 'nearest', ...(at ? { at } : {}) };
    }
    if (a.formation !== undefined) out.push({ kind: 'formation', shape: a.formation, ...(Number.isFinite(+a.spacing) ? { spacing: +a.spacing } : {}), ...src });
    if (a.call !== undefined) out.push({ kind: 'emit', event: { type: 'groupTold', to: String(a.call), from: ctx.name ?? '', msg: String(a.msg ?? ''), ...(ctx.centre ? { pos: ctx.centre.slice() } : {}) }, ...src });
    if (a.order !== undefined) out.push({ kind: 'order', order: String(a.order), ...(a.n != null ? { n: +a.n } : {}), ...(a.role ? { role: String(a.role) } : {}), ...src });
    if (a.noise !== undefined) out.push({ kind: 'noise', noise: { kind: String(a.noise), ...(Number.isFinite(+a.loud) ? { loud: +a.loud } : {}) }, ...src });
    if (a.stage !== undefined) {
      goStage(F, String(a.stage), out, null);
      return;
    }
  }
}

function fire(r, F, ctx, out, ev) {
  const S = rs(F, r);
  S.fired++;
  S.inStage++;
  S.last = F.t;
  const ids = nodeIdsOf(r);
  lit(F, ids.on);
  ids.if.forEach((id) => lit(F, id));
  const P = ev?.p ?? ev?.pos;
  if (Array.isArray(P) && P.length >= 3) F.target = [P[0], P[2]];
  logTrace(F, { rule: r.id, stage: F.stage, ...(ev?.type ? { on: ev.type } : {}) });
  if (F.trace.length > FLOW_RULES.traceMax) F.trace.splice(0, F.trace.length - FLOW_RULES.traceMax);
  runActs(r.do, 0, F, ctx, out, { rule: r.id }, ev, ids.do);
}
function ready(r, F, ctx) {
  const S = rs(F, r);
  if (S.off ?? r.enabled === false) return false;
  if (r.once && S.inStage > 0) return false;
  if (r.cooldown && F.t - S.last < r.cooldown) return false;
  return flowCond(r.if, F, ctx);
}

/**
 * One step of a flow (dt s): the world's new events, noises and the group's moments read through ctx; the waits due go
 * on; the rules of its stage and of every stage tried (each trigger as it says); then the first edge out of its stage
 * whose `when` holds taken. Returns the effects for the host; F.directive is what the group's movement does now.
 */
export function stepFlow(F, dt = 0, ctx = {}) {
  const out = [];
  F.did = [];
  F.t += dt;
  F.since = F.t;
  if (!F.entered) F.stageT += dt;
  const events = ctx.events?.() ?? [];
  for (const ev of events) pushStageEvent(F, ev);
  // (the waits due)
  if (F.pending.length) {
    const due = F.pending.filter((p) => p.at <= F.t + 1e-9);
    F.pending = F.pending.filter((p) => p.at > F.t + 1e-9);
    for (const p of due) if (p.stage === F.stage || !F.flow.stages.some((s) => s.id === p.stage && s.rules.some((r) => r.id === p.src.rule))) runActs(p.list, p.i, F, ctx, out, p.src, p.ev, p.ids);
  }
  const entered = F.entered, first = F.first;
  F.entered = false;
  F.first = false;
  const moments = ctx.moments?.() ?? [];
  const S = F.flow.stages.find((s) => s.id === F.stage);
  const stageBefore = F.stage;
  const rules = [...(S?.rules ?? []).map((r) => [r, true]), ...F.flow.rules.map((r) => [r, false])];
  for (const [r, own] of rules) {
    if (F.stage !== stageBefore) break; // (an act moved it on: the new stage's rules next step)
    const on = r.on, st = rs(F, r);
    if (on.start) {
      if ((own ? entered : first) && ready(r, F, ctx)) fire(r, F, ctx, out, null);
    } else if (on.every > 0) {
      st.next ??= (own ? F.stageT : F.t) + on.every;
      const now = own ? F.stageT : F.t;
      if (now + 1e-9 >= st.next) {
        st.next = Math.max(st.next + on.every, now - on.every * 0.5);
        if (ready(r, F, ctx)) fire(r, F, ctx, out, null);
      }
    } else if (on.after != null) {
      const now = own ? F.stageT : F.t;
      if (!st.inStage && (F.strict ? now > on.after : now + 1e-9 >= on.after) && ready(r, F, ctx)) fire(r, F, ctx, out, null);
    } else if (on.seen) {
      const q = seenThing(ctx, on.seen, on.range);
      if (q && !st.was && ready(r, F, ctx)) {
        const ev = { type: 'seen', what: q.kind, p: q.p.slice(), id: q.id };
        pushStageEvent(F, ev);
        fire(r, F, ctx, out, ev);
      }
      st.was = !!q;
    } else if (on.heard) {
      const n = heardNoise(ctx, F, on.heard, on.range);
      if (n && ready(r, F, ctx)) {
        const ev = { type: 'heard', kind: n.kind, p: (n.guess ?? n.p).slice() };
        pushStageEvent(F, ev);
        fire(r, F, ctx, out, ev);
      }
    } else if (on.told !== undefined) {
      for (const ev of events) if (toldMatch(ev, ctx.name, on.told) && ready(r, F, ctx)) fire(r, F, ctx, out, ev);
    } else if (on.cue) {
      if (moments.includes(on.cue) && ready(r, F, ctx)) fire(r, F, ctx, out, { type: 'cue', cue: on.cue });
    } else if (on.event) {
      for (const ev of events) if (matchEvent(ev, on) && ev.flowRule !== r.id && ready(r, F, ctx)) fire(r, F, ctx, out, ev);
    } else if (on.when) {
      const now = flowCond(on.when, F, ctx);
      if (now && !st.was && ready(r, F, ctx)) fire(r, F, ctx, out, null);
      st.was = now;
    }
  }
  // (its edges: the first whose when holds)
  if (F.stage === stageBefore && !entered) {
    for (const e of F.flow.edges) {
      if (e.from !== F.stage) continue;
      if (flowCond(e.when, F, ctx)) {
        lit(F, `e:${e.id}`);
        goStage(F, e.to, out, e.id);
        break;
      }
    }
  }
  // (an event a rule emits carries it: that rule does not hear itself)
  for (const e of out) if (e.kind === 'emit' && e.rule) e.event.flowRule = e.rule;
  return out;
}

/**
 * A step, then again (dt 0, no new events) while it moved on to another stage, so that stage's start rules have run
 * too (at most 8 stages in a step): { out (all the effects), did (all the group acts that fired) }. A host that drives
 * the city by the graph (world/life/riot.js, life.js alarm) reads what to do from it.
 */
export function stepFlowSettled(F, dt = 0, ctx = {}) {
  const out = stepFlow(F, dt, ctx);
  const did = [...(F.did ?? [])];
  const quiet = { ...ctx, events: () => [], noises: () => [], moments: () => [] };
  for (let k = 0; k < 8 && out.some((e) => e.kind === 'stage') && F.entered; k++) {
    const more = stepFlow(F, 0, quiet);
    out.push(...more);
    did.push(...(F.did ?? []));
    if (!more.some((e) => e.kind === 'stage')) break;
  }
  F.did = did;
  return { out, did };
}

/**
 * A machine's moment told to its graph (WP-GROUPFLOW3): the run on to `now` on its own clock (F.clock; the first time,
 * no time on), an event of `type` (with `extra`) and settled: { out, did }. What a host driving a machine whose code
 * decides the moments (the police, the apes) does when the moment is the code's outcome (the car there, the man gone).
 */
export function flowTell(F, now, type, ctx = {}, extra = {}) {
  const dt = Math.max(0, now - (F.clock ?? now));
  F.clock = now;
  const ev = type ? [{ type, ...extra }] : [];
  return stepFlowSettled(F, dt, { ...ctx, events: () => ev });
}
/**
 * A choice of a machine's code put to its graph (WP-GROUPFLOW3): true when the graph is in stage `to` already, or is
 * there once told the moment (flowTell); false: the graph took no link there, and the code does not take the choice
 * (a group's copy without that link). With the preset graph, the graph takes every choice the code makes.
 */
export function flowGate(F, now, type, to, ctx = {}, extra = {}) {
  if (F.stage === to) return true;
  flowTell(F, now, type, ctx, extra);
  return F.stage === to;
}
/**
 * A choice of a machine's code that keeps it in its stage put to its graph (WP-GROUPFLOW6: the car chase's roadblock
 * and PIT, police.js crimeChoice): told the moment (flowTell), true when a rule of it fired an order act `order` (the
 * preset's pursuit stage: { on: { event: 'roadblock' }, do: [{ order: 'roadblock' }] }); false: no rule of the stage it
 * is in takes it (a group's copy without it), and the code does not take the choice.
 */
export function flowChoose(F, now, type, order, ctx = {}, extra = {}) {
  const { out } = flowTell(F, now, type, ctx, extra);
  return out.some((e) => e.kind === 'order' && e.order === String(order));
}

/** The nodes lit within the last `for` s (the editor's trace): node ids, and the stage's. */
export function litNodes(F, within = SENSE.firingFor) {
  const ids = Object.entries(F?.lit ?? {}).filter(([, t]) => F.t - t <= within).map(([id]) => id);
  return { ids, stage: F ? `s:${F.stage}` : null };
}
