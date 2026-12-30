// FEAT-273: the Rig is about rigging and animation. Its navigation by what rigging is, one layout per kind of item
// (src/files/rules/rigLayout.json); a person's looks shown as references to where they are made (his garments in
// 📦 Objects, chosen in Gear & loadout; his face, hair, beard, skin and age on the head: 😀 Face, ✂ Groom); every
// example agent still loads and looks the same in its data.
import { test } from 'node:test';
import { yearsOf } from '../src/sim/ageYears.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { installFakeDom } from './fakeDom.js';
import { normalizeAgent, outfitFor, LOOKS } from '../src/ai/agents.js';
import { ARCHETYPES } from '../src/ai/archetypes.js';
import { RIG_NAV, RIG_SECTIONS, OWN_SECTIONS, rigNav, rigNavIds, rigLayoutOf, sectionApplies, sectionPlace, leftSections, subnavSections } from '../src/rig/rigWorkbench.js';
import { wearsOf, headOf, oldLooksOff } from '../src/rig/rigReferences.js';

const doc = installFakeDom();
const { mountAgentPanel } = await import('../src/rig/agentPanel.js');
const { faceTab } = await import('../src/rig/facePanel.js');
const { humanBases } = await import('../src/rig/groomPanel.js');

const DIR = new URL('../public/examples/agents/', import.meta.url);
const AGENTS = fs.readdirSync(DIR).filter((n) => n.endsWith('.agent.json')).flatMap((n) => JSON.parse(fs.readFileSync(new URL(n, DIR), 'utf8')).agents.map((a) => [n, a]));
const byName = (n) => AGENTS.find(([f]) => f === `${n}.agent.json`)[1];

test('FEAT-273: the navigation: every section in one group, in the order of what rigging is; each kind its own layout', () => {
  const all = [...RIG_SECTIONS, ...OWN_SECTIONS];
  const placed = RIG_NAV.groups.flatMap((g) => g.sections);
  // (FEAT-381: a section is in a right-pane group, or the left pane's, the sub navigation's or the top bar's View menu's)
  for (const s of all) assert.ok(placed.includes(s.id) || sectionPlace(s.id) !== 'right', `${s.id} in a group or a place of its own`);
  for (const s of all) assert.ok(!(placed.includes(s.id) && sectionPlace(s.id) !== 'right'), `${s.id} in one place only`);
  assert.deepEqual(RIG_NAV.groups.map((g) => g.id), ['item', 'skeleton', 'made'], 'FEAT-381: the right pane: the item, skeleton & IK, wears & looks');
  // (WP-RIGLAYOUT: the events a pane of the sub navigation's)
  assert.deepEqual(['animations', 'events', 'hitZones', 'io', 'hit', 'physics', 'view', 'tuning'].map(sectionPlace), ['left', 'pane', 'left', 'subnav', 'subnav', 'subnav', 'menu', 'right']);
  assert.deepEqual(leftSections('plant').map((s) => s.id), ['animations'], 'a plant: no hit zones');
  assert.deepEqual(subnavSections('tank').map((s) => s.id), ['io', 'hit', 'physics']);
  assert.ok(!rigNav('human', all).some((g) => g.id === 'other'), 'nothing left over');
  // (a person: no layout table, no munitions of his own; an animal the same; a creature fires (the phoenix); a vehicle all; a plant no bones and no hits)
  assert.equal(rigLayoutOf('human').id, 'person');
  assert.equal(rigLayoutOf('squad').id, 'person');
  assert.equal(rigLayoutOf('dog').id, 'animal');
  assert.equal(rigLayoutOf('dragon').id, 'creature');
  assert.equal(rigLayoutOf('tank').id, 'vehicle');
  assert.equal(rigLayoutOf('parts').id, 'machine');
  assert.equal(rigLayoutOf('something-new').id, RIG_NAV.default);
  for (const k of ['human', 'dog', 'animal']) for (const s of ['layout', 'munitions']) assert.ok(!rigNavIds(k).includes(s), `${k}: no ${s}`);
  assert.ok(rigNavIds('phoenix').includes('munitions'));
  for (const s of RIG_SECTIONS) if (sectionPlace(s.id) === 'right') assert.ok(rigNavIds('tank').includes(s.id), `a vehicle: ${s.id}`);
  for (const s of ['skeleton', 'hitZones', 'hit']) assert.equal(sectionApplies(s, 'plant'), false, s);
  // (the groups' labels and the references' texts are the file's)
  assert.deepEqual(rigNav('dragon').map((g) => g.label), ['The item', 'Skeleton & IK']);
  assert.deepEqual(leftSections('dragon').map((s) => s.label), RIG_NAV.left.sections.map((s) => s.label));
});

test('FEAT-273: every example agent loads and looks the same in its data (its older looks kept, still drawn); the Rig shows them where they are made', () => {
  assert.ok(AGENTS.length >= 20);
  for (const [n, a] of AGENTS) {
    const A = normalizeAgent(a);
    if (!a.looks) continue;
    for (const [k, v] of Object.entries(a.looks)) assert.deepEqual(A.looks[k], v, `${n}: looks.${k}`);
    if (A.kind !== 'human') continue;
    // (what he wears drawn as before: his outfit from his looks and what he is deployed as)
    assert.deepEqual(outfitFor(ARCHETYPES[A.archetype ?? 'soldier']?.outfit, A.looks), outfitFor(ARCHETYPES[a.archetype ?? 'soldier']?.outfit, a.looks), n);
    // (his head as set, read where it is made)
    const H = Object.fromEntries(headOf(A).map((r) => [r.key, r.value]));
    // (FEAT-355: his age in years, sim/ageYears.js)
    for (const k of RIG_NAV.looks.head) assert.equal(H[k], k === 'age' && typeof a.looks[k] === 'number' ? yearsOf(a.looks[k]) + ' years' : typeof a.looks[k] === 'number' ? a.looks[k].toFixed(2) : String(a.looks[k] ?? LOOKS[k].value), `${n}: ${k}`);
    // (his older clothing looks shown, not lost; FEAT-273 WP-OLDLOOKS: the clothing colour, chains and rope are garments and kit now)
    const W = wearsOf(A);
    for (const k of ['tattoos']) if (a.looks[k]) assert.ok(W.some((w) => w.old === k), `${n}: ${k}`);
    for (const k of ['outfit', 'outfitAmount', 'chains', 'ropes']) assert.ok(!(k in a.looks) && !(k in A.looks), `${n}: no looks.${k} left`);
  }
  // (the knight's chains his mail, the rifleman's rope a coil: each its library object, listed with his kit)
  const objsOf = (n) => wearsOf(normalizeAgent(byName(n))).map((w) => w.object);
  assert.ok(objsOf('knight').includes('kit/armour/mail'), 'the knight\'s mail');
  assert.ok(objsOf('rifleman').includes('kit/tools/rope'), 'the rifleman\'s rope coil');
  // (the crusader's kit: each piece a 📦 library object that is there)
  const W = wearsOf(normalizeAgent(byName('crusader')));
  const objs = W.filter((w) => w.object).map((w) => w.object);
  assert.ok(objs.includes('kit/headgear/great-helm') && objs.includes('kit/armour/mail') && objs.includes('kit/garments/surcoat-over-plate') && objs.includes('kit/garments/belt'), objs.join(', '));
  for (const id of objs) assert.ok(fs.existsSync(new URL(`../public/library/objects/${id}/entry.json`, import.meta.url)), `${id} in the library`);
  // (taken off: back to its default)
  assert.equal(oldLooksOff({ tattoos: true }, 'tattoos').tattoos, false);
  assert.equal(oldLooksOff({ garment: 'pirate' }, 'garment').garment, 'none');
});

test('FEAT-273: the Rig’s Looks of a person: references with 📦 Open in Objects, 😀 Face…, ✂ Groom…; his older looks taken off; no loose looks fields', () => {
  const mem = new Map();
  const storage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
  const el = doc.createElement('div'), looks = doc.createElement('div'), bodyEl = doc.createElement('div'), skills = doc.createElement('div'), gear = doc.createElement('div');
  doc.body.append(el, looks, bodyEl, skills, gear);
  const calls = { objects: [], face: 0, groom: 0, tabs: [], looks: [] };
  const ui = mountAgentPanel(el, {
    storage, delay: 0, panes: { looks, body: bodyEl, skills, gear },
    applyAgent: () => {},
    setLooks: (L) => calls.looks.push(L),
    openObject: (id) => calls.objects.push(id),
    openFace: () => calls.face++,
    openGroom: () => calls.groom++,
    openTab: (t) => calls.tabs.push(t),
  });
  ui.show(byName('crusader'));
  const opens = looks.querySelectorAll('[data-id="openObject"]');
  assert.ok(opens.length >= 5, 'each piece of his kit with its object');
  opens[0].click();
  assert.equal(calls.objects.length, 1);
  assert.ok(calls.objects[0].startsWith('kit/'));
  looks.querySelector('[data-id="openGear"]').click();
  assert.deepEqual(calls.tabs, ['gear']);
  looks.querySelector('[data-id="openFace"]').click();
  looks.querySelector('[data-id="openGroom"]').click();
  assert.equal(calls.face, 1);
  assert.equal(calls.groom, 1);
  for (const k of Object.keys(LOOKS)) assert.equal(looks.querySelector(`[data-look="${k}"]`), null, k);
  // (a knight with forearm tattoos, from his older looks: shown, and off; FEAT-273 WP-OLDLOOKS: his chains are his mail now)
  const K = byName('knight');
  ui.show({ ...K, looks: { ...K.looks, tattoos: true } });
  assert.equal(looks.querySelector('[data-id="takeOff-chains"]'), null, 'no chains: his mail, listed with his kit');
  const off = looks.querySelector('[data-id="takeOff-tattoos"]');
  assert.ok(off);
  off.click();
  assert.equal(ui.agent().looks.tattoos, false);
  assert.equal(calls.looks.at(-1).tattoos, false, 'off him at once');
  assert.equal(looks.querySelector('[data-id="takeOff-tattoos"]'), null);
  for (const x of [el, looks, bodyEl, skills, gear]) x.remove();
});

test('FEAT-273: his skin and age on the Face tab, his hair colour on the Groom’s style (made on the head)', () => {
  const set = [];
  const L = { skin: 'tan', age: 0.4 };
  const T = faceTab({ stored: () => null, save: () => {}, looks: () => L, setLook: (k, v) => set.push([k, v]) });
  const box = doc.createElement('div');
  T.draw(box);
  const sk = box.querySelector('[data-id="faceSkin"]');
  assert.ok(sk && box.querySelector('[data-id="faceAge"]'));
  assert.equal(sk.value, 'tan');
  sk.value = 'dark';
  sk.dispatch('change');
  assert.deepEqual(set, [['skin', 'dark']]);
  const B = humanBases(() => ({ hairColour: '#112233' }));
  const hc = B.find(([k]) => k === 'hairColour');
  assert.equal(hc[2], 'colour');
  assert.equal(hc[3](), '#112233');
});
