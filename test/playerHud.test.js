// The player's weapons on the HUD (FEAT-225): the list from the kit, switching by key, each gun's
// rounds and reload kept across switches, the HUD layout from its file, the editor page's model.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  PLAYER_HUD, WEAPONS, weaponList, weaponForKey, currentWeapon, keyOf, swapKey, setPlayerKey, resetPlayerKeys,
  hudLayout, hudCss, setPlayerHud, resetPlayerHud, loadPlayerHud, gunAmmo, reloadState, weaponHudModel, playerHudConfig, primaryKind, sidearmKind,
} from '../src/player/playerHud.js';
import { weaponHudHtml } from '../src/player/weaponHud.js';
import { PlayerArms } from '../src/player/arms.js';
import { PLAYER_KIT } from '../src/ai/swim.js';
import { xbowCycle } from '../src/ai/crossbow.js';
import { ACTIONS } from '../src/ui/settings.js';

// a localStorage of our own (the kept keys and style)
const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
beforeEach(() => mem.clear());

const FILE = JSON.parse(readFileSync(new URL('../src/files/rules/playerHud.json', import.meta.url), 'utf8'));
const kit = (o = {}) => ({ ...PLAYER_KIT, ...o });

test('the HUD layout is read from its file', () => {
  assert.deepEqual(PLAYER_HUD, FILE);
  const L = hudLayout();
  for (const k of ['align', 'bottom', 'size', 'color', 'background', 'border', 'padding']) assert.equal(L[k], FILE.hud[k], k);
  assert.deepEqual(WEAPONS.map((w) => w.key), FILE.weapons.map((w) => w.key));
  const css = hudCss({ fixed: false });
  assert.equal(css.position, 'absolute');
  assert.equal(css.bottom, `${FILE.hud.bottom}px`);
  assert.equal(css.font.startsWith(`${FILE.hud.size}px`), true);
  // the player's changes over it, clamped to the file's limits, kept under fireSim.playerHud
  setPlayerHud({ align: 'left', size: 999, bottom: -5, color: ' #fff ' });
  const L2 = hudLayout();
  assert.equal(L2.align, 'left');
  assert.equal(L2.size, FILE.limits.size[1]);
  assert.equal(L2.bottom, FILE.limits.bottom[0]);
  assert.equal(L2.color, '#fff');
  assert.ok(mem.has('fireSim.playerHud'));
  setPlayerHud({ align: 'nowhere' });
  assert.equal(hudLayout().align, 'left');
  resetPlayerHud();
  assert.deepEqual(hudLayout(), { ...FILE.hud });
});

test('the weapon list comes from the player\'s kit', () => {
  const plain = weaponList(kit(), {});
  const ids = plain.map((w) => w.id);
  assert.ok(ids.includes('primary') && !ids.includes('sidearm'), 'no sidearm in the firefighter\'s kit');
  assert.ok(!ids.includes('ext') && !ids.includes('reel'), 'no extinguisher or reel unless the scene gives one');
  assert.deepEqual(plain.map((w) => w.n), plain.map((_, i) => i + 1));
  const armed = weaponList(kit({ primary: 'mg', sidearm: 'pistol', sideMags: 2 }), { ext: true, reel: true });
  const P = armed.find((w) => w.id === 'primary');
  const S = armed.find((w) => w.id === 'sidearm');
  assert.equal(P.label, FILE.guns.mg);
  assert.equal(S.label, FILE.guns.pistol);
  assert.equal(S.slot, 'sidearm');
  assert.ok(armed.some((w) => w.id === 'ext') && armed.some((w) => w.id === 'reel'));
  assert.equal(weaponList(kit({ sidearm: 'carbine' })).find((w) => w.id === 'sidearm').label, FILE.guns.secondary);
  assert.ok(!weaponList(kit({ primary: 'none' })).some((w) => w.id === 'primary'), 'ditched: no primary');
  // (a kit primary that is no gun: the rifle in your hands, as player/arms.js setKit does)
  assert.equal(primaryKind({ primary: 'longsword' }), 'rifle');
  assert.equal(sidearmKind({ sidearm: 'none' }), null);
});

test('switching by key, and keys mapped per weapon (a swap)', () => {
  const list = weaponList(kit({ sidearm: 'pistol' }));
  assert.equal(weaponForKey(list, 'Digit7').id, 'primary');
  assert.equal(weaponForKey(list, 'Minus').id, 'sidearm');
  assert.equal(weaponForKey(list, 'KeyQ'), null);
  assert.equal(weaponForKey(list, 'Digit4'), null, 'the extinguisher is not carried');
  // the sidearm onto 7: the primary gets the sidearm's old key
  setPlayerKey('sidearm', 'Digit7');
  assert.equal(keyOf('sidearm'), 'Digit7');
  assert.equal(keyOf('primary'), 'Minus');
  const l2 = weaponList(kit({ sidearm: 'pistol' }));
  assert.equal(weaponForKey(l2, 'Digit7').id, 'sidearm');
  assert.equal(weaponForKey(l2, 'Minus').id, 'primary');
  // back to its default: no override left
  setPlayerKey('sidearm', 'Minus');
  assert.equal(loadPlayerHud().keys, undefined);
  setPlayerKey('hose', 'KeyY');
  resetPlayerKeys();
  assert.equal(keyOf('hose'), 'Digit1');
  // the swap itself
  const D = { a: 'Digit1', b: 'Digit2', c: 'Digit3' };
  assert.deepEqual(swapKey(D, {}, 'a', 'Digit2'), { a: 'Digit2', b: 'Digit1' });
  assert.deepEqual(swapKey(D, { a: 'Digit2', b: 'Digit1' }, 'a', 'Digit1'), {});
  assert.deepEqual(swapKey(D, {}, 'zz', 'Digit2'), {});
  assert.deepEqual(swapKey(D, { a: 'KeyY' }, 'a', 'Escape'), { a: 'KeyY' });
  // the walker's tool → the list's entry
  assert.equal(currentWeapon(list, 'rifle', 'sidearm').id, 'sidearm');
  assert.equal(currentWeapon(list, 'machete').id, 'spear');
  assert.equal(currentWeapon(list, 'hose').id, 'hose');
  // the sidearm's key is in the game's Controls (ui/settings.js), so the help's table shows it
  assert.ok(ACTIONS.some((a) => a.id === 'toolSidearm' && a.keys[0] === FILE.weapons.find((w) => w.id === 'sidearm').key));
});

test('ammo and reload per weapon are kept across switches', () => {
  const A = new PlayerArms(kit({ primary: 'rifle', mags: 3, sidearm: 'pistol', sideMags: 2 }));
  assert.equal(A.gun.kind, 'rifle');
  assert.equal(A.guns.sidearm.kind, 'pistol');
  assert.equal(A.guns.sidearm.spares.length, 2);
  // five rounds from the rifle
  let t = 0;
  for (let i = 0; i < 5; i++) {
    A.step(0.1, (t += 0.1), { trigger: true, canFire: true }, () => 0.5);
    A.step(0.1, (t += 0.1), { trigger: false, canFire: true }, () => 0.5);
  }
  assert.equal(A.guns.primary.mag, 25);
  // to the pistol: three rounds
  const v0 = A.viewKey;
  assert.equal(A.select('sidearm'), true);
  assert.notEqual(A.viewKey, v0, 'the first-person view is fitted again');
  for (let i = 0; i < 3; i++) {
    A.step(0.3, (t += 0.3), { trigger: true, canFire: true }, () => 0.5);
    A.step(0.3, (t += 0.3), { trigger: false, canFire: true }, () => 0.5);
  }
  assert.equal(A.guns.sidearm.mag, 12);
  assert.equal(A.guns.primary.mag, 25, 'the rifle kept its rounds');
  // a reload of the pistol, broken off by a switch: its rounds as they were, the rifle's too
  A.step(0.05, (t += 0.05), { reload: true, canFire: true });
  assert.ok(A.guns.sidearm.reload);
  const R = reloadState({ gun: A.guns.sidearm }, t + 0.5);
  assert.equal(R.reloading, true);
  assert.ok(R.k > 0 && R.k < 1);
  A.select('primary');
  assert.equal(A.guns.sidearm.reload, null);
  assert.equal(A.guns.sidearm.mag, 12);
  assert.equal(A.gun.mag, 25);
  A.select('sidearm');
  assert.equal(A.gun.mag, 12);
  // a reload done: the pistol full, one spare used
  A.step(0.05, (t += 0.05), { reload: true, canFire: true });
  for (let i = 0; i < 60; i++) A.step(0.1, (t += 0.1), {});
  assert.equal(A.guns.sidearm.mag, 15);
  assert.equal(reloadState({ gun: A.gun }, t).reloading, false);
  // no sidearm in the kit: nothing to switch to
  assert.equal(new PlayerArms(kit()).select('sidearm'), false);
  // the ammunition as the HUD reads it
  const am = gunAmmo({ mag: 3, size: 30, spares: [30, 12] });
  assert.deepEqual([am.rounds, am.spares, am.low, am.empty], [45, 2, true, false]);
  assert.equal(gunAmmo({ mag: 0, size: 30, spares: [] }).out, true);
  // a crossbow's reload is its spanning (ai/crossbow.js): the string back and a bolt laid
  const T = xbowCycle();
  assert.equal(reloadState({ kind: 'crossbow', shotAt: 10 }, 10 + T / 2).reloading, true);
  assert.equal(reloadState({ kind: 'crossbow', shotAt: 10 }, 10 + T + 0.1).reloading, false);
  assert.equal(reloadState({ kind: 'crossbow' }, 5).stage, 'cocked');
});

test('the panel\'s model: the weapon in hand, its ammunition and state, the list', () => {
  const K = kit({ sidearm: 'pistol', sideMags: 2 });
  const A = new PlayerArms(K);
  const list = weaponList(K);
  A.guns.primary.mag = 4; // (under lowAmmo of 30)
  let m = weaponHudModel({ list, tool: 'rifle', arms: A, now: 0 });
  assert.equal(m.current.id, 'primary');
  assert.equal(m.current.state, 'low');
  assert.match(m.current.text, /^4\/30 · 3 mags/);
  assert.equal(m.items.filter((w) => w.on).length, 1);
  assert.match(m.items.find((w) => w.id === 'sidearm').ammo, /^15\/15 · 2 mags/);
  A.select('sidearm');
  m = weaponHudModel({ list, tool: 'rifle', arms: A, now: 0 });
  assert.equal(m.current.id, 'sidearm');
  m = weaponHudModel({ list, tool: 'grenade', arms: A, grenade: 'smoke' });
  assert.equal(m.current.label, `Grenade (${FILE.grenadeNames.smoke})`);
  assert.equal(m.current.text, '');
  const html = weaponHudHtml(m);
  assert.match(html, /data-weapon="sidearm"/);
  assert.match(html, new RegExp(FILE.colours.on.replace('#', '#')));
});

test('the editor page\'s model: weapons, keys per weapon and the preview', () => {
  const cfg = playerHudConfig(kit(FILE.editorKit));
  assert.deepEqual(cfg.weapons.map((w) => w.id), FILE.weapons.map((w) => w.id));
  assert.equal(cfg.weapons.find((w) => w.id === 'sidearm').carried, true);
  assert.equal(cfg.weapons.find((w) => w.id === 'ext').carried, true, 'the page shows the scene-given ones too');
  assert.equal(cfg.hudChanged, false);
  assert.equal(cfg.keysChanged, false);
  assert.equal(cfg.preview.current.id, 'primary');
  assert.equal(cfg.preview.current.ammo.mag, Math.round(30 * FILE.preview.magShare));
  assert.equal(cfg.preview.current.ammo.spares, FILE.preview.spares);
  setPlayerKey('bow', 'KeyY');
  setPlayerHud({ align: 'center' });
  const c2 = playerHudConfig(kit(FILE.editorKit));
  const bow = c2.weapons.find((w) => w.id === 'bow');
  assert.deepEqual([bow.key, bow.keyName, bow.defaultKey, bow.changed], ['KeyY', 'Y', 'Digit6', true]);
  assert.equal(c2.keysChanged, true);
  assert.equal(c2.hudChanged, true);
  assert.equal(c2.hud.align, 'center');
  assert.equal(c2.preview.items.find((w) => w.id === 'bow').keyName, 'Y');
});
