import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fakeDom.js';
import { presetTree, closeTree, knows, NODES } from '../src/ai/skills.js';
import { BODY_PRESETS } from '../src/sim/body.js';
import {
  AGENT_PRESETS, UI_KINDS, normalizeAgent, ensureLibrary, loadLibrary, saveLibrary, agentMenu, newAgent, duplicateAgent, renameAgent, deleteAgent, templatesFor,
  addNodeClip, removeNodeClip, nodeClipsOf, mergedNodeClips, loadKindClips, saveKindClips, agentToMan, outfitFor, loadRigAgent,
} from '../src/ai/agents.js';
import { clipAllowed } from '../src/editor/animations.js';
import { rigBoxes, overlaps, RIG_LAYOUT, STRIP_SECTIONS } from '../src/rig/layout.js';

const doc = installFakeDom();
const { mountAgentPanel, openNewAgent } = await import('../src/rig/agentPanel.js');
const { openSkillsOverlay } = await import('../src/rig/overlays.js');
const { TopBar } = await import('../src/editor/topBar.js');
const { openOverlay, setOverlaySection, closeOverlays } = await import('../src/ui/overlay.js');

/** A browser's storage in memory. */
function memory() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
}
/** A man of the Rig's stage without the WebGL. */
function man(o = {}) {
  const played = [];
  const e = { name: 'Soldier 1', archetype: 'soldier', skills: null, kit: { primary: 'rifle' }, played, play: (a) => played.push(a), fig: { allows: () => true }, d: {}, ...o };
  return e;
}
/** What the stage does with an agent picked (rig/stage.js applyAgent, without the figure). */
function applyAgent(e, A) {
  Object.assign(e, { name: A.name, archetype: A.archetype, skill: A.skill, skills: A.skills ? A.skills.slice() : null, kit: { ...(A.kit ?? {}) }, looks: { ...A.looks }, body: A.body ? { ...A.body } : null, anim: A.anim, ownNodeClips: A.nodeClips ?? null });
}

test('the presets: humans who are not all one soldier (each his own tree, gear, hair, clothes, skin, build)', () => {
  const H = AGENT_PRESETS.filter((a) => a.kind === 'human').map(normalizeAgent);
  for (const n of ['Foot soldier', 'Sniper', 'Knight', 'Samurai', 'Medic', 'Officer', 'Civilian']) assert.ok(H.some((a) => a.name === n), n);
  const by = Object.fromEntries(H.map((a) => [a.name, a]));
  assert.equal(by['Foot soldier'].kit.primary, 'rifle');
  assert.equal(by['Foot soldier'].kit.helmet, true);
  assert.equal(by['Foot soldier'].kit.armour, 'plates');
  assert.equal(by.Sniper.kit.primary, 'marksman', 'a long rifle');
  for (const n of ['firearms', 'camouflage', 'sneak', 'focus']) assert.ok(by.Sniper.skills.includes(n), `the marksman's ${n}`);
  assert.equal(by.Knight.kit.primary, 'longsword');
  assert.equal(by.Knight.kit.armour, 'plates');
  assert.equal(by.Knight.looks.beard, 'full');
  // each one his own: no two share their tree, gear, looks and build (FEAT-273: his clothes by patterns, his older clothing colour gone)
  const sig = (a) => JSON.stringify([a.skills, a.kit, a.looks.hair, a.looks.beard, a.looks.skin, JSON.stringify(a.looks.cloth ?? null), (a.body?.preset ?? 'average')]);
  const seven = ['Foot soldier', 'Sniper', 'Knight', 'Samurai', 'Medic', 'Officer', 'Civilian'].map((n) => by[n]);
  assert.equal(new Set(seven.map(sig)).size, 7);
  assert.ok(new Set(seven.map((a) => (a.body?.preset ?? 'average'))).size >= 4, 'builds: tall, stocky, heavy, a woman...');
  for (const a of seven) assert.ok(BODY_PRESETS[a.body?.preset ?? 'average'], a.name);
  assert.ok(new Set(seven.map((a) => JSON.stringify(a.skills))).size === 7, 'each its own skill tree');
});

test('the Rig picker: the library seeded once with the presets, listed by kind (humans, animals, vehicles; a dog is an animal)', () => {
  const S = memory();
  const lib = ensureLibrary(S);
  assert.equal(lib.length, AGENT_PRESETS.length);
  const menu = agentMenu(lib);
  assert.deepEqual(menu.map((g) => g.label), ['Humans', 'Animals', 'Vehicles']);
  assert.deepEqual(menu.map((g) => g.kind), UI_KINDS);
  assert.ok(menu[0].agents.map((a) => a.name).join() .includes('Foot soldier,Sniper,Knight'));
  assert.ok(menu[0].agents.every((a) => a.kind === 'human'));
  assert.deepEqual(menu[1].agents.map((a) => a.name), ['Rex', 'Alley cat']);
  // one of the user's own is kept; a preset he deleted is not put back
  deleteAgent(lib, 'Knight');
  newAgent(lib, { name: 'Grenadier', kind: 'human', from: 'p:Foot soldier' });
  saveLibrary(lib, S);
  const again = ensureLibrary(S);
  assert.ok(!again.some((a) => a.name === 'Knight'), 'seeded once only');
  assert.ok(again.some((a) => a.name === 'Grenadier'));
});

test('new, duplicate, rename and delete: in the library, names unique', () => {
  const lib = [];
  const a = newAgent(lib, { name: 'Sniper', kind: 'human', from: 'p:Sniper' });
  assert.equal(a.kit.primary, 'marksman', 'from the template');
  const b = newAgent(lib, { name: 'Sniper', kind: 'human', from: '' });
  assert.equal(b.name, 'Sniper 2', 'a name taken: a number after it');
  // (blank: the blank person, his kit starting from nothing, FEAT-274 WP-BLANKBODY; it was the soldier, kit null)
  assert.deepEqual(b.kit, { base: 'person' }, 'blank: the blank person');
  assert.equal(b.name, 'Sniper 2');
  const d = newAgent(lib, { name: '', kind: 'dog', from: 'p:Rex' });
  assert.equal(d.kind, 'dog');
  assert.equal(d.dog.breed, 'malinois');
  assert.ok(templatesFor(lib, 'human').some(([k]) => k === 'l:Sniper'), 'a library agent to start from');
  const c = duplicateAgent(lib, 'Sniper');
  assert.equal(c.name, 'Sniper (copy)');
  assert.equal(lib.indexOf(c), 1, 'beside it');
  assert.deepEqual(c.skills, a.skills);
  c.skills.push('x');
  assert.notDeepEqual(c.skills, a.skills, 'a copy, not the same');
  assert.equal(renameAgent(lib, 'Sniper (copy)', 'Sniper 2'), false, 'taken');
  assert.equal(renameAgent(lib, 'Sniper (copy)', '  '), false, 'empty');
  assert.equal(renameAgent(lib, 'Sniper (copy)', 'Spotter'), true);
  assert.ok(lib.some((q) => q.name === 'Spotter'));
  assert.equal(deleteAgent(lib, 'Spotter'), true);
  assert.equal(deleteAgent(lib, 'Spotter'), false);
  assert.deepEqual(lib.map((q) => q.name), ['Sniper', 'Sniper 2', 'Rex']);
});

test('the new agent dialog: name, then kind and what it starts from; created and saved', () => {
  const S = memory();
  const lib = ensureLibrary(S);
  let made = null;
  const ov = openNewAgent(lib, { storage: S, onCreate: (a) => (made = a) });
  const name = ov.body.querySelector('[data-id="naName"]');
  name.value = 'Night sniper';
  name.dispatch('input');
  const from = ov.body.querySelector('[data-id="naFrom"]');
  assert.ok(from.children.some((o) => o.value === 'p:Sniper'));
  from.value = 'p:Sniper';
  from.dispatch('change');
  ov.body.querySelector('[data-id="naCreate"]').click();
  assert.equal(made.name, 'Night sniper');
  assert.equal(made.kit.primary, 'marksman');
  assert.ok(loadLibrary(S).some((a) => a.name === 'Night sniper'), 'saved');
});

test('an agent picked: its whole definition on the figure (tree, gear, looks, body); edits autosaved to it', () => {
  const S = memory();
  const e = man();
  const shown = [];
  const ui = mountAgentPanel(doc.createElement('div'), { storage: S, delay: 0, selected: () => e, applyAgent, setLooks: (L) => (e.looks = L), onAgent: (A) => shown.push(A.name) });
  const K = ui.select('Knight');
  assert.equal(K.name, 'Knight');
  assert.equal(e.archetype, 'knight');
  assert.equal(e.kit.primary, 'longsword');
  assert.deepEqual(e.skills, presetTree('knight', 'veteran'));
  assert.equal(e.looks.beard, 'full');
  assert.equal(e.body.preset, 'heavy');
  assert.deepEqual(shown, ['Knight'], 'the top bar told');
  assert.equal(loadRigAgent(S), 'Knight', 'kept for the next visit');
  // three humans, three looks
  const sig = () => JSON.stringify([e.kit.primary, e.looks.hair, e.looks.skin, e.body?.preset, e.skills?.length]);
  const k = sig();
  ui.select('Sniper');
  const s = sig();
  ui.select('Foot soldier');
  assert.equal(new Set([k, s, sig()]).size, 3);
  // a change on the figure (his tree), then touch (the stage's onChange): saved to the agent
  e.skills = closeTree([...e.skills, 'rope']);
  ui.touch();
  assert.equal(ui.status(), 'saved');
  assert.ok(loadLibrary(S).find((a) => a.name === 'Foot soldier').skills.includes('rope'), 'autosaved');
  assert.match(ui.agent().name, /Foot soldier/);
  // another man selected (a squad): not his to save
  const other = man({ name: 'Soldier 2', skills: [] });
  const sel = { e: other };
  const ui2 = mountAgentPanel(doc.createElement('div'), { storage: S, delay: 0, selected: () => sel.e, applyAgent });
  ui2.select('Medic');
  const medic = JSON.stringify(loadLibrary(S).find((a) => a.name === 'Medic'));
  sel.e = man({ name: 'Soldier 3', skills: ['swim'] });
  ui2.touch();
  assert.equal(JSON.stringify(loadLibrary(S).find((a) => a.name === 'Medic')), medic, "another man's tree not written to the medic");
});

test("+ Add animation on a skill node: on this agent's tree (saved with him), ▶ shows it; removed again; or for all agents of his kind", () => {
  const S = memory();
  const e = man({ archetype: 'soldier', skills: presetTree('soldier', 'regular') });
  const ui = mountAgentPanel(doc.createElement('div'), { storage: S, delay: 0, selected: () => e, applyAgent });
  ui.select('Sniper');
  let kind = loadKindClips(S);
  const host = doc.createElement('div');
  doc.body.append(host);
  const played = [];
  const ov = openSkillsOverlay(e, {
    host,
    play: (id) => played.push(id),
    label: (id) => id,
    clips: () => [['Moving', [['walk', 'Walk'], ['flyingKick', 'Flying kick']]]],
    nodeClips: (n) => nodeClipsOf({ kind: 'human', nodeClips: e.ownNodeClips }, n, kind),
    addClip: (n, id, scope) => {
      if (scope === 'kind') (kind.human = addNodeClip({ nodeClips: kind.human ?? null }, n, id).nodeClips), saveKindClips(kind, S);
      else e.ownNodeClips = addNodeClip({ nodeClips: e.ownNodeClips }, n, id).nodeClips;
      ui.touch();
    },
    removeClip: (n, id, scope) => {
      if (scope === 'kind') (kind.human = removeNodeClip({ nodeClips: kind.human ?? null }, n, id).nodeClips), saveKindClips(kind, S);
      else e.ownNodeClips = removeNodeClip({ nodeClips: e.ownNodeClips }, n, id).nodeClips;
      ui.touch();
    },
  });
  ov.tree.select('firearms');
  const card = ov.overlay.body.querySelector('[data-id="nodeCard"]');
  assert.equal(card.hidden, false);
  // ▶ one of its own clips on him
  card.querySelector('[data-clip="reload"]').querySelector('[data-id="clipPlay"]').click();
  assert.deepEqual(played, ['reload']);
  // + Add: flying kick on Firearms, his own
  const sel = card.querySelector('[data-id="addClipSel"]');
  sel.value = 'flyingKick';
  card.querySelector('[data-id="addClip"]').click();
  assert.deepEqual(e.ownNodeClips, { firearms: ['flyingKick'] });
  const saved = () => loadLibrary(S).find((a) => a.name === 'Sniper');
  assert.deepEqual(saved().nodeClips, { firearms: ['flyingKick'] }, 'saved with him');
  assert.equal(loadLibrary(S).find((a) => a.name === 'Knight').nodeClips, null, 'not the others');
  const row = card.querySelector('[data-clip="flyingKick"]');
  assert.ok(row, 'listed on the node');
  assert.match(row.textContent, /his own/);
  // he knows it through the skill (ai/skills.js, the animations' cards)
  assert.equal(knows({ skills: ['firearms'], nodeClips: e.ownNodeClips }, 'flyingKick'), true);
  assert.equal(knows({ skills: ['firearms'] }, 'flyingKick'), false);
  assert.equal(clipAllowed('flyingKick', { kind: 'human', skills: ['firearms'], nodeClips: e.ownNodeClips }).allowed, true);
  // in the world too (the man he is placed as)
  assert.deepEqual(agentToMan(saved()).nodeClips, { firearms: ['flyingKick'] });
  // ✕ removed
  row.querySelector('[data-id="clipRemove"]').click();
  assert.equal(e.ownNodeClips, null);
  assert.equal(saved().nodeClips, null, 'and saved so');
  // for all agents of his kind
  sel.value = 'walk';
  ov.overlay.body.querySelector('[data-id="addClipSel"]').value = 'walk';
  const all = ov.overlay.body.querySelector('[data-id="addClipAll"]');
  all.checked = true;
  ov.overlay.body.querySelector('[data-id="addClip"]').click();
  assert.deepEqual(loadKindClips(S), { human: { firearms: ['walk'] } });
  assert.match(ov.overlay.body.querySelector('[data-clip="walk"]').textContent, /all of his kind/);
  assert.deepEqual(mergedNodeClips({ kind: 'human', nodeClips: { swim: ['dive'] } }, loadKindClips(S)), { firearms: ['walk'], swim: ['dive'] });
  // ▶ Show its animations: one after another
  played.length = 0;
  card.querySelector('[data-id="nodeShowAll"]').click();
  assert.equal(played[0], NODES.firearms.acts[0]);
  ov.overlay.close();
  host.remove();
});

test('a period garment of his looks: worn in place of what he is deployed as wears', () => {
  const o = outfitFor({ id: 'soldier', cloth: null }, { garment: 'gentleman', garmentColour: '#ff0000' });
  assert.equal(o.id, 'gentleman');
  assert.deepEqual(o.cloth, [1, 0, 0]);
  assert.deepEqual(outfitFor({ id: 'knight' }, { garment: 'none' }), { id: 'knight' });
});

test('one overlay at a time, of its module and section: switching Rig → Story → Scene → Rig hides what is not active and brings the Rig back as it was', () => {
  const T = new TopBar({});
  doc.body.append(T.el);
  T.setActive('rig');
  const panel = doc.createElement('div');
  T.own('rig', panel);
  setOverlaySection('rig', 'skills');
  const tree = openOverlay({ title: 'Skill tree', dock: 'left' });
  const visible = () => doc.body.querySelectorAll('.ov-back').filter((b) => !b.hidden);
  assert.equal(visible().length, 1);
  // another of the same section: the first one closed (or, stacked, a "← Back" to it)
  const clip = openOverlay({ title: 'New animation', dock: 'left', stack: true });
  assert.equal(visible().length, 1, 'one at a time');
  assert.ok(clip.panel.querySelector('[data-id="ovBack"]'), 'a clear back');
  for (const k of ['story', 'scene']) {
    T.setActive(k);
    assert.equal(visible().length, 0, `${k}: no overlay of the Rig's`);
    assert.equal(panel.hidden, true, `${k}: no panel of the Rig's`);
    assert.equal(T.rows.rig.hidden, true, `${k}: not the Rig's sections`);
    assert.equal(doc.body.dataset.module, k);
  }
  T.setActive('rig');
  assert.equal(visible().length, 1, 'back: what was open');
  assert.equal(visible()[0], clip.back);
  assert.equal(panel.hidden, false);
  // another section of the Rig: its overlays hidden, back again with it
  setOverlaySection('rig', 'hit');
  assert.equal(visible().length, 0);
  setOverlaySection('rig', 'skills');
  assert.equal(visible()[0], clip.back);
  // ← Back: the tree again; Esc (the top one) closes it
  clip.panel.querySelector('[data-id="ovBack"]').click();
  assert.equal(visible()[0], tree.back);
  closeOverlays();
  assert.equal(doc.body.querySelectorAll('.ov-back').length, 0);
  T.el.remove();
});

test('the layout rule: at 1280×720 and 1920×1080, in every section, with or without an overlay, no two panels overlap', () => {
  for (const [w, h] of [[1280, 720], [1920, 1080]])
    for (const section of ['agent', 'looks', 'body', 'skills', 'gear', 'anim', 'hit', ...STRIP_SECTIONS])
      for (const overlay of [false, true])
        for (const [fold, sculpt] of [[false, false], [true, false], [false, true]]) {
          const B = rigBoxes(w, h, { section, overlay, fold, sculpt });
          const list = Object.entries(B).filter(([k, b]) => b && k !== 'view');
          for (let i = 0; i < list.length; i++)
            for (let j = i + 1; j < list.length; j++) assert.ok(!overlaps(list[i][1], list[j][1]), `${w}×${h} ${section}${overlay ? ' +overlay' : ''}${fold ? ' folded' : ''}: ${list[i][0]} over ${list[j][0]}`);
          for (const [k, b] of list) assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= w && b.y + b.h <= h, `${k} on the screen`);
          if (B.strip) assert.ok(B.strip.w >= 200, `${w}: the strip has room (${B.strip.w})`);
          assert.ok(B.view.w >= (sculpt ? 400 : 180), `${w} ${section}${sculpt ? ' sculpting' : ''}: the figure has room (${B.view.w})`);
          assert.ok(!overlaps(B.view, B.left) && !overlaps(B.view, B.right));
          if (sculpt) assert.equal(B.right, null, 'sculpting: the right dock folded away');
        }
  assert.equal(RIG_LAYOUT.bar, 70, 'src/style.css --bar-h');
});

test('an agent changed elsewhere (the assistant’s tools) while the Rig edits him: reload takes it, a later autosave does not write the old one back (PLAN3 FT)', () => {
  const S = memory();
  const e = man();
  const ui = mountAgentPanel(doc.createElement('div'), { storage: S, delay: 0, selected: () => e, applyAgent, setLooks: (L) => (e.looks = L) });
  ui.select('Medic');
  // (a library edit made elsewhere: his hair and his clothes)
  const lib = ensureLibrary(S);
  const i = lib.findIndex((a) => a.name === 'Medic');
  lib[i] = normalizeAgent({ ...lib[i], looks: { ...lib[i].looks, hair: 'long', hairColour: '#c03020' } });
  saveLibrary(lib, S);
  ui.reload();
  // (the stage touches him after an act played: his old looks were saved back over the edit)
  ui.touch();
  const now = loadLibrary(S).find((a) => a.name === 'Medic');
  assert.equal(now.looks.hair, 'long');
  assert.equal(now.looks.hairColour, '#c03020');
  assert.equal(ui.agent().looks.hair, 'long');
});
