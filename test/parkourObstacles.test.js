import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { operatorClips, OperatorFigure, solve, pose0, weaponKit } from '../src/operator/rig.js';
import { rootAt, MOVES } from '../src/ai/parkour.js';
import { PARKOUR_ACTS } from '../src/rig/objects.js';

/**
 * The parkour moves against their obstacles (operator/rig.js PK_KEYS on ai/parkour.js's root
 * paths, the rig's props: rig/stage.js makeProp): the figure played through each clip, carried
 * along the root path as the rig and the AI carry it, at the obstacle's lowest, usual and highest
 * height (rig/objects.js PARKOUR_ACTS, the Obstacle slider's range), and its legs and pelvis
 * sampled against the box: the joints stay out of it by a limb's thickness, the soles do not
 * sink into it, the vaults that step on it put a foot on its top, and the hips are over it while
 * he is. The figure is told the obstacle (pkFit) as the rig and the AI tell it, so its feet are fitted
 * to its height.
 */

function figure() {
  const geo = () => new THREE.BoxGeometry(0.05, 0.05, 0.05);
  const mat = new THREE.MeshStandardMaterial();
  const sl = solve(Object.assign(pose0(), { sling: 1 })), sl2 = solve(Object.assign(pose0(), { sling2: 1 }));
  const A = Object.assign({
    person: [geo()], carrier: geo(), sling: geo(), rifle: geo(), mag: geo(), helmet: geo(), pack: geo(), secondary: geo(), antenna: geo(), mic: geo(), foam: geo(),
    cords: [], black: mat, grenade: geo(), grenadeFuse: geo(), grenadeMat: mat, flashTex: null, drone: new THREE.Group(), goggles: new THREE.Group(), ctrl: new THREE.Group(),
    slungPos: sl.weaponPos, slungQ: sl.weapon, slung2Pos: sl2.weaponPos, slung2Q: sl2.weapon, clips: operatorClips(),
  }, weaponKit());
  return new OperatorFigure(A, { zones: false, loadout: 'rifle' });
}
const F = figure();

/** The obstacle in the move's frame (z forward from where it starts, y up from the floor it starts on): [z0, z1, y0, y1] (as makeProp builds it). */
function box(kind, g) {
  const p = PARKOUR_ACTS[kind].prop;
  if (p === 'wall') return [g.pre, g.pre + g.thick, 0, g.h];
  if (p === 'ledge') return [g.pre, g.pre + 2.2, 0, g.h];
  if (p === 'drop') return [g.pre - 2.2, g.pre, -g.h, 0];
  return [g.pre + 0.35, g.pre + 0.65, 0, g.h];
}
/** How deep a point is in the box grown by r (0: outside). */
function depth(P, B, r) {
  const [z0, z1, y0, y1] = [B[0] - r, B[1] + r, B[2], B[3] + r];
  if (P.z <= z0 || P.z >= z1 || P.y <= y0 || P.y >= y1) return 0;
  return Math.min(P.z - z0, z1 - P.z, y1 - P.y);
}
const v = () => new THREE.Vector3();
/** The points sampled: the joints of the legs (with their thickness) and the soles (none). */
function points(f) {
  const o = { joints: {}, soles: {} };
  for (const s of ['L', 'R']) {
    const hip = f.bones['thigh' + s].getWorldPosition(v()), knee = f.bones['shin' + s].getWorldPosition(v()), ankle = f.bones['foot' + s].getWorldPosition(v());
    Object.assign(o.joints, { ['knee' + s]: knee, ['ankle' + s]: ankle, ['midThigh' + s]: hip.clone().lerp(knee, 0.5), ['midShin' + s]: knee.clone().lerp(ankle, 0.5) });
    const ft = f.bones['foot' + s];
    Object.assign(o.soles, { ['sole' + s]: ft.localToWorld(new THREE.Vector3(0, -0.09, 0.03)), ['toe' + s]: ft.localToWorld(new THREE.Vector3(0, -0.07, 0.15)), ['heel' + s]: ft.localToWorld(new THREE.Vector3(0, -0.09, -0.06)) });
  }
  o.pelvis = f.bones.hips.getWorldPosition(v());
  o.joints.seat = f.bones.hips.localToWorld(new THREE.Vector3(0, -0.12, -0.05));
  return o;
}
/** The move over its obstacle at height h, sampled at 101 points: per sample { u, root, points }. */
function sweep(kind, h) {
  const g = { ...MOVES[kind].geo, h };
  F.pkFit = { kind, geo: g };
  F.play(kind, { fade: 0, restart: true });
  const out = [];
  for (let i = 0; i <= 100; i++) {
    const u = i / 100;
    const [fw, up] = rootAt(kind, u, g);
    F.group.position.set(0, up, fw);
    F.setPhase(u);
    F.update(0);
    F.group.updateMatrixWorld(true);
    out.push({ u, up, points: points(F) });
  }
  return { g, B: box(kind, g), samples: out };
}
const LIMB = 0.06; // (a leg's half thickness: its joints stay this far out of the box)

for (const kind of Object.keys(MOVES)) {
  test(`${kind}: the legs and the seat stay out of the obstacle at its lowest, usual and highest`, () => {
    const act = PARKOUR_ACTS[kind];
    for (const h of [act.min, act.h, act.max]) {
      const { B, samples } = sweep(kind, h);
      let worst = { d: 0 };
      for (const s of samples)
        for (const [k, p] of Object.entries(s.points.joints)) {
          // (a knee put on the top to climb onto it: on it, not in it)
          const r = /^knee/.test(k) && (kind === 'climbJump' || kind === 'mantle') && p.y > B[3] - 0.02 ? 0 : LIMB;
          const d = depth(p, B, r);
          if (d > worst.d) worst = { d, k, u: s.u };
        }
      // (the joint's centre may come within its own thickness at an edge, never past it)
      assert.ok(worst.d <= LIMB, `${kind} over ${h} m: ${worst.k} ${worst.d.toFixed(3)} m into the box at u ${worst.u}`);
      let sole = { d: 0 };
      for (const s of samples)
        for (const [k, p] of Object.entries(s.points.soles)) {
          const d = depth(p, B, 0);
          if (d > sole.d) sole = { d, k, u: s.u };
        }
      // the soles: on it, not in it: the vaults within 1.5 cm at every height of the slider's range
      // (the step up and down, one foot on the floor and the other on the top, fitted to the
      // obstacle's own height: operator/rig.js fitParkour), the climbs and drops within 3 cm
      const tol = kind.startsWith('vault') ? 0.015 : 0.03;
      assert.ok(sole.d <= tol, `${kind} over ${h} m: ${sole.k} ${sole.d.toFixed(3)} m into it at u ${sole.u}`);
    }
  });
}

test('the step and side vaults put a foot on the top (at its height), the speed vault clears it; the hips are over it while he is', () => {
  for (const kind of ['vaultStep', 'vaultSide', 'vaultSpeed']) {
    const act = PARKOUR_ACTS[kind];
    for (const h of [act.min, act.h, act.max]) {
      const { B, samples } = sweep(kind, h);
      // a sole on the top (within 3 cm of it, over it) for a stretch of the clip
      const on = samples.filter((s) => ['soleL', 'soleR'].some((k) => {
        const p = s.points.soles[k];
        return p.z > B[0] && p.z < B[1] && Math.abs(p.y - B[3]) < 0.03;
      }));
      if (kind === 'vaultSpeed') assert.equal(on.length, 0, `${kind} over ${h} m: the feet do not touch it`);
      else assert.ok(on.length >= 25, `${kind} over ${h} m: a foot on the top for ${on.length}% of the clip`);
      // the pelvis over the top while it is over the box, never below it
      for (const s of samples) {
        const p = s.points.pelvis;
        if (p.z > B[0] && p.z < B[1]) assert.ok(p.y > h + 0.25, `${kind} over ${h} m: the pelvis ${p.y.toFixed(2)} m at u ${s.u}`);
      }
    }
  }
});

test('the climbs end standing on the top, whatever its height', () => {
  for (const kind of ['climbJump', 'mantle']) {
    const act = PARKOUR_ACTS[kind];
    for (const h of [act.min, act.h, act.max]) {
      const { B, samples } = sweep(kind, h);
      const end = samples.at(-1).points;
      for (const k of ['soleL', 'soleR']) assert.ok(Math.abs(end.soles[k].y - B[3]) < 0.06 && end.soles[k].z > B[0], `${kind} over ${h} m: ${k} at ${end.soles[k].y.toFixed(2)} (top ${h})`);
    }
  }
});
