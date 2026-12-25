// The motion database (FEAT-340, AAA A10) built from our own clips: src/files/rules/motionMatching.json's takes
// played through operator/rig.js's clips (no mocap data: decision D9) into src/files/motionDb.json.
//   node scripts/motionDb.mjs            build and write it
//   node scripts/motionDb.mjs --check    build and compare with the file (exit 1 when it is out of date)
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { buildMotionDb } from '../src/operator/motionDb.js';

const OUT = new URL('../src/files/motionDb.json', import.meta.url);
const t0 = Date.now();
const db = buildMotionDb();
const text = JSON.stringify(db) + '\n';
const onDisk = text.replace(/\n/g, '\r\n'); // (CRLF on disk, LF in git)
const n = db.src.length / 5;
const down = db.contacts.filter((c) => c).length;
const info = `${n} frames in ${db.takes.length} takes (${db.takes.map((t) => t.name).join(', ')}), ${(text.length / 1024).toFixed(0)} KB, a foot down in ${Math.round((down / n) * 100)} % of them; built in ${Date.now() - t0} ms`;
if (process.argv.includes('--check')) {
  const was = existsSync(OUT) ? readFileSync(OUT, 'utf8').replace(/\r\n/g, '\n') : '';
  if (was !== text) {
    console.error('src/files/motionDb.json is out of date: node scripts/motionDb.mjs');
    process.exit(1);
  }
  console.log('up to date: ' + info);
} else {
  writeFileSync(OUT, onDisk);
  console.log('src/files/motionDb.json: ' + info);
}
