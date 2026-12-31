/**
 * Cable Properties folders in Edit world:
 *  - Links: the objects its nodes are attached or hooked to (the 🔌 Cable tool links them: WP-CABLEUX).
 *  - Hooks: each path node's hook (anchor, load kg, object, free) and a remove action (FEAT-407).
 *  - Many cables at once: width, diameter, kind, profile, material, colour, slack of all the scene's cables,
 *    those of this one's kind or those ticked, in one undo step (FEAT-403, WP-CABLES3).
 *  - 🪝 Hooks in the view: click on the cable to hook it there, on a hook to take it off (FEAT-407; the
 *    🔌 Cable tool's armOnCable); each node 📎 attached to an object by a click, let go, or held along to the
 *    next (a segment, FEAT-404); each strand hanging (its slack, length, coil: FEAT-398).
 * The controls use the shared commands in editor/cableCommands.js, so the model, scene file and
 * simulation stay in one form.
 */
import { CABLE_KINDS, CABLE_PROFILES, CABLE_MATERIALS } from '../models/cable.js';
import { addCableHook, removeCableHook, addStrandToCable, removeStrandFromCable, removePathNodeFromCable, splitCableNode, editCablesNodes, cableWorldPoints, cableLocalToWorld, parseBlenderCables, createCableNode, detachCablePoint, setCableSegment, setCableHang } from './cableCommands.js';
import { SHAPE_RULES } from '../objects/cableShapes.js';
import { sceneObjectList, resolveCableSources, cableNodeKind, findSceneObject, cablePartOf } from '../objects/cableSources.js';

/** The names of the objects a cable's nodes are attached or hooked to, in path order, each once (a part of one: `object › part`, WP-CABLES4). */
export function cableLinks(scene, ob) {
  const out = [];
  for (const s of ob?.cable?.strands ?? [])
    for (const n of s?.path ?? []) {
      const ref = n.attach?.object ?? n.source?.object ?? (n.hook?.type === 'object' ? n.hook.object : undefined);
      if (ref == null) continue;
      const t = findSceneObject(scene, ref);
      const base = t ? t.params?.name || t.name || t.type : String(ref);
      const part = cablePartOf(n);
      const name = part ? `${base} › ${part}` : base;
      if (!out.includes(name)) out.push(name);
    }
  return out;
}

export function cableFolder(ed, gui, ob, change) {
  const C = ed.ctx;
  const S = C.scene;
  const h = S.world?.h ?? C.sim?.world?.h ?? 0.25;
  const strands = ob.cable?.strands ?? [];

  // ---------------- what it links (the 🔌 Cable tool's attach nodes: WP-CABLEUX) ----------------
  const linked = cableLinks(S, ob);
  gui.add({ links: linked.length ? linked.join(' ↔ ') : 'Nothing (anchored points only)' }, 'links').name('Links').disable();

  // ---------------- strands of this cable ----------------
  const fStrand = gui.addFolder('Strands');
  for (let k = 0; k < strands.length; k++) {
    if (strands.length <= 1) continue;
    const act = { remove: () => {
      try {
        removeStrandFromCable(ob, k, h);
        resolveCableSources(S, h);
        change();
      } catch (err) { ed.setHint(`Strand: ${err?.message ?? err}`); }
    } };
    fStrand.add(act, 'remove').name(`Remove strand ${k + 1}`);
  }
  const adder = { add: () => {
    try {
      const src = strands[strands.length - 1];
      const pts = src ? src.path.map((n) => cableLocalToWorld(ob, n.point, h)) : [];
      if (pts.length < 2) throw new Error('No strand to copy: add points with the 🔌 Cable tool first.');
      const extra = {};
      if (src?.name) extra.strandName = src.name;
      for (const f of ['kind', 'diameter', 'slack', 'colour', 'width', 'profile', 'material']) if (src?.[f] !== undefined) extra[f] = src[f];
      addStrandToCable(ob, { points: pts, ...extra }, h);
      resolveCableSources(S, h);
      change();
    } catch (err) { ed.setHint(`Strand: ${err?.message ?? err}`); }
  } };
  fStrand.add(adder, 'add').name('Add strand (copy last)');
  // (each strand hanging in its catenary between its anchors, or one end free: FEAT-398)
  strands.forEach((st, k) => {
    // (the values held here; written when let go: one undo step each)
    const hg = { on: !!st.hang, slack: st.hang?.slack ?? SHAPE_RULES.hang.slack, length: st.hang?.length ?? 0, coil: !!st.hang?.coil };
    const fh = fStrand.addFolder(`Strand ${k + 1}: hanging`);
    fh.add(hg, 'on').name('Hangs (catenary between its anchors)').onFinishChange((v) => setHangOf(k, v ? {} : false));
    if (st.hang) {
      fh.add(hg, 'slack', 0, 1, 0.01).name('Slack (a share of each span)').onFinishChange((v) => setHangOf(k, { slack: v }));
      fh.add(hg, 'length', 0, 200, 0.1).name('Length (m; one end free; 0: as laid)').onFinishChange((v) => setHangOf(k, v > 0 ? { length: v } : { length: undefined }));
      fh.add(hg, 'coil').name('The rest coiled at its foot').onFinishChange((v) => setHangOf(k, { coil: !!v }));
    }
  });
  function setHangOf(k, patch) {
    try {
      if (patch === false) setCableHang(ob, { strand: k, hang: false });
      else {
        const was = ob.cable.strands[k]?.hang ?? {};
        const next = { ...was, ...patch };
        if (patch.length === undefined && 'length' in patch) delete next.length;
        setCableHang(ob, { strand: k, hang: next });
        if (!next.length) delete ob.cable.strands[k].hang.length;
      }
      change();
    } catch (err) { ed.setHint(`Hang: ${err?.message ?? err}`); }
  }

  // ---------------- 🪝 hooks in the view (FEAT-407) ----------------
  const fv = gui.addFolder('🪝 Hooks in the view');
  const hv = { type: 'anchor', load: SHAPE_RULES.hooks.load };
  fv.add(hv, 'type', ['anchor', 'load', 'free']).name('A new hook');
  fv.add(hv, 'load', 0, 100000, 1).name('Its load (kg)');
  fv.add({ go: () => ed.cable?.armOnCable(ob, 'hook', { type: hv.type, load: hv.load }) }, 'go').name('🪝 Click on the cable to hook it (a hook: off) · Esc: done');

  // ---------------- cable operations: split and Blender import ----------------
  const fOps = gui.addFolder('Cable operations');
  const ops = {
    splitStrands: () => {
      try {
        const r = splitCableNode(ob, {});
        if (!r?.nodes?.length) throw new Error('Nothing to split.');
        const at = S.objects.indexOf(ob);
        if (r.keepOriginal) S.objects.push(...r.nodes);
        else if (at >= 0) S.objects.splice(at, 1, ...r.nodes);
        else S.objects.push(...r.nodes);
        resolveCableSources(S, h);
        change();
        ed.setHint(`Split into ${r.nodes.length} cables.`);
      } catch (err) { ed.setHint(`Split: ${err?.message ?? err}`); }
    },
    splitKeep: () => {
      try {
        const r = splitCableNode(ob, { keepBundle: true });
        if (!r?.nodes?.length) throw new Error('Nothing to split.');
        S.objects.push(...r.nodes);
        resolveCableSources(S, h);
        change();
        ed.setHint(`Split (bundle kept): ${r.nodes.length} new cables.`);
      } catch (err) { ed.setHint(`Split: ${err?.message ?? err}`); }
    },
    splitAt: 1,
    splitPath: () => {
      try {
        const r = splitCableNode(ob, { at: ops.splitAt });
        if (!r?.nodes?.length) throw new Error('Nothing to split.');
        const at = S.objects.indexOf(ob);
        if (at >= 0) S.objects.splice(at, 1, ...r.nodes);
        else S.objects.push(...r.nodes);
        resolveCableSources(S, h);
        change();
        ed.setHint(`Split at node ${ops.splitAt}.`);
      } catch (err) { ed.setHint(`Split: ${err?.message ?? err}`); }
    },
    importBlender: () => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.json,application/json';
      input.onchange = () => {
        const file = input.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          try {
            const list = parseBlenderCables(reader.result, { axis: 'blender', scale: 1 });
            for (const c of list) {
              const node = createCableNode(c, h);
              S.objects.push(node);
            }
            resolveCableSources(S, h);
            change();
            ed.setHint(`Imported ${list.length} cable${list.length === 1 ? '' : 's'} from Blender.`);
          } catch (err) { ed.setHint(`Blender import: ${err?.message ?? err}`); }
        };
        reader.readAsText(file);
      };
      input.click();
    },
  };
  fOps.add(ops, 'splitStrands').name('Split strands into cables');
  fOps.add(ops, 'splitKeep').name('Split (keep bundle)');
  fOps.add(ops, 'splitAt', 1, 100, 1).name('Split at node');
  fOps.add(ops, 'splitPath').name('Split strand at node');
  fOps.add(ops, 'importBlender').name('Import Blender JSON…');

  // ---------------- hooks on this cable's path nodes ----------------
  const fh = gui.addFolder('Hooks (path nodes)');
  let rows = 0;
  for (let k = 0; k < strands.length; k++) {
    const path = strands[k]?.path ?? [];
    for (let i = 0; i < path.length; i++) {
      rows++;
      const node = path[i];
      const kind = cableNodeKind(node);
      const target = node.attach?.object ?? node.source?.object ?? node.source?.curve ?? null;
      const holder = {
        get type() {
          return node.hook?.type ?? 'none';
        },
        set type(v) {
          try {
            if (v === 'none') {
              if (node.hook) removeCableHook(ob, { strand: k, point: i }, h);
            } else if (v === 'load') {
              addCableHook(ob, { strand: k, point: i, type: 'load', load: node.hook?.load ?? 10 }, h);
            } else if (v === 'object') {
              addCableHook(ob, { strand: k, point: i, type: 'object', object: target ?? 0 }, h);
            } else {
              addCableHook(ob, { strand: k, point: i, type: v }, h);
            }
            resolveCableSources(S, h);
            change();
          } catch (err) {
            ed.setHint(`Hook: ${err?.message ?? err}`);
          }
        },
        get load() {
          return node.hook?.type === 'load' ? node.hook.load ?? 10 : 10;
        },
        set load(v) {
          const kg = +v;
          if (!Number.isFinite(kg) || kg < 0) return;
          try {
            addCableHook(ob, { strand: k, point: i, type: 'load', load: kg }, h);
            resolveCableSources(S, h);
            change();
          } catch (err) {
            ed.setHint(`Hook: ${err?.message ?? err}`);
          }
        },
      };
      const row = fh.addFolder(`Strand ${k + 1} · node ${i + 1} (${kind}${cablePartOf(node) ? ` on its part ${cablePartOf(node)}` : ''})`);
      row.add(holder, 'type', ['none', 'anchor', 'load', 'object', 'free']).name('Hook').onFinishChange(change);
      if (node.hook?.type === 'load') row.add(holder, 'load', 0, 100000, 1).name('Load (kg)').onFinishChange(change);
      const act = {
        remove: () => {
          try {
            removeCableHook(ob, { strand: k, point: i }, h);
            resolveCableSources(S, h);
            change();
          } catch (err) {
            ed.setHint(`Hook: ${err?.message ?? err}`);
          }
        },
      };
      if (node.hook) row.add(act, 'remove').name('Remove hook');
      // (FEAT-404: attached to an object by a click, let go of it, or held along to the next node)
      row.add({ go: () => ed.cable?.armOnCable(ob, 'attach', { strand: k, index: i }) }, 'go').name('📎 Attach to an object (click it)');
      if (node.attach || node.source?.type === 'attach' || node.hook?.type === 'object')
        row.add({ go: () => { try { detachCablePoint(ob, { strand: k, point: i }, h); change(); } catch (err) { ed.setHint(`Attach: ${err?.message ?? err}`); } } }, 'go').name('Let go of its object');
      if (i < path.length - 1 && !strands[k].hang) {
        const seg = { get on() { return !!node.segment; }, set on(v) { try { setCableSegment(ob, { strand: k, point: i, on: v }, h); change(); } catch (err) { ed.setHint(`Segment: ${err?.message ?? err}`); } } };
        row.add(seg, 'on').name('Held along to the next node (segment)');
      }
      if (path.length > 2) {
        const rmPt = { remove: () => {
          try {
            removePathNodeFromCable(ob, k, i, h);
            resolveCableSources(S, h);
            change();
          } catch (err) { ed.setHint(`Point: ${err?.message ?? err}`); }
        } };
        row.add(rmPt, 'remove').name('Remove point');
      }
    }
  }
  if (!rows) fh.add({ note: 'No path nodes.' }, 'note').name('').disable();

  // ---------------- many cables at once (FEAT-403): all, the same kind, or those ticked ----------------
  manyCablesFolder(ed, gui, ob, change);
}

/** The cables the Many cables folder edits: every cable, those of this one's kind, or those ticked (ed.cableMany). */
export function manyCables(all, ob, which, ticked) {
  if (which === 'same kind') return all.filter((o) => (o.params?.kind ?? 'cable') === (ob.params?.kind ?? 'cable'));
  if (which === 'ticked') return all.filter((o) => o === ob || ticked.has(o));
  return all;
}

function manyCablesFolder(ed, gui, ob, change) {
  const S = ed.ctx.scene;
  const all = sceneObjectList(S).filter((o) => o?.type === 'cable');
  if (!all.length) return;
  ed.cableMany ??= { which: 'all', ticked: new Set() };
  const M = ed.cableMany;
  for (const o of [...M.ticked]) if (!all.includes(o)) M.ticked.delete(o);
  const fb = gui.addFolder('Many cables at once (width, profile, kind…)');
  const list = () => manyCables(all, ob, M.which, M.ticked);
  const first = () => list()[0] ?? ob;
  const apply = (patch) => {
    try {
      const r = editCablesNodes(list(), patch);
      change();
      ed.setHint(`${list().length} cable${list().length === 1 ? '' : 's'}: ${r.length} change${r.length === 1 ? '' : 's'} in one step (undo takes them all back).`);
    } catch (err) {
      ed.setHint(`Cables: ${err?.message ?? err}`);
    }
  };
  // (the values shown are the first cable's; one is written to them all when let go: one undo step)
  const F = first().params ?? {};
  const bulk = { width: F.width ?? 0, diameter: F.diameter ?? 0, kind: F.kind ?? 'cable', profile: F.profile ?? 'round', material: F.material ?? 'auto', colour: F.colour ?? '#868b90', slack: F.slack ?? 0 };
  const on = (k) => (v) => apply({ [k]: v });
  fb.add(M, 'which', ['all', 'same kind', 'ticked']).name('Which: all, this one’s kind, or those ticked').onChange(() => ed.redrawProps?.());
  fb.add({ n: `${list().length} of ${all.length}` }, 'n').name('Cables edited').disable();
  fb.add(bulk, 'width', 0, 0.5, 0.001).name('Width (m; 0: the diameter)').onFinishChange(on('width'));
  fb.add(bulk, 'diameter', 0, 0.5, 0.001).name('Diameter (m; 0: the kind’s)').onFinishChange(on('diameter'));
  fb.add(bulk, 'kind', CABLE_KINDS).name('Kind (the solver’s; the width sizes it)').onFinishChange(on('kind'));
  fb.add(bulk, 'profile', CABLE_PROFILES).name('Drawn profile').onFinishChange(on('profile'));
  fb.add(bulk, 'material', CABLE_MATERIALS).name('Material').onFinishChange(on('material'));
  fb.addColor(bulk, 'colour').name('Colour').onFinishChange(on('colour'));
  fb.add(bulk, 'slack', 0, 50, 0.05).name('Extra length (slack, m)').onFinishChange(on('slack'));
  if (M.which === 'ticked') {
    const ft = fb.addFolder('Tick the cables');
    for (const o of all.slice(0, SHAPE_RULES.many.list)) {
      const t = { get on() { return o === ob || M.ticked.has(o); }, set on(v) { if (v) M.ticked.add(o); else M.ticked.delete(o); } };
      const c = ft.add(t, 'on').name(`${o === ob ? '▸ ' : ''}${o.params?.name ?? 'Cable'} (${o.params?.kind ?? 'cable'})`).onChange(() => ed.redrawProps?.());
      if (o === ob) c.disable();
    }
  }
}
