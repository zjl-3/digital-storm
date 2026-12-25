import { DESIGN_WIDTH, RUSH_DEPTH, RUSH_SIZE, APP_VERSION } from '../config/constants';
import { difficultyOf } from '../config/difficulty';
import { COLORS, FONTS } from '../config/theme';
import { dailyConfigFor, dateKeyOf } from '../data/daily';
import {
  applyResult,
  createDefaultProfile,
  loadProfile,
  saveProfile,
  startAttempt,
  updateSettings,
  type Profile,
  type Settings,
} from '../data/profile';
import { freshSeed } from '../core/random';
import { formatTime } from '../core/timer';
import type { BoardSize, GameMode } from '../core/types';
import { GameSession, type SessionConfig, type SessionResult } from '../game/session';
import type { Platform, SharePayload } from '../platform/types';
import { createSfx, type Sfx } from '../platform/sfx';
import { drawText, fillRoundRect } from './draw';
import { DailyScreen } from './screens/daily';
import { GameScreen } from './screens/game';
import { HomeScreen } from './screens/home';
import { LeaderboardScreen } from './screens/leaderboard';
import { ResultScreen } from './screens/result';
import { RushScreen } from './screens/rush';
import { SettingsScreen } from './screens/settings';
import { ShareScreen } from './screens/share';
import { StatsScreen } from './screens/stats';

export const SAVED_SESSION_KEY = 'digital-storm:session';
export const LAST_SIZE_KEY = 'digital-storm:last-size';

export type ScreenName = 'home' | 'game' | 'result' | 'daily' | 'rush' | 'leaderboard' | 'stats' | 'settings' | 'share';

export interface Screen {
  readonly name: ScreenName;
  enter?(): void;
  exit?(): void;
  update?(dtMs: number): void;
  render(ctx: CanvasRenderingContext2D, width: number, height: number): void;
  onPointerDown?(x: number, y: number): void;
  onPointerMove?(x: number, y: number): void;
  onPointerUp?(x: number, y: number): void;
  onHide?(): void;
  onShow?(): void;
}

/** 结算页展示所需的完整数据（成绩本身 + 是否破纪录 + 校验标记）。 */
export interface ResultView {
  result: SessionResult;
  modeLabel: string;
  newBestTime: boolean;
  newBestMoves: boolean;
  newDailyBest: boolean;
  /** 每日挑战结果是否通过本地一致性校验 */
  verifiedDaily: boolean;
}

export function describeSession(session: GameSession): string {
  const { mode, size, rushDurationMs, dailyId } = session.config;
  if (mode === 'classic') return `经典模式 · ${size}×${size}`;
  if (mode === 'rush') return `极速挑战 · ${Math.round((rushDurationMs ?? 0) / 1000)} 秒`;
  return `每日挑战 · ${dailyId ?? ''}`;
}

/** 应用控制器：持有档案、当前会话与页面路由，把平台事件分发给当前页面。 */
export class App {
  readonly platform: Platform;
  readonly sfx: Sfx;
  readonly screens: Record<ScreenName, Screen>;

  profile: Profile;
  session: GameSession | null = null;
  lastResult: ResultView | null = null;
  current: Screen;
  /** 首页选中的经典难度（同时持久化到本地） */
  selectedSize: BoardSize = 4;
  restartedFromSession = false;

  private toastMessage: string | null = null;
  private toastUntil = 0;
  private lastFrame = 0;
  private frameCount = 0;
  private loopErrorLogged = false;
  /** 供页面读取当前帧的屏幕高度（设计坐标） */
  designHeight = 844;

  constructor(platform: Platform) {
    this.platform = platform;
    this.sfx = createSfx(platform.name);
    this.profile = loadProfile(platform.storage);
    this.sfx.setEnabled(this.profile.settings.sound);
    this.selectedSize = this.loadSelectedSize();

    this.screens = {
      home: new HomeScreen(this),
      game: new GameScreen(this),
      result: new ResultScreen(this),
      daily: new DailyScreen(this),
      rush: new RushScreen(this),
      leaderboard: new LeaderboardScreen(this),
      stats: new StatsScreen(this),
      settings: new SettingsScreen(this),
      share: new ShareScreen(this),
    };
    // 先占位，下面 restore / setScreen 会真正赋值
    this.current = this.screens.home;

    platform.onPointer({
      down: (x, y) => this.dispatch('onPointerDown', x, y),
      move: (x, y) => this.dispatch('onPointerMove', x, y),
      up: (x, y) => this.dispatch('onPointerUp', x, y),
    });
    platform.onHide(() => this.handleHide());
    platform.onShow(() => this.handleShow());
    platform.setShareHandler(() => this.buildSharePayload());

    this.restoreSavedSession();
    this.startLoop();
  }

  // ------------------------------------------------------------------ 路由

  setScreen(name: ScreenName): void {
    const next = this.screens[name];
    if (this.current && this.current !== next) this.current.exit?.();
    this.current = next;
    this.current.enter?.();
  }

  private dispatch(method: 'onPointerDown' | 'onPointerMove' | 'onPointerUp', cssX: number, cssY: number): void {
    try {
      const m = this.platform.metrics();
      const scale = m.width / DESIGN_WIDTH;
      const x = cssX / scale;
      const y = cssY / scale;
      if (x < -20 || y < -20 || x > DESIGN_WIDTH + 20 || y > this.designHeight + 20) {
        if (method === 'onPointerUp') this.current[method]?.(x, y);
        return;
      }
      this.current[method]?.(x, y);
    } catch (error) {
      this.reportError('pointer', error);
    }
  }

  // ------------------------------------------------------------------ 会话管理

  startClassic(size: BoardSize): void {
    const spec = difficultyOf(size);
    this.selectedSize = size;
    this.persistSelectedSize();
    const session = new GameSession({ mode: 'classic', size, seed: freshSeed(), depth: spec.depth });
    this.beginSession(session);
  }

  startRush(durationMs: number): void {
    const session = new GameSession({
      mode: 'rush',
      size: RUSH_SIZE,
      seed: freshSeed(),
      depth: RUSH_DEPTH,
      rushDurationMs: durationMs,
    });
    this.beginSession(session);
  }

  startDaily(dateKey: string = dateKeyOf(new Date())): void {
    const config = dailyConfigFor(dateKey);
    // 以当日确定性算法重新推导棋盘，确保题目不被本地数据篡改
    const session = new GameSession(config);
    this.beginSession(session);
  }

  private beginSession(session: GameSession): void {
    this.session = session;
    this.profile = startAttempt(this.profile, session.config.mode, session.size);
    this.persistProfile();
    this.saveActiveSession();
    this.setScreen('game');
  }

  /** 重新开始：沿用当前会话的模式/尺寸/限时，但换一道新题（每日挑战保持当日同一题）。 */
  restartSession(): void {
    const session = this.session;
    if (!session) return;
    const base = session.config;
    let config: SessionConfig;
    if (base.mode === 'daily') {
      const dateKey = base.dateKey ?? dateKeyOf(new Date());
      config = dailyConfigFor(dateKey);
    } else {
      config = { ...base, seed: freshSeed() };
    }
    this.beginSession(new GameSession(config));
  }

  /** 放弃当前对局并回到首页（不写入成绩）。 */
  abandonSession(): void {
    this.clearSavedSession();
    this.session = null;
    this.setScreen('home');
  }

  /** 会话结束（胜利 / 极速结束）时写入成绩并跳转结算页。 */
  completeSession(session: GameSession, verifiedDaily = true): void {
    if (this.session !== session) return;
    const result = session.buildResult();
    const outcome = applyResult(this.profile, result);
    this.profile = outcome.profile;
    this.persistProfile();
    this.clearSavedSession();
    this.lastResult = {
      result,
      modeLabel: describeSession(session),
      newBestTime: outcome.newBestTime,
      newBestMoves: outcome.newBestMoves,
      newDailyBest: outcome.newDailyBest,
      verifiedDaily,
    };
    this.setScreen('result');
  }

  /** 把当前进行中的对局写入本地快照，供下次启动恢复。 */
  saveActiveSession(): void {
    const session = this.session;
    if (!session || session.isFinished) {
      this.clearSavedSession();
      return;
    }
    try {
      this.platform.storage.setItem(SAVED_SESSION_KEY, JSON.stringify(session.serialize()));
    } catch {
      // 存储失败不影响游戏
    }
  }

  clearSavedSession(): void {
    try {
      this.platform.storage.removeItem(SAVED_SESSION_KEY);
    } catch {
      // 忽略
    }
  }

  private restoreSavedSession(): void {
    let restored: GameSession | null = null;
    try {
      const raw = this.platform.storage.getItem(SAVED_SESSION_KEY);
      if (raw) {
        const snapshot: unknown = JSON.parse(raw);
        restored = GameSession.restore(snapshot);
        if (!restored) this.clearSavedSession();
      }
    } catch {
      this.clearSavedSession();
    }
    if (restored) {
      this.session = restored;
      this.setScreen('game');
    } else {
      this.setScreen('home');
    }
  }

  // ------------------------------------------------------------------ 档案 / 设置

  persistProfile(): void {
    saveProfile(this.platform.storage, this.profile);
  }

  applySettings(patch: Partial<Settings>): void {
    this.profile = updateSettings(this.profile, patch);
    this.sfx.setEnabled(this.profile.settings.sound);
    this.persistProfile();
  }

  clearLocalData(): void {
    this.profile = createDefaultProfile();
    this.sfx.setEnabled(this.profile.settings.sound);
    this.selectedSize = 4;
    this.clearSavedSession();
    this.persistProfile();
    this.toast('本地成绩已清除');
  }

  private loadSelectedSize(): BoardSize {
    try {
      const raw = this.platform.storage.getItem(LAST_SIZE_KEY);
      const num = Number(raw);
      if (num === 3 || num === 4 || num === 5) return num;
    } catch {
      // 忽略
    }
    return 4;
  }

  private persistSelectedSize(): void {
    try {
      this.platform.storage.setItem(LAST_SIZE_KEY, String(this.selectedSize));
    } catch {
      // 忽略
    }
  }

  // ------------------------------------------------------------------ 提示 / 分享

  toast(message: string): void {
    this.toastMessage = message;
    this.toastUntil = this.now() + 2000;
  }

  shareText(): string {
    const rv = this.lastResult;
    if (!rv) return `数字风暴 DIGITAL STORM · 数字华容道竞技，来挑战你的最佳纪录！`;
    const r = rv.result;
    if (r.mode === 'rush') {
      return `【数字风暴】极速挑战 ${rv.modeLabel.replace('极速挑战 · ', '')}：完成 ${r.completedBoards} 盘，共 ${r.moves} 步，用时 ${formatTime(r.timeMs)}。来挑战我！`;
    }
    return `【数字风暴】${rv.modeLabel}：完成时间 ${formatTime(r.timeMs)}，移动 ${r.moves} 步。来挑战我的纪录！`;
  }

  buildSharePayload(): SharePayload {
    const rv = this.lastResult;
    if (!rv) {
      return { title: '数字风暴 DIGITAL STORM · 数字华容道竞技', desc: '极简黑白竞技风数字华容道，来挑战你的最佳纪录！' };
    }
    const r = rv.result;
    if (r.mode === 'rush') {
      return {
        title: `数字风暴 · ${rv.modeLabel} 完成 ${r.completedBoards} 盘`,
        desc: `我在数字风暴完成 ${r.completedBoards} 盘、共 ${r.moves} 步，来挑战我！`,
        query: `mode=rush&boards=${r.completedBoards}`,
      };
    }
    return {
      title: `数字风暴 · ${rv.modeLabel} ${formatTime(r.timeMs)}`,
      desc: `我用 ${formatTime(r.timeMs)}、${r.moves} 步完成了「${rv.modeLabel}」，来挑战我的纪录！`,
      query: r.dailyId ? `mode=daily&dailyId=${r.dailyId}` : `mode=classic&size=${r.size}`,
    };
  }

  // ------------------------------------------------------------------ 平台生命周期

  private handleHide(): void {
    try {
      if (this.current.name === 'game') {
        this.session?.handleHide();
      }
      this.saveActiveSession();
      this.current.onHide?.();
    } catch (error) {
      this.reportError('hide', error);
    }
  }

  private handleShow(): void {
    try {
      this.current.onShow?.();
    } catch (error) {
      this.reportError('show', error);
    }
  }

  // ------------------------------------------------------------------ 主循环

  now(): number {
    return this.platform.now();
  }

  /** 当前屏幕的安全区（逻辑设计坐标换算后的顶部/底部留白） */
  insets(): { top: number; bottom: number } {
    const m = this.platform.metrics();
    const scale = m.width / DESIGN_WIDTH;
    return { top: m.safeTop / scale, bottom: m.safeBottom / scale };
  }

  selectSize(size: BoardSize): void {
    this.selectedSize = size;
    this.persistSelectedSize();
  }

  /** 遵循设置中的震动开关执行短震动 */
  vibrate(): void {
    if (this.profile.settings.vibration) this.platform.vibrateShort();
  }

  private startLoop(): void {
    this.lastFrame = this.platform.now();
    const frame = (): void => {
      try {
        this.frame();
      } catch (error) {
        this.reportError('frame', error);
      }
      this.platform.requestFrame(frame);
    };
    this.platform.requestFrame(frame);
  }

  private frame(): void {
    const now = this.platform.now();
    const dt = Math.min(100, Math.max(0, now - this.lastFrame));
    this.lastFrame = now;
    this.frameCount++;

    const metrics = this.platform.metrics();
    const scale = metrics.width / DESIGN_WIDTH;
    const designHeight = metrics.height / scale;
    this.designHeight = designHeight;

    this.current.update?.(dt);

    const ctx = this.platform.ctx;
    ctx.setTransform(metrics.pixelRatio * scale, 0, 0, metrics.pixelRatio * scale, 0, 0);
    ctx.fillStyle = COLORS.black;
    ctx.fillRect(0, 0, DESIGN_WIDTH, designHeight);

    this.current.render(ctx, DESIGN_WIDTH, designHeight);
    this.renderToast(ctx, designHeight);
  }

  private renderToast(ctx: CanvasRenderingContext2D, height: number): void {
    if (!this.toastMessage || this.now() > this.toastUntil) return;
    ctx.font = `500 13px ${FONTS.sans}`;
    const textWidth = ctx.measureText(this.toastMessage).width;
    const w = Math.min(DESIGN_WIDTH - 48, textWidth + 36);
    const x = (DESIGN_WIDTH - w) / 2;
    const y = height - 92;
    fillRoundRect(ctx, x, y, w, 40, 20, 'rgba(232, 232, 232, 0.96)');
    drawText(ctx, this.toastMessage, DESIGN_WIDTH / 2, y + 25, {
      size: 13,
      color: COLORS.black,
      weight: 600,
      align: 'center',
    });
  }

  /** 便于调试/测试读取的运行时信息 */
  get debugInfo(): { version: string; frames: number } {
    return { version: APP_VERSION, frames: this.frameCount };
  }

  private reportError(where: string, error: unknown): void {
    if (this.loopErrorLogged && where === 'frame') return;
    this.loopErrorLogged = true;
    if (typeof console !== 'undefined' && typeof console.error === 'function') {
      console.error(`[digital-storm] ${where} error:`, error);
    }
  }
}

/** 供页面使用：把模式转为简短中文标签（不含尺寸） */
export function modeTitle(mode: GameMode): string {
  if (mode === 'classic') return '经典模式';
  if (mode === 'rush') return '极速挑战';
  return '每日挑战';
}
