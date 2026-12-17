// FEAT-200 (PLAN3 GY): the hoofed animals and the fox drawn from their figure files (objects/figureFile.js,
// public/library/objects/example-<species>/figure.glb), not built by code (render/beasts.js reads them).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SPECIES } from '../src/models/animal.js';
import { readFigure, writeFigure, checkFigure, FIGURE_FORMAT } from '../src/objects/figureFile.js';
import { buildBeast, poseBeast, beastFigure, BEAST_SPECIES, beastObjectId } from '../src/render/beasts.js';

const file = (id, name) => new Uint8Array(readFileSync(new URL(`../public/library/objects/${id}/${name}`, import.meta.url)));

test('a figure file reads back as written: its bones, its attributes to the bit, an array shared once', () => {
  const pos = Float32Array.from([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const hair = Float32Array.from([0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9]);
  const g = (col) => ({ attributes: { position: { array: pos, itemSize: 3 }, color: { array: col, itemSize: 3 }, aHair: { array: hair, itemSize: 3 }, skinIndex: { array: Uint16Array.from([0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]), itemSize: 4 }, skinWeight: { array: Float32Array.from([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]), itemSize: 4 } }, index: { array: Uint16Array.from([0, 1, 2]) } });
  const bones = [{ name: 'body', parent: null, pos: [0, 1, 0] }, { name: 'head', parent: 'body', pos: [0, 1.5, 0.5] }];
  const bytes = writeFigure({ name: 't', bones, geometries: { a: g(Float32Array.from({ length: 9 }, () => 0.5)), b: g(Float32Array.from({ length: 9 }, () => 0.25)) }, data: { variants: { x: { hide: 'a', plain: 'b' } }, default: 'x' } });
  const F = readFigure(bytes);
  assert.equal(F.data.format, FIGURE_FORMAT);
  assert.deepEqual(F.bones, bones);
  assert.deepEqual([...F.geometries.a.attributes.aHair.array], [...hair]);
  assert.equal(F.geometries.b.attributes.color.array[0], 0.25);
  // (the positions the same in both: one array)
  assert.equal(F.geometries.a.attributes.position.array, F.geometries.b.attributes.position.array);
  assert.deepEqual(checkFigure(bytes), []);
  assert.ok(checkFigure(bytes.slice(0, 40)).length, 'a broken file is said to be');
});

test('every hoofed one and the fox has its figure file beside its library object, whole, its variants each coat, sex and tack', () => {
  for (const sp of BEAST_SPECIES) {
    const id = beastObjectId(sp);
    const bytes = file(id, 'figure.glb');
    assert.deepEqual(checkFigure(bytes), [], sp);
    const F = readFigure(bytes);
    const S = SPECIES[sp];
    for (const c of S.coats) assert.ok(F.data.variants[`${c}|0|0`], `${sp} ${c}`);
    if (S.male) assert.ok(F.data.variants[`${S.coats[0]}|1|0`], `${sp} male`);
    assert.ok(F.bones.length >= 29, `${sp} its skeleton`);
    // (the library's entry knows it: it goes with the object)
    const E = JSON.parse(readFileSync(new URL(`../public/library/objects/${id}/entry.json`, import.meta.url), 'utf8'));
    assert.ok(E.files.some((f) => f.name === 'figure.glb'), `${sp}: figure.glb in its entry`);
    assert.ok(E.lod?.levels?.length, `${sp}: its levels`);
  }
  assert.ok(readFigure(file('creatures/animals/horse', 'figure.glb')).data.variants['bay|0|barding'], 'a knight’s barded horse');
  assert.ok(readFigure(file('creatures/animals/elephant', 'figure.glb')).data.variants['elephant|0|howdah'], 'the war elephant’s howdah');
});

test('the renderer draws the file: the hide and the plain parts are its geometries, shared by every one of a variant', () => {
  const fig = beastFigure('horse');
  assert.ok(fig, 'read at once in node');
  const a = buildBeast('horse', 'chestnut', 1, { tack: 'saddle', seed: 0.2 });
  const b = buildBeast('horse', 'chestnut', 1.1, { tack: 'saddle', seed: 0.7 });
  const V = fig.data.variants['chestnut|0|saddle'];
  assert.equal(a.T.lods[0].attributes.position.array, fig.geometries[V.hide].attributes.position.array, 'its hide the file’s');
  assert.equal(a.T.plainGeo.attributes.position.array, fig.geometries[V.plain].attributes.position.array, 'its plain parts the file’s');
  assert.equal(a.T, b.T, 'one template a variant');
  assert.equal(a.T.lods[0].instanceCount, fig.data.look.shells, 'its shells of fur by the file’s look');
  // (a coat it has not: its species' first; a tack it has not: none)
  assert.equal(buildBeast('deer', 'nonsense', 1, {}).T.variant, 'redDeer|0|0');
  assert.equal(buildBeast('cattle', 'holstein', 1, { tack: 'saddle' }).T.variant, 'holstein|0|0');
  // posed as before: a grazer's head down, finite
  for (const sp of BEAST_SPECIES) {
    const F = buildBeast(sp, undefined, 1, {});
    poseBeast(F, { species: sp, anim: 'walk', speed: 1.4 }, 1, 0.02);
    F.root.updateMatrixWorld(true);
    for (const o of Object.values(F.b)) assert.ok(o.matrixWorld.elements.every(Number.isFinite), sp);
  }
});

test('their files are the source: checked as files (objects/fileCheck.js, their figures too), not made by code', async () => {
  const { checkObjectFiles } = await import('../src/objects/fileCheck.js');
  const { CODE_OBJECT_EXAMPLES } = await import('../src/objects/codeObjects.js');
  const { readFile } = await import('node:fs/promises');
  const dir = new URL('../public/library/objects/', import.meta.url);
  const read = (id, n) => readFile(new URL(`${id}/${n}`, dir)).then((b) => new Uint8Array(b)).catch(() => null);
  const index = JSON.parse(await readFile(new URL('index.json', dir), 'utf8'));
  for (const id of BEAST_SPECIES.map(beastObjectId)) {
    assert.deepEqual(await checkObjectFiles(read, id, index), [], id);
    assert.ok(index.items.find((x) => x.id === id).files.includes('figure.glb'), `${id}: its figure in the index`);
    assert.ok(!CODE_OBJECT_EXAMPLES.some((r) => r.id === id), `${id}: no recipe builds it`);
  }
  // (a broken figure is caught)
  const bad = async (id, n) => (n === 'figure.glb' ? new Uint8Array(64) : read(id, n));
  assert.ok((await checkObjectFiles(bad, 'creatures/animals/fox', index)).some((w) => w.includes('figure.glb')));
});
