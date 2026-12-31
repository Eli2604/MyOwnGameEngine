#!/usr/bin/env node
/**
 * The parks' kit baked into 📦 library objects from numbers (FEAT-479, WP-PARKS1; CC0: our own shapes): a swing set, a
 * slide, a climbing frame (the playground), a football goal, a basketball hoop, a tennis net (the sports grounds), a
 * picnic table and a café table under its parasol (props/park/*), by src/files/rules/parkKit.json bake. The parks'
 * layout files (public/library/parks/*.park.json) place them; src/world/gen/city/parks.js lays them out on a park.
 *
 * Each its base on the ground at the origin, its front toward +x. Two levels: object.glb (the rules' segs[0], its
 * small pieces "(small)": drawn close up only) and lod1.glb (segs[1], no small pieces). Looks from the material library
 * (paint, steel, rubber, wood, canvas in the rules' colours): no hand-made material, no picture.
 *
 *   node scripts/bakeParkKit.mjs                 write them all (entry.json, object.glb, lod1.glb) and their index items
 *   node scripts/bakeParkKit.mjs swing goal      only those (swing slide climb goal hoop tennis picnic cafe)
 *
 * Then the pictures (node scripts/objectThumbs.mjs --only props/park/swing-set …): the lead's.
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
const RULES = JSON.parse(readFileSync(join(ROOT, 'src/files/rules/parkKit.json'), 'utf8'));
const BK = RULES.bake, LOOKS = RULES.looks;

export const PARK_KIT_IDS = {
  swing: 'props/park/swing-set',
  slide: 'props/park/slide',
  climb: 'props/park/climbing-frame',
  goal: 'props/park/football-goal',
  hoop: 'props/park/basketball-hoop',
  tennis: 'props/park/tennis-net',
  picnic: 'props/park/picnic-table',
  cafe: 'props/park/cafe-parasol',
};
/** A look's sim material (sim/materials.js) for its part's physics. */
const SIM = { paint: 'steel', steel: 'steel', rubber: 'rubber', wood: 'wood', canvas: 'fabric' };
const PHYS = { steel: { role: 'metal part', body: 'rigid', wind: 'none', stiffness: 1, hit: 'armour', bounce: 0.1, friction: 0.6, damping: 0 }, wood: { role: 'timber', body: 'rigid', wind: 'none', stiffness: 1, hit: 'wood', bounce: 0.15, friction: 0.7, damping: 0 } };

const store = new ModelStore();
const index = JSON.parse(await readFile(base('index.json'), 'utf8'));
if (index.format !== INDEX_FORMAT) throw new Error('index.json: not the project objects index');

/* ───────────────────────────── shapes ───────────────────────────── */
/** A box of size (sx, sy, sz) with its middle at (x, y, z). */
const box = (sx, sy, sz, x, y, z) => new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z);
/** A round bar from a to b ([x, y, z]), radius r. */
function bar(a, b, r, segs) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const L = A.distanceTo(B);
  const g = new THREE.CylinderGeometry(r, r, L, Math.max(4, segs));
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
  g.applyQuaternion(q);
  const m = A.clone().add(B).multiplyScalar(0.5);
  return g.translate(m.x, m.y, m.z);
}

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
        for (const g of P.geos) grp.add(new THREE.Mesh(g, mat(L.kind, { color: L.color })));
        root.add(grp);
        parts.push([name, grp, L.kind]);
      }
      return { root, parts };
    },
  };
}

/** Write an object: its two levels from its maker, its entry, its files, its index item. */
async function writeObject(C, make, notes, tags) {
  const levels = [];
  let kinds = null;
  for (let lv = 0; lv < BK.segs.length; lv++) {
    const { root, parts } = make(BK.segs[lv], lv).root(lv);
    const material = Object.fromEntries(parts.map(([n, , k]) => [n, SIM[k] ?? 'steel']));
    if (!lv) kinds = material;
    levels.push(await bakedTextures(bakeObject(root, parts.map(([n, g]) => [n, g]), { looks: 'mat', frame: 'own', material })));
  }
  const [B0] = levels;
  const physOf = (name) => (kinds?.[name] === 'wood' ? PHYS.wood : PHYS.steel);
  for (const r of B0.mesh.regions) r.phys = { ...physOf(r.name) };
  const id = C.id;
  const had = await readFile(base(id, 'entry.json'), 'utf8').then(JSON.parse).catch(() => null);
  const E = {
    id,
    name: C.name,
    tags: ['park', ...tags],
    category: 'Props',
    source: 'designed',
    created: had?.created ?? 1798675200000,
    rev: had?.rev ?? 0,
    notes,
    kg: C.kg,
    transform: { scale: 1, height: null, up: 'y', rot: [0, 0, 0], pivot: 'origin' },
    pieces: B0.pieces.map((p) => ({ ...p, phys: { ...physOf(p.name) } })),
    physics: B0.physics,
    design: { from: 'parkKit' },
  };
  await store.save(E, { register: false });
  await saveDesign(store, B0.mesh, { entry: E, name: C.name, design: { from: 'parkKit' } });
  for (let lv = 1; lv < levels.length; lv++) await saveLevelMesh(store, id, lv, levels[lv].mesh, { frame: 'file' });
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
  console.log(`bakeParkKit: ${id} (${files.map((f) => `${f.name} ${(f.data.length / 1024).toFixed(1)} kB`).join(', ')})`);
}

const CREDIT = 'Baked by scripts/bakeParkKit.mjs from src/files/rules/parkKit.json (CC0: our own shapes); placed by the parks\' layout files (public/library/parks/), laid out by src/world/gen/city/parks.js (FEAT-479).';

/* ───────────────────────────── the swing set ───────────────────────────── */
if (want('swing')) {
  const S = BK.swing;
  const make = (q) => {
    const P = Pieces();
    const R = q.round;
    const hz = S.span / 2;
    for (const z of [-hz, hz]) for (const x of [-S.splay, S.splay]) P.add('Frame', 'frame', bar([x, 0, z], [0, S.height, z], S.leg, R));
    P.add('Frame', 'frame', bar([0, S.height, -hz - 0.05], [0, S.height, hz + 0.05], S.beam, R));
    for (const z of S.seats) {
      const [sx, st, sw] = S.seat;
      P.add('Seats', 'rubber', box(sx, st, sw, 0, S.seatY, z));
      for (const dz of [-S.chainGap, S.chainGap]) P.add('Chains (small)', 'steel', bar([0, S.height - S.beam, z + dz], [0, S.seatY + st / 2, z + dz * 0.95], S.chain, 4));
      // (the far level: the chains as one bar each side, thicker)
      if (q === BK.segs[1]) for (const dz of [-S.chainGap, S.chainGap]) P.add('Ropes', 'steel', bar([0, S.height - S.beam, z + dz], [0, S.seatY, z + dz], S.chain * 2, 3));
    }
    return P;
  };
  await writeObject({ id: PARK_KIT_IDS.swing, name: 'Swing set', kg: 140 }, make, `A playground swing set: two A-frames of painted steel tube and a top beam, two rubber seats on chains (the chains small: close up only; far off a bar each). The seats swing along x. ${CREDIT}`, ['playground', 'swing', 'children']);
}

/* ───────────────────────────── the slide ───────────────────────────── */
if (want('slide')) {
  const S = BK.slide;
  const make = (q) => {
    const P = Pieces();
    const R = q.round;
    const [dw, dd] = S.deckSize;
    const x0 = -dw / 2, x1 = dw / 2, hz = dd / 2;
    // (the deck on four posts, the ladder up its back (−x), the chute down from its front (+x) to the ground)
    for (const x of [x0, x1]) for (const z of [-hz, hz]) P.add('Frame', 'frameBlue', bar([x, 0, z], [x, S.deck + 0.9, z], S.post, R));
    P.add('Deck', 'timber', box(dw, 0.05, dd, 0, S.deck, 0));
    for (const z of [-hz, hz]) P.add('Frame', 'frameBlue', bar([x0, S.deck + 0.85, z], [x1, S.deck + 0.85, z], S.rail, R));
    const lx = x0 - S.ladder;
    for (const z of [-S.ladder / 2, S.ladder / 2]) P.add('Ladder', 'frameBlue', bar([lx, 0, z], [x0, S.deck, z], S.rail, R));
    for (let k = 1; k <= S.rungs; k++) {
      const t = k / (S.rungs + 1);
      P.add('Ladder', 'frameBlue', bar([lx + (x0 - lx) * t, S.deck * t, -S.ladder / 2], [lx + (x0 - lx) * t, S.deck * t, S.ladder / 2], S.rail * 0.8, Math.max(4, R >> 1)));
    }
    const len = Math.hypot(S.run, S.deck), ang = Math.atan2(S.deck, S.run);
    const bed = box(len, 0.03, S.chute, len / 2, 0, 0);
    const walls = [box(len, S.wall, 0.02, len / 2, S.wall / 2, -S.chute / 2), box(len, S.wall, 0.02, len / 2, S.wall / 2, S.chute / 2)];
    for (const g of [bed, ...walls]) {
      g.rotateZ(-ang);
      g.translate(x1, S.deck, 0);
    }
    P.add('Chute', 'slide', bed);
    for (const g of walls) P.add('Chute', 'slide', g);
    return P;
  };
  await writeObject({ id: PARK_KIT_IDS.slide, name: 'Playground slide', kg: 180 }, make, `A playground slide: a timber deck on four painted posts with a rail round it, a ladder up its back (−x), a steel chute with low side walls down from its front to the ground toward +x. ${CREDIT}`, ['playground', 'slide', 'children']);
}

/* ───────────────────────────── the climbing frame ───────────────────────────── */
if (want('climb')) {
  const C = BK.climb;
  const make = (q) => {
    const P = Pieces();
    const R = Math.max(4, q.round >> 1);
    const [sx, sy, sz] = C.size, n = C.cells;
    const xs = Array.from({ length: n + 1 }, (_, i) => -sx / 2 + (sx * i) / n), ys = Array.from({ length: n + 1 }, (_, i) => (sy * i) / n), zs = Array.from({ length: n + 1 }, (_, i) => -sz / 2 + (sz * i) / n);
    for (const x of xs) for (const z of zs) P.add('Uprights', 'frameRed', bar([x, 0, z], [x, sy, z], C.bar * 1.4, R));
    for (const y of ys.slice(1)) {
      for (const z of zs) P.add('Bars', 'frame', bar([-sx / 2, y, z], [sx / 2, y, z], C.bar, R));
      for (const x of xs) P.add('Bars', 'frame', bar([x, y, -sz / 2], [x, y, sz / 2], C.bar, R));
    }
    return P;
  };
  await writeObject({ id: PARK_KIT_IDS.climb, name: 'Climbing frame', kg: 160 }, make, `A playground climbing frame: a lattice of painted steel bars, ${BK.climb.cells} cells each way, red uprights and green rungs. ${CREDIT}`, ['playground', 'climbing', 'children']);
}

/* ───────────────────────────── the football goal ───────────────────────────── */
if (want('goal')) {
  const G = BK.goal;
  const make = (q, lv) => {
    const P = Pieces();
    const R = q.round, hw = G.width / 2;
    // (its mouth toward +x: posts at x = 0, its back frame and net behind it toward −x)
    for (const z of [-hw, hw]) P.add('Posts', 'white', bar([0, 0, z], [0, G.height, z], G.post, R));
    P.add('Posts', 'white', bar([0, G.height, -hw - G.post], [0, G.height, hw + G.post], G.post, R));
    for (const z of [-hw, hw]) {
      P.add('Back frame', 'steel', bar([0, G.height, z], [-G.depth * 0.5, G.height * 0.85, z], G.back, Math.max(4, R >> 1)));
      P.add('Back frame', 'steel', bar([-G.depth * 0.5, G.height * 0.85, z], [-G.depth, 0, z], G.back, Math.max(4, R >> 1)));
    }
    P.add('Back frame', 'steel', bar([-G.depth, 0.02, -hw], [-G.depth, 0.02, hw], G.back, Math.max(4, R >> 1)));
    if (!lv) {
      // (the net: its cords on a mesh behind the mouth; small, close up only)
      for (let z = -hw; z <= hw + 1e-6; z += G.mesh) P.add('Net (small)', 'net', bar([-G.depth * 0.5, G.height * 0.85, z], [-G.depth, 0.02, z], G.cord, 3));
      for (let y = G.mesh; y < G.height * 0.85; y += G.mesh) {
        const x = -G.depth + (y / (G.height * 0.85)) * G.depth * 0.5;
        P.add('Net (small)', 'net', bar([x, y, -hw], [x, y, hw], G.cord, 3));
      }
    }
    return P;
  };
  await writeObject({ id: PARK_KIT_IDS.goal, name: 'Football goal', kg: 90 }, make, `A park football goal ${BK.goal.width} × ${BK.goal.height} m: white posts and crossbar, its mouth toward +x, a steel back frame behind it and its net's cords (small: close up only). ${CREDIT}`, ['sport', 'football', 'goal']);
}

/* ───────────────────────────── the basketball hoop ───────────────────────────── */
if (want('hoop')) {
  const H = BK.hoop;
  const make = (q, lv) => {
    const P = Pieces();
    const R = q.round;
    const [bt, bh, bw] = H.board;
    P.add('Pole', 'frameBlue', bar([-H.behind, 0, 0], [-H.behind, H.height + bh * 0.4, 0], H.pole, R));
    P.add('Pole', 'frameBlue', bar([-H.behind, H.height + 0.1, 0], [-bt, H.height + 0.1, 0], H.arm, Math.max(4, R >> 1)));
    P.add('Board', 'board', box(bt, bh, bw, -bt / 2, H.height + bh / 2 - 0.15, 0));
    const ring = new THREE.TorusGeometry(H.ring, H.ringT, Math.max(4, R >> 2), R * 2);
    ring.rotateX(Math.PI / 2);
    P.add('Ring', 'orange', ring.translate(H.ring + 0.15, H.height, 0));
    if (!lv) P.add('Ring bracket (small)', 'orange', box(0.15, 0.02, 0.1, 0.075, H.height, 0));
    return P;
  };
  await writeObject({ id: PARK_KIT_IDS.hoop, name: 'Basketball hoop', kg: 120 }, make, `A basketball hoop: a painted pole behind (−x), its arm to the white backboard, the orange ring at ${BK.hoop.height} m toward +x. ${CREDIT}`, ['sport', 'basketball', 'court']);
}

/* ───────────────────────────── the tennis net ───────────────────────────── */
if (want('tennis')) {
  const T = BK.tennis;
  const make = (q, lv) => {
    const P = Pieces();
    const R = q.round, hl = T.length / 2;
    for (const z of [-hl, hl]) P.add('Posts', 'steel', bar([0, 0, z], [0, T.height, z], T.posts, R));
    // (the net across z, its top sagging to the centre's height; its white band along the top)
    const N = lv ? 2 : 8;
    for (let k = 0; k < N; k++) {
      const z0 = -hl + (T.length * k) / N, z1 = -hl + (T.length * (k + 1)) / N;
      const sag = (z) => T.height - (T.height - T.centre) * (1 - (z / hl) ** 2);
      const top = (sag(z0) + sag(z1)) / 2;
      P.add('Net', 'tableTop', box(T.net, top - 0.05, z1 - z0, 0, (top - 0.05) / 2 + 0.05, (z0 + z1) / 2));
      P.add('Band', 'white', box(T.net * 2, T.band, z1 - z0, 0, top - T.band / 2, (z0 + z1) / 2));
    }
    return P;
  };
  await writeObject({ id: PARK_KIT_IDS.tennis, name: 'Tennis net', kg: 40 }, make, `A tennis net ${BK.tennis.length} m across z between its two posts, ${BK.tennis.height} m at the posts and ${BK.tennis.centre} m at the middle, its white band along the top. ${CREDIT}`, ['sport', 'tennis', 'court', 'net']);
}

/* ───────────────────────────── the picnic table ───────────────────────────── */
if (want('picnic')) {
  const T = BK.picnic;
  const make = (q) => {
    const P = Pieces();
    const [tw, tt, th] = T.top, [bw, bt, bh] = T.bench, L = T.length;
    P.add('Top', 'timber', box(L, tt, tw, 0, th, 0));
    for (const z of [-T.benchOut, T.benchOut]) P.add('Benches', 'timber', box(L, bt, bw, 0, bh, z));
    // (the A legs at either end, a rail under the benches)
    for (const x of [-L / 2 + 0.25, L / 2 - 0.25]) {
      for (const s of [-1, 1]) P.add('Legs', 'timber', bar([x, th - tt, s * 0.15], [x, 0, s * (T.benchOut + 0.15)], T.leg / 2, 4));
      P.add('Legs', 'timber', box(T.leg, T.leg, T.benchOut * 2 + bw, x, bh - 0.06, 0));
    }
    return P;
  };
  await writeObject({ id: PARK_KIT_IDS.picnic, name: 'Picnic table', kg: 70 }, make, `A park picnic table of timber: its top and a bench along each side (z), on legs at either end. ${CREDIT}`, ['picnic', 'table', 'bench', 'seat']);
}

/* ───────────────────────────── the café table and parasol ───────────────────────────── */
if (want('cafe')) {
  const C = BK.cafe;
  const make = (q) => {
    const P = Pieces();
    const R = q.round;
    const [tr, th] = C.table, [pr, ph, pd] = C.parasol;
    const top = new THREE.CylinderGeometry(tr, tr, 0.03, R).translate(0, th, 0);
    P.add('Table', 'tableTop', top);
    P.add('Table', 'tableTop', bar([0, 0, 0], [0, th, 0], C.pole * 1.4, Math.max(4, R >> 1)));
    P.add('Table', 'tableTop', new THREE.CylinderGeometry(0.22, 0.25, 0.04, R).translate(0, 0.02, 0));
    P.add('Parasol', 'steel', bar([0, th, 0], [0, ph, 0], C.pole, Math.max(4, R >> 1)));
    P.add('Canopy', 'canvas', new THREE.ConeGeometry(pr, pd, Math.max(6, R), 1, true).translate(0, ph - pd / 2 + 0.05, 0));
    const [sw, st, sd, sy] = C.seat;
    for (const [x, z] of C.chairs) {
      const out = Math.sign(x) || 1;
      P.add('Chairs', 'tableTop', box(sw, st, sd, x, sy, z));
      P.add('Chairs', 'tableTop', box(0.03, C.back, sd, x + (out * sw) / 2, sy + C.back / 2, z));
      for (const dx of [-sw / 2 + 0.03, sw / 2 - 0.03]) for (const dz of [-sd / 2 + 0.03, sd / 2 - 0.03]) P.add('Chairs', 'tableTop', bar([x + dx, 0, z + dz], [x + dx, sy, z + dz], 0.012, 4));
    }
    return P;
  };
  await writeObject({ id: PARK_KIT_IDS.cafe, name: 'Café table with parasol', kg: 45 }, make, `A café terrace's table under its canvas parasol, two chairs at it (along x), for the park kiosk's terrace. ${CREDIT}`, ['cafe', 'table', 'parasol', 'chair', 'terrace']);
}

await writeFile(base('index.json') + '.tmp', JSON.stringify(index, null, 1).replace(/\n/g, '\r\n') + '\r\n');
await rename(base('index.json') + '.tmp', base('index.json'));
console.log('bakeParkKit: index written');
