/**
 * The helicopter drawn (ai/helicopter.js flies it): a utility helicopter of the Black Hawk's kind, drawn from its
 * 📦 object (public/library/objects/vehicles/air/helicopter-detailed: the lofted fuselage with its panel texture and its
 * bump, the glass, the engines, the tail boom, the fin, the skids; the sliding doors, the main rotor, its four blades
 * and the tail rotor on the file's pivots; its levels of detail) and moved by its rig file
 * (public/examples/rigs/heli.rig.json, rig heliMesh: its joints, its pieces, its paint, where the discs are), not
 * built here (FEAT-200, PLAN3 GX: the code that built it was baked into the file and deleted).
 *
 * The engine's effects stay here: the rotors' blur discs (darker at the tips' path, four smears turning with them),
 * the door guns (aimed, flashing), an armed one's stub wings, pods, rails and turret.
 *
 * Frame: front +x, up +y, right +z, skids on y = 0 (the same as models/vehicleZones.js VEHICLE_ZONES.helicopter);
 * poseHeli sets the group's matrix from the helicopter's axes (heliAxes: makeBasis), so the zones, the seats and the
 * mesh agree. Every helicopter of the game is drawn with it (render/helis.js: the world's; rig/heli.js the rig's).
 *
 *   const m = buildHeliMesh({ color, arms });   // arms: h.arms (ai/heliArms.js); its file read before
 *                                               // (render/objectFiles.js loadObjectFiles: main.js reads the world's)
 *   scene.add(m.group);
 *   poseHeli(m, heli);   // every frame: where, attitude, its level of detail, rotors (blades or blur), doors, guns,
 *                        // what is shot away
 *   m.parts               // { fuselage, glass, doors, engines, rotor, blades, disc, tail, tailRotor, tailBlades,
 *                        //   tailDisc, skids } (a piece's group, a pivot's node, or the effects')
 *   m.model               // render/objectFiles.js': its pieces, its nodes, its materials
 *   m.dispose();
 */
import * as THREE from 'three';
import { heliAxes, DOOR, BOOM_ROOT, HELI, GUN_STOWED, gunStowed } from '../ai/helicopter.js';
import { MOUNT } from '../ai/heliArms.js';
import { mat } from './materials.js';
import { objectModel, drawsFrom } from './objectFiles.js';
import { fileShape, drawsShapesFrom } from './fileShapes.js';
import { rigOf, compileJoints, jointsPose } from '../rig/rigFiles.js';

export const HELI_OBJECT = 'vehicles/air/helicopter-detailed';
drawsFrom(HELI_OBJECT);
/**
 * Its guns and weapons are a library file too (WP-L): vehicles/air/heli-weapons, made by git e0001b44:scripts/makeRenderFiles.mjs
 * from the code that made them here (git e0001b44:scripts/renderFiles/heliMesh.mjs): the door gun and its ammunition box, the stub
 * wing, the rocket pod, a missile, the chin gun; each piece in the frame it is laid in here (render/fileShapes.js).
 */
export const HELI_WEAPONS = 'vehicles/air/heli-weapons';
drawsShapesFrom(HELI_WEAPONS);
const weapon = (name) => fileShape(HELI_WEAPONS, name) ?? new THREE.BufferGeometry();

const shadow = (m) => ((m.castShadow = m.receiveShadow = true), m);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** The rig file's (heli.rig.json heliMesh): its joints, pieces, paint and anchors. */
const RIG = () => rigOf('heli', 'heliMesh');

/** A copy of its file to draw, tinted from its paint to color (null: its file not read yet). */
function heliModel(color, o = {}) {
  const R = RIG();
  const paint = R.paint ?? {};
  const tint = color && paint.color && color.toLowerCase() !== paint.color.toLowerCase() ? { kind: paint.kind ?? 'paint', from: paint.color, to: color, pieces: R.painted ?? null } : null;
  return objectModel(R.object ?? HELI_OBJECT, { tint, ...o });
}
const needFile = (M) => {
  if (!M) throw new Error(`The helicopter's file (${RIG().object ?? HELI_OBJECT}) is not read yet: render/objectFiles.js loadObjectFiles first`);
  return M;
};
/** A rotor's blur (seen from its axis): faint, darker at the blades' tips' path, four smears that turn with it. */
function blurTexture(n = 4, S = 256) {
  const d = new Uint8Array(S * S * 4);
  for (let j = 0; j < S; j++)
    for (let i = 0; i < S; i++) {
      const x = (i + 0.5) / S - 0.5, y = (j + 0.5) / S - 0.5;
      const r = Math.hypot(x, y) * 2;
      const a = Math.atan2(y, x);
      let al = 0;
      if (r < 1 && r > 0.06) {
        const smear = 0.55 + 0.45 * Math.max(0, Math.cos(n * a)) ** 6; // (the blades a little darker where they just were)
        al = (0.1 + 0.1 * r) * smear;
        if (r > 0.9) al += 0.22 * (1 - Math.abs(r - 0.955) / 0.05) ** 1.5 * (r < 1 ? 1 : 0); // (the tips' path)
        al *= clamp((1 - r) * 40, 0, 1); // (soft edge)
      }
      const k = (j * S + i) * 4;
      d[k] = d[k + 1] = d[k + 2] = 22;
      d[k + 3] = clamp(al, 0, 1) * 255;
    }
  const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  t.name = 'heli:blur';
  return t;
}
let BLUR_TEX = null;
const blurTex = () => (BLUR_TEX ??= blurTexture());

/** The effects' materials (the discs, the guns' flashes; the guns and the weapons in the library's looks). */
function effectMats() {
  return {
    dark: mat('gunmetal', { color: 0x23262a, rough: 0.7, dirt: 0.2 }),
    metal: mat('aluminium', { color: 0x9a9fa4, rough: 0.4, dirt: 0.2 }),
    flash: new THREE.MeshBasicMaterial({ color: 0xffd080, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }),
    disc: new THREE.MeshBasicMaterial({ color: 0xffffff, map: blurTex(), transparent: true, opacity: 1, depthWrite: false, side: THREE.DoubleSide }),
    tailDisc: new THREE.MeshBasicMaterial({ color: 0xffffff, map: blurTex(), transparent: true, opacity: 1, depthWrite: false, side: THREE.DoubleSide }),
  };
}

/** Its glass drawn after what is behind it (the panes and the doors' windows: its transparent materials). */
function orderGlass(root) {
  root.traverse((o) => {
    if (o.isMesh && o.material?.transparent) o.renderOrder = 1;
  });
}

/** The materials of its pieces' meshes of a look kind (its levels built so far share them). */
function piecesMaterials(M, names, kind) {
  const out = new Set();
  for (const n of names) for (const x of M.meshesOf(n)) if (!kind || x.material?.userData?.matSrc?.kind === kind) out.add(x.material);
  return [...out];
}

/**
 * The tail boom broken off (ai/helicopter.js shed('tailBoom')): the file's boom, fin, stabiliser, tail rotor and its
 * torn end, as one group whose origin is the break. Posed by poseTail from its debris entry ({ p, yaw, pitch, roll,
 * tailAngle }: the helicopter's frame, at the break).
 */
export function buildTailMesh(color = '#4a5240') {
  const R = RIG();
  const M = needFile(heliModel(color));
  const keep = new Set(R.tailPieces ?? ['Tail', 'Tail rotor', 'Tail blades', 'Torn end']);
  for (const [n, p] of M.pieces) p.visible = keep.has(n);
  const g = new THREE.Group();
  g.matrixAutoUpdate = false;
  M.group.position.set(-BOOM_ROOT[0], -BOOM_ROOT[1], -BOOM_ROOT[2]);
  g.add(M.group);
  orderGlass(g);
  g.userData.tailRotor = M.nodes.get('tailRotor') ?? null;
  g.userData.dispose = () => M.dispose();
  return g;
}
/** The detached tail where its debris entry says. */
export function poseTail(g, d) {
  const A = heliAxes(d.yaw, d.pitch, d.roll);
  g.matrix.makeBasis(_f.set(...A.f), _u.set(...A.u), _r.set(...A.r)).setPosition(d.p[0], d.p[1], d.p[2]);
  g.matrixWorldNeedsUpdate = true;
  if (g.userData.tailRotor) g.userData.tailRotor.rotation.z = d.tailAngle ?? 0;
}

// ------------------------------------------------------------------ the helicopter

export function buildHeliMesh({ color = '#4a5240', arms = null } = {}) {
  const R = RIG();
  // (its own materials: its glass cracks white and its paint burns, each helicopter alone)
  const M = needFile(heliModel(color, { unique: true }));
  const group = new THREE.Group();
  group.matrixAutoUpdate = false;
  const body = M.group;
  group.add(body);
  const mats = effectMats();
  const piece = (n) => M.pieces.get(n) ?? new THREE.Group();
  const node = (n) => M.nodes.get(n) ?? new THREE.Group();
  const A = R.anchors ?? {};
  const rotor = node('mainRotor'), tailRotor = node('tailRotor'), tail = node('tail');
  const blades = (R.blades ?? ['blade1', 'blade2', 'blade3', 'blade4']).map(node);
  const tailBlades = piece(R.tailBlades ?? 'Tail blades');
  const doors = { L: node('doorL'), R: node('doorR') };
  const stub = piece(R.stub ?? 'Stub'), ragged = piece(R.torn ?? 'Torn end');
  stub.visible = ragged.visible = false;
  orderGlass(body);

  // --- the blur discs (the engine's: in the rotors' planes, where the rig file puts them)
  const disc = new THREE.Mesh(new THREE.CircleGeometry(HELI.rotorR, 64).rotateX(-Math.PI / 2), mats.disc);
  disc.position.set(...(A.disc ?? [0, 0, 0]));
  disc.renderOrder = 2;
  rotor.add(disc);
  const tailDisc = new THREE.Mesh(new THREE.CircleGeometry(A.tailDiscR ?? 1.65, 40), mats.tailDisc);
  tailDisc.position.set(...(A.tailDisc ?? [0, 0, 0.06]));
  tailDisc.renderOrder = 2;
  tailRotor.add(tailDisc);

  // --- the door guns: the pintle gun on a swivel pointing out (+z of the gun group), its flash
  const guns = {};
  for (const s of [-1, 1]) {
    const k = s < 0 ? 'L' : 'R';
    const at = DOOR.gun(s);
    const g = new THREE.Group();
    g.position.set(...at);
    body.add(g);
    // (its receiver and barrel, its ammunition box: the weapons' file)
    g.add(new THREE.Mesh(weapon('Door gun'), mats.dark), new THREE.Mesh(weapon('Ammo box'), mats.metal));
    const flash = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.4, 8, 1, true), mats.flash);
    flash.rotation.x = Math.PI / 2;
    flash.position.set(0, 0.02, 1.2);
    flash.visible = false;
    g.add(flash);
    g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, -0.15, s).normalize());
    guns[k] = { g, flash, side: s };
  }
  // its own materials the battle changes: the glass (cracked white), the paint (burnt dark)
  const painted = R.painted ?? ['Fuselage', 'Engines', 'Tail', 'Door L', 'Door R', 'Stub'];
  mats.glass = piecesMaterials(M, [R.glass ?? 'Glass'], null)[0] ?? null;
  mats.paints = piecesMaterials(M, painted, R.paint?.kind ?? 'paint');
  mats.paint = mats.paints[0] ?? mats.dark;
  const parts = { fuselage: piece('Fuselage'), glass: piece(R.glass ?? 'Glass'), doors, engines: piece('Engines'), rotor, blades, disc, tail, tailRotor, tailBlades, tailDisc, skids: piece('Skids') };
  const m = { group, body, model: M, joints: compileJoints(R.joints, Object.fromEntries(M.nodes)), state: { doors: {} }, level: M.level, rotor, blades, disc, tail, tailRotor, tailBlades, tailDisc, stub, ragged, doors, guns, glass: parts.glass, mats, parts };
  if (arms) m.weapons = buildWeapons(body, mats, arms);
  m.dispose = () => {
    // (the file's geometry and the library's materials stay: the next helicopter's; the effects' go)
    group.traverse((o) => !o.geometry?.userData.shared && o.geometry?.dispose()); // (the files' shapes: shared)
    for (const k of ['flash', 'disc', 'tailDisc']) mats[k].dispose();
    M.dispose();
  };
  return m;
}

const _z = new THREE.Vector3(0, 0, 1);
const _d = new THREE.Vector3();
const _f = new THREE.Vector3();
const _u = new THREE.Vector3();
const _r = new THREE.Vector3();
const NO_DOORS = {};

/**
 * How the main rotor is seen at a rotor speed (of flight rpm): its blades while it turns slowly,
 * the blur disc as it comes up to speed (both in between). { blades, disc (its opacity) }.
 */
export function rotorLook(omega) {
  const w = clamp(omega ?? 0, 0, 1);
  return { blades: w < 0.72, disc: clamp((w - 0.35) / 0.4, 0, 1) };
}

/** The mesh as helicopter h is now: placed and tilted, rotors turned, doors slid, guns aimed, flashes, what is gone. */
export function poseHeli(m, h, time = h.time) {
  const A = heliAxes(h.yaw, h.pitch, h.roll);
  m.group.matrix.makeBasis(_f.set(...A.f), _u.set(...A.u), _r.set(...A.r)).setPosition(h.p[0], h.p[1], h.p[2]);
  m.group.matrixWorldNeedsUpdate = true;
  // its level of detail (by its size on the screen: render/objectFiles.js); a level built anew: its glass ordered
  if (m.model.lodAt(h.p[0], h.p[1], h.p[2]) !== m.level) {
    m.level = m.model.level;
    orderGlass(m.body);
  }
  // the rig file's joints: the rotors turned (the main one counter-clockwise seen from above), the blades flapping
  // and drooping a little with the rotor slowing (still: they sag), the doors slid aft
  const S = m.state;
  S.rotorAngle = h.rotorAngle;
  S.tailAngle = h.tailAngle;
  S.droop = -0.04 * (1 - h.omega);
  S.doors = h.doors ?? NO_DOORS;
  jointsPose(m.joints, S);
  // its blades gone, nothing turning
  const L = rotorLook(h.omega);
  for (const b of m.blades) b.visible = h.blades > 0 && L.blades;
  m.disc.visible = h.blades > 0 && L.disc > 0.02;
  m.disc.material.opacity = L.disc;
  const tailOn = !h.gone?.has('tailRotor');
  m.tailRotor.visible = tailOn;
  m.tailBlades.visible = L.blades;
  m.tailDisc.visible = tailOn && L.disc > 0.02;
  m.tailDisc.material.opacity = L.disc;
  // the boom shot through: gone from here (it falls on its own: a debris entry, buildTailMesh), a torn stub left
  const boomGone = !!h.gone?.has('tailBoom');
  m.tail.visible = !boomGone;
  m.stub.visible = m.ragged.visible = boomGone;
  for (const [k, G] of Object.entries(m.guns)) {
    const g = h.guns?.[k];
    // (its door not open: the gun swung in on its arm, along the cabin wall, not out through the shut door,
    // FEAT-242; ai/helicopter.js gunStowed)
    if (gunStowed(h, k)) G.g.quaternion.setFromUnitVectors(_z, _d.set(...GUN_STOWED).normalize());
    else if (g?.dir) G.g.quaternion.setFromUnitVectors(_z, _d.set(...g.dir).normalize());
    G.flash.visible = !!g && time - (g.flash ?? -1) < 0.05;
    if (G.flash.visible) G.flash.rotation.z = Math.random() * 6;
  }
  if (m.weapons) poseWeapons(m.weapons, h, time);
  // the glass: cracked white once shot through
  if (m.mats.glass) {
    m.mats.glass.color.set(h.glass ? 0xb8c4cc : 0x23323c);
    m.mats.glass.opacity = h.glass ? 0.72 : 0.38;
  }
  // a burnt-out wreck goes dark
  if (h.crashed && h.fire > 0) for (const x of m.mats.paints) x.color.lerp(_burnt, 0.01);
}
const _burnt = new THREE.Color(0x1c1b19);


/**
 * An armed helicopter's weapons (ai/heliArms.js MOUNT): stub wings with a rocket pod each side
 * and missile rails outboard, a chin turret with its cannon (turned to where it aims, a flash).
 */
function buildWeapons(body, mats, arms) {
  const add = (geo, mat, p, parent = body) => {
    const m = shadow(new THREE.Mesh(geo, mat));
    m.position.set(...p);
    parent.add(m);
    return m;
  };
  const W = {};
  if (arms.rockets > 0 || arms.atgm > 0 || arms.aam > 0) {
    for (const s of [-1, 1]) {
      const wing = add(weapon('Stub wing'), mats.paint, [0.7, 1.35, s * 1.85]);
      wing.rotation.x = s * -0.08;
    }
  }
  W.pods = [];
  if (arms.rockets > 0) for (const s of [-1, 1]) {
    const pod = add(weapon('Rocket pod'), mats.dark, MOUNT.pod(s));
    pod.rotation.z = Math.PI / 2;
    W.pods.push(pod);
  }
  W.rails = [];
  const nm = (arms.atgm ?? 0) + (arms.aam ?? 0);
  for (let i = 0; i < Math.min(8, nm); i++) {
    const s = i % 2 ? 1 : -1;
    const k = Math.floor(i / 2);
    const mis = add(weapon('Missile'), mats.metal, [MOUNT.rail(s)[0], MOUNT.rail(s)[1] - (k % 2) * 0.22, s * (2.35 + Math.floor(k / 2) * 0.22)]);
    mis.rotation.z = Math.PI / 2;
    W.rails.push(mis);
  }
  W.nm = nm;
  if (arms.gun) {
    const tur = new THREE.Group();
    tur.position.set(...MOUNT.gun);
    body.add(tur);
    add(weapon('Chin gun'), mats.dark, [0, 0, 0], tur); // (its ball and cannon: the weapons' file)
    const flash = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.6, 8), mats.flash);
    flash.rotation.x = Math.PI / 2;
    flash.position.set(0, 0, 1.75);
    flash.visible = false;
    tur.add(flash);
    tur.quaternion.setFromUnitVectors(_z, new THREE.Vector3(1, -0.1, 0).normalize());
    W.turret = tur;
    W.flash = flash;
  }
  return W;
}
function poseWeapons(W, h, time) {
  const A = h.arms;
  if (!A) return;
  if (W.turret && A.gun) {
    if (A.gun.dir) W.turret.quaternion.setFromUnitVectors(_z, _d.set(...A.gun.dir).normalize());
    W.flash.visible = time - (A.gun.flash ?? -1) < 0.05;
  }
  // the missiles still on their rails
  const left = (A.atgm ?? 0) + (A.aam ?? 0);
  W.rails.forEach((m, i) => (m.visible = i < left));
}


/** A rotor blade (or the tail rotor) flying off: the file's blade (or its tail rotor), centred on its origin. */
export function buildBladeMesh(kind = 'blade', color = '#4a5240') {
  const R = RIG();
  const M = needFile(heliModel(color));
  const blade = kind === 'blade';
  const keep = new Set(blade ? [R.debrisBlade ?? 'Blade 1'] : ['Tail rotor', R.tailBlades ?? 'Tail blades']);
  for (const [n, p] of M.pieces) p.visible = keep.has(n);
  const c = blade ? [(HELI.rotorR + 0.55) / 2, (M.nodes.get('mainRotor')?.userData.at ?? [0, 3.62, 0])[1], 0] : M.nodes.get('tailRotor')?.userData.at ?? [-9.4, 3.15, 0.36];
  M.group.position.set(-c[0], -c[1], -c[2]);
  const g = new THREE.Group();
  g.add(M.group);
  g.userData.dispose = () => M.dispose();
  return g;
}
