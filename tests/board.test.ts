import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyMove,
  areAdjacent,
  blankIndex,
  canMove,
  countInversions,
  countPlacedTiles,
  createSolvedBoard,
  indexOfCell,
  isSolvable,
  isSolved,
  neighborsOf,
  tileIndexForSwipe,
  validateBoardShape,
} from '../src/core/board';

test('createSolvedBoard: 三种尺寸的目标排列均为 1..n-1 + 末尾空白', () => {
  for (const size of [3, 4, 5] as const) {
    const board = createSolvedBoard(size);
    assert.equal(board.length, size * size);
    assert.deepEqual(board, [...Array.from({ length: size * size - 1 }, (_, i) => i + 1), 0]);
    assert.equal(isSolved(board, size), true);
    assert.equal(validateBoardShape(board, size), true);
  }
});

test('isSolved: 只有完整目标排列才算完成（空白不在最后或数字错位都不算）', () => {
  const solved3 = createSolvedBoard(3);
  assert.equal(isSolved(solved3, 3), true);
  const swapped: number[] = [1, 2, 3, 4, 5, 6, 0, 7, 8];
  assert.equal(isSolved(swapped, 3), false);
  const wrongLast: number[] = [1, 2, 3, 4, 5, 6, 7, 0, 8];
  assert.equal(isSolved(wrongLast, 3), false);
  const twoSwapped = solved3.slice();
  [twoSwapped[6], twoSwapped[7]] = [twoSwapped[7], twoSwapped[6]];
  assert.equal(isSolved(twoSwapped, 3), false);
  // 长度不符合预期时直接判否
  assert.equal(isSolved([1, 2, 3], 3), false);
});

test('validateBoardShape: 长度、越界、重复、非整数都判为非法', () => {
  assert.equal(validateBoardShape([1, 2, 3, 4, 5, 6, 7, 8, 0], 3), true);
  assert.equal(validateBoardShape([1, 2, 3, 4, 5, 6, 7, 8], 3), false);
  assert.equal(validateBoardShape([1, 2, 3, 4, 5, 6, 7, 8, 0, 9], 3), false);
  assert.equal(validateBoardShape([1, 2, 3, 4, 5, 6, 7, 7, 0], 3), false);
  assert.equal(validateBoardShape([1, 2, 3, 4, 5, 6, 7, 8, 9], 3), false);
  assert.equal(validateBoardShape([1, 2, 3, 4, 5, 6, 7, 8, 1.5], 3), false);
  assert.equal(validateBoardShape([1, 2, 3, 4, 5, 6, 7, 8, -1], 3), false);
});

test('areAdjacent / neighborsOf: 只认上下左右，不认对角线与跨行绕回', () => {
  const size = 3;
  assert.equal(areAdjacent(7, 8, size), true);
  assert.equal(areAdjacent(5, 8, size), true);
  assert.equal(areAdjacent(4, 8, size), false); // 对角线
  assert.equal(areAdjacent(2, 3, size), false); // 跨行两端
  assert.equal(areAdjacent(8, 8, size), false);
  assert.equal(areAdjacent(-1, 0, size), false);
  assert.equal(areAdjacent(0, 9, size), false);
  assert.deepEqual(neighborsOf(0, size), [3, 1]);
  assert.deepEqual(neighborsOf(4, size), [1, 7, 3, 5]);
  assert.deepEqual(neighborsOf(8, size), [5, 7]);
  assert.deepEqual(neighborsOf(2, size), [5, 1]);
  for (const sz of [3, 4, 5] as const) {
    for (let i = 0; i < sz * sz; i++) {
      const neighbors = neighborsOf(i, sz);
      assert.ok(neighbors.length >= 2 && neighbors.length <= 4);
      for (const n of neighbors) assert.equal(areAdjacent(i, n, sz), true);
    }
  }
});

test('canMove: 只有与空白格相邻的数字方块可以移动', () => {
  const board = createSolvedBoard(3); // 空白在索引 8
  assert.equal(canMove(board, 3, 7), true);
  assert.equal(canMove(board, 3, 5), true);
  assert.equal(canMove(board, 3, 8), false); // 空白本身
  assert.equal(canMove(board, 3, 0), false);
  assert.equal(canMove(board, 3, 4), false); // 对角线
  assert.equal(canMove(board, 3, 6), false);
  assert.equal(canMove(board, 3, -1), false);
  assert.equal(canMove(board, 3, 9), false);
  assert.equal(canMove(board, 3, 1.5), false);
});

test('applyMove: 合法移动交换方块与空白且不修改原数组；非法移动返回 null', () => {
  const board = createSolvedBoard(3);
  const result = applyMove(board, 3, 7);
  assert.ok(result);
  assert.equal(result.tile, 8);
  assert.equal(result.from, 7);
  assert.equal(result.to, 8);
  assert.deepEqual(result.board, [1, 2, 3, 4, 5, 6, 7, 0, 8]);
  // 原数组保持不变
  assert.deepEqual(board, createSolvedBoard(3));
  assert.notEqual(result.board, board);

  assert.equal(applyMove(board, 3, 4), null); // 对角线
  assert.equal(applyMove(board, 3, 0), null); // 跨格
  assert.equal(applyMove(board, 3, 8), null); // 空白格
  assert.equal(applyMove(board, 3, 99), null);
  assert.equal(applyMove(board, 3, -2), null);
});

test('applyMove: 连续合法移动后步数状态与空白位置始终一致', () => {
  let board = createSolvedBoard(4);
  const path = [14, 15, 11, 10];
  for (const index of path) {
    const moved = applyMove(board, 4, index);
    assert.ok(moved, `move ${index} should be legal`);
    board = moved.board;
    assert.equal(validateBoardShape(board, 4), true);
    assert.equal(board[moved.to], moved.tile);
    assert.equal(board[moved.from], 0);
  }
  assert.equal(blankIndex(board), 10);
  assert.equal(isSolved(board, 4), false);
});

test('countInversions / isSolvable: 奇偶性判定正确', () => {
  const solved3 = createSolvedBoard(3);
  assert.equal(countInversions(solved3), 0);
  assert.equal(isSolvable(solved3, 3), true);

  const swapped3 = solved3.slice();
  [swapped3[6], swapped3[7]] = [swapped3[7], swapped3[6]];
  assert.equal(countInversions(swapped3), 1);
  assert.equal(isSolvable(swapped3, 3), false);

  const solved4 = createSolvedBoard(4);
  assert.equal(isSolvable(solved4, 4), true);
  const swapped4 = solved4.slice();
  [swapped4[13], swapped4[14]] = [swapped4[14], swapped4[13]];
  assert.equal(isSolvable(swapped4, 4), false);

  const solved5 = createSolvedBoard(5);
  assert.equal(isSolvable(solved5, 5), true);
  const swapped5 = solved5.slice();
  [swapped5[22], swapped5[23]] = [swapped5[23], swapped5[22]];
  assert.equal(isSolvable(swapped5, 5), false);

  assert.equal(isSolvable([1, 2, 3], 3), false); // 形状非法
});

test('isSolvable: 任意合法移动保持可解性（从目标态出发做随机合法移动）', () => {
  for (const size of [3, 4, 5] as const) {
    let board = createSolvedBoard(size);
    let seed = 12345 + size;
    const nextRand = (): number => {
      seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
      return seed / 4294967296;
    };
    let blank = blankIndex(board);
    for (let step = 0; step < 120; step++) {
      const neighbors = neighborsOf(blank, size);
      const pick = neighbors[Math.floor(nextRand() * neighbors.length)];
      const next = board.slice();
      next[blank] = next[pick];
      next[pick] = 0;
      board = next;
      blank = pick;
      assert.equal(isSolvable(board, size), true);
    }
  }
});

test('tileIndexForSwipe: 滑动方向正确映射到应移动的方块', () => {
  const board = createSolvedBoard(3); // 空白在右下角 (2,2)
  assert.equal(tileIndexForSwipe(board, 3, 'right'), 7); // 向右滑：左侧方块 8 滑入空白
  assert.equal(tileIndexForSwipe(board, 3, 'down'), 5); // 向下滑：上方方块 6 滑入空白
  assert.equal(tileIndexForSwipe(board, 3, 'left'), -1); // 空白已在最右，没有右侧方块
  assert.equal(tileIndexForSwipe(board, 3, 'up'), -1);

  const mid = [1, 2, 3, 4, 0, 5, 6, 7, 8]; // 空白在中心 (1,1)
  assert.equal(tileIndexForSwipe(mid, 3, 'right'), 3);
  assert.equal(tileIndexForSwipe(mid, 3, 'left'), 5);
  assert.equal(tileIndexForSwipe(mid, 3, 'down'), 1);
  assert.equal(tileIndexForSwipe(mid, 3, 'up'), 7);
});

test('countPlacedTiles / indexOfCell 辅助函数行为正确', () => {
  const solved3 = createSolvedBoard(3);
  assert.equal(countPlacedTiles(solved3, 3), 8);
  const oneMoved = applyMove(solved3, 3, 7);
  assert.ok(oneMoved);
  assert.equal(countPlacedTiles(oneMoved.board, 3), 7);
  assert.equal(indexOfCell(1, 2, 3), 5);
});
