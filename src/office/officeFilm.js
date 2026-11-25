/**
 * The office movie as the intro's player plays it in the browser (src/intro/introPlayer.js: the
 * stage over the world of places, the cinema director's picture, the dialogue box, the captions,
 * the skip): its director, its script, its sound (audio/introSound.js with the office film's
 * ambience and the sounds of its world's events). main.js plays it for ?scenario=officeMovie and
 * the Movie panel's ▶ Play the office raid.
 */
import { OfficeDirector } from './officeMovie.js';
import { OFFICE_SCRIPT } from './officeScript.js';
import { OFFICE_AMBIENCE, officeEventSound } from '../audio/introSound.js';

export const OFFICE_FILM = {
  Director: OfficeDirector,
  script: OFFICE_SCRIPT,
  sound: { ambience: OFFICE_AMBIENCE, eventSound: officeEventSound },
  skipLabel: 'Skip the film ▸▸ (Esc)',
};
