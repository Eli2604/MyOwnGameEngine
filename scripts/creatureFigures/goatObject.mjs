#!/usr/bin/env node
/**
 * The goat's 📦 library object (WP-GOAT) made from its figure (makeGoat.mjs), as the hoofed beasts' were made from theirs
 * (GY, objects/figureObjects.js beastObject, deleted once their files were the source): public/library/objects/
 * creatures/animals/goat/ — the figure beside it (figure.glb: what the world draws), its default variant at rest its
 * mesh (object.glb, its colours by vertex as the world draws them; regions by the bones its vertices follow: the body,
 * neck, head, legs, tail, the plain parts each by its bone too), its levels (lod1, lod2: the sheep's recipes), a
 * four-legged skeleton fitted to it (objects/rigFit.js, its gait the sheep's), its pieces, part physics and head, body
 * and leg hit zones; its species, its coats each with its groom (bodies/goat.body.json groom over its breeds' colours,
 * src/files/rules/goat.json) and its groomFlow. No picture: the lead bakes its thumb.
 *
 *   node scripts/creatureFigures/goatObject.mjs [figure.glb]   (default: the one already beside the object)
 *
 * Run once (2026-12-25): the entry and its files are the source after; then node scripts/codeObjects.mjs --check.
 */
import { copyFile, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ROOT } from './lib.mjs';
import { LIBRARY_DIR, INDEX_FORMAT } from '../devObjects.mjs';

const ID = 'creatures/animals/goat';
const base = (...p) => join(ROOT, ...LIBRARY_DIR, ...p);
const FIG = process.argv[2] ?? base(ID, 'figure.glb');

const { ModelStore } = await import('../../src/objects/modelStore.js');
const { saveDesign, saveLod } = await import('../../src/objects/library.js');
const { readFigure } = await import('../../src/objects/figureFile.js');
const { fitQuadruped } = await import('../../src/objects/rigFit.js');
const { centreOnBase } = await import('../../src/objects/meshBuild.js');
const { SPECIES, COATS } = await import('../../src/files/creatures.js');
const BODY = JSON.parse(await readFile(join(ROOT, 'scripts/creatureFigures/bodies/goat.body.json'), 'utf8'));

const sRGB = (v) => Math.round(Math.max(0, Math.min(1, v)) ** (1 / 2.2) * 255);
const hexGamma = (c) => '#' + c.map((v) => sRGB(v).toString(16).padStart(2, '0')).join('');
const rgbHex = (c) => `#${c.map((v) => Math.round(Math.min(Math.max(v, 0), 1) * 255).toString(16).padStart(2, '0')).join('')}`;
const mix = (a, b, t) => a.map((v, k) => v + (b[k] - v) * t);

/* ------------------------------------------------ the mesh of a variant (as objects/figureObjects.js figureMesh) */
const PART = (bone) => (/^(L|R)(F|H)\d$/.test(bone) ? 'Legs' : /^tail/.test(bone) ? 'Tail' : /^(head|jaw|ear)/.test(bone) ? 'Head' : /^neck/.test(bone) ? 'Neck' : 'Body');
function figureMesh(fig, variant) {
  const V = fig.data.variants[variant];
  const P = [], C = [], I = [], R = [];
  const regions = [], regOf = new Map(), sums = [];
  for (const key of [V.hide, V.plain]) {
    const G = fig.geometries[key];
    const plain = /^plain\b/.test(key);
    const pos = G.attributes.position.array, col = G.attributes.color.array, si = G.attributes.skinIndex.array, sw = G.attributes.skinWeight.array;
    const b0 = P.length / 3, n = pos.length / 3;
    const vreg = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      P.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
      C.push(col[i * 3], col[i * 3 + 1], col[i * 3 + 2]);
      let best = 0;
      for (let j = 1; j < 4; j++) if (sw[i * 4 + j] > sw[i * 4 + best]) best = j;
      const part = PART(fig.bones[si[i * 4 + best]]?.name ?? '');
      const k = `${part}|${plain ? 1 : 0}`;
      if (!regOf.has(k)) (regOf.set(k, regions.length), regions.push({ name: part, plain }), sums.push([0, 0, 0, 0]));
      vreg[i] = regOf.get(k);
    }
    const idx = G.index.array;
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t], b = idx[t + 1], c = idx[t + 2];
      I.push(b0 + a, b0 + b, b0 + c);
      const r = vreg[a];
      R.push(r);
      for (const v of [a, b, c]) (sums[r][0] += C[(b0 + v) * 3]), (sums[r][1] += C[(b0 + v) * 3 + 1]), (sums[r][2] += C[(b0 + v) * 3 + 2]), sums[r][3]++;
    }
  }
  const named = regions.map((r, k) => {
    const S = sums[k];
    const same = regions.slice(0, k).filter((q) => q.name === r.name).length;
    return { name: r.plain ? `${r.name} (${same ? 'plain ' + (same + 1) : 'plain'})` : same ? `${r.name} ${same + 1}` : r.name, color: hexGamma([S[0] / S[3], S[1] / S[3], S[2] / S[3]]), material: r.plain ? 'bone' : 'skin', part: r.name };
  });
  return { pos: Float32Array.from(P), idx: Uint32Array.from(I), reg: Uint8Array.from(R), regions: named, col: Float32Array.from(C), uv: null, texture: null };
}

/* ------------------------------------------------ the object */
const bytes = new Uint8Array(await readFile(FIG));
const fig = readFigure(bytes);
const S = SPECIES.goat;
const m = figureMesh(fig, fig.data.default);
// (its mesh centred on its base, then its skeleton fitted to it there: the rig in the mesh's own frame, objects/fileCheck.js rigOffMesh)
centreOnBase(m);
const rig = fitQuadruped(m.pos, { forward: '+z', like: 'goat' }); // (its own gait, FEAT-215 WP-BEASTGAIT)
const s = S.shoulder, B = rig.bones;
const at = (x, y, z) => [+x.toFixed(3), +y.toFixed(3), +z.toFixed(3)];
const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
for (let i = 0; i < m.pos.length; i += 3) for (let c = 0; c < 3; c++) (lo[c] = Math.min(lo[c], m.pos[i + c])), (hi[c] = Math.max(hi[c], m.pos[i + c]));
const L = hi[2] - lo[2], W = hi[0] - lo[0];
const RIGID = { role: 'body', body: 'rigid', wind: 'none', stiffness: 1, hit: 'normal', bounce: 0.1, friction: 0.6, damping: 0 };
const TAIL = { role: 'tail', body: 'soft', wind: 'flutter', stiffness: 0.3, hit: 'normal', bounce: 0.3, friction: 0.7, damping: 0.3 };
const piece = (name, material, phys) => {
  const idx = m.regions.map((r, k) => (r.part === name ? k : -1)).filter((k) => k >= 0);
  return idx.length ? { id: `piece-${name.toLowerCase()}`, name, regions: idx, material, phys, tags: [] } : null;
};
const pieces = [piece('Body', 'skin', RIGID), piece('Neck', 'skin', RIGID), piece('Head', 'skin', RIGID), piece('Legs', 'skin', RIGID), piece('Tail', 'cotton', TAIL)].filter(Boolean);
m.regions = m.regions.map(({ part: _p, ...r }) => r);
const hitZones = [
  { id: 'zone-body', name: 'Body', shape: 'sphere', center: at(B.body[0], B.body[1], B.body[2]), size: [+(W * 0.9).toFixed(3), +(s * 0.7).toFixed(3), +(L * 0.5).toFixed(3)], multiplier: 1.0, hp: Math.max(30, Math.round(S.kg * 0.45)), effect: 'blood', linkedPart: 'Body' },
  { id: 'zone-head', name: 'Head', shape: 'sphere', center: at(B.head[0], B.head[1], B.head[2]), size: [+(s * 0.3).toFixed(3), +(s * 0.32).toFixed(3), +(s * 0.45).toFixed(3)], multiplier: 2.0, hp: Math.max(10, Math.round(S.kg * 0.12)), effect: 'fatal', linkedPart: 'Head' },
  { id: 'zone-legs', name: 'Legs', shape: 'box', center: at(0, s * 0.28, 0), size: [+(W * 0.7).toFixed(3), +(s * 0.56).toFixed(3), +(L * 0.45).toFixed(3)], multiplier: 1.4, hp: Math.max(15, Math.round(S.kg * 0.15)), effect: 'slow', linkedPart: 'Legs' },
];

/** A coat's groom (its regions' numbers the body file's, their colours its breed's). */
function groomOf(coatName) {
  const c = COATS[coatName], M = c.marks ?? {};
  const src = { base: c.base, belly: c.belly, dark: c.stripe, mane: c.mane };
  const regions = {};
  for (const [r, g] of Object.entries(BODY.groom.regions)) {
    const col = mix(src[g.from] ?? c.base, c.stripe, Math.min(1, (M[g.mark] ?? 0) * (g.markK ?? 1)));
    regions[r] = { len: g.len, dens: g.dens, clump: g.clump, curl: g.curl, lie: g.lie, root: rgbHex(col), tip: rgbHex(col.map((v) => v * BODY.groom.tipShade)), pattern: 'none' };
  }
  return { v: 1, regions };
}
const coats = Object.fromEntries(S.coats.map((k) => [k, { label: `Goat — ${COATS[k].label ?? k}`, groom: groomOf(k) }]));

const store = new ModelStore();
const entry = {
  id: ID,
  name: 'Goat',
  tags: ['goat', 'animal', 'creature', 'rigged'],
  category: 'From the code: creatures',
  kind: 'creature',
  kg: S.kg,
  created: Date.UTC(2026, 11, 25),
  rev: 0,
  notes: 'The goat as the world draws it, from its figure file (figure.glb beside it: its hide and plain parts skinned to its skeleton, each breed and sex a variant: Saanen, chamoisée, Toggenburg, black; a nanny or a billy, both horned and bearded; render/beasts.js draws it, made by scripts/creatureFigures/makeGoat.mjs): its default variant at rest as its mesh, its body, neck, head, legs and tail as pieces, its four-legged skeleton fitted to it, part physics and head, body and leg hit zones; its coats groomed in coarse guard hair (WP-FUR).',
  rig,
  pieces,
  hitZones,
  physics: { environment: 'land', gravity: 1, buoyancy: 0, wind: 1 },
};
let E = await saveDesign(store, m, { entry: { ...entry, source: 'designed', design: { from: 'example' } }, name: entry.name, design: { from: 'example' } });
E = await saveLod(store, ID, { thresholds: [80, 20], levels: [{ method: 'decimate', params: { ratio: 0.4 }, from: 0 }, { method: 'decimate', params: { ratio: 0.3 }, from: 1, drop: 0.03, materials: 3 }] });
// (its figure beside its mesh: the source the world draws it from)
const files = (await store.files(ID)).filter((f) => f.name !== 'figure.glb');
const dir = base(ID);
await mkdir(dir, { recursive: true });
for (const f of files) await writeFile(join(dir, f.name), Buffer.from(f.data));
if (FIG !== base(ID, 'figure.glb')) await copyFile(FIG, base(ID, 'figure.glb'));
const all = [...E.files.filter((f) => f.name !== 'figure.glb')];
all.splice(1, 0, { name: 'figure.glb', type: 'model/gltf-binary', size: bytes.length });
const when = '2026-12-25T12:00:00.000Z';
const { thumb: _t, ...body } = E;
const motion = { model: 'quadruped', parts: pieces.map((p) => ({ name: p.name, phys: p.phys })), rig };
const out = { ...body, files: all, thumb: null, motion, savedAt: when, species: 'goat', coats, groomFlow: BODY.groom.flow };
await writeFile(join(dir, 'entry.json'), JSON.stringify(out, null, 1) + '\n');
// (the index)
const index = JSON.parse(await readFile(base('index.json'), 'utf8'));
if (index.format !== INDEX_FORMAT) throw new Error('index.json: not the project objects index');
const item = { id: ID, name: out.name, rev: out.rev ?? 0, savedAt: when, files: all.map((f) => f.name) };
// (put in by its name, the others left where they are: a sort here would move what another machine's locale ordered)
index.items = index.items.filter((x) => x.id !== ID);
const pos = index.items.findIndex((x) => x.name.localeCompare(item.name, 'en') > 0 && x.name[0] >= item.name[0]);
index.items.splice(pos < 0 ? index.items.length : pos, 0, item);
await writeFile(base('index.json') + '.tmp', JSON.stringify(index, null, 1).replace(/\n/g, '\r\n') + '\r\n');
await rename(base('index.json') + '.tmp', base('index.json'));
await rm(base('index.json') + '.tmp', { force: true });
console.log(`goatObject: ${ID} (${all.map((f) => `${f.name} ${Math.round(f.size / 1024)} kB`).join(', ')})`);
