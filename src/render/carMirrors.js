import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mat } from './materials.js';
import { webTexture } from './crashDamage.js';
import { mirrorLayout, mirrorsOf, mirrorPose, hasMirrors } from '../sim/carMirrors.js';

/**
 * A car's mirrors drawn (sim/carMirrors.js: where its body places them, how they are aimed, folded,
 * broken): each door mirror a rounded housing in the car's paint on its arm from the door (a bus's on
 * its long arm from the roof's corner), the inside one a dark frame on its stem under the
 * windscreen's top; the glass a reflecting surface of the view's reflections (render/reflections.js:
 * a real planar reflection close up, the probe's image nearer, the sky's further off). Cracked: the
 * web of cracks over it (the crash glass's: render/crashDamage.js webTexture); burst: its dark
 * backing; snapped off: hanging on its cable under the mount, swinging; torn off: gone (it lies where
 * it fell: world.carParts).
 *
 *   const M = buildMirrors(c, body, { reflections, paint })   // into the car's body (its frame)
 *   poseMirrors(M, c)                                          // when c.mirrorVer changed (render/cars.js)
 *   disposeMirrors(M)
 */
const _m = new THREE.Matrix4(), _u = new THREE.Vector3(), _v = new THREE.Vector3(), _n = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _y = new THREE.Vector3(0, 1, 0);

/** A rounded box with a white colour attribute (the car's paint material takes its vertex colours). */
function shellGeometry(w, h, d) {
  const g = new RoundedBoxGeometry(w, h, d, 2, Math.min(w, h, d) * 0.42);
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(g.attributes.position.count * 3).fill(1), 3));
  return g;
}

/** The glass's outline: a rectangle with rounded corners (a door mirror's), w × h. */
function glassGeometry(w, h, r) {
  const s = new THREE.Shape();
  const x0 = -w / 2, y0 = -h / 2;
  r = Math.min(r, w / 2, h / 2);
  s.moveTo(x0 + r, y0);
  s.lineTo(x0 + w - r, y0);
  s.quadraticCurveTo(x0 + w, y0, x0 + w, y0 + r);
  s.lineTo(x0 + w, y0 + h - r);
  s.quadraticCurveTo(x0 + w, y0 + h, x0 + w - r, y0 + h);
  s.lineTo(x0 + r, y0 + h);
  s.quadraticCurveTo(x0, y0 + h, x0, y0 + h - r);
  s.lineTo(x0, y0 + r);
  s.quadraticCurveTo(x0, y0, x0 + r, y0);
  const g = new THREE.ShapeGeometry(s, 4);
  // (uv 0..1 over the glass: the crack's texture laid on it)
  const p = g.attributes.position;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    uv[2 * i] = (p.getX(i) - x0) / w;
    uv[2 * i + 1] = (p.getY(i) - y0) / h;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

/** The mirrors of car c in its body (null: it has none). */
export function buildMirrors(c, body, { reflections = null, paint = null } = {}) {
  if (!hasMirrors(c)) return null;
  const layout = mirrorLayout(c);
  if (!layout.length) return null;
  mirrorsOf(c);
  // (an old stand-in mirror of the body's own: hidden, these in its place)
  body.traverse((o) => {
    if (o.name === 'suv:mirror') o.visible = false;
  });
  const group = new THREE.Group();
  group.name = 'car:mirrors';
  body.add(group);
  const housingMat = paint ?? mat('carPaint', { color: c.params?.bodyColor ?? '#2f5fa8', rough: 0.32, vertexColors: true });
  const dark = mat('plasticMatte', { color: 0x151617, rough: 0.6, vertexColors: true });
  const armMat = mat('plastic', { color: 0x1b1c1e, rough: 0.5 });
  const backing = mat('plasticMatte', { color: 0x0b0c0d, rough: 0.85, rain: 0 });
  const owned = [];
  const items = {};
  for (const L of layout) {
    const inside = L.key === 'I';
    const [d, h, w] = L.housing;
    // the holder: at the glass's middle, its z the glass's normal
    const holder = new THREE.Group();
    holder.name = `car:mirror${L.key}`;
    const shellGeo = shellGeometry(w, h, d);
    owned.push(shellGeo);
    const shell = new THREE.Mesh(shellGeo, inside ? dark : housingMat);
    // (a door mirror's housing a little fuller at its back, into the wind; its open face just behind the glass)
    const deep = inside ? 1 : 1.15;
    shell.scale.set(1, 1, deep);
    shell.position.z = -(d / 2) * deep - 0.003;
    shell.castShadow = !inside;
    shell.name = 'car:mirrorHousing';
    holder.add(shell);
    const back = new THREE.Mesh(owned[owned.push(new THREE.PlaneGeometry(L.w * 0.98, L.h * 0.98)) - 1], backing);
    back.position.z = -0.001;
    back.visible = false;
    holder.add(back);
    const geo = glassGeometry(L.w, L.h, Math.min(L.w, L.h) * (inside ? 0.25 : 0.32));
    owned.push(geo);
    const glassRoot = new THREE.Group();
    glassRoot.name = 'car:mirrorGlass';
    glassRoot.position.z = 0.0015;
    holder.add(glassRoot);
    let surface = null;
    if (reflections) surface = reflections.add({ root: glassRoot, geometry: geo, w: L.w, h: L.h, tint: 0xd4dadd, max: 'planar', prio: inside ? 1.2 : 1, kind: 'carMirror' });
    else glassRoot.add(new THREE.Mesh(geo, mat('mirror', { color: 0xd4dadd, rough: 0.04, rain: 0 })));
    // the arm (a door mirror's from the door, the inside one's stem from the roof), and the cable it hangs on when snapped off
    const armGeo = new THREE.BoxGeometry(1, 1, 1);
    owned.push(armGeo);
    const arm = new THREE.Mesh(armGeo, inside ? dark : armMat);
    arm.castShadow = !inside;
    const cable = new THREE.Mesh(owned[owned.push(new THREE.CylinderGeometry(0.005, 0.005, 1, 5)) - 1], mat('rubber', { color: 0x111111, rain: 0 }));
    cable.visible = false;
    group.add(holder, arm, cable);
    items[L.key] = { L, holder, shell, back, glassRoot, geo, surface, arm, cable, crack: null, crackKey: null };
  }
  const M = { group, items, owned, reflections, ver: -1, c };
  poseMirrors(M, c);
  return M;
}

/** A box mesh (unit) stretched from a to b (car frame), t thick. */
function stretch(mesh, a, b, t, tz = t) {
  _a.fromArray(a);
  _b.fromArray(b);
  const len = _a.distanceTo(_b);
  mesh.position.addVectors(_a, _b).multiplyScalar(0.5);
  _n.subVectors(_b, _a).normalize();
  mesh.quaternion.setFromUnitVectors(_y, _n);
  mesh.scale.set(t, Math.max(1e-3, len), tz);
}

/** Each mirror where and as sim/carMirrors.js has it (on a change: c.mirrorVer). */
export function poseMirrors(M, c) {
  if (!M) return;
  const ver = c.mirrorVer ?? 0;
  if (ver === M.ver) return;
  M.ver = ver;
  const S = mirrorsOf(c);
  for (const key in M.items) {
    const it = M.items[key];
    const st = S[key];
    const P = mirrorPose(c, key);
    const gone = !P;
    it.holder.visible = !gone;
    it.arm.visible = !gone && !P.hang;
    it.cable.visible = !gone && P.hang;
    if (gone) {
      if (it.surface) M.reflections.hide(it.surface, true);
      continue;
    }
    // the holder: its x across the glass, y up it, z its normal
    _u.fromArray(P.u);
    _v.fromArray(P.v);
    _n.fromArray(P.n);
    _m.makeBasis(_u, _v, _n);
    it.holder.quaternion.setFromRotationMatrix(_m);
    it.holder.position.fromArray(P.centre);
    const L = it.L;
    const d = L.housing[0];
    // the back of the housing (where the arm meets it): behind the glass, toward the body
    const inward = L.side ? -L.side : 0;
    const backAt = [P.centre[0] - P.n[0] * d * 0.8 + P.u[0] * 0, P.centre[1] - P.n[1] * d * 0.8, P.centre[2] - P.n[2] * d * 0.8];
    if (P.hang) stretch(it.cable, P.mount, [P.centre[0] + P.v[0] * (L.h / 2), P.centre[1] + P.v[1] * (L.h / 2), P.centre[2] + P.v[2] * (L.h / 2)], 1);
    else if (key === 'I') stretch(it.arm, P.mount, backAt, 0.018);
    else {
      // (from the door to the housing's inner end)
      const inner = [backAt[0], backAt[1] - L.h * 0.15, backAt[2] + inward * L.w * 0.3];
      stretch(it.arm, P.mount, inner, L.bus ? 0.03 : 0.035, L.bus ? 0.03 : 0.06);
    }
    // the glass: whole, cracked (the web over it), burst (its backing)
    const burst = st.glass === 'burst';
    if (it.surface) M.reflections.hide(it.surface, burst);
    else it.glassRoot.visible = !burst;
    it.back.visible = burst;
    const ck = st.glass === 'cracked' && st.crack ? `${st.crack.seed}` : null;
    if (ck !== it.crackKey) {
      it.crackKey = ck;
      if (it.crack) {
        it.holder.remove(it.crack);
        it.crack.material.map?.dispose();
        it.crack.material.dispose();
        it.crack = null;
      }
      const tex = ck ? webTexture(st.crack.at[0], st.crack.at[1], L.w / L.h, st.crack.seed, 256) : null;
      if (tex) {
        it.crack = new THREE.Mesh(it.geo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.85 }));
        it.crack.position.z = 0.003;
        it.crack.renderOrder = 2;
        it.crack.name = 'car:mirrorCrack';
        it.holder.add(it.crack);
      }
    }
  }
}

export function disposeMirrors(M) {
  if (!M) return;
  for (const it of Object.values(M.items)) {
    if (it.surface) M.reflections.remove(it.surface);
    if (it.crack) {
      it.crack.material.map?.dispose();
      it.crack.material.dispose();
    }
  }
  M.group.parent?.remove(M.group);
  for (const g of M.owned) g.dispose();
}
