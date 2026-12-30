#!/usr/bin/env node
/**
 * The hoofed animals' feet read off their drawn figures into src/files/rules/beastTracks.json `beasts` (FEAT-323): so
 * the simulation (sim/hoofGait.js), which reads no figure, stamps each print under the hoof as it is drawn. Per species
 * (render/beasts.js BEAST_SPECIES, its figure file's default variant, size 1): its scale s (the stride's unit), and per
 * leg (LF, RF, LH, RH) the hip (its leg's top bone, in the figure's own frame: +z ahead, +x its left), the hoof's bone
 * from the hip (end: what rig/beastClips.js footLock holds), the sole's middle from the hip (sole: the middle of the
 * lowest of the hoof's vertices, hide and plain) and the leg's length (len: hip to the hoof's bone).
 *
 *   node scripts/beastFeet.mjs           write them
 *   node scripts/beastFeet.mjs --check   say whether the file is as the figures are (exit 1 if not)
 *
 * test/hoofPrints.test.js checks the file against the figures too.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildBeast, beastFiguresReady, BEAST_SPECIES } from '../src/render/beasts.js';

const FILE = fileURLToPath(new URL('../src/files/rules/beastTracks.json', import.meta.url));
const LEGS = ['LF', 'RF', 'LH', 'RH'];
const R3 = (v) => Math.round(v * 1000) / 1000;

/** The feet of a species read off its figure (size 1). */
export function feetOfFigure(sp) {
  const F = buildBeast(sp, undefined, 1, {});
  if (!F) throw new Error(`no figure for ${sp}`);
  const bone = (n) => F.T.bones.find((b) => b.name === n);
  const legs = {};
  for (const id of LEGS) {
    const top = bone(id + '0').pos, end = bone(id + '3').pos;
    const bi = F.T.bones.indexOf(bone(id + '3'));
    // (its hoof's own bones, the pastern's and the coffin joint's under bone 3 (render/creatureDigits.js, WP-CREATUREDIGITS):
    // at rest where bone 3 puts them, so a vertex shared between them is still bone 3's as the figure stands)
    const hoof = new Set([bi, ...(F.T.hoof?.bones ?? []).filter((b) => b.parent === id + '3' || b.name.startsWith(id + '3')).map((b) => b.index)]);
    const on = (SI, SW, i) => [0, 1, 2, 3].reduce((m, k) => m + (hoof.has(SI[i * 4 + k]) ? SW[i * 4 + k] : 0), 0);
    // (the hoof's vertices: hide and plain, those its bone moves most)
    const pts = [];
    for (const G of [F.T.lods[0], F.T.plainGeo]) {
      const P = G.attributes.position.array, SI = G.attributes.skinIndex.array, SW = G.attributes.skinWeight.array;
      for (let i = 0; i < P.length / 3; i++) if (hoof.has(SI[i * 4]) && on(SI, SW, i) > 0.5) pts.push([P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]);
    }
    const low = Math.min(...pts.map((p) => p[1]));
    const sole = pts.filter((p) => p[1] < low + 0.03);
    const mx = sole.reduce((a, p) => a + p[0], 0) / sole.length, mz = sole.reduce((a, p) => a + p[2], 0) / sole.length;
    legs[id] = {
      hip: top.map(R3),
      end: [end[0] - top[0], end[1] - top[1], end[2] - top[2]].map(R3),
      sole: [mx - top[0], low - top[1], mz - top[2]].map(R3),
      len: R3(Math.hypot(end[0] - top[0], end[1] - top[1], end[2] - top[2])),
    };
  }
  return { s: F.s, legs };
}

/** Every species' feet. */
export async function beastFeet() {
  await beastFiguresReady(BEAST_SPECIES);
  return Object.fromEntries(BEAST_SPECIES.map((sp) => [sp, feetOfFigure(sp)]));
}

/** JSON as the rules' files are: two spaces, CRLF, short arrays of numbers on one line. */
function format(o) {
  return JSON.stringify(o, null, 2).replace(/\[\s+(-?[\d.e-]+(?:,\s+-?[\d.e-]+)*)\s+\]/g, (m, s) => '[' + s.split(/,\s+/).join(', ') + ']').replace(/\r?\n/g, '\r\n') + '\r\n';
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const T = JSON.parse(readFileSync(FILE, 'utf8'));
  const next = { ...T, beasts: await beastFeet() };
  if (process.argv.includes('--check')) {
    const same = JSON.stringify(T.beasts) === JSON.stringify(next.beasts);
    console.log(same ? 'beastTracks.json beasts: as the figures are' : 'beastTracks.json beasts: NOT as the figures are (node scripts/beastFeet.mjs)');
    process.exit(same ? 0 : 1);
  }
  writeFileSync(FILE, format(next));
  console.log(`beastTracks.json: the feet of ${Object.keys(next.beasts).join(', ')}`);
}
