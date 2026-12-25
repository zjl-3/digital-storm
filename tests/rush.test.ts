import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deriveSeed } from '../src/core/random';
import { generateBoard } from '../src/core/shuffle';
import { isSolvable, isSolved } from '../src/core/board';
import { GameSession } from '../src/game/session';
import { FakeClock, legalMoves, oneMoveFromSolved } from './helpers';

const RUSH_CONFIG = { mode: 'rush' as const, size: 4 as const, seed: 31, depth: 10, rushDurationMs: 30_000 };

test('极速模式：第一次合法移动前不计时，超时判定不会误触发', () => {
  const clock = new FakeClock(0);
  const session = new GameSession(RUSH_CONFIG, { clock: clock.now });
  clock.advance(10_000);
  assert.equal(session.tick(), 'ready');
  assert.equal(session.elapsedMs, 0);
  assert.equal(session.remainingMs, 30_000);
  assert.equal(session.isFinished, false);

  const outcome = session.tryMove(legalMoves(session.board, 4)[0]);
  assert.equal(outcome.accepted, true);
  assert.equal(session.status, 'playing');
  assert.equal(session.moves, 1);
  clock.advance(5_000);
  assert.equal(session.remainingMs, 25_000);
});

test('极速模式：每完成一盘立即进入下一盘，盘数/总步数累计，下一盘可复现', () => {
  const clock = new FakeClock(0);
  const session = new GameSession(RUSH_CONFIG, { clock: clock.now });
  session.tryMove(legalMoves(session.board, 4)[0]); // 共 1 步
  clock.advance(1_000);

  // 第一盘：构造只差一步的棋盘并完成
  const first = oneMoveFromSolved(4);
  session.board = first.board;
  const clear1 = session.tryMove(first.lastMoveTileIndex);
  assert.equal(clear1.accepted, true);
  assert.equal(clear1.solvedBoard, true);
  assert.equal(session.completedBoards, 1);
  assert.equal(session.boardIndex, 1);
  assert.equal(session.boardMoves, 0);
  assert.equal(session.moves, 2);
  assert.equal(session.status, 'playing', '完成一盘后对局继续');
  assert.equal(isSolved(session.board, 4), false);
  assert.equal(isSolvable(session.board, 4), true);
  const expectedNext = generateBoard(4, { seed: deriveSeed(RUSH_CONFIG.seed, 1), depth: RUSH_CONFIG.depth }).board;
  assert.deepEqual(session.board, expectedNext);

  // 第二盘
  clock.advance(2_000);
  const second = oneMoveFromSolved(4);
  session.board = second.board;
  const clear2 = session.tryMove(second.lastMoveTileIndex);
  assert.equal(clear2.accepted, true);
  assert.equal(session.completedBoards, 2);
  assert.equal(session.boardIndex, 2);
  assert.equal(session.moves, 3);
  const expectedThird = generateBoard(4, { seed: deriveSeed(RUSH_CONFIG.seed, 2), depth: RUSH_CONFIG.depth }).board;
  assert.deepEqual(session.board, expectedThird);
  assert.equal(session.elapsedMs, 3_000);
});

test('极速模式：同一或不同对局使用同一种子时出题序列完全一致', () => {
  const build = (): GameSession => {
    const clock = new FakeClock(0);
    const s = new GameSession({ ...RUSH_CONFIG, seed: 777 }, { clock: clock.now });
    const one = oneMoveFromSolved(4);
    s.board = one.board;
    s.tryMove(one.lastMoveTileIndex);
    return s;
  };
  const a = build();
  const b = build();
  assert.deepEqual(a.board, b.board);
  assert.equal(a.boardIndex, 1);
  assert.equal(b.boardIndex, 1);
});

test('极速模式：时间到自动结算，冻结最终时间并记录结束原因 time_up', () => {
  const clock = new FakeClock(0);
  const session = new GameSession(RUSH_CONFIG, { clock: clock.now });
  session.tryMove(legalMoves(session.board, 4)[0]);
  clock.advance(29_990);
  assert.equal(session.tick(), 'playing');
  assert.equal(session.remainingMs, 10);

  clock.advance(10);
  assert.equal(session.tick(), 'ended');
  assert.equal(session.status, 'ended');
  assert.equal(session.endReason, 'time_up');
  assert.equal(session.remainingMs, 0);
  assert.equal(session.finalTimeMs, 30_000);
  assert.equal(session.isTiming, false);
  clock.advance(2_000);
  assert.equal(session.elapsedMs, 30_000, '结算后时间必须冻结');

  const after = session.tryMove(legalMoves(session.board, 4)[0]);
  assert.equal(after.accepted, false);
  assert.equal(after.reason, 'finished');
  assert.equal(session.tick(), 'ended');

  const result = session.buildResult(123);
  assert.equal(result.won, false);
  assert.equal(result.mode, 'rush');
  assert.equal(result.endReason, 'time_up');
  assert.equal(result.timeMs, 30_000);
  assert.equal(result.completedBoards, 0);
  assert.equal(result.moves, 1);
  assert.equal(result.playedAt, 123);
});

test('极速模式：截止前的合法移动有效；超时后再操作不再接受移动并立即结算', () => {
  const clock = new FakeClock(0);
  const s1 = new GameSession(RUSH_CONFIG, { clock: clock.now });
  s1.tryMove(legalMoves(s1.board, 4)[0]);
  clock.advance(29_995);
  const lastMoment = s1.tryMove(legalMoves(s1.board, 4)[0]);
  assert.equal(lastMoment.accepted, true);
  assert.equal(s1.status, 'playing');
  assert.equal(s1.moves, 2);
  clock.advance(5);
  assert.equal(s1.tick(), 'ended');
  assert.equal(s1.endReason, 'time_up');
  assert.equal(s1.moves, 2);

  const clock2 = new FakeClock(0);
  const s2 = new GameSession(RUSH_CONFIG, { clock: clock2.now });
  s2.tryMove(legalMoves(s2.board, 4)[0]);
  clock2.advance(31_000);
  const tooLate = s2.tryMove(legalMoves(s2.board, 4)[0]);
  assert.equal(tooLate.accepted, false);
  assert.equal(tooLate.reason, 'finished');
  assert.equal(s2.status, 'ended');
  assert.equal(s2.endReason, 'time_up');
  assert.equal(s2.moves, 1, '超时后的移动不得计入步数');
  assert.equal(s2.remainingMs, 0);
});

test('极速模式：暂停冻结剩余时间，恢复后继续倒计时', () => {
  const clock = new FakeClock(0);
  const session = new GameSession(RUSH_CONFIG, { clock: clock.now });
  session.tryMove(legalMoves(session.board, 4)[0]);
  clock.advance(10_000);
  assert.equal(session.pause(), true);
  assert.equal(session.remainingMs, 20_000);
  clock.advance(60_000);
  assert.equal(session.tick(), 'paused');
  assert.equal(session.status, 'paused');
  assert.equal(session.remainingMs, 20_000);
  assert.equal(session.resume(), true);
  clock.advance(5_000);
  assert.equal(session.remainingMs, 15_000);
  assert.equal(session.status, 'playing');
});

test('极速模式：手动结束挑战（manual_stop）', () => {
  const clock = new FakeClock(0);
  const session = new GameSession(RUSH_CONFIG, { clock: clock.now });
  const one = oneMoveFromSolved(4);
  session.board = one.board;
  session.tryMove(one.lastMoveTileIndex); // 完成 1 盘
  clock.advance(4_000);
  session.stop();
  assert.equal(session.status, 'ended');
  assert.equal(session.endReason, 'manual_stop');
  assert.equal(session.finalTimeMs, 4_000);
  clock.advance(50_000);
  assert.equal(session.tick(), 'ended');
  assert.equal(session.elapsedMs, 4_000, '手动结束后不再被超时改写');
  assert.equal(session.endReason, 'manual_stop');
  const result = session.buildResult();
  assert.equal(result.completedBoards, 1);
  assert.equal(result.endReason, 'manual_stop');
});

test('极速模式：60 秒档位与 30 秒档位仅限时不同', () => {
  const clock = new FakeClock(0);
  const session = new GameSession({ ...RUSH_CONFIG, rushDurationMs: 60_000 }, { clock: clock.now });
  session.tryMove(legalMoves(session.board, 4)[0]);
  clock.advance(30_000);
  assert.equal(session.tick(), 'playing');
  assert.equal(session.remainingMs, 30_000);
  clock.advance(30_000);
  assert.equal(session.tick(), 'ended');
  assert.equal(session.endReason, 'time_up');
});
