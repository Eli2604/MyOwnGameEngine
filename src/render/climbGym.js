import * as THREE from 'three';
import { material } from './pbr.js';
import { box, rod, merge, ring, lathe } from './villageKit.js';
import { lod } from './lod.js';
import { LIVE } from './quality.js';
import { GYM_NAME } from '../models/climbGym.js';
import { RigPointLight } from './lightRig.js';

/**
 * The climbing gym drawn (models/climbGym.js; its life: sim/climbGym.js; PLAN3 DR), in the model's
 * frame (the prop's place and heading are the gym's). Its walls to climb are the climbing rocks'
 * (render/climbRock.js, render/climbGymWall.js); its people the figures' (render/enemies.js).
 *
 *  inside:
 *  - the hall: a polished concrete floor, a rubber floor in the rope hall, oak boards in the café;
 *    its walls (the back wall in concrete, the side walls painted, a mural band), the front a glass
 *    curtain wall in steel mullions with the door, the roof's steel trusses and the deck over them,
 *    ducts, rows of LED high-bays (emissive, a few real lights by the quality);
 *  - the crash mats (thick, blue, their seams and edges), the warm-up mats;
 *  - the changing rooms (partitions, lockers, benches), the reception desk (its screen, the card
 *    reader), benches by the walls, chalk buckets;
 *  - the training area: the frame, three hangboards, the campus board with its rungs;
 *  - the bar: the counter (oak front, a concrete top), the back counter in steel with the espresso
 *    machine and its grinder, the beer tap, the drinks fridge (its bottles), the glass washer,
 *    shelves of glasses, the menu board; tables and chairs by the windows;
 *  - beyond the glass the city: the avenue, the buildings over the road, their windows lit at dusk;
 *  - what moves: the drinks (made, carried, on the tables, the empties on the tray), the people's
 *    gear (chalk bags, harnesses), chalk dust in the air where they climb and chalk up (more on
 *    higher tiers); G.focus (the camera) for the climbers' detail (sim/climbGym.js climbLod).
 *  outside: the hall's cladding, the glass front lit from within, the name over the door.
 */
const C = (hex) => new THREE.Color(hex);

function canvasOf(w, h, draw) {
  if (typeof document === 'undefined' || typeof document.createElement('canvas').getContext !== 'function') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
/** The name over the door (lit letters on a dark band). */
const signTexture = () =>
  canvasOf(1024, 192, (x, w, h) => {
    x.fillStyle = '#16181b';
    x.fillRect(0, 0, w, h);
    x.font = 'bold 120px Arial, Helvetica, sans-serif';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillStyle = '#f4f1e6';
    x.fillText(GYM_NAME, w / 2, h / 2 + 6);
    x.fillStyle = '#e8562a';
    x.fillRect(w * 0.08, h - 22, w * 0.84, 8);
  });
/** The bar's menu board. */
const menuTexture = () =>
  canvasOf(512, 320, (x, w, h) => {
    x.fillStyle = '#1d211f';
    x.fillRect(0, 0, w, h);
    x.fillStyle = '#efe9da';
    x.font = 'bold 40px Arial, sans-serif';
    x.fillText('BAR & CAFÉ', 28, 56);
    x.font = '28px Arial, sans-serif';
    const L = [['Flat white', '3.40'], ['Mint tea', '2.80'], ['Lager (pint)', '5.50'], ['Lemonade', '3.00'], ['Water', '2.00'], ['Protein shake', '4.50']];
    L.forEach(([a, b], k) => {
      x.fillText(a, 28, 104 + k * 36);
      x.fillText(b, w - 110, 104 + k * 36);
    });
  });
/** The buildings over the road at dusk: a façade of windows, some lit. */
const facadeTexture = (seed) =>
  canvasOf(256, 512, (x, w, h) => {
    let s = seed * 9301 + 49297;
    const R = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
    x.fillStyle = ['#5d5a55', '#6e665c', '#4c5359', '#7a6f62'][seed % 4];
    x.fillRect(0, 0, w, h);
    for (let j = 0; j < 14; j++)
      for (let i = 0; i < 6; i++) {
        const lit = R() < 0.45;
        x.fillStyle = lit ? `rgb(${230 + R() * 25},${190 + R() * 40},${120 + R() * 50})` : '#1c2329';
        x.fillRect(10 + i * 41, 14 + j * 36, 26, 22);
      }
  });

export class ClimbGymDrawing {
  constructor(pr, world) {
    this.pr = pr;
    this.world = world;
    this.p = pr.params ?? {};
    this.group = new THREE.Group();
    this.group.name = 'climbGym';
    this.t = 0;
    const M = (this.M = {
      concrete: material('concrete', { scale: 0.8, color: [1.02, 1.0, 0.98], dirt: 0.3 }),
      floor: new THREE.MeshStandardMaterial({ color: 0x8f8c86, roughness: 0.38, metalness: 0.02 }),
      rubber: new THREE.MeshStandardMaterial({ color: 0x2c2f33, roughness: 0.92 }),
      boards: material('timberPlanks', { scale: 0.5, color: [1.1, 0.95, 0.8] }),
      plaster: material('plaster', { scale: 0.8, color: [1.08, 1.08, 1.06], dirt: 0.2 }),
      steel: material('paintedSteel', { scale: 0.6, color: [0.36, 0.38, 0.42] }),
      stainless: new THREE.MeshStandardMaterial({ color: 0xc9ccd0, roughness: 0.28, metalness: 0.95 }),
      black: new THREE.MeshStandardMaterial({ color: 0x18191b, roughness: 0.5, metalness: 0.4 }),
      glass: new THREE.MeshStandardMaterial({ color: 0x9fb6c0, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.22, depthWrite: false }),
      mat: new THREE.MeshStandardMaterial({ color: 0x1f4a7a, roughness: 0.82 }),
      matEdge: new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.85 }),
      matTop: new THREE.MeshStandardMaterial({ color: 0x24558a, roughness: 0.78 }),
      warmMat: new THREE.MeshStandardMaterial({ color: 0x3d6b46, roughness: 0.9 }),
      oak: new THREE.MeshStandardMaterial({ color: 0x9c7650, roughness: 0.55 }),
      ply: new THREE.MeshStandardMaterial({ color: 0xc9a979, roughness: 0.7 }),
      locker: [new THREE.MeshStandardMaterial({ color: 0xd2642c, roughness: 0.45, metalness: 0.4 }), new THREE.MeshStandardMaterial({ color: 0x2c6fa8, roughness: 0.45, metalness: 0.4 })],
      white: new THREE.MeshStandardMaterial({ color: 0xeeeeea, roughness: 0.4 }),
      led: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4e2, emissiveIntensity: 2.4, roughness: 0.3 }),
      screen: new THREE.MeshStandardMaterial({ color: 0x0b1420, emissive: 0x2b5f9a, emissiveIntensity: 0.9, roughness: 0.2 }),
      chalk: new THREE.MeshStandardMaterial({ color: 0xf2f0ea, roughness: 1 }),
      bucket: new THREE.MeshStandardMaterial({ color: 0x3a3c40, roughness: 0.6 }),
      mural: new THREE.MeshStandardMaterial({ color: 0xe8562a, roughness: 0.8 }),
      asphalt: material('asphalt', { scale: 1 }),
      pave: material('paving', { scale: 0.8 }),
    });
    if (this.p.part === 'outside') this.buildOutside();
    else {
      this.buildHall();
      this.buildMats();
      this.buildRooms();
      this.buildTraining();
      this.buildBar();
      this.buildCity();
      this.buildLights();
      this.buildLife();
    }
  }

  get G() {
    return (this.world?.climbGyms ?? []).find((g) => g.owner === this.pr.owner) ?? null;
  }
  add(geos, mat, o = {}) {
    const g = Array.isArray(geos) ? merge(geos.filter(Boolean)) : geos;
    if (!g) return null;
    const m = new THREE.Mesh(g, mat);
    m.castShadow = o.shadow ?? true;
    m.receiveShadow = true;
    this.group.add(m);
    return m;
  }
  /** A box between two corners [x, y, z]. */
  bx(a, b) {
    return box(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), Math.abs(b[2] - a[2]), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  }

  // ------------------------------------------------------------ outside (in the city)

  buildOutside() {
    const { W, D, H, door } = this.p;
    const x0 = -W / 2, x1 = W / 2, z0 = -D / 2, z1 = D / 2, e = 0.03;
    // the cladding: vertical steel panels (their ribs), a dark plinth
    const rib = [];
    for (let x = x0; x <= x1 + 1e-6; x += 0.6) {
      rib.push(this.bx([x - 0.03, 0.6, z0 - e - 0.04], [x + 0.03, H, z0 - e]));
      if (x < x0 + 12 || x > x1 - 0.1) rib.push(this.bx([x - 0.03, 4.7, z1 + e], [x + 0.03, H, z1 + e + 0.04]));
    }
    for (let z = z0; z <= z1 + 1e-6; z += 0.6) for (const x of [x0 - e - 0.04, x1 + e]) rib.push(this.bx([x, 0.6, z - 0.03], [x + 0.04, H, z + 0.03]));
    this.add(rib, this.M.steel);
    this.add([this.bx([x0 - e, 0, z0 - e], [x1 + e, H, z0]), this.bx([x0 - e, 0, z0], [x0, H, z1]), this.bx([x1, 0, z0], [x1 + e, H, z1]), this.bx([x0, 4.6, z1], [x1, H, z1 + e]), this.bx([x0, 0, z1], [x0 + 12, 4.6, z1 + e])], this.M.steel);
    this.add([this.bx([x0 - 0.06, 0, z0 - 0.06], [x1 + 0.06, 0.6, z1 + 0.06])], this.M.black);
    this.add([this.bx([x0 - 0.2, H, z0 - 0.2], [x1 + 0.2, H + 0.4, z1 + 0.2])], this.M.black);
    // the glass front, lit from within (the hall's warm light behind it)
    const glow = new THREE.MeshStandardMaterial({ color: 0x1c1a16, emissive: 0xffe2b0, emissiveIntensity: 0.55, roughness: 0.1 });
    this.add([this.bx([x0 + 12, 0.3, z1 - 0.05], [x1, 4.6, z1 - 0.02])], glow);
    const mul = [];
    for (let x = x0 + 12; x <= x1 + 1e-6; x += 2) mul.push(this.bx([x - 0.04, 0.3, z1], [x + 0.04, 4.6, z1 + 0.08]));
    mul.push(this.bx([x0 + 12, 4.5, z1], [x1, 4.62, z1 + 0.1]));
    this.add(mul, this.M.black);
    // the name over the door, lit
    const tex = signTexture();
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(9, 1.7), new THREE.MeshStandardMaterial({ color: 0xffffff, map: tex ?? null, emissive: 0xffffff, emissiveMap: tex ?? null, emissiveIntensity: tex ? 0.9 : 0.2 }));
    sign.position.set(door.x, 6.4, z1 + 0.08);
    this.group.add(sign);
    // a canopy over the door
    this.add([this.bx([door.x - 2.2, 3.0, z1], [door.x + 2.2, 3.12, z1 + 1.6])], this.M.black);
  }

  // ------------------------------------------------------------ the hall

  buildHall() {
    const { W, D, H, door } = this.p;
    const x0 = -W / 2, x1 = W / 2, z0 = -D / 2, z1 = D / 2, t = 0.3, e = 0.01;
    const L = (bx, bz) => [bx - W / 2, bz - D / 2];
    // floors: polished concrete; rubber in the rope hall; oak boards in the café; the street outside
    this.add([this.bx([x0 + t, 0, z0 + t], [x1 - t, e, z1 - t])], this.M.floor, { shadow: false });
    const [rx0, rz0] = L(24.2, 0.3), [rx1, rz1] = L(W - 0.3, 9.6);
    this.add([this.bx([rx0, e, rz0], [rx1, 3 * e, rz1])], this.M.rubber, { shadow: false });
    const [cx0, cz0] = L(24.2, 17.4), [cx1, cz1] = L(W - 0.3, D - 0.3);
    this.add([this.bx([cx0, e, cz0], [cx1, 3 * e, cz1])], this.M.boards, { shadow: false });
    // the walls' inner faces: the back in bare concrete, the sides plaster, a mural band
    this.add([this.bx([x0 + t, 0, z0 + t - e], [x1 - t, H - t, z0 + t])], this.M.concrete, { shadow: false });
    this.add([this.bx([x0 + t - e, 0, z0], [x0 + t, H - t, z1]), this.bx([x1 - t, 0, z0], [x1 - t + e, H - t, z1]), this.bx([x0, 0, z1 - t], [x0 + 12, H - t, z1 - t + e]), this.bx([x0 + 12, 4.6, z1 - t], [x1, H - t, z1 - t + e])], this.M.plaster, { shadow: false });
    this.add([this.bx([x0 + t, 5.5, z0 + t + 0.005], [x1 - t, 5.9, z0 + t + 0.012]), this.bx([x1 - t - 0.012, 5.5, z0 + t], [x1 - t - 0.005, 5.9, z1 - t])], this.M.mural, { shadow: false });
    // the glass front: panes in steel mullions, the door's frame and its glass leaf open
    const gl = [], mul = [];
    for (let x = x0 + 12; x < x1 - 1e-6; x += 2) {
      gl.push(this.bx([x + 0.04, 0.3, z1 - 0.18], [Math.min(x1, x + 2) - 0.04, 4.6, z1 - 0.16]));
      mul.push(this.bx([x - 0.05, 0.3, z1 - 0.3], [x + 0.05, 4.6, z1]));
    }
    mul.push(this.bx([x0 + 12, 4.55, z1 - 0.3], [x1, 4.7, z1]), this.bx([x0 + 12, 0.25, z1 - 0.3], [x1, 0.32, z1]));
    mul.push(this.bx([door.x - door.w / 2 - 0.06, 0, z1 - 0.3], [door.x - door.w / 2, door.h, z1]), this.bx([door.x + door.w / 2, 0, z1 - 0.3], [door.x + door.w / 2 + 0.06, door.h, z1]), this.bx([door.x - door.w / 2, door.h, z1 - 0.3], [door.x + door.w / 2, door.h + 0.08, z1]));
    this.add(mul, this.M.black);
    const glass = this.add(gl, this.M.glass, { shadow: false });
    if (glass) glass.renderOrder = 2;
    // the roof: steel trusses across every 6 m (top and bottom chords, diagonals), the deck over them, ducts
    const tr = [];
    for (let x = x0 + 3; x < x1; x += 6) {
      tr.push(this.bx([x - 0.08, H - 0.55, z0 + t], [x + 0.08, H - 0.4, z1 - t]), this.bx([x - 0.08, H - 1.75, z0 + t], [x + 0.08, H - 1.6, z1 - t]));
      for (let z = z0 + t; z < z1 - t - 1; z += 1.5) tr.push(rod([x, H - 1.6, z], [x, H - 0.55, z + 1.5], 0.04, 0.04, 6), rod([x, H - 1.6, z], [x, H - 0.55, z], 0.035, 0.035, 6));
    }
    this.add(tr, this.M.steel);
    const deck = [];
    for (let z = z0 + t; z < z1 - t; z += 0.3) deck.push(this.bx([x0 + t, H - t - 0.08, z], [x1 - t, H - t, z + 0.15]));
    this.add(deck, this.M.steel, { shadow: false });
    const duct = [];
    for (const z of [z0 + 9, z0 + 19]) {
      duct.push(rod([x0 + t, H - 2.3, z], [x1 - t, H - 2.3, z], 0.32, 0.32, 18, false));
      for (let x = x0 + 4; x < x1 - 2; x += 5) duct.push(rod([x, H - 2.6, z], [x, H - 2.9, z], 0.18, 0.12, 12));
    }
    this.add(duct, this.M.stainless);
  }

  buildMats() {
    const out = [], top = [], edge = [];
    for (const Mt of this.p.mats) {
      const [a, b, c, d] = Mt.r, h = Mt.h;
      if (h < 0.05) {
        this.add([this.bx([a, 0.01, b], [c, 0.03, d])], this.M.warmMat, { shadow: false });
        continue;
      }
      // the pads: 2 m wide, their seams (a darker strip), their covered edges rounded down to the floor
      for (let x = a; x < c - 1e-6; x += 2) {
        const xe = Math.min(c, x + 2);
        out.push(this.bx([x + 0.01, 0, b], [xe - 0.01, h - 0.02, d]));
        top.push(this.bx([x + 0.03, h - 0.02, b + 0.02], [xe - 0.03, h, d - 0.02]));
      }
      edge.push(this.bx([a, 0, d - 0.05], [c, h - 0.04, d + 0.02]), this.bx([c - 0.05, 0, b], [c + 0.02, h - 0.04, d]), this.bx([a - 0.02, 0, b], [a + 0.05, h - 0.04, d]));
    }
    this.add(out, this.M.mat);
    this.add(top, this.M.matTop);
    this.add(edge, this.M.matEdge);
  }

  buildRooms() {
    const P = this.p;
    const part = [], lock0 = [], lock1 = [], wood = [], white = [], black = [];
    for (const [k, R] of [['m', P.changing.m.room], ['w', P.changing.w.room]]) {
      const [a, b] = R;
      // its partition walls (doors through them: the voxels' carve) as panels either side of the door
      const dz = (k === 'm' ? P.nodes.chM : P.nodes.chW)[2];
      part.push(this.bx([b[0] - 0.12, 0, a[2]], [b[0], 2.8, dz - 0.5]), this.bx([b[0] - 0.12, 0, dz + 0.5], [b[0], 2.8, b[2] - (k === 'm' ? 0.3 : 0)]), this.bx([b[0] - 0.12, 2.2, dz - 0.5], [b[0], 2.8, dz + 0.5]));
      part.push(this.bx([a[0] + 0.3, 0, a[2] - 0.06], [b[0], 2.8, a[2] + 0.06]));
      // lockers along its back: a row of doors, their vents and handles
      for (let x = a[0] + 1.6; x < b[0] - 0.65; x += 0.4) {
        (k === 'm' ? lock0 : lock1).push(this.bx([x + 0.01, 0.1, a[2] + 0.15], [x + 0.39, 1.9, a[2] + 0.65]));
        black.push(this.bx([x + 0.3, 1.0, a[2] + 0.655], [x + 0.33, 1.12, a[2] + 0.67]));
      }
      // the bench, a mirror and hooks
      wood.push(this.bx([a[0] + 0.3, 0.42, a[2] + 0.2], [a[0] + 0.75, 0.47, b[2] - 0.4]));
      for (let z = a[2] + 0.5; z < b[2] - 0.5; z += 1.2) black.push(this.bx([a[0] + 0.45, 0, z], [a[0] + 0.6, 0.42, z + 0.05]));
      white.push(this.bx([a[0] + 0.31, 1.4, a[2] + 0.4], [a[0] + 0.33, 1.9, b[2] - 0.5]));
      // its sign by the door
      white.push(this.bx([b[0] + 0.005, 2.3, dz - 0.25], [b[0] + 0.02, 2.55, dz + 0.25]));
    }
    this.add(part, this.M.plaster);
    this.add(lock0, this.M.locker[0]);
    this.add(lock1, this.M.locker[1]);
    this.add(wood, this.M.oak);
    this.add(white, this.M.white);
    this.add(black, this.M.black);
    // the reception desk: a curved front in oak, a white top, the screen and the card reader
    const [ca, cb] = P.desk.counter;
    this.add([this.bx([ca[0], 0, ca[2]], [cb[0], 1.05, cb[2]])], this.M.oak);
    this.add([this.bx([ca[0] - 0.05, 1.05, ca[2] - 0.05], [cb[0] + 0.05, 1.1, cb[2] + 0.05])], this.M.white);
    const sx = (ca[0] + cb[0]) / 2;
    this.add([this.bx([sx - 0.28, 1.25, ca[2] + 0.15], [sx + 0.28, 1.6, ca[2] + 0.18])], this.M.screen, { shadow: false });
    this.add([rod([sx, 1.1, ca[2] + 0.2], [sx, 1.3, ca[2] + 0.2], 0.02), this.bx([sx + 0.6, 1.1, cb[2] - 0.3], [sx + 0.72, 1.16, cb[2] - 0.15])], this.M.black);
    // benches to rest and watch, chalk buckets at the walls' feet
    const bench = [], legs = [];
    for (const B of P.benches) {
      const s = B.s;
      bench.push(this.bx([s[0] - 0.5, 0.41, s[2] - 0.2], [s[0] + 0.5, 0.46, s[2] + 0.2]));
      legs.push(this.bx([s[0] - 0.45, 0, s[2] - 0.15], [s[0] - 0.4, 0.41, s[2] + 0.15]), this.bx([s[0] + 0.4, 0, s[2] - 0.15], [s[0] + 0.45, 0.41, s[2] + 0.15]));
    }
    this.add(bench, this.M.oak);
    this.add(legs, this.M.black);
    const bk = [], ch = [];
    for (const q of P.buckets) {
      bk.push(lathe([[0.001, 0], [0.13, 0], [0.15, 0.24], [0.14, 0.24], [0.12, 0.02], [0.001, 0.02]], 16).translate(q[0], q[1], q[2]));
      ch.push(lathe([[0.001, 0.15], [0.13, 0.17], [0.001, 0.2]], 12).translate(q[0], q[1], q[2]));
    }
    this.add(bk, this.M.bucket);
    this.add(ch, this.M.chalk, { shadow: false });
  }

  buildTraining() {
    const T = this.p.train;
    const [a, b] = T.frame;
    // the frame: posts and a beam, plywood behind the boards
    const ply = [this.bx([a[0], 0.3, a[2]], [b[0] - 3.6, 2.8, a[2] + 0.06])];
    const post = [];
    for (let x = a[0]; x <= b[0] - 3.5; x += 2.2) post.push(this.bx([x - 0.06, 0, a[2] - 0.12], [x + 0.06, 3.0, a[2]]));
    post.push(this.bx([a[0] - 0.06, 2.8, a[2] - 0.12], [b[0] - 3.5, 3.0, a[2] + 0.08]));
    this.add(ply, this.M.ply);
    this.add(post, this.M.steel);
    // hangboards (wooden blocks with their edges and pockets) over each hanging spot
    const hb = [];
    for (const H of T.hang) hb.push(this.bx([H.bar[0] - 0.3, H.bar[1] - 0.04, H.bar[2] - 0.05], [H.bar[0] + 0.3, H.bar[1] + 0.12, H.bar[2] + 0.08]));
    this.add(hb, this.M.oak);
    // the campus board: an overhanging board with its rungs
    const [ca, cb] = T.campus.board;
    const camp = new THREE.Group();
    const board = new THREE.Mesh(box(cb[0] - ca[0], 2.4, 0.04, 0, 1.2, 0), this.M.ply);
    camp.add(board);
    const rungs = [];
    for (let k = 0; k < 9; k++) rungs.push(box(cb[0] - ca[0] - 0.1, 0.025, 0.05, 0, 0.5 + k * 0.22, 0.04));
    camp.add(new THREE.Mesh(merge(rungs), this.M.oak));
    camp.position.set((ca[0] + cb[0]) / 2, 0.3, ca[2] + 0.1);
    camp.rotation.x = 20 * (Math.PI / 180);
    this.group.add(camp);
  }

  buildBar() {
    const B = this.p.bar;
    const [ca, cb] = B.counter, [ba, bb] = B.back;
    // the counter: an oak front in battens, a concrete top
    const bat = [];
    for (let x = ca[0]; x < cb[0] - 1e-6; x += 0.12) bat.push(this.bx([x + 0.01, 0, cb[2]], [x + 0.11, 1.0, cb[2] + 0.04]));
    this.add([this.bx([ca[0], 0, ca[2]], [cb[0], 1.0, cb[2]]), ...bat], this.M.oak);
    this.add([this.bx([ca[0] - 0.05, 1.0, ca[2] - 0.1], [cb[0] + 0.05, 1.06, cb[2] + 0.12])], this.M.concrete);
    // the back counter in steel, the shelves of glasses over it, the menu board
    this.add([this.bx([ba[0], 0, ba[2]], [bb[0], 0.92, bb[2]])], this.M.stainless);
    this.add([this.bx([ba[0], 1.55, ba[2] - 0.05], [ba[0] + 6, 1.58, ba[2] + 0.22]), this.bx([ba[0], 1.95, ba[2] - 0.05], [ba[0] + 6, 1.98, ba[2] + 0.22])], this.M.oak);
    const glasses = [];
    for (let k = 0; k < 24; k++) glasses.push(lathe([[0.001, 0], [0.035, 0], [0.04, 0.13], [0.036, 0.13], [0.031, 0.006], [0.001, 0.006]], 10).translate(ba[0] + 0.2 + (k % 12) * 0.45, k < 12 ? 1.58 : 1.98, ba[2] + 0.08));
    this.add(glasses, this.M.glass, { shadow: false });
    const menu = menuTexture();
    const mb = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.0), new THREE.MeshStandardMaterial({ color: 0xffffff, map: menu ?? null, roughness: 0.9, emissive: 0xffffff, emissiveMap: menu ?? null, emissiveIntensity: menu ? 0.25 : 0 }));
    mb.position.set(ba[0] + 7.6, 2.3, ba[2] - 0.02 + 0.03);
    this.group.add(mb);
    // the espresso machine (two group heads, the steam wand, cups on top) and its grinder
    const cx = B.coffee[0], cz = ba[2] + 0.35;
    this.add([this.bx([cx - 0.4, 0.92, cz - 0.25], [cx + 0.4, 1.35, cz + 0.2])], this.M.stainless);
    this.add([this.bx([cx - 0.4, 1.35, cz - 0.25], [cx + 0.4, 1.4, cz + 0.2]), rod([cx - 0.18, 1.12, cz + 0.2], [cx - 0.18, 1.12, cz + 0.32], 0.04), rod([cx + 0.18, 1.12, cz + 0.2], [cx + 0.18, 1.12, cz + 0.32], 0.04), rod([cx + 0.33, 1.25, cz + 0.2], [cx + 0.38, 1.0, cz + 0.3], 0.008)], this.M.black);
    this.add([lathe([[0.001, 0], [0.08, 0], [0.06, 0.3], [0.1, 0.42], [0.001, 0.42]], 14).translate(cx - 0.75, 0.92, cz)], this.M.black);
    // the beer tap: a chrome tower, three handles, the drip tray
    const tx = B.tap[0], tz = ca[2] - 0.15;
    this.add([rod([tx, 1.06, tz], [tx, 1.42, tz], 0.04), rod([tx - 0.22, 1.38, tz], [tx + 0.22, 1.38, tz], 0.035), this.bx([tx - 0.3, 1.06, tz - 0.12], [tx + 0.3, 1.09, tz + 0.08])], this.M.stainless);
    const handles = [];
    for (const dx of [-0.16, 0, 0.16]) handles.push(rod([tx + dx, 1.38, tz + 0.04], [tx + dx, 1.6, tz + 0.05], 0.014, 0.02, 8));
    this.add(handles, this.M.black);
    // the drinks fridge: glass door, rows of bottles lit inside
    const fx = B.fridge[0];
    this.add([this.bx([fx - 0.4, 0, ba[2]], [fx + 0.4, 2.0, bb[2]])], this.M.stainless);
    const lit = new THREE.MeshStandardMaterial({ color: 0x223, emissive: 0xdfefff, emissiveIntensity: 0.35, roughness: 0.2 });
    this.add([this.bx([fx - 0.34, 0.15, bb[2] + 0.001], [fx + 0.34, 1.9, bb[2] + 0.01])], lit, { shadow: false });
    const bottles = [[], [], []];
    for (let r = 0; r < 5; r++)
      for (let k = 0; k < 7; k++) bottles[(r + k) % 3].push(lathe([[0.001, 0], [0.032, 0], [0.032, 0.17], [0.012, 0.23], [0.012, 0.27], [0.001, 0.27]], 8).translate(fx - 0.3 + k * 0.1, 0.22 + r * 0.34, bb[2] + 0.07));
    const bc = [0x2f7a3a, 0xc9a227, 0x8a2a2a];
    bottles.forEach((g, k) => this.add(g, new THREE.MeshStandardMaterial({ color: bc[k], roughness: 0.2, metalness: 0.1 }), { shadow: false }));
    // the glass washer and the sink
    this.add([this.bx([B.sink[0] - 0.35, 0.92, bb[2] - 0.55], [B.sink[0] + 0.35, 0.94, bb[2] - 0.05])], this.M.black);
    // the tables, their chairs, stools along the counter
    const top = [], leg = [], seat = [];
    for (const T of this.p.tables) {
      const [x, y, z] = T.c;
      top.push(this.bx([x - 0.4, y - 0.04, z - 0.4], [x + 0.4, y, z + 0.4]));
      leg.push(rod([x, 0, z], [x, y - 0.04, z], 0.035, 0.035, 8), lathe([[0.001, 0], [0.25, 0], [0.22, 0.03], [0.001, 0.03]], 16).translate(x, 0, z));
      for (const s of T.seats) {
        seat.push(this.bx([s[0] - 0.21, 0.44, s[2] - 0.21], [s[0] + 0.21, 0.47, s[2] + 0.21]));
        // (its back: a thin panel behind the seat, across it)
        const bx = s[0] - s[3] * 0.2, bz = s[2] - s[4] * 0.2, ax = Math.abs(s[4]) * 0.2 + Math.abs(s[3]) * 0.015, az = Math.abs(s[3]) * 0.2 + Math.abs(s[4]) * 0.015;
        seat.push(this.bx([bx - ax, 0.55, bz - az], [bx + ax, 0.88, bz + az]));
        leg.push(rod([bx - Math.abs(s[4]) * 0.18, 0.44, bz - Math.abs(s[3]) * 0.18], [bx - Math.abs(s[4]) * 0.18, 0.56, bz - Math.abs(s[3]) * 0.18], 0.012, 0.012, 5), rod([bx + Math.abs(s[4]) * 0.18, 0.44, bz + Math.abs(s[3]) * 0.18], [bx + Math.abs(s[4]) * 0.18, 0.56, bz + Math.abs(s[3]) * 0.18], 0.012, 0.012, 5));
        for (const [dx, dz] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) leg.push(rod([s[0] + dx, 0, s[2] + dz], [s[0] + dx, 0.44, s[2] + dz], 0.012, 0.012, 5));
      }
    }
    this.add(top, this.M.oak);
    this.add(leg, this.M.black);
    this.add(seat, this.M.ply);
  }

  /** Beyond the front glass: the pavement, the avenue, the buildings over the road (their windows lit at dusk). */
  buildCity() {
    const { W, D } = this.p;
    const z1 = D / 2;
    this.add([this.bx([-W / 2 - 30, -0.02, z1], [W / 2 + 30, 0, z1 + 5])], this.M.pave, { shadow: false });
    this.add([this.bx([-W / 2 - 60, -0.04, z1 + 5], [W / 2 + 60, -0.02, z1 + 21])], this.M.asphalt, { shadow: false });
    const lines = [];
    for (let x = -W / 2 - 60; x < W / 2 + 60; x += 6) lines.push(this.bx([x, -0.015, z1 + 12.9], [x + 3, -0.01, z1 + 13.1]));
    this.add(lines, this.M.white, { shadow: false });
    this.add([this.bx([-W / 2 - 60, -0.02, z1 + 21], [W / 2 + 60, 0.12, z1 + 25])], this.M.pave, { shadow: false });
    for (let k = 0; k < 7; k++) {
      const w = 14 + (k % 3) * 4, h = 14 + ((k * 7) % 5) * 4;
      const x = -W / 2 - 40 + k * 20;
      const tex = facadeTexture(k + 3);
      const m = new THREE.MeshStandardMaterial({ color: 0xffffff, map: tex ?? null, emissive: 0xffffff, emissiveMap: tex ?? null, emissiveIntensity: tex ? 0.35 : 0, roughness: 0.85 });
      // (a box with its UVs: the façade's windows mapped on its faces)
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, 10).translate(x, h / 2, z1 + 30), m);
      b.receiveShadow = true;
      this.group.add(b);
    }
    // street lights along the far pavement
    const pole = [];
    for (let x = -W / 2 - 30; x < W / 2 + 30; x += 18) pole.push(rod([x, 0, z1 + 22], [x, 7, z1 + 22], 0.07, 0.05), rod([x, 7, z1 + 22], [x, 7.2, z1 + 20.5], 0.04));
    this.add(pole, this.M.black);
  }

  buildLights() {
    // LED high-bays in rows (emissive discs), a few real lights by the quality (they cost per pixel)
    const disc = [];
    for (const q of this.p.lights) {
      disc.push(lathe([[0.001, 0], [0.3, 0], [0.26, 0.12], [0.001, 0.14]], 18).translate(q[0], q[1] - 0.1, q[2]));
    }
    this.add(disc, this.M.black, { shadow: false });
    const glow = [];
    for (const q of this.p.lights) glow.push(lathe([[0.001, 0], [0.27, 0], [0.001, 0.005]], 18).translate(q[0], q[1] - 0.11, q[2]));
    this.add(glow, this.M.led, { shadow: false });
    const n = LIVE.crowdNear >= 1.5 ? 6 : 3;
    const pick = this.p.lights.filter((_, k) => k % Math.ceil(this.p.lights.length / n) === 1).slice(0, n);
    for (const q of pick) {
      const L = new RigPointLight(0xfff1dc, 60, 28, 1.6);
      L.position.set(q[0], q[1] - 0.6, q[2]);
      this.group.add(L);
    }
    const hemi = new THREE.HemisphereLight(0xfff6ea, 0x6f6a62, 0.6);
    hemi.position.set(0, this.p.H - 1, 0);
    this.group.add(hemi);
  }

  // ------------------------------------------------------------ what moves

  buildLife() {
    // the drinks: a coffee cup (and saucer), a pint glass (beer in it), a bottle, a mug of tea; the tray
    const cup = merge([lathe([[0.001, 0], [0.04, 0], [0.047, 0.08], [0.044, 0.08], [0.037, 0.006], [0.001, 0.006]], 12), ring(0.022, 0.005, 10, 4).rotateZ(Math.PI / 2).translate(0.05, 0.045, 0), lathe([[0.001, -0.005], [0.075, -0.005], [0.075, 0], [0.001, 0.002]], 14)]);
    const pint = lathe([[0.001, 0], [0.034, 0], [0.042, 0.16], [0.039, 0.16], [0.031, 0.008], [0.001, 0.008]], 12);
    const beer = lathe([[0.001, 0.008], [0.031, 0.008], [0.038, 0.13], [0.001, 0.13]], 12);
    const foam = lathe([[0.001, 0.13], [0.038, 0.13], [0.039, 0.15], [0.001, 0.152]], 12);
    const bottle = lathe([[0.001, 0], [0.032, 0], [0.032, 0.17], [0.012, 0.23], [0.012, 0.27], [0.001, 0.27]], 10);
    const tray = lathe([[0.001, 0], [0.2, 0], [0.21, 0.02], [0.2, 0.02], [0.001, 0.005]], 18);
    const mk = (geos, mats) => {
      const g = new THREE.Group();
      geos.forEach((q, k) => g.add(new THREE.Mesh(q, mats[k])));
      g.visible = false;
      this.group.add(g);
      return g;
    };
    const glassM = new THREE.MeshStandardMaterial({ color: 0xdfe8ea, roughness: 0.05, transparent: true, opacity: 0.35, depthWrite: false });
    const beerM = new THREE.MeshStandardMaterial({ color: 0xd99a1c, roughness: 0.15, transparent: true, opacity: 0.85 });
    this.drinkKinds = {
      coffee: () => mk([cup], [this.M.white]),
      tea: () => mk([cup], [new THREE.MeshStandardMaterial({ color: 0x2e5f8a, roughness: 0.35 })]),
      beer: () => mk([pint, beer, foam], [glassM, beerM, this.M.white]),
      soda: () => mk([bottle], [new THREE.MeshStandardMaterial({ color: 0xc9a227, roughness: 0.15, transparent: true, opacity: 0.8 })]),
      water: () => mk([bottle], [new THREE.MeshStandardMaterial({ color: 0x9cc7d8, roughness: 0.1, transparent: true, opacity: 0.6 })]),
      tray: () => mk([tray], [this.M.black]),
    };
    this.drinks = new Map();
    // the people's gear: a chalk bag at the back of the waist, a harness (its belt and leg loops, the belay loop)
    this.gearGeo = {
      bag: lathe([[0.001, 0], [0.06, 0], [0.065, 0.14], [0.055, 0.16], [0.001, 0.16]], 12),
      belt: ring(0.19, 0.02, 24, 5),
      loop: ring(0.085, 0.014, 16, 4),
    };
    this.gearMat = { bag: [new THREE.MeshStandardMaterial({ color: 0x9a2f3a, roughness: 0.9 }), new THREE.MeshStandardMaterial({ color: 0x2a6a4a, roughness: 0.9 }), new THREE.MeshStandardMaterial({ color: 0x3a3a46, roughness: 0.9 })], harness: new THREE.MeshStandardMaterial({ color: 0x2b2f3a, roughness: 0.7 }), loop: new THREE.MeshStandardMaterial({ color: 0xd8b12a, roughness: 0.6 }) };
    this.gear = new Map();
    // chalk dust: a few hundred motes, puffed where a hand goes into a bag and round the climbers, drifting, settling
    const N = Math.round(260 * Math.max(0.5, LIVE.crowdNear ?? 1));
    this.dust = { n: N, p: new Float32Array(N * 3), v: new Float32Array(N * 3), life: new Float32Array(N), k: 0 };
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.BufferAttribute(this.dust.p, 3));
    this.dustPts = new THREE.Points(dg, new THREE.PointsMaterial({ color: 0xf4f2ec, size: 0.035, transparent: true, opacity: 0.55, depthWrite: false, sizeAttenuation: true, map: canvasOf(32, 32, (x) => { const g = x.createRadialGradient(16, 16, 0, 16, 16, 16); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 32, 32); }) }));
    this.dustPts.frustumCulled = false;
    this.group.add(this.dustPts);
  }

  toL(q) {
    const O = this.pr.p ?? [0, 0, 0];
    const a = this.pr.heading ?? 0, c = Math.cos(a), s = Math.sin(a);
    const dx = q[0] - O[0], dz = q[2] - O[2];
    return [c * dx - s * dz, q[1] - O[1], s * dx + c * dz];
  }
  /** Where a man's right hand is with a drink (before him at chest height, or at his mouth). */
  handOf(e, up = 1.02, fwd = 0.3, side = -0.17) {
    const f = [Math.sin(e.yaw), Math.cos(e.yaw)], r = [Math.cos(e.yaw), -Math.sin(e.yaw)];
    return [e.p[0] + f[0] * fwd + r[0] * side, e.p[1] + up, e.p[2] + f[1] * fwd + r[1] * side];
  }

  update(dt) {
    this.t += dt;
    if (this.p.part === 'outside') return;
    const G = this.G;
    if (!G) return;
    // (the climbers' detail by the camera: sim/climbGym.js climbLod)
    if (lod.cam) G.focus = lod.cam.slice();
    const head = this.pr.heading ?? 0;
    // the drinks where they are: made on the back counter, carried, on the tables, the empties on the tray
    const seen = new Set();
    for (const D of G.drinks ?? []) {
      if (D.state === 'ordered' || D.state === 'clean') continue;
      let g = this.drinks.get(D);
      if (!g) this.drinks.set(D, (g = this.drinkKinds[D.kind]?.() ?? this.drinkKinds.coffee()));
      seen.add(D);
      let p = D.p;
      if (D.by && (D.state === 'held' || D.state === 'carried')) p = this.handOf(D.by);
      if (D.state === 'tray' && D.by) p = this.handOf(D.by, 1.08, 0.32, 0);
      if (!p) {
        g.visible = false;
        continue;
      }
      g.visible = true;
      g.position.set(...this.toL(p));
      g.rotation.y = (D.by?.yaw ?? 0) - head;
      // (an empty: the beer gone from the glass)
      if (D.kind === 'beer' && g.children[1]) g.children[1].scale.y = D.state === 'empty' || D.state === 'tray' ? 0.05 : Math.max(0.15, D.level ?? 1);
    }
    for (const [D, g] of this.drinks)
      if (!seen.has(D)) {
        this.group.remove(g);
        this.drinks.delete(D);
      }
    // the bartender's tray when he collects
    const bar = G.staff?.bar?.e;
    if (bar) {
      this.tray ??= this.drinkKinds.tray();
      this.tray.visible = bar.carry === 'tray';
      if (this.tray.visible) this.tray.position.set(...this.toL(this.handOf(bar, 1.05, 0.32, 0)));
    }
    // their gear: the chalk bag at the back of the waist, the harness on the roped
    const gseen = new Set();
    const cam = lod.cam;
    for (const P of G.people ?? []) {
      const e = P.e;
      if (!e?.gear) continue;
      // (only near the camera: a chalk bag 20 m off is a pixel)
      if (cam && Math.hypot(e.p[0] - cam[0], e.p[1] - cam[1], e.p[2] - cam[2]) > 22) continue;
      let g = this.gear.get(e);
      if (!g) {
        g = new THREE.Group();
        const bag = new THREE.Mesh(this.gearGeo.bag, this.gearMat.bag[P.id % 3]);
        bag.position.set(0, -0.08, -0.17);
        g.add(bag);
        if (e.gear.harness) {
          const belt = new THREE.Mesh(this.gearGeo.belt, this.gearMat.harness);
          belt.scale.set(1, 1, 0.82);
          g.add(belt);
          for (const s of [-1, 1]) {
            const lp = new THREE.Mesh(this.gearGeo.loop, this.gearMat.harness);
            lp.position.set(0.09 * s, -0.16, 0.01);
            lp.rotation.z = 0.25 * s;
            g.add(lp);
          }
          const bl = new THREE.Mesh(this.gearGeo.loop, this.gearMat.loop);
          bl.scale.setScalar(0.4);
          bl.rotation.x = Math.PI / 2;
          bl.position.set(0, -0.07, 0.15);
          g.add(bl);
        }
        this.group.add(g);
        this.gear.set(e, g);
      }
      gseen.add(e);
      // (his hips: the climb's pose on the wall, else standing, seated, hanging)
      const hips = e.onRock?.pose?.hips ?? [e.p[0], e.p[1] + (e.anim === 'sitChair' || e.anim === 'talkSit' ? 0.5 : 0.98), e.p[2]];
      g.position.set(...this.toL(hips));
      g.rotation.y = (e.onRock?.pose?.yaw ?? e.yaw) - head;
    }
    for (const [e, g] of this.gear)
      if (!gseen.has(e)) {
        this.group.remove(g);
        this.gear.delete(e);
      }
    this.stepDust(dt, G);
  }

  /** Chalk dust: puffs where a hand goes into the bag and off the climbers' hands, drifting down and settling. */
  stepDust(dt, G) {
    const D = this.dust;
    const puff = (p, n, s = 0.25) => {
      for (let k = 0; k < n; k++) {
        const i = D.k++ % D.n;
        const q = this.toL(p);
        D.p.set([q[0] + (Math.random() - 0.5) * 0.15, q[1] + (Math.random() - 0.5) * 0.15, q[2] + (Math.random() - 0.5) * 0.15], i * 3);
        D.v.set([(Math.random() - 0.5) * s, Math.random() * s * 0.6, (Math.random() - 0.5) * s], i * 3);
        D.life[i] = 4 + Math.random() * 5;
      }
    };
    for (const P of G.people ?? []) {
      const e = P.e;
      if (!e) continue;
      if (e.anim === 'chalkUp' && Math.random() < dt * 6) puff(this.handOf(e, 1.0, 0.1, 0), 2);
      const pose = e.onRock?.pose;
      if (pose?.hands && Math.random() < dt * 1.5) puff(Math.random() < 0.5 ? pose.hands.L ?? pose.hips : pose.hands.R ?? pose.hips, 1, 0.12);
      if (e.anim === 'hang' && Math.random() < dt * 2) puff(this.handOf(e, 2.2, 0.05, 0), 1, 0.1);
    }
    for (let i = 0; i < D.n; i++) {
      if (D.life[i] <= 0) {
        D.p[i * 3 + 1] = -50;
        continue;
      }
      D.life[i] -= dt;
      const j = i * 3;
      // (air drag; a slow fall: fine dust settles at a few cm a second)
      D.v[j] *= 1 - 1.5 * dt;
      D.v[j + 2] *= 1 - 1.5 * dt;
      D.v[j + 1] = D.v[j + 1] * (1 - 1.5 * dt) - 0.04 * dt;
      D.p[j] += D.v[j] * dt + Math.sin(this.t * 0.7 + i) * 0.01 * dt;
      D.p[j + 1] += D.v[j + 1] * dt;
      D.p[j + 2] += D.v[j + 2] * dt;
    }
    this.dustPts.geometry.attributes.position.needsUpdate = true;
  }
}
