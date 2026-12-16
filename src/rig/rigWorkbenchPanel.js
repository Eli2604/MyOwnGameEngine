/**
 * The Rig workbench panel (FEAT-170 … FEAT-181 + the chat's updates): one pane, the same sections
 * in the same order for every rig kind:
 *   Animations · Events · Hit zones · View · Hit it · Skeleton & IK · Physics & environment
 * It uses rig/rigEvents.js for animations and events and rig/rigWorkbench.js for the rest. Hit
 * zones, view, environment and the species groom are saved per item in this browser
 * (fireSim.rigWorkbench); the assistant edits the same stores.
 *
 * mountRigWorkbenchPanel({ host, storage, onView }) → panel API
 */
import { el } from '../ui/dom.js';
import { registerPane } from '../ui/panes.js';
import {
  RIG_SECTIONS, sectionApplies, FORCE_KEYS, FORCES, VIEW_PARTS, ENVIRONMENTS, ENVIRONMENT_KEYS, ENV_FIELDS,
  SPECIES_KEYS, SPECIES_GROOM_PRESETS, speciesGroomPreset, listZones, addZone, updateZone, removeZone, applyHit, resetZones as resetZonesTo, normalizeView, toggleView,
  pivotSkeleton, pivotClips, normalizeEnvironment, stepEnvironment, loadWorkbench, saveWorkbench, normalizeWorkbenchItem,
} from './rigWorkbench.js';
import {
  RIG_TRIGGERS, loadRigEvents, saveRigEvents, normalizeRigDef, addRigAnimation, removeRigAnimation,
  addRigEvent, removeRigEvent, updateRigEvent, dueRigEvents,
} from './rigEvents.js';

const CSS = `
.rigWbPanel{position:fixed;left:24px;top:84px;width:min(560px,calc(100vw - 48px));max-height:calc(100vh - 110px);overflow:auto;z-index:61;background:#15181c;color:#eceae6;border:1px solid #3a3f47;border-radius:6px;padding:12px 14px;font:12px/1.45 system-ui,sans-serif;display:grid;gap:8px;box-shadow:0 8px 30px rgba(0,0,0,.45)}
.rigWbPanel[hidden]{display:none}
.rigWbPanel h3{margin:0;font-size:15px}
.rigWbPanel .wbTabs{display:flex;flex-wrap:wrap;gap:4px}
.rigWbPanel .wbTabs button{font:inherit;background:#22272e;color:#cfcdc8;border:1px solid #343b44;border-radius:4px;padding:3px 7px;cursor:pointer}
.rigWbPanel .wbTabs button.on{background:#ff9a4a;color:#1a1208;border-color:#ff9a4a;font-weight:600}
.rigWbPanel input,.rigWbPanel select,.rigWbPanel button{font:inherit;background:#22272e;color:#eceae6;border:1px solid #343b44;border-radius:3px;padding:2px 5px}
.rigWbPanel button{cursor:pointer}
.rigWbPanel .wbRow{display:flex;flex-wrap:wrap;gap:4px;align-items:center;padding:5px;border:1px solid #2a3037;border-radius:4px}
.rigWbPanel .wbSmall{color:#a9a6a0;font-size:11px}
.rigWbPanel .wbOut{color:#ffcc88;min-height:16px}
.rigWbPanel .wbField{display:inline-flex;gap:3px;align-items:center}
.rigWbPanel input[type=number]{width:58px}
`;

/** Per-item workbench state in storage, and the same sections for every kind. */
export function mountRigWorkbenchPanel(o = {}) {
  const storage = o.storage ?? globalThis.localStorage;
  const panel = el('div', { id: 'rigWorkbenchPanel', class: 'rigWbPanel', hidden: true });
  panel.hidden = true;
  document.head?.append(el('style', {}, CSS));
  document.body.append(panel);
  try {
    registerPane(panel, { module: 'rig', id: 'rigworkbench', label: 'Rig workbench', side: 'left', sides: ['left', 'right', 'float'] });
  } catch {
    /* (a bare page without the pane registry) */
  }
  const button = el('button', { class: 'rigWbBtn', title: 'Rig workbench: the same sections for every rig kind', onclick: () => api.toggle() }, '🧩 Rig workbench');
  (o.host ?? document.body).append(button);

  const api = {
    panel,
    button,
    storage,
    open: false,
    section: 'animations',
    items: loadWorkbench(storage),
    rigs: loadRigEvents(storage),
    id: o.itemId ?? 'door',
    status: '',
    glow: null,
    curRig() {
      if (!this.rigs[this.id]) this.rigs[this.id] = normalizeRigDef({ id: this.id, label: this.id, object: this.id, animations: [], events: [] });
      return this.rigs[this.id];
    },
    curItem() {
      // (its zones: the ones saved with the item, its rig definition's; else its table's or its 📦 entry's, FEAT-172)
      const saved = this.rigs[this.id]?.hitZones;
      if (!this.items[this.id]) {
        const k = o.kindOf?.(this.id) ?? (this.id === 'animal' || this.id === 'horse' ? 'animal' : this.id === 'car' ? 'car' : this.id === 'plant' ? 'plant' : 'human');
        this.items[this.id] = normalizeWorkbenchItem({ kind: k, entry: { hitZones: saved?.length ? saved : o.zones?.(this.id) ?? [] } }, this.id);
      } else if (!listZones(this.items[this.id].entry).length) {
        const seed = saved?.length ? saved : o.zones?.(this.id) ?? [];
        if (seed.length) this.items[this.id].entry = { hitZones: seed };
      }
      return this.items[this.id];
    },
    saveRig() {
      saveRigEvents(this.rigs, storage);
    },
    saveItem() {
      saveWorkbench(this.items, storage);
    },
    /** The zones saved with the item (its rig definition: what its rig file carries) and put in force in the simulation. */
    saveZones() {
      const it = this.curItem();
      const zones = listZones(it.entry);
      this.rigs[this.id] = { ...this.curRig(), hitZones: zones };
      this.saveRig();
      this.saveItem();
      o.onZones?.(this.id, zones, it);
    },
    /** What is on the Rig's stage: its item (the rig definition, the zones) and its kind. */
    setItem(id, kind = null) {
      const k = String(id ?? '').trim();
      if (!k) return;
      const changed = k !== this.id;
      this.id = k;
      const it = this.curItem();
      if (kind && it.kind !== kind) it.kind = kind;
      if (changed) this.glow = null;
      o.onView?.(it.view, it);
      o.onEnvironment?.(it.environment, it);
      this.render();
    },
    toggle() {
      this.open = !this.open;
      panel.hidden = !this.open;
      button.classList.toggle('on', this.open);
      if (this.open) this.render();
    },
    show(section = null, id = null) {
      if (section) this.section = section;
      if (id) this.id = id;
      this.open = true;
      panel.hidden = false;
      button.classList.add('on');
      this.render();
    },
    setId(id) {
      const k = String(id ?? '').trim();
      if (!k) return;
      this.id = k;
      this.curRig();
      this.curItem();
      this.saveRig();
      this.saveItem();
      this.render();
    },
    openSection(s) {
      if (!RIG_SECTIONS.some((x) => x.id === s)) return;
      this.section = s;
      this.render();
    },
    // animations
    addAnimation(def = {}) {
      try {
        const D = this.curRig();
        const next = addRigAnimation(D, { name: `Animation ${D.animations.length + 1}`, target: 'object', clip: '', length: 1, loop: false, speed: 1, ...def });
        this.rigs[this.id] = next;
        this.saveRig();
        this.status = `Animation “${next.animations.at(-1).name}” added.`;
      } catch (e) {
        this.status = `Error: ${e?.message ?? e}`;
      }
      this.render();
    },
    removeAnimation(ref) {
      try {
        this.rigs[this.id] = removeRigAnimation(this.curRig(), ref);
        this.saveRig();
        this.status = `Animation “${ref}” removed.`;
      } catch (e) {
        this.status = `Error: ${e?.message ?? e}`;
      }
      this.render();
    },
    // events
    addEvent(def = {}) {
      try {
        const D = this.curRig();
        const next = addRigEvent(D, { name: `Event ${D.events.length + 1}`, trigger: 'press', when: { key: 'E' }, action: { animation: D.animations[0]?.id ?? '' }, ...def });
        this.rigs[this.id] = next;
        this.saveRig();
        this.status = `Event “${next.events.at(-1).name}” added.`;
      } catch (e) {
        this.status = `Error: ${e?.message ?? e}`;
      }
      this.render();
    },
    removeEvent(ref) {
      try {
        this.rigs[this.id] = removeRigEvent(this.curRig(), ref);
        this.saveRig();
        this.status = `Event “${ref}” removed.`;
      } catch (e) {
        this.status = `Error: ${e?.message ?? e}`;
      }
      this.render();
    },
    testEvent(ref) {
      const D = this.curRig();
      const ev = D.events.find((x) => x.id === ref || x.name === ref);
      if (!ev) return;
      const state = ev.trigger === 'start' ? { started: true } : ev.trigger === 'press' ? { keys: [ev.when.key] } : ev.trigger === 'signal' ? { signals: [ev.when.signal] } : { inArea: () => true };
      const fired = new Set(D.events.filter((x) => x.id !== ev.id).map((x) => x.id));
      const due = dueRigEvents(D, state, fired);
      this.status = `▶ “${ev.name}”: ${due.length ? `plays ${due.map((d) => d.animation?.name ?? '(no animation)').join(', ')}` : 'nothing plays'}.`;
      this.render();
    },
    // hit zones
    addZone(def = {}) {
      try {
        const it = this.curItem();
        const n = listZones(it.entry).length + 1;
        it.entry = addZone(it.entry, { name: `Zone ${n}`, center: [0, 0.5, 0], size: [0.4, 0.4, 0.4], multiplier: 1, hp: 100, ...def });
        this.saveZones();
        this.status = `Hit zone “${listZones(it.entry).at(-1).name}” added.`;
      } catch (e) {
        this.status = `Error: ${e?.message ?? e}`;
      }
      this.render();
    },
    updateZone(ref, patch = {}) {
      try {
        const it = this.curItem();
        it.entry = updateZone(it.entry, ref, patch);
        this.saveZones();
        this.status = `Hit zone “${ref}” changed.`;
      } catch (e) {
        this.status = `Error: ${e?.message ?? e}`;
      }
      this.render();
    },
    removeZone(ref) {
      try {
        const it = this.curItem();
        it.entry = removeZone(it.entry, ref);
        this.saveZones();
        this.status = `Hit zone “${ref}” removed.`;
      } catch (e) {
        this.status = `Error: ${e?.message ?? e}`;
      }
      this.render();
    },
    hit(zoneRef, force = 'bullet') {
      try {
        const it = this.curItem();
        const { entry, result: r } = applyHit(it.entry, zoneRef, force);
        it.entry = entry;
        this.saveItem();
        this.glow = { ...r.zone, hp: r.hpAfter, broken: r.broken, effect: r.effect, amount: r.amount };
        // (on the stage: the kind's own hit and the zone's effect played, FEAT-174: rig/rigBench.js)
        const own = o.onHit?.(r, it, force);
        this.last = { ...r, own: own ?? null, force };
        this.status = `💥 ${r.text}${own ? ` ${own}` : ''}`;
      } catch (e) {
        this.status = `Error: ${e?.message ?? e}`;
      }
      this.render();
    },
    resetZones() {
      const it = this.curItem();
      it.entry = resetZonesTo(it.entry);
      this.saveItem();
      o.onReset?.(it);
      this.glow = null;
      this.last = null;
      this.status = 'Zones reset to whole.';
      this.render();
    },
    // view
    toggleView(part) {
      const it = this.curItem();
      it.view = toggleView(it.view, part);
      this.saveItem();
      o.onView?.(it.view, it);
      this.status = `View: ${VIEW_PARTS.filter((k) => it.view[k]).join(', ')}.`;
      this.render();
    },
    // physics
    setEnvironment(patch = {}) {
      const it = this.curItem();
      it.environment = normalizeEnvironment({ ...it.environment, ...patch });
      this.saveItem();
      o.onEnvironment?.(it.environment, it);
      this.status = `Environment: ${ENVIRONMENTS[it.environment.environment].label} (gravity ${it.environment.gravity}, buoyancy ${it.environment.buoyancy}, wind ${it.environment.wind}).`;
      this.render();
    },
    /** A push on it (m/s along x, y, z), a tow on or off: on the stage's body (rig/rigBench.js). */
    push(dv = [2, 0, 0]) {
      o.onPush?.(dv);
      this.status = `Pushed (${dv.join(', ')} m/s).`;
      this.render();
    },
    tow(on) {
      this.towing = !!on;
      o.onTow?.(this.towing);
      this.status = this.towing ? 'Towed: a line 6 m off pulls it.' : 'Let go of the tow.';
      this.render();
    },
    stepEnv(dt = 1 / 60) {
      const it = this.curItem();
      const body = (this.body ??= { mass: 10, p: [0, 3, 0], v: [0, 0, 0] });
      const r = stepEnvironment(it.environment, body, dt);
      this.body = { ...body, ...r };
      this.status = `Step ${dt.toFixed(2)} s: p (${r.p.map((v) => v.toFixed(2)).join(', ')}), v (${r.v.map((v) => v.toFixed(2)).join(', ')}).`;
      this.render();
      return r;
    },
    // species groom
    applySpecies(species, coat = null) {
      try {
        const it = this.curItem();
        const P = speciesGroomPreset(species, coat);
        it.kind = 'animal';
        it.species = P.species;
        it.coat = P.coat;
        it.groom = P.groom;
        this.saveItem();
        this.status = `Groom preset: ${P.label} (${Object.keys(P.groom.regions ?? {}).length} regions with the coat's colours and markings).`;
      } catch (e) {
        this.status = `Error: ${e?.message ?? e}`;
      }
      this.render();
    },
    render() {
      if (!this.open) return;
      const it = this.curItem();
      const D = this.curRig();
      panel.replaceChildren();
      const head = el('div', { class: 'wbRow' },
        el('h3', {}, '🧩 Rig workbench'),
        el('input', { type: 'text', value: this.id, title: 'The rig item', style: 'width:110px', onchange: (e) => this.setId(e.target.value) }),
        el('span', { class: 'wbSmall' }, ENVIRONMENTS[it.environment.environment].label),
        el('button', { title: 'Close', onclick: () => this.toggle() }, '✕ Close'));
      panel.append(head);
      const tabs = el('div', { class: 'wbTabs' });
      for (const s of RIG_SECTIONS) {
        tabs.append(el('button', { class: s.id === this.section ? 'on' : '', title: s.note, onclick: () => this.openSection(s.id) }, s.label));
      }
      panel.append(tabs);
      if (!sectionApplies(this.section, it.kind)) {
        panel.append(el('p', { class: 'wbSmall' }, `“${RIG_SECTIONS.find((s) => s.id === this.section).label}” does not apply to a ${it.kind}. The other sections work the same way.`));
      } else {
        panel.append(this.bodyFor(it, D));
      }
      panel.append(el('div', { class: 'wbOut' }, this.status));
    },
    bodyFor(it, D) {
      const B = el('div', { style: 'display:grid;gap:6px' });
      const sec = this.section;
      // (FEAT-170: the kind's own controls of this section, kept, under the shared ones)
      const own = o.ownPane?.(sec, it);
      if (sec === 'animations') {
        B.append(el('div', { class: 'wbRow' }, el('strong', {}, 'Animations'), el('button', { onclick: () => this.addAnimation({}) }, '＋ Animation')));
        if (!D.animations.length) B.append(el('p', { class: 'wbSmall' }, 'No animations yet.'));
        for (const a of D.animations) {
          B.append(el('div', { class: 'wbRow' },
            el('span', { class: 'wbSmall' }, 'name'), el('input', { type: 'text', value: a.name, onchange: (e) => { const next = { ...a, name: e.target.value }; const D2 = { ...D, animations: D.animations.map((x) => (x.id === a.id ? { ...x, name: next.name } : x)) }; this.rigs[this.id] = normalizeRigDef(D2); this.saveRig(); this.render(); } }),
            el('span', { class: 'wbSmall' }, 'target'), el('input', { type: 'text', value: a.target, onchange: (e) => { this.rigs[this.id] = normalizeRigDef({ ...D, animations: D.animations.map((x) => (x.id === a.id ? { ...x, target: e.target.value } : x)) }); this.saveRig(); this.render(); } }),
            el('span', { class: 'wbSmall' }, 'clip'), el('input', { type: 'text', value: a.clip, onchange: (e) => { this.rigs[this.id] = normalizeRigDef({ ...D, animations: D.animations.map((x) => (x.id === a.id ? { ...x, clip: e.target.value } : x)) }); this.saveRig(); this.render(); } }),
            el('button', { title: 'Remove', onclick: () => this.removeAnimation(a.id) }, '✕')));
        }
      } else if (sec === 'events') {
        B.append(el('div', { class: 'wbRow' }, el('strong', {}, 'Events'), el('button', { onclick: () => this.addEvent({}) }, '＋ Event')));
        if (!D.events.length) B.append(el('p', { class: 'wbSmall' }, 'No events yet.'));
        for (const ev of D.events) {
          const trig = el('select', { onchange: (e) => { this.rigs[this.id] = updateRigEvent(D, ev.id, { trigger: e.target.value, when: {} }); this.saveRig(); this.render(); } },
            ...Object.entries(RIG_TRIGGERS).map(([k, l]) => el('option', { value: k, selected: k === ev.trigger }, l)));
          const anim = el('select', { onchange: (e) => { this.rigs[this.id] = updateRigEvent(D, ev.id, { action: { animation: e.target.value } }); this.saveRig(); this.render(); } },
            el('option', { value: '' }, '(no animation)'),
            ...D.animations.map((a) => el('option', { value: a.id, selected: a.id === ev.action.animation }, a.name)));
          const when = ev.trigger === 'press' ? el('input', { type: 'text', value: ev.when.key ?? 'E', title: 'Key', style: 'width:46px', onchange: (e) => { this.rigs[this.id] = updateRigEvent(D, ev.id, { when: { key: e.target.value } }); this.saveRig(); this.render(); } })
            : ev.trigger === 'signal' ? el('input', { type: 'text', value: ev.when.signal ?? '', title: 'Signal', style: 'width:70px', onchange: (e) => { this.rigs[this.id] = updateRigEvent(D, ev.id, { when: { signal: e.target.value } }); this.saveRig(); this.render(); } })
            : ev.trigger === 'enterArea' ? el('span', { class: 'wbSmall' }, `area at ${(ev.when.area?.center ?? []).join(',')} size ${(ev.when.area?.size ?? []).join(',')}`) : '';
          const res = ev.result ?? {};
          const parseUps = (s) => Object.fromEntries(String(s).split(/[,;]/).map((p) => /^\s*([a-zA-Z_][\w]*)\s*[:=]?\s*([+-]?\d+(?:\.\d+)?)\s*$/.exec(p)).filter(Boolean).map((m) => [m[1], +m[2]]));
          const hide = el('input', { type: 'checkbox', checked: !!res.hideSelf, title: 'The object disappears when the animation ends', onchange: (e) => { this.rigs[this.id] = updateRigEvent(D, ev.id, { result: { ...res, hideSelf: e.target.checked } }); this.saveRig(); this.render(); } });
          const ups = el('input', { type: 'text', value: Object.entries(res.updates ?? {}).map(([k, v]) => `${k}:${v}`).join(', '), placeholder: 'health:25, power:10', title: 'Properties updated on the other object or agent (name:delta)', style: 'width:130px', onchange: (e) => { this.rigs[this.id] = updateRigEvent(D, ev.id, { result: { ...res, updates: parseUps(e.target.value) } }); this.saveRig(); this.render(); } });
          const tgt = el('input', { type: 'text', value: res.target ?? '', placeholder: 'agent', title: 'The object or agent whose properties change', style: 'width:64px', onchange: (e) => { this.rigs[this.id] = updateRigEvent(D, ev.id, { result: { ...res, target: e.target.value } }); this.saveRig(); this.render(); } });
          B.append(el('div', { class: 'wbRow' },
            el('input', { type: 'text', value: ev.name, style: 'flex:1 1 110px', onchange: (e) => { this.rigs[this.id] = updateRigEvent(D, ev.id, { name: e.target.value }); this.saveRig(); this.render(); } }),
            trig, when, el('span', { class: 'wbSmall' }, 'plays'), anim,
            el('label', { class: 'wbSmall' }, hide, ' disappears'), el('span', { class: 'wbSmall' }, 'updates'), ups, el('span', { class: 'wbSmall' }, 'on'), tgt,
            el('button', { title: 'Try the trigger', onclick: () => this.testEvent(ev.id) }, '▶ Test'),
            el('button', { title: 'Remove', onclick: () => this.removeEvent(ev.id) }, '✕')));
        }
      } else if (sec === 'hitZones') {
        const zones = listZones(it.entry);
        B.append(el('div', { class: 'wbRow' }, el('strong', {}, 'Hit zones'),
          el('button', { title: 'Add a zone', onclick: () => this.addZone({}) }, '＋ Zone'),
          el('span', { class: 'wbSmall' }, 'each linked to a part or bone, with its damage and effect')));
        if (!zones.length) B.append(el('p', { class: 'wbSmall' }, 'No zones: press ＋ Zone.'));
        for (const z of zones) {
          const num = (key, title, step = 0.1) => el('input', { type: 'number', step, value: z[key], title, onchange: (e) => this.updateZone(z.id, { [key]: +e.target.value }) });
          const v3 = (key, title) => el('span', { class: 'wbField', title }, ...z[key].map((v, i) => el('input', { type: 'number', step: 0.1, value: v, style: 'width:46px', title: `${title} ${'xyz'[i]}`, onchange: (e) => { const a = [...z[key]]; a[i] = +e.target.value; this.updateZone(z.id, { [key]: a }); } })));
          const eff = el('select', { onchange: (e) => this.updateZone(z.id, { effect: e.target.value }) }, ...['none', 'bleed', 'leak', 'fire', 'break', 'slow', 'kill'].map((k) => el('option', { value: k, selected: k === z.effect }, k)));
          B.append(el('div', { class: 'wbRow' },
            el('input', { type: 'text', value: z.name, style: 'width:86px', onchange: (e) => this.updateZone(z.id, { name: e.target.value }) }),
            el('span', { class: 'wbSmall' }, 'at'), v3('center', 'center'), el('span', { class: 'wbSmall' }, 'size'), v3('size', 'size'),
            el('span', { class: 'wbSmall' }, '×'), el('input', { type: 'number', step: 0.1, value: z.multiplier, style: 'width:46px', title: 'Damage multiplier', onchange: (e) => this.updateZone(z.id, { multiplier: +e.target.value }) }),
            el('span', { class: 'wbSmall' }, 'hp'), el('input', { type: 'number', step: 1, value: z.hp, style: 'width:58px', title: 'Hit points', onchange: (e) => this.updateZone(z.id, { hp: +e.target.value }) }),
            eff, el('span', { class: 'wbSmall' }, 'amount'), el('input', { type: 'number', step: 1, value: z.amount, style: 'width:46px', title: 'Amount', onchange: (e) => this.updateZone(z.id, { amount: +e.target.value }) }),
            el('input', { type: 'text', value: z.linkedPart ?? '', style: 'width:70px', title: 'Linked part or bone', placeholder: 'part', onchange: (e) => this.updateZone(z.id, { linkedPart: e.target.value }) }),
            el('button', { title: 'Remove this zone', onclick: () => this.removeZone(z.id) }, '✕')));
        }
      } else if (sec === 'view') {
        B.append(el('div', { class: 'wbRow' }, el('strong', {}, 'View')));
        for (const k of VIEW_PARTS) {
          B.append(el('label', { class: 'wbRow' },
            el('input', { type: 'checkbox', checked: !!it.view[k], onchange: () => this.toggleView(k) }),
            el('span', {}, k === 'ik' ? 'IK handles' : k === 'physics' ? 'Physics parts' : k[0].toUpperCase() + k.slice(1)),
            el('span', { class: 'wbSmall' }, { object: 'the item as it is', skeleton: 'only its skeleton (and bones)', zones: 'its hit zones', ik: 'IK chains and targets', physics: 'its physics parts' }[k])));
        }
        B.append(el('p', { class: 'wbSmall' }, 'The same five switches for every kind: any mix works.'));
      } else if (sec === 'hit') {
        const zones = listZones(it.entry);
        this.force = FORCE_KEYS.includes(this.force) ? this.force : 'bullet';
        const fSel = el('select', { title: 'The weapon or force', 'data-id': 'wbForce', onchange: (e) => { this.force = e.target.value; } }, ...FORCE_KEYS.map((k) => el('option', { value: k, selected: k === this.force }, FORCES[k].label)));
        B.append(el('div', { class: 'wbRow' }, el('strong', {}, 'Hit it'), el('span', { class: 'wbSmall' }, 'with'), fSel,
          el('span', { class: 'wbSmall' }, 'then click the item on the stage (or a zone’s 💥 here): its damage and effect play'),
          el('button', { title: 'The item whole again: its zones, its parts, the effects', onclick: () => this.resetZones() }, '↺ Reset to whole')));
        if (!zones.length) B.append(el('p', { class: 'wbSmall' }, 'No hit zones yet: add them under Hit zones.'));
        for (const z of zones) {
          const pct = z.hpMax > 0 ? Math.round((100 * z.hp) / z.hpMax) : 0;
          B.append(el('div', { class: 'wbRow', 'data-zone': z.id },
            el('span', { style: 'flex:1 1 160px' }, `${z.name} — ×${z.multiplier}, ${Math.round(z.hp)}/${z.hpMax} hp, ${z.effect}${z.effect !== 'none' ? ` (${z.amount})` : ''}${z.linkedPart ? ` on ${z.linkedPart}` : ''}`),
            el('span', { class: 'wbSmall', style: `width:60px;height:5px;background:linear-gradient(90deg,${pct > 50 ? '#8fb36a' : pct > 0 ? '#d9a441' : '#d4553b'} ${pct}%,#333 ${pct}%)` }),
            el('button', { title: 'Hit this zone with the force chosen', onclick: () => this.hit(z.id, this.force) }, '💥 Hit')));
        }
        const L = this.last;
        if (L) B.append(el('p', { class: 'wbOut', 'data-id': 'wbReadout' }, `Last: ${L.zone.name} hit by ${FORCES[L.force]?.label ?? L.force} — ${L.damage} damage, ${L.hpBefore} → ${L.hpAfter} hp; ${L.effect === 'none' ? 'it holds' : `${L.effect}${L.amount ? ` (${L.amount})` : ''}${L.killed ? ': it dies' : ''}`}.${L.own ? ` ${L.own}` : ''}`));
      } else if (sec === 'skeleton') {
        B.append(el('div', { class: 'wbRow' }, el('strong', {}, 'Skeleton & IK')));
        const rig = o.rigOf?.(this.id);
        if (rig?.kind === 'pivots') {
          const sk = pivotSkeleton(rig);
          B.append(el('p', { class: 'wbSmall' }, `${sk.bones.length} bones, ${sk.ik.length} IK targets.`));
          for (const b of sk.bones) B.append(el('div', { class: 'wbRow' }, el('span', {}, b.name), el('span', { class: 'wbSmall' }, b.parent ? `parent ${b.parent}` : 'root'), b.role ? el('span', { class: 'wbSmall' }, b.role) : ''));
          for (const c of pivotClips(rig)) B.append(el('div', { class: 'wbRow' }, el('span', {}, c.label), el('span', { class: 'wbSmall' }, `${c.keys.map((k) => k.pivot).join(', ')} · ${c.loop ? 'loop' : 'once'}`)));
        } else {
          B.append(el('p', { class: 'wbSmall' }, 'Bones and IK: a parts rig (a car, a tank, a ship, a door) gets one bone per pivot with its IK target, limits and clips (wheel spin and steer, turret traverse, gun elevation, rudder, hinge). Other kinds show their skeleton in View › Skeleton.'));
        }
      } else if (sec === 'physics') {
        const E = it.environment;
        const envSel = el('select', { onchange: (e) => { const d = ENVIRONMENTS[e.target.value]; this.setEnvironment({ environment: e.target.value, gravity: d.gravity, buoyancy: d.buoyancy, wind: d.wind, drag: d.drag, weather: d.weather }); } },
          ...ENVIRONMENT_KEYS.map((k) => el('option', { value: k, selected: k === E.environment }, ENVIRONMENTS[k].label)));
        B.append(el('div', { class: 'wbRow' }, el('strong', {}, 'Physics & environment'), el('span', { class: 'wbSmall' }, 'where it is'), envSel));
        for (const f of ENV_FIELDS) {
          B.append(el('label', { class: 'wbRow' }, el('span', { style: 'width:90px' }, f), el('input', { type: 'number', step: f === 'gravity' ? 0.1 : 0.01, value: E[f], onchange: (e) => this.setEnvironment({ [f]: +e.target.value }) }),
            el('span', { class: 'wbSmall' }, { gravity: 'm/s²', buoyancy: '0..1 on the sea: the water’s density (1 sea water: Archimedes floats it by its size and mass); in the air: its lift × its weight', wind: '× the wind speed', drag: 'air/water drag' }[f])));
        }
        const wSel = el('select', { onchange: (e) => this.setEnvironment({ weather: e.target.value }) }, ...['clear', 'breeze', 'windy', 'rain', 'storm', 'snow'].map((k) => el('option', { value: k, selected: k === E.weather }, k)));
        B.append(el('div', { class: 'wbRow' }, el('span', { class: 'wbSmall' }, 'weather'), wSel,
          el('button', { title: 'Advance the floating preview 1/60 s', onclick: () => this.stepEnv(1 / 60) }, '▶ Step 1/60 s'),
          el('button', { title: 'A steady force on it, N per kg (again: off)', onclick: () => this.setEnvironment({ force: it.environment.force[0] ? [0, 0, 0] : [10, 0, 0] }) }, it.environment.force[0] ? 'Force off' : 'Force +x (10 N/kg)')));
        B.append(el('div', { class: 'wbRow' }, el('span', { class: 'wbSmall' }, 'custom forces'),
          el('button', { title: 'A shove: 2 m/s along +x', onclick: () => this.push([2, 0, 0]) }, '➡ Push'),
          el('button', { title: 'A blow from above: 2 m/s down', onclick: () => this.push([0, -2, 0]) }, '⬇ Push down'),
          el('button', { class: this.towing ? 'on' : '', title: 'A tow line 6 m off along +x pulls it', onclick: () => this.tow(!this.towing) }, this.towing ? '⛓ Let go' : '⛓ Tow'),
          el('span', { class: 'wbSmall' }, 'a hit (Hit it) pushes it too')));
        const st = o.envState?.();
        if (st) B.append(el('p', { class: 'wbOut', 'data-id': 'wbEnvState' }, `On the stage: offset (${st.p.join(', ')}) m, v (${st.v.join(', ')}) m/s, roll ${st.roll}, pitch ${st.pitch}, wind ${st.wind} m/s${st.floats ? ` · floats by Archimedes${st.draft != null ? `, draft ${(+st.draft).toFixed(2)} m` : ''}${st.sunk ? ' · sunk' : ''}` : ''}.`));
      }
      if (sec === 'skeleton' || sec === 'physics' || sec === 'hitZones') {
        // (the species groom preset of FEAT-180 sits under physics & environment: the animal's own coat)
      }
      if (sec === 'physics') {
        B.append(el('div', { class: 'wbRow' }, el('strong', {}, 'Animal species groom preset'),
          el('span', { class: 'wbSmall' }, 'each species a preset of the real groom')));
        const spKey = SPECIES_KEYS.includes(this.pickSpecies) ? this.pickSpecies : it.species && SPECIES_KEYS.includes(it.species) ? it.species : SPECIES_KEYS[0];
        this.pickSpecies = spKey;
        const sp = el('select', { title: 'The species', onchange: (e) => { this.pickSpecies = e.target.value; this.render(); } }, ...SPECIES_KEYS.map((k) => el('option', { value: k, selected: k === spKey }, k)));
        sp.value = spKey;
        const coatKeys = SPECIES_GROOM_PRESETS[spKey]?.coats ?? [];
        const coatKey = coatKeys.includes(this.pickCoat) ? this.pickCoat : it.species === spKey && coatKeys.includes(it.coat) ? it.coat : coatKeys[0] ?? null;
        const coats = el('select', { title: 'Its coat', onchange: (e) => { this.pickCoat = e.target.value; } }, ...coatKeys.map((c) => el('option', { value: c, selected: c === coatKey }, c)));
        if (coatKey) coats.value = coatKey;
        B.append(el('div', { class: 'wbRow' }, sp, coats, el('button', { title: 'Apply this species and coat as the item’s groom preset', onclick: () => this.applySpecies(spKey, coats.value || coatKey) }, 'Apply coat preset')));
        if (it.species) B.append(el('p', { class: 'wbSmall' }, `Now: ${it.species} — ${it.coat} (${Object.keys(it.groom?.regions ?? {}).length} regions).`));
      }
      if (own) B.append(el('div', { class: 'wbRow wbOwn', title: 'This kind’s own controls for the section' }, own));
      return B;
    },
  };
  // (the species coat picker follows the species picked)
  return api;
}
