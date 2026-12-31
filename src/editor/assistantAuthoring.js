/**
 * The assistant's authoring tools (PLAN3 FT; editor/assistantTools.js's table, its "authoring" part): what the MCP
 * test drive (PLAN3 FR) found missing, each through the editor's own data and code, previewed and applied as one
 * undo step as the other tools are (assistantApi.js mixes these in):
 *
 *  - the face brushed (sculptFace: the sculpt mode's brushes at the face's spots: nose, cheek, jaw…; its slider
 *    presets, sim/faceSculpt.js), the groom painted spot by spot (groomBrush: sim/groom.js GroomDoc's brushes at the
 *    scalp's and the beard's spots, in the groom's own space: no figure needed);
 *  - a garment's pattern (getGarment, editGarment: sim/clothPattern.js panels, their points, edges' bulge, seams,
 *    pins, darts, the cloth and colour; the 👕 Cloth tab's edits as data);
 *  - a clip's poses keyed (getClip, keyClip: ai/customAnims.js clips: a bone's rotation at a time, keys moved,
 *    deleted, eased with hold keys; the root, the clip's length, loop, events);
 *  - an agent started from a sculpt (setAgentSculpt: ai/archetypes.js SCULPTS, his body, looks and clothes);
 *  - groups changed and deleted (editGroup, deleteGroup: ai/groups.js);
 *  - the material library (makeMaterial, deleteMaterial, assignMaterial: render/materialLibrary.js), taken by an
 *    object's material and colour, a garment's cloth, the terrain's surface.
 * showAgent (assistantStudio.js) shows a dog or an animal on the Rig's stage through showCreature here.
 */
const r2 = (v) => Math.round(v * 100) / 100;
const r3 = (v) => Math.round(v * 1000) / 1000;
const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const nextFrame = () => new Promise((r) => (globalThis.requestAnimationFrame ? requestAnimationFrame(() => r()) : setTimeout(r, 0)));
const DEG = Math.PI / 180;

/** The libraries these edit (their own undo entries); assignMaterial: an agent's garment, or the scene. */
export const AUTHORING_LIBRARY = { sculptFace: 'agents', groomBrush: 'agents', paintHair: 'agents', setHairZone: 'agents', editGarment: 'agents', setAgentSculpt: 'agents', keyClip: 'clips', editGroup: 'groups', deleteGroup: 'groups', makeMaterial: 'materials', deleteMaterial: 'materials', assignMaterial: (a) => (a?.agent ? 'agents' : null) };

function agentIn(T, a, api, kinds = null) {
  const name = a.name ?? api.ed.rigAgent;
  const i = T.lib.findIndex((q) => q.name === name);
  if (i < 0) throw new Error(name ? `No agent "${name}" (listAgents lists them; newAgent makes one).` : 'Which agent? Give his name (listAgents).');
  if (kinds && !kinds.includes(T.lib[i].kind)) throw new Error(`${name} is a ${T.lib[i].kind}: this is for a ${kinds.join(' or ')}.`);
  return { A: T.lib[i], i, name };
}

/* ------------------------------------------------------------------ the head's frame (operator/sculpt.js SC.P.H) */

// (the head sculpted turned to its aim: Euler XYZ rx -0.04, ry 0.42 at [0, 1.62, 0.01]; operator/hairGroom.js toHead)
const HEAD = (() => {
  const rx = -0.04, ry = 0.42, cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry);
  return { o: [0, 1.62, 0.01], x: [cy, sx * sy, -cx * sy], y: [0, cx, sx], z: [sy, -sx * cy, cx * cy] };
})();
export const fromHeadDir = (v) => [0, 1, 2].map((i) => v[0] * HEAD.x[i] + v[1] * HEAD.y[i] + v[2] * HEAD.z[i]);
export const fromHead = (v) => fromHeadDir(v).map((x, i) => x + HEAD.o[i]);
export const toHeadDir = (p) => [0, 1, 2].map((k) => p[0] * HEAD[['x', 'y', 'z'][k]][0] + p[1] * HEAD[['x', 'y', 'z'][k]][1] + p[2] * HEAD[['x', 'y', 'z'][k]][2]);
export const toHead = (p) => toHeadDir([p[0] - HEAD.o[0], p[1] - HEAD.o[1], p[2] - HEAD.o[2]]);
const unit = (v) => {
  const l = Math.hypot(...v) || 1;
  return v.map((x) => x / l);
};

/**
 * The face's spots (head-local m: x his left, y up, z forward) and the way a brush meets them (head-local).
 * L/R: his left and right (mirrored by x).
 */
export const FACE_SPOTS = {
  forehead: [[0, 0.07, 0.088], [0, 0, 1]],
  brow: [[0, 0.04, 0.098], [0, 0, 1]],
  browL: [[0.036, 0.042, 0.09], [0.2, 0, 1]],
  eyeL: [[0.033, 0.018, 0.088], [0.1, 0, 1]],
  underEyeL: [[0.034, -0.004, 0.09], [0.2, 0, 1]],
  noseBridge: [[0, 0.018, 0.102], [0, 0, 1]],
  nose: [[0, -0.004, 0.11], [0, 0, 1]],
  noseTip: [[0, -0.022, 0.118], [0, 0, 1]],
  nostrilL: [[0.016, -0.03, 0.104], [0.4, 0, 1]],
  cheekL: [[0.05, -0.022, 0.078], [0.6, 0, 1]],
  cheekboneL: [[0.056, 0.006, 0.074], [0.7, 0, 0.8]],
  upperLip: [[0, -0.042, 0.106], [0, 0, 1]],
  lowerLip: [[0, -0.06, 0.102], [0, 0, 1]],
  mouthCornerL: [[0.025, -0.05, 0.094], [0.4, 0, 1]],
  chin: [[0, -0.09, 0.088], [0, -0.3, 1]],
  jawL: [[0.058, -0.068, 0.04], [1, -0.2, 0.3]],
  templeL: [[0.07, 0.05, 0.045], [1, 0, 0.4]],
  earL: [[0.086, 0.005, -0.012], [1, 0, 0]],
};
for (const k of Object.keys(FACE_SPOTS)) if (k.endsWith('L')) FACE_SPOTS[k.slice(0, -1) + 'R'] = FACE_SPOTS[k].map((v) => [-v[0], v[1], v[2]]);
export const FACE_SPOT_KEYS = Object.keys(FACE_SPOTS);

/** The groom's spots: on the head's ellipsoid (the scalp: a direction from its middle) or on the face (beard, brows). */
const HEAD_E = { c: [0, 0.022, -0.016], r: [0.093, 0.112, 0.106] };
const SCALP = { top: [0, 1, 0.15], crown: [0, 0.75, -0.65], front: [0, 0.72, 0.7], hairline: [0, 0.55, 0.83], back: [0, 0.15, -1], nape: [0, -0.45, -0.9], templeL: [0.75, 0.45, 0.45], sideL: [1, 0.15, -0.05], behindEarL: [0.75, -0.1, -0.65] };
export const GROOM_SPOTS = {};
for (const [k, d] of Object.entries(SCALP)) {
  const u = unit(d);
  const p = HEAD_E.c.map((c, i) => c + u[i] * HEAD_E.r[i]);
  GROOM_SPOTS[k] = { p, n: unit(u.map((x, i) => x / HEAD_E.r[i])), region: 'scalp' };
}
Object.assign(GROOM_SPOTS, {
  browL: { p: [0.036, 0.042, 0.09], n: [0.2, 0.3, 1], region: 'brows' },
  moustache: { p: [0, -0.036, 0.106], n: [0, -0.2, 1], region: 'beard' },
  chin: { p: [0, -0.09, 0.088], n: [0, -0.4, 1], region: 'beard' },
  jawL: { p: [0.058, -0.068, 0.04], n: [1, -0.3, 0.3], region: 'beard' },
  cheekL: { p: [0.052, -0.035, 0.072], n: [0.7, 0, 0.7], region: 'beard' },
  neck: { p: [0, -0.12, 0.04], n: [0, -0.6, 0.8], region: 'beard' },
});
for (const k of Object.keys(GROOM_SPOTS)) if (k.endsWith('L')) GROOM_SPOTS[k.slice(0, -1) + 'R'] = { ...GROOM_SPOTS[k], p: [-GROOM_SPOTS[k].p[0], ...GROOM_SPOTS[k].p.slice(1)], n: [-GROOM_SPOTS[k].n[0], ...GROOM_SPOTS[k].n.slice(1)] };
export const GROOM_SPOT_KEYS = Object.keys(GROOM_SPOTS);
const COMB_DIRS = { down: [0, -1, 0], up: [0, 1, 0], back: [0, 0, -1], forward: [0, 0, 1], left: [1, 0, 0], right: [-1, 0, 0] };

/* ------------------------------------------------------------------ garments: the pattern's edits as data */

const panelI = (g, r) => {
  const P = g.panels ?? [];
  const i = typeof r === 'number' ? r : P.findIndex((p) => p.n === r);
  if (!P[i]) throw new Error(`No panel ${JSON.stringify(r)} (its panels: ${P.map((p, k) => `${k} ${p.n}`).join(', ')}).`);
  return i;
};
const edgeI = (p, r) => {
  const i = typeof r === 'number' ? r : p.e.indexOf(r);
  if (i < 0 || i >= p.pts.length) throw new Error(`No edge ${JSON.stringify(r)} on panel ${p.n} (its edges: ${p.e.map((e, k) => `${k} ${e}`).join(', ')}).`);
  return i;
};
/** A point inserted after point e (the edge e split: its seams on the first half, the later edges renumbered). */
function insertAfter(g, pi, e, pts, labels) {
  const p = g.panels[pi];
  const n = pts.length;
  p.pts.splice(e + 1, 0, ...pts);
  p.e.splice(e + 1, 0, ...labels);
  p.pin = p.pin.map((x) => (x > e ? x + n : x));
  g.seams = g.seams.map(([a, ea, b, eb]) => [a, a === pi && ea > e ? ea + n : ea, b, b === pi && eb > e ? eb + n : eb]);
}

/* ------------------------------------------------------------------ reads and views */

export const authoringMethods = {
  async getGarment({ name, garment }) {
    const { ensureLibrary } = await import('../ai/agents.js');
    const P = await import('../sim/clothPattern.js');
    const A = ensureLibrary(this.o.storage).find((q) => q.name === (name ?? this.ed.rigAgent));
    if (!A) throw new Error(`No agent "${name}" (listAgents).`);
    const C = P.normalizeCloth(A.looks?.cloth);
    const list = C?.g ?? [];
    if (garment === undefined) return { agent: A.name, garments: list.map((g, i) => ({ index: i, template: g.t, name: g.n, material: g.mat, colour: g.col, print: g.print, layer: g.layer, panels: g.panels?.length ?? 0, seams: g.seams?.length ?? 0, ...(g.shell ? { shell: g.shell } : {}) })), templates: P.CLOTH_TEMPLATE_KEYS, cloths: P.CLOTH_MATERIAL_KEYS, prints: P.PRINTS };
    const gi = typeof garment === 'number' ? garment : list.findIndex((g) => g.n === garment || g.t === garment);
    const g = list[gi];
    if (!g) throw new Error(`No garment ${JSON.stringify(garment)} (${list.map((q, i) => `${i} ${q.n}`).join(', ') || 'he wears none: dressAgent'}).`);
    return {
      agent: A.name,
      index: gi,
      template: g.t,
      name: g.n,
      material: g.mat,
      colour: g.col,
      colour2: g.col2,
      print: g.print,
      ease: g.ease,
      thick: g.thick,
      layer: g.layer,
      ...(g.shell ? { shell: g.shell, h: g.h } : {}),
      panels: (g.panels ?? []).map((p, i) => ({ index: i, name: p.n, part: p.part, at: r3(p.at), y: p.y, points: p.pts.map(([u, v, b]) => [r3(u), r3(v), b]), edges: p.e.map((e, k) => ({ index: k, label: e, length: r3(P.edgeLength(p, k)), bulge: p.pts[k][2], pinned: p.pin.includes(k), sewn: P.seamsOf(g, i, k).length > 0 })), live: p.live, area: r3(P.panelArea(p)) })),
      seams: (g.seams ?? []).map(([a, ea, b, eb]) => ({ from: { panel: g.panels[a].n, edge: g.panels[a].e[ea] }, to: { panel: g.panels[b].n, edge: g.panels[b].e[eb] }, raw: [a, ea, b, eb] })),
    };
  },
  async getClip({ clip }) {
    const { loadCustom } = await import('../ai/customAnims.js');
    const lib = loadCustom(this.o.storage);
    const c = lib.clips[clip] ?? Object.values(lib.clips).find((q) => q.name === clip || q.label === clip);
    if (!c) throw new Error(`No clip of your own "${clip}" (listClips: the own ones; makeClip makes one from a built-in).`);
    const L = c.length;
    const deg = (k) => [r3(k[0] * L), ...k.slice(1, 4).map((v) => Math.round((v / DEG) * 10) / 10)];
    return {
      id: c.id,
      name: c.name,
      label: c.label,
      group: c.group,
      base: c.base,
      length: L,
      loop: c.loop,
      blendIn: c.blendIn,
      blendOut: c.blendOut,
      bones: Object.fromEntries(Object.entries(c.bones).map(([b, B]) => [b, { amp: B.amp, keys: B.keys.map(deg) }])),
      root: c.root.map((k) => [r3(k[0] * L), ...k.slice(1, 4).map(r3), ...k.slice(4, 7).map((v) => Math.round((v / DEG) * 10) / 10)]),
      events: c.events.map((e) => ({ ...e, t: r3(e.u * L) })),
      // (WP-EMOKEYS: his face's emotion keys, at their times)
      ...(c.emotions?.length ? { emotions: c.emotions.map(({ u, ...k }) => ({ t: r3(u * L), ...k })) } : {}),
      keys: 'bones: [t (s), x°, y°, z°] over the base pose; root: [t, x, y, z (m), rx°, ry°, rz°]',
    };
  },
  /** A dog or an animal on the Rig's stage (its stand-in, rig/groomPanel.js), framed from its side. */
  async showCreature(A, a = {}) {
    const ed = this.ed;
    const st = await this.rigStage(true);
    if (!st.showCreature) throw new Error('The Rig’s stage cannot show a creature here.');
    try {
      this.creature?.close?.();
    } catch {
      /* (gone already) */
    }
    globalThis.window?.rigSculpt?.close?.();
    // (the blueprint view of a creature too: the stage's style, as showAgent's humans)
    st.setBlueprint?.(a.view === 'blueprint');
    this.creature = await st.showCreature(clone(A));
    if (!this.creature) throw new Error(`The Rig could not show ${A.name}.`);
    for (let k = 0; k < 3; k++) await nextFrame();
    const F = this.creature.figure?.();
    let tris = 0, meshes = 0;
    F?.root?.traverse?.((m) => {
      if (!m.isMesh || m.visible === false || !m.geometry) return;
      meshes++;
      tris += (m.geometry.index?.count ?? m.geometry.attributes.position?.count ?? 0) / 3;
    });
    if (a.turn) {
      const c = st.controls?.target, p = st.camera?.position;
      if (c && p) {
        const dx = p.x - c.x, dz = p.z - c.z, t = a.turn * DEG;
        p.x = c.x + dx * Math.cos(t) - dz * Math.sin(t);
        p.z = c.z + dx * Math.sin(t) + dz * Math.cos(t);
        st.camera.lookAt(c);
      }
    }
    void ed;
    return { agent: A.name, kind: A.kind, ...(A.dog ? { breed: A.dog.breed } : {}), ...(A.animal ? { species: A.animal.species } : {}), view: a.view === 'blueprint' ? 'blueprint' : 'figure', triangles: Math.round(tris), meshes, note: 'Its stand-in on the Rig’s stage, groomed as kept (screenshot to see it; showAgent another closes it).' };
  },
};

/* ------------------------------------------------------------------ edits */

export const authoringPlans = {
  async sculptFace(a, T) {
    const { normalizeAgent } = await import('../ai/agents.js');
    const { normalizeBody } = await import('../sim/body.js');
    const { A, i, name } = agentIn(T, a, this, ['human']);
    const words = [];
    let next = A;
    if (a.preset) {
      const F = await import('../sim/faceSculpt.js');
      if (!F.FACE_PRESET_KEYS.includes(a.preset)) throw new Error(`No face preset "${a.preset}" (${F.FACE_PRESET_KEYS.join(', ')}).`);
      next = normalizeAgent({ ...next, looks: { ...(next.looks ?? {}), face: F.applyFacePreset(clone(next.looks?.face ?? {}), a.preset) } });
      words.push(`the face preset ${a.preset}`);
    }
    // (a teeth set, people/body/teethSet.js: the face names it, its strip sliders and missing teeth cleared)
    if (a.teeth) {
      const TS = await import('../people/body/teethSet.js');
      const id = TS.teethSetId(a.teeth);
      if (!id || !(await TS.loadTeethSet(id))?.found) throw new Error(`No teeth set "${a.teeth}" (${TS.TEETH_SET_IDS.map((x) => x.split('/').pop()).join(', ')}).`);
      const { teethShade: _s, teethSize: _z, teethGap: _g, missing: _m, ...f } = next.looks?.face ?? {};
      next = normalizeAgent({ ...next, looks: { ...(next.looks ?? {}), face: { ...f, teeth: id } } });
      words.push(`the teeth set ${id}`);
    }
    // (a tongue set, FEAT-233 T9, people/body/tongueSet.js: the face names it)
    if (a.tongue) {
      const TS = await import('../people/body/tongueSet.js');
      const id = TS.tongueSetId(a.tongue);
      if (!id || !(await TS.loadTongueSet(id))?.found) throw new Error(`No tongue set "${a.tongue}" (${TS.TONGUE_SET_IDS.map((x) => x.split('/').pop()).join(', ')}).`);
      next = normalizeAgent({ ...next, looks: { ...(next.looks ?? {}), face: { ...(next.looks?.face ?? {}), tongue: id } } });
      words.push(`the tongue set ${id}`);
    }
    const asked = a.strokes ?? [];
    for (const s of asked) if (!FACE_SPOTS[s.at]) throw new Error(`No face spot "${s.at}" (${FACE_SPOT_KEYS.join(', ')}).`);
    // (mirrored by the face's own spots: the head is sculpted turned, its middle not the figure's x = 0)
    const other = (k) => (/L$/.test(k) ? k.slice(0, -1) + 'R' : /R$/.test(k) ? k.slice(0, -1) + 'L' : null);
    const strokes = a.symmetry === false ? asked : asked.flatMap((s) => (other(s.at) && FACE_SPOTS[other(s.at)] ? [s, { ...s, at: other(s.at), offset: s.offset ? [-s.offset[0], s.offset[1], s.offset[2]] : undefined, along: s.along ? [-s.along[0], s.along[1], s.along[2]] : undefined }] : [s]));
    if (!strokes.length && !a.preset && !a.teeth && !a.tongue) throw new Error('Give strokes (a brush at a spot of the face), a preset, a teeth or a tongue set.');
    words.push(...asked.map((s) => `${s.brush} at ${s.at}${(s.dabs ?? 1) > 1 ? ` ×${s.dabs}` : ''}`));
    if (!strokes.length || !T.live) {
      T.lib[i] = next;
      return { summary: `${name}’s face: ${words.join(', ')}${strokes.length && a.symmetry !== false ? ', mirrored' : ''}${strokes.length && !T.live ? ' (the brushes are done on his figure in the sculpt mode when applied)' : ''}` };
    }
    // the brushes: on his figure in the sculpt mode (as sculptBody), aimed at the face's spots in the head's frame
    const st = await this.rigStage(false);
    if (this.ed.rigAgent !== name || this.ed.mode !== 'rig') await this.ed.selectAgent(name);
    for (let k = 0; k < 40 && st.selected?.name !== name; k++) await nextFrame();
    if (next !== A) T.lib[i] = next;
    const SC = globalThis.window?.rigSculpt ?? st.openSculpt();
    if (!SC) throw new Error('The sculpt mode did not open (the Rig on a human?).');
    await SC.ready;
    for (let k = 0; k < 600 && SC.waiting; k++) await nextFrame();
    const S = SC.api;
    const fig = st.selected.fig;
    fig.group.updateMatrixWorld(true);
    const M = fig.group.matrixWorld.elements;
    const toWorld = (p, w = 1) => [0, 1, 2].map((r) => M[r] * p[0] + M[4 + r] * p[1] + M[8 + r] * p[2] + (w ? M[12 + r] : 0));
    let hits = 0, missed = 0, off = 0;
    for (const s of strokes) {
      const [h0, d0] = FACE_SPOTS[s.at];
      const brush = { kind: s.brush, radius: s.radius ?? 0.012, strength: s.strength ?? 0.4, falloff: 'smooth', mirror: false };
      const n = s.dabs ?? 1;
      S.begin();
      for (let k = 0; k < n; k++) {
        const u = n > 1 ? k / (n - 1) - 0.5 : 0;
        const along = s.along ?? [0, 0, 0];
        const want = h0.map((v, j) => v + (s.offset?.[j] ?? 0) + along[j] * u);
        const dir = unit(fromHeadDir(d0));
        // (the ray aimed again till it meets the spot: the bind pose's head and the stage's are near, not the same)
        let aim = fromHead(want), h = null;
        for (let it = 0; it < 5; it++) {
          const o = toWorld(aim.map((v, j) => v + dir[j] * 0.25));
          const dw = unit(toWorld(dir.map((v) => -v), 0));
          h = S.pick(o, dw);
          if (!h) break;
          const got = toHead(h.p);
          const err = want.map((v, j) => v - got[j]);
          const dh = toHeadDir(dir);
          const along2 = err[0] * dh[0] + err[1] * dh[1] + err[2] * dh[2];
          const side = err.map((v, j) => v - along2 * dh[j]);
          if (Math.hypot(...side) < 0.003) break;
          aim = aim.map((v, j) => v + fromHeadDir(side)[j]);
        }
        if (!h) {
          missed++;
          continue;
        }
        const got = toHead(h.p);
        if (Math.hypot(got[0] - want[0], got[1] - want[1]) > 0.02) off++;
        S.stroke(brush, h);
        hits++;
      }
      S.end();
    }
    if (!hits) throw new Error('No stroke met his face.');
    const B = normalizeBody({ ...(next.body ?? {}), sculpt: S.body().sculpt });
    this.keepSculpt = next === A;
    T.lib[i] = normalizeAgent({ ...next, body: B });
    return { summary: `${name}’s face: ${words.join(', ')} (${hits} dab${hits > 1 ? 's' : ''}${missed ? `, ${missed} missed` : ''}${off ? `, ${off} off their spot` : ''})`, result: { dabs: hits, missed, off } };
  },
  async groomBrush(a, T) {
    const { normalizeAgent } = await import('../ai/agents.js');
    const G = await import('../sim/groom.js');
    const { A, i, name } = agentIn(T, a, this, ['human']);
    const g0 = G.normalizeGroom(A.looks?.groom ?? { v: 1 }, 'human') ?? { v: 1 };
    const h = g0.h ?? G.HUMAN_CELL;
    const doc = G.GroomDoc.decode(g0.cells ?? '', h);
    const mirror = (hit) => {
      const q = toHead(hit.p);
      const m = (v) => fromHeadDir(((x) => [-x[0], x[1], x[2]])(toHeadDir(v)));
      return { ...hit, p: fromHead([-q[0], q[1], q[2]]), n: m(hit.n), ...(hit.d ? { d: m(hit.d) } : {}) };
    };
    let cells = 0;
    const words = [];
    for (const s of a.strokes) {
      if (!G.GROOM_BRUSH_KEYS.includes(s.brush)) throw new Error(`No groom brush "${s.brush}" (${G.GROOM_BRUSH_KEYS.join(', ')}).`);
      const spot = s.point ? { p: s.point, n: unit(s.point.map((v, j) => v - HEAD_E.c[j])) } : GROOM_SPOTS[s.at];
      if (!spot) throw new Error(`No groom spot "${s.at}" (${GROOM_SPOT_KEYS.join(', ')}; or point: head-local [x, y, z] m).`);
      if (s.brush === 'paint' && !/^#[0-9a-f]{6}$/i.test(s.colour ?? '')) throw new Error('paint: its colour (#rrggbb).');
      const dirH = typeof s.direction === 'string' ? COMB_DIRS[s.direction] : s.direction;
      if (s.brush === 'comb' && !dirH) throw new Error(`comb: its direction (${Object.keys(COMB_DIRS).join(', ')}, or head-local [x, y, z]).`);
      const brush = { kind: s.brush, radius: s.radius ?? 0.035, strength: s.strength ?? 0.6, falloff: s.falloff ?? 'smooth', colour: s.colour, mirror: a.symmetry !== false && Math.abs(spot.p[0]) > 1e-6 };
      const n = s.dabs ?? 1;
      doc.begin();
      let c = 0;
      for (let k = 0; k < n; k++) {
        // (dabs along the stroke: a few cm each way on the surface, or along the comb's way)
        const u = n > 1 ? k / (n - 1) - 0.5 : 0;
        const way = s.along ?? (dirH ? dirH.map((v) => v * 0.06) : [0, 0, 0]);
        const ph = spot.p.map((v, j) => v + way[j] * u);
        const hit = { p: fromHead(ph), n: unit(fromHeadDir(spot.n)), ...(dirH ? { d: unit(fromHeadDir(dirH)) } : {}) };
        c += doc.dab(brush, hit, mirror);
      }
      doc.end();
      cells += c;
      words.push(`${s.brush} at ${s.at ?? 'a point'}${s.brush === 'paint' ? ` ${s.colour}` : ''}${s.brush === 'comb' ? ` ${typeof s.direction === 'string' ? s.direction : 'that way'}` : ''}${n > 1 ? ` ×${n}` : ''}`);
    }
    if (!cells) throw new Error('No hair met the brushes (a point off his head?).');
    const groom = G.normalizeGroom({ ...g0, v: 1, cells: doc.encode(), h }, 'human');
    T.lib[i] = normalizeAgent({ ...A, looks: { ...(A.looks ?? {}), groom } });
    return { summary: `${name}’s groom: ${words.join(', ')}${a.symmetry !== false ? ', mirrored' : ''} (${cells} cells, ${doc.size} painted in all)`, result: { cells, painted: doc.size } };
  },
  // (FEAT-417, WP-HAIRZONE1: where hair grows, painted per zone (sim/hairMask.js); data only, drawn from stage 2 on)
  async paintHair(a, T) {
    const { normalizeAgent } = await import('../ai/agents.js');
    const G = await import('../sim/groom.js');
    const H = await import('../sim/hairMask.js');
    const { A, i, name } = agentIn(T, a, this, ['human']);
    let g = G.normalizeGroom(A.looks?.groom ?? { v: 1 }, 'human') ?? { v: 1 };
    const R = H.HAIR_MASK;
    const frameOfBase = (b) => R.bases[b]?.frame ?? 'head';
    let cells = 0;
    const words = [], zones = new Set();
    for (const s of a.strokes) {
      const op = s.erase ? 'erase' : s.shave ? 'shave' : 'grow';
      const strength = s.strength ?? 1;
      const P = s.at && H.HAIR_PRESETS[s.at] ? H.presetStrokes(s.at, { op: s.erase || s.shave ? op : null, strength }) : null;
      const spot = !P && s.at ? GROOM_SPOTS[s.at] : null;
      if (s.at && !P && !spot) throw new Error(`No hair preset or spot "${s.at}" (presets: ${H.HAIR_PRESET_KEYS.join(', ')}; spots: ${GROOM_SPOT_KEYS.join(', ')}).`);
      if (!P && !spot && !s.point) throw new Error('Each stroke: at (a preset or a spot) or point.');
      const zone = a.zone ?? P?.zone ?? spot?.region;
      if (!zone) throw new Error('zone: which zone a point paints (listLooks hairZones).');
      const have = g.zones?.[zone];
      const base = R.builtIn[zone] ?? have?.base ?? P?.base ?? (spot ? spot.region : 'beard');
      if (P && frameOfBase(P.base) !== frameOfBase(base)) throw new Error(`The preset ${s.at} is for a ${P.base} zone (${frameOfBase(P.base)} frame); ${zone} is a ${base} zone.`);
      if (spot && frameOfBase(base) !== 'head') throw new Error(`${s.at} is a spot on the head; ${zone} is on the body: a preset (chest, armL…) or a point in the bind pose.`);
      let strokes, mirror;
      if (P) {
        strokes = P.strokes.map((q) => ({ ...q, ...(s.falloff ? { falloff: s.falloff } : {}) }));
        mirror = P.mirror && a.symmetry !== false;
      } else {
        const p = spot ? spot.p : s.point;
        const pts = s.along ? [p, p.map((v, j) => v + s.along[j])] : [p];
        strokes = [{ pts, ...(spot ? { n: spot.n } : {}), r: s.radius ?? R.brush.radius[frameOfBase(base)], strength, falloff: s.falloff ?? 'smooth', op }];
        mirror = a.symmetry !== false && Math.abs(p[0]) > 1e-6;
      }
      const r = H.paintZone(g, zone, strokes, { mirror, base, props: !have && P?.props ? P.props : null, preset: !have && P && !R.builtIn[zone] ? s.at : null });
      g = r.groom;
      cells += r.cells;
      zones.add(zone);
      words.push(`${op === 'grow' ? 'grown' : op === 'shave' ? 'shaved' : 'erased'} at ${s.at ?? 'a point'}${s.along ? ' along a line' : ''} (${zone})`);
    }
    if (!cells) throw new Error('Nothing changed (already so, or a point off his skin’s zone?).');
    const groom = G.normalizeGroom(g, 'human');
    T.lib[i] = normalizeAgent({ ...A, looks: { ...(A.looks ?? {}), groom } });
    const painted = Object.fromEntries([...zones].map((z) => [z, H.zoneMask(groom?.zones?.[z])?.size ?? 0]));
    return { summary: `${name}’s hair zones: ${words.join(', ')}${a.symmetry !== false ? ', mirrored' : ''} (${cells} cells; drawn from the zones’ next stage)`, result: { cells, painted } };
  },
  async setHairZone(a, T) {
    const { normalizeAgent } = await import('../ai/agents.js');
    const G = await import('../sim/groom.js');
    const H = await import('../sim/hairMask.js');
    const { A, i, name } = agentIn(T, a, this, ['human']);
    const g0 = G.normalizeGroom(A.looks?.groom ?? { v: 1 }, 'human') ?? { v: 1 };
    const R = H.HAIR_MASK;
    const props = a.props ?? {};
    const keys = [...H.ZONE_PROPS, 'root', 'tip', 'flow'];
    const bad = Object.keys(props).filter((k) => !keys.includes(k));
    if (bad.length) throw new Error(`props: ${bad.join(', ')} (a zone’s: ${keys.join(', ')}).`);
    // (WP-FURBRUSH, the user's 693, 698: a built-in scalp, brows or beard has the same properties as a zone of his own: its length,
    // density, clump, curl, lie and colours go into its groom region, its thickness and root darkness into its zone)
    const builtIn = R.builtInRegion.includes(a.zone);
    let g1 = g0, zoneProps = props;
    if (builtIn && Object.keys(props).length) {
      const wrong = Object.keys(props).filter((k) => k === 'turn' || k === 'flow');
      if (wrong.length) throw new Error(`${a.zone} has no ${wrong.join(', ')} (a body zone’s turn, a beard zone of his own’s flow).`);
      const reg = { ...(g0.regions?.[a.zone] ?? {}) };
      zoneProps = {};
      for (const [k, v] of Object.entries(props)) {
        if (H.BUILT_IN_LOOK.includes(k)) zoneProps[k] = v;
        else if (v === null) delete reg[k];
        else reg[k] = v;
      }
      g1 = { ...g0, regions: { ...(g0.regions ?? {}), [a.zone]: reg } };
    }
    if ((a.remove || a.clear) && !g0.zones?.[a.zone]) throw new Error(`${name} has no hair zone "${a.zone}"${g0.zones ? ` (${Object.keys(g0.zones).join(', ')})` : ''}.`);
    const g = builtIn && !Object.keys(zoneProps).length && !a.clear && !a.remove && !a.label ? g1 : H.setZone(g1, a.zone, { base: a.base, label: a.label, props: zoneProps, clear: a.clear, remove: a.remove });
    const groom = G.normalizeGroom(g, 'human');
    T.lib[i] = normalizeAgent({ ...A, looks: { ...(A.looks ?? {}), groom } });
    const z = groom?.zones?.[a.zone] ?? null;
    const what = a.remove ? 'removed' : [a.clear ? 'its painting cleared' : '', Object.keys(props).length ? `set ${Object.keys(props).join(', ')}` : '', !A.looks?.groom?.zones?.[a.zone] ? 'made' : ''].filter(Boolean).join(', ') || 'unchanged';
    return { summary: `${name}’s hair zone ${a.zone}: ${what}`, result: { zone: a.zone, ...(z ? { fields: { ...z, mask: z.mask ? `${z.mask.length} chars` : undefined } } : {}) } };
  },
  async editGarment(a, T) {
    const { normalizeAgent } = await import('../ai/agents.js');
    const P = await import('../sim/clothPattern.js');
    const { A, i, name } = agentIn(T, a, this, ['human']);
    const C = P.normalizeCloth(A.looks?.cloth) ?? { v: 1, g: [] };
    const gi = typeof a.garment === 'number' ? a.garment : C.g.findIndex((g) => g.n === a.garment || g.t === a.garment);
    const g = C.g[gi];
    if (!g) throw new Error(`No garment ${JSON.stringify(a.garment)} (getGarment lists them${C.g.length ? `: ${C.g.map((q, k) => `${k} ${q.n}`).join(', ')}` : '; he wears none: dressAgent'}).`);
    const needPanels = !['set', 'remove', 'layer', 'reset'].includes(a.op);
    if (needPanels && !g.panels) throw new Error(`${g.n} is a shell (${g.shell}): it has no panels.`);
    let what;
    const pi = a.panel !== undefined && g.panels ? panelI(g, a.panel) : null;
    const p = pi !== null ? g.panels[pi] : null;
    const needP = () => {
      if (!p) throw new Error('panel: which panel (getGarment lists them).');
      return p;
    };
    switch (a.op) {
      case 'set': {
        const f = { ...(a.fields ?? {}) };
        if (a.material) {
          const { loadMaterialLibrary, libMaterialNamed, garmentOf } = await import('../render/materialLibrary.js');
          const m = libMaterialNamed(loadMaterialLibrary(this.o.storage), a.material);
          if (!m) throw new Error(`No material "${a.material}" in the material library (makeMaterial).`);
          Object.assign(f, garmentOf(m), a.fields ?? {});
        }
        const map = { name: 'n', material: 'mat', colour: 'col', colour2: 'col2', print: 'print', ease: 'ease', thick: 'thick', layer: 'layer', mat: 'mat', col: 'col', col2: 'col2', n: 'n' };
        const bad = Object.keys(f).filter((k) => !map[k]);
        if (bad.length) throw new Error(`fields: ${bad.join(', ')} (a garment’s: name, material, colour, colour2, print, ease, thick, layer).`);
        if ((f.material ?? f.mat) && !P.CLOTH_MATERIALS[f.material ?? f.mat]) throw new Error(`No cloth "${f.material ?? f.mat}" (${P.CLOTH_MATERIAL_KEYS.join(', ')}).`);
        if (f.print && !P.PRINTS.includes(f.print)) throw new Error(`No print "${f.print}" (${P.PRINTS.join(', ')}).`);
        for (const [k, v] of Object.entries(f)) g[map[k]] = v;
        what = `set ${Object.keys(f).join(', ')}${a.material ? ` (from the material ${a.material})` : ''}`;
        break;
      }
      case 'movePoint': {
        const Q = needP();
        const k = a.point;
        if (!Q.pts[k]) throw new Error(`No point ${k} on ${Q.n} (it has ${Q.pts.length}).`);
        if (!Number.isFinite(a.u) && !Number.isFinite(a.v)) throw new Error('u, v: where it goes (m in the pattern’s plane).');
        if (Number.isFinite(a.u)) Q.pts[k][0] = a.u;
        if (Number.isFinite(a.v)) Q.pts[k][1] = a.v;
        what = `point ${k} of ${Q.n} to ${r3(Q.pts[k][0])}, ${r3(Q.pts[k][1])}`;
        break;
      }
      case 'setBulge': {
        const Q = needP();
        const e = edgeI(Q, a.edge);
        Q.pts[e][2] = Math.max(-0.6, Math.min(0.6, a.bulge ?? 0));
        what = `edge ${Q.e[e]} of ${Q.n} bulges ${Q.pts[e][2]}`;
        break;
      }
      case 'insertPoint': {
        const Q = needP();
        const e = edgeI(Q, a.edge);
        if (Q.pts.length >= 48) throw new Error('A panel has at most 48 points.');
        const q = P.edgeAt(Q, e, a.t ?? 0.5, [0, 0]);
        const b = Q.pts[e][2];
        Q.pts[e][2] = b / 2;
        insertAfter(g, pi, e, [[q[0], q[1], b / 2]], [Q.e[e] + "'"]);
        if (Q.pin.includes(e)) Q.pin.push(e + 1);
        what = `a point on edge ${Q.e[e]} of ${Q.n}`;
        break;
      }
      case 'deletePoint': {
        const Q = needP();
        const k = a.point;
        if (!Q.pts[k]) throw new Error(`No point ${k} on ${Q.n}.`);
        if (Q.pts.length <= 3) throw new Error('A panel keeps three points at least.');
        const n = Q.pts.length, e0 = (k - 1 + n) % n;
        g.seams = g.seams.filter(([x, ex, y, ey]) => !((x === pi && (ex === k || ex === e0)) || (y === pi && (ey === k || ey === e0))));
        Q.pts.splice(k, 1);
        Q.e.splice(k, 1);
        const fix = (x) => (x > k ? x - 1 : x);
        Q.pin = Q.pin.filter((x) => x !== k).map(fix);
        g.seams = g.seams.map(([x, ex, y, ey]) => [x, x === pi ? fix(ex) : ex, y, y === pi ? fix(ey) : ey]);
        what = `point ${k} of ${Q.n} taken off (its edges’ seams unpicked)`;
        break;
      }
      case 'dart': {
        // a wedge taken out of an edge: two points either side of t and one pulled in between, its legs sewn together
        const Q = needP();
        const e = edgeI(Q, a.edge);
        if (Q.pts.length + 3 > 48) throw new Error('A panel has at most 48 points.');
        const t = a.t ?? 0.5, L = P.edgeLength(Q, e), w = Math.min(0.45, (a.width ?? 0.04) / Math.max(1e-3, L) / 2);
        const A0 = P.edgeAt(Q, e, Math.max(0.02, t - w), [0, 0]), M0 = P.edgeAt(Q, e, t, [0, 0]), B0 = P.edgeAt(Q, e, Math.min(0.98, t + w), [0, 0]);
        // (inwards: towards the panel's middle)
        const cx = Q.pts.reduce((s, q) => s + q[0], 0) / Q.pts.length, cy = Q.pts.reduce((s, q) => s + q[1], 0) / Q.pts.length;
        const d = unit([cx - M0[0], cy - M0[1]]), depth = a.depth ?? 0.08;
        const tip = [M0[0] + d[0] * depth, M0[1] + d[1] * depth];
        const b = Q.pts[e][2];
        Q.pts[e][2] = 0;
        const lab = Q.e[e];
        insertAfter(g, pi, e, [[A0[0], A0[1], 0], [tip[0], tip[1], 0], [B0[0], B0[1], b / 2]], ['dart', "dart'", lab + "'"]);
        g.seams.push([pi, e + 1, pi, e + 2]);
        if (Q.pin.includes(e)) Q.pin.push(e + 3); // (the edge's far part held as its near one is)
        what = `a dart in edge ${lab} of ${Q.n} (${Math.round(depth * 1000)} mm deep, ${Math.round((a.width ?? 0.04) * 1000)} mm wide), its legs sewn`;
        break;
      }
      case 'sew': {
        needP();
        const qi = panelI(g, a.panel2 ?? a.panel);
        const ea = edgeI(p, a.edge), eb = edgeI(g.panels[qi], a.edge2);
        if (pi === qi && ea === eb) throw new Error('An edge is not sewn to itself.');
        g.seams = g.seams.filter((s) => !((s[0] === pi && s[1] === ea) || (s[2] === pi && s[3] === ea) || (s[0] === qi && s[1] === eb) || (s[2] === qi && s[3] === eb)));
        g.seams.push([pi, ea, qi, eb]);
        what = `${p.n}’s ${p.e[ea]} sewn to ${g.panels[qi].n}’s ${g.panels[qi].e[eb]}`;
        break;
      }
      case 'unpick': {
        needP();
        const e = edgeI(p, a.edge);
        const n0 = g.seams.length;
        g.seams = g.seams.filter((s) => !((s[0] === pi && s[1] === e) || (s[2] === pi && s[3] === e)));
        if (n0 === g.seams.length) throw new Error(`${p.n}’s ${p.e[e]} is not sewn.`);
        what = `${p.n}’s ${p.e[e]} unpicked`;
        break;
      }
      case 'pin':
      case 'unpin': {
        needP();
        const e = edgeI(p, a.edge);
        p.pin = a.op === 'pin' ? [...new Set([...p.pin, e])] : p.pin.filter((x) => x !== e);
        what = `${p.n}’s ${p.e[e]} ${a.op === 'pin' ? 'pinned to him' : 'unpinned'}`;
        break;
      }
      case 'live':
        needP().live = a.on === false ? 0 : 1;
        what = `${p.n} ${p.live ? 'simulated (live cloth)' : 'fitted (not simulated)'}`;
        break;
      case 'placePanel': {
        const Q = needP();
        if (a.part && !P.PARTS.includes(a.part)) throw new Error(`part: one of ${P.PARTS.join(', ')}`);
        for (const k of ['part', 'at', 'y', 'span']) if (a[k] !== undefined) Q[k] = k === 'at' || k === 'span' ? a[k] * DEG : a[k];
        if (a.name2) Q.n = a.name2;
        what = `${Q.n} placed (${['part', 'at', 'y', 'span'].filter((k) => a[k] !== undefined).join(', ')})`;
        break;
      }
      case 'addPanel': {
        const src = needP();
        const q = clone(src);
        q.n = a.name2 ?? `${src.n} copy`;
        if (a.mirror) (q.pts = q.pts.map(([u, v, b]) => [-u, v, b])), (q.at = -q.at);
        g.panels.push(q);
        what = `a panel ${q.n} (a copy of ${src.n}${a.mirror ? ', mirrored' : ''}): sew its edges`;
        break;
      }
      case 'removePanel': {
        needP();
        if (g.panels.length <= 1) throw new Error('A garment keeps one panel at least.');
        g.panels.splice(pi, 1);
        g.seams = g.seams.filter(([x, , y]) => x !== pi && y !== pi).map(([x, ex, y, ey]) => [x > pi ? x - 1 : x, ex, y > pi ? y - 1 : y, ey]);
        what = `panel ${p.n} taken out (its seams with it)`;
        break;
      }
      case 'reset': {
        const t = P.templateGarment(g.t);
        if (t.panels) (g.panels = t.panels), (g.seams = t.seams);
        what = 'its pattern back to the template’s';
        break;
      }
      case 'remove':
        C.g.splice(gi, 1);
        what = 'taken off';
        break;
      default:
        throw new Error(`No op "${a.op}".`);
    }
    if (a.op !== 'remove') {
      const ng = P.normalizeGarment(g);
      if (!ng) throw new Error('That would leave no garment.');
      C.g[gi] = ng;
    }
    const cloth = P.normalizeCloth(C);
    const looks = { ...(A.looks ?? {}) };
    if (cloth) looks.cloth = P.encodeCloth(cloth);
    else delete looks.cloth;
    T.lib[i] = normalizeAgent({ ...A, looks });
    return { summary: `${name}’s ${g.n}: ${what}`, result: { garment: a.op === 'remove' ? null : gi } };
  },
  async setAgentSculpt(a, T) {
    const { normalizeAgent } = await import('../ai/agents.js');
    const X = await import('../ai/archetypes.js');
    const { A, i, name } = agentIn(T, a, this, ['human']);
    if (!X.SCULPTS[a.sculpt]) throw new Error(`No sculpt "${a.sculpt}" (${X.SCULPT_KEYS.join(', ')}).`);
    if (a.archetype && !X.ARCHETYPES[a.archetype]) throw new Error(`No archetype "${a.archetype}" (${X.ARCHETYPE_KEYS.join(', ')}).`);
    const parts = a.parts ?? ['body', 'looks', 'clothes'];
    const next = { ...A, sculpt: a.sculpt, ...(a.archetype ? { archetype: a.archetype } : {}) };
    if (parts.includes('body')) next.body = X.sculptBody(a.sculpt);
    if (parts.includes('looks') || parts.includes('clothes')) {
      const L = X.sculptedLooks(a.sculpt);
      const looks = { ...(A.looks ?? {}) };
      if (parts.includes('looks')) for (const [k, v] of Object.entries(L)) if (k !== 'cloth') looks[k] = v;
      if (parts.includes('clothes')) L.cloth ? (looks.cloth = L.cloth) : delete looks.cloth;
      next.looks = looks;
    }
    T.lib[i] = normalizeAgent(next);
    return { summary: `${name} from the sculpt ${X.SCULPTS[a.sculpt].label ?? a.sculpt} (${parts.join(', ')})${a.archetype ? `, a ${a.archetype}` : ''}` };
  },
  async keyClip(a, T) {
    const { normalizeClip } = await import('../ai/customAnims.js');
    const CK = await import('../rig/clipKeys.js');
    const lib = T.clips;
    const c = lib.clips[a.clip] ?? Object.values(lib.clips).find((q) => q.name === a.clip || q.label === a.clip);
    if (!c) throw new Error(`No clip of your own "${a.clip}" (makeClip makes one; listClips lists them).`);
    const L = c.length;
    const u = (t) => {
      if (!Number.isFinite(t)) throw new Error('t: the time in the clip (s).');
      return Math.max(0, Math.min(1, t / L));
    };
    const near = (K, uu) => K.findIndex((k) => Math.abs(k[0] - uu) < 0.015);
    const BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'upperArmR', 'upperArmL', 'foreArmR', 'foreArmL', 'handR', 'handL', 'thighR', 'thighL', 'shinR', 'shinL', 'footR', 'footL'];
    const boneOf = () => {
      if (!BONES.includes(a.bone)) throw new Error(`bone: one of ${BONES.join(', ')}`);
      return (c.bones[a.bone] ??= { amp: 1, keys: [] });
    };
    let what, clamped = null;
    switch (a.op) {
      case 'setKey': {
        const B = boneOf();
        if (!Array.isArray(a.rot) || a.rot.length !== 3) throw new Error('rot: [x°, y°, z°] over the base pose.');
        // (FEAT-7: the turn within the joint's limits, rig/clipKeys.js)
        const { rot, over } = CK.clampRot(a.rot, CK.CLIP_LIMITS[a.bone]);
        const k = [u(a.t), ...rot.map((d) => d * DEG)];
        const j = near(B.keys, k[0]);
        j >= 0 ? (B.keys[j] = k) : B.keys.push(k);
        if (a.amp !== undefined) B.amp = a.amp;
        what = `${a.bone} at ${a.t} s: ${rot.join('°, ')}°${over.length ? ` (clamped to its limits: ${over.map((o) => `${o.axis} ${o.from}° → ${o.to}°`).join(', ')})` : ''}`;
        break;
      }
      case 'setKeys': {
        // (FEAT-7: a pose sequence at once, from a description the model turned into keys: unknown bones refused,
        // turns clamped to the joints' limits; one undo step)
        // (WP-EMOKEYS: a key with an emotion is his face's: { t, emotion, amount, for, side }, sim/emotionKeys.js)
        const emo = (Array.isArray(a.keys) ? a.keys : []).filter((k) => k && k.emotion != null);
        if (emo.length) {
          const EK = await import('../sim/emotionKeys.js');
          const bad = emo.filter((k) => !EK.feelSpec(k) || !Number.isFinite(k.t) || k.t < 0 || k.t > L + 1e-6);
          if (bad.length) throw new Error(`An emotion key: { t (0 to ${L} s), emotion (listEmotions), amount, for (s), side }; not ${bad.map((k) => JSON.stringify(k)).join(', ')}.`);
          const keep = (c.emotions ?? []).filter((x) => !emo.some((k) => Math.abs(x.u - u(k.t)) < 0.015));
          c.emotions = [...keep, ...emo.map(({ t, ...k }) => ({ ...k, u: u(t) }))];
          if (emo.length === a.keys.length) {
            what = `${emo.length} emotion key(s): ${emo.map((k) => `${k.emotion} at ${k.t} s`).join(', ')}`;
            break;
          }
        }
        const R = CK.checkKeys(a.keys.filter((k) => !k || k.emotion == null), { length: L });
        for (const q of R.keys) {
          const B = (c.bones[q.bone] ??= { amp: 1, keys: [] });
          const k = [q.u, ...q.rot.map((d) => d * DEG)];
          const j = near(B.keys, k[0]);
          j >= 0 ? (B.keys[j] = k) : B.keys.push(k);
        }
        const bones = [...new Set(R.keys.map((q) => q.bone))];
        what = `${emo.length ? `${emo.length} emotion key(s), ` : ''}${R.keys.length} keys on ${bones.join(', ')}${R.clamped.length ? `; clamped to the joints' limits: ${R.clamped.map((o) => `${o.bone} ${o.axis} at ${o.t} s ${o.from}° → ${o.to}°`).join('; ')}` : ''}`;
        clamped = R.clamped;
        break;
      }
      case 'deleteKey':
      case 'moveKey':
      case 'ease': {
        const B = c.bones[a.bone];
        const j = B ? near(B.keys, u(a.t)) : -1;
        if (j < 0) throw new Error(`No key of ${a.bone} at ${a.t} s (getClip lists them).`);
        if (a.op === 'deleteKey') {
          B.keys.splice(j, 1);
          if (!B.keys.length) delete c.bones[a.bone];
          what = `${a.bone}’s key at ${a.t} s deleted`;
        } else if (a.op === 'moveKey') {
          const k = B.keys[j];
          k[0] = u(a.to);
          const o = near(B.keys.filter((x) => x !== k), k[0]);
          if (o >= 0) throw new Error(`${a.bone} has a key at ${a.to} s already.`);
          what = `${a.bone}’s key from ${a.t} s to ${a.to} s`;
        } else {
          // (an ease: hold keys either side, the same pose: the motion slows into it and out of it)
          const k = B.keys[j], w = Math.max(0.02, Math.min(0.3, (a.amount ?? 0.15) * 1));
          for (const s of [-1, 1]) {
            const uu = k[0] + s * w;
            if (uu < 0 || uu > 1 || near(B.keys, uu) >= 0) continue;
            B.keys.push([uu, k[1], k[2], k[3]]);
          }
          what = `${a.bone}’s key at ${a.t} s eased (held ${r2(w * L)} s each way)`;
        }
        break;
      }
      case 'setRoot': {
        if (!Array.isArray(a.move) || a.move.length !== 3) throw new Error('move: [x, y, z] m (and rot [rx°, ry°, rz°]).');
        const k = [u(a.t), ...a.move, ...(a.rot ?? [0, 0, 0]).map((d) => d * DEG)];
        const j = near(c.root, k[0]);
        j >= 0 ? (c.root[j] = k) : c.root.push(k);
        what = `the root at ${a.t} s`;
        break;
      }
      case 'deleteEmotion': {
        // (WP-EMOKEYS: his face's emotion key at t taken off)
        const j = (c.emotions ?? []).findIndex((x) => Math.abs(x.u - u(a.t)) < 0.015);
        if (j < 0) throw new Error(`No emotion key at ${a.t} s (getClip lists them).`);
        c.emotions.splice(j, 1);
        what = `the emotion key at ${a.t} s deleted`;
        break;
      }
      case 'deleteRoot': {
        const j = near(c.root, u(a.t));
        if (j < 0) throw new Error(`No root key at ${a.t} s.`);
        c.root.splice(j, 1);
        what = `the root’s key at ${a.t} s deleted`;
        break;
      }
      case 'addEvent': {
        const E = { ...(a.event ?? {}), u: u(a.t) };
        if (!E.type) throw new Error('event: { type: sound | hit | release | footstep, … }.');
        c.events.push(E);
        what = `a ${E.type} event at ${a.t} s`;
        break;
      }
      case 'deleteEvent': {
        const j = c.events.findIndex((e) => Math.abs(e.u - u(a.t)) < 0.015 && (!a.event?.type || e.type === a.event.type));
        if (j < 0) throw new Error(`No event at ${a.t} s.`);
        c.events.splice(j, 1);
        what = `the event at ${a.t} s deleted`;
        break;
      }
      case 'set': {
        const f = a.fields ?? {};
        const ok = ['label', 'group', 'length', 'loop', 'blendIn', 'blendOut'];
        const bad = Object.keys(f).filter((k) => !ok.includes(k));
        if (bad.length || !Object.keys(f).length) throw new Error(`fields: ${ok.join(', ')}${bad.length ? ` (not: ${bad.join(', ')})` : ''}.`);
        Object.assign(c, f);
        what = `set ${Object.keys(f).join(', ')}`;
        break;
      }
      default:
        throw new Error(`No op "${a.op}".`);
    }
    const n = normalizeClip(c);
    if (a.op === 'addEvent' && n.events.length !== c.events.length) throw new Error('That event is not one a clip takes (type: sound, hit, release, footstep).');
    lib.clips[c.id] = n;
    return { summary: `Clip ${c.label ?? c.id}: ${what}`, result: { clipId: c.id, ...(clamped?.length ? { clamped } : {}) } };
  },
  async editGroup(a, T) {
    const G = await import('../ai/groups.js');
    const { ensureLibrary } = await import('../ai/agents.js');
    const g = G.groupByName(T.lib, a.name);
    if (!g) throw new Error(`No group "${a.name}" (makeGroup makes one).`);
    const i = T.lib.indexOf(g);
    const next = clone(g);
    const did = [];
    if (a.rename) {
      if (T.lib.some((q) => q.name === a.rename && q !== g)) throw new Error(`A group "${a.rename}" is there already.`);
      next.name = a.rename;
      did.push(`renamed ${a.rename}`);
    }
    for (const k of ['kind', 'side', 'unit', 'notes']) if (a[k] !== undefined) (next[k] = a[k]), did.push(`${k} ${a[k]}`);
    if (a.kind && !G.GROUP_KINDS[a.kind]) throw new Error(`kind: one of ${Object.keys(G.GROUP_KINDS).join(', ')}`);
    if (a.side && !G.SIDES[a.side]) throw new Error(`side: one of ${Object.keys(G.SIDES).join(', ')}`);
    // (its faction, FEAT-268: it sets its side; a side given alone sets its faction back to the side's)
    if (a.faction !== undefined) {
      if (!G.isFaction(a.faction)) throw new Error(`faction: one of neutral, ${(await import('../ai/factions.js')).FACTION_IDS.join(', ')} (listFactions; setFactions adds one).`);
      next.faction = a.faction;
      did.push(`faction ${a.faction}`);
    } else if (a.side !== undefined) delete next.faction;
    const agents = ensureLibrary(this.o.storage);
    const missing = (a.addMembers ?? []).filter((m) => m.agent && !agents.some((q) => q.name === m.agent)).map((m) => m.agent);
    if (missing.length) throw new Error(`No agent ${missing.join(', ')} in the library (newAgent).`);
    for (const m of a.addMembers ?? []) {
      const was = next.members.find((q) => (m.agent && q.agent === m.agent) || (m.species && q.species === m.species));
      if (was) was.count = (was.count ?? 1) + (m.count ?? 1);
      else next.members.push({ ...m, count: m.count ?? 1 });
      did.push(`+${m.count ?? 1} ${m.agent ?? m.species}`);
    }
    for (const r of a.removeMembers ?? []) {
      const k = next.members.findIndex((q) => q.agent === r || q.species === r);
      if (k < 0) throw new Error(`No member "${r}" in ${g.name}.`);
      next.members.splice(k, 1);
      did.push(`−${r}`);
    }
    for (const [r, n] of Object.entries(a.counts ?? {})) {
      const m = next.members.find((q) => q.agent === r || q.species === r);
      if (!m) throw new Error(`No member "${r}" in ${g.name}.`);
      m.count = n;
      did.push(`${r} ×${n}`);
    }
    if (a.formation) {
      if (a.formation.shape && !G.FORMATIONS[a.formation.shape]) throw new Error(`formation.shape: one of ${Object.keys(G.FORMATIONS).join(', ')}`);
      next.formation = { ...next.formation, ...a.formation };
      did.push(`formation ${JSON.stringify(a.formation)}`);
    }
    if (a.behaviour) {
      if (a.behaviour.mode && !G.BEHAVIOURS[a.behaviour.mode]) throw new Error(`behaviour.mode: one of ${Object.keys(G.BEHAVIOURS).join(', ')}`);
      next.behaviour = { ...next.behaviour, ...clone(a.behaviour) };
      if (a.behaviour.route) next.behaviour.route = a.behaviour.route.map((p) => (Array.isArray(p) ? { x: p[0], z: p[1], wait: p[2] ?? 0, ...(p[2] ? { post: true } : {}) } : p));
      did.push(`behaviour ${Object.keys(a.behaviour).join(', ')}`);
    }
    if (!did.length) throw new Error('Nothing to change: rename, kind, side, faction, unit, notes, addMembers, removeMembers, counts, formation, behaviour.');
    if (!next.members.length) throw new Error('A group keeps one member at least (deleteGroup takes it away).');
    T.lib[i] = G.normalizeGroup(next);
    return { summary: `The group “${g.name}”: ${did.join('; ')} → ${G.describeGroup(T.lib[i], agents)}`, result: { group: T.lib[i].name } };
  },
  async deleteGroup(a, T) {
    const G = await import('../ai/groups.js');
    const g = G.groupByName(T.lib, a.name);
    if (!g) throw new Error(`No group "${a.name}" (getScene, listAgents; the 👥 Groups library).`);
    G.deleteGroup(T.lib, g.id);
    return { summary: `The group “${g.name}” taken out of the library (placed copies stay in their scenes; undo brings it back)` };
  },
  async makeMaterial(a, T) {
    const M = await import('../render/materialLibrary.js');
    const was = M.libMaterialNamed(T.lib, a.name);
    const f = { ...(was ?? {}), ...clone(a), name: a.rename ?? was?.name ?? a.name };
    delete f.apply;
    delete f.rename;
    if (a.detail) f.detail = { ...(was?.detail ?? {}), ...a.detail };
    if (a.kind && !M.LOOK_KINDS.includes(a.kind)) throw new Error(`kind: one of ${M.LOOK_KINDS.join(', ')}`);
    if (a.pattern && !M.PATTERNS.includes(a.pattern)) throw new Error(`pattern: one of ${M.PATTERNS.join(', ')}`);
    if (a.rename && M.libMaterialNamed(T.lib, a.rename)) throw new Error(`A material "${a.rename}" is there already.`);
    const m = M.normalizeLibMaterial(f);
    if (!m) throw new Error('A material needs a name.');
    if (was) T.lib[T.lib.indexOf(was)] = m;
    else T.lib.push(m);
    return { summary: `${was ? 'The material' : 'A new material'} “${m.name}”: ${m.kind}, ${m.color}, rough ${m.rough}, metal ${m.metal}${m.pattern !== 'none' ? `, ${m.pattern} at ${m.scale} m` : ''}${m.detail ? `, detail ${Object.entries(m.detail).map(([k, v]) => `${k} ${v}`).join(', ')}` : ''}`, result: { material: m } };
  },
  async deleteMaterial(a, T) {
    const M = await import('../render/materialLibrary.js');
    const m = M.libMaterialNamed(T.lib, a.name);
    if (!m) throw new Error(`No material "${a.name}" (listMaterials lists the library).`);
    T.lib.splice(T.lib.indexOf(m), 1);
    return { summary: `The material “${m.name}” taken out of the library (what took it keeps its look)` };
  },
  async assignMaterial(a, T) {
    const M = await import('../render/materialLibrary.js');
    const m = M.libMaterialNamed(M.loadMaterialLibrary(this.o.storage), a.material);
    if (!m) throw new Error(`No material "${a.material}" in the material library (makeMaterial makes one).`);
    if (a.agent) {
      // (a garment: its cloth, colour and print from the material: editGarment's set)
      if (a.garment === undefined) throw new Error('garment: which of his garments (getGarment).');
      return authoringPlans.editGarment.call(this, { name: a.agent, garment: a.garment, op: 'set', material: a.material }, T);
    }
    const e = this.entry(a.id, T.scene);
    const n = e.node;
    if (n.type === 'terrain') {
      const { SURFACE_KEYS } = await import('../world/gen/terrain/terrain.js');
      const s = M.surfaceOf(m, SURFACE_KEYS);
      if (!s) throw new Error(`No terrain surface near “${m.name}” (${m.kind}, ${m.pattern}): a ground pattern (grass, soil, sand, gravel, cobbles, rock…) paints one.`);
      if (!Array.isArray(a.points) || !a.points.length) {
        n.params = { ...(n.params ?? {}), surface: s };
        return { summary: `Terrain ${e.id}: its surface ${s} (the material ${m.name})`, select: n };
      }
      const r = await this.plans.paintTerrain.call(this, { tool: 'paint', points: a.points, radius: a.radius ?? 3, surface: s, id: a.id }, T);
      return { ...r, summary: `${r.summary}: the material ${m.name}` };
    }
    const MP = this.materialParams(n.type);
    const mats = MP.filter((q) => q.options && (!a.param || q.param === a.param));
    let opt = null, param = null;
    for (const q of mats) {
      opt = M.nearestOption(m, q.options);
      if (opt) {
        param = q.param;
        break;
      }
    }
    const colour = MP.some((q) => q.colour);
    if (!opt && !colour) throw new Error(`A ${n.type} takes no material near “${m.name}”${mats.length ? ` (its ${mats[0].param}: ${mats[0].options.join(', ')})` : ''} and no colour.`);
    const r = this.plans.setMaterial.call(this, { id: e.id, ...(opt ? { material: opt, param } : {}), ...(colour ? { color: m.color } : {}) }, T);
    return { ...r, summary: `${r.summary} (the material ${m.name})` };
  },
};
