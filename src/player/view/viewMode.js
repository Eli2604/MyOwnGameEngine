/**
 * First or third person (user, 2026-11-28: "In the game settings choice between 3rd party or first
 * person is possible but both should be working with same logic"): a setting (the game menu's Game
 * tab: ui/settings.js game.view; ui/gameMenu.js) and a key (H, or F6: ui/settings.js 'view').
 *
 * The logic is one: your weapon (player/arms.js), your gear, what you reach and use, climbing and
 * driving all run from your own eyes and body (player/walk.js eyeP: where your eyes are, not where
 * the camera is), whichever view. The view only decides the camera and what is drawn:
 *   first   the camera at your eyes; your arms and weapon drawn (the viewmodel), the scope's picture
 *   third   the camera over your shoulder (pulled in where a wall is); your whole figure drawn
 *           (operator/rig.js), playing what you do: aiming, firing, reloading, throwing; the shots
 *           go from your muzzle to what the crosshair is on (so the crosshair is true from behind)
 * Looking through a scope is the scope's picture in both (as a marksman puts his eye to it).
 */
import { VIEWS } from '../../ui/settings.js';

export const VIEW_MODES = VIEWS;
/** The view a game's settings ask for. */
export const viewModeOf = (s) => (VIEW_MODES.includes(s?.game?.view) ? s.game.view : 'first');
/** The other view (the key). */
export const nextView = (v) => (v === 'third' ? 'first' : 'third');
/** Is the camera at your eyes now? (first person, or looking through a scope in either) */
export const eyesView = (view, scoped = false) => view !== 'third' || !!scoped;
