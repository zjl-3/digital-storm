import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatReadable, formatShortTime, formatTime, Stopwatch } from '../src/core/timer';
import { FakeClock } from './helpers';

test('Stopwatch: 未开始为 0，开始后按真实时间差累计', () => {
  const clock = new FakeClock(1000);
  const sw = new Stopwatch(clock.now);
  assert.equal(sw.running, false);
  assert.equal(sw.elapsedMs, 0);
  assert.equal(sw.start(), true);
  assert.equal(sw.running, true);
  clock.advance(250);
  assert.equal(sw.elapsedMs, 250);
  clock.advance(730);
  assert.equal(sw.elapsedMs, 980);
});

test('Stopwatch: 重复 start 不重置起点', () => {
  const clock = new FakeClock(0);
  const sw = new Stopwatch(clock.now);
  sw.start();
  clock.advance(300);
  assert.equal(sw.start(), false);
  clock.advance(200);
  assert.equal(sw.elapsedMs, 500);
});

test('Stopwatch: 暂停后时间冻结，恢复后从冻结值继续（暂停间隔不计入）', () => {
  const clock = new FakeClock(0);
  const sw = new Stopwatch(clock.now);
  sw.start();
  clock.advance(400);
  assert.equal(sw.pause(), 400);
  assert.equal(sw.running, false);
  clock.advance(5000);
  assert.equal(sw.elapsedMs, 400);
  assert.equal(sw.start(), true);
  clock.advance(150);
  assert.equal(sw.elapsedMs, 550);
  assert.equal(sw.stop(), 550);
  assert.equal(sw.running, false);
  clock.advance(1000);
  assert.equal(sw.elapsedMs, 550);
});

test('Stopwatch: reset 清零，restore 恢复并保持暂停态', () => {
  const clock = new FakeClock(0);
  const sw = new Stopwatch(clock.now);
  sw.start();
  clock.advance(900);
  sw.reset();
  assert.equal(sw.elapsedMs, 0);
  assert.equal(sw.running, false);

  sw.restore(1234);
  assert.equal(sw.elapsedMs, 1234);
  assert.equal(sw.running, false);
  clock.advance(500);
  assert.equal(sw.elapsedMs, 1234);
  sw.start();
  clock.advance(100);
  assert.equal(sw.elapsedMs, 1334);

  sw.restore(-50);
  assert.equal(sw.elapsedMs, 0);
  sw.restore(Number.NaN);
  assert.equal(sw.elapsedMs, 0);
});

test('计时精度：结果只取决于时钟差，与读取次数/帧率抖动无关', () => {
  const clock = new FakeClock(0);
  const sw = new Stopwatch(clock.now);
  sw.start();
  // 模拟不规则帧间隔：每次推进的量毫无规律，但总时长是确定的
  const steps = [1, 7, 33, 2, 250, 14, 8, 99, 6, 480, 3, 17];
  for (const step of steps) {
    clock.advance(step);
    void sw.elapsedMs;
  }
  const expected = steps.reduce((a, b) => a + b, 0);
  assert.equal(sw.elapsedMs, expected);
  assert.equal(clock.now(), expected);
  assert.equal(sw.stop(), expected);
});

test('formatTime: MM:SS.CC 格式与厘秒截断正确', () => {
  assert.equal(formatTime(0), '00:00.00');
  assert.equal(formatTime(9), '00:00.00');
  assert.equal(formatTime(10), '00:00.01');
  assert.equal(formatTime(999), '00:00.99');
  assert.equal(formatTime(1000), '00:01.00');
  assert.equal(formatTime(1234), '00:01.23');
  assert.equal(formatTime(59_999), '00:59.99');
  assert.equal(formatTime(60_000), '01:00.00');
  assert.equal(formatTime(3_723_456), '62:03.45');
  assert.equal(formatTime(-100), '00:00.00');
  assert.equal(formatTime(Number.NaN), '00:00.00');
  assert.equal(formatTime(Number.POSITIVE_INFINITY), '00:00.00');
});

test('formatShortTime / formatReadable: 倒计时与可读时长', () => {
  assert.equal(formatShortTime(0), '00:00');
  assert.equal(formatShortTime(1), '00:01');
  assert.equal(formatShortTime(30_000), '00:30');
  assert.equal(formatShortTime(60_000), '01:00');
  assert.equal(formatShortTime(61_001), '01:02');
  assert.equal(formatReadable(0), '0 秒');
  assert.equal(formatReadable(38_000), '38 秒');
  assert.equal(formatReadable(133_000), '2 分 13 秒');
});
