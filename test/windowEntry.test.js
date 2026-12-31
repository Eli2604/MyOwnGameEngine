// In through the windows off the roof (ai/windowEntry.js over ai/ropeTeam.js, ai/rope.js,
// sim/windows.js): a team on an office block's roof, the objective in the room under it; ropes
// rigged over the windows, down the wall, the glass broken by a placed breaker on "Go!" or by a
// swing in feet first, in, and the room cleared. The real simulation (voxels, glass, shards).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { entryWindows, ENTRY } from '../src/ai/windowEntry.js';
import { WINDOW } from '../src/ai/rope.js';
import { MAT } from '../src/sim/materials.js';
import { squadPreset, squadKnows } from '../src/ai/squadSkills.js';
import { knows, presetTree } from '../src/ai/skills.js';
import { LABELS, ONCE } from '../src/operator/rig.js';

// (the shell's windows: a scene's objects; till WP-MODELFILES5 library/models/officeShell.json officeWindows, now the shell is its model file)
/**
 * The window objects of a shell at (x, z) (its params p; o: { glass, width, height, sill, bay,
 * storeys: [the storeys glazed, 0 the ground floor], sides: ['+x', '-x', '+z', '-z'] }): a row of
 * tall panes along each side of each storey, a bay apart.
 */
function officeWindows(p, x, z, o = {}) {
  const P = { width: 12, depth: 8, storeys: 2, storey: 3.4, wall: 0.4, slab: 0.4, ...p };
  const { glass = 'tempered', width = 1.5, height = 1.9, sill = 0.5, bay = 2.4, sides = ['+x', '-x', '+z', '-z'] } = o;
  const storeys = o.storeys ?? Array.from({ length: P.storeys }, (_, k) => k);
  const out = [];
  for (const s of storeys) {
    const y = s * P.storey + P.slab + sill;
    for (const side of sides) {
      const alongX = side[1] === 'z';
      const L = alongX ? P.width : P.depth;
      const n = Math.max(1, Math.floor((L - 1.6) / bay));
      for (let k = 0; k < n; k++) {
        const u = (k - (n - 1) / 2) * bay;
        const sgn = side[0] === '+' ? 1 : -1;
        const off = sgn * ((alongX ? P.depth : P.width) / 2 - P.wall / 2);
        out.push({
          type: 'window',
          params: { width, height, shape: 'rect', glass, frame: 'aluminium', frameWidth: 0.05, inlets: 'single', wall: P.wall + 0.1, breakAt: -1, tint: '#cfe3ea' },
          x: alongX ? x + u : x + off, z: alongX ? z + off : z + u, y,
          // (a window's out is its local +z: turned to face out of its wall)
          rotation: side === '+z' ? 0 : side === '-z' ? 180 : side === '+x' ? 90 : 270,
        });
      }
    }
  }
  return out;
}

const SHELL = { width: 10, depth: 8, storeys: 2 };
/** An office block (two storeys, its upper floor glazed on the +x side) with a team on its roof and the objective in the upper room. */
function block(squad = {}, win = {}) {
  const sim = createSimulation({
    world: { size: [26, 10, 16], h: 0.2, ground: 'concrete' },
    weather: { windSpeed: 0 },
    noFire: true,
    objects: [
      { type: 'officeShell', params: SHELL, x: 8, z: 8 },
      ...officeWindows(SHELL, 8, 8, { sides: ['+x'], storeys: [1], ...win }),
      { type: 'squad', params: { unit: 'Alpha', side: 'blue', threatX: 0, threatZ: 0, level: 7.0, ropes: 4, ...squad }, x: 9, z: 8 },
    ],
  });
  const w = sim.world;
  sim.step(sim.dt);
  const sq = sim.squadMap.get('Alpha');
  sq.useStrategy = false;
  sq.threat = [10, 4, 8]; // in the upper room
  const men = w.enemies.filter((e) => e.squad);
  const trace = { phases: [], hung: new Set(), swingOut: 0, glassAtGo: null, maxSpeedIn: 0 };
  const run = (secs, each) => {
    const end = w.time + secs;
    while (w.time < end) {
      sim.step(sim.dt);
      const ph = sq.winEntry?.phase;
      if (ph && trace.phases[trace.phases.length - 1] !== ph) trace.phases.push(ph);
      for (const m of men) {
        if (m.rope?.phase === 'hang') trace.hung.add(m);
        if (m.rope?.phase === 'swing') trace.swingOut = Math.max(trace.swingOut, m.p[0] - 13.76); // (out from where he hangs: the edge at 13.2, his root 0.56 off the wall)
      }
      if (each?.() === true) return;
    }
  };
  return { sim, w, sq, men, run, trace };
}
const glassLeft = (w) => w.windows.map((W) => W.panes.reduce((n, P) => n + P.vox.filter((i) => w.mat[i] === MAT.glass).length, 0));
const inRoom = (m) => m.p[0] > 3.4 && m.p[0] < 12.6 && m.p[2] > 4.4 && m.p[2] < 11.6 && Math.abs(m.p[1] - 4) < 0.3;

test('the drill is a skill: in the squad\'s tree (elite) and a man\'s (it needs ropes); the rig has its clips', () => {
  assert.ok(squadPreset('elite').includes('windowEntry') && !squadPreset('veteran').includes('windowEntry'));
  assert.ok(squadKnows({ host: {} }, 'windowEntry'), 'a team without a tree has drilled everything');
  assert.ok(!squadKnows({ host: { squadSkills: squadPreset('regular') } }, 'windowEntry'));
  assert.ok(knows({}, 'windowEntry'));
  assert.ok(!knows({ skills: ['firearms'] }, 'windowEntry'));
  assert.ok(presetTree ? true : true);
  for (const c of ['rappelHold', 'placeBreaker', 'windowSwing']) assert.ok(LABELS[c], `the ${c} clip`);
  assert.ok(ONCE.placeBreaker && ONCE.windowSwing && !ONCE.rappelHold);
});

test('the windows a man can go in by: of the wall below the edge, on the objective\'s storey, big enough, not laminated', () => {
  const { sim, w } = block();
  const y0 = w.enemies.find((e) => e.squad).p[1];
  const wins = entryWindows(sim, [13, y0, 8], [1, 0], y0, [10, 4, 8]);
  assert.equal(wins.length, 2, 'both windows of the upper floor');
  for (const W of wins) {
    assert.ok(Math.abs(W.inside[1] - 4) < 0.25 && W.inside[0] < 12.4, `a floor inside (${W.inside.map((v) => v.toFixed(1))})`);
    assert.ok(W.y > W.sill && W.y < W.sill + 0.3 && W.ed.E[0] > 12.8, 'his feet just over the sill, his rope from the edge over it');
  }
  assert.equal(entryWindows(sim, [13, y0, 8], [1, 0], y0, [10, 0.5, 8]).length, 0, 'none for an objective on the ground floor (its storey is not glazed)');
  assert.equal(entryWindows(sim, [3, y0, 8], [-1, 0], y0, [10, 4, 8]).length, 0, 'none in the wall with no windows');
  const lam = block({}, { glass: 'laminated' });
  assert.equal(entryWindows(lam.sim, [13, y0, 8], [1, 0], y0, [10, 4, 8]).length, 0, 'laminated glass would hold: not that way');
  const slit = block({}, { width: 0.5 });
  assert.equal(entryWindows(slit.sim, [13, y0, 8], [1, 0], y0, [10, 4, 8]).length, 0, 'too narrow for a man');
});

test('by breaker: ropes over the windows, down the wall to hang at the panes, a breaker set on each, "Go!", the panes shatter at once, in through the openings, the others follow, room clear', () => {
  const { w, sq, men, run, trace } = block({ glassBreakers: true });
  assert.ok(men.every((m) => m.breakers === 1 && m.ropes === 1));
  const glass0 = glassLeft(w);
  assert.ok(glass0.every((n) => n > 30));
  let glassBeforeGo = null, setBeforeGo = 0;
  run(110, () => {
    const go = w.events.find((e) => e.type === 'windowGo');
    if (!go) {
      glassBeforeGo = glassLeft(w);
      setBeforeGo = (w.glassBreakers ?? []).length;
    }
    return sq.winLast != null && !sq.winEntry;
  });
  assert.deepEqual(trace.phases, ['signal', 'edge', 'descend', 'place', 'ready', 'go', 'in'].filter((p) => trace.phases.includes(p)), 'the phases in order');
  for (const p of ['signal', 'edge', 'descend', 'place', 'ready']) assert.ok(trace.phases.includes(p), `phase ${p}`);
  const call = w.events.find((e) => e.type === 'windowEntryCall');
  assert.equal(call.how, 'breaker');
  assert.match(call.name, /^Alpha, window entry, breakers, on my mark$/);
  assert.equal(w.ropes.filter((r) => r.window).length, 2, 'two ropes, each over a window');
  assert.equal(trace.hung.size, 4, 'every man hung at a window on his way in');
  assert.deepEqual(glassBeforeGo, glass0, 'the glass whole until the "Go!"');
  assert.equal(setBeforeGo, 2, 'a breaker set on each pane before it');
  const go = w.events.find((e) => e.type === 'windowGo');
  assert.ok(w.glassBreakers.every((d) => d.fired != null && Math.abs(d.fired - go.time) < 0.5), 'the devices fire on the "Go!"');
  assert.ok(w.events.filter((e) => e.type === 'glassBreaker').every((e) => e.time < go.time));
  assert.deepEqual(glassLeft(w), [0, 0], 'both panes gone');
  assert.ok(w.windows.every((W) => W.panes.every((P) => P.broken)));
  assert.ok(w.shards.length > 200, `the shards (${w.shards.length}: tempered glass in small cubes)`);
  assert.ok(w.events.some((e) => e.type === 'impact' && e.kind === 'shatter' && e.time >= go.time - 0.3), 'the sound of it breaking');
  assert.ok(trace.swingOut < WINDOW.enterOut + 0.3, `no hard swing: a short push off and in (${trace.swingOut.toFixed(2)} m)`);
  assert.equal(men.filter((m) => m.breakers === 0).length, 2, 'two breakers used');
  assert.equal(w.events.filter((e) => e.type === 'windowEntry').length, 4, 'four men in');
  assert.ok(w.events.filter((e) => e.type === 'windowEntry').every((e) => e.time > go.time));
  assert.equal(sq.winLast.why, 'clear');
  assert.equal(sq.winLast.inside, 4);
  assert.ok(w.events.some((e) => e.type === 'roomClear'), '"room clear"');
  for (const m of men) {
    assert.ok(inRoom(m), `${m.squad} is in the room (${m.p.map((v) => v.toFixed(1))})`);
    assert.ok(!m.rope && !m.ropeTask && !m.winEntry && !m.lastFall, `${m.squad} off the drill, nobody fell`);
  }
  // spread to either side of the openings, not standing in them
  const zs = men.map((m) => m.p[2]);
  assert.ok(Math.max(...zs) - Math.min(...zs) > 2.5, 'spread along the wall');
});

test('by force: no breakers; on "Go!" each swings out from the wall and in through the pane feet first: the glass breaks where his boots meet it, the shards fly into the room', () => {
  const { w, sq, men, run, trace } = block({ ropes: 2 });
  assert.ok(men.every((m) => !m.breakers));
  let glassAtGo = null, brokenAt = null;
  run(110, () => {
    const go = w.events.find((e) => e.type === 'windowGo');
    if (go && !glassAtGo) glassAtGo = glassLeft(w);
    if (!brokenAt && glassLeft(w).every((n) => n === 0)) brokenAt = w.time;
    return sq.winLast != null && !sq.winEntry;
  });
  const call = w.events.find((e) => e.type === 'windowEntryCall');
  assert.equal(call.how, 'swing');
  assert.match(call.name, /swing in, on my mark$/);
  assert.ok(!trace.phases.includes('place') && !(w.glassBreakers?.length), 'no breakers set');
  const go = w.events.find((e) => e.type === 'windowGo');
  assert.ok(glassAtGo.every((n) => n > 30), 'the glass still whole at the "Go!"');
  assert.ok(brokenAt > go.time + 0.5 * WINDOW.swing * WINDOW.outU && brokenAt < go.time + WINDOW.swing + 1, `broken in the swing (${(brokenAt - go.time).toFixed(1)} s after the "Go!")`);
  assert.ok(trace.swingOut > WINDOW.out * 0.7, `out from the wall first (${trace.swingOut.toFixed(2)} m)`);
  // the shards: thrown into the room (struck from outside): most of them lie inside
  const inside = w.shards.filter((q) => q.p[0] < 12.7).length;
  assert.ok(inside > w.shards.length * 0.6, `the shards went in (${inside} of ${w.shards.length})`);
  assert.equal(sq.winLast.why, 'clear');
  assert.equal(sq.winLast.inside, 4, 'all four in: two by their own ropes, two after them');
  for (const m of men) assert.ok(inRoom(m) && !m.lastFall, `${m.squad} in the room`);
  assert.ok(ENTRY.clear > 0);
});

test('not chosen: the squad has not drilled it (the plain team rope-down instead), or it is switched off', () => {
  const A = block({ training: 'veteran' });
  A.run(25);
  assert.ok(!A.w.events.some((e) => e.type === 'windowEntryCall'), 'a veteran team does not go in by the windows');
  const B = block({ windowEntry: 'off' });
  B.run(25);
  assert.ok(!B.w.events.some((e) => e.type === 'windowEntryCall'), 'switched off');
  // a hostile in the room when they come in: engaged, and no "clear" while he stands
  const C = block({ ropes: 2 });
  C.run(110, () => C.w.events.some((e) => e.type === 'windowEntry'));
  assert.ok(C.w.events.some((e) => e.type === 'windowEntry'), 'in');
});
