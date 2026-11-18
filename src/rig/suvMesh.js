import * as THREE from 'three';
import { wearRain } from '../render/glassRain.js';

/**
 * The luxury SUV's mesh (models/suv.js), after the third-generation Cayenne's proportions and
 * design cues (4.92 × 1.98 × 1.70 m, 2.90 m wheelbase), without badges or brand marks:
 *  - a lofted body (cross-sections along its length: their height, width and roundness), so its
 *    surfaces curve: the bonnet falling to the nose between raised wing crests, the wheel arches
 *    flared, the rear haunches wider than the front, the beltline rising to the rear;
 *  - the glasshouse narrower than the body (tumblehome): the windscreen raked, the roof falling
 *    gently from the B-pillar, the rear window steeply raked under a roof spoiler;
 *  - the front: horizontal four-point headlights, large trapezoid intakes under a slim grille;
 *    the rear: a full-width light bar, quad exhausts in the diffuser.
 * Each of its parts is its own mesh (parts[id]: the doors, the bonnet and the tailgate on their
 * hinges' pivots, so they can swing; the bumpers), divided finely enough for dents
 * (render/suvParts.js). As rig/vehicleMeshes.js buildCarMesh's: { group, body, wheels, doors,
 * glass, parts, dispose }.
 */
const shadow = (m) => ((m.castShadow = m.receiveShadow = true), m);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);

/** A profile given as [x, value] knots (x from the nose +2.46 back to −2.46), smooth between. */
function knots(pts) {
  return (x) => {
    if (x >= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++)
      if (x >= pts[i][0]) {
        const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
        return lerp(y0, y1, smooth((x0 - x) / (x0 - x1)));
      }
    return pts[pts.length - 1][1];
  };
}

// the lower body: its top (the bonnet, then the beltline), its sill, its half-width, the bonnet's dip between the wings
export const BODY = {
  L: 4.92, W: 1.98, H: 1.7, wheelbase: 2.9, wheelR: 0.365, track: 1.67,
  top: knots([[2.47, 0.8], [2.42, 0.9], [2.25, 0.96], [1.9, 1.01], [1.1, 1.05], [0.2, 1.06], [-1.6, 1.09], [-2.25, 1.08], [-2.42, 1.0], [-2.47, 0.88]]),
  bottom: knots([[2.46, 0.5], [2.2, 0.42], [1.8, 0.36], [-1.8, 0.36], [-2.2, 0.42], [-2.46, 0.52]]),
  half: knots([[2.46, 0.78], [2.36, 0.92], [2.1, 0.97], [1.45, 0.985], [0.6, 0.97], [-0.6, 0.97], [-1.45, 0.99], [-2.15, 0.96], [-2.38, 0.9], [-2.46, 0.8]]),
  dip: knots([[2.46, 0.02], [2.2, 0.05], [1.3, 0.04], [1.08, 0.0], [-2.46, 0.0]]),
  // the glasshouse (from the windscreen's foot to the spoiler): its roof line, its half-width at the belt and the roof
  g0: 1.08, g1: -2.27,
  roof: knots([[1.08, 1.05], [0.75, 1.32], [0.25, 1.59], [-0.1, 1.67], [-1.2, 1.67], [-1.75, 1.6], [-2.1, 1.4], [-2.27, 1.18]]),
  gBelt: knots([[1.08, 0.86], [0.5, 0.9], [-1.5, 0.9], [-2.27, 0.82]]),
  gRoof: knots([[1.08, 0.86], [0.25, 0.68], [-1.2, 0.68], [-1.8, 0.62], [-2.27, 0.66]]),
};

/**
 * A loft: sections at x stations, each a ring of points (y, z) from `ring(x, t)` (t 0..1 round
 * it); quads between, the ends capped. Its own geometry, divided by `nx` × `nr`.
 */
function loft(x0, x1, nx, nr, ring, capEnds = true) {
  const pos = [];
  const idx = [];
  for (let i = 0; i <= nx; i++) {
    const x = lerp(x0, x1, i / nx);
    for (let j = 0; j < nr; j++) {
      const [y, z] = ring(x, j / nr);
      pos.push(x, y, z);
    }
  }
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < nr; j++) {
      const a = i * nr + j, b = i * nr + ((j + 1) % nr), c = (i + 1) * nr + j, d = (i + 1) * nr + ((j + 1) % nr);
      idx.push(a, c, b, b, c, d);
    }
  if (capEnds)
    for (const [i, flip] of [[0, false], [nx, true]]) {
      // a fan round the ring's centre
      let cy = 0, cz = 0;
      for (let j = 0; j < nr; j++) {
        cy += pos[(i * nr + j) * 3 + 1] / nr;
        cz += pos[(i * nr + j) * 3 + 2] / nr;
      }
      const ci = pos.length / 3;
      pos.push(lerp(x0, x1, i / nx), cy, cz);
      for (let j = 0; j < nr; j++) {
        const a = i * nr + j, b = i * nr + ((j + 1) % nr);
        if (flip) idx.push(ci, b, a);
        else idx.push(ci, a, b);
      }
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A rounded-rectangle ring (superellipse): half-width hw, from y0 to y1, its top's crown, t 0..1 round it. */
function roundRing(hw, y0, y1, n, crown = 0, dip = 0) {
  return (t) => {
    const a = t * Math.PI * 2;
    const c = Math.cos(a), s = Math.sin(a);
    const sx = Math.sign(c) * Math.abs(c) ** (2 / n), sy = Math.sign(s) * Math.abs(s) ** (2 / n);
    const z = hw * sx;
    let y = (y0 + y1) / 2 + ((y1 - y0) / 2) * sy;
    // the top: crowned in the middle, or dipped between raised wing crests (the bonnet)
    if (sy > 0) y += sy * (crown * (1 - (z / hw) ** 2) - dip * Math.exp(-((z / (hw * 0.45)) ** 2)));
    return [y, z];
  };
}

export function buildSuvMesh(params = {}) {
  const color = params.bodyColor ?? '#3a3f45';
  const B = BODY;
  const W = B.W;
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  const paint = new THREE.MeshStandardMaterial({ color, metalness: 0.55, roughness: 0.28 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x141517, roughness: 0.55 });
  const satin = new THREE.MeshStandardMaterial({ color: 0x2a2c30, metalness: 0.4, roughness: 0.45 });
  const glassM = wearRain(new THREE.MeshStandardMaterial({ color: 0x55697a, metalness: 0.55, roughness: 0.05, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide })); // (rain beads on it: render/glassRain.js)
  const chrome = new THREE.MeshStandardMaterial({ color: 0xc4c8cc, metalness: 0.95, roughness: 0.15 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x0f0f10, roughness: 0.95 });
  const lampW = new THREE.MeshStandardMaterial({ color: 0xf6f8ff, emissive: 0xe8eeff, emissiveIntensity: 0.9 });
  const lampR = new THREE.MeshStandardMaterial({ color: 0x9a0d0b, emissive: 0x6a0604, emissiveIntensity: 0.9, metalness: 0.2, roughness: 0.2 });
  const parts = {};
  // ---- the lower body (a loft: its width and height by station; the bonnet dipped between its wings)
  const lower = shadow(
    new THREE.Mesh(
      loft(2.46, -2.46, 98, 48, (x, t) => {
        // (the wheel arches: the side flares out over them; the rear haunches more)
        const flare = [1.45, -1.45].reduce((s, wx) => s + Math.exp(-(((x - wx) / 0.55) ** 2)) * (wx < 0 ? 0.035 : 0.022), 0);
        return roundRing(B.half(x) + flare, B.bottom(x), B.top(x), 5.5, 0.02, B.dip(x))(t);
      }),
      paint,
    ),
  );
  parts.body = lower;
  body.add(lower);
  // ---- the glasshouse: tumbling home from the belt to the roof
  const gh = new THREE.Mesh(
    loft(B.g0, B.g1, 60, 32, (x, t) => {
      const y0 = B.top(x) - 0.02, y1 = Math.max(y0 + 0.02, B.roof(x));
      const a = t * Math.PI * 2;
      const c = Math.cos(a), s = Math.sin(a);
      const up = Math.max(0, s) ** 0.6; // (0 at the belt, 1 at the roof)
      const hw = lerp(B.gBelt(x), B.gRoof(x), up);
      const z = hw * Math.sign(c) * Math.abs(c) ** (2 / 6);
      const y = s >= 0 ? lerp(y0, y1, Math.abs(s) ** 0.35) : y0 - 0.01 * Math.abs(s);
      return [y, z];
    }),
    glassM,
  );
  parts.cabin = gh;
  body.add(gh);
  // the roof skin (painted) over the glass, the roof spoiler at its end, the pillars
  const roof = shadow(
    new THREE.Mesh(
      loft(0.15, -2.05, 40, 16, (x, t) => {
        const a = Math.PI * t;
        const hw = B.gRoof(x) + 0.01;
        return [B.roof(x) + 0.012 + Math.sin(a) * 0.012, Math.cos(a) * hw];
      }, false),
      paint,
    ),
  );
  body.add(roof);
  const spoiler = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.03, 1.32), dark));
  spoiler.position.set(-2.12, B.roof(-2.12) + 0.03, 0);
  spoiler.rotation.z = -0.12;
  body.add(spoiler);
  for (const s of [-1, 1]) {
    for (const [x, th] of [[0.62, 0.07], [-0.32, 0.12], [-1.55, 0.16]]) {
      // A, B and C pillars, satin black along the side glass
      const yb = B.top(x), yr = B.roof(x);
      const pil = new THREE.Mesh(new THREE.BoxGeometry(th, yr - yb + 0.02, 0.025), x > 0.5 ? paint : satin);
      pil.position.set(x, (yb + yr) / 2, s * (lerp(B.gBelt(x), B.gRoof(x), 0.5) + 0.012));
      pil.rotation.x = s * 0.18;
      if (x > 0.5) pil.rotation.z = 0.62;
      body.add(pil);
    }
    // the roof rails
    const rail = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.025, 0.03), satin);
    rail.position.set(-0.85, B.roof(-0.85) + 0.035, s * (B.gRoof(-0.85) - 0.06));
    body.add(rail);
    // the wheel arch liners (dark), the side sills, the mirrors
    for (const x of [1.45, -1.45]) {
      const arch = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.035, 6, 20, Math.PI), satin);
      arch.position.set(x, B.wheelR, s * (B.half(x) + (x < 0 ? 0.03 : 0.02)));
      body.add(arch);
    }
    const sill = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.07, 0.03), satin);
    sill.position.set(0, 0.42, s * (B.half(0) + 0.01));
    body.add(sill);
    const mirror = shadow(new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 8), paint));
    mirror.scale.set(0.9, 0.55, 1.05);
    mirror.position.set(0.74, 1.1, s * (B.gBelt(0.74) + 0.13));
    body.add(mirror);
  }
  // ---- the doors: panels following the body's side, on pivots at their front edges (they swing out)
  const doors = [];
  const doorPanel = (x0, x1, s) => {
    // the side of the lower body between x1 and x0 from the sill to the belt, 1 cm proud, its own frame: the pivot at (x0, ·, side)
    const nx = Math.max(8, Math.round((x0 - x1) / 0.05)), ny = 14;
    const pos = [], idx = [];
    const z0 = s * (B.half(x0) + 0.012);
    for (let i = 0; i <= nx; i++) {
      const x = lerp(x0, x1, i / nx);
      for (let j = 0; j <= ny; j++) {
        const y = lerp(0.43, B.top(x) - 0.03, j / ny);
        // (the side's bulge: fullest at the shoulder, under the belt)
        const bulge = Math.sin((Math.PI * (j / ny)) ** 0.9) * 0.025;
        pos.push(x - x0, y, s * (B.half(x) + 0.012 + bulge) - z0);
      }
    }
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < ny; j++) {
        const a = i * (ny + 1) + j, b = a + 1, c = a + ny + 1, d = c + 1;
        if (s > 0) idx.push(a, c, b, b, c, d);
        else idx.push(a, b, c, b, d, c);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return { geo: g, z0 };
  };
  for (const [id, x0, x1, s] of [['doorFL', 1.02, 0.02, -1], ['doorFR', 1.02, 0.02, 1], ['doorRL', 0.0, -1.05, -1], ['doorRR', 0.0, -1.05, 1]]) {
    const pivot = new THREE.Group();
    const { geo, z0 } = doorPanel(x0, x1, s);
    pivot.position.set(x0, 0, z0);
    const panel = shadow(new THREE.Mesh(geo, paint));
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.022, 0.02), chrome);
    handle.position.set(-(x0 - x1) + 0.2, B.top(x1) - 0.12, s * 0.03);
    // its window: the glasshouse's side over it (a pane that goes with the door)
    const len = x0 - x1 - 0.06;
    const xm = (x0 + x1) / 2;
    const yb = B.top(xm), yr = Math.min(B.roof(x0), B.roof(x1)) - 0.06;
    const win = new THREE.Mesh(new THREE.PlaneGeometry(len, Math.max(0.1, yr - yb)), glassM);
    win.position.set(-len / 2 - 0.03, (yb + yr) / 2, s * (lerp(B.gBelt(xm), B.gRoof(xm), 0.35) + 0.005) - z0);
    win.rotation.y = s > 0 ? 0 : Math.PI;
    win.rotation.x = -s * 0.18;
    pivot.add(panel, handle, win);
    pivot.userData = { side: s, part: id, hinge: 'door' };
    body.add(pivot);
    parts[id] = pivot;
    if (id === 'doorFL' || id === 'doorFR') doors.push(pivot);
  }
  // ---- the bonnet (hinged at its back edge): the lower body's top from the windscreen to the nose, raised a little
  const bonnet = new THREE.Group();
  bonnet.position.set(1.1, B.top(1.1), 0);
  {
    const g = loft(1.1, 2.3, 26, 24, (x, t) => {
      const a = Math.PI * t;
      const hw = B.half(x) - 0.04;
      const z = Math.cos(a) * hw;
      const y = B.top(x) + 0.006 - B.dip(x) * Math.exp(-((z / (hw * 0.45)) ** 2)) - 0.02 * (z / hw) ** 4;
      return [y, z];
    }, false);
    g.translate(-1.1, -B.top(1.1), 0);
    bonnet.add(shadow(new THREE.Mesh(g, paint)));
  }
  bonnet.userData = { part: 'bonnet', hinge: 'bonnet' };
  body.add(bonnet);
  parts.bonnet = bonnet;
  // ---- the tailgate (hinged at the roof's end): its glass raked, its lower panel nearly upright
  const tail = new THREE.Group();
  tail.position.set(-2.2, B.roof(-2.2) - 0.02, 0);
  {
    const tw = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 1.18), glassM);
    tw.rotation.set(0, -Math.PI / 2, 0);
    tw.rotation.z = 0.9;
    tw.position.set(-0.13, -0.17, 0);
    const lowerP = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.42, 1.5, 1, 10, 24), paint));
    lowerP.position.set(-0.24, -0.6, 0);
    lowerP.rotation.z = 0.1;
    tail.add(tw, lowerP);
  }
  tail.userData = { part: 'tailgate', hinge: 'tailgate' };
  body.add(tail);
  parts.tailgate = tail;
  // ---- the front: the bumper (its intakes), the grille, the headlights (four points each)
  const bumperF = new THREE.Group();
  {
    // (the fascia is the body's own front; the bumper its intakes, its lip)
    for (const [z, w] of [[0, 0.62], [-0.66, 0.34], [0.66, 0.34]]) {
      const intake = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.2, w), dark);
      intake.position.set(2.475, 0.6, z);
      bumperF.add(intake);
    }
    const lip = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.03, W - 0.3), satin);
    lip.position.set(2.45, 0.47, 0);
    bumperF.add(lip);
  }
  bumperF.userData.part = 'bumperF';
  body.add(bumperF);
  parts.bumperF = bumperF;
  const grille = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.09, 0.62), dark);
  grille.position.set(2.475, 0.83, 0);
  body.add(grille);
  for (const s of [-1, 1]) {
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.075, 0.4), dark);
    housing.position.set(2.42, 0.9, s * 0.64);
    housing.rotation.y = s * 0.28;
    body.add(housing);
    for (let k = 0; k < 4; k++) {
      // the four-point light signature: four small lamps in a square
      const dot = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.022, 0.05), lampW);
      dot.position.set(2.465, 0.9 + (k < 2 ? 0.016 : -0.016), s * (0.58 + (k % 2 ? 0.07 : 0)));
      body.add(dot);
    }
    const drl = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.012, 0.26), lampW);
    drl.position.set(2.455, 0.862, s * 0.66);
    drl.rotation.y = s * 0.28;
    body.add(drl);
  }
  // ---- the rear: the light bar right across, the lamps at the corners, the diffuser and quad exhausts
  const bumperR = new THREE.Group();
  {
    const diff = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 1.5), dark);
    diff.position.set(-2.45, 0.5, 0);
    bumperR.add(diff);
    for (const z of [-0.62, -0.5, 0.5, 0.62]) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.1, 14).rotateZ(Math.PI / 2), chrome);
      pipe.position.set(-2.49, 0.5, z);
      bumperR.add(pipe);
    }
  }
  bumperR.userData.part = 'bumperR';
  body.add(bumperR);
  parts.bumperR = bumperR;
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.035, W - 0.3), lampR);
  bar.position.set(-2.48, 1.0, 0);
  body.add(bar);
  for (const s of [-1, 1]) {
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.1, 0.34), lampR);
    tl.position.set(-2.46, 0.97, s * 0.76);
    tl.rotation.y = -s * 0.25;
    body.add(tl);
  }
  // ---- the wheels (21 inch, five double spokes): a spin group in a steer group, as buildCarMesh's
  const wheels = [];
  for (const [x, s] of [[1.45, -1], [1.45, 1], [-1.45, -1], [-1.45, 1]]) {
    const steer = new THREE.Group();
    steer.position.set(x, B.wheelR, s * 0.835);
    const spin = new THREE.Group();
    const tyre = shadow(new THREE.Mesh(new THREE.CylinderGeometry(B.wheelR, B.wheelR, 0.285, 32).rotateX(Math.PI / 2), rubber));
    const rimFace = new THREE.Mesh(new THREE.CylinderGeometry(0.265, 0.265, 0.02, 32).rotateX(Math.PI / 2), satin);
    rimFace.position.z = s * 0.13;
    const lip = new THREE.Mesh(new THREE.TorusGeometry(0.265, 0.012, 6, 32), chrome);
    lip.position.z = s * 0.14;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.04, 16).rotateX(Math.PI / 2), chrome);
    hub.position.z = s * 0.145;
    spin.add(tyre, rimFace, lip, hub);
    for (let k = 0; k < 10; k++) {
      const sp = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.025, 0.02), chrome);
      const a = (k * Math.PI) / 5 + (k % 2 ? 0.1 : 0);
      sp.position.set(Math.cos(a) * 0.14, Math.sin(a) * 0.14, s * 0.143);
      sp.rotation.z = a;
      spin.add(sp);
    }
    // the brake calliper behind the spokes (it does not turn)
    const cal = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.16, 0.05), new THREE.MeshStandardMaterial({ color: 0x8a1c14, roughness: 0.4 }));
    cal.position.set(-0.12, 0.08, s * 0.08);
    steer.add(spin, cal);
    group.add(steer);
    wheels.push({ steer, spin, front: x > 0, side: s, r: B.wheelR, x });
  }
  const dispose = () => group.traverse((o) => o.geometry?.dispose?.());
  return { group, body, paint, doors, wheels, glass: [gh], parts, dims: [B.L, B.H, W], params, dispose };
}

/** Its hinged parts drawn as the sim has them (sim/suvParts.js c.parts: open angles; parts gone hidden). */
export function poseSuvParts(m, c) {
  for (const [id, o] of Object.entries(m.parts ?? {})) {
    const st = c.parts?.[id];
    if (!st) continue;
    o.visible = st.attached;
    const h = o.userData.hinge;
    // (a door hangs back from its pivot at its front edge: turned by side × open its back edge goes out;
    // the bonnet's front rises; the tailgate swings up and back)
    if (h === 'door') o.rotation.y = o.userData.side * st.open;
    else if (h === 'bonnet') o.rotation.z = st.open * 0.8;
    else if (h === 'tailgate') o.rotation.z = -st.open;
  }
}
