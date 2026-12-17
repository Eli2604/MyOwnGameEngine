// The kit as real piece objects: gear, garments, helmets and weapons extracted from
// ai/agentKit.js + operator/kitGear.js into src/objects/kit/ (one file per group),
// spread into OBJECT_EXAMPLES so they appear in the 📦 Objects picker.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAT } from '../src/sim/materials.js';
import { ModelStore } from '../src/editor/modelStore.js';
import { saveDesign } from '../src/objects/library.js';
import { OBJECT_EXAMPLES } from '../src/objects/examples.js';
import { KIT_EXAMPLES, KIT_CATEGORY } from '../src/objects/kit/index.js';
import { libraryId } from '../src/objects/libraryIds.js';
import { HAND_WEAPONS, SHIELD_KINDS, HEADGEAR, ARMOUR_LAYERS, OVER, TOOLS } from '../src/ai/agentKit.js';

test('kit examples: every kit object is one recipe with category, kind and a mesh', () => {
  assert.ok(KIT_EXAMPLES.length >= 40, `kit recipes ${KIT_EXAMPLES.length}`);
  const ids = OBJECT_EXAMPLES.map((e) => e.id);
  assert.equal(new Set(ids).size, ids.length, 'no duplicate object ids');
  for (const X of KIT_EXAMPLES) {
    const e = OBJECT_EXAMPLES.find((o) => o.id === X.id);
    assert.ok(e, X.id);
    assert.equal(e.category, KIT_CATEGORY, X.id);
    assert.ok(typeof e.mesh === 'function', X.id);
    assert.ok(e.kind === 'gear' || e.kind === 'garment', `${X.id} kind ${e.kind}`);
  }
});

test('kit extraction covers the code gear: hand weapons, shields, helmets, armour, over-garments, tools', () => {
  const ids = new Set(OBJECT_EXAMPLES.map((e) => e.id));
  // hand weapons (HAND_WEAPONS with kit pieces; arrows/bolts are ammunition, not pieces)
  for (const id of ['kit/weapons/short-sword', 'kit/weapons/longsword', 'kit/weapons/dagger', 'kit/weapons/katana', 'kit/weapons/spear', 'kit/weapons/halberd', 'kit/weapons/hand-axe', 'kit/weapons/mace', 'kit/weapons/bow', 'kit/weapons/rifle', 'kit/weapons/pistol', 'kit/weapons/crossbow', 'kit/weapons/sword-grip']) assert.ok(ids.has(id), id);
  // light pieces: the lantern and torch carry a Light piece
  assert.ok(ids.has('kit/tools/lantern'));
  // shields (every SHIELD_KINDS key except none)
  for (const k of Object.keys(SHIELD_KINDS).filter((k) => k !== 'none')) assert.ok(ids.has(libraryId(`${k}-shield`)) || ids.has(libraryId(k === 'round' ? 'round-shield' : k)), k);
  // helmets (every HEADGEAR key that is a thing; auto/none are not objects)
  assert.ok(ids.has('kit/headgear/military-helmet'));
  assert.ok(ids.has('kit/headgear/great-helm'));
  assert.ok(ids.has('kit/headgear/nasal-helm'));
  assert.ok(ids.has('kit/headgear/cap'));
  assert.ok(ids.has('kit/headgear/hat'));
  assert.ok(ids.has('kit/headgear/hood'));
  // armour layers and over-garments
  for (const k of Object.keys(ARMOUR_LAYERS)) assert.ok(ids.has(libraryId(k)), k);
  for (const k of Object.keys(OVER).filter((k) => k !== 'none')) assert.ok(ids.has(libraryId(k)), k);
  // tools (every TOOLS key)
  for (const k of Object.keys(TOOLS)) assert.ok(ids.has(libraryId(k)), k);
});

test('kit objects save as pieces: names, materials and physics come from their regions', async () => {
  const S = new ModelStore();
  const save = async (id) => {
    const X = OBJECT_EXAMPLES.find((e) => e.id === id);
    assert.ok(X, id);
    const m = X.mesh();
    assert.ok(m.regions?.length >= 2, `${id}: ${m.regions?.length} regions`);
    for (const r of m.regions) {
      assert.ok(r.name, id);
      assert.ok(MAT[r.material] != null, `${id} piece ${r.name}: material ${r.material} is a sim material`);
    }
    const E = await saveDesign(S, m, { name: X.name, tags: X.tags });
    assert.ok(E.pieces?.length >= 2, `${id}: pieces ${E.pieces?.length}`);
    return E;
  };
  // the two that were already extracted keep their exact pieces
  const rifle = await save('kit/weapons/rifle');
  assert.deepEqual(rifle.pieces.map((p) => p.name).sort(), ['Barrel', 'Magazine', 'Stock']);
  const tunic = await save('kit/garments/tunic');
  assert.equal(tunic.pieces.find((p) => p.name === 'Belt').name, 'Belt');
  // one of each group
  const sword = await save('kit/weapons/short-sword');
  assert.ok(sword.pieces.some((p) => p.name === 'Blade' && p.material === 'steel' && p.phys?.role === 'metal part'));
  assert.ok(sword.pieces.some((p) => p.name === 'Grip'));
  const shield = await save('kit/shields/round-shield');
  assert.ok(shield.pieces.some((p) => p.name === 'Shield face'));
  assert.ok(shield.pieces.some((p) => p.name === 'Boss'));
  const helm = await save('kit/headgear/great-helm');
  assert.ok(helm.pieces.some((p) => p.name === 'Helm' && p.phys?.role === 'armour'));
  const mail = await save('kit/armour/mail');
  assert.ok(mail.pieces.some((p) => p.name === 'Mail' && p.material === 'steel'));
  const cloak = await save('kit/garments/cloak');
  assert.ok(cloak.pieces.some((p) => p.name === 'Hood' && p.tags.includes('garment')));
  const lantern = await save('kit/tools/lantern');
  assert.ok(lantern.pieces.some((p) => p.name === 'Light' && p.tags.includes('light')), 'lantern has a Light piece');
});

test('the old code kit is unchanged in behaviour (data still there for figures)', () => {
  assert.ok(HAND_WEAPONS.spear && HAND_WEAPONS.rifle);
  assert.ok(SHIELD_KINDS.scutum && SHIELD_KINDS.round);
  assert.ok(HEADGEAR.greatHelm && HEADGEAR.military);
  assert.ok(ARMOUR_LAYERS.mail && OVER.cloak);
});
