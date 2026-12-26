/**
 * The player's weapons on the HUD (FEAT-225): what you can hold, the keys that put each in your
 * hands, the rounds and the reload of each gun you carry, and the panel's style. Pure logic (no
 * DOM, no three.js; test/playerHud.test.js); the panel is player/weaponHud.js, the walker
 * (player/walk.js) reads the keys from here, the editor's page is editor/weaponPage.js.
 *
 * The numbers, the list and its default keys are src/files/rules/playerHud.json's. A player's own
 * changes are kept per browser (localStorage fireSim.playerHud, as the vehicles' are in
 * fireSim.rideLayouts: player/rideHud.js) and laid over them:
 *   keys   { weaponId: code }   one key per weapon (another weapon that had it gets the old one)
 *   hud    { align, bottom, size, color, background, border }
 *
 *   weaponList(kit, have)     the weapons you can hold now, in order, each with its key as mapped
 *   weaponForKey(list, code)  the weapon a key puts in your hands (null: none)
 *   currentWeapon(list, tool, slot)   the list's entry for the walker's tool (a gun: by its slot)
 *   gunAmmo(gun)              a gun's rounds: in it, the spares, low / empty
 *   reloadState(w, now)       a gun's reload (its phases: ai/weaponState.js) or a crossbow's spanning
 *                             (ai/crossbow.js xbowPhase: its string drawn back and a bolt laid)
 *   weaponHudModel(o)         what the panel shows: the weapon in hand, its ammunition and reload, the list
 *   playerHudConfig(kit)      what the editor page shows
 */
import RULES from '../files/rules/playerHud.json' with { type: 'json' };
import { keyName } from '../ui/settings.js';
import { SIDEARM } from '../ai/loadout.js';
import { GUN, gunKey, roundsOf } from '../ai/weaponState.js';
import { xbowPhase, xbowCycle } from '../ai/crossbow.js';

export const PLAYER_HUD = RULES;
/** Every weapon the list can hold, as the file gives them (id, label, tool, slot, key, needs, again). */
export const WEAPONS = RULES.weapons;
/** Where the panel can sit: left, centre or right of the bottom edge. */
export const HUD_PLACES = RULES.places;

/* ---------------- the kept changes (this browser) ---------------- */
const KEY = 'fireSim.playerHud';
function readAll() {
  try {
    const o = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '{}') ?? {};
    return o && typeof o === 'object' && !Array.isArray(o) ? o : {};
  } catch {
    return {};
  }
}
function writeAll(o) {
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(o));
  } catch {
    /* (no storage: the edits hold for this visit only) */
  }
}
/** What the player changed: { hud, keys } (each may be missing). */
export const loadPlayerHud = () => readAll();

/* ---------------- the keys ---------------- */
const DEFAULT_KEYS = Object.fromEntries(WEAPONS.map((w) => [w.id, w.key]));

/** The key a weapon has now (the player's, else the file's). */
export function keyOf(id) {
  const o = readAll().keys?.[id];
  return (typeof o === 'string' && o) || DEFAULT_KEYS[id] || null;
}

/**
 * The overrides with weapon id on key code: a weapon that had that key gets id's old one; an
 * override equal to its weapon's default dropped. (Unknown id, no code or Escape: as they were.)
 */
export function swapKey(defaults, keys, id, code) {
  const out = { ...keys };
  if (!(id in defaults) || !code || code === 'Escape') return out;
  const cur = (k) => out[k] ?? defaults[k];
  const old = cur(id);
  for (const k of Object.keys(defaults)) if (k !== id && cur(k) === code) out[k] = old;
  out[id] = code;
  for (const k of Object.keys(out)) if (out[k] === defaults[k] || !(k in defaults)) delete out[k];
  return out;
}

/** One weapon's key (another weapon that had it gets this one's old key). */
export function setPlayerKey(id, code) {
  const all = readAll();
  const keys = swapKey(DEFAULT_KEYS, all.keys ?? {}, id, String(code ?? ''));
  if (Object.keys(keys).length) all.keys = keys;
  else delete all.keys;
  writeAll(all);
  return all;
}
/** The keys back to the file's. */
export function resetPlayerKeys() {
  const all = readAll();
  delete all.keys;
  writeAll(all);
  return all;
}

/* ---------------- the weapons you carry ---------------- */
/** The gun kind your primary is in your hands (player/arms.js setKit: a gun of the kit, else the rifle). */
export function primaryKind(kit = {}) {
  const p = kit.primary;
  return p && GUN[gunKey(p)] && gunKey(p) === p && p !== 'flamer' && p !== 'none' ? p : 'rifle';
}
/** The gun kind of your sidearm (ai/loadout.js SIDEARM), null without one. */
export const sidearmKind = (kit = {}) => SIDEARM[kit.sidearm]?.arms ?? null;

function carried(w, kit, have) {
  if (w.needs === 'primary') return kit.primary !== 'none';
  if (w.needs === 'sidearm') return !!sidearmKind(kit);
  if (w.needs) return !!have[w.needs];
  return true;
}
function labelOf(w, kit) {
  if (w.slot === 'primary') return RULES.guns[primaryKind(kit)] ?? w.label;
  if (w.slot === 'sidearm') return RULES.guns[sidearmKind(kit)] ?? w.label;
  return w.label;
}

/**
 * The weapons you can hold now, in the file's order: kit is your loadout (ai/loadout.js; the
 * walker's gear().kit), have what the scene gives besides ({ ext, reel }). Each: { id, label, tool,
 * slot, again, key, keyName, n (its place, 1…) }.
 */
export function weaponList(kit = {}, have = {}) {
  const out = [];
  for (const w of WEAPONS) {
    if (!carried(w, kit, have)) continue;
    const key = keyOf(w.id);
    out.push({ id: w.id, label: labelOf(w, kit), tool: w.tool, slot: w.slot ?? null, again: w.again ?? null, key, keyName: keyName(key), n: out.length + 1 });
  }
  return out;
}

/** The weapon a key puts in your hands (null: no weapon of the list has it). */
export const weaponForKey = (list, code) => list.find((w) => w.key === code) ?? null;

/** The list's entry for what is in your hands: the walker's tool (a gun: the arms' slot; the machete: the spear's key). */
export function currentWeapon(list, tool, slot = 'primary') {
  if (tool === 'rifle') return list.find((w) => w.tool === 'rifle' && w.slot === slot) ?? list.find((w) => w.tool === 'rifle') ?? null;
  if (tool === 'machete') return list.find((w) => w.again === 'machete') ?? null;
  return list.find((w) => w.tool === tool) ?? null;
}

/* ---------------- ammunition and reload ---------------- */
/** A gun's rounds: { mag, size, spares (magazines), rounds (all), low, empty }. */
export function gunAmmo(g) {
  if (!g) return null;
  const rounds = roundsOf(g);
  return { mag: g.mag, size: g.size, spares: g.spares.length, rounds, low: g.mag > 0 && g.mag <= g.size * RULES.lowAmmo, empty: g.mag <= 0, out: rounds <= 0 };
}

/**
 * The reload now: a gun's (w.gun: its phases, ai/weaponState.js) or a crossbow's spanning (w.kind
 * 'crossbow', w.shotAt: its string drawn back to the latch and a bolt laid, ai/crossbow.js).
 * { reloading, k (0..1 done), left (s), stage }.
 */
export function reloadState(w, now) {
  if (w?.kind === 'crossbow') {
    const s = now - (w.shotAt ?? -Infinity);
    const P = xbowPhase(s);
    if (P.stage === 'cocked') return { reloading: false, k: 1, left: 0, stage: 'cocked' };
    const T = xbowCycle();
    return { reloading: true, k: Math.max(0, Math.min(1, s / T)), left: Math.max(0, T - s), stage: P.stage };
  }
  const R = w?.gun?.reload ?? w?.reload;
  if (!R) return { reloading: false, k: 1, left: 0, stage: null };
  const T = R.plan?.total ?? 0;
  const s = now - R.start;
  return { reloading: true, k: T > 0 ? Math.max(0, Math.min(1, s / T)) : 1, left: Math.max(0, T - s), stage: 'reload' };
}

/**
 * What the panel shows. o: { list, tool, slot, arms (player/arms.js: its guns per slot), now,
 * grenade (the kind in hand), note (a word of its state the walker adds: the bow's draw) }.
 * Returns { current: { id, label, keyName, ammo, reload, state ('ok' | 'low' | 'empty' | 'reload'),
 * text }, items: [{ id, label, keyName, on, ammo }] }.
 */
export function weaponHudModel(o = {}) {
  const list = o.list ?? [];
  const cur = currentWeapon(list, o.tool, o.arms?.slot ?? o.slot);
  const gunOf = (w) => (w?.slot && o.arms?.guns ? o.arms.guns[w.slot] : null);
  const ammoText = (w) => {
    const A = gunAmmo(gunOf(w));
    return A ? `${A.mag}/${A.size} · ${A.spares} mags` : '';
  };
  let current = null;
  if (cur) {
    const g = gunOf(cur);
    const A = gunAmmo(g);
    const R = g ? reloadState({ gun: g }, o.now ?? 0) : { reloading: false, k: 1 };
    const state = R.reloading ? 'reload' : A?.empty ? 'empty' : A?.low ? 'low' : 'ok';
    const label = cur.tool === 'grenade' && o.grenade ? `${cur.label} (${RULES.grenadeNames[o.grenade] ?? o.grenade})` : o.tool === 'machete' ? 'Machete' : cur.label;
    let text = A ? `${A.mag}/${A.size} · ${A.spares} mags` : '';
    if (R.reloading) text += ` · reloading ${Math.round(R.k * 100)}%`;
    else if (A?.out) text += ' · out';
    else if (A?.empty) text += ' · empty – reload';
    if (o.note) text += (text ? ' · ' : '') + o.note;
    current = { id: cur.id, label, keyName: cur.keyName, ammo: A, reload: R, state, text };
  }
  const items = list.map((w) => ({ id: w.id, label: w.label, keyName: w.keyName, on: w.id === cur?.id, ammo: ammoText(w) }));
  return { current, items };
}

/* ---------------- the panel's style ---------------- */
const clampN = (v, [a, b], d) => (Number.isFinite(+v) && v !== null && v !== '' ? Math.max(a, Math.min(b, Math.round(+v))) : d);
/** The file's style (what the panel starts with). */
export const hudDefaults = () => ({ ...RULES.hud });
/** The panel's style now: the file's, with the player's changes over it. */
export function hudLayout() {
  const D = RULES.hud;
  const o = readAll().hud ?? {};
  const txt = (v, d) => (typeof v === 'string' && v.trim() ? v.trim() : d);
  return {
    align: HUD_PLACES.includes(o.align) ? o.align : D.align,
    bottom: clampN(o.bottom, RULES.limits.bottom, D.bottom),
    size: clampN(o.size, RULES.limits.size, D.size),
    padding: D.padding,
    color: txt(o.color, D.color), background: txt(o.background, D.background), border: txt(o.border, D.border),
  };
}
/** The panel's inline style (the walker's panel and the editor's preview). */
export function hudCss({ fixed = true } = {}) {
  const L = hudLayout();
  return {
    position: fixed ? 'fixed' : 'absolute', bottom: `${L.bottom}px`,
    ...(L.align === 'left' ? { left: '12px', right: '', transform: '' } : L.align === 'right' ? { right: '12px', left: '', transform: '' } : { left: '50%', right: '', transform: 'translateX(-50%)' }),
    padding: L.padding, font: `${L.size}px/1.4 ui-monospace, monospace`,
    color: L.color, background: L.background, border: `1px solid ${L.border}`, borderRadius: '6px', zIndex: 30,
  };
}
/** One style field (align, bottom, size, color, background, border); null: back to the file's. */
export function setPlayerHud(patch = {}) {
  const all = readAll();
  const h = { ...(all.hud ?? {}) };
  const D = RULES.hud;
  for (const [k, v] of Object.entries(patch)) {
    if (v == null) delete h[k];
    else if (k === 'align') HUD_PLACES.includes(v) && (h.align = v);
    else if (k === 'bottom' || k === 'size') h[k] = clampN(v, RULES.limits[k], D[k]);
    else if (k === 'color' || k === 'background' || k === 'border') {
      const s = String(v).trim();
      if (s) h[k] = s;
      else delete h[k];
    }
  }
  for (const k of Object.keys(h)) if (h[k] === D[k]) delete h[k];
  if (Object.keys(h).length) all.hud = h;
  else delete all.hud;
  writeAll(all);
  return all;
}
/** The panel's style back to the file's. */
export function resetPlayerHud() {
  const all = readAll();
  delete all.hud;
  writeAll(all);
  return all;
}

/* ---------------- the editor's page ---------------- */
/**
 * Everything the editor page shows: the style (now, the file's, changed?), every weapon of the
 * file with its key (now, the default, changed?) and whether the kit given carries it, and a
 * preview of the panel (the first gun of the kit in hand, its magazine part-used: the file's preview).
 */
export function playerHudConfig(kit = {}, have = { ext: true, reel: true }) {
  const o = readAll();
  const list = weaponList(kit, have);
  const weapons = WEAPONS.map((w) => {
    const key = keyOf(w.id);
    return { id: w.id, label: labelOf(w, kit), key, keyName: keyName(key), defaultKey: w.key, defaultName: keyName(w.key), changed: key !== w.key, carried: list.some((x) => x.id === w.id) };
  });
  const gunW = list.find((w) => w.slot);
  const sample = gunW ? { slot: gunW.slot, guns: { [gunW.slot]: sampleGun(gunW.slot === 'sidearm' ? sidearmKind(kit) : primaryKind(kit)) } } : null;
  const preview = weaponHudModel({ list, tool: gunW ? 'rifle' : list[0]?.tool, arms: sample, now: 0 });
  return { hud: hudLayout(), hudDefaults: hudDefaults(), hudChanged: Object.keys(o.hud ?? {}).length > 0, keysChanged: Object.keys(o.keys ?? {}).length > 0, weapons, preview };
}
/** A gun as the preview shows it (the file's preview: a share of a magazine in it, its spares). */
function sampleGun(kind) {
  const G = GUN[gunKey(kind)];
  const P = RULES.preview;
  return { kind, size: G.size, mag: Math.round(G.size * P.magShare), spares: Array.from({ length: P.spares }, () => G.size), reload: null };
}
