/**
 * The scenes' groups as graphs (WP-GROUPGRAPH2, FEAT-448 stage 2 of 2: "the scenes we have then play from these scripts:
 * a scene's groups run their graphs"). A group placed in a scene (library/models/agentGroup.json: its definition in
 * params.def) whose definition has no behaviour graph, an old file's, is read as one: its old fields (the layer stack,
 * the patrol's route, the formation, the flee layer's distances) are what the graph's acts run, so it moves exactly as
 * before, and from then on it is a graph like any other (Play runs it through sim/groupFlows.js; the Groups editor shows
 * and changes it). files/sceneFile.js calls graphSceneGroups when a scene file is read (readSceneFile) and written
 * (toSceneFile): an old file opens, and is saved, with its groups' graphs.
 *
 *   groupGraphOf(def) → flow   the graph of a group's old fields:
 *       stage <its primary mode> (named by it: the route's points and order, the grazing's move-on, its formation)
 *         own:   on entering it, its own behaviour (behave 'layers': the same stack, route and formation)
 *         alarm: on the group's alarm (cue alarm: the first of them alerted, afraid) → stage alarmed
 *       stage alarmed (named by what reacts: its flee layer's distances, its men's own, its animals' own)
 *         react: on entering it, its own behaviour again (the reaction is its AI's: the flee layer, the squad's tactics)
 *         calm:  on the group's calm (cue calm: none of them alarmed any more) → back to the first stage
 *     The names and places: src/files/rules/groupFlow.json convert.
 *   needsGraph(def) → bool     a definition with no graph of its own (none, or not an object)
 *   graphSceneGroups(tree) → n  every placed group of a scene (its objects, their children, its places, any depth)
 *                               without a graph given the one of its old fields, in place → how many
 *
 * Pure: no three.js, no DOM. The format: docs/engine/editor/group-behaviour-graph.md#the-scenes-groups-as-graphs-wp-groupgraph2.
 */
import RULES from '../files/rules/groupFlow.json' with { type: 'json' };
import { normalizeFlow } from './groupFlow.js';

const C = RULES.convert;
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v, d) => (Number.isFinite(+v) ? +v : d);
const fmt = (s, o) => String(s).replace(/\{(\w+)\}/g, (_, k) => (o[k] ?? ''));

/** A layer of the stack switched on (an old stack's missing layer: its old switch). */
function layerOn(B, type) {
  const L = (Array.isArray(B.layers) ? B.layers : []).find((q) => q?.type === type);
  if (L) return L.on !== false;
  if (type === 'flee') return !!B.flee?.on;
  if (type === 'morale') return !!B.morale?.on;
  if (type === 'follow') return !!B.follow;
  return B.mode === type;
}
/** The primary mode: the first locomotion layer switched on (ai/groups.js primaryModeOf's reading), else its mode, else hold. */
export function primaryOf(B = {}) {
  const L = (Array.isArray(B.layers) ? B.layers : []).find((q) => q && q.on !== false && C.modes[q.type]);
  return L?.type ?? (C.modes[B.mode] ? B.mode : 'hold');
}
/** Its men (agents, a vessel's crew) or only animals. */
const hasMen = (def) => (Array.isArray(def.members) ? def.members : []).some((m) => isObj(m) && (m.agent || m.vessel || m.group));

/** The first stage's name: its mode and what it keeps (the route, the grazing), its formation. */
function modeName(def, mode) {
  const B = def.behaviour ?? {};
  let what = C.modes[mode] ?? mode;
  if (mode === 'patrol') {
    const n = Array.isArray(B.route) ? B.route.length : 0;
    what += n ? ` (${n} points, ${B.order ?? 'loop'})` : ' (its path in the scene)';
  } else if (mode === 'graze') what += ` (${num(B.graze?.moveOn, 25)} s)`;
  else if (mode === 'crew' && B.vehicle && B.vehicle !== 'none') what += ` (${B.vehicle})`;
  const F = def.formation;
  if (isObj(F) && F.shape) what += `, ${F.shape} ${num(F.spacing, 2)} m`;
  return what;
}

/** The graph of a group definition's old fields (see the module's head). */
export function groupGraphOf(def = {}) {
  const B = isObj(def.behaviour) ? def.behaviour : {};
  const mode = primaryOf(B);
  const id = mode === C.alarmed.id || mode === RULES.play.retreatStage ? `${mode}0` : mode;
  const on = ['tactics', 'patrol', 'crew', 'flock', 'graze', 'follow', 'hold', 'drill', 'flee', 'morale'].filter((t) => layerOn(B, t));
  const flee = layerOn(B, 'flee');
  const fleeL = (Array.isArray(B.layers) ? B.layers : []).find((q) => q?.type === 'flee')?.params ?? B.flee ?? {};
  const alarmName = flee ? fmt(C.alarmed.flee, { at: num(fleeL.at, 18), to: num(fleeL.to, 45) }) : hasMen(def) ? C.alarmed.men : C.alarmed.beasts;
  return normalizeFlow({
    version: 1,
    start: id,
    stages: [
      {
        id,
        name: modeName(def, mode),
        at: [C.x, C.y],
        rules: [
          { id: 'own', name: `Its own behaviour: ${on.join(', ') || mode}`, on: { start: true }, do: [{ behave: 'layers' }] },
          { id: 'alarm', name: 'Alarmed', on: { cue: 'alarm' }, do: [{ stage: C.alarmed.id }] },
        ],
      },
      {
        id: C.alarmed.id,
        name: alarmName,
        at: [C.x, C.y + C.dy],
        rules: [
          { id: 'react', name: 'Its own reaction', on: { start: true }, do: [{ behave: 'layers' }] },
          { id: 'calm', name: 'Calm again', on: { cue: 'calm' }, do: [{ stage: id }] },
        ],
      },
    ],
    rules: [],
    edges: [],
  });
}

/** A definition with no graph of its own. */
export const needsGraph = (def) => isObj(def) && !isObj(def.behaviour?.graph);

/** Every placed group of a scene tree without a graph given the one of its old fields (in place) → how many. */
export function graphSceneGroups(tree) {
  let n = 0;
  const seen = new Set();
  const walk = (x) => {
    if (!x || typeof x !== 'object' || seen.has(x)) return;
    seen.add(x);
    if (Array.isArray(x)) return void x.forEach(walk);
    if (x.type === 'agentGroup' && isObj(x.params) && needsGraph(x.params.def)) {
      const def = x.params.def;
      if (!isObj(def.behaviour)) def.behaviour = {};
      def.behaviour.graph = groupGraphOf(def);
      n++;
    }
    for (const k of Object.keys(x)) if (x[k] && typeof x[k] === 'object') walk(x[k]);
  };
  walk(tree);
  return n;
}
