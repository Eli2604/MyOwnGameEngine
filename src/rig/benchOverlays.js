/**
 * The Rig workbench's View › Forces and View › LOD (FEAT-202, PLAN3 HA), drawn by rig/rigBench.js on whatever is on
 * the stage, while any clip plays or the simulation runs:
 *
 *  - **Forces**: each force on it where it acts, an arrow along it as long as the log of its force, coloured by its
 *    pressure (the force over its contact's area: green a kPa, yellow a MPa, red 30 MPa and over, as Hit it › Forces),
 *    and a label with its magnitude and pressure (`620 N · 28 kPa`). What they are comes from the target
 *    (operator/figureDetail.js forcesNow for the human: his clip's force tracks, the ground under each foot, what each
 *    hand carries, fig.loads; anything else: its weight at its centre), and Hit it › Forces' own arrows get labels too.
 *  - **LOD**: each bone, digit joint, chain and muscle of its rig file (rig/rigDetail.js) coloured by its `lod` (the
 *    furthest rung it runs at), dimmed where the rung he is at now does not run it; a legend with the rung now (by the
 *    camera's distance, or forced to preview one) and what runs there.
 *
 * Its labels are sprites of a canvas each, drawn again only when their text changes. No lit material.
 */
import * as THREE from 'three';
import { LOD_RUNGS, detailAt, normalizeDetail, lodOn, rungIndex } from './rigDetail.js';

export const LOD_COLOURS = ['#ff5a5a', '#ffb347', '#5ec8ff', '#9cff7a'];
const kN = (F) => (Math.abs(F) >= 1000 ? `${(F / 1000).toFixed(F >= 1e4 ? 0 : 1)} kN` : `${F.toFixed(0)} N`);
const kPa = (p) => (p >= 1e6 ? `${(p / 1e6).toFixed(p >= 1e7 ? 0 : 1)} MPa` : p >= 1000 ? `${(p / 1000).toFixed(0)} kPa` : `${p.toFixed(0)} Pa`);
/** A force's label: its magnitude and the pressure on its contact. */
export const forceLabel = (a) => `${kN(a.F)}${a.pressure > 0 && Number.isFinite(a.pressure) ? ` · ${kPa(a.pressure)}` : ''}`;
/** The pressure's colour (Hit it › Forces' scale). */
export function pressureColour(p, col = new THREE.Color()) {
  const u = Math.min(1, Math.max(0, Math.log10(Math.max(1, p || 1)) - 3) / 4.5);
  return col.setHSL(0.33 * (1 - u), 0.9, 0.55);
}

/** A text sprite (its canvas drawn again when its text changes). */
export function labelSprite(name = 'rigBench.label') {
  const c = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  if (c) (c.width = 256), (c.height = 48);
  const tex = c ? new THREE.CanvasTexture(c) : null;
  if (tex) tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.name = name;
  s.renderOrder = 40;
  s.scale.set(0.32, 0.06, 1);
  s.userData = { canvas: c, text: null };
  s.setText = (t, colour = '#ffffff') => {
    if (s.userData.text === t + colour) return;
    s.userData.text = t + colour;
    const g = c?.getContext('2d');
    if (!g) return;
    g.clearRect(0, 0, 256, 48);
    g.font = 'bold 26px system-ui, sans-serif';
    const w = Math.min(252, g.measureText(t).width + 14);
    g.fillStyle = 'rgba(10,12,16,0.72)';
    g.fillRect(0, 4, w, 40);
    g.fillStyle = colour;
    g.fillText(t, 7, 33);
    tex.needsUpdate = true;
    s.scale.set(0.32 * (w / 256) * 1.0, 0.06, 1);
    s.center.set(0, 0.5);
  };
  return s;
}

/** View › Forces: the arrows and their labels. */
export class ViewForces {
  constructor(parent) {
    this.group = new THREE.Group();
    this.group.name = 'rigBench.viewForces';
    this.group.renderOrder = 22;
    parent.add(this.group);
    this.arrows = [];
    this.labels = [];
    this.n = 0;
  }
  /** arrows: [{ at: Vector3 (world), dir: Vector3 (world, unit), F (N), pressure (Pa), label }]. */
  draw(list, scale = 1) {
    const col = new THREE.Color();
    list.forEach((a, i) => {
      let A = this.arrows[i], L = this.labels[i];
      if (!A) {
        A = new THREE.ArrowHelper(new THREE.Vector3(0, 0, 1), new THREE.Vector3(), 0.5, 0x66ff66, 0.12, 0.07);
        A.name = 'rigBench.viewForceArrow';
        A.line.material.depthTest = A.cone.material.depthTest = false;
        A.renderOrder = 22;
        this.group.add(A);
        this.arrows.push(A);
        L = labelSprite('rigBench.viewForceLabel');
        this.group.add(L);
        this.labels.push(L);
      }
      const len = (0.22 + 0.2 * Math.log10(1 + Math.abs(a.F) / 20)) * scale;
      pressureColour(a.pressure, col);
      // (the arrow ends where it acts: a push or the ground's answer from below, a load hanging from the hand)
      const d = a.dir;
      A.position.copy(a.at).addScaledVector(d, a.kind === 'load' ? 0 : -len);
      A.setDirection(d);
      A.setLength(len, Math.min(0.12, len * 0.3), Math.min(0.07, len * 0.18));
      A.setColor(col);
      A.visible = true;
      L.position.copy(A.position).add(new THREE.Vector3(0.02, 0.02, 0));
      L.setText(`${a.label ? `${a.label}: ` : ''}${forceLabel(a)}`, `#${col.getHexString()}`);
      L.visible = true;
    });
    for (let i = list.length; i < this.arrows.length; i++) this.arrows[i].visible = this.labels[i].visible = false;
    this.n = list.length;
    this.group.visible = true;
  }
  hide() {
    this.group.visible = false;
    this.n = 0;
  }
  dispose() {
    this.group.parent?.remove(this.group);
    this.group.traverse((o) => {
      o.geometry?.dispose?.();
      o.material?.map?.dispose?.();
      o.material?.dispose?.();
    });
  }
}

/** The rung a figure is at by the camera's distance (render/people.js peopleTier's reaches; a long lens nearer). */
export function rungByDistance(d, T) {
  if (d < T.close) return 0;
  if (d < T.detail) return 1;
  if (d < T.far) return 2;
  return 3;
}

/**
 * View › LOD: the rig's bones, digit joints, chains and muscles coloured by their lod. Its input (the target's):
 * { rig (its tables: rig/rigDetail.js), boneAt(name) → Vector3 | null (the world), rung (the rung now), forced, d (m) }.
 */
export class ViewLod {
  constructor(parent) {
    this.group = new THREE.Group();
    this.group.name = 'rigBench.lod';
    this.group.renderOrder = 23;
    parent.add(this.group);
    const pts = (size) => new THREE.PointsMaterial({ size, sizeAttenuation: false, vertexColors: true, depthTest: false, transparent: true });
    this.joints = new THREE.Points(new THREE.BufferGeometry(), pts(8));
    this.muscles = new THREE.Points(new THREE.BufferGeometry(), pts(15));
    this.lines = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true }));
    for (const o of [this.joints, this.muscles, this.lines]) {
      o.frustumCulled = false;
      o.renderOrder = 23;
      this.group.add(o);
    }
    this.joints.name = 'rigBench.lodJoints';
    this.muscles.name = 'rigBench.lodMuscles';
    this.lines.name = 'rigBench.lodChains';
    this.tag = labelSprite('rigBench.lodRung');
    this.group.add(this.tag);
    this.legend = null;
    this.stats = null;
  }
  /** Draw it: what is on at this rung bright, the rest dimmed. → what it drew. */
  draw({ rig, boneAt, parentOf, rung, forced = false, d = null, head = null, caps = {} }) {
    const D = rig?.__norm ?? normalizeDetail(rig ?? {});
    const col = (lod, on) => {
      const c = new THREE.Color(LOD_COLOURS[rungIndex(lod)]);
      return on ? c : c.multiplyScalar(0.28);
    };
    const J = [], JC = [], L = [], LC = [], M = [], MC = [];
    const push = (A, C, p, c) => (A.push(p.x, p.y, p.z), C.push(c.r, c.g, c.b));
    // its bones (its own skeleton's, by the file's bones table; one it does not name runs at every rung)
    const seen = new Set();
    for (const [n, b] of Object.entries(D.bones)) {
      const p = boneAt(n);
      if (!p) continue;
      seen.add(n);
      const c = col(b.lod, lodOn(b.lod, rung));
      push(J, JC, p, c);
      const par = parentOf?.(n);
      const q = par ? boneAt(par) : null;
      if (q) (push(L, LC, q, c), push(L, LC, p, c));
    }
    // its digits: each joint, the chain through them to the tip
    let nd = 0;
    for (const [id, dg] of Object.entries(D.digits)) {
      const on = lodOn(dg.lod, rung, caps.digits);
      const c = col(dg.lod, on);
      let prev = boneAt(dg.parent);
      for (const j of dg.joints) {
        const p = boneAt(j.name, { digit: id, joint: j });
        if (!p) continue;
        push(J, JC, p, c);
        if (prev) (push(L, LC, prev, c), push(L, LC, p, c));
        prev = p;
        nd++;
      }
    }
    // its muscles: at their belly (between the joint they work and the one above it), larger
    for (const [id, m] of Object.entries(D.muscles)) {
      const a = boneAt(m.joint), b = parentOf?.(m.joint) ? boneAt(parentOf(m.joint)) : null;
      if (!a) continue;
      const p = b ? a.clone().lerp(b, 0.5) : a;
      push(M, MC, p, col(m.lod, lodOn(m.lod, rung, caps.muscles)));
      void id;
    }
    const set = (o, P, C) => {
      o.geometry.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      o.geometry.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
      o.geometry.computeBoundingSphere();
    };
    set(this.joints, J, JC);
    set(this.lines, L, LC);
    set(this.muscles, M, MC);
    const at = detailAt(rig ?? {}, rung, caps);
    this.stats = { rung, name: LOD_RUNGS[rung], forced, d, joints: J.length / 3, digitJoints: nd, chains: L.length / 6, muscles: M.length / 3, on: at };
    if (head) {
      this.tag.position.copy(head).add(new THREE.Vector3(0.12, 0.18, 0));
      this.tag.setText(`${forced ? 'forced' : 'now'}: ${LOD_RUNGS[rung]}${d != null ? ` (${d.toFixed(1)} m)` : ''}`, LOD_COLOURS[rung]);
      this.tag.visible = true;
    } else this.tag.visible = false;
    this.group.visible = true;
    this.showLegend(at, forced, d);
    return this.stats;
  }
  /** The legend (a corner of the page): the colours, the rung now, what runs there. */
  showLegend(at, forced, d) {
    if (typeof document === 'undefined') return;
    if (!this.legend) {
      const el = (this.legend = document.createElement('div'));
      el.id = 'rigLodLegend';
      el.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:30;background:rgba(10,12,16,.82);color:#ddd;font:12px system-ui,sans-serif;padding:8px 10px;border-radius:6px;pointer-events:none;line-height:1.5';
      document.body.append(el);
    }
    const sw = (k) => `<span style="display:inline-block;width:10px;height:10px;background:${LOD_COLOURS[k]};margin:0 5px 0 0;border-radius:2px"></span>`;
    this.legend.innerHTML = `<b>LOD</b> (an item's lod: the furthest rung it runs at)<br>${LOD_RUNGS.map((n, k) => `${sw(k)}${n}${k === at.rung ? ' ◀' : ''}`).join('&nbsp; ')}<br>`
      + `${forced ? 'Forced' : 'Now'}: <b style="color:${LOD_COLOURS[at.rung]}">${at.name}</b>${d != null ? ` at ${d.toFixed(1)} m` : ''} · dim: not run here<br>`
      + `runs: ${at.bones} bones, ${at.joints} digit joints, ${at.chains} hands posed whole, ${at.muscles} muscles`;
    this.legend.style.display = '';
  }
  hide() {
    this.group.visible = false;
    if (this.legend) this.legend.style.display = 'none';
  }
  dispose() {
    this.group.parent?.remove(this.group);
    this.legend?.remove();
    this.group.traverse((o) => {
      o.geometry?.dispose?.();
      o.material?.map?.dispose?.();
      o.material?.dispose?.();
    });
  }
}
