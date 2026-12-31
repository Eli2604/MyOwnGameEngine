/**
 * The 👥 Groups module's stage (editor/editor.js mounts it as the Rig's and the Story's are): the
 * group picked shown on a small piece of ground in its formation, its members drawn by the world's
 * own renderers (render/enemies.js the men, dogs.js, animals.js the animals and birds, apes.js; the
 * fish as small darts), its home area (a ring or a polygon) and a patrol's route (its posts) drawn
 * on the ground. ▶ Preview plays its behaviour there (ai/groupBehaviour.js: flocking, grazing and
 * moving on, following the leader, the route, fleeing from ⚠ a threat).
 *
 * Its panels (src/editor/groups/panel.js) follow the editor's layout rule: the members in the left dock (＋ Add
 * members by them), the section's panel in the right dock (Formation and Home area as foldable groups under it), the preview's transport in a strip along the bottom between them,
 * the sections in the top bar's second row; the view is framed between the docks.
 *
 *   const st = mountGroups(box, { toolbar, groups(), agents(), save(lib), groupId, onGroup(G), place(G), files });
 *   (files: editor/libraryFileMenu.js, its Export and Import; without it: exportJson(text, name), importJson(take))
 *   st.show(); st.hide(); st.select(id); st.panel
 *
 * WP-GROUPFLOW (FEAT-448): in the Behaviour section the view between the docks is the group's behaviour graph
 * (editor/groups/flowEditor.js), and this stage shrinks to the small arena in its corner (the rules' flow.view size):
 * WP-GROUPGRAPH2: the arena docked below the graph or beside it (never over its nodes), sized at the seam (arenaDock.js).
 * ▶ Preview plays the graph there (ai/groupBehaviour.js stepGroupFlow), its moves drawn as a trail, the nodes that fire
 * lit in the graph; the arena's obstacles (walls, low walls, doors, cover, fires, cars: the strip's palette) put down
 * with a click on its ground, dragged to move (shift-drag turns one), ✕ or Delete taken out; saved with the group.
 * WP-GROUPGRAPH1: a shut door (breached in the run: drawn swung open, the run's copy of the arena) and an enemy (the
 * contact) among them; a squad drill shown (ai/groupFlowPresets.js FLOW_PRESETS[id].arena) is played in its own arena.
 *
 * PLAN3 FY: the camera is the Rig's and the Objects' (render/stageControls.js: left drag turns, right
 * pans, the wheel zooms; framed between the docks open; a right click without a drag: the group's menu,
 * WP-GROUPSUX); members dragged in from the Add members
 * picker land where they are dropped (the nearest place in the formation); a change that keeps the
 * members (spacing, facing, shape, home area) moves the figures drawn instead of building them again,
 * and a burst of changes (a slider dragged) is laid out once a frame.
 *
 * PLAN3 GA: a member's figure dragged onto another's place: the two change places (panel.swapMembers);
 * a group picked: its figures made a few a frame (as many as fit in BUILD_MS, the first ones at once;
 * the men by their own pool) instead of all in one frame. Its programs compile in the background
 * (render/stage.js compileAsync, stand-ins meanwhile; ?groupsAsync=0: the driver's, the page waiting:
 * WP-FIX13). st.timing: what the last group
 * built cost (ms: its world, its figures made and drawn, the first frames).
 */
import * as THREE from 'three';
import { mountGroupsPanel } from './panel.js';
import { previewWorld, stepGroupFlow } from '../../ai/groupBehaviour.js';
import { newFlowRun, flowOf } from '../../ai/groupFlow.js';
import { FLOW_PRESETS } from '../../ai/groupFlowPresets.js';
import { ARENA_KINDS, boxOf } from '../../ai/groupArena.js';
import FLOW_RULES from '../../files/rules/groupFlow.json' with { type: 'json' };
import { loadDock, applyDock, arenaBox, mountArenaSplit } from './arenaDock.js';
import { moraleLabel } from '../../ai/groupMorale.js';
import { homePolygon } from '../../ai/groups.js';
import { EnemyRenderer } from '../../render/enemies.js';
import { DogRenderer } from '../../render/dogs.js';
import { AnimalRenderer } from '../../render/animals.js';
import { ApeRenderer } from '../../render/apes.js';
import { SEA_SPECIES } from '../../files/creatures.js';
import { DOCK_CSS, DOCK_CSS_FOLD, DOCK_CSS_FOLD_R, RIG_LAYOUT } from '../../rig/layout.js';
import { stageOrbit, frameBetweenDocks } from '../../render/stageControls.js';
import { placeMembers } from '../../ai/groups.js';
import { editorStage } from '../../render/stage.js';
import { mat, matUnique } from '../../render/materials.js';
import SHADER_RULES from '../../files/rules/shaderCompile.json' with { type: 'json' };
import UX from '../../files/rules/groupsUx.json' with { type: 'json' };

/** A frame's time for making a new group's figures (ms): the others the next frames. */
export const BUILD_MS = 12;
/** The members' arrays made a few a frame (the first n of each; the men's figures are made a few a frame by their own pool, render/figurePool.js). */
const DRAWN = ['dogs', 'animals', 'apes'];

const CSS = `
.grpst{${DOCK_CSS};background:#15181a;overflow:hidden}
.grpst.dockLOff{${DOCK_CSS_FOLD}}
.grpst.dockROff{${DOCK_CSS_FOLD_R}}
.grpst canvas.grp-view.dropping{outline:2px dashed var(--accent);outline-offset:-6px}
.grpst canvas.grp-view{position:absolute;inset:0;width:100%;height:100%;display:block}
.grpst .grp-strip{position:absolute;left:var(--dockL);right:var(--dockR);bottom:var(--dockB,8px);display:flex;flex-wrap:wrap;justify-content:center;gap:8px;z-index:12;pointer-events:none}
.grpst .grp-strip>*{pointer-events:auto}
.grpst .grp-strip[hidden]{display:none}
.grpst .grp-strip button{background:rgba(18,18,22,.85);color:#eceae6;border:1px solid rgba(255,255,255,.15);border-radius:6px;padding:6px 12px;font:13px system-ui,sans-serif;cursor:pointer}
.grpst .grp-strip button.on{border-color:var(--accent);background:color-mix(in srgb,var(--accent) 25%,transparent)}
.grpst .ed-props{right:8px;width:${RIG_LAYOUT.props - 16}px;max-height:calc(100vh - var(--bar-h) - 24px);overflow-y:auto;padding:8px;color:#eceae6;font:12.5px/1.4 system-ui,sans-serif}
.grpst .ed-props .lab{font-weight:600;color:var(--accent);margin:10px 0 4px}
.grpst .ed-props .lab:first-child{margin-top:0}
.grpst .ed-props .sub{color:#a9a6a0;font-size:11.5px;margin:6px 0 2px}
.grpst .ed-props label.gf{display:grid;grid-template-columns:1fr 1.2fr;gap:6px;align-items:center;margin:3px 0}
.grpst .ed-props label.sl{display:grid;grid-template-columns:1fr 1fr 40px;gap:6px;align-items:center;margin:3px 0}
.grpst .ed-props label.ck{display:block;margin:4px 0}
.grpst .ed-props .row{display:flex;gap:4px;align-items:center;margin:3px 0}
.grpst .ed-props .row input[type=number]{width:58px}
.grpst .ed-props input,.grpst .ed-props select,.grpst .ed-props textarea{background:#2a2c30;color:#eceae6;border:0;border-radius:4px;padding:3px 5px;font:inherit;min-width:0}
.grpst .ed-props .grid{display:grid;grid-template-columns:1fr 1fr;gap:4px}
.grpst .ed-props button{background:#2a2c30;color:#eceae6;border:0;border-radius:4px;padding:4px 8px;font:inherit;cursor:pointer;text-align:left}
.grpst .ed-props button.on{background:color-mix(in srgb,var(--accent) 25%,transparent);box-shadow:inset 0 0 0 1px var(--accent)}
.grpst .ed-props button.big{background:var(--accent);color:#1a1208;font-weight:600;width:100%;text-align:center;margin:6px 0}
.grpst .ed-props .hint,.grpst .ed-outliner .hint{color:#a9a6a0;font-size:11.5px}
.grpst .ed-outliner .list button.leader{color:#ffd27a}
.grpst .ed-outliner .grp-status{color:#9ccc65;font-size:11.5px}
.grpst .grp-pal .mtiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(${UX.picker.tileMinPx}px,1fr));gap:4px;margin:2px 0 6px}
.grpst .ed-outliner .grp-add{display:block;width:100%;margin:2px 0 6px;padding:5px 8px;background:#2a2c30;color:#eceae6;border:1px solid rgba(255,255,255,.12);border-radius:5px;font:inherit;cursor:pointer;text-align:center}
.grpst .ed-outliner .grp-add:hover,.grpst .ed-outliner .grp-add.on{border-color:var(--accent)}
.grpst .ed-outliner .grp-picker{margin:6px 0;padding:6px;border:1px solid rgba(255,255,255,.1);border-radius:6px;max-height:${UX.picker.maxHeightVh}vh;overflow-y:auto}
.grpst .ed-outliner .grp-picker input[type=search]{width:100%;box-sizing:border-box;margin:0 0 4px;background:#2a2c30;color:#eceae6;border:0;border-radius:4px;padding:3px 5px;font:inherit}
.grpst .ed-outliner .grp-picker button{background:#2a2c30;color:#eceae6;border:0;border-radius:4px;padding:4px 8px;font:inherit;cursor:pointer}
.grpst .ed-props .grp-fold{margin-top:10px;border-top:1px solid rgba(255,255,255,.08);padding-top:6px}
.grpst .ed-props .grp-fold-head{margin:0 0 4px;font-size:12.5px;color:var(--accent);cursor:pointer}
.grpst .grp-pal .mtile{display:flex;flex-direction:column;align-items:center;gap:2px;padding:6px 4px!important;text-align:center!important;cursor:grab;border:1px solid rgba(255,255,255,.08)!important}
.grpst .grp-pal .mtile:hover{border-color:var(--accent)!important}
.grpst .grp-pal .mtile .ic{font-size:20px;line-height:1}
.grpst .grp-pal .mtile .nm{font-size:11px;line-height:1.2;overflow:hidden;text-overflow:ellipsis;max-width:100%;white-space:nowrap}
.grpst .grp-pal h5{margin:8px 0 3px;font-size:11.5px;color:#a9a6a0;font-weight:600}
.grpst .grp-pal h5 .n{font-weight:400;opacity:.7}
.grpst .ed-props input[type=search]{width:100%;box-sizing:border-box;margin:2px 0 4px}
.grpst .ed-outliner .grp-drop{min-height:60px;border-radius:6px}
.grpst .ed-outliner .grp-drop.over{outline:2px dashed var(--accent);outline-offset:2px}
.grpst .ed-outliner .ftree .trow{gap:3px}
.grpst .ed-outliner .ftree .trow[draggable=true]{cursor:grab}
.grpst .ed-outliner .ftree .times{color:#a9a6a0;font-size:11px}
.grpst .ed-outliner .ftree input.cnt{width:46px;background:#2a2c30;color:#eceae6;border:0;border-radius:4px;padding:2px 4px;font:inherit;font-size:11px}
.grpst .ed-outliner .ftree button.tlabel.leader{color:#ffd27a}
#modebar .grpTabs{display:flex;gap:4px}
.grpst .grp-flow{position:absolute;left:var(--dockL);right:var(--dockR);top:8px;bottom:calc(var(--dockB,8px) + 48px);display:flex;flex-direction:column;z-index:5;background:#1b1f23;border:1px solid rgba(255,255,255,.1);border-radius:8px;overflow:hidden;color:#eceae6;font:12px/1.35 system-ui,sans-serif}
.grpst .grp-flow[hidden]{display:none}
.grpst[data-section="behaviour"][data-arena-dock="below"] .grp-flow{bottom:calc(var(--dockB,8px) + 48px + var(--arenaSize,${FLOW_RULES.flow.view.h}px) + var(--arenaGap,8px))}
.grpst[data-section="behaviour"][data-arena-dock="beside"] .grp-flow{right:calc(var(--dockR) + var(--arenaSize,${FLOW_RULES.flow.view.w}px) + var(--arenaGap,8px))}
.grpst[data-section="behaviour"] canvas.grp-view{inset:auto;z-index:6;box-sizing:border-box;border:1px solid rgba(255,255,255,.25);border-radius:6px}
.grpst[data-section="behaviour"][data-arena-dock="below"] canvas.grp-view{left:var(--dockL);bottom:calc(var(--dockB,8px) + 48px)}
.grpst[data-section="behaviour"][data-arena-dock="beside"] canvas.grp-view{right:var(--dockR);top:8px}
.grpst .grp-arenaSplit{display:none;position:absolute;z-index:7;align-items:center;justify-content:center;border-radius:4px;touch-action:none}
.grpst .grp-arenaSplit:hover,.grpst .grp-arenaSplit.on{background:rgba(197,138,249,.35)}
.grpst[data-section="behaviour"] .grp-arenaSplit{display:flex}
.grpst[data-arena-dock="below"] .grp-arenaSplit{left:var(--dockL);right:var(--dockR);height:var(--arenaGap,8px);bottom:calc(var(--dockB,8px) + 48px + var(--arenaSize,${FLOW_RULES.flow.view.h}px));cursor:row-resize}
.grpst[data-arena-dock="beside"] .grp-arenaSplit{top:8px;bottom:calc(var(--dockB,8px) + 48px);width:var(--arenaGap,8px);right:calc(var(--dockR) + var(--arenaSize,${FLOW_RULES.flow.view.w}px));cursor:col-resize}
.grpst .grp-arenaSplit button{padding:0 5px;height:16px;font-size:11px;line-height:1;background:#2a2c30;color:#eceae6;border:1px solid rgba(255,255,255,.2);border-radius:3px;cursor:pointer}
.grpst .grp-flowBar,.grpst .grp-flowEdge{display:flex;flex-wrap:wrap;gap:4px;align-items:center;padding:5px 6px;border-bottom:1px solid rgba(255,255,255,.08)}
.grpst .grp-flowEdge:empty{display:none}
.grpst .grp-flow button,.grpst .grp-flow select,.grpst .grp-flow input{background:#2a2c30;color:#eceae6;border:0;border-radius:4px;padding:3px 6px;font:inherit}
.grpst .grp-flowGraph{flex:1;overflow:auto;position:relative}
.grpst .grp-flowNote{padding:3px 8px;color:#a9a6a0;font-size:11.5px;border-top:1px solid rgba(255,255,255,.08)}
.grpst .grp-flowNote.bad{color:#e8c05a}
.grpst .grp-ff{display:flex;gap:3px;align-items:center;width:100%}
.grpst .grp-ff>span{min-width:46px;color:#a9a6a0;font-size:10.5px}
.grpst .grp-xz{display:flex;gap:2px}
.grpst .grp-xz input{width:52px!important}
.grpst .nodeGraph .ngLink{fill:none;stroke:#c58af9;stroke-width:2;stroke-dasharray:6 4;cursor:pointer;pointer-events:stroke}
.grpst .nodeGraph .ngLink.ngLit{stroke:#ffd27a;stroke-width:3.5}
.grpst .nodeGraph .ngLinkLabel{fill:#d9c2f5;font:11px system-ui,sans-serif;cursor:pointer}
.grpst .nodeGraph .ngLinkBtn{padding:0 4px!important;font-size:11px}
.grpst .nodeGraph .ngLinking{box-shadow:0 0 0 2px #c58af9}
.grpst .nodeGraph .ngSel{outline:2px solid var(--accent);outline-offset:1px}
.grpst .nodeGraph .ngLit{box-shadow:0 0 0 3px #ffd27a,0 0 14px #ffd27a}
.grpst .nodeGraph .ngCurrent{background:rgba(70,40,100,.95)}
.grpst .grp-flowEd.readOnly .ngNode{opacity:.92}
.grpst .grp-arenaBar{display:flex;flex-wrap:wrap;gap:4px;align-items:center}
#modebar .grp-read{padding:0 8px;font:11px/1.2 ui-monospace,monospace;color:#a9a6a0;white-space:nowrap}
`;

/**
 * Whether the stage's programs compile in the background (WP-FIX13): the rules' groups.asyncCompile (on), ?groupsAsync=0
 * or 1 for one visit. search: the page's query string.
 */
export function groupsAsyncOn(search = '') {
  const q = /[?&]groupsAsync=([01])/.exec(search ?? '');
  return q ? q[1] === '1' : SHADER_RULES.groups?.asyncCompile !== false;
}

/** The world's renderers for a group's members (the men, the dogs, the animals and birds, the apes), under parent. */
export function groupRenderers(parent) {
  return { men: new EnemyRenderer(parent, null), dogs: new DogRenderer(parent), animals: new AnimalRenderer(parent), apes: new ApeRenderer(parent) };
}
/** The members of the preview's world W (ai/groupBehaviour.js previewWorld) drawn by them, dt s on, seen from cam. */
export function drawGroupMembers(R, W, dt, cam) {
  W.time ??= 0;
  R.men.update(W, W.time);
  R.dogs.update(W, W.time, dt);
  R.animals.update(W, W.time, dt, cam);
  R.apes.update(W, W.time, dt, cam);
}

export function mountGroups(root, opts = {}) {
  root.classList.add('grpst');
  if (!document.getElementById('grpst-css')) {
    const st = document.createElement('style');
    st.id = 'grpst-css';
    st.textContent = CSS;
    document.head.append(st);
  }
  const canvas = document.createElement('canvas');
  canvas.className = 'grp-view';
  root.append(canvas);
  // (WP-GROUPGRAPH2: in the Behaviour section the arena docked below the graph or beside it, never over it; its seam
  // dragged to size it, ⇄ to swap: editor/groups/arenaDock.js)
  let arenaDock = loadDock();
  applyDock(root, arenaDock);
  mountArenaSplit(root, { get: () => arenaDock, set: (s) => (arenaDock = s), onChange: () => shown && resize() });

  /* ---------------- the view ---------------- */
  // drawn by the editor's one stage (render/stage.js): its studio's light, the world's exposure and grade
  const sv = editorStage().view({ canvas, shadow: { half: 45, near: 1, far: 160, at: [0, 0, 0] } });
  const renderer = sv.renderer;
  const scene = new THREE.Scene();
  // (its new programs compiled in the background, stand-ins meanwhile (render/stage.js compileAsync): compiled
  // as three does, each when first drawn, a fresh profile's first group froze the page for minutes in the first
  // query of each program (the lead's headless Edge on /?mode=groups: no answer in 120 s, WP-FIX13; the Rig's
  // the same, WP-RIGLOAD). ?groupsAsync=0: the old way. ?groupSlices=0: every figure made at once, to compare)
  const QS = globalThis.location?.search ?? '';
  const acStats = groupsAsyncOn(QS) ? editorStage().compileAsync?.(scene) ?? null : null;
  const slices = !/[?&]groupSlices=0/.test(QS);
  scene.background = new THREE.Color(0x9fb4c4);
  scene.fog = new THREE.Fog(0x9fb4c4, 90, 260);
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 600);
  camera.position.set(18, 16, 26);
  // (the stages' one orbit: the Rig's, the Objects'; render/stageControls.js)
  const controls = stageOrbit(camera, renderer.domElement, { min: 2, max: 260 });
  // the ground: a meadow (the sea for a school: water over sand)
  // (one of its own: its colour turns to sand for a school, below)
  const groundMat = matUnique('foliage', { color: 0x5f7a3e, rough: 0.95, maps: false });
  const ground = new THREE.Mesh(new THREE.CircleGeometry(220, 64), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
  const water = new THREE.Mesh(new THREE.CircleGeometry(220, 64), new THREE.MeshStandardMaterial({ color: 0x1f5d7a, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.55 }));
  water.rotation.x = -Math.PI / 2;
  water.position.y = 3.2;
  water.visible = false;
  scene.add(water);
  const grid = new THREE.GridHelper(120, 60, 0x2c3a20, 0x46592f);
  grid.position.y = 0.01;
  grid.material.transparent = true;
  grid.material.opacity = 0.35;
  scene.add(grid);
  // the home area, the route, the threat
  const marks = new THREE.Group();
  scene.add(marks);
  const threatMark = new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.8, 12), mat('plastic', { color: 0xd8432e, rough: 1, emissive: 0x501008 }));
  threatMark.visible = false;
  scene.add(threatMark);
  // (WP-GROUPFLOW) the arena's obstacles, the moves' trail, the one picked
  const arenaG = new THREE.Group();
  scene.add(arenaG);
  const arenaMats = Object.fromEntries(Object.entries(ARENA_KINDS).map(([k, K]) => [k, mat('plasticMatte', { color: K.colour, rough: 0.8, maps: false, ...(K.fire ? { emissive: K.colour, emissiveIntensity: 0.8 } : {}), ...(K.door && !K.shut ? { transparent: true, opacity: 0.45 } : {}) })]));
  let pickBox = null;
  const trailMat = new THREE.LineBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.85 });
  let trail = null, trailPts = [], trailT = 0;
  let presetFlow = null; // (a read-only graph of the city's shown: the preview plays it)
  let presetArena = null; // (WP-GROUPGRAPH1: a squad drill's own arena, shown and played with it)
  let arenaSeen = 0; // (the run's arena changes drawn: a door breached)
  const arenaOf = (G) => presetArena ?? G?.arena ?? null;
  // the members: the world's renderers
  const figures = new THREE.Group();
  scene.add(figures);
  const R = groupRenderers(figures);
  // the fish: small darts, each its species' colours
  let fishMesh = null;

  let W = null;
  let playing = false;
  let shown = false;
  let raf = 0;
  let last = 0;
  let fitted = null;
  let panel = null;
  let failed = false;
  let timing = null, measure = 0; // (st.timing: the last group built, ms: its world, its figures made and drawn, the first frames)
  const now = () => globalThis.performance?.now?.() ?? Date.now();
  let afterBuild = null;
  let made = Infinity, toMake = 0; // (a new group's figures: how many of each kind made so far, of how many)
  /**
   * The preview's world as the renderers see it: the first n members of each kind (the others not made
   * yet), all of them once n is past them. One for each world built (a renderer keeps its figures for
   * the world it is given: the men's pool is made anew for another).
   */
  let seenW = null, seenOf = null;
  const sliceOf = (W, n) => {
    if (seenOf !== W) ((seenOf = W), (seenW = Object.create(W)));
    for (const k of DRAWN) {
      if (!W[k]) continue;
      if (n < W[k].length) seenW[k] = W[k].slice(0, n);
      else delete seenW[k];
    }
    return seenW;
  }; // (the member picked: its ring at its place again)

  const lineOf = (pts, color, y = 0.06, closed = true) => {
    const P = pts.map(([x, z]) => new THREE.Vector3(x, y, z));
    if (closed && P.length) P.push(P[0].clone());
    return new THREE.Line(new THREE.BufferGeometry().setFromPoints(P), new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.9 }));
  };
  function drawMarks(G) {
    for (const c of [...marks.children]) {
      marks.remove(c);
      c.geometry?.dispose();
      c.material?.dispose();
    }
    if (!G) return;
    const ring = G.home.shape === 'radius' ? Array.from({ length: 64 }, (_, k) => [Math.sin((k / 64) * Math.PI * 2) * G.home.r, Math.cos((k / 64) * Math.PI * 2) * G.home.r]) : homePolygon(G.home);
    marks.add(lineOf(ring, 0xffd54a));
    const route = G.behaviour.mode === 'patrol' ? G.behaviour.route : [];
    if (route.length) {
      marks.add(lineOf(route.map((q) => [q.x, q.z]), 0x4fc3ff, 0.08, G.behaviour.order === 'loop'));
      for (const q of route) {
        const m = new THREE.Mesh(q.post ? new THREE.CylinderGeometry(0.35, 0.35, 1.2, 12) : new THREE.SphereGeometry(0.25, 12, 8), mat('plastic', { color: q.post ? 0xff8a3d : 0x4fc3ff, rough: 1 }));
        m.position.set(q.x, q.post ? 0.6 : 0.25, q.z);
        marks.add(m);
      }
    }
    if (G.behaviour.mode === 'tactics') {
      const t = G.behaviour.threat;
      marks.add(lineOf([[0, 0], t], 0xd8432e, 0.07, false));
    }
  }
  function buildFish() {
    if (fishMesh) {
      figures.remove(fishMesh);
      fishMesh.geometry.dispose();
      fishMesh.material.dispose();
      fishMesh = null;
    }
    const F = W?.fish ?? [];
    if (!F.length) return;
    const S = SEA_SPECIES[F[0].species] ?? SEA_SPECIES.sardine;
    const L = S.length ?? 0.2;
    const geo = new THREE.ConeGeometry(L * 0.18, L, 6);
    geo.rotateX(Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({ color: new THREE.Color(...(S.back ?? [0.2, 0.3, 0.4])), metalness: 0.6, roughness: 0.3, emissive: new THREE.Color(...(S.stripe ?? [0, 0, 0])).multiplyScalar(0.15) });
    fishMesh = new THREE.InstancedMesh(geo, mat, F.length);
    figures.add(fishMesh);
  }
  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1);
  function drawFish() {
    if (!fishMesh) return;
    W.fish.forEach((f, k) => {
      E.set(0, f.yaw, 0);
      Q.setFromEuler(E);
      M4.compose(V.set(f.p[0], f.p[1], f.p[2]), Q, ONE);
      fishMesh.setMatrixAt(k, M4);
    });
    fishMesh.instanceMatrix.needsUpdate = true;
  }

  /** The arena's obstacles drawn (WP-GROUPFLOW): a box each (a fire: a cone and its fear ring), the one picked boxed. */
  function drawArena(G) {
    for (const c of [...arenaG.children]) {
      arenaG.remove(c);
      c.geometry?.dispose();
      if (c.isLine) c.material?.dispose(); // (the fear rings' own; the boxes' are the kinds', kept)
    }
    if (pickBox) (scene.remove(pickBox), pickBox.geometry.dispose(), (pickBox = null));
    for (const o of arenaOf(G)?.obstacles ?? []) {
      const B = boxOf(o);
      // (WP-GROUPGRAPH1: a shut door breached in the run: swung open on its hinge)
      if (B.K.shut && W?.opened?.has(o.id)) {
        const leaf = new THREE.Mesh(new THREE.BoxGeometry(B.hd * 2, B.h, B.hw * 2), arenaMats[o.kind]);
        const lx = -B.hw + B.hd, lz = -B.hw;
        leaf.position.set(o.x + lx * B.c + lz * B.s, B.h / 2, o.z - lx * B.s + lz * B.c);
        leaf.rotation.y = (o.yaw * Math.PI) / 180;
        leaf.castShadow = leaf.receiveShadow = true;
        leaf.userData.obstacle = o.id;
        arenaG.add(leaf);
        continue;
      }
      const mesh = B.K.fire ? new THREE.Mesh(new THREE.ConeGeometry(B.K.radius, B.h, 10), arenaMats[o.kind]) : new THREE.Mesh(new THREE.BoxGeometry(B.hw * 2, B.h, B.hd * 2), arenaMats[o.kind]);
      mesh.position.set(o.x, B.h / 2, o.z);
      mesh.rotation.y = (o.yaw * Math.PI) / 180;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.userData.obstacle = o.id;
      arenaG.add(mesh);
      if (B.K.fire) {
        const ring = lineOf(Array.from({ length: 33 }, (_, k) => [o.x + Math.sin((k / 32) * Math.PI * 2) * B.K.fear, o.z + Math.cos((k / 32) * Math.PI * 2) * B.K.fear]), B.K.colour, 0.07, false);
        ring.userData.obstacle = o.id;
        arenaG.add(ring);
      }
      if (panel?.arenaPicked?.() === o.id) {
        pickBox = new THREE.BoxHelper(mesh, 0xffb347);
        scene.add(pickBox);
      }
    }
  }
  /** The moves the group takes: its centre's way, a line on the ground (the rules' flow.trail). */
  function drawTrail(reset = false) {
    if (reset) trailPts = [];
    if (trail) (scene.remove(trail), trail.geometry.dispose(), (trail = null));
    if (trailPts.length < 2) return;
    trail = new THREE.Line(new THREE.BufferGeometry().setFromPoints(trailPts.map(([x, z]) => new THREE.Vector3(x, 0.09, z))), trailMat);
    scene.add(trail);
  }
  /** The graph the preview plays: a city's shown read-only, else the group's own (or the one made from its behaviour). */
  const runOf = (W) => (W.flow ??= newFlowRun(presetFlow ?? flowOf(W.group), { seed: 1 }));
  const small = () => root.dataset.section === 'behaviour';

  /** What the figures drawn depend on (a change of anything else only moves them). */
  const castOf = (G) => (G ? JSON.stringify([G.id, G.kind, G.side, G.members]) : '');
  let cast = '';
  /** The same members in their new places (spacing, facing, shape): the figures kept, moved. → done. */
  function relayout(G) {
    if (!W || !G || castOf(G) !== cast || W.fish.length || W.apes.length) return false;
    const L = placeMembers(G, opts.agents?.() ?? []);
    if (L.length !== W.members.length) return false;
    W.group = G;
    W.members.forEach((m, k) => {
      const q = L[k].slot;
      if (!q) return;
      m.p = q.slice();
      m.slot = q.slice();
      m.home = q.slice();
      m.vel = [0, 0, 0];
      m.speed = 0;
    });
    W.threat = null;
    W.time = 0;
    // (WP-GROUPFLOW: its graph from its start again, its arena as it is now; WP-GROUPGRAPH1: a drill's own, its doors shut again)
    W.arena = arenaOf(G);
    W.opened = null;
    W._drill = null;
    W._arrived = null;
    arenaSeen = 0;
    W.flow = null;
    W.directive = null;
    for (const m of W.members) m.task = null;
    drawArena(G);
    drawTrail(true);
    drawMarks(G);
    threatMark.visible = false;
    playing = false;
    panel?.el.strip.querySelector('[data-id="grpPlay"]')?.classList.remove('on');
    fit(G);
    afterBuild?.();
    return true;
  }
  /** A change: laid out at the next frame (a slider's burst of changes: once). */
  let pending = null, pendRaf = 0;
  function changed(G) {
    pending = G;
    if (pendRaf) return;
    const go = () => {
      pendRaf = 0;
      const g = pending;
      pending = null;
      rebuild(g);
    };
    pendRaf = shown && typeof requestAnimationFrame === 'function' ? requestAnimationFrame(go) : (go(), 0);
  }
  /** The group laid out again (a change in a section): in formation, the preview stopped. */
  function rebuild(G) {
    if (relayout(G)) return void frame(0);
    const t0 = now();
    cast = castOf(G);
    W = G ? previewWorld(G, opts.agents?.() ?? []) : null;
    if (W && presetArena) W.arena = presetArena;
    arenaSeen = 0;
    timing = { group: G?.id ?? null, world: 0, draw: 0, render: 0, frames: [], built: [], all: 0, allAt: null, t0 };
    timing.world = +(now() - t0).toFixed(1);
    measure = 6;
    // (the figures made a few a frame: none yet)
    made = slices ? 1 : Infinity;
    toMake = W ? Math.max(0, ...DRAWN.map((k) => W[k]?.length ?? 0)) : 0;
    if (!slices) made = toMake;
    timing.all = toMake;
    // (a school in the water)
    const wet = !!W?.fish.length;
    water.visible = wet;
    groundMat.color.set(wet ? 0xc9b98a : 0x5f7a3e);
    if (W) for (const f of W.fish) f.p[1] += 0.6;
    buildFish();
    drawArena(G);
    drawTrail(true);
    drawMarks(G);
    threatMark.visible = false;
    playing = false;
    panel?.el.strip.querySelector('[data-id="grpPlay"]')?.classList.remove('on');
    fit(G);
    frame(0);
    afterBuild?.();
  }
  /** The camera to see the group and its home area (once per group, and when its area changes size). */
  function fit(G) {
    if (!G) return;
    const r = Math.min(80, Math.max(8, G.home.shape === 'radius' ? G.home.r * 0.6 : 20));
    const key = `${G.id}:${Math.round(r)}`;
    if (fitted === key) return;
    fitted = key;
    const air = G.kind === 'flock' ? 6 : 0;
    controls.target.set(0, 1 + air, 0);
    camera.position.set(r * 0.9, r * 0.75 + air, r * 1.2);
    controls.update();
  }
  function resize() {
    // (WP-GROUPFLOW: in the Behaviour section the small arena; WP-GROUPGRAPH2: docked below the graph (its width) or beside it
    // (its height), its size the dock's: editor/groups/arenaDock.js)
    const sm = small();
    const fb = sm ? panel?.el.flow : null;
    const box = sm ? arenaBox(arenaDock, { w: fb?.clientWidth ?? 0, h: fb?.clientHeight ?? 0 }) : null;
    const w = sm ? box.w : root.clientWidth || innerWidth, h = sm ? box.h : root.clientHeight || innerHeight - RIG_LAYOUT.bar;
    sv.setSize(w, h);
    camera.aspect = w / h;
    if (sm) return void (camera.clearViewOffset(), camera.updateProjectionMatrix());
    // (framed between the docks: the left's outliner, the right's properties)
    // (a dock folded to its tab gives the view its room: render/stageControls.js)
    if (panel) frameBetweenDocks(camera, root, [panel.el.list, panel.el.props], w, h);
    else camera.updateProjectionMatrix();
  }
  function frame(dt) {
    if (W && playing) {
      // (in small steps: a flock of sixty stays smooth)
      const n = Math.max(1, Math.ceil(dt / 0.034));
      // (WP-GROUPFLOW: its graph stepped, then its behaviour as the graph says)
      const F = runOf(W);
      for (let k = 0; k < n; k++) stepGroupFlow(W, dt / n, F);
      // (WP-GROUPGRAPH1: a door breached: drawn open)
      if ((W.arenaChanged ?? 0) !== arenaSeen) ((arenaSeen = W.arenaChanged ?? 0), drawArena(panel.group()));
      const mr = root.querySelector('[data-id="grpMoraleRead"]');
      const stage = F.flow.stages.find((q) => q.id === F.stage);
      if (mr) mr.textContent = [W.morale ? `Morale ${moraleLabel(W.morale)}` : '', stage ? `Stage: ${stage.name} · ${F.directive.kind}` : ''].filter(Boolean).join(' · ');
      if (small()) panel.flow.mark(F);
      // (its moves: the centre's way)
      trailT += dt;
      if (trailT >= FLOW_RULES.flow.trail.every) {
        trailT = 0;
        const M = W.members.filter((m) => !m.dead);
        if (M.length) {
          trailPts.push([M.reduce((a, m) => a + m.p[0], 0) / M.length, M.reduce((a, m) => a + m.p[2], 0) / M.length]);
          if (trailPts.length > FLOW_RULES.flow.trail.points) trailPts.shift();
          drawTrail();
        }
      }
    }
    if (W) {
      // (a renderer that fails is said once, not every frame, and stops neither the panel nor the view)
      const t0 = now();
      // (a group just built: its first figures now, more each frame while the frame has time for them)
      const V = sliceOf(W, made);
      try {
        drawGroupMembers(R, V, dt, camera.position);
      } catch (err) {
        if (!failed) console.error('Groups: the preview could not draw the group:', err);
        failed = true;
      }
      drawFish();
      const took = now() - t0;
      if (measure) timing.draw += +took.toFixed(1);
      if (made < toMake) {
        timing?.built.push([made, +took.toFixed(1)]);
        // (twice as many next frame while there is time; one more at least)
        made = Math.min(toMake, took < BUILD_MS / 2 ? made * 2 : took < BUILD_MS ? made + Math.max(1, made >> 1) : made + 1);
        if (made >= toMake && timing) timing.allAt = +(now() - timing.t0).toFixed(0);
      }
      if (W.threat) {
        threatMark.visible = true;
        threatMark.position.set(W.threat[0], 0.9, W.threat[1]);
      }
    }
    controls.update();
    const t1 = measure ? now() : 0;
    renderer.render(scene, camera);
    if (measure) {
      // (the first frames after a group is built: what its figures cost to make and to draw the first time)
      const ms = +(now() - t1).toFixed(1);
      if (timing.frames.length === 0) timing.render = ms;
      timing.frames.push(ms);
      measure--;
    }
  }
  function loop(t) {
    if (!shown) return;
    raf = requestAnimationFrame(loop);
    const dt = last ? Math.min(0.1, (t - last) / 1000) : 0;
    last = t;
    frame(dt);
  }

  panel = mountGroupsPanel(root, {
    ...opts,
    onChange: (G) => changed(G),
    // (WP-GROUPFLOW) the section shown: the small arena or the whole view; a city's graph shown: the preview plays it
    onSection: (k) => (opts.onSection?.(k), shown && resize()),
    onFlowPreset: (id) => {
      presetFlow = id ? FLOW_PRESETS[id]?.make() ?? null : null;
      // (WP-GROUPGRAPH1: a squad drill: played in its own arena; another: the group's own again; from the start)
      presetArena = id ? FLOW_PRESETS[id]?.arena?.() ?? null : null;
      if (W && panel) relayout(panel.group()) || rebuild(panel.group());
    },
    // (a dock folded or shown: the view framed again)
    onLayout: () => shown && resize(),
    preview: {
      play: () => {
        playing = !playing;
        panel.el.strip.querySelector('[data-id="grpPlay"]')?.classList.toggle('on', playing);
      },
      pause: () => {
        playing = false;
        panel.el.strip.querySelector('[data-id="grpPlay"]')?.classList.remove('on');
      },
      reset: () => rebuild(panel.group()),
      // (a threat at the edge of the group, coming in: do they flee?)
      threat: () => {
        if (!W) return;
        const G = W.group;
        const d = Math.max(4, G.behaviour.flee.at * 0.6);
        W.threat = W.threat ? null : [d * 0.6, d];
        threatMark.visible = !!W.threat;
        playing = true;
        panel.el.strip.querySelector('[data-id="grpPlay"]')?.classList.add('on');
      },
    },
  });
  addEventListener('resize', resize);
  // a member dragged in from the Add members picker (editor/groups/panel.js): where it lands on the ground (or the water), the nearest place in the formation
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), hit = new THREE.Vector3();
  const groundAt = (e) => {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const y = water.visible ? water.position.y : 0;
    return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), hit) ? [hit.x, hit.z] : null;
  };
  canvas.addEventListener('dragover', (e) => {
    if (!panel.dragging()) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    canvas.classList.add('dropping');
  });
  canvas.addEventListener('dragleave', () => canvas.classList.remove('dropping'));
  canvas.addEventListener('drop', (e) => {
    canvas.classList.remove('dropping');
    const m = panel.dragging(e);
    if (!m) return;
    e.preventDefault();
    panel.addMember(m, groundAt(e));
  });
  // a member's figure picked on the stage and dragged onto another's place in the formation: the two
  // change places (PLAN3 GA: one undo step, the members' list follows); a click picks it (lit in the
  // list: Delete takes it out). Picked by its place on the screen (its feet and its middle), so a
  // flock aloft is picked as a herd is; not while the preview plays (they are not in their places).
  const P3 = new THREE.Vector3();
  const ringOf = (color) => {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.75, 32), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthTest: false, side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2;
    m.renderOrder = 10;
    m.visible = false;
    scene.add(m);
    return m;
  };
  const pickRing = ringOf(0xffb347), dropRing = ringOf(0x4fc3ff);
  const showRing = (m, s) => {
    m.visible = !!s;
    if (s) m.position.set(s[0], (s[1] ?? 0) + 0.06, s[2]);
  };
  /** The places of the members in the formation now (the ones drawn there: not a school's fish, a troop's apes, a vehicle): [{ k, slot }]. */
  let slotsKept = { key: '', S: [] };
  const slotsNow = () => {
    const G = panel.group();
    if (!G) return [];
    const key = castOf(G) + JSON.stringify(G.formation);
    if (slotsKept.key !== key)
      slotsKept = {
        key,
        S: placeMembers(G, opts.agents?.() ?? [])
          .map((m, k) => ({ k, slot: m.as === 'fish' || m.as === 'ape' || m.as === 'vehicle' ? null : m.slot }))
          .filter((q) => q.slot),
      };
    return slotsKept.S;
  };
  /** The member under a point of the window (within px of its feet or its middle on the screen), or null. */
  const slotAt = (e, S, px = 26) => {
    const r = canvas.getBoundingClientRect();
    let best = null, bd = px;
    for (const q of S)
      for (const up of [0.1, 0.9]) {
        P3.set(q.slot[0], (q.slot[1] ?? 0) + up, q.slot[2]).project(camera);
        if (P3.z > 1) continue;
        const d = Math.hypot(e.clientX - (r.left + ((P3.x + 1) / 2) * r.width), e.clientY - (r.top + ((1 - P3.y) / 2) * r.height));
        if (d < bd) (bd = d), (best = q);
      }
    return best;
  };
  const ringPicked = () => {
    const k = panel?.picked?.();
    showRing(pickRing, k == null ? null : slotsNow().find((q) => q.k === k)?.slot);
  };
  // (WP-GROUPFLOW) the arena in the Behaviour section: the palette's kind put down where the ground is clicked; an obstacle
  // clicked picked (✕ or Delete takes it out), dragged moved, shift-dragged turned (one undo step when let go)
  const obstacleAt = (e) => {
    if (!groundAt(e)) return null;
    const hits = ray.intersectObjects(arenaG.children, false);
    const id = hits.find((h) => h.object.userData.obstacle)?.object.userData.obstacle;
    return id ? panel.group()?.arena?.obstacles.find((o) => o.id === id) ?? null : null;
  };
  root.addEventListener(
    'pointerdown',
    (e) => {
      if (e.target !== canvas || e.button !== 0 || !small() || e.altKey || e.ctrlKey || e.metaKey) return;
      const tool = panel.arenaTool();
      const at = groundAt(e);
      if (!at) return;
      if (tool) {
        e.stopImmediatePropagation();
        e.preventDefault();
        const o = panel.addObstacle(tool, at[0], at[1], 0);
        if (o) panel.arenaPick(o.id);
        return;
      }
      const o = obstacleAt(e);
      panel.arenaPick(o?.id ?? null);
      drawArena(panel.group());
      if (!o) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      const mesh = arenaG.children.find((c) => c.userData.obstacle === o.id && c.isMesh);
      const x0 = e.clientX, g0 = at, turn = e.shiftKey;
      let moved = false, to = [o.x, o.z], yaw = o.yaw;
      const move = (ev) => {
        if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - e.clientY) < 4) return;
        moved = true;
        if (turn) yaw = o.yaw + (ev.clientX - x0);
        else {
          const g = groundAt(ev);
          if (g) to = [o.x + g[0] - g0[0], o.z + g[1] - g0[1]];
        }
        if (mesh) (mesh.position.x = to[0]), (mesh.position.z = to[1]), (mesh.rotation.y = (yaw * Math.PI) / 180);
        pickBox?.update();
      };
      const up = () => {
        globalThis.removeEventListener('pointermove', move, true);
        globalThis.removeEventListener('pointerup', up, true);
        if (moved) panel.moveObstacle(o.id, to[0], to[1], yaw);
      };
      globalThis.addEventListener('pointermove', move, true);
      globalThis.addEventListener('pointerup', up, true);
    },
    true,
  );
  let memberDrag = null;
  root.addEventListener(
    'pointerdown',
    (e) => {
      if (e.target !== canvas || e.button !== 0 || playing || e.altKey || e.ctrlKey || e.shiftKey || e.metaKey) return;
      const S = slotsNow();
      const q = slotAt(e, S);
      if (!q) return;
      // (the figure's, not the orbit's)
      e.stopPropagation();
      e.preventDefault();
      const x0 = e.clientX, y0 = e.clientY;
      let over = null, moved = false;
      memberDrag = { k: q.k };
      showRing(pickRing, q.slot);
      const move = (ev) => {
        if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 5) return;
        moved = true;
        canvas.style.cursor = 'grabbing';
        over = slotAt(ev, S, 44);
        if (over?.k === q.k) over = null;
        showRing(dropRing, over?.slot);
      };
      const up = () => {
        globalThis.removeEventListener('pointermove', move, true);
        globalThis.removeEventListener('pointerup', up, true);
        canvas.style.cursor = '';
        showRing(dropRing, null);
        memberDrag = null;
        if (!moved) return void (panel.pickMember(q.k), ringPicked());
        if (over && panel.swapMembers(q.k, over.k)) panel.pickMember(over.k);
        ringPicked();
      };
      globalThis.addEventListener('pointermove', move, true);
      globalThis.addEventListener('pointerup', up, true);
    },
    true,
  );
  // the group's right-click menu (WP-GROUPSUX): ＋ Add members…, undo, redo; on a member's figure, its own menu.
  // (a right press that moved panned the camera: no menu; the rules' stageMenu.stillPx)
  let rDown = null;
  canvas.addEventListener('pointerdown', (e) => e.button === 2 && (rDown = [e.clientX, e.clientY]));
  canvas.addEventListener('contextmenu', (e) => {
    const d = rDown;
    rDown = null;
    e.preventDefault();
    if (d && Math.hypot(e.clientX - d[0], e.clientY - d[1]) >= UX.stageMenu.stillPx) return;
    const q = playing ? null : slotAt(e, slotsNow(), UX.stageMenu.pickPx);
    panel.contextMenu(e, q ? q.k : null);
    if (q) ringPicked();
  });
  afterBuild = ringPicked;
  canvas.addEventListener('pointermove', (e) => {
    if (memberDrag || e.buttons || playing) return;
    canvas.style.cursor = slotAt(e, slotsNow()) ? 'grab' : '';
  });

  rebuild(panel.group());

  return {
    panel,
    get world() {
      return W;
    },
    show() {
      shown = true;
      root.hidden = false;
      resize();
      last = 0;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(loop);
    },
    hide() {
      shown = false;
      cancelAnimationFrame(raf);
      if (pendRaf) (cancelAnimationFrame(pendRaf), (pendRaf = 0), rebuild(pending));
      panel.flush();
    },
    select(id) {
      return panel.select(id);
    },
    section: (k) => panel.section(k),
    play: () => panel.el.strip.querySelector('[data-id="grpPlay"]')?.click(),
    threat: () => panel.el.strip.querySelector('[data-id="grpThreat"]')?.click(),
    /** Steps of the preview at once (the captures: a flock after a few seconds). */
    advance(s, dt = 1 / 30) {
      if (!W) return;
      const F = runOf(W);
      for (let t = 0; t < s; t += dt) stepGroupFlow(W, dt, F);
      frame(0);
    },
    camera,
    controls,
    /** The last group built (PLAN3 GA): { group, world, draw, render, frames } ms. */
    get timing() {
      return timing && { ...timing, compile: acStats ? { ...acStats, slowest: acStats.slowest?.slice(0, 3) } : null };
    },
  };
}
