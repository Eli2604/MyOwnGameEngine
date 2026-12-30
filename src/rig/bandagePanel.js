/**
 * The bandage editor (FEAT-435, WP-BANDAGE): one block for the Rig's Looks (the Agent tab's 🩹 Bandages group,
 * rig/agentKitPanel.js), the Rig's ▸ Wounds (Test physics › 💥 Hit, rig/rigWorkbenchPanel.js) and human.html's 🩹 tab. Pick the
 * kind (sim/bandages.js BANDAGE_KINDS: a finger's plaster or wrap, the hand, the wrist, the arm, the leg, the torso, the head
 * round the forehead, over an eye, under the chin, a pad over a wound, a sling), its side or finger, its width and turns, its
 * state (clean, bloodied and how far, dirty, wet), on his skin or over his clothes; ➕ Put on (at the kind's own place) or 🎯
 * Click where it goes (the next click on him: operator/bandages.js pickBind and placeBandage: its side, its place along the
 * limb or up the trunk, the finger's segment, the pad's place, the wound under it). The worn ones listed: each one's state,
 * ✕ off; ✕ All off. Saved with the person: his looks' bandages (ai/agents.js normalizeAgent), in the Rig through the agent's
 * autosave (the library) as the rest of his looks; the assistant's bandage sets the same (editor/assistantBandages.js).
 *
 *   BANDAGE_PANEL                         the block's choices (kept while the page lives)
 *   panelEntry(S)                         the entry the choices make (normalized), at the kind's own place
 *   bandageEditor(env)                    the block: env { looks(), setLooks(patch) (patch: { bandages }), pick(cb)? (arms
 *                                         the next click on him: cb({ p, n }) or cb(null): missed), place(kind, at, o)? (an
 *                                         entry from the click: operator/bandages.js placeBandage), redraw()? }
 */
import { BANDAGES, BANDAGE_KINDS, BANDAGE_STATES, DIGITS, normalizeBandage, normalizeBandages, withBandage, withoutBandage, bandageLabel } from '../sim/bandages.js';

export const BANDAGE_PANEL = { kind: 'forearm', side: 'R', finger: 'index', seg: 2, width: null, turns: null, state: 'clean', blood: 0.5, over: false, status: '' };

/** The entry the choices make (normalized): the kind at its own place, its side or finger, its width, turns, state. */
export function panelEntry(S = BANDAGE_PANEL) {
  const K = BANDAGES.kinds[S.kind];
  if (!K) return null;
  return normalizeBandage({
    kind: S.kind,
    side: S.side,
    ...(K.on === 'finger' ? { at: `${S.finger}${S.side}${S.seg}` } : {}),
    ...(S.width != null ? { width: S.width } : {}),
    ...(S.turns != null ? { turns: S.turns } : {}),
    state: S.state,
    ...(S.state === 'bloodied' ? { blood: S.blood } : {}),
    ...(S.over ? { layer: 'over' } : {}),
  });
}

const node = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'dataId') e.dataset.id = v;
    else if (k in e && k !== 'style') e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.filter((x) => x != null));
  return e;
};
const select = (id, opts, value, on, title = '') => node('select', { dataId: id, title, onchange: (ev) => on(ev.target.value) }, ...opts.map(([v, l]) => node('option', { value: v, selected: String(v) === String(value) }, l)));
const row = (label, ...kids) => node('label', { style: 'display:flex;gap:6px;align-items:center;flex-wrap:wrap' }, node('span', { style: 'min-width:70px' }, label), ...kids);

/** The block (see the head of this file). */
export function bandageEditor(env = {}) {
  const S = BANDAGE_PANEL;
  const box = node('div', { dataId: 'bandages', style: 'display:grid;gap:4px' });
  const redraw = () => (env.redraw ? env.redraw() : draw());
  const worn = () => normalizeBandages(env.looks?.()?.bandages) ?? [];
  const put = (list, what) => {
    env.setLooks?.({ bandages: normalizeBandages(list) ?? undefined });
    S.status = what;
    redraw();
  };
  function draw() {
    box.replaceChildren();
    const K = BANDAGES.kinds[S.kind] ?? BANDAGES.kinds.forearm;
    box.append(node('div', { style: 'font-weight:bold' }, '🩹 Bandages'));
    box.append(row('Kind', select('bd-kind', BANDAGE_KINDS.map((k) => [k, BANDAGES.kinds[k].label]), S.kind, (v) => ((S.kind = v), (S.width = S.turns = null), redraw()), 'What it is and where it goes')));
    if (K.on === 'finger') {
      box.append(row('Finger', select('bd-side', [['L', 'Left hand'], ['R', 'Right hand']], S.side, (v) => ((S.side = v), redraw())),
        select('bd-finger', DIGITS.map((d) => [d, d]), S.finger, (v) => ((S.finger = v), redraw())),
        select('bd-seg', [[1, 'its first segment'], [2, 'its second'], [3, 'its tip']], S.seg, (v) => ((S.seg = +v), redraw()))));
    } else if (K.sided) box.append(row('Side', select('bd-side', [['L', 'His left'], ['R', 'His right']], S.side, (v) => ((S.side = v), redraw()))));
    const w = S.width ?? K.width[2], t = S.turns ?? K.turns[2];
    box.append(row('Width', node('input', { type: 'range', dataId: 'bd-width', min: K.width[0], max: K.width[1], step: 0.001, value: w, title: 'How wide it is (m)', onchange: (ev) => ((S.width = +ev.target.value), redraw()) }), node('span', {}, `${Math.round(w * 1000)} mm`)));
    if (K.turns[1] > K.turns[0]) box.append(row('Turns', node('input', { type: 'range', dataId: 'bd-turns', min: K.turns[0], max: K.turns[1], step: 1, value: t, title: 'How many times it goes round', onchange: (ev) => ((S.turns = +ev.target.value), redraw()) }), node('span', {}, String(t))));
    box.append(row('State', select('bd-state', BANDAGE_STATES.map((k) => [k, BANDAGES.states[k].label]), S.state, (v) => ((S.state = v), redraw()), 'Clean, bloodied (spreading from the wound under it), dirty, wet')));
    if (S.state === 'bloodied') box.append(row('Blood', node('input', { type: 'range', dataId: 'bd-blood', min: 0, max: 1, step: 0.05, value: S.blood, title: 'How far the blood has spread from the wound under it', onchange: (ev) => ((S.blood = +ev.target.value), redraw()) })));
    box.append(row('Over clothes', node('input', { type: 'checkbox', dataId: 'bd-over', checked: !!S.over, title: 'Wrapped over his clothes (on his skin it is hidden where his clothes cover it)', onchange: (ev) => ((S.over = ev.target.checked), redraw()) })));
    const btns = node('div', { style: 'display:flex;gap:4px;flex-wrap:wrap' });
    btns.append(node('button', { type: 'button', dataId: 'bd-add', title: 'Put it on at the kind’s own place', onclick: () => {
      const e = panelEntry(S);
      if (e) put(withBandage(worn(), e), `On: ${bandageLabel(e)}.`);
    } }, '➕ Put on'));
    if (env.pick) btns.append(node('button', { type: 'button', dataId: 'bd-pick', title: 'Click on him where it goes: its side, its place, the wound under it', onclick: () => {
      S.status = '🎯 Click on him where it goes…';
      redraw();
      env.pick((at) => {
        if (!at) return void ((S.status = 'Missed him: click on the figure.'), redraw());
        const base = panelEntry(S);
        const e = env.place?.(S.kind, at, { width: base?.width, turns: base?.turns, state: base?.state, blood: base?.blood, layer: base?.layer });
        if (!e) return void ((S.status = 'Not there.'), redraw());
        put(withBandage(worn(), e), `On: ${bandageLabel(e)}.`);
      });
    } }, '🎯 Click where it goes'));
    if (worn().length) btns.append(node('button', { type: 'button', dataId: 'bd-clear', title: 'Take them all off', onclick: () => put(null, 'All off.') }, '✕ All off'));
    box.append(btns);
    worn().forEach((e, i) => {
      box.append(node('div', { style: 'display:flex;gap:4px;align-items:center;flex-wrap:wrap', 'data-bandage': String(i) },
        node('span', { style: 'flex:1' }, bandageLabel(e)),
        select(`bd-${i}-state`, BANDAGE_STATES.map((k) => [k, BANDAGES.states[k].label]), e.state ?? 'clean', (v) => put(worn().map((x, k) => (k === i ? { ...x, state: v } : x)), `${bandageLabel(e)}: ${v}.`)),
        node('button', { type: 'button', dataId: `bd-${i}-off`, title: 'Take it off', onclick: () => put(withoutBandage(worn(), i), `Off: ${bandageLabel(e)}.`) }, '✕')));
    });
    box.append(node('p', { class: 'hint', dataId: 'bd-out', style: 'margin:0;font-size:12px;opacity:.8' }, S.status || 'Saved with him (his looks). Close up its turns, edges and weave; far off a band of colour; none in the far crowd.'));
  }
  draw();
  return box;
}
