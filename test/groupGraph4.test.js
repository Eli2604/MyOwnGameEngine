import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { TEAM_MODELS, normalizeTeam, roundOf, teamParams, teamGroupOf, teamObjectOf, convertTeams } from '../src/ai/groupTeams.js';
import { normalizeGroup, groupParams } from '../src/ai/groups.js';
import { validateFlow } from '../src/ai/groupFlow.js';
import { playFlowOf } from '../src/ai/groupFlowPresets.js';
import { expandGroup, teamDefaults, convertSceneTeams } from '../src/models/groupExpand.js';
import { fileModel } from '../src/models/fileModel.js';
import { MODELS } from '../src/models/index.js';
import { readSceneFile } from '../src/files/sceneFile.js';
import { liftPlaces } from '../src/models/composite.js';
import RULES from '../src/files/rules/groupTeams.json' with { type: 'json' };

/**
 * WP-GROUPGRAPH4 (FEAT-448 stage 3, first part): the scenes' camp patrols (campPatrol: campHome, carrier) and cavalry
 * (battleFormations, fantasy, pasture) made 👥 Groups groups that run behaviour graphs. Each keeps its old team in
 * behaviour.team, whose model builds its members from the group's own count, route and side (ai/groupTeams.js,
 * models/groupExpand.js), so the members are the same records and move the same: proved here against the scene files as
 * they were before the change (git BASE), played headless side by side.
 */
const BASE = '8abe87f44';
const S = RULES.same;
const ROOT = new URL('../', import.meta.url);
const SCENES = { campHome: ['-'], carrier: ['camp'], battleFormations: ['-'], fantasy: ['village', 'siege'], pasture: ['-'] };
const gitText = (path) => execFileSync('git', ['show', `${BASE}:${path}`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 });
const fileOf = (id) => `public/examples/scenes/${id}/${id}.scene.json`;
const oldFile = (id) => JSON.parse(gitText(fileOf(id)));
const newFile = (id) => JSON.parse(readFileSync(new URL(fileOf(id), ROOT), 'utf8'));
const defaults = (M) => Object.fromEntries(Object.entries(M.params).map(([k, s]) => [k, s.value]));

/** Every object of a scene tree of these types (any depth). */
function objectsOf(tree, types) {
  const out = [];
  const walk = (x) => {
    if (Array.isArray(x)) return void x.forEach(walk);
    if (!x || typeof x !== 'object') return;
    if (types.includes(x.type)) out.push(x);
    for (const k of Object.keys(x)) if (x[k] && typeof x[k] === 'object') walk(x[k]);
  };
  walk(tree);
  return out;
}
const strip = ({ group, ...r }) => r;

/* ---------------- the conversion ---------------- */

test('every old camp patrol and cavalry of the five scenes: its group builds the very records its model built', () => {
  let n = 0;
  for (const id of Object.keys(SCENES)) {
    for (const obj of objectsOf(oldFile(id).scene, TEAM_MODELS)) {
      const M = fileModel(obj.type);
      const old = M.build({ ...defaults(M), ...obj.params });
      const o = teamObjectOf(obj, teamDefaults(obj.type), { id: `t-${n}` });
      assert.equal(o.type, 'agentGroup');
      assert.deepEqual(Object.keys(o), Object.keys(obj), `${id}: its keys in their order`);
      for (const k of ['name', 'x', 'y', 'z', 'rotation']) assert.deepEqual(o[k], obj[k], `${id}: its ${k} kept`);
      const G = normalizeGroup(o.params.def);
      assert.deepEqual(G.behaviour.team, normalizeTeam(o.params.def.behaviour.team), 'its team kept by normalizeGroup');
      const B = expandGroup(o.params);
      for (const key of ['enemies', 'animals']) {
        assert.equal(B[key].length, (old[key] ?? []).length, `${id} ${obj.type}: as many ${key}`);
        B[key].forEach((r, k) => {
          assert.equal(r.group, o.params.name, 'each tagged with its group');
          assert.deepEqual(strip(r), old[key][k], `${id} ${obj.type}: ${key} ${k} the same record`);
        });
      }
      n++;
    }
  }
  assert.equal(n, 9, 'two camp patrols in carrier and one in campHome; six cavalry (battleFormations 1, fantasy 3, pasture 2)');
});

test('the group\'s own fields drive its team: its men, its mounts, its route, its side; a route changed walked as a drawn path', () => {
  const D = teamDefaults('campPatrol');
  const pat = teamGroupOf({ type: 'campPatrol', params: { count: 4, radius: 10, corners: 6, unit: 'Lima' } }, D, { id: 'p' });
  assert.equal(pat.def.kind, 'patrol');
  assert.equal(pat.def.members[0].count, 4);
  assert.equal(pat.def.behaviour.route.length, 6, 'its round as its route');
  assert.equal(pat.def.name, 'Camp patrol Lima');
  const G = normalizeGroup(pat.def);
  // (its round: the model's own, no path drawn)
  assert.equal(teamParams(G, {}, D, { men: 4 }).patrolPath, '');
  assert.equal(teamParams(G, {}, D, { men: 6 }).count, 6, 'its men\'s count');
  const moved = normalizeGroup({ ...pat.def, behaviour: { ...pat.def.behaviour, route: [{ x: 0, z: 0 }, { x: 8, z: 0 }, { x: 8, z: 8 }], order: 'back and forth' } });
  const P = teamParams(moved, {}, D, { men: 4 });
  assert.equal(P.patrolPath, '0,0; 8,0; 8,8', 'the route changed: walked as drawn');
  assert.equal(P.patrolOrder, 'back and forth');
  assert.equal(teamParams(moved, { patrolPath: '1,1; 2,2' }, D, {}).patrolPath, '1,1; 2,2', 'a path drawn where it is placed: that one');
  assert.equal(roundOf({ radius: 10, corners: 4, clockwise: false })[1][1], -10, 'anticlockwise');
  // cavalry
  const C = teamDefaults('cavalry');
  const cav = teamGroupOf({ type: 'cavalry', params: { kind: 'knights', count: 3, route: '0,0; 12,0', side: 'red', seed: 2 } }, C, { id: 'c' });
  assert.equal(cav.def.side, 'enemy');
  assert.deepEqual(cav.def.behaviour.ride, { animal: 'horse', count: 3 });
  const K = normalizeGroup(cav.def);
  const Q = teamParams(K, {}, C, { side: 'red' });
  assert.equal(Q.route, '0,0; 12,0');
  assert.equal(Q.count, 3);
  assert.equal(Q.side, 'red');
  const more = normalizeGroup({ ...cav.def, behaviour: { ...cav.def.behaviour, ride: { animal: 'horse', count: 5 }, route: [{ x: 0, z: 0 }, { x: 0, z: 30 }] } });
  const B = expandGroup({ name: 'X', def: more, side: 'friend' });
  assert.equal(B.animals.length, 5, 'five horses');
  assert.ok(B.animals.every((a) => a.cav.side === 'blue' && JSON.stringify(a.cav.route) === '[[0,0],[0,30]]'), 'its side and route');
  const el = teamGroupOf({ type: 'cavalry', params: { kind: 'elephants', count: 2, archers: 2, seed: 7 } }, C, { id: 'e' });
  assert.deepEqual(el.def.members.map((m) => [m.agent, m.count]), [['King', 1], ['Howdah archer', 4]]);
  // (placed from the library: its round walked, not its route drawn)
  assert.equal(groupParams(pat.def).patrolPath, '');
  assert.equal(normalizeTeam({ model: 'nope' }), null);
  assert.deepEqual(normalizeTeam({ model: 'campPatrol', params: { radius: 5, bogus: 1, unit: 'Kilo' } }).params, { radius: 5, unit: 'Kilo' });
});

test('convertTeams: in place, any depth, ids and names its own; the old types still load and build', () => {
  const scene = { objects: [{ type: 'agentGroup', params: { name: 'Cavalry (knights)', def: {} } }, { type: 'cavalry', params: { kind: 'knights' }, x: 1, z: 2 }], zones: { a: { objects: [{ type: 'composite', children: [{ type: 'campPatrol', params: {}, x: 3, z: 4 }] }] } } };
  assert.equal(convertSceneTeams(scene, { prefix: 's' }), 2);
  assert.equal(scene.objects[1].type, 'agentGroup');
  assert.equal(scene.objects[1].params.name, 'Cavalry (knights) 2', 'a name of its own in the scene');
  assert.equal(scene.zones.a.objects[0].children[0].params.groupId, 's-campPatrol-1');
  assert.equal(convertTeams(scene, teamDefaults), 0, 'once');
  for (const t of TEAM_MODELS) assert.ok(MODELS[t]?.params, `${t} still a model`);
});

test('the five scene files: no camp patrol or cavalry left, each made a group with a valid graph that Play runs', () => {
  let n = 0;
  for (const id of Object.keys(SCENES)) {
    const now = newFile(id).scene;
    assert.equal(objectsOf(now, TEAM_MODELS).length, 0, `${id}: none left`);
    const teams = objectsOf(now, ['agentGroup']).filter((o) => o.params?.def?.behaviour?.team);
    assert.equal(teams.length, objectsOf(oldFile(id).scene, TEAM_MODELS).length, `${id}: each a group`);
    for (const o of teams) {
      const G = o.params.def.behaviour.graph;
      assert.ok(G, `${id}: ${o.params.name} saved with its graph`);
      assert.deepEqual(validateFlow(G), []);
      assert.ok(playFlowOf(normalizeGroup(o.params.def)), 'run in Play');
      assert.ok(expandGroup(o.params).props.some((q) => q.type === 'groupFlow' && q.params.group === o.params.name));
      n++;
    }
  }
  assert.equal(n, 9);
});

/* ---------------- played headless: the old objects against the groups ---------------- */

async function play(scene, zone) {
  const { createSimulation } = await import('../src/sim/createSimulation.js');
  const { seedRandom } = await import('../src/sim/rng.js');
  const { groupFlowsOf } = await import('../src/sim/groupFlows.js');
  const r = seedRandom(S.seed);
  try {
    const sim = createSimulation({ ...scene, ...(zone !== '-' ? { zone } : {}), noFire: true });
    const dt = 0.05, every = Math.round(S.sample / dt), out = [];
    for (let k = 1; k <= Math.round(S.secs / dt); k++) {
      sim.step(dt);
      if (k % every) continue;
      const w = sim.world;
      out.push({ enemies: w.enemies.map((m) => [m.group ?? null, m.p.slice()]), animals: w.animals.map((m) => [m.group ?? null, m.p.slice()]) });
    }
    return { out, flows: groupFlowsOf(sim.world).map((g) => ({ name: g.name, stage: g.run.stage })) };
  } finally {
    r.restore();
  }
}
const lifted = (s) => (s.zones ? liftPlaces(JSON.parse(JSON.stringify(s))) : s);

for (const [id, zones] of Object.entries(SCENES)) {
  for (const zone of zones) {
    test(`${id}${zone !== '-' ? ` (${zone})` : ''} played headless: its camp patrols' and cavalry's members where the old objects' were (${S.secs} s, within ${S.tol} m)`, async () => {
      const names = objectsOf(newFile(id).scene, ['agentGroup']).filter((o) => o.params?.def?.behaviour?.team).map((o) => o.params.name);
      const old = await play(lifted(readSceneFile(gitText(fileOf(id))).scene), zone);
      const now = await play(lifted(readSceneFile(readFileSync(new URL(fileOf(id), ROOT), 'utf8')).scene), zone);
      const mine = now.flows.filter((f) => names.includes(f.name));
      assert.ok(mine.length >= 1, 'its groups run their graphs');
      assert.ok(!old.flows.some((f) => names.includes(f.name)), 'the old objects: no graph');
      assert.equal(now.out.length, old.out.length);
      let n = 0, moved = 0;
      now.out.forEach((sample, i) => {
        for (const key of ['enemies', 'animals']) {
          assert.equal(sample[key].length, old.out[i][key].length, `as many ${key} at ${i + 1} s`);
          sample[key].forEach(([g, p], j) => {
            if (!mine.some((f) => f.name === g)) return;
            const q = old.out[i][key][j][1];
            const d = Math.hypot(p[0] - q[0], p[2] - q[2]);
            assert.ok(d <= S.tol, `${g} ${key} ${j} at ${i + 1} s: ${d.toFixed(3)} m from the old one's place`);
            n++;
            if (i === now.out.length - 1) moved = Math.max(moved, Math.hypot(p[0] - now.out[0][key][j][1][0], p[2] - now.out[0][key][j][1][2]));
          });
        }
      });
      assert.ok(n > 0, 'members compared');
      assert.ok(moved > 1, `they walk or ride (the farthest ${moved.toFixed(1)} m)`);
    });
  }
}

test('layering: ai/groupTeams.js reads only files/ and ai/; the old team built in models/groupExpand.js', () => {
  const src = (p) => readFileSync(new URL(p, ROOT), 'utf8');
  for (const m of src('src/ai/groupTeams.js').matchAll(/from '([^']+)'/g)) assert.ok(m[1].startsWith('../files/') || m[1].startsWith('./'), m[1]);
  assert.match(src('src/models/groupExpand.js'), /teamParams\(G, p/);
});
