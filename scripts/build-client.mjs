#!/usr/bin/env node
import { build, transform } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sourceFile = resolve(root, 'src/templates/home-script.ts');
const outFile = resolve(root, 'src/templates/home-script.min.ts');

const bundled = await build({
  entryPoints: [sourceFile],
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'node',
  target: 'node18',
  logLevel: 'silent',
});
if (bundled.errors.length) process.exit(1);
const bundleCode = Buffer.from(bundled.outputFiles[0].contents).toString('base64');
const mod = await import(`data:text/javascript;base64,${bundleCode}`);
if (typeof mod.HOME_JS !== 'string' || !mod.HOME_JS.trim()) {
  throw new Error('src/templates/home-script.ts 未导出非空的 HOME_JS');
}

const minified = await transform(mod.HOME_JS, {
  loader: 'js',
  minify: true,
  target: 'es2020',
  legalComments: 'none',
});
const homeJsMin = minified.code.trimEnd();

const tmpDir = mkdtempSync(join(tmpdir(), 'fcb-build-client-'));
try {
  const tmpJs = join(tmpDir, 'home.js');
  writeFileSync(tmpJs, homeJsMin);
  execFileSync(process.execPath, ['--check', tmpJs], { stdio: 'pipe' });
} finally {
  rmSync(tmpDir, { recursive: true, force: true });
}

const styleBundle = await build({
  entryPoints: [resolve(root, 'src/templates/style.ts')],
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'node',
  target: 'node18',
  logLevel: 'silent',
});
if (styleBundle.errors.length) process.exit(1);
const styleCode = Buffer.from(styleBundle.outputFiles[0].contents).toString('base64');
const styleMod = await import(`data:text/javascript;base64,${styleCode}`);
if (typeof styleMod.STYLE !== 'string' || !styleMod.STYLE.trim()) {
  throw new Error('src/templates/style.ts 未导出非空的 STYLE');
}
const styleMin = (
  await transform(styleMod.STYLE, {
    loader: 'css',
    minify: true,
    target: 'es2020',
    legalComments: 'none',
  })
).code.trim();
writeFileSync(
  resolve(root, 'src/templates/style.min.ts'),
  `export const STYLE_MIN = ${JSON.stringify(styleMin)};\n`,
);
console.log(
  `[build:client] style ${Buffer.byteLength(styleMod.STYLE)}B → ${Buffer.byteLength(styleMin)}B，已生成 src/templates/style.min.ts`,
);

const literal = JSON.stringify(homeJsMin)
  .replace(/\u2028/g, '\\u2028')
  .replace(/\u2029/g, '\\u2029');
const output = `export const HOME_JS_MIN = ${literal};\n`;
writeFileSync(outFile, output);
console.log(
  `[build:client] ${Buffer.byteLength(mod.HOME_JS)}B → ${Buffer.byteLength(homeJsMin)}B，已生成 ${outFile.replace(`${root}/`, '')}`,
);
