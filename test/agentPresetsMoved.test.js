// WP-F205b (FEAT-205): the scenes' last code. The agents' presets are their files (public/examples/agents/, the index's
// `"preset": true` items; ai/agents.js AGENT_PRESETS reads them), the container terminal's ship fill and its blocks'
// bay gap are the scene's (portCity.scene.json, the harbour's terminal; world/transport/port/terminal.js only reads
// them) and the Port city's coast is the scene's (its lands.portCoast; coast.json made from it by scenes.mjs export).
// Each as the code made it before the move (test/fixtures/agentPresetsMoved.json, recorded from the code as it was:
// test/fixtures/makeAgentPresetsMoved.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { AGENT_PRESETS, normalizeAgent, templatesFor, ensureLibrary } from '../src/ai/agents.js';
import { terminalDefGaps, terminalLayout } from '../src/world/transport/port/terminal.js';
import { diskScene } from '../src/editor/sceneKeys.js';
import { derivedData, placeFrameFiles } from '../scripts/scenes.mjs';
import { SEA_Y, LAND, HW, K, BLOCKS, CITY_RAMP } from '../src/models/portCoast.js';
import { terminalRun } from './fixtures/makeAgentPresetsMoved.mjs';

const FIX = JSON.parse(fs.readFileSync(new URL('./fixtures/agentPresetsMoved.json', import.meta.url), 'utf8'));

test('the agents’ presets read from their files are the code’s, in its order; the Agent tab’s templates the same', () => {
  assert.deepEqual(AGENT_PRESETS.map((a) => a.name), FIX.names);
  assert.deepEqual(AGENT_PRESETS.map((a) => normalizeAgent(a)), FIX.normalized);
  // (a file's agent is already sound: normalized again it is itself)
  for (const a of AGENT_PRESETS) assert.deepEqual(normalizeAgent(a), a, a.name);
  for (const [k, want] of Object.entries(FIX.templates)) assert.deepEqual(templatesFor([], k), want, k);
  const mem = new Map();
  const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)) };
  assert.deepEqual(ensureLibrary(storage), FIX.normalized, 'the library seeded with them');
});

test('the agents’ index marks the presets; the rescue team’s people are not', () => {
  const idx = JSON.parse(fs.readFileSync(new URL('../public/examples/agents/index.json', import.meta.url), 'utf8'));
  assert.deepEqual(idx.items.filter((it) => it.preset).map((it) => it.title), FIX.names);
  assert.ok(idx.items.filter((it) => !it.preset).every((it) => it.category === 'The rescue team'));
});

test('the terminal’s ship fill and bay gaps are the scene’s: the same layout, boxes and work as the code’s numbers made', { timeout: 120000 }, () => {
  const def = diskScene('portCity').zones.harbour.terminal;
  assert.equal(def.shipFill, 0.7);
  assert.deepEqual(def.blocks.map((B) => B.bayGap), [0.4, 0.4]);
  assert.deepEqual(terminalDefGaps(def), []);
  assert.deepEqual(terminalRun(), FIX.terminal);
});

test('a terminal def without its numbers is said, not filled in by the code', () => {
  const def = JSON.parse(JSON.stringify(diskScene('portCity').zones.harbour.terminal));
  delete def.shipFill;
  delete def.blocks[1].bayGap;
  def.blocks[0].fill = 0; // (0 is a number)
  assert.deepEqual(terminalDefGaps(def), ['shipFill', 'blocks[1].bayGap']);
  assert.throws(() => terminalLayout(def), /lacks shipFill, blocks\[1\]\.bayGap/);
  assert.equal(terminalDefGaps(null).length, 12);
  terminalDefGaps(null).push('x');
  assert.equal(terminalDefGaps(null).length, 12);
});

test('the coast is the scene’s land: coast.json made from it is what it was; models/portCoast.js reads the same', async () => {
  const scene = diskScene('portCity');
  const { about, landFrom, ...was } = FIX.coast;
  const [F] = await placeFrameFiles();
  const { about: a2, landFrom: l2, ...now } = JSON.parse(F.text);
  assert.equal(l2, 'portCoast');
  assert.deepEqual(now, was);
  assert.deepEqual(derivedData(JSON.parse(F.text), scene), JSON.parse(F.text));
  const land = scene.lands.portCoast;
  assert.equal(SEA_Y, land.seaY);
  assert.equal(LAND, land.land);
  assert.deepEqual([HW, BLOCKS, CITY_RAMP], [land.hw, land.blocks, land.cityRamp]);
  assert.equal(K.water, 0);
  // (a land moved in the scene: the file made from it follows)
  const moved = JSON.parse(JSON.stringify(scene));
  moved.lands.portCoast.seaY = 7;
  assert.equal(derivedData(JSON.parse(F.text), moved).seaY, 7);
});
