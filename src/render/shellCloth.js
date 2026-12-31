/**
 * A person whose body is a 📦 object rigged as one (FEAT-472, WP-SHELLCLOTH: a picture's TRELLIS shell, the library's
 * pirate) wearing his clothes as any person does: his looks' pattern garments (looks.cloth) draped, fitted to the shell and
 * skinned to its bones; his kit's library objects (a hat, a belt) fitted over them; the shell's own painted clothes sunk
 * under what covers them, a painted piece the kit replaces hidden. The arrays' side: objects/shellCloth.js; the numbers:
 * src/files/rules/shellCloth.json. Drawn on the fitted person (render/fittedPerson.js), so WebGL and WebGPU alike (the
 * garments are the people's cloth material, operator/clothFigure.js clothMaterial).
 *
 *   buildShellPerson(entryId)        → F (render/fittedPerson.js's): its rig the entry's, else fitted now (humanFit.js)
 *   dressShell(F, agent)             → Promise of S { items, worn, stats, update(dt, dist?), dispose() }
 *   (which object a person's body is: ai/agents.js shellOf, his looks.shell)
 *
 * By distance as any person's cloth (sim/clothDrape.js clothLod, the quality's cloth tier and clothNear): his live panels
 * (a coat's tails) simulated close up, against his limbs' capsules carried onto the shell; past it baked on his bones.
 */
import * as THREE from 'three';
import { buildFittedPerson } from './fittedPerson.js';
import { LIVE } from './quality.js';
import { FUR_WIND } from './furShade.js';
import { clothLod, LiveCloth } from '../sim/clothDrape.js';
import { CLOTH_MATERIALS } from '../sim/clothPattern.js';
import { normalizeHuman, fitHuman, personHeight, HUMAN_BONES } from '../objects/humanFit.js';
import { SHELL_CLOTH, clothSkin, dressArrays, hiddenPieces, wornSpecs, wornRigged, shellCapsules } from '../objects/shellCloth.js';
import { clotheStep } from '../objects/pictureSteps.js';

const IDENTITY = new THREE.Matrix4();
const _m = new THREE.Matrix4(), _v = new THREE.Vector3(), _w = new THREE.Vector3(), _inv = new THREE.Matrix4();

/** An object's placed meshes' points (its entry's frame), one array. */
function placedPoints(placed) {
  placed.updateMatrixWorld(true);
  const list = [];
  placed.traverse((m) => {
    if (!m.isMesh) return;
    const P = m.geometry.getAttribute('position');
    const out = new Float32Array(P.count * 3);
    for (let i = 0; i < P.count; i++) _v.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld).toArray(out, i * 3);
    list.push(out);
  });
  const all = new Float32Array(list.reduce((s, a) => s + a.length, 0));
  let o = 0;
  for (const a of list) all.set(a, o), (o += a.length);
  return all;
}

/**
 * The fitted person of an object (render/fittedPerson.js), rigged as a person: its entry's rig, else fitted to its mesh
 * now (objects/humanFit.js fitHuman, as 📦 Objects' 🧍 Rig as a person does; not kept on the entry).
 */
export async function buildShellPerson(entryId) {
  const { getEntry } = await import('../objects/modelLibrary.js');
  const { loadImportedModel } = await import('./importedModels.js');
  const E = getEntry(entryId);
  if (!E) throw new Error(`No 📦 object ${entryId} for his body`);
  const placed = await loadImportedModel(E.id);
  let rig = normalizeHuman(E.rig);
  if (!rig) {
    const pos = placedPoints(placed);
    rig = normalizeHuman(fitHuman(pos, { height: personHeight(pos) }));
  }
  const F = buildFittedPerson({ ...E, rig }, { placed: placed.clone(true) });
  await F.ready;
  return F;
}

/** The shell's meshes as one mesh (its bones' frame, as the fitted person skins them), the pieces hidden left out. */
function shellArrays(meshes) {
  const parts = meshes.map((m) => {
    const g = m.geometry;
    const P = g.getAttribute('position'), n = P.count;
    const idx = g.index ? g.index.array : Uint32Array.from({ length: n }, (_, i) => i);
    return { m, pos: P.array, idx, index: g.getAttribute('skinIndex').array, weight: g.getAttribute('skinWeight').array, n };
  });
  const N = parts.reduce((s, p) => s + p.n, 0), T = parts.reduce((s, p) => s + p.idx.length, 0);
  const pos = new Float32Array(N * 3), idx = new Uint32Array(T), index = new Uint16Array(N * 4), weight = new Float32Array(N * 4);
  let o = 0, t = 0;
  for (const p of parts) {
    p.at = o;
    pos.set(p.pos.subarray(0, p.n * 3), o * 3);
    index.set(p.index.subarray(0, p.n * 4), o * 4);
    weight.set(p.weight.subarray(0, p.n * 4), o * 4);
    for (let k = 0; k < p.idx.length; k++) idx[t + k] = p.idx[k] + o;
    o += p.n;
    t += p.idx.length;
  }
  return { parts, pos, idx, ...clothSkin(index, weight) };
}

/** A library object's points (its entry's frame, as clotheStep takes them) and a copy to wear. */
async function wornModel(id) {
  const { loadImportedModel } = await import('./importedModels.js');
  const placed = await loadImportedModel(id);
  return { pos: placedPoints(placed), model: placed.clone(true) };
}

/**
 * His clothes on the fitted person F (buildShellPerson's): his looks' garments (looks.cloth) draped (the drape worker, as
 * any person's), fitted to the shell, skinned to its bones; his kit's library objects (kit.gear) fitted over them on
 * their bones; the shell's covered paint sunk, the pieces the kit replaces hidden. → S { items, worn, stats, update(dt,
 * dist), dispose() }; S.ready a promise of it once all is on.
 */
export async function dressShell(F, A, R = SHELL_CLOTH) {
  await F.ready;
  const { drapesOf, clothMaterial, drapeGeometry } = await import('../operator/clothFigure.js');
  const { KIT_OBJECTS } = await import('../ai/agentKit.js');
  const { getEntry } = await import('../objects/modelLibrary.js');
  const specs = wornSpecs(A?.kit?.gear ?? null, KIT_OBJECTS, (id) => getEntry(id) ?? null, R);
  // (a painted piece the kit replaces hidden: his painted hat under the kit's hat)
  const meshes = F.merged.filter((m) => m.isSkinnedMesh);
  // (a piece by its mesh's name or its material's: the library's pirate is one mesh of eight materials, Hat among them)
  const hide = hiddenPieces(meshes.map((m) => `${m.name} ${m.material?.name ?? ''}`), specs.map((s) => s.kind), R);
  meshes.forEach((m, i) => hide.has(i) && (m.visible = false));
  const shown = meshes.filter((_, i) => !hide.has(i));
  const shell = shellArrays(shown);
  // his garments' drapes, as any person's (the cache's, or the worker's)
  const V = await new Promise((ok) => {
    const v = drapesOf(A?.looks?.cloth ?? null, () => ok(drapesOf(A?.looks?.cloth ?? null)));
    if (v) ok(v);
  });
  const { maps, fitted, sunk, stats } = dressArrays({ shell, rig: F.rig, drapes: V.D }, R);
  // the shell's covered paint sunk under them
  for (const p of shell.parts) {
    const P = p.m.geometry.getAttribute('position');
    P.array.set(sunk.subarray(p.at * 3, (p.at + p.n) * 3));
    P.needsUpdate = true;
    p.m.geometry.computeVertexNormals();
  }
  // (sinkFrom: the shell's points before and after their paint was sunk, for a far version sunk the same way:
  // render/shellFigure.js, objects/shellCloth.js transferSink; hideKinds: the worn objects' kinds, its pieces hidden by them)
  const S = { F, items: [], worn: [], stats, caps: null, dist: 0, mode: null, sinkFrom: { pos: shell.pos, sunk }, hideKinds: specs.map((s) => s.kind) };
  // the garments, skinned to its bones (their bind pose its rest: as its own meshes)
  V.gs.forEach((g, i) => {
    const D = fitted[i];
    if (!D) return;
    const geo = drapeGeometry(D, F.skeleton);
    const mat = clothMaterial(g);
    const m = new THREE.SkinnedMesh(geo, mat);
    m.name = 'cloth:' + g.t;
    m.frustumCulled = false;
    m.castShadow = m.receiveShadow = true;
    m.userData.cloth = g.t;
    F.root.add(m);
    m.bind(F.skeleton, IDENTITY);
    // (his distance as he is drawn: the cloth's rung by it, sim/clothDrape.js clothLod)
    m.onBeforeRender = (r, sc, cam) => (S.dist = cam.getWorldPosition(_v).distanceTo(F.root.getWorldPosition(_w)));
    S.items.push({ g, D, mesh: m, mat, sim: D.live?.some((x) => x > 0) ? null : false, liveMesh: null, simOn: false });
  });
  F.casters.push(...S.items.map((it) => it.mesh));
  // his kit's library objects fitted over them (a belt round the coat, a hat on his head)
  if (specs.length) {
    const read = await Promise.all(specs.map((spec) => wornModel(spec.id).then((w) => ({ spec, ...w }), (e) => ({ spec, error: e.message }))));
    const shellNow = { pos: sunk, si: shell.si, sw: shell.sw };
    const { worn, step } = clotheStep(wornRigged(F.rig, shellNow, fitted), read.map((r) => (r.pos ? { spec: r.spec, pos: r.pos } : { spec: r.spec, error: r.error })));
    S.wornStep = step;
    for (const w of worn) {
      const r = read.find((x) => x.spec.id === w.id), bone = F.b[w.bone];
      if (!r?.model || !bone) continue;
      // (on its bone: the bone's rest is its joint, unturned)
      const J = F.rig.bones[w.bone];
      const h = new THREE.Group();
      h.name = 'worn:' + w.id;
      h.matrixAutoUpdate = false;
      h.matrix.makeTranslation(-J[0], -J[1], -J[2]).multiply(new THREE.Matrix4().fromArray(w.matrix));
      h.add(r.model);
      r.model.traverse((m) => m.isMesh && (m.castShadow = m.receiveShadow = true));
      bone.add(h);
      S.worn.push({ id: w.id, bone: w.bone, group: h });
    }
  }
  S.caps = shellCapsules(maps, R).map((c) => ({ ...c, bi: HUMAN_BONES.indexOf(c.bone), A: c.a, B: c.b, a: [0, 0, 0], b: [0, 0, 0] }));
  S.update = (dt = 0, dist = S.dist) => updateShellCloth(S, dt, dist);
  S.dispose = () => {
    for (const it of S.items) {
      it.mesh.removeFromParent();
      it.mesh.geometry.dispose();
      it.mat.dispose?.();
      if (it.liveMesh) it.liveMesh.removeFromParent(), it.liveMesh.geometry.dispose();
    }
    for (const w of S.worn) w.group.removeFromParent();
    S.items = [];
    S.worn = [];
  };
  F.shellCloth = S;
  S.update(0);
  return S;
}

/** Each frame: his garments baked on his bones, or close up his live panels simulated (clothLod by his distance). */
function updateShellCloth(S, dt, dist) {
  const L = clothLod(Math.min(LIVE.cloth ?? 1, 3), dist, LIVE.clothNear ?? 4);
  const live = L.mode === 'live';
  if (live !== S.mode) {
    S.mode = live;
    // (the baked drape drawn until a live step draws the simulated one in its place)
    for (const it of S.items) {
      it.mesh.visible = true;
      if (it.liveMesh) it.liveMesh.visible = false;
      it.simOn = false;
    }
  }
  if (!live || !(dt > 0)) return;
  const F = S.F;
  F.skeleton.update();
  const bm = F.skeleton.boneMatrices;
  for (const c of S.caps) {
    if (c.bi < 0) continue;
    _m.fromArray(bm, c.bi * 16);
    _v.fromArray(c.A).applyMatrix4(_m).toArray(c.a);
    _v.fromArray(c.B).applyMatrix4(_m).toArray(c.b);
  }
  const Wd = FUR_WIND.value;
  for (const it of S.items) if (it.sim !== false) stepLive(S, it, dt, L, bm, Wd);
}

/** Where his skin carries each vertex of a garment now (world): the skinned mesh's own sum. */
function skinNow(it, bm) {
  const D = it.D, P = D.pos, sw = D.sw, si = it.mesh.geometry.getAttribute('skinIndex').array;
  const S = (it.skinned ??= new Float32Array(D.n * 3));
  for (let i = 0; i < D.n; i++) {
    let x = 0, y = 0, z = 0;
    const px = P[i * 3], py = P[i * 3 + 1], pz = P[i * 3 + 2];
    for (let k = 0; k < 4; k++) {
      const w = sw[i * 4 + k];
      if (w <= 0) continue;
      const o = si[i * 4 + k] * 16;
      x += w * (bm[o] * px + bm[o + 4] * py + bm[o + 8] * pz + bm[o + 12]);
      y += w * (bm[o + 1] * px + bm[o + 5] * py + bm[o + 9] * pz + bm[o + 13]);
      z += w * (bm[o + 2] * px + bm[o + 6] * py + bm[o + 10] * pz + bm[o + 14]);
    }
    (S[i * 3] = x), (S[i * 3 + 1] = y), (S[i * 3 + 2] = z);
  }
  return S;
}

/** A garment's live panels for this frame (as operator/clothFigure.js ClothRig.stepLive): simulated, drawn by a plain mesh. */
function stepLive(S, it, dt, L, bm, Wd) {
  const D = it.D;
  it.sim ??= new LiveCloth(D);
  if (!it.liveMesh) {
    const src = it.mesh.geometry, g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(D.n * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(D.n * 3), 3));
    for (const k of ['aCl', 'aSeam', 'aStr', 'aWxR', 'aBind', 'aJig', 'aPr']) if (src.getAttribute(k)) g.setAttribute(k, src.getAttribute(k));
    g.setIndex(src.index);
    const m = new THREE.Mesh(g, it.mat);
    m.frustumCulled = false;
    m.castShadow = m.receiveShadow = true;
    m.matrixAutoUpdate = false;
    m.onBeforeRender = it.mesh.onBeforeRender;
    S.F.root.add(m);
    it.liveMesh = m;
  }
  const sk = skinNow(it, bm);
  if (!it.simOn) it.sim.reset(sk);
  const pos = it.sim.step(dt, sk, S.caps, [Wd.x, Wd.y, Wd.z, Wd.w], { iters: L.iters, sub: L.sub, mat: CLOTH_MATERIALS[it.g.mat] });
  it.simOn = true;
  // into its parent's space (the fitted person's root)
  const m = it.liveMesh;
  _inv.copy(m.parent.matrixWorld).invert();
  const pa = m.geometry.getAttribute('position'), e = _inv.elements;
  for (let i = 0; i < D.n; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    pa.array[i * 3] = e[0] * x + e[4] * y + e[8] * z + e[12];
    pa.array[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
    pa.array[i * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
  }
  pa.needsUpdate = true;
  m.geometry.computeVertexNormals();
  m.matrix.identity();
  m.updateMatrixWorld(true);
  m.visible = true;
  it.mesh.visible = false;
}
