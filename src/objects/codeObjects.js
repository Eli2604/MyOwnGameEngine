/**
 * Code-built objects as library files (FEAT-177): models the engine builds in code (tanks, aircraft,
 * boats, siege engines, hoofed animals and birds, the dragon and phoenix, buildings and props) baked
 * into 📦 Objects entries with meshes, pieces, rigs, part physics and hit zones. The examples
 * (objects/examples.js) and the project library (scripts/devObjects.mjs) write them as files the
 * editor can open, update, place in a scene and reuse.
 */
import * as THREE from 'three';
import { MeshBuild, bar, block, centreOnBase, hexOf } from './meshBuild.js';
import { fitQuadruped } from './rigFit.js';
import { rowBoatHull } from '../sim/buoyancy.js';
import { SPECIES } from '../models/animal.js';
import { piece as furniturePiece } from '../models/furniturePieces.js';
import { BAKED_RECIPES } from './bakedObjects.js';
import { BAKED_MODEL_RECIPES, TREE_RECIPES } from './bakedModels.js';
import { libraryId } from './libraryIds.js';

const TAU = Math.PI * 2;

/** A region in the mesh and in its entry's pieces. */
function piece(mesh, name, regions, material, phys, tags = []) {
  const idx = (regions ?? [name]).map((n) => mesh.regions.findIndex((r) => r.name === n)).filter((i) => i >= 0);
  return idx.length ? { id: `piece-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, name, regions: idx, material, ...(phys ? { phys } : {}), tags } : null;
}
const piecesOf = (mesh, specs) => specs.map(([name, regs, material, phys, tags]) => piece(mesh, name, regs, material, phys, tags)).filter(Boolean);

const Z = (zone, d) => ({ ...zone, center: zone.center.map((v, k) => +(v + d[k]).toFixed(3)) });
const shifted = (rig, d) => ({ ...rig, body: rig.body?.map((v, k) => +(v + d[k]).toFixed(3)), pivots: rig.pivots?.map((p) => ({ ...p, at: p.at.map((v, k) => +(v + d[k]).toFixed(3)) })) });

/** A double-sided flat patch (sails, wings, roofs): triangles of points [x, y, z]. */
function sheet(M, reg, tris) {
  for (const [a, b, c] of tris) for (const [p, q, r] of [[a, b, c], [a, c, b]]) M.triangles([...p, ...q, ...r], [0, 1, 2], reg);
}

/** An ellipsoid of size [x, y, z] at centre c into reg. */
function ell(M, reg, size, c) {
  const g = new THREE.SphereGeometry(1, 12, 8);
  g.scale(size[0] / 2, size[1] / 2, size[2] / 2);
  g.translate(c[0], c[1], c[2]);
  M.geometry(g, reg);
}

/** A boat hull from the sim's rowing-boat hull (sim/buoyancy.js), its shell into reg. */
function hull(M, reg, H, n = 12, k = 6) {
  const us = [-1, -2 / 3, -1 / 3, 0, 1 / 3, 2 / 3, 1];
  const P = [], I = [];
  for (let i = 0; i <= n; i++) {
    const x = H.x0 + ((H.x1 - H.x0) * i) / n;
    const k0 = H.keel(x), s0 = H.sheer(x);
    for (let r = 0; r <= k; r++) {
      const y = k0 + ((s0 - k0) * r) / k;
      const h = H.half(x, y);
      for (const u of us) P.push(x, y, u * h);
    }
  }
  const row = us.length;
  for (let i = 0; i < n; i++)
    for (let r = 0; r < k; r++) {
      const a = i * (k + 1) * row + r * row, b = a + row;
      for (let j = 0; j < row - 1; j++) I.push(a + j, a + j + 1, b + j, b + j, a + j + 1, b + j + 1);
    }
  M.triangles(P, I, reg);
}

/* ------------------------------------------------------------------ faces and feelings */

/** A dog of pieces: its ears, eyes, pupils, eyelids, brows, jaw, mouth, hair and tail each can be animated (rig/pieceAnim.js). */
function dogFace() {
  const M = new MeshBuild();
  const R = (name, color, material, phys) => M.region(name, color, material, { phys });
  const body = R('Body', '#8a6a44', 'fur', { role: 'body' });
  const head = R('Head', '#96754c', 'fur', { role: 'body' });
  const earL = R('Ear L', '#6e5335', 'fur', { role: 'body' });
  const earR = R('Ear R', '#6e5335', 'fur', { role: 'body' });
  const eyeL = R('Eye L', '#f2efe8', 'glass', { role: 'glass' });
  const eyeR = R('Eye R', '#f2efe8', 'glass', { role: 'glass' });
  const pupilL = R('Pupil L', '#16120e', 'glass', { role: 'glass' });
  const pupilR = R('Pupil R', '#16120e', 'glass', { role: 'glass' });
  const lidL = R('Eyelid L', '#7a5c3a', 'fur', { role: 'body' });
  const lidR = R('Eyelid R', '#7a5c3a', 'fur', { role: 'body' });
  const browL = R('Brow L', '#5f462c', 'fur', { role: 'body' });
  const browR = R('Brow R', '#5f462c', 'fur', { role: 'body' });
  const jaw = R('Jaw', '#c9a98a', 'fur', { role: 'body' });
  const mouth = R('Mouth', '#3a1f1a', 'glass', { role: 'glass' });
  const hair = R('Hair', '#5c422a', 'fur', { role: 'hair' });
  const tail = R('Tail', '#7a5c3a', 'fur', { role: 'tail' });
  M.geometry(block([0.75, 0.36, 0.24], [0, 0.26, 0]), body);
  ell(M, head, [0.38, 0.36, 0.36], [0, 0.5, 0.2]);
  M.geometry(block([0.13, 0.22, 0.05], [-0.14, 0.7, 0.18]), earL);
  M.geometry(block([0.13, 0.22, 0.05], [0.14, 0.7, 0.18]), earR);
  ell(M, eyeL, [0.085, 0.085, 0.06], [-0.085, 0.54, 0.335]);
  ell(M, eyeR, [0.085, 0.085, 0.06], [0.085, 0.54, 0.335]);
  ell(M, pupilL, [0.04, 0.045, 0.035], [-0.085, 0.54, 0.365]);
  ell(M, pupilR, [0.04, 0.045, 0.035], [0.085, 0.54, 0.365]);
  M.geometry(block([0.11, 0.035, 0.04], [-0.085, 0.6, 0.345]), lidL);
  M.geometry(block([0.11, 0.035, 0.04], [0.085, 0.6, 0.345]), lidR);
  M.geometry(block([0.1, 0.025, 0.03], [-0.085, 0.64, 0.345]), browL);
  M.geometry(block([0.1, 0.025, 0.03], [0.085, 0.64, 0.345]), browR);
  M.geometry(block([0.16, 0.09, 0.14], [0, 0.4, 0.34]), jaw);
  M.geometry(block([0.12, 0.025, 0.05], [0, 0.45, 0.39]), mouth);
  ell(M, hair, [0.24, 0.13, 0.34], [0, 0.69, 0.1]);
  M.geometry(bar([0, 0.34, -0.12], [0, 0.5, -0.46], 0.045, 0.03, 8), tail);
  const m = M.mesh(), d = centreOnBase(m);
  const specs = [
    ['Body', 'body'], ['Head', 'head'], ['Ear L', 'ear'], ['Ear R', 'ear'], ['Eye L', 'eye'], ['Eye R', 'eye'], ['Pupil L', 'pupil'], ['Pupil R', 'pupil'],
    ['Eyelid L', 'eyelid'], ['Eyelid R', 'eyelid'], ['Brow L', 'brow'], ['Brow R', 'brow'], ['Jaw', 'jaw'], ['Mouth', 'mouth'], ['Hair', 'hair'], ['Tail', 'tail'],
  ];
  return {
    mesh: m,
    pieces: piecesOf(m, specs.map(([n, role]) => [n, [n], n === 'Eye L' || n === 'Eye R' ? 'glass' : n === 'Hair' || n === 'Tail' ? 'fur' : 'cotton', { role: role === 'body' ? 'body' : 'metal part' }, ['creature part', 'dog', 'emotion']])),
    kind: 'creature',
    physics: { environment: 'land', gravity: 1, buoyancy: 0, wind: 1 },
  };
}

/** A human face of pieces (with a right arm for waving): brows, eyelids, pupils, jaw, mouth, hair. */
function humanFace() {
  const M = new MeshBuild();
  const R = (name, color, material, phys) => M.region(name, color, material, { phys });
  const head = R('Head', '#d7a67c', 'skin', { role: 'body' });
  const hair = R('Hair', '#5a3a22', 'fur', { role: 'hair' });
  const eyeL = R('Eye L', '#f4f1ea', 'glass', { role: 'glass' });
  const eyeR = R('Eye R', '#f4f1ea', 'glass', { role: 'glass' });
  const pupilL = R('Pupil L', '#281a12', 'glass', { role: 'glass' });
  const pupilR = R('Pupil R', '#281a12', 'glass', { role: 'glass' });
  const lidL = R('Eyelid L', '#c99a72', 'skin', { role: 'body' });
  const lidR = R('Eyelid R', '#c99a72', 'skin', { role: 'body' });
  const browL = R('Brow L', '#4a2f1b', 'fur', { role: 'body' });
  const browR = R('Brow R', '#4a2f1b', 'fur', { role: 'body' });
  const jaw = R('Jaw', '#cf9f77', 'skin', { role: 'body' });
  const mouth = R('Mouth', '#8f4a44', 'skin', { role: 'body' });
  const armR = R('Arm R', '#4f7a9a', 'cloth', { role: 'body' });
  ell(M, head, [0.34, 0.42, 0.34], [0, 0.4, 0]);
  ell(M, hair, [0.36, 0.2, 0.36], [0, 0.58, -0.02]);
  ell(M, eyeL, [0.075, 0.065, 0.04], [-0.075, 0.45, 0.155]);
  ell(M, eyeR, [0.075, 0.065, 0.04], [0.075, 0.45, 0.155]);
  ell(M, pupilL, [0.032, 0.036, 0.03], [-0.075, 0.45, 0.175]);
  ell(M, pupilR, [0.032, 0.036, 0.03], [0.075, 0.45, 0.175]);
  M.geometry(block([0.095, 0.03, 0.035], [-0.075, 0.49, 0.16]), lidL);
  M.geometry(block([0.095, 0.03, 0.035], [0.075, 0.49, 0.16]), lidR);
  M.geometry(block([0.1, 0.025, 0.03], [-0.075, 0.525, 0.16]), browL);
  M.geometry(block([0.1, 0.025, 0.03], [0.075, 0.525, 0.16]), browR);
  M.geometry(block([0.16, 0.1, 0.14], [0, 0.25, 0.06]), jaw);
  M.geometry(block([0.11, 0.03, 0.03], [0, 0.24, 0.14]), mouth);
  M.geometry(bar([0.24, 0.3, 0], [0.55, 0.55, 0], 0.055, 0.045, 8), armR);
  const m = M.mesh(), d = centreOnBase(m);
  const specs = [
    ['Head', 'body'], ['Hair', 'hair'], ['Eye L', 'glass'], ['Eye R', 'glass'], ['Pupil L', 'pupil'], ['Pupil R', 'pupil'],
    ['Eyelid L', 'eyelid'], ['Eyelid R', 'eyelid'], ['Brow L', 'brow'], ['Brow R', 'brow'], ['Jaw', 'jaw'], ['Mouth', 'mouth'], ['Arm R', 'arm'],
  ];
  return {
    mesh: m,
    pieces: piecesOf(m, specs.map(([n, role]) => [n, [n], n === 'Hair' || n === 'Brow L' || n === 'Brow R' ? 'fur' : n === 'Arm R' ? 'cloth' : n.startsWith('Eye') || n.startsWith('Pupil') ? 'glass' : 'skin', { role: role === 'body' ? 'body' : 'metal part' }, ['creature part', 'human', 'emotion']])),
    kind: 'creature',
    physics: { environment: 'land', gravity: 1, buoyancy: 0, wind: 1 },
  };
}

/* ------------------------------------------------------------------ vehicles */

function car() {
  const M = new MeshBuild();
  const body = M.region('Body', '#2f5fa8', 'steel', { phys: { role: 'body', hit: 'normal' } });
  const doors = M.region('Doors', '#2f5fa8', 'steel', { phys: { role: 'door', hit: 'normal' } });
  const trunkLid = M.region('Trunk', '#2f5fa8', 'steel', { phys: { role: 'door', body: 'rigid', hit: 'normal' } });
  const trunkBox = M.region('Trunk Box', '#3a4149', 'plastic', { phys: { role: 'body', body: 'rigid', hit: 'normal' } });
  const glass = M.region('Glass', '#8fb6c9', 'glass', { phys: { role: 'glass', hit: 'weak' } });
  M.geometry(block([4.2, 0.55, 1.8], [0, 0.62, 0]), body);
  M.geometry(block([2.1, 0.55, 1.55], [-0.25, 1.2, 0]), body);
  M.geometry(block([0.9, 0.16, 1.7], [1.55, 0.9, 0]), body);
  for (const z of [-0.86, 0.86]) M.geometry(block([0.95, 0.55, 0.06], [-0.25, 0.82, z]), doors);
  // (the trunk at the back: a dark box the objects go in, and its lid on top that lifts open;
  // the box sits a little proud of the rear deck so the inside shows when the lid is up)
  M.geometry(block([1.05, 0.34, 1.5], [-1.55, 0.78, 0]), trunkBox);
  M.geometry(block([1.1, 0.09, 1.6], [-1.53, 0.985, 0]), trunkLid);
  M.geometry(block([0.05, 0.38, 1.42], [0.8, 1.2, 0]), glass);
  M.geometry(block([0.05, 0.34, 1.4], [-1.25, 1.2, 0]), glass);
  // (each wheel is its own pieces: the steel rim (rigid), the rubber band of the tyre (soft, can go
  // flat) and the suspension spring (spring, can break); physics comes from their body types and tags)
  const wheelPieces = [];
  for (const [id, x, z] of [['FL', -1.35, 0.85], ['FR', -1.35, -0.85], ['RL', 1.35, 0.85], ['RR', 1.35, -0.85]]) {
    const rim = M.region(`Wheel ${id}`, '#8a8d92', 'steel', { phys: { role: 'wheel', body: 'rigid', hit: 'normal' } });
    const tyre = M.region(`Tyre ${id}`, '#1b1b1b', 'rubber', { phys: { role: 'wheel', body: 'soft', friction: 0.8, bounce: 0.35, breakForce: 110, hit: 'weak' } });
    const spring = M.region(`Suspension ${id}`, '#5a5d62', 'steel', { phys: { role: 'wheel', body: 'spring', stiffness: 0.5, damping: 0.25, breakForce: 240, hit: 'normal' } });
    M.geometry(bar([x, 0.34, z - 0.08], [x, 0.34, z + 0.08], 0.22, 0.22, 12), rim);
    M.geometry(bar([x, 0.34, z - 0.13], [x, 0.34, z - 0.08], 0.34, 0.34, 14), tyre);
    M.geometry(bar([x, 0.34, z + 0.08], [x, 0.34, z + 0.13], 0.34, 0.34, 14), tyre);
    M.geometry(bar([x, 0.45, z * 0.6], [x, 0.78, z * 0.72], 0.045, 0.045, 8), spring);
    wheelPieces.push([`Wheel ${id}`, [`Wheel ${id}`], 'steel', { role: 'wheel', body: 'rigid' }, ['gear', 'wheel']]);
    wheelPieces.push([`Tyre ${id}`, [`Tyre ${id}`], 'rubber', { role: 'wheel', body: 'soft', friction: 0.8, bounce: 0.35, breakForce: 110, hit: 'weak' }, ['gear', 'tyre']]);
    wheelPieces.push([`Suspension ${id}`, [`Suspension ${id}`], 'steel', { role: 'wheel', body: 'spring', stiffness: 0.5, damping: 0.25, breakForce: 240 }, ['gear', 'suspension']]);
  }
  const m = M.mesh(), d = centreOnBase(m);
  const pivots = [];
  for (const [name, x, z] of [['wheelFL', -1.35, 0.85], ['wheelFR', -1.35, -0.85], ['wheelRL', 1.35, 0.85], ['wheelRR', 1.35, -0.85]]) {
    pivots.push({ name, label: `${name} wheel`, role: 'wheel', at: [x, 0.34, z], axis: [0, 0, 1], min: -4, max: 4, parts: ['Wheels'] });
  }
  return {
    mesh: m,
    rig: shifted({ kind: 'pivots', like: 'car', height: 1.5, length: 4.2, width: 1.8, body: [0, 0.62, 0], pivots }, d),
    pieces: piecesOf(m, [
      ['Body', ['Body'], 'steel', { role: 'body', body: 'rigid', hit: 'normal' }, ['vehicle body']],
      ['Doors', ['Doors'], 'steel', { role: 'door', body: 'rigid' }, ['gear']],
      ['Trunk', ['Trunk'], 'steel', { role: 'door', body: 'rigid' }, ['gear', 'trunk']],
      ['Trunk Box', ['Trunk Box'], 'plastic', { role: 'body', body: 'rigid' }, ['gear', 'trunk']],
      ['Glass', ['Glass'], 'glass', { role: 'glass', body: 'glass', hit: 'weak', breakForce: 90 }, ['glass']],
      ...wheelPieces,
    ]),
    hitZones: [
      { id: 'zone-body', name: 'Body', shape: 'box', center: [0, 0.8, 0], size: [4.2, 1.1, 1.8], multiplier: 1.0, hp: 420, effect: 'none', linkedPart: 'Body' },
      { id: 'zone-glass', name: 'Glass', shape: 'box', center: [-0.2, 1.2, 0], size: [2.2, 0.5, 1.6], multiplier: 2.0, hp: 30, effect: 'break', linkedPart: 'Glass' },
      { id: 'zone-wheels', name: 'Wheels', shape: 'box', center: [0, 0.34, 0], size: [3.6, 0.7, 2.0], multiplier: 1.3, hp: 120, effect: 'slow', linkedPart: 'Wheels' },
    ].map((z) => Z(z, d)),
    physics: { environment: 'land', gravity: 1, buoyancy: 0, wind: 1 },
  };
}

function tank() {
  const M = new MeshBuild();
  const armour = M.region('Armour', '#5b6142', 'steel', { phys: { role: 'armour' } });
  const tracks = M.region('Tracks', '#242522', 'rubber', { phys: { role: 'wheel' } });
  const turret = M.region('Turret', '#666d4b', 'steel', { phys: { role: 'armour' } });
  const gun = M.region('Gun', '#3e4237', 'steel', { phys: { role: 'metal part' } });
  M.geometry(block([7.2, 1.05, 3.3], [0, 1.0, 0]), armour);
  M.geometry(block([6.6, 0.45, 3.0], [0, 0.52, 0]), armour);
  for (const z of [-1.62, 1.62]) {
    M.geometry(block([7.25, 0.78, 0.55], [0, 0.46, z]), tracks);
    for (let i = 0; i < 6; i++) M.geometry(bar([-2.8 + i * 1.12, 0.46, z - 0.3], [-2.8 + i * 1.12, 0.46, z + 0.3], 0.33, 0.33, 10), tracks);
  }
  M.geometry(block([2.65, 0.85, 2.0], [-0.2, 2.0, 0]), turret);
  M.geometry(bar([-0.2, 2.5, 0], [-0.2, 2.72, 0], 0.42, 0.36, 10), turret);
  M.geometry(bar([1.0, 2.15, 0], [6.3, 2.15, 0], 0.13, 0.095, 10), gun);
  M.geometry(bar([5.5, 2.15, 0], [5.8, 2.15, 0], 0.17, 0.17, 10), gun);
  const { m, d } = (() => { const m = M.mesh(), d = centreOnBase(m); return { m, d }; })();
  return {
    mesh: m,
    rig: shifted({ kind: 'pivots', like: 'tank', height: 2.7, length: 7.5, width: 3.8, body: [0, 1.0, 0], pivots: [
      { name: 'turret', label: 'Turret (traverse)', role: 'other', at: [-0.2, 1.72, 0], axis: [0, 1, 0], min: -Math.PI, max: Math.PI, parts: ['Turret'] },
      { name: 'gun', label: 'Gun (elevation)', role: 'gun', parent: 'turret', at: [1.0, 2.15, 0], axis: [0, 0, 1], min: -0.14, max: 0.35, parts: ['Gun'] },
    ] }, d),
    pieces: piecesOf(m, [['Armour', ['Armour'], 'steel', { role: 'armour' }, ['vehicle body']], ['Tracks', ['Tracks'], 'rubber', { role: 'wheel' }, ['gear']], ['Turret', ['Turret'], 'steel', { role: 'armour' }], ['Gun', ['Gun'], 'steel', { role: 'metal part' }, ['gear']]]),
    hitZones: [
      { id: 'zone-hull', name: 'Hull', shape: 'box', center: [0, 1.0, 0], size: [7.2, 1.5, 3.4], multiplier: 0.6, hp: 900, effect: 'none', linkedPart: 'Armour' },
      { id: 'zone-tracks', name: 'Tracks', shape: 'box', center: [0, 0.46, 0], size: [7.3, 0.8, 3.9], multiplier: 1.4, hp: 180, effect: 'slow', linkedPart: 'Tracks' },
      { id: 'zone-turret', name: 'Turret', shape: 'box', center: [-0.2, 2.0, 0], size: [2.7, 0.9, 2.0], multiplier: 0.8, hp: 350, effect: 'none', linkedPart: 'Turret' },
      { id: 'zone-gun', name: 'Gun', shape: 'box', center: [3.0, 2.15, 0], size: [5.2, 0.3, 0.3], multiplier: 1.2, hp: 120, effect: 'none', linkedPart: 'Gun' },
    ].map((z) => Z(z, d)),
    physics: { environment: 'land', gravity: 1, buoyancy: 0, wind: 1 },
  };
}

function helicopter() {
  const M = new MeshBuild();
  const body = M.region('Fuselage', '#425343', 'steel', { phys: { role: 'body' } });
  const glass = M.region('Glass', '#8fb6c9', 'glass', { phys: { role: 'glass' } });
  const tail = M.region('Tail', '#39473a', 'steel', { phys: { role: 'body' } });
  const roto = M.region('MainRotor', '#2d302f', 'steel', { phys: { role: 'metal part' } });
  const troto = M.region('TailRotor', '#2d302f', 'steel', { phys: { role: 'metal part' } });
  const skid = M.region('Skids', '#2b2c2b', 'steel', { phys: { role: 'metal part' } });
  ell(M, body, [2.4, 2.0, 2.2], [0.2, 2.05, 0]);
  ell(M, glass, [1.5, 1.3, 1.8], [1.05, 2.15, 0]);
  M.geometry(bar([-1.0, 2.05, 0], [-5.8, 2.35, 0], 0.48, 0.18, 10), tail);
  M.geometry(block([1.1, 1.4, 0.16], [-5.4, 2.7, 0]), tail);
  M.geometry(bar([0, 2.85, 0], [0, 3.3, 0], 0.14, 0.11, 8), roto);
  M.geometry(block([0.28, 0.1, 9.2], [0, 3.32, 0]), roto);
  M.geometry(block([9.2, 0.1, 0.28], [0, 3.32, 0]), roto);
  M.geometry(bar([-5.6, 2.3, 0.2], [-5.6, 3.5, 0.2], 0.12, 0.12, 8), troto);
  M.geometry(block([0.32, 0.08, 2.0], [-5.6, 2.8, 0.2]), troto);
  for (const z of [-0.85, 0.85]) {
    M.geometry(bar([-1.7, 0.22, z], [2.0, 0.22, z], 0.075, 0.075, 8), skid);
    M.geometry(bar([-0.7, 0.3, z], [-0.3, 1.35, z * 0.55], 0.05, 0.05, 8), skid);
    M.geometry(bar([1.0, 0.3, z], [0.7, 1.35, z * 0.55], 0.05, 0.05, 8), skid);
  }
  const m = M.mesh(), d = centreOnBase(m);
  return {
    mesh: m,
    rig: shifted({ kind: 'pivots', like: 'helicopter', height: 3.4, length: 9.2, width: 9.2, body: [0, 2.05, 0], pivots: [
      { name: 'mainRotor', label: 'Main rotor', role: 'other', at: [0, 3.32, 0], axis: [0, 1, 0], min: 0, max: TAU, parts: ['MainRotor'] },
      { name: 'tailRotor', label: 'Tail rotor', role: 'other', at: [-5.6, 2.8, 0.2], axis: [0, 0, 1], min: 0, max: TAU, parts: ['TailRotor'] },
    ] }, d),
    pieces: piecesOf(m, [['Fuselage', ['Fuselage'], 'steel', { role: 'body' }, ['vehicle body']], ['Glass', ['Glass'], 'glass', { role: 'glass' }], ['Tail', ['Tail'], 'steel', { role: 'body' }], ['MainRotor', ['MainRotor'], 'steel', { role: 'metal part' }, ['gear']], ['TailRotor', ['TailRotor'], 'steel', { role: 'metal part' }, ['gear']], ['Skids', ['Skids'], 'steel', { role: 'metal part' }]]),
    hitZones: [
      { id: 'zone-cabin', name: 'Cabin', shape: 'sphere', center: [0.2, 2.05, 0], size: [2.4, 2.0, 2.2], multiplier: 0.9, hp: 220, effect: 'smoke', linkedPart: 'Fuselage' },
      { id: 'zone-cockpit', name: 'Cockpit glass', shape: 'sphere', center: [1.05, 2.15, 0], size: [1.4, 1.2, 1.6], multiplier: 1.5, hp: 70, effect: 'break', linkedPart: 'Glass' },
      { id: 'zone-rotor', name: 'Main rotor', shape: 'cylinder', center: [0, 3.32, 0], size: [9.2, 0.25, 9.2], multiplier: 1.3, hp: 120, effect: 'slow', linkedPart: 'MainRotor' },
      { id: 'zone-tail', name: 'Tail boom', shape: 'box', center: [-3.8, 2.2, 0], size: [4.8, 0.8, 0.8], multiplier: 1.4, hp: 120, effect: 'break', linkedPart: 'Tail' },
    ].map((z) => Z(z, d)),
    physics: { environment: 'air', gravity: 1, buoyancy: 0, wind: 1 },
  };
}

function jet() {
  const M = new MeshBuild();
  const body = M.region('Fuselage', '#6a7176', 'steel', { phys: { role: 'body' } });
  const glass = M.region('Glass', '#7fa9bd', 'glass', { phys: { role: 'glass' } });
  const wings = M.region('Wings', '#596064', 'steel', { phys: { role: 'body' } });
  const tail = M.region('Tail', '#596064', 'steel', { phys: { role: 'body' } });
  const rudder = M.region('Rudder', '#4c5357', 'steel', { phys: { role: 'body' } });
  const exhaust = M.region('Exhaust', '#2b2d2f', 'steel', { phys: { role: 'metal part' } });
  ell(M, body, [1.35, 1.05, 11], [0.2, 2.15, 0]);
  ell(M, body, [0.95, 0.75, 3.2], [5.3, 2.15, 0]);
  ell(M, glass, [0.82, 0.6, 1.9], [2.3, 2.55, 0]);
  for (const z of [-1, 1]) {
    sheet(M, wings, [[[0.9, 2.0, z * 0.65], [-2.6, 1.95, z * 4.7], [-2.0, 1.98, z * 0.65]], [[-2.6, 1.95, z * 4.7], [-3.0, 1.95, z * 4.5], [-2.0, 1.98, z * 0.65]]]);
    M.geometry(bar([-4.3, 2.12, z * 0.2], [-5.1, 2.12, z * 1.75], 0.1, 0.05, 6), tail);
    M.geometry(block([1.5, 0.1, z * 1.7], [-4.7, 2.12, z * 1.0]), tail);
  }
  sheet(M, tail, [[[-3.7, 2.6, 0], [-5.3, 4.3, 0], [-5.3, 2.6, 0]], [[-5.3, 4.3, 0], [-5.9, 4.1, 0], [-5.3, 2.6, 0]]]);
  M.geometry(bar([-5.0, 2.15, 0], [-6.2, 2.15, 0], 0.52, 0.46, 12), exhaust);
  M.geometry(bar([-5.3, 3.0, 0], [-5.9, 4.2, 0], 0.1, 0.05, 6), rudder);
  const m = M.mesh(), d = centreOnBase(m);
  return {
    mesh: m,
    rig: shifted({ kind: 'pivots', like: 'jet', height: 4.3, length: 12, width: 9.6, body: [0, 2.15, 0], pivots: [
      { name: 'rudder', label: 'Rudder', role: 'other', at: [-5.35, 3.0, 0], axis: [0, 0, 1], min: -0.45, max: 0.45, parts: ['Rudder'] },
    ] }, d),
    pieces: piecesOf(m, [['Fuselage', ['Fuselage'], 'steel', { role: 'body' }, ['vehicle body']], ['Canopy', ['Glass'], 'glass', { role: 'glass' }], ['Wings', ['Wings'], 'steel', { role: 'body' }], ['Tail', ['Tail'], 'steel', { role: 'body' }], ['Rudder', ['Rudder'], 'steel', { role: 'body' }], ['Exhaust', ['Exhaust'], 'steel', { role: 'metal part' }]]),
    hitZones: [
      { id: 'zone-nose', name: 'Nose', shape: 'sphere', center: [5.3, 2.15, 0], size: [1.0, 0.8, 3.2], multiplier: 1.0, hp: 120, effect: 'smoke', linkedPart: 'Fuselage' },
      { id: 'zone-cockpit', name: 'Canopy', shape: 'sphere', center: [2.3, 2.55, 0], size: [0.9, 0.7, 2.0], multiplier: 1.6, hp: 60, effect: 'break', linkedPart: 'Glass' },
      { id: 'zone-wings', name: 'Wings', shape: 'box', center: [-1.2, 1.98, 0], size: [3.6, 0.3, 9.4], multiplier: 1.1, hp: 240, effect: 'slow', linkedPart: 'Wings' },
      { id: 'zone-engine', name: 'Exhaust', shape: 'cylinder', center: [-5.6, 2.15, 0], size: [1.1, 1.2, 1.1], multiplier: 1.3, hp: 140, effect: 'fire', linkedPart: 'Exhaust' },
    ].map((z) => Z(z, d)),
    physics: { environment: 'air', gravity: 1, buoyancy: 0, wind: 1 },
  };
}

function boat(kind) {
  const opts = {
    rowboat: { label: 'rowboat', H: { length: 4.3, beam: 1.45, depth: 0.62 }, color: '#7b5230', cabin: false, sail: false, motor: false },
    motorboat: { label: 'motorboat', H: { length: 5.6, beam: 1.9, depth: 0.8 }, color: '#e4e1d8', cabin: true, sail: false, motor: true },
    dinghy: { label: 'sailing dinghy', H: { length: 4.6, beam: 1.6, depth: 0.68 }, color: '#3b6b8c', cabin: false, sail: true, motor: false },
    canoe: { label: 'canoe', H: { length: 4.8, beam: 0.95, depth: 0.42 }, color: '#a45a2a', cabin: false, sail: false, motor: false, canoe: true },
  }[kind];
  const M = new MeshBuild();
  const H = rowBoatHull(opts.H);
  const hullR = M.region('Hull', opts.color, 'oak', { phys: { role: 'body' } });
  const deck = M.region('Deck', '#b08a5a', 'pine', { phys: { role: 'body' } });
  hull(M, hullR, H);
  const deckW = H.width(0) * 1.55;
  M.geometry(block([H.L * 0.72, 0.07, Math.max(0.35, deckW)], [0, 0.2, 0]), deck);
  for (const x of [-H.L * 0.24, 0, H.L * 0.24]) M.geometry(block([0.24, 0.08, Math.max(0.3, H.width(x / (H.L / 2) * 1.1) * 1.45)], [x, H.sheer(x) - 0.08, 0]), deck);
  const parts = [['Hull', ['Hull'], 'oak', { role: 'body' }, ['vehicle body']], ['Deck', ['Deck'], 'pine', { role: 'body' }]];
  const pivots = [];
  let cabin = false, sail = false, motor = false;
  if (opts.cabin) {
    cabin = M.region('Cabin', '#d9d2c2', 'fabric', { phys: { role: 'body' } });
    const glass = M.region('Windscreen', '#9cc4d4', 'glass', { phys: { role: 'glass' } });
    M.geometry(block([1.7, 0.72, 1.35], [0.2, 0.84, 0]), cabin);
    M.geometry(block([0.08, 0.42, 1.15], [1.06, 1.42, 0]), glass);
    M.geometry(block([2.2, 0.08, 1.55], [0.1, 1.24, 0]), deck);
    parts.push(['Cabin', ['Cabin'], 'fabric', { role: 'body' }], ['Windscreen', ['Windscreen'], 'glass', { role: 'glass' }]);
  }
  if (opts.motor) {
    motor = M.region('Outboard', '#2f3236', 'steel', { phys: { role: 'engine' } });
    M.geometry(block([0.55, 0.55, 0.4], [-H.L / 2 - 0.18, H.sheer(-H.L / 2) - 0.1, 0]), motor);
    M.geometry(bar([-H.L / 2 - 0.18, H.sheer(-H.L / 2) - 0.2, 0], [-H.L / 2 - 0.18, 0.15, 0], 0.07, 0.05, 8), motor);
    pivots.push({ name: 'outboard', label: 'Outboard motor (steer)', role: 'rudder', at: [-H.L / 2 - 0.18, H.sheer(-H.L / 2) - 0.1, 0], axis: [0, 1, 0], min: -0.7, max: 0.7, parts: ['Outboard'] });
    parts.push(['Outboard', ['Outboard'], 'steel', { role: 'engine' }, ['gear']]);
  }
  if (opts.sail) {
    sail = true;
    const mast = M.region('Mast', '#a88a5c', 'pine', { phys: { role: 'mast' } });
    const cloth = M.region('Sail', '#eae5d5', 'cotton', { phys: { role: 'sail' } });
    const x = 0.25;
    M.geometry(bar([x, 0.18, 0], [x, 5.2, 0], 0.065, 0.04, 8), mast);
    M.geometry(bar([x, 1.0, 0], [x, 1.0, 1.9], 0.045, 0.035, 6), mast);
    sheet(M, cloth, [[[x, 5.1, 0.05], [x, 1.1, 1.85], [x, 1.1, 0.08]]]);
    const rudder = M.region('Rudder', '#6b4a2e', 'oak', { phys: { role: 'body' } });
    M.geometry(block([0.5, 0.85, 0.08], [-H.L / 2 + 0.2, 0.28, 0]), rudder);
    pivots.push({ name: 'sail', label: 'Sail and boom (swing)', role: 'other', at: [x, 1.0, 0], axis: [0, 1, 0], min: -0.9, max: 0.9, parts: ['Sail'] });
    pivots.push({ name: 'rudder', label: 'Rudder', role: 'rudder', at: [-H.L / 2 + 0.2, 0.28, 0], axis: [0, 1, 0], min: -0.7, max: 0.7, parts: ['Rudder'] });
    parts.push(['Mast', ['Mast'], 'pine', { role: 'mast' }], ['Sail', ['Sail'], 'cotton', { role: 'sail' }], ['Rudder', ['Rudder'], 'oak', { role: 'body' }]);
  }
  if (kind === 'rowboat') {
    const oars = M.region('Oars', '#b58b5e', 'pine', { phys: { role: 'handle' } });
    for (const z of [-0.56, 0.56]) {
      M.geometry(bar([-0.4, 0.62, z], [1.9, 0.55, z * 1.45], 0.032, 0.032, 6), oars);
      M.geometry(block([0.65, 0.035, 0.2], [1.95, 0.55, z * 1.45]), oars);
    }
    pivots.push({ name: 'oars', label: 'Oars (sweep)', role: 'other', at: [0.2, 0.68, 0], axis: [0, 0, 1], min: -0.45, max: 0.45, parts: ['Oars'] });
    parts.push(['Oars', ['Oars'], 'pine', { role: 'handle' }, ['gear']]);
  }
  if (kind === 'canoe') {
    const paddles = M.region('Paddles', '#c49a68', 'pine', { phys: { role: 'handle' } });
    M.geometry(bar([-1.2, 0.42, 0.22], [1.2, 0.42, 0.38], 0.03, 0.03, 6), paddles);
    M.geometry(block([0.55, 0.04, 0.22], [1.32, 0.42, 0.39]), paddles);
    pivots.push({ name: 'paddles', label: 'Paddles', role: 'other', at: [0, 0.42, 0.3], axis: [0, 0, 1], min: -0.5, max: 0.5, parts: ['Paddles'] });
    parts.push(['Paddles', ['Paddles'], 'pine', { role: 'handle' }, ['gear']]);
  }
  const m = M.mesh(), d = centreOnBase(m);
  return {
    mesh: m,
    rig: shifted({ kind: 'pivots', like: 'boat', height: sail ? 5.3 : 1.4, length: H.L, width: H.B, body: [0, 0.4, 0], pivots }, d),
    pieces: piecesOf(m, parts),
    hitZones: [
      { id: 'zone-hull', name: 'Hull', shape: 'box', center: [0, 0.42, 0], size: [H.L, 0.75, H.B], multiplier: 0.8, hp: 260, effect: 'none', linkedPart: 'Hull' },
      ...(cabin ? [{ id: 'zone-cabin', name: 'Cabin', shape: 'box', center: [0.2, 0.95, 0], size: [1.7, 0.9, 1.35], multiplier: 1.2, hp: 90, effect: 'break', linkedPart: 'Cabin' }] : []),
      ...(motor ? [{ id: 'zone-motor', name: 'Outboard', shape: 'box', center: [-H.L / 2 - 0.18, 0.55, 0], size: [0.6, 0.9, 0.45], multiplier: 1.5, hp: 70, effect: 'fuel', linkedPart: 'Outboard' }] : []),
      ...(sail ? [{ id: 'zone-sail', name: 'Sail', shape: 'box', center: [0.25, 2.7, 0.8], size: [0.25, 3.8, 2.0], multiplier: 1.8, hp: 50, effect: 'break', linkedPart: 'Sail' }] : []),
    ].map((z) => Z(z, d)),
    physics: { environment: 'sea', gravity: 1, buoyancy: 1, wind: 1 },
  };
}

function catapult() {
  const M = new MeshBuild();
  const frame = M.region('Frame', '#7a5a36', 'oak', { phys: { role: 'body' } });
  const wheels = M.region('Wheels', '#6e5031', 'oak', { phys: { role: 'wheel' } });
  const arm = M.region('Arm', '#8a663d', 'oak', { phys: { role: 'body' } });
  const bucket = M.region('Bucket', '#4f4f4f', 'steel', { phys: { role: 'metal part' } });
  const rope = M.region('Rope', '#b79a6c', 'cotton', { phys: { role: 'handle' } });
  for (const z of [-0.62, 0.62]) {
    M.geometry(block([3.0, 0.24, 0.22], [0, 0.62, z]), frame);
    M.geometry(block([0.22, 2.2, 0.22], [-0.45, 1.65, z]), frame);
    M.geometry(block([0.22, 1.5, 0.22], [0.8, 1.3, z]), frame);
    M.geometry(block([1.5, 0.18, 0.2], [0.15, 1.1, z]), frame);
    for (const x of [-0.95, 0.95]) M.geometry(bar([x, 0.46, z - 0.16], [x, 0.46, z + 0.16], 0.46, 0.46, 12), wheels);
  }
  M.geometry(bar([0, 1.0, -0.62], [0, 1.0, 0.62], 0.13, 0.13, 8), frame);
  M.geometry(bar([0.9, 1.55, 0], [-2.35, 3.3, 0], 0.13, 0.08, 8), arm);
  M.geometry(bar([-2.25, 3.1, 0], [-2.35, 3.3, 0], 0.28, 0.26, 10), bucket);
  M.geometry(bar([-2.3, 3.15, 0], [-1.2, 1.0, 0], 0.025, 0.025, 6), rope);
  const m = M.mesh(), d = centreOnBase(m);
  return {
    mesh: m,
    rig: shifted({ kind: 'pivots', like: 'catapult', height: 3.5, length: 4.2, width: 1.8, body: [0, 1.0, 0], pivots: [
      { name: 'wheels', label: 'Wheels (roll)', role: 'wheel', at: [0, 0.46, 0], axis: [0, 0, 1], min: 0, max: TAU, parts: ['Wheels'] },
      { name: 'arm', label: 'Throwing arm', role: 'other', at: [0, 1.0, 0], axis: [0, 0, 1], min: -2.6, max: 0.4, parts: ['Arm', 'Bucket', 'Rope'] },
    ] }, d),
    pieces: piecesOf(m, [['Frame', ['Frame'], 'oak', { role: 'body' }, ['vehicle body']], ['Wheels', ['Wheels'], 'oak', { role: 'wheel' }, ['gear']], ['Arm', ['Arm'], 'oak', { role: 'body' }, ['gear']], ['Bucket', ['Bucket'], 'steel', { role: 'metal part' }], ['Rope', ['Rope'], 'cotton', { role: 'handle' }]]),
    hitZones: [
      { id: 'zone-frame', name: 'Frame', shape: 'box', center: [0, 1.1, 0], size: [3.2, 2.2, 1.7], multiplier: 1.0, hp: 220, effect: 'break', linkedPart: 'Frame' },
      { id: 'zone-arm', name: 'Throwing arm', shape: 'box', center: [-0.8, 2.4, 0], size: [3.5, 2.0, 0.4], multiplier: 1.3, hp: 110, effect: 'break', linkedPart: 'Arm' },
      { id: 'zone-wheels', name: 'Wheels', shape: 'box', center: [0, 0.46, 0], size: [2.4, 0.95, 1.8], multiplier: 1.2, hp: 130, effect: 'slow', linkedPart: 'Wheels' },
    ].map((z) => Z(z, d)),
    physics: { environment: 'land', gravity: 1, buoyancy: 0, wind: 1 },
  };
}

/* ------------------------------------------------------------------ creatures: hoofed animals and birds */

const COAT = { horse: '#5a2d17', deer: '#7a4425', cattle: '#8a5e3a', sheep: '#d7d1c2', boar: '#54402e', fox: '#b8582a', elephant: '#77736e' };
const RIG_LIKE = { horse: 'horse', deer: 'deer', cattle: 'cattle', sheep: 'sheep' };
const BODY_SHAPE = {
  horse: [2.15, 0.78, 0.72], deer: [2.1, 0.72, 0.62], cattle: [2.05, 0.88, 0.78], sheep: [1.95, 0.74, 0.7],
  boar: [1.85, 0.66, 0.68], fox: [2.35, 0.52, 0.46], elephant: [1.75, 0.9, 0.92],
};

function quadruped(species) {
  const S = SPECIES[species];
  const shape = S.body ?? 'horse';
  const s = S.shoulder;
  const [lenK, bodyH, bodyW] = BODY_SHAPE[shape] ?? BODY_SHAPE.horse;
  const L = s * lenK;
  const color = COAT[shape] ?? '#8a6a4a';
  const M = new MeshBuild();
  const body = M.region('Body', color, 'skin', { phys: { role: 'body' } });
  const head = M.region('Head', color, 'skin', { phys: { role: 'body' } });
  const legs = M.region('Legs', '#463526', 'skin', { phys: { role: 'body' } });
  const tail = M.region('Tail', color, 'cotton', { phys: { role: 'tail' } });
  ell(M, body, [s * bodyW, s * bodyH, L * 0.72], [0, s * 0.66, -L * 0.02]);
  if (shape === 'elephant') {
    ell(M, body, [s * 0.55, s * 0.55, s * 0.55], [0, s * 1.0, L * 0.34]);
    ell(M, head, [s * 0.36, s * 0.4, s * 0.34], [0, s * 1.08, L * 0.46]);
    M.geometry(bar([0, s * 0.96, L * 0.58], [0, s * 0.22, L * 0.66], s * 0.085, s * 0.055, 8), head);
    for (const x of [-1, 1]) ell(M, head, [s * 0.08, s * 0.62, s * 0.46], [x * s * 0.28, s * 1.05, L * 0.36]);
  } else {
    M.geometry(bar([0, s * 0.72, L * 0.24], [0, s * 0.93, L * 0.48], s * 0.15, s * 0.095, 8), body);
    ell(M, head, [s * 0.21, s * 0.23, s * 0.36], [0, s * 0.99, L * 0.53]);
    if (shape === 'fox') for (const x of [-1, 1]) {
      M.geometry(bar([x * s * 0.08, s * 1.08, L * 0.46], [x * s * 0.09, s * 1.24, L * 0.44], s * 0.04, s * 0.01, 5), head);
      ell(M, tail, [s * 0.13, s * 0.13, s * 0.3], [0, s * 0.58, -L * 0.56]);
    }
    if (shape === 'deer') for (const x of [-1, 1]) {
      M.geometry(bar([x * s * 0.05, s * 1.09, L * 0.5], [x * s * 0.12, s * 1.4, L * 0.44], s * 0.025, s * 0.018, 5), head);
      M.geometry(bar([x * s * 0.12, s * 1.4, L * 0.44], [x * s * 0.2, s * 1.55, L * 0.32], s * 0.018, s * 0.01, 5), head);
      M.geometry(bar([x * s * 0.1, s * 1.3, L * 0.46], [x * s * 0.06, s * 1.48, L * 0.56], s * 0.016, s * 0.01, 5), head);
    }
    if (shape === 'cattle') for (const x of [-1, 1]) M.geometry(bar([x * s * 0.06, s * 1.08, L * 0.48], [x * s * 0.22, s * 1.14, L * 0.46], s * 0.035, s * 0.012, 5), head);
    if (shape === 'sheep') for (const x of [-1, 1]) ell(M, head, [s * 0.14, s * 0.14, s * 0.14], [x * s * 0.16, s * 0.94, L * 0.45]);
    if (shape === 'boar') for (const x of [-1, 1]) M.geometry(bar([x * s * 0.07, s * 0.93, L * 0.68], [x * s * 0.09, s * 1.02, L * 0.74], s * 0.025, s * 0.008, 5), head);
  }
  for (const z of [L * 0.26, -L * 0.27]) for (const x of [-s * 0.115, s * 0.115])
    M.geometry(bar([x, s * 0.62, z], [x, 0.02, z], s * 0.06, s * 0.035, 7), legs);
  M.geometry(bar([0, s * 0.74, -L * 0.35], [0, shape === 'sheep' || shape === 'fox' ? s * 0.88 : s * 0.28, -L * (shape === 'fox' ? 0.62 : 0.5)], s * 0.04, s * 0.02, 6), tail);
  const m = M.mesh();
  const rig = fitQuadruped(m.pos, { forward: '+z', like: RIG_LIKE[shape] ?? 'horse' });
  const d = centreOnBase(m);
  const B = rig.bones;
  const at = (x, y, z) => [+(x + d[0]).toFixed(3), +(y + d[1]).toFixed(3), +(z + d[2]).toFixed(3)];
  return {
    mesh: m,
    rig,
    pieces: piecesOf(m, [['Body', ['Body'], 'skin', { role: 'body' }], ['Head', ['Head'], 'skin', { role: 'body' }], ['Legs', ['Legs'], 'skin', { role: 'body' }], ['Tail', ['Tail'], 'cotton', { role: 'tail' }]]),
    hitZones: [
      { id: 'zone-body', name: 'Body', shape: 'sphere', center: at(B.body[0], B.body[1], B.body[2]), size: [s * bodyW * 1.1, s * bodyH * 1.2, L * 0.78], multiplier: 1.0, hp: Math.max(30, Math.round(S.kg * 0.45)), effect: 'blood', linkedPart: 'Body' },
      { id: 'zone-head', name: 'Head', shape: 'sphere', center: at(B.head[0], B.head[1], B.head[2]), size: [s * 0.34, s * 0.36, s * 0.5], multiplier: 2.0, hp: Math.max(10, Math.round(S.kg * 0.12)), effect: 'fatal', linkedPart: 'Head' },
      { id: 'zone-legs', name: 'Legs', shape: 'box', center: at(0, s * 0.28, 0), size: [s * 0.42, s * 0.56, L * 0.64], multiplier: 1.4, hp: Math.max(15, Math.round(S.kg * 0.15)), effect: 'slow', linkedPart: 'Legs' },
    ],
    physics: { environment: 'land', gravity: 1, buoyancy: shape === 'holstein' ? 0 : 0, wind: 1 },
  };
}

const BIRD = {
  crow: { color: '#141416', beak: '#34322d', length: 0.47, span: 0.95, kg: 0.5 },
  gull: { color: '#c9d0d5', beak: '#e6c23d', length: 0.6, span: 1.4, kg: 1.0 },
  pigeon: { color: '#858d9a', beak: '#d6a875', length: 0.32, span: 0.65, kg: 0.33 },
  buzzard: { color: '#72543a', beak: '#b7986a', length: 0.54, span: 1.22, kg: 0.9 },
  eagle: { color: '#5b4028', beak: '#d6b14c', length: 0.85, span: 2.1, kg: 4.5 },
};

function bird(species) {
  const P = BIRD[species];
  const L = P.length, half = P.span / 2, h = L * 0.55;
  const M = new MeshBuild();
  const body = M.region('Body', P.color, 'cotton', { phys: { role: 'body' } });
  const head = M.region('Head', P.color, 'cotton', { phys: { role: 'body' } });
  const wingL = M.region('WingL', P.color, 'cotton', { phys: { role: 'body' } });
  const wingR = M.region('WingR', P.color, 'cotton', { phys: { role: 'body' } });
  const tail = M.region('Tail', P.color, 'cotton', { phys: { role: 'tail' } });
  const legs = M.region('Legs', P.beak, 'steel', { phys: { role: 'metal part' } });
  ell(M, body, [h * 1.25, h * 1.15, L * 0.58], [0, h * 0.95, 0]);
  ell(M, head, [h * 0.62, h * 0.62, L * 0.24], [0, h * 1.32, L * 0.34]);
  M.geometry(bar([0, h * 1.3, L * 0.44], [0, h * 1.24, L * 0.58], h * 0.08, h * 0.025, 6), head);
  for (const z of [-h * 0.28, h * 0.28]) M.geometry(bar([0, h * 0.55, 0], [0, 0, z], h * 0.028, h * 0.022, 5), legs);
  for (const [reg, sgn] of [[wingL, 1], [wingR, -1]]) {
    const tip = [0, h * 1.05, sgn * half];
    const lead = [L * 0.16, h * 1.0, sgn * 0.14];
    const back = [-L * 0.22, h * 0.92, sgn * 0.14];
    sheet(M, reg, [[lead, tip, back], [tip, [0, h * 0.99, sgn * half * 0.58], back]]);
  }
  sheet(M, tail, [[[-L * 0.24, h * 0.92, 0], [-L * 0.58, h * 0.98, L * 0.22], [-L * 0.52, h * 0.96, 0]], [[-L * 0.24, h * 0.92, 0], [-L * 0.52, h * 0.96, 0], [-L * 0.58, h * 0.98, -L * 0.22]]]);
  const m = M.mesh(), d = centreOnBase(m);
  return {
    mesh: m,
    rig: shifted({ kind: 'pivots', like: 'bird', height: h * 1.5, length: L, width: P.span, body: [0, h * 0.95, 0], pivots: [
      { name: 'head', label: 'Head', role: 'other', at: [0, h * 1.28, L * 0.26], axis: [0, 1, 0], min: -1.2, max: 1.2, parts: ['Head'] },
      { name: 'wingL', label: 'Wing (left)', role: 'other', at: [0, h * 1.0, 0.14], axis: [1, 0, 0], min: -1.25, max: 1.1, parts: ['WingL'] },
      { name: 'wingR', label: 'Wing (right)', role: 'other', at: [0, h * 1.0, -0.14], axis: [1, 0, 0], min: -1.25, max: 1.1, parts: ['WingR'] },
      { name: 'tail', label: 'Tail', role: 'other', at: [-L * 0.24, h * 0.92, 0], axis: [1, 0, 0], min: -0.6, max: 0.6, parts: ['Tail'] },
    ] }, d),
    pieces: piecesOf(m, [['Body', ['Body'], 'cotton', { role: 'body' }], ['Head', ['Head'], 'cotton', { role: 'body' }], ['WingL', ['WingL'], 'cotton', { role: 'body' }, ['creature part']], ['WingR', ['WingR'], 'cotton', { role: 'body' }, ['creature part']], ['Tail', ['Tail'], 'cotton', { role: 'tail' }], ['Legs', ['Legs'], 'steel', { role: 'metal part' }]]),
    hitZones: [
      { id: 'zone-body', name: 'Body', shape: 'sphere', center: [0, h * 0.95, 0], size: [h * 1.1, h * 1.1, L * 0.6], multiplier: 1.0, hp: Math.max(8, Math.round(P.kg * 14)), effect: 'blood', linkedPart: 'Body' },
      { id: 'zone-head', name: 'Head', shape: 'sphere', center: [0, h * 1.32, L * 0.34], size: [h * 0.55, h * 0.55, L * 0.25], multiplier: 1.8, hp: Math.max(4, Math.round(P.kg * 5)), effect: 'fatal', linkedPart: 'Head' },
      { id: 'zone-wings', name: 'Wings', shape: 'box', center: [0, h * 1.0, 0], size: [L * 0.34, h * 0.35, P.span], multiplier: 1.5, hp: Math.max(6, Math.round(P.kg * 7)), effect: 'slow', linkedPart: 'WingL' },
    ].map((z) => Z(z, d)),
    physics: { environment: 'air', gravity: 1, buoyancy: 0, wind: 1 },
  };
}

function dragon() {
  const M = new MeshBuild();
  const body = M.region('Body', '#6b4a2a', 'skin', { phys: { role: 'body' } });
  const neck = M.region('Neck', '#7a5834', 'skin', { phys: { role: 'body' } });
  const head = M.region('Head', '#86633c', 'skin', { phys: { role: 'body' } });
  const tail0 = M.region('Tail0', '#6b4a2a', 'skin', { phys: { role: 'body' } });
  const tail1 = M.region('Tail1', '#6b4a2a', 'skin', { phys: { role: 'body' } });
  const tail2 = M.region('Tail2', '#6b4a2a', 'skin', { phys: { role: 'body' } });
  const wingL = M.region('WingL', '#7e4b2e', 'cotton', { phys: { role: 'body' } });
  const wingR = M.region('WingR', '#7e4b2e', 'cotton', { phys: { role: 'body' } });
  const legs = M.region('Legs', '#4e3620', 'skin', { phys: { role: 'body' } });
  M.geometry(bar([-2.2, 1.8, 0], [1.3, 1.95, 0], 0.68, 0.56, 10), body);
  M.geometry(bar([1.1, 1.95, 0], [2.8, 2.68, 0], 0.4, 0.27, 9), neck);
  ell(M, head, [1.05, 0.62, 0.68], [3.2, 2.72, 0]);
  M.geometry(bar([3.55, 2.66, 0], [4.0, 2.55, 0], 0.2, 0.08, 7), head);
  for (const z of [-0.24, 0.24]) {
    M.geometry(bar([2.9, 2.92, z], [2.55, 3.5, z * 1.5], 0.07, 0.02, 6), head);
    M.geometry(bar([3.45, 2.6, z * 0.7], [3.55, 2.25, z * 0.6], 0.035, 0.015, 5), head);
  }
  M.geometry(bar([-2.15, 1.75, 0], [-4.0, 1.42, 0], 0.44, 0.28, 9), tail0);
  M.geometry(bar([-4.0, 1.42, 0], [-5.7, 1.2, 0], 0.28, 0.16, 8), tail1);
  M.geometry(bar([-5.7, 1.2, 0], [-7.25, 0.92, 0], 0.16, 0.04, 7), tail2);
  for (const [reg, sgn] of [[wingL, 1], [wingR, -1]]) {
    const shoulder = [0.55, 2.35, sgn * 0.45];
    const elbow = [0.2, 2.95, sgn * 1.9];
    const wrist = [0.7, 3.15, sgn * 3.5];
    const tip = [-0.3, 2.7, sgn * 3.9];
    M.geometry(bar(shoulder, elbow, 0.11, 0.08, 6), reg);
    M.geometry(bar(elbow, wrist, 0.08, 0.05, 6), reg);
    sheet(M, reg, [[shoulder, elbow, [0.2, 2.75, sgn * 1.8]], [elbow, wrist, [0.1, 2.7, sgn * 1.9]], [wrist, tip, [0, 2.5, sgn * 2.2]], [shoulder, [0, 2.5, sgn * 1.9], [0.2, 2.75, sgn * 1.8]], [shoulder, [-0.9, 2.1, sgn * 0.6], [0, 2.5, sgn * 1.9]]]);
  }
  for (const x of [0.9, -1.2]) for (const z of [-0.5, 0.5]) {
    M.geometry(bar([x, 1.65, z], [x + 0.1, 0.5, z * 1.25], 0.18, 0.12, 7), legs);
    M.geometry(bar([x + 0.1, 0.5, z * 1.25], [x + 0.22, 0.16, z * 1.35], 0.12, 0.09, 7), legs);
    M.geometry(bar([x + 0.16, 0.14, z * 1.35], [x + 0.45, 0.1, z * 1.35], 0.08, 0.03, 6), legs);
  }
  const m = M.mesh(), d = centreOnBase(m);
  return {
    mesh: m,
    rig: shifted({ kind: 'pivots', like: 'dragon', height: 3.5, length: 11.3, width: 8, body: [-0.5, 1.95, 0], pivots: [
      { name: 'neck', label: 'Neck', role: 'other', at: [1.1, 1.95, 0], axis: [0, 0, 1], min: -0.5, max: 0.6, parts: ['Neck'] },
      { name: 'head', label: 'Head', role: 'other', parent: 'neck', at: [2.65, 2.6, 0], axis: [0, 1, 0], min: -0.7, max: 0.7, parts: ['Head'] },
      { name: 'wingL', label: 'Wing (left)', role: 'other', at: [0.55, 2.35, 0.45], axis: [1, 0, 0], min: -0.9, max: 1.0, parts: ['WingL'] },
      { name: 'wingR', label: 'Wing (right)', role: 'other', at: [0.55, 2.35, -0.45], axis: [1, 0, 0], min: -0.9, max: 1.0, parts: ['WingR'] },
      { name: 'tail0', label: 'Tail root', role: 'other', at: [-2.15, 1.75, 0], axis: [1, 0, 0], min: -0.6, max: 0.6, parts: ['Tail0'] },
      { name: 'tail1', label: 'Tail middle', role: 'other', parent: 'tail0', at: [-4.0, 1.42, 0], axis: [1, 0, 0], min: -0.7, max: 0.7, parts: ['Tail1'] },
      { name: 'tail2', label: 'Tail tip', role: 'other', parent: 'tail1', at: [-5.7, 1.2, 0], axis: [1, 0, 0], min: -0.8, max: 0.8, parts: ['Tail2'] },
    ] }, d),
    pieces: piecesOf(m, [['Body', ['Body'], 'skin', { role: 'body' }], ['Neck', ['Neck'], 'skin', { role: 'body' }], ['Head', ['Head'], 'skin', { role: 'body' }], ['Wings', ['WingL', 'WingR'], 'cotton', { role: 'body' }, ['creature part']], ['Tail', ['Tail0', 'Tail1', 'Tail2'], 'skin', { role: 'body' }], ['Legs', ['Legs'], 'skin', { role: 'body' }]]),
    hitZones: [
      { id: 'zone-head', name: 'Head', shape: 'sphere', center: [3.2, 2.72, 0], size: [1.5, 1.3, 1.2], multiplier: 1.6, hp: 150, effect: 'blood', linkedPart: 'Head' },
      { id: 'zone-body', name: 'Body', shape: 'sphere', center: [-0.5, 1.95, 0], size: [3.8, 2.0, 1.8], multiplier: 0.8, hp: 450, effect: 'blood', linkedPart: 'Body' },
      { id: 'zone-wingL', name: 'Wing (left)', shape: 'sphere', center: [0.4, 2.8, 2.0], size: [2.0, 1.4, 3.2], multiplier: 1.3, hp: 110, effect: 'slow', linkedPart: 'WingL' },
      { id: 'zone-wingR', name: 'Wing (right)', shape: 'sphere', center: [0.4, 2.8, -2.0], size: [2.0, 1.4, 3.2], multiplier: 1.3, hp: 110, effect: 'slow', linkedPart: 'WingR' },
      { id: 'zone-tail', name: 'Tail', shape: 'box', center: [-4.6, 1.35, 0], size: [5.4, 1.0, 0.9], multiplier: 1.2, hp: 160, effect: 'break', linkedPart: 'Tail' },
    ].map((z) => Z(z, d)),
    physics: { environment: 'air', gravity: 1, buoyancy: 0, wind: 1 },
  };
}

function phoenix() {
  const M = new MeshBuild();
  const body = M.region('Body', '#d8561f', 'cotton', { phys: { role: 'body' } });
  const head = M.region('Head', '#f0b23c', 'cotton', { phys: { role: 'body' } });
  const crest = M.region('Crest', '#e74522', 'cotton', { phys: { role: 'hair' } });
  const wingL = M.region('WingL', '#e36f25', 'cotton', { phys: { role: 'body' } });
  const wingR = M.region('WingR', '#e36f25', 'cotton', { phys: { role: 'body' } });
  const tail0 = M.region('Tail0', '#e84a24', 'cotton', { phys: { role: 'tail' } });
  const tail1 = M.region('Tail1', '#f2a33c', 'cotton', { phys: { role: 'tail' } });
  const tail2 = M.region('Tail2', '#f6d35c', 'cotton', { phys: { role: 'tail' } });
  const legs = M.region('Legs', '#8a5a2a', 'steel', { phys: { role: 'metal part' } });
  ell(M, body, [0.42, 0.38, 0.72], [0, 0.72, 0]);
  M.geometry(bar([0, 0.8, 0.26], [0, 1.02, 0.42], 0.12, 0.085, 7), body);
  ell(M, head, [0.26, 0.24, 0.28], [0, 1.06, 0.5]);
  M.geometry(bar([0, 1.05, 0.62], [0, 1.0, 0.82], 0.065, 0.018, 6), head);
  for (const z of [-0.05, 0, 0.05]) M.geometry(bar([0, 1.14, 0.46], [-0.1, 1.4, 0.26 + z], 0.03, 0.008, 5), crest);
  for (const z of [-0.11, 0.11]) M.geometry(bar([0, 0.52, 0], [0, 0.02, z], 0.028, 0.02, 5), legs);
  for (const [reg, sgn] of [[wingL, 1], [wingR, -1]]) {
    const root = [0.02, 0.83, sgn * 0.17];
    const mid = [0.05, 1.12, sgn * 0.76];
    const tip = [-0.22, 0.98, sgn * 1.5];
    const back = [-0.28, 0.72, sgn * 0.44];
    M.geometry(bar(root, mid, 0.065, 0.045, 6), reg);
    M.geometry(bar(mid, tip, 0.05, 0.025, 6), reg);
    sheet(M, reg, [[root, mid, [0.02, 0.94, sgn * 0.55]], [mid, tip, [-0.1, 0.86, sgn * 0.9]], [root, back, [0.02, 0.94, sgn * 0.55]], [mid, [0, 1.02, sgn * 0.8], [-0.1, 0.86, sgn * 0.9]]]);
  }
  const t0 = [-0.3, 0.72, 0], t1 = [-0.85, 0.76, 0], t2 = [-1.35, 0.88, 0], t3 = [-1.9, 0.72, 0];
  M.geometry(bar(t0, t1, 0.09, 0.07, 7), tail0);
  M.geometry(bar(t1, t2, 0.07, 0.05, 7), tail1);
  M.geometry(bar(t2, t3, 0.05, 0.015, 6), tail2);
  for (const [z, col] of [[-0.18, tail1], [0.18, tail2]]) {
    M.geometry(bar([-0.85, 0.76, 0], [-1.55, 0.95, z], 0.04, 0.012, 6), col);
    M.geometry(bar([-1.35, 0.88, 0], [-2.0, 1.08, z], 0.035, 0.01, 6), col);
  }
  const m = M.mesh(), d = centreOnBase(m);
  return {
    mesh: m,
    rig: shifted({ kind: 'pivots', like: 'bird', height: 1.4, length: 2.3, width: 3.0, body: [0, 0.72, 0], pivots: [
      { name: 'head', label: 'Head', role: 'other', at: [0, 1.02, 0.4], axis: [0, 1, 0], min: -1.0, max: 1.0, parts: ['Head'] },
      { name: 'wingL', label: 'Wing (left)', role: 'other', at: [0.02, 0.83, 0.17], axis: [1, 0, 0], min: -1.2, max: 1.2, parts: ['WingL'] },
      { name: 'wingR', label: 'Wing (right)', role: 'other', at: [0.02, 0.83, -0.17], axis: [1, 0, 0], min: -1.2, max: 1.2, parts: ['WingR'] },
      { name: 'tail0', label: 'Tail root', role: 'other', at: [-0.3, 0.72, 0], axis: [1, 0, 0], min: -0.6, max: 0.6, parts: ['Tail0'] },
      { name: 'tail1', label: 'Tail middle', role: 'other', parent: 'tail0', at: [-0.85, 0.76, 0], axis: [1, 0, 0], min: -0.7, max: 0.7, parts: ['Tail1'] },
      { name: 'tail2', label: 'Tail tip', role: 'other', parent: 'tail1', at: [-1.35, 0.88, 0], axis: [1, 0, 0], min: -0.8, max: 0.8, parts: ['Tail2'] },
    ] }, d),
    pieces: piecesOf(m, [['Body', ['Body'], 'cotton', { role: 'body' }], ['Head', ['Head'], 'cotton', { role: 'body' }], ['Crest', ['Crest'], 'cotton', { role: 'hair' }, ['creature part']], ['Wings', ['WingL', 'WingR'], 'cotton', { role: 'body' }, ['creature part']], ['Tail feathers', ['Tail0', 'Tail1', 'Tail2'], 'cotton', { role: 'tail' }], ['Legs', ['Legs'], 'steel', { role: 'metal part' }]]),
    hitZones: [
      { id: 'zone-head', name: 'Head', shape: 'sphere', center: [0, 1.06, 0.5], size: [0.34, 0.34, 0.4], multiplier: 1.8, hp: 35, effect: 'fatal', linkedPart: 'Head' },
      { id: 'zone-body', name: 'Body', shape: 'sphere', center: [0, 0.72, 0], size: [0.56, 0.52, 0.8], multiplier: 1.0, hp: 90, effect: 'blood', linkedPart: 'Body' },
      { id: 'zone-wings', name: 'Wings', shape: 'box', center: [0, 0.95, 0], size: [0.7, 0.5, 3.0], multiplier: 1.4, hp: 60, effect: 'slow', linkedPart: 'WingL' },
      { id: 'zone-tail', name: 'Tail feathers', shape: 'box', center: [-1.25, 0.8, 0], size: [1.9, 0.4, 0.5], multiplier: 1.3, hp: 60, effect: 'break', linkedPart: 'Tail0' },
    ].map((z) => Z(z, d)),
    physics: { environment: 'air', gravity: 1, buoyancy: 0, wind: 1 },
  };
}

/* ------------------------------------------------------------------ buildings and props */

function house() {
  const M = new MeshBuild();
  const walls = M.region('Walls', '#d7c7a5', 'plaster', { phys: { role: 'wall' } });
  const roof = M.region('Roof', '#8b3f2c', 'ceramic', { phys: { role: 'roof' } });
  const door = M.region('Door', '#6b4526', 'oak', { phys: { role: 'door' } });
  const glass = M.region('Windows', '#8db6c6', 'glass', { phys: { role: 'window' } });
  const chimney = M.region('Chimney', '#9b958b', 'brick', { phys: { role: 'wall' } });
  const timber = M.region('Timber', '#5a412b', 'oak', { phys: { role: 'wall' } });
  const floor = M.region('Floor', '#a18562', 'oak', { phys: { role: 'body' } });
  M.geometry(block([8, 3.4, 6], [0, 1.7, 0]), walls);
  M.geometry(block([8.3, 0.25, 6.3], [0, 0.125, 0]), floor);
  // the roof: gable ridge along x, upturned eaves
  const x0 = -4.35, x1 = 4.35, zH = 3.3, yE = 3.4, yR = 5.8;
  for (const z of [-1, 1]) sheet(M, roof, [[[x0, yE, z * zH], [x1, yE, z * zH], [x1, yR, 0]], [[x0, yE, z * zH], [x1, yR, 0], [x0, yR, 0]]]);
  for (const x of [x0, x1]) sheet(M, roof, [[[x, yE, -zH], [x, yE, zH], [x, yR, 0]]]);
  M.geometry(block([8.9, 0.16, 0.16], [0, yR, 0]), roof); // ridge pole
  // the door on the front (x = +4) with a frame
  M.geometry(block([0.14, 2.26, 1.32], [4.02, 1.13, 0]), timber);
  M.geometry(block([0.12, 2.12, 1.08], [4.09, 1.06, 0]), door);
  M.geometry(bar([4.16, 1.05, 0.42], [4.16, 1.05, 0.36], 0.04, 0.04, 8), door);
  // windows: frames and panes on the front and sides
  for (const z of [-1.75, 1.75]) {
    M.geometry(block([0.12, 1.18, 1.18], [4.02, 1.95, z]), timber);
    M.geometry(block([0.1, 0.96, 0.96], [4.08, 1.95, z]), glass);
  }
  for (const z of [-3.02, 3.02]) for (const x of [-1.9, 1.9]) {
    M.geometry(block([1.1, 1.1, 0.12], [x, 1.95, z]), timber);
    M.geometry(block([0.9, 0.9, 0.1], [x, 1.95, z * 1.012]), glass);
  }
  M.geometry(block([0.75, 2.3, 0.75], [-2.2, 5.2, 1.0]), chimney);
  M.geometry(block([0.9, 0.16, 0.9], [-2.2, 6.4, 1.0]), chimney);
  const m = M.mesh(), d = centreOnBase(m);
  return {
    mesh: m,
    rig: shifted({ kind: 'pivots', like: 'building', height: 6.5, length: 8.9, width: 6.9, body: [0, 2.5, 0], pivots: [
      { name: 'door', label: 'Front door', role: 'hinge', at: [4.1, 0, -0.52], axis: [0, 1, 0], min: -1.65, max: 0, parts: ['Door'] },
    ] }, d),
    pieces: piecesOf(m, [['Walls', ['Walls'], 'plaster', { role: 'wall' }], ['Roof', ['Roof'], 'ceramic', { role: 'roof' }], ['Door', ['Door'], 'oak', { role: 'door' }], ['Windows', ['Windows'], 'glass', { role: 'window' }], ['Chimney', ['Chimney'], 'brick', { role: 'wall' }], ['Timber', ['Timber'], 'oak', { role: 'wall' }], ['Floor', ['Floor'], 'oak', { role: 'body' }]]),
    hitZones: [
      { id: 'zone-walls', name: 'Walls', shape: 'box', center: [0, 1.7, 0], size: [8, 3.4, 6], multiplier: 1.0, hp: 900, effect: 'none', linkedPart: 'Walls' },
      { id: 'zone-roof', name: 'Roof', shape: 'box', center: [0, 4.6, 0], size: [8.7, 2.4, 6.6], multiplier: 1.2, hp: 320, effect: 'none', linkedPart: 'Roof' },
      { id: 'zone-door', name: 'Front door', shape: 'box', center: [4.09, 1.06, 0], size: [0.2, 2.12, 1.08], multiplier: 1.6, hp: 90, effect: 'break', linkedPart: 'Door' },
      { id: 'zone-chimney', name: 'Chimney', shape: 'box', center: [-2.2, 5.2, 1.0], size: [0.85, 2.4, 0.85], multiplier: 1.4, hp: 150, effect: 'break', linkedPart: 'Chimney' },
    ].map((z) => Z(z, d)),
    physics: { environment: 'land', gravity: 1, buoyancy: 0, wind: 1 },
  };
}

function brazier() {
  const M = new MeshBuild();
  const iron = M.region('Bowl', '#2e2f31', 'steel', { phys: { role: 'metal part' } });
  const coals = M.region('Coals', '#7a2b1d', 'stone', { phys: { role: 'body', hit: 'weak' } });
  const legs = M.region('Legs', '#353638', 'steel', { phys: { role: 'metal part' } });
  M.geometry(bar([0, 0.72, 0], [0, 1.05, 0], 0.42, 0.52, 14, false), iron);
  ell(M, iron, [1.2, 0.25, 1.2], [0, 1.04, 0]);
  ell(M, coals, [0.94, 0.16, 0.94], [0, 1.09, 0]);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU;
    M.geometry(bar([Math.sin(a) * 0.38, 0.95, Math.cos(a) * 0.38], [Math.sin(a) * 0.5, 0.02, Math.cos(a) * 0.5], 0.045, 0.035, 7), legs);
  }
  const m = M.mesh(), d = centreOnBase(m);
  return {
    mesh: m,
    pieces: piecesOf(m, [['Bowl', ['Bowl'], 'steel', { role: 'metal part' }], ['Coals', ['Coals'], 'stone', { role: 'body', hit: 'weak' }], ['Legs', ['Legs'], 'steel', { role: 'metal part' }]]),
    hitZones: [
      { id: 'zone-bowl', name: 'Bowl', shape: 'cylinder', center: [0, 1.0, 0], size: [1.2, 0.3, 1.2], multiplier: 1.2, hp: 80, effect: 'break', linkedPart: 'Bowl' },
      { id: 'zone-coals', name: 'Coals', shape: 'sphere', center: [0, 1.09, 0], size: [0.94, 0.2, 0.94], multiplier: 1.5, hp: 40, effect: 'fire', linkedPart: 'Coals' },
      { id: 'zone-legs', name: 'Legs', shape: 'box', center: [0, 0.5, 0], size: [1.0, 0.95, 1.0], multiplier: 1.3, hp: 60, effect: 'break', linkedPart: 'Legs' },
    ].map((z) => Z(z, d)),
    physics: { environment: 'land', gravity: 1, buoyancy: 0, wind: 1 },
  };
}

function fence() {
  const M = new MeshBuild();
  const posts = M.region('Posts', '#7a5a39', 'oak', { phys: { role: 'body' } });
  const rails = M.region('Rails', '#94714a', 'pine', { phys: { role: 'body' } });
  for (const x of [-1.8, 0, 1.8]) {
    M.geometry(block([0.16, 1.35, 0.16], [x, 0.675, 0]), posts);
    M.geometry(block([0.24, 0.08, 0.24], [x, 1.37, 0]), posts);
  }
  for (const y of [0.42, 0.92]) M.geometry(block([3.8, 0.16, 0.08], [0, y, 0]), rails);
  for (let i = 0; i < 11; i++) {
    const x = -1.6 + i * 0.32;
    M.geometry(block([0.09, 1.05, 0.05], [x, 0.64, 0.06]), rails);
  }
  const m = M.mesh(), d = centreOnBase(m);
  return {
    mesh: m,
    pieces: piecesOf(m, [['Posts', ['Posts'], 'oak', { role: 'body' }], ['Rails', ['Rails'], 'pine', { role: 'body' }]]),
    hitZones: [
      { id: 'zone-rail', name: 'Rails', shape: 'box', center: [0, 0.68, 0], size: [3.8, 1.1, 0.18], multiplier: 1.2, hp: 80, effect: 'break', linkedPart: 'Rails' },
      { id: 'zone-posts', name: 'Posts', shape: 'box', center: [0, 0.68, 0], size: [4.0, 1.4, 0.24], multiplier: 1.0, hp: 120, effect: 'break', linkedPart: 'Posts' },
    ].map((z) => Z(z, d)),
    physics: { environment: 'land', gravity: 1, buoyancy: 0, wind: 1 },
  };
}

/** A brick house after models/furnishedHouse.js: brick walls, a flat roof, its door on a hinge pivot,
 *  framed windows, a chimney, its floor and the kitchen units inside; the parts are pieces. */
function brickHouse() {
  const M = new MeshBuild();
  const walls = M.region('Walls', '#9a4a38', 'brick', { phys: { role: 'wall' } });
  const plaster = M.region('Plaster', '#e3d9c8', 'plaster', { phys: { role: 'wall' } });
  const roof = M.region('Roof', '#4a4d52', 'concrete', { phys: { role: 'roof' } });
  const door = M.region('Door', '#5a3d26', 'oak', { phys: { role: 'door', stiffness: 1, hit: 'normal' } });
  const glass = M.region('Windows', '#8db6c6', 'glass', { phys: { role: 'window', hit: 'weak' } });
  const trim = M.region('Timber', '#6b4a2e', 'oak', { phys: { role: 'body' } });
  const chimney = M.region('Chimney', '#8a847c', 'brick', { phys: { role: 'wall' } });
  const floor = M.region('Floor', '#9a7a54', 'oak', { phys: { role: 'body' } });
  const kitchen = M.region('Kitchen', '#b9b4aa', 'plastic', { phys: { role: 'body' } });
  // two floors of brick, 9 by 7 m, walls 0.3 m; the front wall (+z) has the door and its windows cut from boxes
  const H = 6.2, W = 9, D = 7, t = 0.3;
  M.geometry(block([W, t, D], [0, t / 2, 0]), floor);
  M.geometry(block([W, H, t], [0, H / 2, D / 2 - t / 2]), walls); // (front, solid: the door and windows sit on it)
  M.geometry(block([W, H, t], [0, H / 2, -D / 2 + t / 2]), walls);
  for (const s of [-1, 1]) M.geometry(block([t, H, D], [s * (W / 2 - t / 2), H / 2, 0]), walls);
  M.geometry(block([W - 2 * t, H - 0.2, 0.1], [0, (H - 0.2) / 2 + 0.1, -D / 2 + t + 0.05]), plaster); // inner back skin
  M.geometry(block([W + 0.7, 0.35, D + 0.7], [0, H + 0.17, 0]), roof);
  M.geometry(block([1.4, 0.5, 1.1], [-2.6, H + 0.55, -1.8]), chimney);
  // the door on the front (+z), with its frame and handle, on its hinge pivot
  M.geometry(block([1.3, 2.35, 0.16], [-2.4, 1.17, D / 2 + 0.04]), trim);
  M.geometry(block([1.05, 2.2, 0.1], [-2.4, 1.1, D / 2 + 0.14]), door);
  M.geometry(bar([-1.95, 1.05, D / 2 + 0.22], [-1.95, 1.05, D / 2 + 0.3], 0.035, 0.035, 8), door);
  // windows: framed panes, four on the front, two on each side, two on each floor at the back
  const win = (x, y, z, alongX) => {
    const s = alongX ? [1.25, 1.25, 0.14] : [0.14, 1.25, 1.25];
    const p = alongX ? [0.95, 0.95, 0.1] : [0.1, 0.95, 0.95];
    M.geometry(block(s, [x, y, z]), trim);
    M.geometry(block(p, [x, y, z]), glass);
  };
  for (const y of [1.8, 4.7]) for (const x of [0.6, 3.1]) win(x, y, D / 2 + 0.05, true);
  for (const y of [1.8, 4.7]) for (const z of [-1.7, 1.7]) for (const s of [-1, 1]) win(s * (W / 2 + 0.05), y, z, false);
  for (const y of [1.8, 4.7]) for (const x of [-2.2, 2.2]) win(x, y, -D / 2 - 0.05, true);
  // the kitchen inside, along the back wall: a run of units with a worktop and a sink
  M.geometry(block([4.4, 0.9, 0.65], [1.8, 0.45, -D / 2 + t + 0.35]), kitchen);
  M.geometry(block([4.6, 0.08, 0.75], [1.8, 0.94, -D / 2 + t + 0.35]), kitchen);
  M.geometry(block([0.7, 0.05, 0.45], [2.6, 0.99, -D / 2 + t + 0.35]), kitchen);
  const m = M.mesh(), d = centreOnBase(m);
  return {
    mesh: m,
    rig: shifted({ kind: 'pivots', like: 'building', height: H + 0.8, length: W + 0.7, width: D + 0.7, body: [0, 3, 0], pivots: [
      { name: 'door', label: 'Front door', role: 'hinge', at: [-2.9, 0, D / 2 + 0.14], axis: [0, 1, 0], min: -1.65, max: 0, parts: ['Door'] },
    ] }, d),
    pieces: piecesOf(m, [
      ['Walls', ['Walls'], 'brick', { role: 'wall' }], ['Plaster', ['Plaster'], 'plaster', { role: 'wall' }],
      ['Roof', ['Roof'], 'concrete', { role: 'roof' }], ['Door', ['Door'], 'oak', { role: 'door', stiffness: 1 }],
      ['Windows', ['Windows'], 'glass', { role: 'window', hit: 'weak' }], ['Timber', ['Timber'], 'oak', { role: 'body' }],
      ['Chimney', ['Chimney'], 'brick', { role: 'wall' }], ['Floor', ['Floor'], 'oak', { role: 'body' }],
      ['Kitchen', ['Kitchen'], 'plastic', { role: 'body' }, ['furnished']],
    ]),
    hitZones: [
      { id: 'zone-walls', name: 'Walls', shape: 'box', center: [0, H / 2, 0], size: [W, H, D], multiplier: 1.0, hp: 1400, effect: 'none', linkedPart: 'Walls' },
      { id: 'zone-roof', name: 'Roof', shape: 'box', center: [0, H + 0.3, 0], size: [W + 0.7, 0.6, D + 0.7], multiplier: 1.2, hp: 500, effect: 'none', linkedPart: 'Roof' },
      { id: 'zone-door', name: 'Front door', shape: 'box', center: [-2.4, 1.1, D / 2 + 0.14], size: [1.1, 2.2, 0.2], multiplier: 1.6, hp: 90, effect: 'break', linkedPart: 'Door' },
      { id: 'zone-chimney', name: 'Chimney', shape: 'box', center: [-2.6, H + 0.55, -1.8], size: [1.4, 1.2, 1.1], multiplier: 1.4, hp: 200, effect: 'break', linkedPart: 'Chimney' },
    ].map((z) => Z(z, d)),
    physics: { environment: 'land', gravity: 1, buoyancy: 0, wind: 1 },
  };
}

const FURNITURE_MATERIALS = { books: 'paper', leaves: 'cotton', soil: 'wood', foam: 'fabric' };
const furnitureMaterial = (m) => FURNITURE_MATERIALS[m] ?? m;

/** A piece of furniture from models/furniturePieces.js baked as an object: its parts grouped by material
 *  into pieces (frame, fabric, …), a lamp's bulb a light piece (rig/pieceLights.js). */
function furnitureObject(kind) {
  const pc = furniturePiece(kind);
  const M = new MeshBuild();
  const mats = [];
  const regionOf = new Map();
  const regFor = (q) => {
    if (regionOf.has(q.material)) return regionOf.get(q.material);
    const role = q.material === 'glass' ? 'glass' : q.material === 'steel' ? 'metal part' : 'body';
    const r = M.region(q.material, hexOf(q.color), furnitureMaterial(q.material), { phys: { role } });
    regionOf.set(q.material, r);
    mats.push(q.material);
    return r;
  };
  for (const q of pc.parts) {
    const r = regFor(q);
    const size = [q.s[0] * 2, q.s[1] * 2, q.s[2] * 2];
    if (q.round && size[0] > size[1] * 2.2) M.geometry(bar([q.c[0] - size[0] / 2, q.c[1], q.c[2]], [q.c[0] + size[0] / 2, q.c[1], q.c[2]], size[1], size[1], 10), r);
    else if (q.round) M.geometry(bar([q.c[0], q.c[1] - size[1] / 2, q.c[2]], [q.c[0], q.c[1] + size[1] / 2, q.c[2]], size[0], size[0], 10), r);
    else M.geometry(block(size, q.c), r);
  }
  const specs = mats.map((material) => {
    const label = material[0].toUpperCase() + material.slice(1) + ' parts';
    return [label, [material], furnitureMaterial(material), { role: material === 'glass' ? 'glass' : material === 'steel' ? 'metal part' : 'body' }, ['furniture', kind]];
  });
  let pieces = piecesOf(M.mesh(), specs);
  if (pc.light) {
    const bulb = M.region('Bulb', '#ffd9a0', 'glass', { phys: { role: 'light', hit: 'weak' } });
    M.geometry(bar([pc.light.p[0], pc.light.p[1] - 0.05, pc.light.p[2]], [pc.light.p[0], pc.light.p[1] + 0.05, pc.light.p[2]], 0.05, 0.05, 8), bulb);
    const m2 = M.mesh();
    pieces = [...pieces, piece(m2, 'Bulb', ['Bulb'], 'glass', { role: 'light', hit: 'weak' }, ['light'])];
    return { mesh: m2, pieces, kind: 'thing', physics: { environment: 'land', gravity: 1, buoyancy: 0, wind: 1 } };
  }
  const m = M.mesh();
  return { mesh: m, pieces, kind: 'thing', physics: { environment: 'land', gravity: 1, buoyancy: 0, wind: 1 } };
}

/** The train station in code (render/rail.js drawStation, rail/plan.js STATION) baked as an object:
 *  platforms and paving, the station building with its glazing and roofs, canopies, a footbridge over
 *  the tracks' ballast, and benches; its doors on hinge pivots. 75 m long, by the plan's tracks. */
function station() {
  const M = new MeshBuild();
  const stone = M.region('Platforms', '#9a958c', 'concrete', { phys: { role: 'body' } });
  const paved = M.region('Paving', '#b5b0a6', 'concrete', { phys: { role: 'body' } });
  const walls = M.region('Building', '#c9b896', 'plaster', { phys: { role: 'wall' } });
  const glazing = M.region('Glazing', '#7fa9bd', 'glass', { phys: { role: 'glass', hit: 'weak' } });
  const roof = M.region('Roofs', '#5a4632', 'concrete', { phys: { role: 'roof' } });
  const canopy = M.region('Canopies', '#4a4d52', 'steel', { phys: { role: 'body' } });
  const bridge = M.region('Footbridge', '#8a847c', 'concrete', { phys: { role: 'body' } });
  const ballast = M.region('Ballast', '#6e675e', 'gravel', { phys: { role: 'body' } });
  const benches = M.region('Benches', '#7a5a36', 'oak', { phys: { role: 'body' } });
  const doors = M.region('Doors', '#5a3d26', 'oak', { phys: { role: 'door', stiffness: 1, hit: 'normal' } });
  const L = 75, t = 0.4;
  // the two platforms either side of the tracks (the plan's platN/platS), and the paving round them
  for (const [z0, z1] of [[5, 11], [19, 26]]) {
    const zc = (z0 + z1) / 2, zd = z1 - z0;
    M.geometry(block([L, 1.1, zd], [0, 0.55, zc]), stone);
    M.geometry(block([L + 4, 0.14, zd + 3], [0, 1.17, zc]), paved);
  }
  M.geometry(block([L, 0.3, 3.5], [0, 0.15, 15]), ballast); // between the platforms, under the rails
  // the station building behind the south platform: walls, its doors and windows, a gabled roof
  const bx = [-L / 2 + 6, L / 2 - 6], bz = (26 + 40) / 2, bw = bx[1] - bx[0], bd = 14, bh = 7;
  M.geometry(block([bw, bh, bd], [0, bh / 2 + 0.3, bz]), walls);
  M.geometry(block([bw + 1.2, 0.35, bd + 1.2], [0, bh + 0.45, bz]), roof);
  for (const x of [-18, -6, 6, 18]) {
    M.geometry(block([2.2, 2.8, 0.14], [x, 1.7, bz - bd / 2 - 0.04]), glazing);
    M.geometry(block([2.2, 2.8, 0.14], [x, 5.2, bz - bd / 2 - 0.04]), glazing);
  }
  for (const x of [-9, 0, 9]) M.geometry(block([1.6, 2.6, 0.12], [x, 1.6, bz - bd / 2 - 0.05]), doors);
  // canopies over both platforms on posts, and the footbridge across at the middle
  for (const z of [8, 22.5]) {
    M.geometry(block([L * 0.8, 0.18, 4.2], [0, 4.6, z]), canopy);
    for (let x = -L * 0.36; x <= L * 0.36; x += 9) M.geometry(bar([x, 1.2, z], [x, 4.5, z], 0.09, 0.09, 8), canopy);
  }
  M.geometry(block([2.4, 0.3, 22], [0, 5.4, 15]), bridge);
  for (const z of [6.5, 23.5]) M.geometry(block([0.5, 5.4, 0.5], [0, 2.7, z]), bridge);
  for (const r of [-1, 1]) M.geometry(block([0.12, 0.9, 22], [r * 1.14, 5.95, 15]), bridge);
  // benches on the platforms
  for (const z of [8.5, 21.5]) for (const x of [-24, -8, 8, 24]) {
    M.geometry(block([2.4, 0.12, 0.55], [x, 1.6, z]), benches);
    M.geometry(block([2.4, 0.45, 0.1], [x, 1.95, z + (z < 15 ? -0.28 : 0.28)]), benches);
    for (const s of [-1, 1]) M.geometry(block([0.12, 0.5, 0.5], [x + s * 1.0, 1.3, z]), benches);
  }
  const m = M.mesh(), d = centreOnBase(m);
  return {
    mesh: m,
    rig: shifted({ kind: 'pivots', like: 'building', height: bh + 1, length: L + 4, width: bd + 25, body: [0, 3, bz], pivots: [
      { name: 'doorL', label: 'Station door (left)', role: 'hinge', at: [-9.8, 0.3, bz - bd / 2 - 0.05], axis: [0, 1, 0], min: -1.65, max: 0, parts: ['Doors'] },
      { name: 'doorR', label: 'Station door (right)', role: 'hinge', at: [9.8, 0.3, bz - bd / 2 - 0.05], axis: [0, 1, 0], min: -1.65, max: 0, parts: ['Doors'] },
    ] }, d),
    pieces: piecesOf(m, [
      ['Platforms', ['Platforms'], 'concrete', { role: 'body' }], ['Paving', ['Paving'], 'concrete', { role: 'body' }],
      ['Building', ['Building'], 'plaster', { role: 'wall' }], ['Glazing', ['Glazing'], 'glass', { role: 'glass', hit: 'weak' }],
      ['Roofs', ['Roofs'], 'concrete', { role: 'roof' }], ['Canopies', ['Canopies'], 'steel', { role: 'body' }],
      ['Footbridge', ['Footbridge'], 'concrete', { role: 'body' }], ['Ballast', ['Ballast'], 'concrete', { role: 'body' }],
      ['Benches', ['Benches'], 'oak', { role: 'body' }], ['Doors', ['Doors'], 'oak', { role: 'door', stiffness: 1 }],
    ]),
    hitZones: [
      { id: 'zone-platforms', name: 'Platforms', shape: 'box', center: [0, 0.8, 15.5], size: [L, 1.6, 21], multiplier: 1.0, hp: 3000, effect: 'none', linkedPart: 'Platforms' },
      { id: 'zone-building', name: 'Station building', shape: 'box', center: [0, bh / 2, bz], size: [bw, bh, bd], multiplier: 1.0, hp: 4000, effect: 'none', linkedPart: 'Building' },
      { id: 'zone-bridge', name: 'Footbridge', shape: 'box', center: [0, 5.4, 15], size: [2.4, 1.5, 22], multiplier: 1.2, hp: 900, effect: 'break', linkedPart: 'Footbridge' },
    ].map((z) => Z(z, d)),
    physics: { environment: 'land', gravity: 1, buoyancy: 0, wind: 1 },
  };
}

/** The traffic lights in code (render/cityLife.js trafficLights) baked as an object: a pole, its housing
 *  and back board, visor hoods, and the three lamps as light pieces (rig/pieceLights.js), each keeping
 *  its colour by its name (red, amber, green): switch, pulse, cycle, beacon. */
function trafficSignal() {
  const M = new MeshBuild();
  const pole = M.region('Pole', '#2f3338', 'steel', { phys: { role: 'metal part' } });
  const housing = M.region('Housing', '#1c1e21', 'plastic', { phys: { role: 'body', hit: 'normal' } });
  const board = M.region('Back board', '#22242a', 'plastic', { phys: { role: 'body' } });
  const visors = M.region('Visors', '#1c1e21', 'plastic', { phys: { role: 'body' } });
  const colours = [['Red', '#ff2a1a', 2.68], ['Amber', '#ffb020', 2.35], ['Green', '#20e060', 2.02]];
  const red = M.region('Red Light', '#ff2a1a', 'glass', { phys: { role: 'light', hit: 'weak' } });
  const amber = M.region('Amber Light', '#ffb020', 'glass', { phys: { role: 'light', hit: 'weak' } });
  const green = M.region('Green Light', '#20e060', 'glass', { phys: { role: 'light', hit: 'weak' } });
  const lamp = { Red: red, Amber: amber, Green: green };
  M.geometry(bar([0, 0, 0], [0, 3.0, 0], 0.06, 0.05, 8), pole);
  M.geometry(block([0.45, 1.15, 0.1], [0, 2.35, -0.14]), board);
  M.geometry(block([0.38, 0.95, 0.3], [0, 2.35, 0]), housing);
  for (const [name, , y] of colours) {
    M.geometry(block([0.3, 0.28, 0.06], [0, y, 0.16]), lamp[name]);
    M.geometry(block([0.34, 0.08, 0.3], [0, y + 0.17, 0.28]), visors);
    M.geometry(block([0.34, 0.3, 0.08], [-0.19, y, 0.16]), visors);
    M.geometry(block([0.34, 0.3, 0.08], [0.19, y, 0.16]), visors);
  }
  const m = M.mesh(), d = centreOnBase(m);
  return {
    mesh: m,
    pieces: piecesOf(m, [
      ['Pole', ['Pole'], 'steel', { role: 'metal part' }, ['street']],
      ['Housing', ['Housing'], 'plastic', { role: 'body', hit: 'normal' }],
      ['Back board', ['Back board'], 'plastic', { role: 'body' }],
      ['Visors', ['Visors'], 'plastic', { role: 'body' }],
      ['Red Light', ['Red Light'], 'glass', { role: 'light', hit: 'weak' }, ['light']],
      ['Amber Light', ['Amber Light'], 'glass', { role: 'light', hit: 'weak' }, ['light']],
      ['Green Light', ['Green Light'], 'glass', { role: 'light', hit: 'weak' }, ['light']],
    ]),
    hitZones: [
      { id: 'zone-housing', name: 'Housing', shape: 'box', center: [0, 2.35, 0], size: [0.45, 1.15, 0.35], multiplier: 1.4, hp: 45, effect: 'break', linkedPart: 'Housing' },
      { id: 'zone-pole', name: 'Pole', shape: 'box', center: [0, 1.5, 0], size: [0.16, 3.0, 0.16], multiplier: 1.2, hp: 80, effect: 'break', linkedPart: 'Pole' },
    ].map((z) => Z(z, d)),
    physics: { environment: 'land', gravity: 1, buoyancy: 0, wind: 1 },
  };
}

/* ------------------------------------------------------------------ the named places and kit, as objects */

/** The torpedo (models/navalLauncher.js in the sim, WEAPONS) as an object: warhead, body, fins and propeller, the prop on a pivot. */
function torpedo() {
  const M = new MeshBuild();
  const war = M.region('Warhead', '#8a8d92', 'steel', { phys: { role: 'armour', hit: 'normal' } });
  const body = M.region('Body', '#5a5d62', 'steel', { phys: { role: 'body', hit: 'normal' } });
  const fins = M.region('Fins', '#3a3d40', 'steel', { phys: { role: 'metal part', hit: 'weak' } });
  const prop = M.region('Propeller', '#c9a24a', 'brass', { phys: { role: 'metal part', hit: 'weak' } });
  const motor = M.region('Motor', '#2b2d2f', 'steel', { phys: { role: 'engine', hit: 'normal' } });
  ell(M, war, [1.1, 0.53, 0.53], [2.2, 0.35, 0]);
  M.geometry(bar([-1.9, 0.35, 0], [1.9, 0.35, 0], 0.27, 0.27, 12), body);
  for (const s of [1, -1]) {
    M.geometry(block([0.55, 0.5, 0.05], [-2.05, 0.35 + s * 0.3, 0]), fins);
    M.geometry(block([0.55, 0.05, 0.5], [-2.05, 0.35, s * 0.3]), fins);
  }
  M.geometry(bar([-2.1, 0.35, 0], [-2.45, 0.35, 0], 0.16, 0.12, 10), motor);
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * TAU;
    M.geometry(block([0.05, 0.42, 0.16], [-2.55, 0.35 + Math.cos(a) * 0.18, Math.sin(a) * 0.18]), prop);
  }
  const m = M.mesh(), d = centreOnBase(m);
  return {
    mesh: m,
    rig: shifted({ kind: 'pivots', like: 'torpedo', height: 0.9, length: 5.4, width: 0.9, body: [0, 0.35, 0], pivots: [
      { name: 'propeller', label: 'Propeller', role: 'other', at: [-2.55, 0.35, 0], axis: [1, 0, 0], min: 0, max: TAU, parts: ['Propeller'] },
    ] }, d),
    pieces: piecesOf(m, [
      ['Warhead', ['Warhead'], 'steel', { role: 'armour', hit: 'normal' }, ['weapon', 'explosive']],
      ['Body', ['Body'], 'steel', { role: 'body', hit: 'normal' }],
      ['Fins', ['Fins'], 'steel', { role: 'metal part', hit: 'weak' }, ['gear']],
      ['Motor', ['Motor'], 'steel', { role: 'engine', hit: 'normal' }, ['gear']],
      ['Propeller', ['Propeller'], 'brass', { role: 'metal part', hit: 'weak' }, ['gear']],
    ]),
    hitZones: [
      { id: 'zone-warhead', name: 'Warhead', shape: 'sphere', center: [2.2, 0.35, 0], size: [1.1, 0.6, 0.6], multiplier: 2.0, hp: 60, effect: 'fire', linkedPart: 'Warhead' },
      { id: 'zone-body', name: 'Body', shape: 'box', center: [0, 0.35, 0], size: [4.4, 0.6, 0.6], multiplier: 1.2, hp: 140, effect: 'break', linkedPart: 'Body' },
      { id: 'zone-motor', name: 'Motor', shape: 'sphere', center: [-2.3, 0.35, 0], size: [0.7, 0.5, 0.5], multiplier: 1.5, hp: 80, effect: 'slow', linkedPart: 'Motor' },
    ].map((z) => Z(z, d)),
    physics: { environment: 'sea', gravity: 1, buoyancy: 1, wind: 0 },
  };
}

/** The couch (models/couch.js) as an object: wooden frame and legs, foam base, back and arms, cushions and a plaid, all pieces. */
function couch() {
  const M = new MeshBuild();
  const wood = M.region('Frame', '#6b4a34', 'wood', { phys: { role: 'body', hit: 'normal' } });
  const up = M.region('Upholstery', '#6b4a3a', 'fabric', { phys: { role: 'body', body: 'soft', friction: 0.8, bounce: 0.2, hit: 'weak' } });
  const seatR = M.region('Seat cushions', '#8a6a52', 'fabric', { phys: { role: 'body', body: 'soft', friction: 0.8, bounce: 0.2 } });
  const backR = M.region('Back cushions', '#8a6a52', 'fabric', { phys: { role: 'body', body: 'soft', friction: 0.8, bounce: 0.2 } });
  const plaid = M.region('Plaid', '#9c2f2a', 'fabric', { phys: { role: 'sail', hit: 'weak' } });
  const W = 1.0, D = 0.45;
  for (const x of [-W + 0.06, W - 0.06]) for (const z of [-D + 0.06, D - 0.06]) M.geometry(block([0.06, 0.1, 0.06], [x, 0.05, z]), wood);
  M.geometry(block([2 * W, 0.12, 2 * D], [0, 0.16, 0]), wood);
  M.geometry(block([2 * W, 0.14, 2 * D], [0, 0.29, 0]), up);
  M.geometry(block([2 * W, 0.6, 0.22], [0, 0.52, D - 0.11]), up);
  for (const s of [-1, 1]) M.geometry(block([0.18, 0.38, 2 * D], [s * (W - 0.09), 0.41, 0]), up);
  for (const s of [-1, 1]) {
    const x = s * (W - 0.18) / 2;
    M.geometry(block([W - 0.22, 0.11, D - 0.24], [x, 0.415, -0.12]), seatR);
    M.geometry(block([W - 0.22, 0.31, 0.14], [x, 0.625, D - 0.29]), backR);
  }
  M.geometry(block([0.22, 0.04, D - 0.25], [-W + 0.11, 0.62, 0.02]), plaid);
  M.geometry(block([0.03, 0.37, D - 0.25], [-W - 0.015, 0.435, 0.02]), plaid);
  const m = M.mesh(), d = centreOnBase(m);
  return {
    mesh: m,
    pieces: piecesOf(m, [
      ['Frame', ['Frame'], 'wood', { role: 'body', hit: 'normal' }],
      ['Upholstery', ['Upholstery'], 'fabric', { role: 'body', body: 'soft', friction: 0.8, bounce: 0.2, hit: 'weak' }, ['furniture', 'couch']],
      ['Seat cushions', ['Seat cushions'], 'fabric', { role: 'body', body: 'soft', friction: 0.8, bounce: 0.2 }, ['furniture', 'couch']],
      ['Back cushions', ['Back cushions'], 'fabric', { role: 'body', body: 'soft', friction: 0.8, bounce: 0.2 }, ['furniture', 'couch']],
      ['Plaid', ['Plaid'], 'fabric', { role: 'sail', hit: 'weak' }, ['cloth']],
    ]),
    hitZones: [
      { id: 'zone-seat', name: 'Seat', shape: 'box', center: [0, 0.42, -0.1], size: [1.7, 0.3, 0.7], multiplier: 1.0, hp: 60, effect: 'break', linkedPart: 'Seat cushions' },
      { id: 'zone-frame', name: 'Frame', shape: 'box', center: [0, 0.3, 0], size: [2.0, 0.6, 0.9], multiplier: 1.2, hp: 90, effect: 'break', linkedPart: 'Frame' },
    ].map((z) => Z(z, d)),
    physics: { environment: 'land', gravity: 1, buoyancy: 0, wind: 1 },
  };
}

/** The shipyard (models/docks.js, models/port.js) as an object: quay, slipway, shed, crane with a slew pivot, stacked timber and barrels. */
function shipyard() {
  const M = new MeshBuild();
  const quay = M.region('Quay', '#9a958c', 'concrete', { phys: { role: 'body' } });
  const slip = M.region('Slipway', '#6e675e', 'concrete', { phys: { role: 'body' } });
  const shed = M.region('Shed', '#8a5a34', 'oak', { phys: { role: 'wall' } });
  const shedRoof = M.region('Shed roof', '#5a4632', 'concrete', { phys: { role: 'roof' } });
  const crane = M.region('Crane', '#b3542e', 'steel', { phys: { role: 'metal part', hit: 'normal' } });
  const cable = M.region('Crane cable', '#2b2d2f', 'steel', { phys: { role: 'handle', hit: 'weak' } });
  const timber = M.region('Timber stacks', '#a87b4f', 'pine', { phys: { role: 'body' } });
  const barrelsR = M.region('Barrels', '#3a5a7a', 'steel', { phys: { role: 'body', hit: 'weak' } });
  const water = M.region('Water', '#2e6b8c', 'water', { phys: { role: 'body', body: 'soft' } });
  M.geometry(block([26, 0.5, 10], [0, 0.25, 4]), quay);
  M.geometry(block([22, 0.3, 6], [0, 0.32, -2]), water);
  for (const s of [-1, 1]) {
    const sl = block([2.2, 0.35, 11], [s * 2.2, 0.45, -1]);
    M.geometry(sl, slip);
  }
  M.geometry(block([10, 3.4, 6], [-8, 2.2, 6]), shed);
  for (const s of [-1, 1]) sheet(M, shedRoof, [[[-13.4, 3.9, 6 + s * 3.4], [-2.6, 3.9, 6 + s * 3.4], [-2.6, 5.6, 6]], [[-13.4, 3.9, 6 + s * 3.4], [-2.6, 5.6, 6], [-13.4, 5.6, 6]]]);
  M.geometry(bar([3, 0.5, 4], [3, 7.2, 4], 0.32, 0.22, 10), crane);
  M.geometry(bar([3, 7.2, 4], [8.5, 7.6, 4], 0.18, 0.12, 8), crane);
  M.geometry(bar([3, 7.2, 4], [1, 8.2, 4], 0.14, 0.1, 8), crane);
  M.geometry(bar([3, 7.4, 4], [0.5, 1.2, 4], 0.05, 0.05, 6), cable);
  M.geometry(block([3.4, 0.5, 1.6], [8, 0.75, 6]), timber);
  M.geometry(block([3.4, 0.5, 1.6], [8, 1.25, 6]), timber);
  M.geometry(block([2.6, 0.5, 1.4], [9.8, 0.75, 7.8]), timber);
  for (const [x, z] of [[-2, 7.5], [-1.2, 8.1], [-1.6, 6.8]]) M.geometry(bar([x, 0.5, z], [x, 1.4, z], 0.32, 0.32, 10), barrelsR);
  const m = M.mesh(), d = centreOnBase(m);
  return {
    mesh: m,
    rig: shifted({ kind: 'pivots', like: 'crane', height: 8.4, length: 26, width: 14, body: [0, 1, 4], pivots: [
      { name: 'craneSlew', label: 'Crane (slew)', role: 'other', at: [3, 7.2, 4], axis: [0, 1, 0], min: -TAU, max: TAU, parts: ['Crane', 'Crane cable'] },
    ] }, d),
    pieces: piecesOf(m, [
      ['Quay', ['Quay'], 'concrete', { role: 'body' }],
      ['Water', ['Water'], 'water', { role: 'body', body: 'soft' }],
      ['Slipway', ['Slipway'], 'concrete', { role: 'body' }],
      ['Shed', ['Shed'], 'oak', { role: 'wall' }],
      ['Shed roof', ['Shed roof'], 'concrete', { role: 'roof' }],
      ['Crane', ['Crane'], 'steel', { role: 'metal part', hit: 'normal' }, ['gear', 'crane']],
      ['Crane cable', ['Crane cable'], 'steel', { role: 'handle', hit: 'weak' }, ['gear']],
      ['Timber stacks', ['Timber stacks'], 'pine', { role: 'body' }],
      ['Barrels', ['Barrels'], 'steel', { role: 'body', hit: 'weak' }],
    ]),
    hitZones: [
      { id: 'zone-crane', name: 'Crane', shape: 'box', center: [3, 4.2, 4], size: [6, 7.4, 1], multiplier: 1.3, hp: 260, effect: 'break', linkedPart: 'Crane' },
      { id: 'zone-shed', name: 'Shed', shape: 'box', center: [-8, 2.2, 6], size: [10, 4.4, 6], multiplier: 1.0, hp: 600, effect: 'break', linkedPart: 'Shed' },
    ].map((z) => Z(z, d)),
    physics: { environment: 'land', gravity: 1, buoyancy: 0, wind: 1 },
  };
}

/** The terminal (the airfield/port terminal of models/port.js and the surveil scene's office) as an object: hall, glazing, roof, tower, desk and screens. */
function terminal() {
  const M = new MeshBuild();
  const walls = M.region('Hall', '#d7d2c4', 'concrete', { phys: { role: 'wall' } });
  const glass = M.region('Glazing', '#7fa9bd', 'glass', { phys: { role: 'glass', hit: 'weak' } });
  const roof = M.region('Roof', '#5a5d62', 'steel', { phys: { role: 'roof' } });
  const tower = M.region('Tower', '#cfc8b8', 'concrete', { phys: { role: 'wall' } });
  const towerGlass = M.region('Tower cab', '#8fb6c9', 'glass', { phys: { role: 'glass', hit: 'weak' } });
  const desk = M.region('Desks', '#5a4a38', 'oak', { phys: { role: 'body' } });
  const screen = M.region('Screens', '#1c2a30', 'glass', { phys: { role: 'light', hit: 'weak' } });
  const door = M.region('Door', '#4a4d52', 'steel', { phys: { role: 'door', stiffness: 1, hit: 'normal' } });
  M.geometry(block([24, 5, 12], [0, 2.5, 0]), walls);
  M.geometry(block([20, 2.6, 0.15], [0, 2.2, 6.05]), glass);
  M.geometry(block([24.6, 0.4, 12.6], [0, 5.2, 0]), roof);
  M.geometry(block([3.4, 11, 3.4], [-9, 5.5, -2]), tower);
  M.geometry(block([4.2, 1.8, 4.2], [-9, 11.6, -2]), towerGlass);
  M.geometry(block([8, 0.5, 9], [-9, 12.6, -2]), roof);
  for (const s of [-1, 1]) M.geometry(block([5, 1.1, 1], [s * 5, 0.55, 3]), desk);
  for (const x of [-6, -4, 4, 6]) M.geometry(block([1.4, 1, 0.08], [x, 1.5, 3]), screen);
  M.geometry(block([2.2, 3.2, 0.12], [0, 1.6, 6.08]), door);
  const m = M.mesh(), d = centreOnBase(m);
  return {
    mesh: m,
    rig: shifted({ kind: 'pivots', like: 'building', height: 13.5, length: 24, width: 12, body: [0, 2.5, 0], pivots: [
      { name: 'door', label: 'Front door', role: 'door', at: [-1.1, 1.6, 6.08], axis: [0, 1, 0], min: 0, max: 1.6, parts: ['Door'] },
    ] }, d),
    pieces: piecesOf(m, [
      ['Hall', ['Hall'], 'concrete', { role: 'wall' }],
      ['Glazing', ['Glazing'], 'glass', { role: 'glass', hit: 'weak' }, ['glass']],
      ['Roof', ['Roof'], 'steel', { role: 'roof' }],
      ['Tower', ['Tower'], 'concrete', { role: 'wall' }],
      ['Tower cab', ['Tower cab'], 'glass', { role: 'glass', hit: 'weak' }, ['glass']],
      ['Desks', ['Desks'], 'oak', { role: 'body' }],
      ['Screens', ['Screens'], 'glass', { role: 'light', hit: 'weak' }, ['light']],
      ['Door', ['Door'], 'steel', { role: 'door', stiffness: 1, hit: 'normal' }, ['gear']],
    ]),
    hitZones: [
      { id: 'zone-hall', name: 'Hall', shape: 'box', center: [0, 2.5, 0], size: [24, 5, 12], multiplier: 1.0, hp: 1400, effect: 'break', linkedPart: 'Hall' },
      { id: 'zone-tower', name: 'Tower cab', shape: 'box', center: [-9, 11.6, -2], size: [4.4, 2, 4.4], multiplier: 1.6, hp: 300, effect: 'break', linkedPart: 'Tower cab' },
      { id: 'zone-glazing', name: 'Glazing', shape: 'box', center: [0, 2.2, 6], size: [20, 2.6, 0.6], multiplier: 1.8, hp: 220, effect: 'break', linkedPart: 'Glazing' },
    ].map((z) => Z(z, d)),
    physics: { environment: 'land', gravity: 1, buoyancy: 0, wind: 1 },
  };
}

/** The cenote (models/cenote.js) as an object: a limestone rim round a deep water hole, with hanging roots and a rock lip. */
function cenote() {
  const M = new MeshBuild();
  const rock = M.region('Rock rim', '#b5a98e', 'stone', { phys: { role: 'body', body: 'rigid' } });
  const inner = M.region('Rock walls', '#8f8268', 'stone', { phys: { role: 'body', body: 'rigid' } });
  const water = M.region('Water', '#1e7a8c', 'water', { phys: { role: 'body', body: 'soft' } });
  const roots = M.region('Roots', '#5a4632', 'cotton', { phys: { role: 'tail', hit: 'weak' } });
  const R = 9, r = 4.2;
  for (let k = 0; k < 14; k++) {
    const a = (k / 14) * TAU, a2 = ((k + 1) / 14) * TAU;
    // (an outward ring slab, its top at y 2.4 falling a little each step)
    const p = (rad, y, ang) => [Math.cos(ang) * rad, y, Math.sin(ang) * rad];
    sheet(M, rock, [[p(R, 2.0, a), p(R, 2.0, a2), p(r, 2.4, a2)], [p(R, 2.0, a), p(r, 2.4, a2), p(r, 2.4, a)]]);
    sheet(M, rock, [[p(R + 1.2, 0.4, a), p(R + 1.2, 0.4, a2), p(R, 2.0, a2)], [p(R + 1.2, 0.4, a), p(R, 2.0, a2), p(R, 2.0, a)]]);
    sheet(M, inner, [[p(r, 2.4, a), p(r, 2.4, a2), p(r * 0.85, -3.4, a2)], [p(r, 2.4, a), p(r * 0.85, -3.4, a2), p(r * 0.85, -3.4, a)]]);
  }
  ell(M, water, [r * 2 * 0.92, 0.3, r * 2 * 0.92], [0, 0.1, 0]);
  ell(M, water, [r * 2 * 0.8, 6.4, r * 2 * 0.8], [0, -3, 0]);
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * TAU + 0.3;
    M.geometry(bar([Math.cos(a) * r, 2.4, Math.sin(a) * r], [Math.cos(a) * (r - 0.7), -0.4, Math.sin(a) * (r - 0.7)], 0.05, 0.02, 5), roots);
  }
  const m = M.mesh(), d = centreOnBase(m);
  return {
    mesh: m,
    pieces: piecesOf(m, [
      ['Rock rim', ['Rock rim'], 'stone', { role: 'body', body: 'rigid' }],
      ['Rock walls', ['Rock walls'], 'stone', { role: 'body', body: 'rigid' }],
      ['Water', ['Water'], 'water', { role: 'body', body: 'soft' }],
      ['Roots', ['Roots'], 'cotton', { role: 'tail', hit: 'weak' }, ['cloth']],
    ]),
    hitZones: [
      { id: 'zone-rim', name: 'Rock rim', shape: 'box', center: [0, 2.2, 0], size: [2 * (R + 1.2), 1.2, 2 * (R + 1.2)], multiplier: 1.0, hp: 1200, effect: 'none', linkedPart: 'Rock rim' },
      { id: 'zone-hole', name: 'Water hole', shape: 'sphere', center: [0, 0, 0], size: [r * 2, 1, r * 2], multiplier: 1.0, hp: 400, effect: 'none', linkedPart: 'Water' },
    ].map((z) => Z(z, d)),
    physics: { environment: 'sea', gravity: 1, buoyancy: 1, wind: 0 },
  };
}

/** The climbing gym (models/climbGym.js) as an object: the hall, its glazed front, a bouldering wall, a rope wall with belay lines, crash mats and benches. */
function climbGym() {
  const M = new MeshBuild();
  const walls = M.region('Hall walls', '#9a958c', 'concrete', { phys: { role: 'wall' } });
  const glass = M.region('Glazing', '#8db6c6', 'glass', { phys: { role: 'glass', hit: 'weak' } });
  const roof = M.region('Roof', '#4a4d52', 'steel', { phys: { role: 'roof' } });
  const boulder = M.region('Bouldering wall', '#c9b896', 'wood', { phys: { role: 'wall' } });
  const ropeWall = M.region('Rope wall', '#b5a98e', 'wood', { phys: { role: 'wall' } });
  const holds = M.region('Holds', '#e6c23d', 'plastic', { phys: { role: 'body', hit: 'weak' } });
  const mats = M.region('Crash mats', '#2f5fa8', 'fabric', { phys: { role: 'body', body: 'soft', friction: 0.9, bounce: 0.3 } });
  const lines = M.region('Belay lines', '#d7d1c2', 'cotton', { phys: { role: 'handle', hit: 'weak' } });
  const benches = M.region('Benches', '#7a5a36', 'oak', { phys: { role: 'body' } });
  const door = M.region('Door', '#4a4d52', 'steel', { phys: { role: 'door', stiffness: 1, hit: 'normal' } });
  const W = 22, H = 13, D = 15;
  M.geometry(block([W, 0.3, D], [0, 0.15, 0]), walls);
  M.geometry(block([W, H, 0.3], [0, H / 2, -D / 2 + 0.15]), walls);
  M.geometry(block([0.3, H, D], [-W / 2 + 0.15, H / 2, 0]), walls);
  M.geometry(block([0.3, H, D], [W / 2 - 0.15, H / 2, 0]), walls);
  M.geometry(block([W, 3.5, 0.2], [0, 8, D / 2 - 0.1]), glass);
  M.geometry(block([W + 0.6, 0.4, D + 0.6], [0, H + 0.2, 0]), roof);
  M.geometry(block([7, 4.4, 0.5], [-6, 2.2, -D / 2 + 0.8]), boulder);
  M.geometry(block([6, 12.5, 0.5], [3.5, 6.25, -D / 2 + 0.8]), ropeWall);
  for (let i = 0; i < 22; i++) {
    const x = -8.5 + (i % 8) * 0.7, y = 0.8 + Math.floor(i / 8) * 1.3;
    M.geometry(block([0.28, 0.28, 0.3], [x, y, -D / 2 + 1.15]), holds);
  }
  for (let i = 0; i < 18; i++) {
    const x = 1.2 + (i % 6) * 0.85, y = 0.9 + Math.floor(i / 6) * 2.9;
    M.geometry(block([0.28, 0.28, 0.3], [x, y, -D / 2 + 1.15]), holds);
  }
  for (const x of [-6, 3.5]) M.geometry(block([7.5, 0.35, 2.6], [x, 0.18, -D / 2 + 2.4]), mats);
  for (const x of [1.6, 3.5, 5.4]) M.geometry(bar([x, 12.4, -D / 2 + 1], [x, 0.4, -D / 2 + 3.2], 0.02, 0.02, 5), lines);
  for (const x of [-3, 5]) M.geometry(block([3, 0.45, 0.6], [x, 0.23, 2]), benches);
  M.geometry(block([2.2, 3.2, 0.12], [0, 1.6, D / 2 - 0.06]), door);
  M.geometry(block([6, 2.6, 0.15], [-6, 2.2, D / 2 - 0.1]), glass);
  const m = M.mesh(), d = centreOnBase(m);
  return {
    mesh: m,
    rig: shifted({ kind: 'pivots', like: 'building', height: H + 0.4, length: W, width: D, body: [0, H / 2, 0], pivots: [
      { name: 'door', label: 'Front door', role: 'door', at: [-1.1, 1.6, D / 2 - 0.06], axis: [0, 1, 0], min: 0, max: 1.6, parts: ['Door'] },
    ] }, d),
    pieces: piecesOf(m, [
      ['Hall walls', ['Hall walls'], 'concrete', { role: 'wall' }],
      ['Glazing', ['Glazing'], 'glass', { role: 'glass', hit: 'weak' }, ['glass']],
      ['Roof', ['Roof'], 'steel', { role: 'roof' }],
      ['Bouldering wall', ['Bouldering wall'], 'wood', { role: 'wall' }],
      ['Rope wall', ['Rope wall'], 'wood', { role: 'wall' }],
      ['Holds', ['Holds'], 'plastic', { role: 'body', hit: 'weak' }],
      ['Crash mats', ['Crash mats'], 'fabric', { role: 'body', body: 'soft', friction: 0.9, bounce: 0.3 }],
      ['Belay lines', ['Belay lines'], 'cotton', { role: 'handle', hit: 'weak' }, ['gear']],
      ['Benches', ['Benches'], 'oak', { role: 'body' }],
      ['Door', ['Door'], 'steel', { role: 'door', stiffness: 1, hit: 'normal' }, ['gear']],
    ]),
    hitZones: [
      { id: 'zone-hall', name: 'Hall', shape: 'box', center: [0, H / 2, 0], size: [W, H, D], multiplier: 1.0, hp: 2200, effect: 'break', linkedPart: 'Hall walls' },
      { id: 'zone-glazing', name: 'Glazing', shape: 'box', center: [0, 8, D / 2], size: [W, 3.5, 0.6], multiplier: 1.8, hp: 400, effect: 'break', linkedPart: 'Glazing' },
      { id: 'zone-boulder', name: 'Bouldering wall', shape: 'box', center: [-6, 2.2, -D / 2 + 1], size: [7, 4.4, 1], multiplier: 1.2, hp: 500, effect: 'break', linkedPart: 'Bouldering wall' },
      { id: 'zone-ropewall', name: 'Rope wall', shape: 'box', center: [3.5, 6.25, -D / 2 + 1], size: [6, 12.5, 1], multiplier: 1.2, hp: 700, effect: 'break', linkedPart: 'Rope wall' },
    ].map((z) => Z(z, d)),
    physics: { environment: 'land', gravity: 1, buoyancy: 0, wind: 0 },
  };
}

const V = 'From the code: vehicles';
const C = 'From the code: creatures';
const B = 'From the code: buildings and props';

const recipes = [
  { id: 'creatures/animals/dog', name: 'Dog (feelings)', tags: ['dog', 'animal', 'creature', 'emotion'], category: C, kind: 'creature', kg: 30, notes: 'A dog of pieces: ears, eyes, pupils, eyelids, brows, jaw, mouth, hair and tail. Its feelings are piece animations (rig/pieceAnim.js): angry and growling with hair up, cautious with ears up listening, happy with tail wagging, scared.', build: dogFace },
  { id: 'creatures/humans/human-face', name: 'Human face (feelings)', tags: ['human', 'creature', 'emotion'], category: C, kind: 'creature', kg: 5, notes: 'A human face of pieces (with a right arm to wave): brows, eyelids, pupils, jaw, mouth and hair. Its feelings are piece animations: happy, angry, sad, surprised and waving.', build: humanFace },
  { id: 'vehicles/road/car', name: 'Car', tags: ['car', 'vehicle', 'gear', 'rigged'], category: V, kind: 'vehicle', kg: 1200, notes: 'The plain car in code baked as an object: body, doors, trunk (lid and box), glass and wheels as pieces; its four wheels on pivots; hit zones. Its rig events (public/examples/rigs/vehicle.rig.json): enter the car (F), drive and leave.', build: car },
  { id: 'vehicles/military/tank', name: 'Main battle tank', tags: ['tank', 'vehicle', 'armour', 'rigged'], category: V, kind: 'vehicle', kg: 62000, notes: 'The tank in code (models/tank.js) baked as an object: armoured hull and tracks, its turret and gun on pivots, and hit zones for the hull, tracks, turret and gun.', build: tank },
  { id: 'vehicles/air/helicopter', name: 'Helicopter', tags: ['helicopter', 'aircraft', 'vehicle', 'rigged'], category: V, kind: 'vehicle', kg: 6000, notes: 'The helicopter in code (models/helicopter.js) baked as an object: fuselage, glass, tail, skids, and main and tail rotors on pivots that turn.', build: helicopter },
  { id: 'vehicles/air/jet', name: 'Fighter jet', tags: ['jet', 'aircraft', 'vehicle', 'rigged'], category: V, kind: 'vehicle', kg: 12000, notes: 'The fighter jet in code (models/jetFlight.js) baked as an object: fuselage, canopy, wings, tail and exhaust, its rudder on a pivot, and hit zones.', build: jet },
  { id: 'ships/boats/rowboat', name: 'Rowing boat', tags: ['boat', 'rowboat', 'vehicle', 'rigged'], category: V, kind: 'vehicle', kg: 180, notes: 'The rowing boat’s hull (sim/buoyancy.js rowBoatHull) baked as an object: hull, deck, thwarts and oars, the oars on a pivot; it floats (buoyancy 1).', build: () => boat('rowboat') },
  { id: 'ships/boats/motorboat', name: 'Motor boat', tags: ['boat', 'motorboat', 'vehicle', 'rigged'], category: V, kind: 'vehicle', kg: 420, notes: 'A motor boat from the same hull with cabin, windscreen and outboard motor on a steering pivot; floats.', build: () => boat('motorboat') },
  { id: 'ships/boats/sailing-dinghy', name: 'Sailing dinghy', tags: ['boat', 'sailboat', 'dinghy', 'vehicle', 'rigged'], category: V, kind: 'vehicle', kg: 260, notes: 'A sailing dinghy from the same hull: mast, boom and cloth sail (wind physics), rudder on a pivot; floats.', build: () => boat('dinghy') },
  { id: 'ships/boats/canoe', name: 'Canoe', tags: ['boat', 'canoe', 'vehicle', 'rigged'], category: V, kind: 'vehicle', kg: 65, notes: 'A canoe from the same hull: long and narrow, with two paddles on a pivot; floats.', build: () => boat('canoe') },
  { id: 'vehicles/siege/catapult', name: 'Catapult', tags: ['catapult', 'siege', 'vehicle', 'rigged'], category: V, kind: 'vehicle', kg: 900, notes: 'The catapult in code (models/catapult.js) baked as an object: timber frame, wheels, throwing arm, bucket and rope; wheels and arm on pivots, with hit zones.', build: catapult },
  ...['horse', 'deer', 'cattle', 'sheep', 'boar', 'fox', 'elephant'].map((sp) => {
    const S = SPECIES[sp];
    const names = { horse: 'Horse', deer: 'Red deer', cattle: 'Cow', sheep: 'Sheep', boar: 'Wild boar', fox: 'Red fox', elephant: 'Elephant' };
    return { id: libraryId(sp), name: names[sp], tags: [sp, 'animal', 'creature', 'rigged', sp === 'deer' || sp === 'boar' ? 'ungulate' : ''].filter(Boolean), category: C, kind: 'creature', kg: S.kg, notes: `The ${sp} of models/animal.js (render/beasts.js) baked as an object: body, head, legs and tail as pieces, its four-legged skeleton fitted to the mesh, part physics and head, body and leg hit zones.`, build: () => quadruped(sp) };
  }),
  ...Object.keys(BIRD).map((sp) => {
    const P = BIRD[sp];
    const names = { crow: 'Crow', gull: 'Gull', pigeon: 'Pigeon', buzzard: 'Buzzard', eagle: 'Golden eagle' };
    return { id: libraryId(sp), name: names[sp], tags: [sp, 'bird', 'animal', 'creature', 'rigged'], category: C, kind: 'creature', kg: P.kg, notes: `The ${sp} of models/animal.js (render/animals.js) baked as an object: body, head, wings, tail and legs, with head, wing and tail pivots that flap and turn, part physics and hit zones.`, build: () => bird(sp) };
  }),
  { id: 'creatures/fantasy/dragon', name: 'Dragon', tags: ['dragon', 'creature', 'rigged', 'fantasy'], category: C, kind: 'creature', kg: 900, notes: 'The dragon in code (models/dragon.js, render/dragon.js) baked as an object: body, neck, head, spread wings, three tail segments and legs; neck, head, wings and tail on pivots, part physics and hit zones.', build: dragon },
  { id: 'creatures/fantasy/phoenix', name: 'Phoenix', tags: ['phoenix', 'bird', 'creature', 'rigged', 'fantasy'], category: C, kind: 'creature', kg: 7, notes: 'The phoenix in code (models/phoenixPerch.js) baked as an object: body, head, crest, spread wings, three tail feathers and legs, on pivots that flap and turn, with part physics and hit zones.', build: phoenix },
  { id: 'buildings/house', name: 'House', tags: ['house', 'building', 'timber', 'rigged'], category: B, kind: 'building', kg: 42000, notes: 'A timber-framed house in the manner of models/house.js: plaster walls, tiled gable roof, chimney, framed windows and a front door on a hinge pivot; walls, roof, door, windows, timber and floor as pieces.', build: house },
  { id: 'props/lights/brazier', name: 'Brazier', tags: ['brazier', 'fire', 'iron', 'prop'], category: B, kind: 'thing', kg: 24, notes: 'The iron brazier in code (models/brazier.js) baked as an object: bowl, coals and legs as pieces; the coals catch fire when hit.', build: brazier },
    { id: 'buildings/parts/fence', name: 'Wooden fence', tags: ['fence', 'wood', 'prop'], category: B, kind: 'thing', kg: 38, notes: 'The timber fence in code (models/fence.js) baked as an object: posts and rails as pieces, with breakable hit zones.', build: fence },
  { id: 'buildings/brick-house', name: 'Brick house', tags: ['house', 'building', 'brick', 'rigged', 'furnished'], category: B, kind: 'building', kg: 85000, notes: 'A brick house in the manner of models/furnishedHouse.js baked as an object: brick walls, plaster skin, flat concrete roof, chimney, framed windows, hinged front door and kitchen units inside; every part a piece.', build: brickHouse },
  ...[['chair','Chair',12],['armchair','Armchair',14],['sofa','Sofa',35],['coffeeTable','Coffee table',14],['diningTable','Dining table',28],['desk','Desk',22],['wardrobe','Wardrobe',45],['bookshelf','Bookshelf',30],['bed','Bed',40],['floorLamp','Floor lamp',6],['tableLamp','Table lamp',3]].map(([fk, name, kg]) => ({ id: libraryId(fk.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase()), name, tags: ['furniture', fk, 'prop'], category: B, kind: 'thing', kg, notes: `The ${name.toLowerCase()} of models/furniturePieces.js baked as an object: its parts grouped by material into pieces${fk.includes('Lamp') ? ', its bulb a light piece' : ''}.`, build: () => furnitureObject(fk) })),
  { id: 'buildings/station', name: 'Train station', tags: ['station', 'train', 'railway', 'building', 'rigged'], category: B, kind: 'building', kg: 900000, notes: 'The train station in code (render/rail.js, rail/plan.js) baked as an object, 75 m long: platforms, paving, station building with glazing and roofs, canopies, footbridge over the ballast and benches; its doors on hinge pivots.', build: station },
  { id: 'props/signs/traffic-signal', name: 'Traffic signal', tags: ['traffic', 'signal', 'light', 'street', 'rigged'], category: B, kind: 'thing', kg: 18, notes: 'The traffic lights in code (render/cityLife.js) baked as an object: pole, housing, back board and visors, with Red, Amber and Green Light pieces (rig/pieceLights.js) that switch, pulse and cycle.', build: trafficSignal },
];

/** The shipyard, terminal, couch, torpedo, cenote and climbing gym: named things the engine builds,
 * baked as objects with pieces, pivots and hit zones, so they are files, not scripts, in the editor. */
recipes.push(
  { id: 'vehicles/military/torpedo', name: 'Torpedo', tags: ['torpedo', 'weapon', 'sea', 'rigged'], category: V, kind: 'vehicle', kg: 1600, notes: 'A torpedo as an object: warhead, body, fins, motor and propeller as pieces, its propeller on a pivot that turns; it floats (buoyancy 1). Warhead, body and motor hit zones.', build: torpedo },
  { id: 'furniture/couch', name: 'Couch', tags: ['couch', 'sofa', 'furniture', 'prop'], category: B, kind: 'thing', kg: 45, notes: 'The couch of models/couch.js baked as an object: wooden frame and legs, foam upholstery (soft, burns), seat and back cushions, and a wool plaid over one arm; each a piece.', build: couch },
  { id: 'buildings/shipyard', name: 'Shipyard', tags: ['shipyard', 'docks', 'port', 'crane', 'rigged'], category: B, kind: 'building', kg: 180000, notes: 'The shipyard of models/docks.js and models/port.js baked as an object: quay and water, twin slipways, a timber shed, a crane whose jib slews on a pivot, stacked timber and barrels; quay, slipway, shed, crane, cable, timber and barrels as pieces.', build: shipyard },
  { id: 'buildings/terminal', name: 'Terminal', tags: ['terminal', 'building', 'airport', 'port', 'rigged'], category: B, kind: 'building', kg: 900000, notes: 'A terminal hall baked as an object: the glazed hall and its roof, a control tower with its cab, desks, lit screens and a front door on a hinge pivot; hall, glazing, roof, tower, desks, screens and door as pieces.', build: terminal },
  { id: 'nature/rocks/cenote', name: 'Cenote', tags: ['cenote', 'sinkhole', 'water', 'rock', 'nature'], category: B, kind: 'thing', kg: 220000, notes: 'The cenote of models/cenote.js baked as an object: a limestone rim and inner rock walls round a deep water hole, with hanging roots; rim, walls, water and roots as pieces.', build: cenote },
  { id: 'buildings/climb-gym', name: 'Climbing gym', tags: ['climbgym', 'climbing', 'gym', 'building', 'rigged'], category: B, kind: 'building', kg: 320000, notes: 'The climbing gym of models/climbGym.js baked as an object: the glazed hall, a bouldering wall and a 12.5 m rope wall with holds, crash mats, belay lines and benches, and a front door on a hinge pivot; hall, glazing, roof, walls, holds, mats, lines, benches and door as pieces.', build: climbGym },
);

/** What the world draws with its own builders (render/*), baked as they are built (objects/bakedObjects.js): the rest of
 * the creatures and dog breeds, the detailed helicopter and jet, the train car, the shaped cars, the village and the docks. */
recipes.push(...BAKED_RECIPES);
/** The second pass (objects/bakedModels.js): every tree kind, nature, props, vehicles, buildings, the frigate's gun,
 *  anchor and capstan, the drone camp's pieces and the port's boxes and cranes, from their models and drawings. */
recipes.push(...TREE_RECIPES, ...BAKED_MODEL_RECIPES);

/** The code-built object examples: recipes with their builders (objects/examples.js). */
export const CODE_OBJECT_EXAMPLES = recipes;
