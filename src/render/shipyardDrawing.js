import * as THREE from 'three';
import { VillageDrawing } from './villageDrawing.js';
import { CrewDrawing } from './frigateCrew.js';
import { buildDockPiece, layBrow, shapesOf } from './docks.js';
import { partsFromDrawing } from './villageKit.js';
import { buildingDrawing, buildingRig } from '../models/buildingFile.js';
import { DOCK_PIECE_FILES, BROW_FILE } from '../world/gen/port/docksLayout.js';

/**
 * The shipyard's people and what comes and goes with a ship (src/world/transport/sea/shipyard.js: the 'shipyard'
 * prop's yard, made by the simulation's first step), in the yard's frame (the group is placed at
 * the prop, as the docks' own drawing beside it: render/docks.js through render/villageDrawing.js):
 *
 *  - the master, the shipwrights and the captains: drawn as the frigate's crew is
 *    (render/frigateCrew.js CrewDrawing: the full figure near the camera in his outfit — a leather
 *    apron, the master's and the captain's coats, the captain's cocked hat — the instanced stand-in
 *    farther off), with what they hold (adze, mallet and iron, saw, plane, tar brush, the pump's
 *    brake, a plank or canvas on the shoulder, the captain's papers);
 *  - with a ship alongside: the brow up to her entry port, her hawsers to the bollards;
 *  - a repair's: the stages slung over her side, the sheers on her deck and the new mast swayed
 *    up from the quay, the hand cart with its load;
 *  - the yard's launch (out to a ship lying off).
 *
 * Each piece is a small merged model, placed each frame from the yard's state; a ship's pieces from her frame through
 * the yard's (she moves at her moorings). Drawn from their files (world/gen/port/docksLayout.js DOCK_PIECE_FILES): the spar, the cart
 * (its load its ctx), the sheers, a stage (made for her gangway: another size is made to it, buildDockPiece), a hawser
 * (a unit long, stretched) and the launch; the brow from its file's shapes laid to its length (BROW_FILE,
 * render/docks.js layBrow: its foot the quay file's point, its head her rig file's browHead). The hawsers run from
 * the quay file's `mooring` points on their bollards to the points of hers they name (docksLayout's moorings). The
 * hull on the stocks is framed and planked on the quay file's `slipFrames` table (render/docks.js slipHull).
 */
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _Y = new THREE.Vector3(0, 1, 0);
const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/**
 * A piece's parts: the brow laid from its file's shapes (BROW_FILE) to its params; a piece with a file from it (made for
 * its generator's params: a stage of another size is made to its own, buildDockPiece); else made to its params.
 */
function pieceParts(kind, params, ctx) {
  const from = (id) => {
    const D = buildingDrawing(id, ctx);
    if (!D) console.warn(`shipyard: the piece ${id} is not read (models/buildingFile.js loadBuildingFiles)`);
    return D ? partsFromDrawing(D) : null;
  };
  if (kind === 'brow') {
    const S = from(BROW_FILE);
    return S ? layBrow(shapesOf(S), params) : buildDockPiece(kind, params);
  }
  const file = DOCK_PIECE_FILES[kind];
  if (file && fits(file, params)) {
    const B = from(file);
    if (B) return { parts: B };
  }
  return buildDockPiece(kind, params);
}
/** Whether a piece's file was made for these params (its generator's; within a centimetre). */
function fits(file, params) {
  const g = buildingRig(file)?.generator?.params ?? {};
  return Object.entries(params).every(([k, v]) => typeof v !== 'number' || Math.abs((g[k] ?? v) - v) < 0.01);
}

export class ShipyardDrawing {
  constructor(pr, world) {
    this.pr = pr;
    this.world = world;
    this.group = new THREE.Group();
    this.group.name = 'shipyard';
    this.pieces = {};
    this.time = 0;
    this.stats = { drawCalls: 0, tris: 0 };
    this.checkT = 0;
    this.alongside = null;
    // (the hull on the stocks: drawn here as far as the yard has got with it; at once, for a place seen from afar too)
    this.slip = null;
    this.slipHull(pr.yard ?? null);
  }

  /**
   * The hull on the stocks as far as the yard has got with it (src/world/transport/sea/shipyard.js Y.build: its
   * frames going up, its planking, down the ways at her launch, afloat): rebuilt as it gets on (a
   * frame, a strake at a time), slid down the ways and off into the water at her launch.
   */
  slipHull(Y) {
    const Lo = Y?.Lo ?? this.pr.params?.layout;
    if (!Lo) return;
    const b = Y?.build ?? null;
    const nf = b ? Math.floor(b.frames) : Lo.frames.length;
    const planks = b ? (b.stage === 'frames' ? 0 : Math.round(b.planks * 11) / 11) : null;
    const key = `${nf}|${planks}`;
    if (this.slip?.key !== key) {
      if (this.slip) {
        this.group.remove(this.slip.d.group);
        for (const m of this.slip.d.meshes) m.geometry?.dispose();
      }
      const d = new VillageDrawing({ kind: 'docks:slipHull', params: {}, p: [0, 0, 0] }, null, buildDockPiece('slipHull', { layout: Lo, frames: nf, planks }));
      for (const m of d.meshes) {
        m.castShadow = !m.userData.detail;
        m.receiveShadow = true;
      }
      this.group.add(d.group);
      this.slip = { key, d };
    }
    // (her launch: down the ways and out into the water; afloat a while, then towed off: a new keel laid)
    const g = this.slip.d.group;
    const st = b?.stage;
    const run = st === 'launch' ? smooth(b.slide) * 14 : st === 'afloat' ? 14 + Math.min(1, b.t / 20) * 10 : 0;
    const drop = st === 'launch' || st === 'afloat' ? Math.min(Lo.level + 2.4, Math.max(0, run - 4) * 0.45) : 0;
    g.position.set(-run, -drop + (st === 'afloat' ? 0.04 * Math.sin(this.time * 1.2) : 0), 0);
    g.visible = !(st === 'afloat' && b.t > (b.away ?? 60));
  }

  /** A piece's drawing (made when first wanted; kept, shown and hidden): from its file if it has one (ctx: what it shows). */
  piece(key, kind, params = {}, ctx = {}) {
    let P = this.pieces[key];
    if (!P) {
      const pr = { kind: `docks:${kind}`, params, p: [0, 0, 0] };
      const d = new VillageDrawing(pr, null, pieceParts(kind, params, ctx));
      for (const m of d.meshes) {
        m.castShadow = !m.userData.detail;
        m.receiveShadow = true;
        m.frustumCulled = kind !== 'line';
      }
      P = this.pieces[key] = { d, g: d.group };
      this.group.add(d.group);
      this.stats.drawCalls += d.stats.drawCalls;
      this.stats.tris += d.stats.tris;
    }
    P.g.visible = true;
    P.used = true;
    return P.g;
  }

  update(dt = 0) {
    const Y = this.pr.yard;
    if (!Y) return;
    this.time += dt;
    this.slipHull(Y);
    if (!this.crew) this.crew = new CrewDrawing({ group: this.group, world: this.world, level: 0 }, { crew: Y }, { orders: false, name: 'shipyard:men' });
    this.crew.update(dt);
    for (const P of Object.values(this.pieces)) P.used = false;
    const Lo = Y.Lo;
    // the ship alongside (looked for twice a second)
    this.checkT -= dt;
    if (this.checkT <= 0) {
      this.checkT = 0.5;
      this.alongside = (this.world?.frigates ?? []).find((F) => Y.access(F) === 'brow') ?? null;
    }
    const A = this.alongside;
    if (A) {
      this.piece('brow', 'brow', { a: Lo.brow.foot, b: Lo.brow.top, width: Lo.brow.width, steps: Lo.brow.steps, deck: Lo.brow.deck, trestle: this.browAtEdge(Lo), ground: Lo.level });
      Lo.moorings.forEach((M, k) => this.rope(`moor${k}`, M.at, Y.fromShip(A, M.ship), 0.03));
    }
    // a repair's pieces
    for (const J of Y.jobs) {
      const F = J.F;
      const yaw = F.ship.body.yaw - Y.heading;
      J.stages.forEach((st, k) => {
        if (!st.rigged) return;
        const g = this.piece(`stage${k}`, 'stage', { len: st.len, drop: st.rail[1] + 0.9 - st.y, inboard: Math.abs(st.z) - Math.abs(st.rail[2]) - 0.35 });
        const p = Y.fromShip(F, [st.x, st.y, st.z]);
        g.position.set(p[0], p[1], p[2]);
        g.rotation.set(0, yaw + (st.side > 0 ? Math.PI : 0), 0);
      });
      const S = J.sheers;
      if (S) {
        const g = this.piece('sheers', 'sheers');
        const p = Y.fromShip(F, [S.x, S.y, 0]);
        g.position.set(p[0], p[1], p[2]);
        // (raised from lying forward along the deck to upright, a little raked)
        g.rotation.set(0, yaw, -(1 - smooth(S.rig)) * 1.45 - 0.06, 'YXZ');
        const sp = this.piece('newMast', 'spar');
        const from = [Lo.cart.quay[0] + 2.5, Lo.level + 0.5, Lo.cart.quay[1] + 1.2];
        const over = Y.fromShip(F, [S.x, S.y + 7.5, -3]);
        const step = Y.fromShip(F, [S.x, S.y, 0]);
        const s = smooth(S.sway);
        const q = [0, 1, 2].map((i) => (1 - s) * (1 - s) * from[i] + 2 * s * (1 - s) * over[i] + s * s * step[i]);
        sp.position.set(q[0], q[1], q[2]);
        sp.rotation.set(0, yaw, smooth(Math.min(1, S.sway * 1.7)) * (Math.PI / 2), 'YXZ');
      }
    }
    // the cart, the launch
    const C = Y.cart;
    for (const [key, load, on] of [['cartLoaded', { planks: true, canvas: true }, !!C.load], ['cart', {}, !C.load]]) {
      if (!on) continue;
      const g = this.piece(key, 'cart', {}, load);
      g.position.set(C.p[0], C.p[1], C.p[2]);
      g.rotation.set(0, C.yaw - Math.PI / 2, 0);
    }
    const B = Y.launch;
    const lg = this.piece('launch', 'launch');
    lg.position.set(B.p[0], -0.16 + 0.03 * Math.sin(this.time * 1.3), B.p[2]);
    lg.rotation.set(0.02 * Math.sin(this.time * 0.9), B.yaw, 0.03 * Math.sin(this.time * 1.1));
    for (const P of Object.values(this.pieces)) if (!P.used) P.g.visible = false;
  }

  /** Where the brow crosses the quay's edge (z 0): a trestle under it there. */
  browAtEdge(Lo) {
    const a = Lo.brow.foot, b = Lo.brow.top;
    const t = (-0.35 - a[2]) / (b[2] - a[2]);
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, -0.35];
  }

  /** A rope between two points (a unit piece stretched between them). */
  rope(key, a, b, r) {
    const g = this.piece(key, 'line');
    _a.set(a[0], a[1], a[2]);
    _b.set(b[0], b[1], b[2]);
    _d.subVectors(_b, _a);
    const L = _d.length();
    g.position.copy(_a);
    g.quaternion.setFromUnitVectors(_Y, _d.normalize());
    g.scale.set(r, Math.max(0.01, L), r);
  }

  dispose() {
    this.crew?.dispose();
    this.group.parent?.remove(this.group);
  }
}
