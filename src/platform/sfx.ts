/**
 * 音效反馈：Web 端用 WebAudio 合成极简提示音，不依赖任何音频资源文件；
 * 抖音端当前没有可靠的合成音频能力，静默降级（不影响任何游戏流程）。
 * 所有调用都吞掉异常，音效永远不能影响主流程或造成卡顿。
 */
export interface Sfx {
  setEnabled(enabled: boolean): void;
  move(): void;
  clearBoard(): void;
  win(): void;
  error(): void;
  tap(): void;
}

export class NullSfx implements Sfx {
  setEnabled(_enabled: boolean): void {}
  move(): void {}
  clearBoard(): void {}
  win(): void {}
  error(): void {}
  tap(): void {}
}

export class WebAudioSfx implements Sfx {
  private enabled = true;
  private ctx: AudioContext | null = null;

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  private ensureContext(): AudioContext | null {
    if (!this.enabled) return null;
    try {
      if (!this.ctx) {
        const Ctor = (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext
          ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return null;
        this.ctx = new Ctor();
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return this.ctx;
    } catch {
      return null;
    }
  }

  private beep(frequency: number, durationMs: number, type: OscillatorType, gainValue: number, delayMs = 0): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const start = ctx.currentTime + delayMs / 1000;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(frequency, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(gainValue, start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + durationMs / 1000);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + durationMs / 1000 + 0.02);
    } catch {
      // 忽略音频错误
    }
  }

  move(): void {
    this.beep(520, 34, 'triangle', 0.045);
  }

  clearBoard(): void {
    this.beep(660, 70, 'triangle', 0.06);
    this.beep(880, 90, 'triangle', 0.06, 70);
  }

  win(): void {
    this.beep(660, 110, 'triangle', 0.07);
    this.beep(880, 110, 'triangle', 0.07, 110);
    this.beep(1320, 180, 'triangle', 0.075, 220);
  }

  error(): void {
    this.beep(150, 70, 'square', 0.03);
  }

  tap(): void {
    this.beep(420, 26, 'triangle', 0.03);
  }
}

export function createSfx(platformName: 'web' | 'douyin'): Sfx {
  if (platformName === 'web' && typeof window !== 'undefined') return new WebAudioSfx();
  return new NullSfx();
}
