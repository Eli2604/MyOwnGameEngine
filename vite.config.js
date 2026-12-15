import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { devObjectsPlugin } from './scripts/devObjects.mjs';

export default defineConfig({
  base: './', // works from any sub path, e.g. GitHub Pages
  // (📦 Objects saved to the project: POST /__dev/objects writes public/library/objects/, the dev server only)
  plugins: [devObjectsPlugin(import.meta.dirname)],
  build: {
    target: 'es2022',
    rollupOptions: {
      // the simulation, and the soldier rig test page
      input: { main: resolve(import.meta.dirname, 'index.html'), rig: resolve(import.meta.dirname, 'rig.html'), camp: resolve(import.meta.dirname, 'camp.html') },
    },
  },
  worker: { format: 'es' }, // the operator sculpt runs in module workers (src/operator/sculpt.worker.js)
});
