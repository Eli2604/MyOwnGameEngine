/**
 * The Story board's actions as plain functions on a story (PLAN3 FY; story/storyPage.js puts them in
 * its context menus and keys; the tests run them without a page):
 *
 *   storyHistory(S)                  undo / redo: snap() before each action (one step per action)
 *   connectNodes(S, from, to)        a choice (from a talk node: on its conversation's end)
 *   copyNodes(S, ids) → clip         the nodes and the choices between them
 *   pasteNodes(S, clip, at)          new copies, the clip's corner at at { x, y } (or 30 px on) → their ids
 *   duplicateNodes(S, ids)           copy and paste, 30 px on → the new ids
 *   deleteSelection(S, { nodes, edge }) → how many went (the start stays)
 *   reverseEdge(S, id) · setStart(S, id) (the Start leads there at once)
 */
import { addNode, addEdge, removeNode, removeEdge, nodeOf } from './story.js';

const clone = (x) => JSON.parse(JSON.stringify(x));

/** Undo and redo for one story: snapshots of its nodes, choices, conversations and name. */
export function storyHistory(S, max = 100) {
  const U = [], R = [];
  const state = () => JSON.stringify({ name: S.name, nodes: S.nodes, edges: S.edges, conversations: S.conversations ?? [] });
  const put = (t) => {
    const o = JSON.parse(t);
    S.name = o.name;
    S.nodes = o.nodes;
    S.edges = o.edges;
    S.conversations = o.conversations;
  };
  return {
    /** Before an action: the story as it was (one step). */
    snap() {
      const t = state();
      if (U.at(-1) === t) return;
      U.push(t);
      if (U.length > max) U.shift();
      R.length = 0;
    },
    /** The last snap taken back (an action that changed nothing). */
    drop() {
      if (U.at(-1) === state()) U.pop();
    },
    undo() {
      if (!U.length) return false;
      R.push(state());
      put(U.pop());
      return true;
    },
    redo() {
      if (!R.length) return false;
      U.push(state());
      put(R.pop());
      return true;
    },
    get canUndo() {
      return U.length > 0;
    },
    get canRedo() {
      return R.length > 0;
    },
  };
}

/** A choice from one node to another (from a talk node: when its conversation ends; else an enemy down). → the edge, or null (the same node, or none). */
export function connectNodes(S, from, to) {
  if (!from || !to || from === to || !nodeOf(S, from) || !nodeOf(S, to)) return null;
  const f = nodeOf(S, from);
  return addEdge(S, from, to, { label: '', when: f.kind === 'talk' && f.conversation ? { talked: f.conversation } : { event: 'enemyDown', count: 1 } });
}

/** The nodes (not the start) and the choices between them. */
export function copyNodes(S, ids) {
  const set = new Set(ids);
  const nodes = S.nodes.filter((n) => set.has(n.id) && n.kind !== 'start').map(clone);
  const kept = new Set(nodes.map((n) => n.id));
  return { nodes, edges: S.edges.filter((e) => kept.has(e.from) && kept.has(e.to)).map(clone) };
}

/** The clip's nodes as new ones: its top-left corner at at { x, y }, else 30 px on from where they were. → the new ids. */
export function pasteNodes(S, clip, at = null) {
  if (!clip?.nodes?.length) return [];
  const x0 = Math.min(...clip.nodes.map((n) => n.x)), y0 = Math.min(...clip.nodes.map((n) => n.y));
  const dx = at ? at.x - x0 : 30, dy = at ? at.y - y0 : 30;
  const map = new Map();
  for (const n of clip.nodes) {
    const { id, ...rest } = clone(n);
    const m = addNode(S, { ...rest, x: Math.round(n.x + dx), y: Math.round(n.y + dy) });
    Object.assign(m, { ...rest, x: m.x, y: m.y });
    map.set(id, m.id);
  }
  for (const e of clip.edges ?? []) {
    const { id, from, to, ...rest } = clone(e);
    if (map.has(from) && map.has(to)) addEdge(S, map.get(from), map.get(to), rest);
  }
  return [...map.values()];
}

export const duplicateNodes = (S, ids) => pasteNodes(S, copyNodes(S, ids));

/** The nodes (the start stays) and a choice taken out. → how many. */
export function deleteSelection(S, { nodes = [], edge = null } = {}) {
  let n = 0;
  for (const id of nodes) {
    const q = nodeOf(S, id);
    if (q && q.kind !== 'start') (removeNode(S, id), n++);
  }
  if (edge && S.edges.some((e) => e.id === edge)) (removeEdge(S, edge), n++);
  return n;
}

/** A choice turned round (from its end to its start). */
export function reverseEdge(S, id) {
  const e = S.edges.find((q) => q.id === id);
  if (!e) return false;
  [e.from, e.to] = [e.to, e.from];
  return true;
}

/** The story begins at node id: the Start's choices replaced by one, at once, to it. */
export function setStart(S, id) {
  const st = S.nodes.find((n) => n.kind === 'start');
  const n = nodeOf(S, id);
  if (!st || !n || n === st) return false;
  S.edges = S.edges.filter((e) => e.from !== st.id);
  addEdge(S, st.id, id, { label: 'start', when: {} });
  return true;
}

/* ---------------- the board's view: zoom and pan (PLAN3 GA) ---------------- */
/** The board's zoom bounds (the scale: screen px per story unit). */
export const BOARD_ZOOM = { min: 0.15, max: 3 };
/**
 * The view that fits the story in a board of cw x ch (px): { x, y, k } (the board's top-left corner in
 * the story's units, its scale), no larger than 1 (a small story drawn at its size), the nodes 40 on.
 */
export function fitView(S, cw, ch, W = 150, H = 46, pad = 40) {
  if (!cw || !ch || !S?.nodes?.length) return { x: 0, y: 0, k: 1 };
  const x0 = Math.min(0, ...S.nodes.map((n) => n.x - pad)), y0 = Math.min(0, ...S.nodes.map((n) => n.y - pad));
  const x1 = Math.max(...S.nodes.map((n) => n.x + W + pad)), y1 = Math.max(...S.nodes.map((n) => n.y + H + pad));
  const k = Math.max(BOARD_ZOOM.min, Math.min(1, cw / (x1 - x0), ch / (y1 - y0)));
  return { x: x0, y: y0, k };
}
/** The view zoomed by f about a point of the board (sx, sy: px from its top-left), that point kept under the mouse. */
export function zoomView(v, f, sx, sy) {
  const k = Math.max(BOARD_ZOOM.min, Math.min(BOARD_ZOOM.max, v.k * f));
  const px = v.x + sx / v.k, py = v.y + sy / v.k;
  return { x: px - sx / k, y: py - sy / k, k };
}
/** The view moved by dx, dy screen px (a drag: the board follows the mouse). */
export const panView = (v, dx, dy) => ({ x: v.x - dx / v.k, y: v.y - dy / v.k, k: v.k });
/** The nodes whose boxes meet a box of the story's units { x, y, w, h } (a box-select). → their ids. */
export function nodesInBox(S, b, W = 150, H = 46) {
  const x0 = Math.min(b.x, b.x + b.w), x1 = Math.max(b.x, b.x + b.w), y0 = Math.min(b.y, b.y + b.h), y1 = Math.max(b.y, b.y + b.h);
  return (S?.nodes ?? []).filter((n) => n.x < x1 && n.x + W > x0 && n.y < y1 && n.y + H > y0).map((n) => n.id);
}
