/**
 * Sound cues on a clip's timeline (PLAN3 DA): the soundtrack of a rigged animation, a figure's clip
 * (ai/customAnims.js: custom clips and the built-ins' edited copies) or a part clip (rig/rigParts.js:
 * a door, a hatch, getting in and out). Pure logic, no Web Audio: what plays them is the sink
 * (setCueSink: audio/cueSounds.js over a SoundScape, in the Rig, in Play and in the films).
 *
 * A cue (normalizeCue):
 *   { t (s into the clip), sound (a name of CUE_SOUNDS: synthesised) | file (a name in the clip's
 *     audio: { name: data URL }, an imported file kept with the clip), volume (0..2), loop (repeats
 *     until the clip ends, or for its dur), dur (s, null: the sound's own, or the rest of the clip
 *     for a loop), music (a music track: on the music bus, its own label), track (its lane's label) }
 *
 * Firing (cuesCrossed): the cues whose time the clip passed between two times (round its end on a
 * loop); the figure (operator/rig.js clipEvents), the Rig's part player (rig/partsRig.js) and the
 * world's boarding runs (sim/boarding.js) call fireCues each step with the time before and now.
 */

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const num = (v, d) => (Number.isFinite(+v) && v !== null && v !== '' ? +v : d);

/** The synthesised sounds a cue can play (audio/cueSounds.js makes each), by group. */
export const CUE_SOUNDS = {
  doorOpen: { label: 'Door: the latch and the swing', group: 'Doors', dur: 0.5 },
  doorCreak: { label: 'Door: a hinge creaking', group: 'Doors', dur: 0.9 },
  doorSlam: { label: 'Door: slammed shut', group: 'Doors', dur: 0.5 },
  slideRun: { label: 'Sliding door: on its rails', group: 'Doors', dur: 0.8 },
  slideThud: { label: 'Sliding door: home with a thud', group: 'Doors', dur: 0.4 },
  hatchClang: { label: 'Hatch: steel on steel', group: 'Doors', dur: 1.0 },
  gateMotor: { label: 'Gate: the motor lifting the arm', group: 'Doors', dur: 2.4 },
  engineStart: { label: 'Engine: the starter, it catches, idles', group: 'Vehicles', dur: 2.0 },
  engineIdle: { label: 'Engine: idling (loop it)', group: 'Vehicles', dur: 1.0 },
  seatCreak: { label: 'Seat: springs and leather', group: 'Vehicles', dur: 0.5 },
  hullSlap: { label: 'Boat: water slapping the hull', group: 'Vehicles', dur: 0.6 },
  footstep: { label: 'Footstep: on the ground', group: 'Steps', dur: 0.4 },
  footstepMetal: { label: 'Footstep: on steel plate', group: 'Steps', dur: 0.5 },
  ladderRung: { label: 'A rung of a ladder', group: 'Steps', dur: 0.4 },
  woodKnock: { label: 'A knock on wood', group: 'Steps', dur: 0.3 },
  splash: { label: 'Splash', group: 'Effects', dur: 0.8 },
  whoosh: { label: 'Whoosh', group: 'Effects', dur: 0.6 },
  thump: { label: 'Thump', group: 'Effects', dur: 0.4 },
  glass: { label: 'Glass breaking', group: 'Effects', dur: 0.8 },
  gunshot: { label: 'Gunshot', group: 'Effects', dur: 0.6 },
  musicTension: { label: 'Music: tension (low strings)', group: 'Music', dur: 8, music: true },
  musicMarch: { label: 'Music: march (drum and brass)', group: 'Music', dur: 8, music: true },
  musicCalm: { label: 'Music: calm (pads)', group: 'Music', dur: 8, music: true },
};
/** The groups, in the panel's order. */
export const CUE_GROUPS = ['Doors', 'Vehicles', 'Steps', 'Effects', 'Music'];
/** An imported audio file kept with a clip: at most this many bytes (as a data URL; the browser's store is small). */
export const MAX_AUDIO_BYTES = 1_500_000;

/** A cue as it is kept (in the clip's length, a known sound or a file of the clip's). */
export function normalizeCue(c = {}, length = 1e9, audio = null) {
  const file = typeof c.file === 'string' && c.file ? c.file.slice(0, 80) : null;
  const sound = !file && CUE_SOUNDS[c.sound] ? c.sound : file ? null : 'thump';
  if (file && audio && !audio[file]) return null;
  const o = { t: clamp(num(c.t, 0), 0, Math.max(0, length)), volume: clamp(num(c.volume, 1), 0, 2), loop: !!c.loop };
  if (sound) o.sound = sound;
  if (file) o.file = file;
  if (c.dur != null && c.dur !== '') o.dur = clamp(num(c.dur, 1), 0.05, 600);
  if (c.music || CUE_SOUNDS[sound]?.music) o.music = true;
  if (c.track) o.track = String(c.track).slice(0, 40);
  return o;
}
/** A clip's cues as they are kept (sorted by time; ones past its length at its end). */
export function normalizeCues(list, length = 1e9, audio = null) {
  return (Array.isArray(list) ? list : []).map((c) => normalizeCue(c, length, audio)).filter(Boolean).sort((a, b) => a.t - b.t);
}
/** The clip's imported files as kept (data URLs of audio, each within MAX_AUDIO_BYTES). */
export function normalizeAudio(A) {
  const o = {};
  for (const [k, v] of Object.entries(A ?? {})) if (typeof v === 'string' && /^data:audio\//.test(v) && v.length <= MAX_AUDIO_BYTES * 1.4) o[String(k).slice(0, 80)] = v;
  return Object.keys(o).length ? o : null;
}
/** An imported file put with the clip (its name made unique). Returns the name, or null when it is too big or not audio. */
export function addAudio(clip, name, dataUrl) {
  if (typeof dataUrl !== 'string' || !/^data:audio\//.test(dataUrl) || dataUrl.length > MAX_AUDIO_BYTES * 1.4) return null;
  clip.audio ??= {};
  let n = String(name || 'sound').slice(0, 60), k = 2;
  while (clip.audio[n] && clip.audio[n] !== dataUrl) n = `${String(name).slice(0, 56)} (${k++})`;
  clip.audio[n] = dataUrl;
  return n;
}

/**
 * The cues the clip passed from t0 to t1 (s; t1 < t0 on a looping clip: round its end; a cue at 0 is
 * passed from t0 < 0, a clip just started). Paused or held (t1 === t0): none.
 */
export function cuesCrossed(cues, t0, t1, length, loops = false) {
  if (!cues?.length || t1 === t0) return [];
  if (t1 > t0) return cues.filter((c) => c.t > t0 && c.t <= t1 + 1e-9);
  if (!loops) return [];
  // round its end: from t0 to the end, then from the start to t1
  return cues.filter((c) => c.t > t0 || c.t <= t1 + 1e-9);
}

let SINK = null;
/** Who plays the cues: fn({ cue, clip, dur, at, by }) (audio/cueSounds.js cueSink over a SoundScape), or null. */
export function setCueSink(fn) {
  SINK = typeof fn === 'function' ? fn : null;
}
export const cueSink = () => SINK;
/**
 * The cues of clip c passed from t0 to t1 played (to the sink): each with how long it may last (a
 * loop: to the clip's end, or its own dur), where (at: a world point, or null) and by whom. Returns
 * them (the tests', the Rig's flash on the panel).
 */
export function fireCues(c, t0, t1, o = {}) {
  const L = o.length ?? c?.length ?? 1;
  const hit = cuesCrossed(c?.cues, t0, t1, L, o.loops ?? !!c?.loop);
  for (const cue of hit) {
    const dur = cue.dur ?? (cue.loop ? Math.max(0.05, L - cue.t) / (o.rate || 1) : null);
    try {
      SINK?.({ cue, clip: c, dur, at: o.at ?? null, by: o.by ?? null });
    } catch (e) {
      console.warn('cue:', e);
    }
  }
  return hit;
}
