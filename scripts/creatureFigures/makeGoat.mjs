#!/usr/bin/env node
/**
 * The goat's figure (WP-GOAT, AAA-10): made as the other hoofed beasts' were, with their old builder (render/beasts.js at
 * 4059a4220^, the lofting code GY deleted once their figures were made: `lib.mjs oldModule`), its body the numbers in
 * bodies/goat.body.json and its breeds' coats src/files/rules/goat.json (library/models/animal.json COATS). What the old builder
 * did not know of a goat is put into its copy here (the `PATCHES` below): its coat by where on the body (coarse guard
 * hair, longest along the spine and in the skirt; a breed's dorsal stripe, dark points, white socks and face stripes),
 * its horns (both sexes, a billy's longer), its beard (long hair, on the jaw), its amber eye with its level slit pupil,
 * a white goat's pink nose. A variant each coat and sex (no tack), as the other beasts' files.
 *
 *   node scripts/creatureFigures/makeGoat.mjs <out.glb>
 *
 * then `node scripts/creatureFigures/goatObject.mjs` (the library object made from it), `node scripts/beastFeet.mjs`
 * (its feet for its prints) and `node scripts/codeObjects.mjs --check`.
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, oldModule } from './lib.mjs';

const REV = process.env.REV ?? '4059a4220^';
const OUT = process.argv[2];
if (!OUT) {
  console.error('usage: node scripts/creatureFigures/makeGoat.mjs <out.glb>');
  process.exit(1);
}

/** What the old builder is taught of a goat: [what in it, what before or in place of it, how]. */
const PATCHES = [
  // its coat by where on the body
  [
    "    case 'sheep': {\n      const woolly",
    `    case 'goat': {
      // (WP-GOAT) coarse guard hair, longest along the spine and in the skirt over the flanks, short on the legs and
      // the face; its breed's markings (coat.marks: a dark dorsal stripe, dark legs and belly, a dark face, white socks
      // and the white stripes down a Toggenburg's face)
      const M = coat.marks ?? {};
      const white = M.white ?? [0.86, 0.84, 0.79];
      const ath = Math.abs(q.th);
      c = mix3(base, belly, ven * 0.45);
      c = mix3(c, dark, (M.belly ?? 0) * ven);
      hair = B.fur * (1 + 0.5 * sstep(0.7, 0.05, ath) + (q.part === 'torso' ? 0.7 * sstep(1.3, 2.1, ath) : 0));
      if (q.part === 'torso' || q.part === 'neck' || q.part === 'tail') c = mix3(c, dark, (M.dorsal ?? 0) * sstep(0.42, 0.12, ath));
      if (q.part === 'leg') {
        c = mix3(mix3(base, belly, q.inner * 0.3), dark, (M.legs ?? 0) * sstep(0.62, 0.4, q.y));
        if (M.socks) c = mix3(c, white, M.socks * sstep(0.34, 0.26, q.y));
        hair = B.fur * (0.3 + 0.4 * sstep(0.35, 0.6, q.y));
      }
      if (q.part === 'head') {
        c = mix3(base, dark, (M.face ?? 0) * sstep(1.9, 1.2, ath));
        if (M.stripes) c = mix3(c, white, M.stripes * Math.max(sstep(0.24, 0.1, Math.abs(ath - 0.95)) * sstep(0.08, 0.22, q.u), sstep(0.82, 0.92, q.u)));
        hair = B.fur * 0.35 * (1 + 1.2 * sstep(0.2, 0.04, q.u));
      }
      if (q.part === 'ear') c = mix3(mix3(base, dark, 0.5 * (M.face ?? 0)), belly, q.inside * 0.35);
      if (q.part === 'tail') hair = B.fur * 1.3;
      if (q.part === 'beard') {
        c = mul3(acc, 0.92 + 0.16 * vnoise(q.v[0] * 40, q.v[1] * 40, q.v[2] * 40));
        long = 1;
        pat = 0;
      }
      break;
    }
`,
    'before',
  ],
  // its horns and its beard (its body file's)
  [
    "  if (sp === 'boar') {\n    const k = male ? 1 : 0.5;",
    `  // (WP-GOAT) a goat's horns (both sexes; a billy's longer, swept back) and its beard (a billy's longer): its body file's
  if (B.horns) {
    const Hn = male ? B.horns.male : B.horns.female;
    if (Hn) for (const side of [1, -1]) horn(Hn.pts.map(([z, y, x]) => hp(z, y, x * side)), Hn.r0 * s, Hn.r1 * s, B.horns.base, B.horns.tip, B.horns.ridges ?? 0);
  }
  if (B.beard) {
    const BD = B.beard, k = male ? BD.male ?? 1 : 1;
    const p0 = BD.pts[0];
    const bkeys = BD.pts.map(([z, y], i) => ({ p: inHead(p0[0] + (z - p0[0]) * k, p0[1] + (y - p0[1]) * k), rx: BD.r[i] * s, up: BD.r[i] * s * 0.8, dn: BD.r[i] * s * 0.8, e: 2 }));
    const wj = BD.jaw ?? 0.7;
    loft(hide, bkeys, {
      step: 0.015 * s,
      sides: 10,
      lateral: [1, 0, 0],
      cap0: 0.6,
      cap1: 1,
      vert: (q) => {
        const d = coatAt(B, sp, coat, { part: 'beard', ki: q.ki, th: q.th, u: q.u, v: q.local, y: 1 }, R);
        d.hair[0] = BD.hair * (male ? BD.maleHair ?? 1 : 1) * (0.5 + 0.5 * sstep(0, 0.4, q.u));
        d.w = [[BI.jaw, wj], [BI.head, 1 - wj]];
        return d;
      },
    });
  }
`,
    'before',
  ],
  // its eye's colour and its pupil's slit
  ["    const eyeC = sp === 'fox' ? [0.7, 0.42, 0.08] : [0.05, 0.03, 0.02];", "    const eyeC = B.eyeColour ?? (sp === 'fox' ? [0.7, 0.42, 0.08] : [0.05, 0.03, 0.02]);", 'replace'],
  ["    if (sp === 'fox') {\n      const dir", "    if (sp === 'fox' || B.pupil) {\n      const dir", 'replace'],
  ['new THREE.SphereGeometry(er * s * 0.45, 8, 6).scale(0.45, 1, 0.6)', 'new THREE.SphereGeometry(er * s * 0.45, 8, 6).scale(...(B.pupil ?? [0.45, 1, 0.6]))', 'replace'],
  // a white goat's pink nose
  ["sp === 'sheep' && coat === COATS.sheepWhite ? [0.42, 0.33, 0.32]", "(sp === 'sheep' && coat === COATS.sheepWhite) || coat.marks?.pinkNose ? [0.42, 0.33, 0.32]", 'replace'],
];

/** The old builder, taught of the goat: its template(), its BODIES. */
async function goatBuilder() {
  const mark = '/* makeGoat */ export { template as __template, BODIES as __BODIES };';
  await oldModule(REV, 'src/render/beasts.js', { append: mark });
  const dir = join(ROOT, 'scripts/creatureFigures/old', REV.replace(/[^\w.-]/g, '_'), 'src/render');
  const name = readdirSync(dir).find((f) => /^beasts\.\w+\.js$/.test(f) && readFileSync(join(dir, f), 'utf8').includes(mark));
  let src = readFileSync(join(dir, name), 'utf8').replace(/\r\n/g, '\n');
  for (const [what, by, how] of PATCHES) {
    if (!src.includes(what)) throw new Error(`makeGoat: the old builder has no ${JSON.stringify(what.slice(0, 60))}`);
    src = src.replace(what, how === 'before' ? by + what : by);
  }
  const out = join(dir, 'beasts.goat.js');
  writeFileSync(out, src);
  return import(pathToFileURL(out).href);
}

const M = await goatBuilder();
const { SPECIES } = await import('../../src/files/creatures.js');
const { writeFigure } = await import('../../src/objects/figureFile.js');
const BODY = JSON.parse(readFileSync(join(ROOT, 'scripts/creatureFigures/bodies/goat.body.json'), 'utf8'));
delete BODY.about;
M.__BODIES.goat = BODY;

const S = SPECIES.goat;
const LOOK = ['shells', 'density', 'rough', 'sheen', 'bump', 'fold', 'curl'];
const plainAttrs = (g) => ({ attributes: Object.fromEntries(Object.entries(g.attributes).filter(([n]) => n !== 'aShell').map(([n, a]) => [n, { array: a.array, itemSize: a.itemSize, normalized: !!a.normalized }])), index: g.index ? { array: g.index.array } : null });
const geometries = {}, variants = {};
let bones = null;
for (const coat of S.coats)
  for (const male of [0, 1]) {
    const T = M.__template('goat', coat, !!male, 0);
    const key = `${coat}|${male}|0`;
    geometries[`hide|${key}`] = plainAttrs(T.lods[0]);
    geometries[`plain|${key}`] = plainAttrs(T.plainGeo);
    bones ??= T.bones.map((b) => ({ name: b.name, parent: b.parent, pos: b.pos }));
    const sph = T.lods[0].boundingSphere;
    variants[key] = { hide: `hide|${key}`, plain: `plain|${key}`, bones: T.bones.map((b) => b.pos), seats: T.seats, saddle: T.saddle, trunkTip: T.trunkTip, belly: T.belly, width: T.width, radius: T.radius, sphere: { center: sph.center.toArray(), radius: sph.radius } };
  }
const bytes = writeFigure({
  name: 'goat',
  bones,
  geometries,
  data: {
    kind: 'beast',
    species: 'goat',
    s: S.shoulder,
    look: Object.fromEntries(LOOK.filter((k) => BODY[k] != null).map((k) => [k, BODY[k]])),
    variants,
    default: `${S.coats[0]}|0|0`,
    note: 'The goat as the world draws it (render/beasts.js): its hide (fur in shells over it: aHair) and its plain parts (aPlain: roughness, metalness), skinned to its skeleton; a variant a coat, male or not (1/0) and its tack. Made by scripts/creatureFigures/makeGoat.mjs from bodies/goat.body.json.',
  },
});
writeFileSync(OUT, bytes);
console.log(`makeGoat: ${OUT} (${bytes.length} bytes, ${Object.keys(variants).length} variants)`);
