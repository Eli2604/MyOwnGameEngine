#!/usr/bin/env node
/**
 * The gentoo penguin's and the upland goose's figures (WP-SEABIRDS, FEAT-475): bodies of their own, made as the other
 * birds' were (makeBirds.mjs: the old buildBird, render/animals.js at c380a42c^, `lib.mjs oldModule`), its copy taught
 * here what it did not know of them (the `PATCHES` below), their numbers in bodies/seabirds.body.json:
 *
 *  - the body's egg by the bird (a penguin's upright spindle, a goose's heavy body), its neck a tube to the head (a
 *    penguin's stout, a goose's long), the head's egg, the legs set where the bird has them (a penguin's far back) and
 *    the body's height from them (its feet on the ground at its stand);
 *  - a penguin's flippers: its wing's two panels flat and stiff (no flight feathers: its coat's pattern 14 draws them
 *    as a flipper, render/animals.js featherMaterial), hanging at its sides at rest; its bill's dark ridge; its face's white band;
 *  - a goose's broad flat bill with the nail on its tip;
 *  - the web between the front toes.
 *
 * A variant each coat and sex, as makeBirds.mjs's.
 *
 *   node scripts/creatureFigures/makeSeabirds.mjs <outDir> [--install]
 *
 * writes <outDir>/penguin.glb and goose.glb; --install puts each beside its library object
 * (creatures/birds/penguin, creatures/birds/goose: installFigure.mjs) and makes its mesh at rest, levels, rig, pieces
 * and hit zones (seabirdObject.mjs). Then node scripts/codeObjects.mjs --check.
 */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, repo, oldModule } from './lib.mjs';
import { makeWriter, capture, plainDesc, write } from './capture.mjs';

const REV = process.env.REV ?? 'c380a42c^';
const outDir = process.argv[2];
if (!outDir || outDir.startsWith('--')) throw new Error('usage: makeSeabirds.mjs <outDir> [--install]');
const INSTALL = process.argv.includes('--install');
const BODY = JSON.parse(readFileSync(join(ROOT, 'scripts/creatureFigures/bodies/seabirds.body.json'), 'utf8'));
const IDS = { penguin: 'creatures/birds/penguin', goose: 'creatures/birds/goose' };

/** What the old builder is taught: [what in it, what in place of it]. */
const PATCHES = [
  // (the species and coats now: the penguin's and the goose's are not in the old models/animal.js)
  ["import { SPECIES, COATS } from '../models/animal.js';", "import { SPECIES, COATS } from '../files/creatures.js';\nconst SEABIRDS = globalThis.__SEABIRDS ?? {};"],
  // its build its body file's
  ['  const B0 = BUILDS[sp] ?? BUILDS.crow;', '  const SB = SEABIRDS[sp] ?? {};\n  const B0 = SB.build ?? BUILDS[sp] ?? BUILDS.crow;'],
  // the body's height from its legs at its stand (its feet on the ground)
  [
    '  const bodyY = B.legs * L + 0.08 * L;',
    `  const HA = B.hipAt ?? [0.035, -0.08, 0.02];
  const bodyY = B.hipAt ? (-(HA[1] * Math.cos(B.stand) - HA[2] * Math.sin(B.stand)) + B.legs) * L : B.legs * L + 0.08 * L;`,
  ],
  // the body's egg by the bird
  [
    `  const bodyGeo = ell(0.11 * L, 0.105 * L, 0.27 * L, 16, 12);
  {
    // (an egg: fuller in front, the rump drawn in)
    const P = bodyGeo.attributes.position;
    for (let i = 0; i < P.count; i++) {
      const z = P.getZ(i) / (0.27 * L);
      const k = z < 0 ? 1 + 0.35 * z : 1 + 0.05 * z;`,
    `  const BR = B.body ?? [0.11, 0.105, 0.27], EK = B.egg ?? [0.35, 0.05];
  const bodyGeo = ell(BR[0] * L, BR[1] * L, BR[2] * L, 20, 14);
  {
    // (an egg: fuller in front, the rump drawn in; a penguin's a spindle, drawn in at both ends)
    const P = bodyGeo.attributes.position;
    for (let i = 0; i < P.count; i++) {
      const z = P.getZ(i) / (BR[2] * L);
      const k = z < 0 ? 1 + EK[0] * z : 1 + EK[1] * z;`,
  ],
  // the neck's root and the head's place; the neck a tube to the head
  [
    `  neck.position.set(0, 0.06 * L, 0.2 * L);
  body.add(neck);
  const head = new THREE.Group();
  head.position.set(0, 0.05 * L, 0.05 * L);
  neck.add(head);
  const hr = B.head * L;
  head.add(new THREE.Mesh(ell(hr * 0.95, hr, hr * 1.15, 12, 10), featherMaterial(pl, 4, { L })));`,
    `  neck.position.set(0, (B.neckAt?.[0] ?? 0.06) * L, (B.neckAt?.[1] ?? 0.2) * L);
  body.add(neck);
  const head = new THREE.Group();
  head.position.set(0, (B.headAt?.[0] ?? 0.05) * L, (B.headAt?.[1] ?? 0.05) * L);
  neck.add(head);
  const hr = B.head * L;
  const HK = B.headK ?? [0.95, 1, 1.15];
  head.add(new THREE.Mesh(ell(hr * HK[0], hr * HK[1], hr * HK[2], 16, 12), featherMaterial(pl, 4, { L })));
  if (SB.neck) neck.add(new THREE.Mesh(neckTube(SB.neck, L), featherMaterial(pl, 4, { L })));`,
  ],
  // the bill: a goose's broad and flat, blunt; a penguin's dark ridge; a goose's nail
  [
    `  const beak = new THREE.Mesh(new THREE.ConeGeometry(B.beakR * L, B.beak * L, 8).rotateX(Math.PI / 2).translate(0, 0, (B.beak * L) / 2 + hr * 0.85), beakM);
  beak.scale.y = 0.8;`,
    `  const BL = SB.bill;
  const beakGeo = BL ? new THREE.CylinderGeometry(BL.tip * B.beakR * L, B.beakR * L, B.beak * L, 12).scale(BL.w, 1, BL.h) : new THREE.ConeGeometry(B.beakR * L, B.beak * L, 10);
  const beak = new THREE.Mesh(beakGeo.rotateX(Math.PI / 2).translate(0, 0, (B.beak * L) / 2 + hr * HK[2] * 0.74), beakM);
  beak.scale.y = BL ? 1 : 0.8;
  const billBits = [];
  if (SB.ridge) {
    const rg = new THREE.Mesh(new THREE.ConeGeometry(B.beakR * L * SB.ridge.r, B.beak * L * 0.98, 6).rotateX(Math.PI / 2).translate(0, B.beakR * L * SB.ridge.up, (B.beak * L) / 2 + hr * HK[2] * 0.74), new THREE.MeshStandardMaterial({ color: new THREE.Color(...SB.ridge.colour), roughness: 0.35 }));
    rg.scale.y = 0.8;
    head.add(rg);
    billBits.push(rg);
  }
  if (SB.nail) {
    const N = SB.nail, r = B.beakR * L;
    const nl = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 6).scale(N.r[0] * r, N.r[1] * r, N.r[2] * r), new THREE.MeshStandardMaterial({ color: new THREE.Color(...pl.beak.map((v) => v * N.colour)), roughness: 0.3 }));
    nl.position.set(N.at[0] * r, N.at[1] * r * (BL?.h ?? 1), hr * HK[2] * 0.74 + N.at[2] * B.beak * L);
    head.add(nl);
    billBits.push(nl);
  }`,
  ],
  // the hook where the bill ends
  ['    hook.position.set(0, -B.beakR * L * 0.2, hr * 0.85 + B.beak * L * 0.95);', '    hook.position.set(0, -B.beakR * L * 0.2, hr * HK[2] * 0.74 + B.beak * L * 0.95);'],
  // the face's markings (a penguin's white band over the crown from eye to eye), on the close rungs only
  [
    '  // the tail: a fan from the rump (spread wide landing and soaring)',
    `  details.push(...billBits);
  for (const Pt of SB.patches ?? []) {
    const col = typeof Pt.colour === 'string' ? pl[Pt.colour] : Pt.colour;
    const pm = new THREE.MeshStandardMaterial({ color: new THREE.Color(...col), roughness: 0.6 });
    for (const x of Pt.one ? [1] : [-1, 1]) {
      const p = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8).scale(Pt.r[0] * hr, Pt.r[1] * hr, Pt.r[2] * hr), pm);
      p.position.set(x * Pt.at[0] * hr, Pt.at[1] * hr, Pt.at[2] * hr);
      p.rotation.set(Pt.turn[0], x * Pt.turn[1], x * Pt.turn[2]);
      head.add(p);
      details.push(p);
    }
  }
  // the tail: a fan from the rump (spread wide landing and soaring)`,
  ],
  ['  tail.position.set(0, 0.03 * L, -0.22 * L);', '  tail.position.set(0, (B.tailAt?.[0] ?? 0.03) * L, (B.tailAt?.[1] ?? -0.22) * L);'],
  // the wings: from their shoulders; a penguin's flat (no camber), drawn as flippers
  ['    shoulder.position.set(sgn * 0.085 * L, 0.055 * L, 0.1 * L);', '    const SA = B.shoulderAt ?? [0.085, 0.055, 0.1];\n    shoulder.position.set(sgn * SA[0] * L, SA[1] * L, SA[2] * L);'],
  [
    '    const armGeo = wingPanel(aLen, (u) => 0.05 * L * (1 - u * 0.3), (u) => -armC * (1 - 0.1 * u), sgn, 8, 4, 0.02 * L);\n    const armMat = featherMaterial(pl, 1, { L, span0: 0, spanK: 0.42 });',
    '    const armGeo = wingPanel(aLen, (u) => 0.05 * L * (1 - u * 0.3), (u) => -armC * (1 - 0.1 * u), sgn, 8, 4, B.flipper ? 0 : 0.02 * L);\n    const armMat = featherMaterial(pl, 1, { L, span0: 0, spanK: 0.42 });',
  ],
  [
    '    const handGeo = wingPanel(hLen, (u) => 0.035 * L * (1 - u) - u * u * handC * 0.25 * tip, (u) => -handC * (1 - 0.1 * u) * (1 - tip * u ** 2.2) - u * u * handC * 0.25 * tip, sgn, 10, 4, 0.012 * L);\n    const handMat = featherMaterial(pl, 2, { L, span0: 0.42, spanK: 0.58 });',
    '    const handGeo = wingPanel(hLen, (u) => 0.035 * L * (1 - u) - u * u * handC * 0.25 * tip, (u) => -handC * (1 - 0.1 * u) * (1 - tip * u ** 2.2) - u * u * handC * 0.25 * tip, sgn, 10, 4, B.flipper ? 0 : 0.012 * L);\n    const handMat = featherMaterial(pl, 2, { L, span0: 0.42, spanK: 0.58 });',
  ],
  // the legs where the bird has them; the web between the front toes
  ['    hip.position.set(x * 0.035 * L, -0.08 * L, 0.02 * L);', '    hip.position.set(x * HA[0] * L, HA[1] * L, HA[2] * L);'],
  [
    '    legs.push({ hip, foot });',
    `    if (SB.webs) {
      const tl = 0.09 * L, tip = (a) => [Math.sin(a) * tl * 0.92, -0.003 * L, Math.cos(a) * tl * 0.92];
      const wg = new THREE.BufferGeometry();
      wg.setAttribute('position', new THREE.Float32BufferAttribute([0, -0.003 * L, 0.004 * L, ...tip(-0.45), ...tip(0), ...tip(0.45)], 3));
      wg.setIndex([0, 2, 1, 0, 3, 2]);
      wg.computeVertexNormals();
      const web = new THREE.Mesh(wg, new THREE.MeshStandardMaterial({ color: new THREE.Color(...pl.legs.map((v) => v * SB.webs.colour)), roughness: 0.65, side: THREE.DoubleSide }));
      foot.add(web);
      details.push(web);
    }
    legs.push({ hip, foot });`,
  ],
];

/** A neck's tube (its points and radii × L, the neck's frame): rings along a smooth curve through them, capped. */
const NECK_TUBE = `
function neckTube(N, L) {
  const pts = N.pts.map((p) => new THREE.Vector3(p[0] * L, p[1] * L, p[2] * L));
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const rings = 12, around = 14;
  const pos = [], uv = [], idx = [];
  const rAt = (t) => {
    const f = t * (N.r.length - 1), i = Math.min(N.r.length - 2, Math.floor(f)), k = f - i;
    return (N.r[i] + (N.r[i + 1] - N.r[i]) * (k * k * (3 - 2 * k))) * L;
  };
  const up = new THREE.Vector3(0, 1, 0), side = new THREE.Vector3(), nrm = new THREE.Vector3();
  for (let j = 0; j <= rings; j++) {
    const t = j / rings, c = curve.getPointAt(t), d = curve.getTangentAt(t);
    side.set(1, 0, 0);
    nrm.crossVectors(d, side).normalize();
    if (nrm.dot(up) < 0) nrm.negate();
    const r = rAt(t);
    for (let i = 0; i <= around; i++) {
      const a = (i / around) * Math.PI * 2;
      pos.push(c.x + Math.cos(a) * r, c.y + Math.sin(a) * r * nrm.y, c.z + Math.sin(a) * r * nrm.z);
      uv.push(i / around, t);
    }
  }
  for (let j = 0; j < rings; j++)
    for (let i = 0; i < around; i++) {
      const a = j * (around + 1) + i, b = a + around + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
`;

/** The old builder, taught of the seabirds. */
async function seabirdBuilder() {
  const mark = '/* makeSeabirds */';
  await oldModule(REV, 'src/render/animals.js', { append: mark });
  const dir = join(ROOT, 'scripts/creatureFigures/old', REV.replace(/[^\w.-]/g, '_'), 'src/render');
  const name = readdirSync(dir).find((f) => /^animals\.\w+\.js$/.test(f) && readFileSync(join(dir, f), 'utf8').includes(mark));
  let src = readFileSync(join(dir, name), 'utf8').replace(/\r\n/g, '\n');
  for (const [what, by] of PATCHES) {
    if (!src.includes(what)) throw new Error(`makeSeabirds: the old builder has no ${JSON.stringify(what.slice(0, 70))}`);
    src = src.replace(what, by);
  }
  // (its imports as the cached copy's: the repo's files by URL; files/creatures.js too)
  src = src.replace("'../files/creatures.js'", `'${pathToFileURL(join(ROOT, 'src/files/creatures.js')).href}'`) + NECK_TUBE;
  const out = join(dir, 'animals.seabirds.js');
  writeFileSync(out, src);
  return import(pathToFileURL(out).href);
}

/** A penguin's flipper hanging at its side (its span out along `out` in the body's frame, its leading edge forward): its shoulder's turn (YXZ). */
async function flipperHang(out) {
  const THREE = await import('three');
  const x = new THREE.Vector3(...out).normalize();
  const z = new THREE.Vector3(0, -1, 0);
  z.sub(x.clone().multiplyScalar(z.dot(x))).normalize();
  const y = new THREE.Vector3().crossVectors(z, x);
  const e = new THREE.Euler().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z), 'YXZ');
  return [e.x, e.y, e.z].map((v) => Math.round(v * 1e4) / 1e4);
}

const { SPECIES } = await repo('src/files/creatures.js');
const BIRDS = {};
for (const [sp, D] of Object.entries(BODY.species)) {
  const build = { ...D.build };
  if (build.flipper) build.fold = await flipperHang(D.flipperHang.out);
  BIRDS[sp] = { ...D, build };
}
globalThis.__SEABIRDS = BIRDS;
const A = await seabirdBuilder();
mkdirSync(outDir, { recursive: true });
const made = {};
for (const sp of Object.keys(BIRDS)) {
  const S = SPECIES[sp];
  const Wr = makeWriter();
  for (const coat of [...new Set([...S.coats, ...(S.maleCoat ? [S.maleCoat] : [])]), '*'])
    for (const male of [0, 1]) {
      const a = { male: !!male, winter: 0 };
      const F1 = A.buildAnimal(sp, coat, 1, a), F2 = A.buildAnimal(sp, coat, 2, a);
      const desc = (m, m2, linOf) => {
        const f = m.userData.feather;
        if (!f) return plainDesc(m);
        const g = m2.userData.feather;
        return { kind: 'feather', part: f.part, L: linOf(f.L, g.L), span0: f.span0, spanK: f.spanK, fold: f.fold ?? 0 };
      };
      capture(Wr, `${coat}|${male}`, F1, F2, desc, { skip: ['clipKey', 'phase', 'species', 'coat', 'pl', 'plumage', '_bones', 'kind'] });
    }
  const out = write(Wr, sp, `${S.coats[0]}|0`, { unit: 'its size (x = its size; its length and span × it)', made: 'scripts/creatureFigures/makeSeabirds.mjs (bodies/seabirds.body.json)' });
  writeFileSync(`${outDir}/${sp}.glb`, out);
  made[sp] = `${outDir}/${sp}.glb`;
  console.log(sp, 'geometries', Object.keys(Wr.geos).length, 'bytes', out.length, Object.keys(Wr.variants).length, 'variants');
}
if (INSTALL) {
  const { seabirdObject } = await import('./seabirdObject.mjs');
  for (const [sp, glb] of Object.entries(made)) console.log(await seabirdObject(IDS[sp], sp, glb));
}
