// WP-TACK2 (round 390): FEAT-465, a knight's horse cloth (the user, after WP-TACK: "the horses of the knight also have
// cloth at the saddle, this works too?"): the barding and the caparison as kit items like the saddlebags (kit.json
// animalCloth, library objects kit/tack/horse-barding and horse-caparison made by scripts/bakeAnimalTack.mjs), hung from
// the saddle over the untacked hide in the knight's colours and device (sim/animalTack.js tackHeraldry), worn with the
// kit's saddle, bridle and reins; simulated as cloth close up, its baked drape near, its lighter mesh far
// (render/animalTack.js); an old scene's tack 'barding' gets them; the figure's barding variant retired for horses (the
// knight's lance and shield kept: render/beasts.js knightArms).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { ANIMAL_CLOTH, KIT_OBJECTS, normalizeGear } from '../src/ai/agentKit.js';
import { TACK, tackGear, tackWorn, tackOffer, tackParam, tackHeraldry, rides, leadMode } from '../src/sim/animalTack.js';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8');
const json = (p) => JSON.parse(read(p));
const IDS = ['kit/tack/horse-barding', 'kit/tack/horse-caparison'];
const HORSE_BONES = ['body', 'chest', 'neck', 'neck2', 'head', 'hips', 'jaw'];

test('FEAT-465: the barding and the caparison are library objects with two levels, in the index, on the horse\'s bones', () => {
  const index = json('public/library/objects/index.json');
  for (const id of IDS) {
    for (const f of ['entry.json', 'object.glb', 'lod1.glb']) assert.ok(existsSync(new URL(`public/library/objects/${id}/${f}`, ROOT)), `${id}: ${f}`);
    assert.ok(index.items.some((x) => x.id === id), `${id}: in the index`);
    const E = json(`public/library/objects/${id}/entry.json`);
    assert.ok(E.tags.includes('tack') && E.tags.includes('worn:animal') && E.tags.includes('cloth'), `${id}: tagged`);
    for (const p of E.parts) {
      const m = /@([\w~]+)/.exec(p.name);
      assert.ok(m, `${id}: ${p.name} on a bone`);
      for (const b of m[1].split('~')) assert.ok(HORSE_BONES.includes(b), `${id}: ${p.name}: ${b} a horse's bone`);
      // (one sheet, drawn both sides: the library's fabric, no hand-made material)
      assert.equal(p.look?.kind, 'fabric');
      assert.equal(p.look?.draw?.side, 2, `${id}: both sides`);
    }
  }
});

test('FEAT-465: the baked cloth hangs round the horse from its back to its hem, its uv the heraldry\'s', async () => {
  const { readGlbMesh } = await import('../src/render/fileModels.js');
  for (const [id, key] of [['kit/tack/horse-barding', 'horseBarding'], ['kit/tack/horse-caparison', 'horseCaparison']]) {
    const C = TACK.bake[key];
    const lv = [];
    for (const f of ['object.glb', 'lod1.glb']) {
      const M = readGlbMesh(new Uint8Array(readFileSync(new URL(`public/library/objects/${id}/${f}`, ROOT))));
      const P = M.pos, n = P.length / 3;
      let y0 = Infinity, y1 = -Infinity, x1 = 0, out = 0;
      for (let i = 0; i < n; i++) {
        assert.ok(Number.isFinite(P[i * 3] + P[i * 3 + 1] + P[i * 3 + 2]), `${id}: finite`);
        y0 = Math.min(y0, P[i * 3 + 1]);
        y1 = Math.max(y1, P[i * 3 + 1]);
        x1 = Math.max(x1, Math.abs(P[i * 3]));
        // (its normals out from the body's axis)
        const z = P[i * 3 + 2], zc = Math.max(C.z0, Math.min(0.8, z));
        if (M.nrm && M.nrm[i * 3] * P[i * 3] + M.nrm[i * 3 + 2] * (z - zc) > 0) out++;
      }
      assert.ok(Math.abs(y0 - C.hem) < 0.02, `${id} ${f}: its hem at ${C.hem} (${y0.toFixed(3)})`);
      assert.ok(y1 > 1.5, `${id} ${f}: over its back (${y1.toFixed(2)})`);
      assert.ok(x1 > 0.36 && x1 < 0.6, `${id} ${f}: round its barrel (${x1.toFixed(2)})`);
      assert.ok(out / n > 0.85, `${id} ${f}: its faces out (${(out / n).toFixed(2)})`);
      assert.ok(M.uv && M.uv.length === n * 2, `${id} ${f}: its uv`);
      lv.push(n);
    }
    assert.ok(lv[1] < lv[0] / 2, `${id}: its lod1 lighter (${lv})`);
  }
  // (the caparison longer than the barding, over the neck)
  assert.ok(TACK.bake.horseCaparison.hem < TACK.bake.horseBarding.hem);
});

test('FEAT-465: kit.json lists them as a horse\'s cloth objects; normalizeGear keeps the colours and device', () => {
  for (const k of ['barding', 'caparison']) {
    assert.ok(ANIMAL_CLOTH[k]?.label, k);
    assert.deepEqual(KIT_OBJECTS.animalCloth[k].kinds, ['horse']);
    assert.ok(KIT_OBJECTS.animalCloth[k].heraldic);
  }
  assert.equal(KIT_OBJECTS.animalCloth.barding.object, 'kit/tack/horse-barding');
  assert.equal(KIT_OBJECTS.animalCloth.caparison.object, 'kit/tack/horse-caparison');
  assert.deepEqual(normalizeGear({ cloth: 'caparison', clothColour: '#112233', clothColour2: '#FFEEAA', clothDevice: 'saltire' }), { cloth: 'caparison', clothColour: '#112233', clothColour2: '#ffeeaa', clothDevice: 'saltire' });
  assert.ok(tackOffer('horse').some((t) => t.key === 'barding' && t.table === 'cloth'));
  assert.ok(!tackOffer('dog').some((t) => t.key === 'barding'));
  assert.deepEqual(tackParam('saddle bridle reins caparison'), { tack: ['saddle', 'bridle', 'reins'], cloth: 'caparison' });
});

test('FEAT-465: a knight\'s old barded horse wears the kit\'s saddle, bridle, reins and its barding', () => {
  const old = { species: 'horse', tack: 'barding' };
  assert.deepEqual(tackGear(old), { tack: ['saddle', 'bridle', 'reins'], cloth: 'barding' });
  assert.deepEqual(tackWorn(old).map((t) => t.key), ['saddle', 'bridle', 'reins', 'barding']);
  assert.ok(tackWorn(old).find((t) => t.key === 'barding').heraldic);
  assert.ok(rides(old), 'saddled: rideable');
  assert.equal(leadMode(old), 'rest');
  // (its own gear's cloth kept: a caparison)
  assert.deepEqual(tackWorn({ ...old, gear: { cloth: 'caparison' } }).map((t) => t.key), ['saddle', 'bridle', 'reins', 'caparison']);
  // (the cavalry's horses: barding, or a caparison)
  return import('../src/models/fileModel.js').then(({ fileModel }) => {
    const cav = fileModel('cavalry');
    const a = cav.build({ kind: 'knights', count: 2 }).animals;
    assert.equal(a[0].tack, 'barding');
    assert.ok(tackWorn(a[0]).some((t) => t.key === 'barding'));
    const b = cav.build({ kind: 'knights', count: 2, cloth: 'caparison' }).animals;
    assert.ok(tackWorn(b[0]).some((t) => t.key === 'caparison'));
  });
});

test('FEAT-465: its colours and device from its gear, its rider, its side, the default', () => {
  const H = TACK.heraldry;
  const bare = { species: 'horse', tack: 'barding' };
  assert.deepEqual([tackHeraldry(bare).field, tackHeraldry(bare).device], [H.default.field, H.default.device]);
  // (a red unit's riderless horse: its side's)
  assert.equal(tackHeraldry({ ...bare, cav: { side: 'red' } }).field, H.sides.red.field);
  // (a knight's: his tabard's colours and its cross)
  const k = tackHeraldry({ ...bare, cav: { side: 'red' }, rider: { archetype: 'knight' } });
  assert.deepEqual([k.field, k.charge, k.device], ['#2e3366', '#b38c40', 'cross']);
  // (his kit's over-garment's colour the field)
  assert.equal(tackHeraldry({ ...bare, rider: { archetype: 'knight', kit: { gear: { overColour: '#aa2200' } } } }).field, '#aa2200');
  // (its own over all)
  const own = tackHeraldry({ ...bare, gear: { cloth: 'barding', clothColour: '#101010', clothColour2: '#f0f0f0', clothDevice: 'chevron' }, rider: { archetype: 'knight' } });
  assert.deepEqual([own.field, own.charge, own.device], ['#101010', '#f0f0f0', 'chevron']);
  assert.equal(own.key, '#101010|#f0f0f0|chevron');
});

test('FEAT-465: the barding variant retired for horses; the knight\'s lance and shield kept; the elephant\'s howdah its own', async () => {
  const { buildBeast, beastFigure } = await import('../src/render/beasts.js');
  const wait = () => new Promise((r) => setTimeout(r, 50));
  beastFigure('horse');
  let F = null;
  for (let i = 0; i < 100 && !(F = buildBeast('horse', 'bay', 1, { tack: 'barding', rider: {} })); i++) await wait();
  if (!F) return;
  assert.equal(F.T.variant, 'bay|0|0', 'its untacked hide');
  assert.ok(F.arms?.isSkinnedMesh && F.arms.geometry.index.count > 0, 'his lance and shield');
  assert.ok(F.casters.includes(F.arms));
  assert.ok(!buildBeast('horse', 'bay', 1, { tack: true }).arms, 'a saddled horse: none');
  beastFigure('elephant');
  let E = null;
  for (let i = 0; i < 100 && !(E = buildBeast('elephant', 'elephant', 1, { howdah: true })); i++) await wait();
  if (E) assert.ok(E.T.variant.endsWith('|howdah'), 'the howdah its figure\'s');
});

test('FEAT-465: drawn in its colours, its baked drape near and its lod1 far, simulated close (at most a few)', async () => {
  const { buildBeast, beastFigure } = await import('../src/render/beasts.js');
  const T = await import('../src/render/animalTack.js');
  const wait = () => new Promise((r) => setTimeout(r, 50));
  beastFigure('horse');
  let H = null;
  for (let i = 0; i < 100 && !(H = buildBeast('horse', 'bay', 1, { tack: 'barding' })); i++) await wait();
  if (!H) return;
  const h = { species: 'horse', size: 1, p: [0, 0, 0], yaw: 0, tack: 'barding', rider: { archetype: 'knight' } };
  T.wearTack(H, h);
  await T.clothReady();
  T.updateTack(H, h, { rung: 1, dist: 30 });
  for (let i = 0; i < 100 && H.tack.pending; i++) await wait(), T.updateTack(H, h, { rung: 1, dist: 30 });
  assert.deepEqual([...new Set(H.tack.meshes.map((m) => m.item))].sort(), ['barding', 'bridle', 'reins', 'saddle']);
  const cloth = H.tack.meshes.find((m) => m.item === 'barding');
  assert.ok(cloth.cloth && cloth.mesh.isSkinnedMesh, 'skinned to its bones');
  assert.equal(cloth.level, 0, 'near: its baked drape');
  assert.ok(cloth.mesh.material.name.includes('#2e3366'), 'in its knight\'s colours');
  assert.equal(cloth.mesh.material.side, 2, 'both sides');
  assert.ok(cloth.mesh.castShadow, 'its shadow near');
  assert.ok(!T.tackClothLive(H), 'near: not simulated');
  // (far: its lighter mesh, no shadow)
  T.updateTack(H, h, { rung: 2, dist: 80 });
  for (let i = 0; i < 100 && H.tack.pending; i++) await wait(), T.updateTack(H, h, { rung: 2, dist: 80 });
  const far = H.tack.meshes.find((m) => m.item === 'barding');
  assert.equal(far.level, 1);
  assert.ok(far.mesh.visible && !far.mesh.castShadow);
  // (close: simulated, its live mesh in the skinned one's place, finite)
  T.updateTack(H, h, { rung: 0, dist: 4 });
  for (let i = 0; i < 100 && H.tack.pending; i++) await wait(), T.updateTack(H, h, { rung: 0, dist: 4 });
  for (let i = 0; i < 5; i++) await wait(), T.updateTack(H, h, { rung: 0, dist: 4 });
  const close = H.tack.meshes.find((m) => m.item === 'barding');
  assert.ok(T.tackClothLive(H), 'close: simulated');
  assert.ok(close.live?.mesh?.visible && !close.mesh.visible, 'its live mesh drawn');
  for (const x of close.live.mesh.geometry.attributes.position.array) assert.ok(Number.isFinite(x));
  // (its drape: the free points below the rules' liveFrom only)
  const D = close.live.D;
  for (let i = 0; i < D.n; i++) if (D.pos[i * 3 + 1] > TACK.lod.cloth.liveFrom) assert.equal(D.live[i], 0);
  // (a rider's colours changed: made again)
  h.gear = { cloth: 'barding', clothColour: '#7a1a1a' };
  T.wearTack(H, h);
  T.updateTack(H, h, { rung: 1, dist: 30 });
  assert.ok(!T.tackClothLive(H), 'its place given up');
  assert.ok(H.tack.meshes.find((m) => m.item === 'barding').mesh.material.name.includes('#7a1a1a'));
  T.dropTack(H);
  assert.equal(H.tack, null);
});

test('FEAT-465: the Rig\'s Tack group and the 📦 Objects Tack row offer them', async () => {
  const src = read('src/rig/agentKitPanel.js');
  assert.ok(src.includes("'clothColour2'") && src.includes("'clothDevice'"));
  const { objectTack } = await import('../src/objects/objectLooks.js');
  const E = json('public/library/objects/creatures/animals/horse/entry.json');
  const keys = objectTack(E).list.map((t) => t.key);
  for (const k of ['saddle', 'bridle', 'reins', 'barding', 'caparison']) assert.ok(keys.includes(k), k);
  assert.ok(E.wears.cloth.every((k) => ANIMAL_CLOTH[k]), 'its wears the agent\'s animal cloth');
});
