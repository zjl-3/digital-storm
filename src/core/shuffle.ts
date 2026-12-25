import { isSolved, isSolvable, neighborsOf, createSolvedBoard, blankIndex } from './board';
import { createRng, hashSeed } from './random';
import type { Board, BoardSize } from './types';

export interface ShuffleOptions {
  /** 可复现的随机种子（任意 uint32 整数） */
  seed: number;
  /** 目标打乱步数（打乱深度），必须为正整数 */
  depth: number;
}

export interface GeneratedBoard {
  board: Board;
  size: BoardSize;
  seed: number;
  depth: number;
  /** 实际执行的合法滑动步数（可能因避免解出而略多于 depth） */
  actualMoves: number;
}

/**
 * 生成一个保证可解、且不处于完成状态的棋盘。
 *
 * 做法：从完成状态出发，只通过「与空白格相邻的合法滑动」打乱。
 * - 不会生成无解棋盘（合法移动不改变可解性）；
 * - 避免立即原路返回（下一手不把刚移动的方块移回去）；
 * - 结束时若恰好回到完成状态，会继续滑动直到不是完成状态；
 * - 相同 (size, seed, depth) 必定得到完全相同的棋盘。
 */
export function generateBoard(size: BoardSize, options: ShuffleOptions): GeneratedBoard {
  const depth = Math.max(1, Math.floor(options.depth));
  const seed = options.seed >>> 0;
  const rng = createRng(hashSeed(`digital-storm:shuffle:${size}:${seed}`));
  const board: Board = createSolvedBoard(size);

  let blank = blankIndex(board);
  let previousBlank = -1;
  let moves = 0;

  const step = (): void => {
    // 候选：空白格的邻居，排除「刚移走方块的那一格」以避免原路返回
    const candidates = neighborsOf(blank, size).filter((index) => index !== previousBlank);
    const pool = candidates.length > 0 ? candidates : neighborsOf(blank, size);
    const pick = pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))];
    const tile = board[pick];
    board[blank] = tile;
    board[pick] = 0;
    previousBlank = blank;
    blank = pick;
    moves++;
  };

  const maxSteps = depth * 12 + 200;
  while (moves < depth && moves < maxSteps) step();

  // 不允许生成已完成的棋盘：继续合法滑动直到打乱
  let guard = 0;
  while (isSolved(board, size) && guard < 200) {
    step();
    guard++;
  }

  // 防御性校验：理论上不可能失败，失败说明算法被破坏，直接抛出而不是悄悄产出坏棋盘
  if (!isSolvable(board, size) || isSolved(board, size)) {
    throw new Error(`generateBoard produced an invalid board (size=${size}, seed=${seed})`);
  }

  return { board, size, seed, depth, actualMoves: moves };
}
