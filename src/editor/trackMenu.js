/**
 * 🐾 Track… (FEAT-338, WP-TRACK2 follow-up): on a person's menu in the Scene editor's outliner (editor.js objectMenu),
 * whom he may track in the running world: you, the other people, the dogs and the beasts with a name, the nearest
 * first, in a second menu (ui/contextMenu.js); one picked: he is set on that one's signs (ai/tracker.js startTrack: the
 * nearest of them he reads, by his Tracking, to their end or to him). Call off: a tracking order he has called off.
 *
 *   trackMenu(ed, ev, i)              the second menu, for the person of outliner row i (the first of them)
 *   trackChoices(w, e) → [{ label, target, d }]   whom he may track (you first; then the nearest)
 *   orderTrackChoice(ed, e, c, run) → { ok, why?, from }   set him on c.target
 */
import { openContextMenu } from '../ui/contextMenu.js';
import { notify } from '../ui/dialogs.js';
import { peopleOf } from './focusFrame.js';
import { startTrack, cancelTrack } from '../ai/tracker.js';
import { readable } from '../sim/tracking.js';

const flat = (a, b) => Math.round(Math.hypot(a[0] - b[0], a[2] - b[2]));

export function trackChoices(w, e, player = null) {
  const out = [];
  if (player?.p) out.push({ label: 'You (the player)', target: 'player', d: flat(player.p, e.p) });
  const named = [...(w?.enemies ?? []), ...(w?.dogs ?? []), ...(w?.animals ?? [])].filter((x) => x !== e && !x.dead && !x.gone && Array.isArray(x.p) && (x.name || x.id));
  named.sort((a, b) => flat(a.p, e.p) - flat(b.p, e.p));
  for (const x of named.slice(0, 14)) out.push({ label: `${x.name ?? x.id}${x.breed ? ' (dog)' : x.species ? ` (${x.species})` : ''}`, target: x, d: flat(x.p, e.p) });
  return out;
}

export function orderTrackChoice(ed, e, c, run = false) {
  const r = startTrack(ed.ctx.sim, e, { target: c.target, run });
  notify(r.ok ? `${e.name ?? 'He'} tracks ${c.label}${r.from ? '' : ' (no signs of his near: he looks where he stands)'}` : `${e.name ?? 'He'} cannot track: ${r.why}`, { key: 'track', ...(r.ok ? {} : { error: true }) });
  return r;
}

export function trackMenu(ed, ev, i) {
  const ent = ed.entries?.()[i];
  const w = ed.ctx.sim?.world;
  const e = ent ? peopleOf(w, i, ent.end)[0] ?? null : null;
  if (!e) return null;
  const reads = readable(e).length > 0;
  const items = !reads
    ? [{ label: 'He reads no signs', disabled: true, title: '🦴 Rig › Skills: the Tracking discipline in his tree, or his own tracking in the agent panel' }]
    : trackChoices(w, e, ed.ctx.sim?.ai?.player).flatMap((c) => [
        { label: `${c.label} · ${c.d} m`, title: 'On his signs at a walk, from the nearest of them he reads', action: () => orderTrackChoice(ed, e, c) },
        { label: `  …at a run`, title: 'The same at a run', action: () => orderTrackChoice(ed, e, c, true) },
      ]);
  if (e.trackOrder) items.unshift({ label: '✋ Call off', title: 'He stops tracking', action: () => (cancelTrack(e), notify(`${e.name ?? 'He'}: tracking called off`, { key: 'track' })) }, '-');
  return openContextMenu({ x: ev?.clientX ?? 0, y: ev?.clientY ?? 0, title: `🐾 ${e.name ?? 'He'} tracks…`, items });
}
