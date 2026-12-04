import * as THREE from 'three';
import { faceFrame, facePoint, volumeOff } from '../models/climbRock.js';
import { clipsOf } from '../sim/climbGym.js';
import { anchorOf } from '../ai/topRope.js';
import { patchShader } from './shaderPatch.js';

/**
 * A gym's wall drawn (models/climbRock.js surface 'gym', PLAN3 DR), in the rock's own frame (x across,
 * y up, the face looking along +z): where the crag's face is a fine mesh of its SDF, a gym's is
 *
 *  - the plywood face: a grid over the wall moved out by its volumes (relief), painted (each wall
 *    its colour), its panels' seams and the grid of T-nuts (the bolt holes) in a texture; the
 *    volumes in their own colours (plywood edges, a contrasting paint);
 *  - the holds: resin shapes by kind (jugs, crimps, edges, pockets, slopers, pinches, side-pulls,
 *    underclings), each where its feature is and turned with the face, in its route's colour (one
 *    instanced mesh per kind), the bolt in each; chalk on their tops (more on the starts and the
 *    hard ones), ticks of tape by each route's start holds;
 *  - the edges and the back (a steel frame, plywood edges);
 *  - the rope gear: on the lead wall quickdraws up each route and the anchors, on the top-rope wall
 *    the anchors with the rope through them hanging down to the floor (when no one is on it), the
 *    auto-belays' boxes on top with their straps.
 *
 * Plain three.js; no SDF sampled (the crag's face mesh is: a gym's wall 12 m high would be millions
 * of samples).
 */
const lumpy = (geo, a = 0.08, seed = 1) => {
  const P = geo.attributes.position;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
    const n = 1 + a * (Math.sin(x * 9.1 + seed) * Math.sin(y * 7.3 + seed * 2) + 0.5 * Math.sin(z * 11.7 + seed * 3));
    P.setXYZ(i, x * n, y * n, z * n);
  }
  geo.computeVertexNormals();
  return geo;
};
/** The holds' shapes (unit; x across, y up, z out of the wall), by feature type. */
function holdGeos() {
  const half = (g) => {
    // (only the part in front of the wall: z ≥ 0)
    const P = g.attributes.position;
    for (let i = 0; i < P.count; i++) if (P.getZ(i) < 0) P.setZ(i, 0);
    g.computeVertexNormals();
    return g;
  };
  const S = (w, h, d, seg = 14, a = 0.08, seed = 1) => half(lumpy(new THREE.SphereGeometry(1, seg, Math.max(6, seg >> 1)).scale(w, h, d), a, seed));
  return {
    jug: S(0.1, 0.055, 0.06, 16, 0.1, 1).translate(0, 0.005, 0),
    crimp: S(0.065, 0.022, 0.026, 12, 0.05, 2),
    ledge: S(0.16, 0.035, 0.045, 14, 0.06, 3),
    pocket: S(0.075, 0.07, 0.045, 14, 0.08, 4),
    sloper: S(0.17, 0.15, 0.075, 18, 0.05, 5),
    flake: S(0.03, 0.1, 0.05, 12, 0.08, 6),
    underflake: S(0.1, 0.035, 0.05, 12, 0.08, 7).translate(0, -0.01, 0),
    shelf: S(0.45, 0.05, 0.08, 16, 0.04, 8),
    crack: S(0.03, 0.3, 0.02, 8, 0.02, 9),
  };
}
const GEOS = { v: null };

/** The plywood: panel seams every 1.22 m, the T-nuts every 0.2 m (a texture in the page; flat in node). */
let PLY = null;
function plyTexture() {
  if (PLY !== null) return PLY;
  if (typeof document === 'undefined' || typeof document.createElement('canvas').getContext !== 'function') return (PLY = undefined);
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const x = c.getContext('2d');
  x.fillStyle = '#fff';
  x.fillRect(0, 0, 512, 512);
  // (a faint grain and scuffs: shoe rubber low down is the wall's own, drawn by the face's vertex colour)
  for (let k = 0; k < 900; k++) {
    x.fillStyle = `rgba(0,0,0,${0.015 + Math.random() * 0.025})`;
    x.fillRect(Math.random() * 512, Math.random() * 512, 2 + Math.random() * 30, 1);
  }
  // the T-nuts: 6 × 6 over the tile (1.22 m), dark holes with a ring
  for (let i = 0; i < 6; i++)
    for (let j = 0; j < 6; j++) {
      const px = ((i + 0.5) * 512) / 6, py = ((j + 0.5) * 512) / 6;
      x.fillStyle = 'rgba(40,40,40,0.55)';
      x.beginPath();
      x.arc(px, py, 4, 0, Math.PI * 2);
      x.fill();
      x.fillStyle = 'rgba(10,10,10,0.9)';
      x.beginPath();
      x.arc(px, py, 2, 0, Math.PI * 2);
      x.fill();
    }
  // the panel's seam round its edge
  x.strokeStyle = 'rgba(0,0,0,0.35)';
  x.lineWidth = 3;
  x.strokeRect(0, 0, 512, 512);
  PLY = new THREE.CanvasTexture(c);
  PLY.wrapS = PLY.wrapT = THREE.RepeatWrapping;
  PLY.colorSpace = THREE.SRGBColorSpace;
  PLY.anisotropy = 8;
  return PLY;
}
/** Each wall's paint (by its seed): light greys, a dark comp wall, a teal one, a sand one. */
const PAINTS = ['#d8d5ce', '#cfd3d6', '#3b3f45', '#2f6f78', '#c8bba2', '#e1ddd4', '#55606b'];
const VOLUME_PAINTS = ['#24262a', '#f0eee8', '#c9452e', '#6a8fb0', '#d8b24a'];

/** The chalk on the holds: whiter where their tops face up, by each one's amount (an instance attribute). */
function chalkMaterial(base) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62, metalness: 0, ...base });
  patchShader(m, 'climbGymWall:104', (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float iChalk;\nvarying float vChalk;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vec3 wn = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal);\n  vChalk = iChalk * smoothstep(0.05, 0.85, wn.y);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vChalk;')
      .replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.89, 0.86), clamp(vChalk, 0.0, 0.85));');
  });
  m.customProgramCacheKey = () => 'gymHoldChalk';
  return m;
}

/**
 * The wall's group (its rock frame). Shared materials in M (made once by the caller): { hold, bolt,
 * tape, steel, rope, edge }.
 */
export function gymWallGroup(rec, M) {
  const S = rec.spec;
  const g = new THREE.Group();
  g.name = 'gymWall';
  const F = faceFrame(S.lean, S);
  const paint = new THREE.Color(PAINTS[(S.seed ?? 1) % PAINTS.length]);
  // ---- the face: a grid moved out by the volumes; vertex colours (paint, the volumes', rubber marks low)
  const step = S.relief?.length ? 0.05 : 0.25;
  const nu = Math.ceil(S.w / step) + 1, nv = Math.ceil(S.h / step) + 1;
  const pos = new Float32Array(nu * nv * 3), col = new Float32Array(nu * nv * 3), uv = new Float32Array(nu * nv * 2);
  const vols = (S.relief ?? []).filter((r) => r.type === 'volume');
  const vcol = vols.map((_, k) => new THREE.Color(VOLUME_PAINTS[(k + (S.seed ?? 0)) % VOLUME_PAINTS.length]));
  const tmp = new THREE.Color();
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const u = -S.w / 2 + Math.min(S.w, i * step), v = Math.min(S.h, j * step);
      const q = facePoint(F, u, v);
      const n = (j * nu + i) * 3;
      pos[n] = q[0];
      pos[n + 1] = q[1];
      pos[n + 2] = q[2] + 0.002;
      uv[(j * nu + i) * 2] = u / 1.22;
      uv[(j * nu + i) * 2 + 1] = v / 1.22;
      let best = -1, bo = 0.004;
      vols.forEach((R, k) => {
        const o = volumeOff(R, u, v);
        if (o > bo) (bo = o), (best = k);
      });
      tmp.copy(best >= 0 ? vcol[best] : paint);
      // (shoe rubber on the wall low down: grey smears below a metre)
      if (best < 0 && v < 1.0) tmp.lerp(new THREE.Color('#5a5753'), 0.18 * (1 - v) * (0.5 + 0.5 * Math.sin(u * 13.1) * Math.sin(v * 7.7)));
      col[n] = tmp.r;
      col[n + 1] = tmp.g;
      col[n + 2] = tmp.b;
    }
  const idx = [];
  for (let j = 0; j < nv - 1; j++)
    for (let i = 0; i < nu - 1; i++) {
      const a = j * nu + i, b = a + 1, c = a + nu, d = c + 1;
      idx.push(a, b, d, a, d, c);
    }
  const fg = new THREE.BufferGeometry();
  fg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  fg.setAttribute('color', new THREE.BufferAttribute(col, 3));
  fg.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  fg.setIndex(idx);
  fg.computeVertexNormals();
  const face = new THREE.Mesh(fg, M.face);
  face.castShadow = face.receiveShadow = true;
  g.add(face);
  // ---- its edges and back: the plywood's edge, the frame behind (a box along the face)
  const t = Math.tan(S.lean), D = S.depth ?? 0.3, c = Math.cos(S.lean);
  const v8 = [[-S.w / 2, 0, 0], [S.w / 2, 0, 0], [S.w / 2, S.h, S.h * t], [-S.w / 2, S.h, S.h * t], [-S.w / 2, 0, -D / c], [S.w / 2, 0, -D / c], [S.w / 2, S.h, S.h * t - D / c], [-S.w / 2, S.h, S.h * t - D / c]];
  const quads = [[1, 5, 6, 2], [4, 0, 3, 7], [3, 2, 6, 7], [5, 4, 7, 6]];
  const hp = [];
  for (const q of quads) for (const k of [0, 1, 2, 0, 2, 3]) hp.push(...v8[q[k]]);
  const hg = new THREE.BufferGeometry();
  hg.setAttribute('position', new THREE.Float32BufferAttribute(hp, 3));
  hg.computeVertexNormals();
  const hull = new THREE.Mesh(hg, M.edge);
  hull.castShadow = hull.receiveShadow = true;
  g.add(hull);
  // ---- the holds: one instanced mesh per kind, each in its route's colour, chalked
  GEOS.v ??= holdGeos();
  const byType = new Map();
  const routes = new Map((S.routes ?? []).map((r) => [r.id, r]));
  for (const f of S.features) {
    const type = GEOS.v[f.type] ? f.type : 'jug';
    if (!byType.has(type)) byType.set(type, []);
    byType.get(type).push(f);
  }
  const m4 = new THREE.Matrix4(), basis = new THREE.Matrix4(), sc = new THREE.Vector3();
  const N0 = new THREE.Vector3(...F.N), U0 = new THREE.Vector3(...F.U);
  const bolts = [];
  const tapes = [];
  for (const [type, list] of byType) {
    const mesh = new THREE.InstancedMesh(GEOS.v[type], M.hold, list.length);
    const chalk = new Float32Array(list.length);
    list.forEach((f, k) => {
      const P = facePoint(F, f.u, f.v);
      // (turned with the face where a volume slopes under it)
      const gu = (F.off(f.u + 0.03, f.v) - F.off(f.u - 0.03, f.v)) / 0.06, gv = (F.off(f.u, f.v + 0.03) - F.off(f.u, f.v - 0.03)) / 0.06;
      const N = N0.clone().addScaledVector(new THREE.Vector3(1, 0, 0), -gu).addScaledVector(U0, -gv).normalize();
      const X = new THREE.Vector3().crossVectors(U0, N).normalize();
      const U = new THREE.Vector3().crossVectors(N, X).normalize();
      // (a little turn of its own, as a setter sets it)
      const a = (Math.sin(f.u * 17.3 + f.v * 9.1) * 0.35) * (type === 'flake' || type === 'crack' ? 0.3 : 1);
      const Xr = X.clone().multiplyScalar(Math.cos(a)).addScaledVector(U, Math.sin(a));
      const Ur = U.clone().multiplyScalar(Math.cos(a)).addScaledVector(X, -Math.sin(a));
      basis.makeBasis(Xr, Ur, N);
      const s = f.size ?? 1;
      sc.set(s, s, s);
      m4.copy(basis).scale(sc).setPosition(P[0], P[1], P[2]);
      mesh.setMatrixAt(k, m4);
      const rt = routes.get(f.route);
      mesh.setColorAt(k, new THREE.Color(rt?.hex ?? '#888888'));
      // chalk: more on the hand holds a route starts on and on the hard ones, little on foot chips
      const hard = (rt?.d ?? 2) / 5;
      chalk[k] = type === 'ledge' && (f.size ?? 1) < 0.5 ? 0.1 : Math.min(0.8, 0.25 + 0.35 * hard + (f.start ? 0.2 : 0) + 0.15 * Math.abs(Math.sin(f.u * 31 + f.v * 13)));
      bolts.push([P[0] + N.x * 0.035 * s, P[1] + N.y * 0.035 * s, P[2] + N.z * 0.035 * s, N]);
      if (f.start) tapes.push({ P, N, X, U, hex: rt?.hex ?? '#fff' });
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    // (the chalk attribute per instance: on a clone of the shared geometry, so each wall has its own)
    const geo = GEOS.v[type].clone();
    geo.setAttribute('iChalk', new THREE.InstancedBufferAttribute(chalk, 1));
    mesh.geometry = geo;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);
  }
  // the bolts in the holds (their heads), the start tapes (a strip under each start hold)
  if (bolts.length) {
    const bm = new THREE.InstancedMesh(M.boltGeo, M.bolt, bolts.length);
    const q = new THREE.Quaternion(), yUp = new THREE.Vector3(0, 1, 0);
    bolts.forEach(([x, y, z, N], k) => {
      q.setFromUnitVectors(yUp, N);
      m4.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1));
      bm.setMatrixAt(k, m4);
    });
    g.add(bm);
  }
  if (tapes.length) {
    const tm = new THREE.InstancedMesh(M.tapeGeo, M.tape, tapes.length);
    tapes.forEach((T, k) => {
      basis.makeBasis(T.X, T.U, T.N);
      m4.copy(basis).setPosition(T.P[0] - T.U.x * 0.1 + T.N.x * 0.004, T.P[1] - T.U.y * 0.1 + T.N.y * 0.004, T.P[2] - T.U.z * 0.1 + T.N.z * 0.004);
      tm.setMatrixAt(k, m4);
      tm.setColorAt(k, new THREE.Color(T.hex));
    });
    g.add(tm);
  }
  // ---- the rope gear
  const parts = [];
  const steel = [];
  if (S.belay && S.belay !== 'none')
    for (const rt of S.routes ?? []) {
      const A = anchorOf(S, rt.u);
      // the anchor: a plate and two rings over the route's top
      steel.push(['plate', [A[0], S.h - 0.12, S.h * t + 0.01]]);
      if (S.belay === 'lead') for (const q of clipsOf(rec, rt)) steel.push(['draw', q]);
      if (S.belay === 'auto-belay') parts.push(['autoBelay', [rt.u, S.h + 0.25, S.h * t + 0.15]]);
    }
  for (const [kind, q] of steel) {
    if (kind === 'plate') {
      const m = new THREE.Mesh(M.plateGeo, M.steel);
      m.position.set(q[0], q[1], q[2] + 0.02);
      m.rotation.x = -S.lean;
      g.add(m);
    } else {
      // a quickdraw: the hanger on the wall, a dogbone sling hanging from it, the rope-end carabiner
      const d = new THREE.Group();
      const sling = new THREE.Mesh(M.slingGeo, M.sling);
      sling.position.set(0, -0.08, 0.03);
      const k1 = new THREE.Mesh(M.biner, M.steel);
      k1.position.set(0, -0.01, 0.025);
      const k2 = k1.clone();
      k2.position.set(0, -0.16, 0.035);
      d.add(sling, k1, k2);
      d.position.set(q[0], q[1], q[2] - 0.03);
      g.add(d);
    }
  }
  for (const [, q] of parts) {
    const box = new THREE.Mesh(M.autoGeo, M.autoMat);
    box.position.set(q[0], q[1], q[2]);
    g.add(box);
  }
  g.userData.gym = true;
  return g;
}

/** The shared materials and shapes of the gyms' walls (once per renderer). */
export function gymWallMaterials() {
  const ply = plyTexture();
  return {
    face: new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.86, metalness: 0, map: ply ?? null }),
    edge: new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.7, metalness: 0.3 }),
    hold: chalkMaterial({ roughness: 0.55 }),
    bolt: new THREE.MeshStandardMaterial({ color: 0x1a1a1c, roughness: 0.4, metalness: 0.8 }),
    boltGeo: new THREE.CylinderGeometry(0.009, 0.009, 0.006, 8),
    tape: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }),
    tapeGeo: new THREE.PlaneGeometry(0.07, 0.025),
    steel: new THREE.MeshStandardMaterial({ color: 0xb8bcc2, roughness: 0.3, metalness: 0.9 }),
    plateGeo: new THREE.BoxGeometry(0.12, 0.2, 0.02),
    biner: new THREE.TorusGeometry(0.022, 0.004, 6, 12),
    sling: new THREE.MeshStandardMaterial({ color: 0x2b7bd6, roughness: 0.8 }),
    slingGeo: new THREE.BoxGeometry(0.022, 0.13, 0.008),
    autoGeo: new THREE.BoxGeometry(0.32, 0.4, 0.22),
    autoMat: new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.5, metalness: 0.2 }),
  };
}
