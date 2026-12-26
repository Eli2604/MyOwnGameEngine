import * as THREE from 'three';
import { makeCloth, stepNet, setPin } from '../sim/lines.js';
import { gearRigs } from '../ai/gearRigs.js';
import { tuned } from '../rig/rigTuning.js';
import { FUR_WIND } from '../render/furShade.js';

/**
 * A carried banner as live cloth (FEAT-243, the kit's banner: kit/weapons/banner on a banner spear, operator/kitGear.js):
 * a net of the one line simulation (sim/lines.js makeCloth, stepNet) laid over the banner's sheet as its file has it,
 * its hoist (the edge by the pole) pinned to the pole as the man carries it, the rest flying in the wind where he is
 * (his windLocal, else the view's FUR_WIND) and swinging as he moves. The file's own mesh (its swallowtail, its hem) is
 * kept and moved with the net: each of its vertices at its place on the sheet (across from the hoist, down from the
 * top), bilinear in the net's points. Its numbers from the banner spear's rig file (polearms.rig.json, `banner.*`).
 *
 *   BANNER                 { material, spacing, damp, sub, windK, gust, maxStep, reset, wave } (live)
 *   bindBanner(sword)      → its live banner { mesh, N, … } (its own copy of the geometry), or null (no banner yet:
 *                            its file still coming)
 *   stepBanner(B, dt, W)   stepped (W: the wind, a Vector4 x, y, z, gust), its mesh moved
 *   bannerStep(fig, dt)    the figure's (operator/rig.js each frame while he holds a banner spear)
 */
const DEF = { material: 'linen', spacing: 0.06, damp: 0.8, sub: 4, windK: 1, gust: 0.35, maxStep: 1 / 30, reset: 2, wave: 0.01 };
const REF = gearRigs('weapon').find((r) => r.id === 'bannerSpear');
/** The banner's numbers (its rig file's `banner.*`; the Rig's edit plays). */
export const BANNER = REF ? tuned(`${REF.file}#bannerSpear`, DEF, { group: 'banner' }) : { ...DEF };

const _m = new THREE.Matrix4(), _inv = new THREE.Matrix4(), _v = new THREE.Vector3(), _d = new THREE.Vector3();

/** Is o the banner (or in it): kitGear marks the file's 'Banner' piece (userData.banner). */
function inBanner(o, top) {
  for (let p = o; p && p !== top; p = p.parent) if (p.userData?.banner || /^banner$/i.test(p.name ?? '')) return true;
  return false;
}

/** The banner spear's live banner (its sheet from the file's mesh as it hangs in the grip's frame). */
export function bindBanner(sword) {
  let mesh = null;
  sword.traverse((o) => {
    if (!mesh && o.isMesh && o.geometry?.attributes?.position && inBanner(o, sword)) mesh = o;
  });
  if (!mesh) return null;
  sword.updateWorldMatrix(true, true);
  // its own geometry (the file's is shared by every banner)
  mesh.geometry = mesh.geometry.clone();
  const P = mesh.geometry.attributes.position, n = P.count;
  // its vertices in the grip's frame (the pole along +y, the head up)
  _m.copy(sword.matrixWorld).invert().multiply(mesh.matrixWorld);
  const S = new Float32Array(n * 3);
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k < n; k++) {
    _v.fromBufferAttribute(P, k).applyMatrix4(_m);
    S[k * 3] = _v.x;
    S[k * 3 + 1] = _v.y;
    S[k * 3 + 2] = _v.z;
    for (let q = 0; q < 3; q++) (lo[q] = Math.min(lo[q], S[k * 3 + q])), (hi[q] = Math.max(hi[q], S[k * 3 + q]));
  }
  // the sheet: across (x or z, the broader), down (−y); its hoist the edge nearest the pole
  const a = hi[0] - lo[0] >= hi[2] - lo[2] ? 0 : 2, t = 2 - a;
  const atMin = Math.abs(lo[a]) <= Math.abs(hi[a]);
  const hoist = atMin ? lo[a] : hi[a], dir = atMin ? 1 : -1;
  const W = Math.max(0.05, hi[a] - lo[a]), H = Math.max(0.05, hi[1] - lo[1]), top = hi[1], mid = (lo[t] + hi[t]) / 2;
  const O = [0, top, 0];
  O[a] = hoist;
  O[t] = mid;
  const u = [0, 0, 0];
  u[a] = dir;
  // each vertex its place on the sheet: across, down (0..1), off it
  const uv = new Float32Array(n * 3);
  for (let k = 0; k < n; k++) {
    uv[k * 3] = Math.min(1, Math.max(0, ((S[k * 3 + a] - hoist) * dir) / W));
    uv[k * 3 + 1] = Math.min(1, Math.max(0, (top - S[k * 3 + 1]) / H));
    uv[k * 3 + 2] = S[k * 3 + t] - mid;
  }
  const B = { sword, mesh, uv, O, u, W, H, a, t, N: null, pinL: [], pinW: [], last: null, time: 0 };
  B.N = makeCloth({ material: BANNER.material, origin: toW(B, O), u: dirW(sword, u), v: dirW(sword, [0, -1, 0]), width: W, height: H, spacing: BANNER.spacing, damp: BANNER.damp, sub: BANNER.sub });
  B.N.touch = false;
  B.N.name = 'banner';
  // the hoist pinned to the pole down its length (each its own point of the pole, the grip's frame)
  const N = B.N;
  for (let j = 0; j < N.rows; j++) {
    const L = [O[0], O[1] - j * N.dy, O[2]];
    const w = toW(B, L);
    B.pinL.push(L);
    B.pinW.push(w);
    setPin(N, j * N.cols, () => w, { kind: 'pole' });
  }
  mesh.frustumCulled = false; // (it flies out of the file's bounds)
  return B;
}
const toW = (B, p) => _v.set(p[0], p[1], p[2]).applyMatrix4(B.sword.matrixWorld).toArray();
const dirW = (sword, d) => _d.set(d[0], d[1], d[2]).transformDirection(sword.matrixWorld).toArray();

/**
 * The net laid on the sheet again where the pole is now (at the start, after a jump): a cloth's own little wave in it
 * (off the sheet, growing from the hoist: a sheet laid dead flat only shears in its plane, it never folds).
 */
function relay(B) {
  const N = B.N;
  const u = dirW(B.sword, B.u), v = dirW(B.sword, [0, -1, 0]), O = toW(B, B.O);
  const nn = [0, 0, 0];
  nn[B.t] = 1;
  const w = dirW(B.sword, nn);
  for (let j = 0; j < N.rows; j++)
    for (let i = 0; i < N.cols; i++) {
      const k = (i + j * N.cols) * 3, off = BANNER.wave * (i / (N.cols - 1)) * Math.sin(1.7 * j + 2.3 * i);
      for (let q = 0; q < 3; q++) N.x[k + q] = N.px[k + q] = O[q] + u[q] * i * N.dx + v[q] * j * N.dy + w[q] * off;
    }
}

/** Stepped by dt in the wind W ({ x, y, z, w: gust }: world m/s); its mesh moved with the net. */
export function stepBanner(B, dt, W = null) {
  const { sword, mesh, N } = B;
  sword.updateWorldMatrix(true, false);
  mesh.updateWorldMatrix(false, false);
  for (let j = 0; j < B.pinL.length; j++) {
    const L = B.pinL[j], w = B.pinW[j];
    _v.set(L[0], L[1], L[2]).applyMatrix4(sword.matrixWorld);
    (w[0] = _v.x), (w[1] = _v.y), (w[2] = _v.z);
  }
  // (a jump: a cut in a film, a man placed: laid flat again there)
  const p0 = B.pinW[0];
  if (!B.last || Math.hypot(p0[0] - B.last[0], p0[1] - B.last[1], p0[2] - B.last[2]) > BANNER.reset) relay(B);
  B.last = p0.slice();
  const h = Math.min(Math.max(0, dt), BANNER.maxStep);
  if (h > 0) {
    B.time += h;
    const k = BANNER.windK * (1 + BANNER.gust * (W?.w ?? 0) * Math.sin(B.time * 6.1) * Math.sin(B.time * 1.3 + 0.7));
    const wx = (W?.x ?? 0) * k, wy = (W?.y ?? 0) * k, wz = (W?.z ?? 0) * k;
    stepNet(N, h, { windOn: true, windAt: (p, out) => ((out[0] = wx), (out[1] = wy), (out[2] = wz), out) });
  }
  // the file's mesh on the net (its vertices bilinear in the net's points), into its own frame
  const P = mesh.geometry.attributes.position, uv = B.uv, x = N.x, C = N.cols, R = N.rows;
  _inv.copy(mesh.matrixWorld).invert();
  for (let k = 0; k < P.count; k++) {
    const gi = uv[k * 3] * (C - 1), gj = uv[k * 3 + 1] * (R - 1);
    const i0 = Math.min(C - 2, Math.floor(gi)), j0 = Math.min(R - 2, Math.floor(gj));
    const fi = gi - i0, fj = gj - j0;
    const a = (i0 + j0 * C) * 3, b = a + 3, c = a + C * 3, d = c + 3;
    const wa = (1 - fi) * (1 - fj), wb = fi * (1 - fj), wc = (1 - fi) * fj, wd = fi * fj;
    _v.set(x[a] * wa + x[b] * wb + x[c] * wc + x[d] * wd, x[a + 1] * wa + x[b + 1] * wb + x[c + 1] * wc + x[d + 1] * wd, x[a + 2] * wa + x[b + 2] * wb + x[c + 2] * wc + x[d + 2] * wd).applyMatrix4(_inv);
    P.setXYZ(k, _v.x, _v.y, _v.z);
  }
  P.needsUpdate = true;
  mesh.geometry.computeVertexNormals();
  return B;
}

/** The figure's banner (fig.sword a banner spear): bound once its file is in, stepped in the wind at him. */
export function bannerStep(fig, dt) {
  const s = fig.sword;
  if (!s?.parent) return null;
  let B = s.userData.liveBanner;
  if (!B) {
    B = bindBanner(s);
    if (!B) return null;
    s.userData.liveBanner = B;
  }
  return stepBanner(B, dt, fig.windLocal ?? FUR_WIND.value);
}
