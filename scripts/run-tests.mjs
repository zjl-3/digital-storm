#!/usr/bin/env node
// 测试运行器：用 esbuild 将 tests/*.test.ts 逐个打成 CommonJS，再用 Node 内置测试运行器执行。
import { build } from 'esbuild';
import { mkdir, readdir, rm } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const testsDir = resolve(root, 'tests');
const outDir = resolve(root, '.test-build');

await rm(outDir, { recursive: true, force: true });
await mkdir(outDir, { recursive: true });

const entries = (await readdir(testsDir)).filter((f) => f.endsWith('.test.ts')).sort();
if (entries.length === 0) {
  console.error('No test files found in tests/.');
  process.exit(1);
}

const outputs = [];
for (const file of entries) {
  const outfile = join(outDir, file.replace(/\.ts$/, '.cjs'));
  await build({
    entryPoints: [join(testsDir, file)],
    outfile,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: ['node20'],
    logLevel: 'warning',
  });
  outputs.push(outfile);
}

const result = spawnSync(process.execPath, ['--test', ...outputs], { stdio: 'inherit' });
process.exit(result.status ?? 1);
