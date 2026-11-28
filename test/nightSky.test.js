import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bodies, solarEclipse, lunarEclipse, skyState, moonGeocentric, sunApparent, dayOfDate, julian, fromJulian, hhmm, toAzEl, direction } from '../src/sim/sky.js';
import { nextEclipse, shadowAxis } from '../src/sim/eclipses.js';
import { starCatalogue, starMatrix, apply3, eqVector, planets, precessionMatrix, galacticMatrix, GALACTIC, METEOR_SHOWERS, showerZHR, sunLongitudeAt, meteorRates, pickMeteor, limitingMag, bvToRgb, STAR_NAMES } from '../src/sim/nightSky.js';
import { auroraAt, geomagneticLatitude, ovalEdge } from '../src/sim/aurora.js';
import { skyLightOf } from '../src/ai/perception.js';
import { nightLook } from '../src/render/nightLight.js';

// The night sky (docs/TODO.md, "The night sky"): the eclipses on their real dates, the stars and
// the planets where they are, the meteor showers on their dates, the aurora by latitude and Kp,
// and the light they leave the agents.

const RAD = Math.PI / 180;
const at = (lat, lon, y, m, d, time, extra = {}) => ({ latitude: lat, longitude: lon, utcOffset: 0, year: y, day: dayOfDate(y, m, d), time, ...extra });
/** The greatest solar eclipse seen from a place over a span of hours UT: { mag, time, total }. */
function greatestSolar(lat, lon, y, m, d, from, to) {
  let best = { mag: 0, time: null, total: false };
  for (let t = from; t <= to; t += 1 / 120) {
    const e = solarEclipse(bodies(at(lat, lon, y, m, d, t)));
    if (e && e.magnitude > best.mag) best = { mag: e.magnitude, time: t, total: e.total, obscuration: e.obscuration };
  }
  return best;
}

test('the moon and the sun by Meeus: his worked examples to an arcsecond or so', () => {
  // Example 47.a: 1992 April 12, 0h TD
  const m = moonGeocentric((2448724.5 - 2451545) / 36525);
  assert.ok(Math.abs(m.lam - 133.167265) < 0.0005, `λ ${m.lam}`);
  assert.ok(Math.abs(m.beta - -3.229126) < 0.0002, `β ${m.beta}`);
  assert.ok(Math.abs(m.dist - 368409.7) < 1, `Δ ${m.dist}`);
  assert.ok(Math.abs(m.ra - 134.68847) < 0.0005 && Math.abs(m.dec - 13.768368) < 0.0005);
  // Example 25.a: 1992 October 13, 0h TD
  const s = sunApparent((2448908.5 - 2451545) / 36525);
  assert.ok(Math.abs(s.ra - 198.38083) < 0.001 && Math.abs(s.dec - -7.78507) < 0.001 && Math.abs(s.R - 0.99766) < 1e-5);
  // the calendar round trip
  const jd = julian(2026, dayOfDate(2026, 8, 12), 18.5);
  const c = fromJulian(jd);
  assert.deepEqual([c.year, c.month, c.date], [2026, 8, 12]);
  assert.ok(Math.abs(c.hours - 18.5) < 1e-6);
});

test('the total solar eclipse of 12 August 2026 over Spain: total in Burgos and Valencia at ~18:30 UT, partial in Paris', () => {
  const burgos = greatestSolar(42.34, -3.7, 2026, 8, 12, 17.5, 19.5);
  assert.ok(burgos.total, `Burgos: magnitude ${burgos.mag.toFixed(4)}`);
  assert.ok(Math.abs(burgos.time - 18.48) < 0.1, `Burgos greatest at ${hhmm(burgos.time)} UT`);
  const valencia = greatestSolar(39.47, -0.38, 2026, 8, 12, 17.5, 19.5);
  assert.ok(valencia.total, `Valencia: ${valencia.mag.toFixed(4)}`);
  const paris = greatestSolar(48.86, 2.35, 2026, 8, 12, 17, 19.5);
  assert.ok(!paris.total && paris.mag > 0.85 && paris.mag < 0.98, `Paris: partial ${paris.mag.toFixed(3)}`);
  // nothing from Sydney (night there)
  assert.equal(greatestSolar(-33.9, 151.2, 2026, 8, 12, 17, 19.5).mag, 0);
  // the 8 April 2024 eclipse over Dallas (18:42 UT): total
  const dallas = greatestSolar(32.78, -96.8, 2024, 4, 8, 18, 19.5);
  assert.ok(dallas.total && Math.abs(dallas.time - 18.71) < 0.1, `Dallas ${dallas.mag} at ${hhmm(dallas.time)}`);
  // the greatest eclipse off Iceland (65.2° N, 25.2° W, 17:46 UT)
  const E = nextEclipse({ latitude: 0, longitude: 0, utcOffset: 0, year: 2026, day: 1, time: 0 }, { kind: 'solar', total: true, here: false });
  assert.equal(E.year, 2026);
  const ut = fromJulian(E.jd);
  assert.deepEqual([ut.month, ut.date], [8, 12]);
  assert.ok(Math.abs(E.latitude - 65.2) < 1.5 && Math.abs(E.longitude - -25.2) < 2, `${E.latitude}, ${E.longitude}`);
  assert.equal(E.type, 'total');
  assert.ok(shadowAxis(E.jd).hit, 'the shadow meets the Earth there');
});

test('jump to the next eclipse: from 1 January 2026 in Burgos the 12 August one, at its greatest', () => {
  const W = { latitude: 42.34, longitude: -3.7, utcOffset: 2, year: 2026, day: 1, time: 0 };
  const E = nextEclipse(W, { kind: 'solar' });
  assert.equal(E.type, 'total');
  assert.deepEqual([E.year, E.day], [2026, dayOfDate(2026, 8, 12)]);
  assert.ok(Math.abs(E.time - (18.48 + 2)) < 0.1, `${hhmm(E.time)} local (UTC+2)`);
  // the state at that moment: the sun covered, the sky in deep twilight, its light cut
  const S = skyState({ ...W, year: E.year, day: E.day, time: E.time });
  assert.ok(S.eclipse.solar?.total, 'total');
  assert.equal(S.sunLight, 0);
  assert.ok(S.skyEl < -9 && S.sun.elevation > 5, `the sun ${S.sun.elevation.toFixed(1)}° up, the sky as at ${S.skyEl.toFixed(1)}°`);
  // the next after it: the partial lunar eclipse of 28 August 2026 (04:13 UT, magnitude 0.93)
  const L = nextEclipse({ ...W, utcOffset: 0, year: 2026, day: 230 }, { kind: 'lunar' });
  assert.equal(L.type, 'partial');
  assert.deepEqual([L.year, L.day], [2026, dayOfDate(2026, 8, 28)]);
  assert.ok(Math.abs(L.magnitude - 0.93) < 0.03 && Math.abs(L.time - 4.22) < 0.15, `${L.magnitude} at ${hhmm(L.time)}`);
});

test('total lunar eclipses: 14 March and 7 September 2025, the moon copper-red and its light ~1/1000', () => {
  for (const [y, m, d, t, mag] of [[2025, 3, 14, 6 + 58.7 / 60, 1.178], [2025, 9, 7, 18 + 11.8 / 60, 1.362], [2026, 3, 3, 11 + 33.5 / 60, 1.151]]) {
    const E = nextEclipse({ latitude: 0, longitude: 0, utcOffset: 0, year: y, day: dayOfDate(y, m, d) - 2, time: 0 }, { kind: 'lunar', here: false, total: true });
    assert.deepEqual([E.year, E.day], [y, dayOfDate(y, m, d)]);
    assert.ok(Math.abs(E.time - t) < 5 / 60, `${y}-${m}-${d}: greatest at ${hhmm(E.time)} (${hhmm(t)})`);
    assert.ok(Math.abs(E.magnitude - mag) < 0.02, `umbral magnitude ${E.magnitude.toFixed(3)} (${mag})`);
    const L = lunarEclipse(bodies(at(0, 0, y, m, d, t)));
    assert.ok(L.total && L.red === 1 && L.light < 0.002, `in the umbra: light ${L.light}`);
  }
  // seen from London on 7 September 2025: the moon rises eclipsed (~19:00 UT)
  const Lon = nextEclipse({ latitude: 51.5, longitude: 0, utcOffset: 0, year: 2025, day: 200, time: 0 }, { kind: 'lunar', total: true });
  assert.deepEqual([Lon.year, Lon.day], [2025, dayOfDate(2025, 9, 7)]);
  assert.ok(Lon.time > 18.5, `${hhmm(Lon.time)} (the moon up)`);
  // outside: none; the penumbra greys it, less than the umbra
  assert.equal(lunarEclipse(bodies(at(0, 0, 2025, 9, 7, 12))), null);
  const pen = lunarEclipse(bodies(at(0, 0, 2025, 9, 7, 16.2)));
  assert.ok(pen && pen.umbral < 0 && pen.light < 0.9 && pen.light > 0.1, `penumbral: ${pen?.light}`);
});

test('the night light drops in totality, and in the Earth’s shadow: the agents see less', () => {
  const W = at(42.34, -3.7, 2026, 8, 12, 18.48);
  const total = skyState(W), before = skyState({ ...W, time: 17.5 });
  const sim = (S) => ({ night: S.night, moonDir: S.moon.dir, moonIllumination: S.moon.light, aurora: S.aurora.strength });
  const L0 = skyLightOf(sim(before)), L1 = skyLightOf(sim(total));
  assert.ok(L0 > 0.9, `before: ${L0}`);
  assert.ok(L1 < 0.3 && L1 < L0 / 4, `in totality the agents' light falls to a deep twilight's: ${L1.toFixed(3)}`);
  // a partial eclipse at 50 %: hardly darker
  const half = skyState({ ...W, time: 18.1 });
  assert.ok(half.eclipse.solar && half.eclipse.solar.obscuration > 0.3 && half.eclipse.solar.obscuration < 0.7);
  assert.ok(skyLightOf(sim(half)) > 0.85, 'half the sun: the eye hardly notices');
  // the blood moon: its light gone from the night
  const Wm = at(0, -100, 2025, 3, 14, 6.98);
  const full = skyState({ ...Wm, time: 3 }), blood = skyState(Wm);
  assert.ok(blood.moon.illumination > 0.98 && blood.moon.light < 0.002);
  const lf = skyLightOf(sim(full)), lb = skyLightOf(sim(blood));
  assert.ok(lb < lf * 0.4, `full ${lf.toFixed(3)} → eclipsed ${lb.toFixed(3)}`);
  const n1 = nightLook({ moonIllumination: full.moon.light, moonDir: full.moon.dir }), n2 = nightLook({ moonIllumination: blood.moon.light, moonDir: blood.moon.dir });
  assert.ok(n2.hemi < n1.hemi && n2.exposure >= n1.exposure, 'the renderer follows');
});

test('the stars wheel round the pole: Polaris at the latitude, Sirius and Vega where an independent sum puts them', () => {
  const C = starCatalogue();
  assert.ok(C.n > 4500 && C.n < 6000, `${C.n} stars`);
  assert.ok(Math.abs(C.mag[0] - -1.46) < 0.06, 'Sirius first');
  const star = (name) => Array.from(C.eq.slice(STAR_NAMES[name] * 3, STAR_NAMES[name] * 3 + 3));
  for (const [lat, lon] of [[51.5, 0], [64, -22], [30, 31], [10, 100]])
    for (const time of [0, 6, 13.5, 20]) {
      const S = skyState(at(lat, lon, 2026, 3, 1, time));
      const p = toAzEl(apply3(starMatrix(S), star('Polaris')));
      assert.ok(Math.abs(p.elevation - lat) < 0.8, `Polaris ${p.elevation.toFixed(2)}° at ${lat}°`);
    }
  // an independent sum (GMST, J2000 coordinates precessed by the general precession in RA, ~3.07 s/yr)
  const ref = (raJ, decJ, W) => {
    const jd = julian(W.year, W.day, W.time);
    const yrs = (jd - 2451545) / 365.25;
    const ra = raJ + (yrs * (3.075 + 1.336 * Math.sin(raJ * RAD) * Math.tan(decJ * RAD)) * 15) / 3600;
    const dec = decJ + (yrs * 20.04 * Math.cos(raJ * RAD)) / 3600;
    const gmst = 280.46061837 + 360.98564736629 * (jd - 2451545);
    const H = (gmst + W.longitude - ra) * RAD, la = W.latitude * RAD, d = dec * RAD;
    const el = Math.asin(Math.sin(la) * Math.sin(d) + Math.cos(la) * Math.cos(d) * Math.cos(H)) / RAD;
    const az = (Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(la) - Math.tan(d) * Math.cos(la)) / RAD + 180 + 360) % 360;
    return direction(az, el);
  };
  for (const W of [at(51.5, 0, 2026, 1, 1, 0), at(40.7, -74, 2026, 2, 14, 3), at(-33.9, 151.2, 2026, 12, 25, 12)]) {
    const S = skyState(W);
    const M = starMatrix(S);
    for (const [name, ra, dec] of [['Sirius', 101.287, -16.716], ['Vega', 279.235, 38.784], ['Arcturus', 213.915, 19.182]]) {
      const a = apply3(M, star(name)), b = ref(ra, dec, W);
      const ang = Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])) / RAD;
      assert.ok(ang < 0.1, `${name}: ${ang.toFixed(3)}° off`);
    }
  }
  // Vega at its upper culmination from London: 90 − 51.5 + 38.8 = 77.3° up, due south
  let best = { el: -90 };
  for (let t = 0; t < 24; t += 1 / 30) {
    const p = toAzEl(apply3(starMatrix(skyState(at(51.5, 0, 2026, 8, 1, t))), star('Vega')));
    if (p.elevation > best.el) best = { el: p.elevation, az: p.azimuth };
  }
  assert.ok(Math.abs(best.el - 77.3) < 0.3 && Math.abs(best.az - 180) < 3, `${best.el.toFixed(2)}° at ${best.az.toFixed(1)}°`);
  // they wheel: Sirius moves ~15° an hour, Polaris hardly
  const S1 = skyState(at(51.5, 0, 2026, 1, 1, 0)), S2 = skyState(at(51.5, 0, 2026, 1, 1, 1));
  const move = (n) => {
    const a = apply3(starMatrix(S1), star(n)), b = apply3(starMatrix(S2), star(n));
    return Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])) / RAD;
  };
  assert.ok(move('Sirius') > 12 && move('Polaris') < 0.5, `${move('Sirius').toFixed(1)}°, ${move('Polaris').toFixed(2)}°`);
  // the colours by spectral type: blue-white B, orange-red M (Betelgeuse)
  const [r1, , b1] = bvToRgb(-0.2), [r2, , b2] = bvToRgb(C.bv[STAR_NAMES.Betelgeuse]);
  assert.ok(b1 > r1 && r2 > b2 + 0.2);
});

test('the planets where the references put them: Venus to Meeus’ example, the oppositions on their dates', () => {
  // Meeus example 33.a: Venus on 1992 December 20, 0h TD: α 21h04m41.454s, δ −18°53′16.84″ (of date)
  const T = (2448976.5 - 2451545) / 36525;
  const v = planets(T).find((p) => p.name === 'venus');
  const q = apply3(precessionMatrix(T), v.eq);
  const ra = ((Math.atan2(q[1], q[0]) / RAD) + 360) % 360, dec = Math.asin(q[2]) / RAD;
  assert.ok(Math.abs(ra - 316.17273) < 0.1 && Math.abs(dec - -18.88801) < 0.1, `Venus ${ra.toFixed(3)} ${dec.toFixed(3)}`);
  assert.ok(v.mag < -3.8 && v.mag > -4.9, `Venus mag ${v.mag}`);
  // at opposition a planet stands opposite the sun (in ecliptic longitude: within a degree)
  for (const [name, y, m, d] of [['mars', 2025, 1, 16], ['jupiter', 2023, 11, 3], ['saturn', 2023, 8, 27], ['jupiter', 2024, 12, 7], ['saturn', 2024, 9, 8]]) {
    const TT = (julian(y, dayOfDate(y, m, d), 0) - 2451545) / 36525;
    const p = planets(TT).find((x) => x.name === name);
    const e = 23.43928 * RAD;
    const lam = ((Math.atan2(p.eq[1] * Math.cos(e) + p.eq[2] * Math.sin(e), p.eq[0]) / RAD) + 360) % 360;
    const off = ((((lam - sunApparent(TT).lam - 180) % 360) + 540) % 360) - 180;
    assert.ok(Math.abs(off) < 1, `${name} ${y}-${m}-${d}: ${off.toFixed(2)}° from opposition`);
  }
});

test('the Milky Way’s frame: its middle in Sagittarius, its pole in Coma Berenices', () => {
  const S = skyState(at(51.5, 0, 2026, 7, 15, 23));
  const M = starMatrix(S);
  const G = galacticMatrix(M);
  // the galactic centre (J2000 α 266.405°, δ −28.936°) maps to (1, 0, 0)
  const gc = apply3(G, apply3(M, eqVector(266.405, -28.936)));
  assert.ok(gc[0] > 0.9999, gc.join(','));
  const pole = apply3(GALACTIC, eqVector(192.859, 27.128));
  assert.ok(pole[2] > 0.9999);
});

test('the meteor showers peak on their dates, their rates by the radiant and the sky', () => {
  const peakDay = (name, year = 2026) => {
    const sh = METEOR_SHOWERS.find((s) => s.name === name);
    let best = { z: 0 };
    for (let d = 1; d <= 365; d++) for (const h of [0, 6, 12, 18]) {
      const z = showerZHR(sh, sunLongitudeAt(year, d, h));
      if (z > best.z) best = { z, d };
    }
    return best.d;
  };
  const near = (d, m, day, tol = 1) => Math.abs(d - dayOfDate(2026, m, day)) <= tol;
  assert.ok(near(peakDay('Perseids'), 8, 12), 'the Perseids on 12–13 August');
  assert.ok(near(peakDay('Geminids'), 12, 14), 'the Geminids on 14 December');
  assert.ok(near(peakDay('Quadrantids'), 1, 3), 'the Quadrantids on 3–4 January');
  assert.ok(near(peakDay('Leonids'), 11, 17), 'the Leonids on 17 November');
  assert.ok(near(peakDay('Lyrids'), 4, 22) && near(peakDay('Orionids'), 10, 21) && near(peakDay('Eta Aquariids'), 5, 6));
  // the night of 12–13 August from London: dozens an hour; 1 March: the sporadic few
  const W1 = at(51.5, 0, 2026, 8, 13, 2), W2 = at(51.5, 0, 2026, 3, 1, 2);
  const r1 = meteorRates(skyState(W1), { lm: 6.3, W: W1 }), r2 = meteorRates(skyState(W2), { lm: 6.3, W: W2 });
  assert.ok(r1.showers.find((s) => s.name === 'Perseids').rate > 30, `Perseids ${r1.total.toFixed(0)}/h`);
  assert.ok(r2.total > 1 && r2.total < 10, `any night: ${r2.total.toFixed(1)}/h`);
  // under cloud or a bright sky fewer; the radiant under the horizon: none of the shower
  assert.ok(meteorRates(skyState(W1), { lm: 4, W: W1 }).total < r1.total / 3);
  assert.equal(meteorRates(skyState(W1), { lm: 6.3, cover: 1, W: W1 }).total, 0);
  const south = at(-45, 170, 2026, 8, 13, 2);
  const rs = meteorRates(skyState(south), { lm: 6.3, W: south }).showers.find((s) => s.name === 'Perseids');
  assert.ok(!rs || rs.rate === 0, 'the Perseids’ radiant never rises at 45° S');
  // drawn from the rates: mostly faint, a fireball now and then
  let s = 1;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const ms = Array.from({ length: 3000 }, () => pickMeteor(r1, rnd));
  const fire = ms.filter((m) => m.fireball).length;
  assert.ok(fire > 10 && fire < 150, `${fire} fireballs in 3000`);
  assert.ok(ms.filter((m) => m.shower === 'Perseids').length > 2400);
  // the limiting magnitude: a dark night ~6.4, the moon and a town take some of it
  assert.ok(limitingMag({ el: -20 }) > 6 && limitingMag({ el: -20, moonLight: 1 }) < 5 && limitingMag({ el: -3 }) < 0);
});

test('the aurora by geomagnetic latitude and Kp: overhead in Tromsø, low over London in a storm, none in Madrid on a quiet night', () => {
  assert.ok(Math.abs(geomagneticLatitude(69.65, 18.96) - 67) < 2.5, 'Tromsø ~67° geomagnetic');
  assert.ok(ovalEdge(0) > ovalEdge(5) && ovalEdge(9) < 50);
  const s = (lat, lon, kp) => auroraAt({ latitude: lat, longitude: lon, kp, solarHour: 0 }).strength;
  // more with the activity, more toward the pole
  for (const [lat, lon] of [[51.5, 0], [59.9, 10.7], [40.4, -3.7]]) {
    let last = -1;
    for (const kp of [0, 2, 4, 6, 8, 9]) {
      const v = s(lat, lon, kp);
      assert.ok(v >= last - 1e-9, `${lat}°: Kp ${kp}`);
      last = v;
    }
  }
  assert.ok(s(69.65, 18.96, 3) > 0.4, 'Tromsø, Kp 3: overhead');
  assert.ok(s(51.5, 0, 1) < 0.02 && s(51.5, 0, 7) > 0.5, 'London: none on a quiet night, a storm’s low in the north');
  assert.ok(s(40.4, -3.7, 3) < 0.01, 'Madrid: none at Kp 3');
  // seen from London it lies to the north, from Hobart to the south; overhead under the oval
  const lon = auroraAt({ latitude: 51.5, longitude: 0, kp: 4 });
  assert.ok(lon.azimuth > 300 || lon.azimuth < 30, `London: ${lon.azimuth}°`);
  assert.ok(lon.base > 0 && lon.base < 40, `its foot ${lon.base.toFixed(1)}° up`);
  const hob = auroraAt({ latitude: -42.9, longitude: 147.3, kp: 7 });
  assert.ok(hob.azimuth > 130 && hob.azimuth < 230, `Hobart: ${hob.azimuth}°`);
  assert.ok(auroraAt({ latitude: 69.65, longitude: 18.96, kp: 3 }).overhead > 0.4);
  // by day none; at night it lights the agents' night a little
  const day = skyState(at(69.65, 18.96, 2026, 1, 10, 12, { utcOffset: 1, kp: 5 }));
  const night = skyState(at(69.65, 18.96, 2026, 1, 10, 23, { utcOffset: 1, kp: 5 }));
  assert.ok(night.aurora.strength > 0.4 && day.aurora.strength < night.aurora.strength);
  const base = { night: 1, moonDir: [0, -1, 0], moonIllumination: 0 };
  assert.ok(skyLightOf({ ...base, aurora: 1 }) > skyLightOf(base) * 2, 'a strong aurora: lighter than a moonless night');
});

test('the moon by its height: orange and larger low, white high; the sky renderer sets the eclipses', async () => {
  const { moonTint, SkyRenderer } = await import('../src/render/sky.js');
  const THREE = await import('three');
  const hi = moonTint(60), lo = moonTint(3);
  assert.ok(Math.abs(hi.color.r - hi.color.b) < 0.1 && hi.scale === 1, 'high: white, its size');
  assert.ok(lo.color.r > lo.color.g * 1.6 && lo.color.g > lo.color.b * 2, `low: orange (${lo.color.r.toFixed(2)}, ${lo.color.g.toFixed(2)}, ${lo.color.b.toFixed(2)})`);
  assert.ok(lo.scale > 1.2 && lo.squash < 1);
  const R = new SkyRenderer(new THREE.Scene());
  const cam = new THREE.PerspectiveCamera(60, 1, 0.1, 1000);
  R.group.visible = true;
  // the total eclipse: the moon's disc over the sun's, the corona on, the sky dark, the stars out
  R.set(skyState(at(42.34, -3.7, 2026, 8, 12, 18.48)), 0, new THREE.Color(), { W: {} });
  const E = R.uniforms.uEcl.value;
  assert.ok(E.y > E.x && E.z === 1 && E.w === 1, 'the corona and the horizon all round');
  assert.ok(R.night.limit > 2.5, `bright stars and planets show (limit ${R.night.limit.toFixed(1)})`);
  assert.equal(R.moon.visible, false, 'the moon drawn in the dome, over the sun');
  // the blood moon: the shadow on the disc, the umbra over all of it
  const S = skyState(at(51.5, 0, 2025, 9, 7, 19.0));
  R.set(S, 0, new THREE.Color(), { W: {} });
  R.update(cam, 1, 0.016);
  const sh = R.moonU.uShadow.value;
  assert.ok(sh.z > 1 && Math.hypot(sh.x, sh.y) + 1 < sh.z + 0.6, `the umbra (${sh.z.toFixed(2)} radii) over the disc`);
  // a planet among the stars, the stars drawn by tier (fewer on the laptop's)
  assert.ok(R.night.planetInfo.length === 4 && R.night.counts.medium < R.night.counts.high && R.night.counts.lowest < R.night.counts.low);
  // a meteor, a fireball
  const m = R.night.spawnMeteor({ fireball: true, time: 0 });
  assert.ok(m.fireball && m.dur >= 2);
  R.night.update(0.5, 0.016);
  assert.ok(R.night.meteorMesh.visible);
});
