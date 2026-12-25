import { blankIndex, createSolvedBoard, neighborsOf } from '../src/core/board';
import type { Board, BoardSize } from '../src/core/types';

export class FakeClock {
  t: number;
  constructor(start = 1000) {
    this.t = start;
  }
  now = (): number => this.t;
  advance(ms: number): number {
    this.t += ms;
    return this.t;
  }
}

/** 用 BFS 求从当前棋盘到完成态的最短合法移动序列（元素为要点击/移动的格索引）。用于测试的短打乱棋盘。 */
export function solveBoard(board: Board, size: BoardSize): number[] {
  const goal = createSolvedBoard(size).join(',');
  const startKey = board.join(',');
  if (startKey === goal) return [];

  const visited = new Map<string, { prev: string; move: number } | null>();
  visited.set(startKey, null);
  const queue: Board[] = [board.slice()];
  let head = 0;
  const maxStates = 600_000;

  while (head < queue.length && visited.size < maxStates) {
    const current = queue[head++];
    const key = current.join(',');
    const blank = blankIndex(current);
    for (const tileIndex of neighborsOf(blank, size)) {
      const next = current.slice();
      next[blank] = next[tileIndex];
      next[tileIndex] = 0;
      const nextKey = next.join(',');
      if (visited.has(nextKey)) continue;
      visited.set(nextKey, { prev: key, move: tileIndex });
      if (nextKey === goal) {
        const path: number[] = [];
        let cursor = nextKey;
        while (true) {
          const info = visited.get(cursor);
          if (!info) break;
          path.unshift(info.move);
          cursor = info.prev;
        }
        return path;
      }
      queue.push(next);
    }
  }
  throw new Error('solveBoard: no solution found within state limit');
}

/** 取棋盘上所有当前可合法移动的方块格索引。 */
export function legalMoves(board: Board, size: BoardSize): number[] {
  const blank = blankIndex(board);
  return neighborsOf(blank, size).filter((index) => board[index] !== 0);
}

/** 构造一个「只差一步即可完成」的棋盘：空白在倒数第二格、最大数字在最后一格。 */
export function oneMoveFromSolved(size: BoardSize): { board: Board; lastMoveTileIndex: number } {
  const solved = createSolvedBoard(size);
  const total = solved.length;
  const board = solved.slice();
  // 把最大数字移到倒数第二格、空白移到最后一格 → 再把最后一格的数字滑入空白即完成
  board[total - 2] = 0;
  board[total - 1] = total - 1;
  return { board, lastMoveTileIndex: total - 1 };
}
