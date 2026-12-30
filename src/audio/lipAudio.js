/**
 * Lip sync from a recorded line (FEAT-213, WP-LIPAUDIO): a WAV (or any file the browser decodes) → its frames' loudness
 * and four bands' shares → Rhubarb Lip Sync's mouth shapes (A–H, X; MIT, the reference for the set, no binary used) →
 * a viseme track { dur, keys: [{ t, v, amp, s }] } that faceAnim.js mouthAt plays (an object's head piece:
 * operator/objectHead.js; a figure's face: FaceAnim.speak(track)). Optionally aligned to a transcript (the text's spelling,
 * faceAnim.js visemesOf, timed over the recording's voiced time). The track is saved with the object (objects/headFace.js
 * normalizeObjectHead: headFace.audioTrack), so playback needs no audio and no analysis.
 *
 * Pure (no DOM, no AudioContext at import): the analysis runs in node on a synthetic signal. Only decodeRecording uses the
 * browser's OfflineAudioContext, and only for a file that is not a plain WAV.
 *
 *   parseWav(bytes)                     → { sr, data: Float32Array (mono, -1..1), channels } or null
 *   decodeRecording(bytes)              → Promise of parseWav's (a WAV) or the browser's decoding (mixed to mono)
 *   fft(re, im)                         in place, radix-2 (length a power of two)
 *   analyseFrames(data, sr, R)          → { hop, frames: [{ t, loud, b: [4], on }] }
 *   shapeOfFrame(f, R)                  → 'X' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G'
 *   shapeRuns(frames, hop, R)           → [{ s, t0, t1, loud }] (A for short silences inside the speech)
 *   lipTrackFromAudio(data, sr, o)      → { dur, keys, text, src, shapes } (o: { text, src, rules })
 *   shapeAt(track, t)                   → the Rhubarb shape at t (from its runs)
 *
 * Numbers: src/files/rules/lipAudio.json (and faceAnswer.json voice: the bands, the levels, the visemes' centres).
 */
import RULES from '../files/rules/lipAudio.json' with { type: 'json' };
import { soundFeatures, FACE_ANSWER } from '../operator/faceAnswer.js';
import { visemesOf } from '../operator/faceAnim.js';

export const LIP_AUDIO = RULES;
/** Rhubarb's mouth shapes, in its order. */
export const RHUBARB_SHAPES = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'X'];
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);

/* ---------------- reading the recording ---------------- */

/** A WAV's samples (PCM 8, 16, 24, 32 bit or float 32), its channels mixed to mono; null when it is not a WAV this reads. */
export function parseWav(bytes) {
  const buf = bytes instanceof ArrayBuffer ? bytes : bytes?.buffer ? bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) : null;
  if (!buf || buf.byteLength < 44) return null;
  const dv = new DataView(buf);
  const tag = (o) => String.fromCharCode(dv.getUint8(o), dv.getUint8(o + 1), dv.getUint8(o + 2), dv.getUint8(o + 3));
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') return null;
  let fmt = null, data = null;
  for (let o = 12; o + 8 <= buf.byteLength; ) {
    const id = tag(o), size = dv.getUint32(o + 4, true), body = o + 8;
    if (id === 'fmt ') {
      let format = dv.getUint16(body, true);
      const channels = dv.getUint16(body + 2, true), sr = dv.getUint32(body + 4, true), bits = dv.getUint16(body + 14, true);
      // (WAVE_FORMAT_EXTENSIBLE: its sub-format's first two bytes)
      if (format === 0xfffe && size >= 26) format = dv.getUint16(body + 24, true);
      fmt = { format, channels, sr, bits };
    } else if (id === 'data') data = { at: body, size: Math.min(size, buf.byteLength - body) };
    o = body + size + (size & 1);
  }
  if (!fmt || !data || !fmt.channels || !fmt.sr) return null;
  const { format, channels, sr, bits } = fmt;
  const bps = bits >> 3;
  if (!((format === 1 && [1, 2, 3, 4].includes(bps)) || (format === 3 && bps === 4))) return null;
  const n = Math.floor(data.size / (bps * channels));
  const out = new Float32Array(n);
  const read = (o) => {
    if (format === 3) return dv.getFloat32(o, true);
    if (bps === 1) return (dv.getUint8(o) - 128) / 128;
    if (bps === 2) return dv.getInt16(o, true) / 32768;
    if (bps === 3) {
      const v = dv.getUint8(o) | (dv.getUint8(o + 1) << 8) | (dv.getInt8(o + 2) << 16);
      return v / 8388608;
    }
    return dv.getInt32(o, true) / 2147483648;
  };
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let c = 0; c < channels; c++) s += read(data.at + (i * channels + c) * bps);
    out[i] = s / channels;
  }
  return { sr, data: out, channels };
}

/** A recording's samples: a WAV read here, anything else decoded by the browser (OfflineAudioContext), mixed to mono. */
export async function decodeRecording(bytes) {
  const w = parseWav(bytes);
  if (w) return w;
  const OAC = globalThis.OfflineAudioContext ?? globalThis.webkitOfflineAudioContext;
  if (!OAC) throw new Error('not a WAV this can read, and no browser audio decoder here');
  const buf = bytes instanceof ArrayBuffer ? bytes.slice(0) : new Uint8Array(bytes).buffer;
  const ab = await new OAC(1, 1, 44100).decodeAudioData(buf);
  const out = new Float32Array(ab.length);
  for (let c = 0; c < ab.numberOfChannels; c++) {
    const ch = ab.getChannelData(c);
    for (let i = 0; i < out.length; i++) out[i] += ch[i] / ab.numberOfChannels;
  }
  return { sr: ab.sampleRate, data: out, channels: ab.numberOfChannels };
}

/* ---------------- the frames' features ---------------- */

/** In-place radix-2 FFT (re, im: arrays of one power-of-two length). */
export function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      let t = re[i]; re[i] = re[j]; re[j] = t;
      t = im[i]; im[i] = im[j]; im[j] = t;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (-2 * Math.PI) / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const p = i + k, q = p + len / 2;
        const xr = re[q] * cr - im[q] * ci, xi = re[q] * ci + im[q] * cr;
        re[q] = re[p] - xr; im[q] = im[p] - xi;
        re[p] += xr; im[p] += xi;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = nr;
      }
    }
  }
}

/**
 * The recording's frames: every R.hop s a window of R.win s (Hann, zero-padded to a power of two) → its spectrum in dB
 * (as an AnalyserNode's: 20·log10(|X| / N)) and its samples → faceAnswer.js soundFeatures (loud, b, on), the live face's
 * own features, so the offline track and the live mouth read the same sound alike.
 */
export function analyseFrames(data, sr, R = RULES, V = FACE_ANSWER.voice) {
  const len = Math.max(16, Math.round(sr * R.win));
  let N = 16;
  while (N < len) N <<= 1;
  const hop = Math.max(1, Math.round(sr * R.hop));
  const max = Math.min(data.length, Math.round(sr * R.maxSeconds));
  const win = new Float64Array(len);
  for (let i = 0; i < len; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (len - 1));
  const re = new Float64Array(N), im = new Float64Array(N);
  const freq = new Float32Array(N / 2), time = new Float32Array(len);
  const frames = [];
  for (let at = 0; at + len <= max || (at === 0 && max > 0); at += hop) {
    re.fill(0);
    im.fill(0);
    for (let i = 0; i < len; i++) {
      const s = at + i < max ? data[at + i] : 0;
      time[i] = s;
      re[i] = s * win[i];
    }
    fft(re, im);
    for (let i = 0; i < N / 2; i++) {
      const m = Math.hypot(re[i], im[i]) / N;
      freq[i] = m > 1e-12 ? 20 * Math.log10(m) : -240;
    }
    const f = soundFeatures(freq, time, sr, V, { loud: 0, b: [0, 0, 0, 0], on: false });
    f.t = (at + len / 2) / sr;
    frames.push(f);
    if (at + len >= max) break;
  }
  return { hop: hop / sr, frames, dur: max / sr };
}

/** A frame's Rhubarb shape: X under the gate; else its bands' nearest viseme centre's shape (D only loud enough; B when soft). */
export function shapeOfFrame(f, R = RULES, V = FACE_ANSWER.voice) {
  if (!f?.on) return 'X';
  let best = null, bd = Infinity;
  for (const n in V.visemes) {
    if (!R.centres[n]) continue;
    const c = V.visemes[n];
    let d = 0;
    for (let i = 0; i < c.length; i++) d += ((f.b?.[i] ?? 0) - c[i]) ** 2;
    if (d < bd) (bd = d), (best = n);
  }
  let s = R.centres[best] ?? 'C';
  if (s === 'D' && f.loud < R.wide) s = 'C';
  if (f.loud < R.soft && s !== 'F' && s !== 'G') s = 'B';
  return s;
}

/**
 * The frames' shapes as runs [{ s, t0, t1, loud }]: voiced frames smoothed (the most common voiced shape within R.smooth
 * frames each side), silences inside the speech up to R.closeGap s closed lips (A), longer ones X; a voiced run shorter
 * than R.minHold s joined to its longer neighbour.
 */
export function shapeRuns(frames, hop, R = RULES) {
  const n = frames.length;
  const raw = frames.map((f) => shapeOfFrame(f, R));
  const S = raw.slice();
  const k = Math.max(0, R.smooth | 0);
  for (let i = 0; i < n; i++) {
    if (raw[i] === 'X') continue;
    const cnt = {};
    let best = raw[i];
    for (let j = Math.max(0, i - k); j <= Math.min(n - 1, i + k); j++) {
      const s = raw[j];
      if (s === 'X') continue;
      cnt[s] = (cnt[s] ?? 0) + 1;
      if (cnt[s] > (cnt[best] ?? 0)) best = s;
    }
    S[i] = best;
  }
  // (runs of one shape; each frame owns hop s around its middle)
  let runs = [];
  for (let i = 0; i < n; i++) {
    const t0 = Math.max(0, frames[i].t - hop / 2), t1 = frames[i].t + hop / 2;
    const last = runs.at(-1);
    if (last && last.s === S[i]) (last.t1 = t1), (last.sum += frames[i].loud), last.n++;
    else runs.push({ s: S[i], t0, t1, sum: frames[i].loud, n: 1 });
  }
  // (a short silence between two voiced runs: the lips closed)
  for (let i = 1; i < runs.length - 1; i++) if (runs[i].s === 'X' && runs[i].t1 - runs[i].t0 <= R.closeGap) runs[i].s = 'A';
  // (a voiced run too short to see joins its longer voiced neighbour)
  const voiced = (r) => r && r.s !== 'X' && r.s !== 'A';
  for (let changed = true; changed; ) {
    changed = false;
    for (let i = 0; i < runs.length; i++) {
      const r = runs[i];
      if (!voiced(r) || r.t1 - r.t0 >= R.minHold) continue;
      const a = voiced(runs[i - 1]) ? runs[i - 1] : null, b = voiced(runs[i + 1]) ? runs[i + 1] : null;
      const to = a && b ? (a.t1 - a.t0 >= b.t1 - b.t0 ? a : b) : a ?? b;
      if (!to) continue;
      to.t0 = Math.min(to.t0, r.t0);
      to.t1 = Math.max(to.t1, r.t1);
      to.sum += r.sum;
      to.n += r.n;
      runs.splice(i, 1);
      changed = true;
      break;
    }
  }
  // (neighbours of one shape after the joins: one run)
  const merged = [];
  for (const r of runs) {
    const last = merged.at(-1);
    if (last && last.s === r.s) (last.t1 = r.t1), (last.sum += r.sum), (last.n += r.n);
    else merged.push({ ...r });
  }
  runs = merged.map((r) => ({ s: r.s, t0: r.t0, t1: r.t1, loud: r.n ? r.sum / r.n : 0 }));
  return runs;
}

/* ---------------- the track ---------------- */

const r3 = (x) => Math.round(x * 1000) / 1000;
const ampOf = (loud, R) => r3(R.ampLo + (R.ampHi - R.ampLo) * clamp(loud));

/** Keys from the runs: one per run at its middle, its viseme by shape, its amp by its loudness (closed and rest: 1). */
function keysFromRuns(runs, R) {
  return runs.map((r) => ({ t: r3((r.t0 + r.t1) / 2), v: R.shapes[r.s] ?? 'rest', amp: r.s === 'X' || r.s === 'A' ? 1 : ampOf(r.loud, R), s: r.s }));
}

/** The loudness at t (the frames' nearest). */
function loudAt(frames, hop, t) {
  if (!frames.length) return 0;
  const i = clamp(Math.round((t - frames[0].t) / hop), 0, frames.length - 1);
  return frames[i].loud;
}

/**
 * The text's spelling timed over the recording's voiced spans: phrases (split at the text's pauses) one per span when they
 * are as many, else the whole text over all the voiced time; each key's amp from the recording's loudness there; a rest
 * key in the middle of each silence (X), the lips closed (MBP) in a short one (A).
 */
export function alignText(text, runs, frames, hop, R = RULES) {
  const V = visemesOf(text);
  const phrases = [[]];
  for (const x of V) {
    if (x.v === 'rest') phrases.at(-1).length && phrases.push([]);
    else phrases.at(-1).push(x);
  }
  if (!phrases.at(-1).length) phrases.pop();
  // (the voiced spans: runs between X, the closed lips A counted as speech)
  const spans = [];
  for (const r of runs) {
    if (r.s === 'X') continue;
    const last = spans.at(-1);
    if (last && Math.abs(last.t1 - r.t0) < 1e-6) last.t1 = r.t1;
    else spans.push({ t0: r.t0, t1: r.t1 });
  }
  const keys = [];
  const lay = (items, segs) => {
    const W = items.reduce((a, x) => a + x.w, 0);
    const T = segs.reduce((a, s) => a + (s.t1 - s.t0), 0);
    if (!(W > 0) || !(T > 0)) return;
    // (voiced time → the recording's time)
    const at = (u) => {
      for (const s of segs) {
        const d = s.t1 - s.t0;
        if (u <= d) return s.t0 + u;
        u -= d;
      }
      return segs.at(-1).t1;
    };
    let acc = 0;
    for (const x of items) {
      const t = at(((acc + x.w / 2) / W) * T);
      acc += x.w;
      keys.push({ t: r3(t), v: x.v, amp: ampOf(loudAt(frames, hop, t), R) });
    }
  };
  if (phrases.length > 1 && phrases.length === spans.length) phrases.forEach((p, i) => lay(p, [spans[i]]));
  else lay(phrases.flat(), spans);
  for (const r of runs) if (r.s === 'X' || r.s === 'A') keys.push({ t: r3((r.t0 + r.t1) / 2), v: R.shapes[r.s], amp: 1, s: r.s });
  keys.sort((a, b) => a.t - b.t);
  return keys;
}

/** The track kept to R.maxKeys: the shortest gaps' keys dropped first (their neighbours carry the mouth). */
function capKeys(keys, R) {
  const max = Math.max(2, R.maxKeys | 0);
  while (keys.length > max) {
    let bi = 1, bd = Infinity;
    for (let i = 1; i < keys.length - 1; i++) {
      const d = keys[i + 1].t - keys[i - 1].t;
      if (d < bd) (bd = d), (bi = i);
    }
    keys.splice(bi, 1);
  }
  return keys;
}

/**
 * A recording → a viseme track { dur, keys: [{ t, v, amp, s? }], text, src, shapes }: keys mouthAt plays (faceAnim.js),
 * shapes the Rhubarb runs [{ s, t0, t1 }] (for the panel's line and shapeAt; not saved). o: { text: a transcript, src: the
 * file's name, rules }.
 */
export function lipTrackFromAudio(data, sr, o = {}) {
  const R = o.rules ?? RULES;
  const { frames, hop, dur } = analyseFrames(data, sr, R);
  const runs = shapeRuns(frames, hop, R);
  const text = String(o.text ?? '').trim();
  const keys = capKeys(text ? alignText(text, runs, frames, hop, R) : keysFromRuns(runs, R), R);
  return {
    dur: r3(dur),
    keys,
    text,
    src: String(o.src ?? ''),
    shapes: runs.map((r) => ({ s: r.s, t0: r3(r.t0), t1: r3(r.t1) })),
  };
}

/** The Rhubarb shape at t of a lipTrackFromAudio track (its runs'), X outside them. */
export function shapeAt(track, t) {
  for (const r of track?.shapes ?? []) if (t >= r.t0 && t < r.t1) return r.s;
  return 'X';
}

/** A short line of the track's shapes, for the panel: 'X A F D …' (runs, at most n). */
export function shapesLine(track, n = 40) {
  const S = (track?.shapes ?? []).map((r) => r.s);
  return S.length > n ? S.slice(0, n).join(' ') + ' …' : S.join(' ');
}
