import type { Board, BoardSize } from './types';

/** 生成已完成状态的棋盘：1..n-1 顺序排列，空白格（0）在最后一格。 */
export function createSolvedBoard(size: BoardSize): Board {
  const total = size * size;
  const board: Board = [];
  for (let i = 1; i < total; i++) board.push(i);
  board.push(0);
  return board;
}

export function validateBoardShape(board: Board, size: BoardSize): boolean {
  if (!Array.isArray(board)) return false;
  const total = size * size;
  if (board.length !== total) return false;
  const seen = new Uint8Array(total);
  for (const value of board) {
    if (!Number.isInteger(value) || value < 0 || value >= total) return false;
    if (seen[value]) return false;
    seen[value] = 1;
  }
  return true;
}

export function blankIndex(board: Board): number {
  return board.indexOf(0);
}

export function rowOf(index: number, size: number): number {
  return Math.floor(index / size);
}

export function colOf(index: number, size: number): number {
  return index % size;
}

export function indexOfCell(row: number, col: number, size: number): number {
  return row * size + col;
}

/** 两个格子是否上下左右相邻（对角线不算）。 */
export function areAdjacent(a: number, b: number, size: number): boolean {
  if (a < 0 || b < 0 || a >= size * size || b >= size * size) return false;
  const dr = Math.abs(rowOf(a, size) - rowOf(b, size));
  const dc = Math.abs(colOf(a, size) - colOf(b, size));
  return dr + dc === 1;
}

/** 返回某格的上下左右相邻格索引。 */
export function neighborsOf(index: number, size: number): number[] {
  const row = rowOf(index, size);
  const col = colOf(index, size);
  const result: number[] = [];
  if (row > 0) result.push(index - size);
  if (row < size - 1) result.push(index + size);
  if (col > 0) result.push(index - 1);
  if (col < size - 1) result.push(index + 1);
  return result;
}

/** 该格上的方块当前是否可以合法移动（必须非空且与空白格相邻）。 */
export function canMove(board: Board, size: BoardSize, tileIndex: number): boolean {
  if (!Number.isInteger(tileIndex) || tileIndex < 0 || tileIndex >= board.length) return false;
  if (board[tileIndex] === 0) return false;
  return areAdjacent(tileIndex, blankIndex(board), size);
}

export interface MoveResult {
  board: Board;
  tile: number;
  from: number;
  to: number;
}

/**
 * 执行一次合法移动，返回新棋盘（不修改入参）。
 * 非法移动返回 null：对角线、跨格、越界或点在空白格上都不会生效。
 */
export function applyMove(board: Board, size: BoardSize, tileIndex: number): MoveResult | null {
  if (!canMove(board, size, tileIndex)) return null;
  const to = blankIndex(board);
  const next = board.slice();
  const tile = next[tileIndex];
  next[to] = tile;
  next[tileIndex] = 0;
  return { board: next, tile, from: tileIndex, to };
}

/** 是否严格满足目标排列（1..n-1 顺序，空白格在最后）。 */
export function isSolved(board: Board, size: BoardSize): boolean {
  const total = size * size;
  if (board.length !== total) return false;
  for (let i = 0; i < total - 1; i++) {
    if (board[i] !== i + 1) return false;
  }
  return board[total - 1] === 0;
}

/** 当前有多少个方块处在自己的目标位置上（用于 UI 的完成度提示，不参与胜负判定）。 */
export function countPlacedTiles(board: Board, size: BoardSize): number {
  const total = size * size;
  let count = 0;
  for (let i = 0; i < total - 1; i++) {
    if (board[i] === i + 1) count++;
  }
  return count;
}

/** 逆序数（忽略空白格）。 */
export function countInversions(board: Board): number {
  const tiles = board.filter((v) => v !== 0);
  let inversions = 0;
  for (let i = 0; i < tiles.length; i++) {
    for (let j = i + 1; j < tiles.length; j++) {
      if (tiles[i] > tiles[j]) inversions++;
    }
  }
  return inversions;
}

/**
 * 通用可解性判定（针对目标态：数字顺序排列、空白在右下角）。
 * 奇数宽度：逆序数为偶数即可解；
 * 偶数宽度：逆序数 + 空白格自底向上的行号 为奇数即可解。
 */
export function isSolvable(board: Board, size: BoardSize): boolean {
  if (!validateBoardShape(board, size)) return false;
  const inversions = countInversions(board);
  if (size % 2 === 1) return inversions % 2 === 0;
  const blankRowFromBottom = size - rowOf(blankIndex(board), size);
  return (inversions + blankRowFromBottom) % 2 === 1;
}

/**
 * 根据滑动方向求应移动的方块索引（滑动方向 = 方块移动的方向）。
 * 例如向右滑：空白格左侧的方块向右滑入空白格。没有对应方块时返回 -1。
 */
export function tileIndexForSwipe(board: Board, size: BoardSize, direction: 'up' | 'down' | 'left' | 'right'): number {
  const blank = blankIndex(board);
  const row = rowOf(blank, size);
  const col = colOf(blank, size);
  let tileRow = row;
  let tileCol = col;
  if (direction === 'up') tileRow = row + 1;
  if (direction === 'down') tileRow = row - 1;
  if (direction === 'left') tileCol = col + 1;
  if (direction === 'right') tileCol = col - 1;
  if (tileRow < 0 || tileRow >= size || tileCol < 0 || tileCol >= size) return -1;
  return indexOfCell(tileRow, tileCol, size);
}
