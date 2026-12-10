/**
 * The assistant's preview in the view (editor/assistantApi.js): a ghost of what a change would do,
 * drawn over the world until it is applied or discarded. ghost: { box: [cx, cy, cz, sx, sy, sz],
 * turn (°) } (an object placed, moved, changed; red: deleted) or { rings: [[x, z, r]] } (a brush,
 * a forest), colour (hex) optional. World metres (the view's root frame).
 */
import * as THREE from 'three';
import { alwaysDrawn } from '../render/culling.js';

const CYAN = 0x38e1ff;

/** Draw a ghost into root (reusing group: the last one's), → the group. ground(x, z): the ground's top (m). */
export function drawGhost(root, g, group = null, ground = () => 0) {
  if (!group) {
    group = new THREE.Group();
    group.name = 'assistantGhost';
    group.renderOrder = 9;
    root.add(group);
  }
  for (const c of [...group.children]) {
    group.remove(c);
    c.geometry?.dispose();
    c.material?.dispose();
  }
  group.visible = !!g;
  if (!g) return group;
  const colour = g.colour ?? CYAN;
  const mat = () => new THREE.LineBasicMaterial({ color: colour, depthTest: false, transparent: true, opacity: 0.95 });
  if (g.box) {
    const [cx, cy, cz, sx, sy, sz] = g.box;
    const box = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(sx, sy, sz)), mat());
    box.position.set(cx, cy, cz);
    box.rotation.y = ((g.turn ?? 0) * Math.PI) / 180;
    const fill = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.16, depthWrite: false }));
    fill.position.copy(box.position);
    fill.rotation.copy(box.rotation);
    group.add(box, fill);
  }
  for (const [x, z, r] of g.rings ?? []) {
    const pts = [];
    for (let i = 0; i <= 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      pts.push(new THREE.Vector3(px, ground(px, pz) + 0.15, pz));
    }
    group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat()));
  }
  for (const c of group.children) {
    c.renderOrder = 9;
    alwaysDrawn(c, "the assistant's preview ghost: a few lines, only while a change is previewed");
  }
  return group;
}
