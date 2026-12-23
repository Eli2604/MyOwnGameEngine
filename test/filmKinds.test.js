// FEAT-205 (the two leftover flag checks): which scenes play a film is one check, cinema/filmKinds.js, read by the
// scene files' reader (editor/sceneFile.js hasMovie, defaultStart), the assistant's film player
// (editor/assistantScripts.js) and the films' kinds (cinema/films.js); no reader tests the films' flags itself.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { filmKindOf, playsFilm } from '../src/cinema/filmKinds.js';
import { hasMovie, defaultStart } from '../src/editor/sceneFile.js';
import { diskScene, diskSceneKeys } from '../src/editor/sceneKeys.js';

test('the film scenes by kind; the others none', () => {
  const kinds = {};
  for (const k of diskSceneKeys()) {
    const sc = diskScene(k);
    const kind = filmKindOf(sc);
    if (kind) kinds[k] = kind;
    assert.equal(defaultStart(sc).as, playsFilm(sc) ? 'movie' : 'environment', k);
    if (playsFilm(sc)) assert.ok(hasMovie(sc), k);
  }
  assert.deepEqual(kinds, { intro: 'intro', officeMovie: 'office', spellHall: 'spellHall' });
  assert.equal(filmKindOf({ film: { hooks: 'office' } }), 'office', 'by its film');
  assert.equal(filmKindOf({ spellHall: {}, film: { hooks: 'intro' } }), 'spellHall', 'its own data first');
});

test('no reader tests the films\' flags itself', () => {
  for (const f of ['../src/editor/sceneFile.js', '../src/editor/assistantScripts.js', '../src/cinema/films.js']) {
    const src = fs.readFileSync(new URL(f, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /\.(officeMovie|spellHall)\s*(\|\||\)|&&)/, f);
  }
});
