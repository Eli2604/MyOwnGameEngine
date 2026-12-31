/**
 * The look bench (AAA roadmap A0; docs/engine/rendering/look-bench.md): fixed shots of the teaser, the Rig's close-ups
 * and three outdoor scenes, shot at every quality tier before and after each roadmap step (scripts/lookBench.mjs), the
 * runs compared side by side (tools/lookBench.html). The shot list is data: src/files/rules/lookBench.json.
 *
 * A shot opened by a link: index.html?bench=<shot>&tier=<tier>. The shot's own page parameters (its scene or project,
 * the Rig's mode, the quality held, the fixed clock, the bare view) are filled in where the link leaves them out
 * (pageQuery), so main.js's own parameters do the loading; once the scene has settled ui/lookBench.js puts the camera,
 * the time and the weather where the shot says, holds the world still and says so (window.lookBench.ready).
 *
 *   parseBench('?bench=pasture&tier=high')   -> { shot, tier, camera, target, fov, time, weather, … } | { error } | null
 *   pageQuery('?bench=pasture&tier=high')    -> URLSearchParams with the shot's page parameters
 *   benchUrl('http://localhost:5173', shot, 'high') -> the full link the script opens
 *   benchUrl(base, shot, 'high', { gpu: 'webgpu' })  -> the same on the WebGPU path (render/gpuPath.js; FEAT-332)
 *   shotTiers(shot)                          -> the tiers it is shot at
 *   benchAgent(agent, { kit, looks, name })  -> a Rig close-up's agent: the example's, the shot's kit and looks over it
 *
 * Pure: no DOM, no three.js (node's tests and the script import it).
 */
import RULES from '../files/rules/lookBench.json' with { type: 'json' };

export const BENCH = RULES;

/** A time of day 'h:mm' (or 'hh') → hours (17.2), else null. */
export function hoursOf(s) {
  const m = /^(\d{1,2})(?::(\d{2}))?$/.exec(String(s ?? '').trim());
  if (!m) return null;
  const h = Number(m[1]), min = Number(m[2] ?? 0);
  if (h > 23 || min > 59) return null;
  return h + min / 60;
}

/** A shot by its id. */
export const shotOf = (id, rules = RULES) => rules.shots.find((s) => s.id === id) ?? null;

/** The tiers a shot is shot at: its list, or every tier ('all'). */
export function shotTiers(shot, rules = RULES) {
  const t = shot?.tiers ?? 'all';
  return t === 'all' ? [...rules.tiers] : rules.tiers.filter((x) => t.includes(x));
}

/** The page parameters a shot needs to be loaded at a tier (its scene, the mode, the quality, the clock, the bare view). */
export function pageParams(shot, tier) {
  const p = {};
  if (shot.kind === 'rig') {
    // (the Rig's stage in the editor's page: its panel hidden, its clock held at 0, ui/lookBench.js frames the figure)
    Object.assign(p, { mode: 'rig', nopanel: '1', t: '0' });
  } else {
    if (shot.project) p.project = shot.project;
    else p.scenario = shot.scenario;
    // (main.js: the sky's clock held at the shot's time; the 3D view alone, the panels hidden)
    if (shot.time) Object.assign(p, { time: shot.time, clock: 'fixed' });
    p.shot = '1';
  }
  p.quality = tier;
  return p;
}

/**
 * The link that opens a shot at a tier: base (the dev server's address) + index.html + its parameters + bench and tier.
 * extra: more page parameters passed through as they are ({ gpu: 'webgpu' }: the WebGPU path, render/gpuPath.js).
 */
export function benchUrl(base, shot, tier, extra = {}) {
  const q = new URLSearchParams({ ...pageParams(shot, tier), ...extra, bench: shot.id, tier });
  return `${String(base).replace(/\/+$/, '')}/index.html?${q}`;
}

/** A link's parameters with its bench shot's page parameters filled in where it leaves them out (main.js reads these). */
export function pageQuery(search, rules = RULES) {
  const q = new URLSearchParams(search ?? '');
  const id = q.get('bench');
  const shot = id ? shotOf(id, rules) : null;
  if (!shot) return q;
  const tier = rules.tiers.includes(q.get('tier')) ? q.get('tier') : rules.tiers.includes(q.get('quality')) ? q.get('quality') : null;
  const own = pageParams(shot, tier ?? 'high');
  if (!tier) delete own.quality;
  // (a scene named by the link wins: no second scene key from the shot)
  const named = q.has('scenario') || q.has('project') || q.has('scene');
  for (const [k, v] of Object.entries(own)) {
    if (named && (k === 'scenario' || k === 'project')) continue;
    if (!q.has(k)) q.set(k, v);
  }
  return q;
}

const vec3 = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const clone = (v) => JSON.parse(JSON.stringify(v));

/**
 * A Rig close-up's agent (editor.js benchFigure): a copy of the example agent with the shot's own kit and looks over
 * its (the kit's gear merged too: { helmet: false, gear: { face: 'none', headset: false } } bares the head of a
 * soldier, whose kit's face otherwise wears the sunglasses and whose head the headset), renamed when name is given.
 * The agent passed is not changed.
 */
export function benchAgent(agent, { kit = null, looks = null, name = null } = {}) {
  const copy = clone(agent);
  if (typeof name === 'string' && name) copy.name = name;
  if (isObj(kit)) {
    const { gear, ...rest } = kit;
    copy.kit = { ...(copy.kit ?? {}), ...rest };
    if (isObj(gear)) copy.kit.gear = { ...(copy.kit.gear ?? {}), ...gear };
  }
  if (isObj(looks)) copy.looks = { ...(copy.looks ?? {}), ...looks };
  return copy;
}

/**
 * A rig shot's depth of field (WP-PORTRAIT; its dof in the shot list): { on, fstop, focus ('auto': the figure's eyes, or m) },
 * or null where the shot has none. Its focal length is the shot's fov's (render/depthOfField.js lensFocal).
 */
export function benchDof(d) {
  if (!isObj(d)) return null;
  const fstop = Number.isFinite(d.fstop) && d.fstop > 0 ? d.fstop : 2.8;
  const focus = Number.isFinite(d.focus) && d.focus > 0 ? d.focus : 'auto';
  return { on: d.on !== false, fstop, focus };
}

/**
 * The bench a link asks for: null (no ?bench), { error } (an unknown shot or tier), or the shot as the page applies it:
 * { id, kind, tier, camera, target, fov, time (hours), weather, figure, view, framing, turn, distance, kit, looks,
 * studio, dof, settle } (kit, looks: a close-up's own over its agent's, benchAgent; else null).
 * The tier: ?tier=, else ?quality=, else the first of the rules' (ultra).
 */
export function parseBench(search, rules = RULES) {
  const q = new URLSearchParams(search ?? '');
  const id = q.get('bench');
  if (!id) return null;
  const shot = shotOf(id, rules);
  if (!shot) return { error: `no bench shot "${id}" (src/files/rules/lookBench.json)` };
  const asked = q.get('tier') ?? q.get('quality');
  if (asked && !rules.tiers.includes(asked)) return { error: `no tier "${asked}" (${rules.tiers.join(', ')})` };
  const tier = asked ?? rules.tiers[0];
  const out = { id: shot.id, kind: shot.kind, tier, fov: Number.isFinite(shot.fov) ? shot.fov : null, settle: { ...rules.settle } };
  if (shot.kind === 'rig') {
    Object.assign(out, {
      figure: shot.figure,
      view: shot.view ?? 'figure',
      framing: shot.framing ?? 'full',
      turn: shot.turn ?? 0,
      distance: shot.distance ?? null,
      kit: isObj(shot.kit) ? clone(shot.kit) : null,
      looks: isObj(shot.looks) ? clone(shot.looks) : null,
      studio: { ...rules.studio },
      // (WP-PORTRAIT: the shot's depth of field, its lens on the Rig's stage: render/depthOfField.js; null: the Rig's own, off)
      dof: benchDof(shot.dof),
    });
  } else {
    Object.assign(out, {
      camera: vec3(shot.camera) ? [...shot.camera] : null,
      target: vec3(shot.target) ? [...shot.target] : null,
      time: hoursOf(shot.time),
      weather: { ...(shot.weather ?? {}) },
      // (the seconds the world is run on before the shot, held from the page's loop: a fire lit at the start standing up)
      worldSec: Number.isFinite(shot.worldSec) && shot.worldSec > 0 ? shot.worldSec : 0,
    });
  }
  return out;
}

/**
 * Two runs side by side (tools/lookBench.html): a row per shot and tier of the rules (filtered by group and tier), each
 * side the run's picture file or null (not shot, or failed). runs: their run.json ({ dir, pictures: [{ shot, tier, file }] }).
 * ref: RayEngine's reference of the shot and tier (FEAT-331, scripts/rayRef.mjs: run.json's `references`), the after
 * run's, else the before run's: { run, png, stats, diff, all, matched, cells } (paths from bench/), or null.
 */
export function compareRows(a, b, { group = null, tier = null } = {}, rules = RULES) {
  const pic = (run, shot, t) => run?.pictures?.find((p) => p.shot === shot && p.tier === t) ?? null;
  const refIn = (run, shot, t) => {
    const r = run?.references?.find((x) => x.shot === shot && x.tier === t && x.png);
    if (!r) return null;
    const at = (f) => (f ? `${run.dir}/${f}` : null);
    return { run: run.dir, png: at(r.png), stats: at(r.stats), diff: at(r.diff), all: r.all ?? null, matched: r.matched ?? null, cells: r.cells ?? null };
  };
  const rows = [];
  for (const s of rules.shots) {
    if (group && s.group !== group) continue;
    for (const t of shotTiers(s, rules)) {
      if (tier && t !== tier) continue;
      const pa = pic(a, s.id, t), pb = pic(b, s.id, t);
      rows.push({ shot: s.id, group: s.group, tier: t, a: pa ? `${a.dir}/${pa.file}` : null, b: pb ? `${b.dir}/${pb.file}` : null, ref: refIn(b, s.id, t) ?? refIn(a, s.id, t) });
    }
  }
  return rows;
}
