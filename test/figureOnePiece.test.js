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
const { kitBare, unfitKit, HAIR_FIT, KIT_FIT_RULES } = await import('../src/operator/kitFit.js');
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
function measure(f, { skip = null } = {}) {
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
  // (his ICT head is drawn over his body's own neck: what of it lies inside the ICT neck is not seen; WP-FIT5, the
  // collar's back "through" his neck at 7-19 vertices was his body's neck cap 0-7 mm inside the ICT one. The ICT head is
  // his mesh f.ictMesh: the test had read f.ictHead.mesh, which there is none of)
  const ICT = f.ictMesh;
  const ict = ICT && visible(ICT) ? points(ICT, true) : [];
  const ig = grid(ict);
  const underIct = (x, y, z) => {
    const g = ig.near(x, y, z, 0.02);
    if (g < 0) return false;
    const q = ict[g].P, n = ict[g].N;
    return (x - q[0]) * n[0] + (y - q[1]) * n[1] + (z - q[2]) * n[2] < 0;
  };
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
    if (out > 0.003 && !underIct(x, y, z)) {
      skinOut++;
      skinMax = Math.max(skinMax, out);
      if (isFoot) feetOut++;
    }
  }
  // his kit: what hangs on him (not his weapons), against his body and clothes
  // (his body's neck inside his ICT head's is not a surface: a necklace on the ICT neck lies in it, unseen; nor the foot of
  // the ICT neck, skinned as his chest, which lies inside his chest: as the fit takes them, kitFit.json ictBones)
  const ictKit = [];
  if (ict.length) {
    const g = ICT.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, B = border(g), S2 = posed(ICT);
    for (let i = 0; i < S2.n; i++) {
      if (B[i]) continue;
      let b = 0;
      for (let k = 1; k < 4; k++) if (sw.getComponent(i, k) > sw.getComponent(i, b)) b = k;
      if (KIT_FIT_RULES.ictBones.includes(ICT.skeleton.bones[si.getComponent(i, b)]?.name)) ictKit.push({ P: [S2.P[i * 3], S2.P[i * 3 + 1], S2.P[i * 3 + 2]], N: [S2.N[i * 3], S2.N[i * 3 + 1], S2.N[i * 3 + 2]] });
    }
  }
  const surf = [...points(body).filter((p) => !underIct(p.P[0], p.P[1], p.P[2])), ...gpts, ...ictKit];
  const sg = grid(surf);
  // (his hair and beard are not kit (WP-FIT3: they were most of the 0.4–3.1 % counted inside before): measured apart)
  const kit = [], hair = [];
  f.group.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || !visible(o) || !o.geometry?.attributes?.position?.count) return;
    if (o === body || garments.includes(o) || f.lod.some(([m]) => m === o) || o === ICT) return;
    if (o.userData.cloth || WEAPON.test(o.name ?? '') || WEAPON.test(o.parent?.name ?? '') || skip?.test(o.name ?? '')) return;
    (o.userData.hair || o.geometry.attributes.aId ? hair : kit).push(o);
  });
  const inside = (meshes) => {
    let N = 0, In = 0, Max = 0, Worst = '';
    for (const m of meshes) {
      const K = posed(m);
      for (let i = 0; i < K.n; i++) {
        const x = K.P[i * 3], y = K.P[i * 3 + 1], z = K.P[i * 3 + 2];
        const g = sg.near(x, y, z, 0.04);
        N++;
        if (g < 0) continue;
        const q = surf[g];
        const d = (x - q.P[0]) * q.N[0] + (y - q.P[1]) * q.N[1] + (z - q.P[2]) * q.N[2];
        if (d < -0.01) {
          In++;
          if (-d > Max) (Max = -d), (Worst = m.name || m.parent?.name || m.geometry.type);
        }
      }
    }
    return { share: In / Math.max(1, N), max: Max, worst: Worst };
  };
  const K = inside(kit), Hr = hairInside(hair, gpts, gg);
  return { skinOut, skinMax, feet, feetOut, kitShare: K.share, kitMax: K.max, kitWorst: K.worst, kit: kit.length, hairShare: Hr.share, hairMax: Hr.max, garments: garments.length };
}

/**
 * His hanging hair and long beard against his garments (WP-FIT5): of the hair cards the fit lays on his clothes
 * (kitFit.json hair.kinds: not the shells on his scalp, face and neck, which lie on his skin: under a collar they are
 * under it, and his ICT head's scalp holds the roots of the rest), the share of vertices more than 1 cm inside a
 * garment (over its face: its nearest vertex off its open edges, the hair within 1.5 cm across its normal) and the
 * deepest. Before WP-FIT5 this was measured against his body, his garments and (none: f.ictHead.mesh) his ICT head, and
 * his ICT head itself was counted as hair (its aId): its neck in his body's and his collar, "0-1.6 %, to 3.9 cm".
 */
function hairInside(meshes, gpts, gg) {
  let N = 0, In = 0, Max = 0;
  for (const m of meshes) {
    if (!HAIR_FIT.kinds.includes(m.userData.hair)) continue;
    const K = posed(m);
    for (let i = 0; i < K.n; i++) {
      const x = K.P[i * 3], y = K.P[i * 3 + 1], z = K.P[i * 3 + 2];
      N++;
      const g = gg.near(x, y, z, 0.04);
      if (g < 0) continue;
      const q = gpts[g], dx = x - q.P[0], dy = y - q.P[1], dz = z - q.P[2];
      const d = dx * q.N[0] + dy * q.N[1] + dz * q.N[2];
      if (d < -0.01 && dx * dx + dy * dy + dz * dz - d * d < 0.015 ** 2) (In++, (Max = Math.max(Max, -d)));
    }
  }
  return { share: In / Math.max(1, N), max: Max, n: N, in: In };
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
    console.log(`# ${who}: garments ${r.garments}, skin through ${r.skinOut} (deepest ${(r.skinMax * 100).toFixed(1)} cm), feet drawn under boots ${r.feet} (${r.feetOut} through), kit ${r.kit} pieces ${(r.kitShare * 100).toFixed(2)} % inside (deepest ${(r.kitMax * 100).toFixed(1)} cm: ${r.kitWorst}), hair ${(r.hairShare * 100).toFixed(1)} % inside (deepest ${(r.hairMax * 100).toFixed(1)} cm)`);
  }
  // (FEAT-349 WP-PERSONBODY: who has no body of his own wears his seed's person's class body: heights and necks differ, within
  // the ceilings below)
  const builds = new Set([...all.values()].map(({ f }) => f.body ? `${f.stature.toFixed(3)}/${f.body.neck}` : 'none'));
  console.log(`# builds: ${[...builds].join(', ')}`);
  assert.ok(builds.size >= 3 && !builds.has('none'), `the men's own builds (${[...builds].join(', ')})`);
  for (const [who, r] of rows) {
    assert.ok(r.garments >= 2, `${who}: built from scratch, in his own clothes by patterns, not the painted soldier (${r.garments} garments)`);
    assert.equal(r.feetOut, 0, `${who}: no foot through his boots`);
    // skin and kit are guards at today's level (WP-FIT, 2026-12-24): before the cover mask 345–2736 skin
    // vertices out (to 3 cm), after it 4–896; WP-GARMENTS (A3, 2026-12-24): the joins cut too (garments.json skinMask):
    // 0–556. WP-FIT3 (2026-12-26): the sleeves draped round the bent bind-pose forearm (garments.json fall: the smock's
    // sleeve slid off it and hung 20 cm under it, its forearm's skin through by 3 cm: sniper 562 → 4, rifleman 422 → 11,
    // foot soldier 286 → 0) and the sandal's shell no longer folded over at its top (the pikeman 372 → 18): 0–18, to
    // 1.3 cm (the officer's shirt at the chest). The kit fitted to his body as drawn (operator/kitFit.js):
    // 1.1–6.5 % of its vertices inside, to 4 cm (the knife's leg strap, the rope coil, the skinned linothorax and lorica)
    // → 0–0.45 %, to 2.4 cm (the medic's leg strap); the legionary's scutum, a held prop, named and left out.
    // WP-FIT5 (2026-12-31): his ICT head (f.ictMesh) in the measure: the officer's 12 and the rifleman's 19 "through his
    // collar's back" were his body's neck cap inside the ICT neck by 0-7 mm (not seen), now left out: 0 each; left: the
    // sniper's elbow in the smock's sleeve (15, 0.6 cm) and the pikeman's neck under his collar's back (9, 1.3 cm: his
    // small build's neck outside the ICT one there; docs/engine/known-limitations.md). His hanging hair against his
    // garments (hairInside): 0 % on these short-haired men (the long hair and beard: test/hairOnCloth.test.js).
    assert.ok(r.skinOut <= 20 && r.skinMax < 0.015, `${who}: his skin not through his garments (${r.skinOut}, ${(r.skinMax * 100).toFixed(1)} cm)`);
    assert.ok(r.kitShare < 0.01 && r.kitMax < 0.03, `${who}: his kit on him (${(r.kitShare * 100).toFixed(2)} % inside, ${(r.kitMax * 100).toFixed(1)} cm: ${r.kitWorst})`);
    assert.ok(r.hairShare < 0.001 && r.hairMax < 0.03, `${who}: his hair (${(r.hairShare * 100).toFixed(2)} % inside his garments, ${(r.hairMax * 100).toFixed(1)} cm)`);
  }
  // (3) WP-FIT5: a man with no clothes by patterns has his kit fitted to his body as drawn too (operator/kitFit.js
  // kitBare, from rig.js): the fit had run only with his bare body under garments. Here his bare sculpted body with nothing
  // over it (rig.js setBare), as the Rig's sculpt or a blank person shows him
  // (the pikeman's and the horse archer's linothorax and lorica, 1.9 and 2.4 % of their vertices in his bare body to 3.9 cm
  // unfitted, WP-FIT5's measure)
  for (const [who, { f }] of [...all].filter(([w]) => /Pikeman|Horse archer/.test(w))) {
  CF.attachCloth(f, null);
  f.setBare(false, true);
  for (let k = 0; k < 6; k++) {
    await new Promise((r) => setTimeout(r, 0));
    f.update(1 / 30);
  }
  assert.ok(!f.cloth?.items?.length, 'his clothes by patterns taken off');
  assert.ok(f.kitBareFit?.pieces > 0, `his kit fitted with no garments (${JSON.stringify(f.kitBareFit)})`);
  // (his kit, not his jewellery: a neck pendant is skinned to him and not kit (kitFit.json skinned), and under a painted
  // uniform's collar it lies in it: docs/engine/known-limitations.md)
  const after = measure(f, { skip: /^jewel$/ });
  unfitKit(f);
  const before = measure(f, { skip: /^jewel$/ });
  f.kitBareKey = null;
  kitBare(f);
  console.log(`# ${who} bare, no garments (${f.A?.person?.[0] === f.A0?.person?.[0] ? 'painted' : 'bare'} body): kit ${(before.kitShare * 100).toFixed(2)} % inside (deepest ${(before.kitMax * 100).toFixed(1)} cm) unfitted, ${(after.kitShare * 100).toFixed(2)} % (${(after.kitMax * 100).toFixed(1)} cm) fitted`);
  assert.ok(before.kitShare > 0.005, `${who}: his kit in his bare body as placed (${(before.kitShare * 100).toFixed(2)} %): the case the fit is for`);
  assert.ok(after.kitShare < 0.001 && after.kitMax < 0.015, `${who}: his kit on his bare body with no garments (${(after.kitShare * 100).toFixed(2)} % inside, ${(after.kitMax * 100).toFixed(1)} cm: ${after.kitWorst})`);
  }
});
