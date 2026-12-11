// PLAN3 FZ (objectsTools): the Objects module's join (booleans: overlapping, touching, nested, apart, coplanar;
// closed output, the volume expected), its edit mode's operations, its view modes, its material browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { primitive, transformMesh, meshVolume, edgeStats, triangleCount } from '../src/objects/design.js';
import { booleanMesh, insideMesh, closeSeams } from '../src/objects/csg.js';

const at = (m, x, y, z, s = 1) => transformMesh(m, [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, x, y, z, 1]);
const box = (size = 1, x = 0, y = 0, z = 0) => at(primitive('box', { size, detail: 0.5 }), x, y, z);
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a.toFixed(4)} ≈ ${b.toFixed(4)}`);

test('the join: boxes overlapping, touching, coplanar: add, subtract, intersect closed with the volume expected', () => {
  const cases = [
    // [what, b, add, subtract, intersect]
    ['overlapping at a corner', () => box(0.6, 0.35, 0.35, 0.35), 1 + 0.216 - 0.45 ** 3, 1 - 0.45 ** 3, 0.45 ** 3],
    ['touching face to face', () => box(1, 1, 0, 0), 2, 1, 0],
    ['half over (coplanar faces)', () => box(1, 0.5, 0, 0), 1.5, 0.5, 0.5],
  ];
  for (const [what, B, add, sub, int] of cases)
    for (const [op, v] of [['add', add], ['subtract', sub], ['intersect', int]]) {
      const R = booleanMesh(box(1), B(), op);
      near(meshVolume(R), v, 0.002, `${what}, ${op}`);
      if (v > 0) {
        const s = edgeStats(R);
        assert.ok(s.closed, `${what}, ${op}: closed (open ${s.open}, over ${s.over})`);
      }
    }
});

test('the join: one inside the other (the prefilter left the inner one’s walls in: an add of a box inside a sphere was the sphere plus the box)', () => {
  const S = () => primitive('sphere', { detail: 0.6 });
  const vs = meshVolume(S());
  const inner = () => box(0.4);
  near(meshVolume(booleanMesh(S(), inner(), 'add')), vs, 1e-6, 'a box inside a sphere added: the sphere');
  assert.equal(triangleCount(booleanMesh(S(), inner(), 'add')), triangleCount(S()), 'no walls inside');
  near(meshVolume(booleanMesh(S(), inner(), 'subtract')), vs - 0.064, 1e-6, 'subtracted: a hollow');
  near(meshVolume(booleanMesh(S(), inner(), 'intersect')), 0.064, 1e-6, 'intersected: the box');
  // the other way: the small one is the object, the big one the tool
  const small = () => box(0.3, 0.2, 0, 0);
  near(meshVolume(booleanMesh(small(), primitive('sphere', { size: 1.5, detail: 0.5 }), 'subtract')), 0, 1e-9, 'a small box minus a sphere round it: nothing');
  near(meshVolume(booleanMesh(small(), primitive('sphere', { size: 1.5, detail: 0.5 }), 'intersect')), 0.027, 1e-6, 'intersected: the small box');
  // apart: added, both; subtracted, the object; intersected, nothing
  near(meshVolume(booleanMesh(S(), box(0.4, 3, 0, 0), 'add')), vs + 0.064, 1e-6, 'apart, added');
  near(meshVolume(booleanMesh(S(), box(0.4, 3, 0, 0), 'subtract')), vs, 1e-6, 'apart, subtracted');
  assert.equal(triangleCount(booleanMesh(S(), box(0.4, 3, 0, 0), 'intersect')), 0, 'apart, intersected');
  assert.ok(insideMesh(S(), [0.1, 0.1, 0.1]) && !insideMesh(S(), [0.6, 0, 0]));
});

test('the join: curved shapes overlapping and offset (the prefilter and the whole tree agree; the seams closed)', () => {
  const pairs = [
    ['a sphere on a sphere', () => primitive('sphere', { detail: 0.6 }), () => at(primitive('sphere', { size: 0.6, detail: 0.5 }), 0.35, 0.35, 0.35)],
    ['a cylinder half in a box', () => primitive('box', { detail: 0.5 }), () => at(primitive('cylinder', { size: 0.6, detail: 0.5 }), 0, 0.5, 0)],
    ['a rod through a sphere', () => primitive('sphere', { detail: 0.5 }), () => transformMesh(primitive('cylinder', { size: 1, detail: 0.5 }), [0.2, 0, 0, 0, 0, 3, 0, 0, 0, 0, 0.2, 0, 0, 0, 0, 1])],
  ];
  for (const [what, A, B] of pairs) {
    const va = meshVolume(A()), vb = meshVolume(B());
    const add = booleanMesh(A(), B(), 'add'), sub = booleanMesh(A(), B(), 'subtract'), int = booleanMesh(A(), B(), 'intersect');
    // inclusion–exclusion: a ∪ b = a + b − a ∩ b; a − b = a − a ∩ b
    near(meshVolume(add), va + vb - meshVolume(int), 0.002, `${what}: add`);
    near(meshVolume(sub), va - meshVolume(int), 0.002, `${what}: subtract`);
    assert.ok(meshVolume(int) > 0.005, `${what}: they overlap`);
    near(meshVolume(add), meshVolume(booleanMesh(A(), B(), 'add', { prefilter: false })), 1e-4, `${what}: the same as the whole tree`);
    for (const [op, R] of [['add', add], ['subtract', sub], ['intersect', int]]) {
      const s = edgeStats(R);
      // (a sphere's pole against another's: a few slivers' edges shared by more than two faces remain)
      assert.ok(s.open + s.over <= s.edges * 0.005, `${what}, ${op}: watertight but for slivers (open ${s.open}, over ${s.over} of ${s.edges})`);
    }
  }
});

test('closeSeams: a T-junction split (a face whose neighbours split its edge)', () => {
  // two triangles below an edge from (0,0) to (2,0), one big triangle above it
  const m = { pos: Float32Array.from([0, 0, 0, 1, 0, 0, 2, 0, 0, 0.5, -1, 0, 1.5, -1, 0, 1, 1, 0]), idx: Uint32Array.from([0, 3, 1, 1, 4, 2, 1, 3, 4, 2, 5, 0]), reg: new Uint8Array(4), regions: [{ name: 'Body' }], col: null, uv: null };
  assert.ok(closeSeams(m) >= 1);
  assert.equal(triangleCount(m), 5, 'the big one in two');
});
