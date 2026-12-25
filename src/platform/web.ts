import { MemoryStorage, SafeStorage, type KVStorage } from '../data/storage';
import type { CanvasLike, Platform, PointerHandlers, ScreenMetrics, ShareOutcome, SharePayload } from './types';

/** 把 localStorage 包装成 KVStorage；访问被禁用时返回 null，由 SafeStorage 兜底。 */
function createWebStorage(): KVStorage {
  try {
    const ls = window.localStorage;
    const probe = '__digital_storm_probe__';
    ls.setItem(probe, '1');
    ls.removeItem(probe);
    return {
      getItem: (key) => ls.getItem(key),
      setItem: (key, value) => ls.setItem(key, value),
      removeItem: (key) => ls.removeItem(key),
    };
  } catch {
    return new MemoryStorage();
  }
}

/** 浏览器（开发预览 / H5 调试）平台实现。 */
export class WebPlatform implements Platform {
  readonly name = 'web' as const;
  readonly storage: KVStorage;
  readonly canvas: CanvasLike;
  readonly ctx: CanvasRenderingContext2D;

  private readonly el: HTMLCanvasElement;
  private cssWidth = 390;
  private cssHeight = 844;
  private dpr = 1;
  private frameSeq = 0;
  private shareHandler: (() => SharePayload) | null = null;

  constructor() {
    let el = document.getElementById('game') as HTMLCanvasElement | null;
    if (!el) {
      el = document.createElement('canvas');
      el.id = 'game';
      document.body.appendChild(el);
    }
    this.el = el;
    const ctx = el.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas 2D context is unavailable');
    this.ctx = ctx;
    this.canvas = el;
    this.storage = new SafeStorage(createWebStorage());
    this.resize();

    window.addEventListener('resize', () => this.resize());
    window.addEventListener('orientationchange', () => this.resize());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.hideCallbacks.forEach((cb) => cb());
      else this.showCallbacks.forEach((cb) => cb());
    });
  }

  private readonly showCallbacks: Array<() => void> = [];
  private readonly hideCallbacks: Array<() => void> = [];

  private resize(): void {
    const rect = this.el.getBoundingClientRect();
    const cssWidth = Math.max(1, Math.round(rect.width || window.innerWidth || 390));
    const cssHeight = Math.max(1, Math.round(rect.height || window.innerHeight || 844));
    const dpr = Math.min(3, Math.max(1, window.devicePixelRatio || 1));
    this.cssWidth = cssWidth;
    this.cssHeight = cssHeight;
    this.dpr = dpr;
    const pw = Math.round(cssWidth * dpr);
    const ph = Math.round(cssHeight * dpr);
    if (this.el.width !== pw || this.el.height !== ph) {
      this.el.width = pw;
      this.el.height = ph;
    }
  }

  now(): number {
    return performance.now();
  }

  createOffscreenCanvas(width: number, height: number): CanvasLike {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width));
    canvas.height = Math.max(1, Math.round(height));
    return canvas;
  }

  metrics(): ScreenMetrics {
    return { width: this.cssWidth, height: this.cssHeight, pixelRatio: this.dpr, safeTop: 0, safeBottom: 0 };
  }

  requestFrame(callback: () => void): number {
    const id = ++this.frameSeq;
    const raf = window.requestAnimationFrame ?? ((cb: FrameRequestCallback) => window.setTimeout(() => cb(performance.now()), 16));
    raf(() => callback());
    return id;
  }

  cancelFrame(id: number): void {
    // 浏览器端用自增 id 仅作标识；取消通过 flag 在 App 内处理，这里无需真正取消
    void id;
  }

  onPointer(handlers: PointerHandlers): void {
    const toLocal = (event: PointerEvent): { x: number; y: number } => {
      const rect = this.el.getBoundingClientRect();
      return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    };
    this.el.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      try {
        this.el.setPointerCapture(event.pointerId);
      } catch {
        // 忽略：部分环境不支持 pointer capture
      }
      const p = toLocal(event);
      handlers.down(p.x, p.y);
    });
    this.el.addEventListener('pointermove', (event) => {
      if (event.buttons === 0 && event.pointerType === 'mouse') return;
      const p = toLocal(event);
      handlers.move(p.x, p.y);
    });
    const finish = (event: PointerEvent): void => {
      const p = toLocal(event);
      handlers.up(p.x, p.y);
    };
    this.el.addEventListener('pointerup', finish);
    this.el.addEventListener('pointercancel', () => handlers.cancel?.());
    this.el.addEventListener('contextmenu', (event) => event.preventDefault());
  }

  onShow(callback: () => void): void {
    this.showCallbacks.push(callback);
  }

  onHide(callback: () => void): void {
    this.hideCallbacks.push(callback);
  }

  vibrateShort(): void {
    try {
      if (typeof navigator.vibrate === 'function') navigator.vibrate(12);
    } catch {
      // 忽略
    }
  }

  setShareHandler(handler: () => SharePayload): void {
    this.shareHandler = handler;
  }

  /** 供宿主页面或调试面板读取当前注册的分享内容 */
  getSharePayload(): SharePayload | null {
    return this.shareHandler ? this.shareHandler() : null;
  }

  async share(payload: SharePayload): Promise<ShareOutcome> {
    const nav = navigator as Navigator & { share?: (data: { title?: string; text?: string }) => Promise<void> };
    if (typeof nav.share === 'function') {
      try {
        await nav.share({ title: payload.title, text: payload.desc ?? payload.title });
        return 'shared';
      } catch (error) {
        if (error && (error as { name?: string }).name === 'AbortError') return 'cancelled';
      }
    }
    const copied = await this.copyText(payload.desc ? `${payload.title}\n${payload.desc}` : payload.title);
    return copied ? 'copied' : 'unsupported';
  }

  async copyText(text: string): Promise<boolean> {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // 退回到 execCommand
    }
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.left = '-9999px';
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(area);
      return ok;
    } catch {
      return false;
    }
  }

  async saveImage(dataUrl: string, filename: string): Promise<boolean> {
    try {
      const link = document.createElement('a');
      link.href = dataUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      return true;
    } catch {
      return false;
    }
  }
}
