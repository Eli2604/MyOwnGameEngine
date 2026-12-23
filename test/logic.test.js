import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newLogicState, stepRules, checkRules, normalizeLogic, ruleId, fill, ruleText, matchEvent } from '../src/logic/rules.js';
import { ScriptHost, checkScript, codeOnly, MAX_ERRORS } from '../src/logic/scriptHost.js';

const ev = (type, o = {}) => ({ type, ...o });
/** A step of the scripts alone: the clock moved first (as stepRules does in the runner). */
const hstep = (host, events, dt, ctx) => ((host.S.t += dt), host.step(events, dt, ctx));

test('rules: an event trigger with a match, a condition, counters and a filled line', () => {
  const rules = [
    { id: 'gate', on: { event: 'doorOpen', match: { name: 'gate' } }, do: [{ set: { add: { opened: 1 } } }, { say: 'Gate open ({opened}) by {e.who}' }] },
    { id: 'third', on: { event: 'doorOpen' }, if: { counter: 'opened', atLeast: 3 }, once: true, do: [{ emit: 'alarm', level: 2 }] },
  ];
  assert.deepEqual(checkRules(rules), []);
  const S = newLogicState();
  let fx = stepRules(rules, S, [ev('doorOpen', { name: 'North Gate', who: 'Bob' }), ev('doorOpen', { name: 'shed' })], 0.1);
  assert.deepEqual(fx.map((e) => e.kind), ['say']);
  assert.equal(fx[0].text, 'Gate open (1) by Bob');
  stepRules(rules, S, [ev('doorOpen', { name: 'gate' })], 0.1);
  fx = stepRules(rules, S, [ev('doorOpen', { name: 'gate' })], 0.1);
  assert.equal(S.counters.opened, 3);
  const emit = fx.find((e) => e.kind === 'emit');
  assert.deepEqual(emit.event, { level: 2, type: 'alarm', by: 'logic', rule: 'third' });
  // once: not again
  fx = stepRules(rules, S, [ev('doorOpen', { name: 'gate' })], 0.1);
  assert.ok(!fx.some((e) => e.kind === 'emit'));
});

test('rules: start, every, after, when (rising edge), wait, if/then/else, enable/disable, world actions', () => {
  const rules = [
    { id: 'hello', on: { start: true }, do: [{ say: 'hi' }, { wait: 1 }, { say: 'later' }] },
    { id: 'tick', on: { every: 2 }, do: [{ set: { add: { ticks: 1 } } }] },
    { id: 'quake', on: { after: 3 }, do: [{ earthquake: { magnitude: 5 } }, { disable: 'tick' }] },
    { id: 'rich', on: { when: { counter: 'gold', atLeast: 10 } }, do: [{ if: { flag: 'vip' }, then: [{ say: 'vip rich' }], else: [{ say: 'rich' }] }] },
    { id: 'off', enabled: false, on: { start: true }, do: [{ say: 'never' }] },
  ];
  assert.deepEqual(checkRules(rules), []);
  const S = newLogicState();
  const says = [];
  const run = (dt) => {
    const fx = stepRules(rules, S, [], dt);
    for (const e of fx) if (e.kind === 'say') says.push(e.text);
    return fx;
  };
  run(0.5);
  assert.deepEqual(says, ['hi']);
  run(1.1); // t 1.6: the wait is over
  assert.deepEqual(says, ['hi', 'later']);
  run(1.0); // t 2.6: a tick
  assert.equal(S.counters.ticks, 1);
  const fx = run(1.0); // t 3.6: the quake, tick off
  assert.deepEqual(fx.find((e) => e.kind === 'world').action, { earthquake: { magnitude: 5 } });
  run(1.0), run(1.0); // t 5.6: no tick (off)
  assert.equal(S.counters.ticks, 1);
  S.counters.gold = 12;
  run(0.1);
  assert.deepEqual(says.slice(-1), ['rich']);
  run(0.1); // still true: not again (an edge)
  assert.equal(says.filter((s) => s === 'rich').length, 1);
  S.counters.gold = 0;
  run(0.1);
  S.counters.gold = 10;
  S.flags.vip = true;
  run(0.1);
  assert.deepEqual(says.slice(-1), ['vip rich']);
  assert.ok(!says.includes('never'));
  assert.ok(S.trace.some((t) => t.rule === 'quake'));
});

test('rules: story conditions (agent, group) through ctx, cooldown, count, below, chance', () => {
  const rules = [
    { id: 'guard', on: { event: 'shout' }, if: { agent: 'Gate guard', state: 'alerted' }, cooldown: 5, do: [{ say: 'spotted' }] },
    { id: 'kills', on: { event: 'enemyDown', count: 2 }, if: { counter: 'lives', below: 3 }, do: [{ set: { add: { pairs: 1 } } }] },
    { id: 'luck', on: { event: 'dice' }, if: { chance: 0.5 }, do: [{ say: 'lucky' }] },
  ];
  const S = newLogicState();
  let alerted = 1;
  const ctx = { agent: (n) => (n === 'Gate guard' ? { found: 1, alerted, alive: 1 } : null), random: () => 0.2 };
  assert.equal(stepRules(rules, S, [ev('shout')], 0.1, ctx).length, 1);
  assert.equal(stepRules(rules, S, [ev('shout')], 1, ctx).length, 0); // cooling down
  assert.equal(stepRules(rules, S, [ev('shout')], 5, ctx).length, 1);
  alerted = 0;
  assert.equal(stepRules(rules, S, [ev('shout')], 6, ctx).length, 0);
  stepRules(rules, S, [ev('enemyDown'), ev('enemyDown'), ev('enemyDown')], 0.1, ctx);
  assert.equal(S.counters.pairs, 1);
  assert.equal(stepRules(rules, S, [ev('dice')], 0.1, ctx).length, 1);
  assert.equal(stepRules(rules, S, [ev('dice')], 0.1, { ...ctx, random: () => 0.9 }).length, 0);
});

test('rules: checks find what is wrong', () => {
  const bad = checkRules([
    { id: 'a', on: { bogus: 1 }, do: [{ say: 'x' }] },
    { id: 'a', on: { every: 0 }, do: [] },
    { id: 'c', on: { start: true }, if: { flog: 1 }, do: [{ explode: 1 }, { enable: 'zzz' }, { agent: 'Bob' }, { if: { flag: 'x' } }] },
  ]);
  const has = (s) => assert.ok(bad.some((b) => b.includes(s)), `${s} in ${bad.join(' | ')}`);
  has('rules[0].on: one of');
  has('"a" used twice');
  has('rules[1].on.every');
  has('rules[1].do: a list');
  has('rules[2].if.flog');
  has('rules[2].do[0].explode');
  has('no rule "zzz"');
  has('agent needs an attitude');
  has('an if needs then or else');
});

test('rules: helpers', () => {
  const L = normalizeLogic({});
  assert.deepEqual(L, { rules: [], scripts: [] });
  assert.deepEqual(normalizeLogic(null), { rules: [], scripts: [] });
  assert.equal(ruleId([{ id: 'rule1' }]), 'rule2');
  const S = newLogicState();
  S.counters.k = 3;
  assert.equal(fill('{k} kills, {nope}', S), '3 kills, {nope}');
  assert.match(ruleText({ id: 'r', on: { every: 2 }, do: [{ say: 'x' }], once: true }), /every 2 s → say \(once\)/);
  assert.ok(matchEvent({ type: 'x', name: 'Big Barrel' }, { event: 'x', match: { name: 'barrel' } }));
  assert.ok(!matchEvent({ type: 'x', name: 'crate' }, { event: 'x', match: { name: 'barrel' } }));
});

test('scripts: handlers, timers, flags shared with the rules, effects', () => {
  const S = newLogicState();
  const host = new ScriptHost(S, { random: () => 0.25 });
  host.sync([
    {
      id: 'door',
      target: { object: 'Gate' },
      source: `
        onStart(() => say('start ' + self.object));
        on('doorOpen', { name: 'gate' }, (e) => { add('opened'); if (counter('opened') >= 2) setFlag('open twice'); });
        const id = every(1, () => add('ticks'));
        after(2.5, () => { cancel(id); emit('ticksDone', { n: counter('ticks') }); act({ drawbridge: 'up' }); });
        onFrame((dt) => { store.frames = (store.frames ?? 0) + 1; });
        log('random', random());
      `,
    },
  ]);
  assert.deepEqual(host.errors, []);
  let fx = hstep(host, [ev('doorOpen', { name: 'Gate' })], 0.5);
  assert.deepEqual(fx.map((e) => e.kind), ['say']);
  assert.equal(fx[0].text, 'start Gate');
  hstep(host, [ev('doorOpen', { name: 'gate' })], 0.6); // t 1.1: a tick
  assert.equal(S.counters.opened, 2);
  assert.equal(S.flags['open twice'], true);
  assert.equal(S.counters.ticks, 1);
  hstep(host, [], 1.0); // t 2.1: tick 2
  fx = hstep(host, [], 0.5); // t 2.6: after
  assert.equal(S.counters.ticks, 2);
  assert.deepEqual(fx.find((e) => e.kind === 'emit').event, { n: 2, type: 'ticksDone', by: 'logic', script: 'door' });
  assert.deepEqual(fx.find((e) => e.kind === 'world').action, { drawbridge: 'up' });
  hstep(host, [], 1.0);
  assert.equal(S.counters.ticks, 2); // cancelled
  assert.equal(host.scripts.get('door').store.frames, 5);
  assert.ok(S.trace.some((t) => t.log === 'random 0.25'));
});

test('scripts: hot reload keeps the store and does not start again; removed scripts go', () => {
  const S = newLogicState();
  const host = new ScriptHost(S);
  const v1 = { id: 's', source: `onStart(() => add('starts')); on('ping', () => add('a'));` };
  host.sync([v1]);
  hstep(host, [ev('ping')], 0.1);
  host.scripts.get('s').store.kept = 7;
  assert.deepEqual(host.sync([v1]), []); // the same: not reloaded
  assert.deepEqual(host.sync([{ id: 's', source: `onStart(() => add('starts')); on('ping', () => add('b', store.kept));` }]), ['s']);
  hstep(host, [ev('ping')], 0.1);
  assert.equal(S.counters.starts, 1);
  assert.equal(S.counters.a, 1);
  assert.equal(S.counters.b, 7);
  assert.equal(host.scripts.get('s').version, 2);
  host.sync([]);
  assert.equal(host.scripts.size, 0);
});

test('scripts: the sandbox hides the page and refuses eval, import, constructor', () => {
  assert.equal(checkScript('say("eval is a word in a string")').ok, true);
  assert.equal(checkScript('// constructor in a comment\nsay(`x ${1 + 1}`)').ok, true);
  assert.match(checkScript('eval("1")').error, /eval/);
  assert.match(checkScript('import("./x.js")').error, /import/);
  assert.match(checkScript('({}).constructor.constructor("return this")()').error, /constructor/);
  assert.match(checkScript('`${x.__proto__}`').error, /__proto__/);
  assert.match(checkScript('on(').error, /SyntaxError/);
  assert.equal(codeOnly('a("b") /* c */ + \'d\''), 'a("")   + ""');
  const S = newLogicState();
  const host = new ScriptHost(S);
  host.sync([{ id: 'peek', source: `setFlag('w', typeof window + typeof document + typeof fetch + typeof globalThis + typeof Function + typeof setTimeout + typeof localStorage);` }]);
  assert.equal(S.flags.w, 'undefined'.repeat(7));
});

test('scripts: errors are reported, a script stops after too many; a bad script does not stop the others', () => {
  const S = newLogicState();
  const errs = [];
  const host = new ScriptHost(S, { onError: (X, m) => errs.push([X.id, m]) });
  host.sync([
    { id: 'bad', source: `on('x', () => { null.boom; });` },
    { id: 'syntax', source: `on('x', () => {` },
    { id: 'good', source: `on('x', () => add('ok'));` },
    { id: 'off', enabled: false, source: `on('x', () => add('never'));` },
  ]);
  assert.ok(errs.some(([id, m]) => id === 'syntax' && /SyntaxError/.test(m)));
  for (let i = 0; i < MAX_ERRORS + 2; i++) hstep(host, [ev('x')], 0.1);
  assert.equal(S.counters.ok, MAX_ERRORS + 2);
  assert.equal(S.counters.never, undefined);
  const bad = host.status().find((s) => s.id === 'bad');
  assert.match(bad.stopped, /stopped after/);
  assert.equal(bad.errors, MAX_ERRORS);
});

test('scripts: slow calls are reported and stop the script', () => {
  const S = newLogicState();
  let clock = 0;
  const host = new ScriptHost(S, { now: () => clock });
  host.sync([{ id: 'slow', source: `onFrame(() => tick());` }]);
  // (the script's own tick is not in its names: a ReferenceError, reported)
  hstep(host, [], 0.1);
  assert.match(host.errors[0].message, /ReferenceError/);
  const host2 = new ScriptHost(S, { now: () => (clock += 40) });
  host2.sync([{ id: 'slow', source: `onFrame(() => add('f'));` }]);
  for (let i = 0; i < 5; i++) hstep(host2, [], 0.1);
  assert.match(host2.status()[0].stopped, /too slow/);
});

test('rules and scripts share state: a script sets a flag a rule waits on', () => {
  const S = newLogicState();
  const host = new ScriptHost(S);
  const rules = [{ id: 'won', on: { when: { flag: 'won' } }, do: [{ say: 'You win' }] }];
  host.sync([{ id: 'win', source: `on('dragonDown', () => setFlag('won'));` }]);
  stepRules(rules, S, [], 0.1);
  hstep(host, [ev('dragonDown')], 0.1);
  const fx = stepRules(rules, S, [], 0.1);
  assert.deepEqual(fx.map((e) => e.text), ['You win']);
});

test('the runner: the scene logic on a world, events in and out, world actions, play stopped and started again', async () => {
  const { LogicRunner } = await import('../src/logic/logicRunner.js');
  const { emit } = await import('../src/sim/events.js');
  const w = { time: 0, events: [], enemies: [] };
  const said = [], messages = [];
  const scene = {
    logic: {
      rules: [
        { id: 'r1', on: { event: 'doorOpen' }, do: [{ emit: 'gateOpened' }, { message: 'a message' }] },
        { id: 'r2', on: { event: 'scored' }, do: [{ say: 'score {score}' }] },
      ],
      scripts: [{ id: 's1', source: `on('gateOpened', () => { add('score', 10); emit('scored'); });` }],
    },
  };
  const L = new LogicRunner({ getSim: () => ({ world: w }), scene: () => scene, say: (t) => (t === 'a message' ? messages : said).push(t) });
  emit(w, { type: 'doorOpen' }); // (before the game started: not news)
  L.frame(0.1);
  emit(w, { type: 'doorOpen' });
  L.frame(0.1); // r1: gateOpened into the world, the message
  assert.deepEqual(messages, ['a message']);
  L.frame(0.1); // s1 hears it, emits scored
  L.frame(0.1); // r2 says it
  assert.deepEqual(said, ['score 10']);
  assert.ok(w.events.some((e) => e.type === 'gateOpened' && e.by === 'logic'));
  const d = L.debug();
  assert.equal(d.counters.score, 10);
  assert.equal(d.rules.find((r) => r.id === 'r1').fired, 1);
  // hot reload from the scene
  scene.logic.scripts[0].source = `on('gateOpened', () => add('score', 1));`;
  emit(w, { type: 'gateOpened' });
  L.frame(0.1);
  assert.equal(L.debug().counters.score, 11);
  assert.equal(L.debug().scripts[0].version, 2);
  // out of play: stopped; back in: from nothing
  L.frame(0.1, false);
  assert.equal(L.debug(), null);
  L.frame(0.1);
  assert.equal(L.debug().counters.score, undefined);
});
