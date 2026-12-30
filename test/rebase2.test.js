// FEAT-274 WP-REBASE stage 2 (the user's answer to 713-716, 2026-12-30): "no, these should be modelled from the general
// human with their own jewelry, weapons, cloth, hair, etc." After the soldier, knight, king, samurai and pirate (stage 1,
// test/rebase.test.js): the other archetypes (the magician to the horse archer), the frigate's and the guns' crews, the
// city's civilians, the police, the voyages' seamen, the feast's guests and the climbing gym's people are the blank person
// with their own kit, their AI loads kept (their first aid and what they weigh); a squad's soldier without looks of his own
// wears his side's uniform as garments (ai/friendlyFire.js sideUniform); setOutfit no longer hides the soldier's kit piece by
// piece: setLoadout draws a kit as it says under his outfit (ownOutfit), a soldier's kit there worn as the blank person's
// (ai/loadout.js asPerson).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import BLANK from '../src/files/rules/blankPerson.json' with { type: 'json' };
import UNIFORM from '../src/files/rules/sideUniforms.json' with { type: 'json' };
import { fullKit, kitMass, asPerson, PRIMARY } from '../src/ai/loadout.js';
import { normalizeAgent, outfitFor } from '../src/ai/agents.js';
import { ARCHETYPES, archetypeKit, CIVIL_KIT, dressedAs } from '../src/ai/archetypes.js';
import { sideUniform, teamLooks, TEAM } from '../src/ai/friendlyFire.js';
import { medsOf } from '../src/sim/physiology.js';
import { dressFor } from '../src/people/kit/outfits.js';
import { OperatorFigure } from '../src/operator/rig.js';
import { assets } from './opAssets.js';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8');

/** Whether it is drawn: shown, and everything it hangs from too, up to his figure's group. */
function shown(o, fig) {
  if (!o?.parent) return false;
  for (let q = o; q && q !== fig.group; q = q.parent) if (!q.visible) return false;
  return true;
}
/** The soldier's pieces drawn on him now: his helmet, carrier, pack, carbine, webbing and the belt kit setLoadout hangs. */
function soldierOn(fig) {
  const out = [];
  for (const [k, m] of Object.entries({ helmet: fig.parts.helmet, pack: fig.parts.pack, carrier: fig.parts.carrier, secondary: fig.parts.secondary, sheath: fig.sheath, flashBelt: fig.flashBelt, torchBelt: fig.torchBelt, mic: fig.parts.mic })) if (shown(m, fig)) out.push(k);
  if (fig.parts.knife?.parent === fig.bones.thighR && shown(fig.parts.knife, fig)) out.push('knife');
  for (const [k, p] of Object.entries(fig.loParts ?? {})) {
    if (k.startsWith('own')) continue; // (his own: the pirate's holster)
    let on = false;
    for (const m of [p].flat()) m?.traverse?.((o) => o.isMesh && shown(o, fig) && (on = true));
    if (on) out.push(k);
  }
  return out;
}
/** A figure dressed as the world and the Rig dress a man: his kit, then his outfit. */
function figureOf(kit, outfit, lo = 'unarmed') {
  const fig = new OperatorFigure(assets(), { zones: false, loadout: lo });
  fig.autoDetail = false;
  fig.wearOutfitCloth = () => {}; // (his garments' drape is not what is looked at here)
  if (kit) fig.setLoadout(kit);
  fig.setOutfit(outfit);
  fig.update(1 / 30);
  return fig;
}
// (a kit as it was before stage 2: no base named, so a rifleman's for what it leaves out)
const asBefore = (k) => {
  const o = { ...k };
  for (const f of ['base', 'medkit', 'water']) delete o[f];
  return o;
};
const STAGE2 = ['magician', 'kungfu', 'ninja', 'legionary', 'phalangite', 'horseArcher'];
// (their skills, extra nodes and styles before WP-REBASE stage 2: kept)
const KEPT = {
  magician: { skills: ['magic', 'cloak'], style: { range: 'spell' } },
  kungfu: { skills: ['kungfu', 'grappling', 'parkour', 'jump'], style: { range: 'melee' } },
  ninja: { skills: ['ninja', 'cloak', 'parkour', 'jump'], extra: ['knife', 'trailTrace', 'trackTrace', 'brushTrace'], style: { range: 'throw' } },
  legionary: { skills: ['drill', 'kendo', 'jump'], style: { range: 'melee' } },
  phalangite: { skills: ['drill', 'jump'], style: { range: 'melee' } },
  horseArcher: { skills: ['archery', 'kendo', 'jump'], extra: ['horse', 'closeOrder', 'horseArchery', 'knife', 'trailTrace', 'trackTrace', 'bloodTrace', 'brushTrace', 'castLost', 'scentTrace'], style: { range: 'bow' } },
};

test('the magician to the horse archer start from the blank person; their skills, styles, weapons and AI loads as they were', () => {
  for (const k of STAGE2) {
    const A = ARCHETYPES[k];
    assert.equal(A.kit.base, 'person', `${k}: built from the blank person`);
    assert.deepEqual(A.skills, KEPT[k].skills, `${k}: skills`);
    assert.deepEqual(A.extra, KEPT[k].extra, `${k}: extra`);
    assert.deepEqual(A.style, KEPT[k].style, `${k}: style`);
    const K = fullKit('rifleman', archetypeKit(k)), B = fullKit('rifleman', asBefore(A.kit));
    assert.equal(K.primary, B.primary, `${k}: his weapon`);
    // (his AI load: what he weighs, his first aid, what protects him)
    assert.equal(kitMass(K).total, kitMass(B).total, `${k}: the same weight`);
    assert.deepEqual(medsOf({ kit: K }), medsOf({ kit: B }), `${k}: the same first aid`);
    for (const f of ['armour', 'helmet', 'knife', 'medkit', 'water', 'frag', 'smoke', 'flash', 'primary', 'sidearm']) assert.deepEqual(K[f], B[f], `${k}: ${f}`);
    // (no soldier's headset, shemagh or sunglasses: the blank person's head)
    assert.equal(K.gear?.headset, false, `${k}: no headset`);
  }
  // (the ninja's own kit kept over the blank person's)
  assert.equal(fullKit('rifleman', archetypeKit('ninja')).gear.face, 'balaclava');
  assert.equal(ARCHETYPES.ninja.kit.gear.pipe, true);
});

test('drawn under their outfit: the blank person with their own kit, no soldier\'s piece, no IFAK or canteen on a robe', () => {
  for (const k of STAGE2) {
    const fig = figureOf(fullKit('rifleman', archetypeKit(k)), ARCHETYPES[k].outfit, PRIMARY[ARCHETYPES[k].kit.primary]?.rig === 'unarmed' ? 'unarmed' : 'rifle');
    assert.equal(fig.kitBase, 'person', `${k}: from the blank person`);
    assert.equal(fig.ownOutfit, true, `${k}: in his own outfit`);
    assert.equal(fig.webbing, false, `${k}: no soldier's webbing`);
    assert.deepEqual(soldierOn(fig).filter((x) => x !== 'secondary'), [], `${k}: nothing of the soldier's`);
    // his IFAK and water are in his kit (his load), carried in his outfit
    assert.equal(fig.kitOwn.medkit, 'ifak');
    assert.ok(!shown(fig.loParts.ifak, fig) && !shown(fig.loParts.canteen, fig), `${k}: no soldier's pouches`);
  }
});

test('setOutfit hides no soldier\'s piece any more: a kit is drawn as it says, a soldier\'s under another outfit as the blank person\'s', () => {
  const src = read('src/operator/rig.js');
  assert.ok(!/const soldierKit = /.test(src), 'no soldier-kit branch in setOutfit');
  assert.ok(!/const police = id === 'police'/.test(src), 'no police exception either');
  assert.match(src, /get ownOutfit\(\)/);
  // asPerson: what he holds and his own gear, not the soldier's load
  const S = fullKit('rifleman', { sidearm: 'pistol' });
  const P = asPerson(S);
  assert.equal(P.base, 'person');
  assert.equal(P.primary, 'rifle', 'his rifle still in his hands');
  assert.equal(P.sidearm, 'pistol', 'a pistol at his hip (the police\'s)');
  const PF = fullKit(undefined, P);
  for (const [f, v] of Object.entries({ helmet: false, pack: 'none', armour: 'none', radio: 'none', medkit: 'none', water: 0, knife: false, torch: false, frag: 0, flash: 0 })) assert.equal(PF[f], v, `as the blank person: ${f}`);
  assert.equal(asPerson(fullKit('rifleman', { sidearm: 'carbine' })).sidearm, 'none', 'no carbine across a robe');
  const own = { base: 'person', primary: 'none', medkit: 'ifak' };
  assert.equal(asPerson(own), own, 'a kit from the blank person as it is');
  // a soldier's kit (an old save's man, your own figure in the riot police's gear) under another outfit, and back
  const kit = fullKit('rifleman', {});
  const fig = figureOf(kit, null, 'rifle');
  const all = ['helmet', 'pack', 'carrier', 'secondary', 'sheath', 'knife', 'flashBelt', 'torchBelt', 'ifak', 'canteen'];
  for (const x of all) assert.ok(soldierOn(fig).includes(x), `a soldier: his ${x}`);
  fig.setOutfit({ id: 'police', cloth: [0.07, 0.09, 0.2], mix: 1 });
  fig.update(1 / 30);
  assert.equal(fig.kitBase, 'person', 'worn as the blank person');
  assert.deepEqual(soldierOn(fig), [], 'nothing of the soldier\'s under the police\'s uniform');
  assert.ok(fig.parts.rifle?.visible !== false, 'his rifle still his');
  fig.setOutfit(null);
  fig.update(1 / 30);
  assert.equal(fig.kitBase, 'soldier', 'his own kit again');
  for (const x of all) assert.ok(soldierOn(fig).includes(x), `back in the soldier's: his ${x}`);
  // (a kit given while he is in another outfit: worn under it at once)
  fig.setOutfit(dressFor('pirate', 7));
  fig.setLoadout(fullKit('rifleman', { primary: 'none' }));
  fig.update(1 / 30);
  assert.deepEqual(soldierOn(fig), [], 'given under the outfit');
  // a figure given no kit (the faces page's, dressed by an outfit alone): the blank person's
  const bare = figureOf(null, dressFor('seaman', 3));
  assert.equal(bare.kitBase, 'person');
  assert.deepEqual(soldierOn(bare).filter((x) => x !== 'secondary'), [], 'the faces page\'s seaman');
  assert.equal(bare.kitGivenNow, undefined, 'not taken for a kit of his own');
});

test('the blank person\'s kits that wear an outfit of their own keep their helmet, armour and pack for the AI, drawn by the outfit', () => {
  // (a riot officer of the city: his kit's helmet and armour stop hits, his outfit's riot helmet is what is drawn)
  const src = read('src/world/life/police.js');
  assert.match(src, /kit: \{ base: 'person', primary: 'none', sidearm: kind === 'riot' \? 'none' : 'pistol'/);
  assert.match(src, /gear: \{ holster: 'duty' \}/, 'the patrol officer\'s pistol in the duty holster on his belt (WP-KITPIC)');
  const riot = { base: 'person', primary: 'none', sidearm: 'none', armour: 'soft', helmet: true, medkit: 'ifak', water: 1 };
  const fig = figureOf(riot, { id: 'riotPolice', cloth: [0.06, 0.07, 0.09], mix: 1 });
  assert.deepEqual(soldierOn(fig).filter((x) => x !== 'helmet'), [], 'no soldier\'s carrier or pouches under the riot gear');
  assert.equal(fig.kitFlags.helmet, true, 'his kit has the helmet');
  // (the helmet drawn is the riot outfit's own, its gear's military helmet; and its gas mask, which the blank person's face
  // 'none' had taken off: people/kit/outfits.js withOutfitGear)
  assert.equal(fig.kitGear?.helmetForced, true, 'the riot outfit\'s helmet');
  assert.equal(fig.kitGear?.maskForced, true, 'the riot outfit\'s gas mask');
  // and the riot police's gear on a soldier's kit (your own figure in it): the same
  const me = figureOf(fullKit('rifleman', {}), { id: 'riotPolice', cloth: [0.06, 0.07, 0.09], mix: 1 }, 'rifle');
  assert.deepEqual(soldierOn(me).filter((x) => x !== 'helmet'), [], 'your figure under the riot gear');
  assert.equal(me.kitGear?.maskForced, true);
  me.setOutfit(null);
  me.update(1 / 30);
  assert.ok(shown(me.parts.helmet, me) && shown(me.parts.pack, me), 'back in your own kit: your helmet and pack');
  // the same kit with no outfit of its own: drawn as it says (Lena's helmet, medic's bag and canteen)
  const plain = figureOf(riot, null);
  for (const x of ['helmet', 'carrier', 'ifak', 'canteen']) assert.ok(soldierOn(plain).includes(x), `no outfit: his ${x}`);
  // the patrol officer: his pistol in the black polymer duty holster on his belt (WP-KITPIC, FEAT-436)
  const off = figureOf({ base: 'person', primary: 'none', sidearm: 'pistol', gear: { holster: 'duty' } }, { id: 'police', cloth: [0.07, 0.09, 0.2], mix: 1 });
  assert.ok(off.loParts.ownHolster && shown(off.loParts.ownHolster, off), 'his holster on his belt');
  assert.equal(off.loParts.ownHolster.userData.object, 'kit/tools/duty-holster', 'the duty holster, not the pirate\'s leather one');
  assert.ok(shown(off.parts.sidePistol, off), 'his pistol in it');
});

test('the civilians, seamen, guests and climbers carry the blank person\'s everyday kit: their load and first aid as they were', () => {
  const E = BLANK.everyday;
  assert.equal(E.base, 'person');
  // (the kit they had: a soldier's base with the fighting fields off)
  const old = { primary: 'none', sidearm: 'none', armour: 'none', helmet: false, pack: 'none', radio: 'none', nvg: false, frag: 0, smoke: 0, flash: 0, knife: false, torch: false };
  assert.equal(kitMass(E).total, kitMass(old).total, 'the same weight');
  assert.deepEqual(medsOf({ kit: E }), medsOf({ kit: old }), 'an IFAK\'s first aid, as before');
  assert.deepEqual(medsOf({ kit: { ...E } }), medsOf({ kit: fullKit('rifleman', old) }), 'made whole or not');
  for (const [f, v] of Object.entries(old)) assert.equal(E[f], v, `read as it is: ${f}`);
  assert.deepEqual(CIVIL_KIT, E, 'ai/archetypes.js CIVIL_KIT');
  assert.deepEqual(dressedAs('home', 3).kit, E, 'a person dressed for the day');
  for (const [f, re] of [
    ['src/world/life/life.js', /export const CIVIL_KIT = \{ \.\.\.BLANK\.everyday \}/],
    ['src/world/transport/sea/ashore.js', /export const CREW_KIT = \{ \.\.\.BLANK\.everyday \}/],
    ['src/sim/feast.js', /const KIT = \{ \.\.\.BLANK\.everyday \}/],
    ['src/sim/climbGym.js', /const KIT = \{ \.\.\.BLANK\.everyday \}/],
    ['src/render/frigateCrew.js', /fig\.setLoadout\(BLANK\.everyday\)/],
    ['src/render/bareFigure.js', /fig\.setLoadout\(BLANK_KIT\)/],
  ]) assert.match(read(f), re, f);
  // drawn under their outfit: nothing of the soldier's, no pouches on a civilian's shirt
  for (const o of [{ id: 'civilian', cloth: [0.4, 0.3, 0.2], mix: 1 }, dressFor('seaman', 5), dressFor('period', 2)]) {
    const fig = figureOf({ ...E }, o);
    assert.deepEqual(soldierOn(fig), [], `${o.id}: nothing of the soldier's`);
  }
});

test('the frigate\'s and the guns\' crews are the blank person with a seaman\'s kit: no rifle, machine gun, plates or helmet', async () => {
  const { SHIP_AGENTS } = await import('../src/ai/crews/crewGroups.js');
  assert.ok(SHIP_AGENTS.length >= 6, 'the seamen');
  for (const a of SHIP_AGENTS) {
    const A = normalizeAgent(a);
    assert.equal(A.kit?.base, 'person', `${A.name}: built from the blank person`);
    const K = fullKit(A.role, { ...archetypeKit(A.archetype), ...A.kit });
    for (const [f, v] of Object.entries({ primary: 'none', sidearm: 'none', armour: 'none', helmet: false, pack: 'none', radio: 'none', frag: 0, flash: 0, smoke: 0 })) assert.equal(K[f], v, `${A.name}: ${f}`);
    assert.equal(K.knife, true, `${A.name}: a seaman's knife, as he had`);
    assert.equal(K.medkit, 'ifak', `${A.name}: his IFAK, as he had`);
    assert.deepEqual(A.skills, a.skills, `${A.name}: his skills as they were`);
    // drawn in his period clothes: his knife his own, at his belt; nothing of the soldier's
    const fig = figureOf(K, outfitFor(ARCHETYPES[A.archetype].outfit, A.looks));
    assert.deepEqual(soldierOn(fig).filter((x) => x !== 'secondary'), [], `${A.name}: nothing of the soldier's`);
    assert.ok(fig.kitGear?.ownKnife?.scabbard, `${A.name}: his knife in its scabbard`);
  }
  // (the crew's AI reads their name, role, level and tree, never a kit: src/ai/crews/crewGroups.js crewFromGroup)
  assert.doesNotMatch(read('src/ai/crews/crewGroups.js'), /A\.kit/);
});

test('a squad\'s soldier without looks of his own wears his side\'s uniform as garments', async () => {
  const { dressOf } = await import('../src/render/people.js');
  assert.deepEqual(UNIFORM.garments, ['smock', 'cargo', 'jacket', 'trousers']);
  const blue = dressOf({ squad: 'R1', side: 'blue', name: 'b1' }, null);
  const red = dressOf({ squad: 'R1', side: 'red', name: 'r1' }, null);
  assert.equal(blue.source, 'soldier');
  const of = (D, t) => D.looks.cloth.g.find((g) => g.t === t);
  for (const t of ['smock', 'cargo']) {
    assert.ok(of(blue, t)?.col && of(red, t)?.col, `${t}: coloured`);
    assert.notEqual(of(blue, t).col, of(red, t).col, `${t}: blue and red apart`);
  }
  // (his side's colour mixed into the garment's own: a blue-grey smock for blue, the camouflage's patches kept)
  const sm = of(blue, 'smock');
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [r, , b] = hex(sm.col);
  assert.ok(b > r, `blue's smock is bluer than it is red (${sm.col})`);
  assert.ok(sm.col2 && sm.col2 !== sm.col, 'its camouflage\'s second colour');
  // looks of his own, a neutral side, a man of no squad or side: as they were
  const own = { skin: 'dark', hair: 'short' };
  const withOwn = dressOf({ squad: 'R1', side: 'blue', name: 'b2', looks: own }, null);
  assert.equal(of(withOwn, 'smock')?.col, undefined, 'his own looks: the sculpt\'s garments as they were');
  assert.equal(sideUniform({ cloth: { v: 1, g: [{ t: 'smock' }] } }, 'neutral').cloth.g[0].col, undefined, 'no colour for a neutral side');
  // (his far meshes keep the side's colour painted: teamLooks, as before)
  assert.equal(teamLooks({ side: 'blue' }).team, TEAM.blue);
  // the crowd far off takes its colours from the same garments
  const { figureLook } = await import('../src/render/crowdFigures.js');
  const { farDressOf } = await import('../src/render/people.js');
  const L = figureLook(farDressOf({ squad: 'R1', side: 'blue', name: 'b3' }, null));
  assert.ok(L.cloth, 'a far colour');
});
