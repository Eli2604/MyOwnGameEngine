// Film looks, drawn styles, techniques and lens effects (PLAN3 EL).
import test from 'node:test';
import assert from 'node:assert/strict';
import { GRADES, gradeUniforms, applyGrade, hueOf } from '../src/cinema/look.js';
import { STYLES, STYLE_IDS, LOOKS, presetLook, styleSettings, rackFocus, dollyFocal, speedAt, transitionMix, ghostLayout, flareLights, FILM_LOOK_TIERS } from '../src/cinema/filmStyles.js';
import { LOOK_NAMES, LOOK_MENU, lookNamed, lookName, lookOf, chooseLook } from '../src/cinema/filmLook.js';
import { TIER_SECTIONS, QUALITY_LEVELS, presetOf } from '../src/render/quality.js';
import { TRANSITIONS, clipAt } from '../src/cinema/timeline.js';
import { load, defaults } from '../src/ui/settings.js';
import { styleMaterial } from '../src/render/filmStylePass.js';
const camera = (await import('../src/models/fileModel.js')).fileModel('camera');

const luma = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const close = (a, b, e = 0.02) => Math.abs(a - b) <= e;

test('the film stocks: sepia and cyanotype tint the black and white, noir crushes the blacks, one red kept', () => {
  for (const k of ['Kodachrome', 'Technicolor two-strip', 'Sepia', 'Cyanotype', 'Infrared', 'Noir', 'Red kept', 'Cross-processed']) assert.ok(GRADES[k], k);
  const grey = [0.5, 0.5, 0.5];
  const sep = applyGrade(grey, gradeUniforms('Sepia'));
  assert.ok(sep[0] > sep[1] && sep[1] > sep[2], `sepia is brown (${sep})`);
  const cy = applyGrade(grey, gradeUniforms('Cyanotype'));
  assert.ok(cy[2] > cy[1] && cy[1] > cy[0], `cyanotype is blue (${cy})`);
  // noir: a dark grey goes black, the contrast hard
  assert.ok(applyGrade([0.12, 0.12, 0.12], gradeUniforms('Noir'))[0] < 0.02);
  assert.ok(applyGrade([0.8, 0.8, 0.8], gradeUniforms('Noir'))[0] > 0.9);
  // the kept colour: a red stays red, a green goes grey
  const red = applyGrade([0.8, 0.1, 0.1], gradeUniforms('Red kept'));
  const green = applyGrade([0.1, 0.7, 0.1], gradeUniforms('Red kept'));
  assert.ok(red[0] - red[1] > 0.5, `red kept (${red})`);
  assert.ok(Math.abs(green[0] - green[1]) < 0.02 && Math.abs(green[1] - green[2]) < 0.02, `green grey (${green})`);
  // infrared: foliage (green) bright, a blue sky dark
  const leaf = applyGrade([0.15, 0.45, 0.1], gradeUniforms('Infrared'));
  const sky = applyGrade([0.3, 0.5, 0.9], gradeUniforms('Infrared'));
  assert.ok(leaf[0] > sky[0] + 0.1, `leaves brighter than the sky (${leaf[0]} vs ${sky[0]})`);
  // two-strip: no pure blue (blue and green go to one cyan)
  const blue = applyGrade([0.1, 0.1, 0.9], gradeUniforms('Technicolor two-strip'));
  assert.ok(close(blue[1], blue[2], 0.2), `blue goes cyan (${blue})`);
  // amount 0: the picture as it was; every grade within 0..1
  assert.deepEqual(applyGrade([0.3, 0.6, 0.2], gradeUniforms('Sepia', 0)).map((v) => +v.toFixed(4)), [0.3, 0.6, 0.2]);
  for (const k of Object.keys(GRADES)) for (const c of [[0, 0, 0], [1, 1, 1], [0.9, 0.2, 0.1], [0.1, 0.3, 0.9]]) for (const v of applyGrade(c, gradeUniforms(k))) assert.ok(v >= 0 && v <= 1, k);
  assert.ok(close(hueOf([1, 0, 0]), 0) && close(hueOf([0, 1, 0]), 1 / 3) && close(hueOf([0, 0, 1]), 2 / 3));
});

test('the looks by name: grades, presets and styles; chosen over the one there; the menu', () => {
  assert.deepEqual(LOOK_NAMES.slice(0, 3), ['Neutral', 'Warm', 'Cool'], 'the grades first');
  assert.deepEqual(lookNamed('Sepia'), { grade: 'Sepia' });
  assert.equal(lookNamed('Manga').style, 'manga');
  assert.equal(lookName('Manga'), 'Manga');
  assert.deepEqual(lookOf(null, 'manga'), { style: 'manga' }, 'a style by its id');
  assert.ok(!('group' in presetLook('Manga')), 'the group is the menu’s, not the look’s');
  // chosen over: what the old look set goes, what was set by hand stays
  const m = { ...lookNamed('Manga'), title: 'Chapter 1' };
  const w = chooseLook(m, 'Warm');
  assert.deepEqual(w, { title: 'Chapter 1', grade: 'Warm' });
  assert.equal(chooseLook(m, ''), null);
  // the clip's over the sequence's
  assert.deepEqual(lookOf('Sepia', 'Old film').style, 'oldFilm');
  // the menu: every look once, in its group
  const all = LOOK_MENU.flatMap(([, n]) => n);
  assert.equal(new Set(all).size, LOOK_NAMES.length);
  for (const g of ['Photographic', 'Drawn', 'Technique', 'Lens']) assert.ok(LOOK_MENU.some(([n, list]) => n === g && list.length), g);
});

test('every look is sound: its style, grade, letterbox known; no key a camera uses otherwise', () => {
  const params = camera.params;
  for (const [name, L] of Object.entries(LOOKS)) {
    if (L.style) assert.ok(STYLES[L.style], `${name}: style ${L.style}`);
    if (L.grade) assert.ok(GRADES[L.grade], `${name}: grade ${L.grade}`);
    if (L.letterbox) assert.ok(params.letterbox.options.includes(L.letterbox), `${name}: frame ${L.letterbox}`);
    for (const k of ['speed', 'look', 'move', 'name']) assert.ok(!(k in L), `${name} must not set the camera's ${k}`);
  }
  // the camera's own: a style pass, flare, its kind, the motion blur's kind; the grades the film stocks too
  assert.deepEqual(params.style.options, ['none', ...STYLE_IDS]);
  assert.ok(params.grade.options.includes('Kodachrome'));
  for (const k of ['flare', 'flareKind', 'motionBlur', 'styleAmount']) assert.ok(params[k], k);
  // the drawn styles asked for, each a pass
  for (const s of ['manga', 'anime', 'comic', 'pencil', 'charcoal', 'sumie', 'watercolour', 'oil', 'pixel', 'blueprint', 'toon', 'oldFilm', 'vhs', 'cctv', 'heatHaze', 'tiltShift']) assert.ok(STYLES[s], s);
  // each style's shader has its own branch
  for (const S of Object.values(STYLES)) {
    const m = styleMaterial(S.mode);
    assert.equal(m.defines.MODE, S.mode);
    assert.ok(m.fragmentShader.includes(`MODE == ${S.mode}`), S.name);
    m.dispose();
  }
});

test('the style settings: by the tier, the speed lines by the camera’s speed', () => {
  assert.equal(styleSettings({ style: 'none' }), null);
  assert.equal(styleSettings({}), null);
  const s = styleSettings({ style: 'manga', impact: 1 }, FILM_LOOK_TIERS.high, { speed: 30, foe: [0.4, 0.6] });
  assert.equal(s.mode, STYLES.manga.mode);
  assert.equal(s.impact, 1);
  assert.equal(s.speedLines, 1);
  assert.deepEqual(s.foe, [0.4, 0.6]);
  assert.equal(s.depth, true);
  assert.equal(styleSettings({ style: 'manga' }, FILM_LOOK_TIERS.low).depth, false, 'low: the outlines from the colour only');
  assert.equal(styleSettings({ style: 'manga' }, FILM_LOOK_TIERS.high, { speed: 2 }).speedLines, 0, 'slow: no speed lines');
  assert.equal(styleSettings({ style: 'oldFilm' }, FILM_LOOK_TIERS.high, { speed: 30 }).speedLines, 0, 'only the drawn ones have them');
});

test('the techniques: a rack focus, a dolly zoom, slow motion and ramps, wipes and irises', () => {
  const rack = [2, 40, 2, 1];
  assert.equal(rackFocus(null, 1), null);
  assert.ok(close(rackFocus(rack, 0), 2) && close(rackFocus(rack, 1), 2), 'before: near');
  assert.ok(close(rackFocus(rack, 3), 40, 0.01), 'after: far');
  const mid = rackFocus(rack, 2);
  assert.ok(mid > 2 && mid < 40 && mid < 21, `midway, in the reciprocal (${mid})`);
  // the dolly zoom: twice as far, twice the focal length (the subject the same size)
  assert.equal(dollyFocal(35, 10, 20), 70);
  assert.equal(dollyFocal(35, 10, 5), 17.5);
  assert.equal(dollyFocal(35, 10, 20, 0), 35);
  assert.equal(speedAt(null, 0.5), 1);
  assert.equal(speedAt(0.25, 0.5), 0.25);
  assert.equal(speedAt([1, 0.2], 0), 1);
  assert.ok(close(speedAt([1, 0.2], 1), 0.2));
  assert.ok(close(speedAt([1, 0.2], 0.5), 0.6));
  for (const k of ['wipe', 'iris']) assert.ok(TRANSITIONS.includes(k), k);
  assert.equal(transitionMix('wipe', 0.5, 0.25, 0.5), 0, 'left of the edge: the new picture');
  assert.equal(transitionMix('wipe', 0.5, 0.75, 0.5), 1, 'right of it: the old');
  assert.equal(transitionMix('iris', 0.5, 0.5, 0.5), 0, 'the iris opens from the middle');
  assert.equal(transitionMix('iris', 0.5, 0.02, 0.02), 1);
  assert.equal(transitionMix('iris', 0, 0.02, 0.02), 0, 'open');
  // a clip coming in with a wipe mixes as a dissolve does
  const seq = { clips: [{ camera: 'A', start: 0, dur: 4 }, { camera: 'B', start: 4, dur: 4, transition: 'wipe', tdur: 1 }] };
  const s = clipAt(seq, 4.25);
  assert.equal(s.index, 1);
  assert.ok(close(s.dissolve, 0.75));
});

test('the lens flare: the brightest lights first, the sun by its height, the ghosts along the line through the middle', () => {
  const sun = { dir: [0, 0.5, 0.87], rgb: [1, 0.9, 0.8], intensity: 2.2 };
  const L = flareLights(sun, [{ pos: [0, 0, 0], rgb: [1, 0.6, 0.3], intensity: 40, distance: 2 }, { pos: [0, 0, 0], rgb: [1, 1, 1], intensity: 40, distance: 60 }], 4);
  assert.equal(L.length, 2, 'the far lamp is too faint');
  assert.equal(L[0].kind, 'sun');
  assert.equal(flareLights({ ...sun, dir: [0, -0.3, 0.95] }, [], 4).length, 0, 'the sun under the horizon');
  assert.equal(flareLights(sun, [{ pos: [0, 0, 0], rgb: [1, 1, 1], intensity: 400, distance: 1 }], 1).length, 1, 'n at most');
  const g = ghostLayout([0.2, 0.3], 3);
  assert.equal(g.length, 3);
  // a ghost at t: on the line from the light through the middle
  for (const q of g) {
    const cross = (0.5 - 0.2) * (q.uv[1] - 0.3) - (0.5 - 0.3) * (q.uv[0] - 0.2);
    assert.ok(Math.abs(cross) < 1e-9);
  }
});

test('the tiers: one table, the costs falling from ultra to lowest', () => {
  assert.equal(TIER_SECTIONS.filmLooks, FILM_LOOK_TIERS);
  for (const L of QUALITY_LEVELS) assert.deepEqual(presetOf(QUALITY_LEVELS.indexOf(L)).filmLooks, FILM_LOOK_TIERS[L]);
  for (let i = 1; i < QUALITY_LEVELS.length; i++) {
    const a = FILM_LOOK_TIERS[QUALITY_LEVELS[i - 1]], b = FILM_LOOK_TIERS[QUALITY_LEVELS[i]];
    for (const k of ['taps', 'dof', 'motionTaps', 'flare', 'ghosts', 'inset']) assert.ok(b[k] <= a[k], `${QUALITY_LEVELS[i]}.${k}`);
  }
  assert.equal(FILM_LOOK_TIERS.lowest.dof, 0);
  assert.equal(FILM_LOOK_TIERS.lowest.motion, 'off');
});

test('Play’s view option: kept in the settings, mended when unknown', () => {
  const D = defaults();
  assert.equal(D.graphics.look, '');
  assert.equal(D.graphics.flare, false);
  const store = (o) => ({ getItem: () => JSON.stringify(o) });
  const s = load(store({ graphics: { look: 'Manga', flare: true, motionBlur: 1, dof: true } }));
  assert.equal(s.graphics.look, 'Manga');
  assert.equal(s.graphics.flare, true);
  assert.equal(s.graphics.motionBlur, true);
  assert.equal(load(store({ graphics: { look: 'Nonsense' } })).graphics.look, '');
  assert.ok(luma([1, 1, 1]) > 0.99);
});
