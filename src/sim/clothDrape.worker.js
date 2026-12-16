import { drapeCloth } from './clothDrape.js';

/**
 * A man's clothes draped off the main thread (operator/clothFigure.js drapesFor; PLAN3 GK, ENG-81): his
 * clothes (normalized), his body's layers and the kit flag in, the drapes out (drapeCloth's, every array
 * transferred). The body's distance field is sampled once per worker and kept for the next drapes.
 */
self.onmessage = (e) => {
  const { id, cloth, L, kit } = e.data;
  try {
    const t0 = performance.now();
    const D = drapeCloth(cloth, { L, kit });
    const tr = [];
    for (const d of D) if (d) for (const v of Object.values(d)) if (ArrayBuffer.isView(v) && !tr.includes(v.buffer)) tr.push(v.buffer);
    self.postMessage({ id, D, ms: performance.now() - t0 }, tr);
  } catch (err) {
    self.postMessage({ id, error: String(err?.message ?? err) });
  }
};
