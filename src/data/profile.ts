import { PROFILE_VERSION, RECENT_LIMIT } from '../config/constants';
import type { BoardSize, GameMode } from '../core/types';
import type { SessionResult } from '../game/session';
import type { KVStorage } from './storage';

export const PROFILE_KEY = 'digital-storm:profile';
export const PROFILE_BACKUP_KEY = 'digital-storm:profile:backup';
export const CORRUPT_BACKUP_KEY = 'digital-storm:profile:corrupt';

export interface ModeStats {
  /** 总挑战次数（开始一局即计入） */
  attempts: number;
  /** 通关次数（经典/每日每次通关 +1；极速为累计完成棋盘数） */
  completions: number;
  /** 结算次数 */
  plays: number;
  /** 最佳完成时间（毫秒），未通关为 null */
  bestTimeMs: number | null;
  /** 最少移动步数，未通关为 null */
  bestMoves: number | null;
  /** 极速模式单局最多完成棋盘数 */
  bestBoards: number | null;
}

export interface RecentGame {
  mode: GameMode;
  size: BoardSize;
  timeMs: number;
  moves: number;
  won: boolean;
  completedBoards: number;
  endReason: string;
  playedAt: number;
  dailyId?: string;
}

export interface DailyRecord {
  dateKey: string;
  dailyId: string;
  size: number;
  bestTimeMs: number;
  bestMoves: number;
  completions: number;
}

export interface Settings {
  sound: boolean;
  vibration: boolean;
  animations: boolean;
}

export interface Profile {
  version: number;
  stats: Record<string, ModeStats>;
  recent: RecentGame[];
  daily: Record<string, DailyRecord>;
  settings: Settings;
}

export function modeKey(mode: GameMode, size: BoardSize): string {
  return `${mode}:${size}`;
}

export function createDefaultSettings(): Settings {
  return { sound: true, vibration: true, animations: true };
}

export function createDefaultModeStats(): ModeStats {
  return { attempts: 0, completions: 0, plays: 0, bestTimeMs: null, bestMoves: null, bestBoards: null };
}

export function createDefaultProfile(): Profile {
  return { version: PROFILE_VERSION, stats: {}, recent: [], daily: {}, settings: createDefaultSettings() };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function finiteNonNeg(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : fallback;
}

function optionalNonNeg(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

const VALID_MODES: GameMode[] = ['classic', 'rush', 'daily'];
const VALID_SIZES: BoardSize[] = [3, 4, 5];

function normalizeStats(raw: unknown): ModeStats {
  const s = isRecord(raw) ? raw : {};
  return {
    attempts: Math.floor(finiteNonNeg(s.attempts, 0)),
    completions: Math.floor(finiteNonNeg(s.completions, 0)),
    plays: Math.floor(finiteNonNeg(s.plays, 0)),
    bestTimeMs: optionalNonNeg(s.bestTimeMs),
    bestMoves: optionalNonNeg(s.bestMoves),
    bestBoards: optionalNonNeg(s.bestBoards),
  };
}

function normalizeRecent(raw: unknown): RecentGame[] {
  if (!Array.isArray(raw)) return [];
  const list: RecentGame[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const mode = item.mode as GameMode;
    const size = Number(item.size) as BoardSize;
    if (!VALID_MODES.includes(mode) || !VALID_SIZES.includes(size)) continue;
    const entry: RecentGame = {
      mode,
      size,
      timeMs: finiteNonNeg(item.timeMs, 0),
      moves: Math.floor(finiteNonNeg(item.moves, 0)),
      won: Boolean(item.won),
      completedBoards: Math.floor(finiteNonNeg(item.completedBoards, 0)),
      endReason: typeof item.endReason === 'string' ? item.endReason : 'unknown',
      playedAt: finiteNonNeg(item.playedAt, 0),
    };
    if (typeof item.dailyId === 'string' && item.dailyId) entry.dailyId = item.dailyId;
    list.push(entry);
    if (list.length >= RECENT_LIMIT) break;
  }
  return list;
}

function normalizeDaily(raw: unknown): Record<string, DailyRecord> {
  const result: Record<string, DailyRecord> = {};
  if (!isRecord(raw)) return result;
  for (const [dailyId, value] of Object.entries(raw)) {
    if (!isRecord(value)) continue;
    if (typeof value.dateKey !== 'string') continue;
    result[dailyId] = {
      dateKey: value.dateKey,
      dailyId: typeof value.dailyId === 'string' ? value.dailyId : dailyId,
      size: VALID_SIZES.includes(Number(value.size) as BoardSize) ? Number(value.size) : 4,
      bestTimeMs: finiteNonNeg(value.bestTimeMs, Number.POSITIVE_INFINITY),
      bestMoves: Math.floor(finiteNonNeg(value.bestMoves, Number.POSITIVE_INFINITY)),
      completions: Math.floor(finiteNonNeg(value.completions, 0)),
    };
    if (!Number.isFinite(result[dailyId].bestTimeMs)) delete result[dailyId];
  }
  return result;
}

function normalizeSettings(raw: unknown): Settings {
  const defaults = createDefaultSettings();
  if (!isRecord(raw)) return defaults;
  return {
    sound: typeof raw.sound === 'boolean' ? raw.sound : defaults.sound,
    vibration: typeof raw.vibration === 'boolean' ? raw.vibration : defaults.vibration,
    animations: typeof raw.animations === 'boolean' ? raw.animations : defaults.animations,
  };
}

/**
 * 将任意来源的数据规整为当前版本的 Profile（只保留合法字段，缺失补默认值）。
 * 这是「版本兼容 + 脏数据容错」的核心：永不抛异常。
 */
export function migrateProfile(raw: unknown): Profile | null {
  if (!isRecord(raw)) return null;
  const version = typeof raw.version === 'number' ? raw.version : 0;
  if (version > PROFILE_VERSION) return null; // 来自更新版本的数据：不擅自改写，备份后重置
  const base = createDefaultProfile();
  const stats: Record<string, ModeStats> = {};
  if (isRecord(raw.stats)) {
    for (const [key, value] of Object.entries(raw.stats)) {
      if (!/^(classic|rush|daily):(3|4|5)$/.test(key)) continue;
      stats[key] = normalizeStats(value);
    }
  } else if (version === 0 && isRecord(raw.classic)) {
    // v0 旧结构兼容示例：{ classic: { attempts, completions, bestTimeMs } } → 归入 4×4 经典
    const old = raw.classic;
    stats['classic:4'] = {
      attempts: Math.floor(finiteNonNeg(old.attempts, 0)),
      completions: Math.floor(finiteNonNeg(old.completions, 0)),
      plays: Math.floor(finiteNonNeg(old.completions, 0)),
      bestTimeMs: optionalNonNeg(old.bestTimeMs),
      bestMoves: optionalNonNeg(old.bestMoves),
      bestBoards: null,
    };
  }
  return {
    version: PROFILE_VERSION,
    stats,
    recent: normalizeRecent(raw.recent),
    daily: normalizeDaily(raw.daily),
    settings: normalizeSettings(raw.settings ?? base.settings),
  };
}

/** 读取本地档案。任何解析失败/结构损坏都会备份原始文本并回退到默认档案。 */
export function loadProfile(storage: KVStorage): Profile {
  let rawText: string | null = null;
  try {
    rawText = storage.getItem(PROFILE_KEY);
  } catch {
    return createDefaultProfile();
  }
  if (!rawText) return createDefaultProfile();
  try {
    const parsed: unknown = JSON.parse(rawText);
    const migrated = migrateProfile(parsed);
    if (migrated) return migrated;
    backupCorrupt(storage, rawText);
    return createDefaultProfile();
  } catch {
    backupCorrupt(storage, rawText);
    return createDefaultProfile();
  }
}

function backupCorrupt(storage: KVStorage, rawText: string): void {
  try {
    storage.setItem(CORRUPT_BACKUP_KEY, rawText);
  } catch {
    // 备份失败不影响主流程
  }
}

export function saveProfile(storage: KVStorage, profile: Profile): void {
  try {
    storage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // 存储失败由 SafeStorage 兜底，这里静默
  }
}

/** 开始一局：对应模式/尺寸的总挑战次数 +1（返回新对象）。 */
export function startAttempt(profile: Profile, mode: GameMode, size: BoardSize): Profile {
  const key = modeKey(mode, size);
  const prev = profile.stats[key] ?? createDefaultModeStats();
  return {
    ...profile,
    stats: { ...profile.stats, [key]: { ...prev, attempts: prev.attempts + 1 } },
  };
}

export interface ApplyResultOutcome {
  profile: Profile;
  newBestTime: boolean;
  newBestMoves: boolean;
  newDailyBest: boolean;
}

/** 把一局结果写入档案（纯函数，返回新档案与破纪录标记）。 */
export function applyResult(profile: Profile, result: SessionResult): ApplyResultOutcome {
  const key = modeKey(result.mode, result.size);
  const prev = profile.stats[key] ?? createDefaultModeStats();
  const next: ModeStats = { ...prev, plays: prev.plays + 1 };
  let newBestTime = false;
  let newBestMoves = false;
  let newDailyBest = false;

  if (result.mode === 'rush') {
    next.completions = prev.completions + result.completedBoards;
    if (result.completedBoards > 0) {
      next.bestBoards = prev.bestBoards === null ? result.completedBoards : Math.max(prev.bestBoards, result.completedBoards);
    }
  } else if (result.won) {
    next.completions = prev.completions + 1;
    if (prev.bestTimeMs === null || result.timeMs < prev.bestTimeMs) {
      next.bestTimeMs = result.timeMs;
      newBestTime = true;
    }
    if (prev.bestMoves === null || result.moves < prev.bestMoves) {
      next.bestMoves = result.moves;
      newBestMoves = true;
    }
  }

  const recentEntry: RecentGame = {
    mode: result.mode,
    size: result.size,
    timeMs: result.timeMs,
    moves: result.moves,
    won: result.won,
    completedBoards: result.completedBoards,
    endReason: result.endReason,
    playedAt: result.playedAt,
  };
  if (result.dailyId) recentEntry.dailyId = result.dailyId;

  let daily = profile.daily;
  if (result.mode === 'daily' && result.won && result.dailyId && result.dateKey) {
    const before = profile.daily[result.dailyId];
    if (before) {
      const bestTime = Math.min(before.bestTimeMs, result.timeMs);
      const bestMoves = Math.min(before.bestMoves, result.moves);
      newDailyBest = result.timeMs < before.bestTimeMs || result.moves < before.bestMoves;
      daily = {
        ...profile.daily,
        [result.dailyId]: {
          ...before,
          bestTimeMs: bestTime,
          bestMoves,
          completions: before.completions + 1,
        },
      };
    } else {
      newDailyBest = true;
      daily = {
        ...profile.daily,
        [result.dailyId]: {
          dateKey: result.dateKey,
          dailyId: result.dailyId,
          size: result.size,
          bestTimeMs: result.timeMs,
          bestMoves: result.moves,
          completions: 1,
        },
      };
    }
  }

  return {
    profile: {
      ...profile,
      stats: { ...profile.stats, [key]: next },
      recent: [recentEntry, ...profile.recent].slice(0, RECENT_LIMIT),
      daily,
    },
    newBestTime,
    newBestMoves,
    newDailyBest,
  };
}

export function getModeStats(profile: Profile, mode: GameMode, size: BoardSize): ModeStats {
  return profile.stats[modeKey(mode, size)] ?? createDefaultModeStats();
}

export function getTotals(profile: Profile): { attempts: number; completions: number; plays: number } {
  let attempts = 0;
  let completions = 0;
  let plays = 0;
  for (const stats of Object.values(profile.stats)) {
    attempts += stats.attempts;
    completions += stats.completions;
    plays += stats.plays;
  }
  return { attempts, completions, plays };
}

export function updateSettings(profile: Profile, patch: Partial<Settings>): Profile {
  return { ...profile, settings: { ...profile.settings, ...patch } };
}
