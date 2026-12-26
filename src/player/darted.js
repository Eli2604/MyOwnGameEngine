import { tipPace } from '../sim/darts.js';
import { TIP } from '../ai/blowpipe.js';

/**
 * You darted (FEAT-240): a blowpipe's dart in you (sim/darts.js keeps its tips on the world's w.playerDart, stepped with
 * the men's), read by your walk (player/walk.js) each frame:
 *
 *   sedative   slowed as it takes (its share off your walk and run, a stumble now and then), then asleep: you cannot
 *              move and the screen is black, faded in from TIP.fadeFrom of the dose to 1 and out again as it wears off
 *              (you wake where you fell)
 *   poison     its bites taken from your health (w.playerDart.healthOwed: your hurt)
 *   paralytic  slowed
 *
 * The HUD's line says which (warn: 'DARTED – DROWSY 60 %', 'ASLEEP', 'POISONED', 'SLOWED'); woke: once, as you wake.
 *
 *   dartedNow(w)        { pace, asleep, fade (0..1 black), warn (or null), bite (health to take now), woke }
 *   dartFade(doc)       the black overlay (made once: #dartFade); setDartFade(el, k)
 *
 * Pure but for the world's w.playerDart (its healthOwed taken, its wake said once) and dartFade's DOM.
 */
const NONE = Object.freeze({ pace: 1, asleep: false, fade: 0, warn: null, bite: 0, woke: false });
const clamp01 = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x);

export function dartedNow(w) {
  const P = w?.playerDart;
  if (!P) return NONE;
  const now = w.time ?? 0;
  const sed = P.sedation ?? 0;
  const asleep = !!P.asleep;
  const from = Math.min(0.99, Math.max(0, TIP.fadeFrom));
  const fade = asleep ? 1 : clamp01((sed - from) / (1 - from));
  const pace = asleep ? 0 : tipPace(P, now);
  const bite = P.healthOwed ?? 0;
  P.healthOwed = 0;
  const woke = P.wokeAt != null && P.wokeSaid !== P.wokeAt;
  if (woke) P.wokeSaid = P.wokeAt;
  const pct = (x) => Math.round(x * 100);
  let warn = null;
  if (asleep) warn = 'DARTED – ASLEEP';
  else if (P.poisoned) warn = 'DARTED – POISONED';
  else if (sed > 0.01) warn = `DARTED – DROWSY ${pct(Math.min(1, sed))} %`;
  else if ((P.tipSlow ?? 1) < 0.99) warn = `DARTED – SLOWED ${pct(1 - P.tipSlow)} %`;
  if (!P.tips && !woke && !warn) return NONE;
  return { pace, asleep, fade, warn, bite, woke };
}

/** The black overlay over the view (made once). */
export function dartFade(doc = typeof document !== 'undefined' ? document : null) {
  if (!doc?.body) return null;
  let el = doc.getElementById('dartFade');
  if (!el) {
    el = doc.createElement('div');
    el.id = 'dartFade';
    el.style.cssText = 'position:fixed;inset:0;background:#000;opacity:0;pointer-events:none;z-index:40;transition:none';
    doc.body.appendChild(el);
  }
  return el;
}
/** The overlay's darkness k (0 clear .. 1 black). */
export function setDartFade(el, k) {
  if (!el) return;
  const s = k > 0.002 ? k.toFixed(3) : '0';
  if (el.style.opacity !== s) el.style.opacity = s;
  el.hidden = !(k > 0.002);
}
