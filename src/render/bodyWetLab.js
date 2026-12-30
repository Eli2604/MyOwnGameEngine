import { BodyDrips } from './bodyDrips.js';
import { dripsFrom } from './bodyWeatherFx.js';
import { applyBodyWeather } from '../operator/bodyWeatherFig.js';
import { bodyHairOn, reliefOn } from '../operator/sculptLayers.js';
import { bodyWetTest, wetBody, sweatBody } from '../sim/bodyWet.js';

/**
 * human.html's body hair and wet skin test (FEAT-379 stage 2, WP-BODYSCULPT2; docs/engine/people/body.md "Body hair and wet
 * skin"): its figures' body weather (the page's own, sim/bodyWeather.js) wetted, sweated or showered and stepped each frame
 * by sim/bodyWet.js bodyWetTest (the shower from above, the water and sweat running down, the drying, the sweat by the
 * effort and heat), put on the figures (operator/bodyWeatherFig.js) and the drops falling off their chins, elbows and
 * fingertips (render/bodyDrips.js, render/bodyWeatherFx.js dripsFrom). The body hair's growth on their bodies
 * (operator/sculptLayers.js bodyHairOn: saved with the body).
 *
 *   new BodyWetLab(parent, figs, states)   states: the figures' body weathers (one each)
 *   set({ wet, sweat, shower, effort, heat })  wet, sweat 0..1 set now; shower (mm/h; true: the rules'), effort, heat 0..1 kept
 *   hair(growth)                           every figure's body hair (0..1; null: its sex's own)
 *   cold(chill)                            (WP-HAIRCOLD) every figure's chill (0..1, sim/bodyWeather.js's: goose bumps from ~0.25, full
 *                                          at 0.7; held, the page's weather does not step it): the goose bumps and his body hair raised
 *   fromQuery(qs)                          &bodyHair, &bodyWet, &sweat, &shower, &effort, &heat, &cold (&cold or &cold=1: full)
 *   step(dt, scale)                        a frame (scale: the drops' pixel scale)
 */
export class BodyWetLab {
  constructor(parent, figs, states) {
    this.parent = parent;
    this.figs = figs;
    this.st = states;
    this.o = { shower: 0, effort: 0, heat: 0 };
    this.on = false;
    this.drips = null;
  }
  set(o = {}) {
    for (const k of ['shower', 'effort', 'heat']) if (k in o) this.o[k] = o[k] === true ? true : Math.max(0, +o[k] || 0);
    this.figs.forEach((f, i) => {
      const st = this.st[i];
      if ('wet' in o) wetBody(st, o.wet);
      if ('sweat' in o) sweatBody(st, o.sweat);
      if ('effort' in o || 'heat' in o) reliefOn(f, { effort: +this.o.effort || 0, heat: +this.o.heat || 0 });
      applyBodyWeather(f, st, true);
    });
    this.on = true;
    this.drips ??= new BodyDrips(this.parent);
    return { ...this.o };
  }
  hair(growth) {
    this.figs.forEach((f) => bodyHairOn(f, growth == null || growth === '' ? null : +growth));
  }
  cold(chill) {
    const c = Math.max(0, Math.min(1, +chill || 0));
    this.figs.forEach((f, i) => {
      const st = this.st[i];
      if (!st) return;
      st.chill = c;
      // (his rung's goose bumps read his body weather's chill: operator/rig.js applyLadder)
      applyBodyWeather(f, st, true);
    });
    return c;
  }
  fromQuery(qs) {
    if (qs.has('bodyHair')) this.hair(qs.get('bodyHair'));
    if (qs.has('cold')) this.cold(qs.get('cold') === '' ? 1 : qs.get('cold'));
    const o = {};
    for (const k of ['bodyWet', 'sweat', 'shower', 'effort', 'heat']) {
      if (!qs.has(k)) continue;
      const v = qs.get(k);
      // (&shower or &shower=1: the rules' rate; else mm/h)
      o[k === 'bodyWet' ? 'wet' : k] = k === 'shower' && (v === '' || v === '1') ? true : +v;
    }
    if (Object.keys(o).length) this.set(o);
  }
  step(dt, scale = 800) {
    if (!this.on || !(dt > 0)) return;
    let any = !!this.o.shower || this.o.effort > 0 || this.o.heat > 0;
    this.figs.forEach((f, i) => {
      const st = this.st[i];
      bodyWetTest(st, this.o, dt);
      applyBodyWeather(f, st);
      const g = f.group?.position;
      dripsFrom(this.drips, this.parent, f, st, [g?.x ?? 0, g?.y ?? 0, g?.z ?? 0], dt);
      if (!any) for (let k = 0; k < st.m.length; k += 4) if (st.m[k] > 0.003 || st.m[k + 3] > 0.003) any = true;
    });
    this.drips.update(dt, scale);
    if (!any && !this.drips.n) this.on = false;
  }
}
