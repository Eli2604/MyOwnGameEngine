// The user checks (FEAT-327, WP-UCHECK): every check in scripts/planChecks.data.mjs names an item of the plan and has a
// link, steps, a question and a valid state; PLAN.md's User checks section lists exactly the waiting ones in the plan's
// order (so it is rebuilt after a change: `node scripts/planSync.mjs`); no file links to the retired tonight page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHECKS, SERVER } from '../scripts/planChecks.data.mjs';
import { ROUND } from '../scripts/planSync.data.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PLAN = readFileSync(path.join(ROOT, 'docs/plans/PLAN.md'), 'utf8');
const DONE = readFileSync(path.join(ROOT, 'docs/plans/history/done-items.md'), 'utf8');
const itemExists = (id) => PLAN.includes(`id="${id.toLowerCase()}"`) || DONE.includes(`id="${id.toLowerCase()}"`);
const STATES = ['waiting', 'passed', 'failed'];

test('every check names an item and has a link, steps, a question and a valid state', () => {
  assert.match(SERVER, /^http:\/\/localhost:\d+$/);
  let n = 0;
  for (const [id, list] of Object.entries(CHECKS)) {
    assert.match(id, /^(FEAT|ENG|AAA)-\d+$/, id);
    assert.ok(itemExists(id), `${id}: no such item in PLAN.md or done-items.md`);
    assert.ok(Array.isArray(list) && list.length, `${id}: no checks`);
    list.forEach((c, i) => {
      const at = `${id} check ${i + 1} (${c.title})`;
      n++;
      assert.ok(c.wp === null || /^WP-[A-Z0-9]+$/.test(c.wp), `${at}: wp`);
      assert.ok(typeof c.title === 'string' && c.title.trim(), `${at}: title`);
      assert.ok(typeof c.link === 'string' && c.link.startsWith('/') && !/\s/.test(c.link), `${at}: link`);
      assert.ok(Array.isArray(c.steps) && c.steps.length && c.steps.every((s) => typeof s === 'string' && s.trim()), `${at}: steps`);
      assert.ok(typeof c.answer === 'string' && c.answer.trim(), `${at}: answer`);
      assert.ok(STATES.includes(c.state), `${at}: state ${c.state}`);
      const fu = [c.followUp ?? []].flat();
      for (const f of fu) assert.ok(/^(FEAT|ENG|AAA)-\d+$/.test(f) && itemExists(f), `${at}: follow-up ${f}`);
      if (c.state === 'waiting') {
        assert.equal(c.said, undefined, `${at}: waiting but has the user's words`);
      } else {
        assert.match(c.date ?? '', /^\d{4}-\d{2}-\d{2}$/, `${at}: date`);
        assert.ok(typeof c.said === 'string' && c.said.trim(), `${at}: the user's words`);
      }
      if (c.state === 'failed') assert.ok(fu.length, `${at}: failed without a follow-up item`);
    });
  }
  assert.ok(n > 100, 'the old page\'s checks are here');
});

test('PLAN.md\'s User checks list exactly the waiting checks, in the plan\'s order', () => {
  // the order: the first round line naming the package (else linking the item), then the item id, then the file's order
  const roundOf = (c, id) => {
    let k = c.wp ? ROUND.findIndex((r) => new RegExp(`\\b${c.wp}\\b`).test(r)) : -1;
    if (k < 0) k = ROUND.findIndex((r) => r.includes(`#${id.toLowerCase()})`));
    return k < 0 ? Infinity : k;
  };
  const num = (id) => [id.replace(/-.*/, ''), +id.replace(/\D/g, '')];
  const all = [];
  for (const [id, list] of Object.entries(CHECKS)) list.forEach((c, i) => all.push({ id, i, c, r: roundOf(c, id) }));
  all.sort((a, b) => a.r - b.r || (num(a.id)[0] < num(b.id)[0] ? -1 : num(a.id)[0] > num(b.id)[0] ? 1 : num(a.id)[1] - num(b.id)[1]) || a.i - b.i);
  const want = all.filter((x) => x.c.state === 'waiting').map((x) => `check-${x.id.toLowerCase()}-${x.i + 1}`);

  const sec = PLAN.split(/^## User checks\r?$/m)[1]?.split(/^## /m)[0];
  assert.ok(sec, 'PLAN.md has a "User checks" section');
  const rows = [...sec.matchAll(/^(\d+)\. <a id="(check-[a-z]+-\d+-\d+)"><\/a>(.*)$/gm)];
  assert.deepEqual(rows.map((m) => m[2]), want, 'run node scripts/planSync.mjs after changing scripts/planChecks.data.mjs');
  rows.forEach((m, k) => assert.equal(+m[1], k + 1, 'numbered one by one'));
  // each row carries its link, and its steps and question follow it
  for (const x of all.filter((y) => y.c.state === 'waiting')) {
    const row = rows.find((m) => m[2] === `check-${x.id.toLowerCase()}-${x.i + 1}`);
    assert.ok(row[3].includes(`(${SERVER}${x.c.link})`), `${row[2]}: its link`);
  }
  assert.equal((sec.match(/^ {3}- \*\*Answer:\*\* /gm) ?? []).length, want.length, 'a question under each');
  // the answered ones are in the done items, not in the plan's list
  const answered = all.filter((x) => x.c.state !== 'waiting');
  const rec = DONE.split(/^## User checks: passed and failed\r?$/m)[1] ?? '';
  for (const x of answered) assert.ok(rec.includes(`**${x.c.title}**`), `${x.id} ${x.c.title}: recorded in done-items.md`);
});

test('the tonight page is gone and no file links to it', () => {
  const name = ['test', 'tonight'].join('-') + '.md';   // (built so that this file does not cite it)
  assert.equal(existsSync(path.join(ROOT, 'docs/plans', name)), false);
  const link = new RegExp(`\\]\\([^)]*\\b${name.replace('.', '\\.')}|docs/plans/${name.replace('.', '\\.')}`);
  const bad = [];
  const walk = (dir) => {
    for (const d of readdirSync(dir, { withFileTypes: true })) {
      if (d.name === 'node_modules' || d.name.startsWith('.')) continue;
      const p = path.join(dir, d.name);
      if (d.isDirectory()) walk(p);
      else if (/\.(md|m?js|json|html)$/.test(d.name) && link.test(readFileSync(p, 'utf8'))) bad.push(path.relative(ROOT, p));
    }
  };
  for (const d of ['docs', 'scripts', 'src', 'test']) walk(path.join(ROOT, d));
  if (link.test(readFileSync(path.join(ROOT, 'README.md'), 'utf8'))) bad.push('README.md');
  assert.deepEqual(bad, []);
});
