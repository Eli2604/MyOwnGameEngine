/**
 * The 👥 Groups module's panels (the DOM only: src/groups/stage.js adds the stage's view; the tests
 * drive this with test/fakeDom.js). Laid out by the editor's layout rule (rig/layout.js,
 * docs/engine/editor-and-tools.md "The editor's layout"):
 *
 *   left dock    the outliner: the group's members, one line each (the leader first), its summary
 *   right dock   the properties: the active section's panel only
 *   bottom strip the stage's own tools, in the Behaviour section only: ▶ Preview, ⏸, ↺ Reset, ⚠ Threat
 *   bar          the sections in the top bar's second row: Members · Formation · Behaviour · Home area · Place
 *
 * The sections:
 *   Members    its name (renamed in the library), kind, side, call sign, notes; its members: the
 *              library's agents with counts (the Rig's squad designer moved here: humans, dogs, animals,
 *              vehicles), species with counts (birds, deer, sheep, wolves, fish, apes)
 *   Formation  a line, a wedge, a column, a circle, a loose herd, a flock cloud; spacing; facing
 *   Behaviour  its mode and its settings: squad tactics (the squad's tree, ai/squadSkills.js), a patrol
 *              route (points with waits, posts), a crew's vehicle, flocking (separation, alignment,
 *              cohesion, wander), grazing (moving on), following the leader, fleeing (at, to), the threat
 *   Home area  a radius, or a polygon (its corners)
 *   Place      into the scene (Edit world) as one object; the library exported and imported as JSON
 *
 * Every change is saved to the group in the library a moment later (as the Rig's agents are).
 *
 *   const P = mountGroupsPanel(root, { toolbar, groups(), agents(), save(lib), groupId, onGroup(G),
 *                                      onChange(G), place(G), preview: { play, pause, reset, threat } });
 *   P.select(id); P.section('formation'); P.group(); P.reload();
 */
import { GROUP_KINDS, GROUP_CATS, SIDES, UNITS, FORMATIONS, BEHAVIOURS, GROUP_SPECIES, normalizeGroup, describeGroup, memberList, renameGroup, putGroup, newGroup, groupTemplatesFor, exportGroups, importGroups, homePolygon } from '../ai/groups.js';
import { KINDS, KIND_LABELS, describeAgent, SQUAD_VEHICLES } from '../ai/agents.js';
import { SQUAD_TREE } from '../ai/squadSkills.js';
import { openOverlay, setOverlaySection } from '../ui/overlay.js';

/** The sections, in the bar's order. */
export const GROUP_SECTIONS = [
  ['members', 'Members', 'Who is in it: agents of the library and species, how many of each; its name, kind, side'],
  ['formation', 'Formation', 'How they stand: a line, a wedge, a column, a circle, a loose herd, a flock cloud'],
  ['behaviour', 'Behaviour', 'What they do: tactics, a patrol route, a crew’s vehicle, flocking, grazing, following the leader, fleeing; ▶ Preview it'],
  ['home', 'Home area', 'Where they keep to: a radius or a polygon'],
  ['place', 'Place', 'Into the scene (Edit world) as one object; export and import'],
];

const mk = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};
const btn = (text, fn, title = '', cls = '', id = '') => {
  const b = mk('button', cls, text);
  b.type = 'button';
  if (title) b.title = title;
  if (id) b.dataset.id = id;
  b.addEventListener('click', fn);
  return b;
};
function field(label, input) {
  const r = mk('label', 'gf');
  r.append(mk('span', null, label), input);
  return r;
}
function select(opts, value, onChange, id = '') {
  const s = mk('select');
  if (id) s.dataset.id = id;
  for (const [v, l] of opts) s.add(new Option(l, v, false, v === value));
  s.value = value;
  s.addEventListener('change', () => onChange(s.value));
  return s;
}
function num(value, min, max, step, onChange, id = '') {
  const n = mk('input');
  n.type = 'number';
  n.min = min;
  n.max = max;
  n.step = step;
  n.value = value;
  if (id) n.dataset.id = id;
  n.addEventListener('input', () => onChange(Math.max(min, Math.min(max, +n.value || 0))));
  return n;
}
function slider(label, value, min, max, step, onChange, id = '') {
  const r = mk('label', 'sl');
  const i = mk('input');
  i.type = 'range';
  i.min = min;
  i.max = max;
  i.step = step;
  i.value = value;
  if (id) i.dataset.id = id;
  const o = mk('output', null, String(value));
  i.addEventListener('input', () => {
    o.textContent = i.value;
    onChange(+i.value);
  });
  r.append(mk('span', null, label), i, o);
  return r;
}
function check(label, value, onChange, id = '') {
  const r = mk('label', 'ck');
  const i = mk('input');
  i.type = 'checkbox';
  i.checked = !!value;
  if (id) i.dataset.id = id;
  i.addEventListener('change', () => onChange(!!i.checked));
  r.append(i, mk('span', null, ` ${label}`));
  return r;
}

export function mountGroupsPanel(root, o = {}) {
  const groups = () => o.groups?.() ?? [];
  const agents = () => o.agents?.() ?? [];
  let lib = groups();
  let G = lib.find((g) => g.id === o.groupId) ?? lib[0] ?? null;
  let active = 'members';
  let saveT = null;
  const status = { text: '' };

  const list = mk('div', 'ed-outliner grp-list');
  list.dataset.id = 'grpList';
  const props = mk('div', 'ed-props grp-props');
  props.dataset.id = 'grpProps';
  const strip = mk('div', 'grp-strip');
  strip.dataset.id = 'grpStrip';
  root.append(list, props, strip);
  // the sections in the bar's second row
  const tabs = mk('div', 'grpTabs');
  const tabBtns = {};
  for (const [k, label, title] of GROUP_SECTIONS) {
    const b = btn(label, () => section(k), title, 'tool', `grpTab-${k}`);
    b.dataset.section = k;
    tabBtns[k] = b;
    tabs.append(b);
  }
  const readout = mk('span', 'grp-read');
  if (o.toolbar) o.toolbar.replaceChildren(tabs, readout);

  /** Saved to the library a moment later (or at once: now). */
  function touch(now = false) {
    if (!G) return;
    G = normalizeGroup(G);
    status.text = '● Saving…';
    drawList();
    o.onChange?.(G);
    clearTimeout(saveT);
    const doSave = () => {
      lib = groups();
      putGroup(lib, G);
      const ok = o.save?.(lib) ?? true;
      status.text = ok ? `✓ Saved: "${G.name}"` : '⚠ Not kept: the browser’s storage is off or full';
      drawList();
    };
    if (now) doSave();
    else saveT = setTimeout(doSave, 300);
  }

  function drawList() {
    list.replaceChildren();
    const h = mk('h3', null, G ? `${GROUP_KINDS[G.kind].icon} ${G.name}` : 'No group');
    list.append(h);
    if (!G) {
      list.append(mk('p', 'hint', 'Make one in the top bar: 👥 Groups ▾ › + New group…'));
      return;
    }
    list.append(mk('h4', null, 'Members'));
    const L = memberList(G, agents());
    const box = mk('div', 'list');
    box.dataset.id = 'grpMembers';
    L.forEach((m, k) => {
      const name = m.agent ? `${m.agent.name} (${describeAgent(m.agent)})` : GROUP_SPECIES[m.species]?.label ?? m.species;
      const b = mk('button', k === 0 ? 'leader' : '', `${k === 0 ? '★ ' : ''}${k + 1}. ${name}`);
      b.type = 'button';
      b.dataset.member = String(k);
      b.title = k === 0 ? 'The leader (the others follow him)' : '';
      b.addEventListener('click', () => o.onMember?.(k));
      box.append(b);
    });
    if (!L.length) box.append(mk('p', 'hint', 'No members yet: add them in Members.'));
    list.append(box);
    list.append(mk('p', 'hint', describeGroup(G, agents())));
    const st = mk('p', 'grp-status', status.text);
    st.dataset.id = 'grpStatus';
    list.append(st);
    readout.textContent = `${L.length} members · ${FORMATIONS[G.formation.shape].label.toLowerCase()} · ${G.behaviour.mode}`;
  }

  /* ---------------- the sections ---------------- */
  function drawMembers(to) {
    const name = mk('input');
    name.type = 'text';
    name.value = G.name;
    name.dataset.id = 'grpName';
    name.addEventListener('change', () => {
      lib = groups();
      const n = name.value.trim();
      if (!n || n === G.name) return;
      if (!renameGroup(lib, G.id, n) && lib.some((q) => q.id === G.id)) return void (name.value = G.name);
      G.name = n;
      touch(true);
      o.onGroup?.(G);
    });
    to.append(field('Name', name));
    to.append(field('Kind', select(Object.entries(GROUP_KINDS).map(([k, K]) => [k, `${K.icon} ${K.label}`]), G.kind, (v) => ((G = normalizeGroup({ ...G, kind: v, formation: { shape: GROUP_KINDS[v].formation }, behaviour: { ...G.behaviour, mode: GROUP_KINDS[v].behaviour } })), touch(), draw()), 'grpKind')));
    to.append(field('Side', select(Object.entries(SIDES).map(([k, S]) => [k, S.label]), G.side, (v) => ((G.side = v), touch()), 'grpSide')));
    if (GROUP_KINDS[G.kind].cat === 'units') to.append(field('Call sign', select(UNITS.map((u) => [u, u]), G.unit, (v) => ((G.unit = v), touch()), 'grpUnit')));
    const notes = mk('textarea');
    notes.rows = 2;
    notes.value = G.notes;
    notes.addEventListener('input', () => ((G.notes = notes.value), touch()));
    to.append(field('Notes', notes));
    // the library's agents, how many of each (the squad designer's members)
    const lab = mk('div', 'lab', 'From the agent library (how many of each)');
    to.append(lab);
    const A = agents();
    const count = (name) => G.members.find((m) => m.agent === name)?.count ?? 0;
    const setCount = (name, n) => {
      const i = G.members.findIndex((m) => m.agent === name);
      if (n <= 0) i >= 0 && G.members.splice(i, 1);
      else if (i >= 0) {
        G.members[i].count = n;
        delete G.members[i].agentDef;
      } else G.members.push({ agent: name, count: n });
      touch();
    };
    const order = GROUP_KINDS[G.kind].cat === 'units' ? KINDS : [...KINDS].reverse();
    for (const kind of order) {
      const of = A.filter((a) => a.kind === kind);
      if (!of.length) continue;
      to.append(mk('div', 'sub', KIND_LABELS[kind].replace(/ \(.*/, '') + 's'));
      for (const a of of) {
        const r = field(`${a.name} (${describeAgent(a)})`, num(count(a.name), 0, 24, 1, (n) => setCount(a.name, n)));
        r.dataset.member = a.name;
        to.append(r);
      }
    }
    // species, how many of each
    to.append(mk('div', 'lab', 'Species (how many of each)'));
    const sp = G.members.filter((m) => m.species);
    sp.forEach((m) => {
      const r = mk('div', 'row');
      r.dataset.species = m.species;
      r.append(
        select(Object.entries(GROUP_SPECIES).map(([k, S]) => [k, S.label]), m.species, (v) => ((m.species = v), touch(), draw())),
        num(m.count, 1, 200, 1, (n) => ((m.count = n), touch())),
        btn('✕', () => ((G.members = G.members.filter((q) => q !== m)), touch(), draw()), 'Take them out', 'x'),
      );
      to.append(r);
    });
    const first = { flock: 'starling', herd: 'deer', pack: 'wolf', school: 'sardine', troop: 'gorilla' }[G.kind] ?? 'deer';
    to.append(btn('+ Species', () => (G.members.push({ species: GROUP_SPECIES[first] ? first : Object.keys(GROUP_SPECIES)[0], count: 6 }), touch(), draw()), 'Animals of a species, how many', '', 'grpAddSpecies'));
  }

  function drawFormation(to) {
    const shapes = mk('div', 'grid');
    for (const [k, F] of Object.entries(FORMATIONS)) {
      const b = btn(F.label, () => ((G.formation = { ...G.formation, shape: k, spacing: F.spacing }), touch(), draw()), '', k === G.formation.shape ? 'on' : '', `grpShape-${k}`);
      b.setAttribute('aria-pressed', String(k === G.formation.shape));
      shapes.append(b);
    }
    to.append(mk('div', 'lab', 'Formation'), shapes);
    to.append(slider('Spacing (m)', G.formation.spacing, 0.3, 12, 0.1, (v) => ((G.formation.spacing = v), touch()), 'grpSpacing'));
    to.append(slider('Facing (°)', G.formation.facing, -180, 180, 5, (v) => ((G.formation.facing = v), touch()), 'grpFacing'));
    to.append(mk('p', 'hint', 'The leader (★, the first member) at the front; the others in their places behind him, turned as he is when they move.'));
  }

  function drawBehaviour(to) {
    const B = G.behaviour;
    to.append(field('Behaviour', select(Object.entries(BEHAVIOURS), B.mode, (v) => ((B.mode = v), touch(), draw()), 'grpMode')));
    to.append(check('Follow the leader', B.follow, (v) => ((B.follow = v), touch()), 'grpFollow'));
    to.append(check('Flee from threats', B.flee.on, (v) => ((B.flee.on = v), touch(), draw()), 'grpFlee'));
    if (B.flee.on) {
      to.append(slider('Flee: alarmed at (m)', B.flee.at, 1, 120, 1, (v) => ((B.flee.at = v), touch())));
      to.append(slider('Flee: calm again at (m)', B.flee.to, 2, 200, 1, (v) => ((B.flee.to = v), touch())));
    }
    if (B.mode === 'tactics' || B.mode === 'crew' || B.mode === 'patrol') {
      to.append(mk('div', 'lab', 'Tactics: what the team has drilled together (its skill tree as a group)'));
      for (const D of Object.values(SQUAD_TREE)) {
        to.append(mk('div', 'sub', `${D.label} (${Object.keys(D.nodes).filter((id) => B.tactics?.includes(id)).length} of ${Object.keys(D.nodes).length})`));
        const grid = mk('div', 'grid');
        for (const [id, N] of Object.entries(D.nodes)) {
          const on = !!B.tactics?.includes(id);
          const c = btn(N.label, () => {
            const t = B.tactics ?? [];
            B.tactics = on ? t.filter((q) => q !== id) : [...t, id, ...(N.requires ?? []).filter((q) => !t.includes(q))];
            touch();
            draw();
          }, `tier ${N.tier}${N.requires?.length ? ` · needs ${N.requires.join(', ')}` : ''}`, on ? 'on' : '');
          c.dataset.tactic = id;
          grid.append(c);
        }
        to.append(grid);
      }
    }
    if (B.mode === 'tactics') {
      to.append(slider('Threat X (m from the group)', B.threat[0], -60, 60, 0.5, (v) => ((B.threat[0] = v), touch())));
      to.append(slider('Threat Z (m)', B.threat[1], -60, 60, 0.5, (v) => ((B.threat[1] = v), touch())));
    }
    if (B.mode === 'crew') to.append(field('Vehicle', select(Object.keys(SQUAD_VEHICLES).map((k) => [k, k]), B.vehicle, (v) => ((B.vehicle = v), touch()), 'grpVehicle')));
    if (B.mode === 'patrol') {
      to.append(mk('div', 'lab', 'Route (m from the group; a post: they wait and look round)'));
      to.append(field('Order', select([['loop', 'loop'], ['back and forth', 'back and forth'], ['one way', 'one way']], B.order, (v) => ((B.order = v), touch()))));
      const R = B.route;
      R.forEach((q, k) => {
        const r = mk('div', 'row');
        r.dataset.point = String(k);
        r.append(
          mk('span', null, `${k + 1}.`),
          num(q.x, -200, 200, 0.5, (v) => ((q.x = v), touch())),
          num(q.z, -200, 200, 0.5, (v) => ((q.z = v), touch())),
          num(q.wait, 0, 600, 1, (v) => ((q.wait = v), touch())),
          check('post', q.post, (v) => ((v ? (q.post = true) : delete q.post), touch())),
          btn('✕', () => (R.splice(k, 1), touch(), draw()), 'Take the point out', 'x'),
        );
        to.append(r);
      });
      to.append(btn('+ Point', () => {
        const l = R.at(-1) ?? { x: 0, z: 0 };
        R.push({ x: l.x + 8, z: l.z, wait: 0 });
        touch();
        draw();
      }, 'A point after the last', '', 'grpAddPoint'));
      to.append(mk('p', 'hint', 'Placed in a scene, the route is the object’s patrol path: drawn and edited in Edit world with ◇ Patrols.'));
    }
    if (B.mode === 'flock') {
      to.append(mk('div', 'lab', 'Flocking'));
      for (const [k, label] of [['separation', 'Separation'], ['alignment', 'Alignment'], ['cohesion', 'Cohesion'], ['wander', 'Wander (towards a target in the home area)']]) to.append(slider(label, B.flock[k], 0, 3, 0.05, (v) => ((B.flock[k] = v), touch()), `grpFlock-${k}`));
      to.append(slider('Speed (m/s)', B.flock.speed, 0.2, 20, 0.1, (v) => ((B.flock.speed = v), touch())));
    }
    if (B.mode === 'graze' || B.mode === 'follow') {
      to.append(mk('div', 'lab', B.mode === 'graze' ? 'Grazing and moving on' : 'The leader wanders'));
      to.append(slider('Move on after (s)', B.graze.moveOn, 2, 300, 1, (v) => ((B.graze.moveOn = v), touch())));
      if (B.mode === 'graze') to.append(slider('Grazing pace (m/s)', B.graze.speed, 0.05, 3, 0.05, (v) => ((B.graze.speed = v), touch())));
    }
  }

  function drawHome(to) {
    const H = G.home;
    to.append(field('Home area', select([['radius', 'A radius round it'], ['polygon', 'A polygon']], H.shape, (v) => {
      if (v === 'polygon' && !(H.points?.length >= 3)) H.points = homePolygon({ r: H.r }).filter((_, k) => k % 3 === 0);
      H.shape = v;
      touch();
      draw();
    }, 'grpHomeShape')));
    if (H.shape === 'radius') to.append(slider('Radius (m)', H.r, 2, 200, 1, (v) => ((H.r = v), touch()), 'grpHomeR'));
    else {
      H.points.forEach((q, k) => {
        const r = mk('div', 'row');
        r.dataset.corner = String(k);
        r.append(mk('span', null, `${k + 1}.`), num(q[0], -400, 400, 0.5, (v) => ((q[0] = v), touch())), num(q[1], -400, 400, 0.5, (v) => ((q[1] = v), touch())), btn('✕', () => (H.points.length > 3 && H.points.splice(k, 1), touch(), draw()), 'Take the corner out', 'x'));
        to.append(r);
      });
      to.append(btn('+ Corner', () => (H.points.push([...(H.points.at(-1) ?? [0, 0])].map((v) => v + 4)), touch(), draw()), '', '', 'grpAddCorner'));
    }
    to.append(mk('p', 'hint', 'They keep to it: a flock wheels back into it, a herd’s goal is in it, a leader wanders it. Placed, it is round where the group stands, and turns with it.'));
  }

  function drawPlace(to) {
    to.append(mk('p', null, `${GROUP_KINDS[G.kind].icon} ${G.name}: ${describeGroup(G, agents())}.`));
    const go = btn('＋ Place in the scene', () => o.place?.(G), 'Into the scene in Edit world, where the view looks, as one object (its members in formation, its behaviour kept)', 'big', 'grpPlace');
    to.append(go);
    to.append(mk('p', 'hint', `In Edit world: + Add › From Groups too. The Story names it: "${G.name}" (a condition: the group's members down, or seen).`));
    to.append(mk('div', 'lab', 'The library'));
    to.append(btn('⤓ Export JSON', () => o.exportJson?.(exportGroups([G], agents()), `${G.name}.group.json`), 'This group as a JSON file (with its agents)', '', 'grpExport'));
    to.append(btn('⤓ Export all', () => o.exportJson?.(exportGroups(groups(), agents()), 'groups.json'), 'Every group of the library', '', 'grpExportAll'));
    to.append(btn('⤒ Import JSON…', () => o.importJson?.((text) => {
      lib = groups();
      const added = importGroups(lib, text);
      o.save?.(lib);
      if (added[0]) pick(added[0].id);
      return added;
    }), 'Groups from a JSON file into the library', '', 'grpImport'));
  }

  function draw() {
    for (const [k, b] of Object.entries(tabBtns)) {
      b.classList.toggle('on', k === active);
      b.setAttribute('aria-pressed', String(k === active));
    }
    root.dataset.section = active;
    drawList();
    props.replaceChildren();
    strip.hidden = active !== 'behaviour' || !G;
    if (!G) return;
    const panel = mk('div', 'panel');
    panel.dataset.section = active;
    panel.append(mk('div', 'lab', GROUP_SECTIONS.find((s) => s[0] === active)[1]));
    ({ members: drawMembers, formation: drawFormation, behaviour: drawBehaviour, home: drawHome, place: drawPlace })[active](panel);
    props.append(panel);
  }

  // the strip: the preview's transport (the Behaviour section's)
  const play = btn('▶ Preview', () => o.preview?.play?.(), 'Play the behaviour in a small area', '', 'grpPlay');
  const pause = btn('⏸', () => o.preview?.pause?.(), 'Pause', '', 'grpPause');
  const reset = btn('↺ Reset', () => o.preview?.reset?.(), 'Back in formation', '', 'grpReset');
  const threat = btn('⚠ Threat', () => o.preview?.threat?.(), 'A threat comes near them (do they flee?)', '', 'grpThreat');
  strip.append(play, pause, reset, threat);

  function section(k) {
    if (!GROUP_SECTIONS.some((s) => s[0] === k)) return;
    active = k;
    // (the overlays opened in a section are shown with it only: ui/overlay.js)
    setOverlaySection('groups', k);
    draw();
    o.onSection?.(k);
  }
  function pick(id) {
    lib = groups();
    const g = lib.find((q) => q.id === id) ?? lib.find((q) => q.name === id);
    if (!g) return null;
    G = normalizeGroup(JSON.parse(JSON.stringify(g)));
    status.text = '';
    draw();
    o.onGroup?.(G);
    o.onChange?.(G);
    return G;
  }
  draw();
  return {
    el: { list, props, strip, tabs },
    sections: GROUP_SECTIONS.map((s) => s[0]),
    section,
    active: () => active,
    select: pick,
    group: () => G,
    reload: () => (G ? pick(G.id) : ((lib = groups()), (G = lib[0] ?? null), draw(), G)),
    flush: () => (clearTimeout(saveT), G && touch(true)),
  };
}

/**
 * "+ New group…" (the top bar's 👥 Groups picker): its name, its kind, what it starts from (blank, a
 * preset of that kind, a copy of one in the library). Created in the library and saved; onCreate(G).
 */
export function openNewGroup(lib, { onCreate, save = null, host = null } = {}) {
  const S = { name: '', kind: 'squad', from: 'p:preset-fireteam' };
  return openOverlay({
    title: 'New group',
    subtitle: 'Its name, its kind, and what it starts from (then made in 👥 Groups: members, formation, behaviour, home area)',
    host,
    section: null,
    mount: (body, close) => {
      const draw = () => {
        body.replaceChildren();
        const f = (label, input) => {
          const r = mk('label', 'ov-field');
          r.append(mk('span', null, label), input);
          body.append(r);
        };
        const t = mk('input');
        t.type = 'text';
        t.value = S.name;
        t.placeholder = 'Gate guards, the north herd, the starlings…';
        t.dataset.id = 'ngName';
        t.addEventListener('input', () => (S.name = t.value));
        f('1. Name', t);
        const opts = [];
        for (const [cat, label] of Object.entries(GROUP_CATS)) for (const [k, K] of Object.entries(GROUP_KINDS)) if (K.cat === cat) opts.push([k, `${K.icon} ${K.label} (${label.toLowerCase()})`]);
        f('2. Kind', select(opts, S.kind, (v) => ((S.kind = v), (S.from = groupTemplatesFor(lib, v)[1]?.[0] ?? ''), draw()), 'ngKind'));
        f('3. Start from', select(groupTemplatesFor(lib, S.kind), S.from, (v) => (S.from = v), 'ngFrom'));
        const go = mk('button', 'ov-btn main', 'Create');
        go.dataset.id = 'ngCreate';
        go.addEventListener('click', () => {
          const g = newGroup(lib, { name: S.name.trim(), kind: S.kind, from: S.from });
          save?.(lib);
          close();
          onCreate?.(g);
        });
        body.append(go);
      };
      draw();
    },
  });
}
