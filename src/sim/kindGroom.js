/**
 * A kind's groom over its hide (WP-FUR, AAA-10's fur half: "hoofed beasts, the fox, apes and monkeys have no groom of
 * their own"). The hoofed beasts' and the fox's hide (render/beasts.js) and the apes' and monkeys' sculpts
 * (render/apes.js, render/monkeys.js) drew their shells from their body file's own hair alone; now each vertex takes
 * its kind's groom, kept in its creature's 📦 library entry (files/creatureCoats.js):
 *
 *   coats.<coat>.groom   the coat's regions (sim/groom.js: length, density, clump, curl, lie, the colours at the root
 *                        and the tip, a pattern), the same the guard-hair cards read (sim/coatCards.js)
 *   groomFlow            the way the coat lies by region in the creature's rest frame (+z its nose, +y up), over the
 *                        defaults in src/files/rules/fur.json flow: a horse's legs down, its body back to the tail
 *
 * Pure (no three.js): render/beasts.js and render/apes.js put the arrays on their shells' geometry.
 *
 *   hideRegions(src, boneNames, regions, bare)   each vertex's region by the bone that carries it most (null: bare)
 *   hideGroom(src, names, regions, flows)        → { groom (n × 4: length ×, density, the tip's shade, 0), flow (n × 3:
 *                                                  the lean along the surface, × the region's lie), paint (WP-APEFUR: n × 4,
 *                                                  a zone of its own's root colour (linear) and how much it wins, or null) }
 *   flowLean(n, flow, lie)                       the strand's lean at a normal (the flow on the surface, × lie)
 *   kindFlows(flow)                              the kind's flows over the rules' defaults
 *   tipShade(region)                             the tip's shade over the root's by luminance (within the rules')
 *   kindGroomGaps(entry)                         what a kind's entry lacks of a groom of its own ([]: none)
 *   beastGroom(kindGroom, kindFlow, own)         a beast's groom: its kind's coat's, the animal's own over it field by
 *                                                field (WP-GROOM2) → { groom, flow, own }
 *   ownGroomKey(own)                             the key of what the shells read of an animal's own groom ('': none)
 */
import FUR_RULES from '../files/rules/fur.json' with { type: 'json' };
import { hexRGB } from './groom.js';
import { regionOfBone, vertexRegion } from './coatCards.js';
import { coatAt, coatKey } from './coatZones.js';
import { HAIR_MASK } from './hairMask.js';

export { FUR_RULES };
const HIDE = FUR_RULES.hide;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

/** The kind's flows (its entry's groomFlow) over the rules' defaults, each normalized. */
export function kindFlows(flow = null) {
  const out = {};
  for (const [k, v] of Object.entries({ ...FUR_RULES.flow, ...(flow && typeof flow === 'object' ? flow : {}) })) {
    if (k === 'about' || !Array.isArray(v) || v.length !== 3 || !v.every(Number.isFinite)) continue;
    const l = Math.hypot(v[0], v[1], v[2]);
    if (l > 1e-6) out[k] = [v[0] / l, v[1] / l, v[2] / l];
  }
  return out;
}

/** The strand's lean at the normal n (unit): the flow laid on the surface (its part along n taken out), × lie. [0, 0, 0] where the flow is along n. */
export function flowLean(n, flow, lie = 0.6) {
  const d = flow[0] * n[0] + flow[1] * n[1] + flow[2] * n[2];
  const t = [flow[0] - d * n[0], flow[1] - d * n[1], flow[2] - d * n[2]];
  const l = Math.hypot(t[0], t[1], t[2]);
  if (l < 1e-6) return [0, 0, 0];
  const k = clamp(lie, 0, 1) / l;
  return [t[0] * k, t[1] * k, t[2] * k];
}

const lum = (c) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2] + 1e-4;
/** The tip's shade over the root's by luminance (a tipped coat's darker tips), within the rules' tipMin..tipMax. */
export function tipShade(r) {
  const a = hexRGB(r?.root), b = hexRGB(r?.tip);
  let k = a && b ? lum(b) / lum(a) : 1;
  if (r?.pattern === 'tipped') k *= 0.7;
  return clamp(k, HIDE.tipMin, HIDE.tipMax);
}

/**
 * Each vertex's region: src { count, skinIndex, skinWeight (n × 4), normal (n × 3) } (arrays), boneNames (by index),
 * regions (the groom's), bare(i) (true: none there). The bone carrying it most names it (sim/coatCards.js
 * regionOfBone), the belly pale, the neck's top a mane (vertexRegion). → [name | null].
 */
export function hideRegions(src, boneNames, regions, bare = null) {
  const byBone = boneNames.map((b) => regionOfBone(b));
  const out = new Array(src.count);
  for (let i = 0; i < src.count; i++) {
    if (bare && bare(i)) {
      out[i] = null;
      continue;
    }
    let best = 0, bw = -1;
    for (let s = 0; s < 4; s++) {
      const w = src.skinWeight[i * 4 + s];
      if (w > bw) (bw = w), (best = src.skinIndex[i * 4 + s]);
    }
    out[i] = vertexRegion(byBone[best] ?? null, src.normal[i * 3 + 1], regions);
  }
  return out;
}

/**
 * The groom over a hide: src { count, normal (n × 3, the rest frame's), own(i) (the hide's own hair length there),
 * long(i) (its own long hair: a mane's, a tail's, kept as it is) }, names (hideRegions'), regions (the groom's: each
 * { len, dens, lie, root, tip, pattern }), flows (kindFlows'). Each region's length over its hide's own (the mean of its
 * vertices' own lengths): the length the kind's file gives, its variation within the region the hide's; its density;
 * the tip's shade; the lean of its flow × its lie. A vertex of no region (bare) or of long hair: as the hide has it.
 * WP-FURBRUSH (the user's 657): src.zones (sim/coatZones.js coatZones of the groom) and src.rest(i) (the vertex's rest point): the
 * coat shaved or grown back where painted (its length × g^lenPow, density × min(1, g × densGain); a mane's too), and a zone of its
 * own winning there its length (over the hide's own) and density; WP-APEFUR (FEAT-377): its colours too, as paint (its root,
 * linear, × how much it wins: min(1, its grow × densGain)) and the tip's shade by its tip over its root.
 * → { groom: Float32Array(n × 4), flow: Float32Array(n × 3), regions: { name: { k, n } }, paint: Float32Array(n × 4) | null }.
 */
export function hideGroom(src, names, regions, flows) {
  const n = src.count;
  const sum = {}, cnt = {};
  for (let i = 0; i < n; i++) {
    const r = names[i];
    if (!r || src.long?.(i)) continue;
    const o = src.own(i);
    if (!(o > 0)) continue;
    sum[r] = (sum[r] ?? 0) + o;
    cnt[r] = (cnt[r] ?? 0) + 1;
  }
  const K = {};
  for (const r of Object.keys(cnt)) {
    const g = regions?.[r];
    K[r] = { k: g && g.len > 0 ? clamp(g.len / (sum[r] / cnt[r]), HIDE.lenMin, HIDE.lenMax) : 1, n: cnt[r], tip: tipShade(g), dens: g ? clamp(g.dens ?? 1, 0, 1) : 1 };
  }
  const groom = new Float32Array(n * 4);
  const flow = new Float32Array(n * 3);
  const nv = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const r = names[i];
    const g = r ? regions?.[r] : null;
    if (!g || src.long?.(i)) {
      groom.set([1, 1, 1, 0], i * 4);
      continue;
    }
    const k = K[r] ?? { k: 1, tip: tipShade(g), dens: clamp(g.dens ?? 1, 0, 1) };
    groom.set([k.k, k.dens, k.tip, 0], i * 4);
    nv[0] = src.normal[i * 3];
    nv[1] = src.normal[i * 3 + 1];
    nv[2] = src.normal[i * 3 + 2];
    const l = Math.hypot(nv[0], nv[1], nv[2]) || 1;
    nv[0] /= l;
    nv[1] /= l;
    nv[2] /= l;
    const f = flows[r] ?? flows.trunk;
    if (f) flow.set(flowLean(nv, f, g.lie ?? 0.6), i * 3);
  }
  const paint = src.zones && src.rest ? zonesOnHide(src, groom) : null;
  return { groom, flow, regions: K, paint };
}
const lin = (c) => Math.pow(c, 2.2);
/**
 * (WP-FURBRUSH) The painted zones over a hide's groom (hideGroom's, n × 4: length ×, density, tip, 0), in place. WP-APEFUR: → the
 * zones' own colours (n × 4: rgb linear, the weight) where one of its own with colours wins, or null (none).
 */
function zonesOnHide(src, groom) {
  const G = HAIR_MASK.creature.grow, at = {};
  let paint = null;
  for (let i = 0; i < src.count; i++) {
    const o = src.own(i);
    if (!(o > 0)) continue;
    coatAt(src.zones, src.rest(i), at);
    if (at.z) {
      const R = at.z.R;
      groom[i * 4] = clamp(R.len / o, HIDE.lenMin, HIDE.lenMax);
      groom[i * 4 + 1] = clamp(R.dens, 0, 1) * Math.min(1, at.gz * G.densGain);
      const c = at.z.root;
      if (c) {
        paint ??= new Float32Array(src.count * 4);
        paint.set([lin(c[0]), lin(c[1]), lin(c[2]), Math.min(1, at.gz * G.densGain)], i * 4);
        const t = at.z.tip;
        if (t) groom[i * 4 + 2] = clamp(lum(t) / lum(c), HIDE.tipMin, HIDE.tipMax);
      }
    } else if (at.g < 1) {
      groom[i * 4] *= at.g ** G.lenPow;
      groom[i * 4 + 1] *= Math.min(1, at.g * G.densGain);
    }
  }
  return paint;
}

/** The regions a kind's groom must give (its trunk, legs and head at least). */
export const KIND_GROOM_REGIONS = ['trunk', 'leg', 'head'];
/**
 * What a kind's library entry lacks of a groom of its own (the tests: every hoofed beast, the fox, the apes and
 * monkeys): a coat with a groom whose trunk, legs and head each have a length, a density and colours at the root and
 * the tip, and its flow (groomFlow) by region. → ['…'] the gaps ([]: a groom of its own).
 */
export function kindGroomGaps(E) {
  const gaps = [];
  const C = E?.coats;
  if (!C || typeof C !== 'object' || !Object.keys(C).length) return ['no coats'];
  for (const [name, c] of Object.entries(C)) {
    const R = c?.groom?.regions;
    if (!R) {
      gaps.push(`${name}: no groom`);
      continue;
    }
    for (const r of KIND_GROOM_REGIONS) {
      const g = R[r];
      if (!g) gaps.push(`${name}.${r}: none`);
      else {
        if (!(g.len > 0)) gaps.push(`${name}.${r}: no length`);
        if (!(g.dens > 0)) gaps.push(`${name}.${r}: no density`);
        if (!hexRGB(g.root) || !hexRGB(g.tip)) gaps.push(`${name}.${r}: no colours`);
      }
    }
  }
  const F = E.groomFlow;
  if (!F || typeof F !== 'object') gaps.push('no groomFlow');
  else for (const r of KIND_GROOM_REGIONS) if (!Array.isArray(F[r]) || F[r].length !== 3) gaps.push(`groomFlow.${r}: none`);
  return gaps;
}

/* ---------- a beast's groom: its kind's coat's, its own over it (WP-GROOM2) ---------- */

/** The fields of a region an animal's own groom may set over its kind's coat (sim/groom.js cleanRegion's). */
export const GROOM_FIELDS = ['len', 'dens', 'clump', 'curl', 'lie', 'root', 'tip', 'pattern', 'patCol'];
const isObj = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
const isFlow = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
/** An animal's own flow: its groom's `flow` (sim/groom.js normalizeGroom keeps it for an animal) or `groomFlow` (an entry's name). */
const ownFlowOf = (own) => (isObj(own?.flow) ? own.flow : isObj(own?.groomFlow) ? own.groomFlow : null);

/**
 * A beast's groom (WP-GROOM2, AAA-10's Left: "a beast's groom its kind's coat's, not the animal's own"): its kind's coat's
 * (kindGroom: the library entry's coats.<coat>.groom; kindFlow: its groomFlow) by default, the animal's own groom (own:
 * a.groom, a scene's or an agent's, brushed in the Rig) over it, each region's fields only where the own one sets them
 * (a breed's or an individual's longer trunk keeps its kind's colours, its legs, its head). The brushes' grid and the
 * hand-edited guides: the own one's where it has them, else the kind's. The flow by region: the own one's over the
 * kind's. Unchecked here: sim/groom.js resolveGroom cleans the groom, kindFlows the flow.
 * → { groom: { v: 1, regions, cells?, h?, guides? } | null (neither has one), flow: { region: [x, y, z] } | null, own: whether the animal's own set anything }.
 */
export function beastGroom(kindGroom = null, kindFlow = null, own = null) {
  const K = isObj(kindGroom) ? kindGroom : null, O = isObj(own) ? own : null;
  const regions = {};
  let set = false;
  for (const [r, v] of Object.entries(K?.regions ?? {})) if (isObj(v)) regions[r] = { ...v };
  for (const [r, v] of Object.entries(O?.regions ?? {})) {
    if (!isObj(v)) continue;
    const o = (regions[r] ??= {});
    for (const f of GROOM_FIELDS) if (v[f] !== undefined) (o[f] = v[f]), (set = true);
  }
  let groom = null;
  if (K || O) {
    groom = { v: 1, regions };
    const cells = typeof O?.cells === 'string' && O.cells.length ? O : typeof K?.cells === 'string' && K.cells.length ? K : null;
    if (cells) (groom.cells = cells.cells), cells.h !== undefined && (groom.h = cells.h), cells === O && (set = true);
    const guides = O?.guides ?? K?.guides;
    if (guides) groom.guides = guides;
    // (WP-FURBRUSH: the animal's painted zones, its own alone: a kind's coat has none)
    if (isObj(O?.zones) && Object.keys(O.zones).length) (groom.zones = O.zones), (set = true);
  }
  const flow = {};
  for (const [r, v] of Object.entries(isObj(kindFlow) ? kindFlow : {})) if (isFlow(v)) flow[r] = v;
  for (const [r, v] of Object.entries(ownFlowOf(O) ?? {})) if (isFlow(v)) (flow[r] = v), (set = true);
  return { groom, flow: Object.keys(flow).length ? flow : null, own: set };
}

/**
 * The key of what a beast's shells and cards read of an animal's own groom (its regions' fields and its flow; not its
 * brushes' grid, which the hide's shells do not read): one set of them per key (render/beasts.js setBeastGroom). '': none.
 */
export function ownGroomKey(own) {
  if (!isObj(own)) return '';
  const R = {};
  for (const r of Object.keys(own.regions ?? {}).sort()) {
    const v = own.regions[r];
    if (!isObj(v)) continue;
    const o = {};
    for (const f of GROOM_FIELDS) if (v[f] !== undefined) o[f] = v[f];
    if (Object.keys(o).length) R[r] = o;
  }
  const F = {};
  const of = ownFlowOf(own) ?? {};
  for (const r of Object.keys(of).sort()) if (isFlow(of[r])) F[r] = of[r];
  // (WP-FURBRUSH: its painted zones: the hide's shells read them)
  const Z = coatKey(isObj(own.zones) ? own.zones : null);
  if (!Object.keys(R).length && !Object.keys(F).length && !Z) return '';
  return JSON.stringify(Z ? [R, F, Z] : [R, F]);
}
