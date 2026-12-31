// The tone curve (FEAT-371, WP-TONE): ACES filmic, AgX or PBR Neutral, chosen by the URL, a film look, Graphics or the
// rules' default; each curve's exposure factor keeping mid-grey where ACES puts it; both renderer paths reading it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { TONE, TONE_CURVES, toneName, resolveTone, CURVES, greyOut, midGreyFactor } from '../src/render/toneCurve.js';
import { lookNamed, LOOK_MENU, LOOK_NAMES } from '../src/cinema/filmLook.js';
import { lookSettings, cameraParams } from '../src/cinema/director.js';
import { lensView } from '../src/cinema/lens.js';
const camera = (await import('../src/models/fileModel.js')).fileModel('camera');
import { load as loadSettings, defaults as settingsDefaults, TONES } from '../src/ui/settings.js';
import { BENCH } from '../src/render/lookBench.js';
import { parseArgs, planRun, planRuns } from '../scripts/lookBench.mjs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const store = (v) => ({ getItem: () => JSON.stringify(v) });

test('the rules: three curves, ACES the default and the reference, each a three.js constant', () => {
  assert.deepEqual(TONE_CURVES, ['aces', 'agx', 'neutral']);
  assert.equal(TONE.default, 'aces');
  assert.equal(TONE.reference, 'aces');
  assert.equal(TONE.midGrey, 0.18);
  for (const c of TONE_CURVES) assert.equal(typeof THREE[TONE.curves[c].three], 'number', c);
  assert.equal(THREE[TONE.curves.aces.three], THREE.ACESFilmicToneMapping);
  assert.equal(THREE[TONE.curves.agx.three], THREE.AgXToneMapping);
  assert.equal(THREE[TONE.curves.neutral.three], THREE.NeutralToneMapping);
  assert.equal(TONE.curves.aces.exposure, 1);
});

test('the mid-grey match: each curve at its stored exposure puts 0.18 where ACES does at 1', () => {
  const want = greyOut('aces', 0.18, 1);
  assert.ok(want > 0.2 && want < 0.23, `ACES's mid-grey ${want}`);
  for (const c of TONE_CURVES) {
    const k = TONE.curves[c].exposure;
    assert.ok(Math.abs(k - midGreyFactor(c)) < 1e-3, `${c}: stored ${k}, worked out ${midGreyFactor(c)}`);
    assert.ok(Math.abs(greyOut(c, 0.18, k) - want) < 5e-4, `${c}: ${greyOut(c, 0.18, k)} against ${want}`);
  }
  // (unmatched, PBR Neutral is a stop and a half darker at mid-grey: the factor is what keeps the pictures comparable)
  assert.ok(greyOut('neutral', 0.18, 1) < want - 0.05);
  assert.ok(TONE.curves.neutral.exposure > 1.3 && TONE.curves.agx.exposure > 0.95 && TONE.curves.agx.exposure < 1.05);
});

test('the curves as three draws them: 0..1, rising, white near 1; bright orange fire yellower under ACES than AgX or Neutral', () => {
  for (const c of TONE_CURVES) {
    let last = -1;
    for (const v of [0, 0.01, 0.05, 0.18, 0.5, 1, 2, 4, 16]) {
      const o = greyOut(c, v, TONE.curves[c].exposure);
      assert.ok(o >= 0 && o <= 1 && o >= last - 1e-9, `${c} at ${v}: ${o}`);
      last = o;
    }
    assert.ok(greyOut(c, 16, TONE.curves[c].exposure) > 0.9, `${c}: a bright white near 1`);
  }
  // (the user's point, standard-techniques.md: ACES shifts bright saturated colours; fire goes yellow)
  const fire = [4, 1.2, 0.2];
  const gr = (c) => {
    const o = CURVES[c](fire, TONE.curves[c].exposure);
    return o[1] / o[0];
  };
  assert.ok(gr('aces') > gr('agx') && gr('aces') > gr('neutral'), `green over red: aces ${gr('aces')}, agx ${gr('agx')}, neutral ${gr('neutral')}`);
});

test('who chooses: the URL, then the film look, then Graphics, then the default', () => {
  assert.deepEqual(resolveTone(), { curve: 'aces', from: 'default', exposure: 1, three: 'ACESFilmicToneMapping' });
  assert.equal(resolveTone({ settings: 'auto' }).from, 'default');
  assert.equal(resolveTone({ settings: '' }).curve, 'aces');
  const s = resolveTone({ settings: 'agx' });
  assert.deepEqual([s.curve, s.from, s.exposure, s.three], ['agx', 'settings', TONE.curves.agx.exposure, 'AgXToneMapping']);
  assert.deepEqual([resolveTone({ settings: 'agx', look: 'neutral' }).curve, resolveTone({ settings: 'agx', look: 'neutral' }).from], ['neutral', 'look']);
  const u = resolveTone({ url: '?tone=agx&quality=high', look: 'neutral', settings: 'aces' });
  assert.deepEqual([u.curve, u.from], ['agx', 'url']);
  assert.equal(resolveTone({ url: new URLSearchParams('tone=NEUTRAL') }).curve, 'neutral', 'a URLSearchParams, any case');
  assert.equal(resolveTone({ url: '?tone=reinhard', settings: 'agx' }).from, 'settings', 'an unknown curve passes on');
  assert.equal(resolveTone({ look: 'default' }).from, 'default');
  assert.equal(toneName(' AgX '), 'agx');
  assert.equal(toneName('filmic'), null);
});

test('Graphics › Tone curve: auto by default, a curve kept, anything else auto', () => {
  assert.deepEqual(TONES, ['auto', 'aces', 'agx', 'neutral']);
  assert.equal(settingsDefaults().graphics.tone, 'auto');
  assert.equal(loadSettings(store({ graphics: { tone: 'neutral' } })).graphics.tone, 'neutral');
  assert.equal(loadSettings(store({ graphics: { tone: 'hable' } })).graphics.tone, 'auto');
  const menu = read('src/ui/gameMenu.js');
  assert.match(menu, /this\.select\(body, t\('g\.tone'\), G, 'tone', TONES\.map/);
  const i18n = read('src/ui/i18n.js');
  assert.equal((i18n.match(/'g\.tone':/g) ?? []).length, 2, 'English and Dutch');
  assert.match(read('src/main.js'), /view\.toneSetting = G\.tone;/);
});

test('the film looks: a Tone group, a world camera\'s tone param, the frame\'s settings carry it', () => {
  assert.equal(lookNamed('AgX tone').tone, 'agx');
  assert.equal(lookNamed('PBR Neutral tone').tone, 'neutral');
  assert.equal(lookNamed('ACES filmic tone').tone, 'aces');
  assert.ok(LOOK_MENU.some(([g, names]) => g === 'Tone' && names.length === 3));
  assert.ok(LOOK_NAMES.includes('AgX tone'));
  assert.deepEqual(camera.params.tone.options, ['default', ...TONE_CURVES]);
  assert.equal(camera.params.tone.value, 'default');
  const P = { ...cameraParams({}), ...lookNamed('AgX tone') };
  const lv = lensView({ focal: 35, canvasAspect: 16 / 9 });
  const E = { focal: 35, fstop: 2.8, focus: 5 };
  assert.equal(lookSettings(P, E, lv).settings.tone, 'agx');
  assert.equal(lookSettings({ ...P, tone: 'default' }, E, lv).settings.tone, null);
});

test('both renderer paths read it: the view puts it on the renderer each frame, the WebGPU chain is built again', async () => {
  const { View } = await import('../src/render/view.js');
  const made = [];
  const fake = (url, setting, look = null) => ({
    toneUrl: new URLSearchParams(url),
    toneSetting: setting,
    exposure: 1.5,
    tone: null,
    renderer: { toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1 },
    post: { toneChanged: () => made.push(1) },
    lookTone: () => look,
  });
  const v = fake('', 'agx');
  View.prototype.applyTone.call(v);
  assert.equal(v.renderer.toneMapping, THREE.AgXToneMapping);
  assert.ok(Math.abs(v.renderer.toneMappingExposure - 1.5 * TONE.curves.agx.exposure) < 1e-12, 'the eye\'s exposure times the curve\'s factor');
  assert.equal(made.length, 1, 'the post chain told');
  View.prototype.applyTone.call(v);
  assert.equal(made.length, 1, 'the same curve: nothing built again');
  View.prototype.setExposure.call(v, 2);
  assert.equal(v.exposure, 2);
  assert.ok(Math.abs(v.renderer.toneMappingExposure - 2 * TONE.curves.agx.exposure) < 1e-12);
  const w = fake('tone=neutral', 'agx', 'aces');
  View.prototype.applyTone.call(w);
  assert.equal(w.renderer.toneMapping, THREE.NeutralToneMapping);
  assert.equal(w.tone.from, 'url');
  const x = fake('', 'auto', 'agx');
  assert.equal(View.prototype.applyTone.call(x).from, 'look');
  // the film look's tone: a world camera's frame, else Play's view option's
  const lt = View.prototype.lookTone;
  assert.equal(lt.call({ cinema: { active: true, frameSettings: { tone: 'neutral' } } }), 'neutral');
  assert.equal(lt.call({ cinema: { active: false }, playLook: { look: 'AgX tone' }, playLookGate: () => true }), 'agx');
  assert.equal(lt.call({ cinema: { active: false }, playLook: { look: 'AgX tone' }, playLookGate: () => false }), null);
  // the sources: each frame in render(), the readers of the exposure on the eye's (not the curve's factor)
  const view = read('src/render/view.js');
  assert.match(view, /this\.cinema\.update\(dt\);\r?\n\s*this\.applyTone\(\);/);
  assert.match(view, /EYE_VIEW\.exposure = this\.exposure;/);
  assert.match(view, /flameAdapt\(white, this\.exposure\)/);
  assert.ok(!/this\.renderer\.toneMappingExposure = exposureAt/.test(view));
  // WebGL: post.js's OutputPass reads the renderer's toneMapping as it draws; WebGPU: renderOutput given it, toneChanged
  assert.match(read('src/render/post.js'), /new OutputPass\(\)/);
  const node = read('src/render/nodePost.js');
  assert.match(node, /renderOutput\(vec4\(c, 1\), this\.renderer\.toneMapping, this\.renderer\.outputColorSpace\)/);
  assert.match(node, /toneChanged\(\) \{[\s\S]*?this\.pipeline\.outputNode = this\.graph\(this\.options\);[\s\S]*?this\.pipeline\.needsUpdate = true;/);
  // the editor's stage (the Rig's close-ups): the same curve and factor
  const stage = read('src/render/stage.js');
  assert.match(stage, /this\.setTone\(\);/);
  assert.match(stage, /r\.toneMapping = THREE\[T\.three\];/);
  assert.match(stage, /r\.toneMappingExposure = STUDIO\.exposure \* T\.exposure;/);
});

test('the look bench: --tone shoots the tone set once per curve, each its own run', () => {
  assert.deepEqual(BENCH.toneSet.shots, ['feast-fire', 'rig-face', 'teaser-land', 'pasture', 'snow-far']);
  for (const id of BENCH.toneSet.shots) assert.ok(BENCH.shots.some((s) => s.id === id), id);
  const O = parseArgs(['--label', 'tone', '--tone', 'all']);
  assert.deepEqual(O.tone, TONE_CURVES);
  assert.throws(() => parseArgs(['--label', 'x', '--tone', 'filmic']), /no curve/);
  const runs = planRuns(O);
  assert.deepEqual(runs.map((r) => [r.label, r.tone]), [['tone-aces', 'aces'], ['tone-agx', 'agx'], ['tone-neutral', 'neutral']]);
  for (const r of runs) {
    // (in the rules' shot order)
    assert.deepEqual(r.todo.map((t) => t.file), BENCH.shots.filter((s) => BENCH.toneSet.shots.includes(s.id)).map((s) => `${s.id}-high.png`));
    for (const t of r.todo) {
      assert.equal(new URL(t.url).searchParams.get('tone'), r.tone);
      assert.equal(t.tone, r.tone);
    }
  }
  // (--only and --tiers over the set; no --tone: as before, no tone in the links)
  const one = planRuns(parseArgs(['--label', 'x', '--tone', 'agx', '--only', 'rig-face', '--tiers', 'high,low']));
  assert.deepEqual(one[0].todo.map((t) => t.file), ['rig-face-high.png', 'rig-face-low.png']);
  assert.ok(planRun(parseArgs(['--dry'])).every((t) => !new URL(t.url).searchParams.has('tone') && !t.tone));
  assert.equal(planRuns(parseArgs(['--dry'])).length, 1);
});
