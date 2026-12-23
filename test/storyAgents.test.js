import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newStory, addNode, addEdge, newRun, feed, holds, replay, agentState, agentsNamed, objectState, groupState } from '../src/story/story.js';
import { statusOf, countStatuses } from '../src/story/agentStatus.js';
import { newConversation, addLine, addReply, startTalk, repliesNow } from '../src/story/dialogue.js';

// characters of the world: one guard (unit Gate guard), a smith, and one already dead
function people() {
  const guard = { name: 'Hal the guard', unit: 'Gate guard', p: [0, 0, 0], state: 'patrol', side: 'red' };
  const smith = { name: 'Smith', p: [4, 0, 0], state: 'patrol' };
  const dead = { name: 'Old Tom', p: [8, 0, 0], dead: true };
  return { world: { enemies: [guard, smith, dead], time: 0, events: [] }, guard, smith, dead };
}

test('a character of the world: dead, alive, alerted, fled, joined, by name, label or unit', () => {
  const { world, guard, smith, dead } = people();
  assert.deepEqual(agentsNamed(world, 'smith'), [smith], 'exact name first');
  assert.equal(agentsNamed(world, 'guard').length, 1, 'by his unit: Gate guard');
  const st = agentState(world, 'Old Tom');
  assert.deepEqual([st.found, st.dead, st.alive], [1, 1, 0]);
  const run = newRun(newStory('Folk'));
  const ctx = { agent: (n) => agentState(world, n) };
  assert.equal(holds({ agent: 'Old Tom', state: 'dead' }, run, ctx), true);
  assert.equal(holds({ agent: 'Old Tom', state: 'alive' }, run, ctx), false);
  assert.equal(holds({ agent: 'smith', state: 'alive' }, run, ctx), true);
  assert.equal(holds({ agent: 'nobody', state: 'dead' }, run, ctx), false, 'not there: no');
  guard.state = 'investigate';
  assert.equal(holds({ agent: 'guard', state: 'alerted' }, run, ctx), true);
  guard.state = 'flee';
  assert.equal(holds({ agent: 'guard', state: 'fled' }, run, ctx), true);
  guard.state = 'patrol';
  guard.side = 'blue';
  assert.equal(holds({ agent: 'Hal', state: 'joined' }, run, ctx), true);
  assert.equal(holds({ not: { agent: 'Hal', state: 'joined' } }, run, ctx), false, 'not / any / all work on it');
  dead.dead = true;
  assert.equal(holds({ all: [{ agent: 'Old Tom', state: 'dead' }, { agent: 'Smith', state: 'alive' }] }, run, ctx), true);
});

test('the statuses (story/agentStatus.js): asleep and down however the sim sets them; the group and agent conditions read the same list', () => {
  const run = newRun(newStory('Statuses'));
  // asleep: a man (anim 'sleep'), a resident not yet drawn (cur.kind), a dog or an animal (asleep)
  assert.equal(statusOf({ anim: 'sleep' }).asleep, true);
  assert.equal(statusOf({ cur: { kind: 'sleep' } }).asleep, true);
  assert.equal(statusOf({ asleep: true }).asleep, true);
  assert.equal(statusOf({ sleeping: true }).asleep, true);
  assert.equal(statusOf({ anim: 'sleep' }).alive, true, 'asleep is alive');
  assert.equal(statusOf({ dead: true, anim: 'sleep' }).asleep, false, 'the dead are not asleep');
  assert.equal(statusOf({ anim: 'sleep', alerted: true }).alerted, false, 'not alerted while asleep');
  // down: wounded down, knocked out till a time, thrown, crawling hurt (ai/closeCombat.js isDown's list)
  assert.equal(statusOf({ down: true }).down, true);
  assert.equal(statusOf({ thrown: true }).down, true);
  assert.equal(statusOf({ crawling: true }).down, true);
  assert.equal(statusOf({ knockedUntil: 50 }, 10).down, true);
  assert.equal(statusOf({ knockedUntil: 50 }, 60).down, false, 'knocked out till 50 is over by 60');
  assert.equal(statusOf(null).alive, false);
  assert.deepEqual(countStatuses([{ dead: true }, { anim: 'sleep' }, { down: true }, {}, { side: 'blue' }]), { dead: 1, down: 1, asleep: 1, alerted: 0, fled: 0, joined: 1, alive: 4 });
  // the agent condition: a man asleep, a man down
  const w = { enemies: [{ name: 'Hal the guard', p: [0, 0, 0], anim: 'sleep' }, { name: 'Smith', p: [4, 0, 0], knockedUntil: 30 }], time: 10, events: [] };
  const ctx = { agent: (n) => agentState(w, n), group: (n) => groupState(w, n) };
  assert.equal(holds({ agent: 'Hal', state: 'asleep' }, run, ctx), true);
  assert.equal(holds({ agent: 'Hal', state: 'alerted' }, run, ctx), false, 'asleep: not alerted');
  assert.equal(holds({ agent: 'Smith', state: 'down' }, run, ctx), true, 'knocked out till 30, still down at 10');
  w.time = 40;
  assert.equal(holds({ agent: 'Smith', state: 'down' }, run, ctx), false, 'up again at 40');
  // the group condition: a group with a sleeper counts asleep, and down counts dead and down together
  w.enemies[0].group = 'Watch';
  w.enemies[1].group = 'Watch';
  w.enemies[1].knockedUntil = 90;
  assert.equal(holds({ group: 'Watch', state: 'asleep', count: 1 }, run, ctx), true);
  assert.equal(holds({ group: 'Watch', state: 'down', count: 1 }, run, ctx), true, 'one down of the two');
  w.enemies[1].dead = true;
  assert.deepEqual(groupState(w, 'Watch'), { members: 2, dead: 1, down: 1, asleep: 1, alerted: 0, seen: 0, fled: 0, joined: 0, alive: 1 });
  assert.equal(holds({ group: 'Watch', state: 'dead', count: 1 }, run, ctx), true);
});

test('a talk with a character: the met condition takes an edge, a replay keeps it, a reply shown only if met or a conversation ended', () => {
  const s = newStory('The gate');
  const c = newConversation('The guard', 'guard', { id: 'gate' });
  addLine(c, { id: 'l.bye', text: 'Off with you.' });
  s.conversations.push(c);
  const talk = addNode(s, { kind: 'talk', label: 'The guard', with: 'guard', conversation: c.id });
  const inside = addNode(s, { kind: 'ending', label: 'Inside' });
  addEdge(s, s.nodes[0].id, talk.id);
  addEdge(s, talk.id, inside.id, { when: { met: 'Gate guard' } });
  const run = newRun(s);
  feed(s, run, [], 0.1);
  assert.equal(run.at, talk.id);
  assert.equal(holds({ met: 'guard' }, run), false, 'not yet');
  feed(s, run, [{ type: 'talkEnded', conv: c.id, name: 'Hal the guard', unit: 'Gate guard', ended: 'gate.halt' }], 1);
  assert.equal(run.met['hal the guard'], true);
  assert.equal(run.at, inside.id, 'the met condition took the edge');
  const again = replay(s, JSON.parse(JSON.stringify(run.path)));
  assert.equal(again.at, run.at);
  assert.equal(holds({ met: 'Gate guard' }, again), true, 'replay keeps whom we met');
  // a reply shown only if we talked to him, or a conversation ended
  addReply(c, c.start, { id: 'r.known', text: 'We met.', when: { met: 'guard' } });
  addReply(c, c.start, { id: 'r.after', text: 'Back again?', when: { talked: 'gate' } });
  const t0 = startTalk(c, {});
  assert.ok(!repliesNow(c, t0).some((r) => r.id === 'r.known'));
  const t1 = startTalk(c, { met: run.met, talked: run.talked });
  assert.ok(repliesNow(c, t1).some((r) => r.id === 'r.known'), 'met in a talk');
  assert.ok(repliesNow(c, t1).some((r) => r.id === 'r.after'), 'a conversation ended in a talk');
});

test('an action sets a character’s attitude in the running world: the living one named takes it, the dead one is left alone', async () => {
  const { StoryRunner } = await import('../src/story/runner.js');
  const { world, guard, smith, dead } = people();
  const s = newStory('The watch');
  const end = addNode(s, { kind: 'ending', label: 'Done' });
  addEdge(s, s.nodes[0].id, end.id, { action: { agent: 'Smith', attitude: 'join' } });
  const R = new StoryRunner({ getSim: () => ({ world }), place: () => null, say: () => {} });
  R.start(s);
  assert.equal(smith.side, 'blue', 'he joins your side');
  assert.ok(world.events.some((e) => e.type === 'joined' && e.name === 'Smith'), 'its event in the world');
  assert.equal(guard.side, 'red', 'the other one unchanged');
  const s2 = newStory('The dead');
  const end2 = addNode(s2, { kind: 'ending', label: 'Done' });
  addEdge(s2, s2.nodes[0].id, end2.id, { action: { agent: 'Old Tom', attitude: 'join' } });
  const R2 = new StoryRunner({ getSim: () => ({ world }), place: () => null, say: () => {} });
  R2.start(s2);
  assert.equal(dead.dead, true);
  assert.equal(dead.side, undefined, 'the dead are not touched');
});

test('objects and items: there, burning, destroyed, removed, picked up (an object of the 📦 Objects library, a key, an extinguisher)', async () => {
  const world = {
    objectTree: [
      { rec: { type: 'imported', params: { name: 'Barrel' } } },
      { rec: { type: 'imported', params: { name: 'Crate' } }, removed: true },
    ],
    solids: Uint32Array.from([0, 1, 2, 3]),
    solidCount: 4,
    owner: Int16Array.from([0, 0, 0, 0]),
    flame: new Float32Array(4),
    pickups: [
      { id: 'extinguisher', type: 'extinguisher', taken: false },
      { type: 'key', key: 'dungeon', label: "the jailer's keys", taken: false },
    ],
  };
  const ctx = { object: (n) => objectState(world, n) };
  assert.equal(holds({ object: 'Barrel', state: 'present' }, {}, ctx), true);
  assert.equal(holds({ object: 'Barrel', state: 'destroyed' }, {}, ctx), false);
  world.flame[1] = 0.5;
  // (the solids are measured at most every 0.4 s: a fresh world carries the flame)
  const fire = { ...world, flame: world.flame };
  const ctxFire = { object: (n) => objectState(fire, n) };
  assert.equal(holds({ object: 'Barrel', state: 'burning' }, {}, ctxFire), true, 'alight');
  // removed by the story (removeObject) or taken out of the world
  assert.equal(holds({ object: 'Crate', state: 'removed' }, {}, ctx), true);
  assert.equal(holds({ object: 'Crate', state: 'present' }, {}, ctx), false);
  // an item: there, then picked up (by its id, type or label)
  assert.equal(holds({ object: 'extinguisher', state: 'present' }, {}, ctx), true);
  assert.equal(holds({ object: 'extinguisher', state: 'picked up' }, {}, ctx), false);
  assert.equal(holds({ object: 'jailer', state: 'present' }, {}, ctx), true, 'by part of its label');
  world.pickups[0].taken = true;
  world.pickups[1].taken = true;
  assert.equal(holds({ object: 'extinguisher', state: 'picked up' }, {}, ctx), true, 'taken');
  assert.equal(holds({ object: 'extinguisher', state: 'present' }, {}, ctx), false, 'no longer there');
  assert.equal(holds({ object: 'key', state: 'picked up' }, {}, ctx), true, 'by its type');
  assert.equal(holds({ object: 'dungeon', state: 'picked up' }, {}, ctx), true, 'by its key');
  // burnt down to under half its voxels: destroyed (after the 0.4 s measure)
  await new Promise((r) => setTimeout(r, 450));
  world.solidCount = 1;
  assert.equal(holds({ object: 'Barrel', state: 'destroyed' }, {}, ctx), true, 'under half left');
  assert.equal(holds({ object: 'Barrel', state: 'present' }, {}, ctx), true, 'one voxel still there');
});
