// The documentation's links (WP-K, scripts/checkDocLinks.mjs): GitHub's heading slugs, links in code skipped, a
// broken file or anchor found in a small tree, and the repository's own docs and code citations with none broken.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { slugify, anchorsOf, linksOf, checkDocLinks, ROOT } from '../scripts/checkDocLinks.mjs';

test('headings slugged as GitHub does: lower case, punctuation dropped, spaces to dashes, repeats numbered', () => {
  assert.equal(slugify('Phase GP — The Rig workbench made real: hit zones, hit it, view, physics (`rigDamage`)'),
    'phase-gp--the-rig-workbench-made-real-hit-zones-hit-it-view-physics-rigdamage');
  assert.equal(slugify("The sculpt mode's look (branch `sculptLook`)"), 'the-sculpt-modes-look-branch-sculptlook');
  assert.equal(slugify('FV. three.js r169 → r187'), 'fv-threejs-r169--r187');
  assert.equal(slugify('A [link](x.md) and snake_case'), 'a-link-and-snake_case');
  const a = anchorsOf('# Top\n\n## Order\n\ntext\n\n## Order\n\n```\n## not a heading\n```\n<a name="here"></a>\n');
  assert.deepEqual([...a].sort(), ['here', 'order', 'order-1', 'top']);
});

test('links read from prose only: code spans and fences skipped, titles and angle brackets handled', () => {
  const l = linksOf('See [a](a.md#x) and `[b](b.md)`.\n```\n[c](c.md)\n```\n[d](<d e.md> "title") [e]: e.md\n[f]: f.md\n');
  assert.deepEqual(l.map((x) => x.target), ['a.md#x', 'd e.md', 'f.md']);
});

test('a small tree: a missing file, a missing anchor and a code citation found; the good ones pass', () => {
  // (the fixture's paths are built from D so that this file's own text cites no doc the checker would look for)
  const D = 'docs';
  const root = mkdtempSync(path.join(tmpdir(), 'doclinks-'));
  try {
    mkdirSync(path.join(root, D, 'plans'), { recursive: true });
    mkdirSync(path.join(root, 'src'), { recursive: true });
    writeFileSync(path.join(root, 'README.md'), `# R\n[docs](${D}/a.md) [gone](${D}/gone.md) [web](https://example.com)\n`);
    writeFileSync(path.join(root, D, 'a.md'), '# A\n## Two words\n[ok](plans/b.md#b-heading) [bad](plans/b.md#nope) [self](#two-words) [dir](plans/)\n');
    writeFileSync(path.join(root, D, 'plans/b.md'), '# B heading\n');
    writeFileSync(path.join(root, 'src/x.js'), `// see ${D}/a.md#two-words and ${D}/a.md#missing and ${D}/none.md\n`);
    const { broken } = checkDocLinks(root);
    assert.deepEqual(broken.map((b) => `${b.file} ${b.target}`).sort(), [
      `README.md ${D}/gone.md`,
      `${D}/a.md plans/b.md#nope`,
      `src/x.js ${D}/a.md#missing`,
      `src/x.js ${D}/none.md`,
    ]);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('the repository: every relative link and anchor in the docs, and every doc the code cites, resolves', () => {
  const { checked, broken } = checkDocLinks(ROOT);
  assert.ok(checked > 500, `only ${checked} links found`);
  assert.deepEqual(broken.map((b) => `${b.file}:${b.line} ${b.target} (${b.why})`), []);
});
