import { test } from 'node:test';
import assert from 'node:assert/strict';
import { saveAsPreset, loadUserPresets, templatesFor, newAgent, AGENT_PRESETS } from '../src/ai/agents.js';

// FEAT-247 (2): the Agent tab's ⭐ Save as preset keeps the agent as a preset of the user's, offered by New agent
const mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; };

test('an agent saved as a preset is offered to start a new one from, and the new one is a copy of it', () => {
  const st = mem();
  assert.equal(saveAsPreset({ name: 'Scout', kind: 'human', notes: 'light' }, st), 'Scout');
  assert.equal(saveAsPreset({ name: 'Scout', kind: 'human', notes: 'lighter' }, st), 'Scout'); // (the same name replaced)
  const mine = loadUserPresets(st);
  assert.equal(mine.length, 1);
  const T = templatesFor([], 'human', mine);
  assert.ok(T.some(([k, l]) => k === 'u:Scout' && /yours/.test(l)));
  assert.ok(!templatesFor([], 'vehicle', mine).some(([k]) => k === 'u:Scout'));
  const lib = [];
  const a = newAgent(lib, { kind: 'human', from: 'u:Scout' }, mine);
  assert.equal(a.name, 'Scout');
  assert.equal(a.notes, 'lighter');
});

test('a preset of the files keeps its name: the user\'s copy is "(mine)"', () => {
  const st = mem();
  const P = AGENT_PRESETS.find((a) => a.kind === 'human');
  assert.equal(saveAsPreset(P, st), `${P.name} (mine)`);
  assert.equal(saveAsPreset(P, null), null);
});
