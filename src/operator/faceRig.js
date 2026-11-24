/**
 * The face's rig: what makes the sculpted head (sculpt.js gFace) a face that moves. Pure JS (no
 * three.js): it runs in the sculpt's worker, on the main thread and in Node.
 *
 * The parts (head-local metres: x to his left, y up, z forward; sculpt.js P.H places the head):
 *  - Eyes: a pit in the skull for each (sculpt.js, an ellipsoid cut), an eyeball in it (a cap of a
 *    sphere, id 23: turned about its middle by the gaze) and two lids over it (id 20: patches of a
 *    sphere round the eyeball, their edges an almond; the upper one comes down over the eye, the
 *    lower one rises a little in a squint). The lids are placed by the vertex shader from their
 *    (u, v) alone, so they close exactly and are smooth at any spacing of the sculpt.
 *  - Mouth: the skin cut along the mouth's line (cutMouth: the mesh's vertices nearest it laid on it,
 *    doubled, the upper lip's above and the lower lip's below), a rim behind each lip, the mouth's
 *    inside (id 21) and two rows of teeth (id 22). Below the line everything turns with the jaw
 *    about its hinge by the ears, by a weight (jawWeight: 1 on the chin, fading over the cheeks, 0
 *    above the line and on the neck).
 *  - Brows, the mouth's corners, the lips: the skin moved by smooth fields round each.
 *
 * A pose is twelve numbers (three vec4 uniforms, garment.js uFA, uFB, uFG):
 *   A = jaw 0..1 open · lidL, lidR -0.3 wide .. 0 open .. 1 shut (L: his left, x > 0) · wide -1 pursed .. 1 spread
 *   B = browIn -1 drawn down and together .. 1 raised · browOut -1..1 · corner -1 down .. 1 up · lipUp 0..1 the upper lip raised
 *   G = gazeX (rad, + to his left) · gazeY (rad, + up) · squint 0..1 the lower lids raised · 0
 *
 *   FC                      the rig's measures
 *   addFaceParts(mesh, o)   the eyes (o.eyes), the mouth's cut, inside and teeth added to a sculpted head
 *   deformHead(h, id, uv, pose, out)   where a vertex goes for a pose (the vertex shader's maths, for the tests)
 *   FACE_VERT               the same in GLSL (garment.js puts it in the operator's vertex shader)
 */
export const FC = {
  // the eyes: the middle of the left one (the right mirrored), the eyeball's and the lids' radii
  E: [0.031, 0.017, 0.075],
  RE: 0.0135,
  RLU: 0.0147,
  RLL: 0.0144,
  // the pit: an ellipsoid's half-axes, its middle's z
  PIT: [0.0155, 0.0105, 0.016],
  PITZ: 0.086,
  // the orbit's hollow round the pit: an ellipsoid's middle (x mirrored) and half-axes
  HOLLOW: [0.031, 0.016, 0.1, 0.021, 0.0135, 0.0155],
  // the lids: half the angle across, the upper and lower edges' rise at the middle (rad), the outer
  // corner's lift, where each lid's root is (under the brow, in the cheek)
  TH: 1.3,
  AU: 0.34,
  AL: 0.26,
  TILT: 0.05,
  ROOT_U: 1.25,
  ROOT_L: -1.2,
  WIDE: 0.16,
  // the mouth's line: y = MY - MC (1 - cos(MK x)), |x| < MW
  MY: -0.0528,
  MC: 0.0018,
  MK: 70,
  MW: 0.0235,
  // the jaw: its hinge (an axis along x through J), the angle wide open (rad)
  J: [0, -0.004, -0.005],
  JAW: 0.24,
  NUDGE: 4e-5,
};
/** The sculpt's spacing up to which a head gets the rig's parts (operator/rig.js LOD: full and game; far and low are painted). */
export const FACE_REAL_H = 0.0035;
/** Ids (shader.js): a lid, the mouth's inside, teeth, an eyeball. */
export const FID = { lid: 20, mouth: 21, teeth: 22, eye: 23 };

const sq = (x) => x * x;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** The mouth's line: its height at x. */
export const mouthY = (x) => FC.MY - FC.MC * (1 - Math.cos(FC.MK * x));

/**
 * How far the skin goes with the jaw by the mouth's line (before the fade to the neck): 0 above
 * it, 1 below; towards the mouth's corners both lips come to the corner's own 0.35, so the open
 * mouth is a lens, not a box; beyond them a smooth step over the cheek.
 */
function lipWeight(x, y) {
  const ax = Math.abs(x);
  const s = 0.03 * clamp((ax - FC.MW) / 0.02, 0, 1) + 1e-6;
  const ym = mouthY(x);
  const tt = sstep(0.55, 1, ax / FC.MW) * (1 - sstep(FC.MW, FC.MW + 0.012, ax));
  return 0.35 * tt + (1 - tt) * (1 - sstep(ym - s, ym + s, y));
}
/** The jaw's weight of the skin at a head-local point (0: the skull's, 1: the jaw's). */
export function jawWeight(x, y, z) {
  return lipWeight(x, y) * sstep(0, 0.04, z) * sstep(-0.14, -0.112, y);
}

/**
 * A lid's point: side (1 his left, -1 his right), u -1 (by the nose) .. 1 (outer), v 0 (its edge)
 * .. 1 (its root); upper or lower; lid (how far shut, < 0 wide), squint. → out [x, y, z] and the
 * normal in out[3..5].
 */
export function lidPoint(side, u, v, upper, lid, squint, out = []) {
  const k = 1 - u * u;
  const c = FC.TILT * u;
  const low = c - FC.AL * k * (1 - 0.6 * squint);
  let phi;
  if (upper) {
    const open = c + FC.AU * k;
    const edge = lid >= 0 ? open + (low - 0.03 * k - open) * Math.min(lid, 1) : open - lid * FC.WIDE * k;
    phi = edge + (FC.ROOT_U - edge) * v;
  } else phi = low + (FC.ROOT_L - low) * v;
  const th = u * FC.TH, r = upper ? FC.RLU : FC.RLL;
  const nx = side * Math.sin(th) * Math.cos(phi), ny = Math.sin(phi), nz = Math.cos(th) * Math.cos(phi);
  out[0] = side * FC.E[0] + r * nx;
  out[1] = FC.E[1] + r * ny;
  out[2] = FC.E[2] + r * nz;
  out[3] = nx;
  out[4] = ny;
  out[5] = nz;
  return out;
}

/**
 * Where a head's vertex goes for a pose: h its place at rest (head-local), id its material id, uv
 * its aUV; pose { A, B, G } (each four numbers). The vertex shader's maths (FACE_VERT), for the tests.
 */
export function deformHead(h, id, uv, pose, out = []) {
  const A = pose.A, B = pose.B, G = pose.G;
  let x = h[0], y = h[1], z = h[2];
  const sx = x < 0 ? -1 : 1;
  if (id === FID.eye) {
    const ex = sx * FC.E[0];
    const qx = x - ex, qy = y - FC.E[1], qz = z - FC.E[2];
    const cp = Math.cos(G[1]), sp = Math.sin(G[1]), cy = Math.cos(G[0]), sy = Math.sin(G[0]);
    const y1 = qy * cp + qz * sp, z1 = -qy * sp + qz * cp;
    x = ex + qx * cy + z1 * sy;
    y = FC.E[1] + y1;
    z = FC.E[2] - qx * sy + z1 * cy;
  } else if (id === FID.lid) {
    const upper = uv[1] < 1.5;
    const p = lidPoint(sx, uv[0], upper ? uv[1] : uv[1] - 2, upper, sx > 0 ? A[1] : A[2], G[2]);
    x = p[0];
    y = p[1];
    z = p[2];
  } else if (id === 1 || id === 2 || id === FID.mouth || id === FID.teeth) {
    let w;
    if (id === 1 || id === 2) {
      const ax = Math.abs(x);
      const front = sstep(0.04, 0.06, z);
      const w0 = lipWeight(x, y);
      w = w0 * sstep(0, 0.04, z) * sstep(-0.14, -0.112, y);
      const gI = Math.exp(-(sq((ax - 0.016) / 0.012) + sq((y - 0.042) / 0.014))) * front;
      const gO = Math.exp(-(sq((ax - 0.045) / 0.014) + sq((y - 0.04) / 0.014))) * front;
      let dx = -sx * 0.002 * Math.max(-B[0], 0) * gI;
      let dy = 0.0045 * (B[0] * gI + B[1] * gO);
      let dz = 0;
      const yc = mouthY(FC.MW);
      const gC = Math.exp(-(sq(ax - FC.MW) + sq(y - yc)) / sq(0.012)) * front;
      const wd = A[3], pk = Math.max(-wd, 0);
      dx += sx * (0.0035 * wd + 0.0015 * Math.max(B[2], 0)) * gC;
      dz -= 0.002 * Math.max(wd, 0) * gC;
      dy += 0.004 * B[2] * gC;
      const gM = Math.exp(-(sq(x / 0.02) + sq((y - FC.MY) / 0.012))) * front;
      dz += 0.004 * pk * gM;
      dx -= x * 0.25 * pk * gM;
      const gU = Math.exp(-(sq(x / 0.018) + sq((y - FC.MY - 0.006) / 0.008))) * front;
      dy += 0.0035 * B[3] * gU * (1 - w0);
      x += dx;
      y += dy;
      z += dz;
    } else w = uv[0];
    const a = A[0] * FC.JAW * w;
    if (a !== 0) {
      const qy = y - FC.J[1], qz = z - FC.J[2], c = Math.cos(a), s = Math.sin(a);
      y = FC.J[1] + qy * c - qz * s;
      z = FC.J[2] + qy * s + qz * c;
    }
  }
  out[0] = x;
  out[1] = y;
  out[2] = z;
  return out;
}

const f = (v) => {
  const s = v.toFixed(7).replace(/0+$/, '');
  return s.endsWith('.') ? s + '0' : s;
};
/**
 * The same in GLSL: after three's beginnormal_vertex (objectNormal), with the head's frame (HO, HX,
 * HY, HZ: garment.js) and aId, aUV, aG. Leaves fP (the vertex in the figure's space) and the
 * normal turned with it; `fH` its place at rest in the head (for the face's own shape after it).
 */
export const FACE_VERT = `
vec3 fP=position;vec3 fH=vec3(0.);bool fHead=aG.x>2.5&&aG.x<3.5;
if(fHead){int fid=int(aId+.5);vec3 fq=position-HO;vec3 h=vec3(dot(fq,HX),dot(fq,HY),dot(fq,HZ));fH=h;
 vec3 fn=vec3(dot(objectNormal,HX),dot(objectNormal,HY),dot(objectNormal,HZ));float fsx=h.x<0.?-1.:1.;
 const vec3 FE=vec3(${f(FC.E[0])},${f(FC.E[1])},${f(FC.E[2])});const vec3 FJ=vec3(${f(FC.J[0])},${f(FC.J[1])},${f(FC.J[2])});
 if(fid==${FID.eye}){vec3 e=vec3(fsx*FE.x,FE.yz);vec3 q=h-e;float cp=cos(uFG.y),sp=sin(uFG.y),cy=cos(uFG.x),sy=sin(uFG.x);
  float y1=q.y*cp+q.z*sp,z1=-q.y*sp+q.z*cp;h=e+vec3(q.x*cy+z1*sy,y1,-q.x*sy+z1*cy);
  y1=fn.y*cp+fn.z*sp;z1=-fn.y*sp+fn.z*cp;fn=vec3(fn.x*cy+z1*sy,y1,-fn.x*sy+z1*cy);}
 else if(fid==${FID.lid}){bool up=aUV.y<1.5;float u=aUV.x,v=up?aUV.y:aUV.y-2.;float lid=fsx>0.?uFA.y:uFA.z;
  float k=1.-u*u,c=${f(FC.TILT)}*u;float low=c-${f(FC.AL)}*k*(1.-.6*uFG.z);float phi;
  if(up){float open=c+${f(FC.AU)}*k;float edge=lid>=0.?mix(open,low-.03*k,min(lid,1.)):open-lid*${f(FC.WIDE)}*k;phi=mix(edge,${f(FC.ROOT_U)},v);}
  else phi=mix(low,${f(FC.ROOT_L)},v);
  float th=u*${f(FC.TH)};fn=vec3(fsx*sin(th)*cos(phi),sin(phi),cos(th)*cos(phi));
  h=vec3(fsx*FE.x,FE.yz)+fn*(up?${f(FC.RLU)}:${f(FC.RLL)});}
 else if(fid==1||fid==2||fid==${FID.mouth}||fid==${FID.teeth}){float w;
  if(fid<3){float ax=abs(h.x);float front=smoothstep(.04,.06,h.z);
   float s=.03*clamp((ax-${f(FC.MW)})/.02,0.,1.)+1e-6;float ym=${f(FC.MY)}-${f(FC.MC)}*(1.-cos(${f(FC.MK)}*h.x));
   float tt=smoothstep(.55,1.,ax/${f(FC.MW)})*(1.-smoothstep(${f(FC.MW)},${f(FC.MW + 0.012)},ax));
   float w0=.35*tt+(1.-tt)*(1.-smoothstep(ym-s,ym+s,h.y));w=w0*smoothstep(0.,.04,h.z)*smoothstep(-.14,-.112,h.y);
   float gI=exp(-(sq((ax-.016)/.012)+sq((h.y-.042)/.014)))*front;float gO=exp(-(sq((ax-.045)/.014)+sq((h.y-.04)/.014)))*front;
   vec3 d=vec3(-fsx*.002*max(-uFB.x,0.)*gI,.0045*(uFB.x*gI+uFB.y*gO),0.);
   float gC=exp(-(sq(ax-${f(FC.MW)})+sq(h.y-(${f(mouthY(FC.MW))})))/.000144)*front;float wd=uFA.w,pk=max(-wd,0.);
   d.x+=fsx*(.0035*wd+.0015*max(uFB.z,0.))*gC;d.z-=.002*max(wd,0.)*gC;d.y+=.004*uFB.z*gC;
   float gM=exp(-(sq(h.x/.02)+sq((h.y-(${f(FC.MY)}))/.012)))*front;d.z+=.004*pk*gM;d.x-=h.x*.25*pk*gM;
   float gU=exp(-(sq(h.x/.018)+sq((h.y-(${f(FC.MY + 0.006)}))/.008)))*front;d.y+=.0035*uFB.w*gU*(1.-w0);
   h+=d;}
  else w=aUV.x;
  float a=uFA.x*${f(FC.JAW)}*w;float ca=cos(a),sa=sin(a);vec2 q=h.yz-FJ.yz;h.yz=FJ.yz+vec2(q.x*ca-q.y*sa,q.x*sa+q.y*ca);
  fn.yz=vec2(fn.y*ca-fn.z*sa,fn.y*sa+fn.z*ca);}
 FACE_SHAPE
 fP=HO+HX*h.x+HY*h.y+HZ*h.z;objectNormal=HX*fn.x+HY*fn.y+HZ*fn.z;}
`;

/* ================= the parts added to a sculpted head ================= */

/** A growing mesh over the sculpt's arrays. */
function grow(m) {
  const G = { pos: Array.from(m.pos), nrm: Array.from(m.nrm), id: Array.from(m.id), uv: Array.from(m.uv), ao: Array.from(m.ao), idx: Array.from(m.idx) };
  G.n = () => G.pos.length / 3;
  G.add = (p, n, id, u, v, ao) => {
    G.pos.push(p[0], p[1], p[2]);
    G.nrm.push(n[0], n[1], n[2]);
    G.id.push(id);
    G.uv.push(u, v);
    G.ao.push(ao);
    return G.n() - 1;
  };
  G.copy = (i) => G.add([G.pos[i * 3], G.pos[i * 3 + 1], G.pos[i * 3 + 2]], [G.nrm[i * 3], G.nrm[i * 3 + 1], G.nrm[i * 3 + 2]], G.id[i], G.uv[i * 2], G.uv[i * 2 + 1], G.ao[i]);
  /** A triangle, wound so that it faces along its vertices' normals. */
  G.tri = (a, b, c) => {
    const P = G.pos, N = G.nrm;
    const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
    const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
    const tx = uy * vz - uz * vy, ty = uz * vx - ux * vz, tz = ux * vy - uy * vx;
    const d = tx * (N[a * 3] + N[b * 3] + N[c * 3]) + ty * (N[a * 3 + 1] + N[b * 3 + 1] + N[c * 3 + 1]) + tz * (N[a * 3 + 2] + N[b * 3 + 2] + N[c * 3 + 2]);
    if (d < 0) G.idx.push(a, c, b);
    else G.idx.push(a, b, c);
  };
  /** A grid of nu × nv points (at(i, j) → a vertex's index) as triangles. */
  G.grid = (nu, nv, at) => {
    const I = [];
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) I.push(at(i, j));
    for (let j = 0; j < nv - 1; j++)
      for (let i = 0; i < nu - 1; i++) {
        const a = I[i + j * nu], b = I[i + 1 + j * nu], c = I[i + 1 + (j + 1) * nu], d = I[i + (j + 1) * nu];
        G.tri(a, b, c);
        G.tri(a, c, d);
      }
  };
  return G;
}

/** The eyeballs (a cap of a sphere each, its uv from its middle in its radii) and the lids. */
function addEyes(G, detail) {
  const NU = detail ? 17 : 11, NV = detail ? 7 : 5, NE = detail ? 12 : 8, NR = detail ? 7 : 5;
  for (const side of [-1, 1]) {
    const ex = side * FC.E[0];
    // the eyeball: rings out from its front (to 105° from straight ahead)
    const mid = G.add([ex, FC.E[1], FC.E[2] + FC.RE], [0, 0, 1], FID.eye, 0, 0, 0.9);
    let prev = null;
    for (let r = 1; r <= NR; r++) {
      const a = (r / NR) * 1.83, ring = [];
      for (let k = 0; k < NE * 2; k++) {
        const b = (k / (NE * 2)) * Math.PI * 2;
        const n = [Math.sin(a) * Math.cos(b), Math.sin(a) * Math.sin(b), Math.cos(a)];
        ring.push(G.add([ex + FC.RE * n[0], FC.E[1] + FC.RE * n[1], FC.E[2] + FC.RE * n[2]], n, FID.eye, n[0], n[1], 0.9 - 0.25 * (r / NR)));
      }
      for (let k = 0; k < ring.length; k++) {
        const k1 = (k + 1) % ring.length;
        if (prev) (G.tri(prev[k], ring[k], ring[k1]), G.tri(prev[k], ring[k1], prev[k1]));
        else G.tri(mid, ring[k], ring[k1]);
      }
      prev = ring;
    }
    // the lids: v closer together by their edges
    for (const upper of [true, false]) {
      const p = [];
      G.grid(NU, NV, (i, j) => {
        const u = -1 + (2 * i) / (NU - 1), v = Math.pow(j / (NV - 1), 1.6);
        lidPoint(side, u, v, upper, 0, 0, p);
        return G.add(p, [p[3], p[4], p[5]], FID.lid, u, upper ? v : 2 + v, 0.62 + 0.3 * (1 - v));
      });
    }
  }
}

/**
 * The skin cut along the mouth's line. The vertices nearest the line are laid on it (until no
 * edge crosses it), each doubled: the upper lip's copy a hair above, the lower lip's a hair below
 * (so jawWeight tells them apart); the cut's two ends stay whole. → the cut's edges [[a, b], ...]
 * as upper copies and `low` (upper copy → lower copy), or null when the mesh has no mouth there.
 */
export function cutMouth(G) {
  const P = G.pos, I = G.idx, nt = I.length / 3, I0 = I.slice();
  const inR = (i) => Math.abs(P[i * 3]) < FC.MW && P[i * 3 + 2] > 0.06 && Math.abs(P[i * 3 + 1] - FC.MY) < 0.014 && (G.id[i] === 1 || G.id[i] === 2) && G.nrm[i * 3 + 2] > 0.2;
  const F = new Map(); // vertex → its height over the line (0: on it)
  const fOf = (i) => {
    let v = F.get(i);
    if (v === undefined) F.set(i, (v = inR(i) ? P[i * 3 + 1] - mouthY(P[i * 3]) : NaN));
    return v;
  };
  const tris = [];
  for (let t = 0; t < nt; t++) {
    const a = I[t * 3], b = I[t * 3 + 1], c = I[t * 3 + 2];
    if (!Number.isNaN(fOf(a)) && !Number.isNaN(fOf(b)) && !Number.isNaN(fOf(c)) && Math.min(Math.abs(fOf(a)), Math.abs(fOf(b)), Math.abs(fOf(c))) < 0.008) tris.push(t);
  }
  if (tris.length < 8) return null;
  const snap = (i) => {
    P[i * 3 + 1] = mouthY(P[i * 3]);
    F.set(i, 0);
  };
  for (let pass = 0, again = true; again && pass < 12; pass++) {
    again = false;
    for (const t of tris)
      for (let e = 0; e < 3; e++) {
        const a = I[t * 3 + e], b = I[t * 3 + ((e + 1) % 3)];
        const fa = F.get(a), fb = F.get(b);
        if (fa * fb < 0) {
          snap(Math.abs(fa) <= Math.abs(fb) ? a : b);
          again = true;
        }
      }
  }
  // each triangle above or below the line; a vertex on it with triangles of both is doubled (but
  // the line's two ends: whole)
  const side = new Map();
  const touch = new Map(); // a vertex on the line → 1 above, 2 below, 3 both
  for (const t of tris) {
    const s = F.get(I[t * 3]) + F.get(I[t * 3 + 1]) + F.get(I[t * 3 + 2]);
    side.set(t, s >= 0 ? 1 : -1);
    for (let e = 0; e < 3; e++) {
      const a = I[t * 3 + e];
      if (F.get(a) === 0) touch.set(a, (touch.get(a) ?? 0) | (s >= 0 ? 1 : 2));
    }
  }
  const on = [...touch.keys()].filter((v) => touch.get(v) === 3).sort((a, b) => P[a * 3] - P[b * 3]);
  if (on.length < 5) return null;
  const ends = new Set([on[0], on.at(-1)]);
  // (one on the line with triangles of one side only: that side's, a hair off the line as the copies are)
  for (const [v, s] of touch) if (s !== 3) P[v * 3 + 1] += s === 1 ? FC.NUDGE : -FC.NUDGE;
  const low = new Map();
  for (const v of on) {
    if (ends.has(v)) continue;
    const c = G.copy(v);
    low.set(v, c);
    G.pos[v * 3 + 1] += FC.NUDGE;
    G.pos[c * 3 + 1] -= FC.NUDGE;
  }
  for (const t of tris) {
    if (side.get(t) > 0) continue;
    for (let e = 0; e < 3; e++) {
      const c = low.get(I[t * 3 + e]);
      if (c !== undefined) G.idx[t * 3 + e] = c;
    }
  }
  // (triangles below the line that were not among `tris` but touch a doubled vertex: theirs the lower copy too)
  const seen = new Set(tris);
  for (let t = 0; t < nt; t++) {
    if (seen.has(t)) continue;
    for (let e = 0; e < 3; e++) {
      const v = G.idx[t * 3 + e];
      if (!low.has(v)) continue;
      const a = G.idx[t * 3], b = G.idx[t * 3 + 1], c = G.idx[t * 3 + 2];
      const cy = (G.pos[a * 3 + 1] + G.pos[b * 3 + 1] + G.pos[c * 3 + 1]) / 3, cx = (G.pos[a * 3] + G.pos[b * 3] + G.pos[c * 3]) / 3;
      if (cy < mouthY(cx)) G.idx[t * 3 + e] = low.get(v);
    }
  }
  // each lip's edge: the edges on the line of the triangles above it, and of those below
  const up = [], dn = [];
  for (const t of tris)
    for (let e = 0; e < 3; e++) {
      const a = G.idx[t * 3 + e], b = G.idx[t * 3 + ((e + 1) % 3)];
      const oa = F.get(I0[t * 3 + e]) === 0 && touch.get(I0[t * 3 + e]) === 3, ob = F.get(I0[t * 3 + ((e + 1) % 3)]) === 0 && touch.get(I0[t * 3 + ((e + 1) % 3)]) === 3;
      if (oa && ob) (side.get(t) > 0 ? up : dn).push([a, b]);
    }
  return { up, dn, n: on.length };
}

/** The lips' rims (the cut's edges turned in), the mouth's inside and the teeth. */
function addMouth(G, C, detail) {
  // the rims: each lip's edge again, 4 mm in and a little away from the line
  for (const lower of [false, true]) {
    const inner = new Map();
    const at = (v) => {
      if (!inner.has(v)) {
        const i = G.add([G.pos[v * 3], G.pos[v * 3 + 1] + (lower ? -0.0012 : 0.0012), G.pos[v * 3 + 2] - 0.0045], [0, lower ? 1 : -1, 0.2], G.id[v], G.uv[v * 2], G.uv[v * 2 + 1], 0.45);
        inner.set(v, i);
      }
      return [v, inner.get(v)];
    };
    for (const [a, b] of lower ? C.dn : C.up) {
      const [a0, a1] = at(a), [b0, b1] = at(b);
      // (wound by the rim's own facing: down for the upper lip's, up for the lower lip's)
      const P = G.pos;
      const ux = P[b0 * 3] - P[a0 * 3], uz = P[b0 * 3 + 2] - P[a0 * 3 + 2], vx = P[a1 * 3] - P[a0 * 3], vz = P[a1 * 3 + 2] - P[a0 * 3 + 2];
      const ty = uz * vx - ux * vz;
      if (ty > 0 === lower) G.idx.push(a0, b0, b1, a0, b1, a1);
      else G.idx.push(a0, b1, b0, a0, a1, b1);
    }
  }
  // the inside: half an ellipsoid open to the front, its rim just behind the lips; its floor the jaw's
  const NA = detail ? 13 : 9, NB = detail ? 9 : 7;
  const zr = (x) => 0.0905 - 8 * x * x;
  G.grid(NA, NB, (i, j) => {
    const a = (-1 + (2 * i) / (NA - 1)) * 1.5, bq = -1 + (2 * j) / (NB - 1), b = bq * 1.5;
    const x = 0.0245 * Math.sin(a) * Math.cos(b);
    const n = [-Math.sin(a) * Math.cos(b), -Math.sin(b), Math.cos(a) * Math.cos(b)];
    return G.add([x, FC.MY - 0.002 + 0.011 * Math.sin(b), zr(x) - 0.03 * Math.cos(a) * Math.cos(b)], n, FID.mouth, sstep(0.3, -0.3, bq), bq, 0.3);
  });
  // the teeth: an arc's front and its biting edge; the upper row the skull's, the lower the jaw's
  const NT = detail ? 19 : 11;
  for (const lower of [false, true]) {
    const R = lower ? 0.0172 : 0.0185, zt = (x) => (lower ? 0.086 : 0.0875) - 14 * x * x;
    const y0 = lower ? FC.MY - 0.012 : FC.MY + 0.009, y1 = lower ? FC.MY - 0.0032 : FC.MY - 0.0022;
    const col = (i) => {
      const a = -1 + (2 * i) / (NT - 1), x = R * Math.sin(a * 1.35);
      return [a, x, zt(x), [Math.sin(a * 1.1), 0, Math.cos(a * 1.1)]];
    };
    G.grid(NT, 2, (i, j) => {
      const [a, x, z, n] = col(i);
      return G.add([x, j ? y1 : y0, z], n, FID.teeth, lower ? 1 : 0, a, 0.75);
    });
    G.grid(NT, 2, (i, j) => {
      const [a, x, z] = col(i);
      return G.add([x, y1, z - (j ? 0.004 : 0)], [0, lower ? 1 : -1, 0], FID.teeth, lower ? 1 : 0, a, 0.6);
    });
  }
}

/**
 * A sculpted head (sculpt.js polygonize's { pos, nrm, id, uv, ao, idx }, head-local) with the rig's
 * parts: the mouth cut and filled; with o.eyes the eyeballs and lids (a bare head's: the soldier's
 * are behind his glasses), and the skin marked (aUV.x 1: the shader paints no eyes on it).
 * o.detail: the finer parts (the sculpt's full spacing). → the same object, its arrays replaced.
 */
export function addFaceParts(m, o = {}) {
  const G = grow(m);
  const nv0 = G.n();
  if (o.eyes) {
    for (let i = 0; i < nv0; i++) if (G.id[i] === 1) G.uv[i * 2] = 1;
    addEyes(G, !!o.detail);
  }
  const C = cutMouth(G);
  if (C) addMouth(G, C, !!o.detail);
  const nv = G.n();
  m.pos = new Float32Array(G.pos);
  m.nrm = new Float32Array(G.nrm);
  m.id = new Float32Array(G.id);
  m.uv = new Float32Array(G.uv);
  m.ao = new Float32Array(G.ao);
  m.idx = nv > 65535 ? new Uint32Array(G.idx) : new Uint16Array(G.idx);
  m.face = { eyes: !!o.eyes, mouth: !!C, cut: C ? C.n : 0, added: nv - nv0 };
  return m;
}
