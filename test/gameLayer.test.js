import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaults, load, ACTIONS, canonical } from '../src/ui/settings.js';
import { t, setLang, missing, missingActions, actionLabel, LANGS } from '../src/ui/i18n.js';
import { AnalogKeys, keyLevel, keysLevel, pastDeadZone } from '../src/ui/analog.js';
import { MemoryStore, slotLabel, gameTime, SLOTS } from '../src/ui/saveStore.js';
import { subtitleOf, holdFor } from '../src/ui/subtitles.js';
import { PROF, lap, frame, setProfiling, report } from '../src/sim/profile.js';
import { CarDrive } from '../src/player/carDrive.js';
import { BoatRow } from '../src/player/boatRow.js';
import { HeliFlight } from '../src/player/heliFlight.js';
import { createSimulation } from '../src/sim/createSimulation.js';

const store = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) };
};

test('settings: language and accessibility, the gamepad\'s analogue options; kept, and mended', () => {
  const S = store();
  S.setItem('fireSim.settings', JSON.stringify({ access: { lang: 'nl', subtitles: false, subSize: 9, palette: 'deutan', uiScale: 0.1, reduceMotion: 1 }, controls: { padDrive: false, deadzone: 0.9 } }));
  const s = load(S);
  assert.deepEqual(s.access, { lang: 'nl', subtitles: false, subSize: 2, palette: 'deutan', uiScale: 0.75, reduceMotion: true });
  assert.equal(s.controls.padDrive, false);
  assert.equal(s.controls.deadzone, 0.4);
  S.setItem('fireSim.settings', JSON.stringify({ access: { lang: 'klingon', palette: 'rainbow' } }));
  const m = load(S);
  assert.ok(['en', 'nl'].includes(m.access.lang));
  assert.equal(m.access.palette, 'normal');
  // F5 / F9 / F3: quick save, quick load, the profiler (rebindable as any action)
  assert.equal(canonical('quickSave'), 'F5');
  assert.equal(canonical('quickLoad'), 'F9');
  assert.equal(canonical('profiler'), 'F3');
  assert.deepEqual(defaults().controls.keys.quickSave, ['F5']);
});

test('i18n: English and Dutch complete (every string, every action), {vars} filled, an unknown key as it is', () => {
  assert.deepEqual(Object.keys(LANGS), ['en', 'nl']);
  assert.deepEqual(missing('nl'), [], 'every English string in Dutch');
  assert.deepEqual(missingActions(ACTIONS.map((a) => a.id)), [], 'every action named in Dutch');
  setLang('nl');
  assert.equal(t('menu.resume'), '▶ Verder spelen');
  assert.equal(t('save.slot', { n: 3 }), 'Plaats 3');
  assert.equal(actionLabel(ACTIONS.find((a) => a.id === 'forward')), 'Vooruit lopen');
  setLang('en');
  assert.equal(t('save.slot', { n: 3 }), 'Slot 3');
  assert.equal(t('no.such.key'), 'no.such.key');
  assert.equal(slotLabel('quick', t), 'Quick save');
  assert.equal(gameTime(3725), '1:02:05');
  assert.equal(gameTime(65), '1:05');
});

test('analogue keys: a key held is 1, a stick part way its share past the dead zone; the vehicles read how far', () => {
  const K = new AnalogKeys();
  assert.equal(keyLevel(K, 'KeyW'), 0);
  K.add('KeyW');
  assert.equal(keyLevel(K, 'KeyW'), 1);
  K.analog.set('KeyA', 0.3);
  assert.equal(keyLevel(K, 'KeyA'), 0.3, 'a stick below half way: steering a little, no key event');
  assert.equal(keysLevel(K, 'KeyD', 'ArrowRight'), 0);
  assert.equal(keyLevel(new Set(['KeyS']), 'KeyS'), 1, 'a plain set: as before');
  assert.equal(pastDeadZone(0.1, 0.15), 0);
  assert.ok(Math.abs(pastDeadZone(-0.575, 0.15) - 0.5) < 1e-9);
  // a car: a trigger part way is part throttle; a stick part way steers part way
  K.clear();
  K.analog.set('KeyW', 0.4);
  K.analog.set('KeyD', 0.25);
  const c = CarDrive.controlsFrom(K);
  assert.equal(c.ahead, 0.4);
  assert.equal(c.steer, -0.25);
  const b = BoatRow.ordersFrom(K);
  assert.equal(b.pull, 0.4);
  assert.equal(b.turn, 0.25);
  const h = HeliFlight.controlsFrom(K, [0, 0], 0, 10);
  assert.ok(Math.abs(h.collective - 0.4) < 1e-9 && h.pedal === -0.25);
  K.clear();
  assert.equal(K.analog.size, 0);
});

test('the gamepad (input layer): left stick part way walks, triggers drive in a vehicle, Start opens the menu, the d-pad moves through it', async () => {
  // a small window and document for the layer's events
  const win = new EventTarget(), doc = new EventTarget();
  const prev = { window: globalThis.window, document: globalThis.document, KeyboardEvent: globalThis.KeyboardEvent, MouseEvent: globalThis.MouseEvent, nav: Object.getOwnPropertyDescriptor(globalThis, 'navigator') };
  class KE extends Event {
    constructor(type, o = {}) {
      super(type, o);
      Object.assign(this, { code: o.code, key: o.key, repeat: !!o.repeat });
    }
  }
  class ME extends Event {
    constructor(type, o = {}) {
      super(type, o);
      Object.assign(this, { button: o.button ?? 0, movementX: o.movementX ?? 0, movementY: o.movementY ?? 0 });
    }
  }
  Object.assign(globalThis, { window: win, document: doc, KeyboardEvent: KE, MouseEvent: ME });
  const pad = { connected: true, id: 'Test pad', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
  Object.defineProperty(globalThis, 'navigator', { value: { getGamepads: () => [pad] }, configurable: true });
  try {
    const { InputLayer } = await import('../src/ui/input.js');
    const s = defaults();
    const walk = { active: true, keys: new AnalogKeys(), flight: null };
    const keys = [];
    win.addEventListener('keydown', (e) => keys.push(['down', e.code]));
    win.addEventListener('keyup', (e) => keys.push(['up', e.code]));
    const menu = { isOpen: false, opened: 0, steps: [], open() { this.isOpen = true; this.opened++; }, resume() { this.isOpen = false; }, focusStep(d) { this.steps.push(d); }, adjust() {}, press() {}, back() {} };
    const I = new InputLayer({ getSettings: () => s, walk, menu });
    // the left stick a third forward: walking at that pace, no key press yet
    pad.axes[1] = -0.4;
    I.poll(1 / 60);
    assert.ok(keyLevel(walk.keys, 'KeyW') > 0.2 && keyLevel(walk.keys, 'KeyW') < 0.4, `level ${keyLevel(walk.keys, 'KeyW')}`);
    assert.equal(keys.length, 0);
    // all the way: W pressed (what the walk listens for), and let go again
    pad.axes[1] = -1;
    I.poll(1 / 60);
    assert.deepEqual(keys.at(-1), ['down', 'KeyW']);
    pad.axes[1] = 0;
    I.poll(1 / 60);
    assert.deepEqual(keys.at(-1), ['up', 'KeyW']);
    // in a car: the right trigger half way is half throttle, the left the brake; the triggers' own actions (aim, use) not pressed
    walk.flight = { c: {} };
    pad.buttons[7] = { pressed: true, value: 0.5 };
    pad.buttons[6] = { pressed: false, value: 0.2 };
    const before = keys.length;
    I.poll(1 / 60);
    assert.ok(Math.abs(keyLevel(walk.keys, 'KeyW') - (0.5 - 0.05) / 0.95) < 1e-9);
    assert.ok(keyLevel(walk.keys, 'KeyS') > 0.1);
    assert.equal(keys.length, before, 'no mouse button nor key for the triggers in a car');
    pad.buttons[7] = { pressed: false, value: 0 };
    pad.buttons[6] = { pressed: false, value: 0 };
    walk.flight = null;
    // Start: the menu; then the d-pad down moves through it
    pad.buttons[9] = { pressed: true, value: 1 };
    I.poll(1 / 60);
    assert.equal(menu.opened, 1);
    pad.buttons[9] = { pressed: false, value: 0 };
    I.poll(1 / 60);
    pad.buttons[13] = { pressed: true, value: 1 };
    I.poll(1 / 60);
    assert.deepEqual(menu.steps.slice(-1), [1]);
  } finally {
    Object.assign(globalThis, { window: prev.window, document: prev.document, KeyboardEvent: prev.KeyboardEvent, MouseEvent: prev.MouseEvent });
    if (prev.nav) Object.defineProperty(globalThis, 'navigator', prev.nav);
  }
});

test('the save store: slots kept with their description, listed newest first, removed', async () => {
  const S = new MemoryStore();
  await S.put('s1', { scenario: 'temple', savedAt: 1, time: 10 }, new Uint8Array([1, 2]));
  await S.put('quick', { scenario: 'carrier', savedAt: 5, time: 20 }, new Uint8Array([3]));
  const L = await S.list();
  assert.deepEqual(L.map((m) => m.id), ['quick', 's1']);
  assert.deepEqual([...(await S.get('s1')).bytes], [1, 2]);
  await S.remove('s1');
  assert.equal(await S.get('s1'), null);
  assert.ok(SLOTS.includes('auto') && SLOTS.length === 10);
});

test('subtitles: radio calls, shouts and your replies, their speaker apart; noise is not speech', () => {
  assert.deepEqual(subtitleOf({ type: 'radio', name: 'Alpha one: contact front' }), { who: 'Alpha one', text: 'contact front' });
  assert.deepEqual(subtitleOf({ type: 'shout', name: 'enemy: "Get back! Hey!"' }), { who: 'enemy', text: 'Get back! Hey!' });
  assert.equal(subtitleOf({ type: 'shout', name: 'enemy' }), null, 'a shout without words');
  assert.deepEqual(subtitleOf({ type: 'said', text: 'Where is the key?' }), { who: 'You', text: 'Where is the key?' });
  assert.deepEqual(subtitleOf({ type: 'radio', name: 'moving up', unit: 'Bravo' }), { who: 'Bravo (radio)', text: 'moving up' });
  assert.equal(subtitleOf({ type: 'explosion' }), null);
  assert.ok(holdFor('a b c') === 2.5 && holdFor('one two three four five six seven eight nine ten') > 3);
});

test('the profiler: each part of a step timed (the air, the solids, the squads...), averaged a frame; off, nothing', () => {
  const sim = createSimulation({ world: { size: [8, 4, 8], h: 0.25, ground: 'soil' }, weather: { windSpeed: 2 }, fireStarts: [{ p: [4, 0.3, 4], radius: 0.6 }], objects: [{ type: 'crate', params: {}, x: 4, z: 4 }] });
  setProfiling(true);
  for (let k = 0; k < 3; k++) {
    sim.step(sim.dt);
    frame(0.5);
  }
  const r = report();
  const names = r.rows.map((x) => x[0]);
  assert.ok(names.includes('air solver') && names.includes('solids: heat, fire (pass A)') && names.includes('vehicle physics'), names.join(', '));
  assert.ok(r.total > 0 && r.steps > 0);
  setProfiling(false);
  lap('x');
  assert.equal(PROF.cur, null, 'off: a lap does nothing');
  assert.equal(report().rows.length, 0);
});

test('a file handed over: on a shared page through its downloads capability (the viewer asked), else a download link', async () => {
  const { saveFile, resetSaveFile } = await import('../src/ui/saveFile.js');
  const prev = { window: globalThis.window, document: globalThis.document };
  const saved = [];
  try {
    globalThis.window = { claude: { use: async (n) => (n === 'downloads' ? { save: async (r) => (saved.push(r), { status: 'saved' }) } : null) } };
    resetSaveFile();
    assert.equal(await saveFile(new Blob(['x']), 'movie.webm'), 'saved');
    assert.equal(saved[0].filename, 'movie.webm');
    // declined: said so, no link
    globalThis.window = { claude: { use: async () => ({ save: async () => Promise.reject({ code: 'declined' }) }) } };
    resetSaveFile();
    assert.equal(await saveFile('{}', 'scene.json'), 'declined');
    // no runtime: a link clicked
    const clicked = [];
    globalThis.window = {};
    globalThis.document = { body: { append() {} }, createElement: () => ({ click() { clicked.push(this.download); }, remove() {} }) };
    resetSaveFile();
    assert.equal(await saveFile('{}', 'story.json'), 'link');
    assert.deepEqual(clicked, ['story.json']);
  } finally {
    Object.assign(globalThis, prev);
    resetSaveFile();
  }
});

test('scene version history: kept by hand and by themselves (every few minutes of changes, the oldest automatic ones dropped), per scene, newest first', async () => {
  const { SceneVersions, KEEP_AUTO, AUTO_EVERY } = await import('../src/editor/versions.js');
  const V = new SceneVersions(new MemoryStore());
  await V.keep('Temple', '{"a":1}', { note: 'first', now: 1000 });
  await V.keep('Carrier', '{"c":1}', { now: 1500 });
  assert.equal(await V.maybeAuto('Temple', '{"a":2}', 2000), null, 'the first change: the clock starts');
  assert.equal(await V.maybeAuto('Temple', '{"a":3}', 3000), null, 'too soon');
  const id = await V.maybeAuto('Temple', '{"a":4}', 2000 + AUTO_EVERY);
  assert.ok(id);
  assert.equal(await V.maybeAuto('Temple', '{"a":4}', 2000 + 3 * AUTO_EVERY), null, 'nothing changed');
  const L = await V.list('Temple');
  assert.deepEqual(L.map((v) => v.note), ['while editing', 'first']);
  assert.equal(await V.get(id), '{"a":4}');
  for (let k = 0; k < KEEP_AUTO + 5; k++) await V.keep('Temple', `{"k":${k}}`, { auto: true, now: 1e7 + k });
  const L2 = await V.list('Temple');
  assert.equal(L2.filter((v) => v.auto).length, KEEP_AUTO);
  assert.ok(L2.some((v) => v.note === 'first'), 'one kept by hand stays');
  await V.remove(L2[0].id);
  assert.equal((await V.list('Temple')).length, KEEP_AUTO);
  assert.equal((await V.list('Carrier')).length, 1);
});
