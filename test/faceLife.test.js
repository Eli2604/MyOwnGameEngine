// WP-FACELIFE (AAA-1): the face answering at the close-up. The pupils widen with fear, anger and pain over the light's
// (eyes.json pupil.emotion, operator/eyeLife.js pupilArousal); a sad face that reads (faceLife.json sad); the mouth from the
// voice's sound (operator/faceAnswer.js soundFeatures, easeSound, soundMouth, blendMouth; audio/voiceTap.js; FaceAnim's
// listen, the SoundScape's vocal tapped); expressions toward whom he faces (faceAnswer.json toward, answerOf, expressionOf,
// FaceAnim.setState).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EYE_RULES, EyeLife, pupilArousal, pupilStep } from '../src/operator/eyeLife.js';
import { FaceAnim, LIFE, EXPRESSIONS, expressionOf, faceStateOf } from '../src/operator/faceAnim.js';
import { faceShapeWeights } from '../src/operator/faceShapes.js';
import { FACE_ANSWER, soundFeatures, easeSound, soundMouth, blendMouth, courageOf, whoOf, answerOf } from '../src/operator/faceAnswer.js';
import { tapVoice, setVoiceTap, voiceTapOf, endVoiceTap } from '../src/audio/voiceTap.js';
import { SoundScape } from '../src/audio/sound.js';
import { resolveVoice } from '../src/audio/voice.js';

const P = EYE_RULES.pupil;
const V = FACE_ANSWER.voice;
const HEAD = JSON.parse(readFileSync(new URL('../public/library/objects/anatomy/heads/ict-face/head.json', import.meta.url), 'utf8'));
const NAMES = HEAD.exprs.map((e) => e.name);
const W = (w, n) => w[NAMES.indexOf(n)];

/* ---------- 1. pupils that answer ---------- */

test('the pupils: fear, anger and pain widen them over the light\'s; calm adds nothing; the sum capped', () => {
  assert.equal(pupilArousal({ calm: 1 }), 0);
  assert.equal(pupilArousal(null), 0);
  for (const e of ['fear', 'anger', 'pain']) assert.ok(pupilArousal({ [e]: 1 }) > 0.5, e);
  assert.ok(pupilArousal({ fear: 1 }) > pupilArousal({ anger: 1 }), 'fear widens more than anger');
  assert.ok(Math.abs(pupilArousal({ fear: 0.5 }) - 0.5 * P.emotion.mm.fear) < 1e-9, 'by the emotion\'s share');
  assert.equal(pupilArousal({ fear: 1.5, pain: 1.5, anger: 1.5 }), P.emotion.max, 'capped');
});

test('the pupils: under the same light an afraid face\'s wider; bright light still narrows it, dark widens it; the look slider scales it', () => {
  const run = (lux, arousal, scale = 1, n = 80) => {
    const E = new EyeLife();
    for (let i = 0; i < n; i++) E.step(0.1, { lux, arousal, scale });
    return E;
  };
  const calm = run(300, 0), afraid = run(300, pupilArousal({ fear: 1 }));
  assert.ok(afraid.mm > calm.mm + 1, `afraid ${afraid.mm} vs calm ${calm.mm}`);
  assert.ok(run(100000, pupilArousal({ fear: 1 })).mm < afraid.mm, 'bright light narrows the afraid pupil');
  assert.ok(run(0.05, 0).mm > calm.mm, 'the dark widens it');
  assert.ok(afraid.mm <= P.max, 'within its range');
  assert.ok(Math.abs(run(300, 0, 0.5).P[0] - calm.mm * 0.5) < 1e-6, 'the look slider\'s scale on the uniform');
  // (arousal widens quicker than the light's dilation)
  assert.ok(pupilStep(3, 6, 0.5, P, true) > pupilStep(3, 6, 0.5, P, false), 'aroused: quicker');
  assert.equal(pupilStep(6, 3, 0.5, P, true), pupilStep(6, 3, 0.5, P, false), 'narrowing as before');
});

test('the pupils: the ICT head has no pupil shape of its own (its pupil is the shader\'s, the same uniform)', () => {
  assert.equal(NAMES.length, 55);
  assert.ok(!NAMES.some((n) => /pupil/i.test(n)), 'none of its 55 shapes is a pupil shape');
});

/* ---------- 2. a sad face that reads ---------- */

test('sad: the inner brows up, the corners down, the lids heavy, on the sculpted head\'s arrays and the ICT head\'s shapes', () => {
  const S = LIFE.emotions.sad.pose;
  assert.ok(S.browIn >= 0.85 && S.browOut < 0 && S.corner <= -0.75 && S.lid >= 0.3, 'the pose');
  const F = new FaceAnim({ seed: 3 });
  F.setState('sad');
  for (let i = 0; i < 90; i++) F.update(1 / 60);
  assert.ok(F.B[0] > 0.8, `inner brows up ${F.B[0]}`);
  assert.ok(F.B[2] < -0.7, `corners down ${F.B[2]}`);
  assert.ok(F.A[1] > 0.35 && F.A[2] > 0.35, `lids heavy ${F.A[1]}`);
  const w = faceShapeWeights(F, NAMES);
  assert.ok(W(w, 'browInnerUp_L') > 0.8 && W(w, 'browInnerUp_R') > 0.8, 'ICT: inner brows up');
  assert.ok(W(w, 'mouthFrown_L') > 0.8, 'ICT: corners down');
  assert.ok(W(w, 'mouthShrugLower') > 0.4, 'ICT: the chin raised');
  assert.ok(W(w, 'eyeBlink_L') > 0.3, 'ICT: the lids heavier');
  assert.ok(W(w, 'cheekRaiser_L') < 0.05 && W(w, 'mouthSmile_L') < 0.01, 'no smile in it');
  // (crying stays the deeper one)
  assert.ok(LIFE.emotions.crying.life.tears > LIFE.emotions.sad.life.tears);
});

/* ---------- 3. the mouth from the voice's sound ---------- */

/** An analyser's frame for a tone of hz at amplitude a (sine): its samples and a spectrum (dB) with one peak. */
function frameOf(hz, a = 0.2, sr = 48000, n = 1024) {
  const time = new Float32Array(n), freq = new Float32Array(n / 2).fill(-140);
  for (let i = 0; i < n; i++) time[i] = a * Math.sin((2 * Math.PI * hz * i) / sr);
  if (hz > 0) freq[Math.round(hz / (sr / n))] = 20 * Math.log10(a);
  return { time, freq, sr };
}

test('the sound\'s features: the loudness by RMS between floor and ceil; the bands\' shares; silence off', () => {
  const lo = frameOf(400), hiss = frameOf(5000), mid = frameOf(2000);
  const f = soundFeatures(lo.freq, lo.time, lo.sr);
  assert.ok(f.on && f.loud > 0.5, `a loud tone ${f.loud}`);
  assert.ok(f.b[0] > 0.9, 'a 400 Hz tone in the low band');
  assert.ok(soundFeatures(hiss.freq, hiss.time, hiss.sr).b[3] > 0.9, 'a hiss in the high band');
  assert.ok(soundFeatures(mid.freq, mid.time, mid.sr).b[2] > 0.9, '2 kHz in the second formant\'s band');
  const s = soundFeatures(new Float32Array(512).fill(-200), new Float32Array(1024), 48000);
  assert.equal(s.loud, 0);
  assert.equal(s.on, false);
  assert.deepEqual(s.b, [0, 0, 0, 0]);
  const quiet = frameOf(400, 0.003);
  assert.ok(soundFeatures(quiet.freq, quiet.time, quiet.sr).loud < f.loud, 'quieter: less loud');
});

test('the sound\'s features eased: quick up, slower down; silence keeps the last shares', () => {
  const st = { loud: 0, b: [0, 0, 0, 0] };
  easeSound(st, { loud: 1, b: [1, 0, 0, 0], on: true }, 0.02);
  const up = st.loud;
  assert.ok(up > 0.4, `up in 20 ms: ${up}`);
  const st2 = { loud: 1, b: [1, 0, 0, 0] };
  easeSound(st2, { loud: 0, b: [0, 0, 0, 0], on: false }, 0.02);
  assert.ok(1 - st2.loud < up, 'down slower than up');
  assert.equal(st2.b[0], 1, 'the shares kept in silence');
});

test('the mouth from the sound: the viseme nearest its bands; the jaw by the loudness; silence shut', () => {
  const at = (n, loud = 0.8) => soundMouth({ loud, b: [...V.visemes[n]] });
  const oo = at('OO'), aa = at('AA'), s = at('S');
  assert.equal(oo.va, 'OO');
  assert.ok(oo.wide < 0 && oo.funnel > 0.3, 'oo: rounded, pushed out');
  assert.equal(aa.va, 'AA');
  assert.ok(aa.jaw > oo.jaw, 'aa: the jaw wider than oo');
  assert.equal(s.va, 'S');
  assert.ok(s.jaw < aa.jaw, 's: the teeth near together');
  assert.ok(at('AA', 0.9).jaw > at('AA', 0.3).jaw, 'louder: the jaw wider');
  const shut = at('AA', 0);
  assert.equal(shut.on, false);
  assert.equal(shut.jaw, 0);
  assert.ok(aa.u >= 0 && aa.u <= 0.5 && aa.vb !== aa.va, 'the second viseme and its share');
  const sum = Object.values(aa.w).reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(sum - 1) < 1e-9, 'the weights sum to 1');
});

test('the mouth blended: the spelling alone with no sound, the sound alone with no spelling, both: the jaw mostly the sound\'s', () => {
  const spell = { on: true, jaw: 0.2, wide: 0.5, lipUp: 0.1, tUp: 0, tOut: 0, funnel: 0, press: 0, rollU: 0, rollL: 0, va: 'EE', vb: 'S', u: 0.3 };
  const sound = { on: true, jaw: 0.8, wide: -0.5, lipUp: 0, tUp: 0, tOut: 0, funnel: 0.4, press: 0, rollU: 0, rollL: 0, va: 'OO', vb: 'OH', u: 0.1 };
  const a = blendMouth(spell, null);
  assert.equal(a.jaw, 0.2);
  assert.equal(a.va, 'EE');
  const b = blendMouth({ on: false }, sound);
  assert.equal(b.jaw, 0.8);
  assert.equal(b.va, 'OO');
  const c = blendMouth(spell, sound);
  assert.ok(Math.abs(c.jaw - (0.2 + 0.6 * V.blend.jaw)) < 1e-9, 'the jaw by blend.jaw');
  assert.ok(Math.abs(c.wide - (0.5 - 1.0 * V.blend.shape)) < 1e-9, 'the shapes by blend.shape');
  assert.equal(c.va, 'EE', 'the visemes\' names the spelling\'s');
  const d = blendMouth({ on: false }, { on: false });
  assert.equal(d.on, false);
  assert.equal(d.jaw, 0);
});

/** A tap that hears an open vowel at loud, until stopped. */
const fakeTap = (loud = 0.8, b = [0.18, 0.5, 0.27, 0.05]) => ({ live: true, read(out) { out.loud = loud; out.b = [...b]; out.on = loud > V.gate; return out; } });

test('the face hears a tap: his mouth opens by its sound with no line said; shut again once it stops', () => {
  const F = new FaceAnim({ seed: 1 });
  const tap = fakeTap();
  F.hear(tap);
  for (let i = 0; i < 20; i++) F.update(1 / 60);
  assert.ok(F.mouth.on && F.speaking, 'speaking by the sound');
  assert.ok(F.A[0] > 0.3, `the jaw open: ${F.A[0]}`);
  assert.equal(F.mouth.va, 'AA', 'the open vowel\'s viseme');
  const w = faceShapeWeights(F, NAMES);
  assert.ok(W(w, 'jawOpen') > 0.1, 'the ICT head\'s jaw');
  tap.live = false;
  for (let i = 0; i < 40; i++) F.update(1 / 60);
  assert.equal(F.mouth.on, false, 'shut once the sound stops');
  assert.ok(F.A[0] < 0.1, `the jaw shut: ${F.A[0]}`);
  assert.equal(F.tap, null, 'the dead tap let go');
});

test('his voice\'s tap found by his voice: a line said with sound opens the jaw more than its spelling alone; no tap, as before', () => {
  const voice = resolveVoice(null, { seed: 'facelife' });
  const run = (withTap) => {
    const F = new FaceAnim({ seed: 1 });
    const tap = fakeTap(1);
    if (withTap) setVoiceTap(voice, tap);
    F.speak('see me', 2, voice);
    let max = 0;
    for (let i = 0; i < 60; i++) (F.update(1 / 60), (max = Math.max(max, F.A[0])));
    endVoiceTap(voice, tap);
    return { F, max };
  };
  const a = run(false), b = run(true);
  assert.equal(a.F.voice, voice, 'speak keeps his voice');
  assert.ok(b.max > a.max, `with sound ${b.max} vs spelling ${a.max}`);
  assert.equal(voiceTapOf(voice), null, 'ended');
});

test('the voice tap: an AnalyserNode on the voice\'s node, read as the features; registered by voice; stopped, forgotten', () => {
  const conn = [];
  const an = {
    fftSize: 0, smoothingTimeConstant: 1,
    get frequencyBinCount() { return this.fftSize / 2; },
    getFloatFrequencyData(a) { a.fill(-140); a[Math.round(400 / (48000 / this.fftSize))] = -14; },
    getFloatTimeDomainData(a) { for (let i = 0; i < a.length; i++) a[i] = 0.2 * Math.sin((2 * Math.PI * 400 * i) / 48000); },
  };
  const ctx = { sampleRate: 48000, createAnalyser: () => an };
  const node = { connect: (x) => (conn.push(x), x), disconnect: (x) => conn.splice(conn.indexOf(x), 1) };
  const tap = tapVoice(ctx, node);
  assert.equal(an.fftSize, V.fft);
  assert.equal(an.smoothingTimeConstant, 0);
  assert.deepEqual(conn, [an], 'beside the node\'s own outputs');
  const f = tap.read({});
  assert.ok(f.on && f.b[0] > 0.9, 'a 400 Hz voice in the low band');
  const key = {};
  setVoiceTap(key, tap);
  assert.equal(voiceTapOf(key), tap);
  endVoiceTap(key, tap);
  assert.equal(voiceTapOf(key), null);
  assert.equal(tap.live, false);
  assert.equal(tap.read({}), null, 'a stopped tap reads nothing');
  assert.deepEqual(conn, [], 'disconnected');
});

test('the SoundScape: a vocal sound tapped by its voice while it plays (a context with analysers), none without', () => {
  const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {} });
  const node = () => ({ gain: param(), frequency: param(), Q: param(), playbackRate: param(), positionX: param(), positionY: param(), positionZ: param(), connect: (x) => x, disconnect() {}, start() {}, stop() {} });
  const analyser = () => ({ fftSize: 0, frequencyBinCount: 512, getFloatFrequencyData() {}, getFloatTimeDomainData() {} });
  const mk = (withAn) => ({
    currentTime: 0, sampleRate: 48000,
    createBufferSource: node, createGain: node, createPanner: node, createBiquadFilter: node,
    createBuffer: (c, n, sr) => ({ sampleRate: sr, length: n, getChannelData: () => new Float32Array(n), copyToChannel() {} }),
    ...(withAn ? { createAnalyser: analyser } : {}),
  });
  for (const withAn of [true, false]) {
    const S = new SoundScape();
    const ctx = mk(withAn);
    Object.assign(S, { running: true, ctx, limiter: ctx.createGain(), voiceEnds: [], room: null, state: { listener: { pos: [0, 1.7, 0] } } });
    S.setQuality({ voiceDetail: 2, voiceNear: 10, vocalVoices: 3 });
    const voice = resolveVoice(null, { seed: withAn ? 'tapped' : 'plain' });
    assert.ok(S.vocal('shout', [2, 1.7, 0], voice));
    assert.equal(!!voiceTapOf(voice), withAn, withAn ? 'tapped' : 'no analyser: no tap');
  }
});

/* ---------- 4. expressions toward whom he faces ---------- */

const ME = (o = {}) => ({ p: [0, 0, 0], side: 'red', ...o });

test('whom he faces: the one he looks at, talks to, aims at or targets; points and the gone not counted', () => {
  const a = { p: [1, 0, 0] }, b = { p: [2, 0, 0] };
  assert.equal(whoOf({ lookAtWho: a, target: b }), a);
  assert.equal(whoOf({ talkingTo: b }), b);
  assert.equal(whoOf({ aimAt: [1, 2, 3], target: b }), b, 'a point is not a person');
  assert.equal(whoOf({ lookAtWho: { gone: true }, target: null }), null);
  assert.equal(whoOf(null), null);
});

test('his courage: his own; else a veteran\'s more than a recruit\'s, an aggressive man\'s more', () => {
  assert.equal(courageOf({ courage: 0.9 }), 0.9);
  assert.ok(courageOf({ skill: 'veteran' }) > courageOf({ skill: 'recruit' }));
  assert.ok(courageOf({ aggression: 1 }) > courageOf({ aggression: 0 }));
  const c = courageOf({});
  assert.ok(c >= 0 && c <= 1);
});

test('the rules: an enemy (anger or fear by courage), a friend (a slight smile), a friend down (sad), a wound (pain), a beast (fear)', () => {
  const foe = { p: [3, 0, 0], side: 'blue' };
  assert.deepEqual(answerOf(ME({ courage: 0.9, lookAtWho: foe })), { expr: 'anger', amount: 0.75, when: 'hostile' });
  assert.equal(answerOf(ME({ courage: 0.1, lookAtWho: foe })).expr, 'fear');
  const pal = answerOf(ME({ talkingTo: { p: [1, 0, 0], side: 'red' } }));
  assert.equal(pal.expr, 'joy');
  assert.ok(pal.amount < 0.5, 'a slight smile');
  assert.equal(answerOf(ME({ lookAtWho: { p: [1, 0, 0], side: 'red', dead: true } })).expr, 'sad');
  assert.equal(answerOf(ME({ wounds: { armL: 1 } })).expr, 'pain');
  assert.equal(answerOf(ME({ physio: { pain: 12 } })).expr, 'pain');
  assert.equal(answerOf(ME({ lookAtWho: { p: [5, 0, 0], kind: 'dragon' } })).expr, 'fear');
  assert.equal(answerOf(ME({ lookAtWho: { p: [50, 0, 0], side: 'blue' } })), null, 'too far off');
  assert.equal(answerOf(ME({ dead: true, lookAtWho: foe })), null, 'the dead answer nothing');
  assert.equal(answerOf(ME()), null, 'nobody faced');
  assert.equal(answerOf(ME({ lookAtWho: { p: [1, 0, 0], side: 'neutral' } })), null, 'a neutral he does not talk to');
  // (the wound before the rest: the file's order)
  assert.equal(answerOf(ME({ wounds: { legL: 1 }, courage: 0.9, lookAtWho: foe })).expr, 'pain');
  for (const r of FACE_ANSWER.toward.rules) for (const k of ['expr', 'brave', 'afraid']) if (r[k]) assert.ok(EXPRESSIONS[r[k]], `${r.when}: ${r[k]} is an expression`);
});

test('his answer shows only where nothing stronger holds; faceStateOf carries it', () => {
  const answer = { expr: 'joy', amount: 0.3, when: 'friend' };
  assert.equal(expressionOf({ answer }), 'joy');
  assert.equal(expressionOf({ hurt: true, answer }), 'pain');
  assert.equal(expressionOf({ suppressed: true, answer: { expr: 'anger', amount: 0.75 } }), 'fear');
  assert.equal(expressionOf({ sad: true, answer }), 'sad', 'a mood first');
  assert.equal(expressionOf({}), 'calm');
  const s = faceStateOf(ME({ courage: 0.9, lookAtWho: { p: [3, 0, 0], isPlayer: true } }), 0);
  assert.deepEqual(s.answer, { expr: 'anger', amount: 0.75, when: 'hostile' });
  assert.equal(expressionOf(s), 'anger');
});

test('his answer on his face: at its amount, eased in slower than the expression set by name, and back to calm as slowly', () => {
  const ans = { expr: 'joy', amount: 0.3, when: 'friend' };
  const F = new FaceAnim({ seed: 2 });
  F.setState({ answer: ans });
  assert.equal(F.expr, 'joy');
  assert.ok(Math.abs(F.amount - 0.3) < 1e-9, 'its amount');
  assert.equal(F.fromAnswer, true);
  const G = new FaceAnim({ seed: 2 });
  G.setState('joy', 0.3);
  assert.equal(G.fromAnswer, false);
  for (let i = 0; i < 6; i++) (F.update(1 / 60), G.update(1 / 60));
  assert.ok(F.cur.corner > 0 && F.cur.corner < G.cur.corner, `eased in slower: ${F.cur.corner} < ${G.cur.corner}`);
  for (let i = 0; i < 400; i++) F.update(1 / 60);
  assert.ok(Math.abs(F.cur.corner - EXPRESSIONS.joy.corner * 0.3) < 0.01, 'there in time');
  F.setState({});
  assert.equal(F.expr, 'calm');
  assert.equal(F.wasAnswer, true);
  const c0 = F.cur.corner;
  for (let i = 0; i < 6; i++) F.update(1 / 60);
  const fast = new FaceAnim({ seed: 2 });
  fast.setState('joy', 0.3);
  for (let i = 0; i < 400; i++) fast.update(1 / 60);
  fast.setState('calm');
  for (let i = 0; i < 6; i++) fast.update(1 / 60);
  assert.ok(F.cur.corner > fast.cur.corner && F.cur.corner < c0, 'back to calm slower than by name');
  // (a real state takes over at its own ease)
  F.setState({ hurt: true });
  assert.equal(F.expr, 'pain');
  assert.equal(F.fromAnswer, false);
  assert.equal(F.wasAnswer, false);
});
