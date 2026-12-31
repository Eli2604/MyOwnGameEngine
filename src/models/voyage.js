import { fileModel } from './fileModel.js';
// (the wood pile's model file, public/library/models/woodPile.json: WP-MODELFILES5; made when first asked for, after the model
// files are read)
let WOOD_PILE = null;
const woodPile = { build: (p, ctx) => (WOOD_PILE ??= fileModel('woodPile')).build(p, ctx) };
import { placed } from '../files/furniturePieces.js';
import { parseStops } from '../world/transport/sea/route.js';
import { hexToRgb } from './util.js';

/**
 * Voyages (PLAN3 BK; src/world/transport/sea/voyages.js): a boat and its crew going from harbour to harbour, and what
 * they find ashore.
 *
 *  - voyage: the boat (a rowing boat, a motor launch, a sailing dinghy, a canoe: models/rowBoat.js)
 *    and its crew, its round of stops (`stops`, in its own frame: "name x,z[,heading°] kind stay
 *    ashore; …", kind stage / pier / beach / anchor, stay "300s", ashore camp / tavern / auto). Put
 *    it with its origin at the water's level; the boat starts at the first stop (or `start`). The
 *    way between the stops is planned by sea round the land (src/world/transport/sea/route.js); the crew goes
 *    ashore at each (src/world/transport/sea/ashore.js).
 *  - campSite: a camp's place: a pit (a woodpile in a ring of stones, not lit: the crew lights it),
 *    where the tent goes, three bedrolls round it, where wood lies about to be gathered.
 *  - tavern: an open timber tavern: plank floor, walls with windows, a shingled roof, a door in its
 *    front (+z); a bar counter along the back with barrels and mugs, its keeper's place behind it;
 *    tables with chairs (world.seats: someone sits on them, sim/acts.js), plates, bowls and mugs
 *    on them (bodies: files/furniturePieces.js); a few locals.
 */

export const voyage = {
  label: 'Voyage (a boat and crew from harbour to harbour)',
  params: {
    name: { value: 'Coaster', label: 'Name' },
    stops: { value: 'Quay 0,0,0 stage 90s auto; Cove 30,0,180 beach 120s camp', label: 'Stops: name x,z[,heading°] kind (stage/pier/beach/anchor) stay ashore (camp/tavern/auto); …' },
    kind: { value: 'row', options: ['row', 'motor', 'sail', 'canoe'], label: 'Boat (rowing boat, motor launch, sailing dinghy, canoe)' },
    hullColor: { value: '#2f5a6b', color: true, label: 'Hull colour' },
    crew: { value: 3, min: 1, max: 4, step: 1, label: 'Crew' },
    start: { value: 0, min: 0, max: 9, step: 1, label: 'Starts at stop' },
    wait: { value: 10, min: 0, max: 600, step: 1, label: 'Lies there before leaving (s)' },
    route: { value: '', label: 'Sea route (the name of one drawn with Terrain › ⛴ Sea route: its line the way between the stops; empty: the way planned)' },
  },
  build(p) {
    const stops = parseStops(p.stops);
    const names = ['Skipper', 'Hand', 'Cook', 'Boy'];
    return {
      prims: [],
      voyages: [{
        name: p.name,
        stops,
        boat: { kind: p.kind, hullColor: p.hullColor, label: p.name },
        crew: Array.from({ length: p.crew }, (_, k) => ({ name: `${p.name} ${names[k]}`, role: ['skipper', 'hand', 'cook', 'hand'][k] })),
        start: p.start,
        wait: p.wait,
        ...(p.route ? { seaRoute: String(p.route) } : {}),
      }],
    };
  },
};

export const campSite = {
  label: 'Camp site (a fire pit to light, a tent, bedrolls)',
  params: {
    id: { value: '', label: 'Its name (a voyage stop names it: camp=…)' },
    beds: { value: 3, min: 1, max: 6, step: 1, label: 'Bedrolls' },
    moisture: { value: 0.12, min: 0.05, max: 0.6, step: 0.01, label: 'Wood moisture (kg/kg)' },
  },
  build(p, ctx) {
    // the pit: a teepee of logs on kindling in a ring of stones (not lit: the crew lights it)
    const pit = woodPile.build({ fuel: 'timber', arrangement: 'teepee', logs: 6, logLength: 0.85, logRadius: 0.06, moisture: p.moisture, kindling: true, stones: true }, ctx);
    const beds = Array.from({ length: p.beds }, (_, k) => {
      const a = Math.PI * 0.15 + (k / p.beds) * Math.PI * 1.4;
      // (each bedroll radial, its head end away from the fire)
      return [Math.cos(a) * 2.7, 0, Math.sin(a) * 2.7, Math.cos(a), Math.sin(a)];
    });
    const wood = [[5.5, 0, -2.5], [-4.5, 0, -4], [-6, 0, 2.5], [3.5, 0, 5]];
    return {
      prims: pit.prims,
      heaters: pit.heaters,
      voyageSpots: [{ kind: 'camp', id: p.id || null, p: [0, 0, 0], fire: [0, 0, 0], beds, wood, tent: [0, 0, -4.2, 0, 1] }],
    };
  },
};

export const tavern = {
  label: 'Tavern (bar counter, tables and chairs, its keeper)',
  params: {
    name: { value: 'The Anchor', label: 'Name' },
    width: { value: 7, min: 5, max: 12, step: 0.5, label: 'Width (m)' },
    depth: { value: 5.5, min: 4, max: 9, step: 0.5, label: 'Depth (m)' },
    tables: { value: 3, min: 1, max: 5, step: 1, label: 'Tables' },
    locals: { value: 2, min: 0, max: 4, step: 1, label: 'Locals at its tables' },
    wallColor: { value: '#8a6a48', color: true, label: 'Timber colour' },
  },
  build(p, { h }) {
    const W = p.width / 2, D = p.depth / 2, H = 2.6, f0 = 0.14;
    const B = (x0, y0, z0, x1, y1, z1, o) => ({ shape: 'box', min: [x0, y0, z0], max: [x1, y1, z1], ...o });
    const carve = (x0, y0, z0, x1, y1, z1) => B(x0, y0, z0, x1, y1, z1, { mode: 'carve' });
    const timber = { material: 'wood', color: hexToRgb(p.wallColor), variation: 0.05 };
    const dark = { material: 'wood', color: [0.32, 0.22, 0.14], variation: 0.04 };
    const t = Math.max(h, 0.15);
    const prims = [
      // the floor (planks on a stone footing)
      B(-W - 0.1, -0.3, -D - 0.1, W + 0.1, f0 - 0.04, D + 0.1, { material: 'stone', color: [0.55, 0.53, 0.48], variation: 0.08 }),
      B(-W, f0 - 0.04, -D, W, f0, D, { material: 'wood', color: [0.48, 0.36, 0.24], density: Math.min(1, 0.04 / h) }),
      // the walls: back, sides, front (its door and windows cut)
      B(-W, f0, -D, W, H, -D + t, timber),
      B(-W, f0, -D, -W + t, H, D, timber),
      B(W - t, f0, -D, W, H, D, timber),
      B(-W, f0, D - t, W, H, D, timber),
      carve(-0.7, f0, D - t - 0.01, 0.7, f0 + 2.1, D + 0.01),
      carve(-W + 0.8, 1.0, D - t - 0.01, -1.3, 1.9, D + 0.01),
      carve(1.3, 1.0, D - t - 0.01, W - 0.8, 1.9, D + 0.01),
      carve(-W - 0.01, 1.0, -0.8, -W + t + 0.01, 1.9, 0.8),
      carve(W - t - 0.01, 1.0, -0.8, W + 0.01, 1.9, 0.8),
      // corner posts, the beam over the door
      ...[[-W, -D], [W, -D], [-W, D], [W, D]].map(([x, z]) => B(x - 0.12, f0, z - 0.12, x + 0.12, H + 0.1, z + 0.12, dark)),
      B(-0.9, f0 + 2.1, D - t - 0.04, 0.9, f0 + 2.3, D + 0.04, dark),
      // steps up to the door (on falling ground its floor stands over it), each under a stride
      ...[0, 1, 2, 3].map((k) => B(-0.85, -1.4, D + 0.1 + 0.32 * k, 0.85, f0 - 0.04 - 0.24 * (k + 1), D + 0.1 + 0.32 * (k + 1), { material: 'stone', color: [0.55, 0.53, 0.48], variation: 0.08 })),
    ];
    // the roof: two pitches of shingles over the ridge along x
    const ridge = H + 1.4;
    const slope = (z) => ridge - (1.4 * Math.abs(z)) / (D + 0.5);
    prims.push({ shape: 'custom', bounds: [[-W - 0.4, H - 0.2, -D - 0.6], [W + 0.4, ridge + 0.3, D + 0.6]], test: (x, y, z) => Math.abs(x) <= W + 0.4 && Math.abs(z) <= D + 0.5 && y >= slope(z) - 0.12 && y <= slope(z) + 0.06, material: 'shingles', color: [0.36, 0.26, 0.2], variation: 0.08 });
    // the gables
    prims.push({ shape: 'custom', bounds: [[-W, H, -D], [W, ridge, D]], test: (x, y, z) => Math.abs(x) >= W - t && y >= H && y <= slope(z) - 0.1, ...timber });
    // the bar counter along the back, its top; barrels behind it
    const bz0 = -D + 1.1, bz1 = bz0 + 0.45;
    const bx0 = -W + 0.8, bx1 = Math.min(W - 1.8, 1.2);
    prims.push(B(bx0, f0, bz0, bx1, f0 + 1.0, bz1, dark), B(bx0 - 0.04, f0 + 1.0, bz0 - 0.04, bx1 + 0.04, f0 + 1.07, bz1 + 0.06, { material: 'wood', color: [0.45, 0.3, 0.18] }));
    for (const x of [W - 1.2, W - 0.55]) prims.push({ shape: 'cylinder', a: [x, f0, -D + 0.55], b: [x, f0 + 0.9, -D + 0.55], r: 0.3, material: 'wood', color: [0.5, 0.34, 0.2], variation: 0.05 });
    // shelves on the back wall behind the bar
    prims.push(B(bx0, f0 + 1.45, -D + t, bx1, f0 + 1.5, -D + t + 0.25, dark));
    // the tables, their chairs, what is on them (bodies)
    const furniture = [];
    const put = (kind, x, y, z, yaw = 0, o = {}) => furniture.push(...placed(kind, [x, y, z], yaw, o));
    const n = p.tables;
    const span = 2 * W - 1.6;
    for (let k = 0; k < n; k++) {
      const x = -W + 0.8 + span * ((k + 0.5) / n);
      const z = n > 2 && k % 2 ? D - 1.55 : D - 2.35 + (n > 2 ? 0 : 0.6);
      put('diningTable', x, f0, z, 0, { width: 1.1, depth: 0.75, color: [0.42, 0.3, 0.18] });
      for (const s of [-1, 1]) {
        put('chair', x + s * 0.28 - 0.0, f0, z - 0.68, 0, { kind: 'wooden' });
        put('chair', x + s * 0.28, f0, z + 0.68, Math.PI, { kind: 'wooden' });
      }
      const top = f0 + 0.76;
      put('plate', x - 0.28, top, z - 0.2);
      put('plate', x + 0.28, top, z + 0.2);
      put('mug', x - 0.1, top, z + 0.12, 0, { color: [0.62, 0.48, 0.3] });
      put('mug', x + 0.12, top, z - 0.1, 0, { color: [0.55, 0.42, 0.28] });
      if (k % 2 === 0) put('bowl', x, top, z, 0, { color: [0.75, 0.68, 0.52] });
    }
    // mugs on the counter, a pot
    for (const x of [bx0 + 0.4, bx0 + 0.8, bx1 - 0.5]) put('mug', x, f0 + 1.07, bz0 + 0.2, 0, { color: [0.6, 0.46, 0.3] });
    put('pot', bx1 - 0.15, f0 + 1.07, bz0 + 0.22, 0, { radius: 0.12 });
    // where one stands at the bar (facing it), the keeper behind it, the door
    const bar = [0.2, 0.45, 0.75].map((u) => [bx0 + (bx1 - bx0) * u, f0, bz1 + 0.42, 0, -1]);
    return {
      prims,
      furniture,
      voyageSpots: [{
        kind: 'tavern', id: p.name, name: p.name, p: [0, f0, 0], r: Math.max(W, D) + 0.5,
        door: [0, f0, D - 0.6], bar, keeper: [(bx0 + bx1) / 2, f0, bz0 - 0.4, 0, 1], locals: p.locals,
      }],
    };
  },
};
