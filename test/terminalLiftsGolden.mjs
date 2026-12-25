// FEAT-201 (PLAN3 GZ): the container terminal's lifts as the hand-coded hoists did them (a crane's spreader at 1.2 m/s
// loaded, 2.2 empty; a carrier's at 0.45), recorded: test/terminalLifts.test.js runs the same hour after the lifts
// moved onto cranes.rig.json's motor tracks and compares with test/fixtures/terminalLiftsGolden.json
// (`node test/terminalLiftsGolden.mjs --write` before the move).
import { writeFileSync } from 'node:fs';
import { SCENARIOS } from './scenes.js';
import { attachTerminal, stepTerminal } from '../src/world/transport/port/terminal.js';

const r = (x) => +x.toFixed(4);
/** An hour of the harbour's terminal, a fingerprint each minute: the cranes' joints, the carriers' hoists and places, the stats. */
export function terminalLifts(seconds = 3600) {
  const sim = { world: { events: [] } };
  const T = attachTerminal(sim, JSON.parse(JSON.stringify(SCENARIOS.portCity.zones.harbour.terminal)), SCENARIOS.portCity.lands);
  const out = [];
  for (let k = 1; k <= seconds * 10; k++) {
    stepTerminal(sim, 0.1);
    if (k % 600 === 0)
      out.push({
        t: k / 10,
        cranes: T.cranes.map((c) => [r(c.x), r(c.tz), r(c.ys), c.box ? c.box.id : -1]),
        carriers: T.carriers.map((c) => [r(c.x), r(c.z), r(c.b), c.box ? c.box.id : -1]),
        stats: { ...T.stats, carrierM: r(T.stats.carrierM ?? 0) },
      });
  }
  const sailed = T.events.filter((e) => e.type === 'vesselSailed').map((e) => ({ name: e.name, moves: e.moves, minutes: r(e.minutes) }));
  return { out, sailed };
}

if (process.argv.includes('--write')) {
  const G = terminalLifts();
  writeFileSync(new URL('./fixtures/terminalLiftsGolden.json', import.meta.url), JSON.stringify(G) + '\n');
  console.log(`terminal lifts: ${G.out.length} minutes recorded, ${G.sailed.length} ships sailed`);
}
