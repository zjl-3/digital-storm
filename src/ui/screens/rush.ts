import { COLORS } from '../../config/theme';
import { getModeStats } from '../../data/profile';
import type { App, Screen } from '../app';
import { drawPageHeader } from '../components';
import { drawText, fillRoundRect, strokeRoundRect } from '../draw';
import { HitList } from '../widgets';

/** 极速挑战入口：选择 30 秒 / 60 秒限时。 */
export class RushScreen implements Screen {
  readonly name = 'rush' as const;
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
    const header = drawPageHeader(ctx, app, w, '极速挑战');
    hits.add('back', header.back);
    const pad = 24;
    const cw = w - pad * 2;

    let y = header.contentTop + 10;
    drawText(ctx, '限时清空尽可能多的棋盘', pad, y + 16, { size: 19, weight: 800, color: COLORS.white });
    drawText(ctx, '每完成一盘立即进入下一盘，步数累计；时间到自动结算。', pad, y + 42, {
      size: 12,
      color: COLORS.midGray,
    });
    y += 62;

    const options: Array<{ seconds: number; title: string; desc: string }> = [
      { seconds: 30, title: '30 秒挑战', desc: '节奏紧凑 · 冲刺手速' },
      { seconds: 60, title: '60 秒挑战', desc: '更充裕 · 刷新纪录' },
    ];
    for (const opt of options) {
      const card = hits.add(`rush:${opt.seconds * 1000}`, { x: pad, y, w: cw, h: 108 });
      fillRoundRect(ctx, card.x, card.y, card.w, card.h, 18, COLORS.surface);
      strokeRoundRect(ctx, card.x, card.y, card.w, card.h, 18, COLORS.line, 1);
      drawText(ctx, opt.title, card.x + 20, card.y + 46, { size: 21, weight: 800, color: COLORS.white });
      drawText(ctx, opt.desc, card.x + 20, card.y + 72, { size: 12, color: COLORS.midGray });
      drawText(ctx, String(opt.seconds), card.x + card.w - 52, card.y + 62, {
        size: 42,
        weight: 800,
        font: 'mono',
        color: COLORS.green,
        align: 'right',
      });
      drawText(ctx, 's', card.x + card.w - 22, card.y + 62, {
        size: 15,
        weight: 700,
        font: 'mono',
        color: COLORS.midGray,
        align: 'right',
      });
      y += 108 + 14;
    }

    // 历史表现
    const stats = getModeStats(app.profile, 'rush', 4);
    y += 8;
    const summaryText = stats.bestBoards !== null
      ? `历史单局最多完成 ${stats.bestBoards} 盘 · 累计完成 ${stats.completions} 盘`
      : '还没有极速挑战记录，选一个限时开始吧';
    drawText(ctx, summaryText, w / 2, y + 12, { size: 12, color: COLORS.midGray, align: 'center' });

    // 规则提示
    const tipY = header.contentTop + 10 + 62 + 108 * 2 + 14 + 54;
    drawText(ctx, '每盘固定为 4×4 棋盘；完成判定为 1–15 顺序归位、空白格在右下角。', pad + 4, tipY, {
      size: 11,
      color: COLORS.dimGray,
    });
    drawText(ctx, '时间以毫秒计时；切到后台会自动暂停并冻结剩余时间。', pad + 4, tipY + 19, {
      size: 11,
      color: COLORS.dimGray,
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
    if (id === 'back') {
      this.app.setScreen('home');
    } else if (id.startsWith('rush:')) {
      const duration = Number(id.slice(5));
      if (duration > 0) this.app.startRush(duration);
    }
  }
}
