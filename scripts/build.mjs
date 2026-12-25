#!/usr/bin/env node
// 统一构建脚本：web（浏览器预览版）与 douyin（抖音小游戏产物）共用同一份 TypeScript 源码。
import { build } from 'esbuild';
import { mkdir, rm, writeFile, copyFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const target = process.argv[2] ?? 'all';
const common = {
  entryPoints: [resolve(root, 'src/main.ts')],
  bundle: true,
  format: 'iife',
  target: ['es2019'],
  sourcemap: false,
  legalComments: 'none',
  logLevel: 'info',
};

async function buildWeb() {
  const outDir = resolve(root, 'dist/web');
  await mkdir(outDir, { recursive: true });
  await build({ ...common, outfile: resolve(outDir, 'app.js') });
  await copyFile(resolve(root, 'index.html'), resolve(outDir, 'index.html'));
  // GitHub Pages 直接以 main 分支根目录发布：同步一份构建产物到仓库根，index.html 通过 ./app.js 加载。
  await copyFile(resolve(outDir, 'app.js'), resolve(root, 'app.js'));
  console.log('[build] web  -> dist/web（已同步根目录 app.js 供 GitHub Pages 使用）');
}

async function buildDouyin() {
  const outDir = resolve(root, 'dist/douyin');
  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });
  await build({ ...common, outfile: resolve(outDir, 'game.js') });
  // 抖音小游戏运行配置：竖屏。真机发布前请按官方文档补全 appid 与分包/权限等字段。
  await writeFile(
    resolve(outDir, 'game.json'),
    JSON.stringify({ deviceOrientation: 'portrait', showStatusBar: false }, null, 2) + '\n',
    'utf8',
  );
  await writeFile(
    resolve(outDir, 'project.config.json'),
    JSON.stringify(
      {
        appid: '',
        projectname: 'digital-storm',
        setting: { es6: false, minified: true, postcss: false, urlCheck: false },
        packOptions: { ignore: [] },
      },
      null,
      2,
    ) + '\n',
    'utf8',
  );
  console.log('[build] douyin -> dist/douyin');
}

if (target === 'web' || target === 'all') await buildWeb();
if (target === 'douyin' || target === 'all') await buildDouyin();
