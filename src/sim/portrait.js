/**
 * A sitter (FEAT-200, WP-MODELFILES4B: were models/portrait.js's; the sitter's placement is a model file,
 * public/library/models/portrait.json): what he may be dressed as, the expressions his face has, and his step.
 *
 *   PORTRAIT_DRESS          what he may be dressed as (home, winter, gym, knight, magician, king, soldier)
 *   PORTRAIT_EXPRESSIONS    every expression the face has (src/files/rules/faceLife.json emotions: FEAT-355, so the list
 *                           cannot drift from the face; rig/faceTest.js FACE_TEST_EXPRESSIONS the same)
 *   portraitStep(w, e, t)   his step (sim/acts.js stepActors: the 'pose' act)
 *
 * Pure: no three.js, no DOM.
 */
import { voiceOf } from '../audio/voice.js';
import FACE_LIFE from '../files/rules/faceLife.json' with { type: 'json' };

export const PORTRAIT_DRESS = ['home', 'winter', 'gym', 'knight', 'magician', 'king', 'soldier'];
export const PORTRAIT_EXPRESSIONS = Object.keys(FACE_LIFE.emotions).filter((k) => !k.startsWith('_'));

/**
 * A sitter's step (sim/acts.js stepActors: the 'pose' act): his facing, his expression in turn, his line when it is time
 * (a vocal sound for 'laugh!', 'cough!', 'cry!', or a line said: an event with his voice, heard (audio/sound.js, render/enemies.js
 * voiceSay) and seen on his face (render/enemies.js voiceToFace)), crying.
 */
export function portraitStep(w, e, t) {
  const R = e.actor.portrait ?? {};
  e.yaw = ((R.facing ?? 180) * Math.PI) / 180;
  e.guardCtl = true;
  e.moving = false;
  if (R.civilian) e.civilian = true;
  if (R.outfit && !e.outfit) e.outfit = R.outfit;
  const X = R.expressions?.length ? R.expressions : ['calm'];
  const i = Math.floor(Math.max(0, t) / Math.max(0.5, R.every ?? 4));
  e.expression = X[i % X.length];
  e.crying = !!R.crying;
  e.mood = e.expression === 'joy' ? 'joy' : R.crying ? 'sad' : null;
  const L = R.lines ?? [];
  if (L.length) {
    const n = Math.floor(Math.max(0, t - 1) / Math.max(1, R.lineEvery ?? 7));
    if (n !== R.said && t >= 1) {
      R.said = n;
      const line = L[n % L.length];
      const vocal = /^(laugh|cough|cry|shout|scream|grunt|pant|whistle)!$/.exec(line)?.[1];
      const face = [e.p[0], e.p[1] + 1.6, e.p[2]];
      if (vocal) w.events?.push({ type: 'vocal', vocal, pos: face, time: w.time, name: e.name, voice: voiceOf(e) });
      else {
        R.lineAt = t;
        R.lineDur = 0.6 + line.length * 0.06;
        w.events?.push({ type: 'say', pos: face, time: w.time, name: `${e.name}: “${line}”`, who: e.name, text: line, voice: voiceOf(e) });
      }
    }
  }
  // the throw at him (FEAT-197), washed clean first each time it is replayed; he is drawn close up (a trace map) while it is on
  if (R.splat && t >= R.splatAt) {
    const n = R.splatEvery > 0 ? Math.floor((t - R.splatAt) / R.splatEvery) : 0;
    if (n !== R.splatN) {
      R.splatN = n;
      (e.splats ??= []).push({ preset: R.splat, fresh: true });
    }
  }
  if (R.splat) e.closeUp = true;
  // (talking with his hands while a line is under way; else his moves in turn (on the spot: a run, a jump), or standing at rest)
  const mv = R.moves?.length ? R.moves[Math.floor(Math.max(0, t) / Math.max(0.5, R.moveEvery ?? 4)) % R.moves.length] : 'idle';
  e.anim = t - (R.lineAt ?? -99) < (R.lineDur ?? 0) && mv === 'idle' ? 'talk' : mv;
}
