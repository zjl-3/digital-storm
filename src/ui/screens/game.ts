import { SLIDE_ANIM_MS, SWIPE_THRESHOLD, WIN_DELAY_MS } from '../../config/constants';
import { COLORS } from '../../config/theme';
import { colOf, rowOf, tileIndexForSwipe } from '../../core/board';
import { formatTime } from '../../core/timer';
import type { Direction } from '../../core/types';
import { getModeStats } from '../../data/profile';
import type { SessionEvent } from '../../game/session';
import type { MoveInfo } from '../../core/types';
import type { App, Screen } from '../app';
import { describeSession } from '../app';
import { drawPrimaryButton, drawOutlineButton } from '../components';
import { clamp, drawText, easeOutCubic, fillRoundRect, strokeRoundRect } from '../draw';
import { HitList, contains, type Rect } from '../widgets';

interface TileAnim {
  fromRow: number;
  fromCol: number;
  toRow: number;
  toCol: number;
  start: number;
  duration: number;
}

interface PendingFinish {
  at: number;
  done: boolean;
}

type Overlay = 'pause' | 'stopConfirm' | null;

/**
 * 游戏页：棋盘渲染、滑动/点击输入、滑行动画、暂停与结算过渡。
 * 模型（GameSession）即时生效，渲染层用动画插值追赶，因此动画期间输入永不丢失。
 */
export class GameScreen implements Screen {
  readonly name = 'game' as const;

  private readonly hits = new HitList();
  private readonly anims = new Map<number, TileAnim>();
  private unsub: (() => void) | null = null;
  private pendingFinish: PendingFinish | null = null;
  private overlay: Overlay = null;

  private boardRect: Rect = { x: 24, y: 200, w: 342, h: 342 };
  private cellGap = 8;
  private cellSize = 0;

  private invalid: { index: number; until: number } | null = null;
  private clearedFlashUntil = 0;
  private clearedFlashText = '';
  private pointerStart: { x: number; y: number } | null = null;

  constructor(private readonly app: App) {}

  // ------------------------------------------------------------------ 生命周期

  enter(): void {
    this.anims.clear();
    this.invalid = null;
    this.pointerStart = null;
    this.pendingFinish = null;
    this.clearedFlashUntil = 0;
    const session = this.app.session;
    this.overlay = session && session.status === 'paused' ? 'pause' : null;
    this.unsub?.();
    this.unsub = null;
    if (session) {
      this.unsub = session.onEvent((event) => this.handleSessionEvent(event));
    }
  }

  exit(): void {
    this.unsub?.();
    this.unsub = null;
    this.overlay = null;
  }

  onHide(): void {
    const session = this.app.session;
    if (!session) return;
    // 切到后台：进行中的对局自动暂停并冻结计时，回到前台由玩家手动继续
    if (session.handleHide()) this.overlay = 'pause';
    this.app.saveActiveSession();
  }

  onShow(): void {
    const session = this.app.session;
    if (session && session.status === 'paused') this.overlay = 'pause';
  }

  // ------------------------------------------------------------------ 会话事件

  private handleSessionEvent(event: SessionEvent): void {
    const app = this.app;
    const session = app.session;
    if (!session) return;
    const now = app.now();
    switch (event.type) {
      case 'move': {
        const rushCleared = session.config.mode === 'rush' && event.solvedBoard;
        if (!rushCleared) this.startTileAnim(event.info, now);
        app.sfx.move();
        if (!(session.config.mode !== 'rush' && event.solvedBoard)) app.saveActiveSession();
        break;
      }
      case 'boardCleared': {
        this.anims.clear();
        this.clearedFlashUntil = now + 520;
        this.clearedFlashText = '完成 +1';
        app.sfx.clearBoard();
        app.vibrate();
        break;
      }
      case 'won': {
        app.sfx.win();
        app.vibrate();
        app.clearSavedSession();
        if (!this.pendingFinish) this.pendingFinish = { at: now + WIN_DELAY_MS, done: false };
        break;
      }
      case 'ended': {
        if (event.reason === 'time_up') {
          app.sfx.win();
          app.vibrate();
        }
        if (!this.pendingFinish) this.pendingFinish = { at: now + 260, done: false };
        break;
      }
      case 'paused': {
        if (this.overlay !== 'stopConfirm') this.overlay = 'pause';
        break;
      }
      case 'resumed': {
        this.overlay = null;
        break;
      }
      default:
        break;
    }
  }

  private startTileAnim(info: MoveInfo, now: number): void {
    const session = this.app.session;
    if (!session) return;
    const size = session.size;
    const existing = this.anims.get(info.tile);
    let fromRow = rowOf(info.from, size);
    let fromCol = colOf(info.from, size);
    if (existing) {
      const current = this.currentAnimPosition(existing, now);
      if (current) {
        fromRow = current.row;
        fromCol = current.col;
      }
    }
    const duration = this.app.profile.settings.animations ? SLIDE_ANIM_MS : 0;
    this.anims.set(info.tile, {
      fromRow,
      fromCol,
      toRow: rowOf(info.to, size),
      toCol: colOf(info.to, size),
      start: now,
      duration,
    });
  }

  private currentAnimPosition(anim: TileAnim, now: number): { row: number; col: number } | null {
    if (anim.duration <= 0) return null;
    const p = (now - anim.start) / anim.duration;
    if (p >= 1) return null;
    const t = easeOutCubic(clamp(p, 0, 1));
    return {
      row: anim.fromRow + (anim.toRow - anim.fromRow) * t,
      col: anim.fromCol + (anim.toCol - anim.fromCol) * t,
    };
  }

  // ------------------------------------------------------------------ 每帧更新

  update(_dtMs: number): void {
    const app = this.app;
    const session = app.session;
    if (!session) return;
    const now = app.now();

    session.tick();

    // 极速模式兜底：状态已结束但尚未安排跳转（如恢复后的边界情况）
    if (session.isFinished && !this.pendingFinish) {
      this.pendingFinish = { at: now + 260, done: false };
    }

    for (const [tile, anim] of this.anims) {
      if (now >= anim.start + anim.duration) this.anims.delete(tile);
    }
    if (this.invalid && now > this.invalid.until) this.invalid = null;
    if (this.clearedFlashUntil > 0 && now > this.clearedFlashUntil) this.clearedFlashUntil = 0;

    if (this.pendingFinish && !this.pendingFinish.done && now >= this.pendingFinish.at) {
      this.pendingFinish.done = true;
      app.completeSession(session);
    }
  }

  // ------------------------------------------------------------------ 渲染

  render(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const app = this.app;
    const session = app.session;
    if (!session) return;
    const hits = this.hits;
    hits.reset();
    const now = app.now();
    const insets = app.insets();
    const pad = 24;
    const cw = w - pad * 2;
    const size = session.size;
    const mode = session.config.mode;

    // ---------- 头部 ----------
    const headerTop = insets.top + 10;
    const headerH = 34;
    if (!session.isFinished) {
      const pauseRect = hits.add('pause', { x: pad, y: headerTop, w: 68, h: headerH });
      fillRoundRect(ctx, pauseRect.x, pauseRect.y, pauseRect.w, pauseRect.h, 17, COLORS.surface);
      strokeRoundRect(ctx, pauseRect.x, pauseRect.y, pauseRect.w, pauseRect.h, 17, COLORS.line, 1);
      drawText(ctx, '暂停', pauseRect.x + pauseRect.w / 2, pauseRect.y + 22, {
        size: 13,
        color: COLORS.lightGray,
        weight: 600,
        align: 'center',
      });
      const restartRect = hits.add('restart', { x: w - pad - 68, y: headerTop, w: 68, h: headerH });
      fillRoundRect(ctx, restartRect.x, restartRect.y, restartRect.w, restartRect.h, 17, COLORS.surface);
      strokeRoundRect(ctx, restartRect.x, restartRect.y, restartRect.w, restartRect.h, 17, COLORS.line, 1);
      drawText(ctx, '重开', restartRect.x + restartRect.w / 2, restartRect.y + 22, {
        size: 13,
        color: COLORS.lightGray,
        weight: 600,
        align: 'center',
      });
    }
    drawText(ctx, describeSession(session), w / 2, headerTop + 22, {
      size: 14,
      color: COLORS.white,
      weight: 700,
      align: 'center',
    });

    // ---------- 数据面板 ----------
    const hudY = headerTop + headerH + 14;
    const hudH = 78;
    if (mode === 'rush') {
      const leftW = cw - 122;
      const remaining = session.remainingMs ?? 0;
      const remainingColor = session.isFinished ? COLORS.white : remaining <= 10_000 ? COLORS.red : COLORS.green;
      fillRoundRect(ctx, pad, hudY, leftW, hudH, 14, COLORS.surface);
      strokeRoundRect(ctx, pad, hudY, leftW, hudH, 14, COLORS.line, 1);
      drawText(ctx, '剩余时间', pad + 14, hudY + 22, { size: 11, color: COLORS.midGray });
      drawText(ctx, formatTime(remaining), pad + 14, hudY + 60, {
        size: 32,
        weight: 700,
        font: 'mono',
        color: remainingColor,
      });

      const rightX = pad + leftW + 10;
      const miniH = 37;
      fillRoundRect(ctx, rightX, hudY, 112, miniH, 12, COLORS.surface);
      strokeRoundRect(ctx, rightX, hudY, 112, miniH, 12, COLORS.line, 1);
      drawText(ctx, '已完成', rightX + 12, hudY + 23, { size: 11, color: COLORS.midGray });
      drawText(ctx, `${session.completedBoards} 盘`, rightX + 100, hudY + 24, {
        size: 15,
        weight: 700,
        font: 'mono',
        color: COLORS.green,
        align: 'right',
      });

      const mini2Y = hudY + miniH + 4;
      fillRoundRect(ctx, rightX, mini2Y, 112, miniH, 12, COLORS.surface);
      strokeRoundRect(ctx, rightX, mini2Y, 112, miniH, 12, COLORS.line, 1);
      drawText(ctx, '总步数', rightX + 12, mini2Y + 23, { size: 11, color: COLORS.midGray });
      drawText(ctx, String(session.moves), rightX + 100, mini2Y + 24, {
        size: 15,
        weight: 700,
        font: 'mono',
        color: COLORS.white,
        align: 'right',
      });
    } else {
      const cardW = (cw - 10) / 2;
      fillRoundRect(ctx, pad, hudY, cardW, hudH, 14, COLORS.surface);
      strokeRoundRect(ctx, pad, hudY, cardW, hudH, 14, COLORS.line, 1);
      drawText(ctx, '时间', pad + 16, hudY + 22, { size: 11, color: COLORS.midGray });
      const timeColor = session.status === 'won' ? COLORS.green : COLORS.white;
      drawText(ctx, formatTime(session.elapsedMs), pad + 16, hudY + 60, {
        size: 30,
        weight: 700,
        font: 'mono',
        color: timeColor,
      });

      const card2X = pad + cardW + 10;
      fillRoundRect(ctx, card2X, hudY, cardW, hudH, 14, COLORS.surface);
      strokeRoundRect(ctx, card2X, hudY, cardW, hudH, 14, COLORS.line, 1);
      drawText(ctx, '步数', card2X + 16, hudY + 22, { size: 11, color: COLORS.midGray });
      drawText(ctx, String(session.moves), card2X + 16, hudY + 60, {
        size: 30,
        weight: 700,
        font: 'mono',
        color: COLORS.white,
      });
      drawText(ctx, `归位 ${session.placedCount}/${session.totalTiles}`, card2X + cardW - 16, hudY + 58, {
        size: 10.5,
        color: COLORS.dimGray,
        align: 'right',
      });
    }

    // ---------- 棋盘 ----------
    // 在 HUD 与底部信息之间垂直居中，避免高屏手机上棋盘挤在屏幕上方
    const regionTop = hudY + hudH + 12;
    const regionBottom = h - insets.bottom - 36;
    const innerH = Math.max(160, regionBottom - 28 - regionTop);
    const side = Math.max(200, Math.min(cw, innerH));
    const bx = (w - side) / 2;
    const by = regionTop + Math.max(0, (innerH - side) / 2);

    const gap = size === 5 ? 6 : 8;
    const cell = (side - gap * (size + 1)) / size;
    const cellRadius = size === 5 ? 8 : size === 4 ? 10 : 12;
    this.boardRect = { x: bx, y: by, w: side, h: side };
    this.cellGap = gap;
    this.cellSize = cell;

    fillRoundRect(ctx, bx, by, side, side, 20, '#141414');
    strokeRoundRect(ctx, bx, by, side, side, 20, session.status === 'won' ? COLORS.green : COLORS.line, session.status === 'won' ? 2 : 1);

    const cellXY = (row: number, col: number): { x: number; y: number } => ({
      x: bx + gap + col * (cell + gap),
      y: by + gap + row * (cell + gap),
    });

    // 先画空白格
    const blank = session.board.indexOf(0);
    if (blank >= 0) {
      const p = cellXY(rowOf(blank, size), colOf(blank, size));
      fillRoundRect(ctx, p.x, p.y, cell, cell, cellRadius, '#0B0B0B');
    }

    // 再画静止方块，最后画滑动中的方块，保证移动方块浮在上层
    const movingTiles: Array<{ value: number; index: number }> = [];
    for (let i = 0; i < session.board.length; i++) {
      const value = session.board[i];
      if (value === 0) continue;
      const animating = this.anims.has(value);
      if (animating) {
        movingTiles.push({ value, index: i });
        continue;
      }
      const p = cellXY(rowOf(i, size), colOf(i, size));
      this.drawTile(ctx, value, p.x, p.y, cell, cellRadius, value === i + 1, i, now);
    }
    for (const item of movingTiles) {
      const anim = this.anims.get(item.value);
      let row = rowOf(item.index, size);
      let col = colOf(item.index, size);
      if (anim) {
        const pos = this.currentAnimPosition(anim, now);
        if (pos) {
          row = pos.row;
          col = pos.col;
        }
      }
      const x = bx + gap + col * (cell + gap);
      const y = by + gap + row * (cell + gap);
      this.drawTile(ctx, item.value, x, y, cell, cellRadius, item.value === item.index + 1, item.index, now);
    }

    // 非法操作红色反馈（只用于错误提示）
    if (this.invalid && now < this.invalid.until) {
      const idx = this.invalid.index;
      if (idx >= 0 && idx < session.board.length && session.board[idx] !== 0) {
        const p = cellXY(rowOf(idx, size), colOf(idx, size));
        strokeRoundRect(ctx, p.x + 1, p.y + 1, cell - 2, cell - 2, cellRadius, COLORS.red, 2);
      }
    }

    // 极速模式完成一盘时的中央提示
    if (this.clearedFlashUntil > now) {
      const alpha = clamp((this.clearedFlashUntil - now) / 520, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      drawText(ctx, this.clearedFlashText, bx + side / 2, by + side / 2 + 10, {
        size: 28,
        weight: 800,
        font: 'mono',
        color: COLORS.green,
        align: 'center',
      });
      ctx.restore();
    }

    // ---------- 棋盘下方信息 ----------
    const infoY = by + side + 28;
    if (session.status === 'ready') {
      drawText(ctx, '点击或滑动与空白格相邻的方块，把数字按顺序归位', w / 2, infoY, {
        size: 11.5,
        color: COLORS.dimGray,
        align: 'center',
      });
    } else if (mode === 'classic') {
      const stats = getModeStats(app.profile, 'classic', size);
      const text = stats.bestTimeMs !== null
        ? `个人最佳 ${formatTime(stats.bestTimeMs)}${stats.bestMoves !== null ? ` · 最少 ${stats.bestMoves} 步` : ''}`
        : '完成第一局即可记录个人最佳';
      drawText(ctx, text, w / 2, infoY, { size: 11.5, color: COLORS.dimGray, align: 'center' });
    } else if (mode === 'daily') {
      const record = session.config.dailyId ? app.profile.daily[session.config.dailyId] : undefined;
      const text = record
        ? `今日最佳 ${formatTime(record.bestTimeMs)} · 最少 ${record.bestMoves} 步`
        : '今日尚未通关，成为第一个记录保持者';
      drawText(ctx, text, w / 2, infoY, { size: 11.5, color: COLORS.dimGray, align: 'center' });
    } else {
      // 极速：提供提前结束入口
      const stopRect = hits.add('stop', { x: w / 2 - 70, y: infoY - 18, w: 140, h: 36 });
      drawText(ctx, '结束挑战', stopRect.x + stopRect.w / 2, infoY + 4, {
        size: 12.5,
        color: COLORS.midGray,
        align: 'center',
      });
    }

    // ---------- 覆盖层 ----------
    if (this.overlay) this.renderOverlay(ctx, w, h);
  }

  private drawTile(
    ctx: CanvasRenderingContext2D,
    value: number,
    x: number,
    y: number,
    cell: number,
    radius: number,
    placed: boolean,
    index: number,
    now: number,
  ): void {
    fillRoundRect(ctx, x, y, cell, cell, radius, COLORS.tile);
    const fontSize = Math.round(cell * (cell < 62 ? 0.42 : 0.44));
    drawText(ctx, String(value), x + cell / 2, y + cell / 2 + 1, {
      size: fontSize,
      weight: 800,
      font: 'mono',
      color: COLORS.tileInk,
      align: 'center',
      baseline: 'middle',
    });
    if (placed) {
      const barW = cell * 0.32;
      fillRoundRect(ctx, x + (cell - barW) / 2, y + cell - 9, barW, 3, 1.5, COLORS.tilePlaced);
    }
    if (this.invalid && now < this.invalid.until && this.invalid.index === index) {
      strokeRoundRect(ctx, x + 1, y + 1, cell - 2, cell - 2, radius, COLORS.red, 2);
    }
  }

  private renderOverlay(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const hits = this.hits;
    const app = this.app;
    ctx.fillStyle = COLORS.overlay;
    ctx.fillRect(0, 0, w, h);
    const panelW = 300;
    const panelH = 248;
    const px = (w - panelW) / 2;
    const py = (h - panelH) / 2 - 12;
    fillRoundRect(ctx, px, py, panelW, panelH, 20, COLORS.surface);
    strokeRoundRect(ctx, px, py, panelW, panelH, 20, COLORS.line, 1);

    if (this.overlay === 'pause') {
      const session = app.session;
      const isRush = session?.config.mode === 'rush';
      drawText(ctx, '已暂停', px + panelW / 2, py + 42, { size: 22, weight: 800, color: COLORS.white, align: 'center' });
      drawText(ctx, '计时已冻结，继续后接着挑战', px + panelW / 2, py + 66, {
        size: 12,
        color: COLORS.midGray,
        align: 'center',
      });
      const resumeRect = hits.add('resume', { x: px + 24, y: py + 88, w: panelW - 48, h: 48 });
      drawPrimaryButton(ctx, resumeRect, '继续游戏', 17);
      const restartRect = hits.add('restart', { x: px + 24, y: py + 146, w: panelW - 48, h: 42 });
      drawOutlineButton(ctx, restartRect, '重新开始', { fontSize: 14 });
      const exitRect = hits.add('exit', { x: px + 24, y: py + 194, w: panelW - 48, h: 38 });
      drawText(ctx, isRush ? '结束挑战并结算' : '退出本局', px + panelW / 2, exitRect.y + 26, {
        size: 13,
        color: COLORS.midGray,
        align: 'center',
      });
    } else if (this.overlay === 'stopConfirm') {
      drawText(ctx, '提前结束挑战？', px + panelW / 2, py + 46, { size: 19, weight: 800, color: COLORS.white, align: 'center' });
      drawText(ctx, '当前成绩会立即结算，计时停止', px + panelW / 2, py + 72, {
        size: 12,
        color: COLORS.midGray,
        align: 'center',
      });
      const cancelRect = hits.add('cancelStop', { x: px + 24, y: py + 108, w: panelW - 48, h: 48 });
      drawOutlineButton(ctx, cancelRect, '继续挑战', { fontSize: 15 });
      const stopRect = hits.add('stopNow', { x: px + 24, y: py + 166, w: panelW - 48, h: 48 });
      fillRoundRect(ctx, stopRect.x, stopRect.y, stopRect.w, stopRect.h, 14, 'rgba(255, 77, 79, 0.14)');
      strokeRoundRect(ctx, stopRect.x, stopRect.y, stopRect.w, stopRect.h, 14, 'rgba(255, 77, 79, 0.5)', 1);
      drawText(ctx, '结束并结算', stopRect.x + stopRect.w / 2, stopRect.y + stopRect.h / 2 + 1, {
        size: 14,
        weight: 700,
        color: COLORS.red,
        align: 'center',
        baseline: 'middle',
      });
    }
  }

  // ------------------------------------------------------------------ 输入

  onPointerDown(x: number, y: number): void {
    this.pointerStart = { x, y };
  }

  onPointerUp(x: number, y: number): void {
    const session = this.app.session;
    const start = this.pointerStart;
    this.pointerStart = null;
    if (!session) return;
    const id = this.hits.hit(x, y);

    if (this.overlay) {
      if (id) this.handleOverlayAction(id);
      return;
    }
    if (id) {
      this.handleAction(id);
      return;
    }
    if (!start || !contains(this.boardRect, x, y) || !contains(this.boardRect, start.x, start.y)) return;
    if (session.isFinished || session.status === 'paused') return;

    const dx = x - start.x;
    const dy = y - start.y;
    if (Math.hypot(dx, dy) < SWIPE_THRESHOLD) {
      const index = this.indexAt(start.x, start.y);
      if (index >= 0) this.attemptMove(index);
    } else {
      let direction: Direction;
      if (Math.abs(dx) >= Math.abs(dy)) direction = dx > 0 ? 'right' : 'left';
      else direction = dy > 0 ? 'down' : 'up';
      const index = tileIndexForSwipe(session.board, session.size, direction);
      if (index >= 0) this.attemptMove(index);
    }
  }

  private indexAt(x: number, y: number): number {
    const session = this.app.session;
    if (!session) return -1;
    const { x: bx, y: by } = this.boardRect;
    const gap = this.cellGap;
    const cell = this.cellSize;
    if (cell <= 0) return -1;
    const col = Math.floor((x - bx - gap) / (cell + gap));
    const row = Math.floor((y - by - gap) / (cell + gap));
    if (col < 0 || row < 0 || col >= session.size || row >= session.size) return -1;
    // 落在间隙中的点不算命中
    const localX = x - bx - gap - col * (cell + gap);
    const localY = y - by - gap - row * (cell + gap);
    if (localX > cell || localY > cell) return -1;
    return row * session.size + col;
  }

  private attemptMove(index: number): void {
    const session = this.app.session;
    if (!session) return;
    const outcome = session.tryMove(index);
    if (!outcome.accepted && outcome.reason === 'illegal') {
      this.invalid = { index, until: this.app.now() + 200 };
      this.app.sfx.error();
      this.app.vibrate();
    }
  }

  private handleAction(id: string): void {
    const app = this.app;
    const session = app.session;
    if (!session) return;
    app.sfx.tap();
    if (id === 'pause') {
      if (session.status === 'playing') {
        session.pause();
        this.overlay = 'pause';
      } else if (session.status === 'paused') {
        this.overlay = 'pause';
      }
    } else if (id === 'restart') {
      app.restartSession();
    } else if (id === 'stop') {
      if (session.status === 'playing') this.overlay = 'stopConfirm';
    }
  }

  private handleOverlayAction(id: string): void {
    const app = this.app;
    const session = app.session;
    if (!session) return;
    app.sfx.tap();
    if (id === 'resume') {
      if (session.resume()) this.overlay = null;
      else this.overlay = null;
    } else if (id === 'restart') {
      this.overlay = null;
      app.restartSession();
    } else if (id === 'exit') {
      this.overlay = null;
      app.abandonSession();
    } else if (id === 'stopNow') {
      this.overlay = null;
      session.stop();
    } else if (id === 'cancelStop') {
      this.overlay = null;
    }
  }
}
