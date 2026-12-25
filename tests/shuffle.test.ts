import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankIndex, isSolvable, isSolved, validateBoardShape } from '../src/core/board';
import { generateBoard } from '../src/core/shuffle';
import { DIFFICULTIES } from '../src/config/difficulty';

test('generateBoard: 同一种子/尺寸/深度必定得到完全相同的棋盘（可复现）', () => {
  for (const size of [3, 4, 5] as const) {
    const a = generateBoard(size, { seed: 20261225, depth: DIFFICULTIES[size].depth });
    const b = generateBoard(size, { seed: 20261225, depth: DIFFICULTIES[size].depth });
    assert.deepEqual(a, b);
    const c = generateBoard(size, { seed: 20261226, depth: DIFFICULTIES[size].depth });
    assert.notDeepEqual(a.board, c.board);
  }
});

test('generateBoard: 各尺寸 × 多种子 × 多深度都生成合法、可解且未完成的棋盘', () => {
  for (const size of [3, 4, 5] as const) {
    for (const depth of [1, 5, DIFFICULTIES[size].depth, DIFFICULTIES[size].depth * 2]) {
      for (let seed = 1; seed <= 12; seed++) {
        const generated = generateBoard(size, { seed: seed * 7919, depth });
        assert.equal(validateBoardShape(generated.board, size), true);
        assert.equal(isSolved(generated.board, size), false, `size=${size} seed=${seed} depth=${depth}`);
        assert.equal(isSolvable(generated.board, size), true, `size=${size} seed=${seed} depth=${depth}`);
        assert.ok(generated.actualMoves >= depth, '实际滑动步数应不少于目标深度');
        assert.equal(generated.size, size);
        assert.equal(generated.depth, depth);
      }
    }
  }
});

test('generateBoard: 禁止原路返回——两步打乱后不会回到完成状态、空白也不会回到起点', () => {
  for (const size of [3, 4, 5] as const) {
    for (let seed = 1; seed <= 30; seed++) {
      const generated = generateBoard(size, { seed, depth: 2 });
      assert.equal(isSolved(generated.board, size), false);
      assert.notEqual(blankIndex(generated.board), size * size - 1, '两步内不应立即原路返回');
      assert.equal(generated.actualMoves, 2);
    }
  }
});

test('generateBoard: 深度越大，棋盘通常离目标状态越远', () => {
  const size = 4 as const;
  const avgDistance = (depth: number): number => {
    let total = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const board = generateBoard(size, { seed, depth }).board;
      let manhattan = 0;
      for (let i = 0; i < board.length; i++) {
        const value = board[i];
        if (value === 0) continue;
        const goalIndex = value - 1;
        manhattan += Math.abs(Math.floor(i / size) - Math.floor(goalIndex / size)) + Math.abs((i % size) - (goalIndex % size));
      }
      total += manhattan;
    }
    return total / 20;
  };
  assert.ok(avgDistance(180) > avgDistance(10), '深度 180 的平均曼哈顿距离应明显大于深度 10');
});

test('generateBoard: 深度参数容错（小于 1 时按 1 处理）', () => {
  const generated = generateBoard(3, { seed: 42, depth: 0 });
  assert.equal(generated.depth, 1);
  assert.equal(isSolved(generated.board, 3), false);
  assert.equal(isSolvable(generated.board, 3), true);
});
