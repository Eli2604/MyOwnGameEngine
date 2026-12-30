// FEAT-274 WP-BLANKBODY (the user's answer 359, 2026-12-30): "instead of starting from the soldier, have a 'blank' body,
// neck,.. so entire human to start from for pirate, soldier,... so this issue should never be the case" (the soldier's
// sheathed knife at the pirate's hip, WP-KITFIX2). One blank whole person (src/files/rules/blankPerson.json, the library
// agent public/examples/agents/blank-person.agent.json); every person built from him plus his own clothes, gear and looks,
// the soldier one of them (his kit's base: ai/loadout.js KIT_BASES); the figure draws the soldier's own pieces only on a
// soldier (operator/rig.js setLoadout, setOutfit, holdKnife).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import RULES from '../src/files/rules/blankPerson.json' with { type: 'json' };
import { fullKit, BASE_KIT, BLANK_KIT, KIT_BASES, KIT_FIELDS, PRIMARY } from '../src/ai/loadout.js';
import { BLANK_PERSON, blankPerson, newAgent, normalizeAgent, AGENT_PRESETS, templatesFor, outfitFor } from '../src/ai/agents.js';
import { ARCHETYPES, archetypeKit } from '../src/ai/archetypes.js';
import { exampleAgent } from '../src/ai/kitAgents.js';
import { dressFor } from '../src/people/kit/outfits.js';
import { OperatorFigure } from '../src/operator/rig.js';
import { assets } from './opAssets.js';

const AGENTS_DIR = new URL('../public/examples/agents/', import.meta.url);
const read = (f) => JSON.parse(readFileSync(new URL(f, AGENTS_DIR), 'utf8'));
const SOLDIERS = ['foot-soldier', 'guard', 'medic', 'officer', 'rifleman', 'sniper'];

/** Whether it is drawn: shown, and everything it hangs from too, up to his figure's group. */
function shown(o, fig) {
  if (!o?.parent) return false;
  for (let q = o; q && q !== fig.group; q = q.parent) if (!q.visible) return false;
  return true;
}
/** The soldier's own pieces of the figure (blankPerson.json parts) and his kit's belt pieces (setLoadout) drawn on him now. */
function soldierGear(fig) {
  const P = { rifle: fig.parts.rifle, mag: fig.parts.mag, sling: fig.sling, helmet: fig.parts.helmet, pack: fig.parts.pack, carrier: fig.parts.carrier, secondary: fig.parts.secondary, knife: fig.parts.knife, sheath: fig.sheath, flashBelt: fig.flashBelt, torchBelt: fig.torchBelt, mic: fig.parts.mic };
  const out = RULES.parts.filter((k) => shown(P[k], fig));
  for (const [k, p] of Object.entries(fig.loParts ?? {})) {
    if (k.startsWith('own')) continue; // his own kit (the pirate's holster, a knight's dagger: WP-REBASE), not the soldier's
    let on = false;
    for (const m of [p].flat()) m.traverse?.((o) => o.isMesh && shown(o, fig) && (on = true));
    if (on) out.push(k);
  }
  return out;
}
/** A figure dressed as an agent is in the Rig and the world: his kit (his archetype's under his own), then his outfit. */
function figureOf(a, outfit = null) {
  const A = normalizeAgent(a);
  const kit = fullKit(A.role, { ...archetypeKit(A.archetype), ...(A.kit ?? {}) });
  const lo = PRIMARY[kit.primary]?.rig ?? 'rifle';
  const fig = new OperatorFigure(assets(), { zones: false, loadout: lo === 'torch' || lo === 'unarmed' ? lo : 'rifle' });
  fig.autoDetail = false;
  // (his garments' drape is not what is looked at here: left out, the cloth drapes in node on this thread)
  fig.wearOutfitCloth = () => {};
  fig.setLoadout(kit);
  fig.setOutfit(outfit ?? outfitFor(ARCHETYPES[A.archetype]?.outfit ?? null, A.looks));
  fig.update(1 / 30);
  return { fig, kit };
}

test('the blank person is data: a library agent, his kit nothing at all, his body and face the defaults', () => {
  assert.equal(RULES.agent, 'blank-person');
  const idx = read('index.json');
  const E = idx.items.find((it) => it.id === RULES.agent);
  assert.ok(E && E.preset && E.category === 'Humans', 'a preset of the humans in the agents\' index');
  assert.equal(E.file, 'agents/blank-person.agent.json');
  assert.ok(BLANK_PERSON, 'read as ai/agents.js BLANK_PERSON');
  assert.equal(BLANK_PERSON.kind, 'human');
  assert.deepEqual(BLANK_PERSON.kit, { base: 'person' }, 'his kit: the blank person\'s, nothing more');
  assert.equal(BLANK_PERSON.body, null, 'the body\'s defaults');
  assert.equal(BLANK_PERSON.sculpt, null, 'no sculpt (the soldier\'s nor anyone\'s)');
  assert.equal(BLANK_PERSON.looks.face, undefined, 'the face\'s defaults');
  assert.equal(BLANK_PERSON.looks.jewellery, undefined);
  assert.equal(BLANK_PERSON.props, undefined, 'nothing carried');
  assert.deepEqual(normalizeAgent(BLANK_PERSON), BLANK_PERSON, 'his file sound');
  // (the kits' bases: every field of a kit, the blank's nothing)
  for (const [k, B] of Object.entries(KIT_BASES)) for (const f of Object.keys(B)) assert.ok(f in KIT_FIELDS, `${k}: ${f} a kit field`);
  const K = fullKit(BLANK_PERSON.role, BLANK_PERSON.kit);
  for (const [f, v] of Object.entries({ primary: 'none', sidearm: 'none', armour: 'none', helmet: false, pack: 'none', radio: 'none', medkit: 'none', water: 0, knife: false, torch: false, frag: 0, smoke: 0, flash: 0, nvg: false, rope: false })) assert.equal(K[f], v, `blank: ${f}`);
  assert.deepEqual(K.gear, { headset: false, scarf: false, face: 'none' }, 'no soldier\'s headset, shemagh or sunglasses');
  assert.equal(BLANK_KIT.base, 'person');
});

test('the blank person has no gear meshes on his figure', () => {
  const { fig } = figureOf(BLANK_PERSON);
  assert.deepEqual(soldierGear(fig), [], 'nothing of the soldier\'s on him');
  assert.equal(fig.kitBase, 'person');
  assert.ok(!(fig.kitGear?.parts ?? []).length, 'no kit objects either');
});

test('the pirate, the villager, the gentleman and the seaman wear no soldier\'s gear: no knife, sheath, holster, helmet or webbing', () => {
  // the pirate: his agent (built from the blank person), as the Rig and the world dress him
  const pirate = exampleAgent('pirate');
  assert.equal(pirate.kit.base, 'person', 'the pirate built from the blank person');
  const P = figureOf(pirate);
  assert.deepEqual(soldierGear(P.fig), [], 'the pirate');
  assert.equal(P.kit.medkit, 'none', 'no soldier\'s IFAK in his kit');
  assert.equal(P.kit.water, 0, 'no soldier\'s canteen');
  // (and as the faces page dresses him: by his outfit's id, over the soldier's kit that a bare figure is made with)
  for (const id of ['pirate', 'period', 'gentleman', 'seaman']) {
    const fig = new OperatorFigure(assets(), { zones: false, loadout: 'unarmed' });
    fig.wearOutfitCloth = () => {};
    fig.setOutfit(dressFor(id, 7));
    fig.update(1 / 30);
    assert.deepEqual(soldierGear(fig), [], `${id} (by its outfit)`);
    // a soldier's kit put on again under it (WP-KITFIX2: the knife had come back by the kit's flag): his belt's none at once
    fig.setLoadout(fullKit('rifleman', { primary: 'none', sidearm: 'pistol' }));
    fig.update(1 / 30);
    for (const k of ['knife', 'sheath', 'flashBelt', 'torchBelt']) assert.ok(!soldierGear(fig).includes(k), `${id}: no ${k} with a soldier's kit under it`);
    // (and the outfit put on over it again, as the Rig and the world do after a kit: nothing of the soldier's)
    fig.setOutfit(dressFor(id, 7));
    fig.update(1 / 30);
    assert.deepEqual(soldierGear(fig), [], `${id}: over a soldier's kit`);
    // the same outfit over a kit built from the blank person
    fig.setLoadout({ base: 'person', sidearm: 'pistol', knife: true });
    fig.setOutfit(dressFor(id, 7));
    fig.update(1 / 30);
    assert.deepEqual(soldierGear(fig), [], `${id}: over the blank person's kit`);
  }
});

test('every library human that is no soldier starts from the blank person, and wears none of the soldier\'s belt', () => {
  let n = 0;
  for (const f of readdirSync(AGENTS_DIR).filter((f) => f.endsWith('.agent.json'))) {
    const id = f.replace('.agent.json', '');
    const a = read(f).agents[0];
    if (a.kind !== 'human') continue;
    if (SOLDIERS.includes(id)) {
      assert.equal(a.kit?.base, 'soldier', `${id}: a soldier (his kit the soldier's, by name since WP-REBASE stage 3)`);
      continue;
    }
    assert.equal(a.kit?.base, 'person', `${id}: built from the blank person`);
    const { fig, kit } = figureOf(a);
    const G = soldierGear(fig);
    for (const k of ['knife', 'sheath', 'holster', 'flashBelt', 'torchBelt']) assert.ok(!G.includes(k), `${id}: no soldier's ${k} (${G.join(', ')})`);
    // (an IFAK or a canteen only where his own kit names it: Lena's water, not a rifleman's left in)
    if (a.kit.medkit !== 'ifak') assert.ok(!G.includes('ifak'), `${id}: no IFAK`);
    if (!(a.kit.water > 0)) assert.ok(!G.includes('canteen'), `${id}: no canteen`);
    if (!a.kit.radio || a.kit.radio === 'none') assert.ok(!G.includes('mic'), `${id}: no headset mic`);
    if (!kit.helmet) assert.ok(!G.includes('helmet'), `${id}: no helmet`);
    if (kit.armour === 'none') assert.ok(!G.includes('carrier'), `${id}: no plate carrier`);
    n++;
  }
  assert.ok(n >= 25, `the humans built from the blank person (${n})`);
});

test('the soldier still has his: helmet, plate carrier, pack, the knife in its sheath, the flash-bang and the torch on his belt', () => {
  const { fig, kit } = figureOf(exampleAgent('foot-soldier'));
  assert.equal(fig.kitBase, 'soldier');
  assert.equal(kit.base, undefined, 'a soldier\'s kit names no base (as every old file\'s)');
  const G = soldierGear(fig);
  for (const k of ['rifle', 'helmet', 'carrier', 'pack', 'knife', 'sheath', 'flashBelt', 'torchBelt', 'ifak', 'canteen']) assert.ok(G.includes(k), `the foot soldier's ${k} (${G.join(', ')})`);
  // (a pistol in its holster on a soldier)
  fig.setLoadout({ ...kit, sidearm: 'pistol' });
  assert.ok(soldierGear(fig).includes('holster'), 'his pistol\'s holster');
  // the knife drawn and sheathed again: back in its sheath, drawn
  fig.holdKnife(true);
  fig.holdKnife(false);
  assert.ok(shown(fig.parts.knife, fig) && shown(fig.sheath, fig), 'sheathed again, shown');
});

test('a new agent starts blank: the editors\' new person is the blank person', () => {
  const lib = [];
  const a = newAgent(lib, { name: 'Anna', kind: 'human' });
  assert.equal(a.name, 'Anna');
  assert.deepEqual(a.kit, { base: 'person' }, 'his kit the blank person\'s');
  assert.deepEqual(a.looks.cloth, BLANK_PERSON.looks.cloth, 'his base layer');
  assert.deepEqual(a.skills, BLANK_PERSON.skills);
  assert.deepEqual(soldierGear(figureOf(a).fig), [], 'nothing of the soldier\'s on him');
  assert.deepEqual(templatesFor(lib, 'human')[0], ['', 'Blank'], 'blank first: the blank person');
  assert.ok(!templatesFor(lib, 'human').some(([k]) => k === `p:${BLANK_PERSON.name}`), 'not offered twice');
  assert.equal(blankPerson({ name: 'Bo' }).name, 'Bo');
  // (a dog, an animal, a vehicle: as before)
  assert.equal(newAgent(lib, { name: 'Rex', kind: 'dog' }).kind, 'dog');
  // the agent panel's new agent starts from the blank (rig/agentPanel.js openNewAgent)
  const src = readFileSync(new URL('../src/rig/agentPanel.js', import.meta.url), 'utf8');
  assert.match(src, /const S = \{ name: '', kind: 'human', from: '' \}/);
  assert.ok(AGENT_PRESETS.includes(BLANK_PERSON), 'a preset: seeded into the library');
});

test('old agent files load: a kit that names no base is the soldier\'s, as it was (by name since WP-REBASE stage 3)', () => {
  // (an old saved agent: no base, his kit's fields left out a rifleman's; read as the soldier he is, once: ai/oldKits.js)
  const old = normalizeAgent({ name: 'Old rifleman', kind: 'human', kit: { primary: 'rifle' } });
  assert.deepEqual(old.kit, { base: 'soldier', primary: 'rifle', v: 1 });
  const K = fullKit(old.role, old.kit);
  assert.equal(K.base, undefined);
  for (const [f, v] of Object.entries(BASE_KIT)) if (f !== 'attach') assert.deepEqual(K[f], v, `old: ${f} the soldier's`);
  assert.deepEqual(fullKit('rifleman', {}), fullKit('rifleman', { base: 'soldier' }), 'the soldier\'s base by name the same');
  // (an old pirate's file, before he was built from the blank person: the blank person with his own kit, no soldier's
  // IFAK: WP-REBASE stage 3, test/rebase3.test.js)
  const was = JSON.parse(JSON.stringify(exampleAgent('pirate')));
  delete was.kit.base;
  const O = normalizeAgent(was);
  assert.equal(O.kit.base, 'person');
  assert.equal(fullKit(O.role, O.kit).medkit, 'none', 'no soldier\'s IFAK');
  // every agent of the library reads as itself
  for (const f of readdirSync(AGENTS_DIR).filter((f) => f.endsWith('.agent.json'))) for (const a of read(f).agents) assert.deepEqual(normalizeAgent(a), a, f);
  // (an unknown base: the soldier's)
  assert.equal(fullKit('rifleman', { base: 'nobody' }).helmet, true);
});
