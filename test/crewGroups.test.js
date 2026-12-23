import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Frigate } from '../src/vehicles/water/frigateSim.js';
import { deckOf } from '../src/ai/crews/crew.js';
import { crewFromGroup, SHIP_CREW_GROUPS } from '../src/ai/crews/crewGroups.js';
import { stationAt } from '../src/ai/stations.js';
import { readItemFile, applyImport, toItemFile, itemFileText, depsOf } from '../src/editor/libraryFiles.js';
import { normalizeGroup, groupObject, exportGroups, importGroups } from '../src/ai/groups.js';
import { expandGroup } from '../src/models/agentGroup.js';
import { MODELS } from '../src/models/index.js';
import { shortHandedK } from '../src/ai/crewSkills.js';

const D = Math.PI / 180;
const DT = 1 / 30;
const windDirFor = (twa) => (Math.atan2(Math.sin(twa * D), -Math.cos(twa * D)) * 180) / Math.PI;
const file = async (name) => readItemFile(await readFile(new URL(`../public/examples/groups/${name}.group.json`, import.meta.url), 'utf8'), { want: 'group' });

test("a frigate's crew loaded from its group file mans its stations under way: on her deck, in her frame, while she heels", async () => {
  const R = await file('frigate-crew');
  const G = R.items[0];
  assert.equal(G.behaviour.vessel, 'frigate');
  const ship = new Frigate({ sails: 'set' });
  ship.steer(0);
  const crew = crewFromGroup(ship, G, { lib: R.deps.agents });
  assert.equal(crew.men.length, 50);
  assert.deepEqual(Object.fromEntries(['gunner', 'topman', 'seaman', 'helmsman', 'carpenter', 'boy'].map((r) => [r, crew.men.filter((m) => m.role === r).length])), { gunner: 8, topman: 12, seaman: 22, helmsman: 2, carpenter: 2, boy: 4 });
  assert.ok(crew.men.every((m) => m.station && stationAt(ship, m.station)), 'each at a station of hers');
  assert.ok(crew.men.every((m) => Array.isArray(m.skills) && m.skill), 'their trees and levels with them');
  const env = { wind: { speed: 12, dir: windDirFor(85) }, near: false };
  let maxHeel = 0, off = 0;
  for (let k = 0; k < 30 * 90; k++) {
    crew.step(DT);
    ship.step(DT, env);
    if (k % 30 === 0) ship.trim(0.3);
    maxHeel = Math.max(maxHeel, Math.abs(ship.state.heel));
    if (k > 30 * 20) for (const m of crew.men) if (deckOf(m.p) === 'aloft' || Math.abs(m.p[1] - stationAt(ship, m.station).at[1]) > 0.4) off++;
  }
  assert.ok(ship.state.knots > 2, `under way: ${ship.state.knots.toFixed(1)} kn`);
  assert.ok(maxHeel > 3 * D, `heeled ${(maxHeel / D).toFixed(1)}°`);
  assert.equal(off, 0, 'none off his deck');
  for (const m of crew.men) {
    const q = stationAt(ship, m.station);
    assert.ok(Math.hypot(m.p[0] - q.at[0], m.p[2] - q.at[2]) < 0.7, `${m.name} at ${m.station}`);
    const w = crew.worldOf(m), s = ship.toWorld(m.p);
    assert.ok(Math.hypot(w[0] - s[0], w[1] - s[1], w[2] - s[2]) < 1e-9);
  }
  // the gunners at the guns, the topmen at the topsail halyards
  assert.ok(crew.men.filter((m) => m.role === 'gunner').every((m) => /^gun\..*\.captain$/.test(m.station)));
  assert.ok(crew.men.filter((m) => m.role === 'topman').every((m) => /Topsail\.halyard/.test(m.station)));
});

test('a gun crew from gun-crew.group.json goes to quarters by its standing order, runs its drill from its clips’ acts and fires; a man down, slower', async () => {
  const R = await file('gun-crew');
  const run = (down) => {
    const ship = new Frigate({});
    const crew = crewFromGroup(ship, R.items[0], { lib: R.deps.agents });
    if (down) crew.men.find((m) => m.role === 'seaman').dead = true;
    const g = ship.guns['gun.starboard.7'];
    let tReady = null;
    for (let k = 0; k < 30 * 400 && !(g.fired > 0); k++) {
      crew.step(DT);
      ship.step(DT, { wind: { speed: 6, dir: 180 }, near: false });
      const gc = crew.guns['gun.starboard.7'];
      if (gc?.state === 'ready' && tReady == null) {
        tReady = crew.t;
        crew.order('fire', 'starboard');
      }
    }
    return { crew, g, tReady, gc: crew.guns['gun.starboard.7'] };
  };
  const A = run(false), B = run(true);
  for (const X of [A, B]) {
    assert.ok(X.g.fired > 0, 'fired');
    const acts = X.gc.log.filter((l) => l.clip).map((l) => l.act);
    for (const a of ['sponge', 'loadCartridge', 'loadWad', 'loadShot', 'ram', 'prime', 'elevate', 'fire']) assert.ok(acts.includes(a), `${a} by a clip's act`);
  }
  assert.equal(A.gc.hands.length, 4);
  assert.equal(B.gc.hands.length, 3);
  assert.ok(B.gc.k > A.gc.k * (shortHandedK(3, 4) - 1e-9));
  assert.ok(B.tReady > A.tReady * 1.12, `ready in ${A.tReady.toFixed(0)} s with four, ${B.tReady.toFixed(0)} s a man down`);
});

test("the crews' group files round-trip through the Groups library: read, imported, exported and read again the same; placed, the vessel with her crew", async () => {
  for (const [name, def] of [['frigate-crew', SHIP_CREW_GROUPS[0]], ['gun-crew', SHIP_CREW_GROUPS[1]]]) {
    const text = await readFile(new URL(`../public/examples/groups/${name}.group.json`, import.meta.url), 'utf8');
    const R = readItemFile(text, { want: 'group' });
    const G = R.items[0];
    const code = normalizeGroup(def);
    for (const m of code.members) delete m.agentDef;
    assert.deepEqual(G, code, `${name}: the file is the code's`);
    assert.ok(G.formation.slots.length >= 5 && G.behaviour.orders.length >= 2, 'its stations and orders in it');
    // into a library and out again
    const A = applyImport(R, { agents: [], groups: [] });
    assert.deepEqual(A.groups.map((g) => g.name), [G.name]);
    assert.ok(R.deps.agents.length >= 3 && A.agents.length === R.deps.agents.length, 'its seamen with it');
    const again = readItemFile(itemFileText(toItemFile('group', A.groups, depsOf('group', A.groups, { agents: A.agents }))));
    assert.deepEqual(again.items[0], G, 'exported again: the same');
    // the Groups' own JSON export and import keep it whole
    const lib = [];
    const [back] = importGroups(lib, exportGroups(A.groups, A.agents));
    assert.deepEqual({ ...back, id: 0 }, { ...normalizeGroup(withDefs(G, A.agents)), id: 0 });
    assert.deepEqual(back.behaviour.orders, G.behaviour.orders);
    assert.deepEqual(back.formation.slots, G.formation.slots);
    // placed in a scene: one object, its child the frigate with this crew; none of them on the ground
    const O = groupObject(G, A.agents);
    assert.equal(O.type, 'agentGroup');
    assert.equal(O.children?.[0]?.type, 'frigate');
    const P = O.children[0].params;
    assert.ok(P.hull === false && P.crewGroup?.members.every((m) => m.agentDef), 'her crew carried with its agents');
    assert.equal(expandGroup(O.params).enemies.length, 0);
    const built = MODELS.frigate.build({ ...Object.fromEntries(Object.entries(MODELS.frigate.params).map(([k, s]) => [k, s.value])), ...P }, { h: 0.25 });
    assert.ok(built.props[0].params.crewGroup, 'the frigate passes her crew group on to her world');
  }
});

function withDefs(G, agents) {
  const g = JSON.parse(JSON.stringify(G));
  for (const m of g.members) m.agentDef = agents.find((a) => a.name === m.agent);
  return g;
}
