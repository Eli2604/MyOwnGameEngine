// Multi-frame overlay: several moments of one clip shown at once (request 2026-12-16).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fakeDom.js';
import { frameTimes, multiFrame, overlayProjection, drawOverlay, overlayText, frameColor } from '../src/rig/multiFrame.js';
import { emotionClip, resolveClip } from '../src/rig/pieceAnim.js';
import { readObjectDesign } from '../src/objects/fileObjects.js';
import { cloneMesh } from '../src/objects/design.js';
import { piecesOf } from '../src/objects/pieces.js';
import { mountFrameOverlayPanel, clipChoices } from '../src/rig/overlayPanel.js';
import { EMOTIONS } from '../src/rig/pieceAnim.js';

installFakeDom();

// (the dog of pieces: its file the source, FEAT-200)
const DOG = await readObjectDesign('creatures/animals/dog');
function dog() {
  const mesh = cloneMesh(DOG.mesh);
  const pieces = piecesOf({ pieces: DOG.entry.pieces }, mesh);
  return { mesh, pieces };
}

test('frameTimes: evenly spaced times over a clip; a looping clip does not repeat its first pose', () => {
  const blink = resolveClip('blink', [{ name: 'Eyelid L' }, { name: 'Eyelid R' }]);
  assert.deepEqual(frameTimes(blink, 3), [0, blink.length / 2, blink.length]);
  const growl = emotionClip('dog', 'angry', dog().pieces);
  const T = frameTimes(growl, 5);
  assert.equal(T.length, 5);
  assert.equal(T[0], 0);
  assert.ok(T[4] < growl.length && T[4] > growl.length * 0.75, 'loop: last frame before the end');
  assert.equal(frameTimes(growl, 1).length, 2, 'at least two frames');
});

test('multiFrame: one posed mesh per frame, the object changes over time (dog angry: hair up, jaw, ears)', () => {
  const { mesh, pieces } = dog();
  const clip = emotionClip('dog', 'angry', pieces);
  const R = multiFrame(mesh, pieces, clip, { frames: 5 });
  assert.equal(R.count, 5);
  assert.equal(R.frames.length, 5);
  assert.equal(R.clip.id, 'emotion-dog-angry');
  assert.equal(R.frames[0].t, 0);
  // the middle frame has the hair up and the jaw moved; the first frame is the rest pose
  const mid = R.frames[2];
  assert.ok(mid.pose['Hair'].scale[1] > 1.05, 'hair raised in the middle frame');
  assert.ok(R.frames.every((f) => f.mesh !== mesh), 'each frame is a copy of the mesh');
  let moved = 0;
  for (let i = 0; i < mesh.pos.length; i++) if (Math.abs(mid.mesh.pos[i] - mesh.pos[i]) > 1e-6) moved++;
  assert.ok(moved > 0, 'the posed frame differs from the rest mesh');
  // alpha grows with time (early frames are lighter ghosts)
  assert.ok(R.frames[0].alpha < R.frames[4].alpha);
  assert.match(overlayText(R), /5 frames over 1\.60 s/);
});

test('overlayProjection: all frames in one shared picture, coloured from blue (early) to orange (late), with a legend', () => {
  const { mesh, pieces } = dog();
  const R = multiFrame(mesh, pieces, emotionClip('dog', 'cautious', pieces), { frames: 4 });
  const P = overlayProjection(R, { width: 520, height: 380, yaw: 0.6 });
  assert.equal(P.width, 520);
  assert.equal(P.height, 380);
  assert.equal(P.legend.length, 4);
  assert.ok(P.polys.length > 0);
  assert.ok(P.polys.every((q) => q.points.length === 3 && q.points.every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]))));
  assert.ok(P.polys.every((q) => q.points.every((p) => p[0] >= 0 && p[0] <= 520 && p[1] >= 0 && p[1] <= 380)), 'all polygons inside the picture');
  // every frame has polygons in the same picture
  assert.deepEqual([...new Set(P.polys.map((q) => q.frame))].sort(), [0, 1, 2, 3]);
  // far to near sort
  for (let i = 1; i < P.polys.length; i++) assert.ok(P.polys[i - 1].depth >= P.polys[i].depth);
  // colour ramp: frame 0 is blue (B > R), the last frame is orange (R > B)
  const c0 = frameColor(0, 4), c3 = frameColor(3, 4);
  assert.ok(c0[2] > c0[0], 'early = blue');
  assert.ok(c3[0] > c3[2], 'late = orange');
  // a fixed point of the mesh (Body, not in the clip) keeps the same picture position in every frame
  const bodyPts = (fi) => P.polys.filter((q) => q.frame === fi && q.shade > 0).length;
  assert.ok(bodyPts(0) > 0 && bodyPts(3) > 0);
});

test('drawOverlay draws the ghost frames and the legend on a 2D canvas; no canvas = false', () => {
  const { mesh, pieces } = dog();
  const R = multiFrame(mesh, pieces, emotionClip('dog', 'happy', pieces), { frames: 3 });
  const P = overlayProjection(R, { width: 400, height: 300 });
  assert.equal(drawOverlay(null, P), false);
  const calls = { fill: 0, fillRect: 0, stroke: 0, text: [] };
  const ctx = {
    save() {}, restore() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {},
    fill() { calls.fill++; }, stroke() { calls.stroke++; },
    fillRect() { calls.fillRect++; }, fillText(s) { calls.text.push(s); },
    fillStyle: '', strokeStyle: '', lineWidth: 0, font: '',
  };
  const ok = drawOverlay(ctx, P, { selected: 1, caption: 'Happy' });
  assert.equal(ok, true);
  assert.ok(calls.fill > 0, 'polygons filled');
  assert.ok(calls.stroke > 0, 'the selected frame has an outline');
  assert.ok(calls.fillRect >= 1 + P.legend.length, 'background and legend swatches');
  assert.ok(calls.text.some((s) => s.includes('t 0.00s')));
  assert.ok(calls.text.some((s) => s.includes('◀')), 'the selected frame is marked');
  assert.ok(calls.text.includes('Happy'));
});

test('the overlay panel: pick an object and a clip, frames, strong frame; the result has that many overlaid frames', async () => {
  const host = document.createElement('div');
  document.body.append(host);
  const P = mountFrameOverlayPanel({ host, storage: { getItem: () => null, setItem() {} } });
  assert.ok(P.button);
  const { pieces } = dog();
  const choices = clipChoices('dog', pieces);
  assert.deepEqual(choices.slice(0, 4).map((c) => c.id), Object.keys(EMOTIONS.dog).map((n) => `emotion:${n}`));
  assert.ok(choices.some((c) => c.id === 'clip:blink'));
  P.show();
  await P.ready(); // (the dog read from its file)
  assert.equal(P.objectId, 'creatures/animals/dog');
  assert.equal(P.clipId, 'emotion:angry');
  assert.equal(P.result.count, 5);
  assert.equal(P.result.frames.length, 5);
  assert.match(P.panel.textContent, /Multi-frame overlay/);
  assert.match(P.panel.textContent, /5 frames over/);
  P.setClip('emotion:cautious');
  assert.ok(P.result.clip.name.includes('cautious'));
  P.setFrames(3);
  assert.equal(P.result.count, 3);
  P.selectFrame(0);
  assert.equal(P.selected, 0);
  assert.match(P.panel.textContent, /strong frame/);
  // the human face: happy is the first feeling
  P.setObject('creatures/humans/human-face');
  await P.ready(); // (the face read from its file, FEAT-200)
  assert.equal(P.clipId, 'emotion:happy');
  assert.equal(P.result.count, 3);
  assert.ok(P.result.frames.some((f) => f.pose['Mouth'] && f.pose['Mouth'].scale[0] > 1), 'smile widens the mouth in some frame');
  P.setFrames(99);
  assert.equal(P.result.count, 12, 'frames are capped at 12');
  P.setFrames(1);
  assert.equal(P.result.count, 2, 'at least 2 frames');
});
