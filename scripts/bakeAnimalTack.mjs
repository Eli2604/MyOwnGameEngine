#!/usr/bin/env node
/**
 * Animal tack baked into 📦 library objects from numbers (FEAT-461, WP-TACK; CC0: our own shapes): a dog's collar, harness
 * and leash, a horse's saddle (pad, seat, flaps, girth, stirrup leathers and irons), bridle and bit, reins resting on the
 * neck and saddlebags, each fitted to the creature's own body by rays cast at it (src/files/rules/animalTack.json bake):
 *
 *  - the dog's: in its parts' frames (render/dogs.js buildDog on the shepherd at size 1: the neck's node for the collar
 *    and the leash, the body's for the harness), cast at its body, neck and head parts (not its legs, tail, ears); each
 *    piece "<name> @neck" or "@body", fitted to another breed and size when worn (render/animalTack.js: its scale, its fur);
 *  - the horse's: in its figure's bind pose (public/library/objects/creatures/animals/horse/figure.glb, its hide), each
 *    piece on its bones ("@body~chest": blended by distance when worn);
 *  - a knight's horse cloth (FEAT-465): the barding and the caparison (horseCloth), one sheet drawn both sides hung round
 *    the horse from its spine, a ring round its neck and its croup, its uv the heraldry's tile (worn in its rider's colours);
 *  - the elephant's howdah (FEAT-480, WP-ANIMALRIDE: elephantHowdah): in its figure's bind pose, its quilt and girths fitted to
 *    its hide by rays, its frame, benches, rail and canopy boards and rods on it, the mahout's neck pad and rope.
 *
 * Every band, strap and pad a sheet of the body's surface (its points where the rays meet the skin, out along its normal by
 * the gap and the thickness), the irons, rings, bit, buckles and tag small solids. Two levels: object.glb (the rules'
 * segs[0], its small pieces "(small)": drawn close up only) and lod1.glb (segs[1], no small pieces). Looks from the
 * material library (leather, fabric, steel, brass in the rules' colours): no hand-made material, no picture.
 *
 *   node scripts/bakeAnimalTack.mjs                      write them all (entry.json, object.glb, lod1.glb) and their index items
 *   node scripts/bakeAnimalTack.mjs dogCollar horseSaddle  only those (the rules' bake keys; horseBarding, horseCaparison,
 *                                                        elephantHowdah, beastCollar: WP-TACK3, cattle and goats' collar)
 *
 * Then: node scripts/codeObjects.mjs --check, node --test test/animalTack.test.js, and the pictures
 * (node scripts/objectThumbs.mjs --only kit/tack/<id>).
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
const { readFigure } = await import('../src/objects/figureFile.js');
const RULES = JSON.parse(readFileSync(join(ROOT, 'src/files/rules/animalTack.json'), 'utf8'));
const BK = RULES.bake;
const DEG = Math.PI / 180;

const KIT_CATEGORY = 'Kit (gear, garments, helmets, weapons)';
const RIGID = { role: 'body', body: 'rigid', wind: 'none', stiffness: 1, hit: 'weak', bounce: 0.1, friction: 0.6, damping: 0 };
const SIM_OF = { leather: 'fabric', fabric: 'fabric', steel: 'steel', brass: 'brass', wood: 'wood' };

const store = new ModelStore();
const index = JSON.parse(await readFile(base('index.json'), 'utf8'));
if (index.format !== INDEX_FORMAT) throw new Error('index.json: not the project objects index');

/* ───────────────────────────── vectors, rays ───────────────────────────── */
const V = (a, b, c) => (Array.isArray(a) ? new THREE.Vector3(a[0], a[1], a[2]) : new THREE.Vector3(a, b, c));
const ray = new THREE.Raycaster();
/**
 * The skin met by a ray along dir from `centre`: out (the horse's barrel, no surface inside it: from inside, the first
 * surface met going out) or else from `far` out back toward the centre (the dog's parts, overlapping solids; the horse's
 * head and neck, folds inside them: the outermost surface within far). → { p, n (out) } or null.
 */
function skinAt(meshes, centre, dir, far = 1.5, OUT = false) {
  const d = dir.clone().normalize();
  if (OUT) ray.set(centre.clone(), d.clone());
  else ray.set(centre.clone().addScaledVector(d, far), d.clone().negate());
  ray.far = OUT ? far : far * 2;
  const H = ray.intersectObjects(meshes, false)[0];
  if (!H) return null;
  const n = H.face ? H.face.normal.clone().transformDirection(H.object.matrixWorld) : d.clone();
  if (n.dot(d) < 0) n.negate();
  // (the skin's normal and the ray's way blended: a strap lies smooth over a coarse mesh)
  return { p: H.point.clone(), n: n.multiplyScalar(0.6).addScaledVector(d, 0.4).normalize() };
}
/** A plane's basis: its up (the world's up in the plane, else z), its side (toward +x), its normal. */
function planeBasis(normal) {
  const n = normal.clone().normalize();
  const up = V(0, 1, 0).addScaledVector(n, -n.y);
  if (up.lengthSq() < 1e-6) up.set(0, 0, 1).addScaledVector(n, -n.z);
  up.normalize();
  const side = new THREE.Vector3().crossVectors(up, n);
  if (side.x < 0) side.negate();
  return { n, up, side };
}
/** The skin round a plane (centre, normal) at angles θ (deg; 0 its up, + toward +x): [{ p, n, a }] (a miss: left out). */
function ringOnSkin(meshes, centre, normal, thetas, far = 1.5) {
  const B = planeBasis(normal);
  const out = [];
  for (const a of thetas) {
    const dir = B.up.clone().multiplyScalar(Math.cos(a * DEG)).addScaledVector(B.side, Math.sin(a * DEG));
    const h = skinAt(meshes, centre, dir, far);
    if (h) out.push({ ...h, a });
  }
  return out;
}
const range = (a, b, n) => Array.from({ length: n }, (_, k) => a + ((b - a) * k) / Math.max(1, n - 1));
const ringAngles = (n) => Array.from({ length: n }, (_, k) => (360 * k) / n);

/* ───────────────────────────── sheets ───────────────────────────── */
/**
 * A sheet over the skin as a solid: G[u][v] = { p (on the skin), n (out) }, its inner face `clear` out from the skin, its
 * outer clear + t(u, v) (a number or a function); closedU: u wraps round (a band). → BufferGeometry (indexed, its normals).
 */
function sheet(G, clear, t, closedU = false) {
  const nu = G.length, nv = G[0].length;
  const T = typeof t === 'function' ? t : () => t;
  const pos = [];
  const at = (u, v, out) => {
    const q = G[u][v];
    const o = clear + (out ? T(u, v) : 0);
    return [q.p.x + q.n.x * o, q.p.y + q.n.y * o, q.p.z + q.n.z * o];
  };
  // inner layer then outer layer
  for (const out of [0, 1]) for (let u = 0; u < nu; u++) for (let v = 0; v < nv; v++) pos.push(...at(u, v, out));
  const id = (u, v, out) => out * nu * nv + (((u % nu) + nu) % nu) * nv + v;
  const idx = [];
  const P = (i) => V(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
  // (each quad wound so its face looks the way given)
  const quad = (a, b, c, d, look) => {
    const n = new THREE.Vector3().crossVectors(P(b).sub(P(a)), P(c).sub(P(a)));
    if (n.dot(look) >= 0) idx.push(a, b, c, a, c, d);
    else idx.push(a, c, b, a, d, c);
  };
  const nOf = (u, v) => G[((u % nu) + nu) % nu][v].n;
  const U = closedU ? nu : nu - 1;
  for (let u = 0; u < U; u++)
    for (let v = 0; v < nv - 1; v++) {
      const look = nOf(u, v).clone().add(nOf(u + 1, v + 1));
      quad(id(u, v, 1), id(u + 1, v, 1), id(u + 1, v + 1, 1), id(u, v + 1, 1), look);
      quad(id(u, v, 0), id(u + 1, v, 0), id(u + 1, v + 1, 0), id(u, v + 1, 0), look.clone().negate());
    }
  // the edges' walls
  const wall = (a0, b0, away) => quad(a0, b0, b0 + nu * nv, a0 + nu * nv, away);
  for (let u = 0; u < U; u++) {
    for (const v of [0, nv - 1]) {
      const away = G[u % nu][v].p.clone().sub(G[u % nu][v === 0 ? 1 : nv - 2].p);
      wall(id(u, v, 0), id(u + 1, v, 0), away);
    }
  }
  if (!closedU)
    for (let v = 0; v < nv - 1; v++)
      for (const u of [0, nu - 1]) {
        const away = G[u][v].p.clone().sub(G[u === 0 ? 1 : nu - 2][v].p);
        wall(id(u, v, 0), id(u, v + 1, 0), away);
      }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
/** A strap along a path of { p, n } (its width across the path in the skin's plane): the sheet's rows. */
function strapRows(path, w) {
  return path.map((q, k) => {
    const a = path[Math.max(0, k - 1)].p, b = path[Math.min(path.length - 1, k + 1)].p;
    const along = b.clone().sub(a).normalize();
    const side = new THREE.Vector3().crossVectors(q.n, along).normalize();
    return [-0.5, 0.5].map((s) => ({ p: q.p.clone().addScaledVector(side, s * w), n: q.n.clone() }));
  });
}
/** Points along a polyline, n of them. */
function along(pts, n) {
  const L = [0];
  for (let k = 1; k < pts.length; k++) L.push(L[k - 1] + pts[k].distanceTo(pts[k - 1]));
  return range(0, L.at(-1), n).map((s) => {
    let k = 1;
    while (k < pts.length - 1 && L[k] < s) k++;
    const t = (s - L[k - 1]) / Math.max(1e-9, L[k] - L[k - 1]);
    return pts[k - 1].clone().lerp(pts[k], Math.min(1, Math.max(0, t)));
  });
}
/** A tube along points (closed: a loop). */
const tube = (pts, r, segs, radial, closed = false) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, closed), segs, r, radial, closed);
/** A torus of radius R (tube r) round the axis given, at c. */
function ringAt(c, axis, R, r, segs) {
  const g = new THREE.TorusGeometry(R, r, Math.max(4, Math.round(segs / 3)), segs);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), axis.clone().normalize()));
  return g.translate(c.x, c.y, c.z);
}
/** A box of sizes [across, along, out] at c, its out along n, its along `dir`. */
function boxAt(c, n, dir, size) {
  const g = new THREE.BoxGeometry(size[0], size[1], size[2]);
  const z = n.clone().normalize(), y = dir.clone().addScaledVector(z, -dir.dot(z)).normalize(), x = new THREE.Vector3().crossVectors(y, z);
  g.applyMatrix4(new THREE.Matrix4().makeBasis(x, y, z).setPosition(c));
  return g;
}
/** A cylinder from a to b of radius r. */
function rodAt(a, b, r, segs) {
  const g = new THREE.CylinderGeometry(r, r, a.distanceTo(b), segs, 1, false);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize()));
  return g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
}

/* ───────────────────────────── the objects ───────────────────────────── */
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
        const L = BK.looks[P.look];
        const grp = new THREE.Group();
        grp.name = name;
        for (const g of P.geos) grp.add(new THREE.Mesh(g, mat(L.kind, { color: L.color, ...(L.side ? { side: L.side } : {}) })));
        root.add(grp);
        parts.push([name, grp]);
      }
      return { root, parts, looks: Object.fromEntries([...M].map(([n, P]) => [n, P.look])) };
    },
  };
}

/** Write an object: its level 0 and level 1 from its maker, its entry, its files, its index item. */
async function writeObject(C, make, notes, tags) {
  const levels = [];
  for (let lv = 0; lv < BK.segs.length; lv++) {
    const { root, parts, looks } = make(BK.segs[lv], lv).root(lv);
    const material = Object.fromEntries(parts.map(([n]) => [n, SIM_OF[BK.looks[looks[n]].kind] ?? 'fabric']));
    levels.push(await bakedTextures(bakeObject(root, parts, { looks: 'mat', frame: 'own', material })));
  }
  const [B0] = levels;
  for (const r of B0.mesh.regions) r.phys = { ...RIGID };
  const id = C.id;
  const had = await readFile(base(id, 'entry.json'), 'utf8').then(JSON.parse).catch(() => null);
  const E = {
    id,
    name: C.name,
    tags: ['gear', 'tack', 'worn:animal', ...tags],
    category: KIT_CATEGORY,
    source: 'designed',
    created: had?.created ?? 1767225600000,
    rev: had?.rev ?? 0,
    notes,
    kg: C.kg,
    transform: { scale: 1, height: null, up: 'y', rot: [0, 0, 0], pivot: 'origin' },
    pieces: B0.pieces.map((p) => ({ ...p, phys: { ...RIGID } })),
    physics: B0.physics,
    design: { from: 'animalTack' },
  };
  await store.save(E, { register: false });
  await saveDesign(store, B0.mesh, { entry: E, name: C.name, design: { from: 'animalTack' } });
  for (let lv = 1; lv < levels.length; lv++) await saveLevelMesh(store, id, lv, levels[lv].mesh, { frame: 'file' });
  const S = await store.get(id);
  const files = await store.files(id);
  const dir = base(id);
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  for (const f of files) await writeFile(join(dir, f.name), Buffer.from(f.data));
  const when = new Date().toISOString();
  const { thumb: _t, ...body } = S;
  await writeFile(join(dir, 'entry.json'), JSON.stringify({ ...body, notes, category: KIT_CATEGORY, savedAt: when }, null, 1).replace(/\n/g, '\r\n') + '\r\n');
  const item = { id, name: S.name, rev: S.rev ?? 0, savedAt: when, files: files.map((f) => f.name) };
  const ix = index.items.findIndex((x) => x.id === id);
  if (ix >= 0) index.items[ix] = item;
  else index.items.push(item);
  console.log(`bakeAnimalTack: ${id} (${files.map((f) => `${f.name} ${(f.data.length / 1024).toFixed(1)} kB`).join(', ')})`);
}

/* ───────────────────────────── the bodies ───────────────────────────── */
/** The dog's body, neck and head parts (not its legs, tail, ears, eyes) as meshes in a node's frame at size 1. */
async function dogBody() {
  const { buildDog } = await import('../src/render/dogs.js');
  const F = buildDog('shepherd', 1);
  if (!F) throw new Error('the dog\'s figure was not read');
  F.root.updateMatrixWorld(true);
  const skip = new Set();
  const out = (o) => o?.traverse?.((x) => skip.add(x));
  for (const L of Object.values(F.legs ?? {})) out(L.top);
  for (const t of F.tail ?? []) out(t);
  for (const e of F.ears ?? []) out(e.m ?? e);
  for (const e of F.eyes ?? []) out(e);
  out(F.tongue);
  out(F.teeth);
  const src = [];
  F.root.traverse((o) => o.isMesh && !skip.has(o) && src.push(o));
  /** Its meshes in node's frame. */
  return (node) => {
    const inv = node.matrixWorld.clone().invert();
    return src.map((o) => {
      const g = o.geometry.clone();
      for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
      g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
      m.updateMatrixWorld(true);
      return m;
    });
  };
  // (F.neck, F.body: the frames)
}
/** The horse's hide in its bind pose (its figure's untacked variant). */
function horseHide() {
  const f = readFigure(readFileSync(join(ROOT, 'public/library/objects/creatures/animals/horse/figure.glb')));
  const key = Object.keys(f.data.variants).find((k) => k.endsWith('|0') && !f.data.variants[k].as) ?? f.data.default;
  const H = f.geometries[f.data.variants[key].hide];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(H.attributes.position.array, 3));
  g.setIndex(new THREE.BufferAttribute(H.index.array, 1));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  m.updateMatrixWorld(true);
  return { meshes: [m], bones: Object.fromEntries(f.bones.map((b) => [b.name, V(b.pos)])) };
}

/* ───────────────────────────── a dog's ───────────────────────────── */
const ROD = (q, k) => Math.max(4, Math.round(k * q.tube));

async function dogTack() {
  const { buildDog } = await import('../src/render/dogs.js');
  const F = buildDog('shepherd', 1);
  F.root.updateMatrixWorld(true);
  const meshesIn = await dogBody();
  const neckM = meshesIn(F.neck), bodyM = meshesIn(F.body);
  const A = RULES.anchors.dog;

  if (want('dogCollar')) {
    const C = BK.dogCollar;
    const make = (q) => {
      const P = Pieces();
      const rows = [-C.w / 2, C.w / 2].map((dz) => ringOnSkin(neckM, V(0, 0, C.z + dz), V(0, 0, 1), ringAngles(q.ring)));
      const G = rows[0].map((_, k) => [rows[0][k], rows[1][Math.min(k, rows[1].length - 1)]]);
      P.add('Collar @neck', 'leather', sheet(G, C.clear, C.t, true));
      const ring = V(A.ring.at);
      P.add('D-ring @neck (small)', 'steel', ringAt(ring, V(1, 0, 0), C.ring.R, C.ring.r, q.ring >> 1));
      const bk = ringOnSkin(neckM, V(0, 0, C.z), V(0, 0, 1), [C.buckle.theta])[0];
      if (bk) P.add('Buckle @neck (small)', 'brass', boxAt(bk.p.clone().addScaledVector(bk.n, C.clear + C.t + C.buckle.t / 2), bk.n, V(0, 0, 1), [C.buckle.h, C.buckle.w, C.buckle.t]));
      const tg = ringOnSkin(neckM, V(0, 0, C.z), V(0, 0, 1), [C.tag.theta])[0];
      if (tg) {
        const c = tg.p.clone().addScaledVector(tg.n, C.clear + C.t + C.tag.drop);
        const g = new THREE.CylinderGeometry(C.tag.r, C.tag.r, C.tag.t, 16);
        g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), V(1, 0, 0)));
        P.add('Tag @neck (small)', 'brass', g.translate(c.x, c.y, c.z));
      }
      return P;
    };
    await writeObject(C, make, `A dog's collar (FEAT-461): a leather band round its neck where it meets the head, its D-ring at the back of the neck (the leash's ring, src/files/rules/animalTack.json anchors.dog.ring), a brass buckle at its side and a tag under its throat (small: close up only). Authored in the neck's frame of the shepherd at size 1 (render/dogs.js buildDog), fitted to the skin there by rays; fitted to another breed's and size's neck and fur when worn (render/animalTack.js). Baked by scripts/bakeAnimalTack.mjs (CC0).`, ['tack:dog', 'collar']);
  }

  if (want('dogHarness')) {
    const H = BK.dogHarness;
    const make = (q) => {
      const P = Pieces();
      const band = (centre, normal, w, n) => {
        const B = planeBasis(V(normal));
        const rows = [-w / 2, w / 2].map((d) => ringOnSkin(bodyM, V(centre).addScaledVector(B.n, d), B.n, ringAngles(n)));
        return rows[0].map((_, k) => [rows[0][k], rows[1][Math.min(k, rows[1].length - 1)]]);
      };
      const chestC = [0, 0.02, H.chest.z];
      P.add('Chest band @body', 'webbing', sheet(band(chestC, [0, 0, 1], H.chest.w, q.ring), H.chest.clear, H.chest.t, true));
      P.add('Neck loop @body', 'webbing', sheet(band(H.neck.centre, H.neck.normal, H.neck.w, q.ring), H.neck.clear, H.neck.t, true));
      // (the back strap and the one under the chest: from the neck loop's top and bottom to the chest band's)
      const top0 = ringOnSkin(bodyM, V(H.neck.centre), V(H.neck.normal), [0])[0], top1 = ringOnSkin(bodyM, V(chestC), V(0, 0, 1), [0])[0];
      const bot0 = ringOnSkin(bodyM, V(H.neck.centre), V(H.neck.normal), [180])[0], bot1 = ringOnSkin(bodyM, V(chestC), V(0, 0, 1), [180])[0];
      const onBody = (a, b, n, up) =>
        along([a.p, b.p], n).map((x) => skinAt(bodyM, V(0, 0.02, x.z), V(0, up, 0).addScaledVector(x.clone().sub(V(0, 0.02, x.z)).normalize(), 1))).filter(Boolean);
      const back = top0 && top1 ? onBody(top0, top1, Math.max(4, q.ring >> 2), 0.2) : [];
      if (back.length > 1) P.add('Back strap @body', 'webbing', sheet(strapRows(back, H.back.w), H.chest.clear, H.back.t));
      const belly = bot0 && bot1 ? onBody(bot0, bot1, Math.max(4, q.ring >> 2), -0.2) : [];
      if (belly.length > 1) P.add('Chest strap @body', 'webbing', sheet(strapRows(belly, H.belly.w), H.chest.clear, H.belly.t));
      // (the handle: an arch over the back strap)
      if (back.length > 1) {
        const mid = back[Math.round((back.length - 1) * H.handle.at)];
        const dirZ = back.at(-1).p.clone().sub(back[0].p).normalize();
        const o = mid.p.clone().addScaledVector(mid.n, H.chest.clear + H.back.t);
        const pts = [-1, -0.6, 0, 0.6, 1].map((s) => o.clone().addScaledVector(dirZ, (s * H.handle.len) / 2).addScaledVector(mid.n, H.handle.h * (1 - s * s)));
        P.add('Handle @body', 'webbing', tube(pts, H.handle.t, Math.max(6, q.tube), Math.max(4, q.tube >> 1)));
      }
      P.add('D-ring @body (small)', 'steel', ringAt(V(A.harnessRing.at), V(1, 0, 0), H.ring.R, H.ring.r, q.ring >> 1));
      for (const a of [90, -90]) {
        const s = ringOnSkin(bodyM, V(chestC), V(0, 0, 1), [a])[0];
        if (s) P.add('Buckles @body (small)', 'steel', boxAt(s.p.clone().addScaledVector(s.n, H.chest.clear + H.chest.t + H.buckle.t / 2), s.n, V(0, 1, 0), [H.buckle.w, H.buckle.h, H.buckle.t]));
      }
      return P;
    };
    await writeObject(H, make, `A dog's harness (FEAT-461; kit.json animalCloth.harness for a dog): webbing round its chest behind the forelegs and round the base of its neck, a strap along its back with a handle and the leash's D-ring (anchors.dog.harnessRing), a strap under its chest between the forelegs, side-release buckles (small). Authored in the body's frame of the shepherd at size 1, fitted to its chest by rays; fitted to another breed and its fur when worn. Baked by scripts/bakeAnimalTack.mjs (CC0).`, ['tack:dog', 'harness']);
  }

  if (want('dogLeash')) {
    const L = BK.dogLeash;
    const toNeck = F.neck.matrixWorld.clone().invert();
    // (its path in the root's frame at rest, into the neck's: hanging from the ring down its chest to its handle's loop)
    const pts = L.path.map((p) => V(p).applyMatrix4(toNeck));
    pts[0] = V(A.ring.at);
    const make = (q) => {
      const P = Pieces();
      const path = along(pts, Math.max(6, q.ring >> 1)).map((p, k, all) => {
        const a = all[Math.max(0, k - 1)], b = all[Math.min(all.length - 1, k + 1)];
        const t = b.clone().sub(a).normalize();
        const n = new THREE.Vector3().crossVectors(t, V(1, 0, 0)).normalize();
        return { p, n };
      });
      P.add('Leash @neck', 'webbing', sheet(strapRows(path, L.w), 0, L.t));
      const end = pts.at(-1), dir = end.clone().sub(pts.at(-2)).normalize();
      P.add('Hand loop @neck', 'webbing', ringAt(end.clone().addScaledVector(dir, L.loop.R), V(1, 0, 0), L.loop.R, L.t * 1.6, q.ring >> 1));
      P.add('Snap hook @neck (small)', 'steel', rodAt(pts[0], pts[0].clone().addScaledVector(pts[1].clone().sub(pts[0]).normalize(), L.hook.len), L.hook.r, ROD(q, 0.6)));
      return P;
    };
    await writeObject(L, make, `A dog's leash hanging from its collar's D-ring (FEAT-461): webbing down its chest to the hand loop, its snap hook on the ring (small). What is drawn of the leash where it is not a line of the simulation (a dog with nobody holding it far from the eye, the Rig's stand-in): held, tied or trailing near the eye it is a line (sim/animalTack.js, the rules' lines.leash) and only its snap hook is drawn. Authored in the neck's frame of the shepherd at size 1. Baked by scripts/bakeAnimalTack.mjs (CC0).`, ['tack:dog', 'leash']);
  }
}

/* ───────────────────────────── a horse's ───────────────────────────── */
async function horseTack() {
  const { meshes: hide, bones } = horseHide();
  const HEAD = 0.5; // (the head's and neck's rays from this far out: no fold inside them met, nor its chest or legs)
  const A = RULES.anchors.horse;
  /** The barrel's skin at z, θ (deg; 0 up, + its left), the rays from the axis at y. */
  const barrel = (y, z, a) => skinAt(hide, V(0, y, z), V(Math.sin(a * DEG), Math.cos(a * DEG), 0), 1.5, true);
  /** A grid over the barrel: rows by z, columns by θ (its half-angle by z: θmax(z)). */
  const grid = (y, z0, z1, nz, th, nth, mirror = 1) =>
    range(z0, z1, nz).map((z, i) => {
      const T = typeof th === 'function' ? th(z, i) : th;
      return range(T[0], T[1], nth).map((a) => barrel(y, z, a * mirror) ?? barrel(y, z, a * mirror * 0.98));
    }).filter((row) => row.every(Boolean));

  if (want('horseSaddle')) {
    const S = BK.horseSaddle;
    const make = (q) => {
      const P = Pieces();
      const [nz, nth] = q.grid;
      const zc = (S.pad.z[0] + S.pad.z[1]) / 2, hz = (S.pad.z[1] - S.pad.z[0]) / 2;
      // the pad: rounded at its corners
      const padTh = (z) => {
        const k = 1 - S.pad.round * Math.abs((z - zc) / hz) ** 4;
        return [-S.pad.theta * k, S.pad.theta * k];
      };
      P.add('Pad @body~chest', 'pad', sheet(grid(S.axisY, S.pad.z[0], S.pad.z[1], nz, padTh, nth), S.pad.clear, S.pad.t));
      const over = S.pad.clear + S.pad.t;
      // the seat: its tree and its cantle and pommel by the profile, lower at its sides
      const prof = (z) => {
        const T = S.seat.profile;
        for (let k = 1; k < T.length; k++) if (z <= T[k][0]) return T[k - 1][1] + ((T[k][1] - T[k - 1][1]) * (z - T[k - 1][0])) / (T[k][0] - T[k - 1][0]);
        return T.at(-1)[1];
      };
      const zs = range(S.seat.z[0], S.seat.z[1], nz);
      const seat = grid(S.axisY, S.seat.z[0], S.seat.z[1], nz, [-S.seat.theta, S.seat.theta], nth);
      P.add('Seat @body~chest', 'leather', sheet(seat, over, (u, v) => {
        const s = (2 * v) / (nth - 1) - 1;
        return S.seat.t + prof(zs[Math.min(u, zs.length - 1)]) * (1 - 0.6 * s * s);
      }));
      // the flaps over the pad either side
      for (const m of [1, -1]) P.add('Flaps @body~chest', 'leather', sheet(grid(S.axisY, S.flap.z[0], S.flap.z[1], Math.max(3, nz >> 1), S.flap.theta, Math.max(3, nth >> 1), m), over + S.flap.lift, S.flap.t));
      // the girth under the belly, flap to flap
      const gth = range(S.girth.theta, 360 - S.girth.theta, q.ring);
      const rows = [-S.girth.w / 2, S.girth.w / 2].map((dz) => gth.map((a) => barrel(S.axisY, S.girth.z + dz, a)));
      const G = gth.map((_, k) => [rows[0][k], rows[1][k]]).filter((r) => r[0] && r[1]);
      P.add('Girth @body', 'leather', sheet(G, S.girth.clear, S.girth.t));
      // the stirrup leathers and irons
      for (const m of [1, -1]) {
        const L = S.leather, I = S.iron;
        const top = barrel(S.axisY, L.z, L.theta * m);
        if (!top) continue;
        const t0 = top.p.clone().addScaledVector(top.n, over + S.flap.lift + S.flap.t);
        const pts = [t0, V(m * L.x, t0.y - 0.12, L.z), V(m * L.x, L.y, L.z)];
        const path = along(pts, Math.max(4, q.ring >> 2)).map((p, k) => ({ p, n: k === 0 ? top.n.clone() : V(m, 0, 0) }));
        P.add('Stirrup leathers @body', 'leather', sheet(strapRows(path, L.w), 0, L.t));
        const cx = m * I.x, cy = I.y, hw = I.w / 2, hh = I.h / 2;
        const arch = [V(cx - hw, cy - hh, L.z), V(cx - hw * 0.85, cy + hh * 0.35, L.z), V(cx - hw * 0.35, cy + hh * 0.9, L.z), V(cx, cy + hh, L.z), V(cx + hw * 0.35, cy + hh * 0.9, L.z), V(cx + hw * 0.85, cy + hh * 0.35, L.z), V(cx + hw, cy - hh, L.z)];
        P.add('Stirrups @body', 'steel', tube(arch, I.r, Math.max(8, q.tube * 2), Math.max(4, q.tube >> 1)));
        P.add('Stirrups @body', 'steel', boxAt(V(cx, cy - hh, L.z), V(0, 1, 0), V(1, 0, 0), [I.tread[2], I.tread[0], I.tread[1]]));
        // (the girth's buckles under the flap's edge, the leather's at its top)
        const gb = barrel(S.axisY, S.girth.z, S.girth.theta * m);
        if (gb) P.add('Buckles @body (small)', 'brass', boxAt(gb.p.clone().addScaledVector(gb.n, S.girth.clear + S.girth.t + S.buckle.t / 2), gb.n, V(0, 1, 0), [S.buckle.w, S.buckle.h, S.buckle.t]));
        P.add('Buckles @body (small)', 'brass', boxAt(pts[1].clone().add(V(m * L.t, 0, 0)), V(m, 0, 0), V(0, 1, 0), [L.w * 1.2, S.buckle.h * 0.7, S.buckle.t]));
      }
      return P;
    };
    await writeObject(S, make, `A riding saddle (FEAT-461) on the horse's back: its white pad, the leather seat with its pommel and cantle (src/files/rules/animalTack.json bake.horseSaddle.seat.profile), the flaps either side, the girth under its belly, the stirrup leathers and steel irons (where the rider's feet go), the buckles (small). Authored in the horse's figure's bind pose (public/library/objects/creatures/animals/horse/figure.glb), fitted to its hide by rays: the pad and seat on its body and chest (blended), the rest on its body. Where it is ridden: the rider's seat is the figure's (its variants' saddle). Baked by scripts/bakeAnimalTack.mjs (CC0).`, ['tack:horse', 'saddle']);
  }

  if (want('horseBridle')) {
    const R = BK.horseBridle;
    const make = (q) => {
      const P = Pieces();
      const loop = (C, thetas) => {
        const B = planeBasis(V(C.normal));
        const rows = [-C.w / 2, C.w / 2].map((d) => ringOnSkin(hide, V(C.centre).addScaledVector(B.n, d), B.n, thetas, C.far ?? HEAD));
        const n = Math.min(rows[0].length, rows[1].length);
        return Array.from({ length: n }, (_, k) => [rows[0][k], rows[1][k]]);
      };
      P.add('Crownpiece and throatlatch @head', 'darkLeather', sheet(loop(R.crown, ringAngles(q.ring)), R.crown.clear, R.crown.t, true));
      P.add('Browband @head', 'darkLeather', sheet(loop(R.brow, range(-R.brow.theta, R.brow.theta, Math.max(5, q.ring >> 2))), R.brow.clear, R.brow.t));
      P.add('Noseband @head', 'darkLeather', sheet(loop(R.nose, ringAngles(q.ring)), R.nose.clear, R.nose.t, true));
      // the cheekpieces: from the crownpiece's side down the cheek to the bit's ring
      for (const [m, bit] of [[1, A.bitL], [-1, A.bitR]]) {
        const top = ringOnSkin(hide, V(R.crown.centre), V(R.crown.normal), [90 * m], HEAD)[0];
        if (!top) continue;
        const ringTop = V(bit.at).add(V(0, R.bit.ringR, 0));
        // (each point's ray out from the head's axis, the poll to between the bit's rings)
        const a0 = bones.head, a1 = V(A.bitL.at).lerp(V(A.bitR.at), 0.5);
        const axis = (p) => {
          const ab = a1.clone().sub(a0);
          return a0.clone().addScaledVector(ab, Math.min(1, Math.max(0, p.clone().sub(a0).dot(ab) / ab.lengthSq())));
        };
        const path = along([top.p, ringTop], Math.max(5, q.ring >> 2))
          .map((p, k, all) => (k === all.length - 1 ? { p: ringTop, n: V(m, 0, 0) } : skinAt(hide, axis(p), p.clone().sub(axis(p)), HEAD)))
          .filter(Boolean);
        if (path.length > 1) P.add('Cheekpieces @head', 'darkLeather', sheet(strapRows(path, R.cheek.w), R.cheek.clear, R.cheek.t));
        P.add('Buckles @head (small)', 'brass', boxAt(path[1].p.clone().addScaledVector(path[1].n, R.cheek.clear + R.cheek.t + R.buckle.t / 2), path[1].n, path[2]?.p.clone().sub(path[1].p) ?? V(0, 1, 0), [R.buckle.w, R.buckle.h, R.buckle.t]));
      }
      // the bit: its mouthpiece through the mouth's corners, a ring each side (the reins' and the cheekpieces')
      const bl = V(A.bitL.at), br = V(A.bitR.at);
      P.add('Bit @head', 'steel', rodAt(bl, br, R.bit.r, ROD(q, 0.8)));
      for (const c of [bl, br]) P.add('Bit rings @head', 'steel', ringAt(c, V(1, 0, 0), R.bit.ringR, R.bit.ringr, q.ring >> 1));
      return P;
    };
    await writeObject(R, make, `A bridle and bit (FEAT-461) on the horse's head: the crownpiece behind its ears down to the throatlatch under its throat, the browband in front of its ears, the noseband round its nose, the cheekpieces down to the bit, the steel bit through the corners of its mouth with a ring each side (the reins' anchors, src/files/rules/animalTack.json anchors.horse.bitL, bitR), the buckles (small). Authored in the horse's bind pose, fitted to its head by rays, every piece on its head bone. Baked by scripts/bakeAnimalTack.mjs (CC0).`, ['tack:horse', 'bridle']);
  }

  if (want('beastCollar')) {
    // (WP-TACK3: a collar for cattle and goats, made on the horse's neck and worn fitted to theirs: rules fit)
    const C = BK.beastCollar;
    const make = (q) => {
      const P = Pieces();
      const B = planeBasis(V(C.normal));
      const rows = [-C.w / 2, C.w / 2].map((d) => ringOnSkin(hide, V(C.centre).addScaledVector(B.n, d), B.n, ringAngles(q.ring), C.far));
      const n = Math.min(rows[0].length, rows[1].length);
      P.add('Collar @neck~neck2', 'leather', sheet(Array.from({ length: n }, (_, k) => [rows[0][k], rows[1][k]]), C.clear, C.t, true));
      // its lead's ring under the throat (the rules' anchor), across it; the buckle at its side
      P.add('Ring @neck2', 'steel', ringAt(V(A.collarRing.at), V(1, 0, 0), C.ring.R, C.ring.r, q.ring >> 1));
      const bk = ringOnSkin(hide, V(C.centre), B.n, [C.buckle.theta], C.far)[0];
      if (bk) P.add('Buckle @neck~neck2 (small)', 'brass', boxAt(bk.p.clone().addScaledVector(bk.n, C.clear + C.t + C.buckle.t / 2), bk.n, B.n, [C.buckle.w, C.buckle.h, C.buckle.t]));
      return P;
    };
    await writeObject(C, make, `A beast's collar (FEAT-461, WP-TACK3): a leather band round the middle of the neck, its lead's steel ring hanging under the throat (src/files/rules/animalTack.json anchors.horse.collarRing) and its buckle at its side (small). Authored on the horse's neck in its figure's bind pose, fitted to it by rays; worn by cattle and goats fitted to their own necks by their measures (render/animalTack.js, sim/animalTack.js fitPoint, src/files/rules/animalTackFit.json). Baked by scripts/bakeAnimalTack.mjs (CC0).`, ['tack:cattle', 'tack:goat', 'collar']);
  }

  if (want('horseReins')) {
    const R = BK.horseReins;
    const chain = R.chain.map((b) => bones[b]);
    /** The nearest point on the bones' chain (its inside, for a ray out through p). */
    const inside = (p) => {
      let best = null, bd = Infinity;
      for (let k = 1; k < chain.length; k++) {
        const a = chain[k - 1], b = chain[k], ab = b.clone().sub(a);
        const t = Math.min(1, Math.max(0, p.clone().sub(a).dot(ab) / ab.lengthSq()));
        const q = a.clone().addScaledVector(ab, t);
        const d = q.distanceTo(p);
        if (d < bd) (bd = d), (best = q);
      }
      return best;
    };
    const left = R.path.map((p) => V(p));
    const right = left.slice(0, -1).reverse().map((p) => V(-p.x, p.y, p.z));
    const pts = [...left, ...right];
    const make = (q) => {
      const P = Pieces();
      const path = along(pts, Math.max(12, q.ring))
        .map((p, k, all) => {
          if (k === 0 || k === all.length - 1) return { p, n: V(Math.sign(p.x) || 1, 0, 0) };
          const c = inside(p);
          const h = skinAt(hide, c, p.clone().sub(c), HEAD);
          return h ? { p: h.p.addScaledVector(h.n, R.clear), n: h.n } : null;
        })
        .filter(Boolean);
      P.add(`Reins @${R.chain.slice().reverse().join('~')}`, 'darkLeather', sheet(strapRows(path, R.w), 0, R.t));
      return P;
    };
    await writeObject(R, make, `The reins resting on the horse's neck (FEAT-461): from the bit's left ring back along its neck, over its crest in front of the withers, down to the right ring. What is drawn of the reins where they are not a line of the simulation (nobody riding it, not tied, or far from the eye; sim/animalTack.js, the rules' lines.reins). Authored in the horse's bind pose, laid on its hide by rays, blended over its head, neck and chest bones. Baked by scripts/bakeAnimalTack.mjs (CC0).`, ['tack:horse', 'reins']);
  }

  if (want('saddlebags')) {
    const S = BK.saddlebags;
    const make = (q) => {
      const P = Pieces();
      const [nz, nth] = q.grid;
      P.add('Cover @hips~body', 'leather', sheet(grid(S.axisY, S.cover.z[0], S.cover.z[1], Math.max(3, nz >> 1), [-S.cover.theta, S.cover.theta], nth), S.cover.clear, S.cover.t));
      const over = S.cover.clear + S.cover.t;
      for (const m of [1, -1]) {
        const G = grid(S.axisY, S.bag.z[0], S.bag.z[1], Math.max(4, nz >> 1), S.bag.theta, Math.max(4, nth >> 1), m);
        const nu = G.length, nv = G[0]?.length ?? 0;
        if (nu > 1 && nv > 1) P.add('Bags @hips~body', 'leather', sheet(G, over, (u, v) => S.bag.t + S.bag.bulge * Math.sin((Math.PI * u) / (nu - 1)) * Math.sqrt(Math.sin((Math.PI * v) / (nv - 1)))));
        const Fl = grid(S.axisY, S.flap.z[0], S.flap.z[1], Math.max(3, nz >> 2), S.flap.theta, 3, m);
        if (Fl.length > 1) P.add('Flaps @hips~body', 'darkLeather', sheet(Fl, over + S.bag.t + S.bag.bulge * 0.55, S.flap.t));
        const b = barrel(S.axisY, (S.bag.z[0] + S.bag.z[1]) / 2, S.flap.theta[1] * m);
        if (b) P.add('Buckles @hips~body (small)', 'brass', boxAt(b.p.clone().addScaledVector(b.n, over + S.bag.t + S.bag.bulge * 0.6 + S.flap.t), b.n, V(0, 1, 0), [S.buckle.w, S.buckle.h, S.buckle.t]));
      }
      return P;
    };
    await writeObject(S, make, `Saddlebags (FEAT-461; kit.json animalBags.saddlebags for a horse): a pair of leather bags over the horse's loins behind the saddle, joined by their cover across its back, their flaps and buckles (small). Authored in the horse's bind pose, fitted to its hide by rays, blended over its hips and body bones. Baked by scripts/bakeAnimalTack.mjs (CC0).`, ['tack:horse', 'bags']);
  }

  // a knight's horse cloth (FEAT-465): the barding and the caparison
  for (const [key, tags, notes] of [
    ['horseBarding', ['barding'], 'A knight\'s barding (FEAT-465; kit.json animalCloth.barding for a horse): a cloth trapper hung round the horse from its spine, round the base of its neck and over its croup (a slit for the tail), down its sides to where it is widest and then straight down to its knees.'],
    ['horseCaparison', ['caparison'], 'A knight\'s caparison (FEAT-465; kit.json animalCloth.caparison for a horse): a long cloth over its neck to behind its ears, round its throat, down its sides and over its croup (a slit for the tail), its scalloped hem near the ground.'],
  ]) {
    if (!want(key)) continue;
    const C = BK[key];
    const make = (q) => {
      const P = Pieces();
      P.add(`${key === 'horseBarding' ? 'Barding' : 'Caparison'} @${C.bones.join('~')}`, 'heraldic', horseCloth(hide, C, q.cloth));
      return P;
    };
    await writeObject(C, make, `${notes} One sheet drawn both sides, in its rider's colours and device when worn (render/animalTack.js: src/files/rules/animalTack.json heraldry; its uv: the metres round it over the tile, the metres up from its hem over the height). Simulated as cloth close up (the one line simulation's cloth, sim/clothDrape.js LiveCloth), its baked drape near, its lod1 far. The saddle, bridle, reins and bags over it. Authored in the horse's bind pose, fitted to its hide by rays, blended over its bones. Baked by scripts/bakeAnimalTack.mjs (CC0).`, ['tack:horse', 'cloth', ...tags]);
  }
}

/**
 * A horse cloth's sheet (FEAT-465; the rules' bake._cloth): columns round the horse, each from its top (the spine, the ring
 * round the neck, the croup) down its skin by level rays from its axis (the farthest out so far kept: it never goes back
 * in) to the hem, flaring out below where it is widest; rows by its length down. → BufferGeometry (indexed, uv: the metres
 * round over the heraldry's tile, the metres up from the hem over its height; one sheet, drawn both sides).
 */
function horseCloth(hide, C, [ncol, nrow]) {
  // (a column's points from its top: its skin's normal for the gap at the top)
  const H = RULES.heraldry;
  const up = V(0, 1, 0);
  const spine = (z) => skinAt(hide, V(0, C.axisY, z), up, 1.5, true);
  const ringPt = (th) => ringOnSkin(hide, V(C.ring.centre), V(C.ring.normal), [th], C.ring.far)[0] ?? null;
  const top = ringPt(0);
  if (!top) throw new Error(`${C.id}: the ring round the neck met nothing`);
  const z1 = top.p.z, z0 = C.z0;
  const hOf = (phi) => V(Math.cos(phi * DEG), 0, Math.sin(phi * DEG));
  // (the columns round it, by the lengths of its parts: the rear's quarters either side of the tail, the sides, the front)
  const Ls = z1 - z0, Lf = Math.PI * 0.28, Lr = Math.PI * 0.36 * (1 - (2 * C.tail) / 180);
  const sum = 2 * Ls + Lf + Lr;
  const nS = Math.max(3, Math.round((ncol * Ls) / sum)), nF = Math.max(3, Math.round((ncol * Lf) / sum)), nR = Math.max(2, Math.round((ncol * Lr) / sum / 2));
  const cols = [];
  const back = spine(z0);
  if (!back) throw new Error(`${C.id}: no croup at z0`);
  for (let k = 0; k < nR; k++) cols.push({ T: back.p, n: back.n, h: hOf(270 + C.tail + ((90 - C.tail) * k) / nR), bz: z0 });
  for (let k = 0; k <= nS; k++) {
    const z = z0 + (Ls * k) / nS, s = k === nS ? top : spine(z);
    if (s) cols.push({ T: s.p, n: s.n, h: hOf(0), bz: z });
  }
  for (let k = 1; k < nF; k++) {
    const phi = (180 * k) / nF, r = ringPt(2 * phi);
    if (r) cols.push({ T: r.p, n: r.n, h: hOf(phi), bz: z1 });
  }
  for (let k = nS; k >= 0; k--) {
    const z = z0 + (Ls * k) / nS, s = k === nS ? top : spine(z);
    if (s) cols.push({ T: s.p, n: s.n, h: hOf(180), bz: z });
  }
  for (let k = 1; k <= nR; k++) cols.push({ T: back.p, n: back.n, h: hOf(180 + ((90 - C.tail) * k) / nR), bz: z0 });
  // each column down: its skin by level rays from the axis (the farthest out so far), then straight down, flaring
  const dy = 0.01;
  const paths = cols.map((c) => {
    const reach = (p) => (p.x - 0) * c.h.x + (p.z - c.bz) * c.h.z;
    let r = Math.max(0, reach(c.T)) + C.clear * 0.5, ySh = c.T.y;
    const pts = [c.T.clone().addScaledVector(c.n ?? up, C.clear)];
    for (let y = c.T.y - dy; y > C.hem - 1e-6; y -= dy) {
      const hit = skinAt(hide, V(0, y, c.bz), c.h, C.reach, true);
      const rr = hit ? reach(hit.p) + C.clear : -1;
      if (hit && rr <= C.reach && rr > r) (r = rr), (ySh = y);
      const fl = C.flare * Math.max(0, ySh - y);
      pts.push(V(c.h.x * (r + fl), y, c.bz + c.h.z * (r + fl)));
    }
    return pts;
  });
  // the loop's metres round (at the widest), each column's hem (scalloped by them), rows by length down each
  const mid = paths.map((p) => p[Math.min(p.length - 1, Math.round(p.length * 0.6))]);
  const U = [0];
  for (let k = 1; k < mid.length; k++) U.push(U[k - 1] + mid[k].distanceTo(mid[k - 1]));
  const pos = [], uv = [];
  paths.forEach((all, k) => {
    const dag = C.dag.period > 0 ? C.dag.depth * 0.5 * (1 - Math.cos((2 * Math.PI * U[k]) / C.dag.period)) : 0;
    // (cut at its hem, scalloped: the last point straight under the one before)
    const hem = C.hem + dag;
    const pts = all.filter((p, i) => i === 0 || p.y > hem + 1e-6);
    pts.push(V(pts.at(-1).x, hem, pts.at(-1).z));
    const L = [0];
    for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + pts[i].distanceTo(pts[i - 1]));
    const total = L.at(-1);
    for (let j = 0; j < nrow; j++) {
      const s = (total * j) / (nrow - 1);
      let i = 1;
      while (i < pts.length - 1 && L[i] < s) i++;
      const t = Math.min(1, Math.max(0, (s - L[i - 1]) / Math.max(1e-9, L[i] - L[i - 1])));
      const p = pts[i - 1].clone().lerp(pts[i], t);
      pos.push(p.x, p.y, p.z);
      uv.push(U[k] / H.tile, Math.min(1, Math.max(0, (p.y - hem) / H.height)));
    }
  });
  const idx = [];
  for (let k = 0; k + 1 < paths.length; k++)
    for (let j = 0; j + 1 < nrow; j++) {
      const a = k * nrow + j, b = (k + 1) * nrow + j;
      // (wound to face out: down a column, then on round the loop)
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/* ───────────────────────────── an elephant's (FEAT-480) ───────────────────────────── */
/** The elephant's hide in its bind pose (its figure's plain variant, not the old baked howdah). */
function elephantHide() {
  const f = readFigure(readFileSync(join(ROOT, 'public/library/objects/creatures/animals/elephant/figure.glb')));
  const key = Object.keys(f.data.variants).find((k) => k.endsWith('|0') && !f.data.variants[k].as) ?? f.data.default;
  const H = f.geometries[f.data.variants[key].hide];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(H.attributes.position.array, 3));
  g.setIndex(new THREE.BufferAttribute(H.index.array, 1));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  m.updateMatrixWorld(true);
  return [m];
}
/** A box between two corners (min, max). */
function slab(a, b) {
  const g = new THREE.BoxGeometry(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), Math.abs(b[2] - a[2]));
  return g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
}

async function elephantTack() {
  if (!want('elephantHowdah')) return;
  const hide = elephantHide();
  const H = BK.elephantHowdah;
  /** Its barrel's skin at z, θ (deg; 0 up, + its left), the rays out from the axis at y (the first surface met: the ears outside). */
  const barrel = (y, z, a) => skinAt(hide, V(0, y, z), V(Math.sin(a * DEG), Math.cos(a * DEG), 0), 1.6, true);
  const grid = (y, z0, z1, nz, th, nth) =>
    range(z0, z1, nz).map((z) => {
      const T = typeof th === 'function' ? th(z) : th;
      return range(T[0], T[1], nth).map((a) => barrel(y, z, a) ?? barrel(y, z, a * 0.98));
    }).filter((row) => row.every(Boolean));
  /** The quilt's top under (x, z): straight down onto the skin, out by the quilt. */
  const quiltTop = (x, z) => {
    ray.set(V(x, 6, z), V(0, -1, 0));
    ray.far = 10;
    const h = ray.intersectObjects(hide, false)[0];
    return (h ? h.point.y : H.floor.top - H.floor.t) + H.pad.clear + H.pad.t;
  };
  const make = (q) => {
    const P = Pieces();
    const [nz, nth] = q.grid;
    const rod = (a, b, r) => rodAt(V(a), V(b), r, ROD(q, 0.8));
    // the quilt over its back, rounded at its corners (blended over its hips, body and chest)
    const zc = (H.pad.z[0] + H.pad.z[1]) / 2, hz = (H.pad.z[1] - H.pad.z[0]) / 2;
    const padTh = (z) => {
      const k = 1 - H.pad.round * Math.abs((z - zc) / hz) ** 4;
      return [-H.pad.theta * k, H.pad.theta * k];
    };
    P.add('Quilt @hips~body~chest', 'quilt', sheet(grid(H.axisY, H.pad.z[0], H.pad.z[1], nz, padTh, nth), H.pad.clear, H.pad.t));
    // the girths round its belly, flank to flank under it (the howdah strapped on by them)
    for (const gz of H.girth.z) {
      const th = range(H.girth.theta, 360 - H.girth.theta, q.ring);
      const rows = [-H.girth.w / 2, H.girth.w / 2].map((dz) => th.map((a) => barrel(H.axisY, gz + dz, a)));
      const G = th.map((_, k) => [rows[0][k], rows[1][k]]).filter((r) => r[0] && r[1]);
      if (G.length > 1) P.add('Girths @body', 'rope', sheet(G, H.girth.clear + H.pad.t * 0.5, H.girth.t));
    }
    // the skids down from the floor to the quilt, the floor
    const F = H.floor, yb = F.top - F.t;
    for (const m of [1, -1]) {
      const x = m * H.skid.across;
      const zs = range(F.z[0], F.z[1], H.skid.segs + 1);
      for (let k = 0; k < H.skid.segs; k++) {
        const z0 = zs[k], z1 = zs[k + 1];
        const lo = Math.min(yb - 0.01, Math.max(quiltTop(x, z0), quiltTop(x, z1)) - 0.01);
        P.add('Frame @body', 'wood', slab([x - H.skid.w / 2, lo, z0], [x + H.skid.w / 2, yb, z1]));
      }
    }
    P.add('Frame @body', 'wood', slab([-F.half, yb, F.z[0]], [F.half, F.top, F.z[1]]));
    // the benches: a seat across the howdah each row, its back board behind
    const B = H.bench;
    for (const z of B.rows) {
      P.add('Benches @body', 'wood', slab([-B.half, F.top, z - B.deep / 2 - 0.04], [B.half, F.top + B.top, z + B.deep / 2 - 0.04]));
      P.add('Cushions @body', 'quilt', slab([-B.half, F.top + B.top - 0.001, z - B.deep / 2 - 0.04], [B.half, F.top + B.top + B.t * 0.5, z + B.deep / 2 - 0.04]));
      P.add('Benches @body', 'wood', slab([-B.half, F.top + B.top, z - B.back - B.bt], [B.half, F.top + B.top + B.h, z - B.back]));
    }
    // the rail round it: posts at its corners and its long sides' middles, rails at the top and the middle
    const R = H.rail, xs = [F.half - R.r, -(F.half - R.r)], zE = [F.z[0] + R.r, F.z[1] - R.r], zm = (zE[0] + zE[1]) / 2;
    const posts = [];
    for (const x of xs) for (const z of [zE[0], zm, zE[1]]) posts.push([x, z]);
    for (const [x, z] of posts) P.add('Rail @body', 'wood', rod([x, F.top, z], [x, F.top + R.h, z], R.r));
    for (const y of [F.top + R.h, F.top + R.mid]) {
      const c = [[xs[0], zE[0]], [xs[0], zE[1]], [xs[1], zE[1]], [xs[1], zE[0]]];
      for (let k = 0; k < 4; k++) {
        const a = c[k], b = c[(k + 1) % 4];
        P.add('Rail @body', 'wood', rod([a[0], y, a[1]], [b[0], y, b[1]], R.r * 0.8));
      }
    }
    // the canopy: its gilt posts at the corners, its cloth roof
    const C = H.canopy;
    for (const x of xs) for (const z of zE) P.add('Canopy posts @body', 'brass', rod([x, F.top + R.h, z], [x, F.top + C.h, z], C.r));
    P.add('Canopy @body', 'canopy', slab([-F.half - C.over, F.top + C.h, F.z[0] - C.over], [F.half + C.over, F.top + C.h + C.t, F.z[1] + C.over]));
    // the mahout's: his pad on its neck, the rope round it (his feet under it)
    const N = H.neckPad;
    P.add('Neck pad @chest~neck', 'quilt', sheet(grid(N.axisY, N.z[0], N.z[1], Math.max(3, nz >> 2), [-N.theta, N.theta], Math.max(4, nth >> 1)), N.clear, N.t));
    const NR = H.neckRope;
    const th = ringAngles(q.ring);
    const rows = [-NR.w / 2, NR.w / 2].map((dz) => th.map((a) => barrel(NR.axisY, NR.z + dz, a)));
    const G = th.map((_, k) => [rows[0][k], rows[1][k]]).filter((r) => r[0] && r[1]);
    if (G.length > 2) P.add('Neck rope @chest~neck', 'rope', sheet(G, NR.clear, NR.t, true));
    return P;
  };
  await writeObject(H, make, `A howdah (FEAT-480, WP-ANIMALRIDE): a seat frame on the elephant's back for a mahout and six riders: its red quilt over the back, the rope girths round its belly holding it on, the wooden skids and floor on the quilt, two benches across it (three seats each, their quilted tops and back boards), the rail round it, the gilt canopy posts and the cloth roof; the mahout's pad on its neck and the rope round it his feet go under. Authored in the elephant's figure's bind pose (public/library/objects/creatures/animals/elephant/figure.glb), fitted to its hide by rays: the quilt blended over its hips, body and chest, the frame, benches, rail and canopy rigid on its body, the neck pad and rope on its chest and neck. Its seats are the rules' anchors.elephant (src/files/rules/animalTack.json; riders: sim/animalRide.js). Baked by scripts/bakeAnimalTack.mjs (CC0).`, ['tack:elephant', 'howdah', 'seats']);
}

await dogTack();
await horseTack();
await elephantTack();
await writeFile(base('index.json') + '.tmp', JSON.stringify(index, null, 1).replace(/\n/g, '\r\n') + '\r\n');
await rename(base('index.json') + '.tmp', base('index.json'));
console.log('bakeAnimalTack: index written');
