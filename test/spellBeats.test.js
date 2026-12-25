import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diskScene } from '../src/editor/sceneKeys.js';
import { NODES } from '../src/ai/skills.js';
import { spellNodes, missingSpellBeats, addSpellBeats } from '../src/cinema/spellBeats.js';

// FEAT-247 (8): a spell added to the skill tree is offered its beat in the spell hall's film
test('every spell of the tree has its beat; a new one is offered and added like the others, before the end', () => {
  const film = diskScene('spellHall').film;
  assert.deepEqual(missingSpellBeats(film), [], 'the hall has them all');
  assert.ok(spellNodes().length >= 28);
  NODES.frostNova = { id: 'frostNova', d: 'magic', label: 'Frost nova', tier: 3, acts: ['frostNova'], requires: [] };
  try {
    assert.deepEqual(missingSpellBeats(film).map((N) => N.id), ['frostNova']);
    const n0 = film.beats.length;
    assert.deepEqual(addSpellBeats(film), ['frostNova']);
    assert.equal(film.beats.length, n0 + 1);
    const B = film.beats.at(-2);
    assert.equal(B.id, 'spell:frostNova');
    assert.equal(film.beats.at(-1).id, 'end');
    const acts = B.cues.flatMap((c) => c.do);
    assert.ok(acts.some((a) => a.act === 'cast' && a.spell === 'frostNova' && a.mark === 'cast:frostNova'));
    assert.ok(B.enter.some((a) => a.act === 'mark' && a.kind === 'reset:frostNova'));
    const spells = film.beats.filter((q) => /^spell:/.test(q.id)).length;
    assert.ok(acts.some((a) => a.act === 'caption' && a.text.startsWith(`${spells}/${spells} · Frost nova`)), JSON.stringify(acts[0]));
    assert.ok(film.beats[1].cues[0].do[0].text.startsWith(`1/${spells} · `), 'the others recounted');
    assert.deepEqual(missingSpellBeats(film), []);
    assert.deepEqual(missingSpellBeats({ hooks: 'intro', beats: [] }), [], 'only the spell hall’s film');
  } finally {
    delete NODES.frostNova;
  }
});
