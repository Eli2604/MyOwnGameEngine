/**
 * Settings of rigged things in the editor's properties (editor/editor.js calls these after the
 * model's params, which it puts in folders by their `group`):
 *
 *  - A squad (library/models/squad.json): a "Load & speed" readout (each man's role, rank, experience, the
 *    weight he carries and his walk / run / sprint speed, stamina, climbing, swimming; the team's
 *    slowest man) and a "Men" folder with a folder per soldier: his role, experience, rank,
 *    fitness, discipline and every item of his loadout (ai/loadout.js KIT_FIELDS). A field shows
 *    what he has now (the role's, the team's settings); changing it stores it for him only
 *    (p.men[i]: { role, skill, rank, fitness, discipline, kit: { ... } }); "Reset" drops his own.
 *  - Guards (library/models/enemy.json, a loadout of their own): the same readout for one of them.
 *
 * Everything is a change of the scene (undo, redo, saved with it); a change of the team's makeup
 * (a role, the number of men) rebuilds the panel.
 */
import { ARCHETYPES, ARCHETYPE_KEYS } from '../ai/archetypes.js';
import { mountSkillTree } from '../rig/skillTree.js';
import { openOverlay } from '../ui/overlay.js';
import { mountAnimations } from '../rig/animations.js';
import { squadMen } from '../ai/squadMen.js';
import { guardKit } from '../ai/guardMen.js';
import { ROLES, ROLE_KEYS, KIT_FIELDS, PRIMARY, SIDEARM, PACK, ARMOUR, RADIO, MEDKIT, BREATHER, loadSummary } from '../ai/loadout.js';
import { LEVELS, LEVEL_LABELS, RANKS, RANK_ABBR, describeLevel } from '../ai/experience.js';

const OPTION_LABELS = { primary: PRIMARY, sidearm: SIDEARM, pack: PACK, armour: ARMOUR, radio: RADIO, medkit: MEDKIT, breather: BREATHER };
/** lil-gui options as { label: value } (the catalogue's labels). */
const optionsOf = (key) => {
  const T = OPTION_LABELS[key];
  return T ? Object.fromEntries(Object.entries(T).map(([k, v]) => [v.label, k])) : KIT_FIELDS[key].options;
};

/** Which folders were open (by key): the properties are made again after every change, they stay as they were. */
const OPEN = new Map();
/** Open or close a folder as it was last (else as open says), and remember it from now on. */
export function remember(folder, key, open = false) {
  if (OPEN.has(key) ? OPEN.get(key) : open) folder.open();
  else folder.close();
  folder.onOpenClose((g) => g === folder && OPEN.set(key, !g._closed));
  return folder;
}

/** A read-only line in a folder (a disabled text field), and a setter for it. */
function readout(folder, name, text) {
  const o = { v: text };
  const c = folder.add(o, 'v').name(name).disable();
  return (t) => c.setValue(t);
}

/** The squad's folders: Load & speed, and Men (one per soldier). */
export function squadFolders(gui, ob, change, rebuild, ctx = {}) {
  const p = ob.params;
  const men = () => squadMen(p);
  const fl = remember(gui.addFolder('Load & speed (what each carries, how fast he goes)'), 'squad:load', true);
  const lines = [];
  const team = () => {
    const ms = men();
    const slow = ms.reduce((a, m) => (m.mob.run < a.mob.run ? m : a), ms[0]);
    return `${ms.length} men, ${ms.reduce((s, m) => s + m.mass, 0).toFixed(0)} kg of kit in all; the slowest: ${ROLES[slow.role].label} (${slow.mass.toFixed(1)} kg, run ${slow.mob.run.toFixed(2)} m/s)`;
  };
  const setTeam = readout(fl, 'Team', team());
  men().forEach((m, i) => lines.push(readout(fl, `${i + 1}. ${ROLES[m.role].label}`, m.summary)));
  const refresh = () => {
    setTeam(team());
    men().forEach((m, i) => lines[i]?.(m.summary));
  };
  const fm = remember(gui.addFolder('Men (each one: deployed as, role, experience, rank, loadout)'), 'squad:men');
  const own = (i) => p.men?.[i] ?? {};
  const put = (i, key, v, inKit) => {
    p.men = Array.isArray(p.men) ? p.men : [];
    while (p.men.length <= i) p.men.push({});
    const e = p.men[i];
    if (inKit) (e.kit ??= {})[key] = v;
    else e[key] = v;
  };
  men().forEach((m, i) => {
    const f = fm.addFolder(`${i + 1}. ${ROLES[m.role].label} · ${RANK_ABBR[m.rank] ?? m.rank} · ${LEVEL_LABELS[m.skill]} · ${m.mass.toFixed(1)} kg`);
    remember(f, `squad:man:${i}`);
    const cur = () => men()[i] ?? m;
    const info = readout(f, 'Load', m.summary);
    const after = (structural) => () => {
      change();
      if (structural) rebuild();
      else {
        info(cur().summary);
        refresh();
      }
    };
    const proxy = {};
    const field = (key, get, set) => Object.defineProperty(proxy, key, { get, set, enumerable: true });
    field('archetype', () => cur().archetype ?? 'soldier', (v) => put(i, 'archetype', v));
    f.add(proxy, 'archetype', Object.fromEntries(ARCHETYPE_KEYS.map((k) => [ARCHETYPES[k].label, k]))).name('Deployed as').onFinishChange(after(true));
    field('role', () => cur().role, (v) => put(i, 'role', v));
    f.add(proxy, 'role', Object.fromEntries(ROLE_KEYS.map((r) => [ROLES[r].label, r]))).name('Role').onFinishChange(after(true));
    field('skill', () => cur().skill, (v) => put(i, 'skill', v));
    f.add(proxy, 'skill', Object.fromEntries(LEVELS.map((l) => [LEVEL_LABELS[l], l]))).name(`Experience (${describeLevel(m.skill)})`).onFinishChange(after(true));
    field('rank', () => cur().rank, (v) => put(i, 'rank', v));
    f.add(proxy, 'rank', RANKS).name('Rank').onFinishChange(after(true));
    field('fitness', () => cur().fitness, (v) => put(i, 'fitness', v));
    f.add(proxy, 'fitness', 0, 1, 0.05).name('Fitness').onFinishChange(after(false));
    field('discipline', () => cur().discipline, (v) => put(i, 'discipline', v));
    f.add(proxy, 'discipline', 0, 1, 0.05).name('Discipline').onFinishChange(after(false));
    for (const [key, F] of Object.entries(KIT_FIELDS)) {
      if (F.obj) continue; // (the Agent tab's kit: edited in the Rig, rig/agentPanel.js)
      // (a field his kit does not name: its plain value, off / the first / the least)
      field(key, () => cur().kit[key] ?? (F.bool ? false : F.options ? optionsOf(key)[Object.keys(optionsOf(key))[0]] : F.min ?? 0), (v) => put(i, key, v, true));
      const c = F.options ? f.add(proxy, key, optionsOf(key)) : F.bool ? f.add(proxy, key) : f.add(proxy, key, F.min, F.max, F.step);
      c.name(F.label).onFinishChange(after(key === 'primary'));
    }
    // his skill tree (ai/skills.js) and his animations: each opened in an overlay over the view (PLAN3 V)
    const who = () => `${i + 1}. ${ROLES[cur().role].label}`;
    // (his figure in the world: the squad's men in order)
    const figure = () => (ctx.world?.()?.enemies ?? []).filter((e) => e.objIndex === ctx.index)[i] ?? null;
    f.add({ tree: () => openSkills() }, 'tree').name(`🌳 Skill tree… (${(own(i).skills ?? cur().skills ?? []).length || 'the role’s'} skills)`);
    f.add({ anims: () => openAnims() }, 'anims').name('🎬 Clips… (what his skills and gear allow; click: he plays it)');
    const openSkills = () =>
      openOverlay({
        title: `Skill tree: ${who()}`,
        subtitle: 'Click a discipline to open it; a skill to learn or forget it (and what needs it)',
        mount: (body) => {
          const box = document.createElement('div');
          box.style.maxWidth = '720px';
          box.style.margin = '0 auto';
          body.append(box);
          mountSkillTree(box, {
            size: 720,
            getTree: () => own(i).skills ?? cur().skills ?? null,
            setTree: (ids) => {
              put(i, 'skills', ids);
              change();
            },
            archetype: () => cur().archetype ?? 'soldier',
            onPreview: (act) => {
              const e = figure();
              if (e && act) (e.previewAnim = act), (e.previewT = Date.now());
            },
          });
        },
        onClose: () => rebuild(),
      });
    const openAnims = () =>
      openOverlay({
        title: `Clips: ${who()}`,
        subtitle: 'By what he can do: his skills and his gear (greyed: not for him, and why)',
        wide: true,
        mount: (body) =>
          mountAnimations(body, { kind: 'human', skills: own(i).skills ?? cur().skills ?? null, kit: cur().kit }, (id) => {
            const e = figure();
            if (e) (e.previewAnim = id), (e.previewT = Date.now());
          }),
        onClose: () => {
          const e = figure();
          if (e) e.previewAnim = null;
        },
      });
    f.add({ reset: () => (p.men?.[i] && (p.men[i] = {}), change(), rebuild()) }, 'reset').name('Reset to the team’s');
  });
  return refresh;
}

/** Guards with a loadout of their own (library/models/enemy.json): what one carries and how fast he goes. */
export function guardFolders(gui, ob) {
  const p = ob.params;
  if (p.loadout !== 'custom') return () => {};
  const f = remember(gui.addFolder('Load & speed (each guard)'), 'enemy:load', true);
  const set = readout(f, 'Each', loadSummary(guardKit(p), p.fitness ?? 0.5));
  return () => set(loadSummary(guardKit(p), p.fitness ?? 0.5));
}

