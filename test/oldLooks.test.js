import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fromOldLooks, hasOldLooks, OLD_LOOK_KEYS } from '../src/ai/oldLooks.js';
import { normalizeAgent, LOOKS, LOOK_GROUPS } from '../src/ai/agents.js';
import { outfitEntry } from '../src/people/kit/outfits.js';
import RULES from '../src/files/rules/oldLooks.json' with { type: 'json' };

// FEAT-273 (WP-OLDLOOKS, round 223): the older clothing looks (a civilian's clothing colour over the uniform, the knight's
// chains, the rifleman's rope) are real garments and objects: a shirt and trousers by patterns in that colour (the
// library's kit/garments/shirt and trousers), the kit's mail (kit/armour/mail), a rope coil worn as kit (kit/tools/rope);
// the examples moved onto them and the old fields and the code that drew them gone.

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.json') ? [path.join(d, e.name)] : []));

test('a clothing colour over the uniform: a shirt and trousers in it; over clothes of his own, too little or on another outfit: dropped', () => {
  const civ = fromOldLooks({ name: 'C', archetype: 'soldier', looks: { outfit: '#6A4F3A', outfitAmount: 1, skin: 'dark' } });
  assert.deepEqual(civ.looks.cloth.g.map((g) => [g.t, g.col]), [['shirt', '#6a4f3a'], ['trousers', '#6a4f3a']]);
  assert.equal(civ.looks.skin, 'dark');
  for (const k of OLD_LOOK_KEYS) assert.ok(!(k in civ.looks), k);
  // (normalized, he is a man in that shirt and trousers by patterns)
  const N = normalizeAgent({ name: 'C', looks: { outfit: '#6a4f3a', outfitAmount: 1 } });
  assert.deepEqual(N.looks.cloth.g.map((g) => [g.t, g.col]), [['shirt', '#6a4f3a'], ['trousers', '#6a4f3a']]);
  // (his own garments say his colours)
  const own = { v: 1, g: [{ t: 'tshirt', col: '#3c4148' }] };
  assert.deepEqual(fromOldLooks({ looks: { outfit: '#6a4f3a', outfitAmount: 1, cloth: own } }).looks.cloth, own);
  assert.equal(fromOldLooks({ looks: { outfit: '#4d5a2e', outfitAmount: RULES.outfit.min / 2 } }).looks.cloth, undefined, 'a tint, not his clothes');
  assert.equal(fromOldLooks({ archetype: 'knight', looks: { outfit: '#8a1c1c', outfitAmount: 0.7 } }).looks.cloth, undefined, 'the knight keeps his tabard');
  assert.equal(fromOldLooks({ looks: { outfit: '#5b6347', outfitAmount: 0 } }).looks.cloth, undefined);
});

test('the chains his mail (over the plate he is deployed in); the rope a coil worn as kit; an animal only loses the fields', () => {
  const K = fromOldLooks({ name: 'K', archetype: 'knight', kit: { primary: 'longsword', armour: 'plates' }, looks: { chains: true, ropes: false } });
  const plate = outfitEntry('knight').gear.armour;
  assert.ok(plate.length >= 1);
  for (const a of [...plate, 'mail']) assert.ok(K.kit.gear.armour.includes(a), a);
  assert.equal(K.kit.primary, 'longsword');
  assert.equal(K.kit.armour, 'plates');
  // (his own layers: the mail added to them)
  const S = fromOldLooks({ kit: { gear: { armour: ['gambeson'] } }, looks: { chains: true } });
  assert.deepEqual(S.kit.gear.armour, ['gambeson', 'mail']);
  assert.deepEqual(fromOldLooks({ kit: { gear: { armour: ['mail'] } }, looks: { chains: true } }).kit.gear.armour, ['mail'], 'not twice');
  const R = fromOldLooks({ kit: { primary: 'rifle' }, looks: { ropes: true, chains: false } });
  assert.deepEqual(R.kit.gear.tools, [{ id: 'rope', at: 'belt' }]);
  assert.equal(R.kit.gear.armour, undefined);
  // (false: nothing added; the fields gone)
  const F = fromOldLooks({ kit: { primary: 'rifle' }, looks: { ropes: false, chains: false, outfit: '#5b6347', outfitAmount: 0 } });
  assert.deepEqual(F.kit, { primary: 'rifle' });
  assert.deepEqual(F.looks, {});
  const cat = fromOldLooks({ kind: 'animal', looks: { outfit: '#5b6347', outfitAmount: 0, chains: true, ropes: true } });
  assert.deepEqual(cat.looks, {});
  assert.equal(cat.kit, undefined);
  // (none: the same object)
  const plain = { looks: { skin: 'tan' } };
  assert.equal(fromOldLooks(plain), plain);
  assert.equal(hasOldLooks(plain), false);
});

test('the old looks are gone: not among the Looks, in no example file, read by no code but the move', () => {
  for (const k of OLD_LOOK_KEYS) assert.ok(!(k in LOOKS), `LOOKS.${k}`);
  assert.ok(!LOOK_GROUPS.flatMap(([, ks]) => ks).some((k) => OLD_LOOK_KEYS.includes(k)));
  const left = [];
  for (const d of ['public/examples', 'test/fixtures'])
    for (const f of walk(path.join(ROOT, d))) {
      const t = fs.readFileSync(f, 'utf8');
      if (!/outfitAmount|"chains": *(true|false)|"ropes": *(true|false)/.test(t)) continue;
      const visit = (o) => (Array.isArray(o) ? o.some(visit) : o && typeof o === 'object' ? hasOldLooks(o) || Object.values(o).some(visit) : false);
      if (visit(JSON.parse(t))) left.push(path.relative(ROOT, f));
    }
  assert.deepEqual(left, [], 'files still carrying the old looks');
  // (the code: no reader of them left; the move itself and the side's colour excepted)
  const readers = [];
  const js = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? js(path.join(d, e.name)) : e.name.endsWith('.js') ? [path.join(d, e.name)] : []));
  for (const f of js(path.join(ROOT, 'src'))) {
    if (f.endsWith(path.join('ai', 'oldLooks.js'))) continue;
    const t = fs.readFileSync(f, 'utf8');
    if (/outfitAmount|L\??\.chains\b|L\??\.ropes\b|looks\??\.(chains|ropes|outfit)\b/.test(t)) readers.push(path.relative(ROOT, f));
  }
  assert.deepEqual(readers, []);
});

test('the examples in their new clothes: the knight in mail, the rifleman with his rope coil, each a library object that is there', () => {
  const read = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, 'public', p), 'utf8'));
  const knight = read('examples/agents/knight.agent.json').agents[0];
  assert.ok(knight.kit.gear.armour.includes('mail'));
  for (const a of outfitEntry('knight').gear.armour) assert.ok(knight.kit.gear.armour.includes(a), `his ${a} kept`);
  const rifleman = read('examples/agents/rifleman.agent.json').agents[0];
  assert.deepEqual(rifleman.kit.gear.tools, [{ id: 'rope', at: 'belt' }]);
  const team = read('examples/groups/sniper-team.group.json').deps.agents.find((a) => a.name === 'Rifleman');
  assert.deepEqual(team.kit.gear.tools, [{ id: 'rope', at: 'belt' }], 'the sniper team\'s rifleman too');
  // (the civilians kept their own clothes: the colour that was over them is their shirt's already)
  const civ = read('examples/agents/civilian.agent.json').agents[0];
  assert.ok(civ.looks.cloth.g.some((g) => g.col === '#6a4f3a'));
  // (the objects they are)
  for (const id of ['kit/garments/shirt', 'kit/garments/trousers', 'kit/armour/mail', 'kit/tools/rope', ...RULES.outfit.garments.map((g) => g.object)])
    assert.ok(fs.existsSync(path.join(ROOT, 'public/library/objects', id, 'entry.json')), id);
  // (a file's agent is already sound: normalized again it is itself)
  for (const a of [knight, rifleman]) assert.deepEqual(normalizeAgent(a), a, a.name);
});
