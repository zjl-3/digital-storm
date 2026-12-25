import { MemoryStorage, SafeStorage, type KVStorage } from '../data/storage';
import type { CanvasLike, Platform, PointerHandlers, ScreenMetrics, ShareOutcome, SharePayload } from './types';

/**
 * 抖音小游戏运行环境（全局 `tt` 对象）的最小结构定义。
 * 仅使用官方小游戏 API 中稳定存在的同步/事件类接口，并在调用前逐项做 typeof 检测；
 * 未在真机验证过的能力不会被假设为可用。
 */
export interface DouyinTT {
  createCanvas?: () => CanvasLike & { getContext(type: '2d'): CanvasRenderingContext2D | null };
  getSystemInfoSync?: () => {
    windowWidth?: number;
    windowHeight?: number;
    pixelRatio?: number;
    safeArea?: { top?: number; bottom?: number };
  };
  onTouchStart?: (cb: (event: DouyinTouchEvent) => void) => void;
  onTouchMove?: (cb: (event: DouyinTouchEvent) => void) => void;
  onTouchEnd?: (cb: (event: DouyinTouchEvent) => void) => void;
  onTouchCancel?: (cb: (event: DouyinTouchEvent) => void) => void;
  onShow?: (cb: () => void) => void;
  onHide?: (cb: () => void) => void;
  getStorageSync?: (key: string) => unknown;
  setStorageSync?: (key: string, data: unknown) => void;
  removeStorageSync?: (key: string) => void;
  vibrateShort?: (options?: { success?: () => void; fail?: () => void }) => void;
  shareAppMessage?: (options: Record<string, unknown>) => void;
  onShareAppMessage?: (cb: () => Record<string, unknown>) => void;
  setClipboardData?: (options: { data: string; success?: () => void; fail?: () => void }) => void;
}

export interface DouyinTouchEvent {
  touches?: Array<{ clientX: number; clientY: number }>;
  changedTouches?: Array<{ clientX: number; clientY: number }>;
}

/** 抖音小游戏平台实现（全局 tt）。 */
export class DouyinPlatform implements Platform {
  readonly name = 'douyin' as const;
  readonly storage: KVStorage;
  readonly canvas: CanvasLike;
  readonly ctx: CanvasRenderingContext2D;

  private width = 390;
  private height = 844;
  private pixelRatio = 1;
  private safeTop = 0;
  private safeBottom = 0;
  private frameSeq = 0;
  private shareHandler: (() => SharePayload) | null = null;

  constructor(private readonly tt: DouyinTT) {
    if (typeof tt.createCanvas !== 'function') {
      throw new Error('tt.createCanvas is not available');
    }
    const canvas = tt.createCanvas();
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Douyin canvas 2D context is unavailable');
    this.canvas = canvas;
    this.ctx = ctx;

    let info: ReturnType<NonNullable<DouyinTT['getSystemInfoSync']>> = {};
    try {
      info = tt.getSystemInfoSync ? tt.getSystemInfoSync() : {};
    } catch {
      info = {};
    }
    this.width = Number(info.windowWidth) > 0 ? Number(info.windowWidth) : 390;
    this.height = Number(info.windowHeight) > 0 ? Number(info.windowHeight) : 844;
    this.pixelRatio = Number(info.pixelRatio) > 0 ? Math.min(3, Number(info.pixelRatio)) : 1;
    this.safeTop = Number(info.safeArea?.top) > 0 ? Number(info.safeArea?.top) : 0;
    this.safeBottom = info.safeArea && Number(info.safeArea.bottom) > 0 ? Math.max(0, this.height - Number(info.safeArea.bottom)) : 0;
    canvas.width = Math.round(this.width * this.pixelRatio);
    canvas.height = Math.round(this.height * this.pixelRatio);

    this.storage = new SafeStorage(this.createStorage());
  }

  private createStorage(): KVStorage {
    const tt = this.tt;
    if (typeof tt.getStorageSync !== 'function' || typeof tt.setStorageSync !== 'function') {
      return new MemoryStorage();
    }
    return {
      getItem: (key: string): string | null => {
        try {
          const value = tt.getStorageSync?.(key);
          return typeof value === 'string' && value !== '' ? value : null;
        } catch {
          return null;
        }
      },
      setItem: (key: string, value: string): void => {
        tt.setStorageSync?.(key, value);
      },
      removeItem: (key: string): void => {
        if (typeof tt.removeStorageSync === 'function') tt.removeStorageSync(key);
        else tt.setStorageSync?.(key, '');
      },
    };
  }

  createOffscreenCanvas(width: number, height: number): CanvasLike {
    const canvas = this.tt.createCanvas ? this.tt.createCanvas() : this.canvas;
    canvas.width = Math.max(1, Math.round(width));
    canvas.height = Math.max(1, Math.round(height));
    return canvas;
  }

  now(): number {
    const perf = (globalThis as { performance?: { now?: () => number } }).performance;
    if (perf && typeof perf.now === 'function') return perf.now();
    return Date.now();
  }

  metrics(): ScreenMetrics {
    return {
      width: this.width,
      height: this.height,
      pixelRatio: this.pixelRatio,
      safeTop: this.safeTop,
      safeBottom: this.safeBottom,
    };
  }

  requestFrame(callback: () => void): number {
    const id = ++this.frameSeq;
    const raf = (globalThis as { requestAnimationFrame?: (cb: () => void) => number }).requestAnimationFrame;
    if (typeof raf === 'function') {
      raf(() => callback());
    } else {
      setTimeout(() => callback(), 16);
    }
    return id;
  }

  cancelFrame(_id: number): void {
    // 主循环只保留一个在途帧，由 App 自身判定是否需要继续调度
  }

  onPointer(handlers: PointerHandlers): void {
    const tt = this.tt;
    const pointOf = (event: DouyinTouchEvent): { x: number; y: number } | null => {
      const touch = event.touches?.[0] ?? event.changedTouches?.[0];
      if (!touch) return null;
      return { x: Number(touch.clientX) || 0, y: Number(touch.clientY) || 0 };
    };
    tt.onTouchStart?.((event) => {
      const p = pointOf(event);
      if (p) handlers.down(p.x, p.y);
    });
    tt.onTouchMove?.((event) => {
      const p = pointOf(event);
      if (p) handlers.move(p.x, p.y);
    });
    const end = (event: DouyinTouchEvent): void => {
      const p = pointOf(event);
      if (p) handlers.up(p.x, p.y);
    };
    tt.onTouchEnd?.(end);
    tt.onTouchCancel?.(() => handlers.cancel?.());
  }

  onShow(callback: () => void): void {
    this.tt.onShow?.(callback);
  }

  onHide(callback: () => void): void {
    this.tt.onHide?.(callback);
  }

  vibrateShort(): void {
    try {
      if (typeof this.tt.vibrateShort === 'function') this.tt.vibrateShort({});
    } catch {
      // 忽略
    }
  }

  setShareHandler(handler: () => SharePayload): void {
    this.shareHandler = handler;
    const tt = this.tt;
    if (typeof tt.onShareAppMessage === 'function') {
      tt.onShareAppMessage(() => {
        const payload = handler();
        return {
          title: payload.title,
          desc: payload.desc ?? '',
          query: payload.query ?? '',
        };
      });
    }
  }

  getSharePayload(): SharePayload | null {
    return this.shareHandler ? this.shareHandler() : null;
  }

  async share(payload: SharePayload): Promise<ShareOutcome> {
    const tt = this.tt;
    if (typeof tt.shareAppMessage !== 'function') {
      return (await this.copyText(payload.desc ? `${payload.title}\n${payload.desc}` : payload.title)) ? 'copied' : 'unsupported';
    }
    return new Promise<ShareOutcome>((resolve) => {
      try {
        tt.shareAppMessage?.({
          title: payload.title,
          desc: payload.desc ?? '',
          query: payload.query ?? '',
          success: () => resolve('shared'),
          fail: () => resolve('failed'),
        });
      } catch {
        resolve('failed');
      }
    });
  }

  async copyText(text: string): Promise<boolean> {
    const tt = this.tt;
    if (typeof tt.setClipboardData !== 'function') return false;
    return new Promise<boolean>((resolve) => {
      try {
        tt.setClipboardData?.({
          data: text,
          success: () => resolve(true),
          fail: () => resolve(false),
        });
      } catch {
        resolve(false);
      }
    });
  }

  async saveImage(_dataUrl: string, _filename: string): Promise<boolean> {
    // 抖音小游戏保存相册需要本地临时文件路径与相册权限，当前版本未在真机验证，明确返回不支持。
    return false;
  }
}

/** 检测当前运行时是否提供抖音小游戏全局对象。 */
export function detectDouyinTT(): DouyinTT | null {
  const g = globalThis as { tt?: DouyinTT };
  if (g.tt && typeof g.tt.createCanvas === 'function') return g.tt;
  return null;
}
