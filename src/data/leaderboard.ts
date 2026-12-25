import { hashSeed, createRng } from '../core/random';

/** 排行榜数据类型。第一阶段只提供明确标注的演示数据，绝不冒充真实在线数据。 */
export type LeaderboardKind = 'friends' | 'daily' | 'global';

export interface LeaderboardEntry {
  rank: number;
  name: string;
  timeMs: number;
  moves: number;
  isMe?: boolean;
}

export interface LeaderboardBoard {
  kind: LeaderboardKind;
  label: string;
  entries: LeaderboardEntry[];
  /** 恒为 true：当前所有榜单都是演示数据 */
  demo: boolean;
  note: string;
  updatedAt: number;
}

export const LEADERBOARD_DEMO_NOTE = '演示数据 · 非真实玩家排名';
export const LEADERBOARD_PROVIDER_NOT_READY = '真实排行榜尚未接入：当前仅展示演示数据，不包含任何真实玩家或在线人数。';

export const LEADERBOARD_LABELS: Record<LeaderboardKind, string> = {
  friends: '好友榜',
  daily: '每日榜',
  global: '总榜',
};

const DEMO_NAMES = [
  '演示玩家 · 01',
  '演示玩家 · 02',
  '演示玩家 · 03',
  '演示玩家 · 04',
  '演示玩家 · 05',
  '演示玩家 · 06',
  '演示玩家 · 07',
  '演示玩家 · 08',
  '演示玩家 · 09',
  '演示玩家 · 10',
];

/**
 * 生成确定性的演示榜单（同一天、同一类型结果固定）。
 * 名称前缀「演示玩家」、整张榜带 demo 标记与提示文案，避免被误认为真实数据。
 */
export function getDemoLeaderboard(kind: LeaderboardKind, dateKey: string): LeaderboardBoard {
  const seed = hashSeed(`digital-storm:leaderboard:${kind}:${dateKey}`);
  const rng = createRng(seed);
  const baseTime = kind === 'daily' ? 18_000 : kind === 'friends' ? 26_000 : 21_000;
  const entries: LeaderboardEntry[] = [];
  let time = baseTime + Math.floor(rng() * 8000);
  for (let i = 0; i < DEMO_NAMES.length; i++) {
    entries.push({
      rank: i + 1,
      name: DEMO_NAMES[(i + Math.floor(rng() * DEMO_NAMES.length)) % DEMO_NAMES.length] + ` #${i + 1}`,
      timeMs: time,
      moves: 58 + Math.floor(rng() * 90),
    });
    time += 1800 + Math.floor(rng() * 5200);
  }
  return {
    kind,
    label: LEADERBOARD_LABELS[kind],
    entries,
    demo: true,
    note: LEADERBOARD_DEMO_NOTE,
    updatedAt: 0,
  };
}

export interface LeaderboardProvider {
  /** 是否返回演示数据（真实接入后应为 false） */
  readonly demo: boolean;
  fetchBoard(kind: LeaderboardKind, dateKey: string): Promise<LeaderboardBoard>;
}

/** 第一阶段默认提供方：返回带明确标记的演示数据。 */
export class DemoLeaderboardProvider implements LeaderboardProvider {
  readonly demo = true;

  async fetchBoard(kind: LeaderboardKind, dateKey: string): Promise<LeaderboardBoard> {
    return getDemoLeaderboard(kind, dateKey);
  }
}

export function createLeaderboardProvider(): LeaderboardProvider {
  return new DemoLeaderboardProvider();
}
