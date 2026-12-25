import type { KVStorage } from '../data/storage';

/** 屏幕度量：width/height 为逻辑像素（CSS px），pixelRatio 为设备像素比。 */
export interface ScreenMetrics {
  width: number;
  height: number;
  pixelRatio: number;
  /** 顶部安全区（刘海/状态栏）高度，逻辑像素 */
  safeTop: number;
  /** 底部安全区（手势条）高度，逻辑像素 */
  safeBottom: number;
}

/** 指针事件统一坐标：相对画布左上角的逻辑像素。 */
export interface PointerHandlers {
  down(x: number, y: number): void;
  move(x: number, y: number): void;
  up(x: number, y: number): void;
  cancel?(): void;
}

export interface SharePayload {
  title: string;
  desc?: string;
  /** 分享卡片图片（data URL），仅部分平台支持 */
  imageDataUrl?: string;
  /** 启动参数（如挑战编号） */
  query?: string;
}

export type ShareOutcome = 'shared' | 'copied' | 'cancelled' | 'unsupported' | 'failed';

/**
 * 平台适配接口：UI 与游戏逻辑只依赖它，不直接接触 window / document / tt。
 * 这样 Web 预览与抖音小游戏可以共用同一套代码；真正调用平台 API 的实现全部收敛在
 * platform/web.ts 与 platform/douyin.ts。
 */
export interface Platform {
  readonly name: 'web' | 'douyin';
  readonly storage: KVStorage;
  readonly canvas: CanvasLike;
  readonly ctx: CanvasRenderingContext2D;
  /** 创建离屏画布（用于生成分享卡片图片） */
  createOffscreenCanvas(width: number, height: number): CanvasLike;

  /** 单调时钟（毫秒） */
  now(): number;
  metrics(): ScreenMetrics;
  requestFrame(callback: () => void): number;
  cancelFrame(id: number): void;
  onPointer(handlers: PointerHandlers): void;
  onShow(callback: () => void): void;
  onHide(callback: () => void): void;

  vibrateShort(): void;
  /** 注册平台分享回调（如抖音的分享菜单） */
  setShareHandler(handler: () => SharePayload): void;
  share(payload: SharePayload): Promise<ShareOutcome>;
  copyText(text: string): Promise<boolean>;
  /** 把 data URL 图片保存到相册/下载；不支持时返回 false */
  saveImage(dataUrl: string, filename: string): Promise<boolean>;
}

/** 平台画布的最小接口（DOM canvas 与抖音 canvas 都满足）。 */
export interface CanvasLike {
  width: number;
  height: number;
  getContext(type: '2d'): CanvasRenderingContext2D | null;
}
