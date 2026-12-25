import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSolvedBoard, isSolvable, isSolved } from '../src/core/board';
import { DAILY_DEPTH, DAILY_SIZE } from '../src/config/constants';
import {
  createDailyBoard,
  dailyConfigFor,
  dailyIdOf,
  dailySeedFor,
  dateKeyOf,
  msUntilNextDaily,
  verifyDailyBoard,
  verifyDailyResult,
} from '../src/data/daily';
import { GameSession } from '../src/game/session';
import { FakeClock, oneMoveFromSolved } from './helpers';

test('dateKeyOf / dailyIdOf: 补零、跨月与编号格式正确', () => {
  assert.equal(dateKeyOf(new Date(2026, 11, 25)), '2026-12-25');
  assert.equal(dateKeyOf(new Date(2026, 0, 5)), '2026-01-05');
  assert.equal(dateKeyOf(new Date(2027, 9, 1)), '2027-10-01');
  assert.equal(dailyIdOf('2026-12-25'), 'DS-20261225');
  assert.equal(dailyIdOf('2027-01-01'), 'DS-20270101');
});

test('dailyConfigFor: 规则固定、种子仅由日期决定', () => {
  const a = dailyConfigFor('2026-12-25');
  const b = dailyConfigFor('2026-12-25');
  const c = dailyConfigFor('2026-12-26');
  assert.deepEqual(a, b);
  assert.equal(a.mode, 'daily');
  assert.equal(a.size, DAILY_SIZE);
  assert.equal(DAILY_SIZE, 4);
  assert.equal(a.depth, DAILY_DEPTH);
  assert.equal(a.dailyId, 'DS-20261225');
  assert.equal(a.dateKey, '2026-12-25');
  assert.equal(a.seed, dailySeedFor('2026-12-25'));
  assert.notEqual(a.seed, c.seed);
  assert.equal(c.size, a.size);
  assert.equal(c.depth, a.depth);
});

test('每日棋盘：同一天所有玩家得到完全相同的棋盘，不同日期题目不同', () => {
  const a1 = createDailyBoard('2026-12-25');
  const a2 = createDailyBoard('2026-12-25');
  assert.deepEqual(a1.board, a2.board);
  const b = createDailyBoard('2026-12-26');
  assert.notDeepEqual(a1.board, b.board);
  assert.equal(createDailyBoard('2027-01-01').board.length, 16);
});

test('每日棋盘：合法、可解、未完成', () => {
  for (const dateKey of ['2026-01-01', '2026-02-28', '2026-06-15', '2026-12-25', '2027-03-08', '2030-12-31']) {
    const { board } = createDailyBoard(dateKey);
    assert.equal(board.length, 16);
    assert.equal(isSolvable(board, 4), true);
    assert.equal(isSolved(board, 4), false);
  }
});

test('verifyDailyBoard: 正确棋盘通过，任何篡改都会被拒绝', () => {
  const dateKey = '2026-12-25';
  const daily = createDailyBoard(dateKey).board;
  assert.equal(verifyDailyBoard(dateKey, daily), true);
  assert.equal(verifyDailyBoard(dateKey, daily.slice()), true);

  // 篡改：交换两个方块
  const tampered = daily.slice();
  [tampered[0], tampered[1]] = [tampered[1], tampered[0]];
  assert.equal(verifyDailyBoard(dateKey, tampered), false);

  // 篡改：直接换成另一天的棋盘
  assert.equal(verifyDailyBoard(dateKey, createDailyBoard('2026-12-26').board), false);
  // 篡改：换成完成态
  assert.equal(verifyDailyBoard(dateKey, createSolvedBoard(4)), false);
  // 形状不对
  assert.equal(verifyDailyBoard(dateKey, createSolvedBoard(3)), false);
});

test('verifyDailyResult: 起始棋盘必须是当日官方棋盘，胜利时终局必须为完成态', () => {
  const dateKey = '2026-12-25';
  const daily = createDailyBoard(dateKey).board;
  assert.equal(verifyDailyResult(dateKey, daily, createSolvedBoard(4), true), true);
  assert.equal(verifyDailyResult(dateKey, daily, daily, false), true);
  assert.equal(verifyDailyResult(dateKey, daily, daily, true), false, '声称胜利但终局未完成');
  const tampered = daily.slice();
  [tampered[0], tampered[1]] = [tampered[1], tampered[0]];
  assert.equal(verifyDailyResult(dateKey, tampered, createSolvedBoard(4), true), false, '非官方起始棋盘');
});

test('每日挑战会话：使用当日棋盘，通关结果携带 dailyId 与 dateKey', () => {
  const clock = new FakeClock(1000);
  const dateKey = '2026-12-25';
  const session = new GameSession(dailyConfigFor(dateKey), { clock: clock.now });
  assert.deepEqual(session.board, createDailyBoard(dateKey).board);
  assert.equal(session.status, 'ready');

  // 直接构造只差一步的盘面来验证通关流程（每日棋盘本身需要完整求解，不在单测里做长链路求解）
  const nearWin = oneMoveFromSolved(4);
  session.board = nearWin.board;
  clock.advance(1200);
  const outcome = session.tryMove(nearWin.lastMoveTileIndex);
  assert.equal(outcome.accepted, true);
  assert.equal(outcome.solvedBoard, true);
  assert.equal(session.status, 'won');
  assert.equal(session.endReason, 'solved');
  assert.equal(session.elapsedMs, 0, '计时从第一次合法移动开始，单步通关耗时为 0');

  clock.advance(800);
  const result = session.buildResult();
  assert.equal(result.mode, 'daily');
  assert.equal(result.won, true);
  assert.equal(result.dailyId, 'DS-20261225');
  assert.equal(result.dateKey, '2026-12-25');
  assert.equal(result.timeMs, 0);
  assert.equal(result.size, 4);
});

test('msUntilNextDaily: 距次日零点毫秒数正确，跨月/跨年由 Date 处理', () => {
  const at23 = new Date(2026, 11, 25, 23, 0, 0, 0).getTime();
  assert.equal(msUntilNextDaily(at23), 3_600_000);
  const atMidnight = new Date(2026, 11, 25, 0, 0, 0, 0).getTime();
  assert.equal(msUntilNextDaily(atMidnight), 86_400_000);
  const at235959 = new Date(2026, 11, 31, 23, 59, 59, 0).getTime();
  assert.equal(msUntilNextDaily(at235959), 1000);
  // 跨过零点后，目标自动切到再下一个零点：23:16:40 → 距次日零点 43 分 20 秒
  assert.equal(msUntilNextDaily(at23 + 1_000_000), 2_600_000);
});
