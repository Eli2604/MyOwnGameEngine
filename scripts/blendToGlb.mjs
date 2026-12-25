#!/usr/bin/env node
/**
 * A .blend as a GLB through the user's own Blender, headless (FEAT-336, WP-SOURCES; optional: BlendKit and
 * Blend Swap give mostly .blend files). Nothing is installed: without a Blender path the import of a .blend is
 * refused with a message (scripts/sourceImport.mjs).
 *
 *   BLENDER="C:/Program Files/Blender Foundation/Blender 4.2/blender.exe" node scripts/blendToGlb.mjs in.blend out.glb
 *   BLENDER=… npm run dev          (the Online sources pane may then import .blend picks)
 */
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { pathToFileURL } from 'node:url';

const run = promisify(execFile);

/** Blender's Python: open the file, export every object as one GLB (its materials and maps packed in). */
export const EXPORT_PY = (out) => `import bpy\nbpy.ops.export_scene.gltf(filepath=${JSON.stringify(out)}, export_format='GLB', export_apply=True)\n`;

/** bytes of a .blend → bytes of a GLB. blender: its executable's path. */
export async function convertBlend(bytes, { blender = process.env.BLENDER, timeout = 5 * 60e3 } = {}) {
  if (!blender) throw new Error('no Blender: set BLENDER to its executable');
  const dir = await mkdtemp(join(tmpdir(), 'blend2glb-'));
  try {
    const inp = join(dir, 'in.blend');
    const out = join(dir, 'out.glb');
    await writeFile(inp, bytes);
    await run(blender, ['-b', inp, '--python-expr', EXPORT_PY(out)], { timeout, windowsHide: true, maxBuffer: 16 << 20 });
    return await readFile(out);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [inp, out] = process.argv.slice(2);
  if (!inp || !out) {
    console.log('node scripts/blendToGlb.mjs in.blend out.glb   (BLENDER: the path to blender)');
    process.exit(1);
  }
  await writeFile(out, await convertBlend(await readFile(inp)));
  console.log(`${out} written`);
}
