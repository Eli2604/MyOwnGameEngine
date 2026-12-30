/**
 * The Rig workbench on the stage (FEAT-173, FEAT-174, FEAT-179): what rig/rigWorkbenchPanel.js
 * sets, drawn and played on whatever is on the Rig's stage, the same way for every kind.
 *
 *   const bench = new RigBench({ scene, camera, renderer });
 *   bench.setTarget({ item, kind, root: () => obj3d, ownZones(on), zoneAt(k) → Vector3,
 *                     hit(k, force) → text, reset(), skeleton() → [[a, b], …], mass, floats })
 *   bench.setView({ object, skeleton, zones, ik, physics, forces, lod })   (rig/rigWorkbench.js normalizeView)
 *   bench.setLodForce(rung | null)                              (FEAT-202: View › LOD previews a rung: the ladder forced)
 *   bench.setZones(zones)                                       (the user's: the ones added are drawn here)
 *   bench.playHit(result, at)                                   (FEAT-174: the zone's effect plays)
 *   bench.hit(result, force, aim?)                              (FEAT-315: aim { dir, blow }: the blow's way and how hard)
 *   bench.setHover(zone | null); bench.aim(at, dir, strength)   (FEAT-315: Test physics on the stage: the zone lit, the arrow)
 *   bench.setEnvironment(env); bench.impulse([x, y, z]); bench.tow(on)
 *   (a flyer, T.flyer: the dragon, the phoenix, the helicopter, rig/flyerEnv.js: moved in its own simulation)
 *   bench.drawForces(frame)                                     (FEAT-201: a force clip's arrows, its test object)
 *   bench.forceObject() · bench.placeForceObject(p) · bench.forceObstacle()   (WP-RIGFIX5: the test object on the stage:
 *                                                               picked, moved and taken away there, solid for the man:
 *                                                               rig/stageObjects.js)
 *   bench.goLimp(on) → its ragdoll's bodies, or null              (FEAT-203: the 🫠 Go limp, from its rig file's ragdoll)
 *   bench.setRagdoll(section)                                    (the ragdoll as the workbench edits it)
 *   bench.setGround({ soil, depth })                            (FEAT-246: View › Ground's soil and depth: rig/groundView.js)
 *   bench.update(dt)                                            (each frame, after the rigs)
 *
 * The view: the object (its meshes hidden or shown), its skeleton (its bones: three's
 * SkeletonHelper; a kind without bones: what its target says its skeleton is, else its parts' tree),
 * its hit zones (the kind's own drawing, which follows its bones and pivots, and the zones the user
 * added, drawn in its frame), its IK handles (the ends of its chains: hands, feet, head, the tips of
 * its parts' tree) and its physics parts (each part's box; with a ragdoll in its rig file, FEAT-203, its bodies
 * and its joints' cones and arcs too, in the rest pose or as it falls limp). The effects of a hit: blood, oil or fuel,
 * fire, smoke as particles at the zone; a part broken off falls; slow staggers it; kill drops it.
 * The environment (FEAT-179): its root moved by physics under its own animation: on land gravity
 * and friction, on the sea Archimedes (sim/buoyancy.js: a hull of its size and mass, the waves of
 * the weather), in the air its lift against gravity, in space neither; the wind of the weather
 * (sim/wind.js gusts) and the custom forces (a hit, a push, a tow) on it. A flyer (the dragon, the phoenix, the
 * helicopter: T.flyer) flies by its own code, so it is moved in its own simulation instead (sim/flightEnv.js): its
 * lift from its rig file's wingbeat or rotor clip against the gravity and the air set here, the wind and its gusts
 * against what its flight answers with, a push, a hit, a tow; its feet's friction on the ground.
 */
import * as THREE from 'three';
import { boxHull, makeBody, placeAt, stepBody, framePose, waveSpectrum } from '../sim/buoyancy.js';
import { gustAt } from '../sim/wind.js';
import { flightAir, newFlightState, stepFlightEnv, sampleLift, flightText, bringHome, jumpedHome } from '../sim/flightEnv.js';
import { FORCES } from '../models/hitZones.js';
import { normalizeEnvironment, normalizeGround, groundWhyNot } from './rigWorkbench.js';
import { maskView } from './viewToggles.js';
import { zoneOverlay } from './zoneOverlay.js';
import { TP } from './testPhysics.js';
import { GroundView } from './groundView.js';
import { PhysicsWorld, VoxelGridCollider } from '../physics/index.js';
import { createRagdoll, ragdollSpec } from '../physics/ragdoll.js';
import { ragdollLines } from './ragdollView.js';
import { rigFileOfItem } from './rigFiles.js';
import { newRigWash, stepRigWash } from './rigWash.js';
import { ViewForces, ViewLod, labelSprite, forceLabel, rungByDistance } from './benchOverlays.js';
import { people, peopleTier, RUNG } from '../render/people.js';
import { faceView } from '../operator/faceAnim.js';

const WEATHER_WIND = { clear: 3, breeze: 6, windy: 11, rain: 7, storm: 18, snow: 5 }; // m/s at wind 1
const FX_COLOURS = { bleed: ['#8a0d0d', false], leak: ['#141210', false], fuel: ['#c9a227', false], fire: ['#ffa040', true], smoke: ['#5d5852', false], break: ['#8d8a83', false] };
// (the wing wash's puffs, rig/rigWash.js: carried by the wash, slowed by the air; a leaf falls back, dust and snow hang; life s, size m, drag 1/s, gravity's share)
const WASH_FX = { dust: { life: 2.4, size: 0.5, drag: 1.2, g: 0, grow: 2.2 }, snow: { life: 1.8, size: 0.4, drag: 1.4, g: 0.05, grow: 1.8 }, leaf: { life: 2.6, size: 0.07, drag: 1.8, g: 0.35, grow: 0 }, spray: { life: 1.2, size: 0.35, drag: 1.6, g: 0.3, grow: 1.5 } };

/** A burst of sprites (blood, oil, fire, smoke, debris): the engine's puffs as the vehicles' (rig/vehicles.js). */
class Burst {
  constructor(parent, n = 160) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
    this.tex = new THREE.CanvasTexture(c);
    this.group = new THREE.Group();
    this.group.name = 'rigBench.fx';
    parent.add(this.group);
    this.list = Array.from({ length: n }, () => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex, transparent: true, depthWrite: false }));
      s.visible = false;
      s.userData = { v: new THREE.Vector3(), life: 0, t: 0 };
      this.group.add(s);
      return s;
    });
    this.next = 0;
  }
  /** A wash puff (rig/rigWash.js): at p, carried at v (m/s), its colour. */
  emitWash(p, v, kind, k = 1, color = null) {
    const W = WASH_FX[kind] ?? WASH_FX.dust;
    const s = this.list[this.next];
    this.next = (this.next + 1) % this.list.length;
    s.position.copy(p);
    s.userData.v.copy(v);
    Object.assign(s.userData, { t: 0, life: W.life, kind: 'wash', size: W.size * k, fall: false, drag: W.drag, g: W.g, grow: W.grow });
    s.material.color.set(color ?? FX_COLOURS.smoke[0]);
    s.material.blending = THREE.NormalBlending;
    s.visible = true;
  }
  emit(p, kind, k = 1) {
    const [col, add] = FX_COLOURS[kind] ?? FX_COLOURS.smoke;
    const s = this.list[this.next];
    this.next = (this.next + 1) % this.list.length;
    const r = () => Math.random() - 0.5;
    s.position.copy(p).add(new THREE.Vector3(r() * 0.15 * k, r() * 0.15 * k, r() * 0.15 * k));
    const up = kind === 'fire' ? 1.8 : kind === 'smoke' ? 0.9 : 1.2;
    s.userData.v.set(r() * 2.2, up + Math.random(), r() * 2.2);
    Object.assign(s.userData, { t: 0, life: kind === 'fire' ? 0.8 : kind === 'smoke' ? 2.6 : 1.4, kind, size: (kind === 'smoke' ? 0.35 : kind === 'fire' ? 0.3 : 0.12) * k, fall: kind === 'bleed' || kind === 'leak' || kind === 'fuel' || kind === 'break' });
    s.material.color.set(col);
    s.material.blending = add ? THREE.AdditiveBlending : THREE.NormalBlending;
    s.visible = true;
  }
  update(dt) {
    for (const s of this.list) {
      if (!s.visible) continue;
      const u = s.userData;
      u.t += dt;
      if (u.t >= u.life) {
        s.visible = false;
        continue;
      }
      if (u.fall) u.v.y -= 9.81 * dt;
      if (u.kind === 'wash') {
        u.v.multiplyScalar(Math.exp(-u.drag * dt));
        u.v.y -= 9.81 * u.g * dt;
      }
      s.position.addScaledVector(u.v, dt);
      if (s.position.y < 0.01) {
        s.position.y = 0.01;
        u.v.set(0, 0, 0);
      }
      const k = u.t / u.life;
      s.scale.setScalar(u.size * (u.kind === 'smoke' ? 0.6 + 2 * k : u.kind === 'wash' ? (u.grow ? 0.6 + u.grow * k : 1) : 1 - 0.4 * k));
      s.material.opacity = (u.kind === 'fire' ? 0.95 : u.kind === 'wash' ? 0.55 : 0.85) * (1 - k);
    }
  }
  clear() {
    for (const s of this.list) s.visible = false;
  }
}

const LINE = (color, opacity = 0.95) => new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthTest: false });

export class RigBench {
  constructor({ scene, camera, renderer }) {
    Object.assign(this, { scene, camera, renderer });
    this.T = null;
    this.view = { object: true, skeleton: false, zones: false, ik: false, physics: false };
    this.zones = [];
    this.layer = new THREE.Group();
    this.layer.name = 'rigBench';
    this.layer.renderOrder = 20;
    scene.add(this.layer);
    this.fx = new Burst(scene);
    this.mat = { skel: LINE('#7fe0ff'), zone: LINE('#ff66cc'), pick: LINE('#ffffff'), phys: LINE('#9cff7a', 0.7), rag: LINE('#ffb347'), cone: LINE('#ff5f5f', 0.8), ik: new THREE.PointsMaterial({ color: '#ffd24a', size: 9, sizeAttenuation: false, depthTest: false, transparent: true }) };
    this.hidden = new Set();
    this.env = normalizeEnvironment({});
    this.body = null; // (the environment's state: offset, velocity, a floating hull)
    this.wrap = null;
    this.fires = [];
    this.broken = [];
    this.pick = null;
    this.stagger = 0;
  }

  /* ---------------- what is on the stage ---------------- */
  setTarget(T) {
    if (T && this.T && T.item === this.T.item && T.kind === this.T.kind) {
      this.T = T;
      return;
    }
    this.goLimp(false);
    this.ragEdit = null;
    this.setHover(null);
    this.aim(null);
    this.unwrap();
    this.showObject(true);
    this.restoreBroken();
    this.drawForces(null);
    if (this.lodOn) this.endLod();
    // (another thing on the stage: a fresh bed under it)
    if (this.gv) this.gv.set(this.groundSet ?? {});
    this.fires = [];
    this.fx.clear();
    this.T = T;
    this.body = null;
    this.clearLayer();
    this.zoneLines = null;
  }
  root() {
    const r = this.T?.root?.();
    return r?.isObject3D ? r : null;
  }

  /* ---------------- the view (FEAT-173) ---------------- */
  setView(v) {
    // (the item's choice kept; the top bar's View › Overlays switched off taken out of it: FEAT-255, rig/viewToggles.js)
    this.viewWanted = { ...(this.viewWanted ?? this.view), ...v };
    this.view = maskView(this.viewWanted, this.overlays ?? {});
    this.T?.ownZones?.(!!this.view.zones);
    this.showObject(!!this.view.object);
    this.clearLayer();
  }
  /** The top bar's View › Overlays (FEAT-255: boxes, IK handles, bones off over the item's own view; WP-RIGCLOSE: zones false, its extra zones' meshes too). */
  setOverlays(o) {
    this.overlays = { ...o };
    this.setView({});
  }
  setZones(zones) {
    this.zones = Array.isArray(zones) ? zones : [];
    this.zoneLines = null;
    this.clearLayer();
  }
  clearLayer() {
    this.extra?.dispose();
    for (const c of [...this.layer.children]) {
      this.layer.remove(c);
      c.geometry?.dispose?.();
      c.dispose?.();
    }
    this.skel = this.ikPts = this.phys = this.extra = this.ragBodies = this.ragJoints = null;
    this.vForces?.dispose();
    this.vLod?.dispose();
    this.vForces = this.vLod = null;
  }
  /** The object's own meshes hidden (only its skeleton, zones…) or shown again. */
  showObject(on) {
    if (on) {
      for (const o of this.hidden) o.visible = true;
      this.hidden.clear();
      return;
    }
    const r = this.root();
    r?.traverse((o) => {
      if ((o.isMesh || o.isSkinnedMesh || o.isPoints || o.isSprite) && o.visible && !o.name.startsWith('rigBench')) {
        o.visible = false;
        this.hidden.add(o);
      }
    });
  }
  /** Its skeleton as segments in the world: its bones, what its target says, or its parts' tree. */
  segments(r) {
    const out = [];
    const bones = [];
    r.traverse((o) => o.isBone && bones.push(o));
    const a = new THREE.Vector3(), b = new THREE.Vector3();
    if (bones.length) {
      for (const o of bones) if (o.parent?.isBone) out.push([o.parent.getWorldPosition(a).clone(), o.getWorldPosition(b).clone()]);
      return { segs: out, ends: bones.filter((o) => !o.children.some((c) => c.isBone) || /hand|foot|head|paw|wrist|ankle|tip/i.test(o.name)).map((o) => o.getWorldPosition(new THREE.Vector3())) };
    }
    const own = this.T?.skeleton?.();
    if (own?.length) return { segs: own.map(([p, q]) => [new THREE.Vector3(...p), new THREE.Vector3(...q)]), ends: own.filter((s, i) => !own.some((t, j) => j !== i && t[0][0] === s[1][0] && t[0][1] === s[1][1] && t[0][2] === s[1][2])).map((s) => new THREE.Vector3(...s[1])) };
    // (no bones: the tree of its named parts, each from its parent's place to its own)
    const ends = [];
    const walk = (o, from, depth) => {
      if (depth > 6) return;
      for (const c of o.children) {
        if (c.name?.startsWith('rigBench') || !(c.isGroup || c.isObject3D) || c.isLight || c.isCamera) continue;
        const named = c.name && !c.isMesh;
        const p = named ? c.getWorldPosition(new THREE.Vector3()) : from;
        if (named) {
          out.push([from.clone(), p.clone()]);
          if (!c.children.some((q) => q.name && !q.isMesh)) ends.push(p.clone());
        }
        walk(c, p, depth + 1);
      }
    };
    walk(r, r.getWorldPosition(new THREE.Vector3()), 0);
    return { segs: out.slice(0, 400), ends: ends.slice(0, 80) };
  }
  drawView(full = true) {
    const r = this.root();
    if (!r) return;
    r.updateMatrixWorld(true);
    const want = this.view.skeleton || this.view.ik;
    const S = want ? this.segments(r) : null;
    if (this.view.skeleton && S) {
      const pos = new Float32Array(S.segs.length * 6);
      S.segs.forEach(([p, q], i) => pos.set([p.x, p.y, p.z, q.x, q.y, q.z], i * 6));
      if (!this.skel) {
        this.skel = new THREE.LineSegments(new THREE.BufferGeometry(), this.mat.skel);
        this.skel.name = 'rigBench.skeleton';
        this.skel.renderOrder = 30;
        this.skel.frustumCulled = false;
        this.layer.add(this.skel);
      }
      this.skel.geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      this.skel.userData.n = S.segs.length;
    } else if (this.skel) this.skel.visible = false;
    if (this.view.ik && S) {
      const pos = new Float32Array(S.ends.length * 3);
      S.ends.forEach((p, i) => pos.set([p.x, p.y, p.z], i * 3));
      if (!this.ikPts) {
        this.ikPts = new THREE.Points(new THREE.BufferGeometry(), this.mat.ik);
        this.ikPts.name = 'rigBench.ik';
        this.ikPts.renderOrder = 31;
        this.ikPts.frustumCulled = false;
        this.layer.add(this.ikPts);
      }
      this.ikPts.geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      this.ikPts.userData.n = S.ends.length;
    } else if (this.ikPts) this.ikPts.visible = false;
    if (this.view.physics && (full || !this.phys)) {
      // its physics parts: each part's box (the largest 60), as the collision sees it
      const boxes = [];
      r.traverse((o) => {
        if (!(o.isMesh || o.isSkinnedMesh) || o.name.startsWith('rigBench')) return;
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        const B = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld);
        if (Number.isFinite(B.min.x)) boxes.push(B);
      });
      boxes.sort((a, b) => b.getSize(new THREE.Vector3()).lengthSq() - a.getSize(new THREE.Vector3()).lengthSq());
      const B = boxes.slice(0, 60);
      const pos = new Float32Array(B.length * 72);
      B.forEach((b, i) => pos.set(boxEdges(b.min, b.max), i * 72));
      if (!this.phys) {
        this.phys = new THREE.LineSegments(new THREE.BufferGeometry(), this.mat.phys);
        this.phys.name = 'rigBench.physics';
        this.phys.frustumCulled = false;
        this.layer.add(this.phys);
      }
      this.phys.geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      this.phys.userData.n = B.length;
    } else if (this.phys) this.phys.visible = false;
    for (const o of [this.skel, this.ikPts, this.phys]) if (o) o.visible = o === this.skel ? !!this.view.skeleton : o === this.ikPts ? !!this.view.ik : !!this.view.physics;
    this.drawRagdoll(full);
    // the zones the kind's own drawing does not know (a tank's, a rigged object's, one the user added), in its frame:
    // one see-through mesh per zone over the body (FEAT-317, rig/zoneOverlay.js)
    // (WP-RIGCLOSE: not in a close-up that hides the outlines: overlays.zones false, rig/stage.js overlaysNow)
    const extras = this.view.zones && this.overlays?.zones !== false ? this.zones.filter((z) => this.T?.isExtra?.(z.id) ?? true) : [];
    if (extras.length) {
      if (!this.extra) {
        this.extra = zoneOverlay();
        this.extraOf = null;
        this.layer.add(this.extra.group);
      }
      const key = extras.map((z) => `${z.id}:${z.shape}:${z.center}:${z.size}:${z.effect}`).join('|');
      if (this.extraOf !== key) (this.extra.set(extras), (this.extraOf = key));
      this.extra.place(this.T?.frame?.() ?? r, this.T?.frameScale ?? 1);
      this.extra.light(this.zoneLit ?? null);
      this.extra.group.visible = true;
      this.extra.group.userData.n = extras.length;
    } else if (this.extra) this.extra.group.visible = false;
    // (FEAT-202: the forces on it with their magnitudes and pressures; its bones, digits and muscles by their lod)
    if (this.view.forces) this.drawViewForces(full);
    else this.vForces?.hide();
    if (this.view.lod) this.drawViewLod();
    else if (this.lodOn) this.endLod();
  }
  /**
   * View › Forces (FEAT-202): what the target says acts on it now (T.forcesNow: the human's clip tracks, the ground under
   * each foot, the hands' loads, his loads) or, saying nothing, its weight at its centre; each with its magnitude.
   */
  drawViewForces(full = true) {
    const r = this.root();
    if (!r) return;
    this.vForces ??= new ViewForces(this.layer);
    let list = this.T?.forcesNow?.() ?? (this.T?.flyer ? this.flightForces() : null);
    if (!list) {
      if (full || !this.centre) this.centre = new THREE.Box3().setFromObject(r).getCenter(new THREE.Vector3());
      list = [{ kind: 'weight', label: 'its weight', at: this.centre, dir: new THREE.Vector3(0, -1, 0), F: (this.T?.mass ?? 100) * 9.81, pressure: 0 }];
    }
    this.vForces.draw(list, this.T?.frameScale ?? 1);
  }
  /**
   * View › LOD (FEAT-202): the target's rig (T.lodInfo: { rig, boneAt, parentOf, head, rung, tier, caps }, else its rig
   * file's tables with its bones by name) coloured by each item's lod; the rung now by this camera's distance (the ladder
   * reads it while the view is on: people.js, faceAnim.js faceView) or the one forced (setLodForce).
   */
  drawViewLod() {
    const info = this.T?.lodInfo?.() ?? this.lodOfFile();
    if (!info?.rig) return this.vLod?.hide();
    this.vLod ??= new ViewLod(this.layer);
    if (!this.lodOn) (this.lodOn = true), (this.faceWas = { ...faceView });
    // (the ladder by this camera while the view is on)
    const c = this.camera.getWorldPosition(new THREE.Vector3());
    Object.assign(faceView, { x: c.x, y: c.y, z: c.z, near: peopleTier().close, zoom: 1, on: true });
    const d = info.head ? c.distanceTo(info.head) / (info.scale ?? 1) : null;
    const rung = this.lodForce ?? info.rung ?? (d != null ? rungByDistance(d, info.tier ?? peopleTier()) : RUNG.CLOSE);
    this.lodStats = this.vLod.draw({ ...info, rung, forced: this.lodForce != null, d });
  }
  /** Its rig file's detail tables, its bones found by name under it (a creature's, a machine's). */
  lodOfFile() {
    const r = this.root();
    const F = rigFileOfItem(this.T?.item);
    if (!r || !F?.rig || !(F.rig.bones || F.rig.digits || F.rig.muscles)) return null;
    const by = new Map();
    r.traverse((o) => o.name && by.set(o.name, o));
    // (a bone its meshes do not name, a digit's joint: at its file's place, m in the object's frame: WP-DIGITS, scripts/kindDigits.mjs)
    const fileAt = (n, o) => {
      const at = o?.joint?.at ?? F.rig.bones?.[n]?.at;
      return Array.isArray(at) ? r.localToWorld(new THREE.Vector3(at[0], at[1], at[2])) : null;
    };
    return { rig: F.rig, boneAt: (n, o) => (by.get(n) ? by.get(n).getWorldPosition(new THREE.Vector3()) : fileAt(n, o)), parentOf: (n) => by.get(n)?.parent?.name || null, head: new THREE.Box3().setFromObject(r).getCenter(new THREE.Vector3()) };
  }
  /** A rung forced for the preview (0 close … 3 crowd) or null (by the camera's distance): every figure's ladder. */
  setLodForce(rung) {
    this.lodForce = rung == null || rung === '' ? null : Math.max(0, Math.min(3, +rung));
    people.force = this.lodForce;
    const fig = this.T?.fig?.();
    if (fig) {
      // (forced: his meshes held at the rung's, the figure and crowd rungs his low ones; let go: his own way back)
      if (this.lodForce != null) {
        if (!this.detailWas || this.detailWas.fig !== fig) this.detailWas = { fig, auto: fig.autoDetail, detail: fig.detail };
        fig.autoDetail = false;
        fig.setDetail?.(this.lodForce < RUNG.FIGURE);
      } else if (this.detailWas?.fig === fig) {
        fig.autoDetail = this.detailWas.auto;
        fig.setDetail?.(this.detailWas.detail);
        this.detailWas = null;
      }
    }
    return this.lodForce;
  }
  endLod() {
    this.lodOn = false;
    this.vLod?.hide();
    if (this.lodForce != null) this.setLodForce(null);
    if (this.faceWas) Object.assign(faceView, this.faceWas), (this.faceWas = null);
  }
  /** What the view draws now: { object, skeleton (segments), ik (handles), physics (boxes), zones (added, drawn) }. */
  drawn() {
    return {
      object: this.view.object,
      skeleton: this.skel?.visible ? this.skel.userData.n : 0,
      ik: this.ikPts?.visible ? this.ikPts.userData.n : 0,
      physics: this.phys?.visible ? this.phys.userData.n : 0,
      zones: this.extra?.group.visible ? this.extra.group.userData.n : 0,
      ragdoll: this.ragBodies?.visible ? this.ragBodies.userData.n : 0,
      cones: this.ragJoints?.visible ? this.ragJoints.userData.n : 0,
      limp: !!this.limp,
      forces: this.vForces?.group.visible ? this.vForces.n : 0,
      lod: this.vLod?.group.visible ? this.lodStats : null,
      hidden: this.hidden.size,
    };
  }

  /* ---------------- the ragdoll (FEAT-203) ---------------- */
  /** Its ragdoll section: as edited here, its target's own, else its rig file's (null: it cannot go limp). */
  ragdollSection() {
    return this.ragEdit ?? this.T?.ragdoll?.() ?? rigFileOfItem(this.T?.item)?.rig?.ragdoll ?? null;
  }
  /** The ragdoll as the workbench edits it (null: its file's again). */
  setRagdoll(section) {
    this.ragEdit = section ?? null;
    this.ragSpec = null;
    if (this.limp) this.goLimp(false);
    this.clearLayer();
  }
  /** Its spec (physics/ragdoll.js ragdollSpec) at its size. */
  ragdoll() {
    const sec = this.ragdollSection();
    if (!sec) return null;
    const k = this.T?.ragdollK?.() ?? 1;
    if (!this.ragSpec || this.ragSpec.section !== sec || this.ragSpec.k !== k) {
      this.ragSpec = ragdollSpec(sec, { k });
      this.ragSpec.section = sec;
    }
    return this.ragSpec;
  }
  /** The frame its rest pose is drawn in (the human's figure, the horse's root: feet at its origin, facing +z). */
  ragFrame() {
    return this.T?.frame?.() ?? this.root();
  }
  /**
   * 🫠 Go limp: its ragdoll (its rig file's) built in a world of its own with the ground under it, from the pose
   * it is in (its target's limpPose, else its rest pose in its frame), nudged over; the bones follow it when its
   * target can take them (limpApply: the human's figure), else its bodies are drawn in its place. Off: it stands
   * up (its target's reset). → { bodies, joints, kg } or null (no ragdoll).
   */
  goLimp(on = true) {
    if (!on) {
      if (!this.limp) return null;
      this.limp.rd.remove();
      this.limp = null;
      this.T?.limpApply?.(null);
      this.showObject(true);
      if (!this.view.object) this.showObject(false);
      this.T?.reset?.();
      this.clearLayer();
      return null;
    }
    this.goLimp(false);
    const spec = this.ragdoll();
    const F = this.ragFrame();
    if (!spec || !F) return null;
    F.updateMatrixWorld(true);
    const ground = this.T?.groundY?.() ?? F.getWorldPosition(new THREE.Vector3()).y;
    const world = new PhysicsWorld({ collider: new VoxelGridCollider({ h: 0.25, nx: 1, ny: 1, nz: 1, solid: () => false, origin: [0, ground, 0] }), substeps: 3 });
    const fq = F.getWorldQuaternion(new THREE.Quaternion());
    const qa = [fq.x, fq.y, fq.z, fq.w];
    const pose = this.T?.limpPose?.(spec) ?? ((bone) => ({ position: F.localToWorld(new THREE.Vector3(...(spec.rest[bone] ?? [0, 0, 0]))).toArray(), quaternion: qa }));
    // (nudged over: towards its left, a little)
    const side = new THREE.Vector3(1, 0, 0).applyQuaternion(fq).multiplyScalar(1.1);
    const rd = createRagdoll(world, spec, { pose, velocity: (bone) => (spec.rest[bone]?.[1] ?? 0) > 0.6 * (spec.k ?? 1) ? side.toArray() : [0, 0, 0] });
    this.limp = { world, rd, t: 0 };
    if (!this.T?.limpApply) this.showObject(false);
    this.clearLayer();
    return { bodies: spec.parts.length, joints: rd.joints.length, kg: Math.round(spec.mass) };
  }
  /** Its ragdoll drawn: its bodies and its joints' cones (View › Physics parts; always while it is limp and not posed). */
  drawRagdoll(full = true) {
    const limp = this.limp;
    const show = this.view.physics || (limp && !this.T?.limpApply);
    const spec = show ? (limp ? limp.rd.spec : this.ragdoll()) : null;
    if (!spec) {
      if (this.ragBodies) this.ragBodies.visible = this.ragJoints.visible = false;
      return;
    }
    if (!limp && !full && this.ragBodies?.visible) return;
    let L, M = null;
    if (limp) L = ragdollLines(spec, limp.rd.bones(), { joints: this.view.physics });
    else if (this.T?.limpPose) {
      // (on the pose it is in now: the bodies as they would be if it went limp this moment)
      const pose = this.T.limpPose(spec);
      L = ragdollLines(spec, new Map(spec.parts.map((p) => [p.bone, pose(p.bone)]).filter(([, f]) => f)));
    } else {
      const F = this.ragFrame();
      if (!F) return;
      F.updateMatrixWorld(true);
      L = ragdollLines(spec);
      M = F.matrixWorld;
    }
    if (!this.ragBodies) {
      this.ragBodies = new THREE.LineSegments(new THREE.BufferGeometry(), this.mat.rag);
      this.ragJoints = new THREE.LineSegments(new THREE.BufferGeometry(), this.mat.cone);
      for (const o of [this.ragBodies, this.ragJoints]) {
        o.name = o === this.ragBodies ? 'rigBench.ragdoll' : 'rigBench.ragdollJoints';
        o.renderOrder = 33;
        o.frustumCulled = false;
        this.layer.add(o);
      }
    }
    for (const [o, arr] of [[this.ragBodies, L.bodies], [this.ragJoints, L.joints]]) {
      o.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(arr), 3));
      o.matrixAutoUpdate = false;
      o.matrix.copy(M ?? new THREE.Matrix4());
      o.matrixWorldNeedsUpdate = true;
      o.visible = arr.length > 0;
      o.userData.n = arr.length / 6;
    }
  }

  /* ---------------- hit it (FEAT-174) ---------------- */
  /** Where zone k is now (the world): the kind's own (it follows its bones), else in its frame. */
  zoneWorld(z) {
    const own = this.T?.zoneAt?.(z.id);
    if (own) return own;
    const r = this.root();
    const frame = this.T?.frame?.() ?? r;
    if (!frame) return new THREE.Vector3();
    frame.updateMatrixWorld(true);
    return new THREE.Vector3(...z.center).multiplyScalar(this.T?.frameScale ?? 1).applyMatrix4(frame.matrixWorld);
  }
  /**
   * A hit: the kind's own hit (its wounds, its parts' damage: what the simulation does to it) and the
   * zone's effect played here with its amount. → the readout's text.
   */
  hit(result, forceKey = 'bullet', aim = null) {
    const z = result.zone;
    const at = this.zoneWorld(z);
    // the blow's way: from the camera's side, or (FEAT-315) along the arrow it was aimed with on the stage
    const dir = aim?.dir ? new THREE.Vector3(...aim.dir).normalize() : at.clone().sub(this.camera.position).setY(0).normalize();
    // (FEAT-273: where and which way it struck, for the mark it leaves: rig/stage.js, sim/hitMarks.js)
    const own = this.T?.hit?.(z.id, forceKey, result, { at: at.clone(), dir: dir.clone(), blow: aim?.blow ?? 1, camera: this.camera }) ?? null;
    this.playHit(result, at);
    // the blow pushes it (its environment's body): the force's momentum along it, × how hard (aim.blow)
    const F = FORCES[forceKey] ?? FORCES.bullet;
    const m = this.T?.mass ?? 100;
    this.impulse(dir.multiplyScalar(Math.min(4 * (aim?.blow ?? 1), (F.damage * 4 * (aim?.blow ?? 1)) / m)).toArray());
    return own;
  }
  /**
   * FEAT-315: the hit zone under the cursor (Test physics) lit on the stage: a see-through mesh of its size at its place
   * (on its bones or parts: zoneWorld), whatever its kind draws of its own; null: none.
   */
  setHover(z) {
    if (!z) {
      if (this.hover) this.hover.group.visible = false;
      this.hoverZone = null;
      return null;
    }
    if (!this.hover) {
      this.hover = zoneOverlay();
      this.hover.group.name = 'rigBench.hover';
      this.scene.add(this.hover.group);
    }
    if (this.hoverZone !== z.id) this.hover.set([{ ...z, center: [0, 0, 0] }]), this.hover.light(z.id), (this.hoverZone = z.id);
    const frame = this.T?.frame?.() ?? this.root();
    this.hover.place(frame, this.T?.frameScale ?? 1);
    this.hover.group.matrix.setPosition(this.zoneWorld(z));
    this.hover.group.visible = true;
    return this.hover.meshes[0] ?? null;
  }
  /**
   * FEAT-315: the arrow of an aim on the stage: into the point at (world), along dir, as long as strength (0..1) of
   * rigLayout.json testPhysics.arrow.length; null: away.
   */
  aim(at, dir = null, strength = 0) {
    if (!at || !dir) {
      if (this.arrow) this.arrow.visible = false;
      return null;
    }
    const A = TP.arrow;
    const len = Math.max(0.05, A.length * Math.max(0.05, strength));
    const d = new THREE.Vector3(...(dir.isVector3 ? dir.toArray() : dir)).normalize();
    const from = (at.isVector3 ? at.clone() : new THREE.Vector3(...at)).addScaledVector(d, -len);
    if (!this.arrow) {
      this.arrow = new THREE.ArrowHelper(d, from, len, A.colour, len * 0.25, len * 0.15);
      this.arrow.name = 'rigBench.aim';
      this.arrow.renderOrder = 40;
      this.arrow.traverse((o) => o.material && ((o.material.depthTest = false), (o.material.transparent = true)));
      this.scene.add(this.arrow);
    }
    this.arrow.position.copy(from);
    this.arrow.setDirection(d);
    this.arrow.setLength(len, len * 0.25, len * 0.15);
    this.arrow.visible = true;
    return { from: from.toArray(), dir: d.toArray(), length: len };
  }
  playHit(r, at) {
    const k = Math.min(3, 0.6 + (r.amount || 1) * 0.25);
    const fx = r.effect === 'leak' ? (r.fluid ?? r.zone.fluid) === 'fuel' ? 'fuel' : 'leak' : r.effect;
    if (fx === 'bleed' || fx === 'leak' || fx === 'fuel' || fx === 'smoke') this.fires.push({ at: at.clone(), kind: fx, left: 1.5 + (r.amount || 1) * 0.5, k, z: r.zone });
    else if (fx === 'fire') this.fires.push({ at: at.clone(), kind: 'fire', left: 3 + (r.amount || 1), k, z: r.zone, smoke: true });
    else if (fx === 'break') {
      for (let i = 0; i < 18; i++) this.fx.emit(at, 'break', k);
      this.breakOff(r.zone);
    } else if (fx === 'slow') this.stagger = 0.8;
    else if (fx === 'kill') this.T?.kill?.();
    // (the round's own puff where it struck)
    for (let i = 0; i < 6; i++) this.fx.emit(at, r.zone.effect === 'bleed' || this.T?.flesh ? 'bleed' : 'smoke', 0.5);
  }
  /** Its linked part (by name, in its object) off: it falls (put back by reset). */
  breakOff(z) {
    const r = this.root();
    const name = z.linkedPart || z.name;
    let part = r?.getObjectByName(name);
    if (!part && r) r.traverse((o) => !part && o !== r && o.name && o.name.toLowerCase().includes(String(name).toLowerCase()) && (part = o));
    if (!part || part === r) return false;
    const wp = part.getWorldPosition(new THREE.Vector3());
    const wq = part.getWorldQuaternion(new THREE.Quaternion());
    const holder = new THREE.Group();
    holder.name = 'rigBench.broken';
    this.scene.add(holder);
    holder.position.copy(wp);
    holder.quaternion.copy(wq);
    const was = { part, parent: part.parent, p: part.position.clone(), q: part.quaternion.clone(), s: part.scale.clone() };
    const ws = part.getWorldScale(new THREE.Vector3());
    holder.add(part);
    part.position.set(0, 0, 0);
    part.quaternion.identity();
    part.scale.copy(ws);
    this.broken.push({ ...was, holder, v: new THREE.Vector3((Math.random() - 0.5) * 2, 2.5, (Math.random() - 0.5) * 2), w: new THREE.Vector3(Math.random() * 3, Math.random() * 3, Math.random() * 3) });
    return true;
  }
  restoreBroken() {
    for (const b of this.broken) {
      b.parent?.add(b.part);
      b.part.position.copy(b.p);
      b.part.quaternion.copy(b.q);
      b.part.scale.copy(b.s);
      this.scene.remove(b.holder);
    }
    this.broken = [];
  }
  /** Whole again: the kind's reset, the broken parts back, the effects out, the body at rest. */
  reset() {
    // (a flyer blown away goes home: the environment's drift undone, the stage's camera brought back with it, WP-B)
    const B = this.body, Y = this.T?.flyer;
    if (B?.fly && Y && !Y.off()) this.flyHome = bringHome(B.p, B.fly.v, (dp) => Y.move(dp)) > 1 || !!this.flyHome;
    // (FEAT-273: limp after the hits: up again, by the kind's reset, which goLimp(false) does)
    if (this.limp) this.goLimp(false);
    else this.T?.reset?.();
    this.restoreBroken();
    this.fires = [];
    this.fx.clear();
    this.stagger = 0;
    this.body = null;
    // (where the blows pushed it: back where it stood now, not at the next step)
    const W = this.wrap?.W;
    if (W) W.position.set(0, 0, 0), W.rotation.set(0, 0, 0);
  }

  /* ---------------- physics and environment (FEAT-179) ---------------- */
  setEnvironment(env) {
    const was = this.env.environment;
    this.env = normalizeEnvironment(env);
    if (was !== this.env.environment) this.body = null;
    this.T?.setEnv?.(this.envOut(0));
  }
  impulse(dv) {
    const B = this.ensureBody();
    if (!B) return;
    if (B.fly) {
      for (let i = 0; i < 3; i++) B.fly.v[i] += dv[i] ?? 0;
      return;
    }
    for (let i = 0; i < 3; i++) B.v[i] += dv[i] ?? 0;
    if (B.hull) {
      B.hull.wr += (dv[2] ?? 0) * 0.4;
      B.hull.vy += (dv[1] ?? 0);
    }
  }
  tow(on) {
    const B = this.ensureBody();
    if (B?.fly) {
      const p = this.T.flyer.pos();
      B.fly.anchor = on && p ? [p[0] + 6, p[1], p[2]] : null;
      return;
    }
    if (B) B.tow = on ? [B.p[0] + 6, B.p[1], B.p[2]] : null;
  }
  /** The wind of the weather now (m/s, blowing to +x, with its gusts). */
  windNow(t = 0) {
    const U = this.env.wind * (WEATHER_WIND[this.env.weather] ?? 3);
    return U * gustAt({ windSpeed: U, windDir: 0, vary: this.env.weather === 'storm' ? 'changeable' : null }, t);
  }
  envOut(t) {
    const U = this.windNow(t);
    return { ...this.env, windSpeed: U, wind: { speed: U, dir: 0 }, waves: this.env.environment === 'sea' ? waveSpectrum({ windSpeed: U, windDir: 0 }) : null, force: this.env.force };
  }
  /** The environment's body of the item: its offset, velocity, and on the sea a hull of its size and mass. */
  ensureBody() {
    if (this.body) return this.body;
    const r = this.root();
    if (!r || this.T?.noEnv) return null;
    const B = { p: [0, 0, 0], v: [0, 0, 0], roll: 0, pitch: 0, t: 0, tow: null };
    if (this.T?.flyer) {
      // (a flyer: its drift in its own simulation, sim/flightEnv.js; its speed the drift's)
      B.fly = newFlightState();
      B.v = B.fly.v;
      this.body = B;
      return B;
    }
    if (this.env.environment === 'sea' && !this.T?.floats) {
      // a hull of its size (its box) and its mass: Archimedes decides how deep it floats, or if it sinks
      const prev = r.parent ? r.parent : null;
      r.updateMatrixWorld(true);
      const bb = new THREE.Box3().setFromObject(r);
      const s = bb.getSize(new THREE.Vector3());
      const L = Math.max(0.2, s.x), Bm = Math.max(0.2, s.z), D = Math.max(0.2, s.y);
      const mass = this.T?.mass ?? 500 * L * Bm * D;
      const body = makeBody({ hull: boxHull({ length: L, beam: Bm, depth: D }), mass, cg: [0, D * 0.4, 0], solid: true, rho: 1025 * Math.max(0.02, this.env.buoyancy), windage: { area: L * D * 0.5, height: D * 0.75 } });
      placeAt(body, 0, 0, 0, 0);
      B.hull = body;
      B.base = [bb.min.x + s.x / 2 - (prev ? 0 : 0), bb.min.y, bb.min.z + s.z / 2];
    }
    this.body = B;
    return B;
  }
  stepEnv(dt) {
    const r = this.root();
    if (!r || dt <= 0 || this.T?.noEnv) return;
    const B = this.ensureBody();
    if (!B) return;
    if (B.fly) return this.stepFlight(B, dt);
    this.wrapRoot(r);
    B.t += dt;
    const E = this.env;
    const out = this.envOut(B.t);
    this.T?.setEnv?.(out);
    const m = Math.max(1, this.T?.mass ?? 100);
    const U = out.windSpeed;
    // wind on its side: ½ ρ Cd A U² over its mass (A ~ its size², a palm's crown more)
    const area = this.T?.windArea ?? Math.max(0.3, Math.cbrt(m / 500) ** 2);
    const windA = (0.5 * 1.2 * 1.0 * area * U * U) / m;
    const a = [E.force[0] + windA, E.force[1], E.force[2]];
    if (B.tow) for (let i = 0; i < 3; i++) a[i] += (B.tow[i] - B.p[i]) * 1.5 - B.v[i] * 1.2;
    if (B.hull) {
      // afloat: Archimedes on its hull (heave, roll, pitch: sim/buoyancy.js), the waves of the weather
      const H = B.hull;
      H.X = B.p[0];
      H.Z = B.p[2];
      stepBody(H, dt, { level: 0, t: B.t, waves: out.waves, wind: out.wind, bottom: -8 });
      const P = framePose(H);
      for (const i of [0, 2]) {
        B.v[i] += (a[i] - E.drag * 4 * B.v[i]) * dt;
        B.p[i] += B.v[i] * dt;
      }
      B.p[1] = P.p[1];
      B.roll = H.roll;
      B.pitch = H.pitch;
      B.sunk = H.sunk;
      B.draft = H.eq?.draft;
    } else if (this.T?.floats) {
      // (it floats by its own hull already, rig/vehicles.js: the wind and the forces go to it, and it drifts)
      for (const i of [0, 2]) {
        B.v[i] += (a[i] * 0.3 - E.drag * 4 * B.v[i]) * dt;
        B.p[i] += B.v[i] * dt;
      }
    } else {
      const g = E.gravity;
      const lift = E.environment === 'air' ? E.buoyancy : E.environment === 'sea' ? E.buoyancy : 0;
      a[1] += -g + g * lift;
      const onGround = B.p[1] <= 0 && E.environment !== 'air' && E.environment !== 'space';
      for (let i = 0; i < 3; i++) {
        let ai = a[i] - E.drag * B.v[i] * (E.environment === 'air' ? 1.5 : 1);
        // on land its friction holds it till what pushes it is more (μ g)
        if (onGround && i !== 1) {
          const mu = 0.6 * g;
          if (Math.abs(B.v[i]) < 0.05 && Math.abs(ai) < mu) {
            B.v[i] = 0;
            continue;
          }
          ai -= Math.sign(B.v[i] || ai) * mu;
        }
        // in the air its flight holds it near where it flies (a soft spring back), the wind and blows move it off
        if (E.environment === 'air') ai += -B.p[i] * 0.4 - B.v[i] * 0.6;
        B.v[i] += ai * dt;
        B.p[i] += B.v[i] * dt;
      }
      if (E.environment !== 'air' && E.environment !== 'space' && B.p[1] < 0) {
        B.p[1] = 0;
        B.v[1] = Math.max(0, -B.v[1] * 0.2);
      }
      // its sway in the wind (a tree, a mast: the gusts)
      B.roll = E.environment === 'space' ? B.roll : -Math.min(0.25, windA * 0.04) * (this.T?.sways ?? 0.3);
    }
    // a slowed one staggers (a few hard shakes)
    let shake = 0;
    if (this.stagger > 0) {
      this.stagger = Math.max(0, this.stagger - dt);
      shake = Math.sin(this.stagger * 40) * 0.06 * this.stagger;
    }
    const W = this.wrap?.W;
    if (W) {
      const base = B.base ?? [0, 0, 0];
      W.position.set(B.p[0] + shake, B.p[1] - (B.hull ? base[1] : 0), B.p[2]);
      W.rotation.set(B.roll ?? 0, 0, (B.pitch ?? 0) + shake * 0.5, 'YXZ');
    }
  }
  /**
   * A flyer's step (FEAT-179): the environment's drift on it (sim/flightEnv.js: its lift by its rig file's clip at
   * its beat's phase against the gravity and the air set here, the wind and its gusts, the custom forces, its own
   * flight answering), moved by it in its own simulation (rig/flyerEnv.js move).
   */
  stepFlight(B, dt) {
    const Y = this.T.flyer;
    B.t += dt;
    if (Y.off()) return;
    const F = Y.spec();
    const p = Y.pos();
    if (!F || !p) return;
    const S = B.fly;
    // (its own revive or a new act put it back at its start: the drift is gone, the camera goes back with it)
    if (jumpedHome(S, p)) {
      this.flyHome = Math.hypot(B.p[0], B.p[1], B.p[2]) > 1 || !!this.flyHome;
      B.p[0] = B.p[1] = B.p[2] = 0;
    }
    S.p = p;
    S.ground = Y.ground(p[0], p[2]);
    S.airborne = Y.airborne();
    S.phase = Y.phase();
    S.beat = Y.beat();
    S.power = Y.power();
    const air = flightAir(this.env);
    const out = this.envOut(B.t);
    this.T?.setEnv?.(out);
    const E = (this._flyE ??= { wind: [0, 0, 0] });
    E.gravity = this.env.gravity;
    E.rho = air.rho;
    E.lift = air.lift;
    E.wind[0] = out.windSpeed * air.rho;
    E.force = this.env.force;
    E.drag = this.env.drag;
    stepFlightEnv(F, S, E, dt);
    Y.move(S.dp);
    for (let i = 0; i < 3; i++) B.p[i] += S.dp[i];
    const q = Y.pos();
    S.last = q ? [q[0], q[1], q[2]] : null;
    B.spec = F;
  }
  /** A flyer's forces now (View › Forces): each wing's or its rotor's lift (its rig file's clip at its phase), the wind on it, its weight. */
  flightForces() {
    const B = this.body, Y = this.T?.flyer;
    const F = B?.spec, S = B?.fly;
    const r = this.root();
    if (!F || !S || !r || Y.off()) return null;
    const list = [];
    const g = this.env.gravity;
    const p = Y.pos();
    const at = (q) => r.localToWorld(new THREE.Vector3(q[0], q[1], q[2]));
    const body = this.T.zoneAt?.(this.T.bodyZone ?? 'chest') ?? at(p);
    if (S.airborne) {
      // (the clip's tracks at its phase, × the weight it holds over the clip's mean)
      const scale = ((S.out.lift > 0 ? Math.min(g, S.out.most * 9.81) : 0) * F.mass) / F.mean;
      const n = sampleLift(F, S.phase ?? 0, scale);
      for (let i = 0; i < n; i++) {
        const s = F.R.samples[i];
        list.push({ kind: 'lift', label: `lift on ${s.contact?.id ?? 'it'}`, at: (s.contact?.zone && this.T.zoneAt?.(s.contact.zone)) || body.clone(), dir: new THREE.Vector3(0, 1, 0), F: Math.max(0, s.F), pressure: s.pressure });
      }
    }
    if (S.out.wind > 0.1) list.push({ kind: 'push', label: 'the wind', at: body.clone().add(new THREE.Vector3(-0.5, 0.3, 0)), dir: new THREE.Vector3(1, 0, 0), F: 0.5 * 1.225 * F.area * S.out.wind * S.out.wind, pressure: 0.5 * 1.225 * S.out.wind * S.out.wind });
    list.push({ kind: 'weight', label: 'its weight', at: body.clone(), dir: new THREE.Vector3(0, -1, 0), F: F.mass * g, pressure: 0 });
    return list;
  }
  /** Its root put in a group the environment moves (its own animation goes on inside). */
  wrapRoot(r) {
    if (this.wrap?.root === r && r.parent === this.wrap.W) return;
    this.unwrap();
    const parent = r.parent;
    if (!parent) return;
    const W = new THREE.Group();
    W.name = 'rigBench.env';
    parent.add(W);
    W.add(r);
    this.wrap = { root: r, parent, W };
  }
  unwrap() {
    const w = this.wrap;
    if (!w) return;
    if (w.root.parent === w.W) w.parent.add(w.root);
    w.W.parent?.remove(w.W);
    this.wrap = null;
  }
  /** Its state, for the readout. */
  envState() {
    const B = this.body;
    if (!B) return null;
    if (B.fly) return { p: B.p.map((v) => +v.toFixed(3)), v: B.fly.v.map((v) => +v.toFixed(3)), roll: 0, pitch: 0, floats: false, sunk: false, draft: null, wind: +this.windNow(B.t).toFixed(2), flight: flightText(B.fly.out), state: B.fly.out.state };
    // (a boat floats by its own hull: its state is that hull's, rig/vehicles.js)
    const F = this.T?.floats ? this.T.floatState?.() : null;
    if (F) return { p: [B.p[0], F.y, B.p[2]].map((v) => +v.toFixed(3)), v: B.v.map((v) => +v.toFixed(3)), roll: +F.roll.toFixed(3), pitch: +F.pitch.toFixed(3), floats: true, sunk: F.sunk, draft: F.draft, water: +F.water.toFixed(3), wind: +this.windNow(B.t).toFixed(2) };
    return { p: B.p.map((v) => +v.toFixed(3)), v: B.v.map((v) => +v.toFixed(3)), roll: +(B.roll ?? 0).toFixed(3), pitch: +(B.pitch ?? 0).toFixed(3), floats: !!B.hull, sunk: !!B.sunk, draft: B.draft ?? null, wind: +this.windNow(B.t).toFixed(2) };
  }

  /* ---------------- forces from its animation (FEAT-201) ---------------- */
  /** Where a contact is now: its hit zone, its bone (by name in its object), else in front of its chest; its offset on. */
  contactWorld(a, out = new THREE.Vector3()) {
    const r = this.root();
    const q = this._q ?? (this._q = new THREE.Quaternion());
    if (r) r.getWorldQuaternion(q);
    else q.identity();
    const z = a.zone ? this.T?.zoneAt?.(a.zone) : null;
    if (z) out.copy(z);
    else {
      let node = null;
      if (a.bone && r) {
        node = r.getObjectByName(a.bone);
        const b = String(a.bone).toLowerCase();
        if (!node) r.traverse((o) => !node && o !== r && o.name && o.name.toLowerCase().includes(b) && (node = o));
      }
      if (node) node.getWorldPosition(out);
      else if (r) r.getWorldPosition(out).add(new THREE.Vector3(0, 1.1, 0.35).applyQuaternion(q));
      else out.set(0, 1.1, 0.35);
    }
    if (a.at) out.add(new THREE.Vector3(...a.at).applyQuaternion(q));
    return out;
  }
  /**
   * A force clip's frame (rig/rigForcesBench.js stepForcePreview) drawn: an arrow per force ending at its contact,
   * as long as the log of its force and coloured by its pressure (green a kPa, yellow a MPa, red 30 MPa and over);
   * the test object before the first contact, where its answer has moved it. null: all off.
   */
  drawForces(f) {
    if (!f) {
      if (this.forceLayer) {
        this.scene.remove(this.forceLayer);
        this.forceLayer.traverse((o) => {
          o.geometry?.dispose?.();
          o.material?.dispose?.();
        });
      }
      this.forceLayer = null;
      this.forceArrows = [];
      this.forceLabels = [];
      this.forceBox = null;
      return;
    }
    if (!this.forceLayer) {
      this.forceLayer = new THREE.Group();
      this.forceLayer.name = 'rigBench.forces';
      this.forceLayer.renderOrder = 21;
      this.scene.add(this.forceLayer);
      this.forceArrows = [];
      this.forceLabels = [];
    }
    const q = this._q ?? (this._q = new THREE.Quaternion());
    const r = this.root();
    if (r) r.getWorldQuaternion(q);
    else q.identity();
    const at = new THREE.Vector3(), d = new THREE.Vector3(), col = new THREE.Color();
    let first = null;
    f.arrows.forEach((a, i) => {
      let A = this.forceArrows[i];
      if (!A) {
        A = new THREE.ArrowHelper(new THREE.Vector3(0, 0, 1), new THREE.Vector3(), 0.5, 0x66ff66, 0.12, 0.07);
        A.name = 'rigBench.forceArrow';
        A.line.material.depthTest = A.cone.material.depthTest = false;
        A.renderOrder = 21;
        this.forceLayer.add(A);
        this.forceArrows.push(A);
      }
      this.contactWorld(a, at);
      d.set(a.dir[0], a.dir[1], a.dir[2]).applyQuaternion(q);
      if (d.lengthSq() < 1e-9) d.set(0, 0, 1);
      d.normalize();
      const len = 0.25 + 0.22 * Math.log10(1 + Math.abs(a.F) / 50);
      const u = Math.min(1, Math.max(0, Math.log10(Math.max(1, a.pressure)) - 3) / 4.5);
      col.setHSL(0.33 * (1 - u), 0.9, 0.55);
      A.position.copy(at).addScaledVector(d, -len);
      A.setDirection(d);
      A.setLength(len, Math.min(0.15, len * 0.3), Math.min(0.09, len * 0.18));
      A.setColor(col);
      A.visible = true;
      // (its magnitude and pressure by it: FEAT-202)
      let Lb = this.forceLabels[i];
      if (!Lb) this.forceLayer.add((Lb = this.forceLabels[i] = labelSprite('rigBench.forceLabel')));
      Lb.position.copy(A.position);
      Lb.setText(`${a.contact ?? a.joint ?? a.kind}: ${forceLabel(a)}`, `#${col.getHexString()}`);
      Lb.visible = true;
      if (!first) first = { at: at.clone(), d: d.clone() };
    });
    for (let i = f.arrows.length; i < this.forceArrows.length; i++) this.forceArrows[i].visible = false;
    for (let i = f.arrows.length; i < this.forceLabels.length; i++) this.forceLabels[i].visible = false;
    const O = f.object;
    if (!O?.size) return;
    if (!this.forceBox || this.forceBox.userData.test !== O.test) {
      if (this.forceBox) {
        this.forceLayer.remove(this.forceBox);
        this.forceBox.geometry.dispose();
        this.forceBox.material.dispose();
      }
      const C = { crate: '#8a6a44', container: '#3f6f8f', man: '#9a7f6a', brickWall: '#8e4b38', steelPlate: '#8b9096', sail: '#e6dcc0', sheet: '#f2f1ec', balloon: '#d8262c' }[O.test] ?? '#888888';
      this.forceBox = new THREE.Mesh(new THREE.BoxGeometry(O.size[0], O.size[1], O.size[2]), new THREE.MeshLambertMaterial({ color: C }));
      this.forceBox.name = 'rigBench.forceObject';
      this.forceBox.castShadow = this.forceBox.receiveShadow = true;
      // (WP-RIGFIX5: a solid object on the stage: picked by a click, moved by the gizmo, ✕ or Delete takes it off, an obstacle
      // to the figure: rig/stageObjects.js, rig/stageObstacles.js; placed by hand, it stays where it was put)
      this.forceBox.userData = { test: O.test, home: null, size: O.size.slice(), forceObject: true, placed: false };
      this.forceLayer.add(this.forceBox);
    }
    const B = this.forceBox;
    if (f.t === 0 && !B.userData.placed) B.userData.home = null; // (a clip started again: placed again, unless put by hand)
    if (first && !B.userData.home) {
      // (placed once a clip starts: where its first contact meets it, on the ground)
      const h = first.at.clone().addScaledVector(first.d, 0.05 + O.size[2] / 2);
      h.y = O.size[1] / 2;
      B.userData.home = h;
      B.quaternion.copy(q);
    }
    const home = B.userData.home ?? new THREE.Vector3(0, O.size[1] / 2, 1.2);
    B.position.copy(home).add(new THREE.Vector3(O.p[0], O.p[1], O.p[2]).applyQuaternion(q));
    B.material.emissive.set(O.state === 'torn' ? '#3a0000' : O.state === 'slid' || O.state === 'lifted' ? '#2a1a00' : '#000000');
  }
  /** WP-RIGFIX5: the force test's object on the stage now (null: none, the forces off). */
  forceObject() {
    return this.forceBox?.parent ? this.forceBox : null;
  }
  /**
   * WP-RIGFIX5: the force test's object moved by hand (the stage's gizmo): its middle to p (world; on the ground: its height
   * its own), what its clip's answer has done to it kept on top; it stays there when its clip starts again.
   */
  placeForceObject(p) {
    const B = this.forceObject();
    if (!B || !p) return null;
    const S = B.userData.size ?? [0, 0, 0];
    const home = B.userData.home ?? B.position.clone();
    const off = B.position.clone().sub(home);
    B.userData.home = new THREE.Vector3(p.x - off.x, S[1] / 2, p.z - off.z);
    B.userData.placed = true;
    B.position.set(p.x, S[1] / 2 + off.y, p.z);
    return B.userData.home.clone();
  }
  /** WP-RIGFIX5: the force test's object as an obstacle ({ c, h, yaw }: rig/stageObstacles.js), or null. */
  forceObstacle() {
    const B = this.forceObject();
    if (!B) return null;
    const S = B.userData.size ?? [0, 0, 0];
    const e = new THREE.Euler().setFromQuaternion(B.quaternion, 'YXZ');
    return { c: B.position.toArray(), h: [S[0] / 2, S[1] / 2, S[2] / 2], yaw: e.y, id: 'forceObject' };
  }

  /* ---------------- the wing wash on the stage (FEAT-364, WP-WASH3) ---------------- */
  /**
   * A flyer flying in its environment pushes the stage's ground (rig/rigWash.js: the world's wash): View › Ground's
   * soil (or the stage's dust) puffed up and blown out along the ground, spray off the sea; none in the air or in
   * space, none limp or still (dt 0), nothing at all for what does not fly.
   */
  stepWash(dt) {
    // (a flyer of a rig file, or a bird standing in: its wash only, rig/birdFlyer.js, WP-WASH4)
    const Y = this.T?.flyer ?? this.T?.washFlyer;
    if (!Y || !(dt > 0) || this.limp || this.T?.noEnv) {
      if (this.wash) this.wash.src = null;
      return;
    }
    const out = stepRigWash((this.wash ??= newRigWash()), { flyer: Y, env: this.env, soil: this.view.ground ? this.groundSet?.soil : null, dt });
    if (!out.puffs.length) return;
    // (its own simulation's frame: the root's; a bird standing in is placed in the stage's own: frame() null)
    const r = Y.frame ? Y.frame() : this.root();
    if (!r && !Y.frame) return;
    r?.updateMatrixWorld(true);
    const P = new THREE.Vector3(), Q = new THREE.Vector3();
    for (const f of out.puffs) {
      if (!r) {
        this.fx.emitWash(P.set(f.p[0], f.p[1], f.p[2]), Q.set(f.v[0], f.v[1], f.v[2]), f.kind, f.k, f.color);
        continue;
      }
      // (its own simulation's place to the stage's: the root's frame, its velocity turned and scaled with it)
      r.localToWorld(P.set(f.p[0], f.p[1], f.p[2]));
      r.localToWorld(Q.set(f.p[0] + f.v[0], f.p[1] + f.v[1], f.p[2] + f.v[2])).sub(P);
      this.fx.emitWash(P, Q, f.kind, f.k, f.color);
    }
  }
  /** The wash on the stage now, for the readout and the tests: { on, U (m/s at the ground), what, alt } or null. */
  washState() {
    const S = this.wash?.src;
    return S ? { on: true, U: +this.wash.U.toFixed(2), what: this.wash.what, alt: +S.alt.toFixed(2) } : null;
  }

  /* ---------------- View › Ground (FEAT-246) ---------------- */
  /** The soil under it and its depth (rig/rigWorkbench.js normalizeGround): the bed made fresh. */
  setGround(g) {
    this.groundSet = normalizeGround(g ?? {});
    this.gv?.set(this.groundSet);
  }
  /** Why no ground shows under it now (a fish, a boat, in the air, a flyer flying), or null. */
  groundWhyNot() {
    return groundWhyNot({ item: this.T?.item, environment: this.env, airborne: this.T?.flyer?.airborne?.() ?? false });
  }
  /** Each frame while View › Ground is on: its parts at the ground found on the posed model, the bed pressed by them. */
  stepGround(dt) {
    const r = this.root();
    if (!this.view.ground || !r || this.groundWhyNot()) return this.gv?.hide();
    if (!this.gv) (this.gv = new GroundView(this.scene)), this.gv.set(this.groundSet ?? {});
    this.gv.step(r, { mass: this.T?.mass ?? 80, ground: rigFileOfItem(this.T?.item)?.rig?.ground ?? null, scale: this.T?.groundScale ?? 1 }, dt);
  }
  /** View › Ground's readout: its soil, depth, parts at the ground and cost. */
  groundText() {
    return this.view.ground && this.gv ? this.gv.text() : null;
  }

  /* ---------------- each frame ---------------- */
  update(dt) {
    if (!this.T) return;
    if (this.limp) {
      // limp: its world stepped, its bones from the ragdoll (blended in over 0.3 s)
      const L = this.limp;
      L.t += dt;
      L.world.step(Math.min(dt, 1 / 20));
      this.T.limpApply?.(L.rd.bones(), Math.min(1, L.t / 0.3));
    } else this.stepEnv(dt);
    this.stepWash(dt);
    // (the walks over all its meshes, hiding them and boxing them, four times a second: a tank has hundreds)
    this.slow = (this.slow ?? 0) - dt;
    const slow = this.slow <= 0;
    if (slow) this.slow = 0.25;
    if (!this.view.object && slow) this.showObject(false);
    this.drawView(slow);
    this.stepGround(dt);
    for (const F of this.fires) {
      F.left -= dt;
      F.acc = (F.acc ?? 0) + dt * (F.kind === 'fire' ? 30 : 14) * F.k;
      const at = F.z ? this.zoneWorld(F.z) : F.at;
      while (F.acc > 1) {
        F.acc -= 1;
        this.fx.emit(at, F.kind, F.k);
        if (F.smoke && Math.random() < 0.3) this.fx.emit(at, 'smoke', F.k);
      }
    }
    this.fires = this.fires.filter((F) => F.left > 0);
    for (const b of this.broken) {
      if (b.holder.position.y <= 0.05 && b.v.y <= 0) continue;
      b.v.y -= 9.81 * dt;
      b.holder.position.addScaledVector(b.v, dt);
      b.holder.rotation.x += b.w.x * dt;
      b.holder.rotation.z += b.w.z * dt;
      if (b.holder.position.y < 0.05) {
        b.holder.position.y = 0.05;
        b.v.set(0, 0, 0);
      }
    }
    this.fx.update(dt);
  }
  dispose() {
    this.gv?.dispose();
    this.gv = null;
    this.goLimp(false);
    this.drawForces(null);
    this.unwrap();
    this.showObject(true);
    this.restoreBroken();
    this.clearLayer();
    this.scene.remove(this.layer, this.fx.group);
  }
}

/** The 12 edges of a box, as 24 points (72 numbers). */
function boxEdges(a, b) {
  const c = [[a.x, a.y, a.z], [b.x, a.y, a.z], [b.x, b.y, a.z], [a.x, b.y, a.z], [a.x, a.y, b.z], [b.x, a.y, b.z], [b.x, b.y, b.z], [a.x, b.y, b.z]];
  const E = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
  return E.flatMap(([i, j]) => [...c[i], ...c[j]]);
}
