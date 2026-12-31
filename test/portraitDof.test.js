import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { DOF_RULES, DOF_TIERS, DOF_GATHER, dofTier, parseDofParams, focalFov, lensFocal, cocAt, dofSettings, eyeFocus, easeFocus, figuresIn, DofPass, StageDof } from '../src/render/depthOfField.js';
import { viewZFor } from '../src/render/tslDof.js';
import { QUALITY_LEVELS, presetOf, LIVE } from '../src/render/quality.js';
import { parseBench, benchDof } from '../src/render/lookBench.js';

// WP-PORTRAIT (FEAT-494 point 9): the depth of field outside the films: the thin lens's blur, the autofocus on the eyes,
// the tiers, the link's parameters, and the paths that share the films' gather.

const src = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const lens = (o = {}) => ({ on: true, fstop: 2, focal: 85, focus: 'auto', ...o });
const camAt = (z = 1, fov = 24) => {
  const c = new THREE.PerspectiveCamera(fov, 16 / 9, 0.05, 50);
  c.position.set(0, 1.6, z);
  c.lookAt(0, 1.6, 0);
  c.updateMatrixWorld();
  return c;
};

test('the circle of confusion: the thin lens, none at the focus, growing away from it and with the aperture opened', () => {
  const L = { focal: 85, fstop: 2, focus: 0.88, widthPx: 1920 };
  assert.ok(cocAt(0.88, L) < 1e-9);
  // (behind and in front: more the further off; an ear 8 cm behind the eyes soft, the nose's tip 2 cm ahead less so)
  assert.ok(cocAt(0.96, L) > cocAt(0.92, L) && cocAt(0.92, L) > 0);
  assert.ok(cocAt(0.8, L) > cocAt(0.86, L) && cocAt(0.86, L) > 0);
  assert.ok(cocAt(0.96, L) > 10 && cocAt(0.96, L) < 40);
  // c = f² |d − s| / (N d (s − f)) on a 36 mm sensor, in pixels of the width
  const f = 0.085, d = 1.5, s = 0.88;
  assert.ok(Math.abs(cocAt(d, L) - ((f * f * Math.abs(d - s)) / (2 * d * (s - f)) / 0.036) * 1920) < 1e-6);
  // wider open (a smaller f-number) more blur; a longer lens more; closer focus more
  assert.ok(cocAt(1.5, { ...L, fstop: 1.4 }) > cocAt(1.5, L) && cocAt(1.5, L) > cocAt(1.5, { ...L, fstop: 8 }));
  assert.ok(cocAt(1.5, { ...L, focal: 135 }) > cocAt(1.5, L));
  // far off it reaches the lens's limit: c(∞) = f² / (N (s − f))
  assert.ok(Math.abs(cocAt(1e6, L) - ((f * f) / (2 * (s - f)) / 0.036) * 1920) < 0.01);
});

test('the settings: the blur clamped to the picture, the focal length from the camera, off under a pixel', () => {
  const cam = camAt();
  const s = dofSettings({ lens: lens(), camera: cam, widthPx: 1920, tier: dofTier('high'), focus: 0.88 });
  assert.equal(s.on, true);
  assert.equal(s.focus, 0.88);
  assert.equal(s.focal, 85);
  assert.ok(Math.abs(s.maxCoc - DOF_RULES.maxCocShare * 1920) < 1e-9);
  assert.ok(s.cocScale > s.maxCoc);
  // (no focal given: the camera's own fov's, 24° vertical at 16:9 ≈ 48 mm on full frame)
  const own = dofSettings({ lens: lens({ focal: null }), camera: cam, widthPx: 1920, tier: dofTier('high'), focus: 0.88 });
  assert.ok(Math.abs(own.focal - lensFocal(cam)) < 1e-9 && own.focal > 45 && own.focal < 50);
  // (focalFov: the lens's vertical fov at the aspect, round-tripping through lensFocal)
  const c85 = new THREE.PerspectiveCamera(focalFov(85, 16 / 9), 16 / 9, 0.05, 50);
  assert.ok(Math.abs(lensFocal(c85) - 85) < 1e-6);
  // (no focus: the middle of the picture, the shader's own: focus < 0)
  assert.equal(dofSettings({ lens: lens(), camera: cam, widthPx: 1920, tier: dofTier('high'), focus: null }).focus, -1);
  // a closed-down wide lens far off: under a pixel, off
  assert.equal(dofSettings({ lens: lens({ fstop: 32, focal: 14 }), camera: cam, widthPx: 320, tier: dofTier('high'), focus: 50 }).on, false);
  // an orthographic camera: off
  assert.equal(dofSettings({ lens: lens(), camera: new THREE.OrthographicCamera(), widthPx: 1920, tier: dofTier('high'), focus: 1 }).on, false);
});

test('the tiers: off on low and lowest, half resolution on medium, full on high and ultra; the presets carry them', () => {
  assert.deepEqual(Object.keys(DOF_TIERS), QUALITY_LEVELS);
  for (const L of ['low', 'lowest']) {
    assert.equal(DOF_TIERS[L].on, false);
    assert.equal(dofSettings({ lens: lens(), camera: camAt(), widthPx: 1920, tier: presetOf(QUALITY_LEVELS.indexOf(L)).dof, focus: 0.88 }).on, false, L);
  }
  assert.equal(DOF_TIERS.medium.on, true);
  assert.equal(DOF_TIERS.medium.scale, 0.5);
  for (const L of ['high', 'ultra']) assert.equal(DOF_TIERS[L].scale, 1);
  assert.ok(DOF_TIERS.ultra.samples >= DOF_TIERS.high.samples && DOF_TIERS.high.samples >= DOF_TIERS.medium.samples);
  assert.ok(DOF_TIERS.ultra.samples <= 64, 'the gather loops 64 at most');
  assert.deepEqual(presetOf(1).dof, DOF_TIERS.high);
  assert.ok('dof' in LIVE);
  // (an unknown tier: medium's, the laptop's default)
  assert.deepEqual(dofTier(undefined), DOF_TIERS.medium);
});

test('the frame unchanged when off: the game chain\'s pass not enabled, the stage drawing plainly', () => {
  // the game's view: off unless the link asks, whatever the tier
  const p = new DofPass({ camera: camAt() }, { on: false, fstop: 2, focal: null, focus: 'auto' });
  assert.equal(p.configure(presetOf(0).dof), false);
  assert.equal(p.enabled, false);
  assert.equal(DOF_RULES.pages.game, false);
  const q = new DofPass({ camera: camAt() }, { on: true, fstop: 2, focal: null, focus: 'auto' });
  assert.equal(q.configure(presetOf(2).dof), true);
  assert.equal(q.configure(presetOf(3).dof), false, 'low: off');
  assert.equal(q.configure(presetOf(4).dof), false, 'lowest: off');
  p.dispose();
  q.dispose();
  // the stage: no settings when the lens or the tier is off, and its draw then the plain render as before
  const S = new StageDof();
  const v = { dof: lens() };
  assert.equal(S.settingsFor(v, new THREE.Scene(), camAt(), 1920, presetOf(3).dof, 1 / 60), null);
  assert.equal(S.settingsFor({ dof: lens({ on: false }) }, new THREE.Scene(), camAt(), 1920, presetOf(0).dof, 1 / 60), null);
  assert.equal(v.dofNow ?? null, null);
  S.dispose();
  const st = src('src/render/stage.js');
  assert.match(st, /const dof = this\.dofFor\(v, scene, camera, w\);/);
  assert.match(st, /if \(!\(\(v\.sss !== false \|\| dof\) && camera\.isPerspectiveCamera && this\.skinSSSDraw\(r, scene, camera, w, h, dof\)\)\) r\.render\(scene, camera\);/);
  // (the SSS's target only where its kernel or the lens asks: off, it returns false as before)
  assert.match(src('src/render/skinSSS.js'), /if \(!sss && !post\) return false;/);
  // the post chain: the pass after the firefly guard, before the bloom; configured by the tier
  const post = src('src/render/post.js');
  assert.ok(post.indexOf('composer.addPass(this.dof)') > post.indexOf('composer.addPass(this.firefly)'));
  assert.ok(post.indexOf('composer.addPass(this.dof)') < post.indexOf('composer.addPass(this.bloom)'));
  assert.match(post, /this\.dof\?\.configure\(p\.dof\)/);
});

test('autofocus: the nearest figure\'s nearer eye, along the view; eased in dioptres, snapped on a jump', () => {
  const cam = camAt(1);
  const at = (x, y, z, x2 = x - 0.06, z2 = z) => ({ eyesWorld: (a, b) => [a.set(x, y, z), b.set(x2, y, z2)] });
  // (his left eye 10 cm, his right 8 cm in front of the head's middle at z 0: the nearer 0.9 m from the camera at z 1)
  assert.ok(Math.abs(eyeFocus([at(0.03, 1.6, 0.1, -0.03, 0.08)], cam) - 0.9) < 1e-9);
  // the nearer of two figures; one behind the camera left out; along the view (to the side: its depth, not its distance)
  assert.ok(Math.abs(eyeFocus([at(0, 1.6, -2), at(0.4, 1.6, 0)], cam) - 1) < 1e-9);
  assert.ok(Math.abs(eyeFocus([at(0, 1.6, 3), at(0, 1.6, -1)], cam) - 2) < 1e-9);
  assert.equal(eyeFocus([{}, { eyesWorld: () => null }], cam), null);
  assert.equal(eyeFocus([], cam), null);
  // the figures in a scene: OperatorFigure's group's userData.figure, shown
  const sc = new THREE.Scene(), g = new THREE.Group(), h = new THREE.Group();
  g.userData.figure = at(0, 1.6, 0);
  h.userData.figure = at(0, 1.6, 0.5);
  h.visible = false;
  const wrap = new THREE.Group();
  wrap.add(g);
  sc.add(wrap, h);
  assert.deepEqual(figuresIn(sc), [g.userData.figure]);
  // eased: from none it snaps; a small change taken in steps (in dioptres), toward it and not past; a jump snapped
  assert.equal(easeFocus(null, 0.9, 1 / 60), 0.9);
  let f = 1;
  for (let i = 0; i < 6; i++) f = easeFocus(f, 0.9, 1 / 60);
  assert.ok(f < 1 && f > 0.9);
  for (let i = 0; i < 600; i++) f = easeFocus(f, 0.9, 1 / 60);
  assert.ok(Math.abs(f - 0.9) < 1e-6);
  assert.equal(easeFocus(1, 0.2, 1 / 60), 0.2);
  assert.equal(easeFocus(1, null, 1 / 60), 1);
  // the stage's view: its focus on the figure's eyes
  const S = new StageDof();
  const v = { dof: lens({ figures: () => [at(0.03, 1.6, 0.12)] }) };
  const s = S.settingsFor(v, sc, cam, 1920, presetOf(1).dof, 0);
  assert.ok(Math.abs(s.focus - 0.88) < 1e-9);
  assert.equal(v.dofNow.fstop, 2);
  // (a focus given: as given, no eyes asked)
  assert.equal(S.settingsFor({ dof: lens({ focus: 1.5 }) }, sc, cam, 1920, presetOf(1).dof, 0).focus, 1.5);
  S.dispose();
  // the figure's eyes: OperatorFigure.eyesWorld from his head bone
  assert.match(src('src/operator/rig.js'), /eyesWorld\(L = new THREE\.Vector3\(\), R = new THREE\.Vector3\(\)\) \{/);
});

test('the link: &fstop, &focal, &focus=auto|<m>, &dof=0|1', () => {
  assert.deepEqual(parseDofParams('?fstop=2&focal=85&focus=auto'), { on: true, fstop: 2, focal: 85, focus: 'auto' });
  assert.deepEqual(parseDofParams('?focus=1.5'), { on: true, fstop: DOF_RULES.defaults.fstop, focal: null, focus: 1.5 });
  assert.deepEqual(parseDofParams(''), { on: null, fstop: DOF_RULES.defaults.fstop, focal: null, focus: 'auto' });
  assert.equal(parseDofParams('?dof=0&fstop=2').on, false);
  assert.equal(parseDofParams('?dof=1').on, true);
  assert.equal(parseDofParams('?focal=85').on, null, 'a lens alone: the page decides');
  // (clamped to the rules' limits; nonsense ignored)
  assert.equal(parseDofParams('?fstop=0.1').fstop, DOF_RULES.limits.fstop[0]);
  assert.equal(parseDofParams('?fstop=abc').fstop, DOF_RULES.defaults.fstop);
  assert.equal(parseDofParams('?focus=-3').focus, 'auto');
  assert.equal(parseDofParams(new URLSearchParams('fstop=5.6')).fstop, 5.6);
});

test('the look bench: a rig shot\'s dof, off unless its list says so', () => {
  assert.equal(benchDof(null), null);
  assert.deepEqual(benchDof({ fstop: 2, focus: 'auto' }), { on: true, fstop: 2, focus: 'auto' });
  assert.deepEqual(benchDof({ on: false }), { on: false, fstop: 2.8, focus: 'auto' });
  const B = parseBench('?bench=rig-face&tier=high');
  assert.deepEqual(B.dof, { on: false, fstop: 2.8, focus: 'auto' });
  assert.equal(parseBench('?bench=rig-hands&tier=high').dof, null);
  assert.match(src('src/ui/lookBench.js'), /if \(B\.dof\) st\.setLens\?\.\(B\.dof\);/);
});

test('one gather: the films\' and the portraits\'; the WebGPU path\'s viewZ the inverse of the node\'s smoothstep', () => {
  const cine = src('src/render/cinePost.js');
  assert.match(cine, /import \{ DOF_GATHER \} from '\.\/depthOfField\.js';/);
  assert.doesNotMatch(cine, /float cocOf\(float z\)/);
  // (the films' look unchanged: cover off, the alpha as it came in; the in-focus edge kept: a tap behind no blurrier than here)
  assert.equal(DOF_GATHER.uniforms.cover.value, 0);
  assert.match(DOF_GATHER.fragmentShader, /float c = z > z0 \? min\(cs, c0\) : cs;/);
  assert.match(DOF_GATHER.fragmentShader, /if \(cover > 0\.5\) o\.a = clamp\(wnear, 0\.0, 1\.0\);/);
  const ss = (t) => t * t * (3 - 2 * t);
  for (const coc of [0, 1, 5, 11.5, 20]) {
    const z = viewZFor(coc, 20, 1);
    assert.ok(Math.abs(ss(Math.abs(z)) - Math.min(0.999, coc / 20)) < 1e-9, String(coc));
    // (behind the focus the node's far field: −viewZ − 0 > 0; in front its near field)
    assert.ok(-z >= 0 && -viewZFor(coc, 20, -1) <= 0);
  }
  const np = src('src/render/nodePost.js');
  assert.ok(np.indexOf('base = thinLensDof(base, S, this.dofU)') < np.indexOf('finiteTraa(base'), 'before the TAA');
  assert.match(src('src/render/tslSkinSSS.js'), /if \(dof\) col = thinLensDof\(col, P, this\.dofU\);/);
});
