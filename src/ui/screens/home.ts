import { APP_VERSION } from '../../config/constants';
import { DIFFICULTY_LIST, difficultyOf } from '../../config/difficulty';
import { COLORS } from '../../config/theme';
import { dateKeyOf, dailyIdOf } from '../../data/daily';
import { getModeStats, getTotals } from '../../data/profile';
import { formatTime } from '../../core/timer';
import type { BoardSize } from '../../core/types';
import type { App, Screen } from '../app';
import { drawSpacedText, drawText, ellipsize, fillRoundRect, strokeRoundRect } from '../draw';
import { HitList } from '../widgets';

/** 首页：Logo、个人最佳、难度选择、开始挑战，以及每日挑战/极速/排行榜/成绩/设置入口。 */
export class HomeScreen implements Screen {
  readonly name = 'home' as const;
  private readonly hits = new HitList();
  private pressed: string | null = null;

  constructor(private readonly app: App) {}

  render(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const app = this.app;
    const hits = this.hits;
    hits.reset();

    const pad = 24;
    const cw = w - pad * 2;
    const insets = app.insets();
    const baseTop = insets.top + 34;

    // ---------- Logo ----------
    drawSpacedText(ctx, '数字风暴', w / 2, baseTop + 46, 4, {
      size: 46,
      weight: 800,
      color: COLORS.white,
    });
    drawSpacedText(ctx, 'DIGITAL STORM', w / 2, baseTop + 72, 6, {
      size: 11,
      weight: 600,
      color: COLORS.midGray,
    });
    fillRoundRect(ctx, w / 2 - 16, baseTop + 86, 32, 3, 2, COLORS.green);

    // ---------- 个人最佳 ----------
    const size: BoardSize = app.selectedSize;
    const spec = difficultyOf(size);
    const stats = getModeStats(app.profile, 'classic', size);
    const bestY = baseTop + 108;
    const bestH = 56;
    fillRoundRect(ctx, pad, bestY, cw, bestH, 14, COLORS.surface);
    strokeRoundRect(ctx, pad, bestY, cw, bestH, 14, COLORS.line, 1);
    drawText(ctx, `个人最佳 · 经典 ${spec.label}`, pad + 16, bestY + 22, {
      size: 12,
      color: COLORS.midGray,
      weight: 500,
    });
    if (stats.bestTimeMs !== null) {
      drawText(ctx, formatTime(stats.bestTimeMs), pad + 16, bestY + 45, {
        size: 20,
        color: COLORS.green,
        weight: 700,
        font: 'mono',
      });
    } else {
      drawText(ctx, '尚无完赛纪录', pad + 16, bestY + 43, { size: 14, color: COLORS.dimGray, weight: 500 });
    }
    if (stats.bestMoves !== null) {
      drawText(ctx, '最少步数', pad + cw - 16, bestY + 22, {
        size: 11,
        color: COLORS.dimGray,
        align: 'right',
      });
      drawText(ctx, `${stats.bestMoves} 步`, pad + cw - 16, bestY + 45, {
        size: 15,
        color: COLORS.white,
        weight: 700,
        align: 'right',
        font: 'mono',
      });
    }

    // ---------- 难度选择 ----------
    const segY = bestY + bestH + 16;
    const segH = 62;
    const segGap = 8;
    const segW = (cw - segGap * 2) / 3;
    DIFFICULTY_LIST.forEach((item, index) => {
      const x = pad + index * (segW + segGap);
      const selected = item.size === size;
      const r = hits.add(`size:${item.size}`, { x, y: segY, w: segW, h: segH });
      if (selected) {
        fillRoundRect(ctx, r.x, r.y, r.w, r.h, 14, COLORS.white);
      } else {
        fillRoundRect(ctx, r.x, r.y, r.w, r.h, 14, COLORS.surface);
        strokeRoundRect(ctx, r.x, r.y, r.w, r.h, 14, COLORS.line, 1);
      }
      drawText(ctx, item.label, r.x + r.w / 2, r.y + 28, {
        size: 19,
        weight: 800,
        font: 'mono',
        color: selected ? COLORS.black : COLORS.lightGray,
        align: 'center',
      });
      drawText(ctx, item.name, r.x + r.w / 2, r.y + 47, {
        size: 11,
        weight: 500,
        color: selected ? '#4A4A4A' : COLORS.midGray,
        align: 'center',
      });
    });

    // ---------- 开始挑战 ----------
    const startY = segY + segH + 18;
    const startH = 56;
    const startRect = hits.add('start', { x: pad, y: startY, w: cw, h: startH });
    fillRoundRect(ctx, startRect.x, startRect.y, startRect.w, startRect.h, 16, COLORS.green);
    drawText(ctx, '开始挑战', w / 2 - 10, startY + startH / 2 + 1, {
      size: 19,
      color: COLORS.greenInk,
      weight: 800,
      align: 'center',
      baseline: 'middle',
    });
    drawText(ctx, `${spec.label} · ${spec.name}`, startRect.x + startRect.w - 20, startY + startH / 2 + 1, {
      size: 12,
      color: 'rgba(16, 16, 16, 0.62)',
      weight: 600,
      align: 'right',
      baseline: 'middle',
    });

    // ---------- 功能入口网格 ----------
    const gridY = startY + startH + 16;
    const gap = 10;
    const tileW = (cw - gap) / 2;
    const tileH = 60;
    const todayKey = dateKeyOf(new Date());
    const todayId = dailyIdOf(todayKey);
    const dailyRecord = app.profile.daily[todayId];
    const rushStats = getModeStats(app.profile, 'rush', 4);
    const totals = getTotals(app.profile);

    const tiles: Array<{ id: string; col: number; row: number; title: string; sub: string }> = [
      {
        id: 'daily',
        col: 0,
        row: 0,
        title: '每日挑战',
        sub: dailyRecord ? `${todayId} · 最佳 ${formatTime(dailyRecord.bestTimeMs)}` : `${todayId} · 今日可挑战`,
      },
      {
        id: 'rush',
        col: 1,
        row: 0,
        title: '极速挑战',
        sub: rushStats.bestBoards ? `单局最多 ${rushStats.bestBoards} 盘` : '30 秒 / 60 秒限时',
      },
      { id: 'leaderboard', col: 0, row: 1, title: '排行榜', sub: '好友 · 每日 · 总榜' },
      { id: 'stats', col: 1, row: 1, title: '我的成绩', sub: `已通关 ${totals.completions} 次` },
    ];

    for (const tile of tiles) {
      const x = pad + tile.col * (tileW + gap);
      const y = gridY + tile.row * (tileH + gap);
      const r = hits.add(tile.id, { x, y, w: tileW, h: tileH });
      fillRoundRect(ctx, r.x, r.y, r.w, r.h, 14, COLORS.surface);
      strokeRoundRect(ctx, r.x, r.y, r.w, r.h, 14, COLORS.line, 1);
      drawText(ctx, tile.title, r.x + 16, r.y + 26, { size: 15, color: COLORS.white, weight: 700 });
      ctx.font = '500 11px "HarmonyOS Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif';
      const sub = ellipsize(ctx, tile.sub, r.w - 32);
      drawText(ctx, sub, r.x + 16, r.y + 45, { size: 11, color: COLORS.midGray, weight: 500 });
    }

    // ---------- 设置 ----------
    const settingsY = gridY + tileH * 2 + gap + 10;
    const settingsRect = hits.add('settings', { x: pad, y: settingsY, w: cw, h: 44 });
    fillRoundRect(ctx, settingsRect.x, settingsRect.y, settingsRect.w, settingsRect.h, 14, 'rgba(255,255,255,0.02)');
    strokeRoundRect(ctx, settingsRect.x, settingsRect.y, settingsRect.w, settingsRect.h, 14, COLORS.line, 1);
    drawText(ctx, '设置', settingsRect.x + 16, settingsY + 27, { size: 13, color: COLORS.lightGray, weight: 600 });
    drawText(ctx, '音效 · 震动 · 动画 · 本地数据', settingsRect.x + settingsRect.w - 16, settingsY + 27, {
      size: 11,
      color: COLORS.dimGray,
      align: 'right',
    });

    // ---------- 页脚 ----------
    const footY = h - 20 - insets.bottom;
    drawText(ctx, `v${APP_VERSION} · 抖音小游戏 · 排行榜为演示数据`, w / 2, footY, {
      size: 10.5,
      color: COLORS.dimGray,
      align: 'center',
    });
  }

  onPointerDown(x: number, y: number): void {
    this.pressed = this.hits.hit(x, y);
  }

  onPointerUp(x: number, y: number): void {
    const id = this.hits.hit(x, y);
    if (!id || id !== this.pressed) {
      this.pressed = null;
      return;
    }
    this.pressed = null;
    this.app.sfx.tap();
    const [kind, value] = id.split(':');
    switch (kind) {
      case 'size':
        this.app.selectSize(Number(value) as BoardSize);
        break;
      case 'start':
        this.app.startClassic(this.app.selectedSize);
        break;
      case 'daily':
        this.app.setScreen('daily');
        break;
      case 'rush':
        this.app.setScreen('rush');
        break;
      case 'leaderboard':
        this.app.setScreen('leaderboard');
        break;
      case 'stats':
        this.app.setScreen('stats');
        break;
      case 'settings':
        this.app.setScreen('settings');
        break;
      default:
        break;
    }
  }
}
