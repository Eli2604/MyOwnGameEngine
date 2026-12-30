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

/* ---------- WP-RIGLAYOUT: the Rig's panes laid out by task (the editor's layout, not a kind's rig-file layout above) ---------- */

// WP-RIGLAYOUT stage 1 (FEAT-446, the user's Rig check 2026-12-30): the Rig's sub navigation opens 📦 Objects, ✏️ Clip,
// 〰 Flow and ⚡ Events as panes of their own (docked or floating, ✕ or Esc closes, kept open between visits); the left
// pane keeps only the animations and the hit zones; his voice is in the Clip pane beside his emotions and the soundtrack
// (saved on him as before); a hit's damage is read out in the right pane; Go limp, Pull the cloth, Pull the skin and
// Apply force are one 🤚 Physics group.
import { installFakeDom } from './fakeDom.js';
import { mountRigWorkbenchPanel } from '../src/rig/rigWorkbenchPanel.js';
import { RIG_NAV, paneSections, sectionPlace, leftSections, PANE_IDS } from '../src/rig/rigWorkbench.js';
import { VOICE_KEYS } from '../src/audio/voice.js';

const doc = installFakeDom();
const { mountAgentPanel } = await import('../src/rig/agentPanel.js');
const { mountClipEditor } = await import('../src/editor/clipEditor.js');
const { TransportClock } = await import('../src/rig/clipTransport.js');
const { newClip } = await import('../src/ai/customAnims.js');

const memStorage = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
};
const all = (root, a) => root.querySelectorAll('*').filter((n) => n.getAttribute(a) != null);
const byAttr = (root, k, v) => root.querySelectorAll('*').find((n) => n.getAttribute(k) === v) ?? null;
const ZONES = [{ id: 'head', name: 'Head', center: [0, 1.7, 0], size: [0.2, 0.25, 0.2], multiplier: 4, hp: 40, effect: 'kill', amount: 1 }];

function mount(extra = {}) {
  const dock = doc.createElement('div'), left = doc.createElement('div'), subnav = doc.createElement('div'), host = doc.createElement('div');
  doc.body.append(dock, left, subnav, host);
  const stage = { clip: doc.createElement('div'), flow: doc.createElement('div'), cloth: doc.createElement('button'), skin: doc.createElement('button'), fire: doc.createElement('button'), last: doc.createElement('p'), sections: [] };
  stage.clip.setAttribute('data-id', 'clipEdit');
  stage.flow.setAttribute('data-id', 'flowEdit');
  stage.cloth.setAttribute('data-id', 'tgPull');
  stage.skin.setAttribute('data-id', 'tgSkinPull');
  stage.fire.setAttribute('data-id', 'tgFire2');
  stage.last.setAttribute('data-id', 'lastHit');
  const P = mountRigWorkbenchPanel({
    dock, left, subnav, paneHost: host, storage: extra.storage ?? memStorage(), itemId: 'human', kindOf: () => 'human',
    zones: () => ZONES,
    onHit: () => null,
    onSection: (s) => stage.sections.push(s),
    paneBody: (id) => (id === 'clip' ? stage.clip : id === 'flow' ? stage.flow : null),
    physicsTools: () => ({ cloth: stage.cloth, skin: stage.skin }),
    hitReadout: () => [stage.fire, stage.last],
    libraryObjects: () => [],
    ...extra,
  });
  P.setItem('human', 'human');
  return { P, dock, left, subnav, host, stage };
}

test('the sub navigation’s panes, from the rules: Objects, Clip, Flow, Events (a person); Objects and Events for another kind', () => {
  assert.deepEqual(PANE_IDS, ['objects', 'clip', 'flow', 'events']);
  assert.deepEqual(paneSections('human').map((s) => s.id), ['objects', 'clip', 'flow', 'events']);
  assert.deepEqual(paneSections('car').map((s) => s.id), ['objects', 'events'], 'the clip editor and the flow are a person’s');
  assert.equal(sectionPlace('events'), 'pane');
  for (const s of RIG_NAV.panes.sections) assert.ok(s.width > 0 && s.label && s.note, `${s.id}: its width, label and note in the rules`);
  for (const k of ['top', 'right', 'cascade', 'maxHeight', 'store']) assert.ok(RIG_NAV.panes[k] != null, `panes.${k}`);
});

test('each sub navigation button opens its pane (again, ✕ or Esc closes it); which are open is kept', () => {
  const storage = memStorage();
  const { P, subnav, host, stage } = mount({ storage });
  const btns = all(subnav, 'data-subpane');
  assert.deepEqual(btns.map((b) => b.getAttribute('data-subpane')), ['objects', 'clip', 'flow', 'events']);
  // (each opens a pane of its own, in the host given, with what belongs in it)
  const want = { objects: 'wbProps', events: 'wbEvents' };
  for (const id of ['objects', 'clip', 'flow', 'events']) {
    byAttr(subnav, 'data-subpane', id).click();
    assert.equal(P.paneOpen(id), true, `${id} open`);
    const pane = P.paneEl(id);
    assert.equal(pane.parentNode, host, `${id}: in the stage`);
    assert.equal(pane.hidden, false);
    if (want[id]) assert.ok(byAttr(pane, 'data-id', want[id]), `${id}: its block`);
  }
  assert.equal(stage.clip.parentNode?.getAttribute('data-subpane-body'), 'clip', 'the clip editor in the Clip pane');
  assert.equal(stage.flow.parentNode?.getAttribute('data-subpane-body'), 'flow', 'the flow in the Flow pane');
  assert.ok(stage.sections.includes('animations'), 'the clip’s panes put the stage on his clips');
  assert.match(byAttr(subnav, 'data-subpane', 'clip').className, /\bon\b/, 'its button lit');
  // (its button again: closed)
  byAttr(subnav, 'data-subpane', 'flow').click();
  assert.equal(P.paneOpen('flow'), false);
  assert.equal(P.paneEl('flow').hidden, true);
  // (its ✕)
  byAttr(P.paneEl('objects'), 'data-subpane-close', 'objects').click();
  assert.equal(P.paneOpen('objects'), false);
  // (Esc: the one used last; not while typing in a field)
  assert.equal(P.subPanes.key({ key: 'Escape', target: { tagName: 'INPUT' } }), false, 'typing: kept');
  P.paneEl('clip').dispatch('pointerdown');
  assert.equal(P.subPanes.key({ key: 'Escape', target: null }), true);
  assert.equal(P.paneOpen('clip'), false, 'the one used last closed');
  assert.equal(P.paneOpen('events'), true);
  // (kept: mounted again on the same storage, the events open again)
  assert.deepEqual(JSON.parse(storage.getItem(RIG_NAV.panes.store)), ['events']);
  const { P: Q } = mount({ storage });
  assert.equal(Q.paneOpen('events'), true);
  assert.equal(Q.paneEl('events').hidden, false, 'shown again');
  assert.ok(byAttr(Q.paneEl('events'), 'data-id', 'wbEvents'));
  // (openSection('events'), the assistant's and the stage's way: the pane)
  P.openSection('events');
  assert.equal(P.paneOpen('events'), true);
});

test('the left pane: the animations and the hit zones only (no objects, events, clip editor or hit read-out)', () => {
  const { P, left } = mount();
  P.openPane('clip');
  P.openPane('objects');
  P.hit('head', 'bullet');
  assert.deepEqual(leftSections('human').map((s) => s.id), ['animations', 'hitZones']);
  assert.deepEqual(all(left, 'data-left').map((n) => n.getAttribute('data-left')), ['animations', 'hitZones']);
  for (const id of ['wbProps', 'wbEvents', 'clipEdit', 'flowEdit', 'wbHitDamage', 'wbHitLast', 'lastHit', 'tgFire2', 'tgPull', 'tgSkinPull', 'wbPhysics'])
    assert.equal(byAttr(left, 'data-id', id), null, `${id}: not in the left pane`);
  assert.ok(byAttr(left, 'data-id', 'wbAnimations') && byAttr(left, 'data-id', 'wbZones'));
});

test('a hit zone’s damage: in the right pane, a section of the selected item', () => {
  const { P, dock, stage } = mount();
  const B = byAttr(P.panel, 'data-id', 'wbHitDamage');
  assert.ok(B, 'the section');
  assert.equal(stage.fire.parentNode, B, 'the stage’s Damage on click there');
  assert.equal(stage.last.parentNode, B, 'and its read-out');
  P.hit('head', 'bullet');
  const last = byAttr(P.panel, 'data-id', 'wbHitLast');
  assert.ok(last, 'what the hit did');
  assert.match(last.textContent, /Head/);
  assert.ok(dock.children.includes(P.panel), 'the right pane');
});

test('🤚 Physics: Go limp, Pull the cloth, Pull the skin and Apply force in one group', () => {
  const { P, stage } = mount();
  const G = byAttr(P.panel, 'data-id', 'wbPhysics');
  assert.ok(G, 'the group');
  assert.match(G.textContent, new RegExp(RIG_NAV.physicsGroup.label));
  assert.deepEqual(all(G, 'data-physics').map((b) => b.getAttribute('data-physics')), ['limp', 'cloth', 'skin', 'force']);
  assert.deepEqual(RIG_NAV.physicsGroup.tools.map((t) => t.id), ['limp', 'cloth', 'skin', 'force']);
  assert.equal(stage.cloth.parentNode, G, 'the stage’s cloth switch');
  assert.equal(stage.skin.parentNode, G, 'the stage’s skin switch');
  assert.ok(byAttr(G, 'data-id', 'wbLimpTop'), 'Go limp');
  byAttr(G, 'data-id', 'wbApplyForce').click();
  assert.equal(P.tool, 'push', 'Apply force: the push tool');
  assert.equal(P.section, 'hit', '⚛ Physics open');
  // (no person: the cloth and the skin shown off)
  const { P: Q } = mount({ physicsTools: () => ({}) });
  const H = byAttr(Q.panel, 'data-id', 'wbPhysics');
  assert.equal(all(H, 'data-physics').length, 4, 'four all the same');
  assert.equal(byAttr(H, 'data-physics', 'cloth').getAttribute('disabled'), '');
});

test('his voice: drawn in the Clip pane’s host (o.panes.voice), saved on him as before; a note and a button in Agent', () => {
  const el = doc.createElement('div'), voice = doc.createElement('div');
  doc.body.append(el, voice);
  let opened = 0;
  const ui = mountAgentPanel(el, { storage: memStorage(), delay: 0, panes: { looks: doc.createElement('div'), body: doc.createElement('div'), skills: doc.createElement('div'), gear: doc.createElement('div'), voice }, openVoice: () => opened++ });
  assert.ok(voice.querySelector('[data-id="agentVoice"]'), 'in the Clip pane’s host');
  assert.equal(el.querySelector('[data-id="agentVoice"]'), null, 'not in Agent');
  assert.match(el.textContent, /Clip pane/);
  el.querySelector('[data-id="agentVoiceOpen"]').click();
  assert.equal(opened, 1, '🎙 Voice… opens the Clip pane');
  const k = VOICE_KEYS[0];
  const i = voice.querySelector(`[data-voice="${k}"]`);
  i.value = String(+i.value + (+i.step || 0.01));
  i.dispatch('input');
  assert.ok(ui.agent().voice && k in ui.agent().voice, 'saved on the agent, A.voice, as before');
});

test('the clip editor’s soundtrack lane under the keys, the voice beside the emotions (o.after)', () => {
  const el = doc.createElement('div');
  doc.body.append(el);
  const c = newClip({ name: 'Wave', group: 'Other', length: 1 });
  const sound = doc.createElement('details'), voice = doc.createElement('details');
  const seen = [];
  const add = globalThis.window.addEventListener;
  globalThis.window.addEventListener = () => {};
  mountClipEditor(el, { get: () => c, clock: new TransportClock(), transport: true, sections: ['keys', 'emotions', 'bones'], after: (s, host) => (seen.push(s), host.append(s === 'keys' ? sound : voice)) });
  globalThis.window.addEventListener = add;
  assert.deepEqual(seen, ['keys', 'emotions']);
  const kids = el.children;
  const iS = kids.indexOf(sound), iV = kids.indexOf(voice);
  assert.ok(iS > 0 && iV > iS, 'the soundtrack after the keys, the voice after the emotions');
  assert.ok(kids.slice(iS + 1, iV).some((n) => /Emotions/.test(n.textContent)), 'the emotions between them');
  assert.ok(iV < kids.length - 1, 'the bones after');
});
