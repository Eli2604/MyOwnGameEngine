/**
 * WP-CABLES3 (FEAT-395, 397, 398, 403, 404, 407): cables from curves and edges, hanging, attached points and segments,
 * hooks anywhere, many cables at once; one shared core (objects/cableShapes.js, objects/curveMath.js) for the Scene
 * editor's 🔌 Cable tool (a `cable` scene object) and the Objects editor's 🔌 Lines tool (an object's own lines).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import SHAPES from '../src/files/rules/cableShapes.json' with { type: 'json' };
import { normalizeCurve, curvePolyline, clampedKnots, curveSnapPoints, alongCount } from '../src/objects/curveMath.js';
import curveModel, { curveOfNode } from '../src/models/curve.js';
import { MODELS } from '../src/models/index.js';
import { curveOf, curvePointsOf, pickOnCurve, curveStretchNodes, resolveCableSources, objectToWorld, sceneObjectList } from '../src/objects/cableSources.js';
import { meshEdges, nearestMeshEdge, edgeChain, edgesFromSegments, hangLayout, nearestAlong, insertAt, segmentPins, hangDropEnd } from '../src/objects/cableShapes.js';
import { normalizeCableNode, normalizeHang, cableLocalToWorld } from '../src/files/cableData.js';
import { compileCableLines } from '../src/models/cable.js';
import { cableFromCurve, cableFromEdgePoints, createHangingCable, attachCablePoint, detachCablePoint, setCableSegment, insertCableHook, removeCableHookAt, setCableHang, createCableNode, editCablesNodes } from '../src/editor/cableCommands.js';
import { lineWithHook, lineWithoutHook, editObjectLines, objectLinesBuilt, normalizeObjectLine } from '../src/objects/objectLines.js';
import { TOOLS, TOOL_NAMES, TOOL_GROUPS, checkArgs, pickToolGroups } from '../src/editor/assistantTools.js';
import { scenePlans } from '../src/editor/assistantSceneTools.js';

const H = 0.25;
const near = (a, b, eps = 1e-3) => a.every((v, i) => Math.abs(v - b[i]) <= eps);
const len = (pts) => pts.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1], p[2] - pts[i][2]), 0);

/** A scene with a curve object and a post (a box with params width/height/depth). */
function scene() {
  return {
    world: { size: [20, 8, 20], h: H },
    objects: [
      { type: 'curve', params: { name: 'Arc', curveType: 'bezier', closed: false }, x: 5, z: 5, y: 1.75, rotation: 0, curve: { type: 'bezier', points: [[-2, 0, 0], [-0.7, 1.2, 0], [0.7, 1.2, 0], [2, 0, 0]] } },
      { type: 'crate', params: { name: 'Post', width: 0.5, height: 3, depth: 0.5 }, x: 10, z: 5, rotation: 0 },
      { type: 'car', params: { name: 'Jeep', lap: [[0, 0, 10], [10, 0, 10], [10, 10, 10]] }, x: 2, z: 12, rotation: 0 },
    ],
  };
}

/** A 12-sided prism 1 m across and 1 m high: its top ring bends 30° at each corner, its sides 90° to the top. */
function prism(n = 12) {
  const pos = [], idx = [];
  for (let k = 0; k < n; k++) {
    const a = (2 * Math.PI * k) / n;
    pos.push(Math.cos(a) * 0.5, 0, Math.sin(a) * 0.5, Math.cos(a) * 0.5, 1, Math.sin(a) * 0.5);
  }
  const top = pos.length / 3;
  pos.push(0, 1, 0);
  for (let k = 0; k < n; k++) {
    const b0 = 2 * k, t0 = 2 * k + 1, b1 = (2 * ((k + 1) % n)), t1 = b1 + 1;
    idx.push(b0, t0, t1, b0, t1, b1, t0, top, t1);
  }
  return { pos: new Float32Array(pos), idx: new Uint32Array(idx) };
}

test('curves: bezier, NURBS and poly made whole and drawn; the default; the curve object has no voxels and keeps its curve', () => {
  assert.equal(normalizeCurve({ points: [[0, 0, 0]] }), null, 'one point: no curve');
  const B = curvePolyline({ type: 'bezier', points: [[0, 0, 0], [1, 1, 0], [2, 1, 0], [3, 0, 0]] });
  assert.ok(near(B[0], [0, 0, 0]) && near(B[B.length - 1], [3, 0, 0]), 'a bezier runs from its first anchor to its last');
  assert.ok(B.some((p) => p[1] > 0.5), 'and bends towards its handles');
  const N = curvePolyline({ type: 'nurbs', points: [[0, 0, 0], [1, 2, 0], [3, 2, 0], [4, 0, 0], [6, 1, 0]] });
  assert.ok(near(N[0], [0, 0, 0]) && near(N[N.length - 1], [6, 1, 0]), 'a clamped NURBS ends on its end points');
  assert.deepEqual(clampedKnots(5, 3), [0, 0, 0, 0, 0.5, 1, 1, 1, 1]);
  assert.deepEqual(curveSnapPoints({ type: 'bezier', points: [[0, 0, 0], [1, 1, 0], [2, 1, 0], [3, 0, 0]] }).map((q) => q.i), [0, 3], 'a bezier snaps to its anchors');
  assert.ok(alongCount(100) <= SHAPES.curve.alongMax && alongCount(0) >= SHAPES.curve.alongMin);
  assert.ok(MODELS.curve, 'the curve model is registered');
  assert.equal(curveModel.inert, true);
  assert.deepEqual(curveModel.build().prims, []);
  const made = curveModel.create({ type: 'curve', params: {} });
  assert.equal(made.curve.points.length, SHAPES.curve.default.length, 'a new curve has the rules’ default');
  assert.equal(curveOfNode({ type: 'curve', params: { curveType: 'poly' }, curve: made.curve }).type, 'poly', 'its params’ kind wins');
});

test('curves in the scene: a curve object, a lap; a click snaps to an end or takes the point along; a stretch follows it', () => {
  const S = scene();
  assert.equal(curveOf(S.objects[2]).points.length, 3, 'a vehicle’s lap is a curve');
  const pts = curvePointsOf(S.objects[0], H);
  const end = pts[pts.length - 1];
  const snap = pickOnCurve(S, [end[0] + 0.1, end[1], end[2]], S.objects[0], H);
  assert.equal(snap.snapped, 'end');
  assert.ok(Math.abs(snap.t - 1) < 1e-3, 'on its end');
  const mid = pickOnCurve(S, polyMid(pts), S.objects[0], H);
  assert.equal(mid.snapped, null);
  assert.ok(mid.t > 0.3 && mid.t < 0.7);
  const run = curveStretchNodes(S, 0, 0, 1, H);
  assert.ok(run.length >= SHAPES.curve.alongMin, 'enough nodes to follow its bends');
  assert.ok(run.every((n) => n.source.type === 'curve' && n.source.curve === 0));
});
function polyMid(pts) {
  return pts[Math.floor(pts.length / 2)];
}

test('a cable along a curve follows it when its points move (FEAT-395)', () => {
  const S = scene();
  const c = cableFromCurve(S, { curve: 0 }, H);
  S.objects.push(c);
  const before = cableLocalToWorld(c, c.cable.strands[0].path[0].point, H);
  S.objects[0].curve.points[0] = [-3, 0.5, 0];
  resolveCableSources(S, H);
  const after = cableLocalToWorld(c, c.cable.strands[0].path[0].point, H);
  assert.ok(near(after, objectToWorld(S.objects[0], [-3, 0.5, 0], H), 1e-3), 'its first node on the curve’s moved first point');
  assert.ok(!near(before, after));
  // (between two curves, hanging)
  S.objects.push({ type: 'curve', params: { name: 'B' }, x: 12, z: 5, y: 2, rotation: 0, curve: { type: 'poly', points: [[0, 0, 0], [0, 0, 2]] } });
  const ref = sceneObjectList(S).length - 1;
  const two = cableFromCurve(S, { curve: 0, t0: 1, to: { curve: ref, t: 0 }, hang: true }, H);
  assert.ok(two.cable.strands[0].hang, 'hanging between two curves');
});

test('mesh edges: welded, only where it bends; a chain round a ring closes into a loop; one edge alone; a box’s edges (FEAT-397)', () => {
  const P = prism(12);
  const E = meshEdges(P.pos, P.idx, {});
  // (the top ring's 12, the 12 sides' verticals, the bottom border's 12: the top fan's spokes are flat)
  assert.equal(E.edges.length, 36);
  const ring = E.edges.findIndex(([i, j]) => E.verts[i][1] === 1 && E.verts[j][1] === 1);
  const loop = edgeChain(E, ring, 'loop');
  assert.equal(loop.closed, true);
  assert.equal(loop.vertices.length, 12, 'round the ring');
  assert.equal(edgeChain(E, ring, 'edge').points.length, 2);
  const all = meshEdges(P.pos, P.idx, { featureAngle: 0 });
  assert.ok(all.edges.length > E.edges.length, 'every edge: the spokes too');
  const far = meshEdges(P.pos, P.idx, { near: [50, 0, 0], radius: 1 });
  assert.equal(far.edges.length, 0, 'only round the click');
  const hit = nearestMeshEdge(E, [0.5, 1, 0.05]);
  assert.ok(hit && hit.distance < 0.1);
  const box = edgesFromSegments([{ a: [0, 0, 0], b: [1, 0, 0] }, { a: [1, 0, 0], b: [1, 0, 1] }]);
  assert.equal(box.verts.length, 3, 'welded');
  const S = scene();
  const c = cableFromEdgePoints(S, 1, [[10, 1, 5], [10, 2, 5], [10.2, 2, 5]], {}, H);
  assert.ok(c.cable.strands[0].path.every((n) => n.source?.type === 'edges' && n.source.object === 1), 'each vertex on the object');
  S.objects.push(c);
  S.objects[1].x = 12;
  resolveCableSources(S, H);
  assert.ok(Math.abs(cableLocalToWorld(c, c.cable.strands[0].path[0].point, H)[0] - 12) < 0.3, 'it follows the object');
});

test('hanging: a catenary between anchors with its slack; one anchor straight down, its length coiled at its foot (FEAT-398)', () => {
  const two = hangLayout([[0, 3, 0], [4, 3, 0]], [true, true], { slack: 0.1 });
  assert.ok(Math.abs(two.length - 4.4) < 1e-3);
  assert.ok(Math.min(...two.points.map((p) => p[1])) < 2.5, 'it sags');
  assert.ok(Math.abs(len(two.points) - 4.4) < 0.05, 'laid as long as it is');
  const one = hangLayout([[0, 3, 0], hangDropEnd([0, 3, 0], 2)], [true, false], { length: 5, coil: true });
  assert.equal(one.length, 5);
  assert.ok(one.points.length > 2, 'its coil laid at its foot');
  assert.deepEqual(normalizeHang({ slack: -1, length: 'x', coil: 1 }), { coil: true });
  const S = scene();
  const c = createHangingCable(S, { anchors: [{ point: [10, 2.5, 5], object: 1 }], drop: 1.5, length: 3 }, H);
  assert.equal(c.cable.strands[0].path.length, 2);
  assert.equal(c.cable.strands[0].path[1].hook.type, 'free', 'its far end free');
  assert.equal(c.cable.strands[0].path[0].hook.type, 'object', 'hooked to the post');
  const L = compileCableLines(c, c.params)[0];
  assert.equal(L.pins.length, 1, 'pinned at its anchor only');
  assert.ok(Math.abs(L.length - 3) < 1e-3);
  const between = createHangingCable(S, { anchors: [{ point: [2, 3, 2] }, { point: [6, 3, 2] }], hangSlack: 0.05 }, H);
  const B = compileCableLines(between, between.params)[0];
  assert.equal(B.hang, true);
  assert.equal(B.pins.length, 2);
  assert.ok(B.points.length > 2, 'laid in its catenary');
  setCableHang(between, { hang: false });
  assert.equal(between.cable.strands[0].hang, undefined, 'laid straight again');
});

test('hooks anywhere along a cable: a node put in with its hook, taken off with it (FEAT-407)', () => {
  const c = createCableNode({ points: [[0, 2, 0], [4, 2, 0]] }, H);
  const r = insertCableHook(c, { near: [2, 2.1, 0], type: 'load', load: 25 }, H);
  assert.equal(r.added, true);
  assert.equal(c.cable.strands[0].path.length, 3);
  assert.equal(c.cable.strands[0].path[1].hook.type, 'load');
  assert.ok(near(cableLocalToWorld(c, c.cable.strands[0].path[1].point, H), [2, 2, 0], 0.01), 'on the cable');
  const L = compileCableLines(c, c.params)[0];
  assert.deepEqual(L.loads.map((q) => q.kg), [25]);
  const again = insertCableHook(c, { s: 2, type: 'anchor' }, H);
  assert.equal(again.added, false, 'the node there taken');
  const off = removeCableHookAt(c, { point: 1 }, H);
  assert.equal(off.removed, 'node', 'the node put in for it goes');
  assert.equal(c.cable.strands[0].path.length, 2);
  assert.throws(() => insertCableHook(c, {}, H), /near|s/);
  // (a hanging strand's inner hook taken off: it hangs free there)
  const h = createHangingCable(null, { anchors: [{ point: [0, 3, 0] }, { point: [2, 3, 0] }, { point: [4, 3, 0] }] }, H);
  assert.equal(removeCableHookAt(h, { point: 1 }, H).removed, 'free');
  // (the shared core)
  assert.equal(nearestAlong([[0, 0, 0], [2, 0, 0]], [1, 1, 0]).index, 1);
  const ins = insertAt([{ p: [0, 0, 0] }, { p: [2, 0, 0] }], [1, 0.2, 0], (n) => n.p, (q) => ({ p: q }));
  assert.equal(ins.path.length, 3);
});

test('attached points and segments: a node fixed to an object follows it; a segment held along (FEAT-404)', () => {
  const S = scene();
  const c = createCableNode({ points: [[2, 2, 2], [9.8, 2, 5]] }, H);
  S.objects.push(c);
  const r = attachCablePoint(c, S, { end: 'end', object: 'Post' }, H);
  assert.equal(r.index, 1);
  assert.equal(c.cable.strands[0].path[1].hook.type, 'object');
  S.objects[1].z = 7;
  resolveCableSources(S, H);
  assert.ok(Math.abs(cableLocalToWorld(c, c.cable.strands[0].path[1].point, H)[2] - 7) < 0.3, 'it follows the post');
  detachCablePoint(c, { end: 'end' }, H);
  assert.equal(c.cable.strands[0].path[1].attach, undefined);
  assert.throws(() => setCableSegment(c, { end: 'end' }, H), /segment/);
  setCableSegment(c, { point: 0 }, H);
  assert.equal(c.cable.strands[0].path[0].segment, true);
  const L = compileCableLines(c, c.params)[0];
  assert.ok(L.pins.filter((p) => p.kind === 'segment').length >= 2, 'held along between its nodes');
  assert.ok(segmentPins([[0, 0, 0], [1, 0, 0]], 0, 1, 0.25).length === 3);
  // (saved one way: normalized as a scene file keeps it)
  assert.equal(normalizeCableNode(JSON.parse(JSON.stringify(c))).cable.strands[0].path[0].segment, true);
});

test('many cables at once: one change to them all (FEAT-403)', () => {
  const a = createCableNode({ points: [[0, 2, 0], [2, 2, 0]], name: 'A' }, H);
  const b = createCableNode({ points: [[0, 3, 0], [2, 3, 0]], name: 'B', kind: 'wire' }, H);
  const changed = editCablesNodes([a, b], { width: 0.02, profile: 'flat' });
  assert.equal(changed.length, 4);
  assert.ok([a, b].every((n) => n.params.width === 0.02 && n.params.profile === 'flat'));
});

test('an object’s own lines: hooks anywhere, a hanging line, all lines at once, by the same core (WP-CABLES3)', () => {
  const L = normalizeObjectLine({ id: 'l1', kind: 'rope', nodes: [{ part: 'mast', at: [0, 5, 0] }, { part: 'hull', at: [4, 1, 0] }] });
  const r = lineWithHook(L, [2, 3, 0], { type: 'load', load: 12 });
  assert.equal(r.added, true);
  assert.equal(r.line.nodes.length, 3);
  assert.equal(r.line.nodes[1].hook.type, 'load');
  const back = lineWithoutHook(r.line, 1);
  assert.equal(back.nodes.length, 2, 'the node put in for it goes');
  const hung = normalizeObjectLine({ id: 'l2', kind: 'rope', hang: { length: 4, coil: true }, nodes: [{ part: 'mast', at: [0, 5, 0] }, { part: null, at: [0, 3, 0], hook: { type: 'free' } }] });
  assert.ok(hung.hang && hung.nodes[1].hook.type === 'free');
  const built = objectLinesBuilt({ lines: [hung, r.line] });
  assert.equal(built.lines[0].pins.length, 1, 'tied at the mast only');
  assert.ok(Math.abs(built.lines[0].length - 4) < 1e-3);
  assert.deepEqual(built.lines[1].loads.map((q) => q.kg), [12]);
  const all = editObjectLines([L, hung], null, { kind: 'wire', diameter: 0.01 });
  assert.ok(all.every((l) => l.kind === 'wire' && l.diameter === 0.01));
  const some = editObjectLines([L, { ...hung, kind: 'chain' }], ['l1'], { kind: 'stay' });
  assert.deepEqual(some.map((l) => l.kind), ['stay', 'chain']);
});

test('the assistant’s cables group: its tools, their arguments, their plans', () => {
  const names = ['addCurve', 'editCurve', 'addCableFromCurve', 'addCableFromEdges', 'addHangingCable', 'attachCable', 'setCableHook'];
  for (const n of names) {
    assert.ok(TOOL_NAMES.includes(n), n);
    assert.ok(TOOL_GROUPS.cables.tools.includes(n), n);
    assert.equal(TOOLS.find((t) => t.name === n).kind, 'edit');
    assert.equal(typeof scenePlans[n], 'function', n);
  }
  const tool = (n) => TOOLS.find((t) => t.name === n);
  assert.deepEqual(checkArgs(tool('addHangingCable').input, { anchors: [{ point: [1, 2, 3] }], length: 4, coil: true }, 'args'), []);
  assert.deepEqual(checkArgs(tool('setCableHook').input, { id: 3, op: 'add', near: [1, 2, 3], type: 'load', load: 5 }, 'args'), []);
  assert.ok(pickToolGroups('hang a cable between the two poles').includes('cables'));
  // (the plans on a scene copy)
  const T = { scene: scene() };
  const api = { ed: null };
  const curve = scenePlans.addCurve.call(api, { points: [[1, 2, 1], [2, 3, 1], [3, 3, 1], [4, 2, 1]], name: 'Rail' }, T);
  assert.equal(curve.select.type, 'curve');
  assert.ok(near(objectToWorld(curve.select, curve.select.curve.points[0], H), [1, 2, 1], 0.01), 'its first point where given');
  const on = scenePlans.addCableFromCurve.call(api, { curve: 'Rail' }, T);
  assert.equal(on.select.type, 'cable');
  const moved = scenePlans.editCurve.call(api, { name: 'Rail', move: { index: 0, to: [1, 1, 1] } }, T);
  assert.ok(moved.result.cablesFollowed >= 1, 'the cable on it followed');
  const hang = scenePlans.addHangingCable.call(api, { anchors: [{ point: [10, 2.5, 5], object: 'Post' }], length: 2 }, T);
  assert.ok(hang.select.cable.strands[0].hang);
  const hook = scenePlans.setCableHook.call(api, { name: hang.select.params.name, op: 'add', s: 1, type: 'load', load: 5 }, T);
  assert.ok(hook.result.index >= 1);
});
