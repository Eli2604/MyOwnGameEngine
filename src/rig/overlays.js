import { openOverlay } from '../ui/overlay.js';
import { mountSkillTree, treeSummary } from '../editor/skillTree.js';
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
 * o: { setTree(ids) (after it is set on him), onPreview(act), onOpen(overlay), onClose() }.
 * → { overlay, tree (its refresh), refresh() }.
 */
export function openSkillsOverlay(e, o = {}) {
  const out = { overlay: null, tree: null, refresh: () => {} };
  out.overlay = openOverlay({
    title: `Skill tree: ${e.name}`,
    subtitle: 'Click a discipline to open it; a skill to learn or forget it (and what needs it): he shows its act',
    dock: 'left',
    mount: (body) => {
      const sum = document.createElement('div');
      sum.className = 'ov-sum';
      const box = document.createElement('div');
      box.dataset.id = 'treeLarge';
      body.append(sum, box);
      drawTreeSummary(sum, e);
      out.tree = mountSkillTree(box, {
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
      };
    },
    onClose: () => o.onClose?.(),
  });
  o.onOpen?.(out.overlay);
  return out;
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
