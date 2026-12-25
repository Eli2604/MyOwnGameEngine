// FEAT-7 (WP-ASSISTRIG): the assistant rigs a model (a template fitted to a test mesh: its bones inside it, its
// weights summing to 1), keys a clip from a tool call (unknown bones refused, turns clamped to the joints' limits),
// moves the camera (to, orbit, dolly, frame; over seconds, cancelled), and streams its replies (put together from
// pieces, Ollama's and an OpenAI-compatible endpoint's; stopped mid-way). No model is called.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { templateOf, fitTemplate, fitCheck, RIG_TEMPLATE_RULES } from '../src/objects/rigTemplate.js';
import { HUMAN_BONES } from '../src/objects/humanFit.js';
import { RIG_BONES } from '../src/objects/rigFit.js';
import { checkKeys, clampRot, CLIP_LIMITS, KEY_BONES } from '../src/rig/clipKeys.js';
import { planCameraMove, cameraAt, playCameraMove, ease } from '../src/editor/cameraMove.js';
import { streamReply, readStream } from '../src/editor/assistantStream.js';
import { chatLoop } from '../src/editor/assistantOllama.js';
import { openaiChatLoop } from '../src/editor/assistantRemote.js';
import { CLIP_BONES, CLIP_OPS, toolNamed, TOOL_GROUPS, pickToolGroups } from '../src/editor/assistantTools.js';

/** A box's surface as points (n × n a face), centre c, half sizes s. */
function box(out, c, s, n = 6) {
  for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) for (const f of [-1, 1]) {
    const a = -1 + (2 * i) / n, b = -1 + (2 * j) / n;
    out.push(c[0] + f * s[0], c[1] + a * s[1], c[2] + b * s[2]);
    out.push(c[0] + a * s[0], c[1] + f * s[1], c[2] + b * s[2]);
    out.push(c[0] + a * s[0], c[1] + b * s[1], c[2] + f * s[2]);
  }
}
/** A person of boxes: a trunk, a head, two arms hanging, two legs (1.8 m). */
function person() {
  const P = [];
  box(P, [0, 1.25, 0], [0.18, 0.3, 0.1]);
  box(P, [0, 1.68, 0], [0.1, 0.12, 0.1]);
  for (const x of [-0.1, 0.1]) box(P, [x, 0.48, 0], [0.07, 0.47, 0.07]);
  for (const x of [-0.25, 0.25]) box(P, [x, 1.2, 0], [0.05, 0.33, 0.05]);
  return new Float32Array(P);
}
/** A four-legged animal of boxes: a body, a head ahead (+z) and up, four legs, a tail. */
function animal() {
  const Q = [];
  box(Q, [0, 1.2, 0], [0.25, 0.25, 0.8]);
  box(Q, [0, 1.6, 1.0], [0.12, 0.15, 0.25]);
  for (const x of [-0.18, 0.18]) for (const z of [-0.65, 0.65]) box(Q, [x, 0.5, z], [0.06, 0.5, 0.06]);
  box(Q, [0, 1.0, -0.9], [0.03, 0.3, 0.03]);
  return new Float32Array(Q);
}
const sums = (w) => {
  const out = [];
  for (let k = 0; k < w.weight.length; k += 4) out.push(w.weight[k] + w.weight[k + 1] + w.weight[k + 2] + w.weight[k + 3]);
  return out;
};

test('rig this: a person and an animal told apart by their bounds; the template fitted, its bones inside the mesh, its weights summing to 1', () => {
  const H = person(), A = animal();
  assert.equal(templateOf(H), 'human');
  assert.equal(templateOf(A), 'quadruped');
  const h = fitTemplate(H);
  assert.equal(h.kind, 'human');
  assert.deepEqual(Object.keys(h.rig.bones).sort(), [...HUMAN_BONES].sort());
  assert.ok(h.check.ok, JSON.stringify(h.check));
  assert.equal(h.check.inside, HUMAN_BONES.length);
  for (const s of sums(h.weights)) assert.ok(Math.abs(s - 1) < 1e-3, `a vertex's weights sum to ${s}`);
  // (the arms' vertices on the arms' bones, the head's on the head's)
  assert.ok(h.rig.bones.head[1] > h.rig.bones.chest[1] && h.rig.bones.chest[1] > h.rig.bones.hips[1]);
  const q = fitTemplate(A, { like: 'deer' });
  assert.equal(q.kind, 'quadruped');
  assert.equal(q.rig.like, 'deer');
  assert.equal(q.rig.forward, '+z', 'the head the higher end');
  for (const b of RIG_BONES.filter((b) => !/^(trunk|lance|shield)/.test(b))) assert.ok(!q.check.outside.includes(b), `${b} outside`);
  for (const s of sums(q.weights)) assert.ok(Math.abs(s - 1) < 1e-3);
  // asked for a person, it is fitted as one whatever its shape
  assert.equal(fitTemplate(H, { kind: 'human', height: 1.6 }).rig.height, 1.6);
  assert.throws(() => fitTemplate(H, { kind: 'octopus' }), /kind: one of auto, human, quadruped/);
  // the check: a bone well out of the mesh named; weights off 1 fail it
  const bad = fitCheck(h.frame, { ...h.rig.bones, head: [0, 9, 0] }, h.weights);
  assert.deepEqual(bad.outside, ['head']);
  assert.equal(bad.ok, false);
  const w = { index: new Uint16Array(4), weight: new Float32Array([0.5, 0.2, 0, 0]) };
  assert.equal(fitCheck(new Float32Array([0, 0, 0, 1, 1, 1]), { a: [0.5, 0.5, 0.5] }, w).ok, false);
  assert.ok(RIG_TEMPLATE_RULES.humanTall > 1);
});

test('a clip keyed from a tool call: unknown bones refused, turns clamped to the joints’ limits', async () => {
  assert.deepEqual([...KEY_BONES].sort(), [...CLIP_BONES].sort(), 'the limits cover every bone the tool names');
  assert.ok(CLIP_OPS.includes('setKeys') && toolNamed('keyClip').input.properties.keys);
  assert.deepEqual(clampRot([0, 0, 80], CLIP_LIMITS.upperArmR), { rot: [0, 0, 80], over: [] });
  assert.deepEqual(clampRot([0, 40, 0], CLIP_LIMITS.shinR).over, [{ axis: 'y', from: 40, to: 15 }]);
  assert.throws(() => clampRot([0, 1], null), /three numbers/);
  // "wave the right hand twice over 2 s", as a model keys it
  const wave = [
    { bone: 'upperArmR', t: 0, rot: [0, 0, 150] },
    { bone: 'foreArmR', t: 0.5, rot: [0, 0, 40] },
    { bone: 'foreArmR', t: 1, rot: [0, 0, -10] },
    { bone: 'foreArmR', t: 1.5, rot: [0, 0, 40] },
    { bone: 'handR', t: 2, rot: [0, 0, 70] },
    { bone: 'shinR', t: 2, rot: [10, -30, 0] },
  ];
  const R = checkKeys(wave, { length: 2 });
  assert.equal(R.keys.length, 6);
  assert.deepEqual(R.keys.map((k) => k.u), [0, 0.25, 0.5, 0.75, 1, 1]);
  assert.deepEqual(R.clamped, [
    { bone: 'handR', t: 2, axis: 'z', from: 70, to: 45 },
    { bone: 'shinR', t: 2, axis: 'y', from: -30, to: -15 },
  ]);
  assert.deepEqual(R.keys[4].rot, [0, 0, 45]);
  assert.throws(() => checkKeys([{ bone: 'tail', t: 0, rot: [0, 0, 0] }, { bone: 'wing', t: 0, rot: [0, 0, 0] }], { length: 2 }), /No bone "tail", "wing": the bones are hips, /);
  assert.throws(() => checkKeys([{ bone: 'head', t: 3, rot: [0, 0, 0] }], { length: 2 }), /t: 0 to 2 s/);
  assert.throws(() => checkKeys([], { length: 2 }), /one at least/);
  // through the tool's own plan (editor/assistantAuthoring.js keyClip) on a clip of the library
  const { authoringPlans } = await import('../src/editor/assistantAuthoring.js');
  const { newClip } = await import('../src/ai/customAnims.js');
  const c = newClip({ name: 'Wave', length: 2 });
  const T = { clips: { clips: { [c.id]: c } } };
  const r = await authoringPlans.keyClip.call({}, { clip: c.id, op: 'setKeys', keys: wave }, T);
  assert.match(r.summary, /6 keys on upperArmR, foreArmR, handR, shinR; clamped to the joints' limits: handR z at 2 s 70° → 45°/);
  assert.equal(r.result.clamped.length, 2);
  const K = T.clips.clips[c.id].bones;
  assert.equal(K.foreArmR.keys.length, 3);
  assert.ok(Math.abs(K.handR.keys[0][3] - (45 * Math.PI) / 180) < 1e-6);
  await assert.rejects(() => authoringPlans.keyClip.call({}, { clip: c.id, op: 'setKeys', keys: [{ bone: 'tail', t: 0, rot: [0, 0, 0] }] }, T), /No bone "tail"/);
  // setKey clamped too, and says so
  const s = await authoringPlans.keyClip.call({}, { clip: c.id, op: 'setKey', bone: 'head', t: 1, rot: [0, 120, 0] }, T);
  assert.match(s.summary, /clamped to its limits: y 120° → 70°/);
});

test('the camera moved: to, orbit, dolly, frame; over seconds, eased, stopped by the next move', async () => {
  const from = { position: [0, 0, 10], target: [0, 0, 0] };
  assert.deepEqual(planCameraMove(from, { op: 'to', target: [5, 0, 0] }), { position: [5, 0, 10], target: [5, 0, 0] });
  const o = planCameraMove(from, { op: 'orbit', yaw: 90 });
  assert.deepEqual(o.position, [10, 0, 0]);
  const up = planCameraMove(from, { op: 'orbit', pitch: 200 });
  assert.ok(up.position[1] > 9.9 && up.position[1] < 10, 'the pitch kept under straight up');
  assert.deepEqual(planCameraMove(from, { op: 'dolly', by: 4 }).position, [0, 0, 6]);
  assert.deepEqual(planCameraMove(from, { op: 'dolly', by: 40 }).position, [0, 0, 0.3], 'no nearer than minDistance');
  assert.deepEqual(planCameraMove(from, { op: 'dolly', distance: 20 }).position, [0, 0, 20]);
  const f = planCameraMove(from, { op: 'frame' }, { box: { min: [-1, 0, -1], max: [1, 2, 1] }, fov: 50, aspect: 1.5 });
  assert.deepEqual(f.target, [0, 1, 0]);
  assert.ok(f.position[2] > 2 && f.position[1] > 1, JSON.stringify(f));
  assert.throws(() => planCameraMove(from, { op: 'spin' }), /op: one of to, orbit, dolly, frame/);
  assert.throws(() => planCameraMove(from, { op: 'dolly' }), /dolly: by/);
  // on the way: an orbit swings round the target (its distance kept), the short way
  const mid = cameraAt(from, o, 0.5);
  assert.ok(Math.abs(Math.hypot(...mid.position) - 10) < 1e-9);
  assert.ok(Math.abs(mid.position[0] - mid.position[2]) < 1e-9);
  assert.equal(ease(0.5, 'linear'), 0.5);
  assert.equal(ease(0.5), 0.5);
  assert.ok(ease(0.25, 'easeIn') < 0.25 && ease(0.25, 'easeOut') > 0.25);
  // played over 2 s on a frame clock of our own (0.25 s a frame): the last pose exactly its end
  let t = 0;
  const seen = [];
  const r = await playCameraMove((q) => seen.push(q), from, o, 2, { now: () => t, frame: (cb) => ((t += 250), cb()) });
  assert.deepEqual(r, { steps: 9, done: true });
  assert.deepEqual(seen.at(-1), o);
  // at once (0 s): one step
  assert.deepEqual(await playCameraMove(() => {}, from, o, 0), { steps: 1, done: true });
  // stopped when another move starts
  t = 0;
  let n = 0;
  const c = await playCameraMove(() => n++, from, o, 2, { now: () => t, frame: (cb) => ((t += 250), cb()), cancelled: () => n >= 3 });
  assert.deepEqual(c, { steps: 3, done: false });
  // the tools
  assert.ok(TOOL_GROUPS.movie.tools.includes('moveCamera') && TOOL_GROUPS.generate.tools.includes('rigModel'));
  for (const q of ['orbit the camera round the tower', 'dolly in over 3 seconds', 'frame the barn']) assert.ok(pickToolGroups(q).includes('movie'), q);
  assert.ok(pickToolGroups('rig this').includes('generate'));
});

/** A Response whose body comes in these pieces (a reader), cancellable. */
function streamed(pieces, { stall = false } = {}) {
  const enc = new TextEncoder();
  let i = 0, cancelled = false, wake = null;
  return {
    ok: true,
    cancelled: () => cancelled,
    body: {
      getReader: () => ({
        read: () => {
          if (cancelled) return Promise.resolve({ done: true });
          if (i < pieces.length) return Promise.resolve({ done: false, value: enc.encode(pieces[i++]) });
          if (stall) return new Promise((r) => (wake = r));
          return Promise.resolve({ done: true });
        },
        cancel: () => ((cancelled = true), wake?.({ done: true }), Promise.resolve()),
      }),
    },
  };
}

test('a streamed reply: put together from its pieces (Ollama’s and OpenAI’s), shown as it comes, stopped mid-way', async () => {
  // Ollama's: a JSON object a line, cut anywhere
  const lines = [
    JSON.stringify({ message: { role: 'assistant', content: 'Wav' }, done: false }),
    JSON.stringify({ message: { role: 'assistant', content: 'ing the ' }, done: false }),
    JSON.stringify({ message: { role: 'assistant', content: 'hand.' }, done: false }),
    JSON.stringify({ message: { role: 'assistant', content: '' }, done: true, eval_count: 7, prompt_eval_count: 30 }),
  ].join('\n');
  const S = streamReply('ollama');
  const deltas = [];
  for (let k = 0; k < lines.length; k += 13) deltas.push(...S.push(lines.slice(k, k + 13)));
  const j = S.end();
  assert.deepEqual(deltas, ['Wav', 'ing the ', 'hand.']);
  assert.equal(j.message.content, 'Waving the hand.');
  assert.equal(j.eval_count, 7);
  // OpenAI's: server-sent events, a tool call's arguments in pieces
  const O = streamReply('openai');
  const ev = (d) => `data: ${JSON.stringify({ choices: [{ delta: d }] })}\n\n`;
  const sse = ev({ content: 'On it' }) + ev({ tool_calls: [{ index: 0, id: 'c1', function: { name: 'moveCamera', arguments: '{"op":' } }] }) + ev({ tool_calls: [{ index: 0, function: { arguments: '"orbit","yaw":90}' } }] }) + 'data: [DONE]\n\n';
  const od = O.push(sse);
  const oj = O.end();
  assert.deepEqual(od, ['On it']);
  assert.equal(oj.choices[0].message.tool_calls[0].function.name, 'moveCamera');
  assert.deepEqual(JSON.parse(oj.choices[0].message.tool_calls[0].function.arguments), { op: 'orbit', yaw: 90 });
  // read off a body, piece by piece
  const got = [];
  const r = await readStream(streamed([lines.slice(0, 40), lines.slice(40)]), { onDelta: (d) => got.push(d) });
  assert.equal(got.join(''), 'Waving the hand.');
  assert.equal(r.message.content, 'Waving the hand.');
  // stopped mid-way: an AbortError carrying what came, the body let go
  const ac = new AbortController();
  const res = streamed([`${JSON.stringify({ message: { content: 'Half a ' }, done: false })}\n`], { stall: true });
  const p = readStream(res, { signal: ac.signal, onDelta: () => setTimeout(() => ac.abort(), 5) });
  await assert.rejects(p, (e) => e.name === 'AbortError' && e.partial === 'Half a ');
  assert.equal(res.cancelled(), true);
  // the tool loops stream when asked: the words as delta events, the reply whole at the end
  const events = [];
  const fake = async (url, init) => {
    assert.equal(JSON.parse(init.body).stream, true);
    return streamed([lines]);
  };
  const out = await chatLoop({ model: 'm', messages: [{ role: 'user', content: 'wave' }], tools: [], call: async () => ({}), onEvent: (e) => events.push(e), fetch: fake, stream: true });
  assert.equal(out.content, 'Waving the hand.');
  assert.deepEqual(events.filter((e) => e.type === 'delta').map((e) => e.content), ['Wav', 'ing the ', 'hand.']);
  assert.equal(events.at(-1).type, 'reply');
  const calls = [];
  let step = 0;
  const fakeO = async () => (step++ === 0 ? streamed([sse]) : streamed([ev({ content: 'Done.' }) + 'data: [DONE]\n\n']));
  const oo = await openaiChatLoop({ base: 'https://example.invalid/v1', model: 'm', messages: [{ role: 'user', content: 'orbit' }], tools: [], call: async (n, a) => (calls.push([n, a]), { ok: true }), fetch: fakeO, stream: true });
  assert.deepEqual(calls, [['moveCamera', { op: 'orbit', yaw: 90 }]]);
  assert.equal(oo.content, 'Done.');
});
