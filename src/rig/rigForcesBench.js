import { compileRigForces, sampleRigForces, answerBody, answerSolid, answerSheet, contactRim, answerMotor, strikeOutcome, sampleText, normalizeContact, normalizeTrack, FORCE_KINDS, CONTACT_SHAPES } from '../sim/rigForces.js';
import { CLOTHS } from '../sim/lines.js';
import { SOFT_KINDS } from '../sim/softBodies.js';

/**
 * The Rig's force test (FEAT-201, PLAN3 GV): a rig's force clip played against a test object, as Hit it does
 * (rig/rigWorkbenchPanel.js: Hit it › Forces; rig/rigBench.js draws the arrows and the object). Pure: no
 * three.js, no DOM.
 *
 *   FORCE_TESTS                          the test objects: a crate, a container, a man, a brick wall, a steel plate;
 *                                        sheets (a sail, a cotton sheet, a balloon: torn or not by the force over
 *                                        the contact's rim, answerSheet; their strength their cloth's, their skin's)
 *   startForcePreview(rig, clip, test)   → a preview (its compiled forces, the object's state)
 *   stepForcePreview(P, dt)              on by dt: the tracks at the time, each answered by the object (pushed,
 *                                        held, lifted; crushed or not; a strike through resolveImpact; a motor
 *                                        stalled or driving) → P.frame { t, arrows: [{ contact, dir, F, pressure,
 *                                        kind }], lines: [text], object: { p, v, state } }
 *   contact and track edits              addContact, updateContact, removeContact, addForceClip, removeForceClip,
 *                                        addForceTrack, updateForceTrack, removeForceTrack (on a rig definition:
 *                                        { contacts, forces }; each checked, → a new definition)
 *   parseKeys('0:0, 0.5:900') / keysText(keys)   a track's keys as the panel writes them
 */
export const FORCE_TESTS = {
  crate: { label: 'Crate (50 kg, μ 0.5)', kind: 'body', mass: 50, mu: 0.5, size: [0.6, 0.6, 0.6], cls: 'wood' },
  container: { label: 'Container (24 t, μ 0.4)', kind: 'body', mass: 24000, mu: 0.4, size: [2.4, 2.6, 6], cls: 'steel' },
  man: { label: 'A man (80 kg, μ 0.8)', kind: 'body', mass: 80, mu: 0.8, size: [0.5, 1.8, 0.3], cls: 'flesh' },
  brickWall: { label: 'Brick wall', kind: 'solid', cls: 'brick', size: [3, 2.4, 0.3] },
  steelPlate: { label: 'Steel plate', kind: 'solid', cls: 'steel', size: [2, 2, 0.02] },
  sail: { label: 'A sail (sailcloth)', kind: 'sheet', cloth: 'sailcloth', size: [3, 3, 0.002] },
  sheet: { label: 'A cotton sheet', kind: 'sheet', cloth: 'cotton', size: [2, 2, 0.001] },
  balloon: { label: 'A balloon (its skin)', kind: 'sheet', skin: 'balloon', size: [0.28, 0.28, 0.28] },
};
/** A test sheet's strength (N/m): its cloth's (sim/lines.js CLOTHS), its skin's tear (sim/softBodies.js SOFT_KINDS). */
export const sheetOf = (O) => (O.skin ? SOFT_KINDS[O.skin]?.skin.tear : CLOTHS[O.cloth]?.strength) ?? 0;
export const FORCE_TEST_KEYS = Object.keys(FORCE_TESTS);

/** A preview of a rig's force clip against a test object (at the rig's scale k). */
export function startForcePreview(rig, clip, test = 'crate', { k = 1 } = {}) {
  const R = compileRigForces(rig, { k });
  const C = R.clips[clip];
  if (!C) throw new Error(`No force clip “${clip}” (${Object.keys(R.clips).join(', ') || 'none'})`);
  const O = FORCE_TESTS[test] ?? FORCE_TESTS.crate;
  return { R, clip, test: FORCE_TESTS[test] ? test : 'crate', O, t: 0, length: C.length, loop: C.loop, playing: true, p: [0, 0, 0], v: [0, 0, 0], frame: null, peak: { F: 0, pressure: 0 }, torn: false };
}

const ANS = { state: 'held', a: [0, 0, 0], N: 0, grip: 0 };
const MOT = { speed: 0, torque: 0, stalled: false, margin: 0, force: 0 };
const Fw = [0, 0, 0];
const kN = (x) => (Math.abs(x) >= 1000 ? `${(x / 1000).toFixed(1)} kN` : `${x.toFixed(0)} N`);

/** The preview on by dt: its tracks, each answered by the test object. → its frame. */
export function stepForcePreview(P, dt) {
  const t0 = P.t;
  P.t += dt;
  if (P.t > P.length) {
    if (P.loop) P.t %= P.length || 1;
    else (P.t = P.length), (P.playing = false);
  }
  const n = sampleRigForces(P.R, P.clip, t0, P.t);
  const O = P.O;
  const arrows = [];
  const lines = [];
  // the forces on the object summed (a body answers to their sum), each contact's own pressure
  let fx = 0, fy = 0, fz = 0;
  for (let i = 0; i < n; i++) {
    const S = P.R.samples[i];
    arrows.push({ contact: S.contact?.id ?? null, joint: S.track.joint ?? null, at: S.contact?.at ?? null, bone: S.contact?.bone ?? null, zone: S.contact?.zone ?? null, dir: [S.dir[0], S.dir[1], S.dir[2]], F: S.F, pressure: S.pressure, kind: S.kind });
    P.peak.F = Math.max(P.peak.F, S.F);
    P.peak.pressure = Math.max(P.peak.pressure, S.pressure);
    let what = '';
    if (S.kind === 'motor') {
      // (its load: the object's weight on its arm, rolling or held by its friction)
      const load = O.kind === 'body' ? O.mass * 9.81 * (O.mu ?? 0.5) * (S.track.arm ?? 1) : Infinity;
      answerMotor(S.track, load, S.value, MOT);
      what = MOT.stalled ? `stalled: the ${O.label.split(' (')[0].toLowerCase()} holds it (${kN(MOT.force)} at its arm)` : `drives at ${MOT.speed.toFixed(2)} rad/s (${Math.round(MOT.margin * 100)}% to spare)`;
    } else if (S.kind === 'strike' && O.cls) {
      const r = strikeOutcome(S, O.cls, [S.dir[0], S.dir[1], S.dir[2]], [-S.dir[0], -S.dir[1], -S.dir[2]], { layer: [[O.cls, O.size?.[2] ?? 0.3]] });
      what = `${r.outcome}${r.depth ? ` ${(r.depth * 1000).toFixed(1)} mm in` : ''}, ${r.absorbed.toFixed(0)} J taken`;
      if (O.kind === 'body') {
        // (the blow's impulse shared with its mass)
        const dv = S.J / O.mass;
        P.v[0] += S.dir[0] * dv;
        P.v[2] += S.dir[2] * dv;
        what += `; it goes at ${dv.toFixed(2)} m/s`;
      }
    } else if (S.kind === 'ram') {
      what = 'a ram: its body’s own speed (played in the simulation)';
    } else {
      const sgn = S.kind === 'pull' ? -1 : 1;
      fx += S.dir[0] * S.F * sgn;
      fy += S.dir[1] * S.F * sgn;
      fz += S.dir[2] * S.F * sgn;
    }
    if (O.kind === 'sheet' && S.contact && S.kind !== 'motor' && S.kind !== 'ram' && S.kind !== 'lift') {
      const s = answerSheet(S.F, contactRim(S.contact, P.R.k), sheetOf(O));
      what += `${what ? '; ' : ''}${s.tears ? (O.skin ? 'it bursts' : 'it tears') : 'it holds'} (${(s.q / 1000).toFixed(1)} kN/m round the contact, ${(s.over * 100).toFixed(0)}% of its strength)`;
      if (s.tears) P.torn = true;
    }
    if (O.kind === 'solid' && S.kind !== 'motor' && S.kind !== 'ram') {
      const s = answerSolid(S.pressure, O.cls);
      what += `${what ? '; ' : ''}${s.crush ? 'it breaks in' : 'it holds'} (${(s.over * 100).toFixed(s.over < 0.01 ? 2 : 0)}% of its strength)`;
    }
    lines.push(`${sampleText(S)}${what ? ` → ${what}` : ''}`);
  }
  // the body's answer to the forces: held, slid, lifted (and slowing on its friction once let go)
  if (O.kind === 'body') {
    Fw[0] = fx;
    Fw[1] = fy;
    Fw[2] = fz;
    answerBody(Fw, O, ANS);
    const sp = Math.hypot(P.v[0], P.v[2]);
    if (ANS.state === 'held' && sp > 0) {
      // (sliding on: its friction slows it)
      const dec = Math.min(sp, (O.mu ?? 0.5) * 9.81 * dt);
      P.v[0] -= (P.v[0] / sp) * dec;
      P.v[2] -= (P.v[2] / sp) * dec;
    } else {
      P.v[0] += ANS.a[0] * dt;
      P.v[1] += ANS.a[1] * dt;
      P.v[2] += ANS.a[2] * dt;
    }
    if (P.p[1] <= 0 && P.v[1] < 0) P.v[1] = 0;
    for (let i = 0; i < 3; i++) P.p[i] += P.v[i] * dt;
    if (P.p[1] < 0) P.p[1] = 0;
    if (n && (fx || fy || fz)) lines.push(`${O.label}: ${ANS.state}${ANS.state === 'held' ? ` (its grip ${kN(ANS.grip)} against ${kN(Math.hypot(fx, fz))})` : ''}, at ${Math.hypot(...P.v).toFixed(2)} m/s`);
  }
  P.frame = { t: P.t, arrows, lines, object: { test: P.test, p: P.p.slice(), v: P.v.slice(), state: O.kind === 'body' ? ANS.state : P.torn ? 'torn' : 'fixed', size: O.size }, peak: { ...P.peak } };
  return P.frame;
}

/* ---------------------------------------------------------------- editing (the panel's) */
const copy = (v) => JSON.parse(JSON.stringify(v ?? {}));
/** A track's keys from text: "0:0, 0.5:900, 1:0" → [[0, 0], [0.5, 900], [1, 0]]. */
export function parseKeys(text) {
  const out = [];
  for (const part of String(text ?? '').split(/[,;\s]+/)) {
    if (!part) continue;
    const [a, b] = part.split(':').map(Number);
    if (!Number.isFinite(a) || !Number.isFinite(b)) throw new Error(`A key is time:value (not “${part}”)`);
    out.push([a, b]);
  }
  return out.sort((x, y) => x[0] - y[0]);
}
export const keysText = (keys = []) => keys.map((k) => `${k[0]}:${k[1]}`).join(', ');

/** { contacts, forces } of a definition, copied (to edit). */
const forcesOf = (def) => ({ contacts: copy(def?.contacts), forces: copy(def?.forces) });

export function addContact(def, c = {}) {
  const D = forcesOf(def);
  let id = String(c.id ?? '').trim() || 'contact';
  for (let n = 2; D.contacts[id]; n++) id = `${String(c.id ?? 'contact').trim() || 'contact'}${n}`;
  const { id: _, ...rest } = c;
  void _;
  D.contacts[id] = { bone: rest.bone ?? 'root', shape: CONTACT_SHAPES.includes(rest.shape) ? rest.shape : 'sphere', size: rest.size ?? [0.05], ...rest };
  normalizeContact(id, D.contacts[id]);
  return D;
}
export function updateContact(def, id, patch = {}) {
  const D = forcesOf(def);
  if (!D.contacts[id]) throw new Error(`No contact “${id}”`);
  D.contacts[id] = { ...D.contacts[id], ...patch };
  if (patch.shape || patch.size) delete D.contacts[id].area; // (its area again from its shape, unless given with it)
  if (patch.area) D.contacts[id].area = patch.area;
  normalizeContact(id, D.contacts[id]);
  return D;
}
export function removeContact(def, id) {
  const D = forcesOf(def);
  for (const [cid, F] of Object.entries(D.forces)) if ((F.tracks ?? []).some((t) => t.contact === id)) throw new Error(`Contact “${id}” is in clip “${cid}”: remove its tracks first`);
  delete D.contacts[id];
  return D;
}
export function addForceClip(def, id, o = {}) {
  const D = forcesOf(def);
  const k = String(id ?? '').trim();
  if (!k) throw new Error('A clip has a name');
  if (D.forces[k]) throw new Error(`A clip “${k}” is already there`);
  D.forces[k] = { length: o.length ?? 1, loop: !!o.loop, tracks: o.tracks ?? [] };
  return D;
}
export function removeForceClip(def, id) {
  const D = forcesOf(def);
  delete D.forces[id];
  return D;
}
export function addForceTrack(def, clip, t = {}) {
  const D = forcesOf(def);
  if (!D.forces[clip]) throw new Error(`No force clip “${clip}”`);
  const kind = FORCE_KINDS.includes(t.kind) ? t.kind : 'push';
  const T = kind === 'motor' ? { joint: t.joint ?? 'root', kind, maxTorque: t.maxTorque ?? 500, arm: t.arm ?? 0.5, keys: t.keys ?? [[0, 1]] } : { contact: t.contact ?? Object.keys(D.contacts)[0], kind, dir: t.dir ?? [0, 0, 1], keys: t.keys ?? (kind === 'strike' ? [[0.3, 6]] : [[0, 0], [0.5, 500], [1, 0]]) };
  normalizeTrack(T);
  if (T.contact && !D.contacts[T.contact]) throw new Error(`No contact “${T.contact}”: add one first`);
  D.forces[clip].tracks.push(T);
  return D;
}
export function updateForceTrack(def, clip, i, patch = {}) {
  const D = forcesOf(def);
  const T = D.forces[clip]?.tracks?.[i];
  if (!T) throw new Error(`No track ${i} in “${clip}”`);
  Object.assign(T, patch);
  normalizeTrack(T);
  if (T.contact && !D.contacts[T.contact]) throw new Error(`No contact “${T.contact}”`);
  return D;
}
export function removeForceTrack(def, clip, i) {
  const D = forcesOf(def);
  D.forces[clip]?.tracks?.splice(i, 1);
  return D;
}
