import { DISCIPLINES, DISCIPLINE_KEYS, NODES, closeTree, treePoints, levelFromTree, proficiency } from '../ai/skills.js';
import { ARCHETYPES } from '../ai/archetypes.js';

/**
 * The skill tree, drawn as it grows from the man in its middle (ai/skills.js).
 *
 *  - The centre: who he is (what he is deployed as), how experienced his tree makes him, its points.
 *  - Round him, the disciplines (military, kung-fu, grappling, kendo, swim, jump, parkour, magic,
 *    cloak, equipment), each with an arc showing how far into it he is.
 *  - Click one and it expands: it moves out from the middle, the others close up to make room,
 *    and its nodes open in a fan round it, each joined to what it needs. A node he has is filled;
 *    one he cannot have yet (what it needs is missing) is dimmed. Click a node to learn it or to
 *    forget it (and what needs it); clicking or hovering it previews its first act (`onPreview`).
 *
 * `layoutTree` is the geometry alone (the tests use it); `mountSkillTree` draws it as SVG.
 */
export function layoutTree(expanded = null, size = 360) {
  const c = size / 2;
  const n = DISCIPLINE_KEYS.length;
  const R1 = size * 0.3;
  const out = { center: { x: c, y: c, r: size * 0.11 }, disciplines: [], nodes: [] };
  // with one expanded, it takes a wider share of the ring and moves out; the rest close up
  const ei = DISCIPLINE_KEYS.indexOf(expanded);
  const share = (i) => (ei < 0 ? 1 : i === ei ? 3 : 0.7);
  const total = DISCIPLINE_KEYS.reduce((s, _, i) => s + share(i), 0);
  let acc = 0;
  DISCIPLINE_KEYS.forEach((key, i) => {
    const mid = ((acc + share(i) / 2) / total) * Math.PI * 2 - Math.PI / 2;
    acc += share(i);
    const open = i === ei;
    // (the open one comes in towards the middle: its fan of nodes opens outwards from there)
    const r = open ? R1 * 0.5 : ei >= 0 ? R1 * 1.25 : R1;
    out.disciplines.push({ key, a: mid, x: c + Math.cos(mid) * r, y: c + Math.sin(mid) * r, r: open ? size * 0.075 : ei >= 0 ? size * 0.045 : size * 0.06, open });
  });
  if (ei >= 0) {
    // its nodes: a fan beyond it, by tier outwards
    const d = out.disciplines[ei];
    const ids = Object.keys(DISCIPLINES[expanded].nodes);
    const byTier = {};
    for (const id of ids) (byTier[NODES[id].tier] ??= []).push(id);
    for (const [tier, list] of Object.entries(byTier)) {
      const rr = size * (0.1 + 0.062 * (Number(tier) - 1));
      list.forEach((id, j) => {
        const spread = Math.min(2.2, 0.6 * list.length);
        const a = d.a + (list.length > 1 ? (j / (list.length - 1) - 0.5) * spread : 0);
        out.nodes.push({ id, tier: Number(tier), x: d.x + Math.cos(a) * rr, y: d.y + Math.sin(a) * rr, r: size * 0.035 });
      });
    }
  }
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
const svgEl = (tag, attrs = {}, text = null) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  if (text != null) e.textContent = text;
  return e;
};

/**
 * Draw the tree into `el`. o: { getTree() → ids or null (null: no tree, everything), setTree(ids),
 * archetype() → key, onPreview(act) }. Returns { refresh(), dispose() }.
 */
export function mountSkillTree(el, o) {
  const size = o.size ?? 360;
  let expanded = null;
  const svg = svgEl('svg', { viewBox: `0 0 ${size} ${size}`, width: '100%', role: 'img', 'aria-label': 'Skill tree' });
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
      g.appendChild(svgEl('circle', { cx: nn.x, cy: nn.y, r: nn.r, fill: have ? 'var(--accent, #e8a33a)' : 'none', stroke: 'currentColor', 'stroke-opacity': reach || have ? 0.9 : 0.3 }));
      g.appendChild(svgEl('text', { x: nn.x, y: nn.y + nn.r + 10, 'text-anchor': 'middle', 'font-size': 8.5, fill: 'currentColor', 'fill-opacity': reach || have ? 0.95 : 0.4 }, N.label.length > 22 ? N.label.slice(0, 21) + '…' : N.label));
      g.appendChild(svgEl('text', { x: nn.x, y: nn.y + 3, 'text-anchor': 'middle', 'font-size': 8, fill: have ? '#111' : 'currentColor' }, '★'.repeat(N.tier)));
      g.appendChild(svgEl('title', {}, `${N.label} (tier ${N.tier}${N.requires.length ? `; needs ${N.requires.map((r) => NODES[r].label).join(', ')}` : ''}): ${N.acts.join(', ')}`));
      // (a click learns or forgets it, and shows its first act on the figure: onPreview)
      g.addEventListener('click', () => (toggle(nn.id), o.onPreview?.(N.acts[0], { click: true })));
      g.addEventListener('keydown', (ev) => (ev.key === 'Enter' || ev.key === ' ') && toggle(nn.id));
      g.addEventListener('mouseenter', () => o.onPreview?.(N.acts[0]));
      svg.appendChild(g);
    }
    // the disciplines
    for (const d of L.disciplines) {
      const Dd = DISCIPLINES[d.key];
      const p = proficiency(man, d.key);
      const g = svgEl('g', { tabindex: 0, role: 'button', 'aria-expanded': d.open, style: 'cursor:pointer' });
      // (a discipline made in the Rig: its own colour, ai/customAnims.js)
      g.appendChild(svgEl('circle', { cx: d.x, cy: d.y, r: d.r, fill: Dd.colour ?? 'var(--panel, #1c1f24)', 'fill-opacity': Dd.colour ? 0.45 : 1, stroke: Dd.colour ?? 'currentColor', 'stroke-opacity': Dd.colour ? 0.9 : 0.35 }));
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
    svg.appendChild(svgEl('circle', { cx: C.x, cy: C.y, r: C.r, fill: 'var(--panel, #1c1f24)', stroke: 'var(--accent, #e8a33a)', 'stroke-width': 2 }));
    const level = t ? levelFromTree(t, o.archetype?.() ?? 'soldier') : 'elite';
    svg.appendChild(svgEl('text', { x: C.x, y: C.y - 6, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 600, fill: 'currentColor' }, arch.label));
    svg.appendChild(svgEl('text', { x: C.x, y: C.y + 8, 'text-anchor': 'middle', 'font-size': 9, fill: 'currentColor' }, t ? level : 'everything'));
    svg.appendChild(svgEl('text', { x: C.x, y: C.y + 20, 'text-anchor': 'middle', 'font-size': 8, fill: 'currentColor', 'fill-opacity': 0.7 }, `${treePoints(t ?? all())} pts`));
  }
  refresh();
  return {
    refresh,
    expand(key) {
      expanded = key;
      refresh();
    },
    dispose() {
      el.replaceChildren();
    },
  };
}
