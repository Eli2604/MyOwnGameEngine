import { FIGURE_FILE, figureFile, figureFileNow, readFigure } from './figureFile.js';

/**
 * The creatures' figures read (FEAT-200, PLAN3 GY), each once: figure.glb beside the 📦 library object
 * (objects/figureFile.js). No three.js here: the sculpt worker (render/creatureSculpt.worker.js) imports the apes'
 * and monkeys' anatomy, which reads its sculpt prims through it. Node reads the project's folder at once; a page asks
 * for it and has it a frame or more later (render/partFigures.js re-exports these for the creatures of parts).
 *
 *   partFigure(id)            → the figure read, or null while it is coming (asked for here)
 *   partFigureSettled(id)     → read, or given up on for now
 *   partFiguresReady(ids)     → Promise (every one read, or given up on)
 *   figuresPending()          → [{ id, s }] the figures asked for and not yet in (not a retry), s: seconds out
 */

const FIGURES = new Map(); // id → its figure read | a Promise of it | Error (asked again after RETRY_MS)
const RETRY_MS = 5000;

/** A creature's figure of parts (public/library/objects/<id>/figure.glb), or null while it is coming. */
export function partFigure(id) {
  const f = FIGURES.get(id);
  if (f && !(f instanceof Promise) && !(f instanceof Error)) return f;
  if (f instanceof Error && !(Date.now() - (f.at ?? 0) > RETRY_MS)) return null;
  if (!f || f instanceof Error) {
    const now = figureFileNow(id, FIGURE_FILE);
    if (now) {
      const r = readFigure(now);
      FIGURES.set(id, r);
      return r;
    }
    const retry = f instanceof Error;
    const p = figureFile(id, FIGURE_FILE)
        .then((b) => {
          const r = readFigure(b);
          FIGURES.set(id, r);
          return r;
        })
        .catch((e) => {
          console.warn(`[creatures] ${id}/${FIGURE_FILE} was not read`, e);
          const E = e instanceof Error ? e : new Error(String(e));
          E.at = Date.now();
          FIGURES.set(id, E);
          return null;
        });
    // (asked again after it failed: still given up on while the retry is out, or a scene said ready with it would say
    // its files are not in every RETRY_MS, PLAN3 leftover: the reef's and the harbour's files:false)
    if (retry) RETRYING.add(p);
    ASKED.set(p, Date.now());
    FIGURES.set(id, p);
  }
  return null;
}
const RETRYING = new WeakSet();
const ASKED = new WeakMap(); // a figure's request → when it was asked

/** The figures a scene waits on: asked for, not yet in (nor given up on). → [{ id, s: seconds out }] (main.js filesPending). */
export function figuresPending(now = Date.now()) {
  const out = [];
  for (const [id, f] of FIGURES) if (f instanceof Promise && !RETRYING.has(f)) out.push({ id, s: Math.round((now - (ASKED.get(f) ?? now)) / 100) / 10 });
  return out;
}

/** Is it read, or given up on for now (a scene does not wait on a file that failed, nor on its retry)? */
export const partFigureSettled = (id) => {
  const f = FIGURES.get(id);
  return !!f && (!(f instanceof Promise) || RETRYING.has(f));
};

/** These figures read (a scene's creatures asked for at once). → Promise. */
export function partFiguresReady(ids) {
  return Promise.all([...new Set(ids)].map((id) => (partFigure(id), FIGURES.get(id))));
}
