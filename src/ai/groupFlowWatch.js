/**
 * The city's and the animals' machines running now, each in the stage of its graph (WP-GROUPFLOW2, FEAT-449): the
 * Groups editor's 👁 Watch (editor/groups/flowEditor.js) lists them for the preset shown and marks the stage the one
 * picked is in. Pure: reads the world, changes nothing (no three.js, no DOM).
 *
 *   flowInstances(src, preset) → [{ id, label, stage, flow }]
 *     src: the simulation ({ world }) or its world; preset: an id of ai/groupFlowPresets.js FLOW_PRESETS.
 *     stage: the id of the graph's stage it is in (the presets' stage ids); flow: its graph's run when the graph drives
 *     it (a riot's riot.flow, a danger's I.flow, a crime's C.flow, an ape troop's T.flow (WP-GROUPFLOW3): its lit nodes
 *     marked too), else null (its code's own state, mapped).
 *   stageOfCrime(C) → the police graph's stage of a crime (its graph's stage; else police.json stages' states)
 *   groupInstances(src, groupId) → [{ id, label, stage, flow }]   (WP-GROUPFLOW5) a group of the library placed in the
 *     scene playing, running its own graph (sim/groupFlows.js w.groupFlows): each placing, its stage and its run
 */
import ALARM_RULES from '../files/rules/cityAlarm.json' with { type: 'json' };
import POLICE_RULES from '../files/rules/police.json' with { type: 'json' };

const POLICE_STAGE = new Map(POLICE_RULES.stages.flatMap((s) => (s.states ?? []).map((q) => [q, s.id])));
/** How long a finished one stays listed (s of its clock). */
const KEEP = 60;
const FIGHT = new Set(['engage', 'attack', 'combat', 'fight', 'charge']);
const FLIGHT = new Set(['flee', 'retreat', 'withdraw']);

/** The police graph's stage of a crime (its state; a car chase by its pursuit's). */
export function stageOfCrime(C) {
  if (!C) return null;
  if (C.flow?.stage) return C.flow.stage;
  if (C.state === 'pursuit' && C.pursuit?.state && C.pursuit.state !== 'chase') return POLICE_STAGE.get(C.pursuit.state) ?? 'pursuit';
  return POLICE_STAGE.get(C.state) ?? 'crime';
}

/** A group's placings running its own graph in the world now (sim/groupFlows.js), by the library group's id. */
export function groupInstances(src, groupId) {
  const w = src?.world ?? src;
  if (!w || !groupId) return [];
  return (w.groupFlows ?? [])
    .filter((g) => g.groupId === groupId)
    .map((g, k) => {
      const all = [...(g.men ?? []), ...(g.dogs ?? []), ...(g.animals ?? [])];
      const up = all.filter((m) => !m.dead).length;
      return { id: `group${k}:${g.name}`, label: `${g.name}: ${up} of ${all.length}`, stage: g.run.stage, flow: g.run };
    });
}

/** The machines of `preset` running in the world now. */
export function flowInstances(src, preset) {
  const w = src?.world ?? src;
  if (!w) return [];
  const city = w.city ?? null;
  const now = w.time ?? 0;
  switch (preset) {
    case 'riot':
      return (city?.riots ?? []).map((r) => {
        const n = (r.crowd ?? []).filter((a) => a.state === 'crowd' || a.state === 'loot').length;
        return { id: `riot${r.id}`, label: `Riot ${r.id}: ${n} of ${r.size} in it, ${r.arrests ?? 0} arrests`, stage: r.flow?.stage ?? r.phase, flow: r.flow ?? null };
      });
    case 'alarm': {
      const A = ALARM_RULES.alarm;
      return (city?.incidents ?? [])
        .filter((I) => city.t - I.t < A.dangerFor + KEEP)
        .map((I) => ({
          id: `danger${I.id}`,
          label: `${I.why ?? I.kind} (${I.kind} ${I.id})`,
          stage: I.flow?.stage ?? (city.t - I.t >= A.dangerFor ? 'over' : I.taken ? 'taken' : I.callN ? 'called' : 'danger'),
          flow: I.flow ?? null,
        }));
    }
    case 'police':
      return (city?.police?.crimes ?? [])
        .filter((C) => C.state !== 'planned' && (!C.closed || city.t - (C.t ?? 0) < KEEP * 10))
        .map((C) => ({ id: `crime${C.id}`, label: `${C.kind} ${C.id}${C.unit ? ` (unit ${C.unit.id})` : ''}`, stage: stageOfCrime(C), flow: C.flow ?? null }));
    case 'gangs': {
      // (the groups of the world's men: by their group's name; fighting if one of them is, broken if one flees)
      const by = new Map();
      for (const e of w.enemies ?? []) {
        if (!e.group || e.dead) continue;
        const k = typeof e.group === 'string' ? e.group : e.group.name ?? 'group';
        if (!by.has(k)) by.set(k, []);
        by.get(k).push(e);
      }
      return [...by].map(([k, men]) => ({
        id: `group:${k}`,
        label: `${k} (${men.length})`,
        stage: men.some((e) => FIGHT.has(e.state)) ? 'fight' : men.some((e) => FLIGHT.has(e.state)) ? 'flight' : 'turf',
        flow: null,
      }));
    }
    case 'apes':
      return (w.apeTroops ?? []).map((T, k) => ({
        id: `troop${T.id ?? k}`,
        label: `A ${T.species ?? 'gorilla'} troop ${T.id ?? k} (${(T.members ?? []).filter((m) => !m.dead).length})`,
        stage: T.flow?.stage ?? (T.mode === 'alarm' && T.leader?.act?.kind === 'display' ? 'display' : T.mode ?? 'forage'),
        flow: T.flow ?? null,
      }));
    case 'wolves':
      return Object.values(w.packs ?? {}).map((P) => {
        const live = (P.members ?? []).filter((d) => !d.dead);
        const stage = live.some((d) => d.fear && now < d.fear.until)
          ? 'off'
          : live.some((d) => d.anim === 'bite')
          ? 'kill'
          : live.some((d) => d.hunting)
          ? 'hunt'
          : live.some((d) => d.howlUntil != null && now < d.howlUntil)
          ? 'howl'
          : live.length && live.every((d) => d.asleep)
          ? 'den'
          : 'roam';
        return { id: `pack:${P.key}`, label: `The ${P.key} pack (${live.length})`, stage, flow: null };
      });
    case 'herd':
      return Object.values(w.herds ?? {}).map((H) => {
        const live = (H.members ?? []).filter((b) => !b.dead);
        const afraid = live.filter((b) => b.fear && now < b.fear.until);
        const stage = afraid.length
          ? afraid.every((b) => b.anim === 'alert')
            ? 'lookBack'
            : 'flight'
          : (H.alert && now < H.alert.until) || live.some((b) => b.alert && now < b.alert.until)
          ? 'alert'
          : 'graze';
        return { id: `herd:${H.key}`, label: `${String(H.key).split(':').pop()} (${live.length})`, stage, flow: null };
      });
    default:
      return [];
  }
}
