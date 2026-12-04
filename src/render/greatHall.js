import * as THREE from 'three';
import { material } from './pbr.js';
import { F_BURNING } from '../sim/world.js';
import { box, beam, rod, lathe, lump, ring, merge, clean } from './villageKit.js';
import { RigPointLight } from './lightRig.js';
import { adaptFlame } from './flameLook.js';

/**
 * The castle's great hall drawn (models/greatHall.js; the feast: sim/feast.js; PLAN3 BT), in the
 * castle's frame (the prop's place and heading are the castle's):
 *
 *  - its inside: ashlar wall faces round the windows and the door, a moulded string course, a
 *    flagged floor, the hammer-beam roof (principals, hammer beams on stone corbels with their
 *    curved braces, hammer posts, arch braces to the collars, purlins, the ridge, common rafters and
 *    the boards over them), the fireplace (a hooded stone chimney piece, its jambs and lintel, a
 *    fire-back, firedogs), leaded glass in the lancets with the night behind;
 *  - its furniture, tied to its voxels (charring as they char, gone as they burn: tables of boards
 *    on trestles, benches, the dais's boards and its step, the high table under a white cloth, the
 *    throne (a tall carved back, finials gilded, a red cushion) under the cloth of estate);
 *  - tapestries (woven pictures: a hunt in a millefleur field, a lion, a border), tied to their
 *    voxels as well (they scorch, catch and burn away); banners hanging from the purlins;
 *  - the chandeliers (iron hoops on chains: the candles are the fire simulation's, drawn by
 *    render/torches.js), candlesticks and the feast on the tables (platters with a roast boar,
 *    fowl, bread, goblets, jugs);
 *  - the feast's people's things: the dish or jug a servant carries, the lute and the tabor, and
 *    the jester's fire: three torches on their arcs, the poi on their chains, the breath's
 *    billowing flame (each where sim/feast.js has it), a warm light on him.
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
    this.M = {
      ashlar: material('stoneAshlar', { scale: 0.45, moss: 0.15, color: [1.02, 0.98, 0.92] }),
      carved: material('stoneAshlar', { scale: 0.22, moss: 0.1, color: [1.06, 1.02, 0.96] }),
      paving: material('paving', { scale: 0.7, color: [0.92, 0.88, 0.82] }),
      beam: material('timberBeam', { scale: 0.5, color: [0.62, 0.5, 0.4] }),
      boards: material('timberPlanks', { scale: 0.4, color: [0.7, 0.6, 0.5] }),
      oak: material('timberBeam', { scale: 0.4, color: [0.72, 0.56, 0.42], space: 'object' }),
      iron: material('wroughtIron', { scale: 0.5 }),
      gold: new THREE.MeshStandardMaterial({ color: 0xd8a640, metalness: 0.9, roughness: 0.3 }),
      linen: new THREE.MeshStandardMaterial({ color: 0xece6d6, roughness: 0.85 }),
      red: new THREE.MeshStandardMaterial({ color: 0x8a1018, roughness: 0.7 }),
      soot: new THREE.MeshStandardMaterial({ color: 0x0c0a08, roughness: 1 }),
      glass: new THREE.MeshStandardMaterial({ color: 0x1e3046, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.6, emissive: 0x070c18 }),
    };
    this.buildShell();
    this.buildRoof();
    this.buildFireplace();
    this.buildFurniture();
    this.buildTapestries();
    this.buildLights();
    this.buildFeast();
    this.bindVoxels();
  }

  get F() {
    return (this.world?.feasts ?? []).find((f) => f.owner === this.pr.owner) ?? null;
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

  // ------------------------------------------------------------ the shell

  buildShell() {
    const { x0, x1, z0, z1, H, front, back, doorX, wt } = this.p;
    const e = 0.02; // (a little inside the voxels' faces)
    const geos = [];
    // a wall face along x at z, inward normal nz, with holes [[a, b, y0, y1]]
    const faceX = (z, nz, holes) => {
      const cuts = [x0, ...holes.flatMap((q) => [q[0], q[1]]), x1].sort((a, b) => a - b);
      const zz = z + nz * e;
      const t = 0.04;
      for (let k = 0; k < cuts.length - 1; k++) {
        const a = cuts[k], b = cuts[k + 1];
        const hole = holes.find((q) => Math.abs(q[0] - a) < 1e-6 && Math.abs(q[1] - b) < 1e-6);
        if (!hole) geos.push(box(b - a, H, t, (a + b) / 2, H / 2, zz + nz * t * 0.5 * -1 + nz * t / 2));
        else {
          if (hole[2] > 0) geos.push(box(b - a, hole[2], t, (a + b) / 2, hole[2] / 2, zz));
          geos.push(box(b - a, H - hole[3], t, (a + b) / 2, (H + hole[3]) / 2, zz));
        }
      }
    };
    faceX(z1, -1, [...front.map((x) => [x - 0.35, x + 0.35, 2.2, 5.2]), [doorX - 0.75, doorX + 0.75, 0, 3.0]].sort((a, b) => a[0] - b[0]));
    faceX(z0, 1, back.map((x) => [x - 0.35, x + 0.35, 3.0, 5.4]));
    for (const [x, nx] of [[x0, 1], [x1, -1]]) geos.push(box(0.04, H, z1 - z0, x + nx * (e + 0.02), H / 2, (z0 + z1) / 2));
    this.add(geos, this.M.ashlar);
    // the string course under the wall plate, the plinth along the floor
    const course = [];
    for (const [z, nz] of [[z0, 1], [z1, -1]]) {
      course.push(box(x1 - x0, 0.16, 0.12, (x0 + x1) / 2, H - 0.3, z + nz * 0.06));
      course.push(box(x1 - x0, 0.22, 0.08, (x0 + x1) / 2, 0.11, z + nz * 0.04));
    }
    for (const [x, nx] of [[x0, 1], [x1, -1]]) course.push(box(0.12, 0.16, z1 - z0, x + nx * 0.06, H - 0.3, (z0 + z1) / 2));
    this.add(course, this.M.carved);
    // window reveals (splayed jambs) and their leaded glass with the night behind; the door
    const glass = [], lead = [], reveal = [];
    const lancet = (x, z, nz, y0, y1, depth) => {
      glass.push(box(0.68, y1 - y0, 0.01, x, (y0 + y1) / 2, z - nz * depth * 0.6));
      for (let y = y0 + 0.25; y < y1; y += 0.25) lead.push(box(0.68, 0.012, 0.012, x, y, z - nz * depth * 0.6 + nz * 0.01));
      for (const dx of [-0.17, 0, 0.17]) lead.push(box(0.012, y1 - y0, 0.012, x + dx, (y0 + y1) / 2, z - nz * depth * 0.6 + nz * 0.01));
      for (const s of [-1, 1]) reveal.push(box(0.08, y1 - y0, depth, x + s * 0.39, (y0 + y1) / 2, z - nz * depth / 2));
      reveal.push(box(0.86, 0.1, depth + 0.1, x, y0 - 0.05, z - nz * depth / 2));
      // its pointed head
      reveal.push(new THREE.CylinderGeometry(0.43, 0.43, depth, 3, 1).rotateX(Math.PI / 2).rotateZ(Math.PI / 2).translate(x, y1 + 0.18, z - nz * depth / 2));
    };
    for (const x of front) lancet(x, z1, -1, 2.2, 5.2, wt);
    for (const x of back) lancet(x, z0, 1, 3.0, 5.4, this.p.standalone ? wt : this.p.T + wt);
    this.add(glass, this.M.glass, { shadow: false });
    this.add(lead, this.M.iron, { shadow: false });
    this.add(reveal.map(clean), this.M.carved);
    // the floor: great flags
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, 0.012, (z0 + z1) / 2), this.M.paving);
    fl.receiveShadow = true;
    this.group.add(fl);
    // the door: two oak leaves standing open, iron straps
    const door = [];
    for (const s of [-1, 1]) door.push(box(0.06, 2.9, 0.72, doorX + s * 0.8, 1.45, z1 - 0.42));
    this.add(door, this.M.oak);
  }

  buildRoof() {
    const { x0, x1, z0, z1, H, ridge, zm } = this.p;
    const half = (z1 - z0) / 2;
    const rise = ridge - H;
    const yAt = (z) => H + rise * (1 - Math.abs(z - zm) / (half + 0.6));
    const beams = [], boards = [], corb = [];
    const n = Math.max(4, Math.round((x1 - x0) / 2.6));
    for (let k = 0; k <= n; k++) {
      const x = x0 + 0.25 + ((x1 - x0 - 0.5) * k) / n;
      for (const s of [-1, 1]) {
        const zw = zm + s * half;
        const zh = zw - s * 1.15; // the hammer beam's end
        // principal rafter, hammer beam (on its corbel), hammer post, the curved brace under the beam
        beams.push(beam([x, H + 0.05, zw], [x, ridge - 0.15, zm], 0.24, 0.3, 0.02));
        beams.push(beam([x, H - 0.05, zw + s * 0.05], [x, H - 0.05, zh], 0.26, 0.28, 0.02));
        beams.push(beam([x, H - 0.15, zh], [x, yAt(zh) - 0.1, zh], 0.22, 0.22, 0.02));
        const br = [];
        for (let i = 0; i <= 6; i++) {
          const u = i / 6;
          br.push([x, H - 1.6 + 1.55 * Math.sin((u * Math.PI) / 2), zw - s * 1.1 * (1 - Math.cos((u * Math.PI) / 2))]);
        }
        for (let i = 0; i < 6; i++) beams.push(beam(br[i], br[i + 1], 0.16, 0.18, 0.01));
        // the arch brace from the hammer post up to the collar
        const ac = [];
        for (let i = 0; i <= 6; i++) {
          const u = i / 6;
          ac.push([x, yAt(zh) - 0.2 + (ridge - 1.1 - yAt(zh) + 0.2) * Math.sin((u * Math.PI) / 2), zh - s * (Math.abs(zh - zm) - 0.6) * (1 - Math.cos((u * Math.PI) / 2))]);
        }
        for (let i = 0; i < 6; i++) beams.push(beam(ac[i], ac[i + 1], 0.16, 0.2, 0.01));
        // a carved angel? an end boss on the hammer beam
        beams.push(lathe([[0.001, 0], [0.11, 0.05], [0.09, 0.2], [0.001, 0.28]], 10).translate(x, H - 0.45, zh));
        corb.push(box(0.36, 0.5, 0.3, x, H - 1.75, zw - s * 0.15));
      }
      beams.push(beam([x, ridge - 1.1, zm - 0.62], [x, ridge - 1.1, zm + 0.62], 0.2, 0.24, 0.02)); // the collar
    }
    // purlins and the ridge, the common rafters, the boards over them
    for (const s of [-1, 1])
      for (const u of [0.3, 0.65]) {
        const z = zm + s * (half + 0.3) * (1 - u);
        beams.push(beam([x0, yAt(z) - 0.12, z], [x1, yAt(z) - 0.12, z], 0.18, 0.22, 0.015));
      }
    beams.push(beam([x0, ridge - 0.2, zm], [x1, ridge - 0.2, zm], 0.2, 0.26, 0.015));
    for (let x = x0 + 0.2; x < x1; x += 0.45)
      for (const s of [-1, 1]) boards.push(beam([x, H + 0.15, zm + s * (half + 0.2)], [x, ridge - 0.02, zm], 0.08, 0.1, 0.005));
    // the boards over the rafters: each pitch a quad from the wall plate up to the ridge (seen from below)
    for (const s of [-1, 1]) {
      const ze = zm + s * (half + 0.6), y0 = H + 0.2, y1 = ridge + 0.02;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([x0, y0, ze, x1, y0, ze, x1, y1, zm, x0, y0, ze, x1, y1, zm, x0, y1, zm], 3));
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, this.M.boards);
      m.material.side = THREE.DoubleSide;
      m.receiveShadow = true;
      this.group.add(m);
    }
    this.add(beams, this.M.beam);
    this.add(boards, this.M.beam, { shadow: false });
    this.add(corb, this.M.carved);
    // banners from the lower purlins, over the long tables
    this.banners = [];
    let k = 0;
    for (const s of [-1, 1])
      for (let i = 0; i < 3; i++) {
        const x = x0 + 2.2 + i * ((x1 - x0 - 4.5) / 2);
        const z = zm + s * (half + 0.3) * 0.7 - s * 0.3;
        const tex = bannerTexture(k++);
        const g = new THREE.PlaneGeometry(0.62, 1.7, 1, 6).translate(0, -0.85, 0);
        // the swallow tail
        const pa = g.attributes.position;
        for (let v = 0; v < pa.count; v++) if (pa.getY(v) < -1.69 && Math.abs(pa.getX(v)) < 0.01) pa.setY(v, -1.35);
        const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tex ?? null, color: tex ? 0xffffff : 0x7a1015, side: THREE.DoubleSide, roughness: 0.85 }));
        m.position.set(x, yAt(z) - 0.35, z);
        m.rotation.y = Math.PI / 2;
        m.castShadow = true;
        this.group.add(m);
        this.group.add(this.mesh(rod([x, yAt(z) - 0.33, z - 0.38], [x, yAt(z) - 0.33, z + 0.38], 0.02, 0.02, 6), this.M.oak));
        this.banners.push(m);
      }
  }

  mesh(g, mat) {
    const m = new THREE.Mesh(g, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }

  buildFireplace() {
    const { x0, zm, H } = this.p;
    const st = [];
    // the jambs (moulded), the lintel, the hood sloping back to the breast, a shelf
    for (const s of [-1, 1]) st.push(box(0.22, 1.6, 0.26, x0 + 0.9, 0.8, zm + s * 1.0), box(0.3, 0.12, 0.34, x0 + 0.92, 0.06, zm + s * 1.0), box(0.3, 0.14, 0.34, x0 + 0.92, 1.56, zm + s * 1.0));
    st.push(box(0.28, 0.32, 2.4, x0 + 0.92, 1.76, zm));
    st.push(box(0.36, 0.1, 2.6, x0 + 0.96, 1.96, zm));
    const hood = new THREE.CylinderGeometry(0.01, 1, 1, 4, 1).rotateY(Math.PI / 4);
    hood.scale(0.62, 1.6, 1.85).translate(x0 + 0.62, 2.85, zm);
    st.push(clean(hood));
    st.push(box(0.84, H - 3.6, 2.2, x0 + 0.42, 3.6 + (H - 3.6) / 2, zm));
    this.add(st, this.M.carved);
    // the fire-back (sooted), the hearth stone, firedogs
    this.add([box(0.02, 1.4, 1.7, x0 + 0.03, 0.7, zm)], this.M.soot, { shadow: false });
    const dogs = [];
    for (const s of [-1, 1]) dogs.push(beam([x0 + 0.15, 0.1, zm + s * 0.45], [x0 + 0.8, 0.1, zm + s * 0.45], 0.04, 0.04, 0.004), rod([x0 + 0.78, 0, zm + s * 0.45], [x0 + 0.78, 0.38, zm + s * 0.45], 0.022, 0.018, 8), lathe([[0.001, 0], [0.04, 0.02], [0.001, 0.08]], 8).translate(x0 + 0.78, 0.38, zm + s * 0.45));
    this.add(dogs, this.M.iron);
  }

  // ------------------------------------------------------------ what burns: tied to its voxels

  buildFurniture() {
    const { x1, z0, z1, zm, dx0, dY, throneX, tx0, tx1, tN, tS } = this.p;
    const oak = () => material('timberBeam', { scale: 0.4, color: [0.72, 0.56, 0.42], space: 'object' });
    const linen = () => this.M.linen.clone(), red = () => this.M.red.clone();
    const piece = (geos, mat, bx) => {
      const m = this.add(geos, mat());
      if (m) this.bound.push({ m, box: bx, base: m.material.userData?.pbrUniforms?.uPbrTint?.value?.clone?.() ?? m.material.color?.clone?.() });
      return m;
    };
    // the long tables: boards on trestles; their benches
    for (const [za, zb] of [tN, tS]) {
      const g = [box(tx1 - tx0, 0.06, zb - za, (tx0 + tx1) / 2, 0.74, (za + zb) / 2)];
      for (const x of [tx0 + 0.4, (tx0 + tx1) / 2, tx1 - 0.4]) g.push(beam([x, 0, za + 0.15], [x, 0.71, (za + zb) / 2], 0.08, 0.06), beam([x, 0, zb - 0.15], [x, 0.71, (za + zb) / 2], 0.08, 0.06), box(0.08, 0.06, zb - za - 0.1, x, 0.68, (za + zb) / 2));
      g.push(beam([tx0 + 0.4, 0.25, (za + zb) / 2], [tx1 - 0.4, 0.25, (za + zb) / 2], 0.06, 0.06));
      piece(g, oak, [[tx0, 0, za], [tx1, 0.8, zb]]);
    }
    for (const z of [z0 + 0.46, z1 - 0.46]) {
      const g = [box(tx1 - tx0, 0.06, 0.34, (tx0 + tx1) / 2, 0.43, z)];
      for (const x of [tx0 + 0.3, (tx0 + tx1) / 2, tx1 - 0.3]) g.push(box(0.06, 0.4, 0.3, x, 0.2, z));
      piece(g, oak, [[tx0, 0, z - 0.2], [tx1, 0.5, z + 0.2]]);
    }
    // the dais: boards, a step along its front, the high table under its cloth
    const d = [box(x1 - dx0, 0.05, z1 - z0, (dx0 + x1) / 2, dY - 0.025, zm), box(x1 - dx0, dY - 0.05, 0.04, (dx0 + x1) / 2, (dY - 0.05) / 2, z1 - 0.02), box(0.04, dY, z1 - z0, dx0 + 0.02, dY / 2, zm), box(0.3, 0.22, z1 - z0 - 0.4, dx0 - 0.15, 0.11, zm)];
    for (let z = z0 + 0.2; z < z1; z += 0.3) d.push(box(x1 - dx0, 0.006, 0.008, (dx0 + x1) / 2, dY + 0.003, z));
    piece(d, oak, [[dx0, 0, z0], [x1, dY, z1]]);
    const tz0 = z0 + 1.2, tz1 = z1 - 1.2;
    const ht = [box(0.65, 0.06, tz1 - tz0, dx0 + 0.625, dY + 0.75, zm)];
    for (const z of [tz0 + 0.2, tz1 - 0.2]) ht.push(box(0.5, 0.72, 0.08, dx0 + 0.625, dY + 0.36, z));
    piece(ht, oak, [[dx0 + 0.3, dY, tz0], [dx0 + 0.95, dY + 0.8, tz1]]);
    piece([box(0.71, 0.012, tz1 - tz0 + 0.08, dx0 + 0.625, dY + 0.786, zm), box(0.012, 0.4, tz1 - tz0 + 0.08, dx0 + 0.27, dY + 0.59, zm)], linen, [[dx0 + 0.3, dY + 0.4, tz0], [dx0 + 0.95, dY + 0.8, tz1]]);
    // the throne: its tall carved back, the arms, a cushion, gilded finials
    const tb = [box(0.08, 1.9, 0.72, throneX + 0.33, dY + 0.95, zm), box(0.5, 0.06, 0.66, throneX + 0.05, dY + 0.45, zm)];
    for (const s of [-1, 1]) tb.push(box(0.5, 0.06, 0.06, throneX + 0.05, dY + 0.72, zm + s * 0.33), box(0.06, 0.72, 0.06, throneX - 0.18, dY + 0.36, zm + s * 0.33), box(0.06, 1.9, 0.08, throneX + 0.33, dY + 0.95, zm + s * 0.36));
    // a pointed gable over the back, tracery on it
    tb.push(new THREE.CylinderGeometry(0.42, 0.42, 0.08, 3, 1).rotateZ(Math.PI / 2).rotateY(Math.PI / 2).translate(throneX + 0.33, dY + 2.05, zm));
    piece(tb.map(clean), oak, [[throneX - 0.25, dY, zm - 0.4], [throneX + 0.4, dY + 2.4, zm + 0.4]]);
    piece([box(0.44, 0.08, 0.6, throneX + 0.05, dY + 0.52, zm), box(0.06, 0.6, 0.6, throneX + 0.27, dY + 0.85, zm)], red, [[throneX - 0.2, dY + 0.4, zm - 0.35], [throneX + 0.35, dY + 1.2, zm + 0.35]]);
    const fin = [];
    for (const s of [-1, 1]) fin.push(lathe([[0.001, 0], [0.04, 0.03], [0.03, 0.08], [0.05, 0.12], [0.001, 0.2]], 10).translate(throneX + 0.33, dY + 1.9, zm + s * 0.36));
    fin.push(lathe([[0.001, 0], [0.05, 0.05], [0.001, 0.16]], 10).translate(throneX + 0.33, dY + 2.42, zm));
    this.add(fin, this.M.gold);
  }

  buildTapestries() {
    const { z0, x1, zm, dY } = this.p;
    let k = 0;
    const hang = (cx, cy, cz, w, h, ry, kind, bx) => {
      const tex = tapestryTexture(kind, ++k, w, h);
      const g = new THREE.PlaneGeometry(w, h, 8, 8);
      // (hanging in soft folds)
      const pa = g.attributes.position;
      for (let v = 0; v < pa.count; v++) pa.setZ(v, 0.025 * Math.sin(pa.getX(v) * 9) * (0.6 + 0.4 * (0.5 - pa.getY(v) / h)));
      g.computeVertexNormals();
      const mat = new THREE.MeshStandardMaterial({ map: tex ?? null, color: tex ? 0xffffff : 0x3d5a2c, roughness: 0.95, side: THREE.DoubleSide });
      const m = new THREE.Mesh(g, mat);
      m.position.set(cx, cy, cz);
      m.rotation.y = ry;
      m.castShadow = true;
      m.receiveShadow = true;
      this.group.add(m);
      // its rod
      this.group.add(this.mesh(rod([cx - Math.cos(ry) * (w / 2 + 0.1), cy + h / 2 + 0.04, cz + Math.sin(ry) * (w / 2 + 0.1)], [cx + Math.cos(ry) * (w / 2 + 0.1), cy + h / 2 + 0.04, cz - Math.sin(ry) * (w / 2 + 0.1)], 0.018, 0.018, 6), this.M.iron));
      this.bound.push({ m, box: bx, base: mat.color.clone(), cloth: true });
    };
    for (const t of this.p.tapestries ?? []) {
      if (t.side === 'back') hang((t.a + t.b) / 2, (t.y0 + t.y1) / 2, z0 + 0.13, t.b - t.a, t.y1 - t.y0, 0, k, [[t.a, t.y0, z0], [t.b, t.y1, z0 + 0.3]]);
    }
    // the cloth of estate behind the throne: crimson, a gold lion
    hang(x1 - 0.13, (1.3 + 4.4) / 2, zm, 2.2, 3.1, -Math.PI / 2, 1, [[x1 - 0.3, 1.3, zm - 1.1], [x1, 4.4, zm + 1.1]]);
    // its canopy (a tester) over the throne
    const can = this.mesh(box(1.0, 0.06, 2.3, x1 - 0.5, dY + 2.75, zm), this.M.red);
    this.group.add(can);
    this.group.add(this.mesh(merge([box(1.0, 0.18, 0.02, x1 - 0.5, dY + 2.66, zm - 1.15), box(1.0, 0.18, 0.02, x1 - 0.5, dY + 2.66, zm + 1.15), box(0.02, 0.18, 2.3, x1 - 1.0, dY + 2.66, zm)]), this.M.gold));
  }

  buildLights() {
    // the chandeliers: iron hoops, their spikes and drip pans, chains up to the collar
    const g = [];
    for (const C of this.p.chandeliers ?? []) {
      const [cx, cy, cz] = C.c;
      g.push(ring(C.r, 0.03, 32, 6).translate(cx, cy, cz));
      g.push(ring(C.r * 0.55, 0.02, 24, 6).translate(cx, cy + 0.25, cz));
      for (let k = 0; k < C.n; k++) {
        const a = (k / C.n) * Math.PI * 2;
        const x = cx + Math.cos(a) * C.r, z = cz + Math.sin(a) * C.r;
        g.push(lathe([[0.001, 0], [0.06, 0.01], [0.07, 0.03], [0.001, 0.025]], 10).translate(x, cy, z));
        g.push(rod([cx, cy + 0.25, cz], [x, cy, z], 0.012, 0.012, 5));
        for (let i = 0; i < 3; i++) g.push(lathe([[0.001, 0], [0.02, 0.06], [0.001, 0.12]], 6).rotateZ(Math.PI / 2).rotateY(-a).translate(x + Math.cos(a) * 0.06 * i, cy - 0.02, z + Math.sin(a) * 0.06 * i));
      }
      for (let y = cy + 0.3; y < this.p.ridge - 1.1; y += 0.09) g.push(ring(0.025, 0.006, 8, 4).rotateX(((y * 11) % 2) * (Math.PI / 2)).translate(cx, y, cz));
    }
    // candlesticks on the tables (their candles: the simulation's)
    for (const q of this.p.tableCandles ?? []) g.push(lathe([[0.001, -0.1], [0.07, -0.1], [0.05, -0.08], [0.018, -0.05], [0.025, 0.0], [0.04, 0.02], [0.001, 0.02]], 12).translate(q[0], q[1], q[2]));
    this.add(g, this.M.iron);
  }

  // ------------------------------------------------------------ the feast's things

  buildFeast() {
    const { tx0, tx1, tN, tS, dx0, dY, zm } = this.p;
    const food = [], pewter = [], bread = [];
    const R = (() => {
      let s = 17;
      return () => ((s = (s * 16807) % 2147483647) / 2147483647);
    })();
    const dish = (x, y, z) => {
      pewter.push(lathe([[0.001, 0], [0.2, 0.005], [0.24, 0.03], [0.22, 0.035], [0.001, 0.012]], 18).translate(x, y, z));
      const kind = Math.floor(R() * 3);
      if (kind === 0) food.push(lump(0.16, [1.5, 0.8, 0.9], 0.12, R, 1).translate(x, y + 0.11, z), lump(0.05, [1, 1, 1], 0.1, R, 1).translate(x + 0.22, y + 0.12, z)); // a roast (a boar's hind, an apple)
      else if (kind === 1) for (const d of [-0.07, 0.07]) food.push(lump(0.08, [1.2, 0.8, 0.9], 0.1, R, 1).translate(x + d, y + 0.07, z)); // fowl
      else food.push(lump(0.14, [1.1, 0.5, 1.1], 0.15, R, 1).translate(x, y + 0.06, z)); // a pie
    };
    for (const [za, zb] of [tN, tS]) {
      const z = (za + zb) / 2;
      for (let x = tx0 + 0.6; x < tx1 - 0.4; x += 1.1) {
        dish(x, 0.77, z + (R() - 0.5) * 0.12);
        bread.push(lump(0.07, [1.4, 0.7, 0.9], 0.1, R, 1).translate(x + 0.45, 0.8, z + 0.15));
        for (const s of [-1, 1]) pewter.push(lathe([[0.001, 0], [0.035, 0], [0.012, 0.02], [0.01, 0.08], [0.04, 0.1], [0.045, 0.16], [0.001, 0.15]], 10).translate(x + 0.2, 0.77, z + s * 0.28)); // goblets
      }
    }
    for (const dz of [-1.2, 0, 1.2]) dish(dx0 + 0.62, dY + 0.79, zm + dz);
    for (const dz of [-1.7, -0.85, 0, 0.85, 1.7]) pewter.push(lathe([[0.001, 0], [0.035, 0], [0.012, 0.02], [0.01, 0.08], [0.04, 0.1], [0.045, 0.16], [0.001, 0.15]], 10).translate(dx0 + 0.82, dY + 0.79, zm + dz));
    this.add(food, new THREE.MeshStandardMaterial({ color: 0x7a4422, roughness: 0.55 }));
    this.add(bread, new THREE.MeshStandardMaterial({ color: 0xb98a4e, roughness: 0.85 }));
    this.add(pewter, new THREE.MeshStandardMaterial({ color: 0xa8a8a2, metalness: 0.8, roughness: 0.35 }));
    // the things the people carry or play (placed each frame)
    const prop = (geos, mat) => {
      const m = new THREE.Mesh(merge(geos), mat);
      m.castShadow = true;
      m.visible = false;
      this.group.add(m);
      return m;
    };
    this.things = {
      dish: () => prop([lathe([[0.001, 0], [0.22, 0.005], [0.25, 0.03], [0.001, 0.01]], 16), lump(0.15, [1.5, 0.8, 0.9], 0.12, R, 1).translate(0, 0.1, 0)], new THREE.MeshStandardMaterial({ color: 0x8a6a50, metalness: 0.4, roughness: 0.5 })),
      jug: () => prop([lathe([[0.001, 0], [0.08, 0], [0.1, 0.1], [0.07, 0.22], [0.05, 0.26], [0.06, 0.29], [0.001, 0.28]], 12), ring(0.05, 0.01, 10, 4).rotateZ(Math.PI / 2).translate(-0.1, 0.16, 0)], new THREE.MeshStandardMaterial({ color: 0x9a6a3a, roughness: 0.6 })),
      lute: () => prop([lump(0.16, [1, 1.3, 0.5], 0.02, R, 2), box(0.06, 0.45, 0.02, 0, 0.36, 0.02), box(0.08, 0.1, 0.03, 0, 0.62, -0.02)], new THREE.MeshStandardMaterial({ color: 0x8a5a2a, roughness: 0.5 })),
      drum: () => prop([lathe([[0.001, 0], [0.17, 0], [0.17, 0.14], [0.001, 0.14]], 18).rotateZ(Math.PI / 2)], new THREE.MeshStandardMaterial({ color: 0xc8b08a, roughness: 0.7 })),
    };
    this.carried = new Map();
    // the jester's fire: torch handles and heads, the poi's chains and heads, flame sprites, his light
    const handle = new THREE.Mesh(merge([rod([0, -0.4, 0], [0, 0, 0], 0.016, 0.02, 6), lathe([[0.03, -0.1], [0.04, -0.08], [0.04, 0.02], [0.03, 0.04]], 8)]), new THREE.MeshStandardMaterial({ color: 0x3a2412, roughness: 0.8 }));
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
    this.poi = [0, 1].map(() => {
      const head = new THREE.Mesh(lump(0.05, [1, 1, 1], 0.2, R, 1), new THREE.MeshStandardMaterial({ color: 0x1a120c }));
      const f = new THREE.Sprite(flameMat);
      f.scale.set(0.3, 0.3, 1);
      const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 1, 4).translate(0, 0.5, 0), this.M.iron);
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
    this.stepFeast(Math.min(dt, 0.05));
    this.stepBound();
    for (const [k, b] of (this.banners ?? []).entries()) b.rotation.z = 0.02 * Math.sin(this.t * 0.7 + k);
  }
}
