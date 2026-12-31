/**
 * The pages' stages as files (FEAT-492, WP-PAGESCENES; the showcase audit's C2): what creatures.html and
 * test/pages/clouds.html set up was inline JS, now public/library/stages/<id>.stage.json (format fireSim.pageStage),
 * read here (only files/ imports public/) for the pages; the human lab's stage defaults a rules file
 * (src/files/rules/humanStage.json). The pages draw them through render/pageStage.js.
 *
 *   PAGE_STAGES                   { creatureStudio, fishReef, cloudsSky }
 *   HUMAN_STAGE                   human.html's stage defaults (background, camera, head, shadow, view)
 *   stageParams(stage, q)         a copy of the stage with the URL's numbers in it (its `params`: q a URLSearchParams)
 *
 * Pure: no three.js, no DOM.
 */
import CREATURE_STUDIO from '../../public/library/stages/creatureStudio.stage.json' with { type: 'json' };
import FISH_REEF from '../../public/library/stages/fishReef.stage.json' with { type: 'json' };
import CLOUDS_SKY from '../../public/library/stages/cloudsSky.stage.json' with { type: 'json' };
import HUMAN from './rules/humanStage.json' with { type: 'json' };

export const PAGE_STAGES = { creatureStudio: CREATURE_STUDIO, fishReef: FISH_REEF, cloudsSky: CLOUDS_SKY };
export const HUMAN_STAGE = HUMAN;

/** A URL value as its parameter's type: number (Number), vec ("x,y,z" → numbers), flag (a non-empty value: on, else off), a string else. */
function valueOf(P, raw) {
  if (P.type === 'number') return Number(raw);
  if (P.type === 'vec') return raw.split(',').map(Number);
  if (P.type === 'flag') return raw ? (P.on ?? true) : (P.off ?? 0);
  return raw;
}

/** Sets o's path (dotted; a `*` step every key there, and then only where the key already is) to v. */
function setPath(o, steps, v, wild = false) {
  const [k, ...rest] = steps;
  if (o == null || typeof o !== 'object') return;
  if (k === '*') {
    for (const x of Object.values(o)) setPath(x, rest, v, true);
    return;
  }
  if (!rest.length) {
    if (!wild || k in o) o[k] = Array.isArray(v) ? [...v] : v;
    return;
  }
  setPath(o[k], rest, v, wild);
}

/**
 * The stage with the URL's numbers in it: each of its params ({ key, path (or paths), type, on, off }) whose key the
 * URL has. A copy: the file's stays as it is.
 */
export function stageParams(stage, q) {
  const S = JSON.parse(JSON.stringify(stage));
  for (const P of stage.params ?? []) {
    if (!q?.has(P.key)) continue;
    const v = valueOf(P, q.get(P.key));
    for (const path of [].concat(P.path)) setPath(S, path.split('.'), v);
  }
  return S;
}
