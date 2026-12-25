import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankIndex, createSolvedBoard, neighborsOf, validateBoardShape } from '../src/core/board';
import { generateBoard } from '../src/core/shuffle';
import { GameSession, normalizeSnapshot, validateSessionConfig } from '../src/game/session';
import { FakeClock, legalMoves, solveBoard } from './helpers';

function illegalIndexFor(board: number[], size: 3 | 4 | 5): number {
  const blank = blankIndex(board);
  const neighbors = new Set(neighborsOf(blank, size));
  for (let i = 0; i < board.length; i++) {
    if (i !== blank && !neighbors.has(i)) return i;
  }
  throw new Error('no illegal index found');
}

test('validateSessionConfig: 非法配置会抛出明确错误', () => {
  assert.throws(() => validateSessionConfig({ mode: 'classic', size: 4, seed: 1, depth: 0 }));
  assert.throws(() => validateSessionConfig({ mode: 'classic', size: 6 as unknown as 4, seed: 1, depth: 10 }));
  assert.throws(() => validateSessionConfig({ mode: 'unknown' as unknown as 'classic', size: 4, seed: 1, depth: 10 }));
  assert.throws(() => validateSessionConfig({ mode: 'classic', size: 4, seed: 1.5, depth: 10 }));
  assert.throws(() => validateSessionConfig({ mode: 'rush', size: 4, seed: 1, depth: 10 })); // 缺少限时
  assert.throws(() => validateSessionConfig({ mode: 'daily', size: 4, seed: 1, depth: 10 })); // 缺少挑战编号
  assert.doesNotThrow(() => validateSessionConfig({ mode: 'classic', size: 4, seed: 1, depth: 10 }));
  assert.doesNotThrow(() => validateSessionConfig({ mode: 'rush', size: 4, seed: 1, depth: 10, rushDurationMs: 30_000 }));
  assert.doesNotThrow(() =>
    validateSessionConfig({ mode: 'daily', size: 4, seed: 1, depth: 10, dailyId: 'DS-20261225', dateKey: '2026-12-25' }),
  );
});

test('经典模式初始态：ready、0 步、未计时；非法移动不计步也不启动计时', () => {
  const clock = new FakeClock(1000);
  const session = new GameSession({ mode: 'classic', size: 4, seed: 7, depth: 20 }, { clock: clock.now });
  assert.equal(session.status, 'ready');
  assert.equal(session.moves, 0);
  assert.equal(session.isTiming, false);
  assert.equal(validateBoardShape(session.board, 4), true);

  const illegal = illegalIndexFor(session.board, 4);
  clock.advance(600);
  const outcome = session.tryMove(illegal);
  assert.equal(outcome.accepted, false);
  assert.equal(outcome.reason, 'illegal');
  assert.equal(session.moves, 0);
  assert.equal(session.status, 'ready');
  assert.equal(session.elapsedMs, 0);
  clock.advance(900);
  assert.equal(session.elapsedMs, 0, '非法移动不应启动计时');
});

test('合法移动：第一手开始计时、步数 +1；连续快速输入在动画期间不丢失', () => {
  const clock = new FakeClock(2000);
  const session = new GameSession({ mode: 'classic', size: 4, seed: 11, depth: 30 }, { clock: clock.now });
  const first = legalMoves(session.board, 4)[0];
  const outcome = session.tryMove(first);
  assert.equal(outcome.accepted, true);
  assert.equal(outcome.solvedBoard, false);
  assert.equal(session.status, 'playing');
  assert.equal(session.isTiming, true);
  assert.equal(session.moves, 1);
  assert.ok(session.lastMove);
  assert.equal(session.lastMove?.from, first);
  clock.advance(120);
  assert.equal(session.elapsedMs, 120);

  // 模拟动画进行中连续快速操作：时钟不推进，连续 8 次合法移动必须全部被接受
  for (let i = 0; i < 8; i++) {
    const index = legalMoves(session.board, 4)[0];
    const result = session.tryMove(index);
    assert.equal(result.accepted, true, `第 ${i + 2} 次快速输入不应丢失`);
  }
  assert.equal(session.moves, 9);
  assert.equal(session.status, 'playing');
  assert.equal(validateBoardShape(session.board, 4), true);
});

test('暂停 / 恢复：暂停期间时间冻结、输入被拒绝，恢复后累计正确', () => {
  const clock = new FakeClock(0);
  const session = new GameSession({ mode: 'classic', size: 3, seed: 3, depth: 10 }, { clock: clock.now });
  assert.equal(session.pause(), false, 'ready 状态不能暂停');
  const move = legalMoves(session.board, 3)[0];
  session.tryMove(move);
  clock.advance(500);
  assert.equal(session.pause(), true);
  assert.equal(session.status, 'paused');
  assert.equal(session.pause(), false, '重复暂停无效');
  clock.advance(4000);
  assert.equal(session.elapsedMs, 500, '暂停期间时间不增长');
  const blocked = session.tryMove(legalMoves(session.board, 3)[0]);
  assert.equal(blocked.accepted, false);
  assert.equal(blocked.reason, 'paused');
  assert.equal(session.moves, 1);

  assert.equal(session.resume(), true);
  assert.equal(session.status, 'playing');
  clock.advance(250);
  assert.equal(session.elapsedMs, 750);
  assert.equal(session.resume(), false, '未暂停时恢复无效');
});

test('切后台：进行中的对局自动暂停并冻结计时，重复触发无副作用', () => {
  const clock = new FakeClock(100);
  const session = new GameSession({ mode: 'classic', size: 4, seed: 21, depth: 15 }, { clock: clock.now });
  assert.equal(session.handleHide(), false, '还没开始计时时切后台无需暂停');
  session.tryMove(legalMoves(session.board, 4)[0]);
  clock.advance(300);
  assert.equal(session.handleHide(), true);
  assert.equal(session.status, 'paused');
  assert.equal(session.elapsedMs, 300);
  clock.advance(10_000);
  assert.equal(session.elapsedMs, 300);
  assert.equal(session.handleHide(), false);
  session.resume();
  clock.advance(100);
  assert.equal(session.elapsedMs, 400);
});

test('胜利检测：按最短解逐步操作，完成时冻结时间、进入 won，并拒绝后续输入', () => {
  const clock = new FakeClock(1000);
  const session = new GameSession({ mode: 'classic', size: 3, seed: 99, depth: 6 }, { clock: clock.now });
  const path = solveBoard(session.board, 3);
  assert.ok(path.length >= 2);

  let startClock = 0;
  for (let i = 0; i < path.length; i++) {
    clock.advance(100);
    if (i === 0) startClock = clock.t;
    const outcome = session.tryMove(path[i]);
    assert.equal(outcome.accepted, true, `第 ${i + 1} 步应被接受`);
    if (i < path.length - 1) {
      assert.equal(session.status, 'playing');
      assert.equal(session.moves, i + 1);
    } else {
      assert.equal(outcome.solvedBoard, true);
    }
  }
  assert.equal(session.status, 'won');
  assert.equal(session.endReason, 'solved');
  assert.equal(session.moves, path.length);
  const expectedTime = clock.t - startClock;
  assert.equal(session.finalTimeMs, expectedTime);
  assert.equal(session.isTiming, false);

  // 结算后时间被固定，不受结算动画/停留影响
  clock.advance(5000);
  assert.equal(session.elapsedMs, expectedTime);
  assert.equal(session.finalTimeMs, expectedTime);

  const after = session.tryMove(legalMoves(session.board, 3)[0] ?? 0);
  assert.equal(after.accepted, false);
  assert.equal(after.reason, 'finished');

  const result = session.buildResult(777);
  assert.equal(result.won, true);
  assert.equal(result.endReason, 'solved');
  assert.equal(result.timeMs, expectedTime);
  assert.equal(result.moves, path.length);
  assert.equal(result.playedAt, 777);
});

test('4×4 经典模式同样可以正常完成', () => {
  const clock = new FakeClock(0);
  const session = new GameSession({ mode: 'classic', size: 4, seed: 2026, depth: 5 }, { clock: clock.now });
  const path = solveBoard(session.board, 4);
  for (const index of path) {
    clock.advance(40);
    const outcome = session.tryMove(index);
    assert.equal(outcome.accepted, true);
  }
  assert.equal(session.status, 'won');
  assert.equal(session.moves, path.length);
});

test('快照与恢复：中断后恢复为暂停态，棋盘/步数/用时/配置完整保留', () => {
  const clock = new FakeClock(5000);
  const session = new GameSession({ mode: 'classic', size: 4, seed: 555, depth: 25 }, { clock: clock.now });
  session.tryMove(legalMoves(session.board, 4)[0]);
  clock.advance(700);
  session.tryMove(legalMoves(session.board, 4)[0]);
  clock.advance(300);

  const snapshot = session.serialize();
  assert.equal(snapshot.version, 1);
  assert.equal(snapshot.status, 'playing');
  assert.equal(snapshot.elapsedMs, 1000);

  const restored = GameSession.restore(JSON.parse(JSON.stringify(snapshot)), clock.now);
  assert.ok(restored);
  assert.equal(restored.status, 'paused', '恢复后先停在暂停态，避免读档偷跑时间');
  assert.deepEqual(restored.board, session.board);
  assert.equal(restored.moves, session.moves);
  assert.equal(restored.elapsedMs, 1000);
  assert.equal(restored.config.seed, 555);
  assert.equal(restored.config.size, 4);

  // 读档后时间不流逝，继续后正常累计
  clock.advance(3000);
  assert.equal(restored.elapsedMs, 1000);
  assert.equal(restored.resume(), true);
  clock.advance(200);
  assert.equal(restored.elapsedMs, 1200);
  assert.equal(restored.tryMove(legalMoves(restored.board, 4)[0]).accepted, true);
  assert.equal(restored.moves, 3);
});

test('快照恢复：完成态的存档保持 won，并保留冻结的最终时间', () => {
  const clock = new FakeClock(0);
  const session = new GameSession({ mode: 'classic', size: 3, seed: 31, depth: 4 }, { clock: clock.now });
  const path = solveBoard(session.board, 3);
  for (const index of path) {
    clock.advance(50);
    session.tryMove(index);
  }
  assert.equal(session.status, 'won');
  const snapshot = JSON.parse(JSON.stringify(session.serialize()));
  clock.advance(9000);
  const restored = GameSession.restore(snapshot, clock.now);
  assert.ok(restored);
  assert.equal(restored.status, 'won');
  assert.equal(restored.isFinished, true);
  assert.equal(restored.elapsedMs, session.finalTimeMs);
  assert.equal(restored.tryMove(0).accepted, false);
});

test('快照恢复：损坏、版本不符、无解棋盘与非法数值一律返回 null', () => {
  const session = new GameSession({ mode: 'classic', size: 3, seed: 8, depth: 6 });
  const good = session.serialize();

  assert.equal(normalizeSnapshot(null), null);
  assert.equal(normalizeSnapshot('hello'), null);
  assert.equal(normalizeSnapshot({ ...good, version: 2 }), null);
  assert.equal(normalizeSnapshot({ ...good, status: 'bogus' }), null);
  assert.equal(normalizeSnapshot({ ...good, moves: -1 }), null);
  assert.equal(normalizeSnapshot({ ...good, elapsedMs: Number.NaN }), null);
  assert.equal(normalizeSnapshot({ ...good, board: [1, 2, 3] }), null);

  // 交换两个数字构造无解棋盘（3×3 交换任意一对会改变奇偶性）
  const unsolvable = createSolvedBoard(3);
  [unsolvable[6], unsolvable[7]] = [unsolvable[7], unsolvable[6]];
  assert.equal(normalizeSnapshot({ ...good, board: unsolvable }), null);

  assert.ok(normalizeSnapshot(good));
});

test('generateBoard 与 GameSession 使用同一初始棋盘（同种子可复现）', () => {
  const config = { mode: 'classic' as const, size: 4 as const, seed: 4242, depth: 12 };
  const session = new GameSession(config);
  const generated = generateBoard(4, { seed: 4242, depth: 12 });
  assert.deepEqual(session.board, generated.board);
});
