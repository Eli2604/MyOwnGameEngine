import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { voyageLog, makeVoyageService } from '../src/world/transport/sea/voyages.js';
import { crewNear, crewConversation, applyCrewReply, holdForPassenger, CREW_TALK } from '../src/story/crewTalk.js';
import { startTalk, repliesNow, choose, lineNow } from '../src/story/dialogue.js';
import { boardSeat } from '../src/sim/boats.js';

/**
 * Answering a voyage's crew (PLAN3 BK, src/story/crewTalk.js): a conversation of the dialogue
 * system made from where the voyage is; your replies' orders change what the crew does (they sail
 * now, stay longer, sell you provisions, take you with them).
 */

/** A voyage service with no world (the orders on its state alone). */
function bare(phase = 'ashore') {
  const svc = makeVoyageService([{ name: 'Gull', stops: [{ name: 'West', p: [0, 0] }, { name: 'East', p: [40, 0] }], crew: [{ name: 'Skip', role: 'skipper' }, { name: 'Hand', role: 'hand' }] }]);
  const V = svc.voyages[0];
  svc.t = 10;
  V.phase = phase;
  V.leaveAt = 200;
  V.until = 30;
  V.plan = 'tavern';
  const w = { events: [], time: 0, voyages: { svc } };
  for (const c of V.crew) (c.e = { p: [0, 0, 0], name: c.name, voyageCrew: V.id, crewRole: c.role }), (c.ew = w);
  return { sim: { world: w }, svc, V };
}
const said = (V, what) => voyageLog(V).filter((q) => q.what === what);
/** A reply chosen in the talk and its crew order carried out (as story/runner.js spoke does). */
function reply(sim, conv, t, id, agent) {
  const ev = choose(conv, t, id, { name: agent.name });
  for (const e of ev) if (e.crew) applyCrewReply(sim, agent, e.crew);
  return ev;
}

test('a crewman ashore: questions answered, the skipper sails now or stays longer on your orders, a hand sends you to him; provisions bought', () => {
  const { sim, svc, V } = bare('ashore');
  const [skip, hand] = V.crew;
  const near = crewNear(sim, [0.5, 0, 0.5]);
  assert.ok(near && near.V === V, 'the crew near you');
  const conv = crewConversation({ ...near, c: skip, e: skip.e });
  assert.equal(conv.id, `crew-${V.id}`);
  let t = startTalk(conv);
  const ids = repliesNow(conv, t).map((r) => r.id);
  for (const k of ['crew-ask-bound', 'crew-ask-when', 'crew-ask-news', 'crew-sail', 'crew-stay', 'crew-buy', 'crew-join']) assert.ok(ids.includes(k), `${k} offered: ${ids}`);
  // a question: his answer, nothing changed
  reply(sim, conv, t, 'crew-ask-bound', skip.e);
  assert.match(lineNow(conv, t).text, /East/);
  assert.equal(V.leaveAt, 200);
  // stay longer: a round on you
  t = startTalk(conv);
  const ev = reply(sim, conv, t, 'crew-stay', skip.e);
  assert.equal(ev[0].crew.order, 'stay');
  assert.equal(t.counters.gold, -CREW_TALK.round, 'the round paid');
  assert.equal(V.leaveAt, 200 + CREW_TALK.stay, 'they stay a minute longer');
  // sail now: the stay cut short (the muster: voyages.js ashorePhase at its next step)
  t = startTalk(conv);
  reply(sim, conv, t, 'crew-sail', skip.e);
  assert.equal(V.leaveAt, svc.t, 'they leave now');
  assert.ok(said(V, 'ordered').length === 2);
  assert.ok(sim.world.events.some((e) => e.type === 'voyage' && /make for their boat/.test(e.name)));
  // provisions: given, paid, once
  t = startTalk(conv);
  reply(sim, conv, t, 'crew-buy', skip.e);
  assert.ok(t.items.includes('provisions') && t.flags.has_provisions);
  assert.ok(!repliesNow(conv, startTalk(conv, { said: t.said })).some((r) => r.id === 'crew-buy'), 'not twice');
  // a hand: no orders of his own
  const hc = crewConversation({ svc, V, c: hand, e: hand.e, aboard: false });
  const hids = repliesNow(hc, startTalk(hc)).map((r) => r.id);
  assert.ok(!hids.includes('crew-sail') && hids.includes('crew-orders'), `a hand: ${hids}`);
});

test('aboard at a stop: wait for me, cast off; your passage: the boat holds till you are in it, then goes', () => {
  const { sim, svc, V } = bare('aboard');
  const skip = V.crew[0];
  const conv = crewConversation({ svc, V, c: skip, e: skip.e, aboard: true });
  reply(sim, conv, startTalk(conv), 'crew-stay', skip.e);
  assert.equal(V.until, 60, 'half a minute longer');
  reply(sim, conv, startTalk(conv), 'crew-sail', skip.e);
  assert.equal(V.until, svc.t, 'away now');
  reply(sim, conv, startTalk(conv), 'crew-join', skip.e);
  assert.deepEqual([V.passenger.to, V.passenger.from], [1, 0], 'your passage to the next stop');
  assert.ok(holdForPassenger(svc, V), 'it waits for you');
  svc.t += CREW_TALK.passage / 2;
  assert.ok(holdForPassenger(svc, V), 'still waiting');
  V.f = { seats: [{ who: skip.e }, { who: { player: true } }] };
  assert.equal(holdForPassenger(svc, V), false, 'you are in: away');
  assert.ok(V.passenger.boarded && said(V, 'passengerAboard').length === 1);
  // (one not taken up: it goes without you once the wait is over)
  const B = bare('aboard');
  applyCrewReply(B.sim, B.V.crew[0].e, { join: 'passage' });
  assert.ok(holdForPassenger(B.svc, B.V));
  B.svc.t += CREW_TALK.passage + 1;
  assert.equal(holdForPassenger(B.svc, B.V), false);
  assert.equal(B.V.passenger, null);
  assert.equal(said(B.V, 'passengerMissed').length, 1);
});

test('through the story runner (no story playing): the reply’s order reaches the crew by its crewReply hook; a story’s own conversation with crew orders works the same', async () => {
  const { StoryRunner } = await import('../src/story/runner.js');
  const { sim, svc, V } = bare('ashore');
  const skip = V.crew[0];
  const R = new StoryRunner({ getSim: () => sim, crewReply: (a, crew) => applyCrewReply(sim, a, crew), player: () => [0, 0, 0] });
  const t = R.open({ agent: skip.e, conv: crewConversation({ svc, V, c: skip, e: skip.e, aboard: false }) });
  t.choose('crew-sail');
  assert.equal(V.leaveAt, svc.t, 'the order carried out');
  assert.ok(sim.world.events.some((e) => e.type === 'said' && e.choice === 'crew-sail'), 'a said event for the story');
  // a story's conversation (its own lines) with a reply carrying a crew order
  const { newConversation, addReply } = await import('../src/story/dialogue.js');
  const c = newConversation('The Gull', 'Gull', { text: 'What do you want?' });
  addReply(c, c.start, { id: 'r-stay', text: 'Stay, and wait for the signal.', crew: { order: 'stay', s: 300 } });
  const before = V.leaveAt;
  R.open({ agent: skip.e, conv: c }).choose('r-stay');
  assert.equal(V.leaveAt, before + 300);
});

/** The sound of test/voyages.test.js: a tavern on the west shore, a camp site on the east. */
function sound(stay = 300) {
  const depth = 16;
  const sim = createSimulation({
    world: { size: [40, 5, depth], h: 0.25, ground: 'soil' },
    weather: { windSpeed: 1, ambient: 18, time: 14 },
    objects: [
      {
        type: 'terrain', x: 20, z: depth / 2,
        params: {
          width: 40, depth, base: 0.2, surface: 'sand', edge: 0, shell: 0.6,
          areas: [
            { name: 'West', shape: 'rectangle', x: -15.5, z: 0, width: 9, depth, height: 1.5, slope: 0.6, noise: 0, surface: 'grass', mode: 'add' },
            { name: 'East', shape: 'rectangle', x: 15.5, z: 0, width: 9, depth, height: 1.5, slope: 0.6, noise: 0, surface: 'grass', mode: 'add' },
          ],
        },
      },
      { type: 'tavern', params: { name: 'The Gull', width: 6, depth: 5, tables: 2, locals: 1 }, x: 4.5, z: 5, y: 'auto' },
      { type: 'campSite', params: { id: 'east', beds: 3 }, x: 35, z: 8, y: 'auto' },
      { type: 'voyage', x: 20, z: 8, y: 1.2, params: { name: 'Gull', kind: 'row', crew: 3, wait: 4, start: 1, stops: `West -9.4,0,180 beach ${stay}s tavern land=3,0; East 9.4,0,0 beach ${stay}s camp land=3,0` } },
    ],
  });
  sim.world.sea = { level: 1.2, box: [0, 0, 0, 0] };
  return sim;
}
function run(sim, secs, until = () => false, dt = 0.05) {
  for (let k = 0, n = Math.round(secs / dt); k < n; k++) {
    sim.step(dt);
    if (until()) return true;
  }
  return false;
}

test('on stage: told to sail, the crew at the tavern leave long before their stay is out, aboard and away', { timeout: 600000 }, () => {
  const sim = sound(300);
  run(sim, 0.1);
  const V = sim.world.voyages.svc.voyages[0];
  const svc = sim.world.voyages.svc;
  assert.ok(run(sim, 80, () => V.phase === 'ashore'), `ashore at the tavern: ${V.phase}`);
  run(sim, 8);
  const skip = V.crew.find((c) => c.role === 'skipper');
  const near = crewNear(sim, skip.e.p.slice(), 1);
  assert.ok(near?.c === skip, 'the skipper by you');
  const conv = crewConversation(near);
  const t = startTalk(conv);
  reply(sim, conv, t, 'crew-sail', skip.e);
  const at = svc.t;
  assert.ok(run(sim, 90, () => said(V, 'depart').length >= 2), `away: ${V.phase} ${V.crew.map((c) => c.st.task)}`);
  assert.ok(svc.t - at < 90 && V.leaveAt < at + 1, `left after ${(svc.t - at).toFixed(0)} s of a 300 s stay`);
  assert.ok(said(V, 'muster').length >= 1 && said(V, 'boarded').length >= 1);
});
