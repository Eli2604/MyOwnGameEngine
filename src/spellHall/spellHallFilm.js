/**
 * The spell hall's film as the intro's player plays it in the browser (src/intro/introPlayer.js: the
 * stage over the hall's one place, the cinema director's picture, the captions, the skip): its
 * director and the sounds of its world's events. main.js plays it for ?scenario=spellHall, its
 * script from the skill tree (spellHall/spellFilm.js spellScript: over a film saved with the scene).
 */
import { SpellDirector } from './spellDirector.js';
import { officeEventSound } from '../audio/introSound.js';

export const SPELL_FILM = {
  Director: SpellDirector,
  sound: { ambience: {}, eventSound: officeEventSound },
  skipLabel: 'Skip the spells ▸▸ (Esc)',
};
