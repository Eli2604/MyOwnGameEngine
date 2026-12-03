import * as THREE from 'three';
import { AnimGhost } from '../rig/animGhost.js';
import { faceFrame } from '../models/climbRock.js';
import { rockFrame } from '../ai/climb.js';
import { climbPose } from '../ai/climbAI.js';
import { climbIK } from './enemies.js';
import { climbRouteView } from '../ui/routeToggle.js';

/**
 * The climbers' planned routes in the view (PLAN3 DP; ai/climbPlan.js): the toggle 🧗 Routes in the
 * editor's Scene tools and in the Rig's (one setting, kept in this browser: `climbRouteView`).
 * For each man with a route (m.climbPlan: read at the foot of the wall, then as he goes):
 *  - the route as a line over its holds in the order he will take them, each hold a dot (hands
 *    orange, feet blue) with its move's number (the crux red, a rest marked R), the moves done
 *    greyed;
 *  - the positions he expects to take, as translucent ghosts of him (rig/animGhost.js: his body's
 *    meshes on a skeleton of their own, posed once per route by his own IK for that stance:
 *    render/enemies.js climbIK on ai/climbAI.js climbPose) every few moves along it (at most GHOSTS).
 * Built once per route (a new route: a replan, the next climb), only while the toggle is on.
 */
/** At most this many ghosts on a route; one every GHOST_EVERY moves. */
export const GHOSTS = 5, GHOST_EVERY = 4;

/** The stances along a route where his ghosts go: after every GHOST_EVERY-th move, the rests and the crux (at most GHOSTS). */
export function ghostSteps(res) {
  const n = res.steps.length;
  const pick = new Set();
  res.steps.forEach((s, i) => {
    if (s.rest || s.crux) pick.add(i);
  });
  for (let i = GHOST_EVERY - 1; i < n; i += GHOST_EVERY) pick.add(i);
  const all = [...pick].sort((a, b) => a - b);
  if (all.length <= GHOSTS) return all;
  const out = [];
  for (let k = 0; k < GHOSTS; k++) out.push(all[Math.round((k * (all.length - 1)) / (GHOSTS - 1))]);
  return [...new Set(out)];
}

/** His limbs after each move of a route (limb → { hold, grip } | { p } | null). */
export function routeStances(res) {
  const out = [];
  let limbs = { ...res.start };
  for (const s of res.steps) {
    limbs = { ...limbs, [s.limb]: { hold: s.hold, grip: s.grip } };
    // (a foot off to flag for the reach, feet cut loose)
    for (const l of [s.flagOff, ...(s.cut ?? [])]) if (l) limbs[l] = null;
    out.push(limbs);
  }
  return out;
}

/** His pose (world) at move i of a route on rock rec (ai/climbAI.js climbPose): for a ghost. */
export function stancePose(rec, res, i, limbs) {
  const S = rec.spec;
  const F = faceFrame(S.lean, S);
  const s = res.steps[i];
  const W = rockFrame(rec);
  const cl = { F, limbs, level: 'regular', body: { tech: s.tech ?? {}, edge: s.edge ?? {}, twist: s.twist ?? 0, flag: s.flag ?? null, hang: s.hang } };
  const pts = {};
  for (const l of ['handL', 'handR', 'footL', 'footR']) pts[l] = limbs[l]?.hold?.p ?? limbs[l]?.p ?? null;
  return climbPose(cl, W, s.com, s.up ?? F.U, pts);
}

const COL = { hand: new THREE.Color('#ffa040'), foot: new THREE.Color('#5ab4ff'), crux: new THREE.Color('#ff3b3b'), done: new THREE.Color('#8a8a8a') };

function label(text, colour) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(0,0,0,0.7)';
  g.beginPath();
  g.arc(32, 32, 28, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = colour;
  g.font = 'bold 30px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 32, 34);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, transparent: true }));
  sp.scale.set(0.17, 0.17, 1);
  sp.renderOrder = 10;
  return sp;
}

export class ClimbRouteView {
  constructor(parent) {
    this.group = new THREE.Group();
    this.group.name = 'climbRoutes';
    parent.add(this.group);
    this.routes = new Map(); // man → { res, g, ghosts, dots }
  }
  /** Every frame (render/enemies.js): the routes of the men who have one; figOf(e): his figure (for the ghosts). */
  update(world, figOf) {
    const on = climbRouteView.on;
    this.group.visible = on;
    if (!on) return;
    const live = new Set();
    // (yours too, on the rock yourself: walk/rockClimb.js world.playerClimbPlan; no ghosts of you)
    const you = world?.playerClimbPlan ? [{ climbPlan: world.playerClimbPlan, you: true }] : [];
    if (you.length && this.you?.climbPlan?.res === you[0].climbPlan.res) you[0] = Object.assign(this.you, { climbPlan: world.playerClimbPlan });
    this.you = you[0] ?? null;
    for (const e of [...(world?.enemies ?? []), ...you]) {
      const P = e.climbPlan;
      if (!P?.res?.steps?.length) continue;
      live.add(e);
      let R = this.routes.get(e);
      if (!R || R.res !== P.res) {
        if (R) this.drop(R);
        R = this.build(e, P);
        this.routes.set(e, R);
      }
      if (!R.ghosted && !e.you) this.addGhosts(R, e, figOf?.(e));
      // (the moves done greyed)
      if (R.i !== P.i) {
        R.i = P.i;
        R.dots.forEach((d, k) => d.material.color.copy(k < P.i ? COL.done : d.userData.col));
      }
    }
    for (const [e, R] of this.routes)
      if (!live.has(e)) {
        this.drop(R);
        this.routes.delete(e);
      }
  }
  build(e, P) {
    const { rec, res } = P;
    const W = rockFrame(rec);
    const F = faceFrame(rec.spec.lean, rec.spec);
    const g = new THREE.Group();
    const pts = [];
    const dots = [];
    const geo = new THREE.SphereGeometry(0.025, 10, 8);
    res.steps.forEach((s, k) => {
      const p = s.hold.p;
      const q = W.toWorld([p[0] + F.N[0] * 0.03, p[1] + F.N[1] * 0.03, p[2] + F.N[2] * 0.03]);
      pts.push(new THREE.Vector3(...q));
      const col = s.crux ? COL.crux : s.limb.startsWith('hand') ? COL.hand : COL.foot;
      const d = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: col, depthTest: false, transparent: true, opacity: 0.9 }));
      d.userData.col = col.clone();
      d.position.copy(pts[k]);
      d.renderOrder = 9;
      g.add(d);
      dots.push(d);
      const L = label(`${k + 1}${s.rest ? 'R' : ''}`, s.crux ? '#ff6b6b' : s.limb.startsWith('hand') ? '#ffc080' : '#9fd4ff');
      L.position.copy(pts[k]).add(new THREE.Vector3(...W.dirToWorld(F.N)).multiplyScalar(0.06)).add(new THREE.Vector3(0, 0.06, 0));
      g.add(L);
    });
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: '#ffe08a', depthTest: false, transparent: true, opacity: 0.8 }));
    line.renderOrder = 8;
    g.add(line);
    this.group.add(g);
    return { res, g, dots, ghosts: [], ghosted: false, i: -1, rec };
  }
  /** His ghosts along the route: his figure posed by his IK at each stance, copied onto an AnimGhost. */
  addGhosts(R, e, fig) {
    if (!fig?.bones || !fig.parts?.person) return;
    R.ghosted = true;
    const stances = routeStances(R.res);
    for (const i of ghostSteps(R.res)) {
      const P = stancePose(R.rec, R.res, i, stances[i]);
      const ghost = new AnimGhost(fig, this.group, R.res.steps[i].crux ? '#ff8a7a' : '#9fd8ff', 0.22);
      poseGhost(ghost, fig, P);
      R.ghosts.push(ghost);
    }
  }
  drop(R) {
    R.g.removeFromParent();
    R.g.traverse((o) => {
      o.geometry?.dispose?.();
      o.material?.map?.dispose?.();
      o.material?.dispose?.();
    });
    for (const gh of R.ghosts) gh.dispose();
  }
}

/**
 * A ghost posed as his figure would be in pose P (world; ai/climbAI.js climbPose): the figure put
 * there and its IK laid on (operator/rig.js applyIKPose), its bones copied onto the ghost, then the
 * figure given back exactly as it was.
 */
export function poseGhost(ghost, fig, P) {
  const B = fig.bones;
  const names = Object.keys(B);
  const saved = names.map((n) => [B[n].position.clone(), B[n].quaternion.clone()]);
  const g = fig.group;
  const gp = g.position.clone(), gq = g.quaternion.clone();
  const keep = { ikPose: fig.ikPose, bent: fig.bent?.length ?? 0, pk: fig.pkBent?.length ?? 0, ikHips: fig.ikHips };
  try {
    g.position.set(P.hips[0], P.hips[1] - 0.97, P.hips[2]);
    g.rotation.set(0, P.yaw, 0);
    g.updateMatrixWorld(true);
    fig.ikPose = climbIK(P, true);
    fig.applyIKPose();
    g.updateMatrixWorld(true);
    for (const n of names) {
      if (!ghost.bones[n]) continue;
      ghost.bones[n].position.copy(B[n].position);
      ghost.bones[n].quaternion.copy(B[n].quaternion);
    }
    ghost.group.matrix.copy(g.matrixWorld);
    if (g.parent) ghost.group.matrix.premultiply(new THREE.Matrix4().copy(g.parent.matrixWorld).invert());
    ghost.group.updateMatrixWorld(true);
  } finally {
    names.forEach((n, k) => {
      B[n].position.copy(saved[k][0]);
      B[n].quaternion.copy(saved[k][1]);
    });
    g.position.copy(gp);
    g.quaternion.copy(gq);
    fig.ikPose = keep.ikPose;
    if (fig.bent) fig.bent.length = keep.bent;
    if (fig.pkBent) fig.pkBent.length = keep.pk;
    fig.ikHips = keep.ikHips;
    g.updateMatrixWorld(true);
  }
}
