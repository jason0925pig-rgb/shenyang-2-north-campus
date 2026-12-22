// Builds src/vendor/rime-gpu.min.js (survival WebGPU runtime) from src/rime/gpu.
// Requires esbuild, three@0.186.0 and three-avbd@0.2.1 resolvable through
// NODE_PATH; runtime and the normal `node build.mjs` never need node_modules.
//
//   $env:NODE_PATH = "$env:TEMP\rimefall-...\node_modules"
//   node tools/build-rime-gpu.mjs
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const esbuild = require('esbuild');
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const entry = join(root, 'src', 'rime', 'gpu', 'entry.js');
const outfile = join(root, 'src', 'vendor', 'rime-gpu.min.js');

const banner = `/*!
 * rime-gpu.min.js - survival runtime for "霜线 · 雪夜回声".
 * Bundles three.js r186 (three/webgpu + three/tsl) and three-avbd 0.2.1 (GPU
 * rigid body solver), both MIT licensed. Full notices: src/vendor/rime-gpu.LICENSE.txt
 * Generated from src/rime/gpu/entry.js with esbuild; do not edit by hand.
 */`;

await esbuild.build({
  entryPoints: [entry],
  bundle: true,
  format: 'iife',
  minify: true,
  target: 'es2022',
  outfile,
  nodePaths: process.env.NODE_PATH ? process.env.NODE_PATH.split(';').filter(Boolean) : [],
  banner: { js: banner },
  legalComments: 'none',
  logLevel: 'info'
});
console.log('Built', outfile);