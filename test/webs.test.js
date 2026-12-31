import { templeObject } from '../tools/authoring/templeObject.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/sim/world.js';
import { Simulation } from '../src/sim/simulation.js';
import { MAT } from '../src/sim/materials.js';
import { defaultWeather } from '../src/sim/weather.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { toggleDoor } from '../src/sim/doors.js';
import { anchorWeb, stepWebs, stepWebSway, webFrequency, tearWebs } from '../src/sim/webs.js';
import { MODELS, resolveParams } from '../src/models/index.js';
/** A web's record as its model file emits it (public/library/models/spiderWeb.json, WP-MODELFILES4), its hub at `at`. */
const webSpec = (p, at = [0, 0, 0]) => ({ ...MODELS.spiderWeb.build(resolveParams(MODELS.spiderWeb, p)).webs[0], p: at });
import { webGeometry } from '../src/render/webs.js';

/** A corner (two walls and a ceiling) and a doorframe, in a small world. */
function place() {
  const w = new World({ size: [4, 3, 4], h: 0.05, ambient: 15 });
  const box = (x0, y0, z0, x1, y1, z1) => {
    for (let z = Math.round(z0 / w.h); z < Math.round(z1 / w.h); z++)
      for (let y = Math.round(y0 / w.h); y < Math.round(y1 / w.h); y++)
        for (let x = Math.round(x0 / w.h); x < Math.round(x1 / w.h); x++) w.setVoxel(w.idx(x, y, z), MAT.concrete, { anchored: true });
  };
  box(0, 0, 0, 4, 0.05, 4); // floor
  box(0, 0, 0, 0.2, 2.5, 2); // a wall along z
  box(0, 0, 0, 2, 2.5, 0.2); // a wall along x
  box(0, 2.5, 0, 2, 2.6, 2); // a ceiling over the corner
  // a doorframe: two jambs and a lintel, the opening 0.9 m wide, 2 m high
  box(2.8, 0, 3, 2.9, 2.1, 3.1);
  box(3.8, 0, 3, 3.9, 2.1, 3.1);
  box(2.8, 2.0, 3, 3.9, 2.1, 3.1);
  w.rebuildLists();
  return new Simulation(w, defaultWeather());
}

test('webs: anchored in a corner and in a doorframe; in open air there is nothing to hang one from', () => {
  const sim = place();
  const w = sim.world;
  const corner = anchorWeb(w, webSpec({ kind: 'tangle', radius: 0.3, facing: 45 }, [0.38, 2.3, 0.38]));
  assert.ok(corner.ok, `corner: ${corner.anchors.length} anchors`);
  const door = anchorWeb(w, webSpec({ kind: 'orb', radius: 0.35, facing: 90 }, [3.35, 1.7, 3.05]));
  assert.ok(door.ok, `doorframe: ${door.anchors.length} anchors`);
  const free = anchorWeb(w, webSpec({ radius: 0.3 }, [2.5, 1.5, 1.5]));
  assert.equal(free.ok, false, 'open air');
  // its threads end where it is anchored, its spiral inside
  const g = webGeometry(door);
  assert.ok(g.pos.length > 300 && g.drops.length > 50);
  let far = 0;
  for (let k = 0; k < g.pos.length; k += 3) far = Math.max(far, Math.hypot(g.pos[k] - 3.35, g.pos[k + 1] - 1.7, g.pos[k + 2] - 3.05));
  assert.ok(far < 0.35 * 2.4 + 1e-6, `furthest thread end ${far.toFixed(2)} m`);
});

test('webs: the sway grows with the air through them and is nothing in still air; dew makes them swing slower', () => {
  const web = webSpec({ radius: 0.25 }, [0, 0, 0]);
  const amp = (v) => {
    const b = { ...web, air: [v, 0, 0], sway: [0, 0, 0], swayV: [0, 0, 0] };
    stepWebSway(b, 3, 0);
    let m = 0;
    for (let t = 0; t < 2; t += 1 / 60) m = Math.max(m, Math.hypot(...stepWebSway(b, 1 / 60, 3 + t)));
    return m;
  };
  const still = amp(0);
  const slow = amp(0.3);
  const fast = amp(1.5);
  assert.ok(still < 1e-4, `still air: ${still}`);
  assert.ok(slow > 0.003 && fast > 2.5 * slow, `0.3 m/s ${(slow * 100).toFixed(1)} cm, 1.5 m/s ${(fast * 100).toFixed(1)} cm`);
  assert.ok(fast <= web.radius / 3 + 1e-9, 'never past a third of its radius');
  // air along its plane moves it far less than through it
  const along = { ...web, air: [0, 0, 1.5], sway: [0, 0, 0], swayV: [0, 0, 0] };
  stepWebSway(along, 3, 0);
  assert.ok(Math.hypot(...along.sway) < 0.4 * fast);
  assert.ok(webFrequency({ ...web, dew: 1 }) < 0.6 * webFrequency({ ...web, dew: 0 }), 'a wet web is slower');
});

test('webs: dew in damp air, none in dry; gone in hot gas; torn by someone walking through', () => {
  const sim = place();
  const w = sim.world;
  w.webs = [webSpec({ kind: 'tangle', radius: 0.3, facing: 45 }, [0.38, 2.3, 0.38]), webSpec({ radius: 0.35, facing: 90 }, [3.35, 1.7, 3.05])];
  sim.weather.humidity = 0.97;
  stepWebs(sim, 0.1, { rh: 0.97 });
  assert.ok(w.webs[0].dew > 0.8, `damp: dew ${w.webs[0].dew}`);
  sim.weather.humidity = 0.3;
  for (let i = 0; i < 400; i++) stepWebs(sim, 5, { rh: 0.3 });
  assert.ok(w.webs[0].dew < 0.05, `dry: dew ${w.webs[0].dew}`);
  // hot gas round the corner one
  w.airT[sim.airCellAt(0.38, 2.3, 0.38)] = 300;
  stepWebs(sim, 0.1, { rh: 0.3 });
  assert.equal(w.webs[0].burnt, true);
  assert.ok(!w.webs[1].burnt);
  // walking through the doorway
  assert.equal(tearWebs(w, [3.35, 0.9, 3.05]), 1);
  assert.equal(w.webs[1].torn, true);
});

test('webs in the temple: across the openings at the back, they sway far more in the draught once the great door is open', () => {
  const sim = createSimulation({
    world: { size: [26, 9, 17], h: 0.2, ground: 'soil', airPressure: true },
    weather: { ...defaultWeather(), ambient: 12, humidity: 0.88, windSpeed: 6 },
    objects: [templeObject({ length: 10, width: 6, height: 4, doorHeight: 3, niches: 1, naveStands: false, altarCandles: 0 }, { x: 14, z: 8.5 })],
    noFire: true,
  });
  const w = sim.world;
  const run = (t) => {
    const end = w.time + t;
    while (w.time < end) sim.step(sim.dt);
  };
  const orbs = () => w.webs.filter((b) => b.kind === 'orb');
  // (sideways: the dew's weight sags them a little, the air pushes them along the hall)
  const sway = () => Math.max(...orbs().map((b) => {
    const s = stepWebSway(b, 2, 0);
    return Math.hypot(s[0], s[2]);
  }));
  run(2);
  assert.ok(w.webs.length >= 8 && w.webs.every((b) => b.ok), `${w.webs.filter((b) => b.ok).length} of ${w.webs.length} anchored`);
  assert.ok(w.webs.every((b) => b.dew > 0.3), 'dew in the damp evening');
  const shut = sway();
  toggleDoor(sim, w.doors.findIndex((d) => d.name === 'great door'), true);
  run(5);
  const open = sway();
  // (shut, the openings at the back only breathe: a little air in and out)
  assert.ok(open > 0.02 && open > 1.6 * shut, `shut ${(shut * 100).toFixed(1)} cm, open ${(open * 100).toFixed(1)} cm`);
});
