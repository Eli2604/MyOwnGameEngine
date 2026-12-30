import * as THREE from 'three';
import { CablePicker, pickKeyAction } from '../models/cablePick.js';
import { LINE_RULES as RULES, OBJ_LINE_KINDS, newObjectLine, pieceOfRegion, pieceBox, sailOnBox, freshId, linePoints, objectFrameOf, linesSummary, normalizeObjectLines, normalizeObjectSails, SAIL_CORNERS } from '../models/objectLines.js';
import { piecesOf } from './pieces.js';
import { meshBounds } from './design.js';

/**
 * The Objects editor's 🔌 Lines tool (WP-OBJCABLE, FEAT-450): the scene's 🔌 Cable tool (editor/cableTool.js) for
 * an object's own parts, the picking shared with it (models/cablePick.js). In Physics › 🔌 Lines and sails:
 *
 *   Tie a line    click a part of the object, then another: a line between them, each end on the part's surface
 *                 where it was clicked; more clicks add nodes (each tied where it is); Enter or a double click
 *                 finishes, Backspace removes the last node, Esc cancels. A click by a sail's foot corner ties to
 *                 its clew (the sail's sheet). Its kind (rope, stay, shroud, sheet, chain, wire), its slack and
 *                 diameter are the tool's settings; a line's kind changed or the line removed in the list.
 *   Hang a sail   click a part (a yard): a cloth sail laced along its longest level side, its foot the drop below;
 *                 its clews then tied down with sheets (Tie a line from its foot corner).
 *
 * Kept on the object's entry (`lines`, `sails`: models/objectLines.js, in the object's frame, by part id and point);
 * placed in a scene each copy has them, on the line solver in Play (models/imported.js).
 *
 *   const T = objectCables({ holder, doc: () => D, save: (patch) => saveMeta(patch), say });
 *   T.section()   the panel's rows        T.wants()      a click on the object is the tool's
 *   T.click(h, e) the stage's hit ({ p, region }: the mesh's frame)   T.hover(h)   the preview
 *   T.key(e)      Enter, Backspace, Esc    T.sync()       the object's lines and sails drawn again
 */
const TR = RULES.tool;
const hex = (c) => new THREE.Color(c).getHex();
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};
function row(label, input) {
  const r = el('label', 'gf');
  r.append(el('span', null, label), input);
  return r;
}
function sel(opts, value, onChange, id) {
  const s = el('select');
  if (id) s.dataset.id = id;
  for (const [v, l] of opts) s.add(new Option(l, v, false, v === value));
  s.addEventListener('change', () => onChange(s.value));
  return s;
}
function numIn(value, min, max, step, onChange, id) {
  const n = el('input');
  n.type = 'number';
  Object.assign(n, { min, max, step, value });
  if (id) n.dataset.id = id;
  n.addEventListener('change', () => onChange(Math.max(min, Math.min(max, +n.value || 0))));
  return n;
}
function button(text, fn, title, id, cls = '') {
  const b = el('button', cls, text);
  b.type = 'button';
  b.title = title;
  if (id) b.dataset.id = id;
  b.addEventListener('click', fn);
  return b;
}

export function objectCables(ctx) {
  const S = { on: false, mode: 'line', kind: TR.kind, slack: TR.slack, diameter: TR.diameter, drop: TR.sailDrop, picked: null };
  const picker = new CablePicker({ pointOf: (n) => n.at });
  const say = (t) => ctx.say?.(t);
  const group = new THREE.Group();
  group.name = 'objectLines';
  group.renderOrder = 8;
  ctx.holder?.add(group);
  const hoverGroup = new THREE.Group();
  hoverGroup.renderOrder = 9;
  ctx.holder?.add(hoverGroup);
  let hoverAt = null, rowsEl = null;

  const D = () => ctx.doc?.() ?? null;
  const entry = () => D()?.entry ?? null;
  const lines = () => normalizeObjectLines(entry()?.lines) ?? [];
  const sails = () => normalizeObjectSails(entry()?.sails) ?? [];
  /** The object's frame against its editor mesh (models/objectLines.js objectFrameOf). */
  const frame = () => {
    const m = D()?.mesh;
    return objectFrameOf(m ? meshBounds(m) : null, entry()?.transform ?? {});
  };
  /** The size the markers are drawn at: a share of the object's size. */
  const markSize = () => {
    const m = D()?.mesh;
    const B = m ? meshBounds(m) : null;
    return Math.max(0.005, (B ? Math.hypot(...B.size) : 1) * (TR.nodeShare ?? 0.006));
  };

  function clear(g) {
    for (const c of [...g.children]) {
      g.remove(c);
      c.geometry?.dispose?.();
      c.material?.dispose?.();
    }
  }
  function polyline(pts, colour, opacity = 1) {
    const geo = new THREE.BufferGeometry().setFromPoints(pts.map((p) => new THREE.Vector3(...p)));
    const L = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: hex(colour), depthTest: false, transparent: true, opacity }));
    L.renderOrder = 9;
    return L;
  }
  function marker(p, colour, size) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(size, 10, 8), new THREE.MeshBasicMaterial({ color: hex(colour), depthTest: false, transparent: true, opacity: 0.95 }));
    m.position.set(...p);
    m.renderOrder = 10;
    return m;
  }

  /** The object's lines and sails drawn over it (its mesh's frame), the line being picked over them. */
  function sync() {
    clear(group);
    const E = entry();
    if (!E) return;
    const F = frame();
    const SL = sails();
    for (const Sl of SL) {
      const C = Object.fromEntries(SAIL_CORNERS.map((c) => [c, F.toMesh(Sl.corners[c])]));
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute([...C.headL, ...C.headR, ...C.footR, ...C.headL, ...C.footR, ...C.footL], 3));
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: hex(RULES.sail.colour), side: THREE.DoubleSide, transparent: true, opacity: RULES.sail.opacity, roughness: 0.9 }));
      m.userData.sail = Sl.id;
      group.add(m);
    }
    for (const L of lines()) {
      const pts = linePoints(L, SL).map(F.toMesh);
      group.add(polyline(pts, L.id === S.picked ? TR.pickedColour : RULES.kinds[L.kind]?.colour ?? '#c9a66b', 0.95));
    }
    if (S.on && picker.nodes.length) {
      const pts = picker.points.map(F.toMesh);
      if (pts.length >= 2) group.add(polyline(pts, TR.pathColour));
      const sz = markSize();
      for (const p of pts) group.add(marker(p, TR.nodeColour, sz));
    }
  }
  function drawHover() {
    clear(hoverGroup);
    if (!S.on || !hoverAt) return;
    hoverGroup.add(marker(hoverAt, TR.hoverColour, markSize() * 0.8));
    const last = picker.nodes[picker.nodes.length - 1];
    if (last && S.mode === 'line') hoverGroup.add(polyline([frame().toMesh(last.at), hoverAt], TR.pathColour, 0.6));
  }

  /** The node a hit makes: on a sail's foot corner (its clew: its sheet) when near one, else on the part hit. */
  function nodeOf(h) {
    const F = frame();
    const at = F.toObject(h.p);
    const near = markSize() * 4 * F.s;
    for (const Sl of sails())
      for (const c of ['footL', 'footR']) {
        const q = Sl.corners[c];
        if (Math.hypot(q[0] - at[0], q[1] - at[1], q[2] - at[2]) <= near) return { sail: Sl.id, corner: c, at: q.slice() };
      }
    const pieces = piecesOf(entry(), D()?.mesh);
    return { part: pieceOfRegion(pieces, h.region ?? 0), at };
  }

  async function save(patch, text) {
    await ctx.save?.(patch);
    sync();
    rows();
    if (text) say(text);
  }

  function hint() {
    if (!S.on) return;
    const n = picker.summary();
    say(S.mode === 'sail' ? '⛵ Hang a sail: click a part of the object (a yard) to lace a sail along it.' : `🔌 Lines [${S.kind}]: click a part, then another (${n}) · Enter or a double click: finish · Backspace: the last node · Esc: cancel`);
  }

  function arm(on) {
    S.on = !!on;
    picker.reset();
    hoverAt = null;
    drawHover();
    sync();
    rows();
    if (S.on) ctx.onArm?.(true), hint();
    else say('🔌 Lines off.');
  }

  function cancel() {
    picker.reset();
    sync();
    drawHover();
    rows();
  }

  async function finish() {
    if (!picker.canFinish) {
      say('A line needs two nodes at least: click a part, then another.');
      return null;
    }
    const L = newObjectLine(picker.nodes.map((n) => ({ ...n, at: n.at.slice() })), { kind: S.kind, slack: S.slack >= 0 ? S.slack : null, diameter: S.diameter }, lines());
    picker.reset();
    if (!L) return null;
    S.picked = L.id;
    await save({ lines: [...lines(), L] }, `🔌 ${L.name} tied: ${L.nodes.length} nodes (${L.nodes.map((n) => n.sail ? `${n.sail} ${n.corner}` : n.part ?? '?').join(' → ')}). Placed in a scene, it is on the rope solver in Play.`);
    return L;
  }

  async function hangSail(h) {
    const m = D()?.mesh;
    const pieces = piecesOf(entry(), m);
    const id = pieceOfRegion(pieces, h.region ?? 0);
    const P = pieces.find((p) => p.id === id);
    const B = pieceBox(m, P);
    if (!B) return void say('Hang a sail: that part has no faces to hang it from.');
    const F = frame();
    const a = F.toObject(B.min), b = F.toObject(B.max);
    const box = { min: [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2])], max: [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.max(a[2], b[2])] };
    const all = sails();
    const Sl = sailOnBox(box, { drop: S.drop, floor: 0, id: freshId('sail', all.map((s) => s.id)), name: `Sail on ${P.name}`, part: id });
    if (!Sl) return void say('Hang a sail: no room under that part.');
    await save({ sails: [...all, Sl] }, `⛵ ${Sl.name}: laced along it, its foot ${S.drop} m below. Tie its clews down: 🔌 Tie a line from a foot corner.`);
    return Sl;
  }

  /** The stage's click on the object (h: { p, region }, its mesh's frame). → whether it was the tool's. */
  function click(h, e = {}) {
    if (!S.on) return false;
    if (S.mode === 'line' && picker.doubleClick(e)) {
      if (picker.canFinish) finish();
      return true;
    }
    if (!h) return true;
    if (S.mode === 'sail') return void hangSail(h), true;
    picker.add(nodeOf(h));
    sync();
    drawHover();
    hint();
    rows();
    return true;
  }

  function key(e) {
    if (!S.on) return false;
    const act = pickKeyAction(e);
    if (act === 'cancel') return picker.nodes.length ? cancel() : arm(false), true;
    if (act === 'finish') return void finish(), true;
    if (act === 'removeLast') return picker.removeLast(), sync(), drawHover(), hint(), rows(), true;
    return false;
  }

  /** A ray (a THREE.Raycaster's) on the drawn sails (a click by a sail's clew off the mesh): { p (the mesh's frame), sail } or null. */
  function pickRay(ray) {
    const hits = ray.intersectObjects(group.children.filter((c) => c.userData.sail), false);
    if (!hits.length) return null;
    const p = ctx.holder.worldToLocal(hits[0].point.clone());
    return { p: [p.x, p.y, p.z], region: null, sail: hits[0].object.userData.sail };
  }

  function hover(h) {
    hoverAt = S.on && h ? h.p.slice() : null;
    drawHover();
  }

  /** The panel's rows (Physics › 🔌 Lines and sails). */
  function section() {
    const box = el('div', 'obj-lines');
    rowsEl = box;
    rows();
    return box;
  }
  function rows() {
    const box = rowsEl;
    if (!box) return;
    box.replaceChildren();
    const E = entry();
    if (!E) return void box.append(el('p', 'hint', 'Open an object first.'));
    box.append(button(S.on ? '🔌 Lines: on (click parts to tie a line)' : '🔌 Lines: click to tie parts together', () => arm(!S.on), 'Tie lines between the parts of the object (a rope, a stay, a shroud, a sheet, a chain, a wire), or hang a sail on a part', 'objLinesOn', `toggle${S.on ? ' on' : ''}`));
    box.append(row('Click to', sel([['line', '🔌 Tie a line (part to part)'], ['sail', '⛵ Hang a sail on a part (a yard)']], S.mode, (v) => ((S.mode = v), picker.reset(), sync(), hint(), rows()), 'objLinesMode')));
    if (S.mode === 'line') {
      box.append(row('Kind', sel(OBJ_LINE_KINDS.map((k) => [k, RULES.kinds[k].label]), S.kind, (v) => ((S.kind = v), hint()), 'objLineKind')));
      box.append(row('Slack (share of its length; −1: its kind’s)', numIn(S.slack, -1, 1, 0.01, (v) => (S.slack = v), 'objLineSlack')));
      box.append(row('Diameter (m; 0: its kind’s)', numIn(S.diameter, 0, 0.5, 0.001, (v) => (S.diameter = v), 'objLineDiameter')));
      if (S.on) {
        box.append(el('p', 'hint', `Picking: ${picker.summary()}`));
        const r = el('div', 'row');
        r.append(button('✔ Finish (Enter)', () => finish(), 'Tie the line through the nodes picked', 'objLineFinish'), button('⌫ Last node', () => key({ code: 'Backspace' }), 'Remove the last node', 'objLineBack'), button('✕ Cancel', () => cancel(), 'Drop the nodes picked', 'objLineCancel'));
        box.append(r);
      }
    } else box.append(row('Drop (m: its foot below the part)', numIn(S.drop, 0.1, 100, 0.1, (v) => (S.drop = v), 'objSailDrop')));
    box.append(el('p', 'hint', `This object: ${linesSummary(E)}. Placed in a scene, every copy has them: on the rope and cloth solver in Play, each end tied to its part.`));
    for (const L of lines()) {
      const r = el('div', 'row');
      r.dataset.line = L.id;
      r.append(
        button(`${L.id === S.picked ? '▸ ' : ''}${L.name}`, () => ((S.picked = S.picked === L.id ? null : L.id), sync(), rows()), `${L.nodes.length} nodes: ${L.nodes.map((n) => n.sail ? `${n.sail} ${n.corner}` : n.part ?? '?').join(' → ')}`, null, 'fname'),
        sel(OBJ_LINE_KINDS.map((k) => [k, k]), L.kind, (v) => save({ lines: lines().map((q) => (q.id === L.id ? { ...q, kind: v } : q)) }, `${L.name}: a ${v} now.`)),
        button('✕', () => save({ lines: lines().filter((q) => q.id !== L.id) }, `${L.name} removed.`), 'Remove this line', null),
      );
      box.append(r);
    }
    for (const Sl of sails()) {
      const r = el('div', 'row');
      r.dataset.sail = Sl.id;
      r.append(el('span', null, `⛵ ${Sl.name}${Sl.replaces?.length ? ` (for ${Sl.replaces.join(', ')})` : ''}`), button('✕', () => save({ sails: sails().filter((q) => q.id !== Sl.id), lines: lines().filter((q) => !q.nodes.some((n) => n.sail === Sl.id)) }, `${Sl.name} and its sheets removed.`), 'Remove this sail (and its sheets)', null));
      box.append(r);
    }
  }

  return {
    section,
    rows,
    sync,
    click,
    key,
    hover,
    arm,
    finish,
    cancel,
    hangSail,
    nodeOf,
    pickRay,
    wants: () => S.on,
    state: () => ({ ...S, nodes: picker.nodes.map((n) => ({ ...n })) }),
    set: (o = {}) => (Object.assign(S, o), rows(), hint()),
    picker,
    group,
  };
}
