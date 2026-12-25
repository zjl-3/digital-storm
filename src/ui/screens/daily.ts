import { COLORS } from '../../config/theme';
import { dailyConfigFor, dateKeyOf, msUntilNextDaily } from '../../data/daily';
import { formatTime } from '../../core/timer';
import type { App, Screen } from '../app';
import { drawPrimaryButton, drawPageHeader } from '../components';
import { drawText, fillRoundRect, strokeRoundRect } from '../draw';
import { HitList } from '../widgets';

function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const p = (n: number): string => (n < 10 ? `0${n}` : String(n));
  return `${p(h)}:${p(m)}:${p(s)}`;
}

/** 每日挑战入口页：展示当日挑战编号、统一棋盘说明、今日最佳与下一期倒计时。 */
export class DailyScreen implements Screen {
  readonly name = 'daily' as const;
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
    const header = drawPageHeader(ctx, app, w, '每日挑战');
    hits.add('back', header.back);
    const pad = 24;
    const cw = w - pad * 2;
    const insets = app.insets();
    const dateKey = dateKeyOf(new Date());
    const config = dailyConfigFor(dateKey);
    const record = app.profile.daily[config.dailyId];

    // 主卡片
    const cardY = header.contentTop + 8;
    const cardH = 232;
    fillRoundRect(ctx, pad, cardY, cw, cardH, 20, COLORS.surface);
    strokeRoundRect(ctx, pad, cardY, cw, cardH, 20, COLORS.line, 1);

    drawText(ctx, '今日挑战编号', w / 2, cardY + 34, { size: 11, color: COLORS.midGray, align: 'center' });
    drawText(ctx, config.dailyId, w / 2, cardY + 72, {
      size: 27,
      weight: 800,
      font: 'mono',
      color: COLORS.green,
      align: 'center',
    });
    drawText(ctx, `${dateKey} · 4×4 统一棋盘 · 固定难度`, w / 2, cardY + 98, {
      size: 12,
      color: COLORS.midGray,
      align: 'center',
    });

    ctx.fillStyle = COLORS.line;
    ctx.fillRect(pad + 24, cardY + 116, cw - 48, 1);

    drawText(ctx, '今日最佳', w / 2, cardY + 142, { size: 11, color: COLORS.midGray, align: 'center' });
    if (record) {
      drawText(ctx, `${formatTime(record.bestTimeMs)} · ${record.bestMoves} 步`, w / 2, cardY + 170, {
        size: 19,
        weight: 700,
        font: 'mono',
        color: COLORS.white,
        align: 'center',
      });
      drawText(ctx, `今日已完成 ${record.completions} 次`, w / 2, cardY + 196, {
        size: 11.5,
        color: COLORS.midGray,
        align: 'center',
      });
    } else {
      drawText(ctx, '尚未通关', w / 2, cardY + 170, {
        size: 17,
        weight: 600,
        color: COLORS.dimGray,
        align: 'center',
      });
      drawText(ctx, '完成即可留下今日首个成绩', w / 2, cardY + 196, {
        size: 11.5,
        color: COLORS.dimGray,
        align: 'center',
      });
    }

    // 倒计时
    const nextY = cardY + cardH + 34;
    drawText(ctx, '距下一期', pad + 4, nextY, { size: 12.5, color: COLORS.midGray });
    drawText(ctx, formatCountdown(msUntilNextDaily(Date.now())), pad + cw - 4, nextY, {
      size: 17,
      weight: 700,
      font: 'mono',
      color: COLORS.white,
      align: 'right',
    });

    // 说明
    const noteY = nextY + 34;
    drawText(ctx, '同一天所有玩家面对完全相同的棋盘，成绩按挑战编号独立记录。', pad + 4, noteY, {
      size: 11.5,
      color: COLORS.dimGray,
    });
    drawText(ctx, '题目由本地确定性算法生成，后续接入服务端下发并校验。', pad + 4, noteY + 20, {
      size: 11.5,
      color: COLORS.dimGray,
    });

    // 底部操作
    const btnH = 54;
    const btnY = h - insets.bottom - 24 - btnH;
    const startRect = hits.add('start', { x: pad, y: btnY, w: cw, h: btnH });
    drawPrimaryButton(ctx, startRect, record ? '再次挑战今日棋盘' : '开始今日挑战', 18);

    const backY = btnY - 34;
    const homeRect = hits.add('back', { x: pad, y: backY - 10, w: cw, h: 36 });
    drawText(ctx, '返回首页', w / 2, homeRect.y + 22, { size: 13, color: COLORS.midGray, align: 'center' });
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
    if (id === 'back') this.app.setScreen('home');
    else if (id === 'start') this.app.startDaily(dateKeyOf(new Date()));
  }
}
