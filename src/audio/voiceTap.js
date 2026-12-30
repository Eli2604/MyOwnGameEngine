/**
 * A voice's sound tapped for the face (WP-FACELIFE, AAA-1): an AnalyserNode on the node a voice plays through, read once a
 * frame by the face it belongs to (operator/faceAnim.js FaceAnim: the mouth from the sound, operator/faceAnswer.js). Pure at
 * import (no AudioContext made here).
 *
 * Where a voice plays through WebAudio: the SoundScape's vocal sounds (audio/sound.js vocal: a shout, a scream, pain, a
 * cough, a laugh, crying…), keyed by the voice they are in (audio/voice.js voiceOf's object, the same one the face is given:
 * render/enemies.js voiceToFace), and faces.html's vocal sounds and sound files (lab.vocal, lab.hearFile). The browser's
 * speech synthesis (the spoken lines) has no audio graph: those lines move the mouth by their spelling, as before.
 *
 *   tapVoice(ctx, node, R)       → a tap { read(out) → soundFeatures' out, stop(), live }; node keeps its own outputs
 *   setVoiceTap(voice, tap)      the tap of a voice (any object as the key: a voice, a figure)
 *   voiceTapOf(voice)            → its live tap, or null
 *   endVoiceTap(voice, tap)      the tap stopped and forgotten (if it is still that voice's)
 */
import { soundFeatures, FACE_ANSWER } from '../operator/faceAnswer.js';

const TAPS = new WeakMap();

/** An analyser on node (connected beside its other outputs, not to the speakers): its frame read as soundFeatures' features. */
export function tapVoice(ctx, node, R = FACE_ANSWER.voice) {
  const an = ctx.createAnalyser();
  an.fftSize = R.fft;
  an.smoothingTimeConstant = 0;
  node.connect(an);
  const freq = new Float32Array(an.frequencyBinCount), time = new Float32Array(an.fftSize);
  const tap = {
    live: true,
    an,
    read(out) {
      if (!tap.live) return null;
      an.getFloatFrequencyData(freq);
      an.getFloatTimeDomainData(time);
      return soundFeatures(freq, time, ctx.sampleRate, R, out);
    },
    stop() {
      if (!tap.live) return;
      tap.live = false;
      try {
        node.disconnect(an);
      } catch {
        /* already gone */
      }
    },
  };
  return tap;
}
/** The tap of a voice (its object; null or a stopped tap: none). */
export function setVoiceTap(voice, tap) {
  if (voice && typeof voice === 'object') tap ? TAPS.set(voice, tap) : TAPS.delete(voice);
}
/** A voice's live tap, or null. */
export function voiceTapOf(voice) {
  const t = voice && typeof voice === 'object' ? TAPS.get(voice) : null;
  return t?.live ? t : null;
}
/** The tap stopped; forgotten if it is still that voice's. */
export function endVoiceTap(voice, tap) {
  tap?.stop?.();
  if (voice && typeof voice === 'object' && TAPS.get(voice) === tap) TAPS.delete(voice);
}
