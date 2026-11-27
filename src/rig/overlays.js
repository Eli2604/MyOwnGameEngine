import { openOverlay } from '../ui/overlay.js';
import { mountSkillTree, treeSummary } from '../editor/skillTree.js';
import { NODES, DISCIPLINES, closeTree } from '../ai/skills.js';
import { mountAnimations } from '../editor/animations.js';
import { mountAnimEditor } from '../editor/animEditor.js';
import { mountNewClip, mountClipEditor } from '../editor/clipEditor.js';

/**
 * The Rig's overlays (PLAN3 V), opened beside the figure (ui/overlay.js docked left: the figure
 * stays in sight on the right, live, as he plays what is clicked):
 *
 *  - openSkillsOverlay: his skill tree full size (editor/skillTree.js at SKILL_TREE_SIZE): who he is
 *    deployed as, the tree in a few lines over it; a discipline clicked opens, a skill clicked is
 *    learnt or forgotten and he shows its act.
 *  - openAnimsOverlay: his animations in groups, as the skill tree is (editor/animations.js
 *    animationGroups: moving, weapons, close combat, blades and bows, ropes, water, vehicles...),
 *    each a card that plays it on him; one his kind, skills or gear rule out greyed and disabled,
 *    the reason on it; ✏️ Edit on a card opens the animation editor on it.
 *  - openAnimEditor: one clip of his, adjusted his way (editor/animEditor.js): its timing, its
 *    bones keyed over it, its IK ends, before and after; saved for him or his archetype.
 *
 * Kept apart from rig/stage.js (WebGL) so the tests can open them on stand-ins.
 */
export const SKILL_TREE_SIZE = 680;

/** The tree in a few lines into el: who he is deployed as, his level, its points; per discipline, how many of its skills he has. */
export function drawTreeSummary(el, e) {
  if (!el) return;
  const S = treeSummary(e?.skills ?? null, e?.archetype ?? 'soldier');
  const t = document.createElement('div');
  t.className = 't';
  t.textContent = `${S.archetype} · ${S.all ? 'no tree of his own: everything' : S.level} · ${S.points} pts`;
  const rows = S.rows.flatMap((r) => {
    const a = document.createElement('span');
    a.textContent = `${r.icon} ${r.label}`;
    const b = document.createElement('b');
    b.textContent = `${r.have} / ${r.total}`;
    return [a, b];
  });
  el.replaceChildren(t, ...rows);
}

/**
 * e: the selected human ({ name, skills, archetype, fig: { skills, allows(act) }, play(act) }).
 * o: { setTree(ids) (after it is set on him), onPreview(act), onOpen(overlay), onClose(), host,
 *   and for the node card (mountNodeCard): play(id), label(id), clips() → [[group, [[id, label]]]],
 *   nodeClips(node) → [{ id, scope }], addClip(node, id, scope), removeClip(node, id, scope), newClip(node) }.
 * A node clicked is selected: its card over the tree (learn or forget it; ▶ its animations on him;
 * + Add animation; remove an added one). → { overlay, tree (its refresh), card, refresh() }.
 */
export function openSkillsOverlay(e, o = {}) {
  const out = { overlay: null, tree: null, card: null, refresh: () => {} };
  out.overlay = openOverlay({
    title: `Skill tree: ${e.name}`,
    subtitle: 'Click a discipline to open it, a skill to see its card: learn it, ▶ its animations on him, + add one (double click: learn or forget)',
    dock: 'left',
    host: o.host ?? null,
    mount: (body) => {
      const sum = document.createElement('div');
      sum.className = 'ov-sum';
      const cardEl = document.createElement('div');
      cardEl.className = 'ov-node';
      cardEl.dataset.id = 'nodeCard';
      const box = document.createElement('div');
      box.dataset.id = 'treeLarge';
      body.append(sum, cardEl, box);
      drawTreeSummary(sum, e);
      out.card = mountNodeCard(cardEl, e, { ...o, tree: () => out.tree });
      out.tree = mountSkillTree(box, {
        onNode: (id) => out.card.show(id),
        size: SKILL_TREE_SIZE,
        getTree: () => e.skills ?? null,
        setTree: (ids) => {
          e.skills = ids;
          if (e.fig) e.fig.skills = ids;
          o.setTree?.(ids);
        },
        archetype: () => e.archetype ?? 'soldier',
        onPreview: (act) => {
          if (o.onPreview) return o.onPreview(act);
          if (act && e.fig?.allows?.(act) !== false) e.play?.(act);
        },
      });
      out.refresh = () => {
        drawTreeSummary(sum, e);
        out.tree.refresh();
        out.card.refresh();
      };
    },
    onClose: () => (out.card?.stop(), o.onClose?.()),
  });
  o.onOpen?.(out.overlay);
  return out;
}

/** How long each clip of a node's is shown before the next (▶ all), ms. */
export const SHOW_EACH_MS = 1800;
/**
 * A skill node's card (the skill tree overlay): its name, discipline and tier; Learn / Forget; its
 * animations (its own acts, then the clips added to it: his own, or for every agent of his kind),
 * each ▶ played on him, an added one ✕ removed; ▶ Show all, one after another; + Add animation
 * (a clip from the library: the built-ins by group, the custom clips) for him or for all of his
 * kind; ＋ New animation… (the clip editor's, this node preset). → { show(id), refresh(), stop(), node() }.
 */
export function mountNodeCard(el, e, o = {}) {
  let node = null;
  let timer = null;
  const mk = (tag, cls, text) => {
    const x = document.createElement(tag);
    if (cls) x.className = cls;
    if (text != null) x.textContent = text;
    return x;
  };
  const btn = (text, fn, title = '', id = '') => {
    const b = mk('button', 'ov-btn', text);
    b.type = 'button';
    if (title) b.title = title;
    if (id) b.dataset.id = id;
    b.addEventListener('click', fn);
    return b;
  };
  const label = (id) => o.label?.(id) ?? id;
  const stop = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };
  const play = (id) => (o.play ? o.play(id) : e.fig?.allows?.(id) !== false && e.play?.(id));
  /** The node's clips: its own acts, then the added ones. */
  const clipsOf = (n) => [...(NODES[n]?.acts ?? []).map((id) => ({ id, scope: 'node' })), ...(o.nodeClips?.(n) ?? [])];
  function showAll() {
    stop();
    const L = clipsOf(node).map((c) => c.id);
    let i = 0;
    const next = () => {
      if (i >= L.length) return void (timer = null);
      play(L[i++]);
      timer = setTimeout(next, SHOW_EACH_MS);
    };
    next();
  }
  function draw() {
    el.replaceChildren();
    el.hidden = !node;
    if (!node) return;
    const N = NODES[node];
    const D = DISCIPLINES[N.d];
    const have = !e.skills || closeTree(e.skills).includes(node);
    const reach = N.requires.every((r) => !e.skills || e.skills.includes(r));
    const head = mk('div', 'ov-node-h');
    head.append(mk('b', null, N.label), mk('span', 'ov-sub', ` ${D?.icon ?? ''} ${D?.label ?? N.d} · tier ${N.tier}${N.requires.length ? ` · needs ${N.requires.map((r) => NODES[r]?.label ?? r).join(', ')}` : ''}`));
    el.append(head);
    const row = mk('div', 'ov-node-row');
    const learn = btn(have ? '✓ Learnt: forget' : 'Learn', () => o.tree?.()?.toggle(node), have ? 'Forget it (and what needs it)' : reach ? 'Learn it' : 'What it needs first is missing', 'nodeLearn');
    learn.disabled = !have && !reach;
    row.append(learn, btn('▶ Show its animations', showAll, 'Each of its clips on him, one after another, beside this', 'nodeShowAll'));
    el.append(row);
    const list = mk('div', 'ov-node-clips');
    for (const c of clipsOf(node)) {
      const r = mk('div', 'ov-node-clip');
      r.dataset.clip = c.id;
      r.append(btn('▶', () => (stop(), play(c.id)), `Play ${label(c.id)} on him`, 'clipPlay'), mk('span', null, label(c.id)));
      if (c.scope !== 'node') {
        r.append(mk('small', null, c.scope === 'kind' ? 'added: all of his kind' : 'added: his own'));
        r.append(btn('✕', () => (o.removeClip?.(node, c.id, c.scope), draw()), 'Take it off this skill', 'clipRemove'));
      }
      list.append(r);
    }
    el.append(list);
    // + Add animation: from the library (custom clips, the built-ins by group), for him or for all of his kind
    const add = mk('div', 'ov-node-row');
    const s = document.createElement('select');
    s.dataset.id = 'addClipSel';
    const have2 = new Set(clipsOf(node).map((c) => c.id));
    for (const [g, L] of o.clips?.() ?? []) {
      const og = document.createElement('optgroup');
      og.label = g;
      if (og.setAttribute) og.setAttribute('label', g);
      for (const [id, l] of L) if (!have2.has(id)) og.append(new Option(l, id));
      if (og.children?.length !== 0) s.append(og);
    }
    const all = document.createElement('input');
    all.type = 'checkbox';
    all.dataset.id = 'addClipAll';
    const allL = mk('label', 'ov-node-all');
    allL.append(all, mk('span', null, ' for all agents of his kind'));
    add.append(
      mk('span', null, '+ Add animation'),
      s,
      btn('Add', () => {
        const id = s.value || s.querySelector?.('option')?.value;
        if (!id) return;
        o.addClip?.(node, id, all.checked ? 'kind' : 'agent');
        draw();
      }, 'He knows it through this skill', 'addClip'),
      allL,
      btn('＋ New animation…', () => o.newClip?.(node), 'A clip of his own, made in the clip editor, on this skill', 'newClip'),
    );
    el.append(add);
  }
  draw();
  return {
    show(id) {
      stop();
      node = id && NODES[id] ? id : null;
      draw();
    },
    refresh: draw,
    stop,
    node: () => node,
  };
}

/**
 * e: the selected human. o: { agent() → { kind, skills, kit } (editor/animations.js clipAllowed),
 * check(id) → { allowed, why } | null (what the figure itself rules out: the weapon in his hands),
 * play(id), edit(id) (✏️ Edit on a card), edited(id), onOpen(overlay), onClose() }. → { overlay, ui (refresh(), groups()) }.
 */
export function openAnimsOverlay(e, o = {}) {
  const out = { overlay: null, ui: null };
  out.overlay = openOverlay({
    title: `Animations: ${e.name}`,
    subtitle: 'In groups as the skill tree is; a card plays it on him (greyed: his skills or gear rule it out, and why)',
    dock: 'left',
    host: o.host ?? null,
    stack: !!o.stack,
    mount: (body) => {
      out.ui = mountAnimations(body, o.agent ?? { kind: 'human', skills: e.skills ?? null, kit: e.kit ?? {} }, o.play ?? ((id) => e.play?.(id)), { check: o.check, edit: o.edit, edited: o.edited, newClip: o.newClip });
    },
    onClose: () => o.onClose?.(),
  });
  o.onOpen?.(out.overlay);
  return out;
}

/**
 * The animation editor on clip id of the selected human, docked beside him (editor/animEditor.js).
 * o: mountAnimEditor's (get, changed, clock, reading, setGhost, setGizmos, selectBone, scopes,
 * save, reset, exportJSON, importJSON, back) with info (operator/rig.js clipInfo), onOpen(overlay),
 * onClose(). → { overlay, ui (refresh, tick, selectBone) }.
 */
export function openAnimEditor(e, id, o = {}) {
  const out = { overlay: null, ui: null };
  out.overlay = openOverlay({
    title: `Edit animation: ${o.info?.label ?? id} · ${e.name}`,
    subtitle: 'Timing, bones keyed over the clip, IK: as he plays it (live beside), saved for him or his archetype',
    dock: 'left',
    host: o.host ?? null,
    stack: !!o.stack,
    mount: (body) => {
      out.ui = mountAnimEditor(body, { clip: id, ...o });
    },
    onClose: () => {
      out.ui?.dispose?.();
      o.onClose?.();
    },
  });
  o.onOpen?.(out.overlay);
  return out;
}

/** "+ New animation" beside him (editor/clipEditor.js mountNewClip). o: { clips, groups, create(spec), onOpen, onClose }. */
export function openNewClip(e, o = {}) {
  const out = { overlay: null, ui: null };
  out.overlay = openOverlay({
    title: `New animation · ${e.name}`,
    subtitle: 'Its name, group, and what it starts from; then keyed in the editor',
    dock: 'left',
    host: o.host ?? null,
    stack: !!o.stack,
    mount: (body) => {
      out.ui = mountNewClip(body, o);
    },
    onClose: () => o.onClose?.(),
  });
  o.onOpen?.(out.overlay);
  return out;
}
/** A custom clip in its editor beside him (editor/clipEditor.js mountClipEditor). */
export function openClipEditor(e, id, o = {}) {
  const out = { overlay: null, ui: null };
  out.overlay = openOverlay({
    title: `New animation: ${o.get?.()?.label ?? id} · ${e.name}`,
    subtitle: 'The whole body keyed over the clip, its events, its place in the skill tree',
    dock: 'left',
    host: o.host ?? null,
    stack: !!o.stack,
    mount: (body) => {
      out.ui = mountClipEditor(body, o);
    },
    onClose: () => {
      out.ui?.dispose?.();
      o.onClose?.();
    },
  });
  o.onOpen?.(out.overlay);
  return out;
}
