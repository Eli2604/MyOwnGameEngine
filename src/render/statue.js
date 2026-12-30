import * as THREE from 'three';
import { MAT } from '../sim/materials.js';
import { F_FALLING, F_LIQUID, F_HIDDEN } from '../sim/world.js';
import { loadPolyHavenModel } from './assets.js';
import { loadImportedModel } from './importedModels.js';
import { buildLaundry } from './laundry.js';
import { patchShader } from './shaderPatch.js';
import { meshesWind, normalizeWind } from '../objects/wind.js';
import { motionWindOf } from '../objects/motionMap.js';
import { normalizeLod } from '../objects/lod.js';
import { pickLevel } from './lod.js';
import { getEntry } from '../models/modelLibrary.js';
import { paintMeshes, withVertexPaint } from './vertexPaintShader.js';

// objects built here rather than loaded (the wash on a line)
const PROCEDURAL = { laundry: buildLaundry };

/**
 * A scanned object (a stone statue, brass candelabra: models/statue.js, candelabra.js)
 * drawn over its voxels, and damaged with them. It is simulated as hidden voxels of its
 * material (heat, soot, cracks, spalling, melting, blasts); this draws the scan (loaded
 * from Poly Haven) where they are, every triangle tied to its nearest voxel:
 *
 *  - a voxel blown off or falling: its part of the object leaves the mesh and goes with the
 *    fragment, tumbling through the air and lying where it lands (as that piece of the
 *    object, not a block); the rest stands, or falls with it;
 *  - soot: it blackens where it has been hot (the voxel's char), the pieces too;
 *  - heat: it glows dull red, then orange; molten (brass) it is gone from the object;
 *  - flames standing on it (candles on a candelabrum) go out when their part is gone.
 *
 * The state of its voxels goes to the shader as a small texture (one texel a voxel).
 * Without the scan (no connection) the voxels are shown as they are.
 *
 * An object of the library that moves in the wind (its entry's wind: objects/wind.js, a palm) sways
 * by the world's wind: windU, the trees' uniforms (render/trees.js), its trunk bending, its leaves
 * fluttering.
 */
export class StatueDrawing {
  constructor(pr, world, group, windU = null) {
    this.world = world;
    this.group = group;
    this.pr = pr;
    this.wind = pr.motion ? motionWindOf(pr) : normalizeWind(pr.wind);
    this.motion = pr.motion ?? null;
    this.windU = windU;
    this.ready = false;
    this.t = 0;
    this.matIds = new Set((pr.materials ?? [pr.material ?? 'sandstone']).map((n) => MAT[n]));
    // its voxels, as they are now (before anything can happen to them): the scan is tied to these
    this.own = [];
    const R = pr.radius ?? 2.5;
    for (let k = 0; k < world.solidCount; k++) {
      const i = world.solids[k];
      if (!this.matIds.has(world.mat[i]) || !(world.flags[i] & F_HIDDEN)) continue;
      const c = world.center(...world.coords(i));
      if (Math.hypot(c[0] - pr.p[0], c[2] - pr.p[2]) >= R) continue;
      // (and within its height, when it says: not the deck under an oil drum)
      if (pr.height && (c[1] < pr.p[1] + (pr.base ?? 0) - world.h || c[1] > pr.p[1] + pr.height + world.h)) continue;
      this.own.push(i);
    }
    // the flames standing on it (they go out with their part)
    this.flames = pr.tag ? world.heaters.filter((h) => h.tag === pr.tag) : [];
    // its LOD levels (objects/lod.js): the full mesh and simpler files, switched by screen size
    this.lod = normalizeLod(pr.imported ? getEntry(pr.imported)?.lod : null);
    this.lodState = { level: -1 };
    this.wantLod = 0;
    this.active = 0;
    this.groups = [];
    this.srcs = [];
    this.drawnByLevel = [];
    this.src = [];
    this.drawn = [];
    this.pieces = new Map();
    this.slots = this.own;
    this.uniforms = { uState: { value: null }, uSlots: { value: 1 }, uRows: { value: 1 }, uTime: { value: 0 }, uLineY: { value: pr.line?.H ?? 0 } };
    if (this.wind) Object.assign(this.uniforms, { uWindStr: this.windU?.uWindStr ?? { value: 0.3 }, uWindDir: this.windU?.uWindDir ?? { value: new THREE.Vector2(1, 0) }, uWindH: { value: 1 } });
    // its voxels' state, one texel a voxel (in rows of 1024: some graphics cards take no wider textures)
    const nv = Math.max(1, this.slots.length);
    const Wv = Math.min(nv, 1024);
    const Hv = Math.ceil(nv / Wv);
    this.data = new Float32Array(Wv * Hv * 4);
    this.tex = new THREE.DataTexture(this.data, Wv, Hv, THREE.RGBAFormat, THREE.FloatType);
    this.uniforms.uState.value = this.tex;
    this.uniforms.uSlots.value = Wv;
    this.uniforms.uRows.value = Hv;
    if (typeof document === 'undefined') return;
    if (pr.procedural) {
      // (once its group is in the scene: right after this returns)
      Promise.resolve().then(() => this.build(PROCEDURAL[pr.procedural](pr)));
      return;
    }
    // (a model from a real 3D file: the library's, models/imported.js; else a Poly Haven scan)
    (pr.imported ? loadImportedModel(pr.imported, 0) : loadPolyHavenModel(pr.polyhaven))
      .then((scene) => this.build(scene, 0))
      .catch((e) => {
        // no scan: show the voxels themselves
        console.warn('scan', pr.imported ?? pr.polyhaven, e);
        for (const i of this.own) world.flags[i] &= ~F_HIDDEN;
      });
  }

  build(scene, level = 0) {
    // (its drawing let go before its mesh came in: the scene was built again meanwhile)
    if (!this.group.parent) return;
    const w = this.world;
    const pr = this.pr;
    const o = scene.clone(true);
    o.scale.setScalar(pr.scale ?? 1);
    const lg = new THREE.Group();
    lg.name = `lod-${level}`;
    this.group.add(lg);
    lg.add(o);
    this.group.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(this.group.parent.matrixWorld).invert();
    const meshes = [];
    o.traverse((c) => c.isMesh && !c.userData.unbound && meshes.push(c));
    // the centres of its voxels: every triangle goes with the nearest
    const C = this.own.map((i) => w.center(...w.coords(i)));
    const nearest = (p) => {
      let best = -1;
      let bd = Infinity;
      for (let k = 0; k < C.length; k++) {
        const d = (C[k][0] - p.x) ** 2 + (C[k][1] - p.y) ** 2 + (C[k][2] - p.z) ** 2;
        if (d < bd) {
          bd = d;
          best = k;
        }
      }
      return best;
    };
    const windList = []; // (its meshes' weights: once all are read, their height known)
    const src = [];
    const drawn = []; // its meshes as drawn (render/pick.js raycasts them: the inspector, the tools)
    const v = new THREE.Vector3();
    for (const m of meshes) {
      if (pr.hideFlames && /flame/i.test(m.material?.name ?? '')) {
        m.visible = false; // (our own flames burn there)
        continue;
      }
      // its own candles cut out, where ours stand instead (`pr.cut`: candles of their own, sim/patches.js)
      if (pr.cut && /_candles$/i.test(m.material?.name ?? '')) {
        m.visible = false;
        continue;
      }
      let geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      if (pr.cut) geo = cutCylinders(geo, new THREE.Matrix4().copy(o.matrixWorld).invert().multiply(m.matrixWorld), pr.cut);
      const pos = geo.getAttribute('position');
      const slot = new Float32Array(pos.count);
      const M = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld);
      const wp = new Float32Array(pos.count * 3);
      for (let k = 0; k < pos.count; k++) {
        v.fromBufferAttribute(pos, k).applyMatrix4(M);
        wp[k * 3] = v.x;
        wp[k * 3 + 1] = v.y;
        wp[k * 3 + 2] = v.z;
      }
      for (let k = 0; k < pos.count; k += 3) {
        v.set((wp[k * 3] + wp[k * 3 + 3] + wp[k * 3 + 6]) / 3, (wp[k * 3 + 1] + wp[k * 3 + 4] + wp[k * 3 + 7]) / 3, (wp[k * 3 + 2] + wp[k * 3 + 5] + wp[k * 3 + 8]) / 3);
        slot[k] = slot[k + 1] = slot[k + 2] = nearest(v);
      }
      geo.setAttribute('aSlot', new THREE.BufferAttribute(slot, 1));
      m.geometry = geo;
      if (this.wind) {
        const b = m.material;
        const tint = b?.color && !b.map && !b.vertexColors ? [b.color.r * 255, b.color.g * 255, b.color.b * 255] : null;
        windList.push({ geo, wp, uv: geo.getAttribute('uv'), map: b?.map, colors: b?.vertexColors ? geo.getAttribute('color') : null, tint, part: pr.partWind?.[b?.name] });
      }
      src.push({ wp, slot, uv: geo.getAttribute('uv'), base: m.material });
      m.material = this.patched(m.material, true);
      m.castShadow = false; // (its shadow would not lose the parts that are gone)
      m.receiveShadow = true;
      // (cloth simulated in the world, sim/hangingCloth.js: drawn by render/ropes.js; this one kept for its fire's state and the picking)
      if (pr.clothSim && w.lines?.some((N) => N.type === 'cloth')) (m.visible = false), (m.userData.simHidden = true);
      drawn.push(m);
    }
    // (this copy's own vertex paint: moss, dirt, damp, soot by its weights, FEAT-367: render/vertexPaintShader.js)
    if (pr.vpaint) {
      paintMeshes(drawn, o, pr, { world: w, toWorld: inv, own: this.own });
      // (kept for the pieces that break off: each vertex's weights and where it was in its mesh, WP-MODKIT2)
      drawn.forEach((m, k) => {
        const A = m.geometry.getAttribute('aPaint');
        if (A && m.material?.userData?.vpU) Object.assign(src[k], { paint: A.array, lp: m.geometry.getAttribute('position').array, vpU: m.material.userData.vpU });
      });
    }
    if (windList.length) {
      // (how each vertex moves: objects/wind.js)
      const R = meshesWind(windList, this.wind);
      windList.forEach((x, i) => x.geo.setAttribute('aWind', new THREE.BufferAttribute(R.weights[i], 2)));
      this.uniforms.uWindH.value = Math.max(0.1, R.y1 - R.y0);
      this.windSummary = R.summary;
    }
    this.groups[level] = lg;
    this.srcs[level] = src;
    this.drawnByLevel[level] = drawn;
    lg.visible = false;
    // which part each flame stands on
    if (level === 0) for (const f of this.flames) f.statueSlot = nearest(new THREE.Vector3(...f.pos));
    if (level === 0) {
      this.ready = true;
      this.refresh();
    }
    const show = this.wantLod !== 0 && this.drawnByLevel[this.wantLod] ? this.wantLod : level === 0 ? 0 : -1;
    if (show >= 0) this.activate(show);
  }

  /** Show one built LOD level: its meshes drawn and picked; broken-off pieces made again from it. */
  activate(level) {
    if (!this.drawnByLevel[level]) return;
    this.active = level;
    this.groups.forEach((g, k) => g && (g.visible = k === level));
    this.src = this.srcs[level] ?? [];
    this.drawn = this.drawnByLevel[level] ?? [];
    if (this.pieces?.size) {
      for (const g of this.pieces.values()) {
        g.parent?.remove(g);
        g.traverse((o) => o.geometry?.dispose?.());
      }
      this.pieces.clear();
    }
  }

  /** Choose the LOD level for its screen size (px): 0 full mesh, 1… its simpler files (objects/lod.js). */
  applyLod(sizePx) {
    if (!this.lod?.levels?.length || !Number.isFinite(sizePx)) return;
    const lv = pickLevel(sizePx, this.lod.thresholds, this.lodState.level);
    this.lodState.level = lv;
    if (lv === this.wantLod) return;
    this.wantLod = lv;
    if (this.drawnByLevel[lv]) return void (this.ready && this.activate(lv));
    if (lv > 0 && this.pr.imported)
      loadImportedModel(this.pr.imported, lv)
        .then((scene) => {
          if (this.wantLod === lv) this.build(scene, lv);
        })
        .catch((e) => console.warn('object lod', this.pr.imported, lv, e));
  }

  /**
   * The scan's material with the damage on it: the whole object (its parts' state from the
   * texture) or one broken-off piece (its own soot and glow, uniform uPiece).
   */
  patched(base, whole) {
    const mat = base.clone();
    const U = whole ? this.uniforms : { uPiece: { value: new THREE.Vector2(0, 0) } };
    mat.userData.U = U;
    patchShader(mat, 'statue:154', (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader
        .replace(
          '#include <common>',
          whole ? `#include <common>\nattribute float aSlot;\nuniform sampler2D uState;\nuniform float uSlots;\nuniform float uRows;\nuniform float uTime;\nuniform float uLineY;\nvarying vec4 vState;${this.wind ? '\nattribute vec2 aWind;\nuniform float uWindStr;\nuniform vec2 uWindDir;\nuniform float uWindH;' : ''}` : '#include <common>\nuniform vec2 uPiece;\nvarying vec4 vState;',
        )
        .replace(
          '#include <begin_vertex>',
          whole
            ? `#include <begin_vertex>
vState = texture2D(uState, vec2((mod(aSlot, uSlots) + 0.5) / uSlots, (floor(aSlot / uSlots) + 0.5) / uRows));
${this.pr.sway ? '// hanging cloth sways in the breeze, more lower down (swayZ: the same in JS)\nfloat hang = clamp(uLineY - transformed.y, 0.0, 1.5);\ntransformed.z += hang * hang * (0.06 * sin(uTime * 1.6 + transformed.x * 1.3) + 0.025 * sin(uTime * 4.1 + transformed.x * 5.0));' : ''}
${this.wind ? WIND_GLSL : ''}
// its voxel gone (blown off, fallen, molten): this part is not drawn here
if (vState.r < 0.5) transformed = vec3(0.0);`
            : '#include <begin_vertex>\nvState = vec4(1.0, uPiece.x, uPiece.y, 0.0);',
        );
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec4 vState;')
        .replace('#include <color_fragment>', '#include <color_fragment>\n// soot where it has been hot\ndiffuseColor.rgb *= 1.0 - 0.88 * vState.g;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n// glowing hot: dull red to orange\ntotalEmissiveRadiance += vec3(1.0, 0.33, 0.08) * vState.b * vState.b * 2.5;');
    });
    mat.customProgramCacheKey = () => (whole ? `scan-whole-v4${this.pr.sway ? '-sway' : ''}${this.wind ? '-wind' : ''}` : 'scan-piece-v2');
    return mat;
  }

  /** Is voxel i (of this object) in place: its material, not falling, not molten, not a piece lying there? */
  inPlace(i) {
    const w = this.world;
    return this.matIds.has(w.mat[i]) && !(w.flags[i] & (F_FALLING | F_LIQUID)) && !w.pieceOf?.has(i);
  }

  /** The piece of the object that was voxel slot k: its triangles, round that voxel's centre. */
  piece(k) {
    if (this.pieces.has(k)) return this.pieces.get(k);
    const w = this.world;
    const c = w.center(...w.coords(this.slots[k]));
    const g = new THREE.Group();
    for (const s of this.src) {
      const P = [];
      const U = [];
      // (its vertex paint kept: the weights and the noise's frame where they were on the whole, WP-MODKIT2)
      const VP = s.paint ? [] : null;
      const VO = s.paint ? [] : null;
      for (let v = 0; v < s.slot.length; v += 3) {
        if (s.slot[v] !== k) continue;
        for (let j = 0; j < 3; j++) {
          P.push(s.wp[(v + j) * 3] - c[0], s.wp[(v + j) * 3 + 1] - c[1], s.wp[(v + j) * 3 + 2] - c[2]);
          if (s.uv) U.push(s.uv.getX(v + j), s.uv.getY(v + j));
          if (VP) for (let q = 0; q < 4; q++) VP.push(s.paint[(v + j) * 4 + q]);
          if (VO) for (let q = 0; q < 3; q++) VO.push(s.lp[(v + j) * 3 + q]);
        }
      }
      if (!P.length) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      if (U.length) geo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
      geo.computeVertexNormals();
      const mat = this.patched(s.base, false);
      if (VP) {
        geo.setAttribute('aPaint', new THREE.BufferAttribute(Uint8Array.from(VP), 4, true));
        geo.setAttribute('aVpO', new THREE.Float32BufferAttribute(VO, 3));
        withVertexPaint(mat, null, { uniforms: s.vpU, piece: true });
      }
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = true;
      m.receiveShadow = true;
      g.add(m);
    }
    g.visible = false;
    this.group.parent.add(g);
    this.pieces.set(k, g);
    return g;
  }

  /** Every piece that has broken off, where its fragment is: flying (tumbling) or lying. */
  placePieces() {
    const w = this.world;
    const flying = new Map();
    for (const d of w.debris) if (d.meshPiece) flying.set(d.origin, d);
    const lying = new Map();
    if (w.pieceOf) for (const [j, i] of w.pieceOf) if (this.matIds.has(w.mat[j])) lying.set(i, j);
    this.slots.forEach((i, k) => {
      if (this.inPlace(i)) {
        if (this.pieces.has(k)) this.pieces.get(k).visible = false;
        return;
      }
      const d = flying.get(i);
      const j = lying.get(i);
      if (!d && j === undefined) {
        if (this.pieces.has(k)) this.pieces.get(k).visible = false;
        return;
      }
      const g = this.piece(k);
      g.visible = true;
      const r = ((i * 2654435761) % 1000) / 1000;
      // its own soot and glow: from the fragment, or the voxel it lies as
      const ch = d ? d.char : w.char[j];
      const T = d ? Math.max(d.temp, d.skin) : Math.max(w.temp[j], w.skin[j]);
      for (const m of g.children) m.material.userData.U.uPiece.value.set(ch, Math.min(1, Math.max(0, (T - 480) / 700)));
      if (d) {
        g.position.set(d.p[0], d.p[1], d.p[2]);
        g.rotation.set(d.age * (5 + 4 * r) + r * 6, d.age * (3 + 3 * r), d.age * 2 * r);
      } else {
        // lying where it landed, on one of its sides
        const c = w.center(...w.coords(j));
        g.position.set(c[0], c[1] - w.h * 0.25, c[2]);
        g.rotation.set(Math.round(r * 3) * (Math.PI / 2) + 0.3 * (r - 0.5), r * 6.28, 0.3 * (r - 0.5));
      }
    });
  }

  refresh() {
    const w = this.world;
    const D = this.data;
    this.slots.forEach((i, k) => {
      const there = this.inPlace(i);
      D[k * 4] = there ? 1 : 0;
      D[k * 4 + 1] = there ? w.char[i] : 0;
      const T = Math.max(w.temp[i], w.skin[i]);
      D[k * 4 + 2] = there ? Math.min(1, Math.max(0, (T - 480) / 700)) : 0;
    });
    this.tex.needsUpdate = true;
    // a flame whose part is gone goes out (a candelabrum blown over, melted)
    for (const f of this.flames) if (f.on !== false && f.statueSlot >= 0 && !this.inPlace(this.slots[f.statueSlot])) f.on = false;
  }

  /**
   * Raycast the object as it is drawn (`ray`: a THREE.Ray in world space): its parts that are
   * gone left out, hanging cloth where the wind has swung it now (the shader's sway, swayZ).
   * Its voxels are hidden (not among the voxel instances the view picks from), so this is how a
   * click finds them. The nearest hit: { distance, point (world), normal (world, towards the
   * ray), slot, voxel: the voxel that part of the object is (as built: slots[slot]) } or null.
   */
  pick(ray) {
    if (!this.ready) return null;
    const sway = this.pr.sway ? this.uniforms.uLineY.value : null;
    const t = this.uniforms.uTime.value;
    const inv = new THREE.Matrix4();
    const lr = new THREE.Ray();
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    const q = new THREE.Vector3();
    const sph = new THREE.Sphere();
    const vert = (v, pos, k) => {
      v.fromBufferAttribute(pos, k);
      if (sway !== null) v.z += swayZ(sway, v.x, v.y, t);
      return v;
    };
    let best = null;
    for (const m of this.drawn) {
      // (not drawn: a level of detail dropped it)
      let shown = true;
      // (the wash drawn by the line simulation instead, render/ropes.js: this one is still what a click finds, where it hangs at rest)
      for (let o = m; o; o = o.parent) if (!o.visible && !(o === m && m.userData.simHidden)) shown = false;
      if (!shown) continue;
      const geo = m.geometry;
      inv.copy(m.matrixWorld).invert();
      lr.copy(ray).applyMatrix4(inv);
      if (!geo.boundingSphere) geo.computeBoundingSphere();
      sph.copy(geo.boundingSphere);
      if (sway !== null) sph.radius += 0.25; // (the sway reaches ~0.2 m at the hem)
      if (!lr.intersectsSphere(sph)) continue;
      const pos = geo.getAttribute('position');
      const slot = geo.getAttribute('aSlot');
      for (let k = 0; k + 2 < pos.count; k += 3) {
        const s = slot.getX(k);
        if (this.data[s * 4] < 0.5) continue; // (its voxel gone: this part is not drawn)
        if (!lr.intersectTriangle(vert(a, pos, k), vert(b, pos, k + 1), vert(c, pos, k + 2), false, q)) continue;
        const p = q.clone().applyMatrix4(m.matrixWorld);
        const d = p.distanceTo(ray.origin);
        if (best && d >= best.distance) continue;
        const n = b.clone().sub(a).cross(c.clone().sub(a)).transformDirection(m.matrixWorld);
        if (n.dot(ray.direction) > 0) n.negate(); // (the side facing the eye: cloth has two)
        best = { distance: d, point: p, normal: n, slot: s, voxel: this.slots[s], drawing: this };
      }
    }
    return best;
  }

  update(dt) {
    if (!this.ready) return;
    this.uniforms.uTime.value += dt;
    this.placePieces();
    this.t += dt;
    if (this.t < 0.25) return;
    this.t = 0;
    this.refresh();
  }
}

/**
 * A tree of the library in the wind (objects/wind.js: aWind = its bend, its leaves' flutter): the
 * whole leans and rocks downwind by its height², its leaves flutter, out of step from place to place.
 * In world metres (uWindH: its height), turned into its own frame.
 */
const WIND_GLSL = `{
  vec3 wdir = vec3(uWindDir.x, 0.0, uWindDir.y);
  vec3 wp0 = (modelMatrix * vec4(transformed, 1.0)).xyz;
  float ph = dot(wp0, vec3(0.37, 0.21, 0.29));
  float lean = uWindStr * (0.55 + 0.3 * sin(uTime * 0.9 + ph * 0.3) + 0.15 * sin(uTime * 2.3 + ph));
  vec3 d = wdir * aWind.x * uWindH * 0.045 * lean;
  d.y -= aWind.x * uWindH * 0.004 * lean * lean;
  float fl = aWind.y * uWindStr * min(uWindH, 6.0) * 0.012;
  d += fl * vec3(sin(uTime * 6.3 + ph * 7.0), 0.6 * sin(uTime * 7.9 + ph * 5.0), cos(uTime * 5.7 + ph * 6.0));
  transformed += inverse(mat3(modelMatrix)) * d;
}`;

/**
 * How far hanging cloth has swung out of its plane (along its own z) at (x, y) of its own
 * frame, at time t, under a line at height lineY: the shader's sway in JS (keep them alike).
 */
export function swayZ(lineY, x, y, t) {
  const hang = Math.min(1.5, Math.max(0, lineY - y));
  return hang * hang * (0.06 * Math.sin(t * 1.6 + x * 1.3) + 0.025 * Math.sin(t * 4.1 + x * 5.0));
}

/**
 * The triangles of a scan inside any of the upright cylinders `cuts` ([x, z, y0, y1, r] in
 * the scan's own frame; M: the mesh's vertices to that frame) left out: a scanned candelabra's
 * candles, where candles of our own stand in its cups.
 */
function cutCylinders(geo, M, cuts) {
  const pos = geo.getAttribute('position');
  const v = new THREE.Vector3();
  const keep = [];
  for (let t = 0; t < pos.count; t += 3) {
    let cx = 0;
    let cy = 0;
    let cz = 0;
    for (let e = 0; e < 3; e++) {
      v.fromBufferAttribute(pos, t + e).applyMatrix4(M);
      cx += v.x / 3;
      cy += v.y / 3;
      cz += v.z / 3;
    }
    const inside = cuts.some(([x, z, y0, y1, r]) => cy > y0 && cy < y1 && (cx - x) ** 2 + (cz - z) ** 2 < r * r);
    if (!inside) keep.push(t);
  }
  if (keep.length * 3 === pos.count) return geo;
  const out = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(geo.attributes)) {
    const n = a.itemSize;
    const arr = new a.array.constructor(keep.length * 3 * n);
    keep.forEach((t, k) => {
      for (let j = 0; j < 3 * n; j++) arr[k * 3 * n + j] = a.array[t * n + j];
    });
    out.setAttribute(name, new THREE.BufferAttribute(arr, n, a.normalized));
  }
  return out;
}
