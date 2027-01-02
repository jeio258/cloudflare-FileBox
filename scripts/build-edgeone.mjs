#!/usr/bin/env node
import { build } from 'esbuild';
import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const functionsDir = resolve(root, 'cloud-functions');
mkdirSync(functionsDir, { recursive: true });

const result = await build({
  entryPoints: [resolve(root, 'entries/edgeone.ts')],
  outfile: resolve(functionsDir, '[[default]].js'),
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node20',
  mainFields: ['module', 'main'],
  minify: true,
  legalComments: 'none',
  logLevel: 'info',
});
if (result.errors.length) process.exit(1);
const outfile = resolve(functionsDir, '[[default]].js');
copyFileSync(outfile, resolve(functionsDir, 'index.js'));

console.log('[build:edgeone] cloud-functions/{index,[[default]]}.js 已生成');
