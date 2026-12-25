import { COLORS } from '../../config/theme';
import { dateKeyOf } from '../../data/daily';
import { getModeStats, getTotals, type RecentGame } from '../../data/profile';
import { formatTime } from '../../core/timer';
import type { App, Screen } from '../app';
import { drawPageHeader } from '../components';
import { drawText, fillRoundRect, strokeRoundRect } from '../draw';
import { HitList } from '../widgets';

function recentTitle(game: RecentGame): string {
  if (game.mode === 'classic') return `经典 ${game.size}×${game.size}`;
  if (game.mode === 'daily') return '每日挑战';
  return `极速 ${game.size}×${game.size}`;
}

function recentValue(game: RecentGame): string {
  if (game.mode === 'rush') return `${game.completedBoards} 盘 · ${game.moves} 步`;
  if (game.won) return `${formatTime(game.timeMs)} · ${game.moves} 步`;
  return `未完成 · ${game.moves} 步`;
}

function recentTime(playedAt: number): string {
  const d = new Date(playedAt);
  const pad = (n: number): string => (n < 10 ? `0${n}` : String(n));
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** 个人成绩页：总挑战次数、各模式最佳纪录与最近游戏记录。 */
export class StatsScreen implements Screen {
  readonly name = 'stats' as const;
  private readonly hits = new HitList();

  constructor(private readonly app: App) {}

  render(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const app = this.app;
    const hits = this.hits;
    hits.reset();
    const header = drawPageHeader(ctx, app, w, '我的成绩');
    hits.add('back', header.back);
    const pad = 24;
    const cw = w - pad * 2;
    const profile = app.profile;
    const totals = getTotals(profile);

    // 汇总卡
    const sumY = header.contentTop;
    const sumH = 90;
    fillRoundRect(ctx, pad, sumY, cw, sumH, 16, COLORS.surface);
    strokeRoundRect(ctx, pad, sumY, cw, sumH, 16, COLORS.line, 1);
    drawText(ctx, '总挑战次数', pad + 20, sumY + 28, { size: 11, color: COLORS.midGray });
    drawText(ctx, String(totals.attempts), pad + 20, sumY + 66, { size: 30, weight: 800, font: 'mono', color: COLORS.white });
    drawText(ctx, '通关次数', pad + cw / 2 + 6, sumY + 28, { size: 11, color: COLORS.midGray });
    drawText(ctx, String(totals.completions), pad + cw / 2 + 6, sumY + 66, {
      size: 30,
      weight: 800,
      font: 'mono',
      color: COLORS.green,
    });
    ctx.fillStyle = COLORS.line;
    ctx.fillRect(pad + cw / 2 - 10, sumY + 20, 1, sumH - 40);

    // 最佳纪录卡
    const bestY = sumY + sumH + 14;
    const todayId = `DS-${dateKeyOf(new Date()).replace(/-/g, '')}`;
    const todayRecord = profile.daily[todayId];
    const rushStats = getModeStats(profile, 'rush', 4);
    const rows: Array<{ label: string; value: string; dim: boolean }> = [];
    ([3, 4, 5] as const).forEach((size) => {
      const stats = getModeStats(profile, 'classic', size);
      rows.push({
        label: `经典 ${size}×${size}`,
        value: stats.bestTimeMs !== null ? `${formatTime(stats.bestTimeMs)} · ${stats.bestMoves ?? '-'} 步` : '—',
        dim: stats.bestTimeMs === null,
      });
    });
    rows.push({
      label: '每日挑战（今日）',
      value: todayRecord ? `${formatTime(todayRecord.bestTimeMs)} · ${todayRecord.bestMoves} 步` : '—',
      dim: !todayRecord,
    });
    rows.push({
      label: '极速挑战（最多完成）',
      value: rushStats.bestBoards !== null ? `${rushStats.bestBoards} 盘` : '—',
      dim: rushStats.bestBoards === null,
    });

    const bestH = 42 + rows.length * 34;
    fillRoundRect(ctx, pad, bestY, cw, bestH, 16, COLORS.surface);
    strokeRoundRect(ctx, pad, bestY, cw, bestH, 16, COLORS.line, 1);
    drawText(ctx, '最佳纪录', pad + 16, bestY + 26, { size: 12, weight: 700, color: COLORS.midGray });
    rows.forEach((row, index) => {
      const y = bestY + 42 + index * 34;
      drawText(ctx, row.label, pad + 16, y + 18, { size: 13, color: COLORS.lightGray });
      drawText(ctx, row.value, pad + cw - 16, y + 18, {
        size: 12.5,
        weight: 600,
        font: 'mono',
        color: row.dim ? COLORS.dimGray : COLORS.white,
        align: 'right',
      });
      if (index < rows.length - 1) {
        ctx.fillStyle = COLORS.line;
        ctx.fillRect(pad + 16, y + 29, cw - 32, 1);
      }
    });

    // 最近记录
    const recentTitleY = bestY + bestH + 34;
    drawText(ctx, '最近记录', pad + 2, recentTitleY, { size: 13.5, weight: 700, color: COLORS.white });
    const listTop = recentTitleY + 14;
    const limit = Math.max(0, Math.min(4, Math.floor((h - listTop - 16) / 44)));
    if (profile.recent.length === 0) {
      drawText(ctx, '还没有游戏记录，回首页开始第一局吧', w / 2, listTop + 40, {
        size: 12.5,
        color: COLORS.dimGray,
        align: 'center',
      });
    } else {
      profile.recent.slice(0, limit).forEach((game, index) => {
        const y = listTop + index * 44;
        drawText(ctx, recentTitle(game), pad + 2, y + 20, { size: 13, color: COLORS.lightGray, weight: 500 });
        drawText(ctx, recentTime(game.playedAt), pad + 2, y + 37, { size: 10.5, color: COLORS.dimGray });
        const isFailedClassic = game.mode !== 'rush' && !game.won;
        drawText(ctx, recentValue(game), pad + cw - 2, y + 26, {
          size: 12.5,
          weight: 600,
          font: 'mono',
          color: isFailedClassic ? COLORS.midGray : game.mode === 'rush' ? COLORS.green : COLORS.white,
          align: 'right',
        });
        ctx.fillStyle = COLORS.line;
        ctx.fillRect(pad, y + 42, cw, 1);
      });
    }
  }

  onPointerUp(x: number, y: number): void {
    const id = this.hits.hit(x, y);
    if (id === 'back') {
      this.app.sfx.tap();
      this.app.setScreen('home');
    }
  }
}
