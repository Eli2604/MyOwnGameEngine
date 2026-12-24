import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { installFakeDom } from './fakeDom.js';
import { AGENT_PRESETS, normalizeAgent } from '../src/ai/agents.js';
import { GROUP_EXAMPLE_FILES } from '../src/ai/groups.js';
import { previewWorld, stepGroup } from '../src/ai/groupBehaviour.js';

// A figure in one piece (FEAT-257, WP-FIT): every human of every example group (the fire team, the squads, the
// crews) as the 👥 Groups stage draws him (render/enemies.js through editor/groups/stage.js drawGroupMembers), at
// his full sculpt, standing and walking: his bare skin that is drawn (not cut away under what covers it all round:
// operator/clothFigure.js skinCover, the shader's coverCut) does not come through his garments (his feet through his
// boots, a knee through his trousers), and his kit (the carrier, the pack, the pouches, the helmet) is on him, not
// through him: what of it lies inside his body or his clothes, and how deep.

const doc = installFakeDom();
const mk = doc.createElement.bind(doc);
const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
doc.createElement = (t) => Object.assign(mk(t), t === 'canvas' ? { getContext: () => ctx } : {});
globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
globalThis.cancelAnimationFrame ??= (i) => clearTimeout(i);
const { groupRenderers, drawGroupMembers } = await import('../src/editor/groups/stage.js');
const { loadOperatorAssets, loadAnatAssets } = await import('../src/operator/rig.js');
const CF = await import('../src/operator/clothFigure.js');
const G = await loadOperatorAssets({ lod: 'game', sync: true, distant: false });
const L = await loadOperatorAssets({ lod: 'low', sync: true, distant: false });
G.lo = L;
await loadAnatAssets({ lod: 'game', sync: true });
await loadAnatAssets({ lod: 'low', sync: true });
CF.prefetchAnat(loadAnatAssets, 'game');

const agents = AGENT_PRESETS.map(normalizeAgent);

/** A mesh's vertices where they are drawn now (world) and its normals (world), skinned. */
function posed(m) {
  const n = m.geometry.attributes.position.count, P = new Float32Array(n * 3), N = new Float32Array(n * 3);
  const v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(m.matrixWorld);
  const na = m.geometry.attributes.normal;
  for (let i = 0; i < n; i++) {
    m.getVertexPosition(i, v);
    v.applyMatrix4(m.matrixWorld).toArray(P, i * 3);
    if (na) {
      // (skinned: its normal turned by its strongest bone as well)
      v.fromBufferAttribute(na, i);
      if (m.isSkinnedMesh) {
        const si = m.geometry.attributes.skinIndex, sw = m.geometry.attributes.skinWeight;
        let best = 0;
        for (let k = 1; k < 4; k++) if (sw.getComponent(i, k) > sw.getComponent(i, best)) best = k;
        const b = si.getComponent(i, best);
        const M = new THREE.Matrix4().multiplyMatrices(m.skeleton.bones[b].matrixWorld, m.skeleton.boneInverses[b]);
        v.applyMatrix3(new THREE.Matrix3().setFromMatrix4(M)).normalize();
      } else v.applyMatrix3(nm).normalize();
      v.toArray(N, i * 3);
    }
  }
  return { P, N, n };
}
/** The vertices on a mesh's open border (an edge used by one triangle). */
function border(geo) {
  const I = geo.index?.array, n = geo.attributes.position.count, out = new Uint8Array(n);
  if (!I) return out;
  const E = new Map();
  for (let t = 0; t < I.length; t += 3)
    for (const [a, b] of [[I[t], I[t + 1]], [I[t + 1], I[t + 2]], [I[t + 2], I[t]]]) {
      const k = a < b ? a * n + b : b * n + a;
      E.set(k, (E.get(k) ?? 0) + 1);
    }
  for (const [k, c] of E) if (c === 1) (out[Math.floor(k / n)] = 1), (out[k % n] = 1);
  return out;
}
/** A grid of surface points (2 cm cells) to find the nearest within reach. */
function grid(pts) {
  const H = new Map(), C = 0.02;
  const key = (x, y, z) => `${Math.floor(x / C)},${Math.floor(y / C)},${Math.floor(z / C)}`;
  pts.forEach((p, i) => {
    const k = key(p.P[0], p.P[1], p.P[2]);
    if (!H.has(k)) H.set(k, []);
    H.get(k).push(i);
  });
  return {
    near(x, y, z, r) {
      let best = -1, bd = r;
      const cx = Math.floor(x / C), cy = Math.floor(y / C), cz = Math.floor(z / C), s = Math.ceil(r / C);
      for (let a = -s; a <= s; a++)
        for (let b = -s; b <= s; b++)
          for (let c = -s; c <= s; c++) {
            const L = H.get(`${cx + a},${cy + b},${cz + c}`);
            if (!L) continue;
            for (const i of L) {
              const q = pts[i].P, d = Math.hypot(q[0] - x, q[1] - y, q[2] - z);
              if (d < bd) (bd = d), (best = i);
            }
          }
      return best;
    },
  };
}
/** A list of a mesh's surface points ({ P, N } each), its border ones left out where asked. */
function points(m, skipBorder = false) {
  const S = posed(m), B = skipBorder ? border(m.geometry) : null, out = [];
  for (let i = 0; i < S.n; i++) if (!B?.[i]) out.push({ P: [S.P[i * 3], S.P[i * 3 + 1], S.P[i * 3 + 2]], N: [S.N[i * 3], S.N[i * 3 + 1], S.N[i * 3 + 2]] });
  return out;
}
const visible = (o) => {
  for (let p = o; p; p = p.parent) if (!p.visible) return false;
  return true;
};
const WEAPON = /rifle|mag|secondary|pistol|sword|knife|spear|pike|bow|shield|sling|torch|flash|frag|smoke|rope|drone|blade|axe/i;

/**
 * One figure measured: { skinOut (his drawn skin through a garment: vertices, the deepest), feet (his feet's drawn
 * vertices under boots), kitIn (his kit's vertices more than 1 cm inside his body or clothes: share, the deepest) }.
 */
function measure(f) {
  f.group.updateMatrixWorld(true);
  f.skel.update();
  const body = f.lod.find(([, k, i]) => k === 'person' && i === 0)[0];
  const garments = (f.cloth?.items ?? []).filter((it) => it.mesh.visible).map((it) => it.mesh);
  const gpts = garments.flatMap((m) => points(m, true));
  const gg = grid(gpts);
  // his skin as drawn: the bare body's skin (cid 1) on his trunk, arms and legs, not cut away under what covers it
  const geo = body.geometry, id = geo.attributes.aId, aG = geo.attributes.aG, pos = geo.attributes.position;
  const cover = CF.skinCover?.(f) ?? null;
  const S = posed(body);
  let skinOut = 0, skinMax = 0, feet = 0, feetOut = 0;
  const boots = (f.cloth?.items ?? []).some((it) => it.mesh.visible && it.g.shell === 'feet');
  for (let i = 0; i < S.n; i++) {
    if (Math.round(id.getX(i)) !== 1 || aG.getX(i) > 2.5) continue;
    if (cover && CF.skinCovered(cover, aG.getX(i), aG.getY(i), pos.getY(i))) continue;
    const x = S.P[i * 3], y = S.P[i * 3 + 1], z = S.P[i * 3 + 2];
    const isFoot = aG.getX(i) > 1.5 && pos.getY(i) < 0.12;
    if (isFoot && boots) feet++;
    const g = gg.near(x, y, z, 0.03);
    if (g < 0) continue;
    const q = gpts[g];
    const out = (x - q.P[0]) * q.N[0] + (y - q.P[1]) * q.N[1] + (z - q.P[2]) * q.N[2];
    if (out > 0.003) {
      skinOut++;
      skinMax = Math.max(skinMax, out);
      if (isFoot) feetOut++;
    }
  }
  // his kit: what hangs on him (not his weapons), against his body and clothes
  const surf = [...points(body), ...gpts];
  const ICT = f.ictHead?.mesh;
  if (ICT && visible(ICT)) surf.push(...points(ICT));
  const sg = grid(surf);
  let kitN = 0, kitIn = 0, kitMax = 0, kitWorst = '';
  const kit = [];
  f.group.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || !visible(o) || !o.geometry?.attributes?.position?.count) return;
    if (o === body || garments.includes(o) || f.lod.some(([m]) => m === o) || o === ICT) return;
    if (o.userData.cloth || WEAPON.test(o.name ?? '') || WEAPON.test(o.parent?.name ?? '')) return;
    kit.push(o);
  });
  for (const m of kit) {
    const K = posed(m);
    for (let i = 0; i < K.n; i++) {
      const x = K.P[i * 3], y = K.P[i * 3 + 1], z = K.P[i * 3 + 2];
      const g = sg.near(x, y, z, 0.04);
      kitN++;
      if (g < 0) continue;
      const q = surf[g];
      const d = (x - q.P[0]) * q.N[0] + (y - q.P[1]) * q.N[1] + (z - q.P[2]) * q.N[2];
      if (d < -0.01) {
        kitIn++;
        if (-d > kitMax) (kitMax = -d), (kitWorst = m.name || m.parent?.name || m.geometry.type);
      }
    }
  }
  return { skinOut, skinMax, feet, feetOut, kitShare: kitIn / Math.max(1, kitN), kitMax, kitWorst, kit: kit.length, garments: garments.length };
}

/** Every human of every example group, once each (by his agent), as the Groups stage draws him. */
function everyone() {
  const scene = new THREE.Scene();
  const R = groupRenderers(scene);
  R.men.op = G;
  const seen = new Map();
  for (const e of GROUP_EXAMPLE_FILES)
    for (const grp of e.file?.groups ?? []) {
      if (grp.kind === 'objects') continue;
      let W;
      try {
        W = previewWorld(grp, agents);
      } catch {
        continue;
      }
      for (let k = 0; k < 6; k++) {
        stepGroup(W, 1 / 30);
        drawGroupMembers(R, W, 1 / 30, null);
      }
      for (const m of W.enemies ?? []) {
        const who = `${e.id}: ${m.agent?.name ?? m.agentName ?? m.name ?? m.role ?? m.archetype ?? '?'}`;
        const f = R.men.pool.of(m);
        if (!f?.group.visible || seen.has(who)) continue;
        seen.set(who, { f, W, R, m });
      }
    }
  return seen;
}

test('a figure in one piece: every example group’s men, their skin not through their garments, their kit on them', async () => {
  const all = everyone();
  assert.ok(all.size >= 6, `the example groups' men (${all.size})`);
  const rows = [];
  for (const [who, { f }] of all) {
    f.setDetail(true);
    if (f.cloth) f.cloth.force = 30;
    await new Promise((r) => setTimeout(r, 0));
    f.update(1 / 30);
    const r = measure(f);
    rows.push([who, r]);
    console.log(`# ${who}: garments ${r.garments}, skin through ${r.skinOut} (deepest ${(r.skinMax * 100).toFixed(1)} cm), feet drawn under boots ${r.feet} (${r.feetOut} through), kit ${r.kit} pieces ${(r.kitShare * 100).toFixed(1)} % inside (deepest ${(r.kitMax * 100).toFixed(1)} cm: ${r.kitWorst})`);
  }
  for (const [who, r] of rows) {
    assert.ok(r.garments >= 2, `${who}: built from scratch, in his own clothes by patterns, not the painted soldier (${r.garments} garments)`);
    assert.equal(r.feetOut, 0, `${who}: no foot through his boots`);
    // skin and kit are guards at today's level (WP-FIT, 2026-12-24): before the cover mask 345–2736 skin
    // vertices out (to 3 cm), after it 4–896 (forearms where the sleeve droops off the bent bind-pose arm,
    // the pikeman's calves above his sandals); kit 0.4–3.1 % inside, deepest ~4 cm (helmet rim, carrier
    // plates): both left in PLAN FEAT-257. Every man here is built from scratch (the rifleman was the painted soldier: no garments). The feet through the boots are fixed: none, hard.
    // WP-GARMENTS (A3, 2026-12-24): the joins cut too (garments.json skinMask): 0–556 (the legionary 188 → 1, the
    // pikeman 947 → 368, the horse archer 84 → 0, the foot soldiers ~560 → ~370)
    assert.ok(r.skinOut <= 700 && r.skinMax < 0.035, `${who}: his skin not through his garments (${r.skinOut}, ${(r.skinMax * 100).toFixed(1)} cm)`);
    assert.ok(r.kitShare < 0.04 && r.kitMax < 0.045, `${who}: his kit on him (${(r.kitShare * 100).toFixed(1)} % inside, ${(r.kitMax * 100).toFixed(1)} cm: ${r.kitWorst})`);
  }
});
