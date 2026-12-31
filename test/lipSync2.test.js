// WP-LIPSYNC2 (FEAT-213; the user's answer to 676-679, 2026-12-30: "I want lip sync, with sound and text kept close to the
// rigged object, expression, emotion"):
//  - a take keeps its sound (a file of the object's entry), its text, its mouth keys and its emotion track (audio/speechTake.js);
//  - the recording drives the mouth where a speech line is stored too, the text kept for the captions and the lip reading;
//  - the expression and the emotion track move the head's ARKit morph targets with the mouth (operator/objectHead.js);
//  - saveDesign keeps the sound file the take names, and drops it when the take is gone (objects/library.js);
//  - a person's speech kept with him (agent.speech, its sound a data URL; ai/agentLooksSave.js saveSpeechToAgent);
//  - the assistant's lipSyncFromAudio (lipsync group; MCP file → sound).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import RULES from '../src/files/rules/lipAudio.json' with { type: 'json' };
import { normalizeSpeechTake, normalizeAgentSpeech, speechSoundName, isSpeechSound, soundMime, speechEmotions, speechCaption, speechMouth, emotionMorphsAt, EMOTION_MORPHS, SPEECH } from '../src/audio/speechTake.js';
import { lipTrackFromAudio, decodeRecording } from '../src/audio/lipAudio.js';
import { normalizeSpeechTrack, normalizeObjectHead, resolveObjectHead } from '../src/objects/headFace.js';
import { attachHeadPlayback } from '../src/operator/objectHead.js';
import { ModelStore } from '../src/objects/modelStore.js';
import { saveDesign } from '../src/objects/library.js';
import { primitive } from '../src/objects/design.js';
import { normalizeAgent } from '../src/ai/agents.js';
import { saveSpeechToAgent, agentSpeechOf } from '../src/ai/agentLooksSave.js';
import { TOOLS, TOOL_GROUPS } from '../src/editor/assistantTools.js';
import { lipSyncMethods } from '../src/editor/assistantLipsync.js';
import { inlineFile } from '../scripts/mcpFiles.mjs';
import { writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const SR = 16000;
/** A 16-bit mono WAV of a voiced burst (an aa-like formant pair) between two silences. */
function wav() {
  const n = Math.round(1.2 * SR);
  const pcm = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const on = t > 0.3 && t < 0.9;
    pcm[i] = on ? Math.round(9000 * (Math.sin(2 * Math.PI * 800 * t) + 0.6 * Math.sin(2 * Math.PI * 1200 * t)) * 0.5) : 0;
  }
  const b = new ArrayBuffer(44 + n * 2), dv = new DataView(b);
  const tag = (o, s) => [...s].forEach((c, k) => dv.setUint8(o + k, c.charCodeAt(0)));
  tag(0, 'RIFF'); dv.setUint32(4, 36 + n * 2, true); tag(8, 'WAVE'); tag(12, 'fmt ');
  dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true); dv.setUint32(24, SR, true);
  dv.setUint32(28, SR * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true); tag(36, 'data'); dv.setUint32(40, n * 2, true);
  new Int16Array(b, 44).set(pcm);
  return new Uint8Array(b);
}
const memStore = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
};
const base64 = (u8) => Buffer.from(u8).toString('base64');

test('a take keeps its sound, text, mouth keys and emotion track; the cleaner drops what is not one', async () => {
  const rec = await decodeRecording(wav());
  const T = lipTrackFromAudio(rec.data, rec.sr, { text: 'ah', src: 'Line 1.wav' });
  assert.ok(T.keys.length > 0);
  const sound = speechSoundName('Line 1.wav', null);
  assert.equal(sound, `${SPEECH.soundPrefix}Line-1.wav`);
  assert.ok(isSpeechSound(sound) && !isSpeechSound('object.glb'));
  assert.equal(soundMime('a.mp3'), 'audio/mpeg');
  assert.equal(soundMime('a.bin', 'audio/ogg'), 'audio/ogg');
  const emotions = speechEmotions({ emotion: 'joy', amount: 0.8 }, T.dur);
  assert.equal(emotions.length, 1);
  assert.deepEqual([emotions[0].u, emotions[0].emotion, emotions[0].amount], [0, 'joy', 0.8]);
  assert.deepEqual(speechEmotions({ emotion: 'calm' }, 1), [], 'calm: no key');
  const S = normalizeSpeechTake({ ...T, sound, mime: 'audio/wav', emotion: 'joy', emotions, junk: 1, audio: { [sound]: 'data:audio/wav;base64,AAAA' } });
  assert.equal(S.sound, sound);
  assert.equal(S.mime, 'audio/wav');
  assert.equal(S.text, 'ah');
  assert.equal(S.emotion, 'joy');
  assert.equal(S.emotions.length, 1);
  assert.ok(!('junk' in S) && !('audio' in S), 'an object\'s take: no audio map (its sound is a file of the entry)');
  assert.equal(normalizeSpeechTake({ ...T, sound: '../evil.wav' }).sound, undefined, 'a file name only');
  // (headFace's cleaner is the take's)
  assert.deepEqual(normalizeSpeechTrack(S), S);
  const h = normalizeObjectHead({ v: 1, speech: 'hello there', audioTrack: S });
  assert.equal(resolveObjectHead({ headFace: h }, [], null).audioTrack.sound, sound);
});

test('the recording drives the mouth where a speech line is stored too; the text kept for the captions', () => {
  const take = { dur: 1, keys: [{ t: 0.5, v: 'AA', amp: 1 }], text: 'the recorded words' };
  assert.equal(speechMouth({ speech: 'a typed line', audioTrack: take }), 'recording');
  assert.equal(speechCaption({ speech: 'a typed line', audioTrack: take }), 'the recorded words');
  assert.equal(speechCaption({ speech: 'a typed line', audioTrack: { ...take, text: '' } }), 'a typed line', 'no words: the line');
  assert.equal(speechMouth({ speech: 'a typed line' }), 'text');
  assert.equal(speechMouth({}), null);
  const root = new THREE.Group();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshStandardMaterial());
  mesh.morphTargetDictionary = { jawOpen: 0 };
  mesh.morphTargetInfluences = [0];
  root.add(mesh);
  const h = attachHeadPlayback(root, { speech: 'mm mm mm', audioTrack: take }, { loop: false, t0: performance.now() - 500 });
  assert.equal(h.caption, 'the recorded words');
  mesh.onBeforeRender();
  assert.ok(mesh.morphTargetInfluences[0] > 0.4, 'aa from the recording, not the line\'s m');
  h.stop();
});

test('the expression and the emotion track move the head\'s morph targets with the mouth', () => {
  const W = emotionMorphsAt(null, 0, 'joy', false, {});
  assert.deepEqual(Object.keys(W).sort(), [...EMOTION_MORPHS].sort());
  assert.ok(W.mouthSmileLeft > 0.5 && W.mouthSmileRight > 0.5, 'joy: the corners up');
  assert.equal(emotionMorphsAt(null, 0, 'calm', false, {}).mouthSmileLeft, 0, 'calm: none');
  const sad = emotionMorphsAt(null, 0, 'sad', false, {});
  assert.ok(sad.mouthFrownLeft > 0.5 && sad.browInnerUp > 0.5, 'sad: the corners down, the brows in up');
  // (while it speaks the mouth's channels are a share of the emotion's)
  const shout = emotionMorphsAt(null, 0, 'shout', false, {}).jawOpen;
  assert.ok(Math.abs(emotionMorphsAt(null, 0, 'shout', true, {}).jawOpen - shout * SPEECH.mouthShare) < 1e-9);
  // (a key over the line wins over the expression once eased in)
  const take = { dur: 4, emotions: speechEmotions({ emotion: 'sad' }, 4) };
  const mid = emotionMorphsAt(take, 2, 'joy', false, {});
  assert.ok(mid.mouthFrownLeft > 0.5 && mid.mouthSmileLeft < 0.05, 'sad over joy');
  // (played: the brows on a head with morph targets)
  const root = new THREE.Group();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshStandardMaterial());
  mesh.morphTargetDictionary = { jawOpen: 0, browInnerUp: 1, mouthFrownLeft: 2 };
  mesh.morphTargetInfluences = [0, 0, 0];
  root.add(mesh);
  const track = { dur: 4, keys: [{ t: 1, v: 'AA', amp: 1 }], emotions: take.emotions };
  const h = attachHeadPlayback(root, { expression: 'calm', audioTrack: track }, { loop: false, t0: performance.now() - 2000 });
  mesh.onBeforeRender();
  assert.ok(mesh.morphTargetInfluences[1] > 0.5 && mesh.morphTargetInfluences[2] > 0.5, 'sad: brows and corners');
  h.stop();
});

test('saveDesign keeps the sound file the take names, and drops it when the take is gone', async () => {
  const S = new ModelStore();
  const E0 = await saveDesign(S, primitive('sphere', { size: 0.3 }), { name: 'Bust' });
  const sound = speechSoundName('hi.wav');
  const bytes = wav();
  await S.putFiles(E0.id, [{ name: sound, data: bytes }]);
  const take = { dur: 1, keys: [{ t: 0.5, v: 'AA', amp: 1 }], sound, mime: 'audio/wav' };
  const E1 = await saveDesign(S, primitive('sphere', { size: 0.3 }), { entry: { ...E0, headFace: { v: 1, morphs: [], audioTrack: take } } });
  const f = E1.files.find((q) => q.name === sound);
  assert.ok(f, 'listed with the entry');
  assert.equal(f.type, 'audio/wav');
  assert.equal(f.size, bytes.length);
  assert.equal((await S.files(E1.id)).find((q) => q.name === sound)?.data.length, bytes.length, 'its bytes kept');
  // (saved again: still there; the project's library file carries it)
  const E2 = await saveDesign(S, primitive('sphere', { size: 0.3 }), { entry: E1 });
  assert.ok(E2.files.some((q) => q.name === sound));
  const J = await S.exportJson();
  assert.ok(J.entries.find((e) => e.id === E2.id).files.some((q) => q.name === sound && q.data), 'in models.json');
  // (the take taken off: its sound goes)
  const E3 = await saveDesign(S, primitive('sphere', { size: 0.3 }), { entry: { ...E2, headFace: { v: 1, morphs: [], speech: 'hi' } } });
  assert.ok(!E3.files.some((q) => q.name === sound));
  assert.equal(await S.db.get('files', `${E3.id}/${sound}`), undefined);
});

test('a person\'s speech kept with him: its sound a data URL, read back; too large not kept', () => {
  const St = memStore();
  const sound = speechSoundName('hello.wav');
  const take = { dur: 1, keys: [{ t: 0.5, v: 'AA', amp: 1 }], text: 'hello', sound, mime: 'audio/wav', emotion: 'anger', emotions: speechEmotions({ emotion: 'anger' }, 1), audio: { [sound]: `data:audio/wav;base64,${base64(wav())}` } };
  const r = saveSpeechToAgent('Mara', take, { storage: St });
  assert.equal(r.name, 'Mara');
  const sp = agentSpeechOf('Mara', St);
  assert.equal(sp.text, 'hello');
  assert.equal(sp.emotion, 'anger');
  assert.ok(sp.audio[sound].startsWith('data:audio/wav;base64,'));
  assert.equal(normalizeAgent({ name: 'X', kind: 'human', speech: take }).speech.sound, sound);
  assert.equal(normalizeAgent({ name: 'Rex', kind: 'dog', speech: take }).speech, undefined, 'a person\'s only');
  assert.equal(normalizeAgentSpeech({ ...take, audio: { [sound]: 'https://elsewhere/x.wav' } }).audio, undefined, 'a data URL or a project path only');
  assert.equal(normalizeAgentSpeech({ ...take, audio: { [sound]: 'sounds/hello.wav' } }).audio[sound], 'sounds/hello.wav');
  const huge = `data:audio/wav;base64,${'A'.repeat(Math.ceil(RULES.speech.agentMaxBytes * 4 / 3) + 100)}`;
  assert.throws(() => saveSpeechToAgent('Mara', { ...take, audio: { [sound]: huge } }, { storage: St }), /too large/);
  saveSpeechToAgent('Mara', null, { storage: St });
  assert.equal(agentSpeechOf('Mara', St), null, 'taken away');
});

test('the assistant\'s lipSyncFromAudio: declared in lipsync, keeps the recording with the object through its panel', async () => {
  const T = TOOLS.find((t) => t.name === 'lipSyncFromAudio');
  assert.ok(T && T.kind === 'view');
  for (const k of ['object', 'sound', 'file', 'text', 'emotion']) assert.ok(T.input.properties[k], k);
  assert.ok(TOOL_GROUPS.lipsync.tools.includes('lipSyncFromAudio'));
  assert.equal(typeof lipSyncMethods.lipSyncFromAudio, 'function');
  // (MCP: a path read into its sound)
  const dir = mkdtempSync(join(tmpdir(), 'lipsync2-'));
  try {
    const p = join(dir, 'line.wav');
    writeFileSync(p, wav());
    const a = inlineFile('lipSyncFromAudio', { file: p, object: 'Bust' });
    assert.match(a.sound, /^data:audio\/wav;base64,/);
    assert.equal(a.fileName, 'line.wav');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  // (a fake 📦 Objects panel: what the tool hands it)
  let got = null;
  const entry = { id: 'bust', name: 'Bust' };
  const P = {
    store: { list: async () => [entry] },
    doc: () => ({ entry, mesh: {} }),
    select: async () => {},
    async speechFromRecording(o) {
      got = o;
      const rec = await decodeRecording(o.bytes);
      const track = lipTrackFromAudio(rec.data, rec.sr, { text: o.text, src: o.name });
      return { take: normalizeSpeechTake({ ...track, sound: speechSoundName(o.name, o.mime), mime: soundMime(o.name, o.mime), emotion: o.emotion, emotions: speechEmotions(o, track.dur) }), track };
    },
  };
  const api = { o: { objects: { panel: P } }, ed: {} };
  const r = await lipSyncMethods.lipSyncFromAudio.call(api, { object: 'Bust', sound: `data:audio/wav;base64,${base64(wav())}`, fileName: 'line.wav', text: 'ah', emotion: 'joy', play: false });
  assert.equal(got.name, 'line.wav');
  assert.equal(got.text, 'ah');
  assert.equal(got.emotion, 'joy');
  assert.ok(got.bytes instanceof Uint8Array && got.bytes.length > 44);
  assert.equal(r.object, 'Bust');
  assert.equal(r.sound, speechSoundName('line.wav'));
  assert.equal(r.emotion, 'joy');
  assert.ok(r.keys > 0 && r.played === false);
  await assert.rejects(() => lipSyncMethods.lipSyncFromAudio.call(api, { sound: 'AAAA', emotion: 'nope' }), /emotion: one of/);
  await assert.rejects(() => lipSyncMethods.lipSyncFromAudio.call(api, {}), /Give the recording/);
});
