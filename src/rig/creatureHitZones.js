/**
 * A creature's hit zones drawn on it in the Rig (its Hit zones section): the table of
 * models/creatureZones.js, each zone a see-through ball on its bones (the head on its head, the heart
 * between its fore legs, a ball on each leg…), so they follow its pose as it plays a clip.
 *
 *   const Z = creatureHitZones(figure, shoulder) → { group, update(), pick(raycaster) → zone | null, light(k), dispose() }
 */
import * as THREE from 'three';
import { CREATURE_ZONES } from '../models/creatureZones.js';
import { ikHandles } from './beastClips.js';

const FORE = /^(LF|RF|FL|FR)$/, HIND = /^(LH|RH|BL|BR)$/;
const wp = (o, v = new THREE.Vector3()) => (o?.isObject3D ? o.getWorldPosition(v) : o?.isVector3 ? v.copy(o) : null);
const mid = (a, b) => (a && b ? a.clone().add(b).multiplyScalar(0.5) : a ?? b ?? null);

/** Where each of its zones is now (world): k → [Vector3…]. */
function spots(H, shoulder) {
  const legs = H.filter((h) => FORE.test(h.id) || HIND.test(h.id));
  const top = (re) => legs.filter((h) => re.test(h.id)).map((h) => wp(h.chain[0])).filter(Boolean);
  const avg = (ps) => (ps.length ? ps.reduce((s, p) => s.add(p), new THREE.Vector3()).multiplyScalar(1 / ps.length) : null);
  const fore = avg(top(FORE)), hind = avg(top(HIND));
  const head = H.find((h) => h.id === 'head'), tail = H.find((h) => h.id === 'tail'), body = H.find((h) => h.id === 'body');
  const up = new THREE.Vector3(0, shoulder * 0.05, 0);
  const headP = wp(head?.end), neckP = head ? mid(wp(head.chain[0]), headP) : null;
  const heart = fore ? fore.clone().sub(up) : null, haunch = hind ? hind.clone() : null;
  const belly = heart && haunch ? mid(heart, haunch).sub(up) : wp(body?.end);
  const out = {
    head: [headP],
    neck: [neckP],
    heart: [heart],
    belly: [belly],
    haunch: [haunch],
    legs: legs.map((h) => mid(wp(h.chain.at(-1)), wp(h.end))),
    tail: [tail ? mid(wp(tail.chain[0]), wp(tail.end)) : null],
  };
  for (const k in out) out[k] = out[k].filter(Boolean);
  return out;
}

export function creatureHitZones(F, shoulder = 1) {
  if (F?.kind === 'rigged') return riggedHitZones(F, shoulder);
  const H = ikHandles(F);
  const group = new THREE.Group();
  group.name = 'creatureHitZones';
  const balls = [];
  const geo = new THREE.SphereGeometry(1, 18, 12);
  const now = spots(H, shoulder);
  for (const z of CREATURE_ZONES) {
    const mat = new THREE.MeshBasicMaterial({ color: z.color, transparent: true, opacity: 0.32, depthTest: false, depthWrite: false });
    for (let i = 0; i < (now[z.k]?.length ?? 0); i++) {
      const m = new THREE.Mesh(geo, mat);
      m.renderOrder = 10;
      m.scale.setScalar(z.r * shoulder);
      m.userData = { zone: z, i };
      balls.push(m);
      group.add(m);
    }
  }
  const api = {
    group,
    zones: CREATURE_ZONES.filter((z) => now[z.k]?.length),
    /** The balls onto its bones as they are now. */
    update() {
      const S = spots(H, shoulder);
      for (const m of balls) {
        const p = S[m.userData.zone.k]?.[m.userData.i];
        m.visible = !!p;
        if (p) m.position.copy(group.parent ? group.parent.worldToLocal(p.clone()) : p);
      }
    },
    /** The zone under a ray (a click), or null. */
    pick(ray) {
      return ray.intersectObjects(balls.filter((m) => m.visible), false)[0]?.object.userData.zone ?? null;
    },
    /** One zone lit (k), the rest faint (null: all alike). */
    light(k) {
      for (const m of balls) m.material.opacity = k == null ? 0.32 : m.userData.zone.k === k ? 0.6 : 0.12;
    },
    dispose() {
      group.removeFromParent();
      geo.dispose();
      for (const m of new Set(balls.map((b) => b.material))) m.dispose();
    },
  };
  api.update();
  return api;
}

/** A rigged object's hit zones (an octopus's mantle, head and arms): balls on its bones and chains' tips. */
function riggedHitZones(F, shoulder = 1) {
  const b = F.b ?? {};
  const defs = [];
  if (b.head || b.mantle) defs.push({ k: 'head', label: b.head ? 'Head (brain)' : 'Mantle', mult: 2, color: '#ff5a5a', effect: 'drops it', at: b.head ?? b.mantle, r: 0.16 });
  if (b.body || b.mantle) defs.push({ k: 'body', label: 'Body', mult: 1, color: '#ffcc33', effect: 'slows it; it bleeds', at: b.body ?? b.mantle, r: 0.3 });
  (F.chains ?? []).forEach((c, i) => {
    const at = c.end ?? c.chain?.at(-1);
    if (at) defs.push({ k: c.id ?? `arm${i}`, label: c.label ?? `Arm ${i + 1}`, mult: 0.5, color: '#5ad1ff', effect: 'it limps: slower', at, r: 0.09 });
  });
  const group = new THREE.Group();
  group.name = 'creatureHitZones';
  const geo = new THREE.SphereGeometry(1, 18, 12);
  const balls = [];
  for (const d of defs) {
    const mat = new THREE.MeshBasicMaterial({ color: d.color, transparent: true, opacity: 0.32, depthTest: false, depthWrite: false });
    for (const a of Array.isArray(d.at) ? d.at : [d.at]) {
      const m = new THREE.Mesh(geo, mat);
      m.renderOrder = 10;
      m.scale.setScalar(d.r * shoulder);
      m.userData = { zone: d, i: 0, at: a };
      balls.push(m);
      group.add(m);
    }
  }
  const api = {
    group,
    zones: defs,
    update() {
      const p = new THREE.Vector3();
      for (const m of balls) {
        m.userData.at.getWorldPosition(p);
        m.position.copy(group.parent ? group.parent.worldToLocal(p.clone()) : p);
      }
    },
    pick(ray) {
      return ray.intersectObjects(balls, false)[0]?.object.userData.zone ?? null;
    },
    light(k) {
      for (const m of balls) m.material.opacity = k == null ? 0.32 : m.userData.zone.k === k ? 0.6 : 0.12;
    },
    dispose() {
      group.removeFromParent();
      geo.dispose();
      for (const m of new Set(balls.map((x) => x.material))) m.dispose();
    },
  };
  api.update();
  return api;
}
