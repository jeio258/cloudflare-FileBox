#!/usr/bin/env node
/**
 * 构建首页客户端脚本产物：src/templates/home-script.ts → src/templates/home-script.min.ts。
 * 先让 esbuild 打包并求值 TS 模块拿到 HOME_JS 源码字符串，再压缩为 ES2020；
 * 不依赖脆弱的字符串替换，也不在运行期引入额外依赖。
 * 修改 src/templates/home-script.ts 后需重新运行 `npm run build:client`。
 */
import { build, transform } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sourceFile = resolve(root, 'src/templates/home-script.ts');
const outFile = resolve(root, 'src/templates/home-script.min.ts');

// 1) 打包 TS 模块为单文件 ESM，再通过 data URL 导入求值，取得 HOME_JS 原始字符串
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

// 2) 压缩：保持顶层全局函数名供内联事件处理器调用，只压缩语法/空白/局部标识符
const minified = await transform(mod.HOME_JS, {
  loader: 'js',
  minify: true,
  target: 'es2020',
  legalComments: 'none',
});
const homeJsMin = minified.code.trimEnd();

// 3) 语法校验：写到系统临时目录后执行 node --check，完成即清理
const tmpDir = mkdtempSync(join(tmpdir(), 'fcb-build-client-'));
try {
  const tmpJs = join(tmpDir, 'home.js');
  writeFileSync(tmpJs, homeJsMin);
  execFileSync(process.execPath, ['--check', tmpJs], { stdio: 'pipe' });
} finally {
  rmSync(tmpDir, { recursive: true, force: true });
}

// 4) 生成 TS 模块：JSON 字符串转义换行/引号/反斜杠，并转义行分隔符
const literal = JSON.stringify(homeJsMin)
  .replace(/\u2028/g, '\\u2028')
  .replace(/\u2029/g, '\\u2029');
const output = `/**
 * 由 scripts/build-client.mjs 自动生成，请勿手改。
 * 源文件：src/templates/home-script.ts；修改后运行 npm run build:client。
 */
export const HOME_JS_MIN = ${literal};
`;
writeFileSync(outFile, output);
console.log(
  `[build:client] ${Buffer.byteLength(mod.HOME_JS)}B → ${Buffer.byteLength(homeJsMin)}B，已生成 ${outFile.replace(`${root}/`, '')}`,
);
