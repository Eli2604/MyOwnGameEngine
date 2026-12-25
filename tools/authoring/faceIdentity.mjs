/**
 * The face sliders' identity mapping (FEAT-337, AAA A5) written from the ICT head's fit: src/files/rules/faceIdentity.json,
 * which slider moves which of the head's identity modes and by how much (in the scans' standard deviations at the
 * slider's +1; its -1 the opposite). tools/authoring/ictHead.mjs fitted each slider's combination of the modes to the
 * slider's own field on the sculpted head (head.json `sliders`); this keeps those combinations in a rules file of their
 * own, sparse (a mode under `min` left out), so they can be read and tuned by hand, and read by the figure
 * (operator/ictHead.js ictCoeffs through sim/faceIdentity.js) and by the assistant (listLooks, setAgentLooks) alike.
 * A slider the modes explain too little of (its fit under the tool's FIT_MIN) is moved by the head's shape modes instead (headShape.json sliders): `modes` null.
 *
 *   node tools/authoring/faceIdentity.mjs [--min 0.01]
 *
 * Run it again after ictHead.mjs. Hand tuning: edit faceIdentity.json (a slider's `gain`, a mode's weight, `limit`);
 * this tool writes it over (keep the hand values by setting `gain`, which it carries over).
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const HEAD = new URL('../../public/library/objects/anatomy/heads/ict-face/head.json', import.meta.url);
const OUT = new URL('../../src/files/rules/faceIdentity.json', import.meta.url);
const arg = (k, d) => {
  const i = process.argv.indexOf(k);
  return i > 0 ? process.argv[i + 1] : d;
};

/** The rules from head.json's meta (its `sliders`, `identity.K`) and the old rules (their gains kept). */
export function identityRules(meta, old = null, min = 0.01) {
  const sliders = {};
  for (const [k, S] of Object.entries(meta.sliders)) {
    const modes = S.c ? Object.fromEntries(S.c.map((w, m) => [String(m), +w.toFixed(4)]).filter(([, w]) => Math.abs(w) >= min)) : null;
    sliders[k] = { fit: S.fit, gain: old?.sliders?.[k]?.gain ?? 1, modes };
  }
  return {
    _: 'The face sliders behind the ICT head\'s identity (FEAT-337, AAA A5; written by tools/authoring/faceIdentity.mjs from the head\'s fit, head.json sliders): per slider (sim/faceSculpt.js FACE_FIELDS) the identity modes it moves, each by its weight at the slider\'s +1 (in the scans\' standard deviations; -1 the opposite), times gain. fit: how much of the slider\'s own field on the sculpted head the modes explain (0..1); modes null: under the tool\'s 0.35, the head\'s shape modes move it (src/files/rules/headShape.json sliders, FEAT-337 WP-HEADID; the shader\'s field only on the sculpted head). limit: no coefficient past this many standard deviations, whatever the preset, his own identity and the sliders add (no caricature). Read by operator/ictHead.js ictCoeffs (sim/faceIdentity.js) and by the assistant (listLooks, setAgentLooks).',
    modes: meta.identity.K,
    limit: old?.limit ?? 3,
    sliders,
  };
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('tools/authoring/faceIdentity.mjs')) {
  const meta = JSON.parse(readFileSync(HEAD, 'utf8'));
  const old = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : null;
  const R = identityRules(meta, old, +arg('--min', 0.01));
  // (each slider a line: CRLF as the repo's JSON)
  const lines = Object.entries(R.sliders).map(([k, S]) => `    ${JSON.stringify(k)}: ${JSON.stringify(S).replace(/,"/g, ', "').replace(/":/g, '": ')}`);
  const text = `{\n  "_": ${JSON.stringify(R._)},\n  "modes": ${R.modes},\n  "limit": ${R.limit},\n  "sliders": {\n${lines.join(',\n')}\n  }\n}\n`;
  writeFileSync(OUT, text.replace(/\r?\n/g, '\r\n'));
  for (const [k, S] of Object.entries(R.sliders)) console.log(k, S.modes ? Object.keys(S.modes).length + ' modes' : 'the shader\'s field', 'fit', S.fit);
}
