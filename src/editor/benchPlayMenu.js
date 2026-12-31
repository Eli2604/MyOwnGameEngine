/**
 * 🎬 Play clip with its objects… (FEAT-316, WP-PROPPLAY): on a person's menu in the Scene editor's outliner
 * (editor.js objectMenu), the Rig clips keyed with 📦 objects (🦴 Rig › 📦 Objects (its sub navigation)) that he can play
 * on the objects placed in the scene, the nearest first, in a second menu (ui/contextMenu.js); one picked: the world
 * played (▶ Play: the scene from its start) and he is set to it as a task of his (rig/benchPlayWorld.js benchPlayTask:
 * he walks to where the clip starts, picks the object up, carries it and puts it down; the AI held off him meanwhile).
 *
 *   benchPlayMenu(ed, ev, i)            the second menu, for the person of outliner row i
 *   playBenchChoice(ed, i, c, o?) → act  c: one of benchPlayChoices; o: { wait(ms), tries } (the world rebuilt by ▶ Play)
 */
import { openContextMenu } from '../ui/contextMenu.js';
import { notify } from '../ui/dialogs.js';
import { getEntry } from '../objects/modelLibrary.js';
import { peopleOf } from './focusFrame.js';

const objectName = (id) => getEntry(id)?.name ?? String(id).split('/').pop();
const personOf = (ed, i) => {
  const e = ed.entries?.()[i];
  return e ? peopleOf(ed.ctx.sim?.world, i, e.end)[0] ?? null : null;
};

export async function benchPlayMenu(ed, ev, i) {
  const m = personOf(ed, i);
  if (!m) return null;
  const { benchPlayChoices } = await import('../rig/benchPlayWorld.js');
  const L = benchPlayChoices(ed.ctx.sim.world, m);
  const items = L.length
    ? L.slice(0, 12).map((c) => ({ label: `${c.label} · ${objectName(c.object)} (${c.d} m)`, title: `The world played (▶ Play); he walks to the ${objectName(c.object)}, then plays the ${c.rig} clip “${c.label}” with it`, action: () => playBenchChoice(ed, i, c).catch((err) => notify(err.message, { error: true })) }))
    : [{ label: 'No placed object a Rig clip moves', disabled: true, title: '🦴 Rig › 📦 Objects (its sub navigation): key a clip with a 📦 object, then place that object in the scene' }];
  return openContextMenu({ x: ev?.clientX ?? 0, y: ev?.clientY ?? 0, title: `🎬 ${m.name ?? 'He'} plays…`, items });
}

export async function playBenchChoice(ed, i, c, { wait = (ms) => new Promise((r) => setTimeout(r, ms)), tries = 100 } = {}) {
  const { benchPlayTask } = await import('../rig/benchPlayWorld.js');
  if (ed.mode !== 'play') await ed.setMode('play');
  // (▶ Play builds the scene again from its start: his figure and the placed object come back under the same rows)
  let m = null;
  for (let n = 0; n < tries && !(m = personOf(ed, i)); n++) await wait(100);
  if (!m) throw new Error('He is not in the running world.');
  const act = benchPlayTask(ed.ctx.sim, m, { k: c.k, anim: c.anim, object: c.object });
  notify(`${m.name ?? 'He'}: “${c.label}” with the ${objectName(c.object)}`, { key: 'benchPlay' });
  return act;
}
