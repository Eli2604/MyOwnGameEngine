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
 *                                   footwear takes his outfit's shoes off
 *   paneTabs(focus, { dog })     → the right pane's tabs for a Focus on choice: the head's (rules pane.head; with the dog's head
 *                                   shown not pane.dogHide's, the beard), or the focus's own tab then pane.other (controls
 *                                   stays for every focus)
 *   PANE_LABELS, JEWEL_SKIP       a tab's words; the jewellery kinds not on the jewelry tab (rings: hands; brow: eyes)
 *   withParam(search, key, value) → the query with key set to value (null, '' or false: taken out), for history.replaceState
 */
import RULES from '../files/rules/humanLabUx.json' with { type: 'json' };
import { FOOTWEAR } from '../ai/agentKit.js';
import { OUTFITS, OUTFIT_IDS, dressFor, outfitEntry } from '../people/kit/outfits.js';
import { h } from './dom.js';

export const HUMAN_LAB_UX = RULES;
export const ANSWER_LABELS = RULES.answer.labels;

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

export function outfitFor(choice = '', seed = 0, feet = 'auto') {
  if (choice === 'bare') return { id: 'bare' };
  const o = choice ? (outfitEntry(choice) ? dressFor(choice, seed) : { id: choice }) : structuredClone(RULES.body.default);
  if (shoesOff(feetId(feet))) o.barefoot = true;
  return o;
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
