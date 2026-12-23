import * as THREE from 'three';
import { cullDynamic } from './culling.js';
import { tiersOf } from './quality.js';
import { mat } from './materials.js';
import { partFigure, partFigureSettled } from './partFigures.js';

/**
 * The bees and the flies drawn (sim/insects.js w.insects; PLAN3 FC), by their distance from the eye
 * and the tier (render/quality.js TIER_SECTIONS.insects):
 *
 *  - close (within `near` m): the whole insect, one instanced mesh for the bees and one for the
 *    flies (a honeybee's banded abdomen, its furry thorax; a bumblebee bigger and darker; a fly's
 *    grey thorax and red eyes), turned along its flight, pitched up as it climbs; its wings (one
 *    instanced mesh, two a body) beating as a blur of positions frame to frame, folded flat over its
 *    back when it sits or feeds;
 *  - mid (within `mid` m): a speck, one draw of points (sized by its distance, a pixel or two);
 *  - far (within `far` m): only every `shimmer`-th one, fainter: the shimmer over a swarm; past
 *    it nothing.
 *  - ants and beetles on the bark (w.insects.ants; sim/treeDetail.js, PLAN3 FJ): whole, within the tier's
 *    treeDetail.antNear m only (an ant is 8 mm), laid on the bark along their way, never under ~3 px.
 * Culling: every pool by cullDynamic (render/culling.js), its sphere round what it holds now; an
 * empty pool is drawn by no pass. Cost a frame: a loop over the insects (hundreds), the close ones'
 * matrices (a few dozen), one buffer written: three draws at most.
 */
export const INSECT_DRAW = tiersOf('insects');
const TREE_DRAW = tiersOf('treeDetail');

const CLOSE = 192; // whole insects at most (each kind)
const POINTS = 1200; // specks at most

/**
 * Their shapes are a file (FEAT-200, PLAN3 GY part 5): creatures/animals/insects/figure.glb (render/partFigures.js), a
 * geometry a kind in metres along +z — the honeybee (its head, furry thorax, banded abdomen, the legs a dark smudge
 * under), the house fly (red eyes, the grey striped thorax), the wood ant (six legs, two antennae, its feet on y 0), the
 * ground beetle (its glossy wing cases) — coloured by vertex, and one wing (a thin oval from its hinge out along +x).
 * Made by scripts/creatureFigures/makeInsects.mjs from the code that built them. The scene waits for it (filesReady).
 */
export const INSECTS_FIGURE = 'creatures/animals/insects';
/**
 * Will the world have insects (sim/insects.js: bees by hives and flowers, flies round dung, herds and the dead, ants on the
 * trees near the eye)? Out or not yet: they come with the sim's steps, the eye and the time of day, so the scene's readiness
 * asks for their figure from the start, not once the first one is out (it said ready, then files: false: FEAT-223).
 */
export function insectsWanted(w) {
  if (!w) return false;
  const I = w.insects;
  if (I?.bees?.length || I?.flies?.length || I?.ants?.length) return true;
  return !!(w.flowers?.length || w.animals?.length || w.trees?.length || w.deadWood?.length || w.props?.some((pr) => pr.type === 'village' && (pr.kind === 'hive' || pr.kind === 'dung')));
}
/** A kind's geometry from the file (its arrays the figure's, shared). */
function insectGeometry(fig, kind) {
  const G = fig.geometries[kind];
  const g = new THREE.BufferGeometry();
  for (const [n, A] of Object.entries(G.attributes)) g.setAttribute(n, new THREE.BufferAttribute(A.array, A.itemSize, A.normalized));
  if (G.index) g.setIndex(new THREE.BufferAttribute(G.index.array, 1));
  return g;
}

const _m = new THREE.Matrix4(), _w = new THREE.Matrix4(), _h = new THREE.Matrix4();
const _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
const _ax = new THREE.Vector3(), _ay = new THREE.Vector3(), _az = new THREE.Vector3();

export class InsectRenderer {
  constructor(parent) {
    this.group = new THREE.Group();
    this.group.name = 'insects';
    parent.add(this.group);
    this.tier = INSECT_DRAW.medium;
    this.built = false;
    this.frame = 0;
    this.stats = { close: 0, points: 0, shimmer: 0 };
  }

  /** Their figure read, when the world has insects (main.js sceneReady's files). */
  filesReady(world) {
    return !insectsWanted(world) || (partFigure(INSECTS_FIGURE), partFigureSettled(INSECTS_FIGURE));
  }

  build(fig) {
    this.built = true;
    const body = mat('organic', { color: 0xffffff, vertexColors: true, rough: 0.7, metal: 0, vary: 0 });
    this.beeMesh = new THREE.InstancedMesh(insectGeometry(fig, 'bee'), body, CLOSE);
    this.flyMesh = new THREE.InstancedMesh(insectGeometry(fig, 'fly'), body, CLOSE);
    this.beeMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CLOSE * 3).fill(1), 3);
    const wingMat = mat('glass', { color: 0xdde6ee, rough: 0.15, metal: 0, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false });
    this.wingMesh = new THREE.InstancedMesh(insectGeometry(fig, 'wing'), wingMat, CLOSE * 4);
    // (the ants and the beetles on the bark: the library's own material, glossy chitin)
    const chitin = mat('organic', { color: 0xffffff, vertexColors: true, rough: 0.35, vary: 0 });
    this.antMesh = new THREE.InstancedMesh(insectGeometry(fig, 'ant'), chitin, 512);
    this.beetleMesh = new THREE.InstancedMesh(insectGeometry(fig, 'beetle'), chitin, 48);
    for (const m of [this.beeMesh, this.flyMesh, this.wingMesh, this.antMesh, this.beetleMesh]) {
      m.count = 0;
      m.castShadow = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      cullDynamic(m, { pad: 0.02 });
      this.group.add(m);
    }
    // the specks: a pixel or two each, by the distance
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(POINTS * 3);
    this.col = new Float32Array(POINTS * 4);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aCol', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setDrawRange(0, 0);
    this.ptsMat = new THREE.ShaderMaterial({
      uniforms: { uPx: { value: 600 }, uLight: { value: 1 } },
      vertexShader: `
        attribute vec4 aCol;
        uniform float uPx;
        varying vec4 vCol;
        void main() {
          vCol = aCol;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          // (about 12 mm across: two or three pixels, never under two: a speck that shows)
          gl_PointSize = clamp(0.012 * uPx / max(0.1, -mv.z), 2.0, 3.0);
        }`,
      fragmentShader: `
        uniform float uLight;
        varying vec4 vCol;
        void main() {
          vec2 d = gl_PointCoord - 0.5;
          float a = vCol.a * smoothstep(0.5, 0.2, length(d));
          if (a < 0.02) discard;
          gl_FragColor = vec4(vCol.rgb * uLight, a);
        }`,
      transparent: true,
      depthWrite: false,
    });
    this.points = new THREE.Points(g, this.ptsMat);
    cullDynamic(this.points, { pad: 0.05 });
    this.group.add(this.points);
  }

  /** The tier's reach and counts (render/view.js setQuality). */
  setTier(name) {
    this.tier = INSECT_DRAW[name] ?? INSECT_DRAW.medium;
    this.antNear = (TREE_DRAW[name] ?? TREE_DRAW.medium).antNear;
  }

  setWorld(w) {
    this.world = w;
    this.clear();
  }

  clear() {
    if (!this.built) return;
    this.beeMesh.count = this.flyMesh.count = this.wingMesh.count = this.antMesh.count = this.beetleMesh.count = 0;
    this.points.geometry.setDrawRange(0, 0);
  }

  /**
   * Every frame: world (w.insects), t (s), cam: the eye in the world's frame [x, y, z], o.light (0..1:
   * the scene's light for the specks), o.px (the drawing's pixels per radian down its height).
   */
  update(world, t, cam, o = {}) {
    const I = world?.insects;
    if (!I || !cam || (!I.bees.length && !I.flies.length && !I.ants?.length)) return this.clear();
    if (!this.built) {
      // (their shapes the file's: drawn once it is read)
      const fig = partFigure(INSECTS_FIGURE);
      if (!fig) return;
      this.build(fig);
    }
    this.frame++;
    const T = this.tier;
    const px = o.px ?? this.ptsMat?.uniforms.uPx.value ?? 600;
    const near2 = T.near * T.near, mid2 = T.mid * T.mid, far2 = T.far * T.far;
    let nb = 0, nf = 0, nw = 0, np = 0, ns = 0;
    const put = (x, k, list, isBee) => {
      const p = x.p;
      const dx = p[0] - cam[0], dy = p[1] - cam[1], dz = p[2] - cam[2];
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < near2 && (isBee ? nb : nf) < CLOSE) {
        const mesh = isBee ? this.beeMesh : this.flyMesh;
        const i = isBee ? nb++ : nf++;
        const v = x.v;
        const hv = Math.hypot(v[0], v[2]);
        const still = hv + Math.abs(v[1]) < 0.15;
        const yaw = still ? (x.seed ?? 0) * 6.283 + t * 0.2 : Math.atan2(v[0], v[2]);
        _e.set(still ? 0 : -Math.atan2(v[1], hv) * 0.6, yaw, 0);
        _q.setFromEuler(_e);
        // (never under ~3 px long: a fly a few metres off would be under two; grown to stay seen, up to 3×)
        const len = (isBee ? 0.013 : 0.007) * (x.bumble ? 1.55 : 1);
        const sc = (x.bumble ? 1.55 : 1) * Math.min(3, Math.max(1, (3 * Math.sqrt(d2)) / (len * px)));
        _m.compose(_p.set(p[0], p[1], p[2]), _q, _s.set(sc, sc, sc));
        mesh.setMatrixAt(i, _m);
        if (isBee) {
          _c.setRGB(x.bumble ? 0.75 : 1, x.bumble ? 0.7 : 1, x.bumble ? 0.55 : 1);
          mesh.setColorAt(i, _c);
        }
        // the wings: a blur of beats (a new place each frame), folded over the back when it sits or feeds
        const sitting = x.st === 'sit' || x.st === 'feed';
        const span = (isBee ? 0.0095 : 0.0065) * sc;
        const beat = sitting ? -0.08 : Math.sin(this.frame * 2.39 + (x.seed ?? 0) * 50) * 1.1;
        for (const side of [-1, 1]) {
          _h.makeTranslation(side * 0.0012 * sc, 0.0021 * sc, (isBee ? 0.0014 : 0.0008) * sc);
          // (sitting: swept back along the body; flying: out to the side, rowing up and down)
          _e.set(0, sitting ? side * (Math.PI / 2 - 0.3) : side * 0.25, sitting ? 0 : side * beat, 'YXZ');
          _w.makeRotationFromEuler(_e);
          _e.set(0, 0, 0, 'YXZ');
          _h.multiply(_w).scale(_s.set(side * span, 1, span * (sitting ? 0.9 : 1)));
          this.wingMesh.setMatrixAt(nw++, _w.multiplyMatrices(_m, _h));
        }
        return;
      }
      const far = d2 >= mid2;
      if (far && (!T.shimmer || d2 >= far2 || k % T.shimmer)) return;
      if (np >= POINTS) return;
      const j = np++;
      this.pos[j * 3] = p[0];
      this.pos[j * 3 + 1] = p[1];
      this.pos[j * 3 + 2] = p[2];
      const a = far ? 0.35 + 0.25 * Math.sin(t * 9 + k) : 0.95;
      if (far) ns++;
      if (isBee) this.col.set([x.bumble ? 0.12 : 0.32, x.bumble ? 0.1 : 0.22, 0.06, a], j * 4);
      else this.col.set([0.06, 0.06, 0.06, a], j * 4);
    };
    I.bees.forEach((b, k) => put(b, k, I.bees, true));
    I.flies.forEach((f, k) => put(f, k, I.flies, false));
    // the ants and the beetles: laid on the bark (their feet on it, heading along their way), within antNear m
    let na = 0, nbt = 0;
    const an2 = (this.antNear ?? 5) ** 2;
    for (const a of I.ants ?? []) {
      const p = a.p;
      const dx = p[0] - cam[0], dy = p[1] - cam[1], dz = p[2] - cam[2];
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > an2) continue;
      const mesh = a.beetle ? this.beetleMesh : this.antMesh;
      const i = a.beetle ? nbt : na;
      if (i >= mesh.instanceMatrix.count) continue;
      const len = a.beetle ? 0.016 : 0.008;
      const sc = Math.min(3, Math.max(1, (3 * Math.sqrt(d2)) / (len * px)));
      // (its up the bark's normal, its nose along its way made square to it; an ant's body rocks a little as it runs)
      _ay.set(a.n[0], a.n[1], a.n[2]);
      _az.set(a.fwd[0], a.fwd[1], a.fwd[2]);
      _az.addScaledVector(_ay, -_az.dot(_ay));
      if (_az.lengthSq() < 1e-8) _az.set(0, 1, 0).addScaledVector(_ay, -_ay.y);
      _az.normalize();
      _ax.crossVectors(_ay, _az);
      if (!a.beetle && !(a.pause > 0)) _az.addScaledVector(_ax, 0.25 * Math.sin(t * 31 + (a.seed ?? 0) * 60)).normalize(), _ax.crossVectors(_ay, _az);
      _m.makeBasis(_ax, _ay, _az).scale(_s.set(sc, sc, sc)).setPosition(p[0], p[1], p[2]);
      mesh.setMatrixAt(i, _m);
      if (a.beetle) nbt++;
      else na++;
    }
    if (na || this.antMesh.count) this.antMesh.instanceMatrix.needsUpdate = true;
    if (nbt || this.beetleMesh.count) this.beetleMesh.instanceMatrix.needsUpdate = true;
    this.antMesh.count = na;
    this.beetleMesh.count = nbt;
    this.stats.ants = na;
    this.stats.beetles = nbt;
    this.beeMesh.count = nb;
    this.flyMesh.count = nf;
    this.wingMesh.count = nw;
    for (const m of [this.beeMesh, this.flyMesh, this.wingMesh]) if (m.count) m.instanceMatrix.needsUpdate = true;
    if (nb && this.beeMesh.instanceColor) this.beeMesh.instanceColor.needsUpdate = true;
    const g = this.points.geometry;
    g.setDrawRange(0, np);
    if (np) {
      g.attributes.position.needsUpdate = true;
      g.attributes.aCol.needsUpdate = true;
    }
    this.ptsMat.uniforms.uLight.value = o.light ?? 1;
    if (o.px) this.ptsMat.uniforms.uPx.value = o.px;
    this.stats.close = nb + nf;
    this.stats.points = np - ns;
    this.stats.shimmer = ns;
  }

  dispose() {
    if (!this.built) return;
    for (const m of [this.beeMesh, this.flyMesh, this.wingMesh, this.antMesh, this.beetleMesh, this.points]) {
      m.geometry.dispose();
      this.group.remove(m);
    }
    this.beeMesh.material.dispose();
    this.wingMesh.material.dispose();
    this.ptsMat.dispose();
    this.built = false;
  }
}
