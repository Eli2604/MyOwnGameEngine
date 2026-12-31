/**
 * human.html's labelled controls and its feet and body panes (WP-HUMANLABUX, round 352, FEAT-454; the user's check,
 * 2026-12-30). Numbers and lists in src/files/rules/humanLabUx.json. The footwear is the kit's (ai/agentKit.js FOOTWEAR, worn
 * by operator/kitGear.js wearKitGear as the Rig's Gear & loadout 🥾 Footwear wears it); the outfits the library's
 * (people/kit/outfits.js dressFor, the figure's setOutfit): nothing of either made here.
 *
 *   HUMAN_LAB_UX                  the rules
 *   labelled(key, controls, o)    → a <label class="labField" data-id="label-<key>">: the rules' label, the control(s) (one
 *                                   or a list), its hint as its tooltip (o.hint true: the hint shown with it too)
 *   ANSWER_LABELS                 the answer cases' menu words (his face answering whom he faces)
 *   answerMenu(ids)               → [{ id, label }] for the cases given (human.html's ANSWER_CASES)
 *   answerAmount(answer)          → the amount the lab shows an answer at (faceAnim.js setState's, × the answer's own): an
 *                                   answer below answer.minShown raised to it, so a friend's smile is seen on the bench
 *   FEET_MENU                     the Feet pane's footwear: [{ id, label }] ('auto' his outfit's own shoes)
 *   feetId(x) / feetOf(qs)        → a footwear id of the menu ('auto' for none or an unknown one); &feet=
 *   shoesOff(feet)                → whether that footwear takes his outfit's own shoes off (bare feet, kit footwear)
 *   kitWithFeet(kit, feet)        → his kit with the footwear in its gear (auto: none of its own), the rest kept
 *   outfitMenu()                  → the Body pane's outfits: [{ id, label }]: '' the page's default, the library's, 'bare'
 *   bodyOf(qs)                    → '&outfit=<id>' or 'bare' (&bare=1) or '' (the page's default)
 *   outfitFor(choice, seed, feet) → the figure's setOutfit object: 'bare' the bare body ({ id: 'bare' }: no garments), ''
 *                                   the page's default dress, an outfit id its dress for the seed; barefoot when the
 *                                   footwear takes his outfit's shoes off; fasten (fastenOf's) its garments' fastenings
 *   fastenOf(qs | text)           → &fasten=<template or slot>:<fasten>:<open>:<pockets>,… as { <t>: { fasten, open, pockets } }
 *                                   (an empty field left as the outfit has it; 'none' none) or null (WP-FASTEN round 507)
 *   paneTabs(focus, { dog })     → the right pane's tabs for a Focus on choice: the head's (rules pane.head; with the dog's head
 *                                   shown not pane.dogHide's, the beard), or the focus's own tab then pane.other (controls
 *                                   stays for every focus)
 *   PANE_LABELS, JEWEL_SKIP       a tab's words; the jewellery kinds not on the jewelry tab (rings: hands; brow: eyes)
 *   withParam(search, key, value) → the query with key set to value (null, '' or false: taken out), for history.replaceState
 *   sexWords(text, sex)           → the page's words (a man's: he, his, him) in the words of that sex ('female': she, her;
 *                                   rules words; whole words, their case as written)
 *   followSex(root, sexNow)       → { update(), stop() }: every text and tooltip under root in the words of sexNow() (WP-HUMANWORDS:
 *                                   what the page and its panes write later too, by a MutationObserver; update() after the
 *                                   figure's sex changed: each text from what was written, not from the words last shown)
 */
import RULES from '../files/rules/humanLabUx.json' with { type: 'json' };
import { FOOTWEAR } from '../ai/agentKit.js';
import { OUTFITS, OUTFIT_IDS, dressFor, outfitEntry } from '../people/kit/outfits.js';
import { h } from './dom.js';

export const HUMAN_LAB_UX = RULES;
export const ANSWER_LABELS = RULES.answer.labels;

const WORDS = RULES.words;
const WORD_RE = new Map();
/** The page's words in the words of a sex ('female' | 'male'; rules words: none for a man, the page's own). */
export function sexWords(text, sex = 'male') {
  const T = WORDS[sex];
  if (!T || typeof text !== 'string' || !text) return text;
  let re = WORD_RE.get(sex);
  if (!re) WORD_RE.set(sex, (re = new RegExp(`\\b(${Object.keys(T).join('|')})\\b`, 'g')));
  return text.replace(re, (w) => T[w] ?? w);
}

/**
 * Every text node and tooltip under root in the words of sexNow() (→ 'female' | 'male'), and what is written under it later
 * (a MutationObserver, where there is one). Each node's own text kept (what the page wrote), so the words go back as the
 * sex does.
 */
export function followSex(root, sexNow) {
  const text = new WeakMap(), attr = new WeakMap(), skip = new Set(WORDS.skip), names = WORDS.attrs;
  const sex = () => sexNow() ?? 'male';
  // (what was written, the words shown for it: a change that is not ours is what the page writes now)
  const put = (rec, cur, set) => {
    const orig = rec && cur === rec.shown ? rec.orig : cur;
    const shown = sexWords(orig, sex());
    if (shown !== cur) set(shown);
    return { orig, shown };
  };
  const fixText = (n) => {
    if (skip.has(n.parentNode?.tagName)) return;
    text.set(n, put(text.get(n), n.data, (v) => (n.data = v)));
  };
  const fixAttr = (el, a) => {
    const v = el.getAttribute?.(a);
    if (v == null) return;
    let M = attr.get(el);
    if (!M) attr.set(el, (M = new Map()));
    M.set(a, put(M.get(a), v, (s) => el.setAttribute(a, s)));
  };
  const walk = (n) => {
    if (!n) return;
    if (n.nodeType === 3) return fixText(n);
    if (n.nodeType !== 1 || skip.has(n.tagName)) return;
    for (const a of names) fixAttr(n, a);
    for (const c of [...(n.childNodes ?? [])]) walk(c);
  };
  walk(root);
  const MO = globalThis.MutationObserver;
  const obs = MO
    ? new MO((list) => {
        for (const r of list) {
          if (r.type === 'characterData') fixText(r.target);
          else if (r.type === 'attributes') fixAttr(r.target, r.attributeName);
          else for (const n of r.addedNodes) walk(n);
        }
      })
    : null;
  obs?.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: names });
  return { update: () => walk(root), stop: () => obs?.disconnect() };
}

export function labelled(key, controls, { hint: show = false } = {}) {
  const hint = RULES.hints[key] ?? '';
  const box = h('label', { className: 'labField', title: hint }, h('span', { className: 'lbl', textContent: (RULES.labels[key] ?? key) + ':' }), ...[controls].flat());
  box.dataset.id = 'label-' + key;
  if (show && hint) box.append(h('small', { className: 'hint', textContent: hint }));
  return box;
}

export const answerMenu = (ids) => ids.map((id) => ({ id, label: ANSWER_LABELS[id] ?? id }));

export function answerAmount(answer) {
  const a = +answer?.amount;
  if (!(a > 0)) return 1;
  return Math.min(1.5 / a, Math.max(1, RULES.answer.minShown / a));
}

export const FEET_MENU = RULES.feet.menu.filter((id) => FOOTWEAR[id]).map((id) => ({ id, label: id === 'auto' ? RULES.feet.autoLabel : FOOTWEAR[id].label }));
export const feetId = (x) => (FEET_MENU.some((o) => o.id === x) ? x : 'auto');
export const feetOf = (qs) => feetId(qs?.get?.('feet') ?? 'auto');
export const shoesOff = (feet) => RULES.feet.shoesOff.includes(feet);

export function kitWithFeet(kit, feet) {
  const k = { ...(kit ?? {}) };
  const gear = { ...(k.gear ?? {}) };
  if (feetId(feet) === 'auto') delete gear.feet;
  else gear.feet = feet;
  delete gear.shoe;
  if (Object.keys(gear).length) k.gear = gear;
  else delete k.gear;
  return k;
}

export function outfitMenu() {
  const out = [{ id: '', label: RULES.body.defaultLabel }];
  for (const k of OUTFIT_IDS) {
    const id = OUTFITS[k]?.id;
    if (!id || RULES.body.skip.includes(id)) continue;
    out.push({ id, label: RULES.body.labels[id] ?? id[0].toUpperCase() + id.slice(1) });
  }
  out.push({ id: 'bare', label: RULES.body.bareLabel });
  return out;
}

export function bodyOf(qs) {
  if (qs?.get?.('bare') === '1') return 'bare';
  return qs?.get?.('outfit') ?? '';
}

export function outfitFor(choice = '', seed = 0, feet = 'auto', fasten = null) {
  if (choice === 'bare') return { id: 'bare' };
  const o = choice ? (outfitEntry(choice) ? dressFor(choice, seed) : { id: choice }) : structuredClone(RULES.body.default);
  if (shoesOff(feetId(feet))) o.barefoot = true;
  if (fasten) o.fasten = fasten;
  return o;
}

/** (WP-FASTEN round 507) &fasten=jacket:zip:0.5,shirt:buttons:0.3:patch → { jacket: { fasten: 'zip', open: 0.5 }, shirt: { … } } (null: none given). */
export function fastenOf(qs) {
  const text = typeof qs === 'string' ? qs : qs?.get?.('fasten');
  if (!text) return null;
  const out = {};
  for (const part of String(text).split(',')) {
    const [t, fasten, open, pockets] = part.split(':').map((x) => x?.trim() ?? '');
    if (!/^[a-zA-Z0-9]+$/.test(t)) continue;
    const o = {};
    if (fasten) o.fasten = fasten;
    if (open !== '' && open != null && Number.isFinite(+open)) o.open = Math.max(0, Math.min(1, +open));
    if (pockets) o.pockets = pockets;
    if (Object.keys(o).length) out[t] = o;
  }
  return Object.keys(out).length ? out : null;
}

export const PANE_LABELS = RULES.pane.labels;
export const JEWEL_SKIP = RULES.pane.jewelSkip;
export const paneTabs = (focus = 'head', { dog = false } = {}) =>
  focus === 'head' ? RULES.pane.head.filter((t) => !dog || !RULES.pane.dogHide.includes(t)) : [focus, ...RULES.pane.other.filter((t) => t !== focus)];

export function withParam(search, key, value) {
  const q = new URLSearchParams(search);
  if (value == null || value === '' || value === false) q.delete(key);
  else q.set(key, String(value));
  const s = q.toString();
  return s ? '?' + s : '';
}
