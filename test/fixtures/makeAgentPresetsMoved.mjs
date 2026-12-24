// Recorded once from the code before WP-F205b (FEAT-205) moved ai/agents.js AGENT_PRESETS into their files
// (public/examples/agents/) and the terminal's bayGap and shipFill into the scene (the place's terminal): each preset
// normalized, the Agent tab's templates, and the terminal as the code's numbers made it (its layout, its ship's and
// yard's stacks, its stats after five minutes' work), and the Port city's coast file as it was (its data now the scene's).
//   node test/fixtures/makeAgentPresetsMoved.mjs   → test/fixtures/agentPresetsMoved.json
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { AGENT_PRESETS, normalizeAgent, templatesFor } from '../../src/ai/agents.js';
import { attachTerminal, stepTerminal } from '../../src/world/transport/port/terminal.js';
import { diskScene } from '../../src/editor/sceneKeys.js';

/** The terminal of the Port city's harbour run for `seconds`: its layout and its boxes, hashed; its stats. */
export function terminalRun(seconds = 300) {
  const def = JSON.parse(JSON.stringify(diskScene('portCity').zones.harbour.terminal));
  const sim = { world: { events: [] } };
  const T = attachTerminal(sim, def, diskScene('portCity').lands);
  const L = { blocks: T.L.blocks, ship: T.L.ship, cranes: T.L.cranes };
  const at0 = createHash('sha256').update(JSON.stringify(T.boxes.map((b) => [b.x, b.y, b.z, b.color, b.kg]))).digest('hex');
  for (let k = 0; k < seconds * 10; k++) stepTerminal(sim, 0.1);
  const at1 = createHash('sha256').update(JSON.stringify(T.boxes.map((b) => [b.x, b.y, b.z]))).digest('hex');
  return { layout: createHash('sha256').update(JSON.stringify(L)).digest('hex'), boxes: T.boxes.length, at0, at1, stats: T.stats };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const out = {
    names: AGENT_PRESETS.map((a) => a.name),
    normalized: AGENT_PRESETS.map((a) => normalizeAgent(a)),
    templates: Object.fromEntries(['human', 'animal', 'vehicle', 'dog'].map((k) => [k, templatesFor([], k)])),
    terminal: terminalRun(),
    coast: JSON.parse(fs.readFileSync(new URL('../../public/examples/scenes/portCity/coast.json', import.meta.url), 'utf8')),
  };
  fs.writeFileSync(new URL('./agentPresetsMoved.json', import.meta.url), JSON.stringify(out, null, 1) + '\n');
  console.log(out.names.length, 'presets;', JSON.stringify(out.terminal));
}
