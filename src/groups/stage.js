/**
 * The 👥 Groups module's stage (editor/editor.js mounts it as the Rig's and the Story's are): the
 * group picked shown on a small piece of ground in its formation, its members drawn by the world's
 * own renderers (render/enemies.js the men, dogs.js, animals.js the animals and birds, apes.js; the
 * fish as small darts), its home area (a ring or a polygon) and a patrol's route (its posts) drawn
 * on the ground. ▶ Preview plays its behaviour there (ai/groupBehaviour.js: flocking, grazing and
 * moving on, following the leader, the route, fleeing from ⚠ a threat).
 *
 * Its panels (src/groups/panel.js) follow the editor's layout rule: the members in the left dock, the
 * section's panel in the right dock, the preview's transport in a strip along the bottom between them,
 * the sections in the top bar's second row; the view is framed between the docks.
 *
 *   const st = mountGroups(box, { toolbar, groups(), agents(), save(lib), groupId, onGroup(G), place(G), files });
 *   (files: editor/libraryFileMenu.js, its Export and Import; without it: exportJson(text, name), importJson(take))
 *   st.show(); st.hide(); st.select(id); st.panel
 *
 * PLAN3 FY: the camera is the Rig's and the Objects' (render/stageControls.js: left drag turns, right
 * pans, the wheel zooms; framed between the docks open); members dragged in from the Members
 * palette land where they are dropped (the nearest place in the formation); a change that keeps the
 * members (spacing, facing, shape, home area) moves the figures drawn instead of building them again,
 * and a burst of changes (a slider dragged) is laid out once a frame.
 */
import * as THREE from 'three';
import { mountGroupsPanel } from './panel.js';
import { previewWorld, stepGroup } from '../ai/groupBehaviour.js';
import { homePolygon } from '../ai/groups.js';
import { EnemyRenderer } from '../render/enemies.js';
import { DogRenderer } from '../render/dogs.js';
import { AnimalRenderer } from '../render/animals.js';
import { ApeRenderer } from '../render/apes.js';
import { SEA_SPECIES } from '../models/seaLife.js';
import { DOCK_CSS, DOCK_CSS_FOLD, DOCK_CSS_FOLD_R, RIG_LAYOUT } from '../rig/layout.js';
import { stageOrbit, frameBetweenDocks } from '../render/stageControls.js';
import { placeMembers } from '../ai/groups.js';
import { editorStage } from '../render/stage.js';

const CSS = `
.grpst{${DOCK_CSS};background:#15181a;overflow:hidden}
.grpst.dockLOff{${DOCK_CSS_FOLD}}
.grpst.dockROff{${DOCK_CSS_FOLD_R}}
.grpst canvas.grp-view.dropping{outline:2px dashed #ff9a4a;outline-offset:-6px}
.grpst canvas.grp-view{position:absolute;inset:0;width:100%;height:100%;display:block}
.grpst .grp-strip{position:absolute;left:var(--dockL);right:var(--dockR);bottom:8px;display:flex;flex-wrap:wrap;justify-content:center;gap:8px;z-index:12;pointer-events:none}
.grpst .grp-strip>*{pointer-events:auto}
.grpst .grp-strip[hidden]{display:none}
.grpst .grp-strip button{background:rgba(18,18,22,.85);color:#eceae6;border:1px solid rgba(255,255,255,.15);border-radius:6px;padding:6px 12px;font:13px system-ui,sans-serif;cursor:pointer}
.grpst .grp-strip button.on{border-color:#ff9a4a;background:rgba(255,154,74,.25)}
.grpst .ed-props{right:8px;width:${RIG_LAYOUT.props - 16}px;max-height:calc(100vh - var(--bar-h) - 24px);overflow-y:auto;padding:8px;color:#eceae6;font:12.5px/1.4 system-ui,sans-serif}
.grpst .ed-props .lab{font-weight:600;color:#ff9a4a;margin:10px 0 4px}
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
.grpst .ed-props button.on{background:rgba(255,154,74,.25);box-shadow:inset 0 0 0 1px #ff9a4a}
.grpst .ed-props button.big{background:#ff9a4a;color:#1a1208;font-weight:600;width:100%;text-align:center;margin:6px 0}
.grpst .ed-props .hint,.grpst .ed-outliner .hint{color:#a9a6a0;font-size:11.5px}
.grpst .ed-outliner .list button.leader{color:#ffd27a}
.grpst .ed-outliner .grp-status{color:#9ccc65;font-size:11.5px}
.grpst .grp-pal .mtiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(88px,1fr));gap:4px;margin:2px 0 6px}
.grpst .grp-pal .mtile{display:flex;flex-direction:column;align-items:center;gap:2px;padding:6px 4px!important;text-align:center!important;cursor:grab;border:1px solid rgba(255,255,255,.08)!important}
.grpst .grp-pal .mtile:hover{border-color:#ff9a4a!important}
.grpst .grp-pal .mtile .ic{font-size:20px;line-height:1}
.grpst .grp-pal .mtile .nm{font-size:11px;line-height:1.2;overflow:hidden;text-overflow:ellipsis;max-width:100%;white-space:nowrap}
.grpst .grp-pal h5{margin:8px 0 3px;font-size:11.5px;color:#a9a6a0;font-weight:600}
.grpst .grp-pal h5 .n{font-weight:400;opacity:.7}
.grpst .ed-props input[type=search]{width:100%;box-sizing:border-box;margin:2px 0 4px}
.grpst .ed-outliner .grp-drop{min-height:60px;border-radius:6px}
.grpst .ed-outliner .grp-drop.over{outline:2px dashed #ff9a4a;outline-offset:2px}
.grpst .ed-outliner .ftree .trow{gap:3px}
.grpst .ed-outliner .ftree .trow[draggable=true]{cursor:grab}
.grpst .ed-outliner .ftree .times{color:#a9a6a0;font-size:11px}
.grpst .ed-outliner .ftree input.cnt{width:46px;background:#2a2c30;color:#eceae6;border:0;border-radius:4px;padding:2px 4px;font:inherit;font-size:11px}
.grpst .ed-outliner .ftree button.tlabel.leader{color:#ffd27a}
#modebar .grpTabs{display:flex;gap:4px}
#modebar .grp-read{padding:0 8px;font:11px/1.2 ui-monospace,monospace;color:#a9a6a0;white-space:nowrap}
`;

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

  /* ---------------- the view ---------------- */
  // drawn by the editor's one stage (render/stage.js): its studio's light, the world's exposure and grade
  const sv = editorStage().view({ canvas, shadow: { half: 45, near: 1, far: 160, at: [0, 0, 0] } });
  const renderer = sv.renderer;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x9fb4c4);
  scene.fog = new THREE.Fog(0x9fb4c4, 90, 260);
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 600);
  camera.position.set(18, 16, 26);
  // (the stages' one orbit: the Rig's, the Objects'; render/stageControls.js)
  const controls = stageOrbit(camera, renderer.domElement, { min: 2, max: 260 });
  // the ground: a meadow (the sea for a school: water over sand)
  const groundMat = new THREE.MeshStandardMaterial({ color: 0x5f7a3e, roughness: 0.95 });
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
  const threatMark = new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.8, 12), new THREE.MeshStandardMaterial({ color: 0xd8432e, emissive: 0x501008 }));
  threatMark.visible = false;
  scene.add(threatMark);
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
        const m = new THREE.Mesh(q.post ? new THREE.CylinderGeometry(0.35, 0.35, 1.2, 12) : new THREE.SphereGeometry(0.25, 12, 8), new THREE.MeshStandardMaterial({ color: q.post ? 0xff8a3d : 0x4fc3ff }));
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
    drawMarks(G);
    threatMark.visible = false;
    playing = false;
    panel?.el.strip.querySelector('[data-id="grpPlay"]')?.classList.remove('on');
    fit(G);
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
    cast = castOf(G);
    W = G ? previewWorld(G, opts.agents?.() ?? []) : null;
    // (a school in the water)
    const wet = !!W?.fish.length;
    water.visible = wet;
    groundMat.color.set(wet ? 0xc9b98a : 0x5f7a3e);
    if (W) for (const f of W.fish) f.p[1] += 0.6;
    buildFish();
    drawMarks(G);
    threatMark.visible = false;
    playing = false;
    panel?.el.strip.querySelector('[data-id="grpPlay"]')?.classList.remove('on');
    fit(G);
    frame(0);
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
    const w = root.clientWidth || innerWidth, h = root.clientHeight || innerHeight - RIG_LAYOUT.bar;
    sv.setSize(w, h);
    camera.aspect = w / h;
    // (framed between the docks: the left's outliner, the right's properties)
    // (a dock folded to its tab gives the view its room: render/stageControls.js)
    if (panel) frameBetweenDocks(camera, root, [panel.el.list, panel.el.props], w, h);
    else camera.updateProjectionMatrix();
  }
  function frame(dt) {
    if (W && playing) {
      // (in small steps: a flock of sixty stays smooth)
      const n = Math.max(1, Math.ceil(dt / 0.034));
      for (let k = 0; k < n; k++) stepGroup(W, dt / n);
    }
    if (W) {
      // (a renderer that fails is said once, not every frame, and stops neither the panel nor the view)
      try {
        drawGroupMembers(R, W, dt, camera.position);
      } catch (err) {
        if (!failed) console.error('Groups: the preview could not draw the group:', err);
        failed = true;
      }
      drawFish();
      if (W.threat) {
        threatMark.visible = true;
        threatMark.position.set(W.threat[0], 0.9, W.threat[1]);
      }
    }
    controls.update();
    renderer.render(scene, camera);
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
  // a member dragged in from the Members palette (groups/panel.js): where it lands on the ground (or the water), the nearest place in the formation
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
      for (let t = 0; t < s; t += dt) stepGroup(W, dt);
      frame(0);
    },
    camera,
    controls,
  };
}
