// PLAN3 EN: a voice of his or her own (audio/voice.js)
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeVoice, voiceFromBody, resolveVoice, voiceParams, renderVocal, VOCALS, vocalLod, VocalCache, speechFor, voiceSex, voiceOf, vocalState, setPlayerVoice, playerVoice, vocalFor, speechVolumeAt } from '../src/audio/voice.js';
import { bodyPreset } from '../src/sim/body.js';
import { normalizeAgent, agentToMan, squadFromAgents } from '../src/ai/agents.js';
import { toSceneFile, sceneFileText, readSceneFile, pickLibrary } from '../src/files/sceneFile.js';
import { load as loadSettings, save as saveSettings, defaults } from '../src/ui/settings.js';
import { SoundScape } from '../src/audio/sound.js';
import { QUALITY_PRESETS } from '../src/render/quality.js';

/** The pitch (Hz) by autocorrelation round the loudest part. */
function f0Of(d, sr) {
  let best = 0, at = 0;
  for (let i = 0; i < d.length; i++) if (Math.abs(d[i]) > best) (best = Math.abs(d[i])), (at = i);
  const s = Math.max(0, Math.min(d.length - 2400, at - 1000));
  let bl = 0, bv = -Infinity;
  for (let l = Math.floor(sr / 700); l < sr / 60; l++) {
    let c = 0, e = 0;
    for (let i = s; i < s + 1500; i++) (c += d[i] * d[i + l]), (e += d[i + l] * d[i + l]);
    const v = c / Math.sqrt(e + 1e-12);
    if (v > bv) (bv = v), (bl = l);
  }
  return sr / bl;
}
/** The share of the power above 1 kHz, by a plain DFT of a slice round the loudest part (the formants: more for a shorter tract). */
function highs(d, sr) {
  let at = 0, best = 0;
  for (let i = 0; i < d.length; i++) if (Math.abs(d[i]) > best) (best = Math.abs(d[i])), (at = i);
  const N = 1024, s = Math.max(0, Math.min(d.length - N, at - N / 2));
  let num = 0, den = 0;
  for (let k = 1; k < N / 2; k++) {
    let re = 0, im = 0;
    for (let n = 0; n < N; n++) {
      const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * n) / N);
      re += d[s + n] * w * Math.cos((2 * Math.PI * k * n) / N);
      im -= d[s + n] * w * Math.sin((2 * Math.PI * k * n) / N);
    }
    const m = re * re + im * im;
    if ((k * sr) / N > 1000) num += m;
    den += m;
  }
  return num / den;
}
const rms = (d) => Math.sqrt(d.reduce((a, x) => a + x * x, 0) / d.length);

test('a voice as kept: only what was set, each in its range; nothing set: null', () => {
  assert.equal(normalizeVoice(null), null);
  assert.equal(normalizeVoice({}), null);
  assert.equal(normalizeVoice({ junk: 3, sex: 'x' }), null);
  assert.deepEqual(normalizeVoice({ sex: 2, pitch: -20, rate: 1.2, lang: 'en-GB', speech: '  Daniel ' }), { sex: 1, pitch: -8, rate: 1.2, lang: 'en-GB', speech: 'Daniel' });
  assert.equal(normalizeVoice({ lang: 'not a lang!' }), null);
});

test('the body gives the voice: a woman, a tall man, a child, a seed of his own', () => {
  const man = voiceFromBody({ seed: 'a' });
  const woman = voiceFromBody({ body: bodyPreset('woman'), seed: 'a' });
  const tall = voiceFromBody({ body: bodyPreset('tallLean'), seed: 'a' });
  const old = voiceFromBody({ looks: { age: 1 }, seed: 'a' });
  assert.equal(man.sex, 1);
  assert.ok(woman.sex < 0.2, `the Woman preset: female (${woman.sex})`);
  assert.ok(tall.frame > man.frame, 'taller: a longer tract');
  assert.ok(woman.frame < man.frame, 'hers shorter');
  assert.ok(voiceFromBody({ looks: { beard: 'full' }, body: bodyPreset('woman') }).sex === 1, 'a full beard: a man');
  assert.deepEqual(voiceFromBody({ seed: 'a' }), man, 'stable');
  assert.notEqual(voiceFromBody({ seed: 'b' }).pitch, man.pitch, 'each his own');
  const P = voiceParams(man), Q = voiceParams(woman), C = voiceParams({ ...man, age: 0 }), O = voiceParams(old);
  assert.ok(P.f0 > 90 && P.f0 < 150, `a man ~115 Hz (${P.f0.toFixed(0)})`);
  assert.ok(Q.f0 > 170 && Q.f0 < 260, `a woman ~210 Hz (${Q.f0.toFixed(0)})`);
  assert.ok(C.f0 > 240 && C.fScale > P.fScale, 'a child: higher, a shorter tract');
  assert.ok(O.tremor.depth > 0 && P.tremor.depth === 0, 'an old voice trembles');
});

test('what was set over the body, and a squad of one agent not one voice ten times', () => {
  const V = resolveVoice({ sex: 0, pitch: 3 }, { seed: 'x' });
  assert.equal(V.sex, 0);
  assert.equal(V.pitch, 3);
  const a = voiceOf({ name: 'Knight', unit: 'Bravo', squad: 'B1', voice: { pitch: 2 } });
  const b = voiceOf({ name: 'Knight', unit: 'Bravo', squad: 'B2', voice: { pitch: 2 } });
  assert.notEqual(a.pitch, b.pitch, 'varied a little');
  assert.ok(Math.abs(a.pitch - 2) <= 0.6 && Math.abs(b.pitch - 2) <= 0.6, 'round what was set');
  const e = { name: 'Guard', squad: 'A1' };
  assert.equal(voiceOf(e), voiceOf(e), 'kept on him');
  assert.equal(vocalState({ health: 100 }), null);
  assert.deepEqual(vocalState({ health: 35, state: 'flee', maskOn: true }), { hurt: 0.5, fear: 1, mask: 'mask' });
});

test('the synthesiser: every vocal sound made, not silent, finite, in a few ms', () => {
  const V = resolveVoice(null, { seed: 1 });
  for (const k of VOCALS) {
    renderVocal(k, V); // (warm)
    const r = renderVocal(k, V);
    assert.ok(r.data.length > 1000, k);
    assert.ok(r.data.every(Number.isFinite), `${k}: finite`);
    assert.ok(rms(r.data) > 0.02, `${k}: heard (rms ${rms(r.data).toFixed(3)})`);
    assert.ok(r.ms < 60, `${k}: ${r.ms.toFixed(1)} ms`);
  }
});

test('his and hers: the pitch and the formants apart; the frame moves the formants', () => {
  const man = resolveVoice({ sex: 1, pitch: 0, frame: 1, breath: 0, rough: 0 }, { seed: 1 });
  const woman = resolveVoice({ sex: 0, pitch: 0, frame: 1, breath: 0, rough: 0 }, { seed: 1 });
  for (const k of ['shout', 'pain']) {
    const a = renderVocal(k, man), b = renderVocal(k, woman);
    const fa = f0Of(a.data, a.sr), fb = f0Of(b.data, b.sr);
    assert.ok(fb > fa * 1.4, `${k}: hers higher (${fa.toFixed(0)} vs ${fb.toFixed(0)} Hz)`);
  }
  const small = renderVocal('scream', { ...man, frame: 0.8, pitch: 0 }), large = renderVocal('scream', { ...man, frame: 1.25, pitch: 0 });
  assert.ok(highs(small.data, small.sr) > highs(large.data, large.sr), 'a small frame: brighter');
});

test('his state: under water and through a mask the highs go; the radio clips to its band', () => {
  const V = resolveVoice({ sex: 1, breath: 0, rough: 0 }, { seed: 2 });
  const free = renderVocal('shout', V, { seed: 1 });
  const water = renderVocal('shout', V, { seed: 1, state: { underwater: true } });
  const mask = renderVocal('shout', V, { seed: 1, state: { mask: 'mask' } });
  const radio = renderVocal('shout', V, { seed: 1, state: { radio: true } });
  assert.equal(water.post, 'water');
  assert.ok(highs(water.data, water.sr) < highs(free.data, free.sr) * 0.2, 'muffled under water');
  assert.ok(highs(mask.data, mask.sr) < highs(free.data, free.sr), 'dulled by the mask');
  assert.equal(radio.post, 'radio');
  const hurt = voiceOf({ name: 'x' });
  assert.ok(f0Of(renderVocal('pain', hurt, { state: { fear: 1 } }).data, 22050) > f0Of(renderVocal('pain', hurt).data, 22050) * 1.05, 'afraid: higher');
});

test('cheap: far voices simpler and cheaper, rendered once (the cache), the tiers set it', () => {
  assert.deepEqual(vocalLod(5, 3, 25), { formants: 3, sr: 16000 });
  assert.equal(vocalLod(60, 3, 25).formants, 2);
  assert.deepEqual(vocalLod(200, 3, 25), { formants: 1, sr: 8000 });
  const V = resolveVoice(null, { seed: 3 });
  const near = renderVocal('scream', V, vocalLod(5)), far = renderVocal('scream', V, vocalLod(200));
  assert.ok(far.data.length < near.data.length * 0.6, 'fewer samples');
  const C = new VocalCache(4);
  C.get('shout', V);
  C.get('shout', V);
  assert.equal(C.hits, 1);
  for (const k of ['pain', 'cough', 'laugh', 'cry']) C.get(k, V);
  assert.equal(C.map.size, 4, 'kept to its size');
  for (const q of ['ultra', 'high', 'medium', 'low', 'lowest']) assert.ok(QUALITY_PRESETS[q].voiceDetail >= 1 && QUALITY_PRESETS[q].vocalVoices >= 2, q);
  assert.ok(QUALITY_PRESETS.ultra.voiceNear > QUALITY_PRESETS.lowest.voiceNear);
});

test('the speech voice: by sex, language and seed; a named one; his pitch over its own', () => {
  const voices = [
    { name: 'Microsoft David - English (United States)', lang: 'en-US' },
    { name: 'Microsoft Zira - English (United States)', lang: 'en-US' },
    { name: 'Google UK English Female', lang: 'en-GB' },
    { name: 'Google UK English Male', lang: 'en-GB' },
    { name: 'Google Nederlands', lang: 'nl-NL' },
  ];
  assert.equal(voiceSex(voices[1]), 'f');
  assert.equal(voiceSex(voices[3]), 'm');
  const her = speechFor(resolveVoice({ sex: 0 }, { seed: 5 }), voices);
  assert.equal(voiceSex(her.voice), 'f');
  const him = speechFor(resolveVoice({ sex: 1 }, { seed: 5 }), voices);
  assert.equal(voiceSex(him.voice), 'm');
  assert.equal(speechFor(resolveVoice({ lang: 'nl' }, { seed: 5 }), voices).voice.lang, 'nl-NL');
  assert.equal(speechFor(resolveVoice({ speech: 'Google UK English Male' }, { seed: 5 }), voices).voice.name, 'Google UK English Male');
  const low = speechFor(resolveVoice({ sex: 1, pitch: -6 }, { seed: 5 }), voices), high = speechFor(resolveVoice({ sex: 1, pitch: 6 }, { seed: 5 }), voices);
  assert.ok(low.pitch < 1 && high.pitch > 1 && high.pitch <= 2);
  assert.ok(speechFor(resolveVoice({ rate: 1.5 }, { seed: 1 }), []).rate > 1.3);
  assert.equal(speechFor(resolveVoice(null, { seed: 1 }), []).voice, null, 'no voices: the default');
  assert.ok(speechVolumeAt(30, 3) < speechVolumeAt(3, 3));
});

test('saved with the agent: the library, a squad placed, a scene file read back; old agents load', async () => {
  const A = normalizeAgent({ name: 'Anna', kind: 'human', body: bodyPreset('woman'), voice: { sex: 0.1, rough: 0.6, junk: 1 } });
  assert.deepEqual(A.voice, { sex: 0.1, rough: 0.6 });
  assert.equal(normalizeAgent({ name: 'Old one' }).voice, null, 'an agent of before: no voice set');
  assert.equal(normalizeAgent({ name: 'Rex', kind: 'dog', voice: { sex: 0 } }).voice, null, 'a dog: none');
  assert.deepEqual(agentToMan(A).voice, { sex: 0.1, rough: 0.6 });
  const node = { ...squadFromAgents({ name: 'Choir', unit: 'Echo', side: 'red', members: [A, A], tactics: [] }), x: 10, z: 10 };
  assert.deepEqual(node.params.men[0].voice, { sex: 0.1, rough: 0.6 });
  const scene = { name: 'Voices', world: { size: [20, 8, 20], h: 0.5, ground: 'soil' }, objects: [node] };
  const lib = pickLibrary(scene, { agents: [A] });
  const back = readSceneFile(sceneFileText(toSceneFile(scene, { library: lib })));
  assert.deepEqual(back.scene.objects[0].params.men[1].voice, { sex: 0.1, rough: 0.6 }, 'in the squad');
  assert.deepEqual(normalizeAgent(back.library.agents[0]).voice, { sex: 0.1, rough: 0.6 }, 'in the library');
  // placed: each man his voice, the two apart
  const built = (await import('../src/models/fileModel.js')).fileModel('squad').build({ ...node.params });
  const [m1, m2] = built.enemies;
  assert.deepEqual(m1.voice, { sex: 0.1, rough: 0.6 });
  assert.notEqual(voiceOf(m1).pitch, voiceOf(m2).pitch);
});

test("the player's own voice: in the settings, read back; the default a man's", () => {
  assert.equal(defaults().voice, null);
  const m = new Map();
  const S = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
  const s = loadSettings(S);
  s.voice = { sex: 0, pitch: 2, junk: 1 };
  saveSettings(s, S);
  assert.deepEqual(loadSettings(S).voice, { sex: 0, pitch: 2 });
  setPlayerVoice(loadSettings(S).voice);
  assert.equal(playerVoice().sex, 0);
  assert.equal(voiceOf({ isPlayer: true }), playerVoice());
  setPlayerVoice(null);
  assert.equal(playerVoice().sex, 1);
});

/** A stand-in AudioContext: counts the nodes made. */
function fakeCtx() {
  const made = {};
  const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {} });
  const node = (k) => () => {
    made[k] = (made[k] ?? 0) + 1;
    const n = { gain: param(), frequency: param(), Q: param(), playbackRate: param(), positionX: param(), positionY: param(), positionZ: param(), connect: (x) => x, disconnect() {}, start() {}, stop() {} };
    return n;
  };
  return {
    made,
    currentTime: 0,
    sampleRate: 48000,
    createBufferSource: node('source'),
    createGain: node('gain'),
    createPanner: node('panner'),
    createBiquadFilter: node('filter'),
    createBuffer: (c, n, sr) => ((made.buffer = (made.buffer ?? 0) + 1), { sampleRate: sr, length: n, getChannelData: () => new Float32Array(n), copyToChannel() {} }),
  };
}

test('in the SoundScape: placed, few nodes a call, at most vocalVoices at once (the quieter dropped)', () => {
  const S = new SoundScape();
  const ctx = fakeCtx();
  Object.assign(S, { running: true, ctx, limiter: ctx.createGain(), voiceEnds: [], room: null, state: { listener: { pos: [0, 1.7, 0] } } });
  S.setQuality({ voiceDetail: 2, voiceNear: 10, vocalVoices: 3 });
  const before = { ...ctx.made };
  const r = S.vocal('shout', [3, 1.7, 0], resolveVoice(null, { seed: 1 }));
  assert.ok(r && r.dur > 0.3);
  const nodes = Object.entries(ctx.made).reduce((a, [k, v]) => a + v - (before[k] ?? 0), 0);
  assert.ok(nodes <= 6, `nodes a call: ${nodes}`);
  for (let i = 0; i < 5; i++) S.vocal('pain', [3 + i * 0.1, 1.7, 0], resolveVoice(null, { seed: i }));
  assert.equal(S.vocalEnds.length, 3, 'capped');
  assert.equal(S.vocal('grunt', [60, 1.7, 0], resolveVoice(null, { seed: 9 })), null, 'a quiet far one dropped while three louder sound');
  assert.equal(vocalFor({ type: 'shout' }), 'shout');
  assert.equal(vocalFor({ type: 'enemyHit', voice: {} }), 'pain');
  assert.equal(vocalFor({ type: 'enemyHit' }), null);
  // your own cough: no place, your voice
  assert.ok(S.cough());
});
