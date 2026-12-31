/**
 * The character stage of the editor (its Rig mode; rig.html mounts it on its own): the sculpted
 * operator on an empty field. Every clip, the loadouts (rifle, flame gun) and the weapon in hand,
 * armour, reload speed and look, the hit areas (shown, resized, with damage multipliers: the
 * operator/rig.js ZONES table itself, so edits apply in the simulation too), damage on click, the
 * detachable gear (rifle, helmet, pack as rigid bodies) and re-equipping, hand grenades and
 * flash-bangs with a local blast, an FPS readout. An Object drop-down picks what is on the stage
 * (rig/objects.js RIG_OBJECTS): the soldier; a squad (a fire team in formation, library/models/squad.json's
 * roles, playing clips together, a member picked to work on); the dragon (rig/dragon.js: the
 * simulation's dragon, its acts, wing damage and hit zones: ai/dragon.js DRAGON_ZONES itself); a
 * car, a jet or a boat (rig/vehicles.js: their acts and hit parts, sim/vehicleZones.js).
 *
 * The soldiers' range (walls, crates, the deck, squads and their AI, hostiles) lives in the voxel
 * world now: this stage only shows the characters.
 *
 *   const rig = mountRig(el, { onExit: () => editor.setMode('play') });
 *   rig.show();                                      // renders (its own canvas) until hide()
 *   rig.select({ kind: 'human', loadout: 'torch' }); // or { kind: 'dragon' }, { kind: 'squad' },
 *                                                    // { kind: 'car' | 'jet' | 'boat', params? }
 *   rig.hide(); rig.dispose();
 *
 * Everything it puts in the page sits inside `el` (class "rigst"; its elements are found by
 * data-id inside it, its CSS is scoped to .rigst), so it does not clash with the page around it.
 * URL options (opts.params, default location.search): ?anim= ?anim2= ?play=&at= ?det= ?load=
 * ?weapon= ?armour=0 ?reload= ?look= ?zones=1 ?t= ?cam= ?nopanel=1 ?lod= ?sync=1 ?tab=anim|hit|gear|dragon,
 * ?pk=vaultSpeed|climbJump|… &pkh=<obstacle height m> (a parkour act over its prop),
 * ?obj=soldier|squad|dragon|car|jet|boat (&vact= &vzones=1 &vhits=engine,fuel for a vehicle),
 * and the dragon's (?dragon=1 ?dact= ?dzones=1 ?dhits= ?dsteps= ?dspeed= ?dfollow=1: rig/dragon.js).
 * The phoenix (rig/phoenix.js): ?phoenix=1 ?pact= ?pzones=1 ?pspan= ?pheat= ?psize= ?pfly= ?phits= ?psteps= ?pspeed= ?pfollow=1 ?pdark=0.
 */
import { saveFile } from '../ui/saveFile.js';
import { weaponModel, useAttachPoints, kitAttachPoints } from '../operator/kitGear.js';
import { normalizeGear, MAX_WORN, MAX_GARMENTS } from '../ai/agentKit.js';
import { nearestPoint, pointLabel } from './attachPoints.js';
import { mountAgentPanel, sectionsFor } from './agentPanel.js';
import { DOCK_CSS, DOCK_CSS_FOLD, DOCK_CSS_FOLD_R, DOCK_CSS_OVERLAY, OVERLAY_WIDTH_CSS } from './layout.js';
import { registerPane, registerViewOptions, viewOptionsChanged } from '../ui/panes.js';
import { RIG_OVERLAYS, loadOverlays, saveOverlays } from './viewToggles.js';
import { mountVfxPanel } from './vfxPanel.js';
import { stepRigVfx } from './vfxStage.js';
import { stageOrbit, docksOver } from '../render/stageControls.js';
import { foldHeadings } from '../ui/tree.js';
import { openSculpt } from './sculptPanel.js';
import { headSculptQuery, readyHead } from './headSculpt.js';
import { openCreatureGroom, openPrimateGroom, saveCoatToEntry } from './groomPanel.js';
import { standsIn, standInKey, buildStandIn, skillRows, companionAgent, heelStep, heelSpot, birdAirAct } from './standIn.js';
import { birdFlyer } from './birdFlyer.js';
import { libraryEntries, onRegistered, getEntry, registerEntries } from '../objects/modelLibrary.js';
import * as THREE from 'three';
import { OperatorFigure, loadOperatorBody, PhysicsWorld, ZONES, showZones, placeZone, LABELS, MOVING, ONCE } from '../operator/rig.js';
import { flashBang } from '../audio/radio.js';
import { DragonRig, dragonChains } from './dragon.js';
import { DRAGON_ACTS } from './dragonStage.js';
import { PHOENIX_ACTS } from './phoenixStage.js';
import { PhoenixRig } from './phoenix.js';
import { HeliRig } from './heli.js';
import { VehicleRig } from './vehicles.js';
import { rigTargetForEntry, rigListLabel, rigCreatures, rigTargetForCreature, RIG_OBJECTS, VEHICLE_STAGE, rigKind, PARKOUR_ACTS, parkourHeight, EVADE_ACTS, CASUALTY_ACTS, MELEE_ACTS, PEEK_ACTS } from './objects.js';
import { CREATURE_STAND_INS, PRIMATE_TYPES } from './creatureStandIns.js';
import { lightSource, hasWeaponLight, LIGHT_MOUNT } from '../ai/flashlight.js';
import { senses as senseProfile, SENSES } from '../ai/perception.js';
import { FlashlightPool } from '../render/flashlights.js';
import { editorStage } from '../render/stage.js';
import { parseDofParams, focalFov, DOF_RULES } from '../render/depthOfField.js';
import SHADER_RULES from '../files/rules/shaderCompile.json' with { type: 'json' };
import { programVariants } from '../render/programVariants.js';
import { RigPointLight } from '../render/lightRig.js';
import { DRAG_OFF } from '../operator/rig.js';
import { rootAt, MOVES as PK_MOVES } from '../ai/parkour.js';
import { ROLLS, rollPoint } from '../ai/evade.js';
import { recoilSpec, GUNS } from '../ai/recoil.js';
import { HANDLING, PRIMARIES, whyNot, carried } from '../ai/weapons.js';
import { whyNot as skillWhyNot, presetTree } from '../ai/skills.js';
import { clipObjectPreview } from './clipObjectPreview.js';
import { clipObjectEdits, loadClipObjectEdits } from './clipObjectEdits.js';
import { ARCHETYPES, ARCHETYPE_KEYS, archetypeKit } from '../ai/archetypes.js';
import { openSkillsOverlay, openAnimsOverlay, openAnimEditor, drawTreeSummary } from './overlays.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { clipInfo } from '../operator/rig.js';
import { defaultAdjust, mergeSets, cleanSet, periodOf, loopsOf, IK_TARGETS } from '../operator/animAdjust.js';
import { loadAnimSets, saveAnimSets, putAnimSet } from '../ai/agents.js';
import { AnimGhost, IKGizmos, boneAt } from './animGhost.js';
import { installCustom, saveCustom, customLibrary, newClip, recordFrom, disciplineKey, exportAll, importAll } from '../ai/customAnims.js';
import { CUSTOM, OVERRIDE, isCustomId } from '../ai/customReg.js';
import { overrideClip, keyLocal, spanFor, saveAsClip, bakeClip, sampleBase, savedOverride, projectLibrary, parkourMoveOf } from '../ai/customAnims.js';
import { TransportClock, mountTransport, mountSaveRow, mountFlowOptions, FLOW0 } from './clipTransport.js';
import { ClipHistory, keyTimes, restore as restoreClip } from './clipHistory.js';
import { SkeletonView, FlowViz, figureSkeleton, chainSkeleton, samplesFrom, TRAIL_JOINTS } from './motionViz.js';
import { dragonZones } from '../ai/dragon.js';
import { mountClipEditor } from './clipEditor.js';
import { ADJ_BONES, setKey } from '../operator/animAdjust.js';
import { forgetCustom, REST } from '../operator/rig.js';
import { forcesNow, figureLodInfo, humanDetailRig } from '../operator/figureDetail.js';
import { retarget, restLocalOf } from './videoMocap.js';
import { DISCIPLINES, DISCIPLINE_KEYS } from '../ai/skills.js';
import { splatFigure, bindOfHit, stepTraces, attachTraces } from '../operator/traceFig.js';
import { splatReadout, regionAt } from '../sim/traceMap.js';
import { addMark, healMarks, HIT_MARKS } from '../sim/hitMarks.js';
import { hitMarksOn, clearHitMarks } from '../operator/hitMarksFig.js';
// (FEAT-476: the face's marks' blood on the figure's trace map, operator/faceMarksFig.js)
import { faceMarksOn, faceMarksBleed } from '../operator/faceMarksFig.js';
import { pickBind, placeBandage } from '../operator/bandages.js';
import { BodyDrips } from '../render/bodyDrips.js';
import { drainTears } from '../operator/faceTears.js';
import { CreatureSplat } from './creatureSplat.js';
import { bindToWorld } from '../render/traceFx.js';
import { LIVE } from '../render/quality.js';
import { openNewClip, openClipEditor } from './overlays.js';
import { GROUP_NAMES } from './animations.js';
import { loadLibrary, saveLibrary, putAgent, outfitFor, loadKindClips, saveKindClips, mergedNodeClips, nodeClipsOf, addNodeClip, removeNodeClip } from '../ai/agents.js';
import { setOverlaySection, shownOverlay, closeOverlays } from '../ui/overlay.js';
import { animationGroups } from './animations.js';
import { openBeastKeys, skeletonLines } from './beastClipPanel.js';
import { clipsFor as keyedClipsFor, bonesOf as beastBonesOf } from './beastClips.js';
import { ownSections, OWN_SECTION_IDS, agentPaneOf, sectionOfAgentPane, mocapWhyNot, keysWhyNot } from './rigWorkbench.js';
import { closeUpRegion, closeUpFrame, creatureCloseUpFrame, closeUpOrbitMin, CLOSE_UP, outlinesBackFor } from './closeUp.js';
import FACE_TEST_RULES from '../files/rules/faceTest.json' with { type: 'json' };
import { creatureHitZones } from './creatureHitZones.js';
import { notify } from '../ui/dialogs.js';
import { SKILL, SKILL_INFO } from '../ai/soldier.js';
import { ROLES, ROLE_KEYS, KIT_FIELDS, PRIMARY as KIT_PRIMARY, SIDEARM, PACK, ARMOUR, RADIO, MEDKIT, BREATHER, fullKit, kitMass, mobility, loadSummary, diveStowage } from '../ai/loadout.js';
import { diveSummary } from '../ai/dive.js';
import { fileModel } from '../models/fileModel.js';
import { ensureStageFonts } from '../stageFonts.js';
import { BODY_MASS, impactsOf } from './objects.js';
import { rigObjectList, rigPickTarget, objectHasRigItem, RIG_ITEM_PICK, rigItemStandInKind, closeUpRouteOf } from './rigItems.js';
import { impact, computeImpact, actImpactArgs, ACT_FORCE, actForce } from '../sim/impact.js';
import { SoundScape } from '../audio/sound.js';
import { PartsRig } from './partsRig.js';
import { RigBench } from './rigBench.js';
import { gesture, dragDirection, pickZoneByRay } from './testPhysics.js';
import { benchPropsStage } from './benchPropsStage.js';
import { benchPropsWiring } from './benchPropsWire.js';
import { stageObjects } from './stageObjects.js';
import { heldKit } from './heldWeapon.js';
import { setGarmentPull, garmentGrab, garmentDrag, garmentLetGo } from '../operator/garmentWear.js';
import { dragonFlyer, phoenixFlyer, heliFlyer, chaseFlyer } from './flyerEnv.js';
import { applyBones } from '../operator/ragdoll.js';
import { ragdollPose, frameAt } from '../physics/ragdoll.js';
import { rigFileOfItem } from './rigFiles.js';
import { FORCES, toLibraryZone, listZones as listZonesOf } from '../sim/hitZones.js';
import { defaultZones, applyItemZones, applyStoredZones, tableOf } from '../sim/zoneTables.js';
import { setItemZones, storedItemZones } from '../sim/itemZones.js';
import { phoenixZones } from '../ai/phoenix.js';
import { setCueSink, cueSink } from '../audio/cues.js';
import { cueSinkFor } from '../audio/cueSounds.js';
import { mountSoundtrack } from './soundtrackPanel.js';
import GUI from 'lil-gui';
import { mk } from '../ui/dom.js';
import { lifeOf } from '../operator/faceAnim.js';
import { libraryId } from '../objects/libraryIds.js';
import { personOfLooks, classBody, bodySex } from '../sim/personLooks.js';
import { ownBody, withHands } from '../sim/body.js';
import { mountSkinPull } from './skinPull.js';
import { anatomyGroup } from '../ui/anatomyGroup.js';
import { mountMeasure, measureFromQuery } from './measurePanel.js';

/**
 * His looks on his figure (WP-PERSON2, FEAT-291): a person by default (sim/personLooks.js; his looks' person false: off), seeded
 * by his name, of his own body's sex where he has one; none of his own and his person a woman: a woman's body under her head
 * (her class body, as the world draws her: render/people.js agentBodyOf), taken off again when she is not.
 */
function looksOn(man, f = man.fig) {
  if (!f) return;
  const L = man.looks ? { seed: man.name, ...(man.body && !man.looks.sex ? { sex: bodySex(man.body) } : {}), ...man.looks } : null;
  if (L) f.setLooks?.(L);
  if (ownBody(man.body)) return void (f.personBodyOf = null);
  // (WP-HANDSPLIT: a body of only his hands' anatomy counts as none: worn on his person's, sim/body.js withHands)
  const P = personOfLooks(L), B = withHands(P?.sex === 'woman' ? classBody('woman', P.build) : null, man.body?.hands, man.body?.headSkin);
  if ((f.personBodyOf ?? null) !== B) (f.personBodyOf = B), f.setBody?.(B);
}

/* Layout: full-bleed field; tabbed control panel docked left; FPS readout top-right; build progress centered */
const CSS = `
.rigst{
  --sky:#2a6db5; --panel:rgba(24,27,21,.88); --line:rgba(201,185,148,.32);
  --sand:#c9b994; --ink:#f1ead8; --muted:#b4ab95; --accent:#d9a441; --hurt:#d4553b; --ok:#8fb36a;
  --display:"Barlow Condensed","Arial Narrow",sans-serif; --body:"Barlow",system-ui,sans-serif; --mono:"JetBrains Mono",ui-monospace,monospace;
  color-scheme:dark;position:fixed;inset:0;z-index:30;overflow:hidden;background:var(--sky);color:var(--ink);font-family:var(--body);font-size:16px;line-height:normal;text-align:left}
.rigst[hidden],.rigst [hidden]{display:none!important}
.rigst .panel.under{visibility:hidden}
.rigst .stage{position:absolute;inset:0}
.rigst .stage canvas{display:block;width:100%;height:100%;touch-action:none}
.rigst .panel{position:absolute;left:max(16px,env(safe-area-inset-left,0px));top:calc(16px + env(safe-area-inset-top,0px));
  width:min(330px,calc(100vw - 32px));max-height:calc(100% - 32px - env(safe-area-inset-top,0px) - env(safe-area-inset-bottom,0px));overflow:auto;
  background:var(--panel);border:1px solid var(--line);border-radius:4px;padding:14px 16px;backdrop-filter:blur(6px);display:grid;gap:12px;align-content:start}
.rigst .panel h1{margin:0;font-family:var(--display);font-weight:700;font-size:21px;letter-spacing:.06em;text-transform:uppercase;color:var(--sand)}
.rigst .lab{font-family:var(--display);font-size:12px;letter-spacing:.1em;text-transform:uppercase;color:var(--muted);font-variant-numeric:tabular-nums}
.rigst .sel{display:grid;gap:6px}
.rigst .selrow{display:flex;justify-content:space-between;align-items:baseline;gap:8px;font-family:var(--display);letter-spacing:.06em;text-transform:uppercase}
.rigst .selrow b{font-size:17px}
.rigst .selrow span{font-size:13px;color:var(--muted);font-variant-numeric:tabular-nums}
.rigst .hp{height:5px;background:rgba(255,255,255,.12);border-radius:3px;overflow:hidden}
.rigst .hp i{display:block;height:100%;width:100%;background:var(--ok);transition:width .2s}
.rigst .obj{display:grid;grid-template-columns:auto 1fr;gap:10px;align-items:center}
.rigst .obj select{font-family:var(--display);font-size:16px;letter-spacing:.04em;padding:7px 8px}
.rigst .tabs{display:grid;grid-template-columns:repeat(5,1fr);gap:4px;border-bottom:1px solid var(--line);padding-bottom:8px}
.rigst .tabs button{padding:6px 4px;font-size:13px}
.rigst .sl.ag{grid-template-columns:1.2fr 1fr}.rigst .sl.ag input[type=text],.rigst .sl.ag select{width:100%}.rigst .ag-lib{display:flex;gap:6px;align-items:center}.rigst .ag-lib span{flex:1;font-size:12px}
.rigst .grid{display:grid;grid-template-columns:repeat(3,1fr);gap:5px}
.rigst button.big{padding:11px 12px;font-size:16px;background:var(--accent);color:#1d1f18;border-color:var(--accent);font-weight:600}
.rigst .sumbox{display:grid;grid-template-columns:1fr auto;gap:3px 10px;font-size:13px;color:var(--muted)}
.rigst .sumbox b{color:var(--ink);font-weight:500}.rigst .sumbox .t{grid-column:1/3;color:var(--ink);font-family:var(--display);letter-spacing:.06em;text-transform:uppercase}
.rigst .grid button{padding:6px 4px;font-size:13px}
.rigst .row{display:flex;flex-wrap:wrap;gap:6px}
.rigst section{display:grid;gap:10px}
.rigst button{font-family:var(--display);font-weight:500;font-size:14px;letter-spacing:.06em;text-transform:uppercase;margin:0;
  background:transparent;color:var(--ink);border:1px solid var(--line);border-radius:3px;padding:7px 9px;cursor:pointer}
.rigst button:hover{border-color:var(--sand)}
.rigst button[aria-pressed="true"],.rigst button.on{background:var(--sand);color:#1d1f18;border-color:var(--sand)}
.rigst button.warn{border-color:rgba(212,85,59,.6)}
.rigst button.back{justify-self:start;padding:5px 9px;font-size:13px}
.rigst button:focus-visible,.rigst select:focus-visible,.rigst input:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.rigst p.hint{margin:0;font-size:13px;line-height:1.45;color:var(--muted)}
.rigst label.sl{display:grid;grid-template-columns:76px 1fr 44px;gap:8px;align-items:center;font-size:13px;color:var(--muted)}
.rigst label.sl output{font-family:var(--mono);font-size:12px;color:var(--ink);text-align:right}
.rigst select{font-family:var(--body);font-size:14px;background:#1d1f18;color:var(--ink);border:1px solid var(--line);border-radius:3px;padding:6px}
.rigst input[type=range]{width:100%;accent-color:var(--sand)}
.rigst pre{margin:0;font-family:var(--mono);font-size:11.5px;line-height:1.5;background:rgba(0,0,0,.25);padding:10px;border-radius:3px;overflow-x:auto}
.rigst .fps{position:absolute;right:max(16px,env(safe-area-inset-right,0px));top:calc(16px + env(safe-area-inset-top,0px));background:var(--panel);border:1px solid var(--line);
  border-radius:4px;padding:8px 12px;font-family:var(--mono);font-size:12px;line-height:1.5;font-variant-numeric:tabular-nums;min-width:150px}
.rigst .fps b{font-family:var(--display);font-size:24px;letter-spacing:.04em}
.rigst .fps .g{color:var(--ok)}.rigst .fps .y{color:var(--accent)}.rigst .fps .r{color:var(--hurt)}
.rigst .fps canvas{display:block;width:100%;height:28px;margin-top:4px}
.rigst .build{position:absolute;left:50%;top:45%;transform:translate(-50%,-50%);display:grid;gap:8px;width:min(300px,calc(100vw - 32px));
  background:var(--panel);border:1px solid var(--line);border-radius:4px;padding:14px 16px}
.rigst .build .bar{height:4px;background:rgba(255,255,255,.12);border-radius:2px;overflow:hidden}
.rigst .build .bar i{display:block;height:100%;width:0;background:var(--sand)}
.rigst .build .l{display:flex;justify-content:space-between}
.rigst .toast{position:absolute;left:50%;bottom:calc(20px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);background:var(--panel);border:1px solid var(--line);
  border-radius:4px;padding:8px 14px;font-family:var(--display);letter-spacing:.06em;text-transform:uppercase;font-size:14px;opacity:0;transition:opacity .25s;pointer-events:none}
@media (max-width:640px){.rigst .panel{top:auto;bottom:calc(16px + env(safe-area-inset-bottom,0px));max-height:48%}.rigst .fps{min-width:0}}
/* the force indicator (impacts: sim/impact.js) */
.rigst .forcebox{position:absolute;right:max(16px,env(safe-area-inset-right,0px));bottom:calc(16px + env(safe-area-inset-bottom,0px));width:min(300px,calc(100vw - 32px));
  background:var(--panel);border:1px solid var(--line);border-radius:4px;padding:10px 12px;display:grid;gap:7px;font-size:13px}
.rigst .forcebox .fbar{height:8px;background:rgba(255,255,255,.12);border-radius:4px;overflow:hidden}
.rigst .forcebox .fbar i{display:block;height:100%;width:0;background:var(--ok);transition:width .15s,background .15s}
.rigst .forcebox .fread{font-family:var(--mono);font-size:11.5px;line-height:1.5;color:var(--ink);white-space:pre-wrap}
.rigst .forcebox .fbig{font-family:var(--display);font-size:22px;letter-spacing:.04em;font-variant-numeric:tabular-nums}
.rigst .forcebox label.sl{grid-template-columns:70px 1fr 44px}
@media (max-width:640px){.rigst .forcebox{top:calc(16px + env(safe-area-inset-top,0px));bottom:auto;width:min(230px,calc(100vw - 32px))}}
/* in the editor (opts.layout 'editor'): Edit world's look. The list is the editor's outliner and the
   properties its #props (src/style.css: .ed-outliner, .ed-props), a lil-gui panel; the widgets in it
   take lil-gui's own variables (--widget-color, --font-size, --widget-height, ...) */
.rigst.ed{--panel:rgba(18,18,22,.78);--ink:#eceae6;--muted:#a9a6a0;--accent:#ff9a4a;--sand:#ff9a4a;--line:rgba(255,255,255,.15);
  --display:system-ui,-apple-system,'Segoe UI',sans-serif;--body:system-ui,-apple-system,'Segoe UI',sans-serif;font:13px/1.4 var(--body);background:#111}
.rigst.ed .panel{position:static;width:auto;max-height:none;overflow:visible;background:none;border:0;border-radius:0;padding:0 0 var(--padding);backdrop-filter:none;
  gap:var(--spacing);font-family:var(--font-family);font-size:var(--font-size);line-height:1.4;color:var(--text-color)}
.rigst.ed .panel>h1,.rigst.ed .panel>.obj,.rigst.ed .panel>.back{display:none}
.rigst.ed .ed-props:has(.panel.under){visibility:hidden}
.rigst.ed .panel.under{visibility:visible}
/* (FEAT-170: the workbench docked in the properties for every kind: a person's panes' controls are in its sections) */
.rigst.ed.wbDocked .panel>section[data-pane]{display:none!important}
.rigst.ed .panel section{gap:var(--spacing);padding:0 var(--padding)}
.rigst.ed :is(.panel,.rigWbPanel) .sel{padding:var(--padding) var(--padding) 0}
.rigst.ed :is(.panel,.rigWbPanel) .lab{font-family:var(--font-family);font-size:var(--font-size);letter-spacing:0;text-transform:none;font-weight:600;color:var(--title-text-color);
  background:var(--title-background-color);margin:var(--spacing) calc(-1 * var(--padding)) 0;padding:0 var(--padding);line-height:var(--title-height)}
.rigst.ed :is(.panel,.rigWbPanel) .selrow{font-family:var(--font-family);letter-spacing:0;text-transform:none}
.rigst.ed :is(.panel,.rigWbPanel) .selrow b{font-size:12px;color:var(--accent)}
.rigst.ed :is(.panel,.rigWbPanel) .selrow span{font-size:var(--font-size)}
.rigst.ed :is(.panel,.rigWbPanel) button{font-family:var(--font-family);font-size:var(--font-size);font-weight:400;letter-spacing:0;text-transform:none;background:var(--widget-color);
  color:var(--text-color);border:0;border-radius:var(--widget-border-radius);min-height:var(--widget-height);padding:2px 8px}
.rigst.ed :is(.panel,.rigWbPanel) button:hover{background:var(--hover-color)}
.rigst.ed :is(.panel,.rigWbPanel) button[aria-pressed="true"],.rigst.ed :is(.panel,.rigWbPanel) button.on{background:rgba(255,154,74,.25);color:var(--text-color);box-shadow:inset 0 0 0 1px var(--accent)}
.rigst.ed :is(.panel,.rigWbPanel) button.big{background:var(--accent);color:#1a1208;font-weight:600;padding:5px 8px}
.rigst.ed :is(.panel,.rigWbPanel) button:disabled{opacity:.4}
.rigst.ed :is(.panel,.rigWbPanel) label.sl{grid-template-columns:var(--name-width) 1fr auto;gap:var(--spacing);min-height:var(--widget-height);font-size:var(--font-size);color:var(--text-color)}
.rigst.ed :is(.panel,.rigWbPanel) label.sl output{font-family:var(--font-family-mono);font-size:var(--font-size);color:var(--number-color);min-width:44px}
.rigst.ed :is(.panel,.rigWbPanel) select,.rigst.ed :is(.panel,.rigWbPanel) input[type=text],.rigst.ed :is(.panel,.rigWbPanel) input[type=number]{font-family:var(--font-family);font-size:var(--input-font-size);
  background:var(--widget-color);color:var(--text-color);border:0;border-radius:var(--widget-border-radius);height:var(--widget-height);padding:0 4px}
.rigst.ed :is(.panel,.rigWbPanel) input[type=range]{accent-color:var(--number-color);height:var(--widget-height)}
.rigst.ed :is(.panel,.rigWbPanel) p.hint{font-size:var(--font-size);color:#a9a6a0}
.rigst.ed :is(.panel,.rigWbPanel) pre{font-family:var(--font-family-mono);font-size:10.5px;background:var(--widget-color)}
.rigst.ed :is(.panel,.rigWbPanel) .sumbox{font-size:var(--font-size)}
.rigst.ed :is(.panel,.rigWbPanel) .sumbox .t{font-family:var(--font-family);letter-spacing:0;text-transform:none;font-weight:600}
.rigst.ed :is(.panel,.rigWbPanel) .grid{gap:var(--spacing)}
.rigst.ed :is(.panel,.rigWbPanel) summary.lab{cursor:pointer}
/* (FEAT-170: the workbench docked in the properties: its widgets the properties' own, not full width) */
.rigst.ed .rigWbPanel.docked button{width:auto;min-width:0;flex:0 1 auto}
.rigst.ed .rigWbPanel.docked .wbTabs button{padding:2px 7px}
.rigst.ed .rigWbPanel.docked .wbTabs button.on{background:var(--accent);color:#1a1208;box-shadow:none;font-weight:600}
.rigst.ed .rigWbPanel.docked h3{font-size:13px;margin:0}
.rigst.ed .rigWbPanel.docked .wbOwnBox label.sl{width:100%}
.rigst.ed .rigWbPanel.docked .wbOwnBox button.big{width:100%}
/* the Clips folder: the clip shown edited at the frame shown (rig/clipTransport.js, rig/clipEditor.js) */
.rigst .clipEdit .ae-bones{display:grid;grid-template-columns:1fr 1fr;gap:3px}
.rigst .clipEdit .ae-bone.on{box-shadow:inset 0 0 0 1px var(--accent)}
.rigst .clipEdit .ae-bone.adj{color:#ffd27a}
.rigst .clipEdit .ae-top{padding:4px 0}
.rigst .clipEdit .ae-row{display:flex;flex-wrap:wrap;gap:3px;align-items:center}
.rigst .clipEdit .ae-row button{width:auto;flex:1 1 auto;padding:3px 6px}
.rigst .flowEdit .ae-sl{display:grid;grid-template-columns:1fr 1fr auto;gap:4px;align-items:center}
/* (WP-RIGLAYOUT: the ✏️ Clip pane: his voice beside his emotions only when he has one; the sub navigation's panes' summaries) */
.rigst .voiceEdit:not(:has(.agVoice)){display:none}
.rigst .rigSubPane .rspBody>details.clipEdit{border:0;padding:0}
/* the transport bar: in the middle, between the list and the properties */
.rigst.ed .transport.transport{left:276px;right:328px;transform:none;width:auto;max-width:620px;min-width:0;margin:0 auto}
@media (max-width:900px){.rigst.ed .transport.transport{left:8px;right:8px}}
/* the FPS and force read-outs: in the middle, clear of the list and the properties */
.rigst.ed .fps{left:var(--dockL,256px);right:auto;top:8px;font-size:11px;min-width:0;padding:4px 8px;border:0;border-radius:6px;background:var(--panel)}
.rigst.ed .fps b{font-family:var(--body);font-size:16px}
.rigst.ed .fps canvas{display:none}
/* (the bottom middle is kept free: a clip's transport bar goes there) */
.rigst.ed .forcebox{left:auto;right:316px;bottom:52px;width:260px;border:0;border-radius:8px;font-size:12px}
.rigst.ed .forcebox .fread{font-family:var(--body);font-size:12px;color:var(--muted)}
.rigst.ed .forcebox .lab{text-transform:none;letter-spacing:0;font-family:var(--body)}
.rigst.ed .forcebox label.sl{font-size:12px}
.rigst.ed .ed-outliner{overflow-y:auto}
.rigst.ed .ed-outliner button{text-transform:none;letter-spacing:0;font-weight:400}
.rigst.ed .ed-outliner .tools button.add{font-weight:600}
.rigst.ed .forcebox .fbig{font-family:var(--body);font-size:16px}
.rigst.ed .forcebox .selrow{font-family:var(--body);text-transform:none;letter-spacing:0}
.rigst.ed .forcebox .selrow b.lab{font-size:12px;color:var(--accent)}
.rigst.ed .forcebox button{font-family:var(--body);text-transform:none;letter-spacing:0;font-size:12px;border-color:var(--line);padding:3px 8px}
.rigst.ed .forcebox button[aria-pressed="true"]{background:rgba(255,154,74,.25);color:var(--ink);border-color:var(--accent)}
.rigst.ed .toast,.rigst.ed .build .lab{font-family:var(--body);text-transform:none;letter-spacing:0}
.rigst.ed .toast{bottom:52px}
@media (max-width:700px){.rigst.ed .fps{display:none}.rigst.ed .forcebox{left:8px;bottom:auto;top:calc(32vh + 16px)}}
/* the layout rule (docs/engine/editor-and-tools.md "The editor's layout"): one left dock (the outliner, or
   the section's overlay in its place), one right dock (the properties: the section's panel), the
   stage's own tools in one strip along the bottom between them, read-outs in the bar; nothing over
   another panel */
.rigst.ed{${DOCK_CSS};--ov-dock-w:${OVERLAY_WIDTH_CSS}}
.rigst.ed.dockLOff{${DOCK_CSS_FOLD}}
.rigst.ed.dockROff{${DOCK_CSS_FOLD_R}}
.rigst.ed.sculpting{--dockR:8px!important}
.rigst.ed.sculpting .ed-props{display:none!important}
.rigst.ed:has(> .ov-back.in:not([hidden])){${DOCK_CSS_OVERLAY}!important}
.rigst.ed:has(> .ov-back.in:not([hidden])) .ed-outliner{display:none!important}
.rigst.ed .rig-strip{position:absolute;left:var(--dockL);right:var(--dockR);bottom:var(--dockB,8px);display:flex;flex-wrap:wrap-reverse;align-items:flex-end;justify-content:center;gap:8px;pointer-events:none;z-index:12;min-width:0}
.rigst.ed .rig-strip > *{pointer-events:auto}
/* (WP-RIGCLOSEUP: an animal's or a creature's close-up: the strip's transport and Force box (the hidden soldier's "Force · idle") not over its face; Whole brings them back) */
.rigst.ed.standin.closeUpOn .rig-strip{display:none}
.rigst .rigWbLeft .wbOwnBox [data-id="openAnims"]{display:none!important}
.rigst.ed .rig-strip .transport.transport{position:relative;padding-right:48px;left:auto;right:auto;bottom:auto;transform:none;margin:0;flex:1 1 380px;max-width:640px;min-width:0}
.rigst.ed .rig-strip .forcebox{position:relative;padding-right:48px;left:auto;right:auto;bottom:auto;top:auto;flex:0 1 250px;width:auto;min-width:200px}
.rigst.ed:not([data-section="anim"]):not([data-section="dragon"]):not([data-section="phoenix"]):not([data-section="heli"]):not([data-section="vehicle"]):not([data-section="parts"]) .rig-strip{display:none}
.rigst.standin [data-pane="anim"] > :not([data-id="standInAnims"]):not([data-id="openAnims"]),.rigst:not(.standin) [data-id="standInAnims"],.rigst:not(.standin) [data-id="standInSkills"],.rigst.standin .rig-strip .transport:not(.siTr),.rigst:not(.standin) .siTr,.rigst.standin [data-pane="hit"] > :not([data-id="standInZones"]),.rigst:not(.standin) [data-id="standInZones"]{display:none!important}
.siRow{display:flex;gap:6px;align-items:center;margin:4px 0 8px}.siRow b{flex:1;font-weight:600}.siSkills{display:grid;grid-template-columns:auto 1fr;gap:2px 10px;font-size:12px;margin:6px 0}.siSkills span:nth-child(odd){opacity:.7}
.prPart{margin:4px 0 8px}.prLim{display:flex;gap:4px;align-items:center;flex-wrap:wrap;font-size:11px}.prLim input{width:56px}.prClips button{font-size:11px}.prKeys{font-size:11px;opacity:.85;margin:4px 0}
.soundtrack{font-size:12px}.stHead{font-weight:600;margin:2px 0 4px}.stStrip{position:relative;height:30px;background:#1d2229;border:1px solid #39424e;border-radius:4px;margin:4px 0;overflow:hidden}.stNow{position:absolute;top:0;bottom:0;width:2px;background:#ffcc55}.stMark{position:absolute;top:3px;height:12px;min-width:12px;padding:0 2px;font-size:10px;line-height:12px;background:#4b7fd0;color:#fff;border-radius:3px;cursor:pointer}.stMark.music{top:16px;background:#8a5fc8}.stMark.on{outline:2px solid #ffcc55}.stRow{display:flex;flex-wrap:wrap;gap:3px;align-items:center;padding:3px;border-bottom:1px solid #2b323b}.stRow.on{background:#2a3340}.stRow select{max-width:150px}.stNum{width:54px}.stVol{width:64px}.stTrack{width:90px}.stAdd{display:flex;flex-wrap:wrap;gap:4px;margin-top:6px}.stAdd select{max-width:170px}.stBreak{flex-basis:100%;height:0}
.soundtrack input,.soundtrack select,.soundtrack button{width:auto!important;min-width:0;flex:0 0 auto}.soundtrack .stNum{width:54px!important}.soundtrack .stVol{width:64px!important}.soundtrack .stTrack{width:90px!important}.soundtrack select{max-width:150px!important}.prClips button{white-space:normal;height:auto!important;min-height:22px;line-height:1.2}
.rigst.ed .toast{bottom:auto;top:12px;left:calc((var(--dockL) + 100% - var(--dockR)) / 2)}
.rigst.ed .build{left:calc((var(--dockL) + 100% - var(--dockR)) / 2)}
#modebar .rig-fps{position:static;display:flex;gap:6px;align-items:baseline;padding:0 8px;font:11px/1.2 ui-monospace,monospace;color:#a9a6a0;white-space:nowrap;background:none;border:0;min-width:0}
#modebar .rig-fps b{font:600 13px system-ui,sans-serif;color:#eceae6}
#modebar .rig-fps b.g{color:#8fb36a}#modebar .rig-fps b.y{color:#d9a441}#modebar .rig-fps b.r{color:#d4553b}
#modebar .rig-fps canvas,#modebar .rig-fps [data-id="fpsT"]{display:none}
body[data-mode="rig"] #editHint{display:none}
.rigst .agKit{margin-top:8px;border-top:1px solid rgba(255,255,255,.08);padding-top:6px}
.rigst .agKitGroup{margin:2px 0;padding:2px 0}
.rigst .agKitGroup>summary{cursor:pointer;list-style:revert}
.rigst .agKitGrid{display:grid;grid-template-columns:1fr 1fr;gap:0 8px}
.rigst .agKitGrid .sl.ag{grid-template-columns:1fr auto}
.rigst .agKitRow{display:flex;gap:6px;align-items:center}
.rigst .agKitRow .sl.ag{flex:1}
.rigst .agKitTattoo{display:flex;flex-wrap:wrap;gap:4px;align-items:center;padding:4px;margin:3px 0;border-radius:4px;background:rgba(255,255,255,.04)}
.rigst .agKitTattoo .sl.ag{flex:1 1 45%}
.rigst .agStatus{font-size:12px;padding:4px 6px;border-radius:4px;background:rgba(143,179,106,.15);color:#cfe3b8}
.rigst .agStatus.saving{background:rgba(217,164,65,.18);color:#ffd27a}
.rigst .agStatus.failed,.rigst .agStatus.none{background:rgba(212,85,59,.15);color:#f2b8a8}
.rigst textarea{width:100%;background:var(--widget-color,#1d1f18);color:var(--text-color,#eee);border:0;border-radius:3px;font:inherit;resize:vertical}
`;

const HTML = `
<div class="stage" data-id="stage"></div>
<div class="build" data-id="build" role="status" aria-live="polite">
  <div class="l lab"><span>His body</span><span data-id="pb-body">0%</span></div><div class="bar"><i data-id="bb-body"></i></div>
  <div class="l lab"><span>Legs</span><span data-id="pb-legs">0%</span></div><div class="bar"><i data-id="bb-legs"></i></div>
  <div class="l lab"><span>Head</span><span data-id="pb-head">0%</span></div><div class="bar"><i data-id="bb-head"></i></div>
  <div class="l lab"><span>Hands</span><span data-id="pb-hands">0%</span></div><div class="bar"><i data-id="bb-hands"></i></div>
</div>
<div class="fps" data-id="fps" aria-label="Performance"><b data-id="fpsN" class="g">--</b> fps<div data-id="fpsD">-- ms</div><div data-id="fpsT">--</div><canvas data-id="fpsG" width="150" height="28"></canvas></div>
<div class="toast" data-id="toast" role="status" aria-live="polite"></div>

<div class="forcebox" data-id="forceBox" aria-label="Force indicator" aria-live="polite">
  <div class="selrow"><b class="lab" data-id="fAct">Force</b><span class="fbig" data-id="fN">– N</span></div>
  <div class="fbar"><i data-id="fBar"></i></div>
  <div class="fread" data-id="fRead">Play an act with a contact (a landing, a kick, a stamp, a crash).</div>
  <label class="sl"><span>Force ×</span><input type="range" data-id="fAx" min="0" max="4" step="0.05" value="1" aria-label="Force multiplier of this act"><output data-id="fAxO">×1.00</output></label>
  <label class="sl"><span>Object ×</span><input type="range" data-id="fOx" min="0" max="4" step="0.05" value="1" aria-label="Force multiplier of this object"><output data-id="fOxO">×1.00</output></label>
  <div class="row"><button data-id="tgFSound" type="button" aria-pressed="false">Sound</button><button data-id="tgFShow" type="button" aria-pressed="true">Arrow</button></div>
</div>

<aside class="panel" data-id="panel" aria-label="Character controls">
  <button type="button" class="back" data-id="back" hidden>← Back to the world</button>
  <div class="lab" data-id="stats">Skinned sculpt · 21 bones</div>
  <h1>Rig</h1>
  <label class="obj"><span class="lab">Object</span><select data-id="objSel" aria-label="Object to rig"></select></label>
  <label class="obj" title="The stage's light: the game's sun and sky (as in the game), or a photographer's studio (a warm key, a soft fill, a rim, a neutral grey shade) for looking at a face"><span class="lab">Light</span><select data-id="lightSel" aria-label="The stage's light"><option value="sky">Game sky</option><option value="studio">Studio</option></select></label>
  <div class="sel" data-id="selBox">
    <div class="selrow"><b data-id="selName">Soldier 1</b><span data-id="selState">idle · 100 HP</span></div>
    <div class="hp"><i data-id="selHp"></i></div>
  </div>
  <div class="sel" data-id="squadBox" hidden>
    <label class="sl"><span>Member</span><select data-id="memberSel" style="grid-column:2/4"></select></label>
    <div class="row"><button data-id="tgFlameTr" type="button" aria-pressed="false">Flame trooper (R2)</button><button data-id="tgUav" type="button" aria-pressed="false">Drone operator</button></div>
  </div>
  <div class="tabs" role="tablist" data-id="tabs">
    <button type="button" role="tab" data-tab="agent" title="The agent picked in 🦴 Rig ▾: its name, kind, notes; autosaved to the library; the squad designer">Agent</button>
    <button type="button" role="tab" data-tab="looks" title="Clothing (his garments, period garments), hair and beard, skin and age, tattoos: shown on him as they are set">Looks</button>
    <button type="button" role="tab" data-tab="body" title="His skeleton's proportions (his height), the x-ray and echo of his anatomy, 🗿 Sculpt…">Body</button>
    <button type="button" role="tab" data-tab="skills" title="His skill tree and what he is deployed as">Skills</button>
    <button type="button" role="tab" data-tab="gear" title="What he carries (the loadout and its weight), the weapon in hand, armour, lights, senses, recoil; the gear that comes off">Gear &amp; loadout</button>
    <button type="button" role="tab" data-tab="anim" class="on" title="His clips (the animations), the obstacle of a parkour act">Clips</button>
    <button type="button" role="tab" data-tab="hit" title="The hit zones: shown, resized, their damage multipliers (the simulation's own table)">Hit zones</button>
    <!-- (the other objects' one section each: shown in the editor's top bar, editor/topBar.js) -->
    <button type="button" role="tab" data-tab="dragon" hidden title="The dragon's acts, wing damage and hit zones">Acts &amp; hit zones</button>
    <button type="button" role="tab" data-tab="phoenix" hidden title="The phoenix's acts, flame wings and hit zones">Acts &amp; hit zones</button>
    <button type="button" role="tab" data-tab="heli" hidden title="The helicopter's flight, crew, door guns and hit parts">Flight, crew &amp; hit parts</button>
    <button type="button" role="tab" data-tab="vehicle" hidden title="The vehicle's acts and hit parts">Acts &amp; hit parts</button>
    <button type="button" role="tab" data-tab="parts" hidden title="The moving parts (doors, hatches, ramps), their clips (open, close, getting in and out) and their soundtrack">Parts, clips &amp; sound</button>
  </div>
  <section data-pane="agent" hidden><div data-id="agentPanel"></div></section>
  <section data-pane="looks" hidden><div data-id="looksPanel"></div></section>
  <section data-pane="body" hidden><div data-id="bodyPanel"></div></section>

  <section data-pane="anim">
    <div data-id="standInAnims"></div>
    <div class="sumbox" data-id="animSum" aria-live="polite"></div>
    <button type="button" class="big" data-id="openAnims" title="Every clip, in groups as the skill tree is, beside the figure: a card plays it on him; one his skills or gear rule out is greyed, with why">🎬 Open clips</button>
    <label class="sl"><span>Obstacle</span><input type="range" data-id="pkH" min="0.45" max="3.3" step="0.05" value="0.9"><output data-id="pkHo">0.90 m</output></label>
    <div class="row">
      <button data-id="tgAll" type="button" aria-pressed="false">Apply to all</button>
      <button data-id="tgFire" type="button" aria-pressed="false">Damage on click</button>
      <button data-id="tgPull" type="button" aria-pressed="false" title="His clothes simulated close up: drag a garment with the mouse to see how it gives and falls back (his clothes by patterns: Looks › 👕 Garments by pattern…)">✋ Pull the cloth</button>
      <button data-id="tgSkinPull" type="button" aria-pressed="false" title="His head’s skin as cloth (FEAT-377): drag on his face to pull the skin, let go and it springs back by its stiffness (his body’s); shift-drag always does. Needs his realistic head close up">🤏 Pull the skin</button>
    </div>
    <details class="clipEdit" data-id="clipEdit" open><summary class="lab">✏️ Edit the clip (at the frame shown)</summary><div data-id="clipEditBody"></div></details>
    <p class="hint">Click a soldier to select him. Grenade and flash-bang throws land 9 m in front of him; Radio keys the chest radio. Moving clips (walk, run, aim-walk, crawl, swim) send him round a small loop. Once-only clips (reload, jump, signals, hit) return to the previous state. Object › Squad puts a fire team in formation (Apply to all on: they play together; pick a member to work on him alone). Cover and hostiles are in the world.</p>
    <details><summary class="lab">Code API</summary>
<pre>const rig = mountRig(el, { onExit });
rig.show();
rig.select({ kind:'human', loadout:'torch' });
const s = rig.humans[0];
s.play('reload');      // any clip
s.damage(25, 'head');  // zone multiplier
s.detach('helmet');    // a physics body
s.fig.parts.rifle / .helmet / .pack / .mag</pre></details>
  </section>

  <section data-pane="hit" hidden>
    <div class="row"><button data-id="tgFire2" type="button" aria-pressed="false">Damage on click</button></div>
    <label class="sl"><span>Zone</span><select data-id="zoneSel" style="grid-column:2/4"></select></label>
    <label class="sl"><span>Radius</span><input type="range" data-id="zR" min="0.03" max="0.35" step="0.005"><output data-id="zRo"></output></label>
    <label class="sl"><span>Length</span><input type="range" data-id="zL" min="0.5" max="1.8" step="0.01"><output data-id="zLo"></output></label>
    <label class="sl"><span>Damage ×</span><input type="range" data-id="zM" min="0.1" max="5" step="0.1"><output data-id="zMo"></output></label>
    <div data-id="standInZones"></div>
    <p class="hint" data-id="lastHit">Changes apply to every soldier, in the world too (the simulation uses this table). Clicks register on these cylinders: a headshot (×4) kills in one hit.</p>
  </section>

  <section data-pane="skills" hidden>
    <div data-id="kindSkills"></div>
    <div data-id="standInSkills"></div>
    <label class="sl" data-human><span>Deployed as</span><select data-id="archSel" style="grid-column:2/4" aria-label="Deployed as"></select></label>
    <div class="sumbox" data-id="skillSum" aria-live="polite"></div>
    <button type="button" class="big" data-id="openTree" title="The full-size tree beside the figure: click a discipline to open it, a skill to learn or forget it (he shows its act)">🌳 Open skill tree</button>
    <p class="hint" data-id="skillHint">The selected human's skill tree (ai/skills.js), opened full size beside him. What he has not learnt is greyed out in the animations, and the AI does not do it. A soldier with no tree of his own can do everything.</p>
    <button type="button" data-id="skillReset">Reset to the preset for his archetype and experience</button>
  </section>

  <section data-pane="gear" hidden>
    <div data-id="gearPanel"></div>
    <div class="lab">Selected soldier's separate objects</div>
    <div class="grid">
      <button type="button" data-id="dropWpn" title="Whatever is in his hands (rifle, shotgun, pistol, machine gun, carbine, knife, the flame gun's wand): he is bare-handed after">Drop weapon</button>
      <button type="button" data-det="helmet">Knock helmet</button>
      <button type="button" data-id="dropPack" title="Unbuckled, one shoulder strap, then the other, lowered to the ground in front of him (a flame trooper's tanks with it)">Pack off</button>
    </div>
    <div class="row"><button data-id="reequip" type="button" title="He goes to what he dropped, bends down and picks it up">Pick up</button><button data-id="rollPick" type="button" title="A forward roll over it, taking it up on the way">Roll pick-up</button><button data-id="tgDrop" type="button" aria-pressed="true">Drop weapon on death</button></div>
    <label class="sl"><span>Experience</span><select data-id="skillSel" style="grid-column:2/4" aria-label="Experience"><option value="recruit">Recruit</option><option value="regular" selected>Regular</option><option value="veteran">Veteran</option><option value="elite">Elite</option></select></label>
    <p class="hint" data-id="skillInfo"></p>
    <label class="sl"><span>Primary</span><select data-id="primarySel" style="grid-column:2/4" aria-label="Primary weapon"></select></label>
    <p class="hint" data-id="handlingInfo"></p>
    <div class="lab">Loadout (what he carries: its weight sets his pace)</div>
    <label class="sl"><span>Role</span><select data-id="loRole" style="grid-column:2/4" aria-label="Role: its default loadout"></select></label>
    <div data-id="loFields" style="display:grid;gap:6px"></div>
    <label class="sl"><span>Fitness</span><input type="range" data-id="loFit" min="0" max="1" step="0.05" value="0.5"><output data-id="loFitO">0.50</output></label>
    <p class="hint" data-id="loInfo"></p>
    <details><summary class="lab">Items and their weight</summary><p class="hint" data-id="loItems"></p></details>
    <details data-id="attachBox" open></details>
    <div class="lab">Weapon in hand</div>
    <div class="grid" data-id="weapons"></div>
    <details data-id="objProps"><summary class="lab">Props from 📦 Objects</summary><div data-id="objPropList"></div></details>
    <div class="row"><button data-id="tgArmour" type="button" aria-pressed="true">Armour</button></div>
    <div class="lab">Lights (ai/flashlight.js): on the weapon, or the hand torch from the belt</div>
    <div class="row"><button data-id="tgWLight" type="button" aria-pressed="false" title="A light on the weapon in his hands (an attachment: rifle, carbine and shotgun by default)">Light on this weapon</button><button data-id="tgLight" type="button" aria-pressed="false">Light on</button></div>
    <label class="sl"><span>Torch grip</span><select data-id="torchGrip" style="grid-column:2/4" aria-label="Torch grip with a pistol"><option value="harries">Harries (wrists back to back under the pistol)</option><option value="fbi">FBI (out to the side, high)</option></select></label>
    <p class="hint" data-id="lightInfo"></p>
    <div class="lab">Senses (ai/perception.js; experience scales them)</div>
    <label class="sl"><span>Sight</span><input type="range" data-id="sightS" min="10" max="1000" step="5" value="400"><output data-id="sightO">400 m</output></label>
    <label class="sl"><span>Field of view</span><input type="range" data-id="fovS" min="60" max="360" step="5" value="360"><output data-id="fovO">360°</output></label>
    <label class="sl"><span>Hearing ×</span><input type="range" data-id="hearS" min="0" max="3" step="0.05" value="1"><output data-id="hearO">×1.00</output></label>
    <p class="hint" data-id="senseInfo"></p>
    <label class="sl"><span>Reload ×</span><input type="range" data-id="reloadS" min="0.7" max="1.5" step="0.05" value="1"><output data-id="reloadO">×1.00</output></label>
    <label class="sl"><span>Look</span><input type="range" data-id="lookS" min="-1.1" max="1.1" step="0.05" value="0"><output data-id="lookO">0°</output></label>
    <div class="lab">Weapon recoil (ai/recoil.js: from the cartridge and the weapon's mass)</div>
    <label class="sl"><span>Recoil ×</span><input type="range" data-id="recoilS" min="0" max="3" step="0.05" value="1"><output data-id="recoilO">×1.00</output></label>
    <label class="sl"><span>Fire mode</span><select data-id="fireMode" style="grid-column:2/4"><option value="single">Single</option><option value="burst" selected>Burst (3)</option><option value="auto">Auto</option></select></label>
    <p class="hint" data-id="recoilInfo"></p>
    <p class="hint">Switching puts the weapon in his hands away (the rifle onto his back, the carbine over the shoulder, the knife into its sheath on the right thigh), then draws the other. Without armour he fights in his shirt. Look bends the head and upper body, the rifle with them, over any clip.</p>
    <p class="hint">The person, rifle (with magazine), helmet and backpack are separate, closed objects on their own bones (without the helmet you see his hair). Drop the rifle and he draws the compact carbine from his back. The flame trooper fires only standing. Detached, each becomes a rigid body with gravity, bounce and friction that collides with the ground.</p>
  </section>

  <section data-pane="dragon" hidden>
    <div class="sel">
      <div class="selrow"><b>Dragon</b><span data-id="dState">rest · 600 HP</span></div>
      <div class="hp"><i data-id="dHp"></i></div>
    </div>
    <div class="grid" data-id="dAnims"></div>
    <label class="sl"><span>Speed</span><input type="range" data-id="dSpeed" min="0" max="2" step="0.05" value="1"><output data-id="dSpeedO"></output></label>
    <div class="row"><button data-id="tgDZones" type="button" aria-pressed="false">Show hit areas</button><button data-id="tgDFire" type="button" aria-pressed="false">Damage on click</button><button data-id="tgDFollow" type="button" aria-pressed="false">Follow</button></div>
    <label class="sl"><span>Weapon</span><select data-id="dWeapon" style="grid-column:2/4"><option value="arrow">Arrow (30)</option><option value="bullet">Bullet (22)</option><option value="rocket">Rocket (350)</option></select></label>
    <label class="sl"><span>Zone</span><select data-id="dZoneSel" style="grid-column:2/4"></select></label>
    <label class="sl"><span>Radius</span><input type="range" data-id="dzR" min="0.5" max="2" step="0.05"><output data-id="dzRo"></output></label>
    <label class="sl"><span>Length</span><input type="range" data-id="dzL" min="0.5" max="1.6" step="0.02"><output data-id="dzLo"></output></label>
    <label class="sl"><span>Damage ×</span><input type="range" data-id="dzM" min="0.1" max="5" step="0.1"><output data-id="dzMo"></output></label>
    <div class="row"><button data-id="dRevive" type="button">Revive</button><button data-id="dClean" type="button">Wash the blood away</button><button data-id="dKeys" type="button" title="Its bones (the spine, the head, the wings), and its moves by keys over the trail's pose: bake one of its acts, change it with IK on its neck, tail and wings, save it (by an act's id or 'walk', 'fly'; 'wingbeat' plays on the wings by their phase)">🦴 Keys…</button></div>
    <p class="hint" data-id="dLastHit">The simulation's own dragon (ai/dragon.js moves and poses it; render/dragon.js draws it). Its hit zones follow the pose; the same zones decide where arrows, bullets and rockets land in the simulation. A wound bleeds: health drains, blood drips where it goes (a trail of drops, in flight too), sprays onto the ground behind the hit and stains its scales. Click it to see a zone; with Damage on click, to hit it there.</p>
  </section>

  <section data-pane="phoenix" hidden>
    <div class="sel">
      <div class="selrow"><b>Phoenix</b><span data-id="pState">perch · 100 HP</span></div>
      <div class="hp"><i data-id="pHp"></i></div>
    </div>
    <div class="grid" data-id="pAnims"></div>
    <label class="sl"><span>Speed</span><input type="range" data-id="pSpeed" min="0" max="2" step="0.05" value="1"><output data-id="pSpeedO"></output></label>
    <label class="sl"><span>Wing span</span><input type="range" data-id="pSpan"><output data-id="pSpanO"></output></label>
    <label class="sl"><span>Flames</span><input type="range" data-id="pHeat"><output data-id="pHeatO"></output></label>
    <label class="sl"><span>Size</span><input type="range" data-id="pSize"><output data-id="pSizeO"></output></label>
    <label class="sl"><span>Flight m/s</span><input type="range" data-id="pFly"><output data-id="pFlyO"></output></label>
    <div class="row"><button data-id="tgPZones" type="button" aria-pressed="false">Show hit areas</button><button data-id="tgPFire" type="button" aria-pressed="false">Damage on click</button><button data-id="tgPFollow" type="button" aria-pressed="false">Follow</button><button data-id="tgPDark" type="button" aria-pressed="true">Dusk</button></div>
    <label class="sl"><span>Weapon</span><select data-id="pWeapon" style="grid-column:2/4"></select></label>
    <label class="sl"><span>Zone</span><select data-id="pZoneSel" style="grid-column:2/4"></select></label>
    <label class="sl"><span>Radius</span><input type="range" data-id="pzR" min="0.03" max="0.5" step="0.01"><output data-id="pzRo"></output></label>
    <label class="sl"><span>Damage ×</span><input type="range" data-id="pzM" min="0.1" max="5" step="0.1"><output data-id="pzMo"></output></label>
    <div class="row"><button data-id="pRevive" type="button">Revive</button><button data-id="pKeys" type="button" title="Its bones (the body, the head, the tail, each wing's arm, forearm and hand and a bone a feather), and its moves by keys over its pose: bake one of its acts, change it with IK on its wings, save it (by an act's id; 'wingbeat' plays on its wings by the beat's phase)">🦴 Keys…</button></div>
    <p class="hint" data-id="pLastHit">The simulation's own phoenix (ai/phoenix.js flies it; render/phoenix.js draws it), on a stone perch like the one in its cell in the catacombs. It watches you (the camera) from its perch. Its hit zones follow the pose (the wings only when spread); the same zones decide what the guards' bullets do to it. Fire does not hurt it. Killed, it bursts into flame, lies as glowing ash and is born again from it. Click it to see a zone; with Damage on click, to hit it there.</p>
  </section>

  <section data-pane="heli" hidden>
    <div class="sel">
      <div class="selrow"><b>Helicopter</b><span data-id="hState">hover</span></div>
      <div class="hp"><i data-id="hHp"></i></div>
    </div>
    <div class="grid" data-id="hActs"></div>
    <label class="sl"><span>Speed</span><input type="range" data-id="hSpeed" min="0" max="2" step="0.05" value="1"><output data-id="hSpeedO"></output></label>
    <label class="sl"><span>Soldiers</span><input type="range" data-id="hSoldiers" min="0" max="8" step="1"><output data-id="hSoldiersO"></output></label>
    <label class="sl"><span>Door guns</span><select data-id="hDoorGuns" style="grid-column:2/4"><option value="both">Both doors</option><option value="left">Left</option><option value="right">Right</option><option value="none">None</option></select></label>
    <div class="row"><button data-id="tgHZones" type="button" aria-pressed="false">Show hit areas</button><button data-id="tgHFire" type="button" aria-pressed="false">Damage on click</button><button data-id="tgHFollow" type="button" aria-pressed="false">Follow</button><button data-id="hRepair" type="button">Again (repaired)</button></div>
    <label class="sl"><span>Weapon</span><select data-id="hWeapon" style="grid-column:2/4"><option value="bullet">Bullet (25)</option><option value="shell">Cannon shell (120)</option><option value="rocket">Rocket (350)</option></select></label>
    <label class="sl"><span>Part</span><select data-id="hZoneSel" style="grid-column:2/4"></select></label>
    <label class="sl"><span>Size ×</span><input type="range" data-id="hzS" min="0.5" max="2" step="0.05"><output data-id="hzSo"></output></label>
    <label class="sl"><span>Damage ×</span><input type="range" data-id="hzM" min="0.1" max="5" step="0.1"><output data-id="hzMo"></output></label>
    <p class="hint" data-id="hZoneInfo"></p>
    <div class="lab">Crew</div>
    <pre data-id="hCrew"></pre>
    <div class="lab">Radio, hits, impacts</div>
    <pre data-id="hLog"></pre>
    <p class="hint" data-id="hLastHit">The simulation's own helicopter (ai/helicopter.js flies it; render/heliMesh.js draws it): pilot and co-pilot, door gunners and troops in the back (the simulation's soldiers), the cables (ai/rope.js). Its hit parts are sim/vehicleZones.js VEHICLE_ZONES.helicopter, the same the simulation's rounds, rockets and blasts use: what goes decides how it comes down (tail rotor: it spins; main rotor: it drops; engine: it autorotates; fuel: it burns). Click it to see a part; with Damage on click, to hit it there.</p>
  </section>

  <section data-pane="vehicle" hidden>
    <div class="sel">
      <div class="selrow"><b data-id="vName">Car</b><span data-id="vState">idle · 100%</span></div>
      <div class="hp"><i data-id="vHp"></i></div>
    </div>
    <div class="grid" data-id="vActs"></div>
    <div class="row"><button data-id="vParts" type="button" title="Its doors, bonnet, boot, hatches and steps on their pivots, and the clips of getting in and out (with their sounds)">🚪 Parts &amp; boarding…</button></div>
    <div class="sel" data-id="vFlight" hidden>
      <label class="sl"><span>Jet</span><select data-id="vMember" style="grid-column:2/4"></select></label>
      <label class="sl"><span>Jets</span><input type="range" data-id="vCount" min="2" max="8" step="1"><output data-id="vCountO"></output></label>
      <label class="sl"><span>Spacing</span><input type="range" data-id="vSpacing" min="10" max="40" step="1"><output data-id="vSpacingO"></output></label>
      <div class="row"><button data-id="tgVAuto" type="button" aria-pressed="false">Leader AI (orders by himself)</button></div>
      <div class="lab">Radio</div>
      <pre data-id="vRadio"></pre>
    </div>
    <label class="sl"><span>Speed</span><input type="range" data-id="vSpeed" min="0" max="2" step="0.05" value="1"><output data-id="vSpeedO"></output></label>
    <div class="lab">Hit parts</div>
    <div class="row"><button data-id="tgVZones" type="button" aria-pressed="false">Show hit areas</button><button data-id="tgVFire" type="button" aria-pressed="false">Damage on click</button><button data-id="vRepair" type="button">Repair</button></div>
    <label class="sl"><span>Weapon</span><select data-id="vWeapon" style="grid-column:2/4"><option value="bullet">Bullet (25)</option><option value="shell">Cannon shell (120)</option><option value="rocket">Rocket (350)</option></select></label>
    <label class="sl"><span>Part</span><select data-id="vZoneSel" style="grid-column:2/4"></select></label>
    <label class="sl"><span>Size ×</span><input type="range" data-id="vzS" min="0.5" max="2" step="0.05"><output data-id="vzSo"></output></label>
    <label class="sl"><span>Length ×</span><input type="range" data-id="vzL" min="0.5" max="2" step="0.05"><output data-id="vzLo"></output></label>
    <label class="sl"><span>Damage ×</span><input type="range" data-id="vzM" min="0.1" max="5" step="0.1"><output data-id="vzMo"></output></label>
    <p class="hint" data-id="vZoneInfo"></p>
    <pre data-id="vParts"></pre>
    <p class="hint" data-id="vLastHit"></p>
    <p class="hint">Vehicle hit parts are moving into the 📦 Objects hierarchy. Set the model/submodel under <b>Physics &gt; Hit zones</b>; the Rig keeps preview and test views, but hit ownership and effects are saved with the object.</p>
  </section>
  <section data-pane="parts" hidden>
    <div data-id="partsPane"></div>
    <p class="hint">rig/rigParts.js: each part on its pivot, about its axis, within its limits; its clips on the transport (Space, ←, →): pause and move a part or the person to key it there. 💾 Save: the world plays it so (the AI and you getting in and out, the doors).</p>
  </section>
</aside>
<!-- (WP-RIGLAYOUT: what the sub navigation's panes and the right pane take from the sections above, kept here while not shown:
     the clip editor, the flow, the soundtrack, his voice, the cloth and skin switches, the hit read-out) -->
<div data-id="paneHold" hidden>
  <details class="clipEdit voiceEdit" data-id="voiceEdit" open><summary class="lab">🎙 His voice (beside his emotions; saved with him)</summary><div data-id="voicePanel"></div></details>
</div>
`;

const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);

/**
 * Builds the character stage inside `root` (hidden until show()).
 * @param {HTMLElement} root  an element of the page's own (the stage fills the window)
 * @param {{ params?: URLSearchParams, onExit?: () => void }} [opts]
 */
export function mountRig(root, opts = {}) {
  const qs = opts.params ?? new URLSearchParams(location.search);
  ensureStageFonts();
  // (the animations made here: in use, as kept in this browser)
  if (!Object.keys(customLibrary().clips).length) installCustom();
  root.classList.add('rigst');
  root.hidden = true;
  root.innerHTML = `<style>${CSS}</style>${HTML}`;
  const $ = (id) => root.querySelector(`[data-id="${id}"]`);
  // the 📦 Objects library's objects as props he carries (objects/rigProps.js: in a hand, on his back or belt, his grip)
  let objPropsUI = null;
  if (typeof indexedDB !== 'undefined')
    import('../objects/rigProps.js')
      .then(({ fillObjectProps }) => fillObjectProps(root.querySelector('[data-id="objPropList"]'), { open: opts.openObject, man: () => selected, onChange: () => agentUI?.touch?.(), wear: (id) => selected && chooseWornPoint(selected, id, null) }))
      .then((ui) => (objPropsUI = ui))
      .catch(() => {});
  const $$ = (sel) => root.querySelectorAll(sel);
  // (the editor's one place for messages: ui/dialogs.js; the Rig's own replace each other)
  const toast = (m, ms = 1600) => notify(m, { key: 'rig', ms: Math.max(ms, 2200) });
  if (opts.onExit) {
    $('back').hidden = false;
    $('back').onclick = () => opts.onExit();
  }
  const tabsEl = $('tabs'), statsEl = $('stats');
  // (the FPS read-out: in the editor's bar, out of the stage)
  const FPS = $('fps');
  /* ================= in the editor: laid out as Edit world (editor/editor.js) ================= */
  // its list on the left (the editor's outliner: the figures, the acts, the hit zones), its
  // properties on the right (a lil-gui panel, as Edit world's), the stage between them; its
  // object picked and its sections shown in the editor's top bar (editor/topBar.js: opts.toolbar)
  // eslint-disable-next-line no-var
  var ED = null;
  if (opts.layout === 'editor') {
    root.classList.add('ed');
    const list = document.createElement('div');
    list.className = 'ed-outliner';
    const props = document.createElement('div');
    props.className = 'ed-props';
    root.append(list, props);
    // each dock folds to a tab at its edge (its ✕, the View menu, Tab: ui/panes.js); the figure framed in the room left
    registerPane(list, { module: 'rig', id: 'outliner', label: 'Outliner', side: 'left', onChange: (h) => (root.classList.toggle('dockLOff', h), edReady && resize()) });
    registerPane(props, { module: 'rig', id: 'properties', label: 'Properties', side: 'right', onChange: (h) => (root.classList.toggle('dockROff', h), edReady && resize()) });
    const gui = new GUI({ container: props, title: 'Properties', width: 300 });
    gui.$children.append($('panel'));
    // the acts (the dragon's, the phoenix's, the helicopter's, a vehicle's): a list on the left
    // (kept in the list all the time, one shown: rig/dragon.js, phoenix.js, heli.js, vehicles.js fill and light them)
    const top = document.createElement('div');
    const actsHead = document.createElement('h4');
    actsHead.textContent = 'Acts';
    const actsBox = document.createElement('div');
    actsBox.className = 'actsBox';
    const bottom = document.createElement('div');
    // (FEAT-381: the workbench's left pane: 🎬 Animations, ⚡ Events, 🎯 Hit zones, under what is on the stage)
    const wbLeft = document.createElement('div');
    wbLeft.className = 'wbLeftHost';
    list.append(top, actsHead, actsBox, bottom, wbLeft);
    const acts = {};
    for (const [k, id] of [['dragon', 'dAnims'], ['phoenix', 'pAnims'], ['heli', 'hActs'], ['vehicle', 'vActs']]) {
      acts[k] = $(id);
      acts[k].classList.add('list', 'acts');
      acts[k].classList.remove('grid');
      acts[k].hidden = true;
      actsBox.append(acts[k]);
    }
    statsEl.className = 'info';
    // (FEAT-381: the sub navigation's Import/Export, Physics, Environment: the workbench fills it)
    const subnav = document.createElement('span');
    subnav.className = 'rigSubNavHost';
    if (opts.toolbar) opts.toolbar.replaceChildren(tabsEl, subnav, statsEl);
    // the layout rule (docs/engine/editor-and-tools.md): the FPS read-out in the bar, beside the stats;
    // the stage's own tools (the transport, the Force box) in one strip along the bottom, between the docks
    if (opts.toolbar) {
      FPS.className = 'rig-fps';
      opts.toolbar.append(FPS);
    }
    var strip = document.createElement('div');
    strip.className = 'rig-strip';
    strip.dataset.id = 'strip';
    strip.append($('forceBox'));
    root.append(strip);
    // (a creature's or a vehicle's own transport: its clip, ▶ / ⏸, the time scrubbed, the speed, its keys: siTransport)
    var siTr = document.createElement('div');
    siTr.className = 'transport siTr';
    siTr.dataset.id = 'siTransport';
    strip.append(siTr);
    tabsEl.className = 'rigTabs';
    ED = { list, props, gui, acts, top, actsHead, bottom, wbLeft, subnav, strip, zoneKey: null };
    // the VFX pane: particle effect shaders, their settings and animation keys (rig/vfxPanel.js)
    if (!globalThis.__rigVfxPanel) {
      try {
        globalThis.__rigVfxPanel = mountVfxPanel({ host: ED.top, storage: opts.storage, man: () => { try { return selected; } catch { return null; } } }); // (WP-LIGHTPAINT2: his name and figure; made before selected is declared)
      } catch (e) {
        console.warn('rig: the VFX pane not made', e);
      }
    }
    // the Rig events pane: a rig item’s animations and the events that trigger them (rig/rigEventsPanel.js)
    if (!globalThis.__rigEventsPanel) {
      try {
        import('./rigEventsPanel.js').then(({ mountRigEventsPanel }) => {
          globalThis.__rigEventsPanel = mountRigEventsPanel({ host: ED.top, storage: opts.storage });
        }).catch((e) => console.warn('rig: the events pane not made', e));
      } catch (e) {
        console.warn('rig: the events pane not made', e);
      }
    }
    // the Rig workbench: the same sections for every kind (rig/rigWorkbenchPanel.js, FEAT-170…)
    if (!globalThis.__rigWorkbenchPanel) {
      import('./rigWorkbenchPanel.js').then(({ mountRigWorkbenchPanel }) => {
        // (the saved zones of every item in the tables the Rig's kinds draw and hit: FEAT-172)
        try {
          applyStoredZones(opts.storage ?? globalThis.localStorage);
        } catch (e) {
          console.warn('rig: the saved hit zones not applied', e);
        }
        globalThis.__rigWorkbenchPanel = mountRigWorkbenchPanel({
          host: ED.top,
          // (FEAT-381: its left pane in the outliner, its sub navigation in the top bar's second row)
          left: ED.wbLeft,
          subnav: ED.subnav,
          // (WP-RIGLAYOUT: the sub navigation's panes in the stage (its styles, its elements found by data-id); the clip
          // editor with its soundtrack and his voice, and the flow, from paneHold: a person's)
          paneHost: root,
          paneBody: (id) => {
            const node = id === 'clip' ? TR.clipEl : id === 'flow' ? TR.flowEl : null;
            // (not a person's now: back in paneHold, so the stage still finds it by data-id when he is back)
            if (!(kind === 'human' || kind === 'squad') || standInFor) return void (node && $('paneHold').append(node)), null;
            return node ?? null;
          },
          // (WP-RIGLAYOUT: the right pane's 🤚 Physics: his cloth and skin switches; 🎯 Hit damage: Damage on click and its read-out)
          // (WP-RIGLAYOUT2: 🔍 Close-up: the camera framed on a region of the selected man; Whole: back where it was)
          onCloseUp: (region) => frameCloseUp(region),
          // (WP-RIGCLOSE: the outlines over him hidden in a close-up, back when the workbench says)
          // (WP-RIGCLOSEUP: Damage on click on brings them back too; a creature's close-up framed by the stage itself keeps them hidden)
          onOutlines: (shown) => setCloseQuiet((!shown && !fireMode) || creatureQuiet()),
          physicsTools: () => {
            const man = (kind === 'human' || kind === 'squad') && !standInFor;
            if (!man) return void $('paneHold').append(LAYOUT_OUT.cloth, LAYOUT_OUT.skin), {};
            return { cloth: LAYOUT_OUT.cloth, skin: LAYOUT_OUT.skin };
          },
          hitReadout: () => {
            const man = (kind === 'human' || kind === 'squad') && !standInFor;
            if (!man) return void $('paneHold').append(LAYOUT_OUT.fire2, LAYOUT_OUT.lastHit), null;
            return [LAYOUT_OUT.fire2, LAYOUT_OUT.lastHit];
          },
          // (FEAT-381: ＋ New animation, a person's: his clip form beside him (blank, a duplicate, a recording, 🎥 a video, a BVH); made, in the list)
          newAnimation: () => {
            if (!(kind === 'human' || kind === 'squad') || standInFor || !selected) return null;
            openNew({ onMade: (id, length) => globalThis.__rigWorkbenchPanel?.addAnimation({ name: LABELS[id] ?? customLibrary().clips[id]?.label ?? id, target: 'agent', clip: id, length: +length || 1 }) });
            return true;
          },
          openClips: { why: () => ((kind === 'human' || kind === 'squad') && (selected || standInFor) ? null : 'its clips are its acts (the list above)'), open: () => openAnims() },
          // (FEAT-381: a hit zone's right-click menu: Test physics' tools at it, as a click on it would)
          zoneWorld: (z) => (bench ? bench.zoneWorld(z).toArray() : null),
          zoneScreen: (z) => {
            if (!bench) return null;
            const p = bench.zoneWorld(z).clone().project(camera), r = renderer.domElement.getBoundingClientRect();
            return { x: r.left + ((p.x + 1) / 2) * r.width, y: r.top + ((1 - p.y) / 2) * r.height };
          },
          viewDir: () => camera.getWorldDirection(new THREE.Vector3()).toArray(),
          canSplat: () => !!globalThis.__rigSplat?.fig,
          canLimp: () => !!bench?.ragdoll?.(),
          onZonePick: (z) => bench?.setHover?.(z),
          // (FEAT-170: one Rig UI: docked in the properties for every kind, its sections the only ones)
          dock: ED.gui.$children,
          // (WP-ANATOMY2: the right pane's 🦴 Anatomy view on the selected agent: rigAnat, below)
          anatomyGroup: () => rigAnat().el,
          onSection: (sec) => wbSection(sec),
          extraSections: () => (kind === 'human' || kind === 'squad' ? ownSections(sectionsFor(agentUI?.agent()?.kind ?? 'human')) : []),
          // (FEAT-171: an animation recorded from motion capture, a person's skeleton; keys and IK on a timeline)
          mocap: { why: () => mocapWhyNot(animKind()), record: (spec) => recordMocap(spec) },
          keys: () => keysFor(),
          // (FEAT-178: View › Follow, the camera with it)
          onFollow: (on) => setFollow(on),
          storage: opts.storage,
          itemId: benchItem(),
          kindOf: (id) => kindOfItem(id),
          zones: (id) => seedZones(id),
          onZones: (id, zones) => zonesInForce(id, zones),
          onView: (v) => (bench?.setView(v), viewOptionsChanged('rig')),
          // (FEAT-246: View › Ground: the soil under it, its depth; not while a flyer flies)
          onGround: (g) => bench?.setGround(g),
          airborne: () => bench?.T?.flyer?.airborne?.() ?? false,
          groundReadout: () => bench?.groundText?.() ?? null,
          onHit: (r, it, force, aim) => bench?.hit(r, force, aim) ?? null,
          // (FEAT-201: a force clip's arrows, pressure and test object on the stage)
          onForces: (f) => bench?.drawForces(f),
          // (FEAT-202: View › LOD's rung forced; an item's lod changed in Skeleton & IK: the figures on the stage take it)
          onLodForce: (r) => bench?.setLodForce(r),
          onDetail: (def) => useDetail(def),
          onSplat: (q) => globalThis.__rigSplat.throw(q),
          onSplatReset: () => globalThis.__rigSplat.reset(),
          onSplatSpeed: (v) => (globalThis.__rigSplat.speed = v),
          splatReadout: () => globalThis.__rigSplat.readout(),
          onReset: () => bench?.reset(),
          onEnvironment: (env) => bench?.setEnvironment(env),
          onPush: (dv) => bench?.impulse(dv),
          onTow: (on) => bench?.tow(on),
          // (FEAT-316: other 📦 objects on the bench animated with it: drawn, posed at the transport's time, his hands on them)
          onProps: (def) => (propsStage ??= benchPropsStage({ scene })).set(def),
          carrier: (bone, t) => propsStage?.carrier(bone, t) ?? null,
          propNow: (id) => propsStage?.now(id) ?? null,
          // (WP-BENCHOBJ: the gizmo on an object or a grip point, his own clips, his clip read for the grab: rig/benchPropsWire.js)
          ...propsWire.panelHooks(),
          libraryObjects: () => libraryEntries().filter((e) => e?.id && !e.rig).map((e) => ({ id: e.id, name: e.name ?? e.id, tags: Array.isArray(e.tags) ? e.tags : [] })).sort((a, b) => a.name.localeCompare(b.name)),
          objectName: (id) => getEntry(id)?.name ?? null,
          objectShape: (id) => getEntry(id)?.shape ?? null,
          // (FEAT-203: 🫠 Go limp from its rig file's ragdoll; the ragdoll as edited here)
          onLimp: (on) => bench?.goLimp(on) ?? null,
          onRagdoll: (sec) => bench?.setRagdoll(sec),
          ragdollOf: () => bench?.ragdoll() ?? null,
          envState: () => bench?.envState(),
          rigOf: (id) => getEntry(id)?.rig ?? getEntry(libraryId(id))?.rig ?? null,
          ownPane: (sec, it, opt) => ownPaneFor(sec, opt),
          // (an attach point moved in Skeleton & IK: what the figures wear there moves with it, FEAT-198)
          onAttach: (T) => useAttachPoints(T),
          // (FEAT-175: its skeleton edited: a figure rigged by its own skeleton rebuilt on it; the weights brush)
          onSkeleton: (S) => globalThis.__rigWeights?.skeleton(S),
          weights: () => globalThis.__rigWeights ?? null,
          // (PLAN3 HH, R3: the Layout section's frames, points, boxes, spaces and placed parts drawn over the model, moved by the gizmo)
          onLayout: (L, ctx, P) => showLayoutGizmos(L, ctx, P),
          onLayoutMode: (m) => globalThis.__rigLayoutGizmos?.mode(m),
          onLayoutPick: (ref) => globalThis.__rigLayoutGizmos?.select(ref),
          // (an act of the item's rig file played on the stage: the dragon's, the phoenix's, the helicopter's)
          onAct: (id) => {
            const R = [dragonRig, phoenixRig, heliRig].find((r) => r?.active);
            if (!R) return false;
            R.stage.play(id);
            return true;
          },
        });
        benchKey = null;
        if (globalThis.__rigWorkbenchPanel.docked) {
          root.classList.add('wbDocked');
          tabsEl.style.display = 'none';
          // (the section the stage's own tabs were on, e.g. ?tab=gear: the workbench's)
          const t0 = tabsEl.querySelector('button.on')?.dataset.tab;
          const s0 = (kind === 'human' || kind === 'squad') && t0 ? sectionOfAgentPane(t0, null) : null;
          if (s0 && s0 !== globalThis.__rigWorkbenchPanel.section) globalThis.__rigWorkbenchPanel.openSection(s0, { quiet: true });
          else globalThis.__rigWorkbenchPanel.render();
        }
        if (qs.get('rigDebug')) globalThis.__rigBench = () => bench;
        // (?wb=<section>&wbItem=<item>: the workbench opened at a section, e.g. the train's layout: wb=layout&wbItem=vehicles/rail/train-car)
        if (qs.get('wb')) globalThis.__rigWorkbenchPanel.show(qs.get('wb'), qs.get('wbItem') ?? null);
      }).catch((e) => console.warn('rig: the workbench pane not made', e));
    }
    // the multi-frame overlay pane: several moments of a piece clip in one picture (rig/overlayPanel.js)
    if (!globalThis.__rigOverlayPanel) {
      import('./overlayPanel.js').then(({ mountFrameOverlayPanel }) => {
        globalThis.__rigOverlayPanel = mountFrameOverlayPanel({ host: ED.top, storage: opts.storage });
      }).catch((e) => console.warn('rig: the overlay pane not made', e));
    }
    // the text & speech pane: text lines with text-to-speech, voice type / tone / speed from the emotion (audio/speechPanel.js)
    if (!globalThis.__rigSpeechPanel) {
      import('../audio/speechPanel.js').then(({ mountSpeechPanel }) => {
        globalThis.__rigSpeechPanel = mountSpeechPanel({ host: ED.top, storage: opts.storage });
      }).catch((e) => console.warn('rig: the speech pane not made', e));
    }
    // (a hit on the figure picks its zone in the select: the list follows)
    ED.timer = setInterval(() => {
      if (!shown || !ED.zoneSel || ED.zoneSel.value === ED.zoneKey) return;
      edRefresh();
    }, 400);
  }

  /* ================= renderer & field ================= */
  const stage = $('stage');
  // drawn by the editor's one stage (render/stage.js): its studio (the world's sun as the key, its sky's
  // light, a rim; the key's shadow over the field), the world's exposure and grade, its light rig for the
  // flashes and the vehicles' lights. The figure looks here as he does in the game.
  const sv = editorStage().view({ pixelRatio: () => Math.min(devicePixelRatio, 1.5), shadow: { half: 17, near: 1, far: 50, at: [0, 0, 0], normalBias: 0.035 } });
  const renderer = sv.renderer;
  // (WP-PORTRAIT: the depth of field, render/depthOfField.js: off unless the link asks (&dof=1, &fstop=, &focal=, &focus=) or a
  // look bench shot's dof does (setLens); its autofocus on the nearest shown figure's eyes; &focal= sets the camera's fov: resize)
  const rigLens = { ...parseDofParams(qs), figures: () => soldiers.filter((m) => m.fig?.group?.visible).map((m) => m.fig) };
  if (rigLens.on == null) rigLens.on = !!DOF_RULES.pages.rig;
  sv.dof = rigLens;
  stage.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  // (WP-RIGLOAD, FEAT-372: its programs compiled in the background, the driver's threads, KHR_parallel_shader_compile: a
  // stand-in drawn till each is in (the figure his own, operator/shader.js makeOperatorLite), the page never waiting on one;
  // the lead's timing of the open had it frozen 148 of 150 s in three's first query of each new program. ?rigAsync=0: as three does)
  const rigAsync = SHADER_RULES.rig.asyncCompile !== false && qs.get('rigAsync') !== '0';
  const compileStats = rigAsync ? editorStage().compileAsync?.(scene) ?? null : null;
  /** Nothing compiling for the stage's scene (a bench shot's, a script's wait): every program it has drawn in, nothing new for ms. */
  const compileIdle = (ms = 500) => !compileStats?.on || (compileStats.pending === 0 && !!editorStage().ac?.idle(ms));
  // (the programs its scene asks for now, by render/programVariants.js's key: the lead's list of what the Rig compiles)
  globalThis.__rigPrograms = () => [...programVariants(scene)].map(([k, e]) => ({ key: k, type: e.type, name: e.name, n: e.objects.length, physical: e.physical }));
  let flashPool = null;
  {
    const c = document.createElement('canvas');
    c.width = 4;
    c.height = 512;
    const g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, 512);
    // (a photographer's studio, not a desert noon: a soft graded grey backdrop the figure reads against; PLAN3 FR,
    // the MCP test drive's close-ups, where the saturated blue over a sand floor made every figure a toy)
    gr.addColorStop(0, '#2c3036');
    gr.addColorStop(0.6, '#5d636b');
    gr.addColorStop(1, '#a4a8ad');
    g.fillStyle = gr;
    g.fillRect(0, 0, 4, 512);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    scene.background = t;
  }
  scene.fog = new THREE.Fog('#9fa3a8', 22, 80);
  const camera = new THREE.PerspectiveCamera(36, 1, 0.05, 250);
  // (the stages' one orbit: the Groups' and the Objects' move as this does, render/stageControls.js)
  const controls = stageOrbit(camera, renderer.domElement, { min: 1, max: 300 });
  camera.position.set(4.4, 2.5, 6.6);
  controls.target.set(-0.7, 0.95, 0.3);
  /**
   * The workbench's Layout drawn over the model (PLAN3 HH, R3: rig/layoutGizmos.js): its parts as their library
   * objects' models (read when first asked), a click picks one, the gizmo moves or turns it, Delete removes it.
   */
  /**
   * The Layout's own stage: the item alone (the stage's figures and props off the camera's layer, not touched), its
   * own model when its parts go into it or it has none (a building's points, a host's windows), the camera framed on
   * it the first time (put back after).
   */
  const LAYOUT_LAYER = 7;
  const layoutStage = { item: null, host: null, hostId: null, cam: null, layers: null, pbr: null };
  /** The library object its layout is drawn on: the item's own model, unless its parts are the whole of it. */
  function layoutHostOf(id, L) {
    if (!id || !String(id).includes('/')) return null;
    const parts = L?.parts ?? [];
    return !parts.length || parts.some((p) => p.into || p.part) ? id : null;
  }
  function onLayoutLayer(o) {
    o?.traverse?.((m) => m.layers.enable(LAYOUT_LAYER));
  }
  function layoutStageOn(item, OF, frame) {
    const G = globalThis.__rigLayoutGizmos;
    if (!G) return;
    if (!layoutStage.layers) {
      layoutStage.layers = camera.layers.mask;
      layoutStage.cam = { p: camera.position.clone(), t: controls.target.clone() };
    }
    layoutStage.item = item;
    // its own model (a host its parts go into)
    const hostId = OF && item ? item : null;
    if (layoutStage.hostId !== hostId || (hostId && !layoutStage.host && OF.objectFileReady(hostId))) {
      if (layoutStage.host) scene.remove(layoutStage.host);
      layoutStage.host = hostId && OF.objectFileReady(hostId) ? OF.objectModel(hostId, { pbrContext: layoutStage.pbr?.ctx ?? null }).group : null;
      layoutStage.hostId = hostId;
      if (layoutStage.host) {
        layoutStage.host.name = 'layoutHost';
        scene.add(layoutStage.host);
      }
    }
    // (what the camera sees: the lights, the ground, the item, its gizmos)
    scene.traverse((o) => (o.isLight || o.userData.stageGround) && o.layers.enable(LAYOUT_LAYER));
    // (the editor stage's studio: its key, fill, rim and the rig's lights, wherever it is drawn now)
    sv.stage?.studio?.traverse((o) => o.layers.enable(LAYOUT_LAYER));
    onLayoutLayer(layoutStage.host);
    onLayoutLayer(G.group);
    onLayoutLayer(G.helper);
    camera.layers.set(LAYOUT_LAYER);
    if (!frame) return;
    const b = new THREE.Box3();
    if (layoutStage.host) b.expandByObject(layoutStage.host);
    for (const c of G.group.children) if (!c.isSprite) b.expandByObject(c);
    if (b.isEmpty()) for (const c of G.group.children) b.expandByObject(c);
    if (b.isEmpty()) b.set(new THREE.Vector3(-1, 0, -1), new THREE.Vector3(1, 2, 1));
    const c = b.getCenter(new THREE.Vector3()), r = Math.max(1, b.getSize(new THREE.Vector3()).length() / 2);
    const d = (r / Math.sin(((camera.fov / 2) * Math.PI) / 180)) * 1.05;
    controls.target.copy(c);
    camera.position.copy(c).add(new THREE.Vector3(0.62, 0.42, 0.66).normalize().multiplyScalar(d));
    // (the workbench over the stage's left: the item framed in what is left of it)
    const cv = renderer.domElement.getBoundingClientRect?.(), pr = globalThis.__rigWorkbenchPanel?.panel?.getBoundingClientRect?.();
    if (cv?.width && pr?.width && !globalThis.__rigWorkbenchPanel.panel.hidden && pr.left <= cv.left + 40) {
      const f = Math.min(0.6, Math.max(0, (pr.right - cv.left) / cv.width));
      const W = 2 * d * Math.tan(((camera.fov / 2) * Math.PI) / 180) * (cv.width / cv.height);
      const right = new THREE.Vector3().subVectors(c, camera.position).cross(camera.up).normalize();
      const shift = right.multiplyScalar((-f / 2) * W);
      camera.position.add(shift);
      controls.target.add(shift);
    }
    if (camera.far < d * 3) (camera.far = d * 3), camera.updateProjectionMatrix();
    controls.update?.();
  }
  function layoutStageOff() {
    if (layoutStage.layers == null) return;
    camera.layers.mask = layoutStage.layers;
    if (layoutStage.host) scene.remove(layoutStage.host);
    if (layoutStage.cam) {
      camera.position.copy(layoutStage.cam.p);
      controls.target.copy(layoutStage.cam.t);
      controls.update?.();
    }
    Object.assign(layoutStage, { item: null, host: null, hostId: null, cam: null, layers: null });
  }
  globalThis.__rigLayoutStage = () => ({ item: layoutStage.item, host: layoutStage.hostId, on: layoutStage.layers != null, layer: LAYOUT_LAYER, camera: camera.position.toArray().map((v) => +v.toFixed(2)), target: controls.target.toArray().map((v) => +v.toFixed(2)), box: layoutStage.host ? (({ min, max }) => [min.toArray(), max.toArray()].map((v) => v.map((x) => +x.toFixed(2))))(new THREE.Box3().setFromObject(layoutStage.host)) : null, mask: camera.layers.mask });
  // (the probes': the stage's camera and orbit)
  globalThis.__rigLayoutStage.view = { camera, controls };
  function showLayoutGizmos(L, ctx, P) {
    if (!L && !globalThis.__rigLayoutGizmos) return;
    Promise.all([import('./layoutGizmos.js'), import('../render/objectFiles.js'), import('../objects/layerTextures.js').then((T) => T.stagePatterns().then((ctx) => ({ ctx, fill: T.fillStagePatterns })).catch(() => ({ ctx: null, fill: null })))]).then(([{ layoutGizmos }, OF, PB]) => {
      // (the textured looks drawn with this stage's copies of the world's baked layers: another WebGL context)
      layoutStage.pbr = PB;
      const fillPbr = () => PB.ctx && PB.fill?.().catch(() => {});
      let G = globalThis.__rigLayoutGizmos;
      if (!G) {
        const panel = () => globalThis.__rigWorkbenchPanel;
        G = globalThis.__rigLayoutGizmos = layoutGizmos({
          scene, camera, dom: renderer.domElement, controls,
          models: (id) => (OF.objectFileReady(id) ? OF.objectModel(id, { pbrContext: layoutStage.pbr?.ctx ?? null }).group : null),
          layer: LAYOUT_LAYER,
          onMove: (ref, move) => panel()?.moveLayout(ref, move),
          onDelete: (ref) => panel()?.removeLayoutRef(ref),
          onSelect: (ref) => panel() && panel().layoutPicked !== ref && panel().pickLayout(ref),
        });
        // (a click, not a drag: what it hits picked; Delete removes the picked one)
        let down = null;
        renderer.domElement.addEventListener('pointerdown', (e) => (down = [e.clientX, e.clientY]));
        renderer.domElement.addEventListener('pointerup', (e) => {
          if (!G.group.visible || G.dragging || !down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4) return;
          const r = renderer.domElement.getBoundingClientRect();
          G.pickAt([((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1]);
        });
        addEventListener('keydown', (e) => {
          if (G.group.visible && G.picked && (e.key === 'Delete' || e.key === 'Backspace') && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName ?? '')) G.deleteSelected();
        });
      }
      if (!L) return void (G.hide(), layoutStageOff());
      G.show(L, ctx);
      fillPbr();
      const host = layoutHostOf(P?.id, L);
      const first = layoutStage.item !== (P?.id ?? null);
      layoutStageOn(P?.id ?? null, host ? OF : null, first);
      // (the parts' and its own files not read yet: drawn again, and framed, when they are)
      const want = [...new Set([...(L.parts ?? []).map((p) => p.object ?? p.id), ...(host ? [host] : [])].filter((id) => id && !OF.objectFileReady(id)))];
      if (want.length)
        OF.loadObjectFiles(want)
          .then(() => {
            if (!(P?.section === 'layout' && P.open)) return;
            G.show(P.layout(), P.layoutCtx());
            layoutStageOn(P.id, layoutHostOf(P.id, P.layout()) ? OF : null, true);
            fillPbr();
          })
          .catch(() => {});
    }).catch((e) => console.warn('rig: the layout gizmos not made', e));
  }
  {
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const g = c.getContext('2d');
    const id = g.createImageData(512, 512);
    let s = 7;
    const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 512 * 512; i++) {
      const n = 0.86 + r() * 0.14;
      id.data.set([128 * n, 126 * n, 122 * n, 255], i * 4);
    }
    g.putImageData(id, 0, 0);
    g.globalAlpha = 0.12;
    for (let i = 0; i < 60; i++) {
      g.fillStyle = r() < 0.5 ? '#6a6864' : '#a8a5a0';
      g.beginPath();
      g.ellipse(r() * 512, r() * 512, 20 + r() * 70, 8 + r() * 30, r() * 3, 0, 7);
      g.fill();
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(24, 24);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    // (rig/dragon.js keeps this 200 m plane in view: it is "the ground")
    const gm = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ map: t, roughness: 1 }));
    gm.rotation.x = -Math.PI / 2;
    gm.receiveShadow = true;
    gm.userData.stageGround = true;
    scene.add(gm);
  }
  // loose gear (rifle, helmet, pack) falls onto the flat ground
  const physics = new PhysicsWorld({ ground: () => 0 });

  /* ================= soldiers ================= */
  let A = null;
  let dropOnDeath = true;
  const soldiers = [];
  const GEAR = { armour: true, reload: 1, look: 0, recoil: 1, fireMode: 'burst' };
  /** The settings on a (new) figure. */
  function applyGear(f, skill = 'regular', kit = null) {
    const K = SKILL[skill] ?? SKILL.regular;
    // (the stage's armour toggle, and his own kit's: an agent with no armour in his kit (a rescuer, a civilian) wore the
    // plate carrier on every new figure till his kit was worn again: PLAN3 FR)
    f.setArmour(GEAR.armour && (kit?.armour ?? 'plates') !== 'none');
    f.setClipSpeed('reload', GEAR.reload / K.reload);
    // (switching, dropping and picking up go at his pace too)
    for (const n of ['holsterRifle', 'drawRifle', 'holsterSecondary', 'drawSecondary', 'drawKnife', 'sheathKnife', 'fistsUp', 'dropWeapon', 'pickup', 'pickupOne']) f.setClipSpeed(n, 1 / K.reload);
    f.setLook(GEAR.look);
    const gun = gunOf(f);
    if (gun) f.setRecoil(recoilSpec(gun, { recoil: GEAR.recoil, mode: GEAR.fireMode }), K.control);
  }
  /** The gun (ai/recoil.js GUNS) in a figure's hands, or null (the flame gun, the knife). */
  const gunOf = (f) => (GUNS[f.handling] ? f.handling : null);
  /** The parkour props: a brick wall to vault, a concrete ledge to climb or drop off, low cover. */
  const PROP_MAT = {
    wall: new THREE.MeshStandardMaterial({ color: '#a8735a', roughness: 0.9 }),
    ledge: new THREE.MeshStandardMaterial({ color: '#9c9a94', roughness: 0.85 }),
  };
  function makeProp(kind, g, from, yaw) {
    const grp = new THREE.Group();
    const box = (w, h, d, z, mat, y0 = 0) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(0, y0 + h / 2, z + d / 2);
      m.castShadow = m.receiveShadow = true;
      grp.add(m);
    };
    if (kind === 'wall') box(2.2, g.h, g.thick, g.pre, PROP_MAT.wall);
    else if (kind === 'ledge') box(2.6, g.h, 2.2, g.pre, PROP_MAT.ledge);
    else if (kind === 'drop') box(2.6, g.h, 2.2, g.pre - 2.2, PROP_MAT.ledge);
    else if (kind === 'cover') box(2.2, g.h, 0.3, g.pre + 0.35, PROP_MAT.wall);
    grp.position.set(from[0], kind === 'drop' ? 0 : from[1], from[2]);
    grp.rotation.y = yaw;
    return grp;
  }
  /** What a roll is shown getting out of (EVADE_ACTS from): a grenade at his feet, tracer through where he stood. */
  function makeThreat(what, from, yaw, kind) {
    const grp = new THREE.Group();
    const f = [Math.sin(yaw), Math.cos(yaw)], l = [Math.cos(yaw), -Math.sin(yaw)];
    if (what === 'grenade') {
      // behind him, where he dives away from
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), new THREE.MeshStandardMaterial({ color: '#3d4a32', roughness: 0.7 }));
      m.position.set(from[0] - f[0] * 0.7, 0.06, from[2] - f[1] * 0.7);
      grp.add(m);
    } else if (what === 'fire') {
      // a burst along a line through where he stood (from ahead), the side he rolls to clear of it
      const s = kind === 'rollRight' ? 1 : -1;
      for (const k of [-1, 0, 1]) {
        const off = 0.12 * k + 0.05 * s;
        const a = new THREE.Vector3(from[0] + f[0] * 25 + l[0] * off, 1.1 + 0.08 * k, from[2] + f[1] * 25 + l[1] * off);
        const b = new THREE.Vector3(from[0] - f[0] * 8 + l[0] * off, 1.0 + 0.08 * k, from[2] - f[1] * 8 + l[1] * off);
        grp.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), new THREE.LineBasicMaterial({ color: '#ffd27a', transparent: true, opacity: 0.85 })));
      }
    } else return null;
    return grp;
  }
  /** Where his grenades (and his drone) go: 9 m in front of him. */
  const aheadOf = (e) => [e.d.p[0] + Math.sin(e.d.yaw) * 9, 0, e.d.p[2] + Math.cos(e.d.yaw) * 9];
  class Soldier {
    constructor(o) {
      this.name = o.name;
      this.hp = 100;
      this.loadout = o.loadout ?? 'rifle';
      this.home = o.position.slice();
      this.d = { p: o.position.slice(), yaw: o.facing ?? 0, dead: false };
      this.makeFigure();
    }
    makeFigure() {
      const old = this.fig;
      const f = (this.fig = new OperatorFigure(A, { loadout: this.loadout, rigidSkin: SHADER_RULES.rig.rigidSkin !== false }));
      f.group.userData.enemy = this;
      f.zones.forEach((m) => (m.userData.enemy = this));
      f.onRelease = (p) => throwGrenade(p.toArray(), aimVel(p.toArray(), aheadOf(this)));
      f.onFlashRelease = (p) => throwGrenade(p.toArray(), aimVel(p.toArray(), aheadOf(this)), 'flash');
      f.onShurikenRelease = (p) => throwShuriken(p.toArray(), aheadOf(this));
      f.onFinished = (name) => name === 'pickup' && f.reequip(['rifle']);
      applyGear(f, this.skill, this.kit);
      if (this.kit) f.setLoadout(this.kit); // (the Loadout panel's: what he carries, drawn)
      // what he is deployed as and has learnt (the Skills tab: ai/archetypes.js, ai/skills.js)
      f.skills = this.skills ?? undefined;
      f.nodeClips = this.nodeClips ?? undefined;
      // (a period garment of his looks in place of the archetype's: ai/agents.js outfitFor)
      if (this.archetype || this.looks?.garment) f.setOutfit(outfitFor(ARCHETYPES[this.archetype ?? 'soldier'].outfit, this.looks));
      // his looks (the Agent tab: hair, skin, tattoos, chains, a rope coil), over the outfit
      // (WP-PERSON2: a person by his name, stage.js looksOn)
      looksOn(this, f);
      // his body (the Agent tab's Body: sim/body.js) and his anatomy shown on him
      if (ownBody(this.body)) f.setBody(this.body), (this.d.body = this.body);
      else if (this.body) this.d.body = this.body;
      if (anatomyMode && anatomyMode !== 'off') f.showAnatomy(anatomyMode);
      // (the head of real proportions, every figure's only head (FEAT-248, WP-NOSCULPTHEAD): operator/ictHead.js; rig.html?head=<any>: his own copy at once)
      if (qs.get('head')) f.setHeadModel(qs.get('head')).catch((e) => console.warn('the ICT head', e));
      // his clips his way (the animation editor: his own, over his archetype's)
      f.setAnimAdjust(animOfMan(this));
      // what he carries of the 📦 Objects library (objects/carry.js: on a socket as the kit, his grip)
      if (this.props) import('../objects/carry.js').then(({ carryOn }) => this.fig === f && carryOn(f, this.props)).catch(() => {});
      scene.add(f.group);
      old?.dispose();
    }
    get state() {
      return this.fig.shown;
    }
    play(name) {
      if (this.d.dead) return this;
      this.patrol = null;
      this.endParkour();
      // the weapon in his hands may rule the act out (ai/weapons.js: no roll with the flame gun's tanks...)
      if (!this.fig.allows(name)) {
        toast(`${this.name}: ${whyNot(this.fig.handling, name).replace('Not with', 'not with')}`);
        return this;
      }
      // (a parkour act, or a clip made from one: carried along the act's root path: ai/customAnims.js parkourMoveOf)
      if (PARKOUR_ACTS[name] || (CUSTOM[name] && parkourMoveOf(name))) return this.parkour(name);
      if (EVADE_ACTS[name]) return this.evade(name);
      if (CASUALTY_ACTS[name]?.partner) return this.casualty(name);
      if (MELEE_ACTS[name]?.d) return this.spar(name);
      if (MOVING[name]) return this.startPatrol(name);
      if (name === 'deployDrone') {
        this.fig.droneTarget = V(aheadOf(this));
        if (!this.fig.deployDrone()) toast(this.fig.droneFly ? 'His drone is already up' : 'He needs his backpack on to deploy the drone');
        return this;
      }
      this.fig.play(name, { restart: !!ONCE[name] });
      return this;
    }
    /**
     * A parkour act over a prop of the slider's height (rig/objects.js PARKOUR_ACTS): the prop is
     * built round his home (the wall straddling it, the ledge's edge on it), the root goes along
     * the move's path (ai/parkour.js rootAt) while the clip plays, and it starts over after a pause.
     */
    parkour(kind, h = pkHeight) {
      // (kind: the clip played; move: the act whose path and obstacle it goes over, its own or the one it was made from)
      const move = parkourMoveOf(kind) ?? kind;
      const act = PARKOUR_ACTS[move];
      h = parkourHeight(move, h);
      const n = PK_MOVES[move].geo;
      const geo = { ...n, h };
      if (act.prop === 'cover') geo.pre = n.pre;
      const yaw = this.d.yaw, dir = [Math.sin(yaw), Math.cos(yaw)];
      // where the move starts: the obstacle about his home
      const back = act.prop === 'wall' ? n.pre + n.thick / 2 : act.prop === 'cover' ? n.pre / 2 : n.pre;
      const from = [this.home[0] - dir[0] * back, act.prop === 'drop' ? h : 0, this.home[2] - dir[1] * back];
      this.pk = { kind, move, t: 0, dur: CUSTOM[kind]?.length ?? PK_MOVES[move].dur, geo, from, dir, yaw, wait: 0 };
      // (its feet fitted to this obstacle's height: operator/rig.js fitParkour)
      this.fig.pkFit = { kind: move, clip: kind, geo };
      this.pkProp = makeProp(act.prop, geo, from, yaw);
      scene.add(this.pkProp);
      this.fig.play(kind, { restart: true, fade: 0 });
      this.pkStep(0);
      return this;
    }
    /**
     * A roll (rig/objects.js EVADE_ACTS): from his home along the roll's root path (ai/evade.js),
     * with what he gets out of shown (a grenade by his feet, a burst of tracer past him); again
     * after a pause.
     */
    evade(kind) {
      const yaw = this.d.yaw;
      const from = this.home.slice();
      this.pk = { kind, t: 0, dur: ROLLS[kind].dur, from, yaw, wait: 0, roll: true };
      this.pkProp = makeThreat(EVADE_ACTS[kind].from, from, yaw, kind);
      if (this.pkProp) scene.add(this.pkProp);
      this.fig.play(kind, { restart: true, fade: 0 });
      this.pkStep(0);
      return this;
    }
    /**
     * A casualty act with its second man (rig/objects.js CASUALTY_ACTS partner): dragging him back
     * 5 m by the collar, his body in the rescuer's hands (DRAG_OFF ahead, both facing the same way),
     * then again; or kneeling by him for the first aid.
     */
    casualty(kind) {
      const act = CASUALTY_ACTS[kind];
      const yaw = this.d.yaw;
      const c = new Soldier({ name: 'casualty', position: this.home.slice(), facing: yaw });
      c.fig.play(act.partner, { fade: 0 });
      this.pk = { kind, t: 0, dur: kind === 'dragCasualty' || act.speed ? 6.5 : act.off === 0 ? this.fig.A.clips[kind].duration + 1 : 1e9, from: this.home.slice(), yaw, wait: 0, cas: c, act };
      this.fig.play(kind, { fade: 0 });
      this.pkStep(0);
      return this;
    }
    /**
     * A hand-to-hand act with a sparring partner (rig/objects.js MELEE_ACTS): unarmed, d m in front,
     * facing him; he takes the strike (his reaction at its hit time), is thrown or held (the other
     * half of the pair), or throws the punch this one blocks or slips; again after a pause.
     */
    spar(kind) {
      const act = MELEE_ACTS[kind];
      const yaw = this.d.yaw;
      const c = new Soldier({ name: 'sparring partner', position: this.home.slice(), facing: yaw + Math.PI, loadout: 'unarmed' });
      this.pk = { kind, t: 0, dur: this.fig.A.clips[kind].duration, from: this.home.slice(), yaw, wait: 0, cas: c, mel: act };
      this.fig.play(kind, { restart: true, fade: 0 });
      c.fig.play(act.partner ?? 'guard', { restart: true, fade: 0 });
      this.pkStep(0);
      return this;
    }
    pkStep(dt) {
      const P = this.pk;
      if (P.mel) {
        const A = P.mel;
        P.t += dt;
        if (A.react && !P.reacted && P.t >= A.at) {
          P.reacted = true;
          P.cas.fig.play(A.react, { restart: true, fade: 0.05 });
        }
        if (P.t > P.dur + 1.0) {
          P.t = 0;
          P.reacted = false;
          this.fig.play(P.kind, { restart: true, fade: 0 });
          P.cas.fig.play(A.partner ?? 'guard', { restart: true, fade: 0 });
        }
        const f = [Math.sin(P.yaw), Math.cos(P.yaw)];
        this.d.p = P.from.slice();
        this.d.yaw = P.yaw;
        P.cas.d.p = [P.from[0] + f[0] * A.d, 0, P.from[2] + f[1] * A.d];
        P.cas.d.yaw = P.yaw + Math.PI;
        const g = P.cas.fig.group;
        g.position.set(...P.cas.d.p);
        g.rotation.y = P.cas.d.yaw;
        P.cas.fig.update(dt);
        return;
      }
      if (P.cas) {
        // the rescuer walks backwards (away from where he faces) 0.8 m/s; the casualty follows his hands
        P.t += dt;
        if (P.t > P.dur) {
          P.t = 0;
          // (a one-shot pair, the lift, the put-down: again from the start, both of them)
          if (P.act?.off === 0 && !P.act.speed) {
            this.fig.play(P.kind, { restart: true, fade: 0 });
            P.cas.fig.play(P.act.partner, { restart: true, fade: 0 });
          }
        }
        const f = [Math.sin(P.yaw), Math.cos(P.yaw)];
        // (the carry walks forwards at its pace; the drag backwards)
        const back = P.kind === 'dragCasualty' ? 0.8 * P.t : P.act?.speed ? -P.act.speed * P.t : 0;
        this.d.p = [P.from[0] - f[0] * back, 0, P.from[2] - f[1] * back];
        this.d.yaw = P.yaw;
        const off = P.kind === 'dragCasualty' ? DRAG_OFF : P.act?.off ?? 0.75;
        // (first aid: he lies across in front of the kneeling man; the carry: across his shoulders)
        P.cas.d.yaw = P.kind === 'dragCasualty' ? P.yaw : P.yaw + (P.act?.turn ?? Math.PI / 2);
        P.cas.d.p = [this.d.p[0] + f[0] * off, 0, this.d.p[2] + f[1] * off];
        const g = P.cas.fig.group;
        g.position.set(...P.cas.d.p);
        g.rotation.y = P.cas.d.yaw;
        P.cas.fig.update(dt);
        return;
      }
      if (P.wait > 0) {
        // the pause at the end, then again from the start
        if ((P.wait -= dt) <= 0) {
          P.t = 0;
          this.fig.play(P.kind, { restart: true, fade: 0 });
        } else return;
      }
      P.t += dt;
      const u = Math.min(1, P.t / P.dur);
      if (P.roll) this.d.p = rollPoint(P.kind, u, P.from, P.yaw);
      else {
        const [f, up] = rootAt(P.move ?? P.kind, u, P.geo);
        this.d.p = [P.from[0] + P.dir[0] * f, P.from[1] + up, P.from[2] + P.dir[1] * f];
      }
      this.d.yaw = P.yaw;
      if (u >= 1 && P.once) {
        // (a pick-up roll: once, and he stays where it took him)
        this.pk = null;
        return;
      }
      if (u >= 1) P.wait = 0.9;
    }
    endParkour() {
      if (this.fig) this.fig.pkFit = null;
      if (!this.pk) return;
      if (this.pk.cas) this.pk.cas.dispose();
      this.d.yaw = this.pk.yaw;
      this.d.p = this.home.slice();
      this.pk = null;
      if (this.pkProp) {
        scene.remove(this.pkProp);
        this.pkProp.traverse((o) => o.geometry?.dispose());
      }
      this.pkProp = null;
    }
    startPatrol(mode) {
      const c = this.home;
      this.patrol = { i: 0, mode, pts: [0, 1, 2, 3].map((k) => [c[0] + Math.cos((k * Math.PI) / 2 + 0.4) * 2.6, 0, c[2] + Math.sin((k * Math.PI) / 2 + 0.4) * 2.6]) };
      this.fig.play(mode);
      return this;
    }
    damage(n, zone) {
      if (this.d.dead) return this;
      if (this.pk && this.hp - n <= 0) this.endParkour();
      this.hp = Math.max(0, Math.round(this.hp - n));
      this.fig.hitFlash();
      if (this.hp <= 0) {
        this.d.dead = true;
        this.patrol = null;
        this.fig.play('die', { fade: 0.12 });
        if (dropOnDeath) this.dropT = 0.35;
      } else this.fig.play('hit', { fade: 0.06 });
      if (zone === 'head' && this.hp > 0) this.detach('helmet');
      onChange();
      return this;
    }
    detach(name, imp) {
      if (!this.fig.detach(name, physics, scene, imp)) return this;
      // without the rifle: draw the carbine from the back
      if (name === 'rifle' && !this.d.dead) this.fig.drawSecondary();
      return this;
    }
    /** Another loadout (rifle, flame gun): a new figure in the same place. */
    setLoadout(l) {
      this.loadout = l;
      this.makeFigure();
      return this;
    }
    /** Back on his feet at home, whole, with this loadout. */
    reset(loadout = this.loadout) {
      this.endParkour();
      Object.assign(this, { hp: 100, loadout, patrol: null, dropT: null });
      Object.assign(this.d, { p: this.home.slice(), dead: false });
      this.makeFigure();
      return this;
    }
    /** Bare-handed: whatever he holds dropped (operator/rig.js dropWeapon), as a rigid body. */
    dropWeapon() {
      if (!this.d.dead && !this.fig.dropWeapon(physics, scene)) toast(`${this.name}: nothing in his hands`);
      return this;
    }
    /** The pack unstrapped and lowered in front of him (else knocked off as a rigid body). */
    dropPack() {
      if (!this.d.dead && !this.fig.dropPack()) this.detach('pack');
      return this;
    }
    /**
     * Pick up what he dropped: he goes to it (the first weapon lying about, else the rest), bends
     * down and takes it (both hands, or one: operator/rig.js pickUp); roll: a forward roll over it.
     */
    reequip(roll = false) {
      const f = this.fig;
      const names = ['rifle', 'secondary', 'torch', 'knife', 'helmet', 'pack'].filter((n) => f.parts[n]?.userData.pivot || (n === 'pack' && f.parts.pack.userData.onGround));
      if (!names.length || this.d.dead) {
        if (!names.length) toast(`${this.name}: nothing lying about`);
        return this;
      }
      const first = names.find((n) => n !== 'pack' && n !== 'helmet') ?? names[0];
      const at = f.partAt(first) ?? f.parts[first].getWorldPosition(new THREE.Vector3());
      this.patrol = null;
      if (this.pk) this.endParkour();
      const dx = at.x - this.d.p[0], dz = at.z - this.d.p[2], dist = Math.hypot(dx, dz) || 1;
      const yaw = Math.atan2(dx, dz), back = roll ? 1.2 : 0.55;
      this.d.p = [at.x - (dx / dist) * back, 0, at.z - (dz / dist) * back];
      this.d.yaw = yaw;
      // the ones within reach of where he bends down (the rest another time)
      const near = names.filter((n) => {
        const q = f.partAt(n) ?? f.parts[n].getWorldPosition(new THREE.Vector3());
        return Math.hypot(q.x - at.x, q.z - at.z) < 1.2;
      });
      if (roll) this.pk = { kind: 'rollPickup', t: 0, dur: ROLLS.rollPickup.dur, from: this.d.p.slice(), yaw, wait: 0, roll: true, once: true };
      f.pickUp(near, { roll, speed: 1 / (SKILL[this.skill ?? 'regular']?.reload ?? 1) });
      return this;
    }
    dispose() {
      this.endParkour();
      this.fig.dispose();
    }
    update(dt) {
      const d = this.d, f = this.fig, g = f.group;
      // (his looks' life: freckles, a blind eye, bruises, as the world shows them: operator/faceAnim.js lifeOf; the Agent tab's skin)
      if (this.looks && f.setLife && f.detail !== false) f.setLife(lifeOf({ looks: this.looks, wounds: this.wounds }, performance.now() / 1000));
      if (this.patrol && !d.dead && MOVING[f.state] && f.shown === f.state) {
        const tgt = this.patrol.pts[this.patrol.i];
        const dx = tgt[0] - d.p[0], dz = tgt[2] - d.p[2], dist = Math.hypot(dx, dz);
        if (dist < 0.3) this.patrol.i = (this.patrol.i + 1) % 4;
        else {
          let dy = Math.atan2(dx, dz) - d.yaw;
          dy = Math.atan2(Math.sin(dy), Math.cos(dy));
          d.yaw += Math.max(-6 * dt, Math.min(6 * dt, dy));
          const sp = MOVING[f.state] * Math.max(0, Math.cos(dy)) ** 2;
          d.p[0] += Math.sin(d.yaw) * sp * dt;
          d.p[2] += Math.cos(d.yaw) * sp * dt;
        }
      }
      f.setAim(null);
      if (this.pk && !d.dead) this.pkStep(dt);
      else d.p[1] = 0;
      // (WP-RIGFIX5: the stage's solid objects in his way: out of what he cannot step onto, onto what he can, his feet on it)
      if (!d.dead) stageObj?.keepOut(this);
      g.position.set(d.p[0], d.p[1], d.p[2]);
      g.rotation.y = d.yaw;
      f.update(dt);
      // (and his hands laid on what they reach into: operator/handReach.js, next frame's pose)
      if (!d.dead) stageObj?.hands(this, dt);
      if (this.dropT != null && (this.dropT -= dt) <= 0) {
        this.dropT = null;
        this.detach({ secondary: 'secondary', knife: 'knife', torch: 'torch' }[this.fig.weapon] ?? 'rifle'); // (whatever was in his hands)
      }
    }
  }
  function spawn(o) {
    const e = new Soldier(Object.assign({ name: 'Soldier ' + (soldiers.length + 1) }, o));
    soldiers.push(e);
    return e;
  }

  /* ================= grenades and blasts (local) ================= */
  const nades = [];
  const blasts = [];
  function aimVel(from, to) {
    const d = Math.hypot(to[0] - from[0], to[2] - from[2]), T = Math.max(0.9, Math.min(1.6, d / 12));
    return [(to[0] - from[0]) / T, (to[1] - from[1] + 4.905 * T * T) / T, (to[2] - from[2]) / T];
  }
  function throwGrenade(from, vel, kind = 'frag') {
    const isFlash = kind === 'flash';
    const m = new THREE.Group();
    if (isFlash) m.add(A.flashbang.clone());
    else m.add(new THREE.Mesh(A.grenade, A.grenadeMat), new THREE.Mesh(A.grenadeFuse, A.black));
    m.position.set(...from);
    scene.add(m);
    nades.push({ m, v: V(vel), fuse: isFlash ? 1.5 : 2.5, flash: isFlash });
  }
  /** A shuriken thrown in the stage: a spinning steel star, 22 m/s off his hand to the point 9 m ahead;
   *  it sticks where it lands (into the ground or a man within range). */
  const stars = [];
  function throwShuriken(from, to) {
    const m = weaponModel('shuriken');
    const g = m ?? new THREE.Group();
    g.position.set(...from);
    scene.add(g);
    const dir = new THREE.Vector3(to[0] - from[0], (to[1] ?? 1.2) - from[1], to[2] - from[2]).normalize();
    stars.push({ m: g, v: dir.multiplyScalar(22), t: 0 });
  }
  function stepShurikens(dt) {
    for (let i = stars.length - 1; i >= 0; i--) {
      const s = stars[i];
      s.t += dt;
      s.m.position.addScaledVector(s.v, dt);
      s.m.rotation.z += dt * 28;
      s.v.y -= 9.81 * dt;
      if (s.m.position.y <= 0.05 || s.t > 2) {
        s.m.position.y = Math.max(0.02, s.m.position.y);
        scene.remove(s.m);
        stars.splice(i, 1);
      }
    }
  }
  const puffTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  /** A flash-bang: a blinding flash and a bang, no blast. */
  function flash(p) {
    flashBang();
    const light = new RigPointLight('#fff8ee', 4000, 30, 1.5);
    light.priority = 3;
    light.position.copy(p).add(new THREE.Vector3(0, 0.4, 0));
    scene.add(light);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTex, color: '#ffffff', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    s.position.copy(light.position);
    s.scale.setScalar(3);
    scene.add(s);
    blasts.push({ light, parts: [], t: 0, flash: s });
  }
  function explode(p) {
    // a grenade: ~0.18 kg of explosive; lethal close, wounding further out (as in the simulation)
    const R = 0.4 * Math.cbrt(8e5 / 1000);
    const light = new RigPointLight('#ffb060', 60, 18, 2);
    light.priority = 2;
    light.position.copy(p).add(new THREE.Vector3(0, 0.5, 0));
    scene.add(light);
    const parts = [];
    for (let i = 0; i < 26; i++) {
      const fire = i < 10;
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTex, color: fire ? '#ffb347' : '#6d655a', transparent: true, opacity: fire ? 1 : 0.75, depthWrite: false, blending: fire ? THREE.AdditiveBlending : THREE.NormalBlending }));
      s.position.copy(p).add(new THREE.Vector3((Math.random() - 0.5) * 0.4, 0.2 + Math.random() * 0.3, (Math.random() - 0.5) * 0.4));
      s.userData.v = new THREE.Vector3((Math.random() - 0.5) * (fire ? 6 : 3), (fire ? 3 : 1.5) + Math.random() * 3, (Math.random() - 0.5) * (fire ? 6 : 3));
      s.userData.fire = fire;
      s.scale.setScalar(0.4);
      scene.add(s);
      parts.push(s);
    }
    const scorch = new THREE.Mesh(new THREE.CircleGeometry(1.1, 24), new THREE.MeshBasicMaterial({ color: '#1d1a16', transparent: true, opacity: 0.55, depthWrite: false }));
    scorch.rotation.x = -Math.PI / 2;
    scorch.position.set(p.x, 0.02, p.z);
    scene.add(scorch);
    blasts.push({ light, parts, t: 0, scorch });
    // soldiers: hurt by distance; a close blast knocks the helmet off
    for (const e of soldiers) {
      const d = Math.hypot(p.x - e.d.p[0], p.y - (e.d.p[1] + 1), p.z - e.d.p[2]);
      if (d < R * 1.5) {
        const dmg = 160 * (1 - d / (R * 1.5));
        if (dmg > 50 && !e.fig.parts.helmet.userData.pivot) e.detach('helmet', new THREE.Vector3(e.d.p[0] - p.x, 2, e.d.p[2] - p.z).normalize().multiplyScalar(4));
        e.damage(dmg);
      }
    }
    // loose gear is thrown
    for (const b of physics.bodies) {
      const off = b.o.position.clone().sub(p);
      const d = off.length();
      if (d < R * 2) {
        b.asleep = false;
        b.v.add(off.normalize().multiplyScalar(8 * (1 - d / (R * 2))).add(new THREE.Vector3(0, 3, 0)));
      }
    }
  }
  function stepGrenades(dt) {
    for (let i = nades.length - 1; i >= 0; i--) {
      const n = nades[i];
      n.fuse -= dt;
      if (!n.rest) {
        n.v.y -= 9.81 * dt;
        n.m.position.addScaledVector(n.v, dt);
        n.m.rotation.x += dt * 8;
        if (n.m.position.y < 0.04) {
          n.m.position.y = 0.04;
          n.v.y *= -0.3;
          n.v.x *= 0.5;
          n.v.z *= 0.5;
          if (Math.abs(n.v.y) < 0.6) n.rest = true;
        }
      }
      if (n.fuse <= 0) {
        (n.flash ? flash : explode)(n.m.position.clone());
        scene.remove(n.m);
        nades.splice(i, 1);
      }
    }
    for (let i = blasts.length - 1; i >= 0; i--) {
      const b = blasts[i];
      b.t += dt;
      b.light.intensity = b.flash ? (b.t < 0.15 ? 4000 : 0) : Math.max(0, 60 * (1 - b.t / 0.35));
      if (b.flash) {
        b.flash.material.opacity = Math.max(0, 1 - b.t / 0.25);
        b.flash.scale.setScalar(3 + b.t * 10);
      }
      for (const s of b.parts) {
        s.position.addScaledVector(s.userData.v, dt);
        s.userData.v.multiplyScalar(s.userData.fire ? 0.9 : 0.97);
        s.userData.v.y += dt * 0.6;
        s.scale.setScalar(0.4 + b.t * (s.userData.fire ? 5 : 2.4));
        s.material.opacity = Math.max(0, s.userData.fire ? 1 - b.t / 0.6 : 0.75 * (1 - b.t / 4));
      }
      if (b.scorch) b.scorch.material.opacity = 0.55 * Math.min(1, Math.max(0, (20 - b.t) / 4));
      if (b.t > (b.scorch ? 20 : 4)) {
        scene.remove(b.light, ...b.parts);
        if (b.flash) scene.remove(b.flash);
        if (b.scorch) scene.remove(b.scorch);
        blasts.splice(i, 1);
      } else if (b.t > 4 && b.parts.length) {
        scene.remove(b.light, ...b.parts);
        b.parts = [];
      }
    }
  }

  /* ================= UI ================= */
  // (benchShot: the look bench's shot, the figure alone (ui/lookBench.js cleanRigShot through setBenchShot): no selection
  // ring, no IK handles or bone gizmos, no motion paths or ghosts, no objects on the bench beside him; the user's Rig
  // keeps them all, its View › Overlays untouched)
  let selected = null, allMode = false, fireMode = false, pullOn = false, benchShot = false;
  // (FEAT-377 WP-HEADCLOTH4: 🤏 Pull the skin, the Rig's tool beside ✋ Pull the cloth: a plain drag on his face pulls his head's skin)
  let skinPullOn = false;
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.52, 40), new THREE.MeshBasicMaterial({ color: '#f1ead8', transparent: true, opacity: 0.8, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.02;
  ring.visible = false;
  scene.add(ring);
  // (WP-ANATOMY2, FEAT-439 stage 2: the anatomy view on the selected agent, ui/anatomyGroup.js: a person his skeleton and
  // muscles; an animal's stand-in its skin and x-ray only (no anatomy data for it yet); anything else none. Made on first
  // use: the right pane's group, rig/rigWorkbenchPanel.js anatomyGroup)
  let rigAnatomy = null;
  const rigAnat = () => (rigAnatomy ??= anatomyGroup({
    target: () => {
      if (standIn) return standInAgent?.kind === 'vehicle' ? null : { group: standIn.root, label: standInName ?? 'this animal' };
      if (!people() || !(kind === 'human' || kind === 'squad')) return null;
      return selected?.fig ? { fig: selected.fig } : null;
    },
    camera: () => camera,
    controls: () => controls,
  }));
  function select(e) {
    selected = e;
    agentUI?.refreshBody?.();
    objPropsUI?.refresh();
    const i = soldiers.indexOf(e);
    if (i >= 0) $('memberSel').value = String(i);
    onChange();
    edRefresh();
  }
  function onChange() {
    const e = selected;
    if (!e) return;
    // (the agent he is: what changed kept in the library, rig/agentPanel.js autosave)
    agentUI?.touch?.();
    $('selName').textContent = e.name;
    $('selState').textContent = (e.d.dead ? 'down' : LABELS[e.fig.shown] || e.fig.shown) + (e.fig.armed ? '' : ' · unarmed') + ' · ' + e.hp + ' HP';
    const hp = $('selHp');
    hp.style.width = e.hp + '%';
    hp.style.background = e.hp > 50 ? 'var(--ok)' : e.hp > 25 ? 'var(--accent)' : 'var(--hurt)';
    root.querySelectorAll('[data-a]').forEach((b) => {
      b.classList.toggle('on', !e.d.dead && b.dataset.a === e.fig.shown);
      // greyed out: what the weapon in his hands does not allow (ai/weapons.js)
      const no = !e.fig.allows(b.dataset.a);
      b.disabled = no;
      b.title = no ? skillWhyNot({ handling: e.fig.handling, skills: e.fig.skills }, b.dataset.a) || whyNot(e.fig.handling, b.dataset.a) : '';
    });
    showHandling(e);
    showWeapons(e);
    showLights(e);
    if (document.activeElement !== $('skillSel')) $('skillSel').value = e.skill ?? 'regular';
    if (document.activeElement !== archSel) archSel.value = e.archetype ?? 'soldier';
    refreshTree();
    showLoadout(e);
  }
  /* ---------- the loadout (ai/loadout.js): role, every item, fitness; the weight and what it does ---------- */
  // eslint-disable-next-line no-var
  var loReady = false;
  // eslint-disable-next-line no-var
  var attachUi = null; // (the Attachments panel: rig/attachPanel.js)
  const loCtl = {};
  for (const r of ROLE_KEYS) $('loRole').appendChild(Object.assign(document.createElement('option'), { value: r, textContent: ROLES[r].label }));
  const LO_LABELS = { primary: KIT_PRIMARY, sidearm: SIDEARM, pack: PACK, armour: ARMOUR, radio: RADIO, medkit: MEDKIT, breather: BREATHER };
  for (const [key, F] of Object.entries(KIT_FIELDS)) {
    if (F.obj) continue; // (the Agent tab's kit: rig/agentPanel.js)
    const lab = document.createElement('label');
    lab.className = 'sl';
    const name = Object.assign(document.createElement('span'), { textContent: F.label.replace(/ \(.*\)$/, '') });
    lab.appendChild(name);
    let input;
    if (F.options) {
      input = document.createElement('select');
      input.style.gridColumn = '2/4';
      for (const o of F.options) input.appendChild(Object.assign(document.createElement('option'), { value: o, textContent: LO_LABELS[key]?.[o]?.label ?? o }));
      lab.appendChild(input);
    } else if (F.bool) {
      input = Object.assign(document.createElement('input'), { type: 'checkbox' });
      input.style.justifySelf = 'start';
      lab.appendChild(input);
    } else {
      input = Object.assign(document.createElement('input'), { type: 'range', min: F.min, max: F.max, step: F.step });
      const out = document.createElement('output');
      lab.append(input, out);
      loCtl[key + 'O'] = out;
    }
    input.setAttribute('aria-label', F.label);
    input.addEventListener(F.options || F.bool ? 'change' : 'input', () => {
      const v = F.bool ? input.checked : F.options ? input.value : +input.value;
      // (what it starts from: his kit made again from it, the blank person's or the soldier's, FEAT-274 WP-BLANKBODY)
      for (const t of gearTargets()) wearKit(t, key === 'base' ? { base: v } : { ...currentKit(t), [key]: v });
      onChange();
    });
    loCtl[key] = input;
    $('loFields').appendChild(lab);
  }
  $('loRole').onchange = () => {
    for (const t of gearTargets()) {
      t.role = $('loRole').value;
      wearKit(t, fullKit(t.role));
    }
    onChange();
  };
  $('loFit').oninput = () => {
    for (const t of gearTargets()) t.fitness = +$('loFit').value;
    onChange();
  };
  /** Put a kit on him: drawn (a new figure for the flame gun or bare hands), the primary in his hands. */
  function wearKit(e, kit) {
    e.kit = fullKit(undefined, kit);
    const lo = KIT_PRIMARY[e.kit.primary].rig;
    if ((lo === 'torch') !== (e.loadout === 'torch') || (lo === 'unarmed') !== (e.loadout === 'unarmed')) return e.setLoadout(lo);
    e.loadout = lo;
    e.fig.setLoadout(e.kit);
    applyGear(e.fig, e.skill, e.kit);
    e.fig.setArmour(e.kit.armour !== 'none');
    recoilChanged();
  }
  let loShown = '';
  /**
   * His kit: the one put on him, else his role's with the weapon he has; its primary the one in his hands (WP-RIGFIX5:
   * a kit given apart from his loadout, a squad's member's or one the Gear tab's primary changed, named another weapon
   * than the one he held: rig/heldWeapon.js).
   */
  const currentKit = (e) => heldKit(e.kit ?? fullKit(e.role ?? 'rifleman', e.loadout === 'torch' ? { primary: 'flamer' } : e.loadout === 'unarmed' ? { primary: 'none' } : KIT_PRIMARY[e.loadout] ? { primary: e.loadout } : {}), e.loadout, e.fig?.primaryKind);
  function showLoadout(e) {
    if (!loReady) return; // (not before the panel is made)
    attachUi?.refresh(e); // (rig/attachPanel.js)
    const kit = currentKit(e);
    const fit = e.fitness ?? 0.5;
    const key = JSON.stringify([kit, fit, e.role]);
    if (key === loShown) return;
    loShown = key;
    // (WP-RIGFIX5: the Agent tab's kit sections drawn again with it: they were drawn once, before he was on the stage,
    // with the agent's kit, and kept showing it while he held another weapon)
    agentUI?.refreshKit?.();
    if (document.activeElement !== $('loRole')) $('loRole').value = e.role ?? 'rifleman';
    for (const [k, F] of Object.entries(KIT_FIELDS)) {
      const c = loCtl[k];
      if (!c || document.activeElement === c) continue;
      if (F.bool) c.checked = !!kit[k];
      else c.value = kit[k] ?? (F.options ? F.options[0] : 0); // (no base named: the soldier's)
      if (loCtl[k + 'O']) loCtl[k + 'O'].textContent = String(kit[k]);
    }
    $('loFit').value = fit;
    $('loFitO').textContent = fit.toFixed(2);
    const W = kitMass(kit), M = mobility(W.total, { fitness: fit });
    $('loInfo').textContent = `${loadSummary(kit, fit)}. Accel ${M.accel.toFixed(1)} m/s²; vaults ${M.vault.toFixed(2)} m; ${M.ropeClimb ? 'climbs a rope' : 'too heavy to climb a rope'}; landings ×${M.fallK.toFixed(2)}; gear noise +${M.noiseDb.toFixed(1)} dB.${diveStowage(kit).bulk > 0 ? ' ' + diveSummary(kit, fit, e.skill) : ''}`;
    $('loItems').textContent = W.items.map(([n, kg]) => `${n}: ${kg} kg`).join(' · ');
  }
  loReady = true;
  /** The Gear tab's primary select and the handling of the weapon in his hands: grip, carry, aim, what it rules out. */
  function showHandling(e) {
    const sel = $('primarySel');
    if (sel && document.activeElement !== sel) sel.value = e.loadout === 'torch' || e.loadout === 'unarmed' ? e.loadout : e.fig.primaryKind;
    const H = HANDLING[e.fig.handling];
    if (!H || !$('handlingInfo')) return;
    const no = Object.keys(LABELS).filter((k) => !e.fig.allows(k)).map((k) => LABELS[k]);
    const slow = Object.entries(H.moves).filter(([, v]) => typeof v === 'number').map(([k, v]) => (k === 'drop' ? `drops up to ${v} m` : ['sprint', 'walk', 'crawl'].includes(k) ? `${k} ×${v}` : `${LABELS[k] ?? k} ×${v} slower`));
    $('handlingInfo').textContent = `${H.label}, ${H.mass} kg. Grip: ${H.grip}. Carry: ${H.carry}; aim: ${H.aim}.` + (no.length ? ` Not with it: ${no.join(', ')}.` : ' Every move allowed.') + (slow.length ? ` ${slow.join('; ')}.` : '');
  }
  /* ================= the Skills tab: deployed as, the tree in a few lines, the full tree in an overlay ================= */
  const archSel = $('archSel');
  for (const k of ARCHETYPE_KEYS) archSel.appendChild(Object.assign(document.createElement('option'), { value: k, textContent: ARCHETYPES[k].label }));
  /** (hoisted: the selection's refresh may come before the tree is drawn; onChange runs a few times a second: redrawn only when what they show has changed) */
  function refreshTree() {
    const e = selected;
    const key = e ? JSON.stringify([soldiers.indexOf(e), e.skills ?? null, e.archetype ?? 'soldier', e.kit ?? null, e.loadout, e.fig?.handling, !!e.d?.dead]) : '';
    if (key === refreshTree.key) return drawAnimNow(e);
    refreshTree.key = key;
    drawTreeSummary($('skillSum'), e);
    skillsOv?.refresh();
    animsOv?.ui?.refresh();
    drawAnimSummary();
    agentUI?.refreshSummary?.();
  }
  /** The Animate tab's "now playing" line (it changes as he plays). */
  function drawAnimNow(e) {
    const t = $('animSum')?.querySelector('.t');
    if (t && e?.fig) t.textContent = `Now: ${LABELS[e.fig.shown] ?? e.fig.shown ?? '–'}`;
  }
  /**
   * The overlays open beside the figure (rig/overlays.js, docked left): the view's picture moved
   * over to the free part on the right (the camera's view offset), so he stays in the middle of
   * what is left of it, live, as he plays what is clicked.
   */
  // eslint-disable-next-line no-var
  var viewShift = 0, skillsOv = null, animsOv = null;
  // the overlays open in the stage (under the editor's top bar), as its left dock: the outliner
  // makes room for them (CSS: .rigst.ed:has(.ov-back.in:not([hidden])) .ed-outliner), the
  // properties stay on the right, the figure framed between them (resize: viewFrame)
  const docked = (onClose) => ({
    host: root,
    onOpen: () => {
      // (without the editor's layout: the old side panel went under it)
      if (!ED) $('panel').classList.add('under');
      resize();
    },
    onClose: () => {
      if (!ED) $('panel').classList.remove('under');
      resize();
      onClose();
    },
  });
  /** The clips added to a man's skill tree for every agent of his kind (the node card's "for all agents of his kind"). */
  // eslint-disable-next-line no-var
  var kindClips = loadKindClips();
  /** His added clips (his own over his kind's) on him and his figure (ai/skills.js knows). */
  function setNodeClips(e, own) {
    e.ownNodeClips = own ?? null;
    e.nodeClips = mergedNodeClips({ kind: 'human', nodeClips: e.ownNodeClips }, kindClips);
    if (e.fig) e.fig.nodeClips = e.nodeClips;
  }
  /**
   * The full-size skill tree of the selected human, as an overlay over the stage (its left dock),
   * he beside it: a skill clicked shows its card (learn or forget it; ▶ its animations on him; + Add
   * animation, for him or all of his kind; ＋ New animation…; ✕ an added one off).
   */
  function openSkills() {
    if (!selected) return null;
    const e = selected;
    if (tabsEl.querySelector('button.on')?.dataset.tab !== 'skills') clickTab('skills');
    skillsOv = openSkillsOverlay(e, {
      setTree: () => onChange(),
      onPreview: (act) => {
        if (LABELS[act] && e.fig.allows(act)) e.play(act);
      },
      play: (id) => {
        if (!LABELS[id]) return toast(`${id}: not a clip of this figure`);
        if (!e.fig.allows(id)) return toast(`${e.name}: ${figCheck(id)?.why ?? 'not now'}`);
        playAct(id);
      },
      label: (id) => LABELS[id] ?? id,
      clips: () => animationGroups({ kind: 'human' }).map((g) => [g.group, g.clips.map((c) => [c.id, c.label])]),
      nodeClips: (n) => nodeClipsOf({ kind: 'human', nodeClips: e.ownNodeClips ?? null }, n, kindClips),
      addClip: (n, id, scope) => {
        if (scope === 'kind') {
          kindClips.human = addNodeClip({ nodeClips: kindClips.human ?? null }, n, id).nodeClips;
          saveKindClips(kindClips);
        }
        setNodeClips(e, scope === 'kind' ? e.ownNodeClips : addNodeClip({ nodeClips: e.ownNodeClips ?? null }, n, id).nodeClips);
        onChange();
      },
      removeClip: (n, id, scope) => {
        if (scope === 'kind') {
          kindClips.human = removeNodeClip({ nodeClips: kindClips.human ?? null }, n, id).nodeClips;
          if (!kindClips.human) delete kindClips.human;
          saveKindClips(kindClips);
        }
        setNodeClips(e, scope === 'kind' ? e.ownNodeClips : removeNodeClip({ nodeClips: e.ownNodeClips ?? null }, n, id).nodeClips);
        onChange();
      },
      newClip: (n) => openNew({ node: n, stack: true }),
      ...docked(() => (skillsOv = null)),
    });
    return skillsOv;
  }
  $('openTree').onclick = openSkills;
  // the Agent tab (rig/agentPanel.js): the selected human as one agent: name, kind, skills, gear, clothing and looks; the library; the squad designer
  // eslint-disable-next-line no-var
  var agentUI = null;
  // eslint-disable-next-line no-var
  var anatomyMode = 'off';
  // eslint-disable-next-line no-var
  var agentOpts = null;
  agentUI = mountAgentPanel($('agentPanel'), (agentOpts = {
    // (WP-RIGLAYOUT: his voice in the ✏️ Clip pane, beside his emotions and the soundtrack)
    panes: { looks: $('looksPanel'), body: $('bodyPanel'), skills: $('kindSkills'), gear: $('gearPanel'), voice: $('voicePanel') },
    openVoice: () => globalThis.__rigWorkbenchPanel?.openPane?.('clip'),
    host: root,
    selected: () => selected,
    // an agent of the library onto the figure, whole (the picker: editor/editor.js rigMenu)
    applyAgent: (e, Ag) => applyAgent(e, Ag),
    onAgent: (Ag) => {
      showSections(Ag.kind);
      syncStandIn(Ag);
      syncCompanion(Ag);
      opts.onAgent?.(Ag);
    },
    placeSquad: opts.placeSquad ? (node) => opts.placeSquad(node) : null,
    openGroups: opts.openGroups ? (Ag) => opts.openGroups(Ag) : null,
    openSkills,
    openAnims,
    showAnims: () => openAnims(),
    treeSummary: (el) => drawTreeSummary(el, selected),
    archetypes: ARCHETYPE_KEYS.map((k) => [k, ARCHETYPES[k].label]),
    deployAs: (k) => selected && deployAs(selected, k),
    primaries: [...PRIMARIES.map((k) => [k, HANDLING[k].label])],
    primary: () => (selected ? (selected.loadout === 'torch' || selected.loadout === 'unarmed' ? selected.loadout : selected.fig.primaryKind) : 'rifle'),
    setPrimary: (k) => {
      $('primarySel').value = k;
      $('primarySel').onchange();
    },
    sidearms: Object.keys(SIDEARM).map((k) => [k, SIDEARM[k].label]),
    sidearm: () => (selected ? currentKit(selected).sidearm : 'none'),
    setSidearm: (k) => {
      for (const t of gearTargets()) wearKit(t, { ...currentKit(t), sidearm: k });
      onChange();
    },
    // the Agent tab's kit (PLAN3 EV: rig/agentPanel.js drawKit): his kit as it is on him, and a new one put on him (the
    // figure made again where the primary needs it: wearKit), drawn at once (the live preview)
    kit: () => (selected ? currentKit(selected) : null),
    setKit: (k) => {
      if (!selected) return;
      wearKit(selected, k);
      onChange();
    },
    // (what his kit costs on him: its pieces and their triangles, the time to put it on)
    kitStats: () => {
      const K = selected?.fig?.kitGear;
      if (!K) return null;
      let tris = 0;
      for (const p of [...K.parts, ...K.cloth]) p.traverse((m) => m.isMesh && (tris += (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3));
      return { pieces: K.parts.length + K.cloth.length, tris: Math.round(tris), ms: selected.fig.kitMs ?? null };
    },
    openTab: (t) => clickTab(t),
    setLooks: (L) => {
      // (kept on him: a new figure, after a change of loadout or of what he is deployed as, wears them too)
      if (!selected) return;
      const garment = (selected.looks?.garment ?? 'none') !== (L?.garment ?? 'none') || (L?.garment && L.garment !== 'none' && selected.looks?.garmentColour !== L.garmentColour);
      selected.looks = L;
      // (a period garment on or off, or its colour: what he wears made again: outfitFor)
      if (garment) selected.makeFigure();
      else looksOn(selected);
    },
    // his body (rig/bodyPanel.js): on his figure and in his hit tests; the x-ray and echo on every figure here
    body: () => selected?.body ?? null,
    setBody: (B) => {
      if (!selected) return;
      selected.body = selected.d.body = B;
      // (WP-HANDSPLIT: only his hands' anatomy: on his person's body, looksOn)
      if (ownBody(B)) selected.fig.setBody(B);
      else (selected.fig.personBodyOf = 0), looksOn(selected);
    },
    anatomy: (m) => {
      anatomyMode = m;
      for (const s of soldiers) s.fig.showAnatomy(m);
    },
    anatomyMode: () => anatomyMode,
    // the sculpt mode (rig/sculptPanel.js): his muscle, fat, skin and brushes, the figure large beside its panel
    // a dog's or an animal's groom on a stand-in (rig/groomPanel.js)
    // (✂ Groom… for every kind: a man's in the sculpt mode's Groom tab, on him; a dog's or an animal's on its own)
    openGroom: (A) => {
      if (A?.kind !== 'human') return openGroomStandIn(A);
      const S = agentOpts?.openSculpt?.();
      S?.setTab?.('groom');
      return S;
    },
    // (FEAT-273: his head made on the head: the sculpt mode's Face tab, its preset, skin and age; a garment in 📦 Objects)
    openFace: () => {
      const S = agentOpts?.openSculpt?.();
      S?.setTab?.('face');
      return S;
    },
    openObject: opts.openObject ? (id) => opts.openObject(id) : null,
    openSculpt: () => {
      const man = selected;
      if (!man) return null;
      if (tabsEl.querySelector('button.on')?.dataset.tab !== 'body') clickTab('body');
      // (the sculpt panel is the left dock; the right dock folds away: the figure framed in the free stage)
      root.classList.add('sculpting');
      return openSculpt({
        renderer, camera, controls, scene, man, host: root,
        reframe: () => resize(),
        // (FEAT-355: the face test's clean view while his face is framed)
        cleanView: (on) => setCleanView(on),
        onClose: () => (root.classList.remove('sculpting'), resize()),
        setBody: (B, { live } = {}) => {
          man.body = man.d.body = B;
          man.fig.setBody(B);
          if (!live) agentUI?.refreshBody();
        },
        // (his groom, the Groom tab: his looks on him and in the agent, rig/groomPanel.js)
        setLooks: (L) => {
          man.looks = L;
          looksOn(man);
          agentUI?.setGroom?.(L.groom ?? null, L);
        },
        anatomy: (m) => {
          anatomyMode = m;
          for (const s of soldiers) s.fig.showAnatomy(m);
        },
        anatomyMode: () => anatomyMode,
        // (WP-HEADCLOTH4: the Head tab's 🤏 Pull the skin, the same tool as the anim pane's)
        skinPullTool: { on: () => skinPullOn, set: (v) => setSkinTool(v) },
        // (FEAT-383: the 🙂 Head tab's 💾 Save as preset: this browser's 📦 library, then the project's)
        store: async () => (await import('../objects/modelStore.js')).modelStore(),
      });
    },
  }));
  // (View › Overlays, FEAT-255: what is drawn over the figure, the user's choice kept in localStorage)
  var rigOverlays = loadOverlays();
  function setOverlay(key, on) {
    rigOverlays = saveOverlays({ ...rigOverlays, [key]: on });
    bench?.setOverlays(overlaysNow());
    showHitZones();
    viewOptionsChanged('rig');
  }
  globalThis.__rigOverlays = { get: () => ({ ...rigOverlays }), set: setOverlay };
  /**
   * (FEAT-355) the face test's clean view: while his face is framed close, the Rig's overlays off (the collision boxes, the
   * bone lines, the IK handles, the hit areas, the selection ring and the gizmos: the bench shot's), the user's View ›
   * Overlays untouched and put back as it ends.
   */
  function setCleanView(on) {
    benchShot = !!on;
    if (on) {
      ring.visible = false;
      if (ikDrag.object) ikDrag.detach();
      if (boneDrag.object) boneDrag.detach();
      if (TR.gizmos) (TR.gizmos.visible = false), (TR.gizmos.mark.visible = false);
      if (TR.lines) TR.lines.visible = false;
      bench?.setOverlays(Object.fromEntries(Object.keys(rigOverlays).map((k) => [k, false])));
      showZones(false);
    } else {
      bench?.setOverlays(overlaysNow());
      showHitZones();
    }
  }
  /**
   * WP-RIGCLOSE (FEAT-446 stage 3): in a close-up of a region the Rig's outlines (the collision boxes and the ragdoll's
   * bodies and joints, the bones' lines, the IK handles, the hit areas) are not drawn over him, so the region is clear; the
   * workbench says when (o.onOutlines: rig/closeUp.js closeUpOutlines; its ✏ Outlines, a hit or skeleton section opened).
   * The user's View › Overlays are kept as they are, only masked while it lasts.
   */
  var closeQuiet = false;
  function overlaysNow() {
    return closeQuiet ? { ...rigOverlays, boxes: false, ik: false, bones: false, zones: false } : rigOverlays;
  }
  function setCloseQuiet(q) {
    if (closeQuiet === !!q) return;
    closeQuiet = !!q;
    if (!benchShot) bench?.setOverlays(overlaysNow());
    showHitZones();
  }
  globalThis.__rigCloseQuiet = () => closeQuiet;
  /**
   * WP-RIGCLOSEUP (the lead's shot of ?pick=cr:gorilla&closeUp=animalHead: the hit-zone boxes, the joints and a big green
   * bounds box over its face): a creature's close-up is framed by the stage itself (its workbench item is its rig file's, a
   * creature's layout, no close-up row), so the workbench never says to hide the outlines. Hidden while its camera is on it,
   * unless Damage on click is on, the workbench's ✏ Outlines pressed or a section of rigLayout.json closeUp.outlines.backFor
   * (the hit zones, Hit damage, Skeleton & IK, View) opened.
   */
  var creatureClose = null;
  function creatureQuiet() {
    if (!creatureClose || !closeUpWas || standIn?.kind !== 'creature' || standIn.figure !== creatureClose) return false;
    const P = globalThis.__rigWorkbenchPanel;
    return !fireMode && !P?.outlinesOn && !outlinesBackFor(P?.section) && !outlinesBackFor(P?.leftFocus);
  }
  /** WP-RIGCLOSEUP: the outlines as the close-up wants them now (Damage on click switched, a creature's close-up framed or left). */
  function closeQuietNow() {
    const P = globalThis.__rigWorkbenchPanel;
    const shown = typeof P?.outlinesShown === 'function' ? P.outlinesShown() : true;
    setCloseQuiet((!shown && !fireMode) || creatureQuiet());
  }
  /**
   * WP-RIGLAYOUT2 (FEAT-446 stage 2): the workbench's 🔍 Close-up on a region of the selected man (rigLayout.json closeUp,
   * rig/closeUp.js closeUpFrame): the camera before it, the near plane brought in as close as the region needs (at most its
   * nearDefault: a hand or the face close up was cut by the 5 cm plane before), where it was kept for Whole. → a message
   * for the panel's status, or '' when framed.
   */
  var closeUpWas = null;
  function frameCloseUp(region) {
    const R = closeUpRegion(region);
    if (R.id === 'all') {
      const w = dropCloseUp();
      if (w) {
        camera.position.copy(w.p);
        controls.target.copy(w.t);
        controls.update();
      }
      return '';
    }
    // (WP-ANIMALTOOLS: an animal's region, a dog's, a cat's, a horse's stand-in: at its own bones by their names, its sizes × its
    // shoulder height, rigLayout.json closeUp.creature; rig/closeUp.js creatureCloseUpPoints)
    if (R.layout === 'animal') return frameCreatureCloseUp(R);
    const man = (kind === 'human' || kind === 'squad') && !standInFor ? selected ?? soldiers[0] : null;
    const f = man?.fig;
    if (!f?.bones) return 'A close-up needs a person on the stage.';
    f.group.updateMatrixWorld(true);
    const pts = [];
    for (const at of R.at ?? []) {
      // (the face's middle as the face test has it: operator/rig.js headPoint, faceTest.json frame.middle)
      if (at === 'face') {
        const M = FACE_TEST_RULES.frame.middle;
        pts.push((typeof f.headPoint === 'function' && M ? f.headPoint(M[0], M[1], M[2]) : f.bones.head.getWorldPosition(new THREE.Vector3())).toArray());
      } else if (f.bones[at]) pts.push(f.bones[at].getWorldPosition(new THREE.Vector3()).toArray());
    }
    const front = new THREE.Vector3(0, 0, 1).applyQuaternion(f.group.getWorldQuaternion(new THREE.Quaternion())).setY(0);
    const F = closeUpFrame(pts, front.toArray(), { fov: camera.fov, aspect: camera.aspect, half: R.half, halfW: R.halfW, lift: R.lift ?? 0, spread: R.spread ?? 0, yaw: R.yaw ?? 0, pitch: R.pitch ?? 0, near: CLOSE_UP.near });
    return putCloseUp(F);
  }
  /**
   * The camera put where a close-up frames (the place before it kept for Whole). WP-ANIMALFIX: the orbit's least distance
   * brought in with it (rig/closeUp.js closeUpOrbitMin; the stage's 1 m pushed a cat's head close-up back to the whole cat,
   * a person's face to his head and shoulders), its own back for Whole. → '' or why not.
   */
  function putCloseUp(F) {
    if (!F) return 'Nothing of that region to frame.';
    closeUpWas ??= { p: camera.position.clone(), t: controls.target.clone(), near: camera.near, min: controls.minDistance };
    controls.minDistance = closeUpOrbitMin(F.dist, closeUpWas.min);
    controls.target.fromArray(F.target);
    camera.position.fromArray(F.position);
    camera.near = F.near;
    camera.updateProjectionMatrix();
    camera.lookAt(controls.target);
    controls.update();
    root.classList.add('closeUpOn');
    return '';
  }
  /** WP-ANIMALFIX: a close-up left (its near plane and the orbit's least distance back; the camera where it is). → what was kept, or null. */
  function dropCloseUp() {
    const w = closeUpWas;
    if (!w) return null;
    closeUpWas = null;
    root.classList.remove('closeUpOn');
    // (WP-RIGCLOSEUP: a creature's close-up left: its outlines as View › Overlays has them again)
    if (creatureClose) (creatureClose = null), closeQuietNow();
    camera.near = w.near;
    camera.updateProjectionMatrix();
    controls.minDistance = w.min ?? controls.minDistance;
    return w;
  }
  /**
   * WP-ANIMALTOOLS (FEAT-466): an animal's close-up on its stand-in (a dog, an animal): its bones by name (rig/beastClips.js
   * bonesOf: a part-built one's and a skinned beast's alike), the region's points let down toward its root's height
   * (R.drop: its paws), framed as a person's with the region's sizes × its shoulder height (S.tall).
   */
  function frameCreatureCloseUp(R) {
    const S = standIn;
    // (WP-ANIMALEYES: a creature's stand-in too, an ape's or a monkey's: its bones by their names, rig/beastClips.js bonesOf)
    const F = S && ['dog', 'animal', 'creature'].includes(S.kind) ? S.figure : null;
    if (!F?.root) return 'A close-up of an animal needs the animal on the stage.';
    F.root.updateMatrixWorld(true);
    const named = {};
    for (const [n, o] of Object.entries(beastBonesOf(F))) if (o?.isObject3D) named[n] = o.getWorldPosition(new THREE.Vector3()).toArray();
    const ground = F.root.getWorldPosition(new THREE.Vector3()).y;
    const front = new THREE.Vector3(0, 0, 1).applyQuaternion(F.root.getWorldQuaternion(new THREE.Quaternion())).setY(0);
    // (WP-ANIMALFIX: the maths pure, rig/closeUp.js creatureCloseUpFrame)
    return putCloseUp(creatureCloseUpFrame(named, R, { ground, front: front.toArray(), size: S.tall ?? 1, fov: camera.fov, aspect: camera.aspect }));
  }
  // the anatomy view (x-ray, echo): the top bar's View menu (not the properties panel); and the overlays over the figure
  // switched off and on (FEAT-255, rig/viewToggles.js: boxes, IK handles, bones, ghosts, motion paths; kept for the user)
  // (FEAT-514, WP-MEASURE: the 📏 length scale beside the man and the 📏 Measure panel, rig/measurePanel.js: View › Show; his
  // body sized by measurements through the Agent tab's own setter, its sliders following)
  var measureTool = mountMeasure({
    scene, camera, dom: renderer.domElement, top: 56,
    figure: () => (selected ?? soldiers[0])?.fig ?? null,
    body: () => (selected ?? soldiers[0])?.body ?? null,
    setBody: (B) => {
      const man = selected ?? soldiers[0];
      if (!man) return;
      man.body = man.d.body = B;
      man.fig.setBody(B);
      agentUI?.refreshBody?.();
    },
  });
  if (qs.get('rigDebug')) globalThis.__rigMeasure = measureTool;
  registerViewOptions('rig', () => [
    // (FEAT-381: what was the workbench's View button: what is drawn of the item, Follow, LOD, the ground)
    ...(globalThis.__rigWorkbenchPanel?.viewMenu?.() ?? []),
    {
      title: 'Overlays',
      items: RIG_OVERLAYS.map(({ key, label, hint }) => ({
        key: 'overlay-' + key,
        label,
        hint,
        on: rigOverlays[key],
        select: () => setOverlay(key, !rigOverlays[key]),
      })),
    },
    {
      title: 'Show',
      items: [
        {
          key: 'hitAreas',
          label: 'Hit areas',
          hint: 'the hit zones drawn on the figures (the same switch as the workbench’s View › Zones)',
          on: hitAreasOn(),
          select: () => setHitAreas(!hitAreasOn()),
        },
        {
          // (FEAT-314: the ground traces plain to find: the workbench's View › Ground, its footprints and marks)
          key: 'footprints',
          label: '👣 Footprints',
          hint: 'the traces it leaves in a bed of soil under it as its clips play (the workbench’s View › Ground)',
          on: !!globalThis.__rigWorkbenchPanel?.curItem?.().view?.ground,
          select: () => globalThis.__rigWorkbenchPanel?.toggleView?.('ground'),
        },
        {
          // (FEAT-514: rig/measurePanel.js; &ruler=1)
          key: 'ruler',
          label: '📏 Ruler',
          hint: 'a length scale beside him on the floor: cm, feet and inches, its top at his height',
          on: !!measureTool?.isRuler(),
          select: () => (measureTool?.ruler(), viewOptionsChanged('rig')),
        },
        {
          // (FEAT-514: &measure=1, &measure=waist)
          key: 'measure',
          label: '📏 Measure…',
          hint: 'his girths and lengths (head, neck, chest, waist, hips, limbs; height, arm, inside leg…) in cm and inches, drawn on him; a free tape; his body sized to measurements typed in',
          on: !!measureTool?.isOpen(),
          select: () => (measureTool?.open(), viewOptionsChanged('rig')),
        },
      ],
    },
    {
      title: 'Anatomy',
      items: [
        ['off', 'Skin', 'The figure as it is'],
        ['xray', '🦴 X-ray', 'His bones, through him (what a round or a blade meets)'],
        ['echo', '🫀 Echo', 'His vessels and organs, through him'],
      ].map(([key, label, hint]) => ({
        key,
        label,
        hint,
        on: anatomyMode === key,
        select: () => {
          anatomyMode = key;
          for (const s of soldiers) s.fig.showAnatomy(key);
          viewOptionsChanged('rig');
        },
      })),
    },
  ]);
  /**
   * A dog's or an animal's agent groomed (the Looks section's ✂ Groom…): on a stand-in of its kind on
   * the stage (rig/groomPanel.js openCreatureGroom), its groom saved with the agent.
   */
  function openGroomStandIn(A) {
    if (!A || (A.kind !== 'dog' && A.kind !== 'animal')) return null;
    root.classList.add('sculpting');
    resize();
    return openCreatureGroom({
      renderer, camera, controls, scene, host: root, A,
      reframe: () => resize(),
      setGroom: (g, base) => agentUI?.setGroom?.(g, base),
      // (Save as species preset: the coat written into the creature's 📦 entry too, this browser's library saved to the project: FEAT-275)
      saveCoat: async (sp, coat, g) => saveCoatToEntry(sp, coat, g, { store: (await import('../objects/modelStore.js')).modelStore() }),
      // (the men on the stage out of the way meanwhile)
      hideOthers: (on) => ((standInGroom = on), soldiers.forEach((s) => (s.fig.group.visible = !on))),
      // (its stand-in built again with its coat as groomed)
      onClose: () => (root.classList.remove('sculpting'), resize(), syncStandIn(agentUI?.agent())),
    });
  }
  /**
   * (WP-APEFUR, FEAT-377) An ape's or a monkey's stand-in groomed (its Looks pane's ✂ Groom its coat…, ?groomCoat=1): its coat
   * zones and brushes on its sculpted fur (rig/groomPanel.js openPrimateGroom), kept into its creature's 📦 entry by ⭐ Keep.
   */
  async function openPrimateGroomStandIn(Ag) {
    if (!standIn?.figure?.ape) return null;
    root.classList.add('sculpting');
    resize();
    return openPrimateGroom({
      renderer, camera, controls, scene, host: root, S: standIn, type: Ag.creature?.type,
      label: CREATURE_STAND_INS[Ag.creature?.type]?.label,
      reframe: () => resize(),
      saveCoat: async (sp, coat, g) => saveCoatToEntry(sp, coat, g, { store: (await import('../objects/modelStore.js')).modelStore() }),
      onClose: () => (root.classList.remove('sculpting'), resize()),
    });
  }
  /* ---------- a dog's, an animal's or a vehicle's agent: its own figure in the human's place (rig/standIn.js) ---------- */
  // eslint-disable-next-line no-var
  var standIn = null, standInGroom = false, standInFor = null, standInCam = null, standInName = null, standInAgent = null, standInPaint = null;
  /**
   * The agent picked (the 🦴 Rig picker's Dogs, Animals, Vehicles): one not human stood in for by its
   * own figure (the men hidden, the camera on it), its clips in the Animations section (held: one
   * picked plays), its kind's skills in Skills. A human again (or another object): the men back.
   */
  /** 🦴 Keys: the stand-in's moves by keys and IK (rig/beastClipPanel.js). */
  // eslint-disable-next-line no-var
  var keysEd = null, standInBones = null, standInZones = null, standInZonePick = null;
  /** Its hit zones drawn on it (sim/creatureZones.js) while the Hit zones section is open; its list in the section. */
  function setStandInZones(on) {
    if (standInZones && (!on || standInZones.F !== standIn?.figure)) {
      standInZones.dispose();
      standInZones = null;
    }
    if (on && !standInZones && standIn?.figure && standIn.kind !== 'vehicle' && standIn.kind !== 'creature' && standIn.kind !== 'rigItem') {
      standInZones = creatureHitZones(standIn.figure, standIn.tall);
      standInZones.F = standIn.figure;
      scene.add(standInZones.group);
      standInZones.light(standInZonePick);
    }
    drawStandInZones();
  }
  function drawStandInZones() {
    const host = $('standInZones');
    if (!host) return;
    host.replaceChildren();
    if (!standInAgent) return;
    // (a creature of a renderer of its own or a vehicle: its hit zones are in the Rig workbench's Hit zones section)
    if (standInAgent.kind === 'vehicle' || standInAgent.kind === 'creature' || standInAgent.kind === 'rigItem') {
      host.append(mk('div', 'lab', 'Its hit zones'), mk('p', 'hint', 'Its hit zones are the workbench’s: open 🧩 Rig workbench, then Hit zones.'));
      return;
    }
    host.append(mk('div', 'lab', 'Its hit zones'));
    const list = mk('div', 'list zones');
    for (const z of standInZones?.zones ?? []) {
      const b = mk('button', z.k === standInZonePick ? 'on' : '', '');
      b.type = 'button';
      b.dataset.zone = z.k;
      const dot = mk('span', 'swatch', '');
      dot.style.cssText = `display:inline-block;width:.8em;height:.8em;border-radius:50%;margin-right:.4em;background:${z.color}`;
      b.append(dot, `${z.label} ×${z.mult}`);
      b.title = z.effect;
      b.addEventListener('click', () => pickStandInZone(standInZonePick === z.k ? null : z.k));
      list.append(b);
    }
    const Z = standInZones?.zones.find((z) => z.k === standInZonePick);
    host.append(list, mk('p', 'hint', Z ? `${Z.label}: ×${Z.mult} damage; ${Z.effect}.` : 'Every four-legged creature’s: a round in the world does its zone’s × (the head drops it, a leg makes it limp). Click a zone on it, or in the list.'));
  }
  function pickStandInZone(k) {
    standInZonePick = k;
    standInZones?.light(k);
    drawStandInZones();
  }
  function openKeys() {
    if (!standIn?.keys) return toast(standIn ? 'It has no bones to key' : 'Its figure is still being built');
    keysEd?.close();
    setStandInBones(false);
    const clips = animationGroups(standInAgent ?? {}).flatMap((g) => g.clips.map((c) => ({ id: c.id, label: c.label })));
    const D = docked(() => {});
    keysEd = openBeastKeys({ S: standIn, scene, camera, renderer, controls, name: standInName, clips, host: D.host, onSaved: () => drawStandIn(standInAgent), onClose: () => ((keysEd = null), D.onClose(), drawStandIn(standInAgent)) });
    D.onOpen();
  }
  /** 🦴 Keys on the dragon (FEAT-208, PLAN3 HM): its bones and its clips by keys over the trail's pose (rig/dragon.js keysStandIn). */
  function openDragonKeys() {
    const S = dragonRig?.keysStandIn();
    if (!S) return toast('The dragon is still being built');
    keysEd?.close();
    const clips = [...Object.entries(DRAGON_ACTS).map(([id, label]) => ({ id, label })), { id: 'wingbeat', label: 'Wingbeat (its wings, by their phase)' }];
    const D = docked(() => {});
    keysEd = openBeastKeys({ S, scene, camera, renderer, controls, name: 'dragon', clips, host: D.host, onClose: () => ((keysEd = null), (dragonRig.keys = null), D.onClose()) });
    D.onOpen();
  }
  globalThis.__rigDragonKeys = () => (openDragonKeys(), keysEd);
  /** 🦴 Keys on the phoenix (FEAT-208, PLAN3 HM): its bones and its clips by keys over its pose (rig/phoenix.js keysStandIn). */
  function openPhoenixKeys() {
    const S = phoenixRig?.keysStandIn();
    if (!S) return toast('The phoenix is still being built');
    keysEd?.close();
    const clips = [...Object.entries(PHOENIX_ACTS).map(([id, label]) => ({ id, label })), { id: 'wingbeat', label: 'Wingbeat (its wings, by their phase)' }];
    const D = docked(() => {});
    keysEd = openBeastKeys({ S, scene, camera, renderer, controls, name: 'phoenix', clips, host: D.host, onClose: () => ((keysEd = null), (phoenixRig.keys = null), D.onClose()) });
    D.onOpen();
  }
  globalThis.__rigPhoenixKeys = () => (openPhoenixKeys(), keysEd);
  function setStandInBones(on) {
    if (standInBones) {
      scene.remove(standInBones);
      standInBones.userData.dispose();
      standInBones = null;
    }
    if (on && standIn?.keys) scene.add((standInBones = skeletonLines(standIn.figure)));
  }
  async function syncStandIn(Ag) {
    const key = kind === 'human' && standsIn(Ag) ? standInKey(Ag) : null;
    if (!key && (kind === 'human' || kind === 'squad')) needHumans();
    drawStandIn(key ? Ag : null);
    standInAgent = key ? Ag : null;
    standInName = key
      ? Ag.name ||
        (Ag.kind === 'creature'
          ? CREATURE_STAND_INS[Ag.creature?.type]?.label ?? Ag.creature?.type ?? 'creature'
          : Ag.kind === 'animal'
            ? Ag.animal?.species ?? 'animal'
            : Ag.kind === 'vehicle'
              ? Ag.vehicle?.type ?? 'vehicle'
              : 'dog')
      : null;
    // (its name in the side panel: a stand-in is not the selected soldier)
    $('selName').textContent = standInName ?? selected?.name ?? 'Soldier 1';
    $('selState').textContent = standInName ? 'stand-in' : selected ? (selected.d.dead ? 'down' : LABELS[selected.fig.shown] || selected.fig.shown) + (selected.fig.armed ? '' : ' · unarmed') + ' · ' + selected.hp + ' HP' : 'idle · 100 HP';
    if (key === standInFor) return void edRefresh();
    // (its clips' panel was the one before's: closed; a human's opens on him)
    if (standInFor) animsOv?.overlay?.close();
    standInFor = key;
    keysEd?.close();
    keysEd = null;
    setStandInBones(false);
    if (standIn) {
      standIn.dispose();
      standIn = null;
    }
    setStandInZones(false);
    standInZonePick = null;
    // (WP-ANIMALFIX: a close-up of the one before left: its near plane and orbit back; the place before it is the stand-in's)
    const wasClose = dropCloseUp();
    if (!key) {
      root.classList.remove('standin');
      for (const s of soldiers) s.fig.group.visible = true;
      if (standInCam) {
        camera.position.copy(standInCam.p);
        controls.target.copy(standInCam.t);
        controls.update?.();
        standInCam = null;
      }
      edRefresh();
      return;
    }
    root.classList.add('standin');
    let S;
    try {
      S = await buildStandIn(Ag);
    } catch (err) {
      console.warn('[rig] stand-in', err);
      toast(`Its figure could not be built: ${err?.message ?? err}`);
      return;
    }
    if (standInFor !== key || disposed) return void S.dispose();
    standIn = S;
    // (?rigDebug=1: the stand-in on window.__rigStandIn, for the browser checks: FEAT-169's weather on it)
    if (qs.get('rigDebug')) globalThis.__rigStandIn = () => standIn;
    scene.add(S.root);
    // the camera on it, from its side, framed by its height (kept: back to the men after)
    standInCam ??= wasClose ? { p: wasClose.p.clone(), t: wasClose.t.clone() } : { p: camera.position.clone(), t: controls.target.clone() };
    const c = new THREE.Vector3(0, S.tall * 0.6, 0), r = Math.max(0.6, S.tall * 1.6);
    controls.target.copy(c);
    camera.position.copy(c).add(new THREE.Vector3(r * 2.0, r * 0.7, r * 1.4));
    controls.update?.();
    // (WP-ANIMALFIX: the workbench in an animal's close-up (?closeUp= applied before its stand-in was built again, its kit or
    // groom changed): framed on its region again, not left on the whole of it with the row still saying Head)
    const cu = globalThis.__rigWorkbenchPanel?.closeUp;
    if (cu && cu !== 'all' && ['dog', 'animal'].includes(S.kind) && closeUpRegion(cu, 'animal').id !== 'all') frameCloseUp(closeUpRegion(cu, 'animal').id);
    drawStandIn(Ag);
    setStandInZones(root.dataset.section === 'hit');
    edRefresh();
    // (its figure in: the workbench's sections drawn for it, its keys among them)
    globalThis.__rigWorkbenchPanel?.render?.();
  }
  /* ---------- a human's companion at his heel (the agent's Companion: a dog walking with him) ---------- */
  // eslint-disable-next-line no-var
  var companion = null, companionFor = null, companionC = null;
  async function syncCompanion(Ag) {
    const cA = kind === 'human' && Ag?.kind === 'human' && Ag.companion ? companionAgent(Ag.companion, agentUI?.library() ?? []) : null;
    const key = cA ? `${Ag.companion.pick}|${Ag.companion.side}|${standInKey(cA)}` : null;
    if (companionC && Ag?.companion) companionC.side = Ag.companion.side;
    if (key === companionFor) return;
    companionFor = key;
    companion?.dispose();
    companion = null;
    if (!key) return;
    let S;
    try {
      S = await buildStandIn(cA);
    } catch (err) {
      console.warn('[rig] companion', err);
      return;
    }
    if (companionFor !== key || disposed) return void S.dispose();
    companion = S;
    companion.kindOf = cA.kind;
    const man = soldiers[0];
    const p = man ? heelSpot(man.d.p, man.d.yaw ?? 0, Ag.companion.side) : [0.9, 0, 0];
    companionC = { p, yaw: man?.d.yaw ?? 0, still: 2, side: Ag.companion.side };
    scene.add(S.root);
  }
  /** Each frame: at his heel (walks, trots, sits as he goes and stops); hidden while he is not on the stage. */
  function stepCompanion(dt) {
    if (!companion) return;
    const man = selected ?? soldiers[0];
    const on = !!man && people() && man.fig.group.visible !== false;
    companion.root.visible = on;
    if (!on) return;
    companion.drive(heelStep(companionC, { p: man.d.p, yaw: man.d.yaw ?? 0 }, dt, companion.kindOf));
    companion.root.position.set(companionC.p[0], 0, companionC.p[2]);
    companion.root.rotation.y = companionC.yaw;
    companion.update(dt);
  }
  /** The stand-in's Animations (its kind's clips as cards: a click plays it on it; ▶/⏸) and its kind's skills. */
  function drawStandIn(Ag) {
    const an = $('standInAnims'), sk = $('standInSkills');
    if (!an || !sk) return;
    an.replaceChildren();
    sk.replaceChildren();
    if (!Ag) return;
    // (a rigged object or a creature of its own is no library agent: its Agent and Looks panes say what it is)
    if (Ag.kind === 'rigged' || Ag.kind === 'creature' || Ag.kind === 'rigItem') {
      const ap = $('agentPanel'), lp = $('looksPanel');
      for (const [host, title, text] of [
        [ap, 'Agent', Ag.kind === 'rigItem' ? `A rig of ${Ag.rigItem?.file ?? 'its'}.rig.json (${Ag.rigItem?.id ?? ''}), played in the world by its driver. It is no library agent: its tuning, layout, events and hit zones are in the Rig sections.` : Ag.kind === 'rigged' ? `An object of the 📦 Objects library (${Ag.entry ?? 'its entry'}), shown on its own rigged figure. It is no library agent: its bones, clips and hit zones are in the Rig sections.` : `A creature of its renderer (${Ag.creature?.type ?? 'creature'}), shown on its own figure. It is no library agent: its bones, clips and hit zones are in the Rig sections.`],
        [lp, 'Looks', Ag.kind === 'rigItem' ? (Ag.rigItem?.object ? `Its look is its 📦 object’s (${Ag.rigItem.object}); edit it in 📦 Objects.` : 'It has no object of its own: a marker stands for it.') : Ag.kind === 'rigged' ? 'Its look is its 📦 Objects model and materials; edit them in 📦 Objects.' : 'Its look is its renderer’s; edit its clips and hit zones in the Rig sections.'],
      ]) {
        if (!host) continue;
        host.replaceChildren(mk('div', 'lab', title), mk('p', 'hint', text));
      }
      // (WP-APEFUR: an ape's or a monkey's sculpted coat groomed on it, its coat zones too: rig/groomPanel.js openPrimateGroom)
      if (Ag.kind === 'creature' && PRIMATE_TYPES.includes(Ag.creature?.type) && lp) {
        const gb = mk('button', '', '✂ Groom its coat…');
        gb.type = 'button';
        gb.dataset.id = 'primateGroom';
        gb.title = 'Its coat groomed with the brushes the other creatures have: 🌱 its coat zones (shaved, grown back, thinned, a zone of its own with its colours), 🪒 Shave (the clippings rest on it); ⭐ Keep writes it into its creature’s 📦 entry';
        gb.addEventListener('click', () => openPrimateGroomStandIn(Ag));
        lp.append(gb);
      }
    }
    const row = mk('div', 'siRow');
    const now = mk('b', '', '');
    const pp = mk('button', '', '');
    pp.type = 'button';
    pp.dataset.id = 'standInPlay';
    const paint = () => {
      const S = standIn;
      now.textContent = S ? `${S.clip}${S.playing ? '' : ' (held)'}` : 'Building its figure…';
      pp.textContent = S?.playing ? '⏸ Pause' : '▶ Play';
      pp.disabled = !S;
    };
    pp.addEventListener('click', () => {
      if (!standIn) return;
      if (standIn.playing) standIn.pause();
      else standIn.resume();
      paint();
    });
    row.append(now, pp);
    // (a dog's or an animal's: its bones shown, its moves by keys and IK: rig/beastClipPanel.js; its own saved moves played)
    const keyRow = mk('div', 'siRow');
    if (Ag.kind !== 'vehicle') {
      const kb = mk('button', '', '🦴 Keys…');
      kb.type = 'button';
      kb.dataset.id = 'standInKeys';
      kb.title = 'Its bones, and its moves by keys: bake one of its moves (a jump, a rear) and change it with IK on its feet and head, or make a new one';
      kb.addEventListener('click', () => openKeys());
      const bb = mk('button', '', '🦴 Bones');
      bb.type = 'button';
      bb.dataset.id = 'standInBones';
      bb.setAttribute('aria-pressed', String(!!standInBones));
      bb.title = 'Its skeleton drawn over it';
      bb.addEventListener('click', () => {
        setStandInBones(!standInBones);
        bb.setAttribute('aria-pressed', String(!!standInBones));
      });
      keyRow.append(kb, bb);
      // (a rigged object of 📦 Objects: its skinned .glb with its moves, as the Objects module exports it)
      if (Ag.kind === 'animal' && Ag.animal?.body) {
        const xb = mk('button', '', '⤓ Export rigged .glb (with its moves)');
        xb.type = 'button';
        xb.dataset.id = 'standInExportGlb';
        xb.title = 'Its mesh skinned to its skeleton (bones by name), its moves as animations (each built-in one baked at 30 fps, those keyed in 🦴 Keys), its sim materials, physics and rig in extras: for Blender and any glTF reader, imported into 📦 Objects again as it was';
        xb.addEventListener('click', () => exportStandInGlb(Ag.animal.body));
        keyRow.append(xb);
      }
      const mine = standIn?.keys ? Object.values(standIn.keys.clipsFor(standIn.figKey)) : [];
      for (const c of mine) {
        const b = mk('button', '', '▶ ' + c.label + (c.label === c.id ? '' : ` (${c.id})`));
        b.type = 'button';
        b.title = 'Its own move by keys (saved in 🦴 Keys)';
        b.addEventListener('click', () => (standIn?.play(c.id), paint()));
        keyRow.append(b);
      }
    }
    an.append(mk('div', 'lab', 'Its clips'), row, keyRow, mk('p', 'hint', Ag.kind === 'vehicle' ? '🎬 Open clips: its clips, as a human’s are, a card played on the spot (its wheels and body). The full acts with physics: Object › Car, Vehicle parts.' : '🎬 Open clips: its clips, as a human’s are; a card plays it on the spot (its gaits on a treadmill). Nothing plays until one is picked.'));
    standInPaint = () => (paint(), paintSiTr());
    paint();
    buildSiTr(Ag);
    // (its kind's own: a dog's sliders are the agent panel's, above; an animal's instincts, a vehicle's seats)
    if (Ag.kind !== 'dog') {
      sk.append(mk('div', 'lab', Ag.kind === 'vehicle' ? 'Its crew' : Ag.kind === 'rigged' ? 'Its rig (📦 Objects)' : Ag.kind === 'rigItem' ? 'Its rig file' : Ag.kind === 'creature' ? 'Its moves' : 'Its instincts (its species’)'));
      const grid = mk('div', 'siSkills', '');
      for (const r of skillRows(Ag)) {
        const a = mk('span', '', r.label), b = mk('span', '', r.value);
        if (r.hint) a.title = b.title = r.hint;
        grid.append(a, b);
      }
      sk.append(grid);
      // (a mapped object, FEAT-169: its weather and its parts' forces, rig/mappedPanel.js)
      if (Ag.kind === 'rigged' && Ag.rigged?.kind === 'mapped' && standIn?.figure?.rigKind === 'mapped') import('./mappedPanel.js').then((P) => sk.querySelector('[data-id="mappedRig"]') || sk.append(P.mappedSection(standIn.figure)));
    }
  }
  /** A creature's (or vehicle's) transport in the strip: its clip, ▶ / ⏸, its time scrubbed (held), its speed, 🦴 Keys. */
  let siSpeed = 1, siScrub = null, siTime = null, siPP = null, siSel = null;
  function buildSiTr(Ag) {
    if (typeof siTr === 'undefined' || !siTr) return;
    siTr.replaceChildren();
    if (!Ag) return;
    siSel = mk('select', '', '');
    siSel.setAttribute('aria-label', 'Its clip');
    const opts = [];
    for (const g of animationGroups(Ag)) for (const c of g.clips ?? []) if (c.allowed !== false) opts.push([c.id, `${g.group}: ${c.label ?? c.id}`]);
    for (const c of standIn?.keys ? Object.values(standIn.keys.clipsFor(standIn.figKey)) : []) if (!opts.some((o) => o[0] === c.id)) opts.push([c.id, `By keys: ${c.label ?? c.id}`]);
    if (!opts.some((o) => o[0] === standIn?.clip) && standIn) opts.unshift([standIn.clip, standIn.clip]);
    for (const [v, t] of opts) siSel.append(Object.assign(document.createElement('option'), { value: v, textContent: t }));
    siSel.onchange = () => {
      if (!standIn) return;
      standIn.play(siSel.value);
      standIn.t = 0;
      standInPaint?.();
    };
    const rw = mk('button', '', '⏮');
    rw.type = 'button';
    rw.title = 'To its start';
    rw.onclick = () => standIn && ((standIn.t = 0), standIn.update(0), paintSiTr());
    siPP = mk('button', '', '▶');
    siPP.type = 'button';
    siPP.dataset.id = 'siPlay';
    siPP.onclick = () => {
      if (!standIn) return;
      if (standIn.playing) standIn.pause();
      else standIn.resume();
      standInPaint?.();
    };
    siScrub = Object.assign(document.createElement('input'), { type: 'range', min: 0, max: 1, step: 0.001, value: 0 });
    siScrub.setAttribute('aria-label', 'Its time');
    siScrub.style.flex = '1 1 160px';
    siScrub.oninput = () => {
      if (!standIn) return;
      standIn.pause();
      standIn.t = +siScrub.value * siLen();
      standIn.update(0);
      standInPaint?.();
    };
    siTime = mk('output', '', '');
    const sp = mk('select', '', '');
    sp.setAttribute('aria-label', 'Speed');
    for (const v of [0.25, 0.5, 1, 1.5, 2]) sp.append(Object.assign(document.createElement('option'), { value: v, textContent: `×${v}`, selected: v === siSpeed }));
    sp.onchange = () => (siSpeed = +sp.value);
    siTr.append(siSel, rw, siPP, siScrub, siTime, sp);
    if (Ag.kind !== 'vehicle') {
      const kb = mk('button', '', '🦴 Keys…');
      kb.type = 'button';
      kb.title = 'Its moves by keys and IK (bake this clip, change it, save it as its own)';
      kb.onclick = () => openKeys();
      siTr.append(kb);
    }
    paintSiTr();
  }
  /** Its clip's length (s): a clip by keys its own, a built-in gait one cycle (2 s). */
  const siLen = () => standIn?.keyed()?.length ?? 2;
  function paintSiTr() {
    if (!siPP || !standIn) return;
    siPP.textContent = standIn.playing ? '⏸' : '▶';
    siPP.title = standIn.playing ? 'Pause' : 'Play';
    if (siSel && siSel.value !== standIn.clip) siSel.value = standIn.clip;
    const L = siLen(), t = ((standIn.t % L) + L) % L;
    if (document.activeElement !== siScrub) siScrub.value = String(t / L);
    siTime.textContent = `${t.toFixed(2)} / ${L.toFixed(2)} s`;
  }
  /** The stand-in's rigged object (📦 Objects id) as a skinned .glb with its moves (objects/riggedGlb.js). */
  async function exportStandInGlb(id) {
    toast('Baking its moves into a .glb…');
    try {
      const [{ modelStore }, { exportRiggedEntry }, { layerMaps }] = await Promise.all([import('../objects/modelStore.js'), import('../objects/riggedGlb.js'), import('../objects/layerTextures.js')]);
      const r = await exportRiggedEntry(modelStore(), id, { layerMaps });
      await saveFile(new Blob([r.glb], { type: 'model/gltf-binary' }), r.file).catch(() => {});
      toast(`Exported ${r.entry.name}: ${r.joints.length} joints, ${r.animations.length} moves`);
    } catch (err) {
      console.warn('[rig] rigged .glb', err);
      toast(`Not exported: ${err?.message ?? err}`);
    }
  }
  /** The selected man as a .glb: his skinned body and kit on his skeleton, his clips (operator/figureGlb.js). */
  async function exportManGlb(e = selected) {
    if (!e?.fig) return toast('Select a man first');
    const names = animationGroups(agentUI?.agent?.() ?? {}).flatMap((g) => g.clips.filter((c) => c.allowed !== false).map((c) => c.id));
    toast(`Sampling his clips into a .glb…`);
    try {
      const { writeFigureGlb } = await import('../operator/figureGlb.js');
      const r = await writeFigureGlb(e.fig, { names: names.length ? [...new Set(names)] : null, extras: { agent: e.name } });
      await saveFile(new Blob([r.glb], { type: 'model/gltf-binary' }), `${String(e.name || 'man').replace(/[^\w.-]+/g, '_')}.glb`).catch(() => {});
      toast(`Exported ${e.name}: ${r.bones.length} bones, ${r.clips.length} clips`);
    } catch (err) {
      console.warn('[rig] figure .glb', err);
      toast(`Not exported: ${err?.message ?? err}`);
    }
  }
  /** Deploy the selected human as an archetype: its kit, its outfit, its preset tree. */
  function deployAs(e, key) {
    e.archetype = key;
    e.kit = fullKit(undefined, archetypeKit(key));
    e.skills = key === 'soldier' ? null : presetTree(key, e.skill ?? 'regular');
    const lo = e.kit.primary === 'none' ? 'unarmed' : 'rifle';
    if (lo !== e.loadout) e.setLoadout(lo);
    else e.makeFigure();
    onChange();
  }
  archSel.onchange = () => selected && deployAs(selected, archSel.value);
  $('skillReset').onclick = () => {
    if (!selected) return;
    selected.skills = (selected.archetype ?? 'soldier') === 'soldier' ? null : presetTree(selected.archetype, selected.skill ?? 'regular');
    selected.fig.skills = selected.skills ?? undefined;
    onChange();
  };
  /**
   * An agent of the library onto a man of the stage, whole: what he is deployed as, his role and
   * experience, his gear, tree, looks (a period garment too), body, clips his way and the clips
   * added to his tree; his figure made again.
   */
  function applyAgent(e, Ag) {
    e.name = Ag.name;
    e.archetype = Ag.archetype ?? 'soldier';
    e.skill = Ag.skill ?? 'regular';
    e.role = Ag.role ?? e.role;
    e.skills = Ag.skills ? Ag.skills.slice() : null;
    e.looks = { ...Ag.looks };
    e.body = e.d.body = Ag.body ? JSON.parse(JSON.stringify(Ag.body)) : null;
    e.anim = Ag.anim ? JSON.parse(JSON.stringify(Ag.anim)) : null;
    setNodeClips(e, Ag.nodeClips ? JSON.parse(JSON.stringify(Ag.nodeClips)) : null);
    // (what he carries of the 📦 Objects library: drawn on his figure, makeFigure)
    e.props = Ag.props ? JSON.parse(JSON.stringify(Ag.props)) : null;
    const kit = fullKit(Ag.role ?? undefined, { ...archetypeKit(e.archetype), ...(Ag.kit ?? {}) });
    e.kit = kit;
    // (his figure made again: the loadout his primary needs, his kit drawn, his outfit, looks, body: makeFigure)
    e.loadout = KIT_PRIMARY[kit.primary]?.rig ?? 'rifle';
    e.makeFigure();
    applyGear(e.fig, e.skill, e.kit);
    if (e === selected) objPropsUI?.refresh();
    onChange();
  }
  /** The sections (the top bar's second row) an agent's kind has (rig/agentPanel.js sectionsFor); a man's stage only. */
  function showSections(agentKind = agentUI?.agent()?.kind ?? 'human') {
    if (!(kind === 'human' || kind === 'squad')) return;
    const keep = sectionsFor(agentKind);
    for (const b of tabsEl.querySelectorAll('button')) b.hidden = !keep.includes(b.dataset.tab);
    for (const x of root.querySelectorAll('[data-pane="skills"] [data-human], [data-pane="skills"] [data-id="openTree"], [data-pane="skills"] [data-id="skillSum"], [data-pane="skills"] [data-id="skillHint"], [data-pane="skills"] [data-id="skillReset"]')) x.hidden = agentKind !== 'human';
    const t = tabsEl.querySelector('button.on')?.dataset.tab;
    if (!keep.includes(t)) openTab(keep.includes('agent') ? 'agent' : keep[0]);
    globalThis.__rigWorkbenchPanel?.render?.();
  }
  // (Show hit areas pressed by hand, or by the Hit zones section)
  let zonesByHand = false, zonesBySection = false;
  function openTab(t) {
    tabsEl.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x.dataset.tab === t));
    $$('section[data-pane]').forEach((s) => (s.hidden = s.dataset.pane !== t));
    root.dataset.section = t;
    // (the clip's Save row in the bar: the Clips section's)
    if (TR.saveHost) TR.saveHost.hidden = !(t === 'anim' || t === 'dragon' || t === 'phoenix' || t === 'heli' || t === 'vehicle');
    // the overlays of the section left hidden, this one's shown again (ui/overlay.js)
    setOverlaySection('rig', t);
    // the Hit zones section: the zones drawn on him (over his body: x-ray), the one picked lit; off again after
    // (a soldier's hit areas are a View option; the other kinds' own zones show in their hit sections)
    zonesBySection = (t === 'hit' && !(kind === 'human' || kind === 'squad')) || t === 'dragon' || t === 'phoenix' || t === 'heli' || t === 'vehicle';
    showHitZones();
    setStandInZones(t === 'hit');
    // (FEAT-170: a person's pane opened by the stage itself, e.g. 🌳 Skills…: the workbench's section with it)
    const WB = globalThis.__rigWorkbenchPanel;
    if (!wbDriving && WB?.docked && (kind === 'human' || kind === 'squad')) {
      const s = sectionOfAgentPane(t, WB.section);
      if (s && s !== WB.section) WB.openSection(s, { quiet: true });
    }
    edRefresh();
    resize();
  }
  /** FEAT-170: the workbench's section opened: a person's stage pane with it (its overlays, its zones shown). */
  // eslint-disable-next-line no-var
  var wbDriving = false;
  function wbSection(sec) {
    if (!(kind === 'human' || kind === 'squad')) return;
    wbDriving = true;
    try {
      openTab(agentPaneOf(sec));
    } finally {
      wbDriving = false;
    }
  }
  /**
   * FEAT-317: View › Show › Hit areas and the workbench's View › Zones are one switch, the item's (its view.zones):
   * before, the menu set a flag of its own that the workbench's view put back off whenever it was applied again (an
   * overlay switched, the item synced), and Overlays › Boxes off hid them too, so on the soldier they never showed.
   */
  function hitAreasOn() {
    const P = globalThis.__rigWorkbenchPanel;
    return P?.curItem ? !!P.curItem().view?.zones : zonesByHand;
  }
  function setHitAreas(on) {
    const P = globalThis.__rigWorkbenchPanel;
    if (P?.curItem && !!P.curItem().view?.zones !== on) return P.toggleView('zones');
    zonesByHand = on;
    showHitZones();
  }
  /** The hit zones on the figures (and the dragon's, phoenix's, helicopter's, vehicles' hit parts) while their section is open or Hit areas is on. */
  function showHitZones() {
    // (WP-RIGCLOSE: not over him in a close-up that hides the outlines)
    const on = (zonesBySection || zonesByHand) && !closeQuiet;
    // (over the body, the one picked lit: operator/rig.js showZones)
    showZones(on, +($('zoneSel')?.value ?? -1));
    // (a stand-in's own hit areas: the View option's, or the Hit zones section's)
    if (standInFor && standIn) setStandInZones(on || root.dataset.section === 'hit');
    viewOptionsChanged('rig');
    for (const [r, id] of [[dragonRig, 'tgDZones'], [phoenixRig, 'tgPZones'], [heliRig, 'tgHZones'], [vehicleRig, 'tgVZones']]) {
      if (!r) continue;
      const want = zonesBySection || $(id)?.getAttribute('aria-pressed') === 'true';
      r.showZones = want;
      $(id)?.setAttribute('aria-pressed', String(want));
    }
  }
  tabsEl.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => openTab(b.dataset.tab)));
  /** The tab as if clicked. */
  const clickTab = (t) => tabsEl.querySelector(`button[data-tab="${t}"]`)?.click();
  /* ================= the animations: in groups as the skill tree is (rig/animations.js), cards in an overlay beside him ================= */
  let pkHeight = null; // the Obstacle slider (null: each act's own default)
  /** Play clip k on the selected man (or on all of them: Apply to all), as its card says. */
  function playAct(k) {
    TR.pick = k; // (the transport follows the act picked)
    if (PEEK_ACTS[k]?.torch) {
      // the torch only with a hand free (the knife, a pistol, bare hands): ai/flashlight.js
      for (const e of allMode ? soldiers : [selected]) {
        if (!e || e.d.dead) continue;
        const s = lightSource({ handling: e.fig.handling, weaponLight: false });
        if (k === 'drawTorch' && s.src !== 'hand') {
          toast(`${e.name}: ${s.why}`);
          continue;
        }
        e.fig.drawTorch(k === 'drawTorch');
        e.fig.setTorch(k === 'drawTorch', k === 'drawTorch', $('torchGrip').value);
      }
      return onChange();
    }
    pkShow(k);
    for (const e of allMode ? soldiers : [selected]) {
      if (!e) continue;
      if (k === 'hit') e.damage(e.hp > 25 ? 25 : 0);
      else if (k === 'die') e.damage(e.hp);
      else e.play(k);
    }
    onChange();
  }
  /** The selected human as an agent for the animations (rig/animations.js clipAllowed): his kind, tree and kit. */
  function animAgent(e = selected) {
    return { kind: 'human', skills: e?.skills ?? null, kit: e ? currentKit(e) : {} };
  }
  /** What the figure itself rules out (the weapon in his hands, his tree: ai/weapons.js, ai/skills.js), with why. */
  function figCheck(id) {
    const e = selected;
    if (!e || !LABELS[id] || e.fig.allows(id)) return null;
    return { allowed: false, why: String(skillWhyNot({ handling: e.fig.handling, skills: e.fig.skills }, id) || whyNot(e.fig.handling, id) || 'not with what he holds').replace(/^Not with/, 'not with') };
  }
  /** The Animate tab's lines: per group, how many of its clips he can play now. */
  function drawAnimSummary() {
    const el = $('animSum');
    if (!el || !selected?.fig) return;
    const t = Object.assign(document.createElement('div'), { className: 't', textContent: `Now: ${LABELS[selected.fig.shown] ?? selected.fig.shown ?? '–'}` });
    el.replaceChildren(t, ...animationGroups(animAgent()).flatMap((g) => {
      const ok = g.clips.filter((c) => c.allowed && !figCheck(c.id)).length;
      return [Object.assign(document.createElement('span'), { textContent: g.group }), Object.assign(document.createElement('b'), { textContent: `${ok} / ${g.clips.length}` })];
    }));
  }
  /** The animations overlay beside him: the groups of cards; a card plays it on him; greyed, with why, what he cannot do. */
  function openAnims() {
    // (a dog's, an animal's, a vehicle's agent or a rigged object: its clips in the same panel, played on its stand-in)
    if (standInFor) {
      if (tabsEl.querySelector('button.on')?.dataset.tab !== 'anim') clickTab('anim');
      animsOv = openAnimsOverlay({ name: standInName ?? 'its stand-in' }, {
        agent: () => standInAgent,
        play: (id) => (standIn?.play(id), standInPaint?.(), edRefresh()),
        newClip: () => openKeys(),
        subtitle: 'Its own clips, as its kind has them; a card plays it on it (on the spot), ▶ / ⏸ in the Clips section; + New animation opens 🦴 Keys to make one',
        ...docked(() => (animsOv = null)),
      });
      return animsOv;
    }
    if (!selected) return null;
    const e = selected;
    if (tabsEl.querySelector('button.on')?.dataset.tab !== 'anim') clickTab('anim');
    animsOv = openAnimsOverlay(e, { agent: () => animAgent(e), check: figCheck, play: playAct, edit: (id) => (CUSTOM[id] ? openClipEdit(id) : openAnimEdit(id)), edited: (id) => !!CUSTOM[id] || !!OVERRIDE[id] || !!animOfMan(e)?.[id], newClip: () => openNew(), ...docked(() => (animsOv = null)) });
    return animsOv;
  }
  $('openAnims').onclick = openAnims;

  /* ================= the animation editor (✏️ Edit on a card: rig/animEditor.js, operator/animAdjust.js) ================= */
  // (the archetypes' adjustments, kept in the browser beside the agent library: ai/agents.js)
  // eslint-disable-next-line no-var
  var animSets = loadAnimSets(), animEd = null, animEdOv = null;
  /** How a man plays his clips: his archetype's adjustments, his own over them (null: as made). */
  function animOfMan(e) {
    return mergeSets(animSets?.[e.archetype ?? 'soldier'], e.anim);
  }
  /** His figure plays them so, now (after each change in the editor). */
  function applyAnim(e) {
    e.fig.setAnimAdjust(animOfMan(e));
  }
  /**
   * The editor on clip id of the selected man, docked beside him: he plays it, held at the
   * editor's time (its clock: playing, paused, stepped, scrubbed); a ghost of it as made, the IK
   * targets as balls to drag, a click on him picks a bone.
   */
  function openAnimEdit(id) {
    const e = selected;
    if (!e || e.d.dead) return null;
    const info = clipInfo(id) ?? { duration: 1, loops: !ONCE[id], uses: {}, label: LABELS[id] ?? id };
    playAct(id);
    const arch = e.archetype ?? 'soldier';
    const copy = (x) => JSON.parse(JSON.stringify(x));
    e.anim ??= {};
    e.anim[id] ??= copy(animSets[arch]?.[id] ?? defaultAdjust());
    const get = () => ((e.anim ??= {})[id] ??= defaultAdjust());
    // (played on the Rig's transport bar: one clock and one bar for all the editors)
    animEd = { e, id, info, clock: trTake(), fig: null, ghost: null, ghostOn: false, gizmos: null, gizmosOn: true, bone: null, tried: 0 };
    const A = animEd;
    const archLabel = ARCHETYPES[arch]?.label ?? arch;
    animEdOv = openAnimEditor(e, id, {
      info,
      get,
      clock: A.clock,
      transport: true,
      changed: () => applyAnim(e),
      reading: () => (e.fig.adjLayer ? { slide: e.fig.adjLayer.slide, locked: e.fig.adjLayer.locked, reach: e.fig.adjLayer.reach } : null),
      setGhost: (on) => (A.ghostOn = on),
      setGizmos: (on) => (A.gizmosOn = on),
      selectBone: (b) => (A.bone = b),
      scopes: [['agent', `him (${e.name}): the agent library`], ['archetype', `everyone deployed as ${archLabel}`]],
      save: (scope) => {
        const adj = cleanSet({ [id]: get() })?.[id] ?? null;
        if (scope === 'archetype') {
          putAnimSet(animSets, arch, id, adj);
          saveAnimSets(animSets);
          // (his own given up for it: he plays the archetype's)
          e.anim[id] = copy(animSets[arch]?.[id] ?? defaultAdjust());
          applyAnim(e);
          return adj ? `Saved for everyone deployed as ${archLabel}` : `${archLabel}: as made`;
        }
        e.anim = cleanSet(e.anim) ?? {};
        const name = agentUI?.save?.();
        e.anim[id] ??= defaultAdjust();
        applyAnim(e);
        return name ? `Saved with the agent “${name}” in the library` : 'Kept on him';
      },
      reset: (scope) => {
        if (scope === 'archetype') {
          putAnimSet(animSets, arch, id, null);
          saveAnimSets(animSets);
        }
        e.anim[id] = defaultAdjust();
        applyAnim(e);
        return scope === 'archetype' ? `As made (for everyone deployed as ${archLabel} too)` : 'As made';
      },
      exportJSON: () => {
        const json = JSON.stringify({ agent: e.name, archetype: arch, anim: animOfMan(e) ?? {} }, null, 2);
        try {
          saveFile(new Blob([json], { type: 'application/json' }), `anim-${e.name.replace(/\W+/g, '_')}.json`).catch(() => {}); // (ui/saveFile.js)
        } catch {
          /* (no download here) */
        }
        return `Exported ${Object.keys(animOfMan(e) ?? {}).length} adjusted clips`;
      },
      importJSON: (text) => {
        try {
          const J = JSON.parse(text);
          const set = cleanSet(J.anim ?? J);
          if (!set) return 'Nothing in it';
          e.anim = { ...(e.anim ?? {}), ...set };
          applyAnim(e);
          return `Imported ${Object.keys(set).length} clips`;
        } catch {
          return 'Not an adjustments file';
        }
      },
      back: () => openAnims(),
      // (a clip that keeps its object, a door, a curtain: its tracks keyed here, the stage's object moving by them at once;
      // FEAT-456 WP-DOORS2, rig/clipObjectEdits.js)
      objectTracks: clipObjectEdits(id),
      objectChanged: () => clipObj?.update(selected),
      ...docked(() => closeAnimEdit()),
    });
    applyAnim(e);
    return animEdOv;
  }
  /* ---------- new animations (ai/customAnims.js, rig/clipEditor.js) ---------- */
  /** The groups a clip can be in: the animations' and the custom ones'. */
  const clipGroups = () => [...new Set([...GROUP_NAMES, ...Object.values(CUSTOM).map((c) => c.group)])];
  /** Put the library in use again (after a change) and keep it. */
  function keepCustom() {
    saveCustom(customLibrary());
    installCustom(customLibrary());
    animsOv?.ui?.refresh();
    skillsOv?.refresh();
  }
  /** "+ New animation": its name, group and start; then its editor. */
  function openNew(pre = {}) {
    const e = selected;
    if (!e) return null;
    const clips = Object.entries(LABELS).filter(([id]) => !/_d$/.test(id) && clipInfo(id)).map(([id, l]) => [id, l]);
    return openNewClip(e, {
      clips,
      groups: clipGroups,
      create: (spec) => {
        // (motion capture from a video: tracked and retargeted first, then made as any other clip)
        if (spec.from === 'video') return createFromVideo(spec, pre);
        if (spec.from === 'bvh') return createFromBvh(spec, pre);
        const info = spec.source ? clipInfo(spec.source) : null;
        const c = newClip(spec, info);
        // (a name taken: a number after it)
        let id = c.id, n = 2;
        while (customLibrary().clips[id] || LABELS[id]) id = c.id + n++;
        c.id = id;
        if (spec.from === 'record' && info) {
          c.loop = info.loops;
          c.length = info.duration;
          const src = e.fig.actions[e.fig.clipName(spec.source)]?.getClip() ?? A.clips[spec.source];
          if (src) recordFrom(c, src, A.clips._rest, 8);
        }
        customLibrary().clips[id] = c;
        keepCustom();
        pre.onMade?.(id, c.length);
        // (made from a skill node's card: on that node of his tree, he knows it through it)
        if (pre.node) setNodeClips(e, addNodeClip({ nodeClips: e.ownNodeClips ?? null }, pre.node, id).nodeClips), onChange();
        openClipEdit(id);
        return '';
      },
      stack: !!pre.stack,
      ...docked(() => {}),
    });
  }
  /** A new animation from a video (FEAT-3): the person tracked (rig/videoMocapRun.js), retargeted onto the rig (rig/videoMocap.js). */
  async function createFromVideo(spec, pre = {}) {
    const e = selected;
    if (!e) return 'Select a figure first';
    const V = spec.video ?? {};
    const { trackVideo } = await import('./videoMocapRun.js');
    const frames = await trackVideo(V.file, { model: V.model, onProgress: V.onProgress });
    V.onProgress?.(1, 'Turning the motion into keys…');
    const r = retarget(frames, { rest: REST, restLocal: restLocalOf(A.clips._rest), mirror: !!V.mirror });
    if (!r) return `Nobody was found in the video (${frames.length} frames looked at): the whole body should be in view.`;
    const c = newClip({ name: spec.name, label: spec.label, group: spec.group, length: r.length, loop: false });
    let id = c.id, n = 2;
    while (customLibrary().clips[id] || LABELS[id]) id = c.id + n++;
    c.id = id;
    c.length = r.length;
    c.bones = r.bones;
    c.root = r.root;
    customLibrary().clips[id] = c;
    keepCustom();
    pre.onMade?.(id, r.length);
    if (pre.node) setNodeClips(e, addNodeClip({ nodeClips: e.ownNodeClips ?? null }, pre.node, id).nodeClips), onChange();
    openClipEdit(id);
    return `Made from ${r.seen} of ${r.frames} frames (${r.length.toFixed(1)} s): ${V.file?.name ?? 'the video'}.`;
  }
  /**
   * A new animation from a BVH file the user brings (FEAT-340): parsed and retargeted onto the rig (rig/bvhImport.js). Or an
   * FBX / GLB (FEAT-369: a Mixamo or Agora download): its skeleton's motion by its map (rig/skeletonMotion.js); a Mixamo
   * clip, or one marked so, is local-only (kept in this browser, never written to the project).
   */
  async function createFromBvh(spec, pre = {}) {
    const e = selected;
    if (!e) return 'Select a figure first';
    const F = spec.bvh ?? {};
    if (!F.file) return 'Pick a .bvh or .fbx file';
    const { motionFromFile, retargetMotion } = await import('./skeletonMotion.js');
    let r;
    try {
      r = retargetMotion(await motionFromFile(F.file), { rest: REST, restLocal: restLocalOf(A.clips._rest), travel: !!F.travel });
    } catch (err) {
      return err?.message ?? String(err);
    }
    const c = newClip({ name: spec.name, label: spec.label, group: spec.group, length: r.length, loop: false });
    let id = c.id, n = 2;
    while (customLibrary().clips[id] || LABELS[id]) id = c.id + n++;
    c.id = id;
    c.length = r.length;
    c.bones = r.bones;
    c.root = r.root;
    const local = !!(F.localOnly || r.localOnly);
    if (local || r.skeleton) c.source = { from: r.skeleton ?? 'file', file: String(F.file.name ?? '').slice(0, 120), licence: r.licence ?? F.licence ?? null, localOnly: local };
    customLibrary().clips[id] = c;
    keepCustom();
    pre.onMade?.(id, r.length);
    if (pre.node) setNodeClips(e, addNodeClip({ nodeClips: e.ownNodeClips ?? null }, pre.node, id).nodeClips), onChange();
    openClipEdit(id);
    return `${local ? '🔒 Local-only (its licence does not allow sharing: never written to the project). ' : ''}Made from ${r.frames} frames (${r.length.toFixed(1)} s) of ${F.file.name ?? 'the BVH'}${F.travel ? ', its travel kept' : ''}.`;
  }
  /** A new animation in its editor beside him: he plays it at the editor's time. */
  function openClipEdit(id) {
    const e = selected;
    if (!e || e.d.dead || !CUSTOM[id]) return null;
    const get = () => customLibrary().clips[id];
    animEd = { e, id, custom: true, info: { duration: get().length, loops: get().loop }, clock: trTake(), fig: null, ghost: null, ghostOn: false, gizmos: null, gizmosOn: true, bone: null, tried: 0, onion: null, onionOn: false };
    const Ed = animEd;
    e.patrol = null;
    e.fig.play(id, { fade: 0, restart: true });
    animEdOv = openClipEditor(e, id, {
      get,
      clock: Ed.clock,
      transport: true,
      changed: () => {
        const c = get();
        forgetCustom(c);
        LABELS[id] = c.label;
        if (c.loop) delete ONCE[id];
        else ONCE[id] = 1;
      },
      endOf: (t) => {
        const L = e.fig.adjLayer;
        if (!L) return null;
        return e.fig.group.worldToLocal(L.targets[t].clone()).toArray().map((v) => Math.round(v * 1000) / 1000);
      },
      setOnion: (on) => (Ed.onionOn = on),
      setGizmos: (on) => (Ed.gizmosOn = on),
      selectBone: (b) => (Ed.bone = b),
      groups: clipGroups,
      disciplines: () => DISCIPLINE_KEYS.map((k) => [k, DISCIPLINES[k].label, !!DISCIPLINES[k].custom]),
      nodesOf: (d) => Object.entries(DISCIPLINES[d]?.nodes ?? {}).map(([n, N]) => [n, N.label]),
      makeDiscipline: (D) => {
        const key = disciplineKey(D.label);
        customLibrary().disciplines[key] = D;
        keepCustom();
        return key;
      },
      save: () => {
        keepCustom();
        e.fig.play(id, { fade: 0, restart: true });
        const c = get();
        return `Saved: ${c.label}${c.skill ? ` (a node in ${DISCIPLINES[c.skill.discipline]?.label ?? c.skill.discipline})` : ''}${c.events.some((x) => x.type === 'hit') ? ', a melee move' : ''}`;
      },
      remove: () => {
        delete customLibrary().clips[id];
        keepCustom();
        e.fig.play('idle', { fade: 0.2 });
        setTimeout(() => openAnims(), 0);
        return 'Deleted';
      },
      exportJSON: () => {
        const json = exportAll({ agents: loadLibrary(), animSets, custom: customLibrary() });
        try {
          saveFile(new Blob([json], { type: 'application/json' }), 'fireSim-library.json').catch(() => {}); // (ui/saveFile.js)
        } catch {
          /* (no download here) */
        }
        return `Exported ${Object.keys(customLibrary().clips).length} animations and the agents`;
      },
      importJSON: (text) => {
        try {
          const L = importAll(text);
          Object.assign(customLibrary().clips, L.custom.clips);
          Object.assign(customLibrary().disciplines, L.custom.disciplines);
          Object.assign((customLibrary().overrides ??= {}), L.custom.overrides ?? {});
          const lib = loadLibrary();
          for (const ag of L.agents) putAgent(lib, ag);
          saveLibrary(lib);
          for (const [k, set] of Object.entries(L.animSets)) animSets[k] = { ...(animSets[k] ?? {}), ...set };
          saveAnimSets(animSets);
          keepCustom();
          return `Imported ${Object.keys(L.custom.clips).length} animations, ${L.agents.length} agents`;
        } catch {
          return 'Not a library file';
        }
      },
      newClip: () => openNew(),
      back: () => openAnims(),
      ...docked(() => closeAnimEdit()),
    });
    return animEdOv;
  }
  function closeAnimEdit() {
    const A = animEd;
    animEd = null;
    animEdOv = null;
    if (!A) return;
    A.ghost?.dispose();
    A.gizmos?.dispose();
    for (const g of A.onion ?? []) g.dispose();
    ikDrag.detach();
    if (A.fig) {
      A.fig.watchAdjust(false);
      A.fig.setPhase(null);
    }
    A.e.anim = cleanSet(A.e.anim);
    if (A.e.fig) applyAnim(A.e);
  }
  // dragging an IK target: its offset from where the clip has the hand or foot
  const ikDrag = new TransformControls(camera, renderer.domElement);
  ikDrag.setSize(0.6);
  scene.add(ikDrag.getHelper());
  ikDrag.addEventListener('dragging-changed', (ev) => {
    controls.enabled = !ev.value;
    // (the transport's edit: a hand or foot dragged at the frame shown)
    if (!animEd && TR.gizmos) {
      TR.gizmos.dragging = ev.value ? ikDrag.object?.userData.ik ?? null : null;
      if (ev.value) trEditing();
      else {
        trHistFlush(true);
        TR.ui?.refresh();
      }
      return;
    }
    if (!animEd?.gizmos) return;
    animEd.gizmos.dragging = ev.value ? ikDrag.object?.userData.ik ?? null : null;
    if (!ev.value) animEdOv?.ui?.refresh();
  });
  ikDrag.addEventListener('objectChange', () => {
    if (!animEd && TR.gizmos?.dragging) return trDragIK(ikDrag.object.userData.ik);
    const A = animEd, t = ikDrag.object?.userData.ik;
    if (!A || !t || !A.gizmos?.dragging) return;
    const f = A.e.fig, L = f.adjLayer;
    // (a new animation: the point keyed where it was dragged, at the time shown)
    if (A.custom) {
      const c = CUSTOM[A.id];
      const p = f.group.worldToLocal(ikDrag.object.position.clone());
      const u = A.clock.phase({}, c.length, c.loop);
      const I = (c.ik[t] ??= { keys: [] });
      const k = I.keys.find((x) => Math.abs(x[0] - u) < 0.015);
      if (k) k.splice(1, 4, p.x, p.y, p.z, 1);
      else {
        I.keys.push([u, p.x, p.y, p.z, 1]);
        I.keys.sort((a, b) => a[0] - b[0]);
      }
      forgetCustom(c);
      return;
    }
    const off = f.group.worldToLocal(ikDrag.object.position.clone()).sub(f.group.worldToLocal(L.ends[t].clone()));
    const a = A.e.anim[A.id];
    a.ik ??= {};
    a.ik[t] = { w: a.ik[t]?.w ?? 1, pole: a.ik[t]?.pole ?? null, reach: a.ik[t]?.reach ?? 1, off: off.toArray().map((v) => Math.round(v * 1000) / 1000) };
    applyAnim(A.e);
  });
  /** Each frame: he plays the clip at the editor's time; the ghost, the targets, the bone's ring with him. */
  function stepAnimEdit(dt) {
    const A = animEd;
    const e = A.e;
    if (!e.fig || soldiers.indexOf(e) < 0) return animEdOv?.overlay.close();
    if (A.fig !== e.fig) {
      // (a new figure: a change of loadout, of what he is deployed as)
      A.ghost?.dispose();
      A.ghost = null;
      A.fig = e.fig;
      A.fig.watchAdjust(true);
      applyAnim(e);
    }
    const cus = A.custom ? CUSTOM[A.id] : null;
    if (A.custom && !cus) return animEdOv?.overlay.close();
    const a = cus ?? e.anim?.[A.id] ?? defaultAdjust();
    const T = cus ? cus.length : periodOf(a, A.info.duration), L = cus ? cus.loop : loopsOf(a, A.info.loops);
    A.clock.advance(dt, T, L);
    // (he plays it: again if something else took over, a once clip done)
    if (e.fig.shown !== A.id && !e.d.dead && (A.tried -= dt) <= 0) {
      A.tried = 0.5;
      e.fig.play(A.id, { fade: 0, restart: true });
    }
    const u = cus ? A.clock.phase({}, cus.length, cus.loop) : A.clock.phase(a, A.info.duration, A.info.loops);
    if (e.fig.shown === A.id) e.fig.setPhase(u);
    // the onion skin (a new animation): the poses at the keys before and after the time shown
    if (cus && A.onionOn && e.fig.shown === A.id && e.fig.current) {
      A.onion ??= [new AnimGhost(e.fig, scene, '#7cc8ff', 0.22), new AnimGhost(e.fig, scene, '#ffb27c', 0.22)];
      const K = animEdOv?.ui?.keyPhases?.() ?? [];
      const prev = [...K].reverse().find((k) => k < u - 1e-3), next = K.find((k) => k > u + 1e-3);
      [prev, next].forEach((k, i) => {
        A.onion[i].visible = k != null && rigOverlays.ghosts && !benchShot;
        if (k != null) A.onion[i].poseAt(e.fig.current.getClip(), cus, k);
      });
    } else for (const g of A.onion ?? []) g.visible = false;
    // the ghost: the clip as made, over him
    if (A.ghostOn && !A.ghost) A.ghost = new AnimGhost(e.fig, scene);
    if (A.ghost) {
      A.ghost.visible = A.ghostOn && rigOverlays.ghosts && !benchShot;
      if (A.ghostOn) A.ghost.sync();
    }
    A.gizmos ??= new IKGizmos(scene);
    const on = {};
    for (const t in IK_TARGETS) on[t] = cus ? !!cus.ik[t]?.keys.length : !!a.ik?.[t];
    A.gizmos.visible = A.gizmosOn && rigOverlays.ik && !benchShot;
    if (e.fig.adjLayer) A.gizmos.place(e.fig.adjLayer, on, camera);
    if (!A.gizmos.visible && ikDrag.object) ikDrag.detach();
    const mk = A.gizmos.mark;
    mk.visible = !!A.bone && !benchShot;
    if (A.bone) e.fig.bones[A.bone].getWorldPosition(mk.position);
    animEdOv?.ui?.tick();
  }
  /* ================= the transport: any clip he plays paused, stepped, scrubbed, and edited at that frame ================= */
  // (rig/clipTransport.js: the bar at the bottom middle and the Save row in the second row; the
  // Clips folder on the right edits the clip shown at the frame shown: rig/clipEditor.js)
  // TR: its clock; the man and the clip it is on; held (paused, stepped, scrubbed or edited: he is
  // posed at the clock's time, a parkour act's root path too, and his update gets no time); the
  // clips edited here (drafts: a built-in's copy, ai/customAnims.js overrideClip, played in its
  // place once edited; a custom clip itself) and whether they are saved; the bone picked, its
  // rotate gizmo, the hand and foot balls; the paths of the hands and feet over the clip.
  // the rigged parts' stage (made the first time it is picked: makePartsRig)
  // eslint-disable-next-line no-var
  var partsRig = null;
  /** The sound on (Sound on, the Force box's), by a click: the clips' cues are heard. */
  function cueSoundOn() {
    if (forceSound.running) return;
    forceSound.start();
    $('tgFSound')?.setAttribute('aria-pressed', 'true');
  }
  /** One cue heard now (the Soundtrack panel's ▶). */
  function cuePreview(cue, clip) {
    cueSoundOn();
    cueSink()?.({ cue, clip, dur: cue.dur ?? (cue.music ? 6 : null), at: null });
  }
  /** Has the clip on the bar sound cues? */
  function cuesShown() {
    if (partsRig?.active) return !!partsRig.clip?.cues?.length;
    const id = TR.id;
    return !!id && !!(TR.drafts[id]?.clip ?? CUSTOM[id] ?? OVERRIDE[id])?.cues?.length;
  }
  // eslint-disable-next-line no-var
  var TR = { clock: new TransportClock(), e: null, id: null, held: false, pick: null, drafts: {}, ui: null, edFor: undefined, bone: null, gizmos: null, gizmosOn: true, lines: null, pathsOn: true, pathsDirty: true, pathsAt: 0, lastU: 0, bar: null, save: null, boneDragging: false };
  // (the undo and redo of each clip's edits: rig/clipHistory.js; the clip sampled once per edit, S,
  // and the built-in under an edited copy, SB, for the paths and the flow: rig/motionViz.js; the
  // skeleton view; the built-in's own motion for the curves' base line)
  Object.assign(TR, { hist: {}, histDirty: false, S: null, SB: null, SBkey: null, sampleVer: 0, flow: null, flowF: FLOW0(), skel: null, skFig: null, skHuman: null, dragonSk: null, baseS: {} });
  // (?rigDebug=1: the transport's state on window.__rigTR, for the browser checks)
  if (qs.get('rigDebug')) globalThis.__rigTR = TR;
  const trOn = () => !!selected && !selected.d.dead && (kind === 'human' || kind === 'squad') && people() && !animEd;
  /** The transport's clock for a docked editor (the card's ✏️ editor, the new animation's): from the start, playing. */
  function trTake() {
    if (TR.held) trRelease();
    TR.clock.t = 0;
    TR.clock.playing = true;
    return TR.clock;
  }
  /** A docked editor's clip on the transport: its period and whether it loops. */
  function trEdClip() {
    const A = animEd;
    const cus = A.custom ? CUSTOM[A.id] : null;
    const a = cus ?? A.e.anim?.[A.id] ?? defaultAdjust();
    return { T: Math.max(0.05, cus ? cus.length : periodOf(a, A.info.duration)), L: cus ? cus.loop : loopsOf(a, A.info.loops) };
  }
  function trEdStep(k) {
    const c = trEdClip();
    TR.clock.step(k, c.T, c.L);
    animEdOv?.ui?.tick?.(true);
  }
  function trEdSeek(u) {
    const c = trEdClip();
    TR.clock.playing = false;
    TR.clock.seek(u, c.T);
    animEdOv?.ui?.tick?.(true);
  }
  /** The Save row's state: the Clips folder's clip only (not a docked editor's, not the dragon's skeleton). */
  const trSaveState = () => {
    const s = trState();
    return s && !s.only && !s.editor ? s : null;
  };
  /* ---------- undo and redo (rig/clipHistory.js) ---------- */
  /** The edits made this frame kept as a step (cut: the step ends here: a drag let go). */
  function trHistFlush(cut = false) {
    const H = TR.hist[TR.id], D = TR.drafts[TR.id];
    if (TR.histDirty && H && D) H.commit(D.clip);
    TR.histDirty = false;
    if (cut) H?.cut();
  }
  function trUndoRedo(redo) {
    const id = TR.id, D = TR.drafts[id], H = TR.hist[id];
    if (!D || !H || !TR.e) return;
    trHistFlush(true);
    const base = D.clip.base;
    if (!(redo ? H.redo(D.clip) : H.undo(D.clip))) return;
    D.dirty = true;
    forgetCustom(D.clip);
    if (!TR.held) trPause();
    // (baked or not: the clip it plays on changed)
    if (D.clip.base !== base) trReplay(TR.e, id);
    // (the folder drawn again as the clip is now, the bone picked still picked)
    const bone = TR.bone;
    TR.edFor = undefined;
    trMountEditor();
    if (bone) TR.ui?.selectBone(bone);
    TR.pathsDirty = true;
    TR.save?.refresh();
  }
  /* ---------- the clip sampled once per edit: the paths, the trails, onion, strobe (rig/motionViz.js) ---------- */
  const _sv = new THREE.Vector3(), _sm = new THREE.Matrix4();
  const flowOn = () => TR.flowF.trails || TR.flowF.onion || TR.flowF.strobe || TR.flowF.arrows;
  function trSampleNow(e, c) {
    TR.pathsDirty = false;
    TR.pathsAt = performance.now();
    if (TR.skFig !== e.fig) {
      TR.skFig = e.fig;
      TR.skHuman = figureSkeleton(e.fig);
    }
    const sk = TR.skHuman;
    const n = Math.max(12, Math.min(96, Math.round(c.T * TR.clock.stepFps)));
    // (a parkour act: in the world, along its path; else in his frame: the flow goes where he goes)
    const space = c.P ? 'world' : 'figure';
    const buf = new Float32Array(sk.names.length * 3);
    const P = c.P, pt = P?.t, pw = P?.wait;
    const u0 = TR.clock.u(c.T, c.loops);
    const at = (u) => {
      trHold(e, c, u);
      e.update(0);
      e.fig.group.updateMatrixWorld(true);
      sk.read(buf);
      if (space === 'figure') {
        _sm.copy(e.fig.group.matrixWorld).invert();
        for (let i = 0; i < buf.length; i += 3) _sv.fromArray(buf, i).applyMatrix4(_sm).toArray(buf, i);
      }
      const J = {};
      const put = (k, o) => {
        o.getWorldPosition(_sv);
        if (space === 'figure') _sv.applyMatrix4(_sm);
        J[k] = _sv.toArray();
      };
      for (const j of Object.keys(TRAIL_JOINTS)) if (e.fig.bones[j]) put(j, e.fig.bones[j]);
      if (e.fig.flash) put('muzzle', e.fig.flash);
      return { skel: buf, joints: J };
    };
    const D = TR.drafts[c.id];
    const clip = D?.clip ?? CUSTOM[c.id] ?? OVERRIDE[c.id];
    e.fig.sampling = true;
    try {
      TR.S = samplesFrom(at, { n, T: c.T, names: sk.names, pairs: sk.pairs, keys: clip ? keyTimes(clip) : [], space });
      // the built-in under an edited copy: sampled with the copy out of use (once per clip and height)
      if (D?.live && !D.custom && D.clip.base === c.id && OVERRIDE[c.id] === D.clip) {
        const bk = `${c.id}|${e.fig.clipName(c.id)}|${pkHeight}|${n}`;
        if (TR.SBkey !== bk) {
          delete OVERRIDE[c.id];
          try {
            TR.SB = samplesFrom(at, { n, T: c.T, names: sk.names, pairs: sk.pairs, space });
          } finally {
            OVERRIDE[c.id] = D.clip;
          }
          TR.SBkey = bk;
        }
      } else {
        TR.SB = null;
        TR.SBkey = null;
      }
    } finally {
      e.fig.sampling = false;
      trHold(e, c, u0);
      e.update(0);
      if (P) {
        P.t = pt;
        P.wait = pw;
      }
      if (!TR.held) e.fig.setPhase(null);
    }
    TR.sampleVer++;
    // the paths of the hands and feet (and the built-in's, faint)
    for (const l of TR.lines.children) {
      l.geometry.dispose();
      const src = l.userData.base ? TR.SB : TR.S;
      l.geometry = new THREE.BufferGeometry().setFromPoints(src ? src.frames.map((f) => new THREE.Vector3().fromArray(f.joints[l.name] ?? [0, 0, 0])) : []);
      if (l.userData.base) l.computeLineDistances();
    }
  }
  /** Each frame: the flow shown at the time shown (built again only after an edit: FlowViz.update's key). */
  function trFlow(e, c) {
    const F = TR.flowF;
    TR.flow.update(String(TR.sampleVer), () => TR.S, () => (F.base !== false ? TR.SB : null), F.joints);
    TR.flow.follow(e?.fig.group.matrixWorld);
    TR.flow.root.visible = !!c;
    if (!c) return;
    const joint = TR.bone && TRAIL_JOINTS[TR.bone] ? TR.bone : F.joint;
    TR.flow.show({ trails: F.trails, base: F.base, onion: F.onion ? F.onionN : 0, onionStep: F.onionStep, strobe: F.strobe ? F.strobeN : 0, arrows: F.arrows, joint }, TR.clock.u(c.T, c.loops));
  }
  /* ---------- the skeleton over whatever the Rig shows (rig/motionViz.js) ---------- */
  function trSkeleton() {
    const V = TR.skel;
    if (!V) return;
    if (V.mode === 'off') return void (V.group.visible = false);
    let src = null, body = null;
    if (dragonRig?.active) {
      // (its bones, FEAT-208 PLAN3 HM: the spine from the snout to the tail, the head, each leg and wing from the
      // spine's bone it hangs from; render/dragon.js f.bones, f.legs, f.wings. Before its figure is built: its zones)
      TR.dragonSk ??= chainSkeleton(() => {
        const d = dragonRig.stage.dragon, f = dragonRig.drawer?.figures?.[0];
        if (f?.bones) return dragonChains(f);
        return d?.spine ? dragonZones(d, dragonRig.stage.world).map((z) => ({ name: z.k, pts: z.pts.map((q) => q.p) })) : [];
      }, dragonRig.group);
      src = TR.dragonSk;
      body = dragonRig.drawer?.figures?.[0]?.root ?? null;
    } else if (selected?.fig && people()) {
      if (TR.skFig !== selected.fig) {
        TR.skFig = selected.fig;
        TR.skHuman = figureSkeleton(selected.fig);
      }
      src = TR.skHuman;
      body = selected.fig.group;
    }
    V.setSource(src, body);
    V.pick(TR.bone ? [TR.bone] : animEd?.bone ? [animEd.bone] : []);
    V.update();
  }
  /** The clip on the transport: its id, its parkour act (the root path) if it is one, its period (s), whether it loops. */
  function trClip(e = TR.e) {
    const id = TR.id;
    if (!e || !id) return null;
    const P = e.pk && !e.pk.cas && !e.pk.mel && e.pk.kind === id ? e.pk : null;
    const cus = CUSTOM[id];
    const T = P ? P.dur : cus ? cus.length : clipInfo(id)?.duration ?? e.fig.current?.getClip().duration ?? 1;
    return { id, P, T: Math.max(0.05, T), loops: P ? false : cus ? cus.loop : !ONCE[id], custom: !!cus };
  }
  /** What the bar and the Save row show. */
  function trState() {
    // (nothing before the stage is shown: show() sets TR.live)
    if (!TR.live) return null;
    // (a docked editor open: its clip on the bar, played by it)
    if (animEd && animEd.e === selected) {
      const c = trEdClip();
      return { id: animEd.id, label: LABELS[animEd.id] ?? animEd.id, T: c.T, loops: c.L, editor: true, builtin: !animEd.custom, overridden: !!OVERRIDE[animEd.id], edited: false };
    }
    // (the dragon: no clips here; the skeleton only)
    if (dragonRig?.active) return { only: 'skeleton', label: '🐉 The dragon' };
    if (!TR.e || !TR.id || TR.e !== selected || !trOn()) return null;
    const c = trClip(selected);
    if (!c) return null;
    const D = TR.drafts[TR.id], H = TR.hist[TR.id];
    return { id: TR.id, label: LABELS[TR.id] ?? TR.id, T: c.T, loops: c.loops, builtin: !isCustomId(TR.id), overridden: !!savedOverride(TR.id), edited: !!D?.dirty, canUndo: !!H?.canUndo || (TR.histDirty && !!H), canRedo: !!H?.canRedo, baked: (D?.clip ?? CUSTOM[TR.id])?.base === '_rest' };
  }
  /** The clip edited here (made the first time it is asked for: a built-in's copy, not yet in use; a custom clip itself). */
  function draftOf(id) {
    let D = TR.drafts[id];
    if (D) return D;
    if (CUSTOM[id]) {
      D = TR.drafts[id] = { clip: customLibrary().clips[id] ?? CUSTOM[id], custom: true, dirty: false, live: true };
      TR.hist[id] = new ClipHistory(D.clip);
      return D;
    }
    const saved = savedOverride(id);
    const info = clipInfo(id) ?? { duration: trClip()?.T ?? 1, loops: !ONCE[id] };
    const clip = saved ? JSON.parse(JSON.stringify(saved)) : overrideClip(id, info, LABELS[id] ?? id);
    D = TR.drafts[id] = { clip, custom: false, dirty: false, live: false };
    TR.hist[id] = new ClipHistory(clip);
    return D;
  }
  /** An edit is being keyed: held where he is, the copy put in use (he plays it in the built-in's place from now on). */
  function trEditing() {
    const e = TR.e, id = TR.id;
    if (!e || !id) return;
    const D = draftOf(id);
    D.dirty = true;
    TR.histDirty = true;
    if (!TR.held) trPause();
    if (!D.live) {
      D.live = true;
      OVERRIDE[id] = D.clip;
      trReplay(e, id);
    }
    forgetCustom(D.clip);
    TR.pathsDirty = true;
    TR.save?.refresh();
  }
  /** He plays it again from its start (the edited copy now; a parkour act's prop again), to be held at the clock's time. */
  function trReplay(e, id) {
    const pick = TR.pick;
    e.play(id);
    TR.pick = pick;
    e.fig.watchAdjust(true);
  }
  /** Posed at phase u (a parkour act: its root on its path there). */
  function trHold(e, c, u) {
    if (e.fig.shown === c.id) e.fig.setPhase(u);
    if (c.P) {
      c.P.t = u * c.P.dur;
      c.P.wait = 0;
    }
  }
  function trPause() {
    if (!TR.e) return;
    TR.held = true;
    TR.clock.playing = false;
    TR.pathsDirty = true;
    TR.e.fig.watchAdjust(true);
  }
  /** Play: an edited clip plays on the clock (held, looping as the bar says); else he is let go to play it as usual from there. */
  function trPlay() {
    const D = TR.drafts[TR.id];
    if (D?.live && D.dirty && TR.held) {
      const c = trClip();
      if (c && TR.clock.t >= c.T - 1e-3) TR.clock.t = 0;
      TR.clock.playing = true;
      return;
    }
    trRelease();
    TR.clock.playing = true;
  }
  /** He goes on by himself (his clip's own time from where it is held). */
  function trRelease() {
    const e = TR.e;
    if (TR.held && e?.fig) {
      e.fig.setPhase(null);
      if (!animEd) e.fig.watchAdjust(false);
    }
    TR.held = false;
    boneDrag.detach();
    if (TR.gizmos && ikDrag.object && TR.gizmos.balls[ikDrag.object.userData.ik] === ikDrag.object) ikDrag.detach();
  }
  function trStepK(k) {
    const c = trClip();
    if (!c) return;
    if (!TR.held) trPause();
    TR.clock.step(k, c.T, c.loops);
  }
  function trSeek(u) {
    const c = trClip();
    if (!c) return;
    if (!TR.held) trPause();
    TR.clock.seek(u, c.T);
  }
  /** A clip he now plays: the transport on it (from its start, playing), its folder on the right. */
  function trAdopt(id) {
    if (TR.held) trRelease();
    TR.id = id;
    TR.clock.playing = true;
    TR.lastU = 0;
    TR.pathsDirty = true;
    trMountEditor();
  }
  /** Each frame, before his update: the transport follows him or holds him. */
  function trStep(dt) {
    const e = trOn() ? selected : null;
    if (TR.e && TR.e !== e) {
      trRelease();
      TR.e = null;
      TR.id = null;
    }
    TR.e = e;
    if (!e) return trMountEditor();
    const shown = e.fig.shown;
    if (TR.pick) {
      // (an act picked: he plays it; a parkour act's name is its clip's)
      TR.startHeld = false;
      const k = TR.pick;
      TR.pick = null;
      trAdopt(shown === k || PARKOUR_ACTS[k] || parkourMoveOf(k) ? k : shown);
    } else if (shown !== TR.id) {
      // held (edited, paused): he stays on it; a once clip done and looping: again; else what he plays now
      if (TR.id && (TR.held || (TR.clock.loop && ONCE[TR.id] && TR.id !== 'die' && TR.id !== 'hit' && !e.d.dead))) trReplay(e, TR.id);
      else trAdopt(shown);
    }
    const c = trClip(e);
    if (!c) return;
    // (the Rig opened: he stands held at his clip's start; nothing plays until ▶ or a clip is picked)
    if (TR.startHeld) {
      TR.startHeld = false;
      TR.clock.t = 0;
      trPause();
    }
    if (TR.held) {
      TR.clock.advance(dt, c.T, c.loops);
      trHold(e, c, TR.clock.u(c.T, c.loops));
    } else {
      // following him: the clock at his clip's phase (paused there, that very pose is held)
      const a = e.fig.current;
      const u = c.P ? Math.min(1, c.P.t / c.P.dur) : a ? a.time / a.getClip().duration : 0;
      const ended = c.P ? c.P.t >= c.P.dur - 1e-6 : c.loops && u < TR.lastU - 0.5;
      if (!TR.clock.loop && ended) {
        // (loop off: held on its last frame)
        TR.clock.t = c.T;
        trPause();
        trHold(e, c, 1);
      } else TR.clock.t = u * c.T;
      TR.lastU = u;
    }
  }
  /** Each frame, after his update: the bar, the folder, the gizmos and the paths. */
  function trAfter() {
    const e = TR.e;
    if (TR.histDirty) trHistFlush();
    TR.bar?.tick();
    TR.ui?.tick();
    TR.st?.tick();
    if (Math.random() < 0.1) TR.save?.refresh();
    const on = !!e && TR.held;
    // the hand and foot balls (where the clip, and its pins, have them)
    if (on && e.fig.adjLayer) {
      TR.gizmos ??= new IKGizmos(scene);
      const D = TR.drafts[TR.id];
      const pins = {};
      for (const t in IK_TARGETS) pins[t] = !!D?.clip.ik?.[t]?.keys.length;
      TR.gizmos.visible = TR.gizmosOn && rigOverlays.ik && !benchShot;
      TR.gizmos.place(e.fig.adjLayer, pins, camera);
      const mk = TR.gizmos.mark;
      mk.visible = !!TR.bone && !benchShot;
      if (TR.bone) e.fig.bones[TR.bone].getWorldPosition(mk.position);
    } else if (TR.gizmos) {
      TR.gizmos.visible = false;
      TR.gizmos.mark.visible = false;
    }
    // the picked bone's rotate gizmo, with the bone
    if (on && TR.bone && !TR.boneDragging && !benchShot) {
      const b = e.fig.bones[TR.bone];
      b.getWorldPosition(boneProxy.position);
      b.getWorldQuaternion(boneProxy.quaternion);
      if (boneDrag.object !== boneProxy && !ikDrag.dragging) boneDrag.attach(boneProxy);
    } else if ((!on || !TR.bone || benchShot) && boneDrag.object) boneDrag.detach();
    trPaths(e);
  }
  /**
   * The paths of the hands and feet over the clip (lines; the built-in's under an edited copy,
   * faint and dashed) and the flow of the moves: the clip sampled once (trSampleNow) when it is
   * taken up and again after each edit, held or playing; drawn from that until the next.
   */
  const PATH_COLOURS = { handL: '#ffd27a', handR: '#ffb27c', footL: '#7cc8ff', footR: '#6cc070' };
  function trPaths(e) {
    if (!TR.flow) {
      TR.flow = new FlowViz(scene);
      TR.lines = new THREE.Group();
      for (const [k, col] of Object.entries(PATH_COLOURS)) {
        const l = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: 0.9, depthTest: false }));
        l.renderOrder = 8;
        l.name = k;
        const b = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineDashedMaterial({ color: col, transparent: true, opacity: 0.35, depthTest: false, dashSize: 0.03, gapSize: 0.02 }));
        b.renderOrder = 7;
        b.name = k;
        b.userData.base = true;
        TR.lines.add(l, b);
      }
      TR.flow.root.add(TR.lines);
    }
    const c = e && trClip(e);
    TR.lines.visible = !!c && TR.pathsOn && rigOverlays.paths && !benchShot;
    for (const l of TR.lines.children) if (l.userData.base) l.visible = TR.flowF.base !== false;
    if (c && (TR.pathsOn || flowOn()) && TR.pathsDirty && performance.now() - TR.pathsAt > 150) trSampleNow(e, c);
    trFlow(e, c);
  }
  /** A bone picked (on him, or in the folder's list): the rotate gizmo on it. */
  function trSelectBone(b) {
    TR.bone = ADJ_BONES.includes(b) ? b : null;
    if (!TR.bone) boneDrag.detach();
  }
  // the picked bone turned with a gizmo: keyed at the frame shown (over what the clip has there)
  const boneProxy = new THREE.Object3D();
  scene.add(boneProxy);
  const boneDrag = new TransformControls(camera, renderer.domElement);
  boneDrag.setMode('rotate');
  boneDrag.setSpace('local');
  boneDrag.setSize(0.7);
  scene.add(boneDrag.getHelper());
  boneDrag.addEventListener('dragging-changed', (ev) => {
    controls.enabled = !ev.value;
    TR.boneDragging = ev.value;
    if (ev.value) trEditing();
    else {
      trHistFlush(true);
      TR.ui?.refresh();
    }
  });
  const _q0 = new THREE.Quaternion(), _q1 = new THREE.Quaternion(), _eu = new THREE.Euler();
  boneDrag.addEventListener('objectChange', () => {
    const e = TR.e, b = TR.bone;
    if (!TR.boneDragging || !e || !b) return;
    const bone = e.fig.bones[b], L = e.fig.adjLayer;
    // the bone's new turn (in its parent's frame), over the mixer's (the clip's own, before the keys)
    bone.parent.getWorldQuaternion(_q0).invert().multiply(boneProxy.quaternion);
    const base = L?.active ? L.savedQuat(ADJ_BONES.indexOf(b), _q1) : _q1.copy(bone.quaternion);
    _eu.setFromQuaternion(base.invert().multiply(_q0), 'XYZ');
    const D = draftOf(TR.id), c = trClip();
    const u = TR.clock.u(c.T, c.loops);
    const keys = (D.clip.bones[b] ??= { amp: 1, keys: [] }).keys;
    if (D.custom || D.clip.base === '_rest') setKey(keys, u, [_eu.x, _eu.y, _eu.z]);
    else keyLocal(keys, u, [_eu.x, _eu.y, _eu.z], [0, 0, 0], spanFor(D.clip.length), D.clip.loop);
    forgetCustom(D.clip);
    TR.pathsDirty = true;
    TR.histDirty = true;
  });
  /** A hand or foot ball dragged: its point (figure space) pinned at the frame shown, the limb reaching it. */
  function trDragIK(t) {
    const e = TR.e;
    if (!e || !t) return;
    const D = draftOf(TR.id), c = trClip();
    const p = e.fig.group.worldToLocal(ikDrag.object.position.clone());
    const u = TR.clock.u(c.T, c.loops);
    const keys = (D.clip.ik[t] ??= { keys: [] }).keys;
    if (D.custom) setKey(keys, u, [p.x, p.y, p.z, 1]);
    else keyLocal(keys, u, [p.x, p.y, p.z, 1], [p.x, p.y, p.z, 0], spanFor(D.clip.length), D.clip.loop);
    forgetCustom(D.clip);
    TR.pathsDirty = true;
    TR.histDirty = true;
  }
  /** The Clips folder: the clip shown edited at the frame shown (its bones, root, hands and feet). */
  function trMountEditor() {
    const el = $('clipEditBody');
    if (!el) return;
    const id = TR.e ? TR.id : null;
    if (TR.edFor === id) return;
    TR.ui?.dispose?.();
    TR.ui = null;
    TR.edFor = id;
    TR.bone = null;
    TR.st?.refresh();
    if (!id) {
      // (WP-RIGLAYOUT: the soundtrack and his voice in the Clip pane all the same)
      el.replaceChildren(Object.assign(document.createElement('p'), { className: 'hint', textContent: 'Play a clip on him (🎬 Clips…), pause it (Space, or the bar at the bottom), then pick a bone (click it on him) or drag a hand or foot ball: the edit is keyed at that frame. A built-in clip is edited as a copy over it; Save (the second row) makes it play in its place everywhere.' }), ...[TR.soundEl, TR.voiceEl].filter(Boolean));
      return;
    }
    const D = draftOf(id);
    el.replaceChildren();
    TR.ui = mountClipEditor(el, {
      get: () => draftOf(id).clip,
      clock: TR.clock,
      // (WP-EMOLANE: 'emotions', his face's emotion keys on a lane of their own beside the bones' keys)
      sections: ['keys', 'emotions', 'bones', 'root', 'ik'],
      keys: false,
      // (a click or a drag on a lane: held at that time, as the transport's scrub; a drag let go or a button: one undo step)
      seek: (u) => trSeek(u),
      cut: () => trHistFlush(true),
      // (the built-in's own motion under the keys, faint in the curves: ai/customAnims.js sampleBase)
      baseOf: (k, name) => trBaseOf(id, k, name),
      head: D.custom ? ' · a new animation, edited at the frame shown' : ' · built-in: edited as a copy over it, at the frame shown',
      keyAt: (keys, u, v, rest) => {
        trEditing();
        const C = draftOf(id).clip;
        // (a custom clip, or a copy baked into keys: a key there; else eased in over the built-in)
        return draftOf(id).custom || C.base === '_rest' ? setKey(keys, u, v) : keyLocal(keys, u, v, rest, spanFor(C.length), C.loop);
      },
      changed: () => trEditing(),
      endOf: (t) => {
        const L = TR.e?.fig.adjLayer;
        if (!L) return null;
        return TR.e.fig.group.worldToLocal(L.targets[t].clone()).toArray().map((v) => Math.round(v * 1000) / 1000);
      },
      setGizmos: (on) => (TR.gizmosOn = on),
      selectBone: (b) => trSelectBone(b),
      // (WP-RIGLAYOUT, the user: "Soundtrack should be merged with clip"; voice "with emotions": the soundtrack's lane under
      // the keys, his voice beside his emotions, in the one ✏️ Clip pane)
      after: (sec, host) => {
        if (sec === 'keys' && TR.soundEl) host.append(TR.soundEl);
        if (sec === 'emotions' && TR.voiceEl) host.append(TR.voiceEl);
      },
    });
  }
  /** The built-in's own motion under clip id's keys (a bone's turns or the root's moves at 49 phases), or null (over the rest pose). */
  function trBaseOf(id, k, name) {
    const e = TR.e, D = TR.drafts[id];
    const b = D?.clip.base;
    if (!e || !b || b === '_rest') return null;
    const key = e.fig.clipName(b);
    const S = (TR.baseS[key] ??= sampleBase(e.fig.actions[key]?.getClip() ?? null, A.clips._rest, 48));
    return k === 'bone' ? S.bones[name] ?? null : S.root;
  }
  /** ⤓ Bake to keys: the clip shown recorded into keys over the rest pose (ai/customAnims.js bakeClip), in place. */
  function trBake() {
    const e = TR.e, id = TR.id;
    if (!e || !id) return '';
    const D = draftOf(id);
    if (D.clip.base === '_rest') return 'Its keys are the whole motion already';
    const src = e.fig.actions[e.fig.clipName(D.clip.base)]?.getClip() ?? A.clips[D.clip.base];
    if (!src || !A.clips._rest) return 'Nothing to bake it from';
    trEditing();
    const B = bakeClip(D.clip, src, A.clips._rest);
    restoreClip(D.clip, JSON.stringify(B));
    forgetCustom(D.clip);
    trReplay(e, id);
    TR.histDirty = true;
    TR.edFor = undefined;
    trMountEditor();
    TR.pathsDirty = true;
    TR.save?.refresh();
    const n = Object.values(D.clip.bones).reduce((s, x) => s + x.keys.length, 0);
    return `Baked: ${Object.keys(D.clip.bones).length} bones, ${n} keys and the root over the rest pose (Ctrl+Z to undo; Save to keep)`;
  }
  /**
   * ⇪ To the project: the saved animations into src/files/clips.js (the dev server's save, POST /__dev/clips). WP-SAVEUNIFORM
   * (one way to save everywhere, ui/projectSave.js): no dev server, said so, nothing downloaded by itself (the clip
   * library's ⤓ Export hands the animations over).
   */
  async function trToProject() {
    const L = projectLibrary(customLibrary());
    const n = `${Object.keys(L.clips).length} animations, ${Object.keys(L.overrides).length} overrides`;
    const [{ saveToProject }, { NO_DEV_SAVE }] = await Promise.all([import('../ui/projectSave.js'), import('../files/rulesToProject.js')]);
    const noDev = (m) => Object.assign(new Error(m), { code: NO_DEV_SAVE });
    const R = await saveToProject(async () => {
      let r;
      try {
        r = await fetch('/__dev/clips', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(L) });
      } catch (e) {
        throw noDev(String(e?.message ?? e));
      }
      const j = await r.json().catch(() => ({}));
      if (r.status === 404 || typeof j.written !== 'string') throw noDev('no /__dev/clips here');
      if (!r.ok) throw new Error(j.error ?? r.status);
      return { written: [j.written] };
    }, { file: 'src/files/clips.js', detail: () => `${n}: shipped with the game from the next load` });
    return R.out === 'kept' ? `Kept in this browser, not in the project: no dev server writes src/files/clips.js here (run npm run serve -- --dev-save and press this again; or ⤓ Export the library and put it in with “node scripts/clips.mjs merge clips.json”).` : R.msg;
  }
  /** Put the library in use again after a save (keepCustom), the edits not saved still in use here. */
  function trKeep() {
    keepCustom();
    for (const [k, D] of Object.entries(TR.drafts)) if (D.live && D.dirty && !D.custom) OVERRIDE[k] = D.clip;
  }
  /** A built-in's copy given up: out of use (the saved one, if any, back). */
  function trDrop(id) {
    const D = TR.drafts[id];
    delete TR.drafts[id];
    delete TR.hist[id];
    if (D && !D.custom && OVERRIDE[id] === D.clip) delete OVERRIDE[id];
  }
  /** Leaving the Rig: the edits not saved dropped (the world plays what is saved). */
  function trDropUnsaved() {
    trRelease();
    for (const [k, D] of Object.entries(TR.drafts)) if (!D.custom && D.dirty) trDrop(k);
    installCustom(customLibrary());
    TR.edFor = undefined;
    trMountEditor();
  }
  /** The clip edited here on the stage again (after a save or a revert): held where it was. */
  function trRefresh() {
    const e = TR.e, id = TR.id;
    if (e && id) trReplay(e, id);
    TR.edFor = undefined;
    trMountEditor();
    TR.pathsDirty = true;
    TR.save?.refresh();
  }
  function trSave() {
    const id = TR.id, D = TR.drafts[id];
    if (!id || !D?.dirty) return 'Nothing changed';
    delete TR.hist[id];
    if (D.custom) {
      delete TR.drafts[id];
      trKeep();
      trRefresh();
      return `Saved: ${D.clip.label}`;
    }
    (customLibrary().overrides ??= {})[id] = D.clip;
    delete TR.drafts[id];
    trKeep();
    trRefresh();
    return `Saved: ${LABELS[id] ?? id} is overridden everywhere it is played (the Rig, Play, the agents, the movies)`;
  }
  function trSaveAs({ name, group }) {
    const id = TR.id;
    if (!id) return '';
    const D = TR.drafts[id];
    const src = D?.clip ?? CUSTOM[id] ?? savedOverride(id) ?? overrideClip(id, clipInfo(id) ?? { duration: trClip()?.T ?? 1, loops: !ONCE[id] }, LABELS[id] ?? id);
    const nid = saveAsClip(customLibrary(), src, { name, label: name, group });
    // (the edit not saved went into the new one: the built-in as it was, here)
    if (D && !D.custom) trDrop(id);
    else if (D?.custom) delete TR.drafts[id];
    trKeep();
    trRefresh();
    return `Saved as “${name}” (${group}): a new animation, in 🎬 Clips… (${nid})`;
  }
  function trRevert() {
    const id = TR.id;
    if (!id || isCustomId(id)) return '';
    trDrop(id);
    delete customLibrary().overrides?.[id];
    trKeep();
    trRefresh();
    // (the project ships an edit of it: that one plays: src/files/clips.js)
    return savedOverride(id) ? `${LABELS[id] ?? id}: back to the project’s shipped edit (src/files/clips.js)` : `${LABELS[id] ?? id}: as made`;
  }
  TR.bar = mountTransport(root, {
    clock: TR.clock,
    // (the rigged parts on the stage: their clip on the bar, rig/partsRig.js)
    state: () => (partsRig?.active ? partsRig.trState() : trState()),
    // (a docked editor open: the bar plays its clip on the same clock)
    pause: () => (partsRig?.active ? partsRig.pause() : animEd ? (TR.clock.playing = false) : trPause()),
    play: () => {
      // (a clip with sound cues: the sound on, by this click)
      if (cuesShown()) cueSoundOn();
      return partsRig?.active ? partsRig.play() : animEd ? (TR.clock.playing = true) : trPlay();
    },
    step: (k) => (partsRig?.active ? partsRig.step(k) : animEd ? trEdStep(k) : trStepK(k)),
    seek: (u) => (partsRig?.active ? partsRig.seek(u) : animEd ? trEdSeek(u) : trSeek(u)),
    paths: (on) => {
      TR.pathsOn = on;
      TR.pathsDirty = true;
    },
    undo: () => trUndoRedo(false),
    redo: () => trUndoRedo(true),
    skeleton: (m) => (TR.skel ??= new SkeletonView(scene)).setMode(m),
    flowState: TR.flowF,
    flow: () => (TR.pathsDirty = TR.pathsDirty || !TR.S),
    active: () => shown && (trOn() || !!animEd || !!partsRig?.active),
  });
  // (in the editor: in the bottom strip, with the Force box)
  ED?.strip.append(TR.bar.el);
  // the clip transport and the Force box: moved (⠿: to an edge, or floating anywhere), resized, folded (✕) as the docks are (ui/panes.js)
  if (ED) {
    registerPane(TR.bar.el, { module: 'rig', id: 'transport', label: 'Clip transport', side: 'bottom', sides: ['bottom', 'float', 'left', 'right'], size: 96, onChange: () => edReady && resize() });
    registerPane($('forceBox'), { module: 'rig', id: 'forces', label: 'Forces', side: 'bottom', sides: ['bottom', 'float', 'left', 'right'], size: 140, onChange: () => edReady && resize() });
  }
  {
    const host = (TR.saveHost = document.createElement('span'));
    host.className = 'saveHost';
    tabsEl.after(host);
    TR.save = mountSaveRow(host, { state: trSaveState, save: trSave, saveAs: trSaveAs, revert: trRevert, groups: clipGroups, bake: trBake, toProject: trToProject });
  }
  // the flow's options (which joints have trails, the onion's and the strobe's frames): the sub navigation's 〰 Flow pane
  // (WP-RIGLAYOUT: kept in paneHold till that pane takes it: rig/rigWorkbenchPanel.js paneBody)
  {
    const hold = $('paneHold');
    const det = document.createElement('details');
    det.className = 'clipEdit flowEdit';
    det.dataset.id = 'flowEdit';
    det.open = true;
    const sum = document.createElement('summary');
    sum.className = 'lab';
    sum.textContent = '〰 The flow of the moves (trails, onion, strobe)';
    det.append(sum);
    hold.append(det);
    TR.flowEl = det;
    mountFlowOptions(det, TR.flowF, () => TR.flow?.invalidate());
    // the clip's soundtrack (rig/soundtrackPanel.js): sounds and music at their times, saved with it; WP-RIGLAYOUT: a
    // lane under the clip editor's keys (its after: trMountEditor), his voice beside his emotions
    const sd = document.createElement('details');
    sd.className = 'clipEdit soundEdit';
    sd.dataset.id = 'soundEdit';
    sd.open = true;
    const ss = document.createElement('summary');
    ss.className = 'lab';
    ss.textContent = '🔊 Soundtrack (sounds, music): its lane under the keys';
    sd.append(ss);
    hold.append(sd);
    TR.soundEl = sd;
    TR.voiceEl = $('voiceEdit');
    // (the clip editor, ✏️ Edit the clip: out of the Clips section, the ✏️ Clip pane's)
    TR.clipEl = $('clipEdit');
    if (TR.clipEl) hold.append(TR.clipEl);
    TR.st = mountSoundtrack(sd, {
      get: () => (TR.e && TR.id ? draftOf(TR.id).clip : null),
      changed: () => trEditing(),
      time: () => {
        const c = trClip();
        return c ? TR.clock.shown(c.T, c.loops) : 0;
      },
      length: () => trClip()?.T ?? 1,
      seek: (t) => trSeek(t / (trClip()?.T ?? 1)),
      preview: cuePreview,
    });
  }
  trMountEditor();
  // the Obstacle slider: the selected act's range; moving it replays the act over the new height
  let pkLast = null;
  const pkSlider = $('pkH');
  function pkShow(k) {
    const m = parkourMoveOf(k) ?? k;
    const a = PARKOUR_ACTS[m];
    if (!a) return;
    pkLast = k;
    pkSlider.min = a.min;
    pkSlider.max = a.max;
    const h = parkourHeight(m, pkHeight);
    pkSlider.value = h;
    $('pkHo').textContent = h.toFixed(2) + ' m';
  }
  pkSlider.oninput = () => {
    pkHeight = +pkSlider.value;
    $('pkHo').textContent = pkHeight.toFixed(2) + ' m';
    if (!pkLast) return;
    for (const e of allMode ? soldiers : [selected]) if (e?.pk && !e.pk.roll) e.play(pkLast);
    TR.pathsDirty = true;
  };
  const tg = (id, fn) => {
    const b = $(id);
    b.onclick = () => {
      const v = b.getAttribute('aria-pressed') !== 'true';
      b.setAttribute('aria-pressed', String(v));
      fn(v);
    };
    return b;
  };
  // (WP-RIGLAYOUT: Damage on click's second switch and its read-out go to the right pane's 🎯 Hit damage: held by reference)
  const tgFire2El = $('tgFire2'), lastHitEl = $('lastHit');
  const tgAll = tg('tgAll', (v) => (allMode = v));
  // (WP-RIGCLOSEUP: in a close-up, Damage on click brings the outlines back: where to click is seen)
  const f1 = tg('tgFire', (v) => {
    fireMode = v;
    tgFire2El.setAttribute('aria-pressed', String(v));
    closeQuietNow();
  });
  tg('tgFire2', (v) => {
    fireMode = v;
    f1.setAttribute('aria-pressed', String(v));
    closeQuietNow();
  });
  tg('tgPull', (v) => {
    pullOn = v;
    for (const e of soldiers) (e.fig.cloth?.setPull(v), setGarmentPull(e.fig, v));
    if (!v) return;
    // (WP-RIGFIX5: what he wears of his kit pulled too: the foot soldier's jacket and trousers, over his pattern clothes)
    const dressed = soldiers.some((e) => e.fig.cloth?.items?.length || e.fig.kitGear?.garments?.length);
    toast(dressed ? '✋ Drag his clothes with the mouse (the view turns again when you let go)' : 'He wears no garments cut by pattern yet: Agent › Looks › 👕 Garments by pattern… (try the Soldier’s set), then pull at them here', dressed ? 3000 : 6000);
  });
  // (WP-HEADCLOTH4, the user's answer 489: the head's skin pulled as a tool, as the cloth is: rig/skinPull.js; the Head tab's too)
  const skinTgl = tg('tgSkinPull', (v) => setSkinTool(v));
  function setSkinTool(v) {
    skinPullOn = !!v;
    skinTgl.setAttribute('aria-pressed', String(skinPullOn));
    if (!skinPullOn) return;
    const own = soldiers.some((e) => e.fig?.ictOn || e.fig?.ictHead);
    toast(own ? '🤏 Drag on his face to pull his skin; let go and it springs back (the view turns again when you let go)' : 'His head’s skin as cloth needs his realistic (ICT) head close up: come closer, or Agent › Looks', own ? 3000 : 6000);
  }
  // (WP-RIGLAYOUT: ✋ Pull the cloth and 🤏 Pull the skin in the right pane's 🤚 Physics group, Damage on click's second
  // switch and its read-out in its 🎯 Hit damage (rig/rigWorkbenchPanel.js physicsTools, hitReadout): out of the Clips and
  // the hit zones' sections (the left pane), kept in paneHold while the right pane does not show them)
  const LAYOUT_OUT = { cloth: $('tgPull'), skin: skinTgl, fire2: tgFire2El, lastHit: lastHitEl };
  $('paneHold').append(...Object.values(LAYOUT_OUT).filter(Boolean));
  tg('tgDrop', (v) => (dropOnDeath = v));
  $$('[data-det]').forEach((b) => (b.onclick = () => selected?.detach(b.dataset.det)));
  $('reequip').onclick = () => selected?.reequip();
  $('rollPick').onclick = () => selected?.reequip(true);
  $('dropWpn').onclick = () => {
    for (const e of gearTargets()) e.dropWeapon();
    onChange();
  };
  $('dropPack').onclick = () => {
    for (const e of gearTargets()) e.dropPack();
  };
  // experience (ai/soldier.js SKILL): his reload, switch and pick-up speed and his recoil control here; aim, nerve, hand-to-hand in the world
  $('skillInfo').textContent = SKILL_INFO;
  $('skillSel').title = SKILL_INFO;
  $('skillSel').onchange = () => {
    for (const e of gearTargets()) {
      e.skill = $('skillSel').value;
      applyGear(e.fig, e.skill, e.kit);
    }
    onChange();
  };
  // the primary: each weapon its grips, carry, aim and firing (operator/rig.js WEAPON_STYLE), and what it allows
  for (const k of PRIMARIES) {
    const o = document.createElement('option');
    o.value = k;
    o.textContent = HANDLING[k].label;
    $('primarySel').appendChild(o);
  }
  $('primarySel').onchange = () => {
    const k = $('primarySel').value;
    for (const e of gearTargets()) {
      // (his loadout follows: the Loadout panel shows the weapon, its weight counts)
      if (e.kit) e.kit = fullKit(undefined, { ...e.kit, primary: k === 'torch' ? 'flamer' : k === 'unarmed' ? 'none' : k });
      if (k === 'torch' || e.loadout === 'torch' || k === 'unarmed' || e.loadout === 'unarmed') e.setLoadout(k);
      else {
        e.loadout = k;
        e.fig.setPrimary(k);
        applyGear(e.fig, e.skill, e.kit);
      }
    }
    recoilChanged();
    onChange();
  };
  /* ---------- weapon in hand, armour, reload speed, look up / down ---------- */
  // (the Attachments panel's close-up: the camera 0.75 m from the middle of his weapon and what is
  // fitted to it, from the side it is seen from now; again: back where it was)
  let weaponCam = null;
  function frameWeapon(e, on) {
    const part = e?.fig?.parts?.rifle;
    if (on) {
      if (!part) return false;
      const c = new THREE.Box3().setFromObject(part).getCenter(new THREE.Vector3());
      weaponCam ??= [camera.position.clone(), controls.target.clone(), controls.minDistance];
      controls.minDistance = 0.3; // (the stage's 1 m would hold it off)
      const d = camera.position.clone().sub(controls.target).normalize();
      controls.target.copy(c);
      camera.position.copy(c).addScaledVector(d, 0.75).add(new THREE.Vector3(0, 0.08, 0));
    } else if (weaponCam) {
      camera.position.copy(weaponCam[0]);
      controls.target.copy(weaponCam[1]);
      controls.minDistance = weaponCam[2];
      weaponCam = null;
    }
    controls.update();
    return true;
  }
  const gearTargets = () => (allMode ? soldiers : [selected]).filter((e) => e && !e.d.dead);
  // what is fitted to his primary: its own panel (rig/attachPanel.js), kept in his kit, drawn on the weapon
  import('./attachPanel.js').then(({ mountAttachPanel }) => {
    attachUi = mountAttachPanel(root.querySelector('[data-id="attachBox"]'), { targets: () => gearTargets(), kitOf: (e) => currentKit(e), wear: (e, k) => wearKit(e, k), changed: () => onChange(), frameWeapon: (e, on) => frameWeapon(e, on) });
    if (selected) attachUi.refresh(selected);
  }).catch(() => {});
  // weapon in hand: what he carries (ai/weapons.js carried: the primary, the carbine, the knife, bare hands), each from its place on him
  const SWITCH_TO = { carbine: 'secondary', knife: 'knife', unarmed: 'fists' };
  let weaponsShown = '';
  function showWeapons(e) {
    const list = carried({ loadout: e.loadout, primary: e.fig.primaryKind });
    const key = list.join() + '|' + e.fig.handling;
    if (key === weaponsShown) return;
    weaponsShown = key;
    const box = $('weapons');
    box.textContent = '';
    for (const k of list) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = k === 'unarmed' ? 'Bare hands' : HANDLING[k].label.replace(/ \(.*\)$/, '');
      b.title = HANDLING[k].slot ? `Carried ${HANDLING[k].slot}` : 'Fists up: hand-to-hand';
      b.classList.toggle('on', e.fig.handling === k);
      b.onclick = () => {
        for (const t of gearTargets()) {
          const s = t.fig.switchWeapon(SWITCH_TO[k] ?? 'rifle');
          toast(s ? `${b.textContent} in ${s.toFixed(1)} s` : `${t.name}: already in hand, or gone`);
        }
      };
      box.appendChild(b);
    }
  }
  /* ---------- lights and senses (ai/flashlight.js, ai/perception.js) ---------- */
  function lightKind(e) {
    return e.fig.handling ?? 'rifle';
  }
  function showLights(e) {
    if (!e) return;
    const k = lightKind(e);
    const on = hasWeaponLight({ weaponLight: e.weaponLight }, k);
    $('tgWLight').setAttribute('aria-pressed', String(on));
    $('tgLight').setAttribute('aria-pressed', String(!!(e.fig.lightOn || e.fig.torchOn)));
    const s = lightSource({ handling: k, weaponLight: e.weaponLight });
    $('lightInfo').textContent = s.src === 'weapon' ? `The light on the ${HANDLING[k]?.label ?? k} shines along the muzzle, where he aims.` : s.src === 'hand' ? 'A hand free: the torch from the pouch on the left of his belt, in the left hand' + (k === 'pistol' ? ' (with the pistol: under the wrist, Harries; or out to the side, FBI).' : '.') : s.why;
    const P = senseProfile({ skill: e.skill, ...(e.senses ?? {}) }, 'human');
    $('senseInfo').textContent = `As ${e.skill ?? 'regular'}: picks up an enemy in clear sight to ${Math.round(P.sightRange)} m in daylight (less in fog, smoke and the dark; his light or the enemy's helps), sees ${P.fov}° round, notices something plain and close in ${P.react.toFixed(2)} s, hears ${P.hearing.toFixed(2)}× as far (a rifle shot ~3 km, a walk ~10 m).`;
  }
  tg('tgWLight', (v) => {
    for (const e of gearTargets()) {
      e.weaponLight = { ...(typeof e.weaponLight === 'object' ? e.weaponLight : {}), [lightKind(e)]: v };
      if (!v) e.fig.setGear({ thermal: e.fig.thermal.visible, light: false });
      showLights(e);
    }
  });
  tg('tgLight', (v) => {
    for (const e of gearTargets()) {
      const s = lightSource({ handling: lightKind(e), weaponLight: e.weaponLight });
      if (v && !s.src) toast(`${e.name}: ${s.why}`);
      e.fig.setGear({ thermal: e.fig.thermal.visible, light: v && s.src === 'weapon' });
      if (s.src === 'hand') {
        if (v && !e.fig.torchOut) e.fig.drawTorch(true);
        e.fig.setTorch(v || e.fig.torchOut, v, $('torchGrip').value);
      }
      showLights(e);
    }
  });
  $('torchGrip').onchange = () => {
    for (const e of gearTargets()) e.fig.setTorch(e.fig.torchOut, e.fig.torchOn, $('torchGrip').value);
  };
  const senseSlider = (id, out, key, fmt) => {
    $(id).oninput = () => {
      const v = +$(id).value;
      $(out).textContent = fmt(v);
      for (const e of gearTargets()) {
        e.senses = { ...(e.senses ?? {}), [key]: v };
        showLights(e);
      }
    };
  };
  senseSlider('sightS', 'sightO', 'sightRange', (v) => v + ' m');
  senseSlider('fovS', 'fovO', 'fov', (v) => v + '°');
  senseSlider('hearS', 'hearO', 'hearing', (v) => '×' + v.toFixed(2));
  void SENSES; void LIGHT_MOUNT;
  tg('tgArmour', (v) => {
    GEAR.armour = v;
    for (const e of soldiers) e.fig.setArmour(v);
  });
  $('reloadS').oninput = () => {
    GEAR.reload = +$('reloadS').value;
    $('reloadO').textContent = '×' + GEAR.reload.toFixed(2);
    for (const e of soldiers) e.fig.setClipSpeed('reload', GEAR.reload / (SKILL[e.skill] ?? SKILL.regular).reload);
  };
  $('lookS').oninput = () => {
    const v = +$('lookS').value;
    GEAR.look = v;
    $('lookO').textContent = Math.round((v * 180) / Math.PI) + '°';
    for (const e of gearTargets()) e.fig.setLook(v);
  };
  // recoil: the override factor and the fire mode; the firing clips (Shoot, Crouch fire, Prone fire) rebaked
  const recoilChanged = () => {
    const gun = (selected && gunOf(selected.fig)) ?? 'rifle';
    const R = recoilSpec(gun, { recoil: GEAR.recoil, mode: GEAR.fireMode });
    $('recoilO').textContent = '×' + GEAR.recoil.toFixed(2);
    $('recoilInfo').textContent = `${GUNS[gun].label}: ${R.energy.toFixed(1)} J free recoil ×${GEAR.recoil.toFixed(2)}: kick ${(R.kick * 100).toFixed(1)} cm, muzzle rise ${((R.rise * 180) / Math.PI).toFixed(1)}° a round, recovery ${R.recovery.toFixed(2)} s; ${R.rounds} round${R.rounds > 1 ? 's' : ''} a pull${R.rpm ? ` at ${R.rpm} rounds/min (the climb piles up in a burst or on auto)` : ''}${R.pump ? `, then the pump worked (${R.pump} s)` : ''}.`;
    for (const e of soldiers) {
      const g = gunOf(e.fig);
      if (g) e.fig.setRecoil(recoilSpec(g, { recoil: GEAR.recoil, mode: GEAR.fireMode }), (SKILL[e.skill] ?? SKILL.regular).control);
    }
  };
  $('recoilS').oninput = () => {
    GEAR.recoil = +$('recoilS').value;
    recoilChanged();
  };
  $('fireMode').onchange = () => {
    GEAR.fireMode = $('fireMode').value;
    recoilChanged();
  };
  function setRange(id, v) {
    $(id).value = v;
    $(id).oninput();
  }
  // hit-area editor: operator/rig.js ZONES itself (the simulation's table)
  const zSel = $('zoneSel');
  ZONES.forEach((z, i) => {
    const o = document.createElement('option');
    o.value = i;
    o.textContent = z.label;
    zSel.appendChild(o);
  });
  const zR = $('zR'), zL = $('zL'), zM = $('zM');
  function zoneUI() {
    const z = ZONES[+zSel.value];
    zR.value = z.r;
    zL.value = z.len;
    zM.value = z.mult;
    $('zRo').textContent = (+z.r).toFixed(3);
    $('zLo').textContent = (+z.len).toFixed(2);
    $('zMo').textContent = '×' + (+z.mult).toFixed(1);
  }
  function zoneApply() {
    const z = ZONES[+zSel.value];
    z.r = +zR.value;
    z.len = +zL.value;
    z.mult = +zM.value;
    zoneUI();
    // (and fitted to his body again: operator/rig.js setBody places them on his own bones)
    for (const e of soldiers) for (const m of e.fig.zones) if (m.userData.zone === z) placeZone(m, z), e.body && e.fig.setBody(e.body);
  }
  zSel.onchange = () => (zoneUI(), showHitZones());
  [zR, zL, zM].forEach((s) => (s.oninput = zoneApply));
  zoneUI();
  // clicks on a soldier: select him (and with Damage on click, hit him in that zone)
  const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
  let down = null;
  renderer.domElement.addEventListener('pointerdown', (ev) => (down = [ev.clientX, ev.clientY]));
  // ✋ Pull the cloth: a garment taken where the mouse goes down (before the view's orbit: capture), dragged on a
  // plane facing the camera through where it was taken, let go anywhere (operator/clothFigure.js grab, drag, letGo)
  const pull = { cloth: null, plane: new THREE.Plane(), p: new THREE.Vector3() };
  const pullRay = (ev) => {
    const r = renderer.domElement.getBoundingClientRect();
    mouse.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(mouse, camera);
    return ray.ray;
  };
  renderer.domElement.addEventListener('pointerdown', (ev) => {
    if (!pullOn || !people() || ev.button !== 0) return;
    const R = pullRay(ev), o = R.origin.toArray(), d = R.direction.toArray();
    let best = null;
    const take = (C, h) => {
      if (!h) return;
      if (best && best.h.t <= h.t) C.letGo();
      else (best?.C.letGo(), (best = { C, h }));
    };
    for (const e of soldiers) {
      if (!e.fig.group.visible) continue;
      const C = e.fig.cloth;
      if (C?.items?.length) take(C, C.grab(o, d));
      // (what he wears of his kit, pulled as his pattern clothes are: operator/garmentWear.js; WP-RIGFIX5)
      const fig = e.fig;
      if (fig.kitGear?.garments?.length) take({ drag: (p) => garmentDrag(fig, p), letGo: () => garmentLetGo(fig) }, garmentGrab(fig, o, d));
    }
    if (!best) return;
    pull.cloth = best.C;
    R.at(best.h.t, pull.p);
    pull.plane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()).negate(), pull.p);
    controls.enabled = false;
    renderer.domElement.setPointerCapture?.(ev.pointerId);
  }, true);
  renderer.domElement.addEventListener('pointermove', (ev) => {
    if (!pull.cloth) return;
    if (pullRay(ev).intersectPlane(pull.plane, pull.p)) pull.cloth.drag(pull.p.toArray());
  });
  const pullEnd = () => {
    if (!pull.cloth) return;
    pull.cloth.letGo();
    pull.cloth = null;
    controls.enabled = true;
  };
  renderer.domElement.addEventListener('pointerup', pullEnd);
  renderer.domElement.addEventListener('pointercancel', pullEnd);
  // (FEAT-377, WP-HEADCLOTH3: his face's skin pulled: shift-drag on his face, or a plain drag with ✋ Pull on where no garment
  // is nearer; taken in the window's capture phase, before the orbit, the clicks and the right-click's Hit it: rig/skinPull.js)
  const skinPull = (globalThis.__rigSkinPull = mountSkinPull({
    el: renderer.domElement, camera, controls, qs, target: globalThis,
    figs: () => (people() ? soldiers.map((e) => e.fig) : []),
    tool: () => pullOn,
    skinTool: () => skinPullOn,
    garmentNearer: (R, dist) => soldiers.some((e) => {
      if (!e.fig.group.visible) return false;
      const o = R.ray.origin.toArray(), d = R.ray.direction.toArray();
      const C = e.fig.cloth;
      const h = C?.items?.length ? C.grab(o, d) : null;
      if (h) C.letGo();
      const g = garmentGrab(e.fig, o, d);
      if (g) garmentLetGo(e.fig);
      return (!!h && h.t < dist) || (!!g && g.t < dist);
    }),
  }));
  renderer.domElement.addEventListener('pointerup', (ev) => {
    // (a stand-in's zone clicked: picked in its list)
    if (!standInZones || !down || Math.hypot(ev.clientX - down[0], ev.clientY - down[1]) > 6) return;
    const r = renderer.domElement.getBoundingClientRect();
    mouse.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(mouse, camera);
    const z = standInZones.pick(ray);
    if (z) pickStandInZone(z.k);
  });
  renderer.domElement.addEventListener('pointerup', (ev) => {
    // (the men's click: not while the dragon, a vehicle, the parts or a stand-in is on the stage; those pick their own)
    if (!people()) return;
    if (!down || Math.hypot(ev.clientX - down[0], ev.clientY - down[1]) > 6) return;
    const r = renderer.domElement.getBoundingClientRect();
    mouse.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(mouse, camera);
    // the animation editor open: a target ball takes the drag gizmo, a bone of his is picked
    // the transport paused on a clip: a hand or foot ball takes the drag gizmo, a bone of his is picked (the rotate gizmo on it)
    if (!animEd && TR.held && TR.e) {
      const g = TR.gizmosOn && rigOverlays.ik && TR.gizmos ? ray.intersectObjects(Object.values(TR.gizmos.balls), false)[0] : null;
      if (g) {
        boneDrag.detach();
        ikDrag.attach(g.object);
        return;
      }
      const b = TR.e.fig && boneAt(TR.e.fig, ray.ray);
      if (b) {
        if (TR.ui) TR.ui.selectBone(b);
        else trSelectBone(b);
        return;
      }
    }
    if (animEd) {
      const A = animEd;
      const g = A.gizmosOn && A.gizmos ? ray.intersectObjects(Object.values(A.gizmos.balls), false)[0] : null;
      if (g) {
        ikDrag.attach(g.object);
        return;
      }
      const b = A.e.fig && boneAt(A.e.fig, ray.ray);
      if (b) {
        animEdOv?.ui?.selectBone(b);
        return;
      }
    }
    const hits = ray.intersectObjects(soldiers.filter((e) => !e.d.dead).flatMap((e) => e.fig.zones), false);
    if (!hits.length) return;
    const { enemy, zone } = hits[0].object.userData;
    select(enemy);
    if (fireMode) {
      const dmg = 25 * zone.mult;
      enemy.damage(dmg, zone.k);
      lastHitEl.textContent = `Last hit: ${zone.label} ×${zone.mult.toFixed(1)} = ${Math.round(dmg)} damage on ${enemy.name}.`;
      toast(`${zone.label} · ${Math.round(dmg)} dmg`);
    }
  });

  /* ================= wearing a library object (FEAT-198): dragged from the Objects list onto a man, at a point ================= */
  /** It worn by him at that point: in his kit's gear (saved with his agent), drawn at once. */
  function wearObjectOn(e, id, at) {
    const k = currentKit(e);
    const worn = [...(k.gear?.worn ?? []), { object: id, at }];
    if (worn.length > MAX_WORN) return toast(`He wears ${MAX_WORN} objects already`);
    wearKit(e, { ...k, gear: normalizeGear({ ...(k.gear ?? {}), worn }) });
    onChange();
    agentUI?.touch?.();
    objPropsUI?.draw?.();
    toast(`Worn at the ${pointLabel(kitAttachPoints(), at).toLowerCase()}`);
  }
  /** A garment of another figure on him (FEAT-204: a 📦 object tagged as one): into his kit's garments, fitted to him. */
  function wearGarmentOn(e, id) {
    const k = currentKit(e);
    const had = k.gear?.garments ?? [];
    if (had.some((g) => g.object === id)) return toast('He wears it already');
    if (had.length >= MAX_GARMENTS) return toast(`He wears ${MAX_GARMENTS} garments already`);
    const E = getEntry(id);
    wearKit(e, { ...k, gear: normalizeGear({ ...(k.gear ?? {}), garments: [...had, { object: id, name: E?.name ?? id }] }) });
    onChange();
    agentUI?.touch?.();
    objPropsUI?.draw?.();
    toast(`${E?.name ?? 'The garment'}: ${E?.garment?.fit === 'rigid' ? 'worn at his head' : 'fitted to him as cloth'}`);
  }
  /** Each of his bones (and his head's frame) as { o, x, y, z } in the world: where his points are now. */
  const boneFrames = (fig) => (bone) => {
    const b = bone === 'headFrame' ? fig.headFrame : fig.bones?.[bone];
    if (!b) return null;
    b.updateWorldMatrix(true, false);
    const m = b.matrixWorld.elements;
    return { o: [m[12], m[13], m[14]], x: [m[0], m[1], m[2]], y: [m[4], m[5], m[6]], z: [m[8], m[9], m[10]] };
  };
  /** A small chooser where it was dropped: the point (the nearest to the drop, else its tag's), Wear or not. */
  function chooseWornPoint(e, id, near, xy = null) {
    root.querySelector('[data-id="wornChooser"]')?.remove();
    // (a garment of another figure: no point to choose, it is fitted to him; FEAT-204)
    if (getEntry(id)?.garment) {
      const box = document.createElement('div');
      box.dataset.id = 'wornChooser';
      box.className = 'wornChooser';
      box.style.cssText = `position:absolute;z-index:30;left:${xy?.[0] ?? 40}px;top:${xy?.[1] ?? 40}px;background:#1d232b;border:1px solid #556;padding:6px;border-radius:6px;display:flex;gap:6px;align-items:center`;
      const ok = document.createElement('button');
      ok.textContent = '👕 Wear';
      ok.dataset.id = 'wornOk';
      ok.onclick = () => (box.remove(), wearGarmentOn(e, id));
      const no = document.createElement('button');
      no.textContent = '✕';
      no.onclick = () => box.remove();
      box.append(document.createTextNode(`${getEntry(id)?.name ?? id} (a garment, fitted to him)`), ok, no);
      root.append(box);
      return box;
    }
    const T = kitAttachPoints();
    const tag = getEntry(id)?.tags?.find((t) => t.startsWith('worn:'))?.slice(5);
    const box = document.createElement('div');
    box.dataset.id = 'wornChooser';
    box.className = 'wornChooser';
    box.style.cssText = `position:absolute;z-index:30;left:${xy?.[0] ?? 40}px;top:${xy?.[1] ?? 40}px;background:#1d232b;border:1px solid #556;padding:6px;border-radius:6px;display:flex;gap:6px;align-items:center`;
    const s = document.createElement('select');
    s.dataset.id = 'wornPoint';
    for (const k of Object.keys(T)) s.add(new Option(pointLabel(T, k), k));
    s.value = near ?? (T[tag] ? tag : 'chest');
    const ok = document.createElement('button');
    ok.textContent = '🧥 Wear';
    ok.dataset.id = 'wornOk';
    ok.onclick = () => (box.remove(), wearObjectOn(e, id, s.value));
    const no = document.createElement('button');
    no.textContent = '✕';
    no.onclick = () => box.remove();
    box.append(document.createTextNode(`${getEntry(id)?.name ?? id} at`), s, ok, no);
    root.append(box);
    return box;
  }
  const OBJ_MIME = 'application/x-fire-object';
  renderer.domElement.addEventListener('dragover', (ev) => {
    if (people() && ev.dataTransfer?.types?.includes(OBJ_MIME)) ev.preventDefault();
  });
  renderer.domElement.addEventListener('drop', (ev) => {
    const id = ev.dataTransfer?.getData(OBJ_MIME);
    if (!id || !people()) return;
    ev.preventDefault();
    const r = renderer.domElement.getBoundingClientRect();
    mouse.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(mouse, camera);
    const hit = ray.intersectObjects(soldiers.filter((e) => !e.d.dead).flatMap((e) => e.fig.zones), false)[0];
    const e = hit?.object.userData.enemy ?? selected;
    if (!e) return toast('Drop it on a man');
    if (e !== selected) select(e);
    const near = hit ? nearestPoint(kitAttachPoints(), hit.point.toArray(), boneFrames(e.fig)) : null;
    const rr = root.getBoundingClientRect();
    chooseWornPoint(e, id, near, [ev.clientX - rr.left, ev.clientY - rr.top]);
  });
  globalThis.__rigWear = { chooseWornPoint: (id, near = null) => selected && chooseWornPoint(selected, id, near), wearObjectOn: (id, at) => selected && wearObjectOn(selected, id, at), wearGarmentOn: (id) => selected && wearGarmentOn(selected, id), nearest: (pos) => selected && nearestPoint(kitAttachPoints(), pos, boneFrames(selected.fig)) };

  /* ================= the dragon (rig/dragon.js, built the first time it is picked) and the vehicles ================= */
  let dragonRig = null;
  let phoenixRig = null; // (rig/phoenix.js, built the first time it is picked)
  let heliRig = null; // (rig/heli.js, built the first time it is picked)
  const vehicleRig = new VehicleRig({ scene, camera, controls, renderer, toast, $, qs });
  /** The soldiers are on the stage (not the dragon or a vehicle). */
  const people = () => !dragonRig?.active && !phoenixRig?.active && !heliRig?.active && !vehicleRig.active && !partsRig?.active && !standIn;
  /* ================= the rigged parts: vehicles' and doors' moving parts, their clips, getting in and out (rig/partsRig.js) ================= */
  function makePartsRig() {
    const r = new PartsRig({ scene, camera, controls, clock: TR.clock, toast, makeFigure: () => (A ? new OperatorFigure(A, { zones: false, loadout: 'unarmed' }) : null) });
    r.mountUI($('partsPane'), { preview: cuePreview });
    // (?rigDebug=1: on window.__rigParts, for the browser checks)
    if (qs.get('rigDebug')) globalThis.__rigParts = r;
    return r;
  }
  $('vParts')?.addEventListener('click', () => setKind('parts', { rig: vehicleRig.kind === 'rowBoat' ? 'boat' : vehicleRig.kind === 'jetFlight' || vehicleRig.kind === 'pilot' ? 'jet' : vehicleRig.kind ?? 'car' }));

  /* ================= the squad: a fire team in formation (library/models/squad.json's roles) ================= */
  const ROLE = { CMD: 'commander', MG: 'gunner', R1: 'rifleman', R2: 'rifleman', UAV: 'drone operator' };
  const squadOpts = { unit: 'Alpha', flameTrooper: false, droneOperator: false };
  /** The members as the scene's squad has them (turned to face the camera; the leader in front). */
  function formation() {
    const squadModel = fileModel('squad');
    const p = Object.fromEntries(Object.entries(squadModel.params).map(([k, s]) => [k, s.value]));
    Object.assign(p, squadOpts, { level: 0 });
    // (each with his loadout and role, library/models/squad.json: drawn as he carries it)
    return squadModel.build(p).enemies.map((m) => ({ role: m.squad, squadRole: m.squadRole, kit: m.kit, archetype: m.archetype, skills: m.skills, loadout: m.loadout === 'torch' || m.loadout === 'unarmed' || m.loadout === 'mg' || m.loadout === 'shotgun' || m.loadout === 'pistol' ? m.loadout : 'rifle', position: [-m.p[0], 0, -m.p[2]] }));
  }
  /** Soldier: one man at the middle. Squad: the team in formation, playing together. */
  function arrange(kind) {
    if (!A) return;
    const team = kind === 'squad' ? formation() : [{ role: null, loadout: soldiers[0]?.loadout ?? 'rifle', position: [0, 0, 0] }];
    while (soldiers.length > team.length) soldiers.pop().dispose();
    team.forEach((m, i) => {
      const name = m.role ? `${squadOpts.unit} ${m.role} · ${ROLE[m.role]}` : 'Soldier 1';
      let e = soldiers[i];
      if (!e) e = spawn({ position: m.position, facing: 0.3, loadout: m.loadout });
      else if (e.home.some((v, j) => v !== m.position[j]) || (kind === 'squad' && e.loadout !== m.loadout)) {
        e.home = m.position.slice();
        e.d.yaw = 0.3;
        e.reset(kind === 'squad' ? m.loadout : e.loadout);
      }
      e.name = name;
      if (m.kit) {
        e.role = m.squadRole;
        e.kit = m.kit;
        e.fig.setLoadout(m.kit);
        // what the squad model deploys him as, and his tree (ai/archetypes.js, ai/skills.js)
        e.archetype = m.archetype ?? 'soldier';
        e.skills = m.skills ?? null;
        e.fig.skills = e.skills ?? undefined;
        e.fig.setOutfit(outfitFor(ARCHETYPES[e.archetype].outfit, m.looks));
        e.looks = m.looks ?? null;
        e.body = e.d.body = m.body ?? null;
        e.fig.personBodyOf = null;
        e.fig.setBody(e.body);
        looksOn(e);
      }
    });
    const ms = $('memberSel');
    ms.replaceChildren(...soldiers.map((e, i) => Object.assign(document.createElement('option'), { value: String(i), textContent: e.name })));
    // the team plays together; one man alone
    if (allMode !== (kind === 'squad')) tgAll.click();
    select(soldiers.includes(selected) ? selected : soldiers[0]);
  }
  $('memberSel').onchange = () => select(soldiers[+$('memberSel').value]);
  tg('tgFlameTr', (v) => ((squadOpts.flameTrooper = v), arrange('squad')));
  tg('tgUav', (v) => ((squadOpts.droneOperator = v), arrange('squad')));

  /* ================= the stage's light (WP-FACELIGHT, FEAT-358) ================= */
  // (the game's sky by default; Studio: render/stage.js setLighting, src/files/rules/studioLights.json; ?light=studio for one visit)
  {
    const lightSel = $('lightSel');
    if (lightSel) {
      lightSel.value = editorStage().setLighting(qs.get('light') ?? editorStage().lighting ?? 'sky');
      lightSel.onchange = () => (lightSel.value = editorStage().setLighting(lightSel.value));
    }
  }

  /* ================= the Object drop-down ================= */
  let kind = 'human';
  const objSel = $('objSel');
  // (WP-F: one list, each rig once: the Rig's own kinds at the top; every dog breed, animal species and stand-in vehicle
  // (what a squad's member can be: on a stand-in, rig/standIn.js); and every other rig of the rig files in the group of
  // what it is: places, vehicles, weapons, doors … (rig/rigItems.js rigObjectList))
  for (const g of rigObjectList({ kinds: RIG_OBJECTS, creatures: rigCreatures() })) {
    const opts = g.items.map((it) => Object.assign(document.createElement('option'), { value: it.value, textContent: it.label }));
    if (!g.group) {
      objSel.append(...opts);
      continue;
    }
    const og = document.createElement('optgroup');
    og.label = g.group;
    og.append(...opts);
    objSel.appendChild(og);
  }
  // the rigged objects of the 📦 Objects library (a camel made from a photo): on a stand-in (rig/standIn.js), listed as they come in
  const rigGroup = document.createElement('optgroup');
  rigGroup.label = 'Rigged objects (📦 Objects)';
  function listRigged() {
    const was = objSel.value;
    // (one a rig file rigs is listed as that rig, above: not twice)
    rigGroup.replaceChildren(...libraryEntries().filter((E) => rigTargetForEntry(E) && !objectHasRigItem(E.id)).sort((a, b) => a.name.localeCompare(b.name)).map((E) => Object.assign(document.createElement('option'), { value: `obj:${E.id}`, textContent: `${E.name} (${rigListLabel(E)})` })));
    if (rigGroup.children.length && !rigGroup.parentNode) objSel.appendChild(rigGroup);
    else if (!rigGroup.children.length) rigGroup.remove();
    objSel.value = was;
  }
  listRigged();
  const offRigged = onRegistered(listRigged);
  objSel.onchange = () => {
    wbPin = null;
    // (WP-F: every pick the one way, rig/rigItems.js rigPickTarget: a kind of the Rig's own, a stand-in, a rig of a rig file)
    const T = rigPickTarget(objSel.value, { getEntry, forEntry: rigTargetForEntry, forCreature: rigTargetForCreature });
    if (!T) return setKind('human');
    return T.standIn || T.bench ? selectWhat(T) : setKind(T.kind, T);
  };
  const STATS = {
    dragon: 'The simulation’s dragon · ai/dragon.js',
    phoenix: 'The simulation’s phoenix · ai/phoenix.js · render/phoenix.js',
    car: 'library/models/car.json, drawn · 4 wheels, 2 doors',
    jet: 'render/jetMesh.js · gear, flaps, afterburner, damage and crash',
    pilot: 'render/pilotFigure.js · sim/ejection.js · seat, canopy, PLF',
    jetFlight: 'ai/flight.js · formations, the leader’s orders, hit parts per jet',
    boat: 'Motorboat on a sea · outboard, cabin',
    parts: 'rig/rigParts.js · rig/partsRig.js · doors, hatches, ramps, steps on their pivots · getting in and out · soundtrack',
    rowBoat: 'vehicles/boat/rowBoat.js · sim/buoyancy.js · Archimedes: draft, heave, roll, swamping',
    helicopter: 'ai/helicopter.js · render/heliMesh.js · crew, door guns, fast-rope, hit parts, crashes',
  };
  /** What is on the stage: swaps the object and the panels (the last vehicle is freed). */
  function setKind(k, what = {}) {
    kind = rigKind({ kind: k });
    objSel.value = kind;
    const man = kind === 'human' || kind === 'squad';
    // off first (each puts the camera back), then on
    if (kind !== 'dragon') dragonRig?.setActive(false);
    if (kind !== 'phoenix') phoenixRig?.setActive(false);
    if (kind !== 'helicopter') heliRig?.setActive(false);
    if (kind !== 'parts') partsRig?.setActive(false);
    const vehicle = VEHICLE_STAGE.includes(kind);
    if (!vehicle) vehicleRig.setKind(null);
    if (kind === 'dragon') {
      dragonRig ??= new DragonRig({ scene, camera, controls, renderer, toast, $, qs, root });
      dragonRig.setActive(true);
      const kb = $('dKeys');
      if (kb && !kb.dataset.wired) (kb.dataset.wired = '1'), kb.addEventListener('click', openDragonKeys);
    } else if (dragonRig?.keys) keysEd?.close();
    if (kind === 'phoenix') {
      phoenixRig ??= new PhoenixRig({ scene, camera, controls, renderer, toast, $, qs });
      phoenixRig.setActive(true);
      const kb = $('pKeys');
      if (kb && !kb.dataset.wired) (kb.dataset.wired = '1'), kb.addEventListener('click', openPhoenixKeys);
    } else if (phoenixRig?.keys) keysEd?.close();
    if (kind === 'helicopter') {
      heliRig ??= new HeliRig({ scene, camera, controls, renderer, toast, $, qs });
      heliRig.setActive(true);
    }
    if (vehicle) vehicleRig.setKind(kind, what.params ?? null);
    if (kind === 'parts') {
      partsRig ??= makePartsRig();
      partsRig.setActive(true, what.rig ?? partsRig.kind ?? 'car');
    }
    const pane = man ? null : kind === 'dragon' || kind === 'phoenix' ? kind : kind === 'helicopter' ? 'heli' : kind === 'parts' ? 'parts' : 'vehicle';
    if (ED) for (const b of tabsEl.querySelectorAll('button')) b.hidden = man ? /^(dragon|phoenix|heli|vehicle|parts)$/.test(b.dataset.tab) : b.dataset.tab !== pane;
    else tabsEl.hidden = !man;
    // (FEAT-170: one Rig UI: a kind's own pane's controls live in the workbench's sections; its tab opens it)
    ownPanesBack();
    if (!man) {
      const P = globalThis.__rigWorkbenchPanel;
      if (P && !P.open) P.show(P.section ?? 'animations');
      else P?.render();
    }
    $('selBox').hidden = !man;
    $('squadBox').hidden = kind !== 'squad';
    statsEl.textContent = man ? humanStats() : STATS[kind];
    if (kind === 'squad' || (man && !what.standIn && !standsIn(agentUI?.agent?.()))) needHumans();
    if (man) {
      const WB = globalThis.__rigWorkbenchPanel;
      const t = WB?.docked ? agentPaneOf(WB.section) : tabsEl.querySelector('button.on')?.dataset.tab;
      wbDriving = !!WB?.docked;
      openTab(['anim', 'hit', 'gear', 'skills', 'agent', 'looks', 'body'].includes(t) ? t : 'anim');
      wbDriving = false;
      showSections();
      if (kind === 'squad') {
        if (what.unit) squadOpts.unit = what.unit;
        for (const [o, id] of [['flameTrooper', 'tgFlameTr'], ['droneOperator', 'tgUav']])
          if (what[o] != null && !!what[o] !== squadOpts[o]) {
            squadOpts[o] = !!what[o];
            $(id).setAttribute('aria-pressed', String(squadOpts[o]));
          }
      }
      arrange(kind);
    } else openTab(pane);
    // (a dog's, an animal's or a vehicle's agent: its own figure in the human's place; another object: none)
    syncStandIn(man ? agentUI?.agent() : null);
    syncCompanion(man ? agentUI?.agent() : null);
    opts.onKind?.(kind);
    edRefresh();
  }
  const humanStats = () => (A ? `Skinned sculpt · ${Math.round(A.tris / 1000)}k tris · 21 bones · ${Object.keys(LABELS).length} clips` : 'Skinned sculpt · 21 bones');

  /* ================= the Rig workbench on the stage: one way for every kind (FEAT-170, 172…174, 179) ================= */
  // (rig/rigWorkbenchPanel.js sets it; rig/rigBench.js draws and plays it on what is on the stage; the zones are
  // the simulation's: sim/zoneTables.js puts them into its tables, saved with the item's rig definition)
  // eslint-disable-next-line no-var
  var bench = null, benchKey = null;
  // (FEAT-316: the objects on the bench, rig/benchPropsStage.js; made when the workbench first names them)
  // eslint-disable-next-line no-var
  var propsStage = null;
  // (WP-BENCHOBJ: the stage's side of the objects' gizmo, his clips and their hands: rig/benchPropsWire.js)
  // eslint-disable-next-line no-var
  // (WP-RIGFIX5: the force test's object and the bench's objects picked, moved, taken off, and in the men's way: rig/stageObjects.js)
  // eslint-disable-next-line no-var
  var stageObj = null;
  // eslint-disable-next-line no-var
  var propsWire = benchPropsWiring({ scene, camera, renderer, controls, stage: () => propsStage, panel: () => globalThis.__rigWorkbenchPanel, figure: () => (selected?.fig && (kind === 'human' || kind === 'squad') && !standInFor ? selected : null), ownClips: () => customLibrary().clips ?? {} });
  stageObj = stageObjects({ scene, camera, renderer, controls, bench: () => bench, props: () => propsStage, propsWire: () => propsWire, panel: () => globalThis.__rigWorkbenchPanel });
  globalThis.__rigStageObjects = stageObj;
  // (FEAT-456 WP-SKILLDOOR: the object a clip keeps, the curtain, the door in its wall, the car, drawn with it and moving
  // with it while the picked person plays it: rig/clipObjectPreview.js)
  // eslint-disable-next-line no-var
  // (the car clips on the scene's own vehicle: the car, suv or van last on the parts pane or the vehicles' stage, else the
  // person's squad's; WP-DOORS2)
  // (the object tracks edited in the clip editor and kept in this browser, over the rules': rig/clipObjectEdits.js)
  loadClipObjectEdits();
  var clipObj = clipObjectPreview(scene, {
    vehicle: () => {
      const V = ['car', 'suv', 'van'];
      if (V.includes(partsRig?.kind)) return partsRig.kind;
      if (V.includes(vehicleRig?.kind)) return vehicleRig.kind;
      const sv = selected?.d?.vehicle ?? selected?.vehicle;
      return sv === 'jeep' ? 'car' : V.includes(sv) ? sv : null;
    },
  });
  globalThis.__rigClipObject = clipObj;
  // (a flyer's mass is not here: its rig file's, WP-B; benchTarget's T.mass reads it)
  const KIND_MASS = { human: 80, dog: 30, animal: 300, car: 1200, jet: 12000, boat: 650, rowBoat: 180, tank: 62000, suv: 2000, van: 2500 };
  const WEAPON_OF = { fist: 'arrow', knife: 'arrow', bullet: 'bullet', shell: 'rocket', fire: 'bullet', water: 'arrow' };
  /** The human's detail tables edited in Skeleton & IK (FEAT-202): every figure on the stage plays them (his rig file's, laid over). */
  function useDetail(def) {
    const base = humanDetailRig();
    const R = base ? { ...base, ...Object.fromEntries(Object.entries(def ?? {}).filter(([, v]) => v)) } : null;
    for (const s of soldiers) if (s.fig) s.fig.detailRig = R;
  }
  /** The rig item on the stage: its zones' and its rig definition's id. */
  // (?wbItem=<item>: the workbench kept on that item until another kind is picked)
  var wbPin = qs.get('wb') ? qs.get('wbItem') : null;
  // (the URL's pin is kept when another thing is selected by the editor; a rig item's is let go: WP-F)
  var wbUrlPin = wbPin;
  function benchItem() {
    if (wbPin) return wbPin;
    const man = kind === 'human' || kind === 'squad';
    if (man && standInFor && standInAgent) {
      const S = standInAgent;
      if (S.entry) return S.entry;
      return S.kind === 'vehicle' ? S.vehicle?.type ?? 'vehicle' : S.kind === 'dog' ? 'dog' : S.kind === 'animal' ? 'animal' : S.kind ?? 'animal';
    }
    if (man) return 'human';
    if (kind === 'parts') return partsRig?.kind ?? 'parts';
    return tableOf(kind);
  }
  const worldOf = (o) => (o ? new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3()) : null);
  /** What the workbench works on, for the kind on the stage. */
  function benchTarget() {
    const item = benchItem();
    const man = kind === 'human' || kind === 'squad';
    const T = {
      item, kind, isExtra: (id) => !defaultZones(item).some((z) => z.id === id),
      // (one source of mass, WP-B: a flyer's is its rig file's flight mass at its size, the dragon's 3000 kg × k³, the
      // helicopter's its own load's; the hits, the weight and the wind all read this)
      get mass() {
        return this.flyer?.spec?.()?.mass ?? KIND_MASS[item] ?? getEntry(item)?.kg ?? 300;
      },
    };
    if (man && standInFor) {
      const S = () => standIn;
      return Object.assign(T, {
        // (FEAT-203: its species' own rig file's ragdoll, a horse's, a deer's, an elephant's … (WP-RAGDOLL5), a tiger's, a
        // lion's, a rabbit's, a squirrel's (WP-RAGDOLL6); a dog's its
        // breeds' rig's, a cat's the parted animals' (animals.rig.json dog, parted); else its kind's)
        ragdoll: () => {
          const A = standInAgent;
          for (const n of [A?.animal?.species, A?.kind === 'dog' ? 'dogBreeds' : null, A?.animal?.species === 'cat' ? 'partedAnimals' : null, A?.kind]) {
            const r = n ? rigFileOfItem(n)?.rig?.ragdoll : null;
            if (r) return r;
          }
          return null;
        },
        root: () => S()?.root, flesh: standInAgent?.kind !== 'vehicle' && standInAgent?.kind !== 'rigged', frameScale: item === 'dog' || item === 'animal' ? (S()?.tall ?? 1) * 0.8 : 1, sways: 0.6,
        // (FEAT-364 WP-WASH4: a bird of the library flying on the spot blows the stage's ground by its species, its wash
        // only: rig/birdFlyer.js, rig/rigWash.js)
        washFlyer: birdFlyer({
          species: () => standInAgent?.animal?.species,
          size: () => standInAgent?.animal?.size ?? 1,
          act: () => birdAirAct(standInAgent, S()?.clip, !!S()?.playing),
          time: () => S()?.t ?? 0,
          pos: () => {
            const r = S()?.root;
            return r ? [r.position.x, r.position.y + (S()?.tall ?? 0.2), r.position.z] : null;
          },
          heading: () => {
            const y = S()?.root?.rotation.y ?? 0;
            return [Math.cos(y), 0, -Math.sin(y)];
          },
        }),
        ownZones: (on) => setStandInZones(on),
        zoneAt: (k) => {
          const m = standInZones?.group.children.find((c) => c.userData.zone?.k === k && c.visible);
          return m ? m.getWorldPosition(new THREE.Vector3()) : null;
        },
        // (FEAT-273: what it played before the first hit kept: a reset plays that again, not the hit or the fall)
        hit: () => {
          const s = S();
          if (s) s.beforeHit ??= { clip: s.clip, playing: s.playing };
          s?.play?.('hit');
          return `${standInName ?? 'It'} is hit.`;
        },
        kill: () => {
          const s = S();
          if (s) s.beforeHit ??= { clip: s.clip, playing: s.playing };
          s?.play?.('die');
        },
        reset: () => {
          const s = S();
          if (!s) return;
          const b = s.beforeHit;
          s.beforeHit = null;
          if (!b) return;
          s.play?.(b.clip ?? 'stand');
          if (!b.playing) s.pause?.();
          s.t = 0;
        },
      });
    }
    if (man) {
      return Object.assign(T, {
        root: () => selected?.fig.group, frame: () => selected?.fig.group, flesh: true, sways: 0.05,
        // (FEAT-203: 🫠 Go limp: his ragdoll from the pose his bones are in, his bones from it, blended in)
        limpPose: () => {
          const f = selected?.fig;
          f?.group.updateMatrixWorld(true);
          return (name) => {
            const b = f.bones[name];
            const q = b.getWorldQuaternion(new THREE.Quaternion());
            return { position: b.getWorldPosition(new THREE.Vector3()).toArray(), quaternion: [q.x, q.y, q.z, q.w] };
          };
        },
        limpApply: (B, w = 1) => B && selected?.fig && applyBones(selected.fig, B, w),
        // (FEAT-202: View › Forces and View › LOD on the figure: operator/figureDetail.js)
        fig: () => selected?.fig ?? null,
        forcesNow: () => (selected?.fig ? forcesNow(selected.fig) : null),
        lodInfo: () => (selected?.fig ? figureLodInfo(selected.fig) : null),
        ownZones: (on) => ((zonesByHand = on), showHitZones()),
        zoneAt: (k) => {
          const m = selected?.fig.zones.find((q) => q.userData.zone?.k === k);
          return m ? m.getWorldPosition(new THREE.Vector3()) : null;
        },
        hit: (k, force, r, o) => {
          const e = selected;
          if (!e) return null;
          e.damage(r.damage, k);
          // (FEAT-273: it marks him where it struck: the wound, the blood, the hole in his clothes, sim/hitMarks.js)
          markRigHit(e, force, r, o);
          return `${e.name}: ${e.hp} hp${e.d.dead ? ', down' : ''}.`;
        },
        kill: () => selected && selected.damage(selected.hp),
        reset: () => selected?.reset(),
      });
    }
    if (kind === 'dragon' && dragonRig) {
      const st = dragonRig.stage;
      return Object.assign(T, {
        // (FEAT-179: in the bench's physics and environment by its own simulation: rig/flyerEnv.js)
        root: () => dragonRig.group, flyer: dragonFlyer(st), flesh: true, frameScale: 4 * (st.dragon?.k ?? 1),
        // (FEAT-203: its ragdoll from the pose it is in: its spine, its head, its wings' fold, at its size)
        ragdollK: () => st.dragon?.k ?? 1,
        frame: () => dragonRig.group,
        groundY: () => dragonRig.group.getWorldPosition(new THREE.Vector3()).y,
        limpPose: (spec) => {
          const d = st.dragon, g = dragonRig.group;
          g.updateMatrixWorld(true);
          const q = g.getWorldQuaternion(new THREE.Quaternion());
          const P = (v) => g.localToWorld(new THREE.Vector3(...v)).toArray();
          const D = (v) => new THREE.Vector3(...v).applyQuaternion(q).toArray();
          return ragdollPose(spec, { chains: { spine: { points: d.spine.map(P), rolls: d.rolls } }, bones: { head: frameAt(P(d.head.p), D(d.head.dir), D(d.head.up)) }, fold: d.fold });
        },
        ownZones: (on) => (dragonRig.showZones = on),
        zoneAt: (k) => {
          const Z = dragonZones(st.dragon, st.world).find((z) => z.k === k);
          const p = Z?.pts[Math.floor(Z.pts.length / 2)]?.p;
          return p ? dragonRig.group.localToWorld(new THREE.Vector3(...p)) : null;
        },
        skeleton: () => {
          const d = st.dragon;
          const P = (d?.spine ?? []).map((p) => dragonRig.group.localToWorld(new THREE.Vector3(...p)).toArray());
          const segs = P.slice(1).map((p, i) => [P[i], p]);
          if (d?.head?.p && P[0]) segs.unshift([dragonRig.group.localToWorld(new THREE.Vector3(...d.head.p)).toArray(), P[0]]);
          return segs;
        },
        hit: (k, force) => {
          const dmg = st.hitZone(k, WEAPON_OF[force] ?? 'bullet');
          return `The dragon: ${Math.round(dmg ?? 0)} damage, ${Math.round(st.dragon.health)} health.`;
        },
        kill: () => {
          for (let i = 0; i < 30 && st.dragon.health > 0; i++) st.hitZone('head', 'rocket');
        },
        // (FEAT-273: whole again, and its blood washed off the ground)
        reset: () => (st.revive(), st.clean?.()),
      });
    }
    if (kind === 'phoenix' && phoenixRig) {
      const st = phoenixRig.stage;
      return Object.assign(T, {
        root: () => phoenixRig.group, flyer: phoenixFlyer(st), flesh: true, bodyZone: 'body',
        ownZones: (on) => (phoenixRig.showZones = on),
        zoneAt: (k) => {
          const Z = phoenixZones(st.bird).find((z) => z.k === k);
          return Z ? phoenixRig.group.localToWorld(new THREE.Vector3(...Z.a.map((v, i) => (v + Z.b[i]) / 2))) : null;
        },
        hit: (k) => {
          const dmg = st.hitZone(k, 'bullet');
          return `The phoenix: ${Math.round(dmg ?? 0)} damage.`;
        },
        kill: () => {
          for (let i = 0; i < 30; i++) st.hitZone('body', 'bullet');
        },
        reset: () => st.revive(),
      });
    }
    if (kind === 'helicopter' && heliRig) {
      const st = heliRig.stage;
      return Object.assign(T, {
        root: () => heliRig.group, flyer: heliFlyer(st), bodyZone: 'cabin', frameScale: 5,
        ownZones: (on) => (heliRig.showZones = on),
        hit: (k, force) => {
          st.hitZone(k, WEAPON_OF[force] === 'arrow' ? 'bullet' : WEAPON_OF[force] ?? 'bullet');
          return `The helicopter: ${k} hit.`;
        },
        reset: () => st.play?.(st.act ?? 'hover'),
      });
    }
    if (kind === 'parts' && partsRig) {
      return Object.assign(T, { root: () => partsRig.m?.group ?? partsRig.holder, hit: (k) => `${partsRig.kind}: ${k} hit.` });
    }
    // a car, a jet, a boat (rig/vehicles.js: its parts' damage, a fire, a flat tyre, a wing gone, sinking)
    return Object.assign(T, {
      root: () => vehicleRig.v?.group, floats: kind === 'boat' || kind === 'rowBoat',
      // (its own hull's state, sim/buoyancy.js: how it rides, its draft, the water aboard)
      floatState: () => {
        const b = (kind === 'boat' ? vehicleRig.mb : vehicleRig.rb)?.body;
        return b && { y: vehicleRig.v?.group.position.y ?? 0, roll: b.roll, pitch: b.pitch, sunk: !!b.sunk, draft: b.eq?.draft ?? null, water: b.water ?? 0 };
      },
      ownZones: (on) => (vehicleRig.showZones = on),
      zoneAt: (k) => worldOf(vehicleRig.zones?.find((z) => z.k === k)?.group),
      hit: (k, force) => {
        const r = vehicleRig.hit(k, FORCES[force]?.damage ?? 25);
        return r ? `${r.zone.label}: ${Math.round((vehicleRig.dmg[k] ?? 0) * 100)}% damaged${r.destroyed ? `, destroyed (${r.zone.effect})` : ''}.` : null;
      },
      kill: () => {
        for (const z of vehicleRig.zones ?? []) vehicleRig.hit(z.k, 1e6);
      },
      reset: () => vehicleRig.reset(),
      setEnv: (env) => (vehicleRig.env = env),
    });
  }
  /**
   * FEAT-170: a kind's own controls (the dragon's, the phoenix's, the helicopter's, a vehicle's, the
   * parts') in the workbench's sections, kept as they were: its acts' speed, flight and crew settings
   * under Animations; its table's sliders under Hit zones; its weapon, damage on click, revive or
   * repair and its last hit under Hit it. Put back in its pane when another kind comes.
   */
  const OWN_PANE = { dragon: 'dragon', phoenix: 'phoenix', helicopter: 'heli', parts: 'parts' };
  const OWN_SECTION = (el) => {
    const ids = [el.dataset?.id ?? '', ...[...el.querySelectorAll?.('[data-id]') ?? []].map((q) => q.dataset.id)].join(' ');
    if (/(Zones|ZoneSel|ZoneInfo|z[RLMS]o?)\b/.test(ids) && !/Fire/.test(ids)) return 'hitZones';
    if (/Fire|Weapon|Revive|Repair|Clean|LastHit|Hp\b|Crew|Log\b/.test(ids) || (el.tagName === 'PRE' && el.dataset.id === 'vParts')) return 'hit';
    return 'animations';
  };
  function ownPaneEl() {
    const man = kind === 'human' || kind === 'squad';
    if (man) return null;
    return root.querySelector(`section[data-pane="${OWN_PANE[kind] ?? 'vehicle'}"]`);
  }
  function ownPaneFor(sec, { keep = false } = {}) {
    // (the controls moved out for another section back in their pane first: none left out of the page; the left
    // pane's (keep, FEAT-381) leave the right pane's where they are)
    if (!keep) ownPanesBack();
    const man = kind === 'human' || kind === 'squad';
    // (a person's: his Clips under Animations, his hit zones under Hit zones, his own sections theirs: FEAT-170)
    const id = man ? (sec === 'animations' ? 'anim' : sec === 'hitZones' ? 'hit' : OWN_SECTION_IDS.includes(sec) ? sec : null) : null;
    const P = man ? id && root.querySelector(`section[data-pane="${id}"]`) : ownPaneEl();
    if (!P) return null;
    P.__kids = [...new Set([...(keep ? P.__kids ?? [] : []), ...P.children])];
    const box = document.createElement('div');
    box.className = 'wbOwnBox';
    box.style.cssText = 'display:grid;gap:6px;width:100%';
    for (const c of P.__kids) if (man || OWN_SECTION(c) === sec) box.append(c);
    return box.children.length ? box : null;
  }
  /** What its animations are made on: a person's skeleton, a dog's or an animal's, the dragon's, a vehicle's joints (FEAT-171). */
  function animKind() {
    const man = kind === 'human' || kind === 'squad';
    // (by its agent's kind, built or not: a dog, an animal or an object rigged as one keyed by its bones)
    if (man && standInFor) return { dog: 'dog', animal: 'animal', rigged: 'animal' }[standInAgent?.kind] ?? standInAgent?.kind ?? 'creature';
    return man ? 'human' : kind;
  }
  /** Animations › Keys & IK (FEAT-171): the timeline of its bones (rig/beastClipPanel.js), or a person's clip editor. */
  function keysFor() {
    const k = animKind();
    const why = keysWhyNot(k);
    if (why) return { why };
    if (k === 'human' || k === 'squad') {
      const mine = Object.values(customLibrary().clips ?? {}).slice(0, 16);
      return {
        why: null,
        label: '✎ The clip shown…',
        title: 'His clip shown, keyed at the frame shown (the sub navigation\'s ✏️ Clip pane: a built-in one edited as a copy over it); his own clips open in the clip editor with their timeline',
        note: mine.length ? 'his own clips:' : 'his own clips: + New animation (🎬 Clips…) or recorded above',
        clips: mine.map((c) => ({ id: c.id, label: c.label ?? c.name ?? c.id })),
        open: (id) => {
          if (id && customLibrary().clips[id]) return openClipEdit(id) ? '' : 'Select a figure first.';
          // (WP-RIGLAYOUT: the clip editor is the sub navigation's ✏️ Clip pane)
          globalThis.__rigWorkbenchPanel?.openPane?.('clip');
          return 'His keys: the ✏️ Clip pane (the clip shown, at the frame shown).';
        },
      };
    }
    const R = kind === 'dragon' ? dragonRig : kind === 'phoenix' ? phoenixRig : null;
    const S = R ? R.keysStandIn?.() : standIn?.keys ? standIn : null;
    if (!R && standIn && !standIn.keys) return { why: 'It has no bones to key (its figure is drawn by a renderer of its own).' };
    // (its figure still being built: the button there all the same, its saved clips listed once it is)
    const saved = S ? Object.values(keyedClipsFor(S.figKey ?? '') ?? {}) : [];
    return {
      why: null,
      label: '✎ On the timeline…',
      note: !S ? '(its figure is being built)' : saved.length ? 'saved:' : 'none saved yet: bake one of its moves, or start from it standing',
      clips: saved.map((c) => ({ id: c.id, label: c.label ?? c.id })),
      open: (id) => {
        if (kind === 'dragon') openDragonKeys();
        else if (kind === 'phoenix') openPhoenixKeys();
        else openKeys();
        if (id) keysEd?.api?.open?.(id);
        return keysEd ? '' : 'Its figure is still being built.';
      },
    };
  }
  /** Animations › Record from motion capture (FEAT-171): a video of a person → his clip (createFromVideo), in its animations. */
  function recordMocap(spec = {}) {
    let made = null;
    const name = String(spec.name || (spec.file?.name ?? 'Motion capture').replace(/\.[^.]+$/, '')).trim() || 'Motion capture';
    if (spec.bvh) return createFromBvh({ name, label: name, group: 'Moving', bvh: { file: spec.file, travel: !!spec.travel, localOnly: !!spec.localOnly } }, { onMade: (id, length) => (made = { id, length }) }).then((msg) => ({ ...(made ?? {}), msg }));
    return createFromVideo({ name, label: name, group: 'Moving', video: { file: spec.file, model: spec.model ?? 'full', mirror: !!spec.mirror, onProgress: spec.onProgress } }, { onMade: (id, length) => (made = { id, length }) }).then((msg) => ({ ...(made ?? {}), msg }));
  }
  /**
   * FEAT-178 (a): the view out as far as the item is big and goes (the orbit's limit, the far plane and the fog by its
   * size, how far it went and how far the camera is), and View › Follow for every kind (the dragon, the phoenix and
   * the helicopter by their own Follow). A flyer the environment blows, pushes or tows off is followed too, Follow on
   * or not (no stage edge holds it back: rig/flyerEnv.js chaseFlyer), till it is all but still again.
   */
  const VF = { follow: false, chase: false, snap: false, key: null, home: null, travel: 0, t: 0, c: new THREE.Vector3(), s: new THREE.Vector3(), off: new THREE.Vector3(), box: new THREE.Box3() };
  const OWN_FOLLOW = { dragon: 'tgDFollow', phoenix: 'tgPFollow', helicopter: 'tgHFollow' };
  function setFollow(on) {
    VF.follow = !!on;
    VF.snap = true;
    const b = OWN_FOLLOW[kind] && $(OWN_FOLLOW[kind]);
    if (b && (b.getAttribute('aria-pressed') === 'true') !== VF.follow) b.click();
  }
  globalThis.__rigViewFit = () => ({ follow: VF.follow, chase: VF.chase, travel: VF.travel, max: controls.maxDistance, far: camera.far, fog: scene.fog ? [scene.fog.near, scene.fog.far] : null });
  // (?rigDebug=1: the stage's camera and orbit controls, for the browser checks: a close-up on what the camera would hold off)
  if (qs.get('rigDebug')) globalThis.__rigCam = { camera, controls };
  function viewFit(dt) {
    const root = bench?.T?.root?.();
    if (!root) return;
    if (VF.key !== benchKey) {
      Object.assign(VF, { key: benchKey, home: null, travel: 0, t: 0 });
      if (VF.follow) setFollow(true);
    }
    const own = !!OWN_FOLLOW[kind];
    // (a flyer blown off: the camera with it, unless a Follow already has it)
    const fly = bench?.T?.flyer ? bench.body?.fly : null;
    const ownOn = own && !!{ dragon: dragonRig, phoenix: phoenixRig, helicopter: heliRig }[kind]?.follow;
    const chase = (VF.chase = !!fly && !ownOn && !VF.follow && chaseFlyer(VF.chase, fly.out, fly.v));
    // (reset or revived, a flyer that was blown away is home again: the camera goes back with it, WP-B)
    if (bench?.flyHome && (ownOn || VF.follow)) bench.flyHome = false;
    const homing = !!bench?.flyHome;
    VF.t -= dt;
    if (VF.t > 0 && !(VF.follow && !own) && !chase && !homing) return;
    VF.t = 0.25;
    const b = VF.box.setFromObject(root);
    if (b.isEmpty()) return;
    const c = b.getCenter(VF.c), r = Math.max(0.5, b.getSize(VF.s).length() / 2);
    // (where it really is: the dragon's chest, the helicopter's body; their meshes' boxes are the rest pose's)
    const d = kind === 'dragon' ? dragonRig?.stage?.dragon : null;
    if (d?.chest) c.set(d.chest[0], d.chest[1], d.chest[2]).add(dragonRig.group.position);
    const h = kind === 'helicopter' ? heliRig?.stage?.h : null;
    if (h?.p) c.set(h.p[0], h.p[1], h.p[2]);
    const ph = kind === 'phoenix' ? phoenixRig?.stage?.bird : null;
    if (ph?.pos) c.set(ph.pos[0], ph.pos[1], ph.pos[2]).add(phoenixRig.group.position);
    VF.home ??= c.clone();
    VF.travel = Math.max(VF.travel, c.distanceTo(VF.home));
    const need = Math.max(300, r * 40, VF.travel * 2 + r * 20);
    if (controls.maxDistance < need) controls.maxDistance = need;
    if ((VF.follow && !own) || chase || homing) {
      VF.off.copy(camera.position).sub(controls.target);
      controls.target.lerp(c, VF.snap ? 1 : Math.min(1, dt * 4));
      VF.snap = false;
      camera.position.copy(controls.target).add(VF.off);
      if (homing && controls.target.distanceTo(c) < r + 1) bench.flyHome = false;
    }
    // (never clipped or fogged away: the far plane and the fog beyond it, as far as the camera is from it)
    const dc = camera.position.distanceTo(c);
    const far = Math.max(250, (dc + r) * 3);
    if (Math.abs(camera.far - far) > far * 0.1) (camera.far = far), camera.updateProjectionMatrix();
    if (scene.fog?.isFog) (scene.fog.near = Math.max(22, dc * 0.8)), (scene.fog.far = Math.max(80, dc * 1.6 + r * 4));
  }
  /**
   * FEAT-174, FEAT-315: the workbench's Test physics open, the item is the target: the hit zone under the cursor lit; a
   * click on it uses the tool chosen there (a hit, a push, a splat, go limp, a force clip) at that zone; a drag from it
   * aims (an arrow from where it comes to the point: along the drag in the view plane) and sets how hard (its length:
   * rigLayout.json testPhysics). The camera does not orbit while aiming; a drag off the item orbits as before.
   */
  {
    let wbDown = null, wbAim = null, held = false;
    const testOn = () => {
      const P = globalThis.__rigWorkbenchPanel;
      return P?.open && P.section === 'hit' && bench?.T ? P : null;
    };
    const basis = () => {
      camera.updateMatrixWorld();
      const e = camera.matrixWorld.elements;
      return { right: [e[0], e[1], e[2]], up: [e[4], e[5], e[6]], forward: [-e[8], -e[9], -e[10]] };
    };
    renderer.domElement.addEventListener('pointerdown', (ev) => {
      wbDown = [ev.clientX, ev.clientY];
      wbAim = null;
      const P = testOn();
      if (!P || ev.button !== 0) return;
      const z = benchPick(ev.clientX, ev.clientY);
      if (z) {
        wbAim = { z, at: bench.zoneWorld(z) };
        held = controls.enabled;
        controls.enabled = false;
      }
    });
    renderer.domElement.addEventListener('pointermove', (ev) => {
      const P = testOn();
      if (!P) return bench?.setHover?.(null);
      if (wbAim && wbDown) {
        const g = gesture(wbDown, [ev.clientX, ev.clientY]);
        bench.aim(wbAim.at, dragDirection(g.drag ? g.screen : [0, 0], basis()), g.strength);
        bench.setHover(wbAim.z);
      } else if (!wbDown || ev.buttons === 0) bench.setHover(benchPick(ev.clientX, ev.clientY));
    });
    // (FEAT-381: a right-click on a hit zone of the figure: Hit it, Push, Splat, Go limp at it: rig/rigWorkbenchPanel.js zoneMenu)
    let rDown = null;
    renderer.domElement.addEventListener('pointerdown', (ev) => ev.button === 2 && (rDown = [ev.clientX, ev.clientY]));
    renderer.domElement.addEventListener('contextmenu', (ev) => {
      const P = globalThis.__rigWorkbenchPanel;
      const d = rDown, still = !d || Math.hypot(ev.clientX - d[0], ev.clientY - d[1]) < 6;
      rDown = null;
      if (!P?.zoneMenu || !bench?.T || !still) return;
      const z = benchPick(ev.clientX, ev.clientY);
      if (!z) return;
      ev.preventDefault();
      P.zoneMenu(z.id, ev.clientX, ev.clientY, { x: ev.clientX, y: ev.clientY });
    });
    renderer.domElement.addEventListener('pointerup', (ev) => {
      const P = testOn();
      const down = wbDown, aim = wbAim;
      wbDown = wbAim = null;
      if (aim) controls.enabled = held || controls.enabled;
      bench?.aim?.(null);
      if (!P || !down) return;
      const g = gesture(down, [ev.clientX, ev.clientY]);
      const dir = dragDirection(g.drag ? g.screen : [0, 0], basis());
      // (a drag off the item orbited the camera: nothing done)
      if (!aim && g.drag) return;
      // (a splat lands where the figure was clicked, a zone or not)
      if (!aim && !(P.tool === 'splat' && globalThis.__rigSplat?.fig)) return;
      P.stageAct({ zone: aim?.z ?? null, point: aim?.at.toArray() ?? null, dir, strength: g.strength, x: down[0], y: down[1] });
    });
  }
  /**
   * FEAT-197: the workbench's Splat (beside Hit it) on the figure on the stage: a throw (a preset of
   * sim/traceMap.js THROWS, or what and how much at where the canvas was clicked), his trace map stepped
   * at the chosen speed (0: paused), drips off him, a readout, reset (with the hits': FEAT-273). Also the assistant's splat.
   */
  const SPLAT = { speed: 1, drips: null, t: 0 };
  /**
   * FEAT-273: Hit it's blow on a person marks him where it struck (sim/hitMarks.js, operator/hitMarksFig.js): the zone's point
   * (o.at, world) along the blow's way (o.dir) onto his skinned meshes, in his bind pose; the Rig's force as a weapon
   * (src/files/rules/hitMarks.json rig), its damage factor the zone's multiplier × how hard it was aimed. His trace map made
   * for the blood. → the mark, or null (fire, water: none; the blow missed his meshes).
   */
  function markRigHit(e, force, r, o) {
    const kind = HIT_MARKS.rig[force], f = e?.fig;
    if (!kind || !f || !o?.at || !o?.dir) return null;
    const rc = new THREE.Raycaster();
    const meshes = splatMeshes(f);
    rc.set(o.at.clone().addScaledVector(o.dir, -0.6), o.dir.clone().normalize());
    let hit = rc.intersectObjects(meshes, false)[0];
    // (the zone's point inside him and the blow from a side the ray misses: from the camera to the point instead)
    if (!hit && o.camera) {
      rc.set(o.camera.position, o.at.clone().sub(o.camera.position).normalize());
      hit = rc.intersectObjects(meshes, false)[0];
    }
    if (!hit) return null;
    const B = bindOfHit(hit.object, hit, rc.ray.direction);
    const dir = [B.p[0] - B.from[0], B.p[1] - B.from[1], B.p[2] - B.from[2]];
    const F = FORCES[force] ?? FORCES.bullet;
    const dmg = (F.damage > 0 ? r.damage / F.damage : 1) * (o.blow ?? 1);
    const m = addMark(e, { p: B.p, dir, kind, dmg, t: SPLAT.t });
    if (m && !f.traces) attachTraces(f, { N: Math.max(64, LIVE.traceN || 64) });
    return m;
  }
  const splatMeshes = (f) => (f?.lod ?? []).map(([m]) => m).filter((m) => m?.isSkinnedMesh && !m.isRigidSkin && m.visible !== false && m.parent);
  // (FEAT-243: a creature stand-in's coat: a dog, an animal, an ape or a monkey: rig/creatureSplat.js)
  const CSPLAT = new CreatureSplat();
  const creatureFig = () => (standIn && ['dog', 'animal', 'creature'].includes(standIn.kind) && standIn.figure?.root ? standIn.figure : null);
  /** A creature's throw by a click on it: the point hit, from the camera's side (the world). */
  const creatureAim = (F, o) => {
    if (o.x == null || o.y == null) {
      const { from, at, ...rest } = o; // (the panel's are a man's bind pose: its own middle instead)
      return rest;
    }
    const r = renderer.domElement.getBoundingClientRect();
    const rc = new THREE.Raycaster();
    rc.setFromCamera(new THREE.Vector2(((o.x - r.left) / r.width) * 2 - 1, -((o.y - r.top) / r.height) * 2 + 1), camera);
    const meshes = [];
    F.root.traverse((m) => m.isMesh && m.visible !== false && meshes.push(m));
    const hit = rc.intersectObjects(meshes, false)[0];
    if (!hit) return null;
    // (FEAT-315: aimed by a drag on the stage, o.dir; else from the camera)
    const p = hit.point, d = o.dir ? new THREE.Vector3(...o.dir).normalize() : rc.ray.direction;
    return { ...o, world: true, at: p.toArray(), from: [p.x - d.x * 0.8, p.y - d.y * 0.8, p.z - d.z * 0.8] };
  };
  globalThis.__rigSplat = {
    get fig() {
      return creatureFig() ?? (people() ? selected?.fig ?? null : null);
    },
    /** The creature on the stage (its coat takes the throw), or null. */
    get creature() {
      return creatureFig();
    },
    get speed() {
      return SPLAT.speed;
    },
    set speed(v) {
      SPLAT.speed = Math.max(0, +v || 0);
    },
    /** o: { preset, fluid, amount, spread, colour, from/at (bind pose), x/y (the canvas, px), fresh } → { hits, readout } */
    throw(o = {}) {
      const C = creatureFig();
      if (C) {
        CSPLAT.speed = SPLAT.speed;
        const q = creatureAim(C, o);
        if (!q) return { hits: 0, readout: 'Missed it: click on the creature.' };
        return CSPLAT.throw(C, q, Math.max(48, Math.min(64, LIVE.traceN || 64)));
      }
      const f = this.fig;
      if (!f) throw new Error('No figure on the stage (the Splat tool works on the Rig’s people and creatures).');
      let at = o.at, from = o.from;
      if (o.x != null && o.y != null) {
        const r = renderer.domElement.getBoundingClientRect();
        const rc = new THREE.Raycaster();
        rc.setFromCamera(new THREE.Vector2(((o.x - r.left) / r.width) * 2 - 1, -((o.y - r.top) / r.height) * 2 + 1), camera);
        const hit = rc.intersectObjects(splatMeshes(f), false)[0];
        if (!hit) return { hits: 0, readout: 'Missed him: click on the figure.' };
        const B = bindOfHit(hit.object, hit, o.dir ? new THREE.Vector3(...o.dir).normalize() : rc.ray.direction);
        at = B.p;
        from = B.from;
      }
      if (!f.traces) attachTraces(f, { N: Math.max(64, LIVE.traceN || 64) });
      const hits = splatFigure(f, { ...o, ...(at ? { at, from } : {}) });
      return { hits: hits.length, readout: this.readout() };
    },
    reset() {
      if (creatureFig()) CSPLAT.reset();
      else selected?.fig?.traces?.map.clear();
      // (FEAT-273: Hit it's marks gone with it: the wounds healed, the holes mended)
      if (selected) healMarks(selected);
      if (selected?.fig?.hitMarksOf) clearHitMarks(selected.fig);
      SPLAT.drips?.clear();
      return this.readout();
    },
    readout() {
      if (creatureFig()) return (CSPLAT.bind(creatureFig()), CSPLAT.readout());
      const m = selected?.fig?.traces?.map;
      return m ? splatReadout(m) : 'Clean and dry.';
    },
    step(dt) {
      const C = creatureFig();
      if (C || CSPLAT.F) {
        CSPLAT.bind(C);
        CSPLAT.speed = SPLAT.speed;
        if (C?.coatTrace) {
          SPLAT.drips ??= new BodyDrips(scene);
          CSPLAT.step(dt, SPLAT.drips, C.root.position.y);
          SPLAT.drips.update(dt * SPLAT.speed, 800);
        }
        if (C) return;
      }
      const f = selected?.fig;
      if (!f?.traces) return;
      // (FEAT-273: Hit it's marks on him: his wounds, the blood, the holes; at the stage's own clock, sped up or paused with the Splat's)
      SPLAT.t += dt * SPLAT.speed;
      if (selected.hitMarks || f.hitMarksOf) hitMarksOn(f, selected, SPLAT.t);
      // (FEAT-476: his face's marks' blood (his looks', the Agent tab's Skin: a nosebleed, a split lip) at their stage, the
      // nosebleed's drops at the stage's clock: operator/faceMarksFig.js)
      if (f.faceMarks || f.faceBloodOn) faceMarksOn(f, f.faceMarks ?? [], SPLAT.t);
      const m = stepTraces(f, dt * SPLAT.speed);
      if (m?.drips.length) {
        SPLAT.drips ??= new BodyDrips(scene);
        const v = new THREE.Vector3();
        for (const d of m.drips) {
          bindToWorld(f, d.p, Math.max(0, regionAt(d.p)), v);
          const col = d.col ? d.col.map((c) => c ** 2.2 * 0.8) : null;
          SPLAT.drips.spawn([v.x, v.y, v.z], [0, -0.15, 0], 0, 0.007 + Math.min(0.012, d.a * 0.08), 1.4, col ? 0.9 : 0.6, 1, col);
        }
        m.drips.length = 0;
      }
      if (SPLAT.drips) SPLAT.drips.update(dt * SPLAT.speed, 800);
    },
  };
  /**
   * FEAT-435 (WP-BANDAGE): the bandage editor's 🎯 Click where it goes (rig/bandagePanel.js, in the Agent tab's Looks and the
   * ▸ Wounds block): the next still click on the person on the stage picks a bind-pose point on him (operator/bandages.js
   * pickBind); his looks set through the agent panel (kept with him: the autosave).
   */
  let bandageArm = null, bandageDown = null;
  globalThis.__rigBandage = {
    pick(cb) {
      bandageArm = typeof cb === 'function' ? cb : null;
    },
    place: placeBandage,
    looks: () => agentUI?.agent?.()?.looks ?? selected?.looks ?? null,
    setLooks: (patch) => agentUI?.setLooks?.(patch),
  };
  renderer.domElement.addEventListener('pointerdown', (ev) => {
    if (bandageArm && ev.button === 0) bandageDown = [ev.clientX, ev.clientY];
  });
  renderer.domElement.addEventListener('pointerup', (ev) => {
    const d = bandageDown, cb = bandageArm;
    bandageDown = null;
    if (!cb || !d || Math.hypot(ev.clientX - d[0], ev.clientY - d[1]) > 6) return;
    bandageArm = null;
    const f = people() ? selected?.fig : null;
    if (!f) return cb(null);
    const r = renderer.domElement.getBoundingClientRect();
    const rc = new THREE.Raycaster();
    rc.setFromCamera(new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1), camera);
    f.group?.updateMatrixWorld(true);
    cb(pickBind(f, rc));
  });
  /** The workbench zone under a point of the canvas (px): the nearest to the ray within its size. */
  function benchPick(x, y) {
    const r = renderer.domElement.getBoundingClientRect();
    const rc = new THREE.Raycaster();
    rc.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1), camera);
    const P = globalThis.__rigWorkbenchPanel;
    const zones = P?.curItem ? listZonesOf(P.curItem().entry) : [];
    // (rig/testPhysics.js: the zone nearest the ray within its reach; its place on its bones or parts)
    return pickZoneByRay(zones, { origin: rc.ray.origin.toArray(), dir: rc.ray.direction.toArray() }, (z) => bench.zoneWorld(z).toArray(), bench.T?.frameScale ?? 1);
  }
  globalThis.__rigBenchPick = (x, y) => (bench ? benchPick(x, y) : null);
  // (FEAT-175: the weights brush on a figure rigged by its own skeleton, the bat's: rig/weightPaint.js, from Skeleton & IK)
  import('./weightPaint.js')
    .then(({ mountWeightPaint }) => mountWeightPaint({ renderer, camera, figure: () => (standIn?.kind === 'rigged' ? standIn.figure : null) }))
    .catch((e) => console.warn('rig: the weights brush not made', e));
  /** Every kind's own controls back in their panes. */
  function ownPanesBack() {
    for (const P of root.querySelectorAll('section[data-pane]')) if (P.__kids) P.append(...P.__kids);
  }
  /** The workbench on what is on the stage now (its item, its zones in force, its view, its environment). */
  function syncBench() {
    bench ??= new RigBench({ scene, camera, renderer });
    bench.setOverlays(overlaysNow());
    const T = benchTarget();
    bench.setTarget(T);
    const P = globalThis.__rigWorkbenchPanel;
    if (P?.setItem) {
      P.setItem(T.item, kindOfItem(T.item));
      bench.setZones(listZonesOf(P.curItem().entry));
    }
    else {
      const zs = storedItemZones(opts.storage ?? globalThis.localStorage)[T.item];
      if (zs) bench.setZones(zs);
    }
  }
  // (WP-RIGCLOSEUP: a breed's or a species' own rig item, the horse's, an animal's kind (its close-ups), not a machine's)
  const kindOfItem = (id) => rigItemStandInKind(id) ?? (['dog', 'animal', 'dragon', 'phoenix', 'car', 'tank', 'jet', 'helicopter', 'boat', 'rowBoat'].includes(id) ? id : id === 'human' ? 'human' : getEntry(id)?.kind === 'plant' || /palm|tree|plant/i.test(id) ? 'plant' : 'parts');
  /** The zones of an item to seed the workbench's from: its table's, else its 📦 entry's. */
  function seedZones(id) {
    const D = defaultZones(id);
    if (D.length) return D;
    const E = getEntry(id) ?? getEntry(libraryId(id));
    const hit = E?.hitZones ?? [];
    if (hit.length) return hit;
    // (a rigged object: a body zone from its rig's size, once)
    const rg = E?.rig?.kind === 'octopus' || E?.rig?.kind === 'pivots' ? E.rig : null;
    if (rg) {
      const h = rg.height ?? 1, w = rg.width ?? h, l = rg.length ?? h;
      return [{ id: 'body', name: 'Body', shape: 'sphere', center: [0, h * 0.45, 0], size: [w * 0.6, h * 0.5, l * 0.6], multiplier: 1, hp: 200, effect: 'bleed', amount: 1, linkedPart: 'body' }];
    }
    return [];
  }
  /** The user's zones of the item: in force in the simulation's tables, kept on its 📦 entry, drawn. */
  function zonesInForce(id, zones) {
    if (defaultZones(id).length) applyItemZones(id, zones);
    else setItemZones(id, zones, seedZones(id));
    if (tableOf(id) === 'human') for (const Z of ZONES) {
      const z = zones.find((q) => q.id === Z.k);
      Z.mult = z ? z.multiplier : 0;
    }
    const E = getEntry(id);
    if (E) registerEntries([{ ...E, hitZones: zones.map(toLibraryZone) }]);
    bench?.setZones(zones);
    // (the kinds' own drawings of their zones: made again from the tables)
    vehicleRig.v && vehicleRig.buildZones?.();
    heliRig?.buildZones?.();
    if (standInZones) {
      setStandInZones(false);
      setStandInZones(true);
    }
  }

  /* ================= select (from the editor) ================= */
  let pending = null;
  /**
   * What to show: { kind: 'human', loadout?: 'rifle' | 'torch', name? } (the Animate tab, the
   * soldier with that loadout, whole again), { kind: 'squad', unit?, flameTrooper?, droneOperator? }
   * (the fire team), { kind: 'dragon' }, or { kind: 'car' | 'jet' | 'boat', params? } (the
   * scene object's parameters: its paint, size, rockets).
   */
  function selectWhat(what = {}) {
    // (WP-F: a rig of a rig file, what.bench its item: the workbench kept on its rig whatever stands for it)
    if (what.bench) wbPin = what.bench;
    else if (wbPin && wbPin !== wbUrlPin) wbPin = null;
    setKind(rigKind(what), what);
    if (what.bench) objSel.value = what.standIn?.pick ?? RIG_ITEM_PICK + what.bench;
    if (kind !== 'human') return;
    // (a dog, an animal, a vehicle of the world: its agent of the library if one is like it, else it as it is: rig/standIn.js)
    if (what.standIn) {
      const S = what.standIn;
      // (a creature of a renderer of its own, to key: no agent of the library, its stand-in only: rig/creatureStandIns.js)
      if (S.kind === 'creature' || S.kind === 'rigItem') {
        showSections(S.kind);
        if (S.pick) objSel.value = S.pick;
        return void syncStandIn(S);
      }
      const lib = agentUI?.library() ?? [];
      const same = (a) => a.kind === S.kind || (S.kind === 'animal' && a.kind === 'dog');
      const like = lib.find((a) => same(a) && (S.name ? a.name === S.name : false)) ?? lib.find((a) => same(a) && (S.kind === 'dog' ? a.dog?.breed === S.dog.breed : S.kind === 'animal' ? a.animal?.species === S.animal.species : a.vehicle?.type === S.vehicle.type));
      if (like && !S.entry && !S.pick) return void agentUI.select(like.name);
      showSections(S.kind);
      if (S.pick) objSel.value = S.pick;
      else if (S.entry) objSel.value = `obj:${S.entry}`;
      // (a rigged object that is no animal, an octopus, a ship's parts on pivots: no agent of the library, its stand-in only)
      if (S.kind === 'rigged') return void syncStandIn(S);
      // (shown in the agent panel as one not yet of the library: its looks, skills, groom edited on it)
      if (agentUI?.show) return void agentUI.show(S);
      return void syncStandIn(S);
    }
    if (!A) return void (pending = what);
    const e = soldiers[0];
    if (!e) return;
    if ((what.loadout && what.loadout !== e.loadout) || e.d.dead) e.reset(what.loadout ?? e.loadout);
    if (what.name) e.name = what.name;
    select(e);
    // the agent picked in the top bar (rig/agentPanel.js select: his whole definition on him); the
    // first time, the one picked last
    const ag = what.agent ?? (agentShown ? null : agentUI.current());
    if (ag) {
      agentShown = true;
      agentUI.select(ag);
    } else showSections();
  }
  let agentShown = false;

  /* ================= the list on the left (in the editor: as Edit world's outliner) ================= */
  /**
   * What is on the stage, as Edit world lists a scene's objects: the object's name; the figures
   * (a human, a squad's men: a click selects one) and, for them, the clips and the skill tree (in
   * overlays beside him); a dragon's, a phoenix's, a helicopter's or a vehicle's acts (a click
   * plays one); the hit zones or parts (a click picks one in the properties, Hit zones).
   */
  function edRefresh() {
    if (!ED || !edReady) return;
    const btn = (cls, title, fn, ...kids) => {
      const b = mk('button', cls, ...kids);
      if (title) b.title = title;
      b.addEventListener('click', fn);
      return b;
    };
    const man = kind === 'human' || kind === 'squad';
    const o = RIG_OBJECTS.find((q) => q.kind === kind);
    const name = (o?.label ?? kind).replace(/ \(.*\)$/, '');
    ED.top.replaceChildren(mk('h3', '', name));
    ED.gui.title(man && selected ? `${selected.name}` : name);
    if (man && standInFor) {
      // (a dog's, an animal's, a vehicle's agent or a rigged object on its stand-in: it, not the men)
      const nm = standInName ?? 'Its stand-in';
      ED.top.replaceChildren(mk('h3', '', nm));
      ED.gui.title(nm);
      ED.top.append(mk('h4', '', 'On the stage'));
      const box = mk('div', 'list tree');
      box.append(btn('on', 'Its clips in the Clips section, its skills in Skills', () => clickTab('anim'), mk('span', 'n', '1'), nm, mk('span', 'tag', standIn ? standIn.clip : '…')));
      ED.top.append(box);
      // (its clips: the left pane's 🎬 Animations, ＋ New animation and 🎬 Open clips…: FEAT-381)
    } else if (man) {
      ED.top.append(mk('h4', '', kind === 'squad' ? 'The team' : 'On the stage'));
      const box = mk('div', 'list tree');
      soldiers.forEach((e, i) => {
        const tag = e.d?.dead ? 'down' : e.loadout ?? '';
        box.append(btn(e === selected ? 'on' : '', 'Select him: his properties on the right', () => select(e), mk('span', 'n', String(i + 1)), e.name, tag ? mk('span', 'tag', tag) : null));
      });
      if (!soldiers.length) box.append(mk('p', 'muted', 'Sculpting…'));
      ED.top.append(box);
      ED.top.append(
        mk(
          'div',
          'tools',
          // (his clips: the left pane's 🎬 Animations, ＋ New animation and 🎬 Open clips…: FEAT-381)
          btn('', 'His skill tree, over the stage beside him: a skill clicked shows its card (learn it, its animations)', () => $('openTree').click(), '🌳 Skills…'),
          btn('', 'The man selected as a .glb: his skinned body and kit on his skeleton, his clips as animations (sampled at 30 fps as he plays them): for Blender and any glTF reader', () => exportManGlb(), '⤓ .glb'),
        ),
      );
    }
    const pane = man ? null : kind === 'dragon' || kind === 'phoenix' ? kind : kind === 'helicopter' ? 'heli' : 'vehicle';
    for (const [k, g] of Object.entries(ED.acts)) g.hidden = k !== pane;
    ED.actsHead.hidden = !pane;
    // the hit zones (parts): the select of the properties as a list
    const zs = $(man ? 'zoneSel' : { dragon: 'dZoneSel', phoenix: 'pZoneSel', helicopter: 'hZoneSel' }[kind] ?? 'vZoneSel');
    ED.zoneSel = zs;
    ED.zoneKey = zs?.value;
    ED.bottom.replaceChildren();
    // (only in the Hit zones section: its own list, not always in the outliner)
    // (a stand-in's zones are its own, in the workbench's Hit zones: not the man's list)
    // (FEAT-381: the workbench docked: its left pane's 🎯 Hit zones are the list)
    if (zs?.options?.length && !root.classList.contains('wbDocked') && (!man || (root.dataset.section === 'hit' && !standInFor))) {
      ED.bottom.append(mk('h4', '', man || kind === 'dragon' || kind === 'phoenix' ? 'Hit zones' : 'Hit parts'));
      const zl = mk('div', 'list zones');
      for (const op of zs.options)
        zl.append(
          btn(op.value === zs.value ? 'on' : '', 'Its size and damage in the properties', () => {
            zs.value = op.value;
            zs.dispatchEvent(new Event('change'));
            showHitZones();
            edRefresh();
          }, op.textContent),
        );
      ED.bottom.append(zl);
    }
    // (its headings fold: the team, the hit zones; ui/tree.js)
    foldHeadings(ED.top, 'rig.outliner');
    foldHeadings(ED.bottom, 'rig.outliner');
  }

  /* ================= build, then run ================= */
  function setProg(n, p) {
    const el = $('pb-' + n);
    if (!el) return;
    const v = Math.round(p * 100) + '%';
    el.textContent = v;
    $('bb-' + n).style.width = v;
  }
  // (the body's parts only: the kit is added as it comes, once he shows (operator/rig.js loadOperatorBody, askKit))
  const BAR = { person: 'body', legs: 'legs', face: 'head', hands: 'hands' };
  const prog = {};
  const LATER = [];
  let disposed = false, ready = false;
  // the soldiers' body only when a human or a squad is shown (a dog's, an animal's, a vehicle's stand-in, the dragon,
  // a jet need none of it); read from its baked files (files/figureSculpt.js: no sculpt, WP-RIGFAST, FEAT-372), his kit
  // (armour, helmet, carbine) only as a man shows it (OperatorFigure.askKit); sculpted only where a part has no file of
  // the sculpt's code now (kept in this browser then: operator/sculptCache.js)
  // (var: asked for by the panels being set up above, before this runs: then once it has)
  // eslint-disable-next-line no-var
  var readyOk = null, humansAsked = false, humansInit = false, humansEarly = false;
  const readyP = new Promise((ok) => (readyOk = ok));
  $('build').hidden = true;
  function needHumans() {
    if (!humansInit) return void (humansEarly = true);
    if (humansAsked || disposed) return;
    humansAsked = true;
    // (the progress only if it takes a while: read from the files, the body is up at once)
    setTimeout(() => !A && !disposed && ($('build').hidden = false), 300);
    loadHumans().then(() => readyOk());
  }
  humansInit = true;
  if (humansEarly) setTimeout(needHumans, 0);
  // (nothing asked for once the editor has said what to show: a human, as ever)
  setTimeout(() => !standInFor && (kind === 'human' || kind === 'squad') && needHumans(), 0);
  const loadHumans = () => loadOperatorBody({ lod: qs.get('lod') || 'game', sync: !!qs.get('sync'), kit: [], onProgress: (n, p) => {
    prog[n] = p;
    const groups = {};
    for (const [k, b] of Object.entries(BAR)) (groups[b] ??= []).push(prog[k] ?? 0);
    for (const [b, v] of Object.entries(groups)) setProg(b, v.reduce((a, x) => a + x, 0) / v.length);
  } }).then((assets) => {
    if (disposed) return;
    A = assets;
    spawn({ position: [0, 0, 0], facing: 0.3 });
    arrange(kind === 'squad' ? 'squad' : 'human');
    // (FEAT-514: &ruler=1, &measure=1 | <key>, &size=waist:80,…)
    setTimeout(() => !disposed && measureFromQuery(measureTool, qs), 0);
    if (qs.get('anim')) for (const e of soldiers) e.play(qs.get('anim'));
    if (qs.get('det')) for (const p of qs.get('det').split(',')) soldiers[0]?.detach(p);
    if (qs.get('load')) for (const e of soldiers) e.setLoadout(qs.get('load'));
    if (qs.get('anim2')) for (const e of soldiers) e.play(qs.get('anim2'));
    // ?weapon=knife|secondary|rifle  ?armour=0  ?look=<rad>  ?reload=<speed>
    if (qs.get('armour') === '0') $('tgArmour').click();
    if (qs.get('reload')) setRange('reloadS', qs.get('reload'));
    if (qs.get('look')) setRange('lookS', qs.get('look'));
    // ?recoil=<factor> ?fire=single|burst|auto
    if (qs.get('recoil')) setRange('recoilS', qs.get('recoil'));
    if (qs.get('fire')) {
      $('fireMode').value = qs.get('fire');
      $('fireMode').onchange();
    }
    if (qs.get('weapon')) for (const e of soldiers) e.fig.switchWeapon(qs.get('weapon'));
    // ?play=stab&at=2.2: a clip later on (after a switch), for stills with ?t=
    if (qs.get('play')) LATER.push({ at: +(qs.get('at') ?? 2), fn: () => soldiers.forEach((e) => e.play(qs.get('play'))) });
    if (qs.get('zones') === '1') ((zonesByHand = true), showHitZones());
    // ?ev=rollLeft|rollRight|rollForward|diveProne (a roll, over and over)
    if (qs.get('ev') && EVADE_ACTS[qs.get('ev')]) for (const e of soldiers) e.play(qs.get('ev'));
    // ?cas=woundedDown|dragCasualty|firstAid|coverFire
    if (qs.get('cas') && CASUALTY_ACTS[qs.get('cas')]) for (const e of soldiers) e.play(qs.get('cas'));
    if (qs.get('pk') && PARKOUR_ACTS[qs.get('pk')]) {
      if (qs.get('pkh')) pkHeight = +qs.get('pkh');
      pkShow(qs.get('pk'));
      for (const e of soldiers) e.play(qs.get('pk'));
    }
    $('build').hidden = true;
    if (kind === 'human' || kind === 'squad') statsEl.textContent = humanStats();
    if (pending) selectWhat(pending);
    pending = null;
    ready = true;
    // (FEAT-354: ?mode=rig&faceTest=1 (&quality, &dist, &pitch, &view, &expr, &amount, &say, &focus, &light, &hair): the selected man's
    // 😀 Face tab, its 🎬 Face test up front: rig/faceTest.js fromQuery; human.html's ↗ Editor opens it)
    if (qs.has('faceTest') && (selected ?? soldiers[0])) (selected || select(soldiers[0]), agentOpts?.openFace?.()?.faceTest?.fromQuery(qs));
    // (FEAT-383: ?mode=rig&sculpt=head&head=<preset id>: 📦 Objects › Heads' way in: the selected man wearing that head preset,
    // in 🗿 sculpt mode on its 🙂 Head tab, framed on his head: rig/headSculpt.js)
    const HQ = headSculptQuery(qs);
    if (HQ && (selected ?? soldiers[0])) {
      selected || select(soldiers[0]);
      readyHead(HQ.head).then(() => {
        const m = selected;
        if (!m || disposed) return;
        if (HQ.head) {
          const L = { ...(m.looks ?? {}), face: { ...(m.looks?.face ?? {}), head: HQ.head } };
          m.looks = L;
          m.fig.setLooks?.(L);
        }
        const S = agentOpts?.openSculpt?.();
        S?.setTab?.('head');
        Promise.resolve(S?.ready).then(() => S?.frameFace?.());
      });
    }
    // (FEAT-360: ?mode=rig&groomDog=<breed>&wet=0.9: a dog groomed on its stand-in, its fur wet and drying: the wet fur's showcase)
    if (qs.get('groomDog'))
      import('../ai/agents.js').then(async ({ normalizeAgent }) => {
        const G = await openGroomStandIn(normalizeAgent({ kind: 'dog', name: 'Wet dog', dog: { breed: qs.get('groomDog') } }));
        const w = +(qs.get('wet') ?? 0.9);
        if (G && Number.isFinite(w)) G.setWeather?.(w, 0);
      });
    // (WP-APEFUR: ?mode=rig&pick=cr:gorilla&groomCoat=1: an ape's or a monkey's coat groomed on its stand-in once it is up)
    if (qs.get('groomCoat')) {
      let tries = 0;
      const go = () => {
        if (standIn?.figure?.ape && standInAgent?.kind === 'creature') return void openPrimateGroomStandIn(standInAgent);
        if (++tries < Math.max(1, (CLOSE_UP.urlWaitS ?? 60) * 10)) setTimeout(go, 100);
      };
      go();
    }
    // (WP-RIGLAYOUT2: ?mode=rig&closeUp=face|head|body|hands|feet: the workbench's close-up of that region, once it is up.
    // WP-ANIMALTOOLS: with &pick=dog:<breed>|sp:<species> once its stand-in is up and the workbench on it: its own region
    // (animalHead, animalBody, forePaws, hindPaws; a person's name its alias))
    if (qs.get('closeUp')) {
      // (WP-ANIMALFIX: waited for up to the rules' urlWaitS: a cat's figure, its fur and its file can take longer than 10 s)
      let tries = 0;
      const most = Math.max(1, (CLOSE_UP.urlWaitS ?? 60) * 10);
      // (WP-RIGCLOSEUP: the way by the pick, rig/rigItems.js closeUpRouteOf; a breed's or a species' own rig item (sp:horse,
      // dog:shepherd: the workbench pinned on its rig file's item) an animal's kind by kindOfItem, so its close-up row is there)
      const route = closeUpRouteOf(qs.get('pick'));
      const beast = route === 'beast';
      // (WP-ANIMALEYES: a creature of a renderer of its own, ?pick=cr:gorilla: its workbench item its rig file's (no close-up
      // row of an animal's), so the stage framed on its region once its stand-in is up: frameCreatureCloseUp at its bones)
      const creature = route === 'creature';
      const go = () => {
        if (creature) {
          if (standIn?.kind === 'creature' && standIn.figure) {
            const R = closeUpRegion(qs.get('closeUp'), 'animal').id;
            frameCloseUp(R);
            // (WP-RIGCLOSEUP: its outlines hidden while the camera is on its region: creatureQuiet)
            if (R !== 'all' && closeUpWas) (creatureClose = standIn.figure), closeQuietNow();
            return;
          }
          if (++tries < most) setTimeout(go, 100);
          return;
        }
        const P = globalThis.__rigWorkbenchPanel;
        const up = !beast || (standIn?.figure?.root && ['dog', 'animal'].includes(P?.curItem?.()?.kind));
        if (P?.setCloseUp && up) return void P.setCloseUp(qs.get('closeUp'));
        if (++tries < most) setTimeout(go, 100);
      };
      go();
    }
    // (ready (a script's, a bench shot's) once the kit the men show is in too: each asks for his, the rest never read)
    return Promise.all(soldiers.map((e) => e.fig.askKit?.())).then(() => !disposed && (kind === 'human' || kind === 'squad') && (statsEl.textContent = humanStats()));
  });
  // ?tab=anim|hit|gear|dragon (the dragon's own options: rig/dragon.js), ?obj=car|jet|boat|squad|… (&vact= &vzones=1 &vhits=)
  if (['anim', 'hit', 'gear', 'skills', 'agent', 'looks', 'body'].includes(qs.get('tab'))) clickTab(qs.get('tab'));
  if (qs.get('dragon') || qs.get('tab') === 'dragon') setKind('dragon');
  else if (qs.get('phoenix') || qs.get('tab') === 'phoenix') setKind('phoenix');
  else if (qs.get('obj')) setKind(qs.get('obj'));
  // (?pick=<a value of the Object list>, e.g. rig:dogBreeds, rig:alien: opened as picking it there; FEAT-202 WP-DIGITS)
  else if (qs.get('pick') && [...objSel.querySelectorAll('option')].some((o) => o.value === qs.get('pick'))) (objSel.value = qs.get('pick')), objSel.onchange();
  if (vehicleRig.active) {
    if (qs.get('vact')) vehicleRig.play(qs.get('vact'));
    if (qs.get('vzones') === '1') $('tgVZones').click();
    for (const k of (qs.get('vhits') ?? '').split(',').filter(Boolean)) vehicleRig.hit(k, 350);
  }

  /* ================= impacts: the force indicator (sim/impact.js; rig/objects.js ACT_IMPACTS) ================= */
  // Every act with a contact declares it (ACT_IMPACTS: when, which part, what it hits); here the
  // force is worked out from the contact speed measured off the animation (the part's bone, frame
  // to frame) and the body's mass, times the act's and the object's Force ×; it is applied (the
  // opponent hurt, staggered, knocked down), shown (an arrow at the contact, the readout, a ring
  // for the shockwave) and heard (audio/sound.js, Sound on). The dragon's come from the
  // simulation's own code (ai/dragon.js impactOf: its events); the jet's crash and a car door
  // slamming from what the vehicle does.
  const forceSound = new SoundScape();
  // the clips' soundtracks (audio/cues.js) heard on it in the Rig (the figure's clips, the parts' clips)
  setCueSink(cueSinkFor(forceSound, { listener: () => camera.position.toArray() }));
  const FBONE = { feet: ['footL', 'footR'], body: ['hips'], hips: ['hips'], back: ['chest'], shoulder: ['upperArmR'], knee: ['shinR'], elbow: ['foreArmR'], head: ['head'], fist: ['handR'], weapon: ['handR'], shinR: ['footR'], shinL: ['footL'] };
  const fArrow = new THREE.ArrowHelper(new THREE.Vector3(0, -1, 0), new THREE.Vector3(), 1, 0xffb347, 0.22, 0.14);
  fArrow.visible = false;
  const fRing = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffd28a', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
  scene.add(fArrow, fRing);
  const F = { show: true, flash: 0, ring: 0, ringR: 0, seenDragon: 0, track: new WeakMap(), veh: null, act: null, kind: null };
  const fmt = (n, u) => (n >= 1e6 ? (n / 1e6).toFixed(2) + ' M' : n >= 1e3 ? (n / 1e3).toFixed(n >= 1e4 ? 0 : 1) + ' k' : n.toFixed(n >= 10 ? 0 : 1) + ' ') + u;
  /** The act on the stage now: { kind, act, u (0..1 through it, or null) }. */
  function actNow() {
    if (kind === 'human' || kind === 'squad') {
      const e = selected ?? soldiers[0];
      const a = e?.fig.current;
      return { kind: 'human', act: e?.fig.shown ?? 'idle', u: a ? (a.time % a.getClip().duration) / a.getClip().duration : null };
    }
    if (kind === 'dragon') return { kind: 'dragon', act: dragonRig?.stage.act ?? 'rest', u: null };
    return { kind: vehicleRig.kind ?? kind, act: vehicleRig.act ?? 'idle', u: null };
  }
  const fAx = $('fAx'), fOx = $('fOx');
  function forceSliders() {
    const { kind: k, act } = actNow();
    if (k === F.kind && act === F.act) return;
    F.kind = k;
    F.act = act;
    fAx.value = ACT_FORCE[`${k}:${act}`] ?? 1;
    fOx.value = ACT_FORCE[k] ?? 1;
    $('fAxO').textContent = '×' + (+fAx.value).toFixed(2);
    $('fOxO').textContent = '×' + (+fOx.value).toFixed(2);
    preview();
  }
  fAx.oninput = () => {
    ACT_FORCE[`${F.kind}:${F.act}`] = +fAx.value;
    $('fAxO').textContent = '×' + (+fAx.value).toFixed(2);
    preview();
  };
  fOx.oninput = () => {
    ACT_FORCE[F.kind] = +fOx.value;
    $('fOxO').textContent = '×' + (+fOx.value).toFixed(2);
    preview();
  };
  tg('tgFSound', (v) => (v ? forceSound.start() : forceSound.stop()));
  tg('tgFShow', (v) => (F.show = v));
  /** What the act's first contact will do (its declared speed): before it happens, and as Force × moves. */
  function preview() {
    const decl = impactsOf(F.kind, F.act)[0];
    if (!decl) {
      $('fAct').textContent = `Force · ${F.act}`;
      $('fRead').textContent = 'No contact in this act. Play one that has (a landing, a roll, a kick, a stamp, a crash).';
      $('fN').textContent = '– N';
      $('fBar').style.width = '0';
      return;
    }
    if (decl.sim || decl.trigger) {
      $('fAct').textContent = `Force · ${decl.label ?? decl.part}`;
      $('fRead').textContent = `Measured when it happens (${decl.sim ? 'the simulation’s own ' + F.kind : decl.trigger === 'ground' ? 'when it hits the ground' : 'when it shuts'}): × ${actForce(F.kind, F.act).toFixed(2)}.`;
      return;
    }
    const r = computeImpact({ ...actImpactArgs(decl, { bodyMass: BODY_MASS[F.kind], speed: decl.fromHeight ? Math.sqrt(2 * 9.81 * (parkourHeight(F.act, pkHeight) ?? 1)) : decl.v, scale: actForce(F.kind, F.act) }), targetIsPerson: decl.target === 'opponent' });
    readout(r, `${decl.label ?? decl.part} (expected)`);
  }
  function readout(r, label) {
    $('fAct').textContent = `Force · ${label}`;
    $('fN').textContent = fmt(r.force, 'N');
    const lv = Math.min(1, Math.max(0, Math.log10(Math.max(1, r.force)) / 6.5));
    const bar = $('fBar');
    bar.style.width = (lv * 100).toFixed(0) + '%';
    bar.style.background = r.force < 2e3 ? 'var(--ok)' : r.force < 2e4 ? 'var(--accent)' : 'var(--hurt)';
    $('fRead').textContent =
      `v ${r.speed.toFixed(1)} m/s · m ${fmt(r.mu, 'kg')} · ×${(r.scale ?? 1).toFixed(2)}\n` +
      `impulse ${fmt(r.impulse, 'N·s')} · contact ${(r.contactTime * 1000).toFixed(0)} ms\n` +
      `energy ${fmt(r.energy, 'J')} · peak ${fmt(r.peakForce, 'N')}\n` +
      `damage ${r.damage.toFixed(0)} HP${r.knock !== 'none' ? ' · ' + r.knock : ''}${r.shock ? ` · shockwave ${r.shock.radius.toFixed(1)} m` : ''}\n` +
      `sound ${r.sound.db.toFixed(0)} dB (${r.materials.join(' on ')})`;
  }
  /** Show an impact that happened at p (scene coordinates). */
  function showImpact(r, p, label) {
    readout(r, label);
    if (F.show && p) {
      const dir = new THREE.Vector3(...(r.dir ?? [0, -1, 0])).normalize();
      const L = 0.35 + 0.3 * Math.log10(1 + r.force / 100);
      fArrow.position.set(p[0] - dir.x * L, p[1] - dir.y * L, p[2] - dir.z * L);
      fArrow.setDirection(dir);
      fArrow.setLength(L, Math.min(0.5, L * 0.3), Math.min(0.3, L * 0.18));
      fArrow.setColor(r.force < 2e3 ? 0x8fb36a : r.force < 2e4 ? 0xd9a441 : 0xd4553b);
      fArrow.visible = true;
      F.flash = 1.2;
      if (r.shock) {
        fRing.position.set(p[0], 0.03, p[2]);
        F.ringR = r.shock.radius;
        F.ring = 1;
      }
    }
    if (forceSound.running && p) forceSound.impact({ ...r.event, pos: p });
  }
  function soundListener() {
    if (!forceSound.running) return;
    const L = forceSound.ctx.listener;
    const fw = new THREE.Vector3();
    camera.getWorldDirection(fw);
    const pos = camera.position;
    if (L.positionX) {
      L.positionX.value = pos.x;
      L.positionY.value = pos.y;
      L.positionZ.value = pos.z;
      L.forwardX.value = fw.x;
      L.forwardY.value = fw.y;
      L.forwardZ.value = fw.z;
    }
    forceSound.state = { listener: { pos: [pos.x, pos.y, pos.z] } };
  }
  const rigWorld = { time: 0, events: [], enemies: soldiers, noises: null };
  const partPos = (e, part) => {
    const names = FBONE[part] ?? [part];
    const v = new THREE.Vector3();
    let n = 0;
    for (const b of names) {
      const bone = e.fig.bones?.[b];
      if (!bone) continue;
      v.add(bone.getWorldPosition(new THREE.Vector3()));
      n++;
    }
    return n ? v.divideScalar(n) : new THREE.Vector3(e.d.p[0], e.d.p[1] + 1, e.d.p[2]);
  };
  function humanContacts(dt) {
    rigWorld.time = now;
    for (const e of soldiers) {
      if (!e.fig) continue;
      const a = e.fig.current;
      const act = e.fig.shown;
      const u = a ? (a.time % a.getClip().duration) / a.getClip().duration : 0;
      // (a clip held, scrubbed or stepped by the transport or an editor: no contacts; its parts jump
      // between frames and read as a 27 kN landing. Only playing it counts)
      const scrub = (TR.held && TR.e === e) || animEd?.e === e;
      const decls = scrub ? [] : impactsOf('human', act).filter((x) => x.t != null);
      let T = F.track.get(e);
      if (!T) F.track.set(e, (T = { act, u, pos: {} }));
      if (scrub) T.pos = {};
      for (const decl of decls) {
        const p = partPos(e, decl.part);
        const was = T.pos[decl.part];
        const vel = was && dt > 0 ? p.clone().sub(was).divideScalar(dt) : null;
        T.pos[decl.part] = p;
        if (T.act !== act || dt <= 0) continue;
        const crossed = u >= T.u ? T.u < decl.t && decl.t <= u : T.u < decl.t || decl.t <= u;
        if (!crossed) continue;
        // the contact: its speed off the animation (the part's bone), else as declared
        const measured = vel && vel.length() > 0.8 && !decl.fromHeight ? vel.length() : null;
        const speed = measured ?? (decl.fromHeight ? Math.sqrt(2 * 9.81 * (parkourHeight(act, pkHeight) ?? 1)) : decl.v);
        let target = null;
        if (decl.target === 'opponent') {
          let best = 1.6;
          for (const o of soldiers) {
            if (o === e || o.d.dead) continue;
            const d = Math.hypot(o.d.p[0] - p.x, o.d.p[2] - p.z);
            if (d < best) {
              best = d;
              target = o;
            }
          }
        }
        const args = actImpactArgs(decl, { bodyMass: BODY_MASS.human, speed, dir: measured && decl.target !== 'ground' ? vel.clone().normalize().toArray() : null, pos: [p.x, decl.target === 'ground' ? 0 : p.y, p.z], scale: actForce('human', act), target });
        const r = impact(rigWorld, { ...args, targetIsPerson: decl.target === 'opponent', effects: { crush: false } });
        showImpact(r, args.pos, `${decl.label ?? decl.part}${target ? ' → ' + target.name : decl.target === 'opponent' ? ' (no one in reach)' : ''}`);
      }
      T.act = act;
      T.u = u;
    }
    rigWorld.events.length = 0;
  }
  function dragonContacts() {
    const st = dragonRig?.stage;
    if (!st) return;
    st.dragon.forceScale = actForce('dragon', st.act);
    const ev = st.world.events;
    if (F.seenDragon > ev.length) F.seenDragon = 0;
    for (; F.seenDragon < ev.length; F.seenDragon++) {
      const e = ev[F.seenDragon];
      if (e.type !== 'impact') continue;
      const o = dragonRig.group.position;
      const p = [e.pos[0] + o.x, e.pos[1] + o.y, e.pos[2] + o.z];
      const r = computeImpact({ mass: e.mass, massB: Infinity, velocity: e.speed, materials: e.materials, radius: e.radius, footprint: e.footprint, kind: e.kind });
      showImpact({ ...r, event: e }, p, `${e.name} · ${e.kind}`);
    }
  }
  function vehicleContacts(dt) {
    const v = vehicleRig.v;
    if (!vehicleRig.kind || !v?.group || dt <= 0) return (F.veh = null);
    const k = vehicleRig.kind;
    const p = v.group.getWorldPosition(new THREE.Vector3());
    const doors = vehicleRig.s?.doors ?? 0;
    const was = F.veh;
    F.veh = { p, doors };
    if (!was) return;
    const vel = p.clone().sub(was.p).divideScalar(dt);
    for (const decl of impactsOf(k, vehicleRig.act)) {
      let speed = null;
      let at = null;
      if (decl.trigger === 'ground' && was.p.y > 0.35 && p.y <= 0.35 && vel.y < -1) {
        speed = vel.length();
        at = [p.x, 0, p.z];
      } else if (decl.trigger === 'doorsShut' && was.doors > 0.1 && doors <= 0.03) {
        speed = Math.max(1, ((was.doors - doors) / dt) * 1.2);
        at = [p.x, 0.9, p.z];
      }
      if (speed == null) continue;
      const args = actImpactArgs({ ...decl, mass: decl.mass ?? BODY_MASS[k] }, { bodyMass: BODY_MASS[k], speed, dir: decl.trigger === 'ground' ? vel.clone().normalize().toArray() : null, pos: at, scale: actForce(k, vehicleRig.act) });
      const r = impact({ time: now, events: [] }, { ...args, effects: { crush: false } });
      showImpact(r, at, decl.label ?? decl.part);
    }
  }
  function forceTick(dt) {
    forceSliders();
    if (kind === 'human' || kind === 'squad') humanContacts(dt);
    else if (kind === 'dragon') dragonContacts();
    else vehicleContacts(dt);
    soundListener();
    // the arrow fades, the shockwave's ring runs out to its radius
    F.flash = Math.max(0, F.flash - dt);
    fArrow.visible = F.show && F.flash > 0;
    if (F.ring > 0) {
      F.ring = Math.max(0, F.ring - dt * 1.4);
      const s = Math.max(0.05, F.ringR * (1 - F.ring));
      fRing.scale.set(s, 1, s);
      fRing.material.opacity = 0.7 * F.ring;
    } else fRing.material.opacity = 0;
  }

  /* ================= loop + FPS ================= */
  function resize() {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    sv.setSize(w, h);
    camera.aspect = w / h;
    camera.fov = w / h < 0.8 ? 52 : 36;
    if (rigLens.focal) camera.fov = focalFov(rigLens.focal, camera.aspect);
    // the docks (the left one: the outliner or the overlay shown; the right one: the properties): the
    // picture moved over to the free part between them, the figure framed in it
    const F = viewFrame(w);
    viewShift = (F.left - F.right) / 2;
    const up = (F.bottom ?? 0) / 2;
    if ((Math.abs(viewShift) > 2 && F.left + F.right < w - 120) || up > 2) camera.setViewOffset(w, h, F.left + F.right < w - 120 ? -viewShift : 0, up, w, h);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  }
  /** How far the docks come over the stage, px: { left, right, bottom } (moved, floating or at the bottom: render/stageControls.js docksOver). */
  function viewFrame() {
    const ov = shownOverlay(root);
    const lp = ov ? ov.panel : ED && !ED.list.classList.contains('paneFolded') ? ED.list : null;
    return docksOver(stage, [lp, ED?.props]);
  }
  if (qs.get('nopanel')) {
    $('panel').hidden = true;
    FPS.hidden = true;
  }
  if (qs.get('cam')) {
    const c = qs.get('cam').split(',').map(Number);
    camera.position.set(c[0], c[1], c[2]);
    controls.target.set(c[3], c[4], c[5]);
  }
  const fq = (id) => FPS.querySelector(`[data-id="${id}"]`);
  const fpsN = fq('fpsN'), fpsD = fq('fpsD'), fpsT = fq('fpsT'), fpsG = fq('fpsG').getContext('2d');
  const hist = [];
  let acc = 0, frames = 0, lastShown = performance.now();
  const clock = new THREE.Timer(); // (THREE.Clock: deprecated in r183)
  let tearDrips = null;
  let fixedT = qs.get('t') ? +qs.get('t') : null, frozen = false, now = 0;
  function tick(dt) {
    now += dt;
    for (let i = LATER.length - 1; i >= 0; i--) if (now >= LATER[i].at) LATER.splice(i, 1)[0].fn();
    // (the man on the transport: held where it is, or at its speed)
    // (WP-EMOLANE: held on a clip with emotion keys, his face keeps its own time, so a scrub in the emotion lane shows live)
    const heldFeel = TR.held && !!(TR.id && (TR.drafts[TR.id]?.clip ?? CUSTOM[TR.id] ?? OVERRIDE[TR.id])?.emotions?.length);
    for (const e of soldiers) {
      if (e.fig) e.fig.faceHeldDt = e === TR.e && heldFeel ? dt : 0;
      e.update(e === TR.e ? (TR.held ? 0 : dt * TR.clock.speed) : dt);
    }
    // their lights: the pool's few spot lights (render/flashlights.js)
    flashPool ??= new FlashlightPool(scene);
    // (FEAT-514: the ruler where he stands, the measurement picked on his bones as they are now)
    measureTool?.update();
    flashPool.update(soldiers.map((e) => {
      const s = e.fig.group.visible ? e.fig.lightSource() : null;
      if (s) s.key = e;
      return s;
    }));
    physics.step(dt);
    stepGrenades(dt);
    stepShurikens(dt);
  }
  function frame() {
    clock.update();
    let dt = Math.min(clock.getDelta(), 0.05);
    const t0 = performance.now();
    if (fixedT != null && ready) {
      for (let i = 0; i < Math.ceil(fixedT / 0.033); i++) tick(0.033);
      fixedT = null;
      frozen = true;
    }
    if (frozen) dt = 0;
    if (A) trStep(frozen ? 0 : dt);
    if (A && people()) tick(dt);
    // his clothes: pulled at (✋ Pull the cloth) and moving on while the transport holds his pose (his own update ran with no time)
    if (A && people()) for (const e of soldiers) {
      setGarmentPull(e.fig, pullOn); // (his kit's worn garments: a kit put on him since)
      const C = e.fig.cloth;
      if (!C) continue;
      C.setPull(pullOn);
      if (e === TR.e && TR.held && !frozen) C.update(dt);
    }
    // (his face's skin pulled: a grab waiting for his own head, a held pull, the close-up let go once settled: rig/skinPull.js)
    if (A && people()) skinPull.update(frozen ? 0 : dt);
    if (animEd) stepAnimEdit(frozen ? 0 : dt);
    if (A) trAfter();
    if (selected) {
      ring.position.set(selected.d.p[0], 0.02, selected.d.p[2]);
      ring.visible = !selected.d.dead && people() && !benchShot;
    }
    // (WP-RIGFIX5: the picked object's gizmo and ✕ kept on it)
    stageObj?.update();
    // (WP-ANATOMY2: the anatomy view's layers on the selected agent, by the camera's distance)
    rigAnatomy?.update();
    clipObj?.update(people() && selected && !standInFor ? selected : null);
    if (soldiers.length && Math.random() < 0.08) onChange();
    dragonRig?.update(dt);
    phoenixRig?.update(dt);
    heliRig?.update(dt);
    forceTick(frozen ? 0 : dt);
    // the helicopter heard (Sound on): its rotor, tail rotor, turbine, hits and crash (audio/heliSound.js)
    if (forceSound.running) {
      forceSound.updateHelis(heliRig?.active && heliRig.stage.h ? [heliRig.stage.h] : []);
      if (heliRig?.active) forceSound.heliEvents(heliRig.stage.world.events);
    }
    vehicleRig.update(dt);
    partsRig?.update(dt);
    stepCompanion(frozen ? 0 : dt);
    if (standIn) {
      standIn.update(frozen ? 0 : dt * siSpeed);
      if (standIn.playing) paintSiTr();
      standInBones?.userData.update();
      standInZones?.update();
      standIn.root.visible = !standInGroom;
      for (const s of soldiers) s.fig.group.visible = false;
    }
    if (partsRig?.active) TR.bar?.tick();
    // the workbench on what is on the stage (FEAT-170…179): its item followed, its view, effects and environment
    {
      const key = `${kind}|${benchItem()}`;
      if (key !== benchKey) {
        benchKey = key;
        syncBench();
      }
      bench?.update(frozen ? 0 : dt);
      // (FEAT-316: the objects on the bench at the transport's time, the figure's hands on them: after his pose)
      if (propsStage && globalThis.__rigWorkbenchPanel?.curRig) {
        const P = globalThis.__rigWorkbenchPanel;
        const r = bench?.root?.();
        propsStage.step({ def: P.curRig(), anim: P.propAnim(), t: P.transport.t, fig: selected?.fig && (kind === 'human' || kind === 'squad') && !standInFor ? selected.fig : r ? { group: r, bones: null } : null, clipCarrier: propsWire.clipCarrier(P.propAnim()) });
        // (the look bench's shot: the figure alone, not the objects beside him)
        if (benchShot) for (const h of propsStage.holders.values()) h.group.visible = false;
      }
      // (the workbench's animation transport on with the stage: FEAT-171)
      if (!frozen && globalThis.__rigWorkbenchPanel?.transport?.playing) globalThis.__rigWorkbenchPanel.tickTransport(dt);
      // (FEAT-201: its force clip against the test object, on with the stage)
      if (!frozen && globalThis.__rigWorkbenchPanel?.forcePreview?.playing) globalThis.__rigWorkbenchPanel.tickForces(dt);
    }
    if (A) trSkeleton();
    // (FEAT-197: the figure's traces on the stage: the Splat tool's, the assistant's)
    // (FEAT-476: a map made for his face's marks' blood, the selected figure's: operator/faceMarksFig.js)
    if (selected?.fig && !selected.fig.traces && faceMarksBleed(selected.fig.faceMarks)) attachTraces(selected.fig, { N: Math.max(64, LIVE.traceN || 64) });
    if (selected?.fig?.traces || globalThis.__rigSplat.creature) globalThis.__rigSplat.step(frozen ? 0 : dt);
    // (FEAT-347: tears falling off his chin, operator/faceTears.js: the drops of the stage's own)
    for (const e of soldiers) if (e.fig.tearOut?.length) drainTears(e.fig, (tearDrips ??= new BodyDrips(scene)), scene, 0);
    tearDrips?.update(frozen ? 0 : dt, 800);
    // (FEAT-365: the VFX fixed to his bones or a held prop, their light trails, at the transport's time: rig/vfxStage.js)
    stepRigVfx(scene, people() ? selected?.fig ?? null : null, frozen ? 0 : dt, TR.e ? TR.clock.t : null, { storage: opts.storage, hidden: benchShot });
    viewFit(dt);
    controls.update();
    renderer.render(scene, camera);
    frames++;
    const tn = performance.now();
    acc += tn - t0;
    if (tn - lastShown > 500) {
      const fps = (frames * 1000) / (tn - lastShown);
      const n = Math.round(fps);
      fpsN.textContent = n;
      fpsN.className = n >= 50 ? 'g' : n >= 30 ? 'y' : 'r';
      fpsD.textContent = (1000 / fps).toFixed(1) + ' ms frame · ' + (acc / frames).toFixed(1) + ' ms cpu';
      fpsT.textContent = (renderer.info.render.triangles / 1e6).toFixed(2) + 'M tris · ' + renderer.info.render.calls + ' calls' + (compileStats?.pending ? ' · ' + compileStats.pending + ' compiling' : '');
      hist.push(fps);
      if (hist.length > 40) hist.shift();
      fpsG.clearRect(0, 0, 150, 28);
      fpsG.strokeStyle = 'rgba(201,185,148,.3)';
      fpsG.beginPath();
      fpsG.moveTo(0, 28 - 60 * 0.4);
      fpsG.lineTo(150, 28 - 60 * 0.4);
      fpsG.stroke();
      fpsG.strokeStyle = '#c9b994';
      fpsG.beginPath();
      hist.forEach((v, i) => {
        const x = (i * 150) / 39, y = 28 - Math.min(70, v) * 0.4;
        i ? fpsG.lineTo(x, y) : fpsG.moveTo(x, y);
      });
      fpsG.stroke();
      frames = 0;
      acc = 0;
      lastShown = tn;
    }
  }

  /* ================= show / hide / dispose ================= */
  let shown = false;
  function show() {
    if (shown || disposed) return;
    shown = true;
    TR.live = true;
    TR.startHeld = !qs.get('anim') && !qs.get('play');
    root.hidden = false;
    addEventListener('resize', resize);
    resize();
    clock.update();
    lastShown = performance.now();
    frames = 0;
    acc = 0;
    renderer.setAnimationLoop(frame);
  }
  function hide() {
    if (!shown) return;
    shown = false;
    TR.live = false;
    trDropUnsaved();
    renderer.setAnimationLoop(null);
    removeEventListener('resize', resize);
    root.hidden = true;
  }
  function dispose() {
    offRigged();
    standIn?.dispose();
    companion?.dispose();
    hide();
    closeOverlays(root);
    disposed = true;
    measureTool?.dispose();
    TR.bar?.dispose();
    TR.flow?.dispose();
    TR.skel?.dispose();
    TR.ui?.dispose?.();
    clearInterval(ED?.timer);
    clearTimeout(toast.h);
    for (const e of soldiers) e.dispose();
    vehicleRig.dispose();
    partsRig?.dispose();
    forceSound.stop();
    soldiers.length = 0;
    controls.dispose();
    renderer.dispose();
    if (renderer.domElement?.dataset) renderer.domElement.dataset.released = '1'; // (ui/pageLife.js watchGpuContext: on purpose)
    renderer.forceContextLoss();
    root.innerHTML = '';
    root.classList.remove('rigst');
  }

  // eslint-disable-next-line no-var
  var edReady = true;
  edRefresh();
  return {
    show,
    hide,
    select: selectWhat,
    /** An agent of the library (its name) on the figure, whole: the top bar's picker. */
    selectAgent: (name) => selectWhat({ kind: 'human', agent: name }),
    /** A dog's or an animal's agent on a stand-in of its kind (rig/groomPanel.js; the assistant's showAgent, PLAN3 FT): its groom tab's api, close(). */
    showCreature: (A) => openGroomStandIn(A),
    /** The agent being made (rig/agentPanel.js): agent(), current(), library(), reload(), save(). */
    get agents() {
      return agentUI;
    },
    dispose,
    /** Resolves once the soldiers are sculpted and on the field (asked for: they are sculpted now, if they were not). */
    get ready() {
      needHumans();
      return readyP;
    },
    get shown() {
      return shown;
    },
    soldiers,
    humans: soldiers, // (the same: the human was the soldier)
    /** The dragon's rig (rig/dragon.js), once the dragon has been picked. */
    get dragon() {
      return dragonRig;
    },
    /** The phoenix's rig (rig/phoenix.js), once the phoenix has been picked. */
    get phoenix() {
      return phoenixRig;
    },
    /** The helicopter's rig (rig/heli.js), once it has been picked. */
    get heli() {
      return heliRig;
    },
    /** The car / jet / boat (rig/vehicles.js). */
    vehicles: vehicleRig,
    /** What is on the stage: 'human' | 'squad' | 'dragon' | 'car' | 'jet' | 'boat'. */
    get kind() {
      return kind;
    },
    /** Its programs compiling in the background (render/asyncCompile.js stats: on, pending, compiled, slowest), null when off (?rigAsync=0). */
    get compiling() {
      return compileStats;
    },
    /** Every program its scene has drawn is in and nothing new for ms (true when the background compile is off). */
    compileIdle,
    /** Its view (the assistant's screenshot, camera and recording: editor/assistantStudio.js): renderer, camera, controls, scene. */
    renderer,
    camera,
    controls,
    scene,
    /** The figure selected ({ name, fig, body, looks, … }), or null. */
    get selected() {
      return selected;
    },
    /**
     * The look bench's shot (ui/lookBench.js cleanRigShot): the figure alone, without the Rig's helpers (the selection
     * ring, the IK handles' balls and the bone gizmos, the motion paths and ghosts, the objects on the bench beside him).
     * For the page's bench only: the user's View › Overlays are not changed.
     */
    setBenchShot(on = true) {
      benchShot = !!on;
      if (!benchShot) return;
      ring.visible = false;
      if (ikDrag.object) ikDrag.detach();
      if (boneDrag.object) boneDrag.detach();
      // (the clip editor's balls: hidden at its next frame, stepAnimEdit)
      if (TR.gizmos) (TR.gizmos.visible = false), (TR.gizmos.mark.visible = false);
      if (TR.lines) TR.lines.visible = false;
      for (const h of propsStage?.holders?.values() ?? []) h.group.visible = false;
    },
    get benchShot() {
      return benchShot;
    },
    /** The sculpt mode opened on the selected man (as the Body section's 🗿 Sculpt…): rig/sculptPanel.js's handle. */
    openSculpt: () => agentOpts?.openSculpt?.() ?? null,
    /**
     * (WP-PORTRAIT) The depth of field's lens: { on, fstop, focal (null: the camera's own fov), focus ('auto': the nearest
     * figure's eyes, or m) } merged over it (the look bench's rig shots' dof: ui/lookBench.js). → the lens.
     */
    setLens(o = {}) {
      Object.assign(rigLens, o);
      if (o.focal !== undefined) resize();
      return rigLens;
    },
    /** The lens and what the stage drew with this frame (focus, f-stop, focal, the largest blur; null when off). */
    get lens() {
      return { on: rigLens.on, fstop: rigLens.fstop, focal: rigLens.focal, focus: rigLens.focus, now: sv.dofNow ?? null };
    },
    /** The blueprint view (FEAT-1: the film's blueprint style over this stage's picture) on or off. */
    setBlueprint(on = true) {
      sv.blueprint = !!on;
      return sv.blueprint;
    },
    /** (WP-FACELIGHT, FEAT-358) The stage's light: 'sky' (the game's, the default) or 'studio'. → the name in force. */
    setLighting(name) {
      const n = editorStage().setLighting(name);
      const sel = $('lightSel');
      if (sel) sel.value = n;
      return n;
    },
  };
}
