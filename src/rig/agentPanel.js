import { MARKINGS, KINDS, UI_KINDS, uiKind, KIND_LABELS, ANIMALS, VEHICLE_TYPES, AGENT_PRESETS, normalizeAgent, describeAgent, ensureLibrary, loadLibrary, saveLibrary, putAgent, squadFromAgents, SQUAD_VEHICLES, renameAgent, newAgent, loadRigAgent, saveRigAgent, templatesFor, saveAsPreset, TRACK_KEYS, normalizeTracking } from '../ai/agents.js';
import { BREEDS } from '../files/creatures.js';
import { SPECIES } from '../files/creatures.js';
import { SQUAD_TREE, squadPreset } from '../ai/squadSkills.js';
import { openOverlay } from '../ui/overlay.js';
import { mountAnimations } from './animations.js';
import { mountBodySection } from './bodyPanel.js';
import { normalizeBody } from '../sim/body.js';
import { mountHandsSection } from './handsPanel.js';
import { mk } from '../ui/dom.js';
import { VOICE_FIELDS, VOICE_KEYS, VOCALS, resolveVoice, normalizeVoice, speechFor, setPlayerVoice } from '../audio/voice.js';
import { voiceSay, playVocal } from '../audio/radio.js';
import { load as loadSettings, save as saveSettings } from '../ui/settings.js';
import { mountKitSection } from './agentKitPanel.js';
import { tackKind } from '../sim/animalTack.js';
import { fail } from '../ui/dialogs.js';
import { RIG_NAV } from './rigWorkbench.js';
import { wearsOf, headOf, oldLooksOff, personChoices, pickPerson } from './rigReferences.js';

/**
 * The Rig's agent (PLAN3 V; the named agents of the Rig's picker): one agent of the library
 * (ai/agents.js: a foot soldier, a knight, a sniper, ...) on the Rig's figure, made in the Rig's
 * sections (the top bar's second row, per kind of agent: rig/stage.js):
 *
 *   Agent    its name (renamed in the library), its kind, notes; the autosave's state; the squad designer;
 *            a human's voice (audio/voice.js: sex, pitch, timbre, age, breath, rasp, loudness, rate, the
 *            speech voice and its language; ▶ to hear it; 🎮 to make it the player's own): drawn in the Rig's ✏️ Clip pane
 *            beside his emotions when o.panes.voice is given (WP-RIGLAYOUT), saved on him as before
 *   Looks    a human's: references only (FEAT-273, rig/rigReferences.js): what he wears (his kit's garments and objects,
 *            each with 📦 Open in Objects; his older looks' clothing, still drawn, with ✕ Take off) and his head as set
 *            (preset, face, hair, beard, skin, age, groom) with 😀 Face… and ✂ Groom… (made on the head), the person he is
 *            (WP-PERSON2: by his name, one of the people picked or 🎲 at random, or none); then the
 *            kit's skin marks and limbs; a dog's breed, size and markings; an animal's species, coat, size, markings; a vehicle's type and paint
 *   Body     a human's skeleton (rig/bodyPanel.js) and 🗿 Sculpt…
 *   Skills   a human's tree (the stage's own section); a dog's tracking, hunting, guarding, search; an animal's hunting
 *
 * Saving: autosave. Every change (here, or on the figure: its tree, gear, body, clips; the stage calls
 * touch()) is written to the agent in the library a moment later; the Agent section says "● Saving…",
 * then "✓ Saved". An agent selected (select(name): the picker) is loaded onto the figure whole
 * (o.applyAgent: tree, gear, looks, body, clips his way, the clips added to his tree).
 *
 * mountAgentPanel(el, { panes: { looks, body, skills } (the sections' elements; else all in el),
 *   selected: () => the rig's selected human, applyAgent(e, A), setLooks(looks), body(), setBody(B), openObject(id) (📦 Objects),
 *   openFace(A) (the sculpt mode's Face tab), openTab(t), panes.voice (his voice's host: the Rig's ✏️ Clip pane, WP-RIGLAYOUT),
 *   openVoice() (the agent item's 🎙 Voice… button: that pane opened),
 *   anatomy(m), anatomyMode(), openSculpt(), openAnims(), placeSquad(node), openGroups(A) (the 👥 Groups
 *   module: the squad designer's place now), onAgent(A) (the selection
 *   changed: the top bar's label, the sections for its kind), storage, delay (ms; 0: at once) })
 *   → { refresh, refreshSummary, refreshBody, agent(), save(), select(name), touch(), library(), status() }
 */
export function mountAgentPanel(el, o) {
  const storage = o.storage ?? globalThis.localStorage;
  const lib = ensureLibrary(storage);
  // (the names it has read or written: one in the kept library that is not among them was put there elsewhere since, the
  // assistant's newAgent, the look bench's agent (editor.js benchFigure); an autosave of this copy keeps it, not writes over it)
  let known = new Set(lib.map((a) => a.name));
  // (WP-RIGLAYOUT: voice, his voice's host: the Rig's ✏️ Clip pane, beside his emotions and the soundtrack)
  const panes = { looks: o.panes?.looks ?? el, body: o.panes?.body ?? el, skills: o.panes?.skills ?? el, gear: o.panes?.gear ?? el, voice: o.panes?.voice ?? el };
  const split = !!o.panes;
  let current = null; // (its name in the library)
  let A = normalizeAgent({ name: 'Soldier' });
  let bound = null; // (the man it is on: only his changes are saved to it)
  let bodyUI = null;
  let handsBodyUI = null; // (WP-HANDSPLIT: the Body pane's hands, his body.hands)
  let kitUIs = []; // (the kit sections: rig/agentKitPanel.js; gear in Gear & loadout, skin and limbs in Looks)
  let pending = null;
  /** The library's copy of the agent edited here as last read or written (reload: an edit made elsewhere told apart). */
  let seen = null;
  // (an edit made elsewhere just taken by reload: his figure still shows the old one until he is selected again, so a
  // save asked for in between would write the old kit back over it; two of the assistant's kitItem calls in a row)
  let taken = false;
  let state = 'none';
  const delay = o.delay ?? 300;
  const field = (label, input) => {
    const r = mk('label', 'sl ag');
    r.append(mk('span', null, label), input);
    return r;
  };
  const inp = (type, value, on) => {
    const i = document.createElement('input');
    i.type = type;
    // (a range's own bounds first, else its value is clamped to 0..100 in steps of 1: 0.45 became 0)
    if (type === 'range') Object.assign(i, { min: -1e9, max: 1e9, step: 'any' });
    if (type === 'checkbox') i.checked = !!value;
    else i.value = value;
    i.addEventListener(type === 'range' || type === 'text' || type === 'color' ? 'input' : 'change', () => on(type === 'checkbox' ? i.checked : type === 'range' ? +i.value : i.value));
    return i;
  };
  const sel = (opts, value, on) => {
    const s = document.createElement('select');
    for (const v of opts) {
      const [k, label] = Array.isArray(v) ? v : [v, v];
      s.add(new Option(label, k, false, k === value));
    }
    s.value = value;
    s.addEventListener('change', () => on(s.value));
    return s;
  };
  const head = (to, text) => to.append(mk('div', 'lab', text));
  const btn = (label, fn, title = '', cls = '', id = '') => {
    const x = mk('button', cls, label);
    x.type = 'button';
    x.title = title;
    if (id) x.dataset.id = id;
    x.addEventListener('click', fn);
    return x;
  };
  /** The figure's own (its archetype, kit, tree, body, clips his way), with this agent's name, kind, notes and looks. */
  const fromFigure = () => {
    const e = o.selected?.();
    if (!e || A.kind !== 'human') return normalizeAgent(A);
    return normalizeAgent({ ...A, archetype: e.archetype ?? A.archetype, skill: e.skill ?? A.skill, role: e.role ?? A.role, kit: e.kit ? { ...e.kit } : A.kit, skills: e.skills ?? null, anim: e.anim ?? null, body: e.body ?? null, nodeClips: 'ownNodeClips' in e ? e.ownNodeClips : A.nodeClips, looks: { ...A.looks }, props: 'props' in e ? e.props : A.props });
  };
  const show = () => {
    if (A.kind === 'human') o.setLooks?.({ ...A.looks });
  };
  /* ---------- the autosave ---------- */
  const statusEl = mk('div', 'agStatus');
  statusEl.dataset.id = 'agentStatus';
  function drawStatus() {
    statusEl.className = 'agStatus ' + state;
    statusEl.textContent =
      state === 'saving' ? `● Saving “${A.name}”…` : state === 'saved' ? `✓ Saved: “${A.name}” (every change is kept in the library at once)` : state === 'failed' ? '⚠ Not saved: this browser would not keep it (storage off or full)' : 'Not an agent of the library: pick one in the 🦴 Rig picker, or keep this one as a new agent';
  }
  function save() {
    clearTimeout(pending);
    pending = null;
    if (o.selected?.() && bound && o.selected() !== bound && A.kind === 'human') return A.name; // (another man selected: not his)
    const next = A.kind === 'human' ? fromFigure() : normalizeAgent(A);
    A = next;
    const i = lib.findIndex((q) => q.name === (current ?? A.name));
    if (i >= 0) lib[i] = next;
    else putAgent(lib, next);
    current = next.name;
    seen = JSON.stringify(next);
    // (the agents put in the library elsewhere since this copy was read: kept, not written over by it; the look bench's
    // agent was lost so, an autosave of the agent shown at the page's start landing between its save and its pick)
    for (const a of loadLibrary(storage)) if (!known.has(a.name) && !lib.some((q) => q.name === a.name)) lib.push(a);
    known = new Set(lib.map((a) => a.name));
    state = saveLibrary(lib, storage) ? 'saved' : 'failed';
    saveRigAgent(current, storage);
    drawStatus();
    return A.name;
  }
  /** Something changed (here or on the figure): saved a moment later. */
  function touch() {
    if (!current) return;
    if (o.selected?.() && bound && o.selected() !== bound && A.kind === 'human') return;
    // (nothing changed: nothing to save; the stage calls this after every act played)
    const cur = lib.find((q) => q.name === current);
    if (cur && state !== 'saving' && JSON.stringify(cur) === JSON.stringify(A.kind === 'human' ? fromFigure() : normalizeAgent(A))) return;
    state = 'saving';
    drawStatus();
    clearTimeout(pending);
    if (!delay) return void save();
    pending = setTimeout(save, delay);
  }
  /** An agent of the library onto the figure, whole; it is the one edited from now on. */
  function select(name) {
    const a = lib.find((q) => q.name === name);
    if (!a) return null;
    clearTimeout(pending);
    if (state === 'saving' && !(taken && name === current)) save();
    taken = false;
    A = normalizeAgent(JSON.parse(JSON.stringify(a)));
    seen = JSON.stringify(a);
    current = A.name;
    saveRigAgent(current, storage);
    const e = o.selected?.();
    bound = e ?? null;
    if (e && A.kind === 'human') o.applyAgent?.(e, A);
    show();
    state = 'saved';
    draw();
    o.onAgent?.(A);
    return A;
  }
  /* ---------- the sections ---------- */
  function drawAgent() {
    el.replaceChildren();
    head(el, 'Agent');
    const name = inp('text', A.name, () => {});
    name.dataset.id = 'agentName';
    name.addEventListener('change', () => {
      const n = name.value.trim();
      if (!n || n === A.name) return;
      if (current && !renameAgent(lib, current, n)) {
        name.value = A.name;
        statusEl.textContent = `⚠ “${n}”: that name is taken`;
        return;
      }
      A.name = n;
      if (current) current = n;
      touch();
      o.onAgent?.(A);
    });
    el.append(field('Name', name));
    el.append(field('Kind', sel(UI_KINDS.map((k) => [k, KIND_LABELS[k]]), uiKind(A.kind), (v) => ((A = normalizeAgent({ ...A, kind: v })), touch(), draw(), o.onAgent?.(A)))));
    const notes = document.createElement('textarea');
    notes.value = A.notes ?? '';
    notes.rows = 3;
    notes.dataset.id = 'agentNotes';
    notes.placeholder = 'Who he is, what he is for';
    notes.addEventListener('input', () => ((A.notes = notes.value), touch()));
    el.append(field('Notes', notes));
    // (his companion animal at heel: a dog, a cat... walking with him; the Rig shows it beside him)
    if (A.kind === 'human') {
      const opts = [['', 'None'], ...lib.filter((q) => q.kind === 'dog' || q.kind === 'animal').map((q) => [`agent:${q.name}`, `${q.name} (an agent)`]), ...Object.keys(BREEDS).map((k) => [`dog:${k}`, `Dog: ${BREEDS[k].label ?? k}`]), ...ANIMALS.map((k) => [`sp:${k}`, `${SPECIES[k].label}`])];
      const setComp = (pick, side, link) => {
        // (its link to him: at heel, on a leash, running free; FEAT-481 sim/animalLink.js)
        const l = link ?? A.companion?.link;
        A.companion = pick ? { pick, side: side ?? A.companion?.side ?? 'left', ...(l && l !== 'heel' ? { link: l } : {}) } : undefined;
        if (!pick) delete A.companion;
        touch();
        draw();
        o.onAgent?.(A);
      };
      const cs = sel(opts, A.companion?.pick ?? '', (v) => setComp(v));
      cs.dataset.id = 'agentCompanion';
      el.append(field('Companion (at heel)', cs));
      if (A.companion) {
        const ss = sel([['left', 'On his left'], ['right', 'On his right']], A.companion.side, (v) => setComp(A.companion.pick, v));
        ss.dataset.id = 'agentCompanionSide';
        el.append(field('Its side', ss));
        const ls = sel([['heel', 'At heel'], ['leash', 'On a leash (from his hand)'], ['free', 'Running free about him']], A.companion.link ?? 'heel', (v) => setComp(A.companion.pick, A.companion.side, v));
        ls.dataset.id = 'agentCompanionLink';
        el.append(field('With him', ls));
      }
    }
    el.append(mk('div', 'muted', A.kind === 'human' ? describeAgent(A) : `A ${describeAgent(A)}: on its own figure here, as the world draws it`));
    // (WP-RIGLAYOUT, the user: voice "make[s] more sense to have in the clip and soundtrack and with emotions": drawn in
    // the Clip pane when given (o.panes.voice), a note and its button here; saved on the agent as before, A.voice)
    if (panes.voice !== el) panes.voice.replaceChildren();
    if (A.kind === 'human' && panes.voice !== el) {
      drawVoice(panes.voice);
      el.append(mk('p', 'hint', RIG_NAV.text.voiceMoved));
      if (o.openVoice) el.append(btn(RIG_NAV.text.voiceOpen, () => o.openVoice(), 'His voice: in the ✏️ Clip pane (the sub navigation), beside his emotions and the soundtrack', '', 'agentVoiceOpen'));
    } else if (A.kind === 'human') drawVoice(el);
    // (the kit's Looks part is mounted in drawLooks: skin, scars, tattoos and limbs; an animal's gear: cloth and bags)
    if (split) panes.gear.replaceChildren();
    if (A.kind === 'human') mountKit(panes.gear, split ? 'gear' : undefined);
    else if (A.kind === 'dog' || A.kind === 'animal') mountKit(panes.gear, 'animal');
    else if (split) panes.gear.append(mk('div', 'lab', 'Gear & loadout'), mk('p', 'hint', 'Gear & loadout is for humans and animals (cloth, bags).'));
    drawStatus();
    el.append(statusEl);
    const row = mk('div', 'row');
    if (!current) row.append(btn('💾 Keep as a new agent', () => { const n = newAgent(lib, { name: A.name, kind: A.kind }); current = A.name = n.name; bound = o.selected?.() ?? null; save(); draw(); o.onAgent?.(A); }, 'Into the library under its name', '', 'agentKeep'));
    // (FEAT-247 (2): kept as a preset of the user's, offered when a new agent is made: ai/agents.js saveAsPreset)
    row.append(btn('⭐ Save as preset', () => { const n = saveAsPreset(A); statusEl.textContent = n ? `⭐ Saved as the preset “${n}”: New agent offers it` : '⚠ Not saved: this browser would not keep it'; }, 'Kept as a preset of yours: 🦴 Rig ▾ New agent offers it to start from', '', 'agentSavePreset'));
    if (A.kind !== 'human') row.append(btn('🎬 Its clips', animsOf, 'What it does in the world', ''));
    // (the squad designer moved to the 👥 Groups module: its members, formation, tactics; in the editor this opens it there)
    row.append(btn(o.openGroups ? '👥 New group with it…' : '🪖 Squad designer…', () => (o.openGroups ? o.openGroups(A) : squadDesigner(lib, o)), o.openGroups ? `A new squad in 👥 Groups with ${A.name || 'it'} its first member (members, formation, tactics), placed in the world` : 'A squad of agents from the library: placed in the world', '', 'openGroups'));
    el.append(row);
    el.append(mk('p', 'hint', 'New and open agents: 🦴 Rig ▾ (File); duplicate, rename and delete the one shown: the second row.'));
  }
  /** A kit section (rig/agentKitPanel.js): gear in Gear & loadout, looks (skin, limbs) in Looks. */
  function mountKit(host, part) {
    if (!host) return;
    const ui = mountKitSection(host, {
      part,
      kit: () => (o.kit?.() ?? A.kit ?? {}),
      setKit: (k) => {
        if (o.setKit) o.setKit(k);
        else A.kit = k;
        touch();
      },
      looks: () => A.looks,
      setLooks: (L) => {
        A.looks = { ...L };
        show();
        touch();
      },
      body: () => (o.selected?.() ? o.body?.() ?? A.body : A.body),
      setBody: (B) => {
        A.body = B;
        o.setBody?.(B);
        touch();
      },
      skills: () => o.selected?.()?.skills ?? A.skills ?? null,
      fitness: () => o.selected?.()?.fitness ?? 0.5,
      stats: () => o.kitStats?.() ?? null,
      openSculpt: o.openSculpt ? () => o.openSculpt() : null,
      openTab: o.openTab ?? null,
      // (a dog's or a horse's tack offered by its kind: FEAT-461, sim/animalTack.js)
      creature: () => (A.kind === 'dog' ? 'dog' : A.kind === 'animal' ? tackKind({ species: A.animal?.species }) : null),
    });
    kitUIs.push(ui);
  }
  /**
   * His voice (audio/voice.js): each field his own once moved (else his body's and his name's: shown as
   * "auto"); the speech voice by language and name; ▶ a line spoken and each vocal sound; ↺ back to his
   * body's; 🎮 the player's own voice from now on (ui/settings.js voice).
   */
  function drawVoice(to) {
    head(to, 'Voice');
    const box = mk('div', 'agVoice');
    box.dataset.id = 'agentVoice';
    to.append(box);
    const whole = () => resolveVoice(A.voice, { body: o.selected?.() ? o.body?.() ?? A.body : A.body, looks: A.looks, seed: A.name });
    const set = (k, v) => {
      A.voice = normalizeVoice({ ...(A.voice ?? {}), [k]: v });
      touch();
    };
    const draw = () => {
      box.replaceChildren();
      const V = whole();
      for (const k of VOICE_KEYS) {
        const F = VOICE_FIELDS[k];
        const own = A.voice && k in A.voice;
        let row = null;
        const i = Object.assign(inp('range', V[k], (v) => (set(k, v), ((row?.firstChild ?? row?.children?.[0]) || {}).textContent = F.label)), { min: F.min, max: F.max, step: F.step });
        i.value = V[k];
        i.dataset.voice = k;
        box.append((row = field(`${F.label}${own ? '' : ' (auto)'}`, i)));
      }
      // the speech voice: its language and its name (the browser's voices; '' chosen by sex, language, seed)
      const ss = globalThis.speechSynthesis;
      const voices = ss?.getVoices?.() ?? [];
      const langs = [...new Set(voices.map((v) => v.lang).filter(Boolean))].sort();
      const ls = sel([['', 'English (auto)'], ...langs.map((l) => [l, l])], V.lang ?? '', (v) => {
        A.voice = normalizeVoice({ ...(A.voice ?? {}), lang: v || undefined, speech: undefined });
        touch();
        draw();
      });
      ls.dataset.voice = 'lang';
      box.append(field('Accent / language', ls));
      const pool = voices.filter((v) => !V.lang || String(v.lang).toLowerCase().startsWith(V.lang.toLowerCase()));
      const picked = speechFor(V, voices).voice?.name ?? '';
      const vs = sel([['', `Auto${picked ? ` (${picked})` : ''}`], ...pool.map((v) => [v.name, `${v.name} · ${v.lang}`])], V.speech ?? '', (v) => set('speech', v || undefined));
      vs.dataset.voice = 'speech';
      box.append(field('Speech voice', vs));
      if (!voices.length && ss && !draw.waited) {
        draw.waited = true;
        ss.addEventListener?.('voiceschanged', () => draw(), { once: true });
      }
      const row = mk('div', 'row');
      row.append(btn('▶ Speak', () => voiceSay(A.notes?.trim()?.split(/[.!?]/)[0] || `I am ${A.name}. Ready when you are.`, whole()), 'A line in his voice (the browser’s speech: its voice, his pitch and rate)', '', 'voiceSpeak'));
      const kinds = sel(VOCALS.map((k) => [k, k]), drawVoice.kind ?? 'shout', (v) => (drawVoice.kind = v));
      kinds.dataset.voice = 'vocal';
      row.append(kinds, btn('▶', () => playVocal(kinds.value, whole()), 'The vocal sound in his voice (the formant synthesiser: audio/voice.js)', '', 'voiceVocal'));
      row.append(btn('↺', () => ((A.voice = null), touch(), draw()), "Back to his body's voice (every field auto)", '', 'voiceReset'));
      row.append(btn('🎮 My voice', () => {
        const s = loadSettings();
        s.voice = normalizeVoice({ ...whole(), seed: undefined });
        saveSettings(s);
        setPlayerVoice(s.voice);
        statusEl.textContent = `🎮 ${A.name}'s voice is yours now (your shouts, your cough, your lines)`;
      }, "Make this the voice of the player's own character", '', 'voiceMine'));
      box.append(row);
    };
    draw();
  }
  /** Its animations (not a human: a list of what it does in the world; not played on this stage). */
  function animsOf() {
    if (A.kind === 'human') return o.openAnims?.();
    // (the Rig: its clips on its own figure, the Animations section; rig/standIn.js)
    if (o.showAnims) return o.showAnims(A);
    return openOverlay({
      title: `Clips: ${A.name}`,
      subtitle: `What a ${describeAgent(A)} does (in the world: this stage shows the humans)`,
      wide: true,
      host: o.host ?? null,
      mount: (body) => mountAnimations(body, A, () => {}),
    });
  }
  function drawLooks(to) {
    if (split) {
      to.replaceChildren();
      kitUIs = kitUIs.filter((u) => u.el.parentNode !== to);
    }
    const ch = () => touch();
    if (A.kind === 'human') {
      // FEAT-273: what he wears and how his head looks, shown as references to where each is made (never edited in two
      // places): his garments and kit are 📦 objects (made in Objects, chosen and fitted in Gear & loadout); his face,
      // hair, beard, skin and age are made on the head (😀 Face, ✂ Groom). His older looks are kept and still drawn.
      const TX = RIG_NAV.text;
      // (WP-RIGLAYOUT2: each block marked for the close-ups by region, rigLayout.json closeUp keys: tag:… on the block,
      // wear:<slot> on a wears row, head:<key> on a head row; rig/closeUp.js closeUpCss hides those not in the region)
      const tag = (id) => to.lastElementChild && (to.lastElementChild.dataset.closeup = id);
      head(to, TX.wearsHead);
      tag('wearsHead');
      const wl = mk('div', 'rigRefs');
      wl.dataset.id = 'rigWears';
      for (const [i, w] of wearsOf(A).entries()) {
        const row = mk('div', 'row');
        row.dataset.wear = String(i);
        if (w.slot) row.dataset.wearSlot = w.slot;
        row.append(mk('span', w.old ? 'muted' : null, w.old ? `${w.label} (${TX.oldLooks})` : w.label));
        if (w.object && o.openObject) row.append(btn(TX.openObjects, () => o.openObject(w.object), `${w.object}: its cloth, colour and pattern, made in Objects`, '', 'openObject'));
        if (w.old) row.append(btn(TX.takeOff, () => ((A.looks = oldLooksOff(A.looks, w.old)), show(), ch(), drawLooks(to)), 'Off him (back to what he is deployed as wears)', '', 'takeOff-' + w.old));
        wl.append(row);
      }
      to.append(wl);
      if (o.openTab) {
        const gb = mk('div', 'row');
        gb.append(btn(TX.openGear, () => o.openTab('gear'), 'His garments, armour and kit: chosen and fitted on him', '', 'openGear'));
        to.append(gb);
        tag('openGear');
      }
      head(to, TX.headHead);
      tag('headHead');
      const hl = mk('div', 'rigRefs');
      hl.dataset.id = 'rigHead';
      for (const r of headOf(A)) {
        const row = mk('div', 'row');
        row.dataset.head = r.key;
        row.append(mk('span', null, `${r.label}: ${r.value}`));
        hl.append(row);
      }
      to.append(hl);
      // (WP-PERSON2, FEAT-291: the person he is: every figure one by his name by default, one of the rules' people picked (its
      // sex, skin, hair, beard and age written into his looks, its face, marks and stubble by its number), or none)
      const pc = personChoices(A, o.selected?.()?.name);
      const ps = sel(pc.options, pc.value, (v) => ((A.looks = pickPerson(A.looks, v)), show(), ch(), drawLooks(to)));
      ps.dataset.id = 'personPick';
      ps.title = pc.now;
      to.append(field(TX.person ?? 'Person', ps));
      tag('person');
      const pr = mk('div', 'row');
      pr.append(btn(TX.personRoll ?? '🎲 Another person', () => {
        const n = pc.options.length - 2, cur = Number.isInteger(A.looks?.person) ? A.looks.person : -1;
        const v = (cur + 1 + Math.floor(Math.random() * Math.max(1, n - 1))) % n;
        A.looks = pickPerson(A.looks, String(v));
        show();
        ch();
        drawLooks(to);
      }, 'One of the people at random: its sex, skin, hair, beard and age into his looks; its face, moles, scars and stubble by its number', '', 'personRoll'));
      to.append(pr);
      tag('person');
      const hb = mk('div', 'row');
      if (o.openFace) hb.append(btn(TX.openFace, () => o.openFace(A), 'His head preset, face, skin and age: the sculpt mode’s Face tab', '', 'openFace'));
      to.append(hb);
      tag('openFace');
      // (his hair, beard, brows and body hair: the same ✂ Groom… as a dog's or an animal's coat; the sculpt mode's Groom tab)
      if (groomButton(to)) tag('groom');
      // (FEAT-378 WP-HANDSPLIT: his nails and their polish, his looks.hands, rig/handsPanel.js; the fingers and fat in Body)
      mountHandsSection(to, {
        part: 'looks',
        get: () => A.looks?.hands ?? null,
        set: (h) => {
          A.looks = { ...A.looks, hands: h ?? undefined };
          if (!h) delete A.looks.hands;
          show();
          ch();
        },
      });
      if (split) mountKit(to, 'looks');
    } else if (A.kind === 'dog' || A.kind === 'animal') {
      // (a dog is an animal: one list of breeds, the dog breeds and the animals' species)
      const isDog = A.kind === 'dog';
      head(to, 'Looks (its breed or species: drawn in the world)');
      const breedVal = isDog ? `dog:${A.dog.breed}` : `sp:${A.animal.species}`;
      const breeds = [
        { group: 'Dogs' },
        ...Object.keys(BREEDS).map((k) => [`dog:${k}`, `Dog · ${BREEDS[k].label ?? k}`]),
        { group: 'Animals' },
        ...ANIMALS.map((k) => [`sp:${k}`, SPECIES[k].label]),
      ];
      const pickBreed = (v) => {
        const kept = isDog ? { size: A.dog.size, markings: A.dog.markings, groom: A.dog.groom } : { size: A.animal.size, markings: A.animal.markings, groom: A.animal.groom };
        if (v.startsWith('dog:')) A = normalizeAgent({ ...A, kind: 'dog', dog: { breed: v.slice(4), ...kept }, animal: null });
        else A = normalizeAgent({ ...A, kind: 'animal', animal: { species: v.slice(3), coat: 'auto', ...kept }, dog: null });
        ch();
        draw();
        o.onAgent?.(A);
      };
      const breed = sel(breeds, breedVal, pickBreed);
      breed.dataset.id = 'animalBreed';
      to.append(field('Breed', breed));
      if (!isDog) to.append(field('Coat', sel(['auto', ...SPECIES[A.animal.species].coats], A.animal.coat, (v) => ((A.animal.coat = v), ch()))));
      const size = isDog ? A.dog.size : A.animal.size;
      to.append(field('Size', Object.assign(inp('range', size, (v) => (isDog ? (A.dog.size = v) : (A.animal.size = v), ch())), { min: isDog ? 0.6 : 0.7, max: 1.3, step: 0.05 })));
      to.append(field('Markings', sel(MARKINGS, isDog ? A.dog.markings : A.animal.markings, (v) => (isDog ? (A.dog.markings = v) : (A.animal.markings = v), ch()))));
      head(to, 'Looks · Hair & fur');
      groomButton(to);
    } else {
      head(to, 'Looks');
      to.append(field('Type', sel(Object.entries(VEHICLE_TYPES).map(([k, V]) => [k, V.label]), A.vehicle.type, (v) => ((A.vehicle.type = v), ch(), draw()))));
      if (VEHICLE_TYPES[A.vehicle.type].paint) to.append(field('Paint', inp('color', A.vehicle.paint, (v) => ((A.vehicle.paint = v), ch()))));
    }
  }
  /**
   * ✂ Groom…: the same for every kind with hair or fur (one place: Looks · Hair & fur): a man's hair, beard,
   * brows and body hair (the sculpt mode's Groom tab), a dog's or an animal's coat (on its figure; rig/groomPanel.js;
   * sim/groom.js). Comb, cut, grow, thin, clump, curl, paint.
   */
  function groomButton(to) {
    if (!o.openGroom) return false;
    const b = mk('button');
    b.type = 'button';
    b.textContent = '✂ Groom…';
    b.title = A.kind === 'human' ? 'His hair, beard, brows and body hair brushed on him: comb, cut, grow, thin, clump, curl, paint' : 'Its coat brushed on it: comb, cut, grow, thin, clump, curl, paint, markings';
    b.dataset.id = 'openGroom';
    b.addEventListener('click', () => o.openGroom(A));
    const g = A.kind === 'human' ? A.looks?.groom : (A.kind === 'dog' ? A.dog : A.animal)?.groom;
    const base = A.kind === 'human' ? 'his style’s' : A.kind === 'dog' ? 'its breed’s coat' : 'its species’ coat';
    to.append(field(g ? `Groom (${g.cells ? 'brushed' : 'regions'})` : `Groom (${base})`, b));
    return true;
  }
  function drawBody(to) {
    if (split) to.replaceChildren();
    bodyUI = handsBodyUI = null;
    if (A.kind !== 'human') return;
    head(to, "Body (his skeleton: his height is his bones')");
    bodyUI = mountBodySection(to, {
      get: () => (o.selected?.() ? o.body?.() ?? null : A.body),
      set: (B) => ((A.body = B), o.setBody?.(B), touch()),
      // (the sculpt mode: rig/sculptPanel.js, on the stage's selected man)
      sculpt: o.openSculpt ? () => o.openSculpt() : null,
    });
    // (FEAT-378: his hands sculpted, rig/handsPanel.js. WP-HANDSPLIT: their anatomy, the fingers and the fat, kept with his body
    // (body.hands: it follows his build); the nails and polish in Looks)
    const bodyNow = () => (o.selected?.() ? o.body?.() ?? null : A.body);
    handsBodyUI = mountHandsSection(to, {
      part: 'body',
      get: () => bodyNow()?.hands ?? null,
      set: (h) => {
        const B = normalizeBody({ ...(bodyNow() ?? A.body ?? {}), hands: h ?? undefined });
        A.body = B;
        o.setBody?.(B);
        // (the skeleton's section keeps the body's other parts: told of the hands)
        bodyUI?.refresh?.();
        touch();
      },
    });
  }
  function drawSkills(to) {
    if (split) to.replaceChildren();
    if (A.kind === 'dog') {
      head(to, 'Skills');
      for (const k of ['tracking', 'hunting', 'guarding', 'search']) to.append(field(k[0].toUpperCase() + k.slice(1), Object.assign(inp('range', A.dog[k], (v) => ((A.dog[k] = v), touch())), { min: 0, max: 1, step: 0.05 })));
    } else if (A.kind === 'animal' && SPECIES[A.animal.species].bite) {
      head(to, 'Skills');
      to.append(field('Hunts (stalks a man)', inp('checkbox', A.animal.hunts, (v) => ((A.animal.hunts = v), touch()))));
    }
    if (A.kind === 'human' || A.kind === 'dog' || A.kind === 'animal' || A.kind === 'creature') drawTracking(to);
  }
  /**
   * Its own tracking (WP-TRACK2; sim/tracking.js signSkill): how well it reads each sign source (and casts round for a
   * lost trail), over what its kind or its skill tree's Tracking gives it. 'auto': its kind's or tree's.
   */
  function drawTracking(to) {
    head(to, 'Tracking (its own, over its tree\'s or kind\'s)');
    const LV = [['auto', 'auto'], ['0', '0 (not)'], ['0.25', '0.25'], ['0.5', '0.5'], ['0.75', '0.75'], ['1', '1 (a master)']];
    for (const k of TRACK_KEYS) {
      const v = A.tracking?.[k];
      const s = sel(LV, v == null ? 'auto' : String(v), (x) => {
        const t = { ...(A.tracking ?? {}) };
        if (x === 'auto') delete t[k];
        else t[k] = +x;
        // (a new copy: the one saved last is the library's own object, and a change in place would look unchanged to touch)
        const trk = normalizeTracking(t);
        A = { ...A };
        if (trk) A.tracking = trk;
        else delete A.tracking;
        touch();
      });
      s.dataset.id = 'trk_' + k;
      if (v != null && !LV.some(([q]) => q === String(v))) s.add(new Option(String(v), String(v), true, true));
      to.append(field(k === 'cast' ? 'Casts for a lost trail' : k[0].toUpperCase() + k.slice(1), s));
    }
  }
  function draw() {
    drawAgent();
    drawLooks(panes.looks);
    drawBody(panes.body);
    drawSkills(panes.skills);
  }
  // the one selected last time (else the first of the library's humans)
  const first = loadRigAgent(storage);
  const start = lib.find((a) => a.name === first) ?? null;
  if (start) {
    A = normalizeAgent(start);
    current = A.name;
    state = 'saved';
  }
  draw();
  return {
    refresh: draw,
    refreshSummary: () => {},
    refreshBody: () => (bodyUI?.refresh(), handsBodyUI?.refresh()),
    /** The kit section drawn again (his kit changed on the figure: the Gear tab, a preset). */
    refreshKit: () => kitUIs.forEach((u) => u.refresh()),
    agent: () => A,
    /** (FEAT-435) Fields of his looks set (undefined: taken out), on him at once, kept (the autosave): the Wounds block's bandages. */
    setLooks(patch = {}) {
      const L = { ...(A.looks ?? {}), ...patch };
      for (const [k, v] of Object.entries(patch)) if (v === undefined) delete L[k];
      A.looks = L;
      show();
      touch();
      kitUIs.forEach((u) => u.refresh());
      return A.looks;
    },
    /**
     * One not of the library shown and edited (a breed, a species, a vehicle or a rigged object picked in the
     * Rig's lists, a squad's member): its looks, skills, groom; "💾 Keep as a new agent" puts it in the library.
     */
    show(a) {
      clearTimeout(pending);
      if (state === 'saving') save();
      A = normalizeAgent(JSON.parse(JSON.stringify(a)));
      current = null;
      bound = null;
      state = 'none';
      draw();
      o.onAgent?.(A);
      return A;
    },
    current: () => current,
    save,
    select,
    touch,
    library: () => lib,
    status: () => state,
    /** The library changed elsewhere (the top bar's picker: new, rename, delete): read again. */
    reload() {
      const L = ensureLibrary(storage);
      lib.splice(0, lib.length, ...L);
      known = new Set(lib.map((a) => a.name));
      if (current && !lib.some((a) => a.name === current)) (current = null), (state = 'none');
      else if (current) {
        // (the agent edited here changed elsewhere, the assistant's tools: taken again, so that a later autosave of the
        // old one does not write it back over that edit; PLAN3 FT, a dart cut by editGarment undone a moment later)
        const now = lib.find((a) => a.name === current);
        if (JSON.stringify(now) !== seen) {
          clearTimeout(pending);
          pending = null;
          A = normalizeAgent(JSON.parse(JSON.stringify(now)));
          seen = JSON.stringify(now);
          taken = true;
          if (state === 'saving') state = 'saved';
        }
      }
      draw();
    },
    /**
     * Its groom set (sim/groom.js; the Groom tab, a stand-in's): a man's in his looks (with his style, base: his
     * looks), a dog's or an animal's with it (base: { breed } or { coat }); saved a moment later.
     */
    setGroom(g, base = null) {
      if (A.kind === 'human') {
        // (his head's looks made on the head, FEAT-273: the Groom's style, hair colour; the Face tab's skin and age)
        const hd = Object.fromEntries(RIG_NAV.looks.head.filter((k) => base?.[k] != null).map((k) => [k, base[k]]));
        A.looks = { ...A.looks, ...hd, groom: g ?? undefined };
        if (!g) delete A.looks.groom;
        // (his face as sculpted, the sculpt mode's 😀 Face tab: sim/faceSculpt.js; none: the base face)
        if (base && 'face' in base) {
          if (base.face) A.looks.face = base.face;
          else delete A.looks.face;
        }
      } else if (A.kind === 'dog') A.dog = { ...A.dog, ...(base?.breed ? { breed: base.breed } : {}), groom: g ?? null };
      else if (A.kind === 'animal') A.animal = { ...A.animal, ...(base?.coat ? { coat: base.coat } : {}), groom: g ?? null };
      touch();
    },
    /** Which sections this agent's kind has (the top bar's second row). */
    sections: () => sectionsFor(A.kind),
  };
}

/** The Rig's sections for an agent's kind (the top bar's second row: rig/stage.js shows these tabs). */
export function sectionsFor(kind) {
  // (one order for every non-human kind: Agent, Looks, Skills, Gear & loadout, Clips, Hit zones; a human adds Body)
  if (kind === 'dog' || kind === 'animal' || kind === 'vehicle' || kind === 'rigged' || kind === 'creature') return ['agent', 'looks', 'skills', 'gear', 'anim', 'hit'];
  // (a rig of a rig file with no figure of its own, WP-F: what it is, its clips and its hit zones; the rest is its workbench's)
  if (kind === 'rigItem') return ['agent', 'anim', 'hit'];
  return ['agent', 'looks', 'body', 'skills', 'gear', 'anim', 'hit'];
}

/** The squad designer (an overlay): its name, call sign, side, members from the library, vehicle, tactics. */
export function squadDesigner(lib, o = {}) {
  const S = { name: 'Squad', unit: 'Alpha', side: 'red', counts: {}, vehicle: 'none', tactics: squadPreset('regular') };
  return openOverlay({
    title: 'Squad designer',
    subtitle: 'A squad of agents from the library: its members (humans, dogs, animals, vehicles), its tactics as a group',
    wide: true,
    mount: (body, close) => {
      const draw = () => {
        body.replaceChildren();
        const row = document.createElement('div');
        row.className = 'ov-row';
        const left = document.createElement('div');
        left.className = 'ov-col';
        const right = document.createElement('div');
        right.className = 'ov-col';
        right.style.flex = '1.4';
        row.append(left, right);
        body.append(row);
        const f = (label, input, to = left) => {
          const r = document.createElement('label');
          r.className = 'ov-field';
          const s = document.createElement('span');
          s.textContent = label;
          r.append(s, input);
          to.append(r);
          return r;
        };
        const group = (text, to = left) => {
          const h = document.createElement('div');
          h.className = 'ov-group';
          h.textContent = text;
          to.append(h);
          return h;
        };
        group('1. Name');
        const t = document.createElement('input');
        t.type = 'text';
        t.value = S.name;
        t.addEventListener('input', () => (S.name = t.value));
        f('Name', t);
        const mk = (opts, key) => {
          const s = document.createElement('select');
          for (const v of opts) s.add(new Option(v, v, false, v === S[key]));
          s.addEventListener('change', () => (S[key] = s.value));
          return s;
        };
        f('Call sign', mk(['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo'], 'unit'));
        f('Side', mk(['red', 'blue', 'green'], 'side'));
        group('2. Members (from the library: how many of each)');
        if (!lib.length) {
          const p = document.createElement('p');
          p.textContent = 'The library is empty: design agents in the Agent tab and 💾 Save them, or start from these.';
          const add = document.createElement('button');
          add.className = 'ov-btn';
          add.dataset.id = 'presets';
          add.textContent = '+ The presets: foot soldier, sniper, knight, samurai, medic, officer, civilian, a dog, a cat, a jeep';
          add.addEventListener('click', () => {
            for (const a of AGENT_PRESETS) putAgent(lib, a);
            saveLibrary(lib);
            draw();
          });
          left.append(p, add);
        }
        const summary = () => {
          const m = lib.flatMap((a) => Array.from({ length: S.counts[a.name] ?? 0 }, () => a));
          const by = (k) => m.filter((a) => a.kind === k).length;
          return `${by('human')} men, ${by('dog')} dogs, ${by('animal')} animals, ${by('vehicle') + (S.vehicle !== 'none' ? 1 : 0)} vehicles; ${S.tactics.length} tactics drilled`;
        };
        const sum = document.createElement('p');
        sum.style.color = '#9aa0a6';
        for (const kind of KINDS) {
          const of = lib.filter((a) => a.kind === kind);
          if (!of.length) continue;
          const sub = document.createElement('div');
          sub.style.cssText = 'color:#9aa0a6;font-size:12px;margin-top:6px';
          sub.textContent = KIND_LABELS[kind].replace(/ \(.*/, '') + 's';
          left.append(sub);
          for (const a of of) {
            const n = document.createElement('input');
            n.type = 'number';
            n.min = 0;
            n.max = 12;
            n.value = S.counts[a.name] ?? 0;
            n.style.width = '60px';
            n.addEventListener('input', () => {
              S.counts[a.name] = Math.max(0, Math.min(12, +n.value || 0));
              sum.textContent = summary();
            });
            f(`${a.name} (${describeAgent(a)})`, n).dataset.member = a.name;
          }
        }
        const veh = mk(Object.keys(SQUAD_VEHICLES), 'vehicle');
        veh.addEventListener('change', () => (sum.textContent = summary()));
        f('Vehicle (besides its members)', veh);
        sum.textContent = summary();
        left.append(sum);
        // the tactics: the squad's tree (ai/squadSkills.js)
        group('3. Tactics: what the team has drilled together (its skill tree as a group)', right);
        for (const [, D] of Object.entries(SQUAD_TREE)) {
          const g = document.createElement('div');
          g.className = 'ov-group';
          g.style.color = '#ccc';
          g.textContent = `${D.icon ? D.icon + ' ' : ''}${D.label} (${Object.keys(D.nodes).filter((id) => S.tactics.includes(id)).length} of ${Object.keys(D.nodes).length})`;
          right.append(g);
          const grid = document.createElement('div');
          grid.className = 'ov-grid';
          for (const [id, N] of Object.entries(D.nodes)) {
            const c = document.createElement('button');
            const on = S.tactics.includes(id);
            c.className = 'ov-card' + (on ? ' on' : '');
            c.dataset.tactic = id;
            c.append(N.label);
            const sm = document.createElement('small');
            sm.textContent = `tier ${N.tier}${N.requires?.length ? ` · needs ${N.requires.join(', ')}` : ''}`;
            c.append(sm);
            c.addEventListener('click', () => {
              S.tactics = on ? S.tactics.filter((q) => q !== id) : [...S.tactics, id, ...(N.requires ?? []).filter((q) => !S.tactics.includes(q))];
              draw();
            });
            grid.append(c);
          }
          right.append(grid);
        }
        const go = document.createElement('button');
        go.className = 'ov-btn main';
        go.textContent = 'Place in the world';
        go.addEventListener('click', () => {
          const members = lib.flatMap((a) => Array.from({ length: S.counts[a.name] ?? 0 }, () => a));
          if (!members.some((a) => a.kind === 'human')) return fail('A squad needs at least one man.');
          if (!o.placeSquad) return fail('Open the Rig from the editor (Edit world) to place it in a world.');
          o.placeSquad(squadFromAgents({ name: S.name, unit: S.unit, side: S.side, members, tactics: S.tactics, vehicle: S.vehicle }, { lib }));
          close();
        });
        left.append(go);
      };
      draw();
    },
  });
}

/**
 * "+ New agent…" (the top bar's 🦴 Rig picker: editor/editor.js): its name, then its kind and what it
 * starts from (blank, a preset of that kind, a copy of one in the library: ai/agents.js templatesFor).
 * Created in the library and saved; onCreate(agent) then (the editor selects it).
 */
export function openNewAgent(lib, { onCreate, storage = globalThis.localStorage, host = null } = {}) {
  // (a new person starts from the blank person, FEAT-274 WP-BLANKBODY: templatesFor's blank; it was the foot soldier)
  const S = { name: '', kind: 'human', from: '' };
  return openOverlay({
    title: 'New agent',
    subtitle: 'Its name, its kind, and what it starts from (then made in the Rig: its looks, body, skills, gear)',
    host,
    section: null,
    mount: (body, close) => {
      const draw = () => {
        body.replaceChildren();
        const f = (label, input) => {
          const r = document.createElement('label');
          r.className = 'ov-field';
          const s = document.createElement('span');
          s.textContent = label;
          r.append(s, input);
          body.append(r);
        };
        const t = document.createElement('input');
        t.type = 'text';
        t.value = S.name;
        t.placeholder = 'A sniper, a knight, a medic…';
        t.dataset.id = 'naName';
        t.addEventListener('input', () => (S.name = t.value));
        f('1. Name', t);
        const k = document.createElement('select');
        k.dataset.id = 'naKind';
        for (const kk of UI_KINDS) k.add(new Option(KIND_LABELS[kk], kk, false, kk === uiKind(S.kind)));
        k.value = S.kind;
        k.addEventListener('change', () => {
          S.kind = k.value;
          S.from = S.kind === 'human' ? '' : templatesFor(lib, S.kind)[1]?.[0] ?? '';
          draw();
        });
        f('2. Kind', k);
        const tp = document.createElement('select');
        tp.dataset.id = 'naFrom';
        for (const [key, label] of templatesFor(lib, S.kind)) tp.add(new Option(label, key, false, key === S.from));
        tp.value = S.from;
        tp.addEventListener('change', () => (S.from = tp.value));
        f('3. Start from', tp);
        const go = document.createElement('button');
        go.className = 'ov-btn main';
        go.dataset.id = 'naCreate';
        go.textContent = 'Create';
        go.addEventListener('click', () => {
          const a = newAgent(lib, { name: S.name.trim(), kind: S.kind, from: S.from });
          saveLibrary(lib, storage);
          close();
          onCreate?.(a);
        });
        body.append(go);
      };
      draw();
    },
  });
}
