// PLAN3 HE: the films as the code played them before their hooks became the film script's generic actions
// (cinema/filmScript.js): each beat of the intro and of the office raid jumped to and played to its end
// (headless: src/intro/introStage.js, src/office/officeStage.js), its marks, and every 5 s the cast, the camera
// and the ships recorded. test/filmGolden.test.js plays them again and compares with test/fixtures/filmGolden.json,
// recorded from the old code (`node test/filmGolden.mjs --write [intro|office] [beat …]` before a move).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const FIX = new URL('./fixtures/filmGolden.json', import.meta.url);
const r2 = (v) => Math.round(v * 100) / 100;

/** A sampler of the director I: its marks (kept by I.log) and every 5 s the cast, the camera, the ships. */
function sampler() {
  const samples = [];
  let next = null;
  return {
    samples,
    onStep(I) {
      next ??= I.t;
      if (I.t < next) return;
      next += 5;
      const cast = {};
      for (const [id, c] of I.cast) if (c.e?.p) cast[id] = c.e.p.map(r2);
      const f = I.frame(0.2);
      const ships = {};
      for (const k of ['ours', 'pirates']) {
        const F = I[k]?.();
        if (F?.ship?.body) ships[k] = [r2(F.ship.body.X), r2(F.ship.body.Z), r2(F.ship.body.yaw), Object.keys(F.ship.mastLost ?? {}).filter((k) => F.ship.mastLost[k]).length, r2(F.damage?.hull ?? 1), r2(F.damage?.water ?? 0)];
      }
      samples.push({ t: r2(I.t), beat: I.beat?.id, cast, cam: f?.pos ? f.pos.map(r2) : null, look: f?.look ? f.look.map(r2) : null, shot: f?.shot ?? null, ships });
    },
  };
}

/** One beat of a film played from its start to its end: { log, samples }. */
export async function playBeat(film, beat) {
  const S = sampler();
  const { beats } = film === 'intro' ? (await import('../src/intro/introScript.js')).INTRO_SCRIPT : (await import('../src/office/officeScript.js')).OFFICE_SCRIPT;
  const i = beats.findIndex((B) => B.id === beat);
  const until = beats[i + 1]?.id ?? null;
  const run = film === 'intro' ? (await import('../src/intro/introStage.js')).runIntro : (await import('../src/office/officeStage.js')).runOffice;
  const t0 = performance.now();
  const R = run({ from: beat, until, onStep: S.onStep, maxT: 2000 });
  const log = R.I.log.map((e) => ({ t: r2(e.t), beat: e.beat, kind: e.kind, who: e.who ?? null, text: e.text ?? null }));
  return { log, samples: S.samples, ms: Math.round(performance.now() - t0) };
}

export const FILMS = {
  intro: ['dock', 'departure', 'night', 'pirates', 'kraken', 'wreck', 'morning'],
  office: ['motorway', 'arrival', 'heliCall', 'roof', 'upstairs', 'carPark', 'lab'],
};
export const readGolden = () => (existsSync(FIX) ? JSON.parse(readFileSync(FIX, 'utf8')) : {});

if (process.argv.includes('--write')) {
  const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const films = args.filter((a) => FILMS[a]);
  const only = args.filter((a) => !FILMS[a]);
  const out = readGolden();
  for (const film of films.length ? films : Object.keys(FILMS)) {
    for (const beat of FILMS[film]) {
      if (only.length && !only.includes(beat)) continue;
      const r = await playBeat(film, beat);
      (out[film] ??= {})[beat] = { log: r.log, samples: r.samples };
      console.log(`${film} ${beat}: ${r.log.length} marks, ${r.samples.length} samples, ${r.ms} ms`);
      writeFileSync(FIX, JSON.stringify(out) + '\n');
    }
  }
}
