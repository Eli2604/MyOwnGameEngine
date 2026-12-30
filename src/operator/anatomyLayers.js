/**
 * The anatomy view on a figure (WP-ANATOMY stage 1, FEAT-439; docs/engine/people/anatomy-view.md): his skeleton and
 * muscles (BodyParts3D, CC BY 4.0, fetched by scripts/fetchAnatomy.mjs into the git-ignored local-assets/anatomy/)
 * fitted to his rest pose (operator/anatomyFit.js) and skinned to his rig, so they move with every pose and clip and
 * fit his body (height, proportions, sex, age: his skeleton's bind, operator/rig.js setBody; his muscle: the muscles
 * stand out along their normals). Layers: skin (everything of his own: body, head, hair, clothes, kit), muscles,
 * skeleton, each on or off; the x-ray (0..1) fades his skin and clothes and hides them at the top.
 *
 * Separate meshes with the material library's materials (render/materials.js: bone, organic): nothing added to the
 * figure's own program (its WebGPU vertex outputs stay as they are), the same on WebGL and WebGPU. Two draws a rung a
 * figure (the bones', the muscles'); the close rung near, the mid one further (rules rungs.within), none past it.
 *
 *   const A = await loadAnatomy()                 the index and both rungs read and fitted (once a page; throws if not fetched)
 *   const L = new AnatomyLayers(fig, A)            on his rig (his group's 'person')
 *   L.set({ skin, muscles, skeleton, xray })       the layers and the x-ray
 *   L.update(camera)                               each frame: the rung, his body's muscle, his own meshes hidden or faded
 *   L.dispose()
 *   anatomyModeOf('skeleton'|'muscles'|'both')     → the layers a link asks for (&anatomy=)
 */
import * as THREE from 'three';
import { BONES, REST, BI } from './rig.js';
import { SC } from './sculpt.js';
import { matUnique } from '../render/materials.js';
import { muscleOf } from '../sim/bodyDesign.js';
import { ANATOMY, parseAnatomyIndex, decodeRung, rigTargets, fitAnatomy } from './anatomyFit.js';

export const ANATOMY_MODES = ['skeleton', 'muscles', 'both'];

/** The layers a link's &anatomy= asks for (unknown: null). */
export function anatomyModeOf(mode) {
  if (!ANATOMY_MODES.includes(mode)) return null;
  return { skin: true, muscles: mode !== 'skeleton', skeleton: mode !== 'muscles', xray: ANATOMY.view.xray };
}

/** The rig's rest joints and the hand's way (operator/rig.js REST; sculpt.js P.WLc / P.WRc, the hand's middle). */
export function anatomyRest() {
  const joints = Object.fromEntries(BONES.map(([n]) => [n, REST[n].toArray()]));
  return rigTargets(joints, { handMid: { L: SC.P.WLc, R: SC.P.WRc } });
}

let LOADING = null;
/**
 * The anatomy read and fitted, once a page: { index, fits: { close, mid } } (anatomyFit.js fitAnatomy's). base: the
 * folder's URL (default the rules' local-assets/anatomy/, through the dev server). Rejects when it was never fetched.
 */
export function loadAnatomy(base = ANATOMY.source.out, { fetchFn = globalThis.fetch } = {}) {
  if (LOADING && LOADING.base === base) return LOADING.p;
  const dir = base.endsWith('/') ? base : base + '/';
  const p = (async () => {
    const r = await fetchFn(dir + 'index.json');
    if (!r.ok) throw new Error('not fetched: run node scripts/fetchAnatomy.mjs');
    const index = parseAnatomyIndex(await r.json());
    const data = {};
    for (const [name, R] of Object.entries(index.rungs)) {
      const b = await fetchFn(dir + R.file);
      if (!b.ok) throw new Error(`${R.file} missing: run node scripts/fetchAnatomy.mjs`);
      data[name] = decodeRung(new Uint8Array(await b.arrayBuffer()), R);
    }
    const rest = anatomyRest();
    // (the muscles look for their nearest bones in the mid rung's skeleton: the same weights at both rungs)
    const refName = data.mid ? 'mid' : Object.keys(data)[0];
    const ref = { rung: refName, data: data[refName] };
    const fits = {};
    let frames = null;
    for (const name of Object.keys(data)) {
      fits[name] = fitAnatomy(index, name, data[name], rest, { boneIndex: BI, ref, frames });
      frames = fits[name].frames;
    }
    return { index, fits };
  })();
  LOADING = { base, p };
  p.catch(() => LOADING?.p === p && (LOADING = null));
  return p;
}

/** A fit's merged mesh as a geometry (shared attributes; position and normal its own when the muscles stand out). */
function geometryOf(M, { colour = false } = {}) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(M.pos.slice(), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(M.nrm.slice(), 3));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(M.skinIndex, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(M.skinWeight, 4));
  if (colour) {
    const c = new Float32Array(M.shade.length * 3);
    for (let i = 0; i < M.shade.length; i++) c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = M.shade[i];
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  }
  g.setIndex(new THREE.BufferAttribute(M.idx, 1));
  g.computeBoundingSphere();
  return g;
}

const BIND = new THREE.Matrix4();
const _c = new THREE.Vector3();

export class AnatomyLayers {
  constructor(fig, A, rules = ANATOMY) {
    this.fig = fig;
    this.A = A;
    this.R = rules;
    this.state = { skin: true, muscles: false, skeleton: false, xray: 0 };
    this.rung = null;
    this.bodyKey = undefined;
    this.faded = new Map(); // material → { transparent, opacity, depthWrite }
    const L = rules.look;
    this.mats = {
      bone: matUnique('bone', { color: L.bone.color, rough: L.bone.rough }),
      muscle: matUnique('organic', { color: L.muscle.color, rough: L.muscle.rough, vertexColors: true }),
    };
    this.group = new THREE.Group();
    this.group.name = 'anatomy';
    this.group.userData.anatomyLayer = true;
    this.meshes = {};
    for (const [name, F] of Object.entries(A.fits)) {
      const set = {};
      for (const kind of ['bone', 'muscle']) {
        if (!F[kind].idx.length) continue;
        const m = new THREE.SkinnedMesh(geometryOf(F[kind], { colour: kind === 'muscle' }), this.mats[kind]);
        m.name = `anatomy-${kind}-${name}`;
        m.userData.anatomyLayer = true;
        // (fitBody leaves what is marked anatomy alone: operator/rig.js)
        m.userData.anatomy = true;
        m.frustumCulled = false;
        m.castShadow = m.receiveShadow = true;
        m.visible = false;
        m.bind(fig.skel, BIND);
        this.group.add(m);
        set[kind] = m;
      }
      this.meshes[name] = set;
    }
    const person = fig.group.children.find((c) => c.name === 'person') ?? fig.group;
    person.add(this.group);
    this.fitMuscle();
  }

  /** The layers and the x-ray: any of { skin, muscles, skeleton (booleans), xray (0..1) }. */
  set(o = {}) {
    for (const k of ['skin', 'muscles', 'skeleton']) if (k in o) this.state[k] = !!o[k];
    if ('xray' in o) this.state.xray = Math.max(0, Math.min(1, +o.xray || 0));
    this.apply();
    return this.state;
  }

  /** His muscle (sim/bodyDesign.js muscleOf: 0.5 the average) standing the muscles out along their normals (rules look.muscleInflate). */
  fitMuscle() {
    const B = this.fig.body ?? null;
    this.bodyKey = B;
    let m = 0.5;
    try {
      m = B ? muscleOf(B) : 0.5;
    } catch {
      m = 0.5;
    }
    const off = this.R.look.muscleInflate * (m - 0.5) * 2;
    for (const [name, set] of Object.entries(this.meshes)) {
      const M = this.A.fits[name].muscle, mesh = set.muscle;
      if (!mesh) continue;
      const P = mesh.geometry.attributes.position;
      for (let i = 0; i < M.pos.length; i++) P.array[i] = M.pos[i] + M.nrm[i] * off;
      P.needsUpdate = true;
    }
    this.inflate = off;
    return off;
  }

  /** His own meshes (not the anatomy's): body, head, hair, clothes, kit. */
  *ownMeshes() {
    const stack = [this.fig.group];
    while (stack.length) {
      const o = stack.pop();
      if (o.userData?.anatomyLayer) continue;
      if (o.isMesh || o.isLine || o.isPoints) yield o;
      for (const c of o.children) stack.push(c);
    }
  }

  /** Hide (or show) one of his meshes: its layers emptied, the old mask kept (the figure's own visible switches left alone). */
  static hide(o, on) {
    const u = o.userData;
    if (on && u.anatMask == null) (u.anatMask = o.layers.mask), o.layers.disableAll();
    else if (!on && u.anatMask != null) (o.layers.mask = u.anatMask), delete u.anatMask;
  }

  /** A material faded to a = 1 − x-ray (its own fields kept to give back), or given back (a null). */
  fade(m, a) {
    if (!m) return;
    const was = this.faded.get(m);
    if (a == null) {
      if (!was) return;
      if (m.transparent !== was.transparent) m.needsUpdate = true;
      Object.assign(m, was);
      this.faded.delete(m);
      return;
    }
    if (!was) this.faded.set(m, { transparent: m.transparent, opacity: m.opacity, depthWrite: m.depthWrite });
    const base = this.faded.get(m);
    if (!m.transparent) m.needsUpdate = true;
    m.transparent = true;
    m.depthWrite = false;
    m.opacity = base.opacity * a;
  }

  /** The layers laid on: the anatomy's meshes shown by layer and rung, his own hidden or faded by the skin and the x-ray. */
  apply() {
    const S = this.state, X = this.R.xray;
    for (const [name, set] of Object.entries(this.meshes)) {
      const on = name === this.rung;
      if (set.bone) set.bone.visible = on && S.skeleton;
      if (set.muscle) set.muscle.visible = on && S.muscles;
    }
    const hideAll = !S.skin || S.xray >= X.hideAt;
    const a = 1 - S.xray;
    const seen = new Set();
    for (const o of this.ownMeshes()) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      const shared = mats.some((m) => m?.userData?.matShared);
      AnatomyLayers.hide(o, hideAll || (shared && S.xray >= X.hideShared));
      for (const m of mats) {
        if (!m || m.userData?.matShared || seen.has(m)) continue;
        seen.add(m);
        this.fade(m, !hideAll && S.xray > 0 ? a : null);
      }
    }
    // (materials no longer on any of his meshes given back)
    for (const m of [...this.faded.keys()]) if (!seen.has(m)) this.fade(m, null);
  }

  /** Each frame: the rung by the camera's distance to his chest, his muscle when his body changed, his own meshes kept hidden or faded (new ones too). */
  update(camera) {
    if (this.fig.body !== this.bodyKey) this.fitMuscle();
    let rung = null;
    if (camera) {
      this.fig.bones.chest.getWorldPosition(_c);
      const d = camera.getWorldPosition(new THREE.Vector3()).distanceTo(_c);
      for (const [name, R] of Object.entries(this.R.rungs)) if (name !== 'about' && this.meshes[name] && d < R.within && (rung == null || R.within < this.R.rungs[rung].within)) rung = name;
    } else rung = this.meshes.close ? 'close' : Object.keys(this.meshes)[0];
    this.rung = rung;
    const S = this.state;
    if (S.muscles || S.skeleton || !S.skin || S.xray > 0 || this.faded.size) this.apply();
  }

  /** What it draws: { rung, triangles of the rung shown, bones, muscles }. */
  stats() {
    const set = this.meshes[this.rung] ?? {};
    const tri = (m) => (m?.visible ? m.geometry.index.count / 3 : 0);
    return { rung: this.rung, triangles: tri(set.bone) + tri(set.muscle), inflate: this.inflate, state: { ...this.state } };
  }

  dispose() {
    this.set({ skin: true, muscles: false, skeleton: false, xray: 0 });
    for (const o of this.ownMeshes()) AnatomyLayers.hide(o, false);
    this.group.parent?.remove(this.group);
    for (const set of Object.values(this.meshes)) for (const m of Object.values(set)) m.geometry.dispose();
    for (const m of Object.values(this.mats)) m.dispose();
  }
}
