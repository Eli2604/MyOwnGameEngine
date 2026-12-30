// FEAT-274 WP-REBASE stage 1 (the user's answer to 713-716, 2026-12-30): "no, these should be modelled from the general
// human with their own jewelry, weapons, cloth, hair, etc." The soldier, the knight, the king, the samurai and the pirate
// are each the blank person (WP-BLANKBODY) with their own kit: the knight's, king's and samurai's archetype kits start
// from the blank person (no rifleman's load hidden under their outfit: the beltOff workaround is gone, the soldier's
// webbing drawn on a soldier only, operator/rig.js webbing), their knife their own in a scabbard at the belt
// (operator/kitGear.js wearKitGear, kit.json ownKnife), the pirate's pistol and holster his own (kit/weapons/flintlock,
// kit/tools/holster: operator/rig.js setPistolLook, setLoadout). Their skills, styles and clips as they were.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fullKit, PRIMARY } from '../src/ai/loadout.js';
import { normalizeAgent, outfitFor } from '../src/ai/agents.js';
import { ARCHETYPES, archetypeKit } from '../src/ai/archetypes.js';
import { exampleAgent } from '../src/ai/kitAgents.js';
import { normalizeGear, PISTOLS, HOLSTERS, OWN_KNIFE } from '../src/ai/agentKit.js';
import { OperatorFigure } from '../src/operator/rig.js';
import BENCH from '../src/files/rules/lookBench.json' with { type: 'json' };
import { assets } from './opAssets.js';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8');

/** Whether it is drawn: shown, and everything it hangs from too, up to his figure's group. */
function shown(o, fig) {
  if (!o?.parent) return false;
  for (let q = o; q && q !== fig.group; q = q.parent) if (!q.visible) return false;
  return true;
}
/** The soldier's webbing and belt kit drawn on him now (the thigh holster, the knife in its sheath, the flash-bang, the torch, the IFAK, the canteen). */
function webbingOn(fig) {
  const out = [];
  const knife = fig.parts.knife;
  if (knife?.parent === fig.bones.thighR && shown(knife, fig)) out.push('knife');
  for (const [k, m] of Object.entries({ sheath: fig.sheath, flashBelt: fig.flashBelt, torchBelt: fig.torchBelt })) if (shown(m, fig)) out.push(k);
  for (const k of ['holster', 'ifak', 'canteen', 'medbag']) {
    let on = false;
    for (const m of [fig.loParts?.[k]].flat()) m?.traverse?.((o) => o.isMesh && shown(o, fig) && (on = true));
    if (on) out.push(k);
  }
  return out;
}
/** A figure dressed as an agent is in the Rig and the world: his kit (his archetype's under his own), then his outfit. */
function figureOf(a) {
  const A = normalizeAgent(a);
  const kit = fullKit(A.role, { ...archetypeKit(A.archetype), ...(A.kit ?? {}) });
  const lo = PRIMARY[kit.primary]?.rig ?? 'rifle';
  const fig = new OperatorFigure(assets(), { zones: false, loadout: lo === 'torch' || lo === 'unarmed' ? lo : 'rifle' });
  fig.autoDetail = false;
  // (his garments' drape is not what is looked at here)
  fig.wearOutfitCloth = () => {};
  fig.setLoadout(kit);
  fig.setOutfit(outfitFor(ARCHETYPES[A.archetype]?.outfit ?? null, A.looks));
  fig.update(1 / 30);
  return { fig, kit, A };
}
// (the archetypes' data before WP-REBASE: their skills, extra nodes and styles are kept as they were)
const KEPT = {
  knight: { skills: ['kendo', 'grappling', 'equipment', 'jump'], extra: ['knife', 'horse'], style: { range: 'melee' }, primary: 'longsword' },
  king: { skills: ['kendo', 'equipment'], extra: ['knife', 'horse'], style: { range: 'melee' }, primary: 'longsword' },
  samurai: { skills: ['kendo', 'grappling', 'jump', 'cloak'], extra: ['knife'], style: { range: 'melee' }, primary: 'katana' },
};

test('the knight, the king and the samurai start from the blank person; their skills, style and weapons as they were', () => {
  for (const [k, W] of Object.entries(KEPT)) {
    const A = ARCHETYPES[k];
    assert.equal(A.kit.base, 'person', `${k}: built from the blank person`);
    assert.deepEqual(A.skills, W.skills, `${k}: skills`);
    assert.deepEqual(A.extra, W.extra, `${k}: extra`);
    assert.deepEqual(A.style, W.style, `${k}: style`);
    const K = fullKit('rifleman', archetypeKit(k));
    assert.equal(K.primary, W.primary, `${k}: his weapon`);
    assert.equal(K.knife, true, `${k}: his knife (his own)`);
    // (nothing of a rifleman's load left in: no IFAK, canteen, spare magazines, torch, radio, grenades)
    for (const [f, v] of Object.entries({ medkit: 'none', water: 0, torch: false, radio: 'none', frag: 0, smoke: 0, flash: 0, helmet: false, pack: 'none', sidearm: 'none' })) assert.equal(K[f], v, `${k}: ${f}`);
    assert.equal(K.gear?.headset, false, `${k}: no soldier's headset`);
    assert.equal(K.gear?.face, 'none', `${k}: no soldier's sunglasses`);
  }
  // the soldier's own kit is the soldier's (his load: no base named, as every old file's)
  assert.equal(ARCHETYPES.soldier.kit.base, undefined);
  assert.equal(fullKit('rifleman', archetypeKit('soldier')).medkit, 'ifak');
});

test('no beltOff: the soldier\'s webbing is drawn on a soldier only (operator/rig.js webbing)', () => {
  const src = read('src/operator/rig.js');
  assert.ok(!/this\.beltOff/.test(src), 'no beltOff flag left');
  assert.match(src, /get webbing\(\)/);
  for (const id of ['knight', 'samurai']) {
    const { fig } = figureOf(exampleAgent(id));
    assert.equal(fig.kitBase, 'person', `${id}: his kit from the blank person`);
    assert.equal(fig.webbing, false, `${id}: no soldier's webbing`);
    assert.deepEqual(webbingOn(fig), [], `${id}: none of the soldier's belt`);
  }
  // (the king and the archetypes' men with no kit of their own: a squad's knight, a king on his elephant)
  for (const archetype of ['knight', 'king', 'samurai']) {
    const { fig } = figureOf({ name: archetype, kind: 'human', archetype });
    assert.equal(fig.kitBase, 'person', `${archetype}: from the blank person`);
    assert.deepEqual(webbingOn(fig), [], `${archetype} (archetype only): none of the soldier's belt`);
  }
  // the soldier: as before
  const S = figureOf(exampleAgent('foot-soldier'));
  assert.equal(S.fig.webbing, true);
  for (const k of ['knife', 'sheath', 'flashBelt', 'torchBelt', 'ifak', 'canteen']) assert.ok(webbingOn(S.fig).includes(k), `the soldier's ${k}`);
  assert.equal(S.fig.kitGear?.ownKnife ?? null, null, 'no knife of his own besides the soldier\'s');
});

test('their knife is their own: a dagger in its scabbard at the belt, its blade gone while it is in his hand', () => {
  assert.ok(OWN_KNIFE && OWN_KNIFE.blade === 'dagger' && Array.isArray(OWN_KNIFE.at) && OWN_KNIFE.bone === 'hips', 'kit.json ownKnife');
  for (const archetype of ['knight', 'king', 'samurai']) {
    const { fig } = figureOf({ name: archetype, kind: 'human', archetype });
    const O = fig.kitGear?.ownKnife;
    assert.ok(O?.scabbard && O?.blade, `${archetype}: his dagger and its scabbard`);
    assert.ok(shown(O.scabbard, fig) && shown(O.blade, fig), `${archetype}: at his belt`);
    assert.equal(O.scabbard.parent, fig.bones.hips, `${archetype}: on his hips`);
    fig.holdKnife(true);
    assert.ok(!shown(O.blade, fig), `${archetype}: the blade out of its scabbard`);
    assert.ok(shown(fig.parts.knife, fig), `${archetype}: a knife in his hand`);
    fig.holdKnife(false);
    assert.ok(shown(O.blade, fig), `${archetype}: back in its scabbard`);
    assert.deepEqual(webbingOn(fig), [], `${archetype}: not the soldier's sheath`);
  }
  // (no knife in his kit: none of his own either)
  const { fig } = figureOf({ name: 'p', kind: 'human', kit: { base: 'person' } });
  assert.equal(fig.kitGear?.ownKnife ?? null, null);
});

test('the pirate\'s pistol and holster are his own: a flintlock in a leather holster on his belt', () => {
  for (const id of ['kit/weapons/flintlock', 'kit/tools/holster']) {
    assert.ok(existsSync(new URL(`public/library/objects/${id}/entry.json`, ROOT)), `${id}: in the library`);
    assert.ok(existsSync(new URL(`public/library/objects/${id}/object.glb`, ROOT)), `${id}: its model`);
    assert.ok(JSON.parse(read('public/library/objects/index.json')).items.some((x) => x.id === id), `${id}: in the index`);
  }
  assert.equal(PISTOLS.flintlock.object, 'kit/weapons/flintlock');
  assert.equal(PISTOLS.modern.object, null);
  assert.equal(HOLSTERS.belt.object, 'kit/tools/holster');
  assert.deepEqual(normalizeGear({ pistol: 'flintlock', holster: 'belt' }), { pistol: 'flintlock', holster: 'belt' });
  assert.equal(normalizeGear({ pistol: 'modern', holster: 'none' }), null, 'the defaults no key');
  assert.equal(normalizeGear({ pistol: 'blunderbuss', holster: 'boot' }), null, 'unknown ones dropped');

  const pirate = exampleAgent('pirate');
  assert.equal(pirate.kit.base, 'person');
  // (FEAT-468, WP-PEOPLEREAL: the user's 822, every person an agent of his own: a pirate's archetype, ai/archetypes.js pirate)
  assert.equal(pirate.archetype, 'pirate', 'his own archetype, not the soldier\'s');
  assert.deepEqual([pirate.kit.gear.pistol, pirate.kit.gear.holster], ['flintlock', 'belt']);
  const { fig } = figureOf(pirate);
  const sp = fig.parts.sidePistol;
  assert.ok(shown(sp, fig), 'his pistol at his hip');
  assert.equal(sp.parent, fig.bones.hips);
  const look = sp.children.find((c) => c.userData.pistolLook);
  assert.ok(look && shown(look, fig), 'the flintlock drawn');
  const nine = sp.children.find((c) => c.name === 'pistol');
  assert.ok(!nine || !shown(nine, fig), 'not the soldier\'s 9 mm');
  const H = fig.loParts.ownHolster;
  assert.ok(H && shown(H, fig), 'his holster');
  assert.equal(H.userData.object, 'kit/tools/holster');
  assert.equal(H.parent, fig.bones.hips);
  assert.ok(H.position.distanceTo(sp.position) < 1e-6, 'where his pistol rides');
  assert.deepEqual(webbingOn(fig), [], 'no soldier\'s thigh holster, sheath or belt kit');
  // his own pistol goes with his kit: a 9 mm and none when he is given the soldier's kit (in the soldier's outfit: under
  // his pirate's own a soldier's kit is worn as the blank person's, FEAT-468)
  fig.setOutfit({ id: 'soldier' });
  fig.setLoadout(fullKit('rifleman', { sidearm: 'pistol' }));
  fig.update(1 / 30);
  assert.ok(!shown(fig.loParts.ownHolster, fig), 'no own holster on a soldier\'s kit');
  assert.ok(sp.children.find((c) => c.name === 'pistol')?.visible !== false, 'the 9 mm again');
  assert.ok(!sp.children.some((c) => c.userData.pistolLook), 'the flintlock off');
  assert.ok(webbingOn(fig).includes('holster'), 'the soldier\'s thigh holster on a soldier');
});

test('the Rig offers them and the look bench shoots each of the five', () => {
  const panel = read('src/rig/agentKitPanel.js');
  assert.match(panel, /field\('Pistol'/);
  assert.match(panel, /field\('Holster'/);
  const byFigure = Object.fromEntries(BENCH.shots.filter((s) => s.kind === 'rig').map((s) => [s.id, s.figure]));
  assert.deepEqual([byFigure['rig-soldier'], byFigure['rig-knight'], byFigure['rig-samurai'], byFigure['rig-pirate']], ['foot-soldier', 'knight', 'samurai', 'pirate']);
});
