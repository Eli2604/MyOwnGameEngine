/**
 * The 💬 Text & speech pane (request 2026-12-16): write lines of text for the characters, choose
 * the emotion of each line — that sets the voice type, the tone and the speed — override them if
 * wanted, give the speaker, add a trigger (start, key, area, signal) and press ▶ Speak to hear it
 * through the browser's text-to-speech. Lines are saved in this browser (audio/speechLines.js;
 * fireSim.textLines), the same store the editor assistant's speech tools edit.
 *
 * mountSpeechPanel({ host, storage }) → panel API
 */
import { el } from '../ui/dom.js';
import { registerPane } from '../ui/panes.js';
import {
  EMOTION_VOICES, EMOTION_SPEECH_KEYS, VOICE_TYPES, VOICE_TYPE_KEYS, TONES, TONE_KEYS,
  SPEECH_TRIGGERS, SPEECH_TRIGGER_KEYS, loadSpeechLines, saveSpeechLines, addSpeechLine, updateSpeechLine,
  removeSpeechLine, findSpeechLine, speakLine, lineVoiceText, speechExampleLines, normalizeLine,
} from './speechLines.js';

const CSS = `
.speechPanel{position:fixed;left:24px;top:84px;width:min(620px,calc(100vw - 48px));max-height:calc(100vh - 110px);overflow:auto;z-index:63;background:#15181c;color:#eceae6;border:1px solid #3a3f47;border-radius:6px;padding:12px 14px;font:12px/1.45 system-ui,sans-serif;display:grid;gap:8px;box-shadow:0 8px 30px rgba(0,0,0,.45)}
.speechPanel[hidden]{display:none}
.speechPanel h3{margin:0;font-size:15px}
.speechPanel h4{margin:6px 0 0;font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:#ff9a4a}
.speechPanel .spRow{display:flex;flex-wrap:wrap;gap:4px;align-items:center;padding:6px;border:1px solid #2e343c;border-radius:4px}
.speechPanel input,.speechPanel select,.speechPanel button,.speechPanel textarea{font:inherit;background:#22272e;color:#eceae6;border:1px solid #343b44;border-radius:3px;padding:2px 5px}
.speechPanel input[type=text],.speechPanel textarea{flex:1 1 120px;min-width:0}
.speechPanel textarea{min-height:44px;resize:vertical}
.speechPanel input[type=number]{width:58px}
.speechPanel button{cursor:pointer}
.speechPanel .spSmall{color:#a9a6a0;font-size:11px}
.speechPanel .spOut{color:#ffcc88;min-height:16px}
.speechBtn.on{outline:1px solid #ff9a4a}
`;

export function mountSpeechPanel(o = {}) {
  const storage = o.storage ?? globalThis.localStorage;
  const panel = el('div', { id: 'speechPanel', class: 'speechPanel', hidden: true });
  panel.hidden = true;
  document.head?.append(el('style', {}, CSS));
  document.body.append(panel);
  try {
    registerPane(panel, { module: 'rig', id: 'speech', label: 'Text & speech', side: 'left', sides: ['left', 'right', 'float'] });
  } catch {
    /* (a bare page without the pane registry) */
  }
  const button = el('button', { class: 'speechBtn', title: 'Text & speech: lines, their emotion, voice type, tone and speed', onclick: () => api.toggle() }, '💬 Text & speech');
  (o.host ?? document.body).append(button);

  const api = {
    panel,
    button,
    storage,
    open: false,
    lines: loadSpeechLines(storage),
    status: '',
    reload() {
      this.lines = loadSpeechLines(this.storage);
      this.render();
    },
    save() {
      saveSpeechLines(this.lines, this.storage);
    },
    toggle() {
      this.open = !this.open;
      panel.hidden = !this.open;
      button.classList.toggle('on', this.open);
      if (this.open) this.render();
    },
    show() {
      this.open = true;
      panel.hidden = false;
      button.classList.add('on');
      this.render();
    },
    addLine(def = {}) {
      try {
        const { lines, line } = addSpeechLine(this.lines, { text: 'New line…', speaker: 'Speaker', emotion: 'neutral', ...def });
        this.lines = lines;
        this.save();
        this.status = `Line “${line.name}” added.`;
        this.render();
        return line;
      } catch (e) {
        this.fail(e);
      }
    },
    updateLine(ref, patch = {}) {
      try {
        this.lines = updateSpeechLine(this.lines, ref, patch);
        this.save();
        this.status = 'Line changed.';
        this.render();
      } catch (e) {
        this.fail(e);
      }
    },
    removeLine(ref) {
      try {
        this.lines = removeSpeechLine(this.lines, ref).lines;
        this.save();
        this.status = 'Line removed.';
        this.render();
      } catch (e) {
        this.fail(e);
      }
    },
    loadExamples() {
      this.lines = speechExampleLines();
      this.save();
      this.status = 'Example lines loaded.';
      this.render();
    },
    speak(ref, opts = {}) {
      const L = findSpeechLine(this.lines, ref);
      if (!L) return this.fail(`No line “${ref}”.`);
      const voices = opts.voices ?? globalThis.speechSynthesis?.getVoices?.() ?? [];
      const r = speakLine(L, { ...opts, voices });
      this.status = r.spoken
        ? `▶ “${L.text}” — ${lineVoiceText(L)} (pitch ${r.pitch}, rate ${r.rate}, volume ${r.volume}).`
        : `“${L.text}” — ${lineVoiceText(L)} (not spoken: ${r.reason ?? 'no speech synthesis here'}).`;
      this.render();
      return r;
    },
    fail(e) {
      this.status = `Error: ${e?.message ?? e}`;
      this.render();
    },
    render() {
      if (!this.open) return;
      panel.replaceChildren();
      panel.append(el('h3', {}, '💬 Text & speech ', el('span', { class: 'spSmall' }, 'text lines · emotion sets voice type, tone and speed · text-to-speech')));
      const bar = el('div', { class: 'spRow' },
        el('button', { title: 'Add a line', onclick: () => this.addLine({}) }, '＋ Line'),
        el('button', { title: 'Load the example lines (waving, angry, urgent, scared, sad)', onclick: () => this.loadExamples() }, 'Load examples'),
        el('span', { class: 'spSmall' }, `${this.lines.length} line${this.lines.length === 1 ? '' : 's'}`),
        el('button', { title: 'Close', onclick: () => this.toggle() }, '✕ Close'));
      panel.append(bar);
      if (!this.lines.length) panel.append(el('p', { class: 'spSmall' }, 'No text lines yet: press ＋ Line or Load examples.'));
      for (const raw of this.lines) {
        const L = normalizeLine(raw);
        const row = el('div', { class: 'spRow' });
        const speaker = el('input', { type: 'text', value: L.speaker, placeholder: 'Speaker', style: 'flex:0 1 90px', title: 'Who says it (the character or agent name)', onchange: (e) => this.updateLine(L.id, { speaker: e.target.value }) });
        const text = el('textarea', { placeholder: 'The text to say…', title: 'The line', onchange: (e) => this.updateLine(L.id, { text: e.target.value }) }, L.text);
        const emotion = el('select', { title: 'The emotion: it sets the voice type, the tone and the speed', onchange: (e) => this.updateLine(L.id, { emotion: e.target.value, voiceType: EMOTION_VOICES[e.target.value].voiceType, tone: EMOTION_VOICES[e.target.value].tone, speed: EMOTION_VOICES[e.target.value].speed }) },
          ...EMOTION_SPEECH_KEYS.map((k) => el('option', { value: k, selected: k === L.emotion }, EMOTION_VOICES[k].label)));
        const voiceType = el('select', { title: 'Voice type', onchange: (e) => this.updateLine(L.id, { voiceType: e.target.value }) },
          ...VOICE_TYPE_KEYS.map((k) => el('option', { value: k, selected: k === L.voiceType }, VOICE_TYPES[k].label)));
        const tone = el('select', { title: 'Tone', onchange: (e) => this.updateLine(L.id, { tone: e.target.value }) },
          ...TONE_KEYS.map((k) => el('option', { value: k, selected: k === L.tone }, TONES[k].label)));
        const speed = el('input', { type: 'number', min: 0.5, max: 2, step: 0.05, value: L.speed, title: 'Speed (× the voice’s rate)', onchange: (e) => this.updateLine(L.id, { speed: +e.target.value }) });
        const trigger = el('select', { title: 'What makes it play', onchange: (e) => this.updateLine(L.id, { trigger: e.target.value }) },
          ...SPEECH_TRIGGER_KEYS.map((k) => el('option', { value: k, selected: k === L.trigger }, SPEECH_TRIGGERS[k])));
        row.append(speaker, el('button', { title: 'Say the line (text-to-speech in the resolved voice)', onclick: () => this.speak(L.id) }, '▶ Speak'), el('button', { title: 'Delete this line', onclick: () => this.removeLine(L.id) }, '✕'));
        row.append(text);
        row.append(el('span', { class: 'spSmall' }, 'emotion'), emotion, el('span', { class: 'spSmall' }, 'voice'), voiceType, el('span', { class: 'spSmall' }, 'tone'), tone, el('span', { class: 'spSmall' }, 'speed ×'), speed);
        if (L.trigger === 'press') row.append(el('span', { class: 'spSmall' }, 'key'), el('input', { type: 'text', value: L.key ?? 'E', style: 'flex:0 1 40px', title: 'The key', onchange: (e) => this.updateLine(L.id, { key: e.target.value }) }));
        else if (L.trigger === 'signal') row.append(el('span', { class: 'spSmall' }, 'signal'), el('input', { type: 'text', value: L.signal ?? '', style: 'flex:0 1 90px', title: 'The signal name', onchange: (e) => this.updateLine(L.id, { signal: e.target.value }) }));
        row.append(el('span', { class: 'spSmall' }, 'when'), trigger);
        panel.append(row);
      }
      panel.append(el('div', { class: 'spOut' }, this.status));
    },
  };
  return api;
}
