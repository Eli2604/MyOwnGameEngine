// WP-RIGLAYOUT2 (FEAT-446 stage 2, the user's Rig check 2026-12-30): the right pane's close-ups by region (rig/closeUp.js,
// rigLayout.json closeUp): a region frames the camera on it and shows only its settings of Looks, Gear & loadout, Body,
// Skeleton & IK and Tuning; Whole and the tabs as before (nothing lost); a person's only; the face test's near plane.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { installFakeDom } from './fakeDom.js';
import {
  CLOSE_UP, CLOSE_UP_REGIONS, CLOSE_UP_IDS, CLOSE_UP_SECTIONS, closeUpOffered, closeUpRegion, nameClass, regionShowsName, keyRegions, keySelector, closeUpCss, filterNames, closeUpFrame,
} from '../src/rig/closeUp.js';
import { RIG_SECTIONS, OWN_SECTIONS, rigLayoutOf } from '../src/rig/rigWorkbench.js';
import { wearsOf } from '../src/rig/rigReferences.js';
import { normalizeAgent } from '../src/ai/agents.js';

const memStorage = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
};
const byAttr = (root, k, v) => root.querySelectorAll('*').find((n) => n.getAttribute(k) === v) ?? null;
const allAttr = (root, k) => root.querySelectorAll('*').filter((n) => n.getAttribute(k) != null);

test('the rules: Whole and five regions; the sections they hold are the workbench’s and the agent’s; a person’s and an animal’s', () => {
  assert.deepEqual(CLOSE_UP_IDS, ['all', 'face', 'head', 'body', 'hands', 'feet']);
  const ids = new Set([...RIG_SECTIONS, ...OWN_SECTIONS].map((s) => s.id));
  for (const s of CLOSE_UP_SECTIONS) assert.ok(ids.has(s), `${s}: a section`);
  for (const s of ['looks', 'gear', 'skeleton', 'body', 'tuning']) assert.ok(CLOSE_UP_SECTIONS.includes(s), s);
  assert.equal(closeUpOffered(rigLayoutOf('human').id), true);
  for (const k of ['car', 'dragon', 'plant', 'parts']) assert.equal(closeUpOffered(rigLayoutOf(k).id), false, k);
  // (WP-ANIMALTOOLS, FEAT-466: an animal's own close-ups, test/animalTools.test.js)
  for (const k of ['dog', 'animal']) assert.equal(closeUpOffered(rigLayoutOf(k).id), true, k);
  assert.equal(closeUpRegion('nope').id, 'all');
  for (const R of CLOSE_UP_REGIONS) {
    if (R.id === 'all') continue;
    assert.ok(R.at?.length && R.half > 0 && R.halfW > 0, `${R.id}: where and how much it frames`);
    assert.ok(R.classes?.length, `${R.id}: its classes`);
  }
});

test('every part a rule names shows somewhere; each region has parts of Looks and Gear; nothing unknown', () => {
  for (const [k, rs] of Object.entries(CLOSE_UP.keys)) {
    assert.ok(rs.length, `${k}: shown in at least one region`);
    for (const r of rs) assert.ok(CLOSE_UP_IDS.includes(r) && r !== 'all', `${k}: ${r} a region`);
    assert.ok(keySelector(k), `${k}: a selector`);
  }
  for (const R of CLOSE_UP_REGIONS.filter((r) => r.id !== 'all')) {
    const keys = Object.entries(CLOSE_UP.keys).filter(([, rs]) => rs.includes(R.id)).map(([k]) => k);
    assert.ok(keys.some((k) => k.startsWith('kit:')), `${R.id}: some gear`);
  }
  // (what the user named: jewellery, footwear, head and face gear in the close-ups)
  assert.deepEqual(keyRegions('kit:feet'), ['feet']);
  assert.ok(keyRegions('kit:head').includes('head') && keyRegions('kit:head').includes('face'));
  assert.ok(['face', 'hands'].every((r) => keyRegions('kit:jewellery').includes(r)));
  assert.equal(keyRegions('kit:nothing'), null, 'a part no rule names: every region');
});

test('names sorted into classes: bones, points, digits, muscles and the human rig’s tuning groups', () => {
  const want = {
    handR: 'hands', thumbL: 'hands', indexR: 'hands', wristL: 'hands', digitSkin: 'hands', weapon: 'hands',
    footL: 'feet', toesR: 'feet', gait: 'feet',
    eyes: 'face', face: 'face', lash: 'face', cheek: 'face', look: 'face',
    head: 'head', neck: 'head', skull: 'head', ears: 'head', anatNeck: 'head',
    chest: 'body', hips: 'body', thighL: 'body', bicepsR: 'body', forearmL: 'body', cloth: 'body', idle: 'body',
  };
  for (const [n, c] of Object.entries(want)) assert.equal(nameClass(n), c, n);
  assert.ok(regionShowsName('head', 'eyes'), 'the head shows the face’s too');
  assert.ok(!regionShowsName('face', 'neck'));
  assert.ok(regionShowsName('all', 'anything'));
});

test('the CSS: in a region, the parts not in it hidden; in Whole nothing', () => {
  const css = closeUpCss('.X');
  assert.match(css, /\.X\[data-closeup-region="face"\] \[data-kit-group="feet"\]/, 'footwear hidden in the face');
  assert.doesNotMatch(css, /\.X\[data-closeup-region="feet"\] \[data-kit-group="feet"\]/, 'not in the feet');
  assert.doesNotMatch(css, /data-closeup-region="all"/);
  assert.match(css, /\.X\[data-closeup-region="body"\] \.handsSec/, 'the hands’ block hidden in the body');
});

test('filterNames: Skeleton & IK’s and Tuning’s rows by their names’ class', () => {
  installFakeDom();
  const root = document.createElement('div');
  const row = (a, v) => {
    const d = document.createElement('div');
    d.setAttribute(a, v);
    root.append(d);
    return d;
  };
  const hand = row('data-bone', 'handR'), chest = row('data-bone', 'chest'), dig = row('data-tuning', 'digitSkin.k'), gait = row('data-tuning-group', 'gait'), opp = row('data-oppose', 'grip');
  assert.equal(filterNames(root, 'hands'), 2);
  assert.equal(hand.style.display, undefined);
  assert.equal(chest.style.display, 'none');
  assert.equal(dig.style.display, undefined);
  assert.equal(gait.style.display, 'none');
  assert.equal(opp.style.display, undefined, 'a hand pose: the hands’');
  assert.equal(filterNames(root, 'all'), 0);
});

test('closeUpFrame: before the region’s middle, far enough to show it, the near plane brought in', () => {
  const F = closeUpFrame([[0.3, 1.0, 0.2], [-0.3, 1.0, 0.2]], [0, 0, 1], { fov: 36, aspect: 1.5, half: 0.22, halfW: 0.3, spread: 0.6 });
  assert.deepEqual(F.target.map((v) => +v.toFixed(3)), [0, 1, 0.2]);
  assert.ok(F.position[2] > F.target[2] && Math.abs(F.position[0]) < 1e-9, 'in front of him');
  const tanH = Math.tan((36 * Math.PI) / 360);
  assert.ok(F.dist * tanH >= 0.22 - 1e-9 && F.dist * tanH * 1.5 >= 0.3 + 0.6 * 0.3 - 1e-9, 'both hands in view');
  assert.ok(F.near <= CLOSE_UP.nearDefault && F.near > 0);
  const P = closeUpFrame([[0, 1, 0]], [0, 0, 1], { half: 0.2, halfW: 0.2, pitch: 30 });
  assert.ok(P.position[1] > P.target[1], 'pitched: from above');
  assert.equal(closeUpFrame([], [0, 0, 1]), null);
});

test('his wears rows carry their place (wear:<slot>), each one the rules sort', () => {
  const A = normalizeAgent({ name: 'T', kind: 'human', kit: { gear: { head: 'cap', feet: 'boots', armour: ['mail'], acc: ['belt'] } }, looks: { garment: 'pirate', tattoos: true } });
  const W = wearsOf(A);
  assert.equal(W[0].slot, 'deployed');
  for (const w of W) assert.ok(keyRegions('wear:' + w.slot), `${w.label}: ${w.slot}`);
});

function mountPerson(extra = {}) {
  installFakeDom();
  const dock = document.createElement('div'), left = document.createElement('div'), subnav = document.createElement('div');
  document.body.append(dock, left, subnav);
  const calls = { close: [], own: [] };
  // (the agent's own panes as the stage hands them: Looks with a head row and a wears row, Gear with kit groups, Body with its hands)
  const pane = (sec) => {
    const box = document.createElement('div');
    if (sec === 'gear') for (const g of ['weapons', 'head', 'feet', 'jewellery']) {
      const d = document.createElement('details');
      d.dataset.kitGroup = g;
      box.append(d);
    }
    if (sec === 'looks') {
      const r = document.createElement('div');
      r.dataset.head = 'hair';
      box.append(r);
    }
    if (sec === 'body') {
      const b = document.createElement('div');
      b.className = 'bodySec';
      const h = document.createElement('div');
      h.className = 'handsSec';
      box.append(b, h);
    }
    return box;
  };
  return import('../src/rig/rigWorkbenchPanel.js').then(({ mountRigWorkbenchPanel }) => {
    const Q = mountRigWorkbenchPanel({
      dock, left, subnav, storage: memStorage(), itemId: 'human', kindOf: () => 'human',
      extraSections: () => OWN_SECTIONS.filter((s) => ['agent', 'looks', 'body', 'skills', 'gear'].includes(s.id)),
      ownPane: (sec, it, opt) => (calls.own.push([sec, !!opt?.keep]), ['looks', 'gear', 'body'].includes(sec) ? pane(sec) : null),
      onCloseUp: (r) => (calls.close.push(r), ''),
      ...extra,
    });
    Q.setItem('human', 'human');
    return { P: Q, dock, calls };
  });
}

test('the panel: 🔍 Close-up on a person; a region framed by the stage and its sections stacked and filtered; a tab: whole again', async () => {
  const { P, calls } = await mountPerson();
  const row = byAttr(P.panel, 'data-id', 'wbCloseUp');
  assert.ok(row, 'the close-up row');
  assert.deepEqual(allAttr(row, 'data-closeup-pick').map((n) => n.getAttribute('data-closeup-pick')), CLOSE_UP_IDS);
  assert.ok(byAttr(row, 'data-id', CLOSE_UP.anatomySpot), 'a spot kept for the anatomy view’s switch (WP-ANATOMY2)');
  byAttr(row, 'data-closeup-pick', 'feet').click();
  assert.equal(P.closeUp, 'feet');
  assert.deepEqual(calls.close, ['feet'], 'the stage frames it');
  const body = byAttr(P.panel, 'data-id', 'wbCloseUpBody');
  assert.equal(body.getAttribute('data-closeup-region'), 'feet');
  const heads = allAttr(body, 'data-closeup-section').map((n) => n.getAttribute('data-closeup-section'));
  for (const s of ['looks', 'gear', 'skeleton', 'body', 'tuning']) assert.ok(heads.includes(s), `${s} in the close-up`);
  // (the region's kit groups unfolded; the others left to the CSS)
  const feet = body.querySelectorAll('details').find((d) => d.dataset.kitGroup === 'feet');
  assert.equal(feet.open, true, 'the footwear unfolded');
  // (the agent's panes taken together: the first as a section's, the rest kept beside it)
  assert.ok(calls.own.some(([s, keep]) => s === 'gear' && keep));
  // (a tab: that section whole again)
  byAttr(P.panel, 'data-section', 'agent').click();
  assert.equal(P.closeUp, 'all');
  assert.equal(byAttr(P.panel, 'data-id', 'wbCloseUpBody'), null);
  // (Whole: the camera back)
  P.setCloseUp('hands');
  P.setCloseUp('all');
  assert.deepEqual(calls.close.slice(-2), ['hands', 'all']);
});

test('the panel: no close-ups for a car; a section no close-up holds opened from the stage leaves the close-up', async () => {
  const { P, calls } = await mountPerson();
  P.setCloseUp('face');
  P.openSection('skills', { quiet: true });
  assert.equal(P.closeUp, 'all');
  P.setCloseUp('face');
  P.setItem('car', 'car');
  assert.equal(byAttr(P.panel, 'data-id', 'wbCloseUp'), null, 'a car: no row');
  assert.equal(P.closeUp, 'all');
  assert.equal(calls.close.at(-1), 'all', 'the camera put back');
  assert.equal(P.setCloseUp('hands'), 'all', 'refused for a car');
});

test('the face test’s near plane brought in while framed and put back; the stage frames close-ups; the docs say where', () => {
  const ft = fs.readFileSync(new URL('../src/rig/faceTest.js', import.meta.url), 'utf8');
  assert.match(ft, /near: camera\.near/);
  assert.match(ft, /camera\.near = state\.framed\.near/);
  const st = fs.readFileSync(new URL('../src/rig/stage.js', import.meta.url), 'utf8');
  assert.match(st, /onCloseUp: \(region\) => frameCloseUp\(region\)/);
  assert.match(st, /qs\.get\('closeUp'\)/, '?closeUp= opens one');
  const md = fs.readFileSync(new URL('../docs/engine/editor/rig.md', import.meta.url), 'utf8');
  assert.match(md, /Close-up/);
  assert.match(md, /rig\/closeUp\.js/);
});

// WP-RIGCLOSE (FEAT-446 stage 3, the lead's shots): the outlines (boxes, bones, IK handles, hit areas) hidden in a close-up,
// ✏ Outlines in the row and the hit and skeleton sections bring them back; Whole as before.
test('the outlines: hidden in a region, back by the row\'s button, a hit or skeleton section, an edit; Whole always', async () => {
  const { CLOSE_UP_OUTLINES, closeUpOutlines, outlinesBackFor } = await import('../src/rig/closeUp.js');
  for (const r of ['face', 'head', 'hands', 'feet', 'body']) assert.ok(CLOSE_UP_OUTLINES.hideIn.includes(r), r);
  assert.equal(closeUpOutlines('all'), true, 'Whole: as View › Overlays says');
  assert.equal(closeUpOutlines('face'), false);
  assert.equal(closeUpOutlines('face', { on: true }), true, 'the button');
  for (const s of ['hitZones', 'hit', 'skeleton']) assert.ok(outlinesBackFor(s) && closeUpOutlines('hands', { section: s }), s);
  assert.equal(closeUpOutlines('feet', { section: 'looks' }), false);
  assert.equal(closeUpOutlines('body', { editing: true }), true);
  const seen = [];
  const { P } = await mountPerson({ onOutlines: (v) => seen.push(v) });
  assert.equal(seen.at(-1), true, 'Whole: shown');
  P.setCloseUp('face');
  assert.equal(seen.at(-1), false, 'the face close-up: hidden');
  const btn = byAttr(P.panel, 'data-id', 'wbOutlines');
  assert.ok(btn, 'the row\'s ✏ Outlines');
  btn.click();
  assert.equal(seen.at(-1), true, 'pressed: back');
  byAttr(P.panel, 'data-id', 'wbOutlines').click();
  assert.equal(seen.at(-1), false, 'pressed again: hidden');
  P.openSection('skeleton', { quiet: true });
  assert.equal(P.closeUp, 'face', 'Skeleton & IK is in the close-up');
  assert.equal(seen.at(-1), true, 'Skeleton & IK opened: back');
  P.setCloseUp('hands');
  assert.equal(seen.at(-1), false, 'another region: hidden again');
  P.outlinesForEdit();
  assert.equal(seen.at(-1), true, 'a skeleton row edited: back');
  P.setCloseUp('all');
  assert.equal(seen.at(-1), true);
  assert.equal(byAttr(P.panel, 'data-id', 'wbOutlines'), null, 'no button in Whole');
  const st = fs.readFileSync(new URL('../src/rig/stage.js', import.meta.url), 'utf8');
  // (WP-RIGCLOSEUP: Damage on click brings them back; a creature's close-up framed by the stage keeps them hidden)
  assert.match(st, /onOutlines: \(shown\) => setCloseQuiet\(\(!shown && !fireMode\) \|\| creatureQuiet\(\)\)/, 'the stage hides them');
  assert.match(st, /boxes: false, ik: false, bones: false, zones: false/);
  assert.match(st, /\(zonesBySection \|\| zonesByHand\) && !closeQuiet/, 'the hit areas too');
});
