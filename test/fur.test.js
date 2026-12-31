// WP-FUR (AAA-10's fur half, the AAA roadmap's A14 nature step): fur that holds up. Every hoofed beast, the fox, the
// apes and monkeys a groom of their own in their entries, drawn on their shells; the dog's leg columns gone; the fur's
// shells cast a shadow on the tiers that should; the wet highlight capped. Numbers: src/files/rules/fur.json.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { readFileSync } from 'node:fs';
import FUR_RULES from '../src/files/rules/fur.json' with { type: 'json' };
import SHADOW_RULES from '../src/files/rules/shadows.json' with { type: 'json' };
import { kindGroomGaps, hideGroom, hideRegions, kindFlows, flowLean, tipShade } from '../src/sim/kindGroom.js';
import { leanDir } from '../src/sim/coatCards.js';
import { BREEDS } from '../src/files/creatures.js';
import { dogLegColour, dogFurParts } from '../src/render/dogs.js';
import { wetGloss, WET_GLOSS, FUR_FRAG_COLOUR, furShade, FUR_SHADOW } from '../src/render/furShade.js';
import { furShadow, furShellDepth, furDepthAlpha } from '../src/render/furShadow.js';
import { setCardShadows } from '../src/render/cardShadows.js';
import { buildBeast } from '../src/render/beasts.js';
import { groomStrandPoint } from '../src/render/furGroom.js';
import { catalogOfEntries } from '../src/files/creatureCoats.js';

const entry = (d) => JSON.parse(readFileSync(new URL(`../public/library/objects/creatures/animals/${d}/entry.json`, import.meta.url), 'utf8'));
/** The kinds AAA-10 named: the hoofed beasts (the goat with them since WP-GOAT), the fox, the apes and monkeys. */
const KINDS = ['horse', 'cattle', 'sheep', 'goat', 'deer', 'boar', 'fox', 'chimpanzee', 'gorilla-silverback', 'monkey-capuchin', 'monkey-langur', 'monkey-macaque'];
const lum = (c) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];

test('every listed kind has a groom of its own in its entry: length, density, colours, pattern and flow by region', () => {
  for (const d of KINDS) {
    const E = entry(d);
    assert.deepEqual(kindGroomGaps(E), [], d);
    // (its own: not the base's legs at half the body's, its flow's legs down)
    const F = kindFlows(E.groomFlow);
    assert.ok(F.leg[1] < -0.9, `${d}: its legs' hair runs down them`);
    for (const c of Object.values(E.coats)) {
      const R = c.groom.regions;
      assert.ok(R.trunk.lie > 0 && R.leg.lie >= R.trunk.lie - 0.1, `${d}: its legs' hair lies close`);
      // (no tip the colour of its markings: a shade of its root, within the rules')
      for (const r of ['trunk', 'leg', 'head']) {
        const k = tipShade(R[r]);
        assert.ok(k >= FUR_RULES.hide.tipMin && k <= FUR_RULES.hide.tipMax, `${d} ${r}`);
      }
    }
  }
  // the catalog carries each kind's flow to the renderers (render/apes.js reads it there)
  const cat = catalogOfEntries(KINDS.map(entry));
  assert.ok(cat.presets['horse/bay'].flow?.leg, 'the flow with the coat');
  assert.deepEqual(kindGroomGaps({ coats: { x: { groom: { regions: { trunk: { len: 0.01, dens: 1, root: '#000000', tip: '#000000' } } } } } }).length > 0, true, 'a kind lacking says so');
});

test('the hoofed beasts draw their groom: each region its length over the hide’s own, its density, its lean; the shells cast as drawn', () => {
  const F = buildBeast('horse', 'bay', 1, { seed: 0.3 });
  assert.ok(F, 'the horse’s figure read');
  const g = F.merged[0].geometry;
  const G = g.attributes.aKindG, L = g.attributes.aKindF;
  assert.ok(G && L, 'its groom on its hide');
  let legDown = 0, legN = 0, lenSet = 0;
  for (let i = 0; i < G.count; i++) {
    if (G.getX(i) !== 1) lenSet++;
    const y = L.getY(i), m = Math.hypot(L.getX(i), y, L.getZ(i));
    if (m > 0.3 && Math.abs(L.getZ(i)) < 0.4 * m) (legN++, y < 0 && legDown++);
  }
  assert.ok(lenSet > G.count * 0.3, 'its lengths the groom’s');
  assert.ok(legDown / Math.max(1, legN) > 0.8, 'where it lies along the body’s height (its legs), it lies down');
  const K = F.T.kindGroom;
  const E = entry('horse');
  for (const r of ['trunk', 'leg']) assert.ok(K[r] && K[r].n > 50, `the horse’s ${r}`);
  assert.ok(Math.abs(K.trunk.k - 1) < 0.6, 'the horse’s coat about as long as its body file’s: the length its entry gives');
  // the pure sum: a region's length × its groom's over its mean
  const src = { count: 3, normal: Float32Array.from([1, 0, 0, 0, 1, 0, 0, 0, 1]), own: (i) => [0.01, 0.02, 0.03][i] };
  const H = hideGroom(src, ['trunk', 'trunk', 'trunk'], { trunk: { len: 0.04, dens: 0.5, lie: 0.5, root: '#808080', tip: '#808080' } }, kindFlows());
  assert.equal(H.regions.trunk.k, 2);
  assert.equal(H.groom[1], 0.5);
  void E;
  // its shells' shadow: as drawn on the tiers that cast the fur's, the hide's own below
  setCardShadows(true, F.root);
  assert.ok(F.merged[0].customDepthMaterial?.name === 'furShellDepth', 'high and ultra: the shells cast');
  setCardShadows(false, F.root);
  assert.equal(F.merged[0].customDepthMaterial, undefined, 'below: the hide’s own shape');
  assert.equal(F.merged[0].castShadow, true, 'its body casts still');
});

test('the dog’s leg columns are gone: its legs short, its own colour, lying down the leg', () => {
  for (const [k, B] of Object.entries(BREEDS)) {
    const P = dogFurParts(B);
    assert.ok(P.leg <= P.trunk * 0.35, `${k}: its legs’ hair at most a third of its body’s (was half)`);
    // the leg's colour against the flank's: not paler (was the belly's 30 %: pale columns)
    const r = lum(dogLegColour(B.coat)) / Math.max(1e-4, lum(B.coat.body));
    assert.ok(r >= 0.8 && r <= 1.0, `${k}: its legs ${r.toFixed(2)} of its flank's brightness`);
    const old = lum(B.coat.body.map((b, i) => b + (B.coat.belly[i] - b) * 0.3)) / Math.max(1e-4, lum(B.coat.body));
    assert.ok(r < old || old <= 1, `${k}: darker than before`);
  }
  // the breeds' coats in their entries (the cards'): the legs short and close, lying down
  for (const d of ['dog-shepherd', 'dog-labrador']) {
    const E = entry(d);
    for (const c of Object.values(E.coats)) assert.ok(c.groom.regions.leg.len <= c.groom.regions.trunk.len * 0.35 + 1e-6, d);
    const F = kindFlows(E.groomFlow);
    // a card on the leg's side leans down the leg, not back off it (the columns): before, the body's way (back)
    const side = [1, 0, 0];
    const now = leanDir(side, F.leg, 0.85), was = leanDir(side, FUR_RULES.flow.trunk, 0.6);
    assert.ok(now[1] < -0.6 && Math.abs(now[2]) < 0.3, `${d}: down the leg`);
    assert.ok(Math.abs(was[2]) > 0.5, 'before: standing back off it');
  }
  // the locks smaller and less pulled (the patchy coat)
  assert.ok(FUR_RULES.clump.cell > 0.25 && FUR_RULES.clump.pull < 0.85);
  assert.match(groomStrandPoint('220.0'), new RegExp(FUR_RULES.clump.cell.toFixed(3)));
});

test('fur casts a shadow at the tiers that should: high and ultra its shells as drawn, below its body’s own; contact darkening at the skin', () => {
  for (const t of ['ultra', 'high']) assert.equal(SHADOW_RULES.tiers[t].cards, true, t);
  for (const t of ['medium', 'low', 'lowest']) assert.equal(SHADOW_RULES.tiers[t].cards, false, t);
  const depth = furShellDepth({ key: 'test', decl: 'attribute float aShell;', vertex: 'transformed += normal * aShell * 0.02;' });
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.depth.vertexShader, fragmentShader: THREE.ShaderLib.depth.fragmentShader };
  depth.onBeforeCompile(sh);
  assert.match(sh.vertexShader, /transformed \+= normal \* aShell/);
  assert.match(sh.fragmentShader, /vFurSh > 0\.001/);
  // (an ape's fur cast none before: now it follows the switch)
  const m = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial());
  m.castShadow = false;
  setCardShadows(false);
  furShadow(m, depth, { own: true });
  assert.equal(m.castShadow, false);
  const scene = new THREE.Scene();
  scene.add(m);
  setCardShadows(true, scene);
  assert.equal(m.castShadow, true);
  assert.equal(m.customDepthMaterial, depth);
  setCardShadows(false, scene);
  assert.equal(m.castShadow, false);
  // the shadow's opacity: the skin whole, the tips faint
  assert.equal(furDepthAlpha(0), 1);
  assert.ok(furDepthAlpha(0.5) < FUR_SHADOW.opacity && furDepthAlpha(1) === 0);
  // contact and self shadow: the root darker away from the sun, the tips and the sunlit side as lit; strands finer than a pixel none
  assert.ok(Math.abs(furShade(0, 1, -1, true) - FUR_SHADOW.self * FUR_SHADOW.contact) < 1e-9);
  assert.equal(furShade(1, 1, -1, true), 1);
  assert.equal(furShade(0, 0, -1, true), 1);
  assert.ok(furShade(0, 1, 1, true) < 1 && furShade(0, 1, 1, false) === 1);
});

test('the wet highlight is capped (no glare on a wet beard); dry as before', () => {
  assert.equal(wetGloss(0), 1, 'dry: as before');
  assert.ok(wetGloss(1) <= WET_GLOSS.max && WET_GLOSS.max < 3, 'wet: at most the cap (was 3×)');
  assert.ok(wetGloss(0.2) > 1, 'a little wet still glossier');
  assert.match(FUR_FRAG_COLOUR, new RegExp(`min\\(1\\.0 \\+ ${WET_GLOSS.gain.toFixed(3).replace('.', '\\.')} \\* wet, ${WET_GLOSS.max.toFixed(3).replace('.', '\\.')}\\)`));
  void flowLean;
  void hideRegions;
});

test('the apes and monkeys draw their groom on their hair: its length by region, its flow, once its coat is read', async () => {
  const { apeTemplate, groomSculptFur } = await import('../src/render/apes.js');
  const { monkeyTemplate } = await import('../src/render/monkeys.js');
  const { BONES, buildOf } = await import('../src/render/apeAnatomy.js');
  const { MBONES, monkeyBuild } = await import('../src/render/monkeyAnatomy.js');
  const { loadSpeciesPresets } = await import('../src/sim/groomPresets.js');
  await loadSpeciesPresets();
  for (const [T, sp, names] of [
    [apeTemplate(buildOf('chimpanzee', 'adult')), 'chimpanzee', BONES.map((b) => b[0])],
    [monkeyTemplate(monkeyBuild('langur', 'langur')), 'langur', MBONES.map((b) => b[0])],
  ]) {
    T.sculptLod(2);
    const g = T.furGeometry(0);
    assert.ok(g.attributes.aKindG, `${sp}: its hair takes a groom`);
    assert.equal(groomSculptFur(T, sp, names), true, sp);
    assert.equal(g.userData.kindSp, sp);
    const K = T.kindGroom.regions;
    for (const r of ['trunk', 'leg', 'head']) assert.ok(K[r]?.n > 10 && K[r].k >= 0.5 && K[r].k <= 2, `${sp} ${r}: its length its entry's, near its sculpt's (${K[r]?.k})`);
    let lean = 0;
    for (let i = 0; i < g.attributes.aKindF.count; i++) lean += Math.abs(g.attributes.aKindF.getY(i));
    assert.ok(lean > 0, `${sp}: its hair leans by its flow`);
  }
});
