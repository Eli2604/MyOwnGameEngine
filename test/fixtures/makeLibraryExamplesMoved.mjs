// FEAT-205: the library's group and story examples moved from code into their files (public/examples/groups/,
// stories/: the files are the source; ai/groups.js GROUP_PRESETS, ai/crews/crewGroups.js SHIP_CREW_GROUPS and
// SHIP_AGENTS, story/storyPage.js's example stories read them). snapshot() is what the code gives: each item normalized,
// hashed (sha256 of its JSON). Recorded once from the code as it was before the move (node
// test/fixtures/makeLibraryExamplesMoved.mjs writes test/fixtures/libraryExamplesMoved.json);
// test/libraryExamplesMoved.test.js compares the code reading the files with it.
import fs from 'node:fs';
import { createHash } from 'node:crypto';

const hash = (v) => createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 16);

export async function snapshot({ stories }) {
  const { GROUP_PRESETS, normalizeGroup } = await import('../../src/ai/groups.js');
  const { normalizeAgent } = await import('../../src/ai/agents.js');
  const { SHIP_CREW_GROUPS, SHIP_AGENTS } = await import('../../src/ai/crews/crewGroups.js');
  const by = (list, f) => Object.fromEntries(list.map((x) => [x.id ?? x.name, hash(f(x))]));
  return {
    presets: by(GROUP_PRESETS, normalizeGroup),
    crews: by(SHIP_CREW_GROUPS, normalizeGroup),
    shipAgents: by(SHIP_AGENTS, normalizeAgent),
    stories: by(stories, (s) => s),
  };
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('/makeLibraryExamplesMoved.mjs')) {
  const { exampleStories } = await import('../../src/story/examples.js');
  const s = await snapshot({ stories: exampleStories() });
  fs.writeFileSync(new URL('./libraryExamplesMoved.json', import.meta.url), JSON.stringify(s, null, 1) + '\n');
  console.log('written test/fixtures/libraryExamplesMoved.json');
}
