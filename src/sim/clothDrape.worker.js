/**
 * A man's clothes draped off the main thread (operator/clothFigure.js drapesFor; PLAN3 GK, ENG-81): his
 * clothes (normalized), his body's layers and the kit flag in, the drapes out (drapeCloth's, every array
 * transferred). The body's distance field is sampled once per worker and kept for the next drapes.
 *
 * Its listener is set before anything else runs, the drape's modules imported after (WP-DESIGNTHUMBS5): they wait at
 * their top for files (rig/rigFiles.js, files/simFiles.js: top-level await), and a module worker hands out the messages
 * that came while its modules are still waiting to whatever listener is set by then; with the listener set at the end
 * of this module (after its static imports) the first job, sent as the worker was made, went to none and was never
 * answered (the picture page's figures "not dressed": the drape worker busy for good). test/workerPool.test.js.
 */
const MOD = import('./clothDrape.js');

self.onmessage = async (e) => {
  const { id, cloth, L, kit } = e.data;
  try {
    const { drapeCloth } = await MOD;
    const t0 = performance.now();
    const D = drapeCloth(cloth, { L, kit });
    const tr = [];
    for (const d of D) if (d) for (const v of Object.values(d)) if (ArrayBuffer.isView(v) && !tr.includes(v.buffer)) tr.push(v.buffer);
    self.postMessage({ id, D, ms: performance.now() - t0 }, tr);
  } catch (err) {
    self.postMessage({ id, error: String(err?.message ?? err) });
  }
};
