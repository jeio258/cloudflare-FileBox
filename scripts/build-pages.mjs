#!/usr/bin/env node
import { build } from 'esbuild';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(root, 'dist-pages');
mkdirSync(outDir, { recursive: true });

const result = await build({
  entryPoints: [resolve(root, 'entries/pages.ts')],
  outfile: resolve(outDir, '_worker.js'),
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  target: 'es2022',
  mainFields: ['module', 'main'],
  external: ['node:*'],
  minify: true,
  legalComments: 'none',
  logLevel: 'info',
});
if (result.errors.length) process.exit(1);

writeFileSync(
  resolve(outDir, '_routes.json'),
  JSON.stringify({ version: 1, include: ['/*'], exclude: [] }, null, 2) + '\n',
);
console.log('[build-pages] dist-pages/_worker.js + _routes.json 已生成');
