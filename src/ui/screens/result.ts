import { COLORS } from '../../config/theme';
import { formatTime } from '../../core/timer';
import { getModeStats } from '../../data/profile';
import type { App, Screen } from '../app';
import { drawBadge, drawDivider, drawOutlineButton, drawPrimaryButton } from '../components';
import { drawSpacedText, drawText, fillRoundRect, strokeRoundRect } from '../draw';
import { HitList } from '../widgets';

/** 结算页：展示最终成绩（时间/步数/完成盘数）、破纪录标记与下一步操作。 */
export class ResultScreen implements Screen {
  readonly name = 'result' as const;
  private readonly hits = new HitList();
  private pressed: string | null = null;

  constructor(private readonly app: App) {}

  enter(): void {
    this.pressed = null;
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const app = this.app;
    const hits = this.hits;
    hits.reset();
    const rv = app.lastResult;
    const insets = app.insets();
    const pad = 24;

    if (!rv) {
      drawText(ctx, '暂无结算数据', w / 2, h / 2, { size: 16, color: COLORS.midGray, align: 'center' });
      const backRect = hits.add('home', { x: pad, y: h - insets.bottom - 80, w: w - pad * 2, h: 52 });
      drawPrimaryButton(ctx, backRect, '返回首页', 17);
      return;
    }

    const r = rv.result;
    const isRush = r.mode === 'rush';
    const won = r.won;
    const top = insets.top + 24;

    // 顶部品牌与标题
    drawSpacedText(ctx, 'DIGITAL STORM', w / 2, top + 8, 5, { size: 10, weight: 600, color: COLORS.dimGray });
    const title = isRush ? '挑战结束' : won ? '挑战完成' : '挑战结束';
    drawText(ctx, title, w / 2, top + 62, { size: 32, weight: 800, color: COLORS.white, align: 'center' });
    drawText(ctx, rv.modeLabel, w / 2, top + 90, { size: 13, color: COLORS.midGray, align: 'center' });

    // 主成绩卡
    const cardX = pad;
    const cardW = w - pad * 2;
    const cardY = top + 116;
    const cardH = 214;
    fillRoundRect(ctx, cardX, cardY, cardW, cardH, 20, COLORS.surface);
    strokeRoundRect(ctx, cardX, cardY, cardW, cardH, 20, COLORS.line, 1);

    if (isRush) {
      drawText(ctx, '完成棋盘', w / 2, cardY + 38, { size: 12, color: COLORS.midGray, align: 'center' });
      const numberText = String(r.completedBoards);
      const numW = drawText(ctx, numberText, w / 2 - 8, cardY + 108, {
        size: 64,
        weight: 800,
        font: 'mono',
        color: COLORS.green,
        align: 'center',
      });
      drawText(ctx, '盘', w / 2 - 8 + numW / 2 + 10, cardY + 104, { size: 16, weight: 700, color: COLORS.lightGray });
      drawDivider(ctx, cardX + 24, cardY + 128, cardW - 48);
      drawText(ctx, '总移动步数', cardX + 24, cardY + 156, { size: 11, color: COLORS.midGray });
      drawText(ctx, `${r.moves}`, cardX + 24, cardY + 184, { size: 22, weight: 700, font: 'mono', color: COLORS.white });
      drawText(ctx, '挑战时长', cardX + cardW - 24, cardY + 156, { size: 11, color: COLORS.midGray, align: 'right' });
      drawText(ctx, formatTime(r.timeMs), cardX + cardW - 24, cardY + 184, {
        size: 22,
        weight: 700,
        font: 'mono',
        color: COLORS.white,
        align: 'right',
      });
      drawText(ctx, r.endReason === 'time_up' ? '时间到 · 自动结算' : '已提前结束挑战', w / 2, cardY + 204, {
        size: 10.5,
        color: COLORS.dimGray,
        align: 'center',
      });
    } else {
      drawText(ctx, '完成时间', w / 2, cardY + 38, { size: 12, color: COLORS.midGray, align: 'center' });
      drawText(ctx, formatTime(r.timeMs), w / 2, cardY + 100, {
        size: 46,
        weight: 800,
        font: 'mono',
        color: won ? COLORS.green : COLORS.white,
        align: 'center',
      });
      drawDivider(ctx, cardX + 24, cardY + 124, cardW - 48);
      drawText(ctx, '移动步数', cardX + 24, cardY + 152, { size: 11, color: COLORS.midGray });
      drawText(ctx, `${r.moves} 步`, cardX + 24, cardY + 180, {
        size: 22,
        weight: 700,
        font: 'mono',
        color: COLORS.white,
      });
      drawText(ctx, '棋盘难度', cardX + cardW - 24, cardY + 152, { size: 11, color: COLORS.midGray, align: 'right' });
      drawText(ctx, `${r.size}×${r.size}`, cardX + cardW - 24, cardY + 180, {
        size: 22,
        weight: 700,
        font: 'mono',
        color: COLORS.white,
        align: 'right',
      });
    }

    // 破纪录徽标
    const badges: string[] = [];
    if (rv.newBestTime) badges.push('新纪录 · 最快时间');
    if (rv.newBestMoves) badges.push('新纪录 · 最少步数');
    if (rv.newDailyBest && r.mode === 'daily') badges.push('每日最佳');
    if (badges.length > 0) {
      let totalW = 0;
      const widths = badges.map((label) => {
        ctx.font = '700 12px "HarmonyOS Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif';
        const bw = ctx.measureText(label).width + 24;
        totalW += bw + 8;
        return bw;
      });
      totalW -= 8;
      let cursor = w / 2 - totalW / 2;
      const badgeY = cardY + cardH + 14;
      for (let i = 0; i < badges.length; i++) {
        drawBadge(ctx, cursor + widths[i] / 2, badgeY, badges[i]);
        cursor += widths[i] + 8;
      }
    }

    // 个人最佳回顾
    let summary = '';
    if (r.mode === 'classic') {
      const stats = getModeStats(app.profile, 'classic', r.size);
      if (stats.bestTimeMs !== null) {
        summary = `个人最佳 ${formatTime(stats.bestTimeMs)}${stats.bestMoves !== null ? ` · 最少 ${stats.bestMoves} 步` : ''}`;
      }
    } else if (r.mode === 'daily' && r.dailyId) {
      const record = app.profile.daily[r.dailyId];
      if (record) summary = `今日最佳 ${formatTime(record.bestTimeMs)} · 最少 ${record.bestMoves} 步`;
    } else if (r.mode === 'rush') {
      const stats = getModeStats(app.profile, 'rush', r.size);
      if (stats.bestBoards !== null) summary = `单局最多完成 ${stats.bestBoards} 盘 · 累计完成 ${stats.completions} 盘`;
    }
    if (summary) {
      drawText(ctx, summary, w / 2, cardY + cardH + 64, { size: 12, color: COLORS.midGray, align: 'center' });
    }
    if (r.mode === 'daily' && !rv.verifiedDaily) {
      drawText(ctx, '成绩校验未通过，本次成绩不计入每日记录', w / 2, cardY + cardH + 84, {
        size: 11,
        color: COLORS.red,
        align: 'center',
      });
    }

    // 底部按钮
    const btnH = 52;
    const gap = 12;
    const homeY = h - insets.bottom - 20 - 40;
    const shareY = homeY - gap - btnH;
    const againY = shareY - gap - btnH;

    const againRect = hits.add('again', { x: pad, y: againY, w: cardW, h: btnH });
    drawPrimaryButton(ctx, againRect, isRush ? '再挑战一次' : '再来一局', 18);

    const shareRect = hits.add('share', { x: pad, y: shareY, w: cardW, h: btnH });
    drawOutlineButton(ctx, shareRect, '分享成绩卡', { fontSize: 15 });

    const homeRect = hits.add('home', { x: pad, y: homeY, w: cardW, h: 40 });
    drawText(ctx, '返回首页', w / 2, homeRect.y + 26, { size: 13.5, color: COLORS.midGray, align: 'center' });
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
    const app = this.app;
    app.sfx.tap();
    if (id === 'again') app.restartSession();
    else if (id === 'share') app.setScreen('share');
    else if (id === 'home') app.abandonSession();
  }
}
