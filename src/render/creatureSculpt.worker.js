import { SCULPT_KINDS } from './creatureSculpt.js';

/**
 * Sculpting the creatures off the main thread (render/creatureSculpt.js; render/apes.js and
 * render/monkeys.js ask, a level of detail at a time): { id, kind, build, k, data (its figure's variant: the prims) } in, the sculpt's
 * arrays out (moved, not copied). Imports nothing bare (scripts/serve.mjs serves it as it is).
 */
self.onmessage = (e) => {
  const { id, kind, build, k, data } = e.data;
  try {
    const t0 = performance.now();
    const M = SCULPT_KINDS[kind](build, k, data ?? undefined);
    const out = { id, ms: performance.now() - t0, M };
    self.postMessage(out, [M.position.buffer, M.normal.buffer, M.index.buffer, M.skinIndex.buffer, M.skinWeight.buffer, M.color.buffer, M.fur.buffer, M.bare.buffer]);
  } catch (err) {
    self.postMessage({ id, error: String(err?.message ?? err) });
  }
};
