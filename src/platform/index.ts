import type { Platform } from './types';
import { WebPlatform } from './web';
import { detectDouyinTT, DouyinPlatform } from './douyin';

/**
 * 按运行环境选择平台适配器：
 * - 存在抖音小游戏全局 tt.createCanvas 时走抖音适配器；
 * - 否则走浏览器 Web 适配器（本地调试 / H5 预览）。
 */
export function createPlatform(): Platform {
  const tt = detectDouyinTT();
  if (tt) return new DouyinPlatform(tt);
  return new WebPlatform();
}

export type { Platform } from './types';
