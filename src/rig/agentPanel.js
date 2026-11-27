import { LOOKS, KINDS, KIND_LABELS, ANIMALS, VEHICLE_TYPES, AGENT_PRESETS, normalizeAgent, describeAgent, loadLibrary, saveLibrary, putAgent, squadFromAgents, SQUAD_VEHICLES } from '../ai/agents.js';
import { BREEDS } from '../models/dog.js';
import { SPECIES } from '../models/animal.js';
import { SQUAD_TREE, squadPreset } from '../ai/squadSkills.js';
import { openOverlay } from '../ui/overlay.js';
import { mountAnimations } from '../editor/animations.js';
import { mountBodySection } from './bodyPanel.js';

/**
 * The Rig's Agent tab (PLAN3 V): the selected figure as one agent to keep, made in the order it is
 * asked for:
 *  1. its name (a knight, a sniper, a handler);
 *  2. its kind: a human, a dog, an animal (a cat, a big cat, a bird, a snake...), a vehicle;
 *  3. its skills: a human's tree (who he is deployed as, the tree in a few lines, 🌳 the full tree
 *     beside him); a dog's tracking, hunting, guarding, search;
 *  4. its gear: the weapon in his hands and his sidearm (the whole loadout: the Gear tab);
 *  5. its clothing and looks: clothing colour, skin, hair and its colour, tattoos, chains, ropes
 *     (shown on the figure as they are set); a dog's breed and size, an animal's coat, a vehicle's paint;
 *  6. a human's body (rig/bodyPanel.js): his skeleton's proportions, so his height, by preset and
 *     bone by bone, shown on him; the x-ray and echo of his own anatomy on the stage's figures;
 *  7. its animations: what follows from 2–4 (editor/animations.js), 🎬 as cards beside him.
 * Saved to the library (ai/agents.js), loaded back. 🪖 Squad designer…: a squad of agents from the
 * library (its name, call sign, side, members, vehicle, its tactics as a group: ai/squadSkills.js),
 * placed in the world (opts.placeSquad).
 *
 * mountAgentPanel(el, { selected: () => the rig's selected human, reload(e), placeSquad(node),
 *   openSkills(), openAnims(), treeSummary(el), archetypes: [[key, label]], deployAs(key),
 *   primaries / sidearms: [[key, label]], primary(), setPrimary(k), sidearm(), setSidearm(k),
 *   setLooks(looks), body() (the selected man's), setBody(body), anatomy(mode), anatomyMode() })
 *   → { refresh, refreshSummary, refreshBody, agent() }
 */
export function mountAgentPanel(el, o) {
  const lib = loadLibrary();
  let A = normalizeAgent({ name: 'Soldier' });
  let sumEl = null;
  let bodyUI = null;
  const field = (label, input) => {
    const r = document.createElement('label');
    r.className = 'sl ag';
    const s = document.createElement('span');
    s.textContent = label;
    r.append(s, input);
    return r;
  };
  const inp = (type, value, on) => {
    const i = document.createElement('input');
    i.type = type;
    if (type === 'checkbox') i.checked = !!value;
    else i.value = value;
    i.addEventListener(type === 'range' || type === 'text' || type === 'color' ? 'input' : 'change', () => on(type === 'checkbox' ? i.checked : type === 'range' ? +i.value : i.value));
    return i;
  };
  const sel = (opts, value, on) => {
    const s = document.createElement('select');
    for (const v of opts) {
      const [k, label] = Array.isArray(v) ? v : [v, v];
      s.add(new Option(label, k, false, k === value));
    }
    s.addEventListener('change', () => on(s.value));
    return s;
  };
  const step = (n, text) => {
    const h = document.createElement('div');
    h.className = 'lab';
    h.textContent = `${n}. ${text}`;
    el.append(h);
  };
  const btn = (label, fn, title = '', cls = '') => {
    const x = document.createElement('button');
    x.type = 'button';
    x.textContent = label;
    x.title = title;
    if (cls) x.className = cls;
    x.addEventListener('click', fn);
    return x;
  };
  // the figure's own (its archetype, kit, tree), with this tab's name, kind and looks
  const fromFigure = () => {
    const e = o.selected();
    return normalizeAgent({ ...A, archetype: e?.archetype ?? A.archetype, skill: e?.skill ?? A.skill, kit: e?.kit ? { ...e.kit } : A.kit, skills: e?.skills ?? null, anim: e ? e.anim ?? null : A.anim, body: e ? e.body ?? null : A.body });
  };
  const show = () => {
    if (A.kind === 'human') o.setLooks?.({ ...A.looks });
  };
  /** Its animations (not a human: a list of what it does in the world; not played on this stage). */
  const animsOf = () => {
    if (A.kind === 'human') return o.openAnims?.();
    return openOverlay({
      title: `Animations: ${A.name}`,
      subtitle: `What a ${describeAgent(A)} does (in the world: this stage shows the humans)`,
      wide: true,
      mount: (body) => mountAnimations(body, A, () => {}),
    });
  };
  const draw = () => {
    el.replaceChildren();
    step(1, 'Name');
    el.append(field('Name', inp('text', A.name, (v) => (A.name = v))));
    step(2, 'Kind');
    el.append(field('Kind', sel(KINDS.map((k) => [k, KIND_LABELS[k]]), A.kind, (v) => ((A = normalizeAgent({ ...A, kind: v })), draw()))));
    if (A.kind === 'human') {
      step(3, 'Skills (the tree; who he is deployed as)');
      if (o.archetypes) el.append(field('Deployed as', sel(o.archetypes, o.selected()?.archetype ?? A.archetype, (v) => (o.deployAs?.(v), (A.archetype = v), draw()))));
      sumEl = document.createElement('div');
      sumEl.className = 'sumbox';
      el.append(sumEl);
      o.treeSummary?.(sumEl);
      el.append(btn('🌳 Open skill tree', () => o.openSkills?.(), 'The full-size tree beside the figure', 'big'));
      step(4, 'Gear (the whole loadout: the Gear tab)');
      if (o.primaries) el.append(field('Weapon', sel(o.primaries, o.primary?.(), (v) => (o.setPrimary?.(v), draw()))));
      if (o.sidearms) el.append(field('Sidearm', sel(o.sidearms, o.sidearm?.(), (v) => (o.setSidearm?.(v), draw()))));
      step(5, 'Clothing and looks');
      for (const [k, F] of Object.entries(LOOKS)) {
        const v = A.looks[k];
        const set = (x) => ((A.looks[k] = x), show());
        el.append(field(F.label, F.options ? sel(F.options, v, set) : typeof F.value === 'boolean' ? inp('checkbox', v, set) : typeof F.value === 'number' ? Object.assign(inp('range', v, set), { min: F.min, max: F.max, step: F.step }) : inp('color', v, set)));
      }
      step(6, "Body (his skeleton: his height is his bones')");
      bodyUI = mountBodySection(el, {
        get: () => (o.selected() ? o.body?.() ?? null : A.body),
        set: (B) => ((A.body = B), o.setBody?.(B)),
        anatomy: o.anatomy,
        anatomyMode: o.anatomyMode,
        // (the sculpt mode: rig/sculptPanel.js, on the stage's selected man)
        sculpt: o.openSculpt ? () => o.openSculpt() : null,
      });
    } else if (A.kind === 'dog') {
      step(3, 'Skills');
      for (const k of ['tracking', 'hunting', 'guarding', 'search']) el.append(field(k[0].toUpperCase() + k.slice(1), Object.assign(inp('range', A.dog[k], (v) => (A.dog[k] = v)), { min: 0, max: 1, step: 0.05 })));
      step(4, 'Looks (drawn in the world: models/dog.js)');
      el.append(field('Breed (build, coat)', sel(Object.keys(BREEDS), A.dog.breed, (v) => (A.dog.breed = v))));
      el.append(field('Size', Object.assign(inp('range', A.dog.size, (v) => (A.dog.size = v)), { min: 0.6, max: 1.3, step: 0.05 })));
    } else if (A.kind === 'animal') {
      step(3, 'Species and skills');
      el.append(field('Species', sel(ANIMALS.map((k) => [k, SPECIES[k].label]), A.animal.species, (v) => ((A = normalizeAgent({ ...A, animal: { ...A.animal, species: v, coat: 'auto' } })), draw()))));
      if (SPECIES[A.animal.species].bite) el.append(field('Hunts (stalks a man)', inp('checkbox', A.animal.hunts, (v) => (A.animal.hunts = v))));
      step(4, 'Looks: its coat, fur or feathers (drawn in the world: render/animals.js)');
      el.append(field('Coat', sel(['auto', ...SPECIES[A.animal.species].coats], A.animal.coat, (v) => (A.animal.coat = v))));
      el.append(field('Size', Object.assign(inp('range', A.animal.size, (v) => (A.animal.size = v)), { min: 0.7, max: 1.3, step: 0.05 })));
    } else {
      step(3, 'Which vehicle');
      el.append(field('Type', sel(Object.entries(VEHICLE_TYPES).map(([k, V]) => [k, V.label]), A.vehicle.type, (v) => ((A.vehicle.type = v), draw()))));
      if (VEHICLE_TYPES[A.vehicle.type].paint) {
        step(4, 'Looks');
        el.append(field('Paint', inp('color', A.vehicle.paint, (v) => (A.vehicle.paint = v))));
      }
    }
    step(A.kind === 'human' ? 7 : A.kind === 'vehicle' && !VEHICLE_TYPES[A.vehicle.type].paint ? 4 : 5, 'Animations (from its kind, skills and gear)');
    el.append(btn('🎬 Open animations', animsOf, 'Every clip it has, in groups; greyed what its skills or gear rule out, and why', 'big'));
    const row = document.createElement('div');
    row.className = 'row';
    row.append(
      btn('💾 Save agent', save, 'Into the library (this browser): a squad can be made of it'),
      btn('🪖 Squad designer…', () => squadDesigner(lib, o), 'A squad of agents from the library: placed in the world'),
    );
    el.append(row);
    // the library
    const h2 = document.createElement('div');
    h2.className = 'lab';
    h2.textContent = `Agents in the library (${lib.length})`;
    el.append(h2);
    for (const a of lib) {
      const r = document.createElement('div');
      r.className = 'row ag-lib';
      const n = document.createElement('span');
      n.textContent = `${a.name} · ${describeAgent(a)}`;
      const load = btn('Load', () => {
        A = normalizeAgent(a);
        const e = o.selected();
        if (e && A.kind === 'human') {
          e.archetype = A.archetype;
          if (A.kit) e.kit = { ...A.kit };
          e.skills = A.skills;
          e.looks = { ...A.looks };
          e.body = A.body ? { ...A.body } : null;
          // (his clips his way: the animation editor's)
          e.anim = A.anim ? JSON.parse(JSON.stringify(A.anim)) : null;
          if (e.fig) e.fig.skills = A.skills ?? undefined;
          o.reload?.(e);
        }
        show();
        draw();
      });
      const del = btn('✕', () => {
        lib.splice(lib.indexOf(a), 1);
        saveLibrary(lib);
        draw();
      }, 'Delete it from the library');
      r.append(n, load, del);
      el.append(r);
    }
  };
  /** Into the library (the human: as the figure is, his clips' adjustments too). Returns the name it is kept under. */
  function save() {
    if (A.kind === 'human') A = fromFigure();
    putAgent(lib, A);
    saveLibrary(lib);
    draw();
    return A.name;
  }
  draw();
  return { refresh: draw, refreshSummary: () => sumEl?.isConnected && o.treeSummary?.(sumEl), refreshBody: () => bodyUI?.refresh(), agent: () => A, save };
}

/** The squad designer (an overlay): its name, call sign, side, members from the library, vehicle, tactics. */
export function squadDesigner(lib, o = {}) {
  const S = { name: 'Squad', unit: 'Alpha', side: 'red', counts: {}, vehicle: 'none', tactics: squadPreset('regular') };
  return openOverlay({
    title: 'Squad designer',
    subtitle: 'A squad of agents from the library: its members (humans, dogs, animals, vehicles), its tactics as a group',
    wide: true,
    mount: (body, close) => {
      const draw = () => {
        body.replaceChildren();
        const row = document.createElement('div');
        row.className = 'ov-row';
        const left = document.createElement('div');
        left.className = 'ov-col';
        const right = document.createElement('div');
        right.className = 'ov-col';
        right.style.flex = '1.4';
        row.append(left, right);
        body.append(row);
        const f = (label, input, to = left) => {
          const r = document.createElement('label');
          r.className = 'ov-field';
          const s = document.createElement('span');
          s.textContent = label;
          r.append(s, input);
          to.append(r);
          return r;
        };
        const group = (text, to = left) => {
          const h = document.createElement('div');
          h.className = 'ov-group';
          h.textContent = text;
          to.append(h);
          return h;
        };
        group('1. Name');
        const t = document.createElement('input');
        t.type = 'text';
        t.value = S.name;
        t.addEventListener('input', () => (S.name = t.value));
        f('Name', t);
        const mk = (opts, key) => {
          const s = document.createElement('select');
          for (const v of opts) s.add(new Option(v, v, false, v === S[key]));
          s.addEventListener('change', () => (S[key] = s.value));
          return s;
        };
        f('Call sign', mk(['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo'], 'unit'));
        f('Side', mk(['red', 'blue', 'green'], 'side'));
        group('2. Members (from the library: how many of each)');
        if (!lib.length) {
          const p = document.createElement('p');
          p.textContent = 'The library is empty: design agents in the Agent tab and 💾 Save them, or start from these.';
          const add = document.createElement('button');
          add.className = 'ov-btn';
          add.dataset.id = 'presets';
          add.textContent = '+ Knight, samurai, rifleman, a dog, a jeep';
          add.addEventListener('click', () => {
            for (const a of AGENT_PRESETS) putAgent(lib, a);
            saveLibrary(lib);
            draw();
          });
          left.append(p, add);
        }
        const summary = () => {
          const m = lib.flatMap((a) => Array.from({ length: S.counts[a.name] ?? 0 }, () => a));
          const by = (k) => m.filter((a) => a.kind === k).length;
          return `${by('human')} men, ${by('dog')} dogs, ${by('animal')} animals, ${by('vehicle') + (S.vehicle !== 'none' ? 1 : 0)} vehicles; ${S.tactics.length} tactics drilled`;
        };
        const sum = document.createElement('p');
        sum.style.color = '#9aa0a6';
        for (const kind of KINDS) {
          const of = lib.filter((a) => a.kind === kind);
          if (!of.length) continue;
          const sub = document.createElement('div');
          sub.style.cssText = 'color:#9aa0a6;font-size:12px;margin-top:6px';
          sub.textContent = KIND_LABELS[kind].replace(/ \(.*/, '') + 's';
          left.append(sub);
          for (const a of of) {
            const n = document.createElement('input');
            n.type = 'number';
            n.min = 0;
            n.max = 12;
            n.value = S.counts[a.name] ?? 0;
            n.style.width = '60px';
            n.addEventListener('input', () => {
              S.counts[a.name] = Math.max(0, Math.min(12, +n.value || 0));
              sum.textContent = summary();
            });
            f(`${a.name} (${describeAgent(a)})`, n).dataset.member = a.name;
          }
        }
        const veh = mk(Object.keys(SQUAD_VEHICLES), 'vehicle');
        veh.addEventListener('change', () => (sum.textContent = summary()));
        f('Vehicle (besides its members)', veh);
        sum.textContent = summary();
        left.append(sum);
        // the tactics: the squad's tree (ai/squadSkills.js)
        group('3. Tactics: what the team has drilled together (its skill tree as a group)', right);
        for (const [, D] of Object.entries(SQUAD_TREE)) {
          const g = document.createElement('div');
          g.className = 'ov-group';
          g.style.color = '#ccc';
          g.textContent = `${D.icon ? D.icon + ' ' : ''}${D.label} (${Object.keys(D.nodes).filter((id) => S.tactics.includes(id)).length} of ${Object.keys(D.nodes).length})`;
          right.append(g);
          const grid = document.createElement('div');
          grid.className = 'ov-grid';
          for (const [id, N] of Object.entries(D.nodes)) {
            const c = document.createElement('button');
            const on = S.tactics.includes(id);
            c.className = 'ov-card' + (on ? ' on' : '');
            c.dataset.tactic = id;
            c.append(N.label);
            const sm = document.createElement('small');
            sm.textContent = `tier ${N.tier}${N.requires?.length ? ` · needs ${N.requires.join(', ')}` : ''}`;
            c.append(sm);
            c.addEventListener('click', () => {
              S.tactics = on ? S.tactics.filter((q) => q !== id) : [...S.tactics, id, ...(N.requires ?? []).filter((q) => !S.tactics.includes(q))];
              draw();
            });
            grid.append(c);
          }
          right.append(grid);
        }
        const go = document.createElement('button');
        go.className = 'ov-btn main';
        go.textContent = 'Place in the world';
        go.addEventListener('click', () => {
          const members = lib.flatMap((a) => Array.from({ length: S.counts[a.name] ?? 0 }, () => a));
          if (!members.some((a) => a.kind === 'human')) return alert('A squad needs at least one man.');
          if (!o.placeSquad) return alert('Open the Rig from the editor (Edit world) to place it in a world.');
          o.placeSquad(squadFromAgents({ name: S.name, unit: S.unit, side: S.side, members, tactics: S.tactics, vehicle: S.vehicle }));
          close();
        });
        left.append(go);
      };
      draw();
    },
  });
}
