import { applyMove, countPlacedTiles, isSolvable, validateBoardShape, isSolved } from '../core/board';
import { deriveSeed } from '../core/random';
import { generateBoard } from '../core/shuffle';
import { Stopwatch } from '../core/timer';
import type { Board, BoardSize, GameMode, MoveInfo } from '../core/types';

export type SessionStatus = 'ready' | 'playing' | 'paused' | 'won' | 'ended';
export type EndReason = 'solved' | 'time_up' | 'manual_stop';

export interface SessionConfig {
  mode: GameMode;
  size: BoardSize;
  seed: number;
  depth: number;
  /** 每日挑战编号，仅 daily 模式 */
  dailyId?: string;
  /** 每日挑战日期键 YYYY-MM-DD，仅 daily 模式 */
  dateKey?: string;
  /** 极速模式限时（毫秒），仅 rush 模式 */
  rushDurationMs?: number;
}

export interface MoveOutcome {
  accepted: boolean;
  reason?: 'illegal' | 'finished' | 'paused';
  info?: MoveInfo;
  /** 本次移动是否完成了一盘（经典/每日即通关，极速即清空一盘） */
  solvedBoard?: boolean;
  status: SessionStatus;
}

export type SessionEvent =
  | { type: 'move'; info: MoveInfo; solvedBoard: boolean }
  | { type: 'boardCleared'; clearedIndex: number; completedBoards: number; nextBoardIndex: number }
  | { type: 'won'; timeMs: number }
  | { type: 'ended'; reason: EndReason; timeMs: number }
  | { type: 'paused' }
  | { type: 'resumed' };

export interface SessionSnapshot {
  version: 1;
  config: SessionConfig;
  board: Board;
  boardIndex: number;
  status: SessionStatus;
  moves: number;
  boardMoves: number;
  completedBoards: number;
  elapsedMs: number;
  finalTimeMs: number | null;
  endReason: EndReason | null;
  savedAt: number;
}

export interface SessionResult {
  mode: GameMode;
  size: BoardSize;
  timeMs: number;
  moves: number;
  completedBoards: number;
  /** 经典/每日是否通关；极速模式恒为 false（用 completedBoards 与 endReason 表达） */
  won: boolean;
  endReason: EndReason;
  dailyId?: string;
  dateKey?: string;
  playedAt: number;
}

const BOARD_SIZES: BoardSize[] = [3, 4, 5];
const MODES: GameMode[] = ['classic', 'rush', 'daily'];
const STATUSES: SessionStatus[] = ['ready', 'playing', 'paused', 'won', 'ended'];
const END_REASONS: EndReason[] = ['solved', 'time_up', 'manual_stop'];

export function validateSessionConfig(config: SessionConfig): void {
  if (!config || !MODES.includes(config.mode)) throw new Error('Invalid session mode');
  if (!BOARD_SIZES.includes(config.size)) throw new Error('Invalid session size');
  if (!Number.isInteger(config.seed)) throw new Error('Invalid session seed');
  if (!Number.isInteger(config.depth) || config.depth < 1) throw new Error('Invalid shuffle depth');
  if (config.mode === 'rush') {
    if (!config.rushDurationMs || !Number.isFinite(config.rushDurationMs) || config.rushDurationMs <= 0) {
      throw new Error('Rush mode requires a positive rushDurationMs');
    }
  }
  if (config.mode === 'daily') {
    if (!config.dailyId || !config.dateKey) throw new Error('Daily mode requires dailyId and dateKey');
  }
}

/**
 * 单局游戏会话（与渲染、平台完全解耦）。
 *
 * - 模型是唯一事实来源：每次合法移动立即更新棋盘，不做「等动画结束再落子」，
 *   因此连续快速输入不会丢失，也不会出现动画期间状态错乱。
 * - 经典/每日：从第一次合法移动开始计时，完成后冻结时间并进入 won。
 * - 极速：倒计时持续运行，每完成一盘立即生成下一盘（同一种子序列保证可复现），
 *   时间到或手动结束时冻结成绩进入 ended。
 */
export class GameSession {
  readonly config: SessionConfig;
  readonly size: BoardSize;

  board: Board;
  boardIndex = 0;
  status: SessionStatus = 'ready';
  /** 总移动步数（极速模式跨棋盘累计） */
  moves = 0;
  /** 当前棋盘已走步数 */
  boardMoves = 0;
  completedBoards = 0;
  endReason: EndReason | null = null;
  lastMove: MoveInfo | null = null;

  private readonly timer: Stopwatch;
  private readonly clock: () => number;
  private finalTime: number | null = null;
  private readonly listeners = new Set<(event: SessionEvent) => void>();

  constructor(config: SessionConfig, options: { clock?: () => number; skipGenerate?: boolean } = {}) {
    validateSessionConfig(config);
    this.config = { ...config };
    this.size = config.size;
    this.clock = options.clock ?? (() => Date.now());
    this.timer = new Stopwatch(this.clock);
    if (options.skipGenerate) {
      this.board = [];
    } else {
      this.board = this.generateBoardFor(0);
    }
  }

  /** 从快照恢复；快照非法时返回 null，由上层决定丢弃或回首页。 */
  static restore(snapshot: unknown, clock: () => number = () => Date.now()): GameSession | null {
    const snap = normalizeSnapshot(snapshot);
    if (!snap) return null;
    const session = new GameSession(snap.config, { clock, skipGenerate: true });
    session.board = snap.board.slice();
    session.boardIndex = snap.boardIndex;
    session.moves = snap.moves;
    session.boardMoves = snap.boardMoves;
    session.completedBoards = snap.completedBoards;
    session.endReason = snap.endReason;
    session.timer.restore(snap.elapsedMs);
    session.finalTime = snap.finalTimeMs;
    if (snap.status === 'won' || snap.status === 'ended') {
      session.status = snap.status;
    } else if (snap.status === 'ready') {
      session.status = 'ready';
    } else {
      // 恢复后先停在暂停态，由玩家主动点继续，避免读档过程中偷跑计时
      session.status = 'paused';
    }
    return session;
  }

  get elapsedMs(): number {
    return this.isFinished ? (this.finalTime ?? this.timer.elapsedMs) : this.timer.elapsedMs;
  }

  get finalTimeMs(): number | null {
    return this.finalTime;
  }

  get isFinished(): boolean {
    return this.status === 'won' || this.status === 'ended';
  }

  get isTiming(): boolean {
    return this.timer.running;
  }

  /** 极速模式剩余毫秒；其他模式返回 null */
  get remainingMs(): number | null {
    if (this.config.mode !== 'rush' || !this.config.rushDurationMs) return null;
    return Math.max(0, this.config.rushDurationMs - this.elapsedMs);
  }

  get placedCount(): number {
    return countPlacedTiles(this.board, this.size);
  }

  get totalTiles(): number {
    return this.size * this.size - 1;
  }

  onEvent(listener: (event: SessionEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(event: SessionEvent): void {
    for (const listener of this.listeners) listener(event);
  }

  private seedFor(index: number): number {
    return index === 0 ? this.config.seed : deriveSeed(this.config.seed, index);
  }

  private generateBoardFor(index: number): Board {
    return generateBoard(this.size, { seed: this.seedFor(index), depth: this.config.depth }).board;
  }

  private isTimeUp(): boolean {
    return this.config.mode === 'rush' && this.config.rushDurationMs !== undefined && this.elapsedMs >= this.config.rushDurationMs;
  }

  /**
   * 尝试移动某一格上的方块。
   * 非法移动不计步数、不触发计时、不改变任何状态。
   */
  tryMove(tileIndex: number): MoveOutcome {
    if (this.isFinished) return { accepted: false, reason: 'finished', status: this.status };
    if (this.status === 'paused') return { accepted: false, reason: 'paused', status: this.status };
    if (this.config.mode === 'rush' && this.status === 'playing' && this.isTimeUp()) {
      this.finishRush('time_up');
      return { accepted: false, reason: 'finished', status: this.status };
    }

    const applied = applyMove(this.board, this.size, tileIndex);
    if (!applied) return { accepted: false, reason: 'illegal', status: this.status };

    this.timer.start(); // 第一手合法移动开始计时；已在计时则无副作用
    if (this.status === 'ready') this.status = 'playing';

    this.board = applied.board;
    this.moves++;
    this.boardMoves++;
    const info: MoveInfo = { tile: applied.tile, from: applied.from, to: applied.to, atMs: this.clock() };
    this.lastMove = info;

    const cleared = isSolved(this.board, this.size);
    this.emit({ type: 'move', info, solvedBoard: cleared });

    if (cleared) {
      if (this.config.mode === 'rush') {
        const clearedIndex = this.boardIndex;
        this.completedBoards++;
        this.emit({
          type: 'boardCleared',
          clearedIndex,
          completedBoards: this.completedBoards,
          nextBoardIndex: this.boardIndex + 1,
        });
        this.boardIndex++;
        this.boardMoves = 0;
        this.board = this.generateBoardFor(this.boardIndex);
      } else {
        const timeMs = this.timer.stop();
        this.finalTime = timeMs;
        this.status = 'won';
        this.endReason = 'solved';
        this.emit({ type: 'won', timeMs });
        return { accepted: true, info, solvedBoard: true, status: this.status };
      }
    }

    if (this.config.mode === 'rush' && this.isTimeUp()) {
      this.finishRush('time_up');
    }

    return { accepted: true, info, solvedBoard: cleared, status: this.status };
  }

  /** 每帧调用：只对极速模式做超时判定，其余模式无副作用。 */
  tick(): SessionStatus {
    if (this.config.mode === 'rush' && this.status === 'playing' && this.isTimeUp()) {
      this.finishRush('time_up');
    }
    return this.status;
  }

  /** 暂停：只有进行中的对局可以暂停。 */
  pause(): boolean {
    if (this.status !== 'playing') return false;
    this.timer.pause();
    this.status = 'paused';
    this.emit({ type: 'paused' });
    return true;
  }

  /** 从暂停恢复。 */
  resume(): boolean {
    if (this.status !== 'paused') return false;
    if (this.config.mode === 'rush' && this.isTimeUp()) {
      this.finishRush('time_up');
      return false;
    }
    this.timer.start();
    this.status = 'playing';
    this.emit({ type: 'resumed' });
    return true;
  }

  /** 手动结束本局（极速模式的「结束挑战」）。 */
  stop(): void {
    if (this.isFinished) return;
    const timeMs = this.timer.stop();
    this.finalTime = timeMs;
    this.status = 'ended';
    this.endReason = this.endReason ?? 'manual_stop';
    this.emit({ type: 'ended', reason: this.endReason, timeMs });
  }

  /** 切后台：进行中的对局自动暂停并冻结计时。 */
  handleHide(): boolean {
    if (this.status === 'playing') return this.pause();
    return false;
  }

  private finishRush(reason: EndReason): void {
    const timeMs = this.timer.stop();
    this.finalTime = timeMs;
    this.status = 'ended';
    this.endReason = reason;
    this.emit({ type: 'ended', reason, timeMs });
  }

  /** 生成可持久化的快照（用于中断恢复）。 */
  serialize(): SessionSnapshot {
    return {
      version: 1,
      config: { ...this.config },
      board: this.board.slice(),
      boardIndex: this.boardIndex,
      status: this.status,
      moves: this.moves,
      boardMoves: this.boardMoves,
      completedBoards: this.completedBoards,
      elapsedMs: this.elapsedMs,
      finalTimeMs: this.finalTime,
      endReason: this.endReason,
      savedAt: this.clock(),
    };
  }

  /** 汇总本局结果，供结算页与个人成绩使用。 */
  buildResult(playedAt: number = this.clock()): SessionResult {
    return {
      mode: this.config.mode,
      size: this.size,
      timeMs: this.finalTime ?? this.timer.elapsedMs,
      moves: this.moves,
      completedBoards: this.completedBoards,
      won: this.status === 'won',
      endReason: this.endReason ?? 'manual_stop',
      dailyId: this.config.dailyId,
      dateKey: this.config.dateKey,
      playedAt,
    };
  }
}

/** 校验并规整快照；任何不合法字段都会导致返回 null（不抛异常）。 */
export function normalizeSnapshot(raw: unknown): SessionSnapshot | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Record<string, unknown>;
  if (s.version !== 1) return null;
  try {
    const config = s.config as SessionConfig;
    if (!config || typeof config !== 'object') return null;
    validateSessionConfig(config);
    const size = config.size;
    const board = s.board;
    if (!Array.isArray(board)) return null;
    const boardCopy = board.map((value) => value as number);
    if (!validateBoardShape(boardCopy, size) || !isSolvable(boardCopy, size)) return null;

    const status = s.status as SessionStatus;
    if (!STATUSES.includes(status)) return null;
    const endReason = s.endReason === null || s.endReason === undefined ? null : (s.endReason as EndReason);
    if (endReason !== null && !END_REASONS.includes(endReason)) return null;

    const nonNegInt = (value: unknown): number | null => {
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return null;
      return Math.floor(value);
    };
    const boardIndex = nonNegInt(s.boardIndex);
    const moves = nonNegInt(s.moves);
    const boardMoves = nonNegInt(s.boardMoves);
    const completedBoards = nonNegInt(s.completedBoards);
    if (boardIndex === null || moves === null || boardMoves === null || completedBoards === null) return null;
    if (typeof s.elapsedMs !== 'number' || !Number.isFinite(s.elapsedMs) || s.elapsedMs < 0) return null;
    const finalTimeMs = s.finalTimeMs === null || s.finalTimeMs === undefined ? null : s.finalTimeMs;
    if (finalTimeMs !== null && (typeof finalTimeMs !== 'number' || !Number.isFinite(finalTimeMs) || finalTimeMs < 0)) return null;
    return {
      version: 1,
      config,
      board: boardCopy,
      boardIndex,
      status,
      moves,
      boardMoves,
      completedBoards,
      elapsedMs: s.elapsedMs,
      finalTimeMs,
      endReason,
      savedAt: typeof s.savedAt === 'number' && Number.isFinite(s.savedAt) ? s.savedAt : 0,
    };
  } catch {
    return null;
  }
}
