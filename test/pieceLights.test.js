// Light pieces in a rig (request 2026-12-16): a piece that is a light can be moved, switched,
// dimmed, recoloured, aimed and have its reach/cone changed over a clip.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fakeDom.js';
import {
  LIGHT_CLIPS, isLightPiece, lightPiecesOf, baseLightOf, normalizeLight, normalizeColour,
  resolveLightClip, sampleLightClip, lightFromState, lightRigDef, lightStateText, lightDefaultsForName,
} from '../src/rig/pieceLights.js';
import { resolveClip, sampleClip } from '../src/rig/pieceAnim.js';
import { dueRigEvents, normalizeRigDef } from '../src/rig/rigEvents.js';
import { OBJECT_EXAMPLES } from '../src/objects/examples.js';
import { saveDesign } from '../src/objects/library.js';
import { ModelStore } from '../src/editor/modelStore.js';
import { piecesOf } from '../src/objects/pieces.js';

installFakeDom();

async function objectPieces(id) {
  const X = OBJECT_EXAMPLES.find((e) => e.id === id);
  const S = new ModelStore();
  const mesh = X.mesh();
  const E = await saveDesign(S, mesh, { name: X.name, tags: X.tags });
  const pieces = piecesOf(E, mesh);
  return { mesh, E, pieces };
}

test('light pieces are found by name, tag or their own light state; base colours follow the name', () => {
  assert.equal(isLightPiece({ name: 'Light' }), true);
  assert.equal(isLightPiece({ name: 'Headlight L' }), true);
  assert.equal(isLightPiece({ name: 'Red Light' }), true);
  assert.equal(isLightPiece({ name: 'Lantern' }), true);
  assert.equal(isLightPiece({ name: 'Hood', tags: ['light'] }), true);
  assert.equal(isLightPiece({ name: 'Post' }), false);
  assert.equal(isLightPiece({ name: 'Glass' }), false);
  assert.equal(isLightPiece({ name: 'Box', light: { colour: '#ff0000' } }), true);
  assert.deepEqual(lightPiecesOf([{ name: 'Post' }, { name: 'Light' }, { name: 'Red Light' }]).map((p) => p.name), ['Light', 'Red Light']);
  assert.equal(baseLightOf({ name: 'Red Light' }).colour, '#ff2a1a');
  assert.equal(baseLightOf({ name: 'Green Light' }).colour, '#2aff6a');
  assert.equal(baseLightOf({ name: 'Amber Light' }).colour, '#ffae00');
  assert.equal(baseLightOf({ name: 'Headlight L' }).kind, 'directional');
  assert.equal(baseLightOf({ name: 'Lantern' }).colour, '#ffd39a');
  // own light state wins over the name defaults
  const L = baseLightOf({ name: 'Red Light', light: { colour: '#123456', intensity: 30 } });
  assert.equal(L.colour, '#123456');
  assert.equal(L.intensity, 30);
});

test('normalizeLight: colour, intensity (luminosity), range, cone, aim and on/off are clamped and defaulted', () => {
  assert.equal(normalizeColour('#ABC'), '#aabbcc');
  assert.equal(normalizeColour('red', '#ffffff'), '#ffffff');
  const L = normalizeLight({ colour: '#ff0000', intensity: 9999, range: -5, cone: 500, pan: 720, tilt: -300, on: false });
  assert.equal(L.colour, '#ff0000');
  assert.equal(L.intensity, 500);
  assert.equal(L.range, 0.1);
  assert.equal(L.cone, 160);
  assert.equal(L.pan, 360);
  assert.equal(L.tilt, -180);
  assert.equal(L.on, false);
  assert.deepEqual(lightDefaultsForName('Headlight').colour, '#fff3d6');
  assert.equal(lightStateText({ on: true, colour: '#ffd39a', power: 1.2, intensity: 19.2, range: 14 }), 'on #ffd39a ×1.20 (19.2) 14.0 m');
});

test('light clips: switch on/off, pulse, flicker, red alert, colour cycle, beacon, headlight, indicator, dim', () => {
  assert.deepEqual(Object.keys(LIGHT_CLIPS), ['switchOn', 'switchOff', 'pulse', 'flicker', 'redAlert', 'bluePower', 'greenReady', 'warmGlow', 'colourCycle', 'beacon', 'headlightOn', 'indicator', 'dim']);
  const pieces = [{ name: 'Red Light', tags: ['light'] }, { name: 'Amber Light', tags: ['light'] }, { name: 'Green Light', tags: ['light'] }, { name: 'Pole' }];
  const on = resolveLightClip('switchOn', pieces);
  assert.equal(on.tracks.length, 3, 'all three lamps');
  assert.deepEqual(on.tracks.map((t) => t.piece), ['Red Light', 'Amber Light', 'Green Light']);
  // t=0: off; middle: on and bright
  const s0 = sampleLightClip(on, 0, {}, pieces);
  assert.equal(s0['Red Light'].on, false);
  assert.equal(s0['Red Light'].intensity, 0);
  const sm = sampleLightClip(on, on.length * 0.5, {}, pieces);
  assert.equal(sm['Red Light'].on, true);
  assert.ok(sm['Red Light'].intensity > 12);
  assert.equal(sm['Red Light'].colour, '#ff2a1a', 'the red lamp stays red, using its own base colour');
  // switch off: starts on, ends off
  const off = resolveLightClip('switchOff', pieces);
  assert.equal(sampleLightClip(off, 0, {}, pieces)['Green Light'].on, true);
  assert.equal(sampleLightClip(off, off.length, {}, pieces)['Green Light'].on, false);
  // pulse: brightness goes up and back (luminosity), colour unchanged
  const pulse = resolveLightClip('pulse', pieces);
  const p0 = sampleLightClip(pulse, 0, {}, pieces)['Amber Light'];
  const pMid = sampleLightClip(pulse, pulse.length * 0.5, {}, pieces)['Amber Light'];
  const p1 = sampleLightClip(pulse, pulse.length, {}, pieces)['Amber Light'];
  assert.ok(pMid.intensity > p0.intensity && pMid.intensity > p1.intensity);
  assert.equal(pMid.colour, p0.colour);
  assert.ok(Math.abs(p0.intensity - p1.intensity) < 1e-6);
  // red alert: colour becomes red and brightness flashes
  const alert = resolveLightClip('redAlert', [{ name: 'Lamp' }]);
  const aHi = sampleLightClip(alert, alert.length * 0.5, {}, [{ name: 'Lamp' }])['Lamp'];
  const aLo = sampleLightClip(alert, 0, {}, [{ name: 'Lamp' }])['Lamp'];
  assert.equal(aHi.colour, '#ff2a1a');
  assert.ok(aHi.intensity > aLo.intensity);
  // colour cycle: red → green → blue → red
  const cycle = resolveLightClip('colourCycle', [{ name: 'Bulb' }]);
  const cols = [0, 0.33, 0.66, 1].map((u) => sampleLightClip(cycle, cycle.length * u, {}, [{ name: 'Bulb' }])['Bulb'].colour);
  assert.deepEqual(cols, ['#ff2a1a', '#2aff6a', '#2a7bff', '#ff2a1a']);
  // dim: middle is darker
  const dim = resolveLightClip('dim', [{ name: 'Light' }]);
  assert.ok(sampleLightClip(dim, dim.length * 0.5, {}, [{ name: 'Light' }])['Light'].intensity < sampleLightClip(dim, 0, {}, [{ name: 'Light' }])['Light'].intensity);
  // beam and reach can change too
  const beam = { length: 1, loop: false, tracks: [{ piece: 'Spot', keys: [{ t: 0, cone: 20, range: 5, pan: 0, tilt: 10 }, { t: 1, cone: 80, range: 30, pan: 90, tilt: 45 }] }] };
  const sb = sampleLightClip(beam, 0.5, { Spot: { colour: '#ffffff', intensity: 10, range: 5, cone: 20, pan: 0, tilt: 10 } })['Spot'];
  assert.equal(sb.cone, 50);
  assert.equal(sb.range, 17.5);
  assert.equal(sb.pan, 45);
  assert.equal(sb.tilt, 27.5);
  // no light pieces → null
  assert.equal(resolveLightClip('switchOn', [{ name: 'Post' }]), null);
});

test('a light piece can be moved and turned by the piece clips (lampSway) and given to models/light.js', () => {
  const pieces = [{ name: 'Light', tags: ['light'] }];
  const sway = resolveClip('lampSway', pieces);
  assert.ok(sway && sway.tracks.length === 1);
  assert.equal(sway.tracks[0].piece, 'Light');
  const mid = sampleClip(sway, sway.length * 0.5)['Light'];
  assert.ok(mid.rotate[0] > 0.1 && mid.move[0] > 0.01, 'the light piece swings');
  // lightFromState → the shape models/light.js build() returns
  const st = sampleLightClip(resolveLightClip('headlightOn', pieces), 0.5, {}, pieces)['Light'];
  const model = lightFromState({ name: 'Light' }, { ...st, kind: 'directional', pan: 90, tilt: 0 }, [0, 2.4, 0]);
  assert.equal(model.kind, 'directional');
  assert.equal(model.colour, '#fff3d6');
  assert.ok(model.intensity > 12);
  assert.equal(model.when, 'always');
  assert.ok(model.cone > 0 && model.cone < Math.PI);
  assert.deepEqual(model.p, [0, 2.4, 0]);
  assert.ok(Math.abs(model.dir[0] - 1) < 1e-6 && Math.abs(model.dir[1]) < 1e-6, 'pan 90° aims along +x');
  const dark = lightFromState({ name: 'Light' }, { on: false, intensity: 0 });
  assert.equal(dark.when, 'off');
  assert.equal(dark.intensity, 0);
});

test('street lamp and traffic light: light pieces are saved, base colours by name, and their rig lights work', async () => {
  const lamp = await objectPieces('props/lights/street-lamp');
  assert.deepEqual(lightPiecesOf(lamp.pieces).map((p) => p.name), ['Light']);
  assert.ok(lamp.E.tags.includes('light'));
  assert.ok(lamp.pieces.find((p) => p.name === 'Light').tags.includes('light'));
  const D = normalizeRigDef(lightRigDef('props/lights/street-lamp', lamp.pieces));
  assert.deepEqual(D, normalizeRigDef(D));
  assert.ok(D.animations.some((a) => a.clip === 'switchOn' && a.target === 'Light'));
  assert.equal(dueRigEvents(D, { keys: ['E'] })[0].animation.clip, 'switchOn');
  assert.equal(dueRigEvents(D, { signals: ['colour'] })[0].animation.clip, 'colourCycle');
  assert.ok(dueRigEvents(D, { signals: ['alert'] })[0]);
  // traffic light: three light pieces
  const traffic = await objectPieces('props/signs/traffic-light');
  assert.deepEqual(lightPiecesOf(traffic.pieces).map((p) => p.name), ['Red Light', 'Amber Light', 'Green Light']);
  assert.equal(baseLightOf(traffic.pieces.find((p) => p.name === 'Amber Light')).colour, '#ffae00');
  const all = resolveLightClip('pulse', traffic.pieces);
  assert.equal(all.tracks.length, 3);
  const mid = sampleLightClip(all, all.length * 0.5, {}, traffic.pieces);
  assert.ok(mid['Red Light'].intensity > 14 && mid['Green Light'].intensity > 12 && mid['Amber Light'].intensity > 12);
});
