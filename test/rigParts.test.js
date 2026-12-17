import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { RIGS, RIG_PART_KINDS, partDef, partTransform, clampPart, partClip, clipsOf, samplePartClip, boardingClip, seatTime, setPartLibrary, savePartLibrary, loadPartLibrary, partLibrary, normalizePartClip, doorSwing, gateOpenness, doorFor, DEFAULT_SEAT } from '../src/rig/rigParts.js';
import { PartsRig } from '../src/rig/partsRig.js';
import { TransportClock } from '../src/rig/clipTransport.js';
import { startRun, stepRun } from '../src/sim/boarding.js';
import { setCueSink } from '../src/audio/cues.js';
import { loadObjectFiles, worldObjectFiles } from '../src/render/objectFiles.js';

// (the vehicles drawn from their library files, FEAT-200: read first, as main.js does)
await loadObjectFiles(worldObjectFiles());

const memStore = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), m };
};
const stage = (storage = memStore()) => {
  const scene = new THREE.Scene();
  return new PartsRig({ scene, camera: new THREE.PerspectiveCamera(), controls: { target: new THREE.Vector3(), update() {} }, clock: new TransportClock(), storage });
};

test('every part has a pivot, an axis and limits; its value and its transform stay within them', () => {
  for (const k of RIG_PART_KINDS) {
    assert.ok(Object.keys(RIGS[k].parts).length, `${k} has parts`);
    for (const id of Object.keys(RIGS[k].parts)) {
      const P = partDef(k, id);
      assert.ok(['hinge', 'slide'].includes(P.type) && 'xyz'.includes(P.axis) && P.pivot.length === 3, `${k}.${id}`);
      assert.ok(P.min <= P.closed && P.closed <= P.max && P.min <= P.open && P.open <= P.max, `${k}.${id}: shut and open within its limits`);
      for (const v of [P.min - 3, P.max + 3, (P.min + P.max) / 2]) {
        const x = clampPart(P, v);
        assert.ok(x >= P.min - 1e-9 && x <= P.max + 1e-9);
        const T = partTransform(P, v), a = (T.rot ?? T.pos)['xyz'.indexOf(P.axis)];
        assert.ok(a >= P.min - 1e-9 && a <= P.max + 1e-9, `${k}.${id} at ${v.toFixed(2)}: ${a}`);
      }
    }
  }
  // the asked-for parts: doors (hinged; sliding for a van), boot, bonnet, tank hatches, a ramp, the canopy, a boat's gunwale step and ladder
  assert.equal(partDef('van', 'doorSlide').type, 'slide');
  for (const [k, id] of [['car', 'boot'], ['car', 'bonnet'], ['suv', 'tailgate'], ['tank', 'hatchCmdr'], ['van', 'ramp'], ['jet', 'canopy'], ['boat', 'gunwaleStep'], ['boat', 'ladder'], ['helicopter', 'doorL'], ['doorDouble', 'leafR'], ['gate', 'arm']]) assert.ok(partDef(k, id), `${k}.${id}`);
});

test('the Rig draws them: each kind on the stage, its parts on pivots, a clip keyed at the time shown stays within the limits', () => {
  setPartLibrary({});
  const r = stage();
  for (const k of ['car', 'suv', 'van', 'tank', 'boat', 'door', 'doorSliding', 'doorDouble', 'gate']) {
    r.setActive(true, k);
    r.setKind(k);
    assert.deepEqual(Object.keys(r.pivots), Object.keys(RIGS[k].parts), k);
    for (const [id, R] of Object.entries(r.pivots)) {
      const P = partDef(k, id);
      r.select(null, false);
      // by hand beyond its limits: held at them, the pivot turned or moved by that much
      r.setPart(id, P.max + 2);
      r.update(0.016);
      const a = P.type === 'hinge' ? R.o.rotation[P.axis] - R.base.rot[P.axis] : R.o.position[P.axis] - R.base.pos[P.axis];
      assert.ok(Math.abs(a - P.max) < 1e-6, `${k}.${id}: ${a} at its limit ${P.max}`);
    }
    r.manual = {};
  }
  // the car's own front doors are its mesh's; the SUV's bonnet and tailgate too
  r.setKind('car');
  assert.equal(r.pivots.doorFL.own, true);
  r.setKind('suv');
  assert.equal(r.pivots.tailgate.own, true);
  // a clip: open the car's driver door, paused half way, the door keyed further: within its limits
  r.setKind('car');
  r.select('car.doorFL.open', true);
  for (let i = 0; i < 20; i++) r.update(0.02);
  r.pause();
  const P = partDef('car', 'doorFL');
  r.setPart('doorFL', P.min - 1);
  r.update(0.016);
  assert.ok(r.dirty, 'edited');
  const v = r.pivots.doorFL.v;
  assert.ok(v >= P.min - 1e-9 && v <= P.max + 1e-9 && Math.abs(v - P.open) < 1e-6, `keyed at the limit (${v})`);
  assert.ok(r.trState().edited && r.trState().T > 0);
});

test('the boarding clips: the person in his seat and the door (hatch, step) shut at the end; out of it, outside', () => {
  setPartLibrary({});
  for (const k of ['car', 'suv', 'van', 'tank', 'helicopter', 'boat']) {
    for (const dir of ['in', 'out']) {
      const c = boardingClip(k, dir);
      assert.ok(c?.person, `${k} ${dir}`);
      const at = DEFAULT_SEAT[k];
      let seated = null, maxOpen = 0;
      const open = {};
      const R = startRun({ kind: k, clip: dir, at, toWorld: (l) => [l[0] + 10, l[1], l[2] + 5], setPart: (id, u) => ((open[id] = u), (maxOpen = Math.max(maxOpen, u))), onSeat: (x) => (seated = x.seated) });
      let n = 0;
      while (stepRun(R, 1 / 30) && n++ < 1000);
      assert.equal(R.done, true);
      assert.equal(seated, dir === 'in', `${k} ${dir}: seated at its seat time (${seatTime(c)})`);
      assert.ok(maxOpen > 0.95, `${k} ${dir}: its ${doorFor(k, at)} opened (${maxOpen.toFixed(2)})`);
      for (const [id, u] of Object.entries(open)) assert.ok(u < 0.01, `${k} ${dir}: ${id} shut again (${u})`);
      const local = [R.p[0] - 10, R.p[1], R.p[2] - 5];
      if (dir === 'in') assert.ok(Math.hypot(local[0] - at[0], local[2] - at[2]) < 0.05, `${k}: in the seat (${local.map((x) => x.toFixed(2))})`);
      else assert.ok(Math.abs(local[2]) > Math.abs(at[2]) + 0.5, `${k}: outside it (${local.map((x) => x.toFixed(2))})`);
    }
  }
});

test('a boarding clip edited and saved in the Rig is the one the world plays', () => {
  const store = memStore();
  setPartLibrary({});
  const r = stage(store);
  r.setActive(true, 'car');
  r.select('car.getIn', false);
  // the door only half open at 1.5 s
  r.seek(1.5 / r.T());
  r.setPart('doorFL', partDef('car', 'doorFL').open * 0.5);
  assert.match(r.save(), /Saved/);
  assert.ok(JSON.parse(store.getItem('fireSim.partClips')).clips['car.getIn'], 'kept in the browser');
  loadPartLibrary(store);
  let max15 = 0, R = null;
  R = startRun({ kind: 'car', clip: 'in', at: DEFAULT_SEAT.car, toWorld: (l) => l, setPart: (id, u) => R && Math.abs(R.t - 1.5) < 0.02 && (max15 = u) });
  while (stepRun(R, 0.01));
  assert.ok(max15 > 0.4 && max15 < 0.6, `half open at 1.5 s (${max15.toFixed(2)})`);
  r.revert();
  assert.equal(partLibrary().clips['car.getIn'], undefined, 'reverted');
  setPartLibrary({});
});

test('the world doors and gates on their clips: open and shut eased, from where they are', () => {
  setPartLibrary({});
  const S = {};
  assert.equal(doorSwing(S, 'door', false, 0.02), 0, 'shut as made');
  const tr = [];
  for (let i = 0; i < 60; i++) tr.push(doorSwing(S, 'door', true, 0.02));
  assert.ok(tr.every((u, i) => i === 0 || u >= tr[i - 1] - 1e-9) && tr.at(-1) === 1, 'opens all the way');
  assert.ok(tr[2] < 0.05 && tr[22] > 0.4 && tr[22] < 0.6, 'eased (slow at the ends)');
  // shut part way through: from where it is
  for (let i = 0; i < 10; i++) doorSwing(S, 'door', false, 0.02);
  const mid = S.u;
  doorSwing(S, 'door', true, 0.02);
  assert.ok(Math.abs(S.u - mid) < 0.1, `turned back from where it was (${mid.toFixed(2)} → ${S.u.toFixed(2)})`);
  assert.equal(gateOpenness(0), 0);
  assert.equal(gateOpenness(1), 1);
  assert.ok(gateOpenness(0.1) < 0.1, 'the barrier starts gently');
  // every part has its open and close clip
  for (const k of RIG_PART_KINDS) for (const id of Object.keys(RIGS[k].parts)) assert.ok(partClip(`${k}.${id}.open`) && partClip(`${k}.${id}.close`), `${k}.${id}`);
  assert.ok(clipsOf('tank').some((c) => c.two));
});

test('normalized: keys in time and range, unknown parts dropped', () => {
  const c = normalizePartClip({ id: 'x', kind: 'car', length: 2, parts: { doorFL: [[3, 2], [0, -1], [1, 0.5]], nope: [[0, 1]] }, cues: [{ t: 5, sound: 'doorSlam' }] });
  assert.deepEqual(c.parts.doorFL, [[0, 0], [1, 0.5], [2, 1]]);
  assert.equal(c.parts.nope, undefined);
  assert.equal(c.cues[0].t, 2, 'a cue past its end at its end');
  const S = samplePartClip(c, 0.5);
  assert.ok(S.parts.doorFL < 0 && S.parts.doorFL > partDef('car', 'doorFL').min);
  setCueSink(null);
  savePartLibrary({}, memStore());
});
