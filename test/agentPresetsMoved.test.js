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
import { diskScene } from '../src/files/sceneKeys.js';
import { derivedData, placeFrameFiles } from '../scripts/scenes.mjs';
import { SEA_Y, LAND, HW, K, BLOCKS, CITY_RAMP } from '../src/files/coastFile.js';
import { terminalRun } from './fixtures/makeAgentPresetsMoved.mjs';

const FIX = JSON.parse(fs.readFileSync(new URL('./fixtures/agentPresetsMoved.json', import.meta.url), 'utf8'));

// WP-KITS (FEAT-274, docs/engine/people/clothes-and-kit.md "No kits: the kitted people are agents") changed the presets
// on purpose after the move: the five kitted agents rebuilt from scratch and the kits' people added as agents (WP-KITS 1:
// eleven; WP-KITS 3: the baked guard, pirate and jet pilot). The move is still checked on every other preset.
const KITS_REBUILT = ['Crusader', 'Viking', 'Two-sword samurai', 'Riot officer', 'Miner'];
const KITS_NEW = ['Halberdier', 'Flemish militiaman', 'Crossbowman', 'Wizard', 'Veteran', 'Carnival reveller', 'Shaman', 'Raider',
  'Standard-bearer', 'Climber', 'Ninja', 'Guard', 'Pirate', 'Jet pilot'];
// WP-BLANKBODY (FEAT-274, the user's answer 359): the blank person every person is built from, a preset of his own; and
// every human preset that is no soldier starting from him (his kit's base 'person': what it leaves out, nothing, not a
// rifleman's IFAK, canteen and magazines), the rest of him as before.
const BLANK = ['Blank person'];
const REBASED = ['Knight', 'Samurai', 'Civilian', 'Legionary', 'Pikeman', 'Horse archer'];
// WP-SKILLDOOR (FEAT-456): the everyday people are civilians now, not soldiers (their archetype only; old saves updated
// by presetUpdates.json): compared as they were before.
const CIVILIANS = ['Civilian'];
const asBefore = (a) => (CIVILIANS.includes(a?.name) && a.archetype === 'civilian' ? { ...a, archetype: 'soldier' } : a);
// WP-SHELLCLOTH (FEAT-472): a person whose body is the library's pirate as a picture's shell, in cloth garments: new.
const SHELLS = ['Pirate (from a picture)'];
const notNew = (name) => !KITS_NEW.includes(name) && !BLANK.includes(name) && !SHELLS.includes(name);
// (WP-REBASE stage 3: the soldiers' kits name their base too, 'soldier', with the old saves' migration's version, ai/oldKits.js)
const unbased = (a) => {
  if (!a?.kit?.base) return a;
  const { base, v, ...kit } = a.kit;
  return { ...a, kit };
};

test('the agents’ presets read from their files are the code’s, in its order; the Agent tab’s templates the same', () => {
  const names = AGENT_PRESETS.map((a) => a.name);
  assert.deepEqual(names.filter(notNew), FIX.names);
  assert.deepEqual(names.filter((n) => KITS_NEW.includes(n)), KITS_NEW, 'WP-KITS’s agents, in their order');
  assert.deepEqual(names.filter((n) => BLANK.includes(n)), BLANK, 'the blank person (WP-BLANKBODY)');
  const now = new Map(AGENT_PRESETS.map((a) => [a.name, asBefore(normalizeAgent(a))]));
  for (const want of FIX.normalized) {
    if (KITS_REBUILT.includes(want.name)) assert.equal(now.get(want.name).kind, want.kind, want.name);
    else if (REBASED.includes(want.name)) {
      assert.equal(now.get(want.name).kit.base, 'person', `${want.name}: built from the blank person`);
      assert.deepEqual(unbased(now.get(want.name)), want, want.name);
    } else if (now.get(want.name)?.kit?.base === 'soldier') {
      assert.equal(want.kit?.base, undefined, `${want.name}: a soldier's kit named no base before stage 3`);
      assert.deepEqual(unbased(now.get(want.name)), want, want.name);
    } else assert.deepEqual(now.get(want.name), want, want.name);
  }
  // (a file's agent is already sound: normalized again it is itself)
  for (const a of AGENT_PRESETS) assert.deepEqual(normalizeAgent(a), a, a.name);
  for (const [k, want] of Object.entries(FIX.templates)) {
    assert.deepEqual(templatesFor([], k).filter(([key]) => notNew(key.slice(2))), want, k);
  }
  const mem = new Map();
  const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)) };
  assert.deepEqual(ensureLibrary(storage), AGENT_PRESETS.map((a) => normalizeAgent(a)), 'the library seeded with them');
});

test('the agents’ index marks the presets; the rescue team’s people are not', () => {
  const idx = JSON.parse(fs.readFileSync(new URL('../public/examples/agents/index.json', import.meta.url), 'utf8'));
  assert.deepEqual(idx.items.filter((it) => it.preset).map((it) => it.title), AGENT_PRESETS.map((a) => a.name));
  assert.deepEqual(idx.items.filter((it) => it.preset && notNew(it.title)).map((it) => it.title), FIX.names);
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

test('the coast is the scene’s land: coast.json made from it is what it was; src/files/coastFile.js reads the same', async () => {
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
