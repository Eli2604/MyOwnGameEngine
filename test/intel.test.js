import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stepIntel, boardOf, boardContacts, linkOf, streams, headcamAt, headcamStrike, LATENCY, CONTACT_T } from '../src/ai/intel.js';
import { SquadAI } from '../src/ai/squad.js';
import { toWorld } from '../src/sim/anatomy.js';

/** Two blue teams 300 m apart (Alpha with headcams, Bravo linked), a red man only Alpha sees. */
function field({ cams = true } = {}) {
  const w = { time: 0, events: [] };
  const men = [];
  const mk = (unit, x, z) =>
    ['CMD', 'MG', 'R1', 'R2'].map((squad, i) => ({ p: [x + i, 0, z], yaw: 0, squad, unit, side: 'blue', health: 100, kit: { radio: 'handheld', headcam: cams } }));
  men.push(...mk('Alpha', 0, 0), ...mk('Bravo', 0, 300));
  const hostile = { p: [5, 0, -80], health: 100, unit: 'Red', squad: 'R1' };
  const squads = [];
  const said = [];
  for (const u of ['Alpha', 'Bravo']) {
    const sq = new SquadAI({
      unit: u,
      side: 'blue',
      world: w,
      members: () => men.filter((m) => m.unit === u),
      peers: () => squads,
      radio: (m, text, kind) => said.push({ unit: u, text, kind }),
    });
    sq.alive = () => true;
    squads.push(sq);
  }
  const [A, B] = squads;
  // Alpha sees him (from its R1)
  A.seen = [hostile];
  A.spotBy = new Map([[hostile, [men[2]]]]);
  return { w, men, A, B, squads, hostile, said };
}
const tick = (f, t) => {
  const end = f.w.time + t;
  while (f.w.time < end - 1e-9) {
    f.w.time += 0.1;
    stepIntel(f.w, f.squads);
  }
};

test('a linked team knows of a hostile seen only by another team 300 m off, after the link latency; the command says so', () => {
  const f = field();
  assert.ok(!f.B.knownHostiles().includes(f.hostile), 'too far to shout or for SHARE_R');
  tick(f, LATENCY * 0.5);
  assert.ok(!f.B.knownHostiles().includes(f.hostile), 'not yet: latency');
  tick(f, LATENCY + 0.2);
  assert.ok(f.B.knownHostiles().includes(f.hostile), 'on the board, pushed to Bravo');
  const c = boardOf(f.w, 'blue').contacts.get(f.hostile);
  assert.equal(c.unit, 'Alpha');
  assert.ok(c.conf > 0.9);
  const word = f.said.find((s) => s.unit === 'Bravo' && s.kind === 'intel');
  assert.ok(word, 'the command on the radio to Bravo');
  assert.match(word.text, /^Bravo, Command: one hostile 380 metres north of your position, seen by Alpha$/);
  assert.equal(f.said.filter((s) => s.unit === 'Bravo' && s.kind === 'intel').length, 1, 'once');
  assert.ok(boardOf(f.w, 'blue').feeds.size === 8, 'a feed per headcam');
});

test('no headcams: nothing reaches the board', () => {
  const f = field({ cams: false });
  tick(f, 3);
  assert.equal(boardOf(f.w, 'blue').contacts.size, 0);
  assert.ok(!f.B.knownHostiles().includes(f.hostile));
});

test('a round through his headcam: his view stops reaching the board (a man beside him whose camera is whole still streams)', () => {
  const f = field();
  const r1 = f.men[2];
  const at = toWorld(r1, headcamAt(r1));
  assert.ok(at[1] > 1.5 && at[1] < 1.8, `at his ear: ${at[1].toFixed(2)}`);
  assert.ok(!headcamStrike(r1, toWorld(r1, [-0.12, 1.66, 0])), 'the other ear: not the camera');
  assert.ok(headcamStrike(r1, at));
  assert.ok(r1.headcamBroken && !streams(f.w, r1));
  assert.equal(linkOf(f.w, r1), 'ok', 'his radio still works');
  tick(f, 3);
  assert.equal(boardOf(f.w, 'blue').contacts.size, 0, 'only he saw it');
  f.A.spotBy.get(f.hostile).push(f.men[3]);
  tick(f, 2);
  assert.equal(boardOf(f.w, 'blue').contacts.get(f.hostile)?.by, f.men[3]);
});

test('jamming cuts the link: no new reports, the board ages out, a jammed team gets nothing', () => {
  const f = field();
  tick(f, 2);
  assert.ok(f.B.knownHostiles().includes(f.hostile));
  f.w.jammers = [{ p: [0, 0, 0], r: 100, type: 'comms' }];
  assert.equal(linkOf(f.w, f.men[0]), 'jammed');
  assert.equal(linkOf(f.w, f.men[4]), 'ok', 'Bravo is out of its reach');
  tick(f, CONTACT_T + 1);
  assert.equal(boardOf(f.w, 'blue').contacts.size, 0, 'aged out');
  assert.ok(!f.B.knownHostiles().includes(f.hostile));
  // a GNSS jammer does not cut the radio
  f.w.jammers = [{ p: [0, 0, 0], r: 100, type: 'gnss' }];
  assert.equal(linkOf(f.w, f.men[0]), 'ok');
  // Bravo jammed: the board does not reach it
  f.w.jammers = [{ p: [0, 0, 300], r: 50 }];
  tick(f, 2);
  assert.ok(boardOf(f.w, 'blue').contacts.size === 1);
  assert.deepEqual(boardContacts(f.w, f.B), []);
});

test('out of range of the command post: a handheld reaches 1.5 km, a manpack further', () => {
  const f = field();
  f.w.commandPost = [0, 0, 2500];
  assert.equal(linkOf(f.w, f.men[0]), 'range', 'Alpha 2.5 km off, handhelds');
  f.men[0].kit.radio = 'manpack';
  assert.equal(linkOf(f.w, f.men[0]), 'ok');
});

test('the command orders an idle linked team to engage what another team found; it answers and takes it as its threat', () => {
  const f = field();
  tick(f, LATENCY + 0.3);
  const order = f.said.find((s) => s.unit === 'Bravo' && s.kind === 'order');
  assert.ok(order, 'an order to Bravo');
  assert.match(order.text, /^Bravo, Command: move to engage, one hostile 380 metres north of you, Alpha in contact$/);
  assert.ok(!f.said.some((s) => s.unit === 'Alpha' && s.kind === 'order'), 'not to the team in contact');
  // its answer on the radio queue carries the order: carried out
  const r = f.B.radioQueue.find((q) => q.order?.kind === 'engage');
  assert.ok(r, 'it answers');
  f.B.applyOrder(r.order);
  assert.deepEqual(f.B.threat, f.hostile.p, 'its threat now: where the hostile was seen');
  tick(f, 5);
  assert.equal(f.said.filter((s) => s.kind === 'order').length, 1, 'once');
});

test('a drone overhead reports the hostiles under it onto the board, through its operator\'s link', () => {
  const f = field({ cams: false });
  const uav = { p: [0, 0, 2], yaw: 0, squad: 'UAV', unit: 'Alpha', side: 'blue', health: 100, kit: { radio: 'handheld' }, deployed: true, droneAt: null, droneGoal: [10, 0, -75] };
  f.men.push(uav);
  f.A.seen = [];
  f.A.host.hostiles = () => [f.hostile];
  tick(f, LATENCY + 0.3);
  const c = boardOf(f.w, 'blue').contacts.get(f.hostile);
  assert.ok(c && c.by === 'drone', 'on the board, by the drone');
  assert.ok(f.B.knownHostiles().includes(f.hostile), 'pushed to Bravo');
  // out of its view: nothing
  const g = field({ cams: false });
  g.men.push({ ...uav, droneGoal: [200, 0, 200] });
  g.A.seen = [];
  g.A.host.hostiles = () => [g.hostile];
  tick(g, LATENCY + 0.3);
  assert.equal(boardOf(g.w, 'blue').contacts.size, 0);
});
