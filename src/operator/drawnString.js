/**
 * A drawn string (FEAT-216's bow, FEAT-198's crossbow): a cord from one tip through the nock to the other tip, two thin
 * tubes in the string's own library material (render/materials.js mat('rope'), or the piece's from its file), set each
 * frame where the nock is; and its quiver after a loose. One mesh, one draw.
 *
 *   makeCords(material, r)    the cords' mesh (its geometry its own: set in place)
 *   setCords(mesh, a, n, b)   from tip a through the nock n to tip b (Vector3s in the mesh's frame)
 *   quiver(since, amp)        the string's swing since the snap (m: amp × a damped sine)
 */
import * as THREE from 'three';

const SIDES = 5;
/** The quiver's frequency (rad/s) and how fast it dies away (s): a bow's or a crossbow's string at the snap. */
const QUIVER_W = 70, QUIVER_TAU = 0.09;

/** The cords' mesh: two runs of SIDES sides, r m thick. */
export function makeCords(material, r = 0.0015) {
  const geo = new THREE.BufferGeometry();
  // (two runs, each two rings of SIDES)
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(4 * SIDES * 3), 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(4 * SIDES * 3), 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(4 * SIDES * 2), 2));
  const idx = [];
  for (let run = 0; run < 2; run++) {
    const o = run * 2 * SIDES;
    for (let j = 0; j < SIDES; j++) {
      const a = o + j, b = o + ((j + 1) % SIDES), c = a + SIDES, d = b + SIDES;
      idx.push(a, b, c, b, d, c);
    }
  }
  geo.setIndex(idx);
  const m = new THREE.Mesh(geo, material);
  m.name = 'String';
  m.userData.cordR = r;
  m.frustumCulled = false;
  m.castShadow = false;
  return m;
}

const _d = new THREE.Vector3(), _u = new THREE.Vector3(), _w = new THREE.Vector3(), _n = new THREE.Vector3();
function ring(P, N, at, from, to, r) {
  _d.subVectors(to, from);
  if (_d.lengthSq() < 1e-12) _d.set(0, 1, 0);
  _d.normalize();
  // (any way across it: the one least along it)
  _u.set(Math.abs(_d.x) < 0.9 ? 1 : 0, Math.abs(_d.x) < 0.9 ? 0 : 1, 0).cross(_d).normalize();
  _w.crossVectors(_d, _u);
  for (let j = 0; j < SIDES; j++) {
    const t = (j / SIDES) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
    _n.copy(_u).multiplyScalar(c).addScaledVector(_w, s);
    for (const [k, p] of [[at + j, from], [at + j + SIDES, to]]) {
      P.setXYZ(k, p.x + _n.x * r, p.y + _n.y * r, p.z + _n.z * r);
      N.setXYZ(k, _n.x, _n.y, _n.z);
    }
  }
}

/** The cords from tip a through the nock n to tip b. */
export function setCords(mesh, a, n, b) {
  const G = mesh.geometry, P = G.attributes.position, N = G.attributes.normal;
  const r = mesh.userData.cordR ?? 0.0015;
  ring(P, N, 0, a, n, r);
  ring(P, N, 2 * SIDES, n, b, r);
  P.needsUpdate = true;
  N.needsUpdate = true;
}

/** The string's swing (m) since the snap: amp at the start, dying away. 0 before it (since < 0). */
export function quiver(since, amp) {
  if (!(since >= 0)) return 0;
  return amp * Math.sin(since * QUIVER_W) * Math.exp(-since / QUIVER_TAU);
}
