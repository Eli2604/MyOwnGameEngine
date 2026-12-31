import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sexWords, followSex, HUMAN_LAB_UX } from '../src/ui/humanLabUx.js';

// human.html's words her or his as the figure is (WP-HUMANWORDS, FEAT-454; the lead's shot of &head=female: "His face
// answers:", "The look his face takes toward whom he faces", "Keep with him" over a woman). ui/humanLabUx.js sexWords, followSex.

test('sexWords: a man’s words in a woman’s, whole words only, their case kept; a man’s as written', () => {
  assert.equal(sexWords('His face answers', 'female'), 'Her face answers');
  assert.equal(sexWords('The look his face takes toward whom he faces', 'female'), 'The look her face takes toward whom she faces');
  assert.equal(sexWords('💾 Keep with him', 'female'), '💾 Keep with her');
  assert.equal(sexWords('He sees less far; he dresses himself', 'female'), 'She sees less far; she dresses herself');
  // (not inside other words, nor a man's own words: head, this, hint, the, a man's or a woman's)
  const keep = "Head: this hint, the theme, his&head=male, a man's or a woman's, &hands=guard";
  assert.equal(sexWords(keep, 'male'), keep);
  assert.equal(sexWords(keep, 'female'), "Head: this hint, the theme, her&head=male, a man's or a woman's, &hands=guard");
  assert.equal(sexWords('His face answers', 'male'), 'His face answers');
  assert.equal(sexWords('', 'female'), '');
  assert.equal(sexWords(null, 'female'), null);
});

// (a few nodes, as the page's DOM has them: text nodes and elements with their tooltips)
const txt = (data) => ({ nodeType: 3, data });
function el(tagName, attrs = {}, ...kids) {
  const e = { nodeType: 1, tagName, attrs: { ...attrs }, childNodes: [], getAttribute: (a) => e.attrs[a] ?? null, setAttribute: (a, v) => (e.attrs[a] = v) };
  for (const k of kids) (k.parentNode = e), e.childNodes.push(k);
  return e;
}

test('followSex: the page’s texts and tooltips in the figure’s words, back again as the sex changes; a text written later followed; typed words left', () => {
  let sex = 'female';
  const label = txt('His face answers:'), hint = txt('The look his face takes toward whom he faces'), save = txt('💾 Keep with him'), typed = txt('his own words');
  const btn = el('BUTTON', { title: 'Its sound kept with him' }, save);
  const root = el('DIV', {}, el('LABEL', { title: 'The part of him the camera frames' }, label), el('DIV', {}, hint), btn, el('TEXTAREA', {}, typed));
  const W = followSex(root, () => sex);
  assert.equal(label.data, 'Her face answers:');
  assert.equal(hint.data, 'The look her face takes toward whom she faces');
  assert.equal(save.data, '💾 Keep with her');
  assert.equal(btn.attrs.title, 'Its sound kept with her');
  assert.equal(root.childNodes[0].attrs.title, 'The part of her the camera frames');
  assert.equal(typed.data, 'his own words', 'what is typed is not changed');
  // the Head back to a man's: each from what the page wrote
  sex = 'male';
  W.update();
  assert.equal(label.data, 'His face answers:');
  assert.equal(hint.data, 'The look his face takes toward whom he faces');
  assert.equal(btn.attrs.title, 'Its sound kept with him');
  // the page writes a text anew (its status, a pane redrawn): taken as written, in her words once she is shown
  sex = 'female';
  hint.data = 'He blinks';
  W.update();
  assert.equal(hint.data, 'She blinks');
  W.stop();
  assert.deepEqual(Object.keys(HUMAN_LAB_UX.words.female).sort(), ['He', 'Him', 'Himself', 'His', 'he', 'him', 'himself', 'his']);
});

test('human.html: its words follow the figure (followSex on the page, again when the Head or the body changes)', () => {
  const page = readFileSync(new URL('../human.html', import.meta.url), 'utf8');
  assert.match(page, /lab\.sexWords = followSex\(document\.body, figSex\)/);
  assert.match(page, /lab\.humanHead = async[\s\S]*?lab\.sexWords\?\.update\(\);\s*return H\.id;/);
  assert.match(page, /lab\.body = \(o\) => \(.*lab\.sexWords\?\.update\(\)\)/);
});
