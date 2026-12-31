// The intro's places and marks for its tests (PLAN3 HE): its scene file's `intro` (the film's places, the night's sea),
// Wreck Point's marks from its coast model (models/wreckCoast.js), the cast and the shots its tests look at from its film,
// and the film as the director plays it (cinema/films.js: the scene file's film through the generic actions).
import { diskSceneFile } from '../src/files/sceneKeys.js';
import { WRECK_COAST, wreckCoastAt, shoreOffset } from '../tools/authoring/lands/wreckCoast.js';
import { yardPoint } from '../src/cinema/vesselActions.js';
import { filmOf } from '../src/cinema/films.js';

// (the intro a world on the Fantasy world, FEAT-493: its file read with its base's)
const INTRO_FILE = diskSceneFile('intro');
export const { dock: DOCK_PLACE, sea: SEA_PLACE } = INTRO_FILE.scene.intro.places;
const FILM = INTRO_FILE.scene.film;

/**
 * Wreck Point's marks in its frame: strike, where she is aimed to strike (the reef ledge's middle, its seaward edge);
 * beach, where you wake (a few metres up from the waterline opposite the reef, y on the sand); night, the open sea of the
 * night's beats (the file's intro.night).
 */
export const WRECK = (() => {
  const zd = INTRO_FILE.scene.zones[SEA_PLACE];
  const o = zd.objects.find((x) => x.type === 'wreckCoast');
  const coast = { ...Object.fromEntries(Object.entries(WRECK_COAST).map(([k, s]) => [k, s.value])), ...o.params };
  const toPlace = (x, z) => [x + o.x, z + o.z];
  const x = coast.reefX - 4;
  let z = -coast.depth / 2;
  while (z < 0 && shoreOffset(coast, x, z) < -10) z += 0.25;
  const [bx, bz] = toPlace(x, z);
  return { strike: toPlace(coast.reefX, coast.reefZ + coast.ledgeWidth / 2 - 1), beach: [bx, wreckCoastAt(coast, x, z).bed + zd.world.h + 0.25, bz], night: INTRO_FILE.scene.intro.night };
})();

/** The passengers as the film has them (their dress, where they stand aboard: her frame). */
export const CAST = FILM.cast;

const shotOf = (beat, name) => FILM.beats.find((B) => B.id === beat).shots.find((s) => s.name === name);
/** The brow's shot (her frame): its camera at the brow's head, its fill light. */
export const BROW_SHOT = (() => {
  const s = shotOf('dock', 'the brow');
  return { pos: s.pos.at, fill: s.light.at.at };
})();
/** The night's shot of the passengers (her frame): its camera, where it looks, its lantern. */
export const NIGHT_PASSENGERS = (() => {
  const s = shotOf('night', 'the passengers');
  return { pos: s.pos, look: s.look, lantern: s.light.at };
})();

/** The shot of the captain with his papers (the dock's), from the yard's spots Sp: as its data names it. */
export function papersCam(Sp) {
  const s = FILM.beats[0].shots.find((q) => q.pos?.local);
  return { pos: yardPoint(Sp, s.pos), look: yardPoint(Sp, s.look) };
}

/** The film as played (a copy of its scene's). */
export const introScript = (film = FILM) => filmOf({ intro: true, film: structuredClone(film) }).script;
export const INTRO_SCRIPT = introScript();
