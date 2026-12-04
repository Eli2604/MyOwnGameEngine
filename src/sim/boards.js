/**
 * Boards that creak: wooden floors, stairs, ship decks, boardwalks, quays and planks give under a
 * step and creak or squeak (pure logic, no Web Audio: tested in Node; audio/footsteps.js
 * creakVoice makes the layers, audio/sound.js SoundScape.creak plays them).
 *
 *  - Which ground is a board: the wood materials a floor is laid of (sim/materials.js 'wood',
 *    'oak', 'pine', 'willow' and names with plank, board, deck of wood, parquet, timber); not
 *    bark, dead branches, steel decks, stone or earth (isBoard).
 *  - Each board has its own character, from where it lies (boardAt: a plank is BOARD_LEN long
 *    along the floor's run, w.boardAxis 'x' or 'z', and BOARD_W wide): its age (worn, dried out),
 *    how loose it is (most are nailed tight, LOOSE_SHARE of them loose), its pitch and whether a
 *    nail squeaks in it. The same board creaks the same way each time (the voice is its own, not
 *    random); only whether a light, careful step sets it off is a roll. A scene can set a board
 *    (setBoard: a known loose board by the door). What the world holds at the voxel changes it:
 *    wet boards swell tight (quieter, lower), frozen ones are stiff (sharper, a tick of a crack).
 *  - The step (creakOf): its kind (crawl, sneak, walk, run, sprint, land: a drop onto it, shift:
 *    weight moved standing still), the weight on it (a man 85 kg, his load, an animal, a ladder's
 *    foot with a man on it). Sneaking makes it quieter and rarer, never silent; a loose board
 *    creaks every time at a walk and nearly every time sneaking.
 *  - Learning: a man who felt a board give under him (m.knownBoards) treads on its nailed edge
 *    the next time he sneaks over it: far quieter and rarer (careful).
 *  - Heard (stepOnBoard): a noise of kind 'creak' in world.noises (ai/perception.js emitSound:
 *    its level in dB at 1 m and its place) for the guards and the squads to hear and look into,
 *    and an event { type: 'creak', pos, voice } for the sound mix. Cost: a hash and a lookup per
 *    step on wood, nothing on other ground.
 */
import { emitSound } from '../ai/perception.js';
import { MATERIALS } from './materials.js';
import { simRandom } from './rng.js';

/** A plank's length along the floor's run and its width (m). */
export const BOARD_LEN = 1.6, BOARD_W = 0.2;
/** The share of boards that are loose (a nail worked out, a warped plank). */
export const LOOSE_SHARE = 0.12;
/** A man's weight (kg) the loudness is reckoned for. */
export const REF_KG = 85;

/** Is a ground material a board (a floor, a deck, planks) that creaks? */
export function isBoard(surface) {
  const s = String(surface ?? '');
  if (!s || /deadWood|steel|metal|iron|bark|twig|leaves|needles|charcoal/i.test(s)) return false;
  return /wood|oak|pine|willow|plank|board|parquet|timber|^deck$/i.test(s);
}

// a small integer hash to 0..1 (the board's character from its place: the same board, the same numbers)
function hash(a, b, c, s) {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 2147483647) + Math.imul(s | 0, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** The board's cell under p: [along, level, across] (planks run along w.boardAxis, default 'x'). */
export function boardCell(w, p) {
  const h = w?.h ?? 0.25;
  const alongZ = w?.boardAxis === 'z';
  const a = alongZ ? p[2] : p[0], c = alongZ ? p[0] : p[2];
  // (the level: the floor the foot stands on, the voxel just under it)
  return [Math.floor(a / BOARD_LEN), Math.floor((p[1] - 0.05) / h), Math.floor(c / BOARD_W)];
}
export const boardKey = (cell) => `${cell[0]}|${cell[1]}|${cell[2]}`;

/** A scene's own board (a known loose one): props { loose, age, pitch, squeak } on the board under p. */
export function setBoard(w, p, props) {
  (w.boards ??= new Map()).set(boardKey(boardCell(w, p)), props);
}

/**
 * The board under p: { key, age, loose, pitch (Hz: its stick-slip), band (Hz: its body's ring),
 * squeak (0..1: a nail in it), wet (0..1), cold (bool) }. o: { voxel (index of the wood under
 * the foot, for its moisture and temperature), wet, temp }.
 */
export function boardAt(w, p, o = {}) {
  const cell = boardCell(w, p);
  const key = boardKey(cell);
  const r = (s) => hash(cell[0], cell[1], cell[2], s);
  const age = r(1);
  const loose = r(2) < LOOSE_SHARE ? 0.6 + 0.4 * r(3) : 0.3 * r(3) * age;
  const B = { key, age, loose, pitch: 0, band: 0, squeak: r(5) < 0.35 + 0.4 * age ? 0.4 + 0.6 * r(6) : 0, wet: 0, cold: false, seed: r(7) };
  const own = w?.boards?.get?.(key);
  if (own) Object.assign(B, own);
  // the board's voice: an old, loose board a lower, slower groan; a new one a tighter squeak
  B.pitch ||= 150 + 260 * r(4) * (1 - 0.4 * B.loose);
  B.band ||= 700 + 900 * r(8);
  // what the world holds there: water (swollen tight), frost (stiff)
  const i = o.voxel ?? -1;
  const mat = i >= 0 ? MATERIALS[w.mat?.[i]] : null;
  const moist = o.wet ?? (i >= 0 && w.moist && mat ? Math.min(1, w.moist[i] / Math.max(0.05, mat.maxMoisture ?? 0.8)) : 0);
  B.wet = Math.max(0, Math.min(1, moist > 0.3 ? (moist - 0.3) / 0.5 : 0));
  const temp = o.temp ?? (i >= 0 && w.temp ? w.temp[i] : 15);
  B.cold = temp < 0;
  return B;
}

/** How hard each kind of step works the board: [its share of the give, dB added, the chance's ×]. */
export const STEP_K = {
  crawl: [0.35, -10, 0.35],
  sneak: [0.5, -7, 0.55],
  walk: [1, 0, 1],
  run: [1.3, 3, 1],
  sprint: [1.5, 4, 1],
  land: [2, 8, 1],
  shift: [0.5, -5, 0.6],
};

/**
 * One step's creak on board B: { chance (0..1), dB (at 1 m), voice } (voice: what the mix plays:
 * audio/footsteps.js creakVoice). o: { pace (STEP_K's), weight (kg on it), speed (m/s: a landing's),
 * careful (he knows the board: he treads its nailed edge) }.
 */
export function creakOf(B, o = {}) {
  const pace = STEP_K[o.pace] ? o.pace : 'walk';
  const [pk, padd, pch] = STEP_K[pace];
  const weight = Math.max(5, o.weight ?? REF_KG);
  const wk = Math.min(3, (weight / REF_KG) ** 0.7) * (pace === 'land' ? Math.min(2, Math.max(1, (o.speed ?? 3) / 3)) : 1);
  // how much it moves: loose boards most, old ones more than new; wet ones swell tight, frost stiffens
  const give = Math.min(1, (0.75 * B.loose + 0.25 * B.age) * (1 - 0.55 * B.wet) * (B.cold ? 1.15 : 1));
  const careful = !!o.careful && (pace === 'sneak' || pace === 'crawl' || pace === 'shift');
  let chance = B.loose > 0.55 ? (pace === 'walk' || pace === 'run' || pace === 'sprint' || pace === 'land' ? 1 : 0.6 + 0.35 * B.loose * pch / 0.55) : Math.min(1, (0.05 + 0.6 * give * wk) * pch + (pace === 'land' ? 0.3 : 0));
  if (careful) chance *= 0.3;
  chance = Math.max(0.03, Math.min(1, chance)); // (never silent: even the tightest board, the lightest foot, now and then)
  let dB = 34 + 24 * give + 10 * Math.log10(wk) + padd + (B.cold ? 2 : 0) - (careful ? 8 : 0);
  dB = Math.max(27, dB);
  // the voice: the board's own pitch and ring, lower under more weight, longer the slower the step
  const durK = { crawl: 1.4, sneak: 1.5, walk: 1, run: 0.55, sprint: 0.45, land: 0.6, shift: 1.8 }[pace];
  const voice = {
    pitch: B.pitch / Math.sqrt(Math.min(2.5, wk)),
    band: B.band * (B.cold ? 1.25 : 1) * (1 - 0.2 * B.wet),
    dur: (0.14 + 0.32 * B.loose + 0.08 * B.age) * durK * (1 - 0.3 * B.wet),
    glide: 1.15 + 0.35 * B.seed,
    squeak: B.squeak * (1 - B.wet),
    knock: B.loose > 0.55 ? Math.min(1, 0.4 + 0.3 * pk) : 0, // (a loose plank knocks on its joist)
    crack: B.cold ? 0.5 + 0.5 * B.age : 0,
    dB,
  };
  return { chance, dB, voice, pace, give };
}

/**
 * A step (or a landing, a shift of weight) on the ground at p of material `surface`: on a board,
 * maybe a creak, heard by the agents and drawn in the mix. null on other ground or when the board
 * keeps quiet this time; else { key, dB, chance, voice, noise }. o: { pace, weight, speed, source
 * (who: his own side's creaks are no tell), knows (his m.knownBoards), rand, voxel, wet, temp }.
 * A man learns a board that gave under him (o.knows gets its key).
 */
export function stepOnBoard(w, p, surface, o = {}) {
  if (!w || !p || !isBoard(surface)) return null;
  const B = boardAt(w, p, o.voxel === undefined && o.wet === undefined ? { ...o, voxel: boardVoxel(w, p) } : o);
  const careful = !!o.knows?.has?.(B.key);
  const c = creakOf(B, { ...o, careful });
  if ((o.rand ?? simRandom)() >= c.chance) return null;
  if (B.loose > 0.55 && o.knows) o.knows.add(B.key);
  const pos = [p[0], p[1], p[2]];
  const noise = emitSound(w, { pos, loudness_dB: c.dB, kind: 'creak', source: o.source ?? null });
  w.events?.push({ type: 'creak', pos, voice: c.voice, dB: c.dB, time: w.time ?? 0 });
  return { key: B.key, dB: c.dB, chance: c.chance, voice: c.voice, noise, loose: B.loose };
}

/** The ground voxel under p (the wood a foot stands on), or -1. */
export function boardVoxel(w, p) {
  if (!w?.idx || !w.mat) return -1;
  const h = w.h, x = Math.floor(p[0] / h), z = Math.floor(p[2] / h);
  if (x < 0 || z < 0 || x >= w.nx || z >= w.nz) return -1;
  for (let y = Math.min(w.ny - 1, Math.floor(p[1] / h)), y0 = Math.max(0, y - 3); y >= y0; y--) {
    const i = w.idx(x, y, z);
    if (w.mat[i]) return i;
  }
  return -1;
}
