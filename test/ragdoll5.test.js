// WP-RAGDOLL5 (AAA-23): the other beasts' ragdolls, each from its own rig file (rigs/deer, cattle, sheep, goat, boar, fox,
// elephant .rig.json; the dog's and the cat's in animals.rig.json dog and parted), its joints' ranges by its anatomy, not
// the horse's: every beast resolves to its own ranges (physics/ragdoll.js rigRagdoll, rig/beastGround.js beastLimits),
// its hinges bend the anatomical way, and each falls into a heap in node with its legs, neck and tail within range.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { PhysicsWorld, VoxelGridCollider } from '../src/physics/index.js';
import { createRagdoll, rigRagdoll, limpRigs } from '../src/physics/ragdoll.js';
import { rigOf, rigFileOfItem, RIG_FILE_NAMES } from '../src/rig/rigFiles.js';
import { beastLimits } from '../src/rig/beastGround.js';
import { BEAST_SPECIES } from '../src/render/beasts.js';
import { qaxis, qrot, vdot } from '../src/physics/math.js';

const OWN = ['deer', 'cattle', 'sheep', 'goat', 'boar', 'fox', 'elephant'];
/** Each beast's ragdoll: [label, rig file, rig id]. */
const BEASTS = [...OWN.map((s) => [s, s, null]), ['dog', 'animals', 'dog'], ['cat', 'animals', 'parted']];
const sectionOf = (file, id) => rigOf(file, id).ragdoll;
const floor = () => new VoxelGridCollider({ h: 0.25, nx: 1, ny: 1, nz: 1, solid: () => false });
const len = (v) => Math.hypot(v[0], v[1], v[2]);
const massOf = (rd) => Object.values(rd.bodies).reduce((s, b) => s + b.mass, 0);
const hash = (f) => createHash('sha1').update(JSON.stringify(Object.values(JSON.parse(readFileSync(new URL(`../public/examples/rigs/${f}.rig.json`, import.meta.url), 'utf8')).rigs)[0].ragdoll)).digest('hex');

test('every beast has a rig file of its own with a ragdoll, in the index, and can go limp', () => {
  for (const s of OWN) {
    assert.ok(RIG_FILE_NAMES.includes(s), `${s}.rig.json in the index`);
    assert.ok(rigOf(s).ragdoll?.parts, `${s}: a ragdoll section`);
    assert.equal(rigFileOfItem(s)?.file, s, `the Rig's item ${s} opens its file`);
    assert.ok(rigRagdoll(s), `${s} goes limp`);
  }
  for (const s of BEAST_SPECIES) assert.ok(rigOf(s).ragdoll, `${s} (render/beasts.js): its own rig file's ragdoll`);
  const L = limpRigs().map((r) => `${r.file}#${r.id}`);
  for (const [, f, id] of BEASTS) assert.ok(L.some((x) => x === `${f}#${id ?? f}`), `${f}#${id ?? f} can go limp`);
  assert.equal(rigRagdoll('animals', { id: 'dog' }).parts.length, 13);
  assert.equal(rigRagdoll('elephant').parts.length, 14, 'the elephant: its trunk a part of its own');
});

test('the horse\'s and the human\'s ragdolls are as they were', () => {
  assert.equal(hash('horse'), '9a789e88ad2b1c24c6fa2f061277a77845547e3b');
  assert.equal(hash('human'), '8bc8cd119b36d24b118a7ce533081f084fd7210a');
  const H = rigOf('horse').ragdoll.parts;
  assert.deepEqual([H.foreLLo.joint.lower, H.foreLLo.joint.upper, H.hindLLo.joint.lower, H.hindLLo.joint.upper], [-0.05, 1.9, -1.9, 0.05]);
});

test('each beast resolves to its own ranges (beastLimits), not the horse\'s', () => {
  const horse = beastLimits('horse');
  for (const s of OWN) {
    const P = rigOf(s).ragdoll.parts;
    const L = beastLimits(s);
    assert.deepEqual([L.F[2].lo, L.F[2].hi], [P.foreLLo.joint.lower, P.foreLLo.joint.upper], `${s}: the fore knee its own hinge`);
    assert.deepEqual([L.H[2].lo, L.H[2].hi], [P.hindLLo.joint.lower, P.hindLLo.joint.upper], `${s}: the hock its own hinge`);
    assert.equal(L.F[0].cone, P.foreLUp.joint.cone);
    assert.equal(L.H[0].cone, P.hindLUp.joint.cone);
    assert.notDeepEqual(L, horse, `${s}: not the horse's`);
  }
  assert.deepEqual(beastLimits('nosuchbeast'), horse, 'a beast with no rig file: the horse\'s (joints.fallback)');
});

test('their hinges bend the anatomical way; the necks, tails and spines by their build', () => {
  for (const [label, f, id] of BEASTS) {
    const P = sectionOf(f, id).parts;
    const paws = f === 'animals';
    for (const n of ['foreLLo', 'foreRLo', 'hindLLo', 'hindRLo']) {
      const J = P[n].joint;
      assert.equal(J.type, 'hinge', `${label} ${n}: a hinge`);
      assert.deepEqual(J.axis, [1, 0, 0], `${label} ${n}: about x (across)`);
      assert.ok(J.lower < J.upper, `${label} ${n}: lower < upper`);
      const fore = n.startsWith('fore');
      // (+ about x: the foot swings back. A hoofed beast's (and the fox's) fore knee (the wrist) folds back and its hock
      // forward; a dog's and a cat's legs are an upper and a lower part at the elbow (the paw folds forward) and the stifle (back))
      const back = paws ? !fore : fore;
      if (back) assert.ok(J.upper > 1 && J.lower > -0.25, `${label} ${n}: folds the foot back (${J.lower}…${J.upper})`);
      else assert.ok(J.lower < -0.5 && J.upper < 0.25, `${label} ${n}: folds the foot forward (${J.lower}…${J.upper})`);
    }
    for (const n of ['foreLUp', 'hindLUp', 'neck', 'head', 'tail', 'barrel']) {
      const J = P[n].joint;
      assert.equal(J.type, 'ball', `${label} ${n}: a ball`);
      assert.ok(J.cone > 0 && J.cone < 1.6 && J.twist > 0 && J.twist < 1, `${label} ${n}: a cone and a twist`);
    }
    // (a spine stiffer than the neck it carries)
    assert.ok(P.barrel.joint.cone < P.neck.joint.cone, `${label}: its spine stiffer than its neck`);
    // (the legs' mirror: right as left)
    for (const [l, r] of [['foreLLo', 'foreRLo'], ['hindLLo', 'hindRLo'], ['foreLUp', 'foreRUp'], ['hindLUp', 'hindRUp']]) {
      assert.deepEqual([P[l].joint.lower, P[l].joint.upper, P[l].joint.cone], [P[r].joint.lower, P[r].joint.upper, P[r].joint.cone], `${label}: ${r} as ${l}`);
      assert.equal(P[l].joint.at[0], -P[r].joint.at[0]);
    }
  }
  const P = (s) => rigOf(s).ragdoll.parts;
  // (by anatomy: the boar and the elephant all but neckless, the fox and the deer supple; the cattle's and the fox's tails
  // long and free, the sheep's and the goat's short; the elephant's legs columns, its hind ankle stiff)
  assert.ok(P('boar').neck.joint.cone < P('deer').neck.joint.cone && P('elephant').neck.joint.cone < P('cattle').neck.joint.cone);
  assert.ok(P('fox').barrel.joint.cone > P('cattle').barrel.joint.cone);
  assert.ok(P('cattle').tail.joint.cone > P('sheep').tail.joint.cone && P('fox').tail.joint.cone > P('goat').tail.joint.cone);
  assert.ok(P('elephant').foreLUp.joint.cone < P('deer').foreLUp.joint.cone);
  assert.ok(P('elephant').hindLLo.joint.lower > -1, 'the elephant\'s hind ankle folds little');
  assert.equal(P('elephant').trunk.parent, 'head');
  // (the dog's and the cat's legs as the rules have their parts' ranges: groundIK.json parted.joints low)
  const G = JSON.parse(readFileSync(new URL('../src/files/rules/groundIK.json', import.meta.url), 'utf8')).parted.joints;
  for (const id of ['dog', 'parted']) {
    const Q = rigOf('animals', id).ragdoll.parts;
    assert.ok(Q.foreLLo.joint.lower >= G.front.low[0] && Q.foreLLo.joint.upper <= G.front.low[1] + 1e-9, `${id}: the elbow within the rules'`);
    assert.ok(Q.hindLLo.joint.lower >= G.hind.low[0] - 1e-9 && Q.hindLLo.joint.upper <= G.hind.low[1] + 1e-9, `${id}: the stifle within the rules'`);
  }
});

test('their sizes and weights by species (at k = 1)', () => {
  const kg = { deer: 120, cattle: 650, sheep: 70, goat: 55, boar: 90, fox: 7, elephant: 4500 };
  for (const [s, m] of Object.entries(kg)) assert.ok(Math.abs(rigRagdoll(s).mass - m) < 1e-9, `${s}: ${m} kg`);
  assert.ok(Math.abs(rigRagdoll('deer', { k: 1.2 }).mass - 120 * 1.2 ** 3) < 1e-9, 'by k³');
  // (its feet at the ground: each lower leg's foot end just over it)
  for (const [label, f, id] of BEASTS) {
    const S = sectionOf(f, id);
    for (const n of ['foreLLo', 'hindRLo']) {
      const p = S.parts[n];
      const bottom = Math.min(p.a[1], p.b[1]) - p.radius;
      assert.ok(bottom > -1e-6 && bottom < 0.06, `${label} ${n}: its foot on the ground (${bottom.toFixed(3)} m)`);
    }
  }
});

for (const [label, f, id] of BEASTS) {
  test(`the ${label} shot down: falls into a heap, its joints hold, its legs fold their way, neck and tail within range`, () => {
    const spec = rigRagdoll(f, id ? { id } : {});
    const S = sectionOf(f, id);
    const barrel = S.parts.barrel;
    const yc = barrel.rest[1], r = barrel.radius;
    const w = new PhysicsWorld({ collider: floor(), substeps: 3 });
    // standing, tipped a little sideways as one rigid body (about the line of its right feet, as the Rig's Go limp poses it:
    // its rest frame turned whole, so every joint's two anchors meet at step 0; turning each part about its own rest point
    // would open a joint by the tilt × the distance between its parts' rest points: 13 cm at the elephant's long thigh)
    // and pushed: it falls over
    const q = qaxis([], [0, 0, 1], 0.15);
    const pivot = [S.parts.foreRUp.rest[0], 0, 0];
    const tilt = (p) => { const d = qrot([], q, [p[0] - pivot[0], p[1], p[2]]); return [d[0] + pivot[0], d[1], d[2]]; };
    const vx = 0.75 * (S.parts.foreLUp.rest[1] + 0.1);
    const rd = createRagdoll(w, spec, { pose: (b) => ({ position: tilt(spec.rest[b]), quaternion: q }), velocity: [vx, 0, 0] });
    assert.ok(Math.abs(massOf(rd) - spec.mass) < 1e-6 * spec.mass, `${spec.mass} kg`);
    let maxV = 0, gap = 0, over = 0, swing = 0, swung = '';
    for (let i = 0; i < 420; i++) {
      w.step(1 / 60);
      maxV = Math.max(maxV, rd.maxSpeed());
      for (const j of rd.joints) {
        const a = j.a.toWorld(j.la), b = j.b.toWorld(j.lb);
        gap = Math.max(gap, len([a[0] - b[0], a[1] - b[1], a[2] - b[2]]));
        if (j.type === 'hinge') over = Math.max(over, j.angle() - j.upper, j.lower - j.angle());
        else if (j.cone != null) {
          const c = Math.max(-1, Math.min(1, vdot(j.dir(j.a, j.ta), j.dir(j.b, j.tb))));
          const o = Math.acos(c) - j.cone;
          if (o > swing) (swing = o), (swung = j.part);
        }
      }
    }
    const size = S.parts.foreLUp.rest[1];
    assert.ok(maxV < 8, `nothing flies off (${maxV.toFixed(2)} m/s)`);
    assert.ok(gap < 0.05 * Math.max(1, size), `the joints hold (${gap.toFixed(3)} m)`);
    assert.ok(over < 0.12, `knees and hocks bend only their way (${over.toFixed(3)} rad past)`);
    assert.ok(swing < 0.2,`the neck, the head, the tail and the legs' balls within their cones (${swing.toFixed(3)} rad past, ${swung})`);
    const B = rd.bones();
    const chest = B.get('chest').position[1];
    assert.ok(chest < r + 0.5 * (yc - r), `it lies down (barrel at ${chest.toFixed(2)} m, standing ${yc})`);
    for (const b of Object.values(rd.bodies)) assert.ok(b.pos[1] > -0.05 * Math.max(1, size), `${b.userData.part} above the ground`);
    const R = rd.read();
    assert.ok(R.limbs.foreL && R.limbs.hindR, 'its legs read back');
    rd.remove();
    assert.equal(w.bodies.length, 0);
  });
}
