import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { installFakeDom } from './fakeDom.js';
import { AGENT_PRESETS, normalizeAgent } from '../src/ai/agents.js';
import { GROUP_EXAMPLE_FILES } from '../src/ai/groups.js';
import { previewWorld } from '../src/ai/groupBehaviour.js';

// No flicker (FEAT-262, the armoury and the arena, 2026-12-24: "the scene constantly flickers in the first minute"):
// with the camera and everyone held still, no figure changes his rung of the ladder (his full sculpt or his low
// meshes, the close rung), his cloth's state (painted, baked, live, far), his body (his old painted one or his bare
// one under his garments) or whether he is drawn as a figure at all more than once while what he wears comes in.

const doc = installFakeDom();
const mk = doc.createElement.bind(doc);
const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
doc.createElement = (t) => Object.assign(mk(t), t === 'canvas' ? { getContext: () => ctx } : {});
globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
globalThis.cancelAnimationFrame ??= (i) => clearTimeout(i);
const { groupRenderers, drawGroupMembers } = await import('../src/editor/groups/stage.js');
const { loadOperatorAssets, loadAnatAssets } = await import('../src/operator/rig.js');
const { lod } = await import('../src/render/lod.js');
const { faceView } = await import('../src/operator/faceAnim.js');
const CF = await import('../src/operator/clothFigure.js');
const G = await loadOperatorAssets({ lod: 'game', sync: true, distant: false });
G.lo = await loadOperatorAssets({ lod: 'low', sync: true, distant: false });
await loadAnatAssets({ lod: 'game', sync: true });
await loadAnatAssets({ lod: 'low', sync: true });
CF.prefetchAnat(loadAnatAssets, 'game');
const agents = AGENT_PRESETS.map(normalizeAgent);

/** What of a figure would show as a change on screen. */
const stateOf = (f) => [f.group.visible, f.detail, f.detail ? f.rung ?? 1 : 2, f.cloth?.mode ?? '-', f.cloth?.bare ?? '-', f.A?.lo?.clothLo ?? '-', f.cloth?.stats().live ?? 0].join('|');

test('held still, no figure changes his rung or his cloth’s state more than once (the camera at 4, 9 and 20 m)', async () => {
  const groups = GROUP_EXAMPLE_FILES.flatMap((e) => (e.file?.groups ?? []).map((g) => [e.id, g])).filter(([id, g]) => g.kind !== 'objects' && /fire-team|pike|cohort|rescue/.test(id));
  assert.ok(groups.length >= 2);
  const worst = [];
  for (const [id, grp] of groups)
    for (const D of [4, 9, 20]) {
      const scene = new THREE.Scene();
      const R = groupRenderers(scene);
      R.men.op = G;
      const W = previewWorld(grp, agents);
      const men = W.enemies ?? [];
      if (!men.length) continue;
      // the camera D m in front of the group's middle, at eye height
      const c = men.reduce((s, e) => [s[0] + e.p[0] / men.length, s[1] + e.p[1] / men.length, s[2] + e.p[2] / men.length], [0, 0, 0]);
      const cam = [c[0], c[1] + 1.6, c[2] + D];
      faceView.on = true;
      Object.assign(faceView, { x: cam[0], y: cam[1], z: cam[2], zoom: 1 });
      const seen = new Map();
      for (let k = 0; k < 240; k++) {
        lod.begin(cam);
        W.time = (W.time ?? 0) + 1 / 30;
        drawGroupMembers(R, W, 1 / 30, new THREE.Vector3(...cam));
        // (the page's frames: a worker's answer, a timer between them)
        if (k % 20 === 0) await new Promise((r) => setTimeout(r, 0));
        for (const e of men) {
          const f = R.men.pool.of(e);
          const s = f ? stateOf(f) : 'none';
          const h = seen.get(e) ?? { s, n: 0, log: [s] };
          if (h.s !== s) (h.n++, (h.s = s), h.log.push(`${k}:${s}`));
          seen.set(e, h);
        }
      }
      for (const [e, h] of seen) worst.push({ who: `${id} @${D} m: ${e.name ?? e.role ?? '?'}`, n: h.n, log: h.log.slice(0, 8).join(' → ') });
    }
  faceView.on = false;
  worst.sort((a, b) => b.n - a.n);
  for (const w of worst.slice(0, 6)) console.log(`# ${w.who}: ${w.n} changes: ${w.log}`);
  // (his first look as he comes in, then at most one change: none → a state counts as the first)
  for (const w of worst) assert.ok(w.n - 1 <= 1, `${w.who}: ${w.n} changes held still (${w.log})`);
});
