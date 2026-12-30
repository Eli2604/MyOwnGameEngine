/**
 * The Rig workbench panel (FEAT-170 … FEAT-181 + the chat's updates): one pane, the same sections
 * in the same order for every rig kind:
 *   Animations · Events · Hit zones · View · Test physics · Skeleton & IK · Environment
 * It uses rig/rigEvents.js for animations and events and rig/rigWorkbench.js for the rest. Hit
 * zones, view, environment and the species groom are saved per item in this browser
 * (fireSim.rigWorkbench); the assistant edits the same stores.
 *
 * The item's rig file (rig/rigFiles.js: public/examples/rigs/<name>.rig.json, attached to its 📦 object) is
 * loaded, saved, exported and imported from the 🦴 Rig ▾ picker's File section (FEAT-314: rig/rigFileMenu.js, as the
 * other editors' files; loadFromFile, saveToFile, importRigFile, revertRigFile); its acts are played from the
 * Animations section, and an animation has its transport (play, scrub, speed, loop:
 * FEAT-171, one animation pane for every kind). Skeleton & IK edits the bones and IK chains (FEAT-175,
 * rig/rigSkeleton.js), saved on the rig and, with the file, as its joints (FEAT-176).
 *
 * Test physics (FEAT-315, its section id still 'hit'; rig/testPhysics.js, rigLayout.json testPhysics): one pane for trying
 * physics on the item, apart from the Environment: a tool (💥 Hit, ➡ Push, 💦 Splat, 🫠 Go limp, 🧲 Force clip:
 * setTool), then on the stage the zone under the cursor lit, a click acts there and a drag aims (an arrow) and sets how
 * hard (stageAct: rig/stage.js turns the gesture into a zone, a direction and a strength); the old fields (each zone's
 * 💥, the splat's numbers, a push along an axis, a tow, the force clips, the ragdoll) under ▸ Advanced. With 💥 Hit on a
 * person, ▸ Wounds (WP-WOUNDTUNE, FEAT-273: rig/woundTune.js): the hit marks' numbers per weapon (the holes on the skin
 * and in the cloth, a bruise, the blood's colour and amount), live, kept in this browser, 💾 Save to the project (WP-WOUNDSAVE), ⇩ Export, ↺ the file's.
 * WP-SAVEUNIFORM (one way to save everywhere, ui/projectSave.js): the rig file (its Tuning, layout, weights, every table
 * edited here) is kept in this browser and written into the project (public/examples/rigs/<name>.rig.json) only by
 * 💾 Save to the project, through the dev server (files/rulesToProject.js saveRigFileToProject); ⇩ Export hands it over;
 * nothing is downloaded by itself.
 *
 * Test physics has the Splat (FEAT-197): what is thrown (water, mud, sand, blood, oil, fuel, wine, paint, rain,
 * a puddle stepped in, or a preset throw: wine in the face, a fall in the mud…), how much and how wide, thrown at
 * once or by a click on the figure; time sped up or paused, what is on him read out; washed off by Hit it's one ↺ Reset hits and splats (FEAT-273: resetAll, the stage's
 * onReset and onSplatReset together; the stage's onSplat, onSplatReset, onSplatSpeed, splatReadout: rig/stage.js, his trace map sim/traceMap.js).
 *
 * Test physics has the Forces (FEAT-201): the item's force clips (its rig file's `forces`: push, grip, pull, strike,
 * a joint motor) played against a test object (a crate, a container, a man, a brick wall, a steel plate:
 * rig/rigForcesBench.js), the arrows and the pressure drawn on the stage (onForces: rig/rigBench.js drawForces), what
 * the object does read out; its contacts (on a bone, a shape, an area, the mass behind it) and the clip's tracks
 * edited here and saved with the rig file (💾 Save to the project).
 *
 * One Rig UI (FEAT-170): in the editor the workbench is docked in the Rig's properties (o.dock) for every kind, open
 * all the time; its section tabs are the only ones, grouped by what rigging is and shown by the item's kind's layout
 * (FEAT-273: rigWorkbench.js rigNav, src/files/rules/rigLayout.json). A kind's own controls sit in the shared sections
 * (o.ownPane); an agent's own sections (Agent, Looks, Body, Skills, Gear & loadout: o.extraSections) sit in those groups,
 * drawn dashed. The Animations section's Clips › ＋ New clip makes one blank, from a clip, or recorded from motion
 * capture (FEAT-314; o.mocap: a person's skeleton; else why not), has 👣 Footprints (View › Ground) and opens the
 * keys and IK on a timeline (o.keys: the dragon's, the phoenix's, a dog's or an animal's; a
 * person's in his clip editor); View has Follow (o.onFollow: the camera goes with it, FEAT-178).
 *
 * FEAT-381 (the user's Rig check, carrying FEAT-314 and FEAT-315): the panes as the other editors have them.
 *   left pane (o.left: the outliner)   🎬 Animations (＋ New animation: a person's opens his clip form, o.newAnimation;
 *                                      blank, a copy, 🎥 recorded from motion capture, a BVH or FBX file; 🎬 Open clips…,
 *                                      o.openClips), ⚡ Events and 🎯 Hit zones (a right-click on one, here or on the
 *                                      figure: zoneMenu: Hit it, Push, Splat, Go limp)
 *   sub navigation (o.subnav)          📁 Import/Export (the rig file: rig/rigFileMenu.js), ⚛ Physics (Test physics),
 *                                      🌍 Environment: each opens in the right pane
 *   right pane (o.dock)                the rest by what rigging is (rigNav): the item, skeleton & IK, wears & looks
 *   the top bar's View menu            what was the View section (rig/stage.js viewGroups: viewMenu())
 * Without o.left (a floating panel, the tests) the left pane's sections sit at the panel's foot.
 *
 * WP-RIGLAYOUT (FEAT-446, the user's Rig check 2026-12-30), stage 1:
 *   sub navigation's panes (rig/rigSubPanes.js, rigLayout.json panes)   📦 Objects (Objects with it: propsBlock), ✏️ Clip
 *                                      (the clip editor with its soundtrack under the keys and his voice beside his
 *                                      emotions: the stage's, o.paneBody('clip')), 〰 Flow (the flow of the moves:
 *                                      o.paneBody('flow')), ⚡ Events (eventsBlock): each a pane of its own, docked or
 *                                      floating, opened by its button, closed by ✕ or Esc, kept open between visits
 *   left pane                          🎬 Animations and 🎯 Hit zones only
 *   right pane's head                  🤚 Physics (rigLayout.json physicsGroup): 🫠 Go limp, ✋ Pull the cloth, 🤏 Pull the
 *                                      skin (the stage's switches: o.physicsTools()), ➡ Apply force (⚛ Physics' ➡ Push)
 *   right pane, under its tabs         🎯 Hit damage: what the last hit on a zone did (this.last, and the stage's own
 *                                      Damage on click and its read-out: o.hitReadout()), not in the left pane
 *
 * WP-RIGLAYOUT2 (FEAT-446 stage 2, the user's Rig check 2026-12-30), the close-ups by region (rig/closeUp.js, rigLayout.json
 * closeUp; a person's):
 *   right pane, under its tabs         🔍 Close-up: Whole · 😀 Face · 🙂 Head · 🧍 Body · ✋ Hands · 🦶 Feet. A region picked
 *                                      frames the stage's camera on it (o.onCloseUp(region): rig/stage.js frameCloseUp) and the
 *                                      pane shows that region's settings only: Looks, Gear & loadout, Skeleton & IK, Body and
 *                                      Tuning one under the other, each filtered (closeUpBlock); a tab or Whole: every section
 *                                      by its tab again (Whole: the camera back). The row keeps a spot for the anatomy view's
 *                                      switch (o.anatomyToggle(): WP-ANATOMY2's).
 *                                      WP-RIGCLOSE: in a region the stage's outlines (collision boxes, bones, IK handles, hit
 *                                      areas) are hidden (o.onOutlines(shown): rig/stage.js), ✏ Outlines in the row brings them
 *                                      back, and so does opening the hit zones, Test physics, Skeleton & IK or View, or editing
 *                                      a Skeleton & IK row in the close-up (rigLayout.json closeUp.outlines; outlinesShown(),
 *                                      setOutlines(on)).
 *
 * mountRigWorkbenchPanel({ host, dock, left, subnav, paneHost, paneBody, physicsTools, hitReadout, onCloseUp, onOutlines, anatomyToggle, storage, onView, onAct, onPlay, onForces, onSection, extraSections, mocap, keys, onFollow, newAnimation, openClips, zoneScreen }) → panel API
 */
import { el } from '../ui/dom.js';
import { registerPane } from '../ui/panes.js';
import {
  RIG_SECTIONS, RIG_NAV, sectionApplies, rigNav, rigLayoutOf, sectionPlace, leftSections, subnavSections, paneSections, FORCE_KEYS, FORCES, VIEW_PARTS, ENVIRONMENTS, ENVIRONMENT_KEYS, ENV_FIELDS, GROUND_SOILS, GROUND_SCENES, normalizeGround, groundWhyNot,
  SPECIES_KEYS, SPECIES_GROOM_PRESETS, speciesGroomPreset, listZones, addZone, updateZone, removeZone, applyHit, resetZones as resetZonesTo, normalizeView, toggleView,
  pivotSkeleton, pivotClips, normalizeEnvironment, stepEnvironment, loadWorkbench, saveWorkbench, normalizeWorkbenchItem,
} from './rigWorkbench.js';
import {
  RIG_TRIGGERS, loadRigEvents, saveRigEvents, normalizeRigDef, addRigAnimation, removeRigAnimation,
  addRigEvent, removeRigEvent, updateRigEvent, dueRigEvents,
} from './rigEvents.js';
import { rigFile, rigFileOfItem, withRigEdits, keepRigFile, forgetRigFile, readRigFile, rigFileText, RIG_FILE_EXT, actLabels } from './rigFiles.js';
import { tuningTable, tuningSections, setTuningValue, retune, tuningOf } from './rigTuning.js';
import { munitionsOf, remunition, setMunitionValue, checkMunition, MUNITION_FIELDS } from './munitions.js';
import { readParts, layoutParts, checkLayout } from './rigLayout.js';
import { addPart, updatePart, removePart, setRepeat, setItem, moveItem, POINT_TYPES, LAYOUT_KINDS, SEAT_POSES } from './rigLayoutEdit.js';
import { rigFileActions } from './rigFileMenu.js';
import { saveRigFileToProject } from '../files/rulesToProject.js';
import { SAVE_LABEL, EXPORT_LABEL, saveTitle, exportTitle, saveToProject, exportFile } from '../ui/projectSave.js';
import { openContextMenu } from '../ui/contextMenu.js';
import { FLUIDS, FLUID_KEYS, THROWS } from '../sim/traceMap.js';
import {
  FORCE_TESTS, FORCE_TEST_KEYS, startForcePreview, stepForcePreview, parseKeys, keysText, addContact as addForceContact, updateContact as updateForceContact,
  removeContact as removeForceContact, addForceClip, removeForceClip, addForceTrack, updateForceTrack, removeForceTrack,
} from './rigForcesBench.js';
import { FORCE_KINDS, CONTACT_SHAPES } from '../sim/rigForces.js';
import { GC } from '../sim/contactImage.js';
import { loadSpeciesPresets } from '../sim/groomPresets.js';
import { TRACES } from '../sim/traceRigs.js';
import { attachPoints as fileAttachPoints, setAttachPoint as setPoint, normalizeAttachPoints, ATTACH_BONES, pointLabel } from './attachPoints.js';
import { ragdollSpec } from '../physics/ragdoll.js';
import { ragdollSummary } from './ragdollView.js';
import { TEST_TOOLS, TEST_TOOL_IDS, TP, testAction } from './testPhysics.js';
import { BP, addBenchProp, removeBenchProp, setBenchProp, keyProp, unkeyProp, propEvent, removePropEvent, propTrack, propPose, defaultGrips } from './benchProps.js';
import { grabMoment } from './benchClips.js';
import { normalizeSkeleton, skeletonFromJoints, skeletonFromPivots, jointsFromSkeleton, addBone, updateBone, removeBone, setIK, removeIK, chainTo } from './rigSkeleton.js';
import { detailItems, setDetailLod as setDetailLodOf, setPoseOppose as setPoseOpposeOf, normalizeDetail, OPPOSE_RANGE, LOD_RUNGS } from './rigDetail.js';
import { woundTuneBlock } from './woundTune.js';
import { bandageEditor } from './bandagePanel.js';
import { mountSubPanes } from './rigSubPanes.js';
import { CLOSE_UP, CLOSE_UP_SECTIONS, CLOSE_UP_OUTLINES, closeUpOffered, closeUpRegion, closeUpRegions, closeUpCss, closeUpOutlines, outlinesBackFor, keyRegions, filterNames, regionShowsName } from './closeUp.js';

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
.rigWbPanel.docked{position:static;left:auto;top:auto;width:auto;max-height:none;overflow:visible;z-index:auto;border:0;border-radius:0;box-shadow:none;padding:6px 6px 10px;background:transparent}
.rigWbPanel.docked .wbRow{padding:4px}
.rigWbPanel .wbTabs .wbGroup{display:inline-flex;flex-wrap:wrap;gap:2px;align-items:center;border-left:2px solid #3a3d44;padding-left:4px;margin-right:4px}
.rigWbPanel .wbTabs .wbGroupHead{color:#a9a6a0;font-size:11px;align-self:center;margin-right:2px;white-space:nowrap}
.rigWbPanel .wbTabs button.wbOwnTab{border-style:dashed}
.rigWbPanel .wbOwn>.wbOwnBox{min-width:0}
.rigWbLeft{display:grid;gap:4px;padding:4px 0;font:12px/1.4 system-ui,sans-serif;color:#eceae6}
.rigWbLeft .wbFold{font:inherit;font-weight:600;text-align:left;background:#1d2228;color:#eceae6;border:1px solid #2a3037;border-radius:4px;padding:3px 6px;cursor:pointer;width:100%}
.rigWbLeft .wbFold.on{border-color:#ff9a4a}
.rigWbLeft .wbLeftBody{display:grid;gap:4px;padding-left:4px}
.rigWbLeft input,.rigWbLeft select,.rigWbLeft button{font:inherit;background:#22272e;color:#eceae6;border:1px solid #343b44;border-radius:3px;padding:2px 5px;max-width:100%}
.rigWbLeft button{cursor:pointer}
.rigWbLeft button.on{background:#ff9a4a;color:#1a1208;border-color:#ff9a4a}
.rigWbLeft .wbRow{display:flex;flex-wrap:wrap;gap:3px;align-items:center;padding:3px;border:1px solid #2a3037;border-radius:4px}
.rigWbLeft .wbSmall{color:#a9a6a0;font-size:11px}
.rigWbLeft .wbOut{color:#ffcc88}
.rigWbLeft input[type=number]{width:52px}
.rigWbLeft .wbItem{display:flex;gap:4px;align-items:center;width:100%;text-align:left}
.rigWbLeft .wbItem.on{outline:1px solid #ff9a4a}
.rigWbLeft .wbItem .n{flex:1 1 auto;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rigSubNav{display:inline-flex;gap:4px;align-items:center;margin:0 6px}
.rigSubNav button.on{background:#ff9a4a;color:#1a1208;border-color:#ff9a4a}
.rigWbPanel .wbCloseRow button.on{background:#ff9a4a;color:#1a1208;border-color:#ff9a4a;font-weight:600}
.rigWbPanel .wbTabs button.wbInClose{outline:1px dashed #ff9a4a}
.rigWbPanel .wbCloseUp{display:grid;gap:6px}
.rigWbPanel .wbCloseHead{font-weight:600;color:#ffcc88;border-bottom:1px solid #3a3f47;padding:2px 0;margin-top:4px}
${closeUpCss('.rigWbPanel .wbCloseUp')}
`;

/** The force test's readout (FEAT-201): the time, the peak, each force and what the object did. */
export function forceReadout(f) {
  if (!f) return '';
  const pk = f.peak ?? { F: 0, pressure: 0 };
  const P = (p) => (p >= 1e6 ? `${(p / 1e6).toFixed(2)} MPa` : `${(p / 1e3).toFixed(1)} kPa`);
  return `t ${f.t.toFixed(2)} s · peak ${(pk.F / 1000).toFixed(2)} kN, ${P(pk.pressure)}\n${f.lines.length ? f.lines.join('\n') : 'No force at this moment.'}`;
}

/** Per-item workbench state in storage, and the same sections for every kind. */
export function mountRigWorkbenchPanel(o = {}) {
  const storage = o.storage ?? globalThis.localStorage;
  const docked = !!o.dock;
  const panel = el('div', { id: 'rigWorkbenchPanel', class: docked ? 'rigWbPanel docked' : 'rigWbPanel', hidden: true });
  panel.hidden = !docked;
  document.head?.append(el('style', {}, CSS));
  // (FEAT-170: in the editor, docked in the Rig's properties for every kind; else a pane of its own)
  if (docked) o.dock.append(panel);
  else {
    document.body.append(panel);
    try {
      registerPane(panel, { module: 'rig', id: 'rigworkbench', label: 'Rig workbench', side: 'left', sides: ['left', 'right', 'float'] });
    } catch {
      /* (a bare page without the pane registry) */
    }
  }
  const button = el('button', { class: 'rigWbBtn', title: 'Rig workbench: the same sections for every rig kind', onclick: () => api.toggle() }, '🧩 Rig workbench');
  if (!docked) (o.host ?? document.body).append(button);
  // (FEAT-381: the left pane's sections: in the outliner when given, else at the panel's foot)
  const left = el('div', { id: 'rigWbLeft', class: 'rigWbLeft', 'data-id': 'wbLeft' });
  const leftOwn = !!o.left;
  if (leftOwn) o.left.append(left);
  // (FEAT-381: the sub navigation's sections: Import/Export, Physics, Environment, in the bar under the top bar)
  const subnav = el('span', { class: 'rigSubNav', 'data-id': 'wbSubNav' });
  if (o.subnav) o.subnav.append(subnav);
  // (WP-RIGLAYOUT: the sub navigation's panes: Objects, Clip, Flow, Events; in the stage's root when given, else the page's)
  const subPanes = mountSubPanes({
    host: o.paneHost ?? document.body,
    storage,
    sections: () => paneSections(api.curItem().kind),
    fill: (id, body) => api.fillPane(id, body),
    onOpen: (id, on) => api.paneOpened(id, on),
  });

  const api = {
    panel,
    button,
    left,
    subnav,
    subPanes,
    storage,
    docked,
    open: docked,
    section: 'animations',
    /** WP-RIGLAYOUT2: the close-up's region ('all': none; rig/closeUp.js). */
    closeUp: 'all',
    /**
     * WP-RIGCLOSE: the close-up's ✏ Outlines pressed (outlinesOn), or brought back by a section of rigLayout.json
     * closeUp.outlines.backFor opened or a Skeleton & IK row edited in it (outlinesAuto: till another region is picked).
     */
    outlinesOn: false,
    outlinesAuto: false,
    /** FEAT-381: the left pane's folds open (animations, events, hit zones) and the one asked for last. */
    leftOpen: new Set(['animations', 'hitZones']),
    leftFocus: null,
    /** The hit zone picked in the left pane's list (its fields shown under it). */
    zonePicked: null,
    following: false,
    /** The sections of the item on the stage: the shared ones, then its own (an agent's), FEAT-170. */
    sections() {
      const own = (o.extraSections?.() ?? []).filter((x) => x && !RIG_SECTIONS.some((r) => r.id === x.id)).map((x) => ({ ...x, own: true }));
      return [...RIG_SECTIONS, ...own];
    },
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
      if (changed) (this.stopForces(), (this.autoForcesFor = null));
      this.id = k;
      const it = this.curItem();
      if (kind && it.kind !== kind) it.kind = kind;
      if (changed) this.glow = null;
      o.onView?.(it.view, it);
      o.onGround?.(it.ground, it);
      o.onEnvironment?.(it.environment, it);
      if (changed) this.limping = false;
      // (its ragdoll as edited here, FEAT-203; else its file's)
      o.onRagdoll?.(this.rigs[this.id]?.ragdoll ?? null);
      // (FEAT-316: the objects on its bench, on the stage)
      o.onProps?.(this.curRig(), this.id);
      // (an item whose rig file asks for it (forcesOnOpen: the kraken, which has nothing else to show) plays its first force
      // clip once when opened. WP-RIGFIX5: not every rig with forces and no animations of its file: the human (his clips are
      // his figure's), the dragon, the dogs, the tank had opened on a force clip against the 0.6 m test crate, a box at his
      // feet nobody had asked for)
      if (this.autoForcesFor !== this.id) {
        const R = this.fileOf()?.rig;
        const clips = Object.keys(this.forceDef().forces ?? {});
        if (clips.length && R?.forcesOnOpen === true) {
          this.autoForcesFor = this.id;
          this.playForces(clips[0]);
        }
      }
      this.render();
    },
    toggle() {
      if (this.docked) return this.render();
      this.open = !this.open;
      panel.hidden = !this.open;
      button.classList.toggle('on', this.open);
      if (this.open) this.render();
      this.showLayout();
    },
    show(section = null, id = null) {
      if (id) this.id = id;
      if (section && sectionPlace(section) === 'left') (this.leftFocus = section), this.leftOpen.add(section);
      else if (section && sectionPlace(section) === 'pane') this.paneAsked = section;
      else if (section) this.section = section;
      this.open = true;
      panel.hidden = false;
      button.classList.add('on');
      this.render();
      if (this.paneAsked) this.openPane(this.paneAsked), (this.paneAsked = null);
      this.showLayout();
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
      this.showLayout();
    },
    /** A section opened (quiet: the stage asked for it, not told back). */
    openSection(s, { quiet = false } = {}) {
      // (WP-RIGCLOSE: the hit zones, Test physics, Skeleton & IK or View opened in a close-up: its outlines back)
      if (this.closeUp !== 'all' && outlinesBackFor(s)) this.outlinesAuto = true;
      // (WP-RIGLAYOUT: a pane of the sub navigation's: opened, the right pane as it was)
      if (sectionPlace(s) === 'pane') {
        this.openPane(s);
        if (!quiet) o.onSection?.(s, this.section);
        return;
      }
      if (!this.sections().some((x) => x.id === s)) return;
      // (FEAT-381: the animations, events and hit zones are the left pane's: that fold opened and in view; the right pane as it was)
      if (sectionPlace(s) === 'left') {
        const was = this.leftFocus;
        this.leftFocus = s;
        this.leftOpen.add(s);
        this.render();
        left.querySelector?.(`[data-left="${s}"]`)?.scrollIntoView?.({ block: 'nearest' });
        if (!quiet && s !== was) o.onSection?.(s, was);
        return;
      }
      const was = this.section;
      // (WP-RIGLAYOUT2: a right-pane section no close-up holds (Agent, Skills …) shown whole: the close-up left)
      if (this.closeUp !== 'all' && !CLOSE_UP_SECTIONS.includes(s) && sectionPlace(s) === 'right') this.closeUp = 'all';
      this.section = s;
      if (s === 'layout' || was === 'layout') this.showLayout();
      this.render();
      if (!quiet && s !== was) o.onSection?.(s, was);
    },
    /** View › Follow (FEAT-178): the camera goes with the item as it moves (flies off, drives away). */
    follow(on = !this.following) {
      this.following = !!on;
      o.onFollow?.(this.following);
      this.render();
      return this.following;
    },
    /**
     * FEAT-314: Clips › ＋ New clip: its form opened or closed. spec: { from: 'blank' | 'clip' | 'record', name, source,
     * file, model, mirror } kept while it is open.
     */
    openNewClip(on = true, spec = {}) {
      this.newClipOpen = !!on;
      this.newClipSpec = { from: 'blank', name: '', source: '', model: 'full', mirror: false, file: null, ...(this.newClipSpec ?? {}), ...spec };
      this.render();
      return this.newClipSpec;
    },
    /** The new clip made as its form says: blank, a copy of one of its clips, or recorded from motion capture. */
    async createClip(spec = this.newClipSpec ?? {}) {
      const S = { ...(this.newClipSpec ?? {}), ...spec };
      if (S.from === 'record' || S.from === 'bvh') {
        const r = await this.recordMocap({ name: S.name, model: S.model, mirror: S.mirror, file: S.file, bvh: S.from === 'bvh', travel: !!S.travel, localOnly: !!S.localOnly });
        if (r && !/^Error|Choose|not/.test(r)) this.newClipOpen = false;
        this.render();
        return r;
      }
      const D = this.curRig();
      const src = S.from === 'clip' ? D.animations.find((a) => a.id === S.source) : null;
      if (S.from === 'clip' && !src) return this.fail('Choose the clip to start from.'), null;
      const { id: _id, ...copy } = src ?? {};
      this.addAnimation(src ? { ...copy, name: S.name || `${src.name} (copy)` } : S.name ? { name: S.name } : {});
      this.newClipOpen = false;
      this.render();
      return this.curRig().animations.at(-1);
    },
    newClipBlock(D) {
      const S = (this.newClipSpec ??= { from: 'blank', name: '', source: '', model: 'full', mirror: false, file: null });
      const mwhy = o.mocap ? o.mocap.why?.() ?? null : 'Motion capture is not wired here.';
      const rec = (S.from === 'record' || S.from === 'bvh') && !mwhy;
      const B = el('div', { class: 'wbBox', 'data-id': 'wbNewClipForm', style: 'display:grid;gap:4px;border:1px solid #445;padding:4px;border-radius:4px' });
      const from = el('select', { 'data-id': 'wbNewClipFrom', title: 'What the new clip starts from', onchange: (e) => this.openNewClip(true, { from: e.target.value }) },
        ...[['blank', 'Blank'], ['clip', 'A copy of one of its clips'], ['record', '🎥 Recorded from motion capture'], ['bvh', '🦴 From a BVH or FBX file']].map(([k, l]) => el('option', { value: k, selected: k === S.from, disabled: (k === 'record' || k === 'bvh') && !!mwhy }, l)));
      B.append(el('div', { class: 'wbRow' }, el('strong', {}, 'New animation'), from,
        el('input', { type: 'text', placeholder: 'its name', value: S.name, style: 'width:100px', 'data-id': 'wbNewClipName', onchange: (e) => (S.name = e.target.value) })));
      if (S.from === 'clip') B.append(el('div', { class: 'wbRow' }, el('span', { class: 'wbSmall' }, 'from'),
        el('select', { 'data-id': 'wbNewClipSource', onchange: (e) => (S.source = e.target.value) }, el('option', { value: '' }, '(choose)'), ...D.animations.map((a) => el('option', { value: a.id, selected: a.id === S.source }, a.name)))));
      // (FEAT-171, moved here by FEAT-314: a person's skeleton tracked from a video; else why not)
      if (mwhy) B.append(el('div', { class: 'wbRow', 'data-id': 'wbMocap' }, el('span', { class: 'wbSmall' }, '🎥 Motion capture'), el('span', { class: 'wbSmall' }, mwhy)));
      else if (S.from === 'record') B.append(el('div', { class: 'wbRow', 'data-id': 'wbMocap' },
        el('input', { type: 'file', accept: 'video/*,.gif', 'data-id': 'wbMocapFile', title: 'A video (or a GIF) of a person, the whole body in view: tracked by MediaPipe’s pose, retargeted onto the skeleton', onchange: (e) => (S.file = e.target.files?.[0] ?? null) }),
        el('select', { title: 'The pose model: lite is fast, heavy is exact', onchange: (e) => (S.model = e.target.value) }, ...['lite', 'full', 'heavy'].map((k) => el('option', { value: k, selected: k === S.model }, k))),
        el('label', { class: 'wbSmall' }, el('input', { type: 'checkbox', checked: S.mirror, onchange: (e) => (S.mirror = e.target.checked) }), ' mirror')));
      // (FEAT-340: a BVH the user brings, retargeted onto the skeleton as the video is: rig/bvhImport.js; FEAT-369: or a
      // Mixamo / Agora FBX or a rigged GLB, its skeleton's motion by its map: rig/skeletonMotion.js)
      else if (S.from === 'bvh') B.append(el('div', { class: 'wbRow', 'data-id': 'wbBvh' },
        el('input', { type: 'file', accept: '.bvh,.fbx,.glb,.gltf', 'data-id': 'wbBvhFile', title: 'A BVH motion file, or an FBX / GLB with a skeleton and an animation (Mixamo: mixamorig bones, src/files/rules/skeletonMaps.json; else its joints by name: src/files/rules/bvhNames.json), retargeted onto the skeleton', onchange: (e) => (S.file = e.target.files?.[0] ?? null) }),
        el('label', { class: 'wbSmall' }, el('input', { type: 'checkbox', checked: !!S.travel, onchange: (e) => (S.travel = e.target.checked) }), ' keep its travel'),
        el('label', { class: 'wbSmall', title: 'Its licence forbids sharing it (Agora, Fab Standard…): kept in this browser, never written to the project. A Mixamo file is local-only by itself.' }, el('input', { type: 'checkbox', 'data-id': 'wbBvhLocal', checked: !!S.localOnly, onchange: (e) => (S.localOnly = e.target.checked) }), ' 🔒 local-only')));
      B.append(el('div', { class: 'wbRow' },
        el('button', { 'data-id': rec ? 'wbMocapGo' : 'wbNewClipGo', title: rec ? 'Make the clip from the video or the BVH: in its clips, opened in the clip editor' : 'Make the clip', disabled: (S.from === 'record' || S.from === 'bvh') && !rec, onclick: () => this.createClip() }, rec ? (S.from === 'bvh' ? '⤒ Import' : '⏺ Record') : 'Create'),
        el('button', { onclick: () => this.openNewClip(false) }, 'Cancel')));
      return B;
    },
    /** Animations › motion capture (FEAT-171): a video of a person → a clip of its skeleton, in its animations. */
    async recordMocap(spec = {}) {
      const why = (o.mocap ? o.mocap.why?.() ?? null : 'Motion capture is not wired here.');
      if (why) return this.fail(why), null;
      if (!spec.file) return this.fail(spec.bvh ? 'Choose a .bvh, .fbx or .glb file.' : 'Choose a video (or a GIF) of a person, the whole body in view.'), null;
      this.status = spec.bvh ? 'BVH / FBX: reading and retargeting…' : 'Motion capture: loading MediaPipe and its pose model…';
      this.render();
      try {
        const r = await o.mocap.record({ ...spec, onProgress: (u, m) => ((this.status = `Motion capture: ${m ?? ''} ${Math.round((u ?? 0) * 100)}%`), this.render()) });
        if (r?.id) {
          const D = this.curRig();
          if (!D.animations.some((a) => a.clip === r.id)) this.addAnimation({ name: spec.name || r.id, target: 'agent', clip: r.id, length: r.length ?? 1 });
        }
        this.status = r?.msg ?? (r?.id ? `Recorded: ${r.id}` : 'Nothing recorded.');
      } catch (e) {
        this.status = `Error: ${e?.message ?? e}`;
      }
      this.render();
      return this.status;
    },
    /** Animations › keys and IK on a timeline (FEAT-171): its bones keyed (a clip, or a new one). */
    openKeys(id = null) {
      const K = o.keys?.();
      if (!K || K.why) return this.fail(K?.why ?? 'No keys here.'), null;
      const r = K.open(id);
      if (typeof r === 'string') this.status = r;
      this.render();
      return r;
    },
    /* ---------- the item's rig file (rig/rigFiles.js) ---------- */
    /** { file, id, rig } of the item on the bench, or null (an item without a rig file: saved in this browser only). */
    fileOf() {
      return rigFileOfItem(this.id);
    },
    /** The rig file's animations, events, zones and joints into the item (what it plays from the file). */
    loadFromFile() {
      const F = this.fileOf();
      if (!F) return this.fail(`“${this.id}” has no rig file.`);
      this.loadRig(F.rig);
      this.status = `Loaded ${F.file}${RIG_FILE_EXT} (${F.id}): ${(F.rig.animations ?? []).length} animations, ${(F.rig.events ?? []).length} events${F.rig.acts ? `, ${F.rig.acts.length} acts` : ''}.`;
      this.render();
      return this.rigs[this.id];
    },
    /**
     * FEAT-314: a .rig.json imported (the ▾ picker's File › Import rig file…): read and checked, kept in this browser in
     * place of the item's file (its rig: the one of the item's id, else the file's first), its rig loaded into the item.
     * An item without a rig file: its rig loaded (kept with the item in this browser). → the rig, or null.
     */
    importRigFile(text, name = 'the file') {
      let file;
      try {
        file = readRigFile(text);
      } catch (e) {
        return this.fail(`${name}: ${e.message}`), null;
      }
      const F = this.fileOf();
      const id = F && file.rigs[F.id] ? F.id : Object.keys(file.rigs)[0];
      const r = file.rigs[id];
      if (F) keepRigFile(F.file, { ...file, rigs: { ...file.rigs, [F.id]: r } }, storage);
      this.loadRig(r);
      this.status = `Imported ${name} (${id}): ${(r.animations ?? []).length} animations, ${(r.events ?? []).length} events${F ? `, kept as ${F.file}${RIG_FILE_EXT} in this browser` : ''}.`;
      this.render();
      return this.rigs[this.id];
    },
    /** FEAT-314: this browser's copy of its rig file forgotten, the built-in loaded again. */
    revertRigFile() {
      const F = this.fileOf();
      if (!F) return this.fail(`“${this.id}” has no rig file.`);
      forgetRigFile(F.file, storage);
      return this.loadFromFile();
    },
    /** A rig's animations, events, zones, joints and tables into the item (what it plays). */
    loadRig(r) {
      this.rigs[this.id] = normalizeRigDef({ ...this.curRig(), id: this.id, label: r.label ?? this.id, object: r.object ?? this.id, animations: r.animations ?? [], events: r.events ?? [], ...(r.hitZones ? { hitZones: r.hitZones } : {}), ...(r.joints ? { joints: r.joints } : {}), ...(r.skeleton ? { skeleton: r.skeleton } : {}), ...(r.attach ? { attach: r.attach } : {}), ...(r.contacts ? { contacts: r.contacts } : {}), ...(r.forces ? { forces: r.forces } : {}), ...Object.fromEntries(['ragdoll', 'bones', 'digits', 'chains', 'poses', 'muscles', 'tuning', 'layout', 'munitions', 'weights', 'clips', 'benchProps', 'propTracks'].filter((k) => r[k]).map((k) => [k, r[k]])) });
      this.saveRig();
      o.onProps?.(this.rigs[this.id], this.id);
      return this.rigs[this.id];
    },
    /**
     * The item's changes saved into its rig file: kept in this browser (its driver reads it from the next load); with
     * project, 💾 Save to the project: written into public/examples/rigs/<file>.rig.json through the dev server
     * (WP-SAVEUNIFORM: none, said so); with download, ⇩ Export: handed over as <file>.rig.json (o.save: tests'). Never
     * a download unless asked. → the file.
     */
    async saveToFile({ download = false, project = false } = {}) {
      const F = this.fileOf();
      if (!F) return this.fail(`“${this.id}” has no rig file.`);
      const D = this.curRig();
      const file = withRigEdits(rigFile(F.file), { [F.id]: D });
      const kept = keepRigFile(F.file, file, storage);
      const name = `${F.file}${RIG_FILE_EXT}`;
      const said = [`Saved ${name}${kept ? ' (kept in this browser: played from the next load)' : ''}.`];
      if (project) {
        const R = await saveToProject(o.saveRigFile ?? (() => saveRigFileToProject(F.file, rigFileText(file))), { file: `public/examples/rigs/${name}` });
        said.push(R.msg);
        this.projectSaved = R.out;
      }
      if (download) said.push((await exportFile(rigFileText(file), name, { save: o.save, dir: 'public/examples/rigs/' })).msg);
      this.status = said.join(' ');
      this.render();
      return file;
    },
    /** Its acts (the rig file's: the dragon's, the phoenix's, the helicopter's), played on the stage. */
    acts() {
      return this.fileOf()?.rig?.acts ?? [];
    },
    playAct(id) {
      const name = actLabels(this.acts())[id];
      if (!name) return this.fail(`No act “${id}”.`);
      const r = o.onAct?.(id, this.id);
      this.status = `▶ ${name}${r === false ? ' (not on the stage)' : ''}.`;
      this.render();
      return name;
    },
    /* ---------- tuning (PLAN3 HH, FEAT-206 R1): its rig file's numbers, a table of values with their units and ranges ---------- */
    /** Its tuning: as edited here (saved with the rig), else its rig file's ({} when it has none). */
    tuningTable() {
      const D = this.curRig();
      return D.tuning ? tuningTable({ tuning: D.tuning }) : tuningTable(this.fileOf()?.rig);
    },
    /** Its drivers' live tables set again from the table (rig/rigTuning.js retune): the edit plays at once. */
    retuneLive(T) {
      const F = this.fileOf();
      const n = F ? retune(`${F.file}#${F.id}`, T) : 0;
      o.onTuning?.(T, this.id);
      return n;
    },
    /** One value changed (within its range): live at once, saved with the rig (its file on 💾). → the table. */
    setTuning(key, value) {
      try {
        const T = setTuningValue(this.tuningTable(), key, value);
        this.rigs[this.id] = { ...this.curRig(), tuning: T };
        this.saveRig();
        const n = this.retuneLive(T);
        const E = T[key];
        this.status = `${key} = ${JSON.stringify(E.value)}${E.unit ? ` ${E.unit}` : ''}${n ? ' (live)' : ''}${this.fileOf() ? ' (💾 Save to the project writes it into its rig file)' : ''}.`;
        this.render();
        return T;
      } catch (e) {
        return this.fail(e.message);
      }
    },
    /** Its edits dropped: the rig file's values again. */
    resetTuning() {
      const D = { ...this.curRig() };
      delete D.tuning;
      this.rigs[this.id] = D;
      this.saveRig();
      const T = this.tuningTable();
      this.retuneLive(T);
      this.status = 'Tuning: the rig file’s values.';
      this.render();
      return T;
    },
    /** The tuning's groups folded (WP-F: one header per group; kept while the page is open). */
    tuningFolded: new Set(),
    tuningBlock() {
      const T = this.tuningTable();
      const secs = tuningSections(T);
      const B = el('div', { style: 'display:grid;gap:4px', 'data-id': 'wbTuning' });
      B.append(el('div', { class: 'wbRow' }, el('strong', {}, 'Tuning'), el('span', { class: 'wbSmall' }, this.fileOf() ? `its rig file’s numbers (${this.fileOf().file}${RIG_FILE_EXT})` : 'no rig file'),
        el('button', { title: 'The rig file’s values again', 'data-id': 'wbTuningReset', onclick: () => this.resetTuning() }, '↺ File’s values')));
      if (!secs.length) B.append(el('p', { class: 'wbSmall' }, 'No tuning in its rig file: a tuning section ({ key: { value, unit, min, max, note } }) puts its numbers here.'));
      const row = (r) => {
        const input = r.number
          ? el('input', { type: 'number', value: r.value, step: r.step ?? 'any', ...(r.min != null ? { min: r.min } : {}), ...(r.max != null ? { max: r.max } : {}), title: r.note ?? r.key, style: 'width:80px', onchange: (e) => this.setTuning(r.key, e.target.value) })
          : el('input', { type: 'text', value: JSON.stringify(r.value), title: `${r.note ?? r.key} (JSON)`, style: 'width:140px', onchange: (e) => { try { this.setTuning(r.key, JSON.parse(e.target.value)); } catch (er) { this.fail(er.message); } } });
        return el('div', { class: 'wbRow', 'data-tuning': r.key }, el('span', { style: 'width:90px', title: r.key }, r.name ?? r.key), input,
          el('span', { class: 'wbSmall' }, r.unit ?? ''),
          el('span', { class: 'wbSmall' }, r.min != null || r.max != null ? `${r.min ?? '−∞'} … ${r.max ?? '∞'}` : ''),
          el('span', { class: 'wbSmall' }, r.note ?? ''));
      };
      // (grouped tuning, 'rudder.turnRate': one header per group, its keys under it without the group's name; a table of
      // no groups as before, its rows bare)
      const grouped = secs.some((s) => s.group);
      for (const S of secs) {
        if (!grouped) {
          B.append(...S.rows.map(row));
          continue;
        }
        const open = !this.tuningFolded.has(S.group);
        const head = el('button', {
          class: 'wbTuneHead', 'data-tuning-group': S.group, title: `${S.rows.length} values${S.group ? ` (${S.group}.…)` : ''}: fold or unfold`,
          style: 'text-align:left;font-weight:600;background:#1d2228',
          onclick: () => (this.tuningFolded.has(S.group) ? this.tuningFolded.delete(S.group) : this.tuningFolded.add(S.group), this.render()),
        }, `${open ? '▾' : '▸'} ${S.label} · ${S.rows.length}`);
        B.append(head);
        if (open) B.append(el('div', { style: 'display:grid;gap:4px;margin-left:10px', 'data-tuning-rows': S.group }, ...S.rows.map(row)));
      }
      return B;
    },
    /* ---------- munitions (FEAT-243): its rig file's rounds, shells, rockets and missiles, edited live like its tuning ---------- */
    /** Its munitions section: as edited here (saved with the rig), else its rig file's ({} when it has none). */
    munitionsTable() {
      const D = this.curRig();
      return JSON.parse(JSON.stringify(D.munitions ?? this.fileOf()?.rig?.munitions ?? {}));
    },
    /** Its readers' live munitions set again (rig/munitions.js remunition): a shot fired after it flies by it. */
    remunitionLive(T) {
      const F = this.fileOf();
      const n = F ? remunition(`${F.file}#${F.id}`, T) : 0;
      o.onMunitions?.(T, this.id);
      return n;
    },
    /** One munition's value (path 'v0', 'motor.burn', 'game.he'; '' takes it out): live at once, saved with the rig. */
    setMunition(id, path, value) {
      try {
        const T = setMunitionValue(this.munitionsTable(), id, path, value);
        const bad = checkMunition(T[id]);
        this.rigs[this.id] = { ...this.curRig(), munitions: T };
        this.saveRig();
        const n = this.remunitionLive(T);
        this.status = `${id}.${path} = ${JSON.stringify(path.split('.').reduce((a, k) => a?.[k], T[id]) ?? null)}${n ? ' (live)' : ''}${bad.length ? ` (check: ${bad.join('; ')})` : ''}${this.fileOf() ? ' (💾 Save to the project writes it into its rig file)' : ''}.`;
        this.render();
        return T;
      } catch (e) {
        return this.fail(e.message);
      }
    },
    /** Its munitions' edits dropped: the rig file's again. */
    resetMunitions() {
      const D = { ...this.curRig() };
      delete D.munitions;
      this.rigs[this.id] = D;
      this.saveRig();
      const T = this.munitionsTable();
      this.remunitionLive(T);
      this.status = 'Munitions: the rig file’s values.';
      this.render();
      return T;
    },
    munitionsBlock() {
      const T = this.munitionsTable();
      const all = munitionsOf({ munitions: T });
      const B = el('div', { style: 'display:grid;gap:4px', 'data-id': 'wbMunitions' });
      B.append(el('div', { class: 'wbRow' }, el('strong', {}, 'Munitions'), el('span', { class: 'wbSmall' }, this.fileOf() ? `what it fires (${this.fileOf().file}${RIG_FILE_EXT}: rig/munitions.js)` : 'no rig file'),
        el('button', { title: 'The rig file’s munitions again', 'data-id': 'wbMunitionsReset', onclick: () => this.resetMunitions() }, '↺ File’s values')));
      if (!Object.keys(all).length) B.append(el('p', { class: 'wbSmall' }, 'No munitions in its rig file: a munitions section ({ id: { label, kind, calibre, mass, v0, drag, warhead, motor, game } }) puts its rounds here.'));
      const at = (m, path) => path.split('.').reduce((a, k) => a?.[k], m);
      for (const [id, m] of Object.entries(all)) {
        const fields = [...MUNITION_FIELDS.filter((f) => at(m, f.path) !== undefined), ...Object.entries(m.game ?? {}).filter(([, v]) => typeof v === 'number').map(([k]) => ({ path: `game.${k}`, unit: '', note: 'The game’s number for it' }))];
        B.append(el('div', { style: 'font-weight:600', 'data-munition': id }, `${m.label ?? id} · ${m.kind} (${id})`));
        B.append(el('div', { style: 'display:grid;gap:4px;margin-left:10px' }, ...fields.map((f) => el('div', { class: 'wbRow', 'data-munition-field': `${id}.${f.path}` },
          el('span', { style: 'width:110px', title: f.path }, f.path),
          el('input', { type: 'number', value: at(m, f.path), step: 'any', title: f.note, style: 'width:90px', onchange: (e) => this.setMunition(id, f.path, e.target.value) }),
          el('span', { class: 'wbSmall' }, f.unit),
          el('span', { class: 'wbSmall' }, f.note)))));
      }
      return B;
    },
    /* ---------- layout (PLAN3 HH, FEAT-206 R3): frames, points, boxes, spaces and parts placed by a table ---------- */
    layoutUndo: [],
    layoutRedo: [],
    layoutPicked: null,
    layoutContext: {},
    /** The key its rig file's rig is kept under in the store (the assistant's edits: rig/rigLayoutEdit.js). */
    layoutKey() {
      const F = this.fileOf();
      return F ? `${F.file}#${F.id}` : null;
    },
    /** Its layout: as edited here, else as the assistant left it, else its rig file's ({} when none). */
    layout() {
      const k = this.layoutKey();
      return this.curRig().layout ?? (k ? this.rigs[k]?.layout : null) ?? JSON.parse(JSON.stringify(this.fileOf()?.rig?.layout ?? {}));
    },
    /** The context its conditions and "$name"s read: its tuning's values, then what is set here (the flags). */
    layoutCtx() {
      return { ...tuningOf({ tuning: this.tuningTable() }), ...this.layoutContext };
    },
    /** The layout set: one undo step, saved with the rig (its file on 💾), on the stage at once. */
    setLayout(L, what = 'Layout changed') {
      this.layoutUndo.push(this.layout());
      if (this.layoutUndo.length > 100) this.layoutUndo.shift();
      this.layoutRedo = [];
      return this.putLayout(L, what);
    },
    putLayout(L, what) {
      this.rigs[this.id] = { ...this.curRig(), layout: L };
      const k = this.layoutKey();
      if (k && this.rigs[k]) this.rigs[k] = { ...this.rigs[k], layout: L };
      this.saveRig();
      const bad = checkLayout(L);
      this.status = `${what}${bad.length ? ` (${bad.join('; ')})` : ''}${this.fileOf() ? ' (💾 Save to the project writes it into its rig file)' : ''}.`;
      this.showLayout();
      this.render();
      return L;
    },
    /** It drawn on the stage (its gizmos), or taken off (another section). */
    showLayout(on = this.section === 'layout' && this.open) {
      o.onLayout?.(on ? this.layout() : null, this.layoutCtx(), this);
    },
    undoLayout() {
      if (!this.layoutUndo.length) return this.fail('Nothing to undo in the layout.');
      this.layoutRedo.push(this.layout());
      return this.putLayout(this.layoutUndo.pop(), 'Layout: undone');
    },
    redoLayout() {
      if (!this.layoutRedo.length) return this.fail('Nothing to redo in the layout.');
      this.layoutUndo.push(this.layout());
      return this.putLayout(this.layoutRedo.pop(), 'Layout: redone');
    },
    /** An edit of rig/rigLayoutEdit.js on its layout (its reason shown when it cannot). */
    layoutEdit(fn, what) {
      try {
        return this.setLayout(fn(this.layout()), what);
      } catch (e) {
        return this.fail(e.message);
      }
    },
    addLayoutPart(part) {
      return this.layoutEdit((L) => addPart(L, part), `Part added: ${part?.object ?? '?'}`);
    },
    updateLayoutPart(id, patch) {
      return this.layoutEdit((L) => updatePart(L, id, patch), `Part “${id}” changed`);
    },
    removeLayoutPart(id) {
      return this.layoutEdit((L) => removePart(L, id), `Part “${id}” removed`);
    },
    setLayoutRepeat(id, repeat) {
      return this.layoutEdit((L) => setRepeat(L, id, repeat), `Part “${id}”: its repeat`);
    },
    /** A frame, point, box or space set (null: removed). */
    setLayoutItem(kind, name, value) {
      return this.layoutEdit((L) => setItem(L, kind, name, value), `${kind} “${name}” ${value == null ? 'removed' : 'set'}`);
    },
    /** One moved (the gizmo's, or typed): ref 'part:<id>', 'point:<name>' …; { at, rot } or { by }. */
    moveLayout(ref, move) {
      return this.layoutEdit((L) => moveItem(L, ref, move), `${ref} moved`);
    },
    /** The picked one removed (the gizmo's Delete). */
    removeLayoutRef(ref) {
      const [kind, name] = String(ref).split(':');
      return kind === 'part' ? this.removeLayoutPart(name) : this.setLayoutItem(kind, name, null);
    },
    /** One picked (the gizmo's click, or its row's ◎): its row marked and in view. */
    pickLayout(ref) {
      this.layoutPicked = ref;
      this.render();
      const row = ref && panel.querySelector?.(`[data-ref="${CSS?.escape ? CSS.escape(ref) : ref}"]`);
      row?.scrollIntoView?.({ block: 'nearest' });
      return ref;
    },
    layoutBlock() {
      const L = this.layout();
      const B = el('div', { style: 'display:grid;gap:4px', 'data-id': 'wbLayout' });
      const ctxIn = el('input', { type: 'text', value: JSON.stringify(this.layoutContext), title: 'The context its conditions and "$name"s read (its tuning’s values under these): {"cabFront":true,"storeys":2}', style: 'width:180px', 'data-id': 'wbLayoutCtx', onchange: (e) => { try { this.layoutContext = JSON.parse(e.target.value || '{}'); this.showLayout(); this.render(); } catch (er) { this.fail(er.message); } } });
      B.append(el('div', { class: 'wbRow', title: RIG_NAV.text.layoutNote }, el('strong', {}, 'Layout'),
        el('button', { title: 'Undo the last layout change', 'data-id': 'wbLayoutUndo', onclick: () => this.undoLayout() }, '↶'),
        el('button', { title: 'Redo', onclick: () => this.redoLayout() }, '↷'),
        el('button', { title: this.fileOf() ? saveTitle(`public/examples/rigs/${this.fileOf().file}${RIG_FILE_EXT}`) : 'It has no rig file', 'data-id': 'wbLayoutSave', onclick: () => this.saveToFile({ project: true }) }, SAVE_LABEL),
        el('button', { title: this.fileOf() ? exportTitle(`${this.fileOf().file}${RIG_FILE_EXT}`, 'public/examples/rigs/') : 'It has no rig file', 'data-id': 'wbLayoutExport', onclick: () => this.saveToFile({ download: true }) }, EXPORT_LABEL),
        el('span', { class: 'wbSmall' }, 'context'), ctxIn,
        el('button', { title: 'Move the picked one (the gizmo)', onclick: () => o.onLayoutMode?.('translate') }, '✥'),
        el('button', { title: 'Turn the picked one', onclick: () => o.onLayoutMode?.('rotate') }, '⟳'),
        el('span', { class: 'wbSmall' }, `${layoutParts(L, this.layoutCtx()).length} placed`)));
      // (FEAT-381: what it is for, said: the user added a seat and saw only an icon)
      B.append(el('p', { class: 'wbSmall', 'data-id': 'wbLayoutNote' }, RIG_NAV.text.layoutNote));
      const v3 = (v, on, title) => el('input', { type: 'text', value: (v ?? [0, 0, 0]).join(', '), title, style: 'width:86px', onchange: (e) => on(e.target.value.split(/[,\s]+/).filter(Boolean).map((x) => (x.startsWith('$') ? x : +x))) });
      const pick = (ref) => el('button', { class: this.layoutPicked === ref ? 'on' : '', title: 'Pick it (the gizmo on it)', onclick: () => (o.onLayoutPick?.(ref), this.pickLayout(ref)) }, '◎');
      // (the picked one's row marked: the gizmo's pick and the row's ◎ the same)
      const rowOf = (ref, attrs, ...kids) => el('div', { class: 'wbRow', 'data-ref': ref, ...(this.layoutPicked === ref ? { 'data-picked': '1', style: 'outline:1px solid #f93;background:rgba(255,153,51,0.12)' } : {}), ...attrs }, ...kids);
      const frameNames = Object.keys(L.frames ?? {});
      // parts
      B.append(el('div', { class: 'wbRow' }, el('strong', {}, 'Parts')));
      for (const P of readParts(L.parts)) {
        const ref = `part:${P.id}`;
        const R = Array.isArray(P.repeat) ? P.repeat[0] : P.repeat;
        const rep = (patch) => this.setLayoutRepeat(P.id, { axis: 'x', count: 1, ...(R ?? {}), ...patch });
        const numOrRef = (x) => (x === '' ? undefined : String(x).startsWith('$') ? x : +x);
        const axisSel = el('select', { title: 'Repeat along', onchange: (e) => (e.target.value ? rep({ axis: e.target.value }) : this.setLayoutRepeat(P.id, null)) }, el('option', { value: '' }, '—'), ...['x', 'y', 'z'].map((a) => el('option', { value: a, selected: R?.axis === a }, a)));
        const repIn = (k, t) => el('input', { type: 'text', value: R?.[k] ?? '', placeholder: k, title: t, style: 'width:42px', onchange: (e) => rep({ [k]: numOrRef(e.target.value) }) });
        const axes = (key) => ['x', 'y', 'z'].map((a) => el('label', { class: 'wbSmall', title: `${key} ${a}` }, el('input', { type: 'checkbox', checked: (P[key] ?? []).includes(a), onchange: (e) => this.updateLayoutPart(P.id, { [key]: e.target.checked ? [...(P[key] ?? []), a] : (P[key] ?? []).filter((x) => x !== a) }) }), a));
        B.append(rowOf(ref, { 'data-part': P.id }, pick(ref), el('span', { style: 'width:70px' }, P.id),
          el('input', { type: 'text', value: P.object, title: 'Its library object', style: 'width:150px', onchange: (e) => this.updateLayoutPart(P.id, { object: e.target.value }) }),
          el('input', { type: 'text', value: P.into ?? '', placeholder: 'into', title: 'The host’s part it goes into', style: 'width:60px', onchange: (e) => this.updateLayoutPart(P.id, { into: e.target.value || null }) }),
          el('input', { type: 'text', value: P.frame ?? '', placeholder: 'frame', title: 'Its frame', style: 'width:60px', onchange: (e) => this.updateLayoutPart(P.id, { frame: e.target.value || null }) }),
          el('span', { class: 'wbSmall' }, 'at'), v3(P.at, (at) => this.updateLayoutPart(P.id, { at }), 'At (m)'),
          el('span', { class: 'wbSmall' }, 'rot'), v3(P.rot, (rot) => this.updateLayoutPart(P.id, { rot }), 'Turn (°)'),
          el('span', { class: 'wbSmall' }, 'repeat'), axisSel, repIn('count', 'How many (or $name)'), repIn('spacing', 'm apart'), repIn('from', 'The first’s offset'), repIn('to', 'The last’s (count spread from..to)'),
          el('span', { class: 'wbSmall' }, 'mirror'), ...axes('mirror'), el('span', { class: 'wbSmall' }, 'flip'), ...axes('flip'),
          el('input', { type: 'text', value: P.when == null ? '' : typeof P.when === 'string' ? P.when : JSON.stringify(P.when), placeholder: 'when', title: 'Its condition: flag, !flag, or { all | any | not }', style: 'width:70px', onchange: (e) => { const v = e.target.value.trim(); let w = v || null; if (v.startsWith('{')) { try { w = JSON.parse(v); } catch (er) { return this.fail(er.message); } } this.updateLayoutPart(P.id, { when: w }); } }),
          el('button', { title: 'Remove it', onclick: () => this.removeLayoutPart(P.id) }, '✕')));
      }
      const newObj = el('input', { type: 'text', placeholder: 'library object', style: 'width:150px', 'data-id': 'wbNewPartObject' });
      const newInto = el('input', { type: 'text', placeholder: 'into', style: 'width:60px' });
      const newFrame = el('input', { type: 'text', placeholder: 'frame', style: 'width:60px' });
      B.append(el('div', { class: 'wbRow' }, newObj, newInto, newFrame, el('button', { 'data-id': 'wbAddPart', title: 'A part: a library object put into a part of it, in a frame', onclick: () => newObj.value && this.addLayoutPart({ object: newObj.value, ...(newInto.value ? { into: newInto.value } : {}), ...(newFrame.value ? { frame: newFrame.value } : {}) }) }, '＋ Part')));
      // points, by type
      B.append(el('div', { class: 'wbRow' }, el('strong', {}, 'Points')));
      for (const [name, P] of Object.entries(L.points ?? {})) {
        const { type, at, rot, frame, ...data } = P;
        const setP = (patch) => this.setLayoutItem('point', name, Object.fromEntries(Object.entries({ ...P, ...patch }).filter(([, v]) => v != null && v !== '')));
        const types = [...new Set([...Object.keys(POINT_TYPES), type].filter(Boolean))];
        B.append(rowOf(`point:${name}`, { 'data-point': name }, pick(`point:${name}`), el('span', { style: 'width:80px' }, `${POINT_TYPES[type]?.icon ?? '•'} ${name}`),
          el('select', { title: 'Its type', 'data-id': 'wbPointType', onchange: (e) => setP({ type: e.target.value }) }, ...types.map((t) => el('option', { value: t, selected: t === type }, `${POINT_TYPES[t]?.icon ?? '•'} ${t}`))),
          el('span', { class: 'wbSmall' }, 'at'), v3(at, (v) => setP({ at: v }), 'At (m)'),
          el('span', { class: 'wbSmall' }, 'rot'), v3(rot, (v) => setP({ rot: v.some((x) => x) ? v : null }), 'Turn (°)'),
          el('select', { title: 'Its frame', onchange: (e) => setP({ frame: e.target.value || null }) }, el('option', { value: '' }, '— frame'), ...[...new Set([...frameNames, frame].filter(Boolean))].map((f) => el('option', { value: f, selected: f === frame }, f))),
          // (FEAT-381: a seat's pose: the person drawn sitting there in it)
          type === 'seat' ? el('select', { title: `🪑 ${RIG_NAV.text.seatNote}`, 'data-id': 'wbSeatPose', onchange: (e) => setP({ pose: e.target.value }) }, ...Object.entries(SEAT_POSES).map(([k, l]) => el('option', { value: k, selected: k === (data.pose ?? 'sit') }, l))) : '',
          el('input', { type: 'text', value: JSON.stringify(data), title: `Its own fields (${(POINT_TYPES[type]?.fields ?? []).join(', ') || 'any'})`, style: 'width:120px', onchange: (e) => { try { this.setLayoutItem('point', name, { type, at, ...(rot ? { rot } : {}), ...(frame ? { frame } : {}), ...JSON.parse(e.target.value || '{}') }); } catch (er) { this.fail(er.message); } } }),
          el('button', { title: 'Remove it', onclick: () => this.setLayoutItem('point', name, null) }, '✕')));
      }
      const typeSel = el('select', { 'data-id': 'wbNewPointType' }, ...Object.entries(POINT_TYPES).map(([k, t]) => el('option', { value: k }, `${t.icon} ${k}`)));
      const newName = el('input', { type: 'text', placeholder: 'name', style: 'width:80px' });
      B.append(el('div', { class: 'wbRow' }, typeSel, newName, el('button', { 'data-id': 'wbAddPoint', title: 'A typed point at its middle (move it with the gizmo): 🪑 a seat is drawn as a person sitting there', onclick: () => { const t = typeSel.value; const n = newName.value || `${t}${Object.keys(L.points ?? {}).length + 1}`; this.setLayoutItem('point', n, { type: t, at: [0, 0, 0], ...(t === 'seat' ? { pose: 'sit' } : {}) }); } }, '＋ Point')));
      // frames, boxes, spaces: each as its JSON
      for (const kind of ['frame', 'box', 'space']) {
        const key = LAYOUT_KINDS[kind];
        B.append(el('div', { class: 'wbRow' }, el('strong', {}, key[0].toUpperCase() + key.slice(1))));
        for (const [name, V] of Object.entries(L[key] ?? {}))
          B.append(rowOf(`${kind}:${name}`, { [`data-${kind}`]: name }, pick(`${kind}:${name}`), el('span', { style: 'width:80px' }, name),
            el('input', { type: 'text', value: JSON.stringify(V), style: 'width:260px', onchange: (e) => { try { this.setLayoutItem(kind, name, JSON.parse(e.target.value)); } catch (er) { this.fail(er.message); } } }),
            el('button', { title: 'Remove it', onclick: () => this.setLayoutItem(kind, name, null) }, '✕')));
        const nn = el('input', { type: 'text', placeholder: `new ${kind}`, style: 'width:80px' });
        B.append(el('div', { class: 'wbRow' }, nn, el('button', { onclick: () => nn.value && this.setLayoutItem(kind, nn.value, kind === 'frame' ? { at: [0, 0, 0] } : { type: kind === 'box' ? 'walk' : 'room', min: [0, 0, 0], max: [1, 1, 1] }) }, `＋ ${kind}`)));
      }
      return B;
    },
    /* ---------- the transport of an animation (FEAT-171): play, stop, scrub, speed, loop ---------- */
    transport: { anim: null, t: 0, playing: false, speed: 1, loop: false },
    setTransport(patch = {}) {
      const T = (this.transport = { ...this.transport, ...patch });
      const a = this.curRig().animations.find((x) => x.id === T.anim) ?? null;
      if (a) T.t = Math.max(0, Math.min(a.length, +T.t || 0));
      o.onPlay?.(a, T, this.id);
      this.render();
      return T;
    },
    playAnimation(id) {
      const a = this.curRig().animations.find((x) => x.id === id || x.name === id);
      if (!a) return this.fail(`No animation “${id}”.`);
      return this.setTransport({ anim: a.id, t: 0, playing: true, speed: a.speed ?? 1, loop: !!a.loop });
    },
    /* ---------- FEAT-316: other objects on the bench, animated with it (rig/benchProps.js) ---------- */
    /** The objects on its bench: [{ id, object, label, at, rot, scale, grip }]. */
    benchProps() {
      return (this.curRig().benchProps ?? []).slice();
    },
    /** A def changed: kept with the rig (its file on 💾), on the stage at once. */
    propsChanged(D, what) {
      this.rigs[this.id] = normalizeRigDef(D);
      this.saveRig();
      o.onProps?.(this.rigs[this.id], this.id);
      if (what) this.status = `${what}${this.fileOf() ? ' (💾 Save to the project writes it into its rig file)' : ''}.`;
      this.render();
      return this.rigs[this.id];
    },
    /** ＋ Add object: a 📦 library object beside it (its grip points on its sides by its shape). */
    addProp(object, label = null) {
      try {
        const D = addBenchProp(this.curRig(), { object, label: label ?? o.objectName?.(object) ?? null, shape: o.objectShape?.(object) ?? null });
        return this.propsChanged(D, `＋ ${D.benchProps.at(-1).label} on the bench`).benchProps.at(-1);
      } catch (e) {
        return this.fail(e.message), null;
      }
    },
    removeProp(id) {
      return this.propsChanged(removeBenchProp(this.curRig(), id), `✕ ${id} off the bench`);
    },
    /** ＋ Add object: a dialog to search the 📦 library and pick one (grouped by its tags). */
    openObjectPicker(objs = (o.libraryObjects?.() ?? [])) {
      const list = (objs ?? []).slice();
      if (!list.length) return this.fail('No library objects.'), null;
      if (typeof document === 'undefined' || !document.body) return this.fail('No document.'), null;
      const back = document.createElement('div');
      back.style.cssText = 'position:fixed;inset:0;z-index:1000;background:rgba(0,0,0,.4);display:flex;align-items:center;justify-content:center';
      const box = document.createElement('div');
      box.style.cssText = 'width:min(480px,92vw);max-height:80vh;display:flex;flex-direction:column;background:#1f2228;color:#e8e8ea;border:1px solid #3a3f48;border-radius:10px;box-shadow:0 12px 40px rgba(0,0,0,.5);font:14px system-ui,sans-serif';
      const head = document.createElement('div');
      head.style.cssText = 'padding:12px;border-bottom:1px solid #3a3f48';
      const title = document.createElement('div');
      title.textContent = 'Add object';
      title.style.cssText = 'font-weight:600;margin-bottom:8px';
      const input = document.createElement('input');
      input.type = 'text';
      input.placeholder = 'Search objects…';
      input.style.cssText = 'width:100%;box-sizing:border-box;padding:7px 9px;border-radius:6px;border:1px solid #4a505c;background:#14161a;color:inherit;font:inherit';
      head.append(title, input);
      const body = document.createElement('div');
      body.style.cssText = 'flex:1;overflow:auto;padding:8px 12px';
      box.append(head, body);
      back.append(box);
      document.body.append(back);
      const close = () => { back.remove(); document.removeEventListener('keydown', keyHandler, true); };
      const keyHandler = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } };
      document.addEventListener('keydown', keyHandler, true);
      back.addEventListener('pointerdown', (e) => { if (e.target === back) close(); });
      const render = () => {
        body.replaceChildren();
        const q = input.value.trim().toLowerCase();
        const filtered = list.filter((o) => {
          if (!q) return true;
          const name = String(o.name ?? o.id).toLowerCase();
          const tags = (o.tags ?? []).map(String).join(' ').toLowerCase();
          return name.includes(q) || String(o.id).toLowerCase().includes(q) || tags.includes(q);
        });
        const groups = new Map();
        const untagged = [];
        for (const o of filtered) {
          const tags = (o.tags ?? []).map(String).filter(Boolean);
          if (!tags.length) { untagged.push(o); continue; }
          for (const t of tags) {
            if (!groups.has(t)) groups.set(t, []);
            groups.get(t).push(o);
          }
        }
        const addGroup = (label, items) => {
          if (!items.length) return;
          const h = document.createElement('div');
          h.textContent = label;
          h.style.cssText = 'margin:10px 0 4px;color:#ff9a4a;font-weight:600;font-size:12px';
          body.append(h);
          for (const o of items) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.textContent = o.name ?? o.id;
            btn.style.cssText = 'display:block;width:100%;text-align:left;padding:6px 8px;margin:2px 0;border:1px solid #2a3037;border-radius:4px;background:#22272e;color:#eceae6;cursor:pointer';
            btn.onmouseenter = () => { btn.style.borderColor = '#ff9a4a'; };
            btn.onmouseleave = () => { btn.style.borderColor = '#2a3037'; };
            btn.onclick = () => { this.addProp(o.id); close(); };
            body.append(btn);
          }
        };
        for (const tag of [...groups.keys()].sort()) addGroup(tag, groups.get(tag));
        if (untagged.length) addGroup('Untagged', untagged);
        if (!filtered.length) {
          const p = document.createElement('p');
          p.textContent = 'No objects match.';
          p.style.cssText = 'color:#a9a6a0;font-size:12px';
          body.append(p);
        }
      };
      input.oninput = render;
      render();
      input.focus();
      return back;
    },
    /** Where it is put (no clip keyed): at [m], rot [deg]. */
    placeProp(id, patch) {
      try {
        return this.propsChanged(setBenchProp(this.curRig(), id, patch), `${id} placed`);
      } catch (e) {
        return this.fail(e.message), null;
      }
    },
    /** The clip the objects are keyed in: the transport's animation (else the first). */
    propAnim() {
      const A = this.curRig().animations;
      return A.find((a) => a.id === this.transport.anim)?.id ?? A[0]?.id ?? null;
    },
    /** ◆ Its transform keyed at the transport's time in the clip (as given, else as it is now on the stage). */
    keyPropAt(id, { t = this.transport.t, at = null, rot = null } = {}) {
      try {
        const anim = this.propAnim();
        const now = propPose(this.curRig(), anim, id, t, o.carrier ?? null);
        const P = this.benchProps().find((p) => p.id === id);
        const live = o.propNow?.(id) ?? null;
        const D = keyProp(this.curRig(), anim, id, t, { at: at ?? live?.at ?? now?.at ?? P?.at, rot: rot ?? live?.rot ?? P?.rot });
        return this.propsChanged(D, `◆ ${id} keyed at ${(+t).toFixed(2)} s`);
      } catch (e) {
        return this.fail(e.message), null;
      }
    },
    unkeyPropAt(id, t = this.transport.t) {
      return this.propsChanged(unkeyProp(this.curRig(), this.propAnim(), id, t), `${id}: key at ${(+t).toFixed(2)} s removed`);
    },
    /** ✊ Grab (attached to a carrier: the hands, a hand, the chest, the hips) or ✋ Release at the transport's time. */
    propGrab(id, bone = 'hands', t = this.transport.t) {
      try {
        return this.propsChanged(propEvent(this.curRig(), this.propAnim(), id, { t, type: 'grab', bone }), `✊ ${id} grabbed (${bone}) at ${(+t).toFixed(2)} s`);
      } catch (e) {
        return this.fail(e.message), null;
      }
    },
    propRelease(id, t = this.transport.t) {
      try {
        return this.propsChanged(propEvent(this.curRig(), this.propAnim(), id, { t, type: 'release' }), `✋ ${id} released at ${(+t).toFixed(2)} s`);
      } catch (e) {
        return this.fail(e.message), null;
      }
    },
    removePropEventAt(id, t) {
      return this.propsChanged(removePropEvent(this.curRig(), this.propAnim(), id, t), `${id}: event at ${(+t).toFixed(2)} s removed`);
    },
    /* (WP-BENCHOBJ: the gizmo, the grip points, his own clip, the grab's moment from his clip) */
    /** Moved on the stage (the gizmo let go): keyed at the transport's time when the clip keys it, else put there. */
    propMoved(id, { at, rot } = {}) {
      const anim = this.propAnim();
      if (anim && propTrack(this.curRig(), anim, id).keys.length) return this.keyPropAt(id, { at, rot });
      return this.placeProp(id, { ...(at ? { at } : {}), ...(rot ? { rot } : {}) });
    },
    /** A grip point of it (L, R) where the hand goes: [x, y, z] in its own frame (m). */
    setGrip(id, side, xyz) {
      try {
        const P = this.benchProps().find((p) => p.id === id);
        if (!P) throw new Error(`No object “${id}” on the bench.`);
        if (side !== 'L' && side !== 'R') throw new Error('A grip point is L or R.');
        return this.propsChanged(setBenchProp(this.curRig(), id, { grip: { ...P.grip, [side]: xyz } }), `${id}: its ${side === 'L' ? 'left' : 'right'} grip moved`);
      } catch (e) {
        return this.fail(e.message), null;
      }
    },
    /** Its grip points back on its sides by its shape. */
    resetGrips(id) {
      const P = this.benchProps().find((p) => p.id === id);
      if (!P) return this.fail(`No object “${id}” on the bench.`), null;
      return this.propsChanged(setBenchProp(this.curRig(), id, { grip: defaultGrips(o.objectShape?.(P.object) ?? null) }), `${id}: its grips on its sides`);
    },
    /** The objects' clip played on him as one of his own clips (a person's: ai/customAnims.js), its length his clip's. */
    propClip(clipId) {
      const anim = this.propAnim();
      if (!anim) return this.fail('Add a clip (＋ New clip) to key them in.'), null;
      const own = (o.ownClips?.() ?? []).find((c) => c.id === clipId) ?? null;
      const D = this.curRig();
      const next = { ...D, animations: D.animations.map((a) => (a.id === anim ? { ...a, target: clipId ? 'agent' : a.target, clip: clipId ?? '', ...(own?.length ? { length: own.length } : {}) } : a)) };
      return this.propsChanged(next, clipId ? `“${D.animations.find((a) => a.id === anim)?.name}” plays his clip ${own?.label ?? clipId}` : 'his clip taken off');
    },
    /** ✊ at his reach: the moment his clip brings his hands nearest its grip points, read from the clip (not played through), grabbed there. */
    grabAtReach(id, bone = this.propCarrier ?? 'hands') {
      const anim = this.propAnim();
      if (!anim) return this.fail('Add a clip (＋ New clip) to key them in.'), null;
      const c = o.clipCarrier?.(anim) ?? o.carrier ?? null;
      const g = c ? grabMoment(this.curRig(), anim, id, c) : null;
      if (!g) return this.fail('His clip has no hands to read (pick his clip, or play it once).'), null;
      this.transport.t = g.t;
      const D = this.propGrab(id, bone, g.t);
      if (D) this.status = `✊ ${id} grabbed at ${g.t.toFixed(2)} s: his hands ${Math.round(g.d * 100)} cm from its grips${g.d > BP.reachTol ? ' (not quite there: key it nearer, or move its grips)' : ''}.`;
      this.render();
      return g;
    },
    propsBlock() {
      const B = el('div', { 'data-id': 'wbProps', style: 'display:grid;gap:4px' });
      const list = this.benchProps();
      const objs = o.libraryObjects?.() ?? [];
      B.append(el('div', { class: 'wbRow' }, el('strong', {}, 'Objects with it'),
        el('button', { 'data-id': 'wbPropAdd', title: `Choose a 📦 library object to put on the bench beside it (at most ${BP.max}); key it in the clip, grab and release it`, onclick: () => this.openObjectPicker(objs) }, '＋ Add object')));
      if (!list.length) {
        B.append(el('p', { class: 'wbSmall' }, 'None: ＋ Add object puts a library object beside it (a crate), keyed in its clips with it (he picks it up).'));
        return B;
      }
      const anim = this.propAnim(), t = this.transport.t;
      B.append(el('p', { class: 'wbSmall' }, anim ? `Keyed in “${this.curRig().animations.find((a) => a.id === anim)?.name}” at the transport’s time (${(+t).toFixed(2)} s).` : 'Add a clip (＋ New animation) to key them in.'));
      const own = o.ownClips?.() ?? [];
      if (anim && own.length) {
        const cur = this.curRig().animations.find((a) => a.id === anim)?.clip ?? '';
        const sel = el('select', { 'data-id': 'wbPropClip', title: 'His own clip played with the objects (a pick-up of his): its hands read for the grab' },
          el('option', { value: '' }, '(his clip: none of his own)'), ...own.map((c) => el('option', { value: c.id, selected: c.id === cur }, c.label ?? c.id)));
        sel.onchange = (e) => this.propClip(e.target.value || null);
        B.append(el('div', { class: 'wbRow wbSmall' }, el('span', {}, 'His clip'), sel));
      }
      for (const P of list) {
        const T = anim ? propTrack(this.curRig(), anim, P.id) : { keys: [], events: [] };
        const num = (v, on, title) => el('input', { type: 'number', step: 0.01, value: v, title, style: 'width:54px', onchange: (e) => on(+e.target.value) });
        const at = P.at.slice(), rot = P.rot.slice();
        const carrier = el('select', { title: 'What it is attached to on a grab', 'data-id': 'wbPropCarrier' }, ...BP.carriers.map((c) => el('option', { value: c, selected: c === (this.propCarrier ?? 'hands') }, c)));
        carrier.onchange = (e) => (this.propCarrier = e.target.value);
        B.append(el('div', { class: 'wbRow', 'data-prop': P.id },
          el('span', { style: 'flex:1 1 100px' }, `📦 ${P.label}`),
          ...[0, 1, 2].map((k) => num(at[k], (v) => ((at[k] = v), this.placeProp(P.id, { at })), `at ${'xyz'[k]} (m)`)),
          num(rot[1], (v) => ((rot[1] = v), this.placeProp(P.id, { rot })), 'turned (deg about up)'),
          el('button', { 'data-id': 'wbPropKey', title: 'Key where it is now at this time of the clip', disabled: !anim, onclick: () => this.keyPropAt(P.id) }, '◆ Key'),
          carrier,
          el('button', { 'data-id': 'wbPropGrab', title: 'Attached here: it follows the carrier from this time (the hands reach its grip points)', disabled: !anim, onclick: () => this.propGrab(P.id, this.propCarrier ?? 'hands') }, '✊ Grab'),
          el('button', { 'data-id': 'wbPropRelease', title: 'Let go here: it stays where it is', disabled: !anim, onclick: () => this.propRelease(P.id) }, '✋ Release'),
          el('button', { 'data-id': 'wbPropMove', title: 'Move it on the stage with the gizmo (keyed at this time when the clip keys it, else put there)', onclick: () => o.onPropGizmo?.(P.id, 'move') }, '✥'),
          el('button', { title: 'Off the bench', onclick: () => this.removeProp(P.id) }, '✕')));
        // (its grip points: typed, or moved on the stage; the grab at the moment his clip brings his hands to them)
        const gnum = (side, k) => num(P.grip[side][k], (v) => this.setGrip(P.id, side, P.grip[side].map((x, i) => (i === k ? v : x))), `${side === 'L' ? 'left' : 'right'} grip ${'xyz'[k]} (m, its own frame)`);
        B.append(el('div', { class: 'wbRow wbSmall', 'data-prop-grips': P.id },
          el('span', {}, 'grips'),
          el('span', { style: `color:${BP.ballColours.L}` }, 'L'), ...[0, 1, 2].map((k) => gnum('L', k)),
          el('button', { 'data-id': 'wbGripL', title: 'Move the left grip point on the stage', onclick: () => o.onPropGizmo?.(P.id, 'L') }, '✥'),
          el('span', { style: `color:${BP.ballColours.R}` }, 'R'), ...[0, 1, 2].map((k) => gnum('R', k)),
          el('button', { 'data-id': 'wbGripR', title: 'Move the right grip point on the stage', onclick: () => o.onPropGizmo?.(P.id, 'R') }, '✥'),
          el('button', { 'data-id': 'wbGripReset', title: 'Back on its sides by its shape', onclick: () => this.resetGrips(P.id) }, '↺'),
          el('button', { 'data-id': 'wbPropReach', title: 'Grabbed at the moment his clip brings his hands nearest its grip points (read from his clip)', disabled: !anim, onclick: () => this.grabAtReach(P.id) }, '✊ At his reach')));
        if (T.keys.length || T.events.length)
          B.append(el('div', { class: 'wbRow wbSmall', 'data-prop-track': P.id },
            ...T.keys.map((k) => el('button', { title: `Key at ${k.t} s: at (${k.at.join(', ')}); click: to there; ⇧-click: removed`, onclick: (e) => (e?.shiftKey ? this.unkeyPropAt(P.id, k.t) : this.setTransport({ t: k.t, playing: false })) }, `◆ ${k.t.toFixed(2)}`)),
            ...T.events.map((ev) => el('button', { title: `${ev.type} at ${ev.t} s${ev.bone ? ` (${ev.bone})` : ''}; ⇧-click: removed`, onclick: (e) => (e?.shiftKey ? this.removePropEventAt(P.id, ev.t) : this.setTransport({ t: ev.t, playing: false })) }, `${ev.type === 'grab' ? '✊' : '✋'} ${ev.t.toFixed(2)}`))));
      }
      return B;
    },
    stopAnimation() {
      return this.setTransport({ playing: false });
    },
    /** On by dt (the stage's frame): the playing animation's time, looped or stopped at its end. */
    tickTransport(dt) {
      const T = this.transport;
      if (!T.playing) return T;
      const a = this.curRig().animations.find((x) => x.id === T.anim);
      if (!a) return T;
      T.t += dt * T.speed;
      if (T.t >= a.length) {
        if (T.loop) T.t %= a.length;
        else (T.t = a.length), (T.playing = false);
      }
      o.onPlay?.(a, T, this.id);
      return T;
    },
    /* ---------- attach points (FEAT-198): where worn objects hang on the human, each a bone and an offset ---------- */
    /** The item's points: the ones edited here, else its rig file's (only the human has them: {} for others). */
    attachPoints() {
      if (this.fileOf()?.file !== 'human') return {};
      const D = this.curRig();
      return D.attach ? normalizeAttachPoints(D.attach) : fileAttachPoints();
    },
    /** One point changed (bone, at [m], rot [deg], label): on the figure at once, saved with the rig (and its file on 💾). */
    setAttachPoint(key, patch = {}) {
      try {
        const T = setPoint(this.attachPoints(), key, patch);
        this.rigs[this.id] = { ...this.curRig(), attach: T };
        this.saveRig();
        o.onAttach?.(T, this.id);
        this.status = `Attach point “${pointLabel(T, key)}” changed${this.fileOf() ? ' (💾 Save to the project writes it into its rig file)' : ''}.`;
        this.render();
        return T;
      } catch (e) {
        return this.fail(e.message);
      }
    },
    /* ---------- the ragdoll (FEAT-203: its rig file's ragdoll section, edited here) ---------- */
    /** Its ragdoll section: as edited here (saved with the rig), else its rig file's; null: it cannot go limp. */
    ragdollSection() {
      return this.curRig().ragdoll ?? this.fileOf()?.rig?.ragdoll ?? null;
    },
    /** The section changed: on the stage at once (its bodies, its cones), saved with the rig (its file on 💾). */
    putRagdoll(sec, what) {
      this.rigs[this.id] = { ...this.curRig(), ragdoll: sec };
      this.saveRig();
      o.onRagdoll?.(sec);
      this.limping = false;
      this.status = `Ragdoll: ${what}${this.fileOf() ? ' (💾 Save to the project writes it into its rig file)' : ''}.`;
      this.render();
      return sec;
    },
    /** One part changed: its body (shape, radius, half sizes, mass share, drag) or its joint (type, cone, twist, lower, upper). */
    setRagdollPart(name, patch = {}) {
      const sec = JSON.parse(JSON.stringify(this.ragdollSection() ?? null));
      const P = sec?.parts?.[name];
      if (!P) return this.fail(`No ragdoll part “${name}”.`);
      for (const [k, v] of Object.entries(patch)) {
        if (['type', 'cone', 'twist', 'lower', 'upper'].includes(k)) {
          P.joint ??= { type: 'ball', at: (P.rest ?? [0, 0, 0]).slice() };
          if (k === 'type' && v === 'hinge') P.joint = { type: 'hinge', at: P.joint.at, axis: P.joint.axis ?? [1, 0, 0], lower: P.joint.lower ?? -1, upper: P.joint.upper ?? 1 };
          else if (k === 'type') P.joint = { type: 'ball', at: P.joint.at, axis: P.joint.axis ?? [0, 1, 0], cone: P.joint.cone ?? 0.6, twist: P.joint.twist ?? 0.3 };
          else P.joint[k] = +v;
        } else if (k === 'parent') {
          if (v && v !== name) P.parent = v;
          else delete P.parent;
        } else if (k === 'shape') {
          if (v === 'box' && P.shape !== 'box') {
            const c = P.a && P.b ? P.a.map((x, i) => (x + P.b[i]) / 2) : P.rest ?? [0, 0, 0];
            Object.assign(P, { shape: 'box', half: [P.radius ?? 0.1, P.radius ?? 0.1, P.radius ?? 0.1], center: c });
          } else if (v === 'capsule' && P.shape === 'box') {
            const c = P.center;
            delete P.shape;
            Object.assign(P, { a: [c[0], c[1] - P.half[1], c[2]], b: [c[0], c[1] + P.half[1], c[2]], radius: Math.min(P.half[0], P.half[2]) });
            delete P.half;
            delete P.center;
          }
        } else if (k === 'half') P.half = v;
        else P[k] = v === '' ? undefined : +v;
      }
      return this.putRagdoll(sec, `${name} changed`);
    },
    setRagdollMass(kg) {
      const sec = JSON.parse(JSON.stringify(this.ragdollSection() ?? null));
      if (!sec) return null;
      sec.mass = Math.max(0.1, +kg);
      return this.putRagdoll(sec, `${sec.mass} kg`);
    },
    /** Its file's ragdoll again (the edits forgotten). */
    resetRagdoll() {
      const { ragdoll, ...rest } = this.curRig();
      void ragdoll;
      this.rigs[this.id] = rest;
      this.saveRig();
      o.onRagdoll?.(null);
      this.status = 'Ragdoll: its rig file’s again.';
      this.render();
    },
    /** 🫠 Go limp (on the stage, from its ragdoll) or stand up again. */
    limp(on = !this.limping) {
      const r = o.onLimp?.(on) ?? null;
      this.limping = !!(on && r);
      this.status = on ? (r ? `Limp: ${r.bodies} bodies on ${r.joints} joints, ${r.kg} kg (its rig file’s ragdoll).` : 'No ragdoll in its rig file: it cannot go limp (add a ragdoll section to it).') : 'Stands up again.';
      this.render();
      return r;
    },
    ragdollBlock() {
      const B = el('div', { class: 'wbRow', 'data-id': 'wbRagdoll', style: 'display:grid;gap:4px' });
      const sec = this.ragdollSection();
      const goBtn = el('button', { class: this.limping ? 'on' : '', 'data-id': 'wbLimp', title: 'It goes limp: its ragdoll (its rig file’s) falls from the pose it is in', onclick: () => this.limp() }, this.limping ? '↺ Stand up' : '🫠 Go limp');
      if (!sec) {
        B.append(el('div', { class: 'wbRow' }, el('strong', {}, 'Ragdoll'), el('span', { class: 'wbSmall' }, 'none in its rig file: a ragdoll section (per bone: its body, its mass share, its joint) lets it go limp'), goBtn));
        return B;
      }
      let spec, far;
      try {
        spec = ragdollSpec(sec);
        far = ragdollSpec(sec, { lod: 'far' });
      } catch (e) {
        B.append(el('p', { class: 'wbOut' }, `Ragdoll: ${e.message}`));
        return B;
      }
      const S = ragdollSummary(spec);
      B.append(el('div', { class: 'wbRow' }, el('strong', {}, 'Ragdoll'),
        el('span', { class: 'wbSmall', 'data-id': 'wbRagdollSum' }, `${S.bodies} bodies (far off ${far.parts.length}), ${S.joints} joints`),
        el('input', { type: 'number', step: 1, min: 0.1, value: sec.mass ?? 80, style: 'width:64px', title: 'Its mass at k = 1 (kg; × k³ by its size)', onchange: (e) => this.setRagdollMass(e.target.value) }), el('span', { class: 'wbSmall' }, 'kg'),
        goBtn,
        this.curRig().ragdoll ? el('button', { title: 'Its rig file’s ragdoll again', onclick: () => this.resetRagdoll() }, '↺ File’s') : ''));
      const names = Object.keys(sec.parts);
      const num = (name, key, v, step, title, w = 50) => el('input', { type: 'number', step, value: v ?? '', style: `width:${w}px`, title, onchange: (e) => this.setRagdollPart(name, { [key]: e.target.value }) });
      for (const [name, P] of Object.entries(sec.parts)) {
        const J = P.joint ?? {};
        const box = P.shape === 'box';
        B.append(el('div', { class: 'wbRow', 'data-ragpart': name },
          el('span', { style: 'width:84px', title: `on bone ${P.bone ?? name}` }, name),
          el('select', { title: 'Its body', onchange: (e) => this.setRagdollPart(name, { shape: e.target.value }) }, ...['capsule', 'box'].map((t) => el('option', { value: t, selected: t === (box ? 'box' : 'capsule') }, t))),
          ...(box
            ? [0, 1, 2].map((j) => el('input', { type: 'number', step: 0.01, value: P.half[j], style: 'width:46px', title: `Half size ${'xyz'[j]} (m at k = 1)`, onchange: (e) => this.setRagdollPart(name, { half: P.half.map((v, i) => (i === j ? +e.target.value : v)) }) }))
            : [num(name, 'radius', P.radius, 0.005, 'Its radius (m at k = 1)')]),
          num(name, 'mass', P.mass, 0.005, 'Its share of the mass', 54),
          ...(P.drag !== undefined ? [num(name, 'drag', P.drag, 0.1, 'Its plate’s area against the air (m² at k = 1)', 46)] : []),
          el('select', { title: 'The part it hangs from', onchange: (e) => this.setRagdollPart(name, { parent: e.target.value }) }, el('option', { value: '', selected: !P.parent }, '(root)'), ...names.filter((n) => n !== name).map((n) => el('option', { value: n, selected: n === P.parent }, n))),
          ...(P.parent
            ? [el('select', { title: 'Its joint: ball (a swing cone, a twist) or hinge (an axis, lower and upper)', onchange: (e) => this.setRagdollPart(name, { type: e.target.value }) }, ...['ball', 'hinge'].map((t) => el('option', { value: t, selected: t === (J.type ?? 'ball') }, t))),
              ...(J.type === 'hinge'
                ? [num(name, 'lower', J.lower, 0.05, 'Lower limit (rad, from the rest pose)'), num(name, 'upper', J.upper, 0.05, 'Upper limit (rad)')]
                : [num(name, 'cone', J.cone, 0.05, 'Swing cone (rad)'), num(name, 'twist', J.twist, 0.05, 'Twist limit (rad)')])]
            : [])));
      }
      B.append(el('p', { class: 'wbSmall' }, 'Its bodies and its joints’ cones show in View › Physics parts. Lengths at k = 1 (they scale with its size, the mass by k³); far off (the LOD) each limb is one capsule.'));
      return B;
    },
    /* ---------- skeleton & IK (FEAT-175; FEAT-176: a rig file's joints) ---------- */
    /** The item's skeleton: the one edited here, else its rig file's joints, else its 📦 entry's pivots. */
    skeleton() {
      const D = this.curRig();
      if (D.skeleton) return normalizeSkeleton(D.skeleton);
      // (its rig file's own skeleton: the bat's, a palm's)
      const FS = this.fileOf()?.rig?.skeleton;
      if (FS?.bones?.length) return normalizeSkeleton(FS);
      const J = D.joints ?? this.fileOf()?.rig?.joints;
      if (J) return skeletonFromJoints(J);
      return skeletonFromPivots(o.rigOf?.(this.id));
    },
    editSkeleton(fn, what = 'Skeleton changed') {
      try {
        const S = fn(this.skeleton());
        const J = this.curRig().joints ?? this.fileOf()?.rig?.joints;
        this.rigs[this.id] = { ...this.curRig(), skeleton: S, ...(J ? { joints: jointsFromSkeleton(S, J) } : {}) };
        this.saveRig();
        o.onSkeleton?.(S, this.id);
        this.status = `${what}: ${S.bones.length} bones, ${S.ik.length} IK chains.`;
      } catch (e) {
        this.status = `Error: ${e?.message ?? e}`;
      }
      this.render();
      return this.skeleton();
    },
    addBone(b = {}) {
      return this.editSkeleton((S) => addBone(S, b), 'Bone added');
    },
    updateBone(name, patch) {
      return this.editSkeleton((S) => updateBone(S, name, patch), `Bone “${name}” changed`);
    },
    removeBone(name) {
      return this.editSkeleton((S) => removeBone(S, name), `Bone “${name}” deleted`);
    },
    setIK(c) {
      return this.editSkeleton((S) => setIK(S, c), `IK chain to “${c?.end}” set`);
    },
    removeIK(id) {
      return this.editSkeleton((S) => removeIK(S, id), `IK chain “${id}” removed`);
    },
    /** FEAT-381: Skeleton & IK's folds open (attach, bones, lod, hands): none until asked for. */
    skelOpen: new Set(),
    skeletonFold(id, on = !this.skelOpen.has(id)) {
      if (on) this.skelOpen.add(id);
      else this.skelOpen.delete(id);
      this.render();
      return on;
    },
    /** FEAT-381: Skeleton & IK's ↺ Reset: the changes made here dropped, its rig file's bones, limits and IK again. */
    resetSkeleton() {
      const D = { ...this.curRig() };
      delete D.skeleton;
      const FJ = this.fileOf()?.rig?.joints;
      if (FJ) D.joints = JSON.parse(JSON.stringify(FJ));
      this.rigs[this.id] = D;
      this.saveRig();
      const S = this.skeleton();
      o.onSkeleton?.(S, this.id);
      this.status = `Skeleton & IK as its file has it: ${S.bones.length} bones, ${S.ik.length} IK chains.`;
      this.render();
      return S;
    },
    /* ---------- the weights brush (FEAT-175: rig/weightPaint.js on the stage, rig/skinWeights.js) ---------- */
    /** The stage's brush when a figure rigged by its own skeleton is on it, else null. */
    weightsApi() {
      const W = o.weights?.() ?? globalThis.__rigWeights ?? null;
      return W?.ready ? W : null;
    },
    setWeights(opts = {}) {
      const W = this.weightsApi();
      if (!W) return this.fail('No skinned figure of its own skeleton on the stage (a bat: 📦 Objects › Rig it).');
      if (opts.paint !== undefined) W.paint(!!opts.paint);
      const r = W.set(opts);
      this.render();
      return r;
    },
    weightsDo(what) {
      const W = this.weightsApi();
      if (!W) return this.fail('No skinned figure of its own skeleton on the stage.');
      if (what === 'normalize') W.normalizeAll();
      else if (what === 'nearness') W.byNearness();
      this.status = what === 'normalize' ? 'Weights normalized: each vertex’s add up to 1.' : 'Weights made again by the bones’ nearness.';
      this.render();
      return true;
    },
    /** The painted weights kept on the rig (and with Save into its rig file: its `weights`). */
    async keepWeights({ save = true, download = false, project = true } = {}) {
      const W = this.weightsApi();
      if (!W) return this.fail('No skinned figure of its own skeleton on the stage.');
      const w = W.encode();
      this.rigs[this.id] = { ...this.curRig(), weights: w, ...(this.curRig().skeleton ? {} : { skeleton: this.skeleton() }) };
      this.saveRig();
      this.status = `Weights kept: ${w.count} points, ${w.bones.length} bones.`;
      if (save && this.fileOf()) return this.saveToFile({ download, project });
      this.render();
      return w;
    },
    fail(e) {
      this.status = `Error: ${e?.message ?? e}`;
      this.render();
      return null;
    },
    /* ---------- forces from its animation (FEAT-201): its contacts and force clips, played against a test object ---------- */
    /** { contacts, forces }: the ones edited here, else its rig file's. */
    forceDef() {
      const D = this.curRig();
      if (D.contacts || D.forces) return { contacts: D.contacts ?? {}, forces: D.forces ?? {} };
      const r = this.fileOf()?.rig;
      return { contacts: r?.contacts ?? {}, forces: r?.forces ?? {} };
    },
    editForces(fn, what) {
      try {
        const D = fn(this.forceDef());
        this.rigs[this.id] = { ...this.curRig(), contacts: D.contacts, forces: D.forces };
        this.saveRig();
        this.status = `${what} (💾 Save to the project writes it into its rig file).`;
      } catch (e) {
        this.status = `Error: ${e?.message ?? e}`;
      }
      this.render();
      return this.forceDef();
    },
    addContact(c = {}) {
      return this.editForces((D) => addForceContact(D, c), 'Contact added');
    },
    updateContact(id, patch) {
      return this.editForces((D) => updateForceContact(D, id, patch), `Contact “${id}” changed`);
    },
    removeContact(id) {
      return this.editForces((D) => removeForceContact(D, id), `Contact “${id}” removed`);
    },
    addForceClip(id, o2 = {}) {
      const r = this.editForces((D) => addForceClip(D, id, o2), `Force clip “${id}” added`);
      if (r.forces[id]) this.forceClip = id;
      return r;
    },
    removeForceClip(id) {
      return this.editForces((D) => removeForceClip(D, id), `Force clip “${id}” removed`);
    },
    addForceTrack(clip, t = {}) {
      return this.editForces((D) => addForceTrack(D, clip, t), `Track added to “${clip}”`);
    },
    updateForceTrack(clip, i, patch) {
      return this.editForces((D) => updateForceTrack(D, clip, i, patch), `Track ${i + 1} of “${clip}” changed`);
    },
    removeForceTrack(clip, i) {
      return this.editForces((D) => removeForceTrack(D, clip, i), `Track ${i + 1} of “${clip}” removed`);
    },
    /** Its force clip played against a test object: the arrows and the pressure on the stage (o.onForces), the readout here. */
    playForces(clip = this.forceClip, test = this.forceTest ?? 'crate') {
      try {
        const D = this.forceDef();
        const c = clip && D.forces[clip] ? clip : Object.keys(D.forces)[0];
        this.forcePreview = startForcePreview(D, c, test, { k: o.scaleOf?.(this.id) ?? 1 });
        this.forceClip = c;
        this.forceTest = this.forcePreview.test;
        o.onForces?.(stepForcePreview(this.forcePreview, 0), this.id);
        this.status = `▶ Forces: ${c} against the ${FORCE_TESTS[this.forceTest].label}.`;
      } catch (e) {
        return this.fail(e);
      }
      this.render();
      return this.forcePreview;
    },
    stopForces() {
      if (this.forcePreview) this.forcePreview.playing = false;
      this.forcePreview = null;
      o.onForces?.(null, this.id);
      this.render();
    },
    /** On by dt (the stage's frame): the clip's forces, the object's answer; the readout kept up. */
    tickForces(dt) {
      const P = this.forcePreview;
      if (!P?.playing) return null;
      const f = stepForcePreview(P, dt);
      o.onForces?.(f, this.id);
      const out = panel.querySelector?.('[data-id="wbForceOut"]');
      if (out && (f.lines.length || !P.playing)) out.textContent = forceReadout(f);
      return f;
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
    hit(zoneRef, force = 'bullet', aim = null) {
      try {
        const it = this.curItem();
        const { entry, result: r } = applyHit(it.entry, zoneRef, force);
        it.entry = entry;
        this.saveItem();
        this.glow = { ...r.zone, hp: r.hpAfter, broken: r.broken, effect: r.effect, amount: r.amount };
        // (on the stage: the kind's own hit and the zone's effect played, FEAT-174: rig/rigBench.js; FEAT-315: aimed on the
        // stage, aim: { dir, blow } the blow's way and how hard)
        const own = o.onHit?.(r, it, force, aim);
        this.last = { ...r, own: own ?? null, force };
        this.status = `💥 ${r.text}${own ? ` ${own}` : ''}`;
      } catch (e) {
        this.status = `Error: ${e?.message ?? e}`;
      }
      this.render();
    },
    /** FEAT-315: Test physics' tool (rigLayout.json testPhysics.tools): what a click or a drag on the stage does. */
    setTool(t) {
      this.tool = TEST_TOOL_IDS.includes(t) ? t : TP.default;
      // (the old switch: a click throws the splat)
      this.splatClick = this.tool === 'splat';
      this.status = `${TEST_TOOLS.find((x) => x.id === this.tool).label}: ${TEST_TOOLS.find((x) => x.id === this.tool).note}.`;
      this.render();
      return this.tool;
    },
    /**
     * FEAT-315: the tool used on the stage: at the zone clicked (zone: { id, … }; point: world [x, y, z]), along dir
     * (world), as hard as strength (0..1: the drag's length), x/y the canvas point (a splat's aim). → what was done.
     */
    stageAct({ zone = null, point = null, dir = [0, 0, -1], strength = TP.click, x = null, y = null } = {}) {
      const tool = this.tool ?? TP.default;
      const A = testAction({ tool, zone, point, dir, strength, force: this.force ?? 'bullet', clip: this.forceClip ?? null });
      if (tool === 'hit') {
        if (!zone) return this.fail('Click on one of its hit zones (lit under the cursor).'), null;
        this.hit(zone.id, A.force, { dir: A.dir, blow: A.blow });
      } else if (tool === 'push') {
        o.onPush?.(A.dv, A.at);
        this.status = `➡ Pushed at ${zone?.name ?? 'it'}: ${Math.hypot(...A.dv).toFixed(1)} m/s.`;
        this.render();
      } else if (tool === 'splat') {
        this.splatAmount = A.amount;
        this.splat({ ...(x != null ? { x, y } : {}), dir: A.dir });
      } else if (tool === 'limp') {
        this.limp(true);
        if (Math.hypot(...A.dv) > 0) o.onPush?.(A.dv, point);
      } else if (tool === 'force') {
        if (!A.clip) return this.fail('No force clip in its rig file: its forces are made under Test physics › Advanced.'), null;
        this.playForces(A.clip);
      }
      this.lastAct = A;
      return A;
    },
    // the Splat (FEAT-197): a throw at the figure on the stage (q: { x, y } a click on the canvas), or its preset
    splat(q = {}) {
      try {
        if (!o.onSplat) throw new Error('No stage to throw at.');
        const P = this.splatPreset ? { preset: this.splatPreset } : { fluid: this.splatFluid ?? 'wine' };
        const r = o.onSplat({ ...P, amount: this.splatAmount ?? 0.4, spread: this.splatSpread ?? 0.15, ...(this.splatColour && (P.fluid ?? '') === 'paint' ? { colour: this.splatColour } : {}), ...q });
        this.splatOut = r?.readout ?? '';
        this.status = r?.hits ? `💦 ${r.hits} drops landed.` : r?.readout ?? 'Nothing landed.';
      } catch (e) {
        this.status = `Error: ${e?.message ?? e}`;
      }
      this.render();
    },
    /** The Splat's reset: the one reset of Hit it (FEAT-273: everything Hit it and the Splat did undone). */
    splatReset() {
      this.resetAll();
    },
    splatSpeed(v) {
      this.splatSpeedV = +v;
      o.onSplatSpeed?.(+v);
      this.render();
    },
    /** (the old name: the one reset of Hit it) */
    resetZones() {
      this.resetAll();
    },
    /**
     * FEAT-273: ↺ Reset: the item as it started: its zones whole (their hp), the stage's own reset (its hp, alive and
     * standing, the parts broken off back, the effects out, at rest where it stood) and the Splat's (clean and dry, no drips).
     */
    resetAll() {
      const it = this.curItem();
      it.entry = resetZonesTo(it.entry);
      this.saveItem();
      o.onReset?.(it);
      this.splatOut = o.onSplatReset?.() ?? '';
      this.glow = null;
      this.last = null;
      this.status = '↺ As it started: whole, at rest, clean and dry.';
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
    /** View › Ground (FEAT-246): the soil under it and its depth (m), its traces previewed live as it moves. */
    setGround(patch = {}) {
      const it = this.curItem();
      it.ground = normalizeGround({ ...it.ground, ...patch });
      if ('scene' in patch && !patch.scene) delete it.ground.scene;
      this.saveItem();
      o.onGround?.(it.ground, it);
      const S = GC.soils[it.ground.soil];
      this.status = `Ground: ${S.label}, ${(it.ground.depth * 100).toFixed(0)} cm${it.ground.scene ? `, ${TRACES.examples[it.ground.scene].label.toLowerCase()}` : ''}.`;
      this.render();
    },
    /** Why View › Ground is not offered for the item now (a fish, a boat, in the air, a flyer flying), or null. */
    groundWhyNot() {
      const it = this.curItem();
      return groundWhyNot({ item: this.id, environment: it.environment, airborne: o.airborne?.() ?? false });
    },
    /** View › LOD's preview: a rung forced (0 close … 3 crowd) or null (by the camera's distance). */
    lodForce(r) {
      this.lodForced = r == null ? null : +r;
      o.onLodForce?.(this.lodForced);
      this.status = this.lodForced == null ? 'LOD: by the camera’s distance.' : `LOD: forced to the ${['close', 'near', 'figure', 'crowd'][this.lodForced]} rung.`;
      this.render();
    },
    /* ---------- the level of detail of its bones, digits, chains and muscles (FEAT-202: rig/rigDetail.js) ---------- */
    /** Its detail tables: the ones edited here, else its rig file's. */
    detailDef() {
      const D = this.curRig(), F = this.fileOf()?.rig ?? {};
      const pick = (k) => D[k] ?? F[k];
      return { bones: pick('bones'), digits: pick('digits'), chains: pick('chains'), poses: pick('poses'), muscles: pick('muscles') };
    },
    /** One item's lod (kind: bone, digit, chain, muscle) and a chain's whole: on the figure at once, saved with the rig. */
    setDetailLod(kind, id, lod, extra = {}) {
      try {
        const R = setDetailLodOf(this.detailDef(), kind, id, lod, extra);
        this.rigs[this.id] = { ...this.curRig(), bones: R.bones, digits: R.digits, chains: R.chains, poses: R.poses, muscles: R.muscles };
        this.saveRig();
        o.onDetail?.(this.detailDef(), this.id);
        this.status = `${kind} “${id}”: ${lod}${extra.whole ? ` (whole to ${extra.whole})` : ''}${this.fileOf() ? ' (💾 Save to the project writes it into its rig file)' : ''}.`;
      } catch (e) {
        return this.fail(e.message);
      }
      this.render();
      return this.detailDef();
    },
    /** A hand pose's opposition of a thumb (rad about its root's second axis: across the palm to the fingers; key a digit's id, thumbR, or its role, 'thumb': both hands'), on the figure at once, saved with the rig (FEAT-284 WP-HANDS3). */
    setPoseOppose(pose, key, rad) {
      try {
        const R = setPoseOpposeOf(this.detailDef(), pose, key, rad);
        this.rigs[this.id] = { ...this.curRig(), poses: R.poses };
        this.saveRig();
        o.onDetail?.(this.detailDef(), this.id);
        this.status = `Pose “${pose}”: the ${key}'s opposition ${(+rad || 0).toFixed(2)} rad${this.fileOf() ? ' (💾 Save to the project writes it into its rig file)' : ''}.`;
      } catch (e) {
        return this.fail(e.message);
      }
      this.render();
      return this.detailDef().poses?.[pose];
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
    // (the coats read from the creatures' entries first, FEAT-275: sim/groomPresets.js loadSpeciesPresets)
    async applySpecies(species, coat = null) {
      try {
        await loadSpeciesPresets();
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
    /* ---------- WP-RIGLAYOUT: the sub navigation's panes (rig/rigSubPanes.js) ---------- */
    /** A pane of the sub navigation's (objects, clip, flow, events) opened (on) or closed. → whether it is open. */
    openPane(id, on = true) {
      if (!RIG_NAV.panes.sections.some((s) => s.id === id)) return this.fail(`No pane “${id}”.`), false;
      return subPanes.open(id, on);
    },
    closePane(id) {
      return subPanes.close(id);
    },
    togglePane(id) {
      return subPanes.toggle(id);
    },
    paneOpen(id) {
      return subPanes.isOpen(id);
    },
    /** Its pane's element (made when first asked for). */
    paneEl(id) {
      return subPanes.el(id);
    },
    /** What a pane holds: the workbench's (Objects with it, the events) or the stage's (the clip editor, the flow). */
    fillPane(id, body) {
      const it = this.curItem(), D = this.curRig();
      if (id === 'objects') return body.replaceChildren(this.propsBlock());
      if (id === 'events') return body.replaceChildren(this.eventsBlock(D));
      const n = o.paneBody?.(id, it) ?? null;
      if (n) {
        if (n.parentNode !== body || body.children.length !== 1) body.replaceChildren(n);
        return;
      }
      body.replaceChildren(el('p', { class: 'wbSmall' }, id === 'clip' ? 'Its clip editor is a person’s: play a clip on him and pause it; another kind’s keys: 🎬 Animations › 🦴 Keys & IK (the left pane).' : 'The flow of the moves is drawn for a person’s clips.'));
    },
    /** A pane opened or closed: its button lit; the clip's panes put the stage on his clips (the transport with them). */
    paneOpened(id, on) {
      if (on && (id === 'clip' || id === 'flow')) o.onSection?.('animations', this.section);
      this.renderSubnav();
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
        this.docked ? '' : el('button', { title: 'Close', onclick: () => this.toggle() }, '✕ Close'));
      panel.append(head);
      // (WP-RIGLAYOUT: going limp, pulling the cloth and the skin, a force applied: one group, rigLayout.json physicsGroup)
      panel.append(this.physicsRow(it));
      // (FEAT-273: its sections by what rigging is, grouped, only those its kind's layout shows: src/files/rules/rigLayout.json)
      const nav = rigNav(it.kind, this.sections());
      // (FEAT-381: the right pane's tabs; the sub navigation's and the View menu's sections open in it too, without a tab)
      const extra = [...subnavSections(it.kind).map((s) => s.id), ...RIG_NAV.menu.sections].map((id) => this.sections().find((x) => x.id === id)).filter(Boolean);
      const all = [...nav.flatMap((g) => g.sections), ...extra];
      // (an own section of another kind, or one its kind does not show, left open: back to the first of its tabs)
      if (!all.some((s) => s.id === this.section)) this.section = nav[0]?.sections[0]?.id ?? all[0]?.id;
      const L = rigLayoutOf(it.kind);
      // (WP-RIGLAYOUT2: a close-up by region, a person's: its sections one under the other, filtered; another kind: none.
      // WP-ANIMALTOOLS: an animal's too, its own regions: a region of another layout's left for Whole)
      if (this.closeUp !== 'all' && (!closeUpOffered(L.id) || !closeUpRegions(L.id).some((r) => r.id === this.closeUp))) (this.closeUp = 'all'), o.onCloseUp?.('all', it);
      const region = closeUpRegion(this.closeUp, L.id).id;
      const inClose = (id) => region !== 'all' && CLOSE_UP_SECTIONS.includes(id);
      const tabs = el('div', { class: 'wbTabs', role: 'tablist', 'data-layout': L.id, title: `${L.label}: its sections` });
      for (const g of nav) {
        const grp = el('span', { class: 'wbGroup', 'data-group': g.id }, el('span', { class: 'wbGroupHead', title: g.note }, g.label));
        for (const s of g.sections) grp.append(el('button', { class: `${s.id === this.section && region === 'all' ? 'on' : ''}${s.own ? ' wbOwnTab' : ''}${inClose(s.id) ? ' wbInClose' : ''}`, role: 'tab', 'data-section': s.id, title: inClose(s.id) ? `${s.note} (in the close-up below, by region; a click: the whole section)` : s.note, onclick: () => this.tabClick(s.id) }, s.label));
        tabs.append(grp);
      }
      panel.append(tabs);
      if (closeUpOffered(L.id)) panel.append(this.closeUpRow(region, L.id));
      // (WP-RIGLAYOUT: a hit zone's damage read out here, a section of the selected item, not in the left pane)
      if (sectionApplies('hitZones', it.kind)) panel.append(this.hitBlock());
      // (WP-ANATOMY2: o.anatomyGroup(it), the stage's 🦴 Anatomy view on the selected agent, a group of its own: ui/anatomyGroup.js)
      const anat = o.anatomyGroup?.(it);
      if (anat) panel.append(anat);
      const cur = all.find((s) => s.id === this.section);
      // (a section of the sub navigation open: its name heads the pane, the bar's button lit)
      const sub = subnavSections(it.kind).find((s) => s.id === this.section);
      if (sub) panel.append(el('div', { class: 'wbRow', 'data-id': 'wbSubHead' }, el('strong', {}, sub.label), el('span', { class: 'wbSmall' }, sub.note)));
      if (region !== 'all' && !sub) {
        panel.append(this.closeUpBlock(it, D, region, all));
      } else if (!cur) {
        panel.append(el('p', { class: 'wbSmall' }, 'Nothing to show for it here.'));
      } else if (cur.own) {
        panel.append(this.ownBody(cur, it));
      } else if (!sectionApplies(this.section, it.kind)) {
        panel.append(el('p', { class: 'wbSmall' }, `“${cur.label}” does not apply to a ${it.kind}. The other sections work the same way.`));
      } else {
        panel.append(this.bodyFor(it, D));
      }
      panel.append(el('div', { class: 'wbOut' }, this.status));
      // (WP-RIGCLOSE: the stage's outlines as the close-up has them: hidden in a region, back when asked)
      o.onOutlines?.(this.outlinesShown(), it);
      this.renderSubnav(it);
      this.renderLeft(it, D);
      // (the sub navigation's panes its kind has, shown and filled again; the others kept open for an item that has them)
      subPanes.allow(paneSections(it.kind).map((s) => s.id));
      subPanes.refresh();
    },
    /**
     * WP-RIGLAYOUT (the user: "go limp is similar to pull cloth, skin and apply force so group these"): 🤚 Physics, one
     * group at the head of the right pane (rigLayout.json physicsGroup): 🫠 Go limp, ✋ Pull the cloth and 🤏 Pull the
     * skin (the stage's own switches, o.physicsTools(): a person's; else shown off, with why), ➡ Apply force.
     */
    physicsRow(it = this.curItem()) {
      const G = RIG_NAV.physicsGroup;
      const ext = o.physicsTools?.(it) ?? {};
      const row = el('div', { class: 'wbRow', 'data-id': 'wbPhysics', title: G.note }, el('strong', {}, G.label));
      for (const T of G.tools) {
        let b;
        if (T.id === 'limp') b = el('button', { type: 'button', class: this.limping ? 'on' : '', 'data-id': 'wbLimpTop', title: T.note, onclick: () => this.limp() }, this.limping ? '↺ Stand up' : T.label);
        else if (T.id === 'force') b = el('button', { type: 'button', class: this.tool === 'push' && this.section === 'hit' ? 'on' : '', 'data-id': 'wbApplyForce', title: T.note, onclick: () => this.applyForce() }, T.label);
        else b = ext[T.id] ?? el('button', { type: 'button', disabled: true, title: `${T.note} (${G.noPerson})` }, T.label);
        b.setAttribute('data-physics', T.id);
        row.append(b);
      }
      return row;
    },
    /** ➡ Apply force: ⚛ Physics' ➡ Push tool chosen and its section open: a click or a drag on the figure pushes it there. */
    applyForce() {
      this.tool = 'push';
      this.splatClick = false;
      this.openSection('hit');
      this.status = `${RIG_NAV.physicsGroup.tools.find((t) => t.id === 'force').label}: ${RIG_NAV.physicsGroup.tools.find((t) => t.id === 'force').note}.`;
      this.render();
      return this.tool;
    },
    /* ---------- WP-RIGLAYOUT2: the close-ups by region (rig/closeUp.js, rigLayout.json closeUp) ---------- */
    /** A tab clicked: its section as the whole of it (a close-up left; the camera stays where it is). */
    tabClick(id) {
      if (this.closeUp !== 'all') {
        this.closeUp = 'all';
        this.section = id;
        this.render();
        o.onSection?.(id, null);
        return id;
      }
      this.openSection(id);
      return id;
    },
    /**
     * The close-up of a region (face, head, body, hands, feet; 'all' the whole of him): the camera framed on it (o.onCloseUp:
     * the stage; 'all' puts it back) and the right pane showing that region's settings only. Only where the item's kind has
     * close-ups (a person; WP-ANIMALTOOLS an animal: its head, body, front and hind paws, a person's region its alias). →
     * the region now.
     */
    setCloseUp(region = 'all') {
      const it = this.curItem();
      const lay = rigLayoutOf(it.kind).id;
      const R = closeUpRegion(region, lay).id;
      if (R !== 'all' && !closeUpOffered(lay)) return this.fail('Close-ups by region are a person’s or an animal’s.'), this.closeUp;
      // (another region: the outlines a section or an edit brought back hidden again; the button's choice kept)
      if (R !== this.closeUp) this.outlinesAuto = false;
      this.closeUp = R;
      const r = o.onCloseUp?.(R, it);
      if (typeof r === 'string' && r) this.status = r;
      this.render();
      return this.closeUp;
    },
    /** 🔍 Close-up: Whole and the regions, the one on lit; a spot kept for the anatomy view's switch (WP-ANATOMY2). */
    closeUpRow(region = this.closeUp, layoutId = 'person') {
      const row = el('div', { class: 'wbRow wbCloseRow', 'data-id': 'wbCloseUp', 'data-closeup-layout': layoutId, title: CLOSE_UP.note }, el('strong', {}, CLOSE_UP.label));
      for (const R of closeUpRegions(layoutId)) row.append(el('button', { type: 'button', class: R.id === region ? 'on' : '', 'data-closeup-pick': R.id, title: R.note, onclick: () => this.setCloseUp(R.id) }, R.label));
      // (WP-RIGCLOSE: ✏ Outlines, in a region that hides them: the boxes, bones, IK handles and hit areas back over him)
      if ((CLOSE_UP_OUTLINES.hideIn ?? []).includes(closeUpRegion(region).id)) {
        const on = this.outlinesShown();
        row.append(el('button', { type: 'button', class: on ? 'on' : '', 'data-id': 'wbOutlines', 'aria-pressed': String(on), title: CLOSE_UP_OUTLINES.note, onclick: () => this.setOutlines(!on) }, CLOSE_UP_OUTLINES.label));
      }
      // (WP-ANATOMY2's switch goes here: o.anatomyToggle() its element; none: the spot left empty)
      const spot = el('span', { 'data-id': CLOSE_UP.anatomySpot, style: 'margin-left:auto' });
      const A = o.anatomyToggle?.();
      if (A) spot.append(A);
      row.append(spot);
      return row;
    },
    /** WP-RIGCLOSE: whether the stage draws its outlines now (rig/closeUp.js closeUpOutlines: Whole always). */
    outlinesShown() {
      return closeUpOutlines(this.closeUp, { on: this.outlinesOn, editing: this.outlinesAuto });
    },
    /** WP-RIGCLOSE: ✏ Outlines on or off in the close-up (off also takes back what a section or an edit brought). → shown now. */
    setOutlines(on = true) {
      this.outlinesOn = !!on;
      if (!on) this.outlinesAuto = false;
      this.render();
      return this.outlinesShown();
    },
    /** WP-RIGCLOSE: a Skeleton & IK row edited in a close-up: its outlines back (the button lit, the pane not drawn again: the field keeps its focus). */
    outlinesForEdit() {
      if (this.outlinesShown()) return;
      this.outlinesAuto = true;
      const b = panel.querySelector?.('[data-id="wbOutlines"]');
      if (b) b.classList?.add('on'), b.setAttribute?.('aria-pressed', 'true');
      o.onOutlines?.(true, this.curItem());
    },
    /**
     * A close-up's body: the sections of the region (rigLayout.json closeUp.sections that its kind shows: Looks, Gear &
     * loadout, Skeleton & IK, Body, Tuning) one under the other, each under its header; their parts not in the region hidden
     * (the agent's panes by the CSS of closeUpCss, as they draw themselves again; the workbench's by name, filterNames); the
     * kit's groups shown in it unfolded.
     */
    closeUpBlock(it, D, region, all = []) {
      const R = closeUpRegion(region);
      const box = el('div', { class: 'wbCloseUp', 'data-closeup-region': R.id, 'data-id': 'wbCloseUpBody' });
      box.append(el('p', { class: 'wbSmall' }, `${R.label}: ${R.note}. Whole, or a tab above: every setting.`));
      const secs = CLOSE_UP_SECTIONS.map((id) => all.find((x) => x.id === id)).filter(Boolean);
      // (the workbench's own sections first: their stage hook puts the agent's panes back, which are then taken all at once)
      const bodies = new Map();
      this.regionNow = R.id;
      try {
        for (const S of secs) {
          if (S.own) continue;
          const b = this.bodyFor(it, D, S.id);
          filterNames(b, R.id);
          // (WP-RIGCLOSE: a bone, chain, target or limit of the region edited: the outlines back over him)
          if (S.id === 'skeleton') for (const ev of ['input', 'change', 'focusin']) b.addEventListener?.(ev, () => this.outlinesForEdit());
          bodies.set(S.id, b);
        }
      } finally {
        this.regionNow = null;
      }
      // (the first taken as a section's would be, its others put back; the rest kept out beside it)
      let first = bodies.size === 0;
      for (const S of secs) {
        if (!S.own) continue;
        const own = o.ownPane?.(S.id, it, { keep: !first });
        first = false;
        bodies.set(S.id, own ? el('div', { class: 'wbRow wbOwn', 'data-closeup-own': S.id }, own) : null);
      }
      for (const S of secs) {
        const b = bodies.get(S.id);
        if (!b) continue;
        box.append(el('div', { class: 'wbCloseHead', 'data-closeup-section': S.id, title: S.note }, S.label), b);
      }
      // (the kit's groups of the region unfolded: a click on Feet shows the footwear, not its folded title)
      for (const d of box.querySelectorAll?.('details[data-kit-group]') ?? []) {
        const rs = keyRegions('kit:' + d.dataset.kitGroup, R.layout);
        if (rs && rs.includes(R.id) && !d.open) d.open = true;
      }
      return box;
    },
    /**
     * WP-RIGLAYOUT (the user: "clicking on hit region shows damage on click, but not left pane but in right pane"): the
     * damage of the last hit on one of its zones (Test physics' 💥, a zone's right-click Hit it) and the stage's own Damage
     * on click with its read-out (o.hitReadout(): a person's), under the right pane's tabs.
     */
    hitBlock() {
      const T = RIG_NAV.text;
      const ext = [].concat(o.hitReadout?.() ?? []).filter(Boolean);
      const B = el('div', { class: 'wbRow', 'data-id': 'wbHitDamage', style: 'display:grid;gap:3px' }, el('strong', {}, T.hitHead));
      if (this.last?.text) B.append(el('div', { class: 'wbOut', 'data-id': 'wbHitLast' }, `💥 ${this.last.text}${this.last.own ? ` ${this.last.own}` : ''}`));
      B.append(...ext);
      if (!this.last?.text && !ext.length) B.append(el('span', { class: 'wbSmall' }, T.hitNone));
      return B;
    },
    /**
     * FEAT-381: ＋ New animation, one for every kind: a person's opens his clip form beside him (o.newAnimation: blank,
     * a duplicate, a recording of a clip, 🎥 motion capture from a video, a BVH or FBX file; made, it is added to this
     * list); any other kind's the form here (blank, a copy of one of its clips; recorded or a BVH where its skeleton is a
     * person's, else why not).
     */
    newAnimation() {
      const r = o.newAnimation?.() ?? null;
      if (r) {
        this.status = typeof r === 'string' ? r : '＋ New animation: its form beside him (blank, a duplicate, a recording, 🎥 a video, a BVH or FBX file); once made it is in this list.';
        this.render();
        return r;
      }
      return this.openNewClip(!this.newClipOpen);
    },
    /** FEAT-381: the left pane's 🎬 Animations: one list of its clips, ＋ New animation and 🎬 Open clips… at its head. */
    animationsBlock(it = this.curItem(), D = this.curRig()) {
      const B = el('div', { style: 'display:grid;gap:4px', 'data-id': 'wbAnimations' });
      const OC = o.openClips ?? null;
      const ocWhy = OC ? OC.why?.() ?? null : 'no clip cards here';
      B.append(el('div', { class: 'wbRow' },
        el('button', { type: 'button', 'data-id': 'wbNewClip', class: this.newClipOpen ? 'on' : '', title: 'A new animation: blank, a copy of one of its clips, 🎥 recorded from motion capture (a video of a person), or a BVH or FBX file', onclick: () => this.newAnimation() }, '＋ New animation'),
        OC && !ocWhy ? el('button', { type: 'button', 'data-id': 'wbOpenClips', title: 'Every clip it can play, as cards in groups beside it: a card plays it, ✏️ edits it', onclick: () => OC.open() }, '🎬 Open clips…') : ''));
      if (this.newClipOpen) B.append(this.newClipBlock(D));
      if (!D.animations.length) B.append(el('p', { class: 'wbSmall' }, 'No clips in its list yet: ＋ New animation makes one.'));
      for (const a of D.animations) {
        const picked = this.animPicked === a.id;
        B.append(el('div', { class: 'wbRow', 'data-anim': a.id },
          el('button', { type: 'button', title: 'Play it (the transport below)', onclick: () => this.playAnimation(a.id) }, '▶'),
          el('button', { type: 'button', class: `wbItem${picked ? ' on' : ''}`, style: 'flex:1 1 90px', title: `${a.name}: its name, target and clip (click)`, onclick: () => ((this.animPicked = picked ? null : a.id), this.render()) }, el('span', { class: 'n' }, a.name)),
          el('button', { type: 'button', title: 'Remove it from the list', onclick: () => this.removeAnimation(a.id) }, '✕')));
        if (picked) {
          const set = (k) => (e) => { this.rigs[this.id] = normalizeRigDef({ ...D, animations: D.animations.map((x) => (x.id === a.id ? { ...x, [k]: e.target.value } : x)) }); this.saveRig(); this.render(); };
          B.append(el('div', { class: 'wbRow', 'data-anim-edit': a.id },
            el('span', { class: 'wbSmall' }, 'name'), el('input', { type: 'text', value: a.name, style: 'width:110px', onchange: set('name') }),
            el('span', { class: 'wbSmall' }, 'on'), el('input', { type: 'text', value: a.target, style: 'width:70px', title: 'What it plays on: agent, object, a part', onchange: set('target') }),
            el('span', { class: 'wbSmall' }, 'clip'), el('input', { type: 'text', value: a.clip, style: 'width:90px', title: 'The clip it plays (its id)', onchange: set('clip') })));
        }
      }
      // (the transport: play, stop, scrub, speed, loop of the animation chosen)
      const T = this.transport, ta = D.animations.find((x) => x.id === T.anim);
      if (ta) {
        B.append(el('div', { class: 'wbRow', 'data-id': 'wbTransport' },
          el('strong', {}, ta.name),
          el('button', { type: 'button', onclick: () => (T.playing ? this.stopAnimation() : this.setTransport({ playing: true })) }, T.playing ? '■' : '▶'),
          el('input', { type: 'range', min: 0, max: ta.length, step: 0.01, value: T.t, style: 'width:90px', title: 'Scrub (s)', oninput: (e) => this.setTransport({ t: +e.target.value, playing: false }) }),
          el('span', { class: 'wbSmall' }, `${(+T.t).toFixed(2)} / ${ta.length} s`),
          el('span', { class: 'wbSmall' }, '×'), el('input', { type: 'number', min: 0.05, max: 10, step: 0.05, value: T.speed, onchange: (e) => this.setTransport({ speed: +e.target.value || 1 }) }),
          el('label', { class: 'wbSmall' }, el('input', { type: 'checkbox', checked: T.loop, onchange: (e) => this.setTransport({ loop: e.target.checked }) }), ' loop')));
      }
      // (its acts, the rig file's: played on the stage)
      const acts = this.acts();
      if (acts.length) {
        const row = el('div', { class: 'wbRow', 'data-id': 'wbActs' }, el('span', { class: 'wbSmall' }, 'Acts'));
        for (const x of acts) row.append(el('button', { type: 'button', 'data-act': x.id, onclick: () => this.playAct(x.id) }, x.name));
        B.append(row);
      }
      // (FEAT-171: its keys and IK on a timeline: the dragon's, the phoenix's, a dog's, an animal's; a person's clip editor)
      const K = o.keys?.() ?? { why: 'No keys here.' };
      if (K.why) B.append(el('div', { class: 'wbRow', 'data-id': 'wbKeys' }, el('span', { class: 'wbSmall' }, '🦴 Keys & IK'), el('span', { class: 'wbSmall' }, K.why)));
      else {
        const row = el('div', { class: 'wbRow', 'data-id': 'wbKeys' },
          el('strong', {}, '🦴 Keys & IK'),
          el('button', { type: 'button', 'data-id': 'wbKeysOpen', title: K.title ?? 'Its bones on a timeline: bake one of its moves into keys or start from it standing, drag its IK ends (feet, head, tail, wings), key, play, save', onclick: () => this.openKeys(null) }, K.label ?? '✎ On the timeline…'));
        for (const c of K.clips ?? []) row.append(el('button', { type: 'button', 'data-key-clip': c.id, title: `${c.label ?? c.id}: its keys on the timeline`, onclick: () => this.openKeys(c.id) }, `✎ ${c.label ?? c.id}`));
        if (K.note) row.append(el('span', { class: 'wbSmall' }, K.note));
        B.append(row);
      }
      // (FEAT-316's Objects with it, WP-BENCHOBJ's block: the sub navigation's 📦 Objects pane now, WP-RIGLAYOUT)
      return B;
    },
    /** FEAT-381: the left pane's ⚡ Events: what starts an animation. */
    eventsBlock(D = this.curRig()) {
      const B = el('div', { style: 'display:grid;gap:4px', 'data-id': 'wbEvents' });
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
      return B;
    },
    /** FEAT-381: the left pane's 🎯 Hit zones: the list (click: its fields; right-click: zoneMenu), ＋ Zone. */
    zonesBlock(it = this.curItem()) {
      const zones = listZones(it.entry);
      const B = el('div', { style: 'display:grid;gap:4px', 'data-id': 'wbZones' });
      B.append(el('div', { class: 'wbRow' },
        el('button', { type: 'button', 'data-id': 'wbAddZone', title: 'Add a zone: linked to a part or bone, with its damage and effect', onclick: () => this.addZone({}) }, '＋ Zone'),
        el('span', { class: 'wbSmall' }, 'right-click one, here or on the figure: Hit it, Push, Splat, Go limp')));
      if (!zones.length) B.append(el('p', { class: 'wbSmall' }, 'No zones: press ＋ Zone.'));
      for (const z of zones) {
        const pct = z.hpMax > 0 ? Math.round((100 * z.hp) / z.hpMax) : 0;
        const picked = this.zonePicked === z.id;
        B.append(el('button', {
          type: 'button', class: `wbItem${picked ? ' on' : ''}`, 'data-zone-item': z.id,
          title: `${z.name}: click to edit it; right-click to try it (Hit it, Push, Splat, Go limp)`,
          onclick: () => this.pickZone(z.id),
          oncontextmenu: (e) => (e?.preventDefault?.(), this.zoneMenu(z.id, e?.clientX ?? 0, e?.clientY ?? 0)),
        }, el('span', { class: 'n' }, z.name), el('span', { class: 'wbSmall' }, `×${z.multiplier} · ${Math.round(z.hp)}/${z.hpMax}`),
        el('span', { style: `display:inline-block;width:34px;height:5px;background:linear-gradient(90deg,${pct > 50 ? '#8fb36a' : pct > 0 ? '#d9a441' : '#d4553b'} ${pct}%,#333 ${pct}%)` })));
        if (!picked) continue;
        const v3 = (key, title) => el('span', { class: 'wbField', title }, ...z[key].map((v, i) => el('input', { type: 'number', step: 0.1, value: v, style: 'width:46px', title: `${title} ${'xyz'[i]}`, onchange: (e) => { const q = [...z[key]]; q[i] = +e.target.value; this.updateZone(z.id, { [key]: q }); } })));
        const eff = el('select', { title: 'What it does when its hit points run out', onchange: (e) => this.updateZone(z.id, { effect: e.target.value }) }, ...['none', 'bleed', 'leak', 'fire', 'break', 'slow', 'kill'].map((k) => el('option', { value: k, selected: k === z.effect }, k)));
        B.append(el('div', { class: 'wbRow', 'data-zone-edit': z.id },
          el('input', { type: 'text', value: z.name, style: 'width:100px', title: 'Its name', onchange: (e) => this.updateZone(z.id, { name: e.target.value }) }),
          el('span', { class: 'wbSmall' }, '×'), el('input', { type: 'number', step: 0.1, value: z.multiplier, title: 'Damage multiplier', onchange: (e) => this.updateZone(z.id, { multiplier: +e.target.value }) }),
          el('span', { class: 'wbSmall' }, 'hp'), el('input', { type: 'number', step: 1, value: z.hp, title: 'Hit points', onchange: (e) => this.updateZone(z.id, { hp: +e.target.value }) }),
          eff, el('span', { class: 'wbSmall' }, 'amount'), el('input', { type: 'number', step: 1, value: z.amount, title: 'Amount', onchange: (e) => this.updateZone(z.id, { amount: +e.target.value }) }),
          el('input', { type: 'text', value: z.linkedPart ?? '', style: 'width:80px', title: 'Linked part or bone', placeholder: 'part or bone', onchange: (e) => this.updateZone(z.id, { linkedPart: e.target.value }) }),
          el('span', { class: 'wbSmall' }, 'at'), v3('center', 'centre'), el('span', { class: 'wbSmall' }, 'size'), v3('size', 'size'),
          el('button', { type: 'button', title: 'Remove this zone', onclick: () => this.removeZone(z.id) }, '✕')));
      }
      return B;
    },
    /** A hit zone picked in the list (again: let go): its fields shown, lit on the stage (o.onZonePick). */
    pickZone(ref) {
      const z = listZones(this.curItem().entry).find((q) => q.id === ref || q.name === ref) ?? null;
      this.zonePicked = z && this.zonePicked !== z.id ? z.id : null;
      o.onZonePick?.(this.zonePicked ? z : null);
      this.render();
      return this.zonePicked;
    },
    /**
     * FEAT-381: the right-click menu of a hit zone (in the left pane's list or on the figure: x, y the window's point;
     * at: the canvas point clicked, when on the figure): Test physics' tools at that zone (rigLayout.json zoneMenu: Hit
     * it, Push, Splat where it takes one, Go limp where it has a ragdoll), then ✎ Edit it and ✕ Remove. → the menu.
     */
    zoneMenuItems(ref, at = null) {
      const z = listZones(this.curItem().entry).find((q) => q.id === ref || q.name === ref);
      if (!z) return [];
      const ok = (t) => TEST_TOOL_IDS.includes(t) && (t !== 'splat' || (o.canSplat ? o.canSplat() : true)) && (t !== 'limp' || (o.canLimp ? o.canLimp() : true));
      return [
        ...RIG_NAV.zoneMenu.items.filter((i) => ok(i.tool)).map((i) => ({ label: i.label, title: i.note, tool: i.tool, action: () => this.zoneAct(z.id, i.tool, at) })),
        '-',
        { label: '✎ Edit it', title: 'Its fields in the left pane', action: () => ((this.zonePicked = z.id), this.leftOpen.add('hitZones'), this.render()) },
        { label: '✕ Remove', danger: true, action: () => this.removeZone(z.id) },
      ];
    },
    zoneMenu(ref, x = 0, y = 0, at = null) {
      const z = listZones(this.curItem().entry).find((q) => q.id === ref || q.name === ref);
      if (!z) return this.fail(`No hit zone “${ref}”.`);
      return openContextMenu({ x, y, title: `${z.name} · ×${z.multiplier}, ${Math.round(z.hp)}/${z.hpMax} hp`, items: this.zoneMenuItems(z.id, at) });
    },
    /** A Test physics tool used at a zone (the right-click menu's): as a click on it with that tool would. at: { x, y } on the canvas. */
    zoneAct(ref, tool, at = null) {
      const z = listZones(this.curItem().entry).find((q) => q.id === ref || q.name === ref);
      if (!z) return this.fail(`No hit zone “${ref}”.`);
      this.tool = TEST_TOOL_IDS.includes(tool) ? tool : TP.default;
      this.splatClick = this.tool === 'splat';
      const scr = at ?? o.zoneScreen?.(z) ?? {};
      return this.stageAct({ zone: z, point: o.zoneWorld?.(z) ?? null, dir: o.viewDir?.() ?? [0, 0, -1], strength: TP.click, x: scr.x ?? null, y: scr.y ?? null });
    },
    /**
     * FEAT-381: what was the right pane's View button, as the top bar's View menu's groups (rig/stage.js registers them
     * with its own): what is drawn of the item, Follow, the LOD preview, and the ground under it when its traces are on.
     */
    viewMenu() {
      const it = this.curItem();
      const no = this.groundWhyNot();
      const LBL = { object: 'Object', skeleton: 'Skeleton', zones: 'Zones (hit areas)', ik: 'IK handles', physics: 'Physics parts', forces: 'Forces', lod: 'LOD', ground: '👣 Ground traces' };
      const HINT = { object: 'the item as it is', skeleton: 'its bones', zones: 'its hit zones', ik: 'IK chains and targets', physics: 'its physics parts', forces: 'the forces as a clip plays', lod: 'each part’s level of detail', ground: 'a bed of soil under it' };
      const out = [{
        title: 'Rig: what is drawn of it',
        items: [
          ...VIEW_PARTS.filter((k) => !(k === 'ground' && no)).map((k) => ({ key: `wb-${k}`, label: LBL[k], hint: HINT[k], on: !!it.view[k], select: () => this.toggleView(k) })),
          { key: 'wb-follow', label: 'Follow', hint: 'the camera goes with it', on: this.following, select: () => this.follow(!this.following) },
        ],
      }];
      out.push({ title: 'Rig: LOD preview', items: [['', 'By the camera’s distance'], ...['close', 'near', 'figure', 'crowd'].map((n, k) => [k, `Forced: ${n}`])].map(([v, l]) => ({ key: `wb-lod-${v}`, label: l, on: v === '' ? this.lodForced == null : this.lodForced === v, select: () => this.lodForce(v === '' ? null : v) })) });
      if (it.view.ground && !no) {
        const G = it.ground ?? normalizeGround({});
        const S = GC.soils[G.soil];
        out.push({ title: 'Rig: the ground under it', items: [
          ...GROUND_SOILS.map((k) => ({ key: `wb-soil-${k}`, label: GC.soils[k].label, on: k === G.soil, select: () => this.setGround({ soil: k, depth: GC.soils[k].depth, scene: G.scene }) })),
          ...[...new Set([S.min ?? 0, S.depth, S.max ?? 1])].map((d) => ({ key: `wb-depth-${d}`, label: `Depth ${(d * 100).toFixed(0)} cm`, on: Math.abs(G.depth - d) < 1e-6, select: () => this.setGround({ depth: d, scene: G.scene }) })),
          { key: 'wb-traces-it', label: 'Traces of: the thing on the stage', on: !G.scene, select: () => this.setGround({ scene: null }) },
          ...GROUND_SCENES.map((k) => ({ key: `wb-traces-${k}`, label: `Traces of: ${TRACES.examples[k].label ?? k}`, on: k === G.scene, select: () => this.setGround({ scene: k }) })),
        ] });
      }
      return out;
    },
    /** FEAT-381: the sub navigation's buttons (Import/Export, Physics, Environment): each opens its section in the right pane. */
    renderSubnav(it = this.curItem()) {
      subnav.replaceChildren(...subnavSections(it.kind).map((s) => el('button', { type: 'button', class: `tool${s.id === this.section ? ' on' : ''}`, 'data-subnav': s.id, title: s.note, onclick: () => this.openSection(s.id) }, s.label)));
      // (WP-RIGLAYOUT: then its panes, each opened and closed by its button: lit while open)
      const ps = paneSections(it.kind);
      if (ps.length) subnav.append(el('span', { class: 'rspSep' }), ...ps.map((s) => el('button', { type: 'button', class: `tool${subPanes.isOpen(s.id) ? ' on' : ''}`, 'data-subpane': s.id, 'aria-pressed': String(subPanes.isOpen(s.id)), title: `${s.note} (a pane of its own: again, ✕ or Esc closes it)`, onclick: () => this.togglePane(s.id) }, s.label)));
    },
    /**
     * FEAT-381: the left pane: 🎬 Animations, ⚡ Events, 🎯 Hit zones (those its kind has), each a fold under what is on
     * the stage. Drawn in the outliner (o.left), else at the panel's foot.
     */
    renderLeft(it = this.curItem(), D = this.curRig()) {
      left.replaceChildren();
      if (!leftOwn) panel.append(left);
      for (const S of leftSections(it.kind)) {
        const open = this.leftOpen.has(S.id);
        const box = el('div', { 'data-left': S.id, style: 'display:grid;gap:4px' });
        box.append(el('button', { type: 'button', class: `wbFold${this.leftFocus === S.id ? ' on' : ''}`, 'data-left-fold': S.id, title: S.note, onclick: () => (open ? this.leftOpen.delete(S.id) : (this.leftOpen.add(S.id), (this.leftFocus = S.id), this.closeUp !== 'all' && outlinesBackFor(S.id) && (this.outlinesAuto = true), o.onSection?.(S.id, null)), this.render()) }, `${open ? '▾' : '▸'} ${S.label}`));
        if (open) {
          const body = el('div', { class: 'wbLeftBody' });
          if (S.id === 'animations') body.append(this.animationsBlock(it, D));
          else if (S.id === 'events') body.append(this.eventsBlock(D));
          else if (S.id === 'hitZones') body.append(this.zonesBlock(it));
          // (FEAT-170: the kind's own controls of the section, kept: a person's clips, a vehicle's speed and crew, a hit zone's sliders)
          const own = o.ownPane?.(S.id, it, { keep: true });
          if (own) body.append(el('div', { class: 'wbRow wbOwn', title: 'This kind’s own controls for the section' }, own));
          box.append(body);
        }
        left.append(box);
      }
      if (!leftOwn && this.status) left.append(el('div', { class: 'wbOut' }, this.status));
    },
    /**
     * Hit it › Forces (FEAT-201): its force clips played against a test object (the arrows and the pressure on
     * the stage, the answer read out here), its contacts and the clip's tracks edited, saved with the rig file.
     */
    forcesBlock() {
      const F = this.forceDef();
      const clips = Object.keys(F.forces);
      const cids = Object.keys(F.contacts);
      const B = el('div', { style: 'display:grid;gap:4px', 'data-id': 'wbForces' });
      if (!clips.includes(this.forceClip)) this.forceClip = clips[0] ?? null;
      const clipSel = el('select', { title: 'The force clip', 'data-id': 'wbForceClip', onchange: (e) => { this.forceClip = e.target.value; this.render(); } }, ...clips.map((c) => el('option', { value: c, selected: c === this.forceClip }, c)));
      const testSel = el('select', { title: 'What it pushes on', 'data-id': 'wbForceTest', onchange: (e) => (this.forceTest = e.target.value) }, ...FORCE_TEST_KEYS.map((k) => el('option', { value: k, selected: k === (this.forceTest ?? 'crate') }, FORCE_TESTS[k].label)));
      B.append(el('div', { class: 'wbRow' }, el('strong', {}, 'Forces'), clips.length ? clipSel : el('span', { class: 'wbSmall' }, 'no force clips'), el('span', { class: 'wbSmall' }, 'against'), testSel,
        el('button', { title: 'Play the clip’s forces against the object: arrows and pressure on the stage', 'data-id': 'wbForcePlay', onclick: () => this.playForces(this.forceClip, testSel.value) }, '▶ Play forces'),
        el('button', { title: 'Stop, the arrows off', onclick: () => this.stopForces() }, '⏹'),
        el('span', { class: 'wbSmall' }, 'from its rig file: contacts on its bones, push / grip / pull / strike keys, motors')));
      B.append(el('p', { class: 'wbOut', 'data-id': 'wbForceOut', style: 'white-space:pre-line' }, this.forcePreview?.frame ? forceReadout(this.forcePreview.frame) : 'Play a clip: each force, the pressure (force over its contact’s area) and what the object does (held by its friction, slid, lifted; it holds or breaks in; a strike through the impact model).'));
      // its contacts
      B.append(el('div', { class: 'wbRow' }, el('strong', {}, 'Contacts'), el('button', { title: 'A contact on a bone: a fist, a sucker, a claw, a tyre’s patch', 'data-id': 'wbAddContact', onclick: () => this.addContact({ id: 'contact' }) }, '＋ Contact')));
      for (const id of cids) {
        const c = F.contacts[id];
        const numIn = (key, title, step = 0.01) => el('input', { type: 'number', step, value: c[key] ?? '', title, style: 'width:56px', onchange: (e) => this.updateContact(id, { [key]: e.target.value === '' ? undefined : +e.target.value }) });
        B.append(el('div', { class: 'wbRow', 'data-contact': id }, el('span', { style: 'width:62px' }, id),
          el('input', { type: 'text', value: c.bone ?? c.zone ?? '', title: 'The bone (or hit zone) it is on', style: 'width:64px', onchange: (e) => this.updateContact(id, { bone: e.target.value }) }),
          el('select', { title: 'Its shape', onchange: (e) => this.updateContact(id, { shape: e.target.value }) }, ...CONTACT_SHAPES.map((s) => el('option', { value: s, selected: s === (c.shape ?? 'box') }, s))),
          el('input', { type: 'text', value: (c.size ?? []).join(', '), title: 'Its size, m (box: w, h, d · sphere: r · disc: r, thick · capsule: r, length · patch: w, l)', style: 'width:80px', onchange: (e) => this.updateContact(id, { size: e.target.value.split(/[,\s]+/).filter(Boolean).map(Number) }) }),
          el('span', { class: 'wbSmall' }, 'm² '), numIn('area', 'Its area (m²; empty: its shape’s)', 0.001),
          el('span', { class: 'wbSmall' }, 'kg '), numIn('mass', 'The mass behind its strike (kg)', 0.5),
          el('button', { title: 'Remove it', onclick: () => this.removeContact(id) }, '✕')));
      }
      // the clip's tracks
      const C = this.forceClip ? F.forces[this.forceClip] : null;
      const newClip = el('input', { type: 'text', placeholder: 'new clip', style: 'width:80px', 'data-id': 'wbNewForceClip' });
      B.append(el('div', { class: 'wbRow' }, el('strong', {}, C ? `Tracks of “${this.forceClip}”` : 'Tracks'),
        C ? el('button', { title: 'A track: which contact, push / grip / pull / strike or a motor, its keys', 'data-id': 'wbAddTrack', onclick: () => this.addForceTrack(this.forceClip, { contact: cids[0] }) }, '＋ Track') : '',
        newClip, el('button', { title: 'A new force clip', onclick: () => newClip.value && this.addForceClip(newClip.value, { length: 1 }) }, '＋ Clip'),
        C ? el('span', { class: 'wbSmall' }, `${C.length} s${C.loop ? ', loops' : ''}`) : ''));
      (C?.tracks ?? []).forEach((t, i) => {
        const dir = t.dir ?? [0, 0, 1];
        const kindSel = el('select', { title: 'What it does', onchange: (e) => this.updateForceTrack(this.forceClip, i, e.target.value === 'motor' ? { kind: 'motor', joint: t.joint ?? t.contact ?? 'root', contact: undefined } : { kind: e.target.value, contact: t.contact ?? cids[0], joint: undefined }) }, ...FORCE_KINDS.map((k) => el('option', { value: k, selected: k === t.kind }, k)));
        const on = t.kind === 'motor'
          ? el('input', { type: 'text', value: t.joint ?? '', title: 'The joint it drives', style: 'width:64px', onchange: (e) => this.updateForceTrack(this.forceClip, i, { joint: e.target.value }) })
          : el('select', { title: 'The contact', onchange: (e) => this.updateForceTrack(this.forceClip, i, { contact: e.target.value }) }, ...cids.map((c) => el('option', { value: c, selected: c === t.contact }, c)));
        B.append(el('div', { class: 'wbRow', 'data-track': String(i) }, on, kindSel,
          ...(t.kind === 'motor'
            ? [el('span', { class: 'wbSmall' }, 'max N·m'), el('input', { type: 'number', step: 10, value: t.maxTorque ?? '', style: 'width:64px', onchange: (e) => this.updateForceTrack(this.forceClip, i, { maxTorque: +e.target.value }) })]
            : [0, 1, 2].map((k) => el('input', { type: 'number', step: 0.1, value: dir[k], title: `Its direction ${'xyz'[k]} (the rig’s frame)`, style: 'width:44px', onchange: (e) => this.updateForceTrack(this.forceClip, i, { dir: dir.map((v, j) => (j === k ? +e.target.value : v)) }) }))),
          t.by ? el('span', { class: 'wbSmall' }, `swung by ${t.by}`) : el('input', { type: 'text', value: keysText(t.keys), title: t.kind === 'strike' ? 'When it lands and how fast: t:m/s, …' : t.kind === 'motor' ? 'Its speed: t:rad/s, …' : 'Its force: t:N, …', style: 'width:130px', onchange: (e) => { try { this.updateForceTrack(this.forceClip, i, { keys: parseKeys(e.target.value) }); } catch (er) { this.fail(er); } } }),
          el('button', { title: 'Remove it', onclick: () => this.removeForceTrack(this.forceClip, i) }, '✕')));
      });
      return B;
    },
    /** An own section (an agent's Agent, Looks, Body, Skills, Gear & loadout): its controls, as its kind has them. */
    ownBody(S, it) {
      const B = el('div', { style: 'display:grid;gap:6px' });
      B.append(el('div', { class: 'wbRow' }, el('strong', {}, S.label), el('span', { class: 'wbSmall' }, S.note)));
      const own = o.ownPane?.(S.id, it);
      B.append(own ? el('div', { class: 'wbRow wbOwn' }, own) : el('p', { class: 'wbSmall' }, `Nothing of its own here for a ${it.kind}.`));
      return B;
    },
    bodyFor(it, D, sec = this.section) {
      const B = el('div', { style: 'display:grid;gap:6px' });
      // (FEAT-170: the kind's own controls of this section, kept, under the shared ones)
      const own = o.ownPane?.(sec, it);
      if (sec === 'tuning') B.append(this.tuningBlock());
      if (sec === 'munitions') B.append(this.munitionsBlock());
      if (sec === 'layout') B.append(this.layoutBlock());
      if (sec === 'io') {
        // (FEAT-381: the rig file's load, save, export, import and back to the built-in: the sub navigation's Import/Export, as the other editors')
        const F = this.fileOf();
        B.append(el('div', { class: 'wbRow', 'data-id': 'wbRigFile' },
          el('strong', {}, 'Rig file'),
          el('span', {}, F ? `${F.file}${RIG_FILE_EXT} · ${F.id}${F.rig.object ? ` · 📦 ${F.rig.object}` : ''}` : 'none (kept in this browser)')));
        const R = rigFileActions(this, o.pickRigFile ? { pick: o.pickRigFile } : {});
        B.append(el('div', { class: 'wbRow', 'data-id': 'wbIo' }, ...R.items.map((x) => el('button', { type: 'button', 'data-io': x.id, title: x.title, onclick: () => Promise.resolve(x.run()).catch((e) => this.fail(e)) }, x.label))));
        B.append(el('p', { class: 'wbSmall' }, F ? '💾 Save to the project keeps it in this browser (played from the next load) and writes it into public/examples/rigs/ (the dev server: npm run dev); ⇩ Export hands it over; Import puts a .rig.json of your own in its place.' : 'It has no rig file of its own: Import makes one for it (kept in this browser).'));
      } else if (sec === 'view') {
        B.append(el('div', { class: 'wbRow' }, el('strong', {}, 'View')));
        const noGround = this.groundWhyNot();
        for (const k of VIEW_PARTS) {
          // (FEAT-246: not for sky or underwater motions)
          if (k === 'ground' && noGround) {
            B.append(el('p', { class: 'wbSmall', 'data-id': 'wbGroundNot' }, `Ground: not here (${noGround}).`));
            continue;
          }
          B.append(el('label', { class: 'wbRow' },
            el('input', { type: 'checkbox', checked: !!it.view[k], onchange: () => this.toggleView(k) }),
            el('span', {}, k === 'ik' ? 'IK handles' : k === 'physics' ? 'Physics parts' : k === 'lod' ? 'LOD' : k === 'ground' ? '👣 Ground traces (footprints)' : k === 'zones' ? 'Zones (hit areas)' : k[0].toUpperCase() + k.slice(1)),
            el('span', { class: 'wbSmall' }, { object: 'the item as it is', skeleton: 'only its skeleton (and bones)', zones: 'its hit zones', ik: 'IK chains and targets', physics: 'its physics parts', forces: 'the forces on it as a clip plays: where, which way, how hard, the pressure on each contact', lod: 'each bone, digit, chain and muscle by its lod; the rung it is at now', ground: 'a bed of soil under it: the traces it leaves as it moves, live' }[k])));
        }
        // (FEAT-246: View › Ground's soil and its depth)
        if (it.view.ground && !noGround) {
          const G = it.ground ?? normalizeGround({});
          const S = GC.soils[G.soil];
          const soil = el('select', { 'data-id': 'wbGroundSoil', title: 'The soil under it', onchange: (e) => this.setGround({ soil: e.target.value, depth: GC.soils[e.target.value].depth, scene: G.scene }) },
            ...GROUND_SOILS.map((k) => el('option', { value: k, selected: k === G.soil }, GC.soils[k].label)));
          const depth = el('input', { type: 'range', 'data-id': 'wbGroundDepth', min: S.min ?? 0, max: S.max ?? 1, step: S.step ?? 0.01, value: G.depth, title: S.note ?? 'Its depth (m)', onchange: (e) => this.setGround({ depth: +e.target.value, scene: G.scene }) });
          const scene = el('select', { 'data-id': 'wbGroundScene', title: 'What leaves the traces: the thing on the stage, or one of the scenes of things moving together (public/library/ground/traces.json)', onchange: (e) => this.setGround({ scene: e.target.value || null }) },
            el('option', { value: '', selected: !G.scene }, 'the thing on the stage'), ...GROUND_SCENES.map((k) => el('option', { value: k, selected: k === G.scene }, TRACES.examples[k].label ?? k)));
          B.append(el('div', { class: 'wbRow' }, el('span', { class: 'wbSmall' }, 'Ground'), soil, depth, el('span', { class: 'wbSmall' }, `${(G.depth * 100).toFixed(0)} cm`)));
          B.append(el('div', { class: 'wbRow' }, el('span', { class: 'wbSmall' }, 'Traces of'), scene));
          const rd = o.groundReadout?.();
          if (rd) B.append(el('p', { class: 'wbSmall', 'data-id': 'wbGroundReadout' }, rd));
        }
        // (FEAT-202: the ladder forced to preview a rung: every figure's, while View › LOD is on)
        const lf = el('select', { 'data-id': 'wbLodForce', title: 'Preview a rung of the level of detail (by distance: as the camera has it)', onchange: (e) => this.lodForce(e.target.value === '' ? null : +e.target.value) },
          el('option', { value: '', selected: this.lodForced == null }, 'by the camera’s distance'), ...['close', 'near', 'figure', 'crowd'].map((n, k) => el('option', { value: k, selected: this.lodForced === k }, `forced: ${n}`)));
        B.append(el('div', { class: 'wbRow' }, el('span', { class: 'wbSmall' }, 'LOD preview'), lf));
        // (FEAT-178: the camera goes with it: a dragon flying off, a car driving away; the view out as far as it goes)
        B.append(el('label', { class: 'wbRow', 'data-id': 'wbFollow' },
          el('input', { type: 'checkbox', checked: this.following, onchange: (e) => this.follow(e.target.checked) }),
          el('span', {}, 'Follow'), el('span', { class: 'wbSmall' }, 'the camera goes with it as it moves; zoom out as far as it is big and goes')));
        B.append(el('p', { class: 'wbSmall' }, 'The same switches for every kind: any mix works.'));
      } else if (sec === 'hit') {
        const zones = listZones(it.entry);
        this.force = FORCE_KEYS.includes(this.force) ? this.force : 'bullet';
        const fSel = el('select', { title: 'The weapon or force', 'data-id': 'wbForce', onchange: (e) => { this.force = e.target.value; } }, ...FORCE_KEYS.map((k) => el('option', { value: k, selected: k === this.force }, FORCES[k].label)));
        // (FEAT-315: one pane for trying physics: a tool, then where and how hard on the stage; the old fields under Advanced)
        const tool = (this.tool = TEST_TOOL_IDS.includes(this.tool) ? this.tool : TP.default);
        const T = TEST_TOOLS.find((x) => x.id === tool);
        B.append(el('div', { class: 'wbRow', 'data-id': 'wbTestTools' }, el('strong', {}, 'Test physics'),
          ...TEST_TOOLS.map((x) => el('button', { 'data-tool': x.id, class: x.id === tool ? 'on' : '', title: x.note, onclick: () => this.setTool(x.id) }, x.label)),
          el('button', { title: 'Everything the hits and the splats did undone: its zones and hp whole, alive and standing where it stood, broken parts back, the effects out, clean and dry', 'data-id': 'wbReset', onclick: () => this.resetAll() }, '↺ Reset hits and splats')));
        B.append(el('p', { class: 'wbSmall', 'data-id': 'wbTestHow' }, `On the stage: point at it (the hit zone under the cursor lit), click to ${T.label.replace(/^\S+\s/, '').toLowerCase()} there, or drag from it: the arrow is the direction, its length how hard. ${T.note}.`));
        if (tool === 'hit') B.append(el('div', { class: 'wbRow' }, el('span', { class: 'wbSmall' }, 'with'), fSel));
        // (WP-WOUNDTUNE, FEAT-273: on a person, the hit marks' numbers: the holes, a bruise, the blood's colour and amount; rig/woundTune.js)
        if (tool === 'hit' && it.kind === 'human') B.append(woundTuneBlock({ force: this.force, storage, rerender: () => this.render() }));
        // (FEAT-435: his bandages put on beside his wounds, a click on him where each goes: rig/bandagePanel.js, rig/stage.js __rigBandage)
        const RB = globalThis.__rigBandage;
        if (tool === 'hit' && it.kind === 'human' && RB) B.append(bandageEditor({ looks: RB.looks, setLooks: RB.setLooks, pick: RB.pick, place: RB.place }));
        if (tool === 'force') B.append(this.forcesBlock());
        if (tool === 'limp') B.append(this.ragdollBlock());
        const adv = el('div', { 'data-id': 'wbTestAdvanced', style: 'display:grid;gap:6px' });
        B.append(el('button', { 'data-id': 'wbTestAdvancedToggle', class: this.testAdvanced ? 'on' : '', title: 'The fields as numbers: each zone’s 💥, the splat’s what and how much, a push along an axis, a tow, the force clips, the ragdoll', onclick: () => ((this.testAdvanced = !this.testAdvanced), this.render()) }, this.testAdvanced ? '▾ Advanced' : '▸ Advanced'));
        const B0 = B;
        {
          const B = adv;
          if (tool !== 'hit') B.append(el('div', { class: 'wbRow' }, el('span', { class: 'wbSmall' }, 'Hit with'), fSel));
        if (!zones.length) B.append(el('p', { class: 'wbSmall' }, 'No hit zones yet: add them under Hit zones.'));
        for (const z of zones) {
          const pct = z.hpMax > 0 ? Math.round((100 * z.hp) / z.hpMax) : 0;
          B.append(el('div', { class: 'wbRow', 'data-zone': z.id },
            el('span', { style: 'flex:1 1 160px' }, `${z.name} — ×${z.multiplier}, ${Math.round(z.hp)}/${z.hpMax} hp, ${z.effect}${z.effect !== 'none' ? ` (${z.amount})` : ''}${z.linkedPart ? ` on ${z.linkedPart}` : ''}`),
            el('span', { class: 'wbSmall', style: `width:60px;height:5px;background:linear-gradient(90deg,${pct > 50 ? '#8fb36a' : pct > 0 ? '#d9a441' : '#d4553b'} ${pct}%,#333 ${pct}%)` }),
            el('button', { title: 'Hit this zone with the force chosen', onclick: () => this.hit(z.id, this.force) }, '💥 Hit')));
        }
        // the Splat beside it (FEAT-197): what, how much, how wide; thrown, or by a click on him; time; what is on him
        {
          const fl = el('select', { title: 'What is thrown', 'data-id': 'wbSplatFluid', onchange: (e) => { this.splatFluid = e.target.value; this.splatPreset = ''; this.render(); } }, ...FLUID_KEYS.map((k) => el('option', { value: k, selected: k === (this.splatFluid ?? 'wine') }, FLUIDS[k].label)));
          const pr = el('select', { title: 'A throw as it is done (its own what, how much, from where)', 'data-id': 'wbSplatPreset', onchange: (e) => { this.splatPreset = e.target.value; this.render(); } }, el('option', { value: '', selected: !this.splatPreset }, 'at the chest / the click'), ...Object.entries(THROWS).map(([k, t]) => el('option', { value: k, selected: k === this.splatPreset }, t.label)));
          const num = (k, d, title, step, max) => el('input', { type: 'number', step, min: 0, max, value: this[k] ?? d, title, onchange: (e) => (this[k] = +e.target.value) });
          const sp = el('select', { title: 'How fast time runs for it (0: paused)', 'data-id': 'wbSplatSpeed', onchange: (e) => this.splatSpeed(e.target.value) }, ...[[0, '⏸ paused'], [1, '1×'], [10, '10×'], [60, '60×']].map(([v, t]) => el('option', { value: v, selected: v === (this.splatSpeedV ?? 1) }, t)));
          // (FEAT-315: with the Splat tool, what is thrown in the pane itself; else under Advanced)
          const SB = tool === 'splat' ? B0 : B;
          SB.append(el('div', { class: 'wbRow', 'data-id': 'wbSplat' }, el('strong', {}, 'Splat'), fl, pr,
            el('span', { class: 'wbSmall' }, 'how much'), num('splatAmount', 0.4, 'How much (0..1: a glass ~0.4, a bucket 1)', 0.05, 1),
            el('span', { class: 'wbSmall' }, 'how wide'), num('splatSpread', 0.15, 'The cone of drops (rad)', 0.05, 1.2),
            ...((this.splatFluid ?? '') === 'paint' && !this.splatPreset ? [el('input', { type: 'color', value: this.splatColour ? '#' + this.splatColour.map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join('') : '#d9d9d9', title: 'The paint’s colour', onchange: (e) => { const h = e.target.value; this.splatColour = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255); } })] : []),
            el('button', { title: 'Throw it now (the preset, or at his chest from the front)', 'data-id': 'wbSplatThrow', onclick: () => this.splat(this.splatPreset ? {} : { from: [0.1, 1.35, 1], at: [0, 1.32, 0.1] }) }, '💦 Throw'),
            el('label', { class: 'wbField', title: 'A click on the figure throws it there (instead of a hit)' }, el('input', { type: 'checkbox', checked: !!this.splatClick, 'data-id': 'wbSplatClick', onchange: (e) => (this.splatClick = e.target.checked) }), 'by a click on him'),
            sp));
          const out = this.splatOut ?? o.splatReadout?.() ?? '';
          SB.append(el('p', { class: 'wbOut', 'data-id': 'wbSplatOut' }, out || 'Throw something at him: it soaks, runs, spreads, sticks, dries and washes off; the readout says what is where.'));
          // (the readout kept up while it runs and dries)
          clearInterval(this.splatTimer);
          if (o.splatReadout && typeof setInterval === 'function') this.splatTimer = setInterval(() => { const p = panel.querySelector('[data-id="wbSplatOut"]'); if (!p || this.section !== 'hit' || panel.hidden) return clearInterval(this.splatTimer); p.textContent = o.splatReadout() || p.textContent; }, 1000);
        }
          if (tool !== 'force') B.append(this.forcesBlock());
          // (moved from Physics: a push along an axis, a tow; the ragdoll's go limp and its edits)
          B.append(el('div', { class: 'wbRow' }, el('span', { class: 'wbSmall' }, 'push'),
            el('button', { title: 'A shove: 2 m/s along +x', onclick: () => this.push([2, 0, 0]) }, '➡ Push +x'),
            el('button', { title: 'A blow from above: 2 m/s down', onclick: () => this.push([0, -2, 0]) }, '⬇ Push down'),
            el('button', { class: this.towing ? 'on' : '', title: 'A tow line 6 m off along +x pulls it', onclick: () => this.tow(!this.towing) }, this.towing ? '⛓ Let go' : '⛓ Tow')));
          if (tool !== 'limp') B.append(this.ragdollBlock());
        }
        if (this.testAdvanced) B0.append(adv);
        const L = this.last;
        if (L) B.append(el('p', { class: 'wbOut', 'data-id': 'wbReadout' }, `Last: ${L.zone.name} hit by ${FORCES[L.force]?.label ?? L.force} — ${L.damage} damage, ${L.hpBefore} → ${L.hpAfter} hp; ${L.effect === 'none' ? 'it holds' : `${L.effect}${L.amount ? ` (${L.amount})` : ''}${L.killed ? ': it dies' : ''}`}.${L.own ? ` ${L.own}` : ''}`));
      } else if (sec === 'skeleton') {
        const rig = o.rigOf?.(this.id);
        // (FEAT-175: its bones and IK chains, made or adapted here: the edited skeleton, else the rig file's joints, else the entry's pivots)
        const S = this.skeleton();
        const names = S.bones.map((b) => b.name);
        // (FEAT-381: made simpler: the common things first (a bone picked, how far it turns, IK on or off per limb, ↺ Reset),
        // the rest folded: ▸ Attach points, ▸ All bones (the table), ▸ Level of detail, ▸ Hand poses)
        B.append(el('div', { class: 'wbRow' }, el('strong', {}, 'Skeleton & IK'), el('span', { class: 'wbSmall' }, `${S.bones.length} bones, ${S.ik.length} with IK`),
          el('button', { type: 'button', 'data-id': 'wbSkelReset', title: 'Its bones, limits and IK as its rig file has them (your changes here dropped)', onclick: () => this.resetSkeleton() }, '↺ Reset')));
        B.append(el('p', { class: 'wbSmall' }, RIG_NAV.text.skeletonNote));
        // (WP-RIGLAYOUT2: in a close-up, the region's bones only: rig/closeUp.js; the rest of the section filtered after)
        const inR = (x) => !this.regionNow || regionShowsName(this.regionNow, x.name);
        const shown = S.bones.filter(inR);
        if (shown.length) {
          const pb = shown.find((x) => x.name === this.bonePicked) ?? shown[0];
          this.bonePicked = pb.name;
          const turns = pb.type !== 'slide';
          const show = (v) => (v == null ? '' : turns ? Math.round((v * 1800) / Math.PI) / 10 : v);
          const keep = (v) => (v === '' ? undefined : turns ? (+v * Math.PI) / 180 : +v);
          B.append(el('div', { class: 'wbRow', 'data-id': 'wbBonePick' },
            el('span', { class: 'wbSmall' }, 'Bone'),
            el('select', { 'data-id': 'wbBoneSel', title: 'The bone to set (or click its line on the stage)', onchange: (e) => ((this.bonePicked = e.target.value), this.render()) }, ...shown.map((x) => el('option', { value: x.name, selected: x.name === pb.name }, x.label ?? x.name))),
            el('select', { title: 'It turns about an axis, or slides along it', onchange: (e) => this.updateBone(pb.name, { type: e.target.value }) }, ...[['hinge', 'turns'], ['slide', 'slides']].map(([t, l]) => el('option', { value: t, selected: t === (pb.type ?? 'hinge') }, l))),
            el('span', { class: 'wbSmall' }, turns ? 'about' : 'along'),
            el('select', { title: 'Its axis', onchange: (e) => this.updateBone(pb.name, { axis: e.target.value }) }, ...['x', 'y', 'z'].map((t) => el('option', { value: t, selected: t === pb.axis }, t))),
            el('span', { class: 'wbSmall' }, 'from'), el('input', { type: 'number', step: turns ? 1 : 0.01, value: show(pb.min), 'data-id': 'wbBoneMin', title: turns ? 'How far it turns one way (°); empty: no limit' : 'How far it slides back (m); empty: no limit', onchange: (e) => this.updateBone(pb.name, { min: keep(e.target.value) }) }),
            el('span', { class: 'wbSmall' }, 'to'), el('input', { type: 'number', step: turns ? 1 : 0.01, value: show(pb.max), 'data-id': 'wbBoneMax', title: turns ? 'How far it turns the other way (°)' : 'How far it slides out (m)', onchange: (e) => this.updateBone(pb.name, { max: keep(e.target.value) }) }),
            el('span', { class: 'wbSmall' }, turns ? '°' : 'm'),
            pb.drive ? el('span', { class: 'wbSmall', title: 'What drives it: a value of the simulation (physics, its AI)' }, `driven by ${[].concat(pb.drive).join(' | ')}`) : ''));
          // (IK on or off per limb: each end of the skeleton (a bone with no child), and any bone an IK chain ends at)
          const ends = shown.filter((x) => !S.bones.some((y) => y.parent === x.name) || S.ik.some((k) => k.end === x.name));
          B.append(el('div', { class: 'wbRow', 'data-id': 'wbIkLimbs' }, el('span', { class: 'wbSmall', title: 'IK on: the limb’s end follows a handle on the stage and the bones above it bend to reach it' }, 'IK'),
            ...ends.map((x) => {
              const C = S.ik.find((k) => k.end === x.name);
              return el('label', { class: 'wbSmall', 'data-ik-limb': x.name }, el('input', { type: 'checkbox', checked: !!C, onchange: (e) => (e.target.checked ? this.setIK({ end: x.name, chain: chainTo(S, x.name) }) : C && this.removeIK(C.id)) }), ` ${x.label ?? x.name}`);
            })));
        }
        const fold = (id, label, n) => {
          const open = this.skelOpen.has(id);
          B.append(el('button', { type: 'button', class: `wbTuneHead${open ? ' on' : ''}`, 'data-skel-fold': id, style: 'text-align:left;font-weight:600;background:#1d2228', onclick: () => this.skeletonFold(id) }, `${open ? '▾' : '▸'} ${label}${n != null ? ` · ${n}` : ''}`));
          return open;
        };
        const B0 = B;
        if (fold('bones', 'All bones (names, parents, pivots), ＋ Bone', S.bones.length)) {
        const B = el('div', { style: 'display:grid;gap:4px;margin-left:10px', 'data-skel': 'bones' });
        B0.append(B);
        B.append(el('div', { class: 'wbRow' }, el('button', { title: 'Add a bone (under the first one)', onclick: () => this.addBone({ parent: names[0] ?? null }) }, '＋ Bone')));
        for (const b of S.bones) {
          B.append(el('div', { class: 'wbRow', 'data-bone': b.name },
            el('input', { type: 'text', value: b.name, title: 'Its name', style: 'width:90px', onchange: (e) => this.updateBone(b.name, { name: e.target.value }) }),
            el('select', { title: 'Its parent', onchange: (e) => this.updateBone(b.name, { parent: e.target.value || null }) },
              el('option', { value: '', selected: !b.parent }, '(root)'), ...names.filter((n) => n !== b.name).map((n) => el('option', { value: n, selected: n === b.parent }, n))),
            el('select', { title: 'It turns (hinge) or runs (slide)', onchange: (e) => this.updateBone(b.name, { type: e.target.value }) }, ...['hinge', 'slide'].map((t) => el('option', { value: t, selected: t === b.type }, t))),
            el('select', { title: 'About / along which axis', onchange: (e) => this.updateBone(b.name, { axis: e.target.value }) }, ...['x', 'y', 'z'].map((t) => el('option', { value: t, selected: t === b.axis }, t))),
            ...[0, 1, 2].map((k) => el('input', { type: 'number', step: 0.01, value: b.pivot[k], title: `Pivot ${'xyz'[k]} (m, in its parent's frame)`, onchange: (e) => this.updateBone(b.name, { pivot: b.pivot.map((v, i) => (i === k ? +e.target.value : v)) }) })),
            el('input', { type: 'number', step: 0.01, value: b.min ?? '', title: 'Its lower limit (rad or m)', onchange: (e) => this.updateBone(b.name, { min: e.target.value === '' ? undefined : +e.target.value }) }),
            el('input', { type: 'number', step: 0.01, value: b.max ?? '', title: 'Its upper limit', onchange: (e) => this.updateBone(b.name, { max: e.target.value === '' ? undefined : +e.target.value }) }),
            b.drive ? el('span', { class: 'wbSmall', title: 'What drives it: a value of the simulation (physics, its AI)' }, `by ${[].concat(b.drive).join(' | ')}`) : '',
            el('button', { title: 'IK chain to this bone (up its parents)', onclick: () => this.setIK({ end: b.name, chain: chainTo(S, b.name) }) }, 'IK'),
            el('button', { title: 'Delete it (its children to its parent)', onclick: () => this.removeBone(b.name) }, '✕')));
        }
        for (const c of S.ik) B.append(el('div', { class: 'wbRow', 'data-ik': c.id }, el('span', {}, `IK ${c.label}`), el('span', { class: 'wbSmall' }, `${c.chain.join(' → ')} → ${c.end}`), el('button', { onclick: () => this.removeIK(c.id) }, '✕')));
        if (rig?.kind === 'pivots') {
          for (const c of pivotClips(rig)) B.append(el('div', { class: 'wbRow' }, el('span', {}, c.label), el('span', { class: 'wbSmall' }, `${c.keys.map((k) => k.pivot).join(', ')} · ${c.loop ? 'loop' : 'once'}`)));
        }
        }
        // (FEAT-175: its skin's weights painted on the stage: a bone picked, its influence as a heat colour)
        {
          const W = this.weightsApi();
          // (only with a skinned figure of its own skeleton on the stage: a bat rigged in 📦 Objects)
          if (W) {
            B.append(el('div', { class: 'wbRow' }, el('strong', {}, 'Weights'), el('span', { class: 'wbSmall' }, 'paint each bone’s influence on its skin: drag over it on the stage (blue none … red all)')));
            const O = W.options, names = W.bones();
            B.append(el('div', { class: 'wbRow', 'data-id': 'wbWeights' },
              el('button', { class: W.painting ? 'on' : '', 'data-id': 'wbPaint', title: 'The brush on the stage (the view turns when you drag off the figure)', onclick: () => this.setWeights({ paint: !W.painting }) }, W.painting ? '🖌 Painting' : '🖌 Paint'),
              el('select', { title: 'The bone painted (its weights shown)', 'data-id': 'wbWBone', onchange: (e) => this.setWeights({ bone: +e.target.value }) }, ...names.map((n, k) => el('option', { value: k, selected: k === O.bone }, n))),
              el('select', { title: 'add: more of it; subtract: less; smooth: blended with round it; normalize: adding up to 1', 'data-id': 'wbWMode', onchange: (e) => this.setWeights({ mode: e.target.value }) }, ...['add', 'subtract', 'smooth', 'normalize'].map((m) => el('option', { value: m, selected: m === O.mode }, m))),
              el('input', { type: 'number', step: 0.01, min: 0.01, max: 1, value: O.radius, style: 'width:52px', title: 'Radius (a share of its size)', onchange: (e) => this.setWeights({ radius: +e.target.value }) }),
              el('input', { type: 'number', step: 0.05, min: 0, max: 1, value: O.strength, style: 'width:52px', title: 'Strength (0..1)', onchange: (e) => this.setWeights({ strength: +e.target.value }) }),
              el('select', { title: 'Falloff to the brush’s rim', onchange: (e) => this.setWeights({ falloff: e.target.value }) }, ...['smooth', 'linear', 'constant'].map((m) => el('option', { value: m, selected: m === O.falloff }, m)))));
            const Sm = W.summary();
            B.append(el('div', { class: 'wbRow' },
              el('button', { title: 'Each vertex’s weights adding up to 1', onclick: () => this.weightsDo('normalize') }, 'Normalize all'),
              el('button', { title: 'Forget the painting: by the bones’ nearness again', onclick: () => this.weightsDo('nearness') }, 'By nearness'),
              el('button', { title: 'Keep the weights on the rig and its rig file (in this browser), written into the project (💾 Save to the project, the dev server)', 'data-id': 'wbKeepWeights', onclick: () => this.keepWeights() }, '💾 Save weights'),
              Sm ? el('span', { class: 'wbSmall', 'data-id': 'wbWeightsOut' }, `${Sm.vertices} vertices${Sm.fromFile ? ` (${Math.round(Sm.fromFile * 100)}% from the file)` : ''}: ${Object.entries(Sm.bones).filter(([, n]) => n).map(([b, n]) => `${b} ${n}`).join(', ')}`) : ''));
          }
        }
        if (!S.bones.length) {
          B.append(el('p', { class: 'wbSmall' }, 'Bones and IK: a parts rig (a car, a tank, a ship, a door) gets one bone per pivot with its IK target, limits and clips (wheel spin and steer, turret traverse, gun elevation, rudder, hinge). Other kinds show their skeleton in View › Skeleton; ＋ Bone makes one here.'));
        }
        const AP = this.attachPoints();
        if (Object.keys(AP).length && fold('attach', 'Attach points (where worn things hang)', Object.keys(AP).length)) {
          B.append(el('p', { class: 'wbSmall' }, 'each a bone, an offset (m, in its frame) and a turn (°): glasses at his eyes, a watch at his wrist'));
          for (const [k, p] of Object.entries(AP)) {
            B.append(el('div', { class: 'wbRow', 'data-attach': k },
              el('span', { style: 'width:110px', title: k }, p.label || k),
              el('select', { title: 'The bone it hangs from', onchange: (e) => this.setAttachPoint(k, { bone: e.target.value }) }, ...ATTACH_BONES.map((n) => el('option', { value: n, selected: n === p.bone }, n))),
              ...[0, 1, 2].map((j) => el('input', { type: 'number', step: 0.005, value: p.at[j], style: 'width:62px', title: `Offset ${'xyz'[j]} (m)`, onchange: (e) => this.setAttachPoint(k, { at: p.at.map((v, i) => (i === j ? +e.target.value : v)) }) })),
              ...[0, 1, 2].map((j) => el('input', { type: 'number', step: 5, value: p.rot[j], style: 'width:52px', title: `Turn about ${'xyz'[j]} (°)`, onchange: (e) => this.setAttachPoint(k, { rot: p.rot.map((v, i) => (i === j ? +e.target.value : v)) }) }))));
          }
        }
        // (FEAT-202: the level of detail of each bone, digit, chain and muscle: the furthest rung it runs at)
        {
          const DD = this.detailDef();
          const items = detailItems(DD);
          for (const b of S.bones) if (!items.some((i) => i.kind === 'bone' && i.id === b.name)) items.push({ kind: 'bone', id: b.name, label: b.label ?? b.name, lod: 'crowd' });
          if (items.length && fold('lod', 'Level of detail', items.length)) {
            B.append(el('p', { class: 'wbSmall' }, 'each item’s lod: the furthest rung it is simulated and drawn at (close, near, figure, crowd); the quality can only lower it. View › LOD shows it.'));
            const sel = (i, key = 'lod') => el('select', { title: key === 'whole' ? 'Posed as a whole (no joint simulated) out to' : 'Runs out to', 'data-lod': `${i.kind}:${i.id}${key === 'whole' ? ':whole' : ''}`, onchange: (e) => (key === 'whole' ? this.setDetailLod(i.kind, i.id, i.lod, { whole: e.target.value }) : this.setDetailLod(i.kind, i.id, e.target.value)) },
              ...LOD_RUNGS.map((n) => el('option', { value: n, selected: n === (i[key] ?? 'crowd') }, n)));
            const order = { chain: 0, digit: 1, muscle: 2, bone: 3 };
            for (const i of items.sort((a, b) => order[a.kind] - order[b.kind])) {
              B.append(el('div', { class: 'wbRow', 'data-detail': `${i.kind}:${i.id}` },
                el('span', { class: 'wbSmall', style: 'width:52px' }, i.kind),
                el('span', { style: 'width:150px', title: i.id }, i.label || i.id),
                sel(i), ...(i.kind === 'chain' ? [el('span', { class: 'wbSmall' }, 'whole to'), sel(i, 'whole')] : []),
                i.kind === 'digit' ? el('span', { class: 'wbSmall' }, `${i.joints.length} joints on ${i.parent}`) : i.kind === 'muscle' ? el('span', { class: 'wbSmall' }, `works ${i.joint}`) : ''));
            }
          }
        }
        // (FEAT-284 WP-HANDS3: each hand pose's thumb opposition, rad: the thumb swung across the palm to the fingers)
        {
          const DD = this.detailDef(), N = DD.digits ? normalizeDetail(DD) : null;
          const opp = N && Object.values(N.digits).some((d) => d.axis2);
          if (opp && Object.keys(DD.poses ?? {}).length && fold('hands', 'Hand poses (thumbs)', Object.keys(DD.poses).length)) {
            B.append(el('div', { class: 'wbRow' }, el('span', { class: 'wbSmall' }, `each thumb's opposition in each (across the palm to the fingers) and a swung finger's side swing at its knuckle (the right index in from the trigger): rad, ${OPPOSE_RANGE.join(' … ')}`)));
            // (one input a digit with a second axis (a thumb; a finger sculpted swung): its own id's value, else its role's)
            const thumbs = Object.entries(N.digits).filter(([, d]) => d.axis2);
            for (const [name, P] of Object.entries(DD.poses)) {
              B.append(el('div', { class: 'wbRow', 'data-oppose': name },
                el('span', { style: 'width:150px', title: name }, P.label || name),
                ...thumbs.map(([id, d]) => el('input', { type: 'number', step: 0.05, min: OPPOSE_RANGE[0], max: OPPOSE_RANGE[1], value: P.oppose?.[id] ?? P.oppose?.[d.role] ?? P.oppose?.[d.kind] ?? 0, style: 'width:62px', 'data-digit': id, title: `${d.label ?? id}: ${d.kind === 'thumb' ? 'across the palm' : 'its knuckle\'s side swing'} (rad)`, onchange: (e) => this.setPoseOppose(name, id, +e.target.value) }))));
            }
          }
        }
        void pivotSkeleton;
      } else if (sec === 'physics') {
        const E = it.environment;
        const envSel = el('select', { onchange: (e) => { const d = ENVIRONMENTS[e.target.value]; this.setEnvironment({ environment: e.target.value, gravity: d.gravity, buoyancy: d.buoyancy, wind: d.wind, drag: d.drag, weather: d.weather }); } },
          ...ENVIRONMENT_KEYS.map((k) => el('option', { value: k, selected: k === E.environment }, ENVIRONMENTS[k].label)));
        B.append(el('div', { class: 'wbRow' }, el('strong', {}, 'Environment'), el('span', { class: 'wbSmall' }, 'where it is'), envSel));
        for (const f of ENV_FIELDS) {
          B.append(el('label', { class: 'wbRow' }, el('span', { style: 'width:90px' }, f), el('input', { type: 'number', step: f === 'gravity' ? 0.1 : 0.01, value: E[f], onchange: (e) => this.setEnvironment({ [f]: +e.target.value }) }),
            el('span', { class: 'wbSmall' }, { gravity: 'm/s²', buoyancy: '0..1 on the sea: the water’s density (1 sea water: Archimedes floats it by its size and mass); in the air: what holds up a thing without wings, × its weight (a flyer’s lift is its wings’ or rotor’s: this does not drop it)', wind: '× the wind speed', drag: 'air/water drag' }[f])));
        }
        const wSel = el('select', { onchange: (e) => this.setEnvironment({ weather: e.target.value }) }, ...['clear', 'breeze', 'windy', 'rain', 'storm', 'snow'].map((k) => el('option', { value: k, selected: k === E.weather }, k)));
        B.append(el('div', { class: 'wbRow' }, el('span', { class: 'wbSmall' }, 'weather'), wSel,
          el('button', { title: 'Advance the floating preview 1/60 s', onclick: () => this.stepEnv(1 / 60) }, '▶ Step 1/60 s'),
          el('button', { title: 'A steady force on it, N per kg (again: off)', onclick: () => this.setEnvironment({ force: it.environment.force[0] ? [0, 0, 0] : [10, 0, 0] }) }, it.environment.force[0] ? 'Force off' : 'Force +x (10 N/kg)')));
        // (FEAT-315: a push, a tow, a hit and going limp are tried under Test physics: this is where it is)
        B.append(el('p', { class: 'wbSmall' }, 'A hit, a push, a splat, going limp or a force clip: Test physics.'));
        const st = o.envState?.();
        if (st) B.append(el('p', { class: 'wbOut', 'data-id': 'wbEnvState' }, `On the stage: offset (${st.p.join(', ')}) m, v (${st.v.join(', ')}) m/s, roll ${st.roll}, pitch ${st.pitch}, wind ${st.wind} m/s${st.floats ? ` · floats by Archimedes${st.draft != null ? `, draft ${(+st.draft).toFixed(2)} m` : ''}${st.sunk ? ' · sunk' : ''}` : ''}${st.flight ? ` · in flight: ${st.flight}` : ''}.`));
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
  // (docked: drawn at once, open all the time)
  if (docked) api.render();
  // (the species coat picker follows the species picked)
  return api;
}
