import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { frigateLayout, halfBreadth, innerHalf, inOutline, outlineArea, DECK_Y, DECK_THICK, BEAM_DEPTH, KEEL_Y, KEEL_DEPTH } from '../src/vehicles/ship/frigateLayout.js';
import { buildScene } from '../src/models/voxelizer.js';
import { FrigateDrawing, FRIGATE_LOD } from '../src/render/frigate.js';
import { MATERIALS } from '../src/sim/materials.js';
import { F_HIDDEN } from '../src/sim/world.js';
import { SCENARIOS, SCENARIO_ALIASES, cloneScene } from './scenes.js';
import { FRIGATE, FRIGATE_AT, SEA_Y, dragonIsleHeight } from '../tools/authoring/lands/dragonIsle.js';

// The frigate (src/vehicles/ship/frigateLayout.js: the contract the model, its drawing, the simulation of
// her sails, rigging, anchors and guns and her crew build on; models/frigate.js her voxels;
// render/frigate.js, render/frigateHull.js her drawing).

const L = frigateLayout();
const d3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

test('frigate layout: her size is a Spanish frigate of the 1780s', () => {
  assert.ok(Math.abs(L.dims.lengthOnDeck - 46) < 1, `length on deck ${L.dims.lengthOnDeck}`);
  assert.ok(Math.abs(L.dims.beam - 11.5) < 0.2, `beam ${L.dims.beam}`);
  assert.ok(L.dims.draft > 4.8 && L.dims.draft < 5.8, `draft ${L.dims.draft}`);
  assert.deepEqual(L.masts.map((m) => m.id), ['fore', 'main', 'mizzen']);
  for (const m of L.masts) {
    assert.ok(m.tops.some((t) => t.kind === 'top') && m.tops.some((t) => t.kind === 'crosstrees'), `${m.id}: a top and crosstrees`);
    assert.deepEqual(m.parts.map((p) => p.kind), ['lower', 'topmast', 'topgallant']);
    for (const Y of m.yards) assert.ok(Y.y < m.height && Y.y > DECK_Y.upper && Y.lowered <= Y.y, `${Y.id} on its mast`);
  }
  // square sails on the fore and the main (course, topsail, topgallant), a spanker on the mizzen, jibs and staysails
  const sq = L.sails.filter((s) => s.kind === 'square').map((s) => s.id);
  for (const id of ['foreCourse', 'foreTopsail', 'foreTopgallant', 'mainCourse', 'mainTopsail', 'mainTopgallant']) assert.ok(sq.includes(id), id);
  const fa = L.sails.filter((s) => s.kind === 'fore-and-aft').map((s) => s.id);
  for (const id of ['spanker', 'jib', 'foreTopmastStaysail', 'mainStaysail']) assert.ok(fa.includes(id), id);
  for (const s of L.sails) assert.ok(s.area > 10 && Number.isFinite(s.area), `${s.id} area ${s.area}`);
  // the hull: wider amidships than at the ends, closed at the stem, the half-breadth never more than the half beam
  assert.ok(halfBreadth(0, 1) > halfBreadth(15, 1) && halfBreadth(15, 1) > halfBreadth(21, 1));
  assert.equal(halfBreadth(30, 0), 0);
  for (let x = -24; x < 24; x += 0.5) for (let y = KEEL_Y; y < 8; y += 0.5) assert.ok(halfBreadth(x, y) <= 5.751);
});

test('frigate layout: every sail\'s lines end on their own belaying pins', () => {
  const pins = new Map(L.pins.map((p) => [p.id, p]));
  const lines = new Map(L.rigging.map((r) => [r.id, r]));
  const used = new Map();
  for (const r of L.rigging) {
    if (!r.pin) continue;
    assert.ok(pins.has(r.pin), `${r.id}: its pin ${r.pin}`);
    assert.ok(d3(pins.get(r.pin).at, r.to) < 1e-6, `${r.id} ends at its pin`);
    assert.ok(!used.has(r.pin), `${r.pin} holds ${used.get(r.pin)} and ${r.id}`);
    used.set(r.pin, r.id);
    assert.ok(r.length > 1, `${r.id} has a length`);
  }
  for (const S of L.sails) {
    const ids = [S.halyard, S.peakHalyard, S.outhaul, S.downhaul, ...(S.sheets ?? []), ...(S.tacks ?? []), ...(S.braces ?? []), ...(S.clewlines ?? []), ...(S.buntlines ?? []), ...(S.brails ?? [])].filter(Boolean);
    assert.ok(S.halyard, `${S.id}: a halyard`);
    assert.ok(S.sheets.length >= 1, `${S.id}: sheets`);
    if (S.kind === 'square') {
      assert.equal(S.braces.length, 2, `${S.id}: braces`);
      assert.equal(S.clewlines.length, 2, `${S.id}: clewlines`);
      assert.ok(S.buntlines.length >= 2, `${S.id}: buntlines`);
      assert.equal(S.sheets.length, 2);
    }
    for (const id of ids) {
      const r = lines.get(id);
      assert.ok(r, `${S.id}: line ${id}`);
      assert.ok(r.pin && pins.has(r.pin), `${id} belayed`);
    }
  }
  // the standing rigging: shrouds, stays, backstays (no pins: set up with deadeyes and lanyards)
  for (const kind of ['shroud', 'stay', 'backstay']) assert.ok(L.rigging.some((r) => r.kind === kind && !r.pin), kind);
  // ratlines on every mast's lower and topmast shrouds, both sides, a rung every 0.38 m
  for (const m of L.masts) for (const side of ['port', 'starboard']) for (const level of ['lower', 'topmast']) {
    const R = L.ratlines.find((r) => r.mast === m.id && r.side === side && r.level === level);
    assert.ok(R && R.rungs > 10, `${m.id} ${side} ${level} ratlines`);
    assert.equal(R.spacing, 0.38);
  }
});

test('frigate layout: the guns sit behind their ports, on their decks, inside the hull', () => {
  const gun = L.guns.filter((g) => g.deck === 'gun');
  assert.equal(gun.length, 26);
  assert.equal(gun.filter((g) => g.side === 'port').length, 13);
  for (const g of gun) {
    assert.ok(Math.abs(g.calibre - 0.137) < 0.01 && g.weight > 1900, `${g.id}: an 18-pounder`);
  }
  assert.ok(L.guns.some((g) => g.deck === 'upper'), 'smaller guns on the upper deck');
  for (const g of L.guns) {
    const s = g.side === 'port' ? 1 : -1;
    assert.equal(Math.sign(g.axis[2]), s);
    const P = g.port;
    // the bore's axis through the port: in its width and between its sill and head, where it crosses the side
    assert.ok(Math.abs(g.muzzle[0] - P.centre[0]) < P.width / 2 && g.muzzle[1] > P.sill && g.muzzle[1] < P.head, `${g.id}: its axis through the port`);
    // the muzzle out past the side, the breech and the carriage inboard of the side's inner face
    const outer = Math.abs(P.centre[2]);
    assert.ok(s * g.muzzle[2] > outer - 0.05, `${g.id}: muzzle at the port`);
    const inner = innerHalf(g.at[0], P.sill);
    assert.ok(s * g.breech[2] < inner - 1 && s * g.carriage.front[2] < inner + 1e-6 && s * g.carriage.rear[2] > 0.5, `${g.id}: inboard`);
    const deckY = g.deck === 'gun' ? DECK_Y.gun : DECK_Y[g.level];
    assert.equal(g.at[1], deckY);
    // its crew stand on its deck, inside the ship, clear of the carriage at its recoil
    assert.ok(g.crewSpots.length >= 6, `${g.id}: crew`);
    for (const c of g.crewSpots) {
      assert.equal(c.at[1], deckY);
      assert.ok(Math.abs(c.at[2]) < innerHalf(c.at[0], deckY + 0.3) - 0.1, `${g.id} ${c.role} inside`);
    }
    for (const k of ['rack', 'cartridges', 'tub']) assert.ok(g[k]?.at, `${g.id}: ${k}`);
    assert.ok(g.rammer && g.sponge, `${g.id}: rammer and sponge`);
  }
  // ports apart from each other
  for (const a of L.guns) for (const b of L.guns) if (a !== b && a.side === b.side && a.deck === b.deck && a.level === b.level) assert.ok(Math.abs(a.port.centre[0] - b.port.centre[0]) > a.port.width + 0.3, `${a.id} / ${b.id}`);
});

test('frigate layout: the decks have headroom, the ladders join them, every deck reached from the upper deck', () => {
  const byId = Object.fromEntries(L.decks.map((d) => [d.id, d]));
  // a person stands under every covered deck (1.8 m under the beams)
  assert.ok(DECK_Y.upper - DECK_THICK - BEAM_DEPTH - DECK_Y.gun >= 1.8 - 1e-9, 'gun deck headroom');
  assert.ok(DECK_Y.quarterdeck - DECK_THICK - BEAM_DEPTH - DECK_Y.upper >= 1.8 - 1e-9, 'headroom under the quarterdeck');
  for (const d of L.decks) {
    assert.ok(d.clear >= 1.8, `${d.id}: clear ${d.clear}`);
    assert.ok(outlineArea(d.outline) > 20, `${d.id}: area`);
  }
  // the ladders: foot on the deck they come from, top at the one they go to, inside both
  const near = (D, x, z) => inOutline(D.outline, x, z) || inOutline(D.outline, x - 0.3, z) || inOutline(D.outline, x + 0.3, z);
  for (const l of L.ladders) {
    const A = byId[l.from];
    const B = byId[l.to];
    assert.ok(A && B, l.id);
    assert.equal(l.foot[1], A.y, `${l.id}: foot on ${A.id}`);
    assert.equal(l.top[1], B.y, `${l.id}: top at ${B.id}`);
    assert.ok(near(A, l.foot[0], l.foot[2]) && near(B, l.top[0], l.top[2]), `${l.id}: inside its decks`);
    assert.ok(l.pitch <= 46, `${l.id}: ${l.pitch}°: a step a quarter metre up and along`);
    // through an open hatch where it goes up through a deck
    if (l.from === 'gun') assert.ok(B.holes.some((h) => l.top[0] >= h.x0 - 0.01 && l.top[0] <= h.x1 + 0.01 && l.foot[0] >= h.x0 - 0.01 && l.foot[0] <= h.x1 + 0.01), `${l.id}: in its hatch`);
  }
  // reached: the ladders, and the gangways along the waist joining the quarterdeck and the forecastle at their height
  const links = new Map(L.decks.map((d) => [d.id, new Set()]));
  const join = (a, b) => (links.get(a).add(b), links.get(b).add(a));
  for (const l of L.ladders) join(l.from, l.to);
  for (const g of ['gangway.port', 'gangway.starboard']) for (const e of ['quarterdeck', 'forecastle']) {
    const G = byId[g];
    assert.ok(G.outline.some(([x, z]) => near(byId[e], x, z)), `${g} meets the ${e}`);
    join(g, e);
  }
  const seen = new Set(['upper']);
  const todo = ['upper'];
  while (todo.length) for (const n of links.get(todo.pop())) if (!seen.has(n)) (seen.add(n), todo.push(n));
  assert.deepEqual([...seen].sort(), L.decks.map((d) => d.id).sort());
});

test('frigate layout: the capstan\'s drum lines up with the hawse holes, the cables clear the masts', () => {
  const C = L.capstan;
  assert.ok(C.bars >= 8 && C.barLength > 2 && C.radius > C.drum.radius);
  assert.equal(C.at[1], DECK_Y.upper);
  assert.equal(L.anchors.length, 2);
  for (const A of L.anchors) {
    const hy = A.hawse.in[1];
    assert.ok(hy >= C.drum.y0 && hy <= C.drum.y1, `${A.id}: hawse ${hy} within the drum ${C.drum.y0}..${C.drum.y1}`);
    const path = A.cable.path;
    const last = path[path.length - 1];
    assert.ok(Math.abs(Math.hypot(last[0] - C.at[0], last[2] - C.at[2]) - C.drum.radius) < 1e-3, `${A.id}: onto the drum`);
    assert.ok(last[1] >= C.drum.y0 && last[1] <= C.drum.y1);
    // the hawse holes in the bow (on the hull's face), the cathead out over it
    assert.ok(Math.abs(Math.abs(A.hawse.out[2]) - halfBreadth(A.hawse.out[0], A.hawse.out[1])) < 0.15, `${A.id}: hawse on the bow`);
    assert.ok(Math.abs(A.cathead.end[2]) > halfBreadth(A.cathead.end[0], A.cathead.end[1]), `${A.id}: cathead outboard`);
    // from the hawse aft to the drum, level along the deck, clear of every mast it passes
    for (let k = 2; k < path.length - 1; k++) {
      const a = path[k];
      const b = path[k + 1];
      assert.ok(Math.abs(a[1] - b[1]) < 1e-6, 'level along the deck');
      for (const m of L.masts) {
        if (m.x < Math.min(a[0], b[0]) || m.x > Math.max(a[0], b[0])) continue;
        const t = (m.x - a[0]) / (b[0] - a[0]);
        const z = a[2] + (b[2] - a[2]) * t;
        assert.ok(Math.abs(z) > m.radius + A.cable.diameter / 2, `${A.id} clears the ${m.id}mast (${z.toFixed(2)})`);
      }
    }
    assert.ok(A.cable.length > 150 && A.anchor.weight > 1500);
  }
  // the men at the bars: two to a bar, round the capstan, out of the drumhead's way, on the deck
  const st = L.crewStations.capstan;
  assert.equal(st.length, C.bars * 2);
  const up = L.decks.find((d) => d.id === 'upper');
  for (const s of st) {
    const r = Math.hypot(s.at[0] - C.at[0], s.at[2] - C.at[2]);
    assert.ok(r > C.head.radius + 0.4 && r < C.radius, `capstan station at ${r.toFixed(2)}`);
    assert.ok(inOutline(up.outline, s.at[0], s.at[2]));
  }
  // and nothing else in the bars' sweep: ladders, hatches, masts
  for (const l of L.ladders) for (const p of [l.foot, l.top]) assert.ok(Math.hypot(p[0] - C.at[0], p[2] - C.at[2]) > C.radius + 0.1 || p[1] !== C.at[1], l.id);
  for (const h of L.hatches.filter((q) => q.deck === 'upper')) assert.ok(Math.abs(h.centre[0] - C.at[0]) - h.size[0] / 2 > C.radius - 0.2 || Math.abs(h.centre[0] - C.at[0]) > C.radius, h.id);
  for (const m of L.masts) assert.ok(Math.abs(m.x - C.at[0]) > C.radius, m.id);
});

test('frigate layout: crew stations for every sail, line and gun; the helm; walk colliders for the decks, ladders and ratlines', () => {
  const S = L.crewStations;
  for (const sail of L.sails) assert.ok(S.sails.some((s) => s.sail === sail.id && s.task === 'hoist'), `${sail.id}: hoisted from the deck`);
  for (const sail of L.sails.filter((q) => q.kind === 'square')) {
    const a = S.sails.find((s) => s.sail === sail.id && s.kind === 'aloft');
    assert.ok(a && a.at.length >= 6, `${sail.id}: men out on the yard`);
    const Y = L.yards[sail.yard];
    for (const p of a.at) assert.ok(Math.abs(p[1] - (Y.y - 1.05)) < 1e-6 && Math.abs(p[2]) < Y.length / 2, `${sail.id}: on its footrope`);
  }
  assert.equal(S.guns.length, L.guns.length);
  assert.ok(S.helm.length >= 2 && S.anchors.length >= 4);
  const W = L.walkColliders;
  for (const id of ['gun', 'upper', 'quarterdeck', 'forecastle', 'gangway.port', 'gangway.starboard']) assert.ok(W.some((c) => c.kind === 'deck' && c.id === id), id);
  assert.equal(W.filter((c) => c.kind === 'top').length, 3);
  assert.equal(W.filter((c) => c.kind === 'ladder').length, L.ladders.length + 1);
  const rat = W.filter((c) => c.kind === 'ratlines');
  assert.equal(rat.length, 12);
  for (const r of rat) {
    assert.equal(r.corners.length, 4);
    assert.ok(r.corners[2][1] > r.corners[0][1] + 3, `${r.id}: climbs`);
    const top = W.find((c) => c.id === r.to);
    assert.ok(top || r.level === 'topmast', `${r.id} leads to ${r.to}`);
    if (r.level === 'lower') assert.ok(top.y - r.corners[2][1] < 1.6 && top.y > r.corners[2][1], `${r.id}: up to its top`);
  }
  assert.equal(W.filter((c) => c.kind === 'footrope').length, Object.keys(L.yards).length * 2);
  assert.ok(W.some((c) => c.kind === 'cylinder' && c.id === 'capstan') && W.filter((c) => c.kind === 'box' && c.id.startsWith('gun.')).length === 26);
});

/** The frigate built alone in a world of her own (her frame's origin on the waterline). */
function built() {
  const { world, spawn } = buildScene({ world: { size: [53, 15, 17], h: 0.25, ground: 'none' }, objects: [{ type: 'frigate', params: {}, x: 25, z: 10, y: 5.25 }] });
  const pr = world.props.find((p) => p.type === 'frigate');
  return { world, spawn, pr };
}

test('frigate: her voxels give walkable decks where the walk colliders say, ladders you walk up, headroom', () => {
  const { world: w, spawn, pr } = built();
  const O = pr.p;
  const solid = (x, y, z) => {
    const i = w.voxelAt(O[0] + x, O[1] + y, O[2] + z);
    return i >= 0 && w.mat[i] !== 0 && !MATERIALS[w.mat[i]].liquid;
  };
  const W = L.walkColliders;
  const blocked = (x, y, z) =>
    W.some((c) => (c.kind === 'box' && x > c.min[0] - 0.3 && x < c.max[0] + 0.3 && z > c.min[2] - 0.3 && z < c.max[2] + 0.3 && y >= c.min[1] - 0.01 && y < c.max[1]) || (c.kind === 'cylinder' && Math.hypot(x - c.at[0], z - c.at[2]) < c.r + 0.4 && y >= c.y0 - 0.01 && y < c.y1)) ||
    L.ladders.some((l) => x > Math.min(l.foot[0], l.top[0]) - 0.4 && x < Math.max(l.foot[0], l.top[0]) + 0.4 && Math.abs(z - l.foot[2]) < l.width / 2 + 0.3);
  for (const D of W.filter((c) => c.kind === 'deck')) {
    let n = 0;
    let ok = 0;
    for (let x = -24; x < 24; x += 0.7)
      for (let z = -6; z < 6; z += 0.7) {
        if (!inOutline(D.outline, x, z)) continue;
        if (Math.abs(z) > innerHalf(x, D.y + 0.3) - 0.45) continue;
        if (D.holes.some((h) => x > h.x0 - 0.3 && x < h.x1 + 0.3 && z > h.z0 - 0.3 && z < h.z1 + 0.3)) continue;
        if (blocked(x, D.y, z)) continue;
        if (D.id === 'upper' && L.hatches.some((h) => !h.open && h.deck === 'upper' && Math.abs(x - h.centre[0]) < h.size[0] / 2 + 0.3 && Math.abs(z) < h.size[1] / 2 + 0.3)) continue;
        n++;
        // standing: a floor under the feet, nothing from the ankles to over the head (1.8 m)
        let free = solid(x, D.y - 0.1, z);
        for (let y = D.y + 0.15; y < D.y + Math.min(1.8, D.clear); y += 0.25) if (solid(x, y, z)) free = false;
        if (free) ok++;
      }
    assert.ok(n > 15, `${D.id}: sampled ${n}`);
    assert.ok(ok / n > 0.9, `${D.id}: ${ok}/${n} points one can stand on`);
  }
  // the companion ladders: each step at most a quarter metre up, the stair solid under it
  for (const l of L.ladders) {
    const dx = Math.sign(l.top[0] - l.foot[0]);
    let y = l.foot[1];
    // (column by column of voxels: their centres on multiples of a quarter metre in her frame)
    for (let x = (dx > 0 ? Math.ceil(l.foot[0] / 0.25 - 1e-6) : Math.floor(l.foot[0] / 0.25 + 1e-6)) * 0.25; dx * (l.top[0] - x) > 0; x += dx * 0.25) {
      // (the stair's top in this column: solid up from the deck)
      let top = l.foot[1];
      while (solid(x, top + 0.125, l.foot[2]) && top < l.top[1] + 1) top += 0.25;
      assert.ok(top - y <= 0.45 + 1e-6, `${l.id}: a step of ${(top - y).toFixed(2)} at x ${x.toFixed(2)}`);
      y = Math.max(y, top);
    }
    assert.ok(y >= l.top[1] - 0.3, `${l.id}: reaches its deck (${y})`);
  }
  // where you come aboard: on the gangway, a floor under you
  assert.ok(spawn);
  const sp = [spawn.p[0] - O[0], spawn.p[1] - O[1], spawn.p[2] - O[2]];
  assert.ok(solid(sp[0], sp[1] - 0.15, sp[2]) && !solid(sp[0], sp[1] + 0.3, sp[2]) && !solid(sp[0], sp[1] + 1.5, sp[2]), 'spawn on the gangway');
  // the hold under the gun deck is filled (no sea shows in it): a shell under the deck, inside her planking and
  // on her bottom, hollow within (its solid middle was most of her voxels); the ports open through the side
  assert.ok(solid(0, 1.0, 0) && solid(0, 0.5, 4) && solid(0, -4.6, 0) && !solid(0, -2, 0));
  for (const g of L.guns.slice(0, 4)) assert.ok(!solid(g.port.centre[0], g.port.centre[1], g.port.centre[2]), `${g.id}: its port open`);
  // her voxels all hidden under the drawing
  const d = new FrigateDrawing(pr, w);
  let own = 0;
  let hidden = 0;
  for (let i = 0; i < w.N; i++) if (w.mat[i] && w.owner[i] === pr.owner) (own++, w.flags[i] & F_HIDDEN && hidden++);
  assert.ok(own > 80000 && hidden === own, `${hidden}/${own} hidden`);
  assert.ok(d.hull.parts.list.every((p) => p.cells && p.cells.length > 0), 'every part tied to its voxels');
});

test('frigate: the model builds within its draw-call budget, instanced and merged, finite, with levels of detail', () => {
  const d = new FrigateDrawing({ p: [0, 0, 0], params: {} }, null);
  let bad = 0;
  let tris = 0;
  d.group.traverse((o) => {
    if (!o.isMesh) return;
    for (const v of o.geometry.attributes.position.array) if (!Number.isFinite(v)) {
      bad++;
      break;
    }
    tris += ((o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3) * (o.isInstancedMesh ? o.count : 1);
  });
  assert.equal(bad, 0, 'finite');
  const at = (lv) => {
    d.setLevel(lv);
    return d.drawCalls();
  };
  const dc = [at(0), at(1), at(2)];
  // (a merged mesh a material, an instanced one a repeated shape: ~60 draws for the whole ship close by)
  assert.ok(dc[0] <= 62, `close by: ${dc[0]} draws`);
  assert.ok(dc[1] <= dc[0] && dc[2] < dc[1] && dc[2] <= 45, `levels: ${dc.join(' / ')}`);
  assert.ok(tris < 600000, `${Math.round(tris)} triangles`);
  // the lines drawn by tiers: the fine rigging off at level 1, the running rigging at 2
  d.setLevel(0);
  const all = d.lineMesh.count;
  d.setLevel(1);
  const mid = d.lineMesh.count;
  d.setLevel(2);
  const far = d.lineMesh.count;
  assert.ok(all > mid && mid > far && far > 100, `${all} / ${mid} / ${far} line segments`);
  assert.ok(FRIGATE_LOD.length === 2);
  // the deck planks, pins, beams: instanced (one draw each)
  const inst = d.hull.stats.inst;
  assert.ok(inst.deckPlank > 800 && inst.pin === L.pins.length && inst.deckBeam > 50, JSON.stringify(inst));
  assert.equal(d.gunBarrels.count, L.guns.length);
  assert.equal(d.lids.count, 26);
});

test('frigate: what moves (yards, lines, sails, guns, lids, capstan, rudder, anchors) answers the simulation', () => {
  const d = new FrigateDrawing({ p: [0, 0, 0], params: {} }, null);
  const m = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  // a gun run in: its carriage back by its recoil, inboard
  const G = L.guns.find((g) => g.id === 'gun.port.5');
  d.gunCarriages.getMatrixAt(d.gunIdx[G.id], m);
  const z0 = pos.setFromMatrixPosition(m).z;
  d.setGun(G.id, { run: 0 });
  d.gunCarriages.getMatrixAt(d.gunIdx[G.id], m);
  assert.ok(Math.abs(z0 - pos.setFromMatrixPosition(m).z - G.recoil) < 1e-6, 'run in by its recoil');
  // its lid shut hangs over the port; open, swung up and out
  d.setLid(G.id, 0);
  d.lids.getMatrixAt(d.lidIdx[G.id], m);
  const down = new THREE.Vector3(0, -0.5, 0.05).applyMatrix4(m);
  assert.ok(down.y < G.port.head && down.y > G.port.sill, 'shut over the port');
  d.setLid(G.id, 1);
  d.lids.getMatrixAt(d.lidIdx[G.id], m);
  const up = new THREE.Vector3(0, -0.5, 0.05).applyMatrix4(m);
  assert.ok(up.z > G.port.centre[2] + 0.3, 'open: out from the side');
  // a sail furled: rolled up on its yard; set again: its rest shape
  const g = d.sailGrid('mainTopsail');
  d.setSailSet('mainTopsail', 0);
  const P = d.sailMesh.geometry.attributes.position.array;
  const Y = L.yards.mainTopsailYard;
  for (let k = 0; k < g.nu * g.nv; k++) assert.ok(Math.abs(P[(g.start + k) * 3 + 1] - Y.y) < 1.0, 'on its yard');
  d.setSailSet('mainTopsail', 1);
  for (let k = 0; k < g.rest.length; k++) assert.ok(Math.abs(P[g.start * 3 + k] - g.rest[k]) < 1e-5);
  // a headsail handed, the spanker brailed: their cloth gathered in
  for (const id of ['jib', 'spanker']) {
    const s = d.sailGrid(id);
    d.setSailSet(id, 0);
    let span = 0;
    for (let k = 0; k < s.nu * s.nv; k++) span = Math.max(span, Math.abs(P[(s.start + k) * 3] - P[s.start * 3]));
    const sail = L.sails.find((q) => q.id === id);
    assert.ok(span < Math.sqrt(sail.area), `${id} gathered in (${span.toFixed(2)})`);
  }
  // a line along a new polyline; a yard braced and lowered
  assert.ok(d.setLine('mainStay', [[1.5, 21.5, 0], [9, 14, 0.4], [19, 6.4, 0.6]]));
  d.setYard('mainTopsailYard', { y: Y.lowered, brace: 0.4 });
  d.yards.getMatrixAt(d.yardIdx.mainTopsailYard, m);
  assert.ok(Math.abs(pos.setFromMatrixPosition(m).y - Y.lowered) < 1e-6);
  // the capstan turns, its bars come out; the rudder turns about its post; an anchor lowered
  d.setCapstan(1.2, false);
  assert.ok(Math.abs(d.capstan.rotation.y - 1.2) < 1e-9 && !d.capstanBars.visible);
  d.setRudder(0.4);
  assert.ok(d.rudder.quaternion.angleTo(new THREE.Quaternion()) > 0.39);
  const A = new THREE.Matrix4().makeTranslation(22, -8, -3);
  assert.ok(d.setAnchor('bower.starboard', A));
  d.anchorIron.getMatrixAt(d.anchorIdx['bower.starboard'], m);
  assert.ok(pos.setFromMatrixPosition(m).y === -8);
});

test('frigate: at anchor in the Fantasy world\'s bay, deep enough for her draft, a boat out to her and back', () => {
  const fw = cloneScene(SCENARIOS.fantasy);
  const Z = fw.zones.frigate;
  assert.ok(Z && Z.label && Z.group === 'isle');
  assert.deepEqual(SCENARIO_ALIASES.frigate, { scenario: 'fantasy', zone: 'frigate' });
  // the sea floor under her hull: deeper than her keel by more than a metre everywhere
  for (let x = -22; x <= 22; x += 1) for (const z of [-1, 0, 1].map((k) => k * (halfBreadth(x, 0) + 0.5))) {
    const floor = SEA_Y + dragonIsleHeight(FRIGATE_AT[0] + x, FRIGATE_AT[1] + z);
    assert.ok(floor < SEA_Y - L.dims.draft - 1, `floor at ${x}, ${z}: ${(floor - SEA_Y).toFixed(1)} m`);
  }
  // her place round her (the hull's voxels inside it, the waterline on a voxel's face)
  const o = Z.objects.find((q) => q.type === 'frigate');
  assert.ok(o.x - 24 > 0 && o.x + 24 < FRIGATE.size[0] && o.z - 6 > 0 && o.z + 6.6 < FRIGATE.size[2]);
  assert.ok(Math.abs((SEA_Y - FRIGATE.origin[1]) / FRIGATE.h - Math.round((SEA_Y - FRIGATE.origin[1]) / FRIGATE.h)) < 1e-9);
  assert.ok(FRIGATE.origin[1] + FRIGATE.h < SEA_Y + KEEL_Y - KEEL_DEPTH + 0.01, 'her keel inside the place');
  // a boat from the village's landing stage out to her; E at her entry port takes you back
  assert.ok(fw.zones.village.objects.some((q) => q.type === 'rowBoat' && q.params.goesTo === 'frigate'));
  assert.equal(o.params.boatTo, 'village');
});
