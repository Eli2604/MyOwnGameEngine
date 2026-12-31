#!/usr/bin/env node
/**
 * The city's street kit baked into 📦 library objects from numbers (FEAT-412, WP-STREETKIT; CC0: our own shapes): a
 * pillar fire hydrant (props/city/fire-hydrant), a round speed limit sign on its post (props/city/speed-limit-sign) and
 * the digits drawn on it (props/city/sign-digits: 0 .. 9 side by side), by src/files/rules/streetKit.json bake. The city
 * stands them where src/world/gen/city/streetKit.js lays them, drawn by src/render/streetKit.js.
 *
 * Each its base on the ground at the origin, +x toward the road (the hydrant's pumper nozzle; the sign's face toward the
 * traffic coming). Two levels: object.glb (the rules' segs[0], its small pieces "(small)": drawn close up only) and
 * lod1.glb (segs[1], no small pieces). Looks from the material library (paint, steel in the rules' colours): no
 * hand-made material, no picture.
 *
 *   node scripts/bakeStreetKit.mjs                    write them all (entry.json, object.glb, lod1.glb) and their index items
 *   node scripts/bakeStreetKit.mjs hydrant sign digits  only those
 *
 * Then: node scripts/codeObjects.mjs --check, node --test test/streetKit.test.js, and the pictures
 * (node scripts/objectThumbs.mjs --only props/city/fire-hydrant).
 */
import { mkdir, readFile, rename, writeFile, rm } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LIBRARY_DIR, INDEX_FORMAT } from './devObjects.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const base = (...p) => join(ROOT, ...LIBRARY_DIR, ...p);
const only = new Set(process.argv.slice(2).filter((a) => !a.startsWith('-')));
const want = (k) => !only.size || only.has(k);

const THREE = await import('three');
const { ModelStore } = await import('../src/objects/modelStore.js');
const { saveDesign, saveLevelMesh } = await import('../src/objects/library.js');
const { mat } = await import('../src/render/materials.js');
const { bakeObject, bakedTextures } = await import('../src/objects/bakedObjects.js');
const RULES = JSON.parse(readFileSync(join(ROOT, 'src/files/rules/streetKit.json'), 'utf8'));
const BK = RULES.bake, LOOKS = RULES.looks;
const DEG = Math.PI / 180;

const STREET_KIT_IDS = { hydrant: 'props/city/fire-hydrant', sign: 'props/city/speed-limit-sign', digits: 'props/city/sign-digits' };
const RIGID = { role: 'metal part', body: 'rigid', wind: 'none', stiffness: 1, hit: 'armour', bounce: 0.1, friction: 0.6, damping: 0 };

const store = new ModelStore();
const index = JSON.parse(await readFile(base('index.json'), 'utf8'));
if (index.format !== INDEX_FORMAT) throw new Error('index.json: not the project objects index');

/* ───────────────────────────── shapes ───────────────────────────── */
/** A cylinder along y from y0, height h. */
const cylY = (r, h, y0, segs, r2 = r) => new THREE.CylinderGeometry(r2, r, h, segs).translate(0, y0 + h / 2, 0);
/** A cylinder along x from x0 to x0 + len at (y, z). */
function cylX(r, len, x0, y, z, segs) {
  const g = new THREE.CylinderGeometry(r, r, len, segs);
  g.rotateZ(-Math.PI / 2);
  return g.translate(x0 + len / 2, y, z);
}
/** A cylinder along a horizontal way (dx, dz) from the axis out: its start at `from` m out, `len` long, at height y. */
function nozzle(r, from, len, y, dir, segs) {
  const g = cylX(r, len, from, y, 0, segs);
  g.rotateY(-Math.atan2(dir[1], dir[0]));
  return g;
}
/** An annulus along x (ri .. ro), from x0, t thick: the sign's ring. */
function annulusX(ri, ro, t, x0, y, segs) {
  const pts = [new THREE.Vector2(ri, 0), new THREE.Vector2(ro, 0), new THREE.Vector2(ro, t), new THREE.Vector2(ri, t), new THREE.Vector2(ri, 0)];
  const g = new THREE.LatheGeometry(pts, segs);
  // (the lathe's axis y → x)
  g.rotateZ(-Math.PI / 2);
  return g.translate(x0, y, 0);
}
/** A tube through points. */
const tube = (pts, r, segs, radial) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), segs, r, radial, false);

/** An object's pieces: name → { look, geos[] } (a "(small)" piece at the close rung only, left out of lod1). */
function Pieces() {
  const M = new Map();
  return {
    add(name, look, g) {
      if (!g) return;
      const P = M.get(name) ?? M.set(name, { look, geos: [] }).get(name);
      P.geos.push(g);
    },
    root(level) {
      const root = new THREE.Group();
      const parts = [];
      for (const [name, P] of M) {
        if (level > 0 && /\(small\)$/.test(name)) continue;
        const L = LOOKS[P.look];
        const grp = new THREE.Group();
        grp.name = name;
        // (painted: the hydrant, the sign's face, ring and digits; bare: the post, chains)
        const kind = L.metalness > 0.5 ? 'steel' : 'paint';
        for (const g of P.geos) grp.add(new THREE.Mesh(g, mat(kind, { color: L.color })));
        root.add(grp);
        parts.push([name, grp]);
      }
      return { root, parts };
    },
  };
}

/** Write an object: its two levels from its maker, its entry, its files, its index item. */
async function writeObject(C, make, notes, tags) {
  const levels = [];
  for (let lv = 0; lv < BK.segs.length; lv++) {
    const { root, parts } = make(BK.segs[lv], lv).root(lv);
    const material = Object.fromEntries(parts.map(([n]) => [n, 'steel']));
    levels.push(await bakedTextures(bakeObject(root, parts, { looks: 'mat', frame: 'own', material })));
  }
  const [B0] = levels;
  for (const r of B0.mesh.regions) r.phys = { ...RIGID };
  const id = C.id;
  const had = await readFile(base(id, 'entry.json'), 'utf8').then(JSON.parse).catch(() => null);
  const E = {
    id,
    name: C.name,
    tags: ['street', 'city', ...tags],
    category: 'Props',
    source: 'designed',
    created: had?.created ?? 1798588800000,
    rev: had?.rev ?? 0,
    notes,
    kg: C.kg,
    transform: { scale: 1, height: null, up: 'y', rot: [0, 0, 0], pivot: 'origin' },
    pieces: B0.pieces.map((p) => ({ ...p, phys: { ...RIGID } })),
    physics: B0.physics,
    design: { from: 'streetKit' },
  };
  await store.save(E, { register: false });
  await saveDesign(store, B0.mesh, { entry: E, name: C.name, design: { from: 'streetKit' } });
  for (let lv = 1; lv < levels.length; lv++) await saveLevelMesh(store, id, lv, levels[lv].mesh, { frame: 'file' });
  // (its levels' threshold the rules' close rung: render/streetKit.js draws it by the same)
  const L = await store.get(id);
  if (L?.lod) await store.save({ ...L, lod: { ...L.lod, thresholds: [RULES.lod.near] } });
  const S = await store.get(id);
  const files = await store.files(id);
  const dir = base(id);
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  for (const f of files) await writeFile(join(dir, f.name), Buffer.from(f.data));
  const when = new Date().toISOString();
  const { thumb: _t, ...body } = S;
  await writeFile(join(dir, 'entry.json'), JSON.stringify({ ...body, notes, category: 'Props', savedAt: when }, null, 1).replace(/\n/g, '\r\n') + '\r\n');
  const item = { id, name: S.name, rev: S.rev ?? 0, savedAt: when, files: files.map((f) => f.name) };
  const ix = index.items.findIndex((x) => x.id === id);
  if (ix >= 0) index.items[ix] = { ...index.items[ix], ...item };
  else index.items.push(item);
  console.log(`bakeStreetKit: ${id} (${files.map((f) => `${f.name} ${(f.data.length / 1024).toFixed(1)} kB`).join(', ')})`);
}

/* ───────────────────────────── the hydrant ───────────────────────────── */
if (want('hydrant')) {
  const H = BK.hydrant;
  const make = (q) => {
    const P = Pieces();
    const R = q.round;
    const top = H.flange.h + H.barrel.h;
    P.add('Body', 'hydrant', cylY(H.flange.r, H.flange.h, 0, R));
    P.add('Body', 'hydrant', cylY(H.barrel.r, H.barrel.h, H.flange.h, R));
    P.add('Body', 'hydrant', cylY(H.band.r, H.band.h, H.band.y, R));
    // (the bonnet: a dome over the barrel)
    const dome = new THREE.SphereGeometry(H.bonnet.r, R, Math.max(3, R >> 2), 0, Math.PI * 2, 0, Math.PI / 2);
    dome.scale(1, H.bonnet.h / H.bonnet.r, 1);
    P.add('Body', 'hydrant', dome.translate(0, top, 0));
    P.add('Body', 'hydrant', cylY(H.bonnet.r, 0.015, top - 0.015, R));
    // (the nozzles: the pumper to +x, the hose ones to ±z; their caps)
    const NR = Math.max(6, R >> 1);
    const ends = [];
    for (const [N, dir] of [[H.pumper, [1, 0]], [H.hose, [0, 1]], [H.hose, [0, -1]]]) {
      P.add('Body', 'hydrant', nozzle(N.r, H.barrel.r * 0.6, N.len, N.y, dir, NR));
      const out = H.barrel.r * 0.6 + N.len;
      P.add('Caps', 'hydrantCap', nozzle(N.cap, out, N.capT, N.y, dir, Math.max(5, R >> 2)));
      ends.push({ out: out + N.capT * 0.5, y: N.y - N.cap, dir });
    }
    // (small: the operating nut, a pentagon; the flange's bolts; each cap's chain to the barrel, hanging)
    P.add('Nut (small)', 'hydrantCap', cylY(H.nut.r, H.nut.h, top + H.bonnet.h * 0.92, 5));
    const rb = (H.flange.r + H.barrel.r) / 2;
    for (let k = 0; k < H.bolts.n; k++) {
      const a = (2 * Math.PI * (k + 0.5)) / H.bolts.n;
      P.add('Bolts (small)', 'chain', cylY(H.bolts.r, 0.018, H.flange.h, 6).translate(Math.cos(a) * rb, 0, Math.sin(a) * rb));
    }
    for (const e of ends) {
      const side = [-e.dir[1], e.dir[0]];
      const at = (out, s, y) => new THREE.Vector3(e.dir[0] * out + side[0] * s, y, e.dir[1] * out + side[1] * s);
      const a = at(e.out, 0, e.y), b = at(H.barrel.r + 0.004, 0.035, e.y - 0.02);
      const pts = [0, 0.25, 0.5, 0.75, 1].map((t) => a.clone().lerp(b, t).add(new THREE.Vector3(0, -0.05 * Math.sin(Math.PI * t), 0)));
      P.add('Chains (small)', 'chain', tube(pts, H.chain.r, H.chain.links * 2, 4));
    }
    return P;
  };
  await writeObject(
    { id: STREET_KIT_IDS.hydrant, name: 'Fire hydrant', kg: 110 },
    make,
    'A pillar fire hydrant (FEAT-412): its flange and bolts, barrel, a band under the bonnet\'s dome and the operating nut on top, a pumper nozzle toward the road (+x) and two hose nozzles at its sides, their caps on chains (the nut, bolts and chains small: close up only). Stood along the city\'s pavements by src/world/gen/city/streetKit.js (src/files/rules/streetKit.json hydrants), drawn by src/render/streetKit.js; a fire engine called stops by the nearest (world/transport/routes/traffic.js dispatch). Baked by scripts/bakeStreetKit.mjs (CC0).',
    ['hydrant', 'fire', 'water'],
  );
}

/* ───────────────────────────── the sign ───────────────────────────── */
/** Where a sign's face is, out from its post's axis (m): its digits stand on it (render/streetKit.js the same). */
const signFaceX = (B = BK.sign) => B.post.r + B.plate.gap + B.plate.t + B.ring.t;

if (want('sign')) {
  const B = BK.sign;
  const make = (q) => {
    const P = Pieces();
    const R = q.round;
    P.add('Post', 'post', cylY(B.post.r, B.post.h, 0, Math.max(6, R >> 1)));
    const xb = B.post.r + B.plate.gap;
    P.add('Back', 'post', cylX(B.plate.R, B.plate.t, xb, B.plate.y, 0, R));
    P.add('Face', 'face', cylX(B.plate.R * B.ring.ri, B.ring.t, xb + B.plate.t, B.plate.y, 0, R));
    P.add('Ring', 'ring', annulusX(B.plate.R * B.ring.ri, B.plate.R, B.ring.t, xb + B.plate.t, B.plate.y, R));
    // (small: the clamps round the post behind the plate, their brackets to it; the post's cap)
    for (const dy of [-B.clamps.dy, B.clamps.dy]) {
      P.add('Clamps (small)', 'post', cylY(B.clamps.r, B.clamps.h, B.plate.y + dy - B.clamps.h / 2, Math.max(6, R >> 2)));
      P.add('Clamps (small)', 'post', cylX(0.01, xb - B.post.r, B.post.r, B.plate.y + dy, 0, 5));
    }
    P.add('Clamps (small)', 'post', cylY(B.post.r * 1.08, 0.02, B.post.h, Math.max(6, R >> 1)));
    return P;
  };
  await writeObject(
    { id: STREET_KIT_IDS.sign, name: 'Speed limit sign', kg: 14 },
    make,
    `A round speed limit sign on its post (FEAT-412): a galvanised post and the plate's back, its white face in a red ring, facing +x (the traffic coming); the clamps and the post's cap small (close up only). Its number is not part of it: the digits (props/city/sign-digits) are drawn on its face, ${signFaceX().toFixed(3)} m out from the post's axis, by the road's own limit (src/render/streetKit.js). Stood at the roads' entries by src/world/gen/city/streetKit.js (src/files/rules/streetKit.json signs). Baked by scripts/bakeStreetKit.mjs (CC0).`,
    ['sign', 'traffic', 'speed limit'],
  );
}

/* ───────────────────────────── the digits ───────────────────────────── */
/** A glyph's strokes as polylines of [u, v] in its cell (the rules' digits.glyphs), `arc` points a half turn. */
function glyphLines(strokes, arc) {
  return strokes.map((s) => {
    if (s.line) return s.line;
    const [cu, cv, ru, rv, a0, a1] = s.arc;
    const n = Math.max(2, Math.ceil((Math.abs(a1 - a0) / 180) * arc));
    return Array.from({ length: n + 1 }, (_, k) => {
      const a = (a0 + ((a1 - a0) * k) / n) * DEG;
      return [cu + ru * Math.cos(a), cv + rv * Math.sin(a)];
    });
  });
}

if (want('digits')) {
  const D = BK.digits;
  const make = (q) => {
    const P = Pieces();
    for (let d = 0; d <= 9; d++) {
      const zc = -d * D.pitch;
      for (const line of glyphLines(D.glyphs[String(d)], q.arc)) {
        for (let k = 0; k < line.length - 1; k++) {
          // (the cell's centre (0.3, 0.5) at the glyph's; u read to the right: −z seen from +x)
          const [u0, v0] = line[k], [u1, v1] = line[k + 1];
          const z0 = zc - (u0 - 0.3) * D.height, y0 = (v0 - 0.5) * D.height;
          const z1 = zc - (u1 - 0.3) * D.height, y1 = (v1 - 0.5) * D.height;
          const len = Math.hypot(z1 - z0, y1 - y0);
          if (len < 1e-5) continue;
          const g = new THREE.BoxGeometry(D.depth, len + D.stroke * 0.9, D.stroke);
          g.rotateX(Math.atan2(z1 - z0, y1 - y0));
          P.add(`Digit ${d}`, 'digit', g.translate(D.depth / 2, (y0 + y1) / 2, (z0 + z1) / 2));
        }
      }
    }
    return P;
  };
  await writeObject(
    { id: STREET_KIT_IDS.digits, name: 'Sign digits', kg: 0.1 },
    make,
    `The digits 0 .. 9 for the city's signs (FEAT-412): each a piece "Digit <d>", black strokes ${D.depth} m deep standing out of the plane x = 0 toward +x (read from +x), ${D.height} m high, centred at height 0 and laid out side by side along −z every ${D.pitch} m (digit d at z = −d × ${D.pitch}). src/render/streetKit.js stands a speed limit sign's number on its face from them. The strokes are the rules' (src/files/rules/streetKit.json bake.digits.glyphs). Baked by scripts/bakeStreetKit.mjs (CC0).`,
    ['sign', 'digits', 'numbers'],
  );
}

await writeFile(base('index.json') + '.tmp', JSON.stringify(index, null, 1).replace(/\n/g, '\r\n') + '\r\n');
await rename(base('index.json') + '.tmp', base('index.json'));
console.log('bakeStreetKit: index written');
