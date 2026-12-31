import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { OUTFITS, OUTFIT_OF, OUTFIT_IDS, outfitDress, withOutfitGear, colourHex, outfitIf, dressFor } from '../src/people/kit/outfits.js';
import { ARCHETYPES, SCULPTS } from '../src/ai/archetypes.js';
import { normalizeGear } from '../src/ai/agentKit.js';
import { CLOTH_TEMPLATES } from '../src/sim/clothPattern.js';
import { OperatorFigure } from '../src/operator/rig.js';
import { assets } from './opAssets.js';

// WP-KITS (FEAT-274): every outfit a 📦 library object of garments (public/library/objects/kit/outfits/), the ones that
// were built in code (operator/rig.js buildOutfit) moved there and their drawing removed

const CODED = ['knight', 'king', 'samurai', 'magician', 'kungfu', 'police', 'riotPolice', 'sailor', 'pirate', 'period', 'gentleman', 'royal', 'jester', 'rioter', 'legionary', 'phalangite', 'horseArcher', 'ninja', 'civilian', 'soldier'];
const lib = JSON.parse(readFileSync(new URL('../public/library/objects/index.json', import.meta.url), 'utf8'));

test('every outfit the code built is a file: an entry of the library, read at start, its garments templates and its gear the kit’s', () => {
  for (const id of CODED) assert.ok(OUTFIT_OF[id], `${id}: an outfit file`);
  for (const e of OUTFIT_IDS) {
    assert.ok(lib.items.some((x) => x.id === e), `${e}: in the library's index`);
    const O = OUTFITS[e];
    for (const w of O.wear ?? []) {
      assert.ok(CLOTH_TEMPLATES[w.t], `${e}: ${w.t} a pattern's template`);
      if (w.object) assert.ok(lib.items.some((x) => x.id === w.object), `${e}: its garment ${w.object} in the library`);
    }
    if (O.gear && Object.keys(O.gear).length) assert.ok(normalizeGear(O.gear), `${e}: its gear the kit's`);
  }
  // (the archetypes' outfits each a file)
  for (const k of Object.keys(ARCHETYPES)) assert.ok(OUTFIT_OF[ARCHETYPES[k].outfit.id], `${k}: its outfit a file`);
  assert.equal(typeof OperatorFigure.prototype.buildOutfit, 'undefined', 'no outfit built in code any more');
});

const hex = colourHex;
test('each moved outfit dresses a figure with the garments and colours the code did', () => {
  // the knight: the tabard with its cross in his cloth and trim, over his gambeson; the great helm, plate on arms and legs
  let D = outfitDress({ id: 'knight', cloth: [0.18, 0.2, 0.42], mix: 1 });
  const tab = D.cloth.g.find((g) => g.t === 'tabard');
  assert.equal(tab.col, hex([0.18, 0.2, 0.42]));
  assert.equal(tab.col2, hex([0.7, 0.55, 0.2]), 'its trim the code’s default');
  assert.equal(tab.print, 'cross');
  assert.deepEqual(D.gear.armour, ['breastplate', 'plateArms', 'plateLegs']);
  assert.equal(D.gear.head, 'greatHelm');
  // the seaman: his shirt (striped when it is), breeches, kerchief unless in a coat, shoes unless barefoot; his hat
  D = outfitDress({ id: 'sailor', cloth: [0.9, 0.9, 0.88], breeches: [0.25, 0.27, 0.36], stripe: [0.16, 0.2, 0.42], kerchief: [0.7, 0.1, 0.1], hat: 'tarred', barefoot: true });
  const shirt = D.cloth.g.find((g) => g.t === 'shirt');
  assert.equal(shirt.col, hex([0.9, 0.9, 0.88]));
  assert.equal(shirt.print, 'stripes');
  assert.equal(shirt.col2, hex([0.16, 0.2, 0.42]));
  assert.equal(D.cloth.g.find((g) => g.t === 'breeches').col, hex([0.25, 0.27, 0.36]));
  assert.equal(D.cloth.g.find((g) => g.n === 'Kerchief').col, hex([0.7, 0.1, 0.1]));
  assert.ok(!D.cloth.g.some((g) => g.t === 'boots'), 'barefoot');
  assert.equal(D.gear.head, 'hat', 'the tarred hat');
  D = outfitDress({ id: 'sailor', cloth: [0.9, 0.9, 0.88], coat: [0.1, 0.12, 0.3], facings: [0.78, 0.62, 0.2], hat: 'cocked' });
  assert.ok(D.cloth.g.some((g) => g.t === 'periodCoat' && g.col === hex([0.1, 0.12, 0.3])) && !D.cloth.g.some((g) => g.n === 'Kerchief'), 'a captain: his coat, no kerchief');
  assert.ok(D.cloth.g.some((g) => g.t === 'boots'), 'his shoes');
  // a seaman of the crowd: the seed's choices, the file's (dressFor), dressed by the same file
  const S = dressFor('kit/outfits/seaman', 5);
  assert.ok(outfitDress(S).cloth.g.some((g) => g.t === 'shirt' && g.col === hex(S.cloth)));
  // the pirate: the sash in his colour, the waistcoat when he has one, sea boots, the bandana; the baldric his leather
  // shoulder belt, the earring the head jewellery library's gold hoop in his left ear (WP-PIRATEKIT: the kit's belt and hoops)
  D = outfitDress({ id: 'pirate', cloth: [0.8, 0.8, 0.7], sash: [0.2, 0.3, 0.6], waistcoat: [0.3, 0.2, 0.1], boots: true, hat: 'bandana', bandana: [0.6, 0.1, 0.1], baldric: true, earring: true });
  assert.equal(D.cloth.g.find((g) => g.n === 'Sash').col, hex([0.2, 0.3, 0.6]));
  assert.equal(D.cloth.g.find((g) => g.t === 'waistcoat').col, hex([0.3, 0.2, 0.1]));
  assert.ok(D.cloth.g.some((g) => g.n === 'Sea boots'));
  assert.equal(D.cloth.g.find((g) => g.n === 'Bandana').col, hex([0.6, 0.1, 0.1]));
  assert.equal(D.cloth.g.find((g) => g.t === 'baldric')?.mat, 'leather');
  assert.equal(D.cloth.g.find((g) => g.t === 'bandana')?.n, 'Bandana');
  assert.deepEqual(D.jewellery, ['ear-hoop-large@lobeL']);
  assert.equal(D.gear, null);
  assert.ok(!outfitDress({ id: 'pirate' }).cloth.g.some((g) => g.t === 'waistcoat' || g.t === 'boots'), 'no waistcoat, barefoot unless given');
  // the period ones: a keeper's apron and waistcoat, a woman's skirt and shawl, the gentleman's coat in his cloth
  D = outfitDress({ id: 'period', cloth: [0.86, 0.83, 0.76], waistcoat: [0.3, 0.2, 0.14], apron: [0.88, 0.86, 0.8], breeches: [0.32, 0.26, 0.2], hat: 'felt' });
  assert.equal(D.cloth.g.find((g) => g.t === 'apron').col, hex([0.88, 0.86, 0.8]));
  assert.equal(D.cloth.g.find((g) => g.t === 'breeches').col, hex([0.32, 0.26, 0.2]));
  assert.equal(D.gear.head, 'hat');
  D = outfitDress({ id: 'gentleman', cloth: [0.2, 0.25, 0.45], waistcoat: [0.8, 0.65, 0.3], hat: 'tricorne' });
  assert.equal(D.cloth.g.find((g) => g.t === 'periodCoat').col, hex([0.2, 0.25, 0.45]));
  assert.equal(D.cloth.g.find((g) => g.t === 'waistcoat').col, hex([0.8, 0.65, 0.3]));
  assert.equal(D.cloth.g.find((g) => g.t === 'breeches').col, hex([0.2, 0.18, 0.15]), 'the code’s breeches');
  // the feast's royals and jester, the city's police and rioters
  D = outfitDress({ id: 'royal', cloth: [0.42, 0.05, 0.12] });
  assert.equal(D.cloth.g.find((g) => g.n === 'Robe').col, hex([0.42, 0.05, 0.12]));
  assert.ok(D.cloth.g.some((g) => g.n === 'Ermine mantle'));
  D = outfitDress({ id: 'jester', a: [0.75, 0.08, 0.08], b: [0.95, 0.75, 0.1] });
  assert.equal(D.cloth.g.find((g) => g.n === 'Doublet').col, hex([0.75, 0.08, 0.08]));
  assert.equal(D.cloth.g.find((g) => g.n === 'Hose').col, hex([0.95, 0.75, 0.1]));
  D = outfitDress({ id: 'police', cloth: [0.07, 0.09, 0.2] });
  assert.ok(D.cloth.g.some((g) => g.n === 'Hi-vis vest') && D.gear.head === 'cap');
  D = outfitDress({ id: 'riotPolice', cloth: [0.06, 0.07, 0.09] });
  assert.equal(D.gear.shield, 'riot');
  assert.ok(outfitDress({ id: 'rioter' }).cloth.g.some((g) => g.t === 'hood'));
  // the archetypes: their sculpts' garments (one source), the hard pieces the kit's
  for (const k of ['magician', 'samurai', 'legionary', 'phalangite', 'horseArcher', 'kungfu', 'ninja']) {
    D = outfitDress(ARCHETYPES[k].outfit);
    assert.deepEqual(D.cloth.g.map((g) => g.t), SCULPTS[k].outfit.map((g) => g.t), k);
  }
  assert.deepEqual(outfitDress(ARCHETYPES.legionary.outfit).props, { shield: 'scutum' });
  assert.deepEqual(outfitDress(ARCHETYPES.phalangite.outfit).props, { shield: 'aspis', pike: 'pike' });
  assert.equal(outfitDress({ id: 'nobody' }).cloth, null, 'no file: nothing');
});

test('the outfit’s kit under his own: his headgear over its helm, accessories together; conditions', () => {
  const K = withOutfitGear({ primary: 'longsword', gear: { head: 'hat', acc: ['pouch'] } }, { head: 'greatHelm', armour: ['breastplate'], acc: ['belt'] });
  assert.equal(K.gear.head, 'hat');
  assert.deepEqual(K.gear.armour, ['breastplate']);
  assert.deepEqual(K.gear.acc, ['belt', 'pouch']);
  assert.equal(K.primary, 'longsword');
  assert.equal(withOutfitGear({ primary: 'none' }, null).gear, undefined);
  assert.ok(outfitIf('hat=knit', { hat: 'knit' }) && !outfitIf('hat=knit', { hat: 'tarred' }) && outfitIf('!coat', {}) && !outfitIf('coat', { coat: null }));
  assert.equal(colourHex([1, 1, 1]), '#ffffff');
  assert.equal(colourHex('#ABCDEF'), '#abcdef');
});

test('on the figure: the outfit’s garments on his bare body unless his own, the kit’s objects merged under his kit', () => {
  const f = new OperatorFigure(assets());
  f.setLoadout({ primary: 'longsword', gear: { head: 'nasal' } });
  f.setOutfit({ id: 'knight', cloth: [0.18, 0.2, 0.42], mix: 1 });
  assert.ok(f.cloth?.cloth?.g.some((g) => g.t === 'tabard'), 'the outfit’s tabard on him');
  assert.equal(f.kitGear.G.head, 'nasal', 'his own helm over the outfit’s');
  assert.ok(f.kitGear.G.armour.includes('plateLegs'), 'the outfit’s plate');
  // his own clothes: the outfit's not put over them
  const g = new OperatorFigure(assets());
  g.setLooks({ cloth: { v: 1, g: [{ t: 'tshirt', col: '#112233' }] } });
  g.setOutfit({ id: 'knight', cloth: [0.18, 0.2, 0.42], mix: 1 });
  assert.deepEqual(g.cloth.cloth.g.map((x) => x.t), ['tshirt']);
  // the soldier again: none of it
  f.setOutfit(null);
  assert.ok(!f.cloth, 'his clothes off');
  assert.equal(f.kitGear.G.head, 'nasal', 'his own kit stays');
  assert.ok(!f.kitGear.G.armour, 'the outfit’s plate off');
});
