// The voxel irradiance probes traced off the page's thread (FEAT-343, AAA A4; render/probeGI.js sends, render/probeTrace.js
// does the work). Messages: setup { probes, tier, rules }, grid { G, reach, all }, env { env, all }, lights { L },
// emit { cells, rgb, reach, step }, tick { n, cam } → done { idx, sh, valid, ms, left } (its arrays handed over, not copied).
import { ProbeTracer } from './probeTrace.js';

const T = new ProbeTracer();

self.onmessage = (e) => {
  const m = e.data;
  if (m.type === 'setup') T.setup(m.probes, m.tier, m.rules);
  else if (m.type === 'grid') T.setGrid(m.G, { dirtyReach: m.reach, dirtyAll: m.all });
  else if (m.type === 'env') T.setEnv(m.env, m.all !== false);
  else if (m.type === 'lights') T.setLights(m.L);
  else if (m.type === 'emit') T.setEmit(m.cells, m.rgb, m.reach, m.step);
  else if (m.type === 'tick') {
    const r = T.tick(m.n, m.cam);
    if (!r) self.postMessage({ type: 'done', idx: new Int32Array(0), sh: new Float32Array(0), valid: new Uint8Array(0), ms: 0, left: T.ndirty, gen: m.gen });
    else self.postMessage({ type: 'done', ...r, gen: m.gen }, [r.idx.buffer, r.sh.buffer, r.valid.buffer]);
  }
};
