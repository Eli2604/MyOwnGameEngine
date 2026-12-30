// FEAT-274 WP-REBASE stage 3 (round 329; the user's answer to 713-716, 2026-12-30): old saves. A person whose kit names no
// base (an agent file, a group's or a scene's man, the browser's library, a project's library; kit null too) is read once
// as the blank person wearing the kit his archetype names, or as the soldier he is (ai/oldKits.js fromOldKit, by
// ai/agents.js normalizeAgent and files/sceneFile.js readSceneFile; its rules src/files/rules/oldKits.json). The old
// figure flags (beltOff, hidden pieces) are gone; what cannot be read loads as the blank person with a console warning;
// a new save is left as it is.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import RULES from '../src/files/rules/oldKits.json' with { type: 'json' };
import { fromOldKit, oldKitBase, kitIsNew, isOldPerson, rebasePeople, OLD_KITS_VERSION, OLD_KITS_KEY } from '../src/ai/oldKits.js';
import { normalizeAgent, BLANK_PERSON, agentToMan, loadLibrary, outfitFor } from '../src/ai/agents.js';
import { fullKit, PRIMARY } from '../src/ai/loadout.js';
import { ARCHETYPES, archetypeKit } from '../src/ai/archetypes.js';
import { readSceneFile } from '../src/files/sceneFile.js';
import { readItemFile } from '../src/editor/libraryFiles.js';
import { normalizeGroup } from '../src/ai/groups.js';
import { exampleAgent } from '../src/ai/kitAgents.js';
import { OperatorFigure } from '../src/operator/rig.js';
import { assets } from './opAssets.js';

const V = OLD_KITS_VERSION;
const copy = (o) => JSON.parse(JSON.stringify(o));
/** Run f with console.warn caught: → [f's answer, the warnings]. */
function warned(f) {
  const was = console.warn;
  const got = [];
  console.warn = (...a) => got.push(a.join(' '));
  try {
    return [f(), got];
  } finally {
    console.warn = was;
  }
}
/** The figure as the Rig and the world dress him (his archetype's kit under his own, his archetype's outfit). */
function figureOf(a) {
  const A = normalizeAgent(a);
  const kit = fullKit(A.role, { ...archetypeKit(A.archetype), ...(A.kit ?? {}) });
  const lo = PRIMARY[kit.primary]?.rig ?? 'rifle';
  const fig = new OperatorFigure(assets(), { zones: false, loadout: lo === 'torch' || lo === 'unarmed' ? lo : 'rifle' });
  fig.autoDetail = false;
  fig.wearOutfitCloth = () => {};
  fig.setLoadout(kit);
  fig.setOutfit(outfitFor(ARCHETYPES[A.archetype]?.outfit ?? null, A.looks));
  fig.update(1 / 30);
  return { fig, kit, A };
}

test('the rules are a file: the version, the flags dropped, the soldier\'s marks, the templates', () => {
  assert.equal(V, RULES.version);
  assert.equal(OLD_KITS_KEY, RULES.versionKey);
  assert.ok(RULES.drop.includes('beltOff'));
  assert.ok(RULES.soldier.primaries.includes('rifle') && !RULES.soldier.primaries.includes('flintlock'));
  assert.equal(RULES.templates.crew.base, 'person');
  const src = readFileSync(new URL('../src/ai/oldKits.js', import.meta.url), 'utf8');
  assert.ok(!/from '\.\.\/(render|operator|models|editor|ui)\//.test(src), 'pure: no render, figure, editor or UI import');
});

test('an old soldier\'s save: the soldier he is, by name, his kit made whole as before', () => {
  const old = { name: 'Old rifleman', kind: 'human', archetype: 'soldier', role: 'rifleman', kit: { primary: 'rifle', helmet: true, armour: 'plates', pack: 'assault', sidearm: 'none' } };
  const was = copy(old);
  const A = normalizeAgent(old);
  assert.deepEqual(old, was, 'the record given is not changed');
  assert.equal(A.kit.base, 'soldier');
  assert.equal(A.kit[OLD_KITS_KEY], V, 'the migration\'s version stamped');
  assert.deepEqual(fullKit(A.role, A.kit), fullKit(old.role, old.kit), 'his load as before');
  assert.equal(oldKitBase(old), 'soldier');
  // (kit null: the role's default, a rifleman's)
  assert.deepEqual(normalizeAgent({ name: 'Bare', kind: 'human', kit: null }).kit, { base: 'soldier', [OLD_KITS_KEY]: V });
  // (the foot soldier's file before stage 3: his figure the soldier's)
  const fs0 = copy(exampleAgent('foot-soldier'));
  delete fs0.kit.base;
  delete fs0.kit[OLD_KITS_KEY];
  const { fig } = figureOf(fs0);
  assert.equal(fig.kitBase, 'soldier');
  assert.equal(fig.webbing, true, 'his webbing his own');
});

test('an old knight that relied on beltOff: the blank person with his own kit, no flag, no soldier\'s webbing', () => {
  const old = { name: 'Old knight', kind: 'human', archetype: 'knight', beltOff: true, kit: { primary: 'longsword', armour: 'plates', beltOff: true, gear: { armour: ['mail', 'breastplate'] } } };
  const A = normalizeAgent(old);
  assert.equal(A.kit.base, 'person', 'his archetype\'s kit is the blank person\'s');
  assert.equal('beltOff' in A, false, 'the flag gone');
  assert.equal('beltOff' in A.kit, false, 'from his kit too');
  assert.equal(A.kit.primary, 'longsword');
  assert.deepEqual(A.kit.gear.armour, ['mail', 'breastplate']);
  assert.equal(A.kit.medkit, undefined, 'his archetype\'s kit fills the rest (no rifleman\'s IFAK)');
  // (hidden soldier pieces an old record listed: gone)
  const H = fromOldKit({ name: 'K', archetype: 'samurai', hidden: ['carrier'], kit: { primary: 'katana', hide: ['sheath'] } });
  assert.equal('hidden' in H, false);
  assert.equal('hide' in H.kit, false);
  const { fig, kit } = figureOf(old);
  assert.equal(kit.base, 'person');
  assert.equal(fig.kitBase, 'person');
  assert.equal(fig.webbing, false, 'no soldier\'s webbing (the beltOff workaround not needed)');
});

test('an old pirate: the blank person with his flintlock in a holster of his own, as the library\'s pirate', () => {
  const old = copy(exampleAgent('pirate'));
  delete old.kit.base;
  delete old.kit.gear.pistol;
  delete old.kit.gear.holster;
  const A = normalizeAgent(old);
  assert.equal(A.kit.base, 'person');
  assert.equal(A.kit.primary, 'sabre');
  assert.equal(A.kit.sidearm, 'pistol');
  assert.deepEqual([A.kit.gear.pistol, A.kit.gear.holster], ['flintlock', 'belt'], 'stage 1\'s pistol and holster');
  assert.deepEqual([A.kit.gear.head, A.kit.gear.acc], ['hat', ['belt', 'earrings']], 'his own gear kept');
  const K = fullKit(A.role, A.kit);
  // (in the soldier's outfit his IFAK and canteen would be the soldier's olive pouches: left out, as the library's pirate)
  assert.equal(K.medkit, 'none', 'no soldier\'s IFAK pouch');
  assert.equal(K.water, 0, 'no soldier\'s canteen');
  assert.equal(K.helmet, false);
  assert.equal(K.sideMags, fullKit('rifleman', {}).sideMags, 'his pistol\'s rounds as before');
  const now = exampleAgent('pirate');
  assert.deepEqual([K.primary, K.sidearm, K.gear.pistol, K.gear.holster], [now.kit.primary, now.kit.sidearm, now.kit.gear.pistol, now.kit.gear.holster], 'as the library\'s pirate');
  // (another soldier-archetype person with a pistol: the leather holster, not the soldier's thigh box)
  const P = fromOldKit({ name: 'Gentleman', archetype: 'soldier', kit: { primary: 'rapier', sidearm: 'pistol', helmet: false, armour: 'none', pack: 'none' } });
  assert.equal(P.kit.gear.holster, RULES.holster);
  assert.equal(P.kit.gear.pistol, undefined, 'his pistol the 9 mm: only the pirate\'s is a flintlock');
});

test('an old civilian and an old crewman: the blank person with their everyday kit', () => {
  const civ = normalizeAgent({ name: 'Civilian', kind: 'human', archetype: 'soldier', kit: { primary: 'none', sidearm: 'none', armour: 'none', helmet: false, pack: 'none', radio: 'none', medkit: 'none', frag: 0, smoke: 0, flash: 0, knife: false, torch: false } });
  assert.equal(civ.kit.base, 'person');
  assert.equal(civ.kit.medkit, 'none', 'what he named his own');
  assert.equal(civ.kit.water, undefined, 'no soldier\'s canteen in the soldier\'s outfit');
  const K = fullKit(civ.role, civ.kit);
  for (const f of ['helmet', 'nvg', 'knife', 'torch']) assert.equal(K[f], false, `no soldier's ${f}`);
  assert.equal(K.pack, 'none');
  // (the frigate's seamen had kit null before stage 2: the seaman's kit, his knife his own)
  for (const [name, role] of [['Able seaman', 'seaman'], ['Topman', 'topman'], ['Gunner', 'gunner'], ["Ship's boy", 'boy']]) {
    const S = normalizeAgent({ name, kind: 'human', archetype: 'soldier', role, kit: null });
    const { [OLD_KITS_KEY]: v, ...kit } = S.kit;
    assert.equal(v, V);
    assert.deepEqual(kit, RULES.templates.crew, `${name}: the seaman's kit`);
  }
  // (a squad's machine gunner named Gunner, his kit his own: the soldier he is)
  assert.equal(fromOldKit({ name: 'Gunner', archetype: 'soldier', role: 'gunner', kit: { primary: 'mg' } }).kit.base, 'soldier');
  // (a man in an outfit of his own with a rifle: the blank person holding it, his ammunition kept)
  const own = fromOldKit({ name: 'Guard', archetype: 'soldier', looks: { garment: 'period' }, kit: { helmet: false } });
  assert.equal(own.kit.base, 'person');
  assert.equal(own.kit.primary, 'rifle', 'what he held');
  assert.equal(own.kit.mags, fullKit('rifleman', {}).mags, 'his magazines');
  assert.deepEqual([own.kit.medkit, own.kit.water], ['ifak', 1], 'his IFAK and water, carried unseen in his outfit');
  // (a group's member and a scene's man the same)
  const G = normalizeGroup({ name: 'Crew', kind: 'crew', members: [{ agent: 'Able seaman', count: 2, agentDef: { name: 'Able seaman', archetype: 'soldier', role: 'seaman', kit: null } }] });
  assert.equal(G.members[0].agentDef.kit.base, 'person');
});

test('broken old records load as the blank person, with a warning, never a throw', () => {
  for (const junk of ['junk', 42, true, ['a']]) {
    const [A, W] = warned(() => normalizeAgent(junk));
    assert.equal(A.kind, 'human', `${JSON.stringify(junk)}: a person`);
    assert.deepEqual(A.kit, BLANK_PERSON.kit, `${JSON.stringify(junk)}: the blank person's kit`);
    assert.ok(W.some((w) => /old save/.test(w)), `${JSON.stringify(junk)}: warned`);
  }
  for (const kit of ['x', 7, [1, 2]]) {
    const [A, W] = warned(() => normalizeAgent({ name: 'Bad kit', kind: 'human', kit }));
    assert.equal(A.kit.base, 'person', `kit ${JSON.stringify(kit)}: the blank person's`);
    assert.ok(W.length, 'warned');
  }
  const [U, W] = warned(() => normalizeAgent({ name: 'Robot', kind: 'human', archetype: 'cyborg', kit: { base: 'robot', primary: 'none', helmet: false, armour: 'none', pack: 'none' } }));
  assert.equal(U.kit.base, 'person', 'an unknown base and archetype: read by his kit');
  assert.equal(W.length, 2, 'both said');
  // (a scene with a broken man in its squad still reads)
  const [R] = warned(() => readSceneFile({ format: 'fireSim.scene', version: 1, name: 'Old', scene: { world: { size: [20, 8, 20] }, objects: [{ type: 'squad', params: { men: [{ name: 'A', archetype: 'soldier', kit: 'junk' }, null, 5] } }] } }));
  assert.equal(R.scene.objects[0].params.men[0].kit.base, 'person');
  assert.equal(R.scene.objects[0].params.men[1], null);
  // (the browser's library, a broken entry among them)
  const m = new Map([['fireSim.agents', JSON.stringify([{ name: 'Old', archetype: 'knight', kit: { primary: 'longsword' } }, 'junk'])]]);
  const [L] = warned(() => loadLibrary({ getItem: (k) => m.get(k) ?? null }));
  assert.equal(L.length, 2);
  assert.equal(L[0].kit.base, 'person');
});

test('it runs once: idempotent, and a kit it read is never decided again', () => {
  const olds = [
    { name: 'S', archetype: 'soldier', kit: { primary: 'rifle' } },
    { name: 'K', archetype: 'knight', beltOff: true, kit: { primary: 'longsword', beltOff: true } },
    { name: 'Pirate', archetype: 'soldier', kit: { primary: 'sabre', sidearm: 'pistol', helmet: false, armour: 'none', pack: 'none' } },
    { name: 'Topman', archetype: 'soldier', role: 'topman', kit: null },
  ];
  for (const o of olds) {
    const once = fromOldKit(o);
    assert.ok(isOldPerson(o), `${o.name}: old`);
    assert.ok(!isOldPerson(once), `${o.name}: new after`);
    assert.equal(fromOldKit(once), once, `${o.name}: the same object again`);
    assert.deepEqual(normalizeAgent(normalizeAgent(o)), normalizeAgent(o), `${o.name}: normalized twice the same`);
  }
  // (a kit stamped with the version but no base (a soldier's made whole by an editor): left as it is, not re-decided)
  const stamped = { name: 'Was a soldier', archetype: 'soldier', kit: { primary: 'none', helmet: false, armour: 'none', pack: 'none', [OLD_KITS_KEY]: V } };
  assert.ok(kitIsNew(stamped.kit));
  assert.equal(fromOldKit(stamped), stamped);
  assert.equal(oldKitBase(stamped), 'soldier');
  // (a scene read twice: nothing more to do the second time)
  const scene = { objects: [{ type: 'squad', params: { men: olds.map(copy) } }] };
  assert.equal(rebasePeople(scene), olds.length);
  assert.equal(rebasePeople(scene), 0);
});

test('new saves are unchanged: the library\'s files, the blank person, a kit that names its base', () => {
  const n = { name: 'Anna', kind: 'human', archetype: 'soldier', kit: { base: 'person', primary: 'none' } };
  assert.equal(fromOldKit(n), n, 'the same object');
  assert.equal(fromOldKit(BLANK_PERSON), BLANK_PERSON);
  const s = { name: 'Sol', kind: 'human', kit: { base: 'soldier', primary: 'rifle' } };
  assert.equal(fromOldKit(s), s);
  const dog = { name: 'Rex', kind: 'dog', kit: { gear: { vest: true } } };
  assert.equal(fromOldKit(dog), dog, 'a dog: as it is');
  assert.deepEqual(agentToMan(n).kit, n.kit);
  // every agent file reads as itself (and names its base)
  const dir = new URL('../public/examples/agents/', import.meta.url);
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.agent.json'))) {
    const R = readItemFile(readFileSync(new URL(f, dir), 'utf8'));
    const file = JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
    for (const [i, a] of (file.agents ?? []).entries()) {
      assert.deepEqual(normalizeAgent(a), a, `${f}: as written`);
      if (a.kind === 'human') assert.ok(kitIsNew(a.kit), `${f}: names its base`);
      assert.deepEqual(R.items[i], a, `${f}: read as written`);
    }
  }
});

test('the shipped examples are in the new form: no person without a base in agents, groups or scenes', () => {
  const root = new URL('../public/examples/', import.meta.url);
  const left = [];
  const walk = (u) => {
    for (const f of readdirSync(u)) {
      const p = new URL(f, u);
      if (statSync(p).isDirectory()) walk(new URL(`${f}/`, u));
      else if (f.endsWith('.json')) {
        const d = JSON.parse(readFileSync(p, 'utf8'));
        const seen = [];
        const look = (x) => {
          if (!x || typeof x !== 'object') return;
          if (!Array.isArray(x) && 'kit' in x && (x.kind === 'human' || (x.kind == null && 'archetype' in x)) && !kitIsNew(x.kit)) seen.push(x.name);
          for (const v of Object.values(x)) look(v);
        };
        look(d);
        if (seen.length) left.push(`${f}: ${seen.join(', ')}`);
      }
    }
  };
  walk(root);
  assert.deepEqual(left, [], 'every person names his base');
  // (the armoury's knights and the spell hall's magicians read by their archetype: the blank person)
  const read = (id) => readSceneFile(readFileSync(new URL(`scenes/${id}/${id}.scene.json`, root), 'utf8'));
  const men = read('armoury').scene.objects.flatMap((o) => o.params?.men ?? []);
  assert.ok(men.length >= 8);
  for (const m of men) assert.equal(m.kit.base, 'person', `${m.name}: the blank person`);
  const hall = read('spellHall').scene.objects.map((o) => o.params?.agent).filter(Boolean);
  assert.ok(hall.length >= 6);
  for (const a of hall) assert.equal(a.kit.base, 'person', `${a.name}: the blank person`);
});
