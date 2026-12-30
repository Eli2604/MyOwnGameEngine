/**
 * Cable Properties folders in Edit world:
 *  - Links: the objects its nodes are attached or hooked to (the 🔌 Cable tool links them: WP-CABLEUX).
 *  - Hooks: each path node's hook (anchor, load kg, object, free) and a remove action (FEAT-407).
 *  - All cables (width & profile): edit every cable in the scene in one undo step (FEAT-403).
 * The controls use the shared commands in models/cableCommands.js, so the model, scene file and
 * simulation stay in one form.
 */
import { CABLE_PROFILES, CABLE_MATERIALS } from '../models/cable.js';
import { addCableHook, removeCableHook, addStrandToCable, removeStrandFromCable, removePathNodeFromCable, splitCableNode, editCablesNodes, cableWorldPoints, cableLocalToWorld, parseBlenderCables, createCableNode } from '../models/cableCommands.js';
import { sceneObjectList, resolveCableSources, cableNodeKind, findSceneObject } from '../models/cableSources.js';

/** The names of the objects a cable's nodes are attached or hooked to, in path order, each once. */
export function cableLinks(scene, ob) {
  const out = [];
  for (const s of ob?.cable?.strands ?? [])
    for (const n of s?.path ?? []) {
      const ref = n.attach?.object ?? n.source?.object ?? (n.hook?.type === 'object' ? n.hook.object : undefined);
      if (ref == null) continue;
      const t = findSceneObject(scene, ref);
      const name = t ? t.params?.name || t.name || t.type : String(ref);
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
      const row = fh.addFolder(`Strand ${k + 1} · node ${i + 1} (${kind})`);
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

  // ---------------- all cables: width and profile ----------------
  const cables = sceneObjectList(S).filter((o) => o?.type === 'cable');
  if (!cables.length) return;
  const first = cables.find((o) => o !== ob) ?? ob;
  const fb = gui.addFolder('All cables (width & profile)');
  const apply = (patch) => {
    try {
      editCablesNodes(cables, patch);
      change();
    } catch (err) {
      ed.setHint(`Cables: ${err?.message ?? err}`);
    }
  };
  const bulk = {
    get width() {
      return first.params?.width ?? 0;
    },
    set width(v) {
      apply({ width: v });
    },
    get profile() {
      return first.params?.profile ?? 'round';
    },
    set profile(v) {
      apply({ profile: v });
    },
    get material() {
      return first.params?.material ?? 'auto';
    },
    set material(v) {
      apply({ material: v });
    },
    get colour() {
      return first.params?.colour ?? '#868b90';
    },
    set colour(v) {
      apply({ colour: v });
    },
  };
  fb.add(bulk, 'width', 0, 0.5, 0.001).name(`Width (m) — ${cables.length} cable${cables.length === 1 ? '' : 's'}`).onFinishChange(change);
  fb.add(bulk, 'profile', CABLE_PROFILES).name('Drawn profile').onFinishChange(change);
  fb.add(bulk, 'material', CABLE_MATERIALS).name('Material').onFinishChange(change);
  fb.addColor(bulk, 'colour').name('Colour').onFinishChange(change);
}
