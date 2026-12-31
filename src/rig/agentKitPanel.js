import { mk } from '../ui/dom.js';
import {
  HAND_WEAPONS, WEAPON_GROUPS, dualOk, SHIELD_KINDS, SHIELD_MATS, DESIGNS, TOOLS, ARMOUR_LAYERS, ARMOUR_ORDER, ARMOUR_METALS, OVER, FOOTWEAR, footSpecOf, WANDS,
  HEADGEAR, FACEGEAR, ACCESSORIES, LIMBS, LIMB_STATES, MARK_SPOTS, TATTOOS, JEWELLERY, MAX_IMAGE, normalizeGear, normalizeMarks, limbEffects, imageOk, KIT_ITEMS, setKitItem, ANIMAL_CLOTH, ANIMAL_BAGS, PISTOLS, HOLSTERS,
} from '../ai/agentKit.js';
import { loadSummary } from '../ai/loadout.js';
import { weaponChoices } from './heldWeapon.js';
import { knows } from '../ai/skills.js';
import { libraryEntries, getEntry } from '../objects/modelLibrary.js';
import { attachPoints, ATTACH_KEYS, pointLabel } from './attachPoints.js';
import { soleView } from './soleView.js';
import { jewelPickers } from './headJewelPanel.js';
import { bandageEditor } from './bandagePanel.js';
import { JEWEL_METALS } from '../sim/headJewellery.js';
import { TACK, tackOffer } from '../sim/animalTack.js';
import { ANIMAL_LEADS, ANIMAL_TACK, KIT_OBJECTS } from '../ai/agentKit.js';
import { sightValue } from '../sim/eyeSight.js';
import { BODY_SCARS, BODY_SCAR_MAX, bodyScarAt, normalizeBodyScars } from '../sim/bodyScars.js';
import { FACE_MARKS, FACE_MARK_KINDS, normalizeFaceMarks } from '../sim/faceMarks.js';

/**
 * The kit sections (PLAN3 EV): what the agent carries and wears, each choice optional
 * ("none" allowed), shown on him at once on the shared editor stage (the Rig's figure: the stage's setKit puts the kit
 * on him, operator/kitGear.js draws it), saved with the agent (his kit's gear, his looks' marks and jewellery, his body's
 * scars: ai/agents.js) and so in the squads and the scene files. Its groups (each folds):
 *
 *   Hand weapons      the weapon (knives, swords, axes, polearms, maces and hammers, bows, firearms), the hand, a second
 *                     one in the other hand (as his tree's dualWield allows), where it is sheathed, drawn or sheathed,
 *                     a spear's banner; what his tree lets him do with it (throw it, two at once)
 *   Shield            its kind, its stuff, its painted design in two colours or a picture chosen from a file
 *   Armour and clothing   the layers as worn (a gambeson, mail, lamellar, a breastplate, plate arms and legs) and their
 *                     metal; a cloak, a mantle, a surcoat or a tabard over them and its colour; his garments by
 *                     pattern (the Looks tab)
 *   Head and face     a helmet, a knight's helm, a nasal helm, a cap, a hat, a hood; a gas mask, a balaclava, a carnival
 *                     or a ritual mask
 *   Footwear (the kind, and the sole's length, width, tread and groove depth), Equipment (tools on the belt or in the hand),
 *                     Wand or staff (in the hand, on the belt or the back)
 *   Jewellery and accessories   necklaces, rings, a bracelet, earrings and piercings, the metal; the head jewellery
 *                     library's models, a kind each (FEAT-368, rig/headJewelPanel.js); a belt, pouches, a
 *                     chalk bag, a harness
 *   Skin              freckles, bruises, a blind eye; the face's marks of close combat (FEAT-476: a nosebleed, a split lip,
 *                     a black eye, each its side, how bad and its age to see it heal); scars (into his body's skin layer: the sculpt mode's), tattoos
 *                     placed and scaled from a design or a picture
 *   Limbs             each arm and leg sound, weak or paralysed; a crutch; what it leaves him
 *   Bandages          (FEAT-435) on a finger, the hand, the wrist, an arm, a leg, the torso, the head; a pad, a sling; their state
 *                     (rig/bandagePanel.js)
 *   and the weight of it all and what it does to him (ai/loadout.js kitMass, mobility)
 *
 * part: 'gear' draws the Gear & loadout groups (weapons, shield, armour, on him, head and face, worn objects,
 * garments, footwear, equipment, wand, jewellery, weight); 'looks' draws the Looks groups (skin, scars,
 * tattoos, limbs); none: both.
 *
 * mountKitSection(el, { kit(), setKit(kit), looks(), setLooks(L), body(), setBody(B), skills(), fitness(), stats(),
 *   openSculpt(), openTab(t), part? }) → { refresh(), el }
 */
export function mountKitSection(el, o) {
  const root = mk('div', 'agKit');
  root.dataset.id = 'agentKit';
  el.append(root);
  const open = (mountKitSection.open ??= new Set(['weapons']));
  const field = (label, input, title = '') => {
    const r = mk('label', 'sl ag');
    if (title) r.title = title;
    r.append(mk('span', null, label), input);
    return r;
  };
  const sel = (opts, value, on, key = '') => {
    const s = document.createElement('select');
    let group = null;
    for (const v of opts) {
      if (v && v.group) {
        group = document.createElement('optgroup');
        group.label = v.group;
        s.append(group);
        continue;
      }
      const [k, label] = Array.isArray(v) ? v : [v, v];
      (group ?? s).append(new Option(label, k, false, k === value));
    }
    s.value = value;
    if (key) s.dataset.kit = key;
    s.addEventListener('change', () => on(s.value));
    return s;
  };
  const check = (value, on, key = '') => {
    const i = document.createElement('input');
    i.type = 'checkbox';
    i.checked = !!value;
    if (key) i.dataset.kit = key;
    i.addEventListener('change', () => on(i.checked));
    return i;
  };
  const colour = (value, on, key = '') => {
    const i = document.createElement('input');
    i.type = 'color';
    i.value = value;
    if (key) i.dataset.kit = key;
    i.addEventListener('change', () => on(i.value));
    return i;
  };
  const range = (value, min, max, step, on, key = '') => {
    const i = document.createElement('input');
    i.type = 'range';
    Object.assign(i, { min, max, step });
    i.value = value;
    if (key) i.dataset.kit = key;
    i.addEventListener('change', () => on(+i.value));
    return i;
  };
  const button = (label, fn, title = '', key = '') => {
    const b = mk('button', null, label);
    b.type = 'button';
    b.title = title;
    if (key) b.dataset.kit = key;
    b.addEventListener('click', fn);
    return b;
  };
  /** A group that folds (its open state kept while the panel lives). */
  const group = (id, title) => {
    const d = document.createElement('details');
    d.className = 'agKitGroup';
    d.dataset.kitGroup = id;
    d.open = open.has(id);
    d.addEventListener('toggle', () => (d.open ? open.add(id) : open.delete(id)));
    const s = mk('summary', 'lab', title);
    d.append(s);
    root.append(d);
    return d;
  };
  const kit = () => o.kit() ?? {};
  const gear = () => normalizeGear(kit().gear) ?? {};
  /** His gear with these fields changed (undefined: taken off), on him at once. */
  const setGear = (patch) => {
    const k = kit();
    const g = normalizeGear({ ...(k.gear ?? {}), ...patch });
    const next = { ...k };
    if (g) next.gear = g;
    else delete next.gear;
    o.setKit(next);
    refresh();
  };
  const setKitField = (patch) => {
    o.setKit({ ...kit(), ...patch });
    refresh();
  };
  const looks = () => o.looks() ?? {};
  const setLook = (patch) => {
    const L = { ...looks(), ...patch };
    for (const [k, v] of Object.entries(patch)) if (v === undefined) delete L[k];
    o.setLooks(L);
    refresh();
  };
  /** A picture from a file, scaled down to at most 256 px a side (a PNG, else a JPEG to fit MAX_IMAGE): its data URL. */
  const pickImage = (then) => {
    const i = document.createElement('input');
    i.type = 'file';
    i.accept = 'image/*';
    i.addEventListener('change', () => {
      const f = i.files?.[0];
      if (!f) return;
      const r = new FileReader();
      r.onload = () => {
        const im = new Image();
        im.onload = () => {
          const k = Math.min(1, 256 / Math.max(im.width, im.height));
          const c = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(im.width * k)), height: Math.max(1, Math.round(im.height * k)) });
          c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
          let url = c.toDataURL('image/png');
          if (url.length > MAX_IMAGE) url = c.toDataURL('image/jpeg', 0.82);
          if (url.length > MAX_IMAGE) url = c.toDataURL('image/jpeg', 0.6);
          then(imageOk(url));
        };
        im.src = r.result;
      };
      r.readAsDataURL(f);
    });
    i.click();
  };

  function refresh() {
    root.replaceChildren();
    const part = o.part ?? null;
    root.append(mk('div', 'lab', part === 'looks' ? 'Skin, scars, tattoos and limbs' : part === 'animal' ? 'Gear & loadout: cloth, bags and tack' : 'Kit: what he carries and wears'));
    const K = kit();
    const G = gear();
    const L = looks();
    const sk = o.skills?.();
    const can = (id) => !sk || knows({ skills: sk }, id);
    let d;

    if (!part || part === 'gear') {
    /* hand weapons */
    d = group('weapons', '⚔ Hand weapons');
    // (WP-RIGFIX5: every primary of the kit is a choice, the flame gun too: a primary no hand weapon names was a blank field;
    // the kit is the one in his hands, the stage's kit() (rig/heldWeapon.js heldKit))
    const weapons = weaponChoices(HAND_WEAPONS, WEAPON_GROUPS);
    const prim = K.primary ?? 'none';
    d.append(field('Weapon', sel(weapons, prim, (v) => setKitField({ primary: v, ...(v === 'none' ? {} : { sidearm: K.sidearm ?? 'none' }) }), 'primary')));
    const W = HAND_WEAPONS[prim];
    if (W && prim !== 'none') {
      d.append(field('In his', sel([['right', 'Right hand'], ['left', 'Left hand']], G.hand ?? 'right', (v) => setGear({ hand: v === 'left' ? 'left' : undefined }), 'hand')));
      const offs = [['none', 'Nothing'], ...Object.entries(HAND_WEAPONS).filter(([k]) => dualOk(prim, k) && k !== 'none').map(([k, X]) => [k, X.label])];
      if (offs.length > 1) d.append(field('Other hand', sel(offs, G.offhand ?? 'none', (v) => setGear({ offhand: v === 'none' ? undefined : v }), 'offhand'), 'A second weapon: his tree’s “two weapons at once” (dualWield) lets him fight with both'));
      if (!['Firearms', 'Bows', 'Polearms'].includes(W.group)) {
        d.append(field('Sheathed at', sel([['hip', 'The left hip'], ['back', 'Across the back'], ['thigh', 'The right thigh']], G.sheath ?? 'hip', (v) => setGear({ sheath: v }), 'sheath')));
        d.append(field('Drawn', check(G.drawn !== false, (v) => setGear({ drawn: v ? undefined : false }), 'drawn'), 'Off: in its scabbard until he fights'));
      }
      if (prim === 'bannerSpear') d.append(field('Banner', colour(G.banner ?? '#b3161b', (v) => setGear({ banner: v }), 'banner')));
      const notes = [];
      if (W.throw) notes.push(can('throwBlade') ? 'he throws it (his tree: throwing a blade)' : 'his tree would let him throw it (throwing a blade)');
      if (G.offhand) notes.push(can('dualWield') ? 'he fights with both (two weapons at once)' : 'the second is carried: his tree has not two weapons at once');
      if (W.hands === 2 && limbEffects(G).twoHands === false) notes.push('one arm is dead: a one-handed grip, weaker');
      if (notes.length) d.append(mk('p', 'hint', notes.join('; ') + '.'));
    }
    // his own pistol and where it rides (a kit from the blank person, WP-REBASE: the pirate's flintlock in a leather holster
    // on his belt; a soldier's is the 9 mm in his thigh holster)
    if (K.sidearm === 'pistol' && K.base === 'person') {
      d.append(field('Pistol', sel(Object.entries(PISTOLS).map(([k, X]) => [k, X.label]), G.pistol ?? 'modern', (v) => setGear({ pistol: v === 'modern' ? undefined : v }), 'pistol'), 'Its look (a library object); it fights as the loadout\'s pistol'));
      d.append(field('Holster', sel(Object.entries(HOLSTERS).map(([k, X]) => [k, X.label]), G.holster ?? 'none', (v) => setGear({ holster: v === 'none' ? undefined : v }), 'holster'), 'Where his pistol rides at his right hip'));
    }

    /* shield */
    d = group('shield', '🛡 Shield');
    d.append(field('Shield', sel(Object.entries(SHIELD_KINDS).map(([k, S]) => [k, S.label]), G.shield ?? 'none', (v) => setGear({ shield: v === 'none' ? undefined : v }), 'shield')));
    if (G.shield) {
      const S = SHIELD_KINDS[G.shield];
      d.append(field('Of', sel(Object.entries(SHIELD_MATS).map(([k, M]) => [k, M.label]), G.shieldMat ?? S.mat ?? 'wood', (v) => setGear({ shieldMat: v }), 'shieldMat')));
      if (G.shield !== 'riot') {
        d.append(field('Painted', sel(Object.entries(DESIGNS).map(([k, l]) => [k, l]), G.shieldDesign ?? 'plain', (v) => (v === 'image' && !G.shieldImage ? pickImage((url) => url && setGear({ shieldDesign: 'image', shieldImage: url })) : setGear({ shieldDesign: v })), 'shieldDesign')));
        d.append(field('Field', colour(G.shieldPaint ?? SHIELD_MATS[G.shieldMat ?? S.mat ?? 'wood'].colour, (v) => setGear({ shieldPaint: v }), 'shieldPaint')));
        d.append(field('Charge', colour(G.shieldPaint2 ?? '#e8d7a5', (v) => setGear({ shieldPaint2: v }), 'shieldPaint2')));
        const row = mk('div', 'row');
        row.append(button('🖼 A picture…', () => pickImage((url) => url && setGear({ shieldDesign: 'image', shieldImage: url })), 'A picture from a file painted on its face (scaled down to 256 px)', 'shieldImage'));
        if (G.shieldImage) row.append(button('✕ Picture', () => setGear({ shieldImage: undefined, shieldDesign: 'plain' }), 'Take the picture off'));
        d.append(row);
      }
      d.append(mk('p', 'hint', `${S.kg} kg in wood; a blow he sees coming is blocked ${Math.round(S.block * 100)}% of the time; a missile from his front meets it by its angle and stuff (sim/ballistics.js).`));
    }

    /* armour and clothing */
    d = group('armour', '🥋 Armour and clothing');
    const layers = new Set(G.armour ?? []);
    const grid = mk('div', 'agKitGrid');
    for (const k of ARMOUR_ORDER) grid.append(field(ARMOUR_LAYERS[k].label.replace(/ \(.*/, ''), check(layers.has(k), (v) => setGear({ armour: v ? [...layers, k] : [...layers].filter((x) => x !== k) }), `armour:${k}`), ARMOUR_LAYERS[k].label));
    d.append(grid);
    if (layers.size) d.append(field('Metal', sel(Object.entries(ARMOUR_METALS).map(([k, M]) => [k, M.label]), G.metal ?? 'steel', (v) => setGear({ metal: v }), 'metal')));
    d.append(field('Over it', sel(Object.entries(OVER).map(([k, X]) => [k, X.label]), G.over ?? 'none', (v) => setGear({ over: v === 'none' ? undefined : v }), 'over')));
    if (G.over) d.append(field('Its colour', colour(G.overColour ?? '#5a3a24', (v) => setGear({ overColour: v }), 'overColour')));
    d.append(field("Loadout's vest", sel([['none', 'None'], ['soft', 'Soft vest'], ['plates', 'Plate carrier'], ['heavy', 'Heavy armour']], K.armour ?? 'plates', (v) => setKitField({ armour: v }), 'vest')));
    if (o.openTab) d.append(button('👕 Garments by pattern… (shirts, trousers, coats, robes, dresses, uniforms)', () => o.openTab('looks'), 'His clothes cut from patterns, layered: the Looks tab', 'garments'));

    /* what he has on that comes off (his glasses, his pack): a toggle each, saved in kit.gear (FEAT-204) */
    d = group('items', '🕶 On him (on and off)');
    const items = mk('div', 'agKitGrid');
    for (const [k, I] of Object.entries(KIT_ITEMS)) items.append(field(I.label, check(I.on(K), (v) => (o.setKit(setKitItem(kit(), k, v)), refresh()), `kitItem:${k}`), `${I.label}: on him or taken off (the assistant: kitItem)`));
    d.append(items);

    /* head and face */
    d = group('head', '⛑ Head and face');
    const headNow = G.head ?? (K.helmet ? 'military' : 'auto');
    d.append(field('Head', sel(Object.entries(HEADGEAR).map(([k, H]) => [k, H.label]), headNow, (v) => (v === 'military' ? setKitField({ helmet: true, gear: normalizeGear({ ...(K.gear ?? {}), head: 'military' }) }) : v === 'auto' ? setGear({ head: undefined }) : (o.setKit({ ...kit(), helmet: false, gear: normalizeGear({ ...(kit().gear ?? {}), head: v }) ?? undefined }), refresh())), 'head')));
    d.append(field('Face', sel(Object.entries(FACEGEAR).map(([k, F]) => [k, F.label]), G.face ?? 'auto', (v) => setGear({ face: v === 'auto' ? undefined : v }), 'face'), 'Glasses are library objects (Objects: kit/headgear/glasses, kit/headgear/sunglasses, kit/headgear/reading-glasses) worn at his eyes; the soldier wears his sunglasses unless you choose'));

    /* worn objects: any library object at an attach point of the human's rig (FEAT-198) */
    d = group('worn', '🎒 Worn objects (any object from Objects)');
    const T = attachPoints();
    const pts = ATTACH_KEYS.map((k) => [k, pointLabel(T, k)]);
    const worn = G.worn ?? [];
    worn.forEach((w, i) => {
      const r = mk('div', 'agKitRow');
      r.append(mk('span', 'lab', getEntry(w.object)?.name ?? w.object));
      r.append(sel(pts, w.at, (v) => setGear({ worn: worn.map((x, j) => (j === i ? { ...x, at: v } : x)) }), `wornAt:${i}`));
      r.append(button('✕', () => setGear({ worn: worn.filter((_, j) => j !== i) }), 'Take it off', `wornOff:${i}`));
      d.append(r);
    });
    const wornFirst = (e) => (e.tags.some((t) => t.startsWith('worn:')) ? 0 : 1);
    const objs = libraryEntries().sort((a, b) => wornFirst(a) - wornFirst(b) || a.name.localeCompare(b.name)).map((e) => [e.id, e.name]);
    if (objs.length && worn.length < 8) {
      /* the point its tag names (worn:eyes), else the one chosen */
      const tagAt = (id) => getEntry(id)?.tags.find((t) => t.startsWith('worn:'))?.slice(5);
      let pick = objs[0][0];
      let at = null;
      const r = mk('div', 'agKitRow');
      r.append(sel(objs, pick, (v) => (pick = v), 'wornPick'));
      r.append(sel([['auto', 'Its own point'], ...pts], 'auto', (v) => (at = v === 'auto' ? null : v), 'wornPickAt'));
      r.append(button('Wear', () => setGear({ worn: [...worn, { object: pick, at: at ?? (T[tagAt(pick)] ? tagAt(pick) : 'chest') }] }), 'Put it on him at that point (its weight, its protection from its parts)', 'wornAdd'));
      d.append(r);
    }
    d.append(mk('p', 'hint', 'Or drag an object from the Objects list onto the figure in the Rig. The points are the human rig file’s (Skeleton & IK: Attach points).'));

    /* garments of other figures (FEAT-204): a piece saved as a garment in Objects (the pirate's hat, jacket, boots) */
    d = group('garments', '👕 Garments of other figures');
    const garments = G.garments ?? [];
    garments.forEach((w, i) => {
      const E = getEntry(w.object);
      const r = mk('div', 'agKitRow');
      r.append(mk('span', 'lab', `${E?.name ?? w.name ?? w.object}${E?.garment ? ` · ${E.garment.kind}, ${E.garment.fit === 'rigid' ? 'rigid' : 'fitted as cloth'}` : ''}`));
      r.append(button('✕', () => setGear({ garments: garments.filter((_, j) => j !== i) }), 'Take it off', `garmentOff:${i}`));
      d.append(r);
    });
    const gObjs = libraryEntries().filter((e) => e.garment && !garments.some((g) => g.object === e.id)).sort((a, b) => a.name.localeCompare(b.name)).map((e) => [e.id, `${e.name} (${e.garment.kind})`]);
    if (gObjs.length && garments.length < 8) {
      let pick = gObjs[0][0];
      const r = mk('div', 'agKitRow');
      r.append(sel(gObjs, pick, (v) => (pick = v), 'garmentPick'));
      r.append(button('Wear', () => setGear({ garments: [...garments, { object: pick, name: getEntry(pick)?.name }] }), 'Put it on him: a hat at his head, a jacket or boots fitted to his body as cloth (it replaces what he wore there)', 'garmentAdd'));
      d.append(r);
    }
    d.append(mk('p', 'hint', 'In Objects, a piece of a figure (Pieces › 👕) is saved as a garment another can wear; or drop it on him in the Rig.'));

    /* footwear, equipment, wand */
    d = group('feet', '🥾 Footwear');
    d.append(field('On his feet', sel(Object.entries(FOOTWEAR).map(([k, F]) => [k, F.label]), G.feet ?? 'auto', (v) => setGear({ feet: v === 'auto' ? undefined : v, shoe: undefined }), 'feet')));
    // (the sole his prints and trails are made with: seen from below, worked on directly in the
    // picture: drag its handles for length and width, click its tread, drag how deep it presses)
    const fs = footSpecOf(G), shoe = G.shoe ?? {};
    // (onLive: the figure and the sole follow the drag at once, the panel stays; onDone: the panel is drawn again)
    const applyShoe = (p, live) => {
      const k = kit();
      const g = normalizeGear({ ...(k.gear ?? {}), shoe: { ...shoe, ...p } });
      const next = { ...k };
      if (g) next.gear = g;
      else delete next.gear;
      o.setKit(next);
      if (!live) refresh();
    };
    d.append(soleView(fs, { onLive: (p) => applyShoe(p, true), onDone: (p) => applyShoe(p, false) }));
    d.append(mk('p', 'hint', 'Drag the handles on the sole to size it. Click a tread pattern. Drag the cut through the ground to press the grooves deeper. With his weight, this sets his prints and trails in sand, mud, soil, grass and snow.'));
    d = group('tools', '🔨 Equipment (belt or hand)');
    const tools = G.tools ?? [];
    for (const [k, T] of Object.entries(TOOLS)) {
      const t = tools.find((x) => x.id === k);
      const r = mk('div', 'agKitRow');
      r.append(field(T.label, check(!!t, (v) => setGear({ tools: v ? [...tools, { id: k }] : tools.filter((x) => x.id !== k) }), `tool:${k}`)));
      if (t) r.append(sel([['belt', 'on the belt'], ['hand', 'in the hand']], t.at, (v) => setGear({ tools: tools.map((x) => (x.id === k ? { ...x, at: v } : x)) }), `toolAt:${k}`));
      d.append(r);
    }
    d.append(mk('p', 'hint', 'In the hand: the left, when it is free (no shield, no second weapon, no two-handed weapon). A lantern or a torch is his light; a rope a coil he can lower; a crowbar opens a way; a pickaxe or a shovel digs.'));
    d = group('wand', '🪄 Wand or staff');
    d.append(field('Carries', sel(Object.entries(WANDS).map(([k, X]) => [k, X.label]), G.wand ?? 'none', (v) => setGear({ wand: v === 'none' ? undefined : v }), 'wand')));
    if (G.wand) d.append(field('Where', sel([['hand', 'In his hand'], ['belt', 'On his belt'], ['back', 'On his back']], G.wandAt ?? 'hand', (v) => setGear({ wandAt: v === 'hand' ? undefined : v }), 'wandAt')));

    /* jewellery and accessories */
    d = group('jewellery', '💍 Jewellery and accessories');
    const jw = new Set(Array.isArray(L.jewellery) ? L.jewellery : typeof L.jewellery === 'string' ? L.jewellery.split(/[ ,]+/).filter(Boolean) : []);
    const jg = mk('div', 'agKitGrid');
    // (an old kind worn over or under his clothes is the same kind: 'chain~under', FEAT-368 WP-JEWEL3)
    const base = (x) => x.split('~')[0];
    for (const [k, label] of Object.entries(JEWELLERY)) {
      const on = [...jw].some((x) => base(x) === k), next = (v) => (v ? [...jw, k] : [...jw].filter((x) => base(x) !== k));
      jg.append(field(label, check(on, (v) => setLook({ jewellery: next(v).length ? next(v) : undefined }), `jewel:${k}`)));
    }
    d.append(jg);
    d.append(field('Metal', sel(Object.entries(JEWEL_METALS), L.metal ?? 'gold', (v) => setLook({ metal: v }), 'jewelMetal')));
    // (FEAT-368: the head jewellery library: a model of each kind, rig/headJewelPanel.js)
    d.append(mk('p', 'hint', 'Jewellery from the library (many models a kind, at their places: a different ring on each finger; necklaces over the clothes or tucked under):'));
    d.append(jewelPickers({ looks, setLook: (k, v) => setLook({ [k]: v }) }));
    const acc = new Set(G.acc ?? []);
    const ag = mk('div', 'agKitGrid');
    for (const [k, A] of Object.entries(ACCESSORIES)) ag.append(field(A.label, check(acc.has(k), (v) => setGear({ acc: v ? [...acc, k] : [...acc].filter((x) => x !== k) }), `acc:${k}`)));
    d.append(ag);
    d.append(mk('p', 'hint', 'Jewellery, piercings and small kit are drawn close up only (the ladder of detail).'));

    /* the weight and its cost */
    const fit = o.fitness?.() ?? 0.5;
    const sum = mk('p', 'hint agKitSum', `${loadSummary(K, fit)}.`);
    sum.dataset.id = 'kitSummary';
    root.append(sum);
    const st = o.stats?.();
    if (st) root.append(mk('p', 'hint', `On him: ${st.pieces} pieces, ${st.tris.toLocaleString()} triangles${st.ms != null ? `, made in ${st.ms} ms` : ''} (the small kit drawn close up only; the shield, the helmet, the weapon and the mantle at every distance).`));
    }

    if (part === 'animal') {
    /* an animal's cloth and bags */
    d = group('animalCloth', '🧣 Cloth (over its back)');
    d.append(field('Cloth', sel(Object.entries(ANIMAL_CLOTH).map(([k, C]) => [k, C.label]), G.cloth ?? 'none', (v) => setGear({ cloth: v === 'none' ? undefined : v }), 'cloth')));
    // (a heraldic cloth's colours in its Tack group below)
    if (G.cloth && !KIT_OBJECTS.animalCloth?.[G.cloth]?.heraldic) d.append(field('Its colour', colour(G.clothColour ?? '#6a4f3a', (v) => setGear({ clothColour: v }), 'clothColour')));
    d = group('animalBags', '🎒 Bags');
    d.append(field('Bags', sel(Object.entries(ANIMAL_BAGS).map(([k, B]) => [k, B.label]), G.bags ?? 'none', (v) => setGear({ bags: v === 'none' ? undefined : v }), 'bags')));
    /* its tack (FEAT-461): a dog's collar and leash, a horse's saddle, bridle and reins, by its kind (sim/animalTack.js) */
    const ck = o.creature?.() ?? null;
    const offer = ck ? tackOffer(ck).filter((t) => t.table === 'tack') : [];
    if (offer.length) {
      d = group('animalTack', ck === 'dog' ? '🦮 Tack: collar and leash' : ck === 'horse' ? '🐴 Tack: saddle, bridle, reins, barding' : `🐄 Tack: ${offer.map((t) => t.key).join(', ')}`);
      const on = new Set(G.tack ?? []);
      for (const t of offer) d.append(field(t.label, check(on.has(t.key), (v) => setGear({ tack: v ? [...on, t.key] : [...on].filter((k) => k !== t.key) }), 'tack:' + t.key), ANIMAL_TACK[t.key]?.needs ? 'Drawn with its ' + ANIMAL_TACK[t.key].needs.join(' or ') : ''));
      // (a knight's horse cloth, FEAT-465: the barding or the caparison, one at a time, under the saddle; its colours and device)
      const cloths = tackOffer(ck).filter((t) => t.table === 'cloth' && t.object && KIT_OBJECTS.animalCloth?.[t.key]?.heraldic);
      for (const t of cloths) d.append(field(t.label, check(G.cloth === t.key, (v) => setGear({ cloth: v ? t.key : G.cloth === t.key ? undefined : G.cloth }), 'tack:' + t.key), 'Its cloth: under the saddle, in its rider’s colours unless set here'));
      if (cloths.some((t) => t.key === G.cloth)) {
        d.append(field('Its field', colour(G.clothColour ?? TACK.heraldry.default.field, (v) => setGear({ clothColour: v }), 'clothColour')));
        d.append(field('Its charge', colour(G.clothColour2 ?? TACK.heraldry.default.charge, (v) => setGear({ clothColour2: v }), 'clothColour2')));
        d.append(field('Its device', sel([['auto', 'By its rider'], ...TACK.heraldry.devices.map((k) => [k, k[0].toUpperCase() + k.slice(1)])], G.clothDevice ?? 'auto', (v) => setGear({ clothDevice: v === 'auto' ? undefined : v }), 'clothDevice')));
      }
      // (a beast with a lead on its collar, WP-TACK3: its lead as a dog's, in a hand too)
      const leash = ck === 'dog' || offer.some((t) => t.key === 'leash');
      const leads = Object.entries(ANIMAL_LEADS).filter(([k]) => leash || k !== 'hand');
      d.append(field(ck === 'dog' ? 'Its leash' : leash ? 'Its lead' : 'Its reins', sel(leads.map(([k, L]) => [k, L.label]), G.lead ?? 'auto', (v) => setGear({ lead: v === 'auto' ? undefined : v }), 'lead')));
      d.append(mk('p', 'hint', ck === 'dog' ? 'Fitted to its breed; its harness is its cloth. The leash in its handler’s hand, tied to a post, or trailing: a line of the world.' : ck === 'horse' ? 'Saddled it can be ridden; its saddlebags are its bags. The reins in its rider’s hands, tied to a post, or on its neck.' : 'The horse’s tack fitted to its own body, and a collar of its own; its saddlebags are its bags. Its lead in its handler’s hand, tied to a post, or trailing, draped over its neck: a line of the world.'));
    }
    root.append(mk('p', 'hint', 'Its cloth, bags and tack are saved with the agent.'));
    }

    if (!part || part === 'looks') {
    /* skin */
    d = group('skin', '🩹 Skin: freckles, scars, bruises, tattoos');
    d.append(field('Freckles', range(L.freckles ?? 0, 0, 1, 0.05, (v) => setLook({ freckles: v > 0 ? v : undefined }), 'freckles')));
    const br = new Set((L.bruises ?? []).map((b) => b.zone));
    const bg = mk('div', 'agKitGrid');
    for (const [z, label] of Object.entries({ head: 'Head', torso: 'Body', armL: 'Left arm', armR: 'Right arm', legL: 'Left leg', legR: 'Right leg' }))
      bg.append(field(`Bruise: ${label}`, check(br.has(z), (v) => setLook({ bruises: (v ? [...(L.bruises ?? []), { zone: z, age: 0.3 }] : (L.bruises ?? []).filter((b) => b.zone !== z)) }), `bruise:${z}`)));
    d.append(bg);
    // (FEAT-476 WP-FACEMARKS: the face's marks of close combat by hand, his looks' faceMarks (sim/faceMarks.js): each kind on or
    // off, its side, how bad, its age (0 just hit .. 1 healed: the slider shows it heal); drawn up close only)
    const fms = normalizeFaceMarks(L.faceMarks) ?? [];
    const fmSet = (kind, o) => {
      const was = fms.find((m) => m.kind === kind);
      const rest = fms.filter((m) => m.kind !== kind);
      const next = o === null ? rest : [...rest, { kind, side: 'L', sev: 0.8, age: 0, ...(was ?? {}), ...o }];
      setLook({ faceMarks: normalizeFaceMarks(next) ?? undefined });
    };
    for (const kind of FACE_MARK_KINDS) {
      const m = fms.find((q) => q.kind === kind), lab = FACE_MARKS.kinds[kind].label;
      d.append(field(lab, check(!!m, (v) => fmSet(kind, v ? {} : null), `faceMark:${kind}`), 'Close combat sets it by a blow to the face (src/files/rules/faceMarks.json); drawn up close only'));
      if (!m) continue;
      const row = mk('div', 'agKitGrid');
      row.append(
        field('Side', sel([['L', 'His left'], ['R', 'His right']], m.side, (v) => fmSet(kind, { side: v }), `faceMarkSide:${kind}`)),
        field('How bad', range(m.sev, 0, 1, 0.05, (v) => fmSet(kind, { sev: v }), `faceMarkSev:${kind}`)),
        field('Its age (just hit .. healed)', range(m.age, 0, 0.99, 0.01, (v) => fmSet(kind, { age: v }), `faceMarkAge:${kind}`), `Healed in ${Math.round(FACE_MARKS.kinds[kind].healS / 3600)} h`),
      );
      d.append(row);
    }
    d.append(field('A blind eye', sel([['none', 'None'], ['left', 'Left'], ['right', 'Right']], L.blindEye ?? 'none', (v) => setLook({ blindEye: v === 'none' ? undefined : v }), 'blindEye')));
    // (FEAT-460, WP-SIGHT: how well he sees, 1 sharp .. 0 blind: his eyes' look and his sight in the game; 1 at the slider's end
    // and none set: his age's, sim/eyeSight.js; ✕ his age's again)
    const sr0 = mk('div', 'row');
    sr0.append(range(sightValue(L.sight) ?? 1, 0, 1, 0.01, (v) => setLook({ sight: sightValue(v) }), 'sight'), button('✕', () => setLook({ sight: undefined }), 'His sight from his age again', 'sightByAge'));
    d.append(field('Sight (1 sharp, 0 blind; ✕ by his age)', sr0));
    // scars on his body (FEAT-462 WP-BODYSCARS: his looks' bodyScars, sim/bodyScars.js: a zone, its own spot there, a length and an
    // age; human.html's scars tab, Where: body, places them by a click); his body layer's own (the sculpt mode's two clicks) kept
    const B = o.body?.() ?? null;
    const scars = B?.layers?.skin?.scars ?? [];
    const bscars = normalizeBodyScars(L.bodyScars) ?? [];
    const sr = mk('div', 'row');
    const spot = sel(Object.entries(BODY_SCARS.zones).map(([k, Z]) => [k, Z.label]), 'foreArmR', () => {}, 'scarSpot');
    const size = range(0.5, 0, 1, 0.05, () => {}, 'scarSize');
    const age = range(BODY_SCARS.brush.age, 0, 1, 0.05, () => {}, 'scarAge');
    d.append(field('A scar at', spot), field('Its size', size), field('Its age (fresh .. old)', age, 'Fresh: red, glossy, a little raised; old: pale and a little sunken'));
    sr.append(button('+ Scar', () => {
      const R = BODY_SCARS.range.len;
      const s = bodyScarAt(spot.value, { len: R[0] + (0.15 - R[0]) * +size.value, w: 0.002 + 0.006 * +size.value, age: +age.value }, bscars.length + 1);
      if (!s) return;
      setLook({ bodyScars: normalizeBodyScars([...bscars, s].slice(-BODY_SCAR_MAX)) ?? undefined });
    }, `A scar there (his looks; at most ${BODY_SCAR_MAX} with the sculpt mode's: the skin's four slots, shared with his wounds and bruises)`, 'addScar'));
    if (bscars.length || scars.length) sr.append(button(`✕ ${bscars.length + scars.length} scar${bscars.length + scars.length > 1 ? 's' : ''}`, () => {
      if (scars.length) {
        const b = JSON.parse(JSON.stringify(B));
        b.layers.skin.scars = [];
        o.setBody(b);
      }
      setLook({ bodyScars: undefined });
    }, 'Take his scars away', 'clearScars'));
    d.append(sr);
    if (bscars.length) {
      const list = mk('div', 'row');
      bscars.forEach((s, i) => list.append(button(`✕ ${BODY_SCARS.zones[s.zone].label} (${s.age < 0.34 ? 'fresh' : s.age < 0.67 ? 'healing' : 'old'})`, () => setLook({ bodyScars: normalizeBodyScars(bscars.filter((_, j) => j !== i)) ?? undefined }), 'Take this scar away', `scar:${i}`)));
      d.append(list);
    }
    if (o.openSculpt) d.append(button('🗿 Sculpt: skeleton, muscle, scars by brush…', () => o.openSculpt(), 'The sculpt mode (PLAN3 CM)', 'sculpt'));
    // tattoos: placed, scaled and turned, from a design or a picture
    const marks = normalizeMarks(L.marks) ?? [];
    const setMarks = (M) => setLook({ marks: normalizeMarks(M) ?? undefined });
    marks.forEach((M, i) => {
      const r = mk('div', 'agKitTattoo');
      r.dataset.kitTattoo = String(i);
      const up = (patch) => setMarks(marks.map((x, j) => (j === i ? { ...x, ...patch } : x)));
      r.append(sel(Object.entries(MARK_SPOTS), M.at, (v) => up({ at: v })), sel(Object.entries(TATTOOS), M.design, (v) => (v === 'image' && !M.image ? pickImage((url) => url && up({ design: 'image', image: url })) : up({ design: v }))));
      r.append(field('Size', range(M.scale, 0.3, 2.5, 0.05, (v) => up({ scale: v }))), field('Turn', range(M.rot, -180, 180, 5, (v) => up({ rot: v }))));
      r.append(field('Ink', colour(M.colour ?? '#16202e', (v) => up({ colour: v }))), button('🖼 Picture…', () => pickImage((url) => url && up({ design: 'image', image: url })), 'A picture from a file'), button('✕ Remove', () => setMarks(marks.filter((_, j) => j !== i)), 'Take it off'));
      d.append(r);
    });
    if (marks.length < 4) d.append(button('+ Tattoo', () => setMarks([...marks, { at: marks.length ? 'upperArmL' : 'foreArmR', design: 'anchor', scale: 1, rot: 0 }]), 'A tattoo: where, which, how large (on his bare skin: under his clothes it does not show)', 'addTattoo'));

    /* limbs */
    d = group('limbs', '🦿 Limbs');
    const lim = G.limbs ?? {};
    for (const [k, label] of Object.entries(LIMBS)) d.append(field(label, sel(LIMB_STATES.map((s) => [s, s === 'ok' ? 'Sound' : s === 'weak' ? 'Weak' : 'Paralysed']), lim[k] ?? 'ok', (v) => setGear({ limbs: { ...lim, [k]: v } }), `limb:${k}`)));
    if (lim.legL || lim.legR) d.append(field('A crutch', check(!!G.crutch, (v) => setGear({ crutch: v || undefined }), 'crutch')));
    const X = limbEffects(G);
    d.append(mk('p', 'hint', `${X.label}: his pace ×${X.speed.toFixed(2)}${X.climb ? '' : ', no climbing'}${X.twoHands ? '' : ', a one-handed grip'}${X.crawl ? ', he crawls' : ''}.`));

    /* bandages (FEAT-435: rig/bandagePanel.js; 🎯 a click on him on the stage, rig/stage.js __rigBandage) */
    d = group('bandages', '🩹 Bandages');
    const RB = globalThis.__rigBandage;
    d.append(bandageEditor({ looks, setLooks: (patch) => setLook(patch), ...(RB ? { pick: (cb) => RB.pick(cb), place: RB.place } : {}) }));
    }
  }
  refresh();
  return { refresh, el: root };
}
