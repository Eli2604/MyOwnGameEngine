// FEAT-27: the wall moves as links of the squads' route grid (ai/wallLinks.js), walls that are not
// straight (ai/wallMoves.js wallFace), the hands and feet on the wall (wallContacts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SquadAI } from '../src/ai/squad.js';
import { buildWallLinks, wallLinkCost, knowsWall } from '../src/ai/wallLinks.js';
import { planWall, wallRoot, wallContacts, contactPoint, pickWallFlip, perp, BODY, WALL, WALL_RULES } from '../src/ai/wallMoves.js';
import { ability } from '../src/ai/parkour.js';
import * as THREE from 'three';
import { operatorClips, OperatorFigure, solve, pose0, weaponKit } from '../src/operator/rig.js';

const box = (x0, x1, y0, y1, z0, z1) => (x, y, z) => x >= x0 && x < x1 && y >= y0 && y < y1 && z >= z0 && z < z1;
const anyOf = (...B) => (x, y, z) => y < 0 || B.some((b) => b(x, y, z));

/**
 * Flat ground (solid under y 0) but for a trench 5 m deep across x -4 .. 0.9, z 4 .. 6.8; a wall 3 m high
 * along its east end (x 0.9 .. 1.3, z 0 .. 12). Across the trench beside the wall: a wall run; else round its west end.
 */
const TRENCH = (x, y, z) => {
  if (x >= 0.9 && x < 1.3 && z >= 0 && z < 12 && y < 3) return true;
  if (x >= -4 && x < 0.9 && z >= 4 && z < 6.8) return y < -5;
  return y < 0;
};
function squadOn(solid, m) {
  const floor = (x, z, from) => {
    for (let y = from; y > from - 3.5; y -= 0.05) if (solid(x, y - 0.025, z)) return Math.round(y / 0.05) * 0.05;
    return null;
  };
  const members = [m];
  return new SquadAI({ unit: 'Alpha', members: () => members, solid, rand: () => 0, floor: (x, z, who) => floor(x, z, (who ? who.p[1] : 0) + 1.2), bounds: [-10, -10, 10, 10], threat: [0, 0, -9] });
}
const RUNNER_TREE = ['vault', 'mantle', 'climbJump', 'wallRun'];
const man = (o = {}) => ({ p: [0.3, 0, 1], yaw: 0, squad: 'R1', unit: 'Alpha', skill: 'veteran', ...o });
const pathLen = (p0, pts) => pts.reduce((a, p, i) => a + Math.hypot(p[0] - (i ? pts[i - 1] : p0)[0], p[2] - (i ? pts[i - 1] : p0)[2]), 0);

test('wall links are found in the voxels: a wall run across the trench beside the wall, with its cost', () => {
  const m = man({ skills: RUNNER_TREE });
  const sq = squadOn(TRENCH, m);
  sq.rebuildNav();
  const L = buildWallLinks(sq);
  const runs = [...L.values()].flat().filter((l) => l.wall.kind === 'wallRun');
  assert.ok(runs.length > 0, 'a wall run link');
  for (const l of runs) {
    const a = sq.cellPos(sq.cellOf(l.wall.from[0], l.wall.from[2])), b = sq.cellPos(l.to);
    const north = a[2] < 4;
    assert.ok((north ? b[2] > 6.8 : a[2] > 6.8 && b[2] < 4) && a[0] > 0 && a[0] < 0.9, `across the trench beside the wall: ${a.map((v) => v.toFixed(1))} -> ${b.map((v) => v.toFixed(1))}`);
    assert.equal(l.wall.geo.side, north ? 1 : -1, 'the wall on his left heading +z, on his right heading -z');
  }
  const c = wallLinkCost(sq, runs[0], m, ability(m));
  assert.ok(c > 3 && c < 9, `its cost in metres of running: ${c.toFixed(2)}`);
  assert.ok(sq.wallStats.ms >= 0 && sq.wallStats.tried >= runs.length);
  // the move not in his tree, wounded, or no tree at all: not his
  assert.equal(wallLinkCost(sq, runs[0], man({ skills: ['vault', 'mantle', 'climbJump'] }), ability(m)), Infinity);
  assert.equal(knowsWall(man({ skills: RUNNER_TREE, wounds: { legL: 1 } }), 'wallRun', ability({ wounds: { legL: 1 } })), false);
  assert.equal(wallLinkCost(sq, runs[0], man(), ability(m)), Infinity, 'a man with no tree keeps to the plain grid');
  // on wet steel the odds fall below what he would try
  const slick = squadOn(TRENCH, m);
  slick.host.wallMu = () => 0.2;
  slick.rebuildNav();
  const L2 = [...buildWallLinks(slick).values()].flat().filter((l) => l.wall.kind === 'wallRun');
  assert.ok(L2.every((l) => wallLinkCost(slick, l, m, ability(m)) === Infinity), 'too slick: he goes round');
});

test('a man with the wall run takes it across the trench; one without goes round', () => {
  const runner = man({ skills: RUNNER_TREE });
  const sq = squadOn(TRENCH, runner);
  const pts = sq.route(runner.p, [0.3, 0, 10], runner);
  assert.ok(pts.some((p) => p.move === 'wallRun' && p.wall), 'a wall run on his route: ' + pts.map((p) => p.move ?? '').join(','));
  const L = pathLen(runner.p, pts);
  assert.ok(L < 11, `straight across (${L.toFixed(1)} m)`);
  for (const other of [man({ skills: ['vault', 'mantle', 'climbJump'] }), man()]) {
    const sq2 = squadOn(TRENCH, other);
    const pts2 = sq2.route(other.p, [0.3, 0, 10], other);
    assert.ok(!pts2.some((p) => p.wall), 'no wall move');
    assert.ok(pathLen(other.p, pts2) > 13, `round the trench (${pathLen(other.p, pts2).toFixed(1)} m)`);
    assert.equal(sq2.wallLinks, null, 'nothing built for him');
  }
  // he runs it: along the wall over the trench, never down in it, on the far side at the end
  sq.follow(runner, pts, 'run');
  const seen = new Set();
  let low = Infinity;
  for (let t = 0; t < 12 && runner.path; t += 0.05) {
    sq.move(runner, 0.05);
    if (runner.trav?.wall) seen.add(runner.anim);
    if (runner.p[2] > 4 && runner.p[2] < 6.8) low = Math.min(low, runner.p[1]);
    assert.ok(!(runner.p[0] >= 0.9 && runner.p[0] < 1.3 && runner.p[1] < 3), 'not into the wall');
  }
  assert.ok(seen.has('wallRun'), [...seen].join());
  assert.ok(low > -0.5, `over the trench, not in it (lowest ${low.toFixed(2)})`);
  assert.ok(runner.p[2] > 9 && Math.abs(runner.p[1]) < 0.05, `there (${runner.p.map((v) => v.toFixed(2))})`);
});

test('a curved wall is followed: the root keeps its distance from the face, his heading turns with it', () => {
  // the face bends away from his line after z 3.6 (x = 0.9 + 0.04 (z - 3.6)^2), over a gap z 4 .. 6.8 between two 1.2 m platforms
  const fx = (z) => 0.9 + 0.04 * Math.max(0, z - 3.6) ** 2;
  const wall = (x, y, z) => z >= 0 && z < 12 && y >= 0 && y < 4.6 && x >= fx(z) && x < fx(z) + 0.4;
  const solid = anyOf(box(-3, 3, 0, 1.2, -10, 4), box(-3, 3, 0, 1.2, 6.8, 20), wall);
  const p = [0.45, 1.2, 3.6];
  const P = planWall(solid, { skill: 'veteran' }, p, [0, 1], 5);
  assert.equal(P?.kind, 'wallRun');
  assert.ok(P.geo.bend?.length > 5, 'its face sampled along the run');
  const g = P.geo, D = g.pre + g.len + g.post, a = g.pre / D, b = (g.pre + g.len) / D;
  let turned = 0;
  for (let u = a + 0.05; u <= b - 0.02; u += 0.05) {
    const r = wallRoot('wallRun', u, g);
    const x = p[0] + r.side, z = p[2] + r.f;
    assert.ok(Math.abs(fx(z) - x - BODY) < 0.09, `at u ${u.toFixed(2)}: ${(fx(z) - x).toFixed(2)} m off the face`);
    turned = Math.max(turned, r.yaw);
  }
  assert.ok(turned > 0.1, `turned towards the wall as it bends away (${turned.toFixed(2)} rad)`);
  // the same wall straight: no samples kept, the root as before
  const straight = planWall(anyOf(box(-3, 3, 0, 1.2, -10, 4), box(-3, 3, 0, 1.2, 6.8, 20), box(0.9, 1.3, 0, 4.6, 0, 12)), { skill: 'veteran' }, p, [0, 1], 5);
  assert.equal(straight.geo.bend, undefined);
});

/** Each contact holding (w > 0.5) at u: on the surface (solid just inside it, free just outside). */
function onSurface(solid, P, from, dir, label) {
  let n = 0;
  const ends = new Set();
  for (let u = 0; u <= 1; u += 0.02)
    for (const c of wallContacts(P.kind, u, P.geo)) {
      if (c.w < 0.5) continue;
      const i = contactPoint(c, from, dir, -0.04), o = contactPoint(c, from, dir, 0.04);
      assert.ok(solid(...i) && !solid(...o), `${label} ${c.end} at u ${u.toFixed(2)}: ${contactPoint(c, from, dir).map((v) => v.toFixed(3))}`);
      n++;
      ends.add(c.end);
    }
  return { n, ends };
}

test('hands and feet are on the wall\'s surface: the run\'s steps, the flip\'s, the tic-tac\'s push and the ledge, the cat leap\'s', () => {
  const R = { skill: 'veteran' };
  const GAP = anyOf(box(-3, 3, 0, 1.2, -10, 4), box(-3, 3, 0, 1.2, 6.8, 20), box(0.9, 1.3, 0, 4.6, 0, 12));
  const run = planWall(GAP, R, [0.45, 1.2, 3.6], [0, 1], 5);
  const r = onSurface(GAP, run, [0.45, 1.2, 3.6], [0, 1], 'run');
  assert.ok(r.ends.has('footL') && r.ends.has('footR') && r.ends.has('handL'), [...r.ends].join());
  // a foot is held where it was set down while it is on the wall
  const D = run.geo.pre + run.geo.len + run.geo.post, a = run.geo.pre / D, b = (run.geo.pre + run.geo.len) / D, um = a + (b - a) / 2 / Math.max(2, Math.round(run.geo.len / WALL_RULES.contacts.stepLen));
  const held = [um - 0.01, um + 0.01].map((u) => wallContacts('wallRun', u, run.geo).find((c) => c.end === 'footL').at);
  assert.deepEqual(held[0], held[1]);
  // the curved wall's too
  const fx = (z) => 0.9 + 0.04 * Math.max(0, z - 3.6) ** 2;
  const CURVE = anyOf(box(-3, 3, 0, 1.2, -10, 4), box(-3, 3, 0, 1.2, 6.8, 20), (x, y, z) => z >= 0 && z < 12 && y >= 0 && y < 4.6 && x >= fx(z) && x < fx(z) + 0.4);
  const bent = planWall(CURVE, R, [0.45, 1.2, 3.6], [0, 1], 5);
  assert.ok(onSurface(CURVE, bent, [0.45, 1.2, 3.6], [0, 1], 'curved run').n > 10);
  // the flip: both feet on the wall ahead
  const W = anyOf(box(-3, 3, 0, 2.6, 5, 5.4));
  const flip = planWall(W, R, [0, 0, 3.4], [0, 1], 4.5, {}, { want: 'wallFlip' });
  assert.deepEqual([...onSurface(W, flip, [0, 0, 3.4], [0, 1], 'flip').ends].sort(), ['footL', 'footR']);
  // the tic-tac: a foot on the wall beside him, the hands on the ledge's edge, the feet on its face
  const corner = anyOf(box(-3, 3, 0, 2.6, 5, 9), box(1, 1.4, 0, 3.8, 0, 5));
  const tic = planWall(corner, R, [0.2, 0, 2.9], [0, 1], 4.5);
  assert.equal(tic.kind, 'ticTac');
  assert.equal(onSurface(corner, tic, [0.2, 0, 2.9], [0, 1], 'tic-tac').ends.size, 4);
  // the cat leap: the hands on the edge, the feet on the face
  const CAT = anyOf(box(-3, 3, 0, 1.2, -10, 4), box(-3, 3, 0, 1.8, 7, 12));
  const cat = planWall(CAT, R, [0, 1.2, 3.6], [0, 1], 5);
  assert.equal(cat.kind, 'catLeap');
  assert.equal(onSurface(CAT, cat, [0, 1.2, 3.6], [0, 1], 'cat leap').ends.size, 4);
  // the world point of a contact: the move's frame turned onto the run's heading
  assert.deepEqual(perp([0, 1], 1), [1, -0]);
});

test('the wall flip as an evade: running at a wall, the danger ahead, the flip learnt', () => {
  const W = anyOf(box(-3, 3, 0, 2.6, 5, 5.4));
  const m = { p: [0, 0, 3.6], yaw: 0, speed: 4.5, skill: 'veteran', skills: ['mantle', 'climbJump', 'wallRun', 'wallFlip'] };
  const F = pickWallFlip(m, { p: [0, 0, 4.6] }, W);
  assert.equal(F?.P.kind, 'wallFlip');
  assert.ok(F.P.odds >= WALL_RULES.flip.minOdds);
  assert.equal(pickWallFlip({ ...m, skills: ['mantle', 'climbJump', 'wallRun'] }, { p: [0, 0, 4.6] }, W), null, 'not learnt');
  assert.equal(pickWallFlip({ ...m, skills: undefined }, { p: [0, 0, 4.6] }, W), null, 'no tree: his rolls');
  assert.equal(pickWallFlip({ ...m, speed: 1 }, { p: [0, 0, 4.6] }, W), null, 'not at a run');
  assert.equal(pickWallFlip(m, { p: [0, 0, 1] }, W), null, 'the danger behind: not into it');
  assert.ok(WALL.wallFlip.minSpeed < 4.5);
});

test('a tic-tac up to a ledge too high for a jump climb: its top a cell to stand on, the way up for the man who knows it', () => {
  // a 2.6 m ledge (x -3 .. 3, z 5 .. 9), a wall beside the way to it (x 1 .. 1.4, z 0 .. 5)
  const corner = anyOf(box(-3, 3, 0, 2.6, 5, 9), box(1, 1.4, 0, 3.8, 0, 5));
  const tt = man({ p: [0.2, 0, 1], skills: ['mantle', 'climbJump', 'ticTac'] });
  const sq = squadOn(corner, tt);
  const pts = sq.route(tt.p, [0.2, 2.6, 7], tt);
  assert.ok(pts.some((p) => p.move === 'ticTac'), 'up by a tic-tac: ' + pts.map((p) => p.move ?? '').join(','));
  assert.ok(sq.wallTop.some((v) => v), 'the ledge\'s top a place to stand');
  const climber = man({ p: [0.2, 0, 1], skills: ['mantle', 'climbJump'] });
  const sq2 = squadOn(corner, climber);
  assert.ok(!sq2.route(climber.p, [0.2, 2.6, 7], climber).some((p) => p.move === 'ticTac'), 'no way up for him');
  // he does it: on the top at the end
  sq.follow(tt, pts, 'run');
  for (let t = 0; t < 10 && tt.path; t += 0.05) sq.move(tt, 0.05);
  assert.ok(tt.p[2] > 5 && Math.abs(tt.p[1] - 2.6) < 0.1, `on the ledge (${tt.p.map((v) => v.toFixed(2))})`);
});

test('the figure\'s feet and hands are solved onto the contacts (operator/rig.js fitWall, two-bone IK)', () => {
  const geo = () => new THREE.BoxGeometry(0.05, 0.05, 0.05);
  const mat = new THREE.MeshStandardMaterial();
  const sl = solve(Object.assign(pose0(), { sling: 1 })), sl2 = solve(Object.assign(pose0(), { sling2: 1 }));
  const A = Object.assign({
    person: [geo()], carrier: geo(), sling: geo(), rifle: geo(), mag: geo(), helmet: geo(), pack: geo(), secondary: geo(), antenna: geo(), mic: geo(), foam: geo(),
    cords: [], black: mat, grenade: geo(), grenadeFuse: geo(), grenadeMat: mat, flashTex: null, drone: new THREE.Group(), goggles: new THREE.Group(), ctrl: new THREE.Group(),
    slungPos: sl.weaponPos, slungQ: sl.weapon, slung2Pos: sl2.weaponPos, slung2Q: sl2.weapon, clips: operatorClips(),
  }, weaponKit());
  const F = new OperatorFigure(A, { zones: false, loadout: 'rifle' });
  const CT = WALL_RULES.contacts, v = new THREE.Vector3();
  const GAP = anyOf(box(-3, 3, 0, 1.2, -10, 4), box(-3, 3, 0, 1.2, 6.8, 20), box(0.9, 1.3, 0, 4.6, 0, 12));
  const CAT = anyOf(box(-3, 3, 0, 1.2, -10, 4), box(-3, 3, 0, 1.8, 7, 12));
  const dir = [0, 1];
  let checked = 0;
  const TIC = anyOf(box(-3, 3, 0, 2.6, 5, 9), box(1, 1.4, 0, 3.8, 0, 5)), FLIP = anyOf(box(-3, 3, 0, 2.6, 5, 5.4));
  for (const [W, kind, from, sp, want] of [[GAP, 'wallRun', [0.45, 1.2, 3.6], 5], [CAT, 'catLeap', [0.45, 1.2, 3.6], 5], [TIC, 'ticTac', [0.2, 0, 2.9], 4.5], [FLIP, 'wallFlip', [0, 0, 3.4], 4.5, 'wallFlip']]) {
    const P = planWall(W, { skill: 'veteran' }, from, dir, sp, {}, { want });
    assert.equal(P.kind, kind);
    F.wallFit = { kind, geo: P.geo, from, dir };
    F.play(kind, { fade: 0, restart: true });
    for (let u = 0.02; u < 1; u += 0.04) {
      const C = wallContacts(kind, u, P.geo).filter((c) => c.w > 0.99);
      if (!C.length) continue;
      const r = wallRoot(kind, u, P.geo);
      F.group.position.set(from[0] + r.side, from[1] + r.up, from[2] + r.f);
      F.group.rotation.set(0, r.yaw, 0);
      F.setPhase(u);
      F.update(0);
      F.group.updateMatrixWorld(true);
      for (const c of C) {
        const foot = c.end.startsWith('foot');
        const T = contactPoint(c, from, dir, foot ? CT.ankle : CT.wrist);
        F.bones[c.end].getWorldPosition(v);
        const d = Math.hypot(v.x - T[0], v.y - T[1], v.z - T[2]);
        assert.ok(d < 0.03, `${kind} ${c.end} at u ${u.toFixed(2)}: ${d.toFixed(3)} m from its contact`);
        checked++;
      }
    }
  }
  assert.ok(checked > 10, `${checked} contacts held`);
  F.wallFit = null;
});
