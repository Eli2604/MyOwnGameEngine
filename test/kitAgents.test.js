import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { exampleAgent, KIT_AGENTS } from '../src/ai/kitAgents.js';
import { OUTFIT_IDS, OUTFITS, creatureOutfits } from '../src/people/kit/outfits.js';
import { ANIMAL_CLOTH, ANIMAL_BAGS } from '../src/ai/agentKit.js';
import { normalizeEntry } from '../src/objects/modelLibrary.js';
const portrait = (await import('../src/models/fileModel.js')).fileModel('portrait');

// WP-KITS (FEAT-274): the kits are agents; the scenes' and groups' people dress as their agents; the creatures list the
// outfits they can wear; the baked dressed figures are agents built from scratch

const read = (p) => JSON.parse(readFileSync(new URL(`../public/${p}`, import.meta.url), 'utf8'));
const LIB = 'library/objects/';
const AGENTS = Object.fromEntries(readdirSync(new URL('../public/examples/agents/', import.meta.url)).filter((f) => f.endsWith('.agent.json')).map((f) => read(`examples/agents/${f}`).agents[0]).map((a) => [a.name, a]));
const sitter = (o) => portrait.build({ ...Object.fromEntries(Object.entries(portrait.params).map(([k, v]) => [k, v.value])), ...o }).enemies[0];
const garments = (L) => (L?.cloth?.g ?? []).map((g) => `${g.t}:${g.col}`);

test('the armoury\'s sitters dress as their agents: the same garments, gear and head, none of the soldier\'s gear', () => {
  const S = read('examples/scenes/armoury/armoury.scene.json');
  const P = [];
  const walk = (o) => { if (Array.isArray(o)) o.forEach(walk); else if (o && typeof o === 'object') { if (o.type === 'portrait') P.push(o.params ?? {}); Object.values(o).forEach(walk); } };
  walk(S);
  const named = P.filter((p) => p.agent && p.agent !== 'none');
  assert.ok(named.length >= 12, `the armoury's sitters name agents (${named.length})`);
  for (const p of named) {
    assert.equal(p.kit, undefined, `${p.agent}: no kit named any more`);
    const X = exampleAgent(p.agent);
    assert.ok(X, `${p.agent}: an agent of the examples`);
    const E = sitter(p);
    assert.deepEqual(garments(E.looks), garments(X.looks), `${p.agent}: his own garments`);
    assert.ok(garments(E.looks).length >= 2, `${p.agent}: dressed in garments`);
    assert.deepEqual(E.kit.gear, X.kit.gear, `${p.agent}: his gear`);
    assert.equal(E.looks.hair, X.looks.hair, `${p.agent}: his head`);
    assert.equal(E.kit.gear.headset, false, `${p.agent}: no soldier's headset`);
    assert.equal(E.kit.gear.scarf, false, `${p.agent}: no soldier's scarf`);
    assert.notEqual(E.kit.gear.face ?? 'auto', 'auto', `${p.agent}: no soldier's sunglasses`);
  }
});

test('an old file naming a kit loads: the kit read as the agent it became', () => {
  for (const [kit, id] of Object.entries(KIT_AGENTS)) {
    const E = sitter({ kit });
    const X = exampleAgent(id);
    assert.equal(E.name, X.name, `${kit}: read as ${id}`);
    assert.deepEqual(garments(E.looks), garments(X.looks), `${kit}: his garments`);
  }
  assert.equal(sitter({ kit: 'none' }).name, 'Sitter 1', 'no kit: a sitter');
});

test('every group\'s people dress as their agents (the agents of the examples by name)', () => {
  const D = new URL('../public/examples/groups/', import.meta.url);
  let n = 0;
  for (const f of readdirSync(D).filter((f) => f.endsWith('.group.json'))) {
    const G = read(`examples/groups/${f}`);
    for (const g of G.groups ?? []) for (const m of g.members ?? []) {
      if (!m.agent) continue;
      const d = (G.deps?.agents ?? []).find((a) => a.name === m.agent);
      assert.ok(d, `${f}: ${m.agent} in its deps`);
      const a = AGENTS[m.agent];
      if (!a) continue; // (a ship's crew: its own men, not agents of the examples)
      assert.deepEqual(garments(d.looks), garments(a.looks), `${f}: ${m.agent}'s garments`);
      assert.deepEqual(d.kit ?? null, a.kit ?? null, `${f}: ${m.agent}'s gear`);
      n++;
    }
  }
  assert.ok(n >= 15, `the groups' agents checked (${n})`);
});

test('each creature lists what it can wear: the human every outfit, the animals their animal gear', () => {
  const H = read(`${LIB}creatures/humans/human/entry.json`);
  assert.deepEqual([...H.outfits].sort(), [...OUTFIT_IDS].sort(), 'the human: every outfit');
  assert.deepEqual(creatureOutfits(H).sort(), OUTFIT_IDS.map((id) => OUTFITS[id].id).sort());
  assert.ok(read(`${LIB}index.json`).items.some((x) => x.id === 'creatures/humans/human'), 'the human in the library');
  for (const a of ['dog', 'dog-labrador', 'dog-shepherd', 'horse', 'elephant']) {
    const E = read(`${LIB}creatures/animals/${a}/entry.json`);
    assert.deepEqual(creatureOutfits(E), [], `${a}: no outfits`);
    assert.ok(E.wears.cloth.length && E.wears.cloth.every((k) => ANIMAL_CLOTH[k]), `${a}: its cloth the agent's animal cloth`);
    assert.ok(E.wears.bags.every((k) => ANIMAL_BAGS[k]), `${a}: its bags the agent's`);
  }
  // (the library keeps them when an entry is read and saved)
  const N = normalizeEntry({ ...H, wears: { cloth: ['blanket'] }, agent: 'guard', outfit: { v: 1, id: 'x' } });
  assert.deepEqual(N.outfits, H.outfits);
  assert.deepEqual(N.wears, { cloth: ['blanket'] });
  assert.equal(N.agent, 'guard');
  assert.deepEqual(N.outfit, { v: 1, id: 'x' });
});

test('the baked dressed figures are agents built from scratch: their garments the model\'s colours, their gear', () => {
  const WANT = {
    guard: { garments: ['cargo:#4b5240', 'smock:#4b5240', 'boots:#1c1d1e', 'gloves:#1c1d1e'], primary: 'rifle' },
    pirate: { garments: ['shirt:#e2dccb', 'trousers:#cfc4a2', 'scarf:#a8241a', 'periodCoat:#6e1d18', 'boots:#2a1b11'], primary: 'sabre', head: 'hat' },
    'jet-pilot': { garments: ['cargo:#5d6b4a', 'jacket:#5d6b4a', 'waistcoat:#e6c21a', 'boots:#23262a', 'gloves:#23262a'], sidearm: 'pistol' },
  };
  for (const [id, W] of Object.entries(WANT)) {
    const E = read(`${LIB}creatures/humans/${id}/entry.json`);
    assert.equal(E.agent, id, `${id}: its entry names its agent`);
    const X = exampleAgent(id);
    assert.ok(X, `${id}: an agent of the examples`);
    assert.deepEqual(garments(X.looks), W.garments, `${id}: its garments`);
    if (W.primary) assert.equal(X.kit.primary, W.primary);
    if (W.sidearm) assert.equal(X.kit.sidearm, W.sidearm);
    if (W.head) assert.equal(X.kit.gear.head, W.head);
    assert.ok(X.body, `${id}: his own body`);
  }
});

test('the winter morning\'s driver (FEAT-300): his own hair at every distance, no soldier\'s helmet near or far', async () => {
  const { dressedAs } = await import('../src/ai/archetypes.js');
  const { figureLook, FIG_FLAG } = await import('../src/render/crowdFigures.js');
  const { dressFigure } = await import('../src/render/people.js');
  const { OperatorFigure } = await import('../src/operator/rig.js');
  const { assets } = await import('./opAssets.js');
  const S = read('examples/scenes/winterMorning/winterMorning.scene.json');
  const cars = S.scene.objects.filter((o) => o.type === 'car' && o.params?.crewKind === 'civilian');
  assert.ok(cars.length, 'the scene has its civilian driver');
  for (const v of cars) {
    // (as ai/battle.js manVehicles makes him: a civilian of the blue side, dressed for the cold)
    const k = Math.round(Math.abs(v.x ?? 0) * 7 + Math.abs(v.z ?? 0) * 3);
    const m = { p: [0, 0, 0], side: 'blue', loadout: 'none', armour: false, helmet: false, civilian: true, name: 'car driver', ...dressedAs('winter', k) };
    // far off: the crowd's figure, his hair's colour on his head, its dome no helmet
    const far = figureLook(m);
    const bare = figureLook({ looks: m.looks, outfit: m.outfit, civilian: true });
    assert.deepEqual(far.head, bare.head, 'far: his hair');
    assert.equal(far.flags & (FIG_FLAG.helm | FIG_FLAG.brim | FIG_FLAG.tri | FIG_FLAG.hood), 0, 'far: nothing on his head');
    // near, in his seat (render/cars.js: dressFigure) and on foot (render/enemies.js: his kit, then his outfit)
    const seated = new OperatorFigure(assets(), { zones: false, loadout: 'none' });
    dressFigure(seated, m, { ambient: -5 });
    const walking = new OperatorFigure(assets(), { zones: false, loadout: 'none' });
    walking.setLoadout(m.kit);
    walking.setLooks({ seed: m.name, ...m.looks });
    walking.setOutfit(m.outfit);
    for (const [how, f] of [['seated', seated], ['walking', walking]]) {
      assert.equal(f.parts.helmet?.visible ?? false, false, `${how}: no helmet`);
      assert.ok(!['military', 'greatHelm', 'nasal', 'cap', 'hat', 'hood'].includes(f.kitGear?.G?.head), `${how}: nothing of a kit's on his head`);
      assert.equal(f.looks?.hair ?? m.looks.hair, m.looks.hair, `${how}: his own hair`);
    }
  }
  // (a soldier with his helmet: the helmet far off too)
  assert.ok(figureLook({ kit: { helmet: true, primary: 'rifle' } }).flags & FIG_FLAG.helm, 'a soldier\'s helmet far off');
});
