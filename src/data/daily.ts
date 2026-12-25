import { DAILY_DEPTH, DAILY_SIZE } from '../config/constants';
import { isSolved, validateBoardShape } from '../core/board';
import { hashSeed } from '../core/random';
import { generateBoard } from '../core/shuffle';
import type { Board } from '../core/types';
import type { SessionConfig } from '../game/session';

/** 本地日期键 YYYY-MM-DD（按设备本地时区）。 */
export function dateKeyOf(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** 每日挑战唯一编号，如 DS-20261225。 */
export function dailyIdOf(dateKey: string): string {
  return `DS-${dateKey.replace(/-/g, '')}`;
}

export interface DailyConfig extends SessionConfig {
  mode: 'daily';
  dailyId: string;
  dateKey: string;
}

/**
 * 每日挑战配置：同一天所有玩家得到完全相同的棋盘。
 * 种子只由日期键决定；棋盘尺寸 4×4、打乱深度 80 固定不变。
 * 第一阶段使用本地确定性算法生成；后续接入服务端后可改为服务端下发种子/校验。
 */
export function dailyConfigFor(dateKey: string): DailyConfig {
  return {
    mode: 'daily',
    size: DAILY_SIZE,
    depth: DAILY_DEPTH,
    seed: hashSeed(`digital-storm:daily:${dateKey}`),
    dailyId: dailyIdOf(dateKey),
    dateKey,
  };
}

/** 由日期键直接推导当日棋盘（与 GameSession 的生成逻辑完全一致）。 */
export function createDailyBoard(dateKey: string): { config: SessionConfig; board: Board } {
  const config = dailyConfigFor(dateKey);
  const generated = generateBoard(config.size, { seed: config.seed, depth: config.depth });
  return { config, board: generated.board };
}

/**
 * 校验一份每日挑战棋盘是否就是当日官方棋盘：
 * 不允许通过本地修改棋盘来绕过统一题目。
 */
export function verifyDailyBoard(dateKey: string, board: Board): boolean {
  const { config } = createDailyBoard(dateKey);
  if (!validateBoardShape(board, config.size)) return false;
  const expected = generateBoard(config.size, { seed: config.seed, depth: config.depth }).board;
  for (let i = 0; i < expected.length; i++) {
    if (board[i] !== expected[i]) return false;
  }
  return true;
}

/** 校验「当日挑战 + 结果」的一致性（本地阶段的反作弊底线检查）。 */
export function verifyDailyResult(dateKey: string, startBoard: Board, finalBoard: Board, won: boolean): boolean {
  if (!verifyDailyBoard(dateKey, startBoard)) return false;
  if (!validateBoardShape(finalBoard, DAILY_SIZE)) return false;
  if (won && !isSolved(finalBoard, DAILY_SIZE)) return false;
  return true;
}

/** 距离下一期每日挑战（本地次日 00:00）还有多少毫秒。 */
export function msUntilNextDaily(nowMs: number): number {
  const now = new Date(nowMs);
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
  return Math.max(0, next.getTime() - now.getTime());
}

/** 可复现的每日挑战种子（供测试与调试使用）。 */
export function dailySeedFor(dateKey: string): number {
  return hashSeed(`digital-storm:daily:${dateKey}`);
}

/** 给定日期键对应的初始棋盘（测试辅助，确保不会意外返回完成状态）。 */
export function dailyBoardOrThrow(dateKey: string): Board {
  const board = createDailyBoard(dateKey).board;
  if (isSolved(board, DAILY_SIZE)) throw new Error('Daily board must not be solved');
  return board;
}
