import { createPlatform } from './platform';
import { App } from './ui/app';

/**
 * 入口：自动识别运行环境（抖音小游戏 / 浏览器）并启动应用。
 * 抖音小游戏构建产物入口为 game.js（由 scripts/build.mjs 打包 src/main.ts 生成）。
 */
function boot(): void {
  try {
    const platform = createPlatform();
    const app = new App(platform);
    (globalThis as { __digitalStorm?: App }).__digitalStorm = app;
  } catch (error) {
    if (typeof console !== 'undefined' && typeof console.error === 'function') {
      console.error('[digital-storm] boot failed:', error);
    }
  }
}

const hasDom = typeof document !== 'undefined';
if (hasDom && document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
