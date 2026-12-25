import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RECENT_LIMIT } from '../src/config/constants';
import {
  applyResult,
  createDefaultProfile,
  getModeStats,
  getTotals,
  loadProfile,
  migrateProfile,
  CORRUPT_BACKUP_KEY,
  PROFILE_KEY,
  saveProfile,
  startAttempt,
  updateSettings,
  type Profile,
} from '../src/data/profile';
import { MemoryStorage, SafeStorage } from '../src/data/storage';
import type { SessionResult } from '../src/game/session';

function result(partial: Partial<SessionResult>): SessionResult {
  return {
    mode: 'classic',
    size: 4,
    timeMs: 10_000,
    moves: 40,
    completedBoards: 0,
    won: true,
    endReason: 'solved',
    playedAt: 1_700_000_000_000,
    ...partial,
  };
}

test('默认档案与存档往返', () => {
  const storage = new MemoryStorage();
  const profile = createDefaultProfile();
  assert.equal(profile.version, 1);
  assert.deepEqual(profile.settings, { sound: true, vibration: true, animations: true });
  assert.deepEqual(profile.recent, []);
  saveProfile(storage, profile);
  const loaded = loadProfile(storage);
  assert.deepEqual(loaded, profile);
});

test('损坏的 JSON：回退默认档案并备份原始内容，不抛异常', () => {
  const storage = new MemoryStorage();
  storage.setItem(PROFILE_KEY, '{not valid json!!');
  const loaded = loadProfile(storage);
  assert.deepEqual(loaded, createDefaultProfile());
  assert.equal(storage.getItem(CORRUPT_BACKUP_KEY), '{not valid json!!');
});

test('未来版本数据：不擅自解析，备份后回退默认档案', () => {
  const storage = new MemoryStorage();
  const future = JSON.stringify({ version: 99, stats: { 'classic:4': { attempts: 3 } } });
  storage.setItem(PROFILE_KEY, future);
  const loaded = loadProfile(storage);
  assert.deepEqual(loaded, createDefaultProfile());
  assert.equal(storage.getItem(CORRUPT_BACKUP_KEY), future);
  assert.equal(migrateProfile({ version: 99 }), null);
});

test('脏数据规整：非法键/负数/非法设置/非法最近记录被清理，缺失项补默认值', () => {
  const raw = {
    version: 1,
    stats: {
      'classic:4': { attempts: -5, completions: 'x', plays: 2, bestTimeMs: -100, bestMoves: 33, bestBoards: null },
      'classic:9': { attempts: 10 },
      bogus: { attempts: 10 },
    },
    recent: [
      null,
      { mode: 'classic', size: 4, timeMs: 5000, moves: 30, won: true, completedBoards: 0, endReason: 'solved', playedAt: 100 },
      { mode: 'invalid', size: 4 },
      { mode: 'daily', size: 7 },
      { mode: 'rush', size: 4, timeMs: 'bad', moves: -3, won: 'yes', playedAt: NaN },
    ],
    daily: {
      'DS-20261225': { dateKey: '2026-12-25', dailyId: 'DS-20261225', size: 4, bestTimeMs: 8000, bestMoves: 22, completions: 1 },
      'DS-broken': { dailyId: 'DS-broken' },
    },
    settings: { sound: false, vibration: 'nope', animations: 0 },
  };
  const migrated = migrateProfile(raw);
  assert.ok(migrated);
  assert.equal(migrated.version, 1);
  assert.deepEqual(Object.keys(migrated.stats).sort(), ['classic:4']);
  assert.deepEqual(migrated.stats['classic:4'], {
    attempts: 0,
    completions: 0,
    plays: 2,
    bestTimeMs: null,
    bestMoves: 33,
    bestBoards: null,
  });
  assert.equal(migrated.recent.length, 2);
  assert.equal(migrated.recent[0].timeMs, 5000);
  assert.equal(migrated.recent[1].moves, 0);
  assert.equal(migrated.recent[1].won, true);
  assert.equal(migrated.recent[1].playedAt, 0);
  assert.deepEqual(Object.keys(migrated.daily), ['DS-20261225']);
  assert.deepEqual(migrated.settings, { sound: false, vibration: true, animations: true });
});

test('v0 旧结构迁移：classic 字段并入 classic:4', () => {
  const migrated = migrateProfile({
    version: 0,
    classic: { attempts: 5, completions: 2, bestTimeMs: 42_000, bestMoves: 30 },
    settings: { sound: false, vibration: false, animations: false },
  });
  assert.ok(migrated);
  const stats = migrated.stats['classic:4'];
  assert.equal(stats.attempts, 5);
  assert.equal(stats.completions, 2);
  assert.equal(stats.bestTimeMs, 42_000);
  assert.equal(stats.bestMoves, 30);
  assert.equal(migrated.settings.sound, false);
});

test('startAttempt: 仅对应模式与尺寸的挑战次数 +1', () => {
  let profile = createDefaultProfile();
  profile = startAttempt(profile, 'classic', 4);
  profile = startAttempt(profile, 'classic', 4);
  profile = startAttempt(profile, 'classic', 3);
  assert.equal(getModeStats(profile, 'classic', 4).attempts, 2);
  assert.equal(getModeStats(profile, 'classic', 3).attempts, 1);
  assert.equal(getModeStats(profile, 'classic', 5).attempts, 0);
  assert.equal(getTotals(profile).attempts, 3);
});

test('applyResult 经典模式：首次通关双破纪录，后续更差成绩不覆盖，单项变好单独标记', () => {
  let profile = createDefaultProfile();
  profile = startAttempt(profile, 'classic', 4);

  const first = applyResult(profile, result({ timeMs: 30_000, moves: 80 }));
  assert.equal(first.newBestTime, true);
  assert.equal(first.newBestMoves, true);
  assert.equal(first.newDailyBest, false);
  profile = first.profile;
  let stats = getModeStats(profile, 'classic', 4);
  assert.equal(stats.completions, 1);
  assert.equal(stats.plays, 1);
  assert.equal(stats.bestTimeMs, 30_000);
  assert.equal(stats.bestMoves, 80);
  assert.equal(profile.recent.length, 1);
  assert.equal(profile.recent[0].timeMs, 30_000);
  assert.equal(profile.recent[0].won, true);

  // 更慢且步数更多：不破纪录
  const worse = applyResult(profile, result({ timeMs: 40_000, moves: 90 }));
  assert.equal(worse.newBestTime, false);
  assert.equal(worse.newBestMoves, false);
  profile = worse.profile;
  stats = getModeStats(profile, 'classic', 4);
  assert.equal(stats.completions, 2);
  assert.equal(stats.plays, 2);
  assert.equal(stats.bestTimeMs, 30_000);
  assert.equal(stats.bestMoves, 80);
  assert.equal(profile.recent.length, 2);
  assert.equal(profile.recent[0].timeMs, 40_000, '最新记录排在最前');

  // 更快但步数更多：只破时间纪录
  const faster = applyResult(profile, result({ timeMs: 25_000, moves: 95 }));
  assert.equal(faster.newBestTime, true);
  assert.equal(faster.newBestMoves, false);
  profile = faster.profile;
  stats = getModeStats(profile, 'classic', 4);
  assert.equal(stats.bestTimeMs, 25_000);
  assert.equal(stats.bestMoves, 80);
});

test('applyResult 经典模式：未完成（退出/中止）不计通关也不写最佳', () => {
  let profile = createDefaultProfile();
  profile = startAttempt(profile, 'classic', 3);
  const outcome = applyResult(
    profile,
    result({ mode: 'classic', size: 3, won: false, endReason: 'manual_stop', timeMs: 5000, moves: 12 }),
  );
  profile = outcome.profile;
  assert.equal(outcome.newBestTime, false);
  assert.equal(outcome.newBestMoves, false);
  const stats = getModeStats(profile, 'classic', 3);
  assert.equal(stats.completions, 0);
  assert.equal(stats.plays, 1);
  assert.equal(stats.bestTimeMs, null);
  assert.equal(stats.bestMoves, null);
  assert.equal(profile.recent[0].won, false);
  assert.equal(profile.recent[0].endReason, 'manual_stop');
});

test('applyResult 极速模式：累计完成盘数并记录单局最多盘数，不写时间/步数最佳', () => {
  let profile = createDefaultProfile();
  profile = startAttempt(profile, 'rush', 4);
  const first = applyResult(
    profile,
    result({ mode: 'rush', size: 4, won: false, endReason: 'time_up', completedBoards: 3, timeMs: 30_000, moves: 120 }),
  );
  profile = first.profile;
  let stats = getModeStats(profile, 'rush', 4);
  assert.equal(stats.completions, 3);
  assert.equal(stats.bestBoards, 3);
  assert.equal(stats.bestTimeMs, null);
  assert.equal(stats.bestMoves, null);
  assert.equal(stats.plays, 1);

  const second = applyResult(
    profile,
    result({ mode: 'rush', size: 4, won: false, endReason: 'manual_stop', completedBoards: 5, timeMs: 12_000, moves: 70 }),
  );
  profile = second.profile;
  stats = getModeStats(profile, 'rush', 4);
  assert.equal(stats.completions, 8);
  assert.equal(stats.bestBoards, 5);

  const third = applyResult(
    profile,
    result({ mode: 'rush', size: 4, won: false, endReason: 'time_up', completedBoards: 1, timeMs: 30_000, moves: 90 }),
  );
  stats = getModeStats(third.profile, 'rush', 4);
  assert.equal(stats.completions, 9);
  assert.equal(stats.bestBoards, 5, '更差的盘数不覆盖最佳');
});

test('applyResult 每日挑战：按挑战编号独立记录成绩与最佳', () => {
  let profile = createDefaultProfile();
  const first = applyResult(
    profile,
    result({ mode: 'daily', size: 4, timeMs: 52_000, moves: 96, dailyId: 'DS-20261225', dateKey: '2026-12-25', playedAt: 111 }),
  );
  assert.equal(first.newDailyBest, true);
  profile = first.profile;
  let record = profile.daily['DS-20261225'];
  assert.equal(record.bestTimeMs, 52_000);
  assert.equal(record.bestMoves, 96);
  assert.equal(record.completions, 1);

  const second = applyResult(
    profile,
    result({ mode: 'daily', size: 4, timeMs: 48_000, moves: 99, dailyId: 'DS-20261225', dateKey: '2026-12-25', playedAt: 222 }),
  );
  assert.equal(second.newDailyBest, true);
  profile = second.profile;
  record = profile.daily['DS-20261225'];
  assert.equal(record.bestTimeMs, 48_000);
  assert.equal(record.bestMoves, 96);
  assert.equal(record.completions, 2);

  const worse = applyResult(
    profile,
    result({ mode: 'daily', size: 4, timeMs: 60_000, moves: 120, dailyId: 'DS-20261225', dateKey: '2026-12-25', playedAt: 333 }),
  );
  assert.equal(worse.newDailyBest, false);
  assert.equal(worse.profile.daily['DS-20261225'].completions, 3);

  const nextDay = applyResult(
    worse.profile,
    result({ mode: 'daily', size: 4, timeMs: 40_000, moves: 88, dailyId: 'DS-20261226', dateKey: '2026-12-26', playedAt: 444 }),
  );
  assert.equal(nextDay.newDailyBest, true);
  assert.equal(nextDay.profile.daily['DS-20261226'].bestTimeMs, 40_000);
  assert.equal(nextDay.profile.daily['DS-20261225'].bestTimeMs, 48_000);
});

test('最近记录上限：最多保留 RECENT_LIMIT 条，新的在前', () => {
  let profile: Profile = createDefaultProfile();
  for (let i = 0; i < RECENT_LIMIT + 8; i++) {
    profile = applyResult(profile, result({ timeMs: 10_000 + i, moves: 40 + i, playedAt: i })).profile;
  }
  assert.equal(profile.recent.length, RECENT_LIMIT);
  assert.equal(profile.recent[0].playedAt, RECENT_LIMIT + 7);
  assert.equal(profile.recent[profile.recent.length - 1].playedAt, 8);
});

test('updateSettings: 部分更新并保持其他设置不变', () => {
  let profile = createDefaultProfile();
  profile = updateSettings(profile, { sound: false });
  assert.deepEqual(profile.settings, { sound: false, vibration: true, animations: true });
  profile = updateSettings(profile, { animations: false });
  assert.deepEqual(profile.settings, { sound: false, vibration: true, animations: false });
});

test('SafeStorage: 底层存储抛异常时自动退回内存副本，游戏流程不中断', () => {
  const broken = {
    getItem(): string | null {
      throw new Error('denied');
    },
    setItem(): void {
      throw new Error('quota');
    },
    removeItem(): void {
      throw new Error('denied');
    },
  };
  const storage = new SafeStorage(broken);
  assert.equal(storage.getItem('k'), null);
  assert.doesNotThrow(() => storage.setItem('k', 'v1'));
  assert.equal(storage.getItem('k'), 'v1');
  storage.setItem('k', 'v2');
  assert.equal(storage.getItem('k'), 'v2');
  storage.removeItem('k');
  assert.equal(storage.getItem('k'), null);

  // 上层档案读写不因存储异常而抛错
  const profile = createDefaultProfile();
  assert.doesNotThrow(() => saveProfile(storage, profile));
  assert.doesNotThrow(() => loadProfile(storage));
});
