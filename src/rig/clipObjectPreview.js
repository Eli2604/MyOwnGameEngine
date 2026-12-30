/**
 * The object a clip keeps, drawn with it in the Rig's clip view and the clip editor (FEAT-456 WP-SKILLDOOR;
 * docs/engine/editor/animation-editor.md#clips-that-keep-their-object): while the picked person plays a clip that names
 * one (src/files/rules/clipObjects.json, sim/clipObjects.js), the object stands where the clip has it and moves with it:
 * the curtain gathers on its rail as his hand draws it aside, the door in its wall swings or slides open by its handle
 * and shut again, the car's door opens and he goes in by its seat. The figure is played in place, so the object is moved
 * back by the clip's travel (the step it carries him) and goes by him as it would.
 *
 * What it draws: the world's door rigs (a double door's two leaves, WP-DOORS2) and the vehicle's mesh with its doors on
 * their pivots (rig/partsRig.js partsModel, the parts pane's own): the scene's own vehicle (o.vehicle(): the Rig's car,
 * suv or van; its own getIn / getOut part clips, sim/clipObjects.js vehicleClip), else the car; the curtain the library's
 * cloth curtain (furniture/curtain: its rail, posts and cloth, the cloth gathered to his left as the clip draws it aside;
 * a rail and panels while it loads, or if it cannot). Library materials only (render/materials.js mat).
 *
 *   const P = clipObjectPreview(scene, o?)   o: { vehicle() → 'car' | 'suv' | 'van' | null, curtainUrl }
 *   P.update(e)        e the Rig's person ({ d: { p, yaw }, fig }) or null: shown, placed and posed for the clip he
 *                      plays now, hidden when it keeps no object
 *   P.shown            the clip shown with its object (null: none)
 *   P.dispose()
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clipObjectOf, clipObjectState, CLIP_OBJECT_RULES, vehicleClip, pivotFor } from '../sim/clipObjects.js';
import { partsModel } from './partsRig.js';
import { RIGS, partClip, samplePartClip, anchors, personAt, DEFAULT_SEAT, partDef, partValue } from './rigParts.js';
import { mat } from '../render/materials.js';

const CUR = CLIP_OBJECT_RULES.curtain;
const DOOR = CLIP_OBJECT_RULES.door;

/** The curtain: panels of fabric on a rail, gathered to his left as the clip draws it aside. */
function makeCurtain() {
  const group = new THREE.Group();
  const cloth = mat('fabric', { color: 0x7a2e2a, rough: 0.9 });
  const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, CUR.W + 0.2, 10).rotateZ(Math.PI / 2), mat('steel', { color: 0x9a9da0, rough: 0.35 }));
  rail.position.y = CUR.H + 0.03;
  group.add(rail);
  const n = CUR.panels, pw = CUR.W / n;
  const geo = new THREE.BoxGeometry(pw * 1.04, CUR.H - 0.04, 0.015).translate(0, (CUR.H - 0.04) / 2 + 0.02, 0);
  const panels = [];
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(geo, cloth);
    m.castShadow = m.receiveShadow = true;
    group.add(m);
    panels.push(m);
  }
  return {
    group,
    pose(S) {
      const g = S.gather ?? 0;
      for (let i = 0; i < n; i++) {
        const x0 = -CUR.W / 2 + (i + 0.5) * pw, x1 = CUR.W / 2 - (n - i - 0.5) * CUR.bunch;
        const P = panels[i];
        P.position.x = x0 + (x1 - x0) * g;
        P.scale.x = 1 - 0.65 * g;
        P.rotation.y = (i % 2 ? 1 : -1) * 0.9 * g;
      }
    },
    dispose() {
      geo.dispose();
      rail.geometry.dispose();
    },
  };
}

/** The library's cloth curtain (furniture/curtain), loaded once: its root, or null (none to load: no page, not found). */
let LIB_CURTAIN = null;
export const CURTAIN_URL = 'library/objects/furniture/curtain/object.glb';
function loadLibraryCurtain(url = CURTAIN_URL) {
  if (LIB_CURTAIN) return LIB_CURTAIN;
  if (typeof location === 'undefined') return (LIB_CURTAIN = Promise.resolve(null));
  LIB_CURTAIN = new GLTFLoader()
    .loadAsync(new URL(url, location.href).href)
    .then((g) => g.scene ?? null)
    .catch(() => null);
  return LIB_CURTAIN;
}

/**
 * The library's cloth curtain on the clip's frame (WP-DOORS2): its rail and posts as they are, its cloth gathered to his
 * left (+x) as the clip draws it aside; its size the clip's curtain's (curtain.W wide, H high). The stand-in (rail and
 * panels) until it is loaded, and for good if it cannot be.
 */
function makeLibraryCurtain(url) {
  const stand = makeCurtain();
  const group = new THREE.Group();
  group.add(stand.group);
  let cloth = null, root = null;
  loadLibraryCurtain(url).then((src) => {
    if (!src || !group.parent) return;
    root = src.clone(true);
    // (library materials by what each part is: the cloth, the rail, the posts)
    const meshes = [];
    root.traverse((o) => {
      if (!o.isMesh) return;
      const n = (o.name + ' ' + (o.parent?.name ?? '')).toLowerCase();
      o.material = /rail/.test(n) ? mat('steel', { color: 0xbcbcbf, rough: 0.35 }) : /post/.test(n) ? mat('wood', { color: 0xad9981, rough: 0.7 }) : mat('fabric', { color: 0xc47772, rough: 0.9 });
      o.castShadow = o.receiveShadow = true;
      meshes.push([o, n]);
    });
    const clothMesh = (meshes.find(([, n]) => /curtain|cloth/.test(n)) ?? meshes.sort((a, b) => volume(b[0]) - volume(a[0]))[0])?.[0];
    // (its size the clip's curtain's, its middle at the clip's curtain, its foot on the ground)
    const box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3());
    const fit = new THREE.Group();
    fit.add(root);
    root.position.set(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2);
    fit.scale.set(CUR.W / Math.max(0.1, size.x), CUR.H / Math.max(0.1, size.y), 1);
    if (clothMesh) {
      // (the cloth's gather point at its left (+x) end: it is scaled towards it)
      root.updateMatrixWorld(true);
      const cb = new THREE.Box3().setFromObject(clothMesh);
      const at = clothMesh.parent.worldToLocal(new THREE.Vector3(cb.max.x, 0, 0)).x;
      const hinge = new THREE.Group();
      hinge.position.x = at;
      clothMesh.parent.add(hinge);
      hinge.add(clothMesh);
      clothMesh.position.x -= at;
      cloth = hinge;
    }
    group.remove(stand.group);
    group.add(fit);
  });
  return {
    group,
    pose(S) {
      if (!cloth) return stand.pose(S);
      const g = S.gather ?? 0;
      cloth.scale.x = 1 - 0.75 * g;
      cloth.scale.z = 1 + 2.5 * g; // (gathered: its folds deeper)
    },
    dispose() {
      stand.dispose();
      root?.traverse((o) => o.isMesh && o.geometry?.dispose());
    },
  };
}
const volume = (m) => {
  const b = new THREE.Box3().setFromObject(m), v = b.getSize(new THREE.Vector3());
  return v.x * v.y * v.z;
};

/** A door in its wall (the world's door rig, hinged or sliding): its leaf on the clip's open track. */
function makeDoor(type) {
  const M = partsModel(type);
  if (!M) return null;
  const inner = new THREE.Group();
  inner.add(M.group);
  const group = new THREE.Group();
  group.add(inner);
  if (type === 'doorDouble') {
    // (a double's two leaves, WP-DOORS2: the rig's frame into the clip's leaf frame, its left-hand hinge (leafL) at x 0,
    // the opening along +x; both swung to +z, as the world's)
    const PL = RIGS[type].parts.leafL;
    inner.position.x = -PL.pivot[0];
    inner.scale.z = -1;
    return {
      group,
      pose(S) {
        const a = DOOR.openAngle * (S.open ?? 0);
        M.pose('leafL', Math.min(partDef(type, 'leafL').max, a));
        M.pose('leafR', Math.max(partDef(type, 'leafR').min, -a));
      },
      dispose: () => M.dispose(),
    };
  }
  const P = RIGS[type].parts.leaf;
  // (the rig's frame into the leaf's: the hinge at x 0, the leaf along +x; a hinged leaf swung to +z, as the world's)
  if (P.type === 'hinge') {
    inner.position.x = -P.pivot[0];
    inner.scale.z = -1;
  } else inner.position.x = DOOR.W - P.size[0] / 2;
  return {
    group,
    pose(S) {
      const D = partDef(type, 'leaf');
      M.pose('leaf', P.type === 'hinge' ? Math.min(D.max, DOOR.openAngle * (S.open ?? 0)) : partValue(D, S.open ?? 0));
    },
    dispose: () => M.dispose(),
  };
}

/** A vehicle (kind: car, suv, van) with its doors on their pivots: placed so the person's line of its part clip passes through him. */
function makeCar(kind = 'car') {
  const M = partsModel(kind);
  if (!M) return null;
  const inner = new THREE.Group();
  inner.add(M.group);
  const group = new THREE.Group();
  group.add(inner);
  return {
    group,
    pose(S, C, u, name) {
      // (the vehicle's own clip for this stretch: car.getIn → suv.getIn, its times scaled; sim/clipObjects.js vehicleClip)
      const V = vehicleClip(name, kind, (id) => partClip(id)?.length ?? 0);
      const c = partClip(V?.id ?? C.object.partClip);
      if (!c) return;
      const seat = DEFAULT_SEAT[kind] ?? DEFAULT_SEAT.car ?? [0, 0, -1];
      const tp = (V?.from ?? C.object.from ?? 0) + Math.max(0, Math.min(1, u)) * (V?.span ?? C.object.span ?? c.length);
      const s = samplePartClip(c, tp, seat);
      for (const [id, v] of Object.entries(s.parts)) M.pose(id, v);
      // (him where the clip's line has him: the car turned and moved so that point is his feet, his facing ahead)
      const A = anchors(kind, seat, { dims: M.dims });
      const q = s.person ? personAt(A, s.person.w, s.person.up, s.person.turn) : { p: A.stand, h: A.side * (-Math.PI / 2) };
      const psi = -Math.atan2(Math.cos(q.h), Math.sin(q.h));
      inner.rotation.y = psi;
      const c0 = Math.cos(psi), s0 = Math.sin(psi);
      inner.position.set(-(q.p[0] * c0 + q.p[2] * s0), 0, -(-q.p[0] * s0 + q.p[2] * c0));
    },
    dispose: () => M.dispose(),
  };
}

export function clipObjectPreview(scene, o = {}) {
  const holder = new THREE.Group();
  holder.name = 'clipObject';
  holder.visible = false;
  scene.add(holder);
  const made = new Map();
  let shown = null;
  // (the scene's own vehicle: the Rig's car, suv or van, WP-DOORS2)
  const vehicleKind = () => {
    const k = o.vehicle?.();
    return (CLIP_OBJECT_RULES.vehicles ?? ['car']).includes(k) ? k : 'car';
  };
  const objectFor = (type) => {
    const key = type === 'car' ? `car:${vehicleKind()}` : type;
    if (made.has(key)) return made.get(key);
    const O = type === 'curtain' ? makeLibraryCurtain(o.curtainUrl) : type === 'door' || type === 'doorSliding' || type === 'doorDouble' ? makeDoor(type) : type === 'car' ? makeCar(vehicleKind()) : null;
    if (O) holder.add(O.group);
    made.set(key, O);
    return O;
  };
  return {
    get shown() {
      return shown;
    },
    update(e) {
      const f = e?.fig;
      const name = String(f?.shown ?? '').replace(/_[uks]$/, '');
      const C = e && !e.d?.dead ? clipObjectOf(name) : null;
      if (!C) {
        holder.visible = false;
        shown = null;
        return;
      }
      const a = f.current;
      const t = a?.time ?? 0;
      const len = a?.getClip?.().duration || 1;
      const S = clipObjectState(name, t);
      const O = objectFor(S.type);
      if (!O) {
        holder.visible = false;
        return;
      }
      for (const [, o] of made) if (o) o.group.visible = o === O;
      holder.visible = true;
      shown = name;
      // (in his frame: where he stands, his facing; x his left, z ahead)
      holder.position.set(e.d.p[0], e.d.p[1] ?? 0, e.d.p[2]);
      holder.rotation.set(0, e.d.yaw ?? 0, 0);
      const ob = C.object ?? {};
      const at = pivotFor(name);
      const [tx, tz] = S.travel;
      O.group.position.set(at[0] - tx, at[1] ?? 0, at[2] - tz);
      O.group.rotation.y = Math.abs((ob.turn ?? 0) % 360) === 180 ? Math.PI : 0;
      if (S.type === 'car') O.group.position.set(0, 0, 0);
      O.pose(S, C, t / len, name);
    },
    dispose() {
      for (const [, o] of made) o?.dispose();
      made.clear();
      scene.remove(holder);
    },
  };
}
