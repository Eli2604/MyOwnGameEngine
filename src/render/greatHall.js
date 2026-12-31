import * as THREE from 'three';
import { material } from './pbr.js';
import { F_BURNING } from '../sim/world.js';
import { RigPointLight } from './lightRig.js';
import { adaptFlame } from './flameLook.js';
import { mat, matUnique } from './materials.js';
import { placePartsId, placeParts, loadPlaceParts, drawnPiece } from './placeParts.js';

/**
 * The castle's great hall drawn (library/models/greatHall.json; the feast: sim/feast.js; PLAN3 BT), in the
 * castle's frame (the prop's place and heading are the castle's). Its shapes are a library file for the placement's
 * parameters (buildings/parts/castle/hall-<key>: render/placeParts.js, made by tools/authoring/makeCastleParts.mjs from
 * the code that drew them; FEAT-491 stage 2), read when a hall is drawn; its drawing (the file's generator.drawing)
 * says each mesh's place, shadows, material and the voxel box it is tied to:
 *
 *  - its inside: ashlar wall faces round the windows and the door, a moulded string course, a
 *    flagged floor, the hammer-beam roof (principals, hammer beams on stone corbels with their
 *    curved braces, hammer posts, arch braces to the collars, purlins, the ridge, common rafters and
 *    the boards over them), the fireplace (a hooded stone chimney piece, its jambs and lintel, a
 *    fire-back, firedogs), leaded glass in the lancets with the night behind;
 *  - its furniture, tied to its voxels (charring as they char, gone as they burn: tables of boards
 *    on trestles, benches, the dais's boards and its step, the high table under a white cloth, the
 *    throne (a tall carved back, finials gilded, a red cushion) under the cloth of estate);
 *  - tapestries (their woven pictures painted here: a hunt in a millefleur field, a lion, a border), tied to their
 *    voxels as well (they scorch, catch and burn away); banners hanging from the purlins (painted here, swaying);
 *  - the chandeliers (iron hoops on chains: the candles are the fire simulation's, drawn by
 *    render/torches.js), candlesticks and the feast on the tables (platters with a roast boar,
 *    fowl, bread, goblets, jugs);
 *  - the feast's people's things (the file's shapes, placed here each frame): the dish or jug a servant carries, the lute
 *    and the tabor, and the jester's fire: three torches on their arcs, the poi on their chains, the breath's
 *    billowing flame (each where sim/feast.js has it), a warm light on him.
 *
 * A parameter set no maker has made a file for draws the jester's fire only (its furniture shows as its voxels) and
 * warns: node tools/authoring/makeCastleParts.mjs makes one for every set the scenes place.
 */
const FLAME_TEX = (() => {
  let t = null;
  return () => {
    if (t !== null) return t;
    if (typeof document === 'undefined' || typeof document.createElement('canvas').getContext !== 'function') return (t = undefined);
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 128;
    const x = c.getContext('2d');
    const g = x.createRadialGradient(32, 96, 2, 32, 80, 60);
    g.addColorStop(0, 'rgba(255,250,220,1)');
    g.addColorStop(0.2, 'rgba(255,200,90,0.95)');
    g.addColorStop(0.55, 'rgba(255,110,20,0.6)');
    g.addColorStop(1, 'rgba(120,20,0,0)');
    x.fillStyle = g;
    x.beginPath();
    x.moveTo(32, 2);
    x.bezierCurveTo(60, 50, 60, 120, 32, 124);
    x.bezierCurveTo(4, 120, 4, 50, 32, 2);
    x.fill();
    t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
})();

/** A woven picture for a tapestry (w × h m): a millefleur ground, a border, a beast or a hunt. */
function tapestryTexture(kind, seed, w, h) {
  if (typeof document === 'undefined' || typeof document.createElement('canvas').getContext !== 'function') return null;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = Math.round((512 * h) / w);
  const x = c.getContext('2d');
  let s = seed * 9301 + 49297;
  const R = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const W = c.width, H = c.height;
  const ground = [['#2f4a26', '#3d5a2c'], ['#6e1c18', '#84261e'], ['#1f2c52', '#2b3a66']][kind % 3];
  x.fillStyle = ground[0];
  x.fillRect(0, 0, W, H);
  // millefleur: little flowers and leaves all over
  for (let k = 0; k < 900; k++) {
    const px = R() * W, py = R() * H;
    x.fillStyle = R() < 0.5 ? ground[1] : ['#c9b26a', '#d8d0b4', '#a8462e', '#7e9a52', '#c46f8a'][Math.floor(R() * 5)];
    x.beginPath();
    x.arc(px, py, 1.5 + R() * 3, 0, Math.PI * 2);
    x.fill();
  }
  // the border: a gold band, a dark line, a vine of leaves along it
  const b = Math.max(18, W * 0.06);
  x.strokeStyle = '#b8913e';
  x.lineWidth = b;
  x.strokeRect(b / 2, b / 2, W - b, H - b);
  x.strokeStyle = '#3a2410';
  x.lineWidth = 3;
  x.strokeRect(b, b, W - 2 * b, H - 2 * b);
  for (let k = 0; k < 60; k++) {
    const t = k / 60;
    const per = 2 * (W + H);
    let d = t * per, px, py;
    if (d < W) (px = d), (py = b / 2);
    else if ((d -= W) < H) (px = W - b / 2), (py = d);
    else if ((d -= H) < W) (px = W - d), (py = H - b / 2);
    else (px = b / 2), (py = H - (d - W));
    x.fillStyle = k % 2 ? '#5a6e2a' : '#8a2a1e';
    x.beginPath();
    x.ellipse(px, py, 5, 3, t * 20, 0, Math.PI * 2);
    x.fill();
  }
  // the picture: a lion rampant on a shield, or a stag and hounds, a tree
  const cx = W / 2, cy = H / 2;
  if (kind % 3 === 1) {
    x.fillStyle = '#c9a23e';
    x.beginPath();
    x.moveTo(cx - W * 0.22, cy - H * 0.25);
    x.lineTo(cx + W * 0.22, cy - H * 0.25);
    x.lineTo(cx + W * 0.22, cy + H * 0.05);
    x.quadraticCurveTo(cx + W * 0.2, cy + H * 0.25, cx, cy + H * 0.32);
    x.quadraticCurveTo(cx - W * 0.2, cy + H * 0.25, cx - W * 0.22, cy + H * 0.05);
    x.closePath();
    x.fill();
    x.fillStyle = '#6a1410';
    const L = (dx, dy, rx, ry, a = 0) => {
      x.beginPath();
      x.ellipse(cx + dx * W, cy + dy * H, rx * W, ry * H, a, 0, Math.PI * 2);
      x.fill();
    };
    L(0, 0.0, 0.08, 0.12, 0.3); L(0.05, -0.13, 0.05, 0.05); L(0.1, -0.06, 0.07, 0.015, -0.6); L(-0.06, 0.1, 0.02, 0.09, 0.4); L(0.05, 0.12, 0.02, 0.08, -0.3); L(-0.09, -0.04, 0.02, 0.09, 1.0);
  } else {
    // a tree in the middle, a stag leaping, hounds after it
    x.fillStyle = '#4a3218';
    x.fillRect(cx - 6, cy - H * 0.05, 12, H * 0.32);
    x.fillStyle = '#2e5a24';
    for (let k = 0; k < 9; k++) {
      x.beginPath();
      x.arc(cx + (R() - 0.5) * W * 0.25, cy - H * 0.12 + (R() - 0.5) * H * 0.15, W * (0.05 + R() * 0.04), 0, Math.PI * 2);
      x.fill();
    }
    const beast = (bx, by, s2, col) => {
      x.fillStyle = col;
      x.beginPath();
      x.ellipse(bx, by, 26 * s2, 11 * s2, -0.15, 0, Math.PI * 2);
      x.fill();
      x.fillRect(bx + 18 * s2, by - 18 * s2, 6 * s2, 14 * s2);
      x.beginPath();
      x.ellipse(bx + 24 * s2, by - 20 * s2, 8 * s2, 5 * s2, 0.3, 0, Math.PI * 2);
      x.fill();
      for (const lx of [-16, -8, 10, 18]) x.fillRect(bx + lx * s2, by + 6 * s2, 3 * s2, 16 * s2);
    };
    beast(cx + W * 0.2, cy + H * 0.12, 1.6, '#b07a3e');
    beast(cx - W * 0.25, cy + H * 0.2, 1.1, '#d8d0bc');
    beast(cx - W * 0.12, cy + H * 0.26, 1.0, '#9a8a70');
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** A banner: a heraldic charge on a field, swallow-tailed. */
function bannerTexture(k) {
  if (typeof document === 'undefined' || typeof document.createElement('canvas').getContext !== 'function') return null;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 384;
  const x = c.getContext('2d');
  const F = [['#7a1015', '#d8b040'], ['#1a2c6a', '#e8e0c8'], ['#1e4a24', '#d8b040'], ['#d8d0c0', '#7a1015']][k % 4];
  x.fillStyle = F[0];
  x.fillRect(0, 0, 128, 384);
  x.fillStyle = F[1];
  if (k % 2) {
    x.beginPath();
    x.moveTo(0, 150);
    x.lineTo(64, 90);
    x.lineTo(128, 150);
    x.lineTo(128, 185);
    x.lineTo(64, 125);
    x.lineTo(0, 185);
    x.fill();
  } else {
    x.beginPath();
    x.arc(64, 140, 34, 0, Math.PI * 2);
    x.fill();
    x.fillStyle = F[0];
    x.beginPath();
    x.arc(64, 140, 18, 0, Math.PI * 2);
    x.fill();
  }
  x.fillStyle = F[1];
  x.fillRect(0, 0, 128, 14);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class GreatHallDrawing {
  constructor(pr, world) {
    this.pr = pr;
    this.world = world;
    this.p = pr.params ?? {};
    this.group = new THREE.Group();
    this.group.name = 'greatHall';
    this.t = 0;
    this.bound = [];
    this.banners = [];
    this.M = {
      ashlar: material('stoneAshlar', { scale: 0.45, moss: 0.15, color: [1.02, 0.98, 0.92] }),
      carved: material('stoneAshlar', { scale: 0.22, moss: 0.1, color: [1.06, 1.02, 0.96] }),
      paving: material('paving', { scale: 0.7, color: [0.92, 0.88, 0.82] }),
      beam: material('timberBeam', { scale: 0.5, color: [0.62, 0.5, 0.4] }),
      boards: material('timberPlanks', { scale: 0.4, color: [0.7, 0.6, 0.5] }),
      oak: material('timberBeam', { scale: 0.4, color: [0.72, 0.56, 0.42], space: 'object' }),
      iron: material('wroughtIron', { scale: 0.5 }),
      gold: mat('gold', { color: 0xd8a640, rough: 0.3, rain: 0 }),
      linen: mat('fabric', { color: 0xece6d6, rain: 0 }),
      red: mat('fabric', { color: 0x8a1018, rough: 0.8, rain: 0 }),
      soot: mat('soot', { color: 0x0c0a08, rain: 0 }),
      glass: mat('glass', { color: 0x1e3046, rough: 0.12, opacity: 0.6, emissive: 0x070c18, rain: 0 }),
    };
    // (its file, by the placement's parameters: asked for when a hall is drawn; read already, it is built at once)
    this.partsId = placePartsId('hall', this.p);
    this.built = false;
    if (placeParts(this.partsId)) this.build();
    else this.ready = loadPlaceParts(this.partsId).then(() => this.build());
  }

  /** Its file read: every mesh its drawing lists, then the feast's things, then tied to the voxels. */
  build() {
    if (this.built) return;
    this.built = true;
    const F = placeParts(this.partsId) ?? { shapes: new Map(), drawing: null };
    if (!F.drawing) console.warn(`greatHall: no drawn parts for its parameters (${this.partsId}): node tools/authoring/makeCastleParts.mjs`);
    this.S = F.shapes;
    this.buildMeshes(F.drawing?.meshes ?? []);
    this.buildFeast();
    this.bindVoxels();
  }

  get F() {
    return (this.world?.feasts ?? []).find((f) => f.owner === this.pr.owner) ?? null;
  }

  /** A piece of its file as drawn (uv: where the drawing had them), or null. */
  piece(name, uv = false) {
    return drawnPiece(this.S?.get(name), { uv });
  }

  // ------------------------------------------------------------ the shell, roof, fireplace, furniture, hangings, lights, the feast

  /** A mesh's material by its drawing's name: the hall's own, or one of its own (a banner's or tapestry's painting, a piece that chars). */
  materialFor(e) {
    switch (e.mat) {
      case 'banner': {
        const tex = bannerTexture(e.banner);
        return mat('fabric', { map: tex ?? null, color: tex ? 0xffffff : 0x7a1015, side: THREE.DoubleSide, rain: 0 });
      }
      case 'tapestry': {
        const T = e.tapestry;
        const tex = tapestryTexture(T.kind, T.seed, T.w, T.h);
        return matUnique('fabric', { map: tex ?? null, color: tex ? 0xffffff : 0x3d5a2c, side: THREE.DoubleSide, rain: 0 });
      }
      case 'oakOwn':
        return material('timberBeam', { scale: 0.4, color: [0.72, 0.56, 0.42], space: 'object' });
      case 'linenOwn':
        return this.M.linen.clone();
      case 'redOwn':
        return this.M.red.clone();
      case 'food':
        return mat('organic', { color: 0x7a4422, rough: 0.5, wet: 0.25, rain: 0 });
      case 'bread':
        return mat('organic', { color: 0xb98a4e, rough: 0.85, rain: 0 });
      case 'pewter':
        return mat('pewter', { color: 0xa8a8a2, dirt: 0.2, rain: 0 });
      default:
        return this.M[e.mat];
    }
  }

  buildMeshes(list) {
    for (const e of list) {
      const g = this.piece(e.piece, e.uv);
      const M = g && this.materialFor(e);
      if (!M) continue;
      const m = new THREE.Mesh(g, M);
      if (e.side != null) m.material.side = e.side; // (the roof's boards seen from below: its material's)
      m.castShadow = e.cast;
      m.receiveShadow = e.receive;
      if (e.at) m.position.set(...e.at);
      if (e.rot) m.rotation.set(...e.rot);
      this.group.add(m);
      if (e.banner != null) this.banners.push(m);
      // what burns: tied to its voxels (its tint the char's, render/greatHall.js stepBound)
      if (e.bind) this.bound.push(e.mat === 'tapestry' ? { m, box: e.bind, base: M.color.clone(), cloth: true } : { m, box: e.bind, base: M.userData?.pbrUniforms?.uPbrTint?.value?.clone?.() ?? M.color?.clone?.() });
    }
  }

  // ------------------------------------------------------------ the feast's things

  buildFeast() {
    // the things the people carry or play (placed each frame)
    const prop = (name, mat) => {
      const m = new THREE.Mesh(this.piece(name), mat);
      m.castShadow = true;
      m.visible = false;
      this.group.add(m);
      return m;
    };
    this.things = {
      dish: () => prop('thing:dish', mat('pewter', { color: 0x9a948a, dirt: 0.3, rain: 0 })),
      jug: () => prop('thing:jug', mat('terracotta', { color: 0x9a6a3a, rough: 0.55, maps: false, rain: 0 })),
      lute: () => prop('thing:lute', mat('varnish', { color: 0x8a5a2a, rain: 0 })),
      drum: () => prop('thing:drum', mat('leather', { color: 0xc8b08a, rough: 0.7, rain: 0 })),
    };
    this.carried = new Map();
    // the jester's fire: torch handles and heads, the poi's chains and heads, flame sprites, his light
    const handle = new THREE.Mesh(this.piece('torch:handle'), mat('woodDark', { color: 0x3a2412, rough: 0.8, rain: 0 }));
    const flameMat = new THREE.SpriteMaterial({ map: FLAME_TEX() ?? null, color: 0xffb860, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
    const FLAME_BASE = flameMat.color.clone();
    adaptFlame(flameMat, FLAME_BASE); // (by the flames' gain against the hall's light: render/flameLook.js)
    this.torches = [0, 1, 2].map(() => {
      const g = new THREE.Group();
      g.add(handle.clone());
      const f = new THREE.Sprite(flameMat);
      f.scale.set(0.16, 0.34, 1);
      f.position.y = 0.14;
      g.add(f);
      g.visible = false;
      this.group.add(g);
      return { g, f };
    });
    this.poi = [0, 1].map((i) => {
      const head = new THREE.Mesh(this.piece(`poi:head${i}`), mat('fabric', { color: 0x1a120c, maps: false, rain: 0 }));
      const f = new THREE.Sprite(flameMat);
      f.scale.set(0.3, 0.3, 1);
      const chain = new THREE.Mesh(this.piece('poi:chain', true), this.M.iron);
      head.visible = f.visible = chain.visible = false;
      this.group.add(head, f, chain);
      return { head, f, chain };
    });
    // the breath: a billow of flame sprites along the jet
    this.breath = Array.from({ length: 14 }, () => {
      const s = new THREE.Sprite(adaptFlame(flameMat.clone(), FLAME_BASE));
      s.visible = false;
      this.group.add(s);
      return s;
    });
    this.light = new RigPointLight(0xff9a4a, 0, 9, 1.6);
    this.group.add(this.light);
  }

  /** World point into the castle's frame (this drawing's). */
  toL(q) {
    const O = this.pr.p ?? [0, 0, 0];
    const a = this.pr.heading ?? 0, c = Math.cos(a), s = Math.sin(a);
    const dx = q[0] - O[0], dz = q[2] - O[2];
    return [c * dx - s * dz, q[1] - O[1], s * dx + c * dz];
  }

  stepFeast(dt) {
    const F = this.F;
    const on = F?.state === 'on';
    const S = F?.show;
    // the people's things: a servant's dish or jug before his chest, the minstrels' instruments
    const seen = new Set();
    for (const P of on ? F.people : []) {
      const e = P.e;
      const kind = e.carry ?? e.instrument;
      if (!kind || e.dead) continue;
      let m = this.carried.get(e);
      if (!m) this.carried.set(e, (m = this.things[kind]()));
      seen.add(e);
      m.visible = true;
      const f = [Math.sin(e.yaw), Math.cos(e.yaw)];
      const fwd = kind === 'dish' ? 0.36 : kind === 'jug' ? 0.32 : kind === 'lute' ? 0.24 : 0.28;
      const up = kind === 'dish' ? 1.1 : kind === 'jug' ? 0.92 : 1.02;
      const p = this.toL([e.p[0] + f[0] * fwd, e.p[1] + up, e.p[2] + f[1] * fwd]);
      m.position.set(...p);
      m.rotation.y = e.yaw - (this.pr.heading ?? 0) + (kind === 'lute' ? 0.5 : 0);
      m.rotation.z = kind === 'lute' ? 0.9 : kind === 'jug' && P.mode === 'pour' && P.wait < 2.2 ? -0.8 : 0;
    }
    for (const [e, m] of this.carried) if (!seen.has(e)) m.visible = false;
    // the jester's fire
    const fl = 0.85 + 0.15 * Math.sin(this.t * 23) * Math.sin(this.t * 7.7);
    this.torches.forEach((T, k) => {
      const q = on && S?.torches?.[k];
      T.g.visible = !!q;
      if (!q) return;
      T.g.position.set(...this.toL(q));
      T.g.rotation.set(S.act_ === 'juggle' ? this.t * 9 + k * 2 : 0.3, 0, S.act_ === 'juggle' ? this.t * 4 : 0.2);
      T.f.visible = k < (S.torchLit ?? 0);
      T.f.scale.set(0.15 * fl, 0.32 * fl, 1);
    });
    this.poi.forEach((Q, k) => {
      const q = on && S?.poi?.[k];
      Q.head.visible = Q.f.visible = Q.chain.visible = !!q;
      if (!q) return;
      const p = this.toL(q);
      Q.head.position.set(...p);
      Q.f.position.set(p[0], p[1] + 0.06, p[2]);
      Q.f.scale.set(0.34 * fl, 0.34 * fl, 1);
      // the chain from his hand (beside his shoulder) to the head
      const je = F.people.find((P) => P.role === 'jester')?.e;
      if (je) {
        const s = k ? -1 : 1;
        const a = [je.p[0] + Math.cos(je.yaw) * 0.42 * s + Math.sin(je.yaw) * 0.25, je.p[1] + 1.25, je.p[2] - Math.sin(je.yaw) * 0.42 * s + Math.cos(je.yaw) * 0.25];
        const pa = this.toL(a);
        const d = new THREE.Vector3(p[0] - pa[0], p[1] - pa[1], p[2] - pa[2]);
        Q.chain.position.set(...pa);
        Q.chain.scale.set(1, d.length(), 1);
        Q.chain.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
      }
    });
    const B = on && S?.breath?.on ? S.breath : null;
    this.breath.forEach((sp, k) => {
      sp.visible = !!B;
      if (!B) return;
      const u = ((k / this.breath.length + this.t * 2.2) % 1);
      const L = B.len * u;
      const q = this.toL([B.p[0] + B.dir[0] * L, B.p[1] + B.dir[1] * L + 0.25 * u * u, B.p[2] + B.dir[2] * L]);
      sp.position.set(q[0] + Math.sin(k * 3 + this.t * 17) * 0.06 * u, q[1], q[2] + Math.cos(k * 5 + this.t * 13) * 0.06 * u);
      const s = 0.18 + 0.75 * u;
      sp.scale.set(s, s, 1);
      sp.material.opacity = 0.95 * (1 - u * 0.8);
    });
    // his light: the fire he carries
    const je = on ? F.people.find((P) => P.role === 'jester')?.e : null;
    const lit = (S?.torchLit ?? 0) + (S?.poi?.length ?? 0) + (B ? 6 : 0);
    this.light.intensity = je && lit ? (4 + 3 * lit) * fl : 0;
    if (je) this.light.position.set(...this.toL([je.p[0], je.p[1] + 1.8, je.p[2]]));
  }

  // ------------------------------------------------------------ tied to the voxels

  bindVoxels() {
    const w = this.world;
    if (!w) return;
    const owner = this.pr.owner ?? -1;
    const O = this.pr.p ?? [0, 0, 0];
    const a = this.pr.heading ?? 0, c = Math.cos(a), s = Math.sin(a);
    const toW = (x, y, z) => [O[0] + c * x + s * z, O[1] + y, O[2] - s * x + c * z];
    for (const b of this.bound) {
      const [mn, mx] = b.box;
      const cs = [];
      let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      for (const X of [mn[0], mx[0]]) for (const Y of [mn[1], mx[1]]) for (const Z of [mn[2], mx[2]]) {
        const q = toW(X, Y, Z);
        lo = lo.map((v, k) => Math.min(v, q[k]));
        hi = hi.map((v, k) => Math.max(v, q[k]));
      }
      const h = w.h;
      for (let z = Math.max(0, Math.floor(lo[2] / h - 0.5)); z <= Math.min(w.nz - 1, Math.floor(hi[2] / h + 0.5)); z++)
        for (let y = Math.max(0, Math.floor(lo[1] / h - 0.5)); y <= Math.min(w.ny - 1, Math.floor(hi[1] / h + 0.5)); y++)
          for (let x = Math.max(0, Math.floor(lo[0] / h - 0.5)); x <= Math.min(w.nx - 1, Math.floor(hi[0] / h + 0.5)); x++) {
            const i = w.idx(x, y, z);
            if (w.mat[i] && w.owner[i] === owner) cs.push(i);
          }
      b.cells = Int32Array.from(cs);
      b.mat0 = Uint8Array.from(cs, (i) => w.mat[i]);
    }
  }

  stepBound() {
    const w = this.world;
    if (!w || (this.check = (this.check ?? 0) - 1) > 0) return;
    this.check = 20;
    for (const b of this.bound) {
      if (!b.cells?.length || b.gone) continue;
      let alive = 0, ch = 0, glow = 0;
      for (let k = 0; k < b.cells.length; k++) {
        const i = b.cells[k];
        if (w.mat[i] !== b.mat0[k]) continue;
        alive++;
        ch += w.char[i];
        if (w.flags[i] & F_BURNING) glow++;
      }
      if (alive < b.cells.length * 0.35) {
        b.gone = true;
        b.m.visible = false;
        continue;
      }
      const k = 1 - 0.88 * (alive ? ch / alive : 0);
      const tint = b.m.material.userData?.pbrUniforms?.uPbrTint?.value ?? b.m.material.color;
      if (tint && b.base) tint.copy(b.base).multiplyScalar(k);
      if (b.cloth && b.m.material.emissive) b.m.material.emissive.setRGB(glow ? 0.5 : 0, glow ? 0.12 : 0, 0);
    }
  }

  update(dt) {
    this.t += dt;
    if (!this.built) return;
    this.stepFeast(Math.min(dt, 0.05));
    this.stepBound();
    for (const [k, b] of (this.banners ?? []).entries()) b.rotation.z = 0.02 * Math.sin(this.t * 0.7 + k);
  }
}
