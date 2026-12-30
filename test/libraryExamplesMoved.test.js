// FEAT-205: the library's group and story examples are their files (public/examples/groups/, stories/), read by
// files/exampleItems.js: ai/groups.js GROUP_PRESETS, ai/crews/crewGroups.js SHIP_CREW_GROUPS and SHIP_AGENTS,
// story/examples.js's storylines. What the code gives from the files is what it gave when they were code
// (test/fixtures/libraryExamplesMoved.json, recorded before the move by test/fixtures/makeLibraryExamplesMoved.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { snapshot } from './fixtures/makeLibraryExamplesMoved.mjs';
import { exampleStories, gateStory } from '../src/story/examples.js';

const FIXTURE = JSON.parse(fs.readFileSync(new URL('./fixtures/libraryExamplesMoved.json', import.meta.url), 'utf8'));

test('the group presets, the ships\' crews and their seamen, the example stories: from their files, as they were', async () => {
  const now = await snapshot({ stories: exampleStories() });
  // (changed on purpose since the move: WP-FILM1, FEAT-241 (3), docs/engine/vehicles/ship-crew-and-voyages.md — the
  // frigate crew's brace order takes its hands off the guns at once, its `preempt` rule; without it the crew is as it was)
  const { SHIP_CREW_GROUPS } = await import('../src/ai/crews/crewGroups.js');
  const { normalizeGroup } = await import('../src/ai/groups.js');
  const frigate = JSON.parse(JSON.stringify(normalizeGroup(SHIP_CREW_GROUPS.find((g) => g.id === 'ship-frigate-crew'))));
  const brace = frigate.behaviour.orders.find((o) => o.id === 'brace');
  assert.deepEqual(brace.preempt, [{ after: 0, below: 61 }], 'the brace first (WP-FILM1)');
  delete brace.preempt;
  // (and FEAT-273, WP-OLDLOOKS, docs/engine/people/clothes-and-kit.md: the older clothing colour, chains and rope are no
  // longer looks, so a normalized agent has no outfit, outfitAmount, chains or ropes; with those defaults put back where
  // ai/agents.js LOOKS had them, every crew and ship's agent is as it was)
  const OLD = { outfit: '#5b6347', outfitAmount: 0, chains: false, ropes: false };
  // (and FEAT-274 WP-REBASE stage 2, docs/engine/people/clothes-and-kit.md: the seamen's kit, null (a rifleman's, the
  // gunner's a machine gun) before, is the blank person's with a seaman's knife, IFAK and water; with null put back, as it was)
  const SEAMAN_KIT = JSON.stringify({ base: 'person', primary: 'none', mags: 0, frag: 0, flash: 0, knife: true, medkit: 'ifak', water: 1 });
  const withOld = (v) => {
    if (Array.isArray(v)) return v.map(withOld);
    if (!v || typeof v !== 'object') return v;
    const o = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'kit' && x && JSON.stringify(x) === SEAMAN_KIT ? null : withOld(x)]));
    if (!o.looks || typeof o.looks !== 'object' || !('tattoos' in o.looks)) return o;
    const L = { outfit: OLD.outfit, outfitAmount: OLD.outfitAmount };
    let past = false;
    for (const [k, x] of Object.entries(o.looks)) {
      L[k] = x;
      if (k === 'tattoos') (L.chains = OLD.chains), (L.ropes = OLD.ropes), (past = true);
    }
    return { ...o, looks: past ? L : o.looks };
  };
  const h = (v) => createHash('sha256').update(JSON.stringify(withOld(v))).digest('hex').slice(0, 16);
  const { normalizeAgent } = await import('../src/ai/agents.js');
  const { SHIP_AGENTS } = await import('../src/ai/crews/crewGroups.js');
  for (const g of SHIP_CREW_GROUPS) now.crews[g.id] = h(g.id === 'ship-frigate-crew' ? frigate : JSON.parse(JSON.stringify(normalizeGroup(g))));
  for (const a of SHIP_AGENTS) now.shipAgents[a.id ?? a.name] = h(JSON.parse(JSON.stringify(normalizeAgent(a))));
  for (const k of Object.keys(FIXTURE)) assert.deepEqual(now[k], FIXTURE[k], k);
});

test('the examples are copies; the code makes none of them', () => {
  const a = gateStory();
  a.name = 'changed';
  assert.equal(gateStory().name, 'The castle gate');
  for (const [f, re] of [['../src/ai/groups.js', /id: 'preset-/], ['../src/ai/crews/crewGroups.js', /name: 'Gunner'|id: 'ship-/], ['../src/story/examples.js', /newStory|addNode/]])
    assert.doesNotMatch(fs.readFileSync(new URL(f, import.meta.url), 'utf8'), re, f);
});
