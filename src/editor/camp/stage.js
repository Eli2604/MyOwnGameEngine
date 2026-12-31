/**
 * A military camp with a drone operations desk: a stage of the editor (camp.html mounts it on
 * its own).
 *
 * The drones fly by the group logic of the drones repo (vendor/drones, a git submodule): leader
 * election and handover, formation, low-energy radio, cooperative localisation, and its
 * electronic warfare: jammers that cut the radio link to the central (here, the camp) and/or
 * satellite navigation. This stage only draws that simulation and gives the camp around it.
 *
 * The drone operator (the sculpted operator, operator/rig.js) walks from the gate to his desk in
 * the command tent and sits down at six monitors, one per drone (its live camera, and a status
 * strip: leader, battery, GNSS, link), and a big tactical map: where each drone last reported
 * from (greyed when the link is lost), the route, the jammers and the jamming the swarm found.
 *
 *   const camp = mountCamp(el, { onExit });   // hidden until show()
 *   camp.show(); camp.hide(); camp.dispose();
 *
 * Everything sits inside `el` (class "campst"; elements found by data-id, CSS scoped to .campst).
 * URL options (opts.params, default location.search): ?view=desk|camp ?t= ?sync=1
 *
 * The camp is its scene file's (FEAT-205: page scenes from their files; public/examples/scenes/droneCamp/
 * droneCamp.scene.json, scene.camp, read before mountCamp runs): the drones' simulation (its seed, swarm, terrain,
 * jammers), the camp's radius, the HESCO ring and its gate (the drone camp's layout file, library/objects/props/military/
 * drone-camp, laid for scene.camp.ring's parameters: the world's camp's file, FEAT-485), the tents, the sandbags, the desk and chair (library
 * objects: buildings/parts/camp/desk, desk-monitor, desk-chair and sandbag, FEAT-492; tools/authoring/makeCampDesk.mjs), the
 * operator's walk and the views. This module draws and runs it.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { OperatorFigure, loadOperatorAssets } from '../../operator/rig.js';
import { Simulation } from '../../../vendor/drones/src/core/sim.js';
import { ensureStageFonts } from '../../stageFonts.js';
import { editorStage } from '../../render/stage.js';
import { objectModel, wantObjectFile } from '../../render/objectFiles.js';
import { readPublicJson } from '../../files/publicFiles.js';
import { layoutParts, layoutContext } from '../../rig/rigLayout.js';
import { objectPath } from '../../objects/libraryIds.js';
import { mat } from '../../render/materials.js';

/** The camp as its scene file has it (scene.camp). */
export const CAMP_SCENE_FILE = 'examples/scenes/droneCamp/droneCamp.scene.json';
const CAMP = (await readPublicJson(CAMP_SCENE_FILE)).scene?.camp;
if (!CAMP) throw new Error(`${CAMP_SCENE_FILE}: no scene.camp`);
/** The HESCO ring's file (scene.camp.ring.file: the drone camp's layout, the world's camp's too; FEAT-485). */
const RING = await readPublicJson(`library/objects/${objectPath(CAMP.ring.file)}/entry.json`);
const copy = (v) => JSON.parse(JSON.stringify(v));

/* Layout: full-bleed camp; a field panel docked left with views, speed, jammer, and the EW log */
const CSS = `
.campst{
  --panel:rgba(24,27,21,.88); --line:rgba(201,185,148,.32); --sand:#c9b994; --ink:#f1ead8; --muted:#b4ab95;
  --ew:#c27bff; --gnss:#32d6ff; --accent:#d9a441;
  --display:"Barlow Condensed","Arial Narrow",sans-serif; --body:"Barlow",system-ui,sans-serif; --mono:"JetBrains Mono",ui-monospace,monospace;
  color-scheme:dark;position:fixed;inset:0;z-index:30;overflow:hidden;background:#9fbfdc;color:var(--ink);font-family:var(--body);font-size:16px;line-height:normal;text-align:left}
.campst[hidden],.campst [hidden]{display:none!important}
.campst .stage{position:absolute;inset:0}
.campst .stage canvas{display:block;width:100%;height:100%;touch-action:none}
.campst .panel{position:absolute;left:max(16px,env(safe-area-inset-left,0px));top:calc(16px + env(safe-area-inset-top,0px));width:min(330px,calc(100vw - 32px));
  max-height:calc(100% - 32px);overflow:auto;background:var(--panel);border:1px solid var(--line);border-radius:4px;padding:14px 16px;display:grid;gap:12px;backdrop-filter:blur(6px)}
.campst h1{margin:0;font-family:var(--display);font-weight:700;font-size:21px;letter-spacing:.06em;text-transform:uppercase;color:var(--sand)}
.campst .lab{font-family:var(--display);font-size:12px;letter-spacing:.1em;text-transform:uppercase;color:var(--muted)}
.campst .clock{font-family:var(--mono);font-size:12px;color:var(--ink)}
.campst .row{display:flex;flex-wrap:wrap;gap:6px}
.campst button,.campst select{font-family:var(--display);font-weight:500;font-size:14px;letter-spacing:.06em;text-transform:uppercase;background:transparent;color:var(--ink);margin:0;
  border:1px solid var(--line);border-radius:3px;padding:6px 9px;cursor:pointer}
.campst select{text-transform:none;letter-spacing:0;font-family:var(--body);background:#1d1f18}
.campst button:hover{border-color:var(--sand)}
.campst button.on{background:var(--sand);color:#1d1f18;border-color:var(--sand)}
.campst button.back{justify-self:start;font-size:13px}
.campst button:focus-visible,.campst select:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.campst p{margin:0;font-size:13px;line-height:1.45;color:var(--muted)}
.campst .hint{color:var(--accent)}
.campst ul{margin:0;padding:0;list-style:none;display:grid;gap:4px;font-family:var(--mono);font-size:11.5px;line-height:1.4}
.campst li{border-left:3px solid var(--line);padding-left:6px}
.campst li.ew{border-color:var(--ew)}.campst li.leader{border-color:var(--accent)}.campst li.failure,.campst li.threat{border-color:#d4553b}
.campst .build{position:absolute;left:50%;top:45%;transform:translate(-50%,-50%);background:var(--panel);border:1px solid var(--line);border-radius:4px;padding:14px 18px;font-family:var(--display);letter-spacing:.08em;text-transform:uppercase}
@media (max-width:640px){.campst .panel{top:auto;bottom:16px;max-height:46%}}
`;

const HTML = `
<div class="stage" data-id="stage"></div>
<div class="build" data-id="build" role="status">Sculpting the operator…</div>
<aside class="panel" aria-label="Camp controls">
  <button type="button" class="back" data-id="back" hidden>← Back to the world</button>
  <div class="lab">Drone swarm · group logic from the drones repo</div>
  <h1>Drone Operations Camp</h1>
  <div class="clock" data-id="clock">T+0 s</div>
  <p>The operator walks to his desk in the command tent. Each monitor shows one drone's camera, with its status under it; the map shows where each last reported to the camp. Jammers on the route cut GNSS (cyan) or the radio link (violet).</p>
  <div><div class="lab" style="margin-bottom:6px">View</div><div class="row">
    <button type="button" data-view="desk" class="on">Operator desk</button>
    <button type="button" data-view="camp">Camp</button>
    <button type="button" data-id="btnFollow">Follow D0</button>
  </div></div>
  <div><div class="lab" style="margin-bottom:6px">Mission speed</div><div class="row">
    <button type="button" data-speed="1" class="on">×1</button><button type="button" data-speed="4">×4</button><button type="button" data-speed="10">×10</button>
  </div></div>
  <div class="row"><button type="button" data-id="btnJammer">Place jammer</button><button type="button" data-id="btnRestart">Restart mission</button></div>
  <p class="hint" data-id="hint"></p>
  <div><div class="lab" style="margin-bottom:6px">Swarm log</div><ul data-id="events"></ul></div>
</aside>
`;

/**
 * Builds the camp inside `root` (hidden until show()).
 * @param {HTMLElement} root
 * @param {{ params?: URLSearchParams, onExit?: () => void }} [opts]
 */
export function mountCamp(root, opts = {}) {
  const qs = opts.params ?? new URLSearchParams(location.search);
  ensureStageFonts();
  root.classList.add('campst');
  root.hidden = true;
  root.innerHTML = `<style>${CSS}</style>${HTML}`;
  const $ = (id) => root.querySelector(`[data-id="${id}"]`);
  const $$ = (sel) => root.querySelectorAll(sel);
  if (opts.onExit) {
    $('back').hidden = false;
    $('back').onclick = () => opts.onExit();
  }
  // the drones' simulation as the scene file sets it
  const CFG = copy(CAMP.drones);
  const N = CFG.swarm.count;
  let sim = new Simulation(CFG);
  const O = { ...sim.cfg.origin };
  const H0 = sim.terrain.heightAt(O.x, O.z);
  /** Drone-simulation coordinates to the scene (the camp at the origin, its ground at y = 0). */
  const toScene = (p, out = new THREE.Vector3()) => out.set(p.x - O.x, p.y - H0, p.z - O.z);

  /* ================= renderer, sky, light ================= */
  const stage = $('stage');
  // drawn by the editor's one stage (render/stage.js): its studio's light (the key's shadow round the
  // camp), its environment, the world's exposure and grade; its own canvas here
  const sv = editorStage().view({ shadow: { half: 30, near: 1, far: 200, at: [0, 0, 0] } });
  const renderer = sv.renderer;
  stage.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#9fbfdc');
  scene.fog = new THREE.Fog('#b4c9db', 200, 2600);
  const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 6000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI * 0.49;

  /* ================= terrain (the drones' terrain, flattened under the camp) ================= */
  const CAMP_R = CAMP.radius;
  function groundAt(x, z) {
    // scene coordinates; the camp is levelled
    const h = sim.terrain.heightAt(x + O.x, z + O.z) - H0;
    const d = Math.hypot(x, z);
    return d < CAMP_R ? 0 : d < CAMP_R + 30 ? h * ((d - CAMP_R) / 30) : h;
  }
  let terrainMesh;
  function buildTerrain() {
    if (terrainMesh) scene.remove(terrainMesh);
    const S = sim.cfg.terrain.size;
    const g = new THREE.PlaneGeometry(S, S, 200, 200);
    g.rotateX(-Math.PI / 2);
    const pa = g.attributes.position, col = [];
    for (let i = 0; i < pa.count; i++) {
      const x = pa.getX(i) + (sim.terrain.cx ?? 0) - O.x, z = pa.getZ(i) - O.z;
      const y = groundAt(x, z);
      pa.setXYZ(i, x, y, z);
      const k = Math.min(1, Math.max(0, (y + H0) / 220));
      col.push(0.42 + 0.2 * k, 0.4 + 0.12 * k, 0.28 + 0.1 * k);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    terrainMesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
    terrainMesh.receiveShadow = true;
    scene.add(terrainMesh);
  }
  buildTerrain();

  /* ================= the camp ================= */
  // (the jammers' masts and a drone whose file is not read yet: the library's painted metal, the desk's metal's look)
  const METAL = mat('paint', { color: '#4b4f52', rough: 0.5 });
  // the bastions and tents: the library's files (FEAT-200, WP-E: props/military/*, git e0001b44:scripts/makeCampFiles.mjs), the world's
  // camp's own; each drawn part one instanced mesh, the parts that are only the world's voxels left out
  async function placeFile(id, list, parent = scene) {
    await wantObjectFile(id);
    const F = objectModel(id);
    const voxelsOnly = new Set((F.entry.parts ?? []).filter((p) => (p.tags ?? []).includes('hidden')).map((p) => String(p.name).split(' / ').pop()));
    F.group.updateMatrixWorld(true);
    const at = new THREE.Matrix4(), m = new THREE.Matrix4();
    F.group.traverse((o) => {
      if (!o.isMesh || !o.visible || voxelsOnly.has(o.parent?.name)) return;
      const I = new THREE.InstancedMesh(o.geometry, o.material, list.length);
      list.forEach((q, k) => {
        at.compose(new THREE.Vector3(q.x, q.y ?? 0, q.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, q.ry ?? 0, 0)), new THREE.Vector3(...(q.scale ?? [1, 1, 1])));
        I.setMatrixAt(k, m.multiplyMatrices(at, o.matrixWorld));
      });
      I.castShadow = I.receiveShadow = true;
      parent.add(I);
    });
  }
  // a perimeter of HESCO cells (each its width, joined) with a gate: the drone camp's layout file laid for the scene's
  // ring (its radius, gate and gap; its kit off: the ring alone), as the world's camp is (FEAT-485: one camp file); each
  // piece where it puts it, on the ground, turned as it turns it
  const ringPieces = new Map();
  for (const P of layoutParts(RING, layoutContext(RING.params, CAMP.ring.params))) {
    if (!P.object) continue;
    const m = P.matrix;
    ringPieces.set(P.object, [...(ringPieces.get(P.object) ?? []), { x: m[12], z: m[14], ry: Math.atan2(m[8], m[0]) }]);
  }
  // the tents: the crews' (their ridge along their length: the crew tent's file, 5 × 3.6 m, stretched to each one's
  // width × depth) and the command tent, open to the east, with the operations desk; each object's places
  const tents = new Map();
  for (const T of CAMP.tents) {
    const q = T.size ? { x: T.at[0], z: T.at[1], ry: T.ry + Math.PI / 2, scale: [T.size[1] / 5, 1, T.size[0] / 3.6] } : { x: T.at[0], z: T.at[1], ry: T.ry };
    tents.set(T.object, [...(tents.get(T.object) ?? []), q]);
  }
  // the sandbags by the gate: the library's sandbag stacked as the scene file says (count, perRow a row, step apart:
  // along the row, up a row), each turned ry about its own middle
  const SB = CAMP.sandbags;
  const bags = [];
  for (let i = 0; i < SB.count; i++) bags.push({ x: SB.at[0] + (i % SB.perRow) * SB.step[0], y: Math.floor(i / SB.perRow) * SB.step[1], z: SB.at[1], ry: SB.ry });
  // the desk (scene space): in front of the operator's chair, screens on it; the desk with the map's stand, the
  // monitors' housings and the chair the library's (the scene file's camp.objects: FEAT-492, WP-PAGESCENES2)
  const OBJ = CAMP.objects;
  const desk = new THREE.Group();
  desk.position.set(...CAMP.desk);
  scene.add(desk);
  // the chair
  const chair = new THREE.Group();
  chair.position.set(...CAMP.chair);
  scene.add(chair);
  Promise.all([
    ...[...ringPieces, ...tents].map(([id, list]) => placeFile(id, list)),
    placeFile(SB.object, bags),
    placeFile(OBJ.desk, [{ x: 0, z: 0 }], desk),
    placeFile(OBJ.chair, [{ x: 0, z: 0 }], chair),
  ]).catch((e) => console.warn('camp: the bastions’, tents’, sandbags’, desk’s and chair’s files', e));

  /* ================= monitors: one per drone, and the tactical map ================= */
  const camRT = [];
  const strips = [];
  const noise = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const d = g.createImageData(128, 128);
    for (let i = 0; i < d.data.length; i += 4) {
      const v = Math.random() * 200;
      d.data.set([v, v, v, 255], i);
    }
    g.putImageData(d, 0, 0);
    g.fillStyle = 'rgba(0,0,0,.6)';
    g.fillRect(0, 50, 128, 28);
    g.fillStyle = '#ff5a4a';
    g.font = 'bold 15px monospace';
    g.textAlign = 'center';
    g.fillText('LINK LOST', 64, 70);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const monitors = [];
  for (let i = 0; i < N; i++) {
    const col = i % 3, row = Math.floor(i / 3);
    const x = -0.62 + col * 0.62, y = 1.3 - row * 0.4;
    const rt = new THREE.WebGLRenderTarget(320, 200);
    rt.texture.colorSpace = THREE.SRGBColorSpace;
    monitors.push({ x, y, z: 0.22 });
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.32), new THREE.MeshBasicMaterial({ map: rt.texture, toneMapped: false }));
    screen.position.set(x, y + 0.01, 0.195);
    screen.rotation.y = Math.PI;
    desk.add(screen);
    const sc = document.createElement('canvas');
    sc.width = 256;
    sc.height = 28;
    const st = new THREE.CanvasTexture(sc);
    st.colorSpace = THREE.SRGBColorSpace;
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.06), new THREE.MeshBasicMaterial({ map: st, toneMapped: false }));
    strip.position.set(x, y - 0.17, 0.194);
    strip.rotation.y = Math.PI;
    desk.add(strip);
    const cam = new THREE.PerspectiveCamera(62, 1.6, 0.5, 3000);
    camRT.push({ rt, cam, screen });
    strips.push({ c: sc, g: sc.getContext('2d'), t: st });
  }
  // (each monitor's housing the library's, behind its screen)
  placeFile(OBJ.monitor, monitors, desk).catch((e) => console.warn('camp: the monitors’ file', e));
  // the big map, on a stand beside the desk
  const mapC = document.createElement('canvas');
  mapC.width = mapC.height = 512;
  const mapG = mapC.getContext('2d');
  const mapT = new THREE.CanvasTexture(mapC);
  mapT.colorSpace = THREE.SRGBColorSpace;
  // (its board and post the desk's file's)
  const mapScreen = new THREE.Mesh(new THREE.PlaneGeometry(1.04, 1.04), new THREE.MeshBasicMaterial({ map: mapT, toneMapped: false }));
  mapScreen.position.set(1.74, 1.35, 0.27);
  mapScreen.rotation.y = Math.PI - 0.5;
  desk.add(mapScreen);
  // the terrain behind the map, drawn once
  const relief = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const g = c.getContext('2d');
    const S = sim.cfg.terrain.size;
    const img = g.createImageData(512, 512);
    for (let j = 0; j < 512; j++)
      for (let i = 0; i < 512; i++) {
        const x = (i / 512 - 0.5) * S, z = (j / 512 - 0.5) * S;
        const h = sim.terrain.heightAt(x, z), hx = sim.terrain.heightAt(x + 6, z);
        const v = 40 + Math.min(80, h * 0.25) + (h - hx) * 3;
        img.data.set([v * 0.55, v * 0.62, v * 0.5, 255], (j * 512 + i) * 4);
      }
    g.putImageData(img, 0, 0);
    return c;
  })();
  const lastKnown = new Map();
  function drawMap() {
    const g = mapG, S = sim.cfg.terrain.size;
    const P = (x, z) => [((x / S) + 0.5) * 512, ((z / S) + 0.5) * 512];
    g.drawImage(relief, 0, 0);
    g.lineWidth = 2;
    // jammers (truth, dashed) and what the swarm found (solid)
    for (const j of sim.jammers) {
      const [x, y] = P(j.x, j.z);
      g.setLineDash([6, 5]);
      g.strokeStyle = j.type === 'gnss' ? '#32d6ff' : '#c27bff';
      g.beginPath();
      g.arc(x, y, (j.r / S) * 512, 0, 7);
      g.stroke();
      g.setLineDash([]);
      g.fillStyle = g.strokeStyle;
      g.font = 'bold 12px monospace';
      g.fillText(`J${j.id} ${j.type === 'gnss' ? 'GNSS' : 'RADIO'}`, x - 26, y + 4);
    }
    const L = sim.leader;
    if (L) {
      for (const z of L.jamZones.values()) {
        const [x, y] = P(z.x, z.z);
        g.fillStyle = 'rgba(255,90,74,.18)';
        g.beginPath();
        g.arc(x, y, (z.r / S) * 512, 0, 7);
        g.fill();
      }
      const wp = L.plan?.waypoints ?? L.plan?.path ?? [];
      if (wp.length) {
        g.strokeStyle = '#ffd34a';
        g.beginPath();
        wp.forEach((w, k) => {
          const [x, y] = P(w.x, w.z);
          k ? g.lineTo(x, y) : g.moveTo(x, y);
        });
        g.stroke();
      }
    }
    // the central (the camp) and the destination
    const [cx, cy] = P(sim.central.x, sim.central.z);
    g.fillStyle = '#8fe08f';
    g.fillRect(cx - 6, cy - 6, 12, 12);
    g.fillText('CAMP', cx + 9, cy + 4);
    const [dx, dy] = P(sim.cfg.destination.x, sim.cfg.destination.z);
    g.strokeStyle = '#fff';
    g.strokeRect(dx - 7, dy - 7, 14, 14);
    // the drones: where they last reported from (the central only knows what reaches it)
    for (const d of sim.drones) {
      if (d.c2Ok && d.status !== 'crashed') lastKnown.set(d.id, { x: d.loc.est.x, z: d.loc.est.z, t: sim.t });
      const k = lastKnown.get(d.id) ?? { x: d.truePos.x, z: d.truePos.z, t: 0 };
      const [x, y] = P(k.x, k.z);
      const live = d.c2Ok && d.flying();
      g.fillStyle = d.status === 'crashed' ? '#ff5a4a' : live ? (d.isLeader ? '#ffd34a' : '#f1ead8') : '#7d8288';
      g.beginPath();
      g.arc(x, y, d.isLeader ? 6 : 4.5, 0, 7);
      g.fill();
      g.fillText(`D${d.id}${live ? '' : d.status === 'crashed' ? ' X' : ` ${Math.round(sim.t - k.t)}s`}`, x + 7, y - 5);
    }
    g.fillStyle = 'rgba(0,0,0,.55)';
    g.fillRect(0, 0, 512, 24);
    g.fillStyle = '#f1ead8';
    g.font = 'bold 14px monospace';
    const inC = sim.drones.filter((d) => d.flying() && d.c2Ok).length, fl = sim.drones.filter((d) => d.flying()).length;
    g.fillText(`T+${sim.t.toFixed(0)}s  LINK ${inC}/${fl}  LEADER ${L ? 'D' + L.id : '-'}  ${sim.phase.toUpperCase()}`, 8, 17);
    mapT.needsUpdate = true;
  }
  function drawStrip(i) {
    const d = sim.drones[i], s = strips[i], g = s.g;
    g.fillStyle = '#101418';
    g.fillRect(0, 0, 256, 28);
    g.font = 'bold 15px monospace';
    g.fillStyle = d.isLeader ? '#ffd34a' : '#f1ead8';
    const ok = (v) => (v ? '✓' : '✗');
    const txt = d.status === 'crashed' ? `D${i} DOWN` : `D${i}${d.isLeader ? ' LEAD' : ''} ${Math.round(d.batteryFrac() * 100)}% GNSS${ok(d.gnssOk)} C2${ok(d.c2Ok)}`;
    g.fillText(txt, 6, 19);
    s.t.needsUpdate = true;
  }

  /* ================= drones, jammers ================= */
  let A = null;
  // (the camp's quadcopter: its 📦 library file, as the world's camp draws it (render/campPower.js); the operator's
  // assets have had no drone since its kit moved to its files (GX), and cloning it threw once they loaded)
  const DRONE = 'vehicles/air/drone';
  let droneModel = null;
  const droneObjs = [];
  function buildDrones() {
    droneObjs.forEach((o) => scene.remove(o.g));
    droneObjs.length = 0;
    for (const d of sim.drones) {
      const g = droneModel ? objectModel(DRONE).group : new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.08, 0.3), METAL);
      g.scale.setScalar(2.2);
      const tag = makeTag(`D${d.id}`);
      tag.position.y = 0.6;
      g.add(tag);
      scene.add(g);
      droneObjs.push({ g, tag, props: g.children.filter((c) => c.geometry?.parameters?.width === 0.13) });
    }
  }
  function makeTag(text) {
    const c = document.createElement('canvas');
    c.width = 96;
    c.height = 36;
    const g = c.getContext('2d');
    g.fillStyle = 'rgba(16,20,24,.8)';
    g.fillRect(0, 0, 96, 36);
    g.fillStyle = '#f1ead8';
    g.font = 'bold 22px monospace';
    g.textAlign = 'center';
    g.fillText(text, 48, 26);
    const t = new THREE.CanvasTexture(c);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, sizeAttenuation: false }));
    s.scale.set(0.05, 0.019, 1);
    return s;
  }
  let jamGroup;
  function buildJammers() {
    if (jamGroup) scene.remove(jamGroup);
    jamGroup = new THREE.Group();
    for (const j of sim.jammers) {
      const p = toScene({ x: j.x, y: sim.terrain.heightAt(j.x, j.z), z: j.z });
      const color = j.type === 'gnss' ? 0x32d6ff : j.type === 'comms' ? 0xb36bff : 0xe05cff;
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 1.2, 22, 8), METAL);
      mast.position.set(p.x, p.y + 11, p.z);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(j.r, 40, 16, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.07, side: THREE.DoubleSide, depthWrite: false }));
      dome.position.copy(p);
      jamGroup.add(mast, dome);
    }
    scene.add(jamGroup);
  }
  buildJammers();

  /* ================= the operator ================= */
  let op = null, seated = false;
  const WALK = copy(CAMP.walk);
  let wi = 0;
  function updateOperator(dt) {
    if (!op) return;
    const g = op.group;
    if (wi < WALK.length) {
      const [tx, tz] = WALK[wi];
      const dx = tx - g.position.x, dz = tz - g.position.z, l = Math.hypot(dx, dz);
      if (l < 0.12) wi++;
      else {
        g.rotation.y = Math.atan2(dx, dz);
        const s = Math.min(l, 1.35 * dt);
        g.position.x += (dx / l) * s;
        g.position.z += (dz / l) * s;
        op.play('walk');
      }
      if (wi === WALK.length) {
        // at his desk: sit facing the screens
        g.position.set(chair.position.x, 0, chair.position.z - 0.05);
        g.rotation.y = 0;
        op.play('deskSit', { fade: 0.6 });
        seated = true;
      }
    }
    op.update(dt);
  }

  /* ================= panel ================= */
  const events = $('events');
  let speed = 1, view = 'desk', follow = 0, placing = false;
  function setView(v) {
    view = v;
    $$('[data-view]').forEach((b) => b.classList.toggle('on', b.dataset.view === v));
    const V = CAMP.views[v];
    if (V) {
      camera.position.set(...V.camera);
      controls.target.set(...V.target);
    }
  }
  $$('[data-view]').forEach((b) => (b.onclick = () => setView(b.dataset.view)));
  $$('[data-speed]').forEach((b) => (b.onclick = () => {
    speed = +b.dataset.speed;
    $$('[data-speed]').forEach((x) => x.classList.toggle('on', x === b));
  }));
  $('btnFollow').onclick = () => {
    view = 'drone';
    follow = (follow + 1) % N;
    $('btnFollow').textContent = `Follow D${follow}`;
  };
  $('btnJammer').onclick = () => {
    placing = !placing;
    $('btnJammer').classList.toggle('on', placing);
    $('hint').textContent = placing ? 'Click the terrain to place a jammer (radio + GNSS, 300 m)' : '';
  };
  $('btnRestart').onclick = () => restart();
  const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
  renderer.domElement.addEventListener('pointerup', (ev) => {
    if (!placing) return;
    const r = renderer.domElement.getBoundingClientRect();
    mouse.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(mouse, camera);
    const h = ray.intersectObject(terrainMesh)[0];
    if (!h) return;
    sim.addJammer(h.point.x + O.x, h.point.z + O.z, 'both', 300, true);
    buildJammers();
    placing = false;
    $('btnJammer').classList.remove('on');
    $('hint').textContent = '';
  });
  function restart() {
    sim = new Simulation(CFG);
    lastKnown.clear();
    buildDrones();
    buildJammers();
    sim.on(logEvent);
  }
  sim.on(logEvent);
  function logEvent(type, e) {
    if (type !== 'event') return;
    if (!['ew', 'leader', 'mission', 'failure', 'threat'].includes(e.type)) return;
    const li = document.createElement('li');
    li.textContent = `T+${e.t.toFixed(0)}s ${e.text}`;
    li.className = e.type;
    events.prepend(li);
    while (events.children.length > 9) events.lastChild.remove();
  }

  /* ================= loop ================= */
  function resize() {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    sv.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  setView(qs.get('view') || 'desk');
  const clock = new THREE.Timer(); // (THREE.Clock: deprecated in r183)
  let acc = 0, mapT0 = 0, rr = 0, fixed = qs.get('t') ? +qs.get('t') : null, frozen = false;
  const v = new THREE.Vector3();
  function tick(dt) {
    // the drones' own simulation, in its fixed steps; it starts once he sits down
    if (seated || qs.get('t')) {
      acc += dt * speed;
      const sdt = sim.cfg.dt;
      let n = 0;
      while (acc >= sdt && n++ < 40) {
        sim.step(sdt);
        acc -= sdt;
      }
    }
    updateOperator(dt);
    sim.drones.forEach((d, i) => {
      const o = droneObjs[i];
      if (!o) return;
      toScene(d.truePos, o.g.position);
      o.g.position.y = Math.max(o.g.position.y, groundAt(o.g.position.x, o.g.position.z) + 0.05);
      const sp = Math.hypot(d.trueVel.x, d.trueVel.z);
      if (sp > 0.5) o.g.rotation.y = Math.atan2(d.trueVel.x, d.trueVel.z);
      o.g.rotation.x = Math.min(0.3, sp * 0.02);
      for (const p of o.props) p.rotation.y += d.flying() ? dt * 60 : 0;
      // its camera, looking ahead and down
      const c = camRT[i]?.cam;
      if (c) {
        c.position.copy(o.g.position).add(v.set(0, -0.3, 0));
        c.rotation.set(-0.45, o.g.rotation.y + Math.PI, 0, 'YXZ');
      }
    });
  }
  function frame() {
    clock.update();
    let dt = Math.min(clock.getDelta(), 0.05);
    if (fixed != null && A) {
      for (let k = 0; k < Math.ceil(fixed / 0.05); k++) tick(0.05);
      fixed = null;
      frozen = true;
    }
    if (frozen) dt = 0;
    tick(dt);
    // the monitors: two drone cameras a frame (round robin); the map and strips 3 times a second
    for (let k = 0; k < 2; k++) {
      const i = rr++ % N;
      const d = sim.drones[i], m = camRT[i];
      if (!d.c2Ok || !d.flying()) m.screen.material.map = noise;
      else {
        m.screen.material.map = m.rt.texture;
        // (the monitors themselves stay out of the drone cameras: no texture feedback loop)
        droneObjs[i].g.visible = false;
        for (const q of camRT) q.screen.visible = false;
        renderer.setRenderTarget(m.rt);
        renderer.render(scene, m.cam);
        renderer.setRenderTarget(null);
        for (const q of camRT) q.screen.visible = true;
        droneObjs[i].g.visible = true;
      }
    }
    mapT0 -= dt;
    if (mapT0 <= 0 || frozen) {
      mapT0 = 0.33;
      drawMap();
      for (let i = 0; i < N; i++) drawStrip(i);
    }
    if (view === 'drone') {
      const o = droneObjs[follow];
      if (o) {
        controls.target.copy(o.g.position);
        camera.position.copy(o.g.position).add(v.set(-25, 12, 25));
      }
    }
    $('clock').textContent = `T+${sim.t.toFixed(0)} s · ${sim.drones.filter((d) => d.flying()).length}/${N} flying · link ${sim.drones.filter((d) => d.flying() && d.c2Ok).length}`;
    controls.update();
    renderer.render(scene, camera);
  }

  /* ================= build the operator ================= */
  let disposed = false;
  buildDrones();
  wantObjectFile(DRONE)
    .then(() => {
      if (disposed) return;
      droneModel = true;
      buildDrones();
    })
    .catch((e) => console.warn('camp: the drone file', e));
  const ready = loadOperatorAssets({ lod: 'game', sync: !!qs.get('sync') }).then((assets) => {
    if (disposed) return;
    A = assets;
    op = new OperatorFigure(A, { zones: false });
    op.group.position.set(WALK[0][0], 0, WALK[0][1]);
    scene.add(op.group);
    if (qs.get('t')) {
      wi = WALK.length - 1;
      op.group.position.set(WALK[wi][0], 0, WALK[wi][1] - 0.2);
    }
    $('build').hidden = true;
  });

  /* ================= show / hide / dispose ================= */
  let shown = false;
  function show() {
    if (shown || disposed) return;
    shown = true;
    root.hidden = false;
    addEventListener('resize', resize);
    resize();
    clock.update();
    renderer.setAnimationLoop(frame);
  }
  function hide() {
    if (!shown) return;
    shown = false;
    renderer.setAnimationLoop(null);
    removeEventListener('resize', resize);
    root.hidden = true;
  }
  function dispose() {
    hide();
    disposed = true;
    op?.dispose();
    for (const m of camRT) m.rt.dispose();
    controls.dispose();
    renderer.dispose();
    if (renderer.domElement?.dataset) renderer.domElement.dataset.released = '1'; // (ui/pageLife.js watchGpuContext: on purpose)
    renderer.forceContextLoss();
    root.innerHTML = '';
    root.classList.remove('campst');
  }
  return {
    show,
    hide,
    dispose,
    /** Resolves once the operator is sculpted and in the camp. */
    ready,
    get shown() {
      return shown;
    },
    get sim() {
      return sim;
    },
  };
}
