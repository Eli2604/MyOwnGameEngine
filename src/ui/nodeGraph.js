/**
 * A small node graph (FEAT-152: the game rules' node editor, editor/logicPanel.js; meant to be reused by
 * the behaviour-tree editor): nodes with an input and an output port, wires between them, a palette to
 * add nodes, each node's fields edited in place. DOM and SVG only, no dependencies.
 *
 * The model (plain data, tested in node):
 *   G = { nodes: [{ id, kind, x, y, fields }], wires: [{ from, to }], moved?: true }
 *   kinds: { [kind]: { label, accepts: [kinds a wire may come from], outs: 1 (wires out, default 1),
 *            ins: 1 (wires in, default 1), fixed?: true (not deleted), colour? } }
 *   addNode(G, kinds, { kind, x?, y?, fields? }) → the node (placed right of the last one when no x)
 *   canConnect(G, kinds, from, to) → null, or why not (no such node, itself, not accepted, a loop)
 *   connect(G, kinds, from, to) → true | false   (a port already full: its old wire replaced)
 *   disconnect(G, from, to) · removeNode(G, kinds, id, { heal }) (heal: the wire through it kept,
 *   from its source to its target, when allowed) · moveNode(G, id, x, y) (G.moved set)
 *   chainFrom(G, id) → the ids from id along the wires out (the first wire of each) · looseOf(G, id)
 *
 * The widget:
 *   mountNodeGraph(root, { graph, kinds, palette: [{ label, title?, add(G) → node }], renderFields(node,
 *     changed) → element | null, onChange(G, why), readOnly }) → { el, graph, refresh(), select(id) }
 *   A click on a node's output port (right), then on another's input port (left): a wire. A click on
 *   a wire: it goes. ✕ on a node: it goes (its wire through it healed). A node's header dragged: it
 *   moves. why: 'add' | 'connect' | 'disconnect' | 'remove' | 'move' | 'fields'.
 */

const NODE_W = 172;
const GAP = 22;

/* ---------------- the model ---------------- */

export function nodeOf(G, id) {
  return G.nodes.find((n) => n.id === id) ?? null;
}

function newId(G) {
  const used = new Set(G.nodes.map((n) => n.id));
  for (let i = G.nodes.length + 1; ; i++) if (!used.has(`n${i}`)) return `n${i}`;
}

export function addNode(G, kinds, { kind, x, y, fields = {}, id } = {}) {
  if (!kinds?.[kind]) throw new Error(`No node kind "${kind}"`);
  const last = G.nodes.reduce((m, n) => (n.x > (m?.x ?? -Infinity) ? n : m), null);
  const node = { id: id && !nodeOf(G, id) ? id : newId(G), kind, x: x ?? (last ? last.x + NODE_W + GAP : 10), y: y ?? (last?.y ?? 10), fields };
  G.nodes.push(node);
  return node;
}

const outsOf = (G, id) => G.wires.filter((w) => w.from === id);
const insOf = (G, id) => G.wires.filter((w) => w.to === id);

/** Does a path of wires go from a to b? */
function reaches(G, a, b, seen = new Set()) {
  if (a === b) return true;
  if (seen.has(a)) return false;
  seen.add(a);
  return outsOf(G, a).some((w) => reaches(G, w.to, b, seen));
}

export function canConnect(G, kinds, from, to) {
  const A = nodeOf(G, from), B = nodeOf(G, to);
  if (!A || !B) return 'no such node';
  if (from === to) return 'a node cannot be wired to itself';
  const kb = kinds[B.kind] ?? {};
  if (!(kb.accepts ?? []).includes(A.kind)) return `${kinds[A.kind]?.label ?? A.kind} cannot lead to ${kb.label ?? B.kind}`;
  if (reaches(G, to, from)) return 'that would make a loop';
  return null;
}

export function connect(G, kinds, from, to) {
  if (canConnect(G, kinds, from, to)) return false;
  if (G.wires.some((w) => w.from === from && w.to === to)) return true;
  const A = nodeOf(G, from), B = nodeOf(G, to);
  const maxOut = kinds[A.kind]?.outs ?? 1, maxIn = kinds[B.kind]?.ins ?? 1;
  // (a full port: its oldest wire gives way)
  while (outsOf(G, from).length >= maxOut) G.wires.splice(G.wires.indexOf(outsOf(G, from)[0]), 1);
  while (insOf(G, to).length >= maxIn) G.wires.splice(G.wires.indexOf(insOf(G, to)[0]), 1);
  G.wires.push({ from, to });
  return true;
}

export function disconnect(G, from, to) {
  const n = G.wires.length;
  G.wires = G.wires.filter((w) => !(w.from === from && w.to === to));
  return G.wires.length < n;
}

export function removeNode(G, kinds, id, { heal = true } = {}) {
  const N = nodeOf(G, id);
  if (!N || kinds[N.kind]?.fixed) return false;
  const ins = insOf(G, id).map((w) => w.from), outs = outsOf(G, id).map((w) => w.to);
  G.nodes = G.nodes.filter((n) => n !== N);
  G.wires = G.wires.filter((w) => w.from !== id && w.to !== id);
  if (heal && ins.length === 1 && outs.length === 1) connect(G, kinds, ins[0], outs[0]);
  return true;
}

export function moveNode(G, id, x, y) {
  const N = nodeOf(G, id);
  if (!N) return false;
  N.x = Math.max(0, Math.round(x));
  N.y = Math.max(0, Math.round(y));
  G.moved = true;
  return true;
}

/** The ids along the wires out from id (the first wire of each node), id first. */
export function chainFrom(G, id) {
  const out = [];
  const seen = new Set();
  for (let cur = id; cur != null && !seen.has(cur) && nodeOf(G, cur); cur = outsOf(G, cur)[0]?.to) {
    seen.add(cur);
    out.push(cur);
  }
  return out;
}

/** The nodes not on the chain from id. */
export function looseOf(G, id) {
  const on = new Set(chainFrom(G, id));
  return G.nodes.filter((n) => !on.has(n.id));
}

/* ---------------- the widget ---------------- */

const SVG = 'http://www.w3.org/2000/svg';

export function mountNodeGraph(root, o = {}) {
  const kinds = o.kinds ?? {};
  const W = { el: root, graph: o.graph ?? { nodes: [], wires: [] }, pick: null, refresh, select: (id) => ((W.pick = id), refresh()) };
  const changed = (why) => {
    o.onChange?.(W.graph, why);
    refresh();
  };

  function refresh() {
    const G = W.graph;
    root.replaceChildren();
    root.classList?.add?.('nodeGraph');
    if (o.palette?.length && !o.readOnly) {
      const pal = document.createElement('div');
      pal.className = 'ngPalette';
      for (const p of o.palette) {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = `＋ ${p.label}`;
        b.title = p.title ?? `Add ${p.label}`;
        b.dataset.ngAdd = p.label;
        b.addEventListener('click', () => {
          const n = p.add(G);
          if (n) changed('add');
        });
        pal.append(b);
      }
      root.append(pal);
    }
    const canvas = document.createElement('div');
    canvas.className = 'ngCanvas';
    const maxX = G.nodes.reduce((m, n) => Math.max(m, n.x + NODE_W), 200);
    const maxY = G.nodes.reduce((m, n) => Math.max(m, n.y + 120), 120);
    canvas.style.width = `${maxX + 20}px`;
    canvas.style.height = `${maxY + 20}px`;
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('class', 'ngWires');
    svg.setAttribute('width', String(maxX + 20));
    svg.setAttribute('height', String(maxY + 20));
    canvas.append(svg);
    for (const w of G.wires) {
      const A = nodeOf(G, w.from), B = nodeOf(G, w.to);
      if (!A || !B) continue;
      const x1 = A.x + NODE_W, y1 = A.y + 14, x2 = B.x, y2 = B.y + 14, dx = Math.max(30, Math.abs(x2 - x1) / 2);
      const path = document.createElementNS(SVG, 'path');
      path.setAttribute('d', `M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`);
      path.setAttribute('class', 'ngWire');
      path.dataset.ngWire = `${w.from}>${w.to}`;
      if (!o.readOnly) path.addEventListener('click', () => disconnect(G, w.from, w.to) && changed('disconnect'));
      const t = document.createElementNS(SVG, 'title');
      t.textContent = 'Click: take this wire out';
      path.append(t);
      svg.append(path);
    }
    for (const N of G.nodes) canvas.append(nodeEl(N));
    root.append(canvas);
  }

  function nodeEl(N) {
    const G = W.graph, K = kinds[N.kind] ?? {};
    const d = document.createElement('div');
    d.className = `ngNode ngKind-${N.kind}${W.pick === N.id ? ' ngPicked' : ''}`;
    d.dataset.ngNode = N.id;
    d.style.left = `${N.x}px`;
    d.style.top = `${N.y}px`;
    d.style.width = `${NODE_W}px`;
    if (K.colour) d.style.borderColor = K.colour;
    const head = document.createElement('div');
    head.className = 'ngHead';
    const title = document.createElement('span');
    title.textContent = K.label ?? N.kind;
    head.append(title);
    if (!o.readOnly) {
      // (dragged by its header)
      head.addEventListener('pointerdown', (e) => {
        if (e.target !== head && e.target !== title) return;
        const x0 = e.clientX, y0 = e.clientY, nx = N.x, ny = N.y;
        let moved = false;
        const mv = (m) => {
          moved = true;
          d.style.left = `${Math.max(0, nx + m.clientX - x0)}px`;
          d.style.top = `${Math.max(0, ny + m.clientY - y0)}px`;
        };
        const up = (m) => {
          globalThis.removeEventListener?.('pointermove', mv);
          globalThis.removeEventListener?.('pointerup', up);
          if (moved) moveNode(G, N.id, nx + m.clientX - x0, ny + m.clientY - y0) && changed('move');
        };
        globalThis.addEventListener?.('pointermove', mv);
        globalThis.addEventListener?.('pointerup', up);
      });
      if (!K.fixed) {
        const x = document.createElement('button');
        x.type = 'button';
        x.className = 'ngDel';
        x.textContent = '✕';
        x.title = 'Delete this node (the wire through it kept)';
        x.dataset.ngDel = N.id;
        x.addEventListener('click', () => removeNode(G, kinds, N.id) && ((W.pick = W.pick === N.id ? null : W.pick), changed('remove')));
        head.append(x);
      }
      // (the ports: out on the right, in on the left; a click on out, then on another's in: a wire)
      if ((K.accepts ?? []).length) {
        const pin = document.createElement('button');
        pin.type = 'button';
        pin.className = 'ngPort ngIn';
        pin.dataset.ngIn = N.id;
        pin.title = 'In: click here after a node’s out port to wire them';
        pin.addEventListener('click', () => {
          if (W.pick && W.pick !== N.id) {
            const why = canConnect(G, kinds, W.pick, N.id);
            if (why) return o.onRefuse?.(why);
            connect(G, kinds, W.pick, N.id);
            W.pick = null;
            changed('connect');
          }
        });
        d.append(pin);
      }
      if ((K.outs ?? 1) > 0) {
        const pout = document.createElement('button');
        pout.type = 'button';
        pout.className = 'ngPort ngOut';
        pout.dataset.ngOut = N.id;
        pout.title = 'Out: click, then click another node’s in port';
        pout.addEventListener('click', () => ((W.pick = W.pick === N.id ? null : N.id), refresh()));
        d.append(pout);
      }
    }
    d.append(head);
    const f = o.renderFields?.(N, () => o.onChange?.(G, 'fields'));
    if (f) d.append(f);
    return d;
  }

  refresh();
  return W;
}

export { NODE_W };
