import { makeMeshCloth, setPin, addNet, removeNet, boxOf, cutLine, clothNormals } from './lines.js';
import { pairOf } from './contact.js';
import { windAt } from './wind.js';

/**
 * Soft bodies (PLAN3 FF; TODO item 30): closed volumes in the one line simulation (sim/lines.js,
 * PLAN3 EG/EX: the XPBD solver of the ropes and the cloth). A soft body is a net of type 'soft':
 * a closed triangle mesh of points (its skin) held by the skin's distance constraints (stretch,
 * a few across each edge for its bending) and, every substep of the same solver, two constraints
 * of its own (net.inner, called by stepNet after the skin's pass):
 *  - its VOLUME (Müller et al. 2007, "Position Based Dynamics", the volume constraint; in XPBD
 *    form, Macklin 2016): C = V − V₀·fill, V the mesh's enclosed volume (Σ over its triangles
 *    of (a × b)·c / 6), its gradient at each point (Σ of its triangles' opposite edges' cross
 *    products / 6), its compliance the content's: a gas's V/p (isothermal: a balloon squeezed
 *    pushes back as its air is compressed), none for water, jelly and sand (they keep their
 *    volume: pressed here they bulge there). `fill` (1 as made) above 1 over-inflates it (its
 *    skin stretched: a balloon blown past its strength pops), below it is let down (a leak).
 *  - its SHAPE (Müller et al. 2005, "Meshless deformations based on shape matching"): the best
 *    rotation of its rest shape onto where its points are now (the polar part of A_pq, by
 *    Müller et al. 2016's quaternion iteration), each point pulled a share (`shape`, per
 *    substep) towards its place in it: a jelly wobbles back, a ball's rubber holds it round when
 *    let down. Past `yield` m from its place the rest shape itself gives (plasticity: a sandbag
 *    dropped slumps and stays slumped; a sandbag stacked takes the shape of what it lies on).
 *  - buoyancy: the air it displaces (ρ_air·V·g, shared over its skin's points: net.lift), so a
 *    helium balloon rises (its lift less its skin's, its gas's and its string's weight) and drifts
 *    on the wind (sim/wind.js windAt where it is, the air's grid where the world runs one) with
 *    its skin's drag (the cloth's: by each point's normal).
 *  - a string (a balloon's): points under its knot of the same net, tension only, pinned at its
 *    end to a stall, a post, a child's hand (setPin: a point or a function): one solve, so the
 *    balloon pulls on its string and its string holds it down.
 * What touches it is the line simulation's: the ground (its bounce and friction from the one
 * collision rule's pair, sim/contact.js pairOf: rubber on the ground), the voxels, the bodies'
 * capsules and limbs (two-way: a man sitting on the water bed is held up by it and makes it
 * bulge), vehicles' boxes; and here (net.inner, once a step): the other soft bodies and the rigid
 * bodies (physics/simPhysics.js: a ball knocked by a crate, a crate dropped on a sandbag), as
 * spheres round each, the push shared by the masses (the rigid body given its impulse).
 *
 * Its end (the line simulation's own cuts and breaks, net.onPart, net.struck):
 *  - a balloon BURSTS when any constraint of its skin parts while it holds gas: pierced by a
 *    point (a dart: pierceSoft, a round's or a dart's path: sim/lines.js roundThroughLines), a
 *    blade's stroke (sweepCut / strokeThroughLines), a blast, heat (its skin's air past `burstC`
 *    °C: a flame), or its skin's tension past its strength (squeezed, sat on, blown up too far):
 *    the rip runs across it, its gas is gone in an instant (no volume, no lift), its skin snaps
 *    back to rags (its rest lengths short) that fall; `softBurst` event (a bang: its pressure).
 *  - others LEAK through the hole (a ball, the water bed: `leak` of its fill a second a hole,
 *    sandbag: its sand runs out): `softHoled`, then slowly let down.
 *  - a round through jelly passes (a jolt where it went).
 *
 * Level of detail (render/quality.js softBodies; sim/lines.js stepLines): within `sim` m (while
 * the tier's points last, the nearest first) simulated; past it to `wobble` m not stepped, its
 * shape kept and render/softBodies.js lets it breathe (a scale's slow wobble round its middle);
 * a free one flying (a helium balloon let go) drifts as one there (net.drift: its lift, its drag
 * in the wind), past `wobble` still. Something done to it (struck, cut, burst, blown) steps it.
 *
 *   SOFT_KINDS                    balloon, ball, beachBall, jelly, waterBed, sandbag (their stuff)
 *   makeSoft(o)                   → the net (type 'soft'); o: { kind, at [x,y,z] (its middle), size (× the
 *                                   kind's), color, gas ('helium' | 'air'), fill, detail (0..2: mesh level), name,
 *                                   owner, string: { length, to ([x,y,z] | () => [x,y,z]), seg } }
 *   addSoft(w, o)                 makeSoft and into world.lines
 *   addBuiltSofts(w, built, toWorld, owner)    a model's built.softs (models/fairground.js)
 *   softVolume(N)                 m³ now
 *   centreOf(N)                   its middle [x,y,z] (the skin's points' mean)
 *   pierceSoft(w, p, r, tool)     a point at p (a dart's tip, a pin) into what soft body it is in → net | null
 *   hitSoft(N, pos, dir, tool)    a blow at pos along dir by tool (the round, the dart): the skin bitten there
 *   burstSoft(N, pos, why)        it bursts (a balloon) now
 *   inflate(N, fill)              its fill (1: as made)
 *   letGo(N)                      its string's pin let go (a child lets go: it rises away)
 *   resetSoft(N, by)              as it was made (moved by `by`): a showcase's run again
 *   stepSoftBodies(sim, dt)       each step before the lines: the others it meets, the heat, the rags cleared
 *   jiggle(J, a, dt)              a lump of fat or muscle on a body (operator/rig.js): the shape match of one
 *                                 point, its spring and damping, driven by the bone's acceleration → offset
 *   SOFT_COST                     the last step's { nets, sim, wobble, still, points, ms }
 */

const G = 9.81;
const RHO_AIR = 1.2;
const P_ATM = 101325;

/**
 * The kinds (SI): material (sim/contact.js's, for the pair's bounce and friction), shape ('balloon'
 * a teardrop with a knot, 'sphere', 'box', 'dome'), size (m: a sphere's radius; a box's half sizes),
 * skin: { kg (the whole skin), stretch (N/m: the membrane's E·t), tear (N/m: what parts it), bend
 * (×: across its edges, 0 none) }, content: 'gas' | 'water' | 'jelly' | 'sand', density (kg/m³ of
 * the content; a gas's from its kind), over (Pa over the air a gas is held at), shape (shape match a
 * substep, 0 none), yield (m: the plastic give), drag (× the skin's points' drag), damp (/s),
 * bursts (it pops), burstC (°C its skin parts at), leak (share of its fill a second through a hole),
 * cuts (what a tool takes of its skin's threads at a bite), sub (substeps), color.
 */
export const SOFT_KINDS = {
  balloon: {
    label: 'a latex balloon', material: 'rubber', shape: 'balloon', size: 0.14,
    skin: { kg: 0.004, stretch: 400, tear: 1400, bend: 0.02 }, content: 'gas', over: 3000,
    shape0: 0, drag: 0.3, damp: 0.6, bursts: true, burstC: 70, sub: 8, detail: 2,
    cuts: { blade: 1, shard: 1, round: 1, dart: 1, point: 1, cutter: 1, fire: 1, torch: 1, blow: 0.6, grinder: 1, boltCutter: 1 },
    color: '#d8262c',
  },
  ball: {
    label: 'a rubber ball', material: 'rubber', shape: 'sphere', size: 0.11,
    skin: { kg: 0.42, stretch: 2.5e4, tear: 6e4, bend: 0.4 }, content: 'gas', over: 60000,
    shape0: 0.02, drag: 0.4, damp: 0.25, leak: 0.08, sub: 10, detail: 2,
    cuts: { blade: 1, shard: 0.5, round: 1, dart: 0.5, point: 0.3, cutter: 1, fire: 0.3, torch: 1, blow: 0.1, grinder: 1, boltCutter: 1 },
    color: '#2f6fb8',
  },
  beachBall: {
    label: 'a beach ball', material: 'plastic', shape: 'sphere', size: 0.25,
    skin: { kg: 0.08, stretch: 3e3, tear: 8e3, bend: 0.05 }, content: 'gas', over: 2000,
    shape0: 0, drag: 0.35, damp: 0.4, leak: 0.25, sub: 8, detail: 2,
    cuts: { blade: 1, shard: 1, round: 1, dart: 1, point: 1, cutter: 1, fire: 1, torch: 1, blow: 0.3, grinder: 1, boltCutter: 1 },
    color: '#f2c230',
  },
  jelly: {
    label: 'a jelly', material: 'flesh', shape: 'dome', size: [0.09, 0.07, 0.09],
    skin: { kg: 0, stretch: 60, tear: 400, bend: 0.3 }, content: 'jelly', density: 1050,
    shape0: 0.06, drag: 0.6, damp: 0.5, sub: 8, detail: 1,
    cuts: { blade: 1, shard: 1, round: 0.2, dart: 0.1, point: 0.1, cutter: 1, fire: 0, torch: 0.5, blow: 0.2, grinder: 1, boltCutter: 1 },
    color: '#c8203a',
  },
  waterBed: {
    label: 'a water bed', material: 'rubber', shape: 'box', size: [0.95, 0.13, 0.75], cell: 0.16,
    skin: { kg: 9, stretch: 3e4, tear: 9e4, bend: 0.2 }, content: 'water', density: 1000,
    shape0: 0.004, drag: 1, damp: 0.35, leak: 0.01, sub: 8, detail: 1,
    cuts: { blade: 1, shard: 1, round: 1, dart: 1, point: 0.6, cutter: 1, fire: 0.5, torch: 1, blow: 0.2, grinder: 1, boltCutter: 1 },
    color: '#2c6f8e',
  },
  sandbag: {
    label: 'a sandbag', material: 'fabric', shape: 'box', size: [0.3, 0.1, 0.18],
    skin: { kg: 0.3, stretch: 4e4, tear: 1.6e4, bend: 0.005, flag: 1 }, content: 'sand', density: 1600, fillShare: 0.5, fill: 0.75,
    shape0: 0.2, yield: 0.004, drag: 1, damp: 1.5, leak: 0.02, sub: 8, detail: 1,
    cuts: { blade: 1, shard: 1, round: 0.6, dart: 0.4, point: 0.2, cutter: 1, fire: 0.6, torch: 1, blow: 0.3, grinder: 1, boltCutter: 1 },
    color: '#8a7a55',
  },
};

/** What a gas weighs (kg/m³ at the air's pressure, 15 °C). */
export const GASES = { air: 1.225, helium: 0.169 };

/** The last step's cost: { nets, sim, wobble, still, points, ms } (sim/lines.js stepLines fills the counts). */
export const SOFT_COST = { nets: 0, ms: 0 };

/* ------------------------------------------------------------------ meshes */

/** An icosphere (level 0: 12 points, 1: 42, 2: 162, 3: 642) on the unit sphere: { pos, tris }. */
export function icosphere(level = 2) {
  const t = (1 + Math.sqrt(5)) / 2;
  let pos = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map((p) => {
    const l = Math.hypot(...p);
    return p.map((c) => c / l);
  });
  let tris = [0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8, 3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1];
  for (let L = 0; L < level; L++) {
    const mid = new Map();
    const m = (a, b) => {
      const k = a < b ? a * 65536 + b : b * 65536 + a;
      let i = mid.get(k);
      if (i != null) return i;
      const p = [(pos[a][0] + pos[b][0]) / 2, (pos[a][1] + pos[b][1]) / 2, (pos[a][2] + pos[b][2]) / 2];
      const l = Math.hypot(...p);
      pos.push(p.map((c) => c / l));
      mid.set(k, (i = pos.length - 1));
      return i;
    };
    const nt = [];
    for (let q = 0; q < tris.length; q += 3) {
      const a = tris[q], b = tris[q + 1], c = tris[q + 2];
      const ab = m(a, b), bc = m(b, c), ca = m(c, a);
      nt.push(a, ab, ca, b, bc, ab, c, ca, bc, ab, bc, ca);
    }
    tris = nt;
  }
  return { pos, tris };
}

/** A box's skin (half sizes h, about `cell` m between its points), its corners rounded by `round` (0..1): { pos, tris }. */
export function boxSkin(h, cell = 0.08, round = 0.25) {
  const n = h.map((x) => Math.max(2, Math.min(14, Math.round((2 * x) / cell))));
  const pos = [], tris = [], at = new Map();
  const key = (p) => p.map((c) => Math.round(c * 1e4)).join(',');
  const id = (s) => {
    const k = key(s);
    let i = at.get(k);
    if (i == null) {
      // (the cube's point blended towards the ellipsoid's: its edges and corners rounded)
      const l = Math.hypot(...s) || 1, m = Math.max(...s.map(Math.abs)) || 1;
      pos.push(s.map((c, q) => h[q] * ((1 - round) * (c / m) + round * (c / l) * Math.sqrt(3) * 0.62)));
      at.set(k, (i = pos.length - 1));
    }
    return i;
  };
  // the six faces: axis a fixed at ±1, u and v across it
  for (let a = 0; a < 3; a++)
    for (const sgn of [-1, 1]) {
      const u = (a + 1) % 3, v = (a + 2) % 3;
      const nu = n[u], nv = n[v];
      const grid = [];
      for (let j = 0; j <= nv; j++)
        for (let i = 0; i <= nu; i++) {
          const s = [0, 0, 0];
          s[a] = sgn;
          s[u] = -1 + (2 * i) / nu;
          s[v] = -1 + (2 * j) / nv;
          grid.push(id(s));
        }
      for (let j = 0; j < nv; j++)
        for (let i = 0; i < nu; i++) {
          const p00 = grid[i + j * (nu + 1)], p10 = grid[i + 1 + j * (nu + 1)], p01 = grid[i + (j + 1) * (nu + 1)], p11 = grid[i + 1 + (j + 1) * (nu + 1)];
          if (sgn > 0) tris.push(p00, p10, p11, p00, p11, p01);
          else tris.push(p00, p11, p10, p00, p01, p11);
        }
    }
  return { pos, tris };
}

/** The volume a closed mesh encloses (pos flat [x,y,z,...], tris), signed (outward winding: +). */
export function meshVolume(x, tris) {
  let V = 0;
  for (let t = 0; t < tris.length; t += 3) {
    const a = tris[t] * 3, b = tris[t + 1] * 3, c = tris[t + 2] * 3;
    V += x[a] * (x[b + 1] * x[c + 2] - x[b + 2] * x[c + 1]) + x[a + 1] * (x[b + 2] * x[c] - x[b] * x[c + 2]) + x[a + 2] * (x[b] * x[c + 1] - x[b + 1] * x[c]);
  }
  return V / 6;
}

/** The kind's skin in its own frame (its middle at 0): { pos [[x,y,z]], tris, knot (the balloon's: its lowest point) }. */
function skinOf(K, size, detail) {
  const s = Array.isArray(size) ? size : [size, size, size];
  if (K.shape === 'box') {
    const cell = Math.max(0.03, (K.cell ?? Math.min(...s)) * (detail >= 2 ? 0.6 : detail === 1 ? 1 : 1.6));
    return { ...boxSkin(s, cell, 0.3), knot: -1 };
  }
  const { pos, tris } = icosphere(Math.max(0, Math.min(3, detail)));
  let knot = -1, low = Infinity;
  const out = pos.map(([x, y, z]) => {
    if (K.shape === 'balloon') {
      // a teardrop: taller than wide, narrowing to its neck under it
      const r = y < 0 ? 1 - 0.32 * Math.pow(-y, 2.2) : 1;
      return [x * s[0] * r, y * s[1] * (y > 0 ? 1.12 : 1.3), z * s[2] * r];
    }
    if (K.shape === 'dome') {
      // a jelly's mould: a flat bottom, its sides drawn in to a rounder top
      const yy = y < -0.35 ? -0.35 : y;
      const r = 1 - 0.18 * (yy + 0.35);
      return [x * s[0] * r, (yy + 0.35) * s[1] * 1.3 - s[1] * 0.45, z * s[2] * r];
    }
    return [x * s[0], y * s[1], z * s[2]];
  });
  if (K.shape === 'balloon')
    out.forEach((p, i) => {
      if (p[1] < low) (low = p[1]), (knot = i);
    });
  return { pos: out, tris, knot };
}

/** The unique edges of a triangle list, and for each inner edge the two points across it (its bend). */
function edgesOf(tris, n) {
  const E = new Map(), edges = [], bends = [];
  const opp = [];
  for (let t = 0; t < tris.length; t += 3)
    for (let e = 0; e < 3; e++) {
      const a = tris[t + e], b = tris[t + ((e + 1) % 3)], c = tris[t + ((e + 2) % 3)];
      const k = a < b ? a * n + b : b * n + a;
      const q = E.get(k);
      if (q == null) {
        E.set(k, edges.length / 2);
        edges.push(a, b);
        opp.push(c);
      } else if (opp[q] >= 0) {
        bends.push(opp[q], c);
        opp[q] = -1;
      }
    }
  return { edges, bends };
}

/* ------------------------------------------------------------------ making one */

export function makeSoft(o = {}) {
  const K = typeof o.kind === 'object' ? o.kind : SOFT_KINDS[o.kind ?? 'balloon'] ?? SOFT_KINDS.balloon;
  const kindName = typeof o.kind === 'string' ? o.kind : K.name ?? 'soft';
  const k0 = o.size ?? 1;
  const size = (Array.isArray(K.size) ? K.size : [K.size, K.size, K.size]).map((v, q) => v * (Array.isArray(k0) ? k0[q] : k0));
  const detail = o.detail ?? K.detail ?? 2;
  const skin = skinOf(K, size, detail);
  const at = o.at ?? [0, 1, 0];
  const nS = skin.pos.length;
  // the string under its knot (a balloon's)
  const St = o.string && skin.knot >= 0 ? o.string : null;
  const segL = St ? St.seg ?? 0.12 : 0;
  const nStr = St ? Math.max(2, Math.round(St.length / segL)) : 0;
  const n = nS + nStr;
  const pos = new Float64Array(n * 3);
  skin.pos.forEach((p, i) => {
    pos[i * 3] = at[0] + p[0];
    pos[i * 3 + 1] = at[1] + p[1];
    pos[i * 3 + 2] = at[2] + p[2];
  });
  const knotP = skin.knot >= 0 ? [pos[skin.knot * 3], pos[skin.knot * 3 + 1], pos[skin.knot * 3 + 2]] : null;
  const end = St ? (typeof St.to === 'function' ? St.to() : St.to) ?? [knotP[0], knotP[1] - St.length, knotP[2]] : null;
  for (let q = 0; q < nStr; q++) {
    // (laid straight from the knot to where it is tied, slack hanging under if it is longer)
    const f = (q + 1) / nStr;
    const k = nS + q;
    pos[k * 3] = knotP[0] + (end[0] - knotP[0]) * f;
    pos[k * 3 + 1] = knotP[1] + (end[1] - knotP[1]) * f;
    pos[k * 3 + 2] = knotP[2] + (end[2] - knotP[2]) * f;
  }
  // its outward winding
  let tris = skin.tris.slice();
  if (meshVolume(pos, tris) < 0) for (let t = 0; t < tris.length; t += 3) [tris[t + 1], tris[t + 2]] = [tris[t + 2], tris[t + 1]];
  const { edges, bends } = edgesOf(tris, nS);
  if (St) {
    edges.push(skin.knot, nS);
    for (let q = 0; q < nStr - 1; q++) edges.push(nS + q, nS + q + 1);
  }
  const ne = edges.length / 2, nb = bends.length / 2;
  const len = (a, b) => Math.hypot(pos[a * 3] - pos[b * 3], pos[a * 3 + 1] - pos[b * 3 + 1], pos[a * 3 + 2] - pos[b * 3 + 2]);
  const rest = new Float64Array(ne), bendRest = new Float64Array(nb);
  for (let e = 0; e < ne; e++) rest[e] = e >= ne - nStr ? segL * (St ? St.length / (nStr * segL) : 1) : len(edges[e * 2], edges[e * 2 + 1]);
  for (let e = 0; e < nb; e++) bendRest[e] = len(bends[e * 2], bends[e * 2 + 1]);
  const M = { gsm: 0.1, stretch: K.skin.stretch, strength: K.skin.tear, bend: 1e-4, drag: K.drag ?? 1, porous: 0, color: o.color ?? K.color };
  const N = makeMeshCloth({ pos, edges, rest, bends, bendRest, tris: Uint32Array.from(tris), M, material: K.material, name: o.name ?? K.label, owner: o.owner ?? null, color: o.color ?? K.color, sub: K.sub ?? 8, damp: K.damp ?? 0.5 });
  N.type = 'soft';
  N.soft = true;
  N.K = K;
  N.kindName = kindName;
  N.nSurf = nS;
  N.nStr = nStr;
  N.knot = skin.knot;
  N.material = K.material;
  N.r = 0.004;
  N.cuts = K.cuts;
  N.heatK = { burn: K.burstC ?? 250 };
  N.size = size;
  N.voxels = o.voxels !== false;
  N.touch = o.touch !== false;
  N.dx = N.dy = Math.sqrt((4 * Math.PI * Math.pow(size[0] * size[1] * size[2], 2 / 3)) / nS);
  // the skin's constraints: stretch both ways (a skin under compression folds: a third of the push), its bends, the string tension only
  const skinF = K.skin.flag ?? (K.content === 'jelly' ? 0 : 3);
  for (let e = 0; e < ne; e++) {
    if (e >= ne - nStr) {
      N.flag[e] = 1;
      N.comp[e] = 1 / 2e4; // (a cotton string: 1 % at 200 N)
      N.strength[e] = o.string?.strength ?? 60;
    } else {
      N.flag[e] = skinF;
      N.comp[e] = 1 / K.skin.stretch;
      N.strength[e] = K.skin.tear * rest[e];
    }
  }
  N.structEnd = ne;
  for (let e = 0; e < nb; e++) {
    const c = ne + e;
    N.flag[c] = K.skin.bend > 0 ? 0 : 2;
    N.comp[c] = K.skin.bend > 0 ? 1 / (K.skin.stretch * K.skin.bend) : 1e3;
    N.strength[c] = 0;
  }
  // masses: the skin's and its content's over its points (the string's its own)
  const V0 = meshVolume(pos, tris);
  const gas = o.gas ?? (K.content === 'gas' ? 'air' : null);
  const rhoC = gas ? (GASES[gas] ?? GASES.air) * (1 + (K.over ?? 0) / P_ATM) : (K.density ?? 1000) * (K.fillShare ?? 1);
  const contentKg = rhoC * V0 * (gas ? 1 : o.fill ?? K.fill ?? 1);
  const per = (K.skin.kg + contentKg) / nS;
  for (let k = 0; k < nS; k++) N.w0[k] = 1 / per;
  const strKg = (St?.kgm ?? 0.002) * segL;
  for (let k = nS; k < n; k++) N.w0[k] = 1 / strKg;
  N.gas = gas;
  N.mass = K.skin.kg + contentKg + strKg * nStr;
  N.contentKg = contentKg;
  N.V0 = V0;
  N.fill = o.fill ?? K.fill ?? 1;
  // a gas's compliance: its V / p (isothermal); water, jelly, sand: none (they keep their volume); sand a little give
  N.volComp = K.content === 'gas' ? V0 / (P_ATM + (K.over ?? 0)) : K.content === 'sand' ? V0 / 2e6 : 0;
  N.lift = new Float64Array(n);
  N.restShape = new Float64Array(nS * 3);
  // (about its points' own mean: the shape match keeps its middle where it is)
  const c0 = centreOf(N, [0, 0, 0]);
  for (let k = 0; k < nS; k++) for (let q = 0; q < 3; q++) N.restShape[k * 3 + q] = pos[k * 3 + q] - c0[q];
  N.q = [0, 0, 0, 1];
  // the pair with the ground (the one collision rule's: rubber on soil, a sandbag's fabric)
  const pr = pairOf(K.material, o.ground ?? 'soil');
  N.bounce = K.content === 'gas' ? pr.restitution * 0.5 : 0;
  N.mu = Math.min(0.95, pr.friction);
  N.popped = false;
  N.holes = 0;
  N.inner = softInner;
  N.onPart = onSkinPart;
  N.drift = driftSoft;
  N.struck = (N, from, to, d, tool) => {
    const H = softHit(N, from, to);
    return H ? hitSoft(N, H.pos, d, tool) : false;
  };
  updateLift(N);
  N.made = { x: Float64Array.from(N.x), rest: Float64Array.from(N.rest), restShape: Float64Array.from(N.restShape), fill: N.fill };
  if (St) setPin(N, n - 1, St.to ?? end, { kind: St.kind ?? 'post', strength: St.hold ?? 0 });
  N.events = [];
  return N;
}

/** Into the world (world.lines). */
export function addSoft(w, o) {
  const N = makeSoft(o);
  addNet(w, N);
  N.stir = 60;
  return N;
}

/**
 * A model's soft bodies (built.softs: { kind, at (its frame), size, color, gas, fill, string: { length,
 * to (its frame) | 'owner' } }) into the world, turned and placed with it.
 */
export function addBuiltSofts(w, built, toWorld, owner = null) {
  const out = [];
  for (const S of built.softs ?? []) {
    const string = S.string ? { ...S.string, to: S.string.to ? toWorld(...S.string.to) : undefined } : undefined;
    const N = addSoft(w, { ...S, at: toWorld(...S.at), string, owner });
    N.prop = S.prop ?? null;
    N.key = S.key ?? null;
    N.home = { ...S, at: toWorld(...S.at), string };
    out.push(N);
  }
  return out;
}

/* ------------------------------------------------------------------ readings */

export function softVolume(N) {
  return meshVolume(N.x, N.tris);
}
export function centreOf(N, out = [0, 0, 0]) {
  out[0] = out[1] = out[2] = 0;
  const n = N.nSurf, x = N.x;
  for (let k = 0; k < n; k++) (out[0] += x[k * 3]), (out[1] += x[k * 3 + 1]), (out[2] += x[k * 3 + 2]);
  out[0] /= n;
  out[1] /= n;
  out[2] /= n;
  return out;
}
/** Its radius round its middle (the mean of its skin's points' distances). */
export function radiusOf(N, c = centreOf(N)) {
  let r = 0;
  const x = N.x;
  for (let k = 0; k < N.nSurf; k++) r += Math.hypot(x[k * 3] - c[0], x[k * 3 + 1] - c[1], x[k * 3 + 2] - c[2]);
  return r / N.nSurf;
}

/** Its lift (the air it displaces, over its skin's points), as an acceleration on each. */
function updateLift(N) {
  if (N.popped) return N.lift.fill(0);
  const V = Math.max(0, N._V ?? N.V0);
  const F = RHO_AIR * V * G;
  for (let k = 0; k < N.nSurf; k++) N.lift[k] = (F / N.nSurf) * N.w0[k];
}

/* ------------------------------------------------------------------ the solver's own constraints */

const _c = [0, 0, 0];
/** 3×3 (columns a0, a1, a2 as flat [9], column-major) → the rotation's quaternion q, refined in place (Müller et al. 2016). */
function extractRotation(A, q, iters = 4) {
  for (let it = 0; it < iters; it++) {
    const [x, y, z, w] = q;
    // R from q (columns)
    const r00 = 1 - 2 * (y * y + z * z), r10 = 2 * (x * y + z * w), r20 = 2 * (x * z - y * w);
    const r01 = 2 * (x * y - z * w), r11 = 1 - 2 * (x * x + z * z), r21 = 2 * (y * z + x * w);
    const r02 = 2 * (x * z + y * w), r12 = 2 * (y * z - x * w), r22 = 1 - 2 * (x * x + y * y);
    // ω = Σ r_i × a_i / |Σ r_i · a_i|
    const cx = r10 * A[2] - r20 * A[1] + (r11 * A[5] - r21 * A[4]) + (r12 * A[8] - r22 * A[7]);
    const cy = r20 * A[0] - r00 * A[2] + (r21 * A[3] - r01 * A[5]) + (r22 * A[6] - r02 * A[8]);
    const cz = r00 * A[1] - r10 * A[0] + (r01 * A[4] - r11 * A[3]) + (r02 * A[7] - r12 * A[6]);
    const dd = Math.abs(r00 * A[0] + r10 * A[1] + r20 * A[2] + r01 * A[3] + r11 * A[4] + r21 * A[5] + r02 * A[6] + r12 * A[7] + r22 * A[8]) + 1e-9;
    const ox = cx / dd, oy = cy / dd, oz = cz / dd;
    const wl = Math.hypot(ox, oy, oz);
    if (wl < 1e-9) break;
    const s = Math.sin(wl / 2) / wl, c = Math.cos(wl / 2);
    const ax = ox * s, ay = oy * s, az = oz * s;
    // q = (ax, ay, az, c) · q
    const nx = c * x + ax * w + ay * z - az * y;
    const ny = c * y - ax * z + ay * w + az * x;
    const nz = c * z + ax * y - ay * x + az * w;
    const nw = c * w - ax * x - ay * y - az * z;
    const l = Math.hypot(nx, ny, nz, nw) || 1;
    q[0] = nx / l;
    q[1] = ny / l;
    q[2] = nz / l;
    q[3] = nw / l;
  }
  return q;
}

const _A = new Float64Array(9);
/** The volume (XPBD) and the shape match, every substep of stepNet (after the skin's pass); its neighbours at the last. */
function softInner(N, h, h2, s, env) {
  const x = N.x, w = N.w, T = N.tris, nS = N.nSurf, K = N.K;
  // the others it meets (its first substep, before its volume and shape: what a push takes from it there it bulges out
  // elsewhere; the other soft bodies point by point, the rigid bodies as spheres)
  if (s === 0 && N.others?.length) meetOthers(N, h);
  // the volume
  if (!N.popped && N.fill > 0) {
    const grad = (N._grad ??= new Float64Array(nS * 3));
    grad.fill(0);
    let V = 0;
    for (let t = 0; t < T.length; t += 3) {
      const a = T[t] * 3, b = T[t + 1] * 3, c = T[t + 2] * 3;
      const ax = x[a], ay = x[a + 1], az = x[a + 2], bx = x[b], by = x[b + 1], bz = x[b + 2], cx = x[c], cy = x[c + 1], cz = x[c + 2];
      // (b × c, c × a, a × b)
      const bcx = by * cz - bz * cy, bcy = bz * cx - bx * cz, bcz = bx * cy - by * cx;
      V += ax * bcx + ay * bcy + az * bcz;
      grad[a] += bcx; grad[a + 1] += bcy; grad[a + 2] += bcz;
      grad[b] += cy * az - cz * ay; grad[b + 1] += cz * ax - cx * az; grad[b + 2] += cx * ay - cy * ax;
      grad[c] += ay * bz - az * by; grad[c + 1] += az * bx - ax * bz; grad[c + 2] += ax * by - ay * bx;
    }
    V /= 6;
    N._V = V;
    const C = V - N.V0 * N.fill;
    let den = 0;
    for (let k = 0; k < nS; k++) if (w[k] > 0) den += w[k] * (grad[k * 3] ** 2 + grad[k * 3 + 1] ** 2 + grad[k * 3 + 2] ** 2) / 36;
    const at = N.volComp / h2;
    // a gas's pressure (isothermal: p·V the same; over the air's, Pa) and its skin's tension by Laplace (γ = Δp·r/2):
    // past what its skin stands it bursts (blown up too far, squeezed, sat on)
    if (s === N.sub - 1 && N.gas) {
      const P1 = P_ATM + (K.over ?? 0);
      N.pressure = (P1 * N.V0 * N.fill) / Math.max(1e-9, V) - P_ATM;
      const r = Math.cbrt((3 * Math.max(V, 1e-9)) / (4 * Math.PI));
      N.tension = (N.pressure * r) / 2;
      // (held over a few steps: a jolt of one step, a squeeze in passing, does not burst it)
      N.tensionHeld = (N.tensionHeld ?? N.tension) * 0.85 + N.tension * 0.15;
      if (K.bursts && N.tensionHeld > K.skin.tear && (N._moved ?? 0) > 2) return burstSoft(N, centreOf(N), 'load');
    }
    if (den > 0) {
      const dl = -C / (den + at);
      N.volLam = dl;
      for (let k = 0; k < nS; k++) {
        if (w[k] === 0) continue;
        const f = (w[k] * dl) / 6;
        x[k * 3] += grad[k * 3] * f;
        x[k * 3 + 1] += grad[k * 3 + 1] * f;
        x[k * 3 + 2] += grad[k * 3 + 2] * f;
      }
    }
  }
  // the shape match (and its plastic give)
  const ks = N.popped ? 0 : K.shape0 ?? 0;
  if (ks > 0) {
    const c = centreOf(N, _c), R = N.restShape;
    _A.fill(0);
    for (let k = 0; k < nS; k++) {
      const px = x[k * 3] - c[0], py = x[k * 3 + 1] - c[1], pz = x[k * 3 + 2] - c[2];
      const qx = R[k * 3], qy = R[k * 3 + 1], qz = R[k * 3 + 2];
      _A[0] += px * qx; _A[1] += py * qx; _A[2] += pz * qx;
      _A[3] += px * qy; _A[4] += py * qy; _A[5] += pz * qy;
      _A[6] += px * qz; _A[7] += py * qz; _A[8] += pz * qz;
    }
    const [qx0, qy0, qz0, qw0] = extractRotation(_A, N.q);
    const r00 = 1 - 2 * (qy0 * qy0 + qz0 * qz0), r01 = 2 * (qx0 * qy0 - qz0 * qw0), r02 = 2 * (qx0 * qz0 + qy0 * qw0);
    const r10 = 2 * (qx0 * qy0 + qz0 * qw0), r11 = 1 - 2 * (qx0 * qx0 + qz0 * qz0), r12 = 2 * (qy0 * qz0 - qx0 * qw0);
    const r20 = 2 * (qx0 * qz0 - qy0 * qw0), r21 = 2 * (qy0 * qz0 + qx0 * qw0), r22 = 1 - 2 * (qx0 * qx0 + qy0 * qy0);
    const yl = K.yield ?? Infinity;
    // (the rest shape keeps its own middle: a plastic give is the shape's, not a drift)
    let mx = 0, my = 0, mz = 0;
    for (let k = 0; k < nS; k++) {
      const qx = R[k * 3], qy = R[k * 3 + 1], qz = R[k * 3 + 2];
      const gx = c[0] + r00 * qx + r01 * qy + r02 * qz, gy = c[1] + r10 * qx + r11 * qy + r12 * qz, gz = c[2] + r20 * qx + r21 * qy + r22 * qz;
      let dx = gx - x[k * 3], dy = gy - x[k * 3 + 1], dz = gz - x[k * 3 + 2];
      if (yl < Infinity) {
        const d = Math.hypot(dx, dy, dz);
        if (d > yl) {
          // past its yield: the rest shape takes the excess (in its own frame: Rᵀ·(x − c))
          const f = (d - yl) / d;
          const ex = -dx * f, ey = -dy * f, ez = -dz * f;
          R[k * 3] += r00 * ex + r10 * ey + r20 * ez;
          R[k * 3 + 1] += r01 * ex + r11 * ey + r21 * ez;
          R[k * 3 + 2] += r02 * ex + r12 * ey + r22 * ez;
          dx *= 1 - f;
          dy *= 1 - f;
          dz *= 1 - f;
          N.slumped = (N.slumped ?? 0) + (d - yl);
        }
      }
      if (w[k] === 0) continue;
      x[k * 3] += dx * ks;
      x[k * 3 + 1] += dy * ks;
      x[k * 3 + 2] += dz * ks;
      mx += R[k * 3];
      my += R[k * 3 + 1];
      mz += R[k * 3 + 2];
    }
    if (yl < Infinity) {
      mx /= nS;
      my /= nS;
      mz /= nS;
      for (let k = 0; k < nS; k++) (R[k * 3] -= mx), (R[k * 3 + 1] -= my), (R[k * 3 + 2] -= mz);
    }
  }
}

/**
 * The other soft bodies and the rigid bodies near it (net.others: { soft } | { body, c, r, m, name }):
 *  - another soft body: each of its points inside the other's box against the other's nearest skin point,
 *    along that one's normal (the skins kept apart by their two radii); the push shared by the two points'
 *    masses (a beach ball's point on the water bed's: the ball's moves, the bed's hardly);
 *  - a rigid body: a sphere round it; its share as an impulse (the points' momentum changed, the other way).
 */
function meetOthers(N, h) {
  const x = N.x, px = N.px, w = N.w;
  for (const O of N.others) {
    let met = 0;
    if (O.soft) {
      const S = O.soft, y = S.x, nS = S.nSurf;
      const nrm = S._nrm ?? clothNormals(S);
      const B = boxOf(S);
      const gap = N.r + S.r + 0.008;
      for (let k = 0; k < N.nSurf; k++) {
        if (w[k] === 0) continue;
        const p0 = x[k * 3], p1 = x[k * 3 + 1], p2 = x[k * 3 + 2];
        if (p0 < B[0] - gap || p0 > B[3] + gap || p1 < B[1] - gap || p1 > B[4] + gap || p2 < B[2] - gap || p2 > B[5] + gap) continue;
        let q = -1, bd = Infinity;
        for (let j = 0; j < nS; j++) {
          const d2 = (y[j * 3] - p0) ** 2 + (y[j * 3 + 1] - p1) ** 2 + (y[j * 3 + 2] - p2) ** 2;
          if (d2 < bd) (bd = d2), (q = j);
        }
        if (q < 0 || bd > (S.dx * 1.5) ** 2 + gap * gap) continue;
        const nx = nrm[q * 3], ny = nrm[q * 3 + 1], nz = nrm[q * 3 + 2];
        const d = (p0 - y[q * 3]) * nx + (p1 - y[q * 3 + 1]) * ny + (p2 - y[q * 3 + 2]) * nz;
        if (d >= gap) continue;
        const pen = gap - d;
        const wa = w[k], wb = S.w[q] || S.w0[q] || 0;
        const fa = wa / (wa + wb);
        x[k * 3] += nx * pen * fa;
        x[k * 3 + 1] += ny * pen * fa;
        x[k * 3 + 2] += nz * pen * fa;
        if (wb > 0) (y[q * 3] -= nx * pen * (1 - fa)), (y[q * 3 + 1] -= ny * pen * (1 - fa)), (y[q * 3 + 2] -= nz * pen * (1 - fa));
        // (friction: its slide over the other slowed)
        px[k * 3] += (x[k * 3] - px[k * 3]) * 0.2;
        px[k * 3 + 2] += (x[k * 3 + 2] - px[k * 3 + 2]) * 0.2;
        met++;
      }
      if (met) (S.asleep = false), (S.stir = Math.max(S.stir ?? 0, 30));
    } else {
      const R = O.r, R2 = R * R;
      const J = [0, 0, 0];
      for (let k = 0; k < N.nSurf; k++) {
        if (w[k] === 0) continue;
        const ex = x[k * 3] - O.c[0], ey = x[k * 3 + 1] - O.c[1], ez = x[k * 3 + 2] - O.c[2];
        const d2 = ex * ex + ey * ey + ez * ez;
        if (d2 >= R2 || d2 < 1e-12) continue;
        const d = Math.sqrt(d2);
        // (shared by the masses: the body's spread over the points it meets)
        const wm = w[k], wo = O.m > 0 ? 1 / O.m : 0;
        const share = wm / (wm + wo);
        const push = (R - d) * share;
        x[k * 3] += (ex / d) * push;
        x[k * 3 + 1] += (ey / d) * push;
        x[k * 3 + 2] += (ez / d) * push;
        px[k * 3] += (x[k * 3] - px[k * 3]) * 0.2;
        px[k * 3 + 2] += (x[k * 3 + 2] - px[k * 3 + 2]) * 0.2;
        // (the body's: the point's momentum changed, the other way)
        const m = 1 / wm;
        J[0] -= ((ex / d) * push * m) / h;
        J[1] -= ((ey / d) * push * m) / h;
        J[2] -= ((ez / d) * push * m) / h;
        met++;
      }
      if (met && O.body?.applyImpulse && O.body.invMass > 0) {
        O.body.applyImpulse(J);
        O.body.wake?.();
      }
    }
    if (!met) continue;
    N.asleep = false;
    const who = O.soft ?? O.body;
    if (!N._met?.has(who)) {
      (N._met ??= new Set()).add(who);
      const nm = O.soft?.name ?? O.name ?? 'a body';
      N.events.push({ type: 'softMet', with: nm, pos: centreOf(N), name: `${N.name} meets ${nm}` });
    }
  }
}

/* ------------------------------------------------------------------ its end: burst, holed, leaking */

/** A constraint of its skin parted (sim/lines.js part: cut, torn by load, burnt): a balloon bursts, the rest are holed. */
function onSkinPart(N, c, why) {
  if (c >= N.structEnd) return; // (a bend: nothing of its skin)
  if (N.nStr && c >= N.structEnd - N.nStr) {
    // its string parted: free
    N.flying = true;
    N.events.push({ type: 'softStringParted', pos: centreOf(N), name: `${N.name}'s string parted` });
    return;
  }
  const i = N.a[c * 2], j = N.a[c * 2 + 1];
  const pos = [(N.x[i * 3] + N.x[j * 3]) / 2, (N.x[i * 3 + 1] + N.x[j * 3 + 1]) / 2, (N.x[i * 3 + 2] + N.x[j * 3 + 2]) / 2];
  if (N.K.bursts && !N.popped && N.fill > 0.05) return burstSoft(N, pos, why);
  if (N.popped || N.K.content === 'jelly') return;
  N.holes++;
  N.stir = 240;
  if (N.holes === 1 || N.holes % 6 === 0) N.events.push({ type: 'softHoled', pos, why, content: N.K.content, holes: N.holes, name: `${N.name} holed${N.K.content === 'water' ? ': water runs out' : N.K.content === 'sand' ? ': sand runs out' : ': its air hisses out'}` });
}

/** It bursts (a balloon): the rip runs across it, its gas gone, its skin snaps back to rags. */
export function burstSoft(N, pos = centreOf(N), why = 'cut') {
  if (N.popped) return;
  N.popped = true;
  N.fill = 0;
  N.flying = false;
  N.stir = 240;
  N.asleep = false;
  N.poppedAt = N._age ?? 0;
  const over = N.K.over ?? 0;
  // the rip runs: every skin thread within the rip's reach from the hole (latex under tension tears right across)
  const R = Math.max(...N.size) * 1.1, x = N.x;
  let parted = 0;
  const end = N.structEnd - N.nStr;
  for (let c = 0; c < end; c++) {
    if (N.broken[c]) continue;
    const i = N.a[c * 2], j = N.a[c * 2 + 1];
    const mx = (x[i * 3] + x[j * 3]) / 2 - pos[0], my = (x[i * 3 + 1] + x[j * 3 + 1]) / 2 - pos[1], mz = (x[i * 3 + 2] + x[j * 3 + 2]) / 2 - pos[2];
    const d = Math.hypot(mx, my, mz);
    // (the rips: by distance, and along a few lines across it: every third thread past the near ones)
    if (d < R * 0.35 || (d < R && (c * 2654435761) % 7 < 3)) (N.broken[c] = 1), (N.why[c] = 1), parted++;
  }
  // the rest snaps back (latex stretched ~4× when blown up: its rags a third of the size), flung out
  const c0 = centreOf(N);
  for (let c = 0; c < N.nc; c++) if (c < end || c >= N.structEnd) N.rest[c] *= 0.35;
  const v = Math.min(6, Math.sqrt((2 * over) / 1.2) * 0.1 + 1);
  const hh = 1 / 60 / N.sub;
  for (let k = 0; k < N.nSurf; k++) {
    const ex = x[k * 3] - c0[0], ey = x[k * 3 + 1] - c0[1], ez = x[k * 3 + 2] - c0[2];
    const l = Math.hypot(ex, ey, ez) || 1;
    for (const [q, e] of [[0, ex], [1, ey], [2, ez]]) N.px[k * 3 + q] -= (e / l) * v * hh;
  }
  N.lift.fill(0);
  N.version++;
  // (a bang: the energy of its gas let go, p·V)
  N.events.push({ type: 'softBurst', pos: pos.slice(), why, J: (over + 100) * N.V0, parted, name: `${N.name} bursts${why === 'fire' ? ' in the heat' : why === 'load' ? ' (squeezed past its skin)' : ''}` });
}

/** A blow at pos along dir (a round, a dart; tool: CUTS' names): the skin bitten where it goes in (and out). → true if it reached the skin. */
export function hitSoft(N, pos, dir = [0, -1, 0], tool = 'round') {
  if (N.type !== 'soft') return false;
  const x = N.x;
  // the skin's threads nearest where it went in
  let best = -1, bd = Infinity;
  for (let c = 0; c < N.structEnd - N.nStr; c++) {
    if (N.broken[c]) continue;
    const i = N.a[c * 2], j = N.a[c * 2 + 1];
    const d = Math.hypot((x[i * 3] + x[j * 3]) / 2 - pos[0], (x[i * 3 + 1] + x[j * 3 + 1]) / 2 - pos[1], (x[i * 3 + 2] + x[j * 3 + 2]) / 2 - pos[2]);
    if (d < bd) (bd = d), (best = c);
  }
  if (best < 0) return false;
  // (a jolt where it went in: the points round it pushed along its way)
  const kick = tool === 'round' ? 0.004 : 0.0015;
  for (let k = 0; k < N.nSurf; k++) {
    const d = Math.hypot(x[k * 3] - pos[0], x[k * 3 + 1] - pos[1], x[k * 3 + 2] - pos[2]);
    if (d > N.dx * 2.5) continue;
    for (let q = 0; q < 3; q++) N.px[k * 3 + q] -= dir[q] * kick * (1 - d / (N.dx * 2.5));
  }
  N.asleep = false;
  N.stir = 240;
  cutLine(N, best, tool);
  return true;
}

/** Where a path from `from` to `to` meets its skin (its first triangle): { t (0..1), pos } or null. */
export function softHit(N, from, to) {
  const B = boxOf(N);
  for (let q = 0; q < 3; q++) if (Math.min(from[q], to[q]) > B[q + 3] + 0.02 || Math.max(from[q], to[q]) < B[q] - 0.02) return null;
  const x = N.x, T = N.tris;
  let best = null;
  const dx = to[0] - from[0], dy = to[1] - from[1], dz = to[2] - from[2];
  for (let t = 0; t < T.length; t += 3) {
    const a = T[t] * 3, b = T[t + 1] * 3, c = T[t + 2] * 3;
    // (Möller–Trumbore)
    const e1x = x[b] - x[a], e1y = x[b + 1] - x[a + 1], e1z = x[b + 2] - x[a + 2];
    const e2x = x[c] - x[a], e2y = x[c + 1] - x[a + 1], e2z = x[c + 2] - x[a + 2];
    const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
    const det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-12) continue;
    const inv = 1 / det;
    const sx = from[0] - x[a], sy = from[1] - x[a + 1], sz = from[2] - x[a + 2];
    const u = (sx * px + sy * py + sz * pz) * inv;
    if (u < 0 || u > 1) continue;
    const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
    const v = (dx * qx + dy * qy + dz * qz) * inv;
    if (v < 0 || u + v > 1) continue;
    const tt = (e2x * qx + e2y * qy + e2z * qz) * inv;
    if (tt < 0 || tt > 1 || (best && tt >= best.t)) continue;
    best = { t: tt, pos: [from[0] + dx * tt, from[1] + dy * tt, from[2] + dz * tt] };
  }
  return best;
}

/** A point at p (a dart's tip, a pin, a thorn) within r of a soft body's skin: that skin pierced. → the net, or null. */
export function pierceSoft(w, p, r = 0.01, tool = 'point', dir = [0, -1, 0]) {
  for (const N of w.lines ?? []) {
    if (N.type !== 'soft' || N.popped) continue;
    const B = boxOf(N);
    if (p[0] < B[0] - r || p[0] > B[3] + r || p[1] < B[1] - r || p[1] > B[4] + r || p[2] < B[2] - r || p[2] > B[5] + r) continue;
    const x = N.x;
    let near = false;
    for (let k = 0; k < N.nSurf && !near; k++) near = Math.hypot(x[k * 3] - p[0], x[k * 3 + 1] - p[1], x[k * 3 + 2] - p[2]) < r + N.dx * 0.6;
    if (!near) continue;
    hitSoft(N, p, dir, tool);
    return N;
  }
  return null;
}

/** Its fill (1 as made; over 1: blown up more, its skin stretched). */
export function inflate(N, fill) {
  N.fill = Math.max(0, fill);
  N.asleep = false;
  N.stir = 120;
}
/** Its string let go (a child lets go of it, it is untied): it is free. */
export function letGo(N) {
  if (!N.nStr) return;
  N.pins.delete(N.n - 1);
  N.flying = true;
  N.asleep = false;
}

/* ------------------------------------------------------------------ the cheap middle: drift as one */

/** Not stepped (past its tier's `sim`): a free one drifts as one by its lift, its weight and the wind's drag on it. */
function driftSoft(N, dt, env) {
  if (!N.flying || N.popped || N.pins.size) return;
  const c = centreOf(N, _c);
  const V = N._V ?? N.V0, r = Math.cbrt((3 * V) / (4 * Math.PI));
  const v = (N._dv ??= [0, 0, 0]);
  const wv = [0, 0, 0];
  if (N.windAt) N.windAt(c, wv);
  else if (env.windOn) (wv[0] = env.wind[0]), (wv[2] = env.wind[2]);
  const A = Math.PI * r * r, k = 0.5 * RHO_AIR * 0.47 * A;
  const up = (RHO_AIR * V - N.mass) * G;
  const rx = wv[0] - v[0], ry = wv[1] - v[1], rz = wv[2] - v[2], rs = Math.hypot(rx, ry, rz);
  v[0] += ((k * rs * rx) / N.mass) * dt;
  v[1] += ((up + k * rs * ry) / N.mass) * dt;
  v[2] += ((k * rs * rz) / N.mass) * dt;
  for (let i = 0; i < N.n; i++) for (let q = 0; q < 3; q++) (N.x[i * 3 + q] += v[q] * dt), (N.px[i * 3 + q] = N.x[i * 3 + q] - v[q] * (dt / N.sub));
  N._moved = (N._moved ?? 0) + 1;
}

/* ------------------------------------------------------------------ the world's, each step */

/**
 * Before the line simulation's step (sim/simulation.js): each soft body's neighbours (the other soft
 * bodies and the rigid bodies within reach, as spheres: net.others), its wind (sim/wind.js windAt with
 * its gusts), its lift by its volume now, a shove from the others, its skin's heat (a balloon by a
 * flame bursts), a free balloon gone out of the world's top and the rags of a burst one cleared.
 */
export function stepSoftBodies(sim, dt) {
  const w = sim.world;
  const nets = w.lines;
  if (!nets?.length) return;
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  const softs = [];
  for (const N of nets) if (N.type === 'soft') softs.push(N);
  if (!softs.length) return;
  const spheres = softs.map((N) => {
    const c = centreOf(N, [0, 0, 0]);
    return { soft: N, c, r: N.popped ? 0 : radiusOf(N, c) * 0.95, m: N.mass };
  });
  const rig = [];
  for (const b of sim.rigid?.physics?.bodies ?? []) {
    if (b.userData?.vehicle || !(b.invMass > 0)) continue;
    const r = b.shape?.r ?? b.shape?.boundRadius ?? 0.3;
    rig.push({ body: b, c: b.pos, r: Math.min(1.5, r * 0.9), m: b.mass, name: b.userData?.label ?? 'a thing' });
  }
  const top = (w.size ? w.size[1] : 60) + 30;
  for (const N of softs) {
    N._age = (N._age ?? 0) + dt;
    if (!N.windAt && sim.weather) {
      const o = {};
      N.windAt = (p, out) => {
        windAt(sim, p[0], p[1], p[2], o, { gusts: true });
        out[0] = o.vx;
        out[1] = o.vy;
        out[2] = o.vz;
        return out;
      };
    }
    updateLift(N);
    const me = spheres.find((S) => S.soft === N);
    const B = boxOf(N);
    N.others = [];
    for (const S of spheres) {
      if (S.soft === N || !(S.r > 0)) continue;
      const Q = boxOf(S.soft);
      if (Q[0] > B[3] + 0.02 || Q[3] < B[0] - 0.02 || Q[1] > B[4] + 0.02 || Q[4] < B[1] - 0.02 || Q[2] > B[5] + 0.02 || Q[5] < B[2] - 0.02) continue;
      // (one of the two meets the other, the lighter against the heavier: the push shared by the masses there)
      if (S.m > me.m || (S.m === me.m && S.soft.id < N.id)) N.others.push(S);
    }
    for (const R of rig) if (!(R.c[0] + R.r < B[0] || R.c[0] - R.r > B[3] || R.c[1] + R.r < B[1] || R.c[1] - R.r > B[4] || R.c[2] + R.r < B[2] || R.c[2] - R.r > B[5])) N.others.push(R);
    if (N.others.length) N.asleep = false;
    // a shove from another soft body (its share of their meeting)
    if (N._shove) {
      const [sx, sy, sz] = N._shove;
      for (let k = 0; k < N.nSurf; k++) if (N.w0[k] > 0) (N.x[k * 3] += sx), (N.x[k * 3 + 1] += sy), (N.x[k * 3 + 2] += sz);
      N._shove = null;
      N.asleep = false;
    }
    // heat: a balloon by a flame (its skin's air past what it stands)
    if (N.K.bursts && !N.popped && N.K.burstC && w.temp && w.voxelAt && (N._ht = (N._ht ?? 0) + 1) % 6 === 0) {
      const k = (N._ht / 6) % N.nSurf | 0;
      const i = w.voxelAt(N.x[k * 3], N.x[k * 3 + 1], N.x[k * 3 + 2]);
      if (i >= 0 && !w.mat[i] && w.temp[i] > N.K.burstC) burstSoft(N, [N.x[k * 3], N.x[k * 3 + 1], N.x[k * 3 + 2]], 'fire');
    }
    // leaking: its fill out through its holes
    if (N.holes > 0 && !N.popped && N.fill > 0) N.fill = Math.max(N.K.content === 'sand' ? 0.35 : N.K.content === 'water' ? 0.05 : 0.15, N.fill - (N.K.leak ?? 0.05) * Math.min(6, N.holes) * dt);
    // gone: a free balloon past the world's top; a burst one's rags after a while
    const cy = me.c[1];
    const out = w.size && w.h > 0 && (me.c[0] < -40 || me.c[2] < -40 || me.c[0] > w.size[0] + 40 || me.c[2] > w.size[2] + 40);
    if ((N.flying && (cy > top || out)) || (N.popped && N._age - N.poppedAt > (N.ragsFor ?? 25))) {
      removeNet(w, N);
      w.events?.push({ type: N.popped ? 'softCleared' : 'softFlownAway', time: w.time, name: N.popped ? `${N.name}'s rags cleared` : `${N.name} flown away`, net: N.id, owner: N.owner, home: N.home ?? null });
    }
  }
  SOFT_COST.nets = softs.length;
  SOFT_COST.ms = t0 ? performance.now() - t0 : 0;
}

/* ------------------------------------------------------------------ fat and muscle that jiggle */

/**
 * A lump of fat or muscle on a body (operator/rig.js, the close rung only): the soft body's shape match
 * at its cheapest, one point on a spring to its place on the bone, critically under-damped, driven by
 * the bone's acceleration (a: [x, y, z] m/s², the bone's frame). J: { k (1/s²: its stiffness over its
 * mass), c (1/s: damping), max (m) } and its state (o: offset, v). → its offset [x, y, z] (m).
 */
export function jiggle(J, a, dt) {
  const o = (J.o ??= [0, 0, 0]), v = (J.v ??= [0, 0, 0]);
  const k = J.k ?? 220, c = J.c ?? 7, max = J.max ?? 0.03;
  // (semi-implicit, in small steps: stable at any frame time)
  const n = Math.max(1, Math.ceil(dt / (1 / 120)));
  const h = Math.min(dt, 0.1) / n;
  for (let s = 0; s < n; s++)
    for (let q = 0; q < 3; q++) {
      v[q] += (-k * o[q] - c * v[q] - a[q]) * h;
      o[q] += v[q] * h;
      if (o[q] > max) (o[q] = max), (v[q] = Math.min(0, v[q]));
      else if (o[q] < -max) (o[q] = -max), (v[q] = Math.max(0, v[q]));
    }
  return o;
}

/** As it was made (a showcase's run again: the ball dropped again, the sandbags refilled), moved by `by` [x,y,z] if given. */
export function resetSoft(N, by = null) {
  const M = N.made;
  N.x.set(M.x);
  if (by) for (let k = 0; k < N.n; k++) (N.x[k * 3] += by[0]), (N.x[k * 3 + 1] += by[1]), (N.x[k * 3 + 2] += by[2]);
  N.px.set(N.x);
  N.rest.set(M.rest);
  N.restShape.set(M.restShape);
  N.broken.fill(0);
  N.dmg.fill(0);
  N.lam.fill(0);
  N.fill = M.fill;
  N.popped = false;
  N.holes = 0;
  N.slumped = 0;
  N.q = [0, 0, 0, 1];
  N._V = N.V0;
  N.asleep = false;
  N.stir = 60;
  N._met = null;
  N.version++;
  N._moved = (N._moved ?? 0) + 1;
  updateLift(N);
}
