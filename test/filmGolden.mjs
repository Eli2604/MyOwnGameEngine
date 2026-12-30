// PLAN3 HE: the films as the code played them before their hooks became the film script's generic actions
// (cinema/filmScript.js): each beat of the intro and of the office raid jumped to and played to its end
// (headless: cinema/filmRuns.js), its marks, and every 5 s the cast, the camera
// and the ships recorded. The spell hall's (FEAT-244) recorded 2026-12-23 from its film in code (cinema/spellFilm.js,
// made from the skill tree) before it moved to its scene file: its marks, the cast and the camera every 2 s, its casts. test/filmGolden.test.js plays them again and compares with test/fixtures/filmGolden.json,
// recorded from the old code (`node test/filmGolden.mjs --write [intro|office] [beat …]` before a move). Ten beats
// re-recorded 2026-12-23 (WP-219) after two deliberate changes, the films' marks the same apart from the creaks and
// spills: the frigate's hull lines as offset tables to the millimetre (GW, 1e79b647: the intro's ships a few cm
// apart, the kraken's and the wreck's ends 0.2–0.4 s) and the office block from its file with a timber floor of
// boards upstairs (HI, 65cb0567: the office's upstairs creaks, the car park's spills); motorway, arrival, heliCall
// and roof came out the same. The intro's departure, night, pirates and kraken re-recorded 2026-12-23 (WP-TEAR) after
// three: a ship sailed on by a film braced for the wind she feels after her next step (cinema/vesselActions.js sailOn,
// Frigate trim(rate, true): she was braced aback for the last beat's wind), a gale splitting her sails and the
// kraken's arms tearing them (FEAT-201): the same marks, the kraken's last three 2–3 s apart, the ships a few m.
// The intro's pirates and kraken re-recorded 2026-12-24 (WP-FILM1, FEAT-241) after the crew's brace order took hands off
// the guns (it waited behind beat-to-quarters): the same marks, the kraken's snatch 0.6 s earlier, its dragging under
// and the wreck beat 2.2 s later, the ships within 1 m.
// The office's seven beats and the spell hall's spell:haste re-recorded 2026-12-24 (WP-FILM2, FEAT-242): the van's
// men in its cab and out by their doors (arrival: out:b1–b4 marks), the fast ropes paid out first (the roof's marks
// 2 s later), the film's men giving way to each other (creaks, the cast within a metre or so), the monitors guard on
// his chair (heliCall), the breach's door in bits (carPark: two spills fewer), the lab's choking 0.4 s sooner.
// The intro's kraken re-recorded 2026-12-25 (WP-SEEDFIX, ENG-139) after a frigate's first lookout took its phase from
// her seed and her place (ai/commanders/battle.js lookPhase), drawing on no stream: the kraken's draws after it no
// longer moved by one, its dragging under and the wreck beat 0.8 s earlier, the ships and the other marks the same.
// The office's upstairs re-recorded 2026-12-25 (WP-FIX10, ENG-139) after the partitions became plasterboard stud walls
// (WP-BREAK3, 2107d963) and got timber studs (WP-BREAK4, 3019b4a7): the corridor guard's rounds go through them, each
// exit hole a decal drawing its seed from the sim's stream, so the boards' creak rolls after 157 s came out otherwise
// (19 creaks, some at other times, one by roomN); every other mark and every sample (cast, camera) the same.
// The office's upstairs re-recorded 2026-12-26 (WP-STUDS, FEAT-363) after plaster got its own resistance to a round
// (failure.json bullets.byStrength: a fifth of brick's, it had been brick's) and a stud with no voxel of its own became
// wood in its skin cells that rounds meet (world.stud): the corridor guard's rounds come out of the partitions with
// more left, their exit decals and dust drawing otherwise on the sim's stream, so the boards' creak rolls after 157 s
// came out otherwise (8 creaks at other times, 5 new ones); every other mark and all 9 samples (cast, camera) the same.
// The intro's kraken re-recorded 2026-12-30 (WP-MAINFIX) after the dragon isle's land became a heightmap file within
// 5 mm of the old function (WP-LANDDATA, 33d86a682, FEAT-205): the same 14 marks in the same order, the kraken's mast
// snapped 0.2 s later, its snatch 1.6 s earlier, its dragging under and the wreck beat 1.2 s later; the cast within 1 cm,
// our ship within 1 cm, the camera within 0.8 m, the pirates' ship within ~1 m (the water in her a sinking's, otherwise).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const FIX = new URL('./fixtures/filmGolden.json', import.meta.url);
const r2 = (v) => Math.round(v * 100) / 100;

/** A sampler of the director I: its marks (kept by I.log) and every `every` s (5; the spell hall's short beats 2) the cast, the camera, the ships. */
function sampler(every = 5) {
  const samples = [];
  let next = null;
  return {
    samples,
    onStep(I) {
      next ??= I.t;
      if (I.t < next) return;
      next += every;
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
  const S = sampler(film === 'spellHall' ? 2 : 5);
  const runs = await import('../src/cinema/filmRuns.js');
  // (the spell hall: its beats as FILMS lists them, all of them)
  const beats = film === 'intro' ? (await import('./introFrame.mjs')).INTRO_SCRIPT.beats : film === 'office' ? (await import('./officeFrame.mjs')).OFFICE_SCRIPT.beats : FILMS[film].map((id) => ({ id }));
  const i = beats.findIndex((B) => B.id === beat);
  const until = beats[i + 1]?.id ?? null;
  const run = { intro: runs.runIntro, office: runs.runOffice, spellHall: runs.runSpellHall }[film];
  const t0 = performance.now();
  const R = run({ from: beat, until, onStep: S.onStep, maxT: 2000 });
  const log = R.I.log.map((e) => ({ t: r2(e.t), beat: e.beat, kind: e.kind, who: e.who ?? null, text: e.text ?? null }));
  const out = { log, samples: S.samples, ms: Math.round(performance.now() - t0) };
  // (what the magician cast: each spell, its beat, when, whether it was)
  if (film === 'spellHall') out.casts = (R.I.casts ?? []).map((c) => ({ spell: c.spell, beat: c.beat, t: r2(c.t), ok: c.ok, why: c.why }));
  return out;
}

export const FILMS = {
  intro: ['dock', 'departure', 'night', 'pirates', 'kraken', 'wreck', 'morning'],
  office: ['motorway', 'arrival', 'heliCall', 'roof', 'upstairs', 'carPark', 'lab'],
  spellHall: ['intro', ...['gust', 'fireBolt', 'ward', 'telekinesis', 'blink', 'invisibility', 'passThrough', 'telekinesisPerson', 'bookPull', 'forcePush', 'shield', 'windStorm', 'fogCall', 'clearSky', 'rainCall', 'snowCall', 'hailCall', 'timeShift', 'dispel', 'weightless', 'light', 'heavy', 'lift', 'well', 'push', 'slow', 'haste', 'stasis'].map((id) => `spell:${id}`), 'end'],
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
      (out[film] ??= {})[beat] = { log: r.log, samples: r.samples, ...(r.casts ? { casts: r.casts } : {}) };
      console.log(`${film} ${beat}: ${r.log.length} marks, ${r.samples.length} samples, ${r.ms} ms`);
      writeFileSync(FIX, JSON.stringify(out) + '\n');
    }
  }
}
