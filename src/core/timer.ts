/**
 * 计时器与时间格式化。
 * 计时始终用「时间差」计算（当前时钟读数 - 本段开始读数 + 已累计时长），
 * 不做定时器逐帧累加，避免掉帧/后台挂起造成误差。
 */

export type Clock = () => number;

export class Stopwatch {
  private accumulated = 0;
  private startedAt: number | null = null;

  constructor(private readonly clock: Clock = () => Date.now()) {}

  get running(): boolean {
    return this.startedAt !== null;
  }

  /** 当前累计毫秒数（含正在进行的这一段）。不会为负数。 */
  get elapsedMs(): number {
    if (this.startedAt === null) return Math.max(0, this.accumulated);
    return Math.max(0, this.accumulated + (this.clock() - this.startedAt));
  }

  /** 开始计时；已经在计时则返回 false 且不重置起点。 */
  start(): boolean {
    if (this.startedAt !== null) return false;
    this.startedAt = this.clock();
    return true;
  }

  /** 暂停计时并把本段时长并入累计值，返回当前总时长。 */
  pause(): number {
    if (this.startedAt !== null) {
      this.accumulated = Math.max(0, this.accumulated + (this.clock() - this.startedAt));
      this.startedAt = null;
    }
    return this.elapsedMs;
  }

  /** 结束计时（等同暂停），返回冻结的最终时长。 */
  stop(): number {
    return this.pause();
  }

  /** 清零并停止。 */
  reset(): void {
    this.accumulated = 0;
    this.startedAt = null;
  }

  /** 从快照恢复：设置已累计时长并保持暂停，之后由调用方决定何时继续。 */
  restore(elapsedMs: number): void {
    this.accumulated = Math.max(0, Number.isFinite(elapsedMs) ? elapsedMs : 0);
    this.startedAt = null;
  }
}

/** 格式化为 MM:SS.CC（分:秒.厘秒），精确到 10ms，向下取整。 */
export function formatTime(ms: number): string {
  const safe = Number.isFinite(ms) ? Math.max(0, ms) : 0;
  const totalCentis = Math.floor(safe / 10);
  const centis = totalCentis % 100;
  const totalSeconds = Math.floor(totalCentis / 100);
  const seconds = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60);
  return `${pad2(minutes)}:${pad2(seconds)}.${pad2(centis)}`;
}

/** 格式化为 MM:SS（用于倒计时整秒显示）。 */
export function formatShortTime(ms: number): string {
  const safe = Number.isFinite(ms) ? Math.max(0, ms) : 0;
  const totalSeconds = Math.ceil(safe / 1000);
  const seconds = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60);
  return `${pad2(minutes)}:${pad2(seconds)}`;
}

/** 把毫秒格式化为中文可读时长，如「2 分 13 秒」「38 秒」。 */
export function formatReadable(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  if (totalSeconds < 60) return `${totalSeconds} 秒`;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes} 分 ${pad2(seconds)} 秒`;
}

function pad2(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}
