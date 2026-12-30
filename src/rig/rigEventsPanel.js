/**
 * The Rig's events pane (🎬 Rig events): a visual editor for a rig item's own animations and the
 * events that trigger them (rig/rigEvents.js): animations (name, target piece, clip, length,
 * loop, speed) and events (name, trigger start / press / enterArea / signal, what it plays, the
 * object it moves, enabled). Each change is saved in this browser (loadRigEvents / saveRigEvents);
 * the assistant's getRigEvents / editRigEvents edit the same store.
 *
 * mountRigEventsPanel({ host, storage }) → { panel, button, toggle, show, openPreset, addAnimation,
 * updateAnimation, removeAnimation, addEvent, updateEvent, removeEvent, testEvent, id, status }
 */
import { el } from '../ui/dom.js';
import { registerPane } from '../ui/panes.js';
import {
  RIG_TRIGGERS, RIG_TRIGGER_KEYS, loadRigEvents, saveRigEvents, normalizeRigDef,
  addRigAnimation, updateRigAnimation, removeRigAnimation,
  addRigEvent, updateRigEvent, removeRigEvent, dueRigEvents, rigEventPresets,
} from './rigEvents.js';
import { RIG_FILE_NAMES, RIG_FILE_EXT, rigFile, readRigFile, rigFileText, rigFileName, withRigEdits, keepRigFile, forgetRigFile, keptRigFileNames, builtinRigFile } from './rigFiles.js';
import { saveRigFileToProject } from '../files/rulesToProject.js';
import { SAVE_LABEL, EXPORT_LABEL, saveTitle, exportTitle, saveToProject, exportFile } from '../ui/projectSave.js';
import { DOOR_PRESETS, DOOR_IDS, doorEventPresets, createDoorState, doorInteract, doorPose, doorPassable } from './doors.js';
import { createVehicleState, vehicleInteract, vehiclePose, trunkOf, VEHICLE_INTERACTION_PRESETS } from './vehicleInteractions.js';

const CSS = `
.rigEventsPanel{position:fixed;left:24px;top:84px;width:min(520px,calc(100vw - 48px));max-height:calc(100vh - 110px);overflow:auto;z-index:60;background:#1a1d22;color:#eceae6;border:1px solid #3a3f47;border-radius:6px;padding:12px 14px;font:12px/1.4 system-ui,sans-serif;display:grid;gap:8px;box-shadow:0 8px 30px rgba(0,0,0,.45)}
.rigEventsPanel[hidden]{display:none}
.rigEventsPanel h3{margin:0;font-size:15px}
.rigEventsPanel h4{margin:6px 0 0;font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:#ff9a4a}
.rigEventsPanel .rpRow{display:flex;flex-wrap:wrap;gap:4px;align-items:center;padding:5px;border:1px solid #2e343c;border-radius:4px}
.rigEventsPanel .rpRow.on{border-color:#ff9a4a}
.rigEventsPanel input,.rigEventsPanel select,.rigEventsPanel button{font:inherit;background:#262b32;color:#eceae6;border:1px solid #3a3f47;border-radius:3px;padding:2px 5px}
.rigEventsPanel input[type=text]{min-width:0;flex:1 1 90px}
.rigEventsPanel input[type=number]{width:56px}
.rigEventsPanel button{cursor:pointer}
.rigEventsPanel button:hover{background:#333a43}
.rigEventsPanel .rpSmall{color:#a9a6a0;font-size:11px}
.rigEventsPanel .rpStatus{color:#ffcc88;min-height:16px}
.rigEventsBtn.on{outline:1px solid #ff9a4a}
`;

function ui(tag, attrs, ...kids) {
  return el(tag, attrs, ...kids);
}
/** "health:25, power +10" → { health: 25, power: 10 } (the event result's property updates). */
function parseUpdates(text) {
  const out = {};
  for (const part of String(text ?? '').split(/[,;]/)) {
    const m = /^\s*([a-zA-Z_][\w]*)\s*[:=]?\s*([+-]?\d+(?:\.\d+)?)\s*$/.exec(part);
    if (m) out[m[1]] = +m[2];
  }
  return out;
}

export function mountRigEventsPanel(o = {}) {
  const storage = o.storage ?? globalThis.localStorage;
  const panel = ui('div', { id: 'rigEventsPanel', class: 'rigEventsPanel', hidden: true });
  panel.hidden = true;
  const style = ui('style', {}, CSS);
  document.head?.append(style);
  document.body.append(panel);
  try {
    registerPane(panel, { module: 'rig', id: 'rigevents', label: 'Rig events', side: 'left', sides: ['left', 'right', 'float'] });
  } catch {
    // (a test or a bare page without the pane registry: the panel still works)
  }
  const button = ui('button', { class: 'rigEventsBtn', title: 'Rig events: the animations of a rig item and the events that trigger them', onclick: () => api.toggle() }, '🎬 Rig events');
  (o.host ?? document.body).append(button);

  const api = {
    panel,
    button,
    storage,
    rigs: loadRigEvents(storage),
    id: Object.keys(loadRigEvents(storage))[0] ?? 'door',
    status: '',
    open: false,
    doorStates: {},
    vehicleStates: {},
    ensure() {
      if (!this.rigs[this.id]) this.rigs[this.id] = normalizeRigDef({ id: this.id, label: this.id, object: this.id, animations: [], events: [] });
      return this.rigs[this.id];
    },
    cur() {
      return this.rigs[this.id] ?? null;
    },
    save() {
      saveRigEvents(this.rigs, storage);
    },
    toggle() {
      this.open = !this.open;
      panel.hidden = !this.open;
      button.classList.toggle('on', this.open);
      if (this.open) this.render();
    },
    show(id) {
      if (id) this.id = id;
      this.open = true;
      panel.hidden = false;
      button.classList.add('on');
      this.render();
    },
    setRig(id) {
      const k = String(id ?? '').trim();
      if (!k) return;
      this.id = k;
      this.ensure();
      this.save();
      this.render();
    },
    openPreset(key) {
      const P = rigEventPresets()[key] ?? doorEventPresets()[key];
      if (!P) return;
      this.rigs[key] = normalizeRigDef(P);
      this.id = key;
      if (DOOR_PRESETS[key] && !this.doorStates[key]) this.doorStates[key] = createDoorState(key);
      const vKind = key === 'vehicle' ? 'car' : key;
      if (VEHICLE_INTERACTION_PRESETS[vKind] && !this.vehicleStates[vKind]) this.vehicleStates[vKind] = createVehicleState(vKind);
      this.save();
      this.status = `Loaded the example “${P.label ?? key}”.`;
      this.show(key);
    },
    /* ---------- rig files (rig/rigFiles.js: public/examples/rigs/<name>.rig.json) ---------- */
    /** Which file each rig item came from (its rigs are saved back into it). */
    fileOf: {},
    /** The rig file's names: the built-in ones, then the ones kept in this browser only. */
    fileNames() {
      return [...new Set([...RIG_FILE_NAMES, ...keptRigFileNames(storage)])];
    },
    /** A rig file opened: each of its rigs a rig item here (its animations and events to edit), the first one shown. */
    openRigFile(name, file = null) {
      try {
        const f = file ? readRigFile(file) : rigFile(name, storage) ?? rigFile(name);
        if (!f) throw new Error(`No rig file “${name}”`);
        const ids = Object.keys(f.rigs);
        for (const id of ids) {
          this.rigs[id] = normalizeRigDef({ id, ...f.rigs[id] });
          this.fileOf[id] = name;
        }
        this.id = ids[0];
        this.save();
        this.status = `Opened ${name}${RIG_FILE_EXT}: ${ids.length} rig${ids.length > 1 ? 's' : ''} (${ids.join(', ')}).`;
        this.show(this.id);
        return f;
      } catch (e) {
        return this.fail(e);
      }
    },
    /** The rig file of the current item with the changes made here (only its rigs' animations, events, zones…). */
    rigFileNow(name = this.fileOf[this.id]) {
      const f = rigFile(name, storage) ?? rigFile(name);
      if (!f) throw new Error(`No rig file “${name}” for “${this.id}”: open one first`);
      return withRigEdits(f, this.rigs);
    },
    /**
     * Saved: kept in this browser (its driver plays it from the next load); project: 💾 Save to the project (written into
     * public/examples/rigs/ through the dev server, WP-SAVEUNIFORM); download: ⇩ Export (handed over as <name>.rig.json).
     * Never a download unless asked. → the file.
     */
    async saveRigFile(name = this.fileOf[this.id], { download = false, project = false } = {}) {
      try {
        const f = this.rigFileNow(name);
        const kept = keepRigFile(name, f, storage);
        const said = [`Saved ${name}${RIG_FILE_EXT}${kept ? ' (kept in this browser: played from the next load)' : ''}.`];
        if (project) said.push((await saveToProject(o.saveRigFile ?? (() => saveRigFileToProject(name, rigFileText(f))), { file: `public/examples/rigs/${name}${RIG_FILE_EXT}` })).msg);
        if (download) said.push((await exportFile(rigFileText(f), `${name}${RIG_FILE_EXT}`, { save: o.save, dir: 'public/examples/rigs/' })).msg);
        this.status = said.join(' ');
        this.render();
        return f;
      } catch (e) {
        return this.fail(e);
      }
    },
    /** A rig file from this computer (its text): checked, kept under its name, opened. */
    importRigFile(text, fileName = 'imported.rig.json') {
      try {
        const f = readRigFile(text);
        const name = rigFileName(fileName) || 'imported';
        keepRigFile(name, f, storage);
        return this.openRigFile(name, f);
      } catch (e) {
        return this.fail(e);
      }
    },
    /** The browser's copy of a rig file forgotten: the built-in one is played again (and opened). */
    resetRigFile(name = this.fileOf[this.id]) {
      forgetRigFile(name, storage);
      if (!builtinRigFile(name)) return this.fail(`“${name}” is not a built-in rig file: forgotten.`);
      return this.openRigFile(name, builtinRigFile(name));
    },
    /** The door preset of the current rig item, or null (the door test controls show for doors). */
    doorIdOf() {
      return DOOR_IDS.find((k) => k === this.id || DOOR_PRESETS[k].id === this.id) ?? null;
    },
    /** Try a vehicle interaction on the current vehicle preset: press, enter, drive, stop, leave, step,
     *  openTrunk, closeTrunk, trunk, putIn, takeOut. */
    testVehicle(action, ctx = {}) {
      const kind = this.id === 'vehicle' || this.id === 'car' ? 'car' : this.id;
      if (!VEHICLE_INTERACTION_PRESETS[kind]) return this.fail('This rig item is not a vehicle preset.');
      const st = this.vehicleStates[kind] ?? createVehicleState(kind);
      const r = vehicleInteract(st, action, ctx);
      this.vehicleStates[kind] = r.state;
      this.status = `🚗 ${r.ok ? '' : '✗ '}${r.message}`;
      this.render();
      return r;
    },
    /** Try a door interaction on the current door preset (see testVehicle for vehicles). */
    testDoor(action, ctx = {}) {
      const did = this.doorIdOf();
      if (!did) return this.fail('This rig item is not a door preset.');
      const st = this.doorStates[did] ?? createDoorState(did);
      const r = doorInteract(st, action, ctx);
      this.doorStates[did] = r.state;
      this.status = `🚪 ${r.ok ? '' : '✗ '}${r.message}`;
      this.render();
      return r;
    },
    addAnimation(def = {}) {
      try {
        const D = this.ensure();
        const n = D.animations.length + 1;
        const next = addRigAnimation(D, { name: `Animation ${n}`, target: 'object', clip: '', length: 1, loop: false, speed: 1, ...def });
        this.rigs[this.id] = next;
        this.save();
        this.status = `Animation “${next.animations.at(-1).name}” added.`;
        this.render();
        return next.animations.at(-1);
      } catch (e) {
        this.fail(e);
      }
    },
    updateAnimation(ref, patch = {}) {
      try {
        const next = updateRigAnimation(this.ensure(), ref, patch);
        this.rigs[this.id] = next;
        this.save();
        this.status = `Animation “${ref}” changed.`;
        this.render();
      } catch (e) {
        this.fail(e);
      }
    },
    removeAnimation(ref) {
      try {
        this.rigs[this.id] = removeRigAnimation(this.ensure(), ref);
        this.save();
        this.status = `Animation “${ref}” removed.`;
        this.render();
      } catch (e) {
        this.fail(e);
      }
    },
    addEvent(def = {}) {
      try {
        const D = this.ensure();
        const n = D.events.length + 1;
        const first = D.animations[0]?.id ?? '';
        const next = addRigEvent(D, { name: `Event ${n}`, trigger: 'press', when: { key: 'E' }, action: { animation: first }, ...def });
        this.rigs[this.id] = next;
        this.save();
        this.status = `Event “${next.events.at(-1).name}” added.`;
        this.render();
        return next.events.at(-1);
      } catch (e) {
        this.fail(e);
      }
    },
    updateEvent(ref, patch = {}) {
      try {
        this.rigs[this.id] = updateRigEvent(this.ensure(), ref, patch);
        this.save();
        this.status = `Event “${ref}” changed.`;
        this.render();
      } catch (e) {
        this.fail(e);
      }
    },
    removeEvent(ref) {
      try {
        this.rigs[this.id] = removeRigEvent(this.ensure(), ref);
        this.save();
        this.status = `Event “${ref}” removed.`;
        this.render();
      } catch (e) {
        this.fail(e);
      }
    },
    /** A state that makes the event's trigger fire, to see what animation plays. */
    stateFor(e) {
      if (e.trigger === 'start') return { started: true };
      if (e.trigger === 'press') return { keys: [e.when.key ?? 'E'] };
      if (e.trigger === 'signal') return { signals: [e.when.signal ?? ''] };
      return { inArea: () => true };
    },
    testEvent(ref) {
      const D = normalizeRigDef(this.cur() ?? {});
      const e = D.events.find((x) => x.id === ref || x.name === ref);
      if (!e) return this.fail(`No event “${ref}”.`);
      if (!e.enabled) {
        this.status = `▶ Test “${e.name}”: the event is off.`;
        this.render();
        return this.status;
      }
      const fired = new Set(D.events.filter((x) => x.id !== e.id).map((x) => x.id));
      const due = dueRigEvents(D, this.stateFor(e), fired);
      const plays = due.map((d) => (d.animation ? `${d.animation.name} (${d.animation.target})` : '(no animation)')).join(', ');
      this.status = `▶ Test “${e.name}”: ${due.length ? `plays ${plays}` : 'nothing plays'}.`;
      this.render();
      return this.status;
    },
    fail(e) {
      this.status = `Error: ${e?.message ?? e}`;
      this.render();
    },
    render() {
      if (!this.open) return;
      panel.replaceChildren();
      panel.append(ui('h3', {}, '🎬 Rig events ', ui('span', { class: 'rpSmall' }, 'animations · trigger events · saved in this browser')));
      const ids = Object.keys(this.rigs);
      const bar = ui('div', { class: 'rpRow' });
      const rigSel = ui('select', { title: 'The rig item', onchange: (e) => this.setRig(e.target.value) },
        ...(ids.length ? ids : [this.id]).map((id) => ui('option', { value: id, selected: id === this.id }, `${this.rigs[id]?.label ?? id} (${id})`)));
      const presetSel = ui('select', { title: 'Start from an example' },
        ...[...Object.entries(rigEventPresets()), ...Object.entries(doorEventPresets())].map(([k, d]) => ui('option', { value: k }, d.label ?? k)));
      bar.append(
        rigSel,
        presetSel,
        ui('button', { title: 'Load the chosen example into its rig item', onclick: () => this.openPreset(presetSel.value) }, 'Load example'),
        ui('button', { title: 'Make an empty rig item', onclick: () => { const name = globalThis.prompt?.('Rig item id (e.g. gate):'); if (name) this.setRig(name); } }, '＋ Rig'),
        ui('button', { title: 'Close', onclick: () => this.toggle() }, '✕ Close'),
      );
      panel.append(bar);
      // (the rig files: open one, save the item's back into its file, a file from this computer, the built-in again)
      const fileSel = ui('select', { title: 'A rig file (public/examples/rigs/)' },
        ...this.fileNames().map((n) => ui('option', { value: n, selected: n === this.fileOf[this.id] }, `${n}${RIG_FILE_EXT}`)));
      const pick = ui('input', { type: 'file', accept: '.json,.rig.json', style: 'display:none', onchange: async (e) => { const F = e.target.files?.[0]; if (F) this.importRigFile(await F.text(), F.name); } });
      panel.append(ui('div', { class: 'rpRow', 'data-id': 'rigFileRow' },
        ui('span', { class: 'rpSmall' }, 'Rig file'), fileSel,
        ui('button', { title: 'Open the rig file: its rigs to edit', onclick: () => this.openRigFile(fileSel.value) }, '📂 Open'),
        ui('button', { title: `The item into its rig file, kept in this browser; ${saveTitle('public/examples/rigs/')}`, 'data-id': 'rigEvSave', onclick: () => this.saveRigFile(this.fileOf[this.id] ?? fileSel.value, { project: true }) }, SAVE_LABEL),
        ui('button', { title: exportTitle('Its rig file', 'public/examples/rigs/'), 'data-id': 'rigEvExport', onclick: () => this.saveRigFile(this.fileOf[this.id] ?? fileSel.value, { download: true }) }, EXPORT_LABEL),
        ui('button', { title: 'A rig file from this computer', onclick: () => pick.click() }, '📄 Import…'), pick,
        ui('button', { title: 'Forget this browser’s copy: the built-in file again', onclick: () => this.resetRigFile(fileSel.value) }, '↺ Built-in'),
        this.fileOf[this.id] ? ui('span', { class: 'rpSmall' }, `(${this.id} is in ${this.fileOf[this.id]}${RIG_FILE_EXT})`) : ''));
      const D = this.cur();
      if (!D) {
        panel.append(ui('p', { class: 'rpSmall' }, 'No rig item yet: pick an example and press Load example.'));
        return;
      }
      // (the object it is)
      const objRow = ui('div', { class: 'rpRow' }, ui('span', { class: 'rpSmall' }, 'Object'), ui('input', {
        type: 'text', value: D.object ?? '', title: 'The object (a 📦 Objects id, e.g. buildings/parts/door)',
        onchange: (e) => { this.rigs[this.id] = normalizeRigDef({ ...D, object: e.target.value }); this.save(); this.render(); },
      }), ui('span', { class: 'rpSmall' }, `${D.animations.length} animations · ${D.events.length} events`));
      panel.append(objRow);

      // animations
      const aHead = ui('div', { class: 'rpRow' }, ui('h4', {}, 'Animations'), ui('button', { title: 'Add an animation', onclick: () => this.addAnimation({}) }, '＋ Animation'));
      panel.append(aHead);
      if (!D.animations.length) panel.append(ui('p', { class: 'rpSmall' }, 'No animations: press ＋ Animation.'));
      for (const a of D.animations) {
        const row = ui('div', { class: 'rpRow' });
        const name = ui('input', { type: 'text', value: a.name, title: 'Its name', onchange: (e) => this.updateAnimation(a.id, { name: e.target.value }) });
        const target = ui('input', { type: 'text', value: a.target, title: 'What moves: a piece (Handle, Leaf) or the agent / object', onchange: (e) => this.updateAnimation(a.id, { target: e.target.value }) });
        const clip = ui('input', { type: 'text', value: a.clip, title: 'The clip it plays (e.g. doorOpen, openDoor)', onchange: (e) => this.updateAnimation(a.id, { clip: e.target.value }) });
        const len = ui('input', { type: 'number', min: 0.05, max: 120, step: 0.05, value: a.length, title: 'Length (s)', onchange: (e) => this.updateAnimation(a.id, { length: +e.target.value }) });
        const spd = ui('input', { type: 'number', min: 0.05, max: 10, step: 0.05, value: a.speed, title: 'Speed', onchange: (e) => this.updateAnimation(a.id, { speed: +e.target.value }) });
        const loop = ui('input', { type: 'checkbox', checked: a.loop, title: 'Loops', onchange: (e) => this.updateAnimation(a.id, { loop: e.target.checked }) });
        const del = ui('button', { title: 'Delete this animation', onclick: () => this.removeAnimation(a.id) }, '✕');
        row.append(ui('span', { class: 'rpSmall' }, 'name'), name, ui('span', { class: 'rpSmall' }, 'target'), target, ui('span', { class: 'rpSmall' }, 'clip'), clip, ui('span', { class: 'rpSmall' }, 's'), len, ui('span', { class: 'rpSmall' }, '×'), spd, ui('label', { class: 'rpSmall' }, loop, ' loop'), del);
        panel.append(row);
      }

      // door test (the castle and modern door presets, rig/doors.js): try an interaction and see the piece pose
      const did = this.doorIdOf();
      if (did) {
        const ds = this.doorStates[did] ?? (this.doorStates[did] = createDoorState(did));
        const P = DOOR_PRESETS[did];
        const dHead = ui('div', { class: 'rpRow' }, ui('h4', {}, 'Door test'), ui('span', { class: 'rpSmall' }, P.label));
        const agentIn = ui('input', { type: 'number', min: 0, max: 8, step: 1, value: Math.max(1, ds.agents || 1), title: 'How many agents are at the door (the castle gate needs 2)' });
        const ag = () => Math.max(0, Math.round(+agentIn.value || 0));
        const dRow = ui('div', { class: 'rpRow' });
        dRow.append(ui('span', { class: 'rpSmall' }, 'agents'), agentIn);
        if (P.kind === 'gate') {
          dRow.append(
            ui('button', { title: 'Agents press the gate (needs 2)', onclick: () => this.testDoor('press', { agents: ag() }) }, 'Push (E)'),
            ui('button', { title: 'Agents put the wooden beam across (needs 2)', onclick: () => this.testDoor('placeBeam', { agents: ag() }) }, 'Put beam'),
            ui('button', { title: 'Agents take the wooden beam off (needs 2)', onclick: () => this.testDoor('removeBeam', { agents: ag() }) }, 'Remove beam'),
          );
        } else if (P.kind === 'drawbridge' || P.kind === 'portcullis') {
          dRow.append(
            ui('button', { title: 'Turn the winch a quarter turn open (E)', onclick: () => this.testDoor('crank', { turns: 0.25, direction: 1 }) }, 'Turn winch +'),
            ui('button', { title: 'Turn the winch a quarter turn back', onclick: () => this.testDoor('crank', { turns: 0.25, direction: -1 }) }, 'Turn winch −'),
          );
        } else if (P.kind === 'glass') {
          dRow.append(
            ui('button', { title: 'Unlock with the brass key', onclick: () => this.testDoor('unlock', { key: P.key }) }, 'Unlock (key)'),
            ui('button', { title: 'Open or close the glass door with the handle', onclick: () => this.testDoor('press', { agents: ag() }) }, 'Open / close (E)'),
          );
        } else {
          dRow.append(ui('button', { title: 'Open or close the sliding door (E)', onclick: () => this.testDoor('press', { agents: ag() }) }, 'Open / close (E)'));
        }
        if (P.kind === 'sliding' || P.kind === 'glass') dRow.append(ui('button', { title: 'Someone walks up to the door', onclick: () => this.testDoor('enter', { agents: ag() }) }, 'Walk up'));
        dRow.append(ui('button', { title: 'Walk through if the door is open enough', onclick: () => this.testDoor('walk') }, 'Walk through'));
        const summary = ui('div', { class: 'rpSmall' }, `open ${Math.round(ds.open * 100)}% · ${ds.locked ? 'locked' : 'unlocked'} · ${ds.beam ? 'beam across' : 'no beam'} · ${doorPassable(ds) ? 'you can walk through' : 'not passable'}${ds.last ? ` — ${ds.last}` : ''}`);
        const pose = doorPose(did, ds).map((p) => `${p.piece}:${[p.move ? `m(${p.move.map((v) => +v.toFixed(2)).join(',')})` : '', p.rotate ? `r(${p.rotate.map((v) => +v.toFixed(2)).join(',')})` : '', p.scale ? `s(${p.scale.map((v) => +v.toFixed(2)).join(',')})` : ''].filter(Boolean).join(' ')}`).join(' · ');
        panel.append(dHead, dRow, summary, ui('div', { class: 'rpSmall' }, 'pose — ', pose));
      }

      const kindOf = this.id === 'vehicle' || this.id === 'car' ? 'car' : this.id;
      if (VEHICLE_INTERACTION_PRESETS[kindOf]) {
        const vs = this.vehicleStates[kindOf] ?? (this.vehicleStates[kindOf] = createVehicleState(kindOf));
        const P = VEHICLE_INTERACTION_PRESETS[kindOf];
        const vHead = ui('div', { class: 'rpRow' }, ui('h4', {}, 'Vehicle test'), ui('span', { class: 'rpSmall' }, P.label));
        const itemIn = ui('input', { type: 'text', placeholder: 'object or agent id', title: 'What to put in the trunk (an object or agent id)', onchange: (e) => { this._trunkItem = e.target.value.trim() || undefined; } });
        const vRow = ui('div', { class: 'rpRow' },
          ui('button', { title: 'Open or shut the car doors (F)', onclick: () => this.testVehicle('press') }, 'Doors (F)'),
          ui('button', { title: 'The agent gets in', onclick: () => this.testVehicle('enter') }, 'Get in'),
          ui('button', { title: 'Drive (the trunk must be shut and empty of agents)', onclick: () => this.testVehicle('drive') }, 'Drive'),
          ui('button', { title: 'Stop the car', onclick: () => this.testVehicle('stop') }, 'Stop'),
          ui('button', { title: 'The agent gets out', onclick: () => this.testVehicle('leave') }, 'Get out'),
        );
        const tRow = ui('div', { class: 'rpRow' }, ui('span', { class: 'rpSmall' }, 'trunk'), itemIn,
          ui('button', { title: 'Open or shut the trunk lid (T)', onclick: () => this.testVehicle('openTrunk') }, 'Open / shut lid (T)'),
          ui('button', { title: 'Put the id in the trunk as an object', onclick: () => this.testVehicle('putIn', { item: this._trunkItem, kind: 'object' }) }, 'Put in'),
          ui('button', { title: 'Put the id in the trunk as an agent (he climbs in)', onclick: () => this.testVehicle('putIn', { item: this._trunkItem, kind: 'agent' }) }, 'Put agent in'),
          ui('button', { title: 'Drag it out of the trunk (the last thing, or the id)', onclick: () => this.testVehicle('takeOut', this._trunkItem ? { item: this._trunkItem } : {}) }, 'Drag out'),
        );
        const T = trunkOf(vs);
        const what = T.contents.map((c) => `${c.id}${c.kind === 'agent' ? ' (agent)' : ''}${c.kg ? `, ${c.kg} kg` : ''}${c.stickingOut ? ', sticking out' : ''}`).join(', ') || 'empty';
        const vSummary = ui('div', { class: 'rpSmall' }, `${vs.mode} · doors ${vs.doorOpen ? 'open' : 'shut'} · trunk lid ${Math.round((vs.trunkOpen ?? 0) * 100)}% · in trunk: ${what}${vs.last ? ` — ${vs.last}` : ''}`);
        const vPose = vehiclePose(vs).map((p) => `${p.piece}:${[p.move ? `m(${p.move.map((v) => +v.toFixed(2)).join(',')})` : '', p.rotate ? `r(${p.rotate.map((v) => +v.toFixed(2)).join(',')})` : ''].filter(Boolean).join(' ')}`).join(' · ');
        panel.append(vHead, vRow, tRow, vSummary, ui('div', { class: 'rpSmall' }, 'pose — ', vPose));
      }

      // events
      const eHead = ui('div', { class: 'rpRow' }, ui('h4', {}, 'Events'), ui('button', { title: 'Add an event', onclick: () => this.addEvent({}) }, '＋ Event'));
      panel.append(eHead);
      if (!D.events.length) panel.append(ui('p', { class: 'rpSmall' }, 'No events: press ＋ Event.'));
      for (const ev of D.events) {
        const row = ui('div', { class: 'rpRow' + (ev.enabled ? '' : ' off') });
        const name = ui('input', { type: 'text', value: ev.name, title: 'Its name', onchange: (e) => this.updateEvent(ev.id, { name: e.target.value }) });
        const trig = ui('select', { title: 'What starts it', onchange: (e) => this.updateEvent(ev.id, { trigger: e.target.value, when: {} }) },
          ...RIG_TRIGGER_KEYS.map((k) => ui('option', { value: k, selected: k === ev.trigger }, RIG_TRIGGERS[k])));
        row.append(name, trig);
        if (ev.trigger === 'press') {
          row.append(ui('span', { class: 'rpSmall' }, 'key'), ui('input', { type: 'text', value: ev.when.key ?? 'E', title: 'The key (e.g. E, F)', onchange: (e) => this.updateEvent(ev.id, { when: { key: e.target.value } }) }));
        } else if (ev.trigger === 'signal') {
          row.append(ui('span', { class: 'rpSmall' }, 'signal'), ui('input', { type: 'text', value: ev.when.signal ?? '', title: 'The signal name', onchange: (e) => this.updateEvent(ev.id, { when: { signal: e.target.value } }) }));
        } else if (ev.trigger === 'enterArea') {
          const ar = ev.when.area ?? { center: [0, 0, 0], size: [2, 2, 2] };
          const numInp = (v, k, arr, i) => ui('input', { type: 'number', step: 0.1, value: v, title: `${arr} ${'xyz'[i]} (m)`, onchange: (e) => {
            const next = { center: [...ar.center], size: [...ar.size] };
            next[arr][i] = +e.target.value;
            this.updateEvent(ev.id, { when: { area: next } });
          } });
          row.append(ui('span', { class: 'rpSmall' }, 'center'), ...ar.center.map((v, i) => numInp(v, 'c', 'center', i)), ui('span', { class: 'rpSmall' }, 'size'), ...ar.size.map((v, i) => numInp(v, 's', 'size', i)));
        }
        const animSel = ui('select', { title: 'The animation it plays', onchange: (e) => this.updateEvent(ev.id, { action: { animation: e.target.value } }) },
          ui('option', { value: '' }, '(no animation)'),
          ...D.animations.map((a) => ui('option', { value: a.id, selected: a.id === ev.action.animation }, a.name)));
        const obj = ui('input', { type: 'text', value: ev.action.object ?? '', title: 'The object it moves (optional)', onchange: (e) => this.updateEvent(ev.id, { action: { object: e.target.value } }) });
        const res = ev.result ?? {};
        const hide = ui('input', { type: 'checkbox', checked: !!res.hideSelf, title: 'The object disappears when the animation ends (a pickup)', onchange: (e) => this.updateEvent(ev.id, { result: { ...res, hideSelf: e.target.checked } }) });
        const ups = ui('input', { type: 'text', value: Object.entries(res.updates ?? {}).map(([k, v]) => `${k}:${v}`).join(', '), title: 'Properties updated on the other object or agent: name:delta (e.g. health:25, power:10)', placeholder: 'health:25, power:10', style: 'min-width:130px', onchange: (e) => this.updateEvent(ev.id, { result: { ...res, updates: parseUpdates(e.target.value) } }) });
        const tgt = ui('input', { type: 'text', value: res.target ?? '', title: 'The object or agent whose properties change (e.g. agent)', placeholder: 'agent', style: 'width:70px', onchange: (e) => this.updateEvent(ev.id, { result: { ...res, target: e.target.value } }) });
        const on = ui('input', { type: 'checkbox', checked: ev.enabled, title: 'Enabled', onchange: (e) => this.updateEvent(ev.id, { enabled: e.target.checked }) });
        const test = ui('button', { title: 'Try the trigger: what plays', onclick: () => this.testEvent(ev.id) }, '▶ Test');
        const del = ui('button', { title: 'Delete this event', onclick: () => this.removeEvent(ev.id) }, '✕');
        row.append(ui('span', { class: 'rpSmall' }, 'plays'), animSel, ui('span', { class: 'rpSmall' }, 'on'), obj, ui('label', { class: 'rpSmall' }, on, ' on'));
        row.append(ui('span', { class: 'rpSmall' }, 'then:'), ui('label', { class: 'rpSmall' }, hide, ' object disappears'), ui('span', { class: 'rpSmall' }, 'updates'), ups, ui('span', { class: 'rpSmall' }, 'on'), tgt, test, del);
        panel.append(row);
      }
      const st = ui('div', { class: 'rpStatus' }, this.status);
      panel.append(st);
      panel.append(ui('p', { class: 'rpSmall' }, 'Changes are saved in this browser (fireSim.rigEvents). The assistant can read and change the same animations and events (getRigEvents, editRigEvents).'));
    },
  };
  return api;
}
