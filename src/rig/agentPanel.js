import { LOOKS, KINDS, normalizeAgent, loadLibrary, saveLibrary, putAgent, squadFromAgents, SQUAD_VEHICLES } from '../ai/agents.js';
import { BREEDS } from '../models/dog.js';
import { SQUAD_TREE, squadPreset } from '../ai/squadSkills.js';
import { openOverlay } from '../ui/overlay.js';

/**
 * The Rig's Agent tab (PLAN3 V): the selected figure as an agent to keep: its name, its kind (a
 * human: who it is deployed as, its skills and gear are the Skills and Gear tabs'; a dog: its breed,
 * size and skills), its looks (clothing, skin, hair, tattoos, chains, ropes: shown on the figure as
 * they are set), saved to the library (ai/agents.js), loaded back. 🪖 Squad designer…: a squad of
 * agents from the library (its name, call sign, side, members, vehicle, its tactics as a group:
 * ai/squadSkills.js), placed in the world (opts.placeSquad).
 *
 * mountAgentPanel(el, { selected: () => the rig's selected human, apply: () => (redraw), placeSquad(node) })
 */
export function mountAgentPanel(el, o) {
  const lib = loadLibrary();
  let A = normalizeAgent({ name: 'Soldier' });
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
    for (const v of opts) s.add(new Option(v, v, false, v === value));
    s.addEventListener('change', () => on(s.value));
    return s;
  };
  // the figure's own (its archetype, kit, tree), with this tab's name, kind and looks
  const fromFigure = () => {
    const e = o.selected();
    return normalizeAgent({ ...A, archetype: e?.archetype ?? A.archetype, skill: e?.skill ?? A.skill, kit: e?.kit ? { ...e.kit } : A.kit, skills: e?.skills ?? null });
  };
  const show = () => {
    const e = o.selected();
    if (e?.fig?.setLooks && A.kind === 'human') e.fig.setLooks(A.looks);
    o.apply?.();
  };
  const draw = () => {
    el.replaceChildren();
    el.append(field('Name', inp('text', A.name, (v) => (A.name = v))));
    el.append(field('Kind', sel(KINDS, A.kind, (v) => ((A = normalizeAgent({ ...A, kind: v })), draw()))));
    if (A.kind === 'human') {
      const h = document.createElement('div');
      h.className = 'lab';
      h.textContent = 'Clothing and looks (deployed as, skills and gear: the Skills and Gear tabs)';
      el.append(h);
      for (const [k, F] of Object.entries(LOOKS)) {
        const v = A.looks[k];
        const set = (x) => ((A.looks[k] = x), show());
        el.append(field(F.label, F.options ? sel(F.options, v, set) : typeof F.value === 'boolean' ? inp('checkbox', v, set) : typeof F.value === 'number' ? Object.assign(inp('range', v, set), { min: F.min, max: F.max, step: F.step }) : inp('color', v, set)));
      }
    } else {
      const h = document.createElement('div');
      h.className = 'lab';
      h.textContent = 'The dog (drawn in the world: models/dog.js)';
      el.append(h);
      el.append(field('Breed', sel(Object.keys(BREEDS), A.dog.breed, (v) => (A.dog.breed = v))));
      for (const k of ['size', 'tracking', 'hunting', 'guarding', 'search']) el.append(field(k[0].toUpperCase() + k.slice(1), Object.assign(inp('range', A.dog[k], (v) => (A.dog[k] = v)), { min: k === 'size' ? 0.6 : 0, max: k === 'size' ? 1.3 : 1, step: 0.05 })));
    }
    const row = document.createElement('div');
    row.className = 'row';
    const b = (label, fn, title = '') => {
      const x = document.createElement('button');
      x.type = 'button';
      x.textContent = label;
      x.title = title;
      x.addEventListener('click', fn);
      row.append(x);
    };
    b('💾 Save agent', () => {
      putAgent(lib, A.kind === 'human' ? fromFigure() : A);
      saveLibrary(lib);
      draw();
    }, 'Into the library (this browser): a squad can be made of it');
    b('🪖 Squad designer…', () => squadDesigner(lib, o), 'A squad of agents from the library: placed in the world');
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
      n.textContent = `${a.name} · ${a.kind === 'dog' ? `dog (${a.dog.breed})` : a.archetype}`;
      const load = document.createElement('button');
      load.type = 'button';
      load.textContent = 'Load';
      load.addEventListener('click', () => {
        A = normalizeAgent(a);
        const e = o.selected();
        if (e && A.kind === 'human') {
          e.archetype = A.archetype;
          if (A.kit) e.kit = { ...A.kit };
          e.skills = A.skills;
          if (e.fig) e.fig.skills = A.skills ?? undefined;
          o.reload?.(e);
        }
        show();
        draw();
      });
      const del = document.createElement('button');
      del.type = 'button';
      del.textContent = '✕';
      del.title = 'Delete it from the library';
      del.addEventListener('click', () => {
        lib.splice(lib.indexOf(a), 1);
        saveLibrary(lib);
        draw();
      });
      r.append(n, load, del);
      el.append(r);
    }
  };
  draw();
  return { refresh: draw, agent: () => A };
}

/** The squad designer (an overlay): its name, call sign, side, members from the library, vehicle, tactics. */
export function squadDesigner(lib, o) {
  const S = { name: 'Squad', unit: 'Alpha', side: 'red', counts: {}, vehicle: 'none', tactics: squadPreset('regular') };
  openOverlay({
    title: 'Squad designer',
    subtitle: 'A squad of agents from the library: its members, its vehicle, its tactics as a group',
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
        row.append(left, right);
        body.append(row);
        const f = (label, input) => {
          const r = document.createElement('label');
          r.className = 'ov-field';
          const s = document.createElement('span');
          s.textContent = label;
          r.append(s, input);
          left.append(r);
        };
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
        f('Vehicle', mk(Object.keys(SQUAD_VEHICLES), 'vehicle'));
        const h = document.createElement('div');
        h.className = 'ov-group';
        h.textContent = 'Members (from the library: how many of each)';
        left.append(h);
        if (!lib.length) left.append(Object.assign(document.createElement('p'), { textContent: 'The library is empty: design agents in the Agent tab and 💾 Save them.' }));
        for (const a of lib) {
          const n = document.createElement('input');
          n.type = 'number';
          n.min = 0;
          n.max = 12;
          n.value = S.counts[a.name] ?? 0;
          n.style.width = '60px';
          n.addEventListener('input', () => (S.counts[a.name] = Math.max(0, Math.min(12, +n.value || 0))));
          f(`${a.name} (${a.kind === 'dog' ? 'dog' : a.archetype})`, n);
        }
        // the tactics: the squad's tree (ai/squadSkills.js)
        const ht = document.createElement('div');
        ht.className = 'ov-group';
        ht.textContent = 'Tactics: what the team has drilled together';
        right.append(ht);
        for (const [, D] of Object.entries(SQUAD_TREE)) {
          const g = document.createElement('div');
          g.className = 'ov-group';
          g.style.color = '#ccc';
          g.textContent = D.label;
          right.append(g);
          const grid = document.createElement('div');
          grid.className = 'ov-grid';
          for (const [id, N] of Object.entries(D.nodes)) {
            const c = document.createElement('button');
            const on = S.tactics.includes(id);
            c.className = 'ov-card' + (on ? ' on' : '');
            c.append(N.label);
            const sm = document.createElement('small');
            sm.textContent = `tier ${N.tier}${N.requires ? ` · needs ${N.requires.join(', ')}` : ''}`;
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
          o.placeSquad?.(squadFromAgents({ name: S.name, unit: S.unit, side: S.side, members, tactics: S.tactics, vehicle: S.vehicle }));
          close();
        });
        left.append(go);
      };
      draw();
    },
  });
}
