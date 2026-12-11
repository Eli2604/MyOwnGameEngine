import { DISCIPLINES, DISCIPLINE_KEYS, NODES, closeTree, treePoints, levelFromTree, proficiency } from '../ai/skills.js';
import { ARCHETYPES } from '../ai/archetypes.js';

/**
 * The skill tree, drawn as it grows from the man in its middle (ai/skills.js).
 *
 *  - The centre: who he is (what he is deployed as), how experienced his tree makes him, its points.
 *  - Round him, the disciplines (military, kung-fu, grappling, kendo, swim, jump, parkour, magic,
 *    cloak, equipment, and those made in the Rig: ai/customAnims.js), each with an arc showing how
 *    far into it he is. The ring is spaced for however many there are: more, and it grows outward.
 *  - Click one and it expands: it comes in beside the middle, and its nodes open in rows beyond it,
 *    a tier to a row (a tier with more nodes than its row holds takes the next row out too), each
 *    joined to what it needs; the other disciplines close up on the ring round the side the fan
 *    leaves free. A node he has is filled; one he cannot have yet (what it needs is missing) is
 *    dimmed. Click a node to learn it or to forget it (and what needs it); clicking or hovering it
 *    previews its first act (`onPreview`).
 *  - Nothing sits on anything else (a last pass pushes apart what still touches, labels counted),
 *    and the drawing's frame (`view`) is the square of `size` grown to take all of it in.
 *
 * `layoutTree` is the geometry alone (the tests use it); `mountSkillTree` draws it as SVG.
 */
/** A node's label in at most two lines of about `max` characters (the second cut with … when longer). */
export function labelLines(label, max = 14) {
  const lines = [];
  for (const w of String(label).split(/\s+/).filter(Boolean)) {
    const k = lines.length - 1;
    if (k >= 0 && (lines[k] + ' ' + w).length <= max) lines[k] += ' ' + w;
    else if (lines.length < 2) lines.push(w);
    else lines[1] += ' ' + w;
  }
  return lines.map((l) => (l.length > max + 1 ? l.slice(0, max) + '…' : l));
}
/** Text sizes (viewBox units) the layout leaves room for: a node's label, a discipline's, the open one's, a line. */
export const TREE_TEXT = { node: 8.5, disc: 8, open: 10, line: 10 };
const TAU = Math.PI * 2;
const NODE_LABEL_HALF = 34; // (half a two-line node label's width)
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export function layoutTree(expanded = null, size = 360) {
  const s = size;
  const c = s / 2;
  const keys = DISCIPLINE_KEYS;
  const n = keys.length;
  const center = { x: c, y: c, r: s * 0.11 };
  const out = { center, disciplines: [], nodes: [], view: null };
  const ei = keys.indexOf(expanded);
  // (a discipline's label: its first word, one line under it)
  const discLabelW = (key, open = false) => DISCIPLINES[key].label.split(' ')[0].length * (open ? TREE_TEXT.open : TREE_TEXT.disc) * 0.6;
  const at = (a, R) => ({ x: c + Math.cos(a) * R, y: c + Math.sin(a) * R });
  if (ei < 0) {
    // all closed: one ring, spaced for however many; past what fits at its radius, a wider ring
    // (each as large as the ring still fits in the square at: many disciplines, a little smaller; PLAN3 FR, the seventeenth)
    const fit = (c - 9 - TREE_TEXT.line - (n * s * 0.045) / TAU) / ((2 * n) / TAU + 1);
    const r = Math.min(s * 0.06, Math.max(s * 0.04, fit));
    const pitch = Math.max(2 * r + s * 0.045, ...keys.map((k) => discLabelW(k) + 8));
    const R = Math.max(s * 0.3, center.r + r + 16, (n * pitch) / TAU);
    keys.forEach((key, i) => {
      const a = (i / n) * TAU - Math.PI / 2;
      out.disciplines.push({ key, a, ...at(a, R), r, open: false });
    });
  } else {
    // the open one: in beside the middle, on its own spoke
    const rOpen = s * 0.075, rd = s * 0.045, rn = s * 0.035;
    const aD = (ei / n) * TAU - Math.PI / 2;
    const dist = center.r + rOpen + s * 0.035;
    const D = { key: expanded, a: aD, ...at(aD, dist), r: rOpen, open: true };
    // its nodes: rows outward, a tier to a row (or as many rows as it needs), each row an arc round it
    const lat = Math.max(2 * rn + s * 0.02, 2 * NODE_LABEL_HALF - 4); // (side by side: room for the labels)
    const rad = 2 * rn + 2 * TREE_TEXT.line + 10; // (row to row: the circle and its two lines)
    const SPREAD = 2.6; // (the widest a row opens round its discipline, radians)
    const cap = (R) => Math.max(1, Math.floor((SPREAD * R) / lat) + 1);
    const byTier = {};
    for (const id of Object.keys(DISCIPLINES[expanded].nodes)) (byTier[NODES[id].tier] ??= []).push(id);
    let R = rOpen + rn + TREE_TEXT.line + s * 0.03;
    for (const tier of Object.keys(byTier).map(Number).sort((a, b) => a - b)) {
      const list = byTier[tier];
      // how many rows it takes, then its nodes shared out evenly between them
      let rows = 0;
      for (let left = list.length, RR = R; left > 0; RR += rad) (left -= cap(RR)), rows++;
      let k = 0;
      for (let row = 0; row < rows; row++, R += rad) {
        const m = Math.min(cap(R), Math.ceil((list.length - k) / (rows - row)));
        const step = lat / R;
        for (let j = 0; j < m; j++, k++) {
          const a = aD + (j - (m - 1) / 2) * step;
          out.nodes.push({ id: list[k], tier, x: D.x + Math.cos(a) * R, y: D.y + Math.sin(a) * R, r: rn });
        }
      }
    }
    // the rest close up on the ring, round the side the fan leaves free
    const others = [...keys.slice(ei + 1), ...keys.slice(0, ei)];
    const m = others.length;
    const pitch = Math.max(2 * rd + s * 0.03, ...others.map((k) => discLabelW(k) + 8));
    let ext = Math.asin(Math.min(1, (rOpen + rd + 6) / dist));
    for (const nn of out.nodes) {
      const d = Math.hypot(nn.x - c, nn.y - c);
      ext = Math.max(ext, Math.abs(wrap(Math.atan2(nn.y - c, nn.x - c) - aD)) + Math.asin(Math.min(1, (nn.r + rd + 10) / d)));
    }
    const wide = ext > Math.PI * 0.75; // (a fan wider than that: the ring goes round outside it)
    if (wide) ext = Math.PI * 0.75;
    const free = TAU - 2 * ext;
    let Ro = Math.max(s * 0.375, dist + rOpen + rd + 16, (m * pitch) / free);
    if (wide) Ro = Math.max(Ro, ...out.nodes.map((nn) => Math.hypot(nn.x - c, nn.y - c) + nn.r + rd + 2 * TREE_TEXT.line));
    out.disciplines.push(D);
    others.forEach((key, i) => {
      const a = aD + ext + ((i + 0.5) / m) * free;
      out.disciplines.push({ key, a, ...at(a, Ro), r: rd, open: false });
    });
    out.disciplines.sort((p, q) => keys.indexOf(p.key) - keys.indexOf(q.key)); // (in the keys' order, as ever)
  }
  // what still touches is pushed apart (the middle and the open discipline stay; labels counted)
  const items = [{ p: center, fixed: true, f: center.r + 4 }];
  for (const d of out.disciplines) items.push({ p: d, fixed: d.open, f: d.r + 8 });
  for (const nn of out.nodes) items.push({ p: nn, fixed: false, f: nn.r + 10 });
  for (let pass = 0; pass < 80; pass++) {
    let moved = false;
    for (let i = 0; i < items.length; i++)
      for (let j = i + 1; j < items.length; j++) {
        const A = items[i], B = items[j];
        if (A.fixed && B.fixed) continue;
        let dx = B.p.x - A.p.x, dy = B.p.y - A.p.y, d = Math.hypot(dx, dy);
        const need = A.f + B.f + 2;
        if (d >= need - 0.01) continue;
        if (d < 1e-6) (dx = Math.cos(i * 7 + j)), (dy = Math.sin(i * 7 + j)), (d = 1);
        const push = (need - d) / d;
        const wa = A.fixed ? 0 : B.fixed ? 1 : 0.5;
        A.p.x -= dx * push * wa;
        A.p.y -= dy * push * wa;
        B.p.x += dx * push * (1 - wa);
        B.p.y += dy * push * (1 - wa);
        moved = true;
      }
    if (!moved) break;
  }
  // the frame: the square, grown to take in everything and its labels
  let x0 = 0, y0 = 0, x1 = s, y1 = s;
  const take = (x, y, r, halfW, below) => {
    x0 = Math.min(x0, x - Math.max(r, halfW) - 4);
    x1 = Math.max(x1, x + Math.max(r, halfW) + 4);
    y0 = Math.min(y0, y - r - 4);
    y1 = Math.max(y1, y + r + below + 4);
  };
  for (const d of out.disciplines) take(d.x, d.y, d.r + 3, discLabelW(d.key, d.open) / 2, TREE_TEXT.line + 2);
  for (const nn of out.nodes) take(nn.x, nn.y, nn.r, NODE_LABEL_HALF, 2 * TREE_TEXT.line + 2);
  out.view = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  return out;
}

/**
 * The tree in a few lines (the Rig's Skills tab, the Agent tab: the full tree opens in an overlay):
 * what he is deployed as, how experienced his tree makes him, its points, and per discipline how
 * many of its skills he has. ids null: no tree of his own, everything. → { archetype, level,
 * points, all, rows: [{ key, label, icon, have, total }] }.
 */
export function treeSummary(ids, archetype = 'soldier') {
  const t = ids ? closeTree(ids) : null;
  const all = Object.keys(NODES);
  return {
    archetype: (ARCHETYPES[archetype] ?? ARCHETYPES.soldier).label,
    level: t ? levelFromTree(t, archetype) : 'elite',
    points: treePoints(t ?? all),
    all: !t,
    rows: DISCIPLINE_KEYS.map((key) => {
      const ns = Object.keys(DISCIPLINES[key].nodes);
      return { key, label: DISCIPLINES[key].label, icon: DISCIPLINES[key].icon, have: t ? ns.filter((n) => t.includes(n)).length : ns.length, total: ns.length };
    }),
  };
}

const NS = 'http://www.w3.org/2000/svg';
/** The discs' fill: solid (the overlay's own colour), so nothing drawn under a disc shows through it. */
const BG = '#1c1f24';
const svgEl = (tag, attrs = {}, text = null) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  if (text != null) e.textContent = text;
  return e;
};

/**
 * Draw the tree into `el`. o: { getTree() → ids or null (null: no tree, everything), setTree(ids),
 * archetype() → key, onPreview(act), onNode(id) }. Returns { refresh(), dispose(), toggle(id), select(id), selected() }.
 * With onNode (the Rig's skill tree overlay): a click on a node selects it (its card: learn or forget it,
 * its animations shown, added, removed) and previews its act; a double click learns or forgets it.
 * Without: a click learns or forgets it, as the Play settings' tree does.
 */
export function mountSkillTree(el, o) {
  const size = o.size ?? 360;
  let expanded = null;
  let picked = null;
  const svg = svgEl('svg', { viewBox: `0 0 ${size} ${size}`, width: '100%', role: 'img', 'aria-label': 'Skill tree' });
  // (the frame grows past the square with what is in it: layoutTree's view; drawn at its own scale up to the box's width)
  svg.style.maxWidth = `${size}px`;
  svg.style.display = 'block';
  svg.style.margin = '0 auto';
  el.replaceChildren(svg);
  const all = () => Object.keys(NODES);
  const tree = () => {
    const t = o.getTree();
    return t ? closeTree(t) : null;
  };
  const owned = (id) => {
    const t = tree();
    return !t || t.includes(id);
  };
  function toggle(id) {
    let t = tree() ?? all();
    if (t.includes(id)) t = closeTree(t.filter((x) => x !== id)); // (and what needed it)
    else if (NODES[id].requires.every((r) => t.includes(r))) t = closeTree([...t, id]);
    else return;
    o.setTree(t);
    refresh();
  }
  function refresh() {
    svg.replaceChildren();
    const L = layoutTree(expanded, size);
    svg.setAttribute('viewBox', [L.view.x, L.view.y, L.view.w, L.view.h].map((v) => +v.toFixed(1)).join(' '));
    svg.style.maxWidth = `${Math.round(L.view.w)}px`;
    const t = tree();
    const arch = ARCHETYPES[o.archetype?.()] ?? ARCHETYPES.soldier;
    const man = { skills: t };
    // the spokes
    for (const d of L.disciplines) svg.appendChild(svgEl('line', { x1: L.center.x, y1: L.center.y, x2: d.x, y2: d.y, stroke: 'currentColor', 'stroke-opacity': d.open ? 0.5 : 0.15 }));
    // the open discipline's nodes: links to what each needs (or to the discipline), then the nodes
    const pos = Object.fromEntries(L.nodes.map((nn) => [nn.id, nn]));
    const D = L.disciplines.find((d) => d.open);
    for (const nn of L.nodes) {
      const reqs = NODES[nn.id].requires.filter((r) => pos[r]);
      const from = reqs.length ? reqs.map((r) => pos[r]) : [D];
      for (const f of from) svg.appendChild(svgEl('line', { x1: f.x, y1: f.y, x2: nn.x, y2: nn.y, stroke: 'currentColor', 'stroke-opacity': owned(nn.id) ? 0.6 : 0.2, 'stroke-dasharray': owned(nn.id) ? '' : '3 3' }));
    }
    for (const nn of L.nodes) {
      const N = NODES[nn.id];
      const have = owned(nn.id);
      const reach = N.requires.every(owned);
      const g = svgEl('g', { tabindex: 0, role: 'button', 'aria-pressed': have, style: `cursor:${reach || have ? 'pointer' : 'not-allowed'}` });
      if (picked === nn.id) g.appendChild(svgEl('circle', { cx: nn.x, cy: nn.y, r: nn.r + 4, fill: 'none', stroke: 'var(--accent, #e8a33a)', 'stroke-width': 2, 'data-picked': 1 }));
      g.appendChild(svgEl('circle', { cx: nn.x, cy: nn.y, r: nn.r, fill: have ? 'var(--accent, #e8a33a)' : BG, stroke: 'currentColor', 'stroke-opacity': reach || have ? 0.9 : 0.3 }));
      labelLines(N.label).forEach((line, k) => g.appendChild(svgEl('text', { x: nn.x, y: nn.y + nn.r + TREE_TEXT.line * (k + 1), 'text-anchor': 'middle', 'font-size': TREE_TEXT.node, fill: 'currentColor', 'fill-opacity': reach || have ? 0.95 : 0.4 }, line)));
      g.appendChild(svgEl('text', { x: nn.x, y: nn.y + 3, 'text-anchor': 'middle', 'font-size': 8, fill: have ? '#111' : 'currentColor' }, '★'.repeat(N.tier)));
      g.appendChild(svgEl('title', {}, `${N.label} (tier ${N.tier}${N.requires.length ? `; needs ${N.requires.map((r) => NODES[r].label).join(', ')}` : ''}): ${N.acts.join(', ')}`));
      // (a click learns or forgets it, and shows its first act on the figure: onPreview)
      g.dataset.node = nn.id;
      if (o.onNode) {
        g.addEventListener('click', () => (select(nn.id), o.onPreview?.(N.acts[0], { click: true })));
        g.addEventListener('dblclick', () => toggle(nn.id));
        g.addEventListener('keydown', (ev) => (ev.key === 'Enter' ? toggle(nn.id) : ev.key === ' ' && select(nn.id)));
      } else {
        g.addEventListener('click', () => (toggle(nn.id), o.onPreview?.(N.acts[0], { click: true })));
        g.addEventListener('keydown', (ev) => (ev.key === 'Enter' || ev.key === ' ') && toggle(nn.id));
      }
      g.addEventListener('mouseenter', () => o.onPreview?.(N.acts[0]));
      svg.appendChild(g);
    }
    // the disciplines
    for (const d of L.disciplines) {
      const Dd = DISCIPLINES[d.key];
      const p = proficiency(man, d.key);
      const g = svgEl('g', { tabindex: 0, role: 'button', 'aria-expanded': d.open, style: 'cursor:pointer' });
      // (a discipline made in the Rig: its own colour, ai/customAnims.js)
      // (on a solid disc: the spokes and links do not show through a tinted one)
      if (Dd.colour) g.appendChild(svgEl('circle', { cx: d.x, cy: d.y, r: d.r, fill: BG }));
      g.appendChild(svgEl('circle', { cx: d.x, cy: d.y, r: d.r, fill: Dd.colour ?? BG, 'fill-opacity': Dd.colour ? 0.45 : 1, stroke: Dd.colour ?? 'currentColor', 'stroke-opacity': Dd.colour ? 0.9 : 0.35 }));
      // how far into it: an arc round it
      if (p > 0) {
        const a0 = -Math.PI / 2;
        const a1 = a0 + Math.PI * 2 * Math.min(0.999, p);
        const rr = d.r + 2.5;
        const big = a1 - a0 > Math.PI ? 1 : 0;
        g.appendChild(svgEl('path', { d: `M ${d.x + Math.cos(a0) * rr} ${d.y + Math.sin(a0) * rr} A ${rr} ${rr} 0 ${big} 1 ${d.x + Math.cos(a1) * rr} ${d.y + Math.sin(a1) * rr}`, fill: 'none', stroke: 'var(--accent, #e8a33a)', 'stroke-width': 2.5 }));
      }
      g.appendChild(svgEl('text', { x: d.x, y: d.y + d.r * 0.35, 'text-anchor': 'middle', 'font-size': d.r * 0.95 }, Dd.icon));
      g.appendChild(svgEl('text', { x: d.x, y: d.y + d.r + 11, 'text-anchor': 'middle', 'font-size': d.open ? 10 : 8, fill: 'currentColor', 'font-weight': d.open ? 600 : 400 }, Dd.label.split(' ')[0]));
      g.appendChild(svgEl('title', {}, `${Dd.label}: ${Math.round(p * 100)} %`));
      const go = () => {
        expanded = expanded === d.key ? null : d.key;
        refresh();
      };
      g.addEventListener('click', go);
      g.addEventListener('keydown', (ev) => (ev.key === 'Enter' || ev.key === ' ') && go());
      svg.appendChild(g);
    }
    // the man in the middle
    const C = L.center;
    svg.appendChild(svgEl('circle', { cx: C.x, cy: C.y, r: C.r, fill: BG, stroke: 'var(--accent, #e8a33a)', 'stroke-width': 2 }));
    const level = t ? levelFromTree(t, o.archetype?.() ?? 'soldier') : 'elite';
    svg.appendChild(svgEl('text', { x: C.x, y: C.y - 6, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 600, fill: 'currentColor' }, arch.label));
    svg.appendChild(svgEl('text', { x: C.x, y: C.y + 8, 'text-anchor': 'middle', 'font-size': 9, fill: 'currentColor' }, t ? level : 'everything'));
    svg.appendChild(svgEl('text', { x: C.x, y: C.y + 20, 'text-anchor': 'middle', 'font-size': 8, fill: 'currentColor', 'fill-opacity': 0.7 }, `${treePoints(t ?? all())} pts`));
  }
  function select(id) {
    picked = id && NODES[id] ? id : null;
    if (picked && NODES[picked].d !== expanded) expanded = NODES[picked].d;
    refresh();
    o.onNode?.(picked);
  }
  refresh();
  return {
    refresh,
    toggle,
    select,
    selected: () => picked,
    expand(key) {
      expanded = key;
      refresh();
    },
    dispose() {
      el.replaceChildren();
    },
  };
}
