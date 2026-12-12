// The matte service (scripts/matte.mjs): only this machine's pages may ask it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localOrigin, MATTE } from '../scripts/matte.mjs';

test('the matte service: this machine only, on 8081', () => {
  for (const o of [undefined, 'null', 'http://127.0.0.1:5173', 'http://localhost:5173', 'http://[::1]:8000']) assert.ok(localOrigin(o), String(o));
  for (const o of ['https://example.com', 'http://127.0.0.1.evil.com', 'not a url']) assert.ok(!localOrigin(o), o);
  assert.equal(MATTE.port, 8081);
});
