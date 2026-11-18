import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newConversation, addLine, addReply, startTalk, lineNow, repliesNow, choose, leave, applyAttitude, goesWith, talkerNear, removeLine, moveReply, endingsOf, paths } from '../src/story/dialogue.js';
import { newStory, addNode, addEdge, newRun, feed, replay, storylines } from '../src/story/story.js';
import { hostile, PLAYER_SIDE } from '../src/ai/sides.js';
import { gateStory } from '../src/story/examples.js';

// the gate guard: talked past, bribed (with the gold for it), or fought
function gate() {
  const c = newConversation('Gate', 'guard', { id: 'gate', text: 'Halt. Your business?' });
  const halt = c.nodes[0];
  const pass = addLine(c, { id: 'pass', text: 'Go on, quickly.' });
  const fight = addLine(c, { id: 'fight', text: 'To arms!' });
  const lord = addLine(c, { id: 'lord', text: 'Nobody told me.', next: 'away' });
  const away = addLine(c, { id: 'away', text: 'Off with you.' });
  addReply(c, halt.id, { id: 'r.lord', text: 'The lord expects me.', to: lord.id });
  addReply(c, halt.id, { id: 'r.bribe', text: 'Five gold?', to: pass.id, when: { counter: 'gold', atLeast: 5 }, set: { add: { gold: -5 }, flags: { bribed: true } }, attitude: 'pass' });
  addReply(c, halt.id, { id: 'r.smith', text: 'The smith sent me.', to: pass.id, when: { flag: 'smithErrand' }, attitude: 'pass', give: 'pass token', tell: 'postern' });
  addReply(c, halt.id, { id: 'r.threat', text: 'Stand aside.', to: fight.id, attitude: 'attack' });
  return { c, ids: { halt, pass, fight, lord, away } };
}

test('a conversation walked by its replies: the lines, Continue, Leave, where it ended', () => {
  const { c, ids } = gate();
  const t = startTalk(c);
  assert.equal(lineNow(c, t).text, 'Halt. Your business?');
  assert.deepEqual(repliesNow(c, t).map((r) => r.id), ['r.lord', 'r.threat'], 'the bribe and the smith hidden: no gold, no errand');
  let ev = choose(c, t, 'r.lord', { name: 'Hal', time: 3 });
  assert.equal(t.at, ids.lord.id);
  assert.deepEqual(ev.map((e) => e.type), ['said']);
  assert.equal(ev[0].choice, 'r.lord');
  assert.equal(ev[0].name, 'Hal');
  assert.deepEqual(repliesNow(c, t).map((r) => r.text), ['Continue'], 'a line with no replies goes on to its next');
  assert.deepEqual(choose(c, t, '_next'), [], 'Continue says nothing');
  assert.equal(t.at, ids.away.id);
  assert.deepEqual(repliesNow(c, t).map((r) => r.id), ['_leave']);
  ev = choose(c, t, '_leave');
  assert.equal(t.done, true);
  assert.equal(t.ended, ids.away.id);
  assert.deepEqual(ev.map((e) => [e.type, e.ended]), [['talkEnded', ids.away.id]]);
  assert.deepEqual(choose(c, t, 'r.lord'), [], 'over: nothing more to say');
  assert.deepEqual(choose(c, startTalk(c), 'r.bribe'), [], 'a hidden reply cannot be chosen');
});

test('conditions on replies (flags, counters, items, said, all/any/not); effects on flags, counters and his attitude', () => {
  const { c, ids } = gate();
  const t = startTalk(c, { counters: { gold: 7 }, flags: { smithErrand: true } });
  assert.deepEqual(repliesNow(c, t).map((r) => r.id), ['r.lord', 'r.bribe', 'r.smith', 'r.threat']);
  const ev = choose(c, t, 'r.bribe');
  assert.equal(t.counters.gold, 2);
  assert.equal(t.flags.bribed, true);
  assert.equal(ev[0].attitude, 'pass');
  assert.deepEqual(ev[0].set, { add: { gold: -5 }, flags: { bribed: true } });
  assert.equal(t.at, ids.pass.id);
  const end = choose(c, t, '_leave');
  assert.equal(end[0].attitude, 'pass', 'his attitude at the end');
  // give and tell: flags of their own, an item
  const t2 = startTalk(c, { flags: { smithErrand: true } });
  const e2 = choose(c, t2, 'r.smith');
  assert.deepEqual(e2[0].set.flags, { 'has_pass token': true, knows_postern: true });
  assert.deepEqual(t2.items, ['pass token']);
  // the item, said, and the combinators
  addReply(c, ids.pass.id, { id: 'r.show', text: 'Show the token', when: { all: [{ item: 'pass token' }, { said: 'r.smith' }, { not: { flag: 'bribed' } }] } });
  assert.deepEqual(repliesNow(c, t2).map((r) => r.id), ['r.show']);
  const t3 = startTalk(c, { counters: { gold: 5 } });
  choose(c, t3, 'r.bribe');
  assert.deepEqual(repliesNow(c, t3).map((r) => r.id), ['_leave'], 'bribed and no token: not shown');
  // his attitude into the AI (ai/sides.js: who is whose)
  const guard = { p: [0, 0, 0], state: 'patrol' };
  applyAttitude(guard, 'join');
  assert.equal(guard.side, 'blue');
  assert.equal(hostile(guard, PLAYER_SIDE), false, 'joined: on your side');
  applyAttitude(guard, 'pass');
  assert.equal(hostile(guard, PLAYER_SIDE), false, 'lets you pass');
  assert.equal(hostile(guard, 'red'), false, 'neutral to anyone');
  const sh = applyAttitude(guard, 'alarm', { time: 4, player: [3, 0, 1] });
  assert.equal(guard.state, 'investigate');
  assert.equal(guard.urgent, true);
  assert.deepEqual(guard.lastSeen, [3, 0, 1]);
  assert.equal(sh[0].type, 'shout');
  assert.equal(hostile(guard, PLAYER_SIDE), true, 'the alarm: your enemy again');
  const g2 = { p: [0, 0, 0], state: 'patrol', side: 'neutral' };
  applyAttitude(g2, 'attack', { player: [1, 0, 0] });
  assert.equal(g2.side, 'red');
  assert.equal(g2.alerted, true);
});

test('whom it goes with; the nearest agent to talk to; the editor’s operations', () => {
  const { c, ids } = gate();
  const A = [{ p: [5, 0, 0], name: 'Hal the guard' }, { p: [1, 0, 0], name: 'Smith' }, { p: [1.5, 0, 0.5], unit: 'Gate guard' }, { p: [0.5, 0, 0], name: 'guard', dead: true }];
  assert.equal(goesWith(c, A[0]), true);
  assert.equal(goesWith(c, A[1]), false);
  assert.equal(talkerNear(A, [0, 0, 0], [c]).agent, A[2], 'the nearest living one it goes with, within reach');
  assert.equal(talkerNear(A, [20, 0, 0], [c]), null);
  assert.equal(goesWith({ ...c, place: 'castle' }, A[0], 'village'), false, 'not in its place');
  assert.equal(goesWith({ ...c, with: '*' }, A[1]), true);
  // reorder, remove: the replies leading to a line removed end there
  moveReply(c, 'r.threat', -10);
  assert.equal(c.nodes[0].replies[0].id, 'r.threat');
  removeLine(c, ids.fight.id);
  assert.equal(c.nodes[0].replies[0].to, null);
  assert.ok(endingsOf(c).some((n) => n.id === ids.halt.id), 'the first line now an ending (a reply ends there)');
  assert.ok(paths(c).length >= 3);
});

// a story with a talk node: the guard's conversation decides the way
function storyWithTalk() {
  const { c, ids } = gate();
  const s = newStory('The gate');
  s.conversations.push(c);
  const talk = addNode(s, { kind: 'talk', label: 'The guard', with: 'guard', conversation: c.id });
  const inside = addNode(s, { kind: 'ending', label: 'Inside' });
  const sent = addNode(s, { kind: 'ending', label: 'Sent away' });
  const fought = addNode(s, { kind: 'moment', label: 'Fight' });
  addEdge(s, s.nodes[0].id, talk.id, { set: { add: { gold: 10 } } });
  addEdge(s, talk.id, inside.id, { when: { said: 'r.bribe' } });
  addEdge(s, talk.id, sent.id, { when: { talked: c.id, ended: ids.away.id } });
  addEdge(s, talk.id, fought.id, { when: { any: [{ talked: c.id, ended: ids.fight.id }, { event: 'said', match: { choice: 'r.threat' } }] } });
  return { s, c, ids, nodes: { talk, inside, sent, fought } };
}

test('the story takes an edge on a reply said, on a conversation ended at a line; replay sets the same flags', () => {
  const { s, c, nodes } = storyWithTalk();
  const run = newRun(s);
  feed(s, run, [], 0.1);
  assert.equal(run.at, nodes.talk.id);
  const t = startTalk(c, run);
  const ev = choose(c, t, 'r.bribe');
  feed(s, run, ev, 1);
  assert.equal(run.at, nodes.inside.id, 'the bribe said: in');
  assert.equal(run.counters.gold, 5, "the reply's effects in the run");
  assert.equal(run.flags.bribed, true);
  assert.equal(run.said['r.bribe'], true);
  const again = replay(s, JSON.parse(JSON.stringify(run.path)));
  assert.equal(again.at, run.at);
  assert.deepEqual(again.flags, run.flags);
  assert.deepEqual(again.counters, run.counters);
  // walked away at "Off with you"
  const r2 = newRun(s);
  feed(s, r2, [], 0.1);
  const t2 = startTalk(c, r2);
  const evs = [...choose(c, t2, 'r.lord'), ...choose(c, t2, '_next'), ...choose(c, t2, '_leave')];
  feed(s, r2, evs.slice(0, 1), 1);
  assert.equal(r2.at, nodes.talk.id, 'not over yet');
  feed(s, r2, evs.slice(1), 1);
  assert.equal(r2.at, nodes.sent.id);
  // threatened: a said event matched as any other
  const r3 = newRun(s);
  feed(s, r3, [], 0.1);
  feed(s, r3, choose(c, startTalk(c, r3), 'r.threat').slice(0, 1), 1);
  assert.equal(r3.at, nodes.fought.id);
  assert.equal(storylines(s).length, 3);
});

test('a story with a talk node played in a runner on a fake world: E by the guard, replies, his attitude, replay unaffected', async () => {
  const { StoryRunner } = await import('../src/story/runner.js');
  const store = new Map();
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const { s, nodes } = storyWithTalk();
  const guard = { p: [10, 0, 10], name: 'Gate guard', state: 'patrol', yaw: 0 };
  const world = { events: [], time: 0, enemies: [{ p: [11, 0, 10], name: 'Cook' }, guard] };
  const me = [10, 0, 8.5];
  const alarms = [];
  const R = new StoryRunner({ getSim: () => ({ world }), place: () => 'castle', say: () => {}, load: () => {}, player: () => me, alarm: (a) => alarms.push(a) });
  assert.equal(R.talkNear(me), null, 'no story: nobody to talk to');
  R.start(s);
  assert.equal(R.run.at, nodes.talk.id);
  const near = R.talkNear(me);
  assert.equal(near.agent, guard, 'the guard, not the cook');
  const T = R.open(near);
  assert.equal(R.talk, T);
  world.time = 1;
  R.frame(0.1);
  assert.ok(guard.stunnedUntil > world.time, 'he stands while you talk');
  assert.ok(Math.abs(guard.yaw - Math.atan2(0, -1.5)) < 1e-9, 'facing you');
  assert.deepEqual(T.replies().map((r) => r.id), ['r.lord', 'r.bribe', 'r.threat'], 'the gold the story gave: the bribe shown');
  T.choose('r.threat');
  assert.equal(R.run.at, nodes.fought.id, 'the story took the threat at once');
  assert.equal(world.events.find((e) => e.type === 'said')?.choice, 'r.threat');
  T.choose('_leave');
  assert.equal(R.talk, null, 'over');
  assert.equal(hostile(guard, PLAYER_SIDE), true, 'your enemy');
  assert.equal(guard.state, 'investigate', 'he attacks');
  assert.ok(world.events.some((e) => e.type === 'talkEnded') && world.events.some((e) => e.type === 'shout'));
  assert.equal(alarms.length, 0, 'an attack, not the alarm');
  const again = replay(s, JSON.parse(JSON.stringify(R.run.path)));
  assert.equal(again.at, R.run.at);
  assert.equal(R.talkNear(me), null, 'past the talk node: the conversation is shut');
  delete globalThis.localStorage;
});

test('the default story: the castle gate, talked past, bribed or fought', () => {
  const s = gateStory();
  const c = s.conversations[0];
  assert.equal(storylines(s).length, 4, 'in through the gate, the postern; fought in; sent away');
  const run = newRun(s);
  feed(s, run, [], 0.1);
  feed(s, run, [], 0.1, { place: 'castle' });
  assert.equal(run.at, s.nodes.find((n) => n.kind === 'talk').id);
  const t = startTalk(c, run);
  assert.ok(repliesNow(c, t).some((r) => r.id === 'r.bribe'), 'ten gold from the start: the bribe shown');
  feed(s, run, choose(c, t, 'r.bribe'), 1);
  feed(s, run, choose(c, t, '_leave'), 1);
  for (let k = 0; k < 6; k++) feed(s, run, [], 1);
  assert.equal(run.done, true);
  assert.equal(s.nodes.find((n) => n.id === run.at).label, 'In the castle');
  assert.equal(run.counters.gold, 5);
});
