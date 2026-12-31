// WP-HUMANLABUX (round 352, FEAT-454; the user's check of human.html, 2026-12-30): "give the selection box for focus area a
// label: 'focus on'; the selectionbox with wounded,... in it doesn't do a thing and is unclear what it is for. The vocal is
// also unclear. Feet pane should allow us to switch between different footwear, or barefooted. Body pane similar"; and
// "teeth: fix the UI, align properly". ui/humanLabUx.js, rules src/files/rules/humanLabUx.json.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { installFakeDom } from './fakeDom.js';
import { FaceAnim, expressionOf } from '../src/operator/faceAnim.js';
import { answerOf, FACE_ANSWER } from '../src/operator/faceAnswer.js';
import { renderVocal, resolveVoice, VOCALS } from '../src/audio/voice.js';
import { FOOTWEAR, KIT_OBJECTS } from '../src/ai/agentKit.js';
import { outfitDress, outfitEntry } from '../src/people/kit/outfits.js';
import { garmentOf } from '../src/operator/garment.js';

installFakeDom();
const UX = await import('../src/ui/humanLabUx.js');
const { HUMAN_LAB_UX: R, paneTabs, PANE_LABELS, JEWEL_SKIP, labelled, answerMenu, answerAmount, FEET_MENU, feetOf, feetId, shoesOff, kitWithFeet, outfitMenu, bodyOf, outfitFor, withParam } = UX;
const { teethControls } = await import('../src/rig/teethGroup.js');

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8');
const html = read('human.html');
const q = (s) => new URLSearchParams(s);

test('the labels: Focus on, Head, Vocal sound, His face answers; each control wrapped by labelled with its hint', () => {
  assert.equal(R.labels.focus, 'Focus on');
  for (const k of ['focus', 'head', 'vocal', 'answer']) assert.ok(R.labels[k] && R.hints[k], k);
  assert.match(html, /const focusBox = labelled\('focus', focusSel\)/);
  // (WP-HUMANLABFIX: in the bar's one column under Head, not a box of its own at a fixed place over the answer row)
  assert.match(html, /if \(headBox\) headBox\.after\(focusBox\);/);
  assert.ok(!html.includes('document.body.append(focusBox)') && !html.includes('top:76px'), 'no fixed Focus on box');
  assert.match(html, /bar\.prepend\(labelled\('head', \[headSel, headOut\]\)\)/);
  assert.match(html, /bar\.append\(labelled\('vocal', \[vocalSel, vocalPlay\], \{ hint: true \}\)\)/);
  assert.match(html, /bar\.append\(labelled\('answer', \[answerSel, answerOut\], \{ hint: true \}\)\)/);
  // (the old unlabeled menus' first entries gone)
  assert.ok(!html.includes("'🔊 Vocal…'") && !html.includes('Faces… (none)'), 'the old unlabeled menus');
  const sel = document.createElement('select');
  const L = labelled('focus', sel, { hint: true });
  assert.equal(L.tagName, 'LABEL');
  assert.equal(L.dataset.id, 'label-focus');
  assert.equal(L.className, 'labField');
  assert.equal(L.title, R.hints.focus);
  assert.ok(L.textContent.startsWith('Focus on:'), L.textContent);
  assert.ok(L.children.includes(sel), 'the control inside its label');
  assert.ok(L.textContent.includes(R.hints.focus), 'the hint shown');
  assert.ok(!labelled('head', document.createElement('select')).textContent.includes(R.hints.head), 'no hint shown unless asked');
});

test('the answer menu (the box with "wounded"): each case in words; choosing one changes his face\'s answer and expression', () => {
  const ids = ['hostile', 'coward', 'friend', 'friendDown', 'wounded', 'beast'];
  const M = answerMenu(ids);
  assert.deepEqual(M.map((o) => o.id), ids);
  for (const o of M) assert.notEqual(o.label, o.id, `${o.id} in words`);
  assert.match(html, /answerMenu\(Object\.keys\(ANSWER_CASES\)\)/);
  assert.match(html, /f\.setFaceState\(\{ answer \}, answerAmount\(answer\)\)/);
  assert.match(html, /keepParam\('answer', k \|\| null\)/);
  // (human.html's wounded case: his own wound → pain, on his face at a visible amount)
  const answer = answerOf({ p: [0, 0, 0], side: 'red', wounds: { armL: 1 }, lookAtWho: null });
  assert.equal(answer.expr, 'pain');
  const F = new FaceAnim({ seed: 2 });
  assert.equal(F.expr, 'calm');
  F.setState({ answer }, answerAmount(answer));
  assert.equal(F.expr, 'pain');
  assert.equal(F.fromAnswer, true);
  assert.ok(F.amount >= R.answer.minShown - 1e-9, `shown at ${F.amount}`);
  // (a friend's smile, 0.3 in the game, raised to minShown on the bench; never over 1.5)
  const friend = { expr: 'joy', amount: 0.3, when: 'friend' };
  assert.ok(Math.abs(friend.amount * answerAmount(friend) - R.answer.minShown) < 1e-9);
  assert.equal(answerAmount({ expr: 'anger', amount: 1.2 }), 1, 'a strong answer as it is');
  assert.equal(answerAmount(null), 1);
  const G = new FaceAnim({ seed: 2 });
  G.setState({ answer: friend }, answerAmount(friend));
  for (let i = 0; i < 400; i++) G.update(1 / 60);
  assert.ok(G.cur.corner > 0, 'his smile seen');
  // (none: calm again)
  F.setState({ answer: null });
  assert.equal(F.expr, 'calm');
  assert.equal(expressionOf({ answer: null }), 'calm');
  assert.ok(FACE_ANSWER.toward.rules.some((r) => r.when === 'wounded'));
});

test('the vocal control plays what its label says: a sound in his voice, picked stays shown, ▶ plays it again', () => {
  assert.match(R.hints.vocal, /sound/i);
  assert.match(html, /const vocalSel = mkSel\('faceVocal', '\(pick a sound\)', VOCALS, playVocal\)/);
  assert.match(html, /vocalPlay\.onclick = \(e\) => \(e\.preventDefault\(\), playVocal\(vocalSel\.value\)\)/);
  assert.match(html, /s\.onchange = \(\) => on\(s\.value\);/, 'the menu no longer emptied after a pick');
  const V = resolveVoice(null, { seed: 'faces' });
  for (const k of VOCALS) {
    const r = renderVocal(k, V, { sr: 22050, formants: 4 });
    assert.ok(r.dur > 0 && r.data.length > 0, k);
    let peak = 0;
    for (const v of r.data) peak = Math.max(peak, Math.abs(v));
    assert.ok(peak > 0.01, `${k} audible: ${peak}`);
  }
});

test('feet: the kit\'s footwear or bare feet, by &feet=; worn through the kit, his outfit\'s shoes off', () => {
  assert.equal(FEET_MENU[0].id, 'auto');
  for (const o of FEET_MENU) assert.ok(FOOTWEAR[o.id], o.id);
  assert.ok(FEET_MENU.some((o) => o.id === 'barefoot'), 'bare feet offered');
  assert.equal(feetOf(q('')), 'auto');
  assert.equal(feetOf(q('feet=barefoot')), 'barefoot');
  assert.equal(feetOf(q('feet=moonboots')), 'auto');
  assert.equal(feetId('sandals'), 'sandals');
  assert.ok(shoesOff('barefoot') && !shoesOff('auto'));
  // (the kit's gear: feet in, auto out, the rest kept)
  const k = kitWithFeet({ base: 'person', gear: { face: 'glasses' } }, 'sandals');
  assert.deepEqual(k, { base: 'person', gear: { face: 'glasses', feet: 'sandals' } });
  assert.deepEqual(kitWithFeet(k, 'auto'), { base: 'person', gear: { face: 'glasses' } });
  assert.deepEqual(kitWithFeet({ gear: { feet: 'riding' } }, 'auto'), {});
  assert.ok(KIT_OBJECTS.feet.sandals, 'sandals an object the kit wears (operator/kitGear.js)');
  // (bare feet: the default dress's boots gone, the painted shoes and stockings off)
  const shod = outfitDress(outfitFor('', 7, 'auto'));
  const bare = outfitDress(outfitFor('', 7, 'barefoot'));
  assert.ok(shod.cloth.g.some((g) => g.t === 'boots'), 'his shoes');
  assert.ok(!bare.cloth.g.some((g) => g.t === 'boots'), 'barefoot');
  assert.equal(garmentOf('period', outfitFor('', 7, 'barefoot')).shoe[3], 0);
  assert.ok(garmentOf('period', outfitFor('', 7, 'auto')).shoe[3] > 0);
  assert.ok(!outfitDress(outfitFor('seaman', 7, 'riding')).cloth.g.some((g) => g.slot === 'feet' || g.t === 'boots'), 'kit boots not over his own');
  // (human.html: the Feet pane, through the kit's wearKitGear, kept in the address)
  assert.match(html, /sel\.dataset\.id = 'humanFeet'/);
  assert.match(html, /for \(const o of FEET_MENU\)/);
  assert.match(html, /wearKitGear\(f, kitWithFeet\(f\.kitGearKit \?\? \{\}, dressNow\.feet\)\)/);
  assert.match(html, /keepParam\('feet', /);
  assert.ok(!html.includes('No controls for this focus yet.'));
});

test('body: an outfit of the library, the page\'s default, or bare; &outfit= and &bare=1', () => {
  const M = outfitMenu();
  assert.equal(M[0].id, '');
  assert.equal(M.at(-1).id, 'bare');
  assert.ok(M.some((o) => o.id === 'pirate') && M.some((o) => o.id === 'knight'));
  assert.ok(!M.some((o) => o.id === 'soldier'), 'skipped');
  for (const o of M.slice(1, -1)) assert.ok(outfitEntry(o.id), o.id);
  assert.equal(bodyOf(q('')), '');
  assert.equal(bodyOf(q('outfit=pirate')), 'pirate');
  assert.equal(bodyOf(q('outfit=pirate&bare=1')), 'bare');
  assert.deepEqual(outfitFor('', 7), R.body.default);
  assert.equal(outfitFor('pirate', 7).id, 'pirate');
  // (bare: no garments at all)
  const B = outfitFor('bare', 7);
  assert.deepEqual(B, { id: 'bare' });
  const D = outfitDress(B);
  assert.equal(D.cloth, null);
  assert.equal(D.gear, null);
  assert.equal(garmentOf('bare', B).on[0], 0, 'nothing painted on');
  // (the address)
  assert.equal(withParam('?a=1', 'outfit', 'knight'), '?a=1&outfit=knight');
  assert.equal(withParam('?a=1&bare=1', 'bare', null), '?a=1');
  assert.equal(withParam('?feet=sandals', 'feet', ''), '');
  // (human.html: the Body pane through setOutfit, the figures first dressed by it)
  assert.match(html, /sel\.dataset\.id = 'humanOutfit'/);
  assert.match(html, /f\.setOutfit\?\.\(outfitFor\(dressNow\.outfit, 7 \+ i \* 13, dressNow\.feet, dressNow\.fasten\)\)/);
  assert.match(html, /fig\.setOutfit\?\.\(outfitFor\(bodyOf\(qs\), 7 \+ i \* 13, feetOf\(qs\), fastenOf\(qs\)\)\)/);
  assert.match(html, /keepParam\('bare', /);
});

test('the 🦷 teeth tab lined up: the shared rows (label.sl: label, range, read-out) in one grid, as the scars tab\'s', () => {
  const box = teethControls({ face: () => ({}), set: () => {}, tooth: { i: 7 }, draw: () => {} });
  const rows = box.querySelectorAll('label');
  assert.ok(rows.length > 5);
  for (const r of rows) {
    assert.ok(/\bsl\b/.test(r.className), `a shared row: ${r.className}`);
    assert.equal(r.children[0].tagName, 'SPAN', 'its label first');
    assert.ok(r.children[0].textContent.length <= 16 || r.title, `${r.children[0].textContent}: short, or its whole meaning in its tooltip`);
  }
  // (the per-tooth rows' short labels, their meaning in the tooltip)
  const turn = box.querySelector('[data-id="tooth-along"]');
  assert.equal(turn.children[0].textContent, 'Along arch');
  assert.match(turn.title, /Along the arch/);
  // (human.html's grid for the shared rows; the scars tab built from the same row)
  assert.match(html, /#rightPane label\.sl \{ display:grid; grid-template-columns:92px 1fr 40px;/);
  assert.match(html, /#rightPane label\.sl\.ag > select \{ grid-column:2 \/ 4;/);
  assert.match(html, /import \{ slider as rangeRow \} from '\.\/src\/ui\/dom\.js'/);
  assert.match(html, /rpBody\.append\(rangeRow\(label, \{ value: scar\[k\]/);
});

test('rules: the numbers and the lists in humanLabUx.json', () => {
  assert.ok(R.answer.minShown > 0 && R.answer.minShown <= 1.5);
  for (const id of R.feet.menu) assert.ok(FOOTWEAR[id], id);
  for (const id of R.feet.shoesOff) assert.ok(R.feet.menu.includes(id), id);
  assert.equal(R.body.default.id, 'period');
  const src = read('src/ui/humanLabUx.js');
  assert.ok(!/\b0\.\d+\b/.test(src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')), 'no numbers in the code');
});

test('the right pane by Focus on: controls on every focus; eyes, beard and emotions groups; nothing lost, only moved', () => {
  assert.deepEqual(paneTabs('head'), R.pane.head);
  for (const f of ['hands', 'body', 'feet']) {
    const T = paneTabs(f);
    assert.equal(T[0], f, 'the focus\'s own tab first');
    assert.ok(T.includes('controls'), `controls on ${f}`);
    assert.ok(!T.includes('beard'), 'beard & moustache the head\'s only');
  }
  for (const t of ['eyes', 'beard', 'emotions', 'controls']) assert.ok(paneTabs('head').includes(t), t);
  assert.ok(PANE_LABELS.eyes && PANE_LABELS.beard);
  assert.match(html, /const tabs = paneTabs\(focusPart(, \{ dog: dogShown\(\) \})?\);\s*if \(!tabs\.includes\(rpActive\)\) rpActive = tabs\[0\];/);
  assert.match(html, /if \(focusPart !== 'head' && rpActive === focusPart\) \{/);
  // (jewelry: no rings (the hands' focus sets them), no brow (eyes), no glasses (eyes), no braces (the teeth tab's face.braces))
  assert.deepEqual(JEWEL_SKIP, ['finger', 'brow']);
  const jewel = html.slice(html.indexOf("} else if (rpActive === 'jewelry') {"), html.indexOf("} else if (rpActive === 'eyes') {"));
  assert.match(jewel, /if \(!JEWEL_SKIP\.includes\(kind\)\)/);
  assert.ok(!/braces|Glasses/.test(jewel.replace(/\/\/.*$/gm, '').replace(/textContent: '[^']*'/g, '')), 'no braces or glasses control on the jewelry tab');
  assert.match(html, /withJewel\(fig\.looks\?\.jewellery, 'finger'/, 'the rings still set on the hands');
  assert.match(html, /lab\.teethLook = async/, '&braces= still read into face.braces');
  // (eyes: the retina, the brows, the glasses, the brow piercing)
  const eyes = html.slice(html.indexOf("} else if (rpActive === 'eyes') {"), html.indexOf("} else if (rpActive === 'beard') {"));
  for (const id of ['eyesRetina', 'eyesBrows', 'eyesGlasses']) assert.ok(eyes.includes(id), id);
  assert.match(eyes, /iris: retinaColourI\.value/);
  assert.match(eyes, /regions\.brows = \{ \.\.\.\(regions\.brows \?\? \{\}\), dens: v \}/);
  assert.match(eyes, /jewelKindRows\('brow', JEWEL_KINDS\.brow\)/);
  // (beard: its own tab; controls no longer has it, the retina or the arms)
  const beard = html.slice(html.indexOf("} else if (rpActive === 'beard') {"), html.indexOf("} else if (rpActive === 'teeth') {"));
  assert.match(beard, /const patch = \{ \.\.\.L, beard: val \}/);
  const controls = html.slice(html.indexOf("} else if (rpActive === 'controls') {"), html.indexOf("} else if (rpActive === 'actions') {"));
  assert.ok(!/beardI|retinaColour|faceArm|browsI/.test(controls), 'moved out of controls');
  // (emotions: facial expressions, then body expressions with the arm poses and the clip's arms)
  const emotions = html.slice(html.indexOf("if (rpActive === 'emotions') {"), html.indexOf("} else if (rpActive === 'jewelry') {"));
  assert.ok(emotions.indexOf("'Facial expressions'") < emotions.indexOf("'Body expressions'"));
  assert.match(emotions, /for \(const o of \[\.\.\.ARM_MENU, \{ id: '', label: '↺ Clip\\'s arms' \}\]\)/);
  assert.match(emotions, /b\.onclick = \(\) => lab\.arm\(o\.id \|\| null\)/);
  // (old addresses load as before: &arm=, &braces=)
  assert.match(html, /if \(armOf\(qs\)\) lab\.arm\(armOf\(qs\)\)/);
  assert.match(html, /braces: qs\.has\('braces'\)/);
});

test('the dog: one creature control (the Head select) that says when it is loading; the strands on its coat, not his hair', () => {
  // (one control: the cloth lab's own human/dog select taken away, the Head select chooses; its state told beside it)
  assert.match(html, /headCloth\.headSelect\?\.remove\(\)/);
  assert.match(html, /headOut\.textContent = H\.cloth \? '⏳ loading…' : ''/);
  assert.match(html, /const shown = await lab\.headCloth\.preset\(H\.cloth \?\? 'human'\)/);
  assert.match(html, /keepParam\('head', /);
  // (the strands follow what is shown: the dog's groom tab (the people's brushes, its coat's zones) or his hair)
  assert.match(html, /const dogShown = \(\) => lab\.headCloth\?\.state\?\.\(\)\.preset === 'dog'/);
  const open = html.slice(html.indexOf('lab.openStrands = (o) => {'), html.indexOf('const creatureShown'));
  assert.match(open, /if \(dogShown\(\)\) return \(lab\.strands\.panel\.style\.display = 'none', lab\.headCloth\.groom\.open\(\)/);
  assert.match(open, /return lab\.strands\.open\(o\)/);
  assert.match(html, /stb\.onclick = \(\) => lab\.openStrands\(\)/);
  assert.match(html, /const tryOpen = \(\) => lab\.openStrands\(/, '&strands=1 on the dog: its coat');
  assert.ok(!/stb\.onclick = \(\) => lab\.strands\.open\(\)/.test(html));
  // (the human-only groups hidden while the dog is shown)
  assert.match(html, /const tabs = paneTabs\(focusPart, \{ dog: dogShown\(\) \}\)/);
  assert.ok(!paneTabs('head', { dog: true }).includes('beard'));
  assert.ok(paneTabs('head', { dog: true }).includes('controls'));
  assert.ok(paneTabs('head').includes('beard'));
  // (the dog's groom tab is the people's: rig/groomPanel.js groomTab, kind dog, its coat's zones)
  const cl = read('src/ui/headClothLab.js');
  assert.match(cl, /GT = groomTab\(\{\s*kind: 'dog',\s*h: HAIR_MASK\.creature\.dogHead\.cell/);
});

test('the dog shown: the pane follows it (its facial and body expressions, its eyes, its coat); the human-only tabs hidden; back to the man restores them', async () => {
  const { CREATURE, CREATURE_FACE, CREATURE_BODY, creatureMood, coatOf, labCreature } = await import('../src/ui/humanLabCreature.js');
  // (the moods are the game's: sim/animalLife.js moodStep's fields, drawn by render/dogs.js poseDogMood)
  const life = read('src/sim/animalLife.js');
  for (const k of Object.keys(CREATURE.base)) assert.ok(life.includes(k + ':'), `${k} a mood field of the game's`);
  assert.ok(CREATURE_FACE.includes('anger') && CREATURE_FACE.includes('fear') && CREATURE_FACE.includes('joy'));
  assert.ok(CREATURE_BODY.includes('wag') && CREATURE_BODY.includes('tuck'));
  for (const k of [...CREATURE_FACE, ...CREATURE_BODY]) assert.ok(CREATURE.labels[k], k);
  const angry = creatureMood('anger', 'hackles');
  assert.equal(angry.snarl, 1);
  assert.equal(angry.hackles, 1);
  assert.equal(creatureMood('fear', 'wag').wag, 1);
  assert.deepEqual(creatureMood(), { ...CREATURE.base });
  const C = coatOf('#ffffff');
  assert.deepEqual(C.body, [1, 1, 1]);
  assert.ok(C.mask[0] < C.body[0] && C.back[0] < C.body[0]);
  // (not shown till asked: nothing built in node)
  const cr = labCreature({ scene: null });
  assert.equal(cr.shown, false);
  assert.equal(cr.face('anger'), 'anger');
  assert.equal(cr.body('wag'), 'wag');
  assert.equal(cr.state().mood.snarl, 1);
  assert.equal(cr.face('nonsense'), 'anger', 'an unknown one: as it was');
  // (the tabs: the human-only ones hidden while the dog is, back with the man)
  const dogTabs = paneTabs('head', { dog: true });
  for (const t of ['beard', 'jewelry', 'teeth', 'scars', 'bandages']) assert.ok(!dogTabs.includes(t), t);
  for (const t of ['emotions', 'eyes', 'controls', 'actions']) assert.ok(dogTabs.includes(t), t);
  assert.deepEqual(paneTabs('head', { dog: false }), R.pane.head);
  // (human.html: the dog's emotions and eyes branches, its coat from the hair colour, the whole dog in and out with the choice)
  assert.match(html, /if \(rpActive === 'emotions' && dogShown\(\)\) \{/);
  assert.match(html, /row\('Facial expressions \(the dog\)', CREATURE_FACE, \(k\) => creature\.face\(k\), 'creatureFace'\)/);
  assert.match(html, /row\('Body expressions \(the dog\)', CREATURE_BODY, \(k\) => creature\.body\(k\), 'creatureBody'\)/);
  assert.match(html, /\} else if \(rpActive === 'eyes' && dogShown\(\)\) \{/);
  assert.match(html, /eyeI\.oninput = \(\) => creature\.eyes\(eyeI\.value\)/);
  assert.match(html, /if \(dogShown\(\)\) return void creature\.coat\(hairColourI\.value\)/);
  assert.match(html, /const creature = \(lab\.creature = labCreature\(\{ scene, looks: lab\.dogLooks \}\)\)/);
  assert.match(html, /lab\.headCloth\?\.hideHead\?\.\(dog && !close\)/);
  assert.match(html, /return creature\.show\(dog && !close\)/);
  assert.match(html, /creature\.update\(performance\.now\(\) \/ 1000, dt, camera\.position\)/);
  // (WP-HUMANLABFIX: framed by its own bounds, not at the man's head distance)
  assert.match(html, /const CF = lab\.creature\?\.shown \? lab\.creature\.framing\(focusPart, camera\) : null;/);
  assert.equal(cr.framing('head', null), null, 'not shown: no framing');
  assert.match(read('src/ui/headClothLab.js'), /hideHead: \(on\) => \(\(headHidden = !!on\), show\(\), headHidden\)/);
  const src = read('src/ui/humanLabCreature.js');
  assert.match(src, /D\.poseDogMood\(F, d, t, L\)/, 'drawn as the game draws a dog\'s mood');
  assert.match(src, /D\.buildDog\(CREATURE\.breed, 1\)/);
});
