import * as THREE from 'three';
import { cullDynamic } from './culling.js';
import { groundAt } from '../ai/dragon.js';
import { mat } from './materials.js';
import { fileShape, loadFileShapes, drawsShapesFrom } from './fileShapes.js';
import { HELI_WEAPONS } from './heliMesh.js';
import { DartRenderer } from './darts.js';

/**
 * What flies that is a library object already (WP-L: one object for one kind of thing): a rocket is the helicopter's
 * missile (vehicles/air/heli-weapons Missile, along +z here), a catapult's bolt the siege engine's
 * (vehicles/siege/catapult-bolt: its shaft, iron head and tow). Arrows and spears (a thin box at their length),
 * grenades (sized by the voxel), the tripwires' charges and wires (stretched to the doorway) stay stand-ins in code.
 */
export const BOLT_FILE = 'vehicles/siege/catapult-bolt';
const BOLT_PIECES = [['Shaft', () => mat('wood', { color: 0x6b4a2b, rough: 0.8, maps: false })], ['Head', () => mat('iron', { color: 0x2a2826, rough: 0.5, metal: 0.8 })], ['Tow', () => mat('canvas', { color: 0x8a6e44, rough: 0.9 })]];
drawsShapesFrom(HELI_WEAPONS, BOLT_FILE);

/**
 * Markers for fire starts and pending sources (a pipe that will burst):
 * a bobbing cone pointing at the spot, a ring around it and a text label.
 * Also draws thrown grenades, and the squads' tripwires at doors (ai/retreat.js, world.traps):
 * the charge on the jamb and the thin wire across the doorway at ankle height.
 */
export class MarkerRenderer {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.renderOrder = 5;
    scene.add(this.group);
    this.visible = true;
    this.items = [];
    const g = new THREE.SphereGeometry(1, 12, 8);
    this.grenades = new THREE.InstancedMesh(g, mat('paint', { color: 0x3d4a2a, rough: 0.6, metal: 0.3, wear: 0.3 }), 32);
    this.grenades.count = 0;
    cullDynamic(this.grenades);
    scene.add(this.grenades);
    // a blowpipe's darts, in flight and stuck: the library's dart (render/darts.js, FEAT-240)
    this.darts = new DartRenderer(scene);
    // arrows (shaft + fletching as one thin box) and rockets
    const ag = new THREE.BoxGeometry(0.02, 0.02, 0.8);
    this.arrows = new THREE.InstancedMesh(ag, mat('wood', { color: 0x6b4a2b, rough: 0.8, maps: false }), 64);
    this.arrows.count = 0;
    cullDynamic(this.arrows);
    scene.add(this.arrows);
    // (the file's missile turned along +z: its own copy, made once the file is in)
    const missile = () => fileShape(HELI_WEAPONS, 'Missile')?.clone().rotateX(Math.PI / 2) ?? null;
    this.rockets = new THREE.InstancedMesh(missile() ?? new THREE.BufferGeometry(), mat('paint', { color: 0xd8d8d0, rough: 0.4, metal: 0.3, wear: 0.2 }), 32);
    this.rockets.count = 0;
    cullDynamic(this.rockets);
    scene.add(this.rockets);
    // a catapult's bolts: the file's pieces (shared), one instanced mesh each
    this.bolts = BOLT_PIECES.map(([piece, look]) => {
      const m = new THREE.InstancedMesh(fileShape(BOLT_FILE, piece) ?? new THREE.BufferGeometry(), look(), 16);
      m.count = 0;
      cullDynamic(m);
      scene.add(m);
      return m;
    });
    if (!this.rockets.geometry.attributes.position || !this.bolts[0].geometry.attributes.position)
      loadFileShapes(HELI_WEAPONS, BOLT_FILE).then(() => {
        if (!this.rockets.geometry.attributes.position) this.rockets.geometry = missile() ?? this.rockets.geometry;
        BOLT_PIECES.forEach(([piece], k) => (this.bolts[k].geometry = fileShape(BOLT_FILE, piece) ?? this.bolts[k].geometry));
      });
    // tripwires: the charge (a small olive block) and the wire (a hair-thin box, stretched along it)
    this.charges = new THREE.InstancedMesh(new THREE.BoxGeometry(0.09, 0.14, 0.06), mat('plasticMatte', { color: 0x4a5236, rough: 0.7 }), 16);
    this.charges.count = 0;
    cullDynamic(this.charges);
    scene.add(this.charges);
    this.wires = new THREE.InstancedMesh(new THREE.BoxGeometry(0.004, 0.004, 1), mat('steel', { color: 0x9a9a92, rough: 0.3, maps: false }), 16);
    this.wires.count = 0;
    cullDynamic(this.wires);
    scene.add(this.wires);
    this.q = new THREE.Quaternion();
    this.fwd = new THREE.Vector3(0, 0, 1);
    this.dv = new THREE.Vector3();
    this.pv = new THREE.Vector3();
    this.sv = new THREE.Vector3(1, 1, 1);
    this.m = new THREE.Matrix4();
  }

  label(text, color) {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 96;
    const ctx = c.getContext('2d');
    ctx.font = 'bold 44px system-ui, sans-serif';
    const w = Math.min(500, ctx.measureText(text).width + 40);
    ctx.fillStyle = 'rgba(20,20,24,0.75)';
    ctx.fillRect((512 - w) / 2, 10, w, 76);
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 256, 50);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
    sp.renderOrder = 6;
    return sp;
  }

  setMarkers(markers, world) {
    for (const it of this.items) {
      this.group.remove(it.obj);
      it.obj.traverse((o) => {
        o.geometry?.dispose();
        o.material?.map?.dispose();
        o.material?.dispose();
      });
    }
    this.items = [];
    const s = Math.max(0.15, Math.min(1.2, Math.hypot(...world.size) * 0.025));
    this.scale = s;
    for (const mk of markers) {
      const color = mk.kind === 'start' ? '#ff6a2a' : mk.kind === 'walk' ? '#3ad27a' : mk.kind === 'deploy' ? '#4da3ff' : '#ffd23a'; // (deploy: the deploy point, FEAT-380)
      const obj = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.9 });
      const cone = new THREE.Mesh(new THREE.ConeGeometry(s * 0.25, s * 0.6, 16), mat);
      cone.rotation.x = Math.PI; // pointing down
      cone.renderOrder = 6;
      const ring = new THREE.Mesh(new THREE.RingGeometry(s * 0.3, s * 0.38, 32), mat.clone());
      ring.rotation.x = -Math.PI / 2;
      ring.renderOrder = 6;
      const lbl = this.label(mk.label, color);
      lbl.scale.set(s * 3, s * 0.56, 1);
      obj.add(cone, ring, lbl);
      if (mk.kind === 'walk' || mk.kind === 'deploy') {
        // an arrow on the floor: the way you will be facing
        const arrow = new THREE.Mesh(new THREE.ConeGeometry(s * 0.18, s * 0.6, 3), mat.clone());
        arrow.rotation.set(0, 0, -Math.PI / 2); // along +x
        const holder = new THREE.Group();
        holder.add(arrow);
        arrow.position.set(s * 0.6, 0.02, 0);
        holder.rotation.y = -(mk.yaw ?? 0);
        holder.renderOrder = 6;
        arrow.renderOrder = 6;
        obj.add(holder);
      }
      obj.position.set(...mk.p);
      this.group.add(obj);
      this.items.push({ obj, cone, ring, lbl, mk });
    }
    // enemies' patrol areas / rounds: an outline on the floor
    const seen = new Set();
    for (const e of world.enemies ?? []) {
      const a = e.area;
      if (!a) continue;
      const key = JSON.stringify(a.corners);
      if (seen.has(key)) continue;
      seen.add(key);
      const pts = a.corners.map((c) => new THREE.Vector3(c[0], c[1] + 0.05, c[2]));
      const line = new THREE.LineLoop(
        new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineDashedMaterial({ color: a.mode === 'route' ? '#ff4040' : '#ff8080', dashSize: s * 0.6, gapSize: s * 0.4, depthTest: false, transparent: true }),
      );
      line.computeLineDistances();
      line.renderOrder = 6;
      const lbl = this.label(a.mode === 'route' ? 'Guard round' : 'Patrol area', '#ff6060');
      lbl.scale.set(s * 3, s * 0.56, 1);
      lbl.position.set(pts[0].x, pts[0].y + s, pts[0].z);
      const obj = new THREE.Group();
      obj.add(line, lbl);
      this.group.add(obj);
      this.items.push({ obj, cone: null, ring: null, lbl, mk: { kind: 'area', p: [0, 0, 0] } });
    }
    // a dragon's route: a line over the ground through its waypoints, each with what it does there
    for (const d of world.dragons ?? []) {
      const R = d.routePts;
      if (!R) continue;
      const obj = new THREE.Group();
      const at = (p) => new THREE.Vector3(p[0], groundAt(world, p[0], p[2]).y + 0.15, p[2]);
      const pts = [];
      R.forEach((wp, i) => {
        const a = at(wp.p);
        const b = at(R[(i + 1) % R.length].p);
        for (let t = 0; t < 1; t += 0.05) {
          const q = new THREE.Vector3().lerpVectors(a, b, t);
          q.y = groundAt(world, q.x, q.z).y + 0.15;
          pts.push(q);
        }
        const lbl = this.label(`Dragon ${i + 1}${wp.acts.size ? ': ' + [...wp.acts].join(', ') : ''}`, '#d8a040');
        lbl.scale.set(s * 3.4, s * 0.56, 1);
        lbl.position.set(a.x, a.y + s * 1.2, a.z);
        obj.add(lbl);
      });
      pts.push(pts[0].clone());
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineDashedMaterial({ color: '#e0a030', dashSize: s * 0.8, gapSize: s * 0.4, depthTest: false, transparent: true }));
      line.computeLineDistances();
      line.renderOrder = 6;
      obj.add(line);
      this.group.add(obj);
      this.items.push({ obj, cone: null, ring: null, lbl: null, mk: { kind: 'area', p: [0, 0, 0] } });
    }
  }

  update(time, world) {
    this.group.visible = this.visible;
    const s = this.scale ?? 0.5;
    for (const it of this.items) {
      const started = it.mk.heater?.started;
      it.obj.visible = !(it.mk.kind === 'pending' && started);
      if (!it.cone) continue; // patrol outline
      it.cone.position.y = s * (0.7 + 0.15 * Math.sin(time * 3));
      it.lbl.position.y = s * 1.35;
      const k = 1 + 0.15 * Math.sin(time * 4);
      it.ring.scale.set(k, k, k);
    }
    const list = world?.projectiles ?? [];
    const r = Math.max(0.04, (world?.h ?? 0.1) * 0.5);
    let ng = 0;
    let na = 0;
    let nr = 0;
    let nb = 0;
    for (const g of list) {
      const type = g.type ?? 'grenade';
      if (type === 'grenade' && ng < 32) {
        this.m.makeScale(r, r * 1.3, r);
        this.m.setPosition(...g.p);
        this.grenades.setMatrixAt(ng++, this.m);
        continue;
      }
      const d = g.resting ? g.dir ?? [0, 0, 1] : g.v;
      this.dv.set(d[0], d[1], d[2]).normalize();
      this.q.setFromUnitVectors(this.fwd, this.dv);
      if (type === 'arrow' && g.bolt && nb < 16) {
        // a catapult's bolt: the file's, its head a little in what it hit
        this.pv.set(g.p[0] - this.dv.x * 0.6, g.p[1] - this.dv.y * 0.6, g.p[2] - this.dv.z * 0.6);
        this.m.compose(this.pv, this.q, this.sv);
        for (const b of this.bolts) b.setMatrixAt(nb, this.m);
        nb++;
        if (g.burnLeft > 0 && this.flames) for (let k = 0; k < 4; k++) this.flames.spawn(g.p[0], g.p[1], g.p[2], 0, 0.6, 0, 0.45, 0.25, 0, 0.7);
      } else if (type === 'arrow' && na < 64) {
        // a stuck arrow sits half in what it hit
        // (a catapult's bolt, a spear: longer, thicker; a bolt's burning head a bigger flame)
        const big = g.bolt ? 2.4 : g.spear ? 1.9 : 1;
        this.pv.set(g.p[0] - this.dv.x * 0.3 * big, g.p[1] - this.dv.y * 0.3 * big, g.p[2] - this.dv.z * 0.3 * big);
        this.m.compose(this.pv, this.q, big === 1 ? this.sv : (this._svBig ??= this.sv.clone()).copy(this.sv).multiplyScalar(big));
        this.arrows.setMatrixAt(na++, this.m);
        if (g.burnLeft > 0 && this.flames) for (let k = 0; k < (g.bolt ? 4 : 1); k++) this.flames.spawn(g.p[0], g.p[1], g.p[2], 0, 0.6, 0, g.bolt ? 0.45 : 0.25, g.bolt ? 0.25 : 0.12, 0, 0.7);
      } else if (type === 'rocket' && nr < 32) {
        this.pv.set(...g.p);
        this.m.compose(this.pv, this.q, this.sv);
        this.rockets.setMatrixAt(nr++, this.m);
        if (this.flames && g.age < (g.burn ?? 3))
          for (let k = 0; k < 6; k++) this.flames.spawn(g.p[0] - this.dv.x * 0.8, g.p[1] - this.dv.y * 0.8, g.p[2] - this.dv.z * 0.8, -this.dv.x * 6 + (Math.random() - 0.5), -this.dv.y * 6 + (Math.random() - 0.5), -this.dv.z * 6 + (Math.random() - 0.5), 0.3, 0.35, 0, 1);
      }
    }
    this.grenades.count = ng;
    this.darts.update(world);
    // the wires at the doors, until they go off
    let nc = 0, nw = 0;
    for (const t of world?.traps ?? []) {
      if (t.fired || nc >= 16) continue;
      this.m.makeTranslation(t.charge[0], t.charge[1], t.charge[2]);
      this.charges.setMatrixAt(nc++, this.m);
      if (t.stage !== 'wire') continue;
      this.dv.set(t.b[0] - t.a[0], t.b[1] - t.a[1], t.b[2] - t.a[2]);
      const L = this.dv.length() || 1;
      this.q.setFromUnitVectors(this.fwd, this.dv.normalize());
      this.pv.set((t.a[0] + t.b[0]) / 2, (t.a[1] + t.b[1]) / 2, (t.a[2] + t.b[2]) / 2);
      this.m.compose(this.pv, this.q, new THREE.Vector3(1, 1, L));
      this.wires.setMatrixAt(nw++, this.m);
    }
    this.charges.count = nc;
    this.wires.count = nw;
    this.charges.instanceMatrix.needsUpdate = true;
    this.wires.instanceMatrix.needsUpdate = true;
    this.arrows.count = na;
    this.rockets.count = nr;
    this.grenades.instanceMatrix.needsUpdate = true;
    this.arrows.instanceMatrix.needsUpdate = true;
    this.rockets.instanceMatrix.needsUpdate = true;
    for (const b of this.bolts) (b.count = nb), (b.instanceMatrix.needsUpdate = true);
  }
}
