// WP-AUDITPORT2 (FEAT-485; the showcase audit's G7): the drone camp is one layout file (library/objects/props/military/
// drone-camp: its HESCO ring a polar repeat with a gap, rig/rigLayout.js `ring`; its small pieces on its points, `on`) under
// a model file (library/models/droneCamp.json), and the camp page (camp.html, editor/camp/stage.js) lays its ring from the
// same file. Each the same as the code it replaced (models/droneCamp.js and the page's ring loop at 2e9045b34, read from
// git): the layout's placements for a range of radii, gates, drones and jammers, the build's prims, loads and props for the
// scenes' placements and more, the drawing's instances, and the page's cells.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import './scenes.js';
import { MODELS, resolveParams } from '../src/models/index.js';
import { buildingRig, buildingDrawing, CAMP_LAYOUT, BUILDING_FILES } from '../src/models/buildingFile.js';
import { layoutParts, layoutContext, ringCopies, checkLayout, layoutHolds } from '../src/rig/rigLayout.js';
import { cleanRepeat } from '../src/rig/rigLayoutEdit.js';
import { oldModule } from '../scripts/creatureFigures/lib.mjs';
import { diskSceneFile } from '../src/files/sceneKeys.js';

const ROOT = new URL('../', import.meta.url);
const REV = '2e9045b34';
const EPS = 1e-9;

/** Every droneCamp object of a scene's file (its places' and zones' too). */
function placements(scene) {
  // (its file as if whole: a world on another, FEAT-493, read with its base's)
  const S = diskSceneFile(scene);
  const out = [];
  const walk = (x) => {
    if (Array.isArray(x)) return x.forEach(walk);
    if (!x || typeof x !== 'object') return;
    if (x.type === 'droneCamp') out.push(x);
    for (const v of Object.values(x)) walk(v);
  };
  walk(S);
  return out;
}
const plain = (v) => JSON.parse(JSON.stringify(v ?? null));
/** Two values the same, numbers within EPS (a sum worked out in degrees against radians: the last bit may differ). */
function close(a, b, what) {
  if (typeof a === 'number' && typeof b === 'number') return assert.ok(Math.abs(a - b) <= EPS, `${what}: ${a} against ${b}`);
  if (Array.isArray(a) || Array.isArray(b)) {
    assert.ok(Array.isArray(a) && Array.isArray(b) && a.length === b.length, `${what}: lengths ${a?.length} against ${b?.length}`);
    return a.forEach((x, k) => close(x, b[k], `${what}[${k}]`));
  }
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    assert.deepEqual(Object.keys(a).sort(), Object.keys(b).sort(), `${what}: its keys`);
    for (const k of Object.keys(a)) close(a[k], b[k], `${what}.${k}`);
    return;
  }
  assert.equal(a, b, what);
}

const entry = () => buildingRig(CAMP_LAYOUT);
const ctxOf = (R, gate, drones = 4, jammers = 2) => layoutContext(entry().params, { radius: R, gate, drones, jammers });
/** A layout's placements as compared: the object, its instance, its name, its matrix. */
const placed = (rig, ctx) => layoutParts(rig, ctx).map((q) => ({ object: q.object, inst: q.inst, name: q.name, matrix: q.matrix }));

test('the ring repeat: a radius, a count or a spacing, a start, a span, a gap, a face', () => {
  // (four round a ring, the first at +z, going towards +x: a set-up file's angles, world/gen/terrain/homeSetups.js)
  const four = ringCopies({ r: 2, count: 4 });
  close(four.map((q) => q.offset), [[0, 0, 2], [2, 0, 0], [0, 0, -2], [-2, 0, 0]], 'four');
  assert.ok(four.every((q) => q.yaw === 0), 'not turned unless it faces');
  close(ringCopies({ r: 1, count: 4, face: 'out' }).map((q) => q.yaw), [0, 1, 2, 3].map((k) => (k * Math.PI) / 2), 'out');
  close(ringCopies({ r: 1, count: 2, face: 'centre' }).map((q) => q.yaw), [Math.PI, 2 * Math.PI], 'centre');
  close(ringCopies({ r: 1, count: 1, face: 'along' })[0].yaw, Math.PI / 2, 'along');
  // (by spacing: the arc over the spacing, rounded; an open span both ends laid)
  assert.equal(ringCopies({ r: 9, spacing: 1.1 }).length, Math.round((2 * Math.PI * 9) / 1.1));
  const arc = ringCopies({ r: 4, count: 3, from: -45, span: 90 });
  close(arc.map((q) => q.offset[0]), [-4 * Math.SQRT1_2, 0, 4 * Math.SQRT1_2], 'an arc, its ends laid');
  // (a gap: those within half its width either side of its angle left out, the others keeping their index)
  const gapped = ringCopies({ r: 1, count: 12, gap: { at: 90, width: 61 } });
  assert.deepEqual(gapped.map((q) => q.k), [0, 1, 5, 6, 7, 8, 9, 10, 11]);
  assert.deepEqual(ringCopies({ r: 10, count: 12, gap: { at: 0, arc: 10 } }).map((q) => q.k), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  // (in a layout: each copy at its place, turned by its face before its own rot; "{n}" its number; checked)
  const rig = { layout: { parts: [{ name: 'post {n}', object: 'x', at: [0, 1, 0], rot: [0, -90, 0], repeat: { ring: { r: '$r', count: 4, face: 'out', gap: { at: 180, width: 10 } } } }] } };
  const P = layoutParts(rig, { r: 3 });
  assert.deepEqual(P.map((q) => q.name), ['post 1', 'post 2', 'post 4']);
  close(P[1].position, [3, 1, 0], 'at +x');
  close([P[1].matrix[0], P[1].matrix[2]], [1, 0], 'its +x out (turned 90°, then -90°)');
  assert.deepEqual(checkLayout(rig), []);
  assert.ok(checkLayout({ layout: { parts: [{ object: 'x', repeat: { ring: { count: 3, face: 'up' } } }] } }).length === 2);
  assert.deepEqual(cleanRepeat({ ring: { r: 2, count: '$n' } }), { ring: { r: 2, count: '$n' } });
  assert.throws(() => cleanRepeat({ ring: { count: 2 } }));
});

test('a part on a type of point, a condition on a sum', () => {
  const rig = { layout: { points: { a: { type: 'spot', at: [1, 0, 0] }, b: { type: 'spot', at: [0, 0, '$z'], when: { param: '=$z-2', above: 0 } } }, parts: [{ name: 'lamp {n}', object: 'x', on: 'spot', at: [0, 2, 0] }] } };
  close(layoutParts(rig, { z: 2 }).map((q) => q.position), [[1, 2, 0]], 'the second spot not past 2');
  const P = layoutParts(rig, { z: 5 });
  close(P.map((q) => q.position), [[1, 2, 0], [0, 2, 5]], 'on each spot');
  assert.deepEqual(P.map((q) => q.name), ['lamp 1', 'lamp 2']);
  assert.ok(layoutHolds({ param: 'n', below: 3 }, { n: 2 }) && !layoutHolds({ param: 'n', below: 3 }, { n: 3 }));
  assert.ok(checkLayout({ layout: { parts: [{ object: 'x', on: 'nothing' }] } }).length === 1);
  assert.deepEqual(checkLayout(entry()), [], 'the camp file is right');
});

test('the camp file lays the same pieces as models/droneCamp.js campLayout: radii, gates, drones and jammers', async () => {
  const OLD = await oldModule(REV, 'src/models/droneCamp.js');
  assert.ok(BUILDING_FILES.includes(CAMP_LAYOUT), 'read before a scene');
  let n = 0;
  for (let R = 5; R <= 30; R += 0.5)
    for (const gate of [0, 35, 90, 180, 245, 270, 355]) {
      const want = placed({ layout: OLD.campLayout(R, gate) }, {});
      close(placed(entry(), ctxOf(R, gate)), want, `R ${R} gate ${gate}`);
      n++;
    }
  for (let drones = 0; drones <= 8; drones++)
    for (let jammers = 0; jammers <= 4; jammers++)
      for (const R of [5, 7, 9, 12.5, 16]) close(placed(entry(), ctxOf(R, 90, drones, jammers)), placed({ layout: OLD.campLayout(R, 90, drones, jammers) }, {}), `R ${R} drones ${drones} jammers ${jammers}`);
  // (its spots: the old campSpots, read from the file's points)
  for (const [R, gate, d, j] of [[9, 90, 4, 2], [5, 0, 8, 4], [16, 200, 0, 1], [12, 135, 6, 3]]) {
    const S = OLD.campSpots(R, gate, d, j);
    const pts = (type) => Object.values(entry().layout.points).filter((P) => P.type === type).length;
    assert.ok(pts('pad') === 8 && pts('jammer') === 4 && pts('lamp') === 4);
    const built = MODELS.droneCamp.build(resolveParams(MODELS.droneCamp, { radius: R, gate, drones: d, jammers: j }), { h: 0.5 });
    const pr = built.props.find((q) => q.type === 'droneCamp');
    close(pr.pads.map(([x, , z]) => [x, z]), S.pads, `pads R ${R}`);
    close(pr.jammers, S.jammers, `jammers R ${R}`);
    close(pr.lamps, S.lamps, `lamps R ${R}`);
    close([pr.desk, pr.mast, pr.panel], [S.desk, S.mast, S.panel], `desk, mast, panel R ${R}`);
  }
  assert.ok(n > 300);
});

test('the camp model builds as models/droneCamp.js did: prims, loads and props, the scenes\' placements and more', async () => {
  const { default: OLD } = await oldModule(REV, 'src/models/droneCamp.js');
  const M = MODELS.droneCamp;
  assert.ok(M.fromFile || M.file === CAMP_LAYOUT, 'from its file');
  assert.equal(M.label, OLD.label);
  // (its parameters: the old ones, each its default and label; the ring's radius now to 30 m (the camp page's 22.1 m); the
  // gate's gap and the kit the file's own)
  for (const [k, S] of Object.entries(OLD.params)) {
    assert.equal(M.params[k]?.value, S.value, `${k}: its default`);
    assert.equal(M.params[k]?.label, S.label, `${k}: its label`);
  }
  assert.equal(M.params.radius.max, 30);
  assert.equal(M.params.gateGap.value, 2.2);
  assert.equal(M.params.kit.value, true);
  const sets = [{}, { tentMoisture: 0.3, opsLoad: 4, lightsLoad: 0, grid: 'base', monitors: 9 }, { radius: 5, gate: 0, drones: 0, jammers: 0 }, { radius: 16, gate: 225, drones: 8, jammers: 4 }, { radius: 12.5, gate: 315, drones: 3, jammers: 1 }];
  for (const scene of ['carrier', 'heliBattle']) for (const o of placements(scene)) sets.push(o.params ?? {});
  assert.ok(sets.length >= 7, 'the carrier and the heli battle place it');
  for (const given of sets)
    for (const h of [0.5, 0.25]) {
      const a = M.build(resolveParams(M, given), { h }), b = OLD.build(resolveParams(OLD, given), { h });
      const what = `${JSON.stringify(given)} h ${h}`;
      // (the prims: their fields, then their voxels sampled at each cell of their bounds)
      close(plain(a.prims), plain(b.prims), `${what} prims`);
      for (let k = 0; h === 0.5 && k < a.prims.length; k++) {
        const [lo, hi] = a.prims[k].bounds ?? [];
        if (!lo || !a.prims[k].test) continue;
        for (let x = lo[0]; x <= hi[0]; x += h) for (let y = lo[1]; y <= hi[1]; y += h) for (let z = lo[2]; z <= hi[2]; z += h) assert.equal(!!a.prims[k].test(x, y, z), !!b.prims[k].test(x, y, z), `${what} prim ${k} at ${x}, ${y}, ${z}`);
      }
      close(plain(a.loads), plain(b.loads), `${what} loads`);
      close(plain(a.props[0]), plain(b.props[0]), `${what} the camp's drawn things`);
      // (its drawing: the file for the placement's context against the old file kept in memory: the same instances)
      const va = a.props[1], vb = b.props[1];
      assert.equal(va.kind, 'camp');
      assert.equal(va.params.file, CAMP_LAYOUT);
      const ins = (D) => D.insts.map((q) => ({ object: q.object, inst: q.inst, name: q.name, matrix: q.matrix }));
      close(ins(buildingDrawing(va.params.file, va.params.ctx)), ins(buildingDrawing(vb.params.file, vb.params.ctx)), `${what} drawing`);
    }
  assert.ok(!existsSync(new URL('src/models/droneCamp.js', ROOT)), 'models/droneCamp.js is gone');
  assert.ok(!existsSync(new URL('src/files/rules/droneCamp.json', ROOT)), 'its rules file is the layout file now');
});

test('the camp page lays its ring from the camp file: the same cells as its old loop', () => {
  const git = (p) => execFileSync('git', ['show', `${REV}:${p}`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
  const OLD_CAMP = JSON.parse(git('public/examples/scenes/droneCamp/droneCamp.scene.json')).scene.camp;
  // (the old page's own ring loop, as it was: from "const BA" to the cells' end)
  const src = git('src/editor/camp/stage.js');
  const from = src.indexOf('  const BA = CAMP.bastions;'), to = src.indexOf('  // the tents:', from);
  assert.ok(from > 0 && to > from, 'the old loop found');
  const oldCells = new Function('CAMP', 'CAMP_R', `${src.slice(from, to)}\nreturn cells;`)(OLD_CAMP, OLD_CAMP.radius);
  // (the page now: its scene file's ring, the camp file laid for its parameters, each piece's x, z and turn)
  const CAMP = JSON.parse(readFileSync(new URL('public/examples/scenes/droneCamp/droneCamp.scene.json', ROOT), 'utf8')).scene.camp;
  assert.equal(CAMP.ring.file, CAMP_LAYOUT);
  assert.ok(!CAMP.bastions, 'no ring of its own');
  const E = entry();
  const P = layoutParts(E, layoutContext(E.params, CAMP.ring.params)).filter((q) => q.object);
  assert.ok(P.every((q) => q.object === OLD_CAMP.bastions.object), 'the ring alone (kit off)');
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const cells = P.map((q) => ({ x: q.matrix[12], z: q.matrix[14], ry: Math.atan2(q.matrix[8], q.matrix[0]) }));
  assert.equal(cells.length, oldCells.length);
  cells.forEach((c, k) => {
    close([c.x, c.z], [oldCells[k].x, oldCells[k].z], `cell ${k}`);
    assert.ok(Math.abs(wrap(c.ry - oldCells[k].ry)) < EPS, `cell ${k}: its turn`);
  });
  assert.ok(!readFileSync(new URL('src/editor/camp/stage.js', ROOT), 'utf8').includes('nCells'), 'the page has no ring loop of its own');
});

test("the set-up files' rings read through the layout format's ring: the same pieces as their own reading", async () => {
  const { HOME_SETUPS, setupPieces } = await import('../src/world/gen/terrain/homeSetups.js');
  const DEG = Math.PI / 180;
  // (homeSetups.js's own reading at 2e9045b34: a step by the span, a closed ring's last a step short)
  const old = (ring) => {
    const { r = 3, n = 1, from = 0, span = 360 } = ring;
    const step = span >= 360 ? span / Math.max(1, n) : span / Math.max(1, n - 1);
    return Array.from({ length: Math.max(1, n) }, (_, j) => [Math.sin((from + j * step) * DEG) * r, Math.cos((from + j * step) * DEG) * r]);
  };
  let rings = 0;
  for (const S of Object.values(HOME_SETUPS)) {
    const P = setupPieces(S);
    S.items.forEach((it, i) => {
      if (!it.ring) return;
      rings++;
      close(P.filter((q) => q.i === i).map((q) => [q.x, q.z]), old(it.ring), `${S.id} item ${i}`);
    });
  }
  assert.ok(rings >= 2, `${rings} rings`);
  for (const ring of [{ r: 2, n: 5, from: 30, span: 200 }, { n: 1 }, { r: 4, n: 7 }, { r: 1, n: 3, span: 360, from: -45 }])
    close(setupPieces({ items: [{ ring }] }).map((q) => [q.x, q.z]), old(ring), JSON.stringify(ring));
});
