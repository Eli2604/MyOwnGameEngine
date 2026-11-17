import * as THREE from 'three';

/**
 * The luxury SUV's mesh (models/suv.js; an original body: a long bonnet, a raked windscreen, a
 * roof falling gently to a sloped tailgate, a high beltline, flared arches). Each of its parts its
 * own mesh (parts[id]: the doors, the bonnet and the tailgate on their hinges' pivots, so they can
 * swing; the bumpers), divided finely enough for dents (render/suvParts.js). As
 * rig/vehicleMeshes.js buildCarMesh's: { group, body, wheels, doors, glass, parts, dispose }.
 */
const shadow = (m) => ((m.castShadow = m.receiveShadow = true), m);

/** A polyline resampled every `step` m (so the extruded panels have vertices to dent). */
function resample(pts, step) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let k = 0; k < n; k++) out.push(new THREE.Vector2(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n));
  }
  return out;
}
/** A side profile (x forward, y up) extruded across the car (z), centred, finely divided. */
function profile(pts, width, mat, step = 0.06) {
  const shape = new THREE.Shape(resample(pts, step));
  const g = new THREE.ExtrudeGeometry(shape, { depth: width, steps: Math.max(2, Math.round(width / 0.08)), bevelEnabled: false, curveSegments: 1 });
  g.translate(0, 0, -width / 2);
  return shadow(new THREE.Mesh(g, mat));
}

export function buildSuvMesh(params = {}) {
  const color = params.bodyColor ?? '#3a3f45';
  const W = 1.98;
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  const paint = new THREE.MeshStandardMaterial({ color, metalness: 0.45, roughness: 0.32 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x18191b, roughness: 0.6 });
  const glassM = new THREE.MeshStandardMaterial({ color: 0x1c262e, metalness: 0.7, roughness: 0.05, transparent: true, opacity: 0.55, depthWrite: false });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xb8bcc0, metalness: 0.9, roughness: 0.2 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x111112, roughness: 0.95 });
  const parts = {};
  // the lower body: nose, bonnet line, beltline, tail
  const lower = profile([[2.47, 0.42], [2.47, 0.66], [2.36, 0.9], [2.0, 0.98], [1.05, 1.03], [-1.9, 1.04], [-2.4, 1.0], [-2.47, 0.86], [-2.47, 0.42], [-1.85, 0.36], [1.85, 0.36]], W - 0.04, paint);
  parts.body = lower;
  body.add(lower);
  // the glasshouse: the windscreen raked back, the roof, the tailgate glass sloped
  const gh = profile([[1.05, 1.03], [0.2, 1.6], [-0.4, 1.68], [-1.75, 1.66], [-2.32, 1.12], [-2.3, 1.04]], W - 0.26, glassM, 0.1);
  gh.castShadow = false;
  parts.cabin = gh;
  body.add(gh);
  const roof = shadow(new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.035, W - 0.3, 20, 1, 16), paint));
  roof.position.set(-0.75, 1.69, 0);
  body.add(roof);
  for (const s of [-1, 1]) {
    // the B and C pillars, the roof rails
    for (const [x, h] of [[0.05, 0.62], [-1.0, 0.64]]) {
      const pil = new THREE.Mesh(new THREE.BoxGeometry(0.1, h, 0.04), dark);
      pil.position.set(x, 1.04 + h / 2, s * (W / 2 - 0.13));
      body.add(pil);
    }
    const rail = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.03, 0.04), chrome);
    rail.position.set(-0.8, 1.73, s * (W / 2 - 0.2));
    body.add(rail);
    // the arches: flared, black
    for (const x of [1.45, -1.45]) {
      const arch = new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.045, 6, 18, Math.PI), dark);
      arch.position.set(x, 0.365, s * (W / 2 - 0.01));
      body.add(arch);
    }
  }
  // the doors: on pivots at their front edges (they swing out), divided for dents
  const doors = [];
  for (const [id, x0, x1, s] of [['doorFL', 1.05, 0.05, -1], ['doorFR', 1.05, 0.05, 1], ['doorRL', 0.05, -1.0, -1], ['doorRR', 0.05, -1.0, 1]]) {
    const pivot = new THREE.Group();
    pivot.position.set(x0, 0, s * (W / 2 + 0.012));
    const len = x0 - x1 - 0.02;
    const panel = shadow(new THREE.Mesh(new THREE.BoxGeometry(len, 0.62, 0.03, Math.round(len / 0.05), 12, 1), paint));
    panel.position.set(-len / 2, 0.71, 0);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.025, 0.025), chrome);
    handle.position.set(-len + 0.18, 0.92, s * 0.025);
    const win = new THREE.Mesh(new THREE.BoxGeometry(len - 0.08, 0.52, 0.012), glassM);
    win.position.set(-len / 2, 1.32, -s * 0.12);
    pivot.add(panel, handle, win);
    pivot.userData = { side: s, part: id, hinge: 'door' };
    body.add(pivot);
    parts[id] = pivot;
    if (id === 'doorFL' || id === 'doorFR') doors.push(pivot);
  }
  // the bonnet (hinged at its back edge) and the tailgate (at its top)
  const bonnet = new THREE.Group();
  bonnet.position.set(1.07, 1.035, 0);
  const bp = shadow(new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.03, W - 0.2, 26, 1, 20), paint));
  bp.position.set(0.65, 0, 0);
  bp.rotation.z = -0.06;
  bonnet.add(bp);
  bonnet.userData = { part: 'bonnet', hinge: 'bonnet' };
  body.add(bonnet);
  parts.bonnet = bonnet;
  const tail = new THREE.Group();
  tail.position.set(-2.32, 1.12, 0);
  const tp = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.6, W - 0.3, 1, 12, 20), paint));
  tp.position.set(-0.1, -0.42, 0);
  tail.add(tp);
  tail.userData = { part: 'tailgate', hinge: 'tailgate' };
  body.add(tail);
  parts.tailgate = tail;
  // the bumpers, the grille, the lamps
  for (const [id, x] of [['bumperF', 2.44], ['bumperR', -2.44]]) {
    const b = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.3, W - 0.02, 2, 6, 30), dark));
    b.position.set(x, 0.46, 0);
    b.userData.part = id;
    body.add(b);
    parts[id] = b;
  }
  const grille = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.22, 0.95), dark);
  grille.position.set(2.48, 0.74, 0);
  body.add(grille);
  for (const s of [-1, 1]) {
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 0.42), new THREE.MeshStandardMaterial({ color: 0xfff6e0, emissive: 0x665c40, emissiveIntensity: 0.7 }));
    head.position.set(2.42, 0.86, s * 0.68);
    body.add(head);
    const rear = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.07, 0.5), new THREE.MeshStandardMaterial({ color: 0xa81d16, emissive: 0x400806, emissiveIntensity: 0.6 }));
    rear.position.set(-2.45, 0.92, s * 0.62);
    body.add(rear);
  }
  // the wheels (21 inch): a spin group in a steer group, as buildCarMesh's
  const wheels = [];
  for (const [x, s] of [[1.45, -1], [1.45, 1], [-1.45, -1], [-1.45, 1]]) {
    const steer = new THREE.Group();
    steer.position.set(x, 0.365, s * 0.835);
    const spin = new THREE.Group();
    const tyre = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.365, 0.365, 0.285, 28).rotateX(Math.PI / 2), rubber));
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.29, 20).rotateX(Math.PI / 2), chrome);
    spin.add(tyre, rim);
    for (let k = 0; k < 5; k++) {
      const sp = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 0.3), dark);
      sp.rotation.z = (k * Math.PI) / 5;
      spin.add(sp);
    }
    steer.add(spin);
    group.add(steer);
    wheels.push({ steer, spin, front: x > 0, side: s, r: 0.365, x });
  }
  const dispose = () =>
    group.traverse((o) => {
      o.geometry?.dispose?.();
    });
  return { group, body, paint, doors, wheels, glass: [gh], parts, dims: [4.93, 1.7, W], params, dispose };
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
