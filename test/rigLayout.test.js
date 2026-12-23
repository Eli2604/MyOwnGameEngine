// PLAN3 HH (`rigTuning`, FEAT-206 R3): a kind's layout in its rig file (rig/rigLayout.js): named frames, typed points,
// boxes and spaces, offset tables, and parts placed by a table (repeat, mirror, flip, conditions); the building files'
// own table read as parts; the train put together from its rig's layout exactly as its code did (golden, at e258a3bc).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { seedRandom } from '../src/sim/rng.js';
import { rigOf, RIG_FILE_NAMES, rigFile, RIG_EDIT_KEYS } from '../src/rig/rigFiles.js';
import {
  composeMatrix, decomposeMatrix, applyMatrix, frameMatrix, layoutParts, layoutPoints, layoutPoint, layoutBoxes, layoutSpaces, offsetTable, checkLayout, readParts, layoutHolds,
} from '../src/rig/rigLayout.js';

const r3 = (v) => v.map((x) => Math.round(x * 1000) / 1000 + 0);

test('matrices: composed and decomposed back (a mirrored one too); a point through one', () => {
  for (const [p, r, s] of [[[1, 2, 3], [0.3, -0.7, 1.1], [1, 2, 0.5]], [[0, 0, 0], [0, Math.PI / 2, 0], [-1, 1, 1]]]) {
    const m = composeMatrix(p, r, s);
    const d = decomposeMatrix(m);
    const m2 = composeMatrix(d.position, d.rotation, d.scale);
    assert.ok(m.every((v, i) => Math.abs(v - m2[i]) < 1e-12));
  }
  assert.deepEqual(r3(applyMatrix(composeMatrix([1, 0, 0], [0, Math.PI / 2, 0]), [0, 0, 1])), [2, 0, 0]);
});

test('frames nest; points are typed and carry their own data; a missing or looping frame is said', () => {
  const rig = {
    layout: {
      frames: { deck: { at: [0, 2, 0] }, bay: { parent: 'deck', at: [1, 0, 0], rot: [0, 90, 0] }, a: { parent: 'b' }, b: { parent: 'a' } },
      points: {
        helm: { type: 'station', at: [0, 0, -3], frame: 'deck', crew: 2 },
        bench: { type: 'seat', at: [0, 0.45, 0], frame: 'bay', pose: 'sit', repeat: { axis: 'x', count: 3, spacing: 0.6 } },
        hearth: { type: 'heater', at: [2, 0, 2], power: 4000 },
        start: { type: 'spawn', at: [0, 0, 5], when: 'open' },
        axle: { type: 'axle', at: [0, 1, 0], radius: 1.2, physics: { mass: 300, inertia: 120 } },
      },
    },
  };
  assert.deepEqual(r3(frameMatrix(rig.layout, 'bay').slice(12, 15)), [1, 2, 0]);
  assert.throws(() => frameMatrix(rig.layout, 'a'), /loop/);
  assert.throws(() => frameMatrix(rig.layout, 'nope'), /No frame/);
  const seats = layoutPoints(rig, 'seat');
  assert.equal(seats.length, 3);
  assert.deepEqual(r3(seats[1].position), [1, 2.45, -0.6], 'along the bay’s x: the host’s −z');
  assert.equal(seats[0].pose, 'sit');
  assert.equal(layoutPoint(rig, 'hearth').power, 4000);
  assert.equal(layoutPoint(rig, 'axle').physics.mass, 300, 'an axle and its physics carried');
  assert.equal(layoutPoints(rig, 'spawn').length, 0, 'under its condition');
  assert.equal(layoutPoints(rig, 'spawn', { open: true }).length, 1);
  assert.equal(layoutPoints(rig, ['station', 'heater']).length, 2);
  assert.deepEqual(checkLayout(rig).filter((p) => /frame a|frame b/.test(p)).length, 2);
});

test('parts by a table: repeat (count and spacing, a list, from..to, a grid), mirror across the frame, flip in place, turn, conditions and shown pieces', () => {
  const rig = {
    layout: {
      frames: { storey: { at: [0, 0.2, 0] } },
      parts: [
        { id: 'win', object: 'buildings/parts/window', frame: 'storey', at: [0, 1, 4], repeat: [{ axis: 'x', count: '$bays', spacing: 3, from: -3 }, { axis: 'y', count: '$storeys', spacing: 3 }], mirror: ['z'] },
        { id: 'door', object: 'buildings/parts/door', at: [0, 0, 4], when: { all: ['front', '!shop'] } },
        { id: 'cab', object: 'c', turn: 180 },
        { id: 'leaf', object: 'l', at: [2, 0, 1], flip: ['x'], show: { Glass: 'glazed', Frame: true } },
        { id: 'spread', object: 's', repeat: { axis: 'z', count: 3, from: -1, to: 1 } },
        { id: 'list', object: 's', repeat: { axis: 'x', at: [-5.2, 5.2] } },
      ],
    },
  };
  const P = layoutParts(rig, { bays: 3, storeys: 2, front: true, glazed: false });
  const win = P.filter((p) => p.id === 'win');
  assert.equal(win.length, 3 * 2 * 2, 'a window per bay, per storey, each side');
  assert.deepEqual(win[0].i, [0, 0]);
  assert.deepEqual(r3(win.find((w) => w.i[0] === 2 && w.i[1] === 1 && w.mirror.z === -1).position), [3, 4.2, -4]);
  assert.equal(P.filter((p) => p.id === 'door').length, 1);
  assert.equal(layoutParts(rig, { front: true, shop: true }).filter((p) => p.id === 'door').length, 0);
  assert.ok(Math.abs(P.find((p) => p.id === 'cab').matrix[0] + 1) < 1e-12, 'a turn of 180° about y: its x reversed');
  const leaves = P.filter((p) => p.id === 'leaf');
  assert.deepEqual(leaves.map((l) => r3(l.position)), [[2, 0, 1], [2, 0, 1]], 'flipped where it is');
  assert.deepEqual(leaves.map((l) => l.flip.x), [1, -1]);
  assert.deepEqual(leaves[0].show, { Glass: false, Frame: true });
  assert.deepEqual(P.filter((p) => p.id === 'spread').map((p) => p.position[2]), [-1, 0, 1]);
  assert.deepEqual(P.filter((p) => p.id === 'list').map((p) => p.position[0]), [-5.2, 5.2]);
  assert.equal(layoutHolds({ any: ['a', { not: { flag: 'b' } }] }, { a: false, b: true }), false, 'the film script’s conditions');
});

test('the building files’ table ({ id, at, rot, scale, part }) is read as parts: the stored piece into the building’s part', () => {
  const legacy = [{ id: 'buildings/parts/window', at: [1, 2, 3], rot: [0, 90, 0], scale: 0.5, part: 'Walls' }];
  const [E] = readParts(legacy);
  assert.equal(E.object, 'buildings/parts/window');
  assert.equal(E.into, 'Walls');
  const [P] = layoutParts({ layout: { parts: legacy } });
  assert.deepEqual(r3(P.position), [1, 2, 3]);
  assert.deepEqual(r3(P.scale), [0.5, 0.5, 0.5]);
  assert.ok(Math.abs(P.rotation[1] - Math.PI / 2) < 1e-9);
  assert.equal(P.into, 'Walls');
});

test('boxes and spaces in their frames; an offset table sampled (a hull’s half-breadths)', () => {
  const rig = {
    layout: {
      frames: { hold: { at: [0, -2, 0] } },
      boxes: { deck: { type: 'walk', min: [-5, 0, -2], max: [5, 0.1, 2] }, step: { type: 'stairs', min: [0, 0, 0], max: [1, 1, 1], frame: 'hold' } },
      spaces: { fore: { type: 'compartment', min: [2, 0, -1], max: [5, 2, 1], frame: 'hold', floods: true }, fuel: { type: 'tank', min: [0, 0, 0], max: [1, 1, 1], capacity: 900 } },
      tables: { halfBreadth: { along: [0, 10, 20], across: [0, 2], values: [[0, 0.5], [2, 3], [1, 1.5]], unit: 'm' }, sheer: { along: [0, 20], values: [3, 4] } },
    },
  };
  assert.deepEqual(layoutBoxes(rig, 'walk')[0].max, [5, 0.1, 2]);
  assert.deepEqual(layoutBoxes(rig, 'stairs')[0].min, [0, -2, 0]);
  const fore = layoutSpaces(rig, 'compartment')[0];
  assert.deepEqual(fore.min, [2, -2, -1]);
  assert.equal(fore.floods, true);
  assert.equal(layoutSpaces(rig, 'tank')[0].capacity, 900);
  const hb = offsetTable(rig, 'halfBreadth');
  assert.equal(hb(10, 1), 2.5);
  assert.equal(hb(5, 0), 1);
  assert.equal(hb(-4, 9), 0.5, 'held at its ends');
  assert.equal(offsetTable(rig, 'sheer')(10), 3.5);
  assert.throws(() => offsetTable(rig, 'nope'), /No table/);
  assert.deepEqual(checkLayout(rig), []);
  assert.ok(checkLayout({ layout: { tables: { t: { along: [0, 1], values: [1] } }, parts: [{ at: [0, 0, 0] }], boxes: { b: { type: 'walk' } } } }).length >= 3);
});

test('every rig file’s layout is sound; layout is saved by the editor', () => {
  for (const name of RIG_FILE_NAMES) for (const [id, r] of Object.entries(rigFile(name).rigs)) if (r.layout) assert.deepEqual(checkLayout(r), [], `${name}#${id}`);
  assert.ok(RIG_EDIT_KEYS.includes('layout'));
});

test('golden: the train put together from its rig’s layout, every mesh where its code put it (doors shut and open)', async () => {
  const S = seedRandom(5);
  try {
    const R = await import('../src/render/railTrain.js');
    const { TRAIN } = await import('../src/vehicles/train/trainData.js');
    // (the table's numbers are trainData's, until the train's numbers move to its tuning: WP-3)
    const leaf = readParts(rigOf('train', 'emu').layout.parts).find((E) => E.id === 'doorLeaf');
    assert.deepEqual(leaf.repeat.at, TRAIN.doors);
    assert.deepEqual(leaf.at, [0, TRAIN.floor, +(TRAIN.width / 2 - 0.03).toFixed(4)]);
    await R.trainFiles();
    const T = R.buildTrain(3, { doors: 'none' });
    T.group.updateMatrixWorld(true);
    const out = [];
    T.group.traverse((n) => {
      if (n.isMesh || n.isLight) out.push(`${n.name}|${n.visible}|${n.geometry?.attributes?.position?.count ?? 0}|${n.matrixWorld.elements.map((v) => v.toFixed(4)).join(',')}`);
    });
    T.setDoors('left', 0.7);
    for (const c of T.cars) for (const d of c.doors) for (const l of d.leaves) {
      l.updateMatrixWorld(true);
      out.push(`${d.id}|${l.visible}|${l.matrixWorld.elements.map((v) => v.toFixed(4)).join(',')}`);
    }
    out.sort();
    assert.equal(out.length, 290);
    assert.equal(createHash('sha1').update(out.join('\n')).digest('hex'), '51f6c3ec0aed36cc5b48e720ee49296111ea8208');
    assert.deepEqual(T.cars.map((c) => c.doors.map((d) => d.leaves.length).join('')), ['2222', '2222', '2222']);
  } finally {
    S.restore();
  }
});
