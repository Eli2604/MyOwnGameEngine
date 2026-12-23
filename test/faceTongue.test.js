// FEAT-233 T3: the tongue and the lips' own channels (funnel, press, roll-in) for speech and for a captured face.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VISEMES, MOUTH_KEYS, EXPRESSIONS, lipTrack, mouthAt, visemesOf, faceFromArkit, arkitAt, FaceAnim } from '../src/operator/faceAnim.js';
import { FC, FID, deformHead, mouthY, tonguePoint, tongueAt, lipChannels, FACE_VERT } from '../src/operator/faceRig.js';
import { SC } from '../src/operator/sculpt.js';
import { GARMENT_UNIFORMS, GARMENT_VERT_NORMAL, GARMENT_FRAG } from '../src/operator/garment.js';

const pose = (o = {}) => ({
  A: [o.jaw ?? 0, 0, 0, o.wide ?? 0],
  B: [0, 0, 0, o.lipUp ?? 0],
  G: [0, 0, 0, 1],
  T: [o.tUp ?? 0, o.tOut ?? 0, o.funnel ?? 0, o.press ?? 0],
  R: [o.rollU ?? 0, o.rollL ?? 0, 0, 0],
});

test('visemes carry the tongue and the lips: the tip up on t, d, n, l; back on k, g; out on th; a funnel on oo; pressed on m, b, p; the lower lip in on f, v', () => {
  for (const [n, v] of Object.entries(VISEMES)) {
    for (const k of MOUTH_KEYS) assert.ok(Number.isFinite(v[k]), `${n}.${k}`);
    assert.ok(v.tUp >= 0 && v.tUp <= 1 && v.tOut >= -1 && v.tOut <= 1, n);
    for (const k of ['funnel', 'press', 'rollU', 'rollL']) assert.ok(v[k] >= 0 && v[k] <= 1, `${n}.${k}`);
  }
  assert.equal(VISEMES.rest.tUp + VISEMES.rest.tOut + VISEMES.rest.funnel + VISEMES.rest.press + VISEMES.rest.rollU + VISEMES.rest.rollL, 0);
  assert.ok(VISEMES.L.tUp > 0.9 && VISEMES.D.tUp > 0.7, 'the tip to the ridge');
  assert.ok(VISEMES.K.tOut < -0.8, 'drawn back');
  assert.ok(VISEMES.TH.tOut > 0.3, 'between the teeth');
  assert.ok(VISEMES.OO.funnel > 0.8 && VISEMES.OH.funnel > 0.3);
  assert.ok(VISEMES.MBP.press > 0.5 && VISEMES.MBP.rollU > 0 && VISEMES.MBP.rollL > 0);
  assert.ok(VISEMES.FV.rollL > 0.5 && VISEMES.FV.rollU === 0);
  assert.equal(VISEMES.AA.tUp, 0, 'an open vowel: the tongue down');
  // the letters: k, g, ck, ng the back; t, d, n the tip
  const v = (t) => visemesOf(t).map((x) => x.v);
  assert.deepEqual(v('kick'), ['K', 'IH', 'K']);
  assert.deepEqual(v('go'), ['K', 'OH']);
  assert.deepEqual(v('sing'), ['S', 'IH', 'K']);
  assert.deepEqual(v('tin'), ['D', 'IH', 'D']);
  // a track's samples: at a key its viseme's values; between keys in range
  const T = lipTrack('tell them all, look', 2), M = {};
  const at = (name) => T.keys.find((k) => k.v === name);
  mouthAt(T, at('L').t, M);
  assert.ok(Math.abs(M.tUp - 1) < 1e-9, `L: ${M.tUp}`);
  mouthAt(T, at('TH').t, M);
  assert.ok(Math.abs(M.tOut - VISEMES.TH.tOut) < 1e-9);
  mouthAt(T, at('MBP').t, M);
  assert.ok(Math.abs(M.press - VISEMES.MBP.press) < 1e-9);
  mouthAt(T, at('K').t, M);
  assert.ok(M.tOut < -0.9);
  for (let t = 0; t <= 2; t += 1 / 60) {
    mouthAt(T, t, M);
    assert.ok(M.tUp >= 0 && M.tUp <= 1 && M.tOut >= -1 && M.tOut <= 1 && M.funnel >= 0 && M.press >= 0 && M.rollU >= 0 && M.rollL >= 0);
  }
  mouthAt(T, 3, M);
  assert.equal(M.tUp + M.tOut + M.funnel + M.press + M.rollU + M.rollL, 0, 'after the line: at rest');
  // expressions: all have the lips' own (0 by default); strain and anger press them, the hoot is a funnel
  for (const [n, e] of Object.entries(EXPRESSIONS)) assert.ok(Number.isFinite(e.press) && Number.isFinite(e.funnel), n);
  assert.ok(EXPRESSIONS.anger.press > 0 && EXPRESSIONS.strain.press > 0 && EXPRESSIONS.hoot.funnel > 0.5 && EXPRESSIONS.calm.press === 0);
});

test('ARKit blendshapes → the rig: tongueOut, mouthFunnel, mouthPucker, mouthRollUpper/Lower, mouthPress, mouthClose; names left out 0, values clamped', () => {
  const P = faceFromArkit({ jawOpen: 0.4, tongueOut: 0.8, mouthFunnel: 0.6, mouthPucker: 0.9, mouthRollUpper: 0.5, mouthRollLower: 0.7, mouthPressLeft: 0.2, mouthPressRight: 0.4, mouthClose: 0.1 });
  assert.equal(P.jaw, 0.4);
  assert.equal(P.tOut, 0.8);
  assert.equal(P.tUp, 0, 'no ARKit shape raises the tip');
  assert.equal(P.funnel, 0.6);
  assert.ok(Math.abs(P.wide + 0.9) < 1e-9, 'the pucker purses');
  assert.equal(P.rollU, 0.5);
  assert.equal(P.rollL, 0.7);
  assert.ok(Math.abs(P.press - 0.3) < 1e-9, 'the press: both sides');
  assert.equal(faceFromArkit({ mouthClose: 0.9 }).press, 0.9, 'mouthClose: the lips shut whatever the jaw');
  const Z = faceFromArkit({});
  for (const k of ['jaw', 'wide', 'lipUp', 'corner', 'browIn', 'browOut', 'lidL', 'lidR', 'squint', 'gazeX', 'gazeY', 'tUp', 'tOut', 'funnel', 'press', 'rollU', 'rollL']) assert.equal(Z[k], 0, k);
  const C = faceFromArkit({ jawOpen: 3, tongueOut: -1, mouthFunnel: NaN, eyeBlinkLeft: 1, eyeWideRight: 1, mouthSmileLeft: 1, mouthSmileRight: 1, eyeLookOutLeft: 1, eyeLookInRight: 1 });
  assert.equal(C.jaw, 1);
  assert.equal(C.tOut, 0);
  assert.equal(C.funnel, 0);
  assert.equal(C.lidL, 1);
  assert.ok(C.lidR < 0 && C.lidR >= -0.3, 'wide-eyed');
  assert.ok(C.corner > 0.9 && C.wide > 0);
  assert.ok(C.gazeX > 0.3, 'both eyes to his left');
  // on a face: near, the capture is his face; further out nothing of it moves (and the tongue and lips rest)
  const F = new FaceAnim({ seed: 3 });
  F.setCapture({ jawOpen: 0.5, tongueOut: 1, mouthFunnel: 0.4, mouthRollLower: 0.6, mouthPressLeft: 1, mouthPressRight: 1 });
  F.update(1 / 60, 2);
  assert.equal(F.A[0], 0.5);
  assert.deepEqual([...F.T], [0, 1, 0.4, 1]);
  assert.deepEqual([...F.R], [0, 0.6, 0, 0]);
  F.update(1 / 60, 1);
  assert.deepEqual([...F.T, ...F.R], [0, 0, 0, 0, 0, 0, 0, 0]);
  F.update(1 / 60, 2);
  F.setCapture(null);
  F.update(1 / 60, 2);
  assert.deepEqual([...F.T, ...F.R], [0, 0, 0, 0, 0, 0, 0, 0], 'his own again: at rest, silent');
  // a track (a lip-sync track's frames): blended between frames; played on a face near, once or looped
  const frames = [{ t: 10, blendshapes: { jawOpen: 0, tongueOut: 0 } }, { t: 10.5, blendshapes: { jawOpen: 0.6, tongueOut: 1, mouthFunnel: 0.5 } }, { t: 11, blendshapes: { jawOpen: 0.2 } }];
  const o = {};
  assert.ok(Math.abs(arkitAt(frames, 0.25, o).jawOpen - 0.3) < 1e-9 && Math.abs(o.bs.tongueOut - 0.5) < 1e-9);
  assert.equal(arkitAt(frames, 0.75, o).tongueOut, 1, 'a name the next frame lacks: held');
  assert.ok(Math.abs(arkitAt(frames, 0.75, o).jawOpen - 0.4) < 1e-9);
  assert.equal(arkitAt([], 1, o).jawOpen, 0);
  const G = new FaceAnim({ seed: 4 });
  G.playCapture(frames, { loop: false });
  for (let i = 0; i < 30; i++) G.update(1 / 60, 2);
  assert.ok(Math.abs(G.A[0] - 0.6) < 0.02 && G.T[1] > 0.95, 'half a second in: its second frame');
  for (let i = 0; i < 40; i++) G.update(1 / 60, 2);
  assert.equal(G.capTrack, null, 'once: over');
  assert.equal(G.T[1], 0);
});

test('the tongue and the lips move only close up (level 2): blinking and still faces keep them at rest, at no cost', () => {
  const run = (lv) => {
    const F = new FaceAnim({ seed: 5 });
    F.speak('Tell the lads to move, look lively, and lash it all down.', 3.2);
    let up = 0, out = 0, back = 0, press = 0, funnel = 0, roll = 0, nz = 0;
    for (let i = 0; i < 180; i++) {
      F.update(1 / 60, lv);
      up = Math.max(up, F.T[0]);
      out = Math.max(out, F.T[1]);
      back = Math.min(back, F.T[1]);
      funnel = Math.max(funnel, F.T[2]);
      press = Math.max(press, F.T[3]);
      roll = Math.max(roll, F.R[0], F.R[1]);
      nz += F.T.some((x) => x !== 0) || F.R.some((x) => x !== 0) ? 1 : 0;
    }
    return { up, out, back, press, funnel, roll, nz };
  };
  const near = run(2);
  assert.ok(near.up > 0.8, `the tip up (t, l, d): ${near.up}`);
  assert.ok(near.out > 0.2, 'out on the th');
  assert.ok(near.back < -0.5, 'back on the k');
  assert.ok(near.press > 0.3 && near.roll > 0.3 && near.funnel > 0.3, 'the lips: pressed (m), rolled in (f, v), a funnel (oo)');
  for (const lv of [1, 0]) assert.equal(run(lv).nz, 0, `level ${lv}: at rest`);
  // an angry face, silent: the lips pressed near, not further out
  const F = new FaceAnim({ seed: 2 });
  F.setState('anger');
  for (let i = 0; i < 60; i++) F.update(1 / 60, 2);
  assert.ok(F.T[3] > 0.4, `anger's press: ${F.T[3]}`);
  F.update(1 / 60, 1);
  assert.equal(F.T[3], 0);
});

test('the tongue: a closed lens on the mouth\'s floor behind the lower teeth, on the full and game sculpts; up to the ridge, out past the teeth, drawn back; at rest it moves nothing', () => {
  for (const h of [0.0025, 0.003]) {
    const m = SC.polygonize('faceBare', null, h);
    const n = m.pos.length / 3, T = [];
    for (let i = 0; i < n; i++) if (m.id[i] === FID.mouth && m.uv[i * 2 + 1] > 2.5) T.push(i);
    assert.ok(T.length >= 80 && T.length <= 160, `its vertices: ${T.length}`);
    let tip = -1, top = 0, bot = 0;
    for (const i of T) {
      const x = m.pos[i * 3], y = m.pos[i * 3 + 1], z = m.pos[i * 3 + 2];
      assert.ok(Math.abs(x) < FC.TW + 1e-6 && z > FC.TZ - 1e-6 && z < 0.08, 'behind the lower teeth');
      assert.ok(y < FC.MY - 0.0032, 'under the lower teeth\'s edge');
      if (tip < 0 || z > m.pos[tip * 3 + 2]) tip = i;
      m.uv[i * 2 + 1] < 4.5 ? top++ : bot++;
      const p = [x, y, z], o = deformHead(p, FID.mouth, [m.uv[i * 2], m.uv[i * 2 + 1]], pose(), []);
      assert.ok(Math.hypot(o[0] - x, o[1] - y, o[2] - z) < 1e-9, 'at rest: unmoved');
    }
    assert.equal(top, bot, 'a top and an underside');
    // (its triangles: every one with an area; the top and the underside meet along its sides and round its tip)
    const a = tonguePoint(1, 0.5, true), b = tonguePoint(1, 0.5, false), c = tonguePoint(0.3, 1, true), d = tonguePoint(0.3, 1, false);
    assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1e-9 && Math.hypot(c[0] - d[0], c[1] - d[1], c[2] - d[2]) < 1e-9);
    const ti = (u, v, top) => {
      const p = tonguePoint(u, v, top);
      return (o) => deformHead(p, FID.mouth, [u, (top ? 3 : 5) + v], pose(o), []);
    };
    const tipTop = ti(0, 0.97, true);
    const r = tipTop({});
    // up: the tip to the ridge behind the upper teeth, with the jaw shut or a little open
    for (const jaw of [0, 0.3]) {
      const u = tipTop({ tUp: 1, jaw });
      assert.ok(u[1] > FC.MY + 0.002 && u[1] < FC.MY + 0.01, `up, jaw ${jaw}: ${((u[1] - FC.MY) * 1000).toFixed(1)} mm over the line`);
      assert.ok(u[2] < 0.0875 - 0.003, 'behind the upper teeth');
    }
    // out: past the teeth's front, narrower; back: drawn back
    const o = tipTop({ tOut: 1, jaw: 0.3 });
    assert.ok(o[2] > 0.095, `out: ${o[2]}`);
    assert.ok(Math.abs(ti(1, 0.9, true)({ tOut: 1 })[0]) < Math.abs(ti(1, 0.9, true)({})[0]), 'narrower');
    const k = tipTop({ tOut: -1 });
    assert.ok(k[2] < r[2] - 0.005, 'drawn back');
    const hump = ti(0, 0.35, true);
    assert.ok(hump({ tOut: -1 })[1] > hump({})[1] + 0.004, 'its back bunched up');
    // with the jaw: it goes down with it at rest
    assert.ok(tipTop({ jaw: 1 })[1] < r[1] - 0.005);
  }
  // the low sculpts: no tongue (the far and low faces are painted)
  const far = SC.polygonize('faceBare', null, 0.006);
  for (let i = 0; i < far.id.length; i++) assert.ok(!(far.id[i] === FID.mouth && far.uv[i * 2 + 1] > 2.5));
  assert.equal(tongueAt(0.01, 3.5, null, [1, 1, 1]), 1, 'no pose: its jaw weight 1');
});

test('the lips: a funnel forward and apart, pressed shut over an open jaw, each rolled in; none of it far from the mouth', () => {
  const m = SC.polygonize('faceBare', null, 0.003);
  const n = m.pos.length / 3;
  // the lips' middles: the skin on the mouth's line at the middle, its upper and lower copies
  let up = -1, dn = -1, lo = -1;
  for (let i = 0; i < n; i++) {
    if (m.id[i] !== 1 || m.pos[i * 3 + 2] < 0.08 || Math.abs(m.pos[i * 3]) > 0.004) continue;
    const f = m.pos[i * 3 + 1] - mouthY(m.pos[i * 3]);
    if (Math.abs(f) < 3 * FC.NUDGE) f > 0 ? (up = i) : (dn = i);
    else if (f < -0.004 && f > -0.008) lo = i;
  }
  assert.ok(up >= 0 && dn >= 0 && lo >= 0);
  const at = (i, o) => deformHead([m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]], m.id[i], [m.uv[i * 2], m.uv[i * 2 + 1]], pose(o), []);
  const u0 = at(up, {}), d0 = at(dn, {}), l0 = at(lo, {});
  // funnel: forward, the lips apart
  const uf = at(up, { funnel: 1 }), df = at(dn, { funnel: 1 });
  assert.ok(uf[2] > u0[2] + 0.003 && df[2] > d0[2] + 0.003, 'forward');
  assert.ok(uf[1] - df[1] > 0.002, `apart: ${((uf[1] - df[1]) * 1000).toFixed(1)} mm`);
  // press: with the jaw a third open, the lips meet (mouthClose)
  const gap = (o) => at(up, o)[1] - at(dn, o)[1];
  assert.ok(gap({ jaw: 0.3 }) > 0.005);
  assert.ok(gap({ jaw: 0.3, press: 1 }) < 0.0015, `pressed: ${(gap({ jaw: 0.3, press: 1 }) * 1000).toFixed(2)} mm`);
  // roll in: the lower lip back and towards the line, up to the upper teeth (f, v)
  const lr = at(lo, { rollL: 1 });
  assert.ok(lr[2] < l0[2] - 0.002 && lr[1] > l0[1] + 0.001, 'the lower lip rolled in');
  assert.ok(Math.hypot(...at(up, { rollL: 1 }).map((v, k) => v - u0[k])) < 0.001, 'the upper lip mostly unmoved');
  const ur = at(up + 0, { rollU: 1 });
  assert.ok(ur[2] < u0[2] - 0.002, 'the upper lip rolled in');
  // far from the mouth nothing moves; no channel on: the same as before
  const d = [0, 0, 0];
  lipChannels(0.05, 0.02, 0.06, 0, [0, 0, 1, 1], [1, 1, 0, 0], d);
  assert.ok(Math.hypot(...d) < 1e-5, 'the cheek by the eye unmoved');
  assert.equal(lipChannels(0, FC.MY, 0.09, 1, [1, 1, 0, 0], [0, 0, 0, 0]), null, 'the tongue\'s numbers do not move the lips');
});

test('the shader: the tongue and the lips from two more uniforms of the one program', () => {
  for (const u of ['uFT', 'uFR']) {
    assert.ok(GARMENT_UNIFORMS.includes(u), u);
    assert.ok(FACE_VERT.includes(u + '.'), `${u} in the rig`);
  }
  assert.ok(GARMENT_VERT_NORMAL.includes(`fid==${FID.mouth}&&aUV.y>2.5`), 'the tongue moved');
  assert.ok(GARMENT_VERT_NORMAL.includes('if(uFT.z+uFT.w+uFR.x+uFR.y>0.)'), 'the lips: skipped at rest');
  assert.ok(GARMENT_FRAG.includes('if(vUV.y>2.5)'), 'the tongue shaded');
  assert.ok(!/NaN|undefined/.test(FACE_VERT));
  const bal = (s, a, b) => [...s].reduce((n, c) => n + (c === a ? 1 : c === b ? -1 : 0), 0);
  assert.equal(bal(GARMENT_VERT_NORMAL, '{', '}'), 0);
  assert.equal(bal(GARMENT_VERT_NORMAL, '(', ')'), 0);
  assert.equal(bal(GARMENT_FRAG, '{', '}'), 0);
  assert.equal(bal(GARMENT_FRAG, '(', ')'), 0);
});
