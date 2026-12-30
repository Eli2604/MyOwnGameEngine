/**
 * human.html's 🗣 Speech (WP-LIPSYNC2, FEAT-213; the user's answer to 676-679: "I want lip sync, with sound and text kept
 * close to the rigged object, expression, emotion"): a recording picked in the face tab (the right pane's emotions tab),
 * its words (the captions, the lip reading), an emotion over the line; previewed on every figure with its sound (the mouth
 * by the recording's keys, audio/lipAudio.js; the emotion by FaceAnim.feel, the emotion keys' ease); kept with the person
 * bound (agent.speech: its sound a data URL here, a sounds/ file of the project once saved; ai/agentLooksSave.js).
 *
 * speechLab({ figs: () => figures, agent: () => the agent bound or null, storage }) →
 *   { draw(box), pick(file | { bytes, name, mime }), setText(t), setEmotion(name), preview(), save(name?), fromAgent(name?),
 *     take(), state }
 * Browser only (AudioContext, the DOM); the take's logic is audio/speechTake.js's.
 */
import { decodeRecording, lipTrackFromAudio, shapesLine } from '../audio/lipAudio.js';
import { SPEECH, speechSoundName, soundMime, speechEmotions, normalizeAgentSpeech } from '../audio/speechTake.js';
import { emotionNames } from '../sim/faceEmotions.js';
import { FEEL } from '../sim/emotionKeys.js';
import { saveSpeechToAgent, agentSpeechOf } from '../ai/agentLooksSave.js';

/** Bytes as a data URL (base64 in chunks). */
function dataUrlOf(bytes, mime) {
  const parts = [];
  for (let i = 0; i < bytes.length; i += 0x8000) parts.push(String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)));
  return `data:${mime};base64,${btoa(parts.join(''))}`;
}
/** A data URL's bytes, or null. */
function bytesOf(url) {
  const m = /^data:[^;,]*;base64,(.*)$/s.exec(String(url ?? ''));
  if (!m) return null;
  const raw = atob(m[1]);
  const b = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) b[i] = raw.charCodeAt(i);
  return b;
}

export function speechLab({ figs = () => [], agent = () => null, storage = globalThis.localStorage } = {}) {
  const S = { name: '', mime: null, bytes: null, data: null, sr: 0, text: '', emotion: '', track: null, status: '' };
  let actx = null, src = null, timers = [], box = null;
  const say = (t) => {
    S.status = t;
    const el = box?.querySelector?.('[data-id="speechStatus"]');
    if (el) el.textContent = t;
  };
  const redraw = () => box && api.draw(box);
  const analyse = () => {
    if (!S.data) return null;
    S.track = lipTrackFromAudio(S.data, S.sr, { text: S.text, src: S.name });
    say(`${S.name}: ${S.track.keys.length} mouth keys over ${S.track.dur.toFixed(1)} s${S.text ? ' on its words' : ''}; shapes ${shapesLine(S.track, 20)}`);
    return S.track;
  };
  const api = {
    state: S,
    /** A recording: a File, or { bytes, name, mime }. → its track. */
    async pick(f) {
      const bytes = f?.bytes ? (f.bytes instanceof Uint8Array ? f.bytes : new Uint8Array(f.bytes)) : new Uint8Array(await f.arrayBuffer());
      if (bytes.length > SPEECH.agentMaxBytes) say(`${f.name}: ${Math.round(bytes.length / 1e5) / 10} MB: too large to keep with a person here (${SPEECH.agentMaxBytes / 1e6} MB); it previews`);
      const rec = await decodeRecording(bytes);
      Object.assign(S, { name: String(f.name ?? 'line.wav'), mime: f.mime ?? f.type ?? null, bytes, data: rec.data, sr: rec.sr });
      const T = analyse();
      redraw();
      return T;
    },
    setText(t) {
      S.text = String(t ?? '').trim();
      analyse();
    },
    setEmotion(name) {
      S.emotion = name || '';
    },
    /** The take as it would be kept with him (its sound a data URL), or null (nothing picked). */
    take() {
      if (!S.track || !S.bytes) return null;
      const sound = speechSoundName(S.name, S.mime);
      const mime = soundMime(S.name, S.mime);
      return normalizeAgentSpeech({ ...S.track, sound, mime, emotion: S.emotion || null, emotions: speechEmotions({ emotion: S.emotion }, S.track.dur), audio: { [sound]: dataUrlOf(S.bytes, mime) } });
    },
    /** Once on every figure: its sound, the mouth by its keys, its emotion keys by FaceAnim.feel. → whether it played. */
    async preview() {
      const T = S.track;
      if (!T) return say('Pick a recording first'), false;
      for (const t of timers) clearTimeout(t);
      timers = [];
      try {
        actx ??= new AudioContext();
        await actx.resume?.();
        const buf = actx.createBuffer(1, S.data.length, S.sr);
        buf.copyToChannel(S.data, 0);
        src?.stop?.();
        src = actx.createBufferSource();
        src.buffer = buf;
        src.connect(actx.destination);
        src.start();
      } catch (e) {
        console.warn('speech preview sound', e);
      }
      // (a fresh object each time: FaceAnim.speak says one object once)
      for (const f of figs()) f.say({ dur: T.dur, keys: T.keys, text: T.text });
      for (const K of speechEmotions({ emotion: S.emotion }, T.dur)) {
        const go = () => figs().forEach((f) => f.feel?.(K.emotion, K.amount ?? null, { for: K.for ?? FEEL.hold, side: K.side ?? undefined, easeIn: K.easeIn, easeOut: K.easeOut }));
        timers.push(setTimeout(go, K.u * T.dur * 1000));
      }
      say(`▶ ${S.name}${S.text ? `: “${S.text.slice(0, 80)}”` : ''}${S.emotion ? ` (${S.emotion})` : ''}`);
      return true;
    },
    /** Kept with the person named (default: the one bound). → his name, or null. */
    save(name = agent()) {
      if (!name) return say('Bind a person first (🧵 Strands › 💾 Save to agent, or &agent=)'), null;
      const take = api.take();
      if (!take) return say('Pick a recording first'), null;
      try {
        const r = saveSpeechToAgent(name, take, { storage });
        say(`✓ Kept with “${r.name}”: its sound, ${take.text ? 'its words, ' : ''}${take.keys.length} mouth keys${take.emotion ? `, ${take.emotion}` : ''}`);
        return r.name;
      } catch (e) {
        say(`⚠ Not kept: ${e?.message ?? e}`);
        return null;
      }
    },
    /** His speech read back (default: the one bound): its sound decoded, its words, its emotion. → whether he had one. */
    async fromAgent(name = agent()) {
      const sp = name ? agentSpeechOf(name, storage) : null;
      const url = sp?.audio?.[sp.sound];
      const bytes = bytesOf(url);
      if (!sp || !bytes) return say(`No speech kept with “${name ?? ''}”`), false;
      S.text = sp.text ?? '';
      S.emotion = sp.emotion ?? '';
      await api.pick({ bytes, name: sp.src || sp.sound, mime: sp.mime });
      say(`“${name}”'s speech: ${sp.src || sp.sound}`);
      return true;
    },
    draw(to) {
      box = to;
      to.replaceChildren();
      const lab = document.createElement('div');
      lab.textContent = '🗣 Speech from a recording';
      lab.style.cssText = 'font-weight:bold;margin-top:6px';
      const file = Object.assign(document.createElement('input'), { type: 'file', accept: '.wav,audio/*' });
      file.dataset.id = 'speechPick';
      file.title = 'A recorded line (WAV; another format the browser decodes): the mouth by its sound, no program installed';
      file.onchange = () => file.files?.[0] && api.pick(file.files[0]).catch((e) => say(`Could not read it: ${e?.message ?? e}`));
      const words = Object.assign(document.createElement('input'), { type: 'text', value: S.text, placeholder: 'Its words (captions, lip reading)' });
      words.dataset.id = 'speechText';
      words.style.width = '100%';
      words.onchange = () => api.setText(words.value);
      const emo = document.createElement('select');
      emo.dataset.id = 'speechEmotion';
      emo.title = 'The emotion over the line (eased in and out, the emotion keys)';
      for (const e of ['', ...emotionNames().filter((n) => n !== 'calm')]) emo.add(new Option(e || 'no emotion', e, false, e === S.emotion));
      emo.onchange = () => api.setEmotion(emo.value);
      const row = document.createElement('div');
      const b = (label, fn, id, title) => {
        const x = document.createElement('button');
        x.textContent = label;
        x.dataset.id = id;
        x.title = title;
        x.onclick = fn;
        return x;
      };
      row.append(
        b('▶ Preview', () => api.preview(), 'speechPreview', 'Its sound, the mouth and the emotion once on every figure'),
        b('💾 Keep with him', () => api.save(), 'speechSave', 'Its sound, words, mouth keys and emotion kept with the person bound (the Rig\'s library; in the project once saved)'),
        b('📂 His speech', () => api.fromAgent(), 'speechLoad', 'The speech kept with the person bound'),
      );
      const status = document.createElement('div');
      status.className = 'hint';
      status.dataset.id = 'speechStatus';
      status.textContent = S.status || (agent() ? `Kept with “${agent()}” when saved` : 'Bind a person (&agent=, 🧵 Strands › 💾 Save to agent) to keep it with him');
      to.append(lab, file, words, emo, row, status);
    },
  };
  return api;
}
